-- ============================================================================
-- ROLLBACK NÃO DESTRUTIVO V4 -> V3.0.2 (PRESERVA REGISTROS E CONSISTÊNCIA DRE)
-- Compatível com dados criados após a publicação da V4:
-- 1. Remove apenas RPCs e trigger da V4 (ZERO DROP TABLE / ZERO DROP COLUMN / ZERO DELETE).
-- 2. Preserva 100% das movimentações operacionais (PIX, cartão, dinheiro, boleto, despesas).
-- 3. Arquiva logicamente o status de movimentações internas exclusivas da V4
--    (transferências internas, pagamentos de fatura, ajustes de conciliação e repasses)
--    para 'v4_interno_arquivado' (registrando o status anterior em observacoes),
--    garantindo que a V3.0.2 (490dba9) NÃO contabilize transferências internas como
--    receitas ou despesas no DRE nem em contas pendentes.
--    Ao reativar a V4, a migration 20261205_v4_hardening_integridade_reversao.sql
--    restaura automaticamente esses registros para 'pago' (round-trip 100% sem perdas).
-- ============================================================================

BEGIN;

-- Preserva consistência financeira na V3.0.2 sem apagar nenhum registro criado pela V4
UPDATE public.transacoes
SET observacoes = coalesce(observacoes, '') || ' [v4_rollback_status_anterior:' || coalesce(status, 'pago') || ']',
    status = 'v4_interno_arquivado',
    atualizado_em = now()
WHERE (
        coalesce(natureza_movimento, 'operacional') IN (
          'transferencia_saida',
          'transferencia_entrada',
          'pagamento_fatura',
          'ajuste_conciliacao',
          'repasse_operadora',
          'taxa_embutida_legado'
        )
        OR excluido_dupla_taxa_legado = true
      )
  AND coalesce(status, '') <> 'v4_interno_arquivado'
  AND coalesce(status, '') NOT IN ('estornado', 'cancelado');

DROP TRIGGER IF EXISTS trg_impedir_exclusao_conta_com_movimentos ON public.contas_financeiras;
DROP FUNCTION IF EXISTS public.fn_impedir_exclusao_conta_com_movimentos();
DROP FUNCTION IF EXISTS public.rpc_reverter_conciliacao_item(uuid, text);
DROP FUNCTION IF EXISTS public.rpc_conciliar_item_extrato(uuid, uuid, uuid, bigint, text);
DROP FUNCTION IF EXISTS public.rpc_estornar_transferencia_contas(uuid, text);
DROP FUNCTION IF EXISTS public.rpc_registrar_ajuste_conciliacao(uuid, uuid, bigint, timestamptz, text);
DROP FUNCTION IF EXISTS public.rpc_pagar_fatura_cartao(uuid, uuid, bigint, date, text);
DROP FUNCTION IF EXISTS public.rpc_liquidar_recebivel_cartao(uuid, uuid, bigint, date, bigint);
DROP FUNCTION IF EXISTS public.rpc_executar_transferencia_contas(uuid, uuid, bigint, timestamptz, text, text);

NOTIFY pgrst, 'reload schema';

COMMIT;
