/**
 * Motor Financeiro V4 — 100% em Centavos Inteiros (BIGINT / safe integer)
 *
 * Regras estruturais:
 * - Zero fallback silencioso: lançamentos sem conta explícita NÃO são atribuídos a bancos fictícios.
 * - Marco Zero rigoroso: respeita data/hora e referência (abertura_dia vs encerramento_dia),
 *   sem duplicar lançamentos já embutidos no saldo inicial, mas contabilizando liquidações
 *   posteriores de pendências anteriores ao Marco Zero.
 * - Operadora de cartão: vendas autorizadas não entram no saldo bancário disponível até liquidação.
 * - Cartão empresarial: limite nunca soma ao saldo disponível; pagamento de fatura não duplica despesa.
 * - Transferências internas e pagamentos de fatura ficam fora do DRE operacional.
 */

import {
  CartaoCreditoConfigV4,
  CategoriaGrupoContaV4,
  ContaFinanceiraV4,
  ContaPadraoMeioPagamentoV4,
  FaturaCartaoV4,
  IndicadoresPainelContasV4,
  ModalidadeCartaoV4,
  ModoRepasseCartaoV4,
  RecebivelCartaoV4,
  ResumoContaFinanceiraV4,
  TipoContaFinanceiraV4,
} from '@/types/contasFinanceirasV4';

export function reaisParaCentavos(valor: number | string | null | undefined): number {
  if (valor === null || valor === undefined || valor === '') return 0;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return 0;
    return Math.round(valor * 100);
  }
  const limpo = String(valor)
    .trim()
    .replace(/[R$\s]/g, '');
  if (!limpo) return 0;
  // Detecta formato brasileiro "1.234,56" vs ISO "1234.56"
  const normalizado =
    limpo.includes(',') && limpo.lastIndexOf(',') > limpo.lastIndexOf('.')
      ? limpo.replace(/\./g, '').replace(',', '.')
      : limpo.replace(/,/g, '');
  const n = Number(normalizado);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function centavosParaReais(centavos: number | null | undefined): number {
  const c = Math.trunc(Number(centavos) || 0);
  return Number((c / 100).toFixed(2));
}

export function formatarCentavosBRL(centavos: number | null | undefined): string {
  const reais = centavosParaReais(centavos);
  return reais.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function obterGrupoContaV4(tipo: TipoContaFinanceiraV4): CategoriaGrupoContaV4 {
  switch (tipo) {
    case 'conta_corrente':
    case 'conta_pagamento':
    case 'caixa_fisico':
      return 'liquidez';
    case 'poupanca_reserva':
    case 'investimentos':
      return 'reservas';
    case 'operadora_cartao':
    case 'financeira_credito':
      return 'operadoras';
    case 'cartao_credito_empresarial':
      return 'cartoes_empresariais';
    default:
      return 'outros';
  }
}

export function ehContaLiquidezDisponivel(tipo: TipoContaFinanceiraV4): boolean {
  return (
    tipo === 'conta_corrente' ||
    tipo === 'conta_pagamento' ||
    tipo === 'caixa_fisico' ||
    tipo === 'poupanca_reserva' ||
    tipo === 'investimentos'
  );
}

export function ehNaturezaForaDoDRE(tx: any): boolean {
  const nat = String(tx?.naturezaMovimento || tx?.natureza_movimento || 'operacional').toLowerCase();
  return (
    nat === 'transferencia_saida' ||
    nat === 'transferencia_entrada' ||
    nat === 'pagamento_fatura' ||
    nat === 'ajuste_conciliacao' ||
    nat === 'repasse_operadora'
  );
}

export function ehTransacaoLiquidadaV4(tx: any): boolean {
  if (!tx) return false;
  const metodo = String(tx.metodoPagamento || tx.metodo_pagamento || '').toLowerCase().trim();
  const status = String(tx.status || '').toLowerCase().trim();
  if (tx.tipo === 'receita' && (metodo === 'parceria' || status === 'parceria')) return false;
  if (status === 'autorizado' || status === 'aguardando_repasse' || status === 'cancelado' || status === 'estornado') {
    return false;
  }
  return status === 'pago' || status === 'quitado' || status === 'paga' || status === 'concluido';
}

export function ehTransacaoPendenteV4(tx: any): boolean {
  if (!tx) return false;
  const metodo = String(tx.metodoPagamento || tx.metodo_pagamento || '').toLowerCase().trim();
  const status = String(tx.status || '').toLowerCase().trim();
  if (tx.tipo === 'receita' && (metodo === 'parceria' || status === 'parceria')) return false;
  if (status === 'cancelado' || status === 'estornado' || status === 'pago' || status === 'quitado') return false;
  return (
    status === 'pendente' ||
    status === 'vencido' ||
    status === 'aguardando' ||
    status === 'autorizado' ||
    status === 'aguardando_repasse' ||
    status === ''
  );
}

/**
 * Extrai timestamp efetivo de liquidação da transação.
 * Se a transação era pendente antes do Marco Zero e foi liquidada depois,
 * `dataLiquidacao` / `data_liquidacao` garante que a liquidação seja computada no novo saldo.
 */
function extrairTimestampEfetivo(tx: any): number {
  const raw = tx?.dataLiquidacao || tx?.data_liquidacao || tx?.data || tx?.criadoEm || tx?.criado_em;
  if (!raw) return 0;
  if (raw instanceof Date) return raw.getTime();
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return new Date(`${s}T12:00:00`).getTime();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function formatarDiaBRT(d: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/**
 * Verifica se uma movimentação liquidada deve ser computada no saldo após o Marco Zero.
 * - Respeita fuso horário de Brasília (America/Sao_Paulo) e horário exato de referência quando informado.
 * - abertura_dia: inclui movimentações a partir da data/hora de referência (>=).
 * - encerramento_dia: inclui SOMENTE movimentações posteriores à data/hora de encerramento (>).
 */
export function ehMovimentoAposMarcoZero(tx: any, conta: ContaFinanceiraV4): boolean {
  if (!conta.dataSaldoInicial) return true;
  const rawRef = String(conta.dataSaldoInicial).trim();
  const refIsDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(rawRef);
  const refDate = refIsDateOnly
    ? new Date(
        conta.referenciaSaldoInicial === 'encerramento_dia'
          ? `${rawRef}T23:59:59.999-03:00`
          : `${rawRef}T00:00:00.000-03:00`
      )
    : new Date(rawRef);
  if (Number.isNaN(refDate.getTime())) return true;

  const txTs = extrairTimestampEfetivo(tx);
  if (txTs === 0) return false;

  const refDayStr = refIsDateOnly ? rawRef : formatarDiaBRT(refDate);
  const rawTx = tx?.dataLiquidacao || tx?.data_liquidacao || tx?.data;
  const txIsDateOnly = typeof rawTx === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawTx.trim());

  if (conta.referenciaSaldoInicial === 'encerramento_dia') {
    if (txIsDateOnly) {
      return rawTx.trim() > refDayStr;
    }
    return txTs > refDate.getTime();
  }

  // abertura_dia: respeita horário exato do Marco Zero quando a transação possui timestamp
  if (txIsDateOnly) {
    return rawTx.trim() >= refDayStr;
  }
  return txTs >= refDate.getTime();
}

/**
 * Resolve a conta EXPLICITAMENTE vinculada à transação.
 * PROIBIDO fallback silencioso: se não houver vínculo explícito, retorna null.
 */
export function resolverContaExplicitamenteVinculada(
  tx: any,
  contas: ContaFinanceiraV4[]
): ContaFinanceiraV4 | null {
  if (!tx) return null;
  const contaFinId = tx.contaFinanceiraId || tx.conta_financeira_id;
  if (contaFinId) {
    const porUuid = contas.find((c) => c.id === contaFinId);
    if (porUuid) return porUuid;
  }

  let codigoLegado = (tx.contaBancaria || '').trim();
  if (!codigoLegado && typeof tx.observacoes === 'string') {
    const match = tx.observacoes.match(/\[conta:([^|\]]*)\|?([^\]]*)\]/);
    if (match && match[1]) codigoLegado = match[1].trim();
  }

  if (!codigoLegado) return null;
  const norm = codigoLegado.toLowerCase();
  return (
    contas.find(
      (c) =>
        c.id.toLowerCase() === norm ||
        (c.codigoLegado && c.codigoLegado.toLowerCase() === norm)
    ) || null
  );
}

/**
 * Resolve o valor efetivo da transação em centavos para impacto em caixa.
 * Evita dupla dedução de taxas legadas marcadas com `excluido_dupla_taxa_legado`.
 */
export function calcularImpactoCaixaCentavos(tx: any): number {
  if (!ehTransacaoLiquidadaV4(tx)) return 0;
  if (tx.excluidoDuplaTaxaLegado || tx.excluido_dupla_taxa_legado) return 0;

  const nat = String(tx.naturezaMovimento || tx.natureza_movimento || 'operacional').toLowerCase();
  if (nat === 'taxa_embutida_legado') return 0;

  const valorBrutoCent = reaisParaCentavos(tx.valor);
  if (tx.tipo === 'receita') {
    const temLiquido = tx.valorLiquido !== undefined && tx.valorLiquido !== null && tx.valorLiquido !== '';
    const temLiquidoSnake = tx.valor_liquido !== undefined && tx.valor_liquido !== null && tx.valor_liquido !== '';
    const liqCent = temLiquido
      ? reaisParaCentavos(tx.valorLiquido)
      : temLiquidoSnake
      ? reaisParaCentavos(tx.valor_liquido)
      : valorBrutoCent;
    return Math.max(0, liqCent);
  }
  if (tx.tipo === 'despesa') {
    return -Math.abs(valorBrutoCent);
  }
  return 0;
}

export function calcularResumoContaV4(params: {
  conta: ContaFinanceiraV4;
  transacoes: any[];
  contas: ContaFinanceiraV4[];
  recebiveis: RecebivelCartaoV4[];
  faturas: FaturaCartaoV4[];
  cartaoConfig?: CartaoCreditoConfigV4 | null;
  padroesMeio: ContaPadraoMeioPagamentoV4[];
  competenciaAtual?: string; // YYYY-MM
}): ResumoContaFinanceiraV4 {
  const {
    conta,
    transacoes,
    contas,
    recebiveis,
    faturas,
    cartaoConfig,
    padroesMeio,
    competenciaAtual = new Date().toISOString().slice(0, 7),
  } = params;

  const grupo = obterGrupoContaV4(conta.tipo);
  let entradasAposMarcoZeroCentavos = 0;
  let saidasAposMarcoZeroCentavos = 0;
  let quantidadeMovimentos = 0;

  for (const tx of transacoes) {
    const vinculada = resolverContaExplicitamenteVinculada(tx, contas);
    if (!vinculada || vinculada.id !== conta.id) continue;

    quantidadeMovimentos += 1;

    // Cartão empresarial: compras parceladas entram na fatura, não no saldo bancário
    if (conta.tipo === 'cartao_credito_empresarial') continue;

    // Parceria não monetária NUNCA gera saldo bancário fictício
    const natureza = String(tx?.naturezaMovimento || tx?.natureza_movimento || '').toLowerCase();
    if (natureza === 'parceria_nao_monetaria') continue;

    if (!ehTransacaoLiquidadaV4(tx)) continue;
    if (!ehMovimentoAposMarcoZero(tx, conta)) continue;

    const impacto = calcularImpactoCaixaCentavos(tx);
    if (impacto > 0) entradasAposMarcoZeroCentavos += impacto;
    else if (impacto < 0) saidasAposMarcoZeroCentavos += Math.abs(impacto);
  }

  // Recebíveis futuros em operadoras de cartão (autorizado / programado / antecipado ainda não liquidado)
  const recebiveisFuturosCentavos = recebiveis
    .filter(
      (r) =>
        r.contaOperadoraId === conta.id &&
        (r.status === 'autorizado' || r.status === 'programado' || r.status === 'antecipado')
    )
    .reduce((acc, r) => acc + Math.trunc(r.valorLiquidoPrevistoCentavos || 0), 0);

  // Cartão de crédito empresarial: faturas e limite
  const faturasDaConta = faturas.filter((f) => f.contaCartaoId === conta.id && f.status !== 'paga');
  let faturaAtualCentavos = 0;
  let faturasFuturasCentavos = 0;

  for (const f of faturasDaConta) {
    const saldoAberto = Math.max(0, Math.trunc(f.valorTotalCentavos) - Math.trunc(f.valorPagoCentavos));
    if (f.competencia <= competenciaAtual) {
      faturaAtualCentavos += saldoAberto;
    } else {
      faturasFuturasCentavos += saldoAberto;
    }
  }

  const limiteTotalCentavos = Math.trunc(cartaoConfig?.limiteTotalCentavos || 0);
  const limiteUtilizadoCentavos = faturaAtualCentavos + faturasFuturasCentavos;
  const limiteDisponivelCentavos = Math.max(0, limiteTotalCentavos - limiteUtilizadoCentavos);

  // Saldo calculado da conta (em centavos)
  // Para cartão empresarial, saldo é 0 (fatura é passivo separado — limite NUNCA soma ao saldo disponível!)
  const saldoCalculadoCentavos =
    conta.tipo === 'cartao_credito_empresarial'
      ? -limiteUtilizadoCentavos
      : Math.trunc(conta.saldoInicialCentavos || 0) +
        entradasAposMarcoZeroCentavos -
        saidasAposMarcoZeroCentavos;

  const ultimoSaldoConciliadoCentavos =
    conta.ultimoSaldoConciliadoCentavos !== undefined && conta.ultimoSaldoConciliadoCentavos !== null
      ? Math.trunc(conta.ultimoSaldoConciliadoCentavos)
      : null;

  const diferencaPendenteCentavos =
    ultimoSaldoConciliadoCentavos !== null
      ? saldoCalculadoCentavos - ultimoSaldoConciliadoCentavos
      : null;

  const estaConciliada =
    Boolean(conta.dataUltimaConciliacao) && diferencaPendenteCentavos === 0;

  const meiosPadraoLabels = padroesMeio
    .filter(
      (p) =>
        !p.tratamentoNaoMonetario &&
        (p.contaRecebimentoId === conta.id ||
          p.contaOperadoraId === conta.id ||
          p.contaDestinoRepasseId === conta.id)
    )
    .map((p) => p.nomeExibicao);

  return {
    conta,
    grupo,
    saldoCalculadoCentavos,
    entradasAposMarcoZeroCentavos,
    saidasAposMarcoZeroCentavos,
    ultimoSaldoConciliadoCentavos,
    dataUltimaConciliacao: conta.dataUltimaConciliacao || null,
    diferencaPendenteCentavos,
    estaConciliada,
    recebiveisFuturosCentavos,
    limiteTotalCentavos,
    limiteUtilizadoCentavos,
    limiteDisponivelCentavos,
    faturaAtualCentavos,
    faturasFuturasCentavos,
    quantidadeMovimentos,
    meiosPadraoLabels,
  };
}

export function calcularIndicadoresPainelV4(params: {
  resumos: ResumoContaFinanceiraV4[];
  transacoes: any[];
  contas: ContaFinanceiraV4[];
  recebiveis: RecebivelCartaoV4[];
  faturas: FaturaCartaoV4[];
}): IndicadoresPainelContasV4 {
  const { resumos, transacoes, contas, recebiveis, faturas } = params;

  let saldoDisponivelCalculadoCentavos = 0;
  let saldoConciliadoCentavos = 0;
  let valoresNaoConciliadosCentavos = 0;
  let qtdContasNaoConciliadas = 0;

  for (const r of resumos) {
    if (!r.conta.ativa) continue;

    if (ehContaLiquidezDisponivel(r.conta.tipo)) {
      saldoDisponivelCalculadoCentavos += r.saldoCalculadoCentavos;
      if (r.ultimoSaldoConciliadoCentavos !== null) {
        saldoConciliadoCentavos += r.ultimoSaldoConciliadoCentavos;
        if (r.diferencaPendenteCentavos && r.diferencaPendenteCentavos !== 0) {
          valoresNaoConciliadosCentavos += Math.abs(r.diferencaPendenteCentavos);
          qtdContasNaoConciliadas += 1;
        }
      } else {
        valoresNaoConciliadosCentavos += Math.abs(r.saldoCalculadoCentavos);
        qtdContasNaoConciliadas += 1;
      }
    }
  }

  const recebiveisCartaoCentavos = recebiveis
    .filter((r) => r.status === 'autorizado' || r.status === 'programado' || r.status === 'antecipado')
    .reduce((acc, r) => acc + Math.trunc(r.valorLiquidoPrevistoCentavos || 0), 0);

  let contasAReceberCentavos = 0;
  let contasAPagarCentavos = 0;
  let qtdLancamentosSemConta = 0;
  let totalSemContaCentavos = 0;

  const transacoesComRecebivelAtivo = new Set(
    recebiveis
      .filter(
        (r) =>
          Boolean(r.transacaoId) &&
          (r.status === 'autorizado' || r.status === 'programado' || r.status === 'antecipado')
      )
      .map((r) => r.transacaoId as string)
  );

  for (const tx of transacoes) {
    if (ehNaturezaForaDoDRE(tx)) continue;

    if (ehTransacaoPendenteV4(tx)) {
      // Evita somar em duplicidade transações de cartão que já estão contabilizadas em recebiveisCartaoCentavos
      if (tx.tipo === 'receita' && tx.id && transacoesComRecebivelAtivo.has(tx.id)) {
        continue;
      }
      const valCent = reaisParaCentavos(tx.valor);
      if (tx.tipo === 'receita') contasAReceberCentavos += valCent;
      else if (tx.tipo === 'despesa') contasAPagarCentavos += valCent;
    }

    if (ehTransacaoLiquidadaV4(tx)) {
      const contaVinc = resolverContaExplicitamenteVinculada(tx, contas);
      if (!contaVinc) {
        qtdLancamentosSemConta += 1;
        totalSemContaCentavos += Math.abs(calcularImpactoCaixaCentavos(tx));
      }
    }
  }

  const faturasCartaoCentavos = faturas
    .filter((f) => f.status !== 'paga')
    .reduce(
      (acc, f) => acc + Math.max(0, Math.trunc(f.valorTotalCentavos) - Math.trunc(f.valorPagoCentavos)),
      0
    );

  return {
    saldoDisponivelCalculadoCentavos,
    saldoConciliadoCentavos,
    recebiveisCartaoCentavos,
    contasAReceberCentavos,
    contasAPagarCentavos,
    faturasCartaoCentavos,
    valoresNaoConciliadosCentavos: valoresNaoConciliadosCentavos + totalSemContaCentavos,
    qtdContasNaoConciliadas,
    qtdLancamentosSemConta,
    totalSemContaCentavos,
  };
}

export interface ParcelaRecebivelCalculada {
  numeroParcela: number;
  totalParcelas: number;
  valorBrutoCentavos: number;
  taxaOperadoraCentavos: number;
  taxaAntecipacaoCentavos: number;
  valorLiquidoPrevistoCentavos: number;
  dataPrevistaRepasse: string;
}

function somarDiasISO(dataISO: string, dias: number): string {
  const d = new Date(`${dataISO}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function somarMesesISO(dataISO: string, meses: number): string {
  const [y, m, day] = dataISO.split('-').map(Number);
  const targetMonth = m - 1 + meses;
  const targetYear = y + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const ultimoDiaMes = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const diaFinal = Math.min(day, ultimoDiaMes);
  return new Date(Date.UTC(targetYear, normalizedMonth, diaFinal)).toISOString().slice(0, 10);
}

/**
 * Calcula recebíveis de cartão (1x a 24x) em centavos inteiros sem perda de centavos.
 */
export function calcularCronogramaRecebiveisCartao(params: {
  valorBrutoCentavos: number;
  modalidade: ModalidadeCartaoV4;
  parcelas: number;
  modoRepasse: ModoRepasseCartaoV4;
  taxaOperadoraBps: number; // ex: 349 = 3.49%
  taxaAntecipacaoBps?: number; // ex: 199 = 1.99%
  dataVenda: string; // YYYY-MM-DD
  prazoRepasseDias?: number;
}): ParcelaRecebivelCalculada[] {
  const bruto = Math.max(0, Math.trunc(params.valorBrutoCentavos));
  const totalParcelas =
    params.modalidade === 'debito' || params.modalidade === 'credito_avista'
      ? 1
      : Math.max(1, Math.min(24, Math.trunc(params.parcelas || 1)));

  const taxaOpTotal = Math.round((bruto * Math.max(0, params.taxaOperadoraBps)) / 10000);
  const taxaAntTotal =
    params.modoRepasse === 'antecipado'
      ? Math.round((bruto * Math.max(0, params.taxaAntecipacaoBps || 0)) / 10000)
      : 0;

  // Se repasse é imediato, programado ou antecipado (fluxo único de repasse) -> 1 recebível consolidado
  if (params.modoRepasse !== 'parcelado' || totalParcelas === 1) {
    const prazo =
      params.modoRepasse === 'imediato'
        ? 0
        : params.modoRepasse === 'antecipado'
        ? Math.max(1, params.prazoRepasseDias ?? 1)
        : Math.max(1, params.prazoRepasseDias ?? (params.modalidade === 'debito' ? 1 : 30));

    return [
      {
        numeroParcela: 1,
        totalParcelas,
        valorBrutoCentavos: bruto,
        taxaOperadoraCentavos: taxaOpTotal,
        taxaAntecipacaoCentavos: taxaAntTotal,
        valorLiquidoPrevistoCentavos: Math.max(0, bruto - taxaOpTotal - taxaAntTotal),
        dataPrevistaRepasse: somarDiasISO(params.dataVenda, prazo),
      },
    ];
  }

  // Repasse parcelado mês a mês (distribuição exata de centavos)
  const brutoBase = Math.floor(bruto / totalParcelas);
  const brutoResto = bruto - brutoBase * totalParcelas;

  const taxaOpBase = Math.floor(taxaOpTotal / totalParcelas);
  const taxaOpResto = taxaOpTotal - taxaOpBase * totalParcelas;

  const resultado: ParcelaRecebivelCalculada[] = [];
  for (let i = 1; i <= totalParcelas; i += 1) {
    const b = brutoBase + (i <= brutoResto ? 1 : 0);
    const tOp = taxaOpBase + (i <= taxaOpResto ? 1 : 0);
    resultado.push({
      numeroParcela: i,
      totalParcelas,
      valorBrutoCentavos: b,
      taxaOperadoraCentavos: tOp,
      taxaAntecipacaoCentavos: 0,
      valorLiquidoPrevistoCentavos: Math.max(0, b - tOp),
      dataPrevistaRepasse: somarMesesISO(params.dataVenda, i),
    });
  }
  return resultado;
}

/**
 * Calcula competência da fatura de cartão empresarial (YYYY-MM) + datas de fechamento e vencimento.
 */
export function calcularCompetenciaFaturaCartao(
  dataCompraISO: string,
  diaFechamento: number,
  diaVencimento: number,
  offsetParcelaMeses = 0
): { competencia: string; dataFechamento: string; dataVencimento: string } {
  const [y, m, d] = dataCompraISO.split('-').map(Number);
  const fech = Math.max(1, Math.min(31, diaFechamento));
  const venc = Math.max(1, Math.min(31, diaVencimento));

  // Se comprou no dia do fechamento ou após, cai na fatura do mês seguinte
  let mesAlvo = m - 1 + (d >= fech ? 1 : 0) + offsetParcelaMeses;
  const anoAlvo = y + Math.floor(mesAlvo / 12);
  mesAlvo = ((mesAlvo % 12) + 12) % 12;

  const competencia = `${anoAlvo}-${String(mesAlvo + 1).padStart(2, '0')}`;
  const ultimoDiaMes = new Date(Date.UTC(anoAlvo, mesAlvo + 1, 0)).getUTCDate();
  const dataFechamento = `${competencia}-${String(Math.min(fech, ultimoDiaMes)).padStart(2, '0')}`;

  // Se dia de vencimento < dia de fechamento, vencimento ocorre no mês seguinte
  let vencMes = mesAlvo + (venc < fech ? 1 : 0);
  const vencAno = anoAlvo + Math.floor(vencMes / 12);
  vencMes = ((vencMes % 12) + 12) % 12;
  const ultimoDiaVenc = new Date(Date.UTC(vencAno, vencMes + 1, 0)).getUTCDate();
  const dataVencimento = `${vencAno}-${String(vencMes + 1).padStart(2, '0')}-${String(
    Math.min(venc, ultimoDiaVenc)
  ).padStart(2, '0')}`;

  return { competencia, dataFechamento, dataVencimento };
}

export interface ResolucaoPadraoMeioV4 {
  configurado: boolean;
  modoPreenchimento: 'automatico' | 'manual_obrigatorio';
  naoMonetario: boolean;
  contaRecebimentoId: string;
  contaOperadoraId: string;
  contaDestinoRepasseId: string;
  obrigatorio: boolean;
}

/**
 * Implementa o Modo A ajustado (aprovado para V4):
 * - Preenche automaticamente SOMENTE quando houver conta padrão explicitamente configurada
 *   e o meio estiver em modo 'automatico'.
 * - Se não houver configuração ou estiver em 'manual_obrigatorio', inicia vazio ('') e obrigatório.
 * - Parceria não monetária não exige conta bancária.
 * - ZERO fallback silencioso.
 */
export function resolverContaPadraoParaMeio(
  meioPagamento: string,
  padroes: ContaPadraoMeioPagamentoV4[],
  contas: ContaFinanceiraV4[]
): ResolucaoPadraoMeioV4 {
  const meioNorm = (meioPagamento || '').toLowerCase().trim();
  const cfg = padroes.find((p) => p.meioPagamento.toLowerCase() === meioNorm);

  if (!cfg) {
    if (meioNorm === 'parceria') {
      return {
        configurado: false,
        modoPreenchimento: 'manual_obrigatorio',
        naoMonetario: true,
        contaRecebimentoId: '',
        contaOperadoraId: '',
        contaDestinoRepasseId: '',
        obrigatorio: false,
      };
    }
    return {
      configurado: false,
      modoPreenchimento: 'manual_obrigatorio',
      naoMonetario: false,
      contaRecebimentoId: '',
      contaOperadoraId: '',
      contaDestinoRepasseId: '',
      obrigatorio: true,
    };
  }

  if (cfg.tratamentoNaoMonetario) {
    return {
      configurado: true,
      modoPreenchimento: cfg.modoPreenchimento,
      naoMonetario: true,
      contaRecebimentoId: '',
      contaOperadoraId: '',
      contaDestinoRepasseId: '',
      obrigatorio: false,
    };
  }

  const contaAtivaOuVazio = (id?: string | null) => {
    if (!id) return '';
    const found = contas.find((c) => c.id === id && c.ativa);
    return found ? found.id : '';
  };

  if (cfg.modoPreenchimento === 'manual_obrigatorio') {
    return {
      configurado: true,
      modoPreenchimento: 'manual_obrigatorio',
      naoMonetario: false,
      contaRecebimentoId: '',
      contaOperadoraId: '',
      contaDestinoRepasseId: contaAtivaOuVazio(cfg.contaDestinoRepasseId),
      obrigatorio: true,
    };
  }

  const recId = contaAtivaOuVazio(cfg.contaRecebimentoId);
  const opId = contaAtivaOuVazio(cfg.contaOperadoraId);
  const destId = contaAtivaOuVazio(cfg.contaDestinoRepasseId);

  return {
    configurado: Boolean(recId || opId),
    modoPreenchimento: 'automatico',
    naoMonetario: false,
    contaRecebimentoId: recId,
    contaOperadoraId: opId,
    contaDestinoRepasseId: destId,
    obrigatorio: true,
  };
}

/**
 * Detecta possíveis contas duplicadas (mesma instituição e tipo ou nomes muito semelhantes)
 * para revisão assistida no Assistente de Marco Zero.
 */
export function detectarContasPossivelmenteDuplicadas(
  contas: ContaFinanceiraV4[]
): Array<{ motivo: string; contas: ContaFinanceiraV4[] }> {
  const norm = (s: string) =>
    (s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const grupos = new Map<string, ContaFinanceiraV4[]>();
  for (const c of contas) {
    if (!c.ativa) continue;
    const baseInst = norm(c.instituicao || c.nome).split(' ').find((w) => w.length >= 3) || norm(c.nome);
    const key = `${baseInst}|${c.tipo}`;
    const arr = grupos.get(key) || [];
    arr.push(c);
    grupos.set(key, arr);
  }

  const suspeitos: Array<{ motivo: string; contas: ContaFinanceiraV4[] }> = [];
  for (const [, list] of grupos) {
    if (list.length > 1) {
      suspeitos.push({
        motivo: `Múltiplas contas do mesmo tipo (${list[0].tipo}) para instituição semelhante`,
        contas: list,
      });
    }
  }
  return suspeitos;
}
