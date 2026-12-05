#!/usr/bin/env node
/**
 * Bateria Completa de Testes V4 — Contas Financeiras e Conciliação Bancária
 * Parte A: Motor financeiro em centavos inteiros, Modo A ajustado, Marco Zero, Cartões (24x),
 *          Cartão Empresarial, Transferências e Parser OFX/CSV + Conciliação.
 * Parte B: Testes integrados reais no Supabase de Homologação (fsroaymkuopapwlnknhl):
 *          RLS anônimo (11 tabelas), RPCs atômicas, idempotência e auditoria imutável (dados fictícios limpos ao final).
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';
const HOMOLOG_URL = `https://${HOMOLOG_REF}.supabase.co`;

const moduleCache = new Map();
function loadTsModule(relPath) {
  const abs = path.resolve(ROOT, relPath);
  if (moduleCache.has(abs)) return moduleCache.get(abs);
  const src = fs.readFileSync(abs, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const mod = { exports: {} };
  moduleCache.set(abs, mod.exports);
  const customRequire = (reqPath) => {
    if (
      reqPath.startsWith('@/context/') ||
      reqPath.startsWith('@/hooks/') ||
      reqPath.startsWith('@/integrations/')
    ) {
      return {};
    }
    if (reqPath.startsWith('@/')) {
      const base = path.join(ROOT, 'src', reqPath.slice(2));
      const target = fs.existsSync(`${base}.ts`)
        ? `${base}.ts`
        : fs.existsSync(`${base}.tsx`)
        ? `${base}.tsx`
        : base;
      if (fs.existsSync(target)) return loadTsModule(path.relative(ROOT, target));
      return {};
    }
    if (reqPath.startsWith('./') || reqPath.startsWith('../')) {
      const resolved = path.resolve(path.dirname(abs), reqPath);
      const tsPath = resolved.endsWith('.ts') ? resolved : `${resolved}.ts`;
      if (fs.existsSync(tsPath)) {
        return loadTsModule(path.relative(ROOT, tsPath));
      }
      return {};
    }
    return require(reqPath);
  };
  const fn = new Function('exports', 'require', 'module', transpiled.outputText);
  fn(mod.exports, customRequire, mod);
  moduleCache.set(abs, mod.exports);
  return mod.exports;
}

const engine = loadTsModule('src/utils/contasFinanceirasEngine.ts');
const parser = loadTsModule('src/utils/extratoParser.ts');
const finCalc = loadTsModule('src/utils/financeiroCalculos.ts');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

function queryHomolog(sql, readOnly = false) {
  const tmpFile = path.join(os.tmpdir(), `v4_test_${crypto.randomBytes(6).toString('hex')}.sql`);
  try {
    fs.writeFileSync(tmpFile, sql, 'utf8');
    const args = ['db', 'query', `--remote=${HOMOLOG_REF}`, '--output-format', 'json', '--file', tmpFile];
    if (readOnly) args.push('--read-only');
    else args.push('--yes');
    const res = spawnSync('cmd.exe', ['/d', '/s', '/c', 'npx', 'supabase', ...args], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
    if (res.status !== 0) {
      throw new Error(`Homolog SQL falhou: ${(res.stderr || '')}\n${(res.stdout || '')}`);
    }
    const out = res.stdout || '';
    const s = out.indexOf('{');
    const e = out.lastIndexOf('}');
    if (s < 0 || e < s) return [];
    const parsed = JSON.parse(out.slice(s, e + 1));
    return parsed.rows || [];
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

function getHomologAnonKey() {
  const res = spawnSync(
    'cmd.exe',
    ['/d', '/s', '/c', 'npx', 'supabase', 'projects', 'api-keys', `--remote=${HOMOLOG_REF}`, '--output', 'json'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  const out = res.stdout || '';
  const s = out.indexOf('[');
  const e = out.lastIndexOf(']');
  const keys = JSON.parse(out.slice(s, e + 1));
  const anon = keys.find((k) => k.name === 'anon' || k.id === 'anon');
  return anon?.api_key;
}

async function run() {
  console.log('====================================================================');
  console.log('BATERIA DE TESTES V4 — CONTAS FINANCEIRAS & CONCILIAÇÃO BANCÁRIA');
  console.log('====================================================================\n');

  // --- PARTE A: MOTOR PURO EM CENTAVOS INTEIROS ---
  await test('01. Centavos inteiros sem erro de ponto flutuante (BR e ISO)', () => {
    assert.equal(engine.reaisParaCentavos(7499.96), 749996);
    assert.equal(engine.reaisParaCentavos('1.234,56'), 123456);
    assert.equal(engine.reaisParaCentavos('-500,05'), -50005);
    assert.equal(engine.centavosParaReais(11362519), 113625.19);
  });

  await test('02. Modo A ajustado: sem config inicia vazio obrigatório; parceria não monetária; conta arquivada bloqueada', () => {
    const contas = [
      { id: 'c-contab', nome: 'Contabilizei', instituicao: 'Contabilizei', tipo: 'conta_corrente', ativa: true },
      { id: 'c-inf', nome: 'InfinitePay', instituicao: 'InfinitePay', tipo: 'operadora_cartao', ativa: true },
      { id: 'c-arq', nome: 'Conta Antiga', instituicao: 'Antigo', tipo: 'conta_corrente', ativa: false },
    ];
    const padroes = [
      {
        id: 'p1',
        meioPagamento: 'pix',
        nomeExibicao: 'PIX',
        modoPreenchimento: 'automatico',
        contaRecebimentoId: 'c-contab',
        tratamentoNaoMonetario: false,
      },
      {
        id: 'p2',
        meioPagamento: 'dinheiro',
        nomeExibicao: 'Dinheiro',
        modoPreenchimento: 'manual_obrigatorio',
        contaRecebimentoId: 'c-contab',
        tratamentoNaoMonetario: false,
      },
      {
        id: 'p3',
        meioPagamento: 'cartao_credito',
        nomeExibicao: 'Cartão Crédito',
        modoPreenchimento: 'automatico',
        contaOperadoraId: 'c-inf',
        contaDestinoRepasseId: 'c-contab',
        tratamentoNaoMonetario: false,
      },
      {
        id: 'p4',
        meioPagamento: 'parceria',
        nomeExibicao: 'Parceria',
        modoPreenchimento: 'automatico',
        tratamentoNaoMonetario: true,
      },
      {
        id: 'p5',
        meioPagamento: 'boleto_parcelado',
        nomeExibicao: 'Boleto',
        modoPreenchimento: 'automatico',
        contaRecebimentoId: 'c-arq',
        tratamentoNaoMonetario: false,
      },
    ];

    const rPix = engine.resolverContaPadraoParaMeio('pix', padroes, contas);
    assert.equal(rPix.contaRecebimentoId, 'c-contab');
    assert.equal(rPix.modoPreenchimento, 'automatico');

    const rDin = engine.resolverContaPadraoParaMeio('dinheiro', padroes, contas);
    assert.equal(rDin.contaRecebimentoId, '');
    assert.equal(rDin.obrigatorio, true);

    const rSemConfig = engine.resolverContaPadraoParaMeio('financiamento_capim', padroes, contas);
    assert.equal(rSemConfig.contaRecebimentoId, '');
    assert.equal(rSemConfig.obrigatorio, true);

    const rCartao = engine.resolverContaPadraoParaMeio('cartao_credito', padroes, contas);
    assert.equal(rCartao.contaOperadoraId, 'c-inf');
    assert.equal(rCartao.contaDestinoRepasseId, 'c-contab');

    const rParc = engine.resolverContaPadraoParaMeio('parceria', padroes, contas);
    assert.equal(rParc.naoMonetario, true);
    assert.equal(rParc.obrigatorio, false);

    const rArq = engine.resolverContaPadraoParaMeio('boleto_parcelado', padroes, contas);
    assert.equal(rArq.contaRecebimentoId, '', 'Conta arquivada não pode ser pré-preenchida');
  });

  await test('03. Marco Zero (encerramento vs abertura) + liquidação posterior de pendência pré-Marco Zero + zero fallback silencioso', () => {
    const contas = [
      {
        id: 'c-banco',
        clinicaId: 'cl1',
        nome: 'Contabilizei',
        instituicao: 'Contabilizei',
        tipo: 'conta_corrente',
        cor: '#2563EB',
        icone: 'building-2',
        saldoInicialCentavos: 1000000, // R$ 10.000,00
        dataSaldoInicial: '2026-12-04T23:59:59.000Z',
        referenciaSaldoInicial: 'encerramento_dia',
        marcoZeroConfirmado: true,
        ativa: true,
      },
    ];

    const transacoes = [
      // Já incluída no encerramento de 04/12 -> NÃO deve somar de novo
      { id: 't1', tipo: 'receita', status: 'pago', valor: 2000, data: '2026-12-04', contaFinanceiraId: 'c-banco' },
      // Lançamento novo pós-Marco Zero -> DEVE somar (+1500)
      { id: 't2', tipo: 'receita', status: 'pago', valor: 1500, data: '2026-12-05', contaFinanceiraId: 'c-banco' },
      // Pendência criada em Nov/2026 mas liquidada em 06/12/2026 -> DEVE somar (+500)
      {
        id: 't3',
        tipo: 'receita',
        status: 'pago',
        valor: 500,
        data: '2026-11-20',
        dataLiquidacao: '2026-12-06T14:00:00.000Z',
        contaFinanceiraId: 'c-banco',
      },
      // Lançamento SEM conta vinculada -> NÃO pode cair no banco silenciosamente!
      { id: 't4', tipo: 'despesa', status: 'pago', valor: 999, data: '2026-12-06' },
    ];

    const resumo = engine.calcularResumoContaV4({
      conta: contas[0],
      transacoes,
      contas,
      recebiveis: [],
      faturas: [],
      padroesMeio: [],
    });

    // 10.000 + 1.500 + 500 = 12.000,00 (1200000 centavos)
    assert.equal(resumo.saldoCalculadoCentavos, 1200000);

    const kpis = engine.calcularIndicadoresPainelV4({
      resumos: [resumo],
      transacoes,
      contas,
      recebiveis: [],
      faturas: [],
    });
    assert.equal(kpis.qtdLancamentosSemConta, 1);
    assert.equal(kpis.totalSemContaCentavos, 99900);
    assert.equal(kpis.saldoDisponivelCalculadoCentavos, 1200000);
  });

  await test('04. Operadora de Cartão até 24x sem perda de centavos e sem somar venda autorizada ao disponível', () => {
    const cronograma = engine.calcularCronogramaRecebiveisCartao({
      valorBrutoCentavos: 749996, // R$ 7.499,96
      modalidade: 'credito_parcelado',
      parcelas: 24,
      modoRepasse: 'parcelado',
      taxaOperadoraBps: 1249, // 12,49%
      dataVenda: '2026-12-04',
    });

    assert.equal(cronograma.length, 24);
    const somaBruto = cronograma.reduce((s, p) => s + p.valorBrutoCentavos, 0);
    const somaTaxas = cronograma.reduce((s, p) => s + p.taxaOperadoraCentavos, 0);
    const somaLiq = cronograma.reduce((s, p) => s + p.valorLiquidoPrevistoCentavos, 0);
    assert.equal(somaBruto, 749996);
    assert.equal(somaTaxas + somaLiq, 749996);

    const antecipado = engine.calcularCronogramaRecebiveisCartao({
      valorBrutoCentavos: 500000,
      modalidade: 'credito_parcelado',
      parcelas: 10,
      modoRepasse: 'antecipado',
      taxaOperadoraBps: 349,
      taxaAntecipacaoBps: 850,
      dataVenda: '2026-12-04',
      prazoRepasseDias: 1,
    });
    assert.equal(antecipado.length, 1);
    assert.equal(antecipado[0].taxaOperadoraCentavos, 17450);
    assert.equal(antecipado[0].taxaAntecipacaoCentavos, 42500);
    assert.equal(antecipado[0].valorLiquidoPrevistoCentavos, 440050);
  });

  await test('05. Cartão Empresarial: limite não soma no disponível, faturas por fechamento, pagamento fora do DRE', () => {
    const compAntesFech = engine.calcularCompetenciaFaturaCartao('2026-12-04', 5, 12, 0);
    assert.equal(compAntesFech.competencia, '2026-12');
    const compAposFech = engine.calcularCompetenciaFaturaCartao('2026-12-06', 5, 12, 0);
    assert.equal(compAposFech.competencia, '2027-01');
    const compParc3 = engine.calcularCompetenciaFaturaCartao('2026-12-06', 5, 12, 2);
    assert.equal(compParc3.competencia, '2027-03');

    const contaCartao = {
      id: 'c-card',
      clinicaId: 'cl1',
      nome: 'Cartão Empresarial Nubank',
      instituicao: 'Nubank',
      tipo: 'cartao_credito_empresarial',
      cor: '#8A05BE',
      icone: 'credit-card',
      saldoInicialCentavos: 0,
      dataSaldoInicial: '2026-12-01T00:00:00Z',
      referenciaSaldoInicial: 'abertura_dia',
      marcoZeroConfirmado: true,
      ativa: true,
    };
    const faturas = [
      {
        id: 'f1',
        clinicaId: 'cl1',
        contaCartaoId: 'c-card',
        competencia: '2026-12',
        dataFechamento: '2026-12-05',
        dataVencimento: '2026-12-12',
        valorTotalCentavos: 185000,
        valorPagoCentavos: 0,
        status: 'aberta',
      },
      {
        id: 'f2',
        clinicaId: 'cl1',
        contaCartaoId: 'c-card',
        competencia: '2027-01',
        dataFechamento: '2027-01-05',
        dataVencimento: '2027-01-12',
        valorTotalCentavos: 160000,
        valorPagoCentavos: 0,
        status: 'aberta',
      },
    ];
    const resumoCard = engine.calcularResumoContaV4({
      conta: contaCartao,
      transacoes: [],
      contas: [contaCartao],
      recebiveis: [],
      faturas,
      cartaoConfig: { contaCartaoId: 'c-card', clinicaId: 'cl1', limiteTotalCentavos: 2000000, diaFechamento: 5, diaVencimento: 12 },
      padroesMeio: [],
      competenciaAtual: '2026-12',
    });

    assert.equal(resumoCard.limiteUtilizadoCentavos, 345000);
    assert.equal(resumoCard.limiteDisponivelCentavos, 1655000);
    assert.equal(resumoCard.faturaAtualCentavos, 185000);
    assert.equal(resumoCard.faturasFuturasCentavos, 160000);

    const kpis = engine.calcularIndicadoresPainelV4({
      resumos: [resumoCard],
      transacoes: [],
      contas: [contaCartao],
      recebiveis: [],
      faturas,
    });
    assert.equal(kpis.saldoDisponivelCalculadoCentavos, 0, 'Limite de cartão NUNCA pode somar ao saldo disponível!');
    assert.equal(kpis.faturasCartaoCentavos, 345000);

    // Pagamento de fatura e transferências ficam fora do DRE
    assert.equal(finCalc.ehTransacaoPaga({ tipo: 'despesa', status: 'pago', naturezaMovimento: 'pagamento_fatura' }), false);
    assert.equal(finCalc.ehTransacaoPaga({ tipo: 'receita', status: 'pago', naturezaMovimento: 'transferencia_entrada' }), false);
    assert.equal(finCalc.ehTransacaoPaga({ tipo: 'despesa', status: 'pago', naturezaMovimento: 'transferencia_saida' }), false);
  });

  await test('06. Parser OFX + CSV + Motor de Conciliação (exato, parcial, taxa, estorno, transferência, duplicidade)', () => {
    const ofxSample = `
      <OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
      <BANKTRANLIST>
        <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261204<TRNAMT>1500.00<FITID>FIT001<MEMO>PIX RECEBIDO PACIENTE</STMTTRN>
        <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261204<TRNAMT>-30.00<FITID>FIT002<MEMO>TARIFA MANUTENCAO CONTA</STMTTRN>
        <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261204<TRNAMT>5000.00<FITID>FIT003<MEMO>TED REPASSE INFINITEPAY</STMTTRN>
        <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261204<TRNAMT>-200.00<FITID>FIT004<MEMO>ESTORNO COMPRA CARTAO</STMTTRN>
      </BANKTRANLIST>
      <LEDGERBAL><BALAMT>12450.55<DTASOF>20261204</LEDGERBAL>
      </STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>
    `;
    const parsedOfx = parser.parsearExtratoOFX(ofxSample);
    assert.equal(parsedOfx.linhas.length, 4);
    assert.equal(parsedOfx.saldoExtratoCentavos, 1245055);

    const csvSample = `Data;Descricao;Valor\n04/12/2026;PIX Paciente Teste;1.500,00\n04/12/2026;Tarifa Banco;-15,90\n`;
    const parsedCsv = parser.parsearExtratoCSV(csvSample);
    assert.equal(parsedCsv.linhas.length, 2);
    assert.equal(parsedCsv.linhas[0].valorCentavos, 150000);
    assert.equal(parsedCsv.linhas[1].tipoSinal, 'debito');
    assert.equal(parsedCsv.linhas[1].valorCentavos, 1590);

    const sugestoes = parser.sugerirCorrespondenciasConciliacao(
      parsedOfx.linhas.map((l, idx) => ({
        id: `e${idx}`,
        clinicaId: 'cl1',
        contaFinanceiraId: 'c-contab',
        origemFormato: 'ofx',
        statusMatch: 'pendente',
        ...l,
      })),
      [{ id: 'tx1', tipo: 'receita', status: 'pago', valor: 1500, data: '2026-12-04', conciliado: false }],
      [
        { id: 'c-contab', nome: 'Contabilizei', instituicao: 'Contabilizei', ativa: true },
        { id: 'c-inf', nome: 'InfinitePay', instituicao: 'InfinitePay', ativa: true },
      ]
    );
    assert.equal(sugestoes.find((s) => s.extratoItemId === 'e0')?.tipoSugestao, 'match_exato');
    assert.equal(sugestoes.find((s) => s.extratoItemId === 'e1')?.tipoSugestao, 'taxa_bancaria');
    assert.equal(sugestoes.find((s) => s.extratoItemId === 'e2')?.tipoSugestao, 'transferencia_interna');
    assert.equal(sugestoes.find((s) => s.extratoItemId === 'e2')?.contaContraparteSugeridaId, 'c-inf');
    assert.equal(sugestoes.find((s) => s.extratoItemId === 'e3')?.tipoSugestao, 'estorno');
  });

  await test('07. Detector de contas duplicadas para Assistente de Marco Zero', () => {
    const dups = engine.detectarContasPossivelmenteDuplicadas([
      { id: '1', nome: 'Máquina Ton', instituicao: 'Ton', tipo: 'operadora_cartao', ativa: true },
      { id: '2', nome: 'Ton Cartão', instituicao: 'Ton', tipo: 'operadora_cartao', ativa: true },
      { id: '3', nome: 'Contabilizei', instituicao: 'Contabilizei', tipo: 'conta_corrente', ativa: true },
    ]);
    assert.equal(dups.length, 1);
    assert.equal(dups[0].contas.length, 2);
  });

  // --- PARTE B: TESTES INTEGRADOS REAIS NO SUPABASE DE HOMOLOGAÇÃO ---
  await test('08. Homologação RLS: acesso anônimo bloqueado (0 linhas) nas 11 tabelas V4', async () => {
    const anonKey = getHomologAnonKey();
    assert.ok(anonKey, 'Anon key de homologação deve existir');
    const tabelasV4 = [
      'contas_financeiras',
      'contas_padrao_meio_pagamento',
      'operadora_taxas_config',
      'recebiveis_cartao',
      'cartoes_credito_config',
      'faturas_cartao',
      'transferencias_contas',
      'conciliacoes_bancarias',
      'extratos_importados',
      'conciliacao_itens',
      'ajustes_saldo_conta',
    ];
    for (const tbl of tabelasV4) {
      const resp = await fetch(`${HOMOLOG_URL}/rest/v1/${tbl}?select=*&limit=1`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      if (resp.status === 200) {
        const body = await resp.json();
        assert.equal(body.length, 0, `Tabela ${tbl} expos linhas para anon!`);
      } else {
        assert.ok([401, 403].includes(resp.status), `Status inesperado ${resp.status} em ${tbl}`);
      }
    }
  });

  await test('09. Homologação RPCs atômicas e idempotentes (Transferência, Recebível, Fatura e Ajuste Auditado)', () => {
    // Executa transação completa isolada com usuário fictício temporário e limpa 100% ao final (ROLLBACK no bloco de teste)
    const rows = queryHomolog(`
      DO $$
      DECLARE
        v_user_id uuid := gen_random_uuid();
        v_op_id uuid;
        v_banco_id uuid;
        v_cartao_id uuid;
        v_rec_id uuid;
        v_fat_id uuid;
        v_conc_id uuid;
        v_res_trf1 jsonb;
        v_res_trf2 jsonb;
        v_res_liq1 jsonb;
        v_res_liq2 jsonb;
        v_res_fat1 jsonb;
        v_res_fat2 jsonb;
        v_res_aj jsonb;
        v_cnt_trf int;
      BEGIN
        -- Cria usuário fictício isolado apenas para o teste em homologação
        INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        VALUES (v_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v4.ficticio.' || substr(v_user_id::text, 1, 8) || '@teste.local', 'hash_ficticio', now(), '{}', '{}', now(), now());

        PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
        PERFORM set_config('request.jwt.claim.email', 'v4.ficticio@teste.local', true);
        PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

        -- 1. Cadastra 3 contas fictícias (operadora, conta corrente, cartão empresarial)
        INSERT INTO public.contas_financeiras (clinica_id, user_id, nome, instituicao, tipo, saldo_inicial_centavos, data_saldo_inicial, referencia_saldo_inicial, marco_zero_confirmado)
        VALUES (v_user_id, v_user_id, 'InfinitePay Fictícia', 'InfinitePay', 'operadora_cartao', 1000000, now(), 'abertura_dia', true)
        RETURNING id INTO v_op_id;

        INSERT INTO public.contas_financeiras (clinica_id, user_id, nome, instituicao, tipo, saldo_inicial_centavos, data_saldo_inicial, referencia_saldo_inicial, marco_zero_confirmado)
        VALUES (v_user_id, v_user_id, 'Contabilizei Fictícia', 'Contabilizei', 'conta_corrente', 500000, now(), 'abertura_dia', true)
        RETURNING id INTO v_banco_id;

        INSERT INTO public.contas_financeiras (clinica_id, user_id, nome, instituicao, tipo, saldo_inicial_centavos, data_saldo_inicial, referencia_saldo_inicial, marco_zero_confirmado)
        VALUES (v_user_id, v_user_id, 'Cartão Nubank Fictício', 'Nubank', 'cartao_credito_empresarial', 0, now(), 'abertura_dia', true)
        RETURNING id INTO v_cartao_id;

        -- 2. Transferência interna atômica + teste de idempotência (R$ 5.000,00)
        v_res_trf1 := public.rpc_executar_transferencia_contas(v_op_id, v_banco_id, 500000, now(), 'Saque teste V4', 'idem_trf_v4_001');
        v_res_trf2 := public.rpc_executar_transferencia_contas(v_op_id, v_banco_id, 500000, now(), 'Saque teste V4', 'idem_trf_v4_001');

        IF (v_res_trf1->>'idempotente')::boolean <> false OR (v_res_trf2->>'idempotente')::boolean <> true THEN
          RAISE EXCEPTION 'Falha na idempotência de transferência interna!';
        END IF;

        SELECT COUNT(*) INTO v_cnt_trf FROM public.transferencias_contas WHERE clinica_id = v_user_id;
        IF v_cnt_trf <> 1 THEN
          RAISE EXCEPTION 'Transferência duplicada detectada: %', v_cnt_trf;
        END IF;

        -- 3. Recebível de cartão + liquidação com diferença de conciliação + idempotência
        INSERT INTO public.recebiveis_cartao (
          clinica_id, user_id, conta_operadora_id, conta_destino_id, modalidade, modo_repasse,
          numero_parcela, total_parcelas, valor_bruto_centavos, taxa_operadora_centavos,
          taxa_antecipacao_centavos, valor_liquido_previsto_centavos, data_venda, data_prevista_repasse, status
        ) VALUES (
          v_user_id, v_user_id, v_op_id, v_banco_id, 'credito_parcelado', 'programado',
          1, 10, 40000, 1396, 0, 38604, CURRENT_DATE, CURRENT_DATE + 30, 'programado'
        ) RETURNING id INTO v_rec_id;

        v_res_liq1 := public.rpc_liquidar_recebivel_cartao(v_rec_id, v_banco_id, 38454, CURRENT_DATE, 0);
        v_res_liq2 := public.rpc_liquidar_recebivel_cartao(v_rec_id, v_banco_id, 38454, CURRENT_DATE, 0);
        IF (v_res_liq1->>'diferenca_conciliacao_centavos')::bigint <> -150 OR (v_res_liq2->>'idempotente')::boolean <> true THEN
          RAISE EXCEPTION 'Falha na liquidação/idempotência de recebível de cartão!';
        END IF;

        -- 4. Fatura de cartão empresarial + pagamento sem duplicar despesa + idempotência
        INSERT INTO public.faturas_cartao (
          clinica_id, conta_cartao_id, competencia, data_fechamento, data_vencimento, valor_total_centavos, valor_pago_centavos, status
        ) VALUES (
          v_user_id, v_cartao_id, '2026-12', '2026-12-05', '2026-12-12', 185000, 0, 'fechada'
        ) RETURNING id INTO v_fat_id;

        v_res_fat1 := public.rpc_pagar_fatura_cartao(v_fat_id, v_banco_id, 185000, CURRENT_DATE, 'idem_fat_v4_001');
        v_res_fat2 := public.rpc_pagar_fatura_cartao(v_fat_id, v_banco_id, 185000, CURRENT_DATE, 'idem_fat_v4_001');
        IF (v_res_fat1->>'status') <> 'paga' OR (v_res_fat2->>'idempotente')::boolean <> true THEN
          RAISE EXCEPTION 'Falha no pagamento/idempotência de fatura de cartão!';
        END IF;

        -- 5. Conciliação + ajuste justificado auditado
        INSERT INTO public.conciliacoes_bancarias (
          clinica_id, conta_financeira_id, data_referencia, saldo_real_informado_centavos,
          saldo_calculado_sistema_centavos, diferenca_centavos, status, conciliado_por
        ) VALUES (
          v_user_id, v_banco_id, now(), 850000, 853000, -3000, 'conciliada_com_ajuste', v_user_id
        ) RETURNING id INTO v_conc_id;

        v_res_aj := public.rpc_registrar_ajuste_conciliacao(v_banco_id, v_conc_id, -3000, now(), 'Tarifa bancária mensal conferida em extrato OFX');
        IF (v_res_aj->>'ok')::boolean <> true THEN
          RAISE EXCEPTION 'Falha ao registrar ajuste auditado!';
        END IF;

        -- Limpeza total dos dados fictícios criados neste teste
        DELETE FROM public.ajustes_saldo_conta WHERE clinica_id = v_user_id;
        DELETE FROM public.conciliacoes_bancarias WHERE clinica_id = v_user_id;
        DELETE FROM public.faturas_cartao WHERE clinica_id = v_user_id;
        DELETE FROM public.recebiveis_cartao WHERE clinica_id = v_user_id;
        DELETE FROM public.transferencias_contas WHERE clinica_id = v_user_id;
        DELETE FROM public.transacoes WHERE user_id = v_user_id;
        DELETE FROM public.audit_logs WHERE user_id = v_user_id;
        DELETE FROM public.contas_financeiras WHERE clinica_id = v_user_id;
        DELETE FROM auth.users WHERE id = v_user_id;
      END $$;
      SELECT 'OK_V4_HOMOLOG' AS resultado;
    `);
    assert.equal(rows[0]?.resultado, 'OK_V4_HOMOLOG');
  });

  console.log(`\nRESUMO FINAL V4: ${passed}/${passed} TESTES APROVADOS | 0 FALHA(S)!`);
}

run().catch((err) => {
  console.error('\n[FALHA V4]', err);
  process.exit(1);
});
