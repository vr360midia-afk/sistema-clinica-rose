/**
 * V4.5.0 — Motor de Simplificação, Liquidação de Parcelas e Preenchimento Inteligente de Transações Financeiras
 *
 * Princípios obrigatórios:
 * - 100% determinístico e local (ZERO envio de dados pessoais/financeiros a APIs externas, ZERO custo adicional).
 * - Preserva integralmente contas financeiras V4, recebíveis de cartão, taxas, DRE, fluxo de caixa e Marco Zero.
 * - NUNCA inventa pacientes, contas, operadoras, valores, datas, taxas ou obrigações.
 * - NUNCA duplica receitas ao baixar parcelas existentes de um orçamento aprovado.
 * - NUNCA confunde venda contratada, recebível futuro de cartão e dinheiro disponível em caixa/banco.
 */

import { reaisParaCentavos, centavosParaReais } from '@/utils/contasFinanceirasEngine';
import { calcularSaldoOrcamento } from '@/utils/orcamentoSaldo';
import { ehTransacaoPaga, ehTransacaoPendente } from '@/utils/financeiroCalculos';
import type { MetodoPagamento, StatusTransacao, TipoTransacao, Transacao } from '@/types/shared';

export type OperacaoFinanceiraPrincipal =
  | 'recebimento'
  | 'despesa'
  | 'conta_a_receber'
  | 'transferencia';

export type ModalidadePagamentoExpandida =
  | 'pix'
  | 'dinheiro'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'pix_parcelado'
  | 'boleto_parcelado'
  | 'parceria'
  | 'financiamento_capim'
  | 'transferencia';

export interface ObrigacaoAbertaItem {
  id: string;
  descricao: string;
  valorCentavos: number;
  vencimentoIso: string;
  status: StatusTransacao;
  metodoPagamento: MetodoPagamento;
  orcamentoId?: string;
  original: Transacao;
}

export interface ItemPreviaLiquidacao {
  transacaoId: string;
  descricao: string;
  vencimentoIso: string;
  valorOriginalCentavos: number;
  valorAplicadoCentavos: number;
  valorRestanteAposCentavos: number;
  acao: 'quitar_total' | 'baixar_parcial';
}

export interface ResultadoSimulacaoLiquidacao {
  valorInformadoCentavos: number;
  totalAlocadoEmParcelasCentavos: number;
  valorAvulsoExcedenteCentavos: number;
  excedeParcelasSelecionadas: boolean;
  itens: ItemPreviaLiquidacao[];
  resumoTexto: string;
}

export interface ResumoFinanceiroContextualOrcamento {
  orcamentoId: string;
  titulo: string;
  totalContratadoCentavos: number;
  totalEfetivamenteRecebidoCentavos: number;
  parcelasFuturasPendentesCentavos: number;
  recebiveisCartaoAguardandoCentavos: number;
  saldoEmAbertoCentavos: number;
  valorLancamentoAtualCentavos: number;
  saldoAposLancamentoCentavos: number;
  excedeSaldoEmAberto: boolean;
  excessoCentavos: number;
  atalhos: {
    totalReais: number;
    cinquentaPorCentoReais: number;
    vinteCincoPorCentoReais: number;
  };
}

export interface FormaInterpretadaTransacao {
  modalidade: ModalidadePagamentoExpandida;
  metodoLegado: MetodoPagamento;
  valorCentavos: number;
  parcelas: number;
  contaId?: string;
  contaNome?: string;
  operadoraId?: string;
  operadoraNome?: string;
  naoMonetario?: boolean;
  observacao?: string;
}

export interface ResultadoInterpretacaoTransacao {
  operacao: OperacaoFinanceiraPrincipal;
  tipo: TipoTransacao;
  status: StatusTransacao;
  valorTotalCentavos: number | null;
  dataIso: string | null;
  vencimentoIso: string | null;
  pacienteId: string | null;
  pacienteNome: string | null;
  pacientesCandidatos: Array<{ id: string; nome: string }>;
  orcamentoId: string | null;
  orcamentoTitulo: string | null;
  orcamentosCandidatos: Array<{ id: string; titulo: string; saldo: number }>;
  categoriaSugerida: string;
  descricaoSugerida: string;
  formas: FormaInterpretadaTransacao[];
  contaOrigemId: string | null;
  contaOrigemNome: string | null;
  contaDestinoId: string | null;
  contaDestinoNome: string | null;
  ambiguidades: string[];
  alertas: string[];
  camposIdentificados: number;
}

// ============================================================================
// HELPERS DE NORMALIZAÇÃO E PARSE MONETÁRIO BRASILEIRO
// ============================================================================

export function normalizarTextoBusca(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseValorBRParaCentavos(raw: string): number | null {
  const limpo = String(raw || '')
    .replace(/R\$\s*/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!limpo) return null;

  // Caso 1: formato brasileiro com vírgula decimal: 1.500,50 ou 1500,50 ou 0,50
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(limpo) || /^\d+,\d{1,2}$/.test(limpo)) {
    const num = Number(limpo.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(num) && num >= 0 ? reaisParaCentavos(num) : null;
  }

  // Caso 2: milhares com ponto sem vírgula: 1.500 ou 10.000
  if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) {
    const num = Number(limpo.replace(/\./g, ''));
    return Number.isFinite(num) && num >= 0 ? reaisParaCentavos(num) : null;
  }

  // Caso 3: inteiro puro (3000 -> R$ 3.000,00, NUNCA R$ 30,00!)
  if (/^\d+$/.test(limpo)) {
    const num = Number(limpo);
    return Number.isFinite(num) && num >= 0 ? reaisParaCentavos(num) : null;
  }

  // Caso 4: decimal com ponto (ex: 1500.50)
  if (/^\d+\.\d{1,2}$/.test(limpo)) {
    const num = Number(limpo);
    return Number.isFinite(num) && num >= 0 ? reaisParaCentavos(num) : null;
  }

  return null;
}

function toIsoDateOnly(d: Date | string | undefined | null): string {
  if (!d) return '';
  if (d instanceof Date && !Number.isNaN(d.getTime())) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const s = String(d);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return '';
  return toIsoDateOnly(parsed);
}

// ============================================================================
// 1. OBRIGAÇÕES EM ABERTO E SIMULAÇÃO DE LIQUIDAÇÃO DE PARCELAS (SEÇÃO 6)
// ============================================================================

export function listarObrigacoesAbertasOrcamento(
  orcamentoId: string,
  transacoes: Transacao[]
): ObrigacaoAbertaItem[] {
  if (!orcamentoId) return [];
  return (transacoes || [])
    .filter((t) => {
      if (!t || t.tipo !== 'receita') return false;
      const oid = t.orcamentoId || (t as any).orcamento_id;
      if (oid !== orcamentoId) return false;
      return ehTransacaoPendente(t);
    })
    .map((t) => ({
      id: t.id,
      descricao: t.descricao || 'Parcela em aberto',
      valorCentavos: reaisParaCentavos(Number(t.valor || 0)),
      vencimentoIso: toIsoDateOnly(t.vencimento || t.data),
      status: t.status,
      metodoPagamento: t.metodoPagamento,
      orcamentoId,
      original: t,
    }))
    .sort((a, b) => (a.vencimentoIso || '9999-99-99').localeCompare(b.vencimentoIso || '9999-99-99'));
}

export function simularLiquidacaoParcelas(params: {
  valorRecebidoCentavos: number;
  parcelasAlvo: ObrigacaoAbertaItem[];
}): ResultadoSimulacaoLiquidacao {
  const valorInformado = Math.max(0, Math.round(params.valorRecebidoCentavos || 0));
  const parcelas = [...(params.parcelasAlvo || [])].sort((a, b) =>
    (a.vencimentoIso || '9999-99-99').localeCompare(b.vencimentoIso || '9999-99-99')
  );

  let restante = valorInformado;
  const itens: ItemPreviaLiquidacao[] = [];
  let totalAlocado = 0;

  for (const p of parcelas) {
    if (restante <= 0) break;
    if (p.valorCentavos <= 0) continue;

    if (restante >= p.valorCentavos) {
      itens.push({
        transacaoId: p.id,
        descricao: p.descricao,
        vencimentoIso: p.vencimentoIso,
        valorOriginalCentavos: p.valorCentavos,
        valorAplicadoCentavos: p.valorCentavos,
        valorRestanteAposCentavos: 0,
        acao: 'quitar_total',
      });
      restante -= p.valorCentavos;
      totalAlocado += p.valorCentavos;
    } else {
      itens.push({
        transacaoId: p.id,
        descricao: p.descricao,
        vencimentoIso: p.vencimentoIso,
        valorOriginalCentavos: p.valorCentavos,
        valorAplicadoCentavos: restante,
        valorRestanteAposCentavos: p.valorCentavos - restante,
        acao: 'baixar_parcial',
      });
      totalAlocado += restante;
      restante = 0;
    }
  }

  const quitadas = itens.filter((i) => i.acao === 'quitar_total').length;
  const parciais = itens.filter((i) => i.acao === 'baixar_parcial').length;
  const partes: string[] = [];
  if (quitadas > 0) partes.push(`${quitadas} parcela(s) quitada(s) integralmente`);
  if (parciais > 0) partes.push(`${parciais} parcela(s) com baixa parcial (resíduo mantido em aberto)`);
  if (restante > 0) {
    partes.push(
      `excedente de R$ ${centavosParaReais(restante).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} acima das parcelas selecionadas`
    );
  }

  return {
    valorInformadoCentavos: valorInformado,
    totalAlocadoEmParcelasCentavos: totalAlocado,
    valorAvulsoExcedenteCentavos: restante,
    excedeParcelasSelecionadas: restante > 0,
    itens,
    resumoTexto:
      partes.length > 0
        ? partes.join(' • ')
        : 'Nenhuma parcela aberta selecionada para liquidação.',
  };
}

// ============================================================================
// 2. RESUMO FINANCEIRO COMPACTO DO ORÇAMENTO (SEÇÃO 5)
// ============================================================================

export function calcularResumoFinanceiroContextual(params: {
  orcamento: any;
  todosOrcamentos: any[];
  transacoes: Transacao[];
  recebiveisCartao?: Array<{ orcamentoId?: string | null; status?: string; valorBrutoCentavos?: number; valorLiquidoPrevistoCentavos?: number }>;
  valorLancamentoAtualCentavos: number;
}): ResumoFinanceiroContextualOrcamento {
  const saldoCalc = calcularSaldoOrcamento(
    params.orcamento,
    params.transacoes || [],
    params.todosOrcamentos || [params.orcamento]
  );

  const totalContratadoCentavos = reaisParaCentavos(saldoCalc.total);
  const totalEfetivamenteRecebidoCentavos = reaisParaCentavos(saldoCalc.pago);
  const parcelasFuturasPendentesCentavos = reaisParaCentavos(saldoCalc.pendente || 0);
  const saldoEmAbertoCentavos = reaisParaCentavos(saldoCalc.saldo);

  const recebiveisCartaoAguardandoCentavos = (params.recebiveisCartao || [])
    .filter(
      (r) =>
        r.orcamentoId === params.orcamento.id &&
        (r.status === 'programado' || r.status === 'antecipado')
    )
    .reduce((acc, r) => acc + Math.round(Number(r.valorLiquidoPrevistoCentavos ?? r.valorBrutoCentavos ?? 0)), 0);

  const valorAtual = Math.max(0, Math.round(params.valorLancamentoAtualCentavos || 0));
  const excessoCentavos = Math.max(0, valorAtual - saldoEmAbertoCentavos);
  const saldoAposLancamentoCentavos = Math.max(0, saldoEmAbertoCentavos - valorAtual);

  return {
    orcamentoId: params.orcamento.id,
    titulo:
      params.orcamento.titulo ||
      (Array.isArray(params.orcamento.itens) && params.orcamento.itens[0]?.nome) ||
      `Orçamento #${String(params.orcamento.id).slice(0, 8)}`,
    totalContratadoCentavos,
    totalEfetivamenteRecebidoCentavos,
    parcelasFuturasPendentesCentavos,
    recebiveisCartaoAguardandoCentavos,
    saldoEmAbertoCentavos,
    valorLancamentoAtualCentavos: valorAtual,
    saldoAposLancamentoCentavos,
    excedeSaldoEmAberto: excessoCentavos > 0,
    excessoCentavos,
    atalhos: {
      totalReais: centavosParaReais(saldoEmAbertoCentavos),
      cinquentaPorCentoReais: centavosParaReais(Math.round(saldoEmAbertoCentavos * 0.5)),
      vinteCincoPorCentoReais: centavosParaReais(Math.round(saldoEmAbertoCentavos * 0.25)),
    },
  };
}

// ============================================================================
// 3. MOTOR DE INTERPRETAÇÃO INTELIGENTE POR TEXTO / DITADO (SEÇÃO 11)
// ============================================================================

const CATEGORIAS_DESPESA_MAP: Array<{ regex: RegExp; categoria: string }> = [
  { regex: /material|materiais|dental|resina|luva|anestes|broca|insumo|adesivo|descartav/i, categoria: 'Material Odontológico' },
  { regex: /protese|protetico|laboratorio|lab\b|molde|coroa|placa/i, categoria: 'Laboratório / Prótese' },
  { regex: /aluguel|condominio|iptu|energia|luz|agua|internet|telefone/i, categoria: 'Contas Fixas' },
  { regex: /salario|folha|funcionari|secretaria|auxiliar|comissao|repasse|parceir/i, categoria: 'Equipe / Repasses' },
  { regex: /marketing|anuncio|trafego|instagram|google\s*ads|meta\s*ads|social/i, categoria: 'Marketing' },
  { regex: /imposto|das\b|simples|contador|contabil|iss|inss|cro/i, categoria: 'Impostos / Contabilidade' },
  { regex: /motoboy|frete|entrega|uber|combustivel|estacionamento/i, categoria: 'Logística / Transporte' },
  { regex: /manutencao|equipamento|autoclave|compressor|cadeira|ar\s*condicionado|limpeza/i, categoria: 'Manutenção / Limpeza' },
];

function extrairDataDoTexto(texto: string, dataHojeIso: string): {
  dataIso: string | null;
  ehVencimentoFuturo: boolean;
} {
  const norm = normalizarTextoBusca(texto);
  const [anoH, mesH, diaH] = dataHojeIso.split('-').map(Number);
  const hoje = new Date(anoH, (mesH || 1) - 1, diaH || 1, 12, 0, 0);
  const fmt = (d: Date) => toIsoDateOnly(d);

  // Data explícita dd/mm/yyyy ou dd/mm
  const mDataCompleta = norm.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (mDataCompleta) {
    const d = Number(mDataCompleta[1]);
    const m = Number(mDataCompleta[2]);
    let y = mDataCompleta[3] ? Number(mDataCompleta[3]) : anoH;
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      return {
        dataIso: iso,
        ehVencimentoFuturo: iso > dataHojeIso || /\b(venc|para\s+dia|vence)\b/.test(norm),
      };
    }
  }

  if (/\bhoje\b/.test(norm)) {
    return { dataIso: dataHojeIso, ehVencimentoFuturo: false };
  }
  if (/\bontem\b/.test(norm)) {
    const d = new Date(hoje);
    d.setDate(d.getDate() - 1);
    return { dataIso: fmt(d), ehVencimentoFuturo: false };
  }
  if (/\bamanha\b/.test(norm)) {
    const d = new Date(hoje);
    d.setDate(d.getDate() + 1);
    return { dataIso: fmt(d), ehVencimentoFuturo: true };
  }

  // "daqui a N dias"
  const mDias = norm.match(/daqui\s+a\s+(\d{1,3})\s+dias?/);
  if (mDias) {
    const d = new Date(hoje);
    d.setDate(d.getDate() + Number(mDias[1]));
    return { dataIso: fmt(d), ehVencimentoFuturo: true };
  }

  // "dia 15" / "todo dia 20"
  const mDia = norm.match(/\bdia\s+(\d{1,2})\b/);
  if (mDia) {
    const dia = Number(mDia[1]);
    if (dia >= 1 && dia <= 31) {
      const alvo = new Date(anoH, (mesH || 1) - 1, dia, 12, 0, 0);
      if (alvo < hoje && /\b(vence|vencimento|para\s+o?\s*dia|proximo)\b/.test(norm)) {
        alvo.setMonth(alvo.getMonth() + 1);
      }
      const iso = fmt(alvo);
      return { dataIso: iso, ehVencimentoFuturo: iso > dataHojeIso || /\b(vence|vencimento)\b/.test(norm) };
    }
  }

  return { dataIso: null, ehVencimentoFuturo: false };
}

function encontrarContaNoTrecho(
  trecho: string,
  contas: Array<{ id: string; nome: string; instituicao?: string; tipo?: string }>
): { matches: Array<{ id: string; nome: string }> } {
  const norm = normalizarTextoBusca(trecho);
  const matches: Array<{ id: string; nome: string }> = [];

  for (const c of contas || []) {
    const nomeNorm = normalizarTextoBusca(c.nome);
    const instNorm = normalizarTextoBusca(c.instituicao || '');
    const tokensNome = nomeNorm.split(/\s+/).filter((t) => t.length >= 3 && !['conta', 'banco', 'cartao', 'caixa'].includes(t));

    // Trata "caixa" especificamente (Caixa Econômica vs Caixa Físico)
    const matchExato =
      (nomeNorm.length >= 3 && norm.includes(nomeNorm)) ||
      (instNorm.length >= 3 && norm.includes(instNorm));

    const matchToken =
      tokensNome.some((tk) => new RegExp(`\\b${tk}\\b`, 'i').test(norm)) ||
      (/\bcaixa\b/.test(norm) && /\bcaixa\b/.test(`${nomeNorm} ${instNorm}`));

    if (matchExato || matchToken) {
      matches.push({ id: c.id, nome: c.nome });
    }
  }

  // Prioriza matches exatos caso exista match mais específico
  const exatos = matches.filter((m) => norm.includes(normalizarTextoBusca(m.nome)));
  return { matches: exatos.length > 0 ? exatos : matches };
}

function encontrarOperadoraNoTrecho(
  trecho: string,
  operadoras: Array<{ id: string; nome: string }>
): { matches: Array<{ id: string; nome: string }> } {
  const norm = normalizarTextoBusca(trecho);
  const matches: Array<{ id: string; nome: string }> = [];
  for (const op of operadoras || []) {
    const opNorm = normalizarTextoBusca(op.nome);
    if (!opNorm) continue;
    if (norm.includes(opNorm) || opNorm.split(/\s+/).some((tk) => tk.length >= 3 && new RegExp(`\\b${tk}\\b`, 'i').test(norm))) {
      matches.push({ id: op.id, nome: op.nome });
    }
  }
  return { matches };
}

function detectarModalidadeNoTrecho(trecho: string): {
  modalidade: ModalidadePagamentoExpandida;
  metodoLegado: MetodoPagamento;
  naoMonetario: boolean;
} | null {
  const norm = normalizarTextoBusca(trecho);
  if (/\bparceria\b|permuta|compensacao/.test(norm)) {
    return { modalidade: 'parceria', metodoLegado: 'dinheiro', naoMonetario: true };
  }
  if (/\bcapim\b|financiamento/.test(norm)) {
    return { modalidade: 'financiamento_capim', metodoLegado: 'boleto', naoMonetario: false };
  }
  if (/pix\s+parcelado/.test(norm)) {
    return { modalidade: 'pix_parcelado', metodoLegado: 'pix_parcelado', naoMonetario: false };
  }
  if (/\bpix\b/.test(norm)) {
    return { modalidade: 'pix', metodoLegado: 'pix', naoMonetario: false };
  }
  if (/debito|cartao\s+de\s+debito/.test(norm)) {
    return { modalidade: 'cartao_debito', metodoLegado: 'cartao', naoMonetario: false };
  }
  if (/cartao|credito|maquininha|\bton\b|stone|cielo|rede|getnet|pagseguro|infinitepay.*(?:x|vez)/.test(norm)) {
    return { modalidade: 'cartao_credito', metodoLegado: 'cartao', naoMonetario: false };
  }
  if (/boleto/.test(norm)) {
    return { modalidade: 'boleto_parcelado', metodoLegado: 'boleto', naoMonetario: false };
  }
  if (/dinheiro|especie|em\s+maos/.test(norm)) {
    return { modalidade: 'dinheiro', metodoLegado: 'dinheiro', naoMonetario: false };
  }
  if (/transferencia|\bted\b|\bdoc\b/.test(norm)) {
    return { modalidade: 'transferencia', metodoLegado: 'transferencia', naoMonetario: false };
  }
  return null;
}

function extrairParcelasNoTrecho(trecho: string): number {
  const norm = normalizarTextoBusca(trecho);
  const m = norm.match(/\b(\d{1,2})\s*(?:x|vezes|parcelas?)\b/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 36) return n;
  }
  return 1;
}

export function interpretarTransacaoInteligente(params: {
  textoBruto: string;
  pacientes: Array<{ id: string; nome: string }>;
  orcamentos: any[];
  transacoes: Transacao[];
  contas: Array<{ id: string; nome: string; instituicao?: string; tipo?: string }>;
  operadoras: Array<{ id: string; nome: string }>;
  dataHojeIso?: string;
}): ResultadoInterpretacaoTransacao {
  const texto = String(params.textoBruto || '').trim();
  const norm = normalizarTextoBusca(texto);
  const dataHojeIso = params.dataHojeIso || toIsoDateOnly(new Date());

  const ambiguidades: string[] = [];
  const alertas: string[] = [];

  // 1. Detectar tipo de operação principal
  let operacao: OperacaoFinanceiraPrincipal = 'recebimento';
  let tipo: TipoTransacao = 'receita';
  let status: StatusTransacao = 'pago';

  if (/\b(transferi|transferir|transferencia\s+entre|mover\s+saldo|passei.*para\s+a?\s*conta)\b/.test(norm)) {
    operacao = 'transferencia';
    tipo = 'despesa';
    status = 'pago';
  } else if (
    /\b(paguei|pago\s+de|despesa|comprei|compra\s+de|conta\s+de\s+(luz|energia|agua|internet|aluguel)|fornecedor|boleto\s+da\s+dental|a\s+pagar|pagar\s+r\$|gastei|motoboy|laboratorio|protetico)\b/.test(
      norm
    )
  ) {
    operacao = 'despesa';
    tipo = 'despesa';
    status = /\b(a\s+pagar|vence|vencimento|vai\s+vencer|futuro|agendad|pendente)\b/.test(norm) && !/\bpaguei\b/.test(norm)
      ? 'pendente'
      : 'pago';
  } else if (
    /\b(a\s+receber|vai\s+pagar|ficou\s+para\s+pagar|cobrar|parcela\s+futura|pendente\s+de\s+recebimento)\b/.test(norm) &&
    !/\brecebi\b/.test(norm)
  ) {
    operacao = 'conta_a_receber';
    tipo = 'receita';
    status = 'pendente';
  } else {
    operacao = 'recebimento';
    tipo = 'receita';
    status = 'pago';
  }

  // 2. Data / vencimento
  const dataExtr = extrairDataDoTexto(texto, dataHojeIso);
  const dataIso = !dataExtr.ehVencimentoFuturo ? dataExtr.dataIso : null;
  const vencimentoIso = dataExtr.ehVencimentoFuturo ? dataExtr.dataIso : null;

  // 3. Matching de Paciente (SOMENTE entre pacientes existentes — NUNCA inventa!)
  let pacienteId: string | null = null;
  let pacienteNome: string | null = null;
  const pacientesCandidatos: Array<{ id: string; nome: string }> = [];

  if (operacao === 'recebimento' || operacao === 'conta_a_receber') {
    const pontuados: Array<{ id: string; nome: string; score: number }> = [];
    for (const p of params.pacientes || []) {
      const pNorm = normalizarTextoBusca(p.nome);
      if (!pNorm) continue;
      if (norm.includes(pNorm)) {
        pontuados.push({ id: p.id, nome: p.nome, score: 100 + pNorm.length });
        continue;
      }
      const tokens = pNorm.split(/\s+/).filter((t) => t.length >= 3);
      if (tokens.length >= 2) {
        const doisPrimeiros = `${tokens[0]} ${tokens[1]}`;
        if (norm.includes(doisPrimeiros)) {
          pontuados.push({ id: p.id, nome: p.nome, score: 85 + doisPrimeiros.length });
          continue;
        }
      }
      if (tokens.length >= 1 && tokens[0].length >= 4 && new RegExp(`\\b(?:da|do|de|paciente)\\s+${tokens[0]}\\b`, 'i').test(norm)) {
        pontuados.push({ id: p.id, nome: p.nome, score: 60 });
      }
    }

    pontuados.sort((a, b) => b.score - a.score);
    if (pontuados.length === 1 || (pontuados.length > 1 && pontuados[0].score - pontuados[1].score >= 20)) {
      pacienteId = pontuados[0].id;
      pacienteNome = pontuados[0].nome;
      pacientesCandidatos.push({ id: pontuados[0].id, nome: pontuados[0].nome });
    } else if (pontuados.length > 1) {
      pontuados.slice(0, 4).forEach((c) => pacientesCandidatos.push({ id: c.id, nome: c.nome }));
      ambiguidades.push(
        `Mais de um paciente corresponde ao texto (${pacientesCandidatos.map((c) => c.nome).join(', ')}). Selecione o paciente correto.`
      );
    }
  }

  // 4. Matching de Orçamento / Tratamento do paciente (sem vincular ambiguamente!)
  let orcamentoId: string | null = null;
  let orcamentoTitulo: string | null = null;
  const orcamentosCandidatos: Array<{ id: string; titulo: string; saldo: number }> = [];

  if (pacienteId && (operacao === 'recebimento' || operacao === 'conta_a_receber')) {
    const orcsPac = (params.orcamentos || []).filter(
      (o: any) => o && o.pacienteId === pacienteId && (o.status === 'aprovado' || o.status === 'formalizado')
    );

    const comSaldo = orcsPac.map((o: any) => {
      const s = calcularSaldoOrcamento(o, params.transacoes || [], params.orcamentos || []);
      const itensTexto = Array.isArray(o.itens) ? o.itens.map((i: any) => i.nome || '').join(' ') : '';
      return {
        id: o.id,
        titulo: o.titulo || (Array.isArray(o.itens) && o.itens[0]?.nome) || `Orçamento #${String(o.id).slice(0, 8)}`,
        itensNorm: normalizarTextoBusca(`${o.titulo || ''} ${itensTexto}`),
        saldo: s.saldo,
      };
    });

    comSaldo.forEach((c) => orcamentosCandidatos.push({ id: c.id, titulo: c.titulo, saldo: c.saldo }));

    if (comSaldo.length === 1) {
      orcamentoId = comSaldo[0].id;
      orcamentoTitulo = comSaldo[0].titulo;
    } else if (comSaldo.length > 1) {
      // Tenta desambiguar por palavras do procedimento mencionado no texto ("lentes em resina", "clareamento", etc.)
      const matchesPorProc = comSaldo.filter((c) => {
        const palavras = c.itensNorm.split(/\s+/).filter((w) => w.length >= 4 && !['valor', 'plano', 'resina'].includes(w));
        return palavras.some((w) => norm.includes(w));
      });
      if (matchesPorProc.length === 1) {
        orcamentoId = matchesPorProc[0].id;
        orcamentoTitulo = matchesPorProc[0].titulo;
      } else {
        ambiguidades.push(
          `O paciente possui ${comSaldo.length} tratamentos/orçamentos aprovados. Escolha manualmente qual orçamento deseja vincular.`
        );
      }
    }
  }

  // 5. Extração de valores e formas de pagamento (simples ou composto "sendo R$ X no PIX e R$ Y no cartão em 3x")
  const formas: FormaInterpretadaTransacao[] = [];
  let valorTotalCentavos: number | null = null;
  let contaOrigemId: string | null = null;
  let contaOrigemNome: string | null = null;
  let contaDestinoId: string | null = null;
  let contaDestinoNome: string | null = null;

  // Extrai todas as menções monetárias "R$ X" ou "X reais"
  const regexValorGlobal = /(?:R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?))|(?:\b(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*reais\b)/gi;
  const todosValoresEncontrados: Array<{ centavos: number; index: number; raw: string }> = [];
  let mVal: RegExpExecArray | null;
  while ((mVal = regexValorGlobal.exec(texto)) !== null) {
    const rawNum = mVal[1] || mVal[2] || '';
    const cent = parseValorBRParaCentavos(rawNum);
    if (cent !== null && cent > 0) {
      todosValoresEncontrados.push({ centavos: cent, index: mVal.index, raw: mVal[0] });
    }
  }

  if (operacao === 'transferencia') {
    valorTotalCentavos = todosValoresEncontrados[0]?.centavos ?? null;
    // Detecta "da <origem> para <destino>"
    const mTransf = texto.match(/\b(?:da|do|de)\s+(.+?)\s+(?:para|pra)\s+(?:a\s+|o\s+)?(.+?)(?:\s+hoje|\s+ontem|[.,]|$)/i);
    if (mTransf) {
      const resOrig = encontrarContaNoTrecho(mTransf[1], params.contas);
      const resDest = encontrarContaNoTrecho(mTransf[2], params.contas);
      if (resOrig.matches.length === 1) {
        contaOrigemId = resOrig.matches[0].id;
        contaOrigemNome = resOrig.matches[0].nome;
      } else if (resOrig.matches.length > 1) {
        ambiguidades.push('Mais de uma conta de origem corresponde ao texto. Selecione manualmente.');
      }
      if (resDest.matches.length === 1) {
        contaDestinoId = resDest.matches[0].id;
        contaDestinoNome = resDest.matches[0].nome;
      } else if (resDest.matches.length > 1) {
        ambiguidades.push('Mais de uma conta de destino corresponde ao texto. Selecione manualmente.');
      }
    }
  } else {
    // Verifica se há divisão composta ("sendo ...", "dividido em ...")
    const idxSendo = norm.search(/\b(sendo|dividido\s+em|dividida\s+em)\b/);
    const parteComposta = idxSendo >= 0 ? texto.slice(idxSendo) : '';

    if (parteComposta) {
      // Valor total normalmente aparece ANTES de "sendo"
      const antesSendo = texto.slice(0, idxSendo);
      const mTotalAntes = /(?:R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?))|(?:\b(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*reais\b)/i.exec(antesSendo);
      if (mTotalAntes) {
        valorTotalCentavos = parseValorBRParaCentavos(mTotalAntes[1] || mTotalAntes[2] || '');
      }

      // Segmenta os blocos após "sendo" por " e " ou ";" ou "," seguido de valor/forma
      const segmentos = parteComposta
        .replace(/^\s*(?:sendo|dividid[oa]\s+em)\s*/i, '')
        .split(/\s+e\s+(?=(?:R\$|\d|no\s+|na\s+|em\s+|pelo\s+|pela\s+))|;/i)
        .map((s) => s.trim())
        .filter(Boolean);

      for (const seg of segmentos) {
        const mSegVal = /(?:R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?))|(?:\b(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*reais\b)/i.exec(seg);
        const segCent = mSegVal ? parseValorBRParaCentavos(mSegVal[1] || mSegVal[2] || '') : null;
        const mod = detectarModalidadeNoTrecho(seg);
        if (!mod && !segCent) continue;

        const modalidadeFinal = mod || { modalidade: 'pix' as const, metodoLegado: 'pix' as const, naoMonetario: false };
        const parc = extrairParcelasNoTrecho(seg);
        const cMatch = encontrarContaNoTrecho(seg, params.contas);
        const opMatch = encontrarOperadoraNoTrecho(seg, params.operadoras);

        if (cMatch.matches.length > 1) {
          ambiguidades.push(`Mais de uma conta corresponde a "${seg}": ${cMatch.matches.map((c) => c.nome).join(', ')}.`);
        }

        formas.push({
          modalidade: modalidadeFinal.modalidade,
          metodoLegado: modalidadeFinal.metodoLegado,
          valorCentavos: segCent || 0,
          parcelas: parc,
          contaId: cMatch.matches.length === 1 ? cMatch.matches[0].id : undefined,
          contaNome: cMatch.matches.length === 1 ? cMatch.matches[0].nome : undefined,
          operadoraId: opMatch.matches.length === 1 ? opMatch.matches[0].id : undefined,
          operadoraNome: opMatch.matches.length === 1 ? opMatch.matches[0].nome : undefined,
          naoMonetario: modalidadeFinal.naoMonetario,
        });
      }

      const somaFormas = formas.reduce((s, f) => s + f.valorCentavos, 0);
      if (valorTotalCentavos === null && somaFormas > 0) {
        valorTotalCentavos = somaFormas;
      } else if (valorTotalCentavos !== null && somaFormas > 0 && Math.abs(valorTotalCentavos - somaFormas) > 1) {
        ambiguidades.push(
          `A soma das formas (R$ ${centavosParaReais(somaFormas).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) difere do valor total citado (R$ ${centavosParaReais(valorTotalCentavos).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}). Revise antes de confirmar.`
        );
      }
    } else {
      // Operação simples (1 forma de pagamento)
      valorTotalCentavos = todosValoresEncontrados[0]?.centavos ?? null;
      const mod = detectarModalidadeNoTrecho(texto);
      const parc = extrairParcelasNoTrecho(texto);
      const cMatch = encontrarContaNoTrecho(texto, params.contas);
      const opMatch = encontrarOperadoraNoTrecho(texto, params.operadoras);

      if (cMatch.matches.length > 1) {
        ambiguidades.push(
          `Mais de uma conta corresponde ao texto (${cMatch.matches.map((c) => c.nome).join(', ')}). Escolha a conta correta.`
        );
      }

      if (mod || valorTotalCentavos) {
        const modEf = mod || { modalidade: 'pix' as const, metodoLegado: 'pix' as const, naoMonetario: false };
        formas.push({
          modalidade: modEf.modalidade,
          metodoLegado: modEf.metodoLegado,
          valorCentavos: valorTotalCentavos || 0,
          parcelas: parc,
          contaId: cMatch.matches.length === 1 ? cMatch.matches[0].id : undefined,
          contaNome: cMatch.matches.length === 1 ? cMatch.matches[0].nome : undefined,
          operadoraId: opMatch.matches.length === 1 ? opMatch.matches[0].id : undefined,
          operadoraNome: opMatch.matches.length === 1 ? opMatch.matches[0].nome : undefined,
          naoMonetario: modEf.naoMonetario,
        });
      }
    }
  }

  // 6. Categoria e Descrição sugeridas (sem inventar)
  let categoriaSugerida = operacao === 'despesa' ? 'Outros' : 'Tratamento Odontológico';
  if (operacao === 'despesa') {
    for (const item of CATEGORIAS_DESPESA_MAP) {
      if (item.regex.test(norm)) {
        categoriaSugerida = item.categoria;
        break;
      }
    }
  }

  let descricaoSugerida = '';
  if (operacao === 'transferencia') {
    descricaoSugerida =
      contaOrigemNome && contaDestinoNome
        ? `Transferência ${contaOrigemNome} → ${contaDestinoNome}`
        : 'Transferência entre contas';
  } else if (operacao === 'despesa') {
    const mDesc = texto.match(/(?:paguei|gastei|comprei|despesa|conta)\s+(?:hoje\s+|ontem\s+)?(?:R\$\s*[\d.,]+\s+)?(?:de\s+|com\s+|para\s+)?([^.,;]+?)(?:\s+(?:hoje|ontem|pelo|pela|no|na|via|em\s+\d|vence)|$)/i);
    descricaoSugerida = mDesc?.[1]?.trim()
      ? mDesc[1].trim().charAt(0).toUpperCase() + mDesc[1].trim().slice(1)
      : categoriaSugerida !== 'Outros'
        ? categoriaSugerida
        : '';
  } else {
    const mRef = texto.match(/(?:referente\s+a[os]?|referente\s+às|de\s+tratamento\s+de|do\s+tratamento\s+de)\s+([^.,;]+?)(?:\s*,?\s*sendo|\s+no\s+pix|\s+no\s+cart|$)/i);
    if (orcamentoTitulo) {
      descricaoSugerida = orcamentoTitulo;
    } else if (mRef?.[1]?.trim()) {
      const limpo = mRef[1].trim();
      descricaoSugerida = limpo.charAt(0).toUpperCase() + limpo.slice(1);
    } else if (pacienteNome) {
      descricaoSugerida = `Recebimento — ${pacienteNome}`;
    }
  }

  // Alertas objetivos (nunca inventa campos faltantes!)
  if (valorTotalCentavos === null) {
    alertas.push('Nenhum valor monetário explícito foi identificado no texto. Informe o valor manualmente.');
  }
  if (operacao === 'recebimento' && !pacienteId && pacientesCandidatos.length === 0) {
    alertas.push('Nenhum paciente cadastrado foi identificado automaticamente (você pode selecionar um paciente ou lançar como outra receita).');
  }
  if (formas.some((f) => !f.contaId && !f.operadoraId && !f.naoMonetario && f.modalidade !== 'dinheiro')) {
    alertas.push('Nenhuma conta/operadora específica foi citada ou encontrada — será aplicada a conta padrão configurada ou solicitada sua escolha.');
  }

  const camposIdentificados = [
    valorTotalCentavos !== null,
    Boolean(dataIso || vencimentoIso),
    Boolean(pacienteId),
    Boolean(orcamentoId),
    formas.length > 0,
    Boolean(descricaoSugerida),
    Boolean(contaOrigemId && contaDestinoId),
  ].filter(Boolean).length;

  return {
    operacao,
    tipo,
    status,
    valorTotalCentavos,
    dataIso,
    vencimentoIso,
    pacienteId,
    pacienteNome,
    pacientesCandidatos,
    orcamentoId,
    orcamentoTitulo,
    orcamentosCandidatos,
    categoriaSugerida,
    descricaoSugerida,
    formas,
    contaOrigemId,
    contaOrigemNome,
    contaDestinoId,
    contaDestinoNome,
    ambiguidades,
    alertas,
    camposIdentificados,
  };
}
