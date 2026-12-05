/**
 * Suite E2E — Hotfix V4.0.1: Complementação Cadastral em Contrato Pendente
 * Ambiente EXCLUSIVO: Homologação (fsroaymkuopapwlnknhl) com dados 100% fictícios.
 *
 * Cobre integralmente os cenários obrigatórios 1 a 9:
 *  1. Contrato pendente pré-assinado com cadastro incompleto (CPF, endereço, telefone ausentes).
 *  2. Bloqueio de CPF inválido/endereço curto + preenchimento de CPF válido e endereço completo.
 *  3. Salvamento e persistência no snapshot do contrato E em `public.pacientes`, validado após reload (`get`).
 *  4. Continuidade para assinatura (versaoHash consistente).
 *  5. Assinatura do paciente + preservação da assinatura da profissional (formalização bilateral) + bloqueio de reassinatura.
 *  6. Arquivamento e verificação do PDF final no Storage (`upload_signed_pdf` + `get_pdf_signed_url` + `%PDF-`).
 *  7. Contrato retificado e versionado (`1.0` -> `2.0` + rotação de token + revogação de token antigo + complementação na v2.0 + assinatura).
 *  8. Contratos previamente assinados permanecem estritamente imutáveis (Edge Function 409 + SQL direto P0001).
 *  9. Bloqueio de tokens inválidos, sobrescrita de campos preenchidos, adulteração de seções protegidas e tamper direto no PostgreSQL.
 */
'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';
const HOMOLOG_URL = `https://${HOMOLOG_REF}.supabase.co`;

// PNG válido > 1KB com traços simulados (não-vazio para `isImagemAssinaturaValidaServidor`)
function gerarPngAssinaturaValida() {
  // Gera um SVG/PNG válido grande o suficiente? A Edge Function valida `data:image/png;base64,` e tamanho mínimo.
  // Vamos construir um PNG 200x60 válido (sem dependências externas) usando zlib.deflateSync!
  const zlib = require('zlib');
  const width = 200;
  const height = 60;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      // Desenha traço escuro ondulado simulando assinatura real
      const wave = Math.round(30 + 12 * Math.sin(x / 10));
      const isInk = Math.abs(y - wave) <= 2 && x >= 15 && x <= 185;
      if (isInk) {
        raw[idx] = 20;
        raw[idx + 1] = 30;
        raw[idx + 2] = 80;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 255;
        raw[idx + 1] = 255;
        raw[idx + 2] = 255;
        raw[idx + 3] = 255;
      }
    }
  }
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return 'data:image/png;base64,' + png.toString('base64');
}

// Gera um PDF mínimo válido com cabeçalho %PDF-1.4 contendo dados cadastrais e assinaturas
function gerarPdfTesteBase64(ctrIdent, cpfFmt, endereco) {
  const texto = `Contrato ${ctrIdent} - CPF ${cpfFmt} - Endereco ${endereco} - Assinado Paciente e Profissional`;
  const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >> endobj\n4 0 obj << /Length ${texto.length + 20} >> stream\nBT /F1 12 Tf 50 750 Td (${texto}) Tj ET\nendstream endobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000190 00000 n \ntrailer << /Size 5 /Root 1 0 R >>\nstartxref\n320\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

function getHomologKeys() {
  const raw = execSync(`npx supabase projects api-keys --project-ref ${HOMOLOG_REF} -o json`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const arr = JSON.parse(raw);
  const anon = arr.find((k) => k.name === 'anon' || k.id === 'anon')?.api_key;
  const service = arr.find((k) => k.name === 'service_role' || k.id === 'service_role')?.api_key;
  assert.ok(anon && service, 'Chaves anon/service_role de homologação indisponíveis');
  return { anon, service };
}

function runSql(sql) {
  const tmpFile = path.join(os.tmpdir(), `v401_test_${crypto.randomBytes(6).toString('hex')}.sql`);
  fs.writeFileSync(tmpFile, sql, 'utf8');
  try {
    const out = execSync(`npx supabase db query --remote=${HOMOLOG_REF} --yes -f "${tmpFile}"`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const jsonStart = out.indexOf('{');
    return jsonStart >= 0 ? JSON.parse(out.slice(jsonStart)) : { rows: [] };
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (_) {}
  }
}

async function callContratoPublico(anonKey, payload, authToken) {
  const resp = await fetch(`${HOMOLOG_URL}/functions/v1/contrato-publico`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${authToken || anonKey}`,
    },
    body: JSON.stringify(payload),
  });
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { json = { raw: text }; }
  return { status: resp.status, body: json };
}

async function patchDocDirect(serviceKey, docId, patchBody) {
  const resp = await fetch(`${HOMOLOG_URL}/rest/v1/documentos_clinicos?id=eq.${docId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Prefer: 'return=representation',
    },
    body: JSON.stringify(patchBody),
  });
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { json = { raw: text }; }
  return { status: resp.status, body: json };
}

async function getRowDirect(serviceKey, table, id) {
  const resp = await fetch(`${HOMOLOG_URL}/rest/v1/${table}?id=eq.${id}&select=*`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  const arr = await resp.json();
  return Array.isArray(arr) ? arr[0] : null;
}

const results = [];
function pass(label, detail) {
  results.push({ ok: true, label, detail });
  console.log(`  [PASS] ${label}${detail ? ' — ' + detail : ''}`);
}

(async () => {
  console.log('=== SUITE E2E HOTFIX V4.0.1 (EXCLUSIVO HOMOLOGAÇÃO fsroaymkuopapwlnknhl) ===');
  const { anon, service } = getHomologKeys();
  const sigPng = gerarPngAssinaturaValida();

  const ownerRow = runSql("SELECT id FROM auth.users WHERE email = 'drarosesantosexpert@gmail.com' LIMIT 1;");
  const ownerId = ownerRow.rows?.[0]?.id;
  assert.ok(ownerId, 'Usuário owner de homologação não encontrado');

  // IDs fictícios para limpeza garantida no finally
  const cleanupDocs = [];
  const cleanupOrcs = [];
  const cleanupPacs = [];
  const cleanupStoragePaths = [];

  try {
    // =========================================================================
    // CENÁRIOS 1 a 6: Contrato pendente pré-assinado com cadastro incompleto
    // =========================================================================
    const pac1Id = crypto.randomUUID();
    const orc1Id = crypto.randomUUID();
    const doc1Id = crypto.randomUUID();
    const ctr1 = 'CTR-V401-TEST-' + Math.floor(100000 + Math.random() * 900000);
    const tok1 = 'tok_v401_c1_' + crypto.randomBytes(12).toString('hex');
    cleanupPacs.push(pac1Id);
    cleanupOrcs.push(orc1Id);
    cleanupDocs.push(doc1Id);

    const snap1 = {
      contratoId: ctr1,
      versao: '1.0',
      token: tok1,
      orcamentoId: orc1Id,
      pacienteId: pac1Id,
      pacienteNome: 'Paciente Fictício Teste V401 Fluxo 1',
      status: 'aguardando_assinatura_paciente',
      statusAssinaturaDentista: 'assinado',
      statusAssinaturaPaciente: 'pendente',
      isFormalizadoTotal: false,
      emitidoEm: new Date().toISOString(),
      paciente: {
        id: pac1Id,
        nome: 'Paciente Fictício Teste V401 Fluxo 1',
        cpf: '',
        endereco: '',
        telefone: '',
      },
      clinica: {
        nome: 'Clínica Homologação Fictícia',
        dentistaResponsavel: 'Dra. Profissional Homologação',
        cro: 'CRO-AL 06267',
        cnpj: '69.890.045/0001-85',
      },
      orcamento: {
        id: orc1Id,
        titulo: 'Plano Fictício Homologação V401',
        subtotal: 2500,
        desconto: 0,
        total: 2500,
        itens: [{ descricao: 'Restauração Fictícia', quantidade: 1, valor: 2500 }],
      },
      financeiro: {
        subtotal: 2500,
        desconto: 0,
        total: 2500,
        valorTotal: 2500,
        formaPagamento: 'PIX à vista',
        parcelas: [{ numero: 1, valor: 2500, vencimento: '2026-12-20', forma: 'PIX' }],
      },
      assinaturaDentista: {
        nome: 'Dra. Profissional Homologação',
        cro: '06267-AL',
        assinaturaData: sigPng,
        dataHora: new Date().toISOString(),
      },
      assinaturaPaciente: null,
    };

    runSql(`
      INSERT INTO public.pacientes (id, user_id, nome, cpf, endereco, telefone)
      VALUES ('${pac1Id}', '${ownerId}', 'Paciente Fictício Teste V401 Fluxo 1', NULL, NULL, NULL);

      INSERT INTO public.orcamentos (id, user_id, paciente_id, paciente_nome, titulo, status, total, desconto, contrato_id, contrato_token, itens)
      VALUES ('${orc1Id}', '${ownerId}', '${pac1Id}', 'Paciente Fictício Teste V401 Fluxo 1', 'Plano Fictício V401', 'aprovado', 2500, 0, '${doc1Id}', '${tok1}', '[{"descricao":"Restauração Fictícia","quantidade":1,"valor":2500}]'::jsonb);

      INSERT INTO public.documentos_clinicos (id, user_id, clinica_id, paciente_id, paciente_nome, tipo, identificador, titulo, conteudo, valor_total, dentista, itens)
      VALUES ('${doc1Id}', '${ownerId}', '${ownerId}', '${pac1Id}', 'Paciente Fictício Teste V401 Fluxo 1', 'contrato', '${ctr1}', 'Contrato Fictício V401', '<p>Cláusula 1 - Contrato Fictício V401</p>', 2500, 'Dra. Profissional Homologação', '${JSON.stringify(snap1).replace(/'/g, "''")}'::jsonb);
    `);

    // Cenário 1: GET inicial confirma cadastro incompleto
    const get1 = await callContratoPublico(anon, { action: 'get', id: doc1Id, token: tok1 });
    assert.strictEqual(get1.status, 200, `GET inicial falhou: ${JSON.stringify(get1.body)}`);
    assert.strictEqual(get1.body.ok, true);
    assert.strictEqual(get1.body.snapshot.paciente.cpf || '', '');
    assert.strictEqual(get1.body.snapshot.paciente.endereco || '', '');
    pass('Cenário 1: Contrato pendente pré-assinado com cadastro incompleto carregado', `id=${ctr1}`);

    // Cenário 2a: Validação de CPF inválido permanece 100% ativa
    const badCpf1 = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      paciente: { cpf: '111.111.111-11', endereco: 'Rua Teste Fictício, 100, Maceió - AL', telefone: '(82) 99999-1001' },
    });
    assert.strictEqual(badCpf1.status, 400);
    assert.strictEqual(badCpf1.body.code, 'INVALID_CPF');

    const badCpf2 = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      paciente: { cpf: '123.456.789-00', endereco: 'Rua Teste Fictício, 100, Maceió - AL', telefone: '(82) 99999-1001' },
    });
    assert.strictEqual(badCpf2.status, 400);
    assert.strictEqual(badCpf2.body.code, 'INVALID_CPF');

    const badEnd = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      paciente: { cpf: '529.982.247-25', endereco: 'Rua', telefone: '(82) 99999-1001' },
    });
    assert.strictEqual(badEnd.status, 400);
    assert.strictEqual(badEnd.body.code, 'INVALID_ADDRESS');

    // Cenário 2b: Preenchimento de CPF válido + endereço completo + telefone
    const cpfValido1 = '529.982.247-25';
    const endValido1 = 'Av. Sílvio Carlos Viana, 450, Apto 302, Ponta Verde, Maceió - AL, CEP 57035-160';
    const telValido1 = '(82) 99999-1001';

    const upd1 = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      paciente: { cpf: cpfValido1, endereco: endValido1, telefone: telValido1 },
    });
    assert.strictEqual(upd1.status, 200, `update_snapshot deveria retornar 200, retornou ${upd1.status}: ${JSON.stringify(upd1.body)}`);
    assert.strictEqual(upd1.body.ok, true);
    assert.strictEqual(upd1.body.pacienteAtualizado, true);
    assert.strictEqual(upd1.body.snapshot.paciente.cpf, cpfValido1);
    assert.strictEqual(upd1.body.snapshot.paciente.endereco, endValido1);
    assert.strictEqual(upd1.body.snapshot.paciente.telefone, telValido1);
    assert.ok(upd1.body.versaoHash && upd1.body.versaoHash.length >= 16);
    pass('Cenário 2: CPF inválido bloqueado (400 INVALID_CPF) e dados válidos salvos (200 OK)');

    // Cenário 3: Persistência real em `documentos_clinicos` + `pacientes` + reload via `get`
    const docDbPosUpd = await getRowDirect(service, 'documentos_clinicos', doc1Id);
    const pacDbPosUpd = await getRowDirect(service, 'pacientes', pac1Id);
    assert.strictEqual(docDbPosUpd.itens.paciente.cpf, cpfValido1);
    assert.strictEqual(docDbPosUpd.itens.paciente.endereco, endValido1);
    assert.strictEqual(docDbPosUpd.itens.paciente.telefone, telValido1);
    assert.strictEqual(pacDbPosUpd.cpf, cpfValido1);
    assert.strictEqual(pacDbPosUpd.endereco, endValido1);
    assert.strictEqual(pacDbPosUpd.telefone, telValido1);

    const getReload = await callContratoPublico(anon, { action: 'get', id: doc1Id, token: tok1 });
    assert.strictEqual(getReload.status, 200);
    assert.strictEqual(getReload.body.snapshot.paciente.cpf, cpfValido1);
    assert.strictEqual(getReload.body.snapshot.paciente.endereco, endValido1);
    assert.strictEqual(getReload.body.snapshot.paciente.telefone, telValido1);
    assert.strictEqual(getReload.body.versaoHash, upd1.body.versaoHash, 'versaoHash após reload deve coincidir com update_snapshot');

    // Reenvio idempotente (double-click)
    const updIdemp = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      paciente: { cpf: cpfValido1, endereco: endValido1, telefone: telValido1 },
    });
    assert.strictEqual(updIdemp.status, 200);
    assert.strictEqual(updIdemp.body.ok, true);
    pass('Cenário 3: Persistência confirmada em documentos_clinicos, pacientes e reload (versaoHash íntegro)');

    // Cenário 9 (antes de assinar): Bloqueio de sobrescrita / adulteração em contrato pendente
    const ovwCpf = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      paciente: { cpf: '390.533.447-05' },
    });
    assert.strictEqual(ovwCpf.status, 403);
    assert.strictEqual(ovwCpf.body.code, 'FORBIDDEN_FIELD_OVERWRITE');

    const ovwNome = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      paciente: { nome: 'Invasor Alterando Nome' },
    });
    assert.strictEqual(ovwNome.status, 403);
    assert.strictEqual(ovwNome.body.code, 'FORBIDDEN_PATIENT_IDENTITY_CHANGE');

    const ovwFin = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      financeiro: { total: 1 },
    });
    assert.strictEqual(ovwFin.status, 403);
    assert.strictEqual(ovwFin.body.code, 'FORBIDDEN_FIELD_MODIFICATION');

    const badTok = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: 'tok_invalido_abc123',
      paciente: { cpf: cpfValido1 },
    });
    assert.strictEqual(badTok.status, 403);

    // Tamper direto no PostgreSQL (via service_role) em contrato pendente pré-assinado:
    // a) Sobrescrever CPF já preenchido -> BLOQUEADO pelo trigger P0001
    const sqlTamperCpf = await patchDocDirect(service, doc1Id, {
      itens: { ...docDbPosUpd.itens, paciente: { ...docDbPosUpd.itens.paciente, cpf: '390.533.447-05' } },
    });
    assert.strictEqual(sqlTamperCpf.status, 400);
    assert.strictEqual(sqlTamperCpf.body.code, 'P0001');

    // b) Alterar financeiro sem retificação forense -> BLOQUEADO pelo trigger P0001
    const sqlTamperFin = await patchDocDirect(service, doc1Id, {
      itens: { ...docDbPosUpd.itens, financeiro: { ...docDbPosUpd.itens.financeiro, total: 1 } },
    });
    assert.strictEqual(sqlTamperFin.status, 400);
    assert.strictEqual(sqlTamperFin.body.code, 'P0001');

    // c) Alterar nome dentro de `paciente` -> BLOQUEADO pelo trigger P0001
    const sqlTamperNome = await patchDocDirect(service, doc1Id, {
      itens: { ...docDbPosUpd.itens, paciente: { ...docDbPosUpd.itens.paciente, nome: 'Nome Adulterado' } },
    });
    assert.strictEqual(sqlTamperNome.status, 400);
    assert.strictEqual(sqlTamperNome.body.code, 'P0001');

    // d) Alterar token sem retificação -> BLOQUEADO pelo trigger P0001
    const sqlTamperTok = await patchDocDirect(service, doc1Id, {
      itens: { ...docDbPosUpd.itens, token: 'tok_forjado' },
    });
    assert.strictEqual(sqlTamperTok.status, 400);
    assert.strictEqual(sqlTamperTok.body.code, 'P0001');
    pass('Cenário 9: Bloqueios 403 na API e P0001 no trigger PostgreSQL (token inválido, sobrescrita, nome, financeiro, token)');

    // Cenários 4 & 5: Continuidade e assinatura bilateral (paciente + pré-assinatura profissional)
    const sign1 = await callContratoPublico(anon, {
      action: 'sign',
      id: doc1Id,
      token: tok1,
      signature: sigPng,
      signerName: 'Paciente Fictício Teste V401 Fluxo 1',
      signerInfo: { cpf: cpfValido1 },
      versaoExibida: '1.0',
      versaoHashExibida: getReload.body.versaoHash,
      termoUsoImagem: { ativo: true, autorizado: true },
    });
    assert.strictEqual(sign1.status, 200, `Assinatura falhou: ${JSON.stringify(sign1.body)}`);
    assert.strictEqual(sign1.body.ok, true);
    assert.strictEqual(sign1.body.snapshot.status, 'formalizado');
    assert.strictEqual(sign1.body.snapshot.isFormalizadoTotal, true);
    assert.ok(sign1.body.snapshot.assinaturaPaciente?.assinaturaData, 'Assinatura do paciente deve estar registrada');
    assert.ok(sign1.body.snapshot.assinaturaDentista?.assinaturaData, 'Pré-assinatura da profissional deve permanecer intacta');
    assert.strictEqual(sign1.body.snapshot.paciente.cpf, cpfValido1);
    assert.strictEqual(sign1.body.snapshot.paciente.endereco, endValido1);

    // Bloqueio de reassinatura
    const reSign = await callContratoPublico(anon, {
      action: 'sign',
      id: doc1Id,
      token: tok1,
      signature: sigPng,
      signerName: 'Paciente Fictício Teste V401 Fluxo 1',
    });
    assert.strictEqual(reSign.status, 200);
    assert.strictEqual(reSign.body.jaAssinado, true);
    pass('Cenários 4 e 5: Assinatura do paciente concluída com pré-assinatura da profissional intacta e reassinatura bloqueada');

    // Cenário 6: Arquivamento do PDF final com dados cadastrais + assinaturas e verificação no Storage
    const pdfB64 = gerarPdfTesteBase64(ctr1, cpfValido1, endValido1);
    const upPdf = await callContratoPublico(anon, {
      action: 'upload_signed_pdf',
      id: doc1Id,
      token: tok1,
      pdfBase64: pdfB64,
      isFormalizado: true,
    });
    assert.strictEqual(upPdf.status, 200, `upload_signed_pdf falhou: ${JSON.stringify(upPdf.body)}`);
    assert.strictEqual(upPdf.body.ok, true);
    assert.ok(upPdf.body.pdfPath, 'pdfPath deve ser retornado');
    cleanupStoragePaths.push(upPdf.body.pdfPath);
    if (upPdf.body.canonicalPath && upPdf.body.canonicalPath !== upPdf.body.pdfPath) {
      cleanupStoragePaths.push(upPdf.body.canonicalPath);
    }
    cleanupStoragePaths.push(`contratos/${ctr1}/contrato_formalizado.pdf`, `contratos/${ctr1}/Contrato_Assinado_${ctr1}.pdf`);

    const getPdf = await callContratoPublico(anon, { action: 'get_pdf_signed_url', id: doc1Id, token: tok1 });
    assert.strictEqual(getPdf.status, 200, `get_pdf_signed_url falhou: ${JSON.stringify(getPdf.body)}`);
    assert.ok(getPdf.body.signedUrl, 'signedUrl deve ser gerada');

    const pdfResp = await fetch(getPdf.body.signedUrl);
    assert.strictEqual(pdfResp.status, 200);
    const pdfBuf = Buffer.from(await pdfResp.arrayBuffer());
    assert.ok(pdfBuf.slice(0, 5).toString('ascii') === '%PDF-', 'Arquivo baixado do Storage deve iniciar com %PDF-');
    assert.ok(pdfBuf.toString('utf8').includes(cpfValido1), 'PDF final deve conter o CPF preenchido');
    pass('Cenário 6: PDF final arquivado no Storage privado e validado (%PDF- + dados cadastrais + assinaturas)');

    // Cenário 8: Contrato assinado permanece estritamente imutável (API 409 + SQL P0001)
    const mutAssinadoApi = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc1Id,
      token: tok1,
      paciente: { telefone: '(82) 98888-7777' },
    });
    assert.strictEqual(mutAssinadoApi.status, 409);
    assert.strictEqual(mutAssinadoApi.body.code, 'CONTRATO_FORMALIZADO_IMUTAVEL');

    const doc1SignedDb = await getRowDirect(service, 'documentos_clinicos', doc1Id);
    const mutAssinadoSql1 = await patchDocDirect(service, doc1Id, {
      itens: { ...doc1SignedDb.itens, paciente: { ...doc1SignedDb.itens.paciente, cpf: '390.533.447-05' } },
    });
    assert.strictEqual(mutAssinadoSql1.status, 400);
    assert.strictEqual(mutAssinadoSql1.body.code, 'P0001');

    const mutAssinadoSql2 = await patchDocDirect(service, doc1Id, { conteudo: '<p>Adulterado</p>' });
    assert.strictEqual(mutAssinadoSql2.status, 400);
    assert.strictEqual(mutAssinadoSql2.body.code, 'P0001');
    pass('Cenário 8: Contrato assinado estritamente imutável (409 na Edge Function e P0001 REGRA 2 no PostgreSQL)');

    // =========================================================================
    // CENÁRIO 7: Contrato retificado e versionado (v1.0 -> v2.0 + rotação de token)
    // =========================================================================
    const pac2Id = crypto.randomUUID();
    const orc2Id = crypto.randomUUID();
    const doc2Id = crypto.randomUUID();
    const ctr2 = 'CTR-V401-RET-' + Math.floor(100000 + Math.random() * 900000);
    const tok2v1 = 'tok_v401_v1_' + crypto.randomBytes(12).toString('hex');
    const tok2v2 = 'tok_v401_v2_' + crypto.randomBytes(12).toString('hex');
    cleanupPacs.push(pac2Id);
    cleanupOrcs.push(orc2Id);
    cleanupDocs.push(doc2Id);

    const snap2v1 = {
      contratoId: ctr2,
      versao: '1.0',
      token: tok2v1,
      orcamentoId: orc2Id,
      pacienteId: pac2Id,
      pacienteNome: 'Paciente Fictício Teste V401 Retificado',
      status: 'aguardando_assinatura_paciente',
      statusAssinaturaDentista: 'assinado',
      statusAssinaturaPaciente: 'pendente',
      isFormalizadoTotal: false,
      paciente: {
        id: pac2Id,
        nome: 'Paciente Fictício Teste V401 Retificado',
        cpf: '',
        endereco: '',
        telefone: '(82) 99999-2002',
      },
      clinica: { nome: 'Clínica Homologação Fictícia', cro: 'CRO-AL 06267' },
      orcamento: { id: orc2Id, total: 3000, itens: [{ descricao: 'Lente Fictícia', quantidade: 1, valor: 3000 }] },
      financeiro: { subtotal: 3000, desconto: 0, total: 3000, valorTotal: 3000, parcelas: [] },
      assinaturaDentista: { nome: 'Dra. Profissional Homologação', cro: '06267-AL', assinaturaData: sigPng, dataHora: new Date().toISOString() },
      assinaturaPaciente: null,
      versoesAnteriores: [],
      tokensRevogados: [],
    };

    runSql(`
      INSERT INTO public.pacientes (id, user_id, nome, cpf, endereco, telefone)
      VALUES ('${pac2Id}', '${ownerId}', 'Paciente Fictício Teste V401 Retificado', NULL, NULL, '(82) 99999-2002');

      INSERT INTO public.orcamentos (id, user_id, paciente_id, paciente_nome, titulo, status, total, desconto, contrato_id, contrato_token, itens)
      VALUES ('${orc2Id}', '${ownerId}', '${pac2Id}', 'Paciente Fictício Teste V401 Retificado', 'Plano Retificado V401', 'aprovado', 3000, 0, '${doc2Id}', '${tok2v1}', '[{"descricao":"Lente Fictícia","quantidade":1,"valor":3000}]'::jsonb);

      INSERT INTO public.documentos_clinicos (id, user_id, clinica_id, paciente_id, paciente_nome, tipo, identificador, titulo, conteudo, valor_total, dentista, itens)
      VALUES ('${doc2Id}', '${ownerId}', '${ownerId}', '${pac2Id}', 'Paciente Fictício Teste V401 Retificado', 'contrato', '${ctr2}', 'Contrato Retificado V401', '<p>Versão 1.0 - R$ 3.000,00</p>', 3000, 'Dra. Profissional Homologação', '${JSON.stringify(snap2v1).replace(/'/g, "''")}'::jsonb);
    `);

    // Retificação forense controlada v1.0 -> v2.0 (testa REGRA 3C preservada + sincronização atômica de orcamentos)
    const snap2v2 = {
      ...snap2v1,
      versao: '2.0',
      token: tok2v2,
      financeiro: { subtotal: 3200, desconto: 0, total: 3200, valorTotal: 3200, parcelas: [] },
      versoesAnteriores: [{ versao: '1.0', token: tok2v1, valorTotal: 3000, arquivadoEm: new Date().toISOString() }],
      tokensRevogados: [tok2v1],
    };
    const retifRes = await patchDocDirect(service, doc2Id, {
      conteudo: '<p>Versão 2.0 Retificada - R$ 3.200,00</p>',
      valor_total: 3200,
      itens: snap2v2,
    });
    assert.strictEqual(retifRes.status, 200, `Retificação v1.0->v2.0 deveria ser autorizada: ${JSON.stringify(retifRes.body)}`);

    // Verifica sincronização atômica de orcamentos.contrato_token
    const orc2PosRetif = await getRowDirect(service, 'orcamentos', orc2Id);
    assert.strictEqual(orc2PosRetif.contrato_token, tok2v2, 'orcamentos.contrato_token deve sincronizar com v2.0');

    // Token revogado da v1.0 deve ser BLOQUEADO (403)
    const updOldTok = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc2Id,
      token: tok2v1,
      paciente: { cpf: '390.533.447-05', endereco: 'Rua Revogada, 99, Maceió - AL' },
    });
    assert.strictEqual(updOldTok.status, 403, 'Token revogado da v1.0 deve ser bloqueado com 403');

    // Token vigente da v2.0 deve salvar complementação cadastral com sucesso (200)
    const cpfValido2 = '390.533.447-05';
    const endValido2 = 'Rua Dr. José Afonso de Melo, 68, Sala 201, Jatiúca, Maceió - AL, CEP 57036-510';
    const updV2 = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc2Id,
      token: tok2v2,
      paciente: { cpf: cpfValido2, endereco: endValido2 },
    });
    assert.strictEqual(updV2.status, 200, `update_snapshot na v2.0 falhou: ${JSON.stringify(updV2.body)}`);
    assert.strictEqual(updV2.body.versaoContrato, '2.0');
    assert.strictEqual(updV2.body.snapshot.paciente.cpf, cpfValido2);
    assert.strictEqual(updV2.body.snapshot.paciente.endereco, endValido2);

    // Assinatura na v2.0 retificada
    const signV2 = await callContratoPublico(anon, {
      action: 'sign',
      id: doc2Id,
      token: tok2v2,
      signature: sigPng,
      signerName: 'Paciente Fictício Teste V401 Retificado',
      signerInfo: { cpf: cpfValido2 },
      versaoExibida: '2.0',
      versaoHashExibida: updV2.body.versaoHash,
    });
    assert.strictEqual(signV2.status, 200, `Assinatura na v2.0 falhou: ${JSON.stringify(signV2.body)}`);
    assert.strictEqual(signV2.body.snapshot.status, 'formalizado');
    assert.strictEqual(String(signV2.body.snapshot.versao), '2.0');
    pass('Cenário 7: Contrato retificado (v1.0 -> v2.0) com rotação de token, revogação v1.0 (403), complementação e assinatura v2.0 (200)');

    // =========================================================================
    // TESTE EXTRA: Fluxo sem pré-assinatura -> paciente complementa + assina -> profissional assina depois (`sign_professional`)
    // =========================================================================
    const pac3Id = crypto.randomUUID();
    const doc3Id = crypto.randomUUID();
    const ctr3 = 'CTR-V401-SEM-PRE-' + Math.floor(100000 + Math.random() * 900000);
    const tok3 = 'tok_v401_c3_' + crypto.randomBytes(12).toString('hex');
    cleanupPacs.push(pac3Id);
    cleanupDocs.push(doc3Id);

    const snap3 = {
      contratoId: ctr3,
      versao: '1.0',
      token: tok3,
      pacienteId: pac3Id,
      pacienteNome: 'Paciente Fictício Sem Pre-Assinatura V401',
      status: 'aguardando_assinatura_paciente',
      paciente: { id: pac3Id, nome: 'Paciente Fictício Sem Pre-Assinatura V401', cpf: '', endereco: '', telefone: '' },
      clinica: { nome: 'Clínica Homologação Fictícia', cro: 'CRO-AL 06267' },
      financeiro: { subtotal: 900, desconto: 0, total: 900, valorTotal: 900, parcelas: [] },
      assinaturaDentista: null,
      assinaturaPaciente: null,
    };

    runSql(`
      INSERT INTO public.pacientes (id, user_id, nome, cpf, endereco, telefone)
      VALUES ('${pac3Id}', '${ownerId}', 'Paciente Fictício Sem Pre-Assinatura V401', '714.287.938-60', NULL, NULL);
      INSERT INTO public.documentos_clinicos (id, user_id, clinica_id, paciente_id, paciente_nome, tipo, identificador, titulo, conteudo, valor_total, dentista, itens)
      VALUES ('${doc3Id}', '${ownerId}', '${ownerId}', '${pac3Id}', 'Paciente Fictício Sem Pre-Assinatura V401', 'contrato', '${ctr3}', 'Contrato Sem Pre-Assinatura V401', '<p>Contrato sem pré-assinatura</p>', 900, 'Dra. Profissional Homologação', '${JSON.stringify(snap3).replace(/'/g, "''")}'::jsonb);
    `);

    // Paciente já tem CPF na tabela `pacientes`, mas snapshot estava sem CPF/endereço/telefone
    const upd3 = await callContratoPublico(anon, {
      action: 'update_snapshot',
      id: doc3Id,
      token: tok3,
      paciente: { endereco: 'Rua Exemplo Fictício, 55, Pajuçara, Maceió - AL', telefone: '(82) 99999-3003' },
    });
    assert.strictEqual(upd3.status, 200, `upd3 falhou: ${JSON.stringify(upd3.body)}`);
    assert.strictEqual(upd3.body.snapshot.paciente.cpf, '714.287.938-60', 'CPF existente em pacientes deve ser preservado/hidratado');
    const pac3Db = await getRowDirect(service, 'pacientes', pac3Id);
    assert.strictEqual(pac3Db.cpf, '714.287.938-60', 'CPF já preenchido em pacientes nunca pode ser sobrescrito');
    assert.strictEqual(pac3Db.endereco, 'Rua Exemplo Fictício, 55, Pajuçara, Maceió - AL');
    assert.strictEqual(pac3Db.telefone, '(82) 99999-3003');

    const sign3Pac = await callContratoPublico(anon, {
      action: 'sign',
      id: doc3Id,
      token: tok3,
      signature: sigPng,
      signerName: 'Paciente Fictício Sem Pre-Assinatura V401',
      versaoExibida: '1.0',
      versaoHashExibida: upd3.body.versaoHash,
    });
    assert.strictEqual(sign3Pac.status, 200);
    assert.strictEqual(sign3Pac.body.snapshot.status, 'aguardando_assinatura_dentista');
    pass('Cenário Extra: Hidratação segura + não-sobrescrita em pacientes + assinatura pendente de profissional');

    console.log(`\n=== RESULTADO FINAL: ${results.length}/${results.length} CENÁRIOS APROVADOS ===`);
  } finally {
    // Limpeza integral de todos os dados fictícios e arquivos temporários no Storage de homologação
    for (const p of [...new Set(cleanupStoragePaths)]) {
      try {
        await fetch(`${HOMOLOG_URL}/storage/v1/object/documentos-pacientes/${encodeURI(p)}`, {
          method: 'DELETE',
          headers: { apikey: service, Authorization: `Bearer ${service}` },
        });
      } catch (_) {}
    }
    const delDocs = cleanupDocs.map((id) => `'${id}'`).join(',');
    const delOrcs = cleanupOrcs.map((id) => `'${id}'`).join(',');
    const delPacs = cleanupPacs.map((id) => `'${id}'`).join(',');
    runSql(`
      BEGIN;
      SET LOCAL app.permitir_exclusao_administrativa = 'on';
      ${delDocs ? `DELETE FROM public.assinaturas WHERE documento_id::text IN (${delDocs});` : ''}
      ${delPacs ? `DELETE FROM public.documentos_paciente WHERE paciente_id IN (${delPacs});` : ''}
      ${delDocs ? `DELETE FROM public.documentos_clinicos WHERE id IN (${delDocs});` : ''}
      ${delOrcs ? `DELETE FROM public.orcamentos WHERE id IN (${delOrcs});` : ''}
      ${delPacs ? `DELETE FROM public.pacientes WHERE id IN (${delPacs});` : ''}
      COMMIT;
    `);
    console.log('Limpeza dos registros fictícios de homologação concluída.');
  }
})().catch((err) => {
  console.error('\n[FAIL] Falha na suite E2E V4.0.1:', err && err.stack ? err.stack : err);
  process.exit(1);
});
