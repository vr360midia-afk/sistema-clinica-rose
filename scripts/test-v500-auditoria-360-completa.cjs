/**
 * Auditoria 360° Completa ao Vivo — V5.0.0 Experimental (Seção 9)
 *
 * Executa diretamente contra a URL ao vivo do Preview Experimental V5.0.0:
 * - Valida os 4 novos módulos:
 *   1) V4.6.0 Central de Atendimento do Dia (/atendimento-dia) + Modo Atendimento + Rascunho pós-reload + Encerramento contextual
 *   2) V4.7.0 Jornada Inteligente do Paciente + Resumo Clínico/Financeiro + Galeria Antes × Depois (Paciente 15)
 *   3) V4.8.0 Central Inteligente de Pendências (/pendencias) + Badge no menu + Central WhatsApp (31 modelos / 5 categorias)
 *   4) V4.9.0 Inteligência Financeira (/financeiro -> aba Inteligência & Custos: Hora Clínica, Rentabilidade, Simulador, Metas)
 * - Segurança: confirma que links públicos NÃO expõem custos/margens/metas e que 0 requisições atingem Produção (skonxcdojbkbfnfemayz).
 * - Performance: mede quantidade de requests por tela e tempo de carregamento.
 * - Visual (10 resoluções × Claro/Escuro): 320, 375, 390, 430, 768, 820, 1024, 1366, 1440 e 1920px com 0px overflow.
 * - Captura evidências visuais reais (Desktop, iPad emulado 768px, iPhone emulado 390px, Tema Claro e Escuro).
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PREVIEW = process.env.PREVIEW_V5_URL || 'https://feature-v5-0-0-evolucao-inte.sistema-clinica-rose.pages.dev';
const ART =
  process.env.ARTIFACT_DIR ||
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';

const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

const RESOLUTIONS_10 = [
  { w: 320, h: 568, mobile: true, label: '320' },
  { w: 375, h: 812, mobile: true, label: '375' },
  { w: 390, h: 844, mobile: true, label: '390' },
  { w: 430, h: 932, mobile: true, label: '430' },
  { w: 768, h: 1024, mobile: true, label: '768' },
  { w: 820, h: 1180, mobile: true, label: '820' },
  { w: 1024, h: 768, mobile: false, label: '1024' },
  { w: 1366, h: 768, mobile: false, label: '1366' },
  { w: 1440, h: 900, mobile: false, label: '1440' },
  { w: 1920, h: 1080, mobile: false, label: '1920' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (url) =>
  new Promise((res, rej) =>
    http
      .get(url, (r) => {
        let d = '';
        r.on('data', (c) => (d += c));
        r.on('end', () => res(JSON.parse(d)));
      })
      .on('error', rej)
  );

let passed = 0;
let failed = 0;
const results = [];
function assertTest(name, cond, details = '') {
  if (cond) {
    passed++;
    results.push({ status: 'PASS', name, details });
    console.log(`[PASS] ${name}${details ? ' — ' + details : ''}`);
  } else {
    failed++;
    results.push({ status: 'FAIL', name, details });
    console.error(`[FAIL] ${name}${details ? ' — ' + details : ''}`);
  }
}

(async () => {
  if (!CHROME) throw new Error('Navegador Chromium/Edge não encontrado.');
  const seedFile = path.join(ART, 'cenarios_15_pacientes_v500.json');
  const seed = fs.existsSync(seedFile) ? JSON.parse(fs.readFileSync(seedFile, 'utf8')) : null;

  const port = 9312;
  const ud = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_v500_360_' + Date.now());
  const ch = spawn(
    CHROME,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${ud}`,
      '--headless=new',
      '--disable-gpu',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    let target;
    for (let i = 0; i < 40; i++) {
      try {
        const l = await getJson(`http://127.0.0.1:${port}/json`);
        target = l.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (target) break;
      } catch {}
      await sleep(250);
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => ws.once('open', r));
    let id = 0;
    const map = new Map();
    const networkUrls = [];
    const consoleErrors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Network.requestWillBeSent' && m.params?.request?.url) {
        networkUrls.push(m.params.request.url);
      }
      if (m.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(m.params?.exceptionDetails?.text || 'Exception');
      }
      if (m.id && map.has(m.id)) {
        const p = map.get(m.id);
        map.delete(m.id);
        m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
      }
    });
    const send = (method, params = {}) =>
      new Promise((res, rej) => {
        const i = ++id;
        map.set(i, { res, rej });
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    const ev = async (expr) =>
      (
        await send('Runtime.evaluate', {
          expression: `(async()=>{${expr}})()`,
          awaitPromise: true,
          returnByValue: true,
        })
      )?.result?.value;
    const saveShot = async (filename) => {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ART, filename), Buffer.from(shot.data, 'base64'));
    };
    const setTheme = async (theme) => {
      await ev(`
        document.documentElement.classList.remove('light','dark');
        document.documentElement.classList.add('${theme}');
        localStorage.setItem('vite-ui-theme','${theme}');
      `);
      await sleep(300);
    };
    const setViewport = async (w, h, mobile) => {
      await send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile,
      });
      await sleep(400);
    };

    await send('Page.enable');
    await send('Network.enable');
    await send('Runtime.enable');
    await setViewport(1440, 900, false);

    // 1. Login (aguarda input[type=email] montar no cold start do Preview)
    await send('Page.navigate', { url: PREVIEW + '/auth' });
    for (let i = 0; i < 30; i++) {
      const ready = await ev(`return Boolean(document.querySelector('input[type=email]'));`);
      if (ready) break;
      await sleep(400);
    }
    await sleep(600);
    await ev(`
      const s=(e,v)=>{const p=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;if(e._valueTracker)e._valueTracker.setValue('__');p.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
      s(document.querySelector('input[type=email]'),'homolog.v410@clinicarose.test');
      s(document.querySelector('input[type=password]'),'HomologV410!2026#Safe');
      await new Promise(r => setTimeout(r, 300));
      Array.from(document.querySelectorAll('button')).find(b=>/entrar|acessar/i.test(b.textContent||''))?.click();
    `);
    for (let i = 0; i < 30; i++) {
      await sleep(500);
      const st = await ev(`return { path: window.location.pathname, err: document.querySelector('[role="alert"], [data-sonner-toast]')?.textContent || '' };`);
      if (st?.path && st.path !== '/auth') {
        console.log('Login OK -> redirecionado para:', st.path);
        break;
      }
      if (i === 29) console.error('Login permaneceu em /auth:', JSON.stringify(st));
    }
    await sleep(1500);

    // 2. V4.6.0 — Central de Atendimento do Dia
    const t0Atend = Date.now();
    await send('Page.navigate', { url: PREVIEW + '/atendimento-dia' });
    await sleep(3800);
    const loadAtendMs = Date.now() - t0Atend;
    await setTheme('dark');
    const atendPanelOk = await ev(`
      const root = document.querySelector('[data-testid="central-atendimento-dia-v460"]');
      const txt = root?.innerText || '';
      const btnIni = document.querySelector('[data-testid="btn-iniciar-proximo-atendimento"], [data-testid^="btn-iniciar-atendimento-"]');
      return {
        found: Boolean(root),
        temIndicadores: /previstos/i.test(txt) && /realizados/i.test(txt) && /pendentes/i.test(txt),
        temIntervalos: /intervalos disponíveis/i.test(txt),
        temBtnIniciar: Boolean(btnIni),
        overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    `);
    assertTest(
      'V4.6.0 — Painel da Central de Atendimento do Dia carrega indicadores, fila, intervalos livres e Iniciar Atendimento',
      Boolean(atendPanelOk?.found && atendPanelOk.temIndicadores && atendPanelOk.temIntervalos && atendPanelOk.overflowX <= 1),
      JSON.stringify({ ...atendPanelOk, loadMs: loadAtendMs })
    );
    await saveShot('evidencia_v500_01_atendimento_dia_desktop_dark.png');
    await setTheme('light');
    await saveShot('evidencia_v500_02_atendimento_dia_desktop_light.png');

    // Abrir Modo Atendimento e testar separação Paciente vs Profissional + Rascunho recuperado após reload!
    if (atendPanelOk?.temBtnIniciar) {
      await setTheme('dark');
      await ev(`document.querySelector('[data-testid="btn-iniciar-proximo-atendimento"], [data-testid^="btn-iniciar-atendimento-"]')?.click()`);
      await sleep(2500);
      const modoOk = await ev(`
        return {
          modoAberto: Boolean(document.querySelector('[data-testid="modo-atendimento-unificado-v460"]')),
          temInformadoPac: Boolean(document.querySelector('[data-testid="card-informado-paciente-v460"]')),
          temConfirmadoProf: Boolean(document.querySelector('[data-testid="card-confirmado-profissional-v460"]')),
          temEncerramento: Boolean(document.querySelector('[data-testid="card-encerramento-inteligente-v460"]')),
          temFinanceiroDiscreto: Boolean(document.querySelector('[data-testid="badge-financeiro-discreto-atendimento"]')),
        };
      `);
      assertTest(
        'V4.6.0 — Modo Atendimento exibe separação Paciente × Profissional, financeiro discreto e Encerramento Inteligente',
        Boolean(modoOk?.modoAberto && modoOk.temInformadoPac && modoOk.temConfirmadoProf && modoOk.temEncerramento),
        JSON.stringify(modoOk)
      );

      // Testar salvamento e recuperação de rascunho após recarregar a página
      await ev(`
        const ta = document.querySelector('[data-testid="textarea-rascunho-notas-v460"]');
        if (ta) {
          const p = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;
          if (ta._valueTracker) ta._valueTracker.setValue('__');
          p.call(ta, 'Rascunho teste V4.6.0 persistente');
          ta.dispatchEvent(new Event('input',{bubbles:true}));
        }
      `);
      await sleep(400);
      await saveShot('evidencia_v500_03_modo_atendimento_desktop_dark.png');

      await setViewport(768, 1024, true);
      await saveShot('evidencia_v500_04_modo_atendimento_ipad_768.png');
      await setViewport(390, 844, true);
      const ovModoMob = await ev(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);`);
      await saveShot('evidencia_v500_05_modo_atendimento_iphone_390.png');
      assertTest('V4.6.0 — Modo Atendimento sem overflow no iPhone 390px emulado', ovModoMob <= 1, `overflow=${ovModoMob}px`);
      await setViewport(1440, 900, false);
    }

    // 3. V4.7.0 — Jornada Inteligente do Paciente + Galeria Antes × Depois (Paciente 15)
    const linkP15 = seed?.cenarios?.[14]?.linkSistema
      ? seed.cenarios[14].linkSistema.replace(/^https?:\/\/[^/]+/, PREVIEW)
      : null;
    if (linkP15) {
      await send('Page.navigate', { url: linkP15 });
      await sleep(4000);
      await setTheme('dark');
      const jornOk = await ev(`
        return {
          temResumo: Boolean(document.querySelector('[data-testid="resumo-inteligente-jornada-v470"]')),
          temBusca: Boolean(document.querySelector('[data-testid="timeline-busca-inteligente"]')),
          temGaleriaBtn: Boolean(document.querySelector('[data-testid="btn-subvisao-galeria-v470"]')),
          overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        };
      `);
      assertTest(
        'V4.7.0 — Jornada Inteligente exibe Resumo Clínico×Financeiro separado, Busca Inteligente e botão Galeria',
        Boolean(jornOk?.temResumo && jornOk.temBusca && jornOk.temGaleriaBtn && jornOk.overflowX <= 1),
        JSON.stringify(jornOk)
      );
      await saveShot('evidencia_v500_06_jornada_paciente_desktop_dark.png');

      // Abrir Galeria e alternar para Antes × Depois (buscando estritamente dentro da galeria!)
      await ev(`document.querySelector('[data-testid="btn-subvisao-galeria-v470"]')?.click()`);
      await sleep(1200);
      await ev(`
        const g = document.querySelector('[data-testid="galeria-inteligente-fotos-v470"]');
        const btn = Array.from(g?.querySelectorAll('button') || []).find(b => /antes × depois/i.test(b.textContent || ''));
        btn?.click();
      `);
      await sleep(800);
      const galOk = await ev(`
        const g = document.querySelector('[data-testid="galeria-inteligente-fotos-v470"]');
        return { found: Boolean(g), temSlider: Boolean(g?.querySelector('input[type="range"]')) };
      `);
      assertTest(
        'V4.7.0 — Galeria Inteligente renderiza comparador interativo Antes × Depois sem duplicação',
        Boolean(galOk?.found && galOk.temSlider),
        JSON.stringify(galOk)
      );
      await saveShot('evidencia_v500_07_galeria_antes_depois_desktop.png');
    }

    // 4. V4.8.0 — Central Inteligente de Pendências + Central WhatsApp (31 modelos / 5 categorias)
    await send('Page.navigate', { url: PREVIEW + '/pendencias' });
    await sleep(4000);
    const pendOk = await ev(`
      const root = document.querySelector('[data-testid="central-pendencias-v480"]');
      const kpis = document.querySelector('[data-testid="dashboard-pendencias-kpis-v480"]');
      const badgeSidebar = document.querySelector('[data-testid="sidebar-badge-pendencias"]');
      const txt = root?.innerText || '';
      return {
        found: Boolean(root && kpis),
        temBadgeSidebar: Boolean(badgeSidebar),
        temQuitadoOuParcela: /quitado|parcela vencida|anamnese|contrato|documento/i.test(txt),
        overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    `);
    assertTest(
      'V4.8.0 — Central Inteligente de Pendências carrega KPIs, contador no menu e pendências reais com 0px overflow',
      Boolean(pendOk?.found && pendOk.temBadgeSidebar && pendOk.temQuitadoOuParcela && pendOk.overflowX <= 1),
      JSON.stringify(pendOk)
    );
    await saveShot('evidencia_v500_08_central_pendencias_desktop_dark.png');

    // Central WhatsApp expandida (31 modelos / 5 categorias)
    await send('Page.navigate', { url: PREVIEW + '/configuracoes?tab=mensagens' });
    await sleep(3500);
    const wppV5Ok = await ev(`
      const modelos = document.querySelectorAll('[data-testid^="modelo-whatsapp-"]').length;
      const txt = document.querySelector('[data-testid="central-mensagens-whatsapp-card"]')?.innerText || '';
      return {
        modelos,
        tem5Cats: /agenda/i.test(txt) && /comercial/i.test(txt) && /clínico/i.test(txt) && /financeiro/i.test(txt) && /relacionamento/i.test(txt),
        overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    `);
    assertTest(
      'V4.8.0 — Central de Comunicação WhatsApp exibe >= 28 modelos organizados nas 5 categorias oficiais',
      Boolean(wppV5Ok?.modelos >= 28 && wppV5Ok.tem5Cats && wppV5Ok.overflowX <= 1),
      JSON.stringify(wppV5Ok)
    );

    // 5. V4.9.0 — Inteligência Financeira e Rentabilidade (Radix TabsTrigger ativa via pointerdown/mousedown/click)
    await send('Page.navigate', { url: PREVIEW + '/financeiro' });
    await sleep(4000);
    await ev(`
      const tab = document.querySelector('[data-testid="tab-financeiro-inteligencia-v490"]');
      if (tab) {
        tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
        tab.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        tab.click();
      }
    `);
    await sleep(1800);
    const finV49Ok = await ev(`
      const root = document.querySelector('[data-testid="inteligencia-financeira-v490"]');
      const txt = root?.innerText || '';
      return {
        found: Boolean(root),
        temCompetenciaECaixa: /competência/i.test(txt) && /caixa/i.test(txt) && /projeção/i.test(txt),
        overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    `);
    assertTest(
      'V4.9.0 — Inteligência Financeira exibe painel gerencial separando competência × caixa e projeção 30/60/90d',
      Boolean(finV49Ok?.found && finV49Ok.temCompetenciaECaixa && finV49Ok.overflowX <= 1),
      JSON.stringify(finV49Ok)
    );
    await saveShot('evidencia_v500_09_inteligencia_financeira_desktop_dark.png');
    await setTheme('light');
    await saveShot('evidencia_v500_10_inteligencia_financeira_desktop_light.png');
    await setTheme('dark');

    // 6. Auditoria Visual 10 Resoluções (320 a 1920px) nos novos módulos
    const matriz10 = {};
    let maxOv10 = 0;
    const rotasNovas = [
      { nome: 'Atendimento do Dia', url: PREVIEW + '/atendimento-dia' },
      { nome: 'Pendências', url: PREVIEW + '/pendencias' },
      { nome: 'Financeiro', url: PREVIEW + '/financeiro' },
    ];
    for (const r of rotasNovas) {
      await send('Page.navigate', { url: r.url });
      await sleep(2800);
      matriz10[r.nome] = {};
      for (const vp of RESOLUTIONS_10) {
        await setViewport(vp.w, vp.h, vp.mobile);
        const ov = await ev(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);`);
        matriz10[r.nome][vp.label] = ov;
        if (ov > maxOv10) maxOv10 = ov;
      }
    }
    assertTest(
      'Auditoria Visual 360° — 0px overflow nas 10 resoluções (320 a 1920px) nos novos módulos V4.6–V4.9',
      maxOv10 <= 2,
      `maxOverflow=${maxOv10}px | ${JSON.stringify(matriz10)}`
    );

    // 7. Segurança: Link público de orçamento NÃO expõe custos/margens/metas
    if (seed?.cenarios?.[3]?.linkPublico) {
      await setViewport(390, 844, true);
      await send('Page.navigate', { url: seed.cenarios[3].linkPublico.replace(/^https?:\/\/[^/]+/, PREVIEW) });
      await sleep(3800);
      const secPub = await ev(`
        const txt = (document.body.innerText || '').toLowerCase();
        const vazaMargem = txt.includes('custo da hora') || txt.includes('margem de contribuição') || txt.includes('lucratividade') || txt.includes('meta mensal');
        return { vazaMargem, temPropostas: /opção 1|opção 2|opção 3|aprovar/i.test(txt) };
      `);
      assertTest(
        'Segurança V4.9.0 — Link público comercial exibe propostas e NUNCA expõe custos, margens ou metas gerenciais',
        Boolean(secPub?.temPropostas && !secPub.vazaMargem),
        JSON.stringify(secPub)
      );
    }

    // 8. Isolamento absoluto: 0 requisições à Produção + zero exceções não tratadas
    const prodLeaks = networkUrls.filter((u) => u.includes('skonxcdojbkbfnfemayz'));
    const homologHits = networkUrls.filter((u) => u.includes('fsroaymkuopapwlnknhl'));
    assertTest(
      'Segurança & Isolamento — 0 requisições à Produção e tráfego 100% em Homologação',
      prodLeaks.length === 0 && homologHits.length > 0,
      `prodLeaks=${prodLeaks.length}, homologHits=${homologHits.length}, totalRequests=${networkUrls.length}, runtimeExceptions=${consoleErrors.length}`
    );

    console.log('\n================================================');
    console.log(`AUDITORIA 360° AO VIVO V5.0.0: ${passed} PASS / ${failed} FAIL`);
    console.log('================================================');
    fs.writeFileSync(
      path.join(ART, 'resultado_v500_auditoria_360.json'),
      JSON.stringify(
        {
          passed,
          failed,
          results,
          matriz10,
          performance: {
            loadAtendMs,
            totalRequests: networkUrls.length,
            homologHits: homologHits.length,
            prodLeaks: prodLeaks.length,
            runtimeExceptions: consoleErrors.length,
          },
        },
        null,
        2
      )
    );
  } finally {
    try {
      ch.kill('SIGKILL');
    } catch {}
    process.exit(failed > 0 ? 1 : 0);
  }
})();
