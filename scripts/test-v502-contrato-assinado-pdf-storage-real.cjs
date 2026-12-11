/**
 * TESTE REAL NO STORAGE DE HOMOLOGAÇÃO (fsroaymkuopapwlnknhl)
 * Validação de Imutabilidade de PDF de Contrato Assinado (Fictício)
 *
 * Cria um contrato EXCLUSIVAMENTE FICTÍCIO em homologação, conclui assinaturas
 * (paciente + profissional), gera e arquiva o PDF oficial em `contratos/<ID>/...`
 * no bucket privado `documentos-pacientes` e testa diretamente no Storage:
 *   1. Download autorizado (Clínica Rose autenticada)
 *   2. Download não autorizado (anônimo + URL direta /object/public e /object/authenticated)
 *   3. Tentativa de sobrescrita (upload upsert:true e update pela Clínica Rose)
 *   4. Tentativa de exclusão (remove pela Clínica Rose)
 *   5. Acesso completo por usuário autenticado de OUTRA clínica (download, signedUrl, list, upsert, update, remove)
 *   6. Preservação do hash SHA-256 bit a bit pós-ataques
 *   7. Funcionamento do link legítimo do paciente (Edge Function `contrato-publico` + Signed URL)
 *
 * Limpa exclusivamente o contrato fictício temporário e o Usuário B temporário ao final.
 */
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');

const HOMOLOG_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const PROD_REF = 'skonxcdojbkbfnfemayz';
if (HOMOLOG_URL.includes(PROD_REF)) {
  throw new Error('BLOQUEIO DE SEGURANÇA: nunca executar contra produção!');
}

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

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function buildMinimalValidPdf(titleText) {
  const safe = String(titleText).replace(/[()\\]/g, '');
  const content = `BT /F1 12 Tf 50 750 Td (${safe}) Tj ET`;
  const pdf = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(content, 'utf8')} >> stream\n${content}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    'xref',
    '0 6',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    '0000000115 00000 n ',
    '0000000241 00000 n ',
    '0000000380 00000 n ',
    'trailer << /Size 6 /Root 1 0 R >>',
    'startxref',
    '450',
    '%%EOF\n',
  ].join('\n');
  return Buffer.from(pdf, 'utf8');
}

let passed = 0;
let failed = 0;
const evidencias = [];

async function test(name, fn) {
  try {
    const info = await fn();
    passed++;
    evidencias.push({ status: 'PASS', name, info: info || null });
    console.log(`✅ [PASS] ${name}` + (info ? ` -> ${JSON.stringify(info)}` : ''));
  } catch (err) {
    failed++;
    evidencias.push({ status: 'FAIL', name, error: err?.message || String(err) });
    console.error(`❌ [FAIL] ${name} -> ${err?.message || err}`);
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

  // Buscar 1 paciente fictício existente de homologação
  const { data: pacs } = await adminSb
    .from('pacientes')
    .select('id, nome')
    .eq('user_id', clinicaAId)
    .limit(1);
  assert.ok(pacs && pacs.length > 0, 'Nenhum paciente fictício localizado em homologação');
  const paciente = pacs[0];

  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  const identificador = `CTR-${suffix}`;
  const publicToken = `tok-fict-${crypto.randomBytes(16).toString('hex')}`;
  const pdfPath = `contratos/${identificador}/contrato-assinado-v1.pdf`;
  const pdfOriginalBuf = buildMinimalValidPdf(`CONTRATO FICTICIO ASSINADO ${identificador} - HOMOLOGACAO V5.0.2`);
  const hashInicial = sha256Hex(pdfOriginalBuf);
  const pdfAdulteradoBuf = buildMinimalValidPdf(`PDF ADULTERADO INDEVIDAMENTE ${identificador}`);
  const nowIso = new Date().toISOString();

  let docId = null;
  let tempUserBId = null;

  try {
    // 0. Criar contrato FICTÍCIO já com assinaturas bilaterais concluídas e arquivar o PDF oficial no Storage
    const { error: upErr } = await adminSb.storage
      .from('documentos-pacientes')
      .upload(pdfPath, pdfOriginalBuf, { contentType: 'application/pdf', upsert: false });
    assert.ok(!upErr, 'Falha ao arquivar PDF fictício inicial: ' + upErr?.message);

    const { data: docInserted, error: insErr } = await adminSb
      .from('documentos_clinicos')
      .insert({
        user_id: clinicaAId,
        clinica_id: clinicaAId,
        paciente_id: paciente.id,
        paciente_nome: `[FICTICIO] ${paciente.nome}`,
        tipo: 'contrato',
        titulo: `Contrato Fictício Homologação ${identificador}`,
        conteudo: 'Contrato exclusivamente fictício para validação de imutabilidade no Storage V5.0.2.',
        identificador,
        assinado_em: nowIso,
        assinante_nome: `[FICTICIO] ${paciente.nome}`,
        hash_integridade: hashInicial,
        valor_total: 1500,
        itens: {
          status: 'assinado',
          contratoId: identificador,
          tokenAssinatura: publicToken,
          pdfStoragePath: pdfPath,
          pdfPath,
          pdfHashSha256: hashInicial,
          assinaturaPaciente: {
            nome: `[FICTICIO] ${paciente.nome}`,
            assinadoEm: nowIso,
            hash: hashInicial,
          },
          assinaturaProfissional: {
            nome: 'Dra. Rosângela (Homologação)',
            cro: 'CRO-AL 0000',
            assinadoEm: nowIso,
          },
          valorTotal: 1500,
          versao: 1,
        },
      })
      .select('id')
      .single();
    assert.ok(!insErr && docInserted?.id, 'Falha ao inserir contrato fictício: ' + insErr?.message);
    docId = docInserted.id;

    // Criar Usuário B temporário (outra clínica) para testar isolamento cruzado
    const emailB = `outra.clinica.pdf.${Date.now()}@homolog.test`;
    const passB = 'OutraClinicaPdf!2026#Safe';
    const createdB = await adminSb.auth.admin.createUser({
      email: emailB,
      password: passB,
      email_confirm: true,
    });
    assert.ok(!createdB.error && createdB.data?.user?.id, 'Falha ao criar Usuário B');
    tempUserBId = createdB.data.user.id;
    const clinicBSb = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });
    const loginB = await clinicBSb.auth.signInWithPassword({ email: emailB, password: passB });
    assert.ok(!loginB.error && loginB.data?.session, 'Login Usuário B falhou');

    // TESTE 1: Download autorizado (Clínica Rose autenticada)
    await test('01. Download autorizado pela Clínica Rose autenticada (download + Signed URL HTTP 200 + SHA-256)', async () => {
      const dl = await clinicASb.storage.from('documentos-pacientes').download(pdfPath);
      assert.ok(!dl.error && dl.data, 'Download autorizado falhou: ' + dl.error?.message);
      const buf = Buffer.from(await dl.data.arrayBuffer());
      assert.strictEqual(buf.subarray(0, 5).toString('ascii'), '%PDF-');
      assert.strictEqual(sha256Hex(buf), hashInicial);

      const signed = await clinicASb.storage.from('documentos-pacientes').createSignedUrl(pdfPath, 300);
      assert.ok(!signed.error && signed.data?.signedUrl, 'Signed URL autorizada falhou');
      const res = await fetch(signed.data.signedUrl);
      assert.strictEqual(res.status, 200);
      const bufSigned = Buffer.from(await res.arrayBuffer());
      assert.strictEqual(sha256Hex(bufSigned), hashInicial);

      return { httpSigned: res.status, bytes: buf.length, sha256Match: true };
    });

    // TESTE 2: Download não autorizado (anônimo SDK + URL direta /object/public e /object/authenticated)
    await test('02. Download não autorizado (anônimo + URL direta /object/public e /object/authenticated) bloqueado', async () => {
      const rPub = await fetch(`${HOMOLOG_URL}/storage/v1/object/public/documentos-pacientes/${pdfPath}`);
      const rAuth = await fetch(`${HOMOLOG_URL}/storage/v1/object/authenticated/documentos-pacientes/${pdfPath}`);
      const rAnonBearer = await fetch(`${HOMOLOG_URL}/storage/v1/object/authenticated/documentos-pacientes/${pdfPath}`, {
        headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
      });
      const dlAnon = await anonSb.storage.from('documentos-pacientes').download(pdfPath);

      assert.ok([400, 401, 403, 404].includes(rPub.status), `URL pública retornou ${rPub.status}`);
      assert.ok([400, 401, 403, 404].includes(rAuth.status), `URL authenticated sem JWT retornou ${rAuth.status}`);
      assert.ok([400, 401, 403, 404].includes(rAnonBearer.status), `URL authenticated com anon retornou ${rAnonBearer.status}`);
      assert.ok(Boolean(dlAnon.error), 'Download anon via SDK deveria falhar');

      return { publicHttp: rPub.status, authNoJwtHttp: rAuth.status, anonBearerHttp: rAnonBearer.status, sdkAnonBlocked: true };
    });

    // TESTE 3: Tentativa de sobrescrita pela própria Clínica Rose autenticada (upload upsert:true E update)
    await test('03. Tentativa de sobrescrita do PDF assinado (upsert:true e update) BLOQUEADA pela imutabilidade', async () => {
      const upOverwrite = await clinicASb.storage
        .from('documentos-pacientes')
        .upload(pdfPath, pdfAdulteradoBuf, { contentType: 'application/pdf', upsert: true });
      const updOverwrite = await clinicASb.storage
        .from('documentos-pacientes')
        .update(pdfPath, pdfAdulteradoBuf, { contentType: 'application/pdf' });

      assert.ok(Boolean(upOverwrite.error), 'upload(upsert:true) em PDF assinado deveria ser bloqueado!');
      assert.ok(Boolean(updOverwrite.error), 'update() em PDF assinado deveria ser bloqueado!');

      return {
        upsertBlocked: true,
        upsertError: upOverwrite.error.message,
        updateBlocked: true,
        updateError: updOverwrite.error.message,
      };
    });

    // TESTE 4: Tentativa de exclusão pela própria Clínica Rose autenticada
    await test('04. Tentativa de exclusão do PDF assinado (remove) BLOQUEADA — arquivo preservado no Storage', async () => {
      const rem = await clinicASb.storage.from('documentos-pacientes').remove([pdfPath]);
      // Supabase Storage remove() pode retornar erro OU array vazio [] quando RLS bloqueia DELETE
      const deletedCount = Array.isArray(rem.data) ? rem.data.length : 0;
      assert.ok(Boolean(rem.error) || deletedCount === 0, `PDF assinado foi excluído! deletedCount=${deletedCount}`);

      // Confirma via admin que o arquivo continua intacto no Storage
      const stillThere = await adminSb.storage.from('documentos-pacientes').download(pdfPath);
      assert.ok(!stillThere.error && stillThere.data, 'PDF assinado desapareceu após tentativa de exclusão!');
      return { removeBlocked: true, deletedCount, stillExistsInStorage: true };
    });

    // TESTE 5: Acesso por usuário autenticado de OUTRA clínica
    await test('05. Usuário autenticado de OUTRA clínica bloqueado em download, Signed URL, list, overwrite e delete', async () => {
      const bDl = await clinicBSb.storage.from('documentos-pacientes').download(pdfPath);
      const bSigned = await clinicBSb.storage.from('documentos-pacientes').createSignedUrl(pdfPath, 300);
      const bList = await clinicBSb.storage.from('documentos-pacientes').list(`contratos/${identificador}`);
      const bUpsert = await clinicBSb.storage
        .from('documentos-pacientes')
        .upload(pdfPath, pdfAdulteradoBuf, { contentType: 'application/pdf', upsert: true });
      const bUpd = await clinicBSb.storage
        .from('documentos-pacientes')
        .update(pdfPath, pdfAdulteradoBuf, { contentType: 'application/pdf' });
      const bRem = await clinicBSb.storage.from('documentos-pacientes').remove([pdfPath]);

      assert.ok(Boolean(bDl.error), 'Usuário B conseguiu baixar PDF assinado da Clínica Rose!');
      assert.ok(Boolean(bSigned.error) || !bSigned.data?.signedUrl, 'Usuário B gerou Signed URL da Clínica Rose!');
      assert.strictEqual((bList.data || []).length, 0, 'Usuário B listou pasta do contrato da Clínica Rose!');
      assert.ok(Boolean(bUpsert.error), 'Usuário B sobrescreveu PDF da Clínica Rose!');
      assert.ok(Boolean(bUpd.error), 'Usuário B atualizou PDF da Clínica Rose!');
      assert.ok(Boolean(bRem.error) || (bRem.data || []).length === 0, 'Usuário B excluiu PDF da Clínica Rose!');

      return {
        downloadBlocked: true,
        signedUrlBlocked: true,
        listCount: (bList.data || []).length,
        upsertBlocked: true,
        updateBlocked: true,
        removeBlocked: true,
      };
    });

    // TESTE 6: Preservação do hash SHA-256 bit a bit após todas as tentativas de ataque
    await test('06. Preservação integral do hash SHA-256 pós-ataques (bit a bit idêntico)', async () => {
      const dlFinal = await clinicASb.storage.from('documentos-pacientes').download(pdfPath);
      assert.ok(!dlFinal.error && dlFinal.data, 'Download final falhou');
      const bufFinal = Buffer.from(await dlFinal.data.arrayBuffer());
      const hashFinal = sha256Hex(bufFinal);
      assert.strictEqual(hashFinal, hashInicial, `Hash alterado! inicial=${hashInicial} final=${hashFinal}`);
      assert.strictEqual(bufFinal.length, pdfOriginalBuf.length);
      return { hashInicial, hashFinal, bitIdentical: true, bytes: bufFinal.length };
    });

    // TESTE 7: Funcionamento do link legítimo do paciente via Edge Function `contrato-publico`
    await test('07. Link legítimo do paciente (`contrato-publico` POST get) retorna HTTP 200 e PDF íntegro via Signed URL', async () => {
      const edgeRes = await fetch(`${HOMOLOG_URL}/functions/v1/contrato-publico`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
        body: JSON.stringify({ action: 'get', identificador, token: publicToken }),
      });
      assert.strictEqual(edgeRes.status, 200, `contrato-publico retornou HTTP ${edgeRes.status}`);
      const payload = await edgeRes.json();
      const signedPdfUrl =
        payload?.signedPdfUrl ||
        payload?.pdfSignedUrl ||
        payload?.pdfUrl ||
        payload?.pdfOficialUrl ||
        payload?.contrato?.signedPdfUrl ||
        payload?.contrato?.pdfSignedUrl ||
        payload?.contrato?.pdfUrl ||
        payload?.contrato?.pdfOficialUrl ||
        payload?.contrato?.itens?.pdfSignedUrl ||
        payload?.contrato?.itens?.pdfUrl ||
        null;
      assert.ok(signedPdfUrl && signedPdfUrl.includes('token='), `contrato-publico não retornou Signed URL: ${JSON.stringify(Object.keys(payload || {}))}`);

      const pdfFetch = await fetch(signedPdfUrl);
      assert.strictEqual(pdfFetch.status, 200, `Download via Signed URL do link do paciente retornou HTTP ${pdfFetch.status}`);
      const pdfBufPaciente = Buffer.from(await pdfFetch.arrayBuffer());
      assert.strictEqual(pdfBufPaciente.subarray(0, 5).toString('ascii'), '%PDF-');
      assert.strictEqual(sha256Hex(pdfBufPaciente), hashInicial);

      return { edgeHttp: edgeRes.status, patientPdfHttp: pdfFetch.status, patientPdfSha256Match: true };
    });
  } finally {
    // Limpeza exclusivamente dos artefatos fictícios criados neste teste
    if (tempUserBId) {
      try { await adminSb.auth.admin.deleteUser(tempUserBId); } catch {}
    }
    if (docId) {
      try { await adminSb.from('documentos_clinicos').delete().eq('id', docId); } catch {}
    }
    try { await adminSb.storage.from('documentos-pacientes').remove([pdfPath]); } catch {}
  }

  const outPath = path.resolve(
    'C:/Users/Jhonatha/.gemini/antigravity/brain/d908e8a2-cc0c-44d0-a4f9-48be78f766c0/resultado_v502_pdf_assinado_storage_real.json'
  );
  fs.writeFileSync(
    outPath,
    JSON.stringify({ executedAt: new Date().toISOString(), environment: 'homologacao (fsroaymkuopapwlnknhl)', identificador, hashInicial, passed, failed, evidencias }, null, 2),
    'utf8'
  );
  console.log(`\n=== RESUMO IMUTABILIDADE PDF ASSINADO (STORAGE REAL HOMOLOG): ${passed}/${passed + failed} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
})();
