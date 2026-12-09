import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  CreditCard,
  FileText,
  Landmark,
  Pencil,
  PiggyBank,
  Plus,
  Scale,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useContasFinanceirasV4 } from '@/hooks/useContasFinanceirasV4';
import { CampoMoedaBRL } from '@/components/orcamentos/CampoMoedaBRL';
import { CampoPercentualBR } from '@/components/orcamentos/CampoPercentualBR';
import {
  CategoriaGrupoContaV4,
  ContaFinanceiraV4,
  FaturaCartaoV4,
  LABELS_TIPO_CONTA_V4,
  MEIOS_PAGAMENTO_PADRAO_V4,
  ModalidadeCartaoV4,
  ModoPreenchimentoMeioV4,
  ModoRepasseCartaoV4,
  RecebivelCartaoV4,
  ResumoContaFinanceiraV4,
} from '@/types/contasFinanceirasV4';
import {
  calcularImpactoCaixaCentavos,
  ehMovimentoAposMarcoZero,
  ehTransacaoLiquidadaV4,
  formatarCentavosBRL,
  reaisParaCentavos,
  resolverContaExplicitamenteVinculada,
} from '@/utils/contasFinanceirasEngine';
import { ModalCadastroContaV4 } from './ModalCadastroContaV4';
import { ModalMarcoZeroAssistenteV4 } from './ModalMarcoZeroAssistenteV4';
import { ModalTransferenciaContasV4 } from './ModalTransferenciaContasV4';
import { ModalConciliacaoContaV4 } from './ModalConciliacaoContaV4';
import { toast } from 'sonner';

const GRUPOS_LABELS: Array<{ id: CategoriaGrupoContaV4; titulo: string; subtitulo: string }> = [
  {
    id: 'liquidez',
    titulo: 'Contas Bancárias e Caixa Físico',
    subtitulo: 'Compõem o Saldo Disponível Calculado da clínica',
  },
  {
    id: 'reservas',
    titulo: 'Poupança, Reservas e Investimentos',
    subtitulo: 'Reservas financeiras separadas da operação diária',
  },
  {
    id: 'operadoras',
    titulo: 'Operadoras de Cartão e Financeiras',
    subtitulo: 'Recebíveis futuros não somam no disponível até a efetiva liquidação',
  },
  {
    id: 'cartoes_empresariais',
    titulo: 'Cartões de Crédito Empresariais',
    subtitulo: 'Controle de limite e faturas (limite nunca entra no saldo disponível)',
  },
  {
    id: 'outros',
    titulo: 'Outras Contas Personalizadas',
    subtitulo: 'Contas auxiliares cadastradas pela clínica',
  },
];

export const PainelContasFinanceirasV4: React.FC = () => {
  const { transacoes, reloadTransacoes } = useDentalSystem();
  const v4 = useContasFinanceirasV4(transacoes || []);

  const [abaAtiva, setAbaAtiva] = useState('visao_geral');
  const [modalCadastroOpen, setModalCadastroOpen] = useState(false);
  const [contaEdicao, setContaEdicao] = useState<ContaFinanceiraV4 | null>(null);
  const [modalMarcoZeroOpen, setModalMarcoZeroOpen] = useState(false);
  const [modalTransfOpen, setModalTransfOpen] = useState(false);
  const [transfOrigemInicial, setTransfOrigemInicial] = useState<string | null>(null);
  const [contaConciliar, setContaConciliar] = useState<ResumoContaFinanceiraV4 | null>(null);
  const [contaExtrato, setContaExtrato] = useState<ResumoContaFinanceiraV4 | null>(null);
  const [mostrarArquivadas, setMostrarArquivadas] = useState(false);

  // Modal Liquidação de Recebível de Cartão
  const [recebivelLiquidar, setRecebivelLiquidar] = useState<RecebivelCartaoV4 | null>(null);
  const [liqContaDestinoId, setLiqContaDestinoId] = useState('');
  const [liqValorRecebido, setLiqValorRecebido] = useState('');
  const [liqDataEfetiva, setLiqDataEfetiva] = useState(() => new Date().toISOString().slice(0, 10));

  // Form rápido de Novo Recebível / Taxa de Operadora
  const [novoRecOpId, setNovoRecOpId] = useState('');
  const [novoRecDestId, setNovoRecDestId] = useState('');
  const [novoRecMod, setNovoRecMod] = useState<ModalidadeCartaoV4>('credito_parcelado');
  const [novoRecModo, setNovoRecModo] = useState<ModoRepasseCartaoV4>('parcelado');
  const [novoRecParcelas, setNovoRecParcelas] = useState('1');
  const [novoRecValor, setNovoRecValor] = useState('');
  const [novoRecTaxaOp, setNovoRecTaxaOp] = useState('3.50');
  const [novoRecTaxaAnt, setNovoRecTaxaAnt] = useState('0');
  const [novoRecDesc, setNovoRecDesc] = useState('');

  // Form de Compra e Pagamento de Fatura de Cartão Empresarial
  const [compraCartaoId, setCompraCartaoId] = useState('');
  const [compraDesc, setCompraDesc] = useState('');
  const [compraCat, setCompraCat] = useState('Materiais / Operacional');
  const [compraValor, setCompraValor] = useState('');
  const [compraParcelas, setCompraParcelas] = useState('1');
  const [compraData, setCompraData] = useState(() => new Date().toISOString().slice(0, 10));

  const [faturaPagar, setFaturaPagar] = useState<FaturaCartaoV4 | null>(null);
  const [fatContaBancoId, setFatContaBancoId] = useState('');
  const [fatValorPago, setFatValorPago] = useState('');
  const [fatDataPgto, setFatDataPgto] = useState(() => new Date().toISOString().slice(0, 10));

  // Novo meio personalizado na Central de Padrões
  const [novoMeioNome, setNovoMeioNome] = useState('');

  // Lançamentos legados sem conta vinculada (zero fallback silencioso!)
  const transacoesSemConta = useMemo(() => {
    return (transacoes || []).filter(
      (t) =>
        ehTransacaoLiquidadaV4(t) &&
        !resolverContaExplicitamenteVinculada(t, v4.contas)
    );
  }, [transacoes, v4.contas]);

  const contasBancariasLiquidas = useMemo(
    () =>
      v4.contasAtivas.filter(
        (c) =>
          c.tipo === 'conta_corrente' ||
          c.tipo === 'conta_pagamento' ||
          c.tipo === 'caixa_fisico' ||
          c.tipo === 'poupanca_reserva'
      ),
    [v4.contasAtivas]
  );

  const contasOperadoras = useMemo(
    () =>
      v4.contasAtivas.filter(
        (c) => c.tipo === 'operadora_cartao' || c.tipo === 'financeira_credito'
      ),
    [v4.contasAtivas]
  );

  const contasCartoesEmpresariais = useMemo(
    () => v4.contasAtivas.filter((c) => c.tipo === 'cartao_credito_empresarial'),
    [v4.contasAtivas]
  );

  const todosMeiosConfiguraveis = useMemo(() => {
    const mapa = new Map<
      string,
      { meio: string; nome: string; suportaOperadora: boolean; naoMonetarioPadrao: boolean }
    >();
    for (const m of MEIOS_PAGAMENTO_PADRAO_V4) {
      mapa.set(m.meio, { ...m });
    }
    for (const p of v4.padroesMeio) {
      if (!mapa.has(p.meioPagamento)) {
        mapa.set(p.meioPagamento, {
          meio: p.meioPagamento,
          nome: p.nomeExibicao,
          suportaOperadora: false,
          naoMonetarioPadrao: p.tratamentoNaoMonetario,
        });
      }
    }
    return Array.from(mapa.values());
  }, [v4.padroesMeio]);

  const extratoDaContaSelecionada = useMemo(() => {
    if (!contaExtrato) return [];
    return (transacoes || [])
      .filter((t) => resolverContaExplicitamenteVinculada(t, v4.contas)?.id === contaExtrato.conta.id)
      .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());
  }, [contaExtrato, transacoes, v4.contas]);

  const handleLiquidarRecebivel = async () => {
    if (!recebivelLiquidar || !liqContaDestinoId) {
      toast.error('Selecione a conta bancária de destino do repasse.');
      return;
    }
    const res = await v4.liquidarRecebivelCartao({
      recebivelId: recebivelLiquidar.id,
      contaDestinoId: liqContaDestinoId,
      valorRecebidoCentavos: reaisParaCentavos(liqValorRecebido),
      dataEfetiva: liqDataEfetiva,
    });
    if (res) {
      setRecebivelLiquidar(null);
      await reloadTransacoes?.();
    }
  };

  const handlePagarFatura = async () => {
    if (!faturaPagar || !fatContaBancoId) {
      toast.error('Selecione a conta bancária utilizada para o pagamento da fatura.');
      return;
    }
    const res = await v4.pagarFaturaCartao({
      faturaId: faturaPagar.id,
      contaPagamentoId: fatContaBancoId,
      valorPagoCentavos: reaisParaCentavos(fatValorPago),
      dataPagamento: fatDataPgto,
    });
    if (res) {
      setFaturaPagar(null);
      await reloadTransacoes?.();
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho Principal */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black tracking-tight flex items-center gap-2 text-foreground">
            <Building2 className="h-5 w-5 text-primary" />
            Contas Financeiras & Conciliação Bancária
            <Badge className="bg-primary/15 text-primary border-0 text-[10px] font-bold">V4</Badge>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Saldos em centavos inteiros separados entre calculado, conciliado, recebíveis de cartão e faturas — sem atribuições silenciosas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setModalMarcoZeroOpen(true)}
            className="h-8 text-xs gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10"
          >
            <Sparkles className="h-3.5 w-3.5" /> Assistente Marco Zero
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setTransfOrigemInicial(null);
              setModalTransfOpen(true);
            }}
            className="h-8 text-xs gap-1.5"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" /> Transferir
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setContaEdicao(null);
              setModalCadastroOpen(true);
            }}
            className="h-8 text-xs gap-1.5 font-semibold"
          >
            <Plus className="h-3.5 w-3.5" /> Nova Conta
          </Button>
        </div>
      </div>

      {/* 7 Indicadores Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-muted-foreground">
                Saldo Disponível Calculado
              </span>
              {v4.indicadores.qtdContasNaoConciliadas > 0 && (
                <Badge variant="outline" className="text-[9px] border-amber-500/50 text-amber-600 py-0">
                  Não verificado
                </Badge>
              )}
            </div>
            <p className="text-xl font-black text-emerald-700 dark:text-emerald-400">
              {formatarCentavosBRL(v4.indicadores.saldoDisponivelCalculadoCentavos)}
            </p>
            <p className="text-[10px] text-muted-foreground">
              Bancos, caixa e reservas (exclui limite de cartão e recebíveis futuros)
            </p>
          </CardContent>
        </Card>

        <Card className="border-blue-500/30 bg-blue-500/5">
          <CardContent className="p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase text-muted-foreground">
              Saldo Conciliado (Comprovado)
            </span>
            <p className="text-xl font-black text-blue-700 dark:text-blue-400">
              {formatarCentavosBRL(v4.indicadores.saldoConciliadoCentavos)}
            </p>
            <p className="text-[10px] text-muted-foreground">
              Soma dos últimos saldos validados em extrato bancário
            </p>
          </CardContent>
        </Card>

        <Card className="border-indigo-500/30 bg-indigo-500/5">
          <CardContent className="p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase text-muted-foreground">
              Recebíveis de Cartão
            </span>
            <p className="text-xl font-black text-indigo-700 dark:text-indigo-400">
              {formatarCentavosBRL(v4.indicadores.recebiveisCartaoCentavos)}
            </p>
            <p className="text-[10px] text-muted-foreground">
              Autorizados / programados aguardando liquidação na conta destino
            </p>
          </CardContent>
        </Card>

        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="p-3.5 space-y-1">
            <span className="text-[10px] font-bold uppercase text-muted-foreground">
              Valores Não Conciliados
            </span>
            <p className="text-xl font-black text-amber-700 dark:text-amber-400">
              {formatarCentavosBRL(v4.indicadores.valoresNaoConciliadosCentavos)}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {v4.indicadores.qtdContasNaoConciliadas} conta(s) pendente(s) •{' '}
              {v4.indicadores.qtdLancamentosSemConta} lanç. sem conta
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-3 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                Contas a Receber
              </span>
              <span className="text-lg font-black text-emerald-600">
                {formatarCentavosBRL(v4.indicadores.contasAReceberCentavos)}
              </span>
            </div>
            <Wallet className="h-5 w-5 text-emerald-500/60" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                Contas a Pagar
              </span>
              <span className="text-lg font-black text-rose-600">
                {formatarCentavosBRL(v4.indicadores.contasAPagarCentavos)}
              </span>
            </div>
            <Landmark className="h-5 w-5 text-rose-500/60" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                Faturas de Cartão (Abertas/Futuras)
              </span>
              <span className="text-lg font-black text-purple-600">
                {formatarCentavosBRL(v4.indicadores.faturasCartaoCentavos)}
              </span>
            </div>
            <CreditCard className="h-5 w-5 text-purple-500/60" />
          </CardContent>
        </Card>
      </div>

      {/* Navegação Interna V4 */}
      <Tabs value={abaAtiva} onValueChange={setAbaAtiva} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 p-1">
          <TabsTrigger value="visao_geral" className="text-xs gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> Contas ({v4.contasAtivas.length})
          </TabsTrigger>
          <TabsTrigger value="padroes" className="text-xs gap-1.5">
            <Settings2 className="h-3.5 w-3.5" /> Contas Padrão por Meio
          </TabsTrigger>
          <TabsTrigger value="operadoras" className="text-xs gap-1.5">
            <PiggyBank className="h-3.5 w-3.5" /> Operadoras & Recebíveis ({v4.recebiveis.length})
          </TabsTrigger>
          <TabsTrigger value="cartoes" className="text-xs gap-1.5">
            <CreditCard className="h-3.5 w-3.5" /> Cartões Empresariais ({contasCartoesEmpresariais.length})
          </TabsTrigger>
          <TabsTrigger value="transferencias" className="text-xs gap-1.5">
            <ArrowRightLeft className="h-3.5 w-3.5" /> Transferências & Auditoria
          </TabsTrigger>
        </TabsList>

        {/* ================================================================= */}
        {/* ABA 1: VISÃO GERAL — CONTAS AGRUPADAS POR CATEGORIA               */}
        {/* ================================================================= */}
        <TabsContent value="visao_geral" className="space-y-5">
          {v4.contasAtivas.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-10 text-center space-y-3">
                <Building2 className="h-10 w-10 mx-auto text-muted-foreground/60" />
                <div>
                  <p className="text-sm font-bold">Nenhuma conta financeira cadastrada ainda</p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto mt-1">
                    Por segurança, o sistema não cria contas fictícias automaticamente. Use o Assistente de Marco Zero ou cadastre as contas reais da clínica.
                  </p>
                </div>
                <div className="flex justify-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => setModalMarcoZeroOpen(true)} className="text-xs gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" /> Iniciar Assistente Marco Zero
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      setContaEdicao(null);
                      setModalCadastroOpen(true);
                    }}
                    className="text-xs gap-1.5"
                  >
                    <Plus className="h-3.5 w-3.5" /> Cadastrar Primeira Conta
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            GRUPOS_LABELS.map((grp) => {
              const itens = v4.resumosContas.filter((r) => r.conta.ativa && r.grupo === grp.id);
              if (itens.length === 0) return null;

              return (
                <div key={grp.id} className="space-y-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">{grp.titulo}</h3>
                    <p className="text-[11px] text-muted-foreground">{grp.subtitulo}</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {itens.map((r) => (
                      <Card key={r.conta.id} className="overflow-hidden border hover:border-primary/40 transition-colors">
                        <div className="h-1 w-full" style={{ backgroundColor: r.conta.cor }} />
                        <CardContent className="p-4 space-y-3">
                          {/* Cabeçalho da Conta */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: r.conta.cor }}
                                />
                                <h4 className="font-bold text-sm truncate">{r.conta.nome}</h4>
                                <Badge variant="outline" className="text-[10px] py-0">
                                  {r.conta.tipo === 'outros' && r.conta.tipoPersonalizado
                                    ? r.conta.tipoPersonalizado
                                    : LABELS_TIPO_CONTA_V4[r.conta.tipo]}
                                </Badge>
                              </div>
                              <p className="text-[11px] text-muted-foreground mt-0.5">
                                {r.conta.instituicao}
                                {r.conta.marcoZeroConfirmado && (
                                  <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-medium">
                                    • Marco Zero: {new Date(r.conta.dataSaldoInicial).toLocaleDateString('pt-BR')}
                                  </span>
                                )}
                              </p>
                            </div>

                            {r.estaConciliada ? (
                              <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border-0 text-[10px] gap-1 shrink-0">
                                <ShieldCheck className="h-3 w-3" /> Conciliada
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="border-amber-500/50 text-amber-600 text-[10px] gap-1 shrink-0">
                                <ShieldAlert className="h-3 w-3" /> Não conciliada
                              </Badge>
                            )}
                          </div>

                          {/* Saldos e Indicadores da Conta */}
                          {r.conta.tipo === 'cartao_credito_empresarial' ? (
                            <div className="space-y-1.5 text-xs bg-purple-500/5 border border-purple-500/20 rounded-lg p-2.5">
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">Fatura Atual / Futuras:</span>
                                <span className="font-bold text-purple-700 dark:text-purple-400">
                                  {formatarCentavosBRL(r.faturaAtualCentavos)} / {formatarCentavosBRL(r.faturasFuturasCentavos)}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">Limite Disponível / Total:</span>
                                <span className="font-semibold">
                                  {formatarCentavosBRL(r.limiteDisponivelCentavos)} / {formatarCentavosBRL(r.limiteTotalCentavos)}
                                </span>
                              </div>
                              {r.limiteTotalCentavos > 0 && (
                                <Progress
                                  value={Math.min(100, (r.limiteUtilizadoCentavos / r.limiteTotalCentavos) * 100)}
                                  className="h-1.5"
                                />
                              )}
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2 text-xs bg-muted/25 rounded-lg p-2.5 border">
                              <div>
                                <span className="text-[10px] text-muted-foreground block">Saldo Calculado</span>
                                <span className="text-base font-black text-foreground">
                                  {formatarCentavosBRL(r.saldoCalculadoCentavos)}
                                </span>
                                {r.conta.tipo === 'operadora_cartao' && (
                                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 block font-semibold">
                                    Recebíveis: {formatarCentavosBRL(r.recebiveisFuturosCentavos)}
                                  </span>
                                )}
                              </div>
                              <div className="text-right">
                                <span className="text-[10px] text-muted-foreground block">Últ. Conciliado</span>
                                <span className="text-xs font-bold block">
                                  {r.ultimoSaldoConciliadoCentavos !== null
                                    ? formatarCentavosBRL(r.ultimoSaldoConciliadoCentavos)
                                    : 'Nunca conciliada'}
                                </span>
                                <span className="text-[10px] text-muted-foreground block">
                                  {r.dataUltimaConciliacao
                                    ? new Date(r.dataUltimaConciliacao).toLocaleDateString('pt-BR')
                                    : 'Sem data'}
                                </span>
                                {r.diferencaPendenteCentavos !== null && r.diferencaPendenteCentavos !== 0 && (
                                  <span className="text-[10px] font-bold text-amber-600 block">
                                    Dif.: {formatarCentavosBRL(r.diferencaPendenteCentavos)}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Meios de pagamento padrão configurados */}
                          {r.meiosPadraoLabels.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="text-[10px] text-muted-foreground mr-1">Padrão para:</span>
                              {r.meiosPadraoLabels.map((lbl) => (
                                <Badge key={lbl} variant="secondary" className="text-[10px] py-0">
                                  {lbl}
                                </Badge>
                              ))}
                            </div>
                          )}

                          {/* 4 Botões Obrigatórios: Extrato, Conciliar, Transferir, Editar */}
                          <div className="grid grid-cols-4 gap-1.5 pt-1 border-t">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setContaExtrato(r)}
                              className="h-7 text-[11px] px-2 gap-1"
                            >
                              <FileText className="h-3 w-3" /> Extrato
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setContaConciliar(r)}
                              disabled={r.conta.tipo === 'cartao_credito_empresarial'}
                              className="h-7 text-[11px] px-2 gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                            >
                              <Scale className="h-3 w-3" /> Conciliar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setTransfOrigemInicial(r.conta.id);
                                setModalTransfOpen(true);
                              }}
                              disabled={r.conta.tipo === 'cartao_credito_empresarial'}
                              className="h-7 text-[11px] px-2 gap-1"
                            >
                              <ArrowRightLeft className="h-3 w-3" /> Transferir
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setContaEdicao(r.conta);
                                setModalCadastroOpen(true);
                              }}
                              className="h-7 text-[11px] px-2 gap-1"
                            >
                              <Pencil className="h-3 w-3" /> Editar
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              );
            })
          )}

          {/* Bloco Transparente: Lançamentos Sem Conta Vinculada (Zero Fallback Silencioso) */}
          {transacoesSemConta.length > 0 && (
            <Card className="border-amber-500/40 bg-amber-500/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold flex items-center gap-2 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                  Lançamentos Históricos Sem Conta Vinculada ({transacoesSemConta.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Estes lançamentos NÃO foram atribuídos silenciosamente a nenhum banco. Vincule-os manualmente se desejar ou utilize o Marco Zero.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5 max-h-56 overflow-y-auto">
                {transacoesSemConta.slice(0, 20).map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-lg border bg-background text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold truncate block">{tx.descricao}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(tx.data).toLocaleDateString('pt-BR')} • {tx.metodoPagamento} •{' '}
                        <strong>{formatarCentavosBRL(reaisParaCentavos(tx.valor))}</strong>
                      </span>
                    </div>
                    {v4.contasAtivas.length > 0 && (
                      <Select
                        value=""
                        onValueChange={(contaId) => {
                          const c = v4.contasAtivas.find((x) => x.id === contaId);
                          if (c) {
                            void v4.vincularTransacaoAConta(tx.id, c, tx.observacoes).then(() => reloadTransacoes?.());
                          }
                        }}
                      >
                        <SelectTrigger className="h-7 w-48 text-[11px]">
                          <SelectValue placeholder="Vincular à conta..." />
                        </SelectTrigger>
                        <SelectContent>
                          {v4.contasAtivas.map((c) => (
                            <SelectItem key={c.id} value={c.id} className="text-xs">
                              {c.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                ))}
                {transacoesSemConta.length > 20 && (
                  <p className="text-[11px] text-muted-foreground text-center pt-1">
                    Exibindo os 20 primeiros de {transacoesSemConta.length} lançamentos sem conta.
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {/* Contas Arquivadas (Preservação de Histórico) */}
          {v4.contasArquivadas.length > 0 && (
            <div className="pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setMostrarArquivadas((v) => !v)}
                className="text-xs text-muted-foreground gap-1.5"
              >
                <Archive className="h-3.5 w-3.5" />
                {mostrarArquivadas ? 'Ocultar' : 'Mostrar'} Contas Arquivadas ({v4.contasArquivadas.length})
              </Button>
              {mostrarArquivadas && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                  {v4.contasArquivadas.map((c) => (
                    <div key={c.id} className="p-2.5 rounded-lg border bg-muted/30 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-muted-foreground">{c.nome}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {LABELS_TIPO_CONTA_V4[c.tipo]} • Arquivada (histórico preservado)
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void v4.arquivarConta(c.id, false)}
                        className="h-7 text-[11px]"
                      >
                        Reativar
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </TabsContent>

        {/* ================================================================= */}
        {/* ABA 2: CENTRAL DE CONTAS PADRÃO POR MEIO DE PAGAMENTO             */}
        {/* ================================================================= */}
        <TabsContent value="padroes" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold">
                Central de Contas Padrão por Meio de Pagamento (Modo A)
              </CardTitle>
              <CardDescription className="text-xs">
                Defina individualmente para cada meio se o preenchimento será automático (sempre editável) ou manual obrigatório.
                Meios sem configuração iniciam vazios e exigem seleção. Alterações afetam apenas novos lançamentos.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {todosMeiosConfiguraveis.map((m) => {
                const atual = v4.padroesMeio.find((p) => p.meioPagamento === m.meio);
                const modo: ModoPreenchimentoMeioV4 = atual?.modoPreenchimento || 'manual_obrigatorio';
                const naoMonetario = atual ? atual.tratamentoNaoMonetario : m.naoMonetarioPadrao;
                const recId = atual?.contaRecebimentoId || 'nenhuma';
                const opId = atual?.contaOperadoraId || 'nenhuma';
                const destId = atual?.contaDestinoRepasseId || 'nenhuma';

                const salvarAlteracao = (patch: Partial<{
                  modoPreenchimento: ModoPreenchimentoMeioV4;
                  contaRecebimentoId: string | null;
                  contaOperadoraId: string | null;
                  contaDestinoRepasseId: string | null;
                  tratamentoNaoMonetario: boolean;
                }>) => {
                  void v4.salvarPadraoMeioPagamento({
                    meioPagamento: m.meio,
                    nomeExibicao: m.nome,
                    modoPreenchimento: patch.modoPreenchimento ?? modo,
                    contaRecebimentoId:
                      patch.contaRecebimentoId !== undefined
                        ? patch.contaRecebimentoId
                        : recId === 'nenhuma'
                        ? null
                        : recId,
                    contaOperadoraId:
                      patch.contaOperadoraId !== undefined
                        ? patch.contaOperadoraId
                        : opId === 'nenhuma'
                        ? null
                        : opId,
                    contaDestinoRepasseId:
                      patch.contaDestinoRepasseId !== undefined
                        ? patch.contaDestinoRepasseId
                        : destId === 'nenhuma'
                        ? null
                        : destId,
                    tratamentoNaoMonetario: patch.tratamentoNaoMonetario ?? naoMonetario,
                  });
                };

                return (
                  <div key={m.meio} className="p-3 rounded-lg border bg-card space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs">{m.nome}</span>
                        {naoMonetario && (
                          <Badge variant="secondary" className="text-[10px] py-0">
                            Não Monetário (Sem Caixa)
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {m.meio === 'parceria' && (
                          <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={naoMonetario}
                              onChange={(e) =>
                                salvarAlteracao({ tratamentoNaoMonetario: e.target.checked })
                              }
                            />
                            Tratamento não monetário
                          </label>
                        )}
                        <Select
                          value={modo}
                          onValueChange={(val) =>
                            salvarAlteracao({ modoPreenchimento: val as ModoPreenchimentoMeioV4 })
                          }
                        >
                          <SelectTrigger className="h-7 w-44 text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="automatico" className="text-xs">
                              Automático (editável)
                            </SelectItem>
                            <SelectItem value="manual_obrigatorio" className="text-xs">
                              Manual obrigatório (vazio)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {!naoMonetario && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="space-y-0.5">
                          <Label className="text-[10px] text-muted-foreground">Conta de Recebimento</Label>
                          <Select
                            value={recId}
                            onValueChange={(val) =>
                              salvarAlteracao({ contaRecebimentoId: val === 'nenhuma' ? null : val })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="nenhuma" className="text-xs">
                                Nenhuma (exigir seleção)
                              </SelectItem>
                              {v4.contasAtivas
                                .filter((c) => c.tipo !== 'cartao_credito_empresarial')
                                .map((c) => (
                                  <SelectItem key={c.id} value={c.id} className="text-xs">
                                    {c.nome}
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-0.5">
                          <Label className="text-[10px] text-muted-foreground">Operadora / Financeira</Label>
                          <Select
                            value={opId}
                            onValueChange={(val) =>
                              salvarAlteracao({ contaOperadoraId: val === 'nenhuma' ? null : val })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="nenhuma" className="text-xs">
                                Nenhuma / Não aplicável
                              </SelectItem>
                              {contasOperadoras.map((c) => (
                                <SelectItem key={c.id} value={c.id} className="text-xs">
                                  {c.nome}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-0.5">
                          <Label className="text-[10px] text-muted-foreground">Conta Destino do Repasse</Label>
                          <Select
                            value={destId}
                            onValueChange={(val) =>
                              salvarAlteracao({ contaDestinoRepasseId: val === 'nenhuma' ? null : val })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="nenhuma" className="text-xs">
                                Definir na liquidação
                              </SelectItem>
                              {contasBancariasLiquidas.map((c) => (
                                <SelectItem key={c.id} value={c.id} className="text-xs">
                                  {c.nome}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Adicionar outro meio de pagamento personalizado */}
              <div className="flex items-center gap-2 pt-2 border-t">
                <Input
                  placeholder="Cadastrar outro meio de pagamento (ex: Convênio, Link Mercado Pago)..."
                  value={novoMeioNome}
                  onChange={(e) => setNovoMeioNome(e.target.value)}
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!novoMeioNome.trim()}
                  onClick={() => {
                    const slug = novoMeioNome
                      .toLowerCase()
                      .normalize('NFD')
                      .replace(/[\u0300-\u036f]/g, '')
                      .replace(/[^a-z0-9]+/g, '_')
                      .replace(/^_|_$/g, '');
                    if (!slug) return;
                    void v4.salvarPadraoMeioPagamento({
                      meioPagamento: slug,
                      nomeExibicao: novoMeioNome.trim(),
                      modoPreenchimento: 'manual_obrigatorio',
                    });
                    setNovoMeioNome('');
                  }}
                  className="h-8 text-xs shrink-0"
                >
                  + Adicionar Meio
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* ABA 3: OPERADORAS DE CARTÃO E RECEBÍVEIS (1x a 24x)               */}
        {/* ================================================================= */}
        <TabsContent value="operadoras" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold">Registrar Venda / Recebível de Operadora (até 24x)</CardTitle>
              <CardDescription className="text-xs">
                Separa valor bruto, taxa da operadora, taxa de antecipação e líquido previsto. Só soma no banco após a liquidação.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <div>
                  <Label className="text-[10px]">Operadora *</Label>
                  <Select value={novoRecOpId} onValueChange={setNovoRecOpId}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      {contasOperadoras.map((op) => (
                        <SelectItem key={op.id} value={op.id} className="text-xs">
                          {op.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[10px]">Conta Destino Prevista</Label>
                  <Select value={novoRecDestId} onValueChange={setNovoRecDestId}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Opcional..." />
                    </SelectTrigger>
                    <SelectContent>
                      {contasBancariasLiquidas.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          {c.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[10px]">Modalidade</Label>
                  <Select value={novoRecMod} onValueChange={(v) => setNovoRecMod(v as ModalidadeCartaoV4)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="debito" className="text-xs">Débito</SelectItem>
                      <SelectItem value="credito_avista" className="text-xs">Crédito à vista</SelectItem>
                      <SelectItem value="credito_parcelado" className="text-xs">Crédito parcelado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[10px]">Tipo de Repasse</Label>
                  <Select value={novoRecModo} onValueChange={(v) => setNovoRecModo(v as ModoRepasseCartaoV4)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="imediato" className="text-xs">Imediato (D+0)</SelectItem>
                      <SelectItem value="programado" className="text-xs">Programado (D+1 / D+30)</SelectItem>
                      <SelectItem value="parcelado" className="text-xs">Parcelado (mês a mês)</SelectItem>
                      <SelectItem value="antecipado" className="text-xs">Antecipado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
                <div>
                  <Label className="text-[10px]">Valor Bruto (R$) *</Label>
                  <CampoMoedaBRL valueReais={novoRecValor} onChangeReais={(r) => setNovoRecValor(r > 0 ? String(r) : '')} vazioQuandoZero={true} className="h-8 text-xs font-bold" />
                </div>
                <div>
                  <Label className="text-[10px]">Parcelas (1 a 24)</Label>
                  <Input type="number" min="1" max="24" value={novoRecParcelas} onChange={(e) => setNovoRecParcelas(e.target.value)} className="h-8 text-xs" />
                </div>
                <div>
                  <Label className="text-[10px]">Taxa Operadora (%)</Label>
                  <CampoPercentualBR valuePercentual={parseFloat(novoRecTaxaOp) || 0} onChangePercentual={(p) => setNovoRecTaxaOp(String(p))} className="h-8 text-xs" />
                </div>
                <div>
                  <Label className="text-[10px]">Taxa Antecipação (%)</Label>
                  <CampoPercentualBR valuePercentual={parseFloat(novoRecTaxaAnt) || 0} onChangePercentual={(p) => setNovoRecTaxaAnt(String(p))} className="h-8 text-xs" />
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const brutoCent = reaisParaCentavos(novoRecValor);
                    if (!novoRecOpId || brutoCent <= 0) {
                      toast.error('Selecione a operadora e informe o valor bruto.');
                      return;
                    }
                    void v4
                      .criarRecebiveisVendaCartao({
                        contaOperadoraId: novoRecOpId,
                        contaDestinoId: novoRecDestId || null,
                        modalidade: novoRecMod,
                        parcelas: Math.max(1, Math.min(24, parseInt(novoRecParcelas) || 1)),
                        modoRepasse: novoRecModo,
                        valorBrutoCentavos: brutoCent,
                        taxaOperadoraBps: Math.round((parseFloat(novoRecTaxaOp) || 0) * 100),
                        taxaAntecipacaoBps: Math.round((parseFloat(novoRecTaxaAnt) || 0) * 100),
                        dataVenda: new Date().toISOString().slice(0, 10),
                        descricao: novoRecDesc || 'Venda Cartão',
                      })
                      .then((ok) => {
                        if (ok) {
                          setNovoRecValor('');
                          setNovoRecDesc('');
                        }
                      });
                  }}
                  className="h-8 text-xs font-semibold"
                >
                  + Gerar Recebíveis
                </Button>
              </div>
              <Input
                placeholder="Descrição da venda (opcional)..."
                value={novoRecDesc}
                onChange={(e) => setNovoRecDesc(e.target.value)}
                className="h-8 text-xs"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold">Agenda de Recebíveis de Cartão</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {v4.recebiveis.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  Nenhum recebível de cartão registrado ainda.
                </p>
              ) : (
                v4.recebiveis.map((rec) => {
                  const op = v4.contas.find((c) => c.id === rec.contaOperadoraId);
                  const dest = v4.contas.find((c) => c.id === rec.contaDestinoId);
                  return (
                    <div
                      key={rec.id}
                      className="p-3 rounded-lg border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold">{op?.nome || 'Operadora'}</span>
                          <Badge variant="outline" className="text-[10px] py-0">
                            {rec.numeroParcela}/{rec.totalParcelas} • {rec.modoRepasse}
                          </Badge>
                          <Badge
                            className={`text-[10px] py-0 border-0 ${
                              rec.status === 'liquidado'
                                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                                : 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-400'
                            }`}
                          >
                            {rec.status}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Venda: {rec.dataVenda} • Previsão: {rec.dataPrevistaRepasse}
                          {rec.dataEfetivaRepasse && ` • Efetivo: ${rec.dataEfetivaRepasse}`}
                          {dest && ` • Destino: ${dest.nome}`}
                        </p>
                        <p className="text-[11px]">
                          Bruto: <strong>{formatarCentavosBRL(rec.valorBrutoCentavos)}</strong> • Taxa Op.:{' '}
                          <span className="text-rose-600">-{formatarCentavosBRL(rec.taxaOperadoraCentavos)}</span>
                          {rec.taxaAntecipacaoCentavos > 0 && (
                            <>
                              {' '}
                              • Antec.: <span className="text-rose-600">-{formatarCentavosBRL(rec.taxaAntecipacaoCentavos)}</span>
                            </>
                          )}{' '}
                          • Líq. Previsto: <strong className="text-emerald-600">{formatarCentavosBRL(rec.valorLiquidoPrevistoCentavos)}</strong>
                          {rec.diferencaConciliacaoCentavos !== 0 && (
                            <span className="ml-1.5 text-amber-600 font-bold">
                              (Dif. Conciliação: {formatarCentavosBRL(rec.diferencaConciliacaoCentavos)})
                            </span>
                          )}
                        </p>
                      </div>

                      {rec.status !== 'liquidado' && rec.status !== 'estornado' && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setRecebivelLiquidar(rec);
                            setLiqContaDestinoId(rec.contaDestinoId || op?.contaDestinoPadraoId || '');
                            setLiqValorRecebido((rec.valorLiquidoPrevistoCentavos / 100).toFixed(2));
                            setLiqDataEfetiva(new Date().toISOString().slice(0, 10));
                          }}
                          className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                        >
                          Confirmar Repasse
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* ABA 4: CARTÕES DE CRÉDITO EMPRESARIAIS E FATURAS                  */}
        {/* ================================================================= */}
        <TabsContent value="cartoes" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold">Lançar Compra no Cartão Empresarial (à vista ou parcelada)</CardTitle>
              <CardDescription className="text-xs">
                Registra a despesa na fatura correspondente ao dia de fechamento. O pagamento posterior da fatura não duplica a despesa.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-end">
              <div className="sm:col-span-2">
                <Label className="text-[10px]">Cartão Empresarial *</Label>
                <Select value={compraCartaoId} onValueChange={setCompraCartaoId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Selecione o cartão..." />
                  </SelectTrigger>
                  <SelectContent>
                    {contasCartoesEmpresariais.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label className="text-[10px]">Descrição da Compra *</Label>
                <Input value={compraDesc} onChange={(e) => setCompraDesc(e.target.value)} placeholder="Ex: Compra de resinas Dental Cremer" className="h-8 text-xs" />
              </div>
              <div>
                <Label className="text-[10px]">Valor Total (R$) *</Label>
                <CampoMoedaBRL valueReais={compraValor} onChangeReais={(r) => setCompraValor(r > 0 ? String(r) : '')} vazioQuandoZero={true} className="h-8 text-xs font-bold" />
              </div>
              <div>
                <Label className="text-[10px]">Parcelas</Label>
                <Input type="number" min="1" max="24" value={compraParcelas} onChange={(e) => setCompraParcelas(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-[10px]">Categoria</Label>
                <Input value={compraCat} onChange={(e) => setCompraCat(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-[10px]">Data da Compra</Label>
                <Input type="date" value={compraData} onChange={(e) => setCompraData(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const cent = reaisParaCentavos(compraValor);
                    if (!compraCartaoId || !compraDesc.trim() || cent <= 0) {
                      toast.error('Preencha cartão, descrição e valor da compra.');
                      return;
                    }
                    void v4
                      .registrarCompraCartaoEmpresarial({
                        contaCartaoId: compraCartaoId,
                        descricao: compraDesc.trim(),
                        categoria: compraCat.trim() || 'Despesas Cartão',
                        valorTotalCentavos: cent,
                        parcelas: Math.max(1, Math.min(24, parseInt(compraParcelas) || 1)),
                        dataCompra: compraData,
                      })
                      .then((ok) => {
                        if (ok) {
                          setCompraDesc('');
                          setCompraValor('');
                          void reloadTransacoes?.();
                        }
                      });
                  }}
                  className="h-8 w-full text-xs font-semibold"
                >
                  + Lançar na Fatura
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold">Faturas Atuais e Futuras</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {v4.faturas.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  Nenhuma fatura gerada ainda.
                </p>
              ) : (
                v4.faturas.map((f) => {
                  const cartao = v4.contas.find((c) => c.id === f.contaCartaoId);
                  const cfg = v4.cartoesConfig.find((cc) => cc.contaCartaoId === f.contaCartaoId);
                  const saldoRestante = Math.max(0, f.valorTotalCentavos - f.valorPagoCentavos);
                  return (
                    <div
                      key={f.id}
                      className="p-3 rounded-lg border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold">{cartao?.nome || 'Cartão'}</span>
                          <Badge variant="outline" className="text-[10px] py-0">
                            Fatura {f.competencia}
                          </Badge>
                          <Badge
                            className={`text-[10px] py-0 border-0 ${
                              f.status === 'paga'
                                ? 'bg-emerald-600/15 text-emerald-700'
                                : 'bg-purple-600/15 text-purple-700'
                            }`}
                          >
                            {f.status}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Fechamento: {f.dataFechamento} • Vencimento: {f.dataVencimento} • Total:{' '}
                          <strong>{formatarCentavosBRL(f.valorTotalCentavos)}</strong> • Pago:{' '}
                          <strong>{formatarCentavosBRL(f.valorPagoCentavos)}</strong>
                        </p>
                      </div>

                      {f.status !== 'paga' && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setFaturaPagar(f);
                            setFatContaBancoId(f.contaPagamentoId || cfg?.contaPagamentoPadraoId || '');
                            setFatValorPago((saldoRestante / 100).toFixed(2));
                            setFatDataPgto(new Date().toISOString().slice(0, 10));
                          }}
                          className="h-7 text-xs bg-purple-600 hover:bg-purple-700 text-white shrink-0"
                        >
                          Pagar Fatura ({formatarCentavosBRL(saldoRestante)})
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================================================================= */}
        {/* ABA 5: TRANSFERÊNCIAS INTERNAS E AUDITORIA DE AJUSTES             */}
        {/* ================================================================= */}
        <TabsContent value="transferencias" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold">Histórico de Transferências Internas</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {v4.transferencias.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    Nenhuma transferência interna registrada.
                  </p>
                ) : (
                  v4.transferencias.map((tr) => {
                    const orig = v4.contas.find((c) => c.id === tr.contaOrigemId);
                    const dest = v4.contas.find((c) => c.id === tr.contaDestinoId);
                    return (
                      <div key={tr.id} className="p-2.5 rounded-lg border text-xs flex justify-between items-center gap-2">
                        <div className="min-w-0">
                          <p className="font-bold truncate">
                            {orig?.nome || 'Origem'} → {dest?.nome || 'Destino'}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {new Date(tr.dataTransferencia).toLocaleDateString('pt-BR')} • {tr.descricao}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-black ${
                              tr.status === 'estornada' ? 'line-through text-muted-foreground' : 'text-primary'
                            }`}
                          >
                            {formatarCentavosBRL(tr.valorCentavos)}
                          </span>
                          {tr.status === 'estornada' ? (
                            <Badge variant="outline" className="text-[9px] py-0 border-amber-500/40 text-amber-600">
                              Estornada
                            </Badge>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                const res = await v4.estornarTransferenciaInterna(
                                  tr.id,
                                  'Estorno solicitado no histórico de transferências'
                                );
                                if (res?.ok) await reloadTransacoes?.();
                              }}
                              className="h-6 px-2 text-[10px] border-rose-500/40 text-rose-600 hover:bg-rose-500/10"
                            >
                              Estornar
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold">Auditoria Imutável de Ajustes de Saldo</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {v4.ajustesSaldo.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    Nenhum ajuste manual de conciliação registrado.
                  </p>
                ) : (
                  v4.ajustesSaldo.map((aj) => {
                    const c = v4.contas.find((x) => x.id === aj.contaFinanceiraId);
                    return (
                      <div key={aj.id} className="p-2.5 rounded-lg border text-xs space-y-0.5">
                        <div className="flex justify-between font-bold">
                          <span>{c?.nome || 'Conta'}</span>
                          <span className={aj.valorAjusteCentavos >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                            {formatarCentavosBRL(aj.valorAjusteCentavos)}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">{aj.motivo}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {new Date(aj.dataAjuste).toLocaleString('pt-BR')} • {aj.usuarioEmail || 'Admin'}
                        </p>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Modais Auxiliares V4 */}
      <ModalCadastroContaV4
        isOpen={modalCadastroOpen}
        onClose={() => {
          setModalCadastroOpen(false);
          setContaEdicao(null);
        }}
        contaEdicao={contaEdicao}
        cartaoConfigEdicao={
          contaEdicao ? v4.cartoesConfig.find((cc) => cc.contaCartaoId === contaEdicao.id) : null
        }
        contasDisponiveis={v4.contas}
        onCriar={v4.criarConta}
        onAtualizar={v4.atualizarConta}
        onArquivar={v4.arquivarConta}
      />

      <ModalMarcoZeroAssistenteV4
        isOpen={modalMarcoZeroOpen}
        onClose={() => setModalMarcoZeroOpen(false)}
        contas={v4.contas}
        onAbrirNovaConta={() => {
          setContaEdicao(null);
          setModalCadastroOpen(true);
        }}
        onAtualizarConta={v4.atualizarConta}
        onArquivarConta={v4.arquivarConta}
        onCriarRecebivelInicial={v4.criarRecebiveisVendaCartao}
        contasAReceberPendentesCentavos={v4.indicadores.contasAReceberCentavos}
        contasAPagarPendentesCentavos={v4.indicadores.contasAPagarCentavos}
      />

      <ModalTransferenciaContasV4
        isOpen={modalTransfOpen}
        onClose={() => setModalTransfOpen(false)}
        contas={v4.contas}
        contaOrigemInicialId={transfOrigemInicial}
        onExecutarTransferencia={async (params) => {
          const res = await v4.executarTransferenciaInterna(params);
          if (res?.ok) await reloadTransacoes?.();
          return res;
        }}
      />

      <ModalConciliacaoContaV4
        isOpen={Boolean(contaConciliar)}
        onClose={() => setContaConciliar(null)}
        resumoConta={contaConciliar}
        todasContas={v4.contas}
        transacoes={transacoes || []}
        extratosImportados={v4.extratosImportados}
        conciliacoes={v4.conciliacoes}
        ajustesSaldo={v4.ajustesSaldo}
        onImportarExtrato={v4.importarExtratoConta}
        onRegistrarConciliacao={async (params) => {
          const res = await v4.registrarConciliacaoConta(params);
          if (res) await reloadTransacoes?.();
          return res;
        }}
        onConciliarItem={async (params) => {
          const ok = await v4.conciliarItemExtratoComTransacao(params);
          if (ok) await reloadTransacoes?.();
          return ok;
        }}
        onReverterConciliacaoItem={async (extratoItemId, motivo) => {
          const ok = await v4.reverterConciliacaoItem(extratoItemId, motivo);
          if (ok) await reloadTransacoes?.();
          return ok;
        }}
      />

      {/* Modal Extrato Individual da Conta */}
      <Dialog open={Boolean(contaExtrato)} onOpenChange={(open) => !open && setContaExtrato(null)}>
        <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              Extrato da Conta — {contaExtrato?.conta.nome}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Saldo inicial ({contaExtrato?.conta.referenciaSaldoInicial === 'encerramento_dia' ? 'encerramento' : 'abertura'} em{' '}
              {contaExtrato ? new Date(contaExtrato.conta.dataSaldoInicial).toLocaleString('pt-BR') : ''}):{' '}
              <strong>{formatarCentavosBRL(contaExtrato?.conta.saldoInicialCentavos || 0)}</strong> • Saldo Calculado:{' '}
              <strong>{formatarCentavosBRL(contaExtrato?.saldoCalculadoCentavos || 0)}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 max-h-96 overflow-y-auto">
            {extratoDaContaSelecionada.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">
                Nenhuma movimentação vinculada a esta conta.
              </p>
            ) : (
              extratoDaContaSelecionada.map((tx) => {
                const aposMarco = contaExtrato ? ehMovimentoAposMarcoZero(tx, contaExtrato.conta) : true;
                const impacto = calcularImpactoCaixaCentavos(tx);
                return (
                  <div
                    key={tx.id}
                    className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      !aposMarco ? 'opacity-65 bg-muted/20' : 'bg-card'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {new Date(tx.data).toLocaleDateString('pt-BR')}
                        </span>
                        <span className="font-semibold truncate">{tx.descricao}</span>
                        {tx.conciliado && (
                          <Badge className="bg-emerald-600/15 text-emerald-700 border-0 text-[9px] py-0">
                            Conciliado
                          </Badge>
                        )}
                        {!aposMarco && (
                          <Badge variant="secondary" className="text-[9px] py-0">
                            Pré-Marco Zero (não soma)
                          </Badge>
                        )}
                      </div>
                    </div>
                    <span
                      className={`font-black shrink-0 ${
                        impacto >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {impacto >= 0 ? '+' : ''}
                      {formatarCentavosBRL(impacto)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Confirmar Repasse / Liquidação de Recebível de Cartão */}
      <Dialog open={Boolean(recebivelLiquidar)} onOpenChange={(open) => !open && setRecebivelLiquidar(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Confirmar Repasse da Operadora</DialogTitle>
            <DialogDescription className="text-xs">
              Credita o valor efetivamente recebido na conta bancária de destino e registra eventual diferença de conciliação automaticamente.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-semibold">Conta Bancária de Destino *</Label>
              <Select value={liqContaDestinoId} onValueChange={setLiqContaDestinoId}>
                <SelectTrigger className="h-9 text-xs mt-1">
                  <SelectValue placeholder="Selecione a conta bancária..." />
                </SelectTrigger>
                <SelectContent>
                  {contasBancariasLiquidas.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-semibold">Valor Efetivamente Recebido (R$) *</Label>
                <CampoMoedaBRL valueReais={liqValorRecebido} onChangeReais={(r) => setLiqValorRecebido(r > 0 ? String(r) : '')} vazioQuandoZero={true} wrapperClassName="mt-1" className="h-9 text-xs font-bold" />
              </div>
              <div>
                <Label className="text-xs font-semibold">Data Efetiva *</Label>
                <Input type="date" value={liqDataEfetiva} onChange={(e) => setLiqDataEfetiva(e.target.value)} className="h-9 text-xs mt-1" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" onClick={() => setRecebivelLiquidar(null)} className="text-xs">
              Cancelar
            </Button>
            <Button type="button" size="sm" onClick={() => void handleLiquidarRecebivel()} className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white">
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Confirmar Liquidação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Pagar Fatura de Cartão Empresarial */}
      <Dialog open={Boolean(faturaPagar)} onOpenChange={(open) => !open && setFaturaPagar(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Pagar Fatura ({faturaPagar?.competencia})</DialogTitle>
            <DialogDescription className="text-xs">
              Registra a saída financeira na conta bancária escolhida sem duplicar as despesas já contabilizadas nas compras.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-semibold">Conta Bancária Utilizada *</Label>
              <Select value={fatContaBancoId} onValueChange={setFatContaBancoId}>
                <SelectTrigger className="h-9 text-xs mt-1">
                  <SelectValue placeholder="Selecione a conta bancária..." />
                </SelectTrigger>
                <SelectContent>
                  {contasBancariasLiquidas.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-semibold">Valor Pago (R$) *</Label>
                <CampoMoedaBRL valueReais={fatValorPago} onChangeReais={(r) => setFatValorPago(r > 0 ? String(r) : '')} vazioQuandoZero={true} wrapperClassName="mt-1" className="h-9 text-xs font-bold" />
              </div>
              <div>
                <Label className="text-xs font-semibold">Data do Pagamento *</Label>
                <Input type="date" value={fatDataPgto} onChange={(e) => setFatDataPgto(e.target.value)} className="h-9 text-xs mt-1" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" onClick={() => setFaturaPagar(null)} className="text-xs">
              Cancelar
            </Button>
            <Button type="button" size="sm" onClick={() => void handlePagarFatura()} className="text-xs bg-purple-600 hover:bg-purple-700 text-white">
              Confirmar Pagamento da Fatura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
