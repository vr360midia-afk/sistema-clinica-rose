import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  Clock,
  DollarSign,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { formatMoney } from '@/utils/exportCsv';
import {
  calcularCustoHoraClinica,
  calcularDashboardGerencial,
  calcularRentabilidadeTratamentos,
  ConfigInteligenciaFinanceira,
  CustoProcedimentoConfig,
  DEFAULT_CONFIG_INTELIGENCIA_FINANCEIRA,
  simularPrecoComercial,
} from '@/utils/inteligenciaFinanceiraEngine';

export const InteligenciaFinanceiraV490: React.FC = () => {
  const { clinicaId } = useAuth();
  const { transacoes, consultas } = useDentalSystem();
  const { configuracoes, setConfiguracoes, saveConfiguracoes, saving } = useConfiguracoes();

  const cfg: ConfigInteligenciaFinanceira = useMemo(() => {
    const raw = (configuracoes as any)?.inteligenciaFinanceiraConfig;
    return {
      premissasHoraClinica: {
        ...DEFAULT_CONFIG_INTELIGENCIA_FINANCEIRA.premissasHoraClinica,
        ...(raw?.premissasHoraClinica || {}),
      },
      custosProcedimentos: Array.isArray(raw?.custosProcedimentos) ? raw.custosProcedimentos : [],
      metasMensais: {
        ...DEFAULT_CONFIG_INTELIGENCIA_FINANCEIRA.metasMensais,
        ...(raw?.metasMensais || {}),
      },
    };
  }, [configuracoes]);

  const updateCfg = (novo: ConfigInteligenciaFinanceira) => {
    setConfiguracoes({
      ...configuracoes,
      inteligenciaFinanceiraConfig: novo,
    } as any);
  };

  const handleSalvar = async () => {
    const ok = await saveConfiguracoes({
      ...configuracoes,
      inteligenciaFinanceiraConfig: cfg,
    } as any);
    if (ok) {
      toast.success('Premissas de Inteligência Financeira salvas com segurança.');
    }
  };

  // Busca somente leitura dos orçamentos (cache 5 min)
  const { data: orcamentos = [] } = useQuery({
    queryKey: ['intel-fin-orcamentos-v490', clinicaId],
    enabled: Boolean(clinicaId),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from('orcamentos')
        .select('id, paciente_nome, titulo, status, total, valor_total, desconto, itens, criado_em, aprovado_em')
        .limit(400);
      return data || [];
    },
  });

  const horaClinica = useMemo(() => calcularCustoHoraClinica(cfg.premissasHoraClinica), [cfg.premissasHoraClinica]);

  const dashboard = useMemo(
    () =>
      calcularDashboardGerencial({
        orcamentos,
        transacoes,
        consultas,
        horasDisponiveisMes: cfg.premissasHoraClinica.horasDisponiveisMes,
        horasProdutivasMes: cfg.premissasHoraClinica.horasProdutivasMes,
      }),
    [orcamentos, transacoes, consultas, cfg.premissasHoraClinica]
  );

  const rentabilidade = useMemo(
    () =>
      calcularRentabilidadeTratamentos({
        orcamentosAprovados: orcamentos.filter((o: any) => o?.status === 'aprovado'),
        transacoes,
        custosProcedimentos: cfg.custosProcedimentos,
        custoHoraProdutiva: horaClinica.custoHoraProdutiva,
      }),
    [orcamentos, transacoes, cfg.custosProcedimentos, horaClinica.custoHoraProdutiva]
  );

  // Estado do formulário de novo custo por procedimento
  const [novoProcNome, setNovoProcNome] = useState('');
  const [novoMatCusto, setNovoMatCusto] = useState('0');
  const [novoLab, setNovoLab] = useState('0');
  const [novoTempoMin, setNovoTempoMin] = useState('60');
  const [novoTaxaPerc, setNovoTaxaPerc] = useState('4.5');
  const [novoImpPerc, setNovoImpPerc] = useState('6');

  const handleAddCustoProc = () => {
    if (!novoProcNome.trim()) {
      toast.error('Informe o nome do procedimento.');
      return;
    }
    const item: CustoProcedimentoConfig = {
      id: `cp-${Date.now()}`,
      procedimentoNome: novoProcNome.trim(),
      materiais: Number(novoMatCusto) > 0 ? [{ nome: 'Materiais clínicos', quantidade: 1, custoUnitario: Number(novoMatCusto) }] : [],
      laboratorio: Number(novoLab) || 0,
      parceiros: 0,
      comissaoPercent: 0,
      taxaCartaoPercent: Number(novoTaxaPerc) || 0,
      impostoPercent: Number(novoImpPerc) || 0,
      tempoCadeiraMin: Number(novoTempoMin) || 60,
      outrosCustosFixos: 0,
    };
    updateCfg({
      ...cfg,
      custosProcedimentos: [...cfg.custosProcedimentos, item],
    });
    setNovoProcNome('');
    toast.success('Custo adicionado à tabela. Clique em "Salvar premissas" para persistir.');
  };

  // Estado do Simulador Comercial de Preços (somente simulação — não altera catálogo/orçamentos!)
  const [simCustoDireto, setSimCustoDireto] = useState('850');
  const [simTempoMin, setSimTempoMin] = useState('180');
  const [simMargem, setSimMargem] = useState('45');
  const [simDesconto, setSimDesconto] = useState('10');
  const [simTaxa, setSimTaxa] = useState('6.5');
  const [simImposto, setSimImposto] = useState('6');
  const [simParcelas, setSimParcelas] = useState('10');

  const simulacao = useMemo(
    () =>
      simularPrecoComercial({
        custoDireto: Number(simCustoDireto) || 0,
        tempoMinutos: Number(simTempoMin) || 0,
        custoHoraClinica: horaClinica.custoHoraProdutiva,
        margemDesejadaPercent: Number(simMargem) || 0,
        descontoPercent: Number(simDesconto) || 0,
        taxaCartaoPercent: Number(simTaxa) || 0,
        impostoPercent: Number(simImposto) || 0,
        parcelas: Math.max(1, Number(simParcelas) || 1),
      }),
    [simCustoDireto, simTempoMin, horaClinica.custoHoraProdutiva, simMargem, simDesconto, simTaxa, simImposto, simParcelas]
  );

  const camposHoraClinica: Array<[keyof typeof cfg.premissasHoraClinica, string]> = [
    ['aluguel', 'Aluguel'],
    ['condominio', 'Condomínio'],
    ['energia', 'Energia elétrica'],
    ['internet', 'Internet / Telefonia'],
    ['sistemas', 'Sistemas e software'],
    ['contabilidade', 'Contabilidade'],
    ['funcionarios', 'Equipe / Funcionários'],
    ['proLabore', 'Pró-labore'],
    ['manutencao', 'Manutenção de equipamentos'],
    ['limpeza', 'Limpeza'],
    ['esterilizacao', 'Esterilização'],
    ['outrasDespesas', 'Outras despesas fixas'],
  ];

  return (
    <div className="space-y-4" data-testid="inteligencia-financeira-v490">
      {/* Cabeçalho e aviso de governança */}
      <div className="rounded-2xl border border-primary/25 bg-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary shrink-0" />
            Inteligência Financeira, Custos e Rentabilidade
          </h2>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            Acesso restrito gerencial — custos, margens e metas nunca aparecem em links públicos, contratos ou PDFs de pacientes.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={saving}
          onClick={handleSalvar}
          data-testid="btn-salvar-intel-financeira-v490"
          className="h-9 text-xs font-semibold gap-1.5"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Salvar premissas
        </Button>
      </div>

      <Tabs defaultValue="gerencial" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="gerencial" className="text-xs">Painel Gerencial & Projeção</TabsTrigger>
          <TabsTrigger value="hora_clinica" className="text-xs">Custo da Hora Clínica</TabsTrigger>
          <TabsTrigger value="rentabilidade" className="text-xs">Custos & Rentabilidade</TabsTrigger>
          <TabsTrigger value="simulador" className="text-xs">Simulador de Preços</TabsTrigger>
          <TabsTrigger value="metas" className="text-xs">Metas Mensais</TabsTrigger>
        </TabsList>

        {/* 1. PAINEL GERENCIAL & PROJEÇÃO 30/60/90 */}
        <TabsContent value="gerencial" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Card className="border-violet-500/30">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs uppercase tracking-wider text-violet-700 dark:text-violet-300">
                  Regime de Competência (Contratado no mês)
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-muted/40 p-2.5">
                  <p className="text-[11px] text-muted-foreground">Receita Contratada</p>
                  <p className="text-lg font-bold">{formatMoney(dashboard.competencia.receitaContratadaMes)}</p>
                  <p className="text-[10px] text-muted-foreground">{dashboard.competencia.tratamentosFechadosMes} fechado(s)</p>
                </div>
                <div className="rounded-lg bg-muted/40 p-2.5">
                  <p className="text-[11px] text-muted-foreground">Ticket Médio / Conversão</p>
                  <p className="text-lg font-bold">{formatMoney(dashboard.competencia.ticketMedio)}</p>
                  <p className="text-[10px] text-muted-foreground">
                    Conversão:{' '}
                    {dashboard.competencia.taxaConversaoPercent !== null
                      ? `${dashboard.competencia.taxaConversaoPercent}%`
                      : 'Dados insuficientes'}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className="border-emerald-500/30">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Regime de Caixa (Efetivamente Pago no mês — sem transferências)
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-muted/40 p-2.5">
                  <p className="text-[11px] text-muted-foreground">Recebimentos Efetivos</p>
                  <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {formatMoney(dashboard.caixa.recebimentosCaixaMes)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Despesas: {formatMoney(dashboard.caixa.despesasPagasMes)}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/40 p-2.5">
                  <p className="text-[11px] text-muted-foreground">Inadimplência Acumulada</p>
                  <p className="text-lg font-bold text-rose-600 dark:text-rose-400">
                    {formatMoney(dashboard.caixa.inadimplenciaTotal)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Receita/hora:{' '}
                    {dashboard.operacional.receitaPorHoraClinica !== null
                      ? formatMoney(dashboard.operacional.receitaPorHoraClinica)
                      : 'Sem base'}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Projeção 30 / 60 / 90 dias */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                Projeção de Fluxo de Caixa (30, 60 e 90 dias)
              </CardTitle>
              <CardDescription className="text-xs">
                Baseada exclusivamente em parcelas a receber e contas a pagar registradas, excluindo transferências internas.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              {[
                { label: 'Próximos 30 dias', d: dashboard.projecao.d30 },
                { label: 'Próximos 60 dias', d: dashboard.projecao.d60 },
                { label: 'Próximos 90 dias', d: dashboard.projecao.d90 },
              ].map((j) => (
                <div key={j.label} className="rounded-xl border border-border/80 p-3 space-y-1">
                  <p className="font-semibold text-foreground">{j.label}</p>
                  <p className="text-emerald-600 dark:text-emerald-400">A receber: {formatMoney(j.d.aReceber)}</p>
                  <p className="text-rose-600 dark:text-rose-400">A pagar: {formatMoney(j.d.aPagar)}</p>
                  <p className="font-bold text-foreground pt-1 border-t border-border/60">
                    Saldo projetado: {formatMoney(j.d.saldoProjetado)}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Procedimentos Mais Contratados</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                {dashboard.topProcedimentos.length === 0 ? (
                  <p className="text-muted-foreground">Sem procedimentos contratados para exibição.</p>
                ) : (
                  dashboard.topProcedimentos.map((p) => (
                    <div key={p.nome} className="flex items-center justify-between gap-2 py-1 border-b border-border/40 last:border-0">
                      <span className="font-medium truncate">{p.nome} ({p.qtd}x)</span>
                      <span className="font-semibold shrink-0">{formatMoney(p.valorTotal)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Ocupação & Capacidade da Agenda (Mês)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p>Horas agendadas no mês: <strong>{dashboard.operacional.horasAgendadasMes}h</strong></p>
                <p>Capacidade configurada: <strong>{cfg.premissasHoraClinica.horasDisponiveisMes}h</strong></p>
                <p>
                  Ocupação estimada:{' '}
                  <strong>
                    {dashboard.operacional.ocupacaoAgendaPercent !== null
                      ? `${dashboard.operacional.ocupacaoAgendaPercent}%`
                      : 'Configure horas disponíveis'}
                  </strong>
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* 2. CUSTO DA HORA CLÍNICA */}
        <TabsContent value="hora_clinica" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                Simulador de Custo da Hora Clínica
              </CardTitle>
              <CardDescription className="text-xs">
                Informe as despesas fixas mensais reais e compare o custo por hora disponível versus hora efetivamente produtiva.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs">
                {camposHoraClinica.map(([chave, label]) => (
                  <div key={chave} className="space-y-1">
                    <label className="font-medium text-muted-foreground">{label} (R$)</label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={cfg.premissasHoraClinica[chave]}
                      onChange={(e) =>
                        updateCfg({
                          ...cfg,
                          premissasHoraClinica: {
                            ...cfg.premissasHoraClinica,
                            [chave]: Math.max(0, Number(e.target.value) || 0),
                          },
                        })
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                ))}
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Horas disponíveis / mês</label>
                  <Input
                    type="number"
                    min={1}
                    value={cfg.premissasHoraClinica.horasDisponiveisMes}
                    onChange={(e) =>
                      updateCfg({
                        ...cfg,
                        premissasHoraClinica: {
                          ...cfg.premissasHoraClinica,
                          horasDisponiveisMes: Math.max(1, Number(e.target.value) || 1),
                        },
                      })
                    }
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Horas produtivas / mês</label>
                  <Input
                    type="number"
                    min={1}
                    value={cfg.premissasHoraClinica.horasProdutivasMes}
                    onChange={(e) =>
                      updateCfg({
                        ...cfg,
                        premissasHoraClinica: {
                          ...cfg.premissasHoraClinica,
                          horasProdutivasMes: Math.max(1, Number(e.target.value) || 1),
                        },
                      })
                    }
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-border/60">
                <div className="rounded-xl bg-muted/40 p-3">
                  <p className="text-muted-foreground">Despesa Fixa Mensal (Premissa)</p>
                  <p className="text-lg font-bold">{formatMoney(horaClinica.despesaMensalTotal)}</p>
                </div>
                <div className="rounded-xl bg-muted/40 p-3">
                  <p className="text-muted-foreground">Custo / Hora Disponível ({horaClinica.horasDisponiveisMes}h)</p>
                  <p className="text-lg font-bold">{formatMoney(horaClinica.custoHoraDisponivel)}</p>
                </div>
                <div className="rounded-xl border border-primary/35 bg-primary/[0.06] p-3">
                  <p className="text-muted-foreground">Custo / Hora Produtiva ({horaClinica.horasProdutivasMes}h)</p>
                  <p className="text-lg font-bold text-primary">{formatMoney(horaClinica.custoHoraProdutiva)}</p>
                  <p className="text-[10px] text-muted-foreground">
                    Impacto de ociosidade: +{formatMoney(horaClinica.impactoOciosidadePorHora)}/h
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. CUSTOS POR PROCEDIMENTO & RENTABILIDADE */}
        <TabsContent value="rentabilidade" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Cadastro de Custos Diretos por Procedimento</CardTitle>
              <CardDescription className="text-xs">
                Somente procedimentos cadastrados aqui entram na estimativa de rentabilidade — nenhum custo fictício é aplicado a tratamentos históricos.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <Input
                  placeholder="Nome do procedimento"
                  value={novoProcNome}
                  onChange={(e) => setNovoProcNome(e.target.value)}
                  className="col-span-2 h-9 text-xs"
                />
                <Input type="number" placeholder="Materiais (R$)" value={novoMatCusto} onChange={(e) => setNovoMatCusto(e.target.value)} className="h-9 text-xs" />
                <Input type="number" placeholder="Lab (R$)" value={novoLab} onChange={(e) => setNovoLab(e.target.value)} className="h-9 text-xs" />
                <Input type="number" placeholder="Tempo (min)" value={novoTempoMin} onChange={(e) => setNovoTempoMin(e.target.value)} className="h-9 text-xs" />
                <Button type="button" size="sm" onClick={handleAddCustoProc} className="h-9 text-xs gap-1">
                  <Plus className="h-3.5 w-3.5" /> Adicionar
                </Button>
              </div>

              {cfg.custosProcedimentos.length > 0 && (
                <div className="space-y-1.5">
                  {cfg.custosProcedimentos.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
                      <div>
                        <p className="font-semibold">{c.procedimentoNome}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Materiais: {formatMoney((c.materiais || []).reduce((s, m) => s + m.quantidade * m.custoUnitario, 0))} • Lab: {formatMoney(c.laboratorio)} • Tempo: {c.tempoCadeiraMin} min
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() =>
                          updateCfg({
                            ...cfg,
                            custosProcedimentos: cfg.custosProcedimentos.filter((x) => x.id !== c.id),
                          })
                        }
                        className="h-8 w-8 text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Rentabilidade Estimada por Tratamento Contratado</CardTitle>
              <CardDescription className="text-xs">
                Valores estimados gerenciais (não representam lucro contábil confirmado). Itens sem custo cadastrado exibem "Custo não cadastrado".
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {rentabilidade.slice(0, 15).map((r) => (
                <div key={r.orcamentoId} className="rounded-xl border border-border/80 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{r.pacienteNome} — {r.titulo}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Contratado: {formatMoney(r.valorContratado)} • Recebido: {formatMoney(r.receitaRecebida)} • A receber: {formatMoney(r.receitaPrevista)} • Taxas: {formatMoney(r.taxasEfetivas)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {r.possuiCustoCadastrado && r.resultadoEstimado !== null ? (
                      <>
                        <Badge variant="secondary" className="text-[10px]">
                          Resultado estimado: {formatMoney(r.resultadoEstimado)} ({r.margemPercentual}%)
                        </Badge>
                      </>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">
                        Custo direto não cadastrado
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. SIMULADOR COMERCIAL DE PREÇOS */}
        <TabsContent value="simulador" className="space-y-4">
          <Card data-testid="simulador-precos-v490">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Calculator className="h-4 w-4 text-primary" />
                Simulador Comercial de Preços (PIX × Cartão)
              </CardTitle>
              <CardDescription className="text-xs">
                Simulação livre para apoio à negociação — não altera automaticamente preços cadastrados nem orçamentos existentes.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <label className="font-medium">Custo direto (R$)</label>
                  <Input type="number" value={simCustoDireto} onChange={(e) => setSimCustoDireto(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Tempo de cadeira (min)</label>
                  <Input type="number" value={simTempoMin} onChange={(e) => setSimTempoMin(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Margem desejada (%)</label>
                  <Input type="number" value={simMargem} onChange={(e) => setSimMargem(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Desconto simulado (%)</label>
                  <Input type="number" value={simDesconto} onChange={(e) => setSimDesconto(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Taxa cartão (%)</label>
                  <Input type="number" step="0.1" value={simTaxa} onChange={(e) => setSimTaxa(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Impostos estimados (%)</label>
                  <Input type="number" step="0.1" value={simImposto} onChange={(e) => setSimImposto(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Parcelas (cartão)</label>
                  <Input type="number" min={1} max={18} value={simParcelas} onChange={(e) => setSimParcelas(e.target.value)} className="h-9 text-xs" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/60">
                <div className="rounded-xl bg-muted/40 p-3 space-y-1">
                  <p className="text-muted-foreground">Preço Mínimo (Ponto de Equilíbrio)</p>
                  <p className="text-lg font-bold">{formatMoney(simulacao.precoMinimoSemPrejuizo)}</p>
                  <p className="text-[10px] text-muted-foreground">Custo base + hora clínica: {formatMoney(simulacao.custoBaseTotal)}</p>
                </div>
                <div className="rounded-xl border border-primary/35 bg-primary/[0.06] p-3 space-y-1">
                  <p className="text-muted-foreground">Preço Recomendado / Após Desconto</p>
                  <p className="text-lg font-bold text-primary">{formatMoney(simulacao.precoRecomendado)}</p>
                  <p className="text-[11px] font-medium">
                    Com desconto ({simDesconto}%): {formatMoney(simulacao.precoComDesconto)}
                  </p>
                </div>
                <div className="rounded-xl bg-muted/40 p-3 space-y-1">
                  <p className="text-muted-foreground">Comparativo PIX × Cartão ({simParcelas}x)</p>
                  <p className="text-emerald-600 dark:text-emerald-400 font-bold">
                    PIX: {formatMoney(simulacao.resultadoEstimadoPix)}
                  </p>
                  <p className="font-semibold">
                    Cartão: {formatMoney(simulacao.resultadoEstimadoCartao)} (Margem {simulacao.margemDepoisDescontoPercent}%)
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Impacto taxa cartão: -{formatMoney(simulacao.impactoTaxasReais)}
                  </p>
                </div>
              </div>

              {simulacao.alertaPrejuizo && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Atenção: o desconto simulado combinando taxas e impostos gera resultado estimado negativo no cartão.</span>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 5. METAS MENSAIS */}
        <TabsContent value="metas" className="space-y-4">
          <Card data-testid="metas-financeiras-v490">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                Metas Financeiras e Comerciais Mensais
              </CardTitle>
              <CardDescription className="text-xs">
                Acompanhamento de progresso gerencial — configurar metas nunca altera registros financeiros.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { k: 'metaFaturamento', label: 'Meta Faturamento (R$)', atual: dashboard.competencia.receitaContratadaMes, isMoney: true },
                  { k: 'metaRecebimentos', label: 'Meta Recebimentos Caixa (R$)', atual: dashboard.caixa.recebimentosCaixaMes, isMoney: true },
                  { k: 'metaTratamentosFechados', label: 'Meta Tratamentos Fechados', atual: dashboard.competencia.tratamentosFechadosMes, isMoney: false },
                  { k: 'metaAvaliacoes', label: 'Meta Avaliações no Mês', atual: dashboard.operacional.avaliacoesMes, isMoney: false },
                  { k: 'metaConversaoPercent', label: 'Meta Conversão (%)', atual: dashboard.competencia.taxaConversaoPercent || 0, isMoney: false },
                  { k: 'metaMargemPercent', label: 'Meta Margem Alvo (%)', atual: simulacao.margemDepoisDescontoPercent, isMoney: false },
                ].map((m) => {
                  const alvo = Number((cfg.metasMensais as any)[m.k] || 0);
                  const pct = alvo > 0 ? Math.min(100, Math.round((m.atual / alvo) * 100)) : 0;
                  const diff = Math.max(0, alvo - m.atual);
                  return (
                    <div key={m.k} className="rounded-xl border border-border/80 p-3 space-y-2">
                      <label className="font-semibold block">{m.label}</label>
                      <Input
                        type="number"
                        min={0}
                        value={alvo}
                        onChange={(e) =>
                          updateCfg({
                            ...cfg,
                            metasMensais: {
                              ...cfg.metasMensais,
                              [m.k]: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="h-8 text-xs"
                      />
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        Atual: {m.isMoney ? formatMoney(m.atual) : m.atual} • {pct}% {alvo > 0 ? `(faltam ${m.isMoney ? formatMoney(diff) : diff.toFixed(1)})` : '(defina a meta)'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default InteligenciaFinanceiraV490;
