import { dataParaIsoMaceio } from '@/utils/dateMaceio';
/**
 * V4.3.2 — MOTOR DE INTEGRIDADE, AUDITORIA E SIMULAÇÃO SEGURA (SOMENTE LEITURA)
 *
 * Princípios obrigatórios:
 * - Estritamente SOMENTE LEITURA: jamais altera orçamentos, contratos, assinaturas ou transações.
 * - Não classifica automaticamente todo registro legado como erro nem valores idênticos como prova de duplicidade.
 * - Calcula impactos financeiros separadamente e SEM dupla contagem entre categorias.
 * - Sanitiza relatórios técnicos exportáveis removendo dados pessoais e clínicos (LGPD).
 * - Prepara visão de prontidão para implantação futura do Marco Zero financeiro (sem ativá-lo).
 */

export type CategoriaIntegridade =
  | 'orcamentos_inconsistentes'
  | 'contratos_sem_vinculo'
  | 'contratos_nao_localizados'
  | 'possiveis_duplicidades_financeiras'
  | 'receitas_sem_aprovacao'
  | 'divergencias_valores'
  | 'documentos_sem_arquivo'
  | 'parcelas_sem_obrigacao'
  | 'assinaturas_incompletas'
  | 'registros_legados';

export type GravidadeIntegridade = 'critica' | 'alta' | 'media' | 'informativa';

export type EstadoClassificacaoIntegridade =
  | 'pendente_analise'
  | 'suspeita_inconsistencia'
  | 'inconsistencia_confirmada'
  | 'registro_legado_valido'
  | 'divergencia_justificada'
  | 'regularizacao_planejada'
  | 'regularizado';

export const LABELS_CATEGORIA_INTEGRIDADE: Record<CategoriaIntegridade, string> = {
  orcamentos_inconsistentes: 'Orçamentos inconsistentes',
  contratos_sem_vinculo: 'Contratos sem vínculo',
  contratos_nao_localizados: 'Contratos não localizados',
  possiveis_duplicidades_financeiras: 'Possíveis duplicidades financeiras',
  receitas_sem_aprovacao: 'Receitas sem aprovação',
  divergencias_valores: 'Divergências de valores',
  documentos_sem_arquivo: 'Documentos sem arquivo no Storage',
  parcelas_sem_obrigacao: 'Parcelas sem obrigação válida',
  assinaturas_incompletas: 'Assinaturas incompletas',
  registros_legados: 'Registros legados',
};

export const LABELS_ESTADO_CLASSIFICACAO: Record<EstadoClassificacaoIntegridade, string> = {
  pendente_analise: 'Pendente de análise',
  suspeita_inconsistencia: 'Suspeita de inconsistência',
  inconsistencia_confirmada: 'Inconsistência confirmada',
  registro_legado_valido: 'Registro legado válido',
  divergencia_justificada: 'Divergência justificada',
  regularizacao_planejada: 'Regularização planejada',
  regularizado: 'Regularizado',
};

export interface OrcamentoAuditoriaRow {
  id: string;
  paciente_id?: string | null;
  paciente_nome?: string | null;
  titulo?: string | null;
  status?: string | null;
  total?: number | null;
  desconto?: number | null;
  itens?: any[] | null;
  formas_pagamento?: string | null;
  condicao_escolhida?: any | null;
  contrato_id?: string | null;
  contrato_token?: string | null;
  versao?: number | null;
  criado_em?: string | null;
  atualizado_em?: string | null;
  aprovado_em?: string | null;
  assinatura_paciente?: any | null;
  ocultar_valor_total?: boolean | null;
}

export interface DocumentoClinicoAuditoriaRow {
  id: string;
  paciente_id?: string | null;
  tipo?: string | null;
  titulo?: string | null;
  identificador?: string | null;
  assinado_em?: string | null;
  criado_em?: string | null;
  valor_total?: number | null;
  itens?: any | null;
}

export interface TransacaoAuditoriaRow {
  id: string;
  orcamento_id?: string | null;
  paciente_id?: string | null;
  tipo?: string | null;
  status?: string | null;
  valor?: number | null;
  valor_liquido?: number | null;
  taxa_cartao_valor?: number | null;
  taxa_cartao_percentual?: number | null;
  metodo_pagamento?: string | null;
  parcelas?: number | null;
  data?: string | null;
  vencimento?: string | null;
  data_liquidacao?: string | null;
  criado_em?: string | null;
  descricao?: string | null;
  categoria?: string | null;
  conta_financeira_id?: string | null;
  obrigacao_id?: string | null;
}

export interface RegistroRelacionadoResumo {
  tipo: 'orcamento' | 'contrato' | 'transacao' | 'storage';
  idCurto: string;
  idCompleto: string;
  titulo: string;
  status: string;
  valor?: number | null;
  dataRef?: string | null;
  detalhes: Record<string, string | number | boolean | null>;
}

export interface OcorrenciaIntegridade {
  id: string;
  categoria: CategoriaIntegridade;
  gravidade: GravidadeIntegridade;
  estadoPadrao: EstadoClassificacaoIntegridade;
  titulo: string;
  resumo: string;
  explicacaoTecnica: string;
  recomendacaoInvestigacao: string;
  dataReferencia: string | null;
  orcamentoId?: string | null;
  orcamentoCurto?: string | null;
  pacienteCodigoAnonimo: string;
  pacienteNomeInterno?: string | null;
  valorNominalEnvolvido: number;
  valorSuspeitoPotencial: number;
  isLegado: boolean;
  registrosLadoALado: {
    orcamento: RegistroRelacionadoResumo | null;
    contratos: RegistroRelacionadoResumo[];
    transacoes: RegistroRelacionadoResumo[];
  };
  metadados: Record<string, any>;
}

export interface ResumoFinanceiroAuditoria {
  valorNominalOrcamentosEnvolvidos: number;
  valorTransacoesSuspeitasUnicas: number;
  valorTransacoesEfetivamenteRecebidas: number;
  valorParcelasPendentes: number;
  possiveisReceitasDuplicadasTotal: number;
  possiveisReceitasDuplicadasPagas: number;
  possiveisReceitasDuplicadasPendentes: number;
  possiveisTaxasDuplicadasValor: number;
  possiveisTaxasDuplicadasQtd: number;
  receitasSemAprovacaoTotal: number;
  intersecaoDuplicidadeESemAprovacao: number;
  impactoPotencialFaturamento: number;
  impactoPotencialContasAReceber: number;
  impactoPotencialDRE: number;
  impactoPotencialSaldoFinanceiro: number;
}

export interface ProntidaoMarcoZeroResumo {
  marcoZeroAtivo: false;
  totalOcorrenciasAbertas: number;
  itensPreservarHistorico: {
    recebimentosAnterioresQtd: number;
    recebimentosAnterioresValor: number;
    contasAReceberPendentesQtd: number;
    contasAReceberPendentesValor: number;
    contasAPagarPendentesQtd: number;
    contasAPagarPendentesValor: number;
    contratosTotal: number;
    contratosAssinados: number;
    assinaturasIncompletas: number;
    documentosClinicosTotal: number;
  };
  alertasPreMarcoZero: string[];
}

export interface SimulacaoRegularizacao {
  ocorrenciaId: string;
  somenteLeitura: true;
  executouMutacao: false;
  categoria: CategoriaIntegridade;
  situacaoAtual: string[];
  alteracaoProposta: string[];
  impactoFinanceiro: {
    faturamentoComercial: number;
    contasAReceber: number;
    dre: number;
    saldoCaixa: number;
    observacao: string;
  };
  registrosAfetados: Array<{ tabela: string; idCurto: string; papel: string }>;
  dependencias: string[];
  riscos: string[];
  reversibilidade: 'alta' | 'media' | 'restrita_juridica';
  reversibilidadeExplicacao: string;
  requisitosExecucaoFutura: string[];
}

export interface ResultadoAuditoriaIntegridade {
  executadoEm: string;
  somenteLeitura: true;
  contadoresPorCategoria: Record<CategoriaIntegridade, number>;
  totalOcorrencias: number;
  totalOrcamentosAuditados: number;
  totalContratosAuditados: number;
  totalTransacoesAuditadas: number;
  resumoFinanceiro: ResumoFinanceiroAuditoria;
  prontidaoMarcoZero: ProntidaoMarcoZeroResumo;
  ocorrencias: OcorrenciaIntegridade[];
}

const r2 = (n: number | null | undefined): number => Number(Number(n || 0).toFixed(2));
const shortId = (id?: string | null): string => (id ? String(id).slice(0, 8).toLowerCase() : '—');
const isoDate = (v?: string | null): string | null => {
  if (!v) return null;
  try {
    return dataParaIsoMaceio(v);
  } catch {
    return String(v).slice(0, 10);
  }
};

export function executarAuditoriaIntegridadeSomenteLeitura(params: {
  orcamentos: OrcamentoAuditoriaRow[];
  documentos: DocumentoClinicoAuditoriaRow[];
  transacoes: TransacaoAuditoriaRow[];
  storagePathsExistentes?: Set<string> | null;
}): ResultadoAuditoriaIntegridade {
  const { orcamentos = [], documentos = [], transacoes = [], storagePathsExistentes = null } = params;

  const pacAnonMap = new Map<string, string>();
  const anonPac = (pid?: string | null): string => {
    if (!pid) return 'SEM-PAC';
    if (!pacAnonMap.has(pid)) {
      pacAnonMap.set(pid, `PAC-${String(pacAnonMap.size + 1).padStart(2, '0')}`);
    }
    return pacAnonMap.get(pid)!;
  };

  const contratos = documentos.filter((d) => String(d.tipo || '').toLowerCase().includes('contrato'));
  const txsAtivas = transacoes.filter((t) => String(t.status || '').toLowerCase() !== 'cancelado');

  const findContratosByOrc = (o: OrcamentoAuditoriaRow): DocumentoClinicoAuditoriaRow[] => {
    const oid = String(o.id || '').toLowerCase();
    const cid = String(o.contrato_id || '').toLowerCase();
    return contratos.filter((d) => {
      const it = (d.itens || {}) as any;
      const dOrc = String(it.orcamentoId || it.orcamento?.id || '').toLowerCase();
      const dCid = String(d.identificador || it.contratoId || '').toLowerCase();
      if (dOrc && dOrc === oid) return true;
      if (cid && (dCid === cid || String(d.id || '').toLowerCase() === cid)) return true;
      return false;
    });
  };

  const findTxsByOrc = (orcId: string): TransacaoAuditoriaRow[] =>
    txsAtivas.filter((t) => String(t.orcamento_id || '') === String(orcId));

  const toOrcResumo = (o: OrcamentoAuditoriaRow): RegistroRelacionadoResumo => ({
    tipo: 'orcamento',
    idCurto: shortId(o.id),
    idCompleto: o.id,
    titulo: o.titulo || 'Plano de Tratamento',
    status: String(o.status || 'desconhecido'),
    valor: r2(o.total),
    dataRef: isoDate(o.aprovado_em || o.criado_em),
    detalhes: {
      desconto: r2(o.desconto),
      versao: Number(o.versao || 1),
      contratoIdCol: o.contrato_id || null,
      possuiCondicaoEstruturada: Boolean(o.condicao_escolhida && Object.keys(o.condicao_escolhida).length > 0),
      criadoEm: isoDate(o.criado_em),
      aprovadoEm: isoDate(o.aprovado_em),
    },
  });

  const toCtrResumo = (c: DocumentoClinicoAuditoriaRow): RegistroRelacionadoResumo => {
    const it = (c.itens || {}) as any;
    return {
      tipo: 'contrato',
      idCurto: shortId(c.id),
      idCompleto: c.id,
      titulo: c.identificador || it.contratoId || c.titulo || 'Contrato',
      status: String(it.status || (c.assinado_em ? 'formalizado' : 'emitido')),
      valor: c.valor_total != null ? r2(c.valor_total) : it.financeiro?.valorTotal != null ? r2(it.financeiro.valorTotal) : null,
      dataRef: isoDate(c.assinado_em || c.criado_em),
      detalhes: {
        assinaturaProfissional: Boolean(it.assinaturaDentista?.assinaturaData || it.statusAssinaturaDentista === 'assinado'),
        assinaturaPaciente: Boolean(c.assinado_em || it.assinaturaPaciente?.assinaturaData),
        pdfPath: it.pdfPath || null,
      },
    };
  };

  const toTxResumo = (t: TransacaoAuditoriaRow): RegistroRelacionadoResumo => ({
    tipo: 'transacao',
    idCurto: shortId(t.id),
    idCompleto: t.id,
    titulo: t.descricao || (t.tipo === 'despesa' ? 'Despesa' : 'Receita'),
    status: String(t.status || 'pendente'),
    valor: r2(t.valor),
    dataRef: isoDate(t.vencimento || t.data),
    detalhes: {
      tipo: String(t.tipo || 'receita'),
      metodo: t.metodo_pagamento || 'não informado',
      valorLiquido: t.valor_liquido != null ? r2(t.valor_liquido) : null,
      taxaCartaoValor: t.taxa_cartao_valor != null ? r2(t.taxa_cartao_valor) : null,
      taxaCartaoPerc: t.taxa_cartao_percentual != null ? r2(t.taxa_cartao_percentual) : null,
      contaVinculada: Boolean(t.conta_financeira_id),
      criadoEm: t.criado_em || null,
    },
  });

  const ocorrencias: OcorrenciaIntegridade[] = [];
  const orcsEnvolvidosSet = new Set<string>();
  const txsSuspeitasIds = new Set<string>();

  let possiveisReceitasDuplicadasTotal = 0;
  let possiveisReceitasDuplicadasPagas = 0;
  let receitasSemAprovacaoTotal = 0;
  let receitasSemAprovacaoPagas = 0;
  let intersecaoDupSemAprovTotal = 0;
  let intersecaoDupSemAprovPagas = 0;

  // 1. Auditoria por orçamento
  for (const o of orcamentos) {
    const statusNorm = String(o.status || '').toLowerCase();
    const isAprovado = statusNorm === 'aprovado';
    const ctrs = findContratosByOrc(o);
    const txsO = findTxsByOrc(o.id);
    const receitasO = txsO.filter((t) => t.tipo === 'receita');
    const somaReceitas = r2(receitasO.reduce((s, t) => s + Number(t.valor || 0), 0));
    const totalOrc = r2(o.total);
    const itensArr = Array.isArray(o.itens) ? o.itens : [];
    const subItens = r2(
      itensArr.reduce((s, it) => s + (it?.bonus ? 0 : Number(it?.valor || 0) * Number(it?.quantidade || 1)), 0)
    );
    const temCondEstruturada = Boolean(o.condicao_escolhida && Object.keys(o.condicao_escolhida).length > 0);
    const fpJson = String(o.formas_pagamento || '').trim().startsWith('{');
    const isLegado = !temCondEstruturada && !fpJson;
    const pacCode = anonPac(o.paciente_id);

    const ladoALadoBase = {
      orcamento: toOrcResumo(o),
      contratos: ctrs.map(toCtrResumo),
      transacoes: txsO.slice(0, 30).map(toTxResumo),
    };

    if (isAprovado) {
      // A. Aprovado sem condição estruturada (orçamentos inconsistentes vs registro legado)
      if (!temCondEstruturada) {
        orcsEnvolvidosSet.add(o.id);
        ocorrencias.push({
          id: `orc_sem_cond_${shortId(o.id)}`,
          categoria: isLegado ? 'registros_legados' : 'orcamentos_inconsistentes',
          gravidade: isLegado ? 'informativa' : 'media',
          estadoPadrao: 'pendente_analise',
          titulo: isLegado
            ? `Registro legado sem proposta estruturada (ORC ${shortId(o.id)})`
            : `Orçamento aprovado sem condicao_escolhida (ORC ${shortId(o.id)})`,
          resumo: `Orçamento aprovado de R$ ${totalOrc.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} sem objeto estruturado em condicao_escolhida.`,
          explicacaoTecnica: isLegado
            ? 'Registro criado em versão anterior ao schema estruturado V3/V4 (condições em texto livre). Dados históricos insuficientes impedem validação automática integral, mas não configuram erro confirmado.'
            : 'Orçamento com JSON de condições presente em formas_pagamento, porém coluna condicao_escolhida não persistida.',
          recomendacaoInvestigacao:
            'Conferir o contrato/recebimentos vinculados antes de qualquer classificação. Jamais gerar contrato automático sem validação humana.',
          dataReferencia: isoDate(o.aprovado_em || o.criado_em),
          orcamentoId: o.id,
          orcamentoCurto: shortId(o.id),
          pacienteCodigoAnonimo: pacCode,
          pacienteNomeInterno: o.paciente_nome || null,
          valorNominalEnvolvido: totalOrc,
          valorSuspeitoPotencial: 0,
          isLegado,
          registrosLadoALado: ladoALadoBase,
          metadados: { fpJson, qtdReceitas: receitasO.length, somaReceitas },
        });
      }

      // B. Divergência interna subtotal - desconto != total
      if (!o.ocultar_valor_total && itensArr.length > 0 && Math.abs(r2(subItens - r2(o.desconto)) - totalOrc) > 0.05) {
        orcsEnvolvidosSet.add(o.id);
        ocorrencias.push({
          id: `div_sub_${shortId(o.id)}`,
          categoria: 'divergencias_valores',
          gravidade: 'alta',
          estadoPadrao: 'suspeita_inconsistencia',
          titulo: `Divergência entre subtotal/desconto e total (ORC ${shortId(o.id)})`,
          resumo: `Subtotal (R$ ${subItens.toFixed(2)}) - Desconto (R$ ${r2(o.desconto).toFixed(2)}) difere do total (R$ ${totalOrc.toFixed(2)}).`,
          explicacaoTecnica: 'A composição dos procedimentos menos o desconto não corresponde exatamente à coluna total do orçamento.',
          recomendacaoInvestigacao: 'Verificar se houve ajuste manual comercial ou acréscimo acordado antes de qualquer alteração.',
          dataReferencia: isoDate(o.aprovado_em || o.criado_em),
          orcamentoId: o.id,
          orcamentoCurto: shortId(o.id),
          pacienteCodigoAnonimo: pacCode,
          pacienteNomeInterno: o.paciente_nome || null,
          valorNominalEnvolvido: totalOrc,
          valorSuspeitoPotencial: r2(Math.abs(r2(subItens - r2(o.desconto)) - totalOrc)),
          isLegado,
          registrosLadoALado: ladoALadoBase,
          metadados: { subItens, desconto: r2(o.desconto), totalOrc },
        });
      }

      // C. Contrato não localizado
      if (ctrs.length === 0) {
        orcsEnvolvidosSet.add(o.id);
        const temRefQuebrada = Boolean(o.contrato_id);
        ocorrencias.push({
          id: `ctr_ausente_${shortId(o.id)}`,
          categoria: 'contratos_nao_localizados',
          gravidade: temRefQuebrada ? 'critica' : 'media',
          estadoPadrao: temRefQuebrada ? 'suspeita_inconsistencia' : 'pendente_analise',
          titulo: temRefQuebrada
            ? `Referência contratual ${o.contrato_id} não localizada (ORC ${shortId(o.id)})`
            : `Orçamento aprovado sem contrato localizado (ORC ${shortId(o.id)})`,
          resumo: temRefQuebrada
            ? `Orçamento aponta para ${o.contrato_id} (R$ ${totalOrc.toFixed(2)}), mas nenhum documento correspondente foi encontrado.`
            : `Orçamento aprovado de R$ ${totalOrc.toFixed(2)} sem registro correspondente em documentos_clinicos.`,
          explicacaoTecnica: temRefQuebrada
            ? 'A coluna contrato_id possui identificador preenchido, porém não há registro correspondente em documentos_clinicos nem arquivo correspondente confirmado. Não presumir que o contrato nunca existiu.'
            : 'Nenhum contrato localizado por orcamento_id ou contrato_id. Pode representar aprovação administrativa antiga sem emissão digital.',
          recomendacaoInvestigacao:
            'Pesquisar documentos físicos/arquivados do paciente antes de propor emissão ou retificação. Não gerar contrato com data retroativa fictícia.',
          dataReferencia: isoDate(o.aprovado_em || o.criado_em),
          orcamentoId: o.id,
          orcamentoCurto: shortId(o.id),
          pacienteCodigoAnonimo: pacCode,
          pacienteNomeInterno: o.paciente_nome || null,
          valorNominalEnvolvido: totalOrc,
          valorSuspeitoPotencial: 0,
          isLegado: !temCondEstruturada,
          registrosLadoALado: ladoALadoBase,
          metadados: { contratoIdCol: o.contrato_id || null, temRefQuebrada },
        });
      }

      // D. Contrato existe mas orcamentos.contrato_id está nulo
      if (!o.contrato_id && ctrs.length > 0) {
        orcsEnvolvidosSet.add(o.id);
        ocorrencias.push({
          id: `ctr_sem_vinc_${shortId(o.id)}`,
          categoria: 'contratos_sem_vinculo',
          gravidade: 'media',
          estadoPadrao: 'suspeita_inconsistencia',
          titulo: `Contrato existente sem vínculo referencial no orçamento (ORC ${shortId(o.id)})`,
          resumo: `Localizado(s) ${ctrs.length} contrato(s) em documentos_clinicos, mas orcamentos.contrato_id está vazio.`,
          explicacaoTecnica:
            'A fonte única de verdade (V4.3.0) exibe o status correto na interface, porém o ponteiro referencial orcamentos.contrato_id não foi gravado à época.',
          recomendacaoInvestigacao:
            'Confirmar qual documento corresponde à versão vigente assinada e planejar vínculo referencial sem alterar o contrato assinado.',
          dataReferencia: isoDate(o.aprovado_em || o.criado_em),
          orcamentoId: o.id,
          orcamentoCurto: shortId(o.id),
          pacienteCodigoAnonimo: pacCode,
          pacienteNomeInterno: o.paciente_nome || null,
          valorNominalEnvolvido: totalOrc,
          valorSuspeitoPotencial: 0,
          isLegado,
          registrosLadoALado: ladoALadoBase,
          metadados: { contratoDocIds: ctrs.map((c) => shortId(c.id)) },
        });
      }

      // E. Parcelas sem obrigação financeira válida (aprovado com total > 0 e 0 receitas vinculadas)
      if (totalOrc > 0.01 && receitasO.length === 0) {
        orcsEnvolvidosSet.add(o.id);
        ocorrencias.push({
          id: `sem_obrig_${shortId(o.id)}`,
          categoria: 'parcelas_sem_obrigacao',
          gravidade: 'alta',
          estadoPadrao: 'pendente_analise',
          titulo: `Orçamento aprovado sem obrigações financeiras vinculadas (ORC ${shortId(o.id)})`,
          resumo: `Valor contratado de R$ ${totalOrc.toFixed(2)} com 0 lançamentos vinculados na tabela transacoes.`,
          explicacaoTecnica:
            'Não existem parcelas/receitas persistidas ligadas a este orcamento_id. Os recebimentos podem estar em outro orçamento do mesmo paciente ou ainda não terem sido gerados.',
          recomendacaoInvestigacao:
            'Conferir se o paciente possui outro orçamento (ex.: substituído/cancelado) contendo os pagamentos antes de gerar novas parcelas.',
          dataReferencia: isoDate(o.aprovado_em || o.criado_em),
          orcamentoId: o.id,
          orcamentoCurto: shortId(o.id),
          pacienteCodigoAnonimo: pacCode,
          pacienteNomeInterno: o.paciente_nome || null,
          valorNominalEnvolvido: totalOrc,
          valorSuspeitoPotencial: totalOrc,
          isLegado,
          registrosLadoALado: ladoALadoBase,
          metadados: { totalOrc },
        });
      } else if (totalOrc > 0.01 && Math.abs(somaReceitas - totalOrc) > 0.05) {
        // F. Soma de receitas difere do total contratado
        orcsEnvolvidosSet.add(o.id);
        ocorrencias.push({
          id: `div_fin_${shortId(o.id)}`,
          categoria: 'divergencias_valores',
          gravidade: somaReceitas > totalOrc + 0.05 ? 'critica' : 'media',
          estadoPadrao: 'suspeita_inconsistencia',
          titulo: `Soma de receitas difere do valor contratado (ORC ${shortId(o.id)})`,
          resumo: `Receitas vinculadas somam R$ ${somaReceitas.toFixed(2)} frente ao total contratado de R$ ${totalOrc.toFixed(2)}.`,
          explicacaoTecnica:
            somaReceitas > totalOrc
              ? 'O somatório das receitas vinculadas excede o total contratado — forte indício de lançamentos duplicados ou lançamentos extras vinculados ao mesmo orçamento.'
              : 'O somatório das receitas vinculadas é inferior ao total contratado — pode indicar parcelamento parcial ainda não lançado ou pagamento registrado sem vínculo.',
          recomendacaoInvestigacao:
            'Cruzar datas de criação, comprovantes e conta bancária de destino antes de qualquer ajuste.',
          dataReferencia: isoDate(o.aprovado_em || o.criado_em),
          orcamentoId: o.id,
          orcamentoCurto: shortId(o.id),
          pacienteCodigoAnonimo: pacCode,
          pacienteNomeInterno: o.paciente_nome || null,
          valorNominalEnvolvido: totalOrc,
          valorSuspeitoPotencial: r2(Math.abs(somaReceitas - totalOrc)),
          isLegado,
          registrosLadoALado: ladoALadoBase,
          metadados: { totalOrc, somaReceitas, diferenca: r2(somaReceitas - totalOrc) },
        });
      }
    } else if (receitasO.length > 0) {
      // G. Orçamento NÃO aprovado com receitas vinculadas (Seção 4)
      orcsEnvolvidosSet.add(o.id);
      const pagasO = receitasO.filter((t) => String(t.status || '').toLowerCase() === 'pago');
      const somaPagas = r2(pagasO.reduce((s, t) => s + Number(t.valor || 0), 0));
      receitasSemAprovacaoTotal = r2(receitasSemAprovacaoTotal + somaReceitas);
      receitasSemAprovacaoPagas = r2(receitasSemAprovacaoPagas + somaPagas);
      for (const t of receitasO) txsSuspeitasIds.add(t.id);

      ocorrencias.push({
        id: `rec_sem_aprov_${shortId(o.id)}`,
        categoria: 'receitas_sem_aprovacao',
        gravidade: 'critica',
        estadoPadrao: 'suspeita_inconsistencia',
        titulo: `Orçamento "${statusNorm}" com ${receitasO.length} receita(s) vinculada(s) (ORC ${shortId(o.id)})`,
        resumo: `Status atual "${statusNorm}", porém possui R$ ${somaReceitas.toFixed(2)} em receitas vinculadas (R$ ${somaPagas.toFixed(2)} pagas).`,
        explicacaoTecnica:
          statusNorm === 'cancelado'
            ? 'Orçamento marcado como cancelado mantendo receitas ativas vinculadas. Pode representar recebimentos reais realizados antes do cancelamento/substituição por novo contrato.'
            : 'Orçamento ainda não aprovado formalmente no sistema, mas já possui receitas lançadas (possível fechamento administrativo antigo ou entrada antecipada).',
        recomendacaoInvestigacao:
          'Conferir se existe outro orçamento aprovado do mesmo paciente e validar no extrato se os recebimentos são reais. Jamais excluir receitas automaticamente.',
        dataReferencia: isoDate(o.atualizado_em || o.criado_em),
        orcamentoId: o.id,
        orcamentoCurto: shortId(o.id),
        pacienteCodigoAnonimo: pacCode,
        pacienteNomeInterno: o.paciente_nome || null,
        valorNominalEnvolvido: totalOrc,
        valorSuspeitoPotencial: somaReceitas,
        isLegado,
        registrosLadoALado: ladoALadoBase,
        metadados: { statusAtual: statusNorm, qtdReceitas: receitasO.length, somaReceitas, somaPagas },
      });
    }
  }

  // 2. Possíveis duplicidades financeiras (agrupamento por orçamento + tipo + valor + data + descrição)
  const gruposDupMap = new Map<string, TransacaoAuditoriaRow[]>();
  for (const t of txsAtivas) {
    if (!t.orcamento_id) continue;
    const key = `${t.orcamento_id}|${t.tipo || 'receita'}|${r2(t.valor)}|${isoDate(t.vencimento || t.data) || ''}|${String(t.descricao || '').trim().toLowerCase()}`;
    if (!gruposDupMap.has(key)) gruposDupMap.set(key, []);
    gruposDupMap.get(key)!.push(t);
  }

  // Consolida grupos por orçamento para exibição clara na Central (sem poluir com dezenas de cartões desconexos)
  const gruposPorOrc = new Map<string, Array<{ list: TransacaoAuditoriaRow[]; excesso: number; excessoPago: number; diffSeg: number }>>();
  for (const [, list] of gruposDupMap.entries()) {
    if (list.length <= 1) continue;
    const oid = String(list[0].orcamento_id);
    const valUnit = r2(list[0].valor);
    const excesso = r2(valUnit * (list.length - 1));
    const qtdPagas = list.filter((x) => String(x.status || '').toLowerCase() === 'pago').length;
    const excessoPago = r2(Math.max(0, qtdPagas - 1) * valUnit);
    const ts = list
      .map((x) => new Date(x.criado_em || x.data || 0).getTime())
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b);
    const diffSeg = ts.length >= 2 ? Math.round((ts[ts.length - 1] - ts[0]) / 1000) : 0;

    for (const tx of list) txsSuspeitasIds.add(tx.id);
    if (!gruposPorOrc.has(oid)) gruposPorOrc.set(oid, []);
    gruposPorOrc.get(oid)!.push({ list, excesso, excessoPago, diffSeg });

    const orcObj = orcamentos.find((o) => o.id === oid);
    if (list[0].tipo === 'receita') {
      possiveisReceitasDuplicadasTotal = r2(possiveisReceitasDuplicadasTotal + excesso);
      possiveisReceitasDuplicadasPagas = r2(possiveisReceitasDuplicadasPagas + excessoPago);
      if (orcObj && String(orcObj.status || '').toLowerCase() !== 'aprovado') {
        intersecaoDupSemAprovTotal = r2(intersecaoDupSemAprovTotal + excesso);
        intersecaoDupSemAprovPagas = r2(intersecaoDupSemAprovPagas + excessoPago);
      }
    }
  }

  for (const [oid, grupos] of gruposPorOrc.entries()) {
    orcsEnvolvidosSet.add(oid);
    const orcObj = orcamentos.find((o) => o.id === oid) || null;
    const pacCode = anonPac(orcObj?.paciente_id || grupos[0].list[0].paciente_id);
    const totalExcessoRec = r2(
      grupos.filter((g) => g.list[0].tipo === 'receita').reduce((s, g) => s + g.excesso, 0)
    );
    const totalExcessoDesp = r2(
      grupos.filter((g) => g.list[0].tipo === 'despesa').reduce((s, g) => s + g.excesso, 0)
    );
    const totalExcesso = r2(totalExcessoRec + totalExcessoDesp);
    const temClonesCurtoIntervalo = grupos.some((g) => g.diffSeg <= 120);
    const todasTxsGrupo = grupos.flatMap((g) => g.list);

    ocorrencias.push({
      id: `dup_fin_${shortId(oid)}`,
      categoria: 'possiveis_duplicidades_financeiras',
      gravidade: temClonesCurtoIntervalo ? 'critica' : 'alta',
      estadoPadrao: 'suspeita_inconsistencia',
      titulo: `Possível duplicidade financeira (${grupos.length} grupo(s) · ORC ${shortId(oid)})`,
      resumo: `${grupos.length} grupo(s) com mesma descrição/valor/data; excesso potencial de R$ ${totalExcessoRec.toFixed(2)} em receitas${totalExcessoDesp > 0 ? ` e R$ ${totalExcessoDesp.toFixed(2)} em despesas` : ''}.`,
      explicacaoTecnica: temClonesCurtoIntervalo
        ? 'Foram detectados lançamentos idênticos criados em intervalo curto (≤ 120s), forte indício técnico de duplicidade de importação/sincronização — ainda sujeito à conferência humana.'
        : 'Valores e datas idênticos foram detectados no mesmo orçamento. Valores iguais não provam duplicidade por si só (podem ser parcelas ou pagamentos distintos); requer conferência.',
      recomendacaoInvestigacao:
        'Conferir comprovantes bancários, timestamps de criação e saldo real antes de estornar ou arquivar qualquer lançamento duplicado.',
      dataReferencia: isoDate(todasTxsGrupo[0]?.vencimento || todasTxsGrupo[0]?.data),
      orcamentoId: oid,
      orcamentoCurto: shortId(oid),
      pacienteCodigoAnonimo: pacCode,
      pacienteNomeInterno: orcObj?.paciente_nome || null,
      valorNominalEnvolvido: r2(orcObj?.total),
      valorSuspeitoPotencial: totalExcesso,
      isLegado: !orcObj?.condicao_escolhida,
      registrosLadoALado: {
        orcamento: orcObj ? toOrcResumo(orcObj) : null,
        contratos: orcObj ? findContratosByOrc(orcObj).map(toCtrResumo) : [],
        transacoes: todasTxsGrupo.slice(0, 30).map(toTxResumo),
      },
      metadados: {
        qtdGrupos: grupos.length,
        totalExcessoRec,
        totalExcessoDesp,
        temClonesCurtoIntervalo,
      },
    });
  }

  // 3. Possíveis taxas duplicadas ou taxas > 35%
  const despesasTaxa = txsAtivas.filter(
    (t) =>
      t.tipo === 'despesa' &&
      /taxa|pagbank|pagseguro|stone|cielo|infinite|sumup|mercado pago|maquin/i.test(
        `${t.descricao || ''} ${t.categoria || ''}`
      )
  );
  const receitasDuplaTaxa = txsAtivas.filter(
    (r) =>
      r.tipo === 'receita' &&
      Number(r.taxa_cartao_valor || 0) > 0 &&
      Number(r.valor_liquido || 0) > 0 &&
      Number(r.valor_liquido) < Number(r.valor || 0) &&
      despesasTaxa.some(
        (d) =>
          (d.orcamento_id && d.orcamento_id === r.orcamento_id) ||
          Math.abs(Number(d.valor || 0) - Number(r.taxa_cartao_valor || 0)) < 0.05
      )
  );
  const possiveisTaxasDuplicadasValor = r2(
    receitasDuplaTaxa.reduce((s, r) => s + Number(r.taxa_cartao_valor || 0), 0)
  );

  // 4. Auditoria de contratos: assinaturas incompletas + documentos sem arquivo no Storage
  for (const c of contratos) {
    const it = (c.itens || {}) as any;
    const assDra = Boolean(it.assinaturaDentista?.assinaturaData || it.statusAssinaturaDentista === 'assinado');
    const assPac = Boolean(c.assinado_em || it.assinaturaPaciente?.assinaturaData);
    const pdfPath = it.pdfPath ? String(it.pdfPath).replace(/^\/+/, '') : null;
    const pacCode = anonPac(c.paciente_id);
    const orcIdRef = it.orcamentoId || null;
    const orcRel = orcIdRef ? orcamentos.find((o) => o.id === orcIdRef) || null : null;

    if (!assPac || !assDra) {
      ocorrencias.push({
        id: `ass_inc_${shortId(c.id)}`,
        categoria: 'assinaturas_incompletas',
        gravidade: !assDra ? 'media' : 'informativa',
        estadoPadrao: 'pendente_analise',
        titulo: `Assinatura incompleta (${c.identificador || it.contratoId || shortId(c.id)})`,
        resumo: `${!assDra && !assPac ? 'Sem assinatura da profissional e do paciente' : !assDra ? 'Assinatura profissional pendente' : 'Aguardando assinatura do paciente'}.`,
        explicacaoTecnica:
          'Documento contratual emitido em documentos_clinicos sem a formalização completa das duas partes.',
        recomendacaoInvestigacao:
          'Verificar se trata de versão substituída por retificação posterior ou de contrato realmente aguardando envio ao paciente.',
        dataReferencia: isoDate(c.criado_em),
        orcamentoId: orcIdRef,
        orcamentoCurto: orcIdRef ? shortId(orcIdRef) : null,
        pacienteCodigoAnonimo: pacCode,
        pacienteNomeInterno: orcRel?.paciente_nome || null,
        valorNominalEnvolvido: r2(c.valor_total ?? it.financeiro?.valorTotal ?? orcRel?.total),
        valorSuspeitoPotencial: 0,
        isLegado: !it.versao,
        registrosLadoALado: {
          orcamento: orcRel ? toOrcResumo(orcRel) : null,
          contratos: [toCtrResumo(c)],
          transacoes: orcRel ? findTxsByOrc(orcRel.id).slice(0, 15).map(toTxResumo) : [],
        },
        metadados: { assDra, assPac, statusContrato: it.status || null },
      });
    }

    if (pdfPath && storagePathsExistentes && !storagePathsExistentes.has(pdfPath.toLowerCase())) {
      ocorrencias.push({
        id: `doc_sem_arq_${shortId(c.id)}`,
        categoria: 'documentos_sem_arquivo',
        gravidade: 'alta',
        estadoPadrao: 'suspeita_inconsistencia',
        titulo: `PDF referenciado não encontrado no Storage (${c.identificador || it.contratoId || shortId(c.id)})`,
        resumo: `Referência ${pdfPath} não localizada na listagem do bucket documentos-pacientes.`,
        explicacaoTecnica:
          'O registro em documentos_clinicos aponta para um caminho de PDF no Storage que não foi retornado na listagem atual de metadados (verificado sem download de arquivos).',
        recomendacaoInvestigacao:
          'Confirmar se o arquivo foi arquivado sob outro caminho ou se o upload falhou após a assinatura. Nunca sobrescrever assinaturas.',
        dataReferencia: isoDate(c.assinado_em || c.criado_em),
        orcamentoId: orcIdRef,
        orcamentoCurto: orcIdRef ? shortId(orcIdRef) : null,
        pacienteCodigoAnonimo: pacCode,
        pacienteNomeInterno: orcRel?.paciente_nome || null,
        valorNominalEnvolvido: r2(c.valor_total ?? it.financeiro?.valorTotal ?? orcRel?.total),
        valorSuspeitoPotencial: 0,
        isLegado: false,
        registrosLadoALado: {
          orcamento: orcRel ? toOrcResumo(orcRel) : null,
          contratos: [toCtrResumo(c)],
          transacoes: [],
        },
        metadados: { pdfPath },
      });
    }
  }

  // Contadores por categoria
  const contadoresPorCategoria: Record<CategoriaIntegridade, number> = {
    orcamentos_inconsistentes: 0,
    contratos_sem_vinculo: 0,
    contratos_nao_localizados: 0,
    possiveis_duplicidades_financeiras: 0,
    receitas_sem_aprovacao: 0,
    divergencias_valores: 0,
    documentos_sem_arquivo: 0,
    parcelas_sem_obrigacao: 0,
    assinaturas_incompletas: 0,
    registros_legados: 0,
  };
  for (const oc of ocorrencias) {
    contadoresPorCategoria[oc.categoria]++;
  }

  // Resumo financeiro sem dupla contagem
  const orcsEnvolvidosUnicos = orcamentos.filter((o) => orcsEnvolvidosSet.has(o.id));
  const txsSuspeitasUnicas = txsAtivas.filter((t) => txsSuspeitasIds.has(t.id));
  const txsEnvolvidasUnicas = txsAtivas.filter(
    (t) => (t.orcamento_id && orcsEnvolvidosSet.has(t.orcamento_id)) || txsSuspeitasIds.has(t.id)
  );
  const possiveisReceitasDuplicadasPendentes = r2(possiveisReceitasDuplicadasTotal - possiveisReceitasDuplicadasPagas);
  const receitasSemAprovacaoPendentes = r2(receitasSemAprovacaoTotal - receitasSemAprovacaoPagas);
  const intersecaoPendentes = r2(intersecaoDupSemAprovTotal - intersecaoDupSemAprovPagas);

  const resumoFinanceiro: ResumoFinanceiroAuditoria = {
    valorNominalOrcamentosEnvolvidos: r2(orcsEnvolvidosUnicos.reduce((s, o) => s + Number(o.total || 0), 0)),
    valorTransacoesSuspeitasUnicas: r2(txsSuspeitasUnicas.reduce((s, t) => s + Number(t.valor || 0), 0)),
    valorTransacoesEfetivamenteRecebidas: r2(
      txsEnvolvidasUnicas.filter((t) => t.tipo === 'receita' && t.status === 'pago').reduce((s, t) => s + Number(t.valor || 0), 0)
    ),
    valorParcelasPendentes: r2(
      txsEnvolvidasUnicas.filter((t) => t.tipo === 'receita' && t.status !== 'pago').reduce((s, t) => s + Number(t.valor || 0), 0)
    ),
    possiveisReceitasDuplicadasTotal,
    possiveisReceitasDuplicadasPagas,
    possiveisReceitasDuplicadasPendentes,
    possiveisTaxasDuplicadasValor,
    possiveisTaxasDuplicadasQtd: receitasDuplaTaxa.length,
    receitasSemAprovacaoTotal,
    intersecaoDuplicidadeESemAprovacao: intersecaoDupSemAprovTotal,
    impactoPotencialFaturamento: r2(
      orcsEnvolvidosUnicos.filter((o) => String(o.status || '').toLowerCase() !== 'aprovado').reduce((s, o) => s + Number(o.total || 0), 0)
    ),
    impactoPotencialContasAReceber: r2(
      possiveisReceitasDuplicadasPendentes + Math.max(0, receitasSemAprovacaoPendentes - intersecaoPendentes)
    ),
    impactoPotencialDRE: r2(
      possiveisReceitasDuplicadasTotal + Math.max(0, receitasSemAprovacaoTotal - intersecaoDupSemAprovTotal)
    ),
    impactoPotencialSaldoFinanceiro: r2(
      possiveisReceitasDuplicadasPagas + Math.max(0, receitasSemAprovacaoPagas - intersecaoDupSemAprovPagas)
    ),
  };

  // Prontidão Marco Zero (Seção 11 — apenas informativo, nunca ativa o Marco Zero!)
  const recPagasTodas = txsAtivas.filter((t) => t.tipo === 'receita' && t.status === 'pago');
  const recPendTodas = txsAtivas.filter((t) => t.tipo === 'receita' && t.status !== 'pago');
  const despPendTodas = txsAtivas.filter((t) => t.tipo === 'despesa' && t.status !== 'pago');
  const contratosAssinadosTotal = contratos.filter(
    (c) => Boolean(c.assinado_em || (c.itens as any)?.assinaturaPaciente?.assinaturaData)
  ).length;

  const alertasPreMarcoZero: string[] = [];
  if (contadoresPorCategoria.possiveis_duplicidades_financeiras > 0) {
    alertasPreMarcoZero.push(
      `${contadoresPorCategoria.possiveis_duplicidades_financeiras} orçamento(s) com suspeita de duplicidade financeira devem ser revisados sem apagar histórico.`
    );
  }
  if (contadoresPorCategoria.receitas_sem_aprovacao > 0) {
    alertasPreMarcoZero.push(
      `${contadoresPorCategoria.receitas_sem_aprovacao} orçamento(s) não aprovado(s) possuem receitas vinculadas que exigem conferência antes do corte.`
    );
  }
  if (contadoresPorCategoria.parcelas_sem_obrigacao > 0) {
    alertasPreMarcoZero.push(
      `${contadoresPorCategoria.parcelas_sem_obrigacao} orçamento(s) aprovado(s) não possuem obrigações financeiras geradas em contas a receber.`
    );
  }
  if (receitasDuplaTaxa.length > 0) {
    alertasPreMarcoZero.push(
      `${receitasDuplaTaxa.length} lançamento(s) com possível desconto duplo de taxa de cartão (R$ ${possiveisTaxasDuplicadasValor.toFixed(2)}) mapeados para conferência.`
    );
  }
  if (alertasPreMarcoZero.length === 0) {
    alertasPreMarcoZero.push('Nenhuma pendência crítica de integridade impede o planejamento futuro do Marco Zero.');
  }

  const prontidaoMarcoZero: ProntidaoMarcoZeroResumo = {
    marcoZeroAtivo: false,
    totalOcorrenciasAbertas: ocorrencias.length,
    itensPreservarHistorico: {
      recebimentosAnterioresQtd: recPagasTodas.length,
      recebimentosAnterioresValor: r2(recPagasTodas.reduce((s, t) => s + Number(t.valor || 0), 0)),
      contasAReceberPendentesQtd: recPendTodas.length,
      contasAReceberPendentesValor: r2(recPendTodas.reduce((s, t) => s + Number(t.valor || 0), 0)),
      contasAPagarPendentesQtd: despPendTodas.length,
      contasAPagarPendentesValor: r2(despPendTodas.reduce((s, t) => s + Number(t.valor || 0), 0)),
      contratosTotal: contratos.length,
      contratosAssinados: contratosAssinadosTotal,
      assinaturasIncompletas: contadoresPorCategoria.assinaturas_incompletas,
      documentosClinicosTotal: documentos.length,
    },
    alertasPreMarcoZero,
  };

  // Ordena por gravidade (crítica -> alta -> média -> informativa)
  const ordemGrav: Record<GravidadeIntegridade, number> = { critica: 0, alta: 1, media: 2, informativa: 3 };
  ocorrencias.sort((a, b) => ordemGrav[a.gravidade] - ordemGrav[b.gravidade]);

  return {
    executadoEm: new Date().toISOString(),
    somenteLeitura: true,
    contadoresPorCategoria,
    totalOcorrencias: ocorrencias.length,
    totalOrcamentosAuditados: orcamentos.length,
    totalContratosAuditados: contratos.length,
    totalTransacoesAuditadas: transacoes.length,
    resumoFinanceiro,
    prontidaoMarcoZero,
    ocorrencias,
  };
}

/**
 * Seção 8 — Simulador de Regularização Estritamente Somente Leitura.
 * Jamais executa mutações; gera impacto detalhado, dependências, riscos e reversibilidade.
 */
export function simularRegularizacaoOcorrencia(ocorrencia: OcorrenciaIntegridade): SimulacaoRegularizacao {
  const afetados: Array<{ tabela: string; idCurto: string; papel: string }> = [];
  if (ocorrencia.registrosLadoALado.orcamento) {
    afetados.push({
      tabela: 'orcamentos',
      idCurto: ocorrencia.registrosLadoALado.orcamento.idCurto,
      papel: 'Orçamento de referência',
    });
  }
  for (const c of ocorrencia.registrosLadoALado.contratos) {
    afetados.push({ tabela: 'documentos_clinicos', idCurto: c.idCurto, papel: `Contrato (${c.status})` });
  }
  for (const t of ocorrencia.registrosLadoALado.transacoes.slice(0, 10)) {
    afetados.push({ tabela: 'transacoes', idCurto: t.idCurto, papel: `${t.detalhes.tipo} (${t.status})` });
  }

  const requisitosPadrao = [
    'Autorização administrativa expressa da responsável pela clínica',
    'Registro obrigatório de justificativa operacional/contábil',
    'Gravação em trilha de auditoria imutável (quem, quando, antes/depois)',
    'Backup criptografado atualizado antes de qualquer mutação futura',
  ];

  switch (ocorrencia.categoria) {
    case 'possiveis_duplicidades_financeiras': {
      const excRec = Number(ocorrencia.metadados?.totalExcessoRec || 0);
      const excDesp = Number(ocorrencia.metadados?.totalExcessoDesp || 0);
      return {
        ocorrenciaId: ocorrencia.id,
        somenteLeitura: true,
        executouMutacao: false,
        categoria: ocorrencia.categoria,
        situacaoAtual: [
          `Existem ${ocorrencia.metadados?.qtdGrupos || 1} grupo(s) de lançamentos idênticos no orçamento ${ocorrencia.orcamentoCurto}.`,
          `Excesso potencial identificado: R$ ${excRec.toFixed(2)} em receitas${excDesp > 0 ? ` e R$ ${excDesp.toFixed(2)} em despesas` : ''} (valor suspeito, não confirmado como prejuízo).`,
        ],
        alteracaoProposta: [
          'Após conferência com o extrato bancário, manter o lançamento original legítimo e marcar exclusivamente os clones confirmados como cancelados/estornados com justificativa.',
          'Jamais excluir fisicamente (hard delete) registros contábeis históricos.',
        ],
        impactoFinanceiro: {
          faturamentoComercial: 0,
          contasAReceber: 0,
          dre: r2(-(excRec - excDesp)),
          saldoCaixa: r2(-(excRec - excDesp)),
          observacao: 'Impacto estimado somente caso TODAS as suspeitas do grupo sejam confirmadas como duplicidades após conferência humana.',
        },
        registrosAfetados: afetados,
        dependencias: [
          'Conferência do extrato bancário e comprovantes PIX/cartão da paciente',
          'Validação de que não se tratam de parcelas distintas com mesma data',
        ],
        riscos: [
          'Cancelar um recebimento real reduziria indevidamente o caixa e reabriria saldo já quitado pelo paciente.',
          'Alterar despesas de taxa sem revisar valor_liquido pode distorcer o DRE.',
        ],
        reversibilidade: 'alta',
        reversibilidadeExplicacao: 'Reversível mediante reativação auditada caso utilizado cancelamento lógico (soft cancel) em vez de exclusão física.',
        requisitosExecucaoFutura: requisitosPadrao,
      };
    }

    case 'contratos_sem_vinculo':
      return {
        ocorrenciaId: ocorrencia.id,
        somenteLeitura: true,
        executouMutacao: false,
        categoria: ocorrencia.categoria,
        situacaoAtual: [
          `Orçamento ${ocorrencia.orcamentoCurto} está com contrato_id nulo.`,
          `Contrato(s) já localizado(s) em documentos_clinicos: ${ocorrencia.registrosLadoALado.contratos.map((c) => c.titulo).join(', ')}.`,
        ],
        alteracaoProposta: [
          'Preencher exclusivamente o ponteiro referencial orcamentos.contrato_id apontando para o identificador do contrato vigente já existente.',
          'Nenhuma alteração no conteúdo, hash ou assinaturas do contrato.',
        ],
        impactoFinanceiro: {
          faturamentoComercial: 0,
          contasAReceber: 0,
          dre: 0,
          saldoCaixa: 0,
          observacao: 'Impacto financeiro zero — regularização estritamente referencial.',
        },
        registrosAfetados: afetados,
        dependencias: ['Confirmar manualmente que o documento localizado corresponde à versão vigente deste orçamento.'],
        riscos: ['Vincular uma versão preliminar/substituída em vez da versão formalizada.'],
        reversibilidade: 'alta',
        reversibilidadeExplicacao: 'Totalmente reversível sem tocar em documentos assinados ou lançamentos financeiros.',
        requisitosExecucaoFutura: requisitosPadrao,
      };

    case 'contratos_nao_localizados':
      return {
        ocorrenciaId: ocorrencia.id,
        somenteLeitura: true,
        executouMutacao: false,
        categoria: ocorrencia.categoria,
        situacaoAtual: [
          `Orçamento ${ocorrencia.orcamentoCurto} (R$ ${ocorrencia.valorNominalEnvolvido.toFixed(2)}) está aprovado sem contrato localizado em documentos_clinicos.`,
          ocorrencia.metadados?.contratoIdCol
            ? `Referência órfã registrada: ${ocorrencia.metadados.contratoIdCol}.`
            : 'Coluna contrato_id está nula (possível aprovação legada).',
        ],
        alteracaoProposta: [
          'Classificar como "Registro legado válido" (caso exista contrato físico arquivado) OU planejar emissão formal de novo termo com data atual mediante assinatura real do paciente.',
          'PROIBIDO emitir contrato com data retroativa fictícia ou gerar assinatura automática.',
        ],
        impactoFinanceiro: {
          faturamentoComercial: 0,
          contasAReceber: 0,
          dre: 0,
          saldoCaixa: 0,
          observacao: 'Sem impacto financeiro direto; impacto estritamente documental/jurídico.',
        },
        registrosAfetados: afetados,
        dependencias: [
          'Busca em arquivos físicos da clínica e pastas externas do paciente',
          'Validação jurídica antes de qualquer emissão complementar',
        ],
        riscos: [
          'Emitir novo documento sem verificar contrato físico existente criaria duplicidade contratual.',
          'Datas retroativas comprometeriam a validade jurídica e a integridade da trilha.',
        ],
        reversibilidade: 'restrita_juridica',
        reversibilidadeExplicacao: 'Documentos jurídicos emitidos e assinados tornam-se imutáveis; qualquer correção posterior exige retificação versionada.',
        requisitosExecucaoFutura: requisitosPadrao,
      };

    case 'receitas_sem_aprovacao':
      return {
        ocorrenciaId: ocorrencia.id,
        somenteLeitura: true,
        executouMutacao: false,
        categoria: ocorrencia.categoria,
        situacaoAtual: [
          `Orçamento ${ocorrencia.orcamentoCurto} está com status "${ocorrencia.metadados?.statusAtual}" e possui ${ocorrencia.metadados?.qtdReceitas} receita(s) somando R$ ${ocorrencia.valorSuspeitoPotencial.toFixed(2)}.`,
        ],
        alteracaoProposta: [
          'Verificar se os pagamentos pertencem a outro orçamento aprovado do mesmo paciente (revinculação contábil auditada) OU se o orçamento foi efetivamente fechado fora do botão oficial.',
          'Manter todas as receitas preservadas até conferência humana.',
        ],
        impactoFinanceiro: {
          faturamentoComercial: ocorrencia.metadados?.statusAtual === 'enviado' ? ocorrencia.valorNominalEnvolvido : 0,
          contasAReceber: 0,
          dre: 0,
          saldoCaixa: 0,
          observacao: 'Se revinculadas ao orçamento substituto já aprovado, o saldo de caixa e DRE permanecem inalterados e o saldo a receber do novo contrato é corrigido.',
        },
        registrosAfetados: afetados,
        dependencias: [
          'Conferir todos os demais orçamentos e contratos do mesmo paciente',
          'Confirmar comprovantes de recebimento e eventual estorno',
        ],
        riscos: [
          'Excluir receitas reais distorceria o caixa histórico da clínica.',
          'Aprovar automaticamente um orçamento cancelado duplicaria o faturamento comercial.',
        ],
        reversibilidade: 'media',
        reversibilidadeExplicacao: 'Revinculação de orcamento_id é reversível mediante trilha de auditoria, desde que nenhuma receita seja excluída.',
        requisitosExecucaoFutura: requisitosPadrao,
      };

    case 'parcelas_sem_obrigacao':
      return {
        ocorrenciaId: ocorrencia.id,
        somenteLeitura: true,
        executouMutacao: false,
        categoria: ocorrencia.categoria,
        situacaoAtual: [
          `Orçamento aprovado ${ocorrencia.orcamentoCurto} (R$ ${ocorrencia.valorNominalEnvolvido.toFixed(2)}) não possui nenhuma transação vinculada.`,
        ],
        alteracaoProposta: [
          'Confirmar primeiro se os pagamentos já não foram lançados em outro orçamento do mesmo paciente. Caso realmente pendentes, gerar obrigações pendentes idempotentes via sincronização financeira oficial.',
        ],
        impactoFinanceiro: {
          faturamentoComercial: 0,
          contasAReceber: ocorrencia.valorNominalEnvolvido,
          dre: 0,
          saldoCaixa: 0,
          observacao: 'Geração de obrigações pendentes não altera o caixa realizado até a confirmação efetiva de cada recebimento.',
        },
        registrosAfetados: afetados,
        dependencias: ['Confirmar que não há lançamentos avulsos ou em orçamento anterior já cobrindo o mesmo tratamento.'],
        riscos: ['Gerar parcelas novas quando os pagamentos já existem em outro orçamento criaria cobrança em duplicidade.'],
        reversibilidade: 'alta',
        reversibilidadeExplicacao: 'Obrigações pendentes ainda não recebidas podem ser canceladas logicamente sem afetar o caixa.',
        requisitosExecucaoFutura: requisitosPadrao,
      };

    default:
      return {
        ocorrenciaId: ocorrencia.id,
        somenteLeitura: true,
        executouMutacao: false,
        categoria: ocorrencia.categoria,
        situacaoAtual: [ocorrencia.resumo, ocorrencia.explicacaoTecnica],
        alteracaoProposta: [
          'Classificar manualmente após análise documental (ex.: "Registro legado válido" ou "Divergência justificada") ou planejar regularização individual auditada.',
        ],
        impactoFinanceiro: {
          faturamentoComercial: 0,
          contasAReceber: 0,
          dre: 0,
          saldoCaixa: 0,
          observacao: 'Classificação documental sem mutação financeira automática.',
        },
        registrosAfetados: afetados,
        dependencias: ['Análise humana dos registros relacionados lado a lado.'],
        riscos: ['Reclassificação apressada sem verificação dos comprovantes e contratos originais.'],
        reversibilidade: 'alta',
        reversibilidadeExplicacao: 'Classificações de triagem podem ser atualizadas a qualquer momento sem alterar registros oficiais.',
        requisitosExecucaoFutura: requisitosPadrao,
      };
  }
}

/**
 * Gera versão estritamente sanitizada (ZERO dados pessoais ou clínicos) para exportação técnica.
 */
export function gerarRelatorioTecnicoSanitizado(
  resultado: ResultadoAuditoriaIntegridade,
  classificacoesManuais: Record<string, EstadoClassificacaoIntegridade>
) {
  return {
    geradoEm: new Date().toISOString(),
    modo: 'SOMENTE_LEITURA_SANITIZADO_LGPD',
    executadoEm: resultado.executadoEm,
    totais: {
      orcamentosAuditados: resultado.totalOrcamentosAuditados,
      contratosAuditados: resultado.totalContratosAuditados,
      transacoesAuditadas: resultado.totalTransacoesAuditadas,
      totalOcorrencias: resultado.totalOcorrencias,
    },
    contadoresPorCategoria: resultado.contadoresPorCategoria,
    resumoFinanceiro: resultado.resumoFinanceiro,
    prontidaoMarcoZero: resultado.prontidaoMarcoZero,
    ocorrencias: resultado.ocorrencias.map((oc) => ({
      id: oc.id,
      categoria: oc.categoria,
      gravidade: oc.gravidade,
      classificacaoAtual: classificacoesManuais[oc.id] || oc.estadoPadrao,
      orcamentoCurto: oc.orcamentoCurto || null,
      pacienteAnonimo: oc.pacienteCodigoAnonimo,
      dataReferencia: oc.dataReferencia,
      valorNominalEnvolvido: oc.valorNominalEnvolvido,
      valorSuspeitoPotencial: oc.valorSuspeitoPotencial,
      isLegado: oc.isLegado,
      titulo: oc.titulo,
      resumo: oc.resumo,
      recomendacao: oc.recomendacaoInvestigacao,
    })),
  };
}
