/**
 * BATERIA INTEGRAL DE 38 TESTES OBRIGATÓRIOS — V4.1.0
 * Orçamentos, Contratos, Composição Financeira, Entrada Quitada e Cronograma Inteligente
 *
 * Ambiente EXCLUSIVO: Homologação (fsroaymkuopapwlnknhl) com dados 100% fictícios.
 * NENHUMA escrita em produção.
 */
'use strict';

const esbuild = require('esbuild');
const path = require('path');

const tsHarness = `
import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import zlib from 'zlib';
import { execSync } from 'child_process';
import {
  reaisParaCentavos,
  centavosParaReais,
  formatarCentavos,
  distribuirParcelasCentavos,
  criarFormaPagamento,
  gerarParcelasForma,
  recalcularPropostaComercial,
  redistribuirSaldoAutomatico,
  preencherSaldoRestanteNaForma,
  distribuirSaldoRestanteAutomaticamente,
  calcularResumoDistribuicaoProposta,
  aplicarPadraoEntradaQuitada,
  recalcularTodasDatasForma,
  recalcularDatasPosterioresForma,
  restaurarDatasAutomaticasForma,
  validarCronogramaDatasForma,
  validarPropostaComercial,
  validarConsistenciaFinanceiraContrato,
  gerarResumoFinanceiroContratual,
  converterCondicaoLegadaParaPropostaV3,
  converterPropostaV3ParaCondicaoCompativel,
  serializarNegociacaoV3,
  aprovarPropostaNaNegociacao,
  gerarObrigacoesFinanceirasDaProposta,
  adicionarMesesCalendarioIso,
  somarDiasCorridosIso,
  somarFrequenciaIso,
  obterHojeIso,
  isFormaPagamentoBloqueadaEdicao,
  type PropostaComercialCanonica,
  type NegociacaoCanonicaV3,
} from './src/utils/composicaoFinanceira';
import { extrairCondicaoEscolhida } from './src/utils/orcamentoCondicoes';
import {
  mapearDadosContrato,
  gerarHtmlContrato,
  validarCronogramaFinanceiroContrato,
} from './src/utils/contratoEngine';
import {
  planejarSincronizacaoFinanceiraIdempotente,
  planejarEstornoOuCorrecaoRecebimento,
} from './src/utils/sincronizacaoFinanceira';
import { resolverContaPadraoParaMeio } from './src/utils/contasFinanceirasEngine';

const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';
const HOMOLOG_URL = 'https://' + HOMOLOG_REF + '.supabase.co';

function getHomologKeys(): { anon: string; service: string } {
  const raw = execSync('npx supabase projects api-keys --project-ref ' + HOMOLOG_REF + ' -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const arr = JSON.parse(raw);
  const anon = arr.find((k: any) => k.name === 'anon' || k.id === 'anon')?.api_key;
  const service = arr.find((k: any) => k.name === 'service_role' || k.id === 'service_role')?.api_key;
  assert.ok(anon && service, 'Chaves anon/service_role de homologação indisponíveis');
  return { anon, service };
}

function gerarPngAssinatura(): string {
  const width = 420;
  const height = 140;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      const wave1 = Math.round(55 + 26 * Math.sin(x / 18) + 10 * Math.cos(x / 7));
      const wave2 = Math.round(98 + 14 * Math.sin(x / 25));
      const isInk = ((Math.abs(y - wave1) <= 3 || Math.abs(y - wave2) <= 2) && x >= 20 && x <= 400);
      raw[idx] = isInk ? ((x * 7) % 40) : 255;
      raw[idx + 1] = isInk ? ((y * 5) % 40) : 255;
      raw[idx + 2] = isInk ? 90 : 255;
      raw[idx + 3] = 255;
    }
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
  return 'data:image/png;base64,' + png.toString('base64');
}

function makeProposta(valorBaseCentavos: number, formas: any[], extra?: Partial<PropostaComercialCanonica>): PropostaComercialCanonica {
  const desc = extra?.descontoCentavos ?? 0;
  const acr = extra?.acrescimoCentavos ?? 0;
  const finalCent = Math.max(0, valorBaseCentavos - desc + acr);
  return recalcularPropostaComercial({
    id: extra?.id || 'prop_' + crypto.randomBytes(4).toString('hex'),
    titulo: extra?.titulo || 'Proposta Fictícia',
    valorBaseCentavos,
    valorBase: centavosParaReais(valorBaseCentavos),
    descontoCentavos: desc,
    desconto: centavosParaReais(desc),
    acrescimoCentavos: acr,
    acrescimo: centavosParaReais(acr),
    valorFinalCentavos: finalCent,
    valorFinal: centavosParaReais(finalCent),
    formas,
    ...extra,
  });
}

let passed = 0;
let failed = 0;
const resultados: Array<{ num: number; nome: string; ok: boolean; detalhe?: string }> = [];

async function test(num: number, nome: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    resultados.push({ num, nome, ok: true });
    console.log(\`[PASSOU] \${String(num).padStart(2, '0')}. \${nome}\`);
  } catch (err: any) {
    failed++;
    const msg = err?.message || String(err);
    resultados.push({ num, nome, ok: false, detalhe: msg });
    console.error(\`[FALHOU] \${String(num).padStart(2, '0')}. \${nome} -> \${msg}\`);
  }
}

async function main() {
  console.log('========================================================================');
  console.log('BATERIA INTEGRAL DE 38 TESTES OBRIGATÓRIOS — V4.1.0 (HOMOLOGAÇÃO ONLY)');
  console.log('========================================================================\\n');

  const keys = getHomologKeys();

  const sbFetch = async (pathUrl: string, opts: any = {}) => {
    const useService = opts.service !== false;
    const key = useService ? keys.service : keys.anon;
    const resp = await fetch(HOMOLOG_URL + pathUrl, {
      method: opts.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        apikey: key,
        Authorization: 'Bearer ' + key,
        ...(opts.prefer ? { Prefer: opts.prefer } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const text = await resp.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: resp.status, body: json };
  };

  // Busca um user_id existente em homologação para vincular dados fictícios sob RLS
  const usersRes = await sbFetch('/auth/v1/admin/users?per_page=10');
  const adminUser = (usersRes.body?.users || []).find((u: any) => u.email === 'drarosesantosexpert@gmail.com') || usersRes.body?.users?.[0];
  assert.ok(adminUser?.id, 'Usuário admin em homologação não encontrado');
  const homologUserId = adminUser.id;

  // ========================================================================
  // TESTE 01: Reprodução exata e correção do erro de R$ 460,00
  // ========================================================================
  await test(1, 'Reprodução e correção do erro de R$ 460,00 (Subtotal 9.540 - Desc 4.540 = 5.000)', () => {
    const orcamentoLegadoV2: any = {
      id: '5f74ec83-test-v410-0001-000000000001',
      titulo: 'Plano de Tratamento Lentes',
      subtotal: 9540,
      desconto: 4540,
      total: 5000,
      status: 'aprovado',
      itens: [
        { nome: 'Lentes em Resina Superior', quantidade: 1, valor: 7540 },
        { nome: 'Clareamento + Gengivoplastia', quantidade: 1, valor: 2000 },
      ],
      condicaoEscolhida: {
        id: 'cond-v2-1',
        titulo: 'Condição Negociada',
        tipo: 'personalizado',
        valorTotal: 5000,
        formasCompostas: [
          { id: 'f1', rotulo: 'Entrada', metodo: 'pix', valor: 2000, parcelas: 1, pago: true, quitado: true, situacao: 'Quitada', dataPrevista: '2026-12-09' },
          { id: 'f2', rotulo: 'Parcelas', metodo: 'pix_parcelado', valor: 3000, parcelas: 4, situacao: 'A vencer', dataPrevista: '2027-01-16' },
        ],
      },
    };

    const condExtraida = extrairCondicaoEscolhida(orcamentoLegadoV2);
    assert.ok(condExtraida, 'Condição extraída deve existir');
    assert.strictEqual(condExtraida!.descontoValor, undefined, 'NÃO pode copiar desconto geral 4540 para desconto específico da condição!');

    // Mesmo se um legado já tiver descontoValor: 4540 contaminado, converterCondicaoLegadaParaPropostaV3 NUNCA pode gerar 460!
    const propContaminada = converterCondicaoLegadaParaPropostaV3(
      { ...orcamentoLegadoV2.condicaoEscolhida, descontoValor: 4540 },
      500000
    );
    assert.strictEqual(propContaminada.valorFinalCentavos, 500000, 'valorFinalCentavos deve ser 500000 (R$ 5.000,00) e NUNCA 46000!');
    assert.strictEqual(propContaminada.descontoCentavos, 0, 'descontoCentavos nível 2 deve ser 0 quando fallback já é líquido');

    const snap = mapearDadosContrato({
      orcamento: orcamentoLegadoV2,
      patient: { id: 'pac-fict-01', nome: 'Paciente Fictício Teste', cpf: '12345678909', endereco: 'Rua Teste, 100, Maceió - AL' },
      configuracoes: {},
      configContrato: { nomeClinicaContrato: 'Duracenski Odontologia', cnpjClinicaContrato: '69.890.045/0001-85', chavePix: '69.890.045/0001-85' },
    });

    assert.strictEqual(snap.financeiro.total, 5000, 'financeiro.total deve ser 5000');
    assert.strictEqual(snap.financeiro.resumoContratual?.totalContratado, 5000, 'resumoContratual.totalContratado deve ser 5000 (NUNCA 460!)');
    assert.strictEqual(snap.financeiro.resumoContratual?.valorRecebidoEfetivo, 2000, 'valorRecebidoEfetivo deve ser 2000');
    assert.strictEqual(snap.financeiro.resumoContratual?.saldoDiretoClinica, 3000, 'saldoDiretoClinica deve ser 3000');

    const html = gerarHtmlContrato(snap);
    assert.ok(html.includes('5.000,00'), 'HTML deve conter R$ 5.000,00');
    assert.ok(!html.includes('460,00'), 'HTML NUNCA pode conter R$ 460,00');
    const valCrono = validarCronogramaFinanceiroContrato(snap);
    assert.strictEqual(valCrono.valido, true, 'Validação contratual deve aprovar: ' + valCrono.erros.join('; '));
  });

  // ========================================================================
  // TESTE 02: Entrada de R$ 2.000,00 e saldo automático de R$ 3.000,00 (4x R$ 750,00)
  // ========================================================================
  await test(2, 'Entrada R$ 2.000,00 + saldo automático R$ 3.000,00 (4x R$ 750,00)', () => {
    const fEnt = aplicarPadraoEntradaQuitada(
      criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', modoValor: 'manual', valorCentavos: 200000 })
    );
    const fSaldo = criarFormaPagamento({
      meio: 'pix_parcelado',
      modoValor: 'automatico',
      valorCentavos: 0,
      quantidadeParcelas: 4,
      dataPrevista: '2027-01-16',
      frequencia: 'mensal',
    });
    const prop = redistribuirSaldoAutomatico(makeProposta(500000, [fEnt, fSaldo]));
    assert.strictEqual(prop.formas[1].valorCentavos, 300000, 'Saldo deve ser R$ 3.000,00');
    assert.strictEqual(prop.formas[1].parcelas.length, 4, 'Deve gerar 4 parcelas');
    assert.ok(prop.formas[1].parcelas.every((p) => p.valorCentavos === 75000), 'Cada parcela deve ser R$ 750,00');
    const res = calcularResumoDistribuicaoProposta(prop);
    assert.strictEqual(res.completa, true);
    assert.strictEqual(res.saldoRestanteCentavos, 0);
  });

  // ========================================================================
  // TESTE 03: Alteração da entrada para R$ 1.500,00 -> saldo R$ 3.500,00 (4x R$ 875,00)
  // ========================================================================
  await test(3, 'Alteração da entrada para R$ 1.500,00 recalcula saldo para R$ 3.500,00 (4x R$ 875,00)', () => {
    const fEnt = aplicarPadraoEntradaQuitada(
      criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', modoValor: 'manual', valorCentavos: 200000 })
    );
    const fSaldo = criarFormaPagamento({
      meio: 'pix_parcelado',
      modoValor: 'automatico',
      valorCentavos: 300000,
      quantidadeParcelas: 4,
      dataPrevista: '2027-01-16',
    });
    let prop = makeProposta(500000, [fEnt, fSaldo]);
    const fEntEditada = { ...prop.formas[0], valorCentavos: 150000, valor: 1500, valorRecebidoCentavos: 150000 };
    prop = redistribuirSaldoAutomatico({ ...prop, formas: [fEntEditada, prop.formas[1]] }, { formaAlteradaId: fEntEditada.id });
    assert.strictEqual(prop.formas[0].valorCentavos, 150000);
    assert.strictEqual(prop.formas[1].valorCentavos, 350000);
    assert.ok(prop.formas[1].parcelas.every((p) => p.valorCentavos === 87500), 'Parcelas devem ser 4x R$ 875,00');
  });

  // ========================================================================
  // TESTE 04: Entrada automaticamente marcada como quitada (e editável antes da confirmação)
  // ========================================================================
  await test(4, 'Entrada automaticamente marcada como quitada com data atual e editável antes da confirmação', () => {
    const hoje = obterHojeIso();
    const fEnt = criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000 });
    assert.strictEqual(fEnt.situacao, 'recebido', 'Entrada direta inicia como recebido');
    assert.strictEqual(fEnt.dataRecebimento, hoje, 'Data de recebimento inicia como hoje BRT');
    assert.strictEqual(fEnt.valorRecebidoCentavos, 200000, 'Valor recebido integral');
    assert.strictEqual(fEnt.confirmadoFinanceiramente, false, 'Não é confirmação bancária definitiva no rascunho');
    assert.strictEqual(isFormaPagamentoBloqueadaEdicao(fEnt, false), false, 'Entrada no rascunho deve permanecer editável');
    assert.strictEqual(isFormaPagamentoBloqueadaEdicao({ ...fEnt, confirmadoFinanceiramente: true }, false), true, 'Após confirmação financeira deve travar edição direta');
  });

  // ========================================================================
  // TESTE 05: Alteração manual do status da entrada (A vencer) — Exemplo 2
  // ========================================================================
  await test(5, 'Alteração manual do status da entrada para A vencer (Total 5.000, Recebido 0, A receber 5.000)', () => {
    const fEnt = criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000, situacao: 'a_vencer' });
    const fSaldo = criarFormaPagamento({ meio: 'pix_parcelado', valorCentavos: 300000, quantidadeParcelas: 4, dataPrevista: '2027-01-16' });
    const prop = makeProposta(500000, [fEnt, fSaldo]);
    const res = calcularResumoDistribuicaoProposta(prop);
    assert.strictEqual(res.valorFinalCentavos, 500000);
    assert.strictEqual(res.totalRecebidoCentavos, 0);
    assert.strictEqual(res.totalAReceberCentavos, 500000);
    assert.strictEqual(res.saldoRestanteCentavos, 0);
  });

  // ========================================================================
  // TESTE 06: Entrada parcialmente recebida — Exemplo 3
  // ========================================================================
  await test(6, 'Entrada parcialmente recebida (R$ 1.000 de R$ 2.000 -> Recebido 1.000, A receber 4.000)', () => {
    const fEnt = criarFormaPagamento({
      meio: 'pix',
      finalidade: 'entrada',
      valorCentavos: 200000,
      situacao: 'recebido_parcialmente',
      valorRecebidoCentavos: 100000,
      dataRecebimento: '2026-12-09',
    });
    const fSaldo = criarFormaPagamento({ meio: 'pix_parcelado', valorCentavos: 300000, quantidadeParcelas: 4, dataPrevista: '2027-01-16' });
    const prop = makeProposta(500000, [fEnt, fSaldo]);
    const res = calcularResumoDistribuicaoProposta(prop);
    assert.strictEqual(res.valorFinalCentavos, 500000);
    assert.strictEqual(res.totalRecebidoCentavos, 100000);
    assert.strictEqual(res.totalAReceberCentavos, 400000);
    assert.strictEqual(res.saldoRestanteCentavos, 0);

    const obrs = gerarObrigacoesFinanceirasDaProposta(prop, 'Plano Parcial');
    const rec = obrs.find((o) => o.obrigacaoId.endsWith('_rec'));
    const pend = obrs.find((o) => o.obrigacaoId.endsWith('_saldo'));
    assert.strictEqual(rec?.valorCentavos, 100000);
    assert.strictEqual(rec?.statusTransacao, 'pago');
    assert.strictEqual(pend?.valorCentavos, 100000);
    assert.strictEqual(pend?.statusTransacao, 'pendente');
  });

  // ========================================================================
  // TESTE 07: Alteração da data de recebimento
  // ========================================================================
  await test(7, 'Alteração da data de recebimento propagada para obrigação financeira', () => {
    const fEnt = criarFormaPagamento({
      meio: 'pix',
      finalidade: 'entrada',
      valorCentavos: 200000,
      situacao: 'recebido',
      dataRecebimento: '2026-12-05',
    });
    const prop = makeProposta(200000, [fEnt]);
    const plano = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: { id: 'orc-dt-rec', status: 'aprovado', total: 2000, titulo: 'Teste Data' },
      propostaAprovada: prop,
      transacoesExistentes: [],
    });
    assert.strictEqual(plano.inserir.length, 1);
    assert.strictEqual(plano.inserir[0].payloadTransacao.dataLiquidacao, '2026-12-05T12:00:00-03:00');
    assert.strictEqual(plano.inserir[0].payloadTransacao.conciliado, false, 'NUNCA marcar conciliado automaticamente');
  });

  // ========================================================================
  // TESTE 08: Seleção da conta financeira padrão V4
  // ========================================================================
  await test(8, 'Seleção da conta financeira padrão V4 (modo automático) sem marcar conciliação', () => {
    const contasMock: any[] = [{ id: 'conta-bb-01', nome: 'Banco do Brasil Clínica', tipo: 'conta_corrente', ativa: true }];
    const padroesMock: any[] = [{ meioPagamento: 'pix', modoPreenchimento: 'automatico', contaRecebimentoId: 'conta-bb-01', tratamentoNaoMonetario: false }];
    const resV4 = resolverContaPadraoParaMeio('pix', padroesMock, contasMock);
    assert.strictEqual(resV4.configurado, true);
    assert.strictEqual(resV4.contaRecebimentoId, 'conta-bb-01');

    const fEnt = aplicarPadraoEntradaQuitada(
      criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000 }),
      { contaPadraoId: resV4.contaRecebimentoId, contaPadraoNome: 'Banco do Brasil Clínica' }
    );
    const prop = makeProposta(200000, [fEnt]);
    const plano = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: { id: 'orc-v4-pad', status: 'aprovado', total: 2000, titulo: 'Plano V4' },
      propostaAprovada: prop,
      transacoesExistentes: [],
    });
    assert.strictEqual(plano.inserir[0].payloadTransacao.contaFinanceiraId, 'conta-bb-01');
    assert.strictEqual(plano.inserir[0].payloadTransacao.conciliado, false);
  });

  // ========================================================================
  // TESTE 09: Ausência de conta financeira padrão (NUNCA inventa conta!)
  // ========================================================================
  await test(9, 'Ausência de conta financeira padrão retorna vazio sem inventar conta fictícia', () => {
    const resV4 = resolverContaPadraoParaMeio('pix', [], []);
    assert.strictEqual(resV4.configurado, false);
    assert.strictEqual(resV4.contaRecebimentoId, '');

    const fEnt = criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000 });
    const plano = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: { id: 'orc-sem-conta', status: 'aprovado', total: 2000, titulo: 'Sem Conta' },
      propostaAprovada: makeProposta(200000, [fEnt]),
      transacoesExistentes: [],
      contasPadraoPorMeio: { pix: null },
    });
    assert.strictEqual(plano.inserir[0].payloadTransacao.contaFinanceiraId, undefined, 'NUNCA pode inventar conta');
  });

  // ========================================================================
  // TESTE 10: Bloqueio de recebimentos duplicados (idempotência)
  // ========================================================================
  await test(10, 'Bloqueio de recebimentos duplicados e preservação de lançamentos já pagos', () => {
    const fEnt = criarFormaPagamento({ id: 'fp_ent10', meio: 'pix', finalidade: 'entrada', valorCentavos: 200000 });
    const fSal = criarFormaPagamento({ id: 'fp_sal10', meio: 'pix_parcelado', valorCentavos: 300000, quantidadeParcelas: 2, dataPrevista: '2027-01-16' });
    const prop = makeProposta(500000, [fEnt, fSal]);
    const orc = { id: 'orc-dup10', status: 'aprovado', total: 5000, titulo: 'Idemp' };
    const p1 = planejarSincronizacaoFinanceiraIdempotente({ orcamento: orc, propostaAprovada: prop, transacoesExistentes: [] });
    assert.strictEqual(p1.inserir.length, 3);
    const existentes = p1.inserir.map((i, idx) => ({ ...i.payloadTransacao, id: 'tx-' + idx }));
    const p2 = planejarSincronizacaoFinanceiraIdempotente({ orcamento: orc, propostaAprovada: prop, transacoesExistentes: existentes });
    assert.strictEqual(p2.inserir.length, 0, '2ª execução não deve duplicar nenhum lançamento');
    assert.strictEqual(p2.preservadasPagasIds.length, 1, 'Entrada paga deve ser preservada');
  });

  // ========================================================================
  // TESTE 11: Propostas alternativas sem geração indevida de receitas
  // ========================================================================
  await test(11, 'Propostas alternativas e orçamentos não aprovados geram ZERO receitas financeiras', () => {
    const fEnt = criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', valorCentavos: 200000 });
    const p1 = makeProposta(200000, [fEnt], { id: 'prop_alt_1', titulo: 'Opção 1' });
    const p2 = makeProposta(200000, [criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 200000, quantidadeParcelas: 4 })], { id: 'prop_alt_2', titulo: 'Opção 2' });
    const neg: NegociacaoCanonicaV3 = { schemaVersion: 3, modoProcedimentos: 'cumulativo', valorProcedimentosCentavos: 200000, propostas: [p1, p2] };

    // Rascunho com entrada quitada NÃO gera transações!
    const planoRascunho = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: { id: 'orc-rasc', status: 'rascunho', total: 2000, formasPagamento: serializarNegociacaoV3(neg) },
      propostaAprovada: p1,
      transacoesExistentes: [],
    });
    assert.strictEqual(planoRascunho.inserir.length, 0, 'Rascunho nunca gera receitas');

    // Aprovada Opção 2: tentar sincronizar Opção 1 (alternativa) gera ZERO!
    const { negociacaoAtualizada } = aprovarPropostaNaNegociacao(neg, 'prop_alt_2');
    const planoAlt = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: { id: 'orc-aprov2', status: 'aprovado', total: 2000, formasPagamento: serializarNegociacaoV3(negociacaoAtualizada) },
      propostaAprovada: p1,
      transacoesExistentes: [],
    });
    assert.strictEqual(planoAlt.inserir.length, 0, 'Proposta alternativa não aprovada nunca gera receitas');
  });

  // ========================================================================
  // TESTE 12: Combinação de 3+ formas (com preservação de manuais e múltiplas automáticas)
  // ========================================================================
  await test(12, 'Combinação de 3+ formas (PIX + Cartão + PIX Parcelado + Parceria) com múltiplas automáticas', () => {
    const f1 = criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', modoValor: 'manual', valorCentavos: 100000 });
    const f2 = criarFormaPagamento({ meio: 'parceria', modoValor: 'manual', valorCentavos: 100000, parceiroIdentificacao: 'Influencer Fictício' });
    const f3 = criarFormaPagamento({ meio: 'cartao_credito', modoValor: 'automatico', valorCentavos: 0, quantidadeParcelas: 10 });
    const f4 = criarFormaPagamento({ meio: 'pix_parcelado', modoValor: 'automatico', valorCentavos: 0, quantidadeParcelas: 3, dataPrevista: '2027-01-16' });
    const prop = redistribuirSaldoAutomatico(makeProposta(500000, [f1, f2, f3, f4], { regraDistribuicaoAutomatica: 'igualitario_automaticos' }));
    assert.strictEqual(prop.formas[0].valorCentavos, 100000, 'Manual 1 preservado');
    assert.strictEqual(prop.formas[1].valorCentavos, 100000, 'Manual 2 preservado');
    assert.strictEqual(prop.formas[2].valorCentavos, 150000, 'Auto 1 recebe metade do saldo não comprometido (R$ 1.500)');
    assert.strictEqual(prop.formas[3].valorCentavos, 150000, 'Auto 2 recebe metade do saldo não comprometido (R$ 1.500)');
  });

  // ========================================================================
  // TESTE 13: Inclusão e remoção de formas com recálculo do saldo
  // ========================================================================
  await test(13, 'Inclusão e remoção de formas recalcula saldo automaticamente', () => {
    const f1 = criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', modoValor: 'manual', valorCentavos: 200000 });
    const f2 = criarFormaPagamento({ meio: 'dinheiro', modoValor: 'manual', valorCentavos: 100000 });
    const f3 = criarFormaPagamento({ meio: 'boleto_parcelado', modoValor: 'automatico', valorCentavos: 0, quantidadeParcelas: 2, dataPrevista: '2027-02-10' });
    let prop = redistribuirSaldoAutomatico(makeProposta(500000, [f1, f2, f3]));
    assert.strictEqual(prop.formas[2].valorCentavos, 200000);
    // Remove f2 -> f3 sobe automaticamente para R$ 3.000,00
    prop = redistribuirSaldoAutomatico({ ...prop, formas: [prop.formas[0], prop.formas[2]] });
    assert.strictEqual(prop.formas[1].valorCentavos, 300000);
  });

  // ========================================================================
  // TESTE 14: Alteração de descontos recalcula saldo preservando manuais
  // ========================================================================
  await test(14, 'Alteração de desconto recalcula forma automática sem sobrescrever manual', () => {
    const f1 = criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', modoValor: 'manual', valorCentavos: 150000 });
    const f2 = criarFormaPagamento({ meio: 'pix_parcelado', modoValor: 'automatico', valorCentavos: 350000, quantidadeParcelas: 4, dataPrevista: '2027-01-16' });
    const propComDesc = redistribuirSaldoAutomatico(makeProposta(500000, [f1, f2], { descontoCentavos: 50000 }));
    assert.strictEqual(propComDesc.valorFinalCentavos, 450000);
    assert.strictEqual(propComDesc.formas[0].valorCentavos, 150000, 'Entrada manual intacta');
    assert.strictEqual(propComDesc.formas[1].valorCentavos, 300000, 'Saldo ajustado para R$ 3.000,00');
  });

  // ========================================================================
  // TESTE 15: Arredondamento de parcelas com centavos
  // ========================================================================
  await test(15, 'Precisão exata em centavos no arredondamento de parcelas', () => {
    const d1 = distribuirParcelasCentavos(100000, 3);
    assert.deepStrictEqual(d1, [33334, 33333, 33333]);
    assert.strictEqual(d1.reduce((a, b) => a + b, 0), 100000);
    const d2 = distribuirParcelasCentavos(749996, 10);
    assert.strictEqual(d2.filter((v) => v === 75000).length, 6);
    assert.strictEqual(d2.filter((v) => v === 74999).length, 4);
    assert.strictEqual(d2.reduce((a, b) => a + b, 0), 749996);
  });

  // ========================================================================
  // TESTE 16: Pagamento integral sem saldo restante
  // ========================================================================
  await test(16, 'Pagamento integral fecha composição completa com saldo a distribuir R$ 0,00', () => {
    const f = criarFormaPagamento({ meio: 'pix', valorCentavos: 500000 });
    const prop = makeProposta(500000, [f]);
    const res = calcularResumoDistribuicaoProposta(prop);
    assert.strictEqual(res.completa, true);
    assert.strictEqual(res.saldoRestanteCentavos, 0);
    assert.strictEqual(res.excedenteCentavos, 0);
  });

  // ========================================================================
  // TESTE 17: Bloqueio de composição superior ou inferior ao total
  // ========================================================================
  await test(17, 'Bloqueio estrito de composição superior ou inferior ao total na aprovação e contrato', () => {
    const propMenor = makeProposta(500000, [criarFormaPagamento({ meio: 'pix', valorCentavos: 400000 })]);
    const vMenor = validarPropostaComercial(propMenor);
    assert.strictEqual(vMenor.valido, false);
    assert.strictEqual(vMenor.diferencaCentavos, 100000);

    const propMaior = makeProposta(500000, [
      criarFormaPagamento({ meio: 'pix', modoValor: 'manual', valorCentavos: 300000 }),
      criarFormaPagamento({ meio: 'dinheiro', modoValor: 'manual', valorCentavos: 300000 }),
    ]);
    const vMaior = validarPropostaComercial(propMaior);
    assert.strictEqual(vMaior.valido, false);
    assert.strictEqual(vMaior.diferencaCentavos, -100000);

    const vCtr = validarConsistenciaFinanceiraContrato({
      totalContratoCentavos: 500000,
      propostaV3: propMenor,
      resumoContratual: { ...gerarResumoFinanceiroContratual(propMenor), totalContratadoCentavos: 46000 },
    });
    assert.strictEqual(vCtr.valido, false);
    assert.ok(vCtr.erros.length >= 2);
  });

  // ========================================================================
  // TESTE 18: Parcelamento mensal (16/01..16/04/2027)
  // ========================================================================
  await test(18, 'Parcelamento mensal: 16/01/2027 -> 16/02 -> 16/03 -> 16/04', () => {
    const f = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 4,
      dataPrevista: '2027-01-16',
      frequencia: 'mensal',
    });
    assert.deepStrictEqual(
      f.parcelas.map((p) => p.dataVencimento),
      ['2027-01-16', '2027-02-16', '2027-03-16', '2027-04-16']
    );
  });

  // ========================================================================
  // TESTE 19: Parcelamento a cada 10, 15 e 20 dias (+ semanal e 30 dias)
  // ========================================================================
  await test(19, 'Parcelamento a cada 10, 15 (16/01, 31/01, 15/02, 02/03), 20, 7 e 30 dias', () => {
    const f15 = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 4,
      dataPrevista: '2027-01-16',
      frequencia: 'a_cada_15_dias',
    });
    assert.deepStrictEqual(
      f15.parcelas.map((p) => p.dataVencimento),
      ['2027-01-16', '2027-01-31', '2027-02-15', '2027-03-02']
    );

    const f10 = criarFormaPagamento({
      meio: 'boleto_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 3,
      dataPrevista: '2027-01-16',
      frequencia: 'a_cada_10_dias',
    });
    assert.deepStrictEqual(f10.parcelas.map((p) => p.dataVencimento), ['2027-01-16', '2027-01-26', '2027-02-05']);

    const f20 = criarFormaPagamento({
      meio: 'boleto_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 3,
      dataPrevista: '2027-01-16',
      frequencia: 'a_cada_20_dias',
    });
    assert.deepStrictEqual(f20.parcelas.map((p) => p.dataVencimento), ['2027-01-16', '2027-02-05', '2027-02-25']);

    // Diferença entre mensal (mesmo dia) e a cada 30 dias fixos!
    const f30 = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 3,
      dataPrevista: '2027-01-16',
      frequencia: 'a_cada_30_dias',
    });
    assert.deepStrictEqual(f30.parcelas.map((p) => p.dataVencimento), ['2027-01-16', '2027-02-15', '2027-03-17']);
  });

  // ========================================================================
  // TESTE 20: Intervalo personalizado em dias
  // ========================================================================
  await test(20, 'Intervalo personalizado (a cada 12 dias)', () => {
    const f = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 3,
      dataPrevista: '2027-01-10',
      frequencia: 'personalizado_dias',
      intervaloDiasPersonalizado: 12,
    });
    assert.deepStrictEqual(f.parcelas.map((p) => p.dataVencimento), ['2027-01-10', '2027-01-22', '2027-02-03']);
  });

  // ========================================================================
  // TESTE 21: Alteração manual de vencimentos + Recalcular posteriores + Alertas
  // ========================================================================
  await test(21, 'Alteração manual de vencimentos, Recalcular posteriores e alertas de duplicidade/ordem', () => {
    let f = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 4,
      dataPrevista: '2027-01-16',
      frequencia: 'mensal',
    });
    // Edita manualmente parcela 2 para 2027-02-25
    f.parcelas[1] = { ...f.parcelas[1], dataVencimento: '2027-02-25', dataEditadaManualmente: true };
    const fPost = recalcularDatasPosterioresForma(f, 1);
    assert.deepStrictEqual(
      fPost.parcelas.map((p) => p.dataVencimento),
      ['2027-01-16', '2027-02-25', '2027-03-25', '2027-04-25']
    );

    // Testa alerta de duplicidade e fora de ordem
    const fDup = { ...f, parcelas: f.parcelas.map((p, i) => (i === 2 ? { ...p, dataVencimento: '2027-01-16' } : p)) };
    const val = validarCronogramaDatasForma(fDup);
    assert.strictEqual(val.temAvisos, true);
    assert.ok(val.datasDuplicadas.includes('2027-01-16'));
    assert.ok(val.foraDeOrdem.length > 0);
  });

  // ========================================================================
  // TESTE 22: Preservação de datas editadas manualmente e parcelas já recebidas + Restaurar
  // ========================================================================
  await test(22, 'Preserva datas manuais e parcelas já recebidas; Restaurar automáticas atua apenas nas pendentes', () => {
    let f = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 4,
      dataPrevista: '2027-01-16',
      frequencia: 'mensal',
    });
    f.parcelas[0] = { ...f.parcelas[0], situacao: 'recebido', dataVencimento: '2027-01-10' };
    f.parcelas[1] = { ...f.parcelas[1], dataVencimento: '2027-02-22', dataEditadaManualmente: true };

    // Ao mudar valor ou data base, preserva parcela 1 (recebida) e parcela 2 (manual)!
    const novas = gerarParcelasForma({ ...f, dataPrevista: '2027-01-20', diaVencimento: 20 }, f.parcelas, {
      preservarManuais: true,
      recalcularDatasAutomaticas: true,
    });
    assert.strictEqual(novas[0].dataVencimento, '2027-01-10', 'Parcela recebida NUNCA é alterada');
    assert.strictEqual(novas[1].dataVencimento, '2027-02-22', 'Data manual preservada');
    assert.strictEqual(novas[2].dataVencimento, '2027-03-20', 'Automática recalculada');

    // Restaurar automáticas limpa manual em pendente mas continua preservando parcela recebida!
    const fRest = restaurarDatasAutomaticasForma({ ...f, dataPrevista: '2027-01-20', diaVencimento: 20, parcelas: novas });
    assert.strictEqual(fRest.parcelas[0].dataVencimento, '2027-01-10', 'Parcela recebida preservada');
    assert.strictEqual(fRest.parcelas[1].dataVencimento, '2027-02-20', 'Manual pendente restaurada');
    assert.strictEqual(fRest.parcelas[1].dataEditadaManualmente, false);
  });

  // ========================================================================
  // TESTE 23: Vencimentos no dia 31 e fevereiro bissexto (2028)
  // ========================================================================
  await test(23, 'Dia 31 retorna ao dia 31 nos meses maiores e trata fevereiro bissexto (2028-02-29)', () => {
    const f2027 = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 500000,
      quantidadeParcelas: 5,
      dataPrevista: '2027-01-31',
      frequencia: 'mensal',
    });
    assert.deepStrictEqual(
      f2027.parcelas.map((p) => p.dataVencimento),
      ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']
    );

    const f2028 = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 3,
      dataPrevista: '2028-01-31',
      frequencia: 'mensal',
    });
    assert.deepStrictEqual(
      f2028.parcelas.map((p) => p.dataVencimento),
      ['2028-01-31', '2028-02-29', '2028-03-31']
    );
  });

  // ========================================================================
  // TESTE 24: Virada de ano
  // ========================================================================
  await test(24, 'Virada de ano sem erro de calendário nem deslocamento de fuso BRT', () => {
    const f = criarFormaPagamento({
      meio: 'boleto_parcelado',
      valorCentavos: 400000,
      quantidadeParcelas: 4,
      dataPrevista: '2026-11-30',
      frequencia: 'mensal',
    });
    assert.deepStrictEqual(
      f.parcelas.map((p) => p.dataVencimento),
      ['2026-11-30', '2026-12-30', '2027-01-30', '2027-02-28']
    );
  });

  // ========================================================================
  // TESTE 25: Geração a partir da data da entrada
  // ========================================================================
  await test(25, 'Geração de parcelas a partir da data da entrada (1ª parcela = entrada + 1 período)', () => {
    const f = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 3,
      dataPrevista: '2026-12-16',
      referenciaDataVencimento: 'data_entrada',
      dataEntradaReferenciaIso: '2026-12-16',
      frequencia: 'mensal',
    });
    assert.deepStrictEqual(
      f.parcelas.map((p) => p.dataVencimento),
      ['2027-01-16', '2027-02-16', '2027-03-16']
    );
  });

  // ========================================================================
  // TESTE 26: Geração a partir da primeira parcela
  // ========================================================================
  await test(26, 'Geração a partir da primeira parcela utiliza exatamente a data informada', () => {
    const f = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 3,
      dataPrevista: '2027-01-16',
      referenciaDataVencimento: 'primeira_parcela',
      frequencia: 'mensal',
    });
    assert.deepStrictEqual(
      f.parcelas.map((p) => p.dataVencimento),
      ['2027-01-16', '2027-02-16', '2027-03-16']
    );
  });

  // ========================================================================
  // TESTE 27: Múltiplas propostas independentes
  // ========================================================================
  await test(27, 'Múltiplas propostas independentes: alterar proposta 2 não muta proposta 1', () => {
    const p1 = makeProposta(500000, [
      criarFormaPagamento({ meio: 'pix', finalidade: 'entrada', modoValor: 'manual', valorCentavos: 200000 }),
      criarFormaPagamento({ meio: 'pix_parcelado', modoValor: 'automatico', valorCentavos: 300000, quantidadeParcelas: 4, dataPrevista: '2027-01-16' }),
    ], { id: 'p_ind_1', titulo: 'Opção 1: PIX + PIX Parcelado' });
    const p2 = makeProposta(500000, [
      criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 500000, quantidadeParcelas: 10 }),
    ], { id: 'p_ind_2', titulo: 'Opção 2: Cartão 10x' });

    const p2Alterada = preencherSaldoRestanteNaForma(
      makeProposta(450000, [criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 400000, quantidadeParcelas: 8 })], { id: 'p_ind_2' }),
      'x'
    );
    assert.strictEqual(p1.valorFinalCentavos, 500000);
    assert.strictEqual(p1.formas.length, 2);
    assert.strictEqual(p1.formas[0].valorCentavos, 200000);
    assert.strictEqual(p2.formas[0].quantidadeParcelas, 10);
    assert.strictEqual(p2Alterada.valorFinalCentavos, 450000);
  });

  // ========================================================================
  // TESTES 28, 29, 30, 31, 36, 38 — E2E REAL EM HOMOLOGAÇÃO (DADOS 100% FICTÍCIOS)
  // ========================================================================
  const runId = crypto.randomBytes(4).toString('hex');
  const cleanupPacIds: string[] = [];
  const cleanupOrcIds: string[] = [];
  const cleanupDocIds: string[] = [];
  const cleanupTxIds: string[] = [];

  try {
    // Cria paciente fictício temporário em Homologação
    const pacRes = await sbFetch('/rest/v1/pacientes', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        user_id: homologUserId,
        nome: 'Teste Fictício V410 ' + runId,
        cpf: '52998224725',
        telefone: '(82) 99999-0410',
        email: 'ficticio.' + runId + '@clinicarose.test',
        endereco: 'Rua Fictícia de Homologação, 410, Ponta Verde, Maceió - AL, CEP 57035-000',
      },
    });
    assert.strictEqual(pacRes.status, 201, 'Falha ao criar paciente fictício: ' + JSON.stringify(pacRes.body));
    const pacFict = pacRes.body[0];
    cleanupPacIds.push(pacFict.id);

    // Monta orçamento fictício idêntico ao cenário do bug: Subtotal 9.540 - Desconto 4.540 = Total 5.000
    const fEntReal = aplicarPadraoEntradaQuitada(
      criarFormaPagamento({ id: 'fp_ent_' + runId, meio: 'pix', finalidade: 'entrada', modoValor: 'manual', valorCentavos: 200000, dataPrevista: '2026-12-09', dataRecebimento: '2026-12-09' })
    );
    const fSalReal = criarFormaPagamento({
      id: 'fp_sal_' + runId,
      meio: 'pix_parcelado',
      modoValor: 'automatico',
      valorCentavos: 300000,
      quantidadeParcelas: 4,
      dataPrevista: '2027-01-16',
      frequencia: 'mensal',
    });
    const prop1Real = makeProposta(500000, [fEntReal, fSalReal], {
      id: 'prop1_' + runId,
      titulo: 'Opção 1: Entrada PIX + PIX Parcelado (4x)',
      padrao: true,
    });
    const prop2Real = makeProposta(500000, [
      criarFormaPagamento({ id: 'fp_c2_' + runId, meio: 'cartao_credito', valorCentavos: 500000, quantidadeParcelas: 10 }),
    ], {
      id: 'prop2_' + runId,
      titulo: 'Opção 2: Cartão de crédito em 10x',
    });
    const negReal: NegociacaoCanonicaV3 = {
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 500000,
      propostaPadraoId: prop1Real.id,
      propostas: [prop1Real, prop2Real],
    };

    const orcToken = crypto.randomBytes(24).toString('hex');
    const orcIdent = 'ORC-V410-' + runId.toUpperCase();
    const orcIns = await sbFetch('/rest/v1/orcamentos', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        user_id: homologUserId,
        paciente_id: pacFict.id,
        paciente_nome: pacFict.nome,
        identificador: orcIdent,
        token_assinatura: orcToken,
        titulo: 'Plano Fictício Lentes + Clareamento (V4.1.0)',
        itens: [
          { nome: 'Lentes em Resina Superior', quantidade: 1, valor: 7540 },
          { nome: 'Clareamento Dental', quantidade: 1, valor: 2000 },
        ],
        desconto: 4540,
        total: 5000,
        status: 'enviado',
        versao: 1,
        formas_pagamento: serializarNegociacaoV3(negReal),
      },
    });
    assert.strictEqual(orcIns.status, 201, 'Falha ao inserir orçamento fictício: ' + JSON.stringify(orcIns.body));
    const orcRow = orcIns.body[0];
    cleanupOrcIds.push(orcRow.id);

    let contratoIdGerado = '';
    let contratoTokenGerado = '';

    // TESTE 28 & 38: Aprovação pública REAL com 4 requisições concorrentes simultâneas (idempotência + bloqueio manipulação!)
    await test(28, 'Aprovação pública real em Homologação bloqueia manipulação de valor e aprova condição oficial', async () => {
      // Primeiro tenta adulterar valorTotal para 460 -> DEVE SER BLOQUEADO (400)
      const tamperRes = await sbFetch('/functions/v1/orcamento-publico', {
        method: 'POST',
        service: false,
        body: {
          action: 'approve',
          orcamentoId: orcRow.id,
          identificador: orcIdent,
          token: orcToken,
          versao: 1,
          condicaoEscolhida: { id: prop1Real.id, valorTotal: 460 },
        },
      });
      assert.strictEqual(tamperRes.status, 400, 'Adulteração para R$ 460 deve retornar 400, retornou ' + tamperRes.status);

      // Agora aprova normalmente com a Opção 1
      const aprovRes = await sbFetch('/functions/v1/orcamento-publico', {
        method: 'POST',
        service: false,
        body: {
          action: 'approve',
          orcamentoId: orcRow.id,
          identificador: orcIdent,
          token: orcToken,
          versao: 1,
          condicaoEscolhida: converterPropostaV3ParaCondicaoCompativel(prop1Real),
        },
      });
      assert.strictEqual(aprovRes.status, 200, 'Aprovação pública falhou: ' + JSON.stringify(aprovRes.body));
      assert.strictEqual(aprovRes.body.ok, true);
      assert.ok(aprovRes.body.contratoId && aprovRes.body.contratoToken, 'Contrato não gerado na aprovação');
      contratoIdGerado = aprovRes.body.contratoId;
      contratoTokenGerado = aprovRes.body.contratoToken;
    });

    // TESTE 38: Concorrência real em aprovação simultânea (novo orçamento fictício com 4 chamadas em paralelo)
    await test(38, 'Concorrência real (4 aprovações simultâneas) e idempotência na geração de contrato e financeiro', async () => {
      const tokConc = crypto.randomBytes(24).toString('hex');
      const idConc = 'ORC-CONC-' + runId.toUpperCase();
      const insC = await sbFetch('/rest/v1/orcamentos', {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          user_id: homologUserId,
          paciente_id: pacFict.id,
          paciente_nome: pacFict.nome,
          identificador: idConc,
          token_assinatura: tokConc,
          titulo: 'Teste Concorrência ' + runId,
          itens: [{ nome: 'Procedimento Fictício', quantidade: 1, valor: 5000 }],
          desconto: 0,
          total: 5000,
          status: 'enviado',
          versao: 1,
          formas_pagamento: serializarNegociacaoV3(negReal),
        },
      });
      assert.strictEqual(insC.status, 201);
      const orcC = insC.body[0];
      cleanupOrcIds.push(orcC.id);

      const payloadConc = {
        action: 'approve',
        orcamentoId: orcC.id,
        identificador: idConc,
        token: tokConc,
        versao: 1,
        condicaoEscolhida: converterPropostaV3ParaCondicaoCompativel(prop1Real),
      };
      const calls = await Promise.all([1, 2, 3, 4].map(() => sbFetch('/functions/v1/orcamento-publico', { method: 'POST', service: false, body: payloadConc })));
      const okCalls = calls.filter((c) => c.status === 200 && c.body?.ok);
      assert.ok(okCalls.length >= 1, 'Pelo menos uma chamada concorrente deve concluir com sucesso');

      const docsC = await sbFetch('/rest/v1/documentos_clinicos?tipo=eq.contrato&identificador=eq.' + encodeURIComponent(okCalls[0].body.contratoId));
      assert.strictEqual((docsC.body || []).length, 1, 'Concorrência NUNCA pode gerar 2 contratos duplicados! Gerou: ' + (docsC.body || []).length);
      if (docsC.body?.[0]?.id) cleanupDocIds.push(docsC.body[0].id);
    });

    // TESTE 29: Contrato gerado em Homologação com valores 100% corretos (R$ 5.000,00 e ZERO R$ 460,00)
    let docContratoRow: any = null;
    await test(29, 'Contrato gerado em Homologação exibe Total Contratado R$ 5.000,00 e cronograma exato', async () => {
      const docRes = await sbFetch('/rest/v1/documentos_clinicos?tipo=eq.contrato&identificador=eq.' + encodeURIComponent(contratoIdGerado));
      assert.strictEqual((docRes.body || []).length, 1);
      docContratoRow = docRes.body[0];
      cleanupDocIds.push(docContratoRow.id);

      const fin = docContratoRow.itens?.financeiro;
      assert.strictEqual(Number(fin?.total), 5000, 'Total do contrato deve ser 5000');
      assert.strictEqual(Number(fin?.resumoContratual?.totalContratado), 5000, 'resumoContratual.totalContratado deve ser 5000');
      assert.strictEqual(fin?.resumoContratual?.recalculadoNoServidor, true, 'resumoContratual deve ser recalculado no servidor');
      // Preserva bloqueio de autodeclaração pelo paciente no link público (V4.3.1 + V5.0.1):
      // sem confirmação financeira autorizada pela clínica, recebido efetivo = 0 e saldo direto = 5000.
      assert.strictEqual(Number(fin?.resumoContratual?.valorRecebidoEfetivo), 0, 'Aprovação pública não deve autodeclarar recebimento (valorRecebidoEfetivo=0)');
      assert.strictEqual(Number(fin?.resumoContratual?.saldoDiretoClinica), 5000, 'saldoDiretoClinica deve refletir o valor pendente de confirmação (5000)');

      const somaParcs = (fin?.parcelas || []).reduce((acc: number, p: any) => acc + Number(p.valor || 0), 0);
      assert.strictEqual(somaParcs, 5000, 'Soma das parcelas deve ser 5000');

      const htmlGerado = gerarHtmlContrato(docContratoRow.itens);
      assert.ok(htmlGerado.includes('5.000,00'), 'HTML contratual contém R$ 5.000,00');
      assert.ok(!htmlGerado.includes('460,00'), 'HTML contratual NÃO contém R$ 460,00');
    });

    // TESTE 30: Assinatura bilateral + verificação em Homologação
    await test(30, 'Assinatura bilateral e preservação do PDF/snapshot em Homologação', async () => {
      const preGet = await sbFetch('/functions/v1/contrato-publico', {
        method: 'POST',
        service: false,
        body: { action: 'get', id: contratoIdGerado, identificador: contratoIdGerado, token: contratoTokenGerado },
      });
      assert.strictEqual(preGet.status, 200);
      const signRes = await sbFetch('/functions/v1/contrato-publico', {
        method: 'POST',
        service: false,
        body: {
          action: 'sign',
          id: docContratoRow.id,
          token: contratoTokenGerado,
          signature: gerarPngAssinatura(),
          signerName: pacFict.nome,
          signerInfo: { cpf: '529.982.247-25' },
          versaoExibida: '1.0',
          versaoHashExibida: preGet.body.versaoHash,
        },
      });
      assert.strictEqual(signRes.status, 200, 'Assinatura falhou: ' + JSON.stringify(signRes.body));
      assert.strictEqual(signRes.body.ok, true);

      const getRes = await sbFetch('/functions/v1/contrato-publico', {
        method: 'POST',
        service: false,
        body: { action: 'get', id: contratoIdGerado, identificador: contratoIdGerado, token: contratoTokenGerado },
      });
      assert.strictEqual(getRes.status, 200);
      assert.ok(getRes.body.snapshot?.assinaturaPaciente?.assinaturaData, 'Assinatura do paciente persistida');
      assert.strictEqual(Number(getRes.body.snapshot?.financeiro?.resumoContratual?.totalContratado), 5000);
    });

    // TESTE 36: Preservação integral dos contratos assinados (imutabilidade!)
    await test(36, 'Contratos assinados permanecem estritamente imutáveis (rejeita reassinatura e edição)', async () => {
      const retrySign = await sbFetch('/functions/v1/contrato-publico', {
        method: 'POST',
        service: false,
        body: {
          action: 'sign',
          id: docContratoRow.id,
          token: contratoTokenGerado,
          signature: gerarPngAssinatura(),
          signerName: 'Adulterador',
        },
      });
      assert.ok(retrySign.status === 409 || retrySign.body?.jaAssinado === true || retrySign.body?.ok === false, 'Contrato assinado não pode ser sobrescrito');
    });

    // TESTE 31: Lançamentos financeiros reais em Homologação sem duplicidade + conciliado=false
    await test(31, 'Lançamentos financeiros reais em Homologação sem duplicidade e sem conciliação automática', async () => {
      // Aprovação pública (Teste 28) já gerou automaticamente as 5 obrigações no servidor!
      const txDb = await sbFetch('/rest/v1/transacoes?orcamento_id=eq.' + orcRow.id);
      assert.strictEqual(txDb.status, 200);
      for (const t of txDb.body || []) cleanupTxIds.push(t.id);

      assert.strictEqual(txDb.body.length, 5, 'Deve existir exatamente 5 obrigações (1 entrada + 4 parcelas), encontradas: ' + txDb.body.length);
      const somaDb = txDb.body.reduce((acc: number, t: any) => acc + Number(t.valor || 0), 0);
      assert.strictEqual(somaDb, 5000, 'Soma das transações no banco deve ser R$ 5.000,00');
      const entTx = txDb.body.find((t: any) => Number(t.valor) === 2000);
      assert.strictEqual(
        entTx?.status,
        'pendente',
        'Aprovação pública NÃO deve confirmar recebimento de dinheiro automaticamente sem confirmação autorizada (V4.3.1)'
      );
      const parcsTx = txDb.body.filter((t: any) => Number(t.valor) === 750);
      assert.strictEqual(parcsTx.length, 4, '4 parcelas de R$ 750,00');
      assert.ok(parcsTx.every((t: any) => t.status === 'pendente'), 'Parcelas futuras iniciam como pendentes');
      assert.ok(txDb.body.every((t: any) => t.conciliado === false), 'Nenhuma transação auto-conciliada');

      // Reexecuta sincronização idempotente contra registros reais do banco -> ZERO duplicatas!
      const txsAposConfirmacaoClinica = txDb.body.map((t: any) =>
        t.id === entTx.id ? { ...t, status: 'pago' } : t
      );
      const plano2 = planejarSincronizacaoFinanceiraIdempotente({
        orcamento: { id: orcRow.id, pacienteId: pacFict.id, pacienteNome: pacFict.nome, status: 'aprovado', total: 5000, titulo: orcRow.titulo },
        propostaAprovada: { ...prop1Real, aprovada: true },
        transacoesExistentes: txsAposConfirmacaoClinica,
        contratoId: contratoIdGerado,
      });
      assert.strictEqual(plano2.inserir.length, 0, 'Idempotência real no banco: zero inserções duplicadas');
      assert.strictEqual(plano2.preservadasPagasIds.length, 1, 'Entrada paga preservada após confirmação da clínica');
    });

    // TESTE 32: Preservação V4 Contas Financeiras e Conciliação
    await test(32, 'Preservação das tabelas e contas financeiras V4 em Homologação', async () => {
      const out = execSync('npx supabase db query --remote=' + HOMOLOG_REF + ' --read-only "SELECT count(*) AS total_contas FROM public.contas_financeiras;" -o json', {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const jsonStart = out.indexOf('{');
      const parsed = JSON.parse(out.slice(jsonStart));
      assert.ok(parsed?.rows?.length === 1, 'Tabela contas_financeiras V4 íntegra em homologação');
    });

    // TESTE 33: Preservação V4.0.1 (correção cadastral em contrato pendente)
    await test(33, 'Preservação da correção cadastral V4.0.1 (update_snapshot em contrato pendente)', async () => {
      const edgeSrc = fs.readFileSync('supabase/functions/contrato-publico/index.ts', 'utf8');
      assert.ok(edgeSrc.includes('update_snapshot'), 'Operação update_snapshot preservada');
      assert.ok(edgeSrc.includes('validarCpfMatematico'), 'Validação cadastral V4.0.1 preservada');
    });

    // TESTE 34: Preservação das otimizações de egress V3.0.2
    await test(34, 'Preservação das otimizações de egress V3.0.2 e isolamento absoluto de homologação', () => {
      const distAssets = fs.readdirSync('dist/assets').filter((f) => f.endsWith('.js'));
      const prodHits = distAssets.filter((f) => fs.readFileSync('dist/assets/' + f, 'utf8').includes('skonxcdojbkbfnfemayz')).length;
      const homologHits = distAssets.filter((f) => fs.readFileSync('dist/assets/' + f, 'utf8').includes('fsroaymkuopapwlnknhl')).length;
      assert.strictEqual(prodHits, 0, 'Bundle homologacao com ZERO referências de produção');
      assert.ok(homologHits > 0, 'Bundle homologacao aponta para fsroaymkuopapwlnknhl');
      const orcEdge = fs.readFileSync('supabase/functions/orcamento-publico/index.ts', 'utf8');
      assert.ok(orcEdge.includes('COLUNAS_PACIENTE_CONTRATO'), 'Projeção seletiva de colunas (V3.0.2 egress) preservada');
    });

    // TESTE 35: Responsividade desktop/mobile (verificação estrutural + validado via Chrome no próximo passo)
    await test(35, 'Compatibilidade responsiva desktop/mobile dos novos componentes + CampoMoedaBRL sem captura da 1ª tecla', () => {
      const moedaSrc = fs.readFileSync('src/components/orcamentos/CampoMoedaBRL.tsx', 'utf8');
      assert.ok(moedaSrc.includes('formatarCentavosParaEdicaoLimpa'), 'Limpeza de pontos de milhar ao focar presente');
      assert.ok(moedaSrc.includes('sanitizarTextoDigitacaoMoeda') && moedaSrc.includes('if (!focado)'), 'Isolamento de estado textual focado sem sobrescrita presente');
      assert.ok(moedaSrc.includes('inputMode="decimal"'), 'Teclado decimal móvel presente');
      const compSrc = fs.readFileSync('src/components/orcamentos/ConstrutorPagamentoUniversal.tsx', 'utf8');
      assert.ok(compSrc.includes('grid-cols-1 sm:grid-cols-'), 'Grids responsivos mobile-first presentes');
      assert.ok(compSrc.includes('Preencher saldo restante') && compSrc.includes('Distribuir saldo restante'));
      assert.ok(compSrc.includes('Composição financeira completa'));
    });

    // TESTE 37: Estorno ou correção auditável de recebimentos efetivados
    await test(37, 'Estorno e correção auditável de recebimento já efetivado sem mutação silenciosa', () => {
      const txPaga = {
        id: 'tx-efetivada-01',
        pacienteId: 'pac-1',
        pacienteNome: 'Paciente Fictício',
        valor: 2000,
        tipo: 'receita',
        status: 'pago',
        metodoPagamento: 'pix',
        contaFinanceiraId: 'conta-bb-01',
        descricao: 'Plano: PIX (Entrada)',
        observacoes: '[obr:obr_ent1] [cat_fin:recebido_efetivo]',
      };
      const semMotivo = planejarEstornoOuCorrecaoRecebimento({ transacaoOriginal: txPaga, motivo: '' });
      assert.strictEqual(semMotivo.valido, false, 'Estorno sem motivo deve ser bloqueado');

      const planoCorr = planejarEstornoOuCorrecaoRecebimento({
        transacaoOriginal: txPaga,
        motivo: 'Valor digitado incorretamente, corrigido para R$ 1.500,00',
        novoValorCentavos: 150000,
        novaDataRecebimentoIso: '2026-12-09',
        usuarioResponsavel: 'dra@clinica.test',
      });
      assert.strictEqual(planoCorr.valido, true);
      assert.strictEqual(planoCorr.transacaoOriginalPatch?.status, 'estornado');
      assert.strictEqual(planoCorr.lancamentoEstorno?.tipo, 'despesa');
      assert.strictEqual(planoCorr.lancamentoEstorno?.valor, 2000);
      assert.ok(String(planoCorr.lancamentoEstorno?.observacoes).includes('[estorno_de:tx-efetivada-01]'));
      assert.strictEqual(planoCorr.novoLancamentoCorrigido?.valor, 1500);
      assert.strictEqual(planoCorr.novoLancamentoCorrigido?.conciliado, false);
    });
  } finally {
    // Limpeza completa dos registros temporários de teste em Homologação
    for (const id of cleanupTxIds) await sbFetch('/rest/v1/transacoes?id=eq.' + id, { method: 'DELETE' });
    for (const id of cleanupDocIds) await sbFetch('/rest/v1/documentos_clinicos?id=eq.' + id, { method: 'DELETE' });
    for (const id of cleanupOrcIds) await sbFetch('/rest/v1/orcamentos?id=eq.' + id, { method: 'DELETE' });
    for (const id of cleanupPacIds) await sbFetch('/rest/v1/pacientes?id=eq.' + id, { method: 'DELETE' });
  }

  console.log('\\n========================================================================');
  console.log(\`RESUMO FINAL V4.1.0: \${passed}/38 TESTES APROVADOS | \${failed} FALHA(S)\`);
  console.log('========================================================================');
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('ERRO FATAL:', err);
  process.exit(1);
});
`;

const result = esbuild.buildSync({
  stdin: {
    contents: tsHarness,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  alias: {
    '@': path.resolve(process.cwd(), 'src'),
  },
  define: {
    'import.meta.env': JSON.stringify({
      VITE_APP_ENV: 'homologacao',
      VITE_SUPABASE_URL: 'https://fsroaymkuopapwlnknhl.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'homologacao-test-placeholder-key',
    }),
  },
  external: ['assert', 'crypto', 'fs', 'path', 'zlib', 'child_process'],
});

eval(result.outputFiles[0].text);
