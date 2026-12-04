/**
 * Suite de Testes Integrados — Hotfix Crítico V3:
 * Dados do Paciente no Contrato Público (13 cenários obrigatórios + LGPD + Imutabilidade + Paridade PDF)
 *
 * Alvo EXCLUSIVO: Ambiente de Homologação (fsroaymkuopapwlnknhl) com dados 100% fictícios.
 * NUNCA aponta para produção.
 */

const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const HOMOLOG_URL = process.env.HOMOLOG_URL || 'https://fsroaymkuopapwlnknhl.supabase.co';
const HOMOLOG_ANON = process.env.HOMOLOG_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZzcm9heW1rdW9wYXB3bG5rbmhsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDA0NzMsImV4cCI6MjEwNzA3NjQ3M30.QV06zSi8oKTBz2s4x6oyHCWf_i0o8Gdu-obiE7SBOWA';
const HOMOLOG_SERVICE = process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZzcm9heW1rdW9wYXB3bG5rbmhsIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MTUwMDQ3MywiZXhwIjoyMTA3MDc2NDczfQ.p74EmozEkxHV8-etstzxKeeOXpWKdP1ZSlpjwkuwc6I';

if (HOMOLOG_URL.includes('skonxcdojbkbfnfemayz')) {
  console.error('BLOQUEIO DE SEGURANÇA: Este teste NUNCA pode executar em produção!');
  process.exit(1);
}

const sbAdmin = createClient(HOMOLOG_URL, HOMOLOG_SERVICE);
const sbAnon = createClient(HOMOLOG_URL, HOMOLOG_ANON);

let passed = 0;
let failed = 0;
const results = [];

function assert(cond, msg) {
  if (cond) {
    passed++;
    results.push({ ok: true, msg });
    console.log(`  [PASS] ${msg}`);
  } else {
    failed++;
    results.push({ ok: false, msg });
    console.error(`  [FAIL] ${msg}`);
  }
}

async function callFn(fnName, payload) {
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
  try {
    data = await res.json();
  } catch (_) {}
  return { status: res.status, data };
}

function genToken(prefix) {
  return `${prefix}_${crypto.randomBytes(20).toString('hex')}`;
}

const FAKE_SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function main() {
  console.log('====================================================================');
  console.log('TESTES HOTFIX CRÍTICO V3 — DADOS DO PACIENTE NO CONTRATO PÚBLICO');
  console.log('Alvo: Homologação (fsroaymkuopapwlnknhl) — Dados 100% Fictícios');
  console.log('====================================================================');

  const { data: users } = await sbAdmin.auth.admin.listUsers({ perPage: 5 });
  const userId = users?.users?.[0]?.id || null;

  // Limpeza prévia apenas de registros de teste desta suíte (prefixo CTR-HV3T)
  await sbAdmin.from('documentos_clinicos').delete().like('identificador', 'CTR-HV3T%');
  await sbAdmin.from('orcamentos').delete().like('contrato_id', 'CTR-HV3T%');
  await sbAdmin.from('orcamentos').delete().like('titulo', '%[HV3T]%');
  await sbAdmin.from('pacientes').delete().like('email', '%@hv3test.ficticio');

  // Paciente fictício 1 (adulto completo + dados clínicos sensíveis LGPD que NUNCA podem vazar)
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

  // Paciente fictício 2 (menor de idade com responsável legal)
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

  // =========================================================================
  // CENÁRIO 1: Contrato criado manualmente (action: save) com snapshot parcial -> hidratação no servidor
  // =========================================================================
  console.log('\n[1] Contrato criado manualmente (action: save -> action: get)');
  const ctr1 = 'CTR-HV3T0001';
  const tok1 = genToken('tok1');
  const save1 = await callFn('contrato-publico', {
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
      // Simula criação manual com apenas nome (sem CPF/RG/endereço/telefone/email)
      paciente: { id: pac1Id, nome: pac1Orig.nome },
      clinica: {
        nome: 'Duracenski Odontologia',
        cnpj: '69.890.045/0001-85',
        cro: 'CRO-AL 06267',
        endereco: 'JTR - Edifício Espanha, Sala 405, Jatiúca, Maceió - AL',
        telefone: '(82) 99740-0221',
        email: 'contato@duracenskiodontologia.com.br',
        dentistaResponsavel: 'Dra. Rosângela Santos Pereira',
      },
      orcamento: {
        id: crypto.randomUUID(),
        titulo: 'Clareamento Dental [HV3T]',
        subtotal: 1200,
        desconto: 0,
        total: 1200,
        itens: [{ nome: 'Clareamento Dental', quantidade: 1, valorUnitario: 1200, valorTotal: 1200 }],
      },
      financeiro: {
        subtotal: 1200,
        desconto: 0,
        total: 1200,
        valorTotal: 1200,
        formaPagamento: 'PIX à vista: R$ 1.200,00',
        parcelas: [{ numero: 1, descricao: 'PIX à vista', vencimento: '20/12/2026', valor: 1200, metodo: 'PIX', status: 'A vencer' }],
      },
    },
  });
  assert(save1.status === 200 && save1.data?.ok === true, 'C1.1 Save manual retornou 200 ok');

  const get1 = await callFn('contrato-publico', { action: 'get', id: ctr1, token: tok1 });
  assert(get1.status === 200 && get1.data?.ok === true, 'C1.2 Get público retornou 200 ok');
  const p1Snap = get1.data?.snapshot?.paciente || {};
  assert(p1Snap.nome === pac1Orig.nome, 'C1.3 Nome completo presente no link público');
  assert(p1Snap.cpf === '529.982.247-25', `C1.4 CPF formatado presente (obtido: ${p1Snap.cpf})`);
  assert(p1Snap.rg === '7788990 SSP/AL', `C1.5 RG presente (obtido: ${p1Snap.rg})`);
  assert(p1Snap.endereco && p1Snap.endereco.includes('Mário de Gusmão'), `C1.6 Endereço completo presente (obtido: ${p1Snap.endereco})`);
  assert(p1Snap.telefone === '(82) 99111-2233', `C1.7 Telefone formatado presente (obtido: ${p1Snap.telefone})`);
  assert(p1Snap.email === pac1Orig.email, `C1.8 E-mail presente (obtido: ${p1Snap.email})`);
  assert(p1Snap.dataNascimento === '22/09/1988', `C1.9 Data de nascimento BR presente (obtido: ${p1Snap.dataNascimento})`);
  assert(p1Snap.profissao === 'Arquiteta' && p1Snap.estadoCivil === 'Casada', 'C1.10 Profissão e estado civil presentes');

  // =========================================================================
  // CENÁRIO 2 & 6: Contrato V3 gerado automaticamente pela aprovação pública do orçamento
  // =========================================================================
  console.log('\n[2 & 6] Contrato V3 gerado automaticamente via orcamento-publico (action: approve)');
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
  const { error: o2Err } = await sbAdmin.from('orcamentos').insert({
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
  if (o2Err) throw o2Err;

  const appr2 = await callFn('orcamento-publico', {
    action: 'approve',
    id: orc2Id,
    identificador: orc2Id,
    token: orc2Tok,
    versaoAprovada: 1,
    condicaoEscolhida: { id: propV3.id, titulo: propV3.titulo, valorTotal: 5500, propostaV3: propV3 },
  });
  assert(appr2.status === 200 && appr2.data?.ok === true && Boolean(appr2.data?.contratoId), `C2.1 Aprovação automática gerou contrato (${appr2.data?.contratoId})`);
  const ctrAutoId = appr2.data?.contratoId;
  const ctrAutoTok = appr2.data?.contratoToken;

  const getAuto = await callFn('contrato-publico', { action: 'get', id: ctrAutoId, token: ctrAutoTok });
  assert(getAuto.status === 200 && getAuto.data?.ok === true, 'C2.2 Link público do contrato auto-gerado abriu com 200 ok');
  const pAuto = getAuto.data?.snapshot?.paciente || {};
  assert(pAuto.nome === pac1Orig.nome && pAuto.cpf === '529.982.247-25' && pAuto.rg === '7788990 SSP/AL', 'C2.3 Contrato auto-gerado tem nome, CPF formatado e RG');
  assert(pAuto.endereco?.includes('Mário de Gusmão') && pAuto.telefone === '(82) 99111-2233' && pAuto.dataNascimento === '22/09/1988', 'C2.4 Contrato auto-gerado tem endereço, telefone e data nascimento');
  const autoJsonStr = JSON.stringify(getAuto.data);
  assert(!autoJsonStr.includes('SEGREDO_OP_INTERNO') && !autoJsonStr.includes('PagBank_INTERNO') && !autoJsonStr.includes('taxaCartaoPercentual'), 'C6.1 Contrato V3 sanitizou chaves financeiras internas');
  assert(getAuto.data?.snapshot?.financeiro?.parcelas?.length === 3 && getAuto.data?.snapshot?.financeiro?.total === 5500, 'C3.1 Contrato com múltiplas formas de pagamento preservou as 3 composições (R$ 5.500,00)');

  // =========================================================================
  // CENÁRIO 3 (Multi-Versão / Multi-Token — REPRODUÇÃO EXATA DO BUG DA PRODUÇÃO!)
  // =========================================================================
  console.log('\n[3] Contrato versionado multi-token (v1.0 + v2.0 — reprodução exata da produção)');
  const getRepro = await callFn('contrato-publico', {
    action: 'get',
    id: 'CTR-HV300001',
    token: 'hv3newtoken22222222222222222222222222222222222222',
  });
  assert(getRepro.status === 200 && getRepro.data?.ok === true, `C3.2 Contrato multi-versão CTR-HV300001 retornou 200 (antes retornava 404!)`);
  assert(getRepro.data?.snapshot?.paciente?.cpf === '529.982.247-25' && getRepro.data?.snapshot?.paciente?.rg === '9876543 SSP/AL' && getRepro.data?.snapshot?.paciente?.endereco?.includes('Fernandes Lima'), 'C3.3 Contrato multi-versão retornou CPF, RG e endereço completo');

  // =========================================================================
  // CENÁRIO 4: Contrato com Responsável Legal
  // =========================================================================
  console.log('\n[4] Contrato com Responsável Legal');
  const ctr4 = 'CTR-HV3T0004';
  const tok4 = genToken('tok4');
  const save4 = await callFn('contrato-publico', {
    action: 'save',
    identificador: ctr4,
    token: tok4,
    pacienteId: pac2Id,
    pacienteNome: 'Lucas Fictício Menor V3',
    snapshot: {
      contratoId: ctr4,
      token: tok4,
      pacienteId: pac2Id,
      pacienteNome: 'Lucas Fictício Menor V3',
      versao: '1.0',
      status: 'pendente',
      emitidoEm: new Date().toISOString(),
      paciente: {
        id: pac2Id,
        nome: 'Lucas Fictício Menor V3',
        responsavelLegal: {
          nome: 'Roberto Fictício Pai V3',
          cpf: '98765432100',
          rg: '1122334 SSP/AL',
          vinculo: 'Pai',
        },
      },
      clinica: { nome: 'Duracenski Odontologia', cnpj: '69.890.045/0001-85', cro: 'CRO-AL 06267', endereco: 'Jatiúca, Maceió - AL', telefone: '(82) 99740-0221', email: 'contato@duracenskiodontologia.com.br', dentistaResponsavel: 'Dra. Rosângela Santos Pereira' },
      orcamento: { id: crypto.randomUUID(), titulo: 'Ortodontia [HV3T]', subtotal: 3000, desconto: 0, total: 3000, itens: [{ nome: 'Aparelho Ortodôntico', quantidade: 1, valorUnitario: 3000, valorTotal: 3000 }] },
      financeiro: { subtotal: 3000, desconto: 0, total: 3000, valorTotal: 3000, formaPagamento: 'PIX à vista: R$ 3.000,00', parcelas: [{ numero: 1, descricao: 'PIX à vista', vencimento: '20/12/2026', valor: 3000, metodo: 'PIX', status: 'A vencer' }] },
    },
  });
  assert(save4.status === 200 && save4.data?.ok === true, 'C4.1 Save com responsável legal retornou 200 ok');
  const get4 = await callFn('contrato-publico', { action: 'get', id: ctr4, token: tok4 });
  const resp4 = get4.data?.snapshot?.paciente?.responsavelLegal;
  assert(resp4?.nome === 'Roberto Fictício Pai V3' && resp4?.cpf === '987.654.321-00' && resp4?.rg === '1122334 SSP/AL' && resp4?.vinculo === 'Pai', `C4.2 Responsável legal completo no link público (${JSON.stringify(resp4)})`);
  assert(get4.data?.snapshot?.paciente?.cpf === '111.444.777-35' && get4.data?.snapshot?.paciente?.endereco?.includes('Álvaro Otacílio'), 'C4.3 Dados do menor hidratados corretamente junto ao responsável legal');

  // =========================================================================
  // CENÁRIO 5: Contrato Legado V1/V2 (paciente_id NULL e itens.paciente sem CPF/endereço/RG, resolvido via orcamentoId)
  // =========================================================================
  console.log('\n[5] Contrato legado V1/V2 (paciente_id NULL + snapshot antigo sem endereço/CPF/RG)');
  const ctr5 = 'CTR-HV3T0005';
  const tok5 = genToken('tok5');
  await sbAdmin.from('documentos_clinicos').insert({
    id: crypto.randomUUID(),
    user_id: userId,
    paciente_id: null, // Simula os 10 contratos legados em produção sem paciente_id!
    paciente_nome: pac1Orig.nome,
    identificador: ctr5,
    tipo: 'contrato',
    titulo: `Contrato Legado V1 (${ctr5})`,
    conteudo: '',
    itens: {
      contratoId: ctr5,
      token: tok5,
      orcamentoId: orc2Id, // Vínculo via orçamento
      versao: '1.0',
      status: 'pendente',
      emitidoEm: '2026-08-10T10:00:00.000Z',
      paciente: { nome: pac1Orig.nome, cpf: 'Não informado', endereco: 'Não informado', telefone: 'Não informado' },
      clinica: { nome: 'Duracenski Odontologia', cnpj: '69.890.045/0001-85', cro: 'CRO-AL 06267', endereco: 'Jatiúca, Maceió - AL', telefone: '(82) 99740-0221', email: 'contato@duracenskiodontologia.com.br', dentistaResponsavel: 'Dra. Rosângela Santos Pereira' },
      orcamento: { id: orc2Id, titulo: 'Legado V1', subtotal: 2000, desconto: 0, total: 2000, itens: [{ nome: 'Restauração', quantidade: 2, valorUnitario: 1000, valorTotal: 2000 }] },
      financeiro: { subtotal: 2000, desconto: 0, total: 2000, formaPagamento: 'PIX R$ 2.000,00', parcelas: [{ numero: 1, descricao: 'PIX', vencimento: '15/08/2026', valor: 2000, metodo: 'PIX', status: 'Pendente' }] },
    },
  });
  const get5 = await callFn('contrato-publico', { action: 'get', id: ctr5, token: tok5 });
  assert(get5.status === 200 && get5.data?.ok === true, 'C5.1 Contrato legado V1/V2 abriu com 200 ok');
  assert(get5.data?.snapshot?.paciente?.cpf === '529.982.247-25' && get5.data?.snapshot?.paciente?.endereco?.includes('Mário de Gusmão') && get5.data?.snapshot?.paciente?.rg === '7788990 SSP/AL', 'C5.2 Contrato legado V1/V2 hidratado via orçamento -> pacientes (sem paciente_id na linha)');

  // =========================================================================
  // CENÁRIO 7: Segurança LGPD & Acesso Anônimo (pacientes bloqueada + zero dados clínicos no retorno)
  // =========================================================================
  console.log('\n[7] Segurança LGPD & Acesso Anônimo sem login');
  const { data: anonPacRows, error: anonPacErr } = await sbAnon.from('pacientes').select('id, nome, cpf').eq('id', pac1Id);
  assert((!anonPacRows || anonPacRows.length === 0), `C7.1 Tabela pacientes bloqueada para anon (rows=${anonPacRows?.length ?? 0}, err=${anonPacErr?.code || 'rls_0_rows'})`);
  const get1Str = JSON.stringify(get1.data);
  assert(
    !get1Str.includes('LGPD_SEGREDO_ALERGIA_LATEX') &&
    !get1Str.includes('LGPD_SEGREDO_HISTORICO_MEDICO') &&
    !get1Str.includes('LGPD_SEGREDO_MEDICAMENTO_XYZ') &&
    !get1Str.includes('LGPD_SEGREDO_OBS_CLINICA'),
    'C7.2 Resposta pública do contrato NÃO vaza alergias, histórico médico, medicamentos nem observações clínicas (LGPD)'
  );

  // =========================================================================
  // CENÁRIO 9, 10, 11 & 12: Pré-assinatura Dra. + Assinatura do Paciente + PDF + Reabertura + IMUTABILIDADE!
  // =========================================================================
  console.log('\n[9, 10, 11, 12] Formalização bilateral, PDF no Storage, reabertura e IMUTABILIDADE pós-assinatura');
  // 1. Profissional pré-assina o contrato (fluxo oficial da clínica)
  const signProf4 = await callFn('contrato-publico', {
    action: 'sign_professional',
    id: ctr4,
    token: tok4,
    signature: FAKE_SIG,
    signerName: 'Dra. Rosângela Santos Pereira',
    cro: 'CRO-AL 06267',
  });
  assert(signProf4.status === 200 && signProf4.data?.ok === true, `C9.0 Pré-assinatura da profissional registrada (status=${signProf4.status})`);

  // 2. Paciente assina via link público -> formaliza bilateralmente e arquiva PDF no servidor
  const sign4 = await callFn('contrato-publico', {
    action: 'sign',
    id: ctr4,
    token: tok4,
    signature: FAKE_SIG,
    signerName: 'Lucas Fictício Menor V3',
    signerInfo: { cpf: '111.444.777-35', rg: '4455661 SSP/AL', email: 'lucas.resp@hv3test.ficticio' },
  });
  assert(sign4.status === 200 && sign4.data?.ok === true && sign4.data?.isFormalizadoTotal === true, `C9.1 Assinatura do paciente e formalização bilateral concluídas (pdfGeradoNoServidor=${sign4.data?.pdfGeradoNoServidor})`);

  // Bloqueio de reassinatura
  const resign4 = await callFn('contrato-publico', {
    action: 'sign',
    id: ctr4,
    token: tok4,
    signature: FAKE_SIG,
    signerName: 'Lucas Fictício Menor V3',
  });
  assert(resign4.data?.ok === false && resign4.data?.jaAssinado === true, 'C9.2 Reassinatura bloqueada corretamente (jaAssinado: true)');

  // Cenário 10: PDF gerado no servidor + download via signedUrl + verificação de conteúdo PDF!
  const pdfInfo = await callFn('contrato-publico', { action: 'get_pdf_signed_url', id: ctr4, token: tok4 });
  assert(pdfInfo.status === 200 && pdfInfo.data?.ok === true && Boolean(pdfInfo.data?.signedUrl), `C10.1 get_pdf_signed_url retornou URL assinada do PDF`);
  if (pdfInfo.data?.signedUrl) {
    const pdfResp = await fetch(pdfInfo.data.signedUrl);
    const pdfBuf = Buffer.from(await pdfResp.arrayBuffer());
    const pdfHeader = pdfBuf.slice(0, 5).toString('latin1');
    const pdfRawText = pdfBuf.toString('latin1');
    assert(pdfResp.status === 200 && pdfHeader === '%PDF-' && pdfBuf.length > 1000, `C10.2 PDF baixado com sucesso (${pdfBuf.length} bytes, header=${pdfHeader})`);
    const temDadosNoPdf =
      pdfRawText.includes('111.444.777-35') &&
      pdfRawText.includes('4455661 SSP/AL') &&
      pdfRawText.includes('987.654.321-00');
    assert(temDadosNoPdf, 'C10.3 PDF oficial gerado no servidor contém CPF/RG do paciente e CPF do responsável legal');
  }

  // Cenário 11: Reabertura do contrato após assinatura
  const reopen4 = await callFn('contrato-publico', { action: 'get', id: ctr4, token: tok4 });
  assert(reopen4.status === 200 && reopen4.data?.jaAssinadoPaciente === true && reopen4.data?.snapshot?.paciente?.cpf === '111.444.777-35', 'C11.1 Reabertura pós-assinatura retorna status assinado e dados completos do paciente');

  // Cenário 12: IMUTABILIDADE — edita cadastro em `pacientes` APÓS a assinatura!
  await sbAdmin.from('pacientes').update({
    nome: 'NOME ALTERADO POS ASSINATURA',
    cpf: '000.000.000-00',
    rg: '9999999 ALTERADO',
    endereco: 'ENDERECO ALTERADO POS ASSINATURA, 9999',
    telefone: '(82) 90000-0000',
  }).eq('id', pac2Id);

  const afterEdit4 = await callFn('contrato-publico', { action: 'get', id: ctr4, token: tok4 });
  const pFrozen = afterEdit4.data?.snapshot?.paciente || {};
  assert(
    pFrozen.nome === 'Lucas Fictício Menor V3' &&
    pFrozen.cpf === '111.444.777-35' &&
    pFrozen.rg === '4455661 SSP/AL' &&
    pFrozen.endereco?.includes('Álvaro Otacílio') &&
    !pFrozen.endereco?.includes('ALTERADO'),
    `C12.1 IMUTABILIDADE GARANTIDA: edição posterior em pacientes NÃO alterou o contrato assinado!`
  );

  // Tentativa de sobrescrever contrato assinado via save e update_snapshot -> 409!
  const trySaveSigned = await callFn('contrato-publico', { action: 'save', identificador: ctr4, token: tok4, snapshot: { contratoId: ctr4, token: tok4, paciente: { nome: 'HACK' } } });
  const tryUpdSigned = await callFn('contrato-publico', { action: 'update_snapshot', id: ctr4, token: tok4, snapshot: { paciente: { nome: 'HACK' } } });
  assert(trySaveSigned.status === 409 && tryUpdSigned.status === 409, `C12.2 Bloqueio de escrita em contrato assinado (save=${trySaveSigned.status}, update_snapshot=${tryUpdSigned.status})`);

  // =========================================================================
  // CENÁRIO 13: Segurança — Token inválido, token de outro contrato, sem token (403)
  // =========================================================================
  console.log('\n[13] Segurança: token inválido, token de outro contrato e ausência de token');
  const badTok = await callFn('contrato-publico', { action: 'get', id: ctr1, token: 'token_invalido_1234567890abcdef' });
  const crossTok = await callFn('contrato-publico', { action: 'get', id: ctr1, token: tok4 }); // token do ctr4 usado no ctr1!
  const noTok = await callFn('contrato-publico', { action: 'get', id: ctr1, token: '' });
  const badPdf = await callFn('contrato-publico', { action: 'get_pdf_signed_url', id: ctr4, token: tok1 });
  assert(badTok.status === 403, `C13.1 Token inválido rejeitado com 403 (obtido: ${badTok.status})`);
  assert(crossTok.status === 403, `C13.2 Token de outro contrato rejeitado com 403 (obtido: ${crossTok.status})`);
  assert(noTok.status === 403, `C13.3 Ausência de token rejeitada com 403 (obtido: ${noTok.status})`);
  assert(badPdf.status === 403, `C13.4 PDF com token de outro contrato rejeitado com 403 (obtido: ${badPdf.status})`);

  // =========================================================================
  // CENÁRIO BÔNUS: Orçamento aprovado sem registro em documentos_clinicos (recuperação server-side)
  // =========================================================================
  console.log('\n[Bônus] Orçamento aprovado sem documentos_clinicos -> recuperação server-side hidratada');
  const orcMissingDocId = crypto.randomUUID();
  const ctrMissingId = 'CTR-HV3T0099';
  const tokMissing = genToken('tok99');
  await sbAdmin.from('orcamentos').insert({
    id: orcMissingDocId,
    user_id: userId,
    paciente_id: pac1Id,
    paciente_nome: pac1Orig.nome,
    titulo: 'Orçamento Sem Doc Contrato [HV3T]',
    itens: [{ nome: 'Profilaxia', quantidade: 1, valorUnitario: 350, valorTotal: 350 }],
    desconto: 0,
    total: 350,
    status: 'aprovado',
    contrato_id: ctrMissingId,
    contrato_token: tokMissing,
    token_assinatura: tokMissing,
    condicao_escolhida: { id: 'c1', titulo: 'PIX à vista', tipo: 'a_vista', valorTotal: 350, descricao: 'PIX à vista: R$ 350,00' },
  });
  const getMissing = await callFn('contrato-publico', { action: 'get', id: ctrMissingId, token: tokMissing });
  const getMissingBad = await callFn('contrato-publico', { action: 'get', id: ctrMissingId, token: 'token_errado_9999999999999999' });
  assert(getMissing.status === 200 && getMissing.data?.snapshot?.paciente?.cpf === '529.982.247-25' && getMissing.data?.snapshot?.paciente?.endereco?.includes('Mário de Gusmão'), 'CB.1 Orçamento sem documentos_clinicos recuperado no servidor com dados completos do paciente');
  assert(getMissingBad.status === 403, `CB.2 Orçamento sem documentos_clinicos rejeita token inválido com 403 (obtido: ${getMissingBad.status})`);

  console.log('\n====================================================================');
  console.log(`RESUMO FINAL: ${passed} PASSARAM | ${failed} FALHARAM`);
  console.log('====================================================================');
  console.log(`LINKS_HOMOLOG_TESTE:`);
  console.log(`  Multi-versao (antes quebrado): /contrato/CTR-HV300001?token=hv3newtoken22222222222222222222222222222222222222`);
  console.log(`  Auto-gerado V3:                /contrato/${ctrAutoId}?token=${ctrAutoTok}`);
  console.log(`  Responsavel Legal (Assinado):  /contrato/${ctr4}?token=${tok4}`);

  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error('ERRO FATAL NA SUITE:', e);
  process.exit(1);
});
