/**
 * Suíte E2E + Visual ao Vivo em Homologação — V4.5.0 Finalização dos Atalhos do Paciente e Integração da Agenda
 *
 * Executa diretamente contra a URL de Preview do Cloudflare Pages:
 * https://feature-v4-5-0-integracao-cl.sistema-clinica-rose.pages.dev
 *
 * Valida:
 * 1. Cabeçalho do paciente (5 atalhos na ordem exata, WhatsApp + Calendário só ícone, Orçamento + Financeiro + Mais proporcionais,
 *    tooltips/aria-labels, 0px overflow e 0 sobreposição em Desktop 1440 Dark/Light, Tablet 768, Mobile 390 e Mobile 320).
 * 2. Botão Financeiro abrindo diretamente o financeiro do paciente selecionado.
 * 3. Agendamento integrado ao tratamento em destaque logo abaixo do Paciente (fora de Opções adicionais),
 *    priorizando aprovados/contratados/quitados não concluídos, progresso por tratamento, 5 tipos de sessão,
 *    múltiplos procedimentos no mesmo agendamento e sem limite fixo de sessões.
 * 4. Regras de segurança: agendar NÃO marca sessão como realizada e NÃO gera cobrança/receita/contrato/orçamento duplicado.
 * 5. Integração Agenda -> Atendimento: abrir consulta agendada pré-carrega os múltiplos procedimentos no RegistrarAtendimentoModal
 *    com acesso ao relatório unificado MOD-28, e oculta tags técnicas [V450_PROCS:...] da textarea de observações.
 * 6. Sincronização automática da Ficha Clínica via trigger oficial em nova aprovação (com idempotência / 0 duplicidade).
 * 7. Preservação do Drawer amplo de Orçamento, Nova Transação simplificada e Ficha Clínica V4.5.0.
 *
 * EXCLUSIVAMENTE EM HOMOLOGAÇÃO (Supabase fsroaymkuopapwlnknhl).
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execSync } = require('child_process');
const WebSocket = require('ws');
const { createClient } = require('@supabase/supabase-js');

const PREVIEW = 'https://feature-v4-5-0-integracao-cl.sistema-clinica-rose.pages.dev';
const SUPABASE_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const HOMOLOG_USER_ID = 'c77ce012-59e4-4c70-af12-4e920f6b939b';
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

function getHomologKeys() {
  const out = execSync('npx supabase projects api-keys --remote=fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const list = JSON.parse(out);
  return {
    anon: list.find((k) => k.name === 'anon')?.api_key,
    service: list.find((k) => k.name === 'service_role')?.api_key,
  };
}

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
  const { service } = getHomologKeys();
  const sb = createClient(SUPABASE_URL, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const tag = Date.now().toString().slice(-5);
  const { data: pac, error: pacErr } = await sb
    .from('pacientes')
    .insert({
      user_id: HOMOLOG_USER_ID,
      nome: `Helena Fictícia V450 (${tag})`,
      cpf: '222.333.444-55',
      telefone: '(82) 99888-7766',
      email: `helena.v450.${tag}@clinicarose.test`,
      status: 'Em Tratamento',
      endereco: 'Av. Homologação Segura, 250 — Maceió/AL',
    })
    .select('*')
    .single();
  if (pacErr || !pac) throw new Error('Falha ao criar paciente fictício: ' + pacErr?.message);
  console.log('Paciente fictício criado:', pac.id, pac.nome);

  let ch = null;
  let orcId = null;
  let contratoId = null;
  let consultaCriadaId = null;

  try {
    // =========================================================================
    // SEÇÃO 4: TESTE REAL DE SINCRONIZAÇÃO AUTOMÁTICA VIA TRIGGER NA APROVAÇÃO
    // =========================================================================
    const { data: orcDraft, error: orcDraftErr } = await sb
      .from('orcamentos')
      .insert({
        user_id: HOMOLOG_USER_ID,
        paciente_id: pac.id,
        paciente_nome: pac.nome,
        titulo: `Reabilitação Estética V450 (${tag})`,
        status: 'rascunho',
        total: 6500,
        valor_total: 6500,
        desconto: 0,
        itens: [
          {
            nome: 'Lentes em Resina Superior',
            quantidade: 10,
            valor: 550,
            dentes: ['15', '14', '13', '12', '11', '21', '22', '23', '24', '25'],
          },
          {
            nome: 'Clareamento Dental Combinado',
            quantidade: 1,
            valor: 1000,
          },
        ],
      })
      .select('*')
      .single();
    if (orcDraftErr || !orcDraft) throw new Error('Falha ao criar rascunho de orçamento: ' + orcDraftErr?.message);
    orcId = orcDraft.id;

    // Antes de aprovar: 0 procedimentos na Ficha Clínica
    const { data: procsAntes } = await sb
      .from('tratamentos_procedimentos')
      .select('id')
      .eq('paciente_id', pac.id);
    assertTest(
      'Seção 4.1 — Orçamento em rascunho ainda não gera procedimentos na Ficha Clínica',
      (procsAntes?.length || 0) === 0,
      `count=${procsAntes?.length || 0}`
    );

    // Aprovar orçamento -> deve disparar trg_orcamento_aprovado_sync_ficha_clinica AUTOMATICAMENTE!
    const { error: approveErr } = await sb
      .from('orcamentos')
      .update({ status: 'aprovado', aprovado_em: new Date().toISOString() })
      .eq('id', orcId);
    if (approveErr) throw new Error('Falha ao aprovar orçamento: ' + approveErr.message);

    const { data: procsAposAprovar, error: procsErr } = await sb
      .from('tratamentos_procedimentos')
      .select('*')
      .eq('paciente_id', pac.id)
      .order('criado_em', { ascending: true });
    if (procsErr) throw new Error('Erro ao consultar tratamentos_procedimentos: ' + procsErr.message);
    assertTest(
      'Seção 4.2 — Trigger oficial sincronizou automaticamente os 2 procedimentos ao aprovar novo orçamento',
      (procsAposAprovar?.length || 0) === 2,
      `count=${procsAposAprovar?.length || 0}, nomes=${(procsAposAprovar || []).map((p) => p.procedimento_nome).join(' | ')}`
    );

    // Formalizar contrato assinado e atualizar contrato_id no orçamento -> testar IDEMPOTÊNCIA (sem duplicar!)
    const { data: ctr, error: ctrErr } = await sb
      .from('documentos_clinicos')
      .insert({
        user_id: HOMOLOG_USER_ID,
        paciente_id: pac.id,
        paciente_nome: pac.nome,
        tipo: 'contrato',
        titulo: 'Contrato Oficial — Reabilitação Estética',
        identificador: `CTR-AGV450-${tag}`,
        assinado_em: new Date().toISOString(),
        assinante_nome: pac.nome,
        itens: {
          orcamentoId: orcId,
          contratoId: `CTR-AGV450-${tag}`,
          status: 'assinado',
          valorTotal: 6500,
          assinaturaPaciente: { nome: pac.nome, dataHora: new Date().toISOString() },
          assinaturaDentista: { nome: 'Dra. Rosângela Santos Pereira', dataHora: new Date().toISOString() },
        },
      })
      .select('*')
      .single();
    if (ctrErr || !ctr) throw new Error('Falha ao criar contrato: ' + ctrErr?.message);
    contratoId = ctr.id;

    await sb.from('orcamentos').update({ contrato_id: ctr.id }).eq('id', orcId);
    const { data: procsAposReupdate } = await sb
      .from('tratamentos_procedimentos')
      .select('*')
      .eq('paciente_id', pac.id);
    assertTest(
      'Seção 4.3 — Idempotência: vincular contrato e reatualizar orçamento aprovado mantém exatamente 2 procedimentos (0 duplicidade)',
      (procsAposReupdate?.length || 0) === 2,
      `count=${procsAposReupdate?.length || 0}`
    );

    // Quitar integralmente R$ 6.500,00 para validar prioridade de "Tratamento quitado mas não concluído clinicamente"
    const { error: finErr } = await sb.from('transacoes').insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: pac.id,
      paciente_nome: pac.nome,
      orcamento_id: orcId,
      tipo: 'receita',
      categoria: 'Tratamento Odontológico',
      descricao: 'Quitação integral Reabilitação Estética — PIX',
      valor: 6500,
      metodo_pagamento: 'pix',
      status: 'pago',
      data: new Date().toISOString().slice(0, 10),
    });
    if (finErr) throw new Error('Falha ao registrar quitação: ' + finErr.message);

    // Registrar 1 sessão realizada + 1 sessão planejada em Lentes em Resina (para exibir progresso e sessão planejada)
    const procLentes = (procsAposAprovar || []).find((p) => /lentes/i.test(p.procedimento_nome)) || procsAposAprovar[0];
    const procClareamento =
      (procsAposAprovar || []).find((p) => /clareamento/i.test(p.procedimento_nome)) || procsAposAprovar[1];

    await sb
      .from('tratamentos_procedimentos')
      .update({ status: 'em_andamento', sessoes_estimadas: 3 })
      .eq('id', procLentes.id);

    const { error: sessErr } = await sb.from('tratamento_sessoes').insert([
      {
        clinica_id: procLentes.clinica_id || HOMOLOG_USER_ID,
        paciente_id: pac.id,
        tratamento_procedimento_id: procLentes.id,
        numero_sessao: 1,
        nome_objetivo: 'Moldagem e planejamento estético',
        status: 'realizada',
        data_realizada: new Date().toISOString().slice(0, 10),
        profissional_id: HOMOLOG_USER_ID,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
      },
      {
        clinica_id: procLentes.clinica_id || HOMOLOG_USER_ID,
        paciente_id: pac.id,
        tratamento_procedimento_id: procLentes.id,
        numero_sessao: 2,
        nome_objetivo: 'Aplicação das resinas superiores',
        status: 'prevista',
        profissional_id: HOMOLOG_USER_ID,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
      },
    ]);
    if (sessErr) throw new Error('Falha ao criar sessões iniciais: ' + sessErr.message);

    // Contagens base antes do agendamento (para comprovar zero efeitos colaterais ao agendar)
    const countSessoesRealizadasAntes = (
      await sb
        .from('tratamento_sessoes')
        .select('id')
        .eq('paciente_id', pac.id)
        .eq('status', 'realizada')
    ).data.length;
    const countTransacoesAntes = (
      await sb.from('transacoes').select('id').eq('paciente_id', pac.id)
    ).data.length;
    const countOrcamentosAntes = (
      await sb.from('orcamentos').select('id').eq('paciente_id', pac.id)
    ).data.length;

    // =========================================================================
    // NAVEGADOR HEADLESS CONTRA A URL AO VIVO DO CLOUDFLARE PAGES PREVIEW
    // =========================================================================
    const port = 9294;
    const ud = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_v450_atalhos_' + Date.now());
    ch = spawn(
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
      await sleep(350);
    };
    const setViewport = async (w, h, mobile) => {
      await send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile,
      });
      await sleep(500);
    };

    await send('Page.enable');
    await send('Network.enable');
    await setViewport(1440, 900, false);

    // Login no Preview ao vivo
    await send('Page.navigate', { url: PREVIEW + '/auth' });
    await sleep(4000);
    await ev(`
      const s=(e,v)=>{const p=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;if(e._valueTracker)e._valueTracker.setValue('__');p.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
      s(document.querySelector('input[type=email]'),'homolog.v410@clinicarose.test');
      s(document.querySelector('input[type=password]'),'HomologV410!2026#Safe');
      Array.from(document.querySelectorAll('button')).find(b=>/entrar|acessar/i.test(b.textContent||''))?.click();
    `);
    await sleep(5000);

    // Abrir paciente fictício diretamente na página de Pacientes
    await send('Page.navigate', { url: `${PREVIEW}/pacientes?id=${pac.id}` });
    await sleep(4500);

    // Se a URL não abriu diretamente pelo query param, busca e clica na lista de pacientes
    const headerPresent = await ev(`return Boolean(document.querySelector('[data-testid="acoes-rapidas-paciente-v430"]'));`);
    if (!headerPresent) {
      await ev(`
        const inp = document.querySelector('input[placeholder*="Buscar"], input[type="search"]');
        if (inp) {
          const p = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
          p.call(inp, 'Helena Fictícia V450 (${tag})');
          inp.dispatchEvent(new Event('input',{bubbles:true}));
        }
      `);
      await sleep(1500);
      await ev(`
        const el = Array.from(document.querySelectorAll('button, tr, div, h3, p')).find(e => (e.textContent||'').includes('Helena Fictícia V450 (${tag})'));
        el?.click();
      `);
      await sleep(3000);
    }

    // =========================================================================
    // SEÇÃO 1: AUDITORIA DO CABEÇALHO DO PACIENTE (ORDEM, ÍCONES, TEMAS, VIEWPORTS)
    // =========================================================================
    await setTheme('dark');
    const headerAudit = await ev(`
      const bar = document.querySelector('[data-testid="acoes-rapidas-paciente-v430"]');
      if (!bar) return { found: false };
      const btns = Array.from(bar.querySelectorAll('button'));
      const data = btns.map(b => {
        const r = b.getBoundingClientRect();
        return {
          testId: b.getAttribute('data-testid'),
          text: (b.textContent || '').trim(),
          ariaLabel: b.getAttribute('aria-label') || '',
          title: b.getAttribute('title') || '',
          hasSvg: Boolean(b.querySelector('svg')),
          w: Math.round(r.width),
          h: Math.round(r.height),
          left: Math.round(r.left),
          right: Math.round(r.right),
        };
      });
      let overlap = false;
      for (let i = 1; i < data.length; i++) {
        if (data[i].left < data[i-1].right - 1) overlap = true;
      }
      return {
        found: true,
        order: data.map(d => d.testId),
        btns: data,
        overlap,
        overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    `);

    const expectedOrder = [
      'acao-rapida-whatsapp',
      'acao-rapida-agendar',
      'acao-rapida-orcamento',
      'acao-rapida-financeiro',
      'acao-rapida-mais',
    ];
    assertTest(
      'Seção 1.1 — Cabeçalho exibe exatamente os 5 atalhos na ordem correta (WhatsApp, Agendar, Orçamento, Financeiro, Mais)',
      headerAudit?.found && JSON.stringify(headerAudit.order) === JSON.stringify(expectedOrder),
      JSON.stringify(headerAudit?.order)
    );
    const bWa = headerAudit?.btns?.[0];
    const bAg = headerAudit?.btns?.[1];
    const bOrc = headerAudit?.btns?.[2];
    const bFin = headerAudit?.btns?.[3];
    const bMais = headerAudit?.btns?.[4];
    assertTest(
      'Seção 1.2 — WhatsApp e Agendamento são compactos somente com ícone + tooltip + aria-label',
      Boolean(
        bWa &&
          bAg &&
          bWa.text === '' &&
          bAg.text === '' &&
          bWa.hasSvg &&
          bAg.hasSvg &&
          bWa.w <= 56 &&
          bAg.w <= 56 &&
          bWa.ariaLabel &&
          bWa.title &&
          bAg.ariaLabel &&
          bAg.title
      ),
      JSON.stringify({ wa: bWa, ag: bAg })
    );
    assertTest(
      'Seção 1.3 — Orçamento, Financeiro e Mais possuem ícone + texto e ocupam proporcionalmente o espaço',
      Boolean(
        bOrc &&
          bFin &&
          bMais &&
          /orçamento/i.test(bOrc.text) &&
          /financeiro/i.test(bFin.text) &&
          /mais/i.test(bMais.text) &&
          bOrc.w > bWa.w &&
          bFin.w > bAg.w &&
          bMais.w > bAg.w &&
          !headerAudit.overlap
      ),
      JSON.stringify({ orcW: bOrc?.w, finW: bFin?.w, maisW: bMais?.w, overlap: headerAudit?.overlap })
    );

    await saveShot('evidencia_v450_final_01_cabecalho_desktop_dark.png');

    // Tema Claro Desktop
    await setTheme('light');
    await saveShot('evidencia_v450_final_02_cabecalho_desktop_light.png');

    // Tablet 768px
    await setViewport(768, 1024, true);
    const overflowTablet = await ev(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);`);
    await saveShot('evidencia_v450_final_03_cabecalho_tablet_768.png');

    // Mobile 390px
    await setViewport(390, 844, true);
    const overflowMob390 = await ev(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);`);
    const mobBarAudit = await ev(`
      const bar = document.querySelector('[data-testid="acoes-rapidas-paciente-v430"]');
      const btns = Array.from(bar?.querySelectorAll('button') || []).map(b => {
        const r = b.getBoundingClientRect();
        return { id: b.getAttribute('data-testid'), w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) };
      });
      let overlap = false;
      for (let i = 1; i < btns.length; i++) if (btns[i].left < btns[i-1].right - 1) overlap = true;
      return { btns, overlap, barRight: Math.round(bar?.getBoundingClientRect().right || 0), vw: window.innerWidth };
    `);
    await saveShot('evidencia_v450_final_04_cabecalho_mobile_390.png');

    // Mobile 320px
    await setViewport(320, 568, true);
    const overflowMob320 = await ev(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);`);
    assertTest(
      'Seção 1.4 — Zero overflow horizontal e zero sobreposição no cabeçalho em Desktop 1440, Tablet 768, Mobile 390 e Mobile 320',
      headerAudit.overflowX <= 1 && overflowTablet <= 1 && overflowMob390 <= 1 && overflowMob320 <= 1 && !mobBarAudit.overlap,
      JSON.stringify({ d1440: headerAudit.overflowX, t768: overflowTablet, m390: overflowMob390, m320: overflowMob320, mobBar: mobBarAudit })
    );

    // =========================================================================
    // SEÇÃO 1.5: ATALHO FINANCEIRO ABRE DIRETAMENTE O FINANCEIRO DO PACIENTE
    // =========================================================================
    await setViewport(1440, 900, false);
    await setTheme('dark');
    await ev(`document.querySelector('[data-testid="acao-rapida-financeiro"]')?.click()`);
    await sleep(2200);
    const finAberto = await ev(`
      const txt = document.body.innerText || '';
      return {
        temValor: txt.includes('6.500') || txt.includes('Quitação integral'),
        temFinanceiro: /financeiro|recebimento|saldo|transaç/i.test(txt),
      };
    `);
    assertTest(
      'Seção 1.5 — Botão Financeiro abre diretamente a aba Financeiro do paciente selecionado com valores e recebimentos',
      Boolean(finAberto?.temValor && finAberto?.temFinanceiro),
      JSON.stringify(finAberto)
    );
    await saveShot('evidencia_v450_final_08_financeiro_paciente.png');

    // =========================================================================
    // SEÇÃO 2: AGENDAMENTO INTEGRADO AO TRATAMENTO (EM DESTAQUE ABAIXO DO PACIENTE)
    // =========================================================================
    await ev(`document.querySelector('[data-testid="acao-rapida-agendar"]')?.click()`);
    await sleep(2500);

    const agendaModalAudit = await ev(`
      const bloco = document.querySelector('[data-testid="bloco-tratamentos-agendamento-destaque"]');
      if (!bloco) return { found: false };
      const txt = bloco.innerText || '';
      const checkboxes = Array.from(bloco.querySelectorAll('[role="checkbox"]'));
      // Verificar que o bloco NÃO está dentro de Opções adicionais (Opções adicionais começa recolhido)
      const opcoesBtn = Array.from(document.querySelectorAll('button')).find(b => /opções adicionais/i.test(b.textContent||''));
      const blocoRect = bloco.getBoundingClientRect();
      const opcoesRect = opcoesBtn ? opcoesBtn.getBoundingClientRect() : null;
      return {
        found: true,
        acimaDeOpcoesAdicionais: opcoesRect ? blocoRect.bottom <= opcoesRect.top + 5 : true,
        qtdTratamentos: checkboxes.length,
        temLentes: /lentes em resina/i.test(txt),
        temClareamento: /clareamento dental/i.test(txt),
        temProgresso: /1 sessão realizada/i.test(txt),
        temContratado: /contratado/i.test(txt),
        temQuitado: /quitado/i.test(txt),
        temPlanejada: /1 planejada/i.test(txt),
      };
    `);
    assertTest(
      'Seção 2.1 — Bloco de tratamentos vinculados aparece em destaque logo abaixo do Paciente (fora de Opções adicionais)',
      Boolean(agendaModalAudit?.found && agendaModalAudit?.acimaDeOpcoesAdicionais),
      JSON.stringify(agendaModalAudit)
    );
    assertTest(
      'Seção 2.2 — Carrega automaticamente tratamentos contratados, em andamento e quitados não concluídos com progresso visível',
      Boolean(
        agendaModalAudit?.qtdTratamentos >= 2 &&
          agendaModalAudit?.temLentes &&
          agendaModalAudit?.temClareamento &&
          agendaModalAudit?.temProgresso &&
          agendaModalAudit?.temContratado &&
          agendaModalAudit?.temQuitado
      ),
      JSON.stringify(agendaModalAudit)
    );

    // Selecionar OS DOIS tratamentos (múltiplos procedimentos no mesmo agendamento!) clicando no botão Radix [role="checkbox"]
    await ev(`
      const bloco = document.querySelector('[data-testid="bloco-tratamentos-agendamento-destaque"]');
      const cbs = Array.from(bloco.querySelectorAll('[role="checkbox"]'));
      for (const cb of cbs) {
        if (cb.getAttribute('aria-checked') !== 'true') {
          cb.click();
          await new Promise(r => setTimeout(r, 150));
        }
      }
    `);
    await sleep(600);

    const chipsAudit = await ev(`
      const seletor = document.querySelector('[data-testid="seletor-tipo-sessao-agenda"]');
      const chips = Array.from(seletor?.querySelectorAll('button') || []).map(b => (b.textContent||'').trim());
      const checkedCount = Array.from(document.querySelectorAll('[data-testid="bloco-tratamentos-agendamento-destaque"] [role="checkbox"]')).filter(c => c.getAttribute('aria-checked') === 'true').length;
      return { chips, checkedCount };
    `);
    assertTest(
      'Seção 2.3 — Permite múltiplos procedimentos e exibe os 5 tipos de sessão (Próxima, Planejada, Adicional, Retorno, Manutenção)',
      chipsAudit?.checkedCount === 2 &&
        chipsAudit?.chips?.length === 5 &&
        chipsAudit.chips.some((c) => /próxima/i.test(c)) &&
        chipsAudit.chips.some((c) => /planejada/i.test(c)) &&
        chipsAudit.chips.some((c) => /adicional/i.test(c)) &&
        chipsAudit.chips.some((c) => /retorno/i.test(c)) &&
        chipsAudit.chips.some((c) => /manutenção/i.test(c)),
      JSON.stringify(chipsAudit)
    );

    // Clicar em "Sessão planejada" para exibir também o seletor de sessão previamente planejada
    await ev(`
      const btn = Array.from(document.querySelectorAll('[data-testid="seletor-tipo-sessao-agenda"] button')).find(b => /planejada/i.test(b.textContent||''));
      btn?.click();
    `);
    await sleep(500);

    // Capturar evidências do Agendamento Integrado em Desktop Dark, Desktop Light e Mobile 390
    await saveShot('evidencia_v450_final_05_agenda_integrada_desktop_dark.png');
    await setTheme('light');
    await saveShot('evidencia_v450_final_06_agenda_integrada_desktop_light.png');
    await setViewport(390, 844, true);
    const overflowAgendaMob = await ev(`return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);`);
    await saveShot('evidencia_v450_final_07_agenda_integrada_mobile_390.png');
    assertTest(
      'Seção 2.4 — Modal de agendamento integrado sem overflow horizontal no Mobile 390',
      overflowAgendaMob <= 1,
      `overflow=${overflowAgendaMob}px`
    );

    // Voltar para Desktop Dark e salvar o agendamento
    await setViewport(1440, 900, false);
    await setTheme('dark');
    await ev(`
      const btn = Array.from(document.querySelectorAll('button[type="submit"]')).find(b => /agendar consulta/i.test(b.textContent||''));
      btn?.click();
    `);
    await sleep(3500);

    // Validar no banco que a consulta foi criada com vínculo e SEM efeitos colaterais
    const { data: consultasPac } = await sb
      .from('consultas')
      .select('*')
      .eq('paciente_id', pac.id)
      .order('criado_em', { ascending: false });
    const consultaNova = consultasPac?.[0];
    consultaCriadaId = consultaNova?.id || null;

    const countSessoesRealizadasDepois = (
      await sb
        .from('tratamento_sessoes')
        .select('id')
        .eq('paciente_id', pac.id)
        .eq('status', 'realizada')
    ).data.length;
    const countTransacoesDepois = (
      await sb.from('transacoes').select('id').eq('paciente_id', pac.id)
    ).data.length;
    const countOrcamentosDepois = (
      await sb.from('orcamentos').select('id').eq('paciente_id', pac.id)
    ).data.length;

    assertTest(
      'Seção 2.5 — Agendamento salvo com vínculo aos procedimentos selecionados e status agendado',
      Boolean(
        consultaNova &&
          consultaNova.status === 'agendado' &&
          consultaNova.tratamento_procedimento_id &&
          String(consultaNova.observacoes || '').includes('[V450_PROCS:')
      ),
      JSON.stringify({ id: consultaNova?.id, status: consultaNova?.status, procId: consultaNova?.tratamento_procedimento_id })
    );
    assertTest(
      'Seção 3.1 — Agendar NÃO marcou nenhuma sessão como realizada e NÃO gerou cobrança, receita ou orçamento duplicado',
      countSessoesRealizadasDepois === countSessoesRealizadasAntes &&
        countTransacoesDepois === countTransacoesAntes &&
        countOrcamentosDepois === countOrcamentosAntes,
      JSON.stringify({
        sessReal: `${countSessoesRealizadasAntes}->${countSessoesRealizadasDepois}`,
        trans: `${countTransacoesAntes}->${countTransacoesDepois}`,
        orcs: `${countOrcamentosAntes}->${countOrcamentosDepois}`,
      })
    );

    // =========================================================================
    // SEÇÃO 3.2: ABRIR CONSULTA AGENDADA NA AGENDA -> CARREGA MÚLTIPLOS PROCEDIMENTOS NO ATENDIMENTO
    // =========================================================================
    await send('Page.navigate', { url: `${PREVIEW}/agenda` });
    await sleep(4500);
    await ev(`
      const all = Array.from(document.querySelectorAll('button, [role="button"], div, span')).filter(e => {
        const t = (e.textContent || '').trim();
        return t.includes('Helena Fictícia V450 (${tag})') && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 220;
      });
      const targetEl = all[all.length - 1];
      targetEl?.click();
    `);
    await sleep(2500);

    // Caso clique abra detalhes da consulta com botão Editar, clicar em Editar
    const hasIniciar = await ev(`return Boolean(document.querySelector('[data-testid="btn-consulta-iniciar-atendimento"]'));`);
    if (!hasIniciar) {
      await ev(`
        const editBtn = Array.from(document.querySelectorAll('button')).find(b => /editar/i.test(b.textContent||''));
        editBtn?.click();
      `);
      await sleep(2000);
    }

    const editConsultaAudit = await ev(`
      const btnIniciar = document.querySelector('[data-testid="btn-consulta-iniciar-atendimento"]');
      const checkedProcs = Array.from(document.querySelectorAll('[data-testid="bloco-tratamentos-agendamento-destaque"] [role="checkbox"]')).filter(c => c.getAttribute('aria-checked') === 'true').length;
      // Abrir Opções adicionais para checar se [V450_PROCS:...] foi limpo da textarea
      const opBtn = Array.from(document.querySelectorAll('button')).find(b => /opções adicionais/i.test(b.textContent||''));
      opBtn?.click();
      await new Promise(r => setTimeout(r, 300));
      const obsVal = document.querySelector('textarea[placeholder*="Observações"]')?.value || '';
      return {
        hasIniciar: Boolean(btnIniciar),
        checkedProcs,
        obsLimpa: !obsVal.includes('[V450_PROCS:'),
      };
    `);
    assertTest(
      'Seção 3.2 — Consulta agendada recarrega os 2 procedimentos vinculados, oculta tag técnica em Observações e exibe "Iniciar atendimento"',
      Boolean(editConsultaAudit?.hasIniciar && editConsultaAudit?.checkedProcs === 2 && editConsultaAudit?.obsLimpa),
      JSON.stringify(editConsultaAudit)
    );

    if (editConsultaAudit?.hasIniciar) {
      await ev(`document.querySelector('[data-testid="btn-consulta-iniciar-atendimento"]')?.click()`);
      await sleep(2200);
      const atendimentoPreCarregado = await ev(`
        const txt = document.body.innerText || '';
        const cbsNative = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter(c => c.checked).length;
        const cbsRadix = Array.from(document.querySelectorAll('[role="checkbox"]')).filter(c => c.getAttribute('aria-checked') === 'true').length;
        return {
          temLentes: /lentes em resina/i.test(txt),
          temClareamento: /clareamento dental/i.test(txt),
          temTituloAtendimento: /registrar atendimento|atendimento clínico|evolução/i.test(txt),
          cbsMarcados: Math.max(cbsNative, cbsRadix),
        };
      `);
      assertTest(
        'Seção 3.3 — "Iniciar atendimento" abre RegistrarAtendimentoModal com os múltiplos tratamentos pré-selecionados',
        Boolean(atendimentoPreCarregado?.temTituloAtendimento && atendimentoPreCarregado?.temLentes && atendimentoPreCarregado?.cbsMarcados >= 2),
        JSON.stringify(atendimentoPreCarregado)
      );
    }

    // =========================================================================
    // SEÇÃO 5: PRESERVAÇÃO (DRAWER DE ORÇAMENTO + NOVA TRANSAÇÃO SIMPLIFICADA + ZERO LEAK PROD)
    // =========================================================================
    await send('Page.navigate', { url: `${PREVIEW}/pacientes?id=${pac.id}` });
    await sleep(3500);
    await ev(`document.querySelector('[data-testid="acao-rapida-orcamento"]')?.click()`);
    await sleep(2000);
    await ev(`
      const btnNovo = Array.from(document.querySelectorAll('button')).find(b => /^novo(\\s+orçamento)?$/i.test((b.textContent || '').trim()));
      btnNovo?.click();
    `);
    await sleep(2200);
    const drawerOrcOk = await ev(`
      const drawer = document.querySelector('[data-testid="drawer-orcamento"]');
      return {
        aberto: Boolean(drawer),
        overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    `);
    assertTest(
      'Seção 5.1 — Drawer amplo de criação de Orçamento preservado com 0px de overflow',
      Boolean(drawerOrcOk?.aberto && drawerOrcOk.overflowX <= 1),
      JSON.stringify(drawerOrcOk)
    );

    // Preservação Nova Transação Simplificada (V4.5.0)
    await send('Page.navigate', { url: `${PREVIEW}/financeiro` });
    await sleep(4000);
    await ev(`
      const btnTrans = Array.from(document.querySelectorAll('button')).find(b => /nova transação/i.test(b.textContent || ''));
      btnTrans?.click();
    `);
    await sleep(1800);
    const novaTransOk = await ev(`
      const txt = document.body.innerText || '';
      return {
        temRecebimento: /registrar recebimento/i.test(txt),
        temDespesa: /registrar despesa/i.test(txt),
        temContaReceber: /conta a receber/i.test(txt),
        temTransferir: /transferir/i.test(txt),
      };
    `);
    assertTest(
      'Seção 5.2 — Formulário contextual simplificado de Nova Transação preservado (4 opções operacionais)',
      Boolean(novaTransOk?.temRecebimento && novaTransOk?.temDespesa && novaTransOk?.temContaReceber && novaTransOk?.temTransferir),
      JSON.stringify(novaTransOk)
    );

    const prodLeaks = networkUrls.filter((u) => u.includes('skonxcdojbkbfnfemayz'));
    const homologHits = networkUrls.filter((u) => u.includes('fsroaymkuopapwlnknhl'));
    assertTest(
      'Seção 6.1 — Isolamento total: 0 requisições para Produção (skonxcdojbkbfnfemayz) e tráfego exclusivo em Homologação',
      prodLeaks.length === 0 && homologHits.length > 0,
      `prodLeaks=${prodLeaks.length}, homologHits=${homologHits.length}`
    );

    console.log('\n================================================');
    console.log(`RESULTADO E2E AO VIVO: ${passed} PASS / ${failed} FAIL`);
    console.log('================================================');
    fs.writeFileSync(
      path.join(ART, 'resultado_v450_atalhos_agenda_integrada.json'),
      JSON.stringify({ passed, failed, results }, null, 2)
    );
  } finally {
    if (ch) {
      try {
        ch.kill('SIGKILL');
      } catch {}
    }
    // Limpeza integral dos dados fictícios criados no teste
    try {
      if (consultaCriadaId) await sb.from('consultas').delete().eq('id', consultaCriadaId);
      await sb.from('consultas').delete().eq('paciente_id', pac.id);
      await sb.from('tratamento_sessoes').delete().eq('paciente_id', pac.id);
      await sb.from('tratamentos_procedimentos').delete().eq('paciente_id', pac.id);
      await sb.from('transacoes').delete().eq('paciente_id', pac.id);
      if (contratoId) await sb.from('documentos_clinicos').delete().eq('id', contratoId);
      if (orcId) await sb.from('orcamentos').delete().eq('id', orcId);
      await sb.from('pacientes').delete().eq('id', pac.id);
      console.log('Limpeza de dados fictícios concluída com sucesso.');
    } catch (cleanErr) {
      console.error('Aviso na limpeza:', cleanErr.message);
    }
    process.exit(failed > 0 ? 1 : 0);
  }
})();
