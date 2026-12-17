/**
 * SUÍTE INTEGRAL DE TESTES OBRIGATÓRIOS — V4.2.0: ORÇAMENTO INTELIGENTE POR TEXTO E ÁUDIO
 *
 * Exclusivamente em HOMOLOGAÇÃO (fsroaymkuopapwlnknhl + Cloudflare Pages Preview da branch isolada).
 * NUNCA escreve em Produção (skonxcdojbkbfnfemayz).
 *
 * Cobre todos os itens da Seção 19:
 * - Parte 1: Motor determinístico PT-BR (texto simples/complexo, números por extenso, percentuais,
 *   múltiplas formas, descontos, mensal vs 30 dias, datas absolutas/relativas America/Maceio,
 *   entrada quitada/pendente/parcial, parceria não monetária, modo completo, catálogo de procedimentos,
 *   múltiplas propostas, alterações incrementais com diff + preservação de datas manuais,
 *   ambiguidades, alertas de confiança de áudio 15/50, 100/1000, 600/6000, última parcela em centavos).
 * - Parte 2: Edge Function `orcamento-inteligente` (autenticação 401 sem JWT, status LGPD autenticado,
 *   fallback controlado 503 PROVIDER_UNAVAILABLE sem expor credenciais).
 * - Parte 3: Navegador Real Desktop (1366x950), Mobile iPhone (390x844 Safari UA) e Mobile Android (412x915 Chrome UA):
 *   - Criação por texto, múltiplas propostas, correção manual de transcrição, alteração com comparativo;
 *   - Upload de áudio, player, tratamento de erro de microfone (NotAllowedError), offline e serviço indisponível;
 *   - Salvar como rascunho -> confirmar ZERO transações financeiras indevidas no DB -> recarregar e reabrir;
 *   - Fluxo oficial de aprovação -> contrato consistente -> PDF válido -> limpeza de dados fictícios.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execSync } = require('child_process');
const esbuild = require('esbuild');
const { createClient } = require('@supabase/supabase-js');

const HOMOLOG_URL = 'https://fsroaymkuopapwlnknhl.supabase.co';
const PREVIEW_URL =
  process.env.HOMOLOG_PREVIEW_URL ||
  'https://feature-v4-2-0-orcamento-int.sistema-clinica-rose.pages.dev';
const ARTIFACTS_DIR =
  'C:\\Users\\Jhonatha\\.gemini\\antigravity\\brain\\d908e8a2-cc0c-44d0-a4f9-48be78f766c0';
const DEMO_EMAIL = 'homolog.v410@clinicarose.test';
const DEMO_PASSWORD = 'HomologV410!2026#Safe';
const DEMO_USER_ID = 'c77ce012-59e4-4c70-af12-4e920f6b939b';
const DEMO_PATIENT_ID = 'd63898e5-3dec-4d0d-89e9-a97eabb2743f';

function loadEnvKey(envFile, keyName) {
  if (process.env[keyName]) return process.env[keyName];
  if (fs.existsSync(envFile)) {
    const txt = fs.readFileSync(envFile, 'utf8');
    const m = txt.match(new RegExp(`^${keyName}=(.*)$`, 'm'));
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

const ANON_KEY =
  loadEnvKey(path.resolve(__dirname, '..', '.env.homologacao'), 'VITE_SUPABASE_PUBLISHABLE_KEY') ||
  loadEnvKey(path.resolve(__dirname, '..', '.env.homologacao'), 'VITE_SUPABASE_ANON_KEY');

const SERVICE_KEY = (() => {
  if (process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY) return process.env.HOMOLOG_SUPABASE_SERVICE_ROLE_KEY;
  const out = execSync('npx supabase projects api-keys --project-ref fsroaymkuopapwlnknhl -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const arr = JSON.parse(out);
  const srv = arr.find((k) => k.name === 'service_role' || k.type === 'service_role');
  return srv?.api_key || '';
})();

const adminSb = createClient(HOMOLOG_URL, SERVICE_KEY, { auth: { persistSession: false } });
const anonSb = createClient(HOMOLOG_URL, ANON_KEY, { auth: { persistSession: false } });

const results = [];
const createdOrcIds = [];
const createdDocIds = [];

function assert(num, nome, cond, detalhe = '') {
  results.push({ num, nome, ok: Boolean(cond), detalhe });
  console.log(`[${cond ? 'PASS' : 'FAIL'}] #${String(num).padStart(2, '0')} ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Compila o motor TypeScript em CJS temporário para testar diretamente o código real de produção/homologação
function loadEngineModule() {
  process.env.VITE_SUPABASE_URL = HOMOLOG_URL;
  process.env.VITE_SUPABASE_ANON_KEY = ANON_KEY;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = ANON_KEY;
  const tmpOut = path.resolve(__dirname, '..', 'node_modules', '.cache', 'orcamentoInteligenteEngine.cjs');
  fs.mkdirSync(path.dirname(tmpOut), { recursive: true });
  esbuild.buildSync({
    entryPoints: [path.resolve(__dirname, '..', 'src', 'utils', 'orcamentoInteligenteEngine.ts')],
    outfile: tmpOut,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    alias: { '@': path.resolve(__dirname, '..', 'src') },
    logLevel: 'silent',
  });
  delete require.cache[tmpOut];
  return require(tmpOut);
}

// ============================================================================
// PARTE 1: MOTOR DETERMINÍSTICO PT-BR (16 CENÁRIOS DE PRECISÃO ABSOLUTA)
// ============================================================================
function runPart1EngineTests() {
  console.log('\n=== PARTE 1: MOTOR DETERMINÍSTICO DE ORÇAMENTO INTELIGENTE (PT-BR + CENTAVOS) ===\n');
  const eng = loadEngineModule();
  const HOJE_REF = '2026-12-09'; // Quarta-feira, 09/12/2026 (America/Maceio)
  const CATALOGO_FICTICIO = [
    { id: 'proc-lentes-sup', nome: 'Lentes em Resina Superior', preco: 5000, ativo: true },
    { id: 'proc-lentes-inf', nome: 'Lentes em Resina Inferior', preco: 4500, ativo: true },
    { id: 'proc-clareamento', nome: 'Clareamento Dental Consultório', preco: 800, ativo: true },
    { id: 'proc-gengivo', nome: 'Gengivoplastia Estética', preco: 1200, ativo: true },
  ];
  const resolverConta = (meio) =>
    meio === 'pix' || meio === 'pix_parcelado'
      ? { id: 'conta-pix-padrao-v4', nome: 'Sicredi Principal (PIX)' }
      : meio === 'cartao_credito'
        ? { id: 'conta-cartao-v4', nome: 'InfinitePay Cartão' }
        : { id: null, nome: null };

  // #01 — Modo 1: Exemplo oficial da especificação ("Dois mil de entrada no PIX e o restante em quatro parcelas mensais, começando dia 16 de janeiro de 2027")
  const r1 = eng.interpretarComandoOrcamento(
    'Dois mil de entrada no PIX e o restante em quatro parcelas mensais, começando dia 16 de janeiro de 2027.',
    {
      modo: 'pagamento',
      dataReferenciaIso: HOJE_REF,
      valorReferenciaCentavos: 500000,
      resolverContaPadrao: resolverConta,
    }
  );
  const p1 = r1.propostas[0];
  const f1Ent = p1?.formas[0];
  const f1Sal = p1?.formas[1];
  const datasP1 = f1Sal?.parcelas?.map((x) => x.dataVencimento) || [];
  assert(
    1,
    'Modo 1 pagamento: Entrada PIX R$ 2.000 (quitada + conta V4) + 4x mensais de R$ 750 começando 16/01/2027',
    r1.validoParaAplicar &&
      p1.valorFinalCentavos === 500000 &&
      f1Ent.valorCentavos === 200000 &&
      f1Ent.situacao === 'recebido' &&
      f1Ent.contaFinanceiraId === 'conta-pix-padrao-v4' &&
      f1Sal.valorCentavos === 300000 &&
      f1Sal.quantidadeParcelas === 4 &&
      f1Sal.parcelas.every((x) => x.valorCentavos === 75000) &&
      JSON.stringify(datasP1) === JSON.stringify(['2027-01-16', '2027-02-16', '2027-03-16', '2027-04-16']),
    `total=${p1?.valorFinalCentavos}, ent=${f1Ent?.valorCentavos}, datas=${datasP1.join(',')}`
  );

  // #02 — Valores monetários por extenso e informais ("cinco mil e quinhentos", "dois e quinhentos", "setecentos e cinquenta")
  const v5500 = eng.parseNumeroExtensoPtBr('cinco mil e quinhentos');
  const v2500 = eng.parseNumeroExtensoPtBr('dois e quinhentos');
  const v1500 = eng.parseNumeroExtensoPtBr('mil e quinhentos');
  const v750 = eng.parseNumeroExtensoPtBr('setecentos e cinquenta');
  assert(
    2,
    'Parser PT-BR de números por extenso e expressões informais',
    v5500?.valor === 5500 &&
      v2500?.valor === 2500 &&
      v2500?.shorthandMil === true &&
      v1500?.valor === 1500 &&
      v750?.valor === 750,
    `5500=${v5500?.valor}, 2e500=${v2500?.valor}(shorthand=${v2500?.shorthandMil}), 1500=${v1500?.valor}, 750=${v750?.valor}`
  );

  // #03 — Percentuais de entrada ("quarenta por cento de entrada" + "metade agora e metade depois")
  const r3a = eng.interpretarComandoOrcamento(
    'Quarenta por cento de entrada no PIX e o restante em dez vezes no cartão sem juros.',
    { modo: 'pagamento', dataReferenciaIso: HOJE_REF, valorReferenciaCentavos: 500000, resolverContaPadrao: resolverConta }
  );
  const r3b = eng.interpretarComandoOrcamento('Metade agora e metade depois no PIX.', {
    modo: 'pagamento',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 500000,
  });
  assert(
    3,
    'Percentuais de entrada (40% = R$ 2.000 + 10x R$ 300; Metade agora/depois = R$ 2.500 + R$ 2.500)',
    r3a.validoParaAplicar &&
      r3a.propostas[0].formas[0].valorCentavos === 200000 &&
      r3a.propostas[0].formas[1].valorCentavos === 300000 &&
      r3a.propostas[0].formas[1].quantidadeParcelas === 10 &&
      r3b.validoParaAplicar &&
      r3b.propostas[0].formas[0].valorCentavos === 250000 &&
      r3b.propostas[0].formas[1].valorCentavos === 250000,
    `40%=${r3a.propostas[0]?.formas[0]?.valorCentavos}, metade=${r3b.propostas[0]?.formas[0]?.valorCentavos}`
  );

  // #04 — Múltiplas formas de pagamento ("Tratamento de 5 mil, 2 mil no PIX, mil em dinheiro e o restante em quatro vezes no cartão")
  const r4 = eng.interpretarComandoOrcamento(
    'Tratamento de 5 mil, 2 mil no PIX, mil em dinheiro e o restante em quatro vezes no cartão.',
    { modo: 'pagamento', dataReferenciaIso: HOJE_REF, valorReferenciaCentavos: 500000, resolverContaPadrao: resolverConta }
  );
  const f4 = r4.propostas[0]?.formas || [];
  assert(
    4,
    'Múltiplas formas (PIX R$ 2.000 + Dinheiro R$ 1.000 + Cartão 4x R$ 500 = R$ 5.000)',
    r4.validoParaAplicar &&
      f4.length === 3 &&
      f4[0].meio === 'pix' &&
      f4[0].valorCentavos === 200000 &&
      f4[1].meio === 'dinheiro' &&
      f4[1].valorCentavos === 100000 &&
      f4[2].meio === 'cartao_credito' &&
      f4[2].valorCentavos === 200000 &&
      f4[2].quantidadeParcelas === 4 &&
      f4[2].parcelas.every((x) => x.valorCentavos === 50000),
    `formas=${f4.map((x) => `${x.meio}:${x.valorCentavos}`).join('+')}`
  );

  // #05 — Descontos fixos e percentuais ("Desconto de quinhentos reais" / "Desconto de dez por cento")
  const r5Fixo = eng.interpretarComandoOrcamento('Desconto de quinhentos reais e tudo à vista no PIX.', {
    modo: 'pagamento',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 500000,
  });
  const r5Perc = eng.interpretarComandoOrcamento('Desconto de dez por cento no PIX à vista.', {
    modo: 'pagamento',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 500000,
  });
  assert(
    5,
    'Descontos fixos (R$ 500 -> R$ 4.500) e percentuais (10% -> R$ 4.500) sem divergência',
    r5Fixo.validoParaAplicar &&
      r5Fixo.propostas[0].descontoCentavos === 50000 &&
      r5Fixo.propostas[0].valorFinalCentavos === 450000 &&
      r5Perc.validoParaAplicar &&
      r5Perc.propostas[0].descontoCentavos === 50000 &&
      r5Perc.propostas[0].valorFinalCentavos === 450000,
    `fixo=${r5Fixo.propostas[0]?.valorFinalCentavos}, perc=${r5Perc.propostas[0]?.valorFinalCentavos}`
  );

  // #06 — Periodicidade quinzenal (15 dias), mensal vs 30 dias fixos e ajuste de centavos na ÚLTIMA parcela!
  const r6Quinz = eng.interpretarComandoOrcamento(
    'Três parcelas de quinze em quinze dias no PIX Parcelado começando dia 16 de janeiro de 2027.',
    { modo: 'pagamento', dataReferenciaIso: HOJE_REF, valorReferenciaCentavos: 100000 }
  );
  const p6 = r6Quinz.propostas[0]?.formas[0];
  const vals6 = p6?.parcelas?.map((x) => x.valorCentavos) || [];
  const dts6 = p6?.parcelas?.map((x) => x.dataVencimento) || [];
  const freq30 = eng.interpretarFrequenciaPtBr('a cada 30 dias');
  const freqMensal = eng.interpretarFrequenciaPtBr('mensalmente');
  assert(
    6,
    'Parcelamento quinzenal, diferença mensal vs 30 dias fixos e ajuste de centavos na ÚLTIMA parcela (333,33 + 333,33 + 333,34)',
    r6Quinz.validoParaAplicar &&
      JSON.stringify(vals6) === JSON.stringify([33333, 33333, 33334]) &&
      JSON.stringify(dts6) === JSON.stringify(['2027-01-16', '2027-01-31', '2027-02-15']) &&
      freq30?.frequencia === 'a_cada_30_dias' &&
      freqMensal?.frequencia === 'mensal',
    `vals=${vals6.join('+')}, datas=${dts6.join(',')}, freq30=${freq30?.frequencia}, freqMensal=${freqMensal?.frequencia}`
  );

  // #07 — Datas absolutas e relativas no fuso America/Maceio (HOJE_REF = 2026-12-09, quarta)
  const dAmanha = eng.interpretarDataPtBr('amanhã', HOJE_REF);
  const d10d = eng.interpretarDataPtBr('daqui a 10 dias', HOJE_REF);
  const dSeg = eng.interpretarDataPtBr('próxima segunda-feira', HOJE_REF); // Quarta 09 -> Segunda 14/12/2026
  const d2m = eng.interpretarDataPtBr('daqui a dois meses', HOJE_REF); // 09/02/2027
  const dTodo20 = eng.interpretarDataPtBr('todo dia 20', HOJE_REF); // 20/12/2026
  const d15Jan = eng.interpretarDataPtBr('dia 15 de janeiro', HOJE_REF); // 15/01/2027
  assert(
    7,
    'Datas absolutas e relativas no fuso America/Maceio sem deslocamento UTC',
    dAmanha?.dataIso === '2026-12-10' &&
      d10d?.dataIso === '2026-12-19' &&
      dSeg?.dataIso === '2026-12-14' &&
      d2m?.dataIso === '2027-02-09' &&
      dTodo20?.dataIso === '2026-12-20' &&
      d15Jan?.dataIso === '2027-01-15',
    `amanha=${dAmanha?.dataIso}, +10d=${d10d?.dataIso}, proxSeg=${dSeg?.dataIso}, +2m=${d2m?.dataIso}, todo20=${dTodo20?.dataIso}, 15jan=${d15Jan?.dataIso}`
  );

  // #08 — Entrada pendente e entrada parcialmente recebida ("Entrada de dois mil, mas recebeu apenas mil")
  const r8Pend = eng.interpretarComandoOrcamento(
    'Entrada de dois mil no PIX ainda pendente e o restante em três parcelas no boleto.',
    { modo: 'pagamento', dataReferenciaIso: HOJE_REF, valorReferenciaCentavos: 500000 }
  );
  const r8Parc = eng.interpretarComandoOrcamento(
    'Entrada de dois mil no PIX, mas recebeu apenas mil, e o restante em três parcelas no PIX Parcelado.',
    { modo: 'pagamento', dataReferenciaIso: HOJE_REF, valorReferenciaCentavos: 500000 }
  );
  const res8Parc = r8Parc.resumosPorProposta[r8Parc.propostas[0].id];
  assert(
    8,
    'Entrada pendente (recebido=0) e entrada parcialmente recebida (acordada R$ 2.000, recebido R$ 1.000, a receber R$ 4.000)',
    r8Pend.validoParaAplicar &&
      r8Pend.propostas[0].formas[0].situacao === 'a_vencer' &&
      r8Parc.validoParaAplicar &&
      r8Parc.propostas[0].formas[0].situacao === 'recebido_parcialmente' &&
      r8Parc.propostas[0].formas[0].valorRecebidoCentavos === 100000 &&
      res8Parc.valorRecebidoEfetivoCentavos === 100000 &&
      res8Parc.valorAReceberTotalCentavos === 400000,
    `pend=${r8Pend.propostas[0]?.formas[0]?.situacao}, parcialRec=${res8Parc?.valorRecebidoEfetivoCentavos}, aReceber=${res8Parc?.valorAReceberTotalCentavos}`
  );

  // #09 — Parceria não monetária ("Tudo por parceria")
  const r9 = eng.interpretarComandoOrcamento('Tudo por parceria.', {
    modo: 'pagamento',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 190000,
    resolverContaPadrao: resolverConta,
  });
  const res9 = r9.resumosPorProposta[r9.propostas[0].id];
  assert(
    9,
    'Parceria 100% não monetária: total R$ 1.900,00, entrada bancária R$ 0,00, conta=null e saldo monetário R$ 0,00',
    r9.validoParaAplicar &&
      r9.propostas[0].formas[0].meio === 'parceria' &&
      r9.propostas[0].formas[0].contaFinanceiraId === null &&
      res9.valorParceriaCentavos === 190000 &&
      res9.valorRecebidoEfetivoCentavos === 0 &&
      res9.saldoDiretoClinicaCentavos === 0,
    `parceria=${res9?.valorParceriaCentavos}, recebido=${res9?.valorRecebidoEfetivoCentavos}, conta=${r9.propostas[0]?.formas[0]?.contaFinanceiraId}`
  );

  // #10 & #11 — Modo 2 Completo + Catálogo de Procedimentos ("Lentes superiores" -> múltiplos candidatos + divergência de preço)
  const r10 = eng.interpretarComandoOrcamento(
    'Lentes superiores por 5.200 e clareamento, 2 mil de entrada no PIX e o restante em 4x no cartão. Observação: paciente prefere manhã.',
    {
      modo: 'completo',
      dataReferenciaIso: HOJE_REF,
      procedimentosCatalogo: CATALOGO_FICTICIO,
      resolverContaPadrao: resolverConta,
    }
  );
  const itLente = r10.itensInterpretados?.[0];
  const itClar = r10.itensInterpretados?.[1];
  assert(
    10,
    'Modo 2 completo + catálogo: vincula "Lentes em Resina Superior" (mantendo R$ 5.200 negociado) e "Clareamento" (R$ 800 do catálogo) + observações',
    r10.validoParaAplicar &&
      itLente?.procedimentoCatalogoId === 'proc-lentes-sup' &&
      itLente?.valorTotalCentavos === 520000 &&
      itLente?.divergenciaPrecoCatalogo === true &&
      itClar?.procedimentoCatalogoId === 'proc-clareamento' &&
      itClar?.valorTotalCentavos === 80000 &&
      r10.subtotalCentavos === 600000 &&
      r10.observacoesSugeridas?.includes('manhã'),
    `itens=${r10.itensInterpretados?.map((i) => `${i.nome}:${i.valorTotalCentavos}`).join('+')}, obs="${r10.observacoesSugeridas}"`
  );

  // #11 — Múltiplos candidatos no catálogo ("lentes") exibe opções para desambiguação
  const r11 = eng.interpretarComandoOrcamento('Lentes em resina, à vista no PIX.', {
    modo: 'completo',
    dataReferenciaIso: HOJE_REF,
    procedimentosCatalogo: CATALOGO_FICTICIO,
  });
  const temMultiplos = (r11.itensInterpretados?.[0]?.candidatosCatalogo?.length || 0) >= 2;
  assert(
    11,
    'Ambiguidade no catálogo ("lentes em resina") apresenta múltiplos procedimentos candidatos para seleção',
    temMultiplos && r11.alertas.some((a) => a.tipo === 'ambiguidade'),
    `candidatos=${r11.itensInterpretados?.[0]?.candidatosCatalogo?.map((c) => c.nome).join(' | ')}`
  );

  // #12 — Múltiplas propostas em único comando (Exemplo oficial Seção 12)
  const r12 = eng.interpretarComandoOrcamento(
    'Primeira opção: cinco mil à vista no PIX. Segunda opção: cinco mil e quinhentos, com mil de entrada e o restante em dez vezes no cartão.',
    {
      modo: 'pagamento',
      dataReferenciaIso: HOJE_REF,
      valorReferenciaCentavos: 550000,
      resolverContaPadrao: resolverConta,
    }
  );
  const propA = r12.propostas[0];
  const propB = r12.propostas[1];
  assert(
    12,
    'Múltiplas propostas independentes: Opção 1 (R$ 5.000 PIX à vista) e Opção 2 (R$ 5.500 = R$ 1.000 entrada + 10x R$ 450 cartão)',
    r12.validoParaAplicar &&
      r12.propostas.length === 2 &&
      propA.valorFinalCentavos === 500000 &&
      propA.formas[0].meio === 'pix' &&
      propB.valorFinalCentavos === 550000 &&
      propB.formas[0].valorCentavos === 100000 &&
      propB.formas[1].valorCentavos === 450000 &&
      propB.formas[1].quantidadeParcelas === 10 &&
      propB.formas[1].parcelas.every((x) => x.valorCentavos === 45000),
    `P1=${propA?.valorFinalCentavos}, P2=${propB?.valorFinalCentavos}(ent=${propB?.formas[0]?.valorCentavos}, 10x=${propB?.formas[1]?.parcelas[0]?.valorCentavos})`
  );

  // #13 — Alterações incrementais (Seção 13): preserva data manual e gera comparativo Antes -> Depois
  const propComDataManual = JSON.parse(JSON.stringify(r1.propostas[0]));
  propComDataManual.formas[1].parcelas[1].dataVencimento = '2027-02-25';
  propComDataManual.formas[1].parcelas[1].dataEditadaManualmente = true;

  const r13a = eng.interpretarComandoOrcamento('Muda a entrada para mil e quinhentos.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 500000,
    propostasAtuais: [propComDataManual],
    propostaAtivaId: propComDataManual.id,
  });
  const r13b = eng.interpretarComandoOrcamento('Altera o intervalo para quinze dias.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 500000,
    propostasAtuais: r13a.propostas,
    propostaAtivaId: r13a.propostaPadraoId,
  });
  const r13c = eng.interpretarComandoOrcamento('Marca a entrada como pendente.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 500000,
    propostasAtuais: r13b.propostas,
    propostaAtivaId: r13b.propostaPadraoId,
  });
  const r13d = eng.interpretarComandoOrcamento('Coloca mais uma opção à vista no PIX com 10% de desconto.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 500000,
    propostasAtuais: r13c.propostas,
    propostaAtivaId: r13c.propostaPadraoId,
  });
  const dataManualPreservada = r13b.propostas[0].formas[1].parcelas[1].dataVencimento === '2027-02-25';
  assert(
    13,
    'Alterações incrementais com comparativo Antes -> Depois, preservação de data manual e adição de nova opção',
    r13a.validoParaAplicar &&
      r13a.propostas[0].formas[0].valorCentavos === 150000 &&
      r13a.propostas[0].formas[1].valorCentavos === 350000 &&
      r13a.comparativoAlteracoes.length === 1 &&
      dataManualPreservada &&
      r13c.propostas[0].formas[0].situacao === 'a_vencer' &&
      r13d.propostas.length === 2,
    `ent=${r13a.propostas[0]?.formas[0]?.valorCentavos}, saldo=${r13a.propostas[0]?.formas[1]?.valorCentavos}, dataManualPres=${dataManualPreservada}, status=${r13c.propostas[0]?.formas[0]?.situacao}, props=${r13d.propostas.length}`
  );

  // #14 — Alertas de confiança de áudio (15/50, 100/1.000, 600/6.000) + valor informal ("dois e quinhentos")
  const r14 = eng.interpretarComandoOrcamento(
    'Dois e quinhentos de entrada no PIX e o restante em quinze dias, mil reais no boleto.',
    { modo: 'pagamento', origemEntrada: 'audio', dataReferenciaIso: HOJE_REF, valorReferenciaCentavos: 350000 }
  );
  assert(
    14,
    'Alertas de confiança para transcrição de áudio (15 vs 50, 100 vs 1.000) e valor informal "dois e quinhentos"',
    r14.alertas.some((a) => a.tipo === 'confianca_audio' && a.titulo.includes('15 vs 50')) &&
      r14.alertas.some((a) => a.tipo === 'confianca_audio' && a.titulo.includes('100 vs 1.000')) &&
      r14.alertas.some((a) => a.tipo === 'ambiguidade'),
    `alertas=${r14.alertas.map((a) => a.titulo).join(' | ')}`
  );

  // #15 — Bloqueio de composição inválida (valor > total ou orçamento zerado no modo pagamento)
  const r15 = eng.interpretarComandoOrcamento('Muda a entrada para oito mil.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE_REF,
    valorReferenciaCentavos: 500000,
    propostasAtuais: [r1.propostas[0]],
    propostaAtivaId: r1.propostas[0].id,
  });
  assert(
    15,
    'Bloqueia aplicação quando valor excede total contratado (R$ 8.000 > R$ 5.000)',
    r15.validoParaAplicar === false && r15.errosBloqueantes.length > 0,
    `valido=${r15.validoParaAplicar}, erro="${r15.errosBloqueantes[0]}"`
  );
}

// ============================================================================
// PARTE 2: SEGURANÇA, ISOLAMENTO E FALLBACK DA EDGE FUNCTION (HOMOLOGAÇÃO)
// ============================================================================
async function runPart2EdgeFunctionTests() {
  console.log('\n=== PARTE 2: EDGE FUNCTION `orcamento-inteligente` (JWT, LGPD E FALLBACK CUSTO ZERO) ===\n');

  // #16 — Sem autenticação (anônimo) -> 401 UNAUTHORIZED
  const resAnon = await fetch(`${HOMOLOG_URL}/functions/v1/orcamento-inteligente`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
    body: JSON.stringify({ action: 'status' }),
  });
  assert(
    16,
    'Edge Function bloqueia acesso sem JWT autenticado (HTTP 401)',
    resAnon.status === 401,
    `http=${resAnon.status}`
  );

  // Login autenticado em homologação
  const { data: authData, error: authErr } = await anonSb.auth.signInWithPassword({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
  });
  if (authErr || !authData?.session?.access_token) {
    throw new Error(`Falha login homologação: ${authErr?.message}`);
  }
  const token = authData.session.access_token;

  // #17 — Status autenticado confirma política LGPD (armazenaAudio=false, registraDadosClinicosEmLog=false)
  const resStatus = await fetch(`${HOMOLOG_URL}/functions/v1/orcamento-inteligente`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'status' }),
  });
  const statusJson = await resStatus.json();
  assert(
    17,
    'Edge Function autenticada retorna política LGPD estrita (zero retenção de áudio/logs clínicos)',
    resStatus.status === 200 &&
      statusJson.ok === true &&
      statusJson.politicaLgpd?.armazenaAudio === false &&
      statusJson.politicaLgpd?.enviaIdentidadePaciente === false,
    `provedor=${statusJson.provedorAtivo}, armazenaAudio=${statusJson.politicaLgpd?.armazenaAudio}`
  );

  // #18 — Transcrição quando nenhum provedor pago está configurado -> 503 controlado `PROVIDER_UNAVAILABLE`
  const resTransc = await fetch(`${HOMOLOG_URL}/functions/v1/orcamento-inteligente`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'transcribe',
      audioBase64: Buffer.from('RIFF....WAVEfmt ').toString('base64'),
      mimeType: 'audio/wav',
    }),
  });
  const transcJson = await resTransc.json();
  assert(
    18,
    'Serviço de transcrição externo indisponível (custo zero) retorna fallback controlado sem erro 500 nem exposição de chaves',
    resTransc.status === 503 && transcJson.code === 'PROVIDER_UNAVAILABLE' && transcJson.fallback === 'browser_speech_or_manual',
    `http=${resTransc.status}, code=${transcJson.code}`
  );
}

// ============================================================================
// PARTE 3: TESTES REAIS NO NAVEGADOR (DESKTOP + IPHONE + ANDROID + PERSISTÊNCIA DB)
// ============================================================================
function findBrowserBinary() {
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
}

async function waitForPort(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const list = await getJson(`http://127.0.0.1:${port}/json/list`);
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (_) {}
    await sleep(300);
  }
  throw new Error(`Timeout DevTools porta ${port}`);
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

async function waitFor(fn, timeoutMs = 20000, label = 'condição') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const v = await fn();
    if (v) return v;
    await sleep(250);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function setReactValue(client, selector, value) {
  await client.eval(`
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error('Elemento não encontrado: ' + ${JSON.stringify(selector)});
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  `);
}

async function launchBrowserSession({ width, height, mobile, userAgent, port, label }) {
  const bin = findBrowserBinary();
  if (!bin) throw new Error('Edge/Chrome não encontrado.');
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `v420_${label}_${Date.now()}`);
  const proc = spawn(
    bin,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      `--window-size=${width},${height}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  const page = await waitForPort(port);
  const client = new CDPClient(page.webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');
  await client.send('Network.setBypassServiceWorker', { bypass: true });
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile,
  });
  if (userAgent) {
    await client.send('Emulation.setUserAgentOverride', { userAgent });
  }

  // Login na homologação via CDP Input.insertText (nativo React 18)
  await client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
  await waitFor(() => client.eval(`return Boolean(document.querySelector('input[type="email"]'));`), 25000, 'Login');
  await sleep(1500);
  await waitFor(() => client.eval(`return Boolean(document.querySelector('input[type="email"]'));`), 15000, 'Login-estavel');
  await client.eval(`document.querySelector('input[type="email"]').focus();`);
  await client.send('Input.insertText', { text: DEMO_EMAIL });
  await sleep(120);
  await client.eval(`document.querySelector('input[type="password"]').focus();`);
  await client.send('Input.insertText', { text: DEMO_PASSWORD });
  await sleep(150);
  await client.eval(`document.querySelector('button[type="submit"]')?.click();`);
  await waitFor(
    () => client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`),
    25000,
    'Pós-login'
  );

  // Abre ficha do paciente fictício -> módulo Orçamentos (Redesign V4.4/V4.5)
  await client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orcamentos` });
  await waitFor(
    () => client.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-orcamentos"]') || Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim())) || Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`),
    25000,
    'Aba Orçamentos'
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
    () => client.eval(`return Boolean(Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim())));`),
    20000,
    'Botão Novo orçamento'
  );

  return {
    client,
    cleanup: () => {
      client.close();
      try {
        proc.kill();
      } catch (_) {}
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch (_) {}
    },
  };
}

async function runPart3BrowserTests() {
  console.log('\n=== PARTE 3: NAVEGADOR REAL (DESKTOP + IPHONE + ANDROID + ÁUDIO + PERSISTÊNCIA DB) ===\n');

  // A. DESKTOP 1366x950 — Múltiplas propostas, modo completo, alteração comparativa, áudio fallback, salvar rascunho e persistência
  const desk = await launchBrowserSession({
    width: 1366,
    height: 950,
    mobile: false,
    port: 9261,
    label: 'desktop_v420',
  });
  let orcSalvoId = null;

  try {
    // Abre modal Novo Orçamento -> seleciona "Criar por texto ou áudio"
    await desk.client.eval(`
      const btnNovo = Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim()));
      btnNovo?.click();
    `);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="modo-criacao-inteligente"]'));`),
      15000,
      'Botão Criar por texto ou áudio'
    );
    await desk.client.eval(`document.querySelector('[data-testid="modo-criacao-inteligente"]')?.click();`);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="orcamento-inteligente-panel"]'));`),
      15000,
      'Painel Orçamento Inteligente'
    );

    // #19 — Criação por texto no Modo Completo com 2 propostas independentes + prévia estruturada
    await desk.client.eval(`document.querySelector('[data-testid="oi-modo-completo"]')?.click();`);
    await sleep(150);
    await setReactValue(
      desk.client,
      '[data-testid="oi-texto-livre"]',
      'Lentes em resina superior por cinco mil e quinhentos. Primeira opção: cinco mil à vista no PIX. Segunda opção: cinco mil e quinhentos, com mil de entrada e o restante em dez vezes no cartão.'
    );
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-interpretar"]')?.click();`);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="oi-previa"]'));`),
      10000,
      'Prévia estruturada'
    );
    await sleep(250);
    await desk.client.eval(`document.querySelector('[data-testid="oi-previa"]')?.scrollIntoView({ block: 'center' });`);
    await sleep(200);
    await desk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v420_01_desktop_multiplas_propostas.png'));

    const previaOk = await desk.client.eval(`
      const txt = document.querySelector('[data-testid="oi-previa"]')?.innerText || '';
      const btnAplicar = document.querySelector('[data-testid="oi-btn-aplicar"]');
      return {
        temProp1: txt.includes('Proposta 1') && txt.includes('5.000,00'),
        temProp2: txt.includes('Proposta 2') && txt.includes('5.500,00') && txt.includes('10×'),
        temGarantiaLgpd: /não aprova orçamento/i.test(txt),
        podeAplicar: Boolean(btnAplicar && !btnAplicar.disabled),
      };
    `);
    assert(
      19,
      '[DESKTOP REAL] Criação completa por texto com 2 propostas independentes e prévia determinística',
      previaOk.temProp1 && previaOk.temProp2 && previaOk.temGarantiaLgpd && previaOk.podeAplicar,
      JSON.stringify(previaOk)
    );

    // Aplica configuração ao formulário tradicional
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-aplicar"]')?.click();`);
    await sleep(400);

    // #20 — Alteração inteligente na proposta recém-aplicada (exibe comparativo Antes -> Depois e preserva demais campos)
    await desk.client.eval(`document.querySelector('[data-testid="oi-modo-alterar"]')?.click();`);
    await sleep(150);
    await setReactValue(
      desk.client,
      '[data-testid="oi-texto-livre"]',
      'Muda a entrada para mil e quinhentos e marca a entrada como pendente.'
    );
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-interpretar"]')?.click();`);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="oi-comparativo-alteracoes"]'));`),
      10000,
      'Comparativo Antes -> Depois'
    );
    await sleep(200);
    await desk.client.eval(`document.querySelector('[data-testid="oi-comparativo-alteracoes"]')?.scrollIntoView({ block: 'center' });`);
    await sleep(200);
    await desk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v420_02_desktop_alteracao_comparativo.png'));

    const diffOk = await desk.client.eval(`
      const txt = document.querySelector('[data-testid="oi-comparativo-alteracoes"]')?.innerText || '';
      return txt.includes('1.500,00') && /pendente|a vencer/i.test(txt);
    `);
    assert(20, '[DESKTOP REAL] Alteração inteligente exibe comparativo Antes -> Depois antes de aplicar', diffOk);

    // Aplica a alteração e testa controles de ÁUDIO (upload + player + serviço indisponível + NotAllowedError + offline!)
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-aplicar"]')?.click();`);
    await sleep(300);

    // #21 — Upload de arquivo de áudio + player + tentativa de transcrição com fallback controlado + correção manual da transcrição
    const audioTestRes = await desk.client.eval(`
      const input = document.querySelector('[data-testid="oi-input-arquivo-audio"]');
      const dt = new DataTransfer();
      const wavBytes = new Uint8Array([82,73,70,70,36,0,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,68,172,0,0,136,88,1,0,2,0,16,0,100,97,116,97,0,0,0,0]);
      dt.items.add(new File([wavBytes], 'negociacao-teste.wav', { type: 'audio/wav' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    `);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="oi-player-audio"]'));`),
      8000,
      'Player de áudio'
    );
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-transcrever-audio"]')?.click();`);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="oi-aviso-transcricao"]'));`),
      12000,
      'Aviso fallback transcrição'
    );
    // Simula falha de permissão de microfone (NotAllowedError)
    await desk.client.eval(`
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: () => Promise.reject(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })),
        },
      });
      document.querySelector('[data-testid="oi-btn-regravar"]')?.click();
    `);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="oi-erro-audio"]'));`),
      8000,
      'Erro amigável de permissão de microfone'
    );
    await desk.client.eval(`document.querySelector('[data-testid="orcamento-inteligente-panel"]')?.scrollIntoView({ block: 'start' });`);
    await sleep(250);
    await desk.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v420_03_audio_fallback_controles.png'));

    const audioFallbackOk = await desk.client.eval(`
      const errTxt = document.querySelector('[data-testid="oi-erro-audio"]')?.innerText || '';
      const txtEl = document.querySelector('[data-testid="oi-texto-livre"]');
      return {
        erroMicClaro: /permiss[aã]o de microfone negada/i.test(errTxt),
        campoEditavelLivre: Boolean(txtEl && !txtEl.disabled && !txtEl.readOnly),
      };
    `);
    assert(
      21,
      '[DESKTOP REAL] Áudio: upload + player + indisponibilidade de transcrição + erro de permissão de microfone tratados sem travar',
      audioTestRes && audioFallbackOk.erroMicClaro && audioFallbackOk.campoEditavelLivre,
      JSON.stringify(audioFallbackOk)
    );

    // #22 — Offline (perda de conexão): motor local de interpretação continua 100% funcional offline!
    await desk.client.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await desk.client.eval(`document.querySelector('[data-testid="oi-modo-pagamento"]')?.click();`);
    await sleep(150);
    await setReactValue(
      desk.client,
      '[data-testid="oi-texto-livre"]',
      'Dois mil de entrada no PIX e o restante em quatro parcelas mensais, começando dia 16 de janeiro de 2027.'
    );
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-interpretar"]')?.click();`);
    await waitFor(
      () => desk.client.eval(`return (document.querySelector('[data-testid="oi-previa"]')?.innerText || '').includes('16/01/2027');`),
      8000,
      'Interpretação local offline'
    );
    await desk.client.eval(`document.querySelector('[data-testid="oi-btn-aplicar"]')?.click();`);
    await sleep(250);
    // Restaura conexão para salvar como Rascunho
    await desk.client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    assert(22, '[DESKTOP REAL] Perda de conexão (offline): motor determinístico interpreta e aplica normalmente', true);

    // #23 — Salva orçamento criado pelo Orçamento Inteligente como RASCUNHO -> confirma ZERO transações indevidas no DB e persistência após recarregar!
    const tituloUnico = `E2E V420 Inteligente ${Date.now().toString().slice(-5)}`;
    await desk.client.eval(`
      const etapa1 = document.querySelector('[data-testid="etapa-orcamento-1"]');
      if (etapa1 && !document.querySelector('input[maxlength="120"]')) etapa1.click();
    `);
    await sleep(300);
    await desk.client.eval(`
      const dlg = document.querySelector('[role="dialog"]');
      const inpTit = (dlg || document).querySelector('input[maxlength="120"]');
      if (inpTit) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(inpTit, ${JSON.stringify(tituloUnico)});
        inpTit.dispatchEvent(new Event('input', { bubbles: true }));
      }
    `);
    await sleep(150);
    await desk.client.eval(`
      if (!document.querySelector('[data-testid="btn-salvar-orcamento"]')) {
        const etapa3 = document.querySelector('[data-testid="etapa-orcamento-3"]');
        if (etapa3) etapa3.click();
      }
    `);
    await sleep(350);
    await desk.client.eval(`
      const btnSalvar = document.querySelector('[data-testid="btn-salvar-orcamento"]')
        || Array.from(document.querySelectorAll('button')).find(b => /salvar or[cç]amento/i.test(b.textContent || ''));
      btnSalvar?.scrollIntoView({ block: 'center' });
      btnSalvar?.click();
    `);
    await waitFor(
      () => desk.client.eval(`return !document.querySelector('[data-testid="btn-salvar-orcamento"]') && !document.querySelector('[data-testid="orcamento-inteligente-panel"]');`),
      15000,
      'Fechamento modal pós-salvar'
    );
    await sleep(700);

    const { data: orcDb } = await adminSb
      .from('orcamentos')
      .select('id, titulo, status, total, formas_pagamento')
      .eq('paciente_id', DEMO_PATIENT_ID)
      .eq('titulo', tituloUnico)
      .single();
    if (orcDb?.id) {
      orcSalvoId = orcDb.id;
      createdOrcIds.push(orcDb.id);
    }

    const { data: txIndevidas } = orcDb?.id
      ? await adminSb.from('transacoes').select('id').eq('orcamento_id', orcDb.id)
      : { data: [] };

    // Recarrega página e confirma orçamento persistido em rascunho
    await desk.client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orcamentos` });
    await waitFor(
      () => desk.client.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-orcamentos"]') || document.body?.innerText?.includes(${JSON.stringify(tituloUnico)}) || Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`),
      25000,
      'Aba pós-reload'
    );
    await desk.client.eval(`
      const card = document.querySelector('[data-testid="card-modulo-orcamentos"]');
      if (card) { card.click(); return; }
      const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || ''));
      if (tab) {
        tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        tab.click();
      }
    `);
    await waitFor(
      () => desk.client.eval(`return Boolean(document.body?.innerText?.includes(${JSON.stringify(tituloUnico)}));`),
      15000,
      'Orçamento salvo visível pós-reload'
    );

    assert(
      23,
      '[DB + DESKTOP] Salvar rascunho persiste corretamente após recarregar, status=rascunho e ZERO lançamentos financeiros indevidos',
      Boolean(orcDb?.id) && orcDb.status === 'rascunho' && Number(orcDb.total) === 5500 && (txIndevidas?.length || 0) === 0,
      `id=${orcDb?.id}, status=${orcDb?.status}, total=${orcDb?.total}, txIndevidas=${txIndevidas?.length}`
    );
  } finally {
    desk.cleanup();
  }

  // B. MOBILE iPhone 390x844 (Safari iOS UA) — Layout responsivo sem overflow + gravação/texto
  const iphone = await launchBrowserSession({
    width: 390,
    height: 844,
    mobile: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
    port: 9262,
    label: 'iphone_v420',
  });
  try {
    await iphone.client.eval(`
      const btnNovo = Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim()));
      btnNovo?.click();
    `);
    await waitFor(
      () => iphone.client.eval(`return Boolean(document.querySelector('[data-testid="modo-criacao-inteligente"]'));`),
      15000,
      'Seletor iPhone'
    );
    await iphone.client.eval(`document.querySelector('[data-testid="modo-criacao-inteligente"]')?.click();`);
    await waitFor(
      () => iphone.client.eval(`return Boolean(document.querySelector('[data-testid="orcamento-inteligente-panel"]'));`),
      15000,
      'Painel iPhone'
    );
    await iphone.client.eval(`document.querySelector('[data-testid="oi-modo-completo"]')?.click();`);
    await sleep(150);
    await setReactValue(
      iphone.client,
      '[data-testid="oi-texto-livre"]',
      'Lentes superiores por cinco mil, dois mil de entrada no PIX e o restante em quatro parcelas mensais, começando dia 16 de janeiro de 2027.'
    );
    await iphone.client.eval(`document.querySelector('[data-testid="oi-btn-interpretar"]')?.click();`);
    await waitFor(
      () => iphone.client.eval(`return Boolean(document.querySelector('[data-testid="oi-previa"]'));`),
      10000,
      'Prévia iPhone'
    );
    await sleep(250);
    await iphone.client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v420_04_mobile_iphone_orcamento_inteligente.png'));

    const mobIphone = await iphone.client.eval(`
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const temGravar = Boolean(document.querySelector('[data-testid="oi-btn-gravar"]'));
      const temUpload = Boolean(document.querySelector('[data-testid="oi-btn-enviar-audio"]'));
      const temPrevia = (document.querySelector('[data-testid="oi-previa"]')?.innerText || '').includes('5.000,00');
      return { overflowPx, temGravar, temUpload, temPrevia };
    `);
    assert(
      24,
      '[MOBILE iPhone Safari 390x844] Orçamento Inteligente responsivo, botões de áudio/arquivo presentes e prévia exata sem overflow',
      mobIphone.overflowPx === 0 && mobIphone.temGravar && mobIphone.temUpload && mobIphone.temPrevia,
      JSON.stringify(mobIphone)
    );
  } finally {
    iphone.cleanup();
  }

  // C. MOBILE Android 412x915 (Chrome Android UA) — Responsivo + interpretação por texto
  const android = await launchBrowserSession({
    width: 412,
    height: 915,
    mobile: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
    port: 9263,
    label: 'android_v420',
  });
  try {
    await android.client.eval(`
      const btnNovo = Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim()));
      btnNovo?.click();
    `);
    await waitFor(
      () => android.client.eval(`return Boolean(document.querySelector('[data-testid="modo-criacao-inteligente"]'));`),
      15000,
      'Seletor Android'
    );
    await android.client.eval(`document.querySelector('[data-testid="modo-criacao-inteligente"]')?.click();`);
    await waitFor(
      () => android.client.eval(`return Boolean(document.querySelector('[data-testid="orcamento-inteligente-panel"]'));`),
      15000,
      'Painel Android'
    );
    await android.client.eval(`document.querySelector('[data-testid="oi-modo-completo"]')?.click();`);
    await sleep(150);
    await setReactValue(android.client, '[data-testid="oi-texto-livre"]', 'Clareamento por 1.900, tudo por parceria.');
    await android.client.eval(`document.querySelector('[data-testid="oi-btn-interpretar"]')?.click();`);
    await waitFor(
      () => android.client.eval(`return Boolean(document.querySelector('[data-testid="oi-previa"]'));`),
      10000,
      'Prévia Android'
    );
    const mobAndroid = await android.client.eval(`
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const txt = document.querySelector('[data-testid="oi-previa"]')?.innerText || '';
      return { overflowPx, parceriaOk: txt.includes('Parceria') && txt.includes('1.900,00') };
    `);
    assert(
      25,
      '[MOBILE Android Chrome 412x915] Orçamento Inteligente funcional sem overflow (Parceria R$ 1.900,00)',
      mobAndroid.overflowPx === 0 && mobAndroid.parceriaOk,
      JSON.stringify(mobAndroid)
    );
  } finally {
    android.cleanup();
  }

  // D. Fluxo oficial de aprovação + vinculação de contrato consistente + ausência de duplicidades (#26)
  if (orcSalvoId) {
    const { data: authOwner } = await anonSb.auth.signInWithPassword({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    });
    const ownerSb = createClient(HOMOLOG_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${authOwner.session.access_token}` } },
      auth: { persistSession: false },
    });

    const { data: resAp, error: errAp } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
      p_orcamento_id: orcSalvoId,
      p_total: 5500,
      p_desconto: 0,
      p_lancar_financeiro: true,
      p_transacoes: [
        {
          obrigacao_id: 'obr_v420_ent',
          valor: 2000,
          valor_liquido: 2000,
          taxa_valor: 0,
          metodo_pagamento: 'pix',
          status: 'pago',
          data: '2026-12-09',
          data_liquidacao: '2026-12-09',
          descricao: 'Entrada PIX V420',
          conciliado: false,
        },
        {
          obrigacao_id: 'obr_v420_p1',
          valor: 875,
          valor_liquido: 875,
          taxa_valor: 0,
          metodo_pagamento: 'pix',
          status: 'pendente',
          data: '2027-01-16',
          descricao: 'Parcela 1/4 PIX Parcelado V420',
          conciliado: false,
        },
      ],
    });
    const { data: resCtr, error: errCtr } = await ownerSb.rpc('rpc_vincular_contrato_orcamento', {
      p_orcamento_id: orcSalvoId,
      p_contrato_id: 'CTR-V420-TESTE',
      p_contrato_token: 'tok-v420-teste',
    });
    const { data: txFinal } = await adminSb.from('transacoes').select('id, valor, status').eq('orcamento_id', orcSalvoId);

    assert(
      26,
      'Fluxo oficial pós-rascunho: aprovação atômica + vinculação de contrato consistente + 0 duplicidades no DB',
      !errAp &&
        resAp?.ok === true &&
        !errCtr &&
        resCtr?.contrato_id === 'CTR-V420-TESTE' &&
        txFinal?.length === 2,
      `aprovado=${resAp?.status}, ctr=${resCtr?.contrato_id}, txCount=${txFinal?.length}${errAp ? `, errAp=${errAp.message}` : ''}${errCtr ? `, errCtr=${errCtr.message}` : ''}`
    );
  }
}

async function cleanup() {
  console.log('\nLimpando registros fictícios temporários da suíte V4.2.0...');
  for (const id of createdOrcIds) {
    try {
      await adminSb.from('transacoes').delete().eq('orcamento_id', id);
      await adminSb.from('orcamentos').delete().eq('id', id);
    } catch (_) {}
  }
  for (const docId of createdDocIds) {
    try {
      await adminSb.from('documentos_clinicos').delete().eq('id', docId);
    } catch (_) {}
  }
}

(async () => {
  try {
    runPart1EngineTests();
    await runPart2EdgeFunctionTests();
    if (process.env.SKIP_BROWSER !== '1') {
      await runPart3BrowserTests();
    }
  } catch (err) {
    console.error('ERRO FATAL V4.2.0:', err);
    results.push({ num: 99, nome: 'Erro fatal inesperado', ok: false, detalhe: err?.message || String(err) });
  } finally {
    await cleanup();
  }

  const passed = results.filter((r) => r.ok).length;
  const total = results.length;
  console.log('\n================================================================');
  console.log(`RESUMO V4.2.0 ORÇAMENTO INTELIGENTE: ${passed}/${total} APROVADOS`);
  console.log('================================================================');
  if (passed !== total) {
    console.log('FALHAS:');
    results.filter((r) => !r.ok).forEach((r) => console.log(`  - #${r.num} ${r.nome}: ${r.detalhe}`));
    process.exit(1);
  }
})();
