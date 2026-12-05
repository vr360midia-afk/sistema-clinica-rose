-- ==============================================================================
-- ROLLBACK: HOTFIX V4.0.1 - RESTAURA garantir_imutabilidade_contrato_v3() DA V4.0.0
-- (Equivalente exato a 20261108_ajuste_equivalencia_versao_retificacao.sql)
-- ==============================================================================

-- Para reverter, basta reaplicar:
--   supabase/migrations/20261108_ajuste_equivalencia_versao_retificacao.sql
-- Este script é idempotente e não altera tabelas, colunas ou registros existentes.
SELECT 'Para rollback imediato do trigger, execute supabase/migrations/20261108_ajuste_equivalencia_versao_retificacao.sql' AS instrucao_rollback;
