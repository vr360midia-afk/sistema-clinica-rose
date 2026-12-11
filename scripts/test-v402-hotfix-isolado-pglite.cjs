/**
 * TESTE ISOLADO V4.0.2 (PGlite — SCHEMA PURO V4.0.2 SEM MIGRATIONS DA V5)
 * Valida:
 *  1. Aplicação limpa do Hotfix 01_hardening_storage_rls_multitenant_v402.sql sem tabelas V4.4+/V5.
 *  2. Bloqueio anônimo, path traversal, isolamento entre clínicas (Clínica B -> Clínica A).
 *  3. Permissões por usuário/função (Admin vs Recepção/Secretária).
 *  4. Acesso 100% compatível para contratos atuais (identificador), contratos legados/retificados
 *     (itens->>'contratoId' / itens->>'pdfPath'), documentos_paciente e prefixo pacienteId.
 *  5. Imutabilidade de PDFs de contratos assinados (atuais e legados) em UPDATE/DELETE.
 *  6. Rollback 100% multitenant-safe (02_rollback_storage_rls_seguro.sql):
 *     mantém public=false, preserva isolamento Clínica B -> Clínica A e bloqueia UPDATE/DELETE.
 *  7. Continuidade pós-upgrade V5 em rollback (registros preservados + central-clinica/orientacoes legíveis).
 */
const fs = require('fs');
const path = require('path');

async function run() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();

  const CLINICA_A = '11111111-1111-4111-8111-111111111111';
  const RECEPCAO_A = '11111111-2222-4111-8111-111111111112';
  const PACIENTE_A = '11111111-3333-4111-8111-111111111113';
  const CLINICA_B = '22222222-2222-4222-8222-222222222222';
  const PACIENTE_B = '22222222-3333-4222-8222-222222222223';

  const results = [];
  const check = (name, cond, detail = '') => {
    results.push({ name, ok: Boolean(cond), detail });
    if (!cond) {
      console.error(`❌ FAIL: ${name} ${detail}`);
    } else {
      console.log(`✅ PASS: ${name} ${detail}`);
    }
  };

  // 1. Criar schema PURO representativo da Produção V4.0.2 (SEM tabelas V4.4+/V5!)
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS storage;
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE storage.buckets (id TEXT PRIMARY KEY, name TEXT, public BOOLEAN DEFAULT true);
    CREATE TABLE storage.objects (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      bucket_id TEXT,
      name TEXT,
      owner UUID
    );
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

    INSERT INTO storage.buckets (id, name, public) VALUES ('documentos-pacientes', 'documentos-pacientes', true);
    CREATE POLICY "Acesso Publico aos Documentos" ON storage.objects FOR ALL TO public USING (bucket_id = 'documentos-pacientes');

    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;

    CREATE TABLE public.equipe (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      clinica_id UUID NOT NULL,
      usuario_id UUID NOT NULL,
      nome TEXT,
      email TEXT
    );
    CREATE TABLE public.user_roles (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID NOT NULL,
      role TEXT NOT NULL,
      clinica_id UUID
    );
    CREATE TABLE public.pacientes (
      id UUID PRIMARY KEY,
      user_id UUID NOT NULL,
      nome TEXT
    );
    CREATE TABLE public.documentos_clinicos (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID NOT NULL,
      clinica_id UUID,
      paciente_id UUID,
      tipo TEXT,
      identificador TEXT,
      assinado_em TIMESTAMPTZ,
      itens JSONB DEFAULT '{}'::jsonb
    );
    CREATE TABLE public.documentos_paciente (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID NOT NULL,
      paciente_id UUID,
      nome TEXT,
      tipo TEXT,
      url TEXT
    );

    CREATE OR REPLACE FUNCTION public.clinica_id() RETURNS UUID LANGUAGE plpgsql STABLE AS $$
    DECLARE
      v_uid UUID := auth.uid();
      v_cli UUID;
    BEGIN
      IF v_uid IS NULL THEN RETURN NULL; END IF;
      SELECT e.clinica_id INTO v_cli FROM public.equipe e WHERE e.usuario_id = v_uid LIMIT 1;
      RETURN COALESCE(v_cli, v_uid);
    END;
    $$;

    INSERT INTO public.equipe (clinica_id, usuario_id, nome) VALUES ('${CLINICA_A}', '${RECEPCAO_A}', 'Recepcao A');
    INSERT INTO public.user_roles (user_id, role, clinica_id) VALUES ('${RECEPCAO_A}', 'recepcao', '${CLINICA_A}');
    INSERT INTO public.pacientes (id, user_id, nome) VALUES
      ('${PACIENTE_A}', '${CLINICA_A}', 'Paciente Ficticio A'),
      ('${PACIENTE_B}', '${CLINICA_B}', 'Paciente Ficticio B');

    -- Contrato atual assinado (identificador + pdfStoragePath)
    INSERT INTO public.documentos_clinicos (user_id, clinica_id, paciente_id, tipo, identificador, assinado_em, itens)
    VALUES (
      '${CLINICA_A}', '${CLINICA_A}', '${PACIENTE_A}', 'contrato', 'CTR-A0000001', now(),
      '{"status":"assinado","pdfStoragePath":"contratos/CTR-A0000001/v1-oficial.pdf"}'::jsonb
    );
    -- Contrato legado/retificado assinado (SEM identificador na coluna, usando itens->>'contratoId' e itens->>'pdfPath' como os 11 casos reais da Produção!)
    INSERT INTO public.documentos_clinicos (user_id, clinica_id, paciente_id, tipo, identificador, assinado_em, itens)
    VALUES (
      '${CLINICA_A}', '${CLINICA_A}', '${PACIENTE_A}', 'contrato', NULL, now(),
      '{"status":"assinado","contratoId":"CTR-A0000002","pdfPath":"contratos/CTR-A0000002/legado-v1.pdf"}'::jsonb
    );
    -- Contrato rascunho ainda NÃO assinado
    INSERT INTO public.documentos_clinicos (user_id, clinica_id, paciente_id, tipo, identificador, assinado_em, itens)
    VALUES (
      '${CLINICA_A}', '${CLINICA_A}', '${PACIENTE_A}', 'contrato', 'CTR-A0000003', NULL,
      '{"status":"pendente","pdfStoragePath":"contratos/CTR-A0000003/rascunho.pdf"}'::jsonb
    );
    -- Documento legado via documentos_paciente
    INSERT INTO public.documentos_paciente (user_id, paciente_id, nome, tipo, url)
    VALUES ('${CLINICA_A}', '${PACIENTE_A}', 'Comprovante.pdf', 'comprovante', 'legado-folder/comprovante_123.pdf');
  `);

  const setUid = async (uid) => {
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  };
  const evalFn = async (fnName, objName, owner, op) => {
    const r = await db.query(`SELECT public.${fnName}($1, $2::uuid, $3) AS ok`, [objName, owner, op]);
    return Boolean(r.rows[0].ok);
  };

  // 2. Aplicar Hotfix SQL V4.0.2 em schema PURO V4.0.2 (sem tabelas V5)
  const hotfixSql = fs.readFileSync(
    path.resolve('backups/hotfix_emergencial_v402_seguranca/01_hardening_storage_rls_multitenant_v402.sql'),
    'utf8'
  );
  await db.exec(hotfixSql);

  const bAfter = await db.query(`SELECT public FROM storage.buckets WHERE id='documentos-pacientes'`);
  check('01. Hotfix aplicado em schema puro V4.0.2 e bucket public=false', bAfter.rows[0].public === false);

  // Anônimo bloqueado
  await setUid('');
  const anonSel = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_A}/doc.pdf`, CLINICA_A, 'SELECT');
  const anonIns = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_A}/doc.pdf`, CLINICA_A, 'INSERT');
  check('02. Anônimo 100% bloqueado (SELECT/INSERT)', !anonSel && !anonIns);

  // Path traversal bloqueado mesmo autenticado
  await setUid(CLINICA_A);
  const trav = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_A}/../${CLINICA_B}/doc.pdf`, CLINICA_A, 'SELECT');
  check('03. Path traversal bloqueado', !trav);

  // Clínica A Admin acessa todos os seus documentos (incluindo contrato atual, legado contratoId/pdfPath, pacienteId e documentos_paciente)
  const aOwn = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_A}/exame.pdf`, CLINICA_A, 'SELECT');
  const aPac = await evalFn('pode_acessar_objeto_storage_clinica', `${PACIENTE_A}/comprovante.pdf`, CLINICA_A, 'SELECT');
  const aCtr1 = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000001/v1-oficial.pdf', null, 'SELECT');
  const aCtr2 = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000002/legado-v1.pdf', null, 'SELECT');
  const aDocPac = await evalFn('pode_acessar_objeto_storage_clinica', 'legado-folder/comprovante_123.pdf', null, 'SELECT');
  check(
    '04. Clínica A acessa 100% dos seus arquivos (próprio, pacienteId, contrato atual, contrato legado contratoId/pdfPath, doc legado)',
    aOwn && aPac && aCtr1 && aCtr2 && aDocPac,
    `own=${aOwn} pac=${aPac} ctr1=${aCtr1} ctr2=${aCtr2} dp=${aDocPac}`
  );

  // Imutabilidade de contratos assinados (atual + legado) vs permissão em rascunho não assinado
  const aUpdCtr1 = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000001/v1-oficial.pdf', null, 'UPDATE');
  const aDelCtr1 = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000001/v1-oficial.pdf', null, 'DELETE');
  const aUpdCtr2 = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000002/legado-v1.pdf', null, 'UPDATE');
  const aDelCtr2 = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000002/legado-v1.pdf', null, 'DELETE');
  const aUpdDraft = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000003/rascunho.pdf', null, 'UPDATE');
  check(
    '05. Imutabilidade de contratos assinados (atual e legado) bloqueia UPDATE/DELETE; rascunho editável',
    !aUpdCtr1 && !aDelCtr1 && !aUpdCtr2 && !aDelCtr2 && aUpdDraft,
    `upd1=${aUpdCtr1} del1=${aDelCtr1} upd2=${aUpdCtr2} del2=${aDelCtr2} updDraft=${aUpdDraft}`
  );

  // Permissões por função: Recepção pode ler/inserir mas NÃO pode UPDATE/DELETE
  await setUid(RECEPCAO_A);
  const rSel = await evalFn('pode_acessar_objeto_storage_clinica', `${PACIENTE_A}/comprovante.pdf`, CLINICA_A, 'SELECT');
  const rIns = await evalFn('pode_acessar_objeto_storage_clinica', `${PACIENTE_A}/novo.pdf`, RECEPCAO_A, 'INSERT');
  const rUpd = await evalFn('pode_acessar_objeto_storage_clinica', `${PACIENTE_A}/comprovante.pdf`, CLINICA_A, 'UPDATE');
  const rDel = await evalFn('pode_acessar_objeto_storage_clinica', `${PACIENTE_A}/comprovante.pdf`, CLINICA_A, 'DELETE');
  check('06. Função Recepção: SELECT/INSERT permitidos, UPDATE/DELETE bloqueados', rSel && rIns && !rUpd && !rDel);

  // Isolamento multitenant estrito: Clínica B 100% bloqueada contra Clínica A em todas as operações
  await setUid(CLINICA_B);
  const bSelOwnA = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_A}/exame.pdf`, CLINICA_A, 'SELECT');
  const bSelPacA = await evalFn('pode_acessar_objeto_storage_clinica', `${PACIENTE_A}/comprovante.pdf`, CLINICA_A, 'SELECT');
  const bSelCtr1 = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000001/v1-oficial.pdf', null, 'SELECT');
  const bSelCtr2 = await evalFn('pode_acessar_objeto_storage_clinica', 'contratos/CTR-A0000002/legado-v1.pdf', null, 'SELECT');
  const bInsA = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_A}/invasao.pdf`, CLINICA_B, 'INSERT');
  const bInsPacA = await evalFn('pode_acessar_objeto_storage_clinica', `${PACIENTE_A}/invasao.pdf`, CLINICA_B, 'INSERT');
  const bUpdA = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_A}/exame.pdf`, CLINICA_A, 'UPDATE');
  const bDelA = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_A}/exame.pdf`, CLINICA_A, 'DELETE');
  const bOwnOk = await evalFn('pode_acessar_objeto_storage_clinica', `${CLINICA_B}/proprio.pdf`, CLINICA_B, 'INSERT');
  check(
    '07. Isolamento multitenant: Clínica B 100% bloqueada contra Clínica A e permitida no próprio namespace',
    !bSelOwnA && !bSelPacA && !bSelCtr1 && !bSelCtr2 && !bInsA && !bInsPacA && !bUpdA && !bDelA && bOwnOk
  );

  // 3. Testar Rollback Seguro 02_rollback_storage_rls_seguro.sql (ZERO relaxamento para TO authenticated genérico!)
  const rollbackSql = fs.readFileSync(
    path.resolve('backups/hotfix_emergencial_v402_seguranca/02_rollback_storage_rls_seguro.sql'),
    'utf8'
  );
  await db.exec(rollbackSql);

  const bAfterRb = await db.query(`SELECT public FROM storage.buckets WHERE id='documentos-pacientes'`);
  const polsRb = await db.query(`SELECT policyname, qual, with_check FROM pg_policies WHERE schemaname='storage' AND tablename='objects'`);
  const hasGenericPol = polsRb.rows.some((p) => !String(p.qual || '').includes('contingencia') && !String(p.qual || '').includes('false') && !String(p.with_check || '').includes('contingencia') && !String(p.with_check || '').includes('false'));
  check(
    '08. Rollback seguro mantém public=false e ZERO política genérica TO authenticated',
    bAfterRb.rows[0].public === false && !hasGenericPol
  );

  // Durante rollback, Clínica B CONTINUA 100% bloqueada!
  await setUid(CLINICA_B);
  const rbBSelA = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', `${CLINICA_A}/exame.pdf`, CLINICA_A, 'SELECT');
  const rbBSelCtr = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', 'contratos/CTR-A0000001/v1-oficial.pdf', null, 'SELECT');
  const rbBInsA = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', `${PACIENTE_A}/invasao.pdf`, CLINICA_B, 'INSERT');
  check('09. Rollback preserva isolamento multitenant: Clínica B continua 100% bloqueada', !rbBSelA && !rbBSelCtr && !rbBInsA);

  // Durante rollback, Clínica A lê seus arquivos e insere no próprio namespace, mas UPDATE/DELETE ficam bloqueados (contenção)
  await setUid(CLINICA_A);
  const rbASelCtr1 = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', 'contratos/CTR-A0000001/v1-oficial.pdf', null, 'SELECT');
  const rbASelCtr2 = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', 'contratos/CTR-A0000002/legado-v1.pdf', null, 'SELECT');
  const rbAIns = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', `${PACIENTE_A}/ok.pdf`, CLINICA_A, 'INSERT');
  const rbAUpd = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', `${PACIENTE_A}/ok.pdf`, CLINICA_A, 'UPDATE');
  const rbADel = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', 'contratos/CTR-A0000001/v1-oficial.pdf', null, 'DELETE');
  check(
    '10. Rollback em contenção: Clínica A lê/insere no próprio namespace, UPDATE/DELETE bloqueados',
    rbASelCtr1 && rbASelCtr2 && rbAIns && !rbAUpd && !rbADel
  );

  // 4. Continuidade pós-upgrade V5 em caso de rollback (central-clinica & orientacoes permanecem legíveis!)
  await db.exec(`
    CREATE TABLE public.documentos_clinicos_central (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID NOT NULL,
      codigo_documento TEXT,
      pdf_storage_path TEXT
    );
    CREATE TABLE public.orientacoes_pos_procedimento (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID NOT NULL,
      codigo_documento TEXT,
      pdf_storage_path TEXT
    );
    INSERT INTO public.documentos_clinicos_central (user_id, codigo_documento, pdf_storage_path)
    VALUES ('${CLINICA_A}', 'DOC-V5-001', 'central-clinica/DOC-V5-001/assinado.pdf');
    INSERT INTO public.orientacoes_pos_procedimento (user_id, codigo_documento, pdf_storage_path)
    VALUES ('${CLINICA_A}', 'ORI-V5-001', 'orientacoes/ORI-V5-001/assinado.pdf');
  `);
  const v5RollbackSql = fs.readFileSync(
    path.resolve('supabase/migrations/rollback_20261211_v502_hardening_storage_rls_multitenant.sql'),
    'utf8'
  );
  await db.exec(v5RollbackSql);

  await setUid(CLINICA_A);
  const v5DocA = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', 'central-clinica/DOC-V5-001/assinado.pdf', null, 'SELECT');
  const v5OriA = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', 'orientacoes/ORI-V5-001/assinado.pdf', null, 'SELECT');
  await setUid(CLINICA_B);
  const v5DocB = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', 'central-clinica/DOC-V5-001/assinado.pdf', null, 'SELECT');
  const v5OriB = await evalFn('pode_acessar_objeto_storage_clinica_contingencia', 'orientacoes/ORI-V5-001/assinado.pdf', null, 'SELECT');
  check(
    '11. Continuidade pós-V5 em rollback: documentos central-clinica/orientacoes legíveis pela Clínica A e bloqueados para Clínica B',
    v5DocA && v5OriA && !v5DocB && !v5OriB
  );

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n=== RESUMO TESTE ISOLADO V4.0.2 + ROLLBACK MULTITENANT: ${passed}/${results.length} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('ERRO FATAL:', err);
  process.exit(1);
});
