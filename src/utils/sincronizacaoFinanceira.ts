/**
 * SINCRONIZAÇÃO FINANCEIRA IDEMPOTENTE (REQ 11 & 13)
 *
 * Responsável por:
 * 1. Sincronizar a proposta aprovada com a tabela `transacoes` usando identificadores
 *    estáveis (`obrigacaoId` salvo em `observacoes` como `[obr:<id>]`), prevenindo
 *    lançamentos duplicados mesmo em atualizações ou retificações contratuais.
 * 2. Preservar rigorosamente recebimentos já efetivados (`status === 'pago'`),
 *    nunca deletando despesas vinculadas ao orçamento.
 * 3. Classificar a posição financeira de um orçamento/contrato distinguindo:
 *    - Valor contratado
 *    - Valores a receber diretamente do paciente
 *    - Transações de cartão autorizadas (a receber das operadoras — SEM inadimplência do paciente!)
 *    - Valores a receber de financeiras (Capim aprovado/formalizado != repasse recebido)
 *    - Valores efetivamente recebidos
 *    - Taxas
 *    - Compensações por parceria (NUNCA contabilizadas como entrada de dinheiro)
 *    - Estornos
 *    - Inadimplência real (somente obrigações diretas vencidas do paciente)
 */

import {
  type PropostaComercialCanonica,
  type ObrigacaoFinanceiraLancamento,
  gerarObrigacoesFinanceirasDaProposta,
  converterCondicaoLegadaParaPropostaV3,
  extrairNegociacaoV3Direta,
  reaisParaCentavos,
  centavosParaReais,
  obterHojeIso,
} from './composicaoFinanceira';
import { extrairCondicaoEscolhida } from './orcamentoCondicoes';
import type { OperadoraCartao } from '@/types/maquinasCartao';

const REGEX_OBR_TAG = /\[obr:([^\]]+)\]/i;
const REGEX_CAT_FIN_TAG = /\[cat_fin:([^\]]+)\]/i;

export function extrairObrigacaoIdDeTransacao(t: any): string | null {
  if (!t) return null;
  if (t.obrigacaoId || t.obrigacao_id) return String(t.obrigacaoId || t.obrigacao_id);
  const obs = String(t.observacoes || '');
  const m = obs.match(REGEX_OBR_TAG);
  return m ? m[1].trim() : null;
}

export function extrairCategoriaFinanceiraDeTransacao(t: any): string | null {
  if (!t) return null;
  if (t.categoriaFinanceira) return String(t.categoriaFinanceira);
  const obs = String(t.observacoes || '');
  const m = obs.match(REGEX_CAT_FIN_TAG);
  return m ? m[1].trim() : null;
}

export function montarObservacoesComObrigacao(
  obrigacaoId: string,
  categoriaFinanceira: string,
  contratoId?: string | null,
  observacaoBase?: string | null
): string {
  const partes: string[] = [];
  if (observacaoBase && observacaoBase.trim()) {
    const limpa = observacaoBase
      .replace(REGEX_OBR_TAG, '')
      .replace(REGEX_CAT_FIN_TAG, '')
      .replace(/\[ctr:[^\]]+\]/gi, '')
      .trim();
    if (limpa) partes.push(limpa);
  }
  partes.push(`[obr:${obrigacaoId}]`);
  partes.push(`[cat_fin:${categoriaFinanceira}]`);
  if (contratoId) partes.push(`[ctr:${contratoId}]`);
  return partes.join(' ');
}

/**
 * Verifica se uma transação deve gerar cobrança / inadimplência contra o paciente.
 * Regras (Req 11 & 13):
 * - Cartão autorizado / aguardando liquidação da operadora: NÃO gera inadimplência contra o paciente!
 * - Financiamento Capim: obrigação perante a financeira, NÃO gera inadimplência direta com a clínica!
 * - Parceria: compensação, NÃO gera inadimplência financeira de caixa!
 * - Estornado / Cancelado / Pago: NÃO gera inadimplência!
 */
export function transacaoGeraInadimplenciaPaciente(t: any): boolean {
  if (!t || t.tipo !== 'receita') return false;
  const st = String(t.status || '').toLowerCase().trim();
  if (
    st === 'pago' ||
    st === 'quitado' ||
    st === 'paga' ||
    st === 'quitada' ||
    st === 'concluido' ||
    st === 'cancelado' ||
    st === 'cancelada' ||
    st === 'estornado' ||
    st === 'estornada' ||
    st === 'autorizado' ||
    st === 'aguardando_repasse' ||
    st === 'parceria'
  ) {
    return false;
  }

  const catFin = extrairCategoriaFinanceiraDeTransacao(t);
  if (
    catFin === 'cartao_autorizado' ||
    catFin === 'receber_operadora' ||
    catFin === 'receber_financeira' ||
    catFin === 'compensacao_parceria' ||
    catFin === 'estorno' ||
    catFin === 'recebido_efetivo'
  ) {
    return false;
  }

  const metodo = String(t.metodoPagamento || t.metodo_pagamento || '').toLowerCase().trim();
  if (metodo === 'parceria' || metodo === 'financiamento_capim' || metodo.includes('capim')) {
    return false;
  }

  // Cartão autorizado explicitamente em observações/descrição não gera inadimplência ao paciente
  const descObs = `${t.descricao || ''} ${t.observacoes || ''}`.toLowerCase();
  if ((metodo === 'cartao' || metodo.includes('cart')) && (descObs.includes('autorizado') || descObs.includes('fatura'))) {
    return false;
  }

  return true;
}

/**
 * Classificação financeira detalhada de uma carteira (orçamentos + transações) — Req 13.
 */
export interface PosicaoFinanceiraDetalhada {
  valorContratado: number;
  aReceberDiretoPaciente: number;
  cartaoAutorizado: number;
  aReceberOperadoras: number;
  aReceberFinanceiras: number;
  efetivamenteRecebido: number;
  taxasCartao: number;
  compensacoesParceria: number;
  estornos: number;
  inadimplenciaPaciente: number;
}

export function calcularPosicaoFinanceiraDetalhada(params: {
  orcamentos: any[];
  transacoes: any[];
  referenciaHojeIso?: string;
}): PosicaoFinanceiraDetalhada {
  const { orcamentos = [], transacoes = [], referenciaHojeIso = obterHojeIso() } = params;

  const hojeMs = new Date(`${referenciaHojeIso}T00:00:00`).getTime();

  let contratadoCent = 0;
  let receberPacienteCent = 0;
  let cartaoAutorizadoCent = 0;
  let receberOperadorasCent = 0;
  let receberFinanceirasCent = 0;
  let recebidoCent = 0;
  let taxasCent = 0;
  let parceriaCent = 0;
  let estornosCent = 0;
  let inadimplenciaCent = 0;

  const aprovados = orcamentos.filter((o) => {
    if (!o || String(o.status || '').toLowerCase() !== 'aprovado') return false;
    const snap = o.assinatura_paciente || o.assinaturaPaciente || {};
    return (
      o.statusFinanceiro !== 'cancelado' &&
      o.statusFinanceiro !== 'arquivado' &&
      snap.statusFinanceiro !== 'cancelado' &&
      snap.statusFinanceiro !== 'arquivado'
    );
  });

  for (const o of aprovados) {
    contratadoCent += reaisParaCentavos(o.total || 0);
  }

  for (const t of transacoes) {
    if (!t) continue;
    const valCent = reaisParaCentavos(t.valor || 0);
    const st = String(t.status || '').toLowerCase().trim();
    const metodo = String(t.metodoPagamento || t.metodo_pagamento || '').toLowerCase().trim();
    const catFin = extrairCategoriaFinanceiraDeTransacao(t);

    if (t.tipo === 'despesa') {
      if (
        String(t.categoria || '').toLowerCase().includes('taxa') ||
        String(t.descricao || '').toLowerCase().includes('taxa da máquina')
      ) {
        taxasCent += valCent;
      }
      continue;
    }

    if (t.tipo !== 'receita') continue;

    if (st === 'cancelado' || st === 'cancelada') continue;

    if (st === 'estornado' || st === 'estornada' || catFin === 'estorno') {
      estornosCent += valCent;
      continue;
    }

    if (st === 'parceria' || metodo === 'parceria' || catFin === 'compensacao_parceria') {
      // Parceria NUNCA entra como efetivamente recebido em dinheiro
      parceriaCent += valCent;
      continue;
    }

    if (st === 'pago' || st === 'quitado' || st === 'paga' || st === 'quitada' || st === 'concluido') {
      recebidoCent += valCent;
      if (Number(t.taxaCartaoValor || t.taxa_cartao_valor || 0) > 0) {
        taxasCent += reaisParaCentavos(t.taxaCartaoValor || t.taxa_cartao_valor || 0);
      }
      continue;
    }

    if (st === 'autorizado' || catFin === 'cartao_autorizado' || catFin === 'receber_operadora') {
      const taxaCartaoCent = reaisParaCentavos(t.taxaCartaoValor || t.taxa_cartao_valor || 0);
      const liquidoOperadoraCent =
        t.valorLiquido !== undefined && t.valorLiquido !== null
          ? reaisParaCentavos(t.valorLiquido)
          : Math.max(0, valCent - taxaCartaoCent);
      cartaoAutorizadoCent += valCent;
      receberOperadorasCent += liquidoOperadoraCent;
      taxasCent += taxaCartaoCent;
      continue;
    }

    if (st === 'aguardando_repasse' || metodo === 'financiamento_capim' || catFin === 'receber_financeira') {
      receberFinanceirasCent += valCent;
      continue;
    }

    // Demais receitas pendentes = a receber diretamente do paciente
    receberPacienteCent += valCent;
    if (transacaoGeraInadimplenciaPaciente(t)) {
      const dtVencStr = String(t.vencimento || t.data || '').slice(0, 10);
      if (dtVencStr && /^\d{4}-\d{2}-\d{2}$/.test(dtVencStr)) {
        const dtMs = new Date(`${dtVencStr}T00:00:00`).getTime();
        if (!isNaN(dtMs) && dtMs < hojeMs) {
          inadimplenciaCent += valCent;
        }
      }
    }
  }

  return {
    valorContratado: centavosParaReais(contratadoCent),
    aReceberDiretoPaciente: centavosParaReais(receberPacienteCent),
    cartaoAutorizado: centavosParaReais(cartaoAutorizadoCent),
    aReceberOperadoras: centavosParaReais(receberOperadorasCent),
    aReceberFinanceiras: centavosParaReais(receberFinanceirasCent),
    efetivamenteRecebido: centavosParaReais(recebidoCent),
    taxasCartao: centavosParaReais(taxasCent),
    compensacoesParceria: centavosParaReais(parceriaCent),
    estornos: centavosParaReais(estornosCent),
    inadimplenciaPaciente: centavosParaReais(inadimplenciaCent),
  };
}

/**
 * Planeja o diff idempotente de sincronização entre a proposta aprovada e as transações existentes
 * no banco de dados para um orçamento.
 *
 * Garantias:
 * - Nunca duplica lançamentos que já existem com o mesmo `obrigacaoId`.
 * - Nunca exclui ou altera recebimentos já efetivados (`status === 'pago'`).
 * - Nunca exclui despesas (`tipo === 'despesa'`) vinculadas ao orçamento.
 * - Atualiza obrigações pendentes/autorizadas modificadas in-place.
 * - Remove apenas obrigações de receita NÃO pagas que não pertencem mais à proposta vigente.
 */
export interface PlanoSincronizacaoFinanceira {
  inserir: Array<{
    obrigacao: ObrigacaoFinanceiraLancamento;
    payloadTransacao: Record<string, any>;
  }>;
  atualizar: Array<{
    transacaoId: string;
    obrigacao: ObrigacaoFinanceiraLancamento;
    payloadTransacao: Record<string, any>;
  }>;
  removerIds: string[];
  preservadasPagasIds: string[];
}

export function planejarSincronizacaoFinanceiraIdempotente(params: {
  orcamento: any;
  propostaAprovada?: PropostaComercialCanonica | null;
  transacoesExistentes: any[];
  contratoId?: string | null;
  operadoras?: OperadoraCartao[];
  operadoraPadrao?: OperadoraCartao | null;
}): PlanoSincronizacaoFinanceira {
  const { orcamento, transacoesExistentes = [], contratoId, operadoras = [], operadoraPadrao } = params;

  let proposta: PropostaComercialCanonica | null = params.propostaAprovada || null;
  if (!proposta) {
    const neg = extrairNegociacaoV3Direta(orcamento?.formasPagamento || orcamento?.formas_pagamento);
    if (neg && neg.propostas.length > 0) {
      proposta =
        neg.propostas.find((p) => p.id === neg.propostaAprovadaId) ||
        neg.propostas.find((p) => p.aprovada) ||
        neg.propostas[0];
    }
  }
  if (!proposta) {
    const condLeg = extrairCondicaoEscolhida(orcamento);
    if (condLeg) {
      proposta =
        condLeg.propostaV3 ||
        converterCondicaoLegadaParaPropostaV3(condLeg, reaisParaCentavos(orcamento?.total || condLeg.valorTotal || 0));
    }
  }

  if (!proposta) {
    return { inserir: [], atualizar: [], removerIds: [], preservadasPagasIds: [] };
  }

  const obrigacoes = gerarObrigacoesFinanceirasDaProposta(
    proposta,
    orcamento?.titulo || 'Tratamento',
    operadoras,
    operadoraPadrao
  );

  // Filtra estritamente RECEITAS vinculadas a este orçamento (nunca tocar em despesas!)
  const receitasOrcamento = transacoesExistentes.filter(
    (t) => t && t.tipo === 'receita' && (t.orcamentoId === orcamento?.id || t.orcamento_id === orcamento?.id)
  );

  const porObrigacaoId = new Map<string, any>();
  const semObrigacaoId: any[] = [];
  const preservadasPagasIds: string[] = [];

  for (const t of receitasOrcamento) {
    const st = String(t.status || '').toLowerCase().trim();
    const isPaga = st === 'pago' || st === 'quitado' || st === 'paga' || st === 'quitada' || st === 'concluido';
    if (isPaga) {
      preservadasPagasIds.push(t.id);
    }
    const obrId = extrairObrigacaoIdDeTransacao(t);
    if (obrId) {
      porObrigacaoId.set(obrId, t);
    } else {
      semObrigacaoId.push(t);
    }
  }

  const inserir: PlanoSincronizacaoFinanceira['inserir'] = [];
  const atualizar: PlanoSincronizacaoFinanceira['atualizar'] = [];
  const idsUsados = new Set<string>();

  for (const obr of obrigacoes) {
    const dataVencIso = obr.dataVencimento || obterHojeIso();
    const dataLancamento = obr.contaComoCaixaRecebido ? obterHojeIso() : dataVencIso;
    const obsTag = montarObservacoesComObrigacao(obr.obrigacaoId, obr.categoriaFinanceira, contratoId || orcamento?.contratoId);

    const payloadTransacao: Record<string, any> = {
      pacienteId: orcamento?.pacienteId || orcamento?.paciente_id || '',
      pacienteNome: orcamento?.pacienteNome || orcamento?.paciente_nome || '',
      valor: obr.valor,
      tipo: 'receita',
      status: obr.statusTransacao,
      metodoPagamento: obr.metodoTransacao,
      data: new Date(`${dataLancamento}T12:00:00`),
      vencimento: new Date(`${dataVencIso}T12:00:00`),
      descricao: obr.descricao,
      categoria: obr.meio === 'parceria' ? 'Parceria' : 'Tratamentos',
      orcamentoId: orcamento?.id,
      parcelas: obr.parcelas,
      operadoraCartao: obr.operadoraId || undefined,
      taxaCartaoPercentual: obr.taxaCartaoPercentual ?? undefined,
      taxaCartaoValor: obr.taxaCartaoValor ?? undefined,
      valorLiquido: obr.valorLiquido ?? undefined,
      observacoes: obsTag,
    };

    const existentePorId = porObrigacaoId.get(obr.obrigacaoId);
    if (existentePorId) {
      idsUsados.add(existentePorId.id);
      const stEx = String(existentePorId.status || '').toLowerCase().trim();
      const isPaga = stEx === 'pago' || stEx === 'quitado' || stEx === 'paga' || stEx === 'quitada';
      if (!isPaga) {
        atualizar.push({
          transacaoId: existentePorId.id,
          obrigacao: obr,
          payloadTransacao,
        });
      }
      continue;
    }

    // Proteção extra contra duplicação com recebimentos legados (sem obrigacaoId) que já foram pagos
    const jaPagaLegada = semObrigacaoId.find((t) => {
      if (idsUsados.has(t.id)) return false;
      const stEx = String(t.status || '').toLowerCase().trim();
      const isPaga = stEx === 'pago' || stEx === 'quitado' || stEx === 'paga' || stEx === 'quitada';
      if (!isPaga) return false;
      const mesmoValor = Math.abs(reaisParaCentavos(t.valor) - obr.valorCentavos) <= 1;
      const mesmaDesc = String(t.descricao || '').toLowerCase() === obr.descricao.toLowerCase();
      return mesmaDesc || (mesmoValor && obr.contaComoCaixaRecebido);
    });

    if (jaPagaLegada) {
      idsUsados.add(jaPagaLegada.id);
      continue;
    }

    inserir.push({ obrigacao: obr, payloadTransacao });
  }

  // Remove SOMENTE receitas NÃO pagas que não correspondem mais a nenhuma obrigação vigente
  const removerIds: string[] = [];
  for (const t of receitasOrcamento) {
    if (idsUsados.has(t.id)) continue;
    const st = String(t.status || '').toLowerCase().trim();
    const isPaga = st === 'pago' || st === 'quitado' || st === 'paga' || st === 'quitada' || st === 'concluido';
    if (!isPaga) {
      removerIds.push(t.id);
    }
  }

  return {
    inserir,
    atualizar,
    removerIds,
    preservadasPagasIds,
  };
}
