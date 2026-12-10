-- ==============================================================================
-- MIGRATION V4.4.0 — CENTRAL DE DOCUMENTOS CLÍNICOS, CONSENTIMENTOS E ORIENTAÇÕES
-- Ambiente exclusivo inicial: HOMOLOGAÇÃO (fsroaymkuopapwlnknhl)
-- Preserva 100% intactos: TCLE Lentes em Resina (tcleLentesResina.ts), Termo de
-- Uso de Imagem (termoUsoImagem.ts), contratos históricos, financeiro e produção.
-- Conformidade: CFO 118/2012, CRO-AL, CDC, LGPD, Lei 13.787/2018 (20 anos),
--               Lei 14.063/2020 (Arts. 13 e 14) e MP 2.200-2/2001.
-- ==============================================================================

-- 1. Biblioteca editável, versionada e favorável de modelos clínicos (23 modelos + 3 complementos)
CREATE TABLE IF NOT EXISTS public.biblioteca_modelos_clinicos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  codigo_catalogo text NOT NULL,
  grupo text NOT NULL CHECK (
    grupo IN (
      'consentimento_previo',
      'orientacao_pos_procedimento',
      'acompanhamento_clinico',
      'documentacao_complementar',
      'registro_interno'
    )
  ),
  categoria text NOT NULL,
  titulo text NOT NULL,
  subtitulo text,
  palavras_chave text[] NOT NULL DEFAULT '{}'::text[],
  corpo_template text NOT NULL,
  bloco_declaracao text NOT NULL DEFAULT '',
  campos_variaveis jsonb NOT NULL DEFAULT '[]'::jsonb,
  sugestoes_revisao text,
  exige_assinatura_paciente boolean NOT NULL DEFAULT true,
  permite_recusa_sem_assinatura boolean NOT NULL DEFAULT false,
  bloqueia_retroativo boolean NOT NULL DEFAULT false,
  versao integer NOT NULL DEFAULT 1,
  modelo_anterior_id uuid REFERENCES public.biblioteca_modelos_clinicos(id) ON DELETE SET NULL,
  favorito boolean NOT NULL DEFAULT false,
  status_revisao_clinica text NOT NULL DEFAULT 'pendente_revisao' CHECK (
    status_revisao_clinica IN ('pendente_revisao', 'aprovado_clinico')
  ),
  revisado_clinico_por text,
  revisado_clinico_em timestamptz,
  status_revisao_juridica text NOT NULL DEFAULT 'pendente_revisao' CHECK (
    status_revisao_juridica IN ('pendente_revisao', 'aprovado_juridico')
  ),
  revisado_juridico_por text,
  revisado_juridico_em timestamptz,
  referencias_normativas text[] NOT NULL DEFAULT '{}'::text[],
  is_modelo_inicial boolean NOT NULL DEFAULT false,
  arquivado boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bib_mod_clinicos_user_grupo
  ON public.biblioteca_modelos_clinicos (user_id, grupo, arquivado);

CREATE INDEX IF NOT EXISTS idx_bib_mod_clinicos_codigo
  ON public.biblioteca_modelos_clinicos (user_id, codigo_catalogo);

-- 2. Central de documentos clínicos emitidos (TCLEs, Orientações, Acompanhamento, Protocolos, Evolução)
CREATE TABLE IF NOT EXISTS public.documentos_clinicos_central (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  paciente_id uuid NOT NULL,
  paciente_nome text NOT NULL,
  codigo_documento text NOT NULL UNIQUE,
  versao integer NOT NULL DEFAULT 1,
  documento_anterior_id uuid REFERENCES public.documentos_clinicos_central(id) ON DELETE SET NULL,
  grupo text NOT NULL CHECK (
    grupo IN (
      'consentimento_previo',
      'orientacao_pos_procedimento',
      'acompanhamento_clinico',
      'documentacao_complementar',
      'registro_interno'
    )
  ),
  codigo_catalogo text NOT NULL,
  titulo text NOT NULL,
  modelos_utilizados jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'rascunho' CHECK (
    status IN (
      'rascunho',
      'revisao_pendente',
      'assinatura_profissional_pendente',
      'assinatura_paciente_pendente',
      'concluido',
      'recusa_registrada',
      'cancelado',
      'substituido'
    )
  ),
  data_emissao date NOT NULL DEFAULT CURRENT_DATE,
  data_procedimento date,
  data_retorno date,
  profissional_nome text NOT NULL,
  profissional_cro text,
  procedimentos_vinculados jsonb NOT NULL DEFAULT '[]'::jsonb,
  variaveis_preenchidas jsonb NOT NULL DEFAULT '{}'::jsonb,
  texto_renderizado text NOT NULL DEFAULT '',
  bloco_declaracao text NOT NULL DEFAULT '',
  clinica_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  paciente_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  exige_assinatura_paciente boolean NOT NULL DEFAULT true,
  permite_recusa_sem_assinatura boolean NOT NULL DEFAULT false,
  revisao_clinica_confirmada boolean NOT NULL DEFAULT false,
  revisao_clinica_em timestamptz,
  assinatura_profissional jsonb,
  assinado_profissional_em timestamptz,
  assinatura_paciente jsonb,
  assinado_paciente_em timestamptz,
  nivel_assinatura_tecnico text NOT NULL DEFAULT 'simples_com_trilha_auditoria' CHECK (
    nivel_assinatura_tecnico IN (
      'simples_com_trilha_auditoria',
      'avancada_verificada',
      'qualificada_icp_brasil'
    )
  ),
  recusa_registro jsonb,
  token_publico text,
  token_expira_em timestamptz,
  token_revogado_em timestamptz,
  verificacao_identidade_hash text,
  hash_integridade text,
  pdf_storage_path text,
  documento_clinico_arquivado_id uuid,
  compartilhado_whatsapp_em timestamptz,
  visualizado_paciente_em timestamptz,
  retencao_minima_ate date NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '20 years')::date,
  historico_eventos jsonb NOT NULL DEFAULT '[]'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_central_user_pac
  ON public.documentos_clinicos_central (user_id, paciente_id, criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_central_status
  ON public.documentos_clinicos_central (user_id, status, grupo);

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_central_codigo
  ON public.documentos_clinicos_central (codigo_documento);

-- 3. Complemento 28 na configuração existente (mensagem WhatsApp editável da Central)
ALTER TABLE public.config_orientacoes_clinicas
  ADD COLUMN IF NOT EXISTS mensagem_whatsapp_documentos_padrao text;

-- 4. Trigger de Imutabilidade Absoluta e Guarda Legal de 20 Anos (Lei 13.787/2018)
CREATE OR REPLACE FUNCTION public.proteger_imutabilidade_central_docs_clinicos()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'rascunho' THEN
      RAISE EXCEPTION 'Documento clínico emitido ou formalizado não pode ser excluído (guarda mínima de 20 anos — Lei 13.787/2018).';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.atualizado_em := now();

    IF OLD.status IN ('concluido', 'recusa_registrada') OR OLD.assinado_paciente_em IS NOT NULL THEN
      IF (
        NEW.codigo_documento IS DISTINCT FROM OLD.codigo_documento OR
        NEW.versao IS DISTINCT FROM OLD.versao OR
        NEW.paciente_id IS DISTINCT FROM OLD.paciente_id OR
        NEW.paciente_nome IS DISTINCT FROM OLD.paciente_nome OR
        NEW.grupo IS DISTINCT FROM OLD.grupo OR
        NEW.codigo_catalogo IS DISTINCT FROM OLD.codigo_catalogo OR
        NEW.titulo IS DISTINCT FROM OLD.titulo OR
        NEW.profissional_nome IS DISTINCT FROM OLD.profissional_nome OR
        NEW.profissional_cro IS DISTINCT FROM OLD.profissional_cro OR
        NEW.procedimentos_vinculados IS DISTINCT FROM OLD.procedimentos_vinculados OR
        NEW.variaveis_preenchidas IS DISTINCT FROM OLD.variaveis_preenchidas OR
        NEW.texto_renderizado IS DISTINCT FROM OLD.texto_renderizado OR
        NEW.bloco_declaracao IS DISTINCT FROM OLD.bloco_declaracao OR
        NEW.clinica_snapshot IS DISTINCT FROM OLD.clinica_snapshot OR
        NEW.paciente_snapshot IS DISTINCT FROM OLD.paciente_snapshot OR
        NEW.assinatura_profissional IS DISTINCT FROM OLD.assinatura_profissional OR
        NEW.assinado_profissional_em IS DISTINCT FROM OLD.assinado_profissional_em OR
        NEW.assinatura_paciente IS DISTINCT FROM OLD.assinatura_paciente OR
        NEW.assinado_paciente_em IS DISTINCT FROM OLD.assinado_paciente_em OR
        NEW.recusa_registro IS DISTINCT FROM OLD.recusa_registro OR
        NEW.hash_integridade IS DISTINCT FROM OLD.hash_integridade
      ) THEN
        RAISE EXCEPTION 'Documento clínico formalizado é imutável. Para retificar ou atualizar, emita uma nova versão vinculada (v+1).';
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'substituido' THEN
        RAISE EXCEPTION 'Status de documento formalizado só pode transitar para substituido mediante nova versão.';
      END IF;

      IF OLD.pdf_storage_path IS NOT NULL AND NEW.pdf_storage_path IS DISTINCT FROM OLD.pdf_storage_path THEN
        RAISE EXCEPTION 'PDF arquivado de documento clínico formalizado não pode ser sobrescrito.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_central_docs_clinicos_imutabilidade ON public.documentos_clinicos_central;
CREATE TRIGGER trg_central_docs_clinicos_imutabilidade
  BEFORE UPDATE OR DELETE ON public.documentos_clinicos_central
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_imutabilidade_central_docs_clinicos();

-- 5. RLS Estrita (Isolamento por clínica + ZERO acesso anônimo direto às tabelas)
ALTER TABLE public.biblioteca_modelos_clinicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documentos_clinicos_central ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pol_bib_mod_clinicos_select ON public.biblioteca_modelos_clinicos;
CREATE POLICY pol_bib_mod_clinicos_select ON public.biblioteca_modelos_clinicos
  FOR SELECT TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id));

DROP POLICY IF EXISTS pol_bib_mod_clinicos_write ON public.biblioteca_modelos_clinicos;
CREATE POLICY pol_bib_mod_clinicos_write ON public.biblioteca_modelos_clinicos
  FOR ALL TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id))
  WITH CHECK (public.usuario_pertence_clinica_v440(user_id));

DROP POLICY IF EXISTS pol_docs_clinicos_central_select ON public.documentos_clinicos_central;
CREATE POLICY pol_docs_clinicos_central_select ON public.documentos_clinicos_central
  FOR SELECT TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id));

DROP POLICY IF EXISTS pol_docs_clinicos_central_write ON public.documentos_clinicos_central;
CREATE POLICY pol_docs_clinicos_central_write ON public.documentos_clinicos_central
  FOR ALL TO authenticated
  USING (public.usuario_pertence_clinica_v440(user_id))
  WITH CHECK (public.usuario_pertence_clinica_v440(user_id));

-- Privilégios: revoga anon e libera authenticated/service_role sob RLS
REVOKE ALL ON public.biblioteca_modelos_clinicos FROM anon;
REVOKE ALL ON public.documentos_clinicos_central FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.biblioteca_modelos_clinicos TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documentos_clinicos_central TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
