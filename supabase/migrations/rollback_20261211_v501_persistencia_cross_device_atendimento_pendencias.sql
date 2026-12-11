-- ============================================================================
-- Rollback V5.0.1 — Persistência cross-device (Atendimento do Dia e Pendências)
-- Seguro e não destrutivo para dados clínicos/financeiros oficiais.
-- ============================================================================

DROP FUNCTION IF EXISTS public.salvar_rascunho_atendimento_v501(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, BOOLEAN);
DROP FUNCTION IF EXISTS public.salvar_gestao_pendencia_v501(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, INTEGER, BOOLEAN);

DROP TABLE IF EXISTS public.rascunhos_atendimento_dia;
DROP TABLE IF EXISTS public.pendencias_gestao_clinica;

NOTIFY pgrst, 'reload schema';
