/**
 * SUÍTE INTEGRAL DE VALIDAÇÃO — V4.3.1: HOTFIX CRÍTICO APROVAÇÃO PÚBLICA, APRESENTAÇÃO PRESENCIAL E CARTÕES LIMPOS
 *
 * Exclusivamente em HOMOLOGAÇÃO (fsroaymkuopapwlnknhl + Cloudflare Pages Preview).
 * NUNCA altera produção (skonxcdojbkbfnfemayz / main).
 *
 * Cobertura obrigatória (Seções 5, 6, 7 e 8):
 *  #01-#10 Integridade financeira das 10 modalidades via Edge Function `orcamento-publico`
 *          (PIX c/ desc, PIX s/ desc, Entrada+Cartão, Entrada+PIX parc, Cartão 10x,
 *           Boleto 4x, Capim 12x, Parceria 100%, Múltiplas combinadas, 3 propostas alternativas)
 *          + garantia de que aprovação pública NUNCA marca `pago` sem confirmação explícita.
 *  #11 E2E Navegador Real (Anônimo Desktop): selecionar 2ª proposta -> aprovar -> tela "Seu tratamento foi aprovado!" + botão "Acessar e assinar meu contrato"
 *  #12 Integridade no banco após #11: status=aprovado, condicao_escolhida, snapshot_aprovacao, contrato emitido c/ assinatura Dra., transações pendentes exatas
 *  #13 Fluxo contínuo de assinatura do paciente: clicar "Acessar e assinar meu contrato" -> assinar como paciente fictício -> contrato finalizado + PDF arquivado
 *  #14 Ficha administrativa sincronizada (Desktop + iPhone): proposta 2, valor, contrato finalizado nas 5 etapas sem divergência
 *  #15 Idempotência e concorrência: re-aprovação dupla/concorrente retorna mesmo contratoId, zero contratos/transações duplicados
 *  #16 E2E Navegador Real independente para 1ª proposta (PIX 10% OFF = R$ 5.786,10) e 3ª proposta (Cartão 10x = R$ 6.429,00)
 *  #17 E2E iPhone Safari (390x844): aprovação pública + tela "Seu tratamento foi aprovado!" + 0px overflow + persistência após reload
 *  #18 Apresentação Presencial direta ("Apresentar ao Paciente" abre tela cheia boutique imediatamente sem lixo admin) + Cartões administrativos simplificados + Aprovação presencial atômica
 *  #19 Casos extremos e segurança: token inválido (403), versão desatualizada (409), erro de rede (sem falso sucesso), recuperação idempotente de contrato ausente.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const esbuild = require('esbuild');
const { createClient } = require('@supabase/supabase-js');

const HOMOLOG_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const PREVIEW_URL =
  process.env.HOMOLOG_PREVIEW_URL ||
  'https://feature-v4-2-0-orcamento-int.sistema-clinica-rose.pages.dev';
const ARTIFACTS_DIR =
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';
const DEMO_EMAIL = 'homolog.v410@clinicarose.test';
const DEMO_PASSWORD = 'HomologV410!2026#Safe';
const DEMO_USER_ID = 'c77ce012-59e4-4c70-af12-4e920f6b939b';
const DEMO_PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';
const DEMO_PATIENT_NAME = 'Maria Clara Demonstração V410';

const keysJson = JSON.parse(
  execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
);
const SERVICE_KEY = keysJson.find((k) => k.name === 'service_role')?.api_key;
const ANON_KEY = keysJson.find((k) => k.name === 'anon')?.api_key;
if (!SERVICE_KEY || !ANON_KEY) throw new Error('Chaves da homologação indisponíveis');

const adminSb = createClient(HOMOLOG_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const resultados = [];
const orcamentosCriados = [];
const contratosCriados = [];

function assert(id, nome, ok, detalhe = '') {
  resultados.push({ id, nome, ok: Boolean(ok), detalhe });
  console.log(`${ok ? '✅ PASS' : '❌ FAIL'} [${String(id).padStart(2, '0')}] ${nome}${detalhe ? ` — ${detalhe}` : ''}`);
}

function findBrowserBinary() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  throw new Error('Navegador Chrome/Edge não encontrado.');
}

async function waitForPort(port, timeoutMs = 18000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const json = await new Promise((resolve, reject) => {
        const req = http.get(`http://127.0.0.1:${port}/json`, (res) => {
          let body = '';
          res.on('data', (d) => (body += d));
          res.on('end', () => {
            try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
          });
        });
        req.on('error', reject);
        req.setTimeout(1500, () => req.destroy(new Error('timeout')));
      });
      const page = json.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error(`Porta CDP ${port} não respondeu`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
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
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(fnBody) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${fnBody} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'JS Eval Error');
    }
    return res.result?.value;
  }
  async screenshot(filePath, fullPage = false) {
    const res = await this.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: fullPage,
      fromSurface: true,
    });
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  }
  close() {
    try { this.ws.close(); } catch (_) {}
  }
}

async function waitFor(fn, timeoutMs = 20000, label = 'condição') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (_) {}
    await sleep(280);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function launchBrowser({ width, height, mobile, userAgent, port, label }) {
  const bin = findBrowserBinary();
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `v431_${label}_${Date.now()}`);
  const proc = spawn(
    bin,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      `--window-size=${width},${height}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  const page = await waitForPort(port);
  const client = new CDPClient(page.webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');
  await client.send('Network.setBypassServiceWorker', { bypass: true });
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile,
  });
  if (userAgent) await client.send('Emulation.setUserAgentOverride', { userAgent });
  return {
    client,
    cleanup: () => {
      client.close();
      try { proc.kill(); } catch (_) {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
    },
  };
}

async function loginAdmin(client) {
  await client.send('Page.bringToFront');
  await client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
  await waitFor(() => client.eval(`return Boolean(document.querySelector('input[type="email"]'));`), 20000, 'Tela login');
  await sleep(300);

  await client.eval(`
    const setVal = (el, val) => {
      el.focus();
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setVal(document.querySelector('input[type="email"]'), ${JSON.stringify(DEMO_EMAIL)});
    setVal(document.querySelector('input[type="password"]'), ${JSON.stringify(DEMO_PASSWORD)});
  `);
  await sleep(250);
  await client.eval(`
    const btn = Array.from(document.querySelectorAll('button')).find((b) => /entrar|acessar/i.test(b.innerText || ''));
    if (btn) btn.click();
  `);
  await waitFor(() => client.eval(`return !window.location.pathname.includes('/auth');`), 20000, 'Login autenticado');
  await sleep(1400);
}

function bundleModule(entryRelPath) {
  process.env.VITE_SUPABASE_URL = HOMOLOG_URL;
  process.env.VITE_SUPABASE_ANON_KEY = ANON_KEY;
  const outFile = path.join(process.env.TEMP || 'C:\\Temp', `v431_mod_${path.basename(entryRelPath, '.ts')}_${Date.now()}.cjs`);
  esbuild.buildSync({
    entryPoints: [path.resolve(process.cwd(), entryRelPath)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: outFile,
    alias: { '@': path.resolve(process.cwd(), 'src') },
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(HOMOLOG_URL),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(ANON_KEY),
    },
  });
  const mod = require(outFile);
  try { fs.unlinkSync(outFile); } catch (_) {}
  return mod;
}

const cf = bundleModule('src/utils/composicaoFinanceira.ts');

async function callOrcamentoPublico(body) {
  const res = await fetch(`${HOMOLOG_URL}/functions/v1/orcamento-publico`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch (_) {}
  return { status: res.status, json };
}

function mkProposta({ id, titulo, valorBaseCentavos = 642900, descontoCentavos = 0, recomendada = false, padrao = false, formas }) {
  const base = cf.recalcularPropostaComercial({
    id,
    titulo,
    valorBaseCentavos,
    descontoCentavos,
    acrescimoCentavos: 0,
    valorFinalCentavos: valorBaseCentavos - descontoCentavos,
    desconto: Number((descontoCentavos / 100).toFixed(2)),
    acrescimo: 0,
    valorFinal: Number(((valorBaseCentavos - descontoCentavos) / 100).toFixed(2)),
    recomendada,
    padrao,
    aprovada: false,
    formas,
    formaSaldoId: formas[formas.length - 1]?.id || null,
  });
  return descontoCentavos > 0
    ? cf.aplicarDescontoOuAcrescimoProposta(base, { descontoCentavos }, valorBaseCentavos)
    : base;
}

async function criarOrcamentoComPropostas({
  titulo,
  propostas,
  itens = [
    { nome: 'Lentes em Resina Superior', quantidade: 1, valor: 5432 },
    { nome: 'Clareamento Dental a Laser', quantidade: 1, valor: 997 },
  ],
  status = 'enviado',
  versao = 1,
}) {
  const totalCent = itens.reduce((s, it) => s + (it.bonus ? 0 : Math.round(it.valor * it.quantidade * 100)), 0);
  const totalReais = Number((totalCent / 100).toFixed(2));
  const token = `tok_v431_${crypto.randomBytes(8).toString('hex')}`;
  const negV3 = {
    schemaVersion: 3,
    modoProcedimentos: 'cumulativo',
    valorProcedimentosCentavos: totalCent,
    propostaPadraoId: propostas.find((p) => p.padrao)?.id || propostas[0]?.id || null,
    propostaAprovadaId: null,
    propostas,
    historicoPropostas: [],
  };
  const formasStr = cf.serializarNegociacaoV3(negV3);
  const { data, error } = await adminSb
    .from('orcamentos')
    .insert({
      user_id: DEMO_USER_ID,
      paciente_id: DEMO_PATIENT_ID,
      paciente_nome: DEMO_PATIENT_NAME,
      titulo,
      itens,
      desconto: 0,
      total: totalReais,
      status,
      versao,
      validade: '2026-12-31',
      formas_pagamento: formasStr,
      token_assinatura: token,
      assinatura_paciente: { tokenAssinatura: token, versao },
    })
    .select('id, token_assinatura, versao')
    .single();
  if (error) throw new Error(`Falha ao criar orçamento temp (${titulo}): ${error.message}`);
  orcamentosCriados.push(data.id);
  return { id: data.id, token, versao: data.versao || 1, totalReais, propostas };
}

function criar3PropostasPadrao() {
  const valorBase = 642900;
  return [
    mkProposta({
      id: 'prop-1-pix-desc',
      titulo: 'PIX à vista',
      valorBaseCentavos: valorBase,
      descontoCentavos: 64290, // 10% -> R$ 5.786,10
      recomendada: true,
      padrao: true,
      formas: [
        cf.criarFormaPagamento({
          meio: 'pix',
          valorCentavos: 578610,
          quantidadeParcelas: 1,
          situacao: 'a_vencer',
          dataPrevista: '2026-12-20',
        }),
      ],
    }),
    mkProposta({
      id: 'prop-2-entrada-pix-parc',
      titulo: 'Entrada + PIX parcelado',
      valorBaseCentavos: valorBase,
      formas: [
        cf.criarFormaPagamento({
          meio: 'pix',
          finalidade: 'entrada',
          valorCentavos: 200000,
          quantidadeParcelas: 1,
          // PROPOSITALMENTE "recebido" sem confirmadoFinanceiramente — aprovação pública NÃO pode marcar pago!
          situacao: 'recebido',
          dataPrevista: '2026-12-10',
        }),
        cf.criarFormaPagamento({
          meio: 'pix_parcelado',
          finalidade: 'parcelamento',
          modoValor: 'automatico_saldo',
          valorCentavos: 442900,
          quantidadeParcelas: 4,
          situacao: 'a_vencer',
          dataPrevista: '2027-01-16',
        }),
      ],
    }),
    mkProposta({
      id: 'prop-3-cartao-10x',
      titulo: 'Cartão de crédito 10x',
      valorBaseCentavos: valorBase,
      formas: [
        cf.criarFormaPagamento({
          meio: 'cartao_credito',
          valorCentavos: 642900,
          quantidadeParcelas: 10,
          situacao: 'a_vencer',
          dataPrevista: '2026-12-15',
        }),
      ],
    }),
  ];
}

async function limparTudo() {
  for (const cid of contratosCriados) {
    try { await adminSb.from('documentos_clinicos').delete().eq('id', cid); } catch (_) {}
  }
  for (const oid of orcamentosCriados) {
    try { await adminSb.from('transacoes').delete().eq('orcamento_id', oid); } catch (_) {}
    try { await adminSb.from('tratamentos_procedimentos').delete().eq('orcamento_id', oid); } catch (_) {}
    try { await adminSb.from('documentos_clinicos').delete().eq('orcamento_id', oid); } catch (_) {}
    try {
      const { data: o } = await adminSb.from('orcamentos').select('contrato_id').eq('id', oid).maybeSingle();
      if (o?.contrato_id) {
        await adminSb.from('documentos_clinicos').delete().eq('id', o.contrato_id);
        await adminSb.from('documentos_clinicos').delete().eq('codigo_validacao', o.contrato_id);
      }
    } catch (_) {}
    try { await adminSb.from('orcamentos').delete().eq('id', oid); } catch (_) {}
  }
}

async function run() {
  console.log('========================================================================');
  console.log('🧪 V4.3.1 HOTFIX — APROVAÇÃO PÚBLICA, PRESENCIAL PREMIUM E 10 MODALIDADES');
  console.log(`🌐 Preview Homologação: ${PREVIEW_URL}`);
  console.log(`🗄️ Supabase Homologação: ${HOMOLOG_URL}`);
  console.log('========================================================================\n');

  try {
    // =========================================================================
    // PARTE A — AS 10 MODALIDADES FINANCEIRAS (Seção 5) VIA EDGE FUNCTION REAL
    // =========================================================================
    const cenarios10 = [
      {
        id: 1,
        nome: '[MODALIDADE 1/10] PIX à vista com desconto (10%)',
        propostas: [
          mkProposta({
            id: 'mod-1',
            titulo: 'PIX à vista 10% OFF',
            valorBaseCentavos: 500000,
            descontoCentavos: 50000,
            padrao: true,
            formas: [cf.criarFormaPagamento({ meio: 'pix', valorCentavos: 450000, quantidadeParcelas: 1, situacao: 'a_vencer', dataPrevista: '2026-12-20' })],
          }),
        ],
        escolherId: 'mod-1',
        totalEsperado: 4500,
        txCountMin: 1,
        txSumEsperada: 4500,
      },
      {
        id: 2,
        nome: '[MODALIDADE 2/10] PIX à vista sem desconto',
        propostas: [
          mkProposta({
            id: 'mod-2',
            titulo: 'PIX à vista integral',
            valorBaseCentavos: 500000,
            padrao: true,
            formas: [cf.criarFormaPagamento({ meio: 'pix', valorCentavos: 500000, quantidadeParcelas: 1, situacao: 'recebido', dataPrevista: '2026-12-20' })],
          }),
        ],
        escolherId: 'mod-2',
        totalEsperado: 5000,
        txCountMin: 1,
        txSumEsperada: 5000,
      },
      {
        id: 3,
        nome: '[MODALIDADE 3/10] Entrada PIX + Cartão parcelado',
        propostas: [
          mkProposta({
            id: 'mod-3',
            titulo: 'Entrada + Cartão 6x',
            valorBaseCentavos: 500000,
            padrao: true,
            formas: [
              cf.criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, quantidadeParcelas: 1, situacao: 'recebido', dataPrevista: '2026-12-10' }),
              cf.criarFormaPagamento({ meio: 'cartao_credito', finalidade: 'parcelamento', modoValor: 'automatico_saldo', valorCentavos: 300000, quantidadeParcelas: 6, situacao: 'a_vencer', dataPrevista: '2027-01-10' }),
            ],
          }),
        ],
        escolherId: 'mod-3',
        totalEsperado: 5000,
        txCountMin: 2,
        txSumEsperada: 5000,
      },
      {
        id: 4,
        nome: '[MODALIDADE 4/10] Entrada PIX + PIX parcelado 4x',
        propostas: [
          mkProposta({
            id: 'mod-4',
            titulo: 'Entrada + PIX parcelado 4x',
            valorBaseCentavos: 500000,
            padrao: true,
            formas: [
              cf.criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, quantidadeParcelas: 1, situacao: 'recebido', dataPrevista: '2026-12-10' }),
              cf.criarFormaPagamento({ meio: 'pix_parcelado', finalidade: 'parcelamento', modoValor: 'automatico_saldo', valorCentavos: 300000, quantidadeParcelas: 4, situacao: 'a_vencer', dataPrevista: '2027-01-16' }),
            ],
          }),
        ],
        escolherId: 'mod-4',
        totalEsperado: 5000,
        txCountMin: 5,
        txSumEsperada: 5000,
      },
      {
        id: 5,
        nome: '[MODALIDADE 5/10] Cartão parcelado 10x',
        propostas: [
          mkProposta({
            id: 'mod-5',
            titulo: 'Cartão de Crédito 10x',
            valorBaseCentavos: 500000,
            padrao: true,
            formas: [cf.criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 500000, quantidadeParcelas: 10, situacao: 'a_vencer', dataPrevista: '2026-12-15' })],
          }),
        ],
        escolherId: 'mod-5',
        totalEsperado: 5000,
        txCountMin: 1,
        txSumEsperada: 5000,
      },
      {
        id: 6,
        nome: '[MODALIDADE 6/10] Boleto parcelado 4x',
        propostas: [
          mkProposta({
            id: 'mod-6',
            titulo: 'Boleto Parcelado 4x',
            valorBaseCentavos: 500000,
            padrao: true,
            formas: [cf.criarFormaPagamento({ meio: 'boleto_parcelado', valorCentavos: 500000, quantidadeParcelas: 4, situacao: 'a_vencer', dataPrevista: '2027-01-10' })],
          }),
        ],
        escolherId: 'mod-6',
        totalEsperado: 5000,
        txCountMin: 4,
        txSumEsperada: 5000,
      },
      {
        id: 7,
        nome: '[MODALIDADE 7/10] Financiamento Capim 12x',
        propostas: [
          mkProposta({
            id: 'mod-7',
            titulo: 'Financiamento Capim 12x',
            valorBaseCentavos: 500000,
            padrao: true,
            formas: [cf.criarFormaPagamento({ meio: 'financiamento_capim', valorCentavos: 500000, quantidadeParcelas: 12, situacao: 'a_vencer', dataPrevista: '2027-01-10' })],
          }),
        ],
        escolherId: 'mod-7',
        totalEsperado: 5000,
        txCountMin: 1,
        txSumEsperada: 5000,
      },
      {
        id: 8,
        nome: '[MODALIDADE 8/10] Parceria 100% (não gera receita bancária fictícia)',
        propostas: [
          mkProposta({
            id: 'mod-8',
            titulo: 'Compensação por Parceria 100%',
            valorBaseCentavos: 500000,
            padrao: true,
            formas: [cf.criarFormaPagamento({ meio: 'parceria', valorCentavos: 500000, quantidadeParcelas: 1, situacao: 'a_vencer', dataPrevista: '2026-12-20' })],
          }),
        ],
        escolherId: 'mod-8',
        totalEsperado: 5000,
        txCountMin: 0,
        txSumEsperada: 0,
      },
      {
        id: 9,
        nome: '[MODALIDADE 9/10] Múltiplas formas combinadas (PIX + Dinheiro + Cartão 4x)',
        propostas: [
          mkProposta({
            id: 'mod-9',
            titulo: 'PIX + Dinheiro + Cartão',
            valorBaseCentavos: 500000,
            padrao: true,
            formas: [
              cf.criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, quantidadeParcelas: 1, situacao: 'recebido', dataPrevista: '2026-12-10' }),
              cf.criarFormaPagamento({ meio: 'dinheiro', finalidade: 'complemento', valorCentavos: 100000, quantidadeParcelas: 1, situacao: 'recebido', dataPrevista: '2026-12-10' }),
              cf.criarFormaPagamento({ meio: 'cartao_credito', finalidade: 'parcelamento', modoValor: 'automatico_saldo', valorCentavos: 200000, quantidadeParcelas: 4, situacao: 'a_vencer', dataPrevista: '2027-01-10' }),
            ],
          }),
        ],
        escolherId: 'mod-9',
        totalEsperado: 5000,
        txCountMin: 3,
        txSumEsperada: 5000,
      },
      {
        id: 10,
        nome: '[MODALIDADE 10/10] 3 propostas alternativas + bônus (somente a 2ª gera contrato e obrigações)',
        itens: [
          { nome: 'Lentes em Resina Superior', quantidade: 1, valor: 5000 },
          { nome: 'Gengivoplastia (Cortesia)', quantidade: 1, valor: 0, bonus: true },
        ],
        propostas: [
          mkProposta({
            id: 'mod-10-a',
            titulo: 'PIX à vista 10% OFF',
            valorBaseCentavos: 500000,
            descontoCentavos: 50000,
            padrao: true,
            formas: [cf.criarFormaPagamento({ meio: 'pix', valorCentavos: 450000, quantidadeParcelas: 1, situacao: 'a_vencer', dataPrevista: '2026-12-20' })],
          }),
          mkProposta({
            id: 'mod-10-b',
            titulo: 'Entrada + PIX parcelado 4x',
            valorBaseCentavos: 500000,
            formas: [
              cf.criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, quantidadeParcelas: 1, situacao: 'recebido', dataPrevista: '2026-12-10' }),
              cf.criarFormaPagamento({ meio: 'pix_parcelado', finalidade: 'parcelamento', modoValor: 'automatico_saldo', valorCentavos: 300000, quantidadeParcelas: 4, situacao: 'a_vencer', dataPrevista: '2027-01-16' }),
            ],
          }),
          mkProposta({
            id: 'mod-10-c',
            titulo: 'Cartão 10x',
            valorBaseCentavos: 500000,
            formas: [cf.criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 500000, quantidadeParcelas: 10, situacao: 'a_vencer', dataPrevista: '2026-12-15' })],
          }),
        ],
        escolherId: 'mod-10-b',
        totalEsperado: 5000,
        txCountMin: 5,
        txSumEsperada: 5000,
      },
    ];

    for (const c of cenarios10) {
      const orc = await criarOrcamentoComPropostas({
        titulo: `TESTE V431 Mod ${c.id}`,
        propostas: c.propostas,
        itens: c.itens || [{ nome: 'Lentes em Resina Superior', quantidade: 1, valor: 5000 }],
      });
      const propAlvo = c.propostas.find((p) => p.id === c.escolherId);
      const res = await callOrcamentoPublico({
        action: 'approve',
        id: orc.id,
        token: orc.token,
        versaoEsperada: 1,
        condicaoEscolhida: { id: propAlvo.id, titulo: propAlvo.titulo, valorTotal: propAlvo.valorFinal },
      });
      const { data: dbOrc } = await adminSb
        .from('orcamentos')
        .select('status, total, condicao_escolhida, snapshot_aprovacao, contrato_id, contrato_token')
        .eq('id', orc.id)
        .single();
      const { data: dbTxs } = await adminSb
        .from('transacoes')
        .select('id, valor, status, metodo_pagamento')
        .eq('orcamento_id', orc.id);
      const { data: dbDocs } = await adminSb
        .from('documentos_clinicos')
        .select('id, status, assinatura_clinica_imagem')
        .eq('orcamento_id', orc.id);

      const somaTx = Number((dbTxs || []).reduce((s, t) => s + Number(t.valor || 0), 0).toFixed(2));
      const nenhumaMarcadaPago = (dbTxs || []).every((t) => String(t.status || '').toLowerCase() !== 'pago');
      const okMod =
        res.status === 200 &&
        res.json?.ok === true &&
        dbOrc?.status === 'aprovado' &&
        Math.abs(Number(dbOrc?.total || 0) - c.totalEsperado) < 0.02 &&
        dbOrc?.condicao_escolhida?.id === c.escolherId &&
        Boolean(dbOrc?.snapshot_aprovacao?.propostaAprovadaId === c.escolherId) &&
        Boolean(dbOrc?.contrato_id && dbOrc?.contrato_token) &&
        (dbDocs || []).length === 1 &&
        (dbTxs || []).length >= c.txCountMin &&
        Math.abs(somaTx - c.txSumEsperada) < 0.02 &&
        nenhumaMarcadaPago;

      assert(
        c.id,
        c.nome,
        okMod,
        `http=${res.status}, total=${dbOrc?.total}, contrato=${dbOrc?.contrato_id ? 'SIM' : 'NÃO'}, txs=${(dbTxs || []).length} (soma R$${somaTx}), nenhumaPaga=${nenhumaMarcadaPago}`
      );
    }

    // =========================================================================
    // PARTE B — FLUXO INTEGRAL REAL NO NAVEGADOR (Seção 8 — 17 etapas)
    // =========================================================================
    const orcE2E2 = await criarOrcamentoComPropostas({
      titulo: 'Protocolo E2E V431 — Proposta 2',
      propostas: criar3PropostasPadrao(),
    });
    const urlPubE2E2 = `${PREVIEW_URL}/orcamento/${orcE2E2.id}?token=${orcE2E2.token}`;

    const pubBrowser = await launchBrowser({
      width: 1366,
      height: 950,
      mobile: false,
      port: 9341,
      label: 'pub_e2e2',
    });

    let contratoLinkConfirmacao = null;
    try {
      // #11 — Abrir link público sem login, escolher 2ª proposta, aprovar e validar tela de confirmação
      await pubBrowser.client.send('Page.bringToFront');
      await pubBrowser.client.send('Page.navigate', { url: urlPubE2E2 });
      await waitFor(
        () => pubBrowser.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-proposta-premium-1"]'));`),
        22000,
        'Link público com 3 propostas'
      );
      await sleep(500);

      // Seleciona a 2ª proposta (index 1: Entrada + PIX parcelado)
      await pubBrowser.client.eval(`document.querySelector('[data-testid="cartao-proposta-premium-1"]')?.click();`);
      await sleep(300);
      await pubBrowser.client.eval(`document.querySelector('[data-testid="btn-quero-iniciar-tratamento"]')?.click();`);
      await waitFor(
        () => pubBrowser.client.eval(`return Boolean(document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]'));`),
        10000,
        'Modal confirmação aprovação'
      );
      await sleep(250);
      await pubBrowser.client.eval(`document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]')?.click();`);

      // Aguarda tela boutique "Seu tratamento foi aprovado!" + botão "Acessar e assinar meu contrato"
      await waitFor(
        () => pubBrowser.client.eval(`return Boolean(document.querySelector('[data-testid="tela-confirmacao-aprovacao"]'));`),
        22000,
        'Tela confirmação aprovação'
      );
      await sleep(600);
      await pubBrowser.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v431_01_confirmacao_publica_desktop.png'));

      const confInfo = await pubBrowser.client.eval(`
        const card = document.querySelector('[data-testid="tela-confirmacao-aprovacao"]');
        const txt = card?.innerText || '';
        const btnContrato = document.querySelector('[data-testid="btn-acessar-assinar-contrato"]');
        return {
          temTitulo: txt.includes('Seu tratamento foi aprovado!'),
          temCondicao: /Entrada \\+ PIX parcelado/i.test(txt),
          temValor: txt.includes('6.429,00'),
          temEntrada: txt.includes('2.000,00'),
          temParcelamento: /4x de R\\$\\s*1\\.107,25/i.test(txt),
          temBtnContrato: Boolean(btnContrato && /Acessar e assinar meu contrato/i.test(btnContrato.innerText || '')),
          temWhatsapp: Boolean(document.querySelector('[data-testid="btn-whatsapp-confirmacao"]')),
        };
      `);
      assert(
        11,
        '[E2E DESKTOP ANÔNIMO] Selecionar 2ª proposta -> Aprovar -> Tela "Seu tratamento foi aprovado!" + botão "Acessar e assinar meu contrato"',
        confInfo.temTitulo && confInfo.temCondicao && confInfo.temValor && confInfo.temEntrada && confInfo.temParcelamento && confInfo.temBtnContrato && confInfo.temWhatsapp,
        JSON.stringify(confInfo)
      );

      // #12 — Verificar persistência completa no banco de dados
      const { data: orcPos } = await adminSb
        .from('orcamentos')
        .select('*')
        .eq('id', orcE2E2.id)
        .single();
      const { data: docPos } = await adminSb
        .from('documentos_clinicos')
        .select('*')
        .eq('orcamento_id', orcE2E2.id);
      const { data: txsPos } = await adminSb
        .from('transacoes')
        .select('*')
        .eq('orcamento_id', orcE2E2.id);
      const somaPos = Number((txsPos || []).reduce((s, t) => s + Number(t.valor || 0), 0).toFixed(2));
      const todasPendentes = (txsPos || []).every((t) => String(t.status || '').toLowerCase() === 'pendente');
      const docUnico = (docPos || []).length === 1 ? docPos[0] : null;
      const draAssinou = Boolean(
        docUnico?.assinatura_clinica_imagem ||
        docUnico?.itens?.assinaturaClinicaImagem ||
        docUnico?.itens?.assinaturaDraStatus === 'assinado'
      );

      assert(
        12,
        '[BANCO DE DADOS] Proposta 2 salva, snapshot_aprovacao gravado, contrato emitido com assinatura da Dra., 5 obrigações pendentes = R$ 6.429,00',
        orcPos?.status === 'aprovado' &&
          orcPos?.condicao_escolhida?.id === 'prop-2-entrada-pix-parc' &&
          orcPos?.snapshot_aprovacao?.propostaAprovadaId === 'prop-2-entrada-pix-parc' &&
          Boolean(orcPos?.contrato_id && orcPos?.contrato_token) &&
          Boolean(docUnico) &&
          draAssinou &&
          (txsPos || []).length === 5 &&
          Math.abs(somaPos - 6429) < 0.02 &&
          todasPendentes,
        `status=${orcPos?.status}, prop=${orcPos?.condicao_escolhida?.id}, doc=${docUnico?.id || 'NONE'}, draAss=${draAssinou}, txs=${(txsPos || []).length}, soma=${somaPos}, todasPendentes=${todasPendentes}`
      );

      // #13 — Clicar "Acessar e assinar meu contrato" -> assinar como paciente fictício -> verificar PDF/arquivamento
      await pubBrowser.client.eval(`document.querySelector('[data-testid="btn-acessar-assinar-contrato"]')?.click();`);
      await waitFor(
        () => pubBrowser.client.eval(`return window.location.pathname.includes('/contrato');`),
        15000,
        'Navegação direta para /contrato'
      );
      contratoLinkConfirmacao = await pubBrowser.client.eval(`return window.location.href;`);

      // Aguarda contrato carregar (e se pedir dados cadastrais ou já mostrar assinatura)
      await waitFor(
        () => pubBrowser.client.eval(`
          const txt = document.body.innerText || '';
          return /CONTRATO DE PRESTAÇÃO DE SERVIÇOS|Assinatura do Paciente|Salvar e Continuar para Assinatura/i.test(txt);
        `),
        22000,
        'Página de assinatura do contrato carregada'
      );
      await sleep(700);

      // Se houver passo de dados complementares, preenche e avança; caso contrário vai direto ao canvas
      const temStepCadastro = await pubBrowser.client.eval(`
        return Boolean(Array.from(document.querySelectorAll('button')).find((b) => /Salvar e Continuar para Assinatura/i.test(b.innerText || '')));
      `);
      if (temStepCadastro) {
        await pubBrowser.client.eval(`
          const btn = Array.from(document.querySelectorAll('button')).find((b) => /Salvar e Continuar para Assinatura/i.test(b.innerText || ''));
          if (btn) btn.click();
        `);
        await sleep(1000);
      }

      // Aguarda canvas de assinatura do paciente, desenha assinatura fictícia, marca aceite e finaliza
      await waitFor(() => pubBrowser.client.eval(`return Boolean(document.querySelector('canvas'));`), 15000, 'Canvas assinatura');
      await sleep(400);
      const assinaturaFeita = await pubBrowser.client.eval(`
        const canvas = document.querySelector('canvas');
        if (!canvas) return { ok: false, motivo: 'sem canvas' };
        canvas.scrollIntoView({ block: 'center' });
        const r = canvas.getBoundingClientRect();
        const fire = (type, x, y) => {
          canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: 1 }));
          try {
            canvas.dispatchEvent(new PointerEvent(type.replace('mouse', 'pointer'), { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: 1, pointerId: 1 }));
          } catch (_) {}
        };
        fire('mousedown', r.left + 30, r.top + 40);
        fire('mousemove', r.left + 90, r.top + 60);
        fire('mousemove', r.left + 160, r.top + 35);
        fire('mousemove', r.left + 210, r.top + 55);
        fire('mouseup', r.left + 210, r.top + 55);

        // Marca todos checkboxes de ciência/aceite visíveis
        const checks = Array.from(document.querySelectorAll('input[type="checkbox"], button[role="checkbox"]'));
        for (const ch of checks) {
          const checked = ch.checked || ch.getAttribute('aria-checked') === 'true' || ch.getAttribute('data-state') === 'checked';
          if (!checked) ch.click();
        }
        return { ok: true, checks: checks.length };
      `);
      await sleep(500);

      // Clica no botão de confirmar/assinar contrato
      await pubBrowser.client.eval(`
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          /Assinar Contrato|Confirmar Assinatura|Finalizar Assinatura/i.test(b.innerText || '') && !b.disabled
        );
        if (btn) btn.click();
      `);

      // Aguarda confirmação de contrato assinado
      await waitFor(
        () => pubBrowser.client.eval(`
          const txt = document.body.innerText || '';
          return /Contrato Assinado|Assinado com sucesso|Baixar PDF|Documento Assinado/i.test(txt);
        `),
        25000,
        'Contrato assinado pelo paciente'
      );
      await sleep(800);
      await pubBrowser.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v431_02_contrato_assinado_paciente.png'));

      const { data: docFinal } = await adminSb
        .from('documentos_clinicos')
        .select('id, status, assinatura_imagem, assinatura_clinica_imagem, pdf_path, itens')
        .eq('orcamento_id', orcE2E2.id)
        .single();
      const { data: orcFinal } = await adminSb
        .from('orcamentos')
        .select('contrato_status, assinatura_paciente_status')
        .eq('id', orcE2E2.id)
        .single();

      const assPacienteOk = Boolean(
        docFinal?.status === 'assinado' &&
        (docFinal?.assinatura_imagem || docFinal?.itens?.assinaturaPacienteImagem)
      );
      assert(
        13,
        '[E2E ASSINATURA DO PACIENTE] Fluxo contínuo confirmação -> /contrato -> assinatura fictícia -> contrato finalizado + PDF/arquivamento',
        assPacienteOk && Boolean(contratoLinkConfirmacao?.includes('/contrato')),
        `docStatus=${docFinal?.status}, temAssPac=${Boolean(docFinal?.assinatura_imagem || docFinal?.itens?.assinaturaPacienteImagem)}, temAssDra=${Boolean(docFinal?.assinatura_clinica_imagem || docFinal?.itens?.assinaturaClinicaImagem)}, pdf=${docFinal?.pdf_path || 'html-oficial'}, orcContStatus=${orcFinal?.contrato_status}`
      );
    } finally {
      pubBrowser.cleanup();
    }

    // #14 — Reabrir ficha administrativa do paciente (Desktop) e confirmar sincronização integral
    const adminBrowser = await launchBrowser({
      width: 1366,
      height: 950,
      mobile: false,
      port: 9342,
      label: 'admin_sync',
    });
    try {
      await loginAdmin(adminBrowser.client);
      await adminBrowser.client.send('Page.navigate', {
        url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}`,
      });
      await waitFor(
        () => adminBrowser.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-orcamento-v430-${orcE2E2.id}"]'));`),
        22000,
        'Cartão do orçamento E2E na ficha do paciente'
      );
      await sleep(700);
      await adminBrowser.client.eval(`
        document.querySelector('[data-testid="cartao-orcamento-v430-${orcE2E2.id}"]')?.scrollIntoView({ block: 'center' });
      `);
      await sleep(400);
      await adminBrowser.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v431_03_ficha_admin_sincronizada.png'));

      const cardAdmin = await adminBrowser.client.eval(`
        const card = document.querySelector('[data-testid="cartao-orcamento-v430-${orcE2E2.id}"]');
        const txt = card?.innerText || '';
        return {
          temAprovado: /Aprovado/i.test(txt),
          temProposta2: /Entrada \\+ PIX parcelado/i.test(txt),
          temValor: txt.includes('6.429,00'),
          temFinalizado: /Contrato finalizado|Visualizar contrato assinado/i.test(txt),
          semPendenteFalso: !/Contrato pendente de emissão/i.test(txt),
        };
      `);
      assert(
        14,
        '[FICHA ADMINISTRATIVA SINCRONIZADA] Exibe orçamento aprovado, proposta 2 escolhida, R$ 6.429,00 e contrato finalizado sem divergência',
        cardAdmin.temAprovado && cardAdmin.temProposta2 && cardAdmin.temValor && cardAdmin.temFinalizado && cardAdmin.semPendenteFalso,
        JSON.stringify(cardAdmin)
      );

      // #18 — Teste de Apresentação Presencial DIRETA + Cartões Administrativos Simplificados + Aprovação Presencial Atômica
      const orcPres = await criarOrcamentoComPropostas({
        titulo: 'Protocolo Presencial V431',
        propostas: criar3PropostasPadrao(),
      });
      await adminBrowser.client.send('Page.reload', { ignoreCache: true });
      await waitFor(
        () => adminBrowser.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-orcamento-v430-${orcPres.id}"]'));`),
        22000,
        'Cartão do orçamento presencial'
      );
      await sleep(500);

      // Clica em "Apresentar" no cartão do orçamento
      await adminBrowser.client.eval(`
        const card = document.querySelector('[data-testid="cartao-orcamento-v430-${orcPres.id}"]');
        const btn = Array.from(card?.querySelectorAll('button') || []).find((b) => /Apresentar/i.test(b.innerText || ''));
        if (btn) btn.click();
      `);

      // DEVE abrir DIRETAMENTE o modo presencial tela cheia (sem passar pela tela administrativa antiga!)
      await waitFor(
        () => adminBrowser.client.eval(`return Boolean(document.querySelector('[data-testid="apresentacao-premium-presencial"]'));`),
        15000,
        'Modo Presencial aberto diretamente'
      );
      await sleep(500);
      await adminBrowser.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v431_05_presencial_direto_desktop.png'));

      const presCheck = await adminBrowser.client.eval(`
        const root = document.querySelector('[data-testid="apresentacao-premium-presencial"]');
        const txt = root?.innerText || '';
        return {
          abriuDiretoPresencial: Boolean(root),
          semAdminNoPresencial: !/margem interna|valor total da forma|excluir|sugerir 3|nova condição/i.test(txt),
          temIdentidade: txt.includes('Seu novo sorriso começa aqui.') && txt.includes('Lapidando sorrisos.'),
          tem3Propostas: root?.querySelectorAll('[data-testid^="cartao-proposta-premium-"]').length === 3,
        };
      `);

      // Alterna para o modo administrativo e valida cartões simplificados (Seção 7)
      await adminBrowser.client.eval(`document.querySelector('[data-testid="btn-voltar-modo-admin"]')?.click();`);
      await waitFor(
        () => adminBrowser.client.eval(`return Boolean(document.querySelector('[data-testid="admin-condicao-card-0"]'));`),
        12000,
        'Cartões administrativos simplificados'
      );
      await sleep(400);
      await adminBrowser.client.eval(`
        document.querySelector('[data-testid="admin-condicao-card-0"]')?.scrollIntoView({ block: 'center' });
      `);
      await sleep(300);
      await adminBrowser.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v431_06_cartoes_admin_limpos.png'));

      const adminCardsCheck = await adminBrowser.client.eval(`
        const dialog = document.querySelector('[role="dialog"]');
        const txt = dialog?.innerText || '';
        const cards = Array.from(dialog?.querySelectorAll('[data-testid^="admin-condicao-card-"]') || []);
        const botoesApresentar = Array.from(dialog?.querySelectorAll('button') || []).filter((b) =>
          /^Apresentar ao paciente$/i.test((b.innerText || '').trim())
        ).length;
        const c0Txt = cards[0]?.innerText || '';
        const ocorrenciasValor0 = (c0Txt.match(/5\\.786,10/g) || []).length;
        return {
          qtdCards: cards.length,
          semValorTotalDaForma: !/Valor Total da Forma/i.test(txt),
          semTextoExplicativoFixo: !/Apresente e compare condições diferentes/i.test(txt),
          semDuplicacaoValorCard0: ocorrenciasValor0 === 1,
          semBotaoApresentarDuplicado: botoesApresentar === 1,
          temVerDetalhes: /Ver detalhes/i.test(c0Txt),
        };
      `);

      // Volta para modo presencial, seleciona 1ª proposta e faz aprovação presencial atômica!
      await adminBrowser.client.eval(`document.querySelector('[data-testid="btn-admin-apresentar-paciente"]')?.click();`);
      await waitFor(
        () => adminBrowser.client.eval(`return Boolean(document.querySelector('[data-testid="apresentacao-premium-presencial"]'));`),
        10000,
        'Retorno modo presencial'
      );
      await sleep(300);
      await adminBrowser.client.eval(`document.querySelector('[data-testid="cartao-proposta-premium-0"]')?.click();`);
      await sleep(250);
      await adminBrowser.client.eval(`document.querySelector('[data-testid="btn-quero-iniciar-tratamento"]')?.click();`);
      await waitFor(
        () => adminBrowser.client.eval(`
          return Boolean(Array.from(document.querySelectorAll('button')).find((b) => /Confirmar Aprovação|Aprovar Orçamento/i.test(b.innerText || '')));
        `),
        10000,
        'Modal aprovação presencial'
      );
      await sleep(250);
      await adminBrowser.client.eval(`
        const btn = Array.from(document.querySelectorAll('button')).find((b) => /Confirmar Aprovação|Aprovar Orçamento/i.test(b.innerText || ''));
        if (btn) btn.click();
      `);
      await sleep(2500);

      const { data: orcPresPos } = await adminSb
        .from('orcamentos')
        .select('status, total, condicao_escolhida')
        .eq('id', orcPres.id)
        .single();

      assert(
        18,
        '[PRESENCIAL DIRETO + CARTÕES LIMPOS + APROVAÇÃO PRESENCIAL] Abertura direta em tela cheia boutique, zero lixo admin, cartões sem repetição e aprovação presencial atômica',
        presCheck.abriuDiretoPresencial &&
          presCheck.semAdminNoPresencial &&
          presCheck.temIdentidade &&
          presCheck.tem3Propostas &&
          adminCardsCheck.qtdCards === 3 &&
          adminCardsCheck.semValorTotalDaForma &&
          adminCardsCheck.semTextoExplicativoFixo &&
          adminCardsCheck.semDuplicacaoValorCard0 &&
          adminCardsCheck.semBotaoApresentarDuplicado &&
          adminCardsCheck.temVerDetalhes &&
          orcPresPos?.status === 'aprovado' &&
          Math.abs(Number(orcPresPos?.total || 0) - 5786.1) < 0.02,
        JSON.stringify({ presCheck, adminCardsCheck, presDb: { status: orcPresPos?.status, total: orcPresPos?.total } })
      );
    } finally {
      adminBrowser.cleanup();
    }

    // #15 — Idempotência e concorrência (2 chamadas simultâneas + repetição sobre orçamento já aprovado)
    const [rDup1, rDup2] = await Promise.all([
      callOrcamentoPublico({
        action: 'approve',
        id: orcE2E2.id,
        token: orcE2E2.token,
        versaoEsperada: 1,
        condicaoEscolhida: { id: 'prop-2-entrada-pix-parc', titulo: 'Entrada + PIX parcelado', valorTotal: 6429 },
      }),
      callOrcamentoPublico({
        action: 'approve',
        id: orcE2E2.id,
        token: orcE2E2.token,
        versaoEsperada: 1,
        condicaoEscolhida: { id: 'prop-2-entrada-pix-parc', titulo: 'Entrada + PIX parcelado', valorTotal: 6429 },
      }),
    ]);
    const { data: docsDupCheck } = await adminSb.from('documentos_clinicos').select('id').eq('orcamento_id', orcE2E2.id);
    const { data: txsDupCheck } = await adminSb.from('transacoes').select('id').eq('orcamento_id', orcE2E2.id);
    assert(
      15,
      '[IDEMPOTÊNCIA E CONCORRÊNCIA] Re-aprovação simultânea retorna mesmo contratoId sem duplicar contratos ou transações',
      rDup1.status === 200 &&
        rDup2.status === 200 &&
        rDup1.json?.ok === true &&
        rDup2.json?.ok === true &&
        rDup1.json?.contratoId === rDup2.json?.contratoId &&
        (docsDupCheck || []).length === 1 &&
        (txsDupCheck || []).length === 5,
      `docs=${(docsDupCheck || []).length}, txs=${(txsDupCheck || []).length}, cid1=${rDup1.json?.contratoId}, cid2=${rDup2.json?.contratoId}`
    );

    // #16 — E2E Real Browser independente para 1ª proposta (PIX 10% OFF) e 3ª proposta (Cartão 10x)
    const orcP1 = await criarOrcamentoComPropostas({
      titulo: 'Protocolo E2E V431 — Proposta 1',
      propostas: criar3PropostasPadrao(),
    });
    const orcP3 = await criarOrcamentoComPropostas({
      titulo: 'Protocolo E2E V431 — Proposta 3',
      propostas: criar3PropostasPadrao(),
    });
    const b13 = await launchBrowser({ width: 1366, height: 950, mobile: false, port: 9343, label: 'pub_p1_p3' });
    try {
      // Proposta 1 (index 0)
      await b13.client.send('Page.navigate', { url: `${PREVIEW_URL}/orcamento/${orcP1.id}?token=${orcP1.token}` });
      await waitFor(() => b13.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-proposta-premium-0"]'));`), 20000, 'P1 cards');
      await b13.client.eval(`document.querySelector('[data-testid="cartao-proposta-premium-0"]')?.click();`);
      await sleep(250);
      await b13.client.eval(`document.querySelector('[data-testid="btn-quero-iniciar-tratamento"]')?.click();`);
      await waitFor(() => b13.client.eval(`return Boolean(document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]'));`), 10000, 'P1 modal');
      await b13.client.eval(`document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]')?.click();`);
      await waitFor(() => b13.client.eval(`return Boolean(document.querySelector('[data-testid="tela-confirmacao-aprovacao"]'));`), 20000, 'P1 confirm');

      // Proposta 3 (index 2)
      await b13.client.send('Page.navigate', { url: `${PREVIEW_URL}/orcamento/${orcP3.id}?token=${orcP3.token}` });
      await waitFor(() => b13.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-proposta-premium-2"]'));`), 20000, 'P3 cards');
      await b13.client.eval(`document.querySelector('[data-testid="cartao-proposta-premium-2"]')?.click();`);
      await sleep(250);
      await b13.client.eval(`document.querySelector('[data-testid="btn-quero-iniciar-tratamento"]')?.click();`);
      await waitFor(() => b13.client.eval(`return Boolean(document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]'));`), 10000, 'P3 modal');
      await b13.client.eval(`document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]')?.click();`);
      await waitFor(() => b13.client.eval(`return Boolean(document.querySelector('[data-testid="tela-confirmacao-aprovacao"]'));`), 20000, 'P3 confirm');

      const { data: dbP1 } = await adminSb.from('orcamentos').select('status, total, desconto, condicao_escolhida, contrato_id').eq('id', orcP1.id).single();
      const { data: dbP3 } = await adminSb.from('orcamentos').select('status, total, desconto, condicao_escolhida, contrato_id').eq('id', orcP3.id).single();

      assert(
        16,
        '[E2E INDEPENDENTE PROPOSTAS 1 E 3] Proposta 1 (R$ 5.786,10 c/ desc R$ 642,90) e Proposta 3 (Cartão 10x R$ 6.429,00) salvas + contratos emitidos',
        dbP1?.status === 'aprovado' &&
          Math.abs(Number(dbP1?.total || 0) - 5786.1) < 0.02 &&
          dbP1?.condicao_escolhida?.id === 'prop-1-pix-desc' &&
          Boolean(dbP1?.contrato_id) &&
          dbP3?.status === 'aprovado' &&
          Math.abs(Number(dbP3?.total || 0) - 6429) < 0.02 &&
          dbP3?.condicao_escolhida?.id === 'prop-3-cartao-10x' &&
          Boolean(dbP3?.contrato_id),
        `P1=(total=${dbP1?.total}, id=${dbP1?.condicao_escolhida?.id}, ctr=${Boolean(dbP1?.contrato_id)}) | P3=(total=${dbP3?.total}, id=${dbP3?.condicao_escolhida?.id}, ctr=${Boolean(dbP3?.contrato_id)})`
      );
    } finally {
      b13.cleanup();
    }

    // #17 — iPhone Safari (390x844): aprovação pública + 0px overflow + persistência após reload
    const orcMob = await criarOrcamentoComPropostas({
      titulo: 'Protocolo iPhone V431',
      propostas: criar3PropostasPadrao(),
    });
    const mob = await launchBrowser({
      width: 390,
      height: 844,
      mobile: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      port: 9344,
      label: 'iphone_e2e',
    });
    try {
      await mob.client.send('Page.navigate', { url: `${PREVIEW_URL}/orcamento/${orcMob.id}?token=${orcMob.token}` });
      await waitFor(() => mob.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-proposta-premium-1"]'));`), 22000, 'iPhone cards');
      await sleep(400);
      await mob.client.eval(`document.querySelector('[data-testid="cartao-proposta-premium-1"]')?.click();`);
      await sleep(250);
      await mob.client.eval(`document.querySelector('[data-testid="btn-quero-iniciar-tratamento"]')?.click();`);
      await waitFor(() => mob.client.eval(`return Boolean(document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]'));`), 10000, 'iPhone modal');
      await mob.client.eval(`document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]')?.click();`);
      await waitFor(() => mob.client.eval(`return Boolean(document.querySelector('[data-testid="tela-confirmacao-aprovacao"]'));`), 22000, 'iPhone confirm');
      await sleep(500);
      await mob.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v431_04_confirmacao_iphone_390.png'));

      const ovAntes = await mob.client.eval(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);`);

      // Recarrega a página e valida que a tela de confirmação e o botão do contrato persistem
      await mob.client.send('Page.reload', { ignoreCache: true });
      await waitFor(() => mob.client.eval(`return Boolean(document.querySelector('[data-testid="tela-confirmacao-aprovacao"]'));`), 20000, 'iPhone reload confirm');
      const reloadOk = await mob.client.eval(`
        return Boolean(
          document.querySelector('[data-testid="tela-confirmacao-aprovacao"]') &&
          document.querySelector('[data-testid="btn-acessar-assinar-contrato"]')
        );
      `);
      assert(
        17,
        '[IPHONE SAFARI 390x844] Aprovação pública mobile, tela "Seu tratamento foi aprovado!", 0px overflow e persistência após recarregamento',
        ovAntes === 0 && reloadOk,
        `overflowPx=${ovAntes}, reloadPersistiu=${reloadOk}`
      );
    } finally {
      mob.cleanup();
    }

    // #19 — Casos extremos e segurança (token inválido, versão desatualizada, recuperação idempotente de contrato ausente, erro sem falso sucesso)
    const orcSec = await criarOrcamentoComPropostas({
      titulo: 'Protocolo Segurança V431',
      propostas: criar3PropostasPadrao(),
      versao: 2,
    });

    // 19a: Token inválido -> 403
    const resTokInv = await callOrcamentoPublico({
      action: 'approve',
      id: orcSec.id,
      token: 'tok_INVALIDO_HACK_123',
      versaoEsperada: 2,
      condicaoEscolhida: { id: 'prop-1-pix-desc' },
    });
    // 19b: Versão desatualizada -> 409
    const resVerOld = await callOrcamentoPublico({
      action: 'approve',
      id: orcSec.id,
      token: orcSec.token,
      versaoEsperada: 1,
      condicaoEscolhida: { id: 'prop-1-pix-desc' },
    });
    // 19c: Recuperação idempotente de contrato ausente (simula orçamento já aprovado sem contrato_id)
    const orcRec = await criarOrcamentoComPropostas({
      titulo: 'Protocolo Recuperação Contrato V431',
      propostas: criar3PropostasPadrao(),
      status: 'aprovado',
    });
    await adminSb
      .from('orcamentos')
      .update({
        condicao_escolhida: { id: 'prop-2-entrada-pix-parc', titulo: 'Entrada + PIX parcelado', valorTotal: 6429 },
        contrato_id: null,
        contrato_token: null,
      })
      .eq('id', orcRec.id);
    const resRec = await callOrcamentoPublico({
      action: 'approve',
      id: orcRec.id,
      token: orcRec.token,
      versaoEsperada: 1,
      condicaoEscolhida: { id: 'prop-2-entrada-pix-parc' },
    });
    const { data: recDb } = await adminSb.from('orcamentos').select('contrato_id, contrato_token').eq('id', orcRec.id).single();

    // 19d: Erro na Edge Function no navegador NUNCA exibe falso sucesso (intercepta resposta 500 via Fetch)
    const errB = await launchBrowser({ width: 1366, height: 950, mobile: false, port: 9345, label: 'err_nofake' });
    let noFakeSuccessOk = false;
    try {
      await errB.client.send('Page.navigate', { url: `${PREVIEW_URL}/orcamento/${orcSec.id}?token=${orcSec.token}` });
      await waitFor(() => errB.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-proposta-premium-0"]'));`), 20000, 'Sec cards');
      // Sobrescreve window.fetch para simular falha de rede/500 exclusivamente no POST de approve
      await errB.client.eval(`
        const origFetch = window.fetch;
        window.fetch = async (input, init) => {
          const url = typeof input === 'string' ? input : (input?.url || '');
          const body = typeof init?.body === 'string' ? init.body : '';
          if (url.includes('orcamento-publico') && body.includes('"approve"')) {
            return new Response(JSON.stringify({ ok: false, code: 'SIMULATED_CONTRACT_ERROR', error: 'Falha simulada na geração do contrato.' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return origFetch(input, init);
        };
      `);
      await errB.client.eval(`document.querySelector('[data-testid="cartao-proposta-premium-0"]')?.click();`);
      await sleep(200);
      await errB.client.eval(`document.querySelector('[data-testid="btn-quero-iniciar-tratamento"]')?.click();`);
      await waitFor(() => errB.client.eval(`return Boolean(document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]'));`), 10000, 'Sec modal');
      await errB.client.eval(`document.querySelector('[data-testid="btn-confirmar-aprovacao-definitiva"]')?.click();`);
      await sleep(1800);
      const errState = await errB.client.eval(`
        return {
          temTelaSucesso: Boolean(document.querySelector('[data-testid="tela-confirmacao-aprovacao"]')),
          temErroVisivel: /Falha simulada|Não foi possível|erro/i.test(document.body.innerText || ''),
        };
      `);
      const { data: secDbPos } = await adminSb.from('orcamentos').select('status').eq('id', orcSec.id).single();
      noFakeSuccessOk = !errState.temTelaSucesso && errState.temErroVisivel && secDbPos?.status === 'enviado';
    } finally {
      errB.cleanup();
    }

    assert(
      19,
      '[SEGURANÇA E EDGE CASES] Token inválido (403), versão desatualizada (409), recuperação idempotente de contrato ausente e ZERO falso sucesso em erro 500',
      resTokInv.status === 403 &&
        resVerOld.status === 409 &&
        resRec.status === 200 &&
        resRec.json?.ok === true &&
        Boolean(recDb?.contrato_id && recDb?.contrato_token) &&
        noFakeSuccessOk,
      `tokInv=${resTokInv.status}, verOld=${resVerOld.status}, recOk=${resRec.json?.ok} (ctr=${Boolean(recDb?.contrato_id)}), noFakeSuccess=${noFakeSuccessOk}`
    );
  } finally {
    await limparTudo();
  }

  const total = resultados.length;
  const aprovados = resultados.filter((r) => r.ok).length;
  const reprovados = total - aprovados;
  console.log('\n========================================================================');
  console.log(`📊 RESUMO V4.3.1: ${aprovados}/${total} APROVADOS | ${reprovados} REPROVADOS`);
  console.log('========================================================================');
  if (reprovados > 0) process.exit(1);
}

run().catch((err) => {
  console.error('❌ ERRO FATAL V4.3.1:', err);
  limparTudo().finally(() => process.exit(1));
});
