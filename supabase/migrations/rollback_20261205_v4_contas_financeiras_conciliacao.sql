-- ============================================================================
-- ROLLBACK NÃO DESTRUTIVO V4: CONTAS FINANCEIRAS E CONCILIAÇÃO BANCÁRIA
-- Remove apenas RPCs da V4 preservando 100% dos dados históricos gravados.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.rpc_registrar_ajuste_conciliacao(uuid, uuid, bigint, timestamptz, text);
DROP FUNCTION IF EXISTS public.rpc_pagar_fatura_cartao(uuid, uuid, bigint, date, text);
DROP FUNCTION IF EXISTS public.rpc_liquidar_recebivel_cartao(uuid, uuid, bigint, date, bigint);
DROP FUNCTION IF EXISTS public.rpc_executar_transferencia_contas(uuid, uuid, bigint, timestamptz, text, text);

-- Não executa DROP TABLE nem DROP COLUMN para preservar integralmente todos os registros financeiros.
NOTIFY pgrst, 'reload schema';

COMMIT;
