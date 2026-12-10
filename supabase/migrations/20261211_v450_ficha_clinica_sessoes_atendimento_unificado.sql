-- =============================================================================
-- V4.5.0 — MIGRATION ADITIVA: FICHA CLÍNICA, SESSÕES FLEXÍVEIS E ATENDIMENTO UNIFICADO
--
-- 100% ADITIVA e segura para registros históricos:
-- - NÃO remove colunas, NÃO altera documentos assinados, NÃO gera lançamentos financeiros.
-- - Preserva integralmente RLS e isolamento multi-clínica.
-- =============================================================================

BEGIN;

-- 1. tratamentos_procedimentos: estimativa opcional de sessões (NUNCA conclui automaticamente)
--    e classificação comercial adicional 'incluido_tratamento'
ALTER TABLE public.tratamentos_procedimentos
  ADD COLUMN IF NOT EXISTS sessoes_estimadas INTEGER;

ALTER TABLE public.tratamentos_procedimentos
  DROP CONSTRAINT IF EXISTS tratamentos_procedimentos_sessoes_estimadas_check;

ALTER TABLE public.tratamentos_procedimentos
  ADD CONSTRAINT tratamentos_procedimentos_sessoes_estimadas_check
  CHECK (sessoes_estimadas IS NULL OR sessoes_estimadas >= 1);

ALTER TABLE public.tratamentos_procedimentos
  DROP CONSTRAINT IF EXISTS tratamentos_procedimentos_tipo_valor_check;

ALTER TABLE public.tratamentos_procedimentos
  ADD CONSTRAINT tratamentos_procedimentos_tipo_valor_check
  CHECK (
    tipo_valor = ANY (ARRAY[
      'nao_informado'::text,
      'gratuito'::text,
      'contratado'::text,
      'adicional_cobrado'::text,
      'incluido_tratamento'::text
    ])
  );

-- 2. tratamento_sessoes: agrupador explícito de atendimento, próximos passos e justificativa de assinatura indisponível
ALTER TABLE public.tratamento_sessoes
  ADD COLUMN IF NOT EXISTS atendimento_grupo_id UUID,
  ADD COLUMN IF NOT EXISTS proximos_passos TEXT,
  ADD COLUMN IF NOT EXISTS justificativa_assinatura_indisponivel TEXT;

CREATE INDEX IF NOT EXISTS idx_trat_sessoes_atendimento_grupo
  ON public.tratamento_sessoes (paciente_id, atendimento_grupo_id)
  WHERE atendimento_grupo_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_trat_sessoes_doc_ciencia
  ON public.tratamento_sessoes (documento_ciencia_id)
  WHERE documento_ciencia_id IS NOT NULL;

-- 3. documentos_clinicos_central: vínculo 1:N de um único documento assinado com múltiplas sessões do atendimento
ALTER TABLE public.documentos_clinicos_central
  ADD COLUMN IF NOT EXISTS sessoes_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS atendimento_grupo_id UUID;

CREATE INDEX IF NOT EXISTS idx_docs_central_sessoes_ids
  ON public.documentos_clinicos_central USING GIN (sessoes_ids);

CREATE INDEX IF NOT EXISTS idx_docs_central_atendimento_grupo
  ON public.documentos_clinicos_central (paciente_id, atendimento_grupo_id)
  WHERE atendimento_grupo_id IS NOT NULL;

-- Backfill seguro: se já existe sessao_id unitária, garante presença em sessoes_ids sem alterar documentos assinados
UPDATE public.documentos_clinicos_central
SET sessoes_ids = ARRAY[sessao_id]
WHERE sessao_id IS NOT NULL
  AND (sessoes_ids IS NULL OR cardinality(sessoes_ids) = 0);

-- 4. prontuarios: identificador de grupo de atendimento e suporte a rascunho de atendimento
ALTER TABLE public.prontuarios
  ADD COLUMN IF NOT EXISTS atendimento_grupo_id UUID,
  ADD COLUMN IF NOT EXISTS status_atendimento TEXT NOT NULL DEFAULT 'finalizado';

ALTER TABLE public.prontuarios
  DROP CONSTRAINT IF EXISTS prontuarios_status_atendimento_check;

ALTER TABLE public.prontuarios
  ADD CONSTRAINT prontuarios_status_atendimento_check
  CHECK (status_atendimento = ANY (ARRAY['rascunho'::text, 'finalizado'::text]));

CREATE INDEX IF NOT EXISTS idx_prontuarios_atendimento_grupo
  ON public.prontuarios (paciente_id, atendimento_grupo_id)
  WHERE atendimento_grupo_id IS NOT NULL;

COMMIT;
