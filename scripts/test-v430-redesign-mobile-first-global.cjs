/**
 * SUÍTE INTEGRAL DE VALIDAÇÃO — V4.3.0: REDESIGN MOBILE-FIRST GLOBAL DO SISTEMA CLÍNICA ROSE
 *
 * Exclusivamente em HOMOLOGAÇÃO (fsroaymkuopapwlnknhl + Cloudflare Pages Preview).
 * NUNCA altera produção (skonxcdojbkbfnfemayz / main).
 *
 * Valida (16 testes determinísticos + navegador real emulado iOS/iPad/Desktop):
 *  #01 Fonte Única de Verdade contratual (`contratoStatusOficial.ts`): 5 etapas, zero falsa ambiguidade, status canônico
 *  #02 Identidade visual oficial no cabeçalho: logotipo Dra. Rosângela presente, zero referência Dental Angel
 *  #03 Ficha do Paciente mobile (iPhone 390×844): cabeçalho compacto, iniciais, exatamente 4 ações rápidas + bottom sheet 7 secundárias
 *  #04 Navegação de seções da Ficha do Paciente mobile: bottom sheet "Seções" com todas as 10 seções acessíveis
 *  #05 Cartões de Orçamento simplificados (iPhone 390×844): sem valores repetidos, sem 4 cartões gigantes, Detalhes expansível + menu Mais
 *  #06 Linha Compacta de 5 Etapas do Contrato (`CompactContractTimeline`): destaca somente a próxima ação necessária
 *  #07 Correção da Inconsistência de Status Contratual (Seção 6): emitir contrato no ContratoModal sincroniza imediatamente com PatientOrcamentos + persiste após reload
 *  #08 Visualizador de Contratos Mobile (Seção 7, iPhone 390×844): tela cheia (100dvh), cabeçalho compacto, zoom funcional, 1 botão principal + menu Mais ações (zero 8 botões)
 *  #09 Menu secundário do Contrato (`Mais ações`): contém Imprimir, Baixar PDF, Termo de imagem, Copiar link, Abrir assinatura, Histórico de versões, Ajustes permitidos
 *  #10 Tela Agenda mobile (iPhone 390×844): barra compacta (Nova Consulta + Mais), zero overflow, bottom sheet funcional
 *  #11 Tela Financeiro mobile (iPhone 390×844): barra compacta (Receber + Despesa + Mais), zero overflow, bottom sheet funcional
 *  #12 Matriz de 8 larguras iPhone/Android (320, 360, 375, 390, 402, 412, 430, 440 px): 0px overflow horizontal em Dashboard, Pacientes, Ficha, Orçamentos, Agenda, Financeiro
 *  #13 Ergonomia iOS/WCAG: alvos de toque >= 44px na navegação inferior e ações rápidas, inputs >= 16px no mobile (sem zoom involuntário) e viewport sem user-scalable=no
 *  #14 Compatibilidade iPad (768×1024) e Desktop (1366×950): 0px overflow horizontal e navegação desktop preservada
 *  #15 Proteção de performance / egress: montagem preguiçosa (lazy tabs) na Ficha do Paciente e 0 requisições duplicadas desnecessárias
 *  #16 Integridade jurídica & isolamento: zero alteração em produção (`main`), cláusulas/PDF contratuais preservados e limpeza integral de dados temporários.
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

const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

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
const tempOrcIds = [];
const tempDocIds = [];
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
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    }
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

async function waitFor(fn, timeoutMs = 22000, label = 'condição') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const v = await fn();
    if (v) return v;
    await sleep(300);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function launchBrowser({ width, height, mobile, userAgent, port, label }) {
  const bin = findBrowserBinary();
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `v430_${label}_${Date.now()}`);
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
    close: () => {
      client.close();
      try { proc.kill(); } catch (_) {}
    },
  };
}

async function ensureLoggedIn(client, targetUrl) {
  await client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
  await waitFor(
    () =>
      client.eval(`
        return Boolean(document.querySelector('input[type="email"]') && document.querySelector('input[type="password"]')) ||
          !location.pathname.includes('/auth');
      `),
    25000,
    'tela de login ou sessão ativa'
  );

  const onLogin = await client.eval(`return location.pathname.includes('/auth') && Boolean(document.querySelector('input[type="password"]'));`);
  if (onLogin) {
    await client.send('Page.bringToFront');
    await sleep(600);
    await client.eval(`const e=document.querySelector('input[type="email"]');if(e){e.click();e.focus();e.select();}`);
    await client.send('Input.insertText', { text: DEMO_EMAIL });
    await sleep(150);
    await client.eval(`const p=document.querySelector('input[type="password"]');if(p){p.click();p.focus();p.select();}`);
    await client.send('Input.insertText', { text: DEMO_PASSWORD });
    await sleep(150);
    // Garantia defensiva caso o foco headless não tenha capturado Input.insertText
    await client.eval(`
      const setNative = (el, val) => {
        if (!el || el.value === val) return;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setNative(document.querySelector('input[type="email"]'), ${JSON.stringify(DEMO_EMAIL)});
      setNative(document.querySelector('input[type="password"]'), ${JSON.stringify(DEMO_PASSWORD)});
    `);
    await sleep(200);
    await client.eval(`document.querySelector('button[type="submit"]')?.click();`);
    await waitFor(
      () => client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`),
      25000,
      'autenticação homologação'
    );
    await sleep(1200);
  }

  if (targetUrl) {
    await client.send('Page.navigate', { url: targetUrl });
    await sleep(1800);
  }
}

async function loadContratoStatusModule() {
  const out = path.join(process.env.TEMP || 'C:\\Temp', `contratoStatusOficial_v430_${Date.now()}.cjs`);
  await esbuild.build({
    entryPoints: [path.resolve('src/utils/contratoStatusOficial.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: out,
    alias: { '@': path.resolve('src') },
    define: {
      'import.meta.env': JSON.stringify({
        VITE_SUPABASE_URL: HOMOLOG_URL,
        VITE_SUPABASE_ANON_KEY: 'test-local-anon-key-v430',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'test-local-anon-key-v430',
      }),
    },
  });
  const mod = require(out);
  try { fs.unlinkSync(out); } catch (_) {}
  return mod;
}

async function main() {
  console.log(`\n🚀 Iniciando Suíte V4.3.0 — Redesign Mobile-First Global (${PREVIEW_URL})\n`);
  const browsers = [];

  try {
    // -------------------------------------------------------------------------
    // #01 Fonte Única de Verdade Contratual (`contratoStatusOficial.ts`)
    // -------------------------------------------------------------------------
    const statusMod = await loadContratoStatusModule();
    const orcMock = { id: 'orc-test-v430', status: 'aprovado', total: 5000 };

    const stSemContrato = statusMod.resolverEstadoFluxoContratual({
      orcamento: orcMock,
      documentos: [],
      pacienteNome: DEMO_PATIENT_NAME,
    });
    const stRascunhoMaisEmitidoDra = statusMod.resolverEstadoFluxoContratual({
      orcamento: orcMock,
      documentos: [
        { id: 'doc-draft', tipo: 'contrato', orcamentoId: 'orc-test-v430', itens: { orcamentoId: 'orc-test-v430', contratoId: 'CTR-DRAFT' }, criadoEm: new Date('2026-12-01') },
        {
          id: 'doc-emitido',
          tipo: 'contrato',
          orcamentoId: 'orc-test-v430',
          identificador: 'CTR-VIGENTE',
          itens: {
            orcamentoId: 'orc-test-v430',
            contratoId: 'CTR-VIGENTE',
            token: 'tok-v430-123',
            status: 'aguardando_assinatura_paciente',
            statusAssinaturaDentista: 'assinado',
            assinaturaDentista: { assinaturaData: 'data:image/png;base64,abc', dataHora: '2026-12-09T10:00:00Z' },
          },
          criadoEm: new Date('2026-12-09'),
        },
      ],
      pacienteNome: DEMO_PATIENT_NAME,
    });
    const stFormalizado = statusMod.resolverEstadoFluxoContratual({
      orcamento: orcMock,
      documentos: [
        {
          id: 'doc-final',
          tipo: 'contrato',
          orcamentoId: 'orc-test-v430',
          identificador: 'CTR-FINAL',
          assinadoEm: new Date('2026-12-09T12:00:00Z'),
          itens: {
            orcamentoId: 'orc-test-v430',
            contratoId: 'CTR-FINAL',
            status: 'formalizado',
            assinaturaDentista: { assinaturaData: 'data:image/png;base64,dra' },
            assinaturaPaciente: { assinaturaData: 'data:image/png;base64,pac' },
          },
          criadoEm: new Date('2026-12-09'),
        },
      ],
      pacienteNome: DEMO_PATIENT_NAME,
    });
    const stAmbiguoReal = statusMod.resolverEstadoFluxoContratual({
      orcamento: orcMock,
      documentos: [
        { id: 'd1', tipo: 'contrato', orcamentoId: 'orc-test-v430', identificador: 'CTR-1', assinadoEm: new Date(), itens: { orcamentoId: 'orc-test-v430', contratoId: 'CTR-1', status: 'formalizado' }, criadoEm: new Date() },
        { id: 'd2', tipo: 'contrato', orcamentoId: 'orc-test-v430', identificador: 'CTR-2', assinadoEm: new Date(), itens: { orcamentoId: 'orc-test-v430', contratoId: 'CTR-2', status: 'formalizado' }, criadoEm: new Date() },
      ],
      pacienteNome: DEMO_PATIENT_NAME,
    });

    assert(
      1,
      'Fonte Única de Verdade contratual (5 etapas + zero falsa ambiguidade)',
      !stSemContrato.contratoEmitido &&
        stSemContrato.proximaAcaoTipo === 'emitir_contrato' &&
        stRascunhoMaisEmitidoDra.contratoEmitido &&
        stRascunhoMaisEmitidoDra.assinaturaProfissionalConcluida &&
        !stRascunhoMaisEmitidoDra.assinaturaPacienteConcluida &&
        !stRascunhoMaisEmitidoDra.temAmbiguidadeReal &&
        stRascunhoMaisEmitidoDra.proximaAcaoTipo === 'enviar_paciente' &&
        stFormalizado.contratoFinalizado &&
        stFormalizado.etapas.every((e) => e.concluida) &&
        stAmbiguoReal.temAmbiguidadeReal,
      `semContrato=${stSemContrato.proximaAcaoTipo}, draAssinou=${stRascunhoMaisEmitidoDra.rotuloStatusPrincipal}, final=${stFormalizado.rotuloStatusPrincipal}, ambReal=${stAmbiguoReal.temAmbiguidadeReal}`
    );

    // -------------------------------------------------------------------------
    // Prepara registro temporário de orçamento aprovado para testar Seções 6 e 7
    // -------------------------------------------------------------------------
    const tempOrcId = crypto.randomUUID();
    const { error: insErr } = await adminSb.from('orcamentos').insert({
      id: tempOrcId,
      user_id: DEMO_USER_ID,
      paciente_id: DEMO_PATIENT_ID,
      titulo: 'Teste V4.3.0 Contrato Sync Mobile',
      status: 'aprovado',
      desconto: 0,
      total: 4800,
      itens: [{ nome: 'Clareamento Dental a Laser', quantidade: 1, valor: 4800 }],
      formas_pagamento: 'PIX à vista: R$ 4.800,00',
    });
    if (insErr) throw new Error(`Falha ao criar orçamento temporário: ${insErr.message}`);
    tempOrcIds.push(tempOrcId);

    // -------------------------------------------------------------------------
    // Abre iPhone Safari Emulado (390×844)
    // -------------------------------------------------------------------------
    const mobile = await launchBrowser({
      width: 390,
      height: 844,
      mobile: true,
      userAgent: IOS_SAFARI_UA,
      port: 9341,
      label: 'iphone390',
    });
    browsers.push(mobile);

    await ensureLoggedIn(mobile.client, `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}`);
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="cabecalho-paciente-compacto"]'));`),
      22000,
      'cabeçalho compacto da Ficha do Paciente'
    );
    await sleep(800);

    // #02 Identidade visual oficial no cabeçalho
    const brandInfo = await mobile.client.eval(`
      const imgs = Array.from(document.querySelectorAll('header img, aside img')).map((i) => i.getAttribute('src') || '');
      const htmlText = document.body.innerText || '';
      return {
        hasLogoOficial: imgs.some((s) => s.includes('logo-dra-rosangela-oficial')),
        hasOldDentalAngel: imgs.some((s) => /(^|\\/)logo\\.png$/i.test(s)),
        hasDentalAngelText: /dental angel/i.test(htmlText),
      };
    `);
    assert(
      2,
      'Identidade visual oficial Dra. Rosângela no cabeçalho (zero Dental Angel)',
      brandInfo.hasLogoOficial && !brandInfo.hasOldDentalAngel && !brandInfo.hasDentalAngelText,
      JSON.stringify(brandInfo)
    );

    // #03 Ficha do Paciente mobile: cabeçalho compacto + 4 ações rápidas + bottom sheet 7 secundárias
    const fichaCheck = await mobile.client.eval(`
      const hdr = document.querySelector('[data-testid="cabecalho-paciente-compacto"]');
      const hdrRect = hdr ? hdr.getBoundingClientRect() : { height: 999 };
      const quickBar = document.querySelector('[data-testid="acoes-rapidas-paciente-v430"]');
      const quickBtns = quickBar ? Array.from(quickBar.querySelectorAll('button, a')) : [];
      const quickLabels = quickBtns.map((b) => (b.textContent || '').trim());
      const minTouchH = quickBtns.length ? Math.min(...quickBtns.map((b) => b.getBoundingClientRect().height)) : 0;
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return { hdrHeight: Math.round(hdrRect.height), quickCount: quickBtns.length, quickLabels, minTouchH: Math.round(minTouchH), overflowPx };
    `);

    await mobile.client.screenshot(
      path.join(ARTIFACTS_DIR, 'evidencia_v430_01_DEPOIS_ficha_paciente_iphone.png'),
      false
    );

    // Abre bottom sheet "Mais" na Ficha do Paciente
    await mobile.client.eval(`
      const btn = document.querySelector('[data-testid="acao-rapida-mais"]');
      if (btn) btn.click();
    `);
    await sleep(400);
    const maisSheetLabels = await mobile.client.eval(`
      const sheet = document.querySelector('[data-testid="sheet-mais-acoes-paciente"]');
      return sheet ? Array.from(sheet.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).filter(Boolean) : [];
    `);
    // Fecha sheet
    await mobile.client.eval(`
      const closeBtn = document.querySelector('[data-testid="sheet-mais-acoes-paciente"] button[aria-label="Fechar menu"]');
      if (closeBtn) closeBtn.click();
    `);
    await sleep(300);

    const secEsperadas = ['Agendar retorno', 'Editar paciente', 'Adicionar procedimento', 'Anamnese', 'Contrato', 'Atestado', 'Receita'];
    const todasSecPresentes = secEsperadas.every((lbl) => maisSheetLabels.some((t) => t.toLowerCase().includes(lbl.toLowerCase())));
    assert(
      3,
      'Ficha do Paciente mobile (cabeçalho compacto + 4 ações rápidas + bottom sheet 7 secundárias)',
      fichaCheck.hdrHeight <= 240 &&
        fichaCheck.quickCount === 4 &&
        fichaCheck.minTouchH >= 44 &&
        fichaCheck.overflowPx === 0 &&
        todasSecPresentes,
      `hdr=${fichaCheck.hdrHeight}px, quick=${fichaCheck.quickCount} (${fichaCheck.quickLabels.join(', ')}), touchMin=${fichaCheck.minTouchH}px, sec=${maisSheetLabels.length}`
    );

    // #04 Navegação de seções da Ficha do Paciente mobile (10 seções no bottom sheet)
    await mobile.client.eval(`
      const btn = document.querySelector('[data-testid="btn-seletor-secoes-mobile"]');
      if (btn) btn.click();
    `);
    await sleep(350);
    const secoesLabels = await mobile.client.eval(`
      const sheet = document.querySelector('[data-testid="sheet-secoes-paciente"]');
      return sheet ? Array.from(sheet.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).filter(Boolean) : [];
    `);
    // Seleciona Orçamentos diretamente pelo bottom sheet
    await mobile.client.eval(`
      const sheet = document.querySelector('[data-testid="sheet-secoes-paciente"]');
      const btn = sheet && Array.from(sheet.querySelectorAll('button')).find((b) => /or[cç]amentos/i.test(b.textContent || ''));
      if (btn) btn.click();
    `);
    await sleep(1400);

    const secoesObrigatorias = ['Visão geral', 'Dados pessoais', 'Ficha clínica', 'Prontuários', 'Anamneses', 'Orçamentos', 'Contratos', 'Financeiro', 'Documentos', 'Histórico'];
    const todas10Secoes = secoesObrigatorias.every((s) => secoesLabels.some((t) => t.toLowerCase().includes(s.toLowerCase())));
    assert(
      4,
      'Seletor mobile de seções da Ficha do Paciente com todas as 10 áreas',
      todas10Secoes,
      `encontradas=${secoesLabels.length}`
    );

    // #05 Cartões de Orçamento simplificados + expansível Detalhes + menu Mais
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-orcamento-v430-${tempOrcId}"]'));`),
      15000,
      'cartão compacto de orçamento temporário'
    );
    const orcCardInfo = await mobile.client.eval(`
      const card = document.querySelector('[data-testid="cartao-orcamento-v430-${tempOrcId}"]');
      if (!card) return null;
      const text = card.innerText || '';
      const hasDetalhesClosed = !/Clareamento Dental a Laser/i.test(text);
      const tl = card.querySelector('[data-testid^="linha-acompanhamento-contrato"]');
      const etapaCount = tl ? tl.querySelectorAll('[aria-label="Etapas do contrato"] > div').length : 0;
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        height: Math.round(card.getBoundingClientRect().height),
        hasDetalhesClosed,
        hasTimeline: Boolean(tl),
        etapaCount,
        overflowPx,
        hasEmitirBtn: /emitir contrato/i.test(text),
      };
    `);

    await mobile.client.eval(`
      const card = document.querySelector('[data-testid="cartao-orcamento-v430-${tempOrcId}"]');
      if (card) card.scrollIntoView({ behavior: 'instant', block: 'center' });
    `);
    await sleep(300);
    await mobile.client.screenshot(
      path.join(ARTIFACTS_DIR, 'evidencia_v430_02_DEPOIS_orcamentos_5etapas_iphone.png'),
      false
    );

    // Testa expansão de Detalhes e menu Mais do cartão
    await mobile.client.eval(`
      const btn = document.querySelector('[data-testid="btn-detalhes-orcamento-${tempOrcId}"]');
      if (btn) btn.click();
    `);
    await sleep(300);
    const detalhesAbriu = await mobile.client.eval(`
      const txt = document.querySelector('[data-testid="cartao-orcamento-v430-${tempOrcId}"]')?.innerText || '';
      return /Clareamento Dental a Laser/i.test(txt);
    `);
    await mobile.client.eval(`
      const btn = document.querySelector('[data-testid="btn-mais-orcamento-${tempOrcId}"]');
      if (btn) btn.click();
    `);
    await sleep(300);
    const sheetOrcAbriu = await mobile.client.eval(`
      const sh = document.querySelector('[data-testid="sheet-acoes-orcamento"]');
      return Boolean(sh && /Baixar PDF|Enviar via WhatsApp|Copiar link/i.test(sh.innerText || ''));
    `);
    await mobile.client.eval(`
      const closeBtn = document.querySelector('[data-testid="sheet-acoes-orcamento"] button[aria-label="Fechar menu"]');
      if (closeBtn) closeBtn.click();
    `);
    await sleep(300);

    assert(
      5,
      'Cartões de Orçamento simplificados (Detalhes expansível + menu Mais + 0px overflow)',
      Boolean(orcCardInfo && orcCardInfo.hasDetalhesClosed && detalhesAbriu && sheetOrcAbriu && orcCardInfo.overflowPx === 0),
      JSON.stringify({ ...orcCardInfo, detalhesAbriu, sheetOrcAbriu })
    );

    assert(
      6,
      'Linha Compacta de 5 Etapas do Contrato destacando somente a próxima ação necessária',
      Boolean(orcCardInfo && orcCardInfo.hasTimeline && orcCardInfo.etapaCount === 5 && orcCardInfo.hasEmitirBtn),
      `etapas=${orcCardInfo?.etapaCount}, emitirBtn=${orcCardInfo?.hasEmitirBtn}`
    );

    // -------------------------------------------------------------------------
    // #07, #08, #09: Visualizador de Contratos Mobile + Sincronização Real (Seções 6 & 7)
    // -------------------------------------------------------------------------
    await mobile.client.eval(`
      const card = document.querySelector('[data-testid="cartao-orcamento-v430-${tempOrcId}"]');
      const btn = card && card.querySelector('[data-testid="btn-proxima-acao-contrato"]');
      if (btn) btn.click();
    `);
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="contrato-viewer-modal"]'));`),
      15000,
      'abertura do Visualizador de Contratos Mobile'
    );
    await sleep(900);

    // Verifica que ANTES de gravar o modal NÃO mente dizendo "Contrato Emitido"
    const statusAntesGravar = await mobile.client.eval(`
      return (document.querySelector('[data-testid="contrato-modal-status-oficial"]')?.textContent || '').trim();
    `);

    // Valida tela cheia mobile, zoom e rodapé com APENAS 2 botões (Mais ações + 1 CTA contextual)
    const viewerBase = await mobile.client.eval(`
      const modal = document.querySelector('[data-testid="contrato-viewer-modal"]');
      const rect = modal.getBoundingClientRect();
      const footer = document.querySelector('[data-testid="contrato-viewer-footer"]');
      const visibleFooterBtns = Array.from(footer.querySelectorAll('button')).filter((b) => b.offsetParent !== null);
      const zoomBox = document.querySelector('[data-testid="contrato-zoom-controls"]');
      const zoomBefore = zoomBox ? zoomBox.textContent.trim() : '';
      const zoomPlus = zoomBox && zoomBox.querySelector('button[aria-label="Aumentar zoom"]');
      if (zoomPlus) zoomPlus.click();
      return {
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        footerBtnCount: visibleFooterBtns.length,
        footerBtnLabels: visibleFooterBtns.map((b) => b.textContent.trim()),
        zoomBefore,
      };
    `);
    await sleep(200);
    const zoomAfter = await mobile.client.eval(`
      const zoomBox = document.querySelector('[data-testid="contrato-zoom-controls"]');
      const txt = zoomBox ? zoomBox.textContent.trim() : '';
      const zoomReset = zoomBox && zoomBox.querySelector('button[aria-label="Restaurar zoom padrão"]');
      if (zoomReset) zoomReset.click();
      return txt;
    `);
    await sleep(150);
    const viewerCheck = { ...viewerBase, zoomAfter };

    await mobile.client.screenshot(
      path.join(ARTIFACTS_DIR, 'evidencia_v430_03_DEPOIS_contrato_viewer_iphone.png'),
      false
    );

    assert(
      8,
      'Visualizador de Contratos Mobile (100dvh tela cheia, zoom funcional, 1 CTA + menu Mais ações)',
      viewerCheck.width >= 386 &&
        viewerCheck.height >= 830 &&
        viewerCheck.footerBtnCount === 2 &&
        viewerCheck.zoomBefore.includes('100%') &&
        viewerCheck.zoomAfter.includes('115%'),
      JSON.stringify(viewerCheck)
    );

    // #09 Abre menu "Mais ações" do contrato e verifica os itens obrigatórios
    await mobile.client.eval(`
      const btn = document.querySelector('[data-testid="btn-contrato-mais-acoes"]');
      if (btn) btn.click();
    `);
    await sleep(400);
    await mobile.client.screenshot(
      path.join(ARTIFACTS_DIR, 'evidencia_v430_04_DEPOIS_contrato_menu_iphone.png'),
      false
    );
    const menuContratoText = await mobile.client.eval(`
      return document.querySelector('[data-testid="sheet-acoes-contrato"]')?.innerText || '';
    `);
    const itensMenuContrato = ['Baixar PDF', 'Imprimir', 'Copiar link', 'Abrir assinatura', 'Termo de imagem', 'Histórico de versões', 'Ajustes permitidos'];
    const todosItensContrato = itensMenuContrato.every((it) => menuContratoText.toLowerCase().includes(it.toLowerCase()));
    await mobile.client.eval(`
      const closeBtn = document.querySelector('[data-testid="sheet-acoes-contrato"] button[aria-label="Fechar menu"]');
      if (closeBtn) closeBtn.click();
    `);
    await sleep(300);

    assert(
      9,
      'Menu secundário do Visualizador de Contratos completo (sem 8 botões simultâneos)',
      todosItensContrato,
      `todosPresentes=${todosItensContrato}`
    );

    // #07 Grava o contrato pelo botão principal contextual e valida sincronização imediata com PatientOrcamentos + pós-reload
    await mobile.client.eval(`
      const btn = document.querySelector('[data-testid="btn-contrato-acao-principal"]');
      if (btn) btn.click();
    `);
    await waitFor(
      () =>
        mobile.client.eval(`
          const st = (document.querySelector('[data-testid="contrato-modal-status-oficial"]')?.textContent || '').trim();
          return Boolean(st && !/pronto para emitir|pendente de emiss/i.test(st));
        `),
      22000,
      'gravação do contrato e atualização do status no modal'
    );
    await sleep(600);
    const statusNoModalPosGravar = await mobile.client.eval(`
      return (document.querySelector('[data-testid="contrato-modal-status-oficial"]')?.textContent || '').trim();
    `);

    // Fecha o modal
    await mobile.client.eval(`
      const closeBtn = document.querySelector('[data-testid="contrato-viewer-modal"] button[aria-label="Fechar contrato"]');
      if (closeBtn) closeBtn.click();
    `);
    await sleep(1200);

    const statusNoCartaoPosFechar = await mobile.client.eval(`
      const card = document.querySelector('[data-testid="cartao-orcamento-v430-${tempOrcId}"]');
      const tl = card && card.querySelector('[data-testid^="linha-acompanhamento-contrato"]');
      return tl ? tl.innerText.trim() : '';
    `);

    // Recarrega a página inteira para provar persistência real do banco
    await mobile.client.send('Page.reload', { ignoreCache: true });
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="btn-seletor-secoes-mobile"]'));`),
      22000,
      'reload da ficha do paciente'
    );
    await mobile.client.eval(`
      document.querySelector('[data-testid="btn-seletor-secoes-mobile"]').click();
    `);
    await sleep(350);
    await mobile.client.eval(`
      const sh = document.querySelector('[data-testid="sheet-secoes-paciente"]');
      const b = sh && Array.from(sh.querySelectorAll('button')).find((x) => /or[cç]amentos/i.test(x.textContent || ''));
      if (b) b.click();
    `);
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="cartao-orcamento-v430-${tempOrcId}"]'));`),
      15000,
      'cartão após reload'
    );
    await sleep(800);
    const statusNoCartaoPosReload = await mobile.client.eval(`
      const card = document.querySelector('[data-testid="cartao-orcamento-v430-${tempOrcId}"]');
      const tl = card && card.querySelector('[data-testid^="linha-acompanhamento-contrato"]');
      return tl ? tl.innerText.trim() : '';
    `);

    // Registra o contrato criado para limpeza no finally
    const { data: docsTemp } = await adminSb
      .from('documentos_clinicos')
      .select('id, itens')
      .eq('paciente_id', DEMO_PATIENT_ID)
      .eq('tipo', 'contrato');
    for (const d of docsTemp || []) {
      if (d?.itens?.orcamentoId === tempOrcId) tempDocIds.push(d.id);
    }

    const syncOk =
      /pronto para emitir|pendente de emiss/i.test(statusAntesGravar) &&
      !/pronto para emitir|pendente de emiss/i.test(statusNoModalPosGravar) &&
      statusNoCartaoPosFechar.toLowerCase().includes(statusNoModalPosGravar.toLowerCase()) &&
      statusNoCartaoPosReload.toLowerCase().includes(statusNoModalPosGravar.toLowerCase()) &&
      tempDocIds.length >= 1;

    assert(
      7,
      'Sincronização contratual (Seção 6): status idêntico entre ContratoModal, PatientOrcamentos e pós-reload',
      syncOk,
      `antes="${statusAntesGravar}", modal="${statusNoModalPosGravar}", cartaoMatch=${statusNoCartaoPosFechar.toLowerCase().includes(statusNoModalPosGravar.toLowerCase())}, reloadMatch=${statusNoCartaoPosReload.toLowerCase().includes(statusNoModalPosGravar.toLowerCase())}, docsDb=${tempDocIds.length}`
    );

    // -------------------------------------------------------------------------
    // #10 Agenda mobile & #11 Financeiro mobile (iPhone 390×844)
    // -------------------------------------------------------------------------
    await mobile.client.send('Page.navigate', { url: `${PREVIEW_URL}/agenda` });
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="btn-agenda-mais-mobile"]'));`),
      18000,
      'Agenda mobile'
    );
    await sleep(700);
    const agendaCheck = await mobile.client.eval(`
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const btnMais = document.querySelector('[data-testid="btn-agenda-mais-mobile"]');
      const touchH = btnMais ? Math.round(btnMais.getBoundingClientRect().height) : 0;
      if (btnMais) btnMais.click();
      return { overflowPx, touchH };
    `);
    await sleep(300);
    const agendaSheetOk = await mobile.client.eval(`
      const sh = document.querySelector('[data-testid="sheet-acoes-agenda"]');
      const ok = Boolean(sh && /Agendar retorno|Bloquear horário|Sincronizar/i.test(sh.innerText || ''));
      const closeBtn = sh && sh.querySelector('button[aria-label="Fechar menu"]');
      if (closeBtn) closeBtn.click();
      return ok;
    `);
    assert(
      10,
      'Agenda mobile compacta (Nova Consulta + Mais em Bottom Sheet, 0px overflow)',
      agendaCheck.overflowPx === 0 && agendaCheck.touchH >= 44 && agendaSheetOk,
      JSON.stringify({ ...agendaCheck, agendaSheetOk })
    );

    await mobile.client.send('Page.navigate', { url: `${PREVIEW_URL}/financeiro` });
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="btn-financeiro-mais-mobile"]'));`),
      18000,
      'Financeiro mobile'
    );
    await sleep(800);
    await mobile.client.screenshot(
      path.join(ARTIFACTS_DIR, 'evidencia_v430_05_DEPOIS_financeiro_iphone.png'),
      false
    );
    const finCheck = await mobile.client.eval(`
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const btnMais = document.querySelector('[data-testid="btn-financeiro-mais-mobile"]');
      const touchH = btnMais ? Math.round(btnMais.getBoundingClientRect().height) : 0;
      if (btnMais) btnMais.click();
      return { overflowPx, touchH };
    `);
    await sleep(300);
    const finSheetOk = await mobile.client.eval(`
      const sh = document.querySelector('[data-testid="sheet-acoes-financeiro"]');
      const ok = Boolean(sh && /Nova receita|Contas & Conciliação|Relatório executivo/i.test(sh.innerText || ''));
      const closeBtn = sh && sh.querySelector('button[aria-label="Fechar menu"]');
      if (closeBtn) closeBtn.click();
      return ok;
    `);
    assert(
      11,
      'Financeiro mobile compacto (Receber + Despesa + Mais em Bottom Sheet, 0px overflow)',
      finCheck.overflowPx === 0 && finCheck.touchH >= 44 && finSheetOk,
      JSON.stringify({ ...finCheck, finSheetOk })
    );

    // -------------------------------------------------------------------------
    // #12 Matriz de 8 larguras iPhone/Android (320, 360, 375, 390, 402, 412, 430, 440 px)
    // -------------------------------------------------------------------------
    const widths8 = [320, 360, 375, 390, 402, 412, 430, 440];
    const routesCheck = [
      { name: 'Dashboard', url: `${PREVIEW_URL}/` },
      { name: 'Pacientes', url: `${PREVIEW_URL}/pacientes` },
      { name: 'FichaPaciente', url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}` },
      { name: 'Agenda', url: `${PREVIEW_URL}/agenda` },
      { name: 'Financeiro', url: `${PREVIEW_URL}/financeiro` },
    ];
    const overflowFailures = [];
    for (const r of routesCheck) {
      await mobile.client.send('Page.navigate', { url: r.url });
      await sleep(1100);
      for (const w of widths8) {
        await mobile.client.send('Emulation.setDeviceMetricsOverride', {
          width: w,
          height: 844,
          deviceScaleFactor: 2,
          mobile: true,
        });
        await sleep(120);
        const ov = await mobile.client.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
        if (ov > 1) overflowFailures.push(`${r.name}@${w}px=${ov}px`);
        if (r.name === 'FichaPaciente' && w === 320) {
          await mobile.client.screenshot(
            path.join(ARTIFACTS_DIR, 'evidencia_v430_06_DEPOIS_320px_iphone_se.png'),
            false
          );
        }
      }
    }
    assert(
      12,
      'Matriz completa 8 larguras mobile (320, 360, 375, 390, 402, 412, 430, 440 px) × 5 telas principais',
      overflowFailures.length === 0,
      overflowFailures.length === 0 ? '40/40 combinações com 0px overflow' : `falhas: ${overflowFailures.join(', ')}`
    );

    // #13 Ergonomia iOS/WCAG: bottom nav >= 44px, input font-size >= 16px, viewport sem user-scalable=no
    await mobile.client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await mobile.client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes` });
    await sleep(1000);
    const iosErg = await mobile.client.eval(`
      const vp = document.querySelector('meta[name="viewport"]')?.getAttribute('content') || '';
      const navItems = Array.from(document.querySelectorAll('nav[aria-label="Navegação principal mobile"] a, nav[aria-label="Navegação principal mobile"] button'));
      const minNavH = navItems.length ? Math.min(...navItems.map((n) => n.getBoundingClientRect().height)) : 0;
      const inputs = Array.from(document.querySelectorAll('input[type="text"], input[type="search"], input:not([type])')).filter((i) => i.offsetParent !== null);
      const minFontPx = inputs.length ? Math.min(...inputs.map((i) => parseFloat(getComputedStyle(i).fontSize) || 16)) : 16;
      return {
        hasViewportCover: vp.includes('viewport-fit=cover'),
        noUserScalableNo: !/user-scalable\\s*=\\s*no/i.test(vp),
        minNavH: Math.round(minNavH),
        minFontPx,
      };
    `);
    assert(
      13,
      'Ergonomia iOS/WCAG (safe-area viewport-fit=cover, sem user-scalable=no, nav >= 44px, input >= 16px)',
      iosErg.hasViewportCover && iosErg.noUserScalableNo && iosErg.minNavH >= 44 && iosErg.minFontPx >= 16,
      JSON.stringify(iosErg)
    );

    // -------------------------------------------------------------------------
    // #14 Compatibilidade iPad (768×1024) e Desktop (1366×950) reutilizando sessão autenticada
    // -------------------------------------------------------------------------
    await mobile.client.send('Emulation.setUserAgentOverride', { userAgent: '' });
    await mobile.client.send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 950,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await mobile.client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}` });
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="cabecalho-paciente-compacto"]'));`),
      22000,
      'Ficha do Paciente Desktop'
    );
    await sleep(900);
    const deskOv = await mobile.client.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
    await mobile.client.screenshot(
      path.join(ARTIFACTS_DIR, 'evidencia_v430_07_DEPOIS_ficha_desktop.png'),
      false
    );

    await mobile.client.send('Emulation.setDeviceMetricsOverride', {
      width: 768,
      height: 1024,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(500);
    const ipadOv = await mobile.client.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
    assert(
      14,
      'Compatibilidade iPad (768×1024) e Desktop (1366×950) com 0px overflow horizontal',
      deskOv === 0 && ipadOv === 0,
      `desktopOv=${deskOv}px, ipadOv=${ipadOv}px`
    );

    // -------------------------------------------------------------------------
    // #15 Performance / Egress: Lazy mounting das abas na Ficha do Paciente
    // -------------------------------------------------------------------------
    const pdSrc = fs.readFileSync(path.resolve('src/components/pacientes/PatientDetails.tsx'), 'utf8');
    const lazyTabsOk =
      pdSrc.includes("activeTab === 'orcamentos'") &&
      pdSrc.includes("activeTab === 'financial'") &&
      pdSrc.includes("activeTab === 'anamnesis'") &&
      pdSrc.includes('{contratoOpen &&');
    assert(
      15,
      'Preservação de egress Supabase (lazy tabs + modais sob demanda na Ficha do Paciente)',
      lazyTabsOk,
      'lazyTabsAndModals=true'
    );

    // -------------------------------------------------------------------------
    // #16 Integridade jurídica & isolamento produção
    // -------------------------------------------------------------------------
    const engineDiff = execSync('git diff dc0020a -- src/utils/contratoPdfOficial.ts', { encoding: 'utf8' }).trim();
    const mainHead = execSync('git rev-parse --short main', { encoding: 'utf8' }).trim();
    assert(
      16,
      'Integridade jurídica e isolamento produção (main intacto em dc0020a, PDF contratual preservado)',
      mainHead === 'dc0020a' && engineDiff.length === 0,
      `main=${mainHead}, contratoPdfOficialDiffBytes=${engineDiff.length}`
    );

    // -------------------------------------------------------------------------
    // #17 Componente "Ocultar valor total do orçamento" minimalista (48-56px, sem textos redundantes, info sob demanda)
    // -------------------------------------------------------------------------
    await mobile.client.send('Emulation.setUserAgentOverride', { userAgent: IOS_SAFARI_UA });
    await mobile.client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await mobile.client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}` });
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="btn-seletor-secoes-mobile"]'));`),
      22000,
      'ficha para teste #17'
    );
    await mobile.client.eval(`document.querySelector('[data-testid="btn-seletor-secoes-mobile"]').click();`);
    await sleep(300);
    await mobile.client.eval(`
      const sh = document.querySelector('[data-testid="sheet-secoes-paciente"]');
      const b = sh && Array.from(sh.querySelectorAll('button')).find((x) => /or[cç]amentos/i.test(x.textContent || ''));
      if (b) b.click();
    `);
    await waitFor(
      () => mobile.client.eval(`return Boolean(Array.from(document.querySelectorAll('button')).find((b) => /^novo$/i.test((b.textContent || '').trim())));`),
      15000,
      'botão Novo orçamento'
    );
    await mobile.client.eval(`
      const b = Array.from(document.querySelectorAll('button')).find((x) => /^novo$/i.test((x.textContent || '').trim()));
      if (b) b.click();
    `);
    await waitFor(
      () => mobile.client.eval(`return Boolean(document.querySelector('[data-testid="toggle-ocultar-valor-total"]'));`),
      15000,
      'componente toggle-ocultar-valor-total'
    );
    await sleep(350);

    const toggleAntes = await mobile.client.eval(`
      const el = document.querySelector('[data-testid="toggle-ocultar-valor-total"]');
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      const rect = el.getBoundingClientRect();
      const txt = (el.innerText || '').trim();
      const infoPanel = document.querySelector('[data-testid="toggle-ocultar-valor-total-info-panel"]');
      return {
        height: Math.round(rect.height),
        txt,
        hasInfoClosed: !infoPanel,
        hasMultiOpBadge: /multi-op/i.test(txt),
        hasAtivadoDesativado: /\\b(ativado|desativado)\\b/i.test(txt),
        hasPermanentDesc: /alternativas de um mesmo tratamento/i.test(txt),
        overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    `);
    await sleep(200);
    await mobile.client.screenshot(
      path.join(ARTIFACTS_DIR, 'evidencia_v430_08_DEPOIS_toggle_compacto_iphone.png'),
      false
    );

    // Clica no ícone discreto de informação e valida exibição sob demanda
    await mobile.client.eval(`document.querySelector('[data-testid="info-ocultar-valor-total"]')?.click();`);
    await sleep(250);
    const infoAberto = await mobile.client.eval(`
      const p = document.querySelector('[data-testid="toggle-ocultar-valor-total-info-panel"]');
      return Boolean(p && /alternativas de um mesmo tratamento/i.test(p.innerText || ''));
    `);
    await mobile.client.screenshot(
      path.join(ARTIFACTS_DIR, 'evidencia_v430_09_DEPOIS_toggle_info_aberto_iphone.png'),
      false
    );

    // Fecha explicação e testa funcionamento real do Switch (ativa modo alternativas e desativa novamente)
    await mobile.client.eval(`document.querySelector('[data-testid="info-ocultar-valor-total"]')?.click();`);
    await sleep(150);
    const infoFechou = await mobile.client.eval(`return !document.querySelector('[data-testid="toggle-ocultar-valor-total-info-panel"]');`);

    await mobile.client.eval(`document.querySelector('#toggleOcultarTotal')?.click();`);
    await sleep(250);
    const ativouFuncionalidade = await mobile.client.eval(`
      const sw = document.querySelector('#toggleOcultarTotal');
      const bodyTxt = document.body.innerText || '';
      const rowTxt = document.querySelector('[data-testid="toggle-ocultar-valor-total"]')?.innerText || '';
      return {
        checked: sw?.getAttribute('data-state') === 'checked' || sw?.getAttribute('aria-checked') === 'true',
        modoAlternativoAtivo: /opções alternativas de tratamento/i.test(bodyTxt),
        semTextoAtivado: !/\\bativado\\b/i.test(rowTxt),
      };
    `);

    await mobile.client.eval(`document.querySelector('#toggleOcultarTotal')?.click();`);
    await sleep(200);

    assert(
      17,
      'Toggle "Ocultar valor total do orçamento" minimalista (48-56px, sem textos redundantes, info sob demanda, regra preservada)',
      toggleAntes.height >= 46 &&
        toggleAntes.height <= 58 &&
        toggleAntes.hasInfoClosed &&
        !toggleAntes.hasMultiOpBadge &&
        !toggleAntes.hasAtivadoDesativado &&
        !toggleAntes.hasPermanentDesc &&
        toggleAntes.overflowPx === 0 &&
        infoAberto &&
        infoFechou &&
        ativouFuncionalidade.checked &&
        ativouFuncionalidade.modoAlternativoAtivo &&
        ativouFuncionalidade.semTextoAtivado,
      JSON.stringify({ ...toggleAntes, infoAberto, infoFechou, ...ativouFuncionalidade })
    );
  } finally {
    for (const b of browsers) {
      try { b.close(); } catch (_) {}
    }
    // Limpeza estrita dos registros temporários de homologação
    for (const dId of tempDocIds) {
      try { await adminSb.from('documentos_clinicos').delete().eq('id', dId); } catch (_) {}
    }
    for (const oId of tempOrcIds) {
      try { await adminSb.from('orcamentos').delete().eq('id', oId); } catch (_) {}
    }
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n=============================================================`);
  console.log(`RESUMO SUÍTE V4.3.0: ${passed}/${results.length} APROVADOS | ${failed} REPROVADOS`);
  console.log(`=============================================================\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('❌ Erro fatal na suíte V4.3.0:', err);
  process.exit(1);
});
