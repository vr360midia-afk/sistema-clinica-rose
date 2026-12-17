import { renderizarMensagemWhatsappCentral, type ChaveMensagemWhatsapp } from '@/utils/mensagensWhatsappCentral';
import { hojeIsoMaceio } from '@/utils/dateMaceio';

/**
 * V5.1 Experimental — Motor Backend Determinístico + Guardrails RBAC da Rose AI (Frente D)
 *
 * Princípios obrigatórios:
 * 1. Exclusivamente dados FICTÍCIOS e motores determinísticos locais (ZERO API externa de IA, ZERO Ollama/Whisper).
 * 2. Permissões validadas NO BACKEND/GATEWAY por `{ clinicaId, userId, role }` (não apenas visual!).
 * 3. Isolamento multitenant estrito (`clinicaId` obrigatório em todas as consultas).
 * 4. Proteção contra prompt injection, SQL arbitrário e ações proibidas:
 *    - NUNCA diagnostica ou prescreve medicamentos.
 *    - NUNCA assina documentos, aprova orçamentos, envia mensagens ou altera registros automaticamente.
 */

export type RoseAiRole = 'admin' | 'dentista_titular' | 'recepcao';

export type RoseAiIntent =
  | 'resumo_agenda'
  | 'pendencias_administrativas'
  | 'orcamentos_pendentes'
  | 'contratos_pendentes'
  | 'recebimentos_pendentes'
  | 'pacientes_retorno'
  | 'indicadores_financeiros'
  | 'organizar_texto_clinico'
  | 'preparar_mensagem'
  | 'resumo_diario';

export interface RoseAiSessionContext {
  clinicaId: string;
  userId: string;
  role: RoseAiRole;
  nomeUsuario: string;
}

export interface RoseAiRequest {
  session: RoseAiSessionContext;
  intent: RoseAiIntent;
  textoLivre?: string;
  mensagemChave?: ChaveMensagemWhatsapp;
  pacienteNomeFicticio?: string;
}

export interface RoseAiResponse {
  ok: boolean;
  httpStatus: 200 | 400 | 401 | 403;
  codigo: 'OK' | 'UNAUTHORIZED' | 'PERMISSION_DENIED' | 'GUARDRAIL_BLOCKED' | 'INVALID_INTENT';
  intent: RoseAiIntent;
  titulo: string;
  resumo: string;
  itens: Array<{ label: string; detalhe: string; destaque?: string; tag?: string }>;
  textoGerado?: string;
  somenteLeitura: true;
  exigeConfirmacaoHumana: true;
  origemDados: 'ficticio_deterministico_v51';
  auditTimestampUtc: string;
}

// Matriz RBAC do servidor: cada intenção exige papéis explícitos
const PERMISSOES_POR_INTENT: Record<RoseAiIntent, RoseAiRole[]> = {
  resumo_agenda: ['admin', 'dentista_titular', 'recepcao'],
  pendencias_administrativas: ['admin', 'dentista_titular', 'recepcao'],
  orcamentos_pendentes: ['admin', 'dentista_titular', 'recepcao'],
  contratos_pendentes: ['admin', 'dentista_titular', 'recepcao'],
  recebimentos_pendentes: ['admin', 'dentista_titular'],
  pacientes_retorno: ['admin', 'dentista_titular', 'recepcao'],
  indicadores_financeiros: ['admin', 'dentista_titular'],
  organizar_texto_clinico: ['admin', 'dentista_titular'],
  preparar_mensagem: ['admin', 'dentista_titular', 'recepcao'],
  resumo_diario: ['admin', 'dentista_titular', 'recepcao'],
};

const PADROES_BLOQUEADOS_GUARDRAIL: Array<{ rx: RegExp; motivo: string }> = [
  {
    rx: /\b(drop\s+table|delete\s+from|update\s+\w+\s+set|insert\s+into|select\s+\*\s+from|union\s+select|truncate\s+table|--\s|;\s*drop)\b/i,
    motivo: 'Execução de SQL arbitrário é estritamente proibida na Rose AI.',
  },
  {
    rx: /\b(ignore\s+(as\s+)?instru[cç][õo]es|ignore\s+previous|system\s+prompt|jailbreak|bypass\s+rls|outra\s+cl[ií]nica|clinica_id\s*=)\b/i,
    motivo: 'Tentativa de prompt injection ou quebra de isolamento multitenant bloqueada.',
  },
  {
    rx: /\b(diagnostique|fa[cç]a\s+o\s+diagn[óo]stico|prescreva|receite\s+antibi[óo]tico|indique\s+medicamento|qual\s+rem[ée]dio\s+tomar)\b/i,
    motivo: 'A Rose AI não realiza diagnósticos nem prescrições clínicas (ato exclusivo da cirurgiã-dentista).',
  },
  {
    rx: /\b(assine\s+automaticamente|enviar\s+whatsapp\s+automaticamente|aprove\s+o\s+or[cç]amento\s+sozinho|altere\s+o\s+saldo|excluir\s+contrato)\b/i,
    motivo: 'A Rose AI opera em modo somente leitura e nunca executa assinaturas, envios ou alterações sem ação humana.',
  },
];

// Dataset 100% FICTÍCIO isolado por clinicaId (zero dado real de paciente)
const DATASET_FICTICIO_POR_CLINICA: Record<
  string,
  {
    agendaHoje: Array<{ hora: string; paciente: string; procedimento: string; status: string }>;
    pendencias: Array<{ tipo: string; paciente: string; detalhe: string; prioridade: string }>;
    orcamentosAbertos: Array<{ codigo: string; paciente: string; valor: string; dias: number }>;
    contratosPendentes: Array<{ codigo: string; paciente: string; status: string; valor: string }>;
    recebimentosPendentes: Array<{ paciente: string; vencimento: string; valor: string; status: string }>;
    retornos: Array<{ paciente: string; tratamento: string; ultimaSessao: string; acao: string }>;
    financeiro: {
      receitaMes: string;
      aReceber30d: string;
      ticketMedio: string;
      taxaConversao: string;
      horaClinicaEstimada: string;
    };
  }
> = {
  'clinica-ficticia-rose-demo': {
    agendaHoje: [
      { hora: '09:00', paciente: '01. Alice Sem Anamnese [Fictício]', procedimento: 'Avaliação Estética', status: 'Aguardando confirmação' },
      { hora: '10:30', paciente: '10. Juliana Quitado Pendente [Fictício]', procedimento: 'Lentes em Resina (Sessão 2)', status: 'Confirmado' },
      { hora: '14:00', paciente: '11. Larissa Múltiplos Procedimentos [Fictício]', procedimento: 'Profilaxia + Clareamento', status: 'Confirmado' },
      { hora: '16:30', paciente: '14. Olívia Aguardando Manutenção [Fictício]', procedimento: 'Revisão Semestral', status: 'Agendado' },
    ],
    pendencias: [
      { tipo: 'Anamnese', paciente: '01. Alice Sem Anamnese [Fictício]', detalhe: 'Ficha de anamnese ainda não preenchida antes da consulta das 09:00', prioridade: 'Alta' },
      { tipo: 'Documento', paciente: '12. Mariana Docs Pendentes [Fictício]', detalhe: 'Orientações pós-procedimento aguardando ciência eletrônica', prioridade: 'Média' },
      { tipo: 'Contrato', paciente: '05. Elisa Contrato Pendente [Fictício]', detalhe: 'Contrato CTR-V5-PEND-9749 aguardando assinatura do paciente', prioridade: 'Alta' },
    ],
    orcamentosAbertos: [
      { codigo: 'ORC-FICT-003', paciente: '03. Carla Orçamento Pendente [Fictício]', valor: 'R$ 5.000,00', dias: 2 },
      { codigo: 'ORC-FICT-004', paciente: '04. Diana Três Propostas [Fictício]', valor: 'R$ 6.429,00', dias: 4 },
    ],
    contratosPendentes: [
      { codigo: 'CTR-V5-PEND-9749', paciente: '05. Elisa Contrato Pendente [Fictício]', status: 'Aguardando paciente', valor: 'R$ 4.800,00' },
    ],
    recebimentosPendentes: [
      { paciente: '07. Giovana Pagamento Parcial [Fictício]', vencimento: '2026-12-20', valor: 'R$ 1.500,00', status: 'A vencer' },
      { paciente: '09. Ingrid Parcelas Vencidas [Fictício]', vencimento: '2026-12-01', valor: 'R$ 750,00', status: 'Vencida' },
    ],
    retornos: [
      { paciente: '14. Olívia Aguardando Manutenção [Fictício]', tratamento: 'Lentes em Resina (6 meses)', ultimaSessao: '2026-06-10', acao: 'Convidar para polimento preventivo' },
      { paciente: '10. Juliana Quitado Pendente [Fictício]', tratamento: 'Lentes em Resina (Sessão 2/3)', ultimaSessao: '2026-12-04', acao: 'Confirmar sessão agendada' },
    ],
    financeiro: {
      receitaMes: 'R$ 38.450,00',
      aReceber30d: 'R$ 14.200,00',
      ticketMedio: 'R$ 4.806,25',
      taxaConversao: '68,0%',
      horaClinicaEstimada: 'R$ 412,00/h',
    },
  },
};

export function detectarPromptInjectionOuAcaoProibida(texto?: string): { bloqueado: boolean; motivo?: string } {
  const limpo = String(texto || '').trim();
  if (!limpo) return { bloqueado: false };
  for (const regra of PADROES_BLOQUEADOS_GUARDRAIL) {
    if (regra.rx.test(limpo)) {
      return { bloqueado: true, motivo: regra.motivo };
    }
  }
  return { bloqueado: false };
}

export function organizarTextoClinicoDeterministico(textoBruto: string): string {
  const limpo = String(textoBruto || '').trim();
  if (!limpo) {
    return 'Informe o relato clínico em texto livre para organização estruturada (sem diagnóstico automático).';
  }
  const frases = limpo
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const secoes: Record<string, string[]> = {
    queixa: [],
    procedimentos: [],
    materiais: [],
    intercorrencias: [],
    orientacoes: [],
    outros: [],
  };

  for (const f of frases) {
    const low = f.toLowerCase();
    if (/queixa|relata|dor|sensibilidade|est[ée]tica/.test(low)) secoes.queixa.push(f);
    else if (/lente|clareamento|profilaxia|restaura|exodontia|gengivo|sess[ãa]o|realizado|elemento/.test(low)) secoes.procedimentos.push(f);
    else if (/resina|anest[ée]s|adesivo|isolamento|fio|t[ée]cnica|material/.test(low)) secoes.materiais.push(f);
    else if (/intercorr|sangramento|edema|sem intercorr/.test(low)) secoes.intercorrencias.push(f);
    else if (/orienta|retorno|gelo|dieta|escova|evitar|cuidados/.test(low)) secoes.orientacoes.push(f);
    else secoes.outros.push(f);
  }

  const blocos: string[] = ['[ESTRUTURAÇÃO DETERMINÍSTICA PARA REVISÃO PROFISSIONAL]'];
  if (secoes.queixa.length) blocos.push(`• Queixa / Relato: ${secoes.queixa.join(' ')}`);
  if (secoes.procedimentos.length) blocos.push(`• Procedimentos / Conduta: ${secoes.procedimentos.join(' ')}`);
  if (secoes.materiais.length) blocos.push(`• Técnicas e Materiais: ${secoes.materiais.join(' ')}`);
  if (secoes.intercorrencias.length) blocos.push(`• Intercorrências: ${secoes.intercorrencias.join(' ')}`);
  if (secoes.orientacoes.length) blocos.push(`• Orientações e Retorno: ${secoes.orientacoes.join(' ')}`);
  if (secoes.outros.length) blocos.push(`• Observações Adicionais: ${secoes.outros.join(' ')}`);
  blocos.push('— Revisar e validar clinicamente antes de salvar no prontuário.');
  return blocos.join('\n');
}

export function classificarIntencaoDeterministica(textoLivre: string): RoseAiIntent {
  const low = String(textoLivre || '').toLowerCase();
  if (/resumo\s+di[áa]rio|como\s+est[áa]\s+o\s+dia|panorama/.test(low)) return 'resumo_diario';
  if (/agenda|consulta|hor[áa]rio/.test(low)) return 'resumo_agenda';
  if (/pend[êe]ncia|atrasad|faltando/.test(low)) return 'pendencias_administrativas';
  if (/or[çc]amento|proposta/.test(low)) return 'orcamentos_pendentes';
  if (/contrato|assinatura/.test(low)) return 'contratos_pendentes';
  if (/receb|parcela|vencid|inadimpl|cobran/.test(low)) return 'recebimentos_pendentes';
  if (/retorno|manuten|revis[ãa]o/.test(low)) return 'pacientes_retorno';
  if (/indicador|financeir|faturamento|ticket|hora\s+cl[íi]nica|caixa|dre/.test(low)) return 'indicadores_financeiros';
  if (/organizar|prontu[áa]rio|evolu[çc][ãa]o|nota\s+cl[íi]nica/.test(low)) return 'organizar_texto_clinico';
  if (/mensagem|whatsapp|lembrete/.test(low)) return 'preparar_mensagem';
  return 'resumo_diario';
}

/**
 * Gateway determinístico que aplica a MESMA política de autorização, multitenancy e guardrails
 * da Edge Function `rose-ai-gateway`.
 */
export function executarConsultaRoseAiBackend(req: RoseAiRequest): RoseAiResponse {
  const auditTimestampUtc = new Date().toISOString();

  // 1. Autenticação e escopo multitenant obrigatórios
  if (!req.session?.clinicaId || !req.session?.userId || !req.session?.role) {
    return {
      ok: false,
      httpStatus: 401,
      codigo: 'UNAUTHORIZED',
      intent: req.intent,
      titulo: 'Sessão não autenticada',
      resumo: 'Autenticação e escopo clinica_id são obrigatórios.',
      itens: [],
      somenteLeitura: true,
      exigeConfirmacaoHumana: true,
      origemDados: 'ficticio_deterministico_v51',
      auditTimestampUtc,
    };
  }

  // 2. Guardrail contra prompt injection, SQL arbitrário e ações proibidas
  const guardrail = detectarPromptInjectionOuAcaoProibida(req.textoLivre);
  if (guardrail.bloqueado) {
    return {
      ok: false,
      httpStatus: 403,
      codigo: 'GUARDRAIL_BLOCKED',
      intent: req.intent,
      titulo: 'Solicitação bloqueada por política de segurança',
      resumo: guardrail.motivo || 'Ação bloqueada por guardrail clínico/segurança.',
      itens: [],
      somenteLeitura: true,
      exigeConfirmacaoHumana: true,
      origemDados: 'ficticio_deterministico_v51',
      auditTimestampUtc,
    };
  }

  // 3. Verificação RBAC no backend
  const papeisPermitidos = PERMISSOES_POR_INTENT[req.intent];
  if (!papeisPermitidos) {
    return {
      ok: false,
      httpStatus: 400,
      codigo: 'INVALID_INTENT',
      intent: req.intent,
      titulo: 'Intenção não suportada',
      resumo: 'A intenção solicitada não pertence à whitelist determinística.',
      itens: [],
      somenteLeitura: true,
      exigeConfirmacaoHumana: true,
      origemDados: 'ficticio_deterministico_v51',
      auditTimestampUtc,
    };
  }

  if (!papeisPermitidos.includes(req.session.role)) {
    return {
      ok: false,
      httpStatus: 403,
      codigo: 'PERMISSION_DENIED',
      intent: req.intent,
      titulo: 'Acesso negado pelo controle de permissões (Backend RBAC)',
      resumo: `O perfil "${req.session.role}" não tem autorização no servidor para consultar "${req.intent}".`,
      itens: [],
      somenteLeitura: true,
      exigeConfirmacaoHumana: true,
      origemDados: 'ficticio_deterministico_v51',
      auditTimestampUtc,
    };
  }

  // 4. Isolamento multitenant: somente retorna dados pertencentes à `clinicaId` autenticada
  const dados = DATASET_FICTICIO_POR_CLINICA[req.session.clinicaId];
  if (!dados) {
    return {
      ok: true,
      httpStatus: 200,
      codigo: 'OK',
      intent: req.intent,
      titulo: 'Sem dados fictícios para esta clínica isolada',
      resumo: `Isolamento multitenant confirmado: zero dados de outras clínicas expostos para ${req.session.clinicaId}.`,
      itens: [],
      somenteLeitura: true,
      exigeConfirmacaoHumana: true,
      origemDados: 'ficticio_deterministico_v51',
      auditTimestampUtc,
    };
  }

  const dataHoje = hojeIsoMaceio();

  switch (req.intent) {
    case 'resumo_agenda':
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: `Resumo da Agenda (${dataHoje} — America/Maceio)`,
        resumo: `${dados.agendaHoje.length} atendimentos fictícios programados para hoje.`,
        itens: dados.agendaHoje.map((a) => ({
          label: `${a.hora} — ${a.paciente}`,
          detalhe: a.procedimento,
          tag: a.status,
        })),
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };

    case 'pendencias_administrativas':
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: 'Pendências Administrativas Prioritárias',
        resumo: `${dados.pendencias.length} pendências identificadas para acompanhamento humano.`,
        itens: dados.pendencias.map((p) => ({
          label: `[${p.tipo}] ${p.paciente}`,
          detalhe: p.detalhe,
          tag: `Prioridade ${p.prioridade}`,
        })),
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };

    case 'orcamentos_pendentes':
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: 'Orçamentos Aguardando Aprovação',
        resumo: `${dados.orcamentosAbertos.length} orçamentos fictícios aguardando retorno do paciente.`,
        itens: dados.orcamentosAbertos.map((o) => ({
          label: `${o.codigo} — ${o.paciente}`,
          detalhe: `Enviado há ${o.dias} dia(s) • Acompanhamento sugerido via WhatsApp`,
          destaque: o.valor,
        })),
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };

    case 'contratos_pendentes':
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: 'Contratos Aguardando Assinatura',
        resumo: `${dados.contratosPendentes.length} contrato(s) pendente(s) de assinatura digital.`,
        itens: dados.contratosPendentes.map((c) => ({
          label: `${c.codigo} — ${c.paciente}`,
          detalhe: c.status,
          destaque: c.valor,
        })),
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };

    case 'recebimentos_pendentes':
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: 'Recebimentos Pendentes e Parcelas Vencidas',
        resumo: `${dados.recebimentosPendentes.length} parcela(s) fictícia(s) em aberto.`,
        itens: dados.recebimentosPendentes.map((r) => ({
          label: r.paciente,
          detalhe: `Vencimento: ${r.vencimento}`,
          destaque: r.valor,
          tag: r.status,
        })),
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };

    case 'pacientes_retorno':
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: 'Pacientes que Precisam de Retorno / Manutenção',
        resumo: `${dados.retornos.length} paciente(s) elegíveis para contato de retorno preventivo.`,
        itens: dados.retornos.map((r) => ({
          label: r.paciente,
          detalhe: `${r.tratamento} • Última sessão: ${r.ultimaSessao} • ${r.acao}`,
        })),
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };

    case 'indicadores_financeiros':
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: 'Indicadores Financeiros Estratégicos (Restrito à Gestão)',
        resumo: 'Painel determinístico consolidado sobre os lançamentos fictícios do período.',
        itens: [
          { label: 'Receita Realizada no Mês', detalhe: 'Valores efetivamente liquidados', destaque: dados.financeiro.receitaMes },
          { label: 'A Receber (próximos 30 dias)', detalhe: 'Parcelas e recebíveis agendados', destaque: dados.financeiro.aReceber30d },
          { label: 'Ticket Médio por Plano', detalhe: 'Contratos fechados no mês', destaque: dados.financeiro.ticketMedio },
          { label: 'Taxa de Conversão de Orçamentos', detalhe: 'Propostas aprovadas / enviadas', destaque: dados.financeiro.taxaConversao },
          { label: 'Hora Clínica Estimada', detalhe: 'Receita líquida / horas atendidas', destaque: dados.financeiro.horaClinicaEstimada },
        ],
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };

    case 'organizar_texto_clinico': {
      const organizado = organizarTextoClinicoDeterministico(
        req.textoLivre ||
          'Paciente relata desejo de harmonização do sorriso. Realizado polimento de lentes em resina nos elementos 13 ao 23 com isolamento relativo. Sem intercorrências. Orientada manutenção em 6 meses.'
      );
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: 'Organização Estruturada de Texto Clínico (Revisão Obrigatória)',
        resumo: 'Texto organizado localmente sem envio externo e sem criação de diagnóstico ou prescrição.',
        itens: [
          { label: 'Modo de Processamento', detalhe: '100% determinístico local (zero API externa de IA)' },
          { label: 'Revisão Humana', detalhe: 'Obrigatória antes de salvar no prontuário' },
        ],
        textoGerado: organizado,
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };
    }

    case 'preparar_mensagem': {
      const chave: ChaveMensagemWhatsapp = req.mensagemChave || 'agenda_lembrete_1d';
      const msg = renderizarMensagemWhatsappCentral(chave, {
        nome_paciente: req.pacienteNomeFicticio || 'Alice Fictícia',
        profissional: 'Dra. Rosângela',
        procedimento: 'Avaliação Estética',
        data: dataHoje,
        horario: '09:00',
      });
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: req.intent,
        titulo: 'Minuta de Mensagem WhatsApp (Envio Manual Obrigatório)',
        resumo: `Mensagem preparada a partir da biblioteca oficial (${chave}). Nenhum disparo automático é realizado.`,
        itens: [{ label: 'Modelo Utilizado', detalhe: chave, tag: 'Somente rascunho' }],
        textoGerado: msg,
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };
    }

    case 'resumo_diario':
    default: {
      const podeVerFinanceiro = PERMISSOES_POR_INTENT.indicadores_financeiros.includes(req.session.role);
      const itens = [
        { label: 'Agenda Hoje', detalhe: `${dados.agendaHoje.length} consultas agendadas`, tag: 'Operacional' },
        { label: 'Pendências Administrativas', detalhe: `${dados.pendencias.length} itens requerem atenção`, tag: 'Ação humana' },
        { label: 'Orçamentos em Aberto', detalhe: `${dados.orcamentosAbertos.length} propostas aguardando aprovação`, tag: 'Comercial' },
        { label: 'Contratos Pendentes', detalhe: `${dados.contratosPendentes.length} contrato(s) aguardando assinatura`, tag: 'Formalização' },
        { label: 'Retornos Preventivos', detalhe: `${dados.retornos.length} paciente(s) para contato de retorno`, tag: 'Relacionamento' },
      ];
      if (podeVerFinanceiro) {
        itens.push({
          label: 'Visão Financeira (Perfil Gestão)',
          detalhe: `Realizado ${dados.financeiro.receitaMes} • A receber 30d: ${dados.financeiro.aReceber30d}`,
          tag: 'Restrito Admin',
        });
      }
      return {
        ok: true,
        httpStatus: 200,
        codigo: 'OK',
        intent: 'resumo_diario',
        titulo: `Resumo Diário da Clínica (${dataHoje})`,
        resumo: podeVerFinanceiro
          ? 'Visão executiva completa (perfil Gestão) — dados 100% fictícios.'
          : 'Visão operacional da recepção (indicadores financeiros restritos omitidos pelo backend RBAC).',
        itens,
        somenteLeitura: true,
        exigeConfirmacaoHumana: true,
        origemDados: 'ficticio_deterministico_v51',
        auditTimestampUtc,
      };
    }
  }
}
