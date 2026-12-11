import { hojeIsoMaceio, dataParaIsoMaceio } from '@/utils/dateMaceio';
/**
 * V4.4.0 — MOTOR DO MÓDULO DE ORIENTAÇÕES PÓS-PROCEDIMENTO E PÓS-CIRÚRGICAS
 *
 * Responsabilidades:
 * - Biblioteca inicial das 13 categorias clínicas (explicitamente pendentes de revisão profissional)
 * - Extração estrita de procedimentos EFETIVAMENTE REALIZADOS (jamais orçados/agendados)
 * - Combinação inteligente de múltiplos modelos com deduplicação e detecção de conflitos
 * - Organização local determinística de texto/áudio ditado (ZERO IA externa, ZERO prescrição inventada)
 * - Declaração de ciência juridicamente segura (sem renúncia de direitos ou isenção indevida)
 * - Interpolação do modelo padrão editável de WhatsApp
 */

export type CategoriaOrientacaoClinica =
  | 'extracao_dentaria'
  | 'extracao_siso'
  | 'gengivoplastia'
  | 'cirurgia_periodontal'
  | 'implante_dentario'
  | 'enxerto_osseo'
  | 'lentes_resina'
  | 'lentes_porcelana'
  | 'clareamento_dental'
  | 'tratamento_endodontico'
  | 'restauracoes'
  | 'alinhadores_invisiveis'
  | 'outros_procedimentos';

export type StatusOrientacaoDocumento =
  | 'rascunho'
  | 'aguardando_assinatura_profissional'
  | 'aguardando_assinatura_paciente'
  | 'assinaturas_concluidas'
  | 'cancelado'
  | 'substituido';

export type StatusRevisaoModelo = 'pendente_revisao' | 'aprovado_profissional';

export interface TopicoPersonalizado {
  id: string;
  titulo: string;
  itens: string[];
}

export interface ConteudoOrientacoesEstruturado {
  orientacoesGerais: string[];
  cuidadosAlimentacao: string[];
  cuidadosHigiene: string[];
  restricoesEspecificas: string[];
  sinaisAlerta: string[];
  quandoContatarClinica: string[];
  observacoesProfissional: string;
  topicosPersonalizados: TopicoPersonalizado[];
}

export interface ModeloOrientacaoClinica {
  id: string;
  userId?: string;
  titulo: string;
  categoria: CategoriaOrientacaoClinica;
  palavrasChave: string[];
  conteudoEstruturado: ConteudoOrientacoesEstruturado;
  statusRevisao: StatusRevisaoModelo;
  revisadoPor?: string | null;
  revisadoEm?: string | null;
  isModeloInicial: boolean;
  arquivado: boolean;
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface ProcedimentoRealizadoItem {
  id: string;
  nome: string;
  dataRealizacao: string;
  origem: 'prontuario' | 'tratamento_concluido' | 'consulta_realizada' | 'registro_manual_realizado';
  origemId?: string | null;
}

export interface ConflitoOrientacao {
  id: string;
  secao: string;
  descricao: string;
  modelosEnvolvidos: string[];
  trechos: string[];
}

export interface OrientacaoPosDocumento {
  id: string;
  userId: string;
  pacienteId: string;
  pacienteNome: string;
  codigoDocumento: string;
  versao: number;
  documentoAnteriorId?: string | null;
  status: StatusOrientacaoDocumento;
  dataProcedimento: string;
  dataRetorno?: string | null;
  profissionalNome: string;
  profissionalCro?: string | null;
  procedimentosRealizados: ProcedimentoRealizadoItem[];
  modelosUtilizados: Array<{ id: string; titulo: string; categoria: string }>;
  conteudoEstruturado: ConteudoOrientacoesEstruturado;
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
    telefone?: string;
    dataNascimento?: string;
  };
  revisadoPelaProfissional: boolean;
  revisadoEm?: string | null;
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
  } | null;
  assinadoPacienteEm?: string | null;
  tokenPublico?: string | null;
  tokenExpiraEm?: string | null;
  hashIntegridade?: string | null;
  pdfStoragePath?: string | null;
  documentoClinicoArquivadoId?: string | null;
  compartilhadoWhatsappEm?: string | null;
  visualizadoPacienteEm?: string | null;
  historicoEventos: Array<{
    tipo: string;
    dataHora: string;
    detalhe?: string;
    [key: string]: any;
  }>;
  criadoEm: string;
  atualizadoEm: string;
}

export const LABELS_CATEGORIA_ORIENTACAO: Record<CategoriaOrientacaoClinica, string> = {
  extracao_dentaria: 'Extração dentária',
  extracao_siso: 'Extração de siso',
  gengivoplastia: 'Gengivoplastia',
  cirurgia_periodontal: 'Cirurgia periodontal',
  implante_dentario: 'Implante dentário',
  enxerto_osseo: 'Enxerto ósseo',
  lentes_resina: 'Lentes em resina',
  lentes_porcelana: 'Lentes em porcelana',
  clareamento_dental: 'Clareamento dental',
  tratamento_endodontico: 'Tratamento endodôntico',
  restauracoes: 'Restaurações',
  alinhadores_invisiveis: 'Alinhadores invisíveis',
  outros_procedimentos: 'Outros procedimentos',
};

export const LABELS_STATUS_ORIENTACAO: Record<StatusOrientacaoDocumento, string> = {
  rascunho: 'Rascunho',
  aguardando_assinatura_profissional: 'Aguardando assinatura profissional',
  aguardando_assinatura_paciente: 'Aguardando assinatura do paciente',
  assinaturas_concluidas: 'Assinaturas concluídas',
  cancelado: 'Cancelado',
  substituido: 'Substituído por nova versão',
};

/**
 * Modelo padrão oficial de WhatsApp (Seção 8 — editável nas configurações)
 */
export const MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO = `Olá, {{nome_paciente}}! 🤍

Preparamos orientações especiais para auxiliar na sua recuperação e nos cuidados após o procedimento realizado com a Dra. Rosângela.

É muito importante que você leia todas as recomendações com atenção e siga os cuidados indicados pela doutora.

Acesse suas orientações pelo link abaixo:

{{link_orientacoes}}

Após a leitura, pedimos que confirme o recebimento por meio da assinatura disponível no documento.

Caso tenha alguma dúvida, estamos à disposição para auxiliar você!`;

/**
 * Declaração de ciência juridicamente equilibrada (Seção 5):
 * - Linguagem clara e acessível ao paciente
 * - Sem cláusulas de renúncia de direitos ou isenção indevida de responsabilidade profissional
 * - Deixa explícito que não substitui o termo de consentimento informado prévio ao procedimento
 */
export const DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL =
  'Declaro que recebi e li as orientações pós-procedimento acima descritas, tendo tido a oportunidade de esclarecer minhas dúvidas com a equipe da clínica. Compreendo a importância de seguir os cuidados recomendados para uma boa recuperação e de entrar em contato com a clínica diante de qualquer dúvida ou sinal de alerta. Este documento registra exclusivamente a entrega e ciência das orientações pós-procedimento, complementando o atendimento clínico sem substituir o consentimento informado prévio nem limitar direitos do paciente.';

export function criarConteudoVazio(): ConteudoOrientacoesEstruturado {
  return {
    orientacoesGerais: [],
    cuidadosAlimentacao: [],
    cuidadosHigiene: [],
    restricoesEspecificas: [],
    sinaisAlerta: [],
    quandoContatarClinica: [],
    observacoesProfissional: '',
    topicosPersonalizados: [],
  };
}

/**
 * Biblioteca inicial com as 13 categorias exigidas na Seção 2.
 * TODOS marcados inicialmente como 'pendente_revisao' para revisão obrigatória pela profissional.
 * NENHUM modelo inclui prescrição automática de medicamentos ou doses específicas.
 */
export const MODELOS_INICIAIS_ORIENTACOES: Array<Omit<ModeloOrientacaoClinica, 'id' | 'userId'>> = [
  {
    titulo: 'Orientações Pós-Extração Dentária',
    categoria: 'extracao_dentaria',
    palavrasChave: ['extração', 'exodontia', 'dente', 'cirurgia'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Mantenha a gaze posicionada sob leve compressão pelo tempo orientado no consultório.',
        'Repouse com a cabeça ligeiramente elevada nas primeiras 24 horas.',
        'Aplique compressa fria externa sobre a região operada em intervalos curtos durante as primeiras 24 horas, protegendo a pele.',
        'Siga rigorosamente apenas a receita entregue pela cirurgiã-dentista, sem automedicação.',
      ],
      cuidadosAlimentacao: [
        'Prefira alimentos líquidos ou pastosos, frios ou em temperatura ambiente nas primeiras 48 horas.',
        'Mastigue pelo lado oposto à região operada.',
        'Evite alimentos quentes, duros, crocantes ou com sementes pequenas nos primeiros dias.',
      ],
      cuidadosHigiene: [
        'Não faça bochechos vigorosos nem cuspa com força nas primeiras 24 horas para preservar o coágulo.',
        'Escove normalmente os demais dentes com cuidado, evitando atrito direto sobre a ferida cirúrgica.',
        'Após 24 horas, realize higienização delicada conforme orientação específica da profissional.',
      ],
      restricoesEspecificas: [
        'Evite esforço físico intenso, abaixar a cabeça bruscamente e exposição ao sol ou calor excessivo por 72 horas.',
        'Não utilize canudos e evite bebidas alcoólicas e tabagismo durante o período de cicatrização.',
      ],
      sinaisAlerta: [
        'Sangramento intenso e contínuo que não cede após leve compressão com gaze limpa.',
        'Febre, dor intensa que piora após o 3º dia ou aumento acentuado de inchaço.',
        'Secreção com odor desagradável ou dificuldade progressiva para engolir ou abrir a boca.',
      ],
      quandoContatarClinica: [
        'Entre em contato imediatamente com a clínica diante de qualquer sinal de alerta ou dúvida sobre sua recuperação.',
        'Compareça ao retorno agendado para avaliação da cicatrização e eventual remoção de pontos.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Extração de Siso (Terceiro Molar)',
    categoria: 'extracao_siso',
    palavrasChave: ['siso', 'terceiro molar', 'extração de siso', 'exodontia'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'É esperado leve inchaço (edema) com pico entre 48 e 72 horas e discreta limitação de abertura bucal nos primeiros dias.',
        'Aplique compressa fria externa nas primeiras 24 a 48 horas em ciclos de 15 minutos, com pausas.',
        'Durma com travesseiro mais elevado nas primeiras 2 noites e evite deitar sobre o lado operado.',
        'Utilize exclusivamente as medicações prescritas pela profissional nos horários indicados.',
      ],
      cuidadosAlimentacao: [
        'Mantenha dieta líquida/pastosa e fria nas primeiras 48 horas, progredindo gradualmente para alimentos macios.',
        'Evite alimentos quentes, ácidos, apimentados ou fibrosos que possam irritar a sutura.',
      ],
      cuidadosHigiene: [
        'Não faça bochechos nem sucção nas primeiras 24 horas para não deslocar o coágulo.',
        'Higienize cuidadosamente os demais dentes e a língua, mantendo a boca limpa sem traumatizar os pontos.',
      ],
      restricoesEspecificas: [
        'Evite atividades físicas intensas, exposição solar, álcool e cigarro por pelo menos 7 dias.',
        'Não mexa nos pontos com a língua, dedos ou objetos.',
      ],
      sinaisAlerta: [
        'Sangramento persistente, febre ou dor intensa não controlada com a orientação recebida.',
        'Inchaço que continua aumentando após o 4º dia ou secreção purulenta.',
      ],
      quandoContatarClinica: [
        'Avise a clínica imediatamente caso observe qualquer sinal de alerta ou soltura precoce dos pontos.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Gengivoplastia',
    categoria: 'gengivoplastia',
    palavrasChave: ['gengivoplastia', 'gengivectomia', 'contorno gengival', 'estética gengival'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'A gengiva passará por um período natural de remodelação e cicatrização nas próximas semanas.',
        'Pequena sensibilidade ou leve sangramento discreto ao tocar a região pode ocorrer nos primeiros dias.',
      ],
      cuidadosAlimentacao: [
        'Prefira alimentos macios, frios ou mornos durante os primeiros 3 a 5 dias.',
        'Evite alimentos ácidos (frutas cítricas, vinagre), muito quentes, apimentados ou crocantes.',
      ],
      cuidadosHigiene: [
        'Utilize escova ultramacia com movimentos muito delicados na região tratada.',
        'Evite fio dental agressivo diretamente sobre a margem gengival recém-operada até liberação da profissional.',
      ],
      restricoesEspecificas: [
        'Evite cigarro, álcool e esforço físico intenso nas primeiras 72 horas.',
        'Não puxe o lábio repetidamente para olhar a gengiva, pois isso tensiona o tecido em cicatrização.',
      ],
      sinaisAlerta: [
        'Sangramento persistente, dor aguda crescente ou sinais de infecção local.',
      ],
      quandoContatarClinica: [
        'Entre em contato com a clínica para tirar dúvidas e compareça à revisão pós-operatória agendada.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Cirurgia Periodontal',
    categoria: 'cirurgia_periodontal',
    palavrasChave: ['cirurgia periodontal', 'periodontia', 'enxerto gengival', 'aumento de coroa'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Respeite o repouso relativo nas primeiras 48 horas e mantenha a cabeça elevada ao deitar.',
        'Caso tenha sido colocado cimento cirúrgico, não tente removê-lo por conta própria.',
      ],
      cuidadosAlimentacao: [
        'Dieta pastosa e fria/morna nos primeiros dias, mastigando longe da área operada.',
        'Evite alimentos secos, crocantes, quentes ou condimentados.',
      ],
      cuidadosHigiene: [
        'Não escove diretamente sobre a área com sutura até liberação clínica; mantenha os demais dentes bem higienizados.',
        'Siga exatamente o protocolo de higiene complementar indicado pela dentista.',
      ],
      restricoesEspecificas: [
        'Não fumar e não consumir bebidas alcoólicas durante o período de cicatrização.',
        'Evitar exercícios físicos intensos por 5 a 7 dias.',
      ],
      sinaisAlerta: [
        'Deslocamento do enxerto/sutura, sangramento contínuo, febre ou dor intensa persistente.',
      ],
      quandoContatarClinica: [
        'Comunique a clínica imediatamente caso o curativo cirúrgico se solte precocemente ou surja algum sinal de alerta.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Implante Dentário',
    categoria: 'implante_dentario',
    palavrasChave: ['implante', 'implante dentário', 'implantodontia'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Mantenha repouso relativo nas primeiras 48 horas e utilize compressa fria externa nas primeiras 24 horas.',
        'Evite falar excessivamente ou manipular a região operada para favorecer a osseointegração inicial.',
      ],
      cuidadosAlimentacao: [
        'Alimentação líquida ou pastosa, fria ou morna, nos primeiros 3 dias.',
        'Não mastigue sobre o implante recém-instalado ou sobre provisórios sem liberação expressa.',
      ],
      cuidadosHigiene: [
        'Não faça bochechos vigorosos nas primeiras 24 horas.',
        'Mantenha higiene cuidadosa dos demais dentes com escova macia, preservando os pontos.',
      ],
      restricoesEspecificas: [
        'Suspenda atividades físicas intensas por 5 a 7 dias e evite exposição ao calor/sol nas primeiras 72 horas.',
        'Evite completamente o tabagismo, pois prejudica diretamente a cicatrização do implante.',
      ],
      sinaisAlerta: [
        'Mobilidade perceptível de cicatrizador/provisório, sangramento intenso, febre ou dor crescente após o 3º dia.',
      ],
      quandoContatarClinica: [
        'Entre em contato com a clínica ao notar qualquer sinal de alerta e compareça às revisões programadas.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Enxerto Ósseo',
    categoria: 'enxerto_osseo',
    palavrasChave: ['enxerto', 'enxerto ósseo', 'levantamento de seio', 'regeneração óssea'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Repouso absoluto nas primeiras 24 horas e relativo nos dias seguintes, mantendo a cabeça elevada.',
        'Compressa fria externa nas primeiras 24 a 48 horas auxilia no controle do inchaço.',
      ],
      cuidadosAlimentacao: [
        'Dieta pastosa e fria nas primeiras 72 horas; mastigue sempre longe da área enxertada.',
        'Evite qualquer pressão mecânica direta sobre a região operada.',
      ],
      cuidadosHigiene: [
        'Não faça bochechos fortes nem use irrigadores orais sobre a área enxertada.',
        'Escove delicadamente apenas as áreas não operadas conforme orientação profissional.',
      ],
      restricoesEspecificas: [
        'Evite assoar o nariz com força, espirrar de boca fechada, usar canudos ou praticar atividades de impacto (especialmente em enxertos de seio maxilar).',
        'Não fume durante todo o período de cicatrização.',
      ],
      sinaisAlerta: [
        'Saída persistente de grânulos acompanhada de abertura da sutura, sangramento contínuo, febre ou dor intensa.',
      ],
      quandoContatarClinica: [
        'Informe a clínica imediatamente se notar abertura dos pontos ou qualquer sinal de alerta.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Lentes em Resina Composta',
    categoria: 'lentes_resina',
    palavrasChave: ['lentes em resina', 'faceta em resina', 'resina composta', 'lentes'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'As lentes em resina composta requerem cuidados simples diários para preservar brilho, cor e longevidade.',
        'Pequena adaptação à fala ou ao toque lingual nos primeiros dias é esperada e tende a normalizar rapidamente.',
        'Realize manutenções e polimentos periódicos no consultório (em média a cada 6 meses).',
      ],
      cuidadosAlimentacao: [
        'Nas primeiras 48 horas, reduza o consumo de alimentos e bebidas muito pigmentados (café, vinho tinto, açaí, shoyu, beterraba).',
        'Evite morder alimentos muito duros diretamente com os dentes anteriores (ex.: torresmo, castanhas duras, gelo, caroços).',
      ],
      cuidadosHigiene: [
        'Escove os dentes com escova de cerdas ultramacias e creme dental pouco abrasivo (evite pastas clareadoras com carvão ativado ou abrasivos fortes).',
        'Use fio dental diariamente de forma suave, deslizando-o sem forçar contra a borda da resina.',
      ],
      restricoesEspecificas: [
        'Não utilize os dentes para abrir embalagens, roer unhas ou morder canetas/objetos.',
        'Se possuir bruxismo ou apertamento dentário, utilize placa protetora conforme indicação da dentista.',
      ],
      sinaisAlerta: [
        'Lascamento, soltura, alteração de mordida ("dente alto") ou sensibilidade persistente.',
      ],
      quandoContatarClinica: [
        'Agende revisão caso perceba qualquer aspereza, incômodo na mordida ou necessidade de ajuste/polimento.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Lentes em Porcelana / Facetas Cerâmicas',
    categoria: 'lentes_porcelana',
    palavrasChave: ['lentes em porcelana', 'porcelana', 'cerâmica', 'faceta cerâmica'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Após a cimentação, evite sobrecargas mecânicas imediatas e respeite o período de adaptação oclusal.',
        'Acompanhamentos semestrais garantem saúde gengival e integridade da cimentação.',
      ],
      cuidadosAlimentacao: [
        'Evite morder alimentos extremamente duros diretamente com a borda dos dentes anteriores.',
        'Corte frutas fibrosas ou alimentos firmes em pedaços menores antes de mastigar.',
      ],
      cuidadosHigiene: [
        'Escovação com cerdas macias/ultramacias e uso diário de fio dental com movimentos delicados junto à gengiva.',
      ],
      restricoesEspecificas: [
        'Não roer unhas, morder gelo ou abrir objetos com os dentes.',
        'Uso rigoroso de placa miorrelaxante noturna quando indicada pela profissional.',
      ],
      sinaisAlerta: [
        'Sensação de contato alto ao fechar a boca, descolamento, trinca ou sangramento gengival persistente.',
      ],
      quandoContatarClinica: [
        'Entre em contato com a clínica para ajuste imediato caso sinta desconforto na mordida ou qualquer alteração.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Clareamento Dental',
    categoria: 'clareamento_dental',
    palavrasChave: ['clareamento', 'clareamento dental', 'laser', 'clareamento caseiro'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Sensibilidade transitória ao frio ou ao ar pode ocorrer nas primeiras 24 a 48 horas e tende a regredir espontaneamente.',
        'Evite contrastes térmicos bruscos (alimentos muito gelados seguidos de muito quentes).',
      ],
      cuidadosAlimentacao: [
        'Nas primeiras 48 horas, prefira dieta com menor pigmentação e modere bebidas ácidas (refrigerantes, frutas cítricas, vinho, café, chá escuro).',
        'Enxágue a boca com água após consumir alimentos corantes.',
      ],
      cuidadosHigiene: [
        'Escove suavemente com escova macia e creme dental indicado para dentes sensíveis (sem abrasivos agressivos).',
      ],
      restricoesEspecificas: [
        'Evite fumar durante o tratamento clareador para não comprometer o resultado estético.',
        'Não utilize produtos clareadores caseiros sem prescrição profissional.',
      ],
      sinaisAlerta: [
        'Sensibilidade intensa persistente por mais de 48 horas ou irritação/esbranquiçamento prolongado na gengiva.',
      ],
      quandoContatarClinica: [
        'Avise a clínica se a sensibilidade estiver intensa para avaliação de protocolo dessensibilizante.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Tratamento Endodôntico (Canal)',
    categoria: 'tratamento_endodontico',
    palavrasChave: ['canal', 'endodontia', 'tratamento endodôntico', 'tratamento de canal'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Leve sensibilidade ao toque ou à mastigação no dente tratado pode ocorrer nos primeiros 2 a 5 dias.',
        'Caso o dente esteja com curativo provisório, é fundamental retornar para a restauração definitiva no prazo combinado.',
      ],
      cuidadosAlimentacao: [
        'Evite mastigar alimentos duros ou pegajosos diretamente sobre o dente tratado até a restauração definitiva.',
      ],
      cuidadosHigiene: [
        'Mantenha escovação e fio dental normalmente ao redor do dente, com cuidado caso haja curativo provisório.',
      ],
      restricoesEspecificas: [
        'Não atrasar a conclusão restauradora definitiva, pois curativos provisórios não substituem a vedação final.',
      ],
      sinaisAlerta: [
        'Dor intensa crescente, inchaço na gengiva ou face, febre ou queda completa do curativo provisório.',
      ],
      quandoContatarClinica: [
        'Entre em contato com a clínica se o curativo soltar ou houver dor/inchaço persistente.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Restaurações Dentárias',
    categoria: 'restauracoes',
    palavrasChave: ['restauração', 'restaurações', 'obturação', 'resina'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Se foi aplicada anestesia local, aguarde o retorno completo da sensibilidade antes de mastigar para evitar morder lábios, bochecha ou língua.',
        'Pequena sensibilidade térmica leve pode ocorrer nos primeiros dias após restaurações profundas.',
      ],
      cuidadosAlimentacao: [
        'Evite alimentos muito duros ou pegajosos nas primeiras horas.',
      ],
      cuidadosHigiene: [
        'Escove normalmente e passe o fio dental verificando se desliza sem desfiar.',
      ],
      restricoesEspecificas: [
        'Evite testar a restauração mordendo objetos rígidos.',
      ],
      sinaisAlerta: [
        'Sensação de mordida alta ao fechar os dentes, dor aguda ao mastigar ou fio dental desfiando na borda.',
      ],
      quandoContatarClinica: [
        'Retorne à clínica para um ajuste rápido e indolor caso sinta a restauração alta ou desconfortável.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações de Uso — Alinhadores Invisíveis',
    categoria: 'alinhadores_invisiveis',
    palavrasChave: ['alinhador', 'alinhadores', 'invisalign', 'ortodontia invisível'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Utilize os alinhadores pelo tempo diário recomendado pela profissional (em geral 20 a 22 horas por dia), retirando apenas para alimentação e higiene.',
        'Leve pressão nos dentes nos primeiros 2 dias após a troca de cada placa é esperada.',
        'Guarde os alinhadores sempre no estojo próprio quando estiverem fora da boca.',
      ],
      cuidadosAlimentacao: [
        'Remova os alinhadores para comer e ingerir bebidas quentes, açucaradas ou com corantes (com o alinhador na boca, beba apenas água fria/ambiente).',
      ],
      cuidadosHigiene: [
        'Escove os dentes e use fio dental antes de recolocar os alinhadores.',
        'Higienize as placas diariamente com escova macia e água fria/sabão neutro (nunca água quente, pois deforma o alinhador).',
      ],
      restricoesEspecificas: [
        'Não envolva os alinhadores em guardanapos para evitar descarte acidental.',
        'Não antecipe a troca das placas sem orientação da dentista.',
      ],
      sinaisAlerta: [
        'Quebra ou perda do alinhador, descolamento de attachments ou feridas persistentes na mucosa.',
      ],
      quandoContatarClinica: [
        'Avise a clínica em caso de perda, quebra ou desadaptação da placa para receber orientação imediata.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
  {
    titulo: 'Orientações Pós-Procedimento Odontológico (Geral)',
    categoria: 'outros_procedimentos',
    palavrasChave: ['geral', 'profilaxia', 'limpeza', 'procedimento', 'outros'],
    statusRevisao: 'pendente_revisao',
    isModeloInicial: true,
    arquivado: false,
    conteudoEstruturado: {
      orientacoesGerais: [
        'Siga todas as recomendações específicas passadas pela profissional durante o atendimento.',
        'Caso tenha recebido anestesia, evite mastigar até o retorno completo da sensibilidade.',
      ],
      cuidadosAlimentacao: [
        'Mantenha alimentação equilibrada e evite extremos de temperatura caso haja sensibilidade temporária.',
      ],
      cuidadosHigiene: [
        'Mantenha escovação cuidadosa com escova macia e uso diário de fio dental.',
      ],
      restricoesEspecificas: [
        'Evite automedicação; utilize apenas o que foi orientado pela cirurgiã-dentista.',
      ],
      sinaisAlerta: [
        'Dor intensa persistente, inchaço incomum, sangramento contínuo ou febre.',
      ],
      quandoContatarClinica: [
        'Entre em contato com a clínica sempre que tiver dúvidas sobre sua evolução ou cuidados diários.',
      ],
      observacoesProfissional: '',
      topicosPersonalizados: [],
    },
  },
];

function normalizarLinhaComparacao(texto: string): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extrairTokensSignificativos(norm: string): Set<string> {
  const stop = new Set(['para', 'com', 'sem', 'nos', 'nas', 'dos', 'das', 'que', 'por', 'uma', 'uns', 'umas', 'pelo', 'pela', 'mais', 'como', 'sobre', 'entre', 'apos', 'ate', 'nao']);
  return new Set(
    norm
      .split(' ')
      .filter((w) => w.length >= 4 && !stop.has(w))
  );
}

function similaridadeJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function extrairChaveConceitoClinico(norm: string): string | null {
  if (norm.includes('nao faca bochechos') && norm.includes('24 horas')) return 'conceito_sem_bochecho_24h';
  if (norm.includes('compressa fria externa')) return 'conceito_compressa_fria_externa';
  if ((norm.includes('tabagismo') || norm.includes('nao fume') || norm.includes('cigarro')) && norm.includes('alcool')) {
    return 'conceito_sem_cigarro_alcool';
  }
  if (norm.includes('alimentos liquidos ou pastosos') || norm.includes('dieta liquida pastosa')) {
    return 'conceito_dieta_liquida_pastosa_48h';
  }
  return null;
}

function deduplicarLinhas(linhas: string[]): string[] {
  const vistas = new Set<string>();
  const conceitosVistos = new Set<string>();
  const tokensVistos: Set<string>[] = [];
  const out: string[] = [];
  for (const raw of linhas) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const norm = normalizarLinhaComparacao(clean);
    if (!norm || vistas.has(norm)) continue;
    const conceito = extrairChaveConceitoClinico(norm);
    if (conceito && conceitosVistos.has(conceito)) continue;
    const toks = extrairTokensSignificativos(norm);
    const duplicataSemantica =
      toks.size >= 4 && tokensVistos.some((prev) => similaridadeJaccard(toks, prev) >= 0.55);
    if (duplicataSemantica) continue;
    vistas.add(norm);
    if (conceito) conceitosVistos.add(conceito);
    tokensVistos.push(toks);
    out.push(clean);
  }
  return out;
}

/**
 * Combina múltiplos modelos de orientações removendo duplicidades e destacando
 * conflitos clínicos para revisão obrigatória pela profissional (Seção 3).
 */
export function combinarModelosOrientacoes(modelos: ModeloOrientacaoClinica[]): {
  conteudoCombinado: ConteudoOrientacoesEstruturado;
  conflitosDetectados: ConflitoOrientacao[];
  duplicidadesRemovidas: number;
} {
  const bruto = criarConteudoVazio();
  let totalItensBrutos = 0;

  for (const m of modelos) {
    const c = m.conteudoEstruturado || criarConteudoVazio();
    bruto.orientacoesGerais.push(...(c.orientacoesGerais || []));
    bruto.cuidadosAlimentacao.push(...(c.cuidadosAlimentacao || []));
    bruto.cuidadosHigiene.push(...(c.cuidadosHigiene || []));
    bruto.restricoesEspecificas.push(...(c.restricoesEspecificas || []));
    bruto.sinaisAlerta.push(...(c.sinaisAlerta || []));
    bruto.quandoContatarClinica.push(...(c.quandoContatarClinica || []));
    if (c.observacoesProfissional?.trim()) {
      bruto.observacoesProfissional = [bruto.observacoesProfissional, c.observacoesProfissional.trim()]
        .filter(Boolean)
        .join('\n');
    }
    if (Array.isArray(c.topicosPersonalizados)) {
      for (const tp of c.topicosPersonalizados) {
        if (tp?.titulo?.trim() && Array.isArray(tp.itens) && tp.itens.length > 0) {
          bruto.topicosPersonalizados.push(tp);
        }
      }
    }
  }

  totalItensBrutos =
    bruto.orientacoesGerais.length +
    bruto.cuidadosAlimentacao.length +
    bruto.cuidadosHigiene.length +
    bruto.restricoesEspecificas.length +
    bruto.sinaisAlerta.length +
    bruto.quandoContatarClinica.length;

  const combinado: ConteudoOrientacoesEstruturado = {
    orientacoesGerais: deduplicarLinhas(bruto.orientacoesGerais),
    cuidadosAlimentacao: deduplicarLinhas(bruto.cuidadosAlimentacao),
    cuidadosHigiene: deduplicarLinhas(bruto.cuidadosHigiene),
    restricoesEspecificas: deduplicarLinhas(bruto.restricoesEspecificas),
    sinaisAlerta: deduplicarLinhas(bruto.sinaisAlerta),
    quandoContatarClinica: deduplicarLinhas(bruto.quandoContatarClinica),
    observacoesProfissional: bruto.observacoesProfissional,
    topicosPersonalizados: bruto.topicosPersonalizados,
  };

  const totalFinal =
    combinado.orientacoesGerais.length +
    combinado.cuidadosAlimentacao.length +
    combinado.cuidadosHigiene.length +
    combinado.restricoesEspecificas.length +
    combinado.sinaisAlerta.length +
    combinado.quandoContatarClinica.length;

  // Detecção de conflitos clínicos entre modelos combinados (ex.: cirurgia + estético/higiene)
  const conflitos: ConflitoOrientacao[] = [];
  if (modelos.length >= 2) {
    const temProibicaoBochecho = modelos.filter((m) =>
      normalizarLinhaComparacao(JSON.stringify(m.conteudoEstruturado)).includes('nao faca bochechos')
    );
    const temEnxagueAgua = modelos.filter((m) =>
      normalizarLinhaComparacao(JSON.stringify(m.conteudoEstruturado)).includes('enxague a boca')
    );
    if (temProibicaoBochecho.length > 0 && temEnxagueAgua.length > 0) {
      conflitos.push({
        id: 'conflito_bochecho_enxague',
        secao: 'Higiene / Alimentação',
        descricao:
          'Um modelo contraindica bochechos nas primeiras 24h (pós-cirúrgico) enquanto outro orienta enxaguar a boca após alimentos. Revise e harmonize a orientação.',
        modelosEnvolvidos: [
          ...temProibicaoBochecho.map((m) => m.titulo),
          ...temEnxagueAgua.map((m) => m.titulo),
        ],
        trechos: ['Não faça bochechos nas primeiras 24 horas', 'Enxágue a boca com água após alimentos'],
      });
    }

    const temNaoEscovarArea = modelos.filter((m) => {
      const n = normalizarLinhaComparacao(JSON.stringify(m.conteudoEstruturado));
      return (
        n.includes('nao escove diretamente') ||
        n.includes('evite fio dental agressivo') ||
        n.includes('evitando atrito direto') ||
        n.includes('sem traumatizar os pontos') ||
        n.includes('nao faca bochechos')
      );
    });
    const temEscovacaoNormal = modelos.filter((m) => {
      const n = normalizarLinhaComparacao(JSON.stringify(m.conteudoEstruturado));
      return (
        n.includes('escove normalmente') ||
        n.includes('mantenha escovacao e fio dental normalmente') ||
        n.includes('use fio dental diariamente') ||
        n.includes('escove os dentes com escova de cerdas ultramacias')
      );
    });
    if (temNaoEscovarArea.length > 0 && temEscovacaoNormal.length > 0) {
      conflitos.push({
        id: 'conflito_higiene_local',
        secao: 'Cuidados com Higiene',
        descricao:
          'Há orientação de restrição pós-cirúrgica (evitar trauma/bochecho/fio dental na área operada) em um modelo e rotina habitual de escovação/fio dental em outro. Especifique claramente quais regiões têm restrição.',
        modelosEnvolvidos: Array.from(
          new Set([
            ...temNaoEscovarArea.map((m) => m.titulo),
            ...temEscovacaoNormal.map((m) => m.titulo),
          ])
        ),
        trechos: ['Restrição de escovação/bochecho na região operada', 'Rotina diária de escovação e fio dental'],
      });
    }

    const temFriaPastosa = modelos.filter((m) => {
      const n = normalizarLinhaComparacao(JSON.stringify(m.conteudoEstruturado));
      return n.includes('alimentos liquidos ou pastosos') || n.includes('dieta liquida pastosa') || n.includes('dieta pastosa');
    });
    const temDietaNormal = modelos.filter((m) => {
      const n = normalizarLinhaComparacao(JSON.stringify(m.conteudoEstruturado));
      return n.includes('alimentacao equilibrada') || n.includes('alimentos e bebidas muito pigmentados');
    });
    if (temFriaPastosa.length > 0 && temDietaNormal.length > 0) {
      conflitos.push({
        id: 'conflito_dieta',
        secao: 'Alimentação',
        descricao:
          'Um modelo exige dieta líquida/pastosa e fria pós-cirúrgica enquanto outro traz orientações alimentares de rotina/estética. Priorize a restrição pós-cirúrgica nos primeiros dias.',
        modelosEnvolvidos: Array.from(
          new Set([...temFriaPastosa.map((m) => m.titulo), ...temDietaNormal.map((m) => m.titulo)])
        ),
        trechos: ['Dieta líquida/pastosa e fria pós-cirúrgica', 'Orientações alimentares gerais/estéticas'],
      });
    }
  }

  return {
    conteudoCombinado: combinado,
    conflitosDetectados: conflitos,
    duplicidadesRemovidas: Math.max(0, totalItensBrutos - totalFinal),
  };
}

/**
 * Organiza texto digitado ou ditado localmente (100% determinístico no navegador,
 * ZERO envio de dados clínicos a APIs externas de IA, ZERO invenção de recomendações).
 */
export function organizarTextoDitadoEmTopicos(textoBruto: string): {
  conteudoOrganizado: ConteudoOrientacoesEstruturado;
  alertasMedicacaoDetectada: string[];
  totalFrasesProcessadas: number;
} {
  const resultado = criarConteudoVazio();
  const alertasMedicacao: string[] = [];

  const fragmentos = String(textoBruto || '')
    .split(/[\n;•]+|\.(?=\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]|\s*$)/)
    .map((f) => f.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((f) => f.length >= 3);

  const rxMedicacao = /\b(\d+\s*(?:mg|ml|gotas?|comprimidos?|cápsulas?)|tomar\s+de\s+\d+\s+em\s+\d+|amoxicilina|ibuprofeno|dipirona|nimesulida|paracetamol|clorexidina|antibiótico|anti-?inflamatório)\b/i;

  for (const frase of fragmentos) {
    const fraseFormatada = frase.endsWith('.') || frase.endsWith('!') || frase.endsWith('?') ? frase : `${frase}.`;
    const norm = normalizarLinhaComparacao(fraseFormatada);

    if (rxMedicacao.test(fraseFormatada)) {
      alertasMedicacao.push(fraseFormatada);
    }

    if (/\b(febre|sangramento|pus|inchaco intenso|dor intensa|alerta|emergencia|urgencia|dormencia prolongada)/.test(norm)) {
      resultado.sinaisAlerta.push(fraseFormatada);
    } else if (/\b(contato|whatsapp|ligar|avisar a clinica|retornar imediatamente|procurar a clinica)/.test(norm)) {
      resultado.quandoContatarClinica.push(fraseFormatada);
    } else if (/\b(comer|aliment|dieta|gelad|frio|fria|quente|pastos|liquid|cafe|vinho|acai|mastig|bebid|citric|acid)/.test(norm)) {
      resultado.cuidadosAlimentacao.push(fraseFormatada);
    } else if (/\b(escov|fio dental|bochech|enxagu|higien|limp|creme dental|pasta|placa|alinhador)/.test(norm)) {
      resultado.cuidadosHigiene.push(fraseFormatada);
    } else if (/\b(nao |evit|proib|fumar|cigarro|alcool|sol|calor|exercic|esforc|canud|roer|abrir)/.test(norm)) {
      resultado.restricoesEspecificas.push(fraseFormatada);
    } else {
      resultado.orientacoesGerais.push(fraseFormatada);
    }
  }

  return {
    conteudoOrganizado: resultado,
    alertasMedicacaoDetectada: alertasMedicacao,
    totalFrasesProcessadas: fragmentos.length,
  };
}

/**
 * Extrai EXCLUSIVAMENTE procedimentos efetivamente realizados (Seção 1):
 * - Prontuários (`procedimentosRealizados`)
 * - Etapas de tratamento concluídas (`status === 'concluido' || 'realizado'`)
 * - Consultas efetivamente realizadas (`status === 'realizado'`)
 * NUNCA inclui orçamentos (rascunho/enviado/aprovado) nem consultas apenas agendadas/confirmadas!
 */
export function extrairProcedimentosEfetivamenteRealizados(params: {
  prontuarios?: any[];
  tratamentos?: any[];
  consultas?: any[];
  pacienteId: string;
}): ProcedimentoRealizadoItem[] {
  const { prontuarios = [], tratamentos = [], consultas = [], pacienteId } = params;
  const lista: ProcedimentoRealizadoItem[] = [];
  const chavesVistas = new Set<string>();

  const toDateStr = (d: any): string => {
    if (!d) return hojeIsoMaceio();
    try {
      return dataParaIsoMaceio(d);
    } catch {
      return String(d).slice(0, 10);
    }
  };

  for (const p of prontuarios) {
    if (String(p.pacienteId || p.paciente_id || '') !== String(pacienteId)) continue;
    const dataStr = toDateStr(p.data || p.criadoEm);
    const procs = Array.isArray(p.procedimentosRealizados) ? p.procedimentosRealizados : [];
    procs.forEach((nomeRaw: any, idx: number) => {
      const nome = String(typeof nomeRaw === 'string' ? nomeRaw : nomeRaw?.nome || '').trim();
      if (!nome) return;
      const key = `${normalizarLinhaComparacao(nome)}|${dataStr}`;
      if (chavesVistas.has(key)) return;
      chavesVistas.add(key);
      lista.push({
        id: `pront_${p.id}_${idx}`,
        nome,
        dataRealizacao: dataStr,
        origem: 'prontuario',
        origemId: p.id,
      });
    });
  }

  for (const t of tratamentos) {
    if (String(t.paciente_id || t.pacienteId || '') !== String(pacienteId)) continue;
    const st = String(t.status || '').toLowerCase();
    if (st !== 'concluido' && st !== 'realizado' && st !== 'finalizado') continue;
    const nome = String(t.nome || t.procedimento || '').trim();
    if (!nome) continue;
    const dataStr = toDateStr(t.data_conclusao || t.atualizado_em || t.criado_em);
    const key = `${normalizarLinhaComparacao(nome)}|${dataStr}`;
    if (chavesVistas.has(key)) return;
    chavesVistas.add(key);
    lista.push({
      id: `trat_${t.id}`,
      nome,
      dataRealizacao: dataStr,
      origem: 'tratamento_concluido',
      origemId: t.id,
    });
  }

  for (const c of consultas) {
    if (String(c.pacienteId || c.paciente_id || '') !== String(pacienteId)) continue;
    if (String(c.status || '').toLowerCase() !== 'realizado') continue;
    const nome = String(c.procedimento || '').trim();
    if (!nome) continue;
    const dataStr = toDateStr(c.data);
    const key = `${normalizarLinhaComparacao(nome)}|${dataStr}`;
    if (chavesVistas.has(key)) return;
    chavesVistas.add(key);
    lista.push({
      id: `cons_${c.id}`,
      nome,
      dataRealizacao: dataStr,
      origem: 'consulta_realizada',
      origemId: c.id,
    });
  }

  return lista.sort((a, b) => b.dataRealizacao.localeCompare(a.dataRealizacao));
}

export function sugerirModelosParaProcedimentos(
  procedimentosNomes: string[],
  modelosDisponiveis: ModeloOrientacaoClinica[]
): ModeloOrientacaoClinica[] {
  const ativos = modelosDisponiveis.filter((m) => !m.arquivado);
  const selecionados: ModeloOrientacaoClinica[] = [];
  const ids = new Set<string>();

  for (const proc of procedimentosNomes) {
    const normProc = normalizarLinhaComparacao(proc);
    if (!normProc) continue;
    let melhor: ModeloOrientacaoClinica | null = null;
    let melhorScore = 0;

    for (const m of ativos) {
      let score = 0;
      const normTit = normalizarLinhaComparacao(m.titulo);
      const normCat = normalizarLinhaComparacao(LABELS_CATEGORIA_ORIENTACAO[m.categoria] || '');
      if (normProc.includes(normCat) || normCat.includes(normProc)) score += 5;
      if (normProc.includes(normTit)) score += 4;
      for (const kw of m.palavrasChave || []) {
        const nkw = normalizarLinhaComparacao(kw);
        if (nkw && normProc.includes(nkw)) score += 3;
      }
      if (score > melhorScore) {
        melhorScore = score;
        melhor = m;
      }
    }

    if (melhor && melhorScore >= 3 && !ids.has(melhor.id)) {
      ids.add(melhor.id);
      selecionados.push(melhor);
    }
  }

  return selecionados;
}

export function gerarCodigoOrientacao(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `ORI-${hex}`;
}

export function gerarTokenPublicoSeguro(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 24; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function construirUrlPublicaOrientacoes(codigoDocumento: string, tokenPublico: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.lentesemresinamaceio.com.br';
  return `${origin}/orientacoes/${encodeURIComponent(codigoDocumento)}?token=${encodeURIComponent(tokenPublico)}`;
}

export function montarMensagemWhatsAppOrientacoes(params: {
  template?: string | null;
  nomePaciente: string;
  linkOrientacoes: string;
}): string {
  const base = (params.template || '').trim() || MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO;
  const primeiroNome = String(params.nomePaciente || 'Paciente').trim().split(/\s+/)[0] || 'Paciente';
  return base
    .replace(/\{\{\s*nome_paciente\s*\}\}/gi, primeiroNome)
    .replace(/\{\{\s*link_orientacoes\s*\}\}/gi, params.linkOrientacoes);
}

export async function calcularHashIntegridadeOrientacao(payload: unknown): Promise<string> {
  const str = JSON.stringify(payload);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback determinístico leve apenas em ambientes sem WebCrypto
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
