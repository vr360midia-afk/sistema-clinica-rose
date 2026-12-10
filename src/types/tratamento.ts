export type StatusProcedimentoTratamento =
  | 'nao_iniciado'
  | 'em_tratamento'
  | 'parcialmente_realizado'
  | 'pausado'
  | 'suspenso'
  | 'concluido'
  | 'cancelado'
  | 'pre_existente';

export type StatusSessaoTratamento =
  | 'prevista'
  | 'agendada'
  | 'realizada'
  | 'aguardando_confirmacao'
  | 'confirmada'
  | 'cancelada';

export type StatusConfirmacaoSessao =
  | 'pendente'
  | 'confirmado'
  | 'recusado'
  | 'expirado';

export type TipoValorProcedimento =
  | 'nao_informado'
  | 'gratuito'
  | 'contratado'
  | 'adicional_cobrado'
  | 'incluido_tratamento';

export type OrigemProcedimentoClinico =
  | 'orcamento_aprovado'
  | 'ficha_clinica'
  | 'prontuario_adicional'
  | 'adicional_atendimento'
  | 'pre_existente'
  | 'manutencao';

export type StatusEtapaProcedimento =
  | 'pendente'
  | 'em_andamento'
  | 'parcial'
  | 'concluida'
  | 'suspensa'
  | 'cancelada';

export type TipoRegistroLenteRestauracao =
  | 'preexistente'
  | 'planejado'
  | 'contratado'
  | 'realizado'
  | 'manutencao'
  | 'reparo'
  | 'substituicao'
  | 'remocao';

export interface EtapaProcedimento {
  id: string;
  ordem: number;
  titulo: string;
  descricao?: string;
  quantidade_prevista?: number;
  quantidade_realizada?: number;
  elementos_dentarios?: string[];
  data_prevista?: string | null;
  observacoes?: string;
  status: StatusEtapaProcedimento;
  justificativa_cancelamento?: string | null;
  /** Etapas formalizadas/executadas não podem ser alteradas retroativamente */
  formalizada?: boolean;
  sessoes_ids?: string[];
  documento_assinatura_id?: string | null;
}

export interface CondicaoLenteRestauracao {
  tipo_registro: TipoRegistroLenteRestauracao;
  material?: string;
  elementos?: string[];
  data_registro: string;
  proxima_manutencao?: string | null;
  observacoes?: string;
  historico?: Array<{
    data: string;
    tipo_registro: TipoRegistroLenteRestauracao;
    descricao: string;
    profissional?: string;
  }>;
}

export interface DivergenciaContratoInfo {
  tipo: string;
  valor_orcamento?: number;
  valor_contrato?: number;
  contrato_id?: string | null;
  detectado_em?: string;
  revisado?: boolean;
}

export interface ProcedimentoTratamento {
  id: string;
  user_id: string;
  clinica_id: string;
  paciente_id: string;
  orcamento_id?: string | null;
  contrato_id?: string | null;
  proposta_aprovada_id?: string | null;
  plano_titulo?: string | null;
  item_contratado_uid?: string | null;
  origem_clinica?: OrigemProcedimentoClinico;
  tipo_valor?: TipoValorProcedimento;
  procedimento_nome: string;
  procedimento_id?: string | null;
  item_orcamento_index?: number | null;
  quantidade: number;
  quantidade_realizada?: number;
  sessoes_estimadas?: number | null;
  valor_aprovado?: number | null;
  elementos_dentarios?: string[];
  regiao?: string | null;
  data_aprovacao?: string | null;
  etapas?: EtapaProcedimento[];
  divergencia_contrato?: DivergenciaContratoInfo | null;
  condicao_lente_restauracao?: CondicaoLenteRestauracao | null;
  status: StatusProcedimentoTratamento;
  justificativa_cancelamento?: string | null;
  profissional_responsavel_id?: string | null;
  profissional_responsavel_nome?: string | null;
  data_inicio?: string | null;
  data_conclusao?: string | null;
  termo_conclusao_id?: string | null;
  observacoes?: string | null;
  criado_em: string;
  atualizado_em: string;
  sessoes?: SessaoTratamento[];
}

export interface SessaoTratamento {
  id: string;
  tratamento_procedimento_id: string;
  clinica_id: string;
  paciente_id: string;
  prontuario_id?: string | null;
  atendimento_grupo_id?: string | null;
  etapa_id?: string | null;
  etapas_executadas?: Array<{ etapa_id: string; titulo: string; status_apos: StatusEtapaProcedimento }>;
  procedimentos_realizados_detalhes?: Array<{
    tratamento_procedimento_id: string;
    nome: string;
    quantidade?: number;
    elementos?: string[];
  }>;
  numero_sessao: number;
  nome_objetivo: string;
  quantidade_realizada?: number;
  elementos_dentarios?: string[];
  regiao?: string | null;
  data_prevista?: string | null;
  data_realizada?: string | null;
  hora_realizada?: string | null;
  profissional_id?: string | null;
  profissional_nome: string;
  profissional_cro?: string | null;
  descricao_atos?: string | null;
  tecnicas?: string | null;
  materiais?: string | null;
  anestesia?: string | null;
  evolucao_clinica?: string | null;
  intercorrencias?: string | null;
  condutas?: string | null;
  orientacoes_fornecidas?: string | null;
  observacoes_clinicas?: string | null;
  proximos_passos?: string | null;
  proximo_atendimento?: string | null;
  documento_ciencia_id?: string | null;
  modalidade_assinatura?: 'individual_etapa' | 'consolidada_sessao' | null;
  status_assinatura_doc?: string;
  justificativa_assinatura_indisponivel?: string | null;
  status: StatusSessaoTratamento;
  justificativa_cancelamento?: string | null;
  consulta_id?: string | null;
  anexos?: Array<{ nome: string; url: string; tipo?: string }>;
  data_prevista_anterior?: string | null;
  motivo_reagendamento?: string | null;
  criado_em: string;
  atualizado_em: string;
  concluido_em?: string | null;
  confirmacao?: ConfirmacaoSessao | null;
}

export interface ConfirmacaoSessao {
  id: string;
  sessao_id: string;
  paciente_id: string;
  clinica_id: string;
  token: string;
  token_expira_em: string;
  status: StatusConfirmacaoSessao;
  declaracao_texto: string;
  observacoes_paciente?: string | null;
  concorda_realizacao?: boolean | null;
  assinatura_base64?: string | null;
  assinante_nome?: string | null;
  assinante_cpf?: string | null;
  ip_origem?: string | null;
  user_agent?: string | null;
  assinado_em?: string | null;
  hash_integridade?: string | null;
  documento_clinico_id?: string | null;
  criado_em: string;
}

export interface HistoricoTratamento {
  id: string;
  tratamento_procedimento_id?: string | null;
  sessao_id?: string | null;
  clinica_id: string;
  usuario_id: string;
  usuario_nome?: string | null;
  acao: string;
  dados_anteriores?: any;
  dados_novos?: any;
  justificativa?: string | null;
  criado_em: string;
}

export interface ModeloEtapasTratamento {
  id: string;
  user_id: string;
  nome: string;
  categoria?: string | null;
  etapas: Array<{
    ordem: number;
    titulo: string;
    descricao?: string;
    quantidade_prevista?: number;
  }>;
  criado_em: string;
  atualizado_em: string;
}
