-- ============================================================================
-- MIGRATION ADITIVA BUG-004: VALIDAÇÃO FINANCEIRA ESTRITA + AUDITORIA DE
-- DESCONTOS ELEVADOS NO BACKEND (V3)
-- ============================================================================
-- Objetivo:
--   1. Garantir na camada PostgreSQL (backend) a Fonte Única de Verdade da
--      hierarquia financeira dos orçamentos V3:
--        - Subtotal -> Desconto geral -> Valor final do orçamento
--        - Valor final da proposta = Valor do orçamento - Desconto + Acréscimo
--        - Soma de todos os meios de pagamento === Valor final da proposta
--   2. Bloquear nomenclaturas contraditórias (ex.: "PIX à vista" quando o
--      pagamento é exclusivamente cartão de crédito).
--   3. Registrar confirmações de desconto elevado (>= 30%) em tabela auditável
--      no backend (`public.orcamento_descontos_confirmacoes`) com usuário
--      responsável (derivado de auth.uid()/auth.jwt()), data, valor original,
--      valor negociado e percentual, invalidando automaticamente confirmações
--      anteriores caso o valor negociado seja alterado.
--
-- Segurança e compatibilidade:
--   - NÃO modifica nem bloqueia registros legados (v1/v2 sem schemaVersion = 3).
--   - NÃO modifica nem bloqueia orçamentos/propostas já aprovados anteriormente.
--   - NÃO modifica contratos assinados.
--   - Puramente aditiva e idempotente (segura para eventual rollback).
-- ============================================================================

-- 1. Tabela auditável de confirmações de desconto elevado (>= 30%)
CREATE TABLE IF NOT EXISTS public.orcamento_descontos_confirmacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id UUID NOT NULL,
  proposta_id TEXT NOT NULL,
  user_id UUID NULL,
  usuario_email TEXT NULL,
  valor_original_centavos BIGINT NOT NULL CHECK (valor_original_centavos >= 0),
  valor_negociado_centavos BIGINT NOT NULL CHECK (valor_negociado_centavos >= 0),
  desconto_centavos BIGINT NOT NULL CHECK (desconto_centavos >= 0),
  percentual_desconto NUMERIC(6,2) NOT NULL CHECK (percentual_desconto >= 0 AND percentual_desconto <= 100),
  confirmado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  valido BOOLEAN NOT NULL DEFAULT TRUE,
  invalidado_em TIMESTAMPTZ NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orc_desc_conf_orcamento_proposta
  ON public.orcamento_descontos_confirmacoes (orcamento_id, proposta_id, valido);

ALTER TABLE public.orcamento_descontos_confirmacoes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.orcamento_descontos_confirmacoes TO authenticated';
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'orcamento_descontos_confirmacoes'
        AND policyname = 'orc_desc_conf_select_authenticated'
    ) THEN
      EXECUTE 'CREATE POLICY "orc_desc_conf_select_authenticated" ON public.orcamento_descontos_confirmacoes FOR SELECT TO authenticated USING (true)';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'orcamento_descontos_confirmacoes'
        AND policyname = 'orc_desc_conf_insert_authenticated'
    ) THEN
      EXECUTE 'CREATE POLICY "orc_desc_conf_insert_authenticated" ON public.orcamento_descontos_confirmacoes FOR INSERT TO authenticated WITH CHECK (true)';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'orcamento_descontos_confirmacoes'
        AND policyname = 'orc_desc_conf_update_authenticated'
    ) THEN
      EXECUTE 'CREATE POLICY "orc_desc_conf_update_authenticated" ON public.orcamento_descontos_confirmacoes FOR UPDATE TO authenticated USING (true) WITH CHECK (true)';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'orcamento_descontos_confirmacoes'
        AND policyname = 'orc_desc_conf_delete_authenticated'
    ) THEN
      EXECUTE 'CREATE POLICY "orc_desc_conf_delete_authenticated" ON public.orcamento_descontos_confirmacoes FOR DELETE TO authenticated USING (true)';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT ALL ON public.orcamento_descontos_confirmacoes TO service_role';
  END IF;
END $$;

-- 2. Função auxiliar de normalização textual para validação de coerência título x meios
CREATE OR REPLACE FUNCTION public.normalizar_texto_validacao_v3(p_txt TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT translate(
    lower(COALESCE(p_txt, '')),
    'áàâãäéèêëíìîïóòôõöúùûüç',
    'aaaaaeeeeiiiiooooouuuuc'
  );
$$;

-- 3. Trigger BEFORE INSERT OR UPDATE: validação estrita de hierarquia, títulos e descontos elevados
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
  v_titulo_norm TEXT;
  v_tem_pix BOOLEAN;
  v_tem_cartao BOOLEAN;
  v_tem_boleto BOOLEAN;
  v_tem_dinheiro BOOLEAN;
  v_tem_capim BOOLEAN;
  v_tem_parceria BOOLEAN;
  v_conf_orig BIGINT;
  v_conf_neg BIGINT;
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
    RETURN NEW;
  END;

  v_neg_v3 := CASE
    WHEN v_formas_json ? 'negociacaoV3' AND jsonb_typeof(v_formas_json -> 'negociacaoV3') = 'object'
      THEN v_formas_json -> 'negociacaoV3'
    ELSE v_formas_json
  END;

  IF COALESCE((v_neg_v3 ->> 'schemaVersion')::INT, (v_formas_json ->> 'schemaVersion')::INT, 0) <> 3 THEN
    RETURN NEW;
  END IF;

  v_modo := COALESCE(v_neg_v3 ->> 'modoProcedimentos', 'cumulativo');
  v_ocultar_total := COALESCE((NEW.assinatura_paciente ->> 'ocultarValorTotal')::BOOLEAN, FALSE);

  IF v_modo = 'alternativas' OR v_ocultar_total THEN
    RETURN NEW;
  END IF;

  -- 4. Calcula Hierarquia Oficial em centavos inteiros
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

    -- Desconto elevado (>= 30%) exige confirmação explícita E coerente com valor original e valor negociado
    IF v_p_base > 0 AND (v_p_desc * 100) >= (v_p_base * 30) THEN
      IF COALESCE((v_prop ->> 'descontoElevadoConfirmado')::BOOLEAN, FALSE) IS NOT TRUE THEN
        RAISE EXCEPTION 'HIGH_DISCOUNT_UNCONFIRMED: Proposta "%" possui desconto elevado (% %%) sem confirmação explícita.',
          COALESCE(v_prop ->> 'titulo', 'sem título'),
          to_char((v_p_desc * 100.0) / v_p_base, 'FM990.0')
          USING ERRCODE = '22023';
      END IF;

      -- Valida que a confirmação corresponde exatamente ao valor original e negociado atual (perde validade ao mudar valor)
      IF (v_prop ? 'descontoElevadoValorOriginalCentavos' AND (v_prop ->> 'descontoElevadoValorOriginalCentavos') IS NOT NULL) THEN
        v_conf_orig := ROUND((v_prop ->> 'descontoElevadoValorOriginalCentavos')::NUMERIC)::BIGINT;
        IF v_conf_orig <> v_p_base THEN
          RAISE EXCEPTION 'HIGH_DISCOUNT_CONFIRMATION_STALE: Confirmação de desconto elevado da proposta "%" perdeu a validade após alteração do valor original.',
            COALESCE(v_prop ->> 'titulo', 'sem título')
            USING ERRCODE = '22023';
        END IF;
      END IF;

      IF (v_prop ? 'descontoElevadoValorNegociadoCentavos' AND (v_prop ->> 'descontoElevadoValorNegociadoCentavos') IS NOT NULL) THEN
        v_conf_neg := ROUND((v_prop ->> 'descontoElevadoValorNegociadoCentavos')::NUMERIC)::BIGINT;
        IF v_conf_neg <> v_p_final THEN
          RAISE EXCEPTION 'HIGH_DISCOUNT_CONFIRMATION_STALE: Confirmação de desconto elevado da proposta "%" perdeu a validade após alteração do valor negociado.',
            COALESCE(v_prop ->> 'titulo', 'sem título')
            USING ERRCODE = '22023';
        END IF;
      END IF;
    END IF;

    -- Soma das formas de pagamento e coerência de nomenclatura (título x meios)
    v_soma_formas := 0;
    v_tem_pix := FALSE;
    v_tem_cartao := FALSE;
    v_tem_boleto := FALSE;
    v_tem_dinheiro := FALSE;
    v_tem_capim := FALSE;
    v_tem_parceria := FALSE;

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

      IF (v_forma ->> 'meio') IN ('pix', 'pix_parcelado') THEN v_tem_pix := TRUE; END IF;
      IF (v_forma ->> 'meio') IN ('cartao_credito', 'cartao_debito') THEN v_tem_cartao := TRUE; END IF;
      IF (v_forma ->> 'meio') = 'boleto_parcelado' THEN v_tem_boleto := TRUE; END IF;
      IF (v_forma ->> 'meio') = 'dinheiro' THEN v_tem_dinheiro := TRUE; END IF;
      IF (v_forma ->> 'meio') = 'financiamento_capim' THEN v_tem_capim := TRUE; END IF;
      IF (v_forma ->> 'meio') = 'parceria' THEN v_tem_parceria := TRUE; END IF;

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

    -- Coerência de nomenclatura: impede títulos contraditórios com os meios (ex.: "PIX à vista" sendo só cartão)
    v_titulo_norm := public.normalizar_texto_validacao_v3(v_prop ->> 'titulo');
    IF v_titulo_norm ~ '\mpix\M' AND NOT v_tem_pix THEN
      RAISE EXCEPTION 'TITLE_PAYMENT_MISMATCH: Proposta "%" menciona PIX mas não possui pagamento via PIX.',
        COALESCE(v_prop ->> 'titulo', '')
        USING ERRCODE = '22023';
    END IF;
    IF v_titulo_norm ~ '\m(cartao|credito|debito)\M' AND NOT v_tem_cartao THEN
      RAISE EXCEPTION 'TITLE_PAYMENT_MISMATCH: Proposta "%" menciona Cartão mas não possui pagamento em cartão.',
        COALESCE(v_prop ->> 'titulo', '')
        USING ERRCODE = '22023';
    END IF;
    IF v_titulo_norm ~ '\mboleto\M' AND NOT v_tem_boleto THEN
      RAISE EXCEPTION 'TITLE_PAYMENT_MISMATCH: Proposta "%" menciona Boleto mas não possui pagamento em boleto.',
        COALESCE(v_prop ->> 'titulo', '')
        USING ERRCODE = '22023';
    END IF;
    IF v_titulo_norm ~ '\mdinheiro\M' AND NOT v_tem_dinheiro THEN
      RAISE EXCEPTION 'TITLE_PAYMENT_MISMATCH: Proposta "%" menciona Dinheiro mas não possui pagamento em dinheiro.',
        COALESCE(v_prop ->> 'titulo', '')
        USING ERRCODE = '22023';
    END IF;
    IF v_titulo_norm ~ '\m(capim|financiamento)\M' AND NOT v_tem_capim THEN
      RAISE EXCEPTION 'TITLE_PAYMENT_MISMATCH: Proposta "%" menciona Financiamento Capim mas não possui este meio.',
        COALESCE(v_prop ->> 'titulo', '')
        USING ERRCODE = '22023';
    END IF;
    IF v_titulo_norm ~ '\mparceria\M' AND NOT v_tem_parceria THEN
      RAISE EXCEPTION 'TITLE_PAYMENT_MISMATCH: Proposta "%" menciona Parceria mas não possui este meio.',
        COALESCE(v_prop ->> 'titulo', '')
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

-- 4. Trigger AFTER INSERT OR UPDATE: registra auditoria de desconto elevado (>= 30%) no backend
--    com usuário responsável, data, valor original, valor negociado e percentual,
--    invalidando automaticamente registros antigos se o valor negociado for alterado.
CREATE OR REPLACE FUNCTION public.auditar_desconto_elevado_orcamento_v3()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_formas_json JSONB;
  v_neg_v3 JSONB;
  v_prop JSONB;
  v_prop_id TEXT;
  v_p_base BIGINT;
  v_p_desc BIGINT;
  v_p_final BIGINT;
  v_perc NUMERIC(6,2);
  v_auth_uid UUID := NULL;
  v_auth_email TEXT := NULL;
  v_ja_existe BOOLEAN := FALSE;
BEGIN
  IF NEW.formas_pagamento IS NULL OR left(btrim(NEW.formas_pagamento), 1) <> '{' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_formas_json := NEW.formas_pagamento::JSONB;
  EXCEPTION WHEN OTHERS THEN
    RETURN NEW;
  END;

  v_neg_v3 := CASE
    WHEN v_formas_json ? 'negociacaoV3' AND jsonb_typeof(v_formas_json -> 'negociacaoV3') = 'object'
      THEN v_formas_json -> 'negociacaoV3'
    ELSE v_formas_json
  END;

  IF COALESCE((v_neg_v3 ->> 'schemaVersion')::INT, (v_formas_json ->> 'schemaVersion')::INT, 0) <> 3 THEN
    RETURN NEW;
  END IF;

  IF v_neg_v3 -> 'propostas' IS NULL OR jsonb_typeof(v_neg_v3 -> 'propostas') <> 'array' THEN
    RETURN NEW;
  END IF;

  -- Identidade derivada exclusivamente do servidor (auth.uid / JWT / user_id do registro)
  BEGIN
    v_auth_uid := NULLIF(current_setting('request.jwt.claim.sub', true), '')::UUID;
  EXCEPTION WHEN OTHERS THEN
    v_auth_uid := NULL;
  END;
  IF v_auth_uid IS NULL THEN
    v_auth_uid := NEW.user_id;
  END IF;

  BEGIN
    v_auth_email := NULLIF(current_setting('request.jwt.claim.email', true), '');
  EXCEPTION WHEN OTHERS THEN
    v_auth_email := NULL;
  END;

  FOR v_prop IN SELECT * FROM jsonb_array_elements(v_neg_v3 -> 'propostas')
  LOOP
    v_prop_id := COALESCE(v_prop ->> 'id', 'default');
    v_p_base := ROUND(COALESCE((v_prop ->> 'valorBaseCentavos')::NUMERIC, 0))::BIGINT;
    v_p_desc := ROUND(COALESCE((v_prop ->> 'descontoCentavos')::NUMERIC, 0))::BIGINT;
    v_p_final := ROUND(COALESCE((v_prop ->> 'valorFinalCentavos')::NUMERIC, 0))::BIGINT;

    -- Invalida quaisquer confirmações antigas cujo valor original ou negociado divergir do atual
    UPDATE public.orcamento_descontos_confirmacoes
       SET valido = FALSE,
           invalidado_em = COALESCE(invalidado_em, now())
     WHERE orcamento_id = NEW.id
       AND proposta_id = v_prop_id
       AND valido = TRUE
       AND (
         valor_original_centavos <> v_p_base
         OR valor_negociado_centavos <> v_p_final
         OR v_p_base <= 0
         OR (v_p_desc * 100) < (v_p_base * 30)
         OR COALESCE((v_prop ->> 'descontoElevadoConfirmado')::BOOLEAN, FALSE) IS NOT TRUE
       );

    -- Se desconto >= 30% e confirmado, grava registro auditável no backend (idempotente para o mesmo valor)
    IF v_p_base > 0
       AND (v_p_desc * 100) >= (v_p_base * 30)
       AND COALESCE((v_prop ->> 'descontoElevadoConfirmado')::BOOLEAN, FALSE) IS TRUE THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.orcamento_descontos_confirmacoes
         WHERE orcamento_id = NEW.id
           AND proposta_id = v_prop_id
           AND valido = TRUE
           AND valor_original_centavos = v_p_base
           AND valor_negociado_centavos = v_p_final
      ) INTO v_ja_existe;

      IF NOT v_ja_existe THEN
        v_perc := ROUND((v_p_desc * 100.0) / v_p_base, 2);
        INSERT INTO public.orcamento_descontos_confirmacoes (
          orcamento_id,
          proposta_id,
          user_id,
          usuario_email,
          valor_original_centavos,
          valor_negociado_centavos,
          desconto_centavos,
          percentual_desconto,
          confirmado_em,
          valido
        ) VALUES (
          NEW.id,
          v_prop_id,
          v_auth_uid,
          COALESCE(v_auth_email, NULLIF(v_prop ->> 'descontoElevadoConfirmadoPorEmail', '')),
          v_p_base,
          v_p_final,
          v_p_desc,
          v_perc,
          now(),
          TRUE
        );
      END IF;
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

DROP TRIGGER IF EXISTS trg_auditar_desconto_elevado_orcamento_v3 ON public.orcamentos;
CREATE TRIGGER trg_auditar_desconto_elevado_orcamento_v3
  AFTER INSERT OR UPDATE ON public.orcamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.auditar_desconto_elevado_orcamento_v3();

NOTIFY pgrst, 'reload schema';
