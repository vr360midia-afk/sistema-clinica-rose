-- ============================================================================
-- Migration V4.9.0: Configuração de Inteligência Financeira (Aditiva)
-- ============================================================================
-- Armazena custos cadastrados por procedimento, premissas de hora clínica e
-- metas mensais na tabela configuracoes (protegida por RLS da clínica, zero
-- egress adicional e 100% retrocompatível com a V4.5.0).
-- ============================================================================

ALTER TABLE public.configuracoes
  ADD COLUMN IF NOT EXISTS inteligencia_financeira_config JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.configuracoes.inteligencia_financeira_config IS
  'Premissas de custo da hora clínica, custos diretos por procedimento e metas financeiras gerenciais (V4.9.0). Acesso restrito à clínica.';
