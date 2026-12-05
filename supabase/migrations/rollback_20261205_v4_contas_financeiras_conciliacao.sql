-- ============================================================================
-- ROLLBACK NÃO DESTRUTIVO V4: CONTAS FINANCEIRAS E CONCILIAÇÃO BANCÁRIA
-- Compatível com dados criados após uma eventual publicação:
-- Remove apenas RPCs e trigger da V4 preservando 100% dos dados históricos gravados.
-- ============================================================================

BEGIN;

DROP TRIGGER IF EXISTS trg_impedir_exclusao_conta_com_movimentos ON public.contas_financeiras;
DROP FUNCTION IF EXISTS public.fn_impedir_exclusao_conta_com_movimentos();
DROP FUNCTION IF EXISTS public.rpc_reverter_conciliacao_item(uuid, text);
DROP FUNCTION IF EXISTS public.rpc_conciliar_item_extrato(uuid, uuid, uuid, bigint, text);
DROP FUNCTION IF EXISTS public.rpc_estornar_transferencia_contas(uuid, text);
DROP FUNCTION IF EXISTS public.rpc_registrar_ajuste_conciliacao(uuid, uuid, bigint, timestamptz, text);
DROP FUNCTION IF EXISTS public.rpc_pagar_fatura_cartao(uuid, uuid, bigint, date, text);
DROP FUNCTION IF EXISTS public.rpc_liquidar_recebivel_cartao(uuid, uuid, bigint, date, bigint);
DROP FUNCTION IF EXISTS public.rpc_executar_transferencia_contas(uuid, uuid, bigint, timestamptz, text, text);

-- Não executa DROP TABLE nem DROP COLUMN para preservar integralmente todos os registros financeiros
-- (inclusive transações, transferências, conciliações e ajustes criados durante a operação da V4).
NOTIFY pgrst, 'reload schema';

COMMIT;
