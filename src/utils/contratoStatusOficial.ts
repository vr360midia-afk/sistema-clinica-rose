import type { DocumentoClinico } from '@/hooks/useDocumentosClinicos';
import { construirUrlPublicaContrato } from '@/utils/contratoEngine';

export type EtapaFluxoContratualId =
  | 'orcamento_aprovado'
  | 'contrato_emitido'
  | 'assinatura_profissional'
  | 'assinatura_paciente'
  | 'contrato_finalizado';

export type ProximaAcaoContratualTipo =
  | 'emitir_contrato'
  | 'assinar_profissional'
  | 'enviar_paciente'
  | 'aguardando_paciente'
  | 'visualizar_assinado'
  | 'verificar_ambiguidade';

export interface EtapaFluxoContratual {
  id: EtapaFluxoContratualId;
  numero: number;
  titulo: string;
  tituloCurto: string;
  concluida: boolean;
  atual: boolean;
}

export interface EstadoFluxoContratualOficial {
  /** Documento contratual vigente resolvido deterministicamente */
  contratoVigente: DocumentoClinico | null;
  /** Todos os contratos candidatos encontrados para este orçamento */
  contratosCandidatos: DocumentoClinico[];
  /** Verdadeiro apenas se existirem múltiplos contratos formalizados distintos em conflito */
  temAmbiguidadeReal: boolean;
  idsDistintosContratos: string[];
  orcamentoAprovado: boolean;
  contratoEmitido: boolean;
  assinaturaProfissionalConcluida: boolean;
  assinaturaPacienteConcluida: boolean;
  contratoFinalizado: boolean;
  idContratoExibicao: string | null;
  versaoVigente: string;
  tokenContrato: string | null;
  linkContratoPublico: string | null;
  dataFormalizacao: string | Date | null;
  /** Rótulo canônico único exibido em TODAS as telas (cartão, modal, visualizador) */
  rotuloStatusPrincipal: string;
  tomStatus: 'emerald' | 'amber' | 'blue' | 'slate';
  proximaAcaoTipo: ProximaAcaoContratualTipo;
  proximaAcaoRotulo: string;
  etapas: EtapaFluxoContratual[];
}

function normalizarTexto(v: unknown): string {
  return String(v ?? '').trim().toLowerCase();
}

function extrairVersaoNumerica(doc: any): number {
  const snap = (doc?.itens && typeof doc.itens === 'object' ? doc.itens : {}) as any;
  const vSnap = Number(String(snap.versao || doc?.versao || '').replace(/[^\d.]/g, ''));
  if (Number.isFinite(vSnap) && vSnap > 0) return vSnap;
  const m = String(doc?.titulo || '').match(/v(\d+(?:\.\d+)?)/i);
  if (m) {
    const parsed = Number(m[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 1;
}

export function documentoTemAssinaturaProfissional(doc: any): boolean {
  if (!doc) return false;
  const snap = (doc.itens && typeof doc.itens === 'object' ? doc.itens : {}) as any;
  return Boolean(
    snap.assinaturaDentista?.assinaturaData ||
      snap.assinaturaDentista?.dataHora ||
      snap.statusAssinaturaDentista === 'assinado' ||
      snap.statusAssinaturaDentista === 'concluida' ||
      snap.status === 'aguardando_assinatura_paciente' ||
      snap.status === 'formalizado' ||
      snap.status === 'assinado' ||
      doc.status === 'aguardando_assinatura_paciente' ||
      doc.status === 'formalizado' ||
      doc.status === 'assinado' ||
      doc.conteudo?.assinaturaDentista
  );
}

export function documentoTemAssinaturaPaciente(doc: any): boolean {
  if (!doc) return false;
  const snap = (doc.itens && typeof doc.itens === 'object' ? doc.itens : {}) as any;
  return Boolean(
    doc.assinadoEm ||
      doc.assinado_em ||
      snap.assinaturaPaciente?.assinaturaData ||
      snap.assinaturaPaciente?.dataHora ||
      snap.statusAssinaturaPaciente === 'assinado' ||
      snap.statusAssinaturaPaciente === 'concluida' ||
      snap.status === 'assinado' ||
      snap.status === 'formalizado' ||
      doc.status === 'assinado' ||
      doc.status === 'formalizado' ||
      doc.conteudo?.assinaturaPaciente
  );
}

/**
 * Localiza e ordena deterministicamente os contratos persistidos vinculados a um orçamento.
 * Usada como FONTE ÚNICA DE VERDADE pelo cartão do orçamento, pela linha de acompanhamento
 * e pelo ContratoModal — eliminando divergências entre telas.
 */
export function selecionarContratosDoOrcamento(
  orcamento: any,
  documentos: DocumentoClinico[] = []
): DocumentoClinico[] {
  if (!orcamento || !Array.isArray(documentos) || documentos.length === 0) return [];

  const currentOrcId = normalizarTexto(orcamento.id);
  const orcContratoId = normalizarTexto(
    orcamento.contratoId ||
      orcamento.contrato_id ||
      orcamento.snapshotAprovacao?.contratoId ||
      orcamento.snapshot_aprovacao?.contratoId
  );

  const candidatos = documentos.filter((d: any) => {
    if (!d || d.tipo !== 'contrato') return false;
    const snap = (d.itens && typeof d.itens === 'object' ? d.itens : {}) as any;

    const dOrcId = normalizarTexto(d.orcamentoId || d.orcamento_id);
    const snapOrcId = normalizarTexto(snap.orcamentoId || snap.orcamento_id || snap.orcamento?.id);
    if (currentOrcId && (dOrcId === currentOrcId || snapOrcId === currentOrcId)) {
      return true;
    }

    if (orcContratoId) {
      const dId = normalizarTexto(d.id);
      const dIdent = normalizarTexto(d.identificador);
      const snapCid = normalizarTexto(snap.contratoId || snap.identificador);
      if (dId === orcContratoId || dIdent === orcContratoId || snapCid === orcContratoId) {
        return true;
      }
    }

    return false;
  });

  // Ordenação determinística: Formalizado Bilateral > Assinado Profissional > Maior Versão > Mais Recente
  candidatos.sort((a: any, b: any) => {
    const aPac = documentoTemAssinaturaPaciente(a);
    const bPac = documentoTemAssinaturaPaciente(b);
    if (aPac !== bPac) return aPac ? -1 : 1;

    const aDra = documentoTemAssinaturaProfissional(a);
    const bDra = documentoTemAssinaturaProfissional(b);
    if (aDra !== bDra) return aDra ? -1 : 1;

    const aVer = extrairVersaoNumerica(a);
    const bVer = extrairVersaoNumerica(b);
    if (aVer !== bVer) return bVer - aVer;

    const aTime = new Date(a.assinadoEm || a.atualizadoEm || a.criadoEm || 0).getTime();
    const bTime = new Date(b.assinadoEm || b.atualizadoEm || b.criadoEm || 0).getTime();
    return bTime - aTime;
  });

  return candidatos;
}

/**
 * Fonte única de verdade para o ciclo de vida contratual de um orçamento.
 * Deriva os 5 estados exclusivamente de dados persistidos (documento oficial + snapshot do orçamento).
 */
export function resolverEstadoFluxoContratual(params: {
  orcamento: any;
  documentos: DocumentoClinico[];
  pacienteNome?: string | null;
}): EstadoFluxoContratualOficial {
  const { orcamento, documentos, pacienteNome } = params;
  const orcamentoAprovado = Boolean(
    orcamento?.status === 'aprovado' || orcamento?.status === 'concluido'
  );

  const candidatos = selecionarContratosDoOrcamento(orcamento, documentos);
  const idsDistintosContratos = Array.from(
    new Set(
      candidatos
        .map((d: any) => (d.itens as any)?.contratoId || d.identificador || d.id)
        .filter(Boolean)
        .map((x) => String(x))
    )
  );

  // Ambiguidade real só existe se houver 2+ contratos FORMALIZADOS com IDs distintos
  // (contratos rascunho/substituídos NÃO devem esconder um contrato vigente assinado!)
  const formalizadosDistintos = Array.from(
    new Set(
      candidatos
        .filter((d) => documentoTemAssinaturaPaciente(d))
        .map((d: any) => (d.itens as any)?.contratoId || d.identificador || d.id)
        .filter(Boolean)
        .map((x) => String(x))
    )
  );
  const temAmbiguidadeReal = formalizadosDistintos.length > 1;

  const contratoVigente: DocumentoClinico | null = temAmbiguidadeReal
    ? null
    : candidatos[0] || null;

  const snapOrc = orcamento?.snapshotAprovacao || orcamento?.snapshot_aprovacao || {};
  const snapDoc = (contratoVigente?.itens && typeof contratoVigente.itens === 'object'
    ? contratoVigente.itens
    : {}) as any;

  const idContratoExibicao =
    (snapDoc?.contratoId as string) ||
    contratoVigente?.identificador ||
    orcamento?.contratoId ||
    snapOrc?.contratoId ||
    contratoVigente?.id ||
    null;

  const contratoEmitido = Boolean(contratoVigente || orcamento?.contratoId || snapOrc?.contratoId);

  const assinaturaProfissionalConcluida = Boolean(
    documentoTemAssinaturaProfissional(contratoVigente) ||
      orcamento?.assinaturaDraStatus === 'concluida' ||
      snapOrc?.assinaturaDraStatus === 'concluida' ||
      orcamento?.assinaturaPaciente?.assinaturaDraStatus === 'concluida' ||
      snapOrc?.assinaturaDentista
  );

  const assinaturaPacienteConcluida = Boolean(
    documentoTemAssinaturaPaciente(contratoVigente) ||
      orcamento?.assinaturaPacienteStatus === 'concluida' ||
      orcamento?.assinaturaPaciente?.assinaturaPacienteStatus === 'concluida' ||
      snapOrc?.assinaturaPaciente
  );

  const contratoFinalizado = Boolean(
    contratoEmitido && assinaturaProfissionalConcluida && assinaturaPacienteConcluida
  );

  const tokenContrato =
    snapDoc?.token ||
    (contratoVigente as any)?.tokenAssinatura ||
    orcamento?.contratoToken ||
    snapOrc?.contratoToken ||
    null;

  const linkContratoPublico =
    contratoEmitido && idContratoExibicao && tokenContrato
      ? construirUrlPublicaContrato({
          pacienteNome: pacienteNome || orcamento?.pacienteNome || 'Paciente',
          identificador: idContratoExibicao,
          token: tokenContrato,
        })
      : null;

  const dataFormalizacao =
    orcamento?.contratoFormalizadoEm ||
    orcamento?.assinaturaPaciente?.contratoFormalizadoEm ||
    snapDoc?.assinaturaPaciente?.dataHora ||
    contratoVigente?.assinadoEm ||
    null;

  const versaoVigente = String(snapDoc?.versao || contratoVigente?.versao || '1.0');

  let rotuloStatusPrincipal = 'Contrato pendente de emissão';
  let tomStatus: EstadoFluxoContratualOficial['tomStatus'] = 'slate';
  let proximaAcaoTipo: ProximaAcaoContratualTipo = 'emitir_contrato';
  let proximaAcaoRotulo = 'Emitir contrato';

  if (temAmbiguidadeReal) {
    rotuloStatusPrincipal = 'Múltiplos contratos formalizados — revisar em Documentos';
    tomStatus = 'amber';
    proximaAcaoTipo = 'verificar_ambiguidade';
    proximaAcaoRotulo = 'Revisar contratos';
  } else if (contratoFinalizado) {
    rotuloStatusPrincipal = 'Contrato finalizado (assinado por ambas as partes)';
    tomStatus = 'emerald';
    proximaAcaoTipo = 'visualizar_assinado';
    proximaAcaoRotulo = 'Visualizar contrato assinado';
  } else if (contratoEmitido && assinaturaProfissionalConcluida && !assinaturaPacienteConcluida) {
    rotuloStatusPrincipal = 'Assinado pela profissional • Aguardando paciente';
    tomStatus = 'blue';
    proximaAcaoTipo = linkContratoPublico ? 'enviar_paciente' : 'aguardando_paciente';
    proximaAcaoRotulo = linkContratoPublico ? 'Enviar contrato ao paciente' : 'Aguardando assinatura';
  } else if (contratoEmitido && !assinaturaProfissionalConcluida) {
    rotuloStatusPrincipal = 'Contrato emitido • Aguardando assinatura profissional';
    tomStatus = 'amber';
    proximaAcaoTipo = 'assinar_profissional';
    proximaAcaoRotulo = 'Assinar como profissional responsável';
  } else if (orcamentoAprovado) {
    rotuloStatusPrincipal = 'Orçamento aprovado • Pronto para emitir contrato';
    tomStatus = 'amber';
    proximaAcaoTipo = 'emitir_contrato';
    proximaAcaoRotulo = 'Emitir contrato';
  }

  const etapas: EtapaFluxoContratual[] = [
    {
      id: 'orcamento_aprovado',
      numero: 1,
      titulo: 'Orçamento aprovado',
      tituloCurto: 'Aprovado',
      concluida: orcamentoAprovado,
      atual: !orcamentoAprovado,
    },
    {
      id: 'contrato_emitido',
      numero: 2,
      titulo: 'Contrato emitido',
      tituloCurto: 'Emitido',
      concluida: contratoEmitido,
      atual: orcamentoAprovado && !contratoEmitido,
    },
    {
      id: 'assinatura_profissional',
      numero: 3,
      titulo: 'Assinatura profissional',
      tituloCurto: 'Dra.',
      concluida: assinaturaProfissionalConcluida,
      atual: contratoEmitido && !assinaturaProfissionalConcluida,
    },
    {
      id: 'assinatura_paciente',
      numero: 4,
      titulo: 'Assinatura do paciente',
      tituloCurto: 'Paciente',
      concluida: assinaturaPacienteConcluida,
      atual: contratoEmitido && assinaturaProfissionalConcluida && !assinaturaPacienteConcluida,
    },
    {
      id: 'contrato_finalizado',
      numero: 5,
      titulo: 'Contrato finalizado',
      tituloCurto: 'Finalizado',
      concluida: contratoFinalizado,
      atual: contratoFinalizado,
    },
  ];

  return {
    contratoVigente,
    contratosCandidatos: candidatos,
    temAmbiguidadeReal,
    idsDistintosContratos,
    orcamentoAprovado,
    contratoEmitido,
    assinaturaProfissionalConcluida,
    assinaturaPacienteConcluida,
    contratoFinalizado,
    idContratoExibicao,
    versaoVigente,
    tokenContrato,
    linkContratoPublico,
    dataFormalizacao,
    rotuloStatusPrincipal,
    tomStatus,
    proximaAcaoTipo,
    proximaAcaoRotulo,
    etapas,
  };
}
