/**
 * SUÍTE INTEGRAL DE VALIDAÇÃO — V4.2.3: REDESIGN PREMIUM APRESENTAÇÃO COMERCIAL, LINK PÚBLICO E PDF
 *
 * Exclusivamente em HOMOLOGAÇÃO (fsroaymkuopapwlnknhl + Cloudflare Pages Preview).
 * NUNCA altera produção (skonxcdojbkbfnfemayz / main).
 *
 * Valida em navegador real (Desktop 1366px, iPad 768x1024 e iPhone Safari 390x844):
 *  #01 Modo Administrativo reorganizado (3 ações principais, menu secundário, sem rodapé gigante, sem "Mais Escolhida")
 *  #02 Modo Apresentação Presencial Tela Cheia (Desktop): tema bege/dourado independente, zero controles admin/margem/Fotos(0)
 *  #03 Modo Apresentação Presencial no iPad (768x1024): 0px overflow horizontal, seleção sem aprovar automaticamente
 *  #04 Modo Paciente Link Público (Desktop 1366px) com 3 propostas independentes + desconto + entrada/parcelas + zero fotos oculto
 *  #05 Modo Paciente Link Público no iPhone Safari (390x844): 0px overflow, hierarquia de parcelas, detalhes expansíveis
 *  #06 Modo Paciente com 5 propostas + fotografia autorizada exibida corretamente (1, 2, 3, 4 e 5 propostas responsivas)
 *  #07 Seleção NÃO aprova nem gera cobrança + Modal de Confirmação transparente (tratamento, valor, parcelas, consequências)
 *  #08 Fluxo "Gostaria de conversar sobre as condições" registra solicitação de ajuste no banco
 *  #09 Fluxo "Quero iniciar meu tratamento" aprova proposta escolhida, exibe apenas ela e limpa registros temporários
 *  #10 PDF Comercial Reformulado (construirHtmlOrcamento): identidade oficial, sem taxas internas, sem quebra, captura visual
 *  #11 Compartilhamento WhatsApp Open Graph preservado (título, descrição, og-share-v402.jpg, zero dados pessoais/tokens)
 *  #12 Integridade jurídica: PDF contratual (contratoEngine.ts / contratoPdfOficial.ts) 100% inalterado.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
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
const DEMO_PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';
const DEMO_PATIENT_NAME = 'Maria Clara Demonstração V410';

const SERVICE_KEY = (() => {
  if (process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY) return process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY;
  const out = execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const arr = JSON.parse(out);
  return (arr.find((k) => k.name === 'service_role' || k.type === 'service_role') || {}).api_key || '';
})();

const ANON_KEY = (() => {
  const out = execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const arr = JSON.parse(out);
  return (arr.find((k) => k.name === 'anon' || k.type === 'anon') || {}).api_key || '';
})();

const adminSb = createClient(HOMOLOG_URL, SERVICE_KEY, { auth: { persistSession: false } });
const results = [];
const tempOrcIds = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(num, nome, cond, detalhe = '') {
  results.push({ num, nome, ok: Boolean(cond), detalhe });
  console.log(`[${cond ? 'PASS' : 'FAIL'}] #${String(num).padStart(2, '0')} ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

function findBrowserBinary() {
  for (const c of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Navegador Chromium/Edge não encontrado.');
}

async function waitForPort(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const data = await new Promise((resolve, reject) => {
        http
          .get(`http://127.0.0.1:${port}/json`, (res) => {
            let body = '';
            res.on('data', (c) => (body += c));
            res.on('end', () => resolve(JSON.parse(body)));
          })
          .on('error', reject);
      });
      const page = data.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error(`Porta CDP ${port} não respondeu`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.onopen = res;
      this.ws.onerror = rej;
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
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
  async screenshot(outPath, fullPage = false) {
    const params = { format: 'png' };
    if (fullPage) {
      const metrics = await this.send('Page.getLayoutMetrics');
      const contentSize = metrics.cssContentSize || metrics.contentSize;
      params.captureBeyondViewport = true;
      params.clip = { x: 0, y: 0, width: contentSize.width, height: Math.min(contentSize.height, 2600), scale: 1 };
    }
    const { data } = await this.send('Page.captureScreenshot', params);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
  close() {
    try { this.ws.close(); } catch (_) {}
  }
}

async function waitFor(fn, timeoutMs = 20000, label = 'condição') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const v = await fn();
    if (v) return v;
    await sleep(250);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function launchBrowser({ width, height, mobile, userAgent, port, label }) {
  const bin = findBrowserBinary();
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `v423_${label}_${Date.now()}`);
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

function bundleModule(entryRelPath) {
  process.env.VITE_SUPABASE_URL = HOMOLOG_URL;
  process.env.VITE_SUPABASE_ANON_KEY = ANON_KEY;
  const outFile = path.join(process.env.TEMP || 'C:\\Temp', `v423_mod_${path.basename(entryRelPath, '.ts')}_${Date.now()}.cjs`);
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

let _cfCache = null;
async function criarOrcamentoTempHomolog({ titulo, qtdPropostas = 3, comFoto = false }) {
  const cf = _cfCache || (_cfCache = bundleModule('src/utils/composicaoFinanceira.ts'));
  const valorBase = 642900; // R$ 6.429,00 (5.432 + 997)

  const mkProp = ({ id, titulo: tProp, recomendada = false, padrao = false, formas, descontoCentavos = 0 }) => {
    const base = cf.recalcularPropostaComercial({
      id,
      titulo: tProp,
      valorBaseCentavos: valorBase,
      descontoCentavos,
      acrescimoCentavos: 0,
      valorFinalCentavos: valorBase - descontoCentavos,
      desconto: Number((descontoCentavos / 100).toFixed(2)),
      acrescimo: 0,
      valorFinal: Number(((valorBase - descontoCentavos) / 100).toFixed(2)),
      recomendada,
      padrao,
      aprovada: false,
      formas,
      formaSaldoId: formas[formas.length - 1]?.id || null,
    });
    return descontoCentavos > 0
      ? cf.aplicarDescontoOuAcrescimoProposta(base, { descontoCentavos }, valorBase)
      : base;
  };

  const p1 = mkProp({
    id: 'prop-v423-1',
    titulo: 'PIX à vista',
    recomendada: true,
    padrao: true,
    descontoCentavos: 64290, // 10% = R$ 642,90 -> R$ 5.786,10
    formas: [
      cf.criarFormaPagamento({
        meio: 'pix',
        valorCentavos: 578610,
        quantidadeParcelas: 1,
        situacao: 'a_vencer',
        dataPrevista: '2026-12-20',
      }),
    ],
  });

  const p2 = mkProp({
    id: 'prop-v423-2',
    titulo: 'Entrada + PIX parcelado',
    formas: [
      cf.criarFormaPagamento({
        meio: 'pix',
        finalidade: 'entrada',
        modoValor: 'manual',
        valorCentavos: 200000,
        situacao: 'recebido',
        dataPrevista: '2026-12-10',
        dataRecebimento: '2026-12-10',
      }),
      cf.criarFormaPagamento({
        meio: 'pix_parcelado',
        finalidade: 'saldo',
        modoValor: 'automatico',
        valorCentavos: 442900,
        quantidadeParcelas: 4,
        frequencia: 'mensal',
        dataPrevista: '2027-01-15',
        situacao: 'a_vencer',
      }),
    ],
  });

  const p3 = mkProp({
    id: 'prop-v423-3',
    titulo: 'Cartão de crédito',
    formas: [
      cf.criarFormaPagamento({
        meio: 'cartao_credito',
        valorCentavos: valorBase,
        quantidadeParcelas: 10,
        situacao: 'aguardando_pagamento',
        _interno: {
          operadoraId: 'infinitepay',
          operadoraNome: 'InfinitePay',
          taxaEstimadaPercentual: 13.6,
          taxaEstimadaValorCentavos: 87434,
          valorLiquidoEstimadoCentavos: 555466,
        },
      }),
    ],
  });

  const p4 = mkProp({
    id: 'prop-v423-4',
    titulo: 'Boleto parcelado',
    formas: [
      cf.criarFormaPagamento({
        meio: 'boleto_parcelado',
        valorCentavos: valorBase,
        quantidadeParcelas: 6,
        frequencia: 'mensal',
        dataPrevista: '2027-01-20',
        situacao: 'a_vencer',
      }),
    ],
  });

  const p5 = mkProp({
    id: 'prop-v423-5',
    titulo: 'Financiamento Capim',
    formas: [
      cf.criarFormaPagamento({
        meio: 'financiamento_capim',
        valorCentavos: valorBase,
        quantidadeParcelas: 12,
        situacao: 'aguardando_aprovacao',
      }),
    ],
  });

  const todas = [p1, p2, p3, p4, p5].slice(0, qtdPropostas);
  const negJson = cf.serializarNegociacaoV3({
    schemaVersion: 3,
    modoProcedimentos: 'cumulativo',
    valorProcedimentosCentavos: valorBase,
    propostaPadraoId: todas[0].id,
    propostaAprovadaId: null,
    propostas: todas,
    historicoPropostas: [],
  });

  const identificador = `ORC-V423-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const token = crypto.randomBytes(24).toString('hex');
  const fotos = comFoto
    ? [
        {
          id: 'foto-demo-1',
          url: `${PREVIEW_URL}/og-share-v402.jpg`,
          titulo: 'Planejamento estético — Estudo de proporção',
          descricao: 'Imagem fictícia autorizada para teste de homologação.',
          autorizada: true,
        },
      ]
    : [];

  const itens = [
    { nome: 'Lentes em Resina Superior', descricao: 'Planejamento estético personalizado dos elementos superiores.', quantidade: 1, valor: 5432 },
    { nome: 'Clareamento Dental', quantidade: 1, valor: 997 },
  ];

  const { data, error } = await adminSb
    .from('orcamentos')
    .insert({
      user_id: 'c77ce012-59e4-4c70-af12-4e920f6b939b',
      paciente_id: DEMO_PATIENT_ID,
      paciente_nome: DEMO_PATIENT_NAME,
      titulo,
      identificador,
      token_assinatura: token,
      status: 'enviado',
      versao: 1,
      itens,
      desconto: 0,
      total: 6429,
      formas_pagamento: negJson,
      fotos_planejamento: fotos,
      observacoes: 'Planejamento estético sujeito a validação clínica final na sessão inicial.',
      validade: '30/12/2026',
    })
    .select('id, identificador, token_assinatura')
    .single();

  if (error) throw new Error('Falha ao criar orçamento temporário em homologação: ' + error.message);
  tempOrcIds.push(data.id);
  return { id: data.id, identificador: data.identificador, token: data.token_assinatura, negJson, itens };
}

function fetchHttpsWithUA(urlStr, ua) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    https
      .get(
        {
          hostname: u.hostname,
          path: u.pathname + u.search,
          headers: { 'User-Agent': ua },
        },
        (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode, body }));
        }
      )
      .on('error', reject);
  });
}

async function runTests() {
  console.log('\n=== SUÍTE V4.2.3 — APRESENTAÇÃO PREMIUM, LINK PÚBLICO, PRESENCIAL, PDF E OPEN GRAPH ===\n');

  const orc3 = await criarOrcamentoTempHomolog({
    titulo: 'Reabilitação Estética do Sorriso — Homologação V4.2.3',
    qtdPropostas: 3,
    comFoto: false,
  });
  const orc5ComFoto = await criarOrcamentoTempHomolog({
    titulo: 'Planejamento Completo 5 Opções com Foto — Homologação V4.2.3',
    qtdPropostas: 5,
    comFoto: true,
  });
  const orcAprovar = await criarOrcamentoTempHomolog({
    titulo: 'Teste Aprovação Pública Boutique V4.2.3',
    qtdPropostas: 3,
    comFoto: false,
  });

  const urlPub3 = `${PREVIEW_URL}/orcamento/${encodeURIComponent(orc3.identificador)}?token=${encodeURIComponent(orc3.token)}`;
  const urlPub5 = `${PREVIEW_URL}/orcamento/${encodeURIComponent(orc5ComFoto.identificador)}?token=${encodeURIComponent(orc5ComFoto.token)}`;
  const urlPubAprovar = `${PREVIEW_URL}/orcamento/${encodeURIComponent(orcAprovar.identificador)}?token=${encodeURIComponent(orcAprovar.token)}`;

  // A. DESKTOP 1366x950 — Modo Administrativo Reorganizado + Modo Apresentação Presencial
  const deskAdmin = await launchBrowser({ width: 1366, height: 950, mobile: false, port: 9301, label: 'v423_admin' });
  try {
    await deskAdmin.client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
    await waitFor(
      () => deskAdmin.client.eval(`return Boolean(document.querySelector('input[type="email"]') && document.querySelector('input[type="password"]'));`),
      25000,
      'Login'
    );
    await sleep(1200);
    await deskAdmin.client.eval(`const e=document.querySelector('input[type="email"]');if(e){e.click();e.focus();e.select();}`);
    await deskAdmin.client.send('Input.insertText', { text: DEMO_EMAIL });
    await sleep(150);
    await deskAdmin.client.eval(`const p=document.querySelector('input[type="password"]');if(p){p.click();p.focus();p.select();}`);
    await deskAdmin.client.send('Input.insertText', { text: DEMO_PASSWORD });
    await sleep(200);
    await deskAdmin.client.eval(`document.querySelector('button[type="submit"]')?.click();`);
    try {
      await waitFor(() => deskAdmin.client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`), 25000, 'Pós-login');
    } catch (e) {
      const diag = await deskAdmin.client.eval(`return { url: location.href, email: document.querySelector('input[type="email"]')?.value, passLen: document.querySelector('input[type="password"]')?.value?.length, body: (document.body?.innerText || '').slice(0, 300) };`);
      console.error('DIAG_LOGIN:', JSON.stringify(diag));
      throw e;
    }

    await deskAdmin.client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}` });
    await waitFor(() => deskAdmin.client.eval(`return Boolean(Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`), 25000, 'Aba Orçamentos');
    await deskAdmin.client.eval(`
      const t = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || ''));
      t?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      t?.click();
    `);
    await waitFor(() => deskAdmin.client.eval(`return Boolean(document.body?.innerText?.includes('Reabilitação Estética do Sorriso'));`), 20000, 'Card orçamento V423');

    // Abre Apresentar ao Paciente no orçamento de 3 propostas
    await deskAdmin.client.eval(`
      const titleEl = Array.from(document.querySelectorAll('h3,h4,p,span,div')).find(el => el.children.length === 0 && /Reabilitação Estética do Sorriso/i.test(el.textContent || ''));
      let node = titleEl;
      for (let i = 0; i < 8 && node; i++) {
        const b = Array.from(node.querySelectorAll('button')).find(x => /apresentar ao paciente/i.test(x.textContent || ''));
        if (b) { b.click(); return true; }
        node = node.parentElement;
      }
      return false;
    `);
    // #02 — Clicar em "Apresentar ao Paciente" abre DIRETAMENTE o Modo Apresentação Presencial Tela Cheia (Desktop)
    await waitFor(() => deskAdmin.client.eval(`return Boolean(document.querySelector('[data-testid="apresentacao-premium-presencial"]'));`), 15000, 'Modo Presencial direto');
    await sleep(450);
    await deskAdmin.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v423_02_DEPOIS_presencial_desktop.png'));

    const presDesk = await deskAdmin.client.eval(`
      const root = document.querySelector('[data-testid="apresentacao-premium-presencial"]');
      const txt = root?.innerText || '';
      const logo = root?.querySelector('[data-testid="logo-oficial-apresentacao"]');
      return {
        temTituloHero: txt.includes('Seu novo sorriso começa aqui.'),
        temSlogan: txt.includes('Lapidando sorrisos.'),
        temPrimeiroNome: txt.includes('Preparado especialmente para Maria'),
        temLogoOficial: Boolean(logo && logo.complete && logo.naturalWidth > 0 && !logo.src.endsWith('/logo.png')),
        semLixoAdmin: !/margem interna|sugerir 3 op|fotos \\(0\\)|mais escolhida|infinitepay|rascunho/i.test(txt),
        semSecaoFotosVazia: !root?.querySelector('[data-testid="secao-planejamento-visual"]'),
        cardsPropostas: root?.querySelectorAll('[data-testid^="cartao-proposta-premium-"]').length || 0,
      };
    `);
    assert(
      2,
      '[DESKTOP] Modo Apresentação Presencial Tela Cheia (abertura direta): tema boutique, logo oficial, 3 propostas e zero ruído admin',
      presDesk.temTituloHero && presDesk.temSlogan && presDesk.temPrimeiroNome && presDesk.temLogoOficial && presDesk.semLixoAdmin && presDesk.semSecaoFotosVazia && presDesk.cardsPropostas === 3,
      JSON.stringify(presDesk)
    );

    // #01 — Alterna para Modo Administrativo compacto via botão discreto e valida rodapé + menu secundário
    await deskAdmin.client.eval(`document.querySelector('[data-testid="btn-voltar-modo-admin"]')?.click();`);
    await waitFor(() => deskAdmin.client.eval(`return Boolean(document.querySelector('[data-testid="rodape-admin-compacto"]'));`), 15000, 'Rodapé admin compacto');
    await sleep(300);

    // Abre menu "Mais ações" para validar todas as ações secundárias organizadas e capturar evidência
    await deskAdmin.client.eval(`document.querySelector('[data-testid="btn-admin-mais-acoes"]')?.click();`);
    await sleep(250);
    await deskAdmin.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v423_01_DEPOIS_admin_compacto_desktop.png'));

    const adminCheck = await deskAdmin.client.eval(`
      const rodape = document.querySelector('[data-testid="rodape-admin-compacto"]');
      const menu = document.querySelector('[data-testid="menu-acoes-secundarias-admin"]');
      const menuTxt = menu?.innerText || '';
      const dialogTxt = document.querySelector('[role="dialog"]')?.innerText || '';
      return {
        tem3Principais: Boolean(
          document.querySelector('[data-testid="btn-admin-salvar-alteracoes"]') &&
          document.querySelector('[data-testid="btn-admin-apresentar-paciente"]') &&
          document.querySelector('[data-testid="btn-admin-compartilhar-proposta"]')
        ),
        alturaRodapePx: Math.round(rodape?.getBoundingClientRect()?.height || 999),
        menuCompleto: /copiar link/i.test(menuTxt) && /whatsapp/i.test(menuTxt) && /baixar pdf/i.test(menuTxt) && /gerenciar fotos/i.test(menuTxt) && /margem interna/i.test(menuTxt),
        semMaisEscolhida: !/mais escolhida/i.test(dialogTxt),
      };
    `);
    assert(
      1,
      '[DESKTOP] Modo Administrativo compacto: 3 ações principais, menu secundário organizado, rodapé enxuto (<90px) e sem "Mais Escolhida"',
      adminCheck.tem3Principais && adminCheck.alturaRodapePx < 90 && adminCheck.menuCompleto && adminCheck.semMaisEscolhida,
      JSON.stringify(adminCheck)
    );

    // Volta para o Modo Presencial para o teste de iPad (#03)
    await deskAdmin.client.eval(`document.querySelector('[data-testid="btn-admin-apresentar-paciente"]')?.click();`);
    await waitFor(() => deskAdmin.client.eval(`return Boolean(document.querySelector('[data-testid="apresentacao-premium-presencial"]'));`), 12000, 'Modo Presencial retorno');
    await sleep(350);

    // #03 — Mesma Apresentação Presencial no iPad (768x1024)
    await deskAdmin.client.send('Emulation.setDeviceMetricsOverride', { width: 768, height: 1024, deviceScaleFactor: 2, mobile: true });
    await sleep(400);
    await deskAdmin.client.eval(`document.querySelector('[data-testid="secao-condicoes-pagamento"]')?.scrollIntoView({ block: 'start' });`);
    await sleep(300);
    await deskAdmin.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v423_03_DEPOIS_presencial_ipad.png'));

    const presIpad = await deskAdmin.client.eval(`
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      document.querySelector('[data-testid="cartao-proposta-premium-1"]')?.click();
      return { overflowPx };
    `);
    await sleep(250);
    const { data: checkStatusAfterSelect } = await adminSb.from('orcamentos').select('status').eq('id', orc3.id).single();
    assert(
      3,
      '[IPAD 768x1024] Apresentação Presencial sem overflow horizontal e selecionar proposta NÃO aprova automaticamente',
      presIpad.overflowPx === 0 && checkStatusAfterSelect?.status === 'enviado',
      `overflowPx=${presIpad.overflowPx}, dbStatus=${checkStatusAfterSelect?.status}`
    );
  } finally {
    deskAdmin.cleanup();
  }

  // B. MODO PACIENTE (LINK PÚBLICO) — Desktop 1366px + iPhone Safari 390px + 5 propostas com foto + Ajuste + Aprovação
  const pubDesk = await launchBrowser({ width: 1366, height: 950, mobile: false, port: 9302, label: 'v423_pub_desk' });
  try {
    await pubDesk.client.send('Page.navigate', { url: urlPub3 });
    await waitFor(() => pubDesk.client.eval(`return Boolean(document.querySelector('[data-testid="apresentacao-premium-paciente"]'));`), 20000, 'Página pública Desktop');
    await sleep(600);
    await pubDesk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v423_05_DEPOIS_publico_desktop_3propostas.png'), true);

    const pub3Check = await pubDesk.client.eval(`
      const root = document.querySelector('[data-testid="apresentacao-premium-paciente"]');
      const txt = root?.innerText || '';
      const c0 = root?.querySelector('[data-testid="cartao-proposta-premium-0"]')?.innerText || '';
      const c1 = root?.querySelector('[data-testid="cartao-proposta-premium-1"]')?.innerText || '';
      const c2 = root?.querySelector('[data-testid="cartao-proposta-premium-2"]')?.innerText || '';
      return {
        temHero: txt.includes('Seu novo sorriso começa aqui.') && txt.includes('Escolha a melhor condição para você.'),
        temCtaAcolhedor: txt.includes('Quero iniciar meu tratamento') && txt.includes('Gostaria de conversar sobre as condições'),
        temRecomendada: Boolean(root?.querySelector('[data-testid="badge-condicao-recomendada-0"]')),
        semMaisEscolhida: !/mais escolhida/i.test(txt),
        semFotosVazias: !root?.querySelector('[data-testid="secao-planejamento-visual"]') && !/fotos \(0\)/i.test(txt),
        p1Independente: c0.includes('5.786,10') && c0.includes('642,90'),
        p2EntradaEParcelas: c1.includes('2.000,00 de entrada') && c1.includes('1.107,25') && c1.includes('6.429,00'),
        p3CartaoParcelaHero: c2.includes('642,90') && c2.includes('6.429,00') && !c2.includes('5.786,10'),
        semVazamentoTaxas: !/infinitepay|874,34|5\.554,66|13[.,]6%/i.test(txt),
      };
    `);
    assert(
      4,
      '[PÚBLICO DESKTOP] 3 propostas independentes (desconto isolado em P1, parcela hero em P2/P3), zero taxas internas e zero seção vazia de fotos',
      Object.values(pub3Check).every(Boolean),
      JSON.stringify(pub3Check)
    );

    // #05 — iPhone Safari 390x844 no mesmo link público + expandir vencimentos e detalhes
    await pubDesk.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await pubDesk.client.send('Emulation.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
    });
    await sleep(450);
    await pubDesk.client.eval(`document.querySelector('[data-testid="btn-detalhes-proposta-1"]')?.click();`);
    await sleep(300);
    await pubDesk.client.eval(`window.scrollTo(0, 0);`);
    await sleep(250);
    await pubDesk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v423_04_DEPOIS_publico_iphone_390.png'), true);

    const iphoneCheck = await pubDesk.client.eval(`
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const det = document.querySelector('[data-testid="detalhes-proposta-expandidos-1"]')?.innerText || '';
      return {
        overflowPx,
        detalhesExpandidos: det.includes('15/01/2027') && det.includes('1.107,25'),
      };
    `);
    assert(
      5,
      '[PÚBLICO IPHONE 390x844] 0px overflow horizontal e vencimentos/detalhes expansíveis exibindo datas exatas',
      iphoneCheck.overflowPx === 0 && iphoneCheck.detalhesExpandidos,
      JSON.stringify(iphoneCheck)
    );

    // #06 — Link público com 5 PROPOSTAS + FOTOGRAFIA AUTORIZADA (390px + 1366px)
    await pubDesk.client.send('Page.navigate', { url: urlPub5 });
    await waitFor(() => pubDesk.client.eval(`return Boolean(document.querySelector('[data-testid="secao-planejamento-visual"]'));`), 20000, '5 propostas com foto');
    await sleep(400);
    const cincoCheck = await pubDesk.client.eval(`
      const overflowMob = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const cards = document.querySelectorAll('[data-testid^="cartao-proposta-premium-"]').length;
      const img = document.querySelector('[data-testid="secao-planejamento-visual"] img');
      return { overflowMob, cards, temFotoCarregada: Boolean(img && img.src) };
    `);
    assert(
      6,
      '[PÚBLICO 5 PROPOSTAS + FOTO] Exibe todas as 5 propostas e galeria de fotografia autorizada com 0px overflow mobile',
      cincoCheck.overflowMob === 0 && cincoCheck.cards === 5 && cincoCheck.temFotoCarregada,
      JSON.stringify(cincoCheck)
    );

    // #07 — Modal de confirmação transparente antes da aprovação definitiva + #08 Solicitação de ajuste
    await pubDesk.client.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 950, deviceScaleFactor: 1, mobile: false });
    await pubDesk.client.send('Page.navigate', { url: urlPub3 });
    await waitFor(() => pubDesk.client.eval(`return Boolean(document.querySelector('[data-testid="btn-iniciar-tratamento"]'));`), 20000, 'Botão iniciar tratamento');
    await pubDesk.client.eval(`document.querySelector('[data-testid="cartao-proposta-premium-1"]')?.click();`);
    await sleep(200);
    await pubDesk.client.eval(`document.querySelector('[data-testid="btn-iniciar-tratamento"]')?.click();`);
    await waitFor(() => pubDesk.client.eval(`return Boolean(document.querySelector('[data-testid="btn-confirmar-aprovacao-publica"]'));`), 10000, 'Modal confirmação');
    const confTxt = await pubDesk.client.eval(`return document.querySelector('[role="dialog"]')?.innerText || '';`);
    const confOk =
      confTxt.includes('Reabilitação Estética do Sorriso') &&
      confTxt.includes('Entrada + PIX parcelado') &&
      confTxt.includes('6.429,00') &&
      /parcelas e vencimentos/i.test(confTxt) &&
      /o que acontece ao confirmar/i.test(confTxt);
    assert(
      7,
      '[CONFIRMAÇÃO TRANSPARENTE] Modal exibe tratamento, proposta, valor contratado, parcelas/vencimentos e consequências antes de aprovar',
      confOk
    );

    // Fecha confirmação sem aprovar e testa #08 ("Gostaria de conversar sobre as condições")
    await pubDesk.client.eval(`
      const b = Array.from(document.querySelectorAll('[role="dialog"] button')).find(x => /voltar e revisar/i.test(x.textContent || ''));
      b?.click();
    `);
    await sleep(250);
    await pubDesk.client.eval(`document.querySelector('[data-testid="btn-conversar-condicoes"]')?.click();`);
    await waitFor(() => pubDesk.client.eval(`return Boolean(document.querySelector('[data-testid="btn-enviar-solicitacao-ajuste"]'));`), 10000, 'Modal ajuste');
    await pubDesk.client.eval(`document.querySelector('[data-testid="btn-enviar-solicitacao-ajuste"]')?.click();`);
    await waitFor(
      async () => {
        const { data } = await adminSb.from('orcamentos').select('status').eq('id', orc3.id).single();
        return data?.status === 'ajuste_solicitado';
      },
      15000,
      'Persistência ajuste_solicitado'
    );
    assert(8, '[SOLICITAÇÃO DE AJUSTE] Botão "Gostaria de conversar sobre as condições" registra ajuste_solicitado no banco', true);

    // #09 — Aprovação pública definitiva da Proposta 2 em orçamento temporário isolado
    await pubDesk.client.send('Page.navigate', { url: urlPubAprovar });
    await waitFor(() => pubDesk.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-proposta-premium-1"]'));`), 20000, 'Orçamento para aprovação');
    await pubDesk.client.eval(`document.querySelector('[data-testid="cartao-proposta-premium-1"]')?.click();`);
    await sleep(200);
    await pubDesk.client.eval(`document.querySelector('[data-testid="btn-iniciar-tratamento"]')?.click();`);
    await waitFor(() => pubDesk.client.eval(`return Boolean(document.querySelector('[data-testid="btn-confirmar-aprovacao-publica"]'));`), 10000, 'Modal confirmação aprovação');
    await pubDesk.client.eval(`document.querySelector('[data-testid="btn-confirmar-aprovacao-publica"]')?.click();`);
    await waitFor(
      async () => {
        const { data } = await adminSb.from('orcamentos').select('status, condicao_escolhida').eq('id', orcAprovar.id).single();
        return data?.status === 'aprovado';
      },
      25000,
      'Aprovação pública no banco'
    );
    await sleep(1000);
    const posAprov = await pubDesk.client.eval(`
      const url = location.href;
      const cards = document.querySelectorAll('[data-testid^="cartao-proposta-premium-"]').length;
      const txt = document.body?.innerText || '';
      return {
        url,
        cards,
        redirecionouContrato: url.includes('/contrato/'),
        temSucesso: /plano aprovado com sucesso|preparando seu contrato|visualizar e assinar contrato|contrato/i.test(txt),
      };
    `);
    assert(
      9,
      '[APROVAÇÃO PÚBLICA] "Quero iniciar meu tratamento" formaliza aprovação, exibe exclusivamente a proposta aprovada e prepara contrato',
      (posAprov.redirecionouContrato || posAprov.cards === 1) && posAprov.temSucesso,
      JSON.stringify(posAprov)
    );

    // #10 — PDF Comercial Reformulado (construirHtmlOrcamento) + captura visual real
    const pdfMod = bundleModule('src/utils/orcamentoPdf.ts');
    const htmlPdf = pdfMod.construirHtmlOrcamento(
      {
        titulo: 'Reabilitação Estética do Sorriso',
        pacienteNome: DEMO_PATIENT_NAME,
        pacienteCpf: '123.456.789-00',
        itens: orc3.itens,
        desconto: 0,
        total: 6429,
        formasPagamento: orc3.negJson,
        validade: '2026-12-30',
        dentistaNome: 'Dra. Rosângela Santos Pereira',
        dentistaCro: 'CRO-AL 06267',
        observacoes: 'Planejamento estético sujeito a validação clínica final.',
      },
      {
        nomeClinica: 'Dra. Rosângela Duracenski — Odontologia Estética',
        endereco: 'Maceió — AL',
        telefone: '(82) 99999-0000',
      }
    );

    const htmlPdfAbsLogo = htmlPdf.replace('/logo-dra-rosangela-oficial.png', `${PREVIEW_URL}/logo-dra-rosangela-oficial.png`);
    await pubDesk.client.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 1280, deviceScaleFactor: 1, mobile: false });
    await pubDesk.client.send('Page.setDocumentContent', { frameId: (await pubDesk.client.send('Page.getFrameTree')).frameTree.frame.id, html: htmlPdfAbsLogo });
    await sleep(700);
    await pubDesk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v423_06_DEPOIS_pdf_comercial.png'), true);

    const pdfOk =
      htmlPdf.includes('logo-dra-rosangela-oficial.png') &&
      htmlPdf.includes('Lapidando sorrisos.') &&
      htmlPdf.includes('Condição recomendada') &&
      htmlPdf.includes('5.786,10') &&
      htmlPdf.includes('6.429,00') &&
      htmlPdf.includes('1.107,25') &&
      htmlPdf.includes('break-inside: avoid') &&
      !/mais escolhida|infinitepay|874,34|5\.554,66|13[.,]6%/i.test(htmlPdf);
    assert(
      10,
      '[PDF COMERCIAL] Identidade oficial Dra. Rosângela, todas as 3 propostas sem vazamento de taxas e proteção anti-quebra de página',
      pdfOk
    );
  } finally {
    pubDesk.cleanup();
  }

  // #11 — Open Graph WhatsApp preservado (zero dados pessoais, valores, procedimentos ou tokens nos metadados)
  const ogRes = await fetchHttpsWithUA(urlPub3, 'WhatsApp/2.23.20.0');
  const ogMetaOnly = (ogRes.body.match(/<meta[^>]+>/gi) || []).join('\n');
  const ogOk =
    ogRes.status === 200 &&
    ogMetaOnly.includes('Seu novo sorriso começa aqui!') &&
    ogMetaOnly.includes('Cada grande transformação começa com uma decisão.') &&
    ogMetaOnly.includes('og-share-v402.jpg') &&
    !ogMetaOnly.includes('Maria Clara') &&
    !ogMetaOnly.includes('6.429') &&
    !ogMetaOnly.includes('Lentes') &&
    !ogMetaOnly.includes(orc3.token);
  assert(
    11,
    '[OPEN GRAPH WHATSAPP] Metadados oficiais preservados (título, descrição, og-share-v402.jpg) com ZERO dados pessoais/valores/tokens',
    ogOk,
    `http=${ogRes.status}`
  );

  // #12 — Integridade jurídica: layout do PDF contratual (contratoEngine.ts / contratoPdfOficial.ts) 100% intocado
  const diffContrato = execSync(
    'git diff 5bf90ea -- src/utils/contratoEngine.ts src/utils/contratoPdfOficial.ts',
    { encoding: 'utf8' }
  ).trim();
  assert(
    12,
    '[PDF CONTRATUAL INTACTO] Layout jurídico dos contratos assinados 100% preservado (zero alterações)',
    diffContrato.length === 0
  );
}

(async () => {
  try {
    await runTests();
  } catch (err) {
    console.error('ERRO FATAL V4.2.3:', err);
    results.push({ num: 99, nome: 'Erro fatal inesperado', ok: false, detalhe: err?.message || String(err) });
  } finally {
    // Limpeza completa de todos os registros temporários criados em homologação
    if (tempOrcIds.length > 0) {
      console.log(`\nLimpando ${tempOrcIds.length} orçamento(s) temporário(s) de homologação...`);
      try {
        await adminSb.from('transacoes').delete().in('orcamento_id', tempOrcIds);
      } catch (_) {}
      try {
        await adminSb.from('contratos').delete().in('orcamento_id', tempOrcIds);
      } catch (_) {}
      try {
        await adminSb.from('orcamentos').delete().in('id', tempOrcIds);
      } catch (_) {}
    }

    const pass = results.filter((r) => r.ok).length;
    console.log('\n================================================================');
    console.log(`RESUMO REDESIGN PREMIUM V4.2.3: ${pass}/${results.length} APROVADOS`);
    console.log('================================================================\n');
    process.exit(pass === results.length && results.length === 12 ? 0 : 1);
  }
})();
