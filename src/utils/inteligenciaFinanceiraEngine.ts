/**
 * Motor Puro da V4.9.0 — Inteligência Financeira, Custos e Rentabilidade
 *
 * Princípios contábeis e de segurança:
 * - Precisão monetária com arredondamento consistente em centavos.
 * - NUNCA atribui custos fictícios a tratamentos históricos sem cadastro prévio.
 * - NUNCA mistura competência (contratado/faturado) com caixa (recebido).
 * - NUNCA contabiliza transferências entre contas como receita ou despesa.
 * - NUNCA duplica taxas de cartão já descontadas em transações.
 * - NUNCA apresenta estimativas gerenciais como lucro contábil confirmado.
 * - Exclusivo para usuários autorizados (jamais exposto em links públicos ou PDFs).
 */

export interface MaterialCustoItem {
  nome: string;
  quantidade: number;
  custoUnitario: number;
}

export interface CustoProcedimentoConfig {
  id: string;
  procedimentoNome: string;
  materiais: MaterialCustoItem[];
  laboratorio: number;
  parceiros: number;
  comissaoPercent: number;
  taxaCartaoPercent: number;
  impostoPercent: number;
  tempoCadeiraMin: number;
  outrosCustosFixos: number;
}

export interface PremissasHoraClinica {
  aluguel: number;
  condominio: number;
  energia: number;
  internet: number;
  sistemas: number;
  contabilidade: number;
  funcionarios: number;
  proLabore: number;
  manutencao: number;
  limpeza: number;
  esterilizacao: number;
  outrasDespesas: number;
  horasDisponiveisMes: number;
  horasProdutivasMes: number;
}

export interface MetasFinanceirasMensais {
  metaFaturamento: number;
  metaRecebimentos: number;
  metaTratamentosFechados: number;
  metaAvaliacoes: number;
  metaConversaoPercent: number;
  metaMargemPercent: number;
}

export interface ConfigInteligenciaFinanceira {
  premissasHoraClinica: PremissasHoraClinica;
  custosProcedimentos: CustoProcedimentoConfig[];
  metasMensais: MetasFinanceirasMensais;
}

export const DEFAULT_PREMISSAS_HORA_CLINICA: PremissasHoraClinica = {
  aluguel: 0,
  condominio: 0,
  energia: 0,
  internet: 0,
  sistemas: 0,
  contabilidade: 0,
  funcionarios: 0,
  proLabore: 0,
  manutencao: 0,
  limpeza: 0,
  esterilizacao: 0,
  outrasDespesas: 0,
  horasDisponiveisMes: 160,
  horasProdutivasMes: 112,
};

export const DEFAULT_METAS_MENSAIS: MetasFinanceirasMensais = {
  metaFaturamento: 0,
  metaRecebimentos: 0,
  metaTratamentosFechados: 0,
  metaAvaliacoes: 0,
  metaConversaoPercent: 0,
  metaMargemPercent: 0,
};

export const DEFAULT_CONFIG_INTELIGENCIA_FINANCEIRA: ConfigInteligenciaFinanceira = {
  premissasHoraClinica: DEFAULT_PREMISSAS_HORA_CLINICA,
  custosProcedimentos: [],
  metasMensais: DEFAULT_METAS_MENSAIS,
};

const toCentavos = (n: number): number => Math.round((Number(n || 0) + Number.EPSILON) * 100);
const fromCentavos = (c: number): number => Math.round(c) / 100;
const round2 = (n: number): number => fromCentavos(toCentavos(n));

function deduplicarPorId<T extends { id?: any }>(lista: T[]): T[] {
  const vistos = new Set<string>();
  const out: T[] = [];
  for (const item of lista || []) {
    if (!item) continue;
    const id = item.id !== undefined && item.id !== null ? String(item.id) : '';
    if (id) {
      if (vistos.has(id)) continue;
      vistos.add(id);
    }
    out.push(item);
  }
  return out;
}

export function calcularCustoHoraClinica(premissas: PremissasHoraClinica) {
  const despesaMensalCentavos =
    toCentavos(premissas.aluguel) +
    toCentavos(premissas.condominio) +
    toCentavos(premissas.energia) +
    toCentavos(premissas.internet) +
    toCentavos(premissas.sistemas) +
    toCentavos(premissas.contabilidade) +
    toCentavos(premissas.funcionarios) +
    toCentavos(premissas.proLabore) +
    toCentavos(premissas.manutencao) +
    toCentavos(premissas.limpeza) +
    toCentavos(premissas.esterilizacao) +
    toCentavos(premissas.outrasDespesas);
  const despesaMensalTotal = fromCentavos(despesaMensalCentavos);
  const horasDisp = Math.max(0, Number(premissas.horasDisponiveisMes || 0));
  const horasProd = Math.max(0, Math.min(horasDisp || Number(premissas.horasProdutivasMes || 0), Number(premissas.horasProdutivasMes || 0)));

  const custoHoraDisponivel = horasDisp > 0 ? round2(despesaMensalTotal / horasDisp) : 0;
  const custoHoraProdutiva = horasProd > 0 ? round2(despesaMensalTotal / horasProd) : 0;
  const taxaOcupacaoPremissaPercent = horasDisp > 0 ? round2((horasProd / horasDisp) * 100) : 0;
  const impactoOciosidadePorHora = round2(Math.max(0, custoHoraProdutiva - custoHoraDisponivel));

  return {
    despesaMensalTotal,
    horasDisponiveisMes: horasDisp,
    horasProdutivasMes: horasProd,
    custoHoraDisponivel,
    custoHoraProdutiva,
    taxaOcupacaoPremissaPercent,
    impactoOciosidadePorHora,
    premissasConfiguradas: despesaMensalTotal > 0 && horasProd > 0,
  };
}

export function calcularCustoProcedimento(
  cfg: CustoProcedimentoConfig,
  precoVenda: number,
  custoHoraProdutiva: number
) {
  const materiaisTotal = round2(
    (cfg.materiais || []).reduce(
      (s, m) => s + Math.max(0, Number(m.quantidade || 0)) * Math.max(0, Number(m.custoUnitario || 0)),
      0
    )
  );
  const custosDiretosFixos = round2(
    materiaisTotal +
      Math.max(0, Number(cfg.laboratorio || 0)) +
      Math.max(0, Number(cfg.parceiros || 0)) +
      Math.max(0, Number(cfg.outrosCustosFixos || 0))
  );
  const percTotal =
    Math.max(0, Number(cfg.comissaoPercent || 0)) +
    Math.max(0, Number(cfg.taxaCartaoPercent || 0)) +
    Math.max(0, Number(cfg.impostoPercent || 0));
  const custosPercentuais = round2((Math.max(0, precoVenda) * percTotal) / 100);
  const custoTempoCadeira = round2((Math.max(0, Number(cfg.tempoCadeiraMin || 0)) / 60) * Math.max(0, custoHoraProdutiva));
  const custoTotalEstimado = round2(custosDiretosFixos + custosPercentuais + custoTempoCadeira);

  return {
    materiaisTotal,
    custosDiretosFixos,
    custosPercentuais,
    custoTempoCadeira,
    custoTotalEstimado,
  };
}

export interface ResultadoSimuladorPreco {
  custoDiretoTotal: number;
  custoHoraAplicado: number;
  custoBaseTotal: number;
  precoMinimoSemPrejuizo: number;
  precoRecomendado: number;
  precoComDesconto: number;
  margemAntesDescontoPercent: number;
  margemDepoisDescontoPercent: number;
  impactoTaxasReais: number;
  impactoImpostosReais: number;
  resultadoEstimadoPix: number;
  resultadoEstimadoCartao: number;
  diferencaPixVsCartao: number;
  alertaPrejuizo: boolean;
}

export function simularPrecoComercial(params: {
  custoDireto: number;
  tempoMinutos: number;
  custoHoraClinica: number;
  margemDesejadaPercent: number;
  descontoPercent: number;
  taxaCartaoPercent: number;
  impostoPercent: number;
  parcelas: number;
  precoManual?: number | null;
}): ResultadoSimuladorPreco {
  const custoDiretoTotal = round2(Math.max(0, params.custoDireto));
  const custoHoraAplicado = round2((Math.max(0, params.tempoMinutos) / 60) * Math.max(0, params.custoHoraClinica));
  const custoBaseTotal = round2(custoDiretoTotal + custoHoraAplicado);

  const taxaPerc = Math.max(0, Math.min(40, Number(params.taxaCartaoPercent || 0)));
  const impPerc = Math.max(0, Math.min(40, Number(params.impostoPercent || 0)));
  const margemAlvo = Math.max(0, Math.min(85, Number(params.margemDesejadaPercent || 0)));
  const descPerc = Math.max(0, Math.min(80, Number(params.descontoPercent || 0)));

  const divisorEquilibrio = Math.max(0.05, 1 - (taxaPerc + impPerc) / 100);
  const precoMinimoSemPrejuizo = round2(custoBaseTotal / divisorEquilibrio);

  const divisorRecomendado = Math.max(0.05, 1 - (taxaPerc + impPerc + margemAlvo) / 100);
  const precoRecomendado = round2(custoBaseTotal / divisorRecomendado);

  const precoBase = params.precoManual && params.precoManual > 0 ? round2(params.precoManual) : precoRecomendado;
  const precoComDesconto = round2(precoBase * (1 - descPerc / 100));

  const impactoTaxasAntes = round2((precoBase * taxaPerc) / 100);
  const impactoImpostosAntes = round2((precoBase * impPerc) / 100);
  const lucroAntes = round2(precoBase - custoBaseTotal - impactoTaxasAntes - impactoImpostosAntes);
  const margemAntesDescontoPercent = precoBase > 0 ? round2((lucroAntes / precoBase) * 100) : 0;

  const impactoTaxasReais = round2((precoComDesconto * taxaPerc) / 100);
  const impactoImpostosReais = round2((precoComDesconto * impPerc) / 100);
  const resultadoEstimadoCartao = round2(precoComDesconto - custoBaseTotal - impactoTaxasReais - impactoImpostosReais);
  const resultadoEstimadoPix = round2(precoComDesconto - custoBaseTotal - impactoImpostosReais);
  const margemDepoisDescontoPercent =
    precoComDesconto > 0 ? round2((resultadoEstimadoCartao / precoComDesconto) * 100) : 0;

  return {
    custoDiretoTotal,
    custoHoraAplicado,
    custoBaseTotal,
    precoMinimoSemPrejuizo,
    precoRecomendado,
    precoComDesconto,
    margemAntesDescontoPercent,
    margemDepoisDescontoPercent,
    impactoTaxasReais,
    impactoImpostosReais,
    resultadoEstimadoPix,
    resultadoEstimadoCartao,
    diferencaPixVsCartao: round2(resultadoEstimadoPix - resultadoEstimadoCartao),
    alertaPrejuizo: resultadoEstimadoCartao < 0,
  };
}

export interface RentabilidadeTratamentoItem {
  orcamentoId: string;
  titulo: string;
  pacienteNome: string;
  valorContratado: number;
  descontoConcedido: number;
  receitaRecebida: number;
  receitaPrevista: number;
  custosDiretos: number | null;
  taxasEfetivas: number;
  custosIndiretosEstimados: number | null;
  margemContribuicao: number | null;
  margemPercentual: number | null;
  resultadoEstimado: number | null;
  possuiCustoCadastrado: boolean;
}

function ehTransferencia(tx: any): boolean {
  const tipo = String(tx?.tipo || '').toLowerCase();
  const cat = String(tx?.categoria || '').toLowerCase();
  return (
    tipo === 'transferencia' ||
    Boolean(tx?.transferencia_id || tx?.transferenciaId) ||
    cat.includes('transferência entre contas') ||
    cat.includes('transferencia entre contas')
  );
}

export function calcularRentabilidadeTratamentos(params: {
  orcamentosAprovados: any[];
  transacoes: any[];
  custosProcedimentos: CustoProcedimentoConfig[];
  custoHoraProdutiva: number;
}): RentabilidadeTratamentoItem[] {
  const custosMap = new Map<string, CustoProcedimentoConfig>();
  (params.custosProcedimentos || []).forEach((c) => {
    custosMap.set(c.procedimentoNome.trim().toLowerCase(), c);
  });

  const orcsUnicos = deduplicarPorId(params.orcamentosAprovados || []);
  const txsUnicas = deduplicarPorId(params.transacoes || []);

  return orcsUnicos.map((orc) => {
    const valorContratadoCent = toCentavos(Number(orc?.total ?? orc?.valor_total ?? 0));
    const valorContratado = fromCentavos(valorContratadoCent);
    const descontoConcedido = fromCentavos(toCentavos(Number(orc?.desconto || 0)));
    const txsOrc = txsUnicas.filter(
      (t) =>
        !ehTransferencia(t) &&
        t?.tipo === 'receita' &&
        t?.status !== 'cancelado' &&
        t?.status !== 'estornado' &&
        String(t?.orcamentoId || t?.orcamento_id || '') === String(orc.id)
    );
    const receitaRecebidaCent = txsOrc.reduce((s, t) => {
      if (t?.status === 'pago') return s + toCentavos(Number(t?.valor || 0));
      if (t?.status === 'parcial' || t?.status === 'recebido_parcialmente') {
        return s + toCentavos(Number(t?.valor_pago ?? t?.valorPago ?? 0));
      }
      return s;
    }, 0);
    const receitaRecebida = fromCentavos(receitaRecebidaCent);
    const receitaPrevista = fromCentavos(Math.max(0, valorContratadoCent - receitaRecebidaCent));

    // Taxas já registradas nas transações (em centavos exatos, sem duplicar!)
    const taxasEfetivasCent = txsOrc.reduce((s, t) => s + toCentavos(Number(t?.valor_taxa ?? t?.taxa_valor ?? 0)), 0);
    const taxasEfetivas = fromCentavos(taxasEfetivasCent);

    // Verifica se há custos cadastrados correspondentes aos itens deste orçamento (NUNCA inventa custo fictício)
    const itens = Array.isArray(orc?.itens) ? orc.itens : [];
    let somaCustosDiretos = 0;
    let somaIndiretos = 0;
    let encontrouAlgumCusto = false;

    itens.forEach((it: any) => {
      const nome = String(it?.nome || '').trim().toLowerCase();
      const cfg = custosMap.get(nome);
      if (cfg) {
        encontrouAlgumCusto = true;
        const qtd = Math.max(1, Number(it?.quantidade || 1));
        const valItem = Number(it?.valor || 0) * qtd;
        const calc = calcularCustoProcedimento(cfg, valItem, params.custoHoraProdutiva);
        somaCustosDiretos += calc.custosDiretosFixos * qtd;
        somaIndiretos += calc.custoTempoCadeira * qtd;
      }
    });

    const custosDiretos = encontrouAlgumCusto ? round2(somaCustosDiretos) : null;
    const custosIndiretosEstimados =
      encontrouAlgumCusto && params.custoHoraProdutiva > 0 ? round2(somaIndiretos) : null;
    const margemContribuicao =
      custosDiretos !== null ? round2(valorContratado - custosDiretos - taxasEfetivas) : null;
    const resultadoEstimado =
      margemContribuicao !== null
        ? round2(margemContribuicao - Number(custosIndiretosEstimados || 0))
        : null;
    const margemPercentual =
      resultadoEstimado !== null && valorContratado > 0
        ? round2((resultadoEstimado / valorContratado) * 100)
        : null;

    return {
      orcamentoId: String(orc.id),
      titulo: String(orc.titulo || 'Tratamento contratado'),
      pacienteNome: String(orc.paciente_nome || orc.pacienteNome || 'Paciente'),
      valorContratado,
      descontoConcedido,
      receitaRecebida,
      receitaPrevista,
      custosDiretos,
      taxasEfetivas,
      custosIndiretosEstimados,
      margemContribuicao,
      margemPercentual,
      resultadoEstimado,
      possuiCustoCadastrado: encontrouAlgumCusto,
    };
  });
}

export function calcularDashboardGerencial(params: {
  orcamentos: any[];
  transacoes: any[];
  consultas: any[];
  horasDisponiveisMes: number;
  horasProdutivasMes: number;
  agora?: Date;
}) {
  const agora = params.agora || new Date();
  const hojeIso = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
  const mesAtualPrefix = hojeIso.slice(0, 7);

  const iso = (raw: any) => String(raw || '').slice(0, 10);

  const txsValidas = deduplicarPorId(params.transacoes || []).filter(
    (t) => t && t.status !== 'cancelado' && t.status !== 'estornado' && !ehTransferencia(t)
  );
  const orcsUnicos = deduplicarPorId(params.orcamentos || []);

  // Regime de CAIXA (recebimentos efetivamente pagos no mês — centavos exatos)
  const recebimentosCaixaCent = txsValidas
    .filter((t) => t.tipo === 'receita' && (t.status === 'pago' || t.status === 'parcial' || t.status === 'recebido_parcialmente') && iso(t.data_pagamento || t.dataPagamento || t.data).startsWith(mesAtualPrefix))
    .reduce((s, t) => s + toCentavos(t.status === 'pago' ? Number(t.valor || 0) : Number(t.valor_pago ?? t.valorPago ?? 0)), 0);
  const recebimentosCaixaMes = fromCentavos(recebimentosCaixaCent);
  const despesasPagasCent = txsValidas
    .filter((t) => t.tipo === 'despesa' && t.status === 'pago' && iso(t.data_pagamento || t.dataPagamento || t.data).startsWith(mesAtualPrefix))
    .reduce((s, t) => s + toCentavos(Number(t.valor || 0)), 0);
  const despesasPagasMes = fromCentavos(despesasPagasCent);

  // Regime de COMPETÊNCIA (orçamentos aprovados no mês — centavos exatos)
  const orcsMes = orcsUnicos.filter((o) =>
    iso(o?.aprovado_em || o?.criado_em || o?.createdAt || o?.data).startsWith(mesAtualPrefix)
  );
  const aprovadosMes = orcsMes.filter((o) => o?.status === 'aprovado');
  const receitaContratadaCent = aprovadosMes.reduce((s, o) => s + toCentavos(Number(o?.total ?? o?.valor_total ?? 0)), 0);
  const receitaContratadaMes = fromCentavos(receitaContratadaCent);
  const ticketMedio = aprovadosMes.length > 0 ? fromCentavos(Math.round(receitaContratadaCent / aprovadosMes.length)) : 0;

  const baseConversao = orcsUnicos.filter((o) =>
    ['enviado', 'aguardando_aprovacao', 'aprovado', 'recusado', 'rejeitado'].includes(String(o?.status || '').toLowerCase())
  );
  const aprovadosTotal = baseConversao.filter((o) => o?.status === 'aprovado').length;
  const taxaConversaoPercent =
    baseConversao.length > 0 ? round2((aprovadosTotal / baseConversao.length) * 100) : null;

  // Inadimplência (receitas não pagas com vencimento anterior a hoje — centavos exatos)
  const valorPendenteTxCent = (t: any) => {
    const totalC = toCentavos(Number(t?.valor || 0));
    if (t?.status === 'parcial' || t?.status === 'recebido_parcialmente') {
      return Math.max(0, totalC - toCentavos(Number(t?.valor_pago ?? t?.valorPago ?? 0)));
    }
    return totalC;
  };
  const inadimplenciaCent = txsValidas
    .filter((t) => t.tipo === 'receita' && t.status !== 'pago' && iso(t.data_vencimento || t.vencimento || t.data) && iso(t.data_vencimento || t.vencimento || t.data) < hojeIso)
    .reduce((s, t) => s + valorPendenteTxCent(t), 0);
  const inadimplenciaTotal = fromCentavos(inadimplenciaCent);

  // Projeção de Fluxo de Caixa 30 / 60 / 90 dias (receitas pendentes - despesas pendentes em centavos)
  const addD = (d: number) => {
    const dt = new Date(agora);
    dt.setDate(dt.getDate() + d);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };
  const d30 = addD(30);
  const d60 = addD(60);
  const d90 = addD(90);

  const projJanela = (ateIso: string) => {
    const recC = txsValidas
      .filter((t) => {
        const dtV = iso(t.data_vencimento || t.vencimento || t.data);
        return t.tipo === 'receita' && t.status !== 'pago' && dtV >= hojeIso && dtV <= ateIso;
      })
      .reduce((s, t) => s + valorPendenteTxCent(t), 0);
    const despC = txsValidas
      .filter((t) => {
        const dtV = iso(t.data_vencimento || t.vencimento || t.data);
        return t.tipo === 'despesa' && t.status !== 'pago' && dtV >= hojeIso && dtV <= ateIso;
      })
      .reduce((s, t) => s + valorPendenteTxCent(t), 0);
    return { aReceber: fromCentavos(recC), aPagar: fromCentavos(despC), saldoProjetado: fromCentavos(recC - despC) };
  };

  // Despesas por categoria
  const despCatMap = new Map<string, number>();
  txsValidas
    .filter((t) => t.tipo === 'despesa')
    .forEach((t) => {
      const c = String(t.categoria || 'Outras despesas');
      despCatMap.set(c, round2((despCatMap.get(c) || 0) + Number(t.valor || 0)));
    });
  const despesasPorCategoria = Array.from(despCatMap.entries())
    .map(([categoria, valor]) => ({ categoria, valor }))
    .sort((a, b) => b.valor - a.valor);

  // Top procedimentos contratados
  const procMap = new Map<string, { nome: string; qtd: number; valorTotal: number }>();
  (params.orcamentos || [])
    .filter((o) => o?.status === 'aprovado')
    .forEach((o) => {
      (Array.isArray(o?.itens) ? o.itens : []).forEach((it: any) => {
        const nome = String(it?.nome || 'Procedimento').trim();
        const atual = procMap.get(nome) || { nome, qtd: 0, valorTotal: 0 };
        atual.qtd += Math.max(1, Number(it?.quantidade || 1));
        atual.valorTotal = round2(atual.valorTotal + Number(it?.valor || 0) * Math.max(1, Number(it?.quantidade || 1)));
        procMap.set(nome, atual);
      });
    });
  const topProcedimentos = Array.from(procMap.values())
    .sort((a, b) => b.valorTotal - a.valorTotal)
    .slice(0, 6);

  // Ocupação da agenda e receita por hora clínica (somente com dados suficientes)
  const consultasMes = (params.consultas || []).filter(
    (c) => iso(c?.data).startsWith(mesAtualPrefix) && !['cancelado', 'faltou'].includes(String(c?.status || '').toLowerCase())
  );
  const horasAgendadasMes = round2(
    consultasMes.reduce((s, c) => s + (Number(c?.duracao || 60) / 60), 0)
  );
  const ocupacaoAgendaPercent =
    params.horasDisponiveisMes > 0 ? round2((horasAgendadasMes / params.horasDisponiveisMes) * 100) : null;
  const receitaPorHoraClinica =
    horasAgendadasMes > 0 && recebimentosCaixaMes > 0
      ? round2(recebimentosCaixaMes / horasAgendadasMes)
      : null;

  return {
    competencia: {
      receitaContratadaMes,
      tratamentosFechadosMes: aprovadosMes.length,
      ticketMedio,
      taxaConversaoPercent,
    },
    caixa: {
      recebimentosCaixaMes,
      despesasPagasMes,
      saldoLiquidoMes: round2(recebimentosCaixaMes - despesasPagasMes),
      inadimplenciaTotal,
    },
    projecao: {
      d30: projJanela(d30),
      d60: projJanela(d60),
      d90: projJanela(d90),
    },
    operacional: {
      horasAgendadasMes,
      ocupacaoAgendaPercent,
      receitaPorHoraClinica,
      avaliacoesMes: consultasMes.filter((c) => /avalia/i.test(String(c?.procedimento || ''))).length,
    },
    despesasPorCategoria,
    topProcedimentos,
  };
}
