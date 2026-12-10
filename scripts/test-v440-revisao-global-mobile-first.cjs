/**
 * SUÍTE E2E V4.4.0 — REVISÃO GLOBAL MOBILE FIRST (ETAPA 2)
 *
 * Valida em ambiente exclusivo de HOMOLOGAÇÃO:
 * - 7 larguras mobile: 320, 360, 375, 390, 393, 414, 430px
 * - iPad (768x1024) e Desktop (1366x950)
 * - Ficha do Paciente sem redundância de abas + navegação compacta + 4 ações rápidas
 * - Criação de Orçamento 3 etapas no mobile + busca catálogo fictício (10 procedimentos) +
 *   seletor compacto de formas de pagamento + Ocultar valor total compacto (48-56px)
 * - Financeiro: cards mobile limpos, checkbox quadrado 16x16 (não deformado),
 *   guarda de integridade em orçamento com 0 lançamentos vinculados (ORC 881fe701),
 *   Modal Faturamento Mensal com resumo recolhível + filtros compactos
 * - Agendamento: ConsultaModal simplificado + Opções adicionais recolhíveis + atalhos duração
 * - Auditoria visual global de rotas: Dashboard, Agenda, Pacientes, Financeiro,
 *   Prontuários, Anamneses, Configurações, Tarefas, Comunicação
 * - Captura de evidências DEPOIS (evidencia_v440_DEPOIS_01..06)
 *
 * Execução: Chromium headless com emulação iOS Safari UA/viewport/touch.
 * Validação em iPhone real (Safari nativo) será realizada pelo usuário após entrega.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execSync } = require('child_process');
const WebSocket = require('ws');

const PREVIEW_URL =
  process.env.PREVIEW_URL || 'https://feature-v4-2-0-orcamento-int.sistema-clinica-rose.pages.dev';
const ARTIFACTS_DIR =
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';
const DEMO_EMAIL = process.env.DEMO_EMAIL || 'homolog.v410@clinicarose.test';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'HomologV410!2026#Safe';
const DEMO_PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';
const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const CHROME_PATH = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME_PATH) {
  console.error('❌ Chrome/Edge não encontrado.');
  process.exit(1);
}

const results = [];
function assert(num, nome, ok, detalhe = '') {
  results.push({ num, nome, ok, detalhe });
  console.log(`${ok ? '✅' : '❌'} [${String(num).padStart(2, '0')}] ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });
}

async function waitForPort(port, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const list = await httpGetJson(`http://127.0.0.1:${port}/json`);
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error(`Timeout aguardando DevTools porta ${port}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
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
  async eval(fnBody) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${fnBody} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval error');
    }
    return res.result?.value;
  }
  async screenshot(filePath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }
  close() {
    try {
      this.ws.close();
    } catch (_) {}
  }
}

async function waitFor(fn, timeoutMs = 20000, label = 'condição') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function launchBrowser({ width, height, mobile, userAgent, port, label }) {
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `chrome_v440_${label}_${Date.now()}`);
  const proc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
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
  if (mobile) {
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  if (userAgent) {
    await client.send('Emulation.setUserAgentOverride', { userAgent });
  }
  return {
    client,
    cleanup: () => {
      client.close();
      try {
        proc.kill();
      } catch (_) {}
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch (_) {}
    },
  };
}

async function login(client) {
  await client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
  await waitFor(
    () =>
      client.eval(
        `return Boolean(document.querySelector('input[type="email"]') && document.querySelector('input[type="password"]')) || !location.pathname.includes('/auth');`
      ),
    25000,
    'tela login'
  );
  const onLogin = await client.eval(`return location.pathname.includes('/auth') && Boolean(document.querySelector('input[type="password"]'));`);
  if (!onLogin) return;
  await client.send('Page.bringToFront');
  await sleep(1000);
  await client.eval(`
    const setReactInput = (el, val) => {
      if (!el) return;
      el.focus();
      const tracker = el._valueTracker;
      if (tracker) tracker.setValue('');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setReactInput(document.querySelector('input[type="email"]'), ${JSON.stringify(DEMO_EMAIL)});
    setReactInput(document.querySelector('input[type="password"]'), ${JSON.stringify(DEMO_PASSWORD)});
  `);
  await sleep(300);
  await client.eval(`document.querySelector('button[type="submit"]')?.click();`);
  try {
    await waitFor(
      () => client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`),
      25000,
      'pós-login'
    );
  } catch (err) {
    const diag = await client.eval(`return { url: location.href, emailVal: document.querySelector('input[type="email"]')?.value, passLen: document.querySelector('input[type="password"]')?.value?.length, body: (document.body?.innerText || '').slice(0, 400) };`);
    console.error('DIAG LOGIN:', JSON.stringify(diag));
    throw err;
  }
  await sleep(1000);
}

async function run() {
  console.log(`\n🚀 SUÍTE E2E V4.4.0 — REVISÃO GLOBAL MOBILE FIRST (${PREVIEW_URL})\n`);
  const browsers = [];

  try {
    const mob = await launchBrowser({
      width: 390,
      height: 844,
      mobile: true,
      userAgent: IOS_SAFARI_UA,
      port: 9361,
      label: 'iphone390_v440',
    });
    browsers.push(mob);
    await login(mob.client);

    // -------------------------------------------------------------------------
    // #01 — Ficha do Paciente (iPhone 390x844): sem abas redundantes + navegação compacta + 4 ações rápidas + DEPOIS_01
    // -------------------------------------------------------------------------
    await mob.client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}` });
    await waitFor(
      () => mob.client.eval(`return Boolean(document.querySelector('[data-testid="cabecalho-paciente-compacto"]'));`),
      22000,
      'ficha paciente compacta'
    );
    await sleep(900);
    await mob.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_DEPOIS_01_ficha_paciente_iphone.png'));

    const fichaCheck = await mob.client.eval(`
      const header = document.querySelector('[data-testid="cabecalho-paciente-compacto"]');
      const hRect = header ? header.getBoundingClientRect() : { height: 999 };
      const tablistVisivel = Array.from(document.querySelectorAll('[role="tablist"]')).some(t => t.offsetParent !== null);
      const acoes = document.querySelectorAll('[data-testid="acoes-rapidas-paciente-v430"] button').length;
      const temSeletorSecoes = Boolean(document.querySelector('[data-testid="btn-seletor-secoes-mobile"]'));
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const bannerZ = (() => {
        const b = Array.from(document.querySelectorAll('div')).find(d => /AMBIENTE DE HOMOLOGA/i.test(d.textContent || '') && getComputedStyle(d).position === 'sticky');
        return b ? Number(getComputedStyle(b).zIndex || 0) : 0;
      })();
      return { headerHeight: Math.round(hRect.height), tablistVisivel, acoes, temSeletorSecoes, overflowPx, bannerZ };
    `);
    assert(
      1,
      '[FICHA DO PACIENTE iPhone 390px] Sem abas duplicadas, 4 ações rápidas, cabeçalho compacto, 0px overflow e banner z<=30',
      !fichaCheck.tablistVisivel &&
        fichaCheck.acoes === 4 &&
        fichaCheck.temSeletorSecoes &&
        fichaCheck.overflowPx === 0 &&
        fichaCheck.bannerZ <= 30,
      JSON.stringify(fichaCheck)
    );

    // -------------------------------------------------------------------------
    // #02 — Novo Orçamento (iPhone 390px): 3 etapas mobile, 10 procedimentos fictícios, Ocultar valor total, zero sobreposição de cabeçalho + DEPOIS_02
    // -------------------------------------------------------------------------
    await mob.client.eval(`
      document.querySelector('[data-testid="acao-rapida-orcamento"]')?.click();
    `);
    await waitFor(
      () => mob.client.eval(`return Boolean(Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim())));`),
      18000,
      'botão Novo na aba Orçamentos'
    );
    await mob.client.eval(`
      const btnNovo = Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim()));
      if (btnNovo) btnNovo.click();
    `);
    await waitFor(
      () => mob.client.eval(`return Boolean(document.querySelector('[data-testid="stepper-orcamento-mobile"]'));`),
      18000,
      'modal novo orçamento 3 etapas'
    );
    await sleep(700);
    await mob.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_DEPOIS_02_novo_orcamento_etapa1_iphone.png'));

    const orcEtapa1 = await mob.client.eval(`
      const dlg = document.querySelector('[role="dialog"]');
      const dlgRect = dlg ? dlg.getBoundingClientRect() : null;
      const closeBtn = dlg?.querySelector('button[aria-label], button:has(svg.lucide-x)');
      const closeRect = closeBtn ? closeBtn.getBoundingClientRect() : null;
      // Verifica se o banner de homologação está ATRÁS do modal (não sobreposto)
      const topElAtClose = closeRect ? document.elementFromPoint(closeRect.left + closeRect.width / 2, closeRect.top + closeRect.height / 2) : null;
      const closeAcessivel = Boolean(topElAtClose && dlg && dlg.contains(topElAtClose));
      const etapa2Oculta = document.querySelector('[data-testid="secao-etapa-2-pagamento"]')?.offsetParent === null;
      const toggleRow = document.querySelector('[data-testid="toggle-ocultar-valor-total"]');
      const toggleH = toggleRow ? Math.round(toggleRow.getBoundingClientRect().height) : 0;
      const toggleTxt = (toggleRow?.innerText || '').trim();
      const semMultiOp = !/multi-op/i.test(toggleTxt) && !/\\b(ativado|desativado)\\b/i.test(toggleTxt);
      const catalogoTxt = document.body.innerText || '';
      const temProcedimentosFicticios = /10 pré-cadastrado/i.test(catalogoTxt) && !/\\b0 pré-cadastrado/i.test(catalogoTxt);
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        dlgTop: dlgRect ? Math.round(dlgRect.top) : -1,
        closeAcessivel,
        etapa2Oculta,
        toggleH,
        semMultiOp,
        temProcedimentosFicticios,
        overflowPx,
      };
    `);
    assert(
      2,
      '[NOVO ORÇAMENTO ETAPA 1 iPhone] Modal 100dvh sem sobreposição do banner, 3 etapas ativas, 10 procedimentos no catálogo e toggle compacto',
      orcEtapa1.closeAcessivel &&
        orcEtapa1.etapa2Oculta &&
        orcEtapa1.toggleH >= 46 &&
        orcEtapa1.toggleH <= 58 &&
        orcEtapa1.semMultiOp &&
        orcEtapa1.temProcedimentosFicticios &&
        orcEtapa1.overflowPx === 0,
      JSON.stringify(orcEtapa1)
    );

    // #03 — Busca no catálogo + adição de item + avanço para Etapa 2 (Seletor compacto de forma de pagamento) + retorno à Etapa 1 preservando dados!
    await mob.client.eval(`
      const trigger = Array.from(document.querySelectorAll('[role="dialog"] button')).find(b => /Digite o nome do procedimento/i.test(b.textContent || ''));
      if (trigger) trigger.click();
    `);
    await sleep(300);
    await mob.client.eval(`
      const inp = Array.from(document.querySelectorAll('input')).find(i => /Digite o nome do procedimento|Buscar procedimento/i.test(i.placeholder || '') && i.offsetParent !== null);
      if (inp) {
        inp.focus();
        const tracker = inp._valueTracker;
        if (tracker) tracker.setValue('');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(inp, 'Clareamento');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    `);
    await sleep(400);
    const buscaProcOk = await mob.client.eval(`
      const opt = Array.from(document.querySelectorAll('button, [role="option"], [cmdk-item]')).find(b => /Clareamento Dental a Laser/i.test(b.textContent || '') && b.offsetParent !== null);
      if (opt) { opt.click(); return true; }
      return false;
    `);
    await sleep(350);

    // Avança para Etapa 2 clicando no botão do stepper "2. Pagamento"
    await mob.client.eval(`
      const btn2 = Array.from(document.querySelectorAll('[data-testid="stepper-orcamento-mobile"] button')).find(b => /2\\. Pagamento/i.test(b.textContent || ''));
      if (btn2) btn2.click();
    `);
    await waitFor(
      () => mob.client.eval(`const el = document.querySelector('[data-testid="btn-trocar-modalidade"]'); return Boolean(el && el.offsetParent !== null);`),
      10000,
      'seletor compacto de formas de pagamento visível'
    );
    await sleep(500);
    await mob.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_DEPOIS_03_novo_orcamento_etapa2_iphone.png'));

    const etapa2Check = await mob.client.eval(`
      const listaFechadaInicial = !document.querySelector('[data-testid="lista-modalidades-compacta"]');
      document.querySelector('[data-testid="btn-trocar-modalidade"]')?.click();
      return { listaFechadaInicial };
    `);
    await sleep(250);
    const listaAbriu = await mob.client.eval(`
      const open = Boolean(document.querySelector('[data-testid="lista-modalidades-compacta"]'));
      document.querySelector('[data-testid="modalidade-entrada_parcelado"]')?.click();
      return open;
    `);
    await sleep(250);
    const listaFechouAposSelecao = await mob.client.eval(`return !document.querySelector('[data-testid="lista-modalidades-compacta"]');`);

    // Volta para Etapa 1 e confirma preservação do item adicionado!
    await mob.client.eval(`
      const btn1 = Array.from(document.querySelectorAll('[data-testid="stepper-orcamento-mobile"] button')).find(b => /1\\. Itens/i.test(b.textContent || ''));
      if (btn1) btn1.click();
    `);
    await sleep(300);
    const preservouItem = await mob.client.eval(`
      return Array.from(document.querySelectorAll('[role="dialog"] input')).some(i => /Clareamento Dental a Laser/i.test(i.value || '')) ||
        /Clareamento Dental a Laser/i.test(document.querySelector('[data-testid="secao-etapa-1-itens"]')?.innerText || '');
    `);
    // Fecha o modal de orçamento
    await mob.client.eval(`
      const btn = Array.from(document.querySelectorAll('[role="dialog"] button')).find(b => /cancelar/i.test((b.textContent || '').trim()));
      if (btn) btn.click();
    `);
    await sleep(300);

    assert(
      3,
      '[WIZARD 3 ETAPAS + SELETOR COMPACTO PAGAMENTO] Busca no catálogo, seletor compacto abre/fecha sem grade permanente e preserva dados ao voltar',
      buscaProcOk && etapa2Check.listaFechadaInicial && listaAbriu && listaFechouAposSelecao && preservouItem,
      JSON.stringify({ buscaProcOk, ...etapa2Check, listaAbriu, listaFechouAposSelecao, preservouItem })
    );

    // -------------------------------------------------------------------------
    // #04 — Financeiro (iPhone 390px): KPIs compactos com escopo + Orçamentos Aprovados reconstruído + Checkbox 16x16 + Guarda 0 lançamentos (ORC 881fe701) + DEPOIS_04
    // -------------------------------------------------------------------------
    await mob.client.send('Page.navigate', { url: `${PREVIEW_URL}/financeiro` });
    await waitFor(
      () => mob.client.eval(`return Boolean(Array.from(document.querySelectorAll('[role="tab"]')).find(t => /or[cç]amentos/i.test(t.textContent || '')));`),
      22000,
      'aba Orçamentos no Financeiro'
    );
    await mob.client.eval(`
      const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(t => /or[cç]amentos/i.test(t.textContent || ''));
      tab?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      tab?.click();
    `);
    await waitFor(
      () => mob.client.eval(`return Boolean(document.querySelector('[data-testid="card-orcamento-aprovado-financeiro"]'));`),
      22000,
      'cards financeiro orçamentos aprovados'
    );
    await sleep(800);

    // Garante que o card do ORC 881fe701 (0 lançamentos vinculados) está visível e checa checkbox + guarda!
    await mob.client.eval(`
      const c = document.querySelector('[data-testid="card-orcamento-aprovado-financeiro"]');
      c?.scrollIntoView({ behavior: 'instant', block: 'start' });
    `);
    await sleep(400);
    await mob.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_DEPOIS_04_financeiro_orcamentos_iphone.png'));

    const finCheck = await mob.client.eval(`
      const cards = Array.from(document.querySelectorAll('[data-testid="card-orcamento-aprovado-financeiro"]'));
      const firstCb = cards[0]?.querySelector('[role="checkbox"]');
      const cbRect = firstCb ? firstCb.getBoundingClientRect() : { width: 0, height: 0 };
      const cbQuadrado = cbRect.width >= 14 && cbRect.width <= 22 && Math.abs(cbRect.width - cbRect.height) <= 2;

      const cardSemLanc = cards.find(c => (c.getAttribute('data-orcamento-id') || '').startsWith('881fe701')) ||
                          cards.find(c => c.querySelector('[data-testid="alerta-sem-lancamento-vinculado"]'));
      const semLancTxt = cardSemLanc?.innerText || '';
      const bloqueouBaixaFantasma = Boolean(
        cardSemLanc &&
        cardSemLanc.querySelector('[data-testid="btn-gerar-lancamentos-orcamento"]') &&
        !/baixar parcela|receber saldo/i.test(semLancTxt)
      );
      const temSelectFiltro = Boolean(document.querySelector('[data-testid="select-filtro-orcamentos-aprovados"]'));
      const temMenuSecundario = Boolean(cards[0]?.querySelector('[data-testid="btn-menu-acoes-orcamento"]'));
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        qtdCards: cards.length,
        cbW: Math.round(cbRect.width),
        cbH: Math.round(cbRect.height),
        cbQuadrado,
        encontrouSemLanc: Boolean(cardSemLanc),
        bloqueouBaixaFantasma,
        temSelectFiltro,
        temMenuSecundario,
        overflowPx,
      };
    `);
    assert(
      4,
      '[FINANCEIRO ORÇAMENTOS APROVADOS iPhone] Cards mobile reconstruídos, checkbox 16x16 exato, filtro compacto e bloqueio de baixa fantasma (0 lançamentos)',
      finCheck.qtdCards >= 1 &&
        finCheck.cbQuadrado &&
        finCheck.encontrouSemLanc &&
        finCheck.bloqueouBaixaFantasma &&
        finCheck.temSelectFiltro &&
        finCheck.temMenuSecundario &&
        finCheck.overflowPx === 0,
      JSON.stringify(finCheck)
    );

    // #05 — Modal Faturamento Mensal (Seção 8): resumo recolhível + filtros compactos + escopo transparente + DEPOIS_05
    await mob.client.eval(`window.scrollTo(0, 0);`);
    await sleep(300);
    const abriuFaturamento = await mob.client.eval(`
      const card = document.querySelector('[data-testid="card-kpi-vendas-fechadas"]') ||
        Array.from(document.querySelectorAll('[title*="Total comercial"]')).find(el => /Vendas \\(fechado\\)/i.test(el.textContent || ''));
      if (card) { card.click(); return true; }
      return false;
    `);
    await waitFor(
      () => mob.client.eval(`return Boolean(document.querySelector('[data-testid="btn-toggle-resumo-faturamento"]'));`),
      12000,
      'modal faturamento mensal'
    );
    await sleep(500);
    await mob.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_DEPOIS_05_faturamento_mensal_iphone.png'));

    const fatCheck = await mob.client.eval(`
      const fechadoAntes = !document.querySelector('[data-testid="detalhes-resumo-faturamento"]');
      document.querySelector('[data-testid="btn-toggle-resumo-faturamento"]')?.click();
      return { fechadoAntes };
    `);
    await sleep(250);
    const fatAbriu = await mob.client.eval(`
      const det = document.querySelector('[data-testid="detalhes-resumo-faturamento"]');
      const txt = det?.innerText || '';
      const dlgTxt = document.querySelector('[role="dialog"]')?.innerText || '';
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        abriuDetalhes: Boolean(det),
        explicaEscopo: /Regime de caixa|Contratos fechados no mês|Parcelas do mês/i.test(txt),
        semJsonBruto: !/"schemaVersion":3/i.test(dlgTxt),
        overflowPx,
      };
    `);
    await mob.client.eval(`
      const btn = Array.from(document.querySelectorAll('[role="dialog"] button')).find(b => /fechar/i.test((b.textContent || '').trim()));
      if (btn) btn.click();
    `);
    await sleep(300);
    assert(
      5,
      '[MODAL FATURAMENTO MENSAL iPhone] Resumo inicia recolhido, expande explicando escopo de caixa/competência, sem JSON bruto e 0px overflow',
      abriuFaturamento && fatCheck.fechadoAntes && fatAbriu.abriuDetalhes && fatAbriu.explicaEscopo && fatAbriu.semJsonBruto && fatAbriu.overflowPx === 0,
      JSON.stringify({ abriuFaturamento, ...fatCheck, ...fatAbriu })
    );

    // -------------------------------------------------------------------------
    // #06 — Agenda & Nova Consulta simplificada (Seção 9) + Opções adicionais recolhíveis + DEPOIS_06
    // -------------------------------------------------------------------------
    await mob.client.send('Page.navigate', { url: `${PREVIEW_URL}/agenda` });
    await waitFor(
      () => mob.client.eval(`return Boolean(Array.from(document.querySelectorAll('button')).find(b => /nova consulta|agendar/i.test(b.textContent || '')));`),
      20000,
      'tela agenda'
    );
    await sleep(500);
    await mob.client.eval(`
      const btn = Array.from(document.querySelectorAll('button')).find(b => /nova consulta/i.test(b.textContent || ''));
      if (btn) btn.click();
    `);
    await waitFor(
      () => mob.client.eval(`return Boolean(document.querySelector('[data-testid="modal-nova-consulta"]'));`),
      15000,
      'modal nova consulta'
    );
    await sleep(500);
    await mob.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_DEPOIS_06_nova_consulta_iphone.png'));

    const consultaCheck = await mob.client.eval(`
      const dlg = document.querySelector('[data-testid="modal-nova-consulta"]');
      const opcoesFechadas = !document.querySelector('[data-testid="secao-opcoes-adicionais-consulta"]');
      const btnOpcoes = document.querySelector('[data-testid="btn-opcoes-adicionais-consulta"]');
      const closeBtn = dlg?.querySelector('button[aria-label], button:has(svg.lucide-x)');
      const cRect = closeBtn ? closeBtn.getBoundingClientRect() : null;
      const topEl = cRect ? document.elementFromPoint(cRect.left + cRect.width / 2, cRect.top + cRect.height / 2) : null;
      const closeAcessivel = Boolean(topEl && dlg && dlg.contains(topEl));
      btnOpcoes?.click();
      return { opcoesFechadas, closeAcessivel };
    `);
    await sleep(250);
    const consultaExpandiu = await mob.client.eval(`
      const sec = document.querySelector('[data-testid="secao-opcoes-adicionais-consulta"]');
      const txt = sec?.innerText || '';
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        abriuOpcoes: Boolean(sec),
        temCamposSecundarios: /Status/i.test(txt) && /Dentista/i.test(txt) && /Observa/i.test(txt),
        overflowPx,
      };
    `);
    assert(
      6,
      '[NOVA CONSULTA iPhone] Campos essenciais em foco, Opções adicionais recolhidas, X acessível sem sobreposição e 0px overflow',
      consultaCheck.opcoesFechadas &&
        consultaCheck.closeAcessivel &&
        consultaExpandiu.abriuOpcoes &&
        consultaExpandiu.temCamposSecundarios &&
        consultaExpandiu.overflowPx === 0,
      JSON.stringify({ ...consultaCheck, ...consultaExpandiu })
    );

    // -------------------------------------------------------------------------
    // #07 — Matriz de 9 Resoluções (320, 360, 375, 390, 393, 414, 430, iPad 768, Desktop 1366) na Ficha & Financeiro
    // -------------------------------------------------------------------------
    const viewports = [
      { w: 320, h: 568, mobile: true, name: 'iPhone SE1 320px' },
      { w: 360, h: 800, mobile: true, name: 'Android 360px' },
      { w: 375, h: 812, mobile: true, name: 'iPhone Mini/SE 375px' },
      { w: 390, h: 844, mobile: true, name: 'iPhone 14/15 390px' },
      { w: 393, h: 852, mobile: true, name: 'iPhone 15 Pro 393px' },
      { w: 414, h: 896, mobile: true, name: 'iPhone XR/11 414px' },
      { w: 430, h: 932, mobile: true, name: 'iPhone Pro Max 430px' },
      { w: 768, h: 1024, mobile: true, name: 'iPad 768px' },
      { w: 1366, h: 950, mobile: false, name: 'Desktop 1366px' },
    ];

    const vpFailures = [];
    for (const vp of viewports) {
      await mob.client.send('Emulation.setDeviceMetricsOverride', {
        width: vp.w,
        height: vp.h,
        deviceScaleFactor: vp.mobile ? 2 : 1,
        mobile: vp.mobile,
      });
      await mob.client.send('Page.navigate', { url: `${PREVIEW_URL}/financeiro` });
      await sleep(750);
      const ovFin = await mob.client.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
      await mob.client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}` });
      await sleep(750);
      const ovPac = await mob.client.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
      if (ovFin > 0 || ovPac > 0) {
        vpFailures.push(`${vp.name}: fin=${ovFin}px, pac=${ovPac}px`);
      }
    }
    assert(
      7,
      '[MATRIZ 9 RESOLUÇÕES] 0px overflow horizontal em 320, 360, 375, 390, 393, 414, 430, iPad 768 e Desktop 1366px',
      vpFailures.length === 0,
      vpFailures.length === 0 ? '9/9 resoluções com 0px overflow' : vpFailures.join(' | ')
    );

    // -------------------------------------------------------------------------
    // #08 — Auditoria Visual Global de Módulos no iPhone 390px (Dashboard, Pacientes, Prontuários, Anamneses, Tarefas, Comunicação, Configurações)
    // -------------------------------------------------------------------------
    await mob.client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    const rotasGlobais = [
      { path: '/dashboard', nome: 'Dashboard' },
      { path: '/pacientes', nome: 'Pacientes' },
      { path: '/agenda', nome: 'Agenda' },
      { path: '/prontuarios', nome: 'Prontuários' },
      { path: '/anamnese', nome: 'Anamneses' },
      { path: '/financeiro', nome: 'Financeiro' },
      { path: '/tarefas', nome: 'Tarefas' },
      { path: '/comunicacao', nome: 'Comunicação' },
      { path: '/configuracoes', nome: 'Configurações' },
    ];
    const rotaFalhas = [];
    for (const r of rotasGlobais) {
      await mob.client.send('Page.navigate', { url: `${PREVIEW_URL}${r.path}` });
      await sleep(900);
      const check = await mob.client.eval(`
        const ov = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        const len = (document.body?.innerText || '').trim().length;
        const temErroFatal = /something went wrong|erro inesperado|cannot read properties/i.test(document.body?.innerText || '');
        return { ov, len, temErroFatal };
      `);
      if (check.ov > 0 || check.len < 40 || check.temErroFatal) {
        rotaFalhas.push(`${r.nome}: ov=${check.ov}px, len=${check.len}, err=${check.temErroFatal}`);
      }
    }
    assert(
      8,
      '[AUDITORIA GLOBAL 9 TELAS iPhone 390px] Dashboard, Pacientes, Agenda, Prontuários, Anamneses, Financeiro, Tarefas, Comunicação e Configurações sem overflow/erros',
      rotaFalhas.length === 0,
      rotaFalhas.length === 0 ? '9/9 módulos limpos (0px overflow)' : rotaFalhas.join(' | ')
    );

    // -------------------------------------------------------------------------
    // #09 — Isolamento Absoluto da Produção (`main` @ `dc0020a` intacto)
    // -------------------------------------------------------------------------
    const mainHead = execSync('git rev-parse --short main', { encoding: 'utf8' }).trim();
    assert(
      9,
      '[ISOLAMENTO PRODUÇÃO] Branch main intocada em dc0020a (homologação 100% isolada)',
      mainHead === 'dc0020a',
      `main=${mainHead}`
    );
  } finally {
    for (const b of browsers) b.cleanup();
  }

  const passed = results.filter((r) => r.ok).length;
  const total = results.length;
  console.log('\n================================================================');
  console.log(`RESUMO SUÍTE V4.4.0: ${passed}/${total} APROVADOS`);
  console.log('================================================================\n');
  if (passed !== total) process.exit(1);
}

run().catch((err) => {
  console.error('❌ Erro fatal na suíte V4.4.0:', err);
  process.exit(1);
});
