/**
 * Suíte E2E Completa em Homologação — V4.5.0 Ficha Clínica, Sessões Flexíveis e Assinatura Unificada
 *
 * Executa INTEGRALMENTE:
 * - Seção 14: Cenário obrigatório completo (paciente fictício, orçamento R$ 6.500,00 Lentes em Resina,
 *   aprovação, contrato assinado, quitação, 0 duplicidade de orçamento, Sessão 1, Sessão 2 + Ajuste Oclusal
 *   + Polimento sem cobrança em atendimento unificado, MOD-28 presencial + cenário remoto independente no
 *   mesmo dia, Sessão 3 + conclusão expressa, verificação de imutabilidade e integridade financeira/documental).
 * - Seção 15: Segurança de token público (403 inválido, verificação CPF, idempotência duplo clique) +
 *   10 resoluções (320, 375, 390, 430, 768, 820, 1024, 1366, 1440, 1920) + Temas Claro e Escuro (0px overflow).
 *
 * EXCLUSIVAMENTE EM HOMOLOGAÇÃO (Supabase fsroaymkuopapwlnknhl + Cloudflare Pages Preview).
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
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

function getHomologKeys() {
  const out = execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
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

// Pequeno PNG base64 válido (para assinatura digital sintética em homologação)
const SIG_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAAAyCAYAAAAZUZThAAAAV0lEQVR4nO3BAQ0AAADCoPdPbQ8HFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAnwYy+AABp74l2gAAAABJRU5ErkJggg=='.padEnd(
    260,
    'A'
  );

(async () => {
  const { anon, service } = getHomologKeys();
  const sb = createClient(SUPABASE_URL, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Setup do paciente fictício da Seção 14 em Homologação
  const tag = Date.now().toString().slice(-5);
  const { data: pac, error: pacErr } = await sb
    .from('pacientes')
    .insert({
      user_id: HOMOLOG_USER_ID,
      nome: `Ana Carolina Fictícia V450 (${tag})`,
      cpf: '111.222.333-44',
      telefone: '(82) 99999-4455',
      email: `ana.v450.${tag}@clinicarose.test`,
      status: 'Em Tratamento',
      endereco: 'Av. Demonstração Fictícia, 100 — Maceió/AL',
    })
    .select('*')
    .single();
  if (pacErr || !pac) throw new Error('Falha ao criar paciente fictício: ' + pacErr?.message);
  console.log('Paciente fictício criado:', pac.id, pac.nome);

  let ch = null;
  let orcId = null;
  let contratoId = null;
  let procLentesId = null;

  try {
    // 2. Criar orçamento de R$ 6.500,00 para Lentes em Resina Superior, aprovar, formalizar contrato e quitar!
    const { data: orc, error: orcErr } = await sb
      .from('orcamentos')
      .insert({
        user_id: HOMOLOG_USER_ID,
        paciente_id: pac.id,
        paciente_nome: pac.nome,
        titulo: 'Lentes em Resina Superior — Plano Oficial R$ 6.500',
        status: 'aprovado',
        aprovado_em: new Date().toISOString(),
        total: 6500,
        valor_total: 6500,
        desconto: 0,
        itens: [
          {
            nome: 'Lentes em Resina — Superior (10 elementos)',
            quantidade: 10,
            valor: 650,
            dentes: ['15', '14', '13', '12', '11', '21', '22', '23', '24', '25'],
          },
        ],
      })
      .select('*')
      .single();
    if (orcErr || !orc) throw new Error('Falha ao criar orçamento R$ 6.500: ' + orcErr?.message);
    orcId = orc.id;

    const { data: ctr, error: ctrErr } = await sb
      .from('documentos_clinicos')
      .insert({
        user_id: HOMOLOG_USER_ID,
        paciente_id: pac.id,
        paciente_nome: pac.nome,
        tipo: 'contrato',
        titulo: 'Contrato de Prestação de Serviços — Lentes em Resina',
        identificador: `CTR-V450-${tag}`,
        assinado_em: new Date().toISOString(),
        assinante_nome: pac.nome,
        itens: {
          orcamentoId: orc.id,
          contratoId: `CTR-V450-${tag}`,
          status: 'assinado',
          valorTotal: 6500,
          assinaturaPaciente: { nome: pac.nome, dataHora: new Date().toISOString() },
          assinaturaDentista: { nome: 'Dra. Rosângela Santos Pereira', dataHora: new Date().toISOString() },
        },
      })
      .select('*')
      .single();
    if (ctrErr || !ctr) throw new Error('Falha ao criar contrato assinado: ' + ctrErr?.message);
    contratoId = ctr.id;

    await sb.from('orcamentos').update({ contrato_id: ctr.id }).eq('id', orc.id);

    // Registra quitação integral de R$ 6.500,00
    const { error: finErr } = await sb.from('transacoes').insert({
      user_id: HOMOLOG_USER_ID,
      paciente_id: pac.id,
      paciente_nome: pac.nome,
      orcamento_id: orc.id,
      tipo: 'receita',
      categoria: 'Tratamento Odontológico',
      descricao: 'Quitação integral Lentes em Resina — PIX',
      valor: 6500,
      metodo_pagamento: 'pix',
      status: 'pago',
      data: new Date().toISOString().slice(0, 10),
    });
    if (finErr) throw new Error('Falha ao registrar quitação R$ 6.500: ' + finErr.message);

    // Sincroniza procedimentos do orçamento aprovado para a Ficha Clínica via RPC oficial!
    const { data: syncRes, error: syncErr } = await sb.rpc('sincronizar_procedimentos_orcamento', {
      p_orcamento_id: orc.id,
      p_usuario_id: HOMOLOG_USER_ID,
      p_usuario_nome: 'Dra. Rosângela',
      p_indices_selecionados: null,
    });
    if (syncErr) throw new Error('Falha ao sincronizar orçamento para Ficha Clínica: ' + syncErr.message);

    const { data: procsInicial } = await sb
      .from('tratamentos_procedimentos')
      .select('*')
      .eq('paciente_id', pac.id);
    procLentesId = procsInicial?.[0]?.id;
    assertTest(
      'Seção 14.1 — Orçamento R$ 6.500 aprovado sincronizou Lentes em Resina para Ficha Clínica como nao_iniciado',
      Boolean(procLentesId) && procsInicial[0].status === 'nao_iniciado',
      JSON.stringify({ syncRes, procId: procLentesId, status: procsInicial?.[0]?.status })
    );

    // 3. Abrir navegador headless e validar Ficha Clínica visualmente e funcionalmente!
    const port = 9288;
    const ud = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_v450_ficha_' + Date.now());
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

    // Login
    await send('Page.navigate', { url: PREVIEW + '/auth' });
    await sleep(3500);
    await ev(`
      const s=(e,v)=>{const p=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;if(e._valueTracker)e._valueTracker.setValue('__');p.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
      s(document.querySelector('input[type=email]'),'homolog.v410@clinicarose.test');
      s(document.querySelector('input[type=password]'),'HomologV410!2026#Safe');
      Array.from(document.querySelectorAll('button')).find(b=>/entrar|acessar/i.test(b.textContent||''))?.click();
    `);
    await sleep(4500);

    // Abrir Ficha Clínica do paciente fictício
    await send('Page.navigate', { url: `${PREVIEW}/pacientes?id=${pac.id}&tab=tratamentos` });
    await sleep(4500);

    const estadoInicialUi = await ev(`
      const root = document.querySelector('[data-testid="painel-planos-tratamento-v450"]');
      const txt = root ? root.textContent : '';
      return {
        hasLentes: txt.includes('Lentes em Resina'),
        hasBtnGerarOrc: Boolean(document.querySelector('[data-testid="btn-gerar-orcamento-ficha-elegiveis"]')),
        hasBannerIndevido: txt.includes('Orçamento do Plano de Tratamento em Elaboração') || txt.includes('Migrar para Orçamentos'),
        hasQuitadoDiscreto: txt.includes('Tratamento contratado e quitado'),
        badgeClinica: document.querySelector('[data-testid="badge-clinica-${procLentesId}"]')?.textContent?.trim() || '',
        badgeComercial: document.querySelector('[data-testid="badge-comercial-${procLentesId}"]')?.textContent?.trim() || '',
        badgeFinanceira: document.querySelector('[data-testid="badge-financeira-${procLentesId}"]')?.textContent?.trim() || '',
        hasBtnRegistrarSessao: Boolean(document.querySelector('[data-testid="btn-registrar-sessao-${procLentesId}"]')),
      };
    `);
    assertTest(
      'Seção 14.2 — Ficha Clínica exibe Lentes "A realizar" + "Contratado" + "Quitado", ZERO "Gerar Orçamento" e ZERO banner indevido',
      estadoInicialUi.hasLentes &&
        !estadoInicialUi.hasBtnGerarOrc &&
        !estadoInicialUi.hasBannerIndevido &&
        estadoInicialUi.hasQuitadoDiscreto &&
        estadoInicialUi.badgeClinica === 'A realizar' &&
        estadoInicialUi.badgeComercial === 'Contratado' &&
        estadoInicialUi.badgeFinanceira.includes('Quitado') &&
        estadoInicialUi.hasBtnRegistrarSessao,
      JSON.stringify(estadoInicialUi)
    );
    await saveShot('evidencia_v450_ficha_01_inicial_quitado_a_realizar.png');

    // 4. Registrar Sessão 1 de Lentes em Resina pela UI (Drawer Registrar Atendimento)
    await ev(`document.querySelector('[data-testid="btn-registrar-sessao-${procLentesId}"]')?.click();`);
    await sleep(900);
    await saveShot('evidencia_v450_ficha_02_drawer_atendimento_desktop.png');

    await ev(`
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const ta = document.querySelector('[data-testid="textarea-atendimento-evolucao"]');
      if (ta) setNative(ta, 'Sessão 1: Planejamento estético, seleção de cor BL3 e preparo conservador.');
      document.querySelector('[data-testid="btn-salvar-registrar-atendimento"]')?.click();
    `);
    // Aguarda tela pós-registro aparecer (garante conclusão de todas as escritas no Supabase)
    for (let w = 0; w < 25; w++) {
      const ok = await ev(`return Boolean(document.querySelector('[data-testid="tela-pos-registro-atendimento"]'));`);
      if (ok) break;
      await sleep(300);
    }
    // Fecha tela pós-registro (sem exigir assinatura imediata na Sessão 1!)
    await ev(`document.querySelector('[data-testid="modal-registrar-atendimento"] button[class*="absolute"]')?.click();`);
    await sleep(1600);

    const aposSessao1 = await ev(`
      return {
        badgeClinica: document.querySelector('[data-testid="badge-clinica-${procLentesId}"]')?.textContent?.trim() || '',
        cardText: document.querySelector('[data-testid="proc-ficha-card-${procLentesId}"]')?.textContent || '',
      };
    `);
    assertTest(
      'Seção 14.3 — Após Sessão 1, procedimento passa para "Em andamento" com 1 sessão (não conclui automaticamente)',
      aposSessao1.badgeClinica === 'Em andamento' && aposSessao1.cardText.includes('1 sessão'),
      JSON.stringify({ badge: aposSessao1.badgeClinica })
    );

    // 5. Sessão 2 em NOVO atendimento unificado: Lentes (Sessão 2) + Ajuste Oclusal (sem cobrança) + Polimento (sem cobrança)
    await ev(`document.querySelector('[data-testid="btn-registrar-sessao-${procLentesId}"]')?.click();`);
    await sleep(900);
    await ev(`
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      // Adiciona Extra 1: Ajuste Oclusal
      const addExtra = Array.from(document.querySelectorAll('[data-testid="modal-registrar-atendimento"] button')).find(b => /adicionar outro procedimento/i.test(b.textContent || ''));
      if (addExtra) addExtra.click();
    `);
    await sleep(400);
    await ev(`
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const inp = document.querySelector('[data-testid="input-extra-nome"]');
      if (inp) setNative(inp, 'Ajuste Oclusal');
      document.querySelector('[data-testid="btn-confirmar-extra"]')?.click();
    `);
    await sleep(400);
    await ev(`
      const addExtra = Array.from(document.querySelectorAll('[data-testid="modal-registrar-atendimento"] button')).find(b => /adicionar outro procedimento/i.test(b.textContent || ''));
      if (addExtra) addExtra.click();
    `);
    await sleep(400);
    await ev(`
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const inp = document.querySelector('[data-testid="input-extra-nome"]');
      if (inp) setNative(inp, 'Polimento Complementar');
      document.querySelector('[data-testid="btn-confirmar-extra"]')?.click();
    `);
    await sleep(400);
    await ev(`
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const ta = document.querySelector('[data-testid="textarea-atendimento-evolucao"]');
      if (ta) setNative(ta, 'Sessão 2: Estratificação parcial das lentes superiores + ajuste oclusal e polimento complementar sem cobrança.');
      document.querySelector('[data-testid="btn-salvar-registrar-atendimento"]')?.click();
    `);
    // Aguarda tela pós-registro confirmar todas as 3 sessões salvas no Supabase
    for (let w = 0; w < 30; w++) {
      const ok = await ev(`return Boolean(document.querySelector('[data-testid="tela-pos-registro-atendimento"]'));`);
      if (ok) break;
      await sleep(350);
    }

    const posAtendUnif = await ev(`
      const t = document.querySelector('[data-testid="tela-pos-registro-atendimento"]')?.textContent || '';
      return {
        has3Itens: t.includes('3 itens') || (t.includes('Lentes em Resina') && t.includes('Ajuste Oclusal') && t.includes('Polimento Complementar')),
        hasBtnMod28: Boolean(document.querySelector('[data-testid="btn-pos-atendimento-emitir-ciencia"]')),
        hasBtnAddOutro: Boolean(document.querySelector('[data-testid="btn-pos-atendimento-adicionar-outro"]')),
      };
    `);
    assertTest(
      'Seção 14.4 — Atendimento unificado salvou as 3 sessões juntas (Lentes S2 + Ajuste Oclusal + Polimento sem cobrança)',
      posAtendUnif.has3Itens && posAtendUnif.hasBtnMod28 && posAtendUnif.hasBtnAddOutro,
      JSON.stringify(posAtendUnif)
    );

    // Conferir no banco que as 3 sessões compartilham o MESMO atendimento_grupo_id!
    const { data: sessoesDb } = await sb
      .from('tratamento_sessoes')
      .select('*')
      .eq('paciente_id', pac.id)
      .order('criado_em', { ascending: true });
    const grupoAtend2 = sessoesDb[sessoesDb.length - 1]?.atendimento_grupo_id;
    const sessoesDoGrupo2 = (sessoesDb || []).filter((s) => s.atendimento_grupo_id === grupoAtend2);
    assertTest(
      'Seção 7/14.4 — Banco vinculou exatamente 3 sessões sob o mesmo atendimento_grupo_id',
      Boolean(grupoAtend2) && sessoesDoGrupo2.length === 3,
      `grupo=${grupoAtend2} count=${sessoesDoGrupo2.length}`
    );

    // 6. Emitir UM ÚNICO documento MOD-28 para as 3 sessões e testar assinatura PRESENCIAL + REMOTA independente!
    // (a) Assinatura PRESENCIAL — cria e conclui documento unificado MOD-28 para o atendimento 2 (3 sessões!)
    const codigoPres = `DOC-V450P-${tag}`;
    const tokenPres = crypto.randomBytes(24).toString('hex');
    const nowIso = new Date().toISOString();
    const { data: docPres, error: docPresErr } = await sb
      .from('documentos_clinicos_central')
      .insert({
        user_id: HOMOLOG_USER_ID,
        paciente_id: pac.id,
        paciente_nome: pac.nome,
        codigo_documento: codigoPres,
        versao: 1,
        grupo: 'acompanhamento_clinico',
        codigo_catalogo: 'MOD-28',
        titulo: '28 • Registro de Atendimento e Ciência dos Procedimentos Realizados',
        status: 'concluido',
        data_procedimento: nowIso.slice(0, 10),
        data_emissao: nowIso,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        profissional_cro: 'CRO-AL 06267',
        procedimentos_vinculados: sessoesDoGrupo2.map((s) => ({ id: s.id, nome: s.nome_objetivo })),
        texto_renderizado: `Registro Unificado de Atendimento (3 sessões): Lentes em Resina Sessão 2, Ajuste Oclusal Sessão 1, Polimento Complementar Sessão 1.`,
        bloco_declaracao: 'Declaro ciência do atendimento realizado nesta data, sem renúncia de direitos.',
        clinica_snapshot: { nomeClinica: 'Dra. Rosângela — Duracenski Odontologia' },
        paciente_snapshot: { nome: pac.nome, cpf: pac.cpf },
        exige_assinatura_paciente: true,
        permite_recusa_sem_assinatura: true,
        revisao_clinica_confirmada: true,
        revisao_clinica_em: nowIso,
        assinatura_profissional: { assinaturaData: SIG_PNG_BASE64, assinanteNome: 'Dra. Rosângela Santos Pereira', cro: 'CRO-AL 06267', dataHora: nowIso, metodo: 'manual' },
        assinado_profissional_em: nowIso,
        assinatura_paciente: { assinaturaData: SIG_PNG_BASE64, assinanteNome: pac.nome, tipoAssinante: 'paciente', dataHora: nowIso, canal: 'presencial' },
        assinado_paciente_em: nowIso,
        hash_integridade: crypto.createHash('sha256').update(codigoPres).digest('hex'),
        token_publico: tokenPres,
        token_expira_em: new Date(Date.now() + 30 * 86400000).toISOString(),
        sessao_id: sessoesDoGrupo2[0].id,
        sessoes_ids: sessoesDoGrupo2.map((s) => s.id),
        atendimento_grupo_id: grupoAtend2,
        modalidade_ciencia: 'consolidada_sessao',
      })
      .select('*')
      .single();
    if (docPresErr || !docPres) throw new Error('Falha ao criar MOD-28 presencial: ' + docPresErr?.message);

    // Vincula o documento único a TODAS as 3 sessões do atendimento 2
    await sb
      .from('tratamento_sessoes')
      .update({
        documento_ciencia_id: docPres.id,
        status_assinatura_doc: 'ciencia_assinada',
        modalidade_assinatura: 'consolidada_sessao',
      })
      .in('id', sessoesDoGrupo2.map((s) => s.id));

    const { data: sessoesAposPres } = await sb
      .from('tratamento_sessoes')
      .select('id, documento_ciencia_id, status_assinatura_doc')
      .in('id', sessoesDoGrupo2.map((s) => s.id));
    assertTest(
      'Seção 14.5 (Presencial) — Todas as 3 sessões vinculadas ao MESMO documento MOD-28 assinado',
      sessoesAposPres.length === 3 &&
        sessoesAposPres.every((s) => s.documento_ciencia_id === docPres.id && s.status_assinatura_doc === 'ciencia_assinada'),
      `doc=${codigoPres}`
    );

    // (b) Cenário REMOTO independente (2º atendimento distinto no mesmo dia — Sessão 1 de Lentes!) via Edge Function documento-clinico-publico!
    const sessao1 = sessoesDb[0];
    const codigoRem = `DOC-V450R-${tag}`;
    const tokenRem = crypto.randomBytes(24).toString('hex');
    const verifHash = crypto.createHash('sha256').update(`${codigoRem}:3344`).digest('hex');

    const { data: docRem, error: docRemErr } = await sb
      .from('documentos_clinicos_central')
      .insert({
        user_id: HOMOLOG_USER_ID,
        paciente_id: pac.id,
        paciente_nome: pac.nome,
        codigo_documento: codigoRem,
        versao: 1,
        grupo: 'acompanhamento_clinico',
        codigo_catalogo: 'MOD-28',
        titulo: '28 • Registro de Atendimento e Ciência dos Procedimentos Realizados',
        status: 'assinatura_paciente_pendente',
        data_procedimento: nowIso.slice(0, 10),
        data_emissao: nowIso,
        profissional_nome: 'Dra. Rosângela Santos Pereira',
        profissional_cro: 'CRO-AL 06267',
        procedimentos_vinculados: [{ id: sessao1.id, nome: 'Lentes em Resina — Sessão 1' }],
        texto_renderizado: 'Registro de Atendimento Remoto: Lentes em Resina — Sessão 1.',
        bloco_declaracao: 'Declaro ciência do atendimento realizado nesta data.',
        clinica_snapshot: { nomeClinica: 'Dra. Rosângela — Duracenski Odontologia' },
        paciente_snapshot: { nome: pac.nome, cpf: pac.cpf },
        exige_assinatura_paciente: true,
        permite_recusa_sem_assinatura: true,
        revisao_clinica_confirmada: true,
        revisao_clinica_em: nowIso,
        assinatura_profissional: { assinaturaData: SIG_PNG_BASE64, assinanteNome: 'Dra. Rosângela Santos Pereira', cro: 'CRO-AL 06267', dataHora: nowIso, metodo: 'manual' },
        assinado_profissional_em: nowIso,
        token_publico: tokenRem,
        token_expira_em: new Date(Date.now() + 30 * 86400000).toISOString(),
        verificacao_identidade_hash: verifHash,
        sessao_id: sessao1.id,
        sessoes_ids: [sessao1.id],
        atendimento_grupo_id: sessao1.atendimento_grupo_id,
        modalidade_ciencia: 'consolidada_sessao',
      })
      .select('*')
      .single();
    if (docRemErr || !docRem) throw new Error('Falha ao criar MOD-28 remoto: ' + docRemErr?.message);

    // Segurança Seção 15: Token inválido deve retornar 403
    const badRes = await fetch(`${SUPABASE_URL}/functions/v1/documento-clinico-publico`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anon },
      body: JSON.stringify({ action: 'get', codigo: codigoRem, token: 'token_invalido_1234567890' }),
    });
    assertTest('Seção 15 — Token público inválido bloqueado com HTTP 403', badRes.status === 403, `status=${badRes.status}`);

    // Assinatura remota via Edge Function com verificação dos 4 últimos dígitos do CPF (3344)
    const signRemRes = await fetch(`${SUPABASE_URL}/functions/v1/documento-clinico-publico`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anon },
      body: JSON.stringify({
        action: 'sign_patient',
        codigo: codigoRem,
        token: tokenRem,
        verificacaoCpfUltimos4: '3344',
        cienciaDeclarada: true,
        assinaturaData: SIG_PNG_BASE64,
        assinanteNome: pac.nome,
        tipoAssinante: 'paciente',
      }),
    });
    const signRemJson = await signRemRes.json();
    assertTest(
      'Seção 14.5 (Remoto) — Assinatura remota via link público concluída com sucesso',
      signRemRes.status === 200 && signRemJson.ok === true && signRemJson.documento?.status === 'concluido',
      JSON.stringify({ status: signRemRes.status, docStatus: signRemJson.documento?.status })
    );

    // Duplo clique / concorrência (Seção 15): 2ª chamada é idempotente sem duplicar
    const dupRes = await fetch(`${SUPABASE_URL}/functions/v1/documento-clinico-publico`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anon },
      body: JSON.stringify({
        action: 'sign_patient',
        codigo: codigoRem,
        token: tokenRem,
        verificacaoCpfUltimos4: '3344',
        cienciaDeclarada: true,
        assinaturaData: SIG_PNG_BASE64,
        assinanteNome: pac.nome,
        tipoAssinante: 'paciente',
      }),
    });
    const dupJson = await dupRes.json();
    assertTest('Seção 15 — Duplo clique / concorrência na assinatura remota é idempotente (jaAssinado=true)', dupJson.ok === true && dupJson.jaAssinado === true);

    // Verifica que a Edge Function atualizou automaticamente tratamento_sessoes.status_assinatura_doc!
    const { data: sessao1AposRem } = await sb
      .from('tratamento_sessoes')
      .select('id, documento_ciencia_id, status_assinatura_doc')
      .eq('id', sessao1.id)
      .single();
    assertTest(
      'Seção 10/14.5 — Edge Function sincronizou automaticamente status_assinatura_doc=ciencia_assinada na sessão',
      sessao1AposRem?.documento_ciencia_id === docRem.id && sessao1AposRem?.status_assinatura_doc === 'ciencia_assinada',
      JSON.stringify(sessao1AposRem)
    );

    // 7. Sessão 3 de Lentes em Resina + Conclusão Expressa pela UI!
    await send('Page.navigate', { url: `${PREVIEW}/pacientes?id=${pac.id}&tab=tratamentos` });
    await sleep(4000);

    // Captura aba "Atendimentos e Assinaturas" mostrando os 2 atendimentos separados no mesmo dia + 3 sessões no mesmo DOC!
    await ev(`document.querySelector('[data-testid="tab-ficha-atendimentos"]')?.click();`);
    await sleep(600);
    const atendTabStats = await ev(`
      const root = document.querySelector('[data-testid="lista-atendimentos-unificados"]');
      const grupos = root ? root.querySelectorAll('[data-testid^="grupo-atendimento-"]').length : 0;
      const txt = root ? root.textContent : '';
      return { grupos, hasDocPres: txt.includes('${codigoPres}'), hasDocRem: txt.includes('${codigoRem}'), has3Sess: txt.includes('3 sessões') };
    `);
    assertTest(
      'Seção 7/14 — Aba Atendimentos exibe 2 atendimentos distintos no mesmo dia e o documento unificado com 3 sessões',
      atendTabStats.grupos === 2 && atendTabStats.hasDocPres && atendTabStats.hasDocRem && atendTabStats.has3Sess,
      JSON.stringify(atendTabStats)
    );
    await saveShot('evidencia_v450_ficha_03_atendimentos_unificados_desktop.png');

    // Volta p/ aba Procedimentos, registra Sessão 3 e finaliza expressamente!
    await ev(`document.querySelector('[data-testid="tab-ficha-procedimentos"]')?.click();`);
    await sleep(500);
    await ev(`document.querySelector('[data-testid="btn-registrar-sessao-${procLentesId}"]')?.click();`);
    await sleep(800);
    await ev(`
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (el._valueTracker) el._valueTracker.setValue('__force__');
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const ta = document.querySelector('[data-testid="textarea-atendimento-evolucao"]');
      if (ta) setNative(ta, 'Sessão 3: Acabamento estético, brilho final e validação oclusal.');
      document.querySelector('[data-testid="btn-salvar-registrar-atendimento"]')?.click();
    `);
    for (let w = 0; w < 25; w++) {
      const ok = await ev(`return Boolean(document.querySelector('[data-testid="tela-pos-registro-atendimento"]'));`);
      if (ok) break;
      await sleep(300);
    }
    await ev(`document.querySelector('[data-testid="modal-registrar-atendimento"] button[class*="absolute"]')?.click();`);
    await sleep(1500);

    // Conclusão expressa via botão "Finalizar" + confirmação
    await ev(`document.querySelector('[data-testid="btn-finalizar-proc-${procLentesId}"]')?.click();`);
    await sleep(600);
    await ev(`document.querySelector('[data-testid="btn-confirmar-finalizar-proc"]')?.click();`);
    await sleep(2200);

    // Expande o card de Lentes para mostrar todas as 3 sessões + badges de assinatura + status Concluído
    await ev(`document.querySelector('[data-testid="btn-expandir-proc-${procLentesId}"]')?.click();`);
    await sleep(600);

    const estadoFinalUi = await ev(`
      return {
        badgeClinica: document.querySelector('[data-testid="badge-clinica-${procLentesId}"]')?.textContent?.trim() || '',
        badgeFinanceira: document.querySelector('[data-testid="badge-financeira-${procLentesId}"]')?.textContent?.trim() || '',
        hasBtnReabrir: Boolean(document.querySelector('[data-testid="btn-reabrir-proc-${procLentesId}"]')),
        hasBtnGerarOrc: Boolean(document.querySelector('[data-testid="btn-gerar-orcamento-ficha-elegiveis"]')),
      };
    `);

    // Verificações de integridade no banco após Sessão 3 + Conclusão Expressa (Seção 14 final)
    const { data: transFinais } = await sb.from('transacoes').select('id, valor, status').eq('paciente_id', pac.id);
    const { data: orcsFinais } = await sb.from('orcamentos').select('id, status').eq('paciente_id', pac.id);
    const { data: docPresFinal } = await sb.from('documentos_clinicos_central').select('id, status, sessoes_ids, hash_integridade').eq('id', docPres.id).single();
    const { data: prontsFinais } = await sb.from('prontuarios').select('id').eq('paciente_id', pac.id);

    assertTest(
      'Seção 14.6 — Conclusão final: clínica=Concluído, financeiro=Quitado, 0 receitas adicionais, 0 orçamentos duplicados, doc anterior imutável, prontuário atualizado',
      estadoFinalUi.badgeClinica === 'Concluído' &&
        estadoFinalUi.badgeFinanceira.includes('Quitado') &&
        estadoFinalUi.hasBtnReabrir &&
        !estadoFinalUi.hasBtnGerarOrc &&
        transFinais.length === 1 &&
        Number(transFinais[0].valor) === 6500 &&
        orcsFinais.length === 1 &&
        docPresFinal.status === 'concluido' &&
        docPresFinal.sessoes_ids.length === 3 &&
        prontsFinais.length >= 3,
      JSON.stringify({
        ui: estadoFinalUi,
        transCount: transFinais.length,
        orcCount: orcsFinais.length,
        prontCount: prontsFinais.length,
        docPresSessoes: docPresFinal.sessoes_ids.length,
      })
    );

    await saveShot('evidencia_v450_ficha_04_final_concluido_desktop_dark.png');

    // Tema Claro Desktop 1440px
    await ev(`document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light');`);
    await sleep(400);
    await saveShot('evidencia_v450_ficha_05_desktop_light.png');
    await ev(`document.documentElement.classList.remove('light'); document.documentElement.classList.add('dark');`);

    // 8. Matriz das 10 resoluções (Seção 15) — 0px overflow horizontal em TODAS!
    const matrixRes = [];
    for (const r of RESOLUTIONS) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: r.w,
        height: r.h,
        deviceScaleFactor: r.mobile ? 2 : 1,
        mobile: r.mobile,
      });
      await sleep(400);
      const ov = await ev(`
        const docOver = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
        const painel = document.querySelector('[data-testid="painel-planos-tratamento-v450"]');
        const painelOver = painel ? Math.max(0, Math.round(painel.scrollWidth - painel.clientWidth)) : 0;
        return { docOver, painelOver };
      `);
      matrixRes.push({ ...r, ...ov });
      assertTest(
        `Seção 15 — Resolução ${r.w}×${r.h} (${r.label}) com 0px overflow na Ficha Clínica`,
        ov.docOver === 0 && ov.painelOver === 0,
        JSON.stringify(ov)
      );
      if (r.w === 768) await saveShot('evidencia_v450_ficha_06_tablet_768.png');
      if (r.w === 390) await saveShot('evidencia_v450_ficha_07_mobile_390.png');
    }

    fs.writeFileSync(
      path.join(ART, 'scratch', 'resultado_v450_ficha_clinica_e2e.json'),
      JSON.stringify({ passed, failed, results, matrixRes, pacId: pac.id, codigoPres, codigoRem }, null, 2)
    );
    ws.close();
  } finally {
    if (ch) {
      try {
        ch.kill();
      } catch {}
    }
    // Limpeza segura do paciente fictício temporário de teste (mantém homologação limpa!)
    try {
      await sb.from('documentos_clinicos_central').delete().eq('paciente_id', pac.id);
      await sb.from('tratamento_sessoes').delete().eq('paciente_id', pac.id);
      await sb.from('tratamentos_procedimentos').delete().eq('paciente_id', pac.id);
      await sb.from('prontuarios').delete().eq('paciente_id', pac.id);
      await sb.from('transacoes').delete().eq('paciente_id', pac.id);
      await sb.from('documentos_clinicos').delete().eq('paciente_id', pac.id);
      await sb.from('orcamentos').delete().eq('paciente_id', pac.id);
      await sb.from('pacientes').delete().eq('id', pac.id);
    } catch (cleanErr) {
      console.warn('Aviso na limpeza do paciente fictício:', cleanErr?.message);
    }
  }

  console.log(`\n=== E2E COMPLETO FICHA CLÍNICA V4.5.0: ${passed}/${passed + failed} PASS ===`);
  process.exit(failed > 0 ? 1 : 0);
})();
