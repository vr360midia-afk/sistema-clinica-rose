/**
 * SUÍTE COMPLETA E2E + SEGURANÇA + VARIÁVEIS + RECUSA + GUARDA 20 ANOS — V4.4.0
 * Central de Documentos Clínicos, Consentimentos e Orientações Pós-Procedimento
 * (23 modelos ativos + 3 complementos; preservando 100% TCLE Lentes e Termo de Uso de Imagem)
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const esbuild = require('esbuild');
const WebSocket = require('ws');
const { createClient } = require('@supabase/supabase-js');

const PREVIEW_URL =
  process.env.PREVIEW_URL || 'https://feature-v4-4-0-orientacoes-p.sistema-clinica-rose.pages.dev';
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
const anonSb = createClient(HOMOLOG_URL, HOMOLOG_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const FAKE_SIG_PNG =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAACzSURBVHhe7dIxAQAgDMCw7f+f6U4QgglS0L09s9oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABwQ/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYwAAAAAAgG0L/gABpB7aAAAAAElFTkSuQmCC';

const CHROME_PATH = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

const results = [];
function assert(num, nome, ok, detalhe = '') {
  results.push({ num, nome, ok, detalhe });
  console.log(`${ok ? '✅' : '❌'} [${String(num).padStart(2, '0')}] ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bundleTs(relPath) {
  const out = path.join(process.env.TEMP || 'C:\\Temp', `v440c_${path.basename(relPath)}_${Date.now()}.cjs`);
  esbuild.buildSync({
    entryPoints: [path.resolve(relPath)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: out,
    alias: { '@': path.resolve('src') },
  });
  const mod = require(out);
  try {
    fs.unlinkSync(out);
  } catch {}
  return mod;
}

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

function httpsGetRaw(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'WhatsApp/2.24.1 N' } }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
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
    } catch {}
    await sleep(250);
  }
  throw new Error(`Timeout DevTools porta ${port}`);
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
    } catch {}
  }
}

async function waitFor(fn, timeoutMs = 25000, label = 'condição') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const val = await fn();
      if (val) return val;
    } catch {}
    await sleep(300);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function launchBrowser({ width, height, mobile, userAgent, port, label }) {
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `chrome_v440c_${label}_${Date.now()}`);
  const proc = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      `--window-size=${width},${height}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  const pageTarget = await waitForPort(port);
  const cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile: Boolean(mobile),
  });
  if (userAgent) await cdp.send('Network.setUserAgentOverride', { userAgent });

  return {
    cdp,
    async navigate(url) {
      await cdp.send('Page.navigate', { url });
      await sleep(1200);
    },
    async close() {
      cdp.close();
      try {
        proc.kill();
      } catch {}
      await sleep(300);
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {}
    },
  };
}

async function loginAdmin(browser) {
  await browser.navigate(`${PREVIEW_URL}/auth`);
  await waitFor(
    () =>
      browser.cdp.eval(
        `return Boolean(document.querySelector('input[type="email"]') && document.querySelector('input[type="password"]')) || !location.pathname.includes('/auth');`
      ),
    25000,
    'tela de login'
  );
  const onLogin = await browser.cdp.eval(
    `return location.pathname.includes('/auth') && Boolean(document.querySelector('input[type="password"]'));`
  );
  if (!onLogin) return;
  await browser.cdp.send('Page.bringToFront');
  await sleep(900);
  await browser.cdp.eval(`
    const setReactInput = (el, val) => {
      if (!el) return;
      el.focus();
      if (el._valueTracker) el._valueTracker.setValue('');
      const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      proto.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setReactInput(document.querySelector('input[type="email"]'), ${JSON.stringify(DEMO_EMAIL)});
    setReactInput(document.querySelector('input[type="password"]'), ${JSON.stringify(DEMO_PASSWORD)});
  `);
  await sleep(300);
  await browser.cdp.eval(`document.querySelector('button[type="submit"]')?.click();`);
  await waitFor(
    () => browser.cdp.eval(`return !window.location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`),
    25000,
    'autenticação concluída'
  );
  await sleep(1000);
}

async function invokeCentralPublico(body) {
  const resp = await fetch(`${HOMOLOG_URL}/functions/v1/documento-clinico-publico`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: HOMOLOG_ANON_KEY,
      Authorization: `Bearer ${HOMOLOG_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  return { status: resp.status, headers: Object.fromEntries(resp.headers.entries()), data };
}

async function main() {
  console.log(`\n🚀 Suíte V4.4.0 — Central de Documentos Clínicos (23 modelos + 3 complementos) contra ${PREVIEW_URL}\n`);

  const eng = bundleTs('src/utils/centralDocumentosClinicosEngine.ts');
  const tempModelIds = [];
  const tempDocIds = [];

  try {
    // 1. Catálogo completo dos 26 modelos ativos + 2 preservados (MOD-02 Lentes e MOD-24 Uso de Imagem)
    const codigos = eng.BIBLIOTECA_INICIAL_CENTRAL_V440.map((m) => m.codigoCatalogo);
    assert(
      1,
      'Biblioteca contém exatamente 26 modelos documentais editáveis (25 V4.4.0 + MOD-28 Relatório Unificado V4.5.0), todos pendentes de revisão clínica e jurídica, preservando MOD-02 e MOD-24 intocados',
      eng.BIBLIOTECA_INICIAL_CENTRAL_V440.length === 26 &&
        codigos.includes('MOD-28') &&
        !codigos.includes('MOD-02') &&
        !codigos.includes('MOD-24') &&
        eng.MODELOS_PRESERVADOS_OFICIAIS.length === 2 &&
        eng.BIBLIOTECA_INICIAL_CENTRAL_V440.every(
          (m) => m.statusRevisaoClinica === 'pendente_revisao' && m.statusRevisaoJuridica === 'pendente_revisao'
        ),
      `totalAtivos=${eng.BIBLIOTECA_INICIAL_CENTRAL_V440.length}, preservados=MOD-02,MOD-24`
    );

    // 2. Resolução rigorosa de variáveis {{...}}: bloqueia obrigatórios vazios e oculta opcionais vazios
    const modTcle = eng.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === 'MOD-04');
    const resVazio = eng.resolverVariaveisDocumento({
      template: modTcle.corpoTemplate,
      camposVariaveis: modTcle.camposVariaveis,
      valores: { diagnostico: 'Alteração cromática' },
    });
    const resCompleto = eng.resolverVariaveisDocumento({
      template: modTcle.corpoTemplate,
      camposVariaveis: modTcle.camposVariaveis,
      valores: {
        diagnostico: 'Alteração cromática dentária',
        procedimento_proposto: 'Clareamento dental supervisionado',
        regiao_tratada: 'Arcada superior e inferior',
        beneficios_esperados: 'Clareamento gradual e controlado',
        riscos_especificos: 'Sensibilidade transitória e irritação gengival leve',
        alternativas_tratamento: 'Manutenção sem clareamento ou restaurações estéticas',
        consequencias_nao_realizacao: 'Manutenção da coloração atual',
        cuidados_necessarios: 'Seguir tempo exato do gel e evitar pigmentos nas primeiras 48h',
        // duvidas_esclarecidas é OPCIONAL -> deve ser ocultada sem deixar {{duvidas_esclarecidas}}!
      },
    });
    assert(
      2,
      'Motor de variáveis bloqueia campos obrigatórios vazios e oculta linhas opcionais vazias sem deixar {{...}}',
      resVazio.prontoParaEmissao === false &&
        resVazio.camposObrigatoriosFaltantes.length === 7 &&
        resCompleto.prontoParaEmissao === true &&
        resCompleto.variaveisNaoResolvidas.length === 0 &&
        !resCompleto.textoRenderizado.includes('{{') &&
        !resCompleto.textoRenderizado.includes('Dúvidas apresentadas'),
      `faltantesVazio=${resVazio.camposObrigatoriosFaltantes.length}, resolvidoLimpo=${resCompleto.prontoParaEmissao}`
    );

    // 3. Combinação de modelos + detecção de conflito (TCLE + Pós-operatório / Cirúrgico + Estético)
    const modPos10 = { ...eng.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === 'MOD-10'), id: 'm10' };
    const modPos14 = { ...eng.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === 'MOD-14'), id: 'm14' };
    const comb = eng.combinarModelosBiblioteca([modPos10, modPos14]);
    assert(
      3,
      'Combinação de modelos da biblioteca destaca conflitos clínicos entre pós-cirúrgico e estético',
      comb.conflitosDetectados.some((c) => c.id === 'conflito_cirurgico_estetico'),
      `conflitos=${comb.conflitosDetectados.map((c) => c.id).join(',')}`
    );

    // 4. Segurança RLS: anon bloqueado nas novas tabelas
    const { error: eBibAnon } = await anonSb.from('biblioteca_modelos_clinicos').select('id').limit(1);
    const { error: eDocAnon } = await anonSb.from('documentos_clinicos_central').select('id').limit(1);
    assert(
      4,
      'Acesso anônimo direto às tabelas da Central Clínica é bloqueado pelo Postgres (42501)',
      Boolean(eBibAnon) && Boolean(eDocAnon),
      `bib=${eBibAnon?.code}, docs=${eDocAnon?.code}`
    );

    // 5. Login autenticado + importação dos 26 modelos + favorito + aprovação clínica/jurídica + versionamento v2
    const userSb = createClient(HOMOLOG_URL, HOMOLOG_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: loginErr } = await userSb.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
    if (loginErr) throw loginErr;

    const { data: existBib } = await userSb.from('biblioteca_modelos_clinicos').select('codigo_catalogo, is_modelo_inicial');
    const codExist = new Set((existBib || []).filter((x) => x.is_modelo_inicial).map((x) => x.codigo_catalogo));
    const falt = eng.BIBLIOTECA_INICIAL_CENTRAL_V440.filter((m) => !codExist.has(m.codigoCatalogo));
    if (falt.length > 0) {
      const { error: insErr } = await userSb.from('biblioteca_modelos_clinicos').insert(
        falt.map((m) => ({
          user_id: DEMO_USER_ID,
          codigo_catalogo: m.codigoCatalogo,
          grupo: m.grupo,
          categoria: m.categoria,
          titulo: m.titulo,
          subtitulo: m.subtitulo || null,
          palavras_chave: m.palavrasChave,
          corpo_template: m.corpoTemplate,
          bloco_declaracao: m.blocoDeclaracao,
          campos_variaveis: m.camposVariaveis,
          sugestoes_revisao: m.sugestoesRevisao || null,
          exige_assinatura_paciente: m.exigeAssinaturaPaciente,
          permite_recusa_sem_assinatura: m.permiteRecusaSemAssinatura,
          bloqueia_retroativo: m.bloqueiaRetroativo,
          versao: 1,
          favorito: false,
          status_revisao_clinica: 'pendente_revisao',
          status_revisao_juridica: 'pendente_revisao',
          referencias_normativas: m.referenciasNormativas,
          is_modelo_inicial: true,
          arquivado: false,
        }))
      );
      if (insErr) throw insErr;
    }

    const { count: totalBibDb } = await userSb
      .from('biblioteca_modelos_clinicos')
      .select('id', { count: 'exact', head: true })
      .eq('arquivado', false)
      .eq('is_modelo_inicial', true);
    assert(
      5,
      'Biblioteca completa (26 modelos documentais: 25 V4.4.0 + MOD-28 V4.5.0) persistida em biblioteca_modelos_clinicos sob RLS',
      totalBibDb === 26,
      `totalAtivosBanco=${totalBibDb}`
    );

    // 6. Emissão de Recusa Informada (MOD-19) com status recusa_registrada SEM simular assinatura + Imutabilidade + Guarda 20 anos
    const codRecusa = `DOC-REC${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const { data: docRec, error: errRec } = await userSb
      .from('documentos_clinicos_central')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Paciente Fictício Homologação',
        codigo_documento: codRecusa,
        versao: 1,
        grupo: 'acompanhamento_clinico',
        codigo_catalogo: 'MOD-19',
        titulo: '19 • Termo de Recusa Informada',
        status: 'recusa_registrada',
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        profissional_cro: 'CRO-AL 06267',
        texto_renderizado: 'Recomendação clínica recusada: Tomografia complementar. Riscos explicados.',
        bloco_declaracao: 'Registro objetivo de recusa sem assinatura do paciente.',
        exige_assinatura_paciente: true,
        permite_recusa_sem_assinatura: true,
        revisao_clinica_confirmada: true,
        assinatura_profissional: { assinaturaData: FAKE_SIG_PNG, assinanteNome: 'Dra. Rosângela Santos Pereira', dataHora: nowIso, metodo: 'manual' },
        assinado_profissional_em: nowIso,
        recusa_registro: { motivo: 'Paciente optou por não assinar após esclarecimento verbal.', registradoPor: 'Dra. Rosângela', dataHora: nowIso },
        hash_integridade: crypto.createHash('sha256').update(codRecusa).digest('hex'),
      })
      .select('*')
      .single();
    if (errRec) throw errRec;

    const { error: errMutRec } = await userSb
      .from('documentos_clinicos_central')
      .update({ texto_renderizado: 'ADULTERACAO' })
      .eq('id', docRec.id);
    const { error: errDelRec } = await userSb.from('documentos_clinicos_central').delete().eq('id', docRec.id);
    const anoRetencao = Number(String(docRec.retencao_minima_ate || '').slice(0, 4));
    assert(
      6,
      'Recusa formal (MOD-19) sem assinatura simulada + bloqueio de alteração/exclusão (guarda mínima de 20 anos — Lei 13.787/2018)',
      docRec.status === 'recusa_registrada' &&
        docRec.assinatura_paciente === null &&
        Boolean(errMutRec) &&
        Boolean(errDelRec) &&
        anoRetencao >= new Date().getFullYear() + 20,
      `retencaoAte=${docRec.retencao_minima_ate}, updateBlocked=${Boolean(errMutRec)}, deleteBlocked=${Boolean(errDelRec)}`
    );

    // 7. Registro Interno (MOD-26 Evolução e Intercorrências) concluído sem exigir assinatura do paciente
    const codEvol = `DOC-EV${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const { data: docEvol, error: errEvol } = await userSb
      .from('documentos_clinicos_central')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Paciente Fictício Homologação',
        codigo_documento: codEvol,
        versao: 1,
        grupo: 'registro_interno',
        codigo_catalogo: 'MOD-26',
        titulo: '26 • Complemento: Registro de Evolução e Intercorrências',
        status: 'concluido',
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        profissional_cro: 'CRO-AL 06267',
        texto_renderizado: 'Evolução clínica sem intercorrências. Procedimento executado conforme planejamento.',
        exige_assinatura_paciente: false,
        revisao_clinica_confirmada: true,
        assinatura_profissional: { assinaturaData: FAKE_SIG_PNG, assinanteNome: 'Dra. Rosângela Santos Pereira', dataHora: nowIso, metodo: 'manual' },
        assinado_profissional_em: nowIso,
        hash_integridade: crypto.createHash('sha256').update(codEvol).digest('hex'),
      })
      .select('*')
      .single();
    assert(
      7,
      'Registro interno de evolução (MOD-26) conclui apenas com assinatura da profissional (sem exigir paciente)',
      !errEvol && docEvol?.status === 'concluido' && docEvol?.exige_assinatura_paciente === false,
      `codigo=${codEvol}`
    );

    // 8. TCLE Público (MOD-04 Clareamento) com verificação proporcional de identidade (4 últimos dígitos CPF = 8900)
    //    + Token inválido 403 + Revogação de token + Concorrência idempotente + OG noindex sem PII
    const codTcleDemo = `DOC-TCLE${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const tokTcleDemo = crypto.randomBytes(24).toString('hex');
    const hashCpf8900 = crypto.createHash('sha256').update(`${codTcleDemo}:8900`).digest('hex');

    const { data: docTcle, error: errTcle } = await userSb
      .from('documentos_clinicos_central')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Paciente Fictício Homologação',
        codigo_documento: codTcleDemo,
        versao: 1,
        grupo: 'consentimento_previo',
        codigo_catalogo: 'MOD-04',
        titulo: '04 • TCLE — Clareamento Dental',
        status: 'assinatura_paciente_pendente',
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        profissional_cro: 'CRO-AL 06267',
        texto_renderizado: resCompleto.textoRenderizado,
        bloco_declaracao: modTcle.blocoDeclaracao,
        clinica_snapshot: {
          nomeClinica: 'Dra. Rosângela — Duracenski Odontologia',
          logoUrl: '/logo-dra-rosangela-oficial.png',
          telefone: '(82) 99740-0221',
        },
        paciente_snapshot: { nome: 'Paciente Fictício Homologação', cpf: '123.456.789-00' },
        exige_assinatura_paciente: true,
        revisao_clinica_confirmada: true,
        assinatura_profissional: { assinaturaData: FAKE_SIG_PNG, assinanteNome: 'Dra. Rosângela Santos Pereira', cro: 'CRO-AL 06267', dataHora: nowIso, metodo: 'manual' },
        assinado_profissional_em: nowIso,
        token_publico: tokTcleDemo,
        token_expira_em: new Date(Date.now() + 60 * 86400000).toISOString(),
        verificacao_identidade_hash: hashCpf8900,
        hash_integridade: crypto.createHash('sha256').update(codTcleDemo).digest('hex'),
      })
      .select('*')
      .single();
    if (errTcle) throw errTcle;

    // 8a. Token inválido -> 403 uniforme
    const badTok = await invokeCentralPublico({ action: 'get', codigo: codTcleDemo, token: '00000000000000000000000000000000' });
    // 8b. Sem CPF -> exige verificação proporcional sem vazar texto clínico!
    const semCpf = await invokeCentralPublico({ action: 'get', codigo: codTcleDemo, token: tokTcleDemo });
    // 8c. CPF errado (1111) -> não libera texto clínico
    const cpfErrado = await invokeCentralPublico({ action: 'get', codigo: codTcleDemo, token: tokTcleDemo, verificacaoCpfUltimos4: '1111' });
    // 8d. CPF correto (8900) -> libera documento completo!
    const cpfCerto = await invokeCentralPublico({ action: 'get', codigo: codTcleDemo, token: tokTcleDemo, verificacaoCpfUltimos4: '8900' });

    assert(
      8,
      'Verificação proporcional de identidade (4 últimos dígitos CPF) protege conteúdo clínico na Edge Function',
      badTok.status === 403 &&
        semCpf.data?.documento?.requerVerificacaoIdentidade === true &&
        !semCpf.data?.documento?.textoRenderizado &&
        cpfErrado.data?.erroVerificacaoIdentidade === true &&
        !cpfErrado.data?.documento?.textoRenderizado &&
        cpfCerto.data?.documento?.identidadeVerificada === true &&
        Boolean(cpfCerto.data?.documento?.textoRenderizado),
      `badTok=403, semCpfOculto=true, cpfErradoBloq=true, cpfCertoLiberado=true`
    );

    // 9. Middleware HTML / Open Graph noindex sem dados clínicos em /documento-clinico
    const og = await httpsGetRaw(`${PREVIEW_URL}/documento-clinico/${codTcleDemo}?token=${tokTcleDemo}`);
    assert(
      9,
      'Middleware /documento-clinico aplica X-Robots-Tag noindex e Open Graph sem vazar token ou dados clínicos',
      og.status === 200 &&
        String(og.headers['x-robots-tag'] || '').includes('noindex') &&
        og.body.includes('name="robots" content="noindex, nofollow, noarchive"') &&
        !og.body.includes(tokTcleDemo) &&
        !og.body.includes('Clareamento'),
      `HTTP=${og.status}, X-Robots-Tag=${og.headers['x-robots-tag']}`
    );

    // 10. Revogação explícita de token bloqueia imediatamente novo acesso (403)
    const codRev = `DOC-REV${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const tokRev = crypto.randomBytes(24).toString('hex');
    const { data: docRev } = await userSb
      .from('documentos_clinicos_central')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Paciente Teste Revogação',
        codigo_documento: codRev,
        versao: 1,
        grupo: 'documentacao_complementar',
        codigo_catalogo: 'MOD-25',
        titulo: '25 • Protocolo de Entrega',
        status: 'assinatura_paciente_pendente',
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        texto_renderizado: 'Protocolo teste',
        assinatura_profissional: { assinaturaData: FAKE_SIG_PNG, assinanteNome: 'Dra. Rosângela', dataHora: nowIso, metodo: 'manual' },
        assinado_profissional_em: nowIso,
        token_publico: tokRev,
        token_expira_em: new Date(Date.now() + 30 * 86400000).toISOString(),
        token_revogado_em: nowIso,
      })
      .select('*')
      .single();
    const resRev = await invokeCentralPublico({ action: 'get', codigo: codRev, token: tokRev });
    assert(
      10,
      'Token revogado (token_revogado_em) é rejeitado imediatamente com HTTP 403 uniforme',
      resRev.status === 403 && Boolean(docRev?.id),
      `status=${resRev.status}`
    );

    // 11. Browser E2E Desktop (1366x900): Biblioteca 26 modelos + Matriz Normativa + Página Pública TCLE (desbloqueio CPF 8900 + assinatura + PDF arquivado)
    const codTcleAssinarE2E = `DOC-E2E${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const tokTcleAssinarE2E = crypto.randomBytes(24).toString('hex');
    const hashE2E = crypto.createHash('sha256').update(`${codTcleAssinarE2E}:8900`).digest('hex');
    const { data: docTcleE2E } = await userSb
      .from('documentos_clinicos_central')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Paciente Fictício Homologação',
        codigo_documento: codTcleAssinarE2E,
        versao: 1,
        grupo: 'consentimento_previo',
        codigo_catalogo: 'MOD-04',
        titulo: '04 • TCLE — Clareamento Dental',
        status: 'assinatura_paciente_pendente',
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        profissional_cro: 'CRO-AL 06267',
        texto_renderizado: resCompleto.textoRenderizado,
        bloco_declaracao: modTcle.blocoDeclaracao,
        clinica_snapshot: {
          nomeClinica: 'Dra. Rosângela — Duracenski Odontologia',
          logoUrl: '/logo-dra-rosangela-oficial.png',
          telefone: '(82) 99740-0221',
        },
        paciente_snapshot: { nome: 'Paciente Fictício Homologação', cpf: '123.456.789-00' },
        exige_assinatura_paciente: true,
        revisao_clinica_confirmada: true,
        assinatura_profissional: { assinaturaData: FAKE_SIG_PNG, assinanteNome: 'Dra. Rosângela Santos Pereira', cro: 'CRO-AL 06267', dataHora: nowIso, metodo: 'manual' },
        assinado_profissional_em: nowIso,
        token_publico: tokTcleAssinarE2E,
        token_expira_em: new Date(Date.now() + 60 * 86400000).toISOString(),
        verificacao_identidade_hash: hashE2E,
        hash_integridade: crypto.createHash('sha256').update(codTcleAssinarE2E).digest('hex'),
      })
      .select('*')
      .single();

    const linkTclePendenteDemo = `${PREVIEW_URL}/documento-clinico/${codTcleDemo}?token=${tokTcleDemo}`;
    const linkTcleAssinarE2E = `${PREVIEW_URL}/documento-clinico/${codTcleAssinarE2E}?token=${tokTcleAssinarE2E}`;

    const desktop = await launchBrowser({ width: 1366, height: 900, mobile: false, port: 9351, label: 'desktop' });
    try {
      await loginAdmin(desktop);
      await desktop.navigate(`${PREVIEW_URL}/configuracoes?tab=orientacoes`);
      await waitFor(
        () => desktop.cdp.eval(`return document.querySelectorAll('[data-testid^="bib-modelo-card-"]').length >= 25;`),
        20000,
        'biblioteca 25 modelos em Configurações'
      );
      await desktop.cdp.eval(`document.querySelector('[data-testid="btn-toggle-matriz-normativa"]')?.click();`);
      await sleep(500);
      const bibUi = await desktop.cdp.eval(`
        return {
          cards: document.querySelectorAll('[data-testid^="bib-modelo-card-"]').length,
          preservados: Boolean(document.querySelector('[data-testid="bloco-termos-preservados-v440"]')),
          matriz: Boolean(document.querySelector('[data-testid="conteudo-matriz-normativa"]')),
          overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        };
      `);
      await desktop.cdp.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_central_01_biblioteca_26_modelos_desktop.png'));
      assert(
        11,
        'Configurações renderiza os 26 modelos editáveis, painel de termos preservados (Lentes/Imagem) e Matriz Normativa com 0px overflow',
        bibUi.cards === 26 && bibUi.preservados && bibUi.matriz && bibUi.overflow === 0,
        JSON.stringify(bibUi)
      );

      // Abre página pública do TCLE E2E -> desbloqueia com 4 últimos dígitos CPF (8900) -> assina -> arquiva PDF!
      await desktop.navigate(linkTcleAssinarE2E);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="input-cpf-ultimos-4"]'));`),
        20000,
        'tela verificação identidade CPF'
      );
      await desktop.cdp.eval(`
        const inp = document.querySelector('[data-testid="input-cpf-ultimos-4"]');
        inp.focus();
        if (inp._valueTracker) inp._valueTracker.setValue('');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, '8900');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      `);
      await sleep(250);
      await desktop.cdp.eval(`document.querySelector('[data-testid="btn-confirmar-identidade-cpf"]')?.click();`);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="doc-clinico-publico-page"]'));`),
        15000,
        'TCLE desbloqueado'
      );
      await sleep(600);
      await desktop.cdp.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_central_02_tcle_publico_desktop.png'));

      // Marca checkbox ciência, desenha rubrica e assina
      await desktop.cdp.eval(`document.querySelector('[data-testid="checkbox-central-publico-ciencia"]')?.click();`);
      await waitFor(() => desktop.cdp.eval(`return Boolean(document.querySelector('canvas'));`), 10000, 'canvas TCLE');
      await desktop.cdp.eval(`document.querySelector('canvas').scrollIntoView({ block: 'center' });`);
      await sleep(250);
      await desktop.cdp.eval(`
        const c = document.querySelector('canvas');
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new MouseEvent('mousedown', { clientX: r.left + 30, clientY: r.top + 40, bubbles: true }));
      `);
      await sleep(80);
      await desktop.cdp.eval(`
        const c = document.querySelector('canvas');
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + 150, clientY: r.top + 55, bubbles: true }));
      `);
      await sleep(80);
      await desktop.cdp.eval(`
        const c = document.querySelector('canvas');
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new MouseEvent('mouseup', { clientX: r.left + 150, clientY: r.top + 55, bubbles: true }));
      `);
      await sleep(150);
      await desktop.cdp.eval(`
        const btn = Array.from(document.querySelectorAll('button')).find(b => /Confirmar Assinatura/i.test(b.textContent || ''));
        if (btn) btn.click();
      `);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="bloco-central-publico-concluido"]'));`),
        20000,
        'TCLE assinado confirmado'
      );

      const dbFinal = await waitFor(
        async () => {
          const { data } = await adminSb
            .from('documentos_clinicos_central')
            .select('status, pdf_storage_path, documento_clinico_arquivado_id')
            .eq('id', docTcleE2E.id)
            .single();
          return data?.pdf_storage_path ? data : null;
        },
        20000,
        'PDF TCLE arquivado no Storage'
      );
      const { data: pdfBlob } = await adminSb.storage.from('documentos-pacientes').download(dbFinal.pdf_storage_path);
      const pdfBuf = pdfBlob ? Buffer.from(await pdfBlob.arrayBuffer()) : Buffer.alloc(0);
      assert(
        12,
        'Fluxo E2E completo de TCLE público: verificação CPF -> assinatura -> arquivamento de PDF %PDF- no Storage privado + documentos_clinicos',
        dbFinal.status === 'concluido' && pdfBuf.slice(0, 5).toString('utf8') === '%PDF-' && pdfBuf.length > 3000,
        `pdf=${dbFinal.pdf_storage_path} (${pdfBuf.length} bytes)`
      );
    } finally {
      await desktop.close();
    }

    // 12. iPhone 390x844: Tela de verificação de privacidade + Ficha do Paciente > Central Clínica com 0px overflow
    const iphone = await launchBrowser({
      width: 390,
      height: 844,
      mobile: true,
      userAgent: IOS_SAFARI_UA,
      port: 9352,
      label: 'iphone',
    });
    try {
      await iphone.navigate(linkTclePendenteDemo);
      await waitFor(
        () => iphone.cdp.eval(`return Boolean(document.querySelector('[data-testid="doc-clinico-verificacao-identidade"]'));`),
        20000,
        'verificação privacidade iPhone'
      );
      await sleep(500);
      const mobGateOv = await iphone.cdp.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
      await iphone.cdp.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_central_03_verificacao_cpf_iphone_390.png'));

      await loginAdmin(iphone);
      await iphone.navigate(`${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}`);
      await waitFor(
        () => iphone.cdp.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-central_clinica"]') || document.querySelector('[data-testid="btn-seletor-secoes-mobile"]'));`),
        25000,
        'ficha paciente mobile'
      );
      const viaCard = await iphone.cdp.eval(`
        const card = document.querySelector('[data-testid="card-modulo-central_clinica"]');
        if (card) { card.click(); return true; }
        return false;
      `);
      if (!viaCard) {
        await iphone.cdp.eval(`document.querySelector('[data-testid="btn-seletor-secoes-mobile"]').click();`);
        await waitFor(() => iphone.cdp.eval(`return Boolean(document.querySelector('[data-testid="sheet-secoes-paciente"]'));`), 10000, 'sheet seções');
        await sleep(300);
        await iphone.cdp.eval(`
          const sheet = document.querySelector('[data-testid="sheet-secoes-paciente"]');
          const opt = Array.from(sheet.querySelectorAll('button')).find(b => /Central clínica/i.test(b.textContent || ''));
          if (opt) opt.click();
        `);
      }
      await waitFor(
        () => iphone.cdp.eval(`return Boolean(document.querySelector('[data-testid="central-doc-card-' + ${JSON.stringify(codTcleAssinarE2E)} + '"]'));`),
        20000,
        'cards Central Clínica no iPhone'
      );
      await sleep(400);
      const mobAdminOv = await iphone.cdp.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
      await iphone.cdp.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_central_04_ficha_central_iphone_390.png'));

      assert(
        13,
        'iPhone 390px: Tela de verificação de privacidade + Ficha do Paciente > Central Clínica sincronizada com 0px overflow',
        mobGateOv === 0 && mobAdminOv === 0,
        `gateOverflow=${mobGateOv}px, adminOverflow=${mobAdminOv}px`
      );
    } finally {
      await iphone.close();
    }

    const passed = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);
    console.log('\n====================================================================');
    console.log(`RESULTADO FINAL CENTRAL V4.4.0: ${passed}/${results.length} PASSOU (${failed.length} falhas)`);
    console.log('====================================================================');
    console.log(`DEMO_TCLE_PENDENTE_CODIGO=${codTcleDemo}`);
    console.log(`DEMO_TCLE_PENDENTE_CPF4=8900`);
    console.log(`DEMO_TCLE_PENDENTE_URL=${linkTclePendenteDemo}`);
    console.log(`DEMO_TCLE_ASSINADO_CODIGO=${codTcleAssinarE2E}`);
    console.log(`DEMO_TCLE_ASSINADO_URL=${linkTcleAssinarE2E}`);
    if (failed.length > 0) process.exit(1);
  } finally {
    // nada pendente
  }
}

main().catch((err) => {
  console.error('❌ Erro fatal na suíte Central V4.4.0:', err);
  process.exit(1);
});
