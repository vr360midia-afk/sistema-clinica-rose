/**
 * Central Geral de Mensagens Padrão do WhatsApp — V4.5.0
 *
 * Unifica todos os modelos de mensagem enviados pelo sistema via WhatsApp
 * em um ponto único, editável nas Configurações da clínica e sincronizado
 * via tabela `configuracoes.mensagens_whatsapp_padrao` (zero egress extra).
 */

export type ChaveMensagemWhatsapp =
  | 'orcamento_envio'
  | 'orcamento_nova_versao'
  | 'contrato_assinatura'
  | 'documento_clinico'
  | 'orientacoes_pos'
  | 'anamnese_envio'
  | 'consulta_confirmacao'
  | 'retorno_clinico'
  | 'financeiro_cobranca'
  | 'extrato_financeiro';

export type CategoriaMensagemWhatsapp =
  | 'comercial'
  | 'clinico'
  | 'agenda'
  | 'financeiro';

export interface DefinicaoMensagemWhatsapp {
  chave: ChaveMensagemWhatsapp;
  titulo: string;
  categoria: CategoriaMensagemWhatsapp;
  descricao: string;
  variaveis: string[];
  padrao: string;
}

export type MapaMensagensWhatsapp = Partial<Record<ChaveMensagemWhatsapp, string>>;

export const CATEGORIAS_MENSAGEM_WHATSAPP: Record<CategoriaMensagemWhatsapp, string> = {
  comercial: 'Comercial e Contratos',
  clinico: 'Documentos Clínicos e Anamnese',
  agenda: 'Agenda e Retornos',
  financeiro: 'Financeiro e Extratos',
};

export const DEFINICOES_MENSAGENS_WHATSAPP: DefinicaoMensagemWhatsapp[] = [
  {
    chave: 'orcamento_envio',
    titulo: 'Envio de Orçamento / Proposta Comercial',
    categoria: 'comercial',
    descricao: 'Mensagem enviada ao compartilhar o link público de proposta comercial com o paciente.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{titulo}}', '{{link}}', '{{nome_clinica}}'],
    padrao:
      'Olá, {{primeiro_nome}}! ✨\n\nPreparamos sua proposta de tratamento ({{titulo}}) com muito carinho na {{nome_clinica}}.\n\nVocê pode visualizar todos os detalhes e aprovar online através deste link seguro:\n{{link}}\n\nQualquer dúvida, estamos à disposição!',
  },
  {
    chave: 'orcamento_nova_versao',
    titulo: 'Envio de Nova Versão do Orçamento',
    categoria: 'comercial',
    descricao: 'Mensagem enviada quando uma proposta é atualizada para uma nova versão revisada.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{titulo}}', '{{link}}', '{{nome_clinica}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Atualizamos sua proposta de tratamento ({{titulo}}) com novas condições na {{nome_clinica}}.\n\nVocê pode conferir os detalhes e aprovar online através deste link seguro:\n{{link}}',
  },
  {
    chave: 'contrato_assinatura',
    titulo: 'Envio de Contrato para Assinatura Digital',
    categoria: 'comercial',
    descricao: 'Mensagem enviada com o link seguro do contrato para leitura e assinatura digital do paciente.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{link}}', '{{nome_clinica}}', '{{profissional}}'],
    padrao:
      'Olá, {{primeiro_nome}}! 🤍\n\nSeu contrato de prestação de serviços odontológicos da {{nome_clinica}} está pronto para leitura e assinatura digital.\n\nAcesse o documento com segurança pelo link:\n{{link}}\n\nQualquer dúvida antes de assinar, estamos à disposição!',
  },
  {
    chave: 'documento_clinico',
    titulo: 'Documento Clínico, TCLE ou Ciência de Atendimento (MOD-28)',
    categoria: 'clinico',
    descricao: 'Mensagem utilizada ao enviar termos de consentimento, ciência de sessão ou documentos da Central Clínica.',
    variaveis: ['{{nome_paciente}}', '{{primeiro_nome}}', '{{titulo}}', '{{link}}', '{{profissional}}'],
    padrao:
      'Olá, {{nome_paciente}}! 🤍\n\nA {{profissional}} disponibilizou o documento clínico "{{titulo}}" para sua leitura e assinatura eletrônica.\n\nAcesse com segurança pelo link:\n{{link}}\n\nEm caso de dúvidas, estamos à disposição.',
  },
  {
    chave: 'orientacoes_pos',
    titulo: 'Orientações Pós-Procedimento e Pós-Cirúrgicas',
    categoria: 'clinico',
    descricao: 'Mensagem padrão para envio de cuidados pós-atendimento com confirmação de leitura.',
    variaveis: ['{{nome_paciente}}', '{{primeiro_nome}}', '{{link}}', '{{profissional}}'],
    padrao:
      'Olá, {{nome_paciente}}! Preparamos orientações importantes para seus cuidados após o atendimento com a {{profissional}}. Leia atentamente as recomendações em {{link}}. Após a leitura, confirme o recebimento por meio da assinatura disponível no documento. Caso tenha dúvidas, estamos à disposição para esclarecer.',
  },
  {
    chave: 'anamnese_envio',
    titulo: 'Envio de Ficha de Anamnese Online',
    categoria: 'clinico',
    descricao: 'Mensagem enviada para preenchimento prévio do questionário de saúde pelo paciente.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{link}}', '{{nome_clinica}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Tudo bem?\n\nPara agilizar e personalizar ainda mais o seu atendimento na {{nome_clinica}}, por favor preencha sua ficha de anamnese online pelo link abaixo:\n{{link}}\n\nLeva apenas alguns minutinhos. Obrigado!',
  },
  {
    chave: 'consulta_confirmacao',
    titulo: 'Confirmação e Lembrete de Consulta',
    categoria: 'agenda',
    descricao: 'Mensagem utilizada para confirmar consultas agendadas na agenda da clínica.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{data}}', '{{horario}}', '{{procedimento}}', '{{profissional}}', '{{nome_clinica}}'],
    padrao:
      'Olá, {{primeiro_nome}}!\n\nGostaríamos de confirmar sua consulta na {{nome_clinica}}.\nProcedimento: {{procedimento}}\nData: {{data}}\nHorário: {{horario}}\nProfissional: {{profissional}}\n\nPor favor, confirme sua presença respondendo:\n*SIM* para confirmar\n*NÃO* para cancelar',
  },
  {
    chave: 'retorno_clinico',
    titulo: 'Lembrete de Retorno e Manutenção Clínica',
    categoria: 'agenda',
    descricao: 'Mensagem para convidar o paciente a agendar retorno periódico ou manutenção.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{procedimento}}', '{{data}}', '{{nome_clinica}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Tudo bem? 😊\n\nPassando para lembrar do seu retorno clínico ({{procedimento}}) na {{nome_clinica}}, previsto para {{data}}.\n\nQual o melhor dia e horário para deixarmos agendado?',
  },
  {
    chave: 'financeiro_cobranca',
    titulo: 'Lembrete de Pagamento / Parcela PIX',
    categoria: 'financeiro',
    descricao: 'Mensagem educada para lembrar vencimento de parcela ou facilitar pagamento via PIX.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{valor}}', '{{data}}', '{{nome_clinica}}'],
    padrao:
      'Olá, {{primeiro_nome}}! Tudo bem?\n\nLembrando com carinho sobre a parcela no valor de {{valor}} com vencimento em {{data}}, referente ao seu tratamento na {{nome_clinica}}.\n\nCaso já tenha realizado o pagamento, por favor desconsidere esta mensagem. Qualquer dúvida, estamos à disposição!',
  },
  {
    chave: 'extrato_financeiro',
    titulo: 'Envio de Extrato Financeiro do Paciente',
    categoria: 'financeiro',
    descricao: 'Mensagem enviada com o resumo de valores pagos/pendentes e link do extrato financeiro.',
    variaveis: ['{{primeiro_nome}}', '{{nome_paciente}}', '{{valor}}', '{{link}}', '{{nome_clinica}}'],
    padrao:
      'Olá, {{primeiro_nome}}!\n\nSegue o extrato atualizado do seu tratamento na {{nome_clinica}} ({{valor}}).\n\nConfira o detalhamento completo pelo link:\n{{link}}\n\nQualquer dúvida, estamos à disposição!',
  },
];

const CACHE_KEY_PREFIX = 'clinica_mensagens_whatsapp_v450_';
let memoriaMensagensWhatsapp: MapaMensagensWhatsapp = {};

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
  titulo?: string;
  data?: string;
  horario?: string;
  procedimento?: string;
  valor?: string;
}

export function renderizarMensagemWhatsappCentral(
  chave: ChaveMensagemWhatsapp,
  variaveis: VariaveisMensagemWhatsapp,
  mapaPersonalizado?: MapaMensagensWhatsapp | null
): string {
  const def = getDefinicaoMensagemWhatsapp(chave);
  const mapa = mapaPersonalizado ?? getCacheMensagensWhatsapp();
  const templateBruto = (mapa?.[chave] || '').trim() || def.padrao;

  const nomeCompleto = (variaveis.nome_paciente || '').trim() || 'Paciente';
  const primeiroNome =
    (variaveis.primeiro_nome || '').trim() ||
    nomeCompleto.split(/\s+/)[0] ||
    'Paciente';

  const mapaVars: Record<string, string> = {
    nome_paciente: nomeCompleto,
    primeiro_nome: primeiroNome,
    nome_clinica: (variaveis.nome_clinica || '').trim() || 'Duracenski Odontologia',
    profissional: (variaveis.profissional || '').trim() || 'Dra. Rosângela',
    link: (variaveis.link || '').trim(),
    link_orientacoes: (variaveis.link || '').trim(),
    link_documento: (variaveis.link || '').trim(),
    titulo: (variaveis.titulo || '').trim() || 'Documento Clínico',
    titulo_documento: (variaveis.titulo || '').trim() || 'Documento Clínico',
    data: (variaveis.data || '').trim(),
    horario: (variaveis.horario || '').trim(),
    procedimento: (variaveis.procedimento || '').trim() || 'Atendimento Odontológico',
    valor: (variaveis.valor || '').trim(),
  };

  let out = templateBruto.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => {
    const key = k.toLowerCase();
    return key in mapaVars ? mapaVars[key] : '';
  });

  // Remove linhas que ficaram com rótulo vazio (ex: "Horário: ") e múltiplas quebras vazias excessivas
  out = out
    .split('\n')
    .filter((linha) => !/^(Procedimento|Data|Horário|Profissional):\s*$/i.test(linha.trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return out;
}
