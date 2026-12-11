/**
 * Seed Permanente de Homologação — V4.5.0 Validação Manual (Seção 8)
 *
 * Cria (de forma idempotente) 8 pacientes fictícios PERMANENTES em Homologação
 * (Supabase fsroaymkuopapwlnknhl) cobrindo integralmente todos os cenários
 * solicitados para validação manual.
 *
 * NUNCA altera produção. NUNCA exclui esses 8 pacientes ao finalizar.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');

const PREVIEW = 'https://feature-v4-5-0-integracao-cl.sistema-clinica-rose.pages.dev';
const SUPABASE_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const HOMOLOG_USER_ID = 'c77ce012-59e4-4c70-af12-4e920f6b939b';
const ART =
  process.env.ARTIFACT_DIR ||
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';

function getServiceKey() {
  const out = execSync('npx supabase projects api-keys --remote=fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(out).find((k) => k.name === 'service_role')?.api_key;
}

const tok = () => crypto.randomBytes(20).toString('hex');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hojeIso = new Date().toISOString().slice(0, 10);
const addDays = (d) => {
  const dt = new Date();
  dt.setDate(dt.getDate() + d);
  return dt.toISOString().slice(0, 10);
};

(async () => {
  const sb = createClient(SUPABASE_URL, getServiceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Limpa apenas pacientes anteriores deste mesmo seed permanente [VALIDAÇÃO V4.5.0] para idempotência
  const { data: existentes } = await sb
    .from('pacientes')
    .select('id, nome')
    .eq('user_id', HOMOLOG_USER_ID)
    .like('nome', '%[Validação V4.5.0]%');

  if (existentes && existentes.length > 0) {
    console.log(`Substituindo ${existentes.length} paciente(s) anterior(es) do seed [Validação V4.5.0]...`);
    for (const p of existentes) {
      await sb.from('consultas').delete().eq('paciente_id', p.id);
      await sb.from('documentos_clinicos_central').delete().eq('paciente_id', p.id);
      await sb.from('tratamento_sessoes').delete().eq('paciente_id', p.id);
      await sb.from('tratamentos_procedimentos').delete().eq('paciente_id', p.id);
      await sb.from('transacoes').delete().eq('paciente_id', p.id);
      await sb.from('documentos_clinicos').delete().eq('paciente_id', p.id);
      await sb.from('orcamentos').delete().eq('paciente_id', p.id);
      await sb.from('pacientes').delete().eq('id', p.id);
    }
  }

  async function criarPaciente(nome, cpf, telefone, email, status = 'Em Tratamento') {
    const { data, error } = await sb
      .from('pacientes')
      .insert({
        user_id: HOMOLOG_USER_ID,
        nome,
        cpf,
        telefone,
        email,
        status,
        endereco: 'Av. Demonstração Homologação, 450 — Jatiúca, Maceió/AL',
      })
      .select('*')
      .single();
    if (error || !data) throw new Error(`Erro paciente ${nome}: ${error?.message}`);
    return data;
  }

  const cenarios = [];

  // =========================================================================
  // CENÁRIO 1 — Orçamento com múltiplas propostas
  // =========================================================================
  const p1 = await criarPaciente(
    '01. Beatriz Propostas [Validação V4.5.0]',
    '101.202.303-01',
    '(82) 99101-0001',
    'cenario01.v450@clinicarose.test',
    'Ativo'
  );
  const negV3 = {
    schemaVersion: 3,
    modoProcedimentos: 'cumulativo',
    valorProcedimentosCentavos: 642900,
    propostaPadraoId: 'prop-1',
    propostaAprovadaId: null,
    propostas: [
      {
        id: 'prop-1',
        titulo: 'Opção 1 — PIX à vista com 10% de desconto',
        valorBaseCentavos: 642900,
        descontoCentavos: 64290,
        acrescimoCentavos: 0,
        valorFinalCentavos: 578610,
        formas: [{ id: 'f1', meio: 'pix', label: 'PIX à vista', valorCentavos: 578610, quantidadeParcelas: 1, ehEntrada: false, statusPagamento: 'pendente' }],
      },
      {
        id: 'prop-2',
        titulo: 'Opção 2 — Entrada PIX + 4x PIX Parcelado',
        valorBaseCentavos: 642900,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: 642900,
        formas: [
          { id: 'f2a', meio: 'pix', label: 'PIX Entrada', valorCentavos: 200000, quantidadeParcelas: 1, ehEntrada: true, statusPagamento: 'pendente' },
          {
            id: 'f2b',
            meio: 'pix_parcelado',
            label: 'PIX Parcelado 4x',
            valorCentavos: 442900,
            quantidadeParcelas: 4,
            parcelas: [
              { numero: 1, valorCentavos: 110725, vencimento: addDays(30), status: 'pendente' },
              { numero: 2, valorCentavos: 110725, vencimento: addDays(60), status: 'pendente' },
              { numero: 3, valorCentavos: 110725, vencimento: addDays(90), status: 'pendente' },
              { numero: 4, valorCentavos: 110725, vencimento: addDays(120), status: 'pendente' },
            ],
          },
        ],
      },
      {
        id: 'prop-3',
        titulo: 'Opção 3 — Cartão de Crédito em 10x sem juros',
        valorBaseCentavos: 642900,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: 642900,
        formas: [{ id: 'f3', meio: 'cartao_credito', label: 'Cartão de Crédito 10x', valorCentavos: 642900, quantidadeParcelas: 10 }],
      },
    ],
  };
  const orc1Token = tok();
  const { data: orc1, error: orc1Err } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p1.id,
      paciente_nome: p1.nome,
      titulo: 'Lentes Superiores + Clareamento — 3 Opções Comerciais',
      status: 'enviado',
      total: 6429,
      valor_total: 6429,
      desconto: 0,
      formas_pagamento: JSON.stringify(negV3),
      token_assinatura: orc1Token,
      itens: [
        { nome: 'Lentes em Resina Superior', quantidade: 10, valor: 543.2 },
        { nome: 'Clareamento Dental Combinado', quantidade: 1, valor: 997 },
      ],
    })
    .select('*')
    .single();
  if (orc1Err || !orc1) throw new Error('Erro orc1: ' + orc1Err?.message);
  cenarios.push({
    cenario: '1. Orçamento com múltiplas propostas',
    paciente: p1.nome,
    pacienteId: p1.id,
    linkSistema: `${PREVIEW}/pacientes?id=${p1.id}&tab=orcamentos`,
    linkPublico: `${PREVIEW}/orcamento/${orc1.id}/${orc1Token}`,
  });

  // =========================================================================
  // CENÁRIO 2 — Contrato aguardando assinatura
  // =========================================================================
  const p2 = await criarPaciente(
    '02. Camila Contrato Pendente [Validação V4.5.0]',
    '102.202.303-02',
    '(82) 99102-0002',
    'cenario02.v450@clinicarose.test',
    'Em Tratamento'
  );
  const { data: orc2 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p2.id,
      paciente_nome: p2.nome,
      titulo: 'Plano Lentes em Resina — Aguardando Assinatura',
      status: 'aprovado',
      aprovado_em: new Date().toISOString(),
      total: 5000,
      valor_total: 5000,
      desconto: 0,
      itens: [{ nome: 'Lentes em Resina Superior (8 elementos)', quantidade: 8, valor: 625 }],
    })
    .select('*')
    .single();
  const ctr2Token = tok();
  const ctr2Ident = 'CTR-VAL-PEND-02';
  const { data: ctr2, error: ctr2Err } = await sb
    .from('documentos_clinicos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p2.id,
      paciente_nome: p2.nome,
      tipo: 'contrato',
      titulo: 'Contrato de Prestação de Serviços Odontológicos',
      identificador: ctr2Ident,
      itens: {
        orcamentoId: orc2.id,
        contratoId: ctr2Ident,
        tokenAssinatura: ctr2Token,
        status: 'pendente_assinatura',
        valorTotal: 5000,
        paciente: { nome: p2.nome, cpf: p2.cpf, telefone: p2.telefone, endereco: p2.endereco },
        contratada: { nomeClinica: 'Duracenski Odontologia', dentistaResponsavel: 'Dra. Rosângela Santos Pereira', cro: 'CRO-AL 2962' },
        procedimentos: [{ nome: 'Lentes em Resina Superior (8 elementos)', quantidade: 8, valor: 625 }],
        financeiro: { valorTotal: 5000, formaPagamento: 'PIX Entrada R$ 2.000,00 + 3x de R$ 1.000,00' },
      },
    })
    .select('*')
    .single();
  if (ctr2Err || !ctr2) throw new Error('Erro ctr2: ' + ctr2Err?.message);
  await sb.from('orcamentos').update({ contrato_id: ctr2.id, contrato_token: ctr2Token }).eq('id', orc2.id);
  cenarios.push({
    cenario: '2. Contrato aguardando assinatura',
    paciente: p2.nome,
    pacienteId: p2.id,
    linkSistema: `${PREVIEW}/pacientes?id=${p2.id}&tab=contratos`,
    linkPublico: `${PREVIEW}/contrato/${ctr2Ident}/${ctr2Token}`,
  });

  // =========================================================================
  // CENÁRIO 3 — Contrato assinado
  // =========================================================================
  const p3 = await criarPaciente(
    '03. Daniela Contrato Assinado [Validação V4.5.0]',
    '103.202.303-03',
    '(82) 99103-0003',
    'cenario03.v450@clinicarose.test',
    'Em Tratamento'
  );
  const { data: orc3 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p3.id,
      paciente_nome: p3.nome,
      titulo: 'Gengivoplastia + Clareamento — Contrato Formalizado',
      status: 'aprovado',
      aprovado_em: new Date().toISOString(),
      total: 3200,
      valor_total: 3200,
      desconto: 0,
      itens: [
        { nome: 'Gengivoplastia Estética', quantidade: 1, valor: 2200 },
        { nome: 'Clareamento Dental', quantidade: 1, valor: 1000 },
      ],
    })
    .select('*')
    .single();
  const ctr3Ident = 'CTR-VAL-ASSIN-03';
  const { data: ctr3 } = await sb
    .from('documentos_clinicos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p3.id,
      paciente_nome: p3.nome,
      tipo: 'contrato',
      titulo: 'Contrato Formalizado — Gengivoplastia + Clareamento',
      identificador: ctr3Ident,
      assinado_em: new Date().toISOString(),
      assinante_nome: p3.nome,
      itens: {
        orcamentoId: orc3.id,
        contratoId: ctr3Ident,
        status: 'assinado',
        valorTotal: 3200,
        hashIntegridade: sha(`${ctr3Ident}-${p3.id}-3200`),
        assinaturaPaciente: { nome: p3.nome, dataHora: new Date().toISOString() },
        assinaturaDentista: { nome: 'Dra. Rosângela Santos Pereira', dataHora: new Date().toISOString() },
      },
    })
    .select('*')
    .single();
  await sb.from('orcamentos').update({ contrato_id: ctr3.id }).eq('id', orc3.id);
  cenarios.push({
    cenario: '3. Contrato assinado (imutável)',
    paciente: p3.nome,
    pacienteId: p3.id,
    linkSistema: `${PREVIEW}/pacientes?id=${p3.id}&tab=contratos`,
  });

  // =========================================================================
  // CENÁRIO 4 — Tratamento quitado com sessões pendentes
  // =========================================================================
  const p4 = await criarPaciente(
    '04. Eduarda Quitado Pendente [Validação V4.5.0]',
    '104.202.303-04',
    '(82) 99104-0004',
    'cenario04.v450@clinicarose.test',
    'Em Tratamento'
  );
  const { data: orc4 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p4.id,
      paciente_nome: p4.nome,
      titulo: 'Lentes em Resina Superior — Quitado 100%',
      status: 'aprovado',
      aprovado_em: new Date().toISOString(),
      total: 6500,
      valor_total: 6500,
      desconto: 0,
      itens: [{ nome: 'Lentes em Resina Superior (10 elementos)', quantidade: 10, valor: 650 }],
    })
    .select('*')
    .single();
  const { data: ctr4 } = await sb
    .from('documentos_clinicos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p4.id,
      paciente_nome: p4.nome,
      tipo: 'contrato',
      titulo: 'Contrato Oficial — Lentes em Resina Superior',
      identificador: 'CTR-VAL-QUIT-04',
      assinado_em: new Date().toISOString(),
      assinante_nome: p4.nome,
      itens: {
        orcamentoId: orc4.id,
        contratoId: 'CTR-VAL-QUIT-04',
        status: 'assinado',
        valorTotal: 6500,
        assinaturaPaciente: { nome: p4.nome, dataHora: new Date().toISOString() },
        assinaturaDentista: { nome: 'Dra. Rosângela Santos Pereira', dataHora: new Date().toISOString() },
      },
    })
    .select('*')
    .single();
  await sb.from('orcamentos').update({ contrato_id: ctr4.id }).eq('id', orc4.id);
  await sb.from('transacoes').insert({
    user_id: HOMOLOG_USER_ID,
    paciente_id: p4.id,
    paciente_nome: p4.nome,
    orcamento_id: orc4.id,
    tipo: 'receita',
    categoria: 'Tratamento Odontológico',
    descricao: 'Quitação integral Lentes em Resina — PIX',
    valor: 6500,
    metodo_pagamento: 'pix',
    status: 'pago',
    data: hojeIso,
  });
  const { data: procs4 } = await sb.from('tratamentos_procedimentos').select('*').eq('paciente_id', p4.id);
  if (procs4?.[0]) {
    await sb
      .from('tratamentos_procedimentos')
      .update({ status: 'em_andamento', sessoes_estimadas: 3 })
      .eq('id', procs4[0].id);
    await sb.from('tratamento_sessoes').insert([
      {
        clinica_id: procs4[0].clinica_id || HOMOLOG_USER_ID,
        paciente_id: p4.id,
        tratamento_procedimento_id: procs4[0].id,
        numero_sessao: 1,
        nome_objetivo: 'Moldagem e planejamento estético',
        status: 'realizada',
        data_realizada: addDays(-5),
        profissional_id: HOMOLOG_USER_ID,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
      },
      {
        clinica_id: procs4[0].clinica_id || HOMOLOG_USER_ID,
        paciente_id: p4.id,
        tratamento_procedimento_id: procs4[0].id,
        numero_sessao: 2,
        nome_objetivo: 'Aplicação das resinas superiores',
        status: 'prevista',
        data_prevista: addDays(3),
        profissional_id: HOMOLOG_USER_ID,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
      },
    ]);
  }
  cenarios.push({
    cenario: '4. Tratamento quitado com sessões pendentes',
    paciente: p4.nome,
    pacienteId: p4.id,
    linkSistema: `${PREVIEW}/pacientes?id=${p4.id}&tab=tratamentos`,
  });

  // =========================================================================
  // CENÁRIO 5 — Atendimento com múltiplos procedimentos (inclui item sem cobrança)
  // =========================================================================
  const p5 = await criarPaciente(
    '05. Fernanda Multi-Procedimentos [Validação V4.5.0]',
    '105.202.303-05',
    '(82) 99105-0005',
    'cenario05.v450@clinicarose.test',
    'Em Tratamento'
  );
  const { data: orc5 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p5.id,
      paciente_nome: p5.nome,
      titulo: 'Reabilitação Integrada + Ajuste sem Cobrança',
      status: 'aprovado',
      aprovado_em: new Date().toISOString(),
      total: 5800,
      valor_total: 5800,
      desconto: 0,
      itens: [
        { nome: 'Lentes em Resina Superior', quantidade: 8, valor: 600 },
        { nome: 'Clareamento Dental Consultório', quantidade: 1, valor: 1000 },
        { nome: 'Ajuste Oclusal e Polimento (Cortesia)', quantidade: 1, valor: 0 },
      ],
    })
    .select('*')
    .single();
  const { data: procs5 } = await sb
    .from('tratamentos_procedimentos')
    .select('*')
    .eq('paciente_id', p5.id)
    .order('criado_em', { ascending: true });
  if (procs5 && procs5.length >= 2) {
    const grupoId = crypto.randomUUID();
    for (const pr of procs5) {
      await sb.from('tratamentos_procedimentos').update({ status: 'em_andamento' }).eq('id', pr.id);
      await sb.from('tratamento_sessoes').insert({
        clinica_id: pr.clinica_id || HOMOLOG_USER_ID,
        paciente_id: p5.id,
        tratamento_procedimento_id: pr.id,
        numero_sessao: 1,
        nome_objetivo: `Execução clínica — ${pr.procedimento_nome}`,
        status: 'realizada',
        data_realizada: hojeIso,
        hora_realizada: '14:30',
        atendimento_grupo_id: grupoId,
        profissional_id: HOMOLOG_USER_ID,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
      });
    }
    // Consulta futura já vinculada aos múltiplos procedimentos
    await sb.from('consultas').insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p5.id,
      paciente_nome: p5.nome,
      data: addDays(2),
      hora: '15:00',
      duracao: 90,
      procedimento: `${procs5[0].procedimento_nome} + ${procs5[1].procedimento_nome} (Próxima sessão 2)`,
      status: 'agendado',
      tratamento_procedimento_id: procs5[0].id,
      sessao_prevista_numero: 2,
      observacoes: `Sessão combinada de revisão estética. [V450_PROCS:${procs5.map((x) => x.id).join(',')}]`,
    });
  }
  cenarios.push({
    cenario: '5. Atendimento com múltiplos procedimentos (inclui item gratuito + consulta vinculada)',
    paciente: p5.nome,
    pacienteId: p5.id,
    linkSistema: `${PREVIEW}/pacientes?id=${p5.id}&tab=tratamentos`,
  });

  // =========================================================================
  // CENÁRIO 6 — Documento clínico aguardando assinatura
  // =========================================================================
  const p6 = await criarPaciente(
    '06. Gabriela Doc Clínico Pendente [Validação V4.5.0]',
    '106.202.303-06',
    '(82) 99106-0006',
    'cenario06.v450@clinicarose.test',
    'Em Tratamento'
  );
  const doc6Token = tok();
  const doc6Codigo = 'DOC-VAL-V450-06';
  const doc6Texto = `ORIENTAÇÕES PÓS-PROCEDIMENTO — LENTES EM RESINA\n\nPaciente: ${p6.nome}\nProfissional: Dra. Rosângela Santos Pereira (CRO-AL 2962)\nData do procedimento: ${hojeIso}\n\n1. Evite alimentos com forte pigmentação nas primeiras 48 horas.\n2. Não utilize os dentes anteriores para abrir embalagens ou morder alimentos muito duros.\n3. Higienize normalmente com escova extra macia e fio dental diário.\n4. Em caso de sensibilidade persistente ou desconforto oclusal, entre em contato com a clínica para ajuste.`;
  const { data: doc6, error: doc6Err } = await sb
    .from('documentos_clinicos_central')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p6.id,
      paciente_nome: p6.nome,
      codigo_documento: doc6Codigo,
      versao: 1,
      grupo: 'orientacao_pos_procedimento',
      codigo_catalogo: 'MOD-04',
      titulo: 'Orientações Pós-Procedimento — Lentes em Resina',
      modelos_utilizados: [{ codigo: 'MOD-04', titulo: 'Orientações Pós-Procedimento — Lentes em Resina' }],
      status: 'assinatura_paciente_pendente',
      data_emissao: new Date().toISOString(),
      data_procedimento: hojeIso,
      profissional_nome: 'Dra. Rosângela Santos Pereira',
      profissional_cro: 'CRO-AL 2962',
      procedimentos_vinculados: [{ nome: 'Lentes em Resina Superior', dataRealizacao: hojeIso }],
      variaveis_preenchidas: { procedimento_realizado: 'Lentes em Resina Superior', data_procedimento: hojeIso },
      texto_renderizado: doc6Texto,
      bloco_declaracao: 'Declaro que li integralmente e compreendi todas as orientações pós-procedimento acima.',
      clinica_snapshot: { nomeClinica: 'Duracenski Odontologia', cro: 'CRO-AL 2962', dentistaResponsavel: 'Dra. Rosângela Santos Pereira' },
      paciente_snapshot: { nome: p6.nome, cpf: p6.cpf, telefone: p6.telefone },
      exige_assinatura_paciente: true,
      permite_recusa_sem_assinatura: true,
      revisao_clinica_confirmada: true,
      revisao_clinica_em: new Date().toISOString(),
      nivel_assinatura_tecnico: 'simples_com_trilha_auditoria',
      token_publico: doc6Token,
      token_expira_em: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
      hash_integridade: sha(doc6Texto),
      retencao_minima_ate: '2046-12-31',
      historico_eventos: [{ evento: 'EMITIDO', dataHora: new Date().toISOString(), autor: 'Dra. Rosângela Santos Pereira' }],
      sessoes_ids: [],
    })
    .select('*')
    .single();
  if (doc6Err) throw new Error('Erro Cenário 6 doc: ' + doc6Err.message);
  cenarios.push({
    cenario: '6. Documento clínico aguardando assinatura',
    paciente: p6.nome,
    pacienteId: p6.id,
    linkSistema: `${PREVIEW}/pacientes?id=${p6.id}&tab=central_clinica`,
    linkPublico: `${PREVIEW}/documento-clinico/${doc6Codigo}?token=${doc6Token}`,
  });

  // =========================================================================
  // CENÁRIO 7 — Financeiro com parcelas pendentes
  // =========================================================================
  const p7 = await criarPaciente(
    '07. Helena Parcelas Pendentes [Validação V4.5.0]',
    '107.202.303-07',
    '(82) 99107-0007',
    'cenario07.v450@clinicarose.test',
    'Em Tratamento'
  );
  const { data: orc7 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p7.id,
      paciente_nome: p7.nome,
      titulo: 'Protocolo Estético — Entrada + 3 Parcelas PIX',
      status: 'aprovado',
      aprovado_em: new Date().toISOString(),
      total: 5000,
      valor_total: 5000,
      desconto: 0,
      itens: [{ nome: 'Facetas em Resina Composta', quantidade: 6, valor: 833.33 }],
    })
    .select('*')
    .single();
  await sb.from('transacoes').insert([
    {
      user_id: HOMOLOG_USER_ID,
      paciente_id: p7.id,
      paciente_nome: p7.nome,
      orcamento_id: orc7.id,
      tipo: 'receita',
      categoria: 'Tratamento Odontológico',
      descricao: 'Entrada PIX — Facetas em Resina (1/4)',
      valor: 2000,
      metodo_pagamento: 'pix',
      status: 'pago',
      data: addDays(-35),
    },
    {
      user_id: HOMOLOG_USER_ID,
      paciente_id: p7.id,
      paciente_nome: p7.nome,
      orcamento_id: orc7.id,
      tipo: 'receita',
      categoria: 'Tratamento Odontológico',
      descricao: 'Parcela 1/3 PIX Parcelado — Vencida',
      valor: 1000,
      metodo_pagamento: 'pix',
      status: 'pendente',
      data: addDays(-5),
    },
    {
      user_id: HOMOLOG_USER_ID,
      paciente_id: p7.id,
      paciente_nome: p7.nome,
      orcamento_id: orc7.id,
      tipo: 'receita',
      categoria: 'Tratamento Odontológico',
      descricao: 'Parcela 2/3 PIX Parcelado — A vencer',
      valor: 1000,
      metodo_pagamento: 'pix',
      status: 'pendente',
      data: addDays(25),
    },
    {
      user_id: HOMOLOG_USER_ID,
      paciente_id: p7.id,
      paciente_nome: p7.nome,
      orcamento_id: orc7.id,
      tipo: 'receita',
      categoria: 'Tratamento Odontológico',
      descricao: 'Parcela 3/3 PIX Parcelado — A vencer',
      valor: 1000,
      metodo_pagamento: 'pix',
      status: 'pendente',
      data: addDays(55),
    },
  ]);
  cenarios.push({
    cenario: '7. Financeiro com parcelas pendentes (entrada paga + 1 vencida + 2 a vencer)',
    paciente: p7.nome,
    pacienteId: p7.id,
    linkSistema: `${PREVIEW}/pacientes?id=${p7.id}&tab=financial`,
  });

  // =========================================================================
  // CENÁRIO 8 — Tratamento concluído
  // =========================================================================
  const p8 = await criarPaciente(
    '08. Isabela Tratamento Concluído [Validação V4.5.0]',
    '108.202.303-08',
    '(82) 99108-0008',
    'cenario08.v450@clinicarose.test',
    'Concluído'
  );
  const { data: orc8 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p8.id,
      paciente_nome: p8.nome,
      titulo: 'Clareamento + Restaurações Estéticas — Finalizado',
      status: 'aprovado',
      aprovado_em: addDays(-20),
      total: 2400,
      valor_total: 2400,
      desconto: 0,
      itens: [{ nome: 'Clareamento Dental + Restaurações Anteriores', quantidade: 1, valor: 2400 }],
    })
    .select('*')
    .single();
  const { data: ctr8 } = await sb
    .from('documentos_clinicos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p8.id,
      paciente_nome: p8.nome,
      tipo: 'contrato',
      titulo: 'Contrato Formalizado — Clareamento + Restaurações',
      identificador: 'CTR-VAL-CONC-08',
      assinado_em: addDays(-20),
      assinante_nome: p8.nome,
      itens: {
        orcamentoId: orc8.id,
        contratoId: 'CTR-VAL-CONC-08',
        status: 'assinado',
        valorTotal: 2400,
        assinaturaPaciente: { nome: p8.nome, dataHora: addDays(-20) },
        assinaturaDentista: { nome: 'Dra. Rosângela Santos Pereira', dataHora: addDays(-20) },
      },
    })
    .select('*')
    .single();
  await sb.from('orcamentos').update({ contrato_id: ctr8.id }).eq('id', orc8.id);
  await sb.from('transacoes').insert({
    user_id: HOMOLOG_USER_ID,
    paciente_id: p8.id,
    paciente_nome: p8.nome,
    orcamento_id: orc8.id,
    tipo: 'receita',
    categoria: 'Tratamento Odontológico',
    descricao: 'Pagamento integral — Cartão de Crédito',
    valor: 2400,
    metodo_pagamento: 'cartao_credito',
    status: 'pago',
    data: addDays(-20),
  });
  const { data: procs8 } = await sb.from('tratamentos_procedimentos').select('*').eq('paciente_id', p8.id);
  if (procs8?.[0]) {
    await sb
      .from('tratamentos_procedimentos')
      .update({
        status: 'concluido',
        data_inicio: addDays(-15),
        data_conclusao: addDays(-2),
        sessoes_estimadas: 2,
      })
      .eq('id', procs8[0].id);
    await sb.from('tratamento_sessoes').insert([
      {
        clinica_id: procs8[0].clinica_id || HOMOLOG_USER_ID,
        paciente_id: p8.id,
        tratamento_procedimento_id: procs8[0].id,
        numero_sessao: 1,
        nome_objetivo: 'Sessão 1 — Clareamento inicial',
        status: 'realizada',
        data_realizada: addDays(-15),
        profissional_id: HOMOLOG_USER_ID,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
      },
      {
        clinica_id: procs8[0].clinica_id || HOMOLOG_USER_ID,
        paciente_id: p8.id,
        tratamento_procedimento_id: procs8[0].id,
        numero_sessao: 2,
        nome_objetivo: 'Sessão 2 — Restaurações e alta clínica',
        status: 'realizada',
        data_realizada: addDays(-2),
        profissional_id: HOMOLOG_USER_ID,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
      },
    ]);
  }
  cenarios.push({
    cenario: '8. Tratamento concluído',
    paciente: p8.nome,
    pacienteId: p8.id,
    linkSistema: `${PREVIEW}/pacientes?id=${p8.id}&tab=tratamentos`,
  });

  const saida = {
    criadoEm: new Date().toISOString(),
    ambiente: 'HOMOLOGAÇÃO (fsroaymkuopapwlnknhl)',
    urlHomologacao: PREVIEW,
    login: 'homolog.v410@clinicarose.test',
    senha: 'HomologV410!2026#Safe',
    totalCenarios: cenarios.length,
    cenarios,
  };

  fs.writeFileSync(path.join(ART, 'cenarios_validacao_manual_v450.json'), JSON.stringify(saida, null, 2));
  console.log('\n=== 8 PACIENTES FICTÍCIOS PERMANENTES CRIADOS COM SUCESSO ===');
  cenarios.forEach((c) => console.log(`- ${c.cenario}: ${c.linkSistema}${c.linkPublico ? ' | Público: ' + c.linkPublico : ''}`));
})();
