-- ==============================================================================
-- MIGRATION NÃO DESTRUTIVA: REESTRUTURAÇÃO DE ORÇAMENTOS, PAGAMENTOS V3 E FINANCEIRO
-- Sistema: Clínica Dra. Rosângela
-- Data: 2026-12-03
-- Branch: hotfix/reestruturacao-orcamentos-contratos-financeiro
-- Características:
--   - 100% aditiva e idempotente (nenhum DROP TABLE, DROP COLUMN ou DELETE)
--   - Zero impacto em contratos assinados ou orçamentos legados
--   - Blindagem de confidencialidade de taxas internas também no banco (PostgreSQL RPC)
--   - Garantia de idempotência financeira por (orcamento_id, obrigacao_id)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. COLUNAS ADITIVAS EM ORCAMENTOS E TRANSACOES (IDEMPOTENTES)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.transacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  tipo text NOT NULL,
  descricao text NULL,
  valor numeric NOT NULL DEFAULT 0,
  categoria text NULL,
  data date NOT NULL DEFAULT CURRENT_DATE,
  paciente_id uuid NULL,
  paciente_nome text NULL,
  status text NULL DEFAULT 'pendente',
  consulta_id uuid NULL,
  metodo_pagamento text NULL,
  vencimento text NULL,
  observacoes text NULL,
  taxa_cartao_percentual numeric NULL,
  taxa_cartao_valor numeric NULL,
  parcelas integer NULL,
  valor_parcela numeric NULL,
  valor_liquido numeric NULL,
  parceiro_id uuid NULL,
  parceiro_nome text NULL,
  valor_parceiro numeric NULL,
  orcamento_id uuid NULL,
  comprovantes jsonb NULL DEFAULT '[]'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.transacoes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.transacoes TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.transacoes TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') AND NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'transacoes'
  ) THEN
    CREATE POLICY "transacoes_authenticated_clinica"
      ON public.transacoes
      FOR ALL
      TO authenticated
      USING (user_id = auth.uid() OR user_id = public.clinica_id())
      WITH CHECK (user_id = auth.uid() OR user_id = public.clinica_id());
  END IF;
END $$;

ALTER TABLE public.orcamentos
  ADD COLUMN IF NOT EXISTS titulo text,
  ADD COLUMN IF NOT EXISTS paciente_nome text,
  ADD COLUMN IF NOT EXISTS formas_pagamento text,
  ADD COLUMN IF NOT EXISTS validade text,
  ADD COLUMN IF NOT EXISTS observacoes text,
  ADD COLUMN IF NOT EXISTS ocultar_valor_total boolean DEFAULT false;

ALTER TABLE public.configuracoes
  ADD COLUMN IF NOT EXISTS chave_pix text,
  ADD COLUMN IF NOT EXISTS tipo_chave_pix text,
  ADD COLUMN IF NOT EXISTS favorecido_pix text,
  ADD COLUMN IF NOT EXISTS banco_pix text;

ALTER TABLE public.transacoes
  ADD COLUMN IF NOT EXISTS obrigacao_id text;

ALTER TABLE public.transacoes
  ADD COLUMN IF NOT EXISTS categoria_financeira text;

ALTER TABLE public.transacoes
  ADD COLUMN IF NOT EXISTS operadora_cartao text;

-- Índice único parcial para impedir duplicidade de obrigações financeiras geradas pelo motor V3
-- Não afeta transações legadas onde obrigacao_id IS NULL.
CREATE UNIQUE INDEX IF NOT EXISTS idx_transacoes_orcamento_obrigacao_unique
  ON public.transacoes (orcamento_id, obrigacao_id)
  WHERE obrigacao_id IS NOT NULL AND orcamento_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transacoes_categoria_financeira
  ON public.transacoes (categoria_financeira)
  WHERE categoria_financeira IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. SANITIZAÇÃO BACKEND DE DADOS INTERNOS (TAXAS DE CARTÃO E OPERADORAS)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sanitizar_texto_publico_orcamento(p_texto text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_out text;
BEGIN
  IF p_texto IS NULL THEN
    RETURN NULL;
  END IF;

  v_out := p_texto;
  -- Remove marcadores internos de taxa e valor líquido
  v_out := regexp_replace(v_out, '\s*\[taxa:[^\]]*\]', '', 'gi');
  v_out := regexp_replace(v_out, '\s*\|\s*taxa[^|;\n]*', '', 'gi');
  v_out := regexp_replace(v_out, '\s*[-–—]\s*taxa[^;\n]*', '', 'gi');
  v_out := regexp_replace(v_out, '\s*l[ií]quido\s+estimado[^|;\n]*', '', 'gi');
  -- Remove nomes internos de maquininha/operadora entre parênteses
  v_out := regexp_replace(
    v_out,
    '\s*\((?:InfinitePay|PagBank|PagSeguro|Stone|Cielo|Rede|Getnet|Mercado\s*Pago|SumUp|Ton|Safrapay|Vero|Bin|SafraPay)\)',
    '',
    'gi'
  );
  v_out := regexp_replace(v_out, '[ \t]{2,}', ' ', 'g');

  RETURN trim(v_out);
END;
$$;

CREATE OR REPLACE FUNCTION public.sanitizar_jsonb_publico_orcamento(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
  v_key text;
  v_val jsonb;
  v_elem jsonb;
  v_arr jsonb := '[]'::jsonb;
  v_proibidas text[] := ARRAY[
    '_interno',
    'operadora',
    'operadoraId',
    'operadoraNome',
    'operadoraCartaoId',
    'operadora_cartao',
    'taxaEstimadaPercentual',
    'taxaEstimadaValorCentavos',
    'valorLiquidoEstimadoCentavos',
    'taxaCartaoPercentual',
    'taxaCartaoValor',
    'taxa_cartao_percentual',
    'taxa_cartao_valor',
    'taxaPercentual',
    'taxaValor',
    'valorLiquido',
    'valor_liquido',
    'valorLiquidoEstimado',
    'simulacaoInterna',
    'taxasInternas',
    'receitaLiquidaEstimada'
  ];
BEGIN
  IF p_data IS NULL THEN
    RETURN NULL;
  END IF;

  IF jsonb_typeof(p_data) = 'string' THEN
    RETURN to_jsonb(public.sanitizar_texto_publico_orcamento(p_data #>> '{}'));
  END IF;

  IF jsonb_typeof(p_data) = 'array' THEN
    FOR v_elem IN SELECT value FROM jsonb_array_elements(p_data)
    LOOP
      v_arr := v_arr || jsonb_build_array(public.sanitizar_jsonb_publico_orcamento(v_elem));
    END LOOP;
    RETURN v_arr;
  END IF;

  IF jsonb_typeof(p_data) = 'object' THEN
    v_result := '{}'::jsonb;
    FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_data)
    LOOP
      IF NOT (v_key = ANY(v_proibidas)) AND left(v_key, 1) <> '_' THEN
        v_result := v_result || jsonb_build_object(
          v_key,
          public.sanitizar_jsonb_publico_orcamento(v_val)
        );
      END IF;
    END LOOP;
    RETURN v_result;
  END IF;

  RETURN p_data;
END;
$$;

CREATE OR REPLACE FUNCTION public.sanitizar_formas_pagamento_publico(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_parsed jsonb;
BEGIN
  IF p_raw IS NULL OR trim(p_raw) = '' THEN
    RETURN p_raw;
  END IF;

  BEGIN
    v_parsed := p_raw::jsonb;
    RETURN public.sanitizar_jsonb_publico_orcamento(v_parsed)::text;
  EXCEPTION WHEN OTHERS THEN
    RETURN public.sanitizar_texto_publico_orcamento(p_raw);
  END;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. ATUALIZAÇÃO SEGURA DO RPC PÚBLICO obter_orcamento_publico
--    - Remove taxas/operadoras internas diretamente no PostgreSQL
--    - Expõe ocultarValorTotal
--    - Nunca retorna chave PIX fictícia/placeholder
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.obter_orcamento_publico(
  p_identificador text,
  p_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_id text;
  v_clean_token text;
  v_code8 text := NULL;
  v_orc record;
  v_clinica record;
  v_paciente_nome text := NULL;
  v_contrato_status text := NULL;
  v_contrato_identificador text := NULL;
  v_snap jsonb;
  v_token_salvo text;
  v_expira_em timestamptz;
  v_ocultar_total boolean := false;
  v_chave_pix text := NULL;
BEGIN
  v_clean_id := trim(COALESCE(p_identificador, ''));
  v_clean_token := trim(COALESCE(p_token, ''));

  IF v_clean_id = '' OR v_clean_token = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Identificador e token são obrigatórios', 'code', 'INVALID_PARAM');
  END IF;

  IF v_clean_id ~* '^(ORC|CTR)-[0-9A-F]{8}$' THEN
    v_code8 := upper(substring(v_clean_id from 5 for 8));
  ELSIF v_clean_id ~* '^[0-9A-F]{8}$' THEN
    v_code8 := upper(v_clean_id);
  ELSIF v_clean_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_code8 := upper(substring(v_clean_id from 1 for 8));
  END IF;

  SELECT * INTO v_orc
  FROM public.orcamentos
  WHERE (
    (v_clean_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND id::text = v_clean_id)
    OR (v_code8 IS NOT NULL AND id::text ILIKE lower(v_code8) || '-%')
    OR (identificador = v_clean_id)
    OR (identificador = upper(v_clean_id))
    OR (v_code8 IS NOT NULL AND identificador = 'ORC-' || v_code8)
    OR (v_code8 IS NOT NULL AND identificador = 'CTR-' || v_code8)
    OR (v_code8 IS NOT NULL AND identificador = v_code8)
    OR (assinatura_paciente->>'identificador' = v_clean_id)
    OR (assinatura_paciente->>'identificador' = upper(v_clean_id))
    OR (v_code8 IS NOT NULL AND assinatura_paciente->>'identificador' = 'ORC-' || v_code8)
    OR (v_code8 IS NOT NULL AND assinatura_paciente->>'identificador' = 'CTR-' || v_code8)
    OR (v_code8 IS NOT NULL AND assinatura_paciente->>'identificador' = v_code8)
    OR (token_assinatura = v_clean_token)
  )
  ORDER BY criado_em DESC
  LIMIT 1;

  IF v_orc.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Orçamento não encontrado. Verifique o link ou solicite um novo à clínica.', 'code', 'NOT_FOUND');
  END IF;

  v_snap := COALESCE(v_orc.assinatura_paciente, '{}'::jsonb);
  v_token_salvo := COALESCE(v_orc.token_assinatura, v_snap->>'token', v_snap->>'tokenAssinatura');

  IF v_token_salvo IS NULL OR v_token_salvo <> v_clean_token THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Token de segurança inválido. Acesso não autorizado.', 'code', 'INVALID_TOKEN');
  END IF;

  v_expira_em := COALESCE(v_orc.data_expiracao_link, (v_snap->>'dataExpiracaoLink')::timestamptz);
  IF v_expira_em IS NOT NULL AND v_expira_em < now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta proposta de orçamento expirou. Solicite uma nova à clínica.', 'code', 'EXPIRED_TOKEN', 'isExpirado', true);
  END IF;

  SELECT * INTO v_clinica FROM public.configuracoes LIMIT 1;

  IF v_orc.paciente_id IS NOT NULL THEN
    SELECT nome INTO v_paciente_nome FROM public.pacientes WHERE id = v_orc.paciente_id LIMIT 1;
  END IF;

  IF v_orc.contrato_id IS NOT NULL OR v_snap->>'contratoId' IS NOT NULL THEN
    SELECT itens->>'status', itens->>'contratoId'
    INTO v_contrato_status, v_contrato_identificador
    FROM public.documentos_clinicos
    WHERE tipo = 'contrato'
      AND (
        id::text = COALESCE(v_orc.contrato_id, v_snap->>'contratoId')
        OR itens->>'contratoId' = COALESCE(v_orc.contrato_id, v_snap->>'contratoId')
      )
    LIMIT 1;
  END IF;

  v_ocultar_total := COALESCE(
    v_orc.ocultar_valor_total,
    (v_snap->>'ocultarValorTotal')::boolean,
    (v_snap->>'ocultar_valor_total')::boolean,
    false
  );

  -- Validação defensiva de chave PIX (bloqueia chaves fictícias/placeholder)
  BEGIN
    v_chave_pix := NULLIF(trim(COALESCE((to_jsonb(v_clinica)->>'chave_pix'), '')), '');
    IF v_chave_pix IS NOT NULL AND regexp_replace(v_chave_pix, '\D', '', 'g') IN ('82987654321', '12345678900', '00000000000', '11111111111', '00000000000000') THEN
      v_chave_pix := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_chave_pix := NULL;
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_orc.id,
    'identificador', COALESCE(v_orc.identificador, v_snap->>'identificador', 'ORC-' || upper(substring(v_orc.id::text from 1 for 8))),
    'titulo', COALESCE(v_orc.titulo, 'Plano de tratamento'),
    'itens', COALESCE(v_orc.itens, '[]'::jsonb),
    'desconto', COALESCE(v_orc.desconto, 0),
    'total', COALESCE(v_orc.total, 0),
    'ocultarValorTotal', v_ocultar_total,
    'status', COALESCE(v_orc.status, v_snap->>'status', 'enviado'),
    'versao', COALESCE(v_orc.versao, (v_snap->>'versao')::integer, 1),
    'validade', v_orc.validade,
    'observacoes', v_orc.observacoes,
    'formasPagamento', public.sanitizar_formas_pagamento_publico(v_orc.formas_pagamento),
    'fotosPlanejamento', COALESCE(v_orc.fotos_planejamento, v_snap->'fotosPlanejamento', '[]'::jsonb),
    'solicitacoesAjuste', COALESCE(v_orc.solicitacoes_ajuste, v_snap->'solicitacoesAjuste', '[]'::jsonb),
    'historicoVersoes', COALESCE(v_orc.historico_versoes, v_snap->'historicoVersoes', '[]'::jsonb),
    'pacienteId', v_orc.paciente_id,
    'pacienteNome', COALESCE(v_orc.paciente_nome, v_paciente_nome, 'Paciente'),
    'aprovadoEm', COALESCE(v_orc.aprovado_em, v_orc.data_assinatura, (v_snap->>'aprovadoEm')::timestamptz),
    'condicaoEscolhida', public.sanitizar_jsonb_publico_orcamento(COALESCE(v_orc.condicao_escolhida, v_snap->'condicaoEscolhida')),
    'contratoId', COALESCE(v_orc.contrato_id, v_snap->>'contratoId'),
    'contratoToken', COALESCE(v_orc.contrato_token, v_snap->>'contratoToken'),
    'contratoStatus', v_contrato_status,
    'contratoIdentificador', v_contrato_identificador,
    'clinica', jsonb_build_object(
      'nome', COALESCE(v_clinica.nome_clinica, 'Clínica Odontológica'),
      'logoUrl', v_clinica.logo_url,
      'telefone', COALESCE(v_clinica.telefone, v_clinica.whatsapp_numero),
      'email', v_clinica.email,
      'dentistaResponsavel', v_clinica.dentista_responsavel,
      'cro', v_clinica.cro,
      'chavePix', v_chave_pix,
      'favorecidoPix', COALESCE(to_jsonb(v_clinica)->>'favorecido_pix', v_clinica.nome_clinica),
      'bancoPix', to_jsonb(v_clinica)->>'banco_pix'
    )
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
