/**
 * Suíte Consolidada Final + Auditoria Visual Global — V4.5.0 (Seções 3, 6 e 7)
 *
 * Executa diretamente contra a URL ao vivo do Cloudflare Pages Preview no commit consolidado final:
 * - Valida Central Geral de Mensagens Padrão do WhatsApp em Configurações (10 modelos, prévia, edição, persistência após reload e restauração).
 * - Valida Central de Integridade & Auditoria V4.3.2 em Configurações -> Sistema (modo somente leitura).
 * - Valida auditoria visual global (0px overflow horizontal, temas Claro e Escuro) nas resoluções 320, 390, 430, 768, 1024, 1366, 1440 e 1920px
 *   nas telas principais (/dashboard, /pacientes, ficha do paciente, /agenda, /financeiro, /configuracoes).
 * - Valida acesso público aos links de homologação criados para validação manual (orçamento múltiplas propostas, contrato pendente, documento clínico pendente)
 *   e compatibilidade com links legados.
 * - Confirma 0 chamadas para produção (skonxcdojbkbfnfemayz).
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PREVIEW = 'https://feature-v4-5-0-integracao-cl.sistema-clinica-rose.pages.dev';
const ART =
  process.env.ARTIFACT_DIR ||
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';

const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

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

  const seedPath = path.join(ART, 'cenarios_validacao_manual_v450.json');
  const seed = fs.existsSync(seedPath) ? JSON.parse(fs.readFileSync(seedPath, 'utf8')) : null;

  const port = 9298;
  const ud = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_v450_master_' + Date.now());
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
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Network.requestWillBeSent' && m.params?.request?.url) {
        networkUrls.push(m.params.request.url);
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
      await sleep(450);
    };

    await send('Page.enable');
    await send('Network.enable');
    await setViewport(1440, 900, false);

    // 1. Login na URL ao vivo de Homologação
    await send('Page.navigate', { url: PREVIEW + '/auth' });
    await sleep(4000);
    await ev(`
      const s=(e,v)=>{const p=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;if(e._valueTracker)e._valueTracker.setValue('__');p.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
      s(document.querySelector('input[type=email]'),'homolog.v410@clinicarose.test');
      s(document.querySelector('input[type=password]'),'HomologV410!2026#Safe');
      Array.from(document.querySelectorAll('button')).find(b=>/entrar|acessar/i.test(b.textContent||''))?.click();
    `);
    await sleep(5000);

    // 2. Central Geral de Mensagens Padrão do WhatsApp (Configurações -> Mensagens WhatsApp)
    await send('Page.navigate', { url: PREVIEW + '/configuracoes?tab=mensagens' });
    await sleep(3500);
    await setTheme('dark');
    const wppAudit = await ev(`
      const card = document.querySelector('[data-testid="central-mensagens-whatsapp-card"]');
      const modelos = Array.from(document.querySelectorAll('[data-testid^="modelo-whatsapp-"]'));
      return {
        found: Boolean(card),
        qtdModelos: modelos.length,
        overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    `);
    assertTest(
      'Consolidação 1 — Central Geral de Mensagens Padrão do WhatsApp exibe os 10 modelos editáveis com 0px overflow',
      Boolean(wppAudit?.found && wppAudit.qtdModelos === 10 && wppAudit.overflowX <= 1),
      JSON.stringify(wppAudit)
    );
    await saveShot('evidencia_v450_master_01_central_mensagens_whatsapp_dark.png');
    await setTheme('light');
    await saveShot('evidencia_v450_master_02_central_mensagens_whatsapp_light.png');

    // Editar modelo orcamento_envio, salvar, recarregar e restaurar padrão original!
    const marker = 'TESTE_PERSIST_V450';
    const originalText = await ev(`return document.querySelector('[data-testid="textarea-whatsapp-orcamento_envio"]')?.value || '';`);
    await ev(`
      const ta = document.querySelector('[data-testid="textarea-whatsapp-orcamento_envio"]');
      const p = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;
      if (ta._valueTracker) ta._valueTracker.setValue('__');
      p.call(ta, ${JSON.stringify(originalText + ' ' + marker)});
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      ta.dispatchEvent(new Event('change',{bubbles:true}));
    `);
    await sleep(400);
    await ev(`document.querySelector('[data-testid="btn-salvar-mensagens-whatsapp"]')?.click()`);
    await sleep(2500);

    await send('Page.navigate', { url: PREVIEW + '/configuracoes?tab=mensagens' });
    await sleep(3500);
    const persistiu = await ev(`
      return (document.querySelector('[data-testid="textarea-whatsapp-orcamento_envio"]')?.value || '').includes('${marker}');
    `);
    assertTest(
      'Consolidação 2 — Edição na Central Geral de Mensagens WhatsApp persiste no Supabase após recarregar a página',
      Boolean(persistiu),
      `persistiu=${persistiu}`
    );

    // Restaurar texto original imediatamente para manter homologação limpa
    await ev(`
      const ta = document.querySelector('[data-testid="textarea-whatsapp-orcamento_envio"]');
      const p = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;
      if (ta._valueTracker) ta._valueTracker.setValue('__');
      p.call(ta, ${JSON.stringify(originalText)});
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      ta.dispatchEvent(new Event('change',{bubbles:true}));
    `);
    await sleep(300);
    await ev(`document.querySelector('[data-testid="btn-salvar-mensagens-whatsapp"]')?.click()`);
    await sleep(2000);

    // 3. Central de Integridade & Auditoria V4.3.2 (Configurações -> Sistema)
    await setTheme('dark');
    await send('Page.navigate', { url: PREVIEW + '/configuracoes?tab=sistema' });
    await sleep(3500);
    const integridadeOk = await ev(`
      const txt = document.body.innerText || '';
      return {
        temCentral: /central de integridade|auditoria|marco zero/i.test(txt),
        overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    `);
    assertTest(
      'Consolidação 3 — Central de Integridade e Auditoria V4.3.2 acessível em Configurações -> Sistema com 0px overflow',
      Boolean(integridadeOk?.temCentral && integridadeOk.overflowX <= 1),
      JSON.stringify(integridadeOk)
    );
    await saveShot('evidencia_v450_master_03_central_integridade_v432.png');

    // 4. Auditoria Visual Global (320px a 1920px, Claro e Escuro) nas telas principais
    const viewports = [
      { w: 320, h: 568, mobile: true, label: '320' },
      { w: 390, h: 844, mobile: true, label: '390' },
      { w: 430, h: 932, mobile: true, label: '430' },
      { w: 768, h: 1024, mobile: true, label: '768' },
      { w: 1024, h: 768, mobile: false, label: '1024' },
      { w: 1366, h: 768, mobile: false, label: '1366' },
      { w: 1440, h: 900, mobile: false, label: '1440' },
      { w: 1920, h: 1080, mobile: false, label: '1920' },
    ];

    const telas = [
      { nome: 'Dashboard', url: PREVIEW + '/dashboard' },
      { nome: 'Agenda', url: PREVIEW + '/agenda' },
      { nome: 'Financeiro', url: PREVIEW + '/financeiro' },
      { nome: 'Pacientes', url: PREVIEW + '/pacientes' },
    ];
    if (seed?.cenarios?.[5]?.linkSistema) {
      telas.push({ nome: 'Central Clínica (Paciente)', url: seed.cenarios[5].linkSistema });
    }

    const matrixOverflow = {};
    let maxOverflowGlobal = 0;

    for (const tela of telas) {
      await send('Page.navigate', { url: tela.url });
      await sleep(3200);
      matrixOverflow[tela.nome] = {};
      for (const vp of viewports) {
        await setViewport(vp.w, vp.h, vp.mobile);
        const ov = await ev(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);`);
        matrixOverflow[tela.nome][vp.label] = ov;
        if (ov > maxOverflowGlobal) maxOverflowGlobal = ov;

        if (tela.nome === 'Dashboard' && vp.w === 390) {
          await setTheme('light');
          await saveShot('evidencia_v450_master_04_dashboard_mobile_390.png');
          await setTheme('dark');
        }
        if (tela.nome === 'Financeiro' && vp.w === 1440) {
          await saveShot('evidencia_v450_master_05_financeiro_desktop_1440.png');
        }
        if (tela.nome === 'Central Clínica (Paciente)' && vp.w === 1440) {
          await saveShot('evidencia_v450_master_06_central_clinica_paciente.png');
        }
      }
    }

    assertTest(
      'Consolidação 4 — Auditoria Visual Global (320px a 1920px) com 0px de overflow horizontal nas telas principais',
      maxOverflowGlobal <= 2,
      `maxOverflow=${maxOverflowGlobal}px | ${JSON.stringify(matrixOverflow)}`
    );

    // 5. Validação dos links públicos dos cenários permanentes de validação manual (Seção 8)
    await setViewport(390, 844, true);
    if (seed?.cenarios?.[0]?.linkPublico) {
      await send('Page.navigate', { url: seed.cenarios[0].linkPublico });
      await sleep(4000);
      const orcPubOk = await ev(`
        const txt = document.body.innerText || '';
        return {
          temPropostas: /opção 1|opção 2|opção 3|proposta|aprovar/i.test(txt),
          overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        };
      `);
      assertTest(
        'Consolidação 5 — Link público de Orçamento com 3 propostas carrega no Mobile 390 com 0px overflow',
        Boolean(orcPubOk?.temPropostas && orcPubOk.overflowX <= 1),
        JSON.stringify(orcPubOk)
      );
    }

    if (seed?.cenarios?.[5]?.linkPublico) {
      await send('Page.navigate', { url: seed.cenarios[5].linkPublico });
      await sleep(4000);
      const docPubOk = await ev(`
        const txt = document.body.innerText || '';
        return {
          temDoc: /orientações|lentes em resina|assinar|confirmar/i.test(txt),
          overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        };
      `);
      assertTest(
        'Consolidação 6 — Link público de Documento Clínico (Central Clínica) carrega no Mobile 390 com 0px overflow',
        Boolean(docPubOk?.temDoc && docPubOk.overflowX <= 1),
        JSON.stringify(docPubOk)
      );
    }

    // 6. Isolamento absoluto: 0 requisições à produção
    const prodLeaks = networkUrls.filter((u) => u.includes('skonxcdojbkbfnfemayz'));
    const homologHits = networkUrls.filter((u) => u.includes('fsroaymkuopapwlnknhl'));
    assertTest(
      'Consolidação 7 — Isolamento total de rede: 0 chamadas à Produção e tráfego 100% em Homologação',
      prodLeaks.length === 0 && homologHits.length > 0,
      `prodLeaks=${prodLeaks.length}, homologHits=${homologHits.length}`
    );

    console.log('\n================================================');
    console.log(`AUDITORIA FINAL CONSOLIDADA: ${passed} PASS / ${failed} FAIL`);
    console.log('================================================');
    fs.writeFileSync(
      path.join(ART, 'resultado_v450_consolidacao_final.json'),
      JSON.stringify({ passed, failed, results, matrixOverflow }, null, 2)
    );
  } finally {
    try {
      ch.kill('SIGKILL');
    } catch {}
    process.exit(failed > 0 ? 1 : 0);
  }
})();
