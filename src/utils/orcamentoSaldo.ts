import type { Orcamento } from '@/hooks/useOrcamentos';

export interface SaldoOrcamento {
  total: number;
  pago: number;
  saldo: number;
  percentual: number;
  pendente?: number;
}

const chavePaciente = (o: { pacienteId?: string | null; pacienteNome?: string | null }) =>
  (o.pacienteId || o.pacienteNome || '').toString().trim().toLowerCase();

const ehReceitaPaga = (t: any) => {
  if (t?.tipo !== 'receita') return false;
  const metodo = String(t?.metodoPagamento || t?.metodo_pagamento || '').toLowerCase().trim();
  // Parceria é compensação, NUNCA recebimento em dinheiro!
  if (metodo === 'parceria') return false;
  const s = String(t?.status || '').toLowerCase().trim();
  return s === 'pago' || s === 'quitado' || s === 'paga' || s === 'quitada' || s === 'concluido';
};

const ehReceitaPendente = (t: any) => {
  if (t?.tipo !== 'receita') return false;
  const metodo = String(t?.metodoPagamento || t?.metodo_pagamento || '').toLowerCase().trim();
  if (metodo === 'parceria') return false;
  const s = String(t?.status || '').toLowerCase().trim();
  if (s === 'cancelado' || s === 'cancelada' || s === 'estornado' || s === 'estornada' || s === 'parceria') return false;
  return s === 'pendente' || s === 'vencido' || s === 'aguardando' || s === 'autorizado' || s === 'aguardando_repasse' || s === '';
};

/**
 * Calcula o saldo de TODOS os orçamentos de uma vez, garantindo consistência:
 * - Pagamentos PAGOS vinculados a um orçamento abatem esse orçamento.
 * - Pagamentos PAGOS do mesmo paciente sem vínculo são distribuídos entre os
 *   orçamentos aprovados dele (do mais antigo para o mais novo), evitando
 *   que o mesmo tratamento seja contado duas vezes.
 * - Parcelas pendentes/vencidas são mapeadas como "pendente".
 */
export const calcularSaldosOrcamentos = (
  orcamentos: any[],
  transacoes: any[]
): Map<string, SaldoOrcamento> => {
  const resultado = new Map<string, SaldoOrcamento>();
  const lista = (orcamentos || []).filter(Boolean);
  const transPagas = (transacoes || []).filter(Boolean).filter(ehReceitaPaga);
  const transPendentes = (transacoes || []).filter(Boolean).filter(ehReceitaPendente);

  const idsOrcamentos = new Set(lista.map((o) => o?.id).filter(Boolean));

  // saldo inicial (só com pagamentos quitados vinculados)
  const restante = new Map<string, number>();
  lista.forEach((o) => {
    if (!o?.id) return;
    const total = Number(o.total || 0);
    const vinculadoPago = transPagas
      .filter((t) => t?.orcamentoId === o.id)
      .reduce((s, t) => s + Number(t?.valor || 0), 0);
    const vinculadoPendente = transPendentes
      .filter((t) => t?.orcamentoId === o.id)
      .reduce((s, t) => s + Number(t?.valor || 0), 0);

    const saldoRestante = Math.max(0, total - vinculadoPago);
    restante.set(o.id, saldoRestante);
    resultado.set(o.id, {
      total,
      pago: Math.min(total, vinculadoPago),
      saldo: saldoRestante,
      percentual: total > 0 ? Math.min(100, (vinculadoPago / total) * 100) : 0,
      pendente: vinculadoPendente,
    });
  });

  // pool de pagamentos PAGOS verdadeiramente avulsos (SEM orcamentoId vinculado), por paciente.
  // Transações com `orcamentoId` explícito pertencem EXCLUSIVAMENTE àquele orçamento e jamais
  // podem transbordar para outros orçamentos do mesmo paciente (correção V4.4.0).
  const pool = new Map<string, number>();
  transPagas.forEach((t) => {
    if (!t) return;
    if (t.orcamentoId) return;
    const key = chavePaciente(t);
    if (!key) return;
    pool.set(key, (pool.get(key) || 0) + Number(t.valor || 0));
  });

  const aprovados = lista
    .filter((o) => {
      if (!o || o?.status !== 'aprovado') return false;
      const snap = (o as any).assinatura_paciente || (o as any).assinaturaPaciente || {};
      return o.statusFinanceiro !== 'cancelado' && o.statusFinanceiro !== 'arquivado' && snap.statusFinanceiro !== 'cancelado' && snap.statusFinanceiro !== 'arquivado';
    })
    .sort((a, b) => new Date(a?.criadoEm || 0).getTime() - new Date(b?.criadoEm || 0).getTime());

  aprovados.forEach((o) => {
    const key = chavePaciente(o);
    if (!key) return;
    let disponivel = pool.get(key) || 0;
    if (disponivel <= 0) return;
    const rest = restante.get(o.id) || 0;
    if (rest <= 0) return;
    const usado = Math.min(rest, disponivel);
    disponivel -= usado;
    pool.set(key, disponivel);
    restante.set(o.id, rest - usado);
    const atual = resultado.get(o.id)!;
    const pago = Math.min(atual.total, atual.pago + usado);
    resultado.set(o.id, {
      ...atual,
      pago,
      saldo: Math.max(0, atual.total - pago),
      percentual: atual.total > 0 ? Math.min(100, (pago / atual.total) * 100) : 0,
    });
  });

  return resultado;
};

/**
 * Saldo de um único orçamento. Passe a lista completa de orçamentos
 * (`todosOrcamentos`) para que os pagamentos sem vínculo sejam distribuídos
 * corretamente entre os orçamentos do paciente.
 */
export const calcularSaldoOrcamento = (
  orcamento: Pick<Orcamento, 'id' | 'total'> & Record<string, any>,
  transacoes: any[],
  todosOrcamentos?: any[]
): SaldoOrcamento => {
  const lista = todosOrcamentos && todosOrcamentos.length ? todosOrcamentos : [orcamento];
  const mapa = calcularSaldosOrcamentos(lista, transacoes);
  return (
    mapa.get(orcamento.id) || {
      total: Number(orcamento.total || 0),
      pago: 0,
      saldo: Number(orcamento.total || 0),
      percentual: 0,
    }
  );
};
