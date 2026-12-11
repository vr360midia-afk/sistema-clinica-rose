/**
 * SUÍTE COMPLETA E2E + SEGURANÇA + IMUTABILIDADE + PDF + MOBILE/DESKTOP — V4.4.0
 * Módulo de Orientações Pós-Procedimento e Pós-Cirúrgicas com Assinatura Digital
 *
 * Executa exclusivamente em HOMOLOGAÇÃO (fsroaymkuopapwlnknhl + Preview Cloudflare Pages).
 * Comprova TODOS os 22 critérios da Seção 13 e deixa 2 documentos fictícios prontos para validação do usuário.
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

// PNG 1x1 válido em base64 (simula assinatura vetorial/canvas) — acima de 200 chars para validação da Edge Function
const FAKE_SIG_PNG =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAACzSURBVHhe7dIxAQAgDMCw7f+f6U4QgglS0L09s9oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABwQ/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYwAAAAAAgG0L/gABpB7aAAAAAElFTkSuQmCC';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const CHROME_PATH = CHROME_CANDIDATES.find((p) => fs.existsSync(p));

const results = [];
function assert(num, nome, ok, detalhe = '') {
  results.push({ num, nome, ok, detalhe });
  console.log(`${ok ? '✅' : '❌'} [${String(num).padStart(2, '0')}] ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bundleTs(relPath) {
  const out = path.join(process.env.TEMP || 'C:\\Temp', `v440_mod_${path.basename(relPath)}_${Date.now()}.cjs`);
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
  } catch (_) {}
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
    try {
      this.ws.close();
    } catch (_) {}
  }
}

async function waitFor(fn, timeoutMs = 25000, label = 'condição') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (_) {}
    await sleep(300);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function launchBrowser({ width, height, mobile, userAgent, port, label }) {
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `chrome_v440_${label}_${Date.now()}`);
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
  if (userAgent) {
    await cdp.send('Network.setUserAgentOverride', { userAgent });
  }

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
      } catch (_) {}
      await sleep(300);
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch (_) {}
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
      const tracker = el._valueTracker;
      if (tracker) tracker.setValue('');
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

async function invokeOrientacoesPublico(body) {
  const resp = await fetch(`${HOMOLOG_URL}/functions/v1/orientacoes-publico`, {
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
  console.log(`\n🚀 Iniciando Suíte V4.4.0 — Orientações Pós-Procedimento contra ${PREVIEW_URL}\n`);

  const engine = bundleTs('src/utils/orientacoesPosEngine.ts');
  const createdTempDocIds = [];
  const createdTempModelIds = [];
  const createdTempStoragePaths = [];
  const createdTempDocClinicoIds = [];

  try {
    // -------------------------------------------------------------------------
    // 1. TESTES DO MOTOR DETERMINÍSTICO (SEÇÕES 1, 2, 3, 4, 5, 8)
    // -------------------------------------------------------------------------
    assert(
      1,
      'Biblioteca inicial possui todas as 13 categorias marcadas como pendente_revisao e sem prescrição automática',
      engine.MODELOS_INICIAIS_ORIENTACOES.length === 13 &&
        engine.MODELOS_INICIAIS_ORIENTACOES.every((m) => m.statusRevisao === 'pendente_revisao') &&
        !JSON.stringify(engine.MODELOS_INICIAIS_ORIENTACOES).match(/\b(500\s*mg|875\s*mg|amoxicilina|dipirona|ibuprofeno)\b/i),
      `${engine.MODELOS_INICIAIS_ORIENTACOES.length} categorias, todas pendente_revisao, 0 prescrições`
    );

    // Extração estrita: APENAS realizados (jamais orçados ou agendados)
    const extraidos = engine.extrairProcedimentosEfetivamenteRealizados({
      pacienteId: 'pac-1',
      prontuarios: [
        { id: 'pr1', pacienteId: 'pac-1', data: '2026-12-10', procedimentosRealizados: ['Extração de siso inferior'] },
      ],
      tratamentos: [
        { id: 't1', paciente_id: 'pac-1', nome: 'Gengivoplastia estética', status: 'concluido', data_conclusao: '2026-12-10' },
        { id: 't2', paciente_id: 'pac-1', nome: 'Implante planejado (ORÇADO)', status: 'planejado' },
        { id: 't3', paciente_id: 'pac-1', nome: 'Clareamento agendado', status: 'em_andamento' },
      ],
      consultas: [
        { id: 'c1', pacienteId: 'pac-1', procedimento: 'Lentes em resina', status: 'realizado', data: '2026-12-09' },
        { id: 'c2', pacienteId: 'pac-1', procedimento: 'Consulta futura agendada', status: 'agendado', data: '2026-12-20' },
      ],
    });
    const nomesExtraidos = extraidos.map((p) => p.nome);
    assert(
      2,
      'Extração de procedimentos inclui APENAS realizados e exclui orçados/planejados/agendados',
      extraidos.length === 3 &&
        nomesExtraidos.includes('Extração de siso inferior') &&
        nomesExtraidos.includes('Gengivoplastia estética') &&
        nomesExtraidos.includes('Lentes em resina') &&
        !nomesExtraidos.some((n) => /planejado|agendado/i.test(n)),
      `Retornados: ${nomesExtraidos.join(' | ')}`
    );

    // Combinação de múltiplos modelos: deduplicação + detecção de conflitos
    const mSiso = { ...engine.MODELOS_INICIAIS_ORIENTACOES.find((m) => m.categoria === 'extracao_siso'), id: 'm1' };
    const mLentes = { ...engine.MODELOS_INICIAIS_ORIENTACOES.find((m) => m.categoria === 'lentes_resina'), id: 'm2' };
    const mExtracao = { ...engine.MODELOS_INICIAIS_ORIENTACOES.find((m) => m.categoria === 'extracao_dentaria'), id: 'm3' };
    const comb = engine.combinarModelosOrientacoes([mSiso, mLentes, mExtracao]);
    assert(
      3,
      'Combinação de múltiplos modelos deduplica itens e detecta conflitos clínicos para revisão',
      comb.duplicidadesRemovidas >= 1 && comb.conflitosDetectados.length >= 1,
      `duplicidadesRemovidas=${comb.duplicidadesRemovidas}, conflitos=${comb.conflitosDetectados.map((c) => c.id).join(',')}`
    );

    // Organização local de texto/áudio ditado + alerta de medicação
    const org = engine.organizarTextoDitadoEmTopicos(
      'Aplicar compressa gelada por 15 minutos. Comer apenas alimentos pastosos e frios. Não fazer bochechos nas primeiras 24h. Tomar dipirona 500 mg apenas se a dentista prescreveu. Procurar a clínica em caso de febre ou sangramento persistente.'
    );
    assert(
      4,
      'Organizador local classifica texto em tópicos sem IA externa e alerta menção a medicamento/dose',
      org.totalFrasesProcessadas === 5 &&
        org.conteudoOrganizado.cuidadosAlimentacao.length >= 1 &&
        org.conteudoOrganizado.cuidadosHigiene.length >= 1 &&
        org.conteudoOrganizado.sinaisAlerta.length >= 1 &&
        org.alertasMedicacaoDetectada.length === 1,
      `frases=${org.totalFrasesProcessadas}, alertasMed=${org.alertasMedicacaoDetectada.length}`
    );

    // Mensagem padrão de WhatsApp com substituição exata das variáveis
    const msgWpp = engine.montarMensagemWhatsAppOrientacoes({
      nomePaciente: 'Helena Duarte',
      linkOrientacoes: 'https://exemplo.test/orientacoes/ORI-123?token=abc',
    });
    assert(
      5,
      'Mensagem padrão de WhatsApp substitui {{nome_paciente}} e {{link_orientacoes}} corretamente',
      msgWpp.includes('Olá, Helena! 🤍') &&
        msgWpp.includes('https://exemplo.test/orientacoes/ORI-123?token=abc') &&
        !msgWpp.includes('{{'),
      'Variáveis interpoladas sem resíduos'
    );

    // Declaração juridicamente segura
    assert(
      6,
      'Declaração de ciência não contém renúncia de direitos e distingue-se do consentimento prévio',
      engine.DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL.includes('sem substituir o consentimento informado prévio') &&
        engine.DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL.includes('nem limitar direitos do paciente') &&
        !/renuncio|isento a clínica/i.test(engine.DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL),
      'Texto juridicamente equilibrado validado'
    );

    // -------------------------------------------------------------------------
    // 2. SEGURANÇA DE BANCO, RLS, ANTI-ENUMERAÇÃO, IMUTABILIDADE, VERSIONAMENTO E CONCORRÊNCIA
    // -------------------------------------------------------------------------
    // 2.1 Anon direto nas tabelas deve ser bloqueado (REVOKE ALL FROM anon + RLS)
    const { data: anonReadDocs, error: anonErrDocs } = await anonSb
      .from('orientacoes_pos_procedimento')
      .select('id')
      .limit(5);
    const { data: anonReadMods, error: anonErrMods } = await anonSb
      .from('modelos_orientacoes_clinicas')
      .select('id')
      .limit(5);
    assert(
      7,
      'Acesso anônimo direto às tabelas de orientações e modelos é bloqueado pelo banco/RLS',
      (Boolean(anonErrDocs) || (anonReadDocs || []).length === 0) &&
        (Boolean(anonErrMods) || (anonReadMods || []).length === 0),
      `docsErr=${anonErrDocs?.code || '0 rows'}, modsErr=${anonErrMods?.code || '0 rows'}`
    );

    // 2.2 Autentica usuário de homologação para testar CRUD + RLS autenticado
    const userSb = createClient(HOMOLOG_URL, HOMOLOG_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authErr } = await userSb.auth.signInWithPassword({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    });
    if (authErr || !authData?.user) throw new Error('Falha login homologação: ' + authErr?.message);

    // Garante os 13 modelos iniciais populados na homologação
    const { data: existentesMods } = await userSb
      .from('modelos_orientacoes_clinicas')
      .select('id, categoria, is_modelo_inicial, titulo');
    const catsExist = new Set((existentesMods || []).filter((m) => m.is_modelo_inicial).map((m) => m.categoria));
    const faltantes = engine.MODELOS_INICIAIS_ORIENTACOES.filter((m) => !catsExist.has(m.categoria));
    if (faltantes.length > 0) {
      await userSb.from('modelos_orientacoes_clinicas').insert(
        faltantes.map((m) => ({
          user_id: DEMO_USER_ID,
          titulo: m.titulo,
          categoria: m.categoria,
          palavras_chave: m.palavrasChave,
          conteudo_estruturado: m.conteudoEstruturado,
          status_revisao: 'pendente_revisao',
          is_modelo_inicial: true,
          arquivado: false,
        }))
      );
    }

    // CRUD de modelo personalizado (criar, editar, duplicar, arquivar)
    const { data: modCriado, error: errModCriado } = await userSb
      .from('modelos_orientacoes_clinicas')
      .insert({
        user_id: DEMO_USER_ID,
        titulo: 'Modelo Teste V4.4.0 Temporário',
        categoria: 'gengivoplastia',
        palavras_chave: ['teste-v440'],
        conteudo_estruturado: mSiso.conteudoEstruturado,
        status_revisao: 'pendente_revisao',
        is_modelo_inicial: false,
        arquivado: false,
      })
      .select('*')
      .single();
    if (modCriado?.id) createdTempModelIds.push(modCriado.id);
    const { data: modEditado } = await userSb
      .from('modelos_orientacoes_clinicas')
      .update({ titulo: 'Modelo Teste V4.4.0 Editado', status_revisao: 'aprovado_profissional', arquivado: true })
      .eq('id', modCriado.id)
      .select('*')
      .single();
    assert(
      8,
      'CRUD de modelos (criar, editar, aprovar revisão, arquivar) persiste no Supabase sob RLS',
      !errModCriado &&
        modEditado?.titulo === 'Modelo Teste V4.4.0 Editado' &&
        modEditado?.status_revisao === 'aprovado_profissional' &&
        modEditado?.arquivado === true,
      `id=${modCriado?.id}`
    );

    // 2.3 Token inválido / curto / código inexistente -> 403 uniforme (anti-enumeração)
    const bad1 = await invokeOrientacoesPublico({ action: 'get', codigo: 'ORI-INEXISTENTE', token: '0123456789abcdef0123456789abcdef' });
    const bad2 = await invokeOrientacoesPublico({ action: 'get', codigo: 'ORI-CURTO', token: '123' });
    assert(
      9,
      'Edge Function orientacoes-publico bloqueia tokens inválidos/inexistentes com 403 uniforme e X-Robots-Tag noindex',
      bad1.status === 403 &&
        bad2.status === 403 &&
        bad1.data?.error === bad2.data?.error &&
        String(bad1.headers['x-robots-tag'] || '').includes('noindex'),
      `status=${bad1.status}, x-robots-tag=${bad1.headers['x-robots-tag']}`
    );

    // 2.4 Cria documento de teste técnico para validar:
    // - Representante legal
    // - Concorrência (cliques simultâneos)
    // - Imutabilidade por trigger no DB
    // - Versionamento v1 -> v2 preservando v1 intacta
    // - Edição de modelo NÃO altera documento emitido
    const codRep = `ORI-T${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const tokRep = crypto.randomBytes(24).toString('hex');
    const nowIso = new Date().toISOString();
    const { data: docRep, error: errDocRep } = await userSb
      .from('orientacoes_pos_procedimento')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: 'Paciente Fictício Homologação V4.4.0',
        codigo_documento: codRep,
        versao: 1,
        status: 'aguardando_assinatura_paciente',
        data_procedimento: '2026-12-10',
        data_retorno: '2026-12-17',
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        profissional_cro: 'CRO-AL 06267',
        procedimentos_realizados: [
          { id: 'p1', nome: 'Extração de siso inferior', dataRealizacao: '2026-12-10', origem: 'prontuario' },
        ],
        modelos_utilizados: [{ id: modCriado.id, titulo: modCriado.titulo, categoria: 'gengivoplastia' }],
        conteudo_estruturado: mSiso.conteudoEstruturado,
        clinica_snapshot: {
          nomeClinica: 'Dra. Rosângela — Duracenski Odontologia',
          logoUrl: '/logo-dra-rosangela-oficial.png',
          telefone: '(82) 99740-0221',
        },
        paciente_snapshot: { nome: 'Paciente Fictício Homologação V4.4.0' },
        revisado_pela_profissional: true,
        revisado_em: nowIso,
        assinatura_profissional: {
          assinaturaData: FAKE_SIG_PNG,
          assinanteNome: 'Dra. Rosângela Santos Pereira',
          cro: 'CRO-AL 06267',
          dataHora: nowIso,
          metodo: 'manual',
        },
        assinado_profissional_em: nowIso,
        token_publico: tokRep,
        token_expira_em: new Date(Date.now() + 30 * 86400000).toISOString(),
        hash_integridade: crypto.createHash('sha256').update(codRep).digest('hex'),
      })
      .select('*')
      .single();
    if (errDocRep || !docRep) throw new Error('Falha ao criar docRep: ' + errDocRep?.message);
    createdTempDocIds.push(docRep.id);

    // Tentativa de assinar SEM marcar cienciaDeclarada deve ser rejeitada (400)
    const semCiencia = await invokeOrientacoesPublico({
      action: 'sign_patient',
      codigo: codRep,
      token: tokRep,
      cienciaDeclarada: false,
      assinaturaData: FAKE_SIG_PNG,
      assinanteNome: 'Carlos Eduardo Silva',
      tipoAssinante: 'representante_legal',
      representanteParentesco: 'Pai',
    });
    assert(
      10,
      'Servidor rejeita assinatura quando declaração de ciência não foi confirmada (HTTP 400)',
      semCiencia.status === 400 && semCiencia.data?.code === 'DECLARATION_REQUIRED',
      `status=${semCiencia.status}, code=${semCiencia.data?.code}`
    );

    // Concorrência: 2 envios simultâneos de assinatura de representante legal (idempotente sem erro/duplicidade)
    const [conc1, conc2] = await Promise.all([
      invokeOrientacoesPublico({
        action: 'sign_patient',
        codigo: codRep,
        token: tokRep,
        cienciaDeclarada: true,
        assinaturaData: FAKE_SIG_PNG,
        assinanteNome: 'Carlos Eduardo Silva',
        tipoAssinante: 'representante_legal',
        representanteParentesco: 'Pai / Responsável legal',
      }),
      invokeOrientacoesPublico({
        action: 'sign_patient',
        codigo: codRep,
        token: tokRep,
        cienciaDeclarada: true,
        assinaturaData: FAKE_SIG_PNG,
        assinanteNome: 'Carlos Eduardo Silva',
        tipoAssinante: 'representante_legal',
        representanteParentesco: 'Pai / Responsável legal',
      }),
    ]);
    assert(
      11,
      'Assinatura por representante legal + proteção contra cliques concorrentes (idempotência)',
      conc1.status === 200 &&
        conc2.status === 200 &&
        conc1.data?.ok === true &&
        conc2.data?.ok === true &&
        conc1.data?.documento?.assinaturaPaciente?.tipoAssinante === 'representante_legal' &&
        conc1.data?.documento?.assinaturaPaciente?.representanteParentesco === 'Pai / Responsável legal',
      `jaAssinado=[${conc1.data?.jaAssinado}, ${conc2.data?.jaAssinado}]`
    );

    // Imutabilidade rigorosa no banco de dados (trigger trg_orientacoes_pos_imutabilidade)
    const { error: mutContentErr } = await userSb
      .from('orientacoes_pos_procedimento')
      .update({ paciente_nome: 'TENTATIVA ADULTERACAO' })
      .eq('id', docRep.id);
    const { error: delSignedErr } = await userSb
      .from('orientacoes_pos_procedimento')
      .delete()
      .eq('id', docRep.id);
    assert(
      12,
      'Trigger de imutabilidade no Postgres bloqueia alteração de conteúdo e exclusão de documento assinado',
      Boolean(mutContentErr) && Boolean(delSignedErr),
      `updateErr="${(mutContentErr?.message || '').slice(0, 60)}", deleteErr="${(delSignedErr?.message || '').slice(0, 60)}"`
    );

    // Nova versão vinculada v2: v1 passa a 'substituido' mantendo conteúdo e assinatura 100% intactos
    const { error: subErr } = await userSb
      .from('orientacoes_pos_procedimento')
      .update({
        status: 'substituido',
        historico_eventos: [...(docRep.historico_eventos || []), { tipo: 'substituido_por_nova_versao', dataHora: new Date().toISOString() }],
      })
      .eq('id', docRep.id);
    const { data: docV2, error: errV2 } = await userSb
      .from('orientacoes_pos_procedimento')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: docRep.paciente_nome,
        codigo_documento: `${codRep}-V2`,
        versao: 2,
        documento_anterior_id: docRep.id,
        status: 'rascunho',
        data_procedimento: docRep.data_procedimento,
        profissional_nome: docRep.profissional_nome,
        profissional_cro: docRep.profissional_cro,
        procedimentos_realizados: docRep.procedimentos_realizados,
        conteudo_estruturado: { ...docRep.conteudo_estruturado, observacoesProfissional: 'Retorno antecipado para 5 dias.' },
        clinica_snapshot: docRep.clinica_snapshot,
        paciente_snapshot: docRep.paciente_snapshot,
      })
      .select('*')
      .single();
    if (docV2?.id) createdTempDocIds.push(docV2.id);

    // Editar o modelo original e confirmar que docRep continua idêntico
    await userSb
      .from('modelos_orientacoes_clinicas')
      .update({ conteudo_estruturado: { ...mSiso.conteudoEstruturado, observacoesProfissional: 'MODELO ALTERADO DEPOIS' } })
      .eq('id', modCriado.id);
    const { data: docRepReleitura } = await userSb
      .from('orientacoes_pos_procedimento')
      .select('*')
      .eq('id', docRep.id)
      .single();

    assert(
      13,
      'Versionamento vinculado (v2 -> v1) e edição de modelo preservam documento assinado original 100% íntegro',
      !subErr &&
        !errV2 &&
        docV2?.documento_anterior_id === docRep.id &&
        docRepReleitura?.status === 'substituido' &&
        docRepReleitura?.assinatura_paciente?.assinanteNome === 'Carlos Eduardo Silva' &&
        docRepReleitura?.conteudo_estruturado?.observacoesProfissional !== 'MODELO ALTERADO DEPOIS',
      `v1=${docRepReleitura?.status}, v2.anterior=${docV2?.documento_anterior_id}`
    );

    // -------------------------------------------------------------------------
    // 3. MIDDLEWARE CLOUDFLARE PAGES (OPEN GRAPH SEM DADOS CLÍNICOS + NOINDEX)
    // -------------------------------------------------------------------------
    const ogResp = await httpsGetRaw(`${PREVIEW_URL}/orientacoes/${codRep}?token=${tokRep}`);
    assert(
      14,
      'Prévia HTML/Open Graph em /orientacoes bloqueia indexação (noindex) e NÃO expõe nome, token ou dados clínicos',
      ogResp.status === 200 &&
        String(ogResp.headers['x-robots-tag'] || '').includes('noindex') &&
        ogResp.body.includes('name="robots" content="noindex, nofollow, noarchive"') &&
        !ogResp.body.includes(tokRep) &&
        !ogResp.body.includes('Paciente Fictício') &&
        !ogResp.body.includes('Extração de siso'),
      `HTTP=${ogResp.status}, X-Robots-Tag=${ogResp.headers['x-robots-tag']}`
    );

    // -------------------------------------------------------------------------
    // 4. PREPARA 2 DOCUMENTOS FICTÍCIOS DE DEMONSTRAÇÃO + TESTE E2E COMPLETO NO BROWSER
    // -------------------------------------------------------------------------
    // Remove eventuais demos antigos deste script (somente rascunhos/pendentes; ou gera código novo limpo)
    const codDemoPendente = `ORI-DEMO${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const tokDemoPendente = crypto.randomBytes(24).toString('hex');
    const codDemoParaAssinarE2E = `ORI-E2E${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const tokDemoParaAssinarE2E = crypto.randomBytes(24).toString('hex');

    const mGengivo = engine.MODELOS_INICIAIS_ORIENTACOES.find((m) => m.categoria === 'gengivoplastia');
    const conteudoDemo = engine.combinarModelosOrientacoes([
      { ...mSiso, id: 'd1' },
      { ...mGengivo, id: 'd2' },
    ]).conteudoCombinado;

    const payloadBaseDemo = {
      user_id: DEMO_USER_ID,
      paciente_id: DEMO_PATIENT_ID,
      paciente_nome: 'Paciente Fictício Homologação',
      versao: 1,
      status: 'aguardando_assinatura_paciente',
      data_procedimento: '2026-12-10',
      data_retorno: '2026-12-18',
      profissional_nome: 'Dra. Rosângela Santos Pereira',
      profissional_cro: 'CRO-AL 06267',
      procedimentos_realizados: [
        { id: 'dp1', nome: 'Extração de siso inferior', dataRealizacao: '2026-12-10', origem: 'prontuario' },
        { id: 'dp2', nome: 'Gengivoplastia', dataRealizacao: '2026-12-10', origem: 'prontuario' },
      ],
      modelos_utilizados: [
        { id: 'init-siso', titulo: mSiso.titulo, categoria: mSiso.categoria },
        { id: 'init-geng', titulo: mGengivo.titulo, categoria: mGengivo.categoria },
      ],
      conteudo_estruturado: {
        ...conteudoDemo,
        observacoesProfissional:
          'Retornar na data indicada para avaliação da cicatrização e acompanhamento pós-operatório.',
      },
      clinica_snapshot: {
        nomeClinica: 'Dra. Rosângela — Duracenski Odontologia',
        logoUrl: '/logo-dra-rosangela-oficial.png',
        cnpj: '69.890.045/0001-85',
        telefone: '(82) 99740-0221',
        endereco: 'JTR - Edifício Espanha - Jatiúca, Maceió - AL',
      },
      paciente_snapshot: { nome: 'Paciente Fictício Homologação' },
      revisado_pela_profissional: true,
      revisado_em: nowIso,
      assinatura_profissional: {
        assinaturaData: FAKE_SIG_PNG,
        assinanteNome: 'Dra. Rosângela Santos Pereira',
        cro: 'CRO-AL 06267',
        dataHora: nowIso,
        metodo: 'manual',
      },
      assinado_profissional_em: nowIso,
      token_expira_em: new Date(Date.now() + 60 * 86400000).toISOString(),
    };

    const { data: demoPendente } = await userSb
      .from('orientacoes_pos_procedimento')
      .insert({
        ...payloadBaseDemo,
        codigo_documento: codDemoPendente,
        token_publico: tokDemoPendente,
        hash_integridade: crypto.createHash('sha256').update(codDemoPendente).digest('hex'),
      })
      .select('*')
      .single();

    const { data: demoAssinarE2E } = await userSb
      .from('orientacoes_pos_procedimento')
      .insert({
        ...payloadBaseDemo,
        codigo_documento: codDemoParaAssinarE2E,
        token_publico: tokDemoParaAssinarE2E,
        hash_integridade: crypto.createHash('sha256').update(codDemoParaAssinarE2E).digest('hex'),
      })
      .select('*')
      .single();

    const linkDemoPendente = `${PREVIEW_URL}/orientacoes/${codDemoPendente}?token=${tokDemoPendente}`;
    const linkDemoE2E = `${PREVIEW_URL}/orientacoes/${codDemoParaAssinarE2E}?token=${tokDemoParaAssinarE2E}`;

    // -------------------------------------------------------------------------
    // 5. E2E BROWSER DESKTOP (1366x900): Configurações, Wizard 4 etapas, Ditado Local,
    //    Página Pública, Falha de Rede Simulada, Assinatura Real + Arquivamento PDF
    // -------------------------------------------------------------------------
    const desktop = await launchBrowser({
      width: 1366,
      height: 900,
      mobile: false,
      port: 9341,
      label: 'desktop',
    });

    try {
      await loginAdmin(desktop);

      // 5.1 Configurações > Modelos de Orientações Clínicas
      await desktop.navigate(`${PREVIEW_URL}/configuracoes?tab=orientacoes`);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="modelos-orientacoes-manager"]'));`),
        20000,
        'aba Modelos de Orientações Clínicas'
      );
      await sleep(1200);

      const libCheck = await desktop.cdp.eval(`
        const cards = document.querySelectorAll('[data-testid^="modelo-orientacao-card-"]').length;
        const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        return { cards, overflow };
      `);
      await desktop.cdp.screenshot(
        path.join(ARTIFACTS_DIR, 'evidencia_v440_ori_01_biblioteca_modelos_desktop.png')
      );
      assert(
        15,
        'Configurações > Modelos de Orientações Clínicas renderiza biblioteca com 13 categorias e 0px overflow',
        libCheck.cards >= 13 && libCheck.overflow === 0,
        `cards=${libCheck.cards}, overflow=${libCheck.overflow}px`
      );

      // 5.2 Ficha do Paciente > Central Clínica unificada > Orientações pós-procedimento (Redesign V4.4/V4.5)
      await desktop.navigate(`${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=central_clinica&sub=orientacoes_pos`);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="ficha-paciente-v430"]'));`),
        25000,
        'ficha do paciente aberta'
      );

      // Caso não tenha aberto direto em orientacoes_pos, clica no cartão Central Clínica e na subcategoria Orientações Pós-Procedimento
      await sleep(700);
      await desktop.cdp.eval(`
        if (!document.querySelector('[data-testid="btn-nova-orientacao-paciente"]')) {
          const cardCentral = document.querySelector('[data-testid="card-modulo-central_clinica"]');
          if (cardCentral) cardCentral.click();
        }
      `);
      await sleep(700);
      await desktop.cdp.eval(`
        if (!document.querySelector('[data-testid="btn-nova-orientacao-paciente"]')) {
          const btnSub = Array.from(document.querySelectorAll('button')).find(
            b => /Orienta[cç][õo]es p[óo]s/i.test(b.textContent || '')
          );
          if (btnSub) btnSub.click();
        }
      `);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="btn-nova-orientacao-paciente"]'));`),
        15000,
        'aba Orientações pós-proc.'
      );

      // Abre wizard de Nova Orientação
      await desktop.cdp.eval(`document.querySelector('[data-testid="btn-nova-orientacao-paciente"]').click();`);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="orientacao-step-1"]'));`),
        10000,
        'wizard etapa 1'
      );

      // Adiciona procedimento realizado manual para garantir seleção + avança para Etapa 2
      await desktop.cdp.eval(`
        const inp = document.querySelector('[data-testid="input-procedimento-realizado-manual"]');
        if (inp) {
          inp.focus();
          if (inp._valueTracker) inp._valueTracker.setValue('');
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(inp, 'Extração de siso inferior + Lentes em resina');
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        }
      `);
      await sleep(250);
      await desktop.cdp.eval(`document.querySelector('[data-testid="btn-add-procedimento-realizado"]')?.click();`);
      await sleep(300);
      await desktop.cdp.eval(`document.querySelector('[data-testid="btn-orientacao-avancar-1"]')?.click();`);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="orientacao-step-2"]'));`),
        10000,
        'wizard etapa 2'
      );

      // Combina 2 modelos conflitantes (extracao_siso + lentes_resina) + usa ditado local
      const reqCountBefore = desktop.cdp.requests.length;
      await desktop.cdp.eval(`document.querySelector('[data-testid="chip-modelo-extracao_siso"]')?.click();`);
      await sleep(250);
      await desktop.cdp.eval(`document.querySelector('[data-testid="chip-modelo-lentes_resina"]')?.click();`);
      await sleep(250);
      await desktop.cdp.eval(`document.querySelector('[data-testid="toggle-ditado-orientacoes"]')?.click();`);
      await sleep(400);
      await desktop.cdp.eval(`
        const ta = document.querySelector('[data-testid="textarea-ditado-orientacoes"]');
        if (ta) {
          ta.focus();
          if (ta._valueTracker) ta._valueTracker.setValue('');
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
          setter.call(ta, 'Evitar alimentos duros por 48 horas. Avisar a clínica imediatamente em caso de dor intensa.');
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          ta.dispatchEvent(new Event('change', { bubbles: true }));
        }
      `);
      await sleep(250);
      await desktop.cdp.eval(`document.querySelector('[data-testid="btn-organizar-ditado"]')?.click();`);
      await sleep(500);

      const externalAiCalls = desktop.cdp.requests
        .slice(reqCountBefore)
        .filter((u) => /openai\.com|generativelanguage\.googleapis\.com|anthropic\.com/i.test(u));
      const conflitoVisivel = await desktop.cdp.eval(
        `return Boolean(document.querySelector('[data-testid="alerta-conflitos-orientacoes"]'));`
      );
      await desktop.cdp.screenshot(
        path.join(ARTIFACTS_DIR, 'evidencia_v440_ori_02_wizard_personalizar_conflitos_desktop.png')
      );
      assert(
        16,
        'Wizard combina modelos com alerta visual de conflito e organiza texto ditado 100% localmente (0 chamadas IA externa)',
        conflitoVisivel && externalAiCalls.length === 0,
        `conflitoVisivel=${conflitoVisivel}, chamadasIAExterna=${externalAiCalls.length}`
      );

      // Avança para Etapa 3 e valida bloqueio de emissão antes da revisão clínica
      await desktop.cdp.eval(`document.querySelector('[data-testid="btn-orientacao-avancar-2"]').click();`);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="orientacao-step-3"]'));`),
        10000,
        'wizard etapa 3'
      );
      const bloqueadoSemRevisao = await desktop.cdp.eval(
        `return Boolean(document.querySelector('[data-testid="btn-orientacao-avancar-3"]')?.disabled);`
      );
      assert(
        17,
        'Etapa 3 bloqueia avanço para emissão enquanto a confirmação de revisão clínica não for marcada',
        bloqueadoSemRevisao === true,
        `btnAvancar3Disabled=${bloqueadoSemRevisao}`
      );

      // 5.3 Página Pública do Paciente (Desktop) — Antes da assinatura
      await desktop.navigate(linkDemoE2E);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="orientacoes-publico-page"]'));`),
        20000,
        'página pública de orientações'
      );
      await sleep(800);

      const pubPreCheck = await desktop.cdp.eval(`
        const cb = document.querySelector('[data-testid="checkbox-publico-ciencia"]');
        const isChecked = cb ? (cb.getAttribute('aria-checked') === 'true' || cb.getAttribute('data-state') === 'checked') : null;
        const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
        const hasContact = Boolean(document.querySelector('[data-testid="btn-contato-clinica-orientacoes"]'));
        const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        return { isChecked, robots, hasContact, overflow };
      `);
      await desktop.cdp.screenshot(
        path.join(ARTIFACTS_DIR, 'evidencia_v440_ori_03_pagina_publica_desktop.png')
      );
      assert(
        18,
        'Página pública exibe layout premium claro, botão de contato, noindex e checkbox de ciência DESMARCADO',
        pubPreCheck.isChecked === false &&
          pubPreCheck.robots.includes('noindex') &&
          pubPreCheck.hasContact &&
          pubPreCheck.overflow === 0,
        `checkboxInicial=${pubPreCheck.isChecked}, robots="${pubPreCheck.robots}", overflow=${pubPreCheck.overflow}px`
      );

      // Marca o checkbox de ciência, desenha no canvas, e simula FALHA DE REDE primeiro (jamais falso sucesso!)
      await desktop.cdp.eval(`
        document.querySelector('[data-testid="checkbox-publico-ciencia"]').click();
      `);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('canvas'));`),
        10000,
        'canvas de assinatura'
      );

      // Desenha traço real no canvas (com pausas entre mousedown/mousemove para React atualizar isDrawing)
      await desktop.cdp.eval(`
        const canvas = document.querySelector('canvas');
        canvas.scrollIntoView({ block: 'center' });
      `);
      await sleep(300);
      await desktop.cdp.eval(`
        const canvas = document.querySelector('canvas');
        const rect = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + 30, clientY: rect.top + 40, bubbles: true }));
      `);
      await sleep(100);
      await desktop.cdp.eval(`
        const canvas = document.querySelector('canvas');
        const rect = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + 120, clientY: rect.top + 60, bubbles: true }));
        canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + 190, clientY: rect.top + 35, bubbles: true }));
      `);
      await sleep(100);
      await desktop.cdp.eval(`
        const canvas = document.querySelector('canvas');
        const rect = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent('mouseup', { clientX: rect.left + 190, clientY: rect.top + 35, bubbles: true }));
      `);
      await sleep(100);
      await desktop.cdp.send('Network.setBlockedURLs', { urls: ['*orientacoes-publico*'] });
      await sleep(300);
      await desktop.cdp.eval(`
        const btn = Array.from(document.querySelectorAll('button')).find(b => /Confirmar Assinatura/i.test(b.textContent || ''));
        if (btn) btn.click();
      `);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="erro-envio-assinatura-orientacoes"]'));`),
        12000,
        'erro de rede real exibido'
      );
      const falsoSucesso = await desktop.cdp.eval(
        `return Boolean(document.querySelector('[data-testid="bloco-publico-concluido"]'));`
      );
      assert(
        19,
        'Falha simulada de rede exibe erro claro e JAMAIS marca documento como assinado (0 falso sucesso)',
        falsoSucesso === false,
        'Erro exibido e estado permanece aguardando assinatura'
      );

      // Restaura rede via CDP e envia assinatura REAL do paciente -> confirma persistência + arquivamento PDF!
      await desktop.cdp.send('Network.setBlockedURLs', { urls: [] });
      await sleep(300);
      await desktop.cdp.eval(`
        const btn = Array.from(document.querySelectorAll('button')).find(b => /Confirmar Assinatura/i.test(b.textContent || ''));
        if (btn) btn.click();
      `);
      await waitFor(
        () => desktop.cdp.eval(`return Boolean(document.querySelector('[data-testid="bloco-publico-concluido"]'));`),
        25000,
        'confirmação real de assinatura e arquivamento'
      );
      // Aguarda arquivamento assíncrono do PDF no Storage
      await waitFor(
        async () => {
          const { data } = await adminSb
            .from('orientacoes_pos_procedimento')
            .select('status, pdf_storage_path, documento_clinico_arquivado_id, visualizado_paciente_em')
            .eq('id', demoAssinarE2E.id)
            .single();
          return data?.pdf_storage_path ? data : null;
        },
        25000,
        'PDF arquivado no Storage privado'
      );
      await sleep(800);
      await desktop.cdp.screenshot(
        path.join(ARTIFACTS_DIR, 'evidencia_v440_ori_05_pagina_publica_assinada_desktop.png')
      );

      const { data: docAssinadoDb } = await adminSb
        .from('orientacoes_pos_procedimento')
        .select('*')
        .eq('id', demoAssinarE2E.id)
        .single();

      // Baixa o PDF arquivado do Storage privado e valida cabeçalho %PDF-
      const { data: pdfBlob } = await adminSb.storage
        .from('documentos-pacientes')
        .download(docAssinadoDb.pdf_storage_path);
      const pdfBytes = pdfBlob ? Buffer.from(await pdfBlob.arrayBuffer()) : Buffer.alloc(0);
      const pdfHeaderOk = pdfBytes.slice(0, 5).toString('utf8') === '%PDF-';

      assert(
        20,
        'Assinatura remota real persiste no servidor, registra visualização e arquiva PDF %PDF- válido no Storage privado + documentos_clinicos',
        docAssinadoDb.status === 'assinaturas_concluidas' &&
          Boolean(docAssinadoDb.visualizado_paciente_em) &&
          Boolean(docAssinadoDb.pdf_storage_path) &&
          Boolean(docAssinadoDb.documento_clinico_arquivado_id) &&
          pdfHeaderOk &&
          pdfBytes.length > 3000,
        `pdf=${docAssinadoDb.pdf_storage_path} (${pdfBytes.length} bytes), docClinicoId=${docAssinadoDb.documento_clinico_arquivado_id}`
      );
    } finally {
      await desktop.close();
    }

    // -------------------------------------------------------------------------
    // 6. E2E BROWSER IPHONE (390x844) + TABLET (768x1024): Responsividade, 0px overflow e sincronização pós-reload
    // -------------------------------------------------------------------------
    const iphone = await launchBrowser({
      width: 390,
      height: 844,
      mobile: true,
      userAgent: IOS_SAFARI_UA,
      port: 9342,
      label: 'iphone',
    });

    try {
      // Página pública no iPhone 390px (Documento Demo Pendente pronto para o usuário!)
      await iphone.navigate(linkDemoPendente);
      await waitFor(
        () => iphone.cdp.eval(`return Boolean(document.querySelector('[data-testid="orientacoes-publico-page"]'));`),
        20000,
        'página pública iPhone 390px'
      );
      await sleep(700);
      const mobPubOverflow = await iphone.cdp.eval(
        `return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`
      );
      await iphone.cdp.screenshot(
        path.join(ARTIFACTS_DIR, 'evidencia_v440_ori_04_pagina_publica_iphone_390.png')
      );

      // Login admin no iPhone -> Ficha do paciente -> Central Clínica > Orientações (Redesign V4.4/V4.5)
      await loginAdmin(iphone);
      await iphone.navigate(`${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=central_clinica&sub=orientacoes_pos`);
      await waitFor(
        () => iphone.cdp.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-central_clinica"]') || document.querySelector('[data-testid="btn-nova-orientacao-paciente"]') || document.querySelector('[data-testid="card-orientacao-' + ${JSON.stringify(codDemoParaAssinarE2E)} + '"]'));`),
        25000,
        'ficha paciente mobile'
      );
      await sleep(500);
      await iphone.cdp.eval(`
        const cardCentral = document.querySelector('[data-testid="card-modulo-central_clinica"]');
        if (cardCentral) cardCentral.click();
      `);
      await sleep(600);
      await iphone.cdp.eval(`
        if (!document.querySelector('[data-testid="card-orientacao-' + ${JSON.stringify(codDemoParaAssinarE2E)} + '"]')) {
          const btnSub = Array.from(document.querySelectorAll('button')).find(b => /Orienta[cç][õo]es p[óo]s/i.test(b.textContent || ''));
          if (btnSub) btnSub.click();
        }
      `);
      await waitFor(
        () =>
          iphone.cdp.eval(
            `return Boolean(document.querySelector('[data-testid="card-orientacao-' + ${JSON.stringify(codDemoParaAssinarE2E)} + '"]'));`
          ),
        20000,
        'cards do histórico de orientações mobile carregados'
      );
      await sleep(400);

      const mobAdminCheck = await iphone.cdp.eval(`
        const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        const text = document.body.innerText;
        return {
          overflow,
          temAssinado: text.includes(${JSON.stringify(codDemoParaAssinarE2E)}) && text.includes('Assinaturas concluídas'),
          temPendente: text.includes(${JSON.stringify(codDemoPendente)}) && text.includes('Aguardando assinatura do paciente'),
        };
      `);
      await iphone.cdp.screenshot(
        path.join(ARTIFACTS_DIR, 'evidencia_v440_ori_06_ficha_paciente_historico_iphone_390.png')
      );

      assert(
        21,
        'iPhone 390px: Página pública + Ficha do paciente sincronizada após reload com 0px de rolagem horizontal',
        mobPubOverflow === 0 && mobAdminCheck.overflow === 0 && mobAdminCheck.temAssinado && mobAdminCheck.temPendente,
        `pubOverflow=${mobPubOverflow}px, adminOverflow=${mobAdminCheck.overflow}px, assinado=${mobAdminCheck.temAssinado}, pendente=${mobAdminCheck.temPendente}`
      );
    } finally {
      await iphone.close();
    }

    // Tablet 768x1024 quick check
    const tablet = await launchBrowser({
      width: 768,
      height: 1024,
      mobile: false,
      port: 9343,
      label: 'tablet',
    });
    try {
      await tablet.navigate(linkDemoPendente);
      await waitFor(
        () => tablet.cdp.eval(`return Boolean(document.querySelector('[data-testid="orientacoes-publico-page"]'));`),
        20000,
        'página pública tablet 768px'
      );
      const tabOverflow = await tablet.cdp.eval(
        `return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`
      );
      assert(
        22,
        'Tablet 768px renderiza página pública com 0px de rolagem horizontal',
        tabOverflow === 0,
        `tabletOverflow=${tabOverflow}px`
      );
    } finally {
      await tablet.close();
    }

    // -------------------------------------------------------------------------
    // LIMPEZA SELETIVA DOS REGISTROS TEMPORÁRIOS DE TESTE (MANTÉM OS 2 DEMOS LIMPOS)
    // -------------------------------------------------------------------------
    for (const mid of createdTempModelIds) {
      await adminSb.from('modelos_orientacoes_clinicas').delete().eq('id', mid);
    }
    // Remove apenas rascunhos/substituídos temporários técnicos (via service role se permitido ou desativa só v2 rascunho)
    for (const did of createdTempDocIds) {
      await adminSb.from('orientacoes_pos_procedimento').delete().eq('id', did).eq('status', 'rascunho');
    }

    // Resumo Final + Links Fictícios Prontos para Validação Humana
    const passed = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);
    console.log('\n====================================================================');
    console.log(`RESULTADO FINAL V4.4.0: ${passed}/${results.length} PASSOU (${failed.length} falhas)`);
    console.log('====================================================================');
    console.log(`DEMO_PENDENTE_CODIGO=${codDemoPendente}`);
    console.log(`DEMO_PENDENTE_URL=${linkDemoPendente}`);
    console.log(`DEMO_ASSINADO_CODIGO=${codDemoParaAssinarE2E}`);
    console.log(`DEMO_ASSINADO_URL=${linkDemoE2E}`);

    if (failed.length > 0) {
      console.error('FALHAS:', failed);
      process.exit(1);
    }
  } finally {
    // nada pendente
  }
}

main().catch((err) => {
  console.error('❌ Erro fatal na suíte V4.4.0:', err);
  process.exit(1);
});
