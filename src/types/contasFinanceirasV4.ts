export type TipoContaFinanceiraV4 =
  | 'conta_corrente'
  | 'conta_pagamento'
  | 'operadora_cartao'
  | 'cartao_credito_empresarial'
  | 'caixa_fisico'
  | 'poupanca_reserva'
  | 'investimentos'
  | 'financeira_credito'
  | 'outros';

export type CategoriaGrupoContaV4 =
  | 'liquidez'
  | 'reservas'
  | 'operadoras'
  | 'cartoes_empresariais'
  | 'outros';

export type ReferenciaSaldoInicialV4 = 'abertura_dia' | 'encerramento_dia';

export type ModoPreenchimentoMeioV4 = 'automatico' | 'manual_obrigatorio';

export type ModalidadeCartaoV4 = 'debito' | 'credito_avista' | 'credito_parcelado';

export type ModoRepasseCartaoV4 = 'imediato' | 'programado' | 'parcelado' | 'antecipado';

export type StatusRecebivelCartaoV4 =
  | 'autorizado'
  | 'programado'
  | 'antecipado'
  | 'liquidado'
  | 'estornado'
  | 'contestado';

export type StatusFaturaCartaoV4 = 'aberta' | 'fechada' | 'paga_parcial' | 'paga' | 'vencida';

export type NaturezaMovimentoV4 =
  | 'operacional'
  | 'transferencia_saida'
  | 'transferencia_entrada'
  | 'pagamento_fatura'
  | 'repasse_operadora'
  | 'ajuste_conciliacao'
  | 'estorno'
  | 'taxa_embutida_legado';

export interface ContaFinanceiraV4 {
  id: string;
  clinicaId: string;
  userId?: string;
  nome: string;
  instituicao: string;
  tipo: TipoContaFinanceiraV4;
  tipoPersonalizado?: string | null;
  codigoLegado?: string | null;
  cor: string;
  icone: string;
  saldoInicialCentavos: number;
  dataSaldoInicial: string; // ISO timestamptz
  referenciaSaldoInicial: ReferenciaSaldoInicialV4;
  marcoZeroConfirmado: boolean;
  marcoZeroConfirmadoEm?: string | null;
  ultimoSaldoConciliadoCentavos?: number | null;
  dataUltimaConciliacao?: string | null;
  contaDestinoPadraoId?: string | null;
  ativa: boolean;
  arquivadaEm?: string | null;
  observacoes?: string | null;
  chavePix?: string | null;
  tipoChavePix?: string | null;
  agencia?: string | null;
  numeroConta?: string | null;
  titular?: string | null;
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface ContaPadraoMeioPagamentoV4 {
  id: string;
  clinicaId: string;
  meioPagamento: string;
  nomeExibicao: string;
  modoPreenchimento: ModoPreenchimentoMeioV4;
  contaRecebimentoId?: string | null;
  contaOperadoraId?: string | null;
  contaDestinoRepasseId?: string | null;
  tratamentoNaoMonetario: boolean;
  atualizadoEm?: string;
}

export interface OperadoraTaxaConfigV4 {
  id: string;
  clinicaId: string;
  contaOperadoraId: string;
  modalidade: ModalidadeCartaoV4;
  parcelas: number;
  taxaOperadoraBps: number; // 3.49% = 349
  taxaAntecipacaoBps: number;
  prazoRepasseDias: number;
  modoRepasse: ModoRepasseCartaoV4;
}

export interface RecebivelCartaoV4 {
  id: string;
  clinicaId: string;
  transacaoId?: string | null;
  orcamentoId?: string | null;
  contaOperadoraId: string;
  contaDestinoId?: string | null;
  modalidade: ModalidadeCartaoV4;
  modoRepasse: ModoRepasseCartaoV4;
  numeroParcela: number;
  totalParcelas: number;
  valorBrutoCentavos: number;
  taxaOperadoraCentavos: number;
  taxaAntecipacaoCentavos: number;
  valorLiquidoPrevistoCentavos: number;
  dataVenda: string; // YYYY-MM-DD
  dataPrevistaRepasse: string; // YYYY-MM-DD
  dataEfetivaRepasse?: string | null;
  valorEfetivamenteRecebidoCentavos?: number | null;
  diferencaConciliacaoCentavos: number;
  status: StatusRecebivelCartaoV4;
  transacaoLiquidacaoId?: string | null;
  descricao?: string | null;
  idempotencyKey?: string | null;
}

export interface CartaoCreditoConfigV4 {
  contaCartaoId: string;
  clinicaId: string;
  limiteTotalCentavos: number;
  diaFechamento: number;
  diaVencimento: number;
  contaPagamentoPadraoId?: string | null;
  bandeira?: string | null;
  ultimos4Digitos?: string | null;
}

export interface FaturaCartaoV4 {
  id: string;
  clinicaId: string;
  contaCartaoId: string;
  competencia: string; // YYYY-MM
  dataFechamento: string;
  dataVencimento: string;
  valorTotalCentavos: number;
  valorPagoCentavos: number;
  status: StatusFaturaCartaoV4;
  contaPagamentoId?: string | null;
  dataPagamento?: string | null;
  transacaoPagamentoId?: string | null;
}

export interface TransferenciaContaV4 {
  id: string;
  clinicaId: string;
  contaOrigemId: string;
  contaDestinoId: string;
  valorCentavos: number;
  dataTransferencia: string;
  descricao: string;
  transacaoSaidaId?: string | null;
  transacaoEntradaId?: string | null;
  idempotencyKey?: string | null;
  status: 'concluida' | 'estornada';
  criadoPor?: string;
  criadoEm?: string;
}

export interface ExtratoImportadoV4 {
  id: string;
  clinicaId: string;
  contaFinanceiraId: string;
  origemFormato: 'ofx' | 'csv' | 'manual';
  arquivoNome?: string | null;
  fitidOuHash: string;
  dataMovimento: string; // YYYY-MM-DD
  valorCentavos: number;
  tipoSinal: 'credito' | 'debito';
  descricaoBanco: string;
  categoriaSugerida?: string | null;
  statusMatch: 'pendente' | 'conciliado' | 'ignorado' | 'divergente';
  conciliacaoId?: string | null;
}

export interface ConciliacaoBancariaV4 {
  id: string;
  clinicaId: string;
  contaFinanceiraId: string;
  dataReferencia: string;
  saldoRealInformadoCentavos: number;
  saldoCalculadoSistemaCentavos: number;
  diferencaCentavos: number;
  status: 'em_andamento' | 'conciliada' | 'conciliada_com_ajuste';
  observacoes?: string | null;
  conciliadoPor?: string;
  conciliadoEm?: string;
}

export interface AjusteSaldoContaV4 {
  id: string;
  clinicaId: string;
  contaFinanceiraId: string;
  conciliacaoId?: string | null;
  valorAjusteCentavos: number;
  dataAjuste: string;
  motivo: string;
  transacaoAjusteId?: string | null;
  usuarioId?: string;
  usuarioEmail?: string | null;
  criadoEm?: string;
}

export interface ResumoContaFinanceiraV4 {
  conta: ContaFinanceiraV4;
  grupo: CategoriaGrupoContaV4;
  saldoCalculadoCentavos: number;
  entradasAposMarcoZeroCentavos: number;
  saidasAposMarcoZeroCentavos: number;
  ultimoSaldoConciliadoCentavos: number | null;
  dataUltimaConciliacao: string | null;
  diferencaPendenteCentavos: number | null;
  estaConciliada: boolean;
  // Operadora de cartão
  recebiveisFuturosCentavos: number;
  // Cartão empresarial
  limiteTotalCentavos: number;
  limiteUtilizadoCentavos: number;
  limiteDisponivelCentavos: number;
  faturaAtualCentavos: number;
  faturasFuturasCentavos: number;
  // Metadados
  quantidadeMovimentos: number;
  meiosPadraoLabels: string[];
}

export interface IndicadoresPainelContasV4 {
  saldoDisponivelCalculadoCentavos: number;
  saldoConciliadoCentavos: number;
  recebiveisCartaoCentavos: number;
  contasAReceberCentavos: number;
  contasAPagarCentavos: number;
  faturasCartaoCentavos: number;
  valoresNaoConciliadosCentavos: number;
  qtdContasNaoConciliadas: number;
  qtdLancamentosSemConta: number;
  totalSemContaCentavos: number;
}

export const LABELS_TIPO_CONTA_V4: Record<TipoContaFinanceiraV4, string> = {
  conta_corrente: 'Conta Corrente',
  conta_pagamento: 'Conta de Pagamento',
  operadora_cartao: 'Operadora de Cartão',
  cartao_credito_empresarial: 'Cartão de Crédito Empresarial',
  caixa_fisico: 'Caixa Físico',
  poupanca_reserva: 'Poupança e Reserva',
  investimentos: 'Investimentos',
  financeira_credito: 'Financeira de Crédito',
  outros: 'Outro Tipo',
};

export const MEIOS_PAGAMENTO_PADRAO_V4 = [
  { meio: 'pix', nome: 'PIX', suportaOperadora: false, naoMonetarioPadrao: false },
  { meio: 'pix_parcelado', nome: 'PIX Parcelado', suportaOperadora: false, naoMonetarioPadrao: false },
  { meio: 'cartao_credito', nome: 'Cartão de Crédito', suportaOperadora: true, naoMonetarioPadrao: false },
  { meio: 'cartao_debito', nome: 'Cartão de Débito', suportaOperadora: true, naoMonetarioPadrao: false },
  { meio: 'dinheiro', nome: 'Dinheiro', suportaOperadora: false, naoMonetarioPadrao: false },
  { meio: 'boleto_parcelado', nome: 'Boleto Parcelado', suportaOperadora: false, naoMonetarioPadrao: false },
  { meio: 'financiamento_capim', nome: 'Financiamento Capim', suportaOperadora: true, naoMonetarioPadrao: false },
  { meio: 'parceria', nome: 'Parceria (Não Monetário)', suportaOperadora: false, naoMonetarioPadrao: true },
] as const;
