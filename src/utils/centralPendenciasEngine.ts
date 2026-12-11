/**
 * Motor Puro da V4.8.0 — Central Inteligente de Pendências
 *
 * Regras de governança:
 * - Identifica pendências comerciais, clínicas e financeiras exclusivamente a partir
 *   dos registros oficiais existentes (sem diagnóstico automatizado e sem criar
 *   lançamentos financeiros automáticos para corrigir divergências).
 * - Deduplicação estrita por chave determinística (chaveUnica).
 * - Uma pendência NÃO pode ser marcada como resolvida enquanto sua causa original
 *   permanecer ativa no banco de dados (pode ser adiada com justificativa ou resolvida
 *   no registro original).
 */

export type CategoriaPendencia = 'comercial' | 'clinica' | 'financeira';
export type PrioridadePendencia = 'alta' | 'media' | 'baixa';

export interface HistoricoAcaoPendencia {
  dataHora: string;
  acao: string;
  autor: string;
  detalhe?: string;
}

export interface GestaoPendenciaMeta {
  chave: string;
  prioridadeOverride?: PrioridadePendencia;
  responsavel?: string;
  prazo?: string;
  adiadoAte?: string;
  justificativaAdiamento?: string;
  historico: HistoricoAcaoPendencia[];
  versao?: number;
}

export interface PendenciaOperacional {
  chave: string;
  categoria: CategoriaPendencia;
  subtipo: string;
  prioridade: PrioridadePendencia;
  titulo: string;
  descricao: string;
  pacienteId?: string;
  pacienteNome?: string;
  dataReferencia?: string;
  atrasada: boolean;
  ehHoje: boolean;
  linkDestino: string;
  causaRaizAtiva: true;
  gestao?: GestaoPendenciaMeta;
  adiadaAtiva: boolean;
}

export interface ResumoPendenciasOperacional {
  pendencias: PendenciaOperacional[];
  indicadores: {
    totalAtivas: number;
    hoje: number;
    atrasadas: number;
    comerciais: number;
    clinicas: number;
    financeiras: number;
    documentosAssinatura: number;
    retornos: number;
    atendimentosAtencao: number;
    adiadas: number;
  };
}

function isoDate(raw: any): string | null {
  if (!raw) return null;
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, '0')}-${String(raw.getDate()).padStart(2, '0')}`;
  }
  const s = String(raw);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dt = new Date(s);
  if (isNaN(dt.getTime())) return null;
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function diasEntre(aIso: string, bIso: string): number {
  const a = new Date(`${aIso}T12:00:00`).getTime();
  const b = new Date(`${bIso}T12:00:00`).getTime();
  if (isNaN(a) || isNaN(b)) return 0;
  return Math.floor((b - a) / 86400000);
}

export function gerarCentralPendencias(params: {
  pacientes: any[];
  consultas: any[];
  prontuarios: any[];
  anamneses: any[];
  orcamentos: any[];
  contratos: any[];
  documentosCentrais: any[];
  tratamentos: any[];
  transacoes: any[];
  gestaoMapa?: Record<string, GestaoPendenciaMeta>;
  agora?: Date;
}): ResumoPendenciasOperacional {
  const agora = params.agora || new Date();
  const hojeIso = isoDate(agora) || '';
  const gestaoMapa = params.gestaoMapa || {};

  const pacMap = new Map<string, any>();
  (params.pacientes || []).forEach((p) => {
    if (p?.id && p?.status !== 'Arquivado') pacMap.set(p.id, p);
  });

  const porChave = new Map<string, Omit<PendenciaOperacional, 'gestao' | 'adiadaAtiva'>>();
  const add = (p: Omit<PendenciaOperacional, 'gestao' | 'adiadaAtiva'>) => {
    if (!porChave.has(p.chave)) {
      porChave.set(p.chave, p);
    }
  };

  // Índices auxiliares
  const anamnesePorPac = new Set<string>();
  (params.anamneses || []).forEach((a) => {
    const pid = a?.pacienteId || a?.paciente_id;
    if (pid) anamnesePorPac.add(pid);
  });

  const proximaConsultaPorPac = new Set<string>();
  (params.consultas || []).forEach((c) => {
    const pid = c?.pacienteId || c?.paciente_id;
    const d = isoDate(c?.data);
    const st = String(c?.status || '').toLowerCase();
    if (pid && d && d >= hojeIso && !['cancelado', 'concluido', 'faltou'].includes(st)) {
      proximaConsultaPorPac.add(pid);
    }
  });

  const contratoPorOrc = new Map<string, any>();
  (params.contratos || []).forEach((ct) => {
    const oid = ct?.itens?.orcamentoId || ct?.orcamento_id;
    if (oid) contratoPorOrc.set(String(oid), ct);
  });

  const pagoPorOrc = new Map<string, number>();
  (params.transacoes || []).forEach((tx) => {
    if (tx?.tipo === 'receita' && tx?.status === 'pago') {
      const oid = tx?.orcamentoId || tx?.orcamento_id;
      if (oid) pagoPorOrc.set(String(oid), (pagoPorOrc.get(String(oid)) || 0) + Number(tx?.valor || 0));
    }
  });

  // ===========================================================================
  // 1. PENDÊNCIAS COMERCIAIS
  // ===========================================================================
  (params.orcamentos || []).forEach((orc) => {
    const pid = orc?.pacienteId || orc?.paciente_id;
    if (!pid || !pacMap.has(pid)) return;
    const pNome = pacMap.get(pid)?.nome || orc?.pacienteNome || orc?.paciente_nome || 'Paciente';
    const st = String(orc?.status || '').toLowerCase();
    const criadoIso = isoDate(orc?.criado_em || orc?.createdAt || orc?.data) || hojeIso;
    const dias = diasEntre(criadoIso, hojeIso);

    if (st === 'enviado' || st === 'aguardando_aprovacao') {
      if (dias >= 3) {
        add({
          chave: `com:orc_sem_resposta:${orc.id}`,
          categoria: 'comercial',
          subtipo: 'orcamento_sem_resposta',
          prioridade: dias >= 10 ? 'alta' : 'media',
          titulo: `Orçamento aguardando resposta há ${dias} dia(s)`,
          descricao: `${orc.titulo || 'Proposta comercial'} — R$ ${Number(orc.total || 0).toFixed(2).replace('.', ',')}`,
          pacienteId: pid,
          pacienteNome: pNome,
          dataReferencia: criadoIso,
          atrasada: dias >= 7,
          ehHoje: false,
          linkDestino: `/pacientes?id=${pid}&tab=orcamentos`,
          causaRaizAtiva: true,
        });
      }
    }

    if (st === 'aprovado') {
      const temContrato = Boolean(orc?.contrato_id || orc?.contratoId || contratoPorOrc.has(String(orc.id)));
      if (!temContrato) {
        add({
          chave: `com:orc_aprovado_sem_contrato:${orc.id}`,
          categoria: 'comercial',
          subtipo: 'orcamento_sem_contrato',
          prioridade: 'alta',
          titulo: 'Orçamento aprovado sem contrato emitido',
          descricao: `${orc.titulo || 'Tratamento aprovado'} requer formalização contratual.`,
          pacienteId: pid,
          pacienteNome: pNome,
          dataReferencia: isoDate(orc?.aprovado_em) || criadoIso,
          atrasada: true,
          ehHoje: false,
          linkDestino: `/pacientes?id=${pid}&tab=contratos`,
          causaRaizAtiva: true,
        });
      }
    }
  });

  // Contratos aguardando assinatura
  (params.contratos || []).forEach((ct) => {
    const pid = ct?.pacienteId || ct?.paciente_id;
    if (!pid || !pacMap.has(pid)) return;
    const assinado = Boolean(ct?.assinado_em || ct?.assinadoEm || ct?.itens?.status === 'assinado');
    if (ct?.tipo === 'contrato' && !assinado) {
      const pNome = pacMap.get(pid)?.nome || ct?.paciente_nome || 'Paciente';
      const d = isoDate(ct?.criado_em || ct?.createdAt) || hojeIso;
      add({
        chave: `com:contrato_pendente:${ct.id}`,
        categoria: 'comercial',
        subtipo: 'contrato_aguardando_assinatura',
        prioridade: 'alta',
        titulo: 'Contrato aguardando assinatura do paciente',
        descricao: `${ct.identificador || ct.titulo || 'Contrato'} emitido e ainda não assinado.`,
        pacienteId: pid,
        pacienteNome: pNome,
        dataReferencia: d,
        atrasada: diasEntre(d, hojeIso) >= 2,
        ehHoje: d === hojeIso,
        linkDestino: `/pacientes?id=${pid}&tab=contratos`,
        causaRaizAtiva: true,
      });
    }
  });

  // ===========================================================================
  // 2. PENDÊNCIAS CLÍNICAS
  // ===========================================================================
  pacMap.forEach((pac, pid) => {
    if (!anamnesePorPac.has(pid) && pac?.status !== 'Concluído') {
      add({
        chave: `cli:sem_anamnese:${pid}`,
        categoria: 'clinica',
        subtipo: 'anamnese_pendente',
        prioridade: 'media',
        titulo: 'Anamnese de saúde não preenchida',
        descricao: 'Paciente ativo sem ficha de anamnese registrada no prontuário.',
        pacienteId: pid,
        pacienteNome: pac.nome,
        dataReferencia: isoDate(pac.criado_em || pac.createdAt) || hojeIso,
        atrasada: false,
        ehHoje: false,
        linkDestino: `/pacientes?id=${pid}&tab=anamnesis`,
        causaRaizAtiva: true,
      });
    }
  });

  // Documentos clínicos aguardando assinatura
  (params.documentosCentrais || []).forEach((doc) => {
    const pid = doc?.paciente_id || doc?.pacienteId;
    if (!pid || !pacMap.has(pid)) return;
    if (doc?.status === 'assinatura_paciente_pendente' || doc?.status === 'aguardando_assinatura') {
      const pNome = pacMap.get(pid)?.nome || doc?.paciente_nome || 'Paciente';
      const d = isoDate(doc?.data_emissao || doc?.criado_em) || hojeIso;
      add({
        chave: `cli:doc_pendente:${doc.id}`,
        categoria: 'clinica',
        subtipo: 'documento_assinatura_pendente',
        prioridade: 'alta',
        titulo: 'Documento clínico aguardando assinatura',
        descricao: `${doc.codigo_documento || ''} ${doc.titulo || 'Documento clínico'}`.trim(),
        pacienteId: pid,
        pacienteNome: pNome,
        dataReferencia: d,
        atrasada: diasEntre(d, hojeIso) >= 2,
        ehHoje: d === hojeIso,
        linkDestino: `/pacientes?id=${pid}&tab=central_clinica`,
        causaRaizAtiva: true,
      });
    }
  });

  // Tratamentos quitados não concluídos / sem próxima consulta / sessões planejadas vencidas
  const orcMap = new Map<string, any>();
  (params.orcamentos || []).forEach((o) => o?.id && orcMap.set(String(o.id), o));

  (params.tratamentos || []).forEach((tr) => {
    const pid = tr?.paciente_id || tr?.pacienteId;
    if (!pid || !pacMap.has(pid)) return;
    if (tr?.status === 'concluido' || tr?.status === 'cancelado') return;
    const pNome = pacMap.get(pid)?.nome || 'Paciente';

    const oid = tr?.orcamento_id ? String(tr.orcamento_id) : null;
    const orc = oid ? orcMap.get(oid) : null;
    const totalOrc = Number(orc?.total ?? orc?.valor_total ?? 0);
    const pagoOrc = oid ? pagoPorOrc.get(oid) || 0 : 0;
    const quitado = totalOrc > 0 && pagoOrc >= totalOrc - 0.05;

    if (quitado) {
      add({
        chave: `cli:quitado_nao_concluido:${tr.id}`,
        categoria: 'clinica',
        subtipo: 'tratamento_quitado_pendente',
        prioridade: 'alta',
        titulo: 'Tratamento quitado ainda não concluído clinicamente',
        descricao: `${tr.procedimento_nome} está quitado financeiramente mas segue ${tr.status === 'em_andamento' ? 'em andamento' : 'a realizar'}.`,
        pacienteId: pid,
        pacienteNome: pNome,
        dataReferencia: isoDate(tr.atualizado_em || tr.criado_em) || hojeIso,
        atrasada: false,
        ehHoje: false,
        linkDestino: `/pacientes?id=${pid}&tab=tratamentos`,
        causaRaizAtiva: true,
      });
    }

    if (!proximaConsultaPorPac.has(pid)) {
      add({
        chave: `cli:sem_proxima_consulta:${tr.id}`,
        categoria: 'clinica',
        subtipo: 'tratamento_sem_agendamento',
        prioridade: 'media',
        titulo: 'Tratamento ativo sem próxima consulta agendada',
        descricao: `${tr.procedimento_nome} não possui próximo horário na agenda.`,
        pacienteId: pid,
        pacienteNome: pNome,
        dataReferencia: isoDate(tr.atualizado_em || tr.criado_em) || hojeIso,
        atrasada: false,
        ehHoje: false,
        linkDestino: `/pacientes?id=${pid}&tab=tratamentos`,
        causaRaizAtiva: true,
      });
    }

    const sessoes = Array.isArray(tr?.sessoes) ? tr.sessoes : [];
    sessoes.forEach((s: any) => {
      if ((s?.status === 'prevista' || s?.status === 'agendada') && s?.data_prevista) {
        const dp = isoDate(s.data_prevista);
        if (dp && dp <= hojeIso) {
          add({
            chave: `cli:sessao_planejada_vencida:${s.id}`,
            categoria: 'clinica',
            subtipo: 'sessao_planejada_pendente',
            prioridade: dp < hojeIso ? 'alta' : 'media',
            titulo: `Sessão planejada #${s.numero_sessao || ''} pendente`,
            descricao: `${tr.procedimento_nome}${s.nome_objetivo ? ` — ${s.nome_objetivo}` : ''}`,
            pacienteId: pid,
            pacienteNome: pNome,
            dataReferencia: dp,
            atrasada: dp < hojeIso,
            ehHoje: dp === hojeIso,
            linkDestino: `/pacientes?id=${pid}&tab=tratamentos`,
            causaRaizAtiva: true,
          });
        }
      }
    });
  });

  // Consultas concluídas hoje/recentes sem evolução no prontuário
  const prontuarioDataPorPac = new Set<string>();
  (params.prontuarios || []).forEach((pr) => {
    const pid = pr?.pacienteId || pr?.paciente_id;
    const d = isoDate(pr?.data || pr?.criado_em);
    if (pid && d) prontuarioDataPorPac.add(`${pid}:${d}`);
  });

  (params.consultas || []).forEach((c) => {
    const pid = c?.pacienteId || c?.paciente_id;
    if (!pid || !pacMap.has(pid)) return;
    const st = String(c?.status || '').toLowerCase();
    const d = isoDate(c?.data);
    if ((st === 'concluido' || st === 'realizado') && d && diasEntre(d, hojeIso) <= 14 && diasEntre(d, hojeIso) >= 0) {
      if (!prontuarioDataPorPac.has(`${pid}:${d}`)) {
        add({
          chave: `cli:atendimento_sem_evolucao:${c.id}`,
          categoria: 'clinica',
          subtipo: 'atendimento_sem_evolucao',
          prioridade: 'media',
          titulo: 'Atendimento concluído sem evolução registrada',
          descricao: `Consulta de ${d} (${c.procedimento || 'Atendimento'}) sem registro correspondente no prontuário.`,
          pacienteId: pid,
          pacienteNome: pacMap.get(pid)?.nome || 'Paciente',
          dataReferencia: d,
          atrasada: d < hojeIso,
          ehHoje: d === hojeIso,
          linkDestino: `/pacientes?id=${pid}&tab=records`,
          causaRaizAtiva: true,
        });
      }
    }
  });

  // ===========================================================================
  // 3. PENDÊNCIAS FINANCEIRAS (SOMENTE LEITURA — NUNCA CRIA LANÇAMENTOS)
  // ===========================================================================
  (params.transacoes || []).forEach((tx) => {
    if (!tx || tx.status === 'cancelado') return;
    const d = isoDate(tx.data);
    if (!d) return;
    const pid = tx.pacienteId || tx.paciente_id;
    const pNome = (pid && pacMap.get(pid)?.nome) || tx.pacienteNome || tx.paciente_nome || undefined;
    const valorFmt = `R$ ${Number(tx.valor || 0).toFixed(2).replace('.', ',')}`;

    if (tx.tipo === 'receita' && tx.status !== 'pago') {
      if (d < hojeIso) {
        add({
          chave: `fin:parcela_vencida:${tx.id}`,
          categoria: 'financeira',
          subtipo: 'parcela_vencida',
          prioridade: 'alta',
          titulo: `Parcela vencida (${valorFmt})`,
          descricao: `${tx.descricao || 'Recebimento em aberto'} — vencimento ${d}`,
          pacienteId: pid,
          pacienteNome: pNome,
          dataReferencia: d,
          atrasada: true,
          ehHoje: false,
          linkDestino: pid ? `/pacientes?id=${pid}&tab=financial` : '/financeiro',
          causaRaizAtiva: true,
        });
      } else if (diasEntre(hojeIso, d) <= 7) {
        add({
          chave: `fin:recebimento_previsto:${tx.id}`,
          categoria: 'financeira',
          subtipo: 'recebimento_previsto',
          prioridade: d === hojeIso ? 'media' : 'baixa',
          titulo: `Recebimento previsto (${valorFmt})`,
          descricao: `${tx.descricao || 'Parcela a vencer'} — vencimento ${d}`,
          pacienteId: pid,
          pacienteNome: pNome,
          dataReferencia: d,
          atrasada: false,
          ehHoje: d === hojeIso,
          linkDestino: pid ? `/pacientes?id=${pid}&tab=financial` : '/financeiro',
          causaRaizAtiva: true,
        });
      }
    }

    if (tx.tipo === 'despesa' && tx.status !== 'pago') {
      if (d <= hojeIso || diasEntre(hojeIso, d) <= 7) {
        add({
          chave: `fin:conta_pagar:${tx.id}`,
          categoria: 'financeira',
          subtipo: 'conta_a_pagar',
          prioridade: d < hojeIso ? 'alta' : 'media',
          titulo: `Conta a pagar ${d < hojeIso ? 'vencida' : 'próxima'} (${valorFmt})`,
          descricao: `${tx.descricao || tx.categoria || 'Despesa'} — vencimento ${d}`,
          dataReferencia: d,
          atrasada: d < hojeIso,
          ehHoje: d === hojeIso,
          linkDestino: '/financeiro',
          causaRaizAtiva: true,
        });
      }
    }
  });

  // Aplica metadados de gestão (prioridade, responsável, prazo, adiamento)
  const ordemPrio: Record<PrioridadePendencia, number> = { alta: 0, media: 1, baixa: 2 };
  const pendencias: PendenciaOperacional[] = Array.from(porChave.values())
    .map((p) => {
      const meta = gestaoMapa[p.chave];
      const adiadaAtiva = Boolean(meta?.adiadoAte && meta.adiadoAte > hojeIso);
      return {
        ...p,
        prioridade: meta?.prioridadeOverride || p.prioridade,
        gestao: meta,
        adiadaAtiva,
      };
    })
    .sort((a, b) => {
      if (a.adiadaAtiva !== b.adiadaAtiva) return a.adiadaAtiva ? 1 : -1;
      if (a.atrasada !== b.atrasada) return a.atrasada ? -1 : 1;
      if (ordemPrio[a.prioridade] !== ordemPrio[b.prioridade]) {
        return ordemPrio[a.prioridade] - ordemPrio[b.prioridade];
      }
      return String(a.dataReferencia || '').localeCompare(String(b.dataReferencia || ''));
    });

  const ativas = pendencias.filter((p) => !p.adiadaAtiva);

  return {
    pendencias,
    indicadores: {
      totalAtivas: ativas.length,
      hoje: ativas.filter((p) => p.ehHoje).length,
      atrasadas: ativas.filter((p) => p.atrasada).length,
      comerciais: ativas.filter((p) => p.categoria === 'comercial').length,
      clinicas: ativas.filter((p) => p.categoria === 'clinica').length,
      financeiras: ativas.filter((p) => p.categoria === 'financeira').length,
      documentosAssinatura: ativas.filter(
        (p) => p.subtipo === 'documento_assinatura_pendente' || p.subtipo === 'contrato_aguardando_assinatura'
      ).length,
      retornos: ativas.filter(
        (p) => p.subtipo === 'tratamento_sem_agendamento' || p.subtipo === 'sessao_planejada_pendente'
      ).length,
      atendimentosAtencao: ativas.filter(
        (p) => p.subtipo === 'atendimento_sem_evolucao' || p.subtipo === 'tratamento_quitado_pendente'
      ).length,
      adiadas: pendencias.filter((p) => p.adiadaAtiva).length,
    },
  };
}
