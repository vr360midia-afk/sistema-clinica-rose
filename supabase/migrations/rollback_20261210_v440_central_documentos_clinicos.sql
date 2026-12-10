-- ==============================================================================
-- ROLLBACK V4.4.0 — CENTRAL DE DOCUMENTOS CLÍNICOS, CONSENTIMENTOS E ORIENTAÇÕES
-- Remove exclusivamente as estruturas aditivas da Central V4.4.0 sem tocar em
-- pacientes, prontuários, orçamentos, contratos, financeiro ou termos existentes.
-- ==============================================================================

DROP TRIGGER IF EXISTS trg_central_docs_clinicos_imutabilidade ON public.documentos_clinicos_central;
DROP FUNCTION IF EXISTS public.proteger_imutabilidade_central_docs_clinicos();

DROP TABLE IF EXISTS public.documentos_clinicos_central;
DROP TABLE IF EXISTS public.biblioteca_modelos_clinicos;

ALTER TABLE public.config_orientacoes_clinicas
  DROP COLUMN IF EXISTS mensagem_whatsapp_documentos_padrao;

NOTIFY pgrst, 'reload schema';
