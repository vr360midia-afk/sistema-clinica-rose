-- ============================================================================
-- Rollback Seguro V5.0.2 — Políticas de Storage `documentos-pacientes`
-- ATENÇÃO: Preserva `public = false` (NUNCA reabre acesso anônimo público!)
-- Restaura apenas para política autenticada mínima caso haja regressão de regra
-- de vínculo em algum documento legado inesperado, mantendo bloqueio total a anon.
-- ============================================================================

DROP POLICY IF EXISTS "documentos_pacientes_clinica_select" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_insert" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_update" ON storage.objects;
DROP POLICY IF EXISTS "documentos_pacientes_clinica_delete" ON storage.objects;

DROP FUNCTION IF EXISTS public.pode_acessar_objeto_storage_clinica(TEXT, UUID, TEXT);

-- Mantém bucket privado (public = false) e acesso restrito a usuários autenticados
UPDATE storage.buckets
   SET public = false
 WHERE id = 'documentos-pacientes';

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
