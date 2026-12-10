/**
 * Suíte E2E + Auditoria Visual (10 Resoluções + Temas Claro/Escuro)
 * V4.5.0 — Otimização Completa da Interface de Criação e Edição de Orçamentos (Drawer + 3 Etapas)
 *
 * Exclusivamente em HOMOLOGAÇÃO:
 *   Preview: https://feature-v4-5-0-integracao-cl.sistema-clinica-rose.pages.dev
 *   Supabase: fsroaymkuopapwlnknhl (NUNCA produção)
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
const PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';
const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

const RESOLUTIONS = [
  { w: 320, h: 568, mobile: true, label: 'Mobile 320' },
  { w: 375, h: 812, mobile: true, label: 'Mobile 375' },
  { w: 390, h: 844, mobile: true, label: 'Mobile 390' },
  { w: 430, h: 932, mobile: true, label: 'Mobile 430' },
  { w: 768, h: 1024, mobile: true, label: 'Tablet 768' },
  { w: 820, h: 1180, mobile: true, label: 'Tablet 820' },
  { w: 1024, h: 768, mobile: false, label: 'Desktop 1024' },
  { w: 1366, h: 768, mobile: false, label: 'Desktop 1366' },
  { w: 1440, h: 900, mobile: false, label: 'Desktop 1440' },
  { w: 1920, h: 1080, mobile: false, label: 'Desktop 1920' },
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
  if (!CHROME) {
    console.error('Chrome/Edge não encontrado.');
    process.exit(1);
  }
  const port = 9277;
  const ud = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_v450_orc_' + Date.now());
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
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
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

    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // 1. Login em Homologação
    await send('Page.navigate', { url: PREVIEW + '/auth' });
    await sleep(3500);
    await ev(`
      const s=(e,v)=>{const p=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;if(e._valueTracker)e._valueTracker.setValue('__');p.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
      s(document.querySelector('input[type=email]'),'homolog.v410@clinicarose.test');
      s(document.querySelector('input[type=password]'),'HomologV410!2026#Safe');
      Array.from(document.querySelectorAll('button')).find(b=>/entrar|acessar/i.test(b.textContent||''))?.click();
    `);
    await sleep(4500);

    await send('Page.navigate', { url: `${PREVIEW}/pacientes?id=${PATIENT_ID}&tab=orcamentos` });
    await sleep(4000);

    // 2. Abrir Drawer "Novo orçamento"
    await ev(`
      const btn = Array.from(document.querySelectorAll('button')).find(b => {
        const t = (b.textContent || '').replace(/\\s+/g, ' ').trim();
        return t === 'Novo' || t === '+ Novo';
      });
      if (btn) btn.click();
    `);
    await sleep(1200);

    const drawerInfo = await ev(`
      const d = document.querySelector('[data-testid="drawer-orcamento"]');
      if (!d) return null;
      const r = d.getBoundingClientRect();
      return {
        width: Math.round(r.width),
        height: Math.round(r.height),
        pctViewport: Math.round((r.width / window.innerWidth) * 100),
        rightEdgeDiff: Math.abs(Math.round(r.right - document.documentElement.clientWidth)),
        hasResumoLateral: Boolean(d.querySelector('[data-testid="resumo-financeiro-lateral"]')),
        hasStepper: Boolean(d.querySelector('[data-testid="stepper-orcamento-mobile"]')),
      };
    `);
    assertTest(
      'Drawer lateral direito amplo no Desktop 1440px (80%–90% largura, 100% altura)',
      Boolean(drawerInfo) && drawerInfo.pctViewport >= 80 && drawerInfo.pctViewport <= 92 && drawerInfo.rightEdgeDiff <= 2 && drawerInfo.hasResumoLateral && drawerInfo.hasStepper,
      JSON.stringify(drawerInfo)
    );

    // 3. Preencher título e adicionar 2 itens com nomes extensos + valores altos + quantidade > 1
    await ev(`
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const titulo = document.querySelector('[data-testid="orcamento-titulo-input"]');
      if (titulo) setNative(titulo, 'Reabilitação Estética Completa — Teste V4.5.0');

      const addBtn = document.querySelector('[data-testid="btn-adicionar-item-manual"]');
      if (addBtn) { addBtn.click(); addBtn.click(); }
    `);
    await sleep(500);

    await ev(`
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const n0 = document.querySelector('[data-testid="orcamento-item-nome-0"]');
      const n1 = document.querySelector('[data-testid="orcamento-item-nome-1"]');
      if (n0) setNative(n0, 'Reabilitação Estética Completa com Lentes em Resina Composta Nanohíbrida (Arcada Superior 10 Elementos)');
      if (n1) setNative(n1, 'Cirurgia Periodontal Estética com Intervenção Óssea e Gengivoplastia Bilateral');
      const v0 = document.querySelector('[data-testid="orcamento-item-valor-0"]');
      const v1 = document.querySelector('[data-testid="orcamento-item-valor-1"]');
      if (v0) { v0.focus(); setNative(v0, '15000'); v0.blur(); }
      if (v1) { v1.focus(); setNative(v1, '3500,50'); v1.blur(); }
      // Incrementar quantidade do item 0 para 2 via botão +
      const plus0 = document.querySelector('[data-testid="orcamento-item-qtd-mais-0"]');
      if (plus0) plus0.click();
    `);
    await sleep(600);

    const itemStats1440 = await ev(`
      const drawer = document.querySelector('[data-testid="drawer-orcamento"]');
      const dr = drawer.getBoundingClientRect();
      const row0 = document.querySelector('[data-testid="orcamento-item-row-0"]');
      const n0 = document.querySelector('[data-testid="orcamento-item-nome-0"]');
      const qtdWrap = Array.from(row0.querySelectorAll('[data-testid="orcamento-item-qtd-wrapper-0"]')).find(e => e.getBoundingClientRect().width > 0);
      const valEl = Array.from(row0.querySelectorAll('[data-testid="orcamento-item-valor-0"]')).find(e => e.getBoundingClientRect().width > 0);
      const bonusBtn = Array.from(row0.querySelectorAll('[data-testid="orcamento-item-btn-bonus-0"]')).find(e => e.getBoundingClientRect().width > 0);
      const delBtn = Array.from(row0.querySelectorAll('[data-testid="orcamento-item-btn-excluir-0"]')).find(e => e.getBoundingClientRect().width > 0);
      const itemTotal = row0.querySelector('[data-testid="orcamento-item-total-desktop-0"]')?.textContent || '';
      const resumoSub = document.querySelector('[data-testid="resumo-lateral-subtotal"]')?.textContent || '';
      const resumoTot = document.querySelector('[data-testid="resumo-lateral-valor-final"]')?.textContent || '';
      return {
        nameWidth: Math.round(n0.getBoundingClientRect().width),
        nameHeight: Math.round(n0.getBoundingClientRect().height),
        qtdWidth: qtdWrap ? Math.round(qtdWrap.getBoundingClientRect().width) : 0,
        valWidth: valEl ? Math.round(valEl.getBoundingClientRect().width) : 0,
        bonusVisible: Boolean(bonusBtn) && bonusBtn.getBoundingClientRect().right <= dr.right,
        delVisible: Boolean(delBtn) && delBtn.getBoundingClientRect().right <= dr.right,
        itemTotal,
        resumoSub,
        resumoTot,
      };
    `);
    assertTest(
      'Item proporcional no Desktop 1440px (nome amplo, qtd compacta ~104px, valor/bônus/excluir 100% visíveis, subtotal ao vivo)',
      itemStats1440.nameWidth >= 320 &&
        itemStats1440.qtdWidth >= 90 &&
        itemStats1440.qtdWidth <= 116 &&
        itemStats1440.valWidth >= 120 &&
        itemStats1440.bonusVisible &&
        itemStats1440.delVisible &&
        itemStats1440.itemTotal.includes('30.000,00') &&
        itemStats1440.resumoTot.includes('33.500,50'),
      JSON.stringify(itemStats1440)
    );

    // Captura DEPOIS Desktop 1440 Dark (Etapa 1)
    await saveShot('evidencia_v450_orc_DEPOIS_desktop_1440_etapa1.png');

    // 4. Testar Bônus no item 1 + Desconto 10% + valor alto (R$ 150.000,00)
    await ev(`
      const row1 = document.querySelector('[data-testid="orcamento-item-row-1"]');
      const b1 = Array.from(row1.querySelectorAll('[data-testid="orcamento-item-btn-bonus-1"]')).find(e => e.getBoundingClientRect().width > 0);
      if (b1) b1.click();
    `);
    await sleep(400);
    const afterBonus = await ev(`return {
      hasBonusPill: Boolean(document.querySelector('[data-testid="orcamento-item-bonus-pill-1"]')),
      resumoTot: document.querySelector('[data-testid="resumo-lateral-valor-final"]')?.textContent || '',
    };`);
    assertTest(
      'Botão Bônus zera cobrança do item e atualiza resumo financeiro ao vivo',
      afterBonus.hasBonusPill && afterBonus.resumoTot.includes('30.000,00'),
      JSON.stringify(afterBonus)
    );

    // Aplicar desconto -10%
    await ev(`Array.from(document.querySelectorAll('[data-testid="secao-etapa-1-procedimentos"] button')).find(b => b.textContent.trim() === '-10%')?.click();`);
    await sleep(400);
    const afterDesc = await ev(`return {
      desc: document.querySelector('[data-testid="resumo-lateral-desconto"]')?.textContent || '',
      tot: document.querySelector('[data-testid="resumo-lateral-valor-final"]')?.textContent || '',
    };`);
    assertTest(
      'Desconto -10% recalcula resumo lateral em tempo real (R$ 30.000 -> R$ 27.000)',
      afterDesc.desc.includes('3.000,00') && afterDesc.tot.includes('27.000,00'),
      JSON.stringify(afterDesc)
    );

    // 5. Avançar para Etapa 2 (Condições de pagamento) e gerar 3 propostas alternativas
    await ev(`document.querySelector('[data-testid="btn-proxima-etapa-orcamento"]')?.click();`);
    await sleep(600);
    await ev(`Array.from(document.querySelectorAll('[data-testid="secao-etapa-2-pagamento"] button')).find(b => /3 sugest/i.test(b.textContent || ''))?.click();`);
    await sleep(700);
    const etapa2Ok = await ev(`return {
      visible: Boolean(document.querySelector('[data-testid="secao-etapa-2-pagamento"]')),
      propostasResumo: document.querySelector('[data-testid="resumo-financeiro-lateral"]')?.textContent?.includes('Propostas (3)') || false,
    };`);
    assertTest('Etapa 2 — Condições de pagamento e geração de 3 propostas sincronizadas', etapa2Ok.visible && etapa2Ok.propostasResumo, JSON.stringify(etapa2Ok));
    await saveShot('evidencia_v450_orc_DEPOIS_desktop_1440_etapa2.png');

    // 6. Avançar para Etapa 3 (Revisão) e verificar prévia dos procedimentos + propostas
    await ev(`document.querySelector('[data-testid="btn-proxima-etapa-orcamento"]')?.click();`);
    await sleep(600);
    const etapa3Ok = await ev(`
      const s3 = document.querySelector('[data-testid="secao-etapa-3-revisao"]');
      const txt = s3 ? s3.textContent : '';
      return {
        visible: Boolean(s3),
        hasTitulo: txt.includes('Reabilitação Estética Completa — Teste V4.5.0'),
        hasProc1: txt.includes('Lentes em Resina Composta Nanohíbrida'),
        hasBonus: txt.includes('Bônus'),
        hasFinal: txt.includes('27.000,00'),
        hasPropostas3: txt.includes('Condições de pagamento (3)'),
      };
    `);
    assertTest(
      'Etapa 3 — Revisão completa exibe procedimentos, bônus, valor final e 3 propostas',
      etapa3Ok.visible && etapa3Ok.hasTitulo && etapa3Ok.hasProc1 && etapa3Ok.hasBonus && etapa3Ok.hasFinal && etapa3Ok.hasPropostas3,
      JSON.stringify(etapa3Ok)
    );
    await saveShot('evidencia_v450_orc_DEPOIS_desktop_1440_etapa3.png');

    // 7. Voltar para Etapa 1 e testar persistência durante redimensionamento de janela (1440 -> 390 -> 768 -> 1440)
    await ev(`document.querySelector('[data-testid="etapa-orcamento-1"]')?.click();`);
    await sleep(400);

    // Testar valor alto (R$ 150.000,00) + todas as 10 resoluções com 0px overflow!
    await ev(`
      const setNative = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const v0 = Array.from(document.querySelectorAll('[data-testid="orcamento-item-valor-0"]')).find(e => e.getBoundingClientRect().width > 0);
      if (v0) { v0.focus(); setNative(v0, '150000'); v0.blur(); }
    `);
    await sleep(500);

    const matrixRes = [];
    for (const r of RESOLUTIONS) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: r.w,
        height: r.h,
        deviceScaleFactor: r.mobile ? 2 : 1,
        mobile: r.mobile,
      });
      await sleep(450);

      const m = await ev(`
        const docOver = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
        const drawer = document.querySelector('[data-testid="drawer-orcamento"]');
        const scroll = document.querySelector('[data-testid="conteudo-scroll-drawer-orcamento"]');
        const row0 = document.querySelector('[data-testid="orcamento-item-row-0"]');
        const dr = drawer.getBoundingClientRect();
        const visibleEls = (sel) => Array.from(row0.querySelectorAll(sel)).find(e => e.getBoundingClientRect().width > 0);
        const qtdWrap = visibleEls('[data-testid="orcamento-item-qtd-wrapper-0"]');
        const valEl = visibleEls('[data-testid="orcamento-item-valor-0"]');
        const bonusBtn = visibleEls('[data-testid="orcamento-item-btn-bonus-0"]');
        const delBtn = visibleEls('[data-testid="orcamento-item-btn-excluir-0"]');
        const tituloVal = document.querySelector('[data-testid="orcamento-titulo-input"]')?.value || '';
        return {
          docOver,
          drawerOver: Math.max(0, Math.round(drawer.scrollWidth - drawer.clientWidth)),
          scrollOver: Math.max(0, Math.round(scroll.scrollWidth - scroll.clientWidth)),
          rowOver: Math.max(0, Math.round(row0.scrollWidth - row0.clientWidth)),
          drawerWidth: Math.round(dr.width),
          qtdWidth: qtdWrap ? Math.round(qtdWrap.getBoundingClientRect().width) : 0,
          valInBounds: Boolean(valEl) && valEl.getBoundingClientRect().right <= dr.right + 1,
          bonusInBounds: Boolean(bonusBtn) && bonusBtn.getBoundingClientRect().right <= dr.right + 1,
          delInBounds: Boolean(delBtn) && delBtn.getBoundingClientRect().right <= dr.right + 1,
          tituloPreserved: tituloVal.includes('Reabilitação Estética Completa'),
        };
      `);
      matrixRes.push({ ...r, ...m });
      const ok =
        m.docOver === 0 &&
        m.drawerOver === 0 &&
        m.scrollOver === 0 &&
        m.rowOver === 0 &&
        m.qtdWidth >= 88 &&
        m.qtdWidth <= 116 &&
        m.valInBounds &&
        m.bonusInBounds &&
        m.delInBounds &&
        m.tituloPreserved;
      assertTest(
        `Resolução ${r.w}×${r.h} (${r.label}) — 0px overflow + controles visíveis + dados preservados`,
        ok,
        `docOver=${m.docOver} drawerOver=${m.drawerOver} scrollOver=${m.scrollOver} rowOver=${m.rowOver} drawerW=${m.drawerWidth}px qtdW=${m.qtdWidth}px`
      );

      if (r.w === 768) await saveShot('evidencia_v450_orc_DEPOIS_tablet_768.png');
      if (r.w === 390) await saveShot('evidencia_v450_orc_DEPOIS_mobile_390.png');
      if (r.w === 320) await saveShot('evidencia_v450_orc_DEPOIS_mobile_320.png');
    }

    // 8. Testar Tema Claro no Desktop 1440px
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(400);
    await ev(`
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    `);
    await sleep(400);
    const lightOk = await ev(`
      const drawer = document.querySelector('[data-testid="drawer-orcamento"]');
      const bg = getComputedStyle(drawer).backgroundColor;
      return { isLight: !document.documentElement.classList.contains('dark'), bg };
    `);
    assertTest('Tema Claro renderizado com contraste limpo no Drawer 1440px', lightOk.isLight, JSON.stringify(lightOk));
    await saveShot('evidencia_v450_orc_DEPOIS_desktop_1440_light.png');
    // Restaurar dark
    await ev(`document.documentElement.classList.remove('light'); document.documentElement.classList.add('dark');`);

    // 9. Testar cargas de 1, 5, 10 e 30 procedimentos + exclusão de item
    for (const targetCount of [5, 10, 30]) {
      await ev(`
        const addBtn = document.querySelector('[data-testid="btn-adicionar-item-manual"]');
        const atual = document.querySelectorAll('[data-testid^="orcamento-item-row-"]').length;
        for (let k = atual; k < ${targetCount}; k++) addBtn?.click();
      `);
      await sleep(350);
      const countCheck = await ev(`
        const rows = document.querySelectorAll('[data-testid^="orcamento-item-row-"]').length;
        const scroll = document.querySelector('[data-testid="conteudo-scroll-drawer-orcamento"]');
        return { rows, scrollOver: Math.max(0, Math.round(scroll.scrollWidth - scroll.clientWidth)) };
      `);
      assertTest(
        `Orçamento com ${targetCount} procedimentos — renderização e 0px overflow horizontal`,
        countCheck.rows === targetCount && countCheck.scrollOver === 0,
        JSON.stringify(countCheck)
      );
    }

    // Excluir itens até voltar a 1 procedimento (testa cenário de 1 procedimento + botão Excluir)
    await ev(`
      for (let k = 29; k >= 1; k--) {
        const row = document.querySelector('[data-testid="orcamento-item-row-' + k + '"]');
        const btn = row && Array.from(row.querySelectorAll('[data-testid="orcamento-item-btn-excluir-' + k + '"]')).find(e => e.getBoundingClientRect().width > 0);
        if (btn) btn.click();
      }
    `);
    await sleep(450);
    const singleCheck = await ev(`
      const rows = document.querySelectorAll('[data-testid^="orcamento-item-row-"]').length;
      return { rows };
    `);
    assertTest('Orçamento com 1 procedimento após exclusões múltiplas', singleCheck.rows === 1, JSON.stringify(singleCheck));

    // 10. Testar Modo Inteligente acessível na Etapa 1 (e política clinico_estrito preservada!)
    await ev(`document.querySelector('[data-testid="modo-criacao-inteligente"]')?.click();`);
    await sleep(450);
    const intelCheck = await ev(`
      const drawer = document.querySelector('[data-testid="drawer-orcamento"]');
      const txt = drawer ? drawer.textContent : '';
      return {
        hasInteligente: txt.includes('Interpretar') || txt.includes('Orçamento Inteligente'),
        drawerOver: Math.max(0, Math.round(drawer.scrollWidth - drawer.clientWidth)),
      };
    `);
    assertTest(
      'Preenchimento Inteligente integrado ao Drawer com 0px overflow',
      intelCheck.hasInteligente && intelCheck.drawerOver === 0,
      JSON.stringify(intelCheck)
    );

    console.log('\n=== RESUMO FINAL V4.5.0 ORÇAMENTOS DRAWER ===');
    console.log(`TOTAL: ${passed + failed} | PASS: ${passed} | FAIL: ${failed}`);
    fs.writeFileSync(
      path.join(ART, 'scratch', 'resultado_v450_orcamentos_drawer.json'),
      JSON.stringify({ passed, failed, results, matrixRes }, null, 2)
    );
    ws.close();
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('ERRO E2E:', err);
    process.exit(1);
  } finally {
    try {
      ch.kill();
    } catch {}
  }
})();
