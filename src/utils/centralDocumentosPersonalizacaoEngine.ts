/**
 * V5.2 — MOTOR DETERMINÍSTICO DE HIDRATAÇÃO CONTEXTUAL E PREENCHIMENTO INTELIGENTE
 *
 * Regras absolutas de governança e segurança clínica:
 * 1. ZERO IA externa — 100% determinístico, local e auditável.
 * 2. Aproveita exclusivamente dados confirmados presentes no cadastro do paciente,
 *    anamnese (sem expor dados sensíveis desnecessários), prontuário, ficha clínica,
 *    planejamento, orçamentos aprovados, procedimentos vinculados, atendimento atual,
 *    configurações da clínica e cadastro da profissional.
 * 3. NUNCA inventa diagnósticos, elementos dentários, alergias, contraindicações,
 *    riscos individualizados ou dados clínicos não registrados.
 * 4. NUNCA sobrescreve campos já editados manualmente pela profissional.
 * 5. Quando há múltiplos registros/procedimentos, expõe opções selecionáveis claras.
 * 6. Identifica visualmente a origem de cada campo preenchido.
 */

import type {
  CampoVariavelModelo,
  GrupoDocumentoClinico,
  OrigemDadoCampo,
} from '@/utils/centralDocumentosClinicosEngine';
import type { Anamnese, Consulta, Paciente, Prontuario } from '@/types/shared';
import type { ProcedimentoTratamento } from '@/types/tratamento';
import type { Orcamento } from '@/hooks/useOrcamentos';

export type CategoriaOrigemVisual =
  | 'cadastro_paciente'
  | 'prontuario'
  | 'planejamento_clinico'
  | 'sugestao_modelo'
  | 'preenchimento_manual';

export interface InfoOrigemVisual {
  categoria: CategoriaOrigemVisual;
  label: string;
  badgeClass: string;
}

export const MAPA_ORIGEM_VISUAL: Record<OrigemDadoCampo, InfoOrigemVisual> = {
  cadastro_paciente: {
    categoria: 'cadastro_paciente',
    label: 'Cadastro do paciente',
    badgeClass: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30',
  },
  configuracoes_clinica: {
    categoria: 'cadastro_paciente',
    label: 'Cadastro do paciente',
    badgeClass: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30',
  },
  cadastro_profissional: {
    categoria: 'cadastro_paciente',
    label: 'Cadastro do paciente',
    badgeClass: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30',
  },
  anamnese: {
    categoria: 'prontuario',
    label: 'Prontuário',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  },
  prontuario: {
    categoria: 'prontuario',
    label: 'Prontuário',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  },
  ficha_clinica: {
    categoria: 'prontuario',
    label: 'Realizado (Ficha clínica)',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  },
  planejamento: {
    categoria: 'planejamento_clinico',
    label: 'Proposto (Planejamento)',
    badgeClass: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border-indigo-500/30',
  },
  orcamento_aprovado: {
    categoria: 'planejamento_clinico',
    label: 'Aprovado (Orçamento)',
    badgeClass: 'bg-violet-500/15 text-violet-800 dark:text-violet-300 border-violet-500/30',
  },
  procedimentos_vinculados: {
    categoria: 'planejamento_clinico',
    label: 'Planejamento clínico',
    badgeClass: 'bg-violet-500/15 text-violet-800 dark:text-violet-300 border-violet-500/30',
  },
  atendimento_atual: {
    categoria: 'prontuario',
    label: 'Realizado (Atendimento)',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  },
  sugestao_modelo: {
    categoria: 'sugestao_modelo',
    label: 'Sugestão do modelo',
    badgeClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
  },
  manual: {
    categoria: 'preenchimento_manual',
    label: 'Preenchimento manual',
    badgeClass: 'bg-slate-500/15 text-slate-800 dark:text-slate-200 border-slate-500/30',
  },
};

export interface OpcaoContextualCampo {
  id: string;
  valor: string;
  origem: OrigemDadoCampo;
  rotuloOrigem: string;
  estagioProcedimento?: 'proposto' | 'aprovado' | 'realizado';
  detalhe?: string;
}

export interface ResumoProcedimentosPorEstagio {
  propostos: string[];
  aprovados: string[];
  realizados: string[];
}

export interface ContextoClinicoPacienteInput {
  paciente: Partial<Paciente>;
  prontuarios?: Prontuario[];
  prontuarioVinculado?: Prontuario | null;
  anamneses?: Anamnese[];
  tratamentos?: ProcedimentoTratamento[];
  orcamentos?: Orcamento[];
  consultas?: Consulta[];
  procedimentosPreSelecionados?: Array<{ id: string; nome: string; dataRealizacao?: string; origem?: string }>;
  valoresAtuais?: Record<string, string>;
  origensAtuais?: Record<string, OrigemDadoCampo>;
  camposEditadosManualmente?: Set<string> | string[];
  grupoDocumento: GrupoDocumentoClinico;
  camposModelo: CampoVariavelModelo[];
  incluirSugestoesModelo?: boolean;
  apenasImportarProntuario?: boolean;
}

export interface ResultadoHidratacaoContextual {
  valoresHidratados: Record<string, string>;
  origensPorCampo: Record<string, OrigemDadoCampo>;
  opcoesMultiplasPorCampo: Record<string, OpcaoContextualCampo[]>;
  camposAtualizados: string[];
  camposPreservadosManuais: string[];
  resumoFontesUtilizadas: string[];
  /** Separação rigorosa de procedimentos por estágio clínico (propostos ≠ aprovados ≠ efetivamente realizados) */
  resumoProcedimentosPorEstagio: ResumoProcedimentosPorEstagio;
  /** Em TCLEs, indica campos de individualização clínica (ex.: diagnóstico, elementos) ainda sem registro no prontuário */
  alertasIndividualizacaoTcle: string[];
}

function dedupOpcoes(opcoes: OpcaoContextualCampo[]): OpcaoContextualCampo[] {
  const seen = new Set<string>();
  const out: OpcaoContextualCampo[] = [];
  for (const op of opcoes) {
    const val = String(op.valor || '').trim();
    if (!val) continue;
    const key = val
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...op, valor: val });
  }
  return out;
}

function formatarElementos(elementos?: string[] | null, regiao?: string | null): string {
  const partes: string[] = [];
  if (Array.isArray(elementos) && elementos.length > 0) {
    const limpos = Array.from(new Set(elementos.map((e) => String(e).trim()).filter(Boolean)));
    if (limpos.length > 0) {
      partes.push(limpos.length === 1 ? `Elemento ${limpos[0]}` : `Elementos ${limpos.join(', ')}`);
    }
  }
  if (regiao && String(regiao).trim()) {
    const reg = String(regiao).trim();
    if (!partes.some((p) => p.toLowerCase().includes(reg.toLowerCase()))) {
      partes.push(reg);
    }
  }
  return partes.join(' — ');
}

/**
 * Hidrata determinística e contextualmente os campos do documento selecionado a partir
 * dos dados reais do paciente, prontuário, anamnese (somente pertinente), planejamento,
 * orçamentos aprovados, atendimento atual e sugestões individuais do modelo.
 */
export function hidratarContextoDocumentoClinico(
  input: ContextoClinicoPacienteInput
): ResultadoHidratacaoContextual {
  const editadosManuais = new Set<string>(
    input.camposEditadosManualmente ? Array.from(input.camposEditadosManualmente) : []
  );

  const valores: Record<string, string> = { ...(input.valoresAtuais || {}) };
  const origens: Record<string, OrigemDadoCampo> = { ...(input.origensAtuais || {}) };
  const opcoesMultiplas: Record<string, OpcaoContextualCampo[]> = {};
  const camposAtualizados: string[] = [];
  const camposPreservadosManuais: string[] = [];
  const fontesUsadasSet = new Set<string>();

  const pacId = input.paciente?.id;
  const prontsPac = (input.prontuarios || [])
    .filter((p) => !pacId || p.pacienteId === pacId)
    .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());

  const prontPrincipal = input.prontuarioVinculado || prontsPac[0] || null;
  const anamnesesPac = (input.anamneses || [])
    .filter((a) => !pacId || a.pacienteId === pacId)
    .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());
  const anamneseRecente = anamnesesPac[0] || null;

  const tratamentosPac = (input.tratamentos || []).filter(
    (t) => (!pacId || t.paciente_id === pacId) && t.status !== 'cancelado'
  );
  const orcamentosPac = (input.orcamentos || [])
    .filter((o) => !pacId || o.pacienteId === pacId)
    .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime());

  // Separação rigorosa de orçamentos: APROVADOS vs. PROPOSTOS (nunca misturar com rejeitados/cancelados)
  const orcamentosAprovados = orcamentosPac.filter((o) => o.status === 'aprovado');
  const orcamentosPropostos = orcamentosPac.filter(
    (o) =>
      o.status !== 'aprovado' &&
      o.status !== 'rejeitado' &&
      o.status !== 'cancelado' &&
      o.status !== 'expirado'
  );

  const consultasPac = (input.consultas || [])
    .filter((c) => (!pacId || c.pacienteId === pacId) && c.status !== 'cancelado')
    .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());

  // -------------------------------------------------------------------------
  // Coleta candidatos reais por ESTÁGIO ESTRITO (SEM NUNCA INVENTAR OU MISTURAR)
  //   1. EFETIVAMENTE REALIZADOS (Prontuário / Atendimento atual / Tratamentos executados)
  //   2. APROVADOS (Orçamentos com status='aprovado' / Tratamentos aprovados em andamento)
  //   3. PROPOSTOS (Orçamentos em rascunho/enviados/pendentes / Planejamento não aprovado / Agendados)
  // -------------------------------------------------------------------------
  const nomesRealizadosSet = new Set<string>();
  const nomesAprovadosSet = new Set<string>();
  const nomesPropostosSet = new Set<string>();

  const candidatosRealizados: OpcaoContextualCampo[] = [];
  if (input.procedimentosPreSelecionados && input.procedimentosPreSelecionados.length > 0) {
    const nomes = input.procedimentosPreSelecionados.map((p) => p.nome.trim()).filter(Boolean);
    if (nomes.length > 0) {
      nomes.forEach((n) => nomesRealizadosSet.add(n));
      candidatosRealizados.push({
        id: 'atend-pre-sel',
        valor: nomes.join(', '),
        origem: 'atendimento_atual',
        rotuloOrigem: 'Efetivamente realizado (Atendimento atual)',
        estagioProcedimento: 'realizado',
        detalhe: `${nomes.length} procedimento(s) selecionado(s)`,
      });
    }
  }
  for (const pr of prontsPac.slice(0, 4)) {
    if (Array.isArray(pr.procedimentosRealizados) && pr.procedimentosRealizados.length > 0) {
      const lista = pr.procedimentosRealizados.map((x) => String(x).trim()).filter(Boolean);
      if (lista.length > 0) {
        lista.forEach((n) => nomesRealizadosSet.add(n));
        candidatosRealizados.push({
          id: `pront-proc-${pr.id}`,
          valor: lista.join(', '),
          origem: 'prontuario',
          rotuloOrigem: 'Efetivamente realizado (Prontuário)',
          estagioProcedimento: 'realizado',
          detalhe: pr.data ? new Date(pr.data).toLocaleDateString('pt-BR') : undefined,
        });
      }
    }
  }
  const tratConcluidosOuParciais = tratamentosPac.filter(
    (t) => t.status === 'concluido' || t.status === 'parcialmente_realizado' || (t.quantidade_realizada || 0) > 0
  );
  if (tratConcluidosOuParciais.length > 0) {
    tratConcluidosOuParciais.forEach((t) => {
      if (t.procedimento_nome?.trim()) nomesRealizadosSet.add(t.procedimento_nome.trim());
    });
    candidatosRealizados.push({
      id: 'trat-realizados-todos',
      valor: tratConcluidosOuParciais.map((t) => t.procedimento_nome).join(', '),
      origem: 'ficha_clinica',
      rotuloOrigem: 'Efetivamente realizado (Ficha clínica)',
      estagioProcedimento: 'realizado',
      detalhe: `${tratConcluidosOuParciais.length} procedimento(s) executado(s)`,
    });
    for (const t of tratConcluidosOuParciais) {
      candidatosRealizados.push({
        id: `trat-real-${t.id}`,
        valor: t.procedimento_nome,
        origem: 'ficha_clinica',
        rotuloOrigem: 'Efetivamente realizado (Ficha clínica)',
        estagioProcedimento: 'realizado',
        detalhe: t.plano_titulo || undefined,
      });
    }
  }

  // 2. APROVADOS — exclusivamente orçamentos com status='aprovado' ou tratamentos em execução vinculados a plano aprovado
  const candidatosAprovados: OpcaoContextualCampo[] = [];
  for (const orc of orcamentosAprovados.slice(0, 3)) {
    const itensNomes = (orc.itens || []).map((i) => String(i.nome || '').trim()).filter(Boolean);
    if (itensNomes.length > 0) {
      itensNomes.forEach((n) => nomesAprovadosSet.add(n));
      candidatosAprovados.push({
        id: `orc-aprov-${orc.id}`,
        valor: itensNomes.join(', '),
        origem: 'orcamento_aprovado',
        rotuloOrigem: 'Procedimento aprovado (Orçamento)',
        estagioProcedimento: 'aprovado',
        detalhe: orc.titulo || orc.identificador,
      });
    }
    for (const nomeItem of itensNomes) {
      candidatosAprovados.push({
        id: `orc-item-${orc.id}-${nomeItem}`,
        valor: nomeItem,
        origem: 'orcamento_aprovado',
        rotuloOrigem: 'Procedimento aprovado (Orçamento)',
        estagioProcedimento: 'aprovado',
        detalhe: orc.titulo,
      });
    }
  }
  const tratAprovadosEmPlano = tratamentosPac.filter(
    (t) =>
      (t.status === 'em_tratamento' || t.status === 'nao_iniciado') &&
      Boolean((t as any).orcamento_id || (t as any).plano_id)
  );
  if (tratAprovadosEmPlano.length > 0) {
    tratAprovadosEmPlano.forEach((t) => {
      if (t.procedimento_nome?.trim()) nomesAprovadosSet.add(t.procedimento_nome.trim());
    });
    candidatosAprovados.push({
      id: 'trat-aprov-todos',
      valor: tratAprovadosEmPlano.map((t) => t.procedimento_nome).join(', '),
      origem: 'orcamento_aprovado',
      rotuloOrigem: 'Procedimento aprovado (Plano vinculado)',
      estagioProcedimento: 'aprovado',
      detalhe: `${tratAprovadosEmPlano.length} procedimento(s) aprovado(s)`,
    });
  }

  // 3. PROPOSTOS — orçamentos em proposta/enviados/rascunho, planejamento ainda não vinculado a orçamento aprovado, ou consultas agendadas
  const candidatosPropostos: OpcaoContextualCampo[] = [];
  for (const orc of orcamentosPropostos.slice(0, 3)) {
    const itensNomes = (orc.itens || []).map((i) => String(i.nome || '').trim()).filter(Boolean);
    if (itensNomes.length > 0) {
      itensNomes.forEach((n) => nomesPropostosSet.add(n));
      candidatosPropostos.push({
        id: `orc-prop-${orc.id}`,
        valor: itensNomes.join(', '),
        origem: 'planejamento',
        rotuloOrigem: 'Procedimento proposto (Orçamento em análise)',
        estagioProcedimento: 'proposto',
        detalhe: orc.titulo || orc.identificador,
      });
    }
    for (const nomeItem of itensNomes) {
      candidatosPropostos.push({
        id: `orc-prop-item-${orc.id}-${nomeItem}`,
        valor: nomeItem,
        origem: 'planejamento',
        rotuloOrigem: 'Procedimento proposto (Orçamento em análise)',
        estagioProcedimento: 'proposto',
        detalhe: orc.titulo,
      });
    }
  }
  const tratPropostos = tratamentosPac.filter(
    (t) => t.status === 'nao_iniciado' && !(t as any).orcamento_id && !(t as any).plano_id
  );
  if (tratPropostos.length > 0) {
    tratPropostos.forEach((t) => {
      if (t.procedimento_nome?.trim()) nomesPropostosSet.add(t.procedimento_nome.trim());
    });
    candidatosPropostos.push({
      id: 'trat-prop-todos',
      valor: tratPropostos.map((t) => t.procedimento_nome).join(', '),
      origem: 'planejamento',
      rotuloOrigem: 'Procedimento proposto (Planejamento clínico)',
      estagioProcedimento: 'proposto',
      detalhe: `${tratPropostos.length} procedimento(s) proposto(s)`,
    });
    for (const t of tratPropostos) {
      candidatosPropostos.push({
        id: `trat-prop-${t.id}`,
        valor: t.procedimento_nome,
        origem: 'planejamento',
        rotuloOrigem: 'Procedimento proposto (Planejamento clínico)',
        estagioProcedimento: 'proposto',
        detalhe: t.plano_titulo || undefined,
      });
    }
  }
  const consultaProxima = consultasPac.find((c) => c.status === 'agendado' || c.status === 'confirmado');
  if (consultaProxima?.procedimento?.trim()) {
    nomesPropostosSet.add(consultaProxima.procedimento.trim());
    candidatosPropostos.push({
      id: `cons-prox-${consultaProxima.id}`,
      valor: consultaProxima.procedimento.trim(),
      origem: 'planejamento',
      rotuloOrigem: 'Procedimento proposto (Atendimento agendado)',
      estagioProcedimento: 'proposto',
      detalhe: consultaProxima.data ? new Date(consultaProxima.data).toLocaleDateString('pt-BR') : undefined,
    });
  }

  // Regiões / elementos dentários (NUNCA inventados — somente se registrados!)
  const candidatosRegiao: OpcaoContextualCampo[] = [];
  for (const pr of prontsPac.slice(0, 4)) {
    const reg =
      formatarElementos(pr.elementosDentarios, pr.regiao) ||
      String(pr.restauracoesPreexistentes?.dentesEnvolvidos || '').trim();
    if (reg) {
      candidatosRegiao.push({
        id: `pront-reg-${pr.id}`,
        valor: reg,
        origem: 'prontuario',
        rotuloOrigem: 'Prontuário',
        detalhe: pr.data ? new Date(pr.data).toLocaleDateString('pt-BR') : undefined,
      });
    }
  }
  for (const t of tratamentosPac) {
    const reg = formatarElementos(t.elementos_dentarios, t.regiao);
    if (reg) {
      candidatosRegiao.push({
        id: `trat-reg-${t.id}`,
        valor: reg,
        origem: 'planejamento',
        rotuloOrigem: 'Planejamento clínico',
        detalhe: t.procedimento_nome,
      });
    }
  }

  // Diagnósticos reais registrados no prontuário (NUNCA inventados!)
  const candidatosDiagnostico: OpcaoContextualCampo[] = [];
  for (const pr of prontsPac.slice(0, 4)) {
    if (pr.diagnostico?.trim()) {
      candidatosDiagnostico.push({
        id: `pront-diag-${pr.id}`,
        valor: pr.diagnostico.trim(),
        origem: 'prontuario',
        rotuloOrigem: 'Prontuário',
        detalhe: pr.data ? new Date(pr.data).toLocaleDateString('pt-BR') : undefined,
      });
    }
  }

  // Etapas executadas e pendentes do plano de tratamento
  const etapasConcluidasNomes: string[] = [];
  const etapasPendentesNomes: string[] = [];
  for (const t of tratamentosPac) {
    const etapas = Array.isArray((t as any).etapas) ? (t as any).etapas : [];
    for (const et of etapas) {
      const tituloEt = String(et.titulo || '').trim();
      if (!tituloEt) continue;
      if (et.status === 'concluida' || et.status === 'parcial') {
        etapasConcluidasNomes.push(`${t.procedimento_nome}: ${tituloEt}`);
      } else if (et.status === 'pendente' || et.status === 'em_andamento') {
        etapasPendentesNomes.push(`${t.procedimento_nome}: ${tituloEt}`);
      }
    }
  }
  if (Array.isArray(prontPrincipal?.etapasExecutadas) && prontPrincipal!.etapasExecutadas.length > 0) {
    for (const et of prontPrincipal!.etapasExecutadas) {
      const nome = String(et?.titulo || et?.nome || '').trim();
      if (nome) etapasConcluidasNomes.push(nome);
    }
  }

  const buscarCandidatosParaCampo = (campo: CampoVariavelModelo): OpcaoContextualCampo[] => {
    const lista: OpcaoContextualCampo[] = [];
    const chave = campo.chave;
    const origemAuto = campo.origemAuto;

    // 1. Dados de prontuário / planejamento / orçamento / anamnese (SEM MISTURAR ESTÁGIOS)
    if (origemAuto === 'procedimentos_realizados' || chave === 'procedimentos_realizados') {
      // Estritamente EFETIVAMENTE REALIZADOS — nunca puxa orçamento proposto ou aprovado ainda não executado
      lista.push(...candidatosRealizados);
    } else if (chave === 'procedimento_aprovado' || chave === 'tratamento_aprovado') {
      // Estritamente APROVADOS
      lista.push(...candidatosAprovados);
    } else if (
      origemAuto === 'procedimentos_planejados' ||
      chave === 'procedimento_proposto' ||
      chave === 'tratamento'
    ) {
      if (input.grupoDocumento === 'consentimento_previo') {
        // Em TCLE prévio: prioriza APROVADOS e depois PROPOSTOS (ambos rotulados claramente; nunca puxa realizados antigos)
        lista.push(...candidatosAprovados, ...candidatosPropostos);
      } else if (input.grupoDocumento === 'orientacoes_pos' || input.grupoDocumento === 'termo_entrega') {
        // Pós-procedimento / entrega: prioriza exclusivamente REALIZADOS
        lista.push(...candidatosRealizados);
      } else {
        lista.push(...candidatosAprovados, ...candidatosPropostos);
      }
    } else if (origemAuto === 'regiao_tratada' || chave === 'regiao_tratada' || chave === 'elementos_dentarios') {
      lista.push(...candidatosRegiao);
    } else if (origemAuto === 'diagnostico_prontuario' || chave === 'diagnostico') {
      lista.push(...candidatosDiagnostico);
    } else if (origemAuto === 'queixa_prontuario' || chave === 'queixa') {
      if (prontPrincipal?.queixaPrincipal?.trim()) {
        lista.push({
          id: 'pront-queixa',
          valor: prontPrincipal.queixaPrincipal.trim(),
          origem: 'prontuario',
          rotuloOrigem: 'Prontuário',
        });
      }
      if (anamneseRecente?.queixaPrincipal?.trim()) {
        lista.push({
          id: 'anam-queixa',
          valor: anamneseRecente.queixaPrincipal.trim(),
          origem: 'anamnese',
          rotuloOrigem: 'Anamnese',
        });
      }
    } else if (origemAuto === 'avaliacao_prontuario' || chave === 'avaliacao_clinica' || chave === 'avaliacao_final') {
      if (prontPrincipal?.exameClinico?.trim()) {
        lista.push({
          id: 'pront-exame',
          valor: prontPrincipal.exameClinico.trim(),
          origem: 'prontuario',
          rotuloOrigem: 'Prontuário',
        });
      }
    } else if (origemAuto === 'plano_tratamento' || chave === 'plano_acompanhamento') {
      if (prontPrincipal?.planoTratamento?.trim()) {
        lista.push({
          id: 'pront-plano',
          valor: prontPrincipal.planoTratamento.trim(),
          origem: 'prontuario',
          rotuloOrigem: 'Prontuário',
        });
      }
    } else if (origemAuto === 'etapas_executadas' || chave === 'etapas_executadas' || chave === 'etapas_realizadas') {
      if (etapasConcluidasNomes.length > 0) {
        lista.push({
          id: 'etapas-conc',
          valor: Array.from(new Set(etapasConcluidasNomes)).join('; '),
          origem: 'ficha_clinica',
          rotuloOrigem: 'Ficha clínica',
        });
      }
    } else if (origemAuto === 'etapas_pendentes' || chave === 'etapas_pendentes') {
      if (etapasPendentesNomes.length > 0) {
        lista.push({
          id: 'etapas-pend',
          valor: Array.from(new Set(etapasPendentesNomes)).join('; '),
          origem: 'planejamento',
          rotuloOrigem: 'Planejamento clínico',
        });
      }
    } else if (origemAuto === 'condutas_prontuario' || chave === 'condutas') {
      if (prontPrincipal?.condutas?.trim()) {
        lista.push({
          id: 'pront-condutas',
          valor: prontPrincipal.condutas.trim(),
          origem: 'prontuario',
          rotuloOrigem: 'Prontuário',
        });
      }
    } else if (
      origemAuto === 'orientacoes_prontuario' ||
      chave === 'orientacoes' ||
      chave === 'orientacoes_fornecidas' ||
      chave === 'orientacoes_personalizadas'
    ) {
      if (prontPrincipal?.orientacoes?.trim()) {
        lista.push({
          id: 'pront-orient',
          valor: prontPrincipal.orientacoes.trim(),
          origem: 'prontuario',
          rotuloOrigem: 'Prontuário',
        });
      } else if (prontPrincipal?.observacoes?.trim() && chave === 'orientacoes') {
        lista.push({
          id: 'pront-obs',
          valor: prontPrincipal.observacoes.trim(),
          origem: 'prontuario',
          rotuloOrigem: 'Prontuário',
        });
      }
    } else if (origemAuto === 'tecnicas_materiais_prontuario' || chave === 'tecnicas_materiais' || chave === 'tecnica_cirurgica') {
      const comb = [prontPrincipal?.tecnicas?.trim(), prontPrincipal?.materiais?.trim()]
        .filter(Boolean)
        .join(' — ');
      if (comb) {
        lista.push({
          id: 'pront-tec-mat',
          valor: comb,
          origem: 'prontuario',
          rotuloOrigem: 'Prontuário',
        });
      }
    } else if (origemAuto === 'intercorrencias_prontuario' || chave === 'intercorrencias') {
      if (prontPrincipal?.intercorrencias?.trim()) {
        lista.push({
          id: 'pront-interc',
          valor: prontPrincipal.intercorrencias.trim(),
          origem: 'prontuario',
          rotuloOrigem: 'Prontuário',
        });
      }
    } else if (origemAuto === 'alergias_anamnese') {
      // Informação sensível: SOMENTE importada quando o modelo explicitamente configura origemAuto='alergias_anamnese'
      const alerg = anamneseRecente?.alergias?.trim() || input.paciente?.alergias?.trim();
      if (alerg) {
        lista.push({
          id: 'anam-alergias',
          valor: alerg,
          origem: 'anamnese',
          rotuloOrigem: 'Anamnese',
        });
      }
    } else if (origemAuto === 'medicamentos_anamnese') {
      const meds = anamneseRecente?.medicamentos?.trim() || input.paciente?.medicamentos?.trim();
      if (meds) {
        lista.push({
          id: 'anam-meds',
          valor: meds,
          origem: 'anamnese',
          rotuloOrigem: 'Anamnese',
        });
      }
    }

    // 2. Sugestão específica do modelo (quando permitido — nunca sobrescreve dados reais nem edições manuais)
    if (
      !input.apenasImportarProntuario &&
      input.incluirSugestoesModelo !== false &&
      campo.textoPadrao &&
      campo.textoPadrao.trim()
    ) {
      lista.push({
        id: `modelo-sug-${campo.chave}`,
        valor: campo.textoPadrao.trim(),
        origem: 'sugestao_modelo',
        rotuloOrigem: 'Sugestão do modelo',
      });
    }

    return dedupOpcoes(lista);
  };

  for (const campo of input.camposModelo) {
    const chave = campo.chave;
    const candidatos = buscarCandidatosParaCampo(campo);

    if (candidatos.length > 1) {
      opcoesMultiplas[chave] = candidatos;
    }

    // Nunca sobrescrever informações já editadas manualmente pela profissional
    if (editadosManuais.has(chave)) {
      camposPreservadosManuais.push(chave);
      continue;
    }

    const atualVal = String(valores[chave] ?? '').trim();
    const atualOrigem = origens[chave];

    if (candidatos.length === 0) continue;

    // Se já há valor preenchido de fonte real (prontuário/planejamento) e estamos apenas tentando
    // preencher sugestão do modelo, preserva o dado real.
    const melhor = candidatos[0];
    if (atualVal && atualOrigem === 'manual') {
      camposPreservadosManuais.push(chave);
      continue;
    }
    if (atualVal && atualOrigem !== 'sugestao_modelo' && melhor.origem === 'sugestao_modelo') {
      continue;
    }

    // Se estiver vazio, OU se era uma sugestão do modelo e agora há um dado real do prontuário/planejamento
    if (!atualVal || (atualOrigem === 'sugestao_modelo' && melhor.origem !== 'sugestao_modelo')) {
      valores[chave] = melhor.valor;
      origens[chave] = melhor.origem;
      camposAtualizados.push(chave);
      fontesUsadasSet.add(MAPA_ORIGEM_VISUAL[melhor.origem].label);
    }
  }

  const alertasIndividualizacaoTcle: string[] = [];
  if (input.grupoDocumento === 'consentimento_previo') {
    const temCampoDiagnostico = input.camposModelo.some((c) => c.chave === 'diagnostico');
    const temCampoRegiao = input.camposModelo.some(
      (c) => c.chave === 'regiao_tratada' || c.chave === 'elementos_dentarios'
    );
    if (temCampoDiagnostico && !String(valores.diagnostico || '').trim()) {
      alertasIndividualizacaoTcle.push(
        'Diagnóstico clínico individual não encontrado no prontuário — se aplicável ao caso, preencha manualmente para individualizar o TCLE (o sistema nunca inventa diagnósticos).'
      );
    }
    if (
      temCampoRegiao &&
      !String(valores.regiao_tratada || valores.elementos_dentarios || '').trim()
    ) {
      alertasIndividualizacaoTcle.push(
        'Região anatômica / elementos dentários não encontrados no prontuário — informe manualmente se aplicável ao procedimento consentido.'
      );
    }
  }

  return {
    valoresHidratados: valores,
    origensPorCampo: origens,
    opcoesMultiplasPorCampo: opcoesMultiplas,
    camposAtualizados,
    camposPreservadosManuais,
    resumoFontesUtilizadas: Array.from(fontesUsadasSet),
    resumoProcedimentosPorEstagio: {
      propostos: Array.from(nomesPropostosSet),
      aprovados: Array.from(nomesAprovadosSet),
      realizados: Array.from(nomesRealizadosSet),
    },
    alertasIndividualizacaoTcle,
  };
}

/**
 * Modelos rápidos (starters) para criação de documentos simples/avulsos ou do zero
 * (sem exigir diagnóstico, elementos dentários ou campos clínicos desnecessários).
 */
export interface StarterDocumentoRapido {
  id: string;
  titulo: string;
  subtitulo: string;
  grupo: GrupoDocumentoClinico;
  categoriaPersonalizada: string;
  exigeAssinaturaPaciente: boolean;
  corpoInicial: string;
  blocoDeclaracao: string;
}

export const STARTERS_DOCUMENTOS_PERSONALIZAVEIS: StarterDocumentoRapido[] = [
  {
    id: 'em_branco',
    titulo: 'Documento em Branco',
    subtitulo: 'Folha A4 limpa com identidade visual da clínica pronta para redação livre',
    grupo: 'documentacao_complementar',
    categoriaPersonalizada: 'Documentos Personalizados',
    exigeAssinaturaPaciente: true,
    corpoInicial: `[DESCRIÇÃO DO DOCUMENTO]\nDescreva aqui o conteúdo do documento de forma clara e objetiva para o(a) paciente.`,
    blocoDeclaracao:
      'Declaro que li integralmente este documento, tive oportunidade de esclarecer minhas dúvidas e assino livremente em sinal de ciência e concordância.',
  },
  {
    id: 'declaracao_simples',
    titulo: 'Declaração de Comparecimento / Simples',
    subtitulo: 'Declaração objetiva para o paciente — sem campos clínicos obrigatórios',
    grupo: 'documentacao_complementar',
    categoriaPersonalizada: 'Declarações',
    exigeAssinaturaPaciente: false,
    corpoInicial: `[DECLARAÇÃO DE COMPARECIMENTO]\nDeclaro, para os devidos fins, que o(a) paciente {{nome_paciente}}, portador(a) do documento {{identificacao_paciente}}, compareceu a esta clínica odontológica na data de {{data_procedimento}} para atendimento profissional.\n\nHorário de permanência: _____ às _____.`,
    blocoDeclaracao: '',
  },
  {
    id: 'autorizacao_simples',
    titulo: 'Termo de Autorização Simples',
    subtitulo: 'Autorização personalizada para assinatura do paciente ou responsável',
    grupo: 'documentacao_complementar',
    categoriaPersonalizada: 'Autorizações',
    exigeAssinaturaPaciente: true,
    corpoInicial: `[OBJETO DA AUTORIZAÇÃO]\nEu, {{nome_paciente}}, autorizo expressamente a equipe clínica responsável a realizar o procedimento/ação descrita abaixo, após receber todos os esclarecimentos solicitados:\n\n• Objeto autorizado: _____________________________________________\n• Observações complementares: ___________________________________`,
    blocoDeclaracao:
      'Declaro que concedo esta autorização de forma livre, esclarecida e sem renúncia a quaisquer direitos legais.',
  },
  {
    id: 'formulario_checklist',
    titulo: 'Formulário / Checklist de Ciência Rápida',
    subtitulo: 'Formulário com caixas de seleção e campos de preenchimento simples',
    grupo: 'documentacao_complementar',
    categoriaPersonalizada: 'Formulários',
    exigeAssinaturaPaciente: true,
    corpoInicial: `[CONFERÊNCIA E CIÊNCIA]\n[ ] Recebi as informações e orientações sobre o atendimento.\n[ ] Conferi meus dados cadastrais e de contato.\n[ ] Tive oportunidade de esclarecer todas as minhas dúvidas.\n\nObservações adicionais: _____________________________________________`,
    blocoDeclaracao:
      'Confirmo as informações assinaladas acima e declaro ciência do atendimento prestado.',
  },
];

/**
 * Calcula métricas de eficiência (campos obrigatórios vazios, digitação manual estimada,
 * cliques estimados e tempo estimado de emissão) para auditoria antes/depois.
 */
export function calcularMetricasEficienciaModelo(params: {
  camposModelo: CampoVariavelModelo[];
  valoresHidratados: Record<string, string>;
  modoRapido?: boolean;
}): {
  totalCamposModelo: number;
  obrigatoriosConfigurados: number;
  obrigatoriosAindaPendentes: number;
  camposPrePreenchidosAutomaticamente: number;
  cliquesEstimados: number;
  tempoEstimadoSegundos: number;
} {
  const obrigatoriosConfigurados = params.camposModelo.filter(
    (c) => (c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional')) === 'obrigatorio'
  ).length;

  const obrigatoriosAindaPendentes = params.camposModelo.filter((c) => {
    const isObrig = (c.modoObrigatoriedade || (c.obrigatorio ? 'obrigatorio' : 'opcional')) === 'obrigatorio';
    return isObrig && !String(params.valoresHidratados[c.chave] || '').trim();
  }).length;

  const camposPrePreenchidosAutomaticamente = params.camposModelo.filter((c) =>
    Boolean(String(params.valoresHidratados[c.chave] || '').trim())
  ).length;

  // Cliques base: abrir modal (1) + escolher modelo (1) + confirmar revisão (1) + emitir e assinar (1)
  // + 1 clique/foco por campo obrigatório ainda pendente (+1 clique de avanço de etapa se não for modo rápido)
  const cliquesEstimados =
    (params.modoRapido ? 4 : 6) + obrigatoriosAindaPendentes;

  // Tempo estimado: 12s de conferência rápida + 18s por campo obrigatório que exige digitação manual
  const tempoEstimadoSegundos =
    (params.modoRapido ? 15 : 25) + obrigatoriosAindaPendentes * 18;

  return {
    totalCamposModelo: params.camposModelo.length,
    obrigatoriosConfigurados,
    obrigatoriosAindaPendentes,
    camposPrePreenchidosAutomaticamente,
    cliquesEstimados,
    tempoEstimadoSegundos,
  };
}
