/**
 * MOTOR FINANCEIRO CANÔNICO (V3) — FONTE ÚNICA DA NEGOCIAÇÃO
 *
 * Centraliza 100% dos cálculos monetários (em centavos inteiros), estados por meio
 * de pagamento, distribuição determinística de centavos, validação financeira,
 * sanitização confidencial de taxas internas, geração determinística de descrições,
 * cronograma contratual agrupado e camada de compatibilidade com registros legados.
 *
 * Consumido por: Orçamentos, Modal de Apresentação, Página Pública, Contratos,
 * PDFs, WhatsApp e Integração Financeira.
 */

import { formatMoney } from './exportCsv';
import { somarMesesSeguro } from './documentoFormat';
import { calcularTaxaCartao } from '@/hooks/useMaquinasCartao';
import type { OperadoraCartao } from '@/types/maquinasCartao';

// ============================================================================
// 1. TIPOS CANÔNICOS (V3)
// ============================================================================

export type MeioPagamentoCanonico =
  | 'pix'
  | 'pix_parcelado'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'boleto_parcelado'
  | 'dinheiro'
  | 'parceria'
  | 'financiamento_capim';

/** Identificação estritamente opcional de finalidade (nunca nomenclatura obrigatória) */
export type FinalidadePagamento = 'entrada' | 'sinal' | 'complemento' | 'saldo';

export type SituacaoPagamentoDireto =
  | 'a_vencer'
  | 'recebido_parcialmente'
  | 'recebido'
  | 'vencido'
  | 'cancelado';

export type SituacaoCartao =
  | 'aguardando_transacao'
  | 'autorizado'
  | 'liquidado_operadora'
  | 'recusado'
  | 'estornado';

export type SituacaoCapim =
  | 'aguardando_aprovacao'
  | 'aprovado'
  | 'formalizado'
  | 'repasse_recebido'
  | 'recusado';

export type SituacaoParceria =
  | 'aguardando_formalizacao'
  | 'formalizado'
  | 'cumprido_parcialmente'
  | 'cumprido';

export type SituacaoPagamentoCanonico =
  | SituacaoPagamentoDireto
  | SituacaoCartao
  | SituacaoCapim
  | SituacaoParceria;

export type FrequenciaParcelas =
  | 'unico'
  | 'semanal'
  | 'quinzenal'
  | 'a_cada_10_dias'
  | 'a_cada_15_dias'
  | 'a_cada_20_dias'
  | 'a_cada_30_dias'
  | 'mensal'
  | 'personalizado_dias'
  | 'manual';

export type ReferenciaDataVencimento = 'primeira_parcela' | 'data_entrada';

export type ModoValorForma = 'automatico' | 'manual';

export type ModoCalculoEntrada = 'percentual' | 'valor_fixo';

export type RegraDistribuicaoAutomatica = 'ultimo_automatico' | 'igualitario_automaticos';

export type TipoPrazoPagamento = 'data_fixa' | 'dias_corridos' | 'mensal';

export type ModeloRapidoId =
  | 'pix_a_vista'
  | 'cartao_parcelado'
  | 'pix_mais_cartao'
  | 'cartao_mais_pix_futuro'
  | 'pix_parcelado'
  | 'boleto_parcelado'
  | 'financiamento_capim'
  | 'parceria_mais_complemento'
  | 'personalizado';

export interface DadosInternosForma {
  operadoraId?: string | null;
  operadoraNome?: string | null;
  taxaEstimadaPercentual?: number | null;
  taxaEstimadaCentavos?: number | null;
  valorLiquidoEstimadoCentavos?: number | null;
}

export interface ParcelaComposicao {
  id: string;
  obrigacaoId: string;
  numero: number;
  totalParcelas: number;
  valorCentavos: number;
  valor: number;
  dataVencimento?: string | null; // YYYY-MM-DD (nulo para cartão -> fatura)
  situacao: SituacaoPagamentoCanonico;
  valorRecebidoCentavos?: number;
  dataRecebimento?: string | null;
  /** Indica se a data desta parcela foi editada manualmente pelo usuário (preservada em recálculos automáticos) */
  dataEditadaManualmente?: boolean;
  /** Última data calculada automaticamente antes de eventual edição manual */
  dataAutomaticaOriginal?: string | null;
  /** Conta financeira V4 vinculada à parcela (opcional) */
  contaFinanceiraId?: string | null;
  contaFinanceiraNome?: string | null;
}

export interface FormaPagamentoComposicao {
  id: string;
  obrigacaoId: string;
  meio: MeioPagamentoCanonico;
  finalidade?: FinalidadePagamento | null;
  /** Define se esta forma absorve o saldo restante automaticamente ou preserva um valor manual fixo */
  modoValor?: ModoValorForma;
  /** Modo de cálculo da forma/entrada quando o total da proposta muda: 'percentual' (mantém %) ou 'valor_fixo' (mantém R$) */
  modoCalculoEntrada?: ModoCalculoEntrada;
  /** Percentual configurado sobre o valor final da proposta (0 a 100, aceita fracionados ex: 12.5, 33.33) */
  percentualSobreProposta?: number | null;
  valorCentavos: number;
  valor: number;
  situacao: SituacaoPagamentoCanonico;
  valorRecebidoCentavos?: number;
  /** Data efetiva de recebimento (especialmente para entradas quitadas ou parcialmente recebidas) */
  dataRecebimento?: string | null;
  /** Conta financeira V4 de destino do recebimento (nunca inventada silenciosamente) */
  contaFinanceiraId?: string | null;
  contaFinanceiraNome?: string | null;
  /** True apenas após efetivação financeira real no caixa/conciliação (no rascunho de orçamento permanece false e editável) */
  confirmadoFinanceiramente?: boolean;

  // Datas, prazo e parcelamento
  dataPrevista?: string | null; // YYYY-MM-DD
  prazoTipo?: TipoPrazoPagamento | null;
  prazoDiasCorridos?: number | null;
  frequencia?: FrequenciaParcelas | null;
  /** Referência para cálculo automático das parcelas: 'primeira_parcela' (padrão) ou 'data_entrada' */
  referenciaDataVencimento?: ReferenciaDataVencimento | null;
  /** Intervalo em dias quando frequencia === 'personalizado_dias' */
  intervaloDiasPersonalizado?: number | null;
  /** Deslocamento para dia útil desativado por padrão (só aplica se expressamente habilitado) */
  deslocarParaDiaUtil?: boolean;
  /** Confirmação expressa do usuário para datas duplicadas ou fora de ordem justificadas */
  confirmarExcecoesCronograma?: boolean;
  diaVencimento?: number | null;
  quantidadeParcelas: number;
  parcelas: ParcelaComposicao[];

  // Cartão de crédito / débito
  transacaoConfirmada?: boolean;
  nsu?: string | null;
  codigoAutorizacao?: string | null;
  dataTransacaoEfetiva?: string | null;
  previsaoLiquidacao?: string | null;

  // Parceria
  parceiroId?: string | null;
  parceiroIdentificacao?: string | null;
  descricaoAcordo?: string | null;
  prazoCumprimento?: string | null;

  // Financiamento Capim
  condicoesContratadas?: string | null;
  formalizadoEm?: string | null;
  previsaoRepasse?: string | null;
  repasseRecebidoCentavos?: number | null;
  dataRepasseRecebido?: string | null;

  observacoes?: string | null;

  /**
   * DADOS ESTRITAMENTE INTERNOS DA CLÍNICA (taxas, operadora, líquido).
   * NUNCA expostos em PDFs, contratos, mensagens, páginas públicas ou payloads públicos.
   */
  _interno?: DadosInternosForma | null;
}

export interface EventoFinanceiroNegociacao {
  id: string;
  obrigacaoId: string;
  formaId: string;
  parcelaId?: string | null;
  tipo:
    | 'recebimento'
    | 'recebimento_parcial'
    | 'autorizacao_cartao'
    | 'liquidacao_cartao'
    | 'estorno'
    | 'aprovacao_capim'
    | 'formalizacao_capim'
    | 'repasse_capim'
    | 'cumprimento_parceria'
    | 'cancelamento';
  valorCentavos: number;
  ocorridoEm: string;
  observacao?: string | null;
  transacaoId?: string | null;
}

export interface PropostaComercialCanonica {
  id: string;
  titulo: string;
  valorBaseCentavos: number;
  descontoCentavos: number;
  acrescimoCentavos: number;
  valorFinalCentavos: number;
  valorBase: number;
  desconto: number;
  acrescimo: number;
  valorFinal: number;
  formas: FormaPagamentoComposicao[];
  recomendada?: boolean;
  padrao?: boolean;
  aprovada?: boolean;
  aprovadaEm?: string | null;
  /** ID da forma de pagamento que absorve automaticamente o saldo restante (padrão: última forma editável) */
  formaSaldoId?: string | null;
  /** Regra quando há múltiplas formas em modo automático: 'igualitario_automaticos' (padrão) ou 'ultimo_automatico' */
  regraDistribuicaoAutomatica?: RegraDistribuicaoAutomatica;
  /** Quando false/undefined, o título atualiza automaticamente conforme os meios de pagamento */
  tituloEditadoManualmente?: boolean;
  descontoElevadoConfirmado?: boolean;
  descontoElevadoConfirmadoEm?: string | null;
  descontoElevadoConfirmadoPor?: string | null;
  descontoElevadoConfirmadoPorEmail?: string | null;
  descontoElevadoValorOriginalCentavos?: number | null;
  descontoElevadoValorNegociadoCentavos?: number | null;
  descontoElevadoPercentual?: number | null;
  motivoDescontoElevado?: string | null;
  observacoesAdicionais?: string | null;
  modeloRapidoOrigem?: ModeloRapidoId | null;
}

export interface NegociacaoCanonicaV3 {
  schemaVersion: 3;
  modoProcedimentos: 'cumulativo' | 'alternativas';
  valorProcedimentosCentavos: number;
  propostaPadraoId?: string | null;
  propostaAprovadaId?: string | null;
  propostas: PropostaComercialCanonica[];
  historicoPropostas?: PropostaComercialCanonica[];
  eventosFinanceiros?: EventoFinanceiroNegociacao[];
}

export interface OpcoesValidacaoProposta {
  /** Valor final oficial do orçamento (subtotal - desconto geral + acréscimo geral) em centavos */
  valorFinalOrcamentoCentavos?: number;
  /** Exige confirmação explícita quando o desconto da proposta for >= LIMITE_DESCONTO_ELEVADO_PERCENTUAL */
  exigirConfirmacaoDescontoElevado?: boolean;
  /** Propostas já aprovadas anteriormente são preservadas sem revalidar base contra edições futuras */
  ignorarDivergenciaBaseSeAprovada?: boolean;
}

export interface AvaliacaoDescontoElevado {
  descontoElevado: boolean;
  exigeConfirmacao: boolean;
  descontoCentavos: number;
  valorBaseCentavos: number;
  percentualDesconto: number;
  limitePercentual: number;
}

export interface HierarquiaOrcamentoCentavos {
  subtotalProcedimentosCentavos: number;
  descontoGeralCentavos: number;
  acrescimoGeralCentavos: number;
  valorFinalOrcamentoCentavos: number;
  subtotalProcedimentos: number;
  descontoGeral: number;
  acrescimoGeral: number;
  valorFinalOrcamento: number;
}

export interface ValidacaoFinanceiraResultado {
  valido: boolean;
  erros: string[];
  avisos: string[];
  somaFormasCentavos: number;
  valorFinalCentavos: number;
  diferencaCentavos: number;
  valorBaseOrcamentoCentavos?: number;
  valorEsperadoPropostaCentavos?: number;
  descontoElevado?: boolean;
  percentualDescontoProposta?: number;
  exigeConfirmacaoDescontoElevado?: boolean;
}

export interface LinhaCronogramaContratual {
  id: string;
  obrigacaoId: string;
  formaId: string;
  numero: number;
  agrupado: boolean;
  meio: MeioPagamentoCanonico;
  meioNome: string;
  descricao: string;
  detalheParcelamento?: string;
  vencimento: string;
  dataVencimentoIso?: string | null;
  valorCentavos: number;
  valor: number;
  situacao: SituacaoPagamentoCanonico;
  situacaoLabel: string;
  permiteQrCodePix: boolean;
  obrigacaoDiretaClinica: boolean;
  responsavelFinanceiro: 'paciente_clinica' | 'operadora_cartao' | 'financeira_capim' | 'parceria';
  quantidadeParcelas?: number;
  parcelasResumo?: string;
}

export interface ResumoFinanceiroContratual {
  totalContratadoCentavos: number;
  totalContratado: number;
  valorAutorizadoCartaoCentavos: number;
  valorAutorizadoCartao: number;
  valorLiquidadoCartaoCentavos: number;
  valorLiquidadoCartao: number;
  valorAguardandoCartaoCentavos: number;
  valorAguardandoCartao: number;
  valorFinanciamentoExternoCentavos: number;
  valorFinanciamentoExterno: number;
  valorRepasseCapimRecebidoCentavos: number;
  valorRepasseCapimRecebido: number;
  valorParceriaCentavos: number;
  valorParceria: number;
  valorRecebidoEfetivoCentavos: number;
  valorRecebidoEfetivo: number;
  saldoDiretoClinicaCentavos: number;
  saldoDiretoClinica: number;
  valorAReceberOperadorasCentavos: number;
  valorAReceberOperadoras: number;
  valorAReceberFinanceirasCentavos: number;
  valorAReceberFinanceiras: number;
  valorEntradaCentavos?: number;
  valorEntrada?: number;
  valorDistribuidoCentavos?: number;
  valorDistribuido?: number;
  saldoADistribuirCentavos?: number;
  saldoADistribuir?: number;
  valorAReceberTotalCentavos?: number;
  valorAReceberTotal?: number;
  blocos: Array<{
    id: string;
    meio: MeioPagamentoCanonico;
    meioNome: string;
    finalidadeLabel?: string;
    valorCentavos: number;
    valor: number;
    resumoPrincipal: string;
    detalheVencimento: string;
    situacao: SituacaoPagamentoCanonico;
    situacaoLabel: string;
    obrigacaoDiretaClinica: boolean;
  }>;
  cronograma: LinhaCronogramaContratual[];
}

export interface SimulacaoFinanceiraInterna {
  temCartao: boolean;
  valorBrutoCartaoCentavos: number;
  valorBrutoCartao: number;
  taxaMediaPercentual: number;
  valorDescontadoTaxasCentavos: number;
  valorDescontadoTaxas: number;
  liquidoEstimadoCartaoCentavos: number;
  liquidoEstimadoCartao: number;
  valoresPrevistosOutrosMeiosCentavos: number;
  valoresPrevistosOutrosMeios: number;
  valorCompensacaoParceriaCentavos: number;
  valorCompensacaoParceria: number;
  receitaLiquidaTotalEstimadaCentavos: number;
  receitaLiquidaTotalEstimada: number;
  valoresEfetivamenteRecebidosCentavos: number;
  valoresEfetivamenteRecebidos: number;
  detalhesCartoes: Array<{
    formaId: string;
    operadoraId: string;
    operadoraNome: string;
    parcelas: number;
    isDebito: boolean;
    valorBrutoCentavos: number;
    taxaPercentual: number;
    taxaValorCentavos: number;
    valorLiquidoCentavos: number;
  }>;
}

// ============================================================================
// 2. ARITMÉTICA MONETÁRIA EXATA EM CENTAVOS
// ============================================================================

export const LIMITE_DESCONTO_ELEVADO_PERCENTUAL = 30;
const MAX_CENTAVOS_SEGURO = 99999999999; // R$ 999.999.999,99

/**
 * Converte string monetária brasileira (ex: "1.500,00", "1500", "1500,5", "R$ 5,00", "1500.50")
 * para centavos inteiros exatos SEM aritmética de ponto flutuante.
 * Rejeita valores negativos ou inválidos retornando 0.
 */
export function parseMoedaBrlParaCentavos(valor: string | number | null | undefined): number {
  if (valor === null || valor === undefined || valor === '') return 0;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor) || valor < 0) return 0;
    return Math.min(MAX_CENTAVOS_SEGURO, Math.round(valor * 100));
  }
  const str = String(valor).trim();
  if (!str || str.includes('-')) return 0;

  const limpo = str.replace(/R\$/gi, '').replace(/\s+/g, '').replace(/[^\d.,]/g, '');
  if (!limpo) return 0;

  let centavos = 0;
  if (limpo.includes(',')) {
    const idx = limpo.indexOf(',');
    const intPart = limpo.slice(0, idx).replace(/[^\d]/g, '') || '0';
    const decRaw = limpo.slice(idx + 1).replace(/[^\d]/g, '');
    const decPart = decRaw.slice(0, 2).padEnd(2, '0');
    centavos = parseInt(intPart, 10) * 100 + parseInt(decPart, 10);
  } else if (limpo.includes('.')) {
    const partes = limpo.split('.');
    if (partes.length === 2 && partes[1].length >= 1 && partes[1].length <= 2) {
      const intPart = partes[0].replace(/[^\d]/g, '') || '0';
      const decPart = partes[1].replace(/[^\d]/g, '').padEnd(2, '0');
      centavos = parseInt(intPart, 10) * 100 + parseInt(decPart, 10);
    } else {
      const intPart = limpo.replace(/[^\d]/g, '') || '0';
      centavos = parseInt(intPart, 10) * 100;
    }
  } else {
    const intPart = limpo.replace(/[^\d]/g, '') || '0';
    centavos = parseInt(intPart, 10) * 100;
  }

  if (!Number.isFinite(centavos) || centavos < 0) return 0;
  return Math.min(MAX_CENTAVOS_SEGURO, Math.round(centavos));
}

/** Formata centavos inteiros no padrão brasileiro sem o prefixo "R$" (ex: 150000 -> "1.500,00") */
export function formatarCentavosSemSimbolo(centavos: number): string {
  const safe = Number.isFinite(centavos) ? Math.max(0, Math.round(centavos)) : 0;
  const reais = Math.floor(safe / 100);
  const cents = String(safe % 100).padStart(2, '0');
  return `${reais.toLocaleString('pt-BR')},${cents}`;
}

export function reaisParaCentavos(valor: number | string | null | undefined): number {
  if (valor === null || valor === undefined || valor === '') return 0;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return 0;
    return Math.round(valor * 100);
  }
  const str = String(valor).trim();
  const negativo = str.startsWith('-');
  const absCent = parseMoedaBrlParaCentavos(negativo ? str.slice(1) : str);
  return negativo ? -absCent : absCent;
}

export function centavosParaReais(centavos: number): number {
  if (!Number.isFinite(centavos)) return 0;
  return Number((Math.round(centavos) / 100).toFixed(2));
}

export function formatarCentavos(centavos: number): string {
  return formatMoney(centavosParaReais(centavos));
}

/**
 * Política determinística de distribuição de centavos:
 * - Divide `totalCentavos` por `quantidade` com quociente inteiro `base = floor(total / q)`.
 * - O resto `r = total % q` (0 <= r < q) é distribuído (+1 centavo) nas primeiras `r` parcelas.
 * - Exemplo: R$ 7.499,96 (749996 centavos) em 10x ->
 *   base = 74999 (R$ 749,99), resto = 6 ->
 *   6 parcelas de R$ 750,00 (75000) + 4 parcelas de R$ 749,99 (74999) = 749996 centavos exatos.
 */
export function distribuirParcelasCentavos(totalCentavos: number, quantidade: number): number[] {
  const total = Math.max(0, Math.round(totalCentavos));
  const qtd = Math.max(1, Math.round(quantidade));
  const base = Math.floor(total / qtd);
  const resto = total - base * qtd;
  const resultado: number[] = [];
  for (let i = 0; i < qtd; i++) {
    resultado.push(base + (i < resto ? 1 : 0));
  }
  return resultado;
}

/**
 * Resume de forma precisa e determinística a distribuição de parcelas.
 * Ex.:
 * - Todas iguais: "10x de R$ 400,00"
 * - Com ajuste de centavos: "6x de R$ 750,00 + 4x de R$ 749,99"
 */
export function resumirDistribuicaoParcelas(parcelasCentavos: number[]): string {
  if (!parcelasCentavos || parcelasCentavos.length === 0) return '';
  if (parcelasCentavos.length === 1) {
    return `1x de ${formatarCentavos(parcelasCentavos[0])}`;
  }
  const grupos: Array<{ valor: number; qtd: number }> = [];
  for (const v of parcelasCentavos) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.valor === v) {
      ultimo.qtd += 1;
    } else {
      grupos.push({ valor: v, qtd: 1 });
    }
  }
  if (grupos.length === 1) {
    return `${grupos[0].qtd}x de ${formatarCentavos(grupos[0].valor)}`;
  }
  if (grupos.length === 2) {
    return `${grupos[0].qtd}x de ${formatarCentavos(grupos[0].valor)} + ${grupos[1].qtd}x de ${formatarCentavos(grupos[1].valor)}`;
  }
  return `${parcelasCentavos.length} parcelas (total ${formatarCentavos(parcelasCentavos.reduce((a, b) => a + b, 0))})`;
}

export function calcularSubtotalItensCentavos(
  itens: Array<{ nome?: string; quantidade?: number; valor?: number; valorUnitario?: number; valorTotal?: number }>,
  modo: 'cumulativo' | 'alternativas' = 'cumulativo'
): number {
  const validos = (itens || []).filter((i) => i && (Number(i.valor ?? i.valorUnitario ?? i.valorTotal ?? 0) > 0));
  if (validos.length === 0) return 0;
  if (modo === 'alternativas') {
    // Opções alternativas de tratamento NÃO são somadas cumulativamente!
    return 0;
  }
  return validos.reduce((acc, item) => {
    const qtd = Math.max(1, Number(item.quantidade) || 1);
    const unitCent = reaisParaCentavos(item.valor ?? item.valorUnitario ?? 0);
    const totalItem =
      typeof item.valorTotal === 'number' && item.valorTotal > 0 && unitCent === 0
        ? reaisParaCentavos(item.valorTotal)
        : unitCent * qtd;
    return acc + totalItem;
  }, 0);
}

// ============================================================================
// 3. VALIDAÇÃO DE DATAS E PRAZOS (DIAS CORRIDOS VS FREQUÊNCIA MENSAL)
// ============================================================================

export function validarDataIso(dataIso?: string | null): boolean {
  if (!dataIso || typeof dataIso !== 'string') return false;
  const m = dataIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (ano < 2000 || ano > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
  const d = new Date(ano, mes - 1, dia, 12, 0, 0);
  return d.getFullYear() === ano && d.getMonth() === mes - 1 && d.getDate() === dia;
}

export function formatarDataIsoParaBr(dataIso?: string | null): string {
  if (!dataIso) return '';
  const m = String(dataIso).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const mBr = String(dataIso).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mBr) return `${mBr[1].padStart(2, '0')}/${mBr[2].padStart(2, '0')}/${mBr[3]}`;
  return String(dataIso);
}

export function normalizarDataParaIso(data?: string | Date | null): string | null {
  if (!data) return null;
  if (data instanceof Date) {
    if (isNaN(data.getTime())) return null;
    const y = data.getFullYear();
    const m = String(data.getMonth() + 1).padStart(2, '0');
    const d = String(data.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(data).trim();
  const mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (mIso) {
    const candidate = `${mIso[1]}-${mIso[2]}-${mIso[3]}`;
    return validarDataIso(candidate) ? candidate : null;
  }
  const mBr = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mBr) {
    const candidate = `${mBr[3]}-${mBr[2].padStart(2, '0')}-${mBr[1].padStart(2, '0')}`;
    return validarDataIso(candidate) ? candidate : null;
  }
  return null;
}

export function diasNoMesCalendario(ano: number, mes1a12: number): number {
  const m = Math.max(1, Math.min(12, Math.round(mes1a12)));
  if (m === 2) {
    const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
    return bissexto ? 29 : 28;
  }
  if (m === 4 || m === 6 || m === 9 || m === 11) return 30;
  return 31;
}

/**
 * Soma meses inteiros em aritmética pura de calendário (YYYY-MM-DD), preservando o dia-âncora
 * original (ex: dia 31 -> 28/29 fev -> 31 mar -> 30 abr -> 31 mai) sem deslocamento de fuso horário.
 */
export function adicionarMesesCalendarioIso(
  dataBaseIso: string,
  qtdMeses: number,
  diaAncora?: number | null
): string {
  const norm = normalizarDataParaIso(dataBaseIso) || obterHojeIso();
  const [y, m, d] = norm.split('-').map(Number);
  const diaAlvo = Math.max(1, Math.min(31, Math.round(diaAncora || d)));
  const totalMeses = (y * 12 + (m - 1)) + Math.round(qtdMeses);
  const novoAno = Math.floor(totalMeses / 12);
  const novoMes = ((totalMeses % 12) + 12) % 12 + 1;
  const maxDia = diasNoMesCalendario(novoAno, novoMes);
  const novoDia = Math.min(diaAlvo, maxDia);
  return `${String(novoAno).padStart(4, '0')}-${String(novoMes).padStart(2, '0')}-${String(novoDia).padStart(2, '0')}`;
}

export function somarDiasCorridosIso(dataBaseIso: string, diasCorridos: number): string {
  const norm = normalizarDataParaIso(dataBaseIso) || obterHojeIso();
  const [y, m, d] = norm.split('-').map(Number);
  const dtUtc = new Date(Date.UTC(y, m - 1, d + Math.round(diasCorridos)));
  const ry = dtUtc.getUTCFullYear();
  const rm = String(dtUtc.getUTCMonth() + 1).padStart(2, '0');
  const rd = String(dtUtc.getUTCDate()).padStart(2, '0');
  return `${ry}-${rm}-${rd}`;
}

/**
 * Desloca sábado/domingo para a próxima segunda-feira SOMENTE quando expressamente habilitado.
 */
export function deslocarParaProximoDiaUtilIso(dataIso: string): string {
  const norm = normalizarDataParaIso(dataIso) || obterHojeIso();
  const [y, m, d] = norm.split('-').map(Number);
  const diaSemana = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Dom, 6=Sáb
  if (diaSemana === 6) return somarDiasCorridosIso(norm, 2);
  if (diaSemana === 0) return somarDiasCorridosIso(norm, 1);
  return norm;
}

export function obterIntervaloDiasDaFrequencia(
  frequencia: FrequenciaParcelas = 'mensal',
  intervaloPersonalizado?: number | null
): number | null {
  switch (frequencia) {
    case 'semanal':
      return 7;
    case 'a_cada_10_dias':
      return 10;
    case 'quinzenal':
    case 'a_cada_15_dias':
      return 15;
    case 'a_cada_20_dias':
      return 20;
    case 'a_cada_30_dias':
      return 30;
    case 'personalizado_dias': {
      const n = Math.round(Number(intervaloPersonalizado || 0));
      return n > 0 ? Math.min(365, n) : 30;
    }
    default:
      return null;
  }
}

export const LABELS_FREQUENCIA_PARCELAS: Record<FrequenciaParcelas, string> = {
  unico: 'Pagamento único',
  mensal: 'Mensal (mesmo dia do mês)',
  semanal: 'Semanal (a cada 7 dias)',
  quinzenal: 'A cada 15 dias',
  a_cada_10_dias: 'A cada 10 dias',
  a_cada_15_dias: 'A cada 15 dias',
  a_cada_20_dias: 'A cada 20 dias',
  a_cada_30_dias: 'A cada 30 dias',
  personalizado_dias: 'Intervalo personalizado (em dias)',
  manual: 'Datas totalmente manuais',
};

export function somarFrequenciaIso(
  dataBaseIso: string,
  passos: number,
  frequencia: FrequenciaParcelas = 'mensal',
  diaFixo?: number | null,
  intervaloPersonalizado?: number | null,
  deslocarDiaUtil: boolean = false
): string {
  const norm = normalizarDataParaIso(dataBaseIso) || obterHojeIso();
  let resultado = norm;
  if (passos > 0) {
    const intervaloDias = obterIntervaloDiasDaFrequencia(frequencia, intervaloPersonalizado);
    if (intervaloDias !== null) {
      resultado = somarDiasCorridosIso(norm, passos * intervaloDias);
    } else if (frequencia === 'mensal') {
      const [, , d] = norm.split('-').map(Number);
      resultado = adicionarMesesCalendarioIso(norm, passos, diaFixo || d);
    }
  }
  return deslocarDiaUtil ? deslocarParaProximoDiaUtilIso(resultado) : resultado;
}

export function obterHojeIso(): string {
  try {
    const brt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(brt)) return brt;
  } catch (_) {
    // fallback local abaixo
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ============================================================================
// 4. NOMENCLATURA OFICIAL E ESTADOS POR MEIO DE PAGAMENTO
// ============================================================================

export const LABELS_MEIO_PAGAMENTO: Record<MeioPagamentoCanonico, string> = {
  pix: 'PIX',
  pix_parcelado: 'PIX Parcelado',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  boleto_parcelado: 'Boleto parcelado',
  dinheiro: 'Dinheiro',
  parceria: 'Parceria',
  financiamento_capim: 'Financiamento Capim',
};

export const LABELS_FINALIDADE: Record<FinalidadePagamento, string> = {
  entrada: 'Entrada',
  sinal: 'Sinal',
  complemento: 'Complemento',
  saldo: 'Saldo',
};

export const SITUACOES_POR_MEIO: Record<MeioPagamentoCanonico, SituacaoPagamentoCanonico[]> = {
  pix: ['a_vencer', 'recebido_parcialmente', 'recebido', 'vencido', 'cancelado'],
  pix_parcelado: ['a_vencer', 'recebido_parcialmente', 'recebido', 'vencido', 'cancelado'],
  boleto_parcelado: ['a_vencer', 'recebido_parcialmente', 'recebido', 'vencido', 'cancelado'],
  dinheiro: ['a_vencer', 'recebido_parcialmente', 'recebido', 'vencido', 'cancelado'],
  cartao_credito: ['aguardando_transacao', 'autorizado', 'liquidado_operadora', 'recusado', 'estornado'],
  cartao_debito: ['aguardando_transacao', 'autorizado', 'liquidado_operadora', 'recusado', 'estornado'],
  financiamento_capim: ['aguardando_aprovacao', 'aprovado', 'formalizado', 'repasse_recebido', 'recusado'],
  parceria: ['aguardando_formalizacao', 'formalizado', 'cumprido_parcialmente', 'cumprido'],
};

export const LABELS_SITUACAO: Record<SituacaoPagamentoCanonico, string> = {
  a_vencer: 'A vencer',
  recebido_parcialmente: 'Recebido parcialmente',
  recebido: 'Recebido',
  vencido: 'Vencido',
  cancelado: 'Cancelado',
  aguardando_transacao: 'Aguardando transação',
  autorizado: 'Autorizado',
  liquidado_operadora: 'Liquidado pela operadora',
  recusado: 'Recusado',
  estornado: 'Estornado',
  aguardando_aprovacao: 'Aguardando aprovação',
  aprovado: 'Aprovado',
  formalizado: 'Formalizado',
  repasse_recebido: 'Repasse recebido',
  aguardando_formalizacao: 'Aguardando formalização',
  cumprido_parcialmente: 'Cumprido parcialmente',
  cumprido: 'Cumprido',
};

export function obterSituacaoPadraoPorMeio(meio: MeioPagamentoCanonico): SituacaoPagamentoCanonico {
  switch (meio) {
    case 'cartao_credito':
    case 'cartao_debito':
      // Nunca marcar como autorizado ou quitado sem confirmação explícita!
      return 'aguardando_transacao';
    case 'financiamento_capim':
      return 'aguardando_aprovacao';
    case 'parceria':
      return 'aguardando_formalizacao';
    case 'pix':
    case 'pix_parcelado':
    case 'boleto_parcelado':
    case 'dinheiro':
    default:
      return 'a_vencer';
  }
}

export function obterLabelSituacao(situacao?: string | null): string {
  if (!situacao) return 'A vencer';
  const k = situacao as SituacaoPagamentoCanonico;
  return LABELS_SITUACAO[k] || situacao;
}

export function obterLabelMeio(meio: MeioPagamentoCanonico): string {
  return LABELS_MEIO_PAGAMENTO[meio] || meio;
}

export function isMeioCartao(meio: MeioPagamentoCanonico): boolean {
  return meio === 'cartao_credito' || meio === 'cartao_debito';
}

export function isMeioPix(meio: MeioPagamentoCanonico): boolean {
  return meio === 'pix' || meio === 'pix_parcelado';
}

export function isMeioComCronogramaParcelas(meio: MeioPagamentoCanonico): boolean {
  return meio === 'pix_parcelado' || meio === 'boleto_parcelado';
}

export function isMeioPagamentoDiretoClinica(meio: MeioPagamentoCanonico): boolean {
  return meio === 'pix' || meio === 'pix_parcelado' || meio === 'boleto_parcelado' || meio === 'dinheiro';
}

export function gerarIdEstavel(prefixo: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-5);
  return `${prefixo}_${ts}_${rand}`;
}

// ============================================================================
// 5. CONSTRUTOR DE FORMAS E RECALCULO DE PARCELAS
// ============================================================================

export interface OpcoesGerarParcelas {
  /** Preserva datas já editadas manualmente (padrão: true) */
  preservarManuais?: boolean;
  /** Força recálculo de datas automáticas (padrão: false, usa data existente quando válida) */
  recalcularDatasAutomaticas?: boolean;
  /** Data da entrada quando `referenciaDataVencimento === 'data_entrada'` */
  dataEntradaReferenciaIso?: string | null;
}

export function gerarParcelasForma(
  forma: Pick<
    FormaPagamentoComposicao,
    | 'id'
    | 'obrigacaoId'
    | 'meio'
    | 'valorCentavos'
    | 'quantidadeParcelas'
    | 'dataPrevista'
    | 'prazoTipo'
    | 'prazoDiasCorridos'
    | 'frequencia'
    | 'referenciaDataVencimento'
    | 'intervaloDiasPersonalizado'
    | 'deslocarParaDiaUtil'
    | 'diaVencimento'
    | 'situacao'
    | 'valorRecebidoCentavos'
    | 'dataRecebimento'
    | 'contaFinanceiraId'
    | 'contaFinanceiraNome'
  >,
  parcelasExistentes?: ParcelaComposicao[],
  opcoes?: OpcoesGerarParcelas
): ParcelaComposicao[] {
  const maxParcelas = forma.meio === 'cartao_credito' ? 24 : forma.meio === 'cartao_debito' || forma.meio === 'pix' || forma.meio === 'dinheiro' || forma.meio === 'parceria' ? 1 : 60;
  const qtd = Math.max(1, Math.min(maxParcelas, Math.round(forma.quantidadeParcelas || 1)));
  const valoresCentavos = distribuirParcelasCentavos(forma.valorCentavos, qtd);
  const freq: FrequenciaParcelas = forma.frequencia || (qtd > 1 ? 'mensal' : 'unico');
  const preservarManuais = opcoes?.preservarManuais !== false;
  const recalcularDatasAutomaticas = Boolean(opcoes?.recalcularDatasAutomaticas);
  const deslocarDiaUtil = Boolean(forma.deslocarParaDiaUtil);

  const usarRefEntrada =
    forma.referenciaDataVencimento === 'data_entrada' &&
    Boolean(normalizarDataParaIso(opcoes?.dataEntradaReferenciaIso || forma.dataPrevista));

  let baseData = normalizarDataParaIso(
    usarRefEntrada ? (opcoes?.dataEntradaReferenciaIso || forma.dataPrevista) : forma.dataPrevista
  ) || obterHojeIso();
  if (forma.prazoTipo === 'dias_corridos' && forma.prazoDiasCorridos && forma.prazoDiasCorridos > 0 && !forma.dataPrevista) {
    baseData = somarDiasCorridosIso(obterHojeIso(), forma.prazoDiasCorridos);
  }

  const diaAncora = forma.diaVencimento || Number(baseData.split('-')[2]) || null;

  return valoresCentavos.map((valCent, idx) => {
    const numero = idx + 1;
    const existente = parcelasExistentes?.[idx];
    const parcelaId = existente?.id || `${forma.id}-p${numero}`;
    const obrigacaoId = existente?.obrigacaoId || `${forma.obrigacaoId}-p${numero}`;

    const situacaoValida =
      existente?.situacao && SITUACOES_POR_MEIO[forma.meio].includes(existente.situacao)
        ? existente.situacao
        : forma.situacao;

    const parcelaJaRecebida =
      situacaoValida === 'recebido' ||
      situacaoValida === 'liquidado_operadora' ||
      situacaoValida === 'repasse_recebido';

    // Calcula data automática de referência para esta parcela
    let dataAuto: string | null = null;
    if (isMeioCartao(forma.meio)) {
      dataAuto = null; // Cartão segue fatura do cartão
    } else if (qtd === 1) {
      if (forma.prazoTipo === 'dias_corridos' && forma.prazoDiasCorridos && forma.prazoDiasCorridos > 0) {
        dataAuto = somarDiasCorridosIso(normalizarDataParaIso(forma.dataPrevista) || obterHojeIso(), forma.prazoDiasCorridos);
      } else if (usarRefEntrada && freq !== 'unico' && freq !== 'manual') {
        dataAuto = somarFrequenciaIso(baseData, 1, freq, diaAncora, forma.intervaloDiasPersonalizado, deslocarDiaUtil);
      } else {
        dataAuto = deslocarDiaUtil ? deslocarParaProximoDiaUtilIso(baseData) : baseData;
      }
    } else if (freq === 'manual') {
      dataAuto = existente?.dataVencimento && validarDataIso(existente.dataVencimento)
        ? existente.dataVencimento
        : somarFrequenciaIso(baseData, usarRefEntrada ? idx + 1 : idx, 'mensal', diaAncora, null, deslocarDiaUtil);
    } else {
      const passos = usarRefEntrada ? idx + 1 : idx;
      dataAuto = somarFrequenciaIso(baseData, passos, freq, diaAncora, forma.intervaloDiasPersonalizado, deslocarDiaUtil);
    }

    let dataVenc: string | null = dataAuto;
    let dataEditadaManualmente = Boolean(existente?.dataEditadaManualmente);

    if (isMeioCartao(forma.meio)) {
      dataVenc = null;
      dataEditadaManualmente = false;
    } else if (parcelaJaRecebida && existente?.dataVencimento && validarDataIso(existente.dataVencimento)) {
      // NUNCA alterar automaticamente vencimentos de parcelas já recebidas!
      dataVenc = existente.dataVencimento;
    } else if (preservarManuais && dataEditadaManualmente && existente?.dataVencimento && validarDataIso(existente.dataVencimento)) {
      // Preserva datas editadas manualmente pelo usuário
      dataVenc = existente.dataVencimento;
    } else if (!recalcularDatasAutomaticas && existente?.dataVencimento && validarDataIso(existente.dataVencimento)) {
      dataVenc = existente.dataVencimento;
    } else {
      dataVenc = dataAuto;
      dataEditadaManualmente = freq === 'manual' ? Boolean(existente?.dataEditadaManualmente) : false;
    }

    const valorRecParc =
      existente?.valorRecebidoCentavos !== undefined
        ? existente.valorRecebidoCentavos
        : qtd === 1
          ? (situacaoValida === 'recebido' ? valCent : forma.valorRecebidoCentavos)
          : situacaoValida === 'recebido'
            ? valCent
            : undefined;

    return {
      id: parcelaId,
      obrigacaoId,
      numero,
      totalParcelas: qtd,
      valorCentavos: valCent,
      valor: centavosParaReais(valCent),
      dataVencimento: dataVenc,
      situacao: situacaoValida,
      valorRecebidoCentavos: valorRecParc,
      dataRecebimento:
        existente?.dataRecebimento ??
        (qtd === 1 && situacaoValida === 'recebido' ? (forma.dataRecebimento || obterHojeIso()) : null),
      dataEditadaManualmente,
      dataAutomaticaOriginal: dataAuto,
      contaFinanceiraId: existente?.contaFinanceiraId ?? forma.contaFinanceiraId ?? null,
      contaFinanceiraNome: existente?.contaFinanceiraNome ?? forma.contaFinanceiraNome ?? null,
    };
  });
}

/**
 * Recalcula TODAS as datas de vencimento das parcelas ainda NÃO recebidas,
 * removendo a marcação de edição manual nas parcelas pendentes e preservando parcelas já recebidas.
 */
export function recalcularTodasDatasForma(
  forma: FormaPagamentoComposicao,
  dataEntradaReferenciaIso?: string | null
): FormaPagamentoComposicao {
  const parcelasSemFlagManualEmPendentes = (forma.parcelas || []).map((p) =>
    p.situacao === 'recebido' ? p : { ...p, dataEditadaManualmente: false }
  );
  const novasParcelas = gerarParcelasForma(forma, parcelasSemFlagManualEmPendentes, {
    preservarManuais: false,
    recalcularDatasAutomaticas: true,
    dataEntradaReferenciaIso,
  });
  return {
    ...forma,
    parcelas: novasParcelas,
  };
}

/**
 * Recalcula SOMENTE as datas posteriores a uma parcela alterada (`indiceBase`),
 * mediante escolha explícita do usuário, preservando parcelas anteriores e já recebidas.
 */
export function recalcularDatasPosterioresForma(
  forma: FormaPagamentoComposicao,
  indiceBase: number
): FormaPagamentoComposicao {
  const parcelasAtuais = forma.parcelas || [];
  if (indiceBase < 0 || indiceBase >= parcelasAtuais.length) return forma;
  const dataAncoraBase = normalizarDataParaIso(parcelasAtuais[indiceBase]?.dataVencimento);
  if (!dataAncoraBase) return forma;

  const freq: FrequenciaParcelas =
    forma.frequencia && forma.frequencia !== 'manual' && forma.frequencia !== 'unico'
      ? forma.frequencia
      : 'mensal';
  const diaAncora = Number(dataAncoraBase.split('-')[2]) || forma.diaVencimento || null;
  const deslocarDiaUtil = Boolean(forma.deslocarParaDiaUtil);

  const novasParcelas = parcelasAtuais.map((p, idx) => {
    if (idx <= indiceBase) return p;
    if (p.situacao === 'recebido' || p.situacao === 'liquidado_operadora' || p.situacao === 'repasse_recebido') {
      return p;
    }
    const passos = idx - indiceBase;
    const novaData = somarFrequenciaIso(
      dataAncoraBase,
      passos,
      freq,
      diaAncora,
      forma.intervaloDiasPersonalizado,
      deslocarDiaUtil
    );
    return {
      ...p,
      dataVencimento: novaData,
      dataAutomaticaOriginal: novaData,
      dataEditadaManualmente: false,
    };
  });

  return {
    ...forma,
    parcelas: novasParcelas,
  };
}

/**
 * Restaura todas as datas automáticas das parcelas ainda não recebidas de uma forma.
 */
export function restaurarDatasAutomaticasForma(
  forma: FormaPagamentoComposicao,
  dataEntradaReferenciaIso?: string | null
): FormaPagamentoComposicao {
  const freqEfetiva: FrequenciaParcelas =
    forma.frequencia === 'manual' ? (forma.quantidadeParcelas > 1 ? 'mensal' : 'unico') : (forma.frequencia || 'mensal');
  return recalcularTodasDatasForma({ ...forma, frequencia: freqEfetiva }, dataEntradaReferenciaIso);
}

export interface ValidacaoCronogramaDatas {
  temAvisos: boolean;
  datasDuplicadas: string[];
  foraDeOrdem: Array<{ parcelaAnterior: number; parcelaAtual: number; dataAnterior: string; dataAtual: string }>;
  avisos: string[];
}

/**
 * Detecta vencimentos duplicados ou fora da ordem cronológica no cronograma de parcelas.
 */
export function validarCronogramaDatasForma(forma: FormaPagamentoComposicao): ValidacaoCronogramaDatas {
  const datasDuplicadas: string[] = [];
  const foraDeOrdem: ValidacaoCronogramaDatas['foraDeOrdem'] = [];
  const avisos: string[] = [];

  if (isMeioCartao(forma.meio) || forma.meio === 'parceria' || forma.meio === 'financiamento_capim') {
    return { temAvisos: false, datasDuplicadas, foraDeOrdem, avisos };
  }

  const parcelas = forma.parcelas || [];
  const vistas = new Map<string, number>();

  for (let i = 0; i < parcelas.length; i++) {
    const atual = parcelas[i];
    const dt = normalizarDataParaIso(atual.dataVencimento);
    if (!dt) continue;

    if (vistas.has(dt)) {
      if (!datasDuplicadas.includes(dt)) datasDuplicadas.push(dt);
      avisos.push(
        `Vencimento duplicado em ${formatarDataIsoParaBr(dt)} (parcelas ${vistas.get(dt)} e ${atual.numero}).`
      );
    } else {
      vistas.set(dt, atual.numero);
    }

    if (i > 0) {
      const anterior = parcelas[i - 1];
      const dtAnt = normalizarDataParaIso(anterior.dataVencimento);
      if (dtAnt && dt < dtAnt) {
        foraDeOrdem.push({
          parcelaAnterior: anterior.numero,
          parcelaAtual: atual.numero,
          dataAnterior: dtAnt,
          dataAtual: dt,
        });
        avisos.push(
          `Parcela ${atual.numero} (${formatarDataIsoParaBr(dt)}) está anterior à parcela ${anterior.numero} (${formatarDataIsoParaBr(dtAnt)}).`
        );
      }
    }
  }

  return {
    temAvisos: avisos.length > 0,
    datasDuplicadas,
    foraDeOrdem,
    avisos,
  };
}

/**
 * Aplica os padrões obrigatórios quando uma forma de pagamento é identificada como ENTRADA:
 * - Status: Recebido / Quitado (para meios diretos)
 * - Data de recebimento: data atual (BRT)
 * - Valor recebido: valor integral informado na entrada
 * - Conta de recebimento: conta padrão configurada para a modalidade, quando existente (NUNCA inventa conta!)
 * - Permanece 100% editável antes da confirmação financeira efetiva (`confirmadoFinanceiramente = false`).
 */
export function aplicarPadraoEntradaQuitada(
  forma: FormaPagamentoComposicao,
  opcoes?: {
    contaPadraoId?: string | null;
    contaPadraoNome?: string | null;
    dataHojeIso?: string;
  }
): FormaPagamentoComposicao {
  if (!isMeioPagamentoDiretoClinica(forma.meio)) {
    return { ...forma, finalidade: 'entrada' };
  }
  const hoje = opcoes?.dataHojeIso || obterHojeIso();
  const contaId = opcoes?.contaPadraoId ?? forma.contaFinanceiraId ?? null;
  const contaNome = opcoes?.contaPadraoNome ?? forma.contaFinanceiraNome ?? null;
  const atualizada: FormaPagamentoComposicao = {
    ...forma,
    finalidade: 'entrada',
    situacao: 'recebido',
    dataPrevista: forma.dataPrevista || hoje,
    dataRecebimento: forma.dataRecebimento || hoje,
    valorRecebidoCentavos: forma.valorCentavos,
    contaFinanceiraId: contaId,
    contaFinanceiraNome: contaNome,
    confirmadoFinanceiramente: Boolean(forma.confirmadoFinanceiramente),
  };
  atualizada.parcelas = (atualizada.parcelas || []).map((p, idx) =>
    idx === 0 && atualizada.quantidadeParcelas === 1
      ? {
          ...p,
          situacao: 'recebido',
          valorRecebidoCentavos: p.valorCentavos,
          dataRecebimento: atualizada.dataRecebimento || hoje,
          contaFinanceiraId: contaId,
          contaFinanceiraNome: contaNome,
        }
      : p
  );
  return atualizada;
}

export function criarFormaPagamento(params: {
  meio: MeioPagamentoCanonico;
  valorCentavos: number;
  finalidade?: FinalidadePagamento | null;
  modoValor?: ModoValorForma;
  quantidadeParcelas?: number;
  dataPrevista?: string | null;
  dataRecebimento?: string | null;
  contaFinanceiraId?: string | null;
  contaFinanceiraNome?: string | null;
  confirmadoFinanceiramente?: boolean;
  prazoTipo?: TipoPrazoPagamento | null;
  prazoDiasCorridos?: number | null;
  frequencia?: FrequenciaParcelas | null;
  referenciaDataVencimento?: ReferenciaDataVencimento | null;
  intervaloDiasPersonalizado?: number | null;
  deslocarParaDiaUtil?: boolean;
  diaVencimento?: number | null;
  situacao?: SituacaoPagamentoCanonico;
  valorRecebidoCentavos?: number;
  transacaoConfirmada?: boolean;
  nsu?: string | null;
  codigoAutorizacao?: string | null;
  previsaoLiquidacao?: string | null;
  parceiroId?: string | null;
  parceiroIdentificacao?: string | null;
  descricaoAcordo?: string | null;
  prazoCumprimento?: string | null;
  condicoesContratadas?: string | null;
  previsaoRepasse?: string | null;
  repasseRecebidoCentavos?: number | null;
  observacoes?: string | null;
  _interno?: DadosInternosForma | null;
  id?: string;
  obrigacaoId?: string;
  dataEntradaReferenciaIso?: string | null;
}): FormaPagamentoComposicao {
  const id = params.id || gerarIdEstavel('fp');
  const obrigacaoId = params.obrigacaoId || `obr_${id}`;
  const valorCentavos = Math.max(0, Math.round(params.valorCentavos));
  const maxParcelas =
    params.meio === 'cartao_credito'
      ? 24
      : params.meio === 'cartao_debito' || params.meio === 'pix' || params.meio === 'dinheiro' || params.meio === 'parceria'
        ? 1
        : 60;
  const quantidadeParcelas = Math.max(1, Math.min(maxParcelas, Math.round(params.quantidadeParcelas || 1)));

  const isEntradaDireta = params.finalidade === 'entrada' && isMeioPagamentoDiretoClinica(params.meio);
  let situacao =
    params.situacao || (isEntradaDireta ? 'recebido' : obterSituacaoPadraoPorMeio(params.meio));
  if (!SITUACOES_POR_MEIO[params.meio].includes(situacao)) {
    situacao = isEntradaDireta ? 'recebido' : obterSituacaoPadraoPorMeio(params.meio);
  }
  // Cartão só pode ser 'autorizado' se houver confirmação expressa da transação
  if (isMeioCartao(params.meio) && situacao === 'autorizado' && params.transacaoConfirmada === false) {
    situacao = 'aguardando_transacao';
  }
  const transacaoConfirmada = isMeioCartao(params.meio)
    ? Boolean(
        params.transacaoConfirmada ||
          situacao === 'autorizado' ||
          situacao === 'liquidado_operadora' ||
          params.nsu ||
          params.codigoAutorizacao
      )
    : undefined;

  const hojeIso = obterHojeIso();
  const dataPrevista =
    params.dataPrevista !== undefined
      ? normalizarDataParaIso(params.dataPrevista)
      : params.meio === 'parceria' || params.meio === 'financiamento_capim'
        ? null
        : hojeIso;

  const dataRecebimento =
    params.dataRecebimento !== undefined
      ? normalizarDataParaIso(params.dataRecebimento)
      : situacao === 'recebido'
        ? hojeIso
        : null;

  const valorRecebidoCentavos =
    params.valorRecebidoCentavos !== undefined
      ? params.valorRecebidoCentavos
      : situacao === 'recebido'
        ? valorCentavos
        : undefined;

  const frequencia: FrequenciaParcelas =
    params.frequencia || (quantidadeParcelas > 1 ? 'mensal' : 'unico');

  const formaBase: FormaPagamentoComposicao = {
    id,
    obrigacaoId,
    meio: params.meio,
    finalidade: params.finalidade ?? null,
    modoValor: params.modoValor,
    valorCentavos,
    valor: centavosParaReais(valorCentavos),
    situacao,
    valorRecebidoCentavos,
    dataRecebimento,
    contaFinanceiraId: params.contaFinanceiraId ?? null,
    contaFinanceiraNome: params.contaFinanceiraNome ?? null,
    confirmadoFinanceiramente: Boolean(params.confirmadoFinanceiramente),
    dataPrevista,
    prazoTipo: params.prazoTipo ?? (quantidadeParcelas > 1 ? 'mensal' : 'data_fixa'),
    prazoDiasCorridos: params.prazoDiasCorridos ?? null,
    frequencia,
    referenciaDataVencimento: params.referenciaDataVencimento ?? 'primeira_parcela',
    intervaloDiasPersonalizado: params.intervaloDiasPersonalizado ?? null,
    deslocarParaDiaUtil: Boolean(params.deslocarParaDiaUtil),
    diaVencimento: params.diaVencimento ?? (dataPrevista ? Number(dataPrevista.split('-')[2]) : null),
    quantidadeParcelas,
    parcelas: [],
    transacaoConfirmada,
    nsu: params.nsu ?? null,
    codigoAutorizacao: params.codigoAutorizacao ?? null,
    dataTransacaoEfetiva: transacaoConfirmada ? dataPrevista : null,
    previsaoLiquidacao: normalizarDataParaIso(params.previsaoLiquidacao),
    parceiroId: params.parceiroId ?? null,
    parceiroIdentificacao: params.parceiroIdentificacao ?? null,
    descricaoAcordo: params.descricaoAcordo ?? null,
    prazoCumprimento: params.prazoCumprimento ?? null,
    condicoesContratadas: params.condicoesContratadas ?? null,
    formalizadoEm: situacao === 'formalizado' || situacao === 'repasse_recebido' ? hojeIso : null,
    previsaoRepasse: normalizarDataParaIso(params.previsaoRepasse),
    repasseRecebidoCentavos: params.repasseRecebidoCentavos ?? null,
    dataRepasseRecebido: situacao === 'repasse_recebido' ? hojeIso : null,
    observacoes: params.observacoes ?? null,
    _interno: params._interno ?? null,
  };

  formaBase.parcelas = gerarParcelasForma(formaBase, undefined, {
    dataEntradaReferenciaIso: params.dataEntradaReferenciaIso,
  });
  return formaBase;
}

export function recalcularPropostaComercial(proposta: PropostaComercialCanonica): PropostaComercialCanonica {
  const valorBaseCentavos = Math.max(0, Math.round(proposta.valorBaseCentavos));
  const descontoCentavos = Math.max(0, Math.min(valorBaseCentavos, Math.round(proposta.descontoCentavos || 0)));
  const acrescimoCentavos = Math.max(0, Math.round(proposta.acrescimoCentavos || 0));
  const valorFinalCentavos = Math.max(0, valorBaseCentavos - descontoCentavos + acrescimoCentavos);

  const formasNormalizadas = (proposta.formas || []).map((f) => {
    const vCent = Math.max(0, Math.round(f.valorCentavos));
    const maxP =
      f.meio === 'cartao_credito'
        ? 24
        : f.meio === 'cartao_debito' || f.meio === 'pix' || f.meio === 'dinheiro' || f.meio === 'parceria'
          ? 1
          : 60;
    const qtd = Math.max(1, Math.min(maxP, Math.round(f.quantidadeParcelas || 1)));

    // Preserva cronograma editado se a soma das parcelas já fecha exatamente com vCent
    let parcelas = f.parcelas || [];
    const somaParcelasAtual = parcelas.reduce((acc, p) => acc + Math.round(p.valorCentavos || 0), 0);
    if (parcelas.length !== qtd || somaParcelasAtual !== vCent) {
      parcelas = gerarParcelasForma({ ...f, valorCentavos: vCent, quantidadeParcelas: qtd }, parcelas);
    } else {
      parcelas = parcelas.map((p, idx) => ({
        ...p,
        numero: idx + 1,
        totalParcelas: qtd,
        valor: centavosParaReais(p.valorCentavos),
      }));
    }

    return {
      ...f,
      valorCentavos: vCent,
      valor: centavosParaReais(vCent),
      quantidadeParcelas: qtd,
      parcelas,
    };
  });

  return {
    ...proposta,
    valorBaseCentavos,
    descontoCentavos,
    acrescimoCentavos,
    valorFinalCentavos,
    valorBase: centavosParaReais(valorBaseCentavos),
    desconto: centavosParaReais(descontoCentavos),
    acrescimo: centavosParaReais(acrescimoCentavos),
    valorFinal: centavosParaReais(valorFinalCentavos),
    formas: formasNormalizadas,
  };
}

/**
 * HIERARQUIA FINANCEIRA OFICIAL DO ORÇAMENTO (NÍVEIS 1, 2 e 3):
 * 1. Subtotal dos procedimentos
 * 2. Desconto ou ajuste geral do orçamento
 * 3. Valor final do orçamento = max(0, subtotal - descontoGeral + acrescimoGeral)
 */
export function calcularHierarquiaOrcamento(params: {
  itens: Array<{ nome?: string; quantidade?: number; valor?: number; valorUnitario?: number; valorTotal?: number }>;
  descontoGeralCentavos?: number;
  acrescimoGeralCentavos?: number;
  modoProcedimentos?: 'cumulativo' | 'alternativas';
}): HierarquiaOrcamentoCentavos {
  const modo = params.modoProcedimentos || 'cumulativo';
  const subtotalProcedimentosCentavos = calcularSubtotalItensCentavos(params.itens, modo);
  const descontoGeralCentavos = Math.max(
    0,
    Math.min(subtotalProcedimentosCentavos, Math.round(params.descontoGeralCentavos || 0))
  );
  const acrescimoGeralCentavos = Math.max(0, Math.round(params.acrescimoGeralCentavos || 0));
  const valorFinalOrcamentoCentavos =
    modo === 'alternativas'
      ? 0
      : Math.max(0, subtotalProcedimentosCentavos - descontoGeralCentavos + acrescimoGeralCentavos);

  return {
    subtotalProcedimentosCentavos,
    descontoGeralCentavos,
    acrescimoGeralCentavos,
    valorFinalOrcamentoCentavos,
    subtotalProcedimentos: centavosParaReais(subtotalProcedimentosCentavos),
    descontoGeral: centavosParaReais(descontoGeralCentavos),
    acrescimoGeral: centavosParaReais(acrescimoGeralCentavos),
    valorFinalOrcamento: centavosParaReais(valorFinalOrcamentoCentavos),
  };
}

/**
 * Avalia se o desconto específico da proposta é elevado (>= 30% do valor do orçamento),
 * exigindo confirmação explícita antes de salvar/publicar/aprovar.
 */
export function avaliarDescontoElevado(
  valorBaseCentavos: number,
  descontoCentavos: number,
  limitePercentual = LIMITE_DESCONTO_ELEVADO_PERCENTUAL
): AvaliacaoDescontoElevado {
  const base = Math.max(0, Math.round(valorBaseCentavos || 0));
  const desc = Math.max(0, Math.round(descontoCentavos || 0));
  const percentualDesconto = base > 0 ? Number(((desc / base) * 100).toFixed(2)) : 0;
  const descontoElevado = base > 0 && desc > 0 && percentualDesconto >= limitePercentual;
  return {
    descontoElevado,
    exigeConfirmacao: descontoElevado,
    descontoCentavos: desc,
    valorBaseCentavos: base,
    percentualDesconto,
    limitePercentual,
  };
}

/**
 * Indica se uma forma de pagamento já possui recebimento/autorização confirmada
 * e portanto não deve ter seu valor alterado automaticamente pela redistribuição.
 */
export function isFormaPagamentoProtegida(forma: FormaPagamentoComposicao): boolean {
  if (
    forma.situacao === 'recebido' ||
    forma.situacao === 'recebido_parcialmente' ||
    forma.situacao === 'autorizado' ||
    forma.situacao === 'liquidado_operadora' ||
    forma.situacao === 'repasse_recebido' ||
    forma.situacao === 'cumprido' ||
    forma.situacao === 'cumprido_parcialmente'
  ) {
    return true;
  }
  if (isMeioCartao(forma.meio) && forma.transacaoConfirmada) {
    return true;
  }
  if (
    Array.isArray(forma.parcelas) &&
    forma.parcelas.some(
      (p) =>
        p.situacao === 'recebido' ||
        p.situacao === 'recebido_parcialmente' ||
        p.situacao === 'autorizado' ||
        p.situacao === 'liquidado_operadora'
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Indica se a forma deve ter seus campos travados para edição pelo usuário na UI.
 * Importante: uma entrada marcada como "Recebido" no rascunho de orçamento (pré-aprovação,
 * `confirmadoFinanceiramente !== true`) PERMANECE 100% editável pelo usuário antes da
 * confirmação financeira efetiva!
 */
export function isFormaPagamentoBloqueadaEdicao(
  forma: FormaPagamentoComposicao,
  propostaAprovada: boolean = false
): boolean {
  if (propostaAprovada) return true;
  if (forma.confirmadoFinanceiramente === true) return true;
  if (
    forma.situacao === 'liquidado_operadora' ||
    forma.situacao === 'repasse_recebido' ||
    forma.situacao === 'estornado'
  ) {
    return true;
  }
  return false;
}

/**
 * Retorna se a forma está configurada em modo automático de absorção de saldo restante.
 */
export function isFormaModoAutomatico(
  forma: FormaPagamentoComposicao,
  proposta?: PropostaComercialCanonica
): boolean {
  if (isFormaPagamentoProtegida(forma)) return false;
  if (forma.modoValor === 'manual') return false;
  if (forma.modoValor === 'automatico') return true;
  if (proposta) {
    const temAlgumModoExplicito = (proposta.formas || []).some((f) => f.modoValor !== undefined);
    if (temAlgumModoExplicito) return false;
    return obterFormaSaldoId(proposta) === forma.id;
  }
  return false;
}

/**
 * Retorna o ID da forma de pagamento responsável por absorver automaticamente o saldo restante.
 * Padrão: a última forma em modo automático (ou última editável em propostas legadas).
 */
export function obterFormaSaldoId(proposta: PropostaComercialCanonica): string | null {
  const formas = proposta.formas || [];
  if (formas.length === 0) return null;

  const automaticas = formas.filter(
    (f) => f.modoValor === 'automatico' && !isFormaPagamentoProtegida(f)
  );
  if (automaticas.length > 0) {
    if (proposta.formaSaldoId && automaticas.some((f) => f.id === proposta.formaSaldoId)) {
      return proposta.formaSaldoId;
    }
    return automaticas[automaticas.length - 1].id;
  }

  const temAlgumModoExplicito = formas.some((f) => f.modoValor !== undefined);
  if (temAlgumModoExplicito) {
    // Todas estão em modo manual ou protegidas -> nenhuma absorve saldo silenciosamente!
    return null;
  }

  if (proposta.formaSaldoId) {
    const escolhida = formas.find((f) => f.id === proposta.formaSaldoId);
    if (escolhida && !isFormaPagamentoProtegida(escolhida)) {
      return escolhida.id;
    }
  }

  for (let i = formas.length - 1; i >= 0; i--) {
    if (!isFormaPagamentoProtegida(formas[i])) {
      return formas[i].id;
    }
  }
  return null;
}

export interface ResumoDistribuicaoProposta {
  valorFinalCentavos: number;
  totalDistribuidoCentavos: number;
  saldoRestanteCentavos: number;
  excedenteCentavos: number;
  valorEntradaCentavos: number;
  totalRecebidoCentavos: number;
  totalAReceberCentavos: number;
  saldoDiretoClinicaCentavos: number;
  completa: boolean;
}

/**
 * Calcula todos os indicadores permanentes da barra de composição financeira em centavos exatos.
 */
export function calcularResumoDistribuicaoProposta(
  proposta: PropostaComercialCanonica
): ResumoDistribuicaoProposta {
  const valorFinalCentavos = Math.max(0, Math.round(proposta.valorFinalCentavos || 0));
  const formas = proposta.formas || [];
  let totalDistribuidoCentavos = 0;
  let valorEntradaCentavos = 0;

  for (const f of formas) {
    const v = Math.max(0, Math.round(f.valorCentavos || 0));
    totalDistribuidoCentavos += v;
    if (f.finalidade === 'entrada' || f.finalidade === 'sinal') {
      valorEntradaCentavos += v;
    }
  }

  const diff = valorFinalCentavos - totalDistribuidoCentavos;
  const saldoRestanteCentavos = diff > 0 ? diff : 0;
  const excedenteCentavos = diff < 0 ? Math.abs(diff) : 0;

  const resumo = gerarResumoFinanceiroContratual(proposta);
  const totalRecebidoCentavos = resumo.valorRecebidoEfetivoCentavos;
  const totalAReceberCentavos =
    resumo.saldoDiretoClinicaCentavos +
    resumo.valorAReceberOperadorasCentavos +
    resumo.valorAReceberFinanceirasCentavos +
    resumo.valorAguardandoCartaoCentavos;

  return {
    valorFinalCentavos,
    totalDistribuidoCentavos,
    saldoRestanteCentavos,
    excedenteCentavos,
    valorEntradaCentavos,
    totalRecebidoCentavos,
    totalAReceberCentavos,
    saldoDiretoClinicaCentavos: resumo.saldoDiretoClinicaCentavos,
    completa: valorFinalCentavos > 0 && diff === 0 && formas.length > 0 && formas.every((f) => f.valorCentavos > 0),
  };
}

/**
 * Gera automaticamente título canônico coerente com os meios de pagamento ativos da proposta.
 * Preserva prefixo "Opção N: " caso já exista no título atual.
 */
export function gerarTituloAutomaticoProposta(
  proposta: PropostaComercialCanonica,
  opcoes?: { prefixoOpcao?: string | null }
): string {
  const prefixoExistente = proposta.titulo?.match(/^(Op[cç][aã]o\s+\d+\s*:\s*)/i)?.[1] || '';
  const prefixo = opcoes?.prefixoOpcao !== undefined ? (opcoes.prefixoOpcao || '') : prefixoExistente;

  const formas = proposta.formas || [];
  const ativas = formas.filter((f) => Math.round(f.valorCentavos || 0) > 0);
  const lista = ativas.length > 0 ? ativas : formas;
  if (lista.length === 0) return `${prefixo}Condição de pagamento`;

  if (lista.length === 1) {
    const f = lista[0];
    const qtd = Math.max(1, Math.round(f.quantidadeParcelas || 1));
    switch (f.meio) {
      case 'pix': {
        if (proposta.descontoCentavos > 0 && proposta.valorBaseCentavos > 0) {
          const perc = ((proposta.descontoCentavos / proposta.valorBaseCentavos) * 100).toFixed(0);
          return `${prefixo}PIX à vista (${perc}% de desconto)`;
        }
        return `${prefixo}PIX à vista`;
      }
      case 'cartao_credito':
        return qtd > 1
          ? `${prefixo}Cartão de crédito em ${qtd}x`
          : `${prefixo}Cartão de crédito à vista`;
      case 'cartao_debito':
        return `${prefixo}Cartão de débito`;
      case 'pix_parcelado':
        return `${prefixo}PIX Parcelado em ${qtd}x`;
      case 'boleto_parcelado':
        return `${prefixo}Boleto parcelado em ${qtd}x`;
      case 'dinheiro':
        return `${prefixo}Dinheiro à vista`;
      case 'parceria':
        return `${prefixo}Parceria`;
      case 'financiamento_capim':
        return `${prefixo}Financiamento Capim`;
      default:
        return `${prefixo}${obterLabelMeio(f.meio)}`;
    }
  }

  const partes: string[] = [];
  for (const f of lista) {
    const qtd = Math.max(1, Math.round(f.quantidadeParcelas || 1));
    let label = obterLabelMeio(f.meio);
    if (f.meio === 'cartao_credito' && qtd > 1) {
      label = `Cartão de crédito (${qtd}x)`;
    } else if ((f.meio === 'pix_parcelado' || f.meio === 'boleto_parcelado') && qtd > 1) {
      label = `${obterLabelMeio(f.meio)} (${qtd}x)`;
    }
    if (partes[partes.length - 1] !== label) {
      partes.push(label);
    }
  }
  return `${prefixo}${partes.join(' + ')}`;
}

/**
 * Atualiza o título automaticamente quando a proposta não foi aprovada nem editada manualmente.
 */
export function atualizarTituloAutomaticoSeElegivel(
  proposta: PropostaComercialCanonica
): PropostaComercialCanonica {
  if (proposta.aprovada || proposta.tituloEditadoManualmente) {
    return proposta;
  }
  const novoTitulo = gerarTituloAutomaticoProposta(proposta);
  if (novoTitulo === proposta.titulo) return proposta;
  return { ...proposta, titulo: novoTitulo };
}

/**
 * Detecta contradição direta entre o título da proposta e os meios de pagamento configurados.
 * Ex.: Bloqueia uma proposta intitulada "PIX à vista" quando o pagamento é exclusivamente Cartão de crédito.
 */
export function detectarInconsistenciaTituloMeios(proposta: PropostaComercialCanonica): string | null {
  const titulo = (proposta.titulo || '').trim();
  if (!titulo) return null;
  const formas = proposta.formas || [];
  if (formas.length === 0) return null;

  const ativas = formas.filter((f) => Math.round(f.valorCentavos || 0) > 0);
  const lista = ativas.length > 0 ? ativas : formas;
  const meios = new Set<MeioPagamentoCanonico>(lista.map((f) => f.meio));

  const norm = titulo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\bpix\b/.test(norm) && !meios.has('pix') && !meios.has('pix_parcelado')) {
    return `O título "${titulo}" menciona PIX, mas nenhum pagamento via PIX está configurado nesta proposta.`;
  }
  if (/\b(cartao|credito|debito)\b/.test(norm) && !meios.has('cartao_credito') && !meios.has('cartao_debito')) {
    return `O título "${titulo}" menciona Cartão, mas nenhum pagamento em cartão está configurado nesta proposta.`;
  }
  if (/\bboleto\b/.test(norm) && !meios.has('boleto_parcelado')) {
    return `O título "${titulo}" menciona Boleto, mas nenhum pagamento em boleto está configurado nesta proposta.`;
  }
  if (/\bdinheiro\b/.test(norm) && !meios.has('dinheiro')) {
    return `O título "${titulo}" menciona Dinheiro, mas nenhum pagamento em dinheiro está configurado nesta proposta.`;
  }
  if (/\b(capim|financiamento)\b/.test(norm) && !meios.has('financiamento_capim')) {
    return `O título "${titulo}" menciona Financiamento Capim, mas este meio não está configurado nesta proposta.`;
  }
  if (/\bparceria\b/.test(norm) && !meios.has('parceria')) {
    return `O título "${titulo}" menciona Parceria, mas nenhuma compensação por parceria está configurada nesta proposta.`;
  }
  return null;
}

/**
 * Invalida qualquer confirmação anterior de desconto elevado (sempre que o valor negociado ou base mudar).
 */
export function invalidarConfirmacaoDescontoElevado(
  proposta: PropostaComercialCanonica
): PropostaComercialCanonica {
  return {
    ...proposta,
    descontoElevadoConfirmado: false,
    descontoElevadoConfirmadoEm: null,
    descontoElevadoConfirmadoPor: null,
    descontoElevadoConfirmadoPorEmail: null,
    descontoElevadoValorOriginalCentavos: null,
    descontoElevadoValorNegociadoCentavos: null,
    descontoElevadoPercentual: null,
  };
}

/**
 * Registra a confirmação explícita de desconto elevado vinculada ao par exato
 * (valor original, valor negociado, percentual, usuário responsável e timestamp).
 */
export function confirmarDescontoElevadoProposta(
  proposta: PropostaComercialCanonica,
  usuario?: { userId?: string | null; email?: string | null },
  valorBaseOrcamentoCentavos?: number
): PropostaComercialCanonica {
  const base =
    valorBaseOrcamentoCentavos !== undefined
      ? Math.max(0, Math.round(valorBaseOrcamentoCentavos))
      : Math.max(0, Math.round(proposta.valorBaseCentavos || 0));
  const aval = avaliarDescontoElevado(base, proposta.descontoCentavos);
  return {
    ...proposta,
    descontoElevadoConfirmado: true,
    descontoElevadoConfirmadoEm: new Date().toISOString(),
    descontoElevadoConfirmadoPor: usuario?.userId ?? null,
    descontoElevadoConfirmadoPorEmail: usuario?.email ?? null,
    descontoElevadoValorOriginalCentavos: base,
    descontoElevadoValorNegociadoCentavos: proposta.valorFinalCentavos,
    descontoElevadoPercentual: aval.percentualDesconto,
  };
}

/**
 * DISTRIBUIÇÃO AUTOMÁTICA CONTÍNUA DO SALDO RESTANTE:
 * - Preserva INTEGRALMENTE valores definidos manualmente (`modoValor === 'manual'`) e formas protegidas.
 * - Quando há 1 forma em modo automático, ela absorve 100% do saldo não comprometido.
 * - Quando há 2+ formas em modo automático, distribui somente o saldo não comprometido conforme
 *   `regraDistribuicaoAutomatica` ('igualitario_automaticos' divide com precisão em centavos;
 *   'ultimo_automatico' concentra o saldo na forma designada/última automática).
 * - Nunca sobrescreve silenciosamente valores manuais; se os manuais excederem o total,
 *   as formas automáticas ficam em R$ 0,00 e a validação reporta o excedente exato.
 */
export function redistribuirSaldoAutomatico(
  propostaRaw: PropostaComercialCanonica,
  opcoes?: {
    formaAlteradaId?: string | null;
    permitirAjusteOutraSeEditouSaldo?: boolean;
    forcarDistribuicaoTodasEditaveis?: boolean;
  }
): PropostaComercialCanonica {
  if (propostaRaw.aprovada) return propostaRaw;

  const baseRecalc = recalcularPropostaComercial(propostaRaw);
  const formas = baseRecalc.formas || [];
  if (formas.length === 0) return baseRecalc;

  const valorFinal = baseRecalc.valorFinalCentavos;
  const dataEntradaRef =
    formas.find((f) => f.finalidade === 'entrada' && f.dataPrevista)?.dataPrevista || null;

  // Verifica se a proposta utiliza o controle explícito de modoValor ('automatico' | 'manual')
  const usaModoExplicito = formas.some((f) => f.modoValor !== undefined);

  if (usaModoExplicito && !opcoes?.forcarDistribuicaoTodasEditaveis) {
    // Nunca sobrescrever formas manuais ou protegidas!
    const elegiveisAuto = formas.filter(
      (f) => f.modoValor === 'automatico' && !isFormaPagamentoProtegida(f) && f.id !== opcoes?.formaAlteradaId
    );
    const alvosAuto =
      elegiveisAuto.length > 0
        ? elegiveisAuto
        : formas.filter((f) => f.modoValor === 'automatico' && !isFormaPagamentoProtegida(f));

    if (alvosAuto.length === 0) {
      return atualizarTituloAutomaticoSeElegivel({ ...baseRecalc, formaSaldoId: null });
    }

    const regra: RegraDistribuicaoAutomatica =
      baseRecalc.regraDistribuicaoAutomatica || 'igualitario_automaticos';

    const alvosEfetivos =
      regra === 'ultimo_automatico' && alvosAuto.length > 1
        ? [
            alvosAuto.find((f) => f.id === baseRecalc.formaSaldoId) ||
              alvosAuto[alvosAuto.length - 1],
          ]
        : alvosAuto;

    const alvosIds = new Set(alvosEfetivos.map((f) => f.id));
    const somaComprometida = formas
      .filter((f) => !alvosIds.has(f.id))
      .reduce((acc, f) => acc + Math.round(f.valorCentavos || 0), 0);
    const saldoDisponivel = Math.max(0, valorFinal - somaComprometida);

    const valoresDistribuidos = distribuirParcelasCentavos(saldoDisponivel, alvosEfetivos.length);
    const mapaValores = new Map<string, number>();
    alvosEfetivos.forEach((f, idx) => mapaValores.set(f.id, valoresDistribuidos[idx]));

    const novasFormas = formas.map((f) => {
      if (!mapaValores.has(f.id)) return f;
      const novoVal = mapaValores.get(f.id)!;
      if (f.valorCentavos === novoVal) return f;
      const atualizada: FormaPagamentoComposicao = {
        ...f,
        valorCentavos: novoVal,
        valor: centavosParaReais(novoVal),
        percentualSobreProposta: calcularPercentualPorValorCentavos(novoVal, valorFinal),
      };
      atualizada.parcelas = gerarParcelasForma(atualizada, f.parcelas, {
        preservarManuais: true,
        dataEntradaReferenciaIso: dataEntradaRef,
      });
      return atualizada;
    });

    return atualizarTituloAutomaticoSeElegivel(
      recalcularPropostaComercial({
        ...baseRecalc,
        formaSaldoId: alvosEfetivos[alvosEfetivos.length - 1]?.id || null,
        formas: novasFormas,
      })
    );
  }

  // Modo compatível (legado sem modoValor explícito ou botão explícito "Distribuir saldo restante")
  const formaSaldoId = obterFormaSaldoId(baseRecalc);

  // Caso 1: apenas 1 forma -> absorve 100% se não estiver protegida (recebida/autorizada)
  if (formas.length === 1) {
    const unica = formas[0];
    if (isFormaPagamentoProtegida(unica) || unica.valorCentavos === valorFinal) {
      return atualizarTituloAutomaticoSeElegivel({
        ...baseRecalc,
        formaSaldoId: isFormaPagamentoProtegida(unica) ? null : unica.id,
      });
    }
    const atualizada: FormaPagamentoComposicao = {
      ...unica,
      valorCentavos: valorFinal,
      valor: centavosParaReais(valorFinal),
    };
    atualizada.parcelas = gerarParcelasForma(atualizada, unica.parcelas, {
      preservarManuais: true,
      dataEntradaReferenciaIso: dataEntradaRef,
    });
    return atualizarTituloAutomaticoSeElegivel(
      recalcularPropostaComercial({
        ...baseRecalc,
        formaSaldoId: atualizada.id,
        formas: [atualizada],
      })
    );
  }

  // Caso 2: 2+ formas -> determina qual forma absorverá o saldo restante
  let alvoId: string | null = formaSaldoId;
  if (
    opcoes?.formaAlteradaId &&
    opcoes.formaAlteradaId === formaSaldoId &&
    opcoes.permitirAjusteOutraSeEditouSaldo !== false
  ) {
    const outrasEditaveis = formas.filter(
      (f) => f.id !== formaSaldoId && !isFormaPagamentoProtegida(f) && f.modoValor !== 'manual'
    );
    alvoId = outrasEditaveis.length > 0 ? outrasEditaveis[outrasEditaveis.length - 1].id : null;
  }

  if (!alvoId) {
    return atualizarTituloAutomaticoSeElegivel({ ...baseRecalc, formaSaldoId });
  }

  const somaOutras = formas
    .filter((f) => f.id !== alvoId)
    .reduce((acc, f) => acc + Math.round(f.valorCentavos || 0), 0);
  const restante = valorFinal - somaOutras;
  const novoValorAlvo = Math.max(0, restante);

  const novasFormas = formas.map((f) => {
    if (f.id !== alvoId) return f;
    if (f.valorCentavos === novoValorAlvo) return f;
    const atualizada: FormaPagamentoComposicao = {
      ...f,
      valorCentavos: novoValorAlvo,
      valor: centavosParaReais(novoValorAlvo),
    };
    atualizada.parcelas = gerarParcelasForma(atualizada, f.parcelas, {
      preservarManuais: true,
      dataEntradaReferenciaIso: dataEntradaRef,
    });
    return atualizada;
  });

  return atualizarTituloAutomaticoSeElegivel(
    recalcularPropostaComercial({
      ...baseRecalc,
      formaSaldoId,
      formas: novasFormas,
    })
  );
}

/**
 * Botão "Preencher saldo restante" em uma forma específica:
 * atribui exatamente o saldo ainda não comprometido pelas demais formas à forma escolhida.
 */
export function preencherSaldoRestanteNaForma(
  proposta: PropostaComercialCanonica,
  formaId: string
): PropostaComercialCanonica {
  if (proposta.aprovada) return proposta;
  const alvo = (proposta.formas || []).find((f) => f.id === formaId);
  if (!alvo) return proposta;

  const somaOutras = (proposta.formas || [])
    .filter((f) => f.id !== formaId)
    .reduce((acc, f) => acc + Math.round(f.valorCentavos || 0), 0);
  const saldoRestante = Math.max(0, Math.round(proposta.valorFinalCentavos || 0) - somaOutras);
  const dataEntradaRef =
    (proposta.formas || []).find((f) => f.finalidade === 'entrada' && f.dataPrevista)?.dataPrevista || null;

  const novasFormas = proposta.formas.map((f) => {
    if (f.id !== formaId) return f;
    const atualizada: FormaPagamentoComposicao = {
      ...f,
      valorCentavos: saldoRestante,
      valor: centavosParaReais(saldoRestante),
      valorRecebidoCentavos: f.situacao === 'recebido' ? saldoRestante : f.valorRecebidoCentavos,
      percentualSobreProposta: calcularPercentualPorValorCentavos(saldoRestante, proposta.valorFinalCentavos),
    };
    atualizada.parcelas = gerarParcelasForma(atualizada, f.parcelas, {
      preservarManuais: true,
      dataEntradaReferenciaIso: dataEntradaRef,
    });
    return atualizada;
  });

  return atualizarTituloAutomaticoSeElegivel(
    recalcularPropostaComercial({
      ...proposta,
      formas: novasFormas,
    })
  );
}

/**
 * Botão "Distribuir saldo restante":
 * distribui o saldo pendente entre as formas em modo automático (ou na última forma não protegida
 * caso todas estejam em modo manual e o usuário clique explicitamente no botão).
 */
export function distribuirSaldoRestanteAutomaticamente(
  proposta: PropostaComercialCanonica
): PropostaComercialCanonica {
  if (proposta.aprovada) return proposta;
  const automaticas = (proposta.formas || []).filter(
    (f) => f.modoValor === 'automatico' && !isFormaPagamentoProtegida(f)
  );
  if (automaticas.length > 0) {
    return redistribuirSaldoAutomatico(proposta);
  }
  const ultimaEditavel = [...(proposta.formas || [])]
    .reverse()
    .find((f) => !isFormaPagamentoProtegida(f));
  if (!ultimaEditavel) return proposta;
  return preencherSaldoRestanteNaForma(proposta, ultimaEditavel.id);
}

/**
 * Calcula o valor em centavos correspondente a um percentual (0..100, incluindo fracionados como 12,5% ou 33,33%)
 * sobre o valor final da proposta, usando aritmética inteira em pontos-base (sem ponto flutuante).
 */
export function calcularValorCentavosPorPercentual(
  valorTotalCentavos: number,
  percentual: number
): number {
  if (!Number.isFinite(valorTotalCentavos) || valorTotalCentavos <= 0) return 0;
  if (!Number.isFinite(percentual) || percentual < 0 || percentual > 100) {
    throw new Error('Percentual deve estar entre 0% e 100%.');
  }
  const total = Math.round(valorTotalCentavos);
  if (percentual === 100) return total;
  if (percentual === 0) return 0;
  const bps = Math.round(percentual * 100); // 12.5% -> 1250 bps, 33.33% -> 3333 bps
  return Math.min(total, Math.max(0, Math.round((total * bps) / 10000)));
}

/**
 * Calcula o percentual correspondente (0..100 com 2 casas) de uma forma sobre o valor final da proposta.
 */
export function calcularPercentualPorValorCentavos(
  valorFormaCentavos: number,
  valorTotalCentavos: number
): number {
  if (!Number.isFinite(valorTotalCentavos) || valorTotalCentavos <= 0) return 0;
  if (!Number.isFinite(valorFormaCentavos) || valorFormaCentavos <= 0) return 0;
  return Number(((valorFormaCentavos / valorTotalCentavos) * 100).toFixed(2));
}

/**
 * Aplica um percentual (atalho rápido ou personalizado/fracionado, 0..100%) a uma forma de pagamento:
 * - Calcula valor exato em centavos sobre o valor final da proposta (já com descontos aplicados).
 * - Marca `modoCalculoEntrada: 'percentual'`, `percentualSobreProposta: percentual`, `modoValor: 'manual'`.
 * - Atualiza `valorRecebidoCentavos` automaticamente se a forma/entrada estiver marcada como 'recebido'.
 * - Quando o percentual for 100%: zera o saldo restante e remove formas complementares automáticas que ficariam R$ 0,00
 *   para jamais gerar parcelas de valor zero!
 * - Preserva integralmente valores manuais das demais formas e todas as datas editadas manualmente.
 */
export function aplicarPercentualNaFormaProposta(
  proposta: PropostaComercialCanonica,
  formaId: string,
  percentual: number
): PropostaComercialCanonica {
  if (proposta.aprovada) return proposta;
  if (!Number.isFinite(percentual) || percentual < 0 || percentual > 100) {
    return proposta;
  }

  const percLimpo = Number(percentual.toFixed(2));
  const totalFinal = Math.max(0, Math.round(proposta.valorFinalCentavos || 0));
  const novoValorCent = calcularValorCentavosPorPercentual(totalFinal, percLimpo);
  const dataEntradaRef =
    (proposta.formas || []).find((f) => f.finalidade === 'entrada' && f.dataPrevista)?.dataPrevista || null;

  let novasFormas = (proposta.formas || []).map((f) => {
    if (f.id !== formaId) {
      // Se existem 2+ formas e a outra ainda não tinha modoValor explícito, garante que ela absorva o saldo restante
      if (f.modoValor === undefined && !isFormaPagamentoProtegida(f)) {
        return { ...f, modoValor: 'automatico' as ModoValorForma };
      }
      return f;
    }

    const valorRecNovo =
      f.situacao === 'recebido'
        ? novoValorCent
        : f.situacao === 'recebido_parcialmente'
          ? Math.min(Math.max(0, novoValorCent - 1), Math.round(f.valorRecebidoCentavos || 0))
          : f.valorRecebidoCentavos;

    const atualizada: FormaPagamentoComposicao = {
      ...f,
      modoValor: 'manual',
      modoCalculoEntrada: 'percentual',
      percentualSobreProposta: percLimpo,
      valorCentavos: novoValorCent,
      valor: centavosParaReais(novoValorCent),
      valorRecebidoCentavos: valorRecNovo,
    };
    atualizada.parcelas = gerarParcelasForma(atualizada, f.parcelas, {
      preservarManuais: true,
      dataEntradaReferenciaIso: dataEntradaRef,
    });
    return atualizada;
  });

  // Quando a entrada/forma atinge 100%, zera saldo restante e remove formas complementares não-protegidas
  // que ficariam zeradas (evitando parcelas de valor R$ 0,00!)
  if (percLimpo === 100 && novoValorCent === totalFinal) {
    novasFormas = novasFormas.filter(
      (f) => f.id === formaId || isFormaPagamentoBloqueadaEdicao(f, false)
    );
    return atualizarTituloAutomaticoSeElegivel(
      recalcularPropostaComercial({
        ...proposta,
        formaSaldoId: null,
        formas: novasFormas,
      })
    );
  }

  return redistribuirSaldoAutomatico(
    {
      ...proposta,
      formas: novasFormas,
    },
    { formaAlteradaId: formaId }
  );
}

/**
 * Atualiza formas existentes quando o valor final da proposta muda (ex.: alteração de procedimentos ou descontos):
 * - Formas em `modoCalculoEntrada === 'percentual'` mantêm o percentual escolhido e recalculam R$.
 * - Formas em `modoCalculoEntrada === 'valor_fixo'` (ou fixas) mantêm o valor em R$ e atualizam o percentual correspondente.
 * - Preserva todas as datas editadas manualmente!
 */
function recalcularFormasPorNovoTotalProposta(
  formas: FormaPagamentoComposicao[],
  novoValorFinalCentavos: number
): FormaPagamentoComposicao[] {
  const dataEntradaRef =
    formas.find((f) => f.finalidade === 'entrada' && f.dataPrevista)?.dataPrevista || null;

  return formas.map((f) => {
    if (isFormaPagamentoBloqueadaEdicao(f, false)) return f;

    if (
      f.modoCalculoEntrada === 'percentual' &&
      typeof f.percentualSobreProposta === 'number' &&
      Number.isFinite(f.percentualSobreProposta) &&
      f.percentualSobreProposta >= 0 &&
      f.percentualSobreProposta <= 100
    ) {
      const novoVal = calcularValorCentavosPorPercentual(novoValorFinalCentavos, f.percentualSobreProposta);
      const atualizada: FormaPagamentoComposicao = {
        ...f,
        valorCentavos: novoVal,
        valor: centavosParaReais(novoVal),
        valorRecebidoCentavos: f.situacao === 'recebido' ? novoVal : f.valorRecebidoCentavos,
      };
      atualizada.parcelas = gerarParcelasForma(atualizada, f.parcelas, {
        preservarManuais: true,
        dataEntradaReferenciaIso: dataEntradaRef,
      });
      return atualizada;
    }

    // Modo valor fixo: preserva valorCentavos em R$ e atualiza o percentual correspondente
    const percAtualizado = calcularPercentualPorValorCentavos(f.valorCentavos, novoValorFinalCentavos);
    return {
      ...f,
      percentualSobreProposta: percAtualizado,
    };
  });
}

/**
 * Sincroniza uma proposta comercial com o valor final oficial do orçamento (FONTE ÚNICA DE VERDADE).
 * - NUNCA modifica propostas já aprovadas.
 * - Atualiza valorBaseCentavos = valorFinalOrcamentoCentavos.
 * - Recalcula valorFinalCentavos = valorBase - desconto + acrescimo.
 * - Respeita `modoCalculoEntrada` ('percentual' mantém % e recalcula R$; 'valor_fixo' mantém R$ e atualiza %).
 * - Redistribui automaticamente o saldo restante nas formas automáticas preservando manuais e datas manuais.
 */
export function sincronizarPropostaComValorOrcamento(
  proposta: PropostaComercialCanonica,
  valorFinalOrcamentoCentavos: number
): PropostaComercialCanonica {
  if (proposta.aprovada) {
    return proposta;
  }

  const novoBase = Math.max(0, Math.round(valorFinalOrcamentoCentavos || 0));
  const descontoAtual = Math.max(0, Math.min(novoBase, Math.round(proposta.descontoCentavos || 0)));
  const acrescimoAtual = Math.max(0, Math.round(proposta.acrescimoCentavos || 0));
  const novoFinal = Math.max(0, novoBase - descontoAtual + acrescimoAtual);

  const formasAtuais =
    (proposta.formas || []).length > 0
      ? recalcularFormasPorNovoTotalProposta(proposta.formas, novoFinal)
      : [
          criarFormaPagamento({
            meio: 'pix',
            modoValor: 'automatico',
            valorCentavos: novoFinal,
            dataPrevista: obterHojeIso(),
          }),
        ];

  const mudouValorNegociado =
    proposta.valorBaseCentavos !== novoBase ||
    proposta.descontoCentavos !== descontoAtual ||
    proposta.valorFinalCentavos !== novoFinal;

  const baseAtualizada: PropostaComercialCanonica = {
    ...(mudouValorNegociado ? invalidarConfirmacaoDescontoElevado(proposta) : proposta),
    valorBaseCentavos: novoBase,
    descontoCentavos: descontoAtual,
    acrescimoCentavos: acrescimoAtual,
    valorFinalCentavos: novoFinal,
    formas: formasAtuais,
  };

  return redistribuirSaldoAutomatico(baseAtualizada);
}

/**
 * Aplica ajuste explícito de desconto ou acréscimo específico da proposta,
 * recalculando automaticamente o valor final, respeitando modo percentual vs fixo e redistribuindo o saldo restante.
 */
export function aplicarDescontoOuAcrescimoProposta(
  proposta: PropostaComercialCanonica,
  ajuste: { descontoCentavos?: number; acrescimoCentavos?: number },
  valorFinalOrcamentoCentavos?: number
): PropostaComercialCanonica {
  if (proposta.aprovada) return proposta;

  const base =
    valorFinalOrcamentoCentavos !== undefined
      ? Math.max(0, Math.round(valorFinalOrcamentoCentavos))
      : Math.max(0, Math.round(proposta.valorBaseCentavos || 0));

  let desconto =
    ajuste.descontoCentavos !== undefined
      ? Math.max(0, Math.min(base, Math.round(ajuste.descontoCentavos)))
      : Math.max(0, Math.min(base, Math.round(proposta.descontoCentavos || 0)));
  let acrescimo =
    ajuste.acrescimoCentavos !== undefined
      ? Math.max(0, Math.round(ajuste.acrescimoCentavos))
      : Math.max(0, Math.round(proposta.acrescimoCentavos || 0));

  // Evita desconto e acréscimo simultâneos conflitantes quando usuário edita um deles
  if (ajuste.descontoCentavos !== undefined && desconto > 0) {
    acrescimo = 0;
  } else if (ajuste.acrescimoCentavos !== undefined && acrescimo > 0) {
    desconto = 0;
  }

  const novoFinal = Math.max(0, base - desconto + acrescimo);
  const mudouValorNegociado =
    desconto !== proposta.descontoCentavos ||
    acrescimo !== proposta.acrescimoCentavos ||
    base !== proposta.valorBaseCentavos ||
    novoFinal !== proposta.valorFinalCentavos;

  const formasAtualizadas = recalcularFormasPorNovoTotalProposta(proposta.formas || [], novoFinal);

  const atualizada: PropostaComercialCanonica = {
    ...(mudouValorNegociado ? invalidarConfirmacaoDescontoElevado(proposta) : proposta),
    valorBaseCentavos: base,
    descontoCentavos: desconto,
    acrescimoCentavos: acrescimo,
    valorFinalCentavos: novoFinal,
    formas: formasAtualizadas,
  };

  return redistribuirSaldoAutomatico(atualizada);
}

/**
 * Botão "Ajustar valor": ajusta diretamente o valor final negociado da proposta
 * e calcula automaticamente o desconto (se menor que o orçamento) ou acréscimo (se maior).
 */
export function ajustarValorFinalProposta(
  proposta: PropostaComercialCanonica,
  novoValorFinalCentavos: number,
  valorFinalOrcamentoCentavos?: number
): PropostaComercialCanonica {
  if (proposta.aprovada) return proposta;

  const base =
    valorFinalOrcamentoCentavos !== undefined
      ? Math.max(0, Math.round(valorFinalOrcamentoCentavos))
      : Math.max(0, Math.round(proposta.valorBaseCentavos || 0));
  const alvo = Math.max(0, Math.round(novoValorFinalCentavos || 0));

  const diff = base - alvo;
  const descontoCentavos = diff > 0 ? diff : 0;
  const acrescimoCentavos = diff < 0 ? Math.abs(diff) : 0;

  return aplicarDescontoOuAcrescimoProposta(
    proposta,
    { descontoCentavos, acrescimoCentavos },
    base
  );
}

// ============================================================================
// 6. MODELOS RÁPIDOS (PREENCHEM AUTOMATICAMENTE O CONSTRUTOR UNIVERSAL)
// ============================================================================

export interface DefinicaoModeloRapido {
  id: ModeloRapidoId;
  nome: string;
  descricaoCurta: string;
}

export const MODELOS_RAPIDOS_PAGAMENTO: DefinicaoModeloRapido[] = [
  { id: 'pix_a_vista', nome: 'PIX à vista', descricaoCurta: 'Pagamento integral via PIX' },
  { id: 'cartao_parcelado', nome: 'Cartão parcelado', descricaoCurta: 'Cartão de crédito em até 24x' },
  { id: 'pix_mais_cartao', nome: 'PIX + Cartão', descricaoCurta: 'Parte em PIX e parte no cartão' },
  { id: 'cartao_mais_pix_futuro', nome: 'Cartão + PIX futuro', descricaoCurta: 'Cartão parcelado e complemento PIX agendado' },
  { id: 'pix_parcelado', nome: 'PIX parcelado', descricaoCurta: 'Parcelas mensais via PIX' },
  { id: 'boleto_parcelado', nome: 'Boleto parcelado', descricaoCurta: 'Boletos com vencimentos mensais' },
  { id: 'financiamento_capim', nome: 'Financiamento Capim', descricaoCurta: 'Financiamento odontológico externo' },
  { id: 'parceria_mais_complemento', nome: 'Parceria + complemento', descricaoCurta: 'Compensação por parceria + pagamento financeiro' },
  { id: 'personalizado', nome: 'Personalizado', descricaoCurta: 'Combine quantas formas desejar' },
];

export function aplicarModeloRapido(
  modeloId: ModeloRapidoId,
  valorBaseCentavos: number,
  opcoes?: { descontoPercentualAVista?: number; parcelasCartao?: number; parcelasPix?: number; parcelasBoleto?: number; dataBaseIso?: string }
): PropostaComercialCanonica {
  const base = Math.max(0, Math.round(valorBaseCentavos));
  const hoje = opcoes?.dataBaseIso || obterHojeIso();
  const idProposta = gerarIdEstavel('prop');

  switch (modeloId) {
    case 'pix_a_vista': {
      const perc = opcoes?.descontoPercentualAVista ?? 0;
      const desc = perc > 0 ? Math.round((base * perc) / 100) : 0;
      const finalCent = Math.max(0, base - desc);
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: perc > 0 ? `PIX à vista (${perc}% de desconto)` : 'PIX à vista',
        valorBaseCentavos: base,
        descontoCentavos: desc,
        acrescimoCentavos: 0,
        valorFinalCentavos: finalCent,
        valorBase: centavosParaReais(base),
        desconto: centavosParaReais(desc),
        acrescimo: 0,
        valorFinal: centavosParaReais(finalCent),
        modeloRapidoOrigem: 'pix_a_vista',
        formas: [
          criarFormaPagamento({
            meio: 'pix',
            valorCentavos: finalCent,
            dataPrevista: hoje,
          }),
        ],
      });
    }

    case 'cartao_parcelado': {
      const qtd = Math.max(1, Math.min(24, opcoes?.parcelasCartao || (base >= 150000 ? 10 : 6)));
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: `Cartão de crédito em ${qtd}x`,
        valorBaseCentavos: base,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: base,
        valorBase: centavosParaReais(base),
        desconto: 0,
        acrescimo: 0,
        valorFinal: centavosParaReais(base),
        modeloRapidoOrigem: 'cartao_parcelado',
        formas: [
          criarFormaPagamento({
            meio: 'cartao_credito',
            valorCentavos: base,
            quantidadeParcelas: qtd,
            dataPrevista: hoje,
          }),
        ],
      });
    }

    case 'pix_mais_cartao': {
      const partePix = Math.round(base * 0.3);
      const parteCartao = Math.max(0, base - partePix);
      const qtd = Math.max(1, Math.min(24, opcoes?.parcelasCartao || 6));
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: 'PIX + Cartão de crédito',
        valorBaseCentavos: base,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: base,
        valorBase: centavosParaReais(base),
        desconto: 0,
        acrescimo: 0,
        valorFinal: centavosParaReais(base),
        modeloRapidoOrigem: 'pix_mais_cartao',
        formas: [
          criarFormaPagamento({
            meio: 'pix',
            finalidade: 'entrada',
            valorCentavos: partePix,
            dataPrevista: hoje,
          }),
          criarFormaPagamento({
            meio: 'cartao_credito',
            valorCentavos: parteCartao,
            quantidadeParcelas: qtd,
            dataPrevista: hoje,
          }),
        ],
      });
    }

    case 'cartao_mais_pix_futuro': {
      const parteCartao = Math.round(base * 0.8);
      const partePix = Math.max(0, base - parteCartao);
      const dataFutura = somarDiasCorridosIso(hoje, 30);
      const qtd = Math.max(1, Math.min(24, opcoes?.parcelasCartao || 10));
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: 'Cartão de crédito + PIX agendado',
        valorBaseCentavos: base,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: base,
        valorBase: centavosParaReais(base),
        desconto: 0,
        acrescimo: 0,
        valorFinal: centavosParaReais(base),
        modeloRapidoOrigem: 'cartao_mais_pix_futuro',
        formas: [
          criarFormaPagamento({
            meio: 'cartao_credito',
            valorCentavos: parteCartao,
            quantidadeParcelas: qtd,
            dataPrevista: hoje,
          }),
          criarFormaPagamento({
            meio: 'pix',
            valorCentavos: partePix,
            dataPrevista: dataFutura,
            prazoTipo: 'data_fixa',
          }),
        ],
      });
    }

    case 'pix_parcelado': {
      const qtd = Math.max(2, Math.min(24, opcoes?.parcelasPix || 4));
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: `PIX Parcelado em ${qtd}x`,
        valorBaseCentavos: base,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: base,
        valorBase: centavosParaReais(base),
        desconto: 0,
        acrescimo: 0,
        valorFinal: centavosParaReais(base),
        modeloRapidoOrigem: 'pix_parcelado',
        formas: [
          criarFormaPagamento({
            meio: 'pix_parcelado',
            valorCentavos: base,
            quantidadeParcelas: qtd,
            dataPrevista: somarFrequenciaIso(hoje, 1, 'mensal'),
            frequencia: 'mensal',
            prazoTipo: 'mensal',
          }),
        ],
      });
    }

    case 'boleto_parcelado': {
      const qtd = Math.max(2, Math.min(24, opcoes?.parcelasBoleto || 4));
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: `Boleto parcelado em ${qtd}x`,
        valorBaseCentavos: base,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: base,
        valorBase: centavosParaReais(base),
        desconto: 0,
        acrescimo: 0,
        valorFinal: centavosParaReais(base),
        modeloRapidoOrigem: 'boleto_parcelado',
        formas: [
          criarFormaPagamento({
            meio: 'boleto_parcelado',
            valorCentavos: base,
            quantidadeParcelas: qtd,
            dataPrevista: somarFrequenciaIso(hoje, 1, 'mensal'),
            frequencia: 'mensal',
            prazoTipo: 'mensal',
          }),
        ],
      });
    }

    case 'financiamento_capim': {
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: 'Financiamento Capim',
        valorBaseCentavos: base,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: base,
        valorBase: centavosParaReais(base),
        desconto: 0,
        acrescimo: 0,
        valorFinal: centavosParaReais(base),
        modeloRapidoOrigem: 'financiamento_capim',
        formas: [
          criarFormaPagamento({
            meio: 'financiamento_capim',
            valorCentavos: base,
            quantidadeParcelas: 12,
            condicoesContratadas: 'Sujeito à aprovação e formalização pela Capim',
          }),
        ],
      });
    }

    case 'parceria_mais_complemento': {
      const parteParceria = Math.round(base * 0.5);
      const complemento = Math.max(0, base - parteParceria);
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: 'Parceria + complemento financeiro',
        valorBaseCentavos: base,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: base,
        valorBase: centavosParaReais(base),
        desconto: 0,
        acrescimo: 0,
        valorFinal: centavosParaReais(base),
        modeloRapidoOrigem: 'parceria_mais_complemento',
        formas: [
          criarFormaPagamento({
            meio: 'parceria',
            valorCentavos: parteParceria,
            descricaoAcordo: 'Compensação por parceria acordada',
          }),
          criarFormaPagamento({
            meio: 'pix',
            finalidade: 'complemento',
            valorCentavos: complemento,
            dataPrevista: hoje,
          }),
        ],
      });
    }

    case 'personalizado':
    default: {
      return recalcularPropostaComercial({
        id: idProposta,
        titulo: 'Proposta personalizada',
        valorBaseCentavos: base,
        descontoCentavos: 0,
        acrescimoCentavos: 0,
        valorFinalCentavos: base,
        valorBase: centavosParaReais(base),
        desconto: 0,
        acrescimo: 0,
        valorFinal: centavosParaReais(base),
        modeloRapidoOrigem: 'personalizado',
        formas: [
          criarFormaPagamento({
            meio: 'pix',
            valorCentavos: base,
            dataPrevista: hoje,
          }),
        ],
      });
    }
  }
}

export function calcularSaldoNaoDistribuidoCentavos(proposta: PropostaComercialCanonica): number {
  const somaFormas = (proposta.formas || []).reduce((acc, f) => acc + Math.round(f.valorCentavos || 0), 0);
  return Math.round(proposta.valorFinalCentavos || 0) - somaFormas;
}

// ============================================================================
// 7. VALIDAÇÃO FINANCEIRA ESTRITA (BLOQUEIA DIVERGÊNCIAS)
// ============================================================================

export function validarPropostaComercial(
  proposta: PropostaComercialCanonica,
  opcoes?: OpcoesValidacaoProposta
): ValidacaoFinanceiraResultado {
  const erros: string[] = [];
  const avisos: string[] = [];

  if (!proposta.titulo || !proposta.titulo.trim()) {
    erros.push('Informe um título para a proposta comercial.');
  } else {
    const erroTituloMeios = detectarInconsistenciaTituloMeios(proposta);
    if (erroTituloMeios) {
      erros.push(erroTituloMeios);
    }
  }

  const valorBaseRaw = Number(proposta.valorBaseCentavos);
  const descontoRaw = Number(proposta.descontoCentavos ?? 0);
  const acrescimoRaw = Number(proposta.acrescimoCentavos ?? 0);
  const valorFinalRaw = Number(proposta.valorFinalCentavos);

  if (!Number.isFinite(valorBaseRaw) || valorBaseRaw < 0) {
    erros.push('O valor base da proposta é inválido ou negativo.');
  }
  if (!Number.isFinite(descontoRaw) || descontoRaw < 0) {
    erros.push('O desconto da proposta não pode ser negativo ou inválido.');
  }
  if (!Number.isFinite(acrescimoRaw) || acrescimoRaw < 0) {
    erros.push('O acréscimo da proposta não pode ser negativo ou inválido.');
  }
  if (!Number.isFinite(valorFinalRaw) || valorFinalRaw < 0) {
    erros.push('O valor final da proposta é inválido ou negativo.');
  }

  const valorBaseCentavos = Number.isFinite(valorBaseRaw) ? Math.round(valorBaseRaw) : 0;
  const descontoCentavos = Number.isFinite(descontoRaw) ? Math.round(descontoRaw) : 0;
  const acrescimoCentavos = Number.isFinite(acrescimoRaw) ? Math.round(acrescimoRaw) : 0;
  const valorFinalCentavos = Number.isFinite(valorFinalRaw) ? Math.round(valorFinalRaw) : 0;

  // 1. Validação contra o valor final oficial do orçamento (Fonte Única de Verdade)
  const valorBaseOrcamentoCentavos =
    opcoes?.valorFinalOrcamentoCentavos !== undefined
      ? Math.round(opcoes.valorFinalOrcamentoCentavos)
      : undefined;

  if (
    valorBaseOrcamentoCentavos !== undefined &&
    !(opcoes?.ignorarDivergenciaBaseSeAprovada && proposta.aprovada)
  ) {
    if (!Number.isFinite(valorBaseOrcamentoCentavos) || valorBaseOrcamentoCentavos < 0) {
      erros.push('O valor final do orçamento é inválido ou negativo.');
    } else if (valorBaseCentavos !== valorBaseOrcamentoCentavos) {
      erros.push(
        `Divergência entre orçamento e proposta: o valor base da proposta (${formatarCentavos(valorBaseCentavos)}) não corresponde ao valor final do orçamento (${formatarCentavos(valorBaseOrcamentoCentavos)}).`
      );
    }
  }

  // 2. Desconto não pode exceder o valor base
  if (descontoCentavos > valorBaseCentavos && valorBaseCentavos > 0) {
    erros.push(
      `O desconto específico (${formatarCentavos(descontoCentavos)}) não pode ser maior que o valor do orçamento (${formatarCentavos(valorBaseCentavos)}).`
    );
  }

  // 3. Fórmula obrigatória: Valor final = Valor do orçamento - Desconto + Acréscimo
  const valorEsperadoPropostaCentavos = Math.max(0, valorBaseCentavos - descontoCentavos + acrescimoCentavos);
  if (valorFinalCentavos !== valorEsperadoPropostaCentavos) {
    erros.push(
      `Valor final da proposta (${formatarCentavos(valorFinalCentavos)}) diverge da fórmula oficial (${formatarCentavos(valorBaseCentavos)} - ${formatarCentavos(descontoCentavos)} + ${formatarCentavos(acrescimoCentavos)} = ${formatarCentavos(valorEsperadoPropostaCentavos)}).`
    );
  }

  if (valorFinalCentavos <= 0) {
    erros.push('O valor final da proposta deve ser maior que R$ 0,00.');
  }

  // 4. Avaliação de desconto elevado (>= 30% exige confirmação explícita vinculada ao valor exato)
  const baseParaAvalDesconto = valorBaseOrcamentoCentavos ?? valorBaseCentavos;
  const avalDesconto = avaliarDescontoElevado(baseParaAvalDesconto, descontoCentavos);
  const confirmacaoSnapshotDivergente =
    Boolean(proposta.descontoElevadoConfirmado) &&
    ((proposta.descontoElevadoValorOriginalCentavos !== undefined &&
      proposta.descontoElevadoValorOriginalCentavos !== null &&
      Math.round(proposta.descontoElevadoValorOriginalCentavos) !== baseParaAvalDesconto) ||
      (proposta.descontoElevadoValorNegociadoCentavos !== undefined &&
        proposta.descontoElevadoValorNegociadoCentavos !== null &&
        Math.round(proposta.descontoElevadoValorNegociadoCentavos) !== valorFinalCentavos));
  const confirmacaoDescontoValida =
    Boolean(proposta.descontoElevadoConfirmado) && !confirmacaoSnapshotDivergente;

  if (avalDesconto.exigeConfirmacao) {
    avisos.push(
      `Desconto elevado de ${formatarCentavos(descontoCentavos)} (${avalDesconto.percentualDesconto.toFixed(1)}% sobre ${formatarCentavos(avalDesconto.valorBaseCentavos)}).`
    );
    if (
      opcoes?.exigirConfirmacaoDescontoElevado &&
      !confirmacaoDescontoValida &&
      !proposta.aprovada
    ) {
      erros.push(
        confirmacaoSnapshotDivergente
          ? `A confirmação de desconto elevado perdeu a validade após alteração do valor negociado (${formatarCentavos(valorFinalCentavos)}). Confirme novamente antes de salvar.`
          : `Desconto elevado de ${formatarCentavos(descontoCentavos)} (${avalDesconto.percentualDesconto.toFixed(1)}%) exige confirmação explícita antes de salvar ou publicar.`
      );
    }
  }

  const formas = proposta.formas || [];
  if (formas.length === 0) {
    erros.push('Adicione pelo menos uma forma de pagamento à proposta.');
  }

  let somaFormasCentavos = 0;

  formas.forEach((f, idx) => {
    const label = `${obterLabelMeio(f.meio)} (#${idx + 1})`;
    const vRaw = Number(f.valorCentavos);
    const vCent = Number.isFinite(vRaw) ? Math.round(vRaw) : -1;
    if (vCent > 0) {
      somaFormasCentavos += vCent;
    }

    if (!Number.isFinite(vRaw) || vCent <= 0) {
      erros.push(`${label}: o valor deve ser maior que R$ 0,00.`);
    }

    if (f.meio === 'cartao_credito') {
      if (!f.quantidadeParcelas || f.quantidadeParcelas < 1 || f.quantidadeParcelas > 24) {
        erros.push(`${label}: a quantidade de parcelas no cartão de crédito deve estar entre 1 e 24.`);
      }
      if (f.situacao === 'autorizado' && !f.transacaoConfirmada && !f.nsu && !f.codigoAutorizacao) {
        avisos.push(`${label}: marcada como "Autorizado" sem código de autorização/NSU informado.`);
      }
    }

    if (isMeioComCronogramaParcelas(f.meio)) {
      if (!f.quantidadeParcelas || f.quantidadeParcelas < 1) {
        erros.push(`${label}: informe uma quantidade válida de parcelas.`);
      }
      const somaParcelas = (f.parcelas || []).reduce((acc, p) => acc + Math.round(p.valorCentavos || 0), 0);
      if (f.parcelas.length !== f.quantidadeParcelas) {
        erros.push(`${label}: o cronograma de parcelas não corresponde à quantidade definida (${f.quantidadeParcelas}).`);
      } else if (vCent > 0 && somaParcelas !== vCent) {
        erros.push(
          `${label}: a soma das parcelas (${formatarCentavos(somaParcelas)}) diverge do valor desta forma (${formatarCentavos(vCent)}).`
        );
      }
      (f.parcelas || []).forEach((p) => {
        if (!Number.isFinite(p.valorCentavos) || p.valorCentavos <= 0) {
          erros.push(`${label} — Parcela ${p.numero}: valor inválido.`);
        }
        if (p.dataVencimento && !validarDataIso(p.dataVencimento)) {
          erros.push(`${label} — Parcela ${p.numero}: data de vencimento inválida (${p.dataVencimento}).`);
        }
      });
    }

    if (f.dataPrevista && !validarDataIso(f.dataPrevista)) {
      erros.push(`${label}: data prevista inválida (${f.dataPrevista}).`);
    }
    if (f.previsaoLiquidacao && !validarDataIso(f.previsaoLiquidacao)) {
      erros.push(`${label}: previsão de liquidação inválida (${f.previsaoLiquidacao}).`);
    }
    if (f.previsaoRepasse && !validarDataIso(f.previsaoRepasse)) {
      erros.push(`${label}: previsão de repasse inválida (${f.previsaoRepasse}).`);
    }
    if (f.prazoDiasCorridos !== null && f.prazoDiasCorridos !== undefined && f.prazoDiasCorridos < 0) {
      erros.push(`${label}: prazo em dias corridos não pode ser negativo.`);
    }

    if (f.meio === 'parceria' && !f.parceiroIdentificacao?.trim() && !f.descricaoAcordo?.trim()) {
      avisos.push(`${label}: recomenda-se identificar o parceiro ou descrever o acordo de parceria.`);
    }

    if (f.situacao === 'recebido_parcialmente') {
      const rec = Math.round(f.valorRecebidoCentavos || 0);
      if (rec <= 0 || rec >= vCent) {
        erros.push(`${label}: para "Recebido parcialmente", o valor recebido deve ser maior que zero e menor que o valor total da forma.`);
      }
    }
  });

  const diferencaCentavos = valorFinalCentavos - somaFormasCentavos;
  if (diferencaCentavos !== 0) {
    if (diferencaCentavos > 0) {
      erros.push(
        `Faltam ${formatarCentavos(diferencaCentavos)} para completar o valor negociado de ${formatarCentavos(valorFinalCentavos)} (soma atual: ${formatarCentavos(somaFormasCentavos)}).`
      );
    } else {
      erros.push(
        `A soma das formas de pagamento (${formatarCentavos(somaFormasCentavos)}) excede o valor negociado (${formatarCentavos(valorFinalCentavos)}) em ${formatarCentavos(Math.abs(diferencaCentavos))}.`
      );
    }
  }

  return {
    valido: erros.length === 0,
    erros,
    avisos,
    somaFormasCentavos,
    valorFinalCentavos,
    diferencaCentavos,
    valorBaseOrcamentoCentavos,
    valorEsperadoPropostaCentavos,
    descontoElevado: avalDesconto.descontoElevado,
    percentualDescontoProposta: avalDesconto.percentualDesconto,
    exigeConfirmacaoDescontoElevado:
      avalDesconto.exigeConfirmacao && !confirmacaoDescontoValida && !proposta.aprovada,
  };
}

/**
 * Validação completa de orçamento (itens + desconto geral + propostas V3),
 * garantindo hierarquia única antes de salvar, publicar, aprovar ou gerar contrato.
 */
export function validarOrcamentoCompletoV3(params: {
  itens: Array<{ nome?: string; quantidade?: number; valor?: number }>;
  descontoGeralCentavos: number;
  ocultarValorTotal?: boolean;
  propostas: PropostaComercialCanonica[];
  exigirConfirmacaoDescontoElevado?: boolean;
}): {
  valido: boolean;
  erros: string[];
  hierarquia: HierarquiaOrcamentoCentavos;
} {
  const erros: string[] = [];
  const valItens = validarItensOrcamento(params.itens);
  if (!valItens.valido) {
    erros.push(...valItens.erros);
  }

  const modo = params.ocultarValorTotal ? 'alternativas' : 'cumulativo';
  const subtotalCent = calcularSubtotalItensCentavos(params.itens, modo);
  if (!Number.isFinite(params.descontoGeralCentavos) || params.descontoGeralCentavos < 0) {
    erros.push('O desconto geral do orçamento não pode ser negativo.');
  } else if (modo === 'cumulativo' && Math.round(params.descontoGeralCentavos) > subtotalCent) {
    erros.push(
      `O desconto geral (${formatarCentavos(params.descontoGeralCentavos)}) não pode exceder o subtotal dos procedimentos (${formatarCentavos(subtotalCent)}).`
    );
  }

  const hierarquia = calcularHierarquiaOrcamento({
    itens: params.itens,
    descontoGeralCentavos: Math.max(0, Math.round(params.descontoGeralCentavos || 0)),
    modoProcedimentos: modo,
  });

  if (modo === 'cumulativo') {
    if (hierarquia.valorFinalOrcamentoCentavos <= 0 && valItens.valido) {
      erros.push('O valor final do orçamento deve ser maior que R$ 0,00.');
    }
    if (!Array.isArray(params.propostas) || params.propostas.length === 0) {
      erros.push('Configure ao menos uma proposta comercial para o orçamento.');
    } else {
      for (const prop of params.propostas) {
        const res = validarPropostaComercial(prop, {
          valorFinalOrcamentoCentavos: hierarquia.valorFinalOrcamentoCentavos,
          exigirConfirmacaoDescontoElevado: params.exigirConfirmacaoDescontoElevado ?? true,
          ignorarDivergenciaBaseSeAprovada: true,
        });
        if (!res.valido) {
          erros.push(`Proposta "${prop.titulo}": ${res.erros[0]}`);
        }
      }
    }
  }

  return {
    valido: erros.length === 0,
    erros,
    hierarquia,
  };
}

export function validarItensOrcamento(
  itens: Array<{ nome?: string; quantidade?: number; valor?: number }>
): { valido: boolean; erros: string[] } {
  const erros: string[] = [];
  if (!Array.isArray(itens) || itens.length === 0) {
    erros.push('Adicione pelo menos um procedimento ao orçamento.');
    return { valido: false, erros };
  }
  itens.forEach((it, idx) => {
    if (!it.nome || !it.nome.trim()) {
      erros.push(`Procedimento na linha ${idx + 1} está sem descrição.`);
    }
    if (!it.quantidade || Number(it.quantidade) <= 0) {
      erros.push(`Procedimento "${it.nome || `#${idx + 1}`}" possui quantidade inválida.`);
    }
    if (it.valor === undefined || it.valor === null || Number(it.valor) < 0 || Number.isNaN(Number(it.valor))) {
      erros.push(`Procedimento "${it.nome || `#${idx + 1}`}" possui valor inválido.`);
    }
  });
  const algumComValor = itens.some((it) => Number(it.valor || 0) > 0);
  if (!algumComValor) {
    erros.push('Informe ao menos um procedimento com valor maior que R$ 0,00.');
  }
  return { valido: erros.length === 0, erros };
}

// ============================================================================
// 8. APRESENTAÇÃO CONTRATUAL, CRONOGRAMA AGRUPADO E DESCRIÇÕES AUTOMÁTICAS
// ============================================================================

export function gerarResumoFinanceiroContratual(propostaRaw: PropostaComercialCanonica): ResumoFinanceiroContratual {
  const proposta = recalcularPropostaComercial(propostaRaw);
  const totalContratadoCentavos = proposta.valorFinalCentavos;

  let valorAutorizadoCartaoCentavos = 0;
  let valorLiquidadoCartaoCentavos = 0;
  let valorAguardandoCartaoCentavos = 0;
  let valorFinanciamentoExternoCentavos = 0;
  let valorRepasseCapimRecebidoCentavos = 0;
  let valorParceriaCentavos = 0;
  let valorRecebidoEfetivoCentavos = 0;
  let saldoDiretoClinicaCentavos = 0;
  let valorAReceberOperadorasCentavos = 0;
  let valorAReceberFinanceirasCentavos = 0;

  const blocos: ResumoFinanceiroContratual['blocos'] = [];
  const cronograma: LinhaCronogramaContratual[] = [];

  for (const forma of proposta.formas) {
    if (forma.valorCentavos <= 0) continue;
    const meioNome = obterLabelMeio(forma.meio);
    const finalidadeLabel = forma.finalidade ? LABELS_FINALIDADE[forma.finalidade] : undefined;
    const sitLabel = obterLabelSituacao(forma.situacao);
    const obrigacaoDiretaClinica = isMeioPagamentoDiretoClinica(forma.meio);

    // 1. Acúmulo por categoria financeira oficial (Req 9, 11, 13)
    if (isMeioCartao(forma.meio)) {
      if (forma.situacao === 'autorizado') {
        valorAutorizadoCartaoCentavos += forma.valorCentavos;
        valorAReceberOperadorasCentavos += forma.valorCentavos;
      } else if (forma.situacao === 'liquidado_operadora') {
        valorLiquidadoCartaoCentavos += forma.valorCentavos;
        valorRecebidoEfetivoCentavos += forma.valorCentavos;
      } else if (forma.situacao === 'aguardando_transacao') {
        valorAguardandoCartaoCentavos += forma.valorCentavos;
      }
    } else if (forma.meio === 'financiamento_capim') {
      if (forma.situacao !== 'recusado') {
        valorFinanciamentoExternoCentavos += forma.valorCentavos;
      }
      if (forma.situacao === 'repasse_recebido') {
        const rep = forma.repasseRecebidoCentavos && forma.repasseRecebidoCentavos > 0 ? forma.repasseRecebidoCentavos : forma.valorCentavos;
        valorRepasseCapimRecebidoCentavos += rep;
        valorRecebidoEfetivoCentavos += rep;
      } else if (forma.situacao === 'aprovado' || forma.situacao === 'formalizado') {
        valorAReceberFinanceirasCentavos += forma.valorCentavos;
      }
    } else if (forma.meio === 'parceria') {
      // Parceria NUNCA entra como recebimento em dinheiro!
      valorParceriaCentavos += forma.valorCentavos;
    } else {
      // PIX, PIX Parcelado, Boleto Parcelado, Dinheiro — obrigação direta do paciente perante a clínica
      const parcelasValidas = forma.parcelas && forma.parcelas.length > 0 ? forma.parcelas : gerarParcelasForma(forma);
      for (const p of parcelasValidas) {
        if (p.situacao === 'cancelado') continue;
        if (p.situacao === 'recebido') {
          valorRecebidoEfetivoCentavos += p.valorCentavos;
        } else if (p.situacao === 'recebido_parcialmente') {
          const rec = Math.max(0, Math.min(p.valorCentavos, Math.round(p.valorRecebidoCentavos || 0)));
          valorRecebidoEfetivoCentavos += rec;
          saldoDiretoClinicaCentavos += p.valorCentavos - rec;
        } else {
          saldoDiretoClinicaCentavos += p.valorCentavos;
        }
      }
    }

    // 2. Bloco estruturado de apresentação contratual (SEM duplicar cartão em dois cards!)
    const valoresParcelas = (forma.parcelas || []).map((p) => p.valorCentavos);
    const resumoParc = resumirDistribuicaoParcelas(
      valoresParcelas.length > 0 ? valoresParcelas : distribuirParcelasCentavos(forma.valorCentavos, forma.quantidadeParcelas)
    );

    let resumoPrincipal = formatarCentavos(forma.valorCentavos);
    let detalheVencimento = '';

    if (forma.meio === 'cartao_credito') {
      resumoPrincipal =
        forma.quantidadeParcelas > 1
          ? `${formatarCentavos(forma.valorCentavos)} em ${resumoParc}`
          : `${formatarCentavos(forma.valorCentavos)} à vista no cartão de crédito`;
      detalheVencimento = 'Vencimentos conforme a fatura do cartão';
    } else if (forma.meio === 'cartao_debito') {
      resumoPrincipal = `${formatarCentavos(forma.valorCentavos)} no cartão de débito`;
      detalheVencimento = forma.dataPrevista ? `Data prevista: ${formatarDataIsoParaBr(forma.dataPrevista)}` : 'Liquidação via débito';
    } else if (forma.meio === 'pix') {
      resumoPrincipal = formatarCentavos(forma.valorCentavos);
      detalheVencimento = forma.dataPrevista
        ? `Vencimento: ${formatarDataIsoParaBr(forma.dataPrevista)}`
        : forma.prazoDiasCorridos
          ? `Prazo: ${forma.prazoDiasCorridos} dias corridos`
          : 'Pagamento via PIX';
    } else if (forma.meio === 'dinheiro') {
      resumoPrincipal = formatarCentavos(forma.valorCentavos);
      detalheVencimento = forma.dataPrevista
        ? `Data prevista: ${formatarDataIsoParaBr(forma.dataPrevista)}`
        : 'Pagamento em dinheiro na clínica';
    } else if (forma.meio === 'pix_parcelado' || forma.meio === 'boleto_parcelado') {
      resumoPrincipal = `${formatarCentavos(forma.valorCentavos)} em ${resumoParc}`;
      const primeiraData = forma.parcelas?.[0]?.dataVencimento || forma.dataPrevista;
      const freqLabel =
        forma.frequencia === 'semanal'
          ? 'semanais'
          : forma.frequencia === 'a_cada_10_dias'
            ? 'a cada 10 dias'
            : forma.frequencia === 'quinzenal' || forma.frequencia === 'a_cada_15_dias'
              ? 'a cada 15 dias'
              : forma.frequencia === 'a_cada_20_dias'
                ? 'a cada 20 dias'
                : forma.frequencia === 'a_cada_30_dias'
                  ? 'a cada 30 dias'
                  : forma.frequencia === 'personalizado_dias' && forma.intervaloDiasPersonalizado
                    ? `a cada ${forma.intervaloDiasPersonalizado} dias`
                    : forma.frequencia === 'manual'
                      ? 'conforme datas definidas'
                      : 'mensais';
      detalheVencimento = primeiraData
        ? `Parcelas ${freqLabel}, 1º vencimento em ${formatarDataIsoParaBr(primeiraData)}`
        : `Parcelas ${freqLabel} conforme cronograma`;
    } else if (forma.meio === 'parceria') {
      resumoPrincipal = `${formatarCentavos(forma.valorCentavos)} (compensação por parceria)`;
      const detalhesP = [
        forma.parceiroIdentificacao ? `Parceiro: ${forma.parceiroIdentificacao}` : null,
        forma.descricaoAcordo ? forma.descricaoAcordo : null,
        forma.prazoCumprimento ? `Prazo: ${formatarDataIsoParaBr(forma.prazoCumprimento)}` : null,
      ].filter(Boolean);
      detalheVencimento = detalhesP.join(' • ') || 'Compensação sem desembolso em dinheiro';
    } else if (forma.meio === 'financiamento_capim') {
      resumoPrincipal =
        forma.quantidadeParcelas > 1
          ? `${formatarCentavos(forma.valorCentavos)} via Financiamento Capim (${forma.quantidadeParcelas} parcelas junto à financeira)`
          : `${formatarCentavos(forma.valorCentavos)} via Financiamento Capim`;
      detalheVencimento = [
        'Obrigação do paciente perante a financeira Capim (não constitui cobrança direta pela clínica)',
        forma.condicoesContratadas ? forma.condicoesContratadas : null,
      ]
        .filter(Boolean)
        .join(' • ');
    }

    blocos.push({
      id: forma.id,
      meio: forma.meio,
      meioNome,
      finalidadeLabel,
      valorCentavos: forma.valorCentavos,
      valor: centavosParaReais(forma.valorCentavos),
      resumoPrincipal,
      detalheVencimento,
      situacao: forma.situacao,
      situacaoLabel: sitLabel,
      obrigacaoDiretaClinica,
    });

    // 3. Cronograma contratual (Req 10):
    // - Cartão: SEMPRE agrupado em 1 única linha/bloco por transação, SEM QR Code PIX!
    // - PIX Parcelado / Boleto Parcelado: parcelas individuais com vencimento e valor exatos!
    // - PIX único / Dinheiro / Parceria / Capim: 1 linha clara!
    if (isMeioCartao(forma.meio)) {
      const descCartao =
        forma.meio === 'cartao_debito'
          ? `${meioNome}${finalidadeLabel ? ` (${finalidadeLabel})` : ''}`
          : `${meioNome}${finalidadeLabel ? ` (${finalidadeLabel})` : ''} — ${resumoParc}`;
      cronograma.push({
        id: forma.id,
        obrigacaoId: forma.obrigacaoId,
        formaId: forma.id,
        numero: cronograma.length + 1,
        agrupado: true,
        meio: forma.meio,
        meioNome,
        descricao: descCartao,
        detalheParcelamento: resumoParc,
        vencimento: forma.meio === 'cartao_debito' ? (forma.dataPrevista ? formatarDataIsoParaBr(forma.dataPrevista) : 'Débito à vista') : 'Fatura do cartão',
        dataVencimentoIso: null,
        valorCentavos: forma.valorCentavos,
        valor: centavosParaReais(forma.valorCentavos),
        situacao: forma.situacao,
        situacaoLabel: sitLabel,
        permiteQrCodePix: false,
        obrigacaoDiretaClinica: false,
        responsavelFinanceiro: 'operadora_cartao',
        quantidadeParcelas: forma.quantidadeParcelas,
        parcelasResumo: resumoParc,
      });
    } else if (isMeioComCronogramaParcelas(forma.meio)) {
      const parcelasList = forma.parcelas && forma.parcelas.length > 0 ? forma.parcelas : gerarParcelasForma(forma);
      for (const p of parcelasList) {
        const isPixPendente = forma.meio === 'pix_parcelado' && p.situacao !== 'recebido' && p.situacao !== 'cancelado';
        cronograma.push({
          id: p.id,
          obrigacaoId: p.obrigacaoId,
          formaId: forma.id,
          numero: cronograma.length + 1,
          agrupado: false,
          meio: forma.meio,
          meioNome,
          descricao: `${meioNome}${finalidadeLabel ? ` (${finalidadeLabel})` : ''} — Parcela ${p.numero}/${p.totalParcelas}`,
          vencimento: p.dataVencimento ? formatarDataIsoParaBr(p.dataVencimento) : 'A definir',
          dataVencimentoIso: p.dataVencimento || null,
          valorCentavos: p.valorCentavos,
          valor: centavosParaReais(p.valorCentavos),
          situacao: p.situacao,
          situacaoLabel: obterLabelSituacao(p.situacao),
          permiteQrCodePix: isPixPendente,
          obrigacaoDiretaClinica: true,
          responsavelFinanceiro: 'paciente_clinica',
        });
      }
    } else {
      const p0 = forma.parcelas?.[0];
      const dataVencIso = p0?.dataVencimento || forma.dataPrevista || null;
      let vencTexto = dataVencIso ? formatarDataIsoParaBr(dataVencIso) : 'Conforme acordo';
      if (forma.meio === 'parceria') {
        vencTexto = forma.prazoCumprimento ? formatarDataIsoParaBr(forma.prazoCumprimento) : 'Conforme acordo de parceria';
      } else if (forma.meio === 'financiamento_capim') {
        vencTexto = 'Conforme contrato com a financeira Capim';
      }

      const isPixPendente = forma.meio === 'pix' && forma.situacao !== 'recebido' && forma.situacao !== 'cancelado';

      cronograma.push({
        id: p0?.id || forma.id,
        obrigacaoId: p0?.obrigacaoId || forma.obrigacaoId,
        formaId: forma.id,
        numero: cronograma.length + 1,
        agrupado: false,
        meio: forma.meio,
        meioNome,
        descricao:
          forma.meio === 'financiamento_capim'
            ? `${meioNome} (${forma.quantidadeParcelas}x junto à financeira)`
            : forma.meio === 'parceria'
              ? `${meioNome}${forma.parceiroIdentificacao ? ` — ${forma.parceiroIdentificacao}` : ''}`
              : `${meioNome}${finalidadeLabel ? ` (${finalidadeLabel})` : ''}`,
        vencimento: vencTexto,
        dataVencimentoIso: forma.meio === 'pix' || forma.meio === 'dinheiro' ? dataVencIso : null,
        valorCentavos: forma.valorCentavos,
        valor: centavosParaReais(forma.valorCentavos),
        situacao: forma.situacao,
        situacaoLabel: sitLabel,
        permiteQrCodePix: isPixPendente,
        obrigacaoDiretaClinica,
        responsavelFinanceiro:
          forma.meio === 'financiamento_capim'
            ? 'financeira_capim'
            : forma.meio === 'parceria'
              ? 'parceria'
              : 'paciente_clinica',
      });
    }
  }

  const valorEntradaCentavos = proposta.formas
    .filter((f) => f.finalidade === 'entrada' || f.finalidade === 'sinal')
    .reduce((acc, f) => acc + Math.max(0, Math.round(f.valorCentavos || 0)), 0);
  const valorDistribuidoCentavos = proposta.formas.reduce(
    (acc, f) => acc + Math.max(0, Math.round(f.valorCentavos || 0)),
    0
  );
  const saldoADistribuirCentavos = Math.max(0, totalContratadoCentavos - valorDistribuidoCentavos);
  const valorAReceberTotalCentavos =
    saldoDiretoClinicaCentavos +
    valorAReceberOperadorasCentavos +
    valorAReceberFinanceirasCentavos +
    valorAguardandoCartaoCentavos;

  return {
    totalContratadoCentavos,
    totalContratado: centavosParaReais(totalContratadoCentavos),
    valorAutorizadoCartaoCentavos,
    valorAutorizadoCartao: centavosParaReais(valorAutorizadoCartaoCentavos),
    valorLiquidadoCartaoCentavos,
    valorLiquidadoCartao: centavosParaReais(valorLiquidadoCartaoCentavos),
    valorAguardandoCartaoCentavos,
    valorAguardandoCartao: centavosParaReais(valorAguardandoCartaoCentavos),
    valorFinanciamentoExternoCentavos,
    valorFinanciamentoExterno: centavosParaReais(valorFinanciamentoExternoCentavos),
    valorRepasseCapimRecebidoCentavos,
    valorRepasseCapimRecebido: centavosParaReais(valorRepasseCapimRecebidoCentavos),
    valorParceriaCentavos,
    valorParceria: centavosParaReais(valorParceriaCentavos),
    valorRecebidoEfetivoCentavos,
    valorRecebidoEfetivo: centavosParaReais(valorRecebidoEfetivoCentavos),
    saldoDiretoClinicaCentavos,
    saldoDiretoClinica: centavosParaReais(saldoDiretoClinicaCentavos),
    valorAReceberOperadorasCentavos,
    valorAReceberOperadoras: centavosParaReais(valorAReceberOperadorasCentavos),
    valorAReceberFinanceirasCentavos,
    valorAReceberFinanceiras: centavosParaReais(valorAReceberFinanceirasCentavos),
    valorEntradaCentavos,
    valorEntrada: centavosParaReais(valorEntradaCentavos),
    valorDistribuidoCentavos,
    valorDistribuido: centavosParaReais(valorDistribuidoCentavos),
    saldoADistribuirCentavos,
    saldoADistribuir: centavosParaReais(saldoADistribuirCentavos),
    valorAReceberTotalCentavos,
    valorAReceberTotal: centavosParaReais(valorAReceberTotalCentavos),
    blocos,
    cronograma,
  };
}

/**
 * Validação estrita de consistência financeira contratual (bloqueia emissão/formalização em caso de divergência).
 * Garante que o Total Contratado do quadro oficial, a Proposta V3, a soma das formas e o total do contrato
 * sejam matematicamente idênticos até o último centavo.
 */
export function validarConsistenciaFinanceiraContrato(params: {
  totalContratoCentavos: number;
  propostaV3?: PropostaComercialCanonica | null;
  resumoContratual?: ResumoFinanceiroContratual | null;
}): { valido: boolean; erros: string[] } {
  const erros: string[] = [];
  const totalContrato = Math.round(params.totalContratoCentavos || 0);
  if (totalContrato <= 0) {
    erros.push('Valor total contratado inválido ou zerado.');
  }

  if (params.propostaV3) {
    const p = recalcularPropostaComercial(params.propostaV3);
    const somaFormas = p.formas.reduce((acc, f) => acc + Math.round(f.valorCentavos || 0), 0);
    if (p.valorFinalCentavos !== totalContrato) {
      erros.push(
        `Divergência financeira bloqueada: valor final da proposta (${formatarCentavos(p.valorFinalCentavos)}) difere do total do contrato (${formatarCentavos(totalContrato)}).`
      );
    }
    if (somaFormas !== p.valorFinalCentavos) {
      erros.push(
        `Divergência financeira bloqueada: soma das formas de pagamento (${formatarCentavos(somaFormas)}) difere do valor final contratado (${formatarCentavos(p.valorFinalCentavos)}).`
      );
    }
    for (const f of p.formas) {
      if (f.valorCentavos <= 0) {
        erros.push(`Forma de pagamento ${obterLabelMeio(f.meio)} possui valor inválido ou zerado.`);
      }
      if (Array.isArray(f.parcelas) && f.parcelas.length > 0) {
        const somaP = f.parcelas.reduce((acc, item) => acc + Math.round(item.valorCentavos || 0), 0);
        if (somaP !== f.valorCentavos) {
          erros.push(
            `Divergência nas parcelas de ${obterLabelMeio(f.meio)}: soma das parcelas (${formatarCentavos(somaP)}) difere do valor da forma (${formatarCentavos(f.valorCentavos)}).`
          );
        }
      }
    }
  }

  if (params.resumoContratual) {
    const resTotal = Math.round(params.resumoContratual.totalContratadoCentavos || 0);
    if (resTotal !== totalContrato) {
      erros.push(
        `Divergência financeira bloqueada: "Total contratado" da composição oficial (${formatarCentavos(resTotal)}) difere do total do contrato (${formatarCentavos(totalContrato)}).`
      );
    }
  }

  return { valido: erros.length === 0, erros };
}

/**
 * Gera descrição comercial limpa e determinística a partir dos dados estruturados.
 * NUNCA usa "Forma 1", "Forma 2", "Entrada obrigatória", "PIX final", "Parcelamento restante"
 * e NUNCA inclui taxas internas ou nomes de operadoras/maquininhas.
 */
export function gerarDescricaoEstruturadaProposta(proposta: PropostaComercialCanonica): string {
  const resumo = gerarResumoFinanceiroContratual(proposta);
  if (resumo.blocos.length === 0) {
    return `Valor negociado: ${formatarCentavos(proposta.valorFinalCentavos)}`;
  }
  const partes = resumo.blocos.map((b) => {
    const prefixoFin = b.finalidadeLabel ? ` (${b.finalidadeLabel})` : '';
    const vencInfo =
      b.meio === 'pix' && b.detalheVencimento.startsWith('Vencimento:')
        ? ` — ${b.detalheVencimento}`
        : b.meio === 'pix_parcelado' || b.meio === 'boleto_parcelado'
          ? ` (${b.detalheVencimento})`
          : '';
    return `${b.meioNome}${prefixoFin}: ${b.resumoPrincipal}${vencInfo}`;
  });
  return partes.join(' + ');
}

export function gerarTextoWhatsAppProposta(proposta: PropostaComercialCanonica, incluirSituacao = false): string {
  const resumo = gerarResumoFinanceiroContratual(proposta);
  const linhas: string[] = [];
  for (const b of resumo.blocos) {
    const fin = b.finalidadeLabel ? ` (${b.finalidadeLabel})` : '';
    linhas.push(`• *${b.meioNome}${fin}:* ${b.resumoPrincipal}`);
    if (b.detalheVencimento) {
      linhas.push(`  ${b.detalheVencimento}`);
    }
    if (incluirSituacao) {
      linhas.push(`  Situação: ${b.situacaoLabel}`);
    }
  }
  if (proposta.observacoesAdicionais?.trim()) {
    linhas.push(`  _${proposta.observacoesAdicionais.trim()}_`);
  }
  return linhas.join('\n');
}

// ============================================================================
// 9. SIMULAÇÃO FINANCEIRA INTERNA & SANITIZAÇÃO CONFIDENCIAL (REQ 12)
// ============================================================================

export function calcularSimulacaoFinanceiraInterna(
  propostaRaw: PropostaComercialCanonica,
  operadoras: OperadoraCartao[] = [],
  operadoraPadrao?: OperadoraCartao | null
): SimulacaoFinanceiraInterna {
  const proposta = recalcularPropostaComercial(propostaRaw);
  const resumo = gerarResumoFinanceiroContratual(proposta);

  let valorBrutoCartaoCentavos = 0;
  let valorDescontadoTaxasCentavos = 0;
  let valoresPrevistosOutrosMeiosCentavos = 0;
  let valorCompensacaoParceriaCentavos = 0;
  const detalhesCartoes: SimulacaoFinanceiraInterna['detalhesCartoes'] = [];

  for (const f of proposta.formas) {
    if (f.valorCentavos <= 0) continue;

    if (isMeioCartao(f.meio)) {
      const isDebito = f.meio === 'cartao_debito';
      const opId = f._interno?.operadoraId || operadoraPadrao?.id || 'infinitepay';
      const op = operadoras.find((o) => o.id === opId) || operadoraPadrao || null;
      const calc = calcularTaxaCartao(op, f.quantidadeParcelas, centavosParaReais(f.valorCentavos), isDebito);

      const taxaPerc =
        typeof f._interno?.taxaEstimadaPercentual === 'number' && f._interno.taxaEstimadaPercentual >= 0 && f._interno.taxaEstimadaPercentual < 50
          ? f._interno.taxaEstimadaPercentual
          : calc.taxaPercentual;
      const taxaCentavos = Math.round((f.valorCentavos * taxaPerc) / 100);
      const liqCentavos = Math.max(0, f.valorCentavos - taxaCentavos);

      valorBrutoCartaoCentavos += f.valorCentavos;
      valorDescontadoTaxasCentavos += taxaCentavos;
      detalhesCartoes.push({
        formaId: f.id,
        operadoraId: op?.id || opId,
        operadoraNome: op?.nome || f._interno?.operadoraNome || 'Operadora',
        parcelas: f.quantidadeParcelas,
        isDebito,
        valorBrutoCentavos: f.valorCentavos,
        taxaPercentual: taxaPerc,
        taxaValorCentavos: taxaCentavos,
        valorLiquidoCentavos: liqCentavos,
      });
    } else if (f.meio === 'parceria') {
      valorCompensacaoParceriaCentavos += f.valorCentavos;
    } else {
      valoresPrevistosOutrosMeiosCentavos += f.valorCentavos;
    }
  }

  const liquidoEstimadoCartaoCentavos = Math.max(0, valorBrutoCartaoCentavos - valorDescontadoTaxasCentavos);
  const receitaLiquidaTotalEstimadaCentavos = liquidoEstimadoCartaoCentavos + valoresPrevistosOutrosMeiosCentavos;
  const taxaMediaPercentual =
    valorBrutoCartaoCentavos > 0
      ? Number(((valorDescontadoTaxasCentavos / valorBrutoCartaoCentavos) * 100).toFixed(2))
      : 0;

  return {
    temCartao: detalhesCartoes.length > 0,
    valorBrutoCartaoCentavos,
    valorBrutoCartao: centavosParaReais(valorBrutoCartaoCentavos),
    taxaMediaPercentual,
    valorDescontadoTaxasCentavos,
    valorDescontadoTaxas: centavosParaReais(valorDescontadoTaxasCentavos),
    liquidoEstimadoCartaoCentavos,
    liquidoEstimadoCartao: centavosParaReais(liquidoEstimadoCartaoCentavos),
    valoresPrevistosOutrosMeiosCentavos,
    valoresPrevistosOutrosMeios: centavosParaReais(valoresPrevistosOutrosMeiosCentavos),
    valorCompensacaoParceriaCentavos,
    valorCompensacaoParceria: centavosParaReais(valorCompensacaoParceriaCentavos),
    receitaLiquidaTotalEstimadaCentavos,
    receitaLiquidaTotalEstimada: centavosParaReais(receitaLiquidaTotalEstimadaCentavos),
    valoresEfetivamenteRecebidosCentavos: resumo.valorRecebidoEfetivoCentavos,
    valoresEfetivamenteRecebidos: centavosParaReais(resumo.valorRecebidoEfetivoCentavos),
    detalhesCartoes,
  };
}

const CHAVES_INTERNAS_SENSIVEIS = new Set([
  '_interno',
  'operadoraId',
  'operadoraNome',
  'operadoraCartaoId',
  'operadoraCartao',
  'taxaEstimadaPercentual',
  'taxaEstimadaCentavos',
  'taxaCartaoPercentual',
  'taxaCartaoValor',
  'valorLiquidoEstimadoCentavos',
  'valorLiquido',
  'simulacaoInterna',
  'margemInterna',
]);

/**
 * Remove recursivamente TODAS as informações confidenciais de taxas internas e operadoras
 * de qualquer objeto/payload destinado a PDFs, contratos, WhatsApp ou páginas públicas.
 */
export function sanitizarObjetoParaPublico<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizarObjetoParaPublico(item)) as unknown as T;
  }
  if (typeof input === 'object') {
    const limpo: Record<string, any> = {};
    for (const [k, v] of Object.entries(input as Record<string, any>)) {
      if (CHAVES_INTERNAS_SENSIVEIS.has(k)) continue;
      limpo[k] = sanitizarObjetoParaPublico(v);
    }
    return limpo as T;
  }
  return input;
}

export function sanitizarPropostaParaPublico(proposta: PropostaComercialCanonica): PropostaComercialCanonica {
  return sanitizarObjetoParaPublico(proposta);
}

export function sanitizarNegociacaoParaPublico(negociacao: NegociacaoCanonicaV3): NegociacaoCanonicaV3 {
  return sanitizarObjetoParaPublico(negociacao);
}

// ============================================================================
// 10. COMPATIBILIDADE COM REGISTROS LEGADOS (V1 TEXTO, V2 JSON <-> V3 CANÔNICO)
// ============================================================================

function mapearSituacaoLegadaParaV3(
  meio: MeioPagamentoCanonico,
  situacaoLegada?: string | null,
  flags?: { pago?: boolean; quitado?: boolean; comprovado?: boolean; autorizado?: boolean; nsu?: string | null; codigoAutorizacao?: string | null }
): SituacaoPagamentoCanonico {
  const s = String(situacaoLegada || '').toLowerCase().trim();

  if (isMeioCartao(meio)) {
    if (s.includes('estorn')) return 'estornado';
    if (s.includes('recus')) return 'recusado';
    if (s.includes('liquid')) return 'liquidado_operadora';
    // Só marca 'autorizado' se houver confirmação expressa (ou tag legada explícita de autorização)
    if (
      flags?.autorizado ||
      flags?.nsu ||
      flags?.codigoAutorizacao ||
      s === 'autorizado' ||
      s === 'autorizada'
    ) {
      return 'autorizado';
    }
    if (flags?.pago || flags?.quitado) {
      return 'liquidado_operadora';
    }
    return 'aguardando_transacao';
  }

  if (meio === 'financiamento_capim') {
    if (s.includes('repasse')) return 'repasse_recebido';
    if (s.includes('formal')) return 'formalizado';
    if (s.includes('aprov')) return 'aprovado';
    if (s.includes('recus')) return 'recusado';
    return 'aguardando_aprovacao';
  }

  if (meio === 'parceria') {
    if (s.includes('parcial')) return 'cumprido_parcialmente';
    if (s.includes('cumpr')) return 'cumprido';
    if (s.includes('formal')) return 'formalizado';
    return 'aguardando_formalizacao';
  }

  // PIX, PIX parcelado, Boleto parcelado, Dinheiro
  if (s.includes('cancel')) return 'cancelado';
  if (s.includes('vencid')) return 'vencido';
  if (s.includes('parcial')) return 'recebido_parcialmente';
  if (flags?.pago || flags?.quitado || s === 'recebido' || s === 'quitada' || s === 'quitado' || s === 'pago' || s === 'paga') {
    return 'recebido';
  }
  return 'a_vencer';
}

function mapearMetodoLegadoParaV3(metodo?: string | null, tipoCartao?: string | null): MeioPagamentoCanonico {
  const m = String(metodo || '').toLowerCase().trim();
  if (m === 'pix_parcelado' || m.includes('pix parcelado') || m.includes('pix_mensal')) return 'pix_parcelado';
  if (m === 'pix') return 'pix';
  if (m === 'boleto' || m === 'boleto_parcelado' || m.includes('boleto')) return 'boleto_parcelado';
  if (m === 'dinheiro') return 'dinheiro';
  if (m === 'parceria') return 'parceria';
  if (m === 'financiamento_capim' || m.includes('capim')) return 'financiamento_capim';
  if (m === 'cartao_debito' || tipoCartao === 'debito' || m.includes('débito') || m.includes('debito')) return 'cartao_debito';
  if (m === 'cartao' || m === 'cartao_credito' || m.includes('cart') || m.includes('crédito') || m.includes('credito')) return 'cartao_credito';
  return 'pix';
}

/**
 * Converte uma condição legada (v2 `CondicaoPagamento`) em uma `PropostaComercialCanonica` (v3)
 * preservando 100% dos valores, parcelas, datas e situações sem qualquer alteração destrutiva.
 */
export function converterCondicaoLegadaParaPropostaV3(
  cond: any,
  valorBaseCentavosFallback: number = 0
): PropostaComercialCanonica {
  // Se já for uma PropostaComercialCanonica válida (v3)
  if (cond && Array.isArray(cond.formas) && typeof cond.valorFinalCentavos === 'number') {
    return recalcularPropostaComercial(cond as PropostaComercialCanonica);
  }

  const fallbackCent = Math.max(0, Math.round(valorBaseCentavosFallback || 0));
  const valorTotalCentavos =
    typeof cond?.valorTotal === 'number' && cond.valorTotal > 0
      ? reaisParaCentavos(cond.valorTotal)
      : fallbackCent;

  // CORREÇÃO CRÍTICA (BUG R$ 460,00 — DESCONTO DUPLICADO):
  // `cond.valorTotal` já representa o valor FINAL LÍQUIDO da condição.
  // Quando `valorBaseCentavosFallback` também é o valor líquido do orçamento (ex: R$ 5.000,00)
  // e `cond.descontoValor` traz o desconto geral do orçamento (ex: R$ 4.540,00),
  // JAMAIS podemos deixar `valorBase = 500000` e `desconto = 454000`, pois `recalcularPropostaComercial`
  // calcularia `valorFinal = 500000 - 454000 = 46000` (R$ 460,00)!
  // Invariante matemática obrigatória: `valorBaseCentavos - descontoCentavos + acrescimoCentavos === valorTotalCentavos`.
  const descCondRawCent =
    typeof cond?.descontoValor === 'number' && cond.descontoValor > 0
      ? reaisParaCentavos(cond.descontoValor)
      : 0;

  let valorBaseCentavos = fallbackCent > 0 ? fallbackCent : valorTotalCentavos;
  let descontoCentavos = 0;
  let acrescimoCentavos = 0;

  if (fallbackCent > valorTotalCentavos) {
    // Há um desconto específico da proposta em relação ao valor final do orçamento
    valorBaseCentavos = fallbackCent;
    descontoCentavos = fallbackCent - valorTotalCentavos;
  } else if (fallbackCent > 0 && valorTotalCentavos > fallbackCent) {
    // Há um acréscimo específico da proposta em relação ao valor final do orçamento
    valorBaseCentavos = fallbackCent;
    acrescimoCentavos = valorTotalCentavos - fallbackCent;
  } else if (fallbackCent === 0 && descCondRawCent > 0) {
    // Sem fallback informado: preserva desconto explícito somando-o à base para que base - desconto = valorTotal
    valorBaseCentavos = valorTotalCentavos + descCondRawCent;
    descontoCentavos = descCondRawCent;
  } else {
    // fallbackCent === valorTotalCentavos (desconto já foi aplicado no nível 1 do orçamento!)
    // Portanto, no nível 2 (proposta), desconto = 0 e valorFinal === valorTotalCentavos!
    valorBaseCentavos = valorTotalCentavos;
    descontoCentavos = 0;
    acrescimoCentavos = 0;
  }

  const formas: FormaPagamentoComposicao[] = [];
  const tipo = cond?.tipo || 'personalizado';
  const hoje = obterHojeIso();

  if (Array.isArray(cond?.formasCompostas) && cond.formasCompostas.length > 0) {
    for (const fc of cond.formasCompostas) {
      const valCent = reaisParaCentavos(fc.valor);
      if (valCent <= 0) continue;
      const meio = mapearMetodoLegadoParaV3(fc.metodo, fc.tipoCartao);
      const rotuloLower = String(fc.rotulo || '').toLowerCase();
      let finalidade: FinalidadePagamento | null = null;
      if (rotuloLower.includes('entrada')) finalidade = 'entrada';
      else if (rotuloLower.includes('sinal')) finalidade = 'sinal';
      else if (rotuloLower.includes('complemento')) finalidade = 'complemento';
      else if (rotuloLower.includes('saldo') || rotuloLower.includes('restante')) finalidade = 'saldo';

      const situacao = mapearSituacaoLegadaParaV3(meio, fc.situacao, {
        pago: Boolean(fc.pago),
        quitado: Boolean(fc.quitado),
        comprovado: Boolean(fc.comprovado),
        autorizado: Boolean(fc.cartaoAutorizado || fc.autorizacaoConfirmada),
        nsu: fc.nsu,
        codigoAutorizacao: fc.codigoAutorizacao,
      });

      const dataFc = normalizarDataParaIso(fc.dataPrevista || fc.dataVencimento || cond.dataEntrada || cond.dataPrimeiroVencimento);

      formas.push(
        criarFormaPagamento({
          id: fc.id ? `fp_${fc.id}` : undefined,
          meio,
          finalidade,
          valorCentavos: valCent,
          quantidadeParcelas: fc.parcelas || 1,
          dataPrevista: dataFc || (fc.prazoDias ? somarDiasCorridosIso(hoje, fc.prazoDias) : hoje),
          prazoTipo: fc.prazoDias ? 'dias_corridos' : (fc.parcelas || 1) > 1 ? 'mensal' : 'data_fixa',
          prazoDiasCorridos: fc.prazoDias || null,
          diaVencimento: fc.diaVencimento || cond.diaVencimento || null,
          situacao,
          transacaoConfirmada: Boolean(fc.cartaoAutorizado || fc.autorizacaoConfirmada || fc.nsu || fc.codigoAutorizacao),
          nsu: fc.nsu || null,
          codigoAutorizacao: fc.codigoAutorizacao || null,
          _interno: fc.operadoraCartaoId || cond.operadoraCartaoId
            ? { operadoraId: fc.operadoraCartaoId || cond.operadoraCartaoId }
            : null,
        })
      );
    }
  } else if (tipo === 'a_vista') {
    formas.push(
      criarFormaPagamento({
        meio: 'pix',
        valorCentavos: valorTotalCentavos,
        dataPrevista: normalizarDataParaIso(cond.dataEntrada || cond.dataPrimeiroVencimento) || hoje,
        situacao: mapearSituacaoLegadaParaV3('pix', cond.situacaoEntrada, {
          pago: Boolean(cond.pago || cond.pagamentoConfirmado),
          comprovado: Boolean(cond.comprovado),
        }),
      })
    );
  } else if (tipo === 'cartao') {
    const meio: MeioPagamentoCanonico = cond.tipoCartao === 'debito' ? 'cartao_debito' : 'cartao_credito';
    formas.push(
      criarFormaPagamento({
        meio,
        valorCentavos: valorTotalCentavos,
        quantidadeParcelas: cond.parcelas || 1,
        dataPrevista: normalizarDataParaIso(cond.dataPrimeiroVencimento) || hoje,
        situacao: mapearSituacaoLegadaParaV3(meio, cond.situacaoSaldo, {
          autorizado: Boolean(cond.cartaoAutorizado || cond.autorizacaoConfirmada),
          nsu: cond.nsu,
          codigoAutorizacao: cond.codigoAutorizacao,
          pago: Boolean(cond.pago),
        }),
        transacaoConfirmada: Boolean(cond.cartaoAutorizado || cond.autorizacaoConfirmada || cond.nsu || cond.codigoAutorizacao),
        nsu: cond.nsu || null,
        codigoAutorizacao: cond.codigoAutorizacao || null,
        _interno: cond.operadoraCartaoId ? { operadoraId: cond.operadoraCartaoId } : null,
      })
    );
  } else if (tipo === 'entrada_saldo') {
    const entCent = reaisParaCentavos(cond.valorEntrada || 0);
    const saldoCent = Math.max(0, valorTotalCentavos - entCent);
    if (entCent > 0) {
      const mEnt = mapearMetodoLegadoParaV3(cond.metodoEntrada || 'pix');
      formas.push(
        criarFormaPagamento({
          meio: mEnt,
          finalidade: 'entrada',
          valorCentavos: entCent,
          quantidadeParcelas: 1,
          dataPrevista: normalizarDataParaIso(cond.dataEntrada) || hoje,
          situacao: mapearSituacaoLegadaParaV3(mEnt, cond.situacaoEntrada, {
            pago: Boolean(cond.entradaConfirmada),
            autorizado: isMeioCartao(mEnt) && Boolean(cond.cartaoAutorizado || cond.autorizacaoConfirmada),
          }),
          _interno: isMeioCartao(mEnt) && cond.operadoraCartaoId ? { operadoraId: cond.operadoraCartaoId } : null,
        })
      );
    }
    if (saldoCent > 0) {
      const mSal: MeioPagamentoCanonico =
        cond.saldoMetodo === 'pix_parcelado'
          ? (cond.saldoParcelas || 1) > 1
            ? 'pix_parcelado'
            : 'pix'
          : cond.saldoMetodo === 'boleto'
            ? 'boleto_parcelado'
            : cond.saldoMetodo === 'conclusao'
              ? 'pix'
              : 'cartao_credito';
      const isDias = cond.saldoTipoPrazo === 'dias' && Number(cond.saldoPrazoDias) > 0;
      const dataSaldo = normalizarDataParaIso(cond.dataPrimeiroVencimento) || (isDias ? somarDiasCorridosIso(hoje, Number(cond.saldoPrazoDias)) : somarFrequenciaIso(hoje, 1, 'mensal', cond.diaVencimento));
      formas.push(
        criarFormaPagamento({
          meio: mSal,
          finalidade: 'saldo',
          valorCentavos: saldoCent,
          quantidadeParcelas: isDias ? 1 : Math.max(1, cond.saldoParcelas || 1),
          dataPrevista: dataSaldo,
          prazoTipo: isDias ? 'dias_corridos' : (cond.saldoParcelas || 1) > 1 ? 'mensal' : 'data_fixa',
          prazoDiasCorridos: isDias ? Number(cond.saldoPrazoDias) : null,
          diaVencimento: cond.diaVencimento || null,
          situacao: mapearSituacaoLegadaParaV3(mSal, cond.situacaoSaldo, {
            pago: Boolean(cond.saldoConfirmado),
            autorizado: isMeioCartao(mSal) && Boolean(cond.cartaoAutorizado || cond.autorizacaoConfirmada || cond.nsu || cond.codigoAutorizacao),
            nsu: cond.nsu,
            codigoAutorizacao: cond.codigoAutorizacao,
          }),
          transacaoConfirmada: isMeioCartao(mSal) ? Boolean(cond.cartaoAutorizado || cond.autorizacaoConfirmada || cond.nsu || cond.codigoAutorizacao) : undefined,
          _interno: isMeioCartao(mSal) && cond.operadoraCartaoId ? { operadoraId: cond.operadoraCartaoId } : null,
        })
      );
    }
  } else if (tipo === 'pix_parcelado') {
    const entCent = reaisParaCentavos(cond.valorEntrada || 0);
    const saldoCent = Math.max(0, valorTotalCentavos - entCent);
    if (entCent > 0) {
      formas.push(
        criarFormaPagamento({
          meio: 'pix',
          finalidade: 'entrada',
          valorCentavos: entCent,
          dataPrevista: normalizarDataParaIso(cond.dataEntrada) || hoje,
          situacao: mapearSituacaoLegadaParaV3('pix', cond.situacaoEntrada, { pago: Boolean(cond.entradaConfirmada) }),
        })
      );
    }
    if (saldoCent > 0) {
      formas.push(
        criarFormaPagamento({
          meio: 'pix_parcelado',
          valorCentavos: saldoCent,
          quantidadeParcelas: Math.max(1, cond.parcelas || cond.saldoParcelas || 3),
          dataPrevista: normalizarDataParaIso(cond.dataPrimeiroVencimento) || somarFrequenciaIso(hoje, 1, 'mensal', cond.diaVencimento || 10),
          frequencia: 'mensal',
          prazoTipo: 'mensal',
          diaVencimento: cond.diaVencimento || 10,
          situacao: mapearSituacaoLegadaParaV3('pix_parcelado', cond.situacaoSaldo, { pago: Boolean(cond.saldoConfirmado) }),
        })
      );
    }
  } else if (tipo === 'boleto') {
    const entCent = reaisParaCentavos(cond.valorEntrada || 0);
    const saldoCent = Math.max(0, valorTotalCentavos - entCent);
    if (entCent > 0) {
      formas.push(
        criarFormaPagamento({
          meio: mapearMetodoLegadoParaV3(cond.metodoEntrada || 'pix'),
          finalidade: 'entrada',
          valorCentavos: entCent,
          dataPrevista: normalizarDataParaIso(cond.dataEntrada) || hoje,
          situacao: mapearSituacaoLegadaParaV3('pix', cond.situacaoEntrada, { pago: Boolean(cond.entradaConfirmada) }),
        })
      );
    }
    if (saldoCent > 0) {
      formas.push(
        criarFormaPagamento({
          meio: 'boleto_parcelado',
          valorCentavos: saldoCent,
          quantidadeParcelas: Math.max(1, cond.parcelas || cond.saldoParcelas || 1),
          dataPrevista: normalizarDataParaIso(cond.dataPrimeiroVencimento) || somarFrequenciaIso(hoje, 1, 'mensal', cond.diaVencimento || 10),
          frequencia: 'mensal',
          prazoTipo: 'mensal',
          diaVencimento: cond.diaVencimento || 10,
          situacao: mapearSituacaoLegadaParaV3('boleto_parcelado', cond.situacaoSaldo, { pago: Boolean(cond.saldoConfirmado) }),
        })
      );
    }
  } else if (tipo === 'financiamento_capim') {
    const entCent = reaisParaCentavos(cond.valorEntrada || 0);
    const finCent = Math.max(0, valorTotalCentavos - entCent);
    if (entCent > 0) {
      const mEnt = mapearMetodoLegadoParaV3(cond.metodoEntrada || 'pix');
      formas.push(
        criarFormaPagamento({
          meio: mEnt,
          finalidade: 'entrada',
          valorCentavos: entCent,
          dataPrevista: normalizarDataParaIso(cond.dataEntrada) || hoje,
          situacao: mapearSituacaoLegadaParaV3(mEnt, cond.situacaoEntrada, { pago: Boolean(cond.entradaConfirmada) }),
        })
      );
    }
    if (finCent > 0) {
      formas.push(
        criarFormaPagamento({
          meio: 'financiamento_capim',
          valorCentavos: finCent,
          quantidadeParcelas: Math.max(1, cond.parcelas || 12),
          condicoesContratadas: cond.observacoesFinanciamento || null,
          situacao: mapearSituacaoLegadaParaV3('financiamento_capim', cond.situacaoSaldo),
        })
      );
    }
  } else {
    // Fallback seguro: 1 forma com o valor total
    formas.push(
      criarFormaPagamento({
        meio: 'pix',
        valorCentavos: valorTotalCentavos,
        dataPrevista: normalizarDataParaIso(cond?.dataEntrada || cond?.dataPrimeiroVencimento) || hoje,
        situacao: mapearSituacaoLegadaParaV3('pix', cond?.situacaoEntrada || cond?.situacaoSaldo, { pago: Boolean(cond?.pago) }),
      })
    );
  }

  return recalcularPropostaComercial({
    id: cond?.id ? String(cond.id) : gerarIdEstavel('prop'),
    titulo: cond?.titulo || 'Proposta comercial',
    valorBaseCentavos,
    descontoCentavos,
    acrescimoCentavos,
    valorFinalCentavos: valorTotalCentavos,
    valorBase: centavosParaReais(valorBaseCentavos),
    desconto: centavosParaReais(descontoCentavos),
    acrescimo: centavosParaReais(acrescimoCentavos),
    valorFinal: centavosParaReais(valorTotalCentavos),
    formas,
    recomendada: Boolean(cond?.destaque),
    padrao: Boolean(cond?.padrao || cond?.selecionada),
    aprovada: Boolean(cond?.aprovada),
    observacoesAdicionais: null,
  });
}

/**
 * Converte uma `PropostaComercialCanonica` (v3) em uma estrutura `CondicaoPagamento`
 * compatível com leitores legados, embutindo `propostaV3` para consumo canônico sem perda.
 */
export function converterPropostaV3ParaCondicaoCompativel(
  propostaRaw: PropostaComercialCanonica
): Record<string, any> {
  const proposta = recalcularPropostaComercial(propostaRaw);
  const descricao = gerarDescricaoEstruturadaProposta(proposta);
  const resumo = gerarResumoFinanceiroContratual(proposta);

  const formasCompostasCompativeis = proposta.formas.map((f) => {
    let metodoLegado: string = 'pix';
    if (isMeioCartao(f.meio)) metodoLegado = 'cartao';
    else if (f.meio === 'pix_parcelado') metodoLegado = 'pix_parcelado';
    else if (f.meio === 'boleto_parcelado') metodoLegado = 'boleto';
    else if (f.meio === 'dinheiro') metodoLegado = 'dinheiro';
    else if (f.meio === 'parceria') metodoLegado = 'parceria';
    else if (f.meio === 'financiamento_capim') metodoLegado = 'financiamento_capim';

    return {
      id: f.id,
      obrigacaoId: f.obrigacaoId,
      rotulo: f.finalidade ? LABELS_FINALIDADE[f.finalidade] : obterLabelMeio(f.meio),
      metodo: metodoLegado,
      meioCanonico: f.meio,
      valor: f.valor,
      valorCentavos: f.valorCentavos,
      parcelas: f.quantidadeParcelas,
      tipoCartao: f.meio === 'cartao_debito' ? 'debito' : 'credito',
      operadoraCartaoId: f._interno?.operadoraId || undefined,
      diaVencimento: f.diaVencimento || undefined,
      dataPrevista: f.dataPrevista || undefined,
      prazoDias: f.prazoDiasCorridos || undefined,
      situacao: obterLabelSituacao(f.situacao),
      situacaoCanonica: f.situacao,
      cartaoAutorizado: isMeioCartao(f.meio) && (f.situacao === 'autorizado' || f.situacao === 'liquidado_operadora'),
      autorizacaoConfirmada: f.transacaoConfirmada,
      nsu: f.nsu || undefined,
      codigoAutorizacao: f.codigoAutorizacao || undefined,
      pago: f.situacao === 'recebido' || f.situacao === 'liquidado_operadora' || f.situacao === 'repasse_recebido',
      quitado: f.situacao === 'recebido' || f.situacao === 'liquidado_operadora' || f.situacao === 'repasse_recebido',
    };
  });

  // Determina tipo compatível sem forçar entrada_saldo
  let tipoCompativel: string = 'personalizado';
  if (proposta.formas.length === 1) {
    const u = proposta.formas[0];
    if (u.meio === 'pix') tipoCompativel = 'a_vista';
    else if (isMeioCartao(u.meio)) tipoCompativel = 'cartao';
    else if (u.meio === 'pix_parcelado') tipoCompativel = 'pix_parcelado';
    else if (u.meio === 'boleto_parcelado') tipoCompativel = 'boleto';
    else if (u.meio === 'financiamento_capim') tipoCompativel = 'financiamento_capim';
  }

  const descPerc =
    proposta.valorBaseCentavos > 0 && proposta.descontoCentavos > 0
      ? Number(((proposta.descontoCentavos / proposta.valorBaseCentavos) * 100).toFixed(2))
      : 0;

  return {
    id: proposta.id,
    titulo: proposta.titulo,
    tipo: tipoCompativel,
    descontoPercentual: descPerc || undefined,
    descontoValor: proposta.desconto || undefined,
    valorTotal: proposta.valorFinal,
    parcelas: proposta.formas.length === 1 ? proposta.formas[0].quantidadeParcelas : undefined,
    valorParcela:
      proposta.formas.length === 1 && proposta.formas[0].parcelas[0]
        ? proposta.formas[0].parcelas[0].valor
        : undefined,
    operadoraCartaoId: proposta.formas.find((f) => isMeioCartao(f.meio))?._interno?.operadoraId || undefined,
    tipoCartao:
      proposta.formas.length === 1 && isMeioCartao(proposta.formas[0].meio)
        ? proposta.formas[0].meio === 'cartao_debito'
          ? 'debito'
          : 'credito'
        : undefined,
    formasCompostas: formasCompostasCompativeis,
    descricao,
    selecionada: Boolean(proposta.aprovada || proposta.padrao),
    padrao: Boolean(proposta.padrao),
    aprovada: Boolean(proposta.aprovada),
    destaque: Boolean(proposta.recomendada),
    propostaV3: proposta,
    resumoContratual: resumo,
  };
}

/**
 * Serializa `NegociacaoCanonicaV3` em JSON compatível com o campo `formas_pagamento`
 * (contém `versao: 3`, `schemaVersion: 3`, `negociacaoV3` e espelho compatível `condicoes`).
 */
export function serializarNegociacaoV3(negociacao: NegociacaoCanonicaV3): string {
  const propostasRecalc = (negociacao.propostas || []).map(recalcularPropostaComercial);
  const selecionadaId = negociacao.propostaAprovadaId || negociacao.propostaPadraoId || undefined;

  const payload = {
    versao: 3,
    schemaVersion: 3,
    selecionadaId,
    propostaPadraoId: negociacao.propostaPadraoId || null,
    propostaAprovadaId: negociacao.propostaAprovadaId || null,
    negociacaoV3: {
      ...negociacao,
      schemaVersion: 3,
      propostas: propostasRecalc,
    },
    condicoes: propostasRecalc.map((p) => converterPropostaV3ParaCondicaoCompativel(p)),
  };

  return JSON.stringify(payload);
}

/**
 * Tenta extrair `NegociacaoCanonicaV3` diretamente de `formas_pagamento` (string JSON ou objeto),
 * retornando `null` se for um registro legado (v1/v2) para ser convertido via camada de compatibilidade.
 */
export function extrairNegociacaoV3Direta(raw: any): NegociacaoCanonicaV3 | null {
  if (!raw) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.includes('negociacaoV3') && !trimmed.includes('"schemaVersion":3') && !trimmed.includes('"schemaVersion": 3')) {
      return null;
    }
    try {
      const s = trimmed.indexOf('{');
      const e = trimmed.lastIndexOf('}');
      if (s !== -1 && e > s) {
        obj = JSON.parse(trimmed.substring(s, e + 1));
      }
    } catch (_) {
      return null;
    }
  }
  if (obj && typeof obj === 'object') {
    if (obj.schemaVersion === 3 && Array.isArray(obj.propostas)) {
      return {
        ...obj,
        propostas: obj.propostas.map(recalcularPropostaComercial),
      } as NegociacaoCanonicaV3;
    }
    if (obj.negociacaoV3 && obj.negociacaoV3.schemaVersion === 3 && Array.isArray(obj.negociacaoV3.propostas)) {
      return {
        ...obj.negociacaoV3,
        propostas: obj.negociacaoV3.propostas.map(recalcularPropostaComercial),
      } as NegociacaoCanonicaV3;
    }
  }
  return null;
}

/**
 * Ao aprovar uma proposta específica, marca SOMENTE ela como aprovada e preserva
 * todas as demais propostas no histórico (`historicoPropostas`) sem descartá-las (Req 6).
 */
export function aprovarPropostaNaNegociacao(
  negociacao: NegociacaoCanonicaV3,
  propostaId: string,
  aprovadaEmIso: string = new Date().toISOString()
): {
  negociacaoAtualizada: NegociacaoCanonicaV3;
  propostaAprovada: PropostaComercialCanonica;
} {
  const alvo = negociacao.propostas.find((p) => p.id === propostaId) || negociacao.propostas[0];
  if (!alvo) {
    throw new Error('Nenhuma proposta comercial encontrada para aprovação.');
  }

  const propostaAprovada = recalcularPropostaComercial({
    ...alvo,
    aprovada: true,
    aprovadaEm: aprovadaEmIso,
  });

  const naoAprovadas = negociacao.propostas
    .filter((p) => p.id !== propostaAprovada.id)
    .map((p) => ({ ...p, aprovada: false }));

  const historicoExistente = negociacao.historicoPropostas || [];
  const historicoIds = new Set(historicoExistente.map((p) => p.id));
  const historicoAtualizado = [
    ...historicoExistente,
    ...naoAprovadas.filter((p) => !historicoIds.has(p.id)),
  ];

  const negociacaoAtualizada: NegociacaoCanonicaV3 = {
    ...negociacao,
    propostaAprovadaId: propostaAprovada.id,
    propostas: [propostaAprovada],
    historicoPropostas: historicoAtualizado,
  };

  return { negociacaoAtualizada, propostaAprovada };
}

// ============================================================================
// 11. GERAÇÃO IDEMPOTENTE DE LANÇAMENTOS FINANCEIROS (REQ 11 & 13)
// ============================================================================

export interface ObrigacaoFinanceiraLancamento {
  obrigacaoId: string;
  formaId: string;
  parcelaId?: string | null;
  meio: MeioPagamentoCanonico;
  metodoTransacao: string;
  categoriaFinanceira:
    | 'receber_paciente'
    | 'cartao_autorizado'
    | 'cartao_aguardando'
    | 'receber_operadora'
    | 'receber_financeira'
    | 'recebido_efetivo'
    | 'compensacao_parceria'
    | 'estorno';
  statusTransacao: 'pago' | 'pendente' | 'vencido' | 'autorizado' | 'aguardando_repasse' | 'parceria' | 'estornado' | 'cancelado';
  geraInadimplenciaPaciente: boolean;
  contaComoCaixaRecebido: boolean;
  valorCentavos: number;
  valor: number;
  valorRecebidoCentavos: number;
  dataVencimento: string | null;
  dataRecebimento?: string | null;
  contaFinanceiraId?: string | null;
  contaFinanceiraNome?: string | null;
  observacoes?: string | null;
  descricao: string;
  parcelas?: number;
  operadoraId?: string | null;
  taxaCartaoPercentual?: number | null;
  taxaCartaoValor?: number | null;
  valorLiquido?: number | null;
}

/**
 * Converte a proposta aprovada em obrigações financeiras com identificadores estáveis
 * para sincronização idempotente com a tabela `transacoes`, distinguindo:
 * - Valores a receber diretamente do paciente
 * - Transações de cartão autorizadas / a receber das operadoras (SEM gerar inadimplência contra o paciente!)
 * - Valores a receber de financeiras (Capim aprovado != recebido!)
 * - Compensações por parceria (NUNCA recebimento em dinheiro!)
 * - Valores efetivamente recebidos (NUNCA auto-quitados na aprovação/assinatura!)
 */
export function gerarObrigacoesFinanceirasDaProposta(
  propostaRaw: PropostaComercialCanonica,
  tituloTratamento: string,
  operadoras: OperadoraCartao[] = [],
  operadoraPadrao?: OperadoraCartao | null
): ObrigacaoFinanceiraLancamento[] {
  const proposta = recalcularPropostaComercial(propostaRaw);
  const obrigacoes: ObrigacaoFinanceiraLancamento[] = [];
  const prefixo = tituloTratamento?.trim() || 'Tratamento';

  for (const forma of proposta.formas) {
    if (forma.valorCentavos <= 0) continue;

    if (isMeioCartao(forma.meio)) {
      if (forma.situacao === 'recusado') continue;
      const isDebito = forma.meio === 'cartao_debito';
      const opId = forma._interno?.operadoraId || operadoraPadrao?.id || 'infinitepay';
      const op = operadoras.find((o) => o.id === opId) || operadoraPadrao || null;
      const calc = calcularTaxaCartao(op, forma.quantidadeParcelas, forma.valor, isDebito);
      const taxaPerc =
        typeof forma._interno?.taxaEstimadaPercentual === 'number' && forma._interno.taxaEstimadaPercentual >= 0 && forma._interno.taxaEstimadaPercentual < 50
          ? forma._interno.taxaEstimadaPercentual
          : calc.taxaPercentual;
      const taxaCentavos = Math.round((forma.valorCentavos * taxaPerc) / 100);
      const liquidoCentavos = Math.max(0, forma.valorCentavos - taxaCentavos);

      const isLiquidado = forma.situacao === 'liquidado_operadora';
      const isAutorizado = forma.situacao === 'autorizado';
      const isEstornado = forma.situacao === 'estornado';

      const resumoP = resumirDistribuicaoParcelas(distribuirParcelasCentavos(forma.valorCentavos, forma.quantidadeParcelas));
      obrigacoes.push({
        obrigacaoId: forma.obrigacaoId,
        formaId: forma.id,
        parcelaId: null,
        meio: forma.meio,
        metodoTransacao: 'cartao',
        categoriaFinanceira: isEstornado
          ? 'estorno'
          : isLiquidado
            ? 'recebido_efetivo'
            : isAutorizado
              ? 'receber_operadora'
              : 'cartao_aguardando',
        statusTransacao: isEstornado
          ? 'estornado'
          : isLiquidado
            ? 'pago'
            : isAutorizado
              ? 'autorizado'
              : 'pendente',
        // REGRA CRÍTICA (Req 11): Cartão autorizado NÃO gera inadimplência contra o paciente!
        geraInadimplenciaPaciente: false,
        contaComoCaixaRecebido: isLiquidado,
        valorCentavos: forma.valorCentavos,
        valor: forma.valor,
        valorRecebidoCentavos: isLiquidado ? forma.valorCentavos : 0,
        dataVencimento: forma.previsaoLiquidacao || forma.dataPrevista || obterHojeIso(),
        descricao: `${prefixo}: ${obterLabelMeio(forma.meio)} (${resumoP})`,
        parcelas: forma.quantidadeParcelas,
        operadoraId: op?.id || opId,
        taxaCartaoPercentual: taxaPerc,
        taxaCartaoValor: centavosParaReais(taxaCentavos),
        valorLiquido: centavosParaReais(liquidoCentavos),
      });
    } else if (forma.meio === 'parceria') {
      const statusParceriaLabel =
        forma.situacao === 'cumprido'
          ? 'cumprida'
          : forma.situacao === 'cumprido_parcialmente'
            ? 'cumprida_parcialmente'
            : forma.situacao === 'formalizado'
              ? 'formalizada'
              : 'acordada_aguardando_formalizacao';
      obrigacoes.push({
        obrigacaoId: forma.obrigacaoId,
        formaId: forma.id,
        parcelaId: null,
        meio: 'parceria',
        metodoTransacao: 'parceria',
        categoriaFinanceira: 'compensacao_parceria',
        statusTransacao: 'parceria',
        geraInadimplenciaPaciente: false,
        // REGRA CRÍTICA (Req 4 & Seção 6): Parceria NUNCA conta como recebimento de dinheiro nem gera entrada bancária!
        contaComoCaixaRecebido: false,
        valorCentavos: forma.valorCentavos,
        valor: forma.valor,
        valorRecebidoCentavos: 0,
        dataVencimento: normalizarDataParaIso(forma.prazoCumprimento),
        contaFinanceiraId: null,
        contaFinanceiraNome: null,
        observacoes: `[parceria_status:${statusParceriaLabel}]${forma.observacoes ? ` ${forma.observacoes}` : ''}`,
        descricao: `${prefixo}: Parceria${forma.parceiroIdentificacao ? ` — ${forma.parceiroIdentificacao}` : ''}`,
      });
    } else if (forma.meio === 'financiamento_capim') {
      if (forma.situacao === 'recusado') continue;
      const isRepasseRecebido = forma.situacao === 'repasse_recebido';
      const valRepasse = isRepasseRecebido
        ? (forma.repasseRecebidoCentavos && forma.repasseRecebidoCentavos > 0 ? forma.repasseRecebidoCentavos : forma.valorCentavos)
        : 0;
      obrigacoes.push({
        obrigacaoId: forma.obrigacaoId,
        formaId: forma.id,
        parcelaId: null,
        meio: 'financiamento_capim',
        metodoTransacao: 'financiamento_capim',
        categoriaFinanceira: isRepasseRecebido ? 'recebido_efetivo' : 'receber_financeira',
        statusTransacao: isRepasseRecebido ? 'pago' : 'aguardando_repasse',
        geraInadimplenciaPaciente: false,
        // REGRA CRÍTICA (Req 4): Financiamento aprovado NÃO é repasse recebido!
        contaComoCaixaRecebido: isRepasseRecebido,
        valorCentavos: forma.valorCentavos,
        valor: forma.valor,
        valorRecebidoCentavos: valRepasse,
        dataVencimento: forma.previsaoRepasse || forma.dataPrevista || null,
        descricao: `${prefixo}: Financiamento Capim (${forma.quantidadeParcelas}x)`,
        parcelas: forma.quantidadeParcelas,
      });
    } else {
      // PIX, PIX Parcelado, Boleto Parcelado, Dinheiro — obrigação direta do paciente
      const parcelasList = forma.parcelas && forma.parcelas.length > 0 ? forma.parcelas : gerarParcelasForma(forma);
      const hojeRefIso = obterHojeIso();
      for (const p of parcelasList) {
        if (p.situacao === 'cancelado') continue;
        const isRecebido = p.situacao === 'recebido';
        const isParcial = p.situacao === 'recebido_parcialmente';
        const dataVencEff = p.dataVencimento || forma.dataPrevista || hojeRefIso;
        const isVencido = p.situacao === 'vencido' || (!isRecebido && dataVencEff < hojeRefIso);
        const valRec = isRecebido
          ? p.valorCentavos
          : isParcial
            ? Math.max(0, Math.min(p.valorCentavos, Math.round(p.valorRecebidoCentavos ?? forma.valorRecebidoCentavos ?? 0)))
            : 0;
        const contaIdEff = p.contaFinanceiraId ?? forma.contaFinanceiraId ?? null;
        const contaNomeEff = p.contaFinanceiraNome ?? forma.contaFinanceiraNome ?? null;
        const dataRecEff = p.dataRecebimento ?? forma.dataRecebimento ?? (isRecebido || isParcial ? hojeRefIso : null);

        const descParc =
          parcelasList.length > 1
            ? `${prefixo}: ${obterLabelMeio(forma.meio)} (${p.numero}/${p.totalParcelas})`
            : `${prefixo}: ${obterLabelMeio(forma.meio)}${forma.finalidade ? ` (${LABELS_FINALIDADE[forma.finalidade]})` : ''}`;

        const metodoTx =
          forma.meio === 'pix_parcelado'
            ? 'pix_parcelado'
            : forma.meio === 'boleto_parcelado'
              ? 'boleto'
              : forma.meio;

        if (isParcial && valRec > 0 && valRec < p.valorCentavos) {
          // Gera 2 obrigações estáveis: a fração efetivamente recebida (Caixa) + o saldo a vencer/vencido (Receber Paciente)
          obrigacoes.push({
            obrigacaoId: `${p.obrigacaoId}_rec`,
            formaId: forma.id,
            parcelaId: p.id,
            meio: forma.meio,
            metodoTransacao: metodoTx,
            categoriaFinanceira: 'recebido_efetivo',
            statusTransacao: 'pago',
            geraInadimplenciaPaciente: false,
            contaComoCaixaRecebido: true,
            valorCentavos: valRec,
            valor: centavosParaReais(valRec),
            valorRecebidoCentavos: valRec,
            dataVencimento: dataRecEff || dataVencEff,
            dataRecebimento: dataRecEff || hojeRefIso,
            contaFinanceiraId: contaIdEff,
            contaFinanceiraNome: contaNomeEff,
            observacoes: forma.observacoes ?? null,
            descricao: `${descParc} — Recebido parcialmente`,
          });
          const restante = p.valorCentavos - valRec;
          obrigacoes.push({
            obrigacaoId: `${p.obrigacaoId}_saldo`,
            formaId: forma.id,
            parcelaId: p.id,
            meio: forma.meio,
            metodoTransacao: metodoTx,
            categoriaFinanceira: 'receber_paciente',
            statusTransacao: isVencido ? 'vencido' : 'pendente',
            geraInadimplenciaPaciente: true,
            contaComoCaixaRecebido: false,
            valorCentavos: restante,
            valor: centavosParaReais(restante),
            valorRecebidoCentavos: 0,
            dataVencimento: dataVencEff,
            dataRecebimento: null,
            contaFinanceiraId: contaIdEff,
            contaFinanceiraNome: contaNomeEff,
            observacoes: forma.observacoes ?? null,
            descricao: `${descParc} — Saldo restante`,
          });
        } else {
          obrigacoes.push({
            obrigacaoId: p.obrigacaoId,
            formaId: forma.id,
            parcelaId: p.id,
            meio: forma.meio,
            metodoTransacao: metodoTx,
            categoriaFinanceira: isRecebido ? 'recebido_efetivo' : 'receber_paciente',
            statusTransacao: isRecebido ? 'pago' : isVencido ? 'vencido' : 'pendente',
            geraInadimplenciaPaciente: !isRecebido,
            contaComoCaixaRecebido: isRecebido,
            valorCentavos: p.valorCentavos,
            valor: p.valor,
            valorRecebidoCentavos: valRec,
            dataVencimento: dataVencEff,
            dataRecebimento: isRecebido ? (dataRecEff || hojeRefIso) : null,
            contaFinanceiraId: contaIdEff,
            contaFinanceiraNome: contaNomeEff,
            observacoes: forma.observacoes ?? null,
            descricao: descParc,
          });
        }
      }
    }
  }

  return obrigacoes;
}
