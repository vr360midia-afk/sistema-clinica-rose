-- ============================================================================
-- Migration V5.0.1 (Segurança Storage): Restringir bucket privado
-- `documentos-pacientes` exclusivamente a usuários autenticados (bloqueia anon)
-- ============================================================================

UPDATE storage.buckets
   SET public = false
 WHERE id = 'documentos-pacientes';

DROP POLICY IF EXISTS "homolog_storage_objects_all" ON storage.objects;
DROP POLICY IF EXISTS "Acesso Publico aos Documentos" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_select" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_insert" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_update" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_authenticated_delete" ON storage.objects;

CREATE POLICY "documentos_pacientes_authenticated_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'documentos-pacientes' AND auth.uid() IS NOT NULL);

CREATE POLICY "documentos_pacientes_authenticated_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'documentos-pacientes' AND auth.uid() IS NOT NULL);

CREATE POLICY "documentos_pacientes_authenticated_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'documentos-pacientes' AND auth.uid() IS NOT NULL)
  WITH CHECK (bucket_id = 'documentos-pacientes' AND auth.uid() IS NOT NULL);

CREATE POLICY "documentos_pacientes_authenticated_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'documentos-pacientes' AND auth.uid() IS NOT NULL);
