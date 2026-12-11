/**
 * SUÍTE COMPLETA DE 34 TESTES OBRIGATÓRIOS — PERCENTUAIS DE ENTRADA & DIGITAÇÃO MONETÁRIA (V4.1.0)
 *
 * Executa:
 *  - PARTE 1: Testes determinísticos de motor (parsing pt-BR, centavos inteiros, percentuais bidirecionais,
 *             modos percentual vs valor fixo, 100% sem parcelas zero, arredondamento, datas manuais,
 *             múltiplas propostas independentes).
 *  - PARTE 2: Testes REAIS tecla por tecla no navegador (Microsoft Edge Headless via CDP) sobre a URL
 *             oficial de Homologação Preview (Desktop 1366x950 e Mobile 390x844), incluindo:
 *             digitação real, Ctrl+A, Backspace, Delete, edição no meio do número (preservação do cursor),
 *             colagem de "R$ 5.000,00", vírgula sem interrupção, teclado numérico, todos os 8 atalhos de %,
 *             percentual fracionado 12,5%, bloqueio >100% e >total, salvar e reabrir orçamento,
 *             além de capturas de tela reais Desktop & Mobile.
 *
 * ESTRITAMENTE EM HOMOLOGAÇÃO (fsroaymkuopapwlnknhl). NUNCA TOCA PRODUÇÃO.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const esbuild = require('esbuild');

const PREVIEW_URL =
  process.env.HOMOLOG_PREVIEW_URL ||
  'https://feature-v4-1-0-composicao-fi.sistema-clinica-rose.pages.dev';
const DEMO_EMAIL = process.env.HOMOLOG_EMAIL || 'homolog.v410@clinicarose.test';
const DEMO_PASSWORD = process.env.HOMOLOG_PASSWORD || 'HomologV410!2026#Safe';
const DEMO_PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';
const ARTIFACTS_DIR =
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';
const SKIP_BROWSER = process.env.SKIP_BROWSER === '1';

const results = [];
function assert(id, nome, cond, detalhe = '') {
  results.push({ id, nome, ok: Boolean(cond), detalhe });
  const icon = cond ? 'PASS' : 'FAIL';
  console.log(`[${icon}] #${String(id).padStart(2, '0')} ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

function compileTsModule(entryFile, outFile) {
  esbuild.buildSync({
    entryPoints: [entryFile],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    tsconfig: path.resolve(__dirname, '..', 'tsconfig.json'),
    define: {
      'import.meta.env': JSON.stringify({
        VITE_APP_ENV: 'homologacao',
        VITE_SUPABASE_URL: 'https://fsroaymkuopapwlnknhl.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'homologacao-placeholder',
      }),
    },
  });
  delete require.cache[require.resolve(outFile)];
  return require(outFile);
}

async function runPart1EngineTests() {
  console.log('\n=== PARTE 1: MOTOR MONETÁRIO BR & PERCENTUAIS BIDIRECIONAIS ===\n');
  const tmpDir = path.join(ARTIFACTS_DIR, 'scratch', 'v410_usabilidade_bundle');
  fs.mkdirSync(tmpDir, { recursive: true });

  const monetario = compileTsModule(
    path.resolve(__dirname, '..', 'src', 'utils', 'monetarioBr.ts'),
    path.join(tmpDir, 'monetarioBr.cjs')
  );
  const comp = compileTsModule(
    path.resolve(__dirname, '..', 'src', 'utils', 'composicaoFinanceira.ts'),
    path.join(tmpDir, 'composicaoFinanceira.cjs')
  );

  // #1 - 5000 -> R$ 5.000,00 (NUNCA R$ 50,00)
  const p5000 = monetario.parseEntradaMonetariaBrl('5000');
  assert(
    1,
    'Parse "5000" -> 500000 centavos (R$ 5.000,00, nunca R$ 50,00)',
    p5000.valido && p5000.centavos === 500000 && monetario.formatarCentavosBrlSemSimbolo(p5000.centavos) === '5.000,00',
    `${p5000.centavos} centavos (${monetario.formatarCentavosBrlSemSimbolo(p5000.centavos)})`
  );

  // #2 - 1500,50 -> R$ 1.500,50
  const p150050 = monetario.parseEntradaMonetariaBrl('1500,50');
  assert(
    2,
    'Parse "1500,50" -> 150050 centavos (R$ 1.500,50)',
    p150050.valido && p150050.centavos === 150050 && monetario.formatarCentavosBrlSemSimbolo(p150050.centavos) === '1.500,50',
    `${p150050.centavos} centavos`
  );

  // #3 - 0,50 -> R$ 0,50
  const p050 = monetario.parseEntradaMonetariaBrl('0,50');
  assert(
    3,
    'Parse "0,50" -> 50 centavos (R$ 0,50)',
    p050.valido && p050.centavos === 50 && monetario.formatarCentavosBrlSemSimbolo(p050.centavos) === '0,50',
    `${p050.centavos} centavos`
  );

  // #4 - 10000,99 -> R$ 10.000,99
  const p1000099 = monetario.parseEntradaMonetariaBrl('10000,99');
  assert(
    4,
    'Parse "10000,99" -> 1000099 centavos (R$ 10.000,99)',
    p1000099.valido && p1000099.centavos === 1000099 && monetario.formatarCentavosBrlSemSimbolo(p1000099.centavos) === '10.000,99',
    `${p1000099.centavos} centavos`
  );

  // Extra format coverage: 5.000,00 | 1.500,50 | R$ 2.500,00 | "" | "1500," | NaN | negative
  const pColado = monetario.parseEntradaMonetariaBrl('R$ 2.500,00');
  const pMilhar = monetario.parseEntradaMonetariaBrl('5.000,00');
  const pIntermed = monetario.parseEntradaMonetariaBrl('1500,');
  const pInvalido = monetario.parseEntradaMonetariaBrl('abc');
  const pNeg = monetario.parseEntradaMonetariaBrl('-100,00', { permitirNegativo: false });
  const pNegOk = monetario.parseEntradaMonetariaBrl('-100,00', { permitirNegativo: true });
  const edLimpa = monetario.formatarCentavosParaEdicaoLimpa(500000);
  const sanMilhar = monetario.sanitizarTextoDigitacaoMoeda('5.000,00');
  assert(
    9,
    'Colagem "R$ 2.500,00", "5.000,00", intermediário "1500,", rejeição de inválidos e edição limpa sem pontos',
    pColado.valido &&
      pColado.centavos === 250000 &&
      pMilhar.valido &&
      pMilhar.centavos === 500000 &&
      pIntermed.valido &&
      pIntermed.centavos === 150000 &&
      !pInvalido.valido &&
      !pNeg.valido &&
      pNegOk.valido &&
      pNegOk.centavos === -10000 &&
      edLimpa === '5000' &&
      sanMilhar === '5.000,00',
    `colado=${pColado.centavos}, edLimpa="${edLimpa}", sanMilhar="${sanMilhar}"`
  );

  // Construção de proposta R$ 5.000,00 com Entrada PIX + PIX Parcelado 4x (modo automático)
  const entrada = comp.aplicarPadraoEntradaQuitada(
    comp.criarFormaPagamento({
      meio: 'pix',
      finalidade: 'entrada',
      modoValor: 'manual',
      valorCentavos: 200000,
    }),
    { contaPadraoId: 'conta-pix-1', contaPadraoNome: 'Contabilizei PJ' }
  );
  const restante = comp.criarFormaPagamento({
    meio: 'pix_parcelado',
    finalidade: 'saldo',
    modoValor: 'automatico',
    valorCentavos: 300000,
    quantidadeParcelas: 4,
    dataPrevista: '2027-01-16',
    frequencia: 'mensal',
  });
  // Marca parcela 2 com data manual para testar preservação (Teste #28)
  restante.parcelas[1] = {
    ...restante.parcelas[1],
    dataVencimento: '2027-02-22',
    dataEditadaManualmente: true,
  };

  let propBase = comp.recalcularPropostaComercial({
    id: 'prop-test-1',
    titulo: 'Opção 1: PIX + PIX Parcelado (4x)',
    valorBaseCentavos: 500000,
    descontoCentavos: 0,
    acrescimoCentavos: 0,
    valorFinalCentavos: 500000,
    formaSaldoId: restante.id,
    formas: [entrada, restante],
  });

  // #13 - Todos os atalhos rápidos: 10, 20, 30, 40, 50, 60, 70, 100
  const esperadosAtalhos = {
    10: 50000,
    20: 100000,
    30: 150000,
    40: 200000,
    50: 250000,
    60: 300000,
    70: 350000,
    100: 500000,
  };
  let todosAtalhosOk = true;
  const detalhesAtalhos = [];
  for (const [percStr, espCent] of Object.entries(esperadosAtalhos)) {
    const perc = Number(percStr);
    const res = comp.aplicarPercentualNaFormaProposta(propBase, entrada.id, perc);
    const fEnt = res.formas.find((f) => f.id === entrada.id);
    const fSal = res.formas.find((f) => f.id === restante.id);
    if (perc === 100) {
      if (!fEnt || fEnt.valorCentavos !== 500000 || res.formas.length !== 1 || fEnt.valorRecebidoCentavos !== 500000) {
        todosAtalhosOk = false;
      }
    } else {
      if (
        !fEnt ||
        fEnt.valorCentavos !== espCent ||
        fEnt.valorRecebidoCentavos !== espCent ||
        !fSal ||
        fSal.valorCentavos !== 500000 - espCent
      ) {
        todosAtalhosOk = false;
      }
    }
    detalhesAtalhos.push(`${perc}%=${fEnt?.valorCentavos}`);
  }
  assert(
    13,
    'Atalhos rápidos 10%, 20%, 30%, 40%, 50%, 60%, 70%, 100% sobre R$ 5.000,00',
    todosAtalhosOk,
    detalhesAtalhos.join(', ')
  );

  // #14 e #15 - Percentual personalizado fracionado: 12,5% = R$ 625,00 | 33,33% = R$ 1.666,50 | 45,5% = R$ 2.275,00
  const p125 = comp.aplicarPercentualNaFormaProposta(propBase, entrada.id, 12.5);
  const p3333 = comp.aplicarPercentualNaFormaProposta(propBase, entrada.id, 33.33);
  const p455 = comp.aplicarPercentualNaFormaProposta(propBase, entrada.id, 45.5);
  assert(
    15,
    'Percentuais fracionados 12,5% (R$ 625,00), 33,33% (R$ 1.666,50) e 45,5% (R$ 2.275,00)',
    p125.formas[0].valorCentavos === 62500 &&
      p125.formas[1].valorCentavos === 437500 &&
      p3333.formas[0].valorCentavos === 166650 &&
      p3333.formas[1].valorCentavos === 333350 &&
      p455.formas[0].valorCentavos === 227500 &&
      p455.formas[1].valorCentavos === 272500,
    `12,5%=${p125.formas[0].valorCentavos}, 33,33%=${p3333.formas[0].valorCentavos}, 45,5%=${p455.formas[0].valorCentavos}`
  );

  // #16 e #17 - Sincronização bidirecional % <-> R$ + saldo restante + parcelas
  const percDe1500 = comp.calcularPercentualPorValorCentavos(150000, 500000);
  const prop40 = comp.aplicarPercentualNaFormaProposta(propBase, entrada.id, 40);
  assert(
    16,
    'Sincronização bidirecional: 40% -> R$ 2.000,00 (saldo R$ 3.000,00 em 4x R$ 750,00) e R$ 1.500,00 -> 30%',
    prop40.formas[0].valorCentavos === 200000 &&
      prop40.formas[1].valorCentavos === 300000 &&
      prop40.formas[1].parcelas.every((p) => p.valorCentavos === 75000) &&
      percDe1500 === 30,
    `40%->${prop40.formas[0].valorCentavos}, 4x=${prop40.formas[1].parcelas[0].valorCentavos}, R$1500->${percDe1500}%`
  );

  // #18 - Alterar total/desconto mantendo modo 'percentual' (40% de R$ 4.000 = R$ 1.600, saldo R$ 2.400 em 4x R$ 600)
  const propDescModoPerc = comp.aplicarDescontoOuAcrescimoProposta(
    prop40,
    { descontoCentavos: 100000 },
    500000
  );
  assert(
    18,
    'Modo Entrada por Percentual: desconto R$ 1.000 -> total R$ 4.000 mantém 40% (R$ 1.600) e saldo R$ 2.400 (4x R$ 600)',
    propDescModoPerc.valorFinalCentavos === 400000 &&
      propDescModoPerc.formas[0].valorCentavos === 160000 &&
      propDescModoPerc.formas[0].percentualSobreProposta === 40 &&
      propDescModoPerc.formas[0].valorRecebidoCentavos === 160000 &&
      propDescModoPerc.formas[1].valorCentavos === 240000 &&
      propDescModoPerc.formas[1].parcelas.every((p) => p.valorCentavos === 60000),
    `entrada=${propDescModoPerc.formas[0].valorCentavos} (${propDescModoPerc.formas[0].percentualSobreProposta}%), saldo=${propDescModoPerc.formas[1].valorCentavos}`
  );

  // #19 - Alterar total/desconto mantendo modo 'valor_fixo' (R$ 2.000 fixo sobre R$ 4.000 -> 50%, saldo R$ 2.000 em 4x R$ 500)
  const propFixo = {
    ...prop40,
    formas: prop40.formas.map((f, i) =>
      i === 0 ? { ...f, modoCalculoEntrada: 'valor_fixo', percentualSobreProposta: 40 } : f
    ),
  };
  const propDescModoFixo = comp.aplicarDescontoOuAcrescimoProposta(
    propFixo,
    { descontoCentavos: 100000 },
    500000
  );
  assert(
    19,
    'Modo Entrada por Valor Fixo: desconto R$ 1.000 -> total R$ 4.000 mantém R$ 2.000 (atualiza p/ 50%) e saldo R$ 2.000 (4x R$ 500)',
    propDescModoFixo.valorFinalCentavos === 400000 &&
      propDescModoFixo.formas[0].valorCentavos === 200000 &&
      propDescModoFixo.formas[0].percentualSobreProposta === 50 &&
      propDescModoFixo.formas[1].valorCentavos === 200000 &&
      propDescModoFixo.formas[1].parcelas.every((p) => p.valorCentavos === 50000),
    `entrada=${propDescModoFixo.formas[0].valorCentavos} (${propDescModoFixo.formas[0].percentualSobreProposta}%), saldo=${propDescModoFixo.formas[1].valorCentavos}`
  );

  // #23 - Entrada de 100% zera saldo restante e não gera parcelas de valor zero
  const prop100 = comp.aplicarPercentualNaFormaProposta(propBase, entrada.id, 100);
  const val100 = comp.validarPropostaComercial(prop100, { valorFinalOrcamentoCentavos: 500000 });
  assert(
    23,
    'Entrada de 100% zera saldo restante, remove formas zeradas e passa validação sem parcelas de R$ 0,00',
    prop100.formas.length === 1 &&
      prop100.formas[0].valorCentavos === 500000 &&
      comp.calcularSaldoNaoDistribuidoCentavos(prop100) === 0 &&
      prop100.formas.every((f) => f.parcelas.every((p) => p.valorCentavos > 0)) &&
      val100.valido,
    `formas=${prop100.formas.length}, valido=${val100.valido}`
  );

  // #24 e #25 - Bloqueio de percentual >100% / <0% e valor > total
  const p105 = monetario.parseEntradaPercentualBr('105', 100);
  const pNegPerc = monetario.parseEntradaPercentualBr('-10', 100);
  const pExcedeTotal = monetario.parseEntradaMonetariaBrl('6000,00', { maxCentavos: 500000 });
  assert(
    24,
    'Bloqueio de percentual >100% (105%), negativo (-10%) e valor superior ao total (R$ 6.000 > R$ 5.000)',
    !p105.valido && !pNegPerc.valido && !pExcedeTotal.valido,
    `105%:${p105.erro} | 6000>5000:${pExcedeTotal.erro}`
  );

  // #26 - Arredondamento em centavos (R$ 1.000,00 / 3 = 333,34 + 333,33 + 333,33)
  const dist3 = comp.distribuirParcelasCentavos(100000, 3);
  assert(
    26,
    'Arredondamento exato em centavos (R$ 1.000,00 em 3x = 333,34 + 333,33 + 333,33)',
    dist3[0] === 33334 && dist3[1] === 33333 && dist3[2] === 33333 && dist3.reduce((a, b) => a + b, 0) === 100000,
    dist3.join(' + ')
  );

  // #27 e #28 - Preservar valores manuais das demais formas + preservar datas editadas manualmente
  const fManual3 = comp.criarFormaPagamento({
    meio: 'cartao_credito',
    finalidade: 'complemento',
    modoValor: 'manual',
    valorCentavos: 100000,
    quantidadeParcelas: 2,
  });
  const prop3Formas = comp.recalcularPropostaComercial({
    ...propBase,
    formas: [entrada, fManual3, { ...restante, valorCentavos: 200000 }],
  });
  const prop3Atualizada = comp.aplicarPercentualNaFormaProposta(prop3Formas, entrada.id, 30); // Entrada 1500, Manual Cartão fica 1000, Auto PIX Parc vira 2500!
  const dataManualPreservada = prop3Atualizada.formas[2].parcelas[1].dataVencimento;
  assert(
    27,
    'Preserva valor manual da 2ª forma (R$ 1.000,00) e data manual (2027-02-22) após mudar % da entrada',
    prop3Atualizada.formas[0].valorCentavos === 150000 &&
      prop3Atualizada.formas[1].valorCentavos === 100000 &&
      prop3Atualizada.formas[2].valorCentavos === 250000 &&
      dataManualPreservada === '2027-02-22' &&
      prop3Atualizada.formas[2].parcelas[1].dataEditadaManualmente === true,
    `ent=1500, manual=1000, auto=2500, dataManual=${dataManualPreservada}`
  );

  // #33 - Múltiplas propostas independentes
  const propA = comp.aplicarPercentualNaFormaProposta(propBase, entrada.id, 20);
  const propB = comp.aplicarPercentualNaFormaProposta(propBase, entrada.id, 60);
  assert(
    33,
    'Múltiplas propostas 100% independentes (alterar Opção B não altera Opção A nem original)',
    propBase.formas[0].valorCentavos === 200000 &&
      propA.formas[0].valorCentavos === 100000 &&
      propB.formas[0].valorCentavos === 300000,
    `orig=2000, A=1000, B=3000`
  );
}

// ============================================================================
// PARTE 2: TESTES REAIS TECLA POR TECLA NO NAVEGADOR (EDGE HEADLESS CDP)
// ============================================================================
function findEdgeBinary() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function getJson(url) {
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

async function waitForPort(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const list = await getJson(`http://127.0.0.1:${port}/json/list`);
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout aguardando DevTools na porta ${port}`);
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
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }
  async keyPress(key, code, keyCode, modifiers = 0) {
    await this.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
      modifiers,
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
      modifiers,
    });
  }
  async typeChar(ch) {
    const code =
      ch >= '0' && ch <= '9'
        ? `Digit${ch}`
        : ch === ','
          ? 'Comma'
          : ch === '.'
            ? 'Period'
            : `Key${ch.toUpperCase()}`;
    const vk = ch === ',' ? 188 : ch === '.' ? 190 : ch.charCodeAt(0);
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: ch,
      text: ch,
      unmodifiedText: ch,
      code,
      windowsVirtualKeyCode: vk,
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: ch,
      code,
      windowsVirtualKeyCode: vk,
    });
  }
  async typeText(str) {
    for (const ch of str) {
      await this.typeChar(ch);
      await sleep(25);
    }
  }
  async ctrlA() {
    await this.keyPress('a', 'KeyA', 65, 2); // 2 = Ctrl
    await sleep(40);
  }
  async backspace(times = 1) {
    for (let i = 0; i < times; i++) {
      await this.keyPress('Backspace', 'Backspace', 8);
      await sleep(25);
    }
  }
  async del(times = 1) {
    for (let i = 0; i < times; i++) {
      await this.keyPress('Delete', 'Delete', 46);
      await sleep(25);
    }
  }
  async arrowLeft(times = 1) {
    for (let i = 0; i < times; i++) {
      await this.keyPress('ArrowLeft', 'ArrowLeft', 37);
      await sleep(25);
    }
  }
  async tab() {
    await this.keyPress('Tab', 'Tab', 9);
    await sleep(60);
  }
  async screenshot(outPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
  close() {
    try {
      this.ws.close();
    } catch (_) {}
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runPart2RealBrowserTests() {
  console.log('\n=== PARTE 2: TESTES REAIS TECLA POR TECLA NO NAVEGADOR (HOMOLOGAÇÃO PREVIEW) ===\n');
  console.log(`Alvo: ${PREVIEW_URL}`);

  const edgeBin = findEdgeBinary();
  if (!edgeBin) throw new Error('Nenhum navegador Chromium/Edge encontrado.');

  const port = 9247;
  const userDataDir = path.join(ARTIFACTS_DIR, 'scratch', `edge_v410_usab_${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const proc = spawn(
    edgeBin,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1366,950',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let client;
  try {
    const page = await waitForPort(port);
    client = new CDPClient(page.webSocketDebuggerUrl);
    await client.send('Page.enable');
    await client.send('Network.enable');
    await client.send('Network.setBypassServiceWorker', { bypass: true });
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 950,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // 1. Login em Homologação com digitação CDP nativa
    const waitFor = async (fn, timeoutMs = 20000, label = 'condição') => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const v = await fn();
        if (v) return v;
        await sleep(300);
      }
      throw new Error(`Timeout aguardando: ${label}`);
    };

    await client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
    await waitFor(() => client.eval(`return Boolean(document.querySelector('input[type="email"]'));`), 20000, 'Formulário de login');
    await sleep(1000);

    await client.eval(`document.querySelector('input[type="email"]').focus();`);
    await client.send('Input.insertText', { text: DEMO_EMAIL });
    await sleep(150);
    await client.eval(`document.querySelector('input[type="password"]').focus();`);
    await client.send('Input.insertText', { text: DEMO_PASSWORD });
    await sleep(200);
    await client.eval(`document.querySelector('button[type="submit"]').click();`);
    await waitFor(
      () => client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 100;`),
      20000,
      'Redirecionamento pós-login'
    );
    const loggedIn = 'authenticated';

    // 2. Navegar ao paciente de demonstração e abrir módulo Orçamentos (adaptado ao Redesign V4.4/V4.5: card-modulo-orcamentos / tab=orcamentos)
    await client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orcamentos` });
    await waitFor(
      () => client.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-orcamentos"]') || document.body?.innerText?.includes('Lentes em Resina + Clareamento') || Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`),
      25000,
      'Módulo Orçamentos'
    );
    await client.eval(`
      const card = document.querySelector('[data-testid="card-modulo-orcamentos"]');
      if (card) { card.click(); return; }
      const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || ''));
      if (tab) {
        tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        tab.click();
      }
    `);
    await waitFor(
      () => client.eval(`return Boolean(document.body?.innerText?.includes('Lentes em Resina + Clareamento'));`),
      20000,
      'Card do orçamento de demonstração'
    );

    await client.eval(`
      const titleEl = Array.from(document.querySelectorAll('h3, h4, p, span, div')).find(
        el => el.children.length === 0 && /Plano Rascunho Demonstra|Lentes em Resina \+ Clareamento/i.test(el.textContent || '')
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
    await waitFor(
      () => client.eval(`return Boolean(document.querySelector('[role="dialog"] input[inputmode="decimal"]') || document.querySelector('[data-testid="etapa-orcamento-1"]'));`),
      20000,
      'Drawer de edição de orçamento aberto na Etapa 1 (Procedimentos)'
    );
    await sleep(400);

    // Helper para focar e ler um input pelo seletor
    const focusInput = async (selector) => {
      const ok = await client.eval(`
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        el.scrollIntoView({ block: 'center' });
        el.focus();
        return document.activeElement === el;
      `);
      await sleep(120);
      return ok;
    };
    const blurActive = async () => {
      await client.eval(`if (document.activeElement && document.activeElement.blur) document.activeElement.blur();`);
      await sleep(180);
    };
    const getInputInfo = async (selector) => {
      return client.eval(`
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        return {
          value: el.value,
          selStart: el.selectionStart,
          selEnd: el.selectionEnd,
          inputMode: el.inputMode,
          ariaInvalid: el.getAttribute('aria-invalid'),
        };
      `);
    };

    // Marca o primeiro CampoMoedaBRL VISÍVEL do primeiro procedimento (item do orçamento) na Etapa 1
    // (no Drawer V4.5.0 existem versões mobile sm:hidden e desktop hidden sm:flex, então filtramos offsetParent !== null)
    const itemInputReady = await client.eval(`
      const dlg = document.querySelector('[role="dialog"]');
      const inputs = Array.from((dlg || document).querySelectorAll('input[inputmode="decimal"]'))
        .filter((el) => el.offsetParent !== null && !el.disabled && !el.readOnly);
      if (inputs.length === 0) return false;
      inputs[0].setAttribute('data-e2e-item-val', '1');
      return true;
    `);
    assert(34, 'Renderização dos campos padronizados CampoMoedaBRL com inputMode="decimal" na Homologação', itemInputReady, `login=${loggedIn}`);

    // Salva o valor original do 1º item para restaurá-lo ao final dos testes de digitação no item
    const origItemInfo = await getInputInfo('[data-e2e-item-val="1"]');
    const origItemClean = (origItemInfo?.value || '5000').replace(/\./g, '').replace(/,00$/, '');
    // Teste #1 (Browser): Digitar 5000 -> blur -> "5.000,00"
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    await client.backspace();
    await client.typeText('5000');
    const mid5000 = await getInputInfo('[data-e2e-item-val="1"]');
    await blurActive();
    const after5000 = await getInputInfo('[data-e2e-item-val="1"]');
    assert(
      101,
      '[BROWSER REAL] Digitar "5000" tecla a tecla -> exibe "5.000,00" ao sair (inputMode="decimal")',
      mid5000?.value === '5000' && after5000?.value === '5.000,00' && after5000?.inputMode === 'decimal',
      `digitando="${mid5000?.value}", blur="${after5000?.value}", inputMode="${after5000?.inputMode}"`
    );

    // Teste #2 (Browser): Digitar 1500,50 (incluindo vírgula sem interrupção!) -> "1.500,50"
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    await client.typeText('1500,50');
    const midComma = await getInputInfo('[data-e2e-item-val="1"]');
    await blurActive();
    const after150050 = await getInputInfo('[data-e2e-item-val="1"]');
    assert(
      12,
      '[BROWSER REAL] Digitar "1500,50" com vírgula sem interrupção -> "1.500,50"',
      midComma?.value === '1500,50' && after150050?.value === '1.500,50',
      `digitando="${midComma?.value}", blur="${after150050?.value}"`
    );

    // Teste #3 (Browser): Digitar 0,50 -> "0,50"
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    await client.typeText('0,50');
    await blurActive();
    const after050 = await getInputInfo('[data-e2e-item-val="1"]');
    assert(
      103,
      '[BROWSER REAL] Digitar "0,50" tecla a tecla -> "0,50"',
      after050?.value === '0,50',
      `blur="${after050?.value}"`
    );

    // Teste #4 (Browser): Digitar 10000,99 -> "10.000,99"
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    await client.typeText('10000,99');
    await blurActive();
    const after1000099 = await getInputInfo('[data-e2e-item-val="1"]');
    assert(
      104,
      '[BROWSER REAL] Digitar "10000,99" tecla a tecla -> "10.000,99"',
      after1000099?.value === '10.000,99',
      `blur="${after1000099?.value}"`
    );

    // Teste #5 & #6 (Browser): Apagar completamente o campo (fica vazio durante edição, sem forçar 0,00!) e substituir via Ctrl+A
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    await client.backspace();
    const vazioDuranteEdicao = await getInputInfo('[data-e2e-item-val="1"]');
    await client.typeText('5000');
    await client.ctrlA();
    await client.typeText('3200');
    await blurActive();
    const substituido = await getInputInfo('[data-e2e-item-val="1"]');
    assert(
      5,
      '[BROWSER REAL] Apagar completamente (campo vazio aceito) + Ctrl+A e substituir por "3200" -> "3.200,00"',
      vazioDuranteEdicao?.value === '' && substituido?.value === '3.200,00',
      `vazio="${vazioDuranteEdicao?.value}", substituido="${substituido?.value}"`
    );

    // Teste #7 & #8 (Browser): Editar dígito no MEIO do valor + Backspace + Delete preservando cursor!
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    await client.typeText('5000'); // caret at 4
    await client.arrowLeft(2); // caret at 2 ("50|00")
    await client.typeText('2'); // becomes "502|00", caret MUST be 3 (NOT 5!)
    const midCaretAfterInsert = await getInputInfo('[data-e2e-item-val="1"]');
    await client.backspace(1); // deletes '2' -> "50|00", caret at 2
    await client.del(1); // deletes '0' -> "50|0", caret at 2
    const midCaretAfterDel = await getInputInfo('[data-e2e-item-val="1"]');
    // Restaura para 5000 para testar propostas em cima de R$ 5.000,00
    await client.ctrlA();
    await client.typeText('5000');
    await blurActive();
    assert(
      7,
      '[BROWSER REAL] Edição no meio do valor + Backspace + Delete preservando posição exata do cursor',
      midCaretAfterInsert?.value === '50200' &&
        midCaretAfterInsert?.selStart === 3 &&
        midCaretAfterDel?.value === '500' &&
        midCaretAfterDel?.selStart === 2,
      `aposInserir="${midCaretAfterInsert?.value}"@pos${midCaretAfterInsert?.selStart}, aposBs+Del="${midCaretAfterDel?.value}"@pos${midCaretAfterDel?.selStart}`
    );

    // Teste #9 (Browser): Colar "R$ 5.000,00" via evento de clipboard
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    await client.backspace();
    await client.eval(`
      const el = document.querySelector('[data-e2e-item-val="1"]');
      const dt = new DataTransfer();
      dt.setData('text/plain', 'R$ 5.000,00');
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
    `);
    await sleep(150);
    await blurActive();
    const aposColar = await getInputInfo('[data-e2e-item-val="1"]');
    assert(
      109,
      '[BROWSER REAL] Colar "R$ 5.000,00" -> "5.000,00"',
      aposColar?.value === '5.000,00',
      `aposColar="${aposColar?.value}"`
    );

    // Teste #10 (Browser): Teclado numérico (Numpad5, Numpad0, Numpad0, Numpad0)
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    for (const [k, c, vk] of [
      ['5', 'Numpad5', 101],
      ['0', 'Numpad0', 96],
      ['0', 'Numpad0', 96],
      ['0', 'Numpad0', 96],
    ]) {
      await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k, code: c, windowsVirtualKeyCode: vk });
      await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: c, windowsVirtualKeyCode: vk });
      await sleep(20);
    }
    await blurActive();
    const aposNumpad = await getInputInfo('[data-e2e-item-val="1"]');
    assert(
      10,
      '[BROWSER REAL] Teclado numérico (Numpad 5-0-0-0) -> "5.000,00"',
      aposNumpad?.value === '5.000,00',
      `aposNumpad="${aposNumpad?.value}"`
    );

    // Restaura o valor original do item para que o orçamento volte exatamente a R$ 5.000,00
    await focusInput('[data-e2e-item-val="1"]');
    await client.ctrlA();
    await client.typeText(origItemClean || '5000');
    await blurActive();
    await sleep(300);

    // === TESTES REAIS DE PERCENTUAIS, SINCRONIZAÇÃO, MODOS E BLOQUEIOS NO CONSTRUTOR DE PROPOSTAS ===
    // Drawer V4.5.0: avança para Etapa 2 (Condições de pagamento)
    await client.eval(`
      const etapa2 = document.querySelector('[data-testid="etapa-orcamento-2"]');
      if (etapa2) etapa2.click();
    `);
    await sleep(600);
    await client.eval(`
      if (!document.querySelector('[data-testid="forma-valor-0"]')) {
        const btnComb = Array.from(document.querySelectorAll('button')).find(b => /combinar formas|modo avan[cç]ado|composi[cç][aã]o completa/i.test(b.textContent || ''));
        if (btnComb) btnComb.click();
      }
    `);
    await waitFor(
      () => client.eval(`return Boolean(document.querySelector('[data-testid="forma-valor-0"]'));`),
      15000,
      'ConstrutorPagamentoUniversal com data-testid="forma-valor-0"'
    );
    const temConstrutor = await client.eval(`return Boolean(document.querySelector('[data-testid="forma-percentual-0"]'));`);
    if (!temConstrutor) {
      await client.eval(`
        const header = Array.from(document.querySelectorAll('div')).find(d => /op[çc][ãa]o 1/i.test(d.textContent || '') && d.className.includes('cursor-pointer'));
        if (header) header.click();
      `);
      await sleep(500);
    }

    // Testa TODOS os 8 atalhos rápidos clicando neles no navegador real!
    const shortcutsCheck = [];
    for (const perc of [10, 20, 30, 40, 50, 60, 70]) {
      await client.eval(`
        const b = document.querySelector('[data-testid="atalho-perc-0-${perc}"]');
        if (b) { b.scrollIntoView({ block: 'center' }); b.click(); }
      `);
      await sleep(180);
      const v0 = await getInputInfo('[data-testid="forma-valor-0"]');
      const p0 = await getInputInfo('[data-testid="forma-percentual-0"]');
      const espStr = ((5000 * perc) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      shortcutsCheck.push({ perc, gotVal: v0?.value, espStr, gotPerc: p0?.value, ok: v0?.value === espStr && p0?.value === String(perc) });
    }
    assert(
      113,
      '[BROWSER REAL] Cliques reais nos atalhos 10%, 20%, 30%, 40%, 50%, 60%, 70% sobre R$ 5.000,00',
      shortcutsCheck.every((s) => s.ok),
      shortcutsCheck.map((s) => `${s.perc}%:${s.gotVal}`).join(' | ')
    );

    // Teste #14/#15 (Browser): Digitar percentual personalizado fracionado "12,5" no CampoPercentualBR!
    await focusInput('[data-testid="forma-percentual-0"]');
    await client.ctrlA();
    await client.typeText('12,5');
    await blurActive();
    await sleep(200);
    const valDe125 = await getInputInfo('[data-testid="forma-valor-0"]');
    const percDe125 = await getInputInfo('[data-testid="forma-percentual-0"]');
    const valSaldoDe125 = await getInputInfo('[data-testid="forma-valor-1"]');
    assert(
      14,
      '[BROWSER REAL] Digitar percentual fracionado "12,5%" -> entrada R$ 625,00 e saldo R$ 4.375,00',
      valDe125?.value === '625,00' && percDe125?.value === '12,5' && (!valSaldoDe125 || valSaldoDe125.value === '4.375,00'),
      `perc="${percDe125?.value}", ent="${valDe125?.value}", saldo="${valSaldoDe125?.value}"`
    );

    // Captura Desktop #1: 12,5% sincronizado + 8 atalhos + toggle Manter % / Valor fixo!
    await client.eval(`
      const el = document.querySelector('[data-testid="forma-valor-0"]');
      if (el) el.scrollIntoView({ block: 'center' });
    `);
    await sleep(300);
    await client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v410_usab_01_percentual_12_5_desktop.png'));

    // Teste #17 (Browser): Alterar valor da entrada para "2000" -> recalcula % para "40" e saldo para "3.000,00"!
    await focusInput('[data-testid="forma-valor-0"]');
    await client.ctrlA();
    await client.typeText('2000');
    await blurActive();
    await sleep(200);
    const percApos2000 = await getInputInfo('[data-testid="forma-percentual-0"]');
    const saldoApos2000 = await getInputInfo('[data-testid="forma-valor-1"]');
    assert(
      17,
      '[BROWSER REAL] Alterar entrada para "2000" -> recalcula percentual para "40%" e saldo para "3.000,00"',
      percApos2000?.value === '40' && (!saldoApos2000 || saldoApos2000.value === '3.000,00'),
      `perc="${percApos2000?.value}%", saldo="${saldoApos2000?.value}"`
    );

    // Teste #18 (Browser): Modo "Manter %" + aplicar desconto de R$ 1.000,00 -> total R$ 4.000,00 -> entrada vira R$ 1.600,00 (40%)!
    await client.eval(`document.querySelector('[data-testid="forma-modo-percentual-0"]')?.click();`);
    await sleep(150);
    await focusInput('[data-testid="proposta-desconto-reais"]');
    await client.ctrlA();
    await client.typeText('1000');
    await blurActive();
    await sleep(250);
    const entModoPerc = await getInputInfo('[data-testid="forma-valor-0"]');
    const percModoPerc = await getInputInfo('[data-testid="forma-percentual-0"]');
    assert(
      118,
      '[BROWSER REAL] Modo "Manter %": desconto R$ 1.000 -> total R$ 4.000 mantém 40% (R$ 1.600,00)',
      entModoPerc?.value === '1.600,00' && percModoPerc?.value === '40',
      `ent="${entModoPerc?.value}", perc="${percModoPerc?.value}%"`
    );

    // Teste #19 (Browser): Modo "Valor fixo" + zerar desconto (total volta p/ R$ 5.000,00) -> entrada permanece R$ 1.600,00 e % atualiza p/ 32%!
    await client.eval(`document.querySelector('[data-testid="forma-modo-fixo-0"]')?.click();`);
    await sleep(150);
    await focusInput('[data-testid="proposta-desconto-reais"]');
    await client.ctrlA();
    await client.backspace();
    await blurActive();
    await sleep(250);
    const entModoFixo = await getInputInfo('[data-testid="forma-valor-0"]');
    const percModoFixo = await getInputInfo('[data-testid="forma-percentual-0"]');
    assert(
      119,
      '[BROWSER REAL] Modo "Valor fixo": zerar desconto -> total R$ 5.000 mantém R$ 1.600,00 e atualiza % para 32%',
      entModoFixo?.value === '1.600,00' && percModoFixo?.value === '32',
      `ent="${entModoFixo?.value}", perc="${percModoFixo?.value}%"`
    );

    // Captura Desktop #2: Sincronização com 40% (R$ 2.000 + R$ 3.000 em 4x)
    await client.eval(`document.querySelector('[data-testid="atalho-perc-0-40"]')?.click();`);
    await sleep(250);
    await client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v410_usab_02_sync_40_desktop.png'));

    // Teste #24 (Browser): Digitar "150" no campo percentual -> bloqueado (aria-invalid="true")!
    await focusInput('[data-testid="forma-percentual-0"]');
    await client.ctrlA();
    await client.typeText('150');
    await sleep(150);
    const percInvalido = await getInputInfo('[data-testid="forma-percentual-0"]');
    assert(
      124,
      '[BROWSER REAL] Bloqueio visual e funcional de percentual superior a 100% ("150")',
      percInvalido?.ariaInvalid === 'true',
      `value="${percInvalido?.value}", ariaInvalid="${percInvalido?.ariaInvalid}"`
    );
    // Restaura 40%
    await client.eval(`document.querySelector('[data-testid="atalho-perc-0-40"]')?.click();`);
    await sleep(150);

    // Teste #25 (Browser): Digitar "6000" no valor da entrada (superior a R$ 5.000,00) -> alerta vermelho + bloqueio!
    await focusInput('[data-testid="forma-valor-0"]');
    await client.ctrlA();
    await client.typeText('6000');
    await blurActive();
    await sleep(200);
    const valExcedente = await getInputInfo('[data-testid="forma-valor-0"]');
    const temBannerExcede = await client.eval(`return /excede o total contratado/i.test(document.body.innerText);`);
    assert(
      25,
      '[BROWSER REAL] Bloqueio visual e funcional de valor superior ao total ("6000" > "5.000,00")',
      valExcedente?.ariaInvalid === 'true' && temBannerExcede,
      `ariaInvalid="${valExcedente?.ariaInvalid}", bannerExcede=${temBannerExcede}`
    );

    // Teste #23 (Browser): Clicar atalho 100% -> entrada R$ 5.000,00, saldo 0,00, forma 2 removida!
    await client.eval(`document.querySelector('[data-testid="atalho-perc-0-100"]')?.click();`);
    await sleep(250);
    const val100Dom = await getInputInfo('[data-testid="forma-valor-0"]');
    const forma2Existe = await client.eval(`return Boolean(document.querySelector('[data-testid="forma-valor-1"]'));`);
    const completaMsg = await client.eval(`return /composi[çc][ãa]o financeira completa/i.test(document.body.innerText);`);
    assert(
      123,
      '[BROWSER REAL] Atalho 100% -> entrada R$ 5.000,00, zero parcelas zeradas e "Composição financeira completa"',
      val100Dom?.value === '5.000,00' && !forma2Existe && completaMsg,
      `val="${val100Dom?.value}", forma2Existe=${forma2Existe}, completa=${completaMsg}`
    );

    // Teste #29 (Browser): Restaurar 40% (R$ 2.000) + PIX Parcelado (R$ 3.000 em 4x), Salvar Orçamento, recarregar página e reabrir confirmando persistência!
    await client.eval(`
      const btnAddF = Array.from(document.querySelectorAll('button')).find(b => /adicionar forma/i.test(b.textContent || ''));
      if (btnAddF) btnAddF.click();
    `);
    await sleep(250);
    await client.eval(`document.querySelector('[data-testid="atalho-perc-0-40"]')?.click();`);
    await sleep(250);
    await client.eval(`
      let btnSalvar = document.querySelector('[data-testid="btn-salvar-orcamento"]');
      if (!btnSalvar) {
        const etapa3 = document.querySelector('[data-testid="etapa-orcamento-3"]');
        if (etapa3) etapa3.click();
      }
    `);
    await sleep(400);
    await client.eval(`
      const btnSalvar = document.querySelector('[data-testid="btn-salvar-orcamento"]')
        || Array.from(document.querySelectorAll('button')).find(b => /salvar altera[çc][õo]es|atualizar or[çc]amento|salvar or[çc]amento/i.test(b.textContent || ''));
      if (btnSalvar) { btnSalvar.scrollIntoView({ block: 'center' }); btnSalvar.click(); }
    `);
    await waitFor(
      () => client.eval(`return !document.querySelector('[data-testid="forma-valor-0"]') && !document.querySelector('[data-testid="btn-salvar-orcamento"]');`),
      15000,
      'Fechamento do modal após salvar orçamento'
    );
    await sleep(800);
    // Recarrega a página completamente e reabre o orçamento salvo (Redesign V4.4/V4.5: tab=orcamentos / card-modulo-orcamentos)
    await client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orcamentos` });
    await waitFor(
      () => client.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-orcamentos"]') || document.body?.innerText?.includes('Lentes em Resina + Clareamento') || Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`),
      25000,
      'Módulo Orçamentos após reload'
    );
    await client.eval(`
      const card = document.querySelector('[data-testid="card-modulo-orcamentos"]');
      if (card) { card.click(); return; }
      const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || ''));
      if (tab) {
        tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        tab.click();
      }
    `);
    await waitFor(
      () => client.eval(`return Boolean(document.body?.innerText?.includes('Lentes em Resina + Clareamento'));`),
      20000,
      'Card orçamento após reload'
    );
    await client.eval(`
      const titleEl = Array.from(document.querySelectorAll('h3, h4, p, span, div')).find(
        el => el.children.length === 0 && /Plano Rascunho Demonstra|Lentes em Resina \+ Clareamento/i.test(el.textContent || '')
      );
      let node = titleEl;
      for (let i = 0; i < 8 && node; i++) {
        const txt = node.innerText || '';
        const btn = Array.from(node.querySelectorAll('button')).find(b => /editar/i.test(b.textContent || '') || /editar/i.test(b.getAttribute('title') || ''));
        if (btn && !/\\bAprovado\\b/.test(txt)) { btn.click(); return true; }
        node = node.parentElement;
      }
      return false;
    `);
    await sleep(900);
    await client.eval(`
      const etapa2 = document.querySelector('[data-testid="etapa-orcamento-2"]');
      if (etapa2) etapa2.click();
    `);
    await sleep(600);
    await client.eval(`
      if (!document.querySelector('[data-testid="forma-valor-0"]')) {
        const btnComb = Array.from(document.querySelectorAll('button')).find(b => /combinar formas|modo avan[cç]ado|composi[cç][aã]o completa/i.test(b.textContent || ''));
        if (btnComb) btnComb.click();
      }
    `);
    await waitFor(
      () => client.eval(`return Boolean(document.querySelector('[data-testid="forma-valor-0"]'));`),
      20000,
      'Reabertura do orçamento salvo'
    );
    await sleep(300);
    const valReaberto0 = await getInputInfo('[data-testid="forma-valor-0"]');
    const percReaberto0 = await getInputInfo('[data-testid="forma-percentual-0"]');
    const valReaberto1 = await getInputInfo('[data-testid="forma-valor-1"]');
    assert(
      29,
      '[BROWSER REAL] Salvar, recarregar página e reabrir orçamento preservando 40% (R$ 2.000,00) + saldo R$ 3.000,00',
      valReaberto0?.value === '2.000,00' && percReaberto0?.value === '40' && valReaberto1?.value === '3.000,00',
      `reaberto: ent="${valReaberto0?.value}" (${percReaberto0?.value}%), saldo="${valReaberto1?.value}"`
    );

    // Teste #11 e #35 (Mobile 390x844): responsividade, zero overflow e inputMode="decimal"
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(500);
    await client.eval(`
      const el = document.querySelector('[data-testid="forma-valor-0"]');
      if (el) el.scrollIntoView({ block: 'center' });
    `);
    await sleep(300);
    const mobileStats = await client.eval(`
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const decimalInputs = document.querySelectorAll('input[inputmode="decimal"]').length;
      return { overflowPx, decimalInputs };
    `);
    await client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v410_usab_03_mobile_390.png'));
    assert(
      11,
      '[BROWSER REAL MOBILE 390x844] Teclado decimal (inputMode="decimal") e layout responsivo sem overflow',
      mobileStats.decimalInputs >= 2 && mobileStats.overflowPx <= 2,
      `decimalInputs=${mobileStats.decimalInputs}, overflowPx=${mobileStats.overflowPx}`
    );
  } finally {
    if (client) client.close();
    try {
      proc.kill();
    } catch (_) {}
  }
}

(async () => {
  try {
    await runPart1EngineTests();
    if (!SKIP_BROWSER) {
      await runPart2RealBrowserTests();
    }

    const total = results.length;
    const passed = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);

    console.log('\n============================================================');
    console.log(`RESUMO USABILIDADE MONETÁRIA & PERCENTUAIS: ${passed}/${total} APROVADOS`);
    if (failed.length > 0) {
      console.log('FALHAS:');
      for (const f of failed) {
        console.log(`  - #${f.id} ${f.nome}: ${f.detalhe}`);
      }
      process.exit(1);
    }
    console.log('============================================================\n');
    process.exit(0);
  } catch (err) {
    console.error('ERRO FATAL NA SUÍTE:', err);
    process.exit(1);
  }
})();
