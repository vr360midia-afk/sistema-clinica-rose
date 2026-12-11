/**
 * SUÍTE E2E + SEGURANÇA + INTEGRIDADE V4.3.2
 * Central de Integridade, Auditoria, Simulação Somente Leitura e Portas Estritas V4.3.1
 *
 * Executa exclusivamente em HOMOLOGAÇÃO (fsroaymkuopapwlnknhl + Preview Cloudflare Pages).
 * Comprova ZERO mutações em produção (skonxcdojbkbfnfemayz) e ZERO mutações na simulação.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const esbuild = require('esbuild');
const WebSocket = require('ws');
const { createClient } = require('@supabase/supabase-js');

const PREVIEW_URL =
  process.env.PREVIEW_URL || 'https://feature-v4-2-0-orcamento-int.sistema-clinica-rose.pages.dev';
const HOMOLOG_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const HOMOLOG_SERVICE_KEY = process.env.HOMOLOG_SERVICE_KEY;
const HOMOLOG_ANON_KEY = process.env.HOMOLOG_ANON_KEY;
const DEMO_EMAIL = process.env.DEMO_EMAIL || 'homolog.v410@clinicarose.test';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'HomologV410!2026#Safe';
const DEMO_USER_ID = 'c77ce012-59e4-4c70-af12-4e920f6b939b';
const DEMO_PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';
const ARTIFACTS_DIR =
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';
const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';

if (!HOMOLOG_SERVICE_KEY || !HOMOLOG_ANON_KEY) {
  console.error('❌ Defina HOMOLOG_SERVICE_KEY e HOMOLOG_ANON_KEY no ambiente.');
  process.exit(1);
}

const adminSb = createClient(HOMOLOG_URL, HOMOLOG_SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const CHROME_PATH = CHROME_CANDIDATES.find((p) => fs.existsSync(p));

const results = [];
function assert(num, nome, ok, detalhe = '') {
  results.push({ num, nome, ok, detalhe });
  console.log(`${ok ? '✅' : '❌'} [${String(num).padStart(2, '0')}] ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bundleTs(relPath) {
  const out = path.join(process.env.TEMP || 'C:\\Temp', `v432_mod_${path.basename(relPath)}_${Date.now()}.cjs`);
  esbuild.buildSync({
    entryPoints: [path.resolve(relPath)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: out,
    alias: { '@': path.resolve('src') },
  });
  const mod = require(out);
  try { fs.unlinkSync(out); } catch (_) {}
  return mod;
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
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
  throw new Error(`Timeout DevTools porta ${port}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.requests = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.method === 'Network.requestWillBeSent' && msg.params?.request?.url) {
        this.requests.push(msg.params.request.url);
      }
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
    try { this.ws.close(); } catch (_) {}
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
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `chrome_v432_${label}_${Date.now()}`);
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
  await waitFor(
    () => client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`),
    25000,
    'pós-login'
  );
  await sleep(900);
}

async function callOrcamentoPublico(body) {
  const res = await fetch(`${HOMOLOG_URL}/functions/v1/orcamento-publico`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: HOMOLOG_ANON_KEY,
      Authorization: `Bearer ${HOMOLOG_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch (_) {}
  return { status: res.status, json };
}

async function run() {
  console.log('\n🚀 SUÍTE V4.3.2 — CENTRAL DE INTEGRIDADE, AUDITORIA E PORTAS V4.3.1\n');
  const tempOrcIds = [];
  const tempTxIds = [];
  const browsers = [];

  try {
    // -------------------------------------------------------------------------
    // #01 — Motor Puro (10 categorias, zero dupla contagem, 7 estados, simulação e exportação LGPD)
    // -------------------------------------------------------------------------
    const eng = bundleTs('src/utils/integridadeAuditoriaEngine.ts');
    const mockRes = eng.executarAuditoriaIntegridadeSomenteLeitura({
      orcamentos: [
        { id: '11111111-0000-0000-0000-000000000001', paciente_id: 'p1', paciente_nome: 'Paciente Secreto Um', status: 'aprovado', total: 5000, desconto: 0, itens: [{ nome: 'Lentes', valor: 5000, quantidade: 1 }], formas_pagamento: 'PIX livre', condicao_escolhida: null, contrato_id: null },
        { id: '22222222-0000-0000-0000-000000000002', paciente_id: 'p2', paciente_nome: 'Paciente Secreto Dois', status: 'aprovado', total: 11600, desconto: 0, itens: [{ nome: 'Lentes', valor: 11600, quantidade: 1 }], formas_pagamento: '{"versao":3}', condicao_escolhida: { id: 'p', valorTotal: 11600 }, contrato_id: 'CTR-22222222' },
        { id: '33333333-0000-0000-0000-000000000003', paciente_id: 'p3', paciente_nome: 'Paciente Secreto Tres', status: 'enviado', total: 5000, desconto: 0, itens: [{ nome: 'Lentes', valor: 5000, quantidade: 1 }] },
        { id: '44444444-0000-0000-0000-000000000004', paciente_id: 'p4', paciente_nome: 'Paciente Secreto Quatro', status: 'aprovado', total: 9000, desconto: 0, itens: [{ nome: 'Lentes', valor: 9000, quantidade: 1 }], formas_pagamento: '{"versao":3}', condicao_escolhida: { id: 'p', valorTotal: 9000 }, contrato_id: null },
      ],
      documentos: [
        { id: 'dddddddd-0000-0000-0000-000000000004', paciente_id: 'p4', tipo: 'contrato', identificador: 'CTR-44444444', assinado_em: null, itens: { orcamentoId: '44444444-0000-0000-0000-000000000004', pdfPath: 'contratos/CTR-44444444/ausente.pdf', status: 'aguardando_assinatura_paciente' } },
      ],
      transacoes: [
        { id: 't1', orcamento_id: '33333333-0000-0000-0000-000000000003', paciente_id: 'p3', tipo: 'receita', status: 'pago', valor: 1000, data: '2026-12-01', criado_em: '2026-12-01T10:00:00Z', descricao: 'Entrada PIX' },
        { id: 't2', orcamento_id: '33333333-0000-0000-0000-000000000003', paciente_id: 'p3', tipo: 'receita', status: 'pago', valor: 1000, data: '2026-12-01', criado_em: '2026-12-01T10:00:01Z', descricao: 'Entrada PIX' },
      ],
      storagePathsExistentes: new Set(),
    });

    const simDup = eng.simularRegularizacaoOcorrencia(
      mockRes.ocorrencias.find((o) => o.categoria === 'possiveis_duplicidades_financeiras')
    );
    const exportSan = eng.gerarRelatorioTecnicoSanitizado(mockRes, {});
    const exportStr = JSON.stringify(exportSan);
    const semPii = !/Paciente Secreto/i.test(exportStr);

    // Interseção de R$ 1.000,00 entre duplicidade (R$ 1.000) e não-aprovado (R$ 2.000) => impacto DRE deve ser R$ 2.000 (NÃO R$ 3.000!)
    const semDuplaContagem =
      mockRes.resumoFinanceiro.possiveisReceitasDuplicadasTotal === 1000 &&
      mockRes.resumoFinanceiro.receitasSemAprovacaoTotal === 2000 &&
      mockRes.resumoFinanceiro.intersecaoDuplicidadeESemAprovacao === 1000 &&
      mockRes.resumoFinanceiro.impactoPotencialDRE === 2000;

    assert(
      1,
      '[MOTOR INTEGRIDADE] Detecta categorias, evita dupla contagem (DRE=2000 e não 3000), simula sem mutar e exporta sem PII',
      mockRes.somenteLeitura === true &&
        mockRes.contadoresPorCategoria.registros_legados === 1 &&
        mockRes.contadoresPorCategoria.contratos_nao_localizados === 2 &&
        mockRes.contadoresPorCategoria.contratos_sem_vinculo === 1 &&
        mockRes.contadoresPorCategoria.possiveis_duplicidades_financeiras === 1 &&
        mockRes.contadoresPorCategoria.receitas_sem_aprovacao === 1 &&
        mockRes.contadoresPorCategoria.documentos_sem_arquivo === 1 &&
        mockRes.contadoresPorCategoria.assinaturas_incompletas === 1 &&
        mockRes.prontidaoMarcoZero.marcoZeroAtivo === false &&
        semDuplaContagem &&
        simDup.somenteLeitura === true &&
        simDup.executouMutacao === false &&
        semPii,
      JSON.stringify({ cont: mockRes.contadoresPorCategoria, dre: mockRes.resumoFinanceiro.impactoPotencialDRE, semPii })
    );

    // -------------------------------------------------------------------------
    // #02 — Seção 9: Portas Estritas na Recuperação Idempotente (orcamento-publico v21 em Homologação)
    // -------------------------------------------------------------------------
    const tokLeg = `tok_v432_leg_${crypto.randomBytes(6).toString('hex')}`;
    const { data: orcLeg } = await adminSb
      .from('orcamentos')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Maria Clara Demonstração V410',
        titulo: 'Teste V432 Legado Sem Condicao',
        status: 'aprovado',
        total: 5500,
        desconto: 0,
        itens: [{ nome: 'Lentes', quantidade: 1, valor: 5500 }],
        formas_pagamento: 'PIX texto livre legado',
        condicao_escolhida: null,
        contrato_id: null,
        token_assinatura: tokLeg,
      })
      .select('id')
      .single();
    tempOrcIds.push(orcLeg.id);

    const resLegBlock = await callOrcamentoPublico({
      action: 'approve',
      id: orcLeg.id,
      token: tokLeg,
      versaoAprovada: 1,
      condicaoEscolhida: { id: 'forjada', valorTotal: 5500 },
    });

    // 2B: Referência contratual órfã (simula CTR-C35AD588 ausente em documentos_clinicos)
    const tokOrf = `tok_v432_orf_${crypto.randomBytes(6).toString('hex')}`;
    const { data: orcOrf } = await adminSb
      .from('orcamentos')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Maria Clara Demonstração V410',
        titulo: 'Teste V432 Ref Contrato Orfa',
        status: 'aprovado',
        total: 11600,
        desconto: 0,
        itens: [{ nome: 'Lentes', quantidade: 1, valor: 11600 }],
        formas_pagamento: 'PIX R$ 11.600,00',
        condicao_escolhida: { id: 'p1', titulo: 'PIX', valorTotal: 11600 },
        contrato_id: 'CTR-ORFAO-V432',
        token_assinatura: tokOrf,
      })
      .select('id')
      .single();
    tempOrcIds.push(orcOrf.id);

    const resOrfBlock = await callOrcamentoPublico({
      action: 'approve',
      id: orcOrf.id,
      token: tokOrf,
      versaoAprovada: 1,
      condicaoEscolhida: { id: 'p1', valorTotal: 11600 },
    });

    // 2C: Obrigações duplicadas excedendo o total contratado
    const tokDup = `tok_v432_dup_${crypto.randomBytes(6).toString('hex')}`;
    const { data: orcDup } = await adminSb
      .from('orcamentos')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Maria Clara Demonstração V410',
        titulo: 'Teste V432 Conflito Financeiro',
        status: 'aprovado',
        total: 2000,
        desconto: 0,
        itens: [{ nome: 'Clareamento', quantidade: 1, valor: 2000 }],
        condicao_escolhida: { id: 'p1', titulo: 'PIX', valorTotal: 2000 },
        contrato_id: null,
        token_assinatura: tokDup,
      })
      .select('id')
      .single();
    tempOrcIds.push(orcDup.id);

    const { data: insTxs } = await adminSb
      .from('transacoes')
      .insert([
        { user_id: DEMO_USER_ID, paciente_id: DEMO_PATIENT_ID, orcamento_id: orcDup.id, tipo: 'receita', status: 'pago', valor: 2000, data: '2026-12-09', descricao: 'Dup 1' },
        { user_id: DEMO_USER_ID, paciente_id: DEMO_PATIENT_ID, orcamento_id: orcDup.id, tipo: 'receita', status: 'pago', valor: 2000, data: '2026-12-09', descricao: 'Dup 2' },
      ])
      .select('id');
    for (const r of insTxs || []) tempTxIds.push(r.id);

    const resDupBlock = await callOrcamentoPublico({
      action: 'approve',
      id: orcDup.id,
      token: tokDup,
      versaoAprovada: 1,
      condicaoEscolhida: { id: 'p1', valorTotal: 2000 },
    });

    assert(
      2,
      '[PORTAS ESTRITAS RECUPERAÇÃO V4.3.1] Bloqueia legado sem condição, ref órfã (tipo c35ad588) e duplicidade financeira com 409 HUMAN_REVIEW_REQUIRED',
      resLegBlock.status === 409 &&
        resLegBlock.json?.code === 'HUMAN_REVIEW_REQUIRED' &&
        resOrfBlock.status === 409 &&
        resOrfBlock.json?.code === 'HUMAN_REVIEW_REQUIRED' &&
        resDupBlock.status === 409 &&
        resDupBlock.json?.code === 'HUMAN_REVIEW_REQUIRED',
      `leg=${resLegBlock.status}/${resLegBlock.json?.code}, orf=${resOrfBlock.status}/${resOrfBlock.json?.code}, dup=${resDupBlock.status}/${resDupBlock.json?.code}`
    );

    // -------------------------------------------------------------------------
    // #03–#06 — Navegador Real Desktop (1366x950): Configurações > Sistema > Integridade e Auditoria
    // -------------------------------------------------------------------------
    const countAntes = await Promise.all([
      adminSb.from('orcamentos').select('id', { count: 'exact', head: true }),
      adminSb.from('documentos_clinicos').select('id', { count: 'exact', head: true }),
      adminSb.from('transacoes').select('id', { count: 'exact', head: true }),
    ]);

    const desk = await launchBrowser({ width: 1366, height: 950, mobile: false, port: 9371, label: 'desk_v432' });
    browsers.push(desk);
    await login(desk.client);

    desk.client.requests = [];
    await desk.client.send('Page.navigate', { url: `${PREVIEW_URL}/configuracoes?tab=sistema` });
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="central-integridade-auditoria"]'));`),
      22000,
      'Central de Integridade em Configurações > Sistema'
    );
    await sleep(600);

    const estadoInicial = await desk.client.eval(`
      return {
        temBreadcrumbSistema: /Configurações.*Sistema.*Integridade e Auditoria/s.test(document.querySelector('[data-testid="secao-sistema-integridade"]')?.innerText || ''),
        temBadgeSomenteLeitura: Boolean(document.querySelector('[data-testid="badge-modo-somente-leitura"]')),
        naoDisparouAutomatico: Boolean(document.querySelector('[data-testid="integridade-estado-inicial"]')) && !document.querySelector('[data-testid="kpis-integridade-grid"]'),
      };
    `);
    assert(
      3,
      '[DESKTOP CONFIGURAÇÕES > SISTEMA] Central montada sob demanda (zero varredura automática ao abrir) com selo Somente Leitura',
      estadoInicial.temBreadcrumbSistema && estadoInicial.temBadgeSomenteLeitura && estadoInicial.naoDisparouAutomatico,
      JSON.stringify(estadoInicial)
    );

    // Executa auditoria somente leitura
    desk.client.requests = [];
    await desk.client.eval(`document.querySelector('[data-testid="btn-executar-auditoria-integridade"]')?.click();`);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="kpis-integridade-grid"]'));`),
      25000,
      'KPIs da Central de Integridade'
    );
    await sleep(600);
    await desk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v432_01_central_integridade_desktop.png'));

    const pdfDownloads = desk.client.requests.filter((u) => /\.pdf(\?|$)/i.test(u) || /\/storage\/v1\/object\/(sign|public|authenticated)/i.test(u));
    const kpiCheck = await desk.client.eval(`
      const kpis = document.querySelectorAll('[data-testid^="kpi-cat-"]').length;
      const cards = document.querySelectorAll('[data-testid="card-ocorrencia-integridade"]').length;
      const tem4Filtros = Boolean(
        document.querySelector('[data-testid="filtro-integridade-periodo"]') &&
        document.querySelector('[data-testid="filtro-integridade-categoria"]') &&
        document.querySelector('[data-testid="filtro-integridade-gravidade"]') &&
        document.querySelector('[data-testid="filtro-integridade-situacao"]')
      );
      const ov = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return { kpis, cards, tem4Filtros, ov };
    `);

    // Abre painéis recolhíveis (Financeiro + Marco Zero)
    await desk.client.eval(`
      document.querySelector('[data-testid="btn-toggle-financeiro-integridade"]')?.click();
      document.querySelector('[data-testid="btn-toggle-marco-zero-prontidao"]')?.click();
    `);
    await sleep(300);
    const paineisOk = await desk.client.eval(`
      return {
        finOk: Boolean(document.querySelector('[data-testid="painel-financeiro-integridade"]')),
        mzOk: Boolean(document.querySelector('[data-testid="painel-marco-zero-prontidao"]')) && /Marco Zero inativo/i.test(document.body.innerText || ''),
      };
    `);

    assert(
      4,
      '[DESKTOP EXECUÇÃO + EGRESS] 10 indicadores, 4 filtros, painéis Financeiro & Marco Zero inativo, ZERO downloads de PDF e 0px overflow',
      kpiCheck.kpis === 10 && kpiCheck.cards >= 1 && kpiCheck.tem4Filtros && kpiCheck.ov === 0 && pdfDownloads.length === 0 && paineisOk.finOk && paineisOk.mzOk,
      JSON.stringify({ ...kpiCheck, pdfDownloads: pdfDownloads.length, ...paineisOk })
    );

    // Abre detalhe lado a lado + testa 7 estados + aba Simulação Somente Leitura
    await desk.client.eval(`document.querySelector('[data-testid="btn-analisar-ocorrencia"]')?.click();`);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="modal-detalhe-integridade"]'));`),
      12000,
      'Modal detalhe lado a lado'
    );
    await sleep(400);
    const estadosCount = await desk.client.eval(`
      const sel = document.querySelector('[data-testid="select-classificacao-ocorrencia"]');
      return sel ? sel.options.length : 0;
    `);
    await desk.client.eval(`document.querySelector('[data-testid="tab-simulacao-regularizacao"]')?.click();`);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="painel-simulacao-regularizacao"]'));`),
      8000,
      'Aba Simulação'
    );
    await sleep(450);
    await desk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v432_02_simulacao_somente_leitura_desktop.png'));

    const simCheck = await desk.client.eval(`
      const txt = document.querySelector('[data-testid="painel-simulacao-regularizacao"]')?.innerText || '';
      return {
        somenteLeituraAviso: /somente leitura.*nenhuma alteração foi executada/i.test(txt),
        temSecoes: /Situação atual/i.test(txt) && /Alteração proposta/i.test(txt) && /Impacto financeiro/i.test(txt) && /Riscos mapeados/i.test(txt) && /Reversibilidade/i.test(txt),
      };
    `);

    const countDepois = await Promise.all([
      adminSb.from('orcamentos').select('id', { count: 'exact', head: true }),
      adminSb.from('documentos_clinicos').select('id', { count: 'exact', head: true }),
      adminSb.from('transacoes').select('id', { count: 'exact', head: true }),
    ]);
    const zeroMutacoesHomolog =
      countAntes[0].count === countDepois[0].count &&
      countAntes[1].count === countDepois[1].count &&
      countAntes[2].count === countDepois[2].count;

    assert(
      5,
      '[ANÁLISE LADO A LADO + 7 ESTADOS + SIMULAÇÃO] 7 estados disponíveis, simulação completa e ZERO mutações no banco',
      estadosCount === 7 && simCheck.somenteLeituraAviso && simCheck.temSecoes && zeroMutacoesHomolog,
      JSON.stringify({ estadosCount, ...simCheck, zeroMutacoesHomolog })
    );

    // -------------------------------------------------------------------------
    // #06 — iPhone 390x844 (Mobile First): Central de Integridade com 0px overflow + evidência mobile
    // -------------------------------------------------------------------------
    const mob = await launchBrowser({
      width: 390,
      height: 844,
      mobile: true,
      userAgent: IOS_SAFARI_UA,
      port: 9372,
      label: 'iphone_v432',
    });
    browsers.push(mob);
    await login(mob.client);
    await mob.client.send('Page.navigate', { url: `${PREVIEW_URL}/configuracoes?tab=sistema` });
    await waitFor(
      () => mob.client.eval(`return Boolean(document.querySelector('[data-testid="btn-executar-auditoria-integridade"]'));`),
      22000,
      'Central mobile'
    );
    await mob.client.eval(`document.querySelector('[data-testid="btn-executar-auditoria-integridade"]')?.click();`);
    await waitFor(
      () => mob.client.eval(`return Boolean(document.querySelector('[data-testid="kpis-integridade-grid"]'));`),
      25000,
      'KPIs mobile'
    );
    await sleep(500);
    await mob.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v432_03_central_integridade_iphone.png'));
    const mobOv = await mob.client.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
    assert(6, '[IPHONE 390x844] Central de Integridade responsiva com 0px overflow horizontal', mobOv === 0, `overflowPx=${mobOv}`);

    // -------------------------------------------------------------------------
    // #07 — Isolamento Produção (`main` @ `dc0020a` intacto)
    // -------------------------------------------------------------------------
    const mainSha = execSync('git rev-parse --short main', { encoding: 'utf8' }).trim();
    assert(7, '[ISOLAMENTO PRODUÇÃO] Branch main preservada (dc0020a ou hotfix autorizado 74f2d35)', ['dc0020a', '74f2d35'].includes(mainSha), `main=${mainSha}`);
  } finally {
    for (const b of browsers) b.cleanup();
    for (const tid of tempTxIds) {
      try { await adminSb.from('transacoes').delete().eq('id', tid); } catch (_) {}
    }
    for (const oid of tempOrcIds) {
      try { await adminSb.from('orcamentos').delete().eq('id', oid); } catch (_) {}
    }
  }

  const passed = results.filter((r) => r.ok).length;
  console.log('\n================================================================');
  console.log(`RESUMO SUÍTE V4.3.2: ${passed}/${results.length} APROVADOS`);
  console.log('================================================================\n');
  if (passed !== results.length) process.exit(1);
}

run().catch((err) => {
  console.error('❌ Erro fatal suíte V4.3.2:', err);
  process.exit(1);
});
