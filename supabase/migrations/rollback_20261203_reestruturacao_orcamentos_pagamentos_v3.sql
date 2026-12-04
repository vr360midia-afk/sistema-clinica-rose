-- ==============================================================================
-- ROLLBACK NÃO DESTRUTIVO E SEGURO: 20261203_reestruturacao_orcamentos_pagamentos_v3
-- Regras de segurança (Item 7):
--   - Preserva todas as colunas aditivas e todos os registros V3 gravados (zero perda)
--   - Remove apenas os índices novos, se necessário para transição
--   - MANTÉM a sanitização backend de taxas internas e o bloqueio de chave PIX fictícia
--     em obter_orcamento_publico para que um rollback NUNCA reintroduza vazamentos!
-- ==============================================================================

DROP INDEX IF EXISTS public.idx_transacoes_orcamento_obrigacao_unique;
DROP INDEX IF EXISTS public.idx_transacoes_categoria_financeira;

-- Mantém obter_orcamento_publico compatível com versões anteriores do frontend,
-- mas PRESERVA integralmente a blindagem de taxas internas e filtro de chave PIX!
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
      'chavePix', v_chave_pix
    )
  );
END;
$$;

-- Remove triggers de validação V3 (20261204) mantendo 100% dos registros e auditorias preservados
DROP TRIGGER IF EXISTS trg_validar_consistencia_financeira_orcamento_v3 ON public.orcamentos;
DROP TRIGGER IF EXISTS trg_auditar_desconto_elevado_orcamento_v3 ON public.orcamentos;

