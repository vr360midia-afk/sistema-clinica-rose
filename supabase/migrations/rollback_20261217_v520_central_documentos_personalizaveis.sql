-- ==============================================================================
-- ROLLBACK V5.2.0 — CENTRAL DE DOCUMENTOS CLÍNICOS PERSONALIZÁVEIS
-- Remove exclusivamente as colunas aditivas V5.2.0 mantendo intactos todos os
-- documentos históricos, modelos e triggers da V4.4.0/V5.0.2.
-- ==============================================================================

DROP INDEX IF EXISTS public.idx_bib_mod_clinicos_origem_cat;

ALTER TABLE public.biblioteca_modelos_clinicos
  DROP CONSTRAINT IF EXISTS chk_bib_mod_clinicos_origem_modelo,
  DROP CONSTRAINT IF EXISTS chk_bib_mod_clinicos_modo_emissao,
  DROP COLUMN IF EXISTS categoria_personalizada,
  DROP COLUMN IF EXISTS origem_modelo,
  DROP COLUMN IF EXISTS codigo_modelo_base,
  DROP COLUMN IF EXISTS modo_emissao_padrao,
  DROP COLUMN IF EXISTS config_visual;

ALTER TABLE public.documentos_clinicos_central
  DROP CONSTRAINT IF EXISTS chk_docs_clinicos_central_modo_criacao,
  DROP COLUMN IF EXISTS modo_criacao,
  DROP COLUMN IF EXISTS config_visual,
  DROP COLUMN IF EXISTS origem_preenchimento;

-- Restaura versão V4.4.0 da trigger sem referência à coluna config_visual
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

NOTIFY pgrst, 'reload schema';
