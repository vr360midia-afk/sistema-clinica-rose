/**
 * SUÍTE #29 — PENDÊNCIA 001: CADASTRO RÁPIDO E INTELIGENTE DE PACIENTES (HOMOLOGAÇÃO)
 *
 * Valida:
 *  - Parte 1 (Unitária determinística): 14 cenários completos cobrindo parser flexível,
 *    CPF, datas/idade, e-mail, CEP, duplicidade, proteção de sobrescrita, não-invenção,
 *    integração clínica (relato do paciente sem anamnese assinada) e segurança/zero-log PII.
 *  - Parte 2 (E2E real em navegador isolado quando PREVIEW_URL definido): 4 cenários
 *    completos no Desktop (1440px), iPhone (390px), Android (360px) e iPad (768px),
 *    confirmando 0px overflow, 0 requisições à produção e 0 chamadas de IA externa.
 */

const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const PREVIEW_URL = (process.env.PREVIEW_URL || '').replace(/\/+$/, '');
const PROD_REF = 'skonxcdojbkbfnfemayz';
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
const engine = loadTsModule(path.resolve('src/utils/cadastroInteligenteWhatsappEngine.ts'), {
  './dateMaceio': dateMaceio,
});

const ORIGENS_PADRAO = [
  { id: 'indicacao', label: 'Indicação' },
  { id: 'google', label: 'Google' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'site', label: 'Site' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'panfleto', label: 'Panfleto' },
  { id: 'outros', label: 'Outros' },
];

async function runUnitTests() {
  console.log('\n--- PARTE 1: TESTES UNITÁRIOS DO MOTOR DETERMINÍSTICO ---');

  // 1. Mensagem exata do modelo atual da clínica com emojis + endereço multilinha + CEP
  const msgModelo = `
📝 Nome completo: Maria Clara Oliveira Santos
🪪 CPF: 52998224725
🎂 Data de nascimento: 15/03/1992
📧 E-mail: Maria.Clara@Exemplo.com
📍 Endereço completo: Rua José Freire Moura, 145
Apto 302 - Ponta Verde
Maceió - AL
CEP 57035-120
🦷 Quando foi sua última visita ao dentista?: Há cerca de 8 meses para profilaxia
  `;
  const r1 = engine.interpretarTextoCadastroWhatsapp(msgModelo, {
    origensDisponiveis: ORIGENS_PADRAO,
    hojeIsoOverride: '2026-12-20',
  });
  check(
    1,
    'Modelo oficial da clínica (emojis + endereço multilinha + CEP + última visita)',
    r1.campos.nome === 'Maria Clara Oliveira Santos' &&
      r1.campos.cpf === '529.982.247-25' &&
      r1.campos.dataNascimento === '15/03/1992' &&
      r1.idadeCalculada === 34 &&
      r1.campos.email === 'maria.clara@exemplo.com' &&
      r1.campos.endereco.includes('Rua José Freire Moura, 145') &&
      r1.campos.endereco.includes('Ponta Verde') &&
      r1.cepIdentificado === '57035-120' &&
      r1.campos.ultimaConsulta === 'Há cerca de 8 meses para profilaxia' &&
      r1.possuiUltimaVisitaRelatada === true,
    `idade=${r1.idadeCalculada}, cep=${r1.cepIdentificado}`
  );

  // 2. Ordem invertida, sem emojis, maiúsculas/minúsculas, pontuação variada e negrito WhatsApp
  const msgFlexivel = `
*E-MAIL* - JOAO.PEDRO@TESTE.COM.BR
ULTIMA CONSULTA = Faz uns 2 anos
cpf 11144477735
NASCIMENTO: 05 de agosto de 1988
*Nome:* João Pedro Almeida
zap: +55 (82) 9 9988-7766
  `;
  const r2 = engine.interpretarTextoCadastroWhatsapp(msgFlexivel, {
    origensDisponiveis: ORIGENS_PADRAO,
    hojeIsoOverride: '2026-12-20',
  });
  check(
    2,
    'Reconhecimento flexível (ordem invertida, sem emojis, negrito WhatsApp, data por extenso)',
    r2.campos.nome === 'João Pedro Almeida' &&
      r2.campos.cpf === '111.444.777-35' &&
      r2.campos.dataNascimento === '05/08/1988' &&
      r2.idadeCalculada === 38 &&
      r2.campos.email === 'joao.pedro@teste.com.br' &&
      r2.campos.telefone === '(82) 99988-7766' &&
      r2.campos.ultimaConsulta === 'Faz uns 2 anos'
  );

  // 3. Valores na linha seguinte ao rótulo
  const msgQuebraLinha = `
📝 Nome completo:
Ana Beatriz Costa
🪪 CPF:
529.982.247-25
🎂 Data de nascimento:
20/12/2000
  `;
  const r3 = engine.interpretarTextoCadastroWhatsapp(msgQuebraLinha, {
    origensDisponiveis: ORIGENS_PADRAO,
    hojeIsoOverride: '2026-12-20',
  });
  check(
    3,
    'Valores informados na linha seguinte ao rótulo + cálculo de idade exata no aniversário',
    r3.campos.nome === 'Ana Beatriz Costa' &&
      r3.campos.cpf === '529.982.247-25' &&
      r3.campos.dataNascimento === '20/12/2000' &&
      r3.idadeCalculada === 26
  );

  // 4. Todos os campos complementares extras (RG, profissão, estado civil, CEP, origem, convênio, alergias, medicamentos)
  const msgCompleta = `
Nome completo: Carlos Eduardo Lima
Telefone: 82988112233
RG: 2001001234-5 SSP/AL
Profissão: Engenheiro Civil
Estado civil: Casado
CEP: 57036250
Origem: Vim pelo Instagram
Convênio: Unimed
Alergias: Dipirona
Medicamentos: Losartana 50mg
Observações: Interesse em lentes em resina
  `;
  const r4 = engine.interpretarTextoCadastroWhatsapp(msgCompleta, {
    origensDisponiveis: ORIGENS_PADRAO,
  });
  check(
    4,
    'Campos extras (RG, profissão, estado civil, CEP, telefone, origem, convênio, alergias, medicamentos, obs)',
    r4.campos.rg === '2001001234-5 SSP/AL' &&
      r4.campos.profissao === 'Engenheiro Civil' &&
      r4.campos.estadoCivil === 'casado' &&
      r4.campos.cep === '57036-250' &&
      r4.campos.telefone === '(82) 98811-2233' &&
      r4.campos.origemLead === 'instagram' &&
      r4.campos.convenio === 'unimed' &&
      r4.campos.alergias === 'Dipirona' &&
      r4.campos.medicamentos === 'Losartana 50mg' &&
      r4.campos.observacoes === 'Interesse em lentes em resina'
  );

  // 5. Mensagem copiada diretamente do WhatsApp com timestamp e remetente no cabeçalho
  const msgCopiadaWpp = `
[14:32, 20/12/2026] +55 82 99123-4567: Oi boa tarde! Seguem meus dados:
[14:33, 20/12/2026] +55 82 99123-4567: Nome: Fernanda Souza Melo
[14:33, 20/12/2026] +55 82 99123-4567: Email: fernanda.melo@gmail.com
[14:34, 20/12/2026] +55 82 99123-4567: Obrigada!
  `;
  const r5 = engine.interpretarTextoCadastroWhatsapp(msgCopiadaWpp, {
    origensDisponiveis: ORIGENS_PADRAO,
  });
  check(
    5,
    'Mensagem copiada do WhatsApp (timestamps, saudações ignoradas, fallback de telefone do cabeçalho)',
    r5.campos.nome === 'Fernanda Souza Melo' &&
      r5.campos.email === 'fernanda.melo@gmail.com' &&
      r5.campos.telefone === '(82) 99123-4567' &&
      r5.alertas.length === 0
  );

  // 6. Texto livre sem rótulos + trecho ambíguo destacado sem inventar
  const msgSemRotulos = `
Mariana Ferreira Rocha
111.444.777-35
10/05/1995
mariana.rocha@uol.com.br
(82) 99654-3210
Rua Engenheiro Mário de Gusmão, 400 - Ponta Verde
Prefiro horário pela manhã
  `;
  const r6 = engine.interpretarTextoCadastroWhatsapp(msgSemRotulos, {
    origensDisponiveis: ORIGENS_PADRAO,
    hojeIsoOverride: '2026-12-20',
  });
  check(
    6,
    'Texto livre sem rótulos + trecho não classificado destacado em alertas (sem perder nem inventar)',
    r6.campos.nome === 'Mariana Ferreira Rocha' &&
      r6.campos.cpf === '111.444.777-35' &&
      r6.campos.dataNascimento === '10/05/1995' &&
      r6.campos.email === 'mariana.rocha@uol.com.br' &&
      r6.campos.telefone === '(82) 99654-3210' &&
      r6.campos.endereco.includes('Rua Engenheiro Mário de Gusmão') &&
      r6.alertas.some((a) => a.tipo === 'nao_classificado' && a.valorBruto.includes('horário pela manhã'))
  );

  // 7. Validação estrita de CPF (dígito verificador inválido e sequência repetida rejeitados)
  const r7 = engine.interpretarTextoCadastroWhatsapp('CPF: 123.456.789-00\nNome: Teste Silva', {
    origensDisponiveis: ORIGENS_PADRAO,
  });
  const cpfRep = engine.validarCpf('111.111.111-11');
  check(
    7,
    'Validação oficial de CPF bloqueia dígito verificador inválido e sequência repetida',
    !r7.campos.cpf &&
      r7.alertas.some((a) => a.campo === 'cpf' && a.tipo === 'invalido') &&
      cpfRep.valido === false
  );

  // 8. Validação estrita de data de nascimento (rejeita 31/02/1990 e data futura)
  const dtInexistente = engine.parsearDataNascimentoInteligente('31/02/1990', '2026-12-20');
  const dtFutura = engine.parsearDataNascimentoInteligente('15/03/2035', '2026-12-20');
  const dtIso = engine.parsearDataNascimentoInteligente('1991-11-22', '2026-12-20');
  check(
    8,
    'Validação estrita de data de nascimento (rejeita 31/02 e data futura; aceita ISO + calcula idade)',
    !dtInexistente.valida && !dtFutura.valida && dtIso.valida && dtIso.dataFormatadaBr === '22/11/1991' && dtIso.idade === 35
  );

  // 9. Validação de e-mail inválido gera alerta e não preenche como válido
  const r9 = engine.interpretarTextoCadastroWhatsapp('E-mail: maria@@sem-dominio', {
    origensDisponiveis: ORIGENS_PADRAO,
  });
  check(
    9,
    'E-mail malformado é sinalizado como alerta e não preenchido como válido',
    !r9.campos.email && r9.alertas.some((a) => a.campo === 'email' && a.tipo === 'invalido')
  );

  // 10. Detecção de possíveis pacientes duplicados (CPF, telefone, e-mail, nome)
  const basePacientes = [
    { id: 'p1', nome: 'Maria Clara Oliveira Santos', cpf: '529.982.247-25', telefone: '(82) 99988-7766', email: 'maria@ex.com', status: 'Ativo' },
    { id: 'p2', nome: 'Roberto Carlos Pereira', cpf: '111.444.777-35', telefone: '(82) 98800-1122', email: 'roberto@ex.com', status: 'Ativo' },
  ];
  const dupsCpfTel = engine.detectarPossiveisDuplicados(
    { nome: 'Maria Clara Oliveira Santos', cpf: '52998224725', telefone: '82999887766' },
    basePacientes
  );
  const dupsIgnoraProprio = engine.detectarPossiveisDuplicados(
    { nome: 'Maria Clara Oliveira Santos', cpf: '52998224725' },
    basePacientes,
    'p1'
  );
  check(
    10,
    'Detecção de possíveis pacientes duplicados por CPF/telefone/nome (e exclusão do próprio ID na edição)',
    dupsCpfTel.length === 1 &&
      dupsCpfTel[0].pacienteId === 'p1' &&
      dupsCpfTel[0].motivos.includes('CPF idêntico') &&
      dupsCpfTel[0].motivos.includes('Telefone/WhatsApp idêntico') &&
      dupsIgnoraProprio.length === 0
  );

  // 11. Proteção contra sobrescrita sem confirmação
  const plano = engine.calcularPlanoAplicacaoImportacao(
    { nome: 'Nome Já Digitado', telefone: '(82) 99988-7766', email: '' },
    { nome: 'Outro Nome WhatsApp', telefone: '(82) 99988-7766', email: 'novo@email.com', cpf: '529.982.247-25' }
  );
  check(
    11,
    'Proteção contra sobrescrita: aplica apenas vazios, retém divergentes em conflitos, ignora iguais',
    plano.aplicarDireto.email === 'novo@email.com' &&
      plano.aplicarDireto.cpf === '529.982.247-25' &&
      !plano.aplicarDireto.nome &&
      plano.conflitos.length === 1 &&
      plano.conflitos[0].campo === 'nome' &&
      plano.jaIguais.includes('telefone')
  );

  // 12. Não inventa informações ausentes
  const r12 = engine.interpretarTextoCadastroWhatsapp('Nome: Lucas Mendes\nTelefone: 82999112233');
  check(
    12,
    'Não inventa dados ausentes e lista campos faltantes com transparência',
    r12.campos.nome === 'Lucas Mendes' &&
      r12.campos.telefone === '(82) 99911-2233' &&
      !r12.campos.cpf &&
      !r12.campos.email &&
      !r12.campos.endereco &&
      r12.ausentes.includes('cpf') &&
      r12.ausentes.includes('email') &&
      r12.ausentes.includes('ultimaConsulta')
  );

  // 13. Integração clínica segura (relato do paciente sem duplicar e sem anamnese assinada)
  const hist1 = engine.integrarUltimaVisitaRelatadaNoHistorico('Hipertensão controlada', 'Há 1 ano');
  const hist2 = engine.integrarUltimaVisitaRelatadaNoHistorico(hist1, 'Há 6 meses');
  const ocorrenciasPrefixo = (hist2.match(/Relatado pelo paciente/g) || []).length;
  check(
    13,
    'Integração clínica vincula última visita como relato do paciente (não confirmado) sem duplicar',
    hist1.includes(engine.PREFIXO_ULTIMA_VISITA_RELATADA) &&
      hist1.includes('Hipertensão controlada') &&
      hist2.includes('Há 6 meses') &&
      !hist2.includes('Há 1 ano') &&
      ocorrenciasPrefixo === 1
  );

  // 14. Segurança: 100% determinístico local (zero IA externa) e zero log de PII/WhatsApp
  const engineSrc = fs.readFileSync('src/utils/cadastroInteligenteWhatsappEngine.ts', 'utf8');
  const cardSrc = fs.readFileSync('src/components/pacientes/ImportarDadosWhatsappCard.tsx', 'utf8');
  const formSrc = fs.readFileSync('src/components/pacientes/PatientForm.tsx', 'utf8');
  const semIaExterna = !/openai|gemini|anthropic|chatgpt-ia|fetch\(/i.test(engineSrc);
  const semLogPii = !/console\.log\(/.test(formSrc) && !/console\.log\(/.test(cardSrc) && !/console\.log\(/.test(engineSrc);
  const semAnamneseAuto = !/addAnamnese|signAnamnese/.test(formSrc) && !/addAnamnese|signAnamnese/.test(cardSrc);
  check(
    14,
    'Segurança & LGPD: 0 chamadas externas de IA, 0 console.log de PII/WhatsApp e 0 anamnese assinada automática',
    semIaExterna && semLogPii && semAnamneseAuto
  );
}

async function runE2ETests() {
  if (!PREVIEW_URL) {
    console.log('\n--- PARTE 2: E2E ONLINE PULADA (PREVIEW_URL não definido) ---');
    return;
  }

  console.log(`\n--- PARTE 2: E2E NAVEGADOR ISOLADO (${PREVIEW_URL}) ---`);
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
  let iaExternalCalls = 0;

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    page.on('request', (req) => {
      const u = req.url();
      if (u.includes(PROD_REF)) prodLeaks++;
      if (/openai\.com|generativelanguage\.googleapis\.com|anthropic\.com/i.test(u)) iaExternalCalls++;
    });

    // Login em homologação
    await page.goto(`${PREVIEW_URL}/auth`, { waitUntil: 'networkidle2', timeout: 45000 });
    await page.waitForSelector('input[type="email"]', { timeout: 25000 });
    await page.type('input[type="email"]', LOGIN);
    await page.type('input[type="password"]', PASS);
    await page.click('button[type="submit"]');
    await page.waitForFunction(() => !location.pathname.includes('/auth'), { timeout: 30000 });
    await sleep(1500);

    // Abrir /pacientes e clicar em Novo Paciente
    await page.goto(`${PREVIEW_URL}/pacientes`, { waitUntil: 'networkidle2', timeout: 45000 });
    await sleep(1800);
    const abriuNovo = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const novo = btns.find((b) => /Novo Paciente/i.test(b.textContent || ''));
      if (novo) {
        novo.click();
        return true;
      }
      return false;
    });
    await page.waitForSelector('[data-testid="card-importar-whatsapp"]', { timeout: 20000 });
    await sleep(600);

    // 15. Estado inicial simplificado (complementares recolhidas por padrão + botão Cadastrar Paciente)
    const estadoInicial = await page.evaluate(() => ({
      temNome: Boolean(document.querySelector('#nome')),
      temTelefone: Boolean(document.querySelector('#telefone')),
      temCardWhatsapp: Boolean(document.querySelector('[data-testid="card-importar-whatsapp"]')),
      temBotaoIdentificar: Boolean(document.querySelector('[data-testid="btn-identificar-preencher-whatsapp"]')),
      complementaresRecolhidas: !document.querySelector('[data-testid="secao-informacoes-complementares"]'),
      btnCadastrarTexto: document.querySelector('[data-testid="btn-cadastrar-paciente"]')?.textContent?.trim() || '',
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
    }));
    check(
      15,
      'E2E Desktop: Novo Paciente apresenta apenas essenciais + Importar WhatsApp + complementares recolhidas',
      abriuNovo &&
        estadoInicial.temNome &&
        estadoInicial.temTelefone &&
        estadoInicial.temCardWhatsapp &&
        estadoInicial.temBotaoIdentificar &&
        estadoInicial.complementaresRecolhidas &&
        /Cadastrar Paciente/i.test(estadoInicial.btnCadastrarTexto) &&
        estadoInicial.overflowX <= 1,
      JSON.stringify(estadoInicial)
    );

    // 16. Colar mensagem do WhatsApp e clicar em Identificar e Preencher Dados (SEM salvar automaticamente!)
    const msgTeste = [
      '📝 Nome completo: Juliana Fictícia Teste Pendencia',
      '🪪 CPF: 529.982.247-25',
      '🎂 Data de nascimento: 15/03/1992',
      '📧 E-mail: juliana.ficticia@teste.com',
      '📱 Telefone: (82) 99911-2233',
      '📍 Endereço completo: Rua José Freire Moura, 145',
      'Ponta Verde, Maceió - AL',
      'CEP 57035-120',
      '🦷 Quando foi sua última visita ao dentista?: Há 6 meses para limpeza',
    ].join('\n');

    await page.click('[data-testid="textarea-importar-whatsapp"]');
    await page.evaluate((txt) => {
      const el = document.querySelector('[data-testid="textarea-importar-whatsapp"]');
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      nativeSetter.call(el, txt);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, msgTeste);
    await sleep(300);
    await page.click('[data-testid="btn-identificar-preencher-whatsapp"]');
    await sleep(900);

    const aposImport = await page.evaluate(() => ({
      nome: document.querySelector('#nome')?.value || '',
      telefone: document.querySelector('#telefone')?.value || '',
      cpf: document.querySelector('#cpf')?.value || '',
      dataNascimento: document.querySelector('#dataNascimento')?.value || '',
      email: document.querySelector('#email')?.value || '',
      endereco: document.querySelector('#endereco')?.value || '',
      ultimaConsulta: document.querySelector('#ultimaConsulta')?.value || '',
      temResumo: Boolean(document.querySelector('[data-testid="resumo-importacao-whatsapp"]')),
      temAvisoClinico: Boolean(document.querySelector('[data-testid="aviso-integracao-clinica-relato"]')),
      temBtnViaCep: Boolean(document.querySelector('[data-testid="btn-viacep-importacao-whatsapp"]')),
      aindaNoFormulario: Boolean(document.querySelector('[data-testid="btn-cadastrar-paciente"]')),
    }));
    check(
      16,
      'E2E Importação WhatsApp: preenche todos os campos, exibe resumo + aviso clínico + botão ViaCEP e NÃO salva automaticamente',
      aposImport.nome === 'Juliana Fictícia Teste Pendencia' &&
        aposImport.telefone === '(82) 99911-2233' &&
        aposImport.cpf === '529.982.247-25' &&
        aposImport.dataNascimento === '15/03/1992' &&
        aposImport.email === 'juliana.ficticia@teste.com' &&
        aposImport.endereco.includes('Rua José Freire Moura, 145') &&
        aposImport.ultimaConsulta === 'Há 6 meses para limpeza' &&
        aposImport.temResumo &&
        aposImport.temAvisoClinico &&
        aposImport.temBtnViaCep &&
        aposImport.aindaNoFormulario
    );

    // 17. Proteção contra sobrescrita ao vivo: nova colagem com outro nome NÃO sobrescreve automaticamente
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="textarea-importar-whatsapp"]');
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      nativeSetter.call(el, 'Nome completo: Outro Nome Diferente\nProfissão: Arquiteta');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await sleep(200);
    await page.click('[data-testid="btn-identificar-preencher-whatsapp"]');
    await sleep(600);

    const checkConflito = await page.evaluate(() => ({
      nomePreservado: document.querySelector('#nome')?.value || '',
      profissaoPreenchida: document.querySelector('#profissao')?.value || '',
      temPainelConflitos: Boolean(document.querySelector('[data-testid="painel-conflitos-sobrescrita"]')),
    }));
    check(
      17,
      'E2E Proteção contra sobrescrita: preserva Nome existente, preenche Profissão vazia e exige confirmação',
      checkConflito.nomePreservado === 'Juliana Fictícia Teste Pendencia' &&
        checkConflito.profissaoPreenchida === 'Arquiteta' &&
        checkConflito.temPainelConflitos,
      JSON.stringify(checkConflito)
    );

    // 18. Responsividade multi-dispositivo (iPhone 390px, Android 360px, iPad 768px) + 0 leaks
    const viewports = [
      { nome: 'Android-360', width: 360, height: 800 },
      { nome: 'iPhone-390', width: 390, height: 844 },
      { nome: 'iPad-768', width: 768, height: 1024 },
    ];
    const overflows = {};
    for (const vp of viewports) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await sleep(400);
      overflows[vp.nome] = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
    }
    const maxOv = Math.max(...Object.values(overflows));
    check(
      18,
      'E2E Responsividade (Android 360px, iPhone 390px, iPad 768px) + 0 leaks produção + 0 IA externa',
      maxOv <= 1 && prodLeaks === 0 && iaExternalCalls === 0,
      `overflows=${JSON.stringify(overflows)}, prodLeaks=${prodLeaks}, iaCalls=${iaExternalCalls}`
    );
  } finally {
    await browser.close();
  }
}

(async () => {
  console.log('\n====================================================================');
  console.log('SUÍTE #29 — PENDÊNCIA 001: CADASTRO RÁPIDO E INTELIGENTE DE PACIENTES');
  console.log('====================================================================');

  await runUnitTests();
  await runE2ETests();

  console.log('\n====================================================================');
  console.log(`RESUMO PENDÊNCIA 001: ${passed}/${passed + failed} PASS (${failed} FAIL)`);
  console.log('====================================================================');
  if (failed > 0) process.exit(1);
})();
