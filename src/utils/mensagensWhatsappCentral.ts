/**
 * Central Geral de Mensagens Padrão do WhatsApp — V4.5.0 / V4.8.0 (28 Modelos em 5 Categorias)
 *
 * Categorias oficiais:
 * - AGENDA (7 modelos)
 * - COMERCIAL (7 modelos + compatibilidade orcamento_nova_versao)
 * - CLÍNICO (7 modelos + compatibilidade documento_clinico)
 * - FINANCEIRO (4 modelos + compatibilidade extrato_financeiro)
 * - RELACIONAMENTO (3 modelos)
 *
 * Regras de governança:
 * - Modelos novos sem aprovação prévia são identificados como "Rascunho pendente de aprovação".
 * - Nenhuma mensagem é disparada automaticamente; toda mensagem é preparada para revisão manual.
 * - Persistência aditiva em `configuracoes.mensagens_whatsapp_padrao` (zero egress extra),
 *   totalmente retrocompatível com registros string simples da V4.5.0.
 */

export type CategoriaMensagemWhatsapp =
  | 'agenda'
  | 'comercial'
  | 'clinico'
  | 'financeiro'
  | 'relacionamento';

export type ChaveMensagemWhatsapp =
  // AGENDA (7)
  | 'consulta_confirmacao'
  | 'agenda_lembrete_1d'
  | 'agenda_lembrete_1h'
  | 'agenda_remarcacao'
  | 'agenda_cancelamento'
  | 'agenda_ausencia'
  | 'agenda_solicitacao_confirmacao'
  // COMERCIAL (7 + 1 compatibilidade)
  | 'comercial_primeiro_contato'
  | 'orcamento_envio'
  | 'comercial_acompanhamento_orcamento'
  | 'comercial_orcamento_aprovado'
  | 'contrato_assinatura'
  | 'comercial_lembrete_assinatura'
  | 'comercial_contrato_assinado'
  | 'orcamento_nova_versao'
  // CLÍNICO (7 + 1 compatibilidade)
  | 'anamnese_envio'
  | 'clinico_envio_tcle'
  | 'orientacoes_pos'
  | 'clinico_solicitacao_assinatura'
  | 'clinico_conclusao_tratamento'
  | 'retorno_clinico'
  | 'clinico_manutencao'
  | 'documento_clinico'
  // FINANCEIRO (4 + 1 compatibilidade)
  | 'financeiro_cobranca'
  | 'financeiro_confirmacao_pagamento'
  | 'financeiro_pagamento_pendente'
  | 'financeiro_envio_recibo'
  | 'extrato_financeiro'
  // RELACIONAMENTO (3)
  | 'relacionamento_pos_atendimento'
  | 'relacionamento_avaliacao_google'
  | 'relacionamento_reativacao';

export interface HistoricoEdicaoModeloWhatsapp {
  dataHora: string;
  autor: string;
  resumo: string;
}

export interface ConfigModeloWhatsappEditado {
  nome?: string;
  categoria?: CategoriaMensagemWhatsapp;
  conteudo: string;
  ativo?: boolean;
  aprovadoPelaProfissional?: boolean;
  historico?: HistoricoEdicaoModeloWhatsapp[];
}

export type ValorMapaMensagemWhatsapp = string | ConfigModeloWhatsappEditado;
export type MapaMensagensWhatsapp = Partial<Record<ChaveMensagemWhatsapp, ValorMapaMensagemWhatsapp>>;

export interface DefinicaoMensagemWhatsapp {
  chave: ChaveMensagemWhatsapp;
  titulo: string;
  categoria: CategoriaMensagemWhatsapp;
  descricao: string;
  variaveis: string[];
  padrao: string;
  aprovadoOriginalmente?: boolean;
}

export const CATEGORIAS_MENSAGEM_WHATSAPP: Record<CategoriaMensagemWhatsapp, string> = {
  agenda: 'Agenda',
  comercial: 'Comercial',
  clinico: 'Clínico',
  financeiro: 'Financeiro',
  relacionamento: 'Relacionamento',
};

export const TODAS_VARIAVEIS_WHATSAPP = [
  '{{nome_paciente}}',
  '{{primeiro_nome}}',
  '{{profissional}}',
  '{{data}}',
  '{{horario}}',
  '{{procedimento}}',
  '{{valor}}',
  '{{vencimento}}',
  '{{endereco}}',
  '{{link_orcamento}}',
  '{{link_contrato}}',
  '{{link_documento}}',
  '{{link_anamnese}}',
  '{{link_avaliacao}}',
];

export const DEFINICOES_MENSAGENS_WHATSAPP: DefinicaoMensagemWhatsapp[] = [
  // ===================== AGENDA (7) =====================
  {
    chave: 'consulta_confirmacao',
    titulo: 'Confirmação de agendamento',
    categoria: 'agenda',
    descricao: 'Confirmação imediata após marcar uma consulta na agenda.',
    variaveis: ['{{primeiro_nome}}', '{{data}}', '{{horario}}', '{{procedimento}}', '{{profissional}}', '{{endereco}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Seu agendamento com {{profissional}} está confirmado.\nProcedimento: {{procedimento}}\nData: {{data}}\nHorário: {{horario}}\nEndereço: {{endereco}}\n\nQualquer imprevisto, avise-nos com antecedência.',
    aprovadoOriginalmente: true,
  },
  {
    chave: 'agenda_lembrete_1d',
    titulo: 'Lembrete um dia antes',
    categoria: 'agenda',
    descricao: 'Lembrete enviado 24 horas antes da consulta agendada.',
    variaveis: ['{{primeiro_nome}}', '{{data}}', '{{horario}}', '{{procedimento}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Passando para lembrar da sua consulta amanhã ({{data}}) às {{horario}} com {{profissional}} ({{procedimento}}). Podemos confirmar sua presença?',
  },
  {
    chave: 'agenda_lembrete_1h',
    titulo: 'Lembrete uma hora antes',
    categoria: 'agenda',
    descricao: 'Lembrete curto enviado próximo ao horário do atendimento.',
    variaveis: ['{{primeiro_nome}}', '{{horario}}', '{{endereco}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Lembrando que seu atendimento hoje é às {{horario}}. Estamos te aguardando em {{endereco}}!',
  },
  {
    chave: 'agenda_remarcacao',
    titulo: 'Remarcação de consulta',
    categoria: 'agenda',
    descricao: 'Comunicação de nova data e horário após remarcação.',
    variaveis: ['{{primeiro_nome}}', '{{data}}', '{{horario}}', '{{procedimento}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Sua consulta ({{procedimento}}) foi remarcada com sucesso para {{data}} às {{horario}}. Qualquer dúvida, estamos à disposição!',
  },
  {
    chave: 'agenda_cancelamento',
    titulo: 'Cancelamento de consulta',
    categoria: 'agenda',
    descricao: 'Confirmação educada de cancelamento com abertura para novo agendamento.',
    variaveis: ['{{primeiro_nome}}', '{{data}}', '{{horario}}'],
    padrao:
      'Olá, {{primeiro_nome}}. Confirmamos o cancelamento do seu horário do dia {{data}} às {{horario}}. Quando desejar reagendar, será um prazer te atender!',
  },
  {
    chave: 'agenda_ausencia',
    titulo: 'Ausência / falta registrada',
    categoria: 'agenda',
    descricao: 'Mensagem acolhedora enviada quando o paciente não comparece ao horário.',
    variaveis: ['{{primeiro_nome}}', '{{data}}', '{{horario}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Sentimos sua falta no atendimento de hoje ({{data}} às {{horario}}). Esperamos que esteja tudo bem. Deseja que escolhamos uma nova data para você?',
  },
  {
    chave: 'agenda_solicitacao_confirmacao',
    titulo: 'Solicitação de confirmação',
    categoria: 'agenda',
    descricao: 'Pedido objetivo de confirmação SIM/NÃO.',
    variaveis: ['{{primeiro_nome}}', '{{data}}', '{{horario}}', '{{procedimento}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}!\n\nGostaríamos de confirmar sua consulta ({{procedimento}}) com {{profissional}} no dia {{data}} às {{horario}}.\n\nResponda *SIM* para confirmar ou *NÃO* caso precise remarcar.',
    aprovadoOriginalmente: true,
  },

  // ===================== COMERCIAL (7 + compat) =====================
  {
    chave: 'comercial_primeiro_contato',
    titulo: 'Primeiro contato',
    categoria: 'comercial',
    descricao: 'Boas-vindas para pacientes interessados em avaliação estética ou odontológica.',
    variaveis: ['{{primeiro_nome}}', '{{profissional}}', '{{endereco}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Que alegria receber seu contato! ✨ Aqui na clínica da {{profissional}}, cuidamos de cada detalhe para planejar seu novo sorriso. Qual o melhor dia para agendarmos sua avaliação?',
  },
  {
    chave: 'orcamento_envio',
    titulo: 'Envio de orçamento',
    categoria: 'comercial',
    descricao: 'Compartilhamento oficial do link público de propostas comerciais.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{titulo}}', '{{link_orcamento}}', '{{link}}'],
    padrao:
      'Olá, {{primeiro_nome}}! ✨\n\nPreparamos sua proposta de tratamento ({{titulo}}) com muito carinho.\n\nVisualize os detalhes e escolha a melhor condição pelo link seguro:\n{{link_orcamento}}\n\nQualquer dúvida, estamos à disposição!',
    aprovadoOriginalmente: true,
  },
  {
    chave: 'comercial_acompanhamento_orcamento',
    titulo: 'Acompanhamento de orçamento',
    categoria: 'comercial',
    descricao: 'Follow-up gentil para orçamentos enviados sem resposta.',
    variaveis: ['{{primeiro_nome}}', '{{titulo}}', '{{link_orcamento}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Tudo bem? Passando para saber se você conseguiu visualizar a proposta ({{titulo}}) e se ficou alguma dúvida sobre as opções de pagamento:\n{{link_orcamento}}',
  },
  {
    chave: 'comercial_orcamento_aprovado',
    titulo: 'Orçamento aprovado',
    categoria: 'comercial',
    descricao: 'Confirmação calorosa após aprovação do plano de tratamento.',
    variaveis: ['{{primeiro_nome}}', '{{titulo}}', '{{valor}}'],
    padrao:
      'Olá, {{primeiro_nome}}! ✨ Recebemos a aprovação do seu plano ({{titulo}} — {{valor}}). Estamos muito felizes em dar início a essa transformação com você!',
  },
  {
    chave: 'contrato_assinatura',
    titulo: 'Envio de contrato',
    categoria: 'comercial',
    descricao: 'Envio do link oficial de leitura e assinatura digital do contrato.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{link_contrato}}', '{{link}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}! 🤍\n\nSeu contrato de prestação de serviços odontológicos com {{profissional}} está pronto para leitura e assinatura digital.\n\nAcesse com segurança pelo link:\n{{link_contrato}}',
    aprovadoOriginalmente: true,
  },
  {
    chave: 'comercial_lembrete_assinatura',
    titulo: 'Lembrete de assinatura de contrato',
    categoria: 'comercial',
    descricao: 'Lembrete educado quando o contrato emitido ainda aguarda assinatura.',
    variaveis: ['{{primeiro_nome}}', '{{link_contrato}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Lembrando com carinho que seu contrato odontológico ainda aguarda sua assinatura digital antes do início do tratamento:\n{{link_contrato}}',
  },
  {
    chave: 'comercial_contrato_assinado',
    titulo: 'Contrato assinado',
    categoria: 'comercial',
    descricao: 'Confirmação de recebimento da assinatura bilateral do contrato.',
    variaveis: ['{{primeiro_nome}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Confirmamos que o seu contrato com {{profissional}} foi assinado e arquivado com segurança. Nos vemos na sua próxima sessão! 🤍',
  },
  {
    chave: 'orcamento_nova_versao',
    titulo: 'Envio de nova versão do orçamento',
    categoria: 'comercial',
    descricao: 'Mensagem enviada ao emitir uma proposta revisada/atualizada.',
    variaveis: ['{{primeiro_nome}}', '{{titulo}}', '{{link_orcamento}}', '{{link}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Atualizamos sua proposta de tratamento ({{titulo}}) com novas condições. Confira e aprove online pelo link seguro:\n{{link_orcamento}}',
    aprovadoOriginalmente: true,
  },

  // ===================== CLÍNICO (7 + compat) =====================
  {
    chave: 'anamnese_envio',
    titulo: 'Envio de anamnese',
    categoria: 'clinico',
    descricao: 'Envio do link seguro da ficha de anamnese prévia.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{link_anamnese}}', '{{link}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Para sua máxima segurança clínica, por favor preencha sua ficha de anamnese online pelo link abaixo antes da consulta:\n{{link_anamnese}}',
    aprovadoOriginalmente: true,
  },
  {
    chave: 'clinico_envio_tcle',
    titulo: 'Envio de TCLE',
    categoria: 'clinico',
    descricao: 'Envio de Termo de Consentimento Livre e Esclarecido para leitura prévia.',
    variaveis: ['{{primeiro_nome}}', '{{procedimento}}', '{{profissional}}', '{{link_documento}}'],
    padrao:
      'Olá, {{primeiro_nome}}! 🤍 {{profissional}} disponibilizou o Termo de Consentimento referente a {{procedimento}} para sua leitura prévia e assinatura eletrônica:\n{{link_documento}}',
  },
  {
    chave: 'orientacoes_pos',
    titulo: 'Orientações pós-procedimento',
    categoria: 'clinico',
    descricao: 'Mensagem oficial de envio de cuidados pós-procedimento e pós-cirúrgicos.',
    variaveis: ['{{nome_paciente}}', '{{primeiro_nome}}', '{{profissional}}', '{{link_documento}}', '{{link}}'],
    padrao:
      'Olá, {{nome_paciente}}! Preparamos orientações importantes para seus cuidados após o atendimento com a {{profissional}}. Leia atentamente as recomendações em {{link_documento}}. Após a leitura, confirme o recebimento por meio da assinatura disponível no documento. Caso tenha dúvidas, estamos à disposição para esclarecer.',
    aprovadoOriginalmente: true,
  },
  {
    chave: 'clinico_solicitacao_assinatura',
    titulo: 'Solicitação de assinatura clínica',
    categoria: 'clinico',
    descricao: 'Solicitação de ciência/assinatura de documento clínico ou relatório unificado MOD-28.',
    variaveis: ['{{primeiro_nome}}', '{{titulo}}', '{{link_documento}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}! 🤍 O documento clínico "{{titulo}}" emitido por {{profissional}} aguarda sua confirmação e assinatura eletrônica pelo link:\n{{link_documento}}',
    aprovadoOriginalmente: true,
  },
  {
    chave: 'clinico_conclusao_tratamento',
    titulo: 'Conclusão do tratamento',
    categoria: 'clinico',
    descricao: 'Mensagem enviada após conclusão expressa do tratamento clínico.',
    variaveis: ['{{primeiro_nome}}', '{{procedimento}}', '{{profissional}}'],
    padrao:
      'Parabéns, {{primeiro_nome}}! ✨ Concluímos oficialmente o seu tratamento ({{procedimento}}) com {{profissional}}. Obrigado pela confiança em nosso trabalho! 🤍',
  },
  {
    chave: 'retorno_clinico',
    titulo: 'Retorno clínico',
    categoria: 'clinico',
    descricao: 'Convite para retorno de acompanhamento ou revisão pós-tratamento.',
    variaveis: ['{{primeiro_nome}}', '{{procedimento}}', '{{data}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Passando para lembrar do seu retorno clínico referente a {{procedimento}} (previsto para {{data}}). Qual o melhor horário para deixarmos agendado?',
  },
  {
    chave: 'clinico_manutencao',
    titulo: 'Manutenção periódica',
    categoria: 'clinico',
    descricao: 'Lembrete periódico de manutenção de lentes em resina, profilaxia ou revisão.',
    variaveis: ['{{primeiro_nome}}', '{{procedimento}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Chegou o momento da sua manutenção periódica ({{procedimento}}) com {{profissional}} para manter a saúde e o brilho do seu sorriso sempre impecáveis. Vamos agendar?',
  },
  {
    chave: 'documento_clinico',
    titulo: 'Documento clínico geral (compatibilidade)',
    categoria: 'clinico',
    descricao: 'Modelo genérico para documentos da Central Clínica e ciência MOD-28.',
    variaveis: ['{{nome_paciente}}', '{{titulo}}', '{{profissional}}', '{{link_documento}}', '{{link}}'],
    padrao:
      'Olá, {{nome_paciente}}! 🤍\n\nA {{profissional}} disponibilizou o documento clínico "{{titulo}}" para sua leitura e assinatura eletrônica.\n\nAcesse com segurança pelo link:\n{{link_documento}}',
    aprovadoOriginalmente: true,
  },

  // ===================== FINANCEIRO (4 + compat) =====================
  {
    chave: 'financeiro_cobranca',
    titulo: 'Lembrete de vencimento',
    categoria: 'financeiro',
    descricao: 'Lembrete cortês de parcela próxima do vencimento.',
    variaveis: ['{{primeiro_nome}}', '{{valor}}', '{{vencimento}}', '{{data}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Lembrando com carinho sobre a parcela de {{valor}} com vencimento em {{vencimento}}. Caso já tenha realizado o pagamento, desconsidere esta mensagem.',
  },
  {
    chave: 'financeiro_confirmacao_pagamento',
    titulo: 'Confirmação de pagamento',
    categoria: 'financeiro',
    descricao: 'Confirmação imediata de recebimento registrado pela clínica.',
    variaveis: ['{{primeiro_nome}}', '{{valor}}', '{{data}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Confirmamos o recebimento do pagamento no valor de {{valor}} em {{data}}. Muito obrigado!',
  },
  {
    chave: 'financeiro_pagamento_pendente',
    titulo: 'Pagamento pendente / parcela vencida',
    categoria: 'financeiro',
    descricao: 'Abordagem cordial para regularização de parcela vencida.',
    variaveis: ['{{primeiro_nome}}', '{{valor}}', '{{vencimento}}'],
    padrao:
      'Olá, {{primeiro_nome}}, tudo bem? Consta em nosso financeiro uma parcela pendente no valor de {{valor}} (vencimento {{vencimento}}). Podemos te ajudar com a chave PIX ou um novo combinado?',
  },
  {
    chave: 'financeiro_envio_recibo',
    titulo: 'Envio de recibo',
    categoria: 'financeiro',
    descricao: 'Envio de recibo ou comprovante de quitação ao paciente.',
    variaveis: ['{{primeiro_nome}}', '{{valor}}', '{{link_documento}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Segue o recibo referente ao pagamento de {{valor}}:\n{{link_documento}}\n\nQualquer dúvida, estamos à disposição!',
  },
  {
    chave: 'extrato_financeiro',
    titulo: 'Envio de extrato financeiro',
    categoria: 'financeiro',
    descricao: 'Envio do extrato consolidado do tratamento do paciente.',
    variaveis: ['{{primeiro_nome}}', '{{valor}}', '{{link_documento}}', '{{link}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Segue o extrato atualizado do seu tratamento ({{valor}}):\n{{link_documento}}',
    aprovadoOriginalmente: true,
  },

  // ===================== RELACIONAMENTO (3) =====================
  {
    chave: 'relacionamento_pos_atendimento',
    titulo: 'Acompanhamento pós-atendimento',
    categoria: 'relacionamento',
    descricao: 'Mensagem de cuidado humanizado no dia seguinte ao procedimento.',
    variaveis: ['{{primeiro_nome}}', '{{procedimento}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}! 🤍 Como você está se sentindo após o atendimento ({{procedimento}})? {{profissional}} e toda a equipe ficam à disposição caso tenha qualquer dúvida.',
  },
  {
    chave: 'relacionamento_avaliacao_google',
    titulo: 'Solicitação de avaliação no Google',
    categoria: 'relacionamento',
    descricao: 'Convite gentil para compartilhar a experiência no Google.',
    variaveis: ['{{primeiro_nome}}', '{{link_avaliacao}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Ficamos muito felizes em cuidar do seu sorriso! ✨ Se puder dedicar 1 minutinho para avaliar nossa clínica no Google, ajuda muito outras pessoas a conhecerem nosso trabalho:\n{{link_avaliacao}}',
  },
  {
    chave: 'relacionamento_reativacao',
    titulo: 'Reativação de pacientes',
    categoria: 'relacionamento',
    descricao: 'Contato acolhedor para pacientes sem visitas recentes.',
    variaveis: ['{{primeiro_nome}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Faz um tempinho que não nos vemos por aqui 😊 Que tal agendar uma revisão preventiva com {{profissional}} para cuidar da saúde do seu sorriso?',
  },
];

const CACHE_KEY_PREFIX = 'clinica_mensagens_whatsapp_v450_';
let memoriaMensagensWhatsapp: MapaMensagensWhatsapp = {};

export function normalizarValorModelo(
  val?: ValorMapaMensagemWhatsapp | null
): ConfigModeloWhatsappEditado | null {
  if (!val) return null;
  if (typeof val === 'string') {
    return val.trim() ? { conteudo: val, ativo: true, aprovadoPelaProfissional: true } : null;
  }
  if (typeof val === 'object' && typeof val.conteudo === 'string') {
    return val;
  }
  return null;
}

export function isModeloWhatsappAtivo(
  chave: ChaveMensagemWhatsapp,
  mapaPersonalizado?: MapaMensagensWhatsapp | null
): boolean {
  const mapa = mapaPersonalizado ?? getCacheMensagensWhatsapp();
  const salvo = normalizarValorModelo(mapa?.[chave]);
  if (salvo && salvo.ativo === false) {
    return false;
  }
  return true;
}

export function extrairTextoModelo(val?: ValorMapaMensagemWhatsapp | null): string {
  const norm = normalizarValorModelo(val);
  if (!norm || norm.ativo === false) return '';
  return norm.conteudo?.trim() || '';
}

export function getDefinicaoMensagemWhatsapp(chave: ChaveMensagemWhatsapp): DefinicaoMensagemWhatsapp {
  return (
    DEFINICOES_MENSAGENS_WHATSAPP.find((d) => d.chave === chave) ||
    DEFINICOES_MENSAGENS_WHATSAPP[0]
  );
}

export function setCacheMensagensWhatsapp(clinicaId: string | null | undefined, mapa: MapaMensagensWhatsapp) {
  memoriaMensagensWhatsapp = { ...(mapa || {}) };
  if (typeof window === 'undefined' || !clinicaId) return;
  try {
    localStorage.setItem(`${CACHE_KEY_PREFIX}${clinicaId}`, JSON.stringify(memoriaMensagensWhatsapp));
    localStorage.setItem(`${CACHE_KEY_PREFIX}ultima`, JSON.stringify(memoriaMensagensWhatsapp));
  } catch {
    // noop
  }
}

export function getCacheMensagensWhatsapp(clinicaId?: string | null): MapaMensagensWhatsapp {
  if (Object.keys(memoriaMensagensWhatsapp).length > 0) {
    return memoriaMensagensWhatsapp;
  }
  if (typeof window === 'undefined') return {};
  try {
    const raw =
      (clinicaId ? localStorage.getItem(`${CACHE_KEY_PREFIX}${clinicaId}`) : null) ||
      localStorage.getItem(`${CACHE_KEY_PREFIX}ultima`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memoriaMensagensWhatsapp = parsed;
        return parsed;
      }
    }
  } catch {
    // noop
  }
  return {};
}

export interface VariaveisMensagemWhatsapp {
  nome_paciente?: string;
  primeiro_nome?: string;
  nome_clinica?: string;
  profissional?: string;
  link?: string;
  link_orcamento?: string;
  link_contrato?: string;
  link_documento?: string;
  link_anamnese?: string;
  link_avaliacao?: string;
  titulo?: string;
  data?: string;
  vencimento?: string;
  horario?: string;
  procedimento?: string;
  valor?: string;
  endereco?: string;
}

export interface ResultadoRenderizacaoMensagemWhatsapp {
  ativo: boolean;
  mensagem: string;
  aviso?: string;
}

export function tentarRenderizarMensagemWhatsappCentral(
  chave: ChaveMensagemWhatsapp,
  variaveis: VariaveisMensagemWhatsapp,
  mapaPersonalizado?: MapaMensagensWhatsapp | null
): ResultadoRenderizacaoMensagemWhatsapp {
  const mapa = mapaPersonalizado ?? getCacheMensagensWhatsapp();
  const salvo = normalizarValorModelo(mapa?.[chave]);
  if (salvo && salvo.ativo === false) {
    return {
      ativo: false,
      mensagem: '',
      aviso: `O modelo "${getDefinicaoMensagemWhatsapp(chave).titulo}" está desativado nas configurações da clínica.`,
    };
  }
  return {
    ativo: true,
    mensagem: renderizarMensagemWhatsappCentral(chave, variaveis, mapa),
  };
}

export function renderizarMensagemWhatsappCentral(
  chave: ChaveMensagemWhatsapp,
  variaveis: VariaveisMensagemWhatsapp,
  mapaPersonalizado?: MapaMensagensWhatsapp | null
): string {
  const def = getDefinicaoMensagemWhatsapp(chave);
  const mapa = mapaPersonalizado ?? getCacheMensagensWhatsapp();
  const salvo = normalizarValorModelo(mapa?.[chave]);
  if (salvo && salvo.ativo === false) {
    return '';
  }
  const templateBruto = salvo?.conteudo?.trim() || def.padrao;

  const nomeCompleto = (variaveis.nome_paciente || '').trim() || 'Paciente';
  const primeiroNome =
    (variaveis.primeiro_nome || '').trim() ||
    nomeCompleto.split(/\s+/)[0] ||
    'Paciente';

  const linkGenerico = (variaveis.link || '').trim();
  const mapaVars: Record<string, string> = {
    nome_paciente: nomeCompleto,
    primeiro_nome: primeiroNome,
    nome_clinica: (variaveis.nome_clinica || '').trim() || 'Duracenski Odontologia',
    profissional: (variaveis.profissional || '').trim() || 'Dra. Rosângela',
    link: linkGenerico,
    link_orcamento: (variaveis.link_orcamento || linkGenerico).trim(),
    link_contrato: (variaveis.link_contrato || linkGenerico).trim(),
    link_documento: (variaveis.link_documento || linkGenerico).trim(),
    link_orientacoes: (variaveis.link_documento || linkGenerico).trim(),
    link_anamnese: (variaveis.link_anamnese || linkGenerico).trim(),
    link_avaliacao: (variaveis.link_avaliacao || linkGenerico).trim(),
    titulo: (variaveis.titulo || '').trim() || 'Documento Clínico',
    titulo_documento: (variaveis.titulo || '').trim() || 'Documento Clínico',
    data: (variaveis.data || '').trim(),
    vencimento: (variaveis.vencimento || variaveis.data || '').trim(),
    horario: (variaveis.horario || '').trim(),
    procedimento: (variaveis.procedimento || '').trim() || 'Atendimento Odontológico',
    valor: (variaveis.valor || '').trim(),
    endereco:
      (variaveis.endereco || '').trim() ||
      'JTR - Edifício Espanha - Jatiúca, Maceió - AL',
  };

  let out = templateBruto.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => {
    const key = k.toLowerCase();
    return key in mapaVars ? mapaVars[key] : '';
  });

  out = out
    .split('\n')
    .filter((linha) => !/^(Procedimento|Data|Horário|Profissional|Endereço):\s*$/i.test(linha.trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return out;
}
