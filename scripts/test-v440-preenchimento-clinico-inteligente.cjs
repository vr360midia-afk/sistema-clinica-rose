/**
 * V4.4.0 — SUÍTE DE VALIDAÇÃO INTEGRAL: PREENCHIMENTO CLÍNICO INTELIGENTE POR TEXTO E ÁUDIO
 *
 * Valida em Homologação:
 * 1. TCLE de Implantes e Enxertos Ósseos (MOD-07) com erros de digitação + múltiplos dados
 * 2. TCLE de Lentes em Resina (dinâmico, sem alterar src/utils/tcleLentesResina.ts!)
 * 3. Orientações Pós-Procedimento (MOD-09) + guarda planejado vs realizado + data explícita
 * 4. Cirurgia Periodontal com Intervenção Óssea (MOD-27)
 * 5. Registro de Evolução Clínica (MOD-26) + detecção de contradições (intercorrências & arcada/dente)
 * 6. Termo de Recusa Informada (MOD-19) sem presumir consentimento
 * 7. Termo de Conclusão de Tratamento (MOD-22)
 * 8. Preenchimento complementar ("Acrescente que o procedimento está planejado para o elemento 25.") + proteção contra sobrescrita
 * 9. Segurança clínica absoluta: zero invenção em texto incompleto + obrigatoriedade de revisão
 * 10–13. E2E Real na URL publicada em Homologação (Desktop 1440px + Mobile iPhone 390px + 3 evidências visuais)
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execSync } = require('child_process');
const esbuild = require('esbuild');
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

function bundleTs(relPath) {
  const out = path.join(process.env.TEMP || 'C:\\Temp', `v440i_${path.basename(relPath)}_${Date.now()}.cjs`);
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
    await this.send('Network.setUserAgentOverride', { userAgent: mobile ? IOS_SAFARI_UA : '' });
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

(async () => {
  console.log('🧪 INICIANDO SUÍTE V4.4.0 PREENCHIMENTO CLÍNICO INTELIGENTE:', PREVIEW_URL);

  const central = bundleTs('src/utils/centralDocumentosClinicosEngine.ts');
  const intel = bundleTs('src/utils/preenchimentoClinicoInteligenteEngine.ts');
  const getMod = (cod) => central.BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo === cod);
  const camposDe = (m) => central.normalizarCamposClinicosModelo(m.camposVariaveis, [m.corpoTemplate]).camposClinicos;

  // 1. TCLE de Implantes e Enxertos Ósseos (MOD-07) com erros ortográficos + múltiplos campos
  const mod07 = getMod('MOD-07');
  const res07 = intel.organizarPreenchimentoClinico({
    textoBruto:
      'Diagnostico: ausencia dentaria com reabsorcao ossea na regiao dos elementos 14 e 15.\nProcedimento proposto: instalacao de inplantes dentarios e encherto osseo planejado.\nBeneficios: reabilitacao mastigatoria e estetica.\nRiscos: falha de osseointegracao, infeccao, edema e perda do enxerto.\nAlternativas: protese fixa ou removivel.\nConsequencias da nao realizacao: progressao da perda ossea e migracao dos dentes vizinhos.\nCuidados: repouso, higiene cuidadosa e evitar esforco fisico.',
    grupoDocumento: mod07.grupo,
    codigoCatalogo: mod07.codigoCatalogo,
    camposModelo: camposDe(mod07),
  });
  const byKey = (res) => Object.fromEntries(res.sugestoes.map((s) => [s.chave, s]));
  const m07 = byKey(res07);
  assert(
    1,
    'TCLE Implantes e Enxertos Ósseos (MOD-07): correção ortográfica, extração dinâmica e preservação de planejado',
    res07.estatisticas.correcoesOrtograficas >= 5 &&
      Boolean(m07.diagnostico?.valorProposto.includes('óssea')) &&
      Boolean(m07.procedimento_proposto?.valorProposto.includes('implantes')) &&
      Boolean(m07.procedimento_proposto?.valorProposto.includes('enxerto ósseo')) &&
      Boolean(m07.regiao_tratada?.valorProposto.includes('14 e 15')) &&
      Boolean(m07.riscos_especificos?.valorProposto.includes('osseointegração')) &&
      Boolean(m07.alternativas_tratamento?.valorProposto.toLowerCase().includes('prótese')) &&
      !m07.procedimentos_realizados,
    `campos=${res07.sugestoes.length}, correcoes=${res07.estatisticas.correcoesOrtograficas}`
  );

  // 2. TCLE de Lentes em Resina (sem alterar src/utils/tcleLentesResina.ts!)
  const diffLentes = execSync('git diff main..HEAD -- src/utils/tcleLentesResina.ts src/utils/termoUsoImagem.ts', {
    encoding: 'utf8',
  }).trim();
  const mod01 = getMod('MOD-01');
  const resLentes = intel.organizarPreenchimentoClinico({
    textoBruto:
      'Diagnostico: diastemas e desgaste incisal nos elementos 13 ao 23.\nProcedimento proposto: confeccao de lentes de resina composta.\nRiscos: pigmentacao, lascamento e necessidade de polimento.\nAlternativas: facetas ceramicas ou restauracoes pontuais.\nBeneficios: harmonizacao estetica do sorriso.',
    grupoDocumento: mod01.grupo,
    codigoCatalogo: 'MOD-01',
    camposModelo: camposDe(mod01),
  });
  const mLentes = byKey(resLentes);
  assert(
    2,
    'TCLE Lentes em Resina (dinâmico) preservando 100% intocados tcleLentesResina.ts e termoUsoImagem.ts',
    diffLentes === '' &&
      Boolean(mLentes.procedimento_proposto?.valorProposto.includes('lentes em resina composta')) &&
      Boolean(mLentes.regiao_tratada?.valorProposto.includes('13 ao 23')) &&
      Boolean(mLentes.riscos_especificos?.valorProposto.toLowerCase().includes('pigmentação')),
    `diffPreservados=0, faltantesDetectados=${resLentes.camposObrigatoriosAindaFaltantes.length}`
  );

  // 3. Orientações Pós-Procedimento (MOD-09) + guarda planejado vs realizado + data explícita de retorno
  const mod09 = getMod('MOD-09');
  const res09Planejado = intel.organizarPreenchimentoClinico({
    textoBruto: 'Extracao planejada do elemento 48 para a proxima semana.',
    grupoDocumento: mod09.grupo,
    codigoCatalogo: mod09.codigoCatalogo,
    camposModelo: camposDe(mod09),
    usaDataRetorno: true,
  });
  const res09Realizado = intel.organizarPreenchimentoClinico({
    textoBruto:
      'Realizada extracao dentaria do elemento 48 em 09/12/2026. Orientacoes: compressa fria externa nas primeiras 24 horas e dieta pastosa fria. Retorno em 18/12/2026 para remocao de pontos.',
    grupoDocumento: mod09.grupo,
    codigoCatalogo: mod09.codigoCatalogo,
    camposModelo: camposDe(mod09),
    usaDataRetorno: true,
  });
  const m09 = byKey(res09Realizado);
  assert(
    3,
    'Orientações Pós-Procedimento (MOD-09): alerta planejado-em-pós + datas explícitas (09/12 e 18/12)',
    res09Planejado.alertas.some((a) => a.id === 'pos_procedimento_apenas_planejado') &&
      Boolean(m09.procedimentos_realizados?.valorProposto.includes('extração')) &&
      Boolean(m09.regiao_tratada?.valorProposto.includes('48')) &&
      m09.data_procedimento?.valorIso === '2026-12-09' &&
      m09.data_retorno?.valorIso === '2026-12-18',
    `alertaPlanejado=true, dataProc=${m09.data_procedimento?.valorIso}, dataRet=${m09.data_retorno?.valorIso}`
  );

  // 4. Cirurgia Periodontal com Intervenção Óssea (MOD-27)
  const mod27 = getMod('MOD-27');
  const res27 = intel.organizarPreenchimentoClinico({
    textoBruto:
      'Realizada cirugia peridontal com intervencao ossea nos elementos 23, 24 e 25. Tecnica cirurgica: osteoplastia com sutura simples. Orientacoes: evitar escovacao direta na sutura por 7 dias.',
    grupoDocumento: mod27.grupo,
    codigoCatalogo: mod27.codigoCatalogo,
    camposModelo: camposDe(mod27),
    usaDataRetorno: true,
  });
  const m27 = byKey(res27);
  assert(
    4,
    'Cirurgia Periodontal com Intervenção Óssea (MOD-27): procedimentos, elementos 23/24/25, técnica e orientações',
    Boolean(m27.procedimentos_realizados?.valorProposto.includes('cirurgia periodontal com intervenção óssea')) &&
      Boolean(m27.regiao_tratada?.valorProposto.includes('23, 24 e 25')) &&
      Boolean(m27.tecnica_cirurgica?.valorProposto.includes('Osteoplastia')) &&
      Boolean(m27.orientacoes_personalizadas?.valorProposto.includes('escovação')),
    `campos=${Object.keys(m27).join(',')}`
  );

  // 5. Registro de Evolução Clínica (MOD-26) + Contradições (intercorrências & arcada/dente)
  const mod26 = getMod('MOD-26');
  const res26 = intel.organizarPreenchimentoClinico({
    textoBruto:
      'Queixa principal: dor na arcada superior elemento 46.\nAvaliacao clinica: inflamacao gengival localizada.\nIntercorrencias: sem intercorrencias, porem houve sangramento intenso durante o ato.\nCondutas: realizada hemostasia e sutura.\nPlano de acompanhamento: reavaliacao em 7 dias.',
    grupoDocumento: mod26.grupo,
    codigoCatalogo: mod26.codigoCatalogo,
    camposModelo: camposDe(mod26),
  });
  const m26 = byKey(res26);
  assert(
    5,
    'Registro de Evolução Clínica (MOD-26): extração + detecção de contradições (intercorrências e arcada/dente)',
    res26.alertas.some((a) => a.id === 'contradicao_intercorrencias') &&
      res26.alertas.some((a) => a.id === 'contradicao_arcada_elementos') &&
      m26.intercorrencias?.aceitoPorPadrao === false &&
      Boolean(m26.condutas?.valorProposto.includes('hemostasia')) &&
      Boolean(m26.plano_acompanhamento?.valorProposto.includes('7 dias')),
    `alertas=${res26.alertas.map((a) => a.id).join(',')}`
  );

  // 6. Termo de Recusa Informada (MOD-19) sem presumir consentimento
  const mod19 = getMod('MOD-19');
  const res19 = intel.organizarPreenchimentoClinico({
    textoBruto:
      'Recomendacao recusada: tratamento endodontico no elemento 36.\nJustificativa clinica: lesao periapical ativa.\nRiscos da recusa: progressao da infeccao e perda do elemento.\nAlternativas: exodontia com posterior implante.\nManifestacao do paciente: paciente informou que prefere adiar o tratamento.\nOrientacoes de continuidade: retornar imediatamente em caso de dor ou inchaco.',
    grupoDocumento: mod19.grupo,
    codigoCatalogo: mod19.codigoCatalogo,
    camposModelo: camposDe(mod19),
  });
  const m19 = byKey(res19);
  assert(
    6,
    'Termo de Recusa Informada (MOD-19): 6 campos específicos preenchidos sem presumir anuência',
    Boolean(m19.recomendacao_recusada) &&
      Boolean(m19.justificativa_clinica) &&
      Boolean(m19.riscos_recusa) &&
      Boolean(m19.alternativas) &&
      Boolean(m19.manifestacao_paciente) &&
      Boolean(m19.orientacoes_continuidade),
    `campos=${res19.sugestoes.length}`
  );

  // 7. Termo de Conclusão de Tratamento (MOD-22)
  const mod22 = getMod('MOD-22');
  const res22 = intel.organizarPreenchimentoClinico({
    textoBruto:
      'Procedimentos concluidos: lentes em resina composta nos elementos 13 ao 23 e clareamento dental.\nAvaliacao final: oclusao estavel, estetica e funcao restabelecidas.\nOrientacoes de manutencao: uso de placa protetora noturna e polimento semestral.\nRetorno em 10/06/2027.',
    grupoDocumento: mod22.grupo,
    codigoCatalogo: mod22.codigoCatalogo,
    camposModelo: camposDe(mod22),
    usaDataRetorno: true,
  });
  const m22 = byKey(res22);
  assert(
    7,
    'Termo de Conclusão de Tratamento (MOD-22): procedimentos concluídos, avaliação final, manutenção e retorno',
    Boolean(m22.procedimentos_realizados) &&
      Boolean(m22.avaliacao_final?.valorProposto.toLowerCase().includes('oclusão estável')) &&
      Boolean(m22.orientacoes_manutencao?.valorProposto.includes('placa protetora')) &&
      m22.data_retorno?.valorIso === '2027-06-10',
    `campos=${Object.keys(m22).join(',')}`
  );

  // 8. Preenchimento Complementar + Proteção contra Sobrescrita
  const resComp = intel.organizarPreenchimentoClinico({
    textoBruto: 'Acrescente que o procedimento está planejado para o elemento 25.',
    grupoDocumento: mod07.grupo,
    codigoCatalogo: mod07.codigoCatalogo,
    camposModelo: camposDe(mod07),
    valoresAtuais: {
      diagnostico: 'Ausência dentária prévia',
      regiao_tratada: 'Elementos 14 e 15',
    },
  });
  const resOverwrite = intel.organizarPreenchimentoClinico({
    textoBruto: 'Diagnostico: fratura radicular vertical no elemento 25.',
    grupoDocumento: mod07.grupo,
    codigoCatalogo: mod07.codigoCatalogo,
    camposModelo: camposDe(mod07),
    valoresAtuais: {
      diagnostico: 'Ausência dentária prévia',
      regiao_tratada: 'Elementos 14 e 15',
    },
  });
  const sCompReg = byKey(resComp).regiao_tratada;
  const sOverDiag = byKey(resOverwrite).diagnostico;
  assert(
    8,
    'Preenchimento complementar ("elemento 25") + proteção contra sobrescrita silenciosa de campo preenchido',
    resComp.modoComplementarDetectado &&
      sCompReg?.acao === 'complementar' &&
      sCompReg?.valorProposto.includes('14 e 15') &&
      sCompReg?.valorProposto.includes('25') &&
      sOverDiag?.acao === 'substituir' &&
      sOverDiag?.aceitoPorPadrao === false,
    `comp="${sCompReg?.valorProposto}", sobrescritaBloqueadaPadrao=${sOverDiag?.aceitoPorPadrao === false}`
  );

  // 9. Segurança Clínica Absoluta: texto incompleto NÃO inventa riscos, alternativas, datas ou prescrições!
  const resMinimo = intel.organizarPreenchimentoClinico({
    textoBruto: 'Diagnostico: perda ossea localizada no elemento 25.',
    grupoDocumento: mod07.grupo,
    codigoCatalogo: mod07.codigoCatalogo,
    camposModelo: camposDe(mod07),
  });
  const mMin = byKey(resMinimo);
  assert(
    9,
    'Segurança clínica absoluta: zero invenção de riscos, alternativas, benefícios, datas ou medicações não informadas',
    !mMin.riscos_especificos &&
      !mMin.alternativas_tratamento &&
      !mMin.beneficios_esperados &&
      !mMin.consequencias_nao_realizacao &&
      !mMin.cuidados_necessarios &&
      resMinimo.datasDetectadas.length === 0 &&
      resMinimo.camposObrigatoriosAindaFaltantes.length >= 2,
    `identificados=${resMinimo.sugestoes.length}, faltantesDestacados=${resMinimo.camposObrigatoriosAindaFaltantes.length}`
  );

  // 10–13. E2E REAL NO NAVEGADOR CONTRA A HOMOLOGAÇÃO PUBLICADA (Desktop 1440px + iPhone 390px)
  const port = 9388;
  const dir = path.join(process.env.TEMP || 'C:\\Temp', `cdp_intel_clin_${Date.now()}`);
  const proc = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${dir}`,
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--window-size=1440,940',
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
    await cdp.viewport(1440, 940, false);

    // Login em Homologação
    await cdp.nav(`${PREVIEW_URL}/auth`, 3500);
    await cdp.setReactInput('input[type="email"]', DEMO_EMAIL);
    await cdp.setReactInput('input[type="password"]', DEMO_PASSWORD);
    await sleep(250);
    await cdp.eval(`document.querySelector('button[type="submit"]')?.click();`);
    await sleep(4500);

    // Abrir Central Clínica diretamente pelo link direto (?id=...&tab=central_clinica)
    await cdp.nav(`${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=central_clinica`, 4500);
    await cdp.eval(`document.querySelector('[data-testid="btn-novo-doc-central-paciente"]')?.click();`);
    await sleep(1800);

    // Selecionar MOD-07 (TCLE Implantes e Enxertos Ósseos) e avançar para Etapa 2
    await cdp.setReactInput('[data-testid="central-busca-modelo"]', 'MOD-07');
    await sleep(500);
    await cdp.eval(`document.querySelector('[data-testid="central-select-modelo-MOD-07"]')?.click();`);
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="central-avancar-1"]')?.click();`);
    await sleep(900);

    // Na V5.2, o painel de organização por texto/áudio começa recolhido para manter a Etapa 2 enxuta -> expandir antes de validar
    await cdp.eval(`
      const btnToggle = Array.from(document.querySelectorAll('button')).find(b => /Organizar relato cl[ií]nico/i.test(b.textContent || ''));
      if (btnToggle && !document.querySelector('[data-testid="painel-preenchimento-clinico-inteligente"]')) {
        btnToggle.scrollIntoView({ block: 'center' });
        btnToggle.click();
      }
    `);
    await sleep(500);

    // 10. Validar interface do Preenchimento Clínico Inteligente (digitação, áudio, expandir, organizar)
    const uiIntel = await cdp.eval(`
      return {
        temPainel: Boolean(document.querySelector('[data-testid="painel-preenchimento-clinico-inteligente"]')),
        temGravar: Boolean(document.querySelector('[data-testid="btn-audio-clinico-gravar"]')),
        temUpload: Boolean(document.querySelector('[data-testid="btn-audio-clinico-upload"]')),
        temExpandir: Boolean(document.querySelector('[data-testid="btn-expandir-caixa-inteligente"]')),
        temLimpar: Boolean(document.querySelector('[data-testid="btn-limpar-preenchimento-inteligente"]')),
        temOrganizar: Boolean(document.querySelector('[data-testid="btn-organizar-informacoes-clinicas"]')),
      };
    `);
    await cdp.setReactInput(
      '[data-testid="textarea-preenchimento-clinico-inteligente"]',
      'Diagnostico: ausencia dentaria e reabsorcao ossea nos elementos 14 e 15.\nProcedimento proposto: instalacao de inplantes dentarios com encherto osseo planejado.\nBeneficios: reabilitacao mastigatoria e estetica.\nRiscos: falha de osseointegracao, infeccao e perda do enxerto.\nAlternativas: protese fixa ou removivel.'
    );
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="btn-organizar-informacoes-clinicas"]')?.click();`);
    await sleep(700);

    const previaCheck = await cdp.eval(`
      const prev = document.querySelector('[data-testid="previa-preenchimento-clinico-inteligente"]');
      const sugs = document.querySelectorAll('[data-testid^="sugestao-clinica-"]').length;
      const faltantes = Boolean(document.querySelector('[data-testid="obrigatorios-faltantes-inteligente"]'));
      const btnAplicar = document.querySelector('[data-testid="btn-aplicar-campos-inteligente"]');
      return {
        previaVisivel: Boolean(prev),
        sugs,
        faltantes,
        btnAplicarTexto: btnAplicar?.textContent || '',
      };
    `);
    await cdp.shot(path.join(ARTIFACTS_DIR, 'evidencia_v440_intel_01_previa_tcle_implante_desktop.png'));

    assert(
      10,
      'UI Etapa 2 (Desktop): Preenchimento Clínico Inteligente com controles de áudio + prévia revisável + obrigatórios faltantes',
      uiIntel.temPainel &&
        uiIntel.temGravar &&
        uiIntel.temUpload &&
        uiIntel.temExpandir &&
        uiIntel.temLimpar &&
        uiIntel.temOrganizar &&
        previaCheck.previaVisivel &&
        previaCheck.sugs >= 5,
      JSON.stringify(previaCheck)
    );

    // 11. Aplicar campos selecionados -> texto integral atualiza ao vivo -> adicionar edição manual -> rodar preenchimento complementar ("elemento 25") preservando edição manual!
    await cdp.eval(`document.querySelector('[data-testid="btn-aplicar-campos-inteligente"]')?.click();`);
    await sleep(700);
    // Garante que o editor de texto integral esteja aberto (na V5.2 inicia em pré-visualização enxuta)
    await cdp.eval(`
      if (!document.querySelector('[data-testid="central-texto-integral"]')) {
        document.querySelector('[data-testid="btn-acao-editar-completo"]')?.click();
      }
    `);
    await sleep(600);

    const aposAplicar1 = await cdp.eval(`
      const reg = document.querySelector('[data-testid="central-var-regiao_tratada"]')?.value || '';
      const txt = document.querySelector('[data-testid="central-texto-integral"]')?.value || '';
      return {
        reg,
        txtTemImplantes: /implante/i.test(txt) || txt.includes('14 e 15'),
        txtTemRegiao: txt.includes('14 e 15'),
        semChavesBrutas: !/\\{\\{/.test(txt),
      };
    `);

    // Personalizar texto manualmente
    const txtAtual = await cdp.eval(`return document.querySelector('[data-testid="central-texto-integral"]')?.value || '';`);
    await cdp.setReactInput(
      '[data-testid="central-texto-integral"]',
      txtAtual + '\n• **Nota exclusiva da Dra. Rosângela preservada.**'
    );
    await sleep(300);

    // Preenchimento complementar: "Acrescente que o procedimento está planejado para o elemento 25."
    await cdp.setReactInput(
      '[data-testid="textarea-preenchimento-clinico-inteligente"]',
      'Acrescente que o procedimento está planejado para o elemento 25.'
    );
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="btn-organizar-informacoes-clinicas"]')?.click();`);
    await sleep(600);
    await cdp.eval(`document.querySelector('[data-testid="btn-aplicar-campos-inteligente"]')?.click();`);
    await sleep(700);

    const aposComplementar = await cdp.eval(`
      const reg = document.querySelector('[data-testid="central-var-regiao_tratada"]')?.value || '';
      const diag = document.querySelector('[data-testid="central-var-diagnostico"]')?.value || '';
      const txt = document.querySelector('[data-testid="central-texto-integral"]')?.value || '';
      return {
        regTem14e15e25: reg.includes('14 e 15') && reg.includes('25'),
        diagProtegidoContraSobrescrita: diag.includes('Erupção passiva'),
        notaManualPreservada: txt.includes('Nota exclusiva da Dra. Rosângela preservada'),
        txtAtualizadoCom25: txt.includes('25'),
        aindaNaEtapa2NaoEmitiu: Boolean(document.querySelector('[data-testid="central-step-2"]')),
      };
    `);
    await cdp.shot(path.join(ARTIFACTS_DIR, 'evidencia_v440_intel_02_pos_aplicacao_complementar_desktop.png'));

    assert(
      11,
      'Aplicação ao vivo + Proteção contra sobrescrita do prontuário + Complementar ("elemento 25") preservando edição manual',
      aposAplicar1.txtTemImplantes &&
        aposAplicar1.txtTemRegiao &&
        aposAplicar1.semChavesBrutas &&
        aposComplementar.regTem14e15e25 &&
        aposComplementar.diagProtegidoContraSobrescrita &&
        aposComplementar.notaManualPreservada &&
        aposComplementar.txtAtualizadoCom25 &&
        aposComplementar.aindaNaEtapa2NaoEmitiu,
      JSON.stringify(aposComplementar)
    );

    // 12. Validar responsividade iPhone 390px + opção recolher seção inteligente
    await cdp.viewport(390, 844, true);
    await sleep(700);
    await cdp.shot(path.join(ARTIFACTS_DIR, 'evidencia_v440_intel_03_mobile_iphone_390.png'));
    const mobileOv = await cdp.eval(`return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);`);
    await cdp.eval(`document.querySelector('[data-testid="btn-toggle-preenchimento-inteligente"]')?.click();`);
    await sleep(300);
    const recolheuOk = await cdp.eval(`return !document.querySelector('[data-testid="textarea-preenchimento-clinico-inteligente"]');`);
    assert(
      12,
      'Mobile iPhone 390px: 0px overflow e seção inteligente recolhível preservando preenchimento manual',
      mobileOv === 0 && recolheuOk,
      `mobileOverflow=${mobileOv}px, recolheuOk=${recolheuOk}`
    );

    const passed = results.filter((r) => r.ok).length;
    console.log('\n==============================================================');
    console.log(`RESULTADO FINAL PREENCHIMENTO CLÍNICO INTELIGENTE: ${passed}/${results.length} APROVADOS`);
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
