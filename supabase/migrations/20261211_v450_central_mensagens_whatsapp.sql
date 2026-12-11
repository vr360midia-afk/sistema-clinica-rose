-- ============================================================================
-- Migration V4.5.0: Central Geral de Mensagens Padrão do WhatsApp (Aditiva)
-- ============================================================================
-- Adiciona coluna JSONB não destrutiva na tabela configuracoes para armazenar
-- os modelos editáveis de mensagens do WhatsApp por clínica (sem egress extra).
-- ============================================================================

ALTER TABLE public.configuracoes
  ADD COLUMN IF NOT EXISTS mensagens_whatsapp_padrao JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.configuracoes.mensagens_whatsapp_padrao IS
  'Modelos editáveis da Central Geral de Mensagens Padrão do WhatsApp (V4.5.0), indexados por chave funcional.';
