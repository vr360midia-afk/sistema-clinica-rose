-- ============================================================================
-- Migration V5.0.2 (Segurança Crítica — ALTERAÇÃO DE POLÍTICAS DE ACESSO)
-- Endurecimento completo do bucket privado `documentos-pacientes`:
--   1. Garante bucket `public = false` (bloqueia /object/public/ por URL direta)
--   2. Substitui políticas permissivas/genéricas por autorização granular por:
--      - Clínica (`public.clinica_id()`)
--      - Usuário autenticado (`auth.uid()`)
--      - Função/Role (admin/profissional exigido para UPDATE/DELETE)
--      - Vínculo documental oficial (contratos, central clínica, orientações,
--        documentos do paciente e prefixo da clínica)
--      - Proteção contra alteração/exclusão de contratos já assinados
--   3. 100% compatível tanto com Produção V4.0.2 quanto com V5.0.2
--      (verifica dinamicamente existência de tabelas V4.4+ via to_regclass).
--   4. Preserva links públicos legítimos (Edge Functions via service_role + Signed URL).
-- ============================================================================

UPDATE storage.buckets
   SET public = false
 WHERE id = 'documentos-pacientes';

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

  -- 2. Verifica papel/função (dono da clínica ou role admin/profissional/dentista)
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

  -- 3. Verifica pertencimento estrito à clínica do usuário autenticado
  -- 3a. Prefixo é o próprio clinica_id ou user_id autenticado
  IF v_prefixo = v_clinica::text OR v_prefixo = v_uid::text THEN
    v_pertence := TRUE;
  END IF;

  -- 3b. Owner do objeto pertence à mesma clínica (somente para leitura/alteração/exclusão de objetos já existentes,
  -- NUNCA para INSERT, pois no INSERT o owner é sempre o próprio remetente e o namespace precisa pertencer à clínica!)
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

  -- 3c. Prefixo é um paciente_id pertencente à clínica
  IF NOT v_pertence AND v_prefixo ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.pacientes p
       WHERE p.id::text = v_prefixo
         AND p.user_id = v_clinica
    ) INTO v_pertence;
  END IF;

  -- 3d. Namespace `contratos/...`: vínculo obrigatório em public.documentos_clinicos da clínica
  IF NOT v_pertence AND p_object_name LIKE 'contratos/%' THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.documentos_clinicos dc
       WHERE (dc.user_id = v_clinica OR dc.clinica_id = v_clinica)
         AND (
           coalesce(dc.itens->>'pdfStoragePath', '') = p_object_name
           OR coalesce(dc.itens->>'pdf_storage_path', '') = p_object_name
           OR coalesce(dc.itens->>'pdfUrl', '') LIKE '%' || p_object_name
           OR (v_seg2 <> '' AND lower(coalesce(dc.identificador, '')) = lower(v_seg2))
           OR (v_seg2 <> '' AND lower(coalesce(dc.itens->>'contratoId', '')) = lower(v_seg2))
           OR (v_seg2 <> '' AND dc.id::text = v_seg2)
         )
    ) INTO v_pertence;
  END IF;

  -- 3e. Namespace `central-clinica/...`: vínculo obrigatório em documentos_clinicos_central (V4.4+)
  IF NOT v_pertence AND p_object_name LIKE 'central-clinica/%' AND to_regclass('public.documentos_clinicos_central') IS NOT NULL THEN
    EXECUTE
      'SELECT EXISTS (
         SELECT 1
           FROM public.documentos_clinicos_central d
          WHERE d.user_id = $1
            AND (
              coalesce(d.pdf_storage_path, '''') = $2
              OR ($3 <> '''' AND lower(coalesce(d.codigo_documento, '''')) = lower($3))
            )
       )'
      INTO v_tmp
      USING v_clinica, p_object_name, v_seg2;
    v_pertence := COALESCE(v_tmp, FALSE);
  END IF;

  -- 3f. Namespace `orientacoes/...`: vínculo obrigatório em orientacoes_pos_procedimento (V4.4+)
  IF NOT v_pertence AND p_object_name LIKE 'orientacoes/%' AND to_regclass('public.orientacoes_pos_procedimento') IS NOT NULL THEN
    EXECUTE
      'SELECT EXISTS (
         SELECT 1
           FROM public.orientacoes_pos_procedimento o
          WHERE o.user_id = $1
            AND (
              coalesce(o.pdf_storage_path, '''') = $2
              OR ($3 <> '''' AND lower(coalesce(o.codigo_documento, '''')) = lower($3))
            )
       )'
      INTO v_tmp
      USING v_clinica, p_object_name, v_seg2;
    v_pertence := COALESCE(v_tmp, FALSE);
  END IF;

  -- 3g. Fallback legado: referência explícita em public.documentos_paciente da clínica
  IF NOT v_pertence AND to_regclass('public.documentos_paciente') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.documentos_paciente dp
       WHERE dp.user_id = v_clinica
         AND coalesce(dp.url, '') LIKE '%' || p_object_name || '%'
    ) INTO v_pertence;
  END IF;

  IF NOT v_pertence THEN
    RETURN FALSE;
  END IF;

  -- 4. Autorização por operação e função
  IF upper(coalesce(p_operacao, '')) IN ('SELECT', 'INSERT') THEN
    RETURN TRUE;
  END IF;

  IF upper(coalesce(p_operacao, '')) IN ('UPDATE', 'DELETE') THEN
    -- Exige perfil administrativo ou profissional responsável
    IF NOT v_eh_admin_prof THEN
      RETURN FALSE;
    END IF;

    -- Proteção de imutabilidade: impede alteração/exclusão de PDFs de contratos já assinados
    IF p_object_name LIKE 'contratos/%' THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.documentos_clinicos dc
         WHERE (dc.user_id = v_clinica OR dc.clinica_id = v_clinica)
           AND dc.assinado_em IS NOT NULL
           AND (
             coalesce(dc.itens->>'pdfStoragePath', '') = p_object_name
             OR coalesce(dc.itens->>'pdf_storage_path', '') = p_object_name
             OR (v_seg2 <> '' AND lower(coalesce(dc.identificador, '')) = lower(v_seg2))
             OR (v_seg2 <> '' AND lower(coalesce(dc.itens->>'contratoId', '')) = lower(v_seg2))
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
