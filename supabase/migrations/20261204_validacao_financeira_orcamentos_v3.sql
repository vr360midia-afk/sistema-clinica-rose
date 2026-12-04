-- ============================================================================
-- MIGRATION ADITIVA BUG-004: VALIDAÇÃO FINANCEIRA ESTRITA NO BANCO (V3)
-- ============================================================================
-- Objetivo:
--   Garantir na camada PostgreSQL (backend) a Fonte Única de Verdade da
--   hierarquia financeira dos orçamentos V3:
--     1. Subtotal dos procedimentos
--     2. Desconto geral do orçamento (0 <= desconto <= subtotal)
--     3. Valor final do orçamento = subtotal - descontoGeral
--     4. Valor final da proposta = valorFinalOrcamento - descontoProposta + acrescimoProposta
--     5. Soma de todos os meios de pagamento === valor final da proposta (em centavos)
--     6. Desconto elevado (>= 30%) exige confirmação explícita (descontoElevadoConfirmado = true)
--
-- Segurança e compatibilidade:
--   - NÃO modifica nem bloqueia registros legados (v1/v2 sem schemaVersion = 3).
--   - NÃO modifica nem bloqueia orçamentos/propostas já aprovados anteriormente.
--   - NÃO modifica contratos assinados.
--   - Idempotente (CREATE OR REPLACE FUNCTION + DROP/CREATE TRIGGER).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.validar_consistencia_financeira_orcamento_v3()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_formas_json JSONB;
  v_neg_v3 JSONB;
  v_modo TEXT;
  v_item JSONB;
  v_subtotal_cent BIGINT := 0;
  v_desconto_geral_cent BIGINT := 0;
  v_valor_final_orc_cent BIGINT := 0;
  v_total_col_cent BIGINT := 0;
  v_prop JSONB;
  v_forma JSONB;
  v_parc JSONB;
  v_p_base BIGINT;
  v_p_desc BIGINT;
  v_p_acr BIGINT;
  v_p_final BIGINT;
  v_p_esperado BIGINT;
  v_soma_formas BIGINT;
  v_f_val BIGINT;
  v_soma_parcelas BIGINT;
  v_ocultar_total BOOLEAN := FALSE;
BEGIN
  -- 1. Preserva atualizações de metadados (contrato_id, pdf_path, status de assinatura)
  --    em orçamentos já aprovados anteriormente.
  IF TG_OP = 'UPDATE' AND COALESCE(OLD.status, '') = 'aprovado' THEN
    IF NEW.itens IS NOT DISTINCT FROM OLD.itens
       AND NEW.desconto IS NOT DISTINCT FROM OLD.desconto
       AND NEW.total IS NOT DISTINCT FROM OLD.total
       AND NEW.formas_pagamento IS NOT DISTINCT FROM OLD.formas_pagamento THEN
      RETURN NEW;
    END IF;
  END IF;

  -- 2. Rejeita valores negativos na raiz do orçamento
  IF COALESCE(NEW.desconto, 0) < 0 THEN
    RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Desconto geral do orçamento não pode ser negativo.'
      USING ERRCODE = '22023';
  END IF;
  IF COALESCE(NEW.total, 0) < 0 THEN
    RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Valor total do orçamento não pode ser negativo.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Verifica se formas_pagamento contém payload canônico V3
  IF NEW.formas_pagamento IS NULL OR btrim(NEW.formas_pagamento) = '' THEN
    RETURN NEW;
  END IF;
  IF left(btrim(NEW.formas_pagamento), 1) <> '{' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_formas_json := NEW.formas_pagamento::JSONB;
  EXCEPTION WHEN OTHERS THEN
    -- Texto livre legado: não bloquear
    RETURN NEW;
  END;

  v_neg_v3 := CASE
    WHEN v_formas_json ? 'negociacaoV3' AND jsonb_typeof(v_formas_json -> 'negociacaoV3') = 'object'
      THEN v_formas_json -> 'negociacaoV3'
    ELSE v_formas_json
  END;

  IF COALESCE((v_neg_v3 ->> 'schemaVersion')::INT, (v_formas_json ->> 'schemaVersion')::INT, 0) <> 3 THEN
    -- Payload v1/v2 legado: preservar compatibilidade
    RETURN NEW;
  END IF;

  v_modo := COALESCE(v_neg_v3 ->> 'modoProcedimentos', 'cumulativo');
  v_ocultar_total := COALESCE((NEW.assinatura_paciente ->> 'ocultarValorTotal')::BOOLEAN, FALSE);

  IF v_modo = 'alternativas' OR v_ocultar_total THEN
    RETURN NEW;
  END IF;

  -- 4. Calcula Hierarquia Oficial em centavos inteiros:
  --    Subtotal -> Desconto Geral -> Valor Final do Orçamento
  IF NEW.itens IS NOT NULL AND jsonb_typeof(NEW.itens) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(NEW.itens)
    LOOP
      IF COALESCE((v_item ->> 'valor')::NUMERIC, (v_item ->> 'valorUnitario')::NUMERIC, 0) < 0 THEN
        RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Procedimento não pode ter valor negativo.'
          USING ERRCODE = '22023';
      END IF;
      v_subtotal_cent := v_subtotal_cent + (
        GREATEST(1, COALESCE((v_item ->> 'quantidade')::NUMERIC, 1))
        * ROUND(COALESCE((v_item ->> 'valor')::NUMERIC, (v_item ->> 'valorUnitario')::NUMERIC, 0) * 100)
      )::BIGINT;
    END LOOP;
  END IF;

  v_desconto_geral_cent := ROUND(COALESCE(NEW.desconto, 0) * 100)::BIGINT;
  IF v_subtotal_cent > 0 AND v_desconto_geral_cent > v_subtotal_cent THEN
    RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Desconto geral (R$ %) excede o subtotal dos procedimentos (R$ %).',
      to_char(v_desconto_geral_cent / 100.0, 'FM999999990.00'),
      to_char(v_subtotal_cent / 100.0, 'FM999999990.00')
      USING ERRCODE = '22023';
  END IF;

  v_valor_final_orc_cent := GREATEST(0, v_subtotal_cent - v_desconto_geral_cent);
  v_total_col_cent := ROUND(COALESCE(NEW.total, 0) * 100)::BIGINT;

  -- Em orçamentos ainda não aprovados, total da linha deve bater com subtotal - desconto geral
  IF COALESCE(NEW.status, 'rascunho') <> 'aprovado' AND v_subtotal_cent > 0 AND v_total_col_cent <> v_valor_final_orc_cent THEN
    RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Total do orçamento (R$ %) diverge de subtotal - desconto geral (R$ %).',
      to_char(v_total_col_cent / 100.0, 'FM999999990.00'),
      to_char(v_valor_final_orc_cent / 100.0, 'FM999999990.00')
      USING ERRCODE = '22023';
  END IF;

  -- 5. Valida cada proposta comercial V3
  IF v_neg_v3 -> 'propostas' IS NULL OR jsonb_typeof(v_neg_v3 -> 'propostas') <> 'array' THEN
    RETURN NEW;
  END IF;

  FOR v_prop IN SELECT * FROM jsonb_array_elements(v_neg_v3 -> 'propostas')
  LOOP
    -- Propostas já aprovadas são imutáveis e preservadas
    IF COALESCE((v_prop ->> 'aprovada')::BOOLEAN, FALSE) IS TRUE THEN
      CONTINUE;
    END IF;

    v_p_base := ROUND(COALESCE((v_prop ->> 'valorBaseCentavos')::NUMERIC, -1))::BIGINT;
    v_p_desc := ROUND(COALESCE((v_prop ->> 'descontoCentavos')::NUMERIC, 0))::BIGINT;
    v_p_acr := ROUND(COALESCE((v_prop ->> 'acrescimoCentavos')::NUMERIC, 0))::BIGINT;
    v_p_final := ROUND(COALESCE((v_prop ->> 'valorFinalCentavos')::NUMERIC, -1))::BIGINT;

    IF v_p_base < 0 OR v_p_desc < 0 OR v_p_acr < 0 OR v_p_final <= 0 THEN
      RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Proposta "%" contém valores negativos ou zerados.',
        COALESCE(v_prop ->> 'titulo', 'sem título')
        USING ERRCODE = '22023';
    END IF;

    IF COALESCE(NEW.status, 'rascunho') <> 'aprovado' AND v_valor_final_orc_cent > 0 AND v_p_base <> v_valor_final_orc_cent THEN
      RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Proposta "%" possui valor base (R$ %) divergente do valor final do orçamento (R$ %).',
        COALESCE(v_prop ->> 'titulo', 'sem título'),
        to_char(v_p_base / 100.0, 'FM999999990.00'),
        to_char(v_valor_final_orc_cent / 100.0, 'FM999999990.00')
        USING ERRCODE = '22023';
    END IF;

    IF v_p_desc > v_p_base THEN
      RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Desconto da proposta "%" excede o valor base do orçamento.',
        COALESCE(v_prop ->> 'titulo', 'sem título')
        USING ERRCODE = '22023';
    END IF;

    v_p_esperado := GREATEST(0, v_p_base - v_p_desc + v_p_acr);
    IF v_p_final <> v_p_esperado THEN
      RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Valor final da proposta "%" (R$ %) diverge da fórmula base - desconto + acréscimo (R$ %).',
        COALESCE(v_prop ->> 'titulo', 'sem título'),
        to_char(v_p_final / 100.0, 'FM999999990.00'),
        to_char(v_p_esperado / 100.0, 'FM999999990.00')
        USING ERRCODE = '22023';
    END IF;

    -- Desconto elevado (>= 30%) exige confirmação explícita
    IF v_p_base > 0 AND (v_p_desc * 100) >= (v_p_base * 30) AND COALESCE((v_prop ->> 'descontoElevadoConfirmado')::BOOLEAN, FALSE) IS NOT TRUE THEN
      RAISE EXCEPTION 'HIGH_DISCOUNT_UNCONFIRMED: Proposta "%" possui desconto elevado (% %%) sem confirmação explícita.',
        COALESCE(v_prop ->> 'titulo', 'sem título'),
        to_char((v_p_desc * 100.0) / v_p_base, 'FM990.0')
        USING ERRCODE = '22023';
    END IF;

    -- Soma das formas de pagamento deve fechar exatamente com o valor final da proposta
    v_soma_formas := 0;
    IF v_prop -> 'formas' IS NULL OR jsonb_typeof(v_prop -> 'formas') <> 'array' OR jsonb_array_length(v_prop -> 'formas') = 0 THEN
      RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Proposta "%" não possui formas de pagamento.',
        COALESCE(v_prop ->> 'titulo', 'sem título')
        USING ERRCODE = '22023';
    END IF;

    FOR v_forma IN SELECT * FROM jsonb_array_elements(v_prop -> 'formas')
    LOOP
      v_f_val := ROUND(COALESCE((v_forma ->> 'valorCentavos')::NUMERIC, -1))::BIGINT;
      IF v_f_val <= 0 THEN
        RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Forma de pagamento com valor inválido na proposta "%".',
          COALESCE(v_prop ->> 'titulo', 'sem título')
          USING ERRCODE = '22023';
      END IF;
      v_soma_formas := v_soma_formas + v_f_val;

      IF (v_forma ->> 'meio') IN ('pix_parcelado', 'boleto_parcelado')
         AND v_forma -> 'parcelas' IS NOT NULL
         AND jsonb_typeof(v_forma -> 'parcelas') = 'array'
         AND jsonb_array_length(v_forma -> 'parcelas') > 0 THEN
        v_soma_parcelas := 0;
        FOR v_parc IN SELECT * FROM jsonb_array_elements(v_forma -> 'parcelas')
        LOOP
          v_soma_parcelas := v_soma_parcelas + ROUND(COALESCE((v_parc ->> 'valorCentavos')::NUMERIC, 0))::BIGINT;
        END LOOP;
        IF v_soma_parcelas <> v_f_val THEN
          RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Soma das parcelas diverge do valor da forma na proposta "%".',
            COALESCE(v_prop ->> 'titulo', 'sem título')
            USING ERRCODE = '22023';
        END IF;
      END IF;
    END LOOP;

    IF v_soma_formas <> v_p_final THEN
      RAISE EXCEPTION 'FINANCIAL_INCONSISTENCY: Soma das formas de pagamento (R$ %) diverge do valor final da proposta "%" (R$ %).',
        to_char(v_soma_formas / 100.0, 'FM999999990.00'),
        COALESCE(v_prop ->> 'titulo', 'sem título'),
        to_char(v_p_final / 100.0, 'FM999999990.00')
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_consistencia_financeira_orcamento_v3 ON public.orcamentos;
CREATE TRIGGER trg_validar_consistencia_financeira_orcamento_v3
  BEFORE INSERT OR UPDATE ON public.orcamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_consistencia_financeira_orcamento_v3();
