-- Rollback seguro da migration aditiva 20261211_v450_ficha_clinica_sessoes_atendimento_unificado.sql
BEGIN;

DROP INDEX IF EXISTS public.idx_prontuarios_atendimento_grupo;
ALTER TABLE public.prontuarios
  DROP CONSTRAINT IF EXISTS prontuarios_status_atendimento_check,
  DROP COLUMN IF EXISTS status_atendimento,
  DROP COLUMN IF EXISTS atendimento_grupo_id;

DROP INDEX IF EXISTS public.idx_docs_central_atendimento_grupo;
DROP INDEX IF EXISTS public.idx_docs_central_sessoes_ids;
ALTER TABLE public.documentos_clinicos_central
  DROP COLUMN IF EXISTS atendimento_grupo_id,
  DROP COLUMN IF EXISTS sessoes_ids;

DROP INDEX IF EXISTS public.idx_trat_sessoes_doc_ciencia;
DROP INDEX IF EXISTS public.idx_trat_sessoes_atendimento_grupo;
ALTER TABLE public.tratamento_sessoes
  DROP COLUMN IF EXISTS justificativa_assinatura_indisponivel,
  DROP COLUMN IF EXISTS proximos_passos,
  DROP COLUMN IF EXISTS atendimento_grupo_id;

ALTER TABLE public.tratamentos_procedimentos
  DROP CONSTRAINT IF EXISTS tratamentos_procedimentos_sessoes_estimadas_check,
  DROP COLUMN IF EXISTS sessoes_estimadas;

COMMIT;
