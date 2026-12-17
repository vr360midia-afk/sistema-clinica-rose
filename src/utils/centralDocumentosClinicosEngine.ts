/**
 * V4.4.0 — MOTOR DA CENTRAL DE DOCUMENTOS CLÍNICOS, CONSENTIMENTOS E ORIENTAÇÕES
 *
 * Baseado integralmente em Biblioteca_modelos_clinicos_Antigravity_V4.4.0.docx:
 * - Importa os 23 modelos ativos + 3 complementos (01, 03–23, 25, 26, 27) como
 *   registros editáveis, versionados, pesquisáveis e favoráveis.
 * - PRESERVA 100% INTOCADOS os 2 termos oficiais já existentes na clínica:
 *     * Modelo 02 — TCLE Lentes em Resina (src/utils/tcleLentesResina.ts + contratoEngine.ts)
 *     * Modelo 24 — Termo de Autorização de Uso de Imagem (src/utils/termoUsoImagem.ts + AssinarContrato.tsx)
 * - Todos os modelos iniciais chegam como PENDENTE DE REVISÃO CLÍNICA E JURÍDICA
 *   (minutas próprias, não certificadas pelo CFO ou CRO).
 * - Referências oficiais conferidas: Resolução CFO 118/2012 (Arts. 11 IV/X, 17, 18 I),
 *   Manual do Prontuário CFO, CRO-AL, CDC (Lei 8.078/1990), LGPD (Lei 13.709/2018),
 *   Lei 13.787/2018 (guarda mínima de 20 anos), Lei 14.063/2020 (Arts. 13 e 14) e MP 2.200-2/2001.
 */

import { dataParaIsoMaceio, formatarHoraBrMaceio, hojeIsoMaceio } from '@/utils/dateMaceio';

export type GrupoDocumentoClinico =
  | 'consentimento_previo'
  | 'orientacao_pos_procedimento'
  | 'acompanhamento_clinico'
  | 'documentacao_complementar'
  | 'registro_interno';

export type StatusDocumentoCentral =
  | 'rascunho'
  | 'revisao_pendente'
  | 'assinatura_profissional_pendente'
  | 'assinatura_paciente_pendente'
  | 'concluido'
  | 'recusa_registrada'
  | 'cancelado'
  | 'substituido';

export type StatusRevisaoClinica = 'pendente_revisao' | 'aprovado_clinico';
export type StatusRevisaoJuridica = 'pendente_revisao' | 'aprovado_juridico';
export type NivelAssinaturaTecnico =
  | 'simples_com_trilha_auditoria'
  | 'avancada_verificada'
  | 'qualificada_icp_brasil';

export type ObrigatoriedadeCampo = 'obrigatorio' | 'opcional' | 'oculto' | 'condicional';
export type TipoCampoModelo = 'texto' | 'textarea' | 'data' | 'selecao' | 'checkbox' | 'assinatura';
export type ModoCriacaoDocumento = 'do_zero' | 'modelo_existente' | 'avulso' | 'importado';
export type ModoEmissaoDocumento = 'guiado' | 'rapido' | 'texto_livre';

export type ModoAssinaturaDocumento =
  | 'sem_assinatura'
  | 'somente_paciente'
  | 'somente_profissional'
  | 'paciente_e_profissional'
  | 'responsavel_legal';

export interface ConfigAssinaturaDocumento {
  modo: ModoAssinaturaDocumento;
  exigeProfissional: boolean;
  exigePaciente: boolean;
  exigeResponsavelLegal: boolean;
  responsavelLegalNome?: string;
  responsavelLegalCpf?: string;
  responsavelLegalParentesco?: string;
  testemunhas?: Array<{ id: string; nome: string; documento?: string; opcional?: boolean }>;
  multiplosSignatarios?: Array<{ id: string; papel: string; nome?: string; documento?: string; obrigatorio?: boolean }>;
}

export interface PosicaoAssinaturaPdfConfig {
  id: string;
  papel: string;
  pagina: number;
  xPercent: number;
  yPercent: number;
  larguraPercent: number;
}

export type OrigemDadoCampo =
  | 'cadastro_paciente'
  | 'anamnese'
  | 'prontuario'
  | 'ficha_clinica'
  | 'planejamento'
  | 'orcamento_aprovado'
  | 'procedimentos_vinculados'
  | 'atendimento_atual'
  | 'configuracoes_clinica'
  | 'cadastro_profissional'
  | 'sugestao_modelo'
  | 'manual';

export interface CondicaoExibicaoCampo {
  campoChave: string;
  operador: 'preenchido' | 'igual' | 'contem';
  valor?: string;
}

export interface AssinaturaExtraConfig {
  id: string;
  papel: string;
  nome?: string;
  documento?: string;
}

export interface ImagemDocumentoConfig {
  id: string;
  /** Caminho privado no Storage (preferencial — evita Base64 pesado no banco) */
  storagePath?: string;
  /** Preview local temporário ou dataUrl leve */
  dataUrl: string;
  legenda?: string;
  larguraPercent?: number;
  alinhamento?: 'left' | 'center' | 'right';
}

export interface ConfigVisualDocumento {
  subtitulo?: string;
  usarIdentidadeClinica?: boolean;
  cabecalhoPersonalizado?: string;
  rodapePersonalizado?: string;
  tamanhoFonte?: 'pequeno' | 'normal' | 'grande';
  espacamentoLinhas?: 'compacto' | 'normal' | 'amplo';
  alinhamentoPadrao?: 'left' | 'center' | 'right' | 'justify';
  imagens?: ImagemDocumentoConfig[];
  assinaturasExtras?: AssinaturaExtraConfig[];
  configAssinatura?: ConfigAssinaturaDocumento;
  pdfOriginalStoragePath?: string;
  pdfOriginalNome?: string;
  pdfOriginalTotalPaginas?: number;
  posicoesAssinaturaPdf?: PosicaoAssinaturaPdfConfig[];
}

export interface VariavelAutomaticaCatalogo {
  chave: string;
  rotulo: string;
  categoria: 'paciente' | 'responsavel' | 'profissional' | 'clinica' | 'atendimento';
}

/**
 * Catálogo completo das 19 variáveis automáticas pesquisáveis (Seção 5)
 * Nunca inventa dados: quando ausente no cadastro/prontuário, deixa vazio ou solicita confirmação.
 */
export const VARIAVEIS_AUTOMATICAS_CATALOGO: VariavelAutomaticaCatalogo[] = [
  { chave: 'nome_paciente', rotulo: 'Nome do paciente', categoria: 'paciente' },
  { chave: 'cpf_paciente', rotulo: 'CPF do paciente', categoria: 'paciente' },
  { chave: 'rg_paciente', rotulo: 'RG do paciente', categoria: 'paciente' },
  { chave: 'data_nascimento_paciente', rotulo: 'Data de nascimento', categoria: 'paciente' },
  { chave: 'idade_paciente', rotulo: 'Idade do paciente', categoria: 'paciente' },
  { chave: 'endereco_paciente', rotulo: 'Endereço do paciente', categoria: 'paciente' },
  { chave: 'telefone_paciente', rotulo: 'Telefone do paciente', categoria: 'paciente' },
  { chave: 'email_paciente', rotulo: 'E-mail do paciente', categoria: 'paciente' },
  { chave: 'nome_responsavel_legal', rotulo: 'Nome do responsável legal', categoria: 'responsavel' },
  { chave: 'cpf_responsavel_legal', rotulo: 'CPF do responsável legal', categoria: 'responsavel' },
  { chave: 'nome_profissional', rotulo: 'Nome da profissional', categoria: 'profissional' },
  { chave: 'cro_profissional', rotulo: 'CRO da profissional', categoria: 'profissional' },
  { chave: 'dados_clinica', rotulo: 'Dados da clínica', categoria: 'clinica' },
  { chave: 'cnpj_clinica', rotulo: 'CNPJ da clínica', categoria: 'clinica' },
  { chave: 'procedimentos_realizados', rotulo: 'Procedimentos', categoria: 'atendimento' },
  { chave: 'regiao_tratada', rotulo: 'Elementos dentários', categoria: 'atendimento' },
  { chave: 'data_procedimento', rotulo: 'Data do atendimento', categoria: 'atendimento' },
  { chave: 'data_emissao', rotulo: 'Data atual', categoria: 'atendimento' },
  { chave: 'numero_documento', rotulo: 'Número do documento', categoria: 'atendimento' },
];

export const LABELS_MODO_ASSINATURA: Record<ModoAssinaturaDocumento, string> = {
  paciente_e_profissional: 'Paciente e profissional',
  somente_paciente: 'Somente paciente',
  somente_profissional: 'Somente profissional',
  responsavel_legal: 'Responsável legal (e profissional)',
  sem_assinatura: 'Sem assinatura (informativo / declaração)',
};

export interface CampoVariavelModelo {
  chave: string;
  label: string;
  obrigatorio: boolean;
  modoObrigatoriedade?: ObrigatoriedadeCampo;
  visivel?: boolean;
  ordem?: number;
  tipo?: TipoCampoModelo;
  opcoes?: string[];
  placeholder?: string;
  textoAjuda?: string;
  /** Sugestão padrão específica do modelo (editável, removível quando opcional e pendente de revisão profissional) */
  textoPadrao?: string;
  condicaoExibicao?: CondicaoExibicaoCampo | null;
  grupoVisual?: 'essencial' | 'pre_preenchido' | 'complementar';
  origemAuto?:
    | 'nome_paciente'
    | 'identificacao_paciente'
    | 'cpf_paciente'
    | 'telefone_paciente'
    | 'endereco_paciente'
    | 'data_nascimento_paciente'
    | 'nome_profissional'
    | 'cro_profissional'
    | 'nome_clinica'
    | 'telefone_clinica'
    | 'data_emissao'
    | 'data_procedimento'
    | 'data_retorno'
    | 'procedimentos_realizados'
    | 'procedimentos_planejados'
    | 'regiao_tratada'
    | 'diagnostico_prontuario'
    | 'queixa_prontuario'
    | 'avaliacao_prontuario'
    | 'plano_tratamento'
    | 'etapas_executadas'
    | 'etapas_pendentes'
    | 'condutas_prontuario'
    | 'orientacoes_prontuario'
    | 'tecnicas_materiais_prontuario'
    | 'intercorrencias_prontuario'
    | 'alergias_anamnese'
    | 'medicamentos_anamnese';
}

export interface ModeloClinicoBiblioteca {
  id: string;
  userId?: string;
  codigoCatalogo: string;
  grupo: GrupoDocumentoClinico;
  categoria: string;
  categoriaPersonalizada?: string | null;
  origemModelo?: 'biblioteca' | 'personalizado' | 'importado';
  codigoModeloBase?: string | null;
  modoEmissaoPadrao?: ModoEmissaoDocumento;
  configVisual?: ConfigVisualDocumento | null;
  titulo: string;
  subtitulo?: string | null;
  palavrasChave: string[];
  corpoTemplate: string;
  blocoDeclaracao: string;
  camposVariaveis: CampoVariavelModelo[];
  sugestoesRevisao?: string | null;
  exigeAssinaturaPaciente: boolean;
  permiteRecusaSemAssinatura: boolean;
  bloqueiaRetroativo: boolean;
  versao: number;
  modeloAnteriorId?: string | null;
  favorito: boolean;
  statusRevisaoClinica: StatusRevisaoClinica;
  revisadoClinicoPor?: string | null;
  revisadoClinicoEm?: string | null;
  statusRevisaoJuridica: StatusRevisaoJuridica;
  revisadoJuridicoPor?: string | null;
  revisadoJuridicoEm?: string | null;
  referenciasNormativas: string[];
  isModeloInicial: boolean;
  arquivado: boolean;
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface DocumentoClinicoCentral {
  id: string;
  userId: string;
  pacienteId: string;
  pacienteNome: string;
  codigoDocumento: string;
  versao: number;
  documentoAnteriorId?: string | null;
  grupo: GrupoDocumentoClinico;
  codigoCatalogo: string;
  titulo: string;
  modelosUtilizados: Array<{ id: string; codigoCatalogo: string; titulo: string; versao: number }>;
  status: StatusDocumentoCentral;
  dataEmissao: string;
  dataProcedimento?: string | null;
  dataRetorno?: string | null;
  profissionalNome: string;
  profissionalCro?: string | null;
  procedimentosVinculados: Array<{ id: string; nome: string; dataRealizacao?: string; origem?: string }>;
  variaveisPreenchidas: Record<string, string>;
  textoRenderizado: string;
  blocoDeclaracao: string;
  clinicaSnapshot: {
    nomeClinica: string;
    logoUrl?: string;
    cnpj?: string;
    telefone?: string;
    endereco?: string;
    email?: string;
  };
  pacienteSnapshot: {
    nome: string;
    cpf?: string;
    rg?: string;
    telefone?: string;
    email?: string;
    endereco?: string;
    dataNascimento?: string;
    representanteLegalNome?: string;
    representanteLegalParentesco?: string;
  };
  exigeAssinaturaPaciente: boolean;
  permiteRecusaSemAssinatura: boolean;
  revisaoClinicaConfirmada: boolean;
  revisaoClinicaEm?: string | null;
  assinaturaProfissional?: {
    assinaturaData: string;
    assinanteNome: string;
    cro?: string | null;
    dataHora: string;
    metodo: 'manual' | 'autorizada_automatica';
  } | null;
  assinadoProfissionalEm?: string | null;
  assinaturaPaciente?: {
    assinaturaData: string;
    assinanteNome: string;
    tipoAssinante: 'paciente' | 'representante_legal';
    representanteParentesco?: string | null;
    documentoNumero?: string | null;
    cienciaDeclarada: boolean;
    dataHora: string;
    canal: 'presencial' | 'remoto_link';
    nivelAssinaturaTecnico?: NivelAssinaturaTecnico;
  } | null;
  assinadoPacienteEm?: string | null;
  nivelAssinaturaTecnico: NivelAssinaturaTecnico;
  recusaRegistro?: {
    motivo: string;
    testemunhaOuContexto?: string;
    registradoPor: string;
    dataHora: string;
  } | null;
  tokenPublico?: string | null;
  tokenExpiraEm?: string | null;
  tokenRevogadoEm?: string | null;
  verificacaoIdentidadeHash?: string | null;
  hashIntegridade?: string | null;
  pdfStoragePath?: string | null;
  documentoClinicoArquivadoId?: string | null;
  compartilhadoWhatsappEm?: string | null;
  visualizadoPacienteEm?: string | null;
  retencaoMinimaAte?: string | null;
  prontuarioId?: string | null;
  sessaoId?: string | null;
  sessoesIds?: string[];
  atendimentoGrupoId?: string | null;
  tratamentoProcedimentoId?: string | null;
  etapaId?: string | null;
  orcamentoId?: string | null;
  modalidadeCiencia?: 'individual_etapa' | 'consolidada_sessao' | null;
  modoCriacao?: ModoCriacaoDocumento;
  configVisual?: ConfigVisualDocumento | null;
  origemPreenchimento?: Record<string, OrigemDadoCampo>;
  historicoEventos: Array<{ tipo: string; dataHora: string; [k: string]: any }>;
  criadoEm: string;
  atualizadoEm: string;
}

export const LABELS_GRUPO_DOCUMENTO: Record<GrupoDocumentoClinico, string> = {
  consentimento_previo: 'A. Consentimentos Prévios (TCLE)',
  orientacao_pos_procedimento: 'B. Orientações Pós-Procedimento',
  acompanhamento_clinico: 'C. Acompanhamento Clínico',
  documentacao_complementar: 'D. Documentação Complementar',
  registro_interno: 'E. Registro Clínico Interno',
};

export const LABELS_STATUS_CENTRAL: Record<StatusDocumentoCentral, string> = {
  rascunho: 'Rascunho',
  revisao_pendente: 'Revisão pendente',
  assinatura_profissional_pendente: 'Assinatura profissional pendente',
  assinatura_paciente_pendente: 'Assinado pela profissional — Aguardando paciente',
  concluido: 'Assinaturas concluídas',
  recusa_registrada: 'Recusa registrada',
  cancelado: 'Cancelado',
  substituido: 'Substituído',
};

export function obterLabelStatusCentral(doc: Pick<DocumentoClinicoCentral, 'status' | 'exigeAssinaturaPaciente'>): string {
  if (doc.status === 'concluido' && doc.exigeAssinaturaPaciente === false) {
    return 'Concluído (registro interno)';
  }
  return LABELS_STATUS_CENTRAL[doc.status] || doc.status;
}

export const LABELS_NIVEL_ASSINATURA: Record<NivelAssinaturaTecnico, string> = {
  simples_com_trilha_auditoria:
    'Assinatura eletrônica simples com trilha de auditoria (rubrica + data/hora servidor + IP + hash SHA-256 + verificação proporcional)',
  avancada_verificada:
    'Assinatura eletrônica avançada (autenticação reforçada vinculada ao signatário — Lei 14.063/2020)',
  qualificada_icp_brasil:
    'Assinatura eletrônica qualificada (certificado digital ICP-Brasil — Lei 14.063/2020, Art. 13)',
};

/**
 * Complemento 28 — Mensagem WhatsApp editável oficial da especificação DOCX
 */
export const MENSAGEM_WHATSAPP_CENTRAL_PADRAO = `Olá, {{nome_paciente}}! Preparamos orientações importantes para seus cuidados após o atendimento com a Dra. Rosângela. Leia atentamente as recomendações em {{link_orientacoes}}. Após a leitura, confirme o recebimento por meio da assinatura disponível no documento. Caso tenha dúvidas, estamos à disposição para esclarecer.`;

export const MENSAGEM_WHATSAPP_DOCUMENTO_CLINICO_PADRAO = `Olá, {{nome_paciente}}! 🤍

A equipe da Dra. Rosângela disponibilizou o documento clínico "{{titulo_documento}}" para sua leitura e conferência.

Acesse com segurança pelo link abaixo:

{{link_documento}}

Após a leitura, caso concorde e não reste nenhuma dúvida, você poderá registrar sua assinatura diretamente pelo link. Se desejar esclarecer qualquer ponto antes de assinar, fale conosco por aqui!`;

/**
 * Modelos oficiais da clínica PRESERVADOS 100% INTOCADOS por determinação expressa da usuária:
 * "NÃO ALTERE O TERMO DA LENTE JÁ EXISTENTE E TERMO DE IMAGEM ESTÁ TUDO CERTO O RESTANTE IMPLEMENTE"
 */
export const MODELOS_PRESERVADOS_OFICIAIS = [
  {
    codigoCatalogo: 'MOD-02',
    titulo: 'TCLE — Lentes em Resina Composta (Termo Oficial Existente)',
    grupo: 'consentimento_previo' as GrupoDocumentoClinico,
    moduloOficial: 'src/utils/tcleLentesResina.ts + Anexo I do Contrato (contratoEngine.ts)',
    observacao:
      'Preservado 100% intacto conforme determinação expressa. Continua operando normalmente nos contratos e na central de contratos sem qualquer alteração.',
  },
  {
    codigoCatalogo: 'MOD-24',
    titulo: 'Termo de Autorização de Uso de Imagem e Voz (Termo Oficial Existente)',
    grupo: 'documentacao_complementar' as GrupoDocumentoClinico,
    moduloOficial: 'src/utils/termoUsoImagem.ts + AssinarContrato.tsx',
    observacao:
      'Preservado 100% intacto conforme determinação expressa. Continua operando normalmente nos contratos e como PDF avulso sem qualquer alteração.',
  },
];

/**
 * Matriz Normativa e Técnica de Assinaturas (Auditoria V4.4.0 — CFO 118/2012, Lei 13.787/2018, Lei 14.063/2020)
 */
export const MATRIZ_NORMATIVA_ASSINATURAS_V440 = [
  {
    categoria: 'Consentimentos Prévios (TCLE — Modelos 01, 03–08)',
    baseLegal: 'Resolução CFO 118/2012 (Art. 11, IV e X), CDC (Lei 8.078/1990), Lei 13.787/2018 (20 anos), Lei 14.063/2020 (Art. 14)',
    regraOperacional:
      'Obrigatório ANTES do procedimento (nunca retroativo), com campos clínicos individualizados preenchidos e confirmação de esclarecimento de dúvidas.',
    nivelAtualSistema: 'Assinatura eletrônica simples com trilha de auditoria (rubrica + carimbo servidor + IP + User-Agent + verificação proporcional 4 dígitos CPF + SHA-256 + imutabilidade DB).',
    alertaJuridico:
      'Imagem de rubrica isolada NÃO equivale a assinatura eletrônica avançada ou qualificada ICP-Brasil. Para máxima robustez probatória conforme Art. 14 da Lei 14.063/2020, recomenda-se evoluir a assinatura da cirurgiã-dentista para certificado ICP-Brasil/CFO ou assinatura avançada qualificada.',
  },
  {
    categoria: 'Orientações Pós-Procedimento (Modelos 09–18 e Complemento 27)',
    baseLegal: 'Resolução CFO 118/2012 (Art. 17), CRO-AL, CDC, LGPD (Lei 13.709/2018), Lei 13.787/2018',
    regraOperacional:
      'Vinculado exclusivamente a procedimentos EFETIVAMENTE realizados; registra ciência e recebimento sem substituir o consentimento prévio nem gerar prescrição medicamentosa automática.',
    nivelAtualSistema: 'Assinatura eletrônica simples com trilha de auditoria + hash SHA-256 + PDF imutável arquivado por mínimo de 20 anos.',
    alertaJuridico:
      'Todos os modelos iniciais são minutas próprias pendentes de revisão clínica e jurídica da Dra. Rosângela e não possuem certificação do CFO/CRO.',
  },
  {
    categoria: 'Acompanhamento Clínico (Modelos 19–23: Recusa, Interrupção, Ausência, Conclusão, Manutenção)',
    baseLegal: 'Resolução CFO 118/2012 (Arts. 11, 17 e 18), Manual do Prontuário CFO, CRO-AL, CDC',
    regraOperacional:
      'Permite assinatura quando houver manifestação efetiva OU registro formal de recusa (status recusa_registrada) sem jamais simular assinatura do paciente. Ausência isolada não presume abandono.',
    nivelAtualSistema: 'Trilha de auditoria imutável com opção de recusa registrada pela profissional.',
    alertaJuridico:
      'Conclusão de tratamento não implica quitação irrestrita nem renúncia a direitos legais do paciente.',
  },
  {
    categoria: 'Protocolo de Entrega (Modelo 25) e Evolução/Intercorrências (Complemento 26)',
    baseLegal: 'Resolução CFO 118/2012 (Art. 17 e Art. 18, I), Lei 13.787/2018 (guarda mínima de 20 anos)',
    regraOperacional:
      'Modelo 25 registra entrega formal de cópias ao paciente/destinatário. Complemento 26 é registro clínico interno assinado exclusivamente pela profissional (sem assinatura obrigatória do paciente).',
    nivelAtualSistema: 'Registro cronológico imutável vinculado ao prontuário com bloqueio de exclusão no Postgres.',
    alertaJuridico:
      'Prontuários e registros clínicos formalizados têm bloqueio de exclusão no banco para respeitar a guarda mínima legal de 20 anos.',
  },
  {
    categoria: 'Receituários de Controle Especial e Atestados Eletrônicos (módulo existente)',
    baseLegal: 'Lei 14.063/2020 (Art. 13), MP 2.200-2/2001, Portaria CFO/ANVISA',
    regraOperacional:
      'Receituários sujeitos a controle especial e atestados eletrônicos exigem assinatura eletrônica QUALIFICADA (certificado digital ICP-Brasil / Portal CFO).',
    nivelAtualSistema: 'O sistema mantém o fluxo de emissão/validação via Portal CFO já existente em Documentos Clínicos (não substituído por rubrica simples).',
    alertaJuridico:
      'Não substituir a emissão qualificada ICP-Brasil/CFO de receitas controladas e atestados por assinatura simples.',
  },
];

// =============================================================================
// BLOCOS COMUNS E CAMPOS PADRÃO (EXATAMENTE CONFORME DOCX V4.4.0)
// =============================================================================

const REFERENCIAS_BASE_CFO = [
  'Resolução CFO 118/2012 (Código de Ética Odontológica)',
  'Manual do Prontuário CFO / CRO-AL',
  'CDC (Lei 8.078/1990)',
  'LGPD (Lei 13.709/2018)',
  'Lei 13.787/2018 (guarda mínima 20 anos)',
  'Lei 14.063/2020 (Art. 14) / MP 2.200-2/2001',
];

const BLOCO_TCLE_COMUM = `Diagnóstico clínico: {{diagnostico}}
Procedimento proposto e região: {{procedimento_proposto}} — Região/elementos: {{regiao_tratada}}
Objetivos e benefícios esperados: {{beneficios_esperados}}
Riscos e limitações individualizados: {{riscos_especificos}}
Alternativas de tratamento apresentadas: {{alternativas_tratamento}}
Consequências previsíveis da não realização: {{consequencias_nao_realizacao}}
Cuidados prévios e posteriores necessários: {{cuidados_necessarios}}
Dúvidas apresentadas e esclarecimentos prestados: {{duvidas_esclarecidas}}`;

const DECLARACAO_TCLE_OFICIAL =
  'Declaro que recebi informações individualizadas em linguagem compreensível e tive oportunidade de esclarecer todas as minhas dúvidas antes do início do procedimento. Autorizo livremente apenas os procedimentos identificados neste documento. Posso recusar ou revogar o consentimento antes da realização, observadas as circunstâncias clínicas e de segurança. Alterações relevantes no plano exigem esclarecimento prévio e novo consentimento quando aplicável. A resposta biológica é individual. Este documento não representa renúncia de direitos nem autorização genérica para procedimentos futuros.';

interface SugestoesTcleEspecificas {
  procedimentoProposto: string;
  beneficiosEsperados: string;
  riscosEspecificos: string;
  alternativasTratamento: string;
  consequenciasNaoRealizacao: string;
  cuidadosNecessarios: string;
  placeholderRegiao?: string;
}

function criarCamposTclePersonalizados(sug: SugestoesTcleEspecificas): CampoVariavelModelo[] {
  return [
    {
      chave: 'procedimento_proposto',
      label: 'Procedimento proposto',
      obrigatorio: true,
      modoObrigatoriedade: 'obrigatorio',
      visivel: true,
      ordem: 1,
      tipo: 'texto',
      origemAuto: 'procedimentos_planejados',
      textoPadrao: sug.procedimentoProposto,
      textoAjuda: 'Confirme ou personalize o procedimento proposto para este paciente.',
      placeholder: `Ex.: ${sug.procedimentoProposto}`,
      grupoVisual: 'essencial',
    },
    {
      chave: 'riscos_especificos',
      label: 'Riscos e limitações gerais',
      obrigatorio: true,
      modoObrigatoriedade: 'obrigatorio',
      visivel: true,
      ordem: 2,
      tipo: 'textarea',
      textoPadrao: sug.riscosEspecificos,
      textoAjuda: 'Sugestão clínica do modelo pendente de revisão profissional; complemente com riscos individuais quando houver.',
      placeholder: 'Revise e individualize os riscos e limitações...',
      grupoVisual: 'pre_preenchido',
    },
    {
      chave: 'regiao_tratada',
      label: 'Elementos dentários / região tratada',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 3,
      tipo: 'texto',
      origemAuto: 'regiao_tratada',
      textoAjuda: 'Preenchido automaticamente quando houver registro no prontuário ou planejamento. Nunca inventado.',
      placeholder: sug.placeholderRegiao || 'Ex.: Arcada superior / Elementos específicos (quando aplicável)',
      grupoVisual: 'essencial',
    },
    {
      chave: 'diagnostico',
      label: 'Diagnóstico clínico',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 4,
      tipo: 'textarea',
      origemAuto: 'diagnostico_prontuario',
      textoAjuda: 'Importado do prontuário quando registrado. Deixe em branco se não aplicável; nunca será exibido vazio no documento final.',
      placeholder: 'Opcional — informe o diagnóstico individualizado se registrado...',
      grupoVisual: 'complementar',
    },
    {
      chave: 'beneficios_esperados',
      label: 'Objetivos e benefícios esperados',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 5,
      tipo: 'textarea',
      textoPadrao: sug.beneficiosEsperados,
      textoAjuda: 'Sugestão específica do procedimento — editável e removível quando não pertinente.',
      placeholder: 'Benefícios clínicos e funcionais esperados...',
      grupoVisual: 'pre_preenchido',
    },
    {
      chave: 'alternativas_tratamento',
      label: 'Alternativas de tratamento',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 6,
      tipo: 'textarea',
      textoPadrao: sug.alternativasTratamento,
      textoAjuda: 'Alternativas terapêuticas discutidas com o paciente.',
      placeholder: 'Alternativas terapêuticas discutidas...',
      grupoVisual: 'pre_preenchido',
    },
    {
      chave: 'consequencias_nao_realizacao',
      label: 'Consequências da não realização',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 7,
      tipo: 'textarea',
      textoPadrao: sug.consequenciasNaoRealizacao,
      textoAjuda: 'Possíveis evoluções caso o paciente opte por não realizar o procedimento.',
      placeholder: 'Possíveis evoluções caso não realize o procedimento...',
      grupoVisual: 'pre_preenchido',
    },
    {
      chave: 'cuidados_necessarios',
      label: 'Cuidados prévios e posteriores',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 8,
      tipo: 'textarea',
      textoPadrao: sug.cuidadosNecessarios,
      textoAjuda: 'Cuidados recomendados antes e após o procedimento.',
      placeholder: 'Cuidados necessários para segurança e recuperação...',
      grupoVisual: 'pre_preenchido',
    },
    {
      chave: 'duvidas_esclarecidas',
      label: 'Dúvidas e esclarecimentos',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 9,
      tipo: 'textarea',
      textoAjuda: 'Opcional — registre dúvidas específicas levantadas pelo paciente durante a consulta.',
      placeholder: 'Registre dúvidas específicas esclarecidas na consulta...',
      grupoVisual: 'complementar',
    },
  ];
}

const BLOCO_POS_COMUM_CABECALHO = `Procedimentos efetivamente realizados: {{procedimentos_realizados}}
Data do procedimento: {{data_procedimento}}
Elementos / região tratada: {{regiao_tratada}}
Retorno previsto: {{data_retorno}}
Contato da clínica: {{telefone_clinica}}
Medicamentos: utilizar exclusivamente conforme prescrição individual entregue pela cirurgiã-dentista, sem automedicação.`;

const DECLARACAO_POS_OFICIAL =
  'Declaro que recebi as orientações referentes ao atendimento e tive oportunidade de esclarecer dúvidas. Estou ciente da importância dos cuidados e retornos, e de que a recuperação varia individualmente. Comunicarei intercorrências e dificuldades. Este termo registra ciência e recebimento, não substitui consentimento prévio nem implica renúncia de direitos.';

function criarCamposPosPersonalizados(params: {
  procedimentoSugerido: string;
  orientacoesComplementaresSugeridas?: string;
  placeholderRegiao?: string;
  camposExtras?: CampoVariavelModelo[];
}): CampoVariavelModelo[] {
  return [
    {
      chave: 'procedimentos_realizados',
      label: 'Procedimentos efetivamente realizados',
      obrigatorio: true,
      modoObrigatoriedade: 'obrigatorio',
      visivel: true,
      ordem: 1,
      tipo: 'texto',
      origemAuto: 'procedimentos_realizados',
      textoPadrao: params.procedimentoSugerido,
      textoAjuda: 'Aproveitado automaticamente dos procedimentos realizados no atendimento/prontuário ou da sugestão deste modelo.',
      placeholder: `Ex.: ${params.procedimentoSugerido}`,
      grupoVisual: 'pre_preenchido',
    },
    {
      chave: 'regiao_tratada',
      label: 'Elementos dentários / região tratada',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 2,
      tipo: 'texto',
      origemAuto: 'regiao_tratada',
      textoAjuda: 'Preenchido automaticamente quando constar no prontuário/tratamento. Campo opcional para não bloquear orientações gerais.',
      placeholder: params.placeholderRegiao || 'Ex.: Elementos ou região operada (opcional)',
      grupoVisual: 'essencial',
    },
    ...(params.camposExtras || []).map((c, idx) => ({
      ...c,
      modoObrigatoriedade: c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional'),
      visivel: c.visivel ?? true,
      ordem: c.ordem ?? 3 + idx,
    })),
    {
      chave: 'orientacoes_personalizadas',
      label: 'Orientações personalizadas adicionais',
      obrigatorio: false,
      modoObrigatoriedade: 'opcional',
      visivel: true,
      ordem: 10,
      tipo: 'textarea',
      origemAuto: 'orientacoes_prontuario',
      textoPadrao: params.orientacoesComplementaresSugeridas,
      textoAjuda: 'Complemente com cuidados individuais do paciente quando necessário.',
      placeholder: 'Cuidados específicos individualizados para este paciente...',
      grupoVisual: 'complementar',
    },
  ];
}

type ModeloInicialSeed = Omit<ModeloClinicoBiblioteca, 'id' | 'userId' | 'criadoEm' | 'atualizadoEm'>;

function criarSeedTcle(params: {
  codigoCatalogo: string;
  categoria: string;
  titulo: string;
  palavrasChave: string[];
  sugestoesRevisao: string;
  sugestoesCampos: SugestoesTcleEspecificas;
}): ModeloInicialSeed {
  return {
    codigoCatalogo: params.codigoCatalogo,
    grupo: 'consentimento_previo',
    categoria: params.categoria,
    origemModelo: 'biblioteca',
    codigoModeloBase: params.codigoCatalogo,
    modoEmissaoPadrao: 'rapido',
    titulo: params.titulo,
    subtitulo: 'Termo de Consentimento Livre e Esclarecido (pré-procedimento — nunca retroativo)',
    palavrasChave: params.palavrasChave,
    corpoTemplate: BLOCO_TCLE_COMUM,
    blocoDeclaracao: DECLARACAO_TCLE_OFICIAL,
    camposVariaveis: criarCamposTclePersonalizados(params.sugestoesCampos),
    sugestoesRevisao: params.sugestoesRevisao,
    exigeAssinaturaPaciente: true,
    permiteRecusaSemAssinatura: false,
    bloqueiaRetroativo: true,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  };
}

function criarSeedPos(params: {
  codigoCatalogo: string;
  categoria: string;
  titulo: string;
  palavrasChave: string[];
  corpoEspecifico: string;
  procedimentoSugerido: string;
  orientacoesComplementaresSugeridas?: string;
  placeholderRegiao?: string;
  camposExtras?: CampoVariavelModelo[];
}): ModeloInicialSeed {
  return {
    codigoCatalogo: params.codigoCatalogo,
    grupo: 'orientacao_pos_procedimento',
    categoria: params.categoria,
    origemModelo: 'biblioteca',
    codigoModeloBase: params.codigoCatalogo,
    modoEmissaoPadrao: 'rapido',
    titulo: params.titulo,
    subtitulo: 'Orientações pós-procedimento individualizadas (somente procedimentos efetivamente realizados)',
    palavrasChave: params.palavrasChave,
    corpoTemplate: `${BLOCO_POS_COMUM_CABECALHO}\n\nRecomendações específicas:\n${params.corpoEspecifico}\n\nOrientações individualizadas complementares: {{orientacoes_personalizadas}}`,
    blocoDeclaracao: DECLARACAO_POS_OFICIAL,
    camposVariaveis: criarCamposPosPersonalizados({
      procedimentoSugerido: params.procedimentoSugerido,
      orientacoesComplementaresSugeridas: params.orientacoesComplementaresSugeridas,
      placeholderRegiao: params.placeholderRegiao,
      camposExtras: params.camposExtras,
    }),
    sugestoesRevisao: 'Revisar clinicamente todas as recomendações e complementar com orientações individuais sem gerar prescrições automáticas.',
    exigeAssinaturaPaciente: true,
    permiteRecusaSemAssinatura: false,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  };
}

/**
 * BIBLIOTECA COMPLETA DOS 23 MODELOS ATIVOS + 3 COMPLEMENTOS (TOTAL = 26 REGISTROS EDITÁVEIS)
 * Preserva intocados os Modelos 02 (TCLE Lentes em Resina) e 24 (Termo de Uso de Imagem).
 * Cada modelo possui sugestões clínicas específicas para sua finalidade (editáveis e pendentes de revisão profissional).
 */
export const BIBLIOTECA_INICIAL_CENTRAL_V440: ModeloInicialSeed[] = [
  // ==================== A. CONSENTIMENTOS PRÉVIOS (01, 03–08) ====================
  criarSeedTcle({
    codigoCatalogo: 'MOD-01',
    categoria: 'tcle_geral',
    titulo: '01 • TCLE Odontológico Geral — Bloco Comum',
    palavrasChave: ['tcle', 'consentimento', 'geral', 'odontológico', 'prévio'],
    sugestoesRevisao:
      'Individualizar diagnóstico, procedimento proposto, benefícios, riscos específicos, alternativas terapêuticas, consequências da não realização e dúvidas esclarecidas antes da assinatura.',
    sugestoesCampos: {
      procedimentoProposto: 'Procedimento odontológico conforme planejamento clínico',
      beneficiosEsperados:
        'Preservação ou restabelecimento da saúde bucal, função mastigatória e conforto clínico conforme indicação individual.',
      riscosEspecificos:
        'Desconforto transitório, sensibilidade dentária, sangramento local leve, variação individual na resposta biológica e eventual necessidade de etapas complementares conforme evolução clínica.',
      alternativasTratamento:
        'Abordagens conservadoras alternativas, acompanhamento clínico periódico ou opção por não intervir neste momento, conforme discutido em consulta.',
      consequenciasNaoRealizacao:
        'Manutenção ou possível progressão da condição clínica avaliada, podendo exigir intervenções mais complexas no futuro.',
      cuidadosNecessarios:
        'Informar histórico de saúde atualizado, seguir rigorosamente a higienização e as orientações pré e pós-procedimento fornecidas pela profissional e comparecer aos retornos agendados.',
      placeholderRegiao: 'Ex.: Elemento(s) ou arcada avaliada',
    },
  }),
  // MOD-02 preservado integralmente em src/utils/tcleLentesResina.ts (não alterado!)
  criarSeedTcle({
    codigoCatalogo: 'MOD-03',
    categoria: 'tcle_lentes_porcelana',
    titulo: '03 • TCLE — Lentes em Porcelana / Facetas Cerâmicas',
    palavrasChave: ['lentes em porcelana', 'porcelana', 'cerâmica', 'faceta', 'tcle'],
    sugestoesRevisao:
      'Desgaste dentário quando indicado, sensibilidade, fratura, descolamento, alterações gengivais e eventual necessidade endodôntica. Explicar irreversibilidade quando aplicável. Registrar alternativas, benefícios, limitações e dúvidas específicas antes da assinatura.',
    sugestoesCampos: {
      procedimentoProposto: 'Lentes de contato dental / facetas em porcelana (cerâmica)',
      beneficiosEsperados:
        'Harmonização estética do sorriso (forma, cor, proporção e alinhamento visual), elevada estabilidade cromática e resistência superficial das peças cerâmicas.',
      riscosEspecificos:
        'Necessidade de desgaste dentário minimamente invasivo quando indicado (caráter irreversível quando houver preparo), sensibilidade dentária transitória ou persistente, risco de lascamento, fratura ou descolamento cerâmico, alterações gengivais marginais e eventual necessidade de tratamento endodôntico em dentes previamente sensibilizados.',
      alternativasTratamento:
        'Facetas diretas em resina composta, clareamento dental supervisionado, movimentação ortodôntica prévia, microabrasão ou manutenção sem intervenção estética.',
      consequenciasNaoRealizacao:
        'Manutenção das características atuais de cor, formato, espaçamento ou desgaste dentário, sem prejuízo agudo quando a indicação for predominantemente estética.',
      cuidadosNecessarios:
        'Manter higiene oral rigorosa com fio dental e escova macia, evitar morder objetos rígidos ou alimentos excessivamente duros, utilizar placa miorrelaxante/protetora quando indicada e comparecer às revisões periódicas.',
      placeholderRegiao: 'Ex.: Elementos 13 ao 23 (arcada superior)',
    },
  }),
  criarSeedTcle({
    codigoCatalogo: 'MOD-04',
    categoria: 'tcle_clareamento',
    titulo: '04 • TCLE — Clareamento Dental',
    palavrasChave: ['clareamento', 'estética', 'sensibilidade', 'tcle'],
    sugestoesRevisao:
      'Sensibilidade dentária, irritação gengival, resposta variável conforme características individuais e diferença de cor em restaurações ou próteses existentes. Registrar alternativas, benefícios, limitações e dúvidas específicas antes da assinatura.',
    sugestoesCampos: {
      procedimentoProposto: 'Clareamento dental supervisionado',
      beneficiosEsperados:
        'Clareamento gradual e controlado da tonalidade dos dentes naturais, promovendo aparência mais luminosa e harmônica sem desgaste da estrutura dentária.',
      riscosEspecificos:
        'Sensibilidade dentária transitória ao frio/calor, irritação gengival ou mucosa leve, resposta de clareamento variável conforme características intrínsecas do esmalte/dentina e possível diferença de tonalidade em restaurações, coroas ou próteses já existentes (que não clareiam com o gel).',
      alternativasTratamento:
        'Profilaxia e polimento superficial, microabrasão de manchas, restaurações/facetas estéticas ou manutenção da tonalidade natural atual.',
      consequenciasNaoRealizacao:
        'Manutenção da coloração dentária atual, sem impacto funcional negativo.',
      cuidadosNecessarios:
        'Seguir estritamente o tempo, a frequência e o protocolo prescritos pela cirurgiã-dentista, não associar produtos clareadores por conta própria, comunicar sensibilidade intensa e comparecer à reavaliação.',
      placeholderRegiao: 'Ex.: Arcada superior e inferior',
    },
  }),
  criarSeedTcle({
    codigoCatalogo: 'MOD-05',
    categoria: 'tcle_gengivoplastia',
    titulo: '05 • TCLE — Gengivoplastia',
    palavrasChave: ['gengivoplastia', 'gengivectomia', 'gengiva', 'cirurgia estética', 'tcle'],
    sugestoesRevisao:
      'Sangramento, dor, sensibilidade, cicatrização variável, assimetria e alteração do contorno gengival. Identificar intervenção óssea (osteotomia/osteoplastia) se prevista. Registrar alternativas, benefícios, limitações e dúvidas específicas antes da assinatura.',
    sugestoesCampos: {
      procedimentoProposto: 'Gengivoplastia / plastia do contorno gengival',
      beneficiosEsperados:
        'Harmonização do contorno gengival e melhor proporção entre exposição dentária e gengiva, favorecendo a estética do sorriso e o controle de higiene.',
      riscosEspecificos:
        'Sangramento pós-operatório leve, dor ou desconforto local, edema, sensibilidade cervical/radicular transitória, cicatrização biológica variável, discreta assimetria ou recidiva parcial do tecido gengival e eventual necessidade de regularização óssea (osteotomia/osteoplastia) quando clinicamente indicada.',
      alternativasTratamento:
        'Acompanhamento periodontal conservador, abordagem restauradora isolada sem cirurgia plástica gengival ou não realização do procedimento cirúrgico.',
      consequenciasNaoRealizacao:
        'Manutenção do contorno gengival e da proporção dento-gengival atuais.',
      cuidadosNecessarios:
        'Evitar manipulação ou trauma na região operada, manter alimentação macia e não irritante, seguir rigorosamente a técnica de higienização orientada, evitar esforço físico e tabagismo no período pós-operatório e comparecer ao retorno.',
      placeholderRegiao: 'Ex.: Região anterior superior (elementos 13 ao 23)',
    },
  }),
  criarSeedTcle({
    codigoCatalogo: 'MOD-06',
    categoria: 'tcle_extracao_siso',
    titulo: '06 • TCLE — Extração Dentária e Siso',
    palavrasChave: ['extração', 'exodontia', 'siso', 'terceiro molar', 'cirurgia', 'tcle'],
    sugestoesRevisao:
      'Sangramento, infecção, alveolite, lesão de estruturas próximas e alterações sensitivas (parestesia temporária ou persistente); avaliar riscos anatômicos específicos conforme exames de imagem. Registrar alternativas, benefícios, limitações e dúvidas específicas antes da assinatura.',
    sugestoesCampos: {
      procedimentoProposto: 'Extração dentária (exodontia / terceiro molar)',
      beneficiosEsperados:
        'Remoção do elemento dentário indicado para alívio ou prevenção de dor, infecção, reabsorção de dentes vizinhos, pericoronarite ou necessidade ortodôntica/reabilitadora.',
      riscosEspecificos:
        'Sangramento, dor pós-operatória, edema facial, limitação temporária de abertura bucal (trismo), hematoma, infecção local, alveolite, comunicação buco-sinusal (em molares superiores), lesão a dentes ou restaurações adjacentes e alteração sensitiva (parestesia temporária ou, mais raramente, persistente) em proximidade de nervos conforme exames de imagem.',
      alternativasTratamento:
        'Tratamento conservador/endodôntico quando clinicamente viável, proservação radiográfica periódica sob acompanhamento profissional ou não extração assumindo os riscos clínicos informados.',
      consequenciasNaoRealizacao:
        'Risco de persistência ou agravamento de dor, infecção local ou disseminada, lesão a dentes vizinhos, formação cística ou comprometimento ósseo.',
      cuidadosNecessarios:
        'Repouso relativo, aplicação de compressa fria conforme orientação, evitar bochechos vigorosos, canudos, sucção, esforço físico e tabagismo no pós-operatório imediato, usar medicamentos exclusivamente conforme prescrição e comparecer para avaliação e remoção de suturas.',
      placeholderRegiao: 'Ex.: Elemento 38 / 48 (conforme planejamento radiográfico)',
    },
  }),
  criarSeedTcle({
    codigoCatalogo: 'MOD-07',
    categoria: 'tcle_implantes_enxertos',
    titulo: '07 • TCLE — Implantes Dentários e Enxertos Ósseos',
    palavrasChave: ['implante', 'enxerto', 'enxerto ósseo', 'osseointegração', 'tcle'],
    sugestoesRevisao:
      'Infecção, falha de osseointegração, lesão de estruturas anatômicas adjacentes, exposição ou perda parcial/total do enxerto e necessidade de intervenções adicionais. Registrar alternativas, benefícios, limitações e dúvidas específicas antes da assinatura.',
    sugestoesCampos: {
      procedimentoProposto: 'Instalação de implante(s) dentário(s) e/ou enxerto ósseo',
      beneficiosEsperados:
        'Reabilitação funcional e estética de elementos dentários ausentes com suporte osseointegrado, preservando dentes adjacentes e melhorando a estabilidade mastigatória.',
      riscosEspecificos:
        'Sangramento, dor, edema, infecção pós-operatória, falha na osseointegração do implante, exposição ou perda parcial/total de enxerto ósseo ou membrana, comprometimento de estruturas anatômicas adjacentes (seio maxilar, nervos, raízes vizinhas), alterações sensitivas transitórias ou persistentes e eventual necessidade de procedimentos cirúrgicos adicionais.',
      alternativasTratamento:
        'Prótese fixa convencional apoiada em dentes, prótese parcial ou total removível ou manutenção da área edêntula sem reabilitação cirúrgica.',
      consequenciasNaoRealizacao:
        'Continuidade da ausência dentária, possibilidade de reabsorção óssea progressiva na região, inclinação de dentes vizinhos e sobrecarga mastigatória nos demais elementos.',
      cuidadosNecessarios:
        'Evitar trauma e pressão mastigatória sobre a área operada, abster-se de tabagismo e esforço físico durante a cicatrização, manter controle rigoroso de higiene e comparecer às revisões cirúrgicas e protéticas programadas.',
      placeholderRegiao: 'Ex.: Região edêntula do elemento planejado',
    },
  }),
  criarSeedTcle({
    codigoCatalogo: 'MOD-08',
    categoria: 'tcle_alinhadores',
    titulo: '08 • TCLE — Alinhadores Invisíveis',
    palavrasChave: ['alinhadores', 'ortodontia', 'invisalign', 'contenção', 'tcle'],
    sugestoesRevisao:
      'Desconforto inicial, alterações periodontais, risco de reabsorção radicular, necessidade de refinamentos, dependência direta da colaboração diária, recidiva e necessidade de contenção após tratamento ativo. Registrar alternativas, benefícios, limitações e dúvidas específicas antes da assinatura.',
    sugestoesCampos: {
      procedimentoProposto: 'Tratamento ortodôntico com alinhadores invisíveis',
      beneficiosEsperados:
        'Alinhamento dentário progressivo e aprimoramento oclusal com aparelho removível e esteticamente discreto, facilitando a higienização diária.',
      riscosEspecificos:
        'Desconforto ou pressão inicial a cada troca de placa, alterações temporárias na fala, irritação de mucosa, risco de alterações periodontais, desgaste interproximal (IPR) quando indicado, reabsorção radicular, necessidade de attachments ou refinamentos adicionais, dependência direta da colaboração diária de uso e risco de recidiva caso a contenção pós-tratamento não seja utilizada.',
      alternativasTratamento:
        'Aparelho ortodôntico fixo metálico ou estético, abordagens restauradoras compensatórias quando aplicáveis ou acompanhamento sem movimentação ortodôntica.',
      consequenciasNaoRealizacao:
        'Manutenção do desalinhamento dentário e das características oclusais atuais.',
      cuidadosNecessarios:
        'Utilizar os alinhadores pelo número de horas diárias prescrito, remover para alimentação e escovação, guardar sempre no estojo protetor, comparecer às consultas de controle e utilizar corretamente as contenções após a fase ativa.',
      placeholderRegiao: 'Ex.: Arcada superior e inferior',
    },
  }),

  // ==================== B. ORIENTAÇÕES PÓS-PROCEDIMENTO (09–18 + COMPLEMENTO 27) ====================
  criarSeedPos({
    codigoCatalogo: 'MOD-09',
    categoria: 'pos_extracao_dentaria',
    titulo: '09 • Orientações Pós — Extração Dentária',
    palavrasChave: ['extração', 'exodontia', 'pós-operatório', 'cirurgia'],
    procedimentoSugerido: 'Extração dentária (exodontia)',
    corpoEspecifico:
      'Utilize gaze conforme orientação. Não manipule a ferida. Nas primeiras 24 horas, evite sucção, canudos, bochechos vigorosos e cuspir repetidamente. Prefira alimentos macios e não quentes. Higienize as demais regiões conforme orientação. Evite esforço físico e tabagismo pelo período indicado. Comunique dor crescente, febre, secreção ou dormência persistente. Sangramento intenso persistente, dificuldade respiratória ou dificuldade importante para engolir exigem atendimento imediato.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-10',
    categoria: 'pos_extracao_siso',
    titulo: '10 • Orientações Pós — Extração de Siso',
    palavrasChave: ['siso', 'terceiro molar', 'extração de siso', 'pontos'],
    procedimentoSugerido: 'Extração de siso (terceiro molar)',
    corpoEspecifico:
      'Aplique integralmente os cuidados pós-extração (gaze conforme orientação, evitar sucção/canudos/bochechos vigorosos nas primeiras 24 horas, alimentos macios e não quentes, evitar esforço e tabagismo). Individualize cuidados conforme região operada, dificuldade temporária de abertura bucal, edema, alterações sensitivas e retorno para avaliação dos pontos. Não force a abertura da boca. Comunique piora progressiva, febre, secreção ou dormência persistente. Sangramento intenso persistente, dificuldade respiratória ou importante para engolir exigem atendimento imediato.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-11',
    categoria: 'pos_gengivoplastia',
    titulo: '11 • Orientações Pós — Gengivoplastia',
    palavrasChave: ['gengivoplastia', 'gengiva', 'contorno gengival', 'cicatrização'],
    procedimentoSugerido: 'Gengivoplastia / recontorno gengival',
    corpoEspecifico:
      'Evite manipular ou traumatizar a região. Higienize conforme técnica demonstrada; não use produtos locais sem orientação. Prefira alimentos não irritantes. Evite tabagismo e esforço físico pelo período indicado. O contorno gengival pode mudar naturalmente durante a cicatrização. Comunique sangramento persistente, dor crescente, febre, secreção ou edema significativo. Sangramento intenso ou dificuldade respiratória exigem urgência imediata.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-12',
    categoria: 'pos_implante',
    titulo: '12 • Orientações Pós — Implante Dentário',
    palavrasChave: ['implante', 'implante dentário', 'implantodontia'],
    procedimentoSugerido: 'Instalação de implante dentário',
    corpoEspecifico:
      'Proteja a região de trauma e pressão. Siga restrições de mastigação e higiene individualizadas. Evite tabagismo e esforço físico pelo período indicado. Compareça aos retornos agendados. Comunique mobilidade, dor crescente, febre, secreção ou edema significativo. Sangramento intenso, dificuldade respiratória ou dificuldade importante para engolir exigem atendimento imediato.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-13',
    categoria: 'pos_enxerto_osseo',
    titulo: '13 • Orientações Pós — Enxerto Ósseo',
    palavrasChave: ['enxerto', 'enxerto ósseo', 'regeneração', 'seio maxilar'],
    procedimentoSugerido: 'Enxerto ósseo / reconstrução óssea',
    corpoEspecifico:
      'Aplique os cuidados pós-implante, com restrições específicas de pressão, uso de prótese provisória e mastigação sobre a área operada. Não manipule eventual material exposto; comunique imediatamente exposição, secreção, febre ou piora progressiva. A integração e a cicatrização variam individualmente. Sangramento intenso, dificuldade respiratória ou importante para engolir exigem atendimento imediato.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-14',
    categoria: 'pos_lentes_resina',
    titulo: '14 • Orientações Pós — Lentes em Resina Composta',
    palavrasChave: ['lentes em resina', 'resina composta', 'polimento', 'manutenção'],
    procedimentoSugerido: 'Lentes / facetas em resina composta',
    corpoEspecifico:
      'Escove e use fio dental conforme orientação. Não use os dentes como ferramentas; evite gelo e objetos rígidos. Resinas podem sofrer pigmentação, desgaste, perda de brilho e fraturas ao longo do tempo. Use placa protetora quando indicada. Compareça a avaliações e polimentos conforme necessidade individual. Comunique dor, sensibilidade persistente, fratura ou alteração da mordida. Não tente reparar por conta própria. Este termo não restringe garantias legais ou contratuais.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-15',
    categoria: 'pos_lentes_porcelana',
    titulo: '15 • Orientações Pós — Lentes em Porcelana',
    palavrasChave: ['lentes em porcelana', 'cerâmica', 'faceta', 'placa'],
    procedimentoSugerido: 'Cimentação de lentes / facetas em porcelana',
    corpoEspecifico:
      'Mantenha higiene cuidadosa e evite sobrecarga e uso dos dentes como ferramentas. Use placa protetora quando indicada. Podem ocorrer lascamentos, fraturas, descolamento e alterações gengivais. Comunique dor, sensibilidade persistente ou alteração da mordida. Não tente recimentar por conta própria. Compareça aos retornos conforme avaliação individual.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-16',
    categoria: 'pos_clareamento',
    titulo: '16 • Orientações Pós — Clareamento Dental',
    palavrasChave: ['clareamento', 'sensibilidade', 'gel clareador'],
    procedimentoSugerido: 'Clareamento dental supervisionado',
    corpoEspecifico:
      'Siga rigorosamente o protocolo individual; não aumente tempo, concentração ou frequência nem associe produtos sem autorização. Sensibilidade dentária e irritação gengival podem ocorrer. Comunique sintomas intensos ou persistentes. Restaurações existentes não necessariamente clareiam como dentes naturais. Manutenção conforme avaliação individual.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-17',
    categoria: 'pos_tratamento_canal',
    titulo: '17 • Orientações Pós — Tratamento de Canal (Endodontia)',
    palavrasChave: ['canal', 'endodontia', 'provisório', 'restauração definitiva'],
    procedimentoSugerido: 'Tratamento endodôntico (canal)',
    corpoEspecifico:
      'Evite sobrecarga mastigatória sobre o elemento tratado, especialmente enquanto houver restauração provisória. Mantenha higiene adequada e compareça às etapas restantes. A conclusão endodôntica não substitui a restauração definitiva. Comunique imediatamente perda do curativo provisório, fratura, dor crescente, febre ou inchaço.',
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-18',
    categoria: 'pos_alinhadores',
    titulo: '18 • Orientações Pós — Alinhadores Invisíveis',
    palavrasChave: ['alinhadores', 'ortodontia', 'estojo', 'contenção'],
    procedimentoSugerido: 'Instalação / acompanhamento de alinhadores invisíveis',
    corpoEspecifico:
      'Tempo diário recomendado: {{horas_uso_diario}}. Intervalo de trocas: {{intervalo_troca}}. Remova os alinhadores para alimentação e higiene conforme orientação. Higienize e guarde sempre no estojo; evite calor excessivo e ajustes próprios. Comunique perda, quebra ou falta de adaptação. Refinamentos podem ser necessários. Siga corretamente o uso da contenção após o tratamento ativo.',
    camposExtras: [
      {
        chave: 'horas_uso_diario',
        label: 'Horas de uso diário',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        tipo: 'texto',
        textoPadrao: '20 a 22 horas por dia, removendo apenas para alimentação e higiene oral',
        placeholder: 'Ex.: 20 a 22 horas por dia',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'intervalo_troca',
        label: 'Intervalo de troca dos alinhadores',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        tipo: 'texto',
        textoPadrao: 'A cada 7 a 14 dias, conforme avaliação clínica de acompanhamento',
        placeholder: 'Ex.: A cada 7 ou 14 dias conforme revisão',
        grupoVisual: 'pre_preenchido',
      },
    ],
  }),
  criarSeedPos({
    codigoCatalogo: 'MOD-27',
    categoria: 'pos_cirurgia_periodontal_ossea',
    titulo: '27 • Complemento: Pós-Cirurgia Periodontal com Intervenção Óssea',
    palavrasChave: ['cirurgia periodontal', 'intervenção óssea', 'osteotomia', 'osteoplastia', 'aumento de coroa'],
    procedimentoSugerido: 'Cirurgia periodontal com intervenção óssea',
    corpoEspecifico:
      'Região / elementos dentários operados: {{elementos_dentarios}}.\nTécnica cirúrgica realizada: {{tecnica_cirurgica}}.\nAplique os cuidados pós-gengivoplastia, individualizando higiene delicada, alimentação macia/não irritante, repouso, preservação das suturas e data de retorno. Não manipule a região; comunique piora progressiva, febre, secreção ou sangramento persistente. Sangramento intenso ou dificuldade respiratória exigem atendimento imediato.',
    camposExtras: [
      {
        chave: 'tecnica_cirurgica',
        label: 'Técnica cirúrgica realizada',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        tipo: 'texto',
        origemAuto: 'tecnicas_materiais_prontuario',
        textoPadrao: 'Cirurgia periodontal com regularização óssea (osteotomia/osteoplastia), conforme planejamento clínico',
        placeholder: 'Ex.: Osteotomia / osteoplastia / aumento de coroa clínica',
        grupoVisual: 'pre_preenchido',
      },
    ],
  }),

  // ==================== C. ACOMPANHAMENTO CLÍNICO (19–23) ====================
  {
    codigoCatalogo: 'MOD-19',
    grupo: 'acompanhamento_clinico',
    categoria: 'recusa_informada',
    origemModelo: 'biblioteca',
    codigoModeloBase: 'MOD-19',
    modoEmissaoPadrao: 'guiado',
    titulo: '19 • Termo de Recusa Informada',
    subtitulo: 'Registro ético de recusa esclarecida — permite registrar recusa sem simular assinatura',
    palavrasChave: ['recusa', 'recusa informada', 'acompanhamento'],
    corpoTemplate: `Recomendação clínica apresentada: {{recomendacao_recusada}}
Justificativa clínica: {{justificativa_clinica}}
Riscos e consequências explicados diante da recusa: {{riscos_recusa}}
Alternativas apresentadas: {{alternativas}}
Manifestação do(a) paciente: {{manifestacao_paciente}}
Orientações de continuidade e sinais de alerta: {{orientacoes_continuidade}}`,
    blocoDeclaracao:
      'Declaro que recebi esclarecimentos claros sobre a recomendação clínica, seus riscos e alternativas, e decido livremente não aceitá-la neste momento. Compreendo que posso reconsiderar minha decisão e procurar a clínica a qualquer tempo para nova avaliação.',
    camposVariaveis: [
      {
        chave: 'recomendacao_recusada',
        label: 'Recomendação clínica recusada',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 1,
        tipo: 'textarea',
        placeholder: 'Descreva o procedimento ou exame recomendado...',
        textoAjuda: 'Campo individual obrigatório — descreva objetivamente a recomendação recusada.',
        grupoVisual: 'essencial',
      },
      {
        chave: 'manifestacao_paciente',
        label: 'Manifestação do paciente',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 2,
        tipo: 'textarea',
        placeholder: 'Síntese objetiva da manifestação do paciente...',
        textoAjuda: 'Registre de forma objetiva a decisão manifestada pelo paciente.',
        grupoVisual: 'essencial',
      },
      {
        chave: 'orientacoes_continuidade',
        label: 'Orientações de continuidade',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 3,
        tipo: 'textarea',
        textoPadrao:
          'Permanecer em acompanhamento odontológico periódico, procurar atendimento imediato diante de dor, edema, sangramento ou febre e ciência de que poderá reconsiderar a decisão a qualquer tempo.',
        placeholder: 'Cuidados e disponibilidade para reavaliação...',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'justificativa_clinica',
        label: 'Justificativa clínica',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 4,
        tipo: 'textarea',
        placeholder: 'Motivo clínico da indicação (opcional)...',
        grupoVisual: 'complementar',
      },
      {
        chave: 'riscos_recusa',
        label: 'Riscos da recusa explicados',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 5,
        tipo: 'textarea',
        textoPadrao:
          'Possível progressão do quadro clínico atual, agravamento de sintomas ou necessidade de abordagem mais complexa caso a recomendação não seja seguida.',
        placeholder: 'Riscos informados ao paciente...',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'alternativas',
        label: 'Alternativas apresentadas',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 6,
        tipo: 'textarea',
        placeholder: 'Alternativas discutidas (opcional)...',
        grupoVisual: 'complementar',
      },
    ],
    sugestoesRevisao:
      'Quando o paciente se recusar a assinar o termo, utilize o botão "Registrar recusa sem assinatura" (nunca simular assinatura do paciente).',
    exigeAssinaturaPaciente: true,
    permiteRecusaSemAssinatura: true,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  },
  {
    codigoCatalogo: 'MOD-20',
    grupo: 'acompanhamento_clinico',
    categoria: 'interrupcao_voluntaria',
    origemModelo: 'biblioteca',
    codigoModeloBase: 'MOD-20',
    modoEmissaoPadrao: 'guiado',
    titulo: '20 • Termo de Interrupção Voluntária de Tratamento',
    subtitulo: 'Registro objetivo de etapas concluídas, pendências e riscos da interrupção',
    palavrasChave: ['interrupção', 'desistência', 'tratamento', 'acompanhamento'],
    corpoTemplate: `Tratamento em curso: {{tratamento}}
Etapas efetivamente realizadas: {{etapas_realizadas}}
Etapas pendentes: {{etapas_pendentes}}
Motivo informado pelo(a) paciente: {{motivo_interrupcao}}
Riscos clínicos da interrupção: {{riscos_interrupcao}}
Alternativas e encaminhamentos orientados: {{alternativas_encaminhamentos}}`,
    blocoDeclaracao:
      'Manifesto minha decisão voluntária de interromper o tratamento após receber os devidos esclarecimentos sobre as etapas concluídas, pendências e riscos envolvidos. Estou ciente de que posso solicitar cópia da minha documentação clínica e agendar nova avaliação quando desejar.',
    camposVariaveis: [
      {
        chave: 'tratamento',
        label: 'Tratamento em curso',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 1,
        tipo: 'texto',
        origemAuto: 'procedimentos_planejados',
        placeholder: 'Ex.: Reabilitação estética / Tratamento ortodôntico',
        grupoVisual: 'essencial',
      },
      {
        chave: 'etapas_realizadas',
        label: 'Etapas realizadas',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 2,
        tipo: 'textarea',
        origemAuto: 'etapas_executadas',
        placeholder: 'Preenchido automaticamente quando houver etapas concluídas...',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'etapas_pendentes',
        label: 'Etapas pendentes',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 3,
        tipo: 'textarea',
        origemAuto: 'etapas_pendentes',
        placeholder: 'Etapas ainda não executadas do planejamento...',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'riscos_interrupcao',
        label: 'Riscos da interrupção',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 4,
        tipo: 'textarea',
        textoPadrao:
          'A interrupção antes da conclusão pode comprometer o resultado clínico ou estético previsto, ocasionar instabilidade de provisórios ou exigir replanejamento em caso de retomada futura.',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'alternativas_encaminhamentos',
        label: 'Alternativas e encaminhamentos',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 5,
        tipo: 'textarea',
        textoPadrao:
          'Possibilidade de retomada do tratamento mediante nova avaliação clínica e direito garantido à solicitação de cópia integral da documentação e exames do prontuário.',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'motivo_interrupcao',
        label: 'Motivo informado',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 6,
        tipo: 'textarea',
        placeholder: 'Opcional — registre apenas se o paciente desejar informar...',
        grupoVisual: 'complementar',
      },
    ],
    sugestoesRevisao: 'Registrar apenas fatos objetivos; não restringir o direito do paciente de solicitar cópia do prontuário.',
    exigeAssinaturaPaciente: true,
    permiteRecusaSemAssinatura: true,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  },
  {
    codigoCatalogo: 'MOD-21',
    grupo: 'acompanhamento_clinico',
    categoria: 'comunicacao_ausencia',
    origemModelo: 'biblioteca',
    codigoModeloBase: 'MOD-21',
    modoEmissaoPadrao: 'rapido',
    titulo: '21 • Comunicação de Ausência e Continuidade do Cuidado',
    subtitulo: 'Ausência isolada não constitui abandono nem recusa presumida',
    palavrasChave: ['ausência', 'falta', 'reagendamento', 'continuidade'],
    corpoTemplate: `Registramos ausência à consulta agendada em {{data_consulta}}. Recomendamos contato com a clínica para reagendamento e continuidade segura do cuidado odontológico.
Pendências clínicas e riscos individualizados: {{orientacoes_continuidade}}
Registro interno de tentativas de contato: {{tentativas_contato}}

Nota ética: A ausência isolada a uma consulta não constitui abandono de tratamento nem recusa presumida.`,
    blocoDeclaracao:
      'Ciente da comunicação de ausência e da disponibilidade da equipe para reagendamento e continuidade do atendimento.',
    camposVariaveis: [
      {
        chave: 'orientacoes_continuidade',
        label: 'Pendências e orientações de continuidade',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 1,
        tipo: 'textarea',
        textoPadrao:
          'Recomendamos o reagendamento da consulta em breve para acompanhamento adequado e continuidade segura do plano de cuidados, prevenindo desconfortos ou intercorrências.',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'tentativas_contato',
        label: 'Registro interno de tentativas de contato',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 2,
        tipo: 'textarea',
        placeholder: 'Ex.: WhatsApp enviado no dia da consulta e ligação de confirmação (opcional)',
        grupoVisual: 'complementar',
      },
    ],
    sugestoesRevisao: 'Comunicação respeitosa e orientativa; registrar tentativas reais de contato.',
    exigeAssinaturaPaciente: false,
    permiteRecusaSemAssinatura: true,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  },
  {
    codigoCatalogo: 'MOD-22',
    grupo: 'acompanhamento_clinico',
    categoria: 'conclusao_tratamento',
    origemModelo: 'biblioteca',
    codigoModeloBase: 'MOD-22',
    modoEmissaoPadrao: 'rapido',
    titulo: '22 • Termo de Conclusão de Tratamento',
    subtitulo: 'Sem quitação irrestrita ou renúncia de direitos do paciente',
    palavrasChave: ['conclusão', 'alta', 'finalização', 'manutenção'],
    corpoTemplate: `Procedimentos concluídos: {{procedimentos_realizados}}
Data da conclusão: {{data_conclusao}}
Avaliação clínica final: {{avaliacao_final}}
Pendências e orientações de manutenção: {{orientacoes_manutencao}}
Próximo retorno recomendado: {{data_retorno}}
Manifestação do(a) paciente: {{manifestacao_paciente}}`,
    blocoDeclaracao:
      'Declaro ciência das etapas clínicas concluídas, da avaliação final apresentada e dos cuidados de manutenção indicados. Este termo registra exclusivamente o encerramento das etapas acordadas, sem representar quitação irrestrita ou renúncia de direitos legais.',
    camposVariaveis: [
      {
        chave: 'procedimentos_realizados',
        label: 'Procedimentos concluídos',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 1,
        tipo: 'textarea',
        origemAuto: 'procedimentos_realizados',
        placeholder: 'Procedimentos finalizados neste ciclo de tratamento...',
        grupoVisual: 'essencial',
      },
      {
        chave: 'avaliacao_final',
        label: 'Avaliação clínica final',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 2,
        tipo: 'textarea',
        origemAuto: 'avaliacao_prontuario',
        textoPadrao:
          'Etapas clínicas previstas concluídas satisfatoriamente na avaliação desta data, com orientação sobre higiene, estabilidade oclusal e revisões periódicas.',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'orientacoes_manutencao',
        label: 'Pendências e orientações de manutenção',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 3,
        tipo: 'textarea',
        textoPadrao:
          'Manter higienização oral diária adequada, utilizar placa protetora quando indicada, comparecer às consultas periódicas de manutenção preventiva e comunicar prontamente qualquer sensibilidade ou intercorrência.',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'manifestacao_paciente',
        label: 'Manifestação do paciente',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 4,
        tipo: 'textarea',
        placeholder: 'Observações opcionais do paciente...',
        grupoVisual: 'complementar',
      },
    ],
    sugestoesRevisao: 'Não incluir cláusulas de quitação irrestrita nem exclusão de garantias legais.',
    exigeAssinaturaPaciente: true,
    permiteRecusaSemAssinatura: true,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  },
  {
    codigoCatalogo: 'MOD-23',
    grupo: 'acompanhamento_clinico',
    categoria: 'manutencao_preventiva',
    origemModelo: 'biblioteca',
    codigoModeloBase: 'MOD-23',
    modoEmissaoPadrao: 'rapido',
    titulo: '23 • Termo de Orientação de Manutenção Preventiva',
    subtitulo: 'Cuidados periódicos e acompanhamento individualizado',
    palavrasChave: ['manutenção', 'preventiva', 'retorno', 'polimento', 'profilaxia'],
    corpoTemplate: `Tratamento em acompanhamento: {{tratamento}}
Cuidados e orientações de manutenção: {{orientacoes_manutencao}}
Frequência individual recomendada: {{frequencia_retorno}}
Próximo retorno sugerido: {{data_retorno}}`,
    blocoDeclaracao:
      'Declaro ciência da importância das consultas de manutenção preventiva e da comunicação precoce de qualquer intercorrência. Eventual relação entre ausência de acompanhamento e intercorrência clínica exige avaliação técnica individualizada.',
    camposVariaveis: [
      {
        chave: 'tratamento',
        label: 'Tratamento em acompanhamento',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 1,
        tipo: 'texto',
        origemAuto: 'procedimentos_realizados',
        textoPadrao: 'Acompanhamento odontológico preventivo e manutenção clínica',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'orientacoes_manutencao',
        label: 'Cuidados de manutenção',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 2,
        tipo: 'textarea',
        textoPadrao:
          'Consultas periódicas para avaliação clínica e periodontal, profilaxia profissional, checagem oclusal e polimento ou manutenção de restaurações e reabilitações existentes.',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'frequencia_retorno',
        label: 'Frequência individual de retorno',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 3,
        tipo: 'texto',
        textoPadrao: 'A cada 6 meses, ou em intervalo menor conforme indicação clínica individual',
        placeholder: 'Ex.: A cada 6 meses',
        grupoVisual: 'pre_preenchido',
      },
    ],
    sugestoesRevisao: 'Ajustar frequência de manutenção ao risco periodontal/estético de cada paciente.',
    exigeAssinaturaPaciente: true,
    permiteRecusaSemAssinatura: true,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  },

  // ==================== D. DOCUMENTAÇÃO COMPLEMENTAR (25) — MOD-24 PRESERVADO INTOCADO! ====================
  {
    codigoCatalogo: 'MOD-25',
    grupo: 'documentacao_complementar',
    categoria: 'protocolo_entrega',
    origemModelo: 'biblioteca',
    codigoModeloBase: 'MOD-25',
    modoEmissaoPadrao: 'rapido',
    titulo: '25 • Protocolo de Entrega de Documentação Clínica',
    subtitulo: 'Comprovante de entrega de cópias de prontuário, exames ou termos (CFO Art. 18, I)',
    palavrasChave: ['protocolo', 'entrega', 'documentação', 'prontuário', 'cópia'],
    corpoTemplate: `Documentos entregues: {{documentos_entregues}}
Versões / identificações: {{versoes_documentos}}
Data e meio de entrega: {{data_entrega}} — Meio: {{meio_entrega}}
Destinatário identificado: {{destinatario}}`,
    blocoDeclaracao:
      'Declaro o recebimento dos documentos clínicos acima identificados, sem renúncia a direitos.',
    camposVariaveis: [
      {
        chave: 'documentos_entregues',
        label: 'Documentos entregues',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 1,
        tipo: 'textarea',
        placeholder: 'Liste exames, radiografias, cópias do prontuário, PDFs...',
        textoAjuda: 'Documento administrativo simples — não exige campos clínicos desnecessários.',
        grupoVisual: 'essencial',
      },
      {
        chave: 'meio_entrega',
        label: 'Meio de entrega',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 2,
        tipo: 'texto',
        textoPadrao: 'Presencial impresso / cópia digital via WhatsApp',
        placeholder: 'Ex.: Presencial impresso / WhatsApp / E-mail',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'versoes_documentos',
        label: 'Versões / códigos',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 3,
        tipo: 'texto',
        placeholder: 'Ex.: v1, arquivo PDF assinado',
        grupoVisual: 'complementar',
      },
    ],
    sugestoesRevisao: 'Cumpre o direito de acesso e fornecimento de cópia ao paciente (Resolução CFO 118/2012, Art. 18, I).',
    exigeAssinaturaPaciente: true,
    permiteRecusaSemAssinatura: false,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  },

  // ==================== E. REGISTRO INTERNO (COMPLEMENTO 26) ====================
  {
    codigoCatalogo: 'MOD-26',
    grupo: 'registro_interno',
    categoria: 'evolucao_intercorrencias',
    origemModelo: 'biblioteca',
    codigoModeloBase: 'MOD-26',
    modoEmissaoPadrao: 'guiado',
    titulo: '26 • Complemento: Registro de Evolução e Intercorrências',
    subtitulo: 'Registro clínico interno (CFO Art. 17) — sem assinatura obrigatória do paciente',
    palavrasChave: ['evolução', 'intercorrência', 'prontuário', 'conduta', 'registro interno'],
    corpoTemplate: `Data/hora do atendimento: {{data_hora_atendimento}}
Queixa principal: {{queixa}}
Avaliação clínica: {{avaliacao_clinica}}
Procedimentos realizados: {{procedimentos_realizados}}
Região / elementos: {{regiao_tratada}}
Técnicas e materiais utilizados: {{tecnicas_materiais}}
Intercorrências observadas: {{intercorrencias}}
Condutas adotadas: {{condutas}}
Orientações fornecidas: {{orientacoes}}
Prescrições e documentos vinculados: {{documentos_vinculados}}
Plano de acompanhamento: {{plano_acompanhamento}}`,
    blocoDeclaracao:
      'Registro clínico interno de evolução e intercorrências assinado exclusivamente pela cirurgiã-dentista responsável, integrante do prontuário odontológico (guarda mínima de 20 anos — Lei 13.787/2018).',
    camposVariaveis: [
      {
        chave: 'procedimentos_realizados',
        label: 'Procedimentos realizados',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 1,
        tipo: 'textarea',
        origemAuto: 'procedimentos_realizados',
        grupoVisual: 'essencial',
      },
      {
        chave: 'avaliacao_clinica',
        label: 'Avaliação clínica',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 2,
        tipo: 'textarea',
        origemAuto: 'avaliacao_prontuario',
        placeholder: 'Achados clínicos objetivos do atendimento...',
        grupoVisual: 'essencial',
      },
      {
        chave: 'queixa',
        label: 'Queixa principal',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 3,
        tipo: 'textarea',
        origemAuto: 'queixa_prontuario',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'regiao_tratada',
        label: 'Elementos dentários / região tratada',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 4,
        tipo: 'texto',
        origemAuto: 'regiao_tratada',
        placeholder: 'Ex.: Elementos 23, 24 e 25',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'condutas',
        label: 'Condutas adotadas',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 5,
        tipo: 'textarea',
        origemAuto: 'condutas_prontuario',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'plano_acompanhamento',
        label: 'Plano de acompanhamento',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 6,
        tipo: 'textarea',
        origemAuto: 'plano_tratamento',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'tecnicas_materiais',
        label: 'Técnicas e materiais',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 7,
        tipo: 'textarea',
        origemAuto: 'tecnicas_materiais_prontuario',
        grupoVisual: 'complementar',
      },
      {
        chave: 'intercorrencias',
        label: 'Intercorrências',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 8,
        tipo: 'textarea',
        origemAuto: 'intercorrencias_prontuario',
        placeholder: 'Informe se houve intercorrência ou "Sem intercorrências"',
        grupoVisual: 'complementar',
      },
      {
        chave: 'orientacoes',
        label: 'Orientações fornecidas',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 9,
        tipo: 'textarea',
        origemAuto: 'orientacoes_prontuario',
        grupoVisual: 'complementar',
      },
      {
        chave: 'documentos_vinculados',
        label: 'Prescrições e documentos vinculados',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 10,
        tipo: 'texto',
        grupoVisual: 'complementar',
      },
    ],
    sugestoesRevisao: 'Registro interno cronológico obrigatório do prontuário (CFO 118/2012, Art. 17). Não exige assinatura do paciente.',
    exigeAssinaturaPaciente: false,
    permiteRecusaSemAssinatura: false,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: false,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  },
  // ==================== F. CIÊNCIA DE ATENDIMENTO / ETAPA (V4.5.0 — MOD-28) ====================
  {
    codigoCatalogo: 'MOD-28',
    grupo: 'acompanhamento_clinico',
    categoria: 'ciencia_atendimento',
    origemModelo: 'biblioteca',
    codigoModeloBase: 'MOD-28',
    modoEmissaoPadrao: 'rapido',
    titulo: '28 • Registro de Atendimento e Ciência dos Procedimentos Realizados',
    subtitulo: 'Ciência individual por etapa ou consolidada por sessão — não substitui TCLE prévio (pendente de revisão clínica e jurídica)',
    palavrasChave: ['atendimento', 'sessão', 'etapa', 'ciência', 'procedimentos realizados', 'acompanhamento'],
    corpoTemplate: `Data do atendimento: {{data_procedimento}}
Modalidade de ciência: {{modalidade_atendimento}}
Procedimentos e sessões efetivamente realizados neste atendimento:
{{procedimentos_realizados}}

Etapas executadas: {{etapas_executadas}}
Elementos dentários / região tratada: {{regiao_tratada}}
Evoluções clínicas e informações pertinentes:
{{informacoes_atendimento}}

Orientações efetivamente fornecidas:
{{orientacoes_fornecidas}}

Próximo atendimento previsto: {{data_retorno}}

Nota legal e ética: Este documento registra exclusivamente a ciência do atendimento e dos procedimentos/sessões efetivamente realizados nesta data. Uma única assinatura aplica-se exclusivamente às sessões e procedimentos expressamente descritos nesta versão imutável. Não substitui o Termo de Consentimento Livre e Esclarecido (TCLE) obtido previamente, autorização de uso de imagem ou demais documentos específicos exigíveis, não implica renúncia de direitos, isenção de responsabilidade profissional, garantia automática de resultado, declaração automática de satisfação ou ausência presumida de intercorrências.`,
    blocoDeclaracao:
      'Declaro ciência de que compareci ao atendimento odontológico nesta data e de que foram realizados os procedimentos e etapas descritos acima, recebendo as orientações correspondentes. Esta manifestação refere-se exclusivamente a este atendimento, sem renúncia a quaisquer direitos legais.',
    camposVariaveis: [
      {
        chave: 'procedimentos_realizados',
        label: 'Procedimentos efetivamente realizados',
        obrigatorio: true,
        modoObrigatoriedade: 'obrigatorio',
        visivel: true,
        ordem: 1,
        tipo: 'textarea',
        origemAuto: 'procedimentos_realizados',
        grupoVisual: 'essencial',
      },
      {
        chave: 'regiao_tratada',
        label: 'Elementos dentários / região tratada',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 2,
        tipo: 'texto',
        origemAuto: 'regiao_tratada',
        placeholder: 'Ex.: Elementos 13 ao 23',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'modalidade_atendimento',
        label: 'Modalidade do registro',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 3,
        tipo: 'texto',
        textoPadrao: 'Assinatura consolidada da sessão',
        placeholder: 'Ex.: Assinatura consolidada da sessão / Individual por etapa',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'etapas_executadas',
        label: 'Etapas executadas',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 4,
        tipo: 'textarea',
        origemAuto: 'etapas_executadas',
        placeholder: 'Liste as etapas concluídas ou executadas parcialmente nesta sessão',
        grupoVisual: 'pre_preenchido',
      },
      {
        chave: 'informacoes_atendimento',
        label: 'Informações pertinentes ao atendimento',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 5,
        tipo: 'textarea',
        origemAuto: 'avaliacao_prontuario',
        placeholder: 'Síntese objetiva do atendimento realizado',
        grupoVisual: 'complementar',
      },
      {
        chave: 'orientacoes_fornecidas',
        label: 'Orientações efetivamente fornecidas',
        obrigatorio: false,
        modoObrigatoriedade: 'opcional',
        visivel: true,
        ordem: 6,
        tipo: 'textarea',
        origemAuto: 'orientacoes_prontuario',
        placeholder: 'Cuidados e orientações passados ao paciente nesta data',
        grupoVisual: 'complementar',
      },
    ],
    sugestoesRevisao:
      'Minuta V4.5.0 pendente de revisão clínica e jurídica antes de uso oficial. Em caso de recusa de assinatura pelo paciente, utilizar "Registrar recusa sem assinatura" preservando o registro clínico no prontuário.',
    exigeAssinaturaPaciente: true,
    permiteRecusaSemAssinatura: true,
    bloqueiaRetroativo: false,
    versao: 1,
    modeloAnteriorId: null,
    favorito: true,
    statusRevisaoClinica: 'pendente_revisao',
    statusRevisaoJuridica: 'pendente_revisao',
    referenciasNormativas: REFERENCIAS_BASE_CFO,
    isModeloInicial: true,
    arquivado: false,
  },
];

export const CATALOGO_INICIAL_MODELOS_CLINICOS = BIBLIOTECA_INICIAL_CENTRAL_V440;

/**
 * Busca a definição original imutável de um modelo inicial do catálogo (para "Restaurar padrão original"
 * e para mesclar sugestões de preenchimento com modelos antigos já gravados no banco).
 */
export function obterModeloOriginalCatalogo(codigoCatalogo?: string | null): ModeloInicialSeed | null {
  if (!codigoCatalogo) return null;
  const norm = String(codigoCatalogo).trim().toUpperCase();
  return BIBLIOTECA_INICIAL_CENTRAL_V440.find((m) => m.codigoCatalogo.toUpperCase() === norm) || null;
}

/**
 * Avalia se um campo está visível e obrigatório considerando sua configuração individual
 * (obrigatorio | opcional | oculto | condicional) e os valores preenchidos atuais.
 */
export function avaliarVisibilidadeEObrigatoriedadeCampo(
  campo: CampoVariavelModelo,
  valores: Record<string, string | null | undefined>
): { visivel: boolean; obrigatorioEfetivo: boolean } {
  const modo = campo.modoObrigatoriedade || (campo.obrigatorio ? 'obrigatorio' : 'opcional');
  if (campo.visivel === false || modo === 'oculto') {
    return { visivel: false, obrigatorioEfetivo: false };
  }

  if (campo.condicaoExibicao && campo.condicaoExibicao.campoChave) {
    const valRef = String(valores[campo.condicaoExibicao.campoChave] ?? '').trim();
    const alvo = String(campo.condicaoExibicao.valor ?? '').trim().toLowerCase();
    let condOk = false;
    if (campo.condicaoExibicao.operador === 'preenchido') {
      condOk = valRef.length > 0;
    } else if (campo.condicaoExibicao.operador === 'igual') {
      condOk = valRef.toLowerCase() === alvo;
    } else if (campo.condicaoExibicao.operador === 'contem') {
      condOk = alvo.length > 0 && valRef.toLowerCase().includes(alvo);
    }
    if (!condOk) {
      return { visivel: false, obrigatorioEfetivo: false };
    }
    return {
      visivel: true,
      obrigatorioEfetivo: modo === 'obrigatorio' || modo === 'condicional',
    };
  }

  return {
    visivel: true,
    obrigatorioEfetivo: modo === 'obrigatorio',
  };
}

// =============================================================================
// DEDUPLICAÇÃO GLOBAL DE CAMPOS + RESOLUÇÃO EM TEMPO REAL (6 CAMADAS V4.4.0)
// Regra global: cada informação é preenchida APENAS UMA VEZ e reutilizada em todo o documento.
// =============================================================================

/**
 * Chaves gerenciadas automaticamente pelo cabeçalho único ou pelos dados cadastrais
 * (NUNCA devem aparecer duplicadas na seção de campos clínicos do modelo).
 */
export const CHAVES_CAMPOS_AUTOMATICOS_OU_UNICOS = new Set<string>([
  'data_procedimento',
  'data_atendimento',
  'data_retorno',
  'data_emissao',
  'data_atual',
  'data_conclusao',
  'data_entrega',
  'data_consulta',
  'data_hora_atendimento',
  'nome_paciente',
  'identificacao_paciente',
  'cpf_paciente',
  'rg_paciente',
  'data_nascimento_paciente',
  'idade_paciente',
  'endereco_paciente',
  'telefone_paciente',
  'email_paciente',
  'nome_responsavel_legal',
  'cpf_responsavel_legal',
  'destinatario',
  'nome_profissional',
  'cro_profissional',
  'nome_clinica',
  'dados_clinica',
  'cnpj_clinica',
  'telefone_clinica',
  'numero_documento',
  'codigo_documento',
]);

/**
 * Enriquece modelos iniciais legados (já salvos no banco antes da evolução V5.2)
 * com as sugestões individuais e obrigatoriedade refinada do catálogo, preservando
 * qualquer personalização explícita feita pela profissional.
 */
export function enriquecerModeloComSugestoesPadrao(
  modelo: ModeloClinicoBiblioteca
): ModeloClinicoBiblioteca {
  const codigoBase = modelo.codigoModeloBase || (modelo.isModeloInicial ? modelo.codigoCatalogo : null);
  const original = obterModeloOriginalCatalogo(codigoBase);
  if (!original) return modelo;

  const mapaOriginal = new Map(original.camposVariaveis.map((c) => [c.chave, c]));
  const camposJaConfiguradosV52 = (modelo.camposVariaveis || []).some(
    (c) => Boolean(c.modoObrigatoriedade) || Boolean(c.textoPadrao)
  );

  const camposEnriquecidos = (modelo.camposVariaveis || []).map((c, idx) => {
    const orig = mapaOriginal.get(c.chave);
    if (!orig) {
      return {
        ...c,
        modoObrigatoriedade: c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional'),
        visivel: c.visivel ?? true,
        ordem: c.ordem ?? idx + 1,
      };
    }
    if (camposJaConfiguradosV52) {
      return {
        ...orig,
        ...c,
        textoPadrao: c.textoPadrao !== undefined ? c.textoPadrao : orig.textoPadrao,
        origemAuto: c.origemAuto || orig.origemAuto,
        modoObrigatoriedade: c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional'),
        visivel: c.visivel ?? true,
        ordem: c.ordem ?? orig.ordem ?? idx + 1,
      };
    }
    // Modelo inicial legado da V4.4.0 sem configuração individual: adota o refinamento inteligente V5.2
    return {
      ...c,
      ...orig,
      label: c.label || orig.label,
    };
  });

  return {
    ...modelo,
    codigoModeloBase: modelo.codigoModeloBase || original.codigoCatalogo,
    origemModelo: modelo.origemModelo || (modelo.isModeloInicial ? 'biblioteca' : 'personalizado'),
    modoEmissaoPadrao: modelo.modoEmissaoPadrao || original.modoEmissaoPadrao || 'rapido',
    camposVariaveis: camposEnriquecidos,
  };
}

/**
 * Deduplica e normaliza os campos clínicos exibidos no formulário.
 * Garante compatibilidade mesmo com modelos já persistidos no banco antes da atualização.
 */
export function normalizarCamposClinicosModelo(
  campos: CampoVariavelModelo[],
  templates?: string[],
  valoresAtuais?: Record<string, string | null | undefined>
): {
  camposClinicos: CampoVariavelModelo[];
  camposObrigatorios: CampoVariavelModelo[];
  camposOpcionais: CampoVariavelModelo[];
  usaDataRetorno: boolean;
} {
  const seen = new Set<string>();
  const lista: CampoVariavelModelo[] = [];
  const textoTodos = (templates || []).join('\n');
  let usaDataRetorno = /\{\{\s*data_retorno\s*\}\}/.test(textoTodos);

  const ordenados = [...(campos || [])].sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999));
  const temRegiaoTratada = ordenados.some((c) => c.chave === 'regiao_tratada');

  for (const raw of ordenados) {
    const chave = String(raw.chave || '').trim();
    if (!chave) continue;
    if (chave === 'data_retorno') {
      usaDataRetorno = true;
      continue;
    }
    if (CHAVES_CAMPOS_AUTOMATICOS_OU_UNICOS.has(chave)) {
      continue;
    }
    // Unifica elementos_dentarios com regiao_tratada para evitar dois inputs sobrepostos no MOD-27
    if (chave === 'elementos_dentarios' && temRegiaoTratada) {
      continue;
    }
    if (seen.has(chave)) continue;
    seen.add(chave);
    const cleanLabel = raw.label.replace(/\s*\(opcional\)\s*$/i, '').trim();
    const modo = raw.modoObrigatoriedade || (raw.obrigatorio ? 'obrigatorio' : 'opcional');
    const visivel = raw.visivel !== false && modo !== 'oculto';
    lista.push({
      ...raw,
      chave,
      modoObrigatoriedade: modo,
      visivel,
      obrigatorio: modo === 'obrigatorio',
      label:
        chave === 'regiao_tratada'
          ? 'Elementos dentários / região tratada'
          : cleanLabel,
    });
  }

  const visiveis = valoresAtuais
    ? lista.filter((c) => avaliarVisibilidadeEObrigatoriedadeCampo(c, valoresAtuais).visivel)
    : lista.filter((c) => c.visivel !== false && c.modoObrigatoriedade !== 'oculto');

  return {
    camposClinicos: visiveis,
    camposObrigatorios: visiveis.filter((c) =>
      valoresAtuais
        ? avaliarVisibilidadeEObrigatoriedadeCampo(c, valoresAtuais).obrigatorioEfetivo
        : c.obrigatorio
    ),
    camposOpcionais: visiveis.filter((c) =>
      valoresAtuais
        ? !avaliarVisibilidadeEObrigatoriedadeCampo(c, valoresAtuais).obrigatorioEfetivo
        : !c.obrigatorio
    ),
    usaDataRetorno,
  };
}

/**
 * Auditoria automatizada de duplicidade em todos os modelos da biblioteca.
 */
export function auditarDuplicidadeCamposBiblioteca(
  modelos: Array<{ codigoCatalogo: string; camposVariaveis: CampoVariavelModelo[]; corpoTemplate?: string }> = BIBLIOTECA_INICIAL_CENTRAL_V440
): {
  totalModelosAuditados: number;
  duplicidadesEncontradas: Array<{ codigoCatalogo: string; motivo: string }>;
  aprovado: boolean;
} {
  const duplicidades: Array<{ codigoCatalogo: string; motivo: string }> = [];
  for (const m of modelos) {
    const chavesVistas = new Set<string>();
    const chavesBrutas = (m.camposVariaveis || []).map((c) => c.chave);
    for (const chave of chavesBrutas) {
      if (chavesVistas.has(chave)) {
        duplicidades.push({ codigoCatalogo: m.codigoCatalogo, motivo: `Chave repetida: ${chave}` });
      }
      chavesVistas.add(chave);
      if (CHAVES_CAMPOS_AUTOMATICOS_OU_UNICOS.has(chave)) {
        duplicidades.push({
          codigoCatalogo: m.codigoCatalogo,
          motivo: `Campo de cabeçalho/cadastro duplicado na seção clínica: ${chave}`,
        });
      }
    }
    if (chavesVistas.has('regiao_tratada') && chavesVistas.has('elementos_dentarios')) {
      duplicidades.push({
        codigoCatalogo: m.codigoCatalogo,
        motivo: 'Sobreposição de campos regiao_tratada e elementos_dentarios',
      });
    }
  }
  return {
    totalModelosAuditados: modelos.length,
    duplicidadesEncontradas: duplicidades,
    aprovado: duplicidades.length === 0,
  };
}

/**
 * Expande aliases coerentes para que uma informação preenchida UMA ÚNICA VEZ
 * alimente automaticamente todas as variáveis correspondentes em qualquer modelo.
 */
export function expandirAliasesValoresDocumento(
  valores: Record<string, string | null | undefined>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(valores || {})) {
    if (k.startsWith('__')) continue;
    out[k] = String(v ?? '').trim();
  }

  const dataProc = out.data_procedimento || out.data_atendimento || '';
  if (dataProc) {
    if (!out.data_procedimento) out.data_procedimento = dataProc;
    if (!out.data_atendimento) out.data_atendimento = dataProc;
    if (!out.data_conclusao) out.data_conclusao = dataProc;
    if (!out.data_entrega) out.data_entrega = dataProc;
    if (!out.data_consulta) out.data_consulta = dataProc;
    if (!out.data_hora_atendimento) out.data_hora_atendimento = dataProc;
  }

  if (out.data_emissao && !out.data_atual) out.data_atual = out.data_emissao;
  if (out.data_atual && !out.data_emissao) out.data_emissao = out.data_atual;
  if (out.numero_documento && !out.codigo_documento) out.codigo_documento = out.numero_documento;
  if (out.codigo_documento && !out.numero_documento) out.numero_documento = out.codigo_documento;
  if (out.cpf_paciente && !out.identificacao_paciente) out.identificacao_paciente = out.cpf_paciente;
  if (out.identificacao_paciente && !out.cpf_paciente) out.cpf_paciente = out.identificacao_paciente;
  if (out.nome_clinica && !out.dados_clinica) out.dados_clinica = out.nome_clinica;
  if (out.procedimentos_realizados && !out.procedimentos) out.procedimentos = out.procedimentos_realizados;
  if (out.procedimentos && !out.procedimentos_realizados) out.procedimentos_realizados = out.procedimentos;

  // Reaproveitamento bidirecional entre regiao_tratada e elementos_dentarios (MOD-27 e derivados)
  if (out.regiao_tratada && !out.elementos_dentarios) {
    out.elementos_dentarios = out.regiao_tratada;
  } else if (out.elementos_dentarios && !out.regiao_tratada) {
    out.regiao_tratada = out.elementos_dentarios;
  }

  if (out.nome_paciente && !out.destinatario) {
    out.destinatario = out.nome_paciente;
  }

  if (out.procedimentos_realizados && !out.procedimento_proposto) {
    out.procedimento_proposto = out.procedimentos_realizados;
  }
  if (out.procedimentos_realizados && !out.tratamento) {
    out.tratamento = out.procedimentos_realizados;
  }

  return out;
}

/**
 * Extrai dados clínicos reais de um prontuário vinculado, sem inventar informações.
 */
export function extrairDadosClinicosDeProntuario(prontuario?: {
  data?: Date | string | null;
  queixaPrincipal?: string | null;
  exameClinico?: string | null;
  diagnostico?: string | null;
  planoTratamento?: string | null;
  procedimentosRealizados?: string[] | null;
  observacoes?: string | null;
  restauracoesPreexistentes?: { dentesEnvolvidos?: string | null } | null;
} | null): {
  dataProcedimentoIso?: string;
  valoresIniciais: Record<string, string>;
} {
  if (!prontuario) return { valoresIniciais: {} };

  const valoresIniciais: Record<string, string> = {};
  let dataProcedimentoIso: string | undefined;

  if (prontuario.data) {
    const dt = new Date(prontuario.data);
    if (!Number.isNaN(dt.getTime())) {
      dataProcedimentoIso = dataParaIsoMaceio(dt);
      const [y, m, d] = dataProcedimentoIso.split('-');
      const dataBr = `${d}/${m}/${y}`;
      const horaBr = formatarHoraBrMaceio(dt);
      valoresIniciais.data_procedimento = dataBr;
      valoresIniciais.data_hora_atendimento = horaBr && horaBr !== '00:00' ? `${dataBr} às ${horaBr}` : dataBr;
    }
  }

  if (prontuario.queixaPrincipal?.trim()) {
    valoresIniciais.queixa = prontuario.queixaPrincipal.trim();
  }
  if (prontuario.exameClinico?.trim()) {
    valoresIniciais.avaliacao_clinica = prontuario.exameClinico.trim();
  }
  if (prontuario.diagnostico?.trim()) {
    valoresIniciais.diagnostico = prontuario.diagnostico.trim();
  }
  if (prontuario.planoTratamento?.trim()) {
    valoresIniciais.plano_acompanhamento = prontuario.planoTratamento.trim();
  }
  if (Array.isArray(prontuario.procedimentosRealizados) && prontuario.procedimentosRealizados.length > 0) {
    const lista = prontuario.procedimentosRealizados.map((p) => String(p).trim()).filter(Boolean);
    if (lista.length > 0) {
      valoresIniciais.procedimentos_realizados = lista.join(', ');
    }
  }
  if (prontuario.observacoes?.trim()) {
    valoresIniciais.orientacoes = prontuario.observacoes.trim();
  }
  if (prontuario.restauracoesPreexistentes?.dentesEnvolvidos?.trim()) {
    valoresIniciais.regiao_tratada = prontuario.restauracoesPreexistentes.dentesEnvolvidos.trim();
  }

  return { dataProcedimentoIso, valoresIniciais };
}

export interface ResultadoResolucaoVariaveis {
  textoRenderizado: string;
  textoAoVivoSemPlaceholdersBrutos: string;
  camposObrigatoriosFaltantes: CampoVariavelModelo[];
  variaveisNaoResolvidas: string[];
  prontoParaEmissao: boolean;
}

/**
 * Remove blocos de sugestões internas de revisão profissional que eventualmente existam
 * em modelos herdados no banco, garantindo que instruções internas nunca apareçam no
 * documento ou PDF entregue ao paciente (V5.0.2 — Frente A, Item 2).
 */
export function removerSugestoesInternasDoTexto(texto: string): string {
  if (!texto) return '';
  return String(texto)
    .replace(
      /\n*Observa[cç][õo]es cl[íi]nicas espec[íi]ficas para revis[ãa]o individual:\s*[\s\S]*?(?=\n\[|\n{2,}[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]|$)/gi,
      ''
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface ResultadoValidacaoRetroativo {
  permitido: boolean;
  isRetroativo: boolean;
  exigeRegistroTardioAuditado: boolean;
  tipo: 'ok' | 'bloqueio_consentimento_previo' | 'registro_tardio_auditado';
  mensagem: string;
}

/**
 * Validação efetiva de datas retroativas em documentos clínicos (V5.0.2 — Frente A, Item 5):
 * - Modelos com `bloqueiaRetroativo: true` (TCLEs / consentimento prévio): BLOQUEIO RIGOROSO
 *   quando a data do procedimento é anterior à data operacional atual em America/Maceio.
 * - Modelos com `bloqueiaRetroativo: false` (evolução, prontuário, orientações, relatórios):
 *   PERMITE registro tardio legítimo desde que identificado e auditado (com justificativa).
 */
export function validarDataDocumentoRetroativo(params: {
  dataProcedimentoIso?: string | null;
  hojeIso?: string;
  bloqueiaRetroativo: boolean;
  registroTardioConfirmado?: boolean;
  justificativaRegistroTardio?: string;
}): ResultadoValidacaoRetroativo {
  const hoje = params.hojeIso ? dataParaIsoMaceio(params.hojeIso) : hojeIsoMaceio();
  const dataDoc = params.dataProcedimentoIso ? dataParaIsoMaceio(params.dataProcedimentoIso) : hoje;

  if (!dataDoc || dataDoc >= hoje) {
    return {
      permitido: true,
      isRetroativo: false,
      exigeRegistroTardioAuditado: false,
      tipo: 'ok',
      mensagem: '',
    };
  }

  if (params.bloqueiaRetroativo) {
    return {
      permitido: false,
      isRetroativo: true,
      exigeRegistroTardioAuditado: false,
      tipo: 'bloqueio_consentimento_previo',
      mensagem:
        'Consentimento prévio (TCLE) não pode ser emitido com data retroativa. Informe a data atual ou futura para esclarecimento e assinatura antes do procedimento.',
    };
  }

  const justificativaLimpa = String(params.justificativaRegistroTardio || '').trim();
  const auditadoOk = Boolean(params.registroTardioConfirmado) && justificativaLimpa.length >= 5;

  return {
    permitido: auditadoOk,
    isRetroativo: true,
    exigeRegistroTardioAuditado: true,
    tipo: 'registro_tardio_auditado',
    mensagem: auditadoOk
      ? 'Registro tardio identificado e auditado (data do atendimento anterior à data real de emissão).'
      : 'Data anterior a hoje detectada. Confirme o registro tardio e informe breve justificativa para auditoria clínica.',
  };
}

/**
 * Remove tags HTML cruas, sugestões internas de revisão, seções órfãs vazias e
 * linhas auxiliares do documento final entregue ao paciente / PDF.
 */
export function sanitizarTextoFinalDocumento(texto: string): string {
  if (!texto) return '';
  let limpo = removerSugestoesInternasDoTexto(texto)
    // Proteção estrita contra XSS e conteúdo malicioso (Seção 10)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<(?:iframe|object|embed|applet|svg|math|form|meta|link|base)[\s\S]*?(?:<\/(?:iframe|object|embed|applet|svg|math|form)>|\/?>)/gi, '')
    .replace(/\bon[a-z]{2,20}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(?:javascript|vbscript)\s*:/gi, '')
    .replace(/data\s*:\s*text\/html/gi, '')
    // Remove eventuais tags HTML técnicas mantendo quebras limpas
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  // Remove títulos de seção [SEÇÃO] que ficaram sem nenhum conteúdo abaixo (seções vazias)
  const linhas = limpo.split('\n');
  const filtradas: string[] = [];
  for (let i = 0; i < linhas.length; i++) {
    const ln = linhas[i];
    const tr = ln.trim();
    const isSecao =
      tr.startsWith('[') &&
      tr.endsWith(']') &&
      tr.length > 2 &&
      !/^\[(?:IMG:|SUB:|ALIGN:|Preencher:|x\]|\s\])/i.test(tr);
    if (isSecao) {
      // Verifica se há alguma linha de conteúdo antes da próxima seção ou fim do texto
      let temConteudo = false;
      for (let j = i + 1; j < linhas.length; j++) {
        const prox = linhas[j].trim();
        if (!prox) continue;
        const proxSecao =
          prox.startsWith('[') &&
          prox.endsWith(']') &&
          prox.length > 2 &&
          !/^\[(?:IMG:|SUB:|ALIGN:|Preencher:|x\]|\s\])/i.test(prox);
        if (proxSecao) break;
        temConteudo = true;
        break;
      }
      if (!temConteudo) continue;
    }
    filtradas.push(ln);
  }

  return filtradas
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function resolverVariaveisDocumento(params: {
  template: string;
  camposVariaveis: CampoVariavelModelo[];
  valores: Record<string, string | null | undefined>;
  textoPersonalizadoManual?: string | null;
}): ResultadoResolucaoVariaveis {
  const templateSanitizado = removerSugestoesInternasDoTexto(params.template || '');
  const valoresExpandidos = expandirAliasesValoresDocumento(params.valores);
  const { camposClinicos } = normalizarCamposClinicosModelo(
    params.camposVariaveis || [],
    [templateSanitizado],
    valoresExpandidos
  );
  const mapaCampos = new Map<string, CampoVariavelModelo>();
  for (const c of params.camposVariaveis || []) {
    mapaCampos.set(c.chave, c);
  }
  for (const c of camposClinicos) {
    mapaCampos.set(c.chave, c);
  }

  const faltantes: CampoVariavelModelo[] = [];
  for (const campo of camposClinicos) {
    const estado = avaliarVisibilidadeEObrigatoriedadeCampo(campo, valoresExpandidos);
    if (!estado.visivel) continue;
    const val = String(valoresExpandidos[campo.chave] ?? '').trim();
    if (estado.obrigatorioEfetivo && !val) {
      faltantes.push(campo);
    }
  }

  // Processa linha a linha:
  // - Campos ocultos ou condicionais inativos são omitidos sem deixar vestígio
  // - Campos preenchidos são substituídos imediatamente
  // - Linhas com apenas opcionais vazios são ocultadas integralmente
  // - Campos obrigatórios vazios no texto ao vivo exibem marcador legível [Preencher: Label] (ZERO {{...}} brutos!)
  const linhas = templateSanitizado.split('\n');
  const linhasRenderizadas: string[] = [];
  const linhasAoVivo: string[] = [];

  for (const linha of linhas) {
    const placeholders = Array.from(linha.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g));
    if (placeholders.length === 0) {
      linhasRenderizadas.push(linha);
      linhasAoVivo.push(linha);
      continue;
    }

    let todosOpcionaisVazios = true;
    let linhaOut = linha;
    let linhaLive = linha;

    for (const match of placeholders) {
      const chave = match[1];
      const def = mapaCampos.get(chave);
      const estado = def
        ? avaliarVisibilidadeEObrigatoriedadeCampo(def, valoresExpandidos)
        : { visivel: true, obrigatorioEfetivo: false };
      const val = estado.visivel ? String(valoresExpandidos[chave] ?? '').trim() : '';

      if (val) {
        todosOpcionaisVazios = false;
        linhaOut = linhaOut.replace(match[0], val);
        linhaLive = linhaLive.replace(match[0], val);
      } else if (!estado.visivel || !estado.obrigatorioEfetivo) {
        linhaOut = linhaOut.replace(match[0], '');
        linhaLive = linhaLive.replace(match[0], '');
      } else {
        todosOpcionaisVazios = false;
        const rotulo = (def?.label || chave).replace(/\s*\(opcional\)\s*$/i, '').trim();
        linhaLive = linhaLive.replace(match[0], `[Preencher: ${rotulo}]`);
      }
    }

    if (todosOpcionaisVazios) {
      continue;
    }

    // Limpa sobras de separadores (ex.: "— Região/elementos:" quando apenas a 2ª variável ficou vazia)
    const limparSeparadoresVazios = (s: string) =>
      s
        .replace(/\s*[—\-|]\s*[^:\n]{1,40}:\s*$/g, '')
        .replace(/\s+[—\-|:]\s*$/, '')
        .trimEnd();

    const limpa = limparSeparadoresVazios(linhaOut);
    if (limpa.trim() && !/^[A-Za-zÀ-ÿ0-9\s/()]+:\s*$/.test(limpa.trim())) {
      linhasRenderizadas.push(limpa);
    }
    const limpaLive = limparSeparadoresVazios(linhaLive);
    if (limpaLive.trim()) {
      linhasAoVivo.push(limpaLive);
    }
  }

  const textoBaseAuto = sanitizarTextoFinalDocumento(linhasRenderizadas.join('\n'));
  const textoLiveAuto = linhasAoVivo.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  // Se houver personalização manual ativa, usa-a como fonte do texto final (ainda sanitizando HTML/notas internas)
  const textoFinal =
    typeof params.textoPersonalizadoManual === 'string' && params.textoPersonalizadoManual.trim().length > 0
      ? sanitizarTextoFinalDocumento(params.textoPersonalizadoManual)
      : textoBaseAuto;

  const restantes = Array.from(textoFinal.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)).map((m) => m[1]);
  const marcadoresPendentes = Array.from(textoFinal.matchAll(/\[Preencher:\s*([^\]]+)\]/g)).map((m) => m[1]);

  return {
    textoRenderizado: textoFinal,
    textoAoVivoSemPlaceholdersBrutos:
      typeof params.textoPersonalizadoManual === 'string' && params.textoPersonalizadoManual.trim().length > 0
        ? params.textoPersonalizadoManual
        : textoLiveAuto,
    camposObrigatoriosFaltantes: faltantes,
    variaveisNaoResolvidas: Array.from(new Set([...restantes, ...marcadoresPendentes])),
    prontoParaEmissao:
      faltantes.length === 0 && restantes.length === 0 && marcadoresPendentes.length === 0 && textoFinal.length > 0,
  };
}

export interface ResultadoSincronizacaoManual {
  textoAtualizado: string;
  conflito: boolean;
  conflitoInfo?: {
    campoLabel: string;
    valorNovo: string;
    textoSugeridoPeloModelo: string;
  };
}

/**
 * Sincroniza uma alteração de campo clínico com um texto que já recebeu edições manuais da profissional.
 * - Se conseguir atualizar cirurgicamente o trecho do campo sem tocar nas demais edições manuais, faz sem conflito.
 * - Se a profissional reescreveu ou removeu aquele trecho, PRESERVA a edição manual e sinaliza conflito para escolha explícita.
 */
export function sincronizarCampoComTextoManual(params: {
  textoManualAtual: string;
  campoLabel: string;
  valorAnterior: string;
  valorNovo: string;
  textoAutoNovo: string;
}): ResultadoSincronizacaoManual {
  const atual = params.textoManualAtual;
  const anterior = params.valorAnterior.trim();
  const novo = params.valorNovo.trim();
  const marcador = `[Preencher: ${params.campoLabel.replace(/\s*\(opcional\)\s*$/i, '').trim()}]`;

  if (anterior && atual.includes(anterior)) {
    const substituto = novo || marcador;
    return {
      textoAtualizado: atual.split(anterior).join(substituto),
      conflito: false,
    };
  }

  if (atual.includes(marcador)) {
    const substituto = novo || marcador;
    return {
      textoAtualizado: atual.split(marcador).join(substituto),
      conflito: false,
    };
  }

  // A profissional editou manualmente o trecho correspondente: preservar edição manual e oferecer escolha!
  return {
    textoAtualizado: atual,
    conflito: true,
    conflitoInfo: {
      campoLabel: params.campoLabel,
      valorNovo: novo,
      textoSugeridoPeloModelo: params.textoAutoNovo,
    },
  };
}

export interface SegmentoTextoClinico {
  texto: string;
  negrito: boolean;
  italico?: boolean;
  sublinhado?: boolean;
}

export interface BlocoLinhaFormatada {
  tipo:
    | 'vazia'
    | 'titulo'
    | 'subtitulo'
    | 'lista'
    | 'lista_numerada'
    | 'checkbox'
    | 'tabela'
    | 'quebra_pagina'
    | 'imagem'
    | 'paragrafo';
  segmentos: SegmentoTextoClinico[];
  alinhamento?: 'left' | 'center' | 'right' | 'justify';
  numero?: number;
  marcado?: boolean;
  linhasTabela?: string[][];
  imagemId?: string;
}

/**
 * Parser seguro para renderizar títulos [Seção], subtítulos [SUB:...], **negrito**, *itálico*,
 * __sublinhado__, listas (• / - / 1.), checkboxes ([ ] / [x]), tabelas (| a | b |), alinhamento,
 * imagens [IMG:id] e quebras de página de forma idêntica no editor, prévia A4, página pública e PDF
 * (zero HTML inseguro).
 */
export function parsearLinhasDocumentoClinico(texto: string): BlocoLinhaFormatada[] {
  const parseSegmentos = (str: string): SegmentoTextoClinico[] => {
    const partes: SegmentoTextoClinico[] = [];
    const regex = /(\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(str)) !== null) {
      if (m.index > last) {
        partes.push({ texto: str.slice(last, m.index), negrito: false });
      }
      if (m[2] !== undefined) {
        partes.push({ texto: m[2], negrito: true });
      } else if (m[3] !== undefined) {
        partes.push({ texto: m[3], negrito: false, sublinhado: true });
      } else if (m[4] !== undefined) {
        partes.push({ texto: m[4], negrito: false, italico: true });
      }
      last = m.index + m[0].length;
    }
    if (last < str.length) {
      partes.push({ texto: str.slice(last), negrito: false });
    }
    return partes.length > 0 ? partes : [{ texto: str, negrito: false }];
  };

  const linhas = String(texto || '').split('\n');
  const blocos: BlocoLinhaFormatada[] = [];
  let i = 0;

  while (i < linhas.length) {
    const rawLine = linhas[i];
    let trimmed = rawLine.trim();
    i += 1;

    if (!trimmed) {
      blocos.push({ tipo: 'vazia', segmentos: [] });
      continue;
    }

    if (/^---QUEBRA-DE-PAGINA---$/i.test(trimmed)) {
      blocos.push({ tipo: 'quebra_pagina', segmentos: [] });
      continue;
    }

    // Extrai diretiva de alinhamento opcional [ALIGN:center]
    let alinhamento: BlocoLinhaFormatada['alinhamento'] = undefined;
    const alignMatch = trimmed.match(/^\[ALIGN:(left|center|right|justify)\]\s*/i);
    if (alignMatch) {
      alinhamento = alignMatch[1].toLowerCase() as BlocoLinhaFormatada['alinhamento'];
      trimmed = trimmed.slice(alignMatch[0].length).trim();
    }

    // Imagem embutida [IMG:id]
    const imgMatch = trimmed.match(/^\[IMG:([a-zA-Z0-9_-]+)\]$/);
    if (imgMatch) {
      blocos.push({ tipo: 'imagem', imagemId: imgMatch[1], alinhamento, segmentos: [] });
      continue;
    }

    // Subtítulo [SUB:texto]
    const subMatch = trimmed.match(/^\[SUB:(.+)\]$/i);
    if (subMatch) {
      blocos.push({
        tipo: 'subtitulo',
        alinhamento,
        segmentos: parseSegmentos(subMatch[1].trim()),
      });
      continue;
    }

    // Tabela Markdown | col1 | col2 |
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
      const linhasTabela: string[][] = [];
      const parseRow = (rowStr: string) =>
        rowStr
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim());

      const primeira = parseRow(trimmed);
      if (!primeira.every((c) => /^[-:\s]+$/.test(c))) {
        linhasTabela.push(primeira);
      }

      while (i < linhas.length) {
        const nextTrim = linhas[i].trim();
        if (nextTrim.startsWith('|') && nextTrim.endsWith('|') && nextTrim.length > 2) {
          i += 1;
          const cols = parseRow(nextTrim);
          if (!cols.every((c) => /^[-:\s]+$/.test(c))) {
            linhasTabela.push(cols);
          }
        } else {
          break;
        }
      }

      if (linhasTabela.length > 0) {
        blocos.push({ tipo: 'tabela', linhasTabela, segmentos: [] });
        continue;
      }
    }

    // Caixa de seleção [ ] ou [x]
    const chkMatch = trimmed.match(/^\[( |x|X|✓)\]\s+(.+)$/);
    if (chkMatch) {
      blocos.push({
        tipo: 'checkbox',
        marcado: chkMatch[1] !== ' ',
        alinhamento,
        segmentos: parseSegmentos(chkMatch[2]),
      });
      continue;
    }

    // Título de seção [Seção]
    if (trimmed.startsWith('[') && trimmed.endsWith(']') && trimmed.length > 2 && !/^\[Preencher:/i.test(trimmed)) {
      blocos.push({
        tipo: 'titulo',
        alinhamento,
        segmentos: [{ texto: trimmed.slice(1, -1), negrito: true }],
      });
      continue;
    }

    // Lista numerada (1. item)
    const numMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (numMatch) {
      blocos.push({
        tipo: 'lista_numerada',
        numero: Number(numMatch[1]),
        alinhamento,
        segmentos: parseSegmentos(numMatch[2]),
      });
      continue;
    }

    // Lista com marcadores (• item / - item)
    if (/^(?:[•●▪]\s+|-\s+)/.test(trimmed)) {
      const conteudo = trimmed.replace(/^(?:[•●▪]\s+|-\s+)/, '');
      blocos.push({
        tipo: 'lista',
        alinhamento,
        segmentos: parseSegmentos(conteudo),
      });
      continue;
    }

    blocos.push({
      tipo: 'paragrafo',
      alinhamento,
      segmentos: parseSegmentos(trimmed),
    });
  }

  return blocos;
}

/**
 * Combina múltiplos modelos da biblioteca, mesclando variáveis sem duplicidade e detectando conflitos clínicos.
 */
export function combinarModelosBiblioteca(modelos: ModeloClinicoBiblioteca[]): {
  tituloCombinado: string;
  corpoCombinado: string;
  declaracaoCombinada: string;
  camposVariaveisCombinados: CampoVariavelModelo[];
  conflitosDetectados: Array<{ id: string; descricao: string; modelos: string[] }>;
} {
  if (modelos.length === 0) {
    return {
      tituloCombinado: '',
      corpoCombinado: '',
      declaracaoCombinada: '',
      camposVariaveisCombinados: [],
      conflitosDetectados: [],
    };
  }
  if (modelos.length === 1) {
    const corpoLimpo = removerSugestoesInternasDoTexto(modelos[0].corpoTemplate);
    const norm = normalizarCamposClinicosModelo(modelos[0].camposVariaveis || [], [corpoLimpo]);
    return {
      tituloCombinado: modelos[0].titulo,
      corpoCombinado: corpoLimpo,
      declaracaoCombinada: modelos[0].blocoDeclaracao,
      camposVariaveisCombinados: norm.camposClinicos,
      conflitosDetectados: [],
    };
  }

  const camposMap = new Map<string, CampoVariavelModelo>();
  for (const m of modelos) {
    for (const c of m.camposVariaveis || []) {
      const prev = camposMap.get(c.chave);
      if (!prev) {
        camposMap.set(c.chave, { ...c });
      } else if (c.obrigatorio && !prev.obrigatorio) {
        camposMap.set(c.chave, { ...prev, obrigatorio: true });
      }
    }
  }

  // Remove blocos comuns repetidos ao combinar múltiplos modelos do mesmo grupo
  const secoesCorpo: string[] = [];
  const linhasVistas = new Set<string>();
  for (const m of modelos) {
    const linhasUnicas: string[] = [];
    for (const ln of removerSugestoesInternasDoTexto(m.corpoTemplate).split('\n')) {
      const norm = ln
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
      if (!norm) continue;
      if (linhasVistas.has(norm)) continue;
      linhasVistas.add(norm);
      linhasUnicas.push(ln);
    }
    if (linhasUnicas.length > 0) {
      secoesCorpo.push(`[${m.titulo}]\n${linhasUnicas.join('\n')}`);
    }
  }

  // Detecção de conflitos clínicos entre modelos combinados
  const conflitos: Array<{ id: string; descricao: string; modelos: string[] }> = [];
  const normTexto = (m: ModeloClinicoBiblioteca) =>
    `${m.titulo} ${m.corpoTemplate}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const cirurgicos = modelos.filter((m) =>
    /bochechos vigorosos|nao manipule a ferida|nao manipule a regiao|enxerto osseo|implante/.test(normTexto(m))
  );
  const rotinaEstetica = modelos.filter((m) =>
    /escove e use fio dental|mantenha higiene|alinhadores|clareamento/.test(normTexto(m))
  );
  if (cirurgicos.length > 0 && rotinaEstetica.length > 0) {
    conflitos.push({
      id: 'conflito_cirurgico_estetico',
      descricao:
        'Modelos pós-cirúrgicos (restrição de bochecho/manipulação) foram combinados com protocolos estéticos/rotina de escovação e fio dental. Individualize claramente quais regiões têm restrição cirúrgica.',
      modelos: Array.from(new Set([...cirurgicos.map((m) => m.titulo), ...rotinaEstetica.map((m) => m.titulo)])),
    });
  }

  const temTcle = modelos.some((m) => m.grupo === 'consentimento_previo');
  const temPos = modelos.some((m) => m.grupo === 'orientacao_pos_procedimento');
  if (temTcle && temPos) {
    conflitos.push({
      id: 'conflito_tcle_com_pos',
      descricao:
        'Consentimento prévio (TCLE) e orientações pós-procedimento têm momentos clínicos distintos (antes vs depois do procedimento). Recomenda-se emitir em documentos separados.',
      modelos: modelos.map((m) => m.titulo),
    });
  }

  const declaracoesUnicas = Array.from(new Set(modelos.map((m) => m.blocoDeclaracao.trim()).filter(Boolean)));

  const normComb = normalizarCamposClinicosModelo(
    Array.from(camposMap.values()),
    modelos.map((m) => m.corpoTemplate)
  );

  return {
    tituloCombinado: modelos.map((m) => m.titulo.replace(/^\d+\s*•\s*/, '')).join(' + '),
    corpoCombinado: secoesCorpo.join('\n\n'),
    declaracaoCombinada: declaracoesUnicas.join('\n\n'),
    camposVariaveisCombinados: normComb.camposClinicos,
    conflitosDetectados: conflitos,
  };
}

export function gerarCodigoDocumentoCentral(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
  return `DOC-${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

export function gerarTokenSeguroCentral(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 24; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function construirUrlPublicaDocumentoCentral(codigoDocumento: string, tokenPublico: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.lentesemresinamaceio.com.br';
  return `${origin}/documento-clinico/${encodeURIComponent(codigoDocumento)}?token=${encodeURIComponent(tokenPublico)}`;
}

export function montarMensagemWhatsAppCentral(params: {
  template?: string | null;
  nomePaciente: string;
  tituloDocumento: string;
  linkDocumento: string;
  isOrientacao?: boolean;
}): string {
  // Respeita primeiro personalização explícita da Central Geral de Mensagens WhatsApp (V4.5.0)
  let templateCentral: string | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('clinica_mensagens_whatsapp_v450_ultima');
      if (raw) {
        const parsed = JSON.parse(raw);
        const chave = params.isOrientacao ? 'orientacoes_pos' : 'documento_clinico';
        const val = parsed?.[chave];
        const txtVal = typeof val === 'string' ? val : (val && typeof val === 'object' ? val.conteudo : '');
        if (txtVal && String(txtVal).trim()) {
          templateCentral = String(txtVal).trim();
        }
      }
    } catch {
      // noop
    }
  }
  const padrao = params.isOrientacao
    ? MENSAGEM_WHATSAPP_CENTRAL_PADRAO
    : MENSAGEM_WHATSAPP_DOCUMENTO_CLINICO_PADRAO;
  const base = (params.template || '').trim() || templateCentral || padrao;
  const primeiroNome = String(params.nomePaciente || 'Paciente').trim().split(/\s+/)[0] || 'Paciente';
  return base
    .replace(/\{\{\s*primeiro_nome\s*\}\}/gi, primeiroNome)
    .replace(/\{\{\s*nome_paciente\s*\}\}/gi, primeiroNome)
    .replace(/\{\{\s*titulo_documento\s*\}\}/gi, params.tituloDocumento || 'Documento Clínico')
    .replace(/\{\{\s*titulo\s*\}\}/gi, params.tituloDocumento || 'Documento Clínico')
    .replace(/\{\{\s*profissional\s*\}\}/gi, 'Dra. Rosângela')
    .replace(/\{\{\s*link_orientacoes\s*\}\}/gi, params.linkDocumento)
    .replace(/\{\{\s*link_documento\s*\}\}/gi, params.linkDocumento)
    .replace(/\{\{\s*link\s*\}\}/gi, params.linkDocumento);
}

export async function calcularSha256Hex(payload: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
