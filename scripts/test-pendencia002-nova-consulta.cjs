/**
 * SUÍTE #30 — PENDÊNCIA 002: CORREÇÃO NOVA CONSULTA / INVALID TIME VALUE (HOMOLOGAÇÃO)
 *
 * Valida:
 *  - Parte 1 (10 testes unitários + estáticos): parseDataCivilMaceio, hojeDataCivilMaceio,
 *    normalizarHoraHHmm, calcularHoraFim/Duracao, resolverContextoDataHoraConsulta (sem mascarar
 *    datas inválidas), rejeição de SyntheticEvent/Invalid Date e auditoria estática de Agenda/ConsultaModal.
 *  - Parte 2 (6 testes E2E reais em navegador isolado quando PREVIEW_URL definido):
 *    abertura pelo botão Nova Consulta (Desktop + iPhone 390px), clique em slot da agenda,
 *    Ficha do Paciente, Atendimento do Dia, e ciclo real Criar -> Reabrir -> Editar/Reagendar -> Cancelar + cleanup.
 */

const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { execSync } = require('child_process');

const PREVIEW_URL = (process.env.PREVIEW_URL || '').replace(/\/+$/, '');
const PROD_REF = 'skonxcdojbkbfnfemayz';
const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';
const LOGIN = process.env.HOMOLOG_EMAIL || 'homolog.v410@clinicarose.test';
const PASS = process.env.HOMOLOG_PASSWORD || 'HomologV410!2026#Safe';

let passed = 0;
let failed = 0;

function check(id, label, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  [PASS] #${String(id).padStart(2, '0')} ${label}${detail ? ` (${detail})` : ''}`);
  } else {
    failed++;
    console.error(`  [FAIL] #${String(id).padStart(2, '0')} ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function loadTsModule(tsPath, deps = {}) {
  const src = fs.readFileSync(tsPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', transpiled);
  fn(
    (reqPath) => {
      if (deps[reqPath]) return deps[reqPath];
      return require(reqPath);
    },
    mod,
    mod.exports
  );
  return mod.exports;
}

const dateMaceio = loadTsModule(path.resolve('src/utils/dateMaceio.ts'));
const horario = loadTsModule(path.resolve('src/utils/horarioConsulta.ts'), {
  './dateMaceio': dateMaceio,
});

function getHomologServiceKey() {
  if (process.env.HOMOLOG_SERVICE_KEY) return process.env.HOMOLOG_SERVICE_KEY;
  try {
    const out = execSync(`npx --yes supabase projects api-keys --project-ref ${HOMOLOG_REF} -o json`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const idx = out.indexOf('[');
    if (idx >= 0) {
      const arr = JSON.parse(out.slice(idx));
      return arr.find((k) => k.name === 'service_role')?.api_key || '';
    }
  } catch {}
  return '';
}

async function runUnitTests() {
  console.log('\n--- PARTE 1: TESTES UNITÁRIOS DE DATA/HORA E AUDITORIA ESTÁTICA ---');

  // 1. Rejeita SyntheticEvent, Invalid Date, null, "", datas inexistentes sem mascarar
  const fakeEvent = { type: 'click', nativeEvent: {}, target: {} };
  check(
    1,
    'parseDataCivilMaceio rejeita SyntheticEvent, Invalid Date, vazio e 2026-02-31 retornando null',
    horario.parseDataCivilMaceio(fakeEvent) === null &&
      horario.parseDataCivilMaceio(new Date('invalid')) === null &&
      horario.parseDataCivilMaceio(null) === null &&
      horario.parseDataCivilMaceio('') === null &&
      horario.parseDataCivilMaceio('2026-02-31') === null &&
      horario.parseDataCivilMaceio('texto-invalido') === null
  );

  // 2. Preserva dia civil em America/Maceio (sem recuo UTC-3 para dia anterior)
  const dIso = horario.parseDataCivilMaceio('2026-12-20');
  const dBr = horario.parseDataCivilMaceio('20/12/2026');
  const dUtcLate = horario.parseDataCivilMaceio('2026-12-21T02:30:00Z'); // 23:30 em Maceió (ainda dia 20!)
  check(
    2,
    'parseDataCivilMaceio preserva dia civil em America/Maceio (YYYY-MM-DD, DD/MM/YYYY e 23:30 BRT)',
    dIso?.getFullYear() === 2026 &&
      dIso?.getMonth() === 11 &&
      dIso?.getDate() === 20 &&
      dBr?.getDate() === 20 &&
      dUtcLate?.getDate() === 20
  );

  // 3. hojeDataCivilMaceio respeita fuso America/Maceio após 21h
  const hoje2330Brt = horario.hojeDataCivilMaceio(new Date('2026-12-21T02:30:00Z'));
  check(
    3,
    'hojeDataCivilMaceio às 23:30 BRT (02:30 UTC dia seguinte) mantém 20/12/2026',
    hoje2330Brt.getFullYear() === 2026 && hoje2330Brt.getMonth() === 11 && hoje2330Brt.getDate() === 20
  );

  // 4. Validação estrita de horários HH:mm
  check(
    4,
    'normalizarHoraHHmm aceita horários válidos e rejeita 25:00, 12:99, vazio e texto',
    horario.normalizarHoraHHmm('9:00') === '09:00' &&
      horario.normalizarHoraHHmm('14:30:00') === '14:30' &&
      horario.normalizarHoraHHmm('23:59') === '23:59' &&
      horario.normalizarHoraHHmm('25:00') === null &&
      horario.normalizarHoraHHmm('12:99') === null &&
      horario.normalizarHoraHHmm('') === null &&
      horario.normalizarHoraHHmm('abc') === null
  );

  // 5. Cálculo determinístico de horário final e duração (zero NaN)
  check(
    5,
    'Cálculo de horaFim, duração e intervalo amigável sem NaN em entradas vazias',
    horario.calcularHoraFim('09:00', 60) === '10:00' &&
      horario.calcularHoraFim('14:30', 45) === '15:15' &&
      horario.calcularHoraFim('15:00', 90) === '16:30' &&
      horario.calcularHoraFim('23:30', 60) === '00:30' &&
      horario.calcularHoraFim('', 60) === '' &&
      horario.calcularDuracaoMinutos('09:00', '10:30') === 90 &&
      horario.formatarIntervaloHorario('', 60) === 'Defina um horário válido'
  );

  // 6. Contexto Nova Consulta com data da agenda selecionada
  const ctxNova = horario.resolverContextoDataHoraConsulta({
    selectedDate: new Date(2026, 11, 22, 9, 0, 0),
    selectedTime: undefined,
  });
  check(
    6,
    'Contexto botão Nova Consulta preenche data da agenda + 09:00 às 10:00 (0 avisos)',
    ctxNova.data?.getDate() === 22 &&
      ctxNova.hora === '09:00' &&
      ctxNova.horaFim === '10:00' &&
      ctxNova.duracao === 60 &&
      ctxNova.avisoDataInvalida === null &&
      ctxNova.avisoHoraInvalida === null
  );

  // 7. Contexto clique em slot da agenda (data + hora explícita)
  const ctxSlot = horario.resolverContextoDataHoraConsulta({
    selectedDate: new Date(2026, 11, 23, 14, 30, 0),
    selectedTime: '14:30',
  });
  check(
    7,
    'Contexto clique em slot preenche data e horário exato (14:30 às 15:30)',
    ctxSlot.data?.getDate() === 23 &&
      ctxSlot.hora === '14:30' &&
      ctxSlot.horaFim === '15:30' &&
      ctxSlot.avisoDataInvalida === null
  );

  // 8. Contexto data/hora corrompida NÃO mascara com valor arbitrário e não lança exceção
  const ctxCorrompido = horario.resolverContextoDataHoraConsulta({
    editingConsulta: { id: 'c1', data: '2026-02-31', hora: '99:99', duracao: 45 },
  });
  check(
    8,
    'Data/hora inválida em edição NÃO mascara silenciosamente e gera aviso explícito sem crash',
    ctxCorrompido.data === undefined &&
      ctxCorrompido.hora === '' &&
      ctxCorrompido.horaFim === '' &&
      Boolean(ctxCorrompido.avisoDataInvalida) &&
      Boolean(ctxCorrompido.avisoHoraInvalida)
  );

  // 9. Contexto Ficha do Paciente (sem selectedDate -> hoje em America/Maceio)
  const ctxFicha = horario.resolverContextoDataHoraConsulta({
    referenciaHoje: new Date('2026-12-21T02:15:00Z'), // 23:15 BRT em 20/12
  });
  check(
    9,
    'Contexto Ficha do Paciente sem selectedDate usa hoje em America/Maceio (20/12/2026)',
    ctxFicha.data?.getDate() === 20 && ctxFicha.hora === '09:00' && ctxFicha.horaFim === '10:00'
  );

  // 10. Auditoria estática de Agenda.tsx, ConsultaModal.tsx e arquivos protegidos
  const agendaSrc = fs.readFileSync('src/pages/Agenda.tsx', 'utf8');
  const modalSrc = fs.readFileSync('src/components/agenda/ConsultaModal.tsx', 'utf8');
  const semOnClickDireto = !/onClick=\{handleNewAppointment\}/.test(agendaSrc);
  const semTypoEditing = !/editingAppointment/.test(modalSrc);
  const formatProtegido = modalSrc.includes('isDataValida(field.value)');
  const protectedDiff = execSync(
    'git diff main -- src/utils/tcleLentesResina.ts src/utils/termoUsoImagem.ts src/pages/AssinarContrato.tsx',
    { encoding: 'utf8' }
  ).trim();
  check(
    10,
    'Auditoria estática: onClick seguro em Agenda, sem typo editingAppointment, format protegido e PROTECTED_DIFF=0',
    semOnClickDireto && semTypoEditing && formatProtegido && protectedDiff.length === 0
  );
}

async function runE2ETests() {
  if (!PREVIEW_URL) {
    console.log('\n--- PARTE 2: E2E ONLINE PULADA (PREVIEW_URL não definido) ---');
    return;
  }

  console.log(`\n--- PARTE 2: E2E REAL EM NAVEGADOR ISOLADO (${PREVIEW_URL}) ---`);
  const puppeteer = require('puppeteer-core');
  const exe = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].find((p) => fs.existsSync(p));
  if (!exe) throw new Error('Navegador Chromium/Edge não encontrado.');

  const browser = await puppeteer.launch({
    executablePath: exe,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let prodLeaks = 0;
  const runtimeErrors = [];
  const procTag = `Teste E2E Pendencia 002 (${Date.now().toString().slice(-5)})`;
  let createdConsultaId = null;

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    page.on('pageerror', (e) => runtimeErrors.push(e.message));
    page.on('request', (req) => {
      if (req.url().includes(PROD_REF)) prodLeaks++;
    });

    // Login
    await page.goto(`${PREVIEW_URL}/auth`, { waitUntil: 'networkidle2', timeout: 45000 });
    await page.waitForSelector('input[type="email"]', { timeout: 25000 });
    await page.type('input[type="email"]', LOGIN);
    await page.type('input[type="password"]', PASS);
    await page.click('button[type="submit"]');
    await page.waitForFunction(() => !location.pathname.includes('/auth'), { timeout: 30000 });
    await sleep(1500);

    // 11. Desktop /agenda -> botão Nova Consulta -> abre sem erro + calcula horário final por duração
    await page.goto(`${PREVIEW_URL}/agenda`, { waitUntil: 'networkidle2', timeout: 45000 });
    await sleep(1800);
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button')).filter(
        (b) => /Nova Consulta/i.test(b.textContent || '') && b.offsetParent !== null
      );
      if (btns[0]) btns[0].click();
    });
    await page.waitForSelector('[data-testid="modal-nova-consulta"]', { timeout: 15000 });
    await sleep(500);

    // Clica em 1h30 (90m) e verifica cálculo automático do horário final
    await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="modal-nova-consulta"]');
      const b90 = Array.from(modal.querySelectorAll('button')).find((b) => b.textContent?.trim() === '1h30');
      if (b90) b90.click();
    });
    await sleep(300);

    const estadoNova = await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="modal-nova-consulta"]');
      const dataLabel = modal?.querySelector('[data-testid="consulta-data-label"]')?.textContent?.trim() || '';
      const timeInputs = Array.from(modal?.querySelectorAll('input[type="time"]') || []).map((i) => i.value);
      const hasCrash = /Algo não correu como esperado|Invalid time value/i.test(document.body.innerText);
      return { dataLabel, timeInputs, hasCrash };
    });
    check(
      11,
      'E2E Desktop: Botão Nova Consulta abre sem erro, preenche data válida e recalcula horaFim (09:00 -> 10:30)',
      !estadoNova.hasCrash &&
        /^\d{2}\/\d{2}\/\d{4}/.test(estadoNova.dataLabel) &&
        estadoNova.timeInputs[0] === '09:00' &&
        estadoNova.timeInputs[1] === '10:30',
      JSON.stringify(estadoNova)
    );

    // 12. Fluxo real completo: Criar -> Reabrir -> Editar/Reagendar -> Cancelar
    // Seleciona paciente fictício Helena no combobox
    await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="modal-nova-consulta"]');
      const combo = Array.from(modal.querySelectorAll('button')).find((b) =>
        /Buscar paciente/i.test(b.textContent || '')
      );
      if (combo) combo.click();
    });
    await sleep(600);
    await page.evaluate(() => {
      const inp = document.querySelector(
        '[data-testid="modal-nova-consulta"] input[placeholder*="Digite"], [data-testid="modal-nova-consulta"] input[placeholder*="Buscar"], [cmdk-input]'
      );
      if (inp) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(inp, 'Helena');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await sleep(600);
    await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('[role="option"], [cmdk-item]'));
      const helena = items.find((i) => /Helena Fict/i.test(i.textContent || '')) || items[0];
      if (helena) helena.click();
    });
    await sleep(600);

    // Preenche procedimento, horário 16:00 e duração 45m (16:00 -> 16:45)
    await page.evaluate((proc) => {
      const modal = document.querySelector('[data-testid="modal-nova-consulta"]');
      const procInp = modal.querySelector('input[list="lista-procedimentos"]');
      if (procInp) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(procInp, proc);
        procInp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const timeInputs = modal.querySelectorAll('input[type="time"]');
      if (timeInputs[0]) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(timeInputs[0], '16:00');
        timeInputs[0].dispatchEvent(new Event('input', { bubbles: true }));
        timeInputs[0].dispatchEvent(new Event('change', { bubbles: true }));
      }
      const b45 = Array.from(modal.querySelectorAll('button')).find((b) => b.textContent?.trim() === '45m');
      if (b45) b45.click();
    }, procTag);
    await sleep(400);

    // Clica em Agendar consulta
    await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="modal-nova-consulta"]');
      const submit = modal.querySelector('button[type="submit"]');
      if (submit) submit.click();
    });
    await sleep(3000);

    // Verifica persistência real no Supabase Homolog + reabertura no UI
    const srvKey = getHomologServiceKey();
    const envTxt = fs.readFileSync('.env.homologacao', 'utf8');
    const sbUrl = envTxt.match(/^VITE_SUPABASE_URL=(.*)$/m)[1].replace(/^['"]|['"]$/g, '').trim();
    const sbHeaders = { apikey: srvKey, Authorization: `Bearer ${srvKey}`, 'Content-Type': 'application/json' };
    const foundRows = await (
      await fetch(`${sbUrl}/rest/v1/consultas?procedimento=eq.${encodeURIComponent(procTag)}&select=*`, {
        headers: sbHeaders,
      })
    ).json();
    createdConsultaId = foundRows?.[0]?.id || null;

    // Clica no evento recém-criado na agenda para reabrir detalhes -> remarcar -> cancelar
    const eventoClicado = await page.evaluate((tag) => {
      const evs = Array.from(document.querySelectorAll('.rbc-event, .rbc-event-content'));
      const alvo = evs.find((e) => (e.textContent || '').includes(tag));
      if (alvo) {
        (alvo.closest('.rbc-event') || alvo).click();
        return true;
      }
      return false;
    }, procTag);
    await sleep(1200);

    const detalhesTexto = await page.evaluate(() => document.body.innerText);
    const reabriuSemErro =
      eventoClicado &&
      detalhesTexto.includes(procTag) &&
      !/Invalid Date|Invalid time value/i.test(detalhesTexto);

    // Clica em Remarcar (no dialog de detalhes) e altera hora para 17:00 (1h)
    await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      const dlg = dialogs[dialogs.length - 1] || document;
      const btn = Array.from(dlg.querySelectorAll('button')).find((b) =>
        /^Remarcar$|^Editar$/i.test(b.textContent?.trim() || '')
      );
      if (btn) btn.click();
    });
    await page.waitForSelector('[data-testid="modal-nova-consulta"]', { timeout: 12000 });
    await sleep(600);

    await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="modal-nova-consulta"]');
      const timeInputs = modal.querySelectorAll('input[type="time"]');
      if (timeInputs[0]) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(timeInputs[0], '17:00');
        timeInputs[0].dispatchEvent(new Event('input', { bubbles: true }));
        timeInputs[0].dispatchEvent(new Event('change', { bubbles: true }));
      }
      const b60 = Array.from(modal.querySelectorAll('button')).find((b) => b.textContent?.trim() === '1h');
      if (b60) b60.click();
    });
    await sleep(300);
    await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="modal-nova-consulta"]');
      const submit = modal.querySelector('button[type="submit"]');
      if (submit) submit.click();
    });
    await sleep(2500);

    const afterEdit = createdConsultaId
      ? await (
          await fetch(`${sbUrl}/rest/v1/consultas?id=eq.${createdConsultaId}&select=id,hora,duracao,status`, {
            headers: sbHeaders,
          })
        ).json()
      : [];

    // Reabre e cancela a consulta pelo modal de detalhes
    await page.evaluate((tag) => {
      const evs = Array.from(document.querySelectorAll('.rbc-event, .rbc-event-content'));
      const alvo = evs.find((e) => (e.textContent || '').includes(tag));
      if (alvo) (alvo.closest('.rbc-event') || alvo).click();
    }, procTag);
    await sleep(900);
    await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      const dlg = dialogs[dialogs.length - 1] || document;
      const btn = Array.from(dlg.querySelectorAll('button')).find((b) =>
        /Cancelar/i.test(b.textContent?.trim() || '') && !/Fechar/i.test(b.textContent || '')
      );
      if (btn) btn.click();
    });
    await sleep(2000);

    const afterCancel = createdConsultaId
      ? await (
          await fetch(`${sbUrl}/rest/v1/consultas?id=eq.${createdConsultaId}&select=id,status`, {
            headers: sbHeaders,
          })
        ).json()
      : [];

    check(
      12,
      'E2E Ciclo completo real: Criar (16:00/45m) -> Reabrir -> Reagendar (17:00/60m) -> Cancelar',
      Boolean(createdConsultaId) &&
        reabriuSemErro &&
        afterEdit?.[0]?.hora?.startsWith('17:00') &&
        Number(afterEdit?.[0]?.duracao) === 60 &&
        afterCancel?.[0]?.status === 'cancelado',
      `id=${createdConsultaId}, edit=${JSON.stringify(afterEdit?.[0])}, cancel=${afterCancel?.[0]?.status}`
    );

    // 13. Clique em slot da agenda abre modal com horário preenchido
    await page.goto(`${PREVIEW_URL}/agenda`, { waitUntil: 'networkidle2', timeout: 45000 });
    await sleep(1500);
    const abriuSlot = await page.evaluate(() => {
      const slots = Array.from(document.querySelectorAll('.rbc-day-slot .rbc-time-slot'));
      const slotAlvo = slots[10] || slots[4] || slots[0];
      if (!slotAlvo) return false;
      const rect = slotAlvo.getBoundingClientRect();
      slotAlvo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: rect.left + 10, clientY: rect.top + 5 }));
      slotAlvo.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: rect.left + 10, clientY: rect.top + 5 }));
      slotAlvo.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rect.left + 10, clientY: rect.top + 5 }));
      return true;
    });
    await sleep(900);
    const modalSlot = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="modal-nova-consulta"]');
      if (!m) return { opened: false };
      const t = Array.from(m.querySelectorAll('input[type="time"]')).map((i) => i.value);
      const dataLabel = m.querySelector('[data-testid="consulta-data-label"]')?.textContent?.trim() || '';
      return { opened: true, timeInputs: t, dataLabel };
    });
    check(
      13,
      'E2E Slot da Agenda: clicar em horário abre ConsultaModal com data e horário pré-preenchidos',
      abriuSlot &&
        modalSlot.opened &&
        /^\d{2}:\d{2}$/.test(modalSlot.timeInputs?.[0] || '') &&
        /^\d{2}:\d{2}$/.test(modalSlot.timeInputs?.[1] || '') &&
        /^\d{2}\/\d{2}\/\d{4}/.test(modalSlot.dataLabel || ''),
      JSON.stringify(modalSlot)
    );

    // 14. Abertura pela Ficha do Paciente (/pacientes?id=...)
    const helenaPacId = foundRows?.[0]?.paciente_id;
    await page.goto(
      helenaPacId ? `${PREVIEW_URL}/pacientes?id=${encodeURIComponent(helenaPacId)}` : `${PREVIEW_URL}/pacientes`,
      { waitUntil: 'networkidle2', timeout: 45000 }
    );
    await page.waitForSelector('[data-testid="acao-rapida-agendar"]', { timeout: 20000 });
    await sleep(600);
    await page.click('[data-testid="acao-rapida-agendar"]');
    await page.waitForSelector('[data-testid="modal-nova-consulta"]', { timeout: 15000 });
    await sleep(600);
    const fichaModal = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="modal-nova-consulta"]');
      return {
        dataLabel: m?.querySelector('[data-testid="consulta-data-label"]')?.textContent?.trim() || '',
        hasHelena: /Helena Fict/i.test(m?.textContent || ''),
        hasCrash: /Invalid time value|Algo não correu/i.test(document.body.innerText),
      };
    });
    check(
      14,
      'E2E Ficha do Paciente: abre ConsultaModal com paciente pré-selecionado, data válida e 0 erros',
      !fichaModal.hasCrash && /^\d{2}\/\d{2}\/\d{4}/.test(fichaModal.dataLabel) && fichaModal.hasHelena,
      JSON.stringify(fichaModal)
    );

    // 15. Abertura pelo Atendimento do Dia (/atendimento-dia)
    await page.goto(`${PREVIEW_URL}/atendimento-dia`, { waitUntil: 'networkidle2', timeout: 45000 });
    await sleep(1800);
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => /Novo agendamento|Nova Consulta|Agendar/i.test(b.textContent || '') && b.offsetParent !== null
      );
      if (btn) btn.click();
    });
    await page.waitForSelector('[data-testid="modal-nova-consulta"]', { timeout: 15000 });
    await sleep(500);
    const diaModal = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="modal-nova-consulta"]');
      return {
        dataLabel: m?.querySelector('[data-testid="consulta-data-label"]')?.textContent?.trim() || '',
        hasCrash: /Invalid time value|Algo não correu/i.test(document.body.innerText),
      };
    });
    check(
      15,
      'E2E Atendimento do Dia: abre ConsultaModal com data válida do dia e 0 erros',
      !diaModal.hasCrash && /^\d{2}\/\d{2}\/\d{4}/.test(diaModal.dataLabel),
      JSON.stringify(diaModal)
    );

    // 16. Mobile iPhone 390x844 -> botão Nova Consulta mobile -> abre sem crash + 0px overflow + 0 leaks
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(`${PREVIEW_URL}/agenda`, { waitUntil: 'networkidle2', timeout: 45000 });
    await sleep(1600);
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button')).filter(
        (b) => /Nova Consulta/i.test(b.textContent || '') && b.offsetParent !== null
      );
      if (btns[0]) btns[0].click();
    });
    await page.waitForSelector('[data-testid="modal-nova-consulta"]', { timeout: 15000 });
    await sleep(500);
    const mobileRes = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="modal-nova-consulta"]');
      return {
        dataLabel: m?.querySelector('[data-testid="consulta-data-label"]')?.textContent?.trim() || '',
        hasCrash: /Invalid time value|Algo não correu/i.test(document.body.innerText),
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    check(
      16,
      'E2E Mobile iPhone (390px): Botão Nova Consulta abre sem erro, data válida, 0px overflow, 0 leaks produção',
      !mobileRes.hasCrash &&
        /^\d{2}\/\d{2}\/\d{4}/.test(mobileRes.dataLabel) &&
        mobileRes.overflowX <= 1 &&
        prodLeaks === 0 &&
        runtimeErrors.length === 0,
      `${JSON.stringify(mobileRes)}, prodLeaks=${prodLeaks}, runtimeErrors=${runtimeErrors.length}`
    );
  } finally {
    // Limpa consulta fictícia criada durante o teste E2E em homologação
    if (createdConsultaId) {
      try {
        const srvKey = getHomologServiceKey();
        const envTxt = fs.readFileSync('.env.homologacao', 'utf8');
        const sbUrl = envTxt.match(/^VITE_SUPABASE_URL=(.*)$/m)[1].replace(/^['"]|['"]$/g, '').trim();
        if (sbUrl.includes(HOMOLOG_REF) && srvKey) {
          await fetch(`${sbUrl}/rest/v1/consultas?id=eq.${createdConsultaId}`, {
            method: 'DELETE',
            headers: { apikey: srvKey, Authorization: `Bearer ${srvKey}` },
          });
        }
      } catch {}
    }
    await browser.close();
  }
}

(async () => {
  console.log('\n====================================================================');
  console.log('SUÍTE #30 — PENDÊNCIA 002: NOVA CONSULTA / INVALID TIME VALUE');
  console.log('====================================================================');

  await runUnitTests();
  await runE2ETests();

  console.log('\n====================================================================');
  console.log(`RESUMO PENDÊNCIA 002: ${passed}/${passed + failed} PASS (${failed} FAIL)`);
  console.log('====================================================================');
  if (failed > 0) process.exit(1);
})();
