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

    // Com confirmação explícita vinculada ao valor exato: DEVE APROVAR!
    const propConfirmada = cf.confirmarDescontoElevadoProposta(
      propAjustada,
      { userId: '00000000-0000-0000-0000-000000000001', email: 'dra@clinicarose.teste' },
      150000
    );
    const valComConf = cf.validarPropostaComercial(propConfirmada, {
      valorFinalOrcamentoCentavos: 150000,
      exigirConfirmacaoDescontoElevado: true,
    });
    assert(valComConf.valido, `Com confirmação explícita deve liberar: ${valComConf.erros.join('; ')}`);

    // Alterar o valor negociado (ex: R$ 5,00 -> R$ 10,00) DEVE invalidar a confirmação anterior!
    const propAlterada = cf.ajustarValorFinalProposta(propConfirmada, 1000, 150000);
    assert(propAlterada.descontoElevadoConfirmado === false, 'Alterar valor negociado deve invalidar confirmação anterior');
    const valAposAlterar = cf.validarPropostaComercial(propAlterada, {
      valorFinalOrcamentoCentavos: 150000,
      exigirConfirmacaoDescontoElevado: true,
    });
    assert(!valAposAlterar.valido, 'Após alterar valor negociado com desconto >= 30%, deve exigir NOVA confirmação');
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
        user_id UUID NULL,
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

    // 9c. Insere orçamento R$ 1.500,00 com desconto explícito R$ 1.495,00 COM confirmação -> DEVE PERMITIR E AUDITAR!
    const propDescAltoConf = cf.confirmarDescontoElevadoProposta(
      propDescAlto,
      { userId: '11111111-1111-1111-1111-111111111111', email: 'admin@clinicarose.teste' },
      150000
    );
    const negDescAltoComConf = cf.serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 150000,
      propostaPadraoId: propDescAltoConf.id,
      propostas: [propDescAltoConf],
    });
    const resOkConf = await db.query(
      `INSERT INTO public.orcamentos (user_id, titulo, itens, desconto, total, status, formas_pagamento) VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7) RETURNING id`,
      ['11111111-1111-1111-1111-111111111111', 'Teste Desconto Confirmado', JSON.stringify([{ nome: 'Clareamento', quantidade: 1, valor: 1500 }]), 0, 1500, 'rascunho', negDescAltoComConf]
    );
    assert(resOkConf.rows.length === 1, 'Insert com desconto elevado confirmado deve ser aceito');
    const orcConfId = resOkConf.rows[0].id;

    // Verifica auditoria gravada na tabela `orcamento_descontos_confirmacoes`
    const auditRows = await db.query(
      `SELECT * FROM public.orcamento_descontos_confirmacoes WHERE orcamento_id = $1`,
      [orcConfId]
    );
    assert(auditRows.rows.length === 1, `Esperado 1 registro de auditoria, veio ${auditRows.rows.length}`);
    assert(Number(auditRows.rows[0].valor_original_centavos) === 150000, 'Auditoria valor original = 150000');
    assert(Number(auditRows.rows[0].valor_negociado_centavos) === 500, 'Auditoria valor negociado = 500');
    assert(Number(auditRows.rows[0].percentual_desconto) === 99.67, `Auditoria percentual = 99.67, veio ${auditRows.rows[0].percentual_desconto}`);
    assert(auditRows.rows[0].valido === true, 'Auditoria deve iniciar válida');

    // 9c2. Altera o valor negociado para R$ 100,00 sem nova confirmação -> DEVE BLOQUEAR (STALE)!
    const propStale = {
      ...propDescAltoConf,
      descontoCentavos: 140000,
      valorFinalCentavos: 10000,
      formas: [cf.criarFormaPagamento({ meio: 'pix', valorCentavos: 10000 })],
    };
    const negStale = cf.serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 150000,
      propostaPadraoId: propStale.id,
      propostas: [propStale],
    });
    let erroStale = null;
    try {
      await db.query(`UPDATE public.orcamentos SET formas_pagamento = $1 WHERE id = $2`, [negStale, orcConfId]);
    } catch (e) {
      erroStale = e.message;
    }
    assert(erroStale && erroStale.includes('HIGH_DISCOUNT_CONFIRMATION_STALE'), `DB deveria bloquear confirmação obsoleta, erro: ${erroStale}`);

    // 9c3. Reconfirma para R$ 100,00 -> DEVE invalidar o registro antigo (valido=false) e criar novo (valido=true)!
    const propReconf = cf.confirmarDescontoElevadoProposta(
      cf.ajustarValorFinalProposta(propDescAltoConf, 10000, 150000),
      { userId: '11111111-1111-1111-1111-111111111111', email: 'admin@clinicarose.teste' },
      150000
    );
    const negReconf = cf.serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 150000,
      propostaPadraoId: propReconf.id,
      propostas: [propReconf],
    });
    await db.query(`UPDATE public.orcamentos SET formas_pagamento = $1 WHERE id = $2`, [negReconf, orcConfId]);
    const auditApos = await db.query(
      `SELECT valor_negociado_centavos, valido FROM public.orcamento_descontos_confirmacoes WHERE orcamento_id = $1 ORDER BY criado_em ASC`,
      [orcConfId]
    );
    assert(auditApos.rows.length === 2, 'Deve manter histórico de 2 confirmações');
    assert(auditApos.rows[0].valido === false, 'Confirmação antiga de R$ 5,00 deve ser invalidada (valido=false)');
    assert(auditApos.rows[1].valido === true && Number(auditApos.rows[1].valor_negociado_centavos) === 10000, 'Nova confirmação de R$ 100,00 deve estar válida');

    // 9c4. Tenta inserir proposta intitulada "PIX à vista" contendo apenas Cartão de crédito -> DEVE BLOQUEAR!
    const propTituloContraditorio = {
      ...cf.aplicarModeloRapido('cartao_parcelado', 150000),
      titulo: 'Opção 1: PIX à vista',
    };
    const negTituloRuim = cf.serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 150000,
      propostaPadraoId: propTituloContraditorio.id,
      propostas: [propTituloContraditorio],
    });
    let erroTitulo = null;
    try {
      await db.query(
        `INSERT INTO public.orcamentos (titulo, itens, desconto, total, status, formas_pagamento) VALUES ($1, $2::jsonb, $3, $4, $5, $6)`,
        ['Teste Título Contraditório', JSON.stringify([{ nome: 'Clareamento', quantidade: 1, valor: 1500 }]), 0, 1500, 'rascunho', negTituloRuim]
      );
    } catch (e) {
      erroTitulo = e.message;
    }
    assert(erroTitulo && erroTitulo.includes('TITLE_PAYMENT_MISMATCH'), `DB deveria bloquear título PIX à vista em proposta de Cartão, erro: ${erroTitulo}`);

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

  // 10. Distribuição automática contínua (PIX + Cartão + Boleto em R$ 1.500,00)
  await runTest('10. Distribuição automática contínua (PIX + Cartão + Boleto) sem depender de botão', async () => {
    let prop = cf.aplicarModeloRapido('pix_a_vista', 150000);
    prop.titulo = 'Opção 1: PIX à vista';
    prop.tituloEditadoManualmente = false;

    // Adiciona Cartão (nova última forma assume saldo automático) e altera PIX para R$ 500,00
    const formaCartao = cf.criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 0, quantidadeParcelas: 5 });
    prop = cf.redistribuirSaldoAutomatico(
      { ...prop, formaSaldoId: formaCartao.id, formas: [{ ...prop.formas[0], valorCentavos: 50000 }, formaCartao] },
      { formaAlteradaId: prop.formas[0].id }
    );
    assert(prop.formas[1].valorCentavos === 100000, `Cartão deve recalcular automaticamente para 100000, veio ${prop.formas[1].valorCentavos}`);
    assert(prop.titulo.includes('PIX') && prop.titulo.includes('Cartão'), `Título automático deve refletir PIX + Cartão: ${prop.titulo}`);

    // Adiciona Boleto (nova última forma assume saldo) e altera Cartão para R$ 600,00 -> Boleto = R$ 400,00
    const formaBoleto = cf.criarFormaPagamento({ meio: 'boleto_parcelado', valorCentavos: 0, quantidadeParcelas: 2 });
    prop = cf.redistribuirSaldoAutomatico(
      {
        ...prop,
        formaSaldoId: formaBoleto.id,
        formas: [prop.formas[0], { ...prop.formas[1], valorCentavos: 60000 }, formaBoleto],
      },
      { formaAlteradaId: prop.formas[1].id }
    );
    assert(prop.formas[2].valorCentavos === 40000, `Boleto deve recalcular automaticamente para 40000, veio ${prop.formas[2].valorCentavos}`);
    assert(prop.titulo.includes('Boleto'), `Título automático deve incluir Boleto: ${prop.titulo}`);

    // Altera PIX de R$ 500 para R$ 300 -> Boleto (última) deve virar R$ 600 automaticamente
    prop = cf.redistribuirSaldoAutomatico(
      { ...prop, formas: [{ ...prop.formas[0], valorCentavos: 30000 }, prop.formas[1], prop.formas[2]] },
      { formaAlteradaId: prop.formas[0].id }
    );
    assert(prop.formas[2].valorCentavos === 60000, `Boleto deve recalcular para 60000, veio ${prop.formas[2].valorCentavos}`);

    // Escolhe Cartão como responsável pelo saldo e altera PIX para R$ 400 -> Cartão vira R$ 500, Boleto fica R$ 600
    prop = cf.redistribuirSaldoAutomatico(
      {
        ...prop,
        formaSaldoId: prop.formas[1].id,
        formas: [{ ...prop.formas[0], valorCentavos: 40000 }, prop.formas[1], prop.formas[2]],
      },
      { formaAlteradaId: prop.formas[0].id }
    );
    assert(prop.formas[1].valorCentavos === 50000, `Cartão (saldo escolhido) deve virar 50000, veio ${prop.formas[1].valorCentavos}`);
    assert(prop.formas[2].valorCentavos === 60000, `Boleto deve permanecer 60000, veio ${prop.formas[2].valorCentavos}`);

    // Aplica desconto de R$ 100 no orçamento (R$ 1.500 -> R$ 1.400) -> Cartão (saldo) vira R$ 400 automaticamente!
    prop = cf.sincronizarPropostaComValorOrcamento(prop, 140000);
    assert(prop.formas[1].valorCentavos === 40000, `Cartão deve absorver redução do orçamento para 40000, veio ${prop.formas[1].valorCentavos}`);
    assert(cf.validarPropostaComercial(prop, { valorFinalOrcamentoCentavos: 140000 }).valido, 'Composição deve permanecer fechada em R$ 1.400,00');
  });

  // 11. Pagamentos recebidos ou autorizados NUNCA são alterados automaticamente
  await runTest('11. Pagamentos recebidos ou autorizados NÃO são alterados pela redistribuição automática', async () => {
    const fPixRecebido = cf.criarFormaPagamento({ meio: 'pix', valorCentavos: 50000, situacao: 'recebido' });
    const fCartaoAutorizado = cf.criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 100000, situacao: 'autorizado', transacaoConfirmada: true });
    const prop = cf.recalcularPropostaComercial({
      id: 'prop_prot',
      titulo: 'Opção 1: PIX + Cartão de crédito',
      valorBaseCentavos: 150000,
      descontoCentavos: 0,
      acrescimoCentavos: 0,
      valorFinalCentavos: 150000,
      valorBase: 1500,
      desconto: 0,
      acrescimo: 0,
      valorFinal: 1500,
      formas: [fPixRecebido, fCartaoAutorizado],
    });
    assert(cf.isFormaPagamentoProtegida(fPixRecebido), 'PIX recebido deve ser protegido');
    assert(cf.isFormaPagamentoProtegida(fCartaoAutorizado), 'Cartão autorizado deve ser protegido');
    const aposSync = cf.sincronizarPropostaComValorOrcamento(prop, 200000);
    assert(aposSync.formas[0].valorCentavos === 50000, 'PIX recebido NÃO pode ser alterado automaticamente');
    assert(aposSync.formas[1].valorCentavos === 100000, 'Cartão autorizado NÃO pode ser alterado automaticamente');
  });

  // 12. Nomenclaturas automáticas e bloqueio de título contraditório (PIX à vista em proposta de Cartão)
  await runTest('12. Nomenclatura automática e bloqueio de "PIX à vista" em proposta exclusivamente de Cartão', async () => {
    let prop = cf.aplicarModeloRapido('pix_a_vista', 150000);
    prop.titulo = 'Opção 1: PIX à vista';
    prop.tituloEditadoManualmente = false;

    // Troca meio de PIX para Cartão 10x -> título atualiza automaticamente!
    const fCartao = cf.criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 150000, quantidadeParcelas: 10 });
    prop = cf.redistribuirSaldoAutomatico({ ...prop, formas: [fCartao] });
    assert(prop.titulo === 'Opção 1: Cartão de crédito em 10x', `Título deveria atualizar para "Opção 1: Cartão de crédito em 10x", veio "${prop.titulo}"`);

    // Se usuário forçar manualmente "PIX à vista" em proposta só de Cartão -> BLOQUEADO!
    const propManualErrada = { ...prop, titulo: 'PIX à vista', tituloEditadoManualmente: true };
    const valErr = cf.validarPropostaComercial(propManualErrada, { valorFinalOrcamentoCentavos: 150000 });
    assert(!valErr.valido, 'DEVE bloquear título "PIX à vista" quando pagamento é exclusivamente Cartão de crédito');
    assert(valErr.erros.some((e) => e.includes('menciona PIX')), 'Erro deve explicar contradição PIX vs Cartão');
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
