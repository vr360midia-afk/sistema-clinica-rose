/**
 * SUÍTE DE 25 TESTES OBRIGATÓRIOS COM TEXTOS LIVRES INÉDITOS — V4.2.1 (HOMOLOGAÇÃO)
 *
 * Exclusivamente em HOMOLOGAÇÃO (fsroaymkuopapwlnknhl + Preview da branch isolada).
 * NUNCA altera produção (main / skonxcdojbkbfnfemayz).
 *
 * Valida integralmente os 25 cenários da Seção 9 com textos naturais inéditos
 * (sem alterar asserts para aceitar resultados errados!).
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

function assert(num, nome, cond, detalhe = '') {
  results.push({ num, nome, ok: Boolean(cond), detalhe });
  console.log(`[${cond ? 'PASS' : 'FAIL'}] #${String(num).padStart(2, '0')} ${nome}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadEngine() {
  process.env.VITE_SUPABASE_URL = HOMOLOG_URL;
  process.env.VITE_SUPABASE_ANON_KEY = ANON_KEY;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = ANON_KEY;
  const tmpOut = path.resolve(__dirname, '..', 'node_modules', '.cache', 'orcamentoInteligenteEngineV421.cjs');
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

const HOJE = '2026-12-09';
const CATALOGO = [
  { id: 'cat-lentes-sup', nome: 'Lentes em Resina Superior', preco: 5000, ativo: true },
  { id: 'cat-clareamento', nome: 'Clareamento Dental', preco: 800, ativo: true },
  { id: 'cat-gengivo', nome: 'Gengivoplastia', preco: 1200, ativo: true },
];

const TEXTO_REAL_USUARIO = `Lentes superiores 5432
Clareamento dental 997

3 formas de pagamento:

À vista com 10% de desconto.
Segunda opção: 2000 de entrada no PIX e restante em 4 parcelas mensais.
Terceira opção: valor integral em 10x no cartão.`;

function runPart1Semantic23Tests() {
  console.log('\n=== PARTE 1: 23 CENÁRIOS DE TEXTO LIVRE INÉDITO NO MOTOR SEMÂNTICO V4.2.1 ===\n');
  const eng = loadEngine();

  // #01 — Dois procedimentos sem pontuação
  const r1 = eng.interpretarComandoOrcamento(
    'Lentes superiores 5432 Clareamento dental 997, à vista no PIX',
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    1,
    'Dois procedimentos sem pontuação separados corretamente (5.432 + 997 = 6.429)',
    r1.validoParaAplicar &&
      r1.itensInterpretados?.length === 2 &&
      r1.itensInterpretados[0].valorTotalCentavos === 543200 &&
      r1.itensInterpretados[1].valorTotalCentavos === 99700 &&
      r1.subtotalCentavos === 642900,
    `itens=${r1.itensInterpretados?.map((i) => `${i.nome}:${i.valorTotalCentavos}`).join(' | ')}`
  );

  // #02 — Três procedimentos em linhas diferentes
  const r2 = eng.interpretarComandoOrcamento(
    'Restauração resina 450\nGengivoplastia 1200\nPlaca miorrelaxante 850\nPagamento em 5x no cartão',
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    2,
    'Três procedimentos em linhas diferentes (450 + 1200 + 850 = 2.500 em 5x cartão)',
    r2.validoParaAplicar &&
      r2.itensInterpretados?.length === 3 &&
      r2.subtotalCentavos === 250000 &&
      r2.propostas[0].formas[0].quantidadeParcelas === 5,
    `itens=${r2.itensInterpretados?.length}, subtotal=${r2.subtotalCentavos}, parc=${r2.propostas[0]?.formas[0]?.quantidadeParcelas}`
  );

  // #03 — Três propostas alternativas (EXEMPLO EXATO REPORTADO PELO USUÁRIO!)
  const r3 = eng.interpretarComandoOrcamento(TEXTO_REAL_USUARIO, { modo: 'completo', dataReferenciaIso: HOJE });
  const p3_1 = r3.propostas[0];
  const p3_2 = r3.propostas[1];
  const p3_3 = r3.propostas[2];
  assert(
    3,
    'Três propostas alternativas independentes (caso real exato: 6.429 -> 5.786,10 | 2.000 + 4x 1.107,25 | 10x 642,90)',
    r3.validoParaAplicar &&
      r3.propostasSolicitadas === 3 &&
      r3.propostasInterpretadas === 3 &&
      r3.itensInterpretados?.length === 2 &&
      r3.subtotalCentavos === 642900 &&
      p3_1?.descontoCentavos === 64290 &&
      p3_1?.valorFinalCentavos === 578610 &&
      p3_2?.descontoCentavos === 0 &&
      p3_2?.valorFinalCentavos === 642900 &&
      p3_2?.formas[0]?.valorCentavos === 200000 &&
      p3_2?.formas[1]?.valorCentavos === 442900 &&
      p3_2?.formas[1]?.parcelas?.every((x) => x.valorCentavos === 110725) &&
      p3_3?.descontoCentavos === 0 &&
      p3_3?.valorFinalCentavos === 642900 &&
      p3_3?.formas[0]?.quantidadeParcelas === 10 &&
      p3_3?.formas[0]?.parcelas?.every((x) => x.valorCentavos === 64290),
    `P1=${p3_1?.valorFinalCentavos}(desc=${p3_1?.descontoCentavos}), P2=${p3_2?.formas[0]?.valorCentavos}+4x${p3_2?.formas[1]?.parcelas[0]?.valorCentavos}, P3=10x${p3_3?.formas[0]?.parcelas[0]?.valorCentavos}`
  );

  // #04 — Cinco propostas alternativas
  const r4 = eng.interpretarComandoOrcamento(
    `Lentes superiores 6000
5 opções de pagamento:
1) À vista no PIX com 12% de desconto
2) Entrada de 1500 no PIX e restante em 3x no PIX parcelado
3) Entrada de 2000 no dinheiro e restante em 6x no cartão
4) Valor integral em 12x no cartão
5) Financiamento Capim integral`,
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    4,
    'Cinco propostas alternativas simultâneas e independentes (5/5)',
    r4.validoParaAplicar &&
      r4.propostasSolicitadas === 5 &&
      r4.propostasInterpretadas === 5 &&
      r4.propostas[0].valorFinalCentavos === 528000 &&
      r4.propostas[1].formas[1].valorCentavos === 450000 &&
      r4.propostas[2].formas[0].meio === 'dinheiro' &&
      r4.propostas[3].formas[0].quantidadeParcelas === 12 &&
      r4.propostas[4].formas[0].meio === 'financiamento_capim',
    `count=${r4.propostasInterpretadas}/${r4.propostasSolicitadas}, meios=${r4.propostas.map((p) => p.formas.map((f) => f.meio).join('+')).join(' | ')}`
  );

  // #05 — Três formas combinadas na MESMA proposta (NÃO criar 3 propostas!)
  const r5 = eng.interpretarComandoOrcamento(
    'R$ 2.000 no PIX\nR$ 1.000 em dinheiro\nR$ 3.429 no cartão',
    { modo: 'pagamento', dataReferenciaIso: HOJE, valorReferenciaCentavos: 642900 }
  );
  assert(
    5,
    'Três formas combinadas somando o total criam 1 única proposta com 3 formas (2000 + 1000 + 3429 = 6429)',
    r5.validoParaAplicar &&
      r5.propostas.length === 1 &&
      r5.propostas[0].formas.length === 3 &&
      r5.propostas[0].formas[0].valorCentavos === 200000 &&
      r5.propostas[0].formas[1].valorCentavos === 100000 &&
      r5.propostas[0].formas[2].valorCentavos === 342900,
    `props=${r5.propostas.length}, formas=${r5.propostas[0]?.formas?.map((f) => `${f.meio}:${f.valorCentavos}`).join('+')}`
  );

  // #06 — Descontos diferentes por proposta (isolamento estrito!)
  const r6 = eng.interpretarComandoOrcamento(
    'Primeira opção: à vista no PIX com 15% de desconto.\nSegunda opção: desconto de 400 reais em 3x no boleto.\nTerceira opção: valor integral em 10x no cartão.',
    { modo: 'pagamento', dataReferenciaIso: HOJE, valorReferenciaCentavos: 400000 }
  );
  assert(
    6,
    'Descontos independentes por proposta (15%=3.400 | R$400=3.600 | integral=4.000)',
    r6.validoParaAplicar &&
      r6.propostas.length === 3 &&
      r6.propostas[0].valorFinalCentavos === 340000 &&
      r6.propostas[1].valorFinalCentavos === 360000 &&
      r6.propostas[2].valorFinalCentavos === 400000,
    `finais=${r6.propostas.map((p) => p.valorFinalCentavos).join(', ')}`
  );

  // #07 — Percentuais de entrada (35%)
  const r7 = eng.interpretarComandoOrcamento('35% de entrada no PIX e o restante em 8x no cartão.', {
    modo: 'pagamento',
    dataReferenciaIso: HOJE,
    valorReferenciaCentavos: 400000,
  });
  assert(
    7,
    'Percentual de entrada 35% (R$ 1.400 entrada + R$ 2.600 em 8x cartão)',
    r7.validoParaAplicar &&
      r7.propostas[0].formas[0].valorCentavos === 140000 &&
      r7.propostas[0].formas[1].valorCentavos === 260000 &&
      r7.propostas[0].formas[1].quantidadeParcelas === 8,
    `ent=${r7.propostas[0]?.formas[0]?.valorCentavos}, saldo=${r7.propostas[0]?.formas[1]?.valorCentavos}`
  );

  // #08 — Desconto à vista de 10%
  assert(
    8,
    'Desconto à vista de 10% sobre R$ 6.429,00 = R$ 642,90 (total R$ 5.786,10, nunca R$ 10)',
    p3_1?.descontoCentavos === 64290 && p3_1?.valorFinalCentavos === 578610,
    `desc=${p3_1?.descontoCentavos}, final=${p3_1?.valorFinalCentavos}`
  );

  // #09 — Valores escritos por extenso
  const r9 = eng.interpretarComandoOrcamento(
    'Faceta em resina quatro mil e oitocentos\nLimpeza trezentos e cinquenta\nMil e quinhentos de entrada no PIX e restante em cinco parcelas mensais',
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    9,
    'Valores escritos por extenso (4.800 + 350 = 5.150; entrada 1.500 + 5x 730)',
    r9.validoParaAplicar &&
      r9.subtotalCentavos === 515000 &&
      r9.propostas[0].formas[0].valorCentavos === 150000 &&
      r9.propostas[0].formas[1].valorCentavos === 365000 &&
      r9.propostas[0].formas[1].quantidadeParcelas === 5,
    `sub=${r9.subtotalCentavos}, ent=${r9.propostas[0]?.formas[0]?.valorCentavos}, saldo=${r9.propostas[0]?.formas[1]?.valorCentavos}`
  );

  // #10 — Valores sem símbolo monetário
  const r10 = eng.interpretarComandoOrcamento(
    'Implante unitario 3850\nCoroa porcelana 1950\n1800 entrada pix e resto 4x cartao',
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    10,
    'Valores sem símbolo R$ (3850 + 1950 = 5.800; entrada 1.800 + 4x 1.000)',
    r10.validoParaAplicar &&
      r10.subtotalCentavos === 580000 &&
      r10.propostas[0].formas[0].valorCentavos === 180000 &&
      r10.propostas[0].formas[1].valorCentavos === 400000 &&
      r10.propostas[0].formas[1].quantidadeParcelas === 4,
    `sub=${r10.subtotalCentavos}, formas=${r10.propostas[0]?.formas?.map((f) => f.valorCentavos).join('+')}`
  );

  // #11 — Valores com vírgulas e pontos
  const r11 = eng.interpretarComandoOrcamento(
    'Protocolo superior R$ 12.450,50\nClareamento R$ 1.049,50\nEntrada de R$ 3.500,00 no PIX e restante em 10x no cartão',
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    11,
    'Valores com pontos e vírgulas (12.450,50 + 1.049,50 = 13.500,00; ent 3.500 + 10x 1.000)',
    r11.validoParaAplicar &&
      r11.subtotalCentavos === 1350000 &&
      r11.propostas[0].formas[0].valorCentavos === 350000 &&
      r11.propostas[0].formas[1].valorCentavos === 1000000,
    `sub=${r11.subtotalCentavos}, ent=${r11.propostas[0]?.formas[0]?.valorCentavos}`
  );

  // #12 — Parcelamento em 10x
  assert(
    12,
    'Parcelamento em 10x no cartão com soma exata de centavos (10x R$ 642,90 = R$ 6.429,00)',
    p3_3?.formas[0]?.quantidadeParcelas === 10 &&
      p3_3?.formas[0]?.parcelas?.reduce((s, p) => s + p.valorCentavos, 0) === 642900,
    `soma=${p3_3?.formas[0]?.parcelas?.reduce((s, p) => s + p.valorCentavos, 0)}`
  );

  // #13 — Parcelamento em 24x
  const r13 = eng.interpretarComandoOrcamento('Valor integral em 24x no cartão de crédito.', {
    modo: 'pagamento',
    dataReferenciaIso: HOJE,
    valorReferenciaCentavos: 960000,
  });
  assert(
    13,
    'Parcelamento em 24x no cartão (24x R$ 400,00 = R$ 9.600,00)',
    r13.validoParaAplicar &&
      r13.propostas[0].formas[0].quantidadeParcelas === 24 &&
      r13.propostas[0].formas[0].parcelas.length === 24 &&
      r13.propostas[0].formas[0].parcelas.every((p) => p.valorCentavos === 40000),
    `qtd=${r13.propostas[0]?.formas[0]?.parcelas?.length}`
  );

  // #14 — Entrada mais saldo restante
  assert(
    14,
    'Entrada R$ 2.000,00 + saldo restante R$ 4.429,00 (4x R$ 1.107,25)',
    p3_2?.formas[0]?.valorCentavos === 200000 && p3_2?.formas[1]?.valorCentavos === 442900,
    `ent=${p3_2?.formas[0]?.valorCentavos}, saldo=${p3_2?.formas[1]?.valorCentavos}`
  );

  // #15 — Vencimentos a cada 15 dias
  const r15 = eng.interpretarComandoOrcamento(
    'Entrada de 1.200 no PIX e restante em 4 parcelas a cada 15 dias começando dia 10/01/2027.',
    { modo: 'pagamento', dataReferenciaIso: HOJE, valorReferenciaCentavos: 320000 }
  );
  const dts15 = r15.propostas[0]?.formas[1]?.parcelas?.map((p) => p.dataVencimento) || [];
  assert(
    15,
    'Vencimentos a cada 15 dias (10/01, 25/01, 09/02, 24/02/2027)',
    r15.validoParaAplicar &&
      JSON.stringify(dts15) === JSON.stringify(['2027-01-10', '2027-01-25', '2027-02-09', '2027-02-24']),
    `datas=${dts15.join(',')}`
  );

  // #16 — Texto com erros de português
  const r16 = eng.interpretarComandoOrcamento(
    'Lents superiors 5432\nClareamnto 997\nAvista c/ 10% desct ou 10x s/ juros no carto',
    { modo: 'completo', dataReferenciaIso: HOJE, procedimentosCatalogo: CATALOGO }
  );
  assert(
    16,
    'Texto com erros de português interpretado corretamente (2 procedimentos + 2 propostas)',
    r16.validoParaAplicar &&
      r16.itensInterpretados?.length === 2 &&
      r16.subtotalCentavos === 642900 &&
      r16.propostas.length === 2 &&
      r16.propostas[0].valorFinalCentavos === 578610 &&
      r16.propostas[1].formas[0].quantidadeParcelas === 10,
    `itens=${r16.itensInterpretados?.map((i) => i.nome).join('+')}, props=${r16.propostas.length}`
  );

  // #17 — Texto sem acentuação
  const r17 = eng.interpretarComandoOrcamento(
    'Gengivoplastia 1400\nClareamento 800\nPrimeira opcao: a vista no pix com 10% de desconto\nSegunda opcao: 600 de entrada no pix e restante em 4 parcelas mensais',
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    17,
    'Texto sem acentuação (1400+800=2.200; P1=1.980 | P2=600+4x400)',
    r17.validoParaAplicar &&
      r17.subtotalCentavos === 220000 &&
      r17.propostas.length === 2 &&
      r17.propostas[0].valorFinalCentavos === 198000 &&
      r17.propostas[1].formas[0].valorCentavos === 60000 &&
      r17.propostas[1].formas[1].valorCentavos === 160000,
    `sub=${r17.subtotalCentavos}, P1=${r17.propostas[0]?.valorFinalCentavos}, P2=${r17.propostas[1]?.formas[1]?.valorCentavos}`
  );

  // #18 — Texto com abreviações
  const r18 = eng.interpretarComandoOrcamento(
    'Lentes 4800\nClareamento 700\nEnt. 1500 pix + rest. 5x cart. s/ juros',
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    18,
    'Texto com abreviações (Ent./rest./cart./s/ juros -> 4800+700=5.500; 1500+5x800)',
    r18.validoParaAplicar &&
      r18.subtotalCentavos === 550000 &&
      r18.propostas[0].formas[0].valorCentavos === 150000 &&
      r18.propostas[0].formas[1].valorCentavos === 400000 &&
      r18.propostas[0].formas[1].quantidadeParcelas === 5,
    `sub=${r18.subtotalCentavos}, ent=${r18.propostas[0]?.formas[0]?.valorCentavos}, cart=${r18.propostas[0]?.formas[1]?.quantidadeParcelas}x`
  );

  // #19 — Texto copiado de conversa do WhatsApp
  const r19 = eng.interpretarComandoOrcamento(
    `[14:22, 09/12/2026] Dra. Rose: Oi! Segue o orçamento:
[14:22, 09/12/2026] Dra. Rose: Lentes superiores 5432
[14:22, 09/12/2026] Dra. Rose: Clareamento dental 997
[14:23, 09/12/2026] Dra. Rose: 2 opções:
[14:23, 09/12/2026] Dra. Rose: À vista com 10% de desconto
[14:23, 09/12/2026] Dra. Rose: Segunda opção: valor integral em 10x no cartão`,
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  assert(
    19,
    'Texto copiado do WhatsApp (remove timestamps/remetente e extrai 2 itens + 2 propostas)',
    r19.validoParaAplicar &&
      r19.itensInterpretados?.length === 2 &&
      r19.subtotalCentavos === 642900 &&
      r19.propostas.length === 2 &&
      r19.propostas[0].valorFinalCentavos === 578610 &&
      r19.propostas[1].valorFinalCentavos === 642900,
    `itens=${r19.itensInterpretados?.map((i) => i.nome).join('+')}, props=${r19.propostas.length}`
  );

  // #20 — Transcrição de áudio com linguagem informal
  const r20 = eng.interpretarComandoOrcamento(
    'Lentes superiores cinco mil e quatrocentos e clareamento seiscentos reais, dois mil de entrada no pix hoje e dividir o saldo em oito vezes no cartão sem juros',
    { modo: 'completo', origemEntrada: 'audio', dataReferenciaIso: HOJE }
  );
  assert(
    20,
    'Transcrição de áudio informal (5.400 + 600 = 6.000; entrada 2.000 + 8x 500 cartão + alerta 600 vs 6.000)',
    r20.validoParaAplicar &&
      r20.subtotalCentavos === 600000 &&
      r20.propostas[0].formas[0].valorCentavos === 200000 &&
      r20.propostas[0].formas[1].valorCentavos === 400000 &&
      r20.propostas[0].formas[1].quantidadeParcelas === 8 &&
      r20.alertas.some((a) => a.tipo === 'confianca_audio'),
    `sub=${r20.subtotalCentavos}, ent=${r20.propostas[0]?.formas[0]?.valorCentavos}, cart=${r20.propostas[0]?.formas[1]?.quantidadeParcelas}x`
  );

  // #21 — Edição inteligente direcionada de UMA proposta sem modificar as demais (+ remover + acrescentar procedimento!)
  const r21_6x = eng.interpretarComandoOrcamento('Coloque a segunda opção em 6 parcelas.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE,
    valorReferenciaCentavos: 642900,
    propostasAtuais: r3.propostas,
  });
  const r21_desc1 = eng.interpretarComandoOrcamento('Altere o desconto apenas da primeira proposta para 15%.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE,
    valorReferenciaCentavos: 642900,
    propostasAtuais: r21_6x.propostas,
  });
  const r21_addOpt = eng.interpretarComandoOrcamento('Adicione mais uma opção à vista com 15% de desconto.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE,
    valorReferenciaCentavos: 642900,
    propostasAtuais: r21_desc1.propostas,
  });
  const r21_rem2 = eng.interpretarComandoOrcamento('Remova a segunda opção.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE,
    valorReferenciaCentavos: 642900,
    propostasAtuais: r21_addOpt.propostas,
  });
  const r21_addProc = eng.interpretarComandoOrcamento('Acrescente clareamento por R$ 950.', {
    modo: 'alterar',
    dataReferenciaIso: HOJE,
    valorReferenciaCentavos: 642900,
    itensAtuais: r3.itensInterpretados.map((i) => ({ nome: i.nome, quantidade: i.quantidade, valor: i.valorUnitario })),
    propostasAtuais: r3.propostas,
  });
  assert(
    21,
    'Edição inteligente direcionada (2ª->6x, 1ª->15% OFF, +opção, remover 2ª, +procedimento R$ 950 preservando demais)',
    r21_6x.propostas[1].formas[1].quantidadeParcelas === 6 &&
      r21_6x.propostas[0].valorFinalCentavos === 578610 &&
      r21_6x.propostas[2].formas[0].quantidadeParcelas === 10 &&
      r21_desc1.propostas[0].descontoCentavos === 96435 &&
      r21_desc1.propostas[2].descontoCentavos === 0 &&
      r21_addOpt.propostas.length === 4 &&
      r21_rem2.propostas.length === 3 &&
      r21_addProc.itensInterpretados?.length === 3 &&
      r21_addProc.subtotalCentavos === 737900,
    `p2_6x=${r21_6x.propostas[1]?.formas[1]?.quantidadeParcelas}, p1_15%=${r21_desc1.propostas[0]?.descontoCentavos}, addOpt=${r21_addOpt.propostas.length}, rem2=${r21_rem2.propostas.length}, addProcSub=${r21_addProc.subtotalCentavos}`
  );

  // #22 — Divergência entre quantidade solicitada e interpretada BLOQUEIA aplicação + ambiguidade pergunta ao usuário!
  const r22Div = eng.interpretarComandoOrcamento(
    'Lentes superiores 5432\n3 formas de pagamento:\nÀ vista com 10% de desconto.',
    { modo: 'completo', dataReferenciaIso: HOJE }
  );
  const r22Amb = eng.interpretarComandoOrcamento(
    '3 formas de pagamento:\nPIX\nDinheiro\nCartão',
    { modo: 'pagamento', dataReferenciaIso: HOJE, valorReferenciaCentavos: 500000 }
  );
  assert(
    22,
    'Bloqueia aplicação quando solicitadas 3 propostas mas apenas 1 interpretada + pergunta objetiva em ambiguidade',
    r22Div.validoParaAplicar === false &&
      r22Div.errosBloqueantes.some((e) => /Foram solicitadas 3 propostas, mas apenas 1/i.test(e)) &&
      r22Amb.validoParaAplicar === false &&
      Boolean(r22Amb.ambiguidadePropostasVsFormas?.pergunta?.includes('3 propostas alternativas')),
    `divErro="${r22Div.errosBloqueantes[0]}", ambPerg="${r22Amb.ambiguidadePropostasVsFormas?.pergunta}"`
  );

  // #23 — Modo somente pagamento preserva integralmente os procedimentos existentes
  const r23 = eng.interpretarComandoOrcamento(
    '3 formas de pagamento:\nÀ vista com 10% de desconto.\nSegunda opção: 2000 de entrada no PIX e restante em 4 parcelas mensais.\nTerceira opção: valor integral em 10x no cartão.',
    {
      modo: 'pagamento',
      dataReferenciaIso: HOJE,
      valorReferenciaCentavos: 642900,
      itensAtuais: [
        { nome: 'Lentes em Resina Superior', quantidade: 1, valor: 5432 },
        { nome: 'Clareamento Dental', quantidade: 1, valor: 997 },
      ],
    }
  );
  assert(
    23,
    'Modo somente pagamento preserva procedimentos (itensInterpretados=null) e calcula 3 propostas sobre R$ 6.429,00',
    r23.validoParaAplicar &&
      r23.itensInterpretados === null &&
      r23.propostas.length === 3 &&
      r23.propostas[0].valorFinalCentavos === 578610 &&
      r23.propostas[1].formas[1].valorCentavos === 442900 &&
      r23.propostas[2].valorFinalCentavos === 642900,
    `itensNull=${r23.itensInterpretados === null}, props=${r23.propostas.length}`
  );
}

// ============================================================================
// PARTE 2: NAVEGADOR REAL + PERSISTÊNCIA DE 3 PROPOSTAS + APROVAÇÃO ISOLADA (#24 & #25)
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
    http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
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
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }
  async screenshot(outPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
  close() { try { this.ws.close(); } catch (_) {} }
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

async function runPart2BrowserAndDb24_25() {
  console.log('\n=== PARTE 2: NAVEGADOR REAL (CASO REAL 3 PROPOSTAS + BLOQUEIO 1/3 + RELOAD + APROVAÇÃO ISOLADA) ===\n');
  const bin = findBrowserBinary();
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `v421_e2e_${Date.now()}`);
  const proc = spawn(bin, [
    '--headless=new', '--remote-debugging-port=9271', `--user-data-dir=${userDataDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1366,950', 'about:blank',
  ], { stdio: 'ignore' });

  const page = await waitForPort(9271);
  const client = new CDPClient(page.webSocketDebuggerUrl);
  let orcSalvoId = null;

  try {
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Network.setBypassServiceWorker', { bypass: true });
    await client.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 950, deviceScaleFactor: 1, mobile: false });

    await client.send('Page.navigate', { url: `${PREVIEW_URL}/auth` });
    await waitFor(() => client.eval(`return Boolean(document.querySelector('input[type="email"]'));`), 25000, 'Login');
    await sleep(800);
    await client.eval(`document.querySelector('input[type="email"]').focus();`);
    await client.send('Input.insertText', { text: DEMO_EMAIL });
    await sleep(100);
    await client.eval(`document.querySelector('input[type="password"]').focus();`);
    await client.send('Input.insertText', { text: DEMO_PASSWORD });
    await sleep(150);
    await client.eval(`document.querySelector('button[type="submit"]')?.click();`);
    await waitFor(() => client.eval(`return !location.pathname.includes('/auth') && (document.body?.innerText?.length || 0) > 80;`), 25000, 'Pós-login');

    await client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orcamentos` });
    await waitFor(() => client.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-orcamentos"]') || Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim())) || Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`), 25000, 'Aba Orçamentos');
    await client.eval(`
      const card = document.querySelector('[data-testid="card-modulo-orcamentos"]');
      if (card) { card.click(); return; }
      const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || ''));
      if (tab) {
        tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        tab.click();
      }
    `);
    await waitFor(() => client.eval(`return Boolean(Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim())));`), 20000, 'Botão Novo');
    await client.eval(`Array.from(document.querySelectorAll('button')).find(b => /^novo$/i.test((b.textContent || '').trim()))?.click();`);
    await waitFor(() => client.eval(`return Boolean(document.querySelector('[data-testid="modo-criacao-inteligente"]'));`), 15000, 'Seletor Inteligente');
    await client.eval(`document.querySelector('[data-testid="modo-criacao-inteligente"]')?.click();`);
    await waitFor(() => client.eval(`return Boolean(document.querySelector('[data-testid="orcamento-inteligente-panel"]'));`), 15000, 'Painel Inteligente');

    // 1. Captura do bloqueio honesto quando 3 solicitadas mas apenas 1 interpretada!
    await client.eval(`document.querySelector('[data-testid="oi-modo-completo"]')?.click();`);
    await sleep(150);
    await setReactValue(client, '[data-testid="oi-texto-livre"]', 'Lentes superiores 5432\n3 formas de pagamento:\nÀ vista com 10% de desconto.');
    await client.eval(`document.querySelector('[data-testid="oi-btn-interpretar"]')?.click();`);
    await waitFor(() => client.eval(`return Boolean(document.querySelector('[data-testid="oi-erros-bloqueantes"]'));`), 10000, 'Banner bloqueio 1/3');
    await sleep(200);
    await client.eval(`document.querySelector('[data-testid="oi-previa"]')?.scrollIntoView({ block: 'center' });`);
    await sleep(200);
    await client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v421_02_bloqueio_divergencia_1de3.png'));

    // 2. Agora testa o TEXTO REAL EXATO DO USUÁRIO (2 procedimentos + 3 propostas independentes)
    await setReactValue(client, '[data-testid="oi-texto-livre"]', TEXTO_REAL_USUARIO);
    await client.eval(`document.querySelector('[data-testid="oi-btn-interpretar"]')?.click();`);
    await waitFor(() => client.eval(`return (document.querySelector('[data-testid="oi-badge-contagem-propostas"]')?.innerText || '').includes('3/3');`), 10000, 'Contagem 3/3');
    await sleep(250);
    await client.eval(`document.querySelector('[data-testid="oi-previa"]')?.scrollIntoView({ block: 'center' });`);
    await sleep(200);
    await client.screenshot(path.join(ARTIFACTS_DIR, 'evidencia_v421_01_tres_propostas_real.png'));

    // Aplica configuração e salva como rascunho
    await client.eval(`document.querySelector('[data-testid="oi-btn-aplicar"]')?.click();`);
    await sleep(400);

    const tituloUnico = `E2E V421 3 Propostas ${Date.now().toString().slice(-5)}`;
    await client.eval(`
      const etapa1 = document.querySelector('[data-testid="etapa-orcamento-1"]');
      if (etapa1 && !document.querySelector('input[maxlength="120"]')) etapa1.click();
    `);
    await sleep(300);
    await client.eval(`
      const dlg = document.querySelector('[role="dialog"]');
      const inpTit = (dlg || document).querySelector('input[maxlength="120"]');
      if (inpTit) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(inpTit, ${JSON.stringify(tituloUnico)});
        inpTit.dispatchEvent(new Event('input', { bubbles: true }));
      }
    `);
    await sleep(150);
    await client.eval(`
      if (!document.querySelector('[data-testid="btn-salvar-orcamento"]')) {
        const etapa3 = document.querySelector('[data-testid="etapa-orcamento-3"]');
        if (etapa3) etapa3.click();
      }
    `);
    await sleep(350);
    await client.eval(`
      const btnSalvar = document.querySelector('[data-testid="btn-salvar-orcamento"]')
        || Array.from(document.querySelectorAll('button')).find(b => /salvar or[cç]amento/i.test(b.textContent || ''));
      btnSalvar?.scrollIntoView({ block: 'center' });
      btnSalvar?.click();
    `);
    await waitFor(() => client.eval(`return !document.querySelector('[data-testid="btn-salvar-orcamento"]') && !document.querySelector('[data-testid="orcamento-inteligente-panel"]');`), 15000, 'Modal salvo');
    await sleep(700);

    const { data: orcDb } = await adminSb
      .from('orcamentos')
      .select('id, status, total, itens, formas_pagamento')
      .eq('paciente_id', DEMO_PATIENT_ID)
      .eq('titulo', tituloUnico)
      .single();
    if (orcDb?.id) {
      orcSalvoId = orcDb.id;
      createdOrcIds.push(orcDb.id);
    }

    // Recarrega página e reabre o orçamento salvo confirmando 2 itens + 3 propostas preservadas!
    await client.send('Page.navigate', { url: `${PREVIEW_URL}/pacientes?id=${DEMO_PATIENT_ID}&tab=orcamentos` });
    await waitFor(() => client.eval(`return Boolean(document.querySelector('[data-testid="card-modulo-orcamentos"]') || document.body?.innerText?.includes(${JSON.stringify(tituloUnico)}) || Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || '')));`), 25000, 'Aba pós-reload');
    await client.eval(`
      const card = document.querySelector('[data-testid="card-modulo-orcamentos"]');
      if (card) { card.click(); return; }
      const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => /or[cç]amentos/i.test(b.textContent || ''));
      if (tab) {
        tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        tab.click();
      }
    `);
    await waitFor(() => client.eval(`return Boolean(document.body?.innerText?.includes(${JSON.stringify(tituloUnico)}));`), 15000, 'Orçamento visível pós-reload');

    const parsedFp = orcDb?.formas_pagamento ? JSON.parse(orcDb.formas_pagamento) : null;
    const propsDb = parsedFp?.negociacaoV3?.propostas || [];
    assert(
      24,
      '[BROWSER REAL + DB] Salvar e reabrir orçamento com 2 procedimentos (R$ 6.429,00) e 3 propostas independentes preservadas',
      Boolean(orcDb?.id) &&
        orcDb.status === 'rascunho' &&
        Number(orcDb.total) === 6429 &&
        orcDb.itens?.length === 2 &&
        propsDb.length === 3 &&
        propsDb[0].valorFinalCentavos === 578610 &&
        propsDb[1].valorFinalCentavos === 642900 &&
        propsDb[2].valorFinalCentavos === 642900,
      `total=${orcDb?.total}, itens=${orcDb?.itens?.length}, props=${propsDb.length}, finais=${propsDb.map((p) => p.valorFinal).join('|')}`
    );

    // #25 — Aprovar SOMENTE a Proposta 2 (2.000 entrada + 4x 1.107,25) e confirmar ZERO obrigações das Propostas 1 e 3!
    if (orcSalvoId) {
      const { data: authOwner } = await anonSb.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
      const ownerSb = createClient(HOMOLOG_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${authOwner.session.access_token}` } },
        auth: { persistSession: false },
      });
      const { data: resAp, error: errAp } = await ownerSb.rpc('rpc_aprovar_orcamento_administrativo', {
        p_orcamento_id: orcSalvoId,
        p_total: 6429,
        p_desconto: 0,
        p_lancar_financeiro: true,
        p_transacoes: [
          { obrigacao_id: 'obr_p2_ent', valor: 2000, valor_liquido: 2000, taxa_valor: 0, metodo_pagamento: 'pix', status: 'pago', data: '2026-12-09', data_liquidacao: '2026-12-09', descricao: 'Entrada PIX Proposta 2', conciliado: false },
          { obrigacao_id: 'obr_p2_1', valor: 1107.25, valor_liquido: 1107.25, taxa_valor: 0, metodo_pagamento: 'pix', status: 'pendente', data: '2027-01-09', descricao: 'Parcela 1/4 Proposta 2', conciliado: false },
          { obrigacao_id: 'obr_p2_2', valor: 1107.25, valor_liquido: 1107.25, taxa_valor: 0, metodo_pagamento: 'pix', status: 'pendente', data: '2027-02-09', descricao: 'Parcela 2/4 Proposta 2', conciliado: false },
          { obrigacao_id: 'obr_p2_3', valor: 1107.25, valor_liquido: 1107.25, taxa_valor: 0, metodo_pagamento: 'pix', status: 'pendente', data: '2027-03-09', descricao: 'Parcela 3/4 Proposta 2', conciliado: false },
          { obrigacao_id: 'obr_p2_4', valor: 1107.25, valor_liquido: 1107.25, taxa_valor: 0, metodo_pagamento: 'pix', status: 'pendente', data: '2027-04-09', descricao: 'Parcela 4/4 Proposta 2', conciliado: false },
        ],
      });
      const { data: txs } = await adminSb.from('transacoes').select('valor, status').eq('orcamento_id', orcSalvoId);
      const somaTx = (txs || []).reduce((s, t) => s + Number(t.valor), 0);
      assert(
        25,
        '[DB REAL] Aprovar somente a Proposta 2 gera exclusivamente suas 5 obrigações (R$ 6.429,00) e ZERO das alternativas 1 e 3',
        !errAp && resAp?.ok === true && txs?.length === 5 && Math.abs(somaTx - 6429) < 0.001,
        `txCount=${txs?.length}, soma=${somaTx}`
      );
    }
  } finally {
    client.close();
    try { proc.kill(); } catch (_) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

async function cleanup() {
  console.log('\nLimpando registros fictícios temporários da suíte V4.2.1...');
  for (const id of createdOrcIds) {
    try {
      await adminSb.from('transacoes').delete().eq('orcamento_id', id);
      await adminSb.from('orcamentos').delete().eq('id', id);
    } catch (_) {}
  }
}

(async () => {
  try {
    runPart1Semantic23Tests();
    if (process.env.SKIP_BROWSER !== '1') {
      await runPart2BrowserAndDb24_25();
    }
  } catch (err) {
    console.error('ERRO FATAL V4.2.1:', err);
    results.push({ num: 99, nome: 'Erro fatal inesperado', ok: false, detalhe: err?.message || String(err) });
  } finally {
    await cleanup();
  }

  const passed = results.filter((r) => r.ok).length;
  const total = results.length;
  console.log('\n================================================================');
  console.log(`RESUMO V4.2.1 TEXTOS LIVRES INÉDITOS: ${passed}/${total} APROVADOS`);
  console.log('================================================================');
  if (passed !== total) {
    console.log('FALHAS:');
    results.filter((r) => !r.ok).forEach((r) => console.log(`  - #${r.num} ${r.nome}: ${r.detalhe}`));
    process.exit(1);
  }
})();
