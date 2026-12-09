-- ==============================================================================
-- ROLLBACK SEGURO: APROVAÇÃO ATÔMICA DE ORÇAMENTOS (V4.1.1)
-- Preserva integralmente todos os orçamentos, contratos e transações já criados.
-- ==============================================================================

DROP FUNCTION IF EXISTS public.rpc_vincular_contrato_orcamento(uuid, text, text);
DROP FUNCTION IF EXISTS public.rpc_aprovar_orcamento_administrativo(uuid, text, jsonb, numeric, numeric, jsonb, boolean, jsonb, uuid[]);
DROP INDEX IF EXISTS public.ux_transacoes_orcamento_obrigacao_ativo;

-- Restaura versão anterior da trigger fn_proteger_colunas_orcamentos_equipe (20261105)
CREATE OR REPLACE FUNCTION public.fn_proteger_colunas_orcamentos_equipe()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_admin boolean;
  v_clinica_id uuid;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  v_clinica_id := COALESCE(OLD.user_id, public.clinica_id());
  v_is_admin := public.usuario_is_admin_clinica(v_clinica_id);

  IF v_is_admin THEN
    RETURN NEW;
  END IF;

  IF current_setting('app.aprovacao_orcamento_id', true) = OLD.id::text THEN
    IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
      RAISE EXCEPTION 'Aprovação pública não tem permissão para alterar paciente_id.' USING ERRCODE = '42501';
    END IF;
    IF NEW.token_assinatura IS DISTINCT FROM OLD.token_assinatura THEN
      RAISE EXCEPTION 'Aprovação pública não tem permissão para alterar token_assinatura.' USING ERRCODE = '42501';
    END IF;
    IF (NEW.contrato_id IS DISTINCT FROM OLD.contrato_id) OR (NEW.contrato_token IS DISTINCT FROM OLD.contrato_token) THEN
      RAISE EXCEPTION 'Aprovação pública não tem permissão para alterar contrato_id ou contrato_token.' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM 'aprovado' THEN
      RAISE EXCEPTION 'Fluxo de aprovação pública só pode definir status como aprovado.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF current_setting('app.ajuste_orcamento_id', true) = OLD.id::text THEN
    IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
      RAISE EXCEPTION 'Ajuste público não tem permissão para alterar paciente_id.' USING ERRCODE = '42501';
    END IF;
    IF NEW.token_assinatura IS DISTINCT FROM OLD.token_assinatura THEN
      RAISE EXCEPTION 'Ajuste público não tem permissão para alterar token_assinatura.' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM 'ajuste_solicitado' THEN
      RAISE EXCEPTION 'Fluxo de ajuste público só pode definir status como ajuste_solicitado.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.paciente_id IS NOT NULL AND NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
    RAISE EXCEPTION 'Apenas administradores podem transferir ou conciliar o paciente do orçamento (paciente_id).' USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'cancelado' AND OLD.status IS DISTINCT FROM 'cancelado' THEN
    RAISE EXCEPTION 'Apenas administradores podem cancelar orçamentos.' USING ERRCODE = '42501';
  END IF;

  IF OLD.status IN ('aprovado', 'formalizado', 'concluido', 'cancelado') THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.desconto IS DISTINCT FROM OLD.desconto
       OR NEW.condicao_escolhida IS DISTINCT FROM OLD.condicao_escolhida
       OR NEW.snapshot_aprovacao IS DISTINCT FROM OLD.snapshot_aprovacao
       OR NEW.aprovado_em IS DISTINCT FROM OLD.aprovado_em
       OR NEW.contrato_id IS DISTINCT FROM OLD.contrato_id
       OR NEW.contrato_token IS DISTINCT FROM OLD.contrato_token THEN
      RAISE EXCEPTION 'Orçamentos aprovados ou formalizados não podem ser alterados por não-administradores.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF (OLD.status IS DISTINCT FROM 'aprovado' AND NEW.status = 'aprovado')
     OR (OLD.aprovado_em IS NULL AND NEW.aprovado_em IS NOT NULL)
     OR (OLD.snapshot_aprovacao IS NULL AND NEW.snapshot_aprovacao IS NOT NULL)
     OR (OLD.condicao_escolhida IS NULL AND NEW.condicao_escolhida IS NOT NULL) THEN
    RAISE EXCEPTION 'Aprovação de orçamento e escolha de condição requerem perfil administrativo ou fluxo oficial com token do paciente.' USING ERRCODE = '42501';
  END IF;

  IF (NEW.contrato_id IS DISTINCT FROM OLD.contrato_id) OR (NEW.contrato_token IS DISTINCT FROM OLD.contrato_token) THEN
    RAISE EXCEPTION 'Apenas administradores ou a rotina de emissão oficial podem vincular ou alterar contratos.' USING ERRCODE = '42501';
  END IF;

  IF NEW.token_assinatura IS DISTINCT FROM OLD.token_assinatura THEN
    RAISE EXCEPTION 'Não é permitido alterar o token de segurança do orçamento.' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP FUNCTION IF EXISTS public.usuario_pode_aprovar_orcamento(uuid);

NOTIFY pgrst, 'reload schema';
