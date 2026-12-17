-- =============================================================================
-- V5.1 EXPERIMENTAL (ISOLADO — NÃO APLICAR NO BANCO COMPARTILHADO DA V5.0.2!)
-- Deduplicação Lógica SHA-256 por Clínica + Controle de Referências e Retenção
-- Testado exclusivamente em PGlite isolado (Frente B, Item 3)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.storage_objetos_dedup_v51 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL,
  sha256 text NOT NULL CHECK (length(sha256) = 64),
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  ref_count integer NOT NULL DEFAULT 0 CHECK (ref_count >= 0),
  retencao_minima_ate timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (clinica_id, sha256)
);

CREATE TABLE IF NOT EXISTS public.storage_referencias_paciente_v51 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL,
  paciente_id uuid NOT NULL,
  objeto_id uuid NOT NULL REFERENCES public.storage_objetos_dedup_v51(id) ON DELETE RESTRICT,
  categoria text NOT NULL,
  nome_original text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  removido_em timestamptz
);

CREATE INDEX IF NOT EXISTS idx_storage_ref_pac_clinica ON public.storage_referencias_paciente_v51 (clinica_id, paciente_id) WHERE removido_em IS NULL;
CREATE INDEX IF NOT EXISTS idx_storage_obj_clinica_hash ON public.storage_objetos_dedup_v51 (clinica_id, sha256);

-- Impede exclusão física de objeto enquanto houver referência ativa OU retenção legal vigente
CREATE OR REPLACE FUNCTION public.trg_bloquear_exclusao_objeto_dedup_v51()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.ref_count > 0 THEN
    RAISE EXCEPTION 'Exclusão bloqueada: objeto físico possui % referência(s) ativa(s).', OLD.ref_count;
  END IF;
  IF OLD.retencao_minima_ate IS NOT NULL AND OLD.retencao_minima_ate > now() THEN
    RAISE EXCEPTION 'Exclusão bloqueada: retenção legal vigente até %.', OLD.retencao_minima_ate;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_storage_obj_dedup_no_delete ON public.storage_objetos_dedup_v51;
CREATE TRIGGER trg_storage_obj_dedup_no_delete
  BEFORE DELETE ON public.storage_objetos_dedup_v51
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_bloquear_exclusao_objeto_dedup_v51();

-- Atualiza ref_count automaticamente sem expor metadados de outros pacientes
CREATE OR REPLACE FUNCTION public.trg_sync_ref_count_dedup_v51()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.removido_em IS NULL THEN
    UPDATE public.storage_objetos_dedup_v51 SET ref_count = ref_count + 1 WHERE id = NEW.objeto_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.removido_em IS NULL AND NEW.removido_em IS NOT NULL THEN
    UPDATE public.storage_objetos_dedup_v51 SET ref_count = GREATEST(0, ref_count - 1) WHERE id = NEW.objeto_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_storage_ref_count_sync ON public.storage_referencias_paciente_v51;
CREATE TRIGGER trg_storage_ref_count_sync
  AFTER INSERT OR UPDATE OF removido_em ON public.storage_referencias_paciente_v51
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_ref_count_dedup_v51();
