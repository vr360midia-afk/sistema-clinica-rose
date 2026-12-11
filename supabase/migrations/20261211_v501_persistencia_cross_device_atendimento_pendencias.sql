-- ============================================================================
-- Migration V5.0.1 (Aditiva e 100% Compatível com V4.5.0 / V5.0.0)
-- Persistência segura cross-device para:
--   1. Rascunhos do Modo Atendimento do Dia (isolado por clinica_id + user_id)
--   2. Gestão operacional da Central de Pendências (isolado por clinica_id)
-- Controle de concorrência otimista (coluna versao + RPCs SECURITY INVOKER)
-- ============================================================================

-- 1. Tabela de rascunhos do Modo Atendimento do Dia (cross-device: PC <-> iPad <-> iPhone)
CREATE TABLE IF NOT EXISTS public.rascunhos_atendimento_dia (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id UUID NOT NULL,
  user_id UUID NOT NULL,
  consulta_id UUID NOT NULL,
  paciente_id UUID NOT NULL,
  notas_rapidas TEXT NOT NULL DEFAULT '',
  intercorrencias TEXT NOT NULL DEFAULT '',
  justificativa_pendencias TEXT NOT NULL DEFAULT '',
  dispositivo_origem TEXT,
  versao INTEGER NOT NULL DEFAULT 1,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_rascunho_atendimento_dia_usuario UNIQUE (clinica_id, user_id, consulta_id)
);

CREATE INDEX IF NOT EXISTS idx_rascunhos_atendimento_dia_lookup
  ON public.rascunhos_atendimento_dia (clinica_id, user_id, consulta_id);

ALTER TABLE public.rascunhos_atendimento_dia ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rascunhos_atendimento_select_own" ON public.rascunhos_atendimento_dia;
CREATE POLICY "rascunhos_atendimento_select_own"
  ON public.rascunhos_atendimento_dia
  FOR SELECT
  TO authenticated
  USING (clinica_id = public.clinica_id() AND user_id = auth.uid());

DROP POLICY IF EXISTS "rascunhos_atendimento_insert_own" ON public.rascunhos_atendimento_dia;
CREATE POLICY "rascunhos_atendimento_insert_own"
  ON public.rascunhos_atendimento_dia
  FOR INSERT
  TO authenticated
  WITH CHECK (clinica_id = public.clinica_id() AND user_id = auth.uid());

DROP POLICY IF EXISTS "rascunhos_atendimento_update_own" ON public.rascunhos_atendimento_dia;
CREATE POLICY "rascunhos_atendimento_update_own"
  ON public.rascunhos_atendimento_dia
  FOR UPDATE
  TO authenticated
  USING (clinica_id = public.clinica_id() AND user_id = auth.uid())
  WITH CHECK (clinica_id = public.clinica_id() AND user_id = auth.uid());

DROP POLICY IF EXISTS "rascunhos_atendimento_delete_own" ON public.rascunhos_atendimento_dia;
CREATE POLICY "rascunhos_atendimento_delete_own"
  ON public.rascunhos_atendimento_dia
  FOR DELETE
  TO authenticated
  USING (clinica_id = public.clinica_id() AND user_id = auth.uid());

-- 2. Tabela de metadados operacionais da Central de Pendências (cross-device por clínica)
CREATE TABLE IF NOT EXISTS public.pendencias_gestao_clinica (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id UUID NOT NULL,
  chave_pendencia TEXT NOT NULL,
  prioridade_override TEXT CHECK (prioridade_override IS NULL OR prioridade_override IN ('alta', 'media', 'baixa')),
  responsavel TEXT,
  prazo_override DATE,
  adiado_ate DATE,
  justificativa_adiamento TEXT,
  historico JSONB NOT NULL DEFAULT '[]'::jsonb,
  versao INTEGER NOT NULL DEFAULT 1,
  atualizado_por UUID,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_pendencias_gestao_clinica_chave UNIQUE (clinica_id, chave_pendencia)
);

CREATE INDEX IF NOT EXISTS idx_pendencias_gestao_clinica_lookup
  ON public.pendencias_gestao_clinica (clinica_id, chave_pendencia);

ALTER TABLE public.pendencias_gestao_clinica ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pendencias_gestao_select_clinic" ON public.pendencias_gestao_clinica;
CREATE POLICY "pendencias_gestao_select_clinic"
  ON public.pendencias_gestao_clinica
  FOR SELECT
  TO authenticated
  USING (clinica_id = public.clinica_id());

DROP POLICY IF EXISTS "pendencias_gestao_insert_clinic" ON public.pendencias_gestao_clinica;
CREATE POLICY "pendencias_gestao_insert_clinic"
  ON public.pendencias_gestao_clinica
  FOR INSERT
  TO authenticated
  WITH CHECK (clinica_id = public.clinica_id());

DROP POLICY IF EXISTS "pendencias_gestao_update_clinic" ON public.pendencias_gestao_clinica;
CREATE POLICY "pendencias_gestao_update_clinic"
  ON public.pendencias_gestao_clinica
  FOR UPDATE
  TO authenticated
  USING (clinica_id = public.clinica_id())
  WITH CHECK (clinica_id = public.clinica_id());

DROP POLICY IF EXISTS "pendencias_gestao_delete_clinic" ON public.pendencias_gestao_clinica;
CREATE POLICY "pendencias_gestao_delete_clinic"
  ON public.pendencias_gestao_clinica
  FOR DELETE
  TO authenticated
  USING (clinica_id = public.clinica_id());

-- 3. RPC atômica com optimistic locking para Rascunho de Atendimento (SECURITY INVOKER respeita RLS!)
CREATE OR REPLACE FUNCTION public.salvar_rascunho_atendimento_v501(
  p_consulta_id UUID,
  p_paciente_id UUID,
  p_notas_rapidas TEXT,
  p_intercorrencias TEXT,
  p_justificativa_pendencias TEXT,
  p_dispositivo_origem TEXT DEFAULT NULL,
  p_versao_esperada INTEGER DEFAULT NULL,
  p_forcar BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_clinica UUID := public.clinica_id();
  v_user UUID := auth.uid();
  v_atual public.rascunhos_atendimento_dia%ROWTYPE;
  v_salvo public.rascunhos_atendimento_dia%ROWTYPE;
BEGIN
  IF v_user IS NULL OR v_clinica IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para salvar rascunho de atendimento.';
  END IF;

  SELECT *
    INTO v_atual
    FROM public.rascunhos_atendimento_dia
   WHERE clinica_id = v_clinica
     AND user_id = v_user
     AND consulta_id = p_consulta_id
   FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.rascunhos_atendimento_dia (
      clinica_id,
      user_id,
      consulta_id,
      paciente_id,
      notas_rapidas,
      intercorrencias,
      justificativa_pendencias,
      dispositivo_origem,
      versao,
      atualizado_em
    ) VALUES (
      v_clinica,
      v_user,
      p_consulta_id,
      p_paciente_id,
      COALESCE(p_notas_rapidas, ''),
      COALESCE(p_intercorrencias, ''),
      COALESCE(p_justificativa_pendencias, ''),
      p_dispositivo_origem,
      1,
      now()
    )
    RETURNING * INTO v_salvo;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'conflito', FALSE,
      'versao', v_salvo.versao,
      'atualizado_em', v_salvo.atualizado_em,
      'registro', to_jsonb(v_salvo)
    );
  END IF;

  IF NOT COALESCE(p_forcar, FALSE) AND p_versao_esperada IS NOT NULL AND v_atual.versao <> p_versao_esperada THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'conflito', TRUE,
      'versao_servidor', v_atual.versao,
      'versao_esperada', p_versao_esperada,
      'registro', to_jsonb(v_atual)
    );
  END IF;

  UPDATE public.rascunhos_atendimento_dia
     SET notas_rapidas = COALESCE(p_notas_rapidas, ''),
         intercorrencias = COALESCE(p_intercorrencias, ''),
         justificativa_pendencias = COALESCE(p_justificativa_pendencias, ''),
         dispositivo_origem = COALESCE(p_dispositivo_origem, dispositivo_origem),
         versao = v_atual.versao + 1,
         atualizado_em = now()
   WHERE id = v_atual.id
   RETURNING * INTO v_salvo;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'conflito', FALSE,
    'versao', v_salvo.versao,
    'atualizado_em', v_salvo.atualizado_em,
    'registro', to_jsonb(v_salvo)
  );
END;
$$;

-- 4. RPC atômica com optimistic locking para Gestão de Pendências (SECURITY INVOKER respeita RLS!)
CREATE OR REPLACE FUNCTION public.salvar_gestao_pendencia_v501(
  p_chave_pendencia TEXT,
  p_prioridade_override TEXT DEFAULT NULL,
  p_responsavel TEXT DEFAULT NULL,
  p_prazo_override DATE DEFAULT NULL,
  p_adiado_ate DATE DEFAULT NULL,
  p_justificativa_adiamento TEXT DEFAULT NULL,
  p_historico JSONB DEFAULT '[]'::jsonb,
  p_versao_esperada INTEGER DEFAULT NULL,
  p_forcar BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_clinica UUID := public.clinica_id();
  v_user UUID := auth.uid();
  v_atual public.pendencias_gestao_clinica%ROWTYPE;
  v_salvo public.pendencias_gestao_clinica%ROWTYPE;
BEGIN
  IF v_user IS NULL OR v_clinica IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para atualizar gestão de pendências.';
  END IF;

  IF p_chave_pendencia IS NULL OR length(trim(p_chave_pendencia)) = 0 THEN
    RAISE EXCEPTION 'Chave da pendência é obrigatória.';
  END IF;

  SELECT *
    INTO v_atual
    FROM public.pendencias_gestao_clinica
   WHERE clinica_id = v_clinica
     AND chave_pendencia = p_chave_pendencia
   FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.pendencias_gestao_clinica (
      clinica_id,
      chave_pendencia,
      prioridade_override,
      responsavel,
      prazo_override,
      adiado_ate,
      justificativa_adiamento,
      historico,
      versao,
      atualizado_por,
      atualizado_em
    ) VALUES (
      v_clinica,
      p_chave_pendencia,
      p_prioridade_override,
      p_responsavel,
      p_prazo_override,
      p_adiado_ate,
      p_justificativa_adiamento,
      COALESCE(p_historico, '[]'::jsonb),
      1,
      v_user,
      now()
    )
    RETURNING * INTO v_salvo;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'conflito', FALSE,
      'versao', v_salvo.versao,
      'registro', to_jsonb(v_salvo)
    );
  END IF;

  IF NOT COALESCE(p_forcar, FALSE) AND p_versao_esperada IS NOT NULL AND v_atual.versao <> p_versao_esperada THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'conflito', TRUE,
      'versao_servidor', v_atual.versao,
      'versao_esperada', p_versao_esperada,
      'registro', to_jsonb(v_atual)
    );
  END IF;

  UPDATE public.pendencias_gestao_clinica
     SET prioridade_override = p_prioridade_override,
         responsavel = p_responsavel,
         prazo_override = p_prazo_override,
         adiado_ate = p_adiado_ate,
         justificativa_adiamento = p_justificativa_adiamento,
         historico = COALESCE(p_historico, '[]'::jsonb),
         versao = v_atual.versao + 1,
         atualizado_por = v_user,
         atualizado_em = now()
   WHERE id = v_atual.id
   RETURNING * INTO v_salvo;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'conflito', FALSE,
    'versao', v_salvo.versao,
    'registro', to_jsonb(v_salvo)
  );
END;
$$;

REVOKE ALL ON public.rascunhos_atendimento_dia FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rascunhos_atendimento_dia TO authenticated;

REVOKE ALL ON public.pendencias_gestao_clinica FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pendencias_gestao_clinica TO authenticated;

REVOKE ALL ON FUNCTION public.salvar_rascunho_atendimento_v501(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_rascunho_atendimento_v501(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.salvar_gestao_pendencia_v501(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, INTEGER, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_gestao_pendencia_v501(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, INTEGER, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload schema';
