-- ============================================================================
-- Rollback Não Destrutivo — V4.5.0 Central Geral de Mensagens WhatsApp
-- ============================================================================
-- Por segurança operacional, não remove a coluna com personalizações salvas;
-- a aplicação anterior simplesmente ignora a coluna JSONB aditiva.
-- Caso seja explicitamente necessária remoção em ambiente de testes:
-- ALTER TABLE public.configuracoes DROP COLUMN IF EXISTS mensagens_whatsapp_padrao;
-- ============================================================================
SELECT 'Rollback não destrutivo V4.5.0 Central Mensagens WhatsApp confirmado (coluna aditiva compatível com versões anteriores).' AS status;
