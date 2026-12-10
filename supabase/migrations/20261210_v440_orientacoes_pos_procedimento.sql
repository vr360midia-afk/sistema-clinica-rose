-- ============================================================================
-- MIGRATION V4.4.0 — MÓDULO DE ORIENTAÇÕES PÓS-PROCEDIMENTO E PÓS-CIRÚRGICAS
-- COM ASSINATURA DIGITAL, BIBLIOTECA DE MODELOS, VERSIONAMENTO E IMUTABILIDADE
--
-- Estritamente ADITIVA (não altera tabelas existentes de contratos/orçamentos/financeiro).
-- Aplicável inicialmente APENAS em Homologação (fsroaymkuopapwlnknhl).
-- ============================================================================

-- 1. Função auxiliar de isolamento multi-clínica (tenant)
CREATE OR REPLACE FUNCTION public.usuario_pertence_clinica_v440(p_clinica_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND p_clinica_id IS NOT NULL
    AND (
      auth.uid() = p_clinica_id
      OR EXISTS (
        SELECT 1
        FROM public.equipe e
        WHERE e.usuario_id = auth.uid()
          AND e.clinica_id = p_clinica_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.clinica_id = p_clinica_id
      )
    );
$$;

-- 2. Biblioteca de Modelos de Orientações Clínicas (Seção 2)
CREATE TABLE IF NOT EXISTS public.modelos_orientacoes_clinicas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  titulo text NOT NULL,
  categoria text NOT NULL CHECK (
    categoria IN (
      'extracao_dentaria',
      'extracao_siso',
      'gengivoplastia',
      'cirurgia_periodontal',
      'implante_dentario',
      'enxerto_osseo',
      'lentes_resina',
      'lentes_porcelana',
      'clareamento_dental',
      'tratamento_endodontico',
      'restauracoes',
      'alinhadores_invisiveis',
      'outros_procedimentos'
    )
  ),
  palavras_chave text[] NOT NULL DEFAULT '{}',
  conteudo_estruturado jsonb NOT NULL DEFAULT '{}'::jsonb,
  status_revisao text NOT NULL DEFAULT 'pendente_revisao' CHECK (
    status_revisao IN ('pendente_revisao', 'aprovado_profissional')
  ),
  revisado_por text,
  revisado_em timestamptz,
  is_modelo_inicial boolean NOT NULL DEFAULT false,
  arquivado boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_modelos_orient_user_cat
  ON public.modelos_orientacoes_clinicas (user_id, categoria, arquivado);

-- 3. Configurações Específicas do Módulo de Orientações (WhatsApp + Autorização Específica de Assinatura)
CREATE TABLE IF NOT EXISTS public.config_orientacoes_clinicas (
  user_id uuid PRIMARY KEY,
  mensagem_whatsapp_padrao text NOT NULL,
  autorizar_assinatura_auto_profissional boolean NOT NULL DEFAULT false,
  autorizacao_assinatura_profissional_em timestamptz,
  autorizacao_assinatura_profissional_por text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- 4. Documentos Oficiais de Orientações Pós-Procedimento (Categoria Independente de Contratos)
CREATE TABLE IF NOT EXISTS public.orientacoes_pos_procedimento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE RESTRICT,
  paciente_nome text NOT NULL,
  codigo_documento text NOT NULL UNIQUE,
  versao integer NOT NULL DEFAULT 1 CHECK (versao >= 1),
  documento_anterior_id uuid REFERENCES public.orientacoes_pos_procedimento(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'rascunho' CHECK (
    status IN (
      'rascunho',
      'aguardando_assinatura_profissional',
      'aguardando_assinatura_paciente',
      'assinaturas_concluidas',
      'cancelado',
      'substituido'
    )
  ),
  data_procedimento date NOT NULL DEFAULT CURRENT_DATE,
  data_retorno date,
  profissional_nome text NOT NULL,
  profissional_cro text,
  procedimentos_realizados jsonb NOT NULL DEFAULT '[]'::jsonb,
  modelos_utilizados jsonb NOT NULL DEFAULT '[]'::jsonb,
  conteudo_estruturado jsonb NOT NULL DEFAULT '{}'::jsonb,
  clinica_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  paciente_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  revisado_pela_profissional boolean NOT NULL DEFAULT false,
  revisado_em timestamptz,
  assinatura_profissional jsonb,
  assinado_profissional_em timestamptz,
  assinatura_paciente jsonb,
  assinado_paciente_em timestamptz,
  token_publico text UNIQUE,
  token_expira_em timestamptz,
  hash_integridade text,
  pdf_storage_path text,
  documento_clinico_arquivado_id uuid,
  compartilhado_whatsapp_em timestamptz,
  visualizado_paciente_em timestamptz,
  historico_eventos jsonb NOT NULL DEFAULT '[]'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orient_pos_user_pac
  ON public.orientacoes_pos_procedimento (user_id, paciente_id, criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_orient_pos_status
  ON public.orientacoes_pos_procedimento (user_id, status);

CREATE INDEX IF NOT EXISTS idx_orient_pos_codigo
  ON public.orientacoes_pos_procedimento (codigo_documento);

-- 5. Trigger de Imutabilidade Absoluta de Documentos Assinados (Seção 10)
CREATE OR REPLACE FUNCTION public.proteger_imutabilidade_orientacoes_pos()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'assinaturas_concluidas' OR OLD.assinado_paciente_em IS NOT NULL THEN
      RAISE EXCEPTION 'Documento de orientações assinado é imutável e não pode ser excluído.';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.atualizado_em := now();

    IF OLD.status = 'assinaturas_concluidas' OR OLD.assinado_paciente_em IS NOT NULL THEN
      -- Impede alteração de qualquer dado clínico, conteúdo, assinaturas ou identificação após formalização
      IF (
        NEW.codigo_documento IS DISTINCT FROM OLD.codigo_documento OR
        NEW.versao IS DISTINCT FROM OLD.versao OR
        NEW.paciente_id IS DISTINCT FROM OLD.paciente_id OR
        NEW.paciente_nome IS DISTINCT FROM OLD.paciente_nome OR
        NEW.data_procedimento IS DISTINCT FROM OLD.data_procedimento OR
        NEW.data_retorno IS DISTINCT FROM OLD.data_retorno OR
        NEW.profissional_nome IS DISTINCT FROM OLD.profissional_nome OR
        NEW.profissional_cro IS DISTINCT FROM OLD.profissional_cro OR
        NEW.procedimentos_realizados IS DISTINCT FROM OLD.procedimentos_realizados OR
        NEW.modelos_utilizados IS DISTINCT FROM OLD.modelos_utilizados OR
        NEW.conteudo_estruturado IS DISTINCT FROM OLD.conteudo_estruturado OR
        NEW.clinica_snapshot IS DISTINCT FROM OLD.clinica_snapshot OR
        NEW.paciente_snapshot IS DISTINCT FROM OLD.paciente_snapshot OR
        NEW.assinatura_profissional IS DISTINCT FROM OLD.assinatura_profissional OR
        NEW.assinado_profissional_em IS DISTINCT FROM OLD.assinado_profissional_em OR
        NEW.assinatura_paciente IS DISTINCT FROM OLD.assinatura_paciente OR
        NEW.assinado_paciente_em IS DISTINCT FROM OLD.assinado_paciente_em OR
        NEW.hash_integridade IS DISTINCT FROM OLD.hash_integridade
      ) THEN
        RAISE EXCEPTION 'Documento de orientações assinado é imutável. Para atualizar, emita uma nova versão vinculada.';
      END IF;

      -- Permite somente: transição para 'substituido' (nova versão), arquivamento único do PDF ou registro de eventos/compartilhamento
      IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'substituido' THEN
        RAISE EXCEPTION 'Status de documento assinado só pode transitar para substituido mediante nova versão.';
      END IF;

      IF OLD.pdf_storage_path IS NOT NULL AND NEW.pdf_storage_path IS DISTINCT FROM OLD.pdf_storage_path THEN
        RAISE EXCEPTION 'PDF arquivado de documento assinado não pode ser sobrescrito.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orientacoes_pos_imutabilidade ON public.orientacoes_pos_procedimento;
CREATE TRIGGER trg_orientacoes_pos_imutabilidade
  BEFORE UPDATE OR DELETE ON public.orientacoes_pos_procedimento
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_imutabilidade_orientacoes_pos();

-- 6. RLS Estrita (Isolamento entre clínicas + ZERO acesso anônimo direto às tabelas)
ALTER TABLE public.modelos_orientacoes_clinicas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.config_orientacoes_clinicas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orientacoes_pos_procedimento ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pol_modelos_orient_select ON public.modelos_orientacoes_clinicas;
CREATE POLICY pol_modelos_orient_select ON public.modelos_orientacoes_clinicas
  FOR SELECT TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id));

DROP POLICY IF EXISTS pol_modelos_orient_write ON public.modelos_orientacoes_clinicas;
CREATE POLICY pol_modelos_orient_write ON public.modelos_orientacoes_clinicas
  FOR ALL TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id))
  WITH CHECK (public.usuario_pertence_clinica_v440(user_id));

DROP POLICY IF EXISTS pol_config_orient_select ON public.config_orientacoes_clinicas;
CREATE POLICY pol_config_orient_select ON public.config_orientacoes_clinicas
  FOR SELECT TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id));

DROP POLICY IF EXISTS pol_config_orient_write ON public.config_orientacoes_clinicas;
CREATE POLICY pol_config_orient_write ON public.config_orientacoes_clinicas
  FOR ALL TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id))
  WITH CHECK (public.usuario_pertence_clinica_v440(user_id));

DROP POLICY IF EXISTS pol_orient_pos_select ON public.orientacoes_pos_procedimento;
CREATE POLICY pol_orient_pos_select ON public.orientacoes_pos_procedimento
  FOR SELECT TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id));

DROP POLICY IF EXISTS pol_orient_pos_write ON public.orientacoes_pos_procedimento;
CREATE POLICY pol_orient_pos_write ON public.orientacoes_pos_procedimento
  FOR ALL TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id))
  WITH CHECK (public.usuario_pertence_clinica_v440(user_id));

-- Revoga explicitamente privilégios da role anon (acesso público ocorre SOMENTE via Edge Function orientacoes-publico com token)
REVOKE ALL ON public.modelos_orientacoes_clinicas FROM anon;
REVOKE ALL ON public.config_orientacoes_clinicas FROM anon;
REVOKE ALL ON public.orientacoes_pos_procedimento FROM anon;

-- Garante privilégios para authenticated e service_role (filtrados rigorosamente por RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.modelos_orientacoes_clinicas TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.config_orientacoes_clinicas TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orientacoes_pos_procedimento TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.usuario_pertence_clinica_v440(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
