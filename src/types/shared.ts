
export interface BaseEntity {
  id: string;
  criadoEm: Date;
  atualizadoEm: Date;
}

export interface Paciente extends BaseEntity {
  nome: string;
  email: string;
  telefone: string;
  idade: number;
  dataNascimento?: Date;
  foto?: string;
  convenio: string;
  origemLead: OrigemLead;
  status: StatusPaciente;
  ultimaConsulta?: string; // Alterado de Date para string
  proximaConsulta?: Date;
  historicoMedico?: string;
  alergias?: string;
  medicamentos?: string;
  observacoes?: string;
  // Campos adicionais
  endereco?: string;
  cpf?: string;
  rg?: string;
  profissao?: string;
  estadoCivil?: string;
  // Campos de arquivamento
  dataArquivamento?: Date;
  motivoArquivamento?: string;
  odontograma?: any;
}

export type OrigemLead = 
  | 'indicacao'
  | 'google'
  | 'facebook'
  | 'instagram'
  | 'site'
  | 'whatsapp'
  | 'panfleto'
  | 'outros'
  | (string & {});

export type StatusPaciente =
  | 'Ativo'
  | 'Pendente'
  | 'Em Tratamento'
  | 'Tratamento Concluido'
  | 'Inativo'
  | 'Arquivado';

export const STATUS_PACIENTE_OPCOES: { value: StatusPaciente; label: string }[] = [
  { value: 'Ativo', label: 'Ativo' },
  { value: 'Pendente', label: 'Pendente' },
  { value: 'Em Tratamento', label: 'Em Tratamento' },
  { value: 'Tratamento Concluido', label: 'Tratamento Concluído' },
];

export interface Consulta extends BaseEntity {
  pacienteId: string;
  pacienteNome?: string;
  data: Date;
  hora: string;
  horaFim?: string;
  duracao: number;
  procedimento: string;
  status: StatusConsulta;
  dentista: string;
  observacoes?: string;
  valor?: number;
  confirmacaoStatus?: ConfirmacaoStatus;
  confirmadoEm?: Date;
  tipo?: 'consulta' | 'retorno';
  isRetorno?: boolean;
  consultaOrigemId?: string;
  // V4.5.0 — Vínculo clínico opcional com plano de tratamento / procedimento / etapa / sessão
  orcamentoId?: string;
  tratamentoProcedimentoId?: string;
  etapaId?: string;
  sessaoPrevistaNumero?: number;
}

export type ConfirmacaoStatus = 'pendente' | 'confirmado' | 'recusado';

export type StatusConsulta = 'agendado' | 'confirmado' | 'realizado' | 'cancelado' | 'faltou' | 'remarcado';

export interface Transacao extends BaseEntity {
  pacienteId: string;
  pacienteNome?: string;
  operadoraCartao?: string;
  dataPagamento?: Date | string;
  consultaId?: string;
  valor: number;
  tipo: TipoTransacao;
  status: StatusTransacao;
  metodoPagamento: MetodoPagamento;
  data: Date;
  vencimento?: Date;
  descricao: string;
  observacoes?: string;
  taxaCartaoPercentual?: number;
  taxaCartaoValor?: number;
  parcelas?: number;
  valorParcela?: number;
  valorLiquido?: number;
  categoria?: string;
  parceiroId?: string;
  parceiroNome?: string;
  valorParceiro?: number;
  orcamentoId?: string;
  contaBancaria?: string;
  contaBancariaNome?: string;
  contaFinanceiraId?: string;
  naturezaMovimento?: string;
  transferenciaId?: string;
  faturaCartaoId?: string;
  recebivelCartaoId?: string;
  conciliado?: boolean;
  conciliadoEm?: Date | string;
  conciliacaoId?: string;
  dataLiquidacao?: Date | string;
  excluidoDuplaTaxaLegado?: boolean;
  comprovantes?: string[];
  comprovanteUrl?: string;
  pagadorDiferente?: boolean;
  pagadorTipo?: 'cnpj' | 'cpf';
  pagadorNome?: string;
  pagadorDocumento?: string;
  pagadorEndereco?: string;
}

export type TipoTransacao = 'receita' | 'despesa';
export type StatusTransacao = 'pago' | 'pendente' | 'vencido' | 'cancelado';
export type MetodoPagamento = 'dinheiro' | 'cartao' | 'pix' | 'pix_parcelado' | 'boleto' | 'transferencia';

export interface AvaliacaoRestauracoesPreexistentes {
  possuiPreexistentes: boolean;
  tipoRestauracao?: string;
  dentesEnvolvidos?: string;
  remocaoPrevista?: boolean;
  condicoesAposRemocao?: string;
  necessidadeTratamentoAdicional?: boolean;
  orcamentoComplementar?: number | string;
  aprovacaoPaciente?: 'sim' | 'nao' | 'pendente' | string;
  dataProximaManutencaoSemestral?: string;
}

export interface Prontuario extends BaseEntity {
  pacienteId: string;
  consultaId?: string;
  data: Date;
  queixaPrincipal: string;
  historiaDoenca: string;
  exameClinico: string;
  diagnostico?: string;
  planoTratamento?: string;
  procedimentosRealizados: string[];
  observacoes?: string;
  anexos?: string[];
  odontograma?: any;
  restauracoesPreexistentes?: AvaliacaoRestauracoesPreexistentes;
  // V4.5.0 — Campos estruturados do Atendimento / Evolução Clínica integrada
  orcamentoId?: string;
  profissionalNome?: string;
  profissionalCro?: string;
  elementosDentarios?: string[];
  regiao?: string;
  tecnicas?: string;
  materiais?: string;
  anestesia?: string;
  intercorrencias?: string;
  condutas?: string;
  orientacoes?: string;
  proximoAtendimento?: string;
  etapasExecutadas?: Array<Record<string, any>>;
  sessoesVinculadasIds?: string[];
  documentoCienciaId?: string;
}

export interface Anamnese extends BaseEntity {
  pacienteId: string;
  data: Date;
  queixaPrincipal: string;
  historiaAtual: string;
  historiaFamiliar?: string;
  historiaMedica?: string;
  alergias?: string;
  medicamentos?: string;
  habitosViciosPositivos?: string;
  habitosViciosNegativos?: string;
  exameExtraBucal?: string;
  exameIntraBucal?: string;
  observacoes?: string;
  anexos?: string[];
  // Campos de assinatura digital
  assinaturaPaciente?: SignatureData;
  assinaturaDoutor?: SignatureData;
  linkAssinatura?: string;
  tokenAssinatura?: string;
  statusAssinatura: StatusAssinatura;
  dataExpiracaoLink?: Date;
}

export interface SignatureData {
  signature: string;
  signerName: string;
  signerRole: 'paciente' | 'dentista';
  timestamp: Date;
  signerInfo?: {
    email?: string;
    cpf?: string;
  };
}

export type StatusAssinatura = 'pendente' | 'paciente_assinado' | 'completo' | 'expirado';

export interface DocumentoPaciente extends BaseEntity {
  pacienteId: string;
  tipo: TipoDocumento;
  nome: string;
  arquivo: string;
  tamanho?: number;
  descricao?: string;
  analiseIa?: string;
  analiseDados?: any;
  analiseStatus?: 'pendente' | 'processando' | 'concluida' | 'erro';
  contratoId?: string;
  orcamentoId?: string;
  assinadoEm?: string;
}

export type TipoDocumento = 'foto' | 'raio-x' | 'exame' | 'receita' | 'atestado' | 'comprovante' | 'outro' | 'contrato';



