-- ============================================================================
-- Rollback Seguro (Zero-Data-Loss) V5.0.1 — Persistência Cross-Device
-- ============================================================================
-- ESTRATÉGIA DE PRESERVAÇÃO:
-- 1. Remove apenas as RPCs novas (que não são chamadas pelas versões anteriores).
-- 2. Verifica se existem dados criados pós-atualização em
--    `rascunhos_atendimento_dia` e `pendencias_gestao_clinica`.
-- 3. NUNCA executa DROP TABLE quando a tabela contém registros: preserva
--    integralmente os dados (com RLS ativa) para retomada futura ou exportação.
--    Só remove a tabela se estiver rigorosamente vazia (0 linhas).
-- ============================================================================

DROP FUNCTION IF EXISTS public.salvar_rascunho_atendimento_v501(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, BOOLEAN);
DROP FUNCTION IF EXISTS public.salvar_gestao_pendencia_v501(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, INTEGER, BOOLEAN);

DO $$
DECLARE
  v_qtd_rascunhos BIGINT := 0;
  v_qtd_pendencias BIGINT := 0;
BEGIN
  IF to_regclass('public.rascunhos_atendimento_dia') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.rascunhos_atendimento_dia' INTO v_qtd_rascunhos;
    IF v_qtd_rascunhos = 0 THEN
      DROP TABLE public.rascunhos_atendimento_dia;
    ELSE
      RAISE NOTICE 'Rollback PRESERVOU public.rascunhos_atendimento_dia (% registro(s) criado(s) pós-atualização mantido(s) com RLS).', v_qtd_rascunhos;
    END IF;
  END IF;

  IF to_regclass('public.pendencias_gestao_clinica') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.pendencias_gestao_clinica' INTO v_qtd_pendencias;
    IF v_qtd_pendencias = 0 THEN
      DROP TABLE public.pendencias_gestao_clinica;
    ELSE
      RAISE NOTICE 'Rollback PRESERVOU public.pendencias_gestao_clinica (% registro(s) criado(s) pós-atualização mantido(s) com RLS).', v_qtd_pendencias;
    END IF;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
