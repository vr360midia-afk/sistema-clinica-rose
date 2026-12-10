-- =============================================================================
-- ROLLBACK NÃO DESTRUTIVO — V4.5.0 (PRESERVA 100% DOS NOVOS REGISTROS!)
--
-- Remove apenas o trigger automático de sincronização em orcamentos, mantendo
-- intactos todos os prontuários, sessões, etapas, documentos clínicos, PDFs e
-- assinaturas criados após a implantação da V4.5.0.
-- =============================================================================

BEGIN;

DROP TRIGGER IF EXISTS trg_orcamento_aprovado_sync_ficha_clinica ON public.orcamentos;
DROP FUNCTION IF EXISTS public.fn_trg_orcamento_sync_ficha_clinica();

COMMIT;
