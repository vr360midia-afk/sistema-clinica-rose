import { hojeIsoMaceio } from '@/utils/dateMaceio';
/**
 * V4.5.0 — MOTOR CANÔNICO DE ESTADOS INDEPENDENTES DA FICHA CLÍNICA,
 * ELEGIBILIDADE DE ORÇAMENTO E AGRUPAMENTO UNIFICADO DE ATENDIMENTO
 *
 * Princípios obrigatórios:
 * 1. Situação clínica, comercial, financeira e documental são 100% independentes.
 * 2. Pagamento/quitação JAMAIS determina conclusão clínica; conclusão clínica JAMAIS determina quitação financeira.
 * 3. Fonte oficial única: lê diretamente de tratamentos_procedimentos, orcamentos, documentos_clinicos (contratos),
 *    transacoes (financeiro) e documentos_clinicos_central (MOD-28).
 * 4. Procedimentos já contratados, em orçamento aprovado, com contrato pendente, pré-existentes ou sem cobrança
 *    JAMAIS entram como elegíveis para "Gerar Orçamento".
 * 5. Agrupamento de atendimento usa identificador explícito (atendimento_grupo_id / prontuario_id) + paciente,
 *    NUNCA apenas a data — permitindo dois atendimentos distintos do mesmo paciente no mesmo dia.
 */

import type { Orcamento } from '@/hooks/useOrcamentos';
import type { DocumentoClinico } from '@/hooks/useDocumentosClinicos';
import type { DocumentoClinicoCentral } from '@/utils/centralDocumentosClinicosEngine';
import type {
  ProcedimentoTratamento,
  SessaoTratamento,
  StatusProcedimentoTratamento,
} from '@/types/tratamento';
import { calcularSaldosOrcamentos } from '@/utils/orcamentoSaldo';
import {
  documentoTemAssinaturaPaciente,
  resolverEstadoFluxoContratual,
} from '@/utils/contratoStatusOficial';

// =============================================================================
// 1. TIPOS CANÔNICOS DAS 4 SITUAÇÕES INDEPENDENTES
// =============================================================================

export type SituacaoClinica =
  | 'planejado'
  | 'a_realizar'
  | 'em_andamento'
  | 'concluido'
  | 'pre_existente'
  | 'suspenso'
  | 'cancelado';

export type SituacaoComercial =
  | 'sem_orcamento'
  | 'orcamento_elaboracao'
  | 'orcamento_enviado'
  | 'aprovado_contrato_pendente'
  | 'contrato_aguardando_assinatura'
  | 'contratado'
  | 'sem_cobranca'
  | 'cancelado';

export type SituacaoFinanceira =
  | 'sem_cobranca'
  | 'a_receber'
  | 'parcialmente_pago'
  | 'quitado'
  | 'com_parcelas_vencidas';

export type SituacaoDocumentalSessao =
  | 'documento_nao_emitido'
  | 'aguardando_assinatura'
  | 'ciencia_assinada'
  | 'recusa_registrada'
  | 'assinatura_indisponivel';

export type SituacaoDocumentalProcedimento =
  | 'sem_sessoes'
  | SituacaoDocumentalSessao;

export interface EstadosIndependentesProcedimento {
  situacaoClinica: SituacaoClinica;
  labelClinica: string;
  situacaoComercial: SituacaoComercial;
  labelComercial: string;
  situacaoFinanceira: SituacaoFinanceira;
  labelFinanceira: string;
  situacaoDocumental: SituacaoDocumentalProcedimento;
  labelDocumental: string;
  /** True SOMENTE quando o procedimento realmente precisa de um novo orçamento */
  elegivelNovoOrcamento: boolean;
  orcamentoVinculado: Orcamento | null;
  contratoVinculado: DocumentoClinico | null;
  valorTotalOrcamento: number;
  valorPagoOrcamento: number;
  saldoAbertoOrcamento: number;
  parcelasVencidasQtd: number;
  sessoesRealizadasQtd: number;
  sessoesPlanejadasQtd: number;
  sessoesSemDocumentoQtd: number;
  sessoesAguardandoAssinaturaQtd: number;
  sessoesAssinadasQtd: number;
  documentosVinculados: DocumentoClinicoCentral[];
}

export const LABELS_SITUACAO_CLINICA: Record<SituacaoClinica, string> = {
  planejado: 'Planejado',
  a_realizar: 'A realizar',
  em_andamento: 'Em andamento',
  concluido: 'Concluído',
  pre_existente: 'Pré-existente',
  suspenso: 'Suspenso',
  cancelado: 'Cancelado',
};

export const LABELS_SITUACAO_COMERCIAL: Record<SituacaoComercial, string> = {
  sem_orcamento: 'Sem orçamento',
  orcamento_elaboracao: 'Orçamento em elaboração',
  orcamento_enviado: 'Orçamento enviado',
  aprovado_contrato_pendente: 'Orçamento aprovado — contrato pendente',
  contrato_aguardando_assinatura: 'Contrato emitido — aguardando assinatura',
  contratado: 'Contratado',
  sem_cobranca: 'Sem cobrança',
  cancelado: 'Cancelado',
};

export const LABELS_SITUACAO_FINANCEIRA: Record<SituacaoFinanceira, string> = {
  sem_cobranca: 'Sem cobrança',
  a_receber: 'A receber',
  parcialmente_pago: 'Parcialmente pago',
  quitado: 'Quitado',
  com_parcelas_vencidas: 'Com parcelas vencidas',
};

export const LABELS_SITUACAO_DOCUMENTAL: Record<SituacaoDocumentalProcedimento, string> = {
  sem_sessoes: 'Sem sessões realizadas',
  documento_nao_emitido: 'Realizada — documento não emitido',
  aguardando_assinatura: 'Realizada — aguardando assinatura',
  ciencia_assinada: 'Realizada — ciência assinada',
  recusa_registrada: 'Realizada — paciente recusou assinatura',
  assinatura_indisponivel: 'Realizada — assinatura indisponível',
};

// =============================================================================
// 2. RESOLUÇÃO DA SITUAÇÃO DOCUMENTAL DE CADA SESSÃO (SEÇÃO 11)
// =============================================================================

export function isSessaoRealizada(s: SessaoTratamento): boolean {
  return (
    s.status === 'realizada' ||
    s.status === 'aguardando_confirmacao' ||
    s.status === 'confirmada'
  );
}

export function encontrarDocumentoDaSessao(
  sessao: SessaoTratamento,
  documentosCentral: DocumentoClinicoCentral[]
): DocumentoClinicoCentral | null {
  const docs = documentosCentral || [];
  // 1. Vínculo direto por documento_ciencia_id
  if (sessao.documento_ciencia_id) {
    const direto = docs.find((d) => d.id === sessao.documento_ciencia_id);
    if (direto) return direto;
  }
  // 2. Vínculo 1:N via sessoesIds (documento unificado de atendimento)
  const porLista = docs.find(
    (d) =>
      d.status !== 'cancelado' &&
      d.status !== 'substituido' &&
      ((Array.isArray(d.sessoesIds) && d.sessoesIds.includes(sessao.id)) ||
        d.sessaoId === sessao.id)
  );
  if (porLista) return porLista;
  return null;
}

export function resolverSituacaoDocumentalSessao(
  sessao: SessaoTratamento,
  documentosCentral: DocumentoClinicoCentral[]
): {
  situacao: SituacaoDocumentalSessao;
  label: string;
  documento: DocumentoClinicoCentral | null;
} {
  const doc = encontrarDocumentoDaSessao(sessao, documentosCentral);

  if (sessao.status_assinatura_doc === 'assinatura_indisponivel' || sessao.justificativa_assinatura_indisponivel) {
    return {
      situacao: 'assinatura_indisponivel',
      label: LABELS_SITUACAO_DOCUMENTAL.assinatura_indisponivel,
      documento: doc,
    };
  }

  if (doc) {
    if (doc.status === 'concluido') {
      return {
        situacao: 'ciencia_assinada',
        label: LABELS_SITUACAO_DOCUMENTAL.ciencia_assinada,
        documento: doc,
      };
    }
    if (doc.status === 'recusa_registrada') {
      return {
        situacao: 'recusa_registrada',
        label: LABELS_SITUACAO_DOCUMENTAL.recusa_registrada,
        documento: doc,
      };
    }
    if (
      doc.status === 'assinatura_paciente_pendente' ||
      doc.status === 'assinatura_profissional_pendente'
    ) {
      return {
        situacao: 'aguardando_assinatura',
        label: LABELS_SITUACAO_DOCUMENTAL.aguardando_assinatura,
        documento: doc,
      };
    }
  }

  // Fallback seguro sobre o campo persistido na própria sessão
  const raw = String(sessao.status_assinatura_doc || '').toLowerCase();
  if (raw === 'assinado' || raw === 'ciencia_assinada' || raw === 'concluido') {
    return {
      situacao: 'ciencia_assinada',
      label: LABELS_SITUACAO_DOCUMENTAL.ciencia_assinada,
      documento: doc,
    };
  }
  if (raw === 'recusa_registrada') {
    return {
      situacao: 'recusa_registrada',
      label: LABELS_SITUACAO_DOCUMENTAL.recusa_registrada,
      documento: doc,
    };
  }
  if (raw === 'aguardando_paciente' || raw === 'aguardando_assinatura') {
    return {
      situacao: 'aguardando_assinatura',
      label: LABELS_SITUACAO_DOCUMENTAL.aguardando_assinatura,
      documento: doc,
    };
  }

  return {
    situacao: 'documento_nao_emitido',
    label: LABELS_SITUACAO_DOCUMENTAL.documento_nao_emitido,
    documento: doc,
  };
}

// =============================================================================
// 3. CÁLCULO DOS 4 ESTADOS INDEPENDENTES POR PROCEDIMENTO (SEÇÕES 1 E 2)
// =============================================================================

function mapearSituacaoClinica(
  status: StatusProcedimentoTratamento,
  sessoesRealizadas: number,
  temOrcamentoAprovadoOuContrato: boolean
): SituacaoClinica {
  if (status === 'concluido') return 'concluido';
  if (status === 'pre_existente') return 'pre_existente';
  if (status === 'cancelado') return 'cancelado';
  if (status === 'suspenso' || status === 'pausado') return 'suspenso';
  if (status === 'em_tratamento' || status === 'parcialmente_realizado' || sessoesRealizadas > 0) {
    return 'em_andamento';
  }
  return temOrcamentoAprovadoOuContrato ? 'a_realizar' : 'planejado';
}

function encontrarOrcamentoDoProcedimento(
  proc: ProcedimentoTratamento,
  orcamentos: Orcamento[]
): Orcamento | null {
  const lista = orcamentos || [];
  if (proc.orcamento_id) {
    const direto = lista.find((o) => o.id === proc.orcamento_id);
    if (direto) return direto;
  }
  // Verifica se algum orçamento (rascunho/enviado/aprovado) referencia explicitamente este procedimento
  const porItem = lista.find(
    (o) =>
      o.status !== 'cancelado' &&
      Array.isArray(o.itens) &&
      o.itens.some(
        (it: any) =>
          it?.tratamento_procedimento_id === proc.id ||
          it?.ficha_procedimento_id === proc.id
      )
  );
  return porItem || null;
}

function encontrarContratoDoOrcamento(
  orc: Orcamento | null,
  proc: ProcedimentoTratamento,
  contratos: DocumentoClinico[]
): DocumentoClinico | null {
  const lista = (contratos || []).filter((d) => d.tipo === 'contrato');
  if (proc.contrato_id) {
    const porProc = lista.find(
      (c) => c.id === proc.contrato_id || c.contratoId === proc.contrato_id || c.identificador === proc.contrato_id
    );
    if (porProc) return porProc;
  }
  if (orc) {
    if (orc.contratoId) {
      const porOrcCid = lista.find(
        (c) => c.id === orc.contratoId || c.contratoId === orc.contratoId || c.identificador === orc.contratoId
      );
      if (porOrcCid) return porOrcCid;
    }
    const porOrcId = lista.find((c) => c.orcamentoId === orc.id);
    if (porOrcId) return porOrcId;
  }
  return null;
}

export function calcularEstadosProcedimentosClinicos(params: {
  procedimentos: ProcedimentoTratamento[];
  orcamentos: Orcamento[];
  contratos: DocumentoClinico[];
  transacoes: any[];
  documentosCentral: DocumentoClinicoCentral[];
  hojeIso?: string;
}): Map<string, EstadosIndependentesProcedimento> {
  const mapa = new Map<string, EstadosIndependentesProcedimento>();
  const orcamentos = params.orcamentos || [];
  const contratos = params.contratos || [];
  const transacoes = params.transacoes || [];
  const docsCentral = params.documentosCentral || [];
  const hojeIso = params.hojeIso || hojeIsoMaceio();

  const saldosPorOrcamento = calcularSaldosOrcamentos(orcamentos, transacoes);

  for (const proc of params.procedimentos || []) {
    const sessoes = Array.isArray(proc.sessoes) ? proc.sessoes : [];
    const sessoesRealizadas = sessoes.filter(isSessaoRealizada);
    const sessoesPlanejadas = sessoes.filter((s) => s.status === 'prevista' || s.status === 'agendada');

    const orc = encontrarOrcamentoDoProcedimento(proc, orcamentos);
    const contrato = encontrarContratoDoOrcamento(orc, proc, contratos);

    // 1) Situação Comercial (baseada EXCLUSIVAMENTE em orçamento + contrato oficiais)
    let situacaoComercial: SituacaoComercial = 'sem_orcamento';
    const semCobranca =
      proc.tipo_valor === 'gratuito' ||
      proc.tipo_valor === 'incluido_tratamento' ||
      proc.status === 'pre_existente' ||
      proc.origem_clinica === 'pre_existente' ||
      proc.origem_clinica === 'manutencao' ||
      proc.origem_clinica === 'prontuario_adicional' ||
      (proc.origem_clinica as string) === 'adicional_atendimento';

    if (proc.status === 'cancelado') {
      situacaoComercial = 'cancelado';
    } else if (orc) {
      if (orc.status === 'cancelado' || orc.status === 'recusado') {
        situacaoComercial = semCobranca ? 'sem_cobranca' : 'sem_orcamento';
      } else if (orc.status === 'rascunho') {
        situacaoComercial = 'orcamento_elaboracao';
      } else if (orc.status === 'enviado') {
        situacaoComercial = 'orcamento_enviado';
      } else if (orc.status === 'aprovado') {
        if (!contrato) {
          situacaoComercial = 'aprovado_contrato_pendente';
        } else {
          const estadoFluxo = resolverEstadoFluxoContratual({ orcamento: orc, documentos: contratos });
          const stRaw = String(contrato.status || (contrato.itens as any)?.status || '').toLowerCase();
          if (estadoFluxo.contratoFinalizado || documentoTemAssinaturaPaciente(contrato) || stRaw === 'assinado' || stRaw === 'formalizado') {
            situacaoComercial = 'contratado';
          } else if (stRaw === 'cancelado') {
            situacaoComercial = 'aprovado_contrato_pendente';
          } else {
            situacaoComercial = 'contrato_aguardando_assinatura';
          }
        }
      }
    } else if (semCobranca || (proc.tipo_valor === 'nao_informado' && proc.origem_clinica !== 'ficha_clinica')) {
      situacaoComercial = 'sem_cobranca';
    } else if (proc.tipo_valor === 'contratado') {
      situacaoComercial = 'contratado';
    } else {
      situacaoComercial = 'sem_orcamento';
    }

    // 2) Situação Clínica (100% INDEPENDENTE do financeiro!)
    const temAprovOuContrato =
      situacaoComercial === 'contratado' ||
      situacaoComercial === 'contrato_aguardando_assinatura' ||
      situacaoComercial === 'aprovado_contrato_pendente';
    const situacaoClinica = mapearSituacaoClinica(proc.status, sessoesRealizadas.length, temAprovOuContrato);

    // 3) Situação Financeira (baseada EXCLUSIVAMENTE em saldos/transações oficiais)
    let situacaoFinanceira: SituacaoFinanceira = 'sem_cobranca';
    let valorTotalOrc = 0;
    let valorPagoOrc = 0;
    let saldoAbertoOrc = 0;
    let parcelasVencidasQtd = 0;

    if (
      orc &&
      orc.status === 'aprovado' &&
      proc.tipo_valor !== 'gratuito' &&
      proc.tipo_valor !== 'incluido_tratamento'
    ) {
      const saldoInfo = saldosPorOrcamento.get(orc.id);
      valorTotalOrc = saldoInfo ? saldoInfo.total : Number(orc.total || 0);
      valorPagoOrc = saldoInfo ? saldoInfo.pago : 0;
      saldoAbertoOrc = saldoInfo ? saldoInfo.saldo : valorTotalOrc;

      const transOrc = transacoes.filter((t) => t?.tipo === 'receita' && t?.orcamentoId === orc.id);
      parcelasVencidasQtd = transOrc.filter((t) => {
        const st = String(t?.status || '').toLowerCase().trim();
        if (st === 'pago' || st === 'quitado' || st === 'cancelado' || st === 'estornado' || st === 'parceria') {
          return false;
        }
        const venc = String(t?.dataVencimento || t?.data_vencimento || t?.data || '').slice(0, 10);
        return Boolean(venc) && venc < hojeIso;
      }).length;

      if (valorTotalOrc <= 0.01) {
        situacaoFinanceira = 'sem_cobranca';
      } else if (saldoAbertoOrc <= 0.01) {
        situacaoFinanceira = 'quitado';
      } else if (parcelasVencidasQtd > 0) {
        situacaoFinanceira = 'com_parcelas_vencidas';
      } else if (valorPagoOrc > 0.01) {
        situacaoFinanceira = 'parcialmente_pago';
      } else {
        situacaoFinanceira = 'a_receber';
      }
    }

    // 4) Situação Documental e de Assinatura
    let semDoc = 0;
    let aguardandoAss = 0;
    let assinadas = 0;
    let recusadas = 0;
    let indisponiveis = 0;
    const docsUnicos = new Map<string, DocumentoClinicoCentral>();

    for (const s of sessoesRealizadas) {
      const res = resolverSituacaoDocumentalSessao(s, docsCentral);
      if (res.documento) docsUnicos.set(res.documento.id, res.documento);
      if (res.situacao === 'documento_nao_emitido') semDoc++;
      else if (res.situacao === 'aguardando_assinatura') aguardandoAss++;
      else if (res.situacao === 'ciencia_assinada') assinadas++;
      else if (res.situacao === 'recusa_registrada') recusadas++;
      else if (res.situacao === 'assinatura_indisponivel') indisponiveis++;
    }

    // Também associa documentos diretamente ligados ao tratamentoProcedimentoId
    for (const d of docsCentral) {
      if (d.tratamentoProcedimentoId === proc.id && d.status !== 'cancelado' && d.status !== 'substituido') {
        docsUnicos.set(d.id, d);
      }
    }

    let situacaoDocumental: SituacaoDocumentalProcedimento = 'sem_sessoes';
    if (sessoesRealizadas.length > 0) {
      if (aguardandoAss > 0) situacaoDocumental = 'aguardando_assinatura';
      else if (semDoc > 0) situacaoDocumental = 'documento_nao_emitido';
      else if (assinadas > 0) situacaoDocumental = 'ciencia_assinada';
      else if (recusadas > 0) situacaoDocumental = 'recusa_registrada';
      else if (indisponiveis > 0) situacaoDocumental = 'assinatura_indisponivel';
    }

    // 5) Elegibilidade estrita para "Gerar Orçamento" (Seção 2)
    const elegivelNovoOrcamento =
      situacaoComercial === 'sem_orcamento' &&
      situacaoClinica !== 'pre_existente' &&
      situacaoClinica !== 'cancelado' &&
      proc.tipo_valor !== 'gratuito' &&
      proc.tipo_valor !== 'incluido_tratamento';

    mapa.set(proc.id, {
      situacaoClinica,
      labelClinica: LABELS_SITUACAO_CLINICA[situacaoClinica],
      situacaoComercial,
      labelComercial: LABELS_SITUACAO_COMERCIAL[situacaoComercial],
      situacaoFinanceira,
      labelFinanceira: LABELS_SITUACAO_FINANCEIRA[situacaoFinanceira],
      situacaoDocumental,
      labelDocumental: LABELS_SITUACAO_DOCUMENTAL[situacaoDocumental],
      elegivelNovoOrcamento,
      orcamentoVinculado: orc,
      contratoVinculado: contrato,
      valorTotalOrcamento: valorTotalOrc,
      valorPagoOrcamento: valorPagoOrc,
      saldoAbertoOrcamento: saldoAbertoOrc,
      parcelasVencidasQtd,
      sessoesRealizadasQtd: sessoesRealizadas.length,
      sessoesPlanejadasQtd: sessoesPlanejadas.length,
      sessoesSemDocumentoQtd: semDoc,
      sessoesAguardandoAssinaturaQtd: aguardandoAss,
      sessoesAssinadasQtd: assinadas,
      documentosVinculados: Array.from(docsUnicos.values()),
    });
  }

  return mapa;
}

// =============================================================================
// 4. ELEGIBILIDADE GLOBAL DE ORÇAMENTO E RESUMO FINANCEIRO DISCRETO (SEÇÃO 2)
// =============================================================================

export interface ResumoComercialFichaClinica {
  elegiveisParaOrcamento: ProcedimentoTratamento[];
  valorEstimadoElegiveis: number;
  deveExibirBotaoGerarOrcamento: boolean;
  orcamentoRascunhoVinculado: Orcamento | null;
  orcamentosEnviadosVinculados: Orcamento[];
  /** Texto discreto quando não há orçamento a gerar (sem banners grandes de cobrança!) */
  resumoFinanceiroDiscreto:
    | { tipo: 'quitado'; texto: string }
    | { tipo: 'saldo_aberto'; saldo: number; texto: string }
    | null;
}

export function calcularResumoComercialFichaClinica(params: {
  procedimentos: ProcedimentoTratamento[];
  estadosPorProc: Map<string, EstadosIndependentesProcedimento>;
  orcamentos: Orcamento[];
  transacoes: any[];
}): ResumoComercialFichaClinica {
  const elegiveis = (params.procedimentos || []).filter(
    (p) => params.estadosPorProc.get(p.id)?.elegivelNovoOrcamento === true
  );
  const valorEstimadoElegiveis = elegiveis.reduce(
    (acc, p) => acc + Math.max(0, Number(p.valor_aprovado || 0)),
    0
  );

  const rascunho =
    (params.orcamentos || []).find((o) => o.status === 'rascunho') || null;
  const enviados = (params.orcamentos || []).filter((o) => o.status === 'enviado');

  // Resumo financeiro discreto consolidado dos orçamentos aprovados do paciente
  const aprovados = (params.orcamentos || []).filter((o) => o.status === 'aprovado');
  let resumoFinanceiroDiscreto: ResumoComercialFichaClinica['resumoFinanceiroDiscreto'] = null;

  if (aprovados.length > 0) {
    const saldos = calcularSaldosOrcamentos(params.orcamentos || [], params.transacoes || []);
    let saldoTotalAberto = 0;
    let totalContratado = 0;
    for (const o of aprovados) {
      const s = saldos.get(o.id);
      totalContratado += s ? s.total : Number(o.total || 0);
      saldoTotalAberto += s ? s.saldo : Number(o.total || 0);
    }

    if (totalContratado > 0.01) {
      if (saldoTotalAberto <= 0.01) {
        resumoFinanceiroDiscreto = {
          tipo: 'quitado',
          texto: 'Tratamento contratado e quitado',
        };
      } else {
        const valorFmt = saldoTotalAberto.toLocaleString('pt-BR', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        resumoFinanceiroDiscreto = {
          tipo: 'saldo_aberto',
          saldo: saldoTotalAberto,
          texto: `Saldo em aberto: R$ ${valorFmt}`,
        };
      }
    }
  }

  return {
    elegiveisParaOrcamento: elegiveis,
    valorEstimadoElegiveis,
    deveExibirBotaoGerarOrcamento: elegiveis.length > 0,
    orcamentoRascunhoVinculado: rascunho,
    orcamentosEnviadosVinculados: enviados,
    resumoFinanceiroDiscreto,
  };
}

// =============================================================================
// 5. AGRUPAMENTO UNIFICADO DE ATENDIMENTO + PAYLOAD MOD-28 (SEÇÕES 7 E 10)
// =============================================================================

export interface SessaoComProcedimento {
  sessao: SessaoTratamento;
  procedimento: ProcedimentoTratamento;
  situacaoDoc: SituacaoDocumentalSessao;
  documento: DocumentoClinicoCentral | null;
}

export interface AtendimentoUnificadoGrupo {
  chaveGrupo: string;
  atendimentoGrupoId: string | null;
  prontuarioId: string | null;
  dataAtendimento: string;
  horaAtendimento: string | null;
  profissionalNome: string;
  itens: SessaoComProcedimento[];
  documentoUnificado: DocumentoClinicoCentral | null;
  podeEmitirDocumentoUnificado: boolean;
  possuiDocumentoAssinadoImutavel: boolean;
}

/**
 * Agrupa sessões realizadas pelo identificador oficial do atendimento (atendimento_grupo_id -> prontuario_id -> sessão),
 * preservando separadamente dois atendimentos distintos ocorridos no mesmo dia.
 */
export function agruparSessoesPorAtendimento(
  procedimentos: ProcedimentoTratamento[],
  documentosCentral: DocumentoClinicoCentral[]
): AtendimentoUnificadoGrupo[] {
  const grupos = new Map<string, SessaoComProcedimento[]>();

  for (const proc of procedimentos || []) {
    for (const s of proc.sessoes || []) {
      if (!isSessaoRealizada(s)) continue;
      const resDoc = resolverSituacaoDocumentalSessao(s, documentosCentral);
      const chave = s.atendimento_grupo_id
        ? `grp:${s.atendimento_grupo_id}`
        : s.prontuario_id
          ? `pront:${s.prontuario_id}`
          : s.documento_ciencia_id
            ? `doc:${s.documento_ciencia_id}`
            : `sess:${s.id}`;
      const arr = grupos.get(chave) || [];
      arr.push({
        sessao: s,
        procedimento: proc,
        situacaoDoc: resDoc.situacao,
        documento: resDoc.documento,
      });
      grupos.set(chave, arr);
    }
  }

  const resultado: AtendimentoUnificadoGrupo[] = [];
  for (const [chave, itens] of grupos.entries()) {
    const primeiro = itens[0];
    const docUnificado = itens.find((i) => i.documento)?.documento || null;
    const imutavel =
      docUnificado?.status === 'concluido' || docUnificado?.status === 'recusa_registrada';
    const temPendenteEmissao = itens.some((i) => i.situacaoDoc === 'documento_nao_emitido');

    resultado.push({
      chaveGrupo: chave,
      atendimentoGrupoId: primeiro.sessao.atendimento_grupo_id || null,
      prontuarioId: primeiro.sessao.prontuario_id || null,
      dataAtendimento: primeiro.sessao.data_realizada || primeiro.sessao.criado_em.slice(0, 10),
      horaAtendimento: primeiro.sessao.hora_realizada || null,
      profissionalNome: primeiro.sessao.profissional_nome || 'Profissional',
      itens,
      documentoUnificado: docUnificado,
      podeEmitirDocumentoUnificado: !imutavel && temPendenteEmissao,
      possuiDocumentoAssinadoImutavel: imutavel,
    });
  }

  return resultado.sort((a, b) => {
    const da = `${a.dataAtendimento}T${a.horaAtendimento || '00:00'}`;
    const db = `${b.dataAtendimento}T${b.horaAtendimento || '00:00'}`;
    return db.localeCompare(da);
  });
}

/**
 * Monta o payload estruturado do modelo oficial MOD-28 para um ou múltiplos procedimentos/sessões
 * de um mesmo atendimento, respeitando integralmente a imutabilidade de documentos já assinados.
 */
export function montarPayloadMod28AtendimentoUnificado(params: {
  itens: Array<{ procedimento: ProcedimentoTratamento; sessao: SessaoTratamento }>;
  dataAtendimentoIso?: string;
  atendimentoGrupoId?: string | null;
  prontuarioId?: string | null;
}): {
  dataIso: string;
  sessoesIds: string[];
  procedimentosPreSelecionados: Array<{ id: string; nome: string; dataRealizacao: string; origem: string }>;
  valoresPrePreenchidos: Record<string, string>;
  referencias: {
    prontuarioId: string | null;
    sessaoId: string | null;
    sessoesIds: string[];
    atendimentoGrupoId: string | null;
    tratamentoProcedimentoId: string | null;
    orcamentoId: string | null;
    modalidadeCiencia: 'individual_etapa' | 'consolidada_sessao';
  };
} {
  const itens = params.itens || [];
  const dataIso =
    params.dataAtendimentoIso ||
    itens[0]?.sessao?.data_realizada ||
    hojeIsoMaceio();

  const linhasProcedimentos = itens.map(({ procedimento, sessao }) => {
    const etapasTxt =
      Array.isArray(sessao.etapas_executadas) && sessao.etapas_executadas.length > 0
        ? ` (${sessao.etapas_executadas.map((e) => e.titulo).join(', ')})`
        : '';
    const elems =
      Array.isArray(sessao.elementos_dentarios) && sessao.elementos_dentarios.length > 0
        ? ` — Elementos: ${sessao.elementos_dentarios.join(', ')}`
        : procedimento.elementos_dentarios && procedimento.elementos_dentarios.length > 0
          ? ` — Elementos: ${procedimento.elementos_dentarios.join(', ')}`
          : '';
    return `• ${procedimento.procedimento_nome} — Sessão ${sessao.numero_sessao}${etapasTxt}${elems}`;
  });

  const etapasLista = itens.flatMap(({ procedimento, sessao }) =>
    (sessao.etapas_executadas || []).map((e) => `${procedimento.procedimento_nome}: ${e.titulo}`)
  );

  const elementosUnicos = Array.from(
    new Set(
      itens.flatMap(({ procedimento, sessao }) => [
        ...(sessao.elementos_dentarios || []),
        ...(procedimento.elementos_dentarios || []),
      ])
    )
  );
  const regioesUnicas = Array.from(
    new Set(
      itens
        .map(({ procedimento, sessao }) => sessao.regiao || procedimento.regiao || '')
        .map((r) => r.trim())
        .filter(Boolean)
    )
  );

  const evolucoesUnicas = Array.from(
    new Set(
      itens
        .map(({ procedimento, sessao }) => {
          const ev = (sessao.evolucao_clinica || sessao.descricao_atos || '').trim();
          return ev ? `${procedimento.procedimento_nome} (Sessão ${sessao.numero_sessao}): ${ev}` : '';
        })
        .filter(Boolean)
    )
  );

  const orientacoesUnicas = Array.from(
    new Set(
      itens
        .map(({ sessao }) => (sessao.orientacoes_fornecidas || '').trim())
        .filter(Boolean)
    )
  );

  const proximoRetorno =
    itens.map(({ sessao }) => sessao.proximo_atendimento).find(Boolean) || '';

  const sessoesIds = Array.from(new Set(itens.map((i) => i.sessao.id).filter(Boolean)));
  const modalidade = itens.length > 1 ? 'consolidada_sessao' : 'consolidada_sessao';

  return {
    dataIso,
    sessoesIds,
    procedimentosPreSelecionados: itens.map(({ procedimento, sessao }) => ({
      id: sessao.id,
      nome: `${procedimento.procedimento_nome} — Sessão ${sessao.numero_sessao}`,
      dataRealizacao: sessao.data_realizada || dataIso,
      origem: 'tratamento',
    })),
    valoresPrePreenchidos: {
      modalidade_atendimento:
        itens.length > 1
          ? `Registro unificado de atendimento (${itens.length} procedimentos/sessões)`
          : 'Registro de atendimento e ciência de sessão clínica',
      procedimentos_realizados: linhasProcedimentos.join('\n'),
      etapas_executadas:
        etapasLista.length > 0
          ? etapasLista.join('; ')
          : itens.map(({ procedimento, sessao }) => `${procedimento.procedimento_nome} — Sessão ${sessao.numero_sessao}`).join('; '),
      regiao_tratada:
        [
          regioesUnicas.join(', '),
          elementosUnicos.length > 0 ? `Elementos ${elementosUnicos.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join(' — ') || 'Conforme planejamento clínico',
      informacoes_atendimento:
        evolucoesUnicas.join('\n') || 'Atendimento clínico registrado conforme evolução no prontuário.',
      orientacoes_fornecidas:
        orientacoesUnicas.join('\n') || 'Orientações clínicas e cuidados pós-atendimento repassados ao paciente.',
      data_retorno: proximoRetorno || 'A definir conforme acompanhamento clínico',
    },
    referencias: {
      prontuarioId: params.prontuarioId || itens.find((i) => i.sessao.prontuario_id)?.sessao.prontuario_id || null,
      sessaoId: sessoesIds[0] || null,
      sessoesIds,
      atendimentoGrupoId:
        params.atendimentoGrupoId ||
        itens.find((i) => i.sessao.atendimento_grupo_id)?.sessao.atendimento_grupo_id ||
        null,
      tratamentoProcedimentoId: itens[0]?.procedimento.id || null,
      orcamentoId: itens.find((i) => i.procedimento.orcamento_id)?.procedimento.orcamento_id || null,
      modalidadeCiencia: modalidade,
    },
  };
}
