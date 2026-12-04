/**
 * Suite Completa de Testes — Hotfix Crítico V3 (Endurecimento Final de Segurança):
 * - Item 1: Zero vinculação de paciente por nome + validação de mesma clínica (`user_id`)
 * - Item 2: Auditoria server-side de `update_snapshot` e `save` (bloqueio 401/403 contra anônimos)
 * - Item 3: Contratos retificados (token revogado bloqueado 403, versão/hash travados no sign 409, PDF com SHA-256)
 * - 13 Cenários Obrigatórios + LGPD + Imutabilidade + Paridade PDF
 *
 * Alvo EXCLUSIVO: Ambiente de Homologação (fsroaymkuopapwlnknhl) com dados 100% fictícios.
 * NUNCA aponta para produção.
 */

const crypto = require('crypto');
const zlib = require('zlib');
const { createClient } = require('@supabase/supabase-js');

const HOMOLOG_URL = process.env.HOMOLOG_URL || 'https://fsroaymkuopapwlnknhl.supabase.co';
const HOMOLOG_ANON = process.env.HOMOLOG_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZzcm9heW1rdW9wYXB3bG5rbmhsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDA0NzMsImV4cCI6MjEwNzA3NjQ3M30.QV06zSi8oKTBz2s4x6oyHCWf_i0o8Gdu-obiE7SBOWA';
const HOMOLOG_SERVICE = process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZzcm9heW1rdW9wYXB3bG5rbmhsIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MTUwMDQ3MywiZXhwIjoyMTA3MDc2NDczfQ.p74EmozEkxHV8-etstzxKeeOXpWKdP1ZSlpjwkuwc6I';

if (HOMOLOG_URL.includes('skonxcdojbkbfnfemayz')) {
  console.error('BLOQUEIO DE SEGURANÇA: Este teste NUNCA pode executar em produção!');
  process.exit(1);
}

const sbAdmin = createClient(HOMOLOG_URL, HOMOLOG_SERVICE);
const sbAuthHelper = createClient(HOMOLOG_URL, HOMOLOG_ANON);
const sbAnon = createClient(HOMOLOG_URL, HOMOLOG_ANON, { auth: { persistSession: false, autoRefreshToken: false } });

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${msg}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${msg}`);
  }
}

async function callFnAnon(fnName, payload) {
  const res = await fetch(`${HOMOLOG_URL}/functions/v1/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: HOMOLOG_ANON,
      Authorization: `Bearer ${HOMOLOG_ANON}`,
    },
    body: JSON.stringify(payload),
  });
  let data = null;
  try { data = await res.json(); } catch (_) {}
  return { status: res.status, data };
}

async function callFnAdmin(fnName, payload, bearerToken) {
  const res = await fetch(`${HOMOLOG_URL}/functions/v1/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: HOMOLOG_ANON,
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify(payload),
  });
  let data = null;
  try { data = await res.json(); } catch (_) {}
  return { status: res.status, data };
}

function genToken(prefix) {
  return `${prefix}_${crypto.randomBytes(20).toString('hex')}`;
}

const PLACEHOLDER_1X1_SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// Gera um PNG RGBA real (320x90) com traço cursivo azul-escuro de assinatura fictícia
function gerarAssinaturaPngReal(seed = 1) {
  const width = 320, height = 90;
  const raw = Buffer.alloc((width * 4 + 1) * height, 0);
  const putPixel = (x, y, r, g, b, a) => {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const idx = iy * (width * 4 + 1) + 1 + ix * 4;
    raw[idx] = r; raw[idx + 1] = g; raw[idx + 2] = b; raw[idx + 3] = a;
  };
  const drawBrush = (cx, cy, rad = 2) => {
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy <= rad * rad) putPixel(cx + dx, cy + dy, 15, 23, 62, 255);
      }
    }
  };
  // Traços cursivos fluidos simulando rubrica manuscrita real
  for (let t = 0; t <= 500; t++) {
    const u = t / 500;
    const x = 22 + u * 276;
    const y = 48 - Math.sin(u * Math.PI * (5.5 + seed * 0.4)) * 22 * Math.sin(u * Math.PI) + Math.cos(u * Math.PI * 11) * 6;
    drawBrush(x, y, 2);
  }
  // Sublinhado fluido
  for (let t = 0; t <= 220; t++) {
    const u = t / 220;
    drawBrush(45 + u * 230, 74 - Math.sin(u * Math.PI) * 5, 1);
  }

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const REAL_SIG_PAC = gerarAssinaturaPngReal(1);
const REAL_SIG_DENT_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 100" width="380" height="100">' +
      '<path d="M24 68 C42 18, 74 16, 76 58 C78 82, 104 26, 132 46 C152 60, 168 30, 198 48 C222 62, 246 22, 286 44 C312 58, 336 38, 356 42" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M36 78 Q190 66 344 74" fill="none" stroke="#1e3a8a" stroke-width="1.8" stroke-linecap="round"/>' +
      '<text x="190" y="93" text-anchor="middle" font-family="serif" font-style="italic" font-size="11" fill="#334155">Rubrica Profissional Homologação</text>' +
    '</svg>'
  );

async function main() {
  console.log('====================================================================');
  console.log('TESTES HOTFIX CRÍTICO V3 — VALIDAÇÃO FINAL DE SEGURANÇA (HOMOLOGAÇÃO)');
  console.log('Alvo: Homologação (fsroaymkuopapwlnknhl) — Dados 100% Fictícios');
  console.log('====================================================================');

  const { data: users } = await sbAdmin.auth.admin.listUsers({ perPage: 10 });
  const existingOtherUser = users?.users?.[0]?.id || null;

  // Cria usuário temporário autenticado EXCLUSIVO em homologação para testar JWT real de sessão (removido ao final)
  const tempEmail = `hv3test.admin.${Date.now()}@clinica-ficticia.test`;
  const tempPass = `Hv3#${crypto.randomBytes(12).toString('hex')}!`;
  const { data: createdUsr, error: usrErr } = await sbAdmin.auth.admin.createUser({
    email: tempEmail,
    password: tempPass,
    email_confirm: true,
  });
  if (usrErr || !createdUsr?.user?.id) throw usrErr || new Error('Falha ao criar usuário temporário em homologação');
  const userId = createdUsr.user.id;
  const outroUserId = (existingOtherUser && existingOtherUser !== userId) ? existingOtherUser : userId;
  const { data: signInData, error: signInErr } = await sbAuthHelper.auth.signInWithPassword({ email: tempEmail, password: tempPass });
  if (signInErr || !signInData?.session?.access_token) throw signInErr || new Error('Falha ao obter JWT temporário');
  const adminJwt = signInData.session.access_token;

  try {

  // Limpeza apenas dos registros desta suíte
  await sbAdmin.from('documentos_clinicos').delete().like('identificador', 'CTR-HV3T%');
  await sbAdmin.from('orcamentos').delete().like('contrato_id', 'CTR-HV3T%');
  await sbAdmin.from('orcamentos').delete().like('titulo', '%[HV3T]%');
  await sbAdmin.from('pacientes').delete().like('email', '%@hv3test.ficticio');

  // Paciente fictício 1 (adulto completo + campos sensíveis LGPD)
  const pac1Id = crypto.randomUUID();
  const pac1Orig = {
    id: pac1Id,
    user_id: userId,
    nome: 'Carolina Fictícia Teste V3',
    cpf: '52998224725',
    rg: '7788990 SSP/AL',
    telefone: '82991112233',
    email: 'carolina@hv3test.ficticio',
    endereco: 'Rua Engenheiro Mário de Gusmão, nº 450, Apto 801, Bairro Ponta Verde, Maceió - AL, CEP 57035-000',
    data_nascimento: '1988-09-22',
    profissao: 'Arquiteta',
    estado_civil: 'Casada',
    alergias: 'LGPD_SEGREDO_ALERGIA_LATEX',
    historico_medico: 'LGPD_SEGREDO_HISTORICO_MEDICO',
    medicamentos: 'LGPD_SEGREDO_MEDICAMENTO_XYZ',
    observacoes: 'LGPD_SEGREDO_OBS_CLINICA',
    status: 'Em Tratamento',
  };
  const { error: p1Err } = await sbAdmin.from('pacientes').insert(pac1Orig);
  if (p1Err) throw p1Err;

  // Paciente fictício 2 (menor com responsável legal)
  const pac2Id = crypto.randomUUID();
  const { error: p2Err } = await sbAdmin.from('pacientes').insert({
    id: pac2Id,
    user_id: userId,
    nome: 'Lucas Fictício Menor V3',
    cpf: '11144477735',
    rg: '4455661 SSP/AL',
    telefone: '82992223344',
    email: 'lucas.resp@hv3test.ficticio',
    endereco: 'Av. Álvaro Otacílio, nº 900, Bairro Jatiúca, Maceió - AL, CEP 57036-850',
    data_nascimento: '2012-03-10',
    profissao: 'Estudante',
    estado_civil: 'Solteiro',
    status: 'Em Tratamento',
  });
  if (p2Err) throw p2Err;

  // Paciente fictício 3 (com endereço vazio em `pacientes` para testar complementação controlada)
  const pac3Id = crypto.randomUUID();
  const { error: p3Err } = await sbAdmin.from('pacientes').insert({
    id: pac3Id,
    user_id: userId,
    nome: 'Fernanda Fictícia Sem Endereço V3',
    cpf: '52998224725',
    telefone: '82993334455',
    email: 'fernanda@hv3test.ficticio',
    endereco: null,
    status: 'Em Tratamento',
  });
  if (p3Err) throw p3Err;

  const clinicaPadrao = {
    nome: 'Duracenski Odontologia',
    cnpj: '69.890.045/0001-85',
    cro: 'CRO-AL 06267',
    endereco: 'JTR - Edifício Espanha, Sala 405, Jatiúca, Maceió - AL',
    telefone: '(82) 99740-0221',
    email: 'contato@duracenskiodontologia.com.br',
    dentistaResponsavel: 'Dra. Rosângela Santos Pereira',
  };

  // =========================================================================
  // CENÁRIO 1: Contrato criado manualmente (admin autenticado) + bloqueio de `save` anônimo
  // =========================================================================
  console.log('\n[1] Contrato manual (admin autenticado) e bloqueio de `save` anônimo');
  const ctr1 = 'CTR-HV3T0001';
  const tok1 = genToken('tok1');

  const saveAnonBlocked = await callFnAnon('contrato-publico', {
    action: 'save',
    identificador: ctr1,
    token: tok1,
    pacienteId: pac1Id,
    snapshot: { contratoId: ctr1, token: tok1, paciente: { nome: 'HACK ANON' } },
  });
  assert(saveAnonBlocked.status === 401, `C1.0 Save anônimo bloqueado com 401 (obtido: ${saveAnonBlocked.status})`);

  const save1 = await callFnAdmin('contrato-publico', {
    action: 'save',
    identificador: ctr1,
    token: tok1,
    pacienteId: pac1Id,
    pacienteNome: pac1Orig.nome,
    snapshot: {
      contratoId: ctr1,
      token: tok1,
      pacienteId: pac1Id,
      pacienteNome: pac1Orig.nome,
      versao: '1.0',
      status: 'pendente',
      emitidoEm: new Date().toISOString(),
      paciente: { id: pac1Id, nome: pac1Orig.nome },
      clinica: clinicaPadrao,
      orcamento: { id: crypto.randomUUID(), titulo: 'Clareamento Dental [HV3T]', subtotal: 1200, desconto: 0, total: 1200, itens: [{ nome: 'Clareamento Dental', quantidade: 1, valorUnitario: 1200, valorTotal: 1200 }] },
      financeiro: { subtotal: 1200, desconto: 0, total: 1200, valorTotal: 1200, formaPagamento: 'PIX à vista: R$ 1.200,00', parcelas: [{ numero: 1, descricao: 'PIX à vista', vencimento: '20/12/2026', valor: 1200, metodo: 'PIX', status: 'A vencer' }] },
    },
  }, adminJwt);
  assert(save1.status === 200 && save1.data?.ok === true, 'C1.1 Save autenticado retornou 200 ok');

  const get1 = await callFnAnon('contrato-publico', { action: 'get', id: ctr1, token: tok1 });
  const p1Snap = get1.data?.snapshot?.paciente || {};
  assert(
    get1.status === 200 &&
    p1Snap.nome === pac1Orig.nome &&
    p1Snap.cpf === '529.982.247-25' &&
    p1Snap.rg === '7788990 SSP/AL' &&
    p1Snap.endereco?.includes('Mário de Gusmão') &&
    p1Snap.telefone === '(82) 99111-2233' &&
    p1Snap.email === pac1Orig.email &&
    p1Snap.dataNascimento === '22/09/1988' &&
    p1Snap.profissao === 'Arquiteta' &&
    p1Snap.estadoCivil === 'Casada',
    'C1.2 Get público retornou 100% dos campos contratuais do paciente + versaoHash'
  );
  assert(Boolean(get1.data?.versaoHash && get1.data?.versaoContrato === '1.0'), 'C1.3 Get público retornou versaoContrato e versaoHash SHA-256');

  // =========================================================================
  // ITEM 1 (SEGURANÇA): ZERO vinculação por nome + validação de mesma clínica
  // =========================================================================
  console.log('\n[ITEM 1] Segurança na identificação do paciente (proibido vínculo por nome + mesma clínica)');
  const ctrNoUuid = 'CTR-HV3T0010';
  const tokNoUuid = genToken('toknouuid');
  await sbAdmin.from('documentos_clinicos').insert({
    id: crypto.randomUUID(),
    user_id: userId,
    paciente_id: null, // SEM paciente_id
    paciente_nome: pac1Orig.nome, // Mesmo nome exato de pac1Orig!
    identificador: ctrNoUuid,
    tipo: 'contrato',
    titulo: `Contrato Sem Vínculo Seguro (${ctrNoUuid})`,
    conteudo: '',
    itens: {
      contratoId: ctrNoUuid,
      token: tokNoUuid,
      // SEM orcamentoId
      versao: '1.0',
      status: 'pendente',
      emitidoEm: new Date().toISOString(),
      paciente: { nome: pac1Orig.nome }, // sem CPF, sem endereço
      clinica: clinicaPadrao,
      orcamento: { titulo: 'Sem vínculo', subtotal: 500, desconto: 0, total: 500, itens: [{ nome: 'Consulta', quantidade: 1, valorUnitario: 500, valorTotal: 500 }] },
      financeiro: { subtotal: 500, desconto: 0, total: 500, formaPagamento: 'PIX R$ 500,00', parcelas: [{ numero: 1, descricao: 'PIX', vencimento: '20/12/2026', valor: 500, metodo: 'PIX', status: 'A vencer' }] },
    },
  });
  const getNoUuid = await callFnAnon('contrato-publico', { action: 'get', id: ctrNoUuid, token: tokNoUuid });
  assert(
    getNoUuid.status === 200 &&
    !getNoUuid.data?.snapshot?.paciente?.cpf &&
    !getNoUuid.data?.snapshot?.paciente?.endereco &&
    getNoUuid.data?.revisaoAdministrativa === true,
    'S1.1 Contrato sem UUID/orçamento NÃO vinculou paciente pelo nome e marcou revisaoAdministrativa=true'
  );

  // Contrato com `user_id` de OUTRA clínica apontando para `pac1Id` (cross-clinic!)
  const ctrCrossClinic = 'CTR-HV3T0011';
  const tokCrossClinic = genToken('tokcross');
  await sbAdmin.from('documentos_clinicos').insert({
    id: crypto.randomUUID(),
    user_id: outroUserId, // OUTRA CLÍNICA/CONTA!
    paciente_id: pac1Id, // paciente pertence a `userId`!
    paciente_nome: pac1Orig.nome,
    identificador: ctrCrossClinic,
    tipo: 'contrato',
    titulo: `Contrato Cross-Clinic (${ctrCrossClinic})`,
    conteudo: '',
    itens: {
      contratoId: ctrCrossClinic,
      token: tokCrossClinic,
      versao: '1.0',
      status: 'pendente',
      emitidoEm: new Date().toISOString(),
      paciente: { id: pac1Id, nome: pac1Orig.nome },
      clinica: clinicaPadrao,
      orcamento: { titulo: 'Cross Clinic', subtotal: 500, desconto: 0, total: 500, itens: [] },
      financeiro: { subtotal: 500, desconto: 0, total: 500, formaPagamento: 'PIX', parcelas: [] },
    },
  });
  const getCrossClinic = await callFnAnon('contrato-publico', { action: 'get', id: ctrCrossClinic, token: tokCrossClinic });
  assert(
    getCrossClinic.status === 200 &&
    !getCrossClinic.data?.snapshot?.paciente?.cpf &&
    getCrossClinic.data?.revisaoAdministrativa === true,
    'S1.2 Contrato de clínica divergente (user_id diferente) RECUSOU hidratação cross-clínica e marcou revisaoAdministrativa=true'
  );

  // =========================================================================
  // ITEM 2 (SEGURANÇA): Auditoria server-side de `update_snapshot` (chamadas ANÔNIMAS maliciosas)
  // =========================================================================
  console.log('\n[ITEM 2] Auditoria server-side do endpoint update_snapshot contra alterações indevidas (anônimo)');
  const atkNome = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctr1, token: tok1, paciente: { nome: 'OUTRA PESSOA INVADIDA' } });
  const atkCpf = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctr1, token: tok1, paciente: { cpf: '111.444.777-35' } });
  const atkProc = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctr1, token: tok1, snapshot: { orcamento: { total: 1, itens: [{ nome: 'HACK', valorTotal: 1 }] } } });
  const atkFin = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctr1, token: tok1, snapshot: { financeiro: { total: 1, formaPagamento: 'GRATIS', parcelas: [] } } });
  const atkClaus = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctr1, token: tok1, snapshot: { clausulasPersonalizadas: [{ titulo: 'HACK', conteudo: '0 reais' }] } });
  const atkAss = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctr1, token: tok1, snapshot: { assinaturaDentista: { nome: 'FAKE' }, status: 'formalizado' } });
  const atkClinica = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctr1, token: tok1, snapshot: { clinica: { nome: 'CLINICA FAKE', cnpj: '00.000.000/0001-00' } } });
  const atkHtml = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctr1, token: tok1, conteudo: '<p>HACKED</p>' });

  assert(atkNome.status === 403, `S2.1 Anônimo bloqueado ao tentar alterar nome do paciente (status=${atkNome.status})`);
  assert(atkCpf.status === 403, `S2.2 Anônimo bloqueado ao tentar sobrescrever CPF já registrado / terceiro (status=${atkCpf.status})`);
  assert(atkProc.status === 403, `S2.3 Anônimo bloqueado ao tentar alterar procedimentos/orçamento (status=${atkProc.status})`);
  assert(atkFin.status === 403, `S2.4 Anônimo bloqueado ao tentar alterar valores/condições de pagamento (status=${atkFin.status})`);
  assert(atkClaus.status === 403, `S2.5 Anônimo bloqueado ao tentar alterar cláusulas (status=${atkClaus.status})`);
  assert(atkAss.status === 403, `S2.6 Anônimo bloqueado ao tentar alterar assinaturas/status (status=${atkAss.status})`);
  assert(atkClinica.status === 403, `S2.7 Anônimo bloqueado ao tentar alterar contratada/clínica (status=${atkClinica.status})`);
  assert(atkHtml.status === 403, `S2.8 Anônimo bloqueado ao tentar alterar HTML/conteúdo (status=${atkHtml.status})`);

  // Teste positivo controlado: anônimo preenche APENAS endereço vazio em contrato pendente, SEM alterar tabela `pacientes`!
  const ctr3 = 'CTR-HV3T0003';
  const tok3 = genToken('tok3');
  await callFnAdmin('contrato-publico', {
    action: 'save',
    identificador: ctr3,
    token: tok3,
    pacienteId: pac3Id,
    pacienteNome: 'Fernanda Fictícia Sem Endereço V3',
    snapshot: {
      contratoId: ctr3,
      token: tok3,
      pacienteId: pac3Id,
      pacienteNome: 'Fernanda Fictícia Sem Endereço V3',
      versao: '1.0',
      status: 'pendente',
      emitidoEm: new Date().toISOString(),
      paciente: { id: pac3Id, nome: 'Fernanda Fictícia Sem Endereço V3' },
      clinica: clinicaPadrao,
      orcamento: { id: crypto.randomUUID(), titulo: 'Limpeza [HV3T]', subtotal: 400, desconto: 0, total: 400, itens: [{ nome: 'Limpeza', quantidade: 1, valorUnitario: 400, valorTotal: 400 }] },
      financeiro: { subtotal: 400, desconto: 0, total: 400, formaPagamento: 'PIX R$ 400,00', parcelas: [{ numero: 1, descricao: 'PIX', vencimento: '20/12/2026', valor: 400, metodo: 'PIX', status: 'A vencer' }] },
    },
  }, adminJwt);
  const okCompEnd = await callFnAnon('contrato-publico', {
    action: 'update_snapshot',
    id: ctr3,
    token: tok3,
    paciente: { endereco: 'Rua das Flores Fictícias, nº 99, Maceió - AL' },
  });
  const { data: pac3After } = await sbAdmin.from('pacientes').select('endereco').eq('id', pac3Id).single();
  assert(okCompEnd.status === 200 && okCompEnd.data?.snapshot?.paciente?.endereco?.includes('Rua das Flores'), 'S2.9 Anônimo pode apenas complementar campo estritamente vazio (endereço) no contrato pendente');
  assert(pac3After?.endereco === null, 'S2.10 update_snapshot anônimo NÃO alterou a tabela mestre public.pacientes!');

  // =========================================================================
  // ITEM 3 (SEGURANÇA): Contratos retificados (token revogado = 403, versão/hash travados no sign = 409)
  // =========================================================================
  console.log('\n[ITEM 3] Contratos retificados: token vigente vs revogado (403) e trava de versão/hash no sign (409)');
  const ctrRetif = 'CTR-HV3T0020';
  const tokV1Rev = genToken('retifv1');
  const tokV2Atv = genToken('retifv2');
  const baseRetifSnap = {
    contratoId: ctrRetif,
    pacienteId: pac1Id,
    pacienteNome: pac1Orig.nome,
    status: 'pendente',
    emitidoEm: new Date().toISOString(),
    paciente: { id: pac1Id, nome: pac1Orig.nome },
    clinica: clinicaPadrao,
    orcamento: { id: crypto.randomUUID(), titulo: 'Retificação [HV3T]', subtotal: 4500, desconto: 0, total: 4500, itens: [{ nome: 'Lente Resina', quantidade: 9, valorUnitario: 500, valorTotal: 4500 }] },
    financeiro: { subtotal: 4500, desconto: 0, total: 4500, valorTotal: 4500, formaPagamento: 'PIX R$ 4.500,00', parcelas: [{ numero: 1, descricao: 'PIX', vencimento: '20/12/2026', valor: 4500, metodo: 'PIX', status: 'A vencer' }] },
  };
  await sbAdmin.from('documentos_clinicos').insert([
    {
      id: crypto.randomUUID(), user_id: userId, paciente_id: pac1Id, paciente_nome: pac1Orig.nome,
      identificador: ctrRetif, tipo: 'contrato', titulo: `Contrato Retificado v1 (${ctrRetif})`, conteudo: '<p>v1</p>',
      itens: { ...baseRetifSnap, versao: '1.0', token: tokV1Rev },
      criado_em: new Date(Date.now() - 60000).toISOString(),
    },
    {
      id: crypto.randomUUID(), user_id: userId, paciente_id: pac1Id, paciente_nome: pac1Orig.nome,
      identificador: ctrRetif, tipo: 'contrato', titulo: `Contrato Retificado v2 (${ctrRetif})`, conteudo: '<p>v2</p>',
      itens: { ...baseRetifSnap, versao: '2.0', token: tokV2Atv, tokensRevogados: [tokV1Rev] },
      criado_em: new Date().toISOString(),
    },
  ]);

  const getRev = await callFnAnon('contrato-publico', { action: 'get', id: ctrRetif, token: tokV1Rev });
  const signRev = await callFnAnon('contrato-publico', { action: 'sign', id: ctrRetif, token: tokV1Rev, signature: REAL_SIG_PAC, signerName: pac1Orig.nome });
  const updRev = await callFnAnon('contrato-publico', { action: 'update_snapshot', id: ctrRetif, token: tokV1Rev, paciente: { endereco: 'X' } });
  const getVig = await callFnAnon('contrato-publico', { action: 'get', id: ctrRetif, token: tokV2Atv });

  assert(getRev.status === 403, `S3.1 Token revogado de v1.0 bloqueado no GET com 403 (obtido: ${getRev.status})`);
  assert(signRev.status === 403, `S3.2 Token revogado de v1.0 bloqueado no SIGN com 403 (obtido: ${signRev.status})`);
  assert(updRev.status === 403, `S3.3 Token revogado de v1.0 bloqueado no UPDATE_SNAPSHOT com 403 (obtido: ${updRev.status})`);
  assert(getVig.status === 200 && String(getVig.data?.versaoContrato) === '2.0' && getVig.data?.snapshot?.paciente?.cpf === '529.982.247-25', 'S3.4 Token vigente de v2.0 abre a versão correta (2.0) com dados completos do paciente');

  // Trava de versão/hash no sign: tenta assinar passando versaoExibida='1.0' ou hash divergente -> 409!
  const signStaleVer = await callFnAnon('contrato-publico', {
    action: 'sign',
    id: ctrRetif,
    token: tokV2Atv,
    signature: REAL_SIG_PAC,
    signerName: pac1Orig.nome,
    versaoExibida: '1.0',
  });
  const signStaleHash = await callFnAnon('contrato-publico', {
    action: 'sign',
    id: ctrRetif,
    token: tokV2Atv,
    signature: REAL_SIG_PAC,
    signerName: pac1Orig.nome,
    versaoExibida: '2.0',
    versaoHashExibida: '0000000000000000000000000000000000000000000000000000000000000000',
  });
  assert(signStaleVer.status === 409 && signStaleVer.data?.code === 'OUTDATED_CONTRACT_VERSION', `S3.5 Sign com versão exibida desatualizada bloqueado com 409 (obtido: ${signStaleVer.status})`);
  assert(signStaleHash.status === 409 && signStaleHash.data?.code === 'OUTDATED_CONTRACT_VERSION', `S3.6 Sign com hash divergente bloqueado com 409 (obtido: ${signStaleHash.status})`);

  // =========================================================================
  // CENÁRIOS 2, 3, 5, 6, 7: Auto-gerado V3, Legado via orçamento, LGPD
  // =========================================================================
  console.log('\n[2, 5, 6, 7] Contrato V3 auto-gerado, Legado via orçamentoId e LGPD');
  const orc2Id = crypto.randomUUID();
  const orc2Tok = genToken('orctok2');
  const propV3 = {
    id: 'prop-hv3t-v3',
    titulo: 'PIX + Cartão 10x + Boleto',
    valorBaseCentavos: 550000,
    descontoCentavos: 0,
    acrescimoCentavos: 0,
    valorFinalCentavos: 550000,
    operadoraId: 'SEGREDO_OP_INTERNO',
    taxaEstimadaPercentual: 12.5,
    formas: [
      { id: 'f1', meio: 'pix', finalidade: 'entrada', valorCentavos: 100000, valor: 1000, quantidadeParcelas: 1, dataPrevista: '2026-12-20', situacao: 'a_vencer' },
      { id: 'f2', meio: 'cartao_credito', finalidade: 'saldo', valorCentavos: 400000, valor: 4000, quantidadeParcelas: 10, situacao: 'aguardando_transacao', operadoraNome: 'PagBank_INTERNO', taxaCartaoPercentual: 10.7 },
      { id: 'f3', meio: 'boleto_parcelado', finalidade: 'saldo', valorCentavos: 50000, valor: 500, quantidadeParcelas: 1, situacao: 'a_vencer', parcelas: [{ numero: 1, totalParcelas: 1, valorCentavos: 50000, dataVencimento: '2027-01-20', situacao: 'a_vencer' }] },
    ],
  };
  await sbAdmin.from('orcamentos').insert({
    id: orc2Id,
    user_id: userId,
    paciente_id: pac1Id,
    paciente_nome: pac1Orig.nome,
    titulo: 'Lentes em Resina V3 [HV3T]',
    itens: [{ nome: 'Lente em Resina Composta', quantidade: 11, valorUnitario: 500, valorTotal: 5500, denteOuRegiao: '15 ao 25' }],
    desconto: 0,
    total: 5500,
    status: 'enviado',
    token_assinatura: orc2Tok,
    formas_pagamento: JSON.stringify({
      condicoes: [{ id: propV3.id, titulo: propV3.titulo, valorTotal: 5500, descricao: propV3.titulo, propostaV3: propV3, selecionada: true }],
      negociacaoV3: { schemaVersion: 3, propostas: [propV3] },
    }),
    assinatura_paciente: { token: orc2Tok, status: 'enviado', versao: 1 },
  });
  const appr2 = await callFnAnon('orcamento-publico', {
    action: 'approve', id: orc2Id, identificador: orc2Id, token: orc2Tok, versaoAprovada: 1,
    condicaoEscolhida: { id: propV3.id, titulo: propV3.titulo, valorTotal: 5500, propostaV3: propV3 },
  });
  const getAuto = await callFnAnon('contrato-publico', { action: 'get', id: appr2.data?.contratoId, token: appr2.data?.contratoToken });
  const autoStr = JSON.stringify(getAuto.data);
  assert(appr2.status === 200 && getAuto.status === 200 && getAuto.data?.snapshot?.paciente?.cpf === '529.982.247-25' && getAuto.data?.snapshot?.paciente?.rg === '7788990 SSP/AL', 'C2.1 Contrato V3 auto-gerado com dados completos do paciente');
  assert(!autoStr.includes('SEGREDO_OP_INTERNO') && !autoStr.includes('LGPD_SEGREDO_ALERGIA_LATEX'), 'C6/7 Zero vazamento de taxas internas ou campos clínicos LGPD');

  // Legado com paciente_id=NULL mas vínculo seguro via orcamentoId da mesma clínica
  const ctr5 = 'CTR-HV3T0005';
  const tok5 = genToken('tok5');
  await sbAdmin.from('documentos_clinicos').insert({
    id: crypto.randomUUID(),
    user_id: userId,
    paciente_id: null,
    paciente_nome: pac1Orig.nome,
    identificador: ctr5,
    tipo: 'contrato',
    titulo: `Contrato Legado Com Orçamento (${ctr5})`,
    conteudo: '',
    itens: {
      contratoId: ctr5, token: tok5, orcamentoId: orc2Id, versao: '1.0', status: 'pendente',
      emitidoEm: '2026-08-10T10:00:00.000Z',
      paciente: { nome: pac1Orig.nome, cpf: 'Não informado', endereco: 'Não informado' },
      clinica: clinicaPadrao,
      orcamento: { id: orc2Id, titulo: 'Legado V1', subtotal: 2000, desconto: 0, total: 2000, itens: [] },
      financeiro: { subtotal: 2000, desconto: 0, total: 2000, formaPagamento: 'PIX R$ 2.000,00', parcelas: [] },
    },
  });
  const get5 = await callFnAnon('contrato-publico', { action: 'get', id: ctr5, token: tok5 });
  assert(get5.status === 200 && get5.data?.snapshot?.paciente?.cpf === '529.982.247-25' && get5.data?.revisaoAdministrativa === false, 'C5.1 Legado sem paciente_id hidratado com segurança via vínculo UUID do orçamento da mesma clínica');

  // RLS anon bloqueado em pacientes
  const { data: anonPacRows } = await sbAnon.from('pacientes').select('id, nome, cpf').eq('id', pac1Id);
  assert(!anonPacRows || anonPacRows.length === 0, 'C7.1 Tabela public.pacientes permanece bloqueada para anon (0 linhas)');

  // =========================================================================
  // CENÁRIOS 4, 9, 10, 11, 12, 13: Responsável Legal + Assinatura com versão/hash + PDF + Imutabilidade + 403
  // =========================================================================
  console.log('\n[4, 9, 10, 11, 12, 13] Responsável Legal, Assinatura vinculada à versão/hash, PDF, Imutabilidade e 403');
  const ctr4 = 'CTR-HV3T0004';
  const tok4 = genToken('tok4');
  await callFnAdmin('contrato-publico', {
    action: 'save', identificador: ctr4, token: tok4, pacienteId: pac2Id, pacienteNome: 'Lucas Fictício Menor V3',
    snapshot: {
      contratoId: ctr4, token: tok4, pacienteId: pac2Id, pacienteNome: 'Lucas Fictício Menor V3', versao: '1.0', status: 'pendente',
      emitidoEm: new Date().toISOString(),
      paciente: { id: pac2Id, nome: 'Lucas Fictício Menor V3', responsavelLegal: { nome: 'Roberto Fictício Pai V3', cpf: '98765432100', rg: '1122334 SSP/AL', vinculo: 'Pai' } },
      clinica: clinicaPadrao,
      orcamento: { id: crypto.randomUUID(), titulo: 'Ortodontia [HV3T]', subtotal: 3000, desconto: 0, total: 3000, itens: [{ nome: 'Aparelho Ortodôntico', quantidade: 1, valorUnitario: 3000, valorTotal: 3000 }] },
      financeiro: { subtotal: 3000, desconto: 0, total: 3000, valorTotal: 3000, formaPagamento: 'PIX à vista: R$ 3.000,00', parcelas: [{ numero: 1, descricao: 'PIX à vista', vencimento: '20/12/2026', valor: 3000, metodo: 'PIX', status: 'A vencer' }] },
    },
  }, adminJwt);
  const get4Pre = await callFnAnon('contrato-publico', { action: 'get', id: ctr4, token: tok4 });
  await callFnAdmin('contrato-publico', { action: 'sign_professional', id: ctr4, token: tok4, signature: REAL_SIG_DENT_SVG, signerName: 'Dra. Rosângela Santos Pereira', cro: 'CRO-AL 06267' }, adminJwt);

  // Valida rejeição de assinatura inválida (pixel 1x1 transparente e timestamp texto)
  const signFake1x1 = await callFnAnon('contrato-publico', {
    action: 'sign', id: ctr4, token: tok4, signature: PLACEHOLDER_1X1_SIG, signerName: 'Lucas Fictício Menor V3',
    versaoExibida: get4Pre.data?.versaoContrato, versaoHashExibida: get4Pre.data?.versaoHash,
  });
  const signTextTs = await callFnAnon('contrato-publico', {
    action: 'sign', id: ctr4, token: tok4, signature: '2026-11-02T03:20:16.099Z', signerName: 'Lucas Fictício Menor V3',
    versaoExibida: get4Pre.data?.versaoContrato, versaoHashExibida: get4Pre.data?.versaoHash,
  });
  assert(signFake1x1.status === 400 && signFake1x1.data?.code === 'INVALID_SIGNATURE_IMAGE', `C9.0a Assinatura 1x1 transparente rejeitada com 400 INVALID_SIGNATURE_IMAGE (obtido: ${signFake1x1.status})`);
  assert(signTextTs.status === 400 && signTextTs.data?.code === 'INVALID_SIGNATURE_IMAGE', `C9.0b Assinatura em texto/timestamp rejeitada com 400 INVALID_SIGNATURE_IMAGE (obtido: ${signTextTs.status})`);

  const sign4 = await callFnAnon('contrato-publico', {
    action: 'sign', id: ctr4, token: tok4, signature: REAL_SIG_PAC, signerName: 'Lucas Fictício Menor V3',
    signerInfo: { cpf: '111.444.777-35', rg: '4455661 SSP/AL', email: 'lucas.resp@hv3test.ficticio' },
    versaoExibida: get4Pre.data?.versaoContrato,
    versaoHashExibida: get4Pre.data?.versaoHash,
  });
  assert(sign4.status === 200 && sign4.data?.ok === true && sign4.data?.pdfGeradoNoServidor === true && sign4.data?.snapshot?.assinaturaPaciente?.versaoHash === get4Pre.data?.versaoHash, 'C9.1 Assinatura vinculada exatamente à versão e hash exibidos + PDF gerado no servidor');

  const pdfInfo = await callFnAnon('contrato-publico', { action: 'get_pdf_signed_url', id: ctr4, token: tok4 });
  const pdfResp = await fetch(pdfInfo.data.signedUrl);
  const pdfBuf = Buffer.from(await pdfResp.arrayBuffer());
  const pdfRawText = pdfBuf.toString('latin1');
  const hasEmbeddedRasterImg = pdfRawText.includes('/Subtype /Image') && pdfRawText.includes('/Width 320') && pdfRawText.includes('/Height 90');
  const hasSvgRubricaText = pdfRawText.includes('Rubrica Profissional');
  assert(pdfResp.status === 200 && pdfBuf.slice(0, 5).toString('latin1') === '%PDF-' && pdfRawText.includes('111.444.777-35') && pdfRawText.includes('987.654.321-00') && pdfRawText.includes(String(get4Pre.data.versaoHash).slice(0, 12)), 'C10.1 PDF final contém CPF paciente, CPF responsável legal e hash SHA-256 exato da versão assinada');
  assert(hasEmbeddedRasterImg && hasSvgRubricaText, `C10.2 PDF do servidor embute imagem PNG 320x90 real do paciente E vetor SVG da profissional (img=${hasEmbeddedRasterImg}, svg=${hasSvgRubricaText})`);

  // Imutabilidade pós-assinatura
  await sbAdmin.from('pacientes').update({ nome: 'ALTERADO POS', cpf: '000.000.000-00', endereco: 'ENDERECO ALTERADO' }).eq('id', pac2Id);
  const reopen4 = await callFnAnon('contrato-publico', { action: 'get', id: ctr4, token: tok4 });
  assert(reopen4.data?.snapshot?.paciente?.nome === 'Lucas Fictício Menor V3' && reopen4.data?.snapshot?.paciente?.cpf === '111.444.777-35' && reopen4.data?.snapshot?.paciente?.endereco?.includes('Álvaro Otacílio'), 'C12.1 Contrato assinado 100% imutável após alteração posterior em pacientes');

  const badTok = await callFnAnon('contrato-publico', { action: 'get', id: ctr1, token: 'token_invalido_1234567890abcdef' });
  const crossTok = await callFnAnon('contrato-publico', { action: 'get', id: ctr1, token: tok4 });
  assert(badTok.status === 403 && crossTok.status === 403, 'C13.1 Token inválido e token de outro contrato rejeitados com 403');

  console.log('\n====================================================================');
  console.log(`RESUMO FINAL: ${passed} PASSARAM | ${failed} FALHARAM`);
  console.log('====================================================================');
  } finally {
    // Limpa usuário temporário criado apenas para o teste em homologação
    try { await sbAdmin.auth.admin.deleteUser(userId); } catch (_) {}
  }
  if (failed > 0) process.exit(1);
}

main().catch((e) => { console.error('ERRO FATAL:', e); process.exit(1); });
