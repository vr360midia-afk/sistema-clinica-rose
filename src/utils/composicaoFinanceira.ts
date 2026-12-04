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

export type FrequenciaParcelas = 'unico' | 'semanal' | 'quinzenal' | 'mensal';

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
}

export interface FormaPagamentoComposicao {
  id: string;
  obrigacaoId: string;
  meio: MeioPagamentoCanonico;
  finalidade?: FinalidadePagamento | null;
  valorCentavos: number;
  valor: number;
  situacao: SituacaoPagamentoCanonico;
  valorRecebidoCentavos?: number;

  // Datas, prazo e parcelamento
  dataPrevista?: string | null; // YYYY-MM-DD
  prazoTipo?: TipoPrazoPagamento | null;
  prazoDiasCorridos?: number | null;
  frequencia?: FrequenciaParcelas | null;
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

export function somarDiasCorridosIso(dataBaseIso: string, diasCorridos: number): string {
  const norm = normalizarDataParaIso(dataBaseIso) || obterHojeIso();
  const [y, m, d] = norm.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  dt.setDate(dt.getDate() + Math.round(diasCorridos));
  return normalizarDataParaIso(dt) || norm;
}

export function somarFrequenciaIso(
  dataBaseIso: string,
  indiceParcelaZeroBased: number,
  frequencia: FrequenciaParcelas = 'mensal',
  diaFixo?: number | null
): string {
  const norm = normalizarDataParaIso(dataBaseIso) || obterHojeIso();
  if (indiceParcelaZeroBased <= 0) return norm;
  const [y, m, d] = norm.split('-').map(Number);
  const base = new Date(y, m - 1, d, 12, 0, 0);
  if (frequencia === 'semanal') {
    return somarDiasCorridosIso(norm, indiceParcelaZeroBased * 7);
  }
  if (frequencia === 'quinzenal') {
    return somarDiasCorridosIso(norm, indiceParcelaZeroBased * 15);
  }
  if (frequencia === 'mensal') {
    const prox = somarMesesSeguro(base, indiceParcelaZeroBased, diaFixo || d);
    return normalizarDataParaIso(prox) || norm;
  }
  return norm;
}

export function obterHojeIso(): string {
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
    | 'diaVencimento'
    | 'situacao'
    | 'valorRecebidoCentavos'
  >,
  parcelasExistentes?: ParcelaComposicao[]
): ParcelaComposicao[] {
  const maxParcelas = forma.meio === 'cartao_credito' ? 24 : forma.meio === 'cartao_debito' || forma.meio === 'pix' || forma.meio === 'dinheiro' || forma.meio === 'parceria' ? 1 : 60;
  const qtd = Math.max(1, Math.min(maxParcelas, Math.round(forma.quantidadeParcelas || 1)));
  const valoresCentavos = distribuirParcelasCentavos(forma.valorCentavos, qtd);
  const freq: FrequenciaParcelas = forma.frequencia || (qtd > 1 ? 'mensal' : 'unico');

  let baseData = normalizarDataParaIso(forma.dataPrevista) || obterHojeIso();
  if (forma.prazoTipo === 'dias_corridos' && forma.prazoDiasCorridos && forma.prazoDiasCorridos > 0 && !forma.dataPrevista) {
    baseData = somarDiasCorridosIso(obterHojeIso(), forma.prazoDiasCorridos);
  }

  return valoresCentavos.map((valCent, idx) => {
    const numero = idx + 1;
    const existente = parcelasExistentes?.[idx];
    const parcelaId = existente?.id || `${forma.id}-p${numero}`;
    const obrigacaoId = existente?.obrigacaoId || `${forma.obrigacaoId}-p${numero}`;

    let dataVenc: string | null = null;
    if (isMeioCartao(forma.meio)) {
      dataVenc = null; // Cartão segue fatura do cartão
    } else if (existente?.dataVencimento && validarDataIso(existente.dataVencimento)) {
      dataVenc = existente.dataVencimento;
    } else if (qtd === 1) {
      dataVenc =
        forma.prazoTipo === 'dias_corridos' && forma.prazoDiasCorridos && forma.prazoDiasCorridos > 0
          ? somarDiasCorridosIso(normalizarDataParaIso(forma.dataPrevista) || obterHojeIso(), forma.prazoDiasCorridos)
          : baseData;
    } else {
      dataVenc = somarFrequenciaIso(baseData, idx, freq, forma.diaVencimento);
    }

    const situacaoValida =
      existente?.situacao && SITUACOES_POR_MEIO[forma.meio].includes(existente.situacao)
        ? existente.situacao
        : forma.situacao;

    return {
      id: parcelaId,
      obrigacaoId,
      numero,
      totalParcelas: qtd,
      valorCentavos: valCent,
      valor: centavosParaReais(valCent),
      dataVencimento: dataVenc,
      situacao: situacaoValida,
      valorRecebidoCentavos: existente?.valorRecebidoCentavos ?? (qtd === 1 ? forma.valorRecebidoCentavos : undefined),
      dataRecebimento: existente?.dataRecebimento ?? null,
    };
  });
}

export function criarFormaPagamento(params: {
  meio: MeioPagamentoCanonico;
  valorCentavos: number;
  finalidade?: FinalidadePagamento | null;
  quantidadeParcelas?: number;
  dataPrevista?: string | null;
  prazoTipo?: TipoPrazoPagamento | null;
  prazoDiasCorridos?: number | null;
  frequencia?: FrequenciaParcelas | null;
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

  let situacao = params.situacao || obterSituacaoPadraoPorMeio(params.meio);
  if (!SITUACOES_POR_MEIO[params.meio].includes(situacao)) {
    situacao = obterSituacaoPadraoPorMeio(params.meio);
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

  const dataPrevista =
    params.dataPrevista !== undefined
      ? normalizarDataParaIso(params.dataPrevista)
      : params.meio === 'parceria' || params.meio === 'financiamento_capim'
        ? null
        : obterHojeIso();

  const frequencia: FrequenciaParcelas =
    params.frequencia || (quantidadeParcelas > 1 ? 'mensal' : 'unico');

  const formaBase: FormaPagamentoComposicao = {
    id,
    obrigacaoId,
    meio: params.meio,
    finalidade: params.finalidade ?? null,
    valorCentavos,
    valor: centavosParaReais(valorCentavos),
    situacao,
    valorRecebidoCentavos: params.valorRecebidoCentavos,
    dataPrevista,
    prazoTipo: params.prazoTipo ?? (quantidadeParcelas > 1 ? 'mensal' : 'data_fixa'),
    prazoDiasCorridos: params.prazoDiasCorridos ?? null,
    frequencia,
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
    formalizadoEm: situacao === 'formalizado' || situacao === 'repasse_recebido' ? obterHojeIso() : null,
    previsaoRepasse: normalizarDataParaIso(params.previsaoRepasse),
    repasseRecebidoCentavos: params.repasseRecebidoCentavos ?? null,
    dataRepasseRecebido: situacao === 'repasse_recebido' ? obterHojeIso() : null,
    observacoes: params.observacoes ?? null,
    _interno: params._interno ?? null,
  };

  formaBase.parcelas = gerarParcelasForma(formaBase);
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
 * e portanto NUNCA pode ter seu valor alterado automaticamente pela redistribuição.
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
 * Retorna o ID da forma de pagamento responsável por absorver automaticamente o saldo restante.
 * Padrão: a última forma editável (não recebida/autorizada).
 */
export function obterFormaSaldoId(proposta: PropostaComercialCanonica): string | null {
  const formas = proposta.formas || [];
  if (formas.length === 0) return null;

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
 * Recalcula automaticamente em tempo real a forma designada para absorver o saldo
 * (padrão: última forma editável), preservando integralmente pagamentos já recebidos/autorizados.
 */
export function redistribuirSaldoAutomatico(
  propostaRaw: PropostaComercialCanonica,
  opcoes?: {
    formaAlteradaId?: string | null;
    permitirAjusteOutraSeEditouSaldo?: boolean;
  }
): PropostaComercialCanonica {
  if (propostaRaw.aprovada) return propostaRaw;

  const baseRecalc = recalcularPropostaComercial(propostaRaw);
  const formas = baseRecalc.formas || [];
  if (formas.length === 0) return baseRecalc;

  const valorFinal = baseRecalc.valorFinalCentavos;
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
    atualizada.parcelas = gerarParcelasForma(atualizada);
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
    // Se o usuário editou diretamente a forma de saldo, absorve a diferença na outra forma editável mais recente
    const outrasEditaveis = formas.filter(
      (f) => f.id !== formaSaldoId && !isFormaPagamentoProtegida(f)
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
    atualizada.parcelas = gerarParcelasForma(atualizada);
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
 * Sincroniza uma proposta comercial com o valor final oficial do orçamento (FONTE ÚNICA DE VERDADE).
 * - NUNCA modifica propostas já aprovadas.
 * - Atualiza valorBaseCentavos = valorFinalOrcamentoCentavos.
 * - Recalcula valorFinalCentavos = valorBase - desconto + acrescimo.
 * - Redistribui automaticamente o saldo restante na forma de saldo designada (padrão: última forma editável),
 *   sem jamais alterar pagamentos já recebidos ou autorizados.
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
      ? proposta.formas
      : [
          criarFormaPagamento({
            meio: 'pix',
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
 * recalculando automaticamente o valor final e redistribuindo o saldo restante em tempo real.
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

  const atualizada: PropostaComercialCanonica = {
    ...(mudouValorNegociado ? invalidarConfirmacaoDescontoElevado(proposta) : proposta),
    valorBaseCentavos: base,
    descontoCentavos: desconto,
    acrescimoCentavos: acrescimo,
    valorFinalCentavos: novoFinal,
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
          : forma.frequencia === 'quinzenal'
            ? 'quinzenais'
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
    blocos,
    cronograma,
  };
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

  const valorTotalCentavos =
    typeof cond?.valorTotal === 'number' && cond.valorTotal > 0
      ? reaisParaCentavos(cond.valorTotal)
      : Math.max(0, Math.round(valorBaseCentavosFallback));
  const descontoCentavos =
    typeof cond?.descontoValor === 'number' && cond.descontoValor > 0
      ? reaisParaCentavos(cond.descontoValor)
      : valorBaseCentavosFallback > valorTotalCentavos
        ? valorBaseCentavosFallback - valorTotalCentavos
        : 0;
  const valorBaseCentavos = Math.max(valorTotalCentavos, valorBaseCentavosFallback || valorTotalCentavos + descontoCentavos);
  const acrescimoCentavos = valorTotalCentavos > valorBaseCentavos ? valorTotalCentavos - valorBaseCentavos : 0;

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
  statusTransacao: 'pago' | 'pendente' | 'autorizado' | 'aguardando_repasse' | 'parceria' | 'estornado' | 'cancelado';
  geraInadimplenciaPaciente: boolean;
  contaComoCaixaRecebido: boolean;
  valorCentavos: number;
  valor: number;
  valorRecebidoCentavos: number;
  dataVencimento: string | null;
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
      obrigacoes.push({
        obrigacaoId: forma.obrigacaoId,
        formaId: forma.id,
        parcelaId: null,
        meio: 'parceria',
        metodoTransacao: 'parceria',
        categoriaFinanceira: 'compensacao_parceria',
        statusTransacao: 'parceria',
        geraInadimplenciaPaciente: false,
        // REGRA CRÍTICA (Req 4): Parceria NUNCA conta como recebimento de dinheiro!
        contaComoCaixaRecebido: false,
        valorCentavos: forma.valorCentavos,
        valor: forma.valor,
        valorRecebidoCentavos: 0,
        dataVencimento: normalizarDataParaIso(forma.prazoCumprimento),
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
      for (const p of parcelasList) {
        if (p.situacao === 'cancelado') continue;
        const isRecebido = p.situacao === 'recebido';
        const isParcial = p.situacao === 'recebido_parcialmente';
        const valRec = isRecebido
          ? p.valorCentavos
          : isParcial
            ? Math.max(0, Math.min(p.valorCentavos, Math.round(p.valorRecebidoCentavos || 0)))
            : 0;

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
          // Gera 2 obrigações estáveis: a fração efetivamente recebida (Caixa) + o saldo a vencer (Receber Paciente)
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
            dataVencimento: p.dataRecebimento || p.dataVencimento || obterHojeIso(),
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
            statusTransacao: 'pendente',
            geraInadimplenciaPaciente: true,
            contaComoCaixaRecebido: false,
            valorCentavos: restante,
            valor: centavosParaReais(restante),
            valorRecebidoCentavos: 0,
            dataVencimento: p.dataVencimento || obterHojeIso(),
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
            statusTransacao: isRecebido ? 'pago' : 'pendente',
            geraInadimplenciaPaciente: !isRecebido,
            contaComoCaixaRecebido: isRecebido,
            valorCentavos: p.valorCentavos,
            valor: p.valor,
            valorRecebidoCentavos: valRec,
            dataVencimento: p.dataVencimento || obterHojeIso(),
            descricao: descParc,
          });
        }
      }
    }
  }

  return obrigacoes;
}
