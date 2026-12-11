/**
 * Motor Puro da V4.6.0 — Central Inteligente de Atendimento do Dia
 *
 * Regras de governança clínica:
 * - Nunca infere dados clínicos ausentes (exibe exatamente o que foi registrado).
 * - Diferencia explicitamente informações fornecidas pelo paciente (anamnese)
 *   de informações registradas/confirmadas pela profissional (prontuário/tratamentos).
 * - Encerrar o atendimento do dia NUNCA marca um tratamento como concluído automaticamente.
 * - Nenhuma ação clínica aqui gera cobrança ou orçamento duplicado.
 */

export type StatusAtendimentoDia =
  | 'aguardando'
  | 'em_atendimento'
  | 'confirmado'
  | 'agendado'
  | 'atrasado'
  | 'concluido'
  | 'ausente'
  | 'cancelado';

export interface ItemPainelDia {
  consultaId: string;
  consulta: any;
  paciente: any | null;
  pacienteId: string;
  pacienteNome: string;
  hora: string;
  horaFim: string;
  duracaoMin: number;
  procedimento: string;
  statusOriginal: string;
  confirmacaoStatus: string;
  statusDia: StatusAtendimentoDia;
  atrasoMinutos: number;
  pendenciasRelevantes: string[];
  temTratamentoVinculado: boolean;
}

export interface IntervaloDisponivel {
  inicio: string;
  fim: string;
  duracaoMin: number;
}

export interface PainelDiarioResumo {
  dataIso: string;
  itens: ItemPainelDia[];
  indicadores: {
    previstos: number;
    realizados: number;
    pendentes: number;
    aguardando: number;
    emAtendimento: number;
    atrasos: number;
    ausencias: number;
    cancelados: number;
  };
  proximoPaciente: ItemPainelDia | null;
  intervalosDisponiveis: IntervaloDisponivel[];
}

export interface ContextoClinicoPacienteDia {
  informadoPaciente: {
    possuiAnamnese: boolean;
    dataAnamnese: string | null;
    alergias: string | null;
    medicamentos: string | null;
    condicoesSaude: string[];
    queixaPrincipal: string | null;
  };
  confirmadoProfissional: {
    alertasRegistrados: string[];
    ultimaEvolucao: { data: string; texto: string; profissional?: string } | null;
    totalEvolucoes: number;
    tratamentosAtivos: number;
    sessoesRealizadasTotal: number;
    sessoesPendentesTotal: number;
    documentosPendentesAssinatura: number;
    fotosAnterioresQtd: number;
  };
  financeiroDiscreto: {
    rotulo: string;
    totalContratado: number;
    totalRecebido: number;
    saldoPendente: number;
    temVencidas: boolean;
  };
}

export interface ItemChecklistEncerramento {
  id: string;
  label: string;
  concluido: boolean;
  aplicavel: boolean;
  detalhe: string;
}

export interface RascunhoAtendimentoDia {
  consultaId: string;
  pacienteId: string;
  notasRapidas: string;
  intercorrencias: string;
  justificativaPendencias: string;
  atualizadoEm: string;
  versao?: number;
  dispositivoOrigem?: string;
}

export function horaParaMinutos(hhmm?: string | null): number {
  const m = String(hhmm || '09:00').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 540;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutosParaHora(min: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function extrairDataIsoConsulta(raw: any): string {
  if (!raw) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(raw);
  const m = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dt = new Date(str);
  if (isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function construirPainelDiario(params: {
  dataIso: string;
  consultas: any[];
  pacientes: any[];
  anamneses: any[];
  documentosCentrais?: any[];
  agora?: Date;
  horarioInicioClinicaMin?: number;
  horarioFimClinicaMin?: number;
}): PainelDiarioResumo {
  const agora = params.agora || new Date();
  const hojeIso = extrairDataIsoConsulta(agora);
  const ehHoje = params.dataIso === hojeIso;
  const agoraMin = agora.getHours() * 60 + agora.getMinutes();

  const pacientesMap = new Map<string, any>();
  (params.pacientes || []).forEach((p) => {
    if (p?.id) pacientesMap.set(p.id, p);
  });

  const anamnesesPorPac = new Set<string>();
  (params.anamneses || []).forEach((a) => {
    const pid = a?.pacienteId || a?.paciente_id;
    if (pid) anamnesesPorPac.add(pid);
  });

  const docsPendentesPorPac = new Map<string, number>();
  (params.documentosCentrais || []).forEach((d) => {
    const pid = d?.pacienteId || d?.paciente_id;
    if (pid && (d?.status === 'assinatura_paciente_pendente' || d?.status === 'aguardando_assinatura')) {
      docsPendentesPorPac.set(pid, (docsPendentesPorPac.get(pid) || 0) + 1);
    }
  });

  const consultasDia = (params.consultas || [])
    .filter((c) => extrairDataIsoConsulta(c?.data) === params.dataIso)
    .sort((a, b) => horaParaMinutos(a?.hora || a?.time) - horaParaMinutos(b?.hora || b?.time));

  const itens: ItemPainelDia[] = consultasDia.map((c) => {
    const pid = c?.pacienteId || c?.paciente_id || '';
    const pac = pid ? pacientesMap.get(pid) || null : null;
    const hora = String(c?.hora || c?.time || '09:00').slice(0, 5);
    const dur = Math.max(15, Number(c?.duracao ?? c?.duration ?? 60) || 60);
    const iniMin = horaParaMinutos(hora);
    const fimMin = iniMin + dur;
    const st = String(c?.status || 'agendado').toLowerCase();
    const conf = String(c?.confirmacaoStatus || c?.confirmacao_status || '').toLowerCase();

    let statusDia: StatusAtendimentoDia = 'agendado';
    let atrasoMinutos = 0;

    if (st === 'cancelado') {
      statusDia = 'cancelado';
    } else if (st === 'faltou' || st === 'ausente' || st === 'nao_compareceu') {
      statusDia = 'ausente';
    } else if (st === 'concluido' || st === 'realizado' || st === 'finalizado') {
      statusDia = 'concluido';
    } else if (st === 'em_atendimento' || st === 'em_andamento') {
      statusDia = 'em_atendimento';
    } else if (st === 'aguardando' || st === 'chegou') {
      statusDia = 'aguardando';
    } else if (ehHoje && agoraMin > iniMin + 10) {
      statusDia = 'atrasado';
      atrasoMinutos = agoraMin - iniMin;
    } else if (st === 'confirmado' || conf === 'confirmado') {
      statusDia = 'confirmado';
    } else {
      statusDia = 'agendado';
    }

    const pendencias: string[] = [];
    if (pid && !anamnesesPorPac.has(pid)) {
      pendencias.push('Sem anamnese registrada');
    }
    const qtdDocsPend = pid ? docsPendentesPorPac.get(pid) || 0 : 0;
    if (qtdDocsPend > 0) {
      pendencias.push(`${qtdDocsPend} doc(s) aguardando assinatura`);
    }
    if (statusDia === 'agendado' && conf !== 'confirmado') {
      pendencias.push('Confirmação pendente');
    }

    return {
      consultaId: c.id,
      consulta: c,
      paciente: pac,
      pacienteId: pid,
      pacienteNome: pac?.nome || c?.pacienteNome || c?.paciente_nome || 'Paciente não identificado',
      hora,
      horaFim: minutosParaHora(fimMin),
      duracaoMin: dur,
      procedimento: c?.procedimento || c?.procedure || 'Consulta odontológica',
      statusOriginal: st,
      confirmacaoStatus: conf,
      statusDia,
      atrasoMinutos,
      pendenciasRelevantes: pendencias,
      temTratamentoVinculado: Boolean(
        c?.tratamentoProcedimentoId ||
          c?.tratamento_procedimento_id ||
          String(c?.observacoes || '').includes('[V450_PROCS:')
      ),
    };
  });

  const previstos = itens.filter((i) => i.statusDia !== 'cancelado').length;
  const realizados = itens.filter((i) => i.statusDia === 'concluido').length;
  const aguardando = itens.filter((i) => i.statusDia === 'aguardando').length;
  const emAtendimento = itens.filter((i) => i.statusDia === 'em_atendimento').length;
  const atrasos = itens.filter((i) => i.statusDia === 'atrasado').length;
  const ausencias = itens.filter((i) => i.statusDia === 'ausente').length;
  const cancelados = itens.filter((i) => i.statusDia === 'cancelado').length;
  const pendentes = itens.filter((i) =>
    ['agendado', 'confirmado', 'aguardando', 'atrasado', 'em_atendimento'].includes(i.statusDia)
  ).length;

  const proximoPaciente =
    itens.find((i) => i.statusDia === 'aguardando') ||
    itens.find((i) => i.statusDia === 'atrasado') ||
    itens.find((i) => ['confirmado', 'agendado'].includes(i.statusDia)) ||
    null;

  // Calcula intervalos disponíveis (>= 30 min) dentro da janela clínica (padrão 08:00 às 19:00)
  const inicioDia = params.horarioInicioClinicaMin ?? 8 * 60;
  const fimDia = params.horarioFimClinicaMin ?? 19 * 60;
  const ocupados = itens
    .filter((i) => !['cancelado', 'ausente'].includes(i.statusDia))
    .map((i) => ({ ini: horaParaMinutos(i.hora), fim: horaParaMinutos(i.hora) + i.duracaoMin }))
    .sort((a, b) => a.ini - b.ini);

  const intervalosDisponiveis: IntervaloDisponivel[] = [];
  let cursor = inicioDia;
  for (const bloco of ocupados) {
    if (bloco.ini > cursor && bloco.ini - cursor >= 30) {
      intervalosDisponiveis.push({
        inicio: minutosParaHora(cursor),
        fim: minutosParaHora(bloco.ini),
        duracaoMin: bloco.ini - cursor,
      });
    }
    if (bloco.fim > cursor) cursor = bloco.fim;
  }
  if (fimDia - cursor >= 30) {
    intervalosDisponiveis.push({
      inicio: minutosParaHora(cursor),
      fim: minutosParaHora(fimDia),
      duracaoMin: fimDia - cursor,
    });
  }

  return {
    dataIso: params.dataIso,
    itens,
    indicadores: {
      previstos,
      realizados,
      pendentes,
      aguardando,
      emAtendimento,
      atrasos,
      ausencias,
      cancelados,
    },
    proximoPaciente,
    intervalosDisponiveis,
  };
}

export function extrairContextoClinicoPaciente(params: {
  paciente: any;
  anamneses: any[];
  prontuarios: any[];
  tratamentos: any[];
  documentosCentrais: any[];
  documentosPaciente: any[];
  transacoes: any[];
  orcamentos: any[];
}): ContextoClinicoPacienteDia {
  const pid = params.paciente?.id;
  const anamList = (params.anamneses || [])
    .filter((a) => (a?.pacienteId || a?.paciente_id) === pid)
    .sort((a, b) => String(b?.data || b?.criado_em || '').localeCompare(String(a?.data || a?.criado_em || '')));
  const anam = anamList[0] || null;

  const condicoes: string[] = [];
  if (anam) {
    const mapaBool: Array<[string, string]> = [
      ['hipertensao', 'Hipertensão'],
      ['diabetes', 'Diabetes'],
      ['cardiopatia', 'Cardiopatia'],
      ['gestante', 'Gestante'],
      ['fumante', 'Fumante'],
      ['sangramento_excessivo', 'Sangramento excessivo'],
      ['problemas_coagulacao', 'Alteração de coagulação'],
    ];
    mapaBool.forEach(([k, label]) => {
      if (anam[k] === true || anam?.respostas?.[k] === true || String(anam?.respostas?.[k] || '').toLowerCase() === 'sim') {
        condicoes.push(label);
      }
    });
    const doencasTxt = String(anam?.doencas || anam?.doencas_previas || anam?.respostas?.doencas || '').trim();
    if (doencasTxt && !/^(não|nao|nenhuma|n\/a|-)$/i.test(doencasTxt)) {
      condicoes.push(doencasTxt);
    }
  }

  const alergiasRaw = String(anam?.alergias || anam?.respostas?.alergias || params.paciente?.alergias || '').trim();
  const medsRaw = String(
    anam?.medicamentos || anam?.medicamentos_em_uso || anam?.respostas?.medicamentos || ''
  ).trim();
  const queixaRaw = String(anam?.queixaPrincipal || anam?.queixa_principal || anam?.respostas?.queixa_principal || '').trim();

  const prontList = (params.prontuarios || [])
    .filter((p) => (p?.pacienteId || p?.paciente_id) === pid)
    .sort((a, b) => String(b?.data || b?.criado_em || '').localeCompare(String(a?.data || a?.criado_em || '')));
  const ultPront = prontList[0] || null;

  const alertasProf: string[] = [];
  if (params.paciente?.observacoes && String(params.paciente.observacoes).trim()) {
    alertasProf.push(String(params.paciente.observacoes).trim());
  }

  const trats = (params.tratamentos || []).filter((t) => t?.status !== 'cancelado');
  const tratamentosAtivos = trats.filter((t) => t?.status !== 'concluido').length;
  let sessoesRealizadasTotal = 0;
  let sessoesPendentesTotal = 0;
  trats.forEach((t) => {
    const sess = Array.isArray(t?.sessoes) ? t.sessoes : [];
    sessoesRealizadasTotal += sess.filter((s: any) => s?.status === 'realizada').length;
    sessoesPendentesTotal += sess.filter((s: any) => s?.status === 'prevista' || s?.status === 'agendada').length;
  });

  const documentosPendentesAssinatura = (params.documentosCentrais || []).filter(
    (d) => d?.status === 'assinatura_paciente_pendente' || d?.status === 'aguardando_assinatura'
  ).length;

  const fotosAnterioresQtd = (params.documentosPaciente || []).filter((d) => {
    const tipo = String(d?.tipo || d?.categoria || '').toLowerCase();
    const nome = String(d?.nome || d?.url || '').toLowerCase();
    return tipo.includes('foto') || tipo.includes('imagem') || /\.(jpg|jpeg|png|webp|heic)(\?|$)/.test(nome);
  }).length;

  const orcsAprov = (params.orcamentos || []).filter((o) => o?.status === 'aprovado');
  const totalContratado = orcsAprov.reduce((s, o) => s + Number(o?.total ?? o?.valor_total ?? 0), 0);
  const txsPac = (params.transacoes || []).filter(
    (t) => (t?.pacienteId || t?.paciente_id) === pid && t?.tipo === 'receita' && t?.status !== 'cancelado'
  );
  const totalRecebido = txsPac
    .filter((t) => t?.status === 'pago')
    .reduce((s, t) => s + Number(t?.valor || 0), 0);
  const saldoPendente = Math.max(0, Number((totalContratado - totalRecebido).toFixed(2)));
  const hojeIso = extrairDataIsoConsulta(new Date());
  const temVencidas = txsPac.some(
    (t) => t?.status !== 'pago' && extrairDataIsoConsulta(t?.data) && extrairDataIsoConsulta(t?.data) < hojeIso
  );

  let rotuloFin = 'Sem plano contratado';
  if (totalContratado > 0 && saldoPendente <= 0.01) {
    rotuloFin = 'Tratamento quitado';
  } else if (temVencidas) {
    rotuloFin = 'Parcela vencida em aberto';
  } else if (saldoPendente > 0) {
    rotuloFin = 'Saldo contratual a receber';
  }

  return {
    informadoPaciente: {
      possuiAnamnese: Boolean(anam),
      dataAnamnese: anam ? extrairDataIsoConsulta(anam?.data || anam?.criado_em) : null,
      alergias: alergiasRaw || null,
      medicamentos: medsRaw || null,
      condicoesSaude: condicoes,
      queixaPrincipal: queixaRaw || null,
    },
    confirmadoProfissional: {
      alertasRegistrados: alertasProf,
      ultimaEvolucao: ultPront
        ? {
            data: extrairDataIsoConsulta(ultPront?.data || ultPront?.criado_em),
            texto: String(ultPront?.evolucao || ultPront?.descricao || ultPront?.observacoes || '').trim(),
            profissional: ultPront?.dentista || ultPront?.profissional_nome || undefined,
          }
        : null,
      totalEvolucoes: prontList.length,
      tratamentosAtivos,
      sessoesRealizadasTotal,
      sessoesPendentesTotal,
      documentosPendentesAssinatura,
      fotosAnterioresQtd,
    },
    financeiroDiscreto: {
      rotulo: rotuloFin,
      totalContratado,
      totalRecebido,
      saldoPendente,
      temVencidas,
    },
  };
}

export function avaliarChecklistEncerramento(params: {
  procedimentosRegistradosHoje: number;
  sessoesRegistradasHoje: number;
  evolucaoRegistradaHoje: boolean;
  fotosAdicionadasHoje: number;
  orientacoesEmitidasHoje: number;
  docsAssinadosHoje: number;
  docsAguardandoAssinatura: number;
  proximaSessaoAgendada: boolean;
  tratamentosAindaEmAndamento: number;
}): ItemChecklistEncerramento[] {
  return [
    {
      id: 'procedimentos',
      label: 'Procedimentos registrados',
      concluido: params.procedimentosRegistradosHoje > 0,
      aplicavel: true,
      detalhe:
        params.procedimentosRegistradosHoje > 0
          ? `${params.procedimentosRegistradosHoje} procedimento(s) registrado(s) hoje`
          : 'Nenhum procedimento lançado neste atendimento',
    },
    {
      id: 'sessoes',
      label: 'Sessões clínicas registradas',
      concluido: params.sessoesRegistradasHoje > 0,
      aplicavel: true,
      detalhe:
        params.sessoesRegistradasHoje > 0
          ? `${params.sessoesRegistradasHoje} sessão(ões) registrada(s)`
          : 'Nenhuma sessão lançada hoje (opcional para avaliação avulsa)',
    },
    {
      id: 'evolucao',
      label: 'Evolução clínica preenchida',
      concluido: params.evolucaoRegistradaHoje,
      aplicavel: true,
      detalhe: params.evolucaoRegistradaHoje
        ? 'Evolução registrada no prontuário oficial'
        : 'Pendente de preenchimento no prontuário',
    },
    {
      id: 'fotos',
      label: 'Fotografias clínicas (quando aplicável)',
      concluido: params.fotosAdicionadasHoje > 0,
      aplicavel: false,
      detalhe:
        params.fotosAdicionadasHoje > 0
          ? `${params.fotosAdicionadasHoje} foto(s) anexada(s)`
          : 'Opcional — nenhuma foto nova adicionada',
    },
    {
      id: 'orientacoes',
      label: 'Orientações pós-procedimento emitidas',
      concluido: params.orientacoesEmitidasHoje > 0,
      aplicavel: false,
      detalhe:
        params.orientacoesEmitidasHoje > 0
          ? `${params.orientacoesEmitidasHoje} orientação(ões) emitida(s)`
          : 'Opcional conforme tipo de atendimento',
    },
    {
      id: 'documentos',
      label: 'Documentos assinados ou aguardando assinatura',
      concluido: params.docsAssinadosHoje > 0 || params.docsAguardandoAssinatura > 0,
      aplicavel: true,
      detalhe:
        params.docsAssinadosHoje > 0
          ? `${params.docsAssinadosHoje} assinado(s) hoje`
          : params.docsAguardandoAssinatura > 0
            ? `${params.docsAguardandoAssinatura} aguardando assinatura do paciente`
            : 'Nenhum documento/ciência emitido hoje',
    },
    {
      id: 'proxima_sessao',
      label: 'Próxima sessão ou retorno agendado',
      concluido: params.proximaSessaoAgendada,
      aplicavel: params.tratamentosAindaEmAndamento > 0,
      detalhe: params.proximaSessaoAgendada
        ? 'Próximo atendimento já agendado'
        : params.tratamentosAindaEmAndamento > 0
          ? `${params.tratamentosAindaEmAndamento} tratamento(s) em aberto sem próxima consulta`
          : 'Sem tratamentos ativos pendentes',
    },
  ];
}

const DRAFT_PREFIX = 'clinica_v460_rascunho_atendimento_';

/**
 * Cache volátil de sessão (sessionStorage) — nunca grava texto clínico em localStorage permanente (LGPD).
 * Usado apenas como proteção offline/reload da aba atual; a fonte oficial cross-device é o Supabase
 * (`rascunhos_atendimento_dia` com RLS por clinica_id + user_id e controle de versão otimista).
 */
export function salvarRascunhoAtendimentoDia(rascunho: RascunhoAtendimentoDia) {
  if (typeof window === 'undefined' || !rascunho.consultaId) return;
  try {
    sessionStorage.setItem(`${DRAFT_PREFIX}${rascunho.consultaId}`, JSON.stringify(rascunho));
    // Remove eventual resquício legado do localStorage
    localStorage.removeItem(`${DRAFT_PREFIX}${rascunho.consultaId}`);
  } catch {
    // noop
  }
}

export function carregarRascunhoAtendimentoDia(consultaId: string): RascunhoAtendimentoDia | null {
  if (typeof window === 'undefined' || !consultaId) return null;
  try {
    const rawSession = sessionStorage.getItem(`${DRAFT_PREFIX}${consultaId}`);
    if (rawSession) return JSON.parse(rawSession) as RascunhoAtendimentoDia;
    // Migração limpa: se existir resquício legado no localStorage, lê uma vez e apaga
    const rawLegacy = localStorage.getItem(`${DRAFT_PREFIX}${consultaId}`);
    if (rawLegacy) {
      localStorage.removeItem(`${DRAFT_PREFIX}${consultaId}`);
      return JSON.parse(rawLegacy) as RascunhoAtendimentoDia;
    }
    return null;
  } catch {
    return null;
  }
}

export function limparRascunhoAtendimentoDia(consultaId: string) {
  if (typeof window === 'undefined' || !consultaId) return;
  try {
    sessionStorage.removeItem(`${DRAFT_PREFIX}${consultaId}`);
    localStorage.removeItem(`${DRAFT_PREFIX}${consultaId}`);
  } catch {
    // noop
  }
}
