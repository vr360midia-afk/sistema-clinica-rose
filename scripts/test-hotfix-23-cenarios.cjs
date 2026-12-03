const esbuild = require('esbuild');
const path = require('path');

console.log('======================================================================');
console.log('BATERIA OBRIGATÓRIA DE 23 CENÁRIOS — HOTFIX ORÇAMENTOS/CONTRATOS/FIN');
console.log('Ambiente: Isolado (Motor + PGlite PostgreSQL + Homologação Segura)');
console.log('======================================================================\n');

const testCode = `
import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import {
  centavosParaReais,
  distribuirParcelasCentavos,
  resumirDistribuicaoParcelas,
  criarFormaPagamento,
  recalcularPropostaComercial,
  aplicarModeloRapido,
  validarPropostaComercial,
  validarItensOrcamento,
  gerarResumoFinanceiroContratual,
  gerarTextoWhatsAppProposta,
  calcularSimulacaoFinanceiraInterna,
  sanitizarPropostaParaPublico,
  sanitizarNegociacaoParaPublico,
  serializarNegociacaoV3,
  extrairNegociacaoV3Direta,
  aprovarPropostaNaNegociacao,
  gerarObrigacoesFinanceirasDaProposta,
  converterCondicaoLegadaParaPropostaV3,
  validarDataIso,
  somarDiasCorridosIso,
  somarFrequenciaIso,
  obterLabelSituacao,
} from './src/utils/composicaoFinanceira';
import {
  parseCondicoesPagamento,
  gerarTextoWhatsAppCondicoes,
} from './src/utils/orcamentoCondicoes';
import {
  mapearDadosContrato,
  gerarHtmlContrato,
  validarCronogramaFinanceiroContrato,
  validarIntegridadeOrcamentoContrato,
  obterCardsResumoPagamento,
} from './src/utils/contratoEngine';
import { construirHtmlOrcamento } from './src/utils/orcamentoPdf';
import {
  planejarSincronizacaoFinanceiraIdempotente,
  calcularPosicaoFinanceiraDetalhada,
  transacaoGeraInadimplenciaPaciente,
} from './src/utils/sincronizacaoFinanceira';
import { calcularResumoFinanceiroMes } from './src/utils/financeiroCalculos';
import { extrairTodasParcelasOrcamento } from './src/utils/orcamentoParcelasPrevisao';

function criarPropostaComercial(params: {
  id?: string;
  titulo?: string;
  valorBaseCentavos: number;
  descontoCentavos?: number;
  acrescimoCentavos?: number;
  formas: any[];
  padrao?: boolean;
  recomendada?: boolean;
}) {
  const desconto = params.descontoCentavos || 0;
  const acrescimo = params.acrescimoCentavos || 0;
  const valorFinal = Math.max(0, params.valorBaseCentavos - desconto + acrescimo);
  return recalcularPropostaComercial({
    id: params.id || 'prop_' + Math.random().toString(36).slice(2, 8),
    titulo: params.titulo || 'Proposta Teste',
    valorBaseCentavos: params.valorBaseCentavos,
    valorBase: centavosParaReais(params.valorBaseCentavos),
    descontoCentavos: desconto,
    desconto: centavosParaReais(desconto),
    acrescimoCentavos: acrescimo,
    acrescimo: centavosParaReais(acrescimo),
    valorFinalCentavos: valorFinal,
    valorFinal: centavosParaReais(valorFinal),
    formas: params.formas,
    padrao: Boolean(params.padrao),
    recomendada: Boolean(params.recomendada),
    aprovada: false,
    eventos: [],
  });
}

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

async function runScenario(id: number, nome: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(\`[PASSOU] Cenário \${String(id).padStart(2, '0')}: \${nome}\`);
  } catch (err: any) {
    failed++;
    console.error(\`[FALHOU] Cenário \${String(id).padStart(2, '0')}: \${nome}\`);
    console.error(\`         Motivo: \${err?.message || err}\`);
  }
}

const pacienteFicticio = {
  id: 'pac-ficticio-homolog-01',
  nome: 'Helena Duarte Teste Homologacao',
  cpf: '111.222.333-44',
  telefone: '(82) 99999-0000',
  email: 'helena.teste@homolog.local',
  endereco: 'Maceió - AL',
};

const cfgContratoFicticio = {
  chavePix: '69.890.045/0001-85',
  tipoChavePix: 'cnpj',
  favorecidoPix: 'Duracenski Odontologia',
  cidadeForoContrato: 'Maceió',
};

const itensBase5000 = [
  { id: 'it-1', nome: 'Lentes em Resina Superiores', quantidade: 1, valor: 4000, valorUnitario: 4000, valorTotal: 4000 },
  { id: 'it-2', nome: 'Clareamento Dental', quantidade: 1, valor: 1000, valorUnitario: 1000, valorTotal: 1000 },
];

async function main() {
  // CENÁRIO 1: R$ 5.000,00 — R$ 4.000,00 cartão 10x + R$ 1.000,00 PIX em 20/02/2027
  await runScenario(1, 'R$ 5.000,00: R$ 4.000,00 cartão 10x + R$ 1.000,00 PIX em 20/02/2027', () => {
    const fCartao = criarFormaPagamento({
      id: 'fp_c1',
      meio: 'cartao_credito',
      valorCentavos: 400000,
      quantidadeParcelas: 10,
      situacao: 'autorizado',
      transacaoConfirmada: true,
      nsu: 'NSU-998877',
      _interno: { operadoraId: 'infinitepay', operadoraNome: 'InfinitePay', taxaEstimadaPercentual: 13.6 },
    });
    const fPix = criarFormaPagamento({
      id: 'fp_p1',
      meio: 'pix',
      valorCentavos: 100000,
      dataPrevista: '2027-02-20',
      situacao: 'a_vencer',
    });
    const proposta = criarPropostaComercial({
      id: 'prop_1',
      titulo: 'Cartão 10x + PIX futuro',
      valorBaseCentavos: 500000,
      formas: [fCartao, fPix],
      padrao: true,
    });
    const val = validarPropostaComercial(proposta);
    assert(val.valido, 'Proposta deveria ser válida: ' + val.erros.join('; '));

    const resumo = gerarResumoFinanceiroContratual(proposta);
    assert(resumo.totalContratadoCentavos === 500000, 'Total contratado deve ser R$ 5.000,00');
    assert(resumo.valorAutorizadoCartaoCentavos === 400000, 'Valor autorizado no cartão deve ser R$ 4.000,00');
    assert(resumo.saldoDiretoClinicaCentavos === 100000, 'Saldo a pagar diretamente à clínica deve ser R$ 1.000,00');
    assert(resumo.cronograma.length === 2, 'Cronograma deve ter 2 blocos (1 cartão agrupado + 1 PIX)');
    assert(resumo.cronograma[0].agrupado === true && resumo.cronograma[0].valorCentavos === 400000, 'Cartão deve vir agrupado em 1 bloco');
    assert(resumo.cronograma[0].permiteQrCodePix === false, 'Cartão não pode gerar QR Code PIX');
    assert(resumo.cronograma[1].vencimento === '20/02/2027' && resumo.cronograma[1].valorCentavos === 100000, 'PIX deve vencer em 20/02/2027');
    assert(resumo.cronograma[1].permiteQrCodePix === true, 'PIX a vencer deve permitir QR Code');

    const orc = {
      id: 'orc-c1',
      titulo: 'Reabilitação Estética',
      itens: itensBase5000,
      subtotal: 5000,
      desconto: 0,
      total: 5000,
      status: 'aprovado',
      formasPagamento: serializarNegociacaoV3({
        schemaVersion: 3,
        modoProcedimentos: 'cumulativo',
        valorProcedimentosCentavos: 500000,
        propostaPadraoId: proposta.id,
        propostaAprovadaId: proposta.id,
        propostas: [{ ...proposta, aprovada: true }],
        historicoPropostas: [],
      }),
    };
    const snap = mapearDadosContrato({ patient: pacienteFicticio, orcamento: orc, configuracoesContrato: cfgContratoFicticio });
    const cards = obterCardsResumoPagamento(snap);
    const cardsCartao = cards.filter((c) => /4\\.000,00/.test(c.valorFormatado));
    assert(cardsCartao.length === 1, 'Cartão de R$ 4.000,00 deve aparecer APENAS 1 vez nos cards (encontrado: ' + cardsCartao.length + ')');
    const html = gerarHtmlContrato(snap);
    assert(!/Forma 1|Forma 2|PIX Final|Parcelamento Restante|Entrada líquida no caixa/i.test(html), 'HTML do contrato não pode conter nomenclaturas genéricas banidas');
    assert(html.includes('20/02/2027'), 'HTML deve conter vencimento 20/02/2027');
    assert(validarCronogramaFinanceiroContrato(snap).valido, 'Cronograma do contrato deve ser válido');
    assert(validarIntegridadeOrcamentoContrato(orc, snap).valido, 'Integridade orçamento-contrato deve ser válida');

    // Sem confirmação de transação, cartão NÃO pode ficar 'autorizado'
    const fCartaoSemConf = criarFormaPagamento({
      meio: 'cartao_credito',
      valorCentavos: 400000,
      quantidadeParcelas: 10,
      situacao: 'autorizado',
      transacaoConfirmada: false,
    });
    assert(fCartaoSemConf.situacao === 'aguardando_transacao', 'Cartão sem confirmação não pode virar Autorizado');
  });

  // CENÁRIO 2: R$ 7.499,96 em 10x (6x R$ 750,00 + 4x R$ 749,99)
  await runScenario(2, 'R$ 7.499,96 em 10x — distribuição exata sem perda de centavos', () => {
    const dist = distribuirParcelasCentavos(749996, 10);
    assert(dist.length === 10, 'Deve gerar 10 parcelas');
    const soma = dist.reduce((a, b) => a + b, 0);
    assert(soma === 749996, 'Soma das parcelas deve ser exatamente 749996 centavos, deu ' + soma);
    const qtd75000 = dist.filter((v) => v === 75000).length;
    const qtd74999 = dist.filter((v) => v === 74999).length;
    assert(qtd75000 === 6 && qtd74999 === 4, \`Esperado 6x 75000 + 4x 74999, deu \${qtd75000}x 75000 + \${qtd74999}x 74999\`);
    const texto = resumirDistribuicaoParcelas(dist);
    assert(texto.includes('6x') && texto.includes('750,00') && texto.includes('4x') && texto.includes('749,99'), 'Resumo deve detalhar 6x R$ 750,00 + 4x R$ 749,99: ' + texto);
  });

  // CENÁRIO 3: Cartão em 24x
  await runScenario(3, 'Cartão de crédito em 24x (e bloqueio de 25x)', () => {
    const f24 = criarFormaPagamento({
      meio: 'cartao_credito',
      valorCentavos: 749996,
      quantidadeParcelas: 24,
      situacao: 'aguardando_transacao',
    });
    assert(f24.quantidadeParcelas === 24, 'Deve aceitar 24 parcelas');
    assert(f24.parcelas.length === 24, 'Deve gerar 24 parcelas internas');
    const soma = f24.parcelas.reduce((a, p) => a + p.valorCentavos, 0);
    assert(soma === 749996, 'Soma das 24 parcelas deve ser exata: ' + soma);

    const f25Invalid = { ...f24, quantidadeParcelas: 25 };
    const propInvalid = criarPropostaComercial({ valorBaseCentavos: 749996, formas: [f25Invalid] });
    propInvalid.formas[0].quantidadeParcelas = 25;
    const val = validarPropostaComercial(propInvalid);
    assert(!val.valido, 'Cartão em 25x deve ser rejeitado pela validação');
  });

  // CENÁRIO 4: PIX à vista com desconto
  await runScenario(4, 'PIX à vista com desconto', () => {
    const prop = aplicarModeloRapido('pix_a_vista', 400000, { descontoPercentualAVista: 10 });
    assert(prop.valorBaseCentavos === 400000 && prop.descontoCentavos === 40000 && prop.valorFinalCentavos === 360000, 'Valor final deve ser R$ 3.600,00');
    assert(validarPropostaComercial(prop).valido, 'Proposta PIX à vista deve ser válida');
    const resumo = gerarResumoFinanceiroContratual(prop);
    assert(resumo.totalContratadoCentavos === 360000 && resumo.saldoDiretoClinicaCentavos === 360000, 'Saldo direto clínica deve ser R$ 3.600,00');
    assert(resumo.cronograma.length === 1 && resumo.cronograma[0].permiteQrCodePix === true, 'Deve gerar 1 linha PIX com QR Code');
  });

  // CENÁRIO 5: PIX parcelado com vencimentos mensais
  await runScenario(5, 'PIX parcelado com vencimentos mensais', () => {
    const fPixParc = criarFormaPagamento({
      meio: 'pix_parcelado',
      valorCentavos: 300000,
      quantidadeParcelas: 3,
      dataPrevista: '2027-01-15',
      frequencia: 'mensal',
      prazoTipo: 'mensal',
    });
    const prop = criarPropostaComercial({ valorBaseCentavos: 300000, formas: [fPixParc] });
    const resumo = gerarResumoFinanceiroContratual(prop);
    assert(resumo.cronograma.length === 3, 'PIX parcelado 3x deve gerar 3 linhas individuais');
    assert(resumo.cronograma[0].vencimento === '15/01/2027', '1ª parcela em 15/01/2027');
    assert(resumo.cronograma[1].vencimento === '15/02/2027', '2ª parcela em 15/02/2027');
    assert(resumo.cronograma[2].vencimento === '15/03/2027', '3ª parcela em 15/03/2027');
    assert(resumo.cronograma.every((l) => l.permiteQrCodePix), 'Todas parcelas PIX pendentes devem permitir QR Code individual');
  });

  // CENÁRIO 6: Boleto parcelado
  await runScenario(6, 'Boleto parcelado com cronograma individual e sem QR PIX', () => {
    const fBoleto = criarFormaPagamento({
      meio: 'boleto_parcelado',
      valorCentavos: 240000,
      quantidadeParcelas: 4,
      dataPrevista: '2027-03-10',
      frequencia: 'mensal',
      prazoTipo: 'mensal',
    });
    const prop = criarPropostaComercial({ valorBaseCentavos: 240000, formas: [fBoleto] });
    const resumo = gerarResumoFinanceiroContratual(prop);
    assert(resumo.cronograma.length === 4, 'Boleto 4x deve gerar 4 linhas individuais');
    assert(resumo.cronograma.every((l) => l.permiteQrCodePix === false), 'Boleto não deve gerar QR Code PIX');
    assert(resumo.cronograma.reduce((a, l) => a + l.valorCentavos, 0) === 240000, 'Soma dos boletos deve ser R$ 2.400,00');
  });

  // CENÁRIO 7: PIX + Cartão + Boleto (3 meios + repetição de meio)
  await runScenario(7, 'Combinação de 3+ meios (PIX + 2 Cartões + Boleto)', () => {
    const formas = [
      criarFormaPagamento({ meio: 'pix', finalidade: 'sinal', valorCentavos: 100000, dataPrevista: '2027-01-10' }),
      criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 200000, quantidadeParcelas: 4 }),
      criarFormaPagamento({ meio: 'cartao_credito', valorCentavos: 150000, quantidadeParcelas: 6 }),
      criarFormaPagamento({ meio: 'boleto_parcelado', finalidade: 'saldo', valorCentavos: 150000, quantidadeParcelas: 3, dataPrevista: '2027-02-10', frequencia: 'mensal' }),
    ];
    const prop = criarPropostaComercial({ valorBaseCentavos: 600000, formas });
    assert(validarPropostaComercial(prop).valido, 'Proposta com 4 meios (incluindo 2 cartões) deve ser válida');
    const resumo = gerarResumoFinanceiroContratual(prop);
    assert(resumo.cronograma.length === 6, 'Cronograma deve ter 6 linhas, deu ' + resumo.cronograma.length);
    assert(resumo.totalContratadoCentavos === 600000, 'Total contratado deve ser R$ 6.000,00');
  });

  // CENÁRIO 8: Parceria + PIX (Parceria NÃO é recebimento de dinheiro)
  await runScenario(8, 'Parceria + PIX (Parceria não entra como caixa nem inadimplência)', () => {
    const fParceria = criarFormaPagamento({
      meio: 'parceria',
      valorCentavos: 200000,
      parceiroIdentificacao: 'Influencer Local Teste',
      descricaoAcordo: 'Divulgação em 4 reels e stories',
      prazoCumprimento: '2027-03-30',
      situacao: 'cumprido',
    });
    const fPix = criarFormaPagamento({
      meio: 'pix',
      finalidade: 'complemento',
      valorCentavos: 100000,
      dataPrevista: '2027-01-20',
      situacao: 'a_vencer',
    });
    const prop = criarPropostaComercial({ valorBaseCentavos: 300000, formas: [fParceria, fPix] });
    assert(validarPropostaComercial(prop).valido, 'Proposta Parceria + PIX deve ser válida');

    const resumo = gerarResumoFinanceiroContratual(prop);
    assert(resumo.valorParceriaCentavos === 200000, 'Valor compensado parceria = R$ 2.000,00');
    assert(resumo.saldoDiretoClinicaCentavos === 100000, 'Saldo direto à clínica = R$ 1.000,00');

    const sim = calcularSimulacaoFinanceiraInterna(prop);
    assert(sim.valorCompensacaoParceriaCentavos === 200000, 'Simulação separa parceria');
    assert(sim.valoresPrevistosOutrosMeiosCentavos === 100000, 'Demais meios financeiros = apenas R$ 1.000,00 (sem parceria!)');
    assert(sim.valoresEfetivamenteRecebidosCentavos === 0, 'Parceria cumprida NÃO conta como efetivamente recebido em dinheiro!');

    const orcPar = { id: 'orc-parceria', pacienteId: pacienteFicticio.id, pacienteNome: pacienteFicticio.nome, titulo: 'Plano Parceria', status: 'aprovado', total: 3000 };
    const plano = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: orcPar,
      propostaAprovada: prop,
      transacoesExistentes: [],
    });
    const txs = plano.inserir.map((i) => i.payloadTransacao);
    const pos = calcularPosicaoFinanceiraDetalhada({ orcamentos: [orcPar], transacoes: txs as any[] });
    assert(pos.efetivamenteRecebido === 0, 'Financeiro: efetivamenteRecebido deve ser 0');
    assert(pos.compensacoesParceria === 2000, 'Financeiro: compensacoesParceria deve ser R$ 2.000,00, deu ' + pos.compensacoesParceria);
    assert(pos.aReceberDiretoPaciente === 1000, 'Financeiro: aReceberDiretoPaciente deve ser R$ 1.000,00');

    const resFin = calcularResumoFinanceiroMes({
      transacoes: [{ id: 't-p', tipo: 'receita', valor: 2000, status: 'pago', metodoPagamento: 'parceria', data: '2027-01-10', categoria: 'parceria' }],
      orcamentos: [],
      selectedMonth: '2027-01',
    });
    assert(resFin.receitaCaixa === 0, 'calcularResumoFinanceiroMes não pode contar parceria como receitaCaixa');
  });

  // CENÁRIO 9: Financiamento Capim + entrada em dinheiro
  await runScenario(9, 'Financiamento Capim + entrada em dinheiro', () => {
    const fDin = criarFormaPagamento({
      meio: 'dinheiro',
      finalidade: 'entrada',
      valorCentavos: 50000,
      dataPrevista: '2027-01-10',
      situacao: 'a_vencer',
    });
    const fCapim = criarFormaPagamento({
      meio: 'financiamento_capim',
      valorCentavos: 450000,
      quantidadeParcelas: 18,
      condicoesContratadasCapim: '18x pela financeira Capim',
      situacao: 'aprovado',
      previsaoRepasseCapim: '2027-01-25',
    });
    const prop = criarPropostaComercial({ valorBaseCentavos: 500000, formas: [fDin, fCapim] });
    assert(validarPropostaComercial(prop).valido, 'Proposta Capim + Dinheiro deve ser válida');

    const resumo = gerarResumoFinanceiroContratual(prop);
    assert(resumo.valorFinanciamentoExternoCentavos === 450000, 'Financiado externo = R$ 4.500,00');
    assert(resumo.saldoDiretoClinicaCentavos === 50000, 'Saldo direto à clínica = R$ 500,00');

    const sim = calcularSimulacaoFinanceiraInterna(prop);
    assert(sim.valoresEfetivamenteRecebidosCentavos === 0, 'Capim aprovado NÃO conta como repasse recebido!');
  });

  // CENÁRIO 10: Pagamento integral em dinheiro
  await runScenario(10, 'Pagamento integral em dinheiro (sem auto-quitação e sem QR PIX)', () => {
    const fDin = criarFormaPagamento({
      meio: 'dinheiro',
      valorCentavos: 180000,
      dataPrevista: '2027-01-15',
    });
    assert(fDin.situacao === 'a_vencer', 'Situação padrão de dinheiro deve ser a_vencer (nunca recebido automático)');
    const prop = criarPropostaComercial({ valorBaseCentavos: 180000, formas: [fDin] });
    const resumo = gerarResumoFinanceiroContratual(prop);
    assert(resumo.cronograma.length === 1 && resumo.cronograma[0].permiteQrCodePix === false, 'Dinheiro não pode gerar QR Code PIX');
    assert(resumo.cronograma[0].situacao === 'a_vencer', 'Não deve marcar pago automaticamente');
  });

  // CENÁRIO 11: Proposta com 3 opções comerciais e aprovação de apenas uma
  await runScenario(11, 'Múltiplas propostas (3 opções) — aprova apenas 1 e preserva histórico', () => {
    const p1 = { ...aplicarModeloRapido('pix_a_vista', 500000, { descontoPercentualAVista: 10 }), padrao: true };
    const p2 = { ...aplicarModeloRapido('cartao_parcelado', 500000), recomendada: true };
    const p3 = aplicarModeloRapido('pix_mais_cartao', 500000);

    const negInicial = {
      schemaVersion: 3 as const,
      modoProcedimentos: 'cumulativo' as const,
      valorProcedimentosCentavos: 500000,
      propostaPadraoId: p1.id,
      propostaAprovadaId: null,
      propostas: [p1, p2, p3],
      historicoPropostas: [],
    };
    assert(negInicial.propostaPadraoId === p1.id && negInicial.propostaAprovadaId === null, 'Diferencia proposta padrão de proposta aprovada');

    const { negociacaoAtualizada, propostaAprovada } = aprovarPropostaNaNegociacao(negInicial, p2.id);
    assert(negociacaoAtualizada.propostaAprovadaId === p2.id && propostaAprovada.id === p2.id, 'Proposta aprovada deve ser p2');
    assert(negociacaoAtualizada.propostas.length === 1 && negociacaoAtualizada.propostas[0].id === p2.id && negociacaoAtualizada.propostas[0].aprovada === true, 'Somente a aprovada fica ativa');
    assert(negociacaoAtualizada.historicoPropostas.length === 2, 'As 2 não aprovadas permanecem no histórico');
    const obrigacoes = gerarObrigacoesFinanceirasDaProposta(propostaAprovada, 'orc-3opts');
    assert(obrigacoes.reduce((a, o) => a + o.valorCentavos, 0) === 500000, 'Obrigações originadas exclusivamente da p2');
  });

  // CENÁRIO 12: Entrada parcialmente recebida
  await runScenario(12, 'Entrada parcialmente recebida (recebido_parcialmente)', () => {
    const fPixParcial = criarFormaPagamento({
      meio: 'pix',
      finalidade: 'entrada',
      valorCentavos: 200000,
      valorRecebidoCentavos: 80000,
      dataPrevista: '2027-01-15',
      situacao: 'recebido_parcialmente',
    });
    const fSaldo = criarFormaPagamento({
      meio: 'pix',
      finalidade: 'saldo',
      valorCentavos: 300000,
      dataPrevista: '2027-02-15',
      situacao: 'a_vencer',
    });
    const prop = criarPropostaComercial({ valorBaseCentavos: 500000, formas: [fPixParcial, fSaldo] });
    assert(validarPropostaComercial(prop).valido, 'Proposta com entrada parcial deve ser válida');
    const resumo = gerarResumoFinanceiroContratual(prop);
    assert(resumo.valorRecebidoEfetivoCentavos === 80000, 'Efetivamente recebido deve ser R$ 800,00');
    assert(resumo.saldoDiretoClinicaCentavos === 420000, 'Saldo restante direto à clínica deve ser R$ 4.200,00 (1200 + 3000), deu ' + resumo.saldoDiretoClinicaCentavos);
    assert(obterLabelSituacao('recebido_parcialmente') === 'Recebido parcialmente', 'Label correto');
  });

  // CENÁRIO 13: Cartão autorizado, mas ainda não liquidado
  await runScenario(13, 'Cartão autorizado não liquidado (sem inadimplência paciente, sem caixa)', () => {
    const fCartao = criarFormaPagamento({
      meio: 'cartao_credito',
      valorCentavos: 400000,
      quantidadeParcelas: 10,
      situacao: 'autorizado',
      transacaoConfirmada: true,
      dataPrevista: '2025-01-10',
      _interno: { operadoraId: 'infinitepay', operadoraNome: 'InfinitePay', taxaEstimadaPercentual: 10 },
    });
    const prop = criarPropostaComercial({ valorBaseCentavos: 400000, formas: [fCartao] });
    const orcCart = { id: 'orc-cartao-aut', pacienteId: pacienteFicticio.id, pacienteNome: pacienteFicticio.nome, titulo: 'Plano Cartão', status: 'aprovado', total: 4000 };
    const plano = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: orcCart,
      propostaAprovada: prop,
      transacoesExistentes: [],
    });
    assert(plano.inserir.length === 1, 'Deve criar 1 obrigação de cartão');
    const tx = plano.inserir[0].payloadTransacao;
    assert(tx.status === 'autorizado', 'Status deve ser autorizado (NÃO pago!), deu ' + tx.status);
    assert(transacaoGeraInadimplenciaPaciente(tx as any) === false, 'Cartão autorizado NUNCA gera inadimplência contra o paciente');

    const pos = calcularPosicaoFinanceiraDetalhada({ orcamentos: [orcCart], transacoes: [tx as any] });
    assert(pos.cartaoAutorizado === 4000, 'cartaoAutorizado = R$ 4.000,00, deu ' + pos.cartaoAutorizado);
    assert(pos.aReceberOperadoras === 3600, 'aReceberOperadoras líquido = R$ 3.600,00, deu ' + pos.aReceberOperadoras);
    assert(pos.efetivamenteRecebido === 0, 'efetivamenteRecebido = R$ 0,00 (ainda não liquidado)');
    assert(pos.inadimplenciaPaciente === 0, 'inadimplenciaPaciente = R$ 0,00');
  });

  // CENÁRIO 14: Financiamento Capim aprovado, mas ainda sem repasse
  await runScenario(14, 'Financiamento Capim aprovado sem repasse (a receber financeira, caixa R$ 0)', () => {
    const fCapim = criarFormaPagamento({
      meio: 'financiamento_capim',
      valorCentavos: 600000,
      quantidadeParcelas: 24,
      situacao: 'aprovado',
      previsaoRepasseCapim: '2025-02-01',
    });
    const prop = criarPropostaComercial({ valorBaseCentavos: 600000, formas: [fCapim] });
    const orcCap = { id: 'orc-capim-aprov', pacienteId: pacienteFicticio.id, pacienteNome: pacienteFicticio.nome, titulo: 'Plano Capim', status: 'aprovado', total: 6000 };
    const plano = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: orcCap,
      propostaAprovada: prop,
      transacoesExistentes: [],
    });
    assert(plano.inserir.length === 1, 'Deve criar 1 obrigação de financiamento Capim');
    const tx = plano.inserir[0].payloadTransacao;
    assert(transacaoGeraInadimplenciaPaciente(tx as any) === false, 'Capim aprovado não gera inadimplência contra o paciente');
    const pos = calcularPosicaoFinanceiraDetalhada({ orcamentos: [orcCap], transacoes: [tx as any] });
    assert(pos.aReceberFinanceiras === 6000, 'aReceberFinanceiras = R$ 6.000,00, deu ' + pos.aReceberFinanceiras);
    assert(pos.efetivamenteRecebido === 0, 'efetivamenteRecebido = R$ 0,00');
    assert(pos.inadimplenciaPaciente === 0, 'inadimplenciaPaciente = R$ 0,00');
  });

  // CENÁRIO 15: Retificação de contrato sem duplicar recebimentos existentes
  await runScenario(15, 'Retificação de contrato preserva recebimentos já pagos e despesas', () => {
    const fEntrada = criarFormaPagamento({ id: 'fp_ent', meio: 'pix', finalidade: 'entrada', valorCentavos: 100000, dataPrevista: '2027-01-10', situacao: 'recebido' });
    const fSaldoV1 = criarFormaPagamento({ id: 'fp_sal', meio: 'pix', finalidade: 'saldo', valorCentavos: 400000, dataPrevista: '2027-02-10', situacao: 'a_vencer' });
    const propV1 = criarPropostaComercial({ valorBaseCentavos: 500000, formas: [fEntrada, fSaldoV1] });
    const orcRet = { id: 'orc-retif', pacienteId: pacienteFicticio.id, pacienteNome: pacienteFicticio.nome, titulo: 'Tratamento Retificado', status: 'aprovado', total: 5000 };
    const plano1 = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: orcRet,
      propostaAprovada: propV1,
      transacoesExistentes: [],
    });

    const existentesNoBanco = [
      { ...plano1.inserir[0].payloadTransacao, id: 'tx-ent-paga', status: 'pago' },
      { ...plano1.inserir[1].payloadTransacao, id: 'tx-sal-pend', status: 'pendente' },
      { id: 'tx-despesa-lab', tipo: 'despesa', orcamentoId: 'orc-retif', valor: 450, status: 'pendente', descricao: 'Prótese Laboratório' },
    ];

    const fSaldoV2 = criarFormaPagamento({ id: 'fp_bol', meio: 'boleto_parcelado', finalidade: 'saldo', valorCentavos: 400000, quantidadeParcelas: 2, dataPrevista: '2027-02-10', frequencia: 'mensal' });
    const propV2 = criarPropostaComercial({ valorBaseCentavos: 500000, formas: [fEntrada, fSaldoV2] });

    const plano2 = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: orcRet,
      propostaAprovada: propV2,
      transacoesExistentes: existentesNoBanco as any[],
    });

    assert(!plano2.removerIds.includes('tx-ent-paga'), 'NUNCA remover recebimento já pago!');
    assert(!plano2.removerIds.includes('tx-despesa-lab'), 'NUNCA remover despesas vinculadas!');
    assert(plano2.removerIds.includes('tx-sal-pend'), 'Deve remover apenas obrigação pendente substituída');
    assert(plano2.inserir.length === 2, 'Deve criar apenas os 2 novos boletos (sem duplicar a entrada paga!), deu ' + plano2.inserir.length);
    assert(plano2.preservadasPagasIds.includes('tx-ent-paga'), 'Deve registrar tx-ent-paga como recebimento preservado');
  });

  // CENÁRIO 16: Preservação de contrato antigo assinado
  await runScenario(16, 'Preservação de contrato antigo assinado (imutabilidade + proteção PDF)', () => {
    const pdfOficialSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/contratoPdfOficial.ts'), 'utf8');
    const ocorrencias = (pdfOficialSrc.match(/!isJaAssinado\\s*&&/g) || []).length;
    assert(ocorrencias >= 3, 'Todas as 3 ramificações de download em contratoPdfOficial.ts devem bloquear regeneração via !isJaAssinado (encontrado: ' + ocorrencias + ')');

    const migrationImut = fs
      .readFileSync(path.resolve(process.cwd(), 'supabase/migrations/20261203_reestruturacao_orcamentos_pagamentos_v3.sql'), 'utf8')
      .replace(/--[^\\n]*/g, '');
    assert(!/DROP\\s+TABLE|DROP\\s+COLUMN|DELETE\\s+FROM|TRUNCATE/i.test(migrationImut), 'Migration SQL não pode conter comandos destrutivos');
  });

  // CENÁRIO 17: Reabertura de orçamento legado (v1 texto & v2 JSON)
  await runScenario(17, 'Reabertura de orçamento legado (v1 texto livre e v2 JSON)', () => {
    const v1Texto = 'Entrada de R$ 1.500,00 via PIX + Saldo de R$ 3.500,00 em 5x de R$ 700,00 no Cartão';
    const parsedV1 = parseCondicoesPagamento(v1Texto, 5000);
    assert(parsedV1.length >= 1, 'Deve reabrir texto livre v1');
    const propV1 = converterCondicaoLegadaParaPropostaV3(parsedV1[0], 500000);
    assert(propV1.valorFinalCentavos === 500000, 'Reabertura v1 deve preservar total R$ 5.000,00');

    const v2Json = JSON.stringify({
      versao: 2,
      selecionadaId: 'c1',
      condicoes: [{
        id: 'c1',
        titulo: 'Plano Legado V2',
        tipo: 'entrada_saldo',
        valorTotal: 4500,
        valorEntrada: 1500,
        metodoEntrada: 'pix',
        saldoParcelas: 6,
        saldoMetodo: 'cartao',
        saldoValorParcela: 500,
        selecionada: true,
      }],
    });
    const parsedV2 = parseCondicoesPagamento(v2Json, 4500);
    assert(parsedV2.length === 1 && parsedV2[0].valorTotal === 4500, 'Deve reabrir JSON v2 preservando valorTotal');
    const propV2 = converterCondicaoLegadaParaPropostaV3(parsedV2[0], 450000);
    assert(validarPropostaComercial(propV2).valido, 'Conversão legado v2 -> v3 deve ser 100% válida');
    assert(propV2.formas.length === 2, 'Legado entrada + saldo deve virar 2 formas estruturadas no V3');
  });

  // CENÁRIO 18: Prevenção de lançamentos duplicados (Idempotência + Índice SQL)
  await runScenario(18, 'Prevenção de lançamentos duplicados (idempotência em memória e PostgreSQL)', async () => {
    const prop = aplicarModeloRapido('pix_mais_cartao', 500000);
    const orcIdemp = { id: 'orc-idemp', pacienteId: pacienteFicticio.id, pacienteNome: pacienteFicticio.nome, titulo: 'Plano Idempotente', status: 'aprovado', total: 5000 };
    const run1 = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: orcIdemp,
      propostaAprovada: prop,
      transacoesExistentes: [],
    });
    assert(run1.inserir.length === 2, '1ª execução cria 2 obrigações');
    const simuladasNoBanco = run1.inserir.map((t, i) => ({ ...t.payloadTransacao, id: 'tx-' + i }));

    const run2 = planejarSincronizacaoFinanceiraIdempotente({
      orcamento: orcIdemp,
      propostaAprovada: prop,
      transacoesExistentes: simuladasNoBanco as any[],
    });
    assert(run2.inserir.length === 0, '2ª execução não pode duplicar lançamentos (inserir deve ser 0)');
    assert(run2.removerIds.length === 0, '2ª execução não pode remover obrigações íntegras');

    // Validação real no PostgreSQL (PGlite) do índice único parcial da migration
    const db = new PGlite();
    await db.exec(\`
      CREATE TABLE public.orcamentos (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        identificador text, token_assinatura text, data_expiracao_link timestamptz,
        titulo text, itens jsonb, desconto numeric, total numeric, status text, versao integer,
        validade text, observacoes text, formas_pagamento text, fotos_planejamento jsonb,
        solicitacoes_ajuste jsonb, historico_versoes jsonb, paciente_id uuid, paciente_nome text,
        aprovado_em timestamptz, data_assinatura timestamptz, condicao_escolhida jsonb,
        contrato_id text, contrato_token text, assinatura_paciente jsonb, criado_em timestamptz DEFAULT now()
      );
      CREATE TABLE public.transacoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), orcamento_id uuid, valor numeric);
      CREATE TABLE public.configuracoes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        nome_clinica text, logo_url text, telefone text, whatsapp_numero text,
        email text, dentista_responsavel text, cro text, chave_pix text, favorecido_pix text, banco_pix text
      );
      CREATE TABLE public.pacientes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text, telefone text, email text, cpf text);
      CREATE TABLE public.documentos_clinicos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tipo text, itens jsonb);
    \`);
    const migrationSql = fs.readFileSync(path.resolve(process.cwd(), 'supabase/migrations/20261203_reestruturacao_orcamentos_pagamentos_v3.sql'), 'utf8');
    await db.exec(migrationSql);

    const orcUuid = '11111111-1111-4111-8111-111111111111';
    await db.exec(\`INSERT INTO public.transacoes (orcamento_id, obrigacao_id, valor) VALUES ('\${orcUuid}', 'obr_1', 1000);\`);
    let bloqueouDuplicata = false;
    try {
      await db.exec(\`INSERT INTO public.transacoes (orcamento_id, obrigacao_id, valor) VALUES ('\${orcUuid}', 'obr_1', 1000);\`);
    } catch {
      bloqueouDuplicata = true;
    }
    assert(bloqueouDuplicata, 'Índice único parcial SQL deve bloquear duplicidade de (orcamento_id, obrigacao_id)');

    await db.exec(\`INSERT INTO public.transacoes (orcamento_id, obrigacao_id, valor) VALUES ('\${orcUuid}', NULL, 500);\`);
    await db.exec(\`INSERT INTO public.transacoes (orcamento_id, obrigacao_id, valor) VALUES ('\${orcUuid}', NULL, 500);\`);
    await db.close();
  });

  // CENÁRIO 19: Divergência entre soma dos pagamentos e total negociado + linhas vazias
  await runScenario(19, 'Bloqueio de divergência financeira e linhas de procedimento inválidas', () => {
    const fMenor = criarFormaPagamento({ meio: 'pix', valorCentavos: 300000, dataPrevista: '2027-01-10' });
    const propDiv = criarPropostaComercial({ valorBaseCentavos: 500000, formas: [fMenor] });
    const valDiv = validarPropostaComercial(propDiv);
    assert(!valDiv.valido && valDiv.diferencaCentavos === 200000, 'Proposta com diferença de R$ 2.000,00 deve ser bloqueada');

    const valItens = validarItensOrcamento([
      { nome: '', quantidade: 1, valor: 100 },
      { nome: 'Clareamento', quantidade: 0, valor: 500 },
      { nome: 'Lente', quantidade: 1, valor: -10 },
    ]);
    assert(!valItens.valido && valItens.erros.length >= 3, 'Deve rejeitar linha sem nome, quantidade <= 0 e valor negativo');
  });

  // CENÁRIO 20: Paridade entre orçamento, link público, contrato, PDF, WhatsApp e financeiro
  await runScenario(20, 'Paridade centavo a centavo: Orçamento = Público = Contrato = PDF = WhatsApp = Financeiro', () => {
    const fCartao = criarFormaPagamento({
      id: 'fp_par_c',
      meio: 'cartao_credito',
      valorCentavos: 349996,
      quantidadeParcelas: 10,
      situacao: 'autorizado',
      transacaoConfirmada: true,
    });
    const fPix = criarFormaPagamento({
      id: 'fp_par_p',
      meio: 'pix',
      valorCentavos: 150000,
      dataPrevista: '2027-04-15',
      situacao: 'a_vencer',
    });
    const prop = criarPropostaComercial({ id: 'prop_par', titulo: 'Proposta Oficial', valorBaseCentavos: 499996, formas: [fCartao, fPix], padrao: true });
    const negJson = serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 499996,
      propostaPadraoId: prop.id,
      propostaAprovadaId: prop.id,
      propostas: [{ ...prop, aprovada: true }],
      historicoPropostas: [],
    });

    const orc = {
      id: 'orc-paridade',
      titulo: 'Reabilitação Completa',
      itens: [{ id: 'i1', nome: 'Reabilitação Estética', quantidade: 1, valor: 4999.96, valorUnitario: 4999.96, valorTotal: 4999.96 }],
      subtotal: 4999.96,
      desconto: 0,
      total: 4999.96,
      status: 'aprovado',
      formasPagamento: negJson,
    };

    const condsParsed = parseCondicoesPagamento(negJson, 4999.96);
    assert(Math.abs(condsParsed[0].valorTotal - 4999.96) < 0.001, 'Orçamento parseado = R$ 4.999,96');

    const negPub = sanitizarNegociacaoParaPublico(extrairNegociacaoV3Direta(negJson)!);
    assert(negPub.propostas[0].valorFinalCentavos === 499996, 'Público = R$ 4.999,96');

    const snap = mapearDadosContrato({ patient: pacienteFicticio, orcamento: orc, configuracoesContrato: cfgContratoFicticio });
    const somaContrato = Math.round(snap.financeiro.parcelas.reduce((a, p) => a + p.valor, 0) * 100);
    assert(somaContrato === 499996, 'Soma contrato = 499996 centavos, deu ' + somaContrato);

    const pdfHtml = construirHtmlOrcamento({ ...orc, pacienteNome: pacienteFicticio.nome } as any, { nomeClinica: 'Duracenski Odontologia' } as any);
    assert(pdfHtml.includes('4.999,96') && pdfHtml.includes('3.499,96') && pdfHtml.includes('1.500,00'), 'PDF orçamento deve conter todos os valores exatos');

    const zap = gerarTextoWhatsAppCondicoes(condsParsed, { totalBase: 4999.96 });
    assert(zap.includes('3.499,96') && zap.includes('1.500,00') && zap.includes('15/04/2027'), 'WhatsApp deve conter todos os valores e datas exatas');

    const obrigacoes = gerarObrigacoesFinanceirasDaProposta(prop, orc.id);
    const somaFin = obrigacoes.reduce((a, o) => a + o.valorCentavos, 0);
    assert(somaFin === 499996, 'Financeiro obrigações = 499996 centavos');
    const prev = extrairTodasParcelasOrcamento(orc as any, []);
    assert(prev.length === 1 && Math.abs(prev[0].valor - 1500) < 0.01, 'Previsão de cobrança direta clínica retorna apenas o PIX R$ 1.500,00');
  });

  // CENÁRIO 21: Compatibilidade mobile (estrutura responsiva verificada nos novos componentes)
  await runScenario(21, 'Compatibilidade mobile dos novos componentes (sem overflow nem grids rígidos)', () => {
    const files = [
      'src/components/orcamentos/ConstrutorPagamentoUniversal.tsx',
      'src/components/orcamentos/EditorPropostasComerciais.tsx',
      'src/components/orcamentos/SimulacaoFinanceiraInterna.tsx',
    ];
    const rigidMinWidthRe = new RegExp('min-w-\\\\[(?:[5-9]\\\\d{2}|\\\\d{4,})px\\\\]');
    for (const f of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), f), 'utf8');
      assert(content.includes('grid-cols-1') || content.includes('flex-wrap'), \`\${f} deve usar layouts responsivos mobile-first (grid-cols-1 / flex-wrap)\`);
      assert(!rigidMinWidthRe.test(content), \`\${f} não pode impor min-width rígido >= 500px que quebre mobile\`);
    }
  });

  // CENÁRIO 22: Segurança e confidencialidade das taxas internas (Frontend + Backend + PostgreSQL RPC)
  await runScenario(22, 'Confidencialidade estrita das taxas internas (Frontend, PDF, Contrato, WhatsApp, Edge Function e SQL)', async () => {
    const fCartaoSecreto = criarFormaPagamento({
      meio: 'cartao_credito',
      valorCentavos: 400000,
      quantidadeParcelas: 10,
      situacao: 'autorizado',
      transacaoConfirmada: true,
      _interno: {
        operadoraId: 'infinitepay',
        operadoraNome: 'InfinitePay',
        taxaEstimadaPercentual: 13.6,
        taxaEstimadaValorCentavos: 54400,
        valorLiquidoEstimadoCentavos: 345600,
      },
    });
    const prop = criarPropostaComercial({ valorBaseCentavos: 400000, formas: [fCartaoSecreto], padrao: true });

    const sim = calcularSimulacaoFinanceiraInterna(prop);
    assert(sim.valorBrutoCartaoCentavos === 400000, 'Simulação interna bruto = R$ 4.000,00');
    assert(sim.valorDescontadoTaxasCentavos === 54400, 'Simulação interna taxa = R$ 544,00, deu ' + sim.valorDescontadoTaxasCentavos);
    assert(sim.liquidoEstimadoCartaoCentavos === 345600, 'Simulação interna líquido = R$ 3.456,00');

    const propPub = sanitizarPropostaParaPublico(prop);
    const jsonPub = JSON.stringify(propPub);
    for (const segredo of ['InfinitePay', 'infinitepay', '13.6', '54400', '345600', '_interno', 'taxaEstimada', 'valorLiquido']) {
      assert(!jsonPub.includes(segredo), 'Vazamento no payload público sanitizado: ' + segredo);
    }

    const textoZap = gerarTextoWhatsAppProposta(prop);
    assert(!/InfinitePay|13[.,]6|544|3\\.456|taxa/i.test(textoZap), 'Vazamento no WhatsApp: ' + textoZap);

    const negJson = serializarNegociacaoV3({
      schemaVersion: 3,
      modoProcedimentos: 'cumulativo',
      valorProcedimentosCentavos: 400000,
      propostaPadraoId: prop.id,
      propostaAprovadaId: prop.id,
      propostas: [{ ...prop, aprovada: true }],
      historicoPropostas: [],
    });
    const orc = { id: 'orc-sec', titulo: 'Lentes', itens: [{ nome: 'Lentes', quantidade: 1, valor: 4000 }], subtotal: 4000, desconto: 0, total: 4000, status: 'aprovado', formasPagamento: negJson };
    const snap = mapearDadosContrato({ patient: pacienteFicticio, orcamento: orc, configuracoesContrato: cfgContratoFicticio });
    const htmlContrato = gerarHtmlContrato(snap);
    const htmlPdf = construirHtmlOrcamento({ ...orc, pacienteNome: pacienteFicticio.nome } as any, { nomeClinica: 'Clínica Teste' } as any);
    for (const segredo of ['InfinitePay', '544,00', '3.456,00', '13.6%', '13,6%', '_interno']) {
      assert(!htmlContrato.includes(segredo), 'Vazamento no HTML do Contrato: ' + segredo);
      assert(!htmlPdf.includes(segredo), 'Vazamento no PDF do Orçamento: ' + segredo);
    }

    // Validação no PostgreSQL RPC (PGlite) da função obter_orcamento_publico + rollback script!
    const db = new PGlite();
    await db.exec(\`
      CREATE TABLE public.orcamentos (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        identificador text, token_assinatura text, data_expiracao_link timestamptz,
        titulo text, itens jsonb, desconto numeric, total numeric, status text, versao integer,
        validade text, observacoes text, formas_pagamento text, fotos_planejamento jsonb,
        solicitacoes_ajuste jsonb, historico_versoes jsonb, paciente_id uuid, paciente_nome text,
        aprovado_em timestamptz, data_assinatura timestamptz, condicao_escolhida jsonb,
        contrato_id text, contrato_token text, assinatura_paciente jsonb, criado_em timestamptz DEFAULT now()
      );
      CREATE TABLE public.transacoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), orcamento_id uuid, valor numeric);
      CREATE TABLE public.configuracoes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        nome_clinica text, logo_url text, telefone text, whatsapp_numero text,
        email text, dentista_responsavel text, cro text, chave_pix text, favorecido_pix text, banco_pix text
      );
      CREATE TABLE public.pacientes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text, telefone text, email text, cpf text);
      CREATE TABLE public.documentos_clinicos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tipo text, itens jsonb);
    \`);
    const migrationSql = fs.readFileSync(path.resolve(process.cwd(), 'supabase/migrations/20261203_reestruturacao_orcamentos_pagamentos_v3.sql'), 'utf8');
    await db.exec(migrationSql);

    await db.exec(\`
      INSERT INTO public.configuracoes (nome_clinica, chave_pix) VALUES ('Clínica Teste', '82987654321');
      INSERT INTO public.orcamentos (id, identificador, token_assinatura, titulo, itens, desconto, total, status, versao, formas_pagamento, condicao_escolhida, ocultar_valor_total)
      VALUES (
        '22222222-2222-4222-8222-222222222222',
        'ORC-SEC00001',
        'tok-sec-123',
        'Plano Secreto',
        '[{"nome":"Lente","valor":4000,"quantidade":1}]'::jsonb,
        0, 4000, 'enviado', 1,
        \$\$\${negJson}\$\$,
        '{"titulo":"Cartão (InfinitePay) [taxa: R$ 544,00 / 13.6%]","_interno":{"taxaEstimadaPercentual":13.6},"taxaCartaoValor":544}'::jsonb,
        true
      );
    \`);
    const rpcRes = await db.query(\`SELECT public.obter_orcamento_publico('ORC-SEC00001', 'tok-sec-123') AS res;\`);
    const payloadRpc = (rpcRes.rows[0] as any).res;
    const payloadStr = JSON.stringify(payloadRpc);
    assert(payloadRpc.ok === true, 'RPC obter_orcamento_publico deve retornar ok=true');
    assert(payloadRpc.ocultarValorTotal === true, 'RPC deve retornar ocultarValorTotal=true');
    assert(payloadRpc.clinica.chavePix === null, 'RPC deve anular chave PIX fictícia 82987654321');
    for (const segredo of ['InfinitePay', 'infinitepay', '13.6', '54400', '345600', '_interno', 'taxaCartaoValor']) {
      assert(!payloadStr.includes(segredo), 'Vazamento na resposta SQL obter_orcamento_publico: ' + segredo);
    }

    const rollbackSql = fs.readFileSync(path.resolve(process.cwd(), 'supabase/migrations/rollback_20261203_reestruturacao_orcamentos_pagamentos_v3.sql'), 'utf8');
    await db.exec(rollbackSql);
    await db.close();
  });

  // CENÁRIO 23: Validação de datas e prazos (dias corridos vs frequência mensal + datas impossíveis)
  await runScenario(23, 'Validação de datas impossíveis e diferença entre dias corridos vs frequência mensal', () => {
    assert(validarDataIso('2027-02-20') === true, '2027-02-20 é data válida');
    assert(validarDataIso('2027-02-29') === false, '2027 não é bissexto: 2027-02-29 deve ser inválida');
    assert(validarDataIso('2027-02-30') === false, '2027-02-30 deve ser inválida');
    assert(validarDataIso('2027-04-31') === false, '2027-04-31 deve ser inválida');
    assert(validarDataIso('2028-02-29') === true, '2028 é bissexto: 2028-02-29 é válida');

    const mais30Dias = somarDiasCorridosIso('2027-01-31', 30);
    const mais1Mes = somarFrequenciaIso('2027-01-31', 1, 'mensal');
    assert(mais30Dias === '2027-03-02', '2027-01-31 + 30 dias corridos = 2027-03-02, deu ' + mais30Dias);
    assert(mais1Mes === '2027-02-28', '2027-01-31 + 1 mês = 2027-02-28 (clamp de fim de mês), deu ' + mais1Mes);
    assert(mais30Dias !== mais1Mes, 'Dias corridos e frequência mensal devem ser diferenciados');

    const fBadDate = criarFormaPagamento({ meio: 'pix', valorCentavos: 100000, dataPrevista: '2027-02-20' });
    const propBad = criarPropostaComercial({ valorBaseCentavos: 100000, formas: [fBadDate] });
    propBad.formas[0].dataPrevista = '2027-02-30';
    const valBad = validarPropostaComercial(propBad);
    assert(!valBad.valido, 'Proposta com data 2027-02-30 deve ser bloqueada');
  });

  console.log('\\n======================================================================');
  console.log(\`RESUMO FINAL: \${passed}/23 CENÁRIOS APROVADOS | \${failed} FALHA(S)\`);
  console.log('======================================================================');
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('ERRO FATAL NA BATERIA:', err);
  process.exit(1);
});
`;

(async () => {
  const res = await esbuild.build({
    stdin: {
      contents: testCode,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    alias: { '@': path.resolve(process.cwd(), 'src') },
    plugins: [
      {
        name: 'mock-supabase',
        setup(build) {
          build.onResolve({ filter: /integrations\/supabase\/client/ }, () => ({
            path: 'mock-supabase-client',
            namespace: 'mock',
          }));
          build.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
            contents: 'export const supabase = { from: () => ({ select: () => ({ maybeSingle: async () => ({ data: null }) }) }) };',
            loader: 'js',
          }));
        },
      },
    ],
    external: ['@supabase/supabase-js', '@electric-sql/pglite'],
    define: { 'import.meta.env': '{}' },
  });

  const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', res.outputFiles[0].text);
  fn(require, { exports: {} }, {}, __filename, __dirname);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
