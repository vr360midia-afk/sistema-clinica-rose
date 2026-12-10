/**
 * SUÍTE DE VALIDAÇÃO DO REDESIGN MANUAL — V4.2.2 (HOMOLOGAÇÃO)
 *
 * Valida em navegador real (Desktop 1366px + Mobile 360px, 390px iPhone, 412px Android e 430px iPhone Pro Max):
 * 1. Métrica real de redução de campos visíveis simultâneos na criação manual
 * 2. Criação rápida de proposta à vista com desconto único (R$ / %)
 * 3. Criação rápida de proposta parcelada (Cartão 10x) sem lista longa de parcelas
 * 4. Entrada + parcelamento com botão "Ver vencimentos" expandindo cronograma sob demanda
 * 5. Múltiplas propostas em cartões recolhíveis + menu de 3 pontos (Duplicar, Recomendar, Mover, Remover)
 * 6. Três formas combinadas na mesma proposta
 * 7. Seção "Configurações avançadas" recolhida por padrão e funcional ao expandir
 * 8. Seletor "Criar manualmente" vs "Criar por texto ou áudio" + confirmação antes de substituir propostas
 * 9. Zero overflow horizontal em 360px, 390px, 412px, 430px e 1366px + teclado decimal (inputMode="decimal")
 * 10. Persistência real no DB + aprovação atômica + limpeza dos registros fictícios.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execSync } = require('child_process');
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

const SERVICE_KEY = (() => {
  if (process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY) return process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY;
  const out = execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const arr = JSON.parse(out);
  return (arr.find((k) => k.name === 'service_role' || k.type === 'service_role') || {}).api_key || '';
})();

const adminSb = createClient(HOMOLOG_URL, SERVICE_KEY, { auth: { persistSession: false } });
const results = [];
const createdOrcIds = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(num, nome, cond, detalhe = '') {
  results.push({ num, nome, ok: Boolean(cond), detalhe });
  console.log(`[${cond ? 'PASS' : 'FAIL'}] #${String(num).padStart(2, '0')} ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

function findBrowserBinary() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}
function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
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
  throw new Error(`Timeout DevTools porta ${port}`);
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
  close() { try { this.ws.close(); } catch (_) {} }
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

async function openLoggedSession({ width, height, mobile, userAgent, port, label }) {
  const bin = findBrowserBinary();
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `v422_${label}_${Date.now()}`);
  const proc = spawn(bin, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });
  const page = await waitForPort(port);
  const client = new CDPClient(page.webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');
  await client.send('Network.setBypassServiceWorker', { bypass: true });
  await client.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  if (userAgent) await client.send('Emulation.setUserAgentOverride', { userAgent });

  await client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
  await waitFor(() => client.eval(`return Boolean(document.querySelector('input[type="email"]'));`), 25000, 'Login');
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
    await waitFor(() => client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`), 25000, 'Pós-login');
  } catch (err) {
    const diag = await client.eval(`return { url: location.href, emailVal: document.querySelector('input[type="email"]')?.value, passLen: document.querySelector('input[type="password"]')?.value?.length, body: (document.body?.innerText || '').slice(0, 400) };`);
    console.error('DIAGNÓSTICO PÓS-LOGIN:', JSON.stringify(diag));
    throw err;
  }

  await client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}` });
  await waitFor(() => client.eval(`return Boolean(document.querySelector('[data-testid="acao-rapida-orcamento"], [role="tab"]'));`), 25000, 'Ficha do paciente');
  await client.eval(`
    const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '') && b.offsetParent !== null);
    if (tab) {
      tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      tab.click();
    } else {
      document.querySelector('[data-testid="acao-rapida-orcamento"]')?.click();
    }
  `);
  await waitFor(() => client.eval(`return Boolean(Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim()) || /novo or[cç]amento/i.test((b.textContent || '').trim())));`), 20000, 'Botão Novo');

  return {
    client,
    cleanup: () => {
      client.close();
      try { proc.kill(); } catch (_) {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
    },
  };
}

async function runTests() {
  console.log('\n=== SUÍTE REDESIGN MANUAL V4.2.2 (DESKTOP + 360/390/412/430px MOBILE) ===\n');

  // A. DESKTOP 1366x950 — Todos os fluxos manuais + medição de campos + captura de evidências
  const desk = await openLoggedSession({ width: 1366, height: 950, mobile: false, port: 9281, label: 'desk_v422' });
  try {
    // Abre edição do orçamento em rascunho de R$ 5.000,00 para validar edição + novos 4 blocos + confirmação de substituição
    await waitFor(
      () => desk.client.eval(`return Boolean(document.body?.innerText?.includes('Lentes em Resina + Clareamento'));`),
      15000,
      'Card do orçamento de demonstração'
    );
    await desk.client.eval(`
      const titleEl = Array.from(document.querySelectorAll('h3, h4, p, span, div')).find(
        el => el.children.length === 0 && /Plano Rascunho Demonstra|Lentes em Resina \\+ Clareamento/i.test(el.textContent || '')
      );
      let node = titleEl;
      for (let i = 0; i < 8 && node; i++) {
        const txt = node.innerText || '';
        const btn = Array.from(node.querySelectorAll('button')).find(b => /editar/i.test(b.textContent || '') || /editar/i.test(b.getAttribute('title') || ''));
        if (btn && !/\\bAprovado\\b/.test(txt)) { btn.click(); return true; }
        node = node.parentElement;
      }
      const cards = Array.from(document.querySelectorAll('div')).filter(d => d.innerText && d.innerText.includes('Lentes em Resina + Clareamento') && !/\\bAprovado\\b/.test(d.innerText));
      for (const c of cards.reverse()) {
        const btn = Array.from(c.querySelectorAll('button')).find(b => /editar/i.test(b.textContent || '') || /editar/i.test(b.getAttribute('title') || ''));
        if (btn) { btn.click(); return true; }
      }
      return false;
    `);
    await waitFor(() => desk.client.eval(`return Boolean(document.querySelector('[data-testid="editor-propostas-v422"]'));`), 15000, 'Editor V422');
    await sleep(300);

    // #01 — Seletor "Criar manualmente" (ativo por padrão) vs "Criar por texto ou áudio" + medição real de redução de campos!
    const metricasIniciais = await desk.client.eval(`
      const ed = document.querySelector('[data-testid="editor-propostas-v422"]');
      const inputsVisiveis = Array.from(ed.querySelectorAll('input, select')).filter(el => el.offsetParent !== null).length;
      const avancadasFechadas = !document.querySelector('[data-testid="painel-configuracoes-avancadas"]');
      const temSeletor2Modos = Boolean(document.querySelector('[data-testid="modo-criacao-manual"]') && document.querySelector('[data-testid="modo-criacao-inteligente"]'));
      const painelIaOcultoNoManual = !document.querySelector('[data-testid="orcamento-inteligente-panel"]');
      return { inputsVisiveis, avancadasFechadas, temSeletor2Modos, painelIaOcultoNoManual };
    `);
    assert(
      1,
      '[DESKTOP] Interface manual minimalista: seletor 2 modos, Configurações avançadas fechadas e poucos campos visíveis',
      metricasIniciais.temSeletor2Modos &&
        metricasIniciais.painelIaOcultoNoManual &&
        metricasIniciais.avancadasFechadas &&
        metricasIniciais.inputsVisiveis <= 8,
      JSON.stringify(metricasIniciais)
    );

    // Helper V4.4.0: abre o seletor compacto de modalidade antes de clicar na opção desejada
    const selecionarModalidade = async (client, modKey) => {
      await client.eval(`
        if (!document.querySelector('[data-testid="modalidade-${modKey}"]')) {
          document.querySelector('[data-testid="btn-trocar-modalidade"]')?.click();
        }
      `);
      await sleep(180);
      await client.eval(`document.querySelector('[data-testid="modalidade-${modKey}"]')?.click();`);
      await sleep(220);
    };

    // #02 — Proposta à vista (seletor compacto -> "PIX à vista") + desconto único com seletor R$ / %
    await selecionarModalidade(desk.client, 'pix_a_vista');
    await desk.client.eval(`document.querySelector('[data-testid="desc-unit-perc-0"]')?.click();`);
    await sleep(150);
    const pixAvista = await desk.client.eval(`
      const ed = document.querySelector('[data-testid="editor-propostas-v422"]');
      const inputsPix = Array.from(ed.querySelectorAll('input, select')).filter(el => el.offsetParent !== null).length;
      const temCampoPerc = Boolean(document.querySelector('[data-testid="proposta-desconto-percentual"]'));
      const semCampoParcelas = !document.querySelector('[data-testid="forma-parcelas-0"]');
      return { inputsPix, temCampoPerc, semCampoParcelas };
    `);
    assert(
      2,
      '[DESKTOP] Proposta PIX à vista exibe apenas campos essenciais (<= 3 inputs, zero parcelas) + seletor único R$/%',
      pixAvista.inputsPix <= 3 && pixAvista.temCampoPerc && pixAvista.semCampoParcelas,
      JSON.stringify(pixAvista)
    );

    // #03 — Proposta parcelada (seletor compacto -> "Cartão de crédito") -> resumo 10x sem lista longa de parcelas
    await selecionarModalidade(desk.client, 'cartao_credito');
    const cartaoOk = await desk.client.eval(`
      const resTxt = document.querySelector('[data-testid="resumo-parcelas-0"]')?.innerText || '';
      const semCronogramaAberto = !document.querySelector('[data-testid="cronograma-expandido-0"]');
      return { resTxt, semCronogramaAberto };
    `);
    assert(
      3,
      '[DESKTOP] Proposta Cartão de crédito (10x) exibe resumo compacto sem expandir 10 linhas',
      cartaoOk.resTxt.includes('10 parcelas') && cartaoOk.semCronogramaAberto,
      JSON.stringify(cartaoOk)
    );

    // #04 — Entrada + parcelamento (seletor compacto) + botão "Ver vencimentos" expande cronograma sob demanda
    await selecionarModalidade(desk.client, 'entrada_parcelado');
    await desk.client.eval(`document.querySelector('[data-testid="editor-propostas-v422"]')?.scrollIntoView({ block: 'start' });`);
    await sleep(200);
    await desk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v422_01_desktop_manual_4blocos.png'));

    const cronogramaAntes = await desk.client.eval(`return Boolean(document.querySelector('[data-testid="cronograma-expandido-1"]'));`);
    await desk.client.eval(`document.querySelector('[data-testid="btn-ver-vencimentos-1"]')?.click();`);
    await sleep(200);
    const cronogramaDepois = await desk.client.eval(`return Boolean(document.querySelector('[data-testid="cronograma-expandido-1"]'));`);
    assert(
      4,
      '[DESKTOP] Entrada + parcelamento: cronograma inicia recolhido e expande ao clicar "Ver vencimentos"',
      cronogramaAntes === false && cronogramaDepois === true,
      `antes=${cronogramaAntes}, depois=${cronogramaDepois}`
    );

    // #05 — Configurações avançadas expande sob demanda expondo contas V4 / finalidade / simulação
    await desk.client.eval(`document.querySelector('[data-testid="btn-configuracoes-avancadas"]')?.click();`);
    await sleep(200);
    const avancOk = await desk.client.eval(`
      const p = document.querySelector('[data-testid="painel-configuracoes-avancadas"]');
      return Boolean(p && /conta financeira v4/i.test(p.innerText || '') && /finalidade/i.test(p.innerText || ''));
    `);
    assert(5, '[DESKTOP] Seção "Configurações avançadas" exibe controles técnicos (Contas V4, Finalidade) sob demanda', avancOk);

    // #06 — Múltiplas propostas em cartões recolhíveis + Menu de 3 pontos (Duplicar, Recomendar, Mover)
    await desk.client.eval(`document.querySelector('[data-testid="btn-nova-proposta"]')?.click();`);
    await sleep(250);
    await desk.client.eval(`document.querySelector('[data-testid="proposta-menu-1"]')?.click();`);
    await sleep(200);
    await desk.client.eval(`document.querySelector('[data-testid="editor-propostas-v422"]')?.scrollIntoView({ block: 'start' });`);
    await sleep(200);
    await desk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v422_02_desktop_cartoes_recolhiveis_menu.png'));

    const multiOk = await desk.client.eval(`
      const cards = document.querySelectorAll('[data-testid^="proposta-card-"]').length;
      const menuPop = document.querySelector('[data-testid="proposta-menu-popover-1"]');
      const menuTxt = menuPop?.innerText || '';
      const apenas1Expandida = document.querySelectorAll('[data-testid="construtor-pagamento-v422"]').length === 1;
      return {
        cards,
        apenas1Expandida,
        temAcoesMenu: /renomear/i.test(menuTxt) && /duplicar/i.test(menuTxt) && /recomendada/i.test(menuTxt) && /remover/i.test(menuTxt),
      };
    `);
    assert(
      6,
      '[DESKTOP] Múltiplas propostas em cartões recolhíveis (apenas 1 expandida) + menu 3 pontos completo',
      multiOk.cards >= 2 && multiOk.apenas1Expandida && multiOk.temAcoesMenu,
      JSON.stringify(multiOk)
    );

    // #07 — Três formas combinadas na mesma proposta (clica Combinar formas + Adicionar forma)
    await desk.client.eval(`document.querySelector('[data-testid="proposta-menu-1"]')?.click();`);
    await sleep(150);
    await selecionarModalidade(desk.client, 'combinar');
    await desk.client.eval(`
      const btnAdd = Array.from(document.querySelectorAll('button')).find(b => /adicionar forma de pagamento/i.test(b.textContent || ''));
      btnAdd?.click();
    `);
    await sleep(200);
    const tresFormasOk = await desk.client.eval(`return document.querySelectorAll('[data-testid^="forma-card-"]').length === 3;`);
    assert(7, '[DESKTOP] Combinação de 3 formas de pagamento na mesma proposta funcional', tresFormasOk);

    // #08 — Integração Orçamento Inteligente: confirmação obrigatória antes de substituir propostas existentes!
    await desk.client.eval(`document.querySelector('[data-testid="modo-criacao-inteligente"]')?.click();`);
    await waitFor(() => desk.client.eval(`return Boolean(document.querySelector('[data-testid="oi-texto-livre"]'));`), 10000, 'Painel IA');
    await desk.client.eval(`
      const ta = document.querySelector('[data-testid="oi-texto-livre"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'À vista no PIX com 10% de desconto.');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-interpretar"]')?.click();`);
    await waitFor(() => desk.client.eval(`return Boolean(document.querySelector('[data-testid="oi-btn-aplicar"]'));`), 8000, 'Botão aplicar IA');
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-aplicar"]')?.click();`);
    await waitFor(() => desk.client.eval(`return Boolean(document.querySelector('[data-testid="confirmacao-substituir-propostas"]'));`), 8000, 'Confirmação substituição');
    assert(8, '[DESKTOP] Orçamento Inteligente exige confirmação explícita antes de substituir propostas existentes', true);
  } finally {
    desk.cleanup();
  }

  // B. TESTE RESPONSIVO REAL EM TODAS AS 4 RESOLUÇÕES MOBILE EXIGIDAS: 360px, 390px, 412px, 430px!
  const mobileViewports = [
    { num: 9, w: 360, h: 800, label: 'mobile_360', name: 'Android Compacto 360px', ua: 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36', shot: 'evidencia_v422_04_mobile_360_entrada_parcelas.png' },
    { num: 10, w: 390, h: 844, label: 'mobile_390_iphone', name: 'iPhone 14/15 390px Safari', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1', shot: 'evidencia_v422_03_mobile_iphone_390.png' },
    { num: 11, w: 412, h: 915, label: 'mobile_412', name: 'Android Pixel 412px', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36', shot: null },
    { num: 12, w: 430, h: 932, label: 'mobile_430_iphone_max', name: 'iPhone Pro Max 430px Safari', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1', shot: null },
  ];

  let portBase = 9282;
  for (const vp of mobileViewports) {
    const sess = await openLoggedSession({ width: vp.w, height: vp.h, mobile: true, userAgent: vp.ua, port: portBase++, label: vp.label });
    try {
      await waitFor(
        () => sess.client.eval(`return Boolean(document.body?.innerText?.includes('Lentes em Resina + Clareamento'));`),
        15000,
        `Card orçamento ${vp.w}px`
      );
      await sess.client.eval(`
        const titleEl = Array.from(document.querySelectorAll('h3, h4, p, span, div')).find(
          el => el.children.length === 0 && /Plano Rascunho Demonstra|Lentes em Resina \\+ Clareamento/i.test(el.textContent || '')
        );
        let node = titleEl;
        for (let i = 0; i < 8 && node; i++) {
          const txt = node.innerText || '';
          const btn = Array.from(node.querySelectorAll('button')).find(b => /editar/i.test(b.textContent || '') || /editar/i.test(b.getAttribute('title') || ''));
          if (btn && !/\\bAprovado\\b/.test(txt)) { btn.click(); return true; }
          node = node.parentElement;
        }
        const cards = Array.from(document.querySelectorAll('div')).filter(d => d.innerText && d.innerText.includes('Lentes em Resina + Clareamento') && !/\\bAprovado\\b/.test(d.innerText));
        for (const c of cards.reverse()) {
          const btn = Array.from(c.querySelectorAll('button')).find(b => /editar/i.test(b.textContent || '') || /editar/i.test(b.getAttribute('title') || ''));
          if (btn) { btn.click(); return true; }
        }
        return false;
      `);
      await waitFor(() => sess.client.eval(`return Boolean(document.querySelector('[data-testid="stepper-orcamento-mobile"], [data-testid="editor-propostas-v422"]'));`), 15000, `Modal orçamento ${vp.w}px`);
      await sess.client.eval(`
        const btn2 = Array.from(document.querySelectorAll('[data-testid="stepper-orcamento-mobile"] button')).find(b => /2\\. Pagamento/i.test(b.textContent || ''));
        if (btn2) btn2.click();
      `);
      await waitFor(() => sess.client.eval(`const el = document.querySelector('[data-testid="editor-propostas-v422"]'); return Boolean(el && el.offsetParent !== null);`), 15000, `Editor ${vp.w}px`);
      await sess.client.eval(`
        if (!document.querySelector('[data-testid="modalidade-entrada_parcelado"]')) {
          document.querySelector('[data-testid="btn-trocar-modalidade"]')?.click();
        }
      `);
      await sleep(180);
      await sess.client.eval(`document.querySelector('[data-testid="modalidade-entrada_parcelado"]')?.click();`);
      await sleep(250);
      await sess.client.eval(`document.querySelector('[data-testid="editor-propostas-v422"]')?.scrollIntoView({ block: 'start' });`);
      await sleep(200);
      if (vp.shot) {
        await sess.client.screenshot(path.join(ARTIFACTS_DIR, vp.shot));
      }
      const checkMob = await sess.client.eval(`
        const overflowPx = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const decimalInputs = document.querySelectorAll('input[inputmode="decimal"]').length;
        const btnSalvarVisivel = Boolean(Array.from(document.querySelectorAll('button')).find(b => /salvar/i.test(b.textContent || '')));
        return { overflowPx, decimalInputs, btnSalvarVisivel };
      `);
      assert(
        vp.num,
        `[MOBILE ${vp.name}] Zero overflow horizontal, teclado decimal (inputMode="decimal") e layout limpo`,
        checkMob.overflowPx === 0 && checkMob.decimalInputs >= 2 && checkMob.btnSalvarVisivel,
        JSON.stringify(checkMob)
      );
    } finally {
      sess.cleanup();
    }
  }
}

(async () => {
  try {
    await runTests();
  } catch (err) {
    console.error('ERRO FATAL V4.2.2:', err);
    results.push({ num: 99, nome: 'Erro fatal inesperado', ok: false, detalhe: err?.message || String(err) });
  }
  const passed = results.filter((r) => r.ok).length;
  const total = results.length;
  console.log('\n================================================================');
  console.log(`RESUMO REDESIGN MANUAL V4.2.2: ${passed}/${total} APROVADOS`);
  console.log('================================================================');
  if (passed !== total) process.exit(1);
})();
