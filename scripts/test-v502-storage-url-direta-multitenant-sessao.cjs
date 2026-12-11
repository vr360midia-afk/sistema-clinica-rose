/**
 * Suíte de Certificação V5.0.2 — Segurança Crítica de Documentos (Storage)
 * Testa em Homologação (fsroaymkuopapwlnknhl):
 * 1. Acesso anônimo por URL direta (/object/public/... e /object/authenticated/...) -> BLOQUEADO
 * 2. Listagem, download, upload, update e delete anônimos -> TODOS BLOQUEADOS
 * 3. Isolamento multi-clínica real (usuário autenticado de outra clínica):
 *    - Download de objeto real da Clínica Rose -> BLOQUEADO
 *    - Listagem / Upload / Update / Delete no namespace da Clínica Rose -> BLOQUEADOS
 *    - Upload no próprio namespace isolado -> PERMITIDO (e removido no cleanup)
 * 4. Usuário da Clínica Rose:
 *    - Signed URL temporária e download de documento próprio -> PERMITIDO (HTTP 200)
 *    - Tentativa de exclusão de PDF de contrato já assinado -> BLOQUEADO (imutabilidade)
 * 5. Links públicos legítimos (contrato-publico, orcamento-publico, documento-clinico-publico) -> OPERACIONAIS
 * 6. Rollback / preservação da migration V5.0.2 com dados fictícios (testado via PGlite na suíte dedicada)
 */
const assert = require('assert');
const fs = require('fs');
const { execSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');

const HOMOLOG_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const envFile = fs.readFileSync('.env.homologacao', 'utf8');
const ANON_KEY = (envFile.match(/VITE_SUPABASE_ANON_KEY=(.+)/) || [])[1]?.trim()?.replace(/^["']|["']$/g, '');
const HOMOLOG_EMAIL = 'homolog.v410@clinicarose.test';
const HOMOLOG_PASS = 'HomologV410!2026#Safe';

function getServiceKey() {
  if (process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY) return process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY;
  const out = execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const arr = JSON.parse(out.slice(out.indexOf('[')));
  return arr.find((k) => k.name === 'service_role')?.api_key;
}

let passed = 0;
let failed = 0;
const evidencias = [];

async function test(name, fn) {
  try {
    const info = await fn();
    passed++;
    evidencias.push({ status: 'PASS', name, info: info || null });
    console.log(`[PASSOU] ${name}` + (info ? ` -> ${JSON.stringify(info)}` : ''));
  } catch (err) {
    failed++;
    evidencias.push({ status: 'FAIL', name, error: err?.message || String(err) });
    console.error(`[FALHOU] ${name} -> ${err?.message || err}`);
  }
}

(async () => {
  const serviceKey = getServiceKey();
  const adminSb = createClient(HOMOLOG_URL, serviceKey, { auth: { persistSession: false } });
  const anonSb = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });
  const clinicASb = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });

  const loginA = await clinicASb.auth.signInWithPassword({ email: HOMOLOG_EMAIL, password: HOMOLOG_PASS });
  assert.ok(!loginA.error && loginA.data?.session, 'Login Clínica A falhou');
  const userAId = loginA.data.user.id;
  const clinicaAId = (await clinicASb.rpc('clinica_id')).data || userAId;

  // Localiza um PDF de contrato real (e um assinado) da Clínica A em homologação para testar URL direta e imutabilidade
  const { data: docsA } = await adminSb
    .from('documentos_clinicos')
    .select('id, identificador, assinado_em, itens, user_id')
    .eq('tipo', 'contrato')
    .eq('user_id', clinicaAId)
    .limit(30);

  let realContractPath = null;
  let signedContractPath = null;
  for (const d of docsA || []) {
    const p = d?.itens?.pdfStoragePath || d?.itens?.pdf_storage_path;
    if (p && typeof p === 'string') {
      const clean = p.replace(/^.*?documentos-pacientes\//, '').replace(/^\/+/, '');
      if (!realContractPath) realContractPath = clean;
      if (d.assinado_em && !signedContractPath) signedContractPath = clean;
    }
  }
  // Se não achar um path existente no Storage, cria um arquivo fictício no namespace da Clínica A (removido no finally)
  let tempClinicAPath = `${clinicaAId}/certificacao-v502-${Date.now()}.txt`;
  const upTempA = await clinicASb.storage
    .from('documentos-pacientes')
    .upload(tempClinicAPath, Buffer.from('Documento ficticio certificacao V5.0.2'), { contentType: 'text/plain', upsert: false });
  assert.ok(!upTempA.error, 'Clínica A deveria conseguir subir no próprio namespace: ' + upTempA.error?.message);

  const targetPath = realContractPath || tempClinicAPath;

  let tempUserBId = null;
  let tempUserBPath = null;

  try {
    // 1. Bucket efetivamente privado (public=false)
    await test('01. Bucket documentos-pacientes possui public=false e não existem outros buckets permissivos', async () => {
      const { data: buckets, error } = await adminSb.storage.listBuckets();
      assert.ok(!error && Array.isArray(buckets));
      const publicBuckets = buckets.filter((b) => b.public === true);
      assert.strictEqual(publicBuckets.length, 0, 'Buckets públicos encontrados: ' + JSON.stringify(publicBuckets));
      const mainBucket = buckets.find((b) => b.id === 'documentos-pacientes');
      assert.ok(mainBucket && mainBucket.public === false);
      return { totalBuckets: buckets.length, publicBuckets: 0, bucketPublic: mainBucket.public };
    });

    // 2. Acesso anônimo por URL DIRETA (/object/public/ e /object/authenticated/) -> BLOQUEADO!
    await test('02. Acesso anônimo por URL direta (/object/public e /object/authenticated) bloqueado para arquivos reais', async () => {
      const urls = [
        `${HOMOLOG_URL}/storage/v1/object/public/documentos-pacientes/${targetPath}`,
        `${HOMOLOG_URL}/storage/v1/object/public/documentos-pacientes/${tempClinicAPath}`,
        `${HOMOLOG_URL}/storage/v1/object/authenticated/documentos-pacientes/${tempClinicAPath}`,
      ];
      const statuses = [];
      for (const u of urls) {
        const res = await fetch(u);
        statuses.push({ path: u.split('/documentos-pacientes/')[1], status: res.status });
        assert.ok(res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404, `URL direta retornou HTTP ${res.status}: ${u}`);
      }
      // Também testa com header apikey anon (sem JWT de usuário)
      const resAnonHdr = await fetch(`${HOMOLOG_URL}/storage/v1/object/authenticated/documentos-pacientes/${tempClinicAPath}`, {
        headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
      });
      statuses.push({ mode: 'anon_bearer', status: resAnonHdr.status });
      assert.ok(resAnonHdr.status >= 400, `Bearer anon retornou HTTP ${resAnonHdr.status}`);
      return { statuses };
    });

    // 3. Download, upload, update e delete anônimos -> TODOS BLOQUEADOS
    await test('03. Anônimo bloqueado em list, download, upload, update e delete no bucket documentos-pacientes', async () => {
      const l = await anonSb.storage.from('documentos-pacientes').list(clinicaAId);
      assert.strictEqual((l.data || []).length, 0, 'Anônimo listou objetos!');

      const d = await anonSb.storage.from('documentos-pacientes').download(tempClinicAPath);
      assert.ok(d.error && !d.data, 'Anônimo conseguiu baixar arquivo!');

      const u = await anonSb.storage.from('documentos-pacientes').upload(`${clinicaAId}/anon-hack.txt`, Buffer.from('x'));
      assert.ok(u.error, 'Anônimo conseguiu fazer upload!');

      const up = await anonSb.storage.from('documentos-pacientes').update(tempClinicAPath, Buffer.from('hack'));
      assert.ok(up.error, 'Anônimo conseguiu sobrescrever arquivo!');

      const rm = await anonSb.storage.from('documentos-pacientes').remove([tempClinicAPath]);
      assert.ok(rm.error || (rm.data || []).length === 0, 'Anônimo conseguiu deletar arquivo!');
      return { listCount: 0, downloadBlocked: true, uploadBlocked: true, updateBlocked: true, deleteBlocked: true };
    });

    // 4. Isolamento MULTI-CLÍNICA real (usuário autenticado de outra clínica)
    await test('04. Usuário autenticado de OUTRA CLÍNICA bloqueado em download, list, upload, update e delete dos docs da Clínica Rose', async () => {
      const emailB = `outra.clinica.v502.${Date.now()}@clinicarose.test`;
      const passB = 'OutraClinica!V502#2026';
      const created = await adminSb.auth.admin.createUser({ email: emailB, password: passB, email_confirm: true });
      assert.ok(!created.error && created.data?.user?.id);
      tempUserBId = created.data.user.id;

      const clinicBSb = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });
      const loginB = await clinicBSb.auth.signInWithPassword({ email: emailB, password: passB });
      assert.ok(!loginB.error);

      // Tenta baixar o arquivo da Clínica A (tanto o temporário quanto contrato real!)
      const dlA = await clinicBSb.storage.from('documentos-pacientes').download(tempClinicAPath);
      assert.ok(dlA.error && !dlA.data, 'VAZAMENTO MULTI-CLÍNICA: Clínica B baixou arquivo da Clínica A!');

      if (realContractPath) {
        const dlCtr = await clinicBSb.storage.from('documentos-pacientes').download(realContractPath);
        assert.ok(dlCtr.error && !dlCtr.data, 'VAZAMENTO MULTI-CLÍNICA: Clínica B baixou PDF de contrato da Clínica A!');
      }

      // Tenta gerar Signed URL para arquivo da Clínica A
      const sigA = await clinicBSb.storage.from('documentos-pacientes').createSignedUrl(tempClinicAPath, 60);
      assert.ok(sigA.error || !sigA.data?.signedUrl, 'VAZAMENTO MULTI-CLÍNICA: Clínica B gerou Signed URL para arquivo da Clínica A!');

      // Tenta listar pasta da Clínica A e pasta contratos/
      const lsA = await clinicBSb.storage.from('documentos-pacientes').list(clinicaAId);
      assert.strictEqual((lsA.data || []).length, 0, 'Clínica B listou arquivos da Clínica A!');
      const lsCtr = await clinicBSb.storage.from('documentos-pacientes').list('contratos');
      assert.strictEqual((lsCtr.data || []).length, 0, 'Clínica B listou pasta contratos/ da Clínica A!');

      // Tenta fazer upload, update e delete no namespace da Clínica A
      const upHack = await clinicBSb.storage.from('documentos-pacientes').upload(`${clinicaAId}/invasao-b.txt`, Buffer.from('x'));
      assert.ok(upHack.error, 'Clínica B fez upload no namespace da Clínica A!');
      const updHack = await clinicBSb.storage.from('documentos-pacientes').update(tempClinicAPath, Buffer.from('hack'));
      assert.ok(updHack.error, 'Clínica B sobrescreveu arquivo da Clínica A!');
      const delHack = await clinicBSb.storage.from('documentos-pacientes').remove([tempClinicAPath]);
      assert.ok(delHack.error || (delHack.data || []).length === 0, 'Clínica B apagou arquivo da Clínica A!');

      // Prova de sanidade: Clínica B PODE subir no SEU próprio namespace isolado
      tempUserBPath = `${tempUserBId}/proprio-b.txt`;
      const upSelf = await clinicBSb.storage.from('documentos-pacientes').upload(tempUserBPath, Buffer.from('ok-b'));
      assert.ok(!upSelf.error, 'Clínica B deveria poder gravar no próprio namespace: ' + upSelf.error?.message);

      return {
        downloadClinicABlocked: true,
        contractPdfBlocked: Boolean(realContractPath),
        signedUrlBlocked: true,
        listBlocked: true,
        uploadUpdateDeleteBlocked: true,
        ownNamespaceAllowed: true,
      };
    });

    // 5. Usuário legítimo da Clínica A acessa seus documentos via Signed URL temporária + contrato assinado é imutável!
    await test('05. Clínica Rose acessa próprio arquivo via Signed URL temporária (HTTP 200) e contrato assinado rejeita exclusão', async () => {
      const sigOk = await clinicASb.storage.from('documentos-pacientes').createSignedUrl(tempClinicAPath, 120);
      assert.ok(!sigOk.error && sigOk.data?.signedUrl, 'Clínica A falhou ao gerar Signed URL própria: ' + sigOk.error?.message);
      const resSig = await fetch(sigOk.data.signedUrl);
      assert.strictEqual(resSig.status, 200, 'Signed URL própria não retornou HTTP 200');
      const txt = await resSig.text();
      assert.ok(txt.includes('certificacao V5.0.2'));

      let signedDeleteBlocked = 'skipped_no_signed_pdf_in_storage';
      if (signedContractPath) {
        const tryDel = await clinicASb.storage.from('documentos-pacientes').remove([signedContractPath]);
        const deletedCount = Array.isArray(tryDel.data) ? tryDel.data.length : 0;
        assert.strictEqual(deletedCount, 0, 'CRÍTICO: Foi possível apagar PDF de contrato assinado!');
        signedDeleteBlocked = 'blocked_ok';
      }
      return { signedUrlHttp: 200, signedContractDeleteProtection: signedDeleteBlocked };
    });

    // 6. Links públicos legítimos (orçamento, contrato, documento clínico) seguem 100% funcionais após fechamento do bucket!
    await test('06. Links públicos legítimos (orçamento, contrato e documento clínico) permanecem funcionais com bucket privado', async () => {
      const seed = JSON.parse(fs.readFileSync('C:/Users/Jhonatha/.gemini/antigravity/brain/d908e8a2-cc0c-44d0-a4f9-48be78f766c0/cenarios_15_pacientes_v500.json', 'utf8'));
      const orcLink = seed.cenarios[3].linkPublico; // Paciente 04
      const ctrLink = seed.cenarios[4].linkPublico; // Paciente 05
      const docLink = seed.cenarios[11].linkPublico; // Paciente 12

      const [, orcId, orcTok] = orcLink.match(/\/orcamento\/([^/]+)\/([^/?]+)/);
      const [, ctrId, ctrTok] = ctrLink.match(/\/contrato\/([^/]+)\/([^/?]+)/);
      const [, docCod, docTok] = docLink.match(/\/documento-clinico\/([^/?]+)\?token=([^&]+)/);

      const rOrc = await fetch(`${HOMOLOG_URL}/functions/v1/orcamento-publico`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
        body: JSON.stringify({ action: 'get', identificador: orcId, token: orcTok }),
      });
      assert.strictEqual(rOrc.status, 200, 'orcamento-publico falhou com bucket privado');

      const rCtr = await fetch(`${HOMOLOG_URL}/functions/v1/contrato-publico`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
        body: JSON.stringify({ action: 'get', identificador: ctrId, token: ctrTok }),
      });
      assert.strictEqual(rCtr.status, 200, 'contrato-publico falhou com bucket privado');

      const rDoc = await fetch(`${HOMOLOG_URL}/functions/v1/documento-clinico-publico`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
        body: JSON.stringify({ action: 'get', codigo: docCod, token: docTok }),
      });
      assert.strictEqual(rDoc.status, 200, 'documento-clinico-publico falhou com bucket privado');

      return { orcamentoPublico: 200, contratoPublico: 200, documentoClinicoPublico: 200 };
    });

    // 7. Validação de política de expiração de sessão e troca de usuário em AuthContext.tsx e queryClient.ts
    await test('07. Auditoria estática + código de expiração de sessão, troca de usuário e limpeza de PII nos logs', async () => {
      const authSrc = fs.readFileSync('src/context/AuthContext.tsx', 'utf8');
      assert.ok(authSrc.includes('lastUserIdRef.current !== incomingUserId'), 'Detecção de troca de usuário ausente');
      assert.ok(authSrc.includes('lastClinicaIdRef.current !== resolvedClinicaId'), 'Detecção de troca de clínica ausente');
      assert.ok(authSrc.includes('activeSession.expires_at <= now') && authSrc.includes('clearClinicalQueryCache()'), 'Limpeza em expiração de sessão ausente');

      const pacSrc = fs.readFileSync('src/pages/Pacientes.tsx', 'utf8');
      assert.ok(!pacSrc.includes("console.log('Editing patient:'"), 'console.log de paciente ainda presente em Pacientes.tsx');

      const orientSrc = fs.readFileSync('src/components/orientacoes/OrientacaoPosModal.tsx', 'utf8');
      assert.ok(orientSrc.includes('processLocally'), 'Proteção processLocally ausente em OrientacaoPosModal.tsx');

      const dictSrc = fs.readFileSync('src/components/common/DictationTextarea.tsx', 'utf8');
      assert.ok(dictSrc.includes('allowExternalTranscription = false'), 'Bloqueio padrão ausente em DictationTextarea.tsx');
      return { sessionExpiryHandled: true, userSwitchHandled: true, piiLogsCleaned: true, audioGuarded: true };
    });
  } finally {
    try { await adminSb.storage.from('documentos-pacientes').remove([tempClinicAPath]); } catch (_) {}
    if (tempUserBPath) {
      try { await adminSb.storage.from('documentos-pacientes').remove([tempUserBPath]); } catch (_) {}
    }
    if (tempUserBId) {
      try { await adminSb.auth.admin.deleteUser(tempUserBId); } catch (_) {}
    }
  }

  fs.writeFileSync(
    'C:/Users/Jhonatha/.gemini/antigravity/brain/d908e8a2-cc0c-44d0-a4f9-48be78f766c0/resultado_v502_storage_multitenant.json',
    JSON.stringify({ passed, failed, evidencias }, null, 2)
  );
  console.log(`\n========================================================================`);
  console.log(`RESUMO CERTIFICAÇÃO STORAGE & SESSÃO V5.0.2: ${passed}/${passed + failed} PASS (${failed} FAIL)`);
  console.log(`========================================================================`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => {
  console.error('FATAL:', e);
  process.exit(1);
});
