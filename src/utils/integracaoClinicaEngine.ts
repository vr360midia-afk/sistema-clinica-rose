/**
 * V4.5.0 — MOTOR DE INTEGRAÇÃO CLÍNICA, PROGRESSO OBJETIVO, PLANOS MÚLTIPLOS,
 * PENDÊNCIAS CLÍNICAS E AUDITORIA HISTÓRICA CONTROLADA
 *
 * Princípios fundamentais:
 * - Progresso clínico é 100% independente do pagamento financeiro.
 * - Nunca exibe percentual fictício quando não há denominador objetivo.
 * - Nunca mistura procedimentos de planos/contratos diferentes.
 * - Nunca marca procedimentos como realizados só por aprovação, contrato ou pagamento.
 * - Auditoria histórica é estritamente somente leitura / conferência controlada.
 */

import type {
  EtapaProcedimento,
  ProcedimentoTratamento,
  StatusProcedimentoTratamento,
  TipoValorProcedimento,
} from '@/types/tratamento';

export interface ProgressoProcedimentoCalculado {
  /** Percentual objetivo (0–100) ou null quando não existe denominador objetivo (ex.: apenas sessões avulsas) */
  percentualObjetivo: number | null;
  resumoTexto: string;
  baseCalculo: 'etapas' | 'quantidade' | 'elementos' | 'sessoes' | 'status';
  etapasTotal: number;
  etapasConcluidas: number;
  sessoesRealizadas: number;
  quantidadePrevista: number;
  quantidadeRealizada: number;
  quantidadeRestante: number;
}

export function calcularProgressoProcedimento(proc: ProcedimentoTratamento): ProgressoProcedimentoCalculado {
  const etapas = Array.isArray(proc.etapas)
    ? proc.etapas.filter((e) => e.status !== 'cancelada')
    : [];
  const sessoes = Array.isArray(proc.sessoes) ? proc.sessoes : [];
  const sessoesRealizadas = sessoes.filter(
    (s) => s.status === 'realizada' || s.status === 'aguardando_confirmacao' || s.status === 'confirmada'
  ).length;

  const qtdPrev = Math.max(Number(proc.quantidade || 1), 1);
  const qtdReal = Math.max(0, Math.min(Number(proc.quantidade_realizada || 0), qtdPrev));
  const qtdRest = Math.max(0, qtdPrev - qtdReal);

  if (proc.status === 'concluido') {
    return {
      percentualObjetivo: 100,
      resumoTexto:
        etapas.length > 0
          ? `${etapas.length} de ${etapas.length} etapas concluídas`
          : sessoesRealizadas > 0
          ? `Concluído (${sessoesRealizadas} ${sessoesRealizadas === 1 ? 'sessão' : 'sessões'})`
          : 'Concluído',
      baseCalculo: etapas.length > 0 ? 'etapas' : 'status',
      etapasTotal: etapas.length,
      etapasConcluidas: etapas.length,
      sessoesRealizadas,
      quantidadePrevista: qtdPrev,
      quantidadeRealizada: qtdPrev,
      quantidadeRestante: 0,
    };
  }

  // 1) Base objetiva prioritária: etapas personalizadas
  if (etapas.length > 0) {
    const concluidas = etapas.filter((e) => e.status === 'concluida').length;
    const pct = Math.round((concluidas / etapas.length) * 100);
    return {
      percentualObjetivo: pct,
      resumoTexto: `${concluidas} de ${etapas.length} etapas concluídas`,
      baseCalculo: 'etapas',
      etapasTotal: etapas.length,
      etapasConcluidas: concluidas,
      sessoesRealizadas,
      quantidadePrevista: qtdPrev,
      quantidadeRealizada: qtdReal,
      quantidadeRestante: qtdRest,
    };
  }

  // 2) Base objetiva por quantidade contratada (> 1)
  if (qtdPrev > 1) {
    const pct = Math.round((qtdReal / qtdPrev) * 100);
    return {
      percentualObjetivo: pct,
      resumoTexto: `${qtdReal} de ${qtdPrev} realizados`,
      baseCalculo: 'quantidade',
      etapasTotal: 0,
      etapasConcluidas: 0,
      sessoesRealizadas,
      quantidadePrevista: qtdPrev,
      quantidadeRealizada: qtdReal,
      quantidadeRestante: qtdRest,
    };
  }

  // 3) Base objetiva por elementos dentários (> 1) quando registrados nas sessões
  const elemsPrev = Array.isArray(proc.elementos_dentarios) ? proc.elementos_dentarios : [];
  if (elemsPrev.length > 1) {
    const elemsTratados = new Set<string>();
    for (const s of sessoes) {
      if (s.status === 'realizada' || s.status === 'aguardando_confirmacao' || s.status === 'confirmada') {
        for (const el of s.elementos_dentarios || []) {
          if (elemsPrev.includes(el)) elemsTratados.add(el);
        }
      }
    }
    const pct = Math.round((elemsTratados.size / elemsPrev.length) * 100);
    return {
      percentualObjetivo: pct,
      resumoTexto: `${elemsTratados.size} de ${elemsPrev.length} elementos tratados`,
      baseCalculo: 'elementos',
      etapasTotal: 0,
      etapasConcluidas: 0,
      sessoesRealizadas,
      quantidadePrevista: elemsPrev.length,
      quantidadeRealizada: elemsTratados.size,
      quantidadeRestante: Math.max(0, elemsPrev.length - elemsTratados.size),
    };
  }

  // 4) Apenas contagem de sessões (SEM percentual fictício!)
  if (sessoesRealizadas > 0) {
    return {
      percentualObjetivo: null,
      resumoTexto: `${sessoesRealizadas} ${sessoesRealizadas === 1 ? 'sessão realizada' : 'sessões realizadas'}`,
      baseCalculo: 'sessoes',
      etapasTotal: 0,
      etapasConcluidas: 0,
      sessoesRealizadas,
      quantidadePrevista: qtdPrev,
      quantidadeRealizada: qtdReal,
      quantidadeRestante: qtdRest,
    };
  }

  return {
    percentualObjetivo: null,
    resumoTexto: proc.status === 'pre_existente' ? 'Condição pré-existente' : 'Aguardando início clínico',
    baseCalculo: 'status',
    etapasTotal: 0,
    etapasConcluidas: 0,
    sessoesRealizadas: 0,
    quantidadePrevista: qtdPrev,
    quantidadeRealizada: qtdReal,
    quantidadeRestante: qtdRest,
  };
}

export interface PlanoTratamentoAgrupado {
  chavePlano: string;
  orcamentoId: string | null;
  contratoId: string | null;
  titulo: string;
  statusPlano: 'ativo' | 'concluido' | 'suspenso' | 'avulso';
  dataAprovacao?: string | null;
  procedimentos: ProcedimentoTratamento[];
  totalProcedimentos: number;
  procedimentosConcluidos: number;
  sessoesRealizadas: number;
  temDivergenciaContrato: boolean;
}

/**
 * Agrupa múltiplos planos de tratamento separadamente (Seção 7),
 * nunca misturando procedimentos de contratos distintos nem somando quantidades entre planos.
 */
export function agruparPorPlanosDeTratamento(
  procedimentos: ProcedimentoTratamento[],
  orcamentos: Array<{ id: string; titulo?: string; status?: string; contratoId?: string; contrato_id?: string; aprovado_em?: string }> = []
): PlanoTratamentoAgrupado[] {
  const mapaOrc = new Map(orcamentos.map((o) => [o.id, o]));
  const grupos = new Map<string, ProcedimentoTratamento[]>();

  for (const p of procedimentos || []) {
    const chave = p.orcamento_id ? `orc:${p.orcamento_id}` : 'avulso';
    const arr = grupos.get(chave) || [];
    arr.push(p);
    grupos.set(chave, arr);
  }

  const planos: PlanoTratamentoAgrupado[] = [];
  for (const [chave, lista] of grupos.entries()) {
    const orcId = chave.startsWith('orc:') ? chave.slice(4) : null;
    const orc = orcId ? mapaOrc.get(orcId) : null;
    const ativosValidos = lista.filter((p) => p.status !== 'cancelado' && p.status !== 'pre_existente');
    const concluidos = ativosValidos.filter((p) => p.status === 'concluido').length;
    const suspensos = ativosValidos.filter((p) => p.status === 'suspenso' || p.status === 'pausado').length;
    const sessoesRealizadas = lista.reduce(
      (acc, p) =>
        acc +
        (p.sessoes || []).filter(
          (s) => s.status === 'realizada' || s.status === 'aguardando_confirmacao' || s.status === 'confirmada'
        ).length,
      0
    );

    let statusPlano: PlanoTratamentoAgrupado['statusPlano'] = 'ativo';
    if (!orcId) {
      statusPlano = 'avulso';
    } else if (ativosValidos.length > 0 && concluidos === ativosValidos.length) {
      statusPlano = 'concluido';
    } else if (ativosValidos.length > 0 && suspensos === ativosValidos.length) {
      statusPlano = 'suspenso';
    }

    const titulo = orcId
      ? lista[0]?.plano_titulo || orc?.titulo || `Plano de Tratamento #${orcId.slice(0, 8).toUpperCase()}`
      : 'Acompanhamento Clínico (Sem Orçamento Vinculado)';

    planos.push({
      chavePlano: chave,
      orcamentoId: orcId,
      contratoId: lista.find((p) => p.contrato_id)?.contrato_id || orc?.contratoId || orc?.contrato_id || null,
      titulo,
      statusPlano,
      dataAprovacao: lista.find((p) => p.data_aprovacao)?.data_aprovacao || orc?.aprovado_em || null,
      procedimentos: lista,
      totalProcedimentos: ativosValidos.length,
      procedimentosConcluidos: concluidos,
      sessoesRealizadas,
      temDivergenciaContrato: lista.some((p) => Boolean(p.divergencia_contrato && !p.divergencia_contrato.revisado)),
    });
  }

  return planos.sort((a, b) => {
    if (a.statusPlano === 'ativo' && b.statusPlano !== 'ativo') return -1;
    if (b.statusPlano === 'ativo' && a.statusPlano !== 'ativo') return 1;
    if (a.statusPlano === 'avulso' && b.statusPlano !== 'avulso') return 1;
    return 0;
  });
}

export const LABELS_TIPO_VALOR: Record<TipoValorProcedimento, string> = {
  nao_informado: 'Valor não informado',
  gratuito: 'Sem cobrança / cortesia',
  contratado: 'Contratado',
  adicional_cobrado: 'Adicional com cobrança',
  incluido_tratamento: 'Incluído no tratamento',
};

export const LABELS_STATUS_PROCEDIMENTO: Record<StatusProcedimentoTratamento, string> = {
  nao_iniciado: 'A realizar',
  em_tratamento: 'Iniciado',
  parcialmente_realizado: 'Parcialmente realizado',
  pausado: 'Pausado',
  suspenso: 'Suspenso',
  concluido: 'Realizado',
  cancelado: 'Cancelado',
  pre_existente: 'Pré-existente',
};

export const LABELS_STATUS_ASSINATURA_DOC: Record<string, string> = {
  atendimento_registrado: 'Atendimento registrado',
  documento_nao_emitido: 'Documento não emitido',
  assinatura_profissional_pendente: 'Assinatura profissional pendente',
  assinatura_paciente_pendente: 'Aguardando assinatura do paciente',
  concluido: 'Assinaturas concluídas',
  recusa_registrada: 'Recusa de assinatura',
  retificado: 'Documento retificado',
  substituido: 'Documento substituído',
};

/**
 * Exemplos ilustrativos opcionais de etapas (NÃO são protocolos obrigatórios — Seção 8)
 */
export const SUGESTOES_ETAPAS_ILUSTRATIVAS: Record<string, Array<{ titulo: string; descricao: string }>> = {
  lentes_resina: [
    { titulo: '1. Avaliação e planejamento', descricao: 'Registro fotográfico, análise estética e seleção de cor' },
    { titulo: '2. Preparação e adequação', descricao: 'Adequação do meio bucal e preparo conservador quando indicado' },
    { titulo: '3. Confecção das lentes', descricao: 'Estratificação em resina composta' },
    { titulo: '4. Acabamento e polimento', descricao: 'Ajuste oclusal, textura e brilho final' },
    { titulo: '5. Revisão e acompanhamento', descricao: 'Conferência clínica e orientações de manutenção' },
  ],
  implante_dentario: [
    { titulo: '1. Planejamento cirúrgico', descricao: 'Análise tomográfica e definição protética' },
    { titulo: '2. Etapa cirúrgica', descricao: 'Instalação do implante (e enxerto quando indicado)' },
    { titulo: '3. Remoção de sutura e acompanhamento', descricao: 'Controle pós-operatório da cicatrização' },
    { titulo: '4. Reabertura e moldagem / escaneamento', descricao: 'Confecção da prótese sobre implante' },
    { titulo: '5. Instalação da prótese e revisão', descricao: 'Ajuste oclusal e manutenção' },
  ],
};

export interface PendenciaClinicaResumo {
  id: string;
  categoria:
    | 'procedimento_pendente'
    | 'etapa_andamento'
    | 'sessao_prevista'
    | 'consentimento_necessario'
    | 'assinatura_pendente'
    | 'orientacao_pendente'
    | 'retorno'
    | 'manutencao'
    | 'sincronizacao_pendente';
  titulo: string;
  quantidade: number;
  severidade: 'info' | 'atencao';
  abaDestino: string;
}

/**
 * Central de Pendências Clínicas compacta da ficha do paciente (Seção 24)
 */
export function calcularPendenciasClinicasPaciente(params: {
  procedimentos: ProcedimentoTratamento[];
  orcamentosAprovados: Array<{ id: string; titulo?: string }>;
  documentosCentral: Array<{ status: string; grupo: string; dataRetorno?: string | null }>;
  prontuarios: Array<{ id: string; procedimentosRealizados?: string[]; data?: Date | string; restauracoesPreexistentes?: any }>;
  consultasFuturas: Array<{ id: string; status?: string; data?: Date | string }>;
}): PendenciaClinicaResumo[] {
  const lista: PendenciaClinicaResumo[] = [];
  const procs = params.procedimentos || [];

  // Orçamentos aprovados ainda sem vínculo na Ficha Clínica (pendência recuperável!)
  const orcsNaFicha = new Set(procs.map((p) => p.orcamento_id).filter(Boolean));
  const orcsSemSync = (params.orcamentosAprovados || []).filter((o) => !orcsNaFicha.has(o.id));
  if (orcsSemSync.length > 0) {
    lista.push({
      id: 'pend_sync_orc',
      categoria: 'sincronizacao_pendente',
      titulo: 'Orçamento(s) aprovado(s) aguardando sincronização na Ficha Clínica',
      quantidade: orcsSemSync.length,
      severidade: 'atencao',
      abaDestino: 'tratamentos',
    });
  }

  const procsPendentes = procs.filter(
    (p) => p.status === 'nao_iniciado' || p.status === 'em_tratamento' || p.status === 'parcialmente_realizado'
  );
  if (procsPendentes.length > 0) {
    lista.push({
      id: 'pend_procs',
      categoria: 'procedimento_pendente',
      titulo: 'Procedimentos em andamento / pendentes',
      quantidade: procsPendentes.length,
      severidade: 'info',
      abaDestino: 'tratamentos',
    });
  }

  const etapasAndamento = procs.reduce(
    (acc, p) => acc + (p.etapas || []).filter((e) => e.status === 'em_andamento' || e.status === 'parcial').length,
    0
  );
  if (etapasAndamento > 0) {
    lista.push({
      id: 'pend_etapas',
      categoria: 'etapa_andamento',
      titulo: 'Etapas em andamento',
      quantidade: etapasAndamento,
      severidade: 'info',
      abaDestino: 'tratamentos',
    });
  }

  const assinaturasPendentes = (params.documentosCentral || []).filter(
    (d) => d.status === 'assinatura_paciente_pendente' || d.status === 'assinatura_profissional_pendente'
  );
  if (assinaturasPendentes.length > 0) {
    lista.push({
      id: 'pend_assinaturas',
      categoria: 'assinatura_pendente',
      titulo: 'Assinaturas clínicas pendentes',
      quantidade: assinaturasPendentes.length,
      severidade: 'atencao',
      abaDestino: 'central_clinica',
    });
  }

  // Consentimentos prévios necessários (há procedimentos não iniciados sem TCLE concluído)
  const temTcleConcluido = (params.documentosCentral || []).some(
    (d) => d.grupo === 'consentimento_previo' && d.status === 'concluido'
  );
  const temProcsNaoIniciados = procs.some((p) => p.status === 'nao_iniciado');
  if (temProcsNaoIniciados && !temTcleConcluido) {
    lista.push({
      id: 'pend_tcle',
      categoria: 'consentimento_necessario',
      titulo: 'Verificar consentimento prévio (TCLE) antes do início',
      quantidade: 1,
      severidade: 'atencao',
      abaDestino: 'central_clinica',
    });
  }

  // Manutenções semestrais previstas
  const manutencoes = (params.prontuarios || []).filter(
    (pr) => Boolean(pr.restauracoesPreexistentes?.dataProximaManutencaoSemestral)
  );
  if (manutencoes.length > 0) {
    lista.push({
      id: 'pend_manutencao',
      categoria: 'manutencao',
      titulo: 'Manutenções preventivas programadas',
      quantidade: manutencoes.length,
      severidade: 'info',
      abaDestino: 'tratamentos',
    });
  }

  const retornosAgendados = (params.consultasFuturas || []).filter(
    (c) => c.status !== 'cancelado' && c.status !== 'realizado'
  );
  if (retornosAgendados.length > 0) {
    lista.push({
      id: 'pend_retornos',
      categoria: 'retorno',
      titulo: 'Consultas / retornos previstos',
      quantidade: retornosAgendados.length,
      severidade: 'info',
      abaDestino: 'records',
    });
  }

  return lista;
}

export interface ItemAuditoriaHistoricaOrcamento {
  orcamentoId: string;
  pacienteId: string;
  pacienteNome: string;
  orcamentoTitulo: string;
  contratoId: string | null;
  itensContratados: Array<{ index: number; nome: string; quantidade: number; valor: number }>;
  itensJaVinculadosNaFicha: number;
  itensPendentesVinculo: number;
  possiveisDuplicidades: string[];
  divergencias: string[];
  statusHistoricoSugerido: 'situacao_a_revisar' | 'ja_vinculado';
}

/**
 * Ferramenta de conferência controlada (somente leitura) para orçamentos aprovados históricos (Seção 25).
 * Nunca presume que procedimentos antigos foram realizados ou permanecem pendentes sem evidência clínica.
 */
export function gerarPreviaConferenciaHistorica(params: {
  orcamentosAprovados: Array<{
    id: string;
    pacienteId: string;
    pacienteNome?: string;
    titulo?: string;
    contratoId?: string | null;
    total?: number;
    itens?: Array<{ nome: string; quantidade?: number; valor?: number }>;
  }>;
  tratamentosExistentes: ProcedimentoTratamento[];
}): ItemAuditoriaHistoricaOrcamento[] {
  return (params.orcamentosAprovados || []).map((orc) => {
    const itensValidos = (orc.itens || [])
      .map((it, i) => ({
        index: i + 1,
        nome: String(it.nome || '').trim(),
        quantidade: Number(it.quantidade || 1),
        valor: Number(it.valor || 0),
      }))
      .filter(
        (it) =>
          it.nome &&
          it.valor >= 0 &&
          !/^(taxa|juros|acr[eé]scimo|desconto|maquininha|parcelamento|ajuste\s+financeiro)/i.test(it.nome)
      );

    const vinculados = (params.tratamentosExistentes || []).filter((t) => t.orcamento_id === orc.id);
    const outrosDoPaciente = (params.tratamentosExistentes || []).filter(
      (t) => t.paciente_id === orc.pacienteId && t.orcamento_id !== orc.id
    );

    const possiveisDuplicidades: string[] = [];
    for (const it of itensValidos) {
      const similar = outrosDoPaciente.find(
        (t) => t.procedimento_nome.toLowerCase().trim() === it.nome.toLowerCase().trim()
      );
      if (similar) {
        possiveisDuplicidades.push(`"${it.nome}" já existe em outro plano/registro do paciente (verificar se é tratamento distinto).`);
      }
    }

    const pendentes = Math.max(0, itensValidos.length - vinculados.length);
    return {
      orcamentoId: orc.id,
      pacienteId: orc.pacienteId,
      pacienteNome: orc.pacienteNome || 'Paciente',
      orcamentoTitulo: orc.titulo || `Orçamento #${orc.id.slice(0, 8).toUpperCase()}`,
      contratoId: orc.contratoId || null,
      itensContratados: itensValidos,
      itensJaVinculadosNaFicha: vinculados.length,
      itensPendentesVinculo: pendentes,
      possiveisDuplicidades,
      divergencias: vinculados.filter((v) => Boolean(v.divergencia_contrato)).map(() => 'Divergência de valor entre orçamento e contrato'),
      statusHistoricoSugerido: pendentes === 0 ? 'ja_vinculado' : 'situacao_a_revisar',
    };
  });
}

/**
 * Helper de segurança: cria uma etapa com ID único e status inicial pendente
 */
export function criarNovaEtapaPadrao(ordem: number, titulo: string, descricao = ''): EtapaProcedimento {
  return {
    id: `etapa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ordem,
    titulo: titulo.trim(),
    descricao: descricao.trim() || undefined,
    quantidade_prevista: 1,
    quantidade_realizada: 0,
    elementos_dentarios: [],
    status: 'pendente',
    formalizada: false,
    sessoes_ids: [],
    documento_assinatura_id: null,
  };
}
