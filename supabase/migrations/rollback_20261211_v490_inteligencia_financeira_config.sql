-- ============================================================================
-- Rollback Seguro (Zero-Data-Loss) V4.9.0 — Inteligência Financeira
-- ============================================================================
-- ESTRATÉGIA DE PRESERVAÇÃO:
-- 1. Arquiva qualquer configuração financeira preenchida após a atualização
--    em `public.rollback_archive_v490_inteligencia_financeira` (com RLS).
-- 2. NÃO executa DROP COLUMN quando existem dados configurados, pois o
--    frontend anterior (V4.0.2/V4.5.0) ignora a coluna adicional sem erro.
--    Assim, 100% das premissas criadas pós-atualização permanecem preservadas.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rollback_archive_v490_inteligencia_financeira (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  configuracao_id UUID NOT NULL,
  clinica_id UUID,
  payload JSONB NOT NULL,
  arquivado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.rollback_archive_v490_inteligencia_financeira ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_com_dados INTEGER := 0;
BEGIN
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'configuracoes'
       AND column_name = 'inteligencia_financeira_config'
  ) THEN
    -- Arquiva todos os registros preenchidos antes de qualquer decisão de schema
    INSERT INTO public.rollback_archive_v490_inteligencia_financeira (configuracao_id, clinica_id, payload)
    SELECT c.id,
           c.user_id,
           c.inteligencia_financeira_config
      FROM public.configuracoes c
     WHERE c.inteligencia_financeira_config IS NOT NULL
       AND c.inteligencia_financeira_config <> '{}'::jsonb;

    SELECT count(*)
      INTO v_com_dados
      FROM public.configuracoes
     WHERE inteligencia_financeira_config IS NOT NULL
       AND inteligencia_financeira_config <> '{}'::jsonb;

    -- Só remove a coluna se estiver 100% vazia; se houver dados pós-atualização, preserva a coluna intacta!
    IF v_com_dados = 0 THEN
      ALTER TABLE public.configuracoes
        DROP COLUMN IF EXISTS inteligencia_financeira_config;
    ELSE
      RAISE NOTICE 'Rollback preservou coluna inteligencia_financeira_config (% registro(s) arquivado(s) e mantido(s)).', v_com_dados;
    END IF;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
