-- ============================================================================
-- ROLLBACK / CONTENÇÃO SEGURA V5.0.2 — STORAGE RLS MULTITENANT (ZERO RELAXAMENTO)
--
-- GARANTIAS OBRIGATÓRIAS EM REVERSÃO:
--   1. JAMAIS reabre `documentos-pacientes` como `public = true` (mantém public = false).
--   2. JAMAIS cria política genérica `TO authenticated` sem filtro de clínica.
--   3. PRESERVA integralmente o isolamento multitenant: usuários autenticados de
--      outras clínicas permanecem 100% bloqueados em SELECT, INSERT, UPDATE e DELETE.
--   4. BLOQUEIA temporariamente UPDATE e DELETE no Storage via client (contenção segura),
--      protegendo contratos assinados e documentos contra alteração/exclusão até que
--      a correção progressiva (forward-fix) seja validada e aplicada.
--   5. PRESERVA leitura dos arquivos da própria clínica, uploads no namespace da própria
--      clínica e o funcionamento das Edge Functions públicas via `service_role`.
-- ============================================================================

UPDATE storage.buckets
   SET public = false
 WHERE id = 'documentos-pacientes';

CREATE OR REPLACE FUNCTION public.pode_acessar_objeto_storage_clinica_contingencia(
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
  v_pertence BOOLEAN := FALSE;
  v_tmp BOOLEAN := FALSE;
BEGIN
  -- 1. Bloqueio absoluto para anônimo ou path inválido / path traversal
  IF v_uid IS NULL OR p_object_name IS NULL OR length(trim(p_object_name)) = 0 THEN
    RETURN FALSE;
  END IF;
  IF position('..' IN p_object_name) > 0 OR left(p_object_name, 1) = '/' THEN
    RETURN FALSE;
  END IF;

  -- 2. Modo de contenção segura: bloqueia UPDATE e DELETE via client durante reversão
  IF upper(coalesce(p_operacao, '')) IN ('UPDATE', 'DELETE') THEN
    RETURN FALSE;
  END IF;

  v_clinica := public.clinica_id();
  IF v_clinica IS NULL THEN
    RETURN FALSE;
  END IF;

  v_prefixo := split_part(p_object_name, '/', 1);
  v_seg2 := split_part(p_object_name, '/', 2);

  -- 3. Isolamento multitenant estrito: somente objetos comprovadamente pertencentes à clínica
  IF v_prefixo = v_clinica::text OR v_prefixo = v_uid::text THEN
    v_pertence := TRUE;
  END IF;

  IF NOT v_pertence AND upper(coalesce(p_operacao, '')) = 'SELECT' AND p_owner IS NOT NULL THEN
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

  IF NOT v_pertence AND v_prefixo ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.pacientes p
       WHERE p.id = v_prefixo::uuid
         AND p.user_id = v_clinica
    ) INTO v_pertence;
  END IF;

  IF NOT v_pertence AND upper(coalesce(p_operacao, '')) = 'SELECT' AND p_object_name LIKE 'contratos/%' THEN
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
           (v_seg2 <> '' AND (lower(dc.identificador) = lower(v_seg2) OR lower(dc.itens->>'contratoId') = lower(v_seg2)))
           OR (dc.itens->>'pdfStoragePath') = p_object_name
           OR (dc.itens->>'pdfPath') = p_object_name
         )
    ) INTO v_pertence;
  END IF;

  IF NOT v_pertence AND upper(coalesce(p_operacao, '')) = 'SELECT' AND p_object_name LIKE 'central-clinica/%' AND to_regclass('public.documentos_clinicos_central') IS NOT NULL THEN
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

  IF NOT v_pertence AND upper(coalesce(p_operacao, '')) = 'SELECT' AND p_object_name LIKE 'orientacoes/%' AND to_regclass('public.orientacoes_pos_procedimento') IS NOT NULL THEN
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

  IF NOT v_pertence
     AND upper(coalesce(p_operacao, '')) = 'SELECT'
     AND p_object_name NOT LIKE 'contratos/%'
     AND p_object_name NOT LIKE 'central-clinica/%'
     AND p_object_name NOT LIKE 'orientacoes/%'
     AND to_regclass('public.documentos_paciente') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.documentos_paciente dp
       WHERE dp.user_id = v_clinica
         AND dp.url LIKE '%' || p_object_name || '%'
    ) INTO v_pertence;
  END IF;

  RETURN v_pertence;
END;
$$;

REVOKE ALL ON FUNCTION public.pode_acessar_objeto_storage_clinica_contingencia(TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_acessar_objeto_storage_clinica_contingencia(TEXT, UUID, TEXT) TO authenticated;

DROP POLICY IF EXISTS "Acesso Publico aos Documentos" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_select" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_insert" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_update" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_delete" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_select" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_insert" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_update" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_delete" ON storage.objects;

CREATE POLICY "documentos_pacientes_clinica_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'documentos-pacientes'
    AND public.pode_acessar_objeto_storage_clinica_contingencia(name, owner, 'SELECT')
  );

CREATE POLICY "documentos_pacientes_clinica_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'documentos-pacientes'
    AND public.pode_acessar_objeto_storage_clinica_contingencia(name, COALESCE(owner, auth.uid()), 'INSERT')
  );

CREATE POLICY "documentos_pacientes_clinica_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

CREATE POLICY "documentos_pacientes_clinica_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (FALSE);

DROP FUNCTION IF EXISTS public.listar_metadados_storage_contratos_clinica();
