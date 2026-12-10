/**
 * V4.4.0 — SUÍTE E2E COMPLETA DOS AJUSTES FINAIS NA CENTRAL DE DOCUMENTOS CLÍNICOS
 * Valida integralmente em Homologação:
 * 1. Zero campos duplicados em todos os 25 modelos + 1 única Data do procedimento
 * 2. Preenchimento inteligente e texto ao vivo sem {{...}} brutos
 * 3. Preservação de edições manuais, conflito não destrutivo, negrito, listas, tela cheia e restauração
 * 4. Rascunho salvo e reaberto preservando todas as 6 camadas + bloqueio de obrigatórios
 * 5. Fluxo integrado "Emitir e assinar" -> "Assinado pela profissional — Aguardando paciente" + ações imediatas
 * 6. Experiência simplificada do paciente (CPF 8900, zero redigitação, assinatura Dra. visível, solicitar correção, assinar)
 * 7. Conclusão ("Assinaturas concluídas"), PDF arquivado sem duplicidade, imutabilidade DB
 * 8. Fluxo MOD-26 (registro interno sem assinatura do paciente) + responsividade Desktop/iPhone 390/iPad 768
 * 9. Cenário obrigatório MOD-27: Cirurgia periodontal com intervenção óssea — Elementos 23, 24 e 25
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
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
  console.error('❌ Defina HOMOLOG_SERVICE_KEY e HOMOLOG_ANON_KEY.');
  process.exit(1);
}

const adminSb = createClient(HOMOLOG_URL, HOMOLOG_SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CHROME_PATH = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

const FAKE_SIG_PNG =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAACzSURBVHhe7dIxAQAgDMCw7f+f6U4QgglS0L09s9oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABwQ/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwYwAAAAAAgG0L/gABpB7aAAAAAElFTkSuQmCC';

const results = [];
function assert(num, nome, ok, detalhe = '') {
  results.push({ num, nome, ok, detalhe });
  console.log(`${ok ? '✅' : '❌'} [${String(num).padStart(2, '0')}] ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bundleTs(relPath) {
  const out = path.join(process.env.TEMP || 'C:\\Temp', `v440f_${path.basename(relPath)}_${Date.now()}.cjs`);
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
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  }
  async setViewport(w, h, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
    if (mobile) {
      await this.send('Network.setUserAgentOverride', { userAgent: IOS_SAFARI_UA });
    }
  }
  async navigate(url, waitMs = 3500) {
    await this.send('Page.navigate', { url });
    await sleep(waitMs);
  }
  async setReactInput(selector, value) {
    return this.eval(`
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.focus();
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      if (el._valueTracker) el._valueTracker.setValue('__force__');
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    `);
  }
  async clickByText(regexStr, onlyTab = false) {
    const rect = await this.eval(`
      const re = new RegExp(${JSON.stringify(regexStr)}, 'i');
      const sel = ${JSON.stringify(onlyTab ? '[role="tab"]' : 'button, [role="tab"]')};
      const el = Array.from(document.querySelectorAll(sel)).find(b => b.offsetParent !== null && re.test((b.textContent || '').trim()));
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: el.textContent };
    `);
    if (!rect) return false;
    await sleep(150);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await sleep(60);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    return true;
  }
  async drawSignatureAndConfirm() {
    const rect = await this.eval(`
      const canvases = Array.from(document.querySelectorAll('canvas'));
      const c = canvases[canvases.length - 1];
      if (!c) return null;
      c.scrollIntoView({ block: 'center' });
      const r = c.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    `);
    if (!rect || rect.w < 20) return false;
    await sleep(150);
    const sx = rect.x + rect.w * 0.2;
    const sy = rect.y + rect.h * 0.5;
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sx, y: sy, button: 'left', clickCount: 1 });
    await sleep(80);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sx + 70, y: sy - 16, button: 'left', buttons: 1 });
    await sleep(80);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sx + 150, y: sy + 18, button: 'left', buttons: 1 });
    await sleep(80);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sx + 150, y: sy + 18, button: 'left', clickCount: 1 });
    await sleep(250);
    return this.eval(`
      const btns = Array.from(document.querySelectorAll('button'));
      const ok = btns.find(b => !b.disabled && /confirmar assinatura|salvar assinatura/i.test(b.textContent || ''));
      if (!ok) return false;
      ok.click();
      return true;
    `);
  }
  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function main() {
  console.log('🧪 INICIANDO SUÍTE V4.4.0 AJUSTES FINAIS CENTRAL — HOMOLOGAÇÃO:', PREVIEW_URL);

  // 1. Testes unitários do motor atualizado
  const engine = bundleTs('src/utils/centralDocumentosClinicosEngine.ts');
  const auditDup = engine.auditarDuplicidadeCamposBiblioteca();
  assert(
    1,
    'Auditoria global de duplicidade nos 25 modelos da biblioteca',
    auditDup.aprovado && auditDup.totalModelosAuditados === 25,
    `modelos=${auditDup.totalModelosAuditados}, duplicidades=${auditDup.duplicidadesEncontradas.length}`
  );

  // Testar resolução ao vivo + proteção de edição manual + conflito
  const mod27 = engine.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === 'MOD-27');
  const resVazio = engine.resolverVariaveisDocumento({
    template: mod27.corpoTemplate,
    camposVariaveis: mod27.camposVariaveis,
    valores: {
      procedimentos_realizados: 'Cirurgia periodontal com intervenção óssea',
      data_procedimento: '09/12/2026',
      telefone_clinica: '(82) 99740-0221',
    },
  });
  const resPreenchido = engine.resolverVariaveisDocumento({
    template: mod27.corpoTemplate,
    camposVariaveis: mod27.camposVariaveis,
    valores: {
      procedimentos_realizados: 'Cirurgia periodontal com intervenção óssea',
      data_procedimento: '09/12/2026',
      regiao_tratada: 'Elementos 23, 24 e 25',
      telefone_clinica: '(82) 99740-0221',
    },
  });
  const semChavesBrutas =
    !/\{\{/.test(resVazio.textoAoVivoSemPlaceholdersBrutos) &&
    !/\{\{/.test(resPreenchido.textoRenderizado) &&
    resPreenchido.prontoParaEmissao &&
    !resVazio.prontoParaEmissao &&
    resPreenchido.textoRenderizado.includes('Elementos 23, 24 e 25') &&
    resPreenchido.textoRenderizado.includes('Cirurgia periodontal com intervenção óssea') &&
    !resPreenchido.textoRenderizado.includes('Retorno previsto:');
  assert(
    2,
    'Motor em tempo real: zero {{...}} brutos, aliases MOD-27, opcionais ocultos e bloqueio de obrigatórios',
    semChavesBrutas,
    `vazioPronto=${resVazio.prontoParaEmissao}, preenchidoPronto=${resPreenchido.prontoParaEmissao}`
  );

  // Testar sincronização cirúrgica e conflito não destrutivo
  const textoManual = resPreenchido.textoRenderizado + '\n• **Evitar escovação direta na sutura por 7 dias.**';
  const syncOk = engine.sincronizarCampoComTextoManual({
    textoManualAtual: textoManual,
    campoLabel: 'Elementos dentários / região tratada',
    valorAnterior: 'Elementos 23, 24 e 25',
    valorNovo: 'Elementos 22, 23, 24 e 25',
    textoAutoNovo: resPreenchido.textoRenderizado,
  });
  const syncConflito = engine.sincronizarCampoComTextoManual({
    textoManualAtual: 'Texto totalmente reescrito pela Dra. Rosângela sem o trecho padrão.',
    campoLabel: 'Elementos dentários / região tratada',
    valorAnterior: 'Elementos 23, 24 e 25',
    valorNovo: 'Elementos 13 ao 23',
    textoAutoNovo: resPreenchido.textoRenderizado,
  });
  assert(
    3,
    'Proteção de edições manuais + resolução de conflito não destrutiva',
    !syncOk.conflito &&
      syncOk.textoAtualizado.includes('Elementos 22, 23, 24 e 25') &&
      syncOk.textoAtualizado.includes('**Evitar escovação direta na sutura por 7 dias.**') &&
      syncConflito.conflito &&
      syncConflito.textoAtualizado.includes('Texto totalmente reescrito'),
    `cirurgico=${!syncOk.conflito}, conflitoPreservado=${syncConflito.conflito}`
  );

  // 2. Sincronizar modelos iniciais limpos no Supabase Homologação e criar prontuário fictício obrigatório
  for (const seed of engine.BIBLIOTECA_INICIAL_CENTRAL_V440) {
    await adminSb
      .from('biblioteca_modelos_clinicos')
      .update({
        corpo_template: seed.corpoTemplate,
        campos_variaveis: seed.camposVariaveis,
      })
      .eq('user_id', DEMO_USER_ID)
      .eq('codigo_catalogo', seed.codigoCatalogo)
      .eq('is_modelo_inicial', true);
  }

  // Garantir paciente fictício com dados cadastrais completos (CPF terminando em 8900, endereço, nascimento, telefone)
  await adminSb
    .from('pacientes')
    .update({
      cpf: '123.456.789-00',
      telefone: '(82) 99999-8800',
      email: 'maria.homolog@clinicarose.test',
      endereco: 'Av. Álvaro Otacílio, 1200 — Ponta Verde, Maceió/AL',
      data_nascimento: '1991-05-14',
    })
    .eq('id', DEMO_PATIENT_ID);

  // Garantir prontuário fictício com "Cirurgia periodontal com intervenção óssea" em 2026-12-09 (idempotente)
  const dataAtendimentoIso = '2026-12-09';
  const { data: prontExistente } = await adminSb
    .from('prontuarios')
    .select('id, data, procedimentos_realizados')
    .eq('paciente_id', DEMO_PATIENT_ID)
    .ilike('queixa_principal', '%recontorno ósseo nos elementos 23, 24 e 25%')
    .limit(1)
    .maybeSingle();

  let prontCriado = prontExistente;
  let prontErr = null;
  if (!prontCriado) {
    const ins = await adminSb
      .from('prontuarios')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        data: '2026-12-09T14:30:00.000Z',
        queixa_principal: 'Sorriso gengival e necessidade de recontorno ósseo nos elementos 23, 24 e 25 (Teste Fictício)',
        historia_doenca: 'Avaliação periodontal prévia sem comorbidades relevantes.',
        exame_clinico: 'Margem gengival assimétrica em elementos 23, 24 e 25 com sondagem dentro da normalidade.',
        diagnostico: 'Erupção passiva alterada em elementos 23, 24 e 25',
        plano_tratamento: 'Retorno em 7 dias para remoção de sutura e avaliação cicatricial.',
        procedimentos_realizados: ['Cirurgia periodontal com intervenção óssea'],
        observacoes: 'Osteoplastia realizada nos elementos 23, 24 e 25 sem intercorrências.',
      })
      .select('id, data, procedimentos_realizados')
      .single();
    prontCriado = ins.data;
    prontErr = ins.error;
  }
  assert(
    4,
    'Atendimento/Prontuário fictício criado em Homologação (Cirurgia periodontal com intervenção óssea)',
    !prontErr && Boolean(prontCriado?.id),
    `prontuario_id=${prontCriado?.id || prontErr?.message}`
  );

  // 3. Abrir navegador real via CDP na URL publicada de Homologação
  const port = 9344;
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `cdp_v440_final_${Date.now()}`);
  const chrome = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--window-size=1440,960',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp;
  let codigoDocE2E = null;
  let tokenDocE2E = null;

  try {
    const pageInfo = await waitForPort(port);
    cdp = new CDPClient(pageInfo.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.setViewport(1440, 960, false);

    // Login na conta demo de Homologação (/auth)
    await cdp.navigate(`${PREVIEW_URL}/auth`, 3500);
    await cdp.setReactInput('input[type="email"]', DEMO_EMAIL);
    await cdp.setReactInput('input[type="password"]', DEMO_PASSWORD);
    await sleep(300);
    await cdp.eval(`document.querySelector('button[type="submit"]')?.click();`);
    await sleep(5000);

    // Navegar para ficha do paciente (/pacientes?id=...) -> Prontuários (clique real CDP em Radix Tab!) -> abrir Central
    await cdp.navigate(`${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}`, 5000);
    await cdp.clickByText('^prontu[aá]rios$', true);
    await sleep(3000);

    // Clicar em "TCLE / Evolução / Termos" no prontuário de Cirurgia periodontal com intervenção óssea
    const abriuDoProntuario = await cdp.eval(`
      const cards = Array.from(document.querySelectorAll('[class*="card"], div')).filter(d =>
        d.offsetParent !== null &&
        (d.textContent || '').includes('Cirurgia periodontal com intervenção óssea') &&
        (d.textContent || '').includes('TCLE / Evolução / Termos')
      );
      const card = cards[cards.length - 1];
      if (!card) return false;
      const btn = Array.from(card.querySelectorAll('button')).find(b => (b.textContent || '').includes('TCLE / Evolução / Termos'));
      if (!btn) return false;
      btn.click();
      return true;
    `);
    await sleep(2500);

    // Etapa 1: buscar MOD-27 e selecionar
    await cdp.setReactInput('[data-testid="central-busca-modelo"]', 'MOD-27');
    await sleep(800);
    const selMod27 = await cdp.eval(`
      const btn = document.querySelector('[data-testid="central-select-modelo-MOD-27"]');
      if (!btn) return false;
      btn.click();
      return true;
    `);
    await sleep(500);
    await cdp.eval(`document.querySelector('[data-testid="central-avancar-1"]')?.click();`);
    await sleep(1000);

    // Auditar Etapa 2:
    // - Exatamente 1 campo "Data do procedimento" preenchido automaticamente com 2026-12-09
    // - Cadastro preenchido automaticamente em seção recolhível
    // - Procedimento já preenchido com "Cirurgia periodontal com intervenção óssea"
    // - Zero {{...}} brutos no Texto integral personalizável
    const etapa2Check = await cdp.eval(`
      const modal = document.querySelector('[data-testid="modal-central-documento-clinico"]');
      const labelsDataProc = Array.from(modal.querySelectorAll('label')).filter(l => /data do procedimento/i.test(l.textContent || ''));
      const dataInput = modal.querySelector('[data-testid="central-data-procedimento-unica"]');
      const procInput = modal.querySelector('[data-testid="central-var-procedimentos_realizados"]');
      const regiaoInput = modal.querySelector('[data-testid="central-var-regiao_tratada"]');
      const textoArea = modal.querySelector('[data-testid="central-texto-integral"]');
      const cadastroBox = modal.querySelector('[data-testid="central-dados-cadastrais-resumo"]');
      const inputsDupElementos = modal.querySelectorAll('[data-testid="central-var-elementos_dentarios"]').length;
      const inputsDupTelefone = modal.querySelectorAll('[data-testid="central-var-telefone_clinica"]').length;
      return {
        qtdLabelsDataProc: labelsDataProc.length,
        dataValor: dataInput?.value || '',
        procValor: procInput?.value || '',
        temRegiaoInput: Boolean(regiaoInput),
        inputsDupElementos,
        inputsDupTelefone,
        temChavesBrutas: /\\{\\{/.test(textoArea?.value || ''),
        cadastroResumo: cadastroBox?.textContent || '',
      };
    `);
    assert(
      5,
      'Etapa 2 MOD-27: exatamente 1 Data do procedimento (auto do prontuário), 0 duplicidades e 0 {{...}} brutos',
      abriuDoProntuario &&
        selMod27 &&
        etapa2Check.qtdLabelsDataProc === 1 &&
        etapa2Check.dataValor === dataAtendimentoIso &&
        etapa2Check.procValor.includes('Cirurgia periodontal com intervenção óssea') &&
        etapa2Check.temRegiaoInput &&
        etapa2Check.inputsDupElementos === 0 &&
        etapa2Check.inputsDupTelefone === 0 &&
        !etapa2Check.temChavesBrutas &&
        etapa2Check.cadastroResumo.includes('Dados cadastrais preenchidos automaticamente'),
      JSON.stringify({
        labelsData: etapa2Check.qtdLabelsDataProc,
        data: etapa2Check.dataValor,
        dupElem: etapa2Check.inputsDupElementos,
        dupTel: etapa2Check.inputsDupTelefone,
        brutas: etapa2Check.temChavesBrutas,
      })
    );

    // Testar bloqueio de emissão quando campo obrigatório (regiao_tratada) está vazio!
    await cdp.eval(`document.querySelector('[data-testid="central-avancar-2"]')?.click();`);
    await sleep(600);
    const bloqueioCheck = await cdp.eval(`
      const alertBox = document.querySelector('[data-testid="central-bloqueio-obrigatorios"]');
      const btnEmitir = document.querySelector('[data-testid="central-btn-emitir-e-assinar"]');
      return {
        alertaVisivel: Boolean(alertBox),
        btnDesabilitado: Boolean(btnEmitir?.disabled),
      };
    `);
    assert(
      6,
      'Bloqueio de emissão com campo clínico obrigatório vazio',
      bloqueioCheck.alertaVisivel && bloqueioCheck.btnDesabilitado,
      JSON.stringify(bloqueioCheck)
    );

    // Voltar para Etapa 2, preencher "Elementos 23, 24 e 25" e validar atualização EM TEMPO REAL
    await cdp.eval(`
      const btn = Array.from(document.querySelectorAll('button')).find(b => /voltar e completar/i.test(b.textContent || ''));
      if (btn) btn.click();
    `);
    await sleep(500);
    await cdp.setReactInput('[data-testid="central-var-regiao_tratada"]', 'Elementos 23, 24 e 25');
    await sleep(400);

    const tempoRealCheck = await cdp.eval(`
      const ta = document.querySelector('[data-testid="central-texto-integral"]');
      const txt = ta?.value || '';
      return {
        contemElementos: txt.includes('Elementos 23, 24 e 25'),
        contemProcedimento: txt.includes('Cirurgia periodontal com intervenção óssea'),
        contemDataBr: txt.includes('09/12/2026'),
        semChavesBrutas: !/\\{\\{/.test(txt) && !/\\[Preencher:/.test(txt),
      };
    `);
    assert(
      7,
      'Atualização em tempo real no "Texto integral personalizável" (MOD-27)',
      tempoRealCheck.contemElementos &&
        tempoRealCheck.contemProcedimento &&
        tempoRealCheck.contemDataBr &&
        tempoRealCheck.semChavesBrutas,
      JSON.stringify(tempoRealCheck)
    );

    // Testar negrito + lista + tela cheia + preservação de edição manual ao alterar outro campo + conflito + restauração
    await cdp.eval(`
      document.querySelector('[data-testid="central-btn-expandir-editor"]')?.click();
    `);
    await sleep(400);
    const telaCheiaAbriu = await cdp.eval(`return Boolean(document.querySelector('[data-testid="central-editor-tela-cheia"]'));`);
    await cdp.eval(`
      const btn = Array.from(document.querySelectorAll('button')).find(b => /fechar tela cheia/i.test(b.textContent || ''));
      if (btn) btn.click();
    `);
    await sleep(300);

    // Personalizar texto manualmente com negrito e lista
    const textoAtualAntesManual = await cdp.eval(`return document.querySelector('[data-testid="central-texto-integral"]')?.value || '';`);
    const notaPersonalizada = '\n• **Cuidado exclusivo Dra. Rosângela: compressa fria externa nas primeiras 24 horas nos elementos 23, 24 e 25.**';
    await cdp.setReactInput('[data-testid="central-texto-integral"]', textoAtualAntesManual + notaPersonalizada);
    await sleep(300);

    // Alterar data do procedimento para 2026-12-08 e confirmar que a nota manual NÃO foi perdida!
    await cdp.setReactInput('[data-testid="central-data-procedimento-unica"]', '2026-12-08');
    await sleep(400);
    const preservouManual = await cdp.eval(`
      const txt = document.querySelector('[data-testid="central-texto-integral"]')?.value || '';
      return txt.includes('08/12/2026') && txt.includes('Cuidado exclusivo Dra. Rosângela');
    `);
    // Voltar data para 2026-12-09
    await cdp.setReactInput('[data-testid="central-data-procedimento-unica"]', dataAtendimentoIso);
    await sleep(300);

    // Testar botão Restaurar com confirmação (abre alerta, cancela para manter a personalização!)
    await cdp.eval(`document.querySelector('[data-testid="central-btn-restaurar-modelo"]')?.click();`);
    await sleep(300);
    const confirmacaoRestaurarAbriu = await cdp.eval(`return Boolean(document.querySelector('[data-testid="central-confirmar-restauracao"]'));`);
    await cdp.eval(`
      const box = document.querySelector('[data-testid="central-confirmar-restauracao"]');
      const cancelar = box && Array.from(box.querySelectorAll('button')).find(b => /cancelar/i.test(b.textContent || ''));
      if (cancelar) cancelar.click();
    `);
    await sleep(250);

    // Capturar screenshot da Etapa 2 limpa e em tempo real
    await cdp.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_final_01_editor_tempo_real_desktop.png'));

    assert(
      8,
      'Personalização integral: tela cheia, negrito/lista, preservação de edição manual e restauração com confirmação',
      telaCheiaAbriu && preservouManual && confirmacaoRestaurarAbriu,
      `telaCheia=${telaCheiaAbriu}, preservouManual=${preservouManual}, confirmRestaurar=${confirmacaoRestaurarAbriu}`
    );

    // Salvar rascunho -> fechar -> reabrir na aba Central Clínica e comprovar preservação integral!
    await cdp.eval(`document.querySelector('[data-testid="central-btn-salvar-rascunho-etapa2"]')?.click();`);
    await sleep(2200);
    await cdp.eval(`
      const btn = Array.from(document.querySelectorAll('[data-testid="modal-central-documento-clinico"] button')).find(b => /^fechar$/i.test((b.textContent || '').trim()));
      if (btn) btn.click();
    `);
    await sleep(1000);

    // Ir para aba Central Clínica (clique real CDP em Radix Tab!) e reabrir o rascunho recém-salvo
    await cdp.clickByText('^central cl[ií]nica$', true);
    await sleep(2500);
    await cdp.eval(`
      const btn = Array.from(document.querySelectorAll('button')).find(b => /revisar e assinar/i.test(b.textContent || ''));
      if (btn) btn.click();
    `);
    await sleep(1500);
    const rascunhoReabertoOk = await cdp.eval(`
      const txt = document.querySelector('[data-testid="central-texto-integral"]')?.value || '';
      const badge = document.querySelector('[data-testid="central-badge-modo-texto"]')?.textContent || '';
      return txt.includes('Cuidado exclusivo Dra. Rosângela') && txt.includes('Elementos 23, 24 e 25') && /personalizado/i.test(badge);
    `);
    assert(
      9,
      'Persistência de rascunho: salvar e reabrir preserva dados clínicos e personalizações manuais',
      rascunhoReabertoOk,
      `preservado=${rascunhoReabertoOk}`
    );

    // Etapa 3: Revisar -> marcar checkbox -> clicar "Emitir e assinar" -> assinar no canvas da Dra.!
    await cdp.eval(`document.querySelector('[data-testid="central-avancar-2"]')?.click();`);
    await sleep(700);
    await cdp.eval(`document.querySelector('[data-testid="central-checkbox-revisao"]')?.click();`);
    await sleep(400);
    await cdp.eval(`document.querySelector('[data-testid="central-btn-emitir-e-assinar"]')?.click();`);
    await sleep(800);
    const profAssinouUi = await cdp.drawSignatureAndConfirm();
    await sleep(3000);

    const posEmissaoCheck = await cdp.eval(`
      const box = document.querySelector('[data-testid="central-pos-emissao"]');
      const badge = document.querySelector('[data-testid="central-status-badge"]')?.textContent || '';
      const temWhatsapp = Boolean(document.querySelector('[data-testid="central-btn-whatsapp"]'));
      const temCopiar = Boolean(document.querySelector('[data-testid="central-btn-copiar-link"]'));
      const temVisualizar = Boolean(document.querySelector('[data-testid="central-btn-visualizar-doc"]'));
      const temReenviar = Boolean(document.querySelector('[data-testid="central-btn-reenviar-doc"]'));
      const temPdf = Boolean(document.querySelector('[data-testid="central-btn-baixar-pdf"]'));
      const temPresencial = Boolean(document.querySelector('[data-testid="central-btn-presencial"]'));
      return {
        visivel: Boolean(box),
        badge,
        temWhatsapp,
        temCopiar,
        temVisualizar,
        temReenviar,
        temPdf,
        temPresencial,
      };
    `);
    await cdp.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_final_02_emitido_aguardando_paciente.png'));

    assert(
      10,
      'Fluxo integrado "Emitir e assinar" -> "Assinado pela profissional — Aguardando paciente" + ações imediatas',
      profAssinouUi &&
        posEmissaoCheck.visivel &&
        posEmissaoCheck.badge.includes('Assinado pela profissional — Aguardando paciente') &&
        posEmissaoCheck.temWhatsapp &&
        posEmissaoCheck.temCopiar &&
        posEmissaoCheck.temVisualizar &&
        posEmissaoCheck.temReenviar &&
        posEmissaoCheck.temPdf &&
        posEmissaoCheck.temPresencial,
      JSON.stringify(posEmissaoCheck)
    );

    // Recuperar o documento recém-emitido no banco de Homologação para testar a página pública do paciente!
    const { data: docRecente } = await adminSb
      .from('documentos_clinicos_central')
      .select('*')
      .eq('paciente_id', DEMO_PATIENT_ID)
      .eq('codigo_catalogo', 'MOD-27')
      .eq('status', 'assinatura_paciente_pendente')
      .order('criado_em', { ascending: false })
      .limit(1)
      .single();

    codigoDocE2E = docRecente?.codigo_documento;
    tokenDocE2E = docRecente?.token_publico;

    assert(
      11,
      'Persistência oficial no Supabase Homologação com datas distintas (procedimento vs emissão vs assinatura Dra.)',
      Boolean(docRecente?.id) &&
        String(docRecente.data_procedimento || '').slice(0, 10) === dataAtendimentoIso &&
        Boolean(docRecente.assinado_profissional_em) &&
        !docRecente.assinado_paciente_em &&
        docRecente.texto_renderizado.includes('Cuidado exclusivo Dra. Rosângela'),
      `codigo=${codigoDocE2E}, dataProc=${docRecente?.data_procedimento}, assinadoProf=${Boolean(docRecente?.assinado_profissional_em)}`
    );

    // 4. EXPERIÊNCIA SIMPLIFICADA DO PACIENTE NO IPHONE 390px!
    const urlPublica = `${PREVIEW_URL}/documento-clinico/${encodeURIComponent(codigoDocE2E)}?token=${encodeURIComponent(tokenDocE2E)}`;
    await cdp.setViewport(390, 844, true);
    await cdp.navigate(urlPublica, 4000);

    // Passo 1 do paciente: verificação LGPD (CPF últimos 4 dígitos = 8900)
    const bloqueadoAntesCpf = await cdp.eval(`
      const v = document.querySelector('[data-testid="doc-clinico-verificacao-identidade"]');
      const txt = document.body.innerText || '';
      return Boolean(v) && !txt.includes('Cirurgia periodontal') && !txt.includes('Ponta Verde');
    `);
    await cdp.setReactInput('[data-testid="input-cpf-ultimos-4"]', '8900');
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="btn-confirmar-identidade-cpf"]')?.click();`);
    await sleep(3500);

    // Passo 2 do paciente: conferir dados já preenchidos, ZERO redigitação, assinatura da Dra. visível, botão solicitar correção
    const pacienteViewCheck = await cdp.eval(`
      const page = document.querySelector('[data-testid="doc-clinico-publico-page"]');
      const dadosBox = document.querySelector('[data-testid="publico-dados-preenchidos"]')?.textContent || '';
      const textoDoc = document.querySelector('[data-testid="publico-texto-documento"]')?.textContent || '';
      const sigProf = document.querySelector('[data-testid="publico-assinatura-profissional"]');
      const btnCorrecao = document.querySelector('[data-testid="btn-solicitar-correcao-clinica"]');
      const textInputs = Array.from(document.querySelectorAll('input[type="text"], input:not([type])')).length;
      const checkbox = document.querySelector('[data-testid="checkbox-central-publico-ciencia"]');
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        pageOk: Boolean(page),
        dadosTemCpfMascarado: dadosBox.includes('***.***.789-00'),
        dadosTemEndereco: dadosBox.includes('Ponta Verde'),
        textoIdenticoPersonalizado:
          textoDoc.includes('Elementos 23, 24 e 25') &&
          textoDoc.includes('Cirurgia periodontal com intervenção óssea') &&
          textoDoc.includes('Cuidado exclusivo Dra. Rosângela'),
        semChavesBrutas: !/\\{\\{/.test(textoDoc),
        draAssinaturaVisivel: Boolean(sigProf && sigProf.querySelector('img')),
        temBotaoSolicitarCorrecao: Boolean(btnCorrecao),
        zeroCamposRedigitacao: textInputs === 0,
        checkboxInicialmenteDesmarcado: checkbox?.getAttribute('data-state') !== 'checked',
        overflowPx,
      };
    `);
    await cdp.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_final_03_publico_paciente_iphone_390.png'));

    assert(
      12,
      'Experiência simplificada do paciente (iPhone 390px): LGPD + dados preenchidos + 0 redigitação + assinatura Dra. + solicitar correção',
      bloqueadoAntesCpf &&
        pacienteViewCheck.pageOk &&
        pacienteViewCheck.dadosTemCpfMascarado &&
        pacienteViewCheck.dadosTemEndereco &&
        pacienteViewCheck.textoIdenticoPersonalizado &&
        pacienteViewCheck.semChavesBrutas &&
        pacienteViewCheck.draAssinaturaVisivel &&
        pacienteViewCheck.temBotaoSolicitarCorrecao &&
        pacienteViewCheck.zeroCamposRedigitacao &&
        pacienteViewCheck.checkboxInicialmenteDesmarcado &&
        pacienteViewCheck.overflowPx === 0,
      JSON.stringify(pacienteViewCheck)
    );

    // Passo 3 e 4 do paciente: marcar ciência e assinar!
    await cdp.eval(`document.querySelector('[data-testid="checkbox-central-publico-ciencia"]')?.click();`);
    await sleep(600);
    const pacAssinouUi = await cdp.drawSignatureAndConfirm();
    await sleep(5000);

    const concluidoUiCheck = await cdp.eval(`
      const bloco = document.querySelector('[data-testid="bloco-central-publico-concluido"]');
      const badge = document.querySelector('[data-testid="badge-publico-concluido"]')?.textContent || '';
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        concluido: Boolean(bloco),
        badge,
        overflowPx,
      };
    `);
    await cdp.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v440_final_04_assinaturas_concluidas_iphone_390.png'));

    // Validar conclusão no banco + PDF arquivado no Storage privado + zero duplicidade em documentos_clinicos + imutabilidade DB
    const { data: docFinal } = await adminSb
      .from('documentos_clinicos_central')
      .select('*')
      .eq('codigo_documento', codigoDocE2E)
      .single();

    const { data: docsArquivados } = await adminSb
      .from('documentos_clinicos')
      .select('id, titulo')
      .eq('identificador', codigoDocE2E);

    let pdfHeaderOk = false;
    if (docFinal?.pdf_storage_path) {
      const { data: blob } = await adminSb.storage.from('documentos-pacientes').download(docFinal.pdf_storage_path);
      if (blob) {
        const buf = Buffer.from(await blob.arrayBuffer());
        pdfHeaderOk = buf.slice(0, 5).toString('utf8') === '%PDF-';
      }
    }

    // Tentar mutar texto de documento concluído -> deve ser BLOQUEADO pelo trigger de imutabilidade!
    const { error: mutErr } = await adminSb
      .from('documentos_clinicos_central')
      .update({ texto_renderizado: 'TENTATIVA_ADULTERACAO_POS_ASSINATURA' })
      .eq('id', docFinal.id);

    assert(
      13,
      'Conclusão integral: "Assinaturas concluídas", timestamps separados, PDF (%PDF-) arquivado sem duplicidade e imutabilidade DB',
      pacAssinouUi &&
        concluidoUiCheck.concluido &&
        concluidoUiCheck.badge.includes('Assinaturas concluídas') &&
        docFinal?.status === 'concluido' &&
        Boolean(docFinal?.assinado_profissional_em) &&
        Boolean(docFinal?.assinado_paciente_em) &&
        docFinal.assinado_profissional_em !== docFinal.assinado_paciente_em &&
        pdfHeaderOk &&
        (docsArquivados?.length || 0) === 1 &&
        Boolean(mutErr),
      `status=${docFinal?.status}, pdf=${pdfHeaderOk}, docsArquiv=${docsArquivados?.length}, imutBlocked=${Boolean(mutErr)}`
    );

    // 5. Validar responsividade iPad/Tablet (768x1024) e Desktop (1440x900)
    await cdp.setViewport(768, 1024, false);
    await sleep(800);
    const overflowTablet = await cdp.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
    await cdp.setViewport(1440, 900, false);
    await sleep(600);
    const overflowDesktop = await cdp.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
    assert(
      14,
      'Responsividade multi-dispositivo (iPhone 390px, iPad 768px, Desktop 1440px)',
      pacienteViewCheck.overflowPx === 0 && concluidoUiCheck.overflowPx === 0 && overflowTablet === 0 && overflowDesktop === 0,
      `iphone=${pacienteViewCheck.overflowPx}px, tablet=${overflowTablet}px, desktop=${overflowDesktop}px`
    );

    // 6. Validar MOD-26 (Registro Interno — conclui imediatamente após assinatura da profissional, sem assinatura do paciente)
    const mod26 = engine.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === 'MOD-26');
    const dadosPront = engine.extrairDadosClinicosDeProntuario({
      data: '2026-12-09T14:30:00.000Z',
      queixaPrincipal: 'Sorriso gengival em 23, 24 e 25',
      exameClinico: 'Margem gengival assimétrica',
      procedimentosRealizados: ['Cirurgia periodontal com intervenção óssea'],
      planoTratamento: 'Retorno em 7 dias',
    });
    const res26 = engine.resolverVariaveisDocumento({
      template: mod26.corpoTemplate,
      camposVariaveis: mod26.camposVariaveis,
      valores: {
        ...dadosPront.valoresIniciais,
        regiao_tratada: 'Elementos 23, 24 e 25',
        condutas: 'Osteoplastia e sutura simples',
      },
    });
    assert(
      15,
      'MOD-26 (Registro Interno): auto-preenchimento do prontuário, zero {{...}} brutos e conclusão sem assinatura do paciente',
      res26.prontoParaEmissao &&
        !/\{\{/.test(res26.textoRenderizado) &&
        res26.textoRenderizado.includes('Sorriso gengival em 23, 24 e 25') &&
        mod26.exigeAssinaturaPaciente === false,
      `pronto=${res26.prontoParaEmissao}, exigeAssinPac=${mod26.exigeAssinaturaPaciente}`
    );

    // 7. Criar 1 link fictício MOD-27 PRONTO (já assinado pela Dra., aguardando paciente) para teste manual no iPhone!
    const codigoTesteManual = `DOC-M27${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const tokenTesteManual = crypto.randomBytes(24).toString('hex');
    const cpfHashManual = crypto.createHash('sha256').update(`${codigoTesteManual}:8900`).digest('hex');
    const nowIso = new Date().toISOString();
    const { data: docProntoIphone, error: errPronto } = await adminSb
      .from('documentos_clinicos_central')
      .insert({
        user_id: DEMO_USER_ID,
        paciente_id: DEMO_PATIENT_ID,
        paciente_nome: docFinal.paciente_nome,
        codigo_documento: codigoTesteManual,
        versao: 1,
        grupo: 'orientacao_pos_procedimento',
        codigo_catalogo: 'MOD-27',
        titulo: '27 • Complemento: Pós-Cirurgia Periodontal com Intervenção Óssea',
        modelos_utilizados: docFinal.modelos_utilizados,
        status: 'assinatura_paciente_pendente',
        data_emissao: nowIso.slice(0, 10),
        data_procedimento: dataAtendimentoIso,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        profissional_cro: 'CRO-AL 06267',
        procedimentos_vinculados: [{ id: 'fict_1', nome: 'Cirurgia periodontal com intervenção óssea', dataRealizacao: dataAtendimentoIso }],
        variaveis_preenchidas: {
          procedimentos_realizados: 'Cirurgia periodontal com intervenção óssea',
          regiao_tratada: 'Elementos 23, 24 e 25',
          data_procedimento: '09/12/2026',
        },
        texto_renderizado: resPreenchido.textoRenderizado + '\n\n• **Retornar em 7 dias para avaliação cicatricial e remoção das suturas.**',
        bloco_declaracao: mod27.blocoDeclaracao,
        clinica_snapshot: docFinal.clinica_snapshot,
        paciente_snapshot: {
          nome: docFinal.paciente_nome,
          cpf: '123.456.789-00',
          telefone: '(82) 99999-8800',
          dataNascimento: '14/05/1991',
          endereco: 'Av. Álvaro Otacílio, 1200 — Ponta Verde, Maceió/AL',
        },
        exige_assinatura_paciente: true,
        permite_recusa_sem_assinatura: false,
        revisao_clinica_confirmada: true,
        revisao_clinica_em: nowIso,
        assinatura_profissional: {
          assinaturaData: FAKE_SIG_PNG,
          assinanteNome: 'Dra. Rosângela Santos Pereira',
          cro: 'CRO-AL 06267',
          dataHora: nowIso,
          metodo: 'manual',
        },
        assinado_profissional_em: nowIso,
        token_publico: tokenTesteManual,
        token_expira_em: new Date(Date.now() + 90 * 86400000).toISOString(),
        verificacao_identidade_hash: cpfHashManual,
        historico_eventos: [{ tipo: 'assinado_profissional', dataHora: nowIso }],
      })
      .select('codigo_documento')
      .single();

    const linkTesteIphone = `${PREVIEW_URL}/documento-clinico/${encodeURIComponent(codigoTesteManual)}?token=${encodeURIComponent(tokenTesteManual)}`;
    assert(
      16,
      'Link fictício MOD-27 pronto para validação manual da usuária no iPhone (CPF últimos 4: 8900)',
      !errPronto && Boolean(docProntoIphone?.codigo_documento),
      linkTesteIphone
    );

    const passed = results.filter((r) => r.ok).length;
    console.log('\n==============================================================');
    console.log(`RESULTADO FINAL V4.4.0 AJUSTES FINAIS: ${passed}/${results.length} APROVADOS`);
    console.log(`LINK_TESTE_IPHONE=${linkTesteIphone}`);
    console.log(`DOC_CONCLUIDO_E2E=${codigoDocE2E}`);
    console.log('==============================================================');
    if (passed !== results.length) process.exitCode = 1;
  } finally {
    cdp?.close();
    try {
      chrome.kill();
    } catch {}
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('❌ Erro fatal na suíte:', err);
  process.exit(1);
});
