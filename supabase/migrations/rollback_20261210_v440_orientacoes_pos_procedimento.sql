-- ============================================================================
-- ROLLBACK V4.4.0 — MÓDULO DE ORIENTAÇÕES PÓS-PROCEDIMENTO E PÓS-CIRÚRGICAS
-- Reverte de forma limpa e segura os objetos aditivos da V4.4.0 sem impactar
-- contratos comerciais, orçamentos, financeiro ou documentos clínicos anteriores.
-- ============================================================================

DROP TRIGGER IF EXISTS trg_orientacoes_pos_imutabilidade ON public.orientacoes_pos_procedimento;
DROP FUNCTION IF EXISTS public.proteger_imutabilidade_orientacoes_pos();

DROP TABLE IF EXISTS public.orientacoes_pos_procedimento;
DROP TABLE IF EXISTS public.config_orientacoes_clinicas;
DROP TABLE IF EXISTS public.modelos_orientacoes_clinicas;

DROP FUNCTION IF EXISTS public.usuario_pertence_clinica_v440(uuid);
