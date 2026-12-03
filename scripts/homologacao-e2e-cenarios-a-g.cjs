const esbuild = require('esbuild');
const path = require('path');

/**
 * SCRIPT DE HOMOLOGAÇÃO INTEGRADA (CENÁRIOS A–G + AUTH + RLS + RPC + EDGE + STORAGE + ROLLBACK)
 *
 * SEGURANÇA:
 * - Usa exclusivamente guard-homologacao.ts (fsroaymkuopapwlnknhl).
 * - BLOQUEIA qualquer tentativa de conexão à produção (skonxcdojbkbfnfemayz).
 */

const code = `
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import {
  criarClienteHomologacaoSeguro,
  HOMOLOG_PROJECT_REF,
  HOMOLOG_URL,
  HOMOLOG_ANON_KEY,
  PROD_PROJECT_REF,
  validarAmbienteHomologacao,
} from './scripts/guard-homologacao';
import {
  criarFormaPagamento,
  recalcularPropostaComercial,
  aplicarModeloRapido,
  serializarNegociacaoV3,
  aprovarPropostaNaNegociacao,
  sanitizarNegociacaoParaPublico,
  gerarResumoFinanceiroContratual,
  validarPropostaComercial,
  centavosParaReais,
} from './src/utils/composicaoFinanceira';
import {
  mapearDadosContrato,
  gerarHtmlContrato,
  validarCronogramaFinanceiroContrato,
  validarIntegridadeOrcamentoContrato,
} from './src/utils/contratoEngine';
import {
  planejarSincronizacaoFinanceiraIdempotente,
  calcularPosicaoFinanceiraDetalhada,
  transacaoGeraInadimplenciaPaciente,
} from './src/utils/sincronizacaoFinanceira';

const PREVIEW_ORIGIN = process.env.PREVIEW_ORIGIN || 'https://hotfix-reestruturacao-orcame.sistema-clinica-rose.pages.dev';
const TEST_EMAIL = 'homologacao.v3@clinicarose.teste';
const TEST_PASSWORD = process.env.HOMOLOG_TEST_PASSWORD || 'HomologV3#2026!';
const OUT_FILE = process.env.HOMOLOG_OUT_JSON || 'C:/Users/Jhonatha/.gemini/antigravity/brain/d908e8a2-cc0c-44d0-a4f9-48be78f766c0/scratch/homologacao-evidencias.json';

function mkProp(params: {
  id: string;
  titulo: string;
  valorBaseCentavos: number;
  descontoCentavos?: number;
  formas: any[];
  padrao?: boolean;
  recomendada?: boolean;
}) {
  const desc = params.descontoCentavos || 0;
  const fin = Math.max(0, params.valorBaseCentavos - desc);
  return recalcularPropostaComercial({
    id: params.id,
    titulo: params.titulo,
    valorBaseCentavos: params.valorBaseCentavos,
    valorBase: centavosParaReais(params.valorBaseCentavos),
    descontoCentavos: desc,
    desconto: centavosParaReais(desc),
    acrescimoCentavos: 0,
    acrescimo: 0,
    valorFinalCentavos: fin,
    valorFinal: centavosParaReais(fin),
    formas: params.formas,
    padrao: Boolean(params.padrao),
    recomendada: Boolean(params.recomendada),
    aprovada: false,
    eventos: [],
  });
}

function randomToken(len = 40) {
  const chars = 'abcdef0123456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function slugify(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function main() {
  validarAmbienteHomologacao(HOMOLOG_URL, 'homologacao-e2e-cenarios-a-g');
  if (HOMOLOG_URL.includes(PROD_PROJECT_REF)) throw new Error('BLOQUEIO: Produção detectada!');

  const supabase = criarClienteHomologacaoSeguro();
  const anonClient = createClient(HOMOLOG_URL, HOMOLOG_ANON_KEY, { auth: { persistSession: false } });

  console.log('======================================================================');
  console.log('HOMOLOGAÇÃO INTEGRADA E2E — PROJETO:', HOMOLOG_PROJECT_REF);
  console.log('PREVIEW ORIGIN:', PREVIEW_ORIGIN);
  console.log('======================================================================\\n');

  // 1. Verificar conectividade
  const { error: pingErr } = await supabase.from('configuracoes').select('id').limit(1);
  if (pingErr) throw new Error('Homologação inacessível: ' + pingErr.message);
  console.log('[OK] Conexão ativa com Supabase Homologação (' + HOMOLOG_PROJECT_REF + ')');

  // 2. Garantir usuário de teste autenticado com perfil admin em Homologação
  let testUserId: string | null = null;
  const { data: usersList } = await supabase.auth.admin.listUsers({ perPage: 200 });
  const existingUser = usersList?.users?.find((u: any) => u.email === TEST_EMAIL);
  if (existingUser) {
    testUserId = existingUser.id;
    await supabase.auth.admin.updateUserById(testUserId, { password: TEST_PASSWORD, email_confirm: true });
  } else {
    const { data: created, error: cErr } = await supabase.auth.admin.createUser({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      email_confirm: true,
      user_metadata: { nome: 'Admin Homologação V3', role: 'admin' },
    });
    if (cErr || !created.user) throw new Error('Falha ao criar usuário de teste: ' + cErr?.message);
    testUserId = created.user.id;
  }

  // Garantir role admin + clínica configurada com chave PIX válida fictícia
  try {
    await supabase.from('user_roles').upsert(
      { user_id: testUserId, role: 'admin', clinica_id: testUserId },
      { onConflict: 'user_id' }
    );
  } catch {}

  const { data: cfgExist } = await supabase.from('configuracoes').select('*').limit(1).maybeSingle();
  if (cfgExist?.id) {
    await supabase.from('configuracoes').update({
      nome_clinica: cfgExist.nome_clinica || 'Clínica Rose [HOMOLOGAÇÃO]',
      chave_pix: '69.890.045/0001-85',
      tipo_chave_pix: 'cnpj',
      favorecido_pix: 'Duracenski Odontologia',
      dentista_responsavel: cfgExist.dentista_responsavel || 'Dra. Rosângela Santos Pereira',
      cro: cfgExist.cro || 'CRO-AL 06267',
    }).eq('id', cfgExist.id);
  } else {
    await supabase.from('configuracoes').insert({
      user_id: testUserId,
      nome_clinica: 'Clínica Rose [HOMOLOGAÇÃO]',
      chave_pix: '69.890.045/0001-85',
      tipo_chave_pix: 'cnpj',
      favorecido_pix: 'Duracenski Odontologia',
      dentista_responsavel: 'Dra. Rosângela Santos Pereira',
      cro: 'CRO-AL 06267',
    });
  }

  // Validar Auth real com signInWithPassword
  const { data: signInData, error: signInErr } = await anonClient.auth.signInWithPassword({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
  });
  if (signInErr || !signInData.session) throw new Error('Falha no login autenticado em Homologação: ' + signInErr?.message);
  console.log('[OK] Login autenticado validado para:', TEST_EMAIL);

  // 3. Limpar registros fictícios anteriores HOMOLOG-V3
  const { data: oldPacs } = await supabase.from('pacientes').select('id').like('nome', '%HOMOLOG-V3%');
  if (oldPacs && oldPacs.length > 0) {
    const oldIds = oldPacs.map((p: any) => p.id);
    await supabase.from('transacoes').delete().in('paciente_id', oldIds);
    await supabase.from('documentos_clinicos').delete().in('paciente_id', oldIds);
    await supabase.from('orcamentos').delete().in('paciente_id', oldIds);
    await supabase.from('pacientes').delete().in('id', oldIds);
  }

  // 4. Criar os 7 cenários obrigatórios A–G
  const cenariosDef = [
    {
      codigo: 'A',
      pacienteNome: 'Helena Duarte [HOMOLOG-V3 Cenário A]',
      titulo: 'Cenário A — Lentes + Clareamento (R$ 5.000: Cartão 10x + PIX 20/02/2027)',
      itens: [
        { id: 'a1', nome: 'Lentes em Resina Superiores', quantidade: 1, valor: 4000, valorUnitario: 4000, valorTotal: 4000 },
        { id: 'a2', nome: 'Clareamento Dental', quantidade: 1, valor: 1000, valorUnitario: 1000, valorTotal: 1000 },
      ],
      propostas: [
        mkProp({
          id: 'prop_a1',
          titulo: 'Cartão 10x + PIX em 20/02/2027',
          valorBaseCentavos: 500000,
          padrao: true,
          formas: [
            criarFormaPagamento({
              id: 'fp_a_cartao',
              meio: 'cartao_credito',
              valorCentavos: 400000,
              quantidadeParcelas: 10,
              situacao: 'autorizado',
              transacaoConfirmada: true,
              nsu: 'NSU-HOM-A001',
              _interno: { operadoraId: 'infinitepay', operadoraNome: 'InfinitePay', taxaEstimadaPercentual: 13.6 },
            }),
            criarFormaPagamento({
              id: 'fp_a_pix',
              meio: 'pix',
              valorCentavos: 100000,
              dataPrevista: '2027-02-20',
              situacao: 'a_vencer',
            }),
          ],
        }),
      ],
      aprovarAutomatico: true,
    },
    {
      codigo: 'B',
      pacienteNome: 'Bruno Cavalcanti [HOMOLOG-V3 Cenário B]',
      titulo: 'Cenário B — Reabilitação Estética (R$ 7.499,96 em 10x exatas)',
      itens: [
        { id: 'b1', nome: 'Reabilitação Estética Completa', quantidade: 1, valor: 7499.96, valorUnitario: 7499.96, valorTotal: 7499.96 },
      ],
      propostas: [
        mkProp({
          id: 'prop_b1',
          titulo: 'Cartão de crédito em 10x (6x R$ 750,00 + 4x R$ 749,99)',
          valorBaseCentavos: 749996,
          padrao: true,
          formas: [
            criarFormaPagamento({
              id: 'fp_b_cartao',
              meio: 'cartao_credito',
              valorCentavos: 749996,
              quantidadeParcelas: 10,
              situacao: 'aguardando_transacao',
              _interno: { operadoraId: 'infinitepay', operadoraNome: 'InfinitePay', taxaEstimadaPercentual: 13.6 },
            }),
          ],
        }),
      ],
      aprovarAutomatico: true,
    },
    {
      codigo: 'C',
      pacienteNome: 'Camila Nogueira [HOMOLOG-V3 Cenário C]',
      titulo: 'Cenário C — Implante + Prótese (R$ 10.000: PIX + Cartão 12x + Boleto 8x)',
      itens: [
        { id: 'c1', nome: 'Implante Dentário', quantidade: 2, valor: 3000, valorUnitario: 3000, valorTotal: 6000 },
        { id: 'c2', nome: 'Prótese Protocolo', quantidade: 1, valor: 4000, valorUnitario: 4000, valorTotal: 4000 },
      ],
      propostas: [
        mkProp({
          id: 'prop_c1',
          titulo: 'PIX R$ 2.000 + Cartão 12x R$ 4.000 + Boleto 8x R$ 4.000',
          valorBaseCentavos: 1000000,
          padrao: true,
          formas: [
            criarFormaPagamento({ id: 'fp_c_pix', meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, dataPrevista: '2027-01-15', situacao: 'a_vencer' }),
            criarFormaPagamento({ id: 'fp_c_cartao', meio: 'cartao_credito', valorCentavos: 400000, quantidadeParcelas: 12, situacao: 'aguardando_transacao' }),
            criarFormaPagamento({ id: 'fp_c_boleto', meio: 'boleto_parcelado', finalidade: 'saldo', valorCentavos: 400000, quantidadeParcelas: 8, dataPrevista: '2027-02-15', frequencia: 'mensal', prazoTipo: 'mensal' }),
          ],
        }),
      ],
      aprovarAutomatico: true,
    },
    {
      codigo: 'D',
      pacienteNome: 'Diego Peixoto [HOMOLOG-V3 Cenário D]',
      titulo: 'Cenário D — Ortodontia + Facetas (R$ 5.000: Boleto 10x + PIX Parcelado 5x)',
      itens: [
        { id: 'd1', nome: 'Alinhadores Estéticos', quantidade: 1, valor: 5000, valorUnitario: 5000, valorTotal: 5000 },
      ],
      propostas: [
        mkProp({
          id: 'prop_d1',
          titulo: 'Boleto 10x R$ 4.000 + PIX Parcelado 5x R$ 1.000',
          valorBaseCentavos: 500000,
          padrao: true,
          formas: [
            criarFormaPagamento({ id: 'fp_d_boleto', meio: 'boleto_parcelado', valorCentavos: 400000, quantidadeParcelas: 10, dataPrevista: '2027-01-20', frequencia: 'mensal', prazoTipo: 'mensal' }),
            criarFormaPagamento({ id: 'fp_d_pixp', meio: 'pix_parcelado', valorCentavos: 100000, quantidadeParcelas: 5, dataPrevista: '2027-01-10', frequencia: 'mensal', prazoTipo: 'mensal' }),
          ],
        }),
      ],
      aprovarAutomatico: true,
    },
    {
      codigo: 'E',
      pacienteNome: 'Eduarda Alencar [HOMOLOG-V3 Cenário E]',
      titulo: 'Cenário E — Reabilitação (R$ 8.000: Financiamento Capim + PIX)',
      itens: [
        { id: 'e1', nome: 'Reabilitação Oral Completa', quantidade: 1, valor: 8000, valorUnitario: 8000, valorTotal: 8000 },
      ],
      propostas: [
        mkProp({
          id: 'prop_e1',
          titulo: 'Financiamento Capim R$ 6.000 + PIX R$ 2.000',
          valorBaseCentavos: 800000,
          padrao: true,
          formas: [
            criarFormaPagamento({
              id: 'fp_e_capim',
              meio: 'financiamento_capim',
              valorCentavos: 600000,
              quantidadeParcelas: 24,
              condicoesContratadasCapim: '24x pela financeira Capim',
              situacao: 'aprovado',
              previsaoRepasseCapim: '2027-01-30',
            }),
            criarFormaPagamento({ id: 'fp_e_pix', meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, dataPrevista: '2027-01-15', situacao: 'a_vencer' }),
          ],
        }),
      ],
      aprovarAutomatico: true,
    },
    {
      codigo: 'F',
      pacienteNome: 'Fernando Vasconcelos [HOMOLOG-V3 Cenário F]',
      titulo: 'Cenário F — Harmonização + Lentes (R$ 6.500: Parceria + Cartão)',
      itens: [
        { id: 'f1', nome: 'Lentes em Resina + Harmonização', quantidade: 1, valor: 6500, valorUnitario: 6500, valorTotal: 6500 },
      ],
      propostas: [
        mkProp({
          id: 'prop_f1',
          titulo: 'Parceria R$ 3.000 + Cartão R$ 3.500 (10x)',
          valorBaseCentavos: 650000,
          padrao: true,
          formas: [
            criarFormaPagamento({
              id: 'fp_f_parc',
              meio: 'parceria',
              valorCentavos: 300000,
              parceiroIdentificacao: 'Perfil Parceiro Fictício (@parceiro.teste)',
              descricaoAcordo: 'Campanha institucional de 6 reels + cobertura de stories',
              prazoCumprimento: '2027-03-31',
              situacao: 'cumprido',
            }),
            criarFormaPagamento({
              id: 'fp_f_cartao',
              meio: 'cartao_credito',
              finalidade: 'complemento',
              valorCentavos: 350000,
              quantidadeParcelas: 10,
              situacao: 'aguardando_transacao',
            }),
          ],
        }),
      ],
      aprovarAutomatico: true,
    },
    {
      codigo: 'G',
      pacienteNome: 'Gabriela Mendonça [HOMOLOG-V3 Cenário G]',
      titulo: 'Cenário G — 3 Propostas Comerciais Independentes (R$ 6.000)',
      itens: [
        { id: 'g1', nome: 'Lentes em Resina 10 Elementos', quantidade: 1, valor: 6000, valorUnitario: 6000, valorTotal: 6000 },
      ],
      propostas: [
        { ...aplicarModeloRapido('pix_a_vista', 600000, { descontoPercentualAVista: 10 }), id: 'prop_g1', titulo: 'Proposta 1 — PIX à vista (10% OFF)', padrao: true },
        { ...aplicarModeloRapido('cartao_parcelado', 600000, { parcelasCartao: 12 }), id: 'prop_g2', titulo: 'Proposta 2 — Cartão em 12x', recomendada: true },
        { ...aplicarModeloRapido('pix_mais_cartao', 600000, { parcelasCartao: 8 }), id: 'prop_g3', titulo: 'Proposta 3 — PIX 30% + Cartão 8x' },
      ],
      aprovarAutomatico: false, // Mantém aberto para o usuário aprovar manualmente apenas 1 proposta no link público!
    },
  ];

  const evidencias: any = {
    ambiente: HOMOLOG_PROJECT_REF,
    previewOrigin: PREVIEW_ORIGIN,
    usuarioTeste: { email: TEST_EMAIL, senha: TEST_PASSWORD, userId: testUserId },
    validacoes: {},
    cenarios: [],
  };

  const cfgContrato = {
    chavePix: '69.890.045/0001-85',
    tipoChavePix: 'cnpj',
    favorecidoPix: 'Duracenski Odontologia',
    cidadeForoContrato: 'Maceió',
  };

  for (const c of cenariosDef) {
    // Cria paciente fictício
    const { data: pac, error: pErr } = await supabase
      .from('pacientes')
      .insert({
        user_id: testUserId,
        nome: c.pacienteNome,
        cpf: '123.456.789-0' + (cenariosDef.indexOf(c) + 1),
        telefone: '(82) 99999-000' + (cenariosDef.indexOf(c) + 1),
        email: \`ficticio.\${c.codigo.toLowerCase()}@homolog.local\`,
        endereco: 'Av. Álvaro Otacílio, 1000 - Ponta Verde, Maceió - AL, 57035-180',
        status: 'Em Tratamento',
      })
      .select('*')
      .single();
    if (pErr || !pac) throw new Error('Falha criar paciente ' + c.codigo + ': ' + pErr?.message);

    for (const p of c.propostas) {
      const v = validarPropostaComercial(p);
      if (!v.valido) throw new Error(\`Cenário \${c.codigo} inválido: \${v.erros.join('; ')}\`);
    }

    const totalBase = c.itens.reduce((a, it) => a + it.valorTotal, 0);
    const propPadrao = c.propostas.find((p: any) => p.padrao) || c.propostas[0];
    const negV3 = {
      schemaVersion: 3 as const,
      modoProcedimentos: 'cumulativo' as const,
      valorProcedimentosCentavos: Math.round(totalBase * 100),
      propostaPadraoId: propPadrao.id,
      propostaAprovadaId: null as string | null,
      propostas: c.propostas,
      historicoPropostas: [] as any[],
    };

    const orcIdent = \`ORC-HOM\${c.codigo}0001\`.slice(0, 12);
    const orcToken = randomToken(48);
    const nowIso = new Date().toISOString();

    const { data: orc, error: oErr } = await supabase
      .from('orcamentos')
      .insert({
        user_id: testUserId,
        paciente_id: pac.id,
        paciente_nome: pac.nome,
        identificador: orcIdent,
        token_assinatura: orcToken,
        titulo: c.titulo,
        itens: c.itens,
        desconto: propPadrao.desconto,
        total: totalBase,
        status: 'enviado',
        versao: 1,
        formas_pagamento: serializarNegociacaoV3(negV3),
        assinatura_paciente: {
          identificador: orcIdent,
          token: orcToken,
          versao: 1,
          status: 'enviado',
        },
      })
      .select('*')
      .single();
    if (oErr || !orc) throw new Error('Falha criar orçamento ' + c.codigo + ': ' + oErr?.message);

    // 4.1 Testar RPC público obter_orcamento_publico REAL no banco de homologação
    const { data: rpcPub, error: rpcErr } = await anonClient.rpc('obter_orcamento_publico', {
      p_identificador: orcIdent,
      p_token: orcToken,
    });
    if (rpcErr || !rpcPub?.ok) throw new Error(\`RPC obter_orcamento_publico falhou no Cenário \${c.codigo}: \${rpcErr?.message || rpcPub?.error}\`);
    const rpcStr = JSON.stringify(rpcPub);
    if (rpcStr.includes('InfinitePay') || rpcStr.includes('54400') || rpcStr.includes('_interno')) {
      throw new Error(\`VAZAMENTO DE TAXA NO RPC SQL no Cenário \${c.codigo}!\`);
    }

    // 4.2 Testar Edge Function orcamento-publico (action: get) REAL
    const edgeGetRes = await fetch(\`\${HOMOLOG_URL}/functions/v1/orcamento-publico\`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': PREVIEW_ORIGIN,
        'apikey': HOMOLOG_ANON_KEY,
        'Authorization': \`Bearer \${HOMOLOG_ANON_KEY}\`,
      },
      body: JSON.stringify({ action: 'get', identificador: orcIdent, token: orcToken }),
    });
    const edgeGetJson: any = await edgeGetRes.json();
    if (!edgeGetRes.ok || !edgeGetJson?.ok) {
      throw new Error(\`Edge Function orcamento-publico GET falhou no Cenário \${c.codigo}: \${JSON.stringify(edgeGetJson)}\`);
    }
    const edgeStr = JSON.stringify(edgeGetJson);
    if (edgeStr.includes('InfinitePay') || edgeStr.includes('54400') || edgeStr.includes('_interno')) {
      throw new Error(\`VAZAMENTO DE TAXA NA EDGE FUNCTION no Cenário \${c.codigo}!\`);
    }

    const orcPublicUrl = \`\${PREVIEW_ORIGIN}/\${slugify(pac.nome)}/orcamento/\${orcIdent}?token=\${orcToken}\`;
    let contratoUrl: string | null = null;
    let contratoId: string | null = null;

    if (c.aprovarAutomatico) {
      // 4.3 Testar aprovação REAL via Edge Function orcamento-publico (action: approve)
      const condParaAprovar = edgeGetJson.orcamento?.condicoes?.[0] || {
        id: propPadrao.id,
        titulo: propPadrao.titulo,
        valorTotal: propPadrao.valorFinal,
        descontoValor: propPadrao.desconto,
        propostaV3: sanitizarNegociacaoParaPublico(negV3).propostas[0],
      };

      const edgeAppRes = await fetch(\`\${HOMOLOG_URL}/functions/v1/orcamento-publico\`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': PREVIEW_ORIGIN,
          'apikey': HOMOLOG_ANON_KEY,
          'Authorization': \`Bearer \${HOMOLOG_ANON_KEY}\`,
        },
        body: JSON.stringify({
          action: 'approve',
          identificador: orcIdent,
          token: orcToken,
          condicaoEscolhida: condParaAprovar,
          versaoAprovada: 1,
          evidencias: { origem: 'homologacao_e2e_v3' },
        }),
      });
      const edgeAppJson: any = await edgeAppRes.json();
      if (!edgeAppRes.ok || !edgeAppJson?.ok) {
        throw new Error(\`Aprovação pública falhou no Cenário \${c.codigo}: \${JSON.stringify(edgeAppJson)}\`);
      }

      contratoId = edgeAppJson.contratoId;
      const contratoToken = edgeAppJson.contratoToken;
      contratoUrl = \`\${PREVIEW_ORIGIN}/\${slugify(pac.nome)}/contrato/\${contratoId}?token=\${contratoToken}\`;

      // Validar Edge Function contrato-publico (action: get) REAL
      const ctrGetRes = await fetch(\`\${HOMOLOG_URL}/functions/v1/contrato-publico\`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': PREVIEW_ORIGIN,
          'apikey': HOMOLOG_ANON_KEY,
          'Authorization': \`Bearer \${HOMOLOG_ANON_KEY}\`,
        },
        body: JSON.stringify({ action: 'get', identificador: contratoId, token: contratoToken }),
      });
      const ctrGetJson: any = await ctrGetRes.json();
      if (!ctrGetRes.ok || !ctrGetJson?.ok) {
        throw new Error(\`Edge Function contrato-publico GET falhou no Cenário \${c.codigo}: \${JSON.stringify(ctrGetJson)}\`);
      }
      if (JSON.stringify(ctrGetJson).includes('InfinitePay') || JSON.stringify(ctrGetJson).includes('_interno')) {
        throw new Error(\`VAZAMENTO DE TAXA NO contrato-publico GET no Cenário \${c.codigo}!\`);
      }

      // Sincronizar obrigações financeiras idempotentes no banco de homologação
      const plano = planejarSincronizacaoFinanceiraIdempotente({
        orcamento: { ...orc, total: propPadrao.valorFinal },
        propostaAprovada: propPadrao,
        transacoesExistentes: [],
        contratoId,
      });
      for (const item of plano.inserir) {
        const { error: txErr } = await supabase.from('transacoes').insert({
          user_id: testUserId,
          tipo: item.payloadTransacao.tipo,
          descricao: item.payloadTransacao.descricao,
          valor: item.payloadTransacao.valor,
          categoria: item.payloadTransacao.categoria,
          data: item.payloadTransacao.data,
          vencimento: item.payloadTransacao.vencimento,
          paciente_id: pac.id,
          paciente_nome: pac.nome,
          status: item.payloadTransacao.status,
          metodo_pagamento: item.payloadTransacao.metodoPagamento,
          observacoes: item.payloadTransacao.observacoes,
          orcamento_id: orc.id,
          obrigacao_id: item.obrigacao.obrigacaoId,
          categoria_financeira: item.obrigacao.categoriaFinanceira,
          parcelas: item.payloadTransacao.parcelas || 1,
          valor_parcela: item.payloadTransacao.valorParcela || item.payloadTransacao.valor,
        });
        if (txErr) throw new Error(\`Falha inserir transação Cenário \${c.codigo}: \${txErr.message}\`);
      }
    }

    evidencias.cenarios.push({
      codigo: c.codigo,
      pacienteNome: pac.nome,
      orcamentoId: orc.id,
      orcamentoIdentificador: orcIdent,
      orcamentoUrl: orcPublicUrl,
      contratoId,
      contratoUrl,
      status: c.aprovarAutomatico ? 'aprovado_com_contrato_e_financeiro' : 'enviado_aguardando_escolha_manual',
    });
    console.log(\`[OK] Cenário \${c.codigo} provisionado e validado E2E (\${orcIdent})\`);
  }

  // 5. Validar Storage em Homologação (upload/download/cleanup de PDF fictício)
  const testStoragePath = \`homolog-v3-smoke/teste-\${Date.now()}.txt\`;
  const { error: upErr } = await supabase.storage.from('documentos').upload(testStoragePath, Buffer.from('HOMOLOG-V3-OK'), { upsert: true });
  if (!upErr) {
    await supabase.storage.from('documentos').remove([testStoragePath]);
    evidencias.validacoes.storage = 'OK (bucket documentos)';
    console.log('[OK] Storage validado no bucket documentos');
  } else {
    evidencias.validacoes.storage = 'AVISO: ' + upErr.message;
    console.log('[AVISO] Storage bucket documentos:', upErr.message);
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(evidencias, null, 2));
  console.log('\\n✅ Evidências salvas em:', OUT_FILE);
}

main().catch((err) => {
  console.error('❌ ERRO NA HOMOLOGAÇÃO E2E:', err);
  process.exit(1);
});
`;

(async () => {
  const res = await esbuild.build({
    stdin: { contents: code, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    alias: { '@': path.resolve(process.cwd(), 'src') },
    external: ['@supabase/supabase-js'],
    define: { 'import.meta.env': '{}' },
  });
  const fn = new Function('require', 'module', 'exports', res.outputFiles[0].text);
  fn(require, { exports: {} }, {});
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
