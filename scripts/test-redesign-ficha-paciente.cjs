/**
 * VALIDAÇÃO INTEGRAL — REDESIGN VISÃO GERAL E NAVEGAÇÃO DA FICHA DO PACIENTE
 * Testa todas as 10 resoluções obrigatórias em Homologação:
 * - Desktop: 1920, 1440, 1366, 1024 px
 * - Tablet:  820, 768 px
 * - Mobile:  430, 390, 375, 320 px
 * Valida:
 * - Zero barra de abas duplicada na Visão Geral
 * - 4 botões rápidos preservados (WhatsApp, Agendar, Orçamento, Mais)
 * - Unificação de Orientações Pós-Procedimento dentro da Central Clínica (10 cartões, sem duplicidade)
 * - Dimensões exatas dos cartões, ícones, títulos, descrições e colunas por breakpoint
 * - Navegação interna compacta ("Visão geral" + seletor "Alternar módulo")
 * - Links diretos (?tab=records, ?tab=orientacoes legado) e histórico do navegador (Back/Forward)
 * - Capturas comparativas DEPOIS (Desktop 1440, Tablet 768, Mobile 390 e Central Clínica unificada)
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PREVIEW_URL =
  process.env.PREVIEW_URL || 'https://feature-v4-4-0-orientacoes-p.sistema-clinica-rose.pages.dev';
const DEMO_EMAIL = process.env.DEMO_EMAIL || 'homolog.v410@clinicarose.test';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'HomologV410!2026#Safe';
const DEMO_PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';
const ARTIFACTS_DIR =
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';
const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';

const CHROME_PATH = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function assert(num, nome, ok, detalhe = '') {
  results.push({ num, nome, ok, detalhe });
  console.log(`${ok ? '✅' : '❌'} [${String(num).padStart(2, '0')}] ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const httpGetJson = (url) =>
  new Promise((resolve, reject) => {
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

async function waitForPort(port) {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await httpGetJson(`http://127.0.0.1:${port}/json`);
      const p = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (p) return p;
    } catch {}
    await sleep(250);
  }
  throw new Error('Timeout DevTools');
}

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.p = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.once('open', res);
      this.ws.once('error', rej);
    });
    this.ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.id && this.p.has(m.id)) {
        const { res, rej } = this.p.get(m.id);
        this.p.delete(m.id);
        if (m.error) rej(new Error(m.error.message));
        else res(m.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.p.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(body) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${body} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    }
    return r.result?.value;
  }
  async shot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
  async viewport(w, h, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
    if (mobile) {
      await this.send('Network.setUserAgentOverride', { userAgent: IOS_SAFARI_UA });
    } else {
      await this.send('Network.setUserAgentOverride', { userAgent: '' });
    }
  }
  async nav(url, ms = 4000) {
    await this.send('Page.navigate', { url });
    await sleep(ms);
  }
  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function medirResolucao(cdp, w, h, mobile) {
  await cdp.viewport(w, h, mobile);
  await sleep(650);
  return cdp.eval(`
    const grid = document.querySelector('[data-testid="grid-modulos-visao-geral"]');
    const cards = Array.from(document.querySelectorAll('[data-testid^="card-modulo-"]'));
    const tabLists = Array.from(document.querySelectorAll('[role="tablist"]')).filter(el => el.offsetParent !== null);
    const acoes = Array.from(document.querySelectorAll('[data-testid^="acao-rapida-"]'));
    const heights = cards.map(c => Math.round(c.getBoundingClientRect().height));
    const widths = cards.map(c => Math.round(c.getBoundingClientRect().width));
    const firstCard = cards[0];
    const iconSvg = firstCard?.querySelector('svg');
    const titleEl = firstCard?.querySelector('span');
    const descEl = firstCard?.querySelector('p');
    const descVisible = descEl ? getComputedStyle(descEl).display !== 'none' : false;
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
    const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    return {
      width: window.innerWidth,
      overflowPx,
      tabListsVisiveis: tabLists.length,
      acoesRapidas: acoes.length,
      totalCards: cards.length,
      temCardOrientacoesSeparado: Boolean(document.querySelector('[data-testid="card-modulo-orientacoes"]')),
      cols,
      minH: Math.min(...heights),
      maxH: Math.max(...heights),
      minW: Math.min(...widths),
      maxW: Math.max(...widths),
      iconSize: iconSvg ? Math.round(iconSvg.getBoundingClientRect().width) : 0,
      titlePx: titleEl ? parseFloat(getComputedStyle(titleEl).fontSize) : 0,
      descVisible,
    };
  `);
}

(async () => {
  console.log('🧪 INICIANDO VALIDAÇÃO 10 RESOLUÇÕES — REDESIGN FICHA DO PACIENTE:', PREVIEW_URL);
  const port = 9377;
  const dir = path.join(process.env.TEMP || 'C:\\Temp', `cdp_redesign_${Date.now()}`);
  const proc = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${dir}`,
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  let cdp;
  try {
    const page = await waitForPort(port);
    cdp = new CDP(page.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.viewport(1440, 900, false);

    // Login em Homologação
    await cdp.nav(`${PREVIEW_URL}/auth`, 3500);
    await cdp.eval(`
      const setVal = (sel, v) => {
        const el = document.querySelector(sel);
        if (!el) return;
        el.focus();
        if (el._valueTracker) el._valueTracker.setValue('__x__');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setVal('input[type="email"]', ${JSON.stringify(DEMO_EMAIL)});
      setVal('input[type="password"]', ${JSON.stringify(DEMO_PASSWORD)});
      document.querySelector('button[type="submit"]')?.click();
    `);
    await sleep(4500);

    // Abrir Ficha do Paciente na Visão Geral
    await cdp.nav(`${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}`, 4500);

    // 1–4. Desktop: 1920, 1440, 1366, 1024
    const desktops = [
      { w: 1920, h: 1080, expectedCols: 4 },
      { w: 1440, h: 900, expectedCols: 4 },
      { w: 1366, h: 768, expectedCols: 4 },
      { w: 1024, h: 768, expectedCols: 3 },
    ];
    let idx = 1;
    for (const d of desktops) {
      const m = await medirResolucao(cdp, d.w, d.h, false);
      if (d.w === 1440) {
        await cdp.shot(path.join(ARTIFACTS_DIR, 'evidencia_ficha_DEPOIS_desktop_1440.png'));
      }
      const ok =
        m.overflowPx === 0 &&
        m.tabListsVisiveis === 0 &&
        m.acoesRapidas === 4 &&
        m.totalCards === 10 &&
        !m.temCardOrientacoesSeparado &&
        m.cols === d.expectedCols &&
        m.minH >= 130 &&
        m.maxH <= 150 &&
        m.minH === m.maxH &&
        m.iconSize >= 28 &&
        m.iconSize <= 32 &&
        m.titlePx >= 17 &&
        m.titlePx <= 18 &&
        m.descVisible === true;
      assert(
        idx++,
        `Desktop ${d.w}px: ${d.expectedCols} cols, card ${m.minH}px, ícone ${m.iconSize}px, título ${m.titlePx}px, 0 abas duplicadas, 0px overflow`,
        ok,
        JSON.stringify(m)
      );
    }

    // 5–6. Tablet: 820, 768
    for (const t of [
      { w: 820, h: 1180 },
      { w: 768, h: 1024 },
    ]) {
      const m = await medirResolucao(cdp, t.w, t.h, false);
      if (t.w === 768) {
        await cdp.shot(path.join(ARTIFACTS_DIR, 'evidencia_ficha_DEPOIS_tablet_768.png'));
      }
      const ok =
        m.overflowPx === 0 &&
        m.tabListsVisiveis === 0 &&
        m.acoesRapidas === 4 &&
        m.totalCards === 10 &&
        !m.temCardOrientacoesSeparado &&
        m.cols === 3 &&
        m.minH === m.maxH;
      assert(
        idx++,
        `Tablet ${t.w}px: ${m.cols} cols adaptadas, card ${m.minH}px, 0 abas duplicadas, 0px overflow`,
        ok,
        JSON.stringify(m)
      );
    }

    // 7–10. Mobile: 430, 390, 375, 320
    for (const mob of [
      { w: 430, h: 932 },
      { w: 390, h: 844 },
      { w: 375, h: 812 },
      { w: 320, h: 568 },
    ]) {
      const m = await medirResolucao(cdp, mob.w, mob.h, true);
      if (mob.w === 390) {
        await cdp.shot(path.join(ARTIFACTS_DIR, 'evidencia_ficha_DEPOIS_mobile_390.png'));
      }
      const ok =
        m.overflowPx === 0 &&
        m.tabListsVisiveis === 0 &&
        m.acoesRapidas === 4 &&
        m.totalCards === 10 &&
        !m.temCardOrientacoesSeparado &&
        m.cols === 2 &&
        m.minH >= 85 &&
        m.maxH <= 100 &&
        m.minH === m.maxH &&
        m.descVisible === false;
      assert(
        idx++,
        `Mobile ${mob.w}px: 2 cols, card compacto ${m.minH}px, descrição oculta, 0 abas duplicadas, 0px overflow`,
        ok,
        JSON.stringify(m)
      );
    }

    // 11. Clicar no cartão "Central clínica" no Desktop 1440px -> valida unificação + barra interna compacta + captura DEPOIS!
    await cdp.viewport(1440, 900, false);
    await sleep(600);
    await cdp.eval(`document.querySelector('[data-testid="card-modulo-central_clinica"]')?.click();`);
    await sleep(2500);
    const centralCheck = await cdp.eval(`
      const barra = document.querySelector('[data-testid="barra-navegacao-modulo"]');
      const btnVoltar = document.querySelector('[data-testid="btn-voltar-visao-geral"]');
      const seletor = document.querySelector('[data-testid="seletor-trocar-modulo"]');
      const catDocs = document.querySelector('[data-testid="central-cat-documentos"]');
      const catOri = document.querySelector('[data-testid="central-cat-orientacoes"]');
      const docsCards = document.querySelectorAll('[data-testid^="central-doc-card-"]').length;
      return {
        urlTemTab: location.search.includes('tab=central_clinica'),
        temBarra: Boolean(barra),
        temVoltar: Boolean(btnVoltar),
        temSeletor: Boolean(seletor),
        temCatDocs: Boolean(catDocs),
        temCatOri: Boolean(catOri),
        docsCards,
        overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    `);
    await cdp.shot(path.join(ARTIFACTS_DIR, 'evidencia_ficha_DEPOIS_central_unificada_desktop_1440.png'));
    assert(
      idx++,
      'Central Clínica unificada (Desktop): botão "Visão geral" + seletor de módulos + categoria Termos/TCLEs + registros preservados',
      centralCheck.urlTemTab &&
        centralCheck.temBarra &&
        centralCheck.temVoltar &&
        centralCheck.temSeletor &&
        centralCheck.temCatDocs &&
        centralCheck.temCatOri &&
        centralCheck.docsCards > 0 &&
        centralCheck.overflowPx === 0,
      JSON.stringify(centralCheck)
    );

    // 12. Alternar para a categoria "Orientações Pós-Procedimento" dentro da Central Clínica -> preserva histórico!
    await cdp.eval(`document.querySelector('[data-testid="central-cat-orientacoes"]')?.click();`);
    await sleep(2500);
    const oriDentroCentral = await cdp.eval(`
      const txt = document.body.innerText || '';
      return {
        ativo: document.querySelector('[data-testid="central-cat-orientacoes"]')?.getAttribute('aria-selected') === 'true',
        renderizouModuloOrientacoes: /orienta[cç][õo]es p[oó]s/i.test(txt),
        overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    `);
    assert(
      idx++,
      'Categoria "Orientações Pós-Procedimento" integrada dentro da Central Clínica com histórico preservado',
      oriDentroCentral.ativo && oriDentroCentral.renderizouModuloOrientacoes && oriDentroCentral.overflowPx === 0,
      JSON.stringify(oriDentroCentral)
    );

    // 13. Testar botão "Visão geral" + histórico do navegador (history.back() / history.forward())
    await cdp.eval(`document.querySelector('[data-testid="btn-voltar-visao-geral"]')?.click();`);
    await sleep(800);
    const voltouOverview = await cdp.eval(`return Boolean(document.querySelector('[data-testid="visao-geral-modulos"]')) && !location.search.includes('tab=');`);
    await cdp.eval(`window.history.back();`);
    await sleep(900);
    const backRestaurouCentral = await cdp.eval(`return Boolean(document.querySelector('[data-testid="modulo-ativo-central_clinica"]')) && location.search.includes('tab=central_clinica');`);
    await cdp.eval(`window.history.forward();`);
    await sleep(900);
    const forwardRestaurouOverview = await cdp.eval(`return Boolean(document.querySelector('[data-testid="visao-geral-modulos"]'));`);
    assert(
      idx++,
      'Navegação pelo histórico do navegador (Voltar/Avançar) e retorno compacto à Visão Geral',
      voltouOverview && backRestaurouCentral && forwardRestaurouOverview,
      `voltouOverview=${voltouOverview}, backCentral=${backRestaurouCentral}, forwardOverview=${forwardRestaurouOverview}`
    );

    // 14. Testar link direto para módulo específico (?tab=records) e link direto legado (?tab=orientacoes -> Central Clínica > Orientações!)
    await cdp.nav(`${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=records`, 3500);
    const linkDiretoRecords = await cdp.eval(`return Boolean(document.querySelector('[data-testid="modulo-ativo-records"]'));`);
    await cdp.nav(`${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orientacoes`, 3500);
    const linkLegadoOri = await cdp.eval(`
      return Boolean(document.querySelector('[data-testid="modulo-ativo-central_clinica"]')) &&
        document.querySelector('[data-testid="central-cat-orientacoes"]')?.getAttribute('aria-selected') === 'true';
    `);
    assert(
      idx++,
      'Preservação de links diretos (?tab=records) e compatibilidade total com links legados (?tab=orientacoes)',
      linkDiretoRecords && linkLegadoOri,
      `records=${linkDiretoRecords}, legadoOrientacoes=${linkLegadoOri}`
    );

    const passed = results.filter((r) => r.ok).length;
    console.log('\n==============================================================');
    console.log(`RESULTADO FINAL REDESIGN FICHA PACIENTE: ${passed}/${results.length} APROVADOS`);
    console.log('==============================================================');
    if (passed !== results.length) process.exitCode = 1;
  } finally {
    cdp?.close();
    try {
      proc.kill();
    } catch {}
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
})();
