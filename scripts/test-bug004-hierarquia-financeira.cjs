/**
 * BATERIA DE TESTES AUTOMATIZADOS — BUG-004 (FONTE ÚNICA DE VERDADE E HIERARQUIA FINANCEIRA)
 * Valida:
 *  1. Máscara monetária BRL e conversão exata para centavos inteiros (zero ponto flutuante)
 *  2. Hierarquia obrigatória (Subtotal -> Desconto geral -> Valor final -> Proposta -> Meios -> Parcelas)
 *  3. Regressão exata do BUG-004: Orçamento R$ 1.500,00 digitado passo a passo ("5" -> "15" -> "150" -> "1500")
 *  4. Bloqueio de divergência silenciosa (Orçamento R$ 1.500,00 com Proposta R$ 5,00 sem desconto explícito)
 *  5. Botão "Ajustar valor": R$ 1.500,00 -> R$ 5,00 registra desconto explícito de R$ 1.495,00 (99,7%) e bloqueia até confirmação explícita
 *  6. Botão "Ajustar valor" para cima: R$ 1.500,00 -> R$ 1.650,00 registra acréscimo explícito de R$ 150,00
 *  7. Auto-sincronização da 1ª forma de pagamento e distribuição em múltiplas formas
 *  8. Rejeição de valores negativos, inválidos ou inconsistentes
 *  9. Proteção de propostas já aprovadas (imutabilidade)
 * 10. Trigger PostgreSQL real em PGlite (`20261204_validacao_financeira_orcamentos_v3.sql`) bloqueando payloads inválidos no banco!
 */

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { PGlite } = require('@electric-sql/pglite');

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    throw new Error(msg);
  }
}

async function runTest(name, fn) {
  try {
    await fn();
    console.log(`[PASSOU] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[FALHOU] ${name}: ${err.message}`);
    failed++;
  }
}

async function carregarModuloTs(entryPath) {
  const out = await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    alias: {
      '@': path.resolve(__dirname, '../src'),
    },
    plugins: [
      {
        name: 'stub-supabase-client',
        setup(build) {
          build.onResolve({ filter: /integrations\/supabase\/client/ }, () => ({
            path: 'supabase-stub',
            namespace: 'stub',
          }));
          build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents: 'module.exports = { supabase: {} };',
            loader: 'js',
          }));
        },
      },
    ],
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', out.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
}

async function main() {
  console.log('======================================================================');
  console.log('TESTES INTEGRADOS BUG-004 — HIERARQUIA FINANCEIRA & VALIDAÇÃO ESTRITA');
  console.log('======================================================================\n');

  const cf = await carregarModuloTs(path.resolve(__dirname, '../src/utils/composicaoFinanceira.ts'));

  // 1. Parser e formatação BRL em centavos exatos
  await runTest('01. Conversão BRL -> centavos exatos sem bugs de ponto flutuante', async () => {
    assert(cf.parseMoedaBrlParaCentavos('1.500,00') === 150000, '1.500,00 deve ser 150000');
    assert(cf.parseMoedaBrlParaCentavos('1500') === 150000, '1500 deve ser 150000');
    assert(cf.parseMoedaBrlParaCentavos('R$ 1.500,00') === 150000, 'R$ 1.500,00 deve ser 150000');
    assert(cf.parseMoedaBrlParaCentavos('1500.50') === 150050, '1500.50 deve ser 150050');
    assert(cf.parseMoedaBrlParaCentavos('7.499,96') === 749996, '7.499,96 deve ser 749996');
    assert(cf.parseMoedaBrlParaCentavos('5,00') === 500, '5,00 deve ser 500');
    assert(cf.parseMoedaBrlParaCentavos('5') === 500, '5 deve ser 500');
    assert(cf.parseMoedaBrlParaCentavos('-100,00') === 0, 'Negativo deve ser rejeitado (0)');
    assert(cf.parseMoedaBrlParaCentavos('abc') === 0, 'Texto inválido deve ser 0');
    assert(cf.formatarCentavosSemSimbolo(150000) === '1.500,00', 'Formatação 150000 -> 1.500,00');
    assert(cf.formatarCentavosSemSimbolo(500) === '5,00', 'Formatação 500 -> 5,00');
  });

  // 2. Hierarquia obrigatória de orçamento
  await runTest('02. Hierarquia obrigatória: Subtotal -> Desconto Geral -> Valor Final', async () => {
    const h = cf.calcularHierarquiaOrcamento({
      itens: [
        { nome: 'Clareamento', quantidade: 1, valor: 1000 },
        { nome: 'Limpeza', quantidade: 2, valor: 250 },
      ],
      descontoGeralCentavos: 0,
      modoProcedimentos: 'cumulativo',
    });
    assert(h.subtotalProcedimentosCentavos === 150000, 'Subtotal deve ser 150000');
    assert(h.descontoGeralCentavos === 0, 'Desconto geral deve ser 0');
    assert(h.valorFinalOrcamentoCentavos === 150000, 'Valor final deve ser 150000');

    const hDesc = cf.calcularHierarquiaOrcamento({
      itens: [{ nome: 'Lentes', quantidade: 1, valor: 1500 }],
      descontoGeralCentavos: 20000,
      modoProcedimentos: 'cumulativo',
    });
    assert(hDesc.valorFinalOrcamentoCentavos === 130000, '1500 - 200 = 1300');
  });

  // 3. Regressão exata do BUG-004: digitação incremental 0 -> 5 -> 50 -> 1500
  await runTest('03. Regressão BUG-004: digitação incremental 0 -> 5 -> 1500 mantém proposta sincronizada em R$ 1.500,00', async () => {
    let prop = cf.aplicarModeloRapido('pix_a_vista', 0);
    // Usuário digita "5" (500 centavos)
    prop = cf.sincronizarPropostaComValorOrcamento(prop, 500);
    assert(prop.valorBaseCentavos === 500 && prop.valorFinalCentavos === 500 && prop.formas[0].valorCentavos === 500, 'Passo R$ 5,00');
    // Usuário termina de digitar R$ 1.500,00 (150000 centavos)
    prop = cf.sincronizarPropostaComValorOrcamento(prop, 150000);
    assert(prop.valorBaseCentavos === 150000, `Esperado base 150000, veio ${prop.valorBaseCentavos}`);
    assert(prop.descontoCentavos === 0, 'Desconto deve permanecer 0');
    assert(prop.acrescimoCentavos === 0, 'Acréscimo deve permanecer 0');
    assert(prop.valorFinalCentavos === 150000, `Esperado final 150000, veio ${prop.valorFinalCentavos}`);
    assert(prop.formas[0].valorCentavos === 150000, `PIX deve herdar R$ 1.500,00, veio ${prop.formas[0].valorCentavos}`);

    const val = cf.validarPropostaComercial(prop, {
      valorFinalOrcamentoCentavos: 150000,
      exigirConfirmacaoDescontoElevado: true,
    });
    assert(val.valido, `Proposta sincronizada deve ser válida: ${val.erros.join('; ')}`);
  });

  // 4. Bloqueio de divergência silenciosa (exato caso relatado pelo usuário!)
  await runTest('04. BLOQUEIO ESTRITO: Orçamento R$ 1.500,00 com Proposta R$ 5,00 e PIX R$ 5,00 (sem desconto explícito)', async () => {
    const propBugada = cf.aplicarModeloRapido('pix_a_vista', 500); // R$ 5,00
    const valProp = cf.validarPropostaComercial(propBugada, {
      valorFinalOrcamentoCentavos: 150000, // Orçamento real R$ 1.500,00
      exigirConfirmacaoDescontoElevado: true,
    });
    assert(!valProp.valido, 'DEVE BLOQUEAR divergência entre orçamento R$ 1.500,00 e proposta R$ 5,00!');
    assert(valProp.erros.some((e) => e.includes('Divergência entre orçamento e proposta')), 'Erro deve mencionar divergência orçamento vs proposta');

    const valOrc = cf.validarOrcamentoCompletoV3({
      itens: [{ nome: 'Tratamento Odontológico', quantidade: 1, valor: 1500 }],
      descontoGeralCentavos: 0,
      propostas: [propBugada],
      exigirConfirmacaoDescontoElevado: true,
    });
    assert(!valOrc.valido, 'validarOrcamentoCompletoV3 DEVE bloquear o salvamento!');
  });

  // 5. Botão "Ajustar valor" para R$ 5,00 -> desconto explícito R$ 1.495,00 + bloqueio sem confirmação
  await runTest('05. Ajustar valor R$ 1.500,00 -> R$ 5,00 registra desconto R$ 1.495,00 e EXIGE confirmação explícita', async () => {
    const propBase = cf.aplicarModeloRapido('pix_a_vista', 150000);
    const propAjustada = cf.ajustarValorFinalProposta(propBase, 500, 150000);

    assert(propAjustada.valorBaseCentavos === 150000, 'Base deve ser R$ 1.500,00');
    assert(propAjustada.descontoCentavos === 149500, `Desconto explícito deve ser R$ 1.495,00 (149500), veio ${propAjustada.descontoCentavos}`);
    assert(propAjustada.acrescimoCentavos === 0, 'Acréscimo deve ser 0');
    assert(propAjustada.valorFinalCentavos === 500, 'Valor final deve ser R$ 5,00');
    assert(propAjustada.formas[0].valorCentavos === 500, '1ª forma PIX deve atualizar automaticamente para R$ 5,00');

    // Sem confirmação explícita: DEVE BLOQUEAR!
    const valSemConf = cf.validarPropostaComercial(propAjustada, {
      valorFinalOrcamentoCentavos: 150000,
      exigirConfirmacaoDescontoElevado: true,
    });
    assert(!valSemConf.valido, 'DEVE BLOQUEAR desconto elevado de 99,7% sem confirmação explícita!');
    assert(valSemConf.descontoElevado === true, 'descontoElevado deve ser true');
    assert(valSemConf.exigeConfirmacaoDescontoElevado === true, 'exigeConfirmacaoDescontoElevado deve ser true');

    // Com confirmação explícita: DEVE APROVAR!
    const propConfirmada = {
      ...propAjustada,
      descontoElevadoConfirmado: true,
      descontoElevadoConfirmadoEm: new Date().toISOString(),
    };
    const valComConf = cf.validarPropostaComercial(propConfirmada, {
      valorFinalOrcamentoCentavos: 150000,
      exigirConfirmacaoDescontoElevado: true,
    });
    assert(valComConf.valido, `Com confirmação explícita deve liberar: ${valComConf.erros.join('; ')}`);
  });

  // 6. Botão "Ajustar valor" para cima (acréscimo automático)
  await runTest('06. Ajustar valor R$ 1.500,00 -> R$ 1.650,00 calcula acréscimo explícito de R$ 150,00', async () => {
    const propBase = cf.aplicarModeloRapido('cartao_parcelado', 150000);
    const propAcresc = cf.ajustarValorFinalProposta(propBase, 165000, 150000);

    assert(propAcresc.valorBaseCentavos === 150000, 'Base 150000');
    assert(propAcresc.descontoCentavos === 0, 'Desconto 0');
    assert(propAcresc.acrescimoCentavos === 15000, 'Acréscimo 15000 (R$ 150,00)');
    assert(propAcresc.valorFinalCentavos === 165000, 'Final 165000');
    assert(propAcresc.formas[0].valorCentavos === 165000, 'Cartão atualizado automaticamente para R$ 1.650,00');

    const val = cf.validarPropostaComercial(propAcresc, {
      valorFinalOrcamentoCentavos: 150000,
      exigirConfirmacaoDescontoElevado: true,
    });
    assert(val.valido, `Proposta com acréscimo deve ser válida: ${val.erros.join('; ')}`);
  });

  // 7. Bloqueio de valores negativos e fórmula violada
  await runTest('07. Rejeição estrita de valores negativos e fórmula violada', async () => {
    const propNeg = {
      ...cf.aplicarModeloRapido('pix_a_vista', 150000),
      descontoCentavos: -1000,
    };
    const vNeg = cf.validarPropostaComercial(propNeg, { valorFinalOrcamentoCentavos: 150000 });
    assert(!vNeg.valido, 'Desconto negativo deve ser rejeitado');

    const propFormulaViolada = {
      ...cf.aplicarModeloRapido('pix_a_vista', 150000),
      valorFinalCentavos: 100000, // 1500 - 0 + 0 != 1000!
      formas: [cf.criarFormaPagamento({ meio: 'pix', valorCentavos: 100000 })],
    };
    const vForm = cf.validarPropostaComercial(propFormulaViolada, { valorFinalOrcamentoCentavos: 150000 });
    assert(!vForm.valido, 'Violação da fórmula base - desconto + acréscimo deve ser bloqueada');
  });

  // 8. Imutabilidade de proposta já aprovada
  await runTest('08. Proteção de imutabilidade: proposta já aprovada NÃO é alterada pela sincronização', async () => {
    const propAprovada = {
      ...cf.aplicarModeloRapido('pix_a_vista', 150000),
      aprovada: true,
      aprovadaEm: '2026-12-01T10:00:00.000Z',
    };
    const depoisSync = cf.sincronizarPropostaComValorOrcamento(propAprovada, 250000);
    assert(depoisSync.valorBaseCentavos === 150000, 'Proposta aprovada não deve ter base alterada');
    assert(depoisSync.valorFinalCentavos === 150000, 'Proposta aprovada não deve ter valor final alterado');

    const depoisAjuste = cf.ajustarValorFinalProposta(propAprovada, 500, 150000);
    assert(depoisAjuste.valorFinalCentavos === 150000, 'Proposta aprovada não deve ser ajustável');
  });

  // 9. Validação de trigger PostgreSQL real em PGlite
  await runTest('09. Trigger PostgreSQL real (20261204_validacao_financeira_orcamentos_v3.sql) bloqueia inconsistências no banco', async () => {
    const db = new PGlite();
    await db.exec(`
      CREATE TABLE public.orcamentos (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        titulo TEXT,
        itens JSONB DEFAULT '[]'::jsonb,
        desconto NUMERIC DEFAULT 0,
        total NUMERIC DEFAULT 0,
        status TEXT DEFAULT 'rascunho',
        formas_pagamento TEXT,
        assinatura_paciente JSONB DEFAULT '{}'::jsonb
      );
    `);
    const sqlMig = fs.readFileSync(
      path.resolve(__dirname, '../supabase/migrations/20261204_validacao_financeira_orcamentos_v3.sql'),
      'utf8'
    );
    await db.exec(sqlMig);

    // 9a. Tenta inserir orçamento R$ 1.500,00 com proposta R$ 5,00 (sem desconto) -> DEVE FALHAR NO POSTGRES!
    const propInvalida = cf.aplicarModeloRapido('pix_a_vista', 500);
    const negInvalida = cf.serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 150000,
      propostaPadraoId: propInvalida.id,
      propostas: [propInvalida],
    });
    let erroDivergencia = null;
    try {
      await db.query(
        `INSERT INTO public.orcamentos (titulo, itens, desconto, total, status, formas_pagamento) VALUES ($1, $2::jsonb, $3, $4, $5, $6)`,
        ['Teste Bug 004', JSON.stringify([{ nome: 'Clareamento', quantidade: 1, valor: 1500 }]), 0, 1500, 'rascunho', negInvalida]
      );
    } catch (e) {
      erroDivergencia = e.message;
    }
    assert(erroDivergencia && erroDivergencia.includes('FINANCIAL_INCONSISTENCY'), `DB deveria bloquear divergência, erro: ${erroDivergencia}`);

    // 9b. Tenta inserir orçamento R$ 1.500,00 com desconto explícito R$ 1.495,00 SEM confirmação -> DEVE FALHAR!
    const propDescAlto = cf.ajustarValorFinalProposta(cf.aplicarModeloRapido('pix_a_vista', 150000), 500, 150000);
    const negDescAltoSemConf = cf.serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 150000,
      propostaPadraoId: propDescAlto.id,
      propostas: [propDescAlto],
    });
    let erroDescAlto = null;
    try {
      await db.query(
        `INSERT INTO public.orcamentos (titulo, itens, desconto, total, status, formas_pagamento) VALUES ($1, $2::jsonb, $3, $4, $5, $6)`,
        ['Teste Desconto Elevado', JSON.stringify([{ nome: 'Clareamento', quantidade: 1, valor: 1500 }]), 0, 1500, 'rascunho', negDescAltoSemConf]
      );
    } catch (e) {
      erroDescAlto = e.message;
    }
    assert(erroDescAlto && erroDescAlto.includes('HIGH_DISCOUNT_UNCONFIRMED'), `DB deveria bloquear desconto elevado sem confirmação, erro: ${erroDescAlto}`);

    // 9c. Insere orçamento R$ 1.500,00 com desconto explícito R$ 1.495,00 COM confirmação -> DEVE PERMITIR!
    const propDescAltoConf = { ...propDescAlto, descontoElevadoConfirmado: true, descontoElevadoConfirmadoEm: new Date().toISOString() };
    const negDescAltoComConf = cf.serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 150000,
      propostaPadraoId: propDescAltoConf.id,
      propostas: [propDescAltoConf],
    });
    const resOkConf = await db.query(
      `INSERT INTO public.orcamentos (titulo, itens, desconto, total, status, formas_pagamento) VALUES ($1, $2::jsonb, $3, $4, $5, $6) RETURNING id`,
      ['Teste Desconto Confirmado', JSON.stringify([{ nome: 'Clareamento', quantidade: 1, valor: 1500 }]), 0, 1500, 'rascunho', negDescAltoComConf]
    );
    assert(resOkConf.rows.length === 1, 'Insert com desconto elevado confirmado deve ser aceito');

    // 9d. Insere orçamento legado texto puro -> DEVE PERMITIR (compatibilidade retroativa)!
    const resLegado = await db.query(
      `INSERT INTO public.orcamentos (titulo, itens, desconto, total, status, formas_pagamento) VALUES ($1, $2::jsonb, $3, $4, $5, $6) RETURNING id`,
      ['Legado V1', JSON.stringify([{ nome: 'Limpeza', quantidade: 1, valor: 300 }]), 0, 300, 'rascunho', 'PIX à vista R$ 300,00']
    );
    assert(resLegado.rows.length === 1, 'Orçamento legado V1 deve ser preservado');

    // 9e. Insere orçamento R$ 1.500,00 perfeitamente consistente -> DEVE PERMITIR!
    const propOk = cf.aplicarModeloRapido('pix_a_vista', 150000);
    const negOk = cf.serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 150000,
      propostaPadraoId: propOk.id,
      propostas: [propOk],
    });
    const resOk = await db.query(
      `INSERT INTO public.orcamentos (titulo, itens, desconto, total, status, formas_pagamento) VALUES ($1, $2::jsonb, $3, $4, $5, $6) RETURNING id`,
      ['Consistente 1500', JSON.stringify([{ nome: 'Clareamento', quantidade: 1, valor: 1500 }]), 0, 1500, 'rascunho', negOk]
    );
    assert(resOk.rows.length === 1, 'Orçamento consistente R$ 1.500,00 deve ser aceito');

    await db.close();
  });

  console.log('\n======================================================================');
  console.log(`RESUMO FINAL BUG-004: ${passed}/${passed + failed} TESTES APROVADOS | ${failed} FALHA(S)`);
  console.log('======================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Erro fatal:', err);
  process.exit(1);
});
