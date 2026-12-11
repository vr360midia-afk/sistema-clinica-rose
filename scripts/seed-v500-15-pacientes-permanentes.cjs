/**
 * Seed Permanente de Homologação — V5.0.0 (Seção 12: 15 Pacientes Fictícios)
 *
 * Cria (idempotentemente) os 15 pacientes fictícios permanentes em Homologação
 * (Supabase fsroaymkuopapwlnknhl) cobrindo todos os 15 cenários da Seção 12.
 * NUNCA usa dados reais. NUNCA toca em produção. NUNCA exclui após os testes.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');

const PREVIEW_V5 = 'https://feature-v5-0-0-evolucao-inte.sistema-clinica-rose.pages.dev';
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

// Imagens SVG sintéticas fictícias (zero foto real de paciente) para testar Galeria Antes x Depois
const SVG_ANTES =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#e7ded1"/><text x="50%" y="46%" font-family="sans-serif" font-size="36" fill="#5c4a38" text-anchor="middle">REGISTRO FICTÍCIO — INICIAL (ANTES)</text><text x="50%" y="56%" font-family="sans-serif" font-size="20" fill="#7c6854" text-anchor="middle">Ambiente de Homologação V5.0.0 — Sem foto real</text></svg>'
  );
const SVG_DEPOIS =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#f7f2ea"/><text x="50%" y="46%" font-family="sans-serif" font-size="36" fill="#2e6b54" text-anchor="middle">REGISTRO FICTÍCIO — FINAL (DEPOIS)</text><text x="50%" y="56%" font-family="sans-serif" font-size="20" fill="#4b7f6b" text-anchor="middle">Ambiente de Homologação V5.0.0 — Sem foto real</text></svg>'
  );

(async () => {
  const sb = createClient(SUPABASE_URL, getServiceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Arquiva eventual execução anterior deste seed [V5.0.0 Validação] sem violar trigger de contrato assinado
  const { data: existentes } = await sb
    .from('pacientes')
    .select('id, nome')
    .eq('user_id', HOMOLOG_USER_ID)
    .like('nome', '%[V5.0.0 Validação]%');

  if (existentes && existentes.length > 0) {
    console.log(`Arquivando ${existentes.length} registro(s) de execução anterior [V5.0.0 Validação]...`);
    for (const p of existentes) {
      await sb
        .from('pacientes')
        .update({
          status: 'Arquivado',
          nome: p.nome.replace('[V5.0.0 Validação]', '[Arquivo V5 Anterior]'),
        })
        .eq('id', p.id);
    }
  }

  async function criarPac(num, nome, status = 'Em Tratamento') {
    const n2 = String(num).padStart(2, '0');
    const { data, error } = await sb
      .from('pacientes')
      .insert({
        user_id: HOMOLOG_USER_ID,
        nome: `${n2}. ${nome} [V5.0.0 Validação]`,
        cpf: `500.${n2}0.300-${n2}`,
        telefone: `(82) 99500-00${n2}`,
        email: `v5.cenario${n2}@clinicarose.test`,
        status,
        endereco: `Av. Homologação Fictícia, ${100 + num} — Maceió/AL`,
      })
      .select('*')
      .single();
    if (error || !data) throw new Error(`Falha criar paciente ${num}: ${error?.message}`);
    return data;
  }

  const cenarios = [];

  // 1. Paciente novo sem anamnese (com consulta hoje para testar Central de Atendimento do Dia)
  const p1 = await criarPac(1, 'Alice Sem Anamnese', 'Ativo');
  await sb.from('consultas').insert({
    user_id: HOMOLOG_USER_ID,
    paciente_id: p1.id,
    paciente_nome: p1.nome,
    data: hojeIso,
    hora: '09:00',
    duracao: 45,
    procedimento: 'Primeira Avaliação Odontológica',
    status: 'aguardando',
  });
  cenarios.push({
    num: 1,
    cenario: 'Paciente novo sem anamnese (+ aguardando hoje na Central do Dia)',
    paciente: p1.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p1.id}`,
  });

  // 2. Paciente com avaliação concluída (+ anamnese com alergia/medicação informadas pelo paciente)
  const p2 = await criarPac(2, 'Bruna Avaliação Concluída', 'Ativo');
  await sb.from('anamneses').insert({
    user_id: HOMOLOG_USER_ID,
    paciente_id: p2.id,
    queixa_principal: 'Sensibilidade ao frio e desejo de harmonização do sorriso',
    alergias: 'Dipirona (informado pela paciente)',
    medicamentos: 'Losartana 50mg (uso contínuo)',
    data: addDays(-3),
  });
  await sb.from('prontuarios').insert({
    user_id: HOMOLOG_USER_ID,
    paciente_id: p2.id,
    data: addDays(-3),
    procedimento: 'Avaliação Clínica Inicial',
    descricao: 'Avaliação clínica concluída; indicado planejamento estético com lentes em resina superior.',
    dentista: 'Dra. Rosângela Santos Pereira',
  });
  cenarios.push({
    num: 2,
    cenario: 'Paciente com avaliação concluída (anamnese + evolução)',
    paciente: p2.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p2.id}&tab=clinicos`,
  });

  // 3. Paciente com orçamento aguardando aprovação (enviado há 5 dias -> Pendência Comercial)
  const p3 = await criarPac(3, 'Carla Orçamento Pendente', 'Ativo');
  const tok3 = tok();
  const { data: o3 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p3.id,
      paciente_nome: p3.nome,
      titulo: 'Clareamento + Restaurações Estéticas',
      status: 'enviado',
      total: 2800,
      valor_total: 2800,
      desconto: 0,
      token_assinatura: tok3,
      criado_em: new Date(Date.now() - 5 * 86400000).toISOString(),
      itens: [
        { nome: 'Clareamento Dental Combinado', quantidade: 1, valor: 1200 },
        { nome: 'Restaurações Estéticas Anteriores', quantidade: 4, valor: 400 },
      ],
    })
    .select('*')
    .single();
  cenarios.push({
    num: 3,
    cenario: 'Paciente com orçamento aguardando aprovação',
    paciente: p3.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p3.id}&tab=orcamentos`,
    linkPublico: `${PREVIEW_V5}/orcamento/${o3.id}/${tok3}`,
  });

  // 4. Paciente com três propostas comerciais
  const p4 = await criarPac(4, 'Diana Três Propostas', 'Ativo');
  const tok4 = tok();
  const neg3Props = {
    schemaVersion: 3,
    modoProcedimentos: 'cumulativo',
    valorProcedimentosCentavos: 642900,
    propostaPadraoId: 'p1',
    propostaAprovadaId: null,
    propostas: [
      {
        id: 'p1',
        titulo: 'Opção 1 — PIX à vista com 10% de desconto',
        valorBaseCentavos: 642900,
        descontoCentavos: 64290,
        acrescimoCentavos: 0,
        valorFinalCentavos: 578610,
        formas: [{ id: 'f1', meio: 'pix', label: 'PIX à vista', valorCentavos: 578610, quantidadeParcelas: 1, ehEntrada: false }],
      },
      {
        id: 'p2',
        titulo: 'Opção 2 — Entrada PIX + 4x PIX Parcelado',
        valorBaseCentavos: 642900,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: 642900,
        formas: [
          { id: 'f2a', meio: 'pix', label: 'PIX Entrada', valorCentavos: 200000, quantidadeParcelas: 1, ehEntrada: true },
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
        id: 'p3',
        titulo: 'Opção 3 — Cartão de Crédito 10x sem juros',
        valorBaseCentavos: 642900,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: 642900,
        formas: [{ id: 'f3', meio: 'cartao_credito', label: 'Cartão 10x', valorCentavos: 642900, quantidadeParcelas: 10 }],
      },
    ],
  };
  const { data: o4, error: o4Err } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p4.id,
      paciente_nome: p4.nome,
      titulo: 'Lentes Superiores + Clareamento — 3 Propostas',
      status: 'enviado',
      total: 6429,
      valor_total: 6429,
      desconto: 0,
      formas_pagamento: JSON.stringify(neg3Props),
      token_assinatura: tok4,
      itens: [
        { nome: 'Lentes em Resina Superior', quantidade: 10, valor: 543.2 },
        { nome: 'Clareamento Dental Combinado', quantidade: 1, valor: 997 },
      ],
    })
    .select('*')
    .single();
  if (o4Err) throw new Error('Erro o4: ' + o4Err.message);
  cenarios.push({
    num: 4,
    cenario: 'Paciente com três propostas comerciais',
    paciente: p4.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p4.id}&tab=orcamentos`,
    linkPublico: `${PREVIEW_V5}/orcamento/${o4.id}/${tok4}`,
  });

  // 5. Paciente com contrato aguardando assinatura
  const p5 = await criarPac(5, 'Elisa Contrato Pendente');
  const { data: o5 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p5.id,
      paciente_nome: p5.nome,
      titulo: 'Lentes em Resina — Contrato Aguardando Assinatura',
      status: 'aprovado',
      aprovado_em: new Date().toISOString(),
      total: 5000,
      valor_total: 5000,
      desconto: 0,
      itens: [{ nome: 'Lentes em Resina Superior', quantidade: 8, valor: 625 }],
    })
    .select('*')
    .single();
  const tok5 = tok();
  const id5 = `CTR-V5-PEND-${Date.now().toString().slice(-4)}`;
  const { data: c5 } = await sb
    .from('documentos_clinicos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p5.id,
      paciente_nome: p5.nome,
      tipo: 'contrato',
      titulo: 'Contrato de Prestação de Serviços Odontológicos',
      identificador: id5,
      itens: {
        orcamentoId: o5.id,
        contratoId: id5,
        tokenAssinatura: tok5,
        status: 'pendente_assinatura',
        valorTotal: 5000,
        paciente: { nome: p5.nome, cpf: p5.cpf, telefone: p5.telefone, endereco: p5.endereco },
        contratada: { nomeClinica: 'Duracenski Odontologia', dentistaResponsavel: 'Dra. Rosângela Santos Pereira', cro: 'CRO-AL 2962' },
        procedimentos: [{ nome: 'Lentes em Resina Superior', quantidade: 8, valor: 625 }],
        financeiro: { valorTotal: 5000, formaPagamento: 'PIX Entrada R$ 2.000,00 + 3x de R$ 1.000,00' },
      },
    })
    .select('*')
    .single();
  await sb.from('orcamentos').update({ contrato_id: c5.id, contrato_token: tok5 }).eq('id', o5.id);
  cenarios.push({
    num: 5,
    cenario: 'Paciente com contrato aguardando assinatura',
    paciente: p5.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p5.id}&tab=contratos`,
    linkPublico: `${PREVIEW_V5}/contrato/${id5}/${tok5}`,
  });

  // 6. Paciente com contrato assinado
  const p6 = await criarPac(6, 'Flávia Contrato Assinado');
  const { data: o6 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p6.id,
      paciente_nome: p6.nome,
      titulo: 'Gengivoplastia Estética — Contrato Assinado',
      status: 'aprovado',
      aprovado_em: addDays(-6),
      total: 3500,
      valor_total: 3500,
      desconto: 0,
      itens: [{ nome: 'Gengivoplastia Estética', quantidade: 1, valor: 3500 }],
    })
    .select('*')
    .single();
  const id6 = `CTR-V5-ASSIN-${Date.now().toString().slice(-4)}`;
  const { data: c6 } = await sb
    .from('documentos_clinicos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p6.id,
      paciente_nome: p6.nome,
      tipo: 'contrato',
      titulo: 'Contrato Formalizado — Gengivoplastia',
      identificador: id6,
      assinado_em: addDays(-6),
      assinante_nome: p6.nome,
      itens: {
        orcamentoId: o6.id,
        contratoId: id6,
        status: 'assinado',
        valorTotal: 3500,
        hashIntegridade: sha(`${id6}-${p6.id}`),
        assinaturaPaciente: { nome: p6.nome, dataHora: addDays(-6) },
        assinaturaDentista: { nome: 'Dra. Rosângela Santos Pereira', dataHora: addDays(-6) },
      },
    })
    .select('*')
    .single();
  await sb.from('orcamentos').update({ contrato_id: c6.id }).eq('id', o6.id);
  cenarios.push({
    num: 6,
    cenario: 'Paciente com contrato assinado (imutável)',
    paciente: p6.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p6.id}&tab=contratos`,
  });

  // 7. Paciente com pagamento parcial
  const p7 = await criarPac(7, 'Giovana Pagamento Parcial');
  const { data: o7 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p7.id,
      paciente_nome: p7.nome,
      titulo: 'Facetas em Resina — Pagamento Parcial',
      status: 'aprovado',
      aprovado_em: addDays(-10),
      total: 4000,
      valor_total: 4000,
      desconto: 0,
      itens: [{ nome: 'Facetas em Resina', quantidade: 4, valor: 1000 }],
    })
    .select('*')
    .single();
  await sb.from('transacoes').insert([
    { user_id: HOMOLOG_USER_ID, paciente_id: p7.id, paciente_nome: p7.nome, orcamento_id: o7.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Entrada PIX recebida (parcial)', valor: 1500, metodo_pagamento: 'pix', status: 'pago', data: addDays(-10) },
    { user_id: HOMOLOG_USER_ID, paciente_id: p7.id, paciente_nome: p7.nome, orcamento_id: o7.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Saldo restante a vencer', valor: 2500, metodo_pagamento: 'pix', status: 'pendente', data: addDays(15) },
  ]);
  cenarios.push({
    num: 7,
    cenario: 'Paciente com pagamento parcial',
    paciente: p7.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p7.id}&tab=financial`,
  });

  // 8. Paciente com múltiplas formas de pagamento
  const p8 = await criarPac(8, 'Heloísa Múltiplas Formas');
  const { data: o8 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p8.id,
      paciente_nome: p8.nome,
      titulo: 'Protocolo Composto (PIX + Cartão + Dinheiro)',
      status: 'aprovado',
      aprovado_em: addDays(-8),
      total: 6000,
      valor_total: 6000,
      desconto: 0,
      itens: [{ nome: 'Reabilitação Estética Completa', quantidade: 1, valor: 6000 }],
    })
    .select('*')
    .single();
  await sb.from('transacoes').insert([
    { user_id: HOMOLOG_USER_ID, paciente_id: p8.id, paciente_nome: p8.nome, orcamento_id: o8.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Entrada PIX', valor: 2000, metodo_pagamento: 'pix', status: 'pago', data: addDays(-8) },
    { user_id: HOMOLOG_USER_ID, paciente_id: p8.id, paciente_nome: p8.nome, orcamento_id: o8.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Parcelamento Cartão 6x', valor: 3000, metodo_pagamento: 'cartao_credito', status: 'pago', data: addDays(-8) },
    { user_id: HOMOLOG_USER_ID, paciente_id: p8.id, paciente_nome: p8.nome, orcamento_id: o8.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Saldo em Dinheiro (a receber)', valor: 1000, metodo_pagamento: 'dinheiro', status: 'pendente', data: addDays(20) },
  ]);
  cenarios.push({
    num: 8,
    cenario: 'Paciente com múltiplas formas de pagamento',
    paciente: p8.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p8.id}&tab=financial`,
  });

  // 9. Paciente com parcelas vencidas
  const p9 = await criarPac(9, 'Ingrid Parcelas Vencidas');
  const { data: o9 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p9.id,
      paciente_nome: p9.nome,
      titulo: 'Tratamento Estético — Parcelas Vencidas',
      status: 'aprovado',
      aprovado_em: addDays(-45),
      total: 4500,
      valor_total: 4500,
      desconto: 0,
      itens: [{ nome: 'Lentes em Resina (6 elementos)', quantidade: 6, valor: 750 }],
    })
    .select('*')
    .single();
  await sb.from('transacoes').insert([
    { user_id: HOMOLOG_USER_ID, paciente_id: p9.id, paciente_nome: p9.nome, orcamento_id: o9.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Entrada paga', valor: 1500, metodo_pagamento: 'pix', status: 'pago', data: addDays(-45) },
    { user_id: HOMOLOG_USER_ID, paciente_id: p9.id, paciente_nome: p9.nome, orcamento_id: o9.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Parcela 1/2 PIX — Vencida', valor: 1500, metodo_pagamento: 'pix', status: 'pendente', data: addDays(-12) },
    { user_id: HOMOLOG_USER_ID, paciente_id: p9.id, paciente_nome: p9.nome, orcamento_id: o9.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Parcela 2/2 PIX — A vencer', valor: 1500, metodo_pagamento: 'pix', status: 'pendente', data: addDays(18) },
  ]);
  cenarios.push({
    num: 9,
    cenario: 'Paciente com parcelas vencidas',
    paciente: p9.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p9.id}&tab=financial`,
  });

  // 10. Paciente com tratamento quitado e sessões pendentes (+ consulta HOJE na Central do Dia)
  const p10 = await criarPac(10, 'Juliana Quitado Pendente');
  const { data: o10 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p10.id,
      paciente_nome: p10.nome,
      titulo: 'Lentes em Resina Superior — Quitado 100%',
      status: 'aprovado',
      aprovado_em: addDays(-12),
      total: 6500,
      valor_total: 6500,
      desconto: 0,
      itens: [{ nome: 'Lentes em Resina Superior (10 elementos)', quantidade: 10, valor: 650 }],
    })
    .select('*')
    .single();
  await sb.from('transacoes').insert({
    user_id: HOMOLOG_USER_ID, paciente_id: p10.id, paciente_nome: p10.nome, orcamento_id: o10.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Quitação integral PIX', valor: 6500, metodo_pagamento: 'pix', status: 'pago', data: addDays(-12),
  });
  const { data: procs10 } = await sb.from('tratamentos_procedimentos').select('*').eq('paciente_id', p10.id);
  if (procs10?.[0]) {
    await sb.from('tratamentos_procedimentos').update({ status: 'em_andamento', sessoes_estimadas: 3 }).eq('id', procs10[0].id);
    await sb.from('tratamento_sessoes').insert([
      { clinica_id: HOMOLOG_USER_ID, paciente_id: p10.id, tratamento_procedimento_id: procs10[0].id, numero_sessao: 1, nome_objetivo: 'Moldagem e planejamento', status: 'realizada', data_realizada: addDays(-7), profissional_id: HOMOLOG_USER_ID, profissional_nome: 'Dra. Rosângela Santos Pereira' },
      { clinica_id: HOMOLOG_USER_ID, paciente_id: p10.id, tratamento_procedimento_id: procs10[0].id, numero_sessao: 2, nome_objetivo: 'Aplicação das lentes superiores', status: 'prevista', data_prevista: hojeIso, profissional_id: HOMOLOG_USER_ID, profissional_nome: 'Dra. Rosângela Santos Pereira' },
    ]);
    await sb.from('consultas').insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p10.id,
      paciente_nome: p10.nome,
      data: hojeIso,
      hora: '10:30',
      duracao: 90,
      procedimento: 'Lentes em Resina Superior (Sessão planejada 2)',
      status: 'confirmado',
      tratamento_procedimento_id: procs10[0].id,
      sessao_prevista_numero: 2,
    });
  }
  cenarios.push({
    num: 10,
    cenario: 'Paciente com tratamento quitado e sessões pendentes (+ consulta hoje 10:30)',
    paciente: p10.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p10.id}&tab=tratamentos`,
  });

  // 11. Paciente com múltiplos procedimentos no mesmo atendimento (+ gratuito + consulta hoje 14:00)
  const p11 = await criarPac(11, 'Larissa Múltiplos Procedimentos');
  await sb.from('orcamentos').insert({
    user_id: HOMOLOG_USER_ID,
    paciente_id: p11.id,
    paciente_nome: p11.nome,
    titulo: 'Lentes + Clareamento + Ajuste Oclusal (Cortesia)',
    status: 'aprovado',
    aprovado_em: addDays(-5),
    total: 5800,
    valor_total: 5800,
    desconto: 0,
    itens: [
      { nome: 'Lentes em Resina Superior', quantidade: 8, valor: 600 },
      { nome: 'Clareamento Dental Consultório', quantidade: 1, valor: 1000 },
      { nome: 'Ajuste Oclusal e Polimento (Cortesia)', quantidade: 1, valor: 0 },
    ],
  });
  const { data: procs11 } = await sb.from('tratamentos_procedimentos').select('*').eq('paciente_id', p11.id);
  if (procs11 && procs11.length >= 2) {
    const grp = crypto.randomUUID();
    for (const pr of procs11) {
      await sb.from('tratamentos_procedimentos').update({ status: 'em_andamento' }).eq('id', pr.id);
      await sb.from('tratamento_sessoes').insert({
        clinica_id: HOMOLOG_USER_ID, paciente_id: p11.id, tratamento_procedimento_id: pr.id, numero_sessao: 1, nome_objetivo: `Sessão 1 — ${pr.procedimento_nome}`, status: 'realizada', data_realizada: addDays(-1), hora_realizada: '15:00', atendimento_grupo_id: grp, profissional_id: HOMOLOG_USER_ID, profissional_nome: 'Dra. Rosângela Santos Pereira',
      });
    }
    await sb.from('consultas').insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: p11.id,
      paciente_nome: p11.nome,
      data: hojeIso,
      hora: '14:00',
      duracao: 90,
      procedimento: `${procs11[0].procedimento_nome} + ${procs11[1].procedimento_nome}`,
      status: 'confirmado',
      tratamento_procedimento_id: procs11[0].id,
      observacoes: `Atendimento combinado multi-procedimentos. [V450_PROCS:${procs11.map((x) => x.id).join(',')}]`,
    });
  }
  cenarios.push({
    num: 11,
    cenario: 'Paciente com múltiplos procedimentos no mesmo atendimento (+ consulta hoje 14:00)',
    paciente: p11.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p11.id}&tab=tratamentos`,
  });

  // 12. Paciente com documentos pendentes de assinatura
  const p12 = await criarPac(12, 'Mariana Docs Pendentes');
  const tok12 = tok();
  const cod12 = `DOC-V5-PEND-${Date.now().toString().slice(-4)}`;
  const txt12 = `ORIENTAÇÕES PÓS-PROCEDIMENTO — LENTES EM RESINA\n\nPaciente: ${p12.nome}\nProfissional: Dra. Rosângela Santos Pereira (CRO-AL 2962)\n\n1. Evite alimentos com corante intenso por 48h.\n2. Utilize escova extra macia e fio dental diário.\n3. Em caso de sensibilidade persistente, contate a clínica.`;
  await sb.from('documentos_clinicos_central').insert({
    user_id: HOMOLOG_USER_ID,
    paciente_id: p12.id,
    paciente_nome: p12.nome,
    codigo_documento: cod12,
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
    texto_renderizado: txt12,
    bloco_declaracao: 'Declaro que li e compreendi integralmente as orientações pós-procedimento.',
    clinica_snapshot: { nomeClinica: 'Duracenski Odontologia', cro: 'CRO-AL 2962', dentistaResponsavel: 'Dra. Rosângela Santos Pereira' },
    paciente_snapshot: { nome: p12.nome, cpf: p12.cpf, telefone: p12.telefone },
    exige_assinatura_paciente: true,
    permite_recusa_sem_assinatura: true,
    revisao_clinica_confirmada: true,
    revisao_clinica_em: new Date().toISOString(),
    nivel_assinatura_tecnico: 'simples_com_trilha_auditoria',
    token_publico: tok12,
    token_expira_em: new Date(Date.now() + 30 * 86400000).toISOString(),
    hash_integridade: sha(txt12),
    retencao_minima_ate: '2046-12-31',
    historico_eventos: [{ evento: 'EMITIDO', dataHora: new Date().toISOString(), autor: 'Dra. Rosângela Santos Pereira' }],
    sessoes_ids: [],
  });
  cenarios.push({
    num: 12,
    cenario: 'Paciente com documentos pendentes de assinatura',
    paciente: p12.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p12.id}&tab=central_clinica`,
    linkPublico: `${PREVIEW_V5}/documento-clinico/${cod12}?token=${tok12}`,
  });

  // 13. Paciente com tratamento concluído
  const p13 = await criarPac(13, 'Natália Tratamento Concluído', 'Concluído');
  const { data: o13 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID, paciente_id: p13.id, paciente_nome: p13.nome, titulo: 'Clareamento + Polimento — Concluído', status: 'aprovado', aprovado_em: addDays(-25), total: 2200, valor_total: 2200, desconto: 0, itens: [{ nome: 'Clareamento Dental Combinado', quantidade: 1, valor: 2200 }],
    })
    .select('*')
    .single();
  await sb.from('transacoes').insert({
    user_id: HOMOLOG_USER_ID, paciente_id: p13.id, paciente_nome: p13.nome, orcamento_id: o13.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Pagamento integral PIX', valor: 2200, metodo_pagamento: 'pix', status: 'pago', data: addDays(-25),
  });
  const { data: procs13 } = await sb.from('tratamentos_procedimentos').select('*').eq('paciente_id', p13.id);
  if (procs13?.[0]) {
    await sb.from('tratamentos_procedimentos').update({ status: 'concluido', data_inicio: addDays(-20), data_conclusao: addDays(-4) }).eq('id', procs13[0].id);
    await sb.from('tratamento_sessoes').insert({
      clinica_id: HOMOLOG_USER_ID, paciente_id: p13.id, tratamento_procedimento_id: procs13[0].id, numero_sessao: 1, nome_objetivo: 'Conclusão e alta clínica', status: 'realizada', data_realizada: addDays(-4), profissional_id: HOMOLOG_USER_ID, profissional_nome: 'Dra. Rosângela Santos Pereira',
    });
  }
  cenarios.push({
    num: 13,
    cenario: 'Paciente com tratamento concluído',
    paciente: p13.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p13.id}&tab=tratamentos`,
  });

  // 14. Paciente aguardando manutenção
  const p14 = await criarPac(14, 'Olívia Aguardando Manutenção', 'Em Tratamento');
  await sb.from('orcamentos').insert({
    user_id: HOMOLOG_USER_ID, paciente_id: p14.id, paciente_nome: p14.nome, titulo: 'Lentes em Resina — Manutenção Semestral', status: 'aprovado', aprovado_em: addDays(-180), total: 5500, valor_total: 5500, desconto: 0, itens: [{ nome: 'Manutenção Semestral de Lentes em Resina', quantidade: 1, valor: 5500 }],
  });
  const { data: procs14 } = await sb.from('tratamentos_procedimentos').select('*').eq('paciente_id', p14.id);
  if (procs14?.[0]) {
    await sb.from('tratamentos_procedimentos').update({ status: 'em_andamento' }).eq('id', procs14[0].id);
    await sb.from('tratamento_sessoes').insert({
      clinica_id: HOMOLOG_USER_ID, paciente_id: p14.id, tratamento_procedimento_id: procs14[0].id, numero_sessao: 1, nome_objetivo: 'Manutenção semestral programada (polimento)', status: 'prevista', data_prevista: addDays(-2), profissional_id: HOMOLOG_USER_ID, profissional_nome: 'Dra. Rosângela Santos Pereira',
    });
  }
  cenarios.push({
    num: 14,
    cenario: 'Paciente aguardando manutenção',
    paciente: p14.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p14.id}&tab=tratamentos`,
  });

  // 15. Paciente com histórico completo para testar a Jornada + Galeria Antes x Depois
  const p15 = await criarPac(15, 'Patrícia Jornada Completa', 'Em Tratamento');
  await sb.from('anamneses').insert({
    user_id: HOMOLOG_USER_ID, paciente_id: p15.id, queixa_principal: 'Troca de restaurações antigas e lentes estéticas', alergias: 'Nenhuma alergia conhecida', medicamentos: 'Vitamina D', data: addDays(-40),
  });
  const { data: o15 } = await sb
    .from('orcamentos')
    .insert({
      user_id: HOMOLOG_USER_ID, paciente_id: p15.id, paciente_nome: p15.nome, titulo: 'Jornada Completa — Lentes + Clareamento', status: 'aprovado', aprovado_em: addDays(-35), total: 7200, valor_total: 7200, desconto: 0, itens: [{ nome: 'Lentes em Resina Superior', quantidade: 10, valor: 620 }, { nome: 'Clareamento Dental', quantidade: 1, valor: 1000 }],
    })
    .select('*')
    .single();
  await sb.from('transacoes').insert([
    { user_id: HOMOLOG_USER_ID, paciente_id: p15.id, paciente_nome: p15.nome, orcamento_id: o15.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Entrada PIX', valor: 3600, metodo_pagamento: 'pix', status: 'pago', data: addDays(-35) },
    { user_id: HOMOLOG_USER_ID, paciente_id: p15.id, paciente_nome: p15.nome, orcamento_id: o15.id, tipo: 'receita', categoria: 'Tratamento Odontológico', descricao: 'Parcela final PIX', valor: 3600, metodo_pagamento: 'pix', status: 'pago', data: addDays(-5) },
  ]);
  await sb.from('prontuarios').insert([
    { user_id: HOMOLOG_USER_ID, paciente_id: p15.id, data: addDays(-40), procedimento: 'Avaliação e Fotos Iniciais', descricao: 'Planejamento digital do sorriso e registro fotográfico inicial.', dentista: 'Dra. Rosângela Santos Pereira' },
    { user_id: HOMOLOG_USER_ID, paciente_id: p15.id, data: addDays(-15), procedimento: 'Clareamento e Moldagem', descricao: 'Clareamento realizado sem sensibilidade; moldagem superior executada.', dentista: 'Dra. Rosângela Santos Pereira' },
    { user_id: HOMOLOG_USER_ID, paciente_id: p15.id, data: addDays(-3), procedimento: 'Acabamento e Polimento Final', descricao: 'Lentes polidas, ajuste oclusal verificado e fotos finais registradas.', dentista: 'Dra. Rosângela Santos Pereira' },
  ]);
  // 2 fotografias fictícias SVG (Antes e Depois) para testar o comparador da Galeria V4.7.0!
  await sb.from('documentos_paciente').insert([
    { user_id: HOMOLOG_USER_ID, paciente_id: p15.id, nome: 'Foto Inicial (Antes) — Sorriso Fictício.svg', tipo: 'foto', url: SVG_ANTES, descricao: 'Fotografia inicial de avaliação (fictícia)', criado_em: new Date(Date.now() - 40 * 86400000).toISOString() },
    { user_id: HOMOLOG_USER_ID, paciente_id: p15.id, nome: 'Foto Final (Depois) — Resultado Fictício.svg', tipo: 'foto', url: SVG_DEPOIS, descricao: 'Fotografia final pós-polimento (fictícia)', criado_em: new Date(Date.now() - 3 * 86400000).toISOString() },
  ]);
  await sb.from('consultas').insert({
    user_id: HOMOLOG_USER_ID, paciente_id: p15.id, paciente_nome: p15.nome, data: addDays(7), hora: '16:00', duracao: 45, procedimento: 'Retorno de revisão final', status: 'confirmado',
  });
  cenarios.push({
    num: 15,
    cenario: 'Paciente com histórico completo (Jornada + Galeria Antes × Depois)',
    paciente: p15.nome,
    linkSistema: `${PREVIEW_V5}/pacientes?id=${p15.id}&tab=clinicos`,
  });

  const saida = {
    criadoEm: new Date().toISOString(),
    ambiente: 'HOMOLOGAÇÃO (fsroaymkuopapwlnknhl)',
    urlExperimentalV5: PREVIEW_V5,
    urlEstavelV450: 'https://feature-v4-5-0-integracao-cl.sistema-clinica-rose.pages.dev',
    login: 'homolog.v410@clinicarose.test',
    senha: 'HomologV410!2026#Safe',
    totalPacientes: cenarios.length,
    cenarios,
  };
  fs.writeFileSync(path.join(ART, 'cenarios_15_pacientes_v500.json'), JSON.stringify(saida, null, 2));
  console.log('\n=== 15 PACIENTES FICTÍCIOS PERMANENTES V5.0.0 CRIADOS COM SUCESSO ===');
  cenarios.forEach((c) => console.log(`${c.num}. ${c.paciente} -> ${c.linkSistema}${c.linkPublico ? ' | Público: ' + c.linkPublico : ''}`));
})();
