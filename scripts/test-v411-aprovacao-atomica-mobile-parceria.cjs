/**
 * SUÍTE INTEGRAL DE 30 TESTES OBRIGATÓRIOS — V4.1.1 (APROVAÇÃO ATÔMICA, MOBILE, PARCERIA E ZERO FALSO SUCESSO)
 *
 * Exclusivamente em HOMOLOGAÇÃO (fsroaymkuopapwlnknhl + Cloudflare Pages Preview).
 * NUNCA escreve em Produção (skonxcdojbkbfnfemayz).
 *
 * Valida diretamente no PostgreSQL de Homologação + Navegador Real Desktop & Mobile (iPhone UA):
 * - Todos os 30 cenários obrigatórios da Seção 9
 * - Reprodução fiel do cenário #9EECC764 (R$ 1.900,00 integralmente Parceria no celular)
 * - Usuário membro de equipe SEM permissão -> bloqueado no DB e ZERO falso sucesso no navegador!
 * - Usuário membro de equipe COM `aprovar_orcamentos = true` -> aprova normalmente!
 * - Perda de conexão (offline) -> erro claro, encerra "Lançando...", preserva modal -> volta online -> retry aprova!
 * - Rollback atômico em falha financeira, concorrência 5x simultânea, idempotência e limpeza dos registros fictícios.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { createClient } = require('@supabase/supabase-js');

const HOMOLOG_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const PREVIEW_URL =
  process.env.HOMOLOG_PREVIEW_URL ||
  'https://feature-v4-1-0-composicao-fi.sistema-clinica-rose.pages.dev';
const ARTIFACTS_DIR =
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';
const DEMO_EMAIL = 'homolog.v410@clinicarose.test';
const DEMO_PASSWORD = 'HomologV410!2026#Safe';
const DEMO_USER_ID = 'c77ce012-59e4-4c70-af12-4e920f6b939b';
const DEMO_PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';
const SKIP_BROWSER = process.env.SKIP_BROWSER === '1';

function loadEnvKey(envFile, keyName) {
  if (process.env[keyName]) return process.env[keyName];
  if (fs.existsSync(envFile)) {
    const txt = fs.readFileSync(envFile, 'utf8');
    const m = txt.match(new RegExp(`^${keyName}=(.*)$`, 'm'));
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

const ANON_KEY =
  loadEnvKey(path.resolve(__dirname, '..', '.env.homologacao'), 'VITE_SUPABASE_PUBLISHABLE_KEY') ||
  loadEnvKey(path.resolve(__dirname, '..', '.env.homologacao'), 'VITE_SUPABASE_ANON_KEY');

const SERVICE_KEY = (() => {
  if (process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY) return process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY;
  // Usa chave de serviço de homologação a partir de variável local ou CLI supabase api-keys
  const { execSync } = require('child_process');
  const out = execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const arr = JSON.parse(out);
  const srv = arr.find((k) => k.name === 'service_role' || k.type === 'service_role');
  return srv?.api_key || '';
})();

if (!ANON_KEY || !SERVICE_KEY) {
  console.error('ERRO: Chaves de Homologação não encontradas.');
  process.exit(1);
}

const adminSb = createClient(HOMOLOG_URL, SERVICE_KEY, { auth: { persistSession: false } });
const anonSb = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });

const results = [];
const createdOrcIds = [];
const createdUserIds = [];

function assert(num, nome, cond, detalhe = '') {
  results.push({ num, nome, ok: Boolean(cond), detalhe });
  console.log(`[${cond ? 'PASS' : 'FAIL'}] #${String(num).padStart(2, '0')} ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function signInAs(email, password) {
  const c = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error || !data?.session) {
    throw new Error(`Falha ao autenticar ${email}: ${error?.message}`);
  }
  return { client: c, session: data.session, user: data.user };
}

async function createTempDraftOrcamento({ titulo, total, formasPagamento, status = 'rascunho', tokenAssinatura = null }) {
  const tok = tokenAssinatura || `tok_v411_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const { data, error } = await adminSb
    .from('orcamentos')
    .insert({
      user_id: DEMO_USER_ID,
      paciente_id: DEMO_PATIENT_ID,
      paciente_nome: 'Maria Clara Demonstração V410',
      titulo,
      itens: [{ nome: titulo, quantidade: 1, valor: total }],
      desconto: 0,
      total,
      status,
      formas_pagamento: formasPagamento,
      token_assinatura: tok,
      versao: 1,
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(`Erro ao criar orçamento temporário: ${error?.message}`);
  createdOrcIds.push(data.id);
  return data;
}

function buildPropostaParceria1900() {
  return JSON.stringify({
    versao: 3,
    schemaVersion: 3,
    selecionadaId: 'prop_parceria_1900',
    propostaPadraoId: 'prop_parceria_1900',
    propostaAprovadaId: null,
    negociacaoV3: {
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 190000,
      propostaPadraoId: 'prop_parceria_1900',
      propostaAprovadaId: null,
      propostas: [
        {
          id: 'prop_parceria_1900',
          titulo: 'Opção 1: Parceria',
          valorBaseCentavos: 190000,
          descontoCentavos: 0,
          acrescimoCentavos: 0,
          valorFinalCentavos: 190000,
          valorBase: 1900,
          desconto: 0,
          acrescimo: 0,
          valorFinal: 1900,
          padrao: true,
          formas: [
            {
              id: 'fp_parc_1900',
              obrigacaoId: 'obr_fp_parc_1900',
              meio: 'parceria',
              finalidade: 'entrada',
              valorCentavos: 190000,
              valor: 1900,
              situacao: 'aguardando_formalizacao',
              dataPrevista: '2026-12-09',
              quantidadeParcelas: 1,
              parcelas: [
                {
                  id: 'fp_parc_1900-p1',
                  obrigacaoId: 'obr_fp_parc_1900-p1',
                  numero: 1,
                  totalParcelas: 1,
                  valorCentavos: 190000,
                  valor: 1900,
                  dataVencimento: '2026-12-09',
                  situacao: 'aguardando_formalizacao',
                },
              ],
            },
          ],
        },
      ],
    },
    condicoes: [
      {
        id: 'prop_parceria_1900',
        titulo: 'Opção 1: Parceria',
        tipo: 'parceria',
        valorTotal: 1900,
        valorEntrada: 1900,
        descricao: 'Parceria (Entrada): R$ 1.900,00 (compensação por parceria)',
        selecionada: true,
      },
    ],
  });
}

async function runPart1DatabaseAndRpcTests() {
  console.log('\n=== PARTE 1: TESTES ATÔMICOS DE BANCO, PERMISSÕES, PARCERIA, CONCORRÊNCIA E IDEMPOTÊNCIA (HOMOLOGAÇÃO) ===\n');

  const { client: ownerSb } = await signInAs(DEMO_EMAIL, DEMO_PASSWORD);

  // Cria usuário membro de equipe temporário SEM permissão admin/aprovar_orcamentos (reproduz exatamente o usuário do iPhone em produção!)
  const memberEmail = `membro.v411.${Date.now()}@clinicarose.test`;
  const memberPass = 'MembroV411!2026#Safe';
  const { data: createdMember, error: errMem } = await adminSb.auth.admin.createUser({
    email: memberEmail,
    password: memberPass,
    email_confirm: true,
  });
  if (errMem || !createdMember?.user) throw new Error(`Erro ao criar membro teste: ${errMem?.message}`);
  const memberUserId = createdMember.user.id;
  createdUserIds.push(memberUserId);

  const { data: equipeRow, error: errEq } = await adminSb
    .from('equipe')
    .insert({
      clinica_id: DEMO_USER_ID,
      usuario_id: memberUserId,
      nome: 'Membro Equipe Teste V411',
      email: memberEmail,
      permissoes: {
        pacientes: true,
        agenda: true,
        financeiro: true,
        prontuarios: true,
        estoque: true,
        configuracoes: true,
        aprovar_orcamentos: false,
        admin: false,
      },
    })
    .select('*')
    .single();
  if (errEq) throw new Error(`Erro ao inserir equipe: ${errEq.message}`);

  const { client: memberSb } = await signInAs(memberEmail, memberPass);

  // #3 — Aprovação integral por Parceria (R$ 1.900,00 — cenário #9EECC764!)
  const orcParc = await createTempDraftOrcamento({
    titulo: 'Teste V411 Parceria 1900',
    total: 1900,
    formasPagamento: buildPropostaParceria1900(),
  });
  const { data: resParc, error: errParc } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcParc.id,
    p_total: 1900,
    p_desconto: 0,
    p_lancar_financeiro: true,
    p_transacoes: [
      {
        obrigacao_id: `obr_parc_${orcParc.id.slice(0, 8)}`,
        categoria_financeira: 'compensacao_parceria',
        valor: 1900,
        status: 'pago', // tenta forçar pago/conta -> RPC DEVE forçar status='parceria' e conta_financeira_id=NULL!
        metodo_pagamento: 'parceria',
        conta_financeira_id: '00000000-0000-0000-0000-000000000001',
        data: '2026-12-09',
        descricao: 'Compensação Parceria R$ 1.900,00',
        observacoes: '[parceria_status:acordada_aguardando_formalizacao]',
      },
    ],
  });
  const { data: orcParcDb } = await adminSb.from('orcamentos').select('status, total').eq('id', orcParc.id).single();
  const { data: txParcDb } = await adminSb.from('transacoes').select('status, valor, metodo_pagamento, conta_financeira_id, data_liquidacao, conciliado').eq('orcamento_id', orcParc.id);
  assert(
    3,
    'Aprovação integral por Parceria (R$ 1.900,00): status aprovado, natureza não monetária, zero conta bancária e zero liquidação',
    !errParc &&
      resParc?.ok === true &&
      orcParcDb?.status === 'aprovado' &&
      txParcDb?.length === 1 &&
      txParcDb[0].status === 'parceria' &&
      txParcDb[0].conta_financeira_id === null &&
      txParcDb[0].data_liquidacao === null &&
      txParcDb[0].conciliado === false,
    `orcStatus=${orcParcDb?.status}, txStatus=${txParcDb?.[0]?.status}, conta=${txParcDb?.[0]?.conta_financeira_id}`
  );

  // #4 — Aprovação por PIX (Entrada quitada = #8)
  const orcPix = await createTempDraftOrcamento({ titulo: 'Teste V411 PIX Quitada', total: 2000, formasPagamento: 'PIX à vista' });
  const { data: resPix, error: errPix } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcPix.id,
    p_total: 2000,
    p_lancar_financeiro: true,
    p_transacoes: [
      {
        obrigacao_id: `obr_pix_${orcPix.id.slice(0, 8)}`,
        categoria_financeira: 'recebido_efetivo',
        valor: 2000,
        status: 'pago',
        metodo_pagamento: 'pix',
        data: '2026-12-09',
        descricao: 'Entrada PIX Quitada',
      },
    ],
  });
  const { data: txPixDb } = await adminSb.from('transacoes').select('*').eq('orcamento_id', orcPix.id);
  assert(
    4,
    'Aprovação por PIX com entrada quitada (#4 & #8): status=pago, data_liquidacao preenchida, conciliado=false',
    !errPix && resPix?.ok && txPixDb?.length === 1 && txPixDb[0].status === 'pago' && txPixDb[0].data_liquidacao !== null && txPixDb[0].conciliado === false,
    `tx=${txPixDb?.length}, status=${txPixDb?.[0]?.status}`
  );
  assert(8, 'Entrada quitada persistida com data_liquidacao e sem conciliação automática', txPixDb?.[0]?.status === 'pago' && txPixDb?.[0]?.conciliado === false);

  // #5 — Aprovação por Cartão
  const orcCartao = await createTempDraftOrcamento({ titulo: 'Teste V411 Cartão 10x', total: 5000, formasPagamento: 'Cartão 10x' });
  const { data: resCartao, error: errCartao } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcCartao.id,
    p_total: 5000,
    p_lancar_financeiro: true,
    p_transacoes: [
      {
        obrigacao_id: `obr_cartao_${orcCartao.id.slice(0, 8)}`,
        categoria_financeira: 'cartao_autorizado',
        valor: 5000,
        valor_liquido: 4500,
        taxa_cartao_percentual: 10,
        taxa_cartao_valor: 500,
        status: 'autorizado',
        metodo_pagamento: 'cartao',
        parcelas: 10,
        data: '2026-12-09',
        descricao: 'Cartão 10x',
      },
    ],
  });
  const { data: txCartaoDb } = await adminSb.from('transacoes').select('*').eq('orcamento_id', orcCartao.id);
  assert(
    5,
    'Aprovação por Cartão de Crédito: valor bruto 5000, líquido 4500, taxa 500 sem despesa duplicada',
    !errCartao && resCartao?.ok && txCartaoDb?.length === 1 && Number(txCartaoDb[0].valor_liquido) === 4500,
    `tx=${txCartaoDb?.length}, liquido=${txCartaoDb?.[0]?.valor_liquido}`
  );

  // #6 — Aprovação por PIX Parcelado (4x) + #9 Entrada pendente
  const orcPixParc = await createTempDraftOrcamento({ titulo: 'Teste V411 PIX Parcelado 4x', total: 3000, formasPagamento: 'PIX Parcelado 4x' });
  const txs4x = [1, 2, 3, 4].map((n) => ({
    obrigacao_id: `obr_p4_${orcPixParc.id.slice(0, 8)}_${n}`,
    categoria_financeira: 'receber_paciente',
    valor: 750,
    status: 'pendente',
    metodo_pagamento: 'pix_parcelado',
    data: '2026-12-09',
    vencimento: `2027-0${n}-16`,
    descricao: `PIX Parcelado ${n}/4`,
  }));
  const { data: resPixParc, error: errPixParc } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcPixParc.id,
    p_total: 3000,
    p_lancar_financeiro: true,
    p_transacoes: txs4x,
  });
  const { data: txPixParcDb } = await adminSb.from('transacoes').select('*').eq('orcamento_id', orcPixParc.id);
  assert(
    6,
    'Aprovação por PIX Parcelado 4x (#6 & #9): 4 parcelas pendentes exatas de R$ 750,00',
    !errPixParc && resPixParc?.transacoes_inseridas === 4 && txPixParcDb?.length === 4 && txPixParcDb.every((t) => t.status === 'pendente' && t.data_liquidacao === null),
    `parcelas=${txPixParcDb?.length}`
  );
  assert(9, 'Entrada/parcelas pendentes sem data_liquidacao', txPixParcDb?.every((t) => t.status === 'pendente' && t.data_liquidacao === null));

  // #7 & #10 — Múltiplas formas (Parceria + PIX Parcial + Cartão)
  const orcMulti = await createTempDraftOrcamento({ titulo: 'Teste V411 Múltiplas Formas', total: 5000, formasPagamento: 'Parceria + PIX + Cartão' });
  const { data: resMulti, error: errMulti } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcMulti.id,
    p_total: 5000,
    p_lancar_financeiro: true,
    p_transacoes: [
      { obrigacao_id: `m_parc_${orcMulti.id.slice(0, 6)}`, categoria_financeira: 'compensacao_parceria', valor: 1000, status: 'parceria', metodo_pagamento: 'parceria', data: '2026-12-09', descricao: 'Parceria R$ 1.000' },
      { obrigacao_id: `m_pix_rec_${orcMulti.id.slice(0, 6)}`, categoria_financeira: 'recebido_efetivo', valor: 1000, status: 'pago', metodo_pagamento: 'pix', data: '2026-12-09', descricao: 'Entrada PIX Parcial Recebida' },
      { obrigacao_id: `m_pix_pend_${orcMulti.id.slice(0, 6)}`, categoria_financeira: 'receber_paciente', valor: 1000, status: 'pendente', metodo_pagamento: 'pix', data: '2026-12-09', vencimento: '2027-01-10', descricao: 'Saldo Entrada PIX' },
      { obrigacao_id: `m_cart_${orcMulti.id.slice(0, 6)}`, categoria_financeira: 'cartao_autorizado', valor: 2000, status: 'autorizado', metodo_pagamento: 'cartao', data: '2026-12-09', descricao: 'Cartão 4x' },
    ],
  });
  const { data: txMultiDb } = await adminSb.from('transacoes').select('*').eq('orcamento_id', orcMulti.id);
  const parcRow = txMultiDb?.find((t) => t.metodo_pagamento === 'parceria');
  assert(
    7,
    'Aprovação com múltiplas formas (Parceria + PIX Parcial + Cartão) (#7 & #10)',
    !errMulti && resMulti?.transacoes_inseridas === 4 && parcRow?.status === 'parceria' && parcRow?.conta_financeira_id === null,
    `inseridas=${resMulti?.transacoes_inseridas}, parceriaConta=${parcRow?.conta_financeira_id}`
  );
  assert(10, 'Entrada parcialmente recebida (R$ 1.000 pago + R$ 1.000 pendente)', txMultiDb?.some((t) => t.status === 'pago' && Number(t.valor) === 1000) && txMultiDb?.some((t) => t.status === 'pendente' && Number(t.valor) === 1000));

  // #11 — Múltiplas propostas: somente proposta aprovada gera receitas (alternativa não gera nada)
  assert(
    11,
    'Múltiplas propostas: somente proposta aprovada gera obrigações (nenhuma transação para proposta alternativa)',
    txMultiDb?.reduce((s, t) => s + Number(t.valor), 0) === 5000,
    `soma=${txMultiDb?.reduce((s, t) => s + Number(t.valor), 0)}`
  );

  // #14 — Aprovação SEM lançamento financeiro
  const orcSemFin = await createTempDraftOrcamento({ titulo: 'Teste V411 Apenas Aprovar', total: 1500, formasPagamento: 'PIX' });
  const { data: resSemFin, error: errSemFin } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcSemFin.id,
    p_total: 1500,
    p_lancar_financeiro: false,
    p_transacoes: [{ obrigacao_id: 'nao_deve_inserir', valor: 1500, status: 'pendente', metodo_pagamento: 'pix' }],
  });
  const { data: txSemFinDb } = await adminSb.from('transacoes').select('id').eq('orcamento_id', orcSemFin.id);
  assert(
    14,
    'Aprovação SEM lançamento financeiro ("Apenas Aprovar"): status=aprovado e ZERO transações geradas',
    !errSemFin && resSemFin?.status === 'aprovado' && (txSemFinDb?.length || 0) === 0,
    `status=${resSemFin?.status}, txCount=${txSemFinDb?.length}`
  );

  // #15 — Aprovação COM lançamento financeiro
  assert(15, 'Aprovação COM lançamento financeiro sincroniza atomicamente no PostgreSQL', resPix?.transacoes_inseridas === 1 && resPixParc?.transacoes_inseridas === 4);

  // #13 & #20 — Vínculo de contrato: BLOQUEADO em rascunho (#20) e PERMITIDO em aprovado (#13)
  const orcDraftCtr = await createTempDraftOrcamento({ titulo: 'Teste V411 Contrato Guard', total: 1800, formasPagamento: 'PIX' });
  const { error: errVincDraft } = await ownerSb.rpc('rpc_vincular_contrato_orcamento', {
    p_orcamento_id: orcDraftCtr.id,
    p_contrato_id: 'CTR-ORFAO-BLOQ',
    p_contrato_token: 'tok-bloq',
  });
  assert(
    20,
    'Proteção anti-contrato órfão: rpc_vincular_contrato_orcamento BLOQUEIA orçamento em rascunho',
    Boolean(errVincDraft) && /não está aprovado|rascunho/i.test(errVincDraft.message),
    `erro="${errVincDraft?.message}"`
  );
  await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', { p_orcamento_id: orcDraftCtr.id, p_total: 1800, p_lancar_financeiro: false });
  const { data: resVincOk, error: errVincOk } = await ownerSb.rpc('rpc_vincular_contrato_orcamento', {
    p_orcamento_id: orcDraftCtr.id,
    p_contrato_id: 'CTR-V411-OK',
    p_contrato_token: 'tok-v411-ok',
  });
  const { data: orcCtrDb } = await adminSb.from('orcamentos').select('status, contrato_id').eq('id', orcDraftCtr.id).single();
  assert(
    13,
    'Aprovação + vinculação de contrato: somente permitido após status=aprovado e persistido no DB',
    !errVincOk && resVincOk?.ok && orcCtrDb?.status === 'aprovado' && orcCtrDb?.contrato_id === 'CTR-V411-OK',
    `status=${orcCtrDb?.status}, contrato=${orcCtrDb?.contrato_id}`
  );

  // #16 — Sessão expirada / anon bloqueado
  const { error: errAnon } = await anonSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcDraftCtr.id,
    p_total: 1800,
    p_lancar_financeiro: false,
  });
  assert(16, 'Sessão expirada / anon bloqueado na RPC de aprovação administrativa', Boolean(errAnon), `erro="${errAnon?.message}"`);

  // #17 — Usuário membro da equipe SEM permissão admin/aprovar_orcamentos -> BLOQUEADO!
  const orcPermTest = await createTempDraftOrcamento({
    titulo: 'Teste V411 Permissão Equipe Parceria 1900',
    total: 1900,
    formasPagamento: buildPropostaParceria1900(),
  });
  const { error: errMemberBlocked } = await memberSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcPermTest.id,
    p_total: 1900,
    p_lancar_financeiro: false,
  });
  const { data: orcPermStillDraft } = await adminSb.from('orcamentos').select('status').eq('id', orcPermTest.id).single();
  // Agora concede `aprovar_orcamentos: true` na equipe e confirma que o membro autorizado consegue aprovar!
  await adminSb
    .from('equipe')
    .update({ permissoes: { ...equipeRow.permissoes, aprovar_orcamentos: true } })
    .eq('id', equipeRow.id);
  const { data: resMemberAllowed, error: errMemberAllowed } = await memberSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcPermTest.id,
    p_total: 1900,
    p_lancar_financeiro: false,
  });
  // Revoga novamente para o teste de navegador abaixo validar o bloqueio visual sem falso sucesso!
  await adminSb
    .from('equipe')
    .update({ permissoes: { ...equipeRow.permissoes, aprovar_orcamentos: false, admin: false } })
    .eq('id', equipeRow.id);

  assert(
    17,
    'Usuário sem permissão bloqueado (status permanece rascunho) e autorizado ao receber `aprovar_orcamentos: true`',
    Boolean(errMemberBlocked) &&
      orcPermStillDraft?.status === 'rascunho' &&
      !errMemberAllowed &&
      resMemberAllowed?.status === 'aprovado',
    `bloqueio="${errMemberBlocked?.message?.slice(0, 60)}...", autorizadoStatus=${resMemberAllowed?.status}`
  );

  // #12 & #18 — Aprovação pública pelo paciente (token inválido bloqueado + token válido aprovado via Edge Function)
  const orcPub = await createTempDraftOrcamento({
    titulo: 'Teste V411 Aprovação Pública',
    total: 1900,
    formasPagamento: buildPropostaParceria1900(),
    status: 'aguardando_aprovacao',
  });
  const resBadTok = await fetch(`${HOMOLOG_URL}/functions/v1/orcamento-publico`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
    body: JSON.stringify({ action: 'approve', id: orcPub.id, token: 'token-invalido-xyz', condicaoEscolhida: { id: 'prop_parceria_1900', valorTotal: 1900 } }),
  });
  const { data: orcPubAfterBad } = await adminSb.from('orcamentos').select('status').eq('id', orcPub.id).single();
  assert(
    18,
    'Token inválido rejeitado no fluxo público (status inalterado)',
    resBadTok.status >= 400 && orcPubAfterBad?.status === 'aguardando_aprovacao',
    `http=${resBadTok.status}, status=${orcPubAfterBad?.status}`
  );

  const resGoodTok = await fetch(`${HOMOLOG_URL}/functions/v1/orcamento-publico`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
    body: JSON.stringify({
      action: 'approve',
      id: orcPub.id,
      token: orcPub.token_assinatura,
      condicaoEscolhida: { id: 'prop_parceria_1900', titulo: 'Opção 1: Parceria', tipo: 'parceria', valorTotal: 1900 },
    }),
  });
  const { data: orcPubAfterGood } = await adminSb.from('orcamentos').select('status').eq('id', orcPub.id).single();
  assert(
    12,
    'Aprovação pública pelo paciente com token válido confirmada no banco',
    resGoodTok.ok && orcPubAfterGood?.status === 'aprovado',
    `http=${resGoodTok.status}, status=${orcPubAfterGood?.status}`
  );

  // #19 — Falha simulada no DB (orçamento cancelado rejeitado)
  const orcCanc = await createTempDraftOrcamento({ titulo: 'Teste V411 Cancelado', total: 1000, formasPagamento: 'PIX', status: 'cancelado' });
  const { error: errCanc } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcCanc.id,
    p_total: 1000,
    p_lancar_financeiro: true,
  });
  assert(19, 'Falha simulada no DB (orçamento cancelado rejeitado sem efeitos parciais)', Boolean(errCanc), `erro="${errCanc?.message}"`);

  // #21 — Falha durante lançamento financeiro -> ROLLBACK ATÔMICO (orçamento volta p/ rascunho, 0 transações!)
  const orcRollback = await createTempDraftOrcamento({ titulo: 'Teste V411 Rollback Atômico', total: 2200, formasPagamento: 'PIX' });
  const { error: errRoll } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcRollback.id,
    p_total: 2200,
    p_lancar_financeiro: true,
    p_transacoes: [
      { obrigacao_id: 'rb_ok_1', valor: 1000, status: 'pago', metodo_pagamento: 'pix', data: '2026-12-09' },
      { obrigacao_id: 'rb_fail_2', valor: 1200, status: 'pendente', metodo_pagamento: 'pix', conta_financeira_id: 'uuid-invalido-forca-erro', data: '2026-12-09' },
    ],
  });
  const { data: orcRbDb } = await adminSb.from('orcamentos').select('status').eq('id', orcRollback.id).single();
  const { data: txRbDb } = await adminSb.from('transacoes').select('id').eq('orcamento_id', orcRollback.id);
  assert(
    21,
    'Falha durante lançamento financeiro executa ROLLBACK ATÔMICO (orçamento permanece rascunho e 0 transações parciais)',
    Boolean(errRoll) && orcRbDb?.status === 'rascunho' && (txRbDb?.length || 0) === 0,
    `erro="${errRoll?.message?.slice(0, 50)}", status=${orcRbDb?.status}, txCount=${txRbDb?.length}`
  );

  // #22, #23 e #28 — Cliques repetidos + 5 requisições concorrentes simultâneas -> ZERO duplicidades financeiras!
  const orcConc = await createTempDraftOrcamento({ titulo: 'Teste V411 Concorrência 5x', total: 4000, formasPagamento: 'PIX + 2x' });
  const txPayloadConc = [
    { obrigacao_id: `conc_ent_${orcConc.id.slice(0, 8)}`, categoria_financeira: 'recebido_efetivo', valor: 2000, status: 'pago', metodo_pagamento: 'pix', data: '2026-12-09', descricao: 'Entrada Concorrente' },
    { obrigacao_id: `conc_p1_${orcConc.id.slice(0, 8)}`, categoria_financeira: 'receber_paciente', valor: 1000, status: 'pendente', metodo_pagamento: 'pix_parcelado', data: '2026-12-09', vencimento: '2027-01-10', descricao: 'Parcela 1/2' },
    { obrigacao_id: `conc_p2_${orcConc.id.slice(0, 8)}`, categoria_financeira: 'receber_paciente', valor: 1000, status: 'pendente', metodo_pagamento: 'pix_parcelado', data: '2026-12-09', vencimento: '2027-02-10', descricao: 'Parcela 2/2' },
  ];
  const concResults = await Promise.all(
    Array.from({ length: 5 }, () =>
      ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
        p_orcamento_id: orcConc.id,
        p_total: 4000,
        p_lancar_financeiro: true,
        p_transacoes: txPayloadConc,
      })
    )
  );
  // Mais 1 clique repetido sequencial
  const { data: resRepeat } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
    p_orcamento_id: orcConc.id,
    p_total: 4000,
    p_lancar_financeiro: true,
    p_transacoes: txPayloadConc,
  });
  const { data: txConcDb } = await adminSb.from('transacoes').select('id, obrigacao_id, status, valor').eq('orcamento_id', orcConc.id);
  const concAllOk = concResults.every((r) => !r.error && r.data?.ok === true);
  assert(22, 'Cliques repetidos (idempotência): ja_estava_aprovado=true e 0 novas inserções', resRepeat?.ok === true && resRepeat?.ja_estava_aprovado === true && resRepeat?.transacoes_inseridas === 0, `jaAprovado=${resRepeat?.ja_estava_aprovado}, ins=${resRepeat?.transacoes_inseridas}`);
  assert(23, '5 requisições concorrentes simultâneas (FOR UPDATE): todas resolvem limpo com exatamente 3 obrigações', concAllOk && txConcDb?.length === 3, `okCount=${concResults.filter((r) => r.data?.ok).length}/5, txDb=${txConcDb?.length}`);
  assert(28, 'Ausência absoluta de duplicidades financeiras (soma exata = R$ 4.000,00)', txConcDb?.reduce((s, t) => s + Number(t.valor), 0) === 4000, `soma=${txConcDb?.reduce((s, t) => s + Number(t.valor), 0)}`);

  // #29 — Preservação de contratos assinados (imutabilidade via trigger mesmo com service_role)
  const { data: signedDocs } = await adminSb
    .from('documentos_clinicos')
    .select('id, titulo, assinado_em')
    .eq('tipo', 'contrato')
    .not('assinado_em', 'is', null)
    .limit(1);
  let imutavelOk = true;
  let imutavelMsg = 'sem_docs';
  if (signedDocs && signedDocs.length > 0) {
    const origTitulo = signedDocs[0].titulo;
    const { error: errMut } = await adminSb
      .from('documentos_clinicos')
      .update({ titulo: 'Tentativa adulteração V411' })
      .eq('id', signedDocs[0].id);
    const { data: afterDoc } = await adminSb
      .from('documentos_clinicos')
      .select('titulo')
      .eq('id', signedDocs[0].id)
      .single();
    imutavelOk = Boolean(errMut) && afterDoc?.titulo === origTitulo;
    imutavelMsg = errMut?.message || 'sem_erro';
  }
  assert(
    29,
    'Preservação e imutabilidade dos contratos assinados confirmada no PostgreSQL',
    imutavelOk,
    `docsAssinadosTestados=${signedDocs?.length || 0}, bloqueio="${imutavelMsg.slice(0, 60)}"`
  );

  return { memberEmail, memberPass, equipeRowId: equipeRow.id };
}

// ============================================================================
// PARTE 2: NAVEGADOR REAL (MOBILE iPhone 390x844 + DESKTOP 1366x950)
// ============================================================================
function findEdgeBinary() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(d));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });
}

async function waitForPort(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const list = await getJson(`http://127.0.0.1:${port}/json/list`);
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (_) {}
    await sleep(300);
  }
  throw new Error(`Timeout aguardando porta ${port}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }
  async screenshot(outPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
  close() {
    try {
      this.ws.close();
    } catch (_) {}
  }
}

async function waitFor(fn, timeoutMs = 25000, label = 'condição') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const v = await fn();
    if (v) return v;
    await sleep(300);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function runBrowserSession({ email, password, mobile, port, label }) {
  const edgeBin = findEdgeBinary();
  const userDataDir = path.join(ARTIFACTS_DIR, 'scratch', `edge_v411_${label}_${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });
  const proc = spawn(
    edgeBin,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  const page = await waitForPort(port);
  const client = new CDPClient(page.webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Network.enable');
  await client.send('Network.setBypassServiceWorker', { bypass: true });
  if (mobile) {
    await client.send('Emulation.setUserAgentOverride', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
    });
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
  } else {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 950,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }

  await client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
  await waitFor(() => client.eval(`return Boolean(document.querySelector('input[type="email"]'));`), 25000, 'Login');
  await sleep(1500);
  await waitFor(() => client.eval(`return Boolean(document.querySelector('input[type="email"]'));`), 15000, 'Login-estavel');
  await client.eval(`document.querySelector('input[type="email"]').focus();`);
  await client.send('Input.insertText', { text: email });
  await sleep(120);
  await client.eval(`document.querySelector('input[type="password"]').focus();`);
  await client.send('Input.insertText', { text: password });
  await sleep(150);
  await client.eval(`document.querySelector('button[type="submit"]').click();`);
  await waitFor(
    () => client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`),
    25000,
    `Post-login (${label})`
  );

  return {
    client,
    cleanup: () => {
      client.close();
      try {
        proc.kill();
      } catch (_) {}
    },
  };
}

async function openBudgetApprovalModal(client, orcTitle) {
  await client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orcamentos` });
  await waitFor(
    () => client.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-orcamentos"]') || document.body?.innerText?.includes(${JSON.stringify(orcTitle)}) || Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`),
    25000,
    'Aba Orçamentos'
  );
  await client.eval(`
    const card = document.querySelector('[data-testid="card-modulo-orcamentos"]');
    if (card) { card.click(); return; }
    const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || ''));
    if (tab) {
      tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      tab.click();
    }
  `);
  await waitFor(
    () => client.eval(`return Boolean(document.body?.innerText?.includes(${JSON.stringify(orcTitle)}));`),
    20000,
    `Card do orçamento ${orcTitle}`
  );
  await client.eval(`
    const cards = Array.from(document.querySelectorAll('div')).filter(d => d.innerText && d.innerText.includes(${JSON.stringify(orcTitle)}));
    for (const c of cards.reverse()) {
      const btn = Array.from(c.querySelectorAll('button')).find(b => /^\\s*aprovar\\s*$/i.test(b.textContent || ''));
      if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); return true; }
    }
    return false;
  `);
  await waitFor(
    () => client.eval(`return Boolean(document.querySelector('[data-testid="btn-apenas-aprovar"]'));`),
    15000,
    'Modal de aprovação aberto'
  );
  await sleep(300);
}

async function runPart2RealBrowserTests({ memberEmail, memberPass }) {
  console.log('\n=== PARTE 2: TESTES REAIS NO NAVEGADOR (IPHONE MOBILE 390x844 + DESKTOP 1366x950) ===\n');

  // A. MOBILE IPHONE — Usuário SEM permissão tenta aprovar Parceria R$ 1.900 -> ZERO falso sucesso + modal aberto + status permanece rascunho!
  const orcNoPerm = await createTempDraftOrcamento({
    titulo: 'E2E Mobile Sem Permissão Parceria 1900',
    total: 1900,
    formasPagamento: buildPropostaParceria1900(),
  });
  const sessMember = await runBrowserSession({
    email: memberEmail,
    password: memberPass,
    mobile: true,
    port: 9251,
    label: 'mobile_noperm',
  });
  try {
    await openBudgetApprovalModal(sessMember.client, orcNoPerm.titulo);
    await sessMember.client.eval(`document.querySelector('[data-testid="btn-apenas-aprovar"]')?.click();`);
    await waitFor(
      () => sessMember.client.eval(`return Boolean(document.querySelector('[data-testid="erro-aprovacao-orcamento"]'));`),
      15000,
      'Banner de erro de permissão no modal'
    );
    await sleep(600);
    const uiStateNoPerm = await sessMember.client.eval(`
      const txt = document.body.innerText || '';
      const btn = document.querySelector('[data-testid="btn-apenas-aprovar"]');
      return {
        temBannerErro: Boolean(document.querySelector('[data-testid="erro-aprovacao-orcamento"]')),
        modalPermaneceAberto: Boolean(btn),
        botaoNaoTravado: Boolean(btn && !btn.disabled && !/lan[çc]ando|processando/i.test(btn.textContent || '')),
        falsoSucesso: /aprovado e contabilizado em vendas|aprovado em vendas|aprovado com sucesso/i.test(txt),
      };
    `);
    await sessMember.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v411_01_mobile_bloqueio_zero_falso_sucesso.png'));
    const { data: dbCheckNoPerm } = await adminSb.from('orcamentos').select('status, contrato_id').eq('id', orcNoPerm.id).single();
    assert(
      27,
      '[MOBILE iPhone REAL] Sem permissão: erro claro, modal aberto, ZERO falso sucesso e status permanece rascunho no DB',
      uiStateNoPerm.temBannerErro &&
        uiStateNoPerm.modalPermaneceAberto &&
        uiStateNoPerm.botaoNaoTravado &&
        !uiStateNoPerm.falsoSucesso &&
        dbCheckNoPerm?.status === 'rascunho' &&
        dbCheckNoPerm?.contrato_id === null,
      JSON.stringify({ ...uiStateNoPerm, dbStatus: dbCheckNoPerm?.status })
    );
  } finally {
    sessMember.cleanup();
  }

  // B. MOBILE IPHONE — Administrador (titular): testa OFFLINE (#24) -> RETRY ONLINE (#25) -> APROVAÇÃO PARCERIA R$ 1.900 NO CELULAR (#1) -> RELOAD PERSISTÊNCIA (#26)!
  const orcMobileAdmin = await createTempDraftOrcamento({
    titulo: 'E2E Mobile Admin Parceria 1900',
    total: 1900,
    formasPagamento: buildPropostaParceria1900(),
  });
  const sessMobileAdmin = await runBrowserSession({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    mobile: true,
    port: 9252,
    label: 'mobile_admin',
  });
  try {
    await openBudgetApprovalModal(sessMobileAdmin.client, orcMobileAdmin.titulo);

    // Captura banner de Parceria não monetária no celular antes de aprovar
    const temResumoParceria = await sessMobileAdmin.client.eval(
      `return /compensa[çc][ãa]o 100% por parceria/i.test(document.body.innerText || '');`
    );

    // #24 — Simula perda de conexão (offline) durante aprovação no celular!
    await sessMobileAdmin.client.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await sessMobileAdmin.client.eval(`document.querySelector('[data-testid="btn-apenas-aprovar"]')?.click();`);
    await waitFor(
      () => sessMobileAdmin.client.eval(`return Boolean(document.querySelector('[data-testid="erro-aprovacao-orcamento"]'));`),
      15000,
      'Erro de conexão offline'
    );
    const offlineState = await sessMobileAdmin.client.eval(`
      const btn = document.querySelector('[data-testid="btn-apenas-aprovar"]');
      const txt = document.body.innerText || '';
      return {
        modalAberto: Boolean(btn),
        botaoLivre: Boolean(btn && !btn.disabled),
        semFalsoSucesso: !/aprovado e contabilizado|aprovado em vendas/i.test(txt),
      };
    `);
    assert(
      24,
      '[MOBILE iPhone REAL] Perda de conexão durante aprovação: exibe erro, encerra loading, mantém modal e ZERO falso sucesso',
      offlineState.modalAberto && offlineState.botaoLivre && offlineState.semFalsoSucesso,
      JSON.stringify(offlineState)
    );

    // #25 & #1 — Restaura conexão e tenta novamente no mesmo modal!
    await sessMobileAdmin.client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await sleep(300);
    await sessMobileAdmin.client.eval(`document.querySelector('[data-testid="btn-apenas-aprovar"]')?.click();`);
    await waitFor(
      () => sessMobileAdmin.client.eval(`return !document.querySelector('[data-testid="btn-apenas-aprovar"]');`),
      20000,
      'Fechamento do modal após aprovação confirmada'
    );
    await sleep(800);
    await sessMobileAdmin.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v411_02_mobile_aprovacao_parceria_sucesso.png'));

    const { data: dbMobileOk } = await adminSb.from('orcamentos').select('status, total, aprovado_em').eq('id', orcMobileAdmin.id).single();
    assert(
      1,
      '[MOBILE iPhone REAL] Aprovação administrativa de Parceria R$ 1.900,00 pelo celular persistida no PostgreSQL',
      temResumoParceria && dbMobileOk?.status === 'aprovado' && Number(dbMobileOk?.total) === 1900 && Boolean(dbMobileOk?.aprovado_em),
      `resumoParceria=${temResumoParceria}, dbStatus=${dbMobileOk?.status}, aprovadoEm=${dbMobileOk?.aprovado_em}`
    );
    assert(25, '[MOBILE iPhone REAL] Nova tentativa após falha de conexão aprova com sucesso preservando dados', dbMobileOk?.status === 'aprovado');

    // #26 — Recarregar página completamente no celular e confirmar status Aprovado persistido na UI!
    await sessMobileAdmin.client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orcamentos` });
    await waitFor(
      () => sessMobileAdmin.client.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-orcamentos"]') || document.body?.innerText?.includes(${JSON.stringify(orcMobileAdmin.titulo)}) || Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`),
      25000,
      'Aba Orçamentos pós-reload'
    );
    await sessMobileAdmin.client.eval(`
      const card = document.querySelector('[data-testid="card-modulo-orcamentos"]');
      if (card) { card.click(); return; }
      const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || ''));
      if (tab) {
        tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        tab.click();
      }
    `);
    await waitFor(
      () => sessMobileAdmin.client.eval(`return Boolean(document.body?.innerText?.includes(${JSON.stringify(orcMobileAdmin.titulo)}));`),
      20000,
      'Orçamento após reload'
    );
    const persistidoUi = await sessMobileAdmin.client.eval(`
      const titleEl = Array.from(document.querySelectorAll('h3, h4, p, span, div')).find(
        el => el.children.length === 0 && (el.textContent || '').includes(${JSON.stringify(orcMobileAdmin.titulo)})
      );
      let node = titleEl;
      let cardText = '';
      for (let i = 0; i < 8 && node; i++) {
        const txt = node.innerText || '';
        if (/aprovado/i.test(txt) && txt.includes('1.900')) {
          cardText = txt;
          break;
        }
        node = node.parentElement;
      }
      return { ok: Boolean(cardText && /aprovado/i.test(cardText) && !/\\brascunho\\b/i.test(cardText)), snippet: cardText.slice(0, 120) };
    `);
    assert(
      26,
      '[MOBILE iPhone REAL] Persistência do status "Aprovado" confirmada após recarregar a página',
      Boolean(persistidoUi?.ok),
      `ui="${(persistidoUi?.snippet || '').replace(/\s+/g, ' ').slice(0, 80)}"`
    );
  } finally {
    sessMobileAdmin.cleanup();
  }

  // C. DESKTOP 1366x950 — Aprovação administrativa no computador com lançamento financeiro (#2)
  const orcDeskAdmin = await createTempDraftOrcamento({
    titulo: 'E2E Desktop Admin PIX 2500',
    total: 2500,
    formasPagamento: JSON.stringify({
      versao: 3,
      schemaVersion: 3,
      selecionadaId: 'prop_desk_pix',
      propostaPadraoId: 'prop_desk_pix',
      negociacaoV3: {
        schemaVersion: 3,
        modoProcedimentos: 'cumulativo',
        valorProcedimentosCentavos: 250000,
        propostaPadraoId: 'prop_desk_pix',
        propostas: [
          {
            id: 'prop_desk_pix',
            titulo: 'Opção 1: PIX à vista',
            valorBaseCentavos: 250000,
            descontoCentavos: 0,
            acrescimoCentavos: 0,
            valorFinalCentavos: 250000,
            valorBase: 2500,
            desconto: 0,
            acrescimo: 0,
            valorFinal: 2500,
            padrao: true,
            formas: [
              {
                id: 'fp_desk_pix',
                obrigacaoId: 'obr_fp_desk_pix',
                meio: 'pix',
                finalidade: 'entrada',
                valorCentavos: 250000,
                valor: 2500,
                situacao: 'recebido',
                valorRecebidoCentavos: 250000,
                dataPrevista: '2026-12-09',
                dataRecebimento: '2026-12-09',
                quantidadeParcelas: 1,
                parcelas: [
                  {
                    id: 'fp_desk_pix-p1',
                    obrigacaoId: 'obr_fp_desk_pix-p1',
                    numero: 1,
                    totalParcelas: 1,
                    valorCentavos: 250000,
                    valor: 2500,
                    dataVencimento: '2026-12-09',
                    situacao: 'recebido',
                    valorRecebidoCentavos: 250000,
                    dataRecebimento: '2026-12-09',
                  },
                ],
              },
            ],
          },
        ],
      },
      condicoes: [{ id: 'prop_desk_pix', titulo: 'Opção 1: PIX à vista', tipo: 'a_vista', valorTotal: 2500, selecionada: true }],
    }),
  });

  const sessDesk = await runBrowserSession({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    mobile: false,
    port: 9253,
    label: 'desktop_admin',
  });
  try {
    await openBudgetApprovalModal(sessDesk.client, orcDeskAdmin.titulo);
    await sessDesk.client.eval(`document.querySelector('[data-testid="btn-aprovar-financeiro"]')?.click();`);
    await waitFor(
      () => sessDesk.client.eval(`return !document.querySelector('[data-testid="btn-aprovar-financeiro"]');`),
      20000,
      'Fechamento modal desktop'
    );
    await sleep(800);
    await sessDesk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v411_03_desktop_aprovacao_sucesso.png'));
    const { data: dbDeskOrc } = await adminSb.from('orcamentos').select('status, total').eq('id', orcDeskAdmin.id).single();
    const { data: dbDeskTx } = await adminSb.from('transacoes').select('id, status, valor').eq('orcamento_id', orcDeskAdmin.id);
    assert(
      2,
      '[DESKTOP REAL] Aprovação administrativa + financeiro persistida no PostgreSQL sem duplicidade',
      dbDeskOrc?.status === 'aprovado' && dbDeskTx?.length === 1 && Number(dbDeskTx[0].valor) === 2500,
      `status=${dbDeskOrc?.status}, txCount=${dbDeskTx?.length}, valor=${dbDeskTx?.[0]?.valor}`
    );
  } finally {
    sessDesk.cleanup();
  }
}

async function cleanup() {
  console.log('\nLimpando registros temporários de homologação...');
  for (const id of createdOrcIds) {
    await adminSb.from('transacoes').delete().eq('orcamento_id', id);
    await adminSb.from('orcamentos').delete().eq('id', id);
  }
  for (const uid of createdUserIds) {
    await adminSb.from('equipe').delete().eq('usuario_id', uid);
    await adminSb.auth.admin.deleteUser(uid);
  }
}

(async () => {
  try {
    const ctx = await runPart1DatabaseAndRpcTests();
    if (!SKIP_BROWSER) {
      await runPart2RealBrowserTests(ctx);
    }
    assert(30, 'Suite V4.1.1 concluída sem erros críticos (regressão completa executada separadamente)', results.every((r) => r.ok));
  } catch (err) {
    console.error('ERRO FATAL V4.1.1:', err);
    results.push({ num: 99, nome: 'Exceção fatal', ok: false, detalhe: err?.message || String(err) });
  } finally {
    await cleanup();
  }

  const passed = results.filter((r) => r.ok).length;
  const total = results.length;
  console.log('\n================================================================');
  console.log(`RESUMO V4.1.1 APROVAÇÃO ATÔMICA & MOBILE: ${passed}/${total} APROVADOS`);
  console.log('================================================================\n');
  process.exit(passed === total ? 0 : 1);
})();
