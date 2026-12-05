-- ============================================================================
-- MIGRATION V4.1 (ADITIVA E IDEMPOTENTE): BLINDAGEM DE INTEGRIDADE E REVERSÕES
-- 1. Trigger BEFORE DELETE impedindo exclusão de conta financeira com movimentos vinculados.
-- 2. RPC atômica e idempotente rpc_estornar_transferencia_contas (cancelamento/reversão).
-- 3. RPC atômica rpc_conciliar_item_extrato e rpc_reverter_conciliacao_item (conciliação manual e reversão).
-- 100% não destrutiva e reversível.
-- ============================================================================

BEGIN;

-- Coluna aditiva para rastrear diretamente a transação vinculada ao item do extrato
-- (permite reversão atômica mesmo antes do fechamento de uma conciliação formal)
ALTER TABLE public.extratos_importados
  ADD COLUMN IF NOT EXISTS transacao_conciliada_id uuid REFERENCES public.transacoes(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- 1. TRIGGER: IMPEDIR EXCLUSÃO FÍSICA DE CONTA COM MOVIMENTAÇÕES VINCULADAS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_impedir_exclusao_conta_com_movimentos()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_qtd bigint := 0;
BEGIN
  SELECT
    (SELECT count(*) FROM public.transacoes WHERE conta_financeira_id = OLD.id) +
    (SELECT count(*) FROM public.transferencias_contas WHERE conta_origem_id = OLD.id OR conta_destino_id = OLD.id) +
    (SELECT count(*) FROM public.recebiveis_cartao WHERE conta_operadora_id = OLD.id OR conta_destino_id = OLD.id) +
    (SELECT count(*) FROM public.faturas_cartao WHERE conta_cartao_id = OLD.id OR conta_pagamento_id = OLD.id) +
    (SELECT count(*) FROM public.conciliacoes_bancarias WHERE conta_financeira_id = OLD.id) +
    (SELECT count(*) FROM public.ajustes_saldo_conta WHERE conta_financeira_id = OLD.id) +
    (SELECT count(*) FROM public.extratos_importados WHERE conta_financeira_id = OLD.id)
  INTO v_qtd;

  IF v_qtd > 0 THEN
    RAISE EXCEPTION 'Não é permitido excluir a conta "%" pois existem % movimentação(ões)/registro(s) vinculado(s). Utilize o arquivamento (inativação) para preservar o histórico financeiro.', OLD.nome, v_qtd;
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_impedir_exclusao_conta_com_movimentos ON public.contas_financeiras;
CREATE TRIGGER trg_impedir_exclusao_conta_com_movimentos
  BEFORE DELETE ON public.contas_financeiras
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_impedir_exclusao_conta_com_movimentos();

-- ----------------------------------------------------------------------------
-- 2. RPC ATÔMICA E IDEMPOTENTE: ESTORNO / CANCELAMENTO DE TRANSFERÊNCIA INTERNA
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_estornar_transferencia_contas(
  p_transferencia_id uuid,
  p_motivo text DEFAULT 'Cancelamento de transferência interna'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinica_id uuid := public.clinica_id();
  v_email text := coalesce(auth.jwt()->>'email', '');
  v_trf record;
  v_motivo text := coalesce(NULLIF(trim(coalesce(p_motivo, '')), ''), 'Cancelamento de transferência interna');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para estornar transferência.';
  END IF;

  IF NOT public.usuario_tem_permissao_financeira_v4(v_clinica_id, 'operar') THEN
    RAISE EXCEPTION 'Sem permissão financeira para estornar transferências entre contas.';
  END IF;

  SELECT * INTO v_trf
  FROM public.transferencias_contas
  WHERE id = p_transferencia_id AND clinica_id = v_clinica_id
  FOR UPDATE;

  IF v_trf.id IS NULL THEN
    RAISE EXCEPTION 'Transferência não encontrada na clínica ativa.';
  END IF;

  -- Idempotência estrita: se já estornada, retorna sem duplicar
  IF v_trf.status = 'estornada' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotente', true,
      'transferencia_id', v_trf.id,
      'status', v_trf.status
    );
  END IF;

  -- Trava ordenada das duas contas para consistência concorrente
  IF v_trf.conta_origem_id < v_trf.conta_destino_id THEN
    PERFORM 1 FROM public.contas_financeiras WHERE id = v_trf.conta_origem_id AND clinica_id = v_clinica_id FOR UPDATE;
    PERFORM 1 FROM public.contas_financeiras WHERE id = v_trf.conta_destino_id AND clinica_id = v_clinica_id FOR UPDATE;
  ELSE
    PERFORM 1 FROM public.contas_financeiras WHERE id = v_trf.conta_destino_id AND clinica_id = v_clinica_id FOR UPDATE;
    PERFORM 1 FROM public.contas_financeiras WHERE id = v_trf.conta_origem_id AND clinica_id = v_clinica_id FOR UPDATE;
  END IF;

  -- Reverte atomicamente as duas pernas da transferência (marcadas como estornado, preservando trilha auditável)
  UPDATE public.transacoes
  SET status = 'estornado',
      observacoes = coalesce(observacoes, '') || ' [estornado_em:' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|motivo:' || left(v_motivo, 120) || ']',
      atualizado_em = now()
  WHERE id IN (v_trf.transacao_saida_id, v_trf.transacao_entrada_id)
    AND transferencia_id = v_trf.id;

  UPDATE public.transferencias_contas
  SET status = 'estornada'
  WHERE id = v_trf.id;

  INSERT INTO public.audit_logs (user_id, acao, entidade, entidade_id, descricao, ator_email, dados)
  VALUES (
    v_uid, 'estornar', 'transferencia_conta', v_trf.id::text,
    'Transferência interna estornada: ' || v_motivo,
    v_email,
    jsonb_build_object(
      'valor_centavos', v_trf.valor_centavos,
      'conta_origem_id', v_trf.conta_origem_id,
      'conta_destino_id', v_trf.conta_destino_id,
      'transacao_saida_id', v_trf.transacao_saida_id,
      'transacao_entrada_id', v_trf.transacao_entrada_id
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'idempotente', false,
    'transferencia_id', v_trf.id,
    'status', 'estornada',
    'transacao_saida_id', v_trf.transacao_saida_id,
    'transacao_entrada_id', v_trf.transacao_entrada_id
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. RPCs ATÔMICAS DE CONCILIAÇÃO MANUAL E REVERSÃO DE ITEM DO EXTRATO
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_conciliar_item_extrato(
  p_extrato_item_id uuid,
  p_transacao_id uuid,
  p_conciliacao_id uuid DEFAULT NULL,
  p_valor_alocado_centavos bigint DEFAULT NULL,
  p_tipo_vinculo text DEFAULT 'exato'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinica_id uuid := public.clinica_id();
  v_ext record;
  v_tx record;
  v_conc_id uuid := p_conciliacao_id;
  v_valor bigint;
  v_tipo text := coalesce(NULLIF(trim(coalesce(p_tipo_vinculo, '')), ''), 'exato');
BEGIN
  IF v_uid IS NULL OR NOT public.usuario_tem_permissao_financeira_v4(v_clinica_id, 'conciliar') THEN
    RAISE EXCEPTION 'Sem permissão de conciliação bancária.';
  END IF;

  IF v_tipo NOT IN ('exato', 'parcial', 'taxa', 'estorno', 'transferencia', 'manual') THEN
    RAISE EXCEPTION 'Tipo de vínculo de conciliação inválido: %', v_tipo;
  END IF;

  SELECT * INTO v_ext
  FROM public.extratos_importados
  WHERE id = p_extrato_item_id AND clinica_id = v_clinica_id
  FOR UPDATE;

  IF v_ext.id IS NULL THEN
    RAISE EXCEPTION 'Item de extrato não encontrado na clínica ativa.';
  END IF;

  IF v_ext.status_match = 'conciliado' THEN
    RETURN jsonb_build_object('ok', true, 'idempotente', true, 'extrato_item_id', v_ext.id, 'transacao_id', p_transacao_id);
  END IF;

  SELECT * INTO v_tx
  FROM public.transacoes
  WHERE id = p_transacao_id AND user_id = v_clinica_id
  FOR UPDATE;

  IF v_tx.id IS NULL THEN
    RAISE EXCEPTION 'Transação não encontrada na clínica ativa.';
  END IF;

  IF v_tx.conciliado THEN
    RAISE EXCEPTION 'Esta transação já está conciliada com outro item de extrato. Reverta a conciliação anterior antes de revincular.';
  END IF;

  v_valor := coalesce(p_valor_alocado_centavos, v_ext.valor_centavos);
  IF v_valor IS NULL OR v_valor <= 0 THEN
    RAISE EXCEPTION 'Valor alocado na conciliação deve ser maior que zero.';
  END IF;

  UPDATE public.extratos_importados
  SET status_match = 'conciliado',
      transacao_conciliada_id = v_tx.id,
      conciliacao_id = coalesce(v_conc_id, conciliacao_id)
  WHERE id = v_ext.id;

  UPDATE public.transacoes
  SET conciliado = true,
      conciliado_em = now(),
      conciliacao_id = coalesce(v_conc_id, conciliacao_id),
      atualizado_em = now()
  WHERE id = v_tx.id;

  IF v_conc_id IS NOT NULL THEN
    INSERT INTO public.conciliacao_itens (
      clinica_id, conciliacao_id, extrato_item_id, transacao_id, valor_alocado_centavos, tipo_vinculo
    ) VALUES (
      v_clinica_id, v_conc_id, v_ext.id, v_tx.id, v_valor, v_tipo
    );
  END IF;

  INSERT INTO public.audit_logs (user_id, acao, entidade, entidade_id, descricao, dados)
  VALUES (
    v_uid, 'conciliar', 'extrato_importado', v_ext.id::text,
    'Item de extrato conciliado (' || v_tipo || ')',
    jsonb_build_object('transacao_id', v_tx.id, 'valor_alocado_centavos', v_valor, 'tipo_vinculo', v_tipo)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'idempotente', false,
    'extrato_item_id', v_ext.id,
    'transacao_id', v_tx.id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_reverter_conciliacao_item(
  p_extrato_item_id uuid,
  p_motivo text DEFAULT 'Reversão manual de conciliação'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinica_id uuid := public.clinica_id();
  v_ext record;
  v_tx_ids uuid[];
  v_motivo text := coalesce(NULLIF(trim(coalesce(p_motivo, '')), ''), 'Reversão manual de conciliação');
BEGIN
  IF v_uid IS NULL OR NOT public.usuario_tem_permissao_financeira_v4(v_clinica_id, 'conciliar') THEN
    RAISE EXCEPTION 'Sem permissão para reverter conciliação bancária.';
  END IF;

  SELECT * INTO v_ext
  FROM public.extratos_importados
  WHERE id = p_extrato_item_id AND clinica_id = v_clinica_id
  FOR UPDATE;

  IF v_ext.id IS NULL THEN
    RAISE EXCEPTION 'Item de extrato não encontrado na clínica ativa.';
  END IF;

  IF v_ext.status_match <> 'conciliado' THEN
    RETURN jsonb_build_object('ok', true, 'idempotente', true, 'extrato_item_id', v_ext.id, 'status_match', v_ext.status_match);
  END IF;

  SELECT array_agg(DISTINCT transacao_id) INTO v_tx_ids
  FROM public.conciliacao_itens
  WHERE extrato_item_id = v_ext.id AND clinica_id = v_clinica_id AND transacao_id IS NOT NULL;

  IF v_ext.transacao_conciliada_id IS NOT NULL THEN
    v_tx_ids := array_append(coalesce(v_tx_ids, ARRAY[]::uuid[]), v_ext.transacao_conciliada_id);
  END IF;

  DELETE FROM public.conciliacao_itens
  WHERE extrato_item_id = v_ext.id AND clinica_id = v_clinica_id;

  IF v_tx_ids IS NOT NULL AND array_length(v_tx_ids, 1) > 0 THEN
    UPDATE public.transacoes
    SET conciliado = false,
        conciliado_em = NULL,
        conciliacao_id = NULL,
        atualizado_em = now()
    WHERE id = ANY(v_tx_ids) AND user_id = v_clinica_id;
  ELSIF v_ext.conciliacao_id IS NOT NULL THEN
    UPDATE public.transacoes
    SET conciliado = false,
        conciliado_em = NULL,
        conciliacao_id = NULL,
        atualizado_em = now()
    WHERE conciliacao_id = v_ext.conciliacao_id
      AND conta_financeira_id = v_ext.conta_financeira_id
      AND user_id = v_clinica_id;
  END IF;

  UPDATE public.extratos_importados
  SET status_match = 'pendente',
      transacao_conciliada_id = NULL,
      conciliacao_id = NULL
  WHERE id = v_ext.id;

  INSERT INTO public.audit_logs (user_id, acao, entidade, entidade_id, descricao, dados)
  VALUES (
    v_uid, 'reverter_conciliacao', 'extrato_importado', v_ext.id::text,
    'Conciliação de item revertida: ' || v_motivo,
    jsonb_build_object('transacoes_revertidas', coalesce(v_tx_ids, ARRAY[]::uuid[]))
  );

  RETURN jsonb_build_object(
    'ok', true,
    'idempotente', false,
    'extrato_item_id', v_ext.id,
    'status_match', 'pendente',
    'transacoes_revertidas', coalesce(v_tx_ids, ARRAY[]::uuid[])
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_impedir_exclusao_conta_com_movimentos() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_estornar_transferencia_contas(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_estornar_transferencia_contas(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.rpc_conciliar_item_extrato(uuid, uuid, uuid, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_conciliar_item_extrato(uuid, uuid, uuid, bigint, text) TO authenticated;
REVOKE ALL ON FUNCTION public.rpc_reverter_conciliacao_item(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_reverter_conciliacao_item(uuid, text) TO authenticated;

-- Round-trip seguro pós-rollback: se houver movimentações internas V4 arquivadas durante um rollback para V3.0.2,
-- restaura automaticamente o status original 'pago' ao reativar a V4 (100% sem perdas).
UPDATE public.transacoes
SET status = 'pago',
    observacoes = regexp_replace(coalesce(observacoes, ''), '\s*\[v4_rollback_status_anterior:[^\]]*\]', '', 'g'),
    atualizado_em = now()
WHERE status = 'v4_interno_arquivado'
  AND coalesce(observacoes, '') LIKE '%[v4_rollback_status_anterior:pago]%';

NOTIFY pgrst, 'reload schema';

COMMIT;
