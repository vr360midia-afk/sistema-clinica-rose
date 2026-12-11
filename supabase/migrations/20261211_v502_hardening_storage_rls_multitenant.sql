-- ============================================================================
-- Migration V5.0.2 (Segurança Crítica — IDEMPOTENTE / ALTERAÇÃO DE POLÍTICAS DE ACESSO)
-- Endurecimento completo do bucket privado `documentos-pacientes`:
--   1. Garante bucket `public = false` (bloqueia /object/public/ por URL direta)
--   2. Substitui políticas permissivas/genéricas por autorização granular por:
--      - Clínica (`public.clinica_id()`)
--      - Usuário autenticado (`auth.uid()`)
--      - Função/Role (admin/profissional exigido para UPDATE/DELETE)
--      - Vínculo documental oficial (contratos atuais e legados/retificados,
--        inclusive registros com dc.user_id IS NULL vinculados via paciente_id,
--        central clínica, orientações, documentos do paciente e prefixo da clínica)
--      - Proteção contra alteração/exclusão de contratos já assinados
--   3. 100% IDEMPOTENTE: segura para reexecução mesmo quando o Hotfix V4.0.3
--      já foi aplicado anteriormente na produção (CREATE INDEX IF NOT EXISTS,
--      CREATE OR REPLACE FUNCTION, DROP POLICY IF EXISTS + CREATE POLICY).
--   4. Preserva links públicos legítimos (Edge Functions via service_role + Signed URL).
-- ============================================================================

UPDATE storage.buckets
   SET public = false
 WHERE id = 'documentos-pacientes';

-- Índices leves para validação RLS sub-milissegundo (incluindo contratos com user_id NULL)
CREATE INDEX IF NOT EXISTS idx_docs_clinicos_storage_user_ident
  ON public.documentos_clinicos (user_id, lower(identificador))
  WHERE identificador IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_storage_user_path
  ON public.documentos_clinicos (user_id, (itens->>'pdfStoragePath'))
  WHERE (itens->>'pdfStoragePath') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_storage_user_contratoid
  ON public.documentos_clinicos (user_id, lower(itens->>'contratoId'))
  WHERE (itens->>'contratoId') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_storage_user_pdfpath
  ON public.documentos_clinicos (user_id, (itens->>'pdfPath'))
  WHERE (itens->>'pdfPath') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_storage_ident
  ON public.documentos_clinicos (lower(identificador))
  WHERE identificador IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_storage_contratoid
  ON public.documentos_clinicos (lower(itens->>'contratoId'))
  WHERE (itens->>'contratoId') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_storage_path
  ON public.documentos_clinicos ((itens->>'pdfStoragePath'))
  WHERE (itens->>'pdfStoragePath') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_docs_clinicos_storage_pdfpath
  ON public.documentos_clinicos ((itens->>'pdfPath'))
  WHERE (itens->>'pdfPath') IS NOT NULL;

CREATE OR REPLACE FUNCTION public.pode_acessar_objeto_storage_clinica(
  p_object_name TEXT,
  p_owner UUID,
  p_operacao TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, storage, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clinica UUID;
  v_prefixo TEXT;
  v_seg2 TEXT;
  v_eh_admin_prof BOOLEAN := FALSE;
  v_pertence BOOLEAN := FALSE;
  v_contrato_assinado BOOLEAN := FALSE;
  v_tmp BOOLEAN := FALSE;
BEGIN
  -- 1. Bloqueio absoluto para anônimo ou path inválido / path traversal
  IF v_uid IS NULL OR p_object_name IS NULL OR length(trim(p_object_name)) = 0 THEN
    RETURN FALSE;
  END IF;
  IF position('..' IN p_object_name) > 0 OR left(p_object_name, 1) = '/' THEN
    RETURN FALSE;
  END IF;

  v_clinica := public.clinica_id();
  IF v_clinica IS NULL THEN
    RETURN FALSE;
  END IF;

  v_prefixo := split_part(p_object_name, '/', 1);
  v_seg2 := split_part(p_object_name, '/', 2);

  -- 2a. Prefixo é o próprio clinica_id ou user_id autenticado
  IF v_prefixo = v_clinica::text OR v_prefixo = v_uid::text THEN
    v_pertence := TRUE;
  END IF;

  -- 2b. Owner do objeto pertence à mesma clínica (somente para SELECT/UPDATE/DELETE, nunca INSERT)
  IF NOT v_pertence AND upper(coalesce(p_operacao, '')) <> 'INSERT' AND p_owner IS NOT NULL THEN
    IF p_owner = v_uid OR p_owner = v_clinica THEN
      v_pertence := TRUE;
    ELSIF to_regclass('public.equipe') IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.equipe e
         WHERE e.usuario_id = p_owner
           AND e.clinica_id = v_clinica
      ) INTO v_pertence;
    END IF;
  END IF;

  -- 2c. Prefixo é um paciente_id pertencente à clínica
  IF NOT v_pertence AND v_prefixo ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.pacientes p
       WHERE p.id = v_prefixo::uuid
         AND p.user_id = v_clinica
    ) INTO v_pertence;
  END IF;

  -- 2d. Namespace `contratos/...`: cobertura 100% dos contratos atuais e legados (via user_id, clinica_id OU paciente_id)
  IF NOT v_pertence AND p_object_name LIKE 'contratos/%' THEN
    IF v_seg2 <> '' THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.documentos_clinicos dc
         WHERE (
           lower(dc.identificador) = lower(v_seg2)
           OR lower(dc.itens->>'contratoId') = lower(v_seg2)
         )
           AND (
             dc.user_id = v_clinica
             OR dc.clinica_id = v_clinica
             OR EXISTS (
               SELECT 1 FROM public.pacientes p
                WHERE p.id = dc.paciente_id
                  AND p.user_id = v_clinica
             )
           )
      ) INTO v_pertence;
    END IF;
    IF NOT v_pertence THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.documentos_clinicos dc
         WHERE (
           (dc.itens->>'pdfStoragePath') = p_object_name
           OR (dc.itens->>'pdfPath') = p_object_name
         )
           AND (
             dc.user_id = v_clinica
             OR dc.clinica_id = v_clinica
             OR EXISTS (
               SELECT 1 FROM public.pacientes p
                WHERE p.id = dc.paciente_id
                  AND p.user_id = v_clinica
             )
           )
      ) INTO v_pertence;
    END IF;
    IF NOT v_pertence AND v_seg2 ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.documentos_clinicos dc
         WHERE dc.id = v_seg2::uuid
           AND (
             dc.user_id = v_clinica
             OR dc.clinica_id = v_clinica
             OR EXISTS (
               SELECT 1 FROM public.pacientes p
                WHERE p.id = dc.paciente_id
                  AND p.user_id = v_clinica
             )
           )
      ) INTO v_pertence;
    END IF;
  END IF;

  -- 2e. Namespace `central-clinica/...`: vínculo em documentos_clinicos_central (V4.4+)
  IF NOT v_pertence AND p_object_name LIKE 'central-clinica/%' AND to_regclass('public.documentos_clinicos_central') IS NOT NULL THEN
    EXECUTE
      'SELECT EXISTS (
         SELECT 1
           FROM public.documentos_clinicos_central d
          WHERE d.user_id = $1
            AND (d.pdf_storage_path = $2 OR ($3 <> '''' AND lower(d.codigo_documento) = lower($3)))
       )'
      INTO v_tmp
      USING v_clinica, p_object_name, v_seg2;
    v_pertence := COALESCE(v_tmp, FALSE);
  END IF;

  -- 2f. Namespace `orientacoes/...`: vínculo em orientacoes_pos_procedimento (V4.4+)
  IF NOT v_pertence AND p_object_name LIKE 'orientacoes/%' AND to_regclass('public.orientacoes_pos_procedimento') IS NOT NULL THEN
    EXECUTE
      'SELECT EXISTS (
         SELECT 1
           FROM public.orientacoes_pos_procedimento o
          WHERE o.user_id = $1
            AND (o.pdf_storage_path = $2 OR ($3 <> '''' AND lower(o.codigo_documento) = lower($3)))
       )'
      INTO v_tmp
      USING v_clinica, p_object_name, v_seg2;
    v_pertence := COALESCE(v_tmp, FALSE);
  END IF;

  -- 2g. Fallback legado: referência explícita em public.documentos_paciente da clínica
  IF NOT v_pertence
     AND p_object_name NOT LIKE 'contratos/%'
     AND p_object_name NOT LIKE 'central-clinica/%'
     AND p_object_name NOT LIKE 'orientacoes/%'
     AND to_regclass('public.documentos_paciente') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.documentos_paciente dp
       WHERE (
         dp.user_id = v_clinica
         OR EXISTS (
           SELECT 1 FROM public.pacientes p
            WHERE p.id = dp.paciente_id
              AND p.user_id = v_clinica
         )
       )
         AND dp.url LIKE '%' || p_object_name || '%'
    ) INTO v_pertence;
  END IF;

  IF NOT v_pertence THEN
    RETURN FALSE;
  END IF;

  -- 3. Autorização por operação e função
  IF upper(coalesce(p_operacao, '')) IN ('SELECT', 'INSERT') THEN
    RETURN TRUE;
  END IF;

  IF upper(coalesce(p_operacao, '')) IN ('UPDATE', 'DELETE') THEN
    IF v_uid = v_clinica THEN
      v_eh_admin_prof := TRUE;
    ELSE
      SELECT EXISTS (
        SELECT 1
          FROM public.user_roles ur
         WHERE ur.user_id = v_uid
           AND (ur.clinica_id = v_clinica OR ur.clinica_id IS NULL)
           AND lower(coalesce(ur.role::text, '')) IN ('admin', 'administrador', 'dentista', 'profissional', 'owner')
      ) INTO v_eh_admin_prof;
    END IF;

    IF NOT v_eh_admin_prof THEN
      RETURN FALSE;
    END IF;

    -- Proteção de imutabilidade: impede alteração/exclusão de PDFs de contratos já assinados
    IF p_object_name LIKE 'contratos/%' THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.documentos_clinicos dc
         WHERE (
           dc.user_id = v_clinica
           OR dc.clinica_id = v_clinica
           OR EXISTS (
             SELECT 1 FROM public.pacientes p
              WHERE p.id = dc.paciente_id
                AND p.user_id = v_clinica
           )
         )
           AND (
             dc.assinado_em IS NOT NULL
             OR lower(coalesce(dc.itens->>'status', '')) LIKE '%assinad%'
           )
           AND (
             (dc.itens->>'pdfStoragePath') = p_object_name
             OR (dc.itens->>'pdfPath') = p_object_name
             OR (v_seg2 <> '' AND (lower(dc.identificador) = lower(v_seg2) OR lower(dc.itens->>'contratoId') = lower(v_seg2)))
           )
      ) INTO v_contrato_assinado;
      IF v_contrato_assinado THEN
        RETURN FALSE;
      END IF;
    END IF;

    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.pode_acessar_objeto_storage_clinica(TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_acessar_objeto_storage_clinica(TEXT, UUID, TEXT) TO authenticated;

-- Remove políticas antigas permissivas ou genéricas
DROP POLICY IF EXISTS "homolog_storage_objects_all" ON storage.objects;
DROP POLICY IF EXISTS "Acesso Publico aos Documentos" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_select" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_insert" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_update" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_delete" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_select" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_insert" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_update" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_delete" ON storage.objects;

-- Políticas granulares por clínica, usuário, função e vínculo documental
CREATE POLICY "documentos_pacientes_clinica_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'documentos-pacientes'
    AND public.pode_acessar_objeto_storage_clinica(name, owner, 'SELECT')
  );

CREATE POLICY "documentos_pacientes_clinica_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'documentos-pacientes'
    AND public.pode_acessar_objeto_storage_clinica(name, COALESCE(owner, auth.uid()), 'INSERT')
  );

CREATE POLICY "documentos_pacientes_clinica_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'documentos-pacientes'
    AND public.pode_acessar_objeto_storage_clinica(name, owner, 'UPDATE')
  )
  WITH CHECK (
    bucket_id = 'documentos-pacientes'
    AND public.pode_acessar_objeto_storage_clinica(name, COALESCE(owner, auth.uid()), 'UPDATE')
  );

CREATE POLICY "documentos_pacientes_clinica_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'documentos-pacientes'
    AND public.pode_acessar_objeto_storage_clinica(name, owner, 'DELETE')
  );

-- RPC somente leitura otimizada para listagem de metadados de contratos no Storage (elimina N+1 de 61 requisições HTTP)
CREATE OR REPLACE FUNCTION public.listar_metadados_storage_contratos_clinica()
RETURNS TABLE (object_name TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage, pg_temp
AS $$
  SELECT o.name AS object_name
    FROM storage.objects o
   WHERE o.bucket_id = 'documentos-pacientes'
     AND o.name LIKE 'contratos/%'
     AND public.pode_acessar_objeto_storage_clinica(o.name, o.owner, 'SELECT')
   ORDER BY o.name;
$$;

REVOKE ALL ON FUNCTION public.listar_metadados_storage_contratos_clinica() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_metadados_storage_contratos_clinica() TO authenticated;
