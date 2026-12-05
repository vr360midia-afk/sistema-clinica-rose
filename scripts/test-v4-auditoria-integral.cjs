#!/usr/bin/env node
/**
 * AUDITORIA INTEGRAL E BATERIA E2E V4 — CONTAS FINANCEIRAS & CONCILIAÇÃO BANCÁRIA
 * Ambiente EXCLUSIVO: Homologação (fsroaymkuopapwlnknhl) + Módulos TS da branch V4
 * ZERO escrita na produção (skonxcdojbkbfnfemayz) | ZERO dados clínicos reais.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync, spawn } = require('node:child_process');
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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const mod = { exports: {} };
  moduleCache.set(abs, mod.exports);
  const customRequire = (reqPath) => {
    if (reqPath.startsWith('@/context/') || reqPath.startsWith('@/hooks/') || reqPath.startsWith('@/integrations/')) {
      return {};
    }
    if (reqPath.startsWith('@/')) {
      const base = path.join(ROOT, 'src', reqPath.slice(2));
      const target = fs.existsSync(`${base}.ts`) ? `${base}.ts` : fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : base;
      if (fs.existsSync(target)) return loadTsModule(path.relative(ROOT, target));
      return {};
    }
    if (reqPath.startsWith('./') || reqPath.startsWith('../')) {
      const resolved = path.resolve(path.dirname(abs), reqPath);
      const tsPath = resolved.endsWith('.ts') ? resolved : `${resolved}.ts`;
      if (fs.existsSync(tsPath)) return loadTsModule(path.relative(ROOT, tsPath));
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
const valConta = loadTsModule('src/utils/validacaoContaPagamento.ts');

function queryHomologSync(sql, readOnly = false) {
  const tmpFile = path.join(os.tmpdir(), `v4_aud_${crypto.randomBytes(6).toString('hex')}.sql`);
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
    return JSON.parse(out.slice(s, e + 1)).rows || [];
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

function queryHomologAsync(sql) {
  return new Promise((resolve, reject) => {
    const tmpFile = path.join(os.tmpdir(), `v4_conc_${crypto.randomBytes(6).toString('hex')}.sql`);
    fs.writeFileSync(tmpFile, sql, 'utf8');
    const child = spawn('cmd.exe', ['/d', '/s', '/c', 'npx', 'supabase', 'db', 'query', `--remote=${HOMOLOG_REF}`, '--output-format', 'json', '--yes', '--file', tmpFile], {
      cwd: ROOT,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => {
      try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
      if (code !== 0) return reject(new Error(`Async SQL code=${code}: ${stderr || stdout}`));
      const s = stdout.indexOf('{');
      const e = stdout.lastIndexOf('}');
      if (s < 0 || e < s) return resolve([]);
      try { resolve(JSON.parse(stdout.slice(s, e + 1)).rows || []); } catch (err) { reject(err); }
    });
  });
}

function getHomologAnonKey() {
  const res = spawnSync('cmd.exe', ['/d', '/s', '/c', 'npx', 'supabase', 'projects', 'api-keys', `--remote=${HOMOLOG_REF}`, '--output', 'json'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const out = res.stdout || '';
  const keys = JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1));
  return keys.find((k) => k.name === 'anon' || k.id === 'anon')?.api_key;
}

const results = [];
async function test(id, category, name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ id, category, name, status: 'PASS', ms: Date.now() - t0, detail: detail || 'OK' });
    console.log(`  [PASS] ${id} (${category}) ${name}`);
  } catch (err) {
    results.push({ id, category, name, status: 'FAIL', ms: Date.now() - t0, error: err.message });
    console.error(`  [FAIL] ${id} (${category}) ${name} -> ${err.message}`);
  }
}

async function main() {
  console.log('========================================================================');
  console.log('AUDITORIA INTEGRAL V4 — MATEMÁTICA, CONCILIAÇÃO, RLS E CONCORRÊNCIA');
  console.log(`Alvo Exclusivo: Homologação (${HOMOLOG_REF})`);
  console.log('========================================================================\n');

  // 1. CENÁRIO MATEMÁTICO COMPLETO (Seções 1, 2, 3, 4 e 9)
  await test('T01', 'Matemática/MarcoZero', 'Cenário completo com saldos conhecidos (Saldo inicial, Pré-MZ horário exato BRT, PIX, Cartão 10x+taxa, Composto, Parceria, Capim, Despesa, Edição, Transferência, Estorno)', () => {
    const contas = [
      {
        id: 'conta-a',
        clinicaId: 'cl-fict',
        nome: 'Contabilizei PJ',
        instituicao: 'Contabilizei',
        tipo: 'conta_corrente',
        cor: '#2563EB',
        icone: 'building-2',
        saldoInicialCentavos: 1000000, // R$ 10.000,00
        dataSaldoInicial: '2026-12-05T12:00:00-03:00',
        referenciaSaldoInicial: 'abertura_dia',
        marcoZeroConfirmado: true,
        ativa: true,
      },
      {
        id: 'conta-b',
        clinicaId: 'cl-fict',
        nome: 'Caixa Físico Clínica',
        instituicao: 'Caixa',
        tipo: 'caixa_fisico',
        cor: '#10B981',
        icone: 'wallet',
        saldoInicialCentavos: 100000, // R$ 1.000,00
        dataSaldoInicial: '2026-12-05T00:00:00-03:00',
        referenciaSaldoInicial: 'abertura_dia',
        marcoZeroConfirmado: true,
        ativa: true,
      },
      {
        id: 'conta-op',
        clinicaId: 'cl-fict',
        nome: 'InfinitePay',
        instituicao: 'InfinitePay',
        tipo: 'operadora_cartao',
        cor: '#6366F1',
        icone: 'credit-card',
        saldoInicialCentavos: 0,
        dataSaldoInicial: '2026-12-05T00:00:00-03:00',
        referenciaSaldoInicial: 'abertura_dia',
        marcoZeroConfirmado: true,
        ativa: true,
      },
    ];

    // Cronograma cartão 10x R$ 4.000,00 taxa 13,60% (1360 bps)
    const cronograma = engine.calcularCronogramaRecebiveisCartao({
      valorBrutoCentavos: 400000,
      modalidade: 'credito_parcelado',
      parcelas: 10,
      modoRepasse: 'parcelado',
      taxaOperadoraBps: 1360,
      dataVenda: '2026-12-05',
    });
    assert.equal(cronograma.length, 10);
    assert.equal(cronograma.reduce((s, p) => s + p.valorBrutoCentavos, 0), 400000);
    assert.equal(cronograma.reduce((s, p) => s + p.taxaOperadoraCentavos, 0), 54400);
    assert.equal(cronograma.reduce((s, p) => s + p.valorLiquidoPrevistoCentavos, 0), 345600);

    const txList = [
      // 1) Movimentação ANTERIOR ao Marco Zero de 12:00 BRT (mesmo dia às 09:00 BRT!) -> NÃO pode somar!
      { id: 'tx-pre-mz-mesmo-dia', tipo: 'receita', status: 'pago', metodoPagamento: 'pix', valor: 3000, data: '2026-12-05', dataLiquidacao: '2026-12-05T09:00:00-03:00', contaFinanceiraId: 'conta-a' },
      // 2) Lançamento retroativo dia anterior -> preservado no histórico, NÃO soma no saldo pós-MZ!
      { id: 'tx-retro', tipo: 'despesa', status: 'pago', metodoPagamento: 'pix', valor: 450, data: '2026-12-01', dataLiquidacao: '2026-12-01T10:00:00-03:00', contaFinanceiraId: 'conta-a' },
      // 3) Receita PIX pós-MZ (+2.500,00)
      { id: 'tx-pix-1', tipo: 'receita', status: 'pago', metodoPagamento: 'pix', valor: 2500, data: '2026-12-05', dataLiquidacao: '2026-12-05T13:00:00-03:00', contaFinanceiraId: 'conta-a' },
      // 4) Receita Cartão liquidada (bruto 4.000, taxa 544, líquido 3.456) -> soma EXATAMENTE +3.456,00!
      { id: 'tx-cartao-1', tipo: 'receita', status: 'pago', metodoPagamento: 'cartao', valor: 4000, taxaCartaoPercentual: 13.6, taxaCartaoValor: 544, valorLiquido: 3456, data: '2026-12-05', dataLiquidacao: '2026-12-05T14:00:00-03:00', contaFinanceiraId: 'conta-a' },
      // 5) Pagamento Composto: PIX +1.000 (Conta A), Dinheiro +500 (Conta B), Parceria 1.200 (0 caixa), Capim 800 pendente (A receber)
      { id: 'tx-comp-pix', tipo: 'receita', status: 'pago', metodoPagamento: 'pix', valor: 1000, data: '2026-12-05', dataLiquidacao: '2026-12-05T15:00:00-03:00', contaFinanceiraId: 'conta-a' },
      { id: 'tx-comp-din', tipo: 'receita', status: 'pago', metodoPagamento: 'dinheiro', valor: 500, data: '2026-12-05', dataLiquidacao: '2026-12-05T15:00:00-03:00', contaFinanceiraId: 'conta-b' },
      { id: 'tx-comp-parc', tipo: 'receita', status: 'pago', metodoPagamento: 'parceria', valor: 1200, data: '2026-12-05', dataLiquidacao: '2026-12-05T15:00:00-03:00' },
      { id: 'tx-comp-capim', tipo: 'receita', status: 'pendente', metodoPagamento: 'financiamento_capim', valor: 800, data: '2026-12-05', vencimento: '2026-12-20', contaFinanceiraId: 'conta-a' },
      // 6) Despesa paga na Conta A (-750,35)
      { id: 'tx-desp-1', tipo: 'despesa', status: 'pago', metodoPagamento: 'pix', valor: 750.35, data: '2026-12-05', dataLiquidacao: '2026-12-05T16:00:00-03:00', contaFinanceiraId: 'conta-a' },
      // 7) Despesa pendente (Contas a Pagar = 320,50)
      { id: 'tx-desp-pend', tipo: 'despesa', status: 'pendente', metodoPagamento: 'boleto', valor: 320.50, data: '2026-12-05', vencimento: '2026-12-18', contaFinanceiraId: 'conta-a' },
      // 8) Receita estornada (600,00 -> 0 impacto em caixa e 0 em DRE!)
      { id: 'tx-estorno', tipo: 'receita', status: 'estornado', metodoPagamento: 'pix', valor: 600, data: '2026-12-05', dataLiquidacao: '2026-12-05T16:30:00-03:00', contaFinanceiraId: 'conta-a' },
      // 9) Transferência interna A -> B (2.000,00 -> fora do DRE!)
      { id: 'tx-trf-out', tipo: 'despesa', status: 'pago', metodoPagamento: 'transferencia', valor: 2000, data: '2026-12-05', dataLiquidacao: '2026-12-05T17:00:00-03:00', contaFinanceiraId: 'conta-a', naturezaMovimento: 'transferencia_saida' },
      { id: 'tx-trf-in', tipo: 'receita', status: 'pago', metodoPagamento: 'transferencia', valor: 2000, data: '2026-12-05', dataLiquidacao: '2026-12-05T17:00:00-03:00', contaFinanceiraId: 'conta-b', naturezaMovimento: 'transferencia_entrada' },
    ];

    const resA = engine.calcularResumoContaV4({ conta: contas[0], transacoes: txList, contas, recebiveis: [], faturas: [], padroesMeio: [] });
    const resB = engine.calcularResumoContaV4({ conta: contas[1], transacoes: txList, contas, recebiveis: [], faturas: [], padroesMeio: [] });

    // Conta A esperado: 10.000,00 + 2.500,00 + 3.456,00 + 1.000,00 - 750,35 - 2.000,00 = 14.205,65 (1420565 centavos)
    assert.equal(resA.saldoCalculadoCentavos, 1420565, `Conta A esperado 1420565, obtido ${resA.saldoCalculadoCentavos}`);
    // Conta B esperado: 1.000,00 + 500,00 + 2.000,00 = 3.500,00 (350000 centavos)
    assert.equal(resB.saldoCalculadoCentavos, 350000, `Conta B esperado 350000, obtido ${resB.saldoCalculadoCentavos}`);

    const kpis = engine.calcularIndicadoresPainelV4({ resumos: [resA, resB], transacoes: txList, contas, recebiveis: [], faturas: [] });
    assert.equal(kpis.saldoDisponivelCalculadoCentavos, 1770565); // 17.705,65
    assert.equal(kpis.contasAReceberCentavos, 80000); // Capim 800,00 (parceria não entra!)
    assert.equal(kpis.contasAPagarCentavos, 32050); // 320,50
    assert.equal(kpis.qtdLancamentosSemConta, 0); // Parceria não conta como "sem conta"!

    // Edição de despesa: 750,35 -> 850,35 (-100,00 na Conta A)
    txList.find((t) => t.id === 'tx-desp-1').valor = 850.35;
    const resAEdit = engine.calcularResumoContaV4({ conta: contas[0], transacoes: txList, contas, recebiveis: [], faturas: [], padroesMeio: [] });
    assert.equal(resAEdit.saldoCalculadoCentavos, 1410565);

    // Filtros mensais DRE (Novembro vs Dezembro) NÃO alteram o saldo bancário real da conta!
    const dreNov = finCalc.calcularResumoFinanceiroMes({ transacoes: txList, orcamentos: [], ano: 2026, mes0Indexed: 10 });
    const dreDez = finCalc.calcularResumoFinanceiroMes({ transacoes: txList, orcamentos: [], ano: 2026, mes0Indexed: 11 });
    assert.equal(dreNov.receitaCaixa, 0);
    // DRE Dezembro: receitas operacionais pagas (3000 + 2500 + 4000 + 1000 + 500 = 11.000,00 — transferência 2000, parceria 1200 e estorno 600 FORA!)
    assert.equal(dreDez.receitaCaixa, 11000);
    // Taxa de cartão (544,00) contabilizada 1 única vez!
    assert.equal(dreDez.totalTaxasCartao, 544);
    // Despesas pagas Dez = 450 (retro 01/12) + 850,35 + 544 (taxa embutida) = 1844,35 (transferência 2000 FORA!)
    assert.equal(Number(dreDez.despesasPagas.toFixed(2)), 1844.35);
    assert.equal(Number(dreDez.financeiroLiquido.toFixed(2)), 9155.65);

    return {
      contaA_centavos: resAEdit.saldoCalculadoCentavos,
      contaB_centavos: resB.saldoCalculadoCentavos,
      consolidado_centavos: resAEdit.saldoCalculadoCentavos + resB.saldoCalculadoCentavos,
      dreDezReceita: dreDez.receitaCaixa,
      dreDezTaxas: dreDez.totalTaxasCartao,
      dreDezLiquido: Number(dreDez.financeiroLiquido.toFixed(2)),
    };
  });

  // 2. VALIDAÇÃO DE CONTA EM PAGAMENTOS (Modo A + Parceria não monetária + Pagamentos Compostos)
  await test('T02', 'ValidaçãoContas', 'Parceria aceita sem conta; PIX/Cartão exigem conta e operadora; split composto validado', () => {
    assert.equal(valConta.validarSelecaoContaPagamento({ metodo: 'parceria', tipo: 'receita', contaId: '' }).valido, true);
    assert.equal(valConta.validarSelecaoContaPagamento({ metodo: 'pix', tipo: 'receita', contaId: '' }).valido, false);
    assert.equal(valConta.validarSelecaoContaPagamento({ metodo: 'cartao', tipo: 'receita', contaId: 'c1', operadoraCartaoId: '' }).valido, false);
    assert.equal(valConta.validarSelecaoContaPagamento({ metodo: 'cartao', tipo: 'receita', contaId: 'c1', operadoraCartaoId: 'op1' }).valido, true);
    assert.equal(
      valConta.validarFormasSplitPagamento([
        { rotulo: 'PIX', metodo: 'pix', valor: 1000, contaBancaria: 'c1' },
        { rotulo: 'Parceria', metodo: 'parceria', valor: 500, contaBancaria: '' },
        { rotulo: 'Cartão', metodo: 'cartao', valor: 2000, contaBancaria: 'c1', operadoraCartaoId: 'op1' },
      ]).valido,
      true
    );
  });

  // 3. REPRODUÇÃO FICTÍCIA DE ANOMALIAS HISTÓRICAS (Seção 6: Dupla Taxa + Taxa > 35% + Sem Conta)
  await test('T03', 'PreservaçãoHistórico', 'Espelho fictício das anomalias legadas (dupla taxa excluidoDuplaTaxaLegado + taxa >35% + sem conta)', () => {
    const conta = {
      id: 'c-hist',
      clinicaId: 'cl',
      nome: 'Banco Teste',
      instituicao: 'Banco',
      tipo: 'conta_corrente',
      cor: '#000',
      icone: 'building-2',
      saldoInicialCentavos: 0,
      dataSaldoInicial: '2026-10-01T00:00:00-03:00',
      referenciaSaldoInicial: 'abertura_dia',
      marcoZeroConfirmado: true,
      ativa: true,
    };
    const txLegacy = [
      // Receita cartão R$ 1.000 com taxa R$ 100 (líquido R$ 900)
      { id: 'r1', tipo: 'receita', status: 'pago', metodoPagamento: 'cartao', valor: 1000, taxaCartaoValor: 100, valorLiquido: 900, data: '2026-11-10', contaFinanceiraId: 'c-hist' },
      // Despesa duplicada legada marcada com flag de proteção (NÃO pode descontar de novo nem no caixa nem no DRE!)
      { id: 'd-dup', tipo: 'despesa', status: 'pago', categoria: 'Taxas de Cartão', metodoPagamento: 'cartao', valor: 100, data: '2026-11-10', contaFinanceiraId: 'c-hist', excluidoDuplaTaxaLegado: true, naturezaMovimento: 'taxa_embutida_legado' },
      // Parcela legada com taxa corrompida > 35% (R$ 400 bruto, taxa R$ 544 = 136%, valor_liquido 0)
      { id: 'r-corrupt', tipo: 'receita', status: 'pago', metodoPagamento: 'cartao', valor: 400, taxaCartaoPercentual: 136, taxaCartaoValor: 544, valorLiquido: 345.6, data: '2026-11-11', contaFinanceiraId: 'c-hist' },
      // Lançamento sem conta (não cai no banco!)
      { id: 'r-sem-conta', tipo: 'receita', status: 'pago', metodoPagamento: 'pix', valor: 777, data: '2026-11-12' },
    ];
    const resumo = engine.calcularResumoContaV4({ conta, transacoes: txLegacy, contas: [conta], recebiveis: [], faturas: [], padroesMeio: [] });
    // Esperado: 900,00 + 345,60 = 1.245,60 (124560 centavos) — sem dupla dedução de -100,00 e sem incluir 777 sem conta!
    assert.equal(resumo.saldoCalculadoCentavos, 124560);
    const dreNov = finCalc.calcularResumoFinanceiroMes({ transacoes: txLegacy, orcamentos: [], ano: 2026, mes0Indexed: 10 });
    // Despesa duplicada ignorada; taxa corrompida 544 clamped ao bruto 400 no máximo (nunca explode > bruto!)
    assert.equal(dreNov.despesasPagas, 100 + 400);
  });

  // 4. CONCILIAÇÃO BANCÁRIA: AMBIGUIDADE BIDIRECIONAL (1->N e M->1) + OFX/CSV + IDEMPOTÊNCIA PARSER
  await test('T04', 'ConciliaçãoParser', 'Ambiguidade 1->N e M->1 bloqueiam auto-conciliação (transacaoSugeridaId = null); match exato + FITID = 100%', () => {
    const csv = [
      'Data;Descricao;Valor;Tipo;ID',
      '05/12/2026;PIX Paciente Unico FIT-9988;1500,00;C;FIT-9988',
      '05/12/2026;PIX Repetido A;500,00;C;FIT-A1',
      '05/12/2026;PIX Repetido B;500,00;C;FIT-A2',
      '05/12/2026;PIX Contra Duas Txs;300,00;C;FIT-B1',
    ].join('\n');
    const parsed = parser.parsearExtratoCSV(csv);
    assert.equal(parsed.linhas.length, 4);
    const itens = parsed.linhas.map((l, idx) => ({
      id: `ext-${idx}`,
      clinicaId: 'cl',
      contaFinanceiraId: 'c1',
      origemFormato: 'csv',
      fitidOuHash: l.fitidOuHash,
      dataMovimento: l.dataMovimento,
      valorCentavos: l.valorCentavos,
      tipoSinal: l.tipoSinal,
      descricaoBanco: l.descricaoBanco,
      categoriaSugerida: l.categoriaSugerida,
      statusMatch: 'pendente',
    }));
    const txs = [
      { id: 'tx-uniq', tipo: 'receita', valor: 1500, data: '2026-12-05', descricao: 'Recebimento FIT-9988', conciliado: false },
      { id: 'tx-m1', tipo: 'receita', valor: 500, data: '2026-12-05', descricao: 'PIX 500 unico no DB', conciliado: false },
      { id: 'tx-1n-a', tipo: 'receita', valor: 300, data: '2026-12-05', descricao: 'PIX 300 A', conciliado: false },
      { id: 'tx-1n-b', tipo: 'receita', valor: 300, data: '2026-12-05', descricao: 'PIX 300 B', conciliado: false },
    ];
    const sugs = parser.sugerirCorrespondenciasConciliacao(itens, txs, []);
    const sUniq = sugs.find((s) => s.extratoItemId === 'ext-0');
    const sM1A = sugs.find((s) => s.extratoItemId === 'ext-1');
    const sM1B = sugs.find((s) => s.extratoItemId === 'ext-2');
    const s1N = sugs.find((s) => s.extratoItemId === 'ext-3');

    assert.equal(sUniq.tipoSugestao, 'match_exato');
    assert.equal(sUniq.confianca, 100);
    assert.equal(sUniq.ambiguo, false);
    assert.equal(sUniq.transacaoSugeridaId, 'tx-uniq');

    // Ambiguidade M->1: AMBOS bloqueados!
    assert.equal(sM1A.ambiguo, true);
    assert.equal(sM1A.transacaoSugeridaId, null);
    assert.equal(sM1B.ambiguo, true);
    assert.equal(sM1B.transacaoSugeridaId, null);

    // Ambiguidade 1->N: bloqueado com lista de candidatas!
    assert.equal(s1N.ambiguo, true);
    assert.equal(s1N.transacaoSugeridaId, null);
    assert.deepEqual(s1N.candidatasIds.sort(), ['tx-1n-a', 'tx-1n-b']);
  });

  // 5. TESTES LIVE EM HOMOLOGAÇÃO: TRIGGER EXCLUSÃO, ESTORNO TRANSFERÊNCIA, CONCILIAÇÃO MANUAL + REVERSÃO, IDEMPOTÊNCIA EXTRATO, RLS MULTI-USUÁRIO/PERFIL E CONCORRÊNCIA!
  const adminUser = { id: '1c61f5dc-ef3a-4022-a6e7-a6596bc73959', email: 'admin-rls-1793901419585@clinicarose-teste.com' };
  const recepcaoUser = { id: '86e05182-71b1-4cb6-bf40-8b5813593a37', email: 'recepcao-rls-1793901419585@clinicarose-teste.com' };
  const otherUser = { id: '2189cf18-4694-4fe5-bc5d-4ef1fc91d485', email: 'outraclinica-rls-1793901419585@clinicarose-teste.com' };

  await test('T05', 'Homolog-RLS', 'Acesso anônimo bloqueado nas 11 tabelas V4 e nas 7 RPCs V4', async () => {
    const anonKey = getHomologAnonKey();
    const tables = [
      'contas_financeiras', 'contas_padrao_meio_pagamento', 'operadora_taxas_config',
      'recebiveis_cartao', 'cartoes_credito_config', 'faturas_cartao',
      'transferencias_contas', 'conciliacoes_bancarias', 'extratos_importados',
      'conciliacao_itens', 'ajustes_saldo_conta',
    ];
    for (const tbl of tables) {
      const r = await fetch(`${HOMOLOG_URL}/rest/v1/${tbl}?select=*&limit=1`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      assert.ok(r.status === 401 || r.status === 403, `Tabela ${tbl} retornou ${r.status} para anon!`);
    }
    for (const rpc of [
      'rpc_executar_transferencia_contas',
      'rpc_estornar_transferencia_contas',
      'rpc_conciliar_item_extrato',
      'rpc_reverter_conciliacao_item',
      'rpc_liquidar_recebivel_cartao',
      'rpc_pagar_fatura_cartao',
      'rpc_registrar_ajuste_conciliacao',
    ]) {
      const r = await fetch(`${HOMOLOG_URL}/rest/v1/rpc/${rpc}`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.ok(r.status === 401 || r.status === 403 || r.status === 404, `RPC ${rpc} retornou ${r.status} para anon!`);
    }
    return { tablesBlocked: tables.length, rpcsBlocked: 7 };
  });

  // Criar contas fictícias isoladas em Homologação para T06..T09 e garantir limpeza no finally!
  const tag = `aud_${crypto.randomBytes(4).toString('hex')}`;
  let contaOrigemId = null;
  let contaDestinoId = null;
  let transferenciaId = null;
  let txEntradaId = null;
  let extratoItemId = null;

  try {
    await test('T06', 'Homolog-DB-Trigger-RPC', 'CRUD conta + Trigger bloqueia DELETE com movimentos + Transferência atômica + Estorno atômico idempotente', () => {
      const rows = queryHomologSync(`
        DO $$
        DECLARE
          v_orig uuid;
          v_dest uuid;
          v_trf jsonb;
          v_trf_id uuid;
          v_tx_in uuid;
          v_est1 jsonb;
          v_est2 jsonb;
          v_del_blocked boolean := false;
          v_ext_id uuid;
          v_conc1 jsonb;
          v_conc_dup_blocked boolean := false;
          v_rev1 jsonb;
          v_rev2 jsonb;
          v_tx_conc_after_rev boolean;
          v_ext_status_after_rev text;
        BEGIN
          PERFORM set_config('request.jwt.claims', json_build_object('sub', '${adminUser.id}', 'role', 'authenticated', 'email', '${adminUser.email}')::text, true);
          PERFORM set_config('role', 'authenticated', true);

          INSERT INTO public.contas_financeiras (clinica_id, user_id, nome, instituicao, tipo, saldo_inicial_centavos, data_saldo_inicial, marco_zero_confirmado)
          VALUES (public.clinica_id(), auth.uid(), 'Auditoria Origem ${tag}', 'Banco A', 'conta_corrente', 1000000, now() - interval '1 day', true)
          RETURNING id INTO v_orig;

          INSERT INTO public.contas_financeiras (clinica_id, user_id, nome, instituicao, tipo, saldo_inicial_centavos, data_saldo_inicial, marco_zero_confirmado)
          VALUES (public.clinica_id(), auth.uid(), 'Auditoria Destino ${tag}', 'Banco B', 'conta_corrente', 200000, now() - interval '1 day', true)
          RETURNING id INTO v_dest;

          -- Transferência atômica R$ 1.500,00
          v_trf := public.rpc_executar_transferencia_contas(v_orig, v_dest, 150000, now(), 'Transferência Auditoria ${tag}', 'key_${tag}_1');
          v_trf_id := (v_trf->>'transferencia_id')::uuid;
          v_tx_in := (v_trf->>'transacao_entrada_id')::uuid;

          -- 1. Testar trigger BEFORE DELETE impedindo exclusão da conta com movimentos!
          BEGIN
            DELETE FROM public.contas_financeiras WHERE id = v_orig;
          EXCEPTION WHEN OTHERS THEN
            v_del_blocked := true;
          END;
          IF NOT v_del_blocked THEN
            RAISE EXCEPTION 'FALHA CRÍTICA: Trigger permitiu DELETE de conta com movimentações!';
          END IF;

          -- 2. Testar conciliação manual atômica + bloqueio de dupla conciliação + reversão atômica!
          INSERT INTO public.extratos_importados (clinica_id, conta_financeira_id, origem_formato, arquivo_nome, fitid_ou_hash, data_movimento, valor_centavos, tipo_sinal, descricao_banco)
          VALUES (public.clinica_id(), v_dest, 'ofx', 'aud.ofx', 'ofx_${tag}_01', CURRENT_DATE, 150000, 'credito', 'Transf recebida ${tag}')
          RETURNING id INTO v_ext_id;

          -- Re-importação idempotente (ON CONFLICT DO NOTHING)
          INSERT INTO public.extratos_importados (clinica_id, conta_financeira_id, origem_formato, arquivo_nome, fitid_ou_hash, data_movimento, valor_centavos, tipo_sinal, descricao_banco)
          VALUES (public.clinica_id(), v_dest, 'ofx', 'aud.ofx', 'ofx_${tag}_01', CURRENT_DATE, 150000, 'credito', 'Transf recebida ${tag}')
          ON CONFLICT (conta_financeira_id, fitid_ou_hash) DO NOTHING;

          v_conc1 := public.rpc_conciliar_item_extrato(v_ext_id, v_tx_in, NULL, 150000, 'manual');
          IF NOT coalesce((v_conc1->>'ok')::boolean, false) THEN
            RAISE EXCEPTION 'Falha na conciliação manual atômica';
          END IF;

          -- Tentar conciliar a mesma transação com outro item deve falhar!
          INSERT INTO public.extratos_importados (clinica_id, conta_financeira_id, origem_formato, arquivo_nome, fitid_ou_hash, data_movimento, valor_centavos, tipo_sinal, descricao_banco)
          VALUES (public.clinica_id(), v_dest, 'ofx', 'aud.ofx', 'ofx_${tag}_02', CURRENT_DATE, 150000, 'credito', 'Duplicado ${tag}');
          BEGIN
            PERFORM public.rpc_conciliar_item_extrato(
              (SELECT id FROM public.extratos_importados WHERE fitid_ou_hash = 'ofx_${tag}_02'),
              v_tx_in, NULL, 150000, 'manual'
            );
          EXCEPTION WHEN OTHERS THEN
            v_conc_dup_blocked := true;
          END;
          IF NOT v_conc_dup_blocked THEN
            RAISE EXCEPTION 'FALHA: Permitiu conciliar mesma transação duas vezes!';
          END IF;

          -- Reverter conciliação atomicamente
          v_rev1 := public.rpc_reverter_conciliacao_item(v_ext_id, 'Teste reversão auditoria');
          v_rev2 := public.rpc_reverter_conciliacao_item(v_ext_id, 'Teste idempotência reversão');
          IF NOT coalesce((v_rev2->>'idempotente')::boolean, false) THEN
            RAISE EXCEPTION 'Reversão de conciliação não foi idempotente!';
          END IF;
          SELECT conciliado INTO v_tx_conc_after_rev FROM public.transacoes WHERE id = v_tx_in;
          SELECT status_match INTO v_ext_status_after_rev FROM public.extratos_importados WHERE id = v_ext_id;
          IF v_tx_conc_after_rev OR v_ext_status_after_rev <> 'pendente' THEN
            RAISE EXCEPTION 'Reversão não restaurou estado pendente!';
          END IF;

          -- 3. Testar estorno atômico da transferência + idempotência!
          v_est1 := public.rpc_estornar_transferencia_contas(v_trf_id, 'Cancelamento auditoria V4');
          v_est2 := public.rpc_estornar_transferencia_contas(v_trf_id, 'Cancelamento repetido');
          IF NOT coalesce((v_est1->>'ok')::boolean, false) OR coalesce((v_est1->>'idempotente')::boolean, true) THEN
            RAISE EXCEPTION 'Falha no primeiro estorno de transferência!';
          END IF;
          IF NOT coalesce((v_est2->>'idempotente')::boolean, false) THEN
            RAISE EXCEPTION 'Segundo estorno de transferência não foi idempotente!';
          END IF;
          IF (SELECT count(*) FROM public.transacoes WHERE transferencia_id = v_trf_id AND status = 'estornado') <> 2 THEN
            RAISE EXCEPTION 'As 2 pernas da transferência não foram marcadas como estornado!';
          END IF;
        END $$;
        SELECT id, nome FROM public.contas_financeiras WHERE nome LIKE 'Auditoria %${tag}' ORDER BY nome;
      `);
      assert.equal(rows.length, 2);
      contaDestinoId = rows[0].id;
      contaOrigemId = rows[1].id;
      return { triggerDeleteBlocked: true, conciliarReverterOk: true, estornoTransferenciaIdempotente: true };
    });

    await test('T07', 'Homolog-RLS-MultiUsuario', 'Isolamento multi-clínica (outra clínica) e multi-perfil (recepção sem permissão financeira) sob SET LOCAL ROLE authenticated', () => {
      // 7A: Usuário de OUTRA CLÍNICA sob SET LOCAL ROLE authenticated (RLS 100% ativo!)
      const checkOther = queryHomologSync(`
        DO $$
        DECLARE
          v_contas int;
          v_transf int;
          v_ext int;
          v_rpc_blocked boolean := false;
        BEGIN
          SET LOCAL ROLE authenticated;
          PERFORM set_config('request.jwt.claims', json_build_object('sub', '${otherUser.id}', 'role', 'authenticated', 'email', '${otherUser.email}')::text, true);

          SELECT count(*) INTO v_contas FROM public.contas_financeiras WHERE id IN ('${contaOrigemId}', '${contaDestinoId}');
          SELECT count(*) INTO v_transf FROM public.transferencias_contas WHERE conta_origem_id = '${contaOrigemId}';
          SELECT count(*) INTO v_ext FROM public.extratos_importados WHERE conta_financeira_id = '${contaDestinoId}';

          IF v_contas <> 0 OR v_transf <> 0 OR v_ext <> 0 THEN
            RAISE EXCEPTION 'VAZAMENTO CROSS-CLINIC: contas=% transf=% ext=%', v_contas, v_transf, v_ext;
          END IF;

          BEGIN
            PERFORM public.rpc_executar_transferencia_contas('${contaOrigemId}', '${contaDestinoId}', 1000, now(), 'Ataque cross-clinic', 'atk_${tag}');
          EXCEPTION WHEN OTHERS THEN
            v_rpc_blocked := true;
          END;
          IF NOT v_rpc_blocked THEN
            RAISE EXCEPTION 'RPC permitiu transferência cross-clinic!';
          END IF;
        END $$;
        SELECT 'CROSS_CLINIC_OK' AS status;
      `);
      assert.equal(checkOther[0].status, 'CROSS_CLINIC_OK');

      // 7B: Usuário da MESMA CLÍNICA com perfil RECEPÇÃO (sem permissão financeira/conciliar/ajustar_saldo)
      const checkRecepcao = queryHomologSync(`
        DO $$
        DECLARE
          v_contas int;
          v_transf int;
          v_rpc_trf_blocked boolean := false;
          v_rpc_aj_blocked boolean := false;
        BEGIN
          SET LOCAL ROLE authenticated;
          PERFORM set_config('request.jwt.claims', json_build_object('sub', '${recepcaoUser.id}', 'role', 'authenticated', 'email', '${recepcaoUser.email}')::text, true);

          SELECT count(*) INTO v_contas FROM public.contas_financeiras WHERE id IN ('${contaOrigemId}', '${contaDestinoId}');
          SELECT count(*) INTO v_transf FROM public.transferencias_contas WHERE conta_origem_id = '${contaOrigemId}';

          IF v_contas <> 0 OR v_transf <> 0 THEN
            RAISE EXCEPTION 'VAZAMENTO PERFIL RECEPCAO: contas=% transf=%', v_contas, v_transf;
          END IF;

          BEGIN
            PERFORM public.rpc_executar_transferencia_contas('${contaOrigemId}', '${contaDestinoId}', 1000, now(), 'Ataque recepcao', 'atk_rec_${tag}');
          EXCEPTION WHEN OTHERS THEN
            v_rpc_trf_blocked := true;
          END;
          BEGIN
            PERFORM public.rpc_registrar_ajuste_conciliacao('${contaOrigemId}', NULL, 500, now(), 'Ajuste indevido recepcao');
          EXCEPTION WHEN OTHERS THEN
            v_rpc_aj_blocked := true;
          END;
          IF NOT v_rpc_trf_blocked OR NOT v_rpc_aj_blocked THEN
            RAISE EXCEPTION 'RPC permitiu operação financeira por perfil recepção sem permissão!';
          END IF;
        END $$;
        SELECT 'RECEPCAO_BLOCKED_OK' AS status;
      `);
      assert.equal(checkRecepcao[0].status, 'RECEPCAO_BLOCKED_OK');
      return { crossClinicRowsVisible: 0, recepcaoRowsVisible: 0, crossClinicRpcBlocked: true, recepcaoRpcBlocked: true };
    });

    await test('T08', 'Homolog-Concorrencia', 'Operações simultâneas: 2 transferências cruzadas (A->B e B->A) sem deadlock + idempotência concorrente', async () => {
      const sqlAtoB = `
        WITH ctx AS (
          SELECT set_config('request.jwt.claims', json_build_object('sub', '${adminUser.id}', 'role', 'authenticated', 'email', '${adminUser.email}')::text, true),
                 set_config('role', 'authenticated', true)
        )
        SELECT public.rpc_executar_transferencia_contas('${contaOrigemId}', '${contaDestinoId}', 25000, now(), 'Conc A->B ${tag}', 'conc_ab_${tag}') AS res FROM ctx;
      `;
      const sqlBtoA = `
        WITH ctx AS (
          SELECT set_config('request.jwt.claims', json_build_object('sub', '${adminUser.id}', 'role', 'authenticated', 'email', '${adminUser.email}')::text, true),
                 set_config('role', 'authenticated', true)
        )
        SELECT public.rpc_executar_transferencia_contas('${contaDestinoId}', '${contaOrigemId}', 10000, now(), 'Conc B->A ${tag}', 'conc_ba_${tag}') AS res FROM ctx;
      `;
      const sqlDupIdemp = `
        WITH ctx AS (
          SELECT set_config('request.jwt.claims', json_build_object('sub', '${adminUser.id}', 'role', 'authenticated', 'email', '${adminUser.email}')::text, true),
                 set_config('role', 'authenticated', true)
        )
        SELECT public.rpc_executar_transferencia_contas('${contaOrigemId}', '${contaDestinoId}', 25000, now(), 'Conc A->B dup ${tag}', 'conc_ab_${tag}') AS res FROM ctx;
      `;

      // Dispara as 2 transferências cruzadas em paralelo (sem deadlock graças ao lock ordenado por UUID!)
      const [r1, r2] = await Promise.all([queryHomologAsync(sqlAtoB), queryHomologAsync(sqlBtoA)]);
      assert.equal(r1[0].res.ok, true);
      assert.equal(r2[0].res.ok, true);

      // Chamada com mesma idempotency_key retorna idempotente sem duplicar
      const rDup = await queryHomologAsync(sqlDupIdemp);
      assert.equal(rDup[0].res.idempotente, true);

      const cnt = queryHomologSync(
        `SELECT count(*) AS c FROM public.transferencias_contas WHERE idempotency_key IN ('conc_ab_${tag}', 'conc_ba_${tag}');`,
        true
      );
      assert.equal(Number(cnt[0].c), 2);
      return { deadlocks: 0, concurrentTransfersCreated: 2, duplicateKeyIgnored: true };
    });
  } finally {
    // Limpeza integral de todos os dados fictícios criados na Homologação
    if (contaOrigemId || contaDestinoId) {
      const ids = [contaOrigemId, contaDestinoId].filter(Boolean).map((x) => `'${x}'`).join(',');
      queryHomologSync(`
        DELETE FROM public.conciliacao_itens WHERE extrato_item_id IN (SELECT id FROM public.extratos_importados WHERE conta_financeira_id IN (${ids}));
        DELETE FROM public.extratos_importados WHERE conta_financeira_id IN (${ids});
        DELETE FROM public.ajustes_saldo_conta WHERE conta_financeira_id IN (${ids});
        DELETE FROM public.conciliacoes_bancarias WHERE conta_financeira_id IN (${ids});
        DELETE FROM public.transacoes WHERE conta_financeira_id IN (${ids});
        DELETE FROM public.transferencias_contas WHERE conta_origem_id IN (${ids}) OR conta_destino_id IN (${ids});
        DELETE FROM public.contas_financeiras WHERE id IN (${ids});
        DELETE FROM public.audit_logs WHERE descricao LIKE '%${tag}%' OR descricao LIKE '%Auditoria V4%' OR descricao LIKE '%reversão auditoria%';
      `);
      console.log(`\n✓ Limpeza completa dos dados fictícios (${tag}) na Homologação concluída.`);
    }
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log('\n========================================================================');
  console.log(`RESULTADO AUDITORIA INTEGRAL V4: ${passed}/${results.length} APROVADOS | ${failed} FALHA(S)`);
  console.log('========================================================================');
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('❌ ERRO FATAL:', err.message || err);
  process.exit(1);
});
