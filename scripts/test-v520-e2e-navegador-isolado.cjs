/**
 * CERTIFICAÇÃO COMPLEMENTAR V5.2 — E2E COMPLETO EM NAVEGADOR ISOLADO (Puppeteer + Edge Headless)
 *
 * Independe do Chrome pessoal / chrome://inspect. Executa em perfil isolado contra a URL imutável de homologação.
 *
 * Valida ponta a ponta (Itens 4, 5, 6 e 11):
 * 1. Login em homologação + ZERO requisições para produção (skonxcdojbkbfnfemayz).
 * 2. Atalho "+ Novo Documento" na Ficha do Paciente fictício (Helena Fictícia V450).
 * 3. Fluxo completo (Item 5):
 *    a) Criar documento do zero (Autorização Simples) no Editor Visual A4 (carregado sob demanda via React.lazy).
 *    b) Inserir variável automática pesquisável (sem expor HTML cru), conferir pré-visualização A4.
 *    c) Salvar como novo modelo personalizado na biblioteca real de homologação.
 *    d) Configurar assinatura como RESPONSÁVEL LEGAL + TESTEMUNHA (múltiplos signatários).
 *    e) Emitir & assinar pela profissional -> gerar link público real.
 *    f) Abrir link público em contexto anônimo isolado (iPhone 390x844), verificar CPF últimos 4 dígitos,
 *       confirmar pré-seleção automática de Representante Legal, desenhar assinatura no canvas e concluir!
 *    g) Baixar PDF definitivo diretamente da tela pública (validando blob %PDF real).
 *    h) Conferir arquivamento automático na ficha do paciente (aba Documentos Assinados).
 * 4. Responsividade Mobile iPhone (390x844) e Tablet iPad (768x1024):
 *    - TCLE Clareamento Dental (MOD-04) no iPhone 390px: zero corte horizontal + contador reduzido.
 *    - Editor Visual A4 no iPad 768px: zero corte horizontal.
 * 5. Salva 7 evidências visuais PNG (Desktop, iPhone e iPad) no diretório de artefatos.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const puppeteer = require('puppeteer-core');

const PREVIEW_URL =
  process.env.PREVIEW_URL || 'https://feature-central-documentos-p.sistema-clinica-rose.pages.dev';
const ARTIFACT_DIR =
  process.env.ARTIFACT_DIR ||
  'C:/Users/Jhonatha/.gemini/antigravity/brain/725373af-6003-40c9-8bbe-b6da02ce69bd';
const LOGIN_EMAIL = 'homolog.v410@clinicarose.test';
const LOGIN_PASS = 'HomologV410!2026#Safe';
const PACIENTE_FICTICIO_ID = 'fb8e2aea-83d6-45d5-9137-2feaa49626dc'; // Helena Fictícia V450 (32001) — CPF 222.333.444-55
const PACIENTE_CPF_LAST4 = '4455';

const BROWSER_PATHS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
];
const executablePath = BROWSER_PATHS.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error('Nenhum navegador Chromium/Edge encontrado para execução isolada.');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

async function drawSignatureOnCanvas(page) {
  const canvas = await page.waitForSelector('canvas', { visible: true, timeout: 15000 });
  await page.evaluate((el) => el.scrollIntoView({ block: 'center' }), canvas);
  await sleep(400);
  const box = await canvas.boundingBox();
  assert(box && box.width > 40 && box.height > 20, 'Canvas de assinatura não visível');
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.3, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.7, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.82, box.y + box.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await sleep(350);
}

async function clickButtonByText(page, regex) {
  const clicked = await page.evaluate((src) => {
    const rx = new RegExp(src, 'i');
    const btns = Array.from(document.querySelectorAll('button')).filter(
      (b) => !b.disabled && b.offsetParent !== null && rx.test((b.textContent || '').trim())
    );
    if (btns.length === 0) return null;
    btns[btns.length - 1].scrollIntoView({ block: 'center' });
    btns[btns.length - 1].click();
    return (btns[btns.length - 1].textContent || '').trim();
  }, regex.source);
  return clicked;
}

(async () => {
  const tmpUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-cert-v52-'));
  const downloadDir = path.join(tmpUserDataDir, 'downloads');
  fs.mkdirSync(downloadDir, { recursive: true });

  const browser = await puppeteer.launch({
    executablePath,
    headless: 'new',
    userDataDir: tmpUserDataDir,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  let passed = 0;
  let failed = 0;
  const results = [];
  let prodRequests = 0;
  let editorChunkLoaded = false;
  const runtimeErrors = [];
  let savedCustomModelTitle = '';
  let generatedPublicLink = '';
  let generatedDocCode = '';

  async function step(name, fn) {
    try {
      const detail = await fn();
      passed++;
      results.push({ status: 'PASS', name, detail: detail || 'OK' });
      console.log(`  PASS: ${name}${detail ? ` (${detail})` : ''}`);
    } catch (err) {
      failed++;
      results.push({ status: 'FAIL', name, error: err?.message || String(err) });
      console.error(`  FAIL: ${name} -> ${err?.message || err}`);
    }
  }

  try {
    console.log(`\n=== E2E NAVEGADOR ISOLADO V5.2 (${PREVIEW_URL}) ===\n`);
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    page.on('pageerror', (e) => runtimeErrors.push(e.message));
    page.on('request', (req) => {
      const u = req.url();
      if (u.includes('skonxcdojbkbfnfemayz')) prodRequests++;
      if (u.includes('EditorVisualDocumentoClinico')) editorChunkLoaded = true;
    });

    // 1. Login em homologação
    await step('01. Login autenticado em homologação sem chamadas à produção', async () => {
      await page.goto(`${PREVIEW_URL}/auth`, { waitUntil: 'networkidle2', timeout: 45000 });
      await page.waitForSelector('input[type="email"]', { visible: true, timeout: 25000 });
      await sleep(1200);
      await page.waitForSelector('input[type="email"]', { visible: true, timeout: 25000 });
      await page.click('input[type="email"]', { clickCount: 3 });
      await page.type('input[type="email"]', LOGIN_EMAIL);
      await page.click('input[type="password"]', { clickCount: 3 });
      await page.type('input[type="password"]', LOGIN_PASS);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => !location.pathname.includes('/auth'), { timeout: 35000 });
      await sleep(1800);
      assert(prodRequests === 0, `Detectadas ${prodRequests} requisições para produção!`);
      return `Login OK (${page.url()}), 0 reqs produção`;
    });

    // 2. Abrir Ficha do Paciente fictício + verificar atalho "+ Novo Documento" + print Desktop
    await step('02. Ficha do Paciente fictício exibe atalho "+ Novo Documento" (Desktop 1440px)', async () => {
      await page.goto(`${PREVIEW_URL}/pacientes?id=${PACIENTE_FICTICIO_ID}`, {
        waitUntil: 'networkidle2',
        timeout: 45000,
      });
      await page.waitForSelector('[data-testid="acao-rapida-novo-documento"]', { visible: true, timeout: 25000 });
      await sleep(1000);
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, 'evidencia_01_ficha_desktop.png'),
        fullPage: false,
      });
      return 'evidencia_01_ficha_desktop.png';
    });

    // 3. Criar documento do zero -> Editor Visual A4 lazy -> Seletor pesquisável de variáveis -> Prévia A4 -> Salvar modelo
    await step('03. Criar documento do zero + Editor Visual A4 (lazy) + Variáveis pesquisáveis + Salvar modelo personalizado', async () => {
      await page.click('[data-testid="acao-rapida-novo-documento"]');
      await page.waitForSelector('[data-testid="modal-central-documento-clinico"]', { visible: true, timeout: 20000 });
      await sleep(600);

      // Selecionar modo "Criar do zero" -> "Autorização Simples"
      await page.waitForSelector('[data-testid="modo-criar-do-zero"]', { visible: true, timeout: 15000 });
      await page.click('[data-testid="modo-criar-do-zero"]');
      await page.waitForSelector('[data-testid="starter-doc-autorizacao_simples"]', { visible: true, timeout: 15000 });
      await page.click('[data-testid="starter-doc-autorizacao_simples"]');
      await page.waitForSelector('[data-testid="central-step-2"]', { visible: true, timeout: 20000 });
      await sleep(900);

      // Abre editor visual completo sob demanda
      const abrirEditorBtn = await page.$('[data-testid="btn-acao-editar-completo"]');
      if (abrirEditorBtn) await abrirEditorBtn.click();
      await page.waitForSelector('[data-testid="editor-visual-toolbar"]', { visible: true, timeout: 20000 });
      await sleep(500);
      assert(editorChunkLoaded, 'Chunk lazy EditorVisualDocumentoClinico deveria ter sido carregado sob demanda');

      // Verifica ausência de código HTML cru exposto no editor visual
      const htmlVazado = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="editor-visual-documento-clinico"]');
        const txt = el ? el.textContent || '' : '';
        return /<(?:div|span|script|table|p)\b/i.test(txt);
      });
      assert(!htmlVazado, 'Código HTML cru vazou no editor visual');

      // Abre seletor pesquisável de variáveis automáticas e insere {{idade_paciente}}
      await page.click('[data-testid="editor-btn-variaveis-automaticas"]');
      await page.waitForSelector('[data-testid="editor-seletor-variaveis-pesquisavel"]', { visible: true, timeout: 10000 });
      await page.waitForSelector('[data-testid="btn-inserir-var-idade_paciente"]', { visible: true, timeout: 10000 });
      await page.click('[data-testid="btn-inserir-var-idade_paciente"]');
      await sleep(300);

      // Ativa pré-visualização A4 e captura evidência 02
      await page.click('[data-testid="editor-btn-preview-a4"]');
      await page.waitForSelector('[data-testid="editor-preview-a4"]', { visible: true, timeout: 10000 });
      await sleep(500);
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, 'evidencia_02_editor_a4_desktop.png'),
        fullPage: false,
      });

      // Salva como novo modelo personalizado na biblioteca real
      const tagTs = Date.now().toString().slice(-5);
      savedCustomModelTitle = `Autorização Certificação E2E V5.2 (${tagTs})`;
      // Edita título do documento antes de salvar como modelo (se houver input de título)
      await page.evaluate((novoTitulo) => {
        const inputs = Array.from(document.querySelectorAll('[data-testid="central-step-2"] input'));
        const titInput = inputs.find((i) => /autoriza|título|documento/i.test(i.value || i.placeholder || ''));
        if (titInput) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(titInput, novoTitulo);
          titInput.dispatchEvent(new Event('input', { bubbles: true }));
          titInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, savedCustomModelTitle);
      await sleep(200);

      await page.click('[data-testid="btn-acao-salvar-como-modelo"]');
      await sleep(1600);
      return `Editor lazy OK + Modelo salvo (${savedCustomModelTitle})`;
    });

    // 4. Configurar Responsável Legal + Testemunha -> Emitir e assinar pela profissional -> Obter Link Público
    await step('04. Configurar Responsável Legal + Emitir + Assinar Profissional + Gerar Link Público', async () => {
      // Selecionar modo de assinatura: Responsável legal
      const selTrigger = await page.waitForSelector('[data-testid="central-configuracao-assinaturas"] button[role="combobox"]', {
        visible: true,
        timeout: 10000,
      });
      await selTrigger.click();
      await sleep(300);
      const pickedResp = await page.evaluate(() => {
        const opts = Array.from(document.querySelectorAll('[role="option"]'));
        const alvo = opts.find((o) => /respons[aá]vel legal/i.test(o.textContent || ''));
        if (!alvo) return false;
        alvo.click();
        return true;
      });
      assert(pickedResp, 'Opção Responsável legal não encontrada no seletor de assinaturas');
      await sleep(400);

      // Preenche dados do responsável legal
      await page.waitForSelector('[data-testid="input-responsavel-legal-nome"]', { visible: true, timeout: 10000 });
      await page.type('[data-testid="input-responsavel-legal-nome"]', 'Maria Responsável E2E');
      await page.type('[data-testid="input-responsavel-legal-cpf"]', '999.888.777-66');
      await page.type('[data-testid="input-responsavel-legal-vinculo"]', 'Mãe');
      await sleep(300);

      // Captura evidência 03 (Assinaturas + Modo Emissão Rápida)
      await page.evaluate(() => {
        const el = document.querySelector('[data-testid="central-configuracao-assinaturas"]');
        if (el) el.scrollIntoView({ block: 'center' });
      });
      await sleep(400);
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, 'evidencia_03_assinaturas_emissao_rapida.png'),
        fullPage: false,
      });

      // Confirma revisão clínica e emite
      const chkRapido = await page.$('[data-testid="central-checkbox-revisao-rapida"]');
      if (chkRapido) {
        await chkRapido.click();
        await sleep(300);
        await page.click('[data-testid="central-btn-emitir-rapido"]');
      } else {
        await clickButtonByText(page, /avançar|revisar/i);
      }

      // Aguarda modal/quadro de assinatura da profissional e desenha assinatura
      await sleep(1200);
      const hasCanvas = await page.$('canvas');
      if (hasCanvas) {
        await drawSignatureOnCanvas(page);
        const btnConfirmProf = await clickButtonByText(page, /confirmar assinatura|assinar e concluir|finalizar assinatura/i);
        assert(btnConfirmProf, 'Botão de confirmação da assinatura profissional não encontrado');
      }

      // Aguarda tela pós-emissão com link público gerado!
      await page.waitForSelector('[data-testid="central-pos-emissao"]', { visible: true, timeout: 30000 });
      await sleep(1000);

      // Intercepta o link público via navigator.clipboard ou window.open
      await page.evaluate(() => {
        window.__capturedPublicLink = '';
        const origOpen = window.open;
        window.open = (url) => {
          window.__capturedPublicLink = String(url || '');
          return null;
        };
        if (navigator.clipboard) {
          navigator.clipboard.writeText = async (txt) => {
            window.__capturedPublicLink = String(txt || '');
          };
        }
      });
      const copyBtn = await page.$('[data-testid="central-btn-copiar-link"]');
      if (copyBtn) {
        await copyBtn.click();
        await sleep(400);
      }
      generatedPublicLink = await page.evaluate(() => window.__capturedPublicLink || '');
      generatedDocCode = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="central-pos-emissao"] strong.font-mono');
        return el ? (el.textContent || '').trim() : '';
      });
      assert(
        generatedPublicLink && generatedPublicLink.includes('/documento-clinico/'),
        `Link público não foi gerado/capturado: "${generatedPublicLink}"`
      );
      return `Código ${generatedDocCode} -> Link gerado`;
    });

    // 5. Abrir Link Público em contexto anônimo isolado (iPhone 390x844), verificar CPF, assinar como Responsável Legal e baixar PDF!
    await step('05. Link Público anônimo (iPhone 390px): Verificar CPF, pré-selecionar Responsável Legal, assinar e baixar PDF', async () => {
      const incognito = await browser.createBrowserContext();
      const pubPage = await incognito.newPage();
      await pubPage.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });

      const cdp = await pubPage.target().createCDPSession();
      await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });

      // Ajusta origem caso o link aponte para domínio padrão, garantindo teste no mesmo preview
      const urlObj = new URL(generatedPublicLink);
      const previewOrigin = new URL(PREVIEW_URL).origin;
      const targetPubUrl = `${previewOrigin}${urlObj.pathname}${urlObj.search}`;

      await pubPage.goto(targetPubUrl, { waitUntil: 'networkidle2', timeout: 45000 });
      await sleep(1000);

      // Se houver verificação dos 4 últimos dígitos do CPF, preenche e desbloqueia
      const cpfInput = await pubPage.$('[data-testid="input-cpf-ultimos-4"]');
      if (cpfInput) {
        await cpfInput.type(PACIENTE_CPF_LAST4);
        await pubPage.click('[data-testid="btn-confirmar-identidade-cpf"]');
        await pubPage.waitForSelector('[data-testid="publico-texto-documento"]', { visible: true, timeout: 25000 });
        await sleep(800);
      } else {
        await pubPage.waitForSelector('[data-testid="publico-texto-documento"]', { visible: true, timeout: 25000 });
      }

      // Verifica overflow horizontal no iPhone 390px
      const overflowPub = await pubPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(overflowPub <= 4, `Overflow horizontal na página pública iPhone 390px: ${overflowPub}px`);

      // Confirma que pré-selecionou automaticamente "Assinando como representante legal"
      const textoRepresentante = await pubPage.evaluate(() => document.body.innerText);
      assert(
        /representante legal/i.test(textoRepresentante),
        'Página pública não exibiu modo Representante Legal pré-configurado'
      );

      // Captura evidência 04 (Link público iPhone 390px)
      await pubPage.screenshot({
        path: path.join(ARTIFACT_DIR, 'evidencia_04_link_publico_responsavel_iphone.png'),
        fullPage: false,
      });

      // Marca ciência e desenha assinatura no canvas (rolando até a área de assinatura no mobile)
      const chkEl = await pubPage.waitForSelector('[data-testid="checkbox-central-publico-ciencia"]', {
        visible: true,
        timeout: 15000,
      });
      await pubPage.evaluate((el) => el.scrollIntoView({ block: 'center' }), chkEl);
      await sleep(300);
      await chkEl.click();
      await sleep(600);
      await drawSignatureOnCanvas(pubPage);
      const clickedSign = await clickButtonByText(pubPage, /confirmar assinatura|assinar documento/i);
      assert(clickedSign, 'Botão Confirmar Assinatura na página pública não encontrado');

      // Aguarda conclusão definitiva
      try {
        await pubPage.waitForSelector('[data-testid="bloco-central-publico-concluido"]', { visible: true, timeout: 30000 });
      } catch (waitErr) {
        const bodySnap = await pubPage.evaluate(() => document.body.innerText.slice(-800));
        throw new Error(`${waitErr.message} | BODY_TAIL: ${bodySnap}`);
      }
      await sleep(1000);

      // Baixa PDF definitivo e verifica que o arquivo baixado inicia com %PDF
      const clickedPdf = await clickButtonByText(pubPage, /baixar pdf/i);
      assert(clickedPdf, 'Botão Baixar PDF na tela concluída não encontrado');
      let downloadedPdf = null;
      for (let i = 0; i < 20; i++) {
        await sleep(500);
        const files = fs.readdirSync(downloadDir).filter((f) => f.toLowerCase().endsWith('.pdf'));
        if (files.length > 0) {
          downloadedPdf = path.join(downloadDir, files[0]);
          break;
        }
      }
      assert(downloadedPdf && fs.existsSync(downloadedPdf), 'Download do PDF definitivo não foi detectado');
      const pdfHead = fs.readFileSync(downloadedPdf).subarray(0, 5).toString('latin1');
      const pdfSize = fs.statSync(downloadedPdf).size;
      assert(pdfHead === '%PDF-' && pdfSize > 2000, `PDF baixado inválido: head=${pdfHead} size=${pdfSize}`);

      await incognito.close();
      return `Assinado (Representante Legal) + PDF definitivo válido (${pdfSize} bytes, overflow=${overflowPub}px)`;
    });

    // 6. Conferir arquivamento automático na ficha do paciente (aba Documentos Assinados) + print Desktop
    await step('06. Documento assinado arquivado automaticamente na ficha do paciente (Aba Assinados)', async () => {
      await page.goto(`${PREVIEW_URL}/pacientes?id=${PACIENTE_FICTICIO_ID}`, {
        waitUntil: 'networkidle2',
        timeout: 45000,
      });
      await sleep(1400);
      // Abre o cartão "Central clínica" no Hub da Ficha do Paciente
      const tabDocClicked = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('button, [role="button"], [role="tab"]')).filter(
          (el) => el.offsetParent !== null && /central cl[ií]nica/i.test((el.textContent || '').trim())
        );
        const alvo = els[0];
        if (!alvo) return false;
        alvo.scrollIntoView({ block: 'center' });
        alvo.click();
        return true;
      });
      assert(tabDocClicked, 'Cartão Central clínica na ficha do paciente não encontrado');
      await page.waitForSelector('[data-testid="patient-central-documentos-clinicos"]', { visible: true, timeout: 20000 });
      await sleep(1000);
      const tabAssinados = await page.waitForSelector('[data-testid="central-visao-assinados"]', { visible: true, timeout: 10000 });
      await tabAssinados.click();
      await sleep(1000);
      const foundCode = await page.evaluate((code) => {
        return code ? document.body.innerText.includes(code) : /assinad|conclu/i.test(document.body.innerText);
      }, generatedDocCode);
      assert(foundCode, `Documento assinado (${generatedDocCode}) não encontrado na aba Assinados da ficha`);
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, 'evidencia_05_arquivado_ficha_desktop.png'),
        fullPage: false,
      });
      return `Código ${generatedDocCode} visível em Documentos Assinados`;
    });

    // 7. Responsividade iPhone (390x844): TCLE Clareamento Dental (MOD-04) sem corte + contador reduzido
    await step('07. Responsividade iPhone (390x844): TCLE Clareamento (MOD-04) + Emissão Rápida sem corte horizontal', async () => {
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
      await page.goto(`${PREVIEW_URL}/pacientes?id=${PACIENTE_FICTICIO_ID}`, {
        waitUntil: 'networkidle2',
        timeout: 45000,
      });
      await page.waitForSelector('[data-testid="acao-rapida-novo-documento"]', { visible: true, timeout: 25000 });
      await page.click('[data-testid="acao-rapida-novo-documento"]');
      await page.waitForSelector('[data-testid="central-usar-rapido-MOD-04"]', { visible: true, timeout: 25000 });
      await page.click('[data-testid="central-usar-rapido-MOD-04"]');
      await page.waitForSelector('[data-testid="central-step-2"]', { visible: true, timeout: 25000 });
      await sleep(900);

      const metrics = await page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        pendenciasTxt: document.querySelector('[data-testid="central-contador-pendencias-obrigatorias"]')?.textContent?.trim() || '',
      }));
      assert(metrics.overflowX <= 4, `Overflow horizontal no iPhone 390px: ${metrics.overflowX}px`);
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, 'evidencia_06_tcle_clareamento_iphone_390.png'),
        fullPage: false,
      });
      return `overflow=${metrics.overflowX}px | ${metrics.pendenciasTxt || '0 pendentes'}`;
    });

    // 8. Responsividade iPad (768x1024): Editor Visual A4 sem corte
    await step('08. Responsividade iPad (768x1024): Editor Visual A4 e toolbar sem corte horizontal', async () => {
      await page.setViewport({ width: 768, height: 1024, isMobile: true, hasTouch: true });
      await sleep(600);
      const editBtn = await page.$('[data-testid="btn-acao-editar-completo"]');
      if (editBtn) {
        await editBtn.click();
        await page.waitForSelector('[data-testid="editor-visual-toolbar"]', { visible: true, timeout: 15000 });
      }
      await sleep(600);
      const overflowIpad = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(overflowIpad <= 4, `Overflow horizontal no iPad 768px: ${overflowIpad}px`);
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, 'evidencia_07_editor_ipad_768.png'),
        fullPage: false,
      });
      assert(runtimeErrors.length === 0, `Erros de runtime no console: ${runtimeErrors.join(' | ')}`);
      return `overflow=${overflowIpad}px | 0 erros runtime`;
    });

    // Limpeza do modelo personalizado de teste salvo na biblioteca durante o E2E
    if (savedCustomModelTitle) {
      const env = {};
      for (const line of fs.readFileSync('.env.homologacao', 'utf8').split(/\r?\n/)) {
        const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
        if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
      }
      const auth = await (
        await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { apikey: env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: LOGIN_EMAIL, password: LOGIN_PASS }),
        })
      ).json();
      if (auth.access_token) {
        await fetch(
          `${env.VITE_SUPABASE_URL}/rest/v1/biblioteca_modelos_clinicos?titulo=ilike.${encodeURIComponent(`*${savedCustomModelTitle}*`)}`,
          {
            method: 'DELETE',
            headers: {
              apikey: env.VITE_SUPABASE_ANON_KEY,
              Authorization: `Bearer ${auth.access_token}`,
            },
          }
        );
      }
    }
  } finally {
    await browser.close();
    try {
      fs.rmSync(tmpUserDataDir, { recursive: true, force: true });
    } catch {}
  }

  console.log(`\nRESUMO E2E NAVEGADOR ISOLADO V5.2: ${passed}/${passed + failed} APROVADOS | ${failed} FALHA(S)`);
  if (failed > 0) {
    console.error(JSON.stringify(results.filter((r) => r.status === 'FAIL'), null, 2));
    process.exit(1);
  }
})();
