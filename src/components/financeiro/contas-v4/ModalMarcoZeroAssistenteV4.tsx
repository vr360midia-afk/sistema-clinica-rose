import { hojeIsoMaceio } from '@/utils/dateMaceio';
import React, { useState, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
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
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  ContaFinanceiraV4,
  LABELS_TIPO_CONTA_V4,
  ReferenciaSaldoInicialV4,
} from '@/types/contasFinanceirasV4';
import {
  detectarContasPossivelmenteDuplicadas,
  formatarCentavosBRL,
} from '@/utils/contasFinanceirasEngine';
import { CampoMoedaBRL } from '@/components/orcamentos/CampoMoedaBRL';
import { toast } from 'sonner';

interface ModalMarcoZeroAssistenteV4Props {
  isOpen: boolean;
  onClose: () => void;
  contas: ContaFinanceiraV4[];
  onAbrirNovaConta: () => void;
  onAtualizarConta: (id: string, updates: any) => Promise<boolean>;
  onArquivarConta: (id: string, arquivar: boolean) => Promise<boolean>;
  onCriarRecebivelInicial: (params: any) => Promise<boolean>;
  contasAReceberPendentesCentavos: number;
  contasAPagarPendentesCentavos: number;
}

export const ModalMarcoZeroAssistenteV4: React.FC<ModalMarcoZeroAssistenteV4Props> = ({
  isOpen,
  onClose,
  contas,
  onAbrirNovaConta,
  onAtualizarConta,
  onArquivarConta,
  onCriarRecebivelInicial,
  contasAReceberPendentesCentavos,
  contasAPagarPendentesCentavos,
}) => {
  const [etapa, setEtapa] = useState<1 | 2 | 3 | 4>(1);
  const [salvando, setSalvando] = useState(false);

  // Estado local de saldos/datas de Marco Zero por conta
  const [edicoesSaldo, setEdicoesSaldo] = useState<
    Record<string, { saldoCentavos: number; dataHora: string; referencia: ReferenciaSaldoInicialV4 }>
  >({});

  // Cadastro rápido de recebível futuro inicial de operadora (Passo 3)
  const [recOperadoraId, setRecOperadoraId] = useState('');
  const [recValorBrutoCentavos, setRecValorBrutoCentavos] = useState<number>(0);
  const [recDataPrevista, setRecDataPrevista] = useState(() => hojeIsoMaceio());
  const [recDescricao, setRecDescricao] = useState('Recebível futuro pré-Marco Zero');

  const contasAtivas = useMemo(() => contas.filter((c) => c.ativa), [contas]);
  const duplicadas = useMemo(() => detectarContasPossivelmenteDuplicadas(contas), [contas]);

  const contasLiquidez = useMemo(
    () =>
      contasAtivas.filter(
        (c) => c.tipo !== 'operadora_cartao' && c.tipo !== 'cartao_credito_empresarial'
      ),
    [contasAtivas]
  );
  const contasOperadoras = useMemo(
    () => contasAtivas.filter((c) => c.tipo === 'operadora_cartao' || c.tipo === 'financeira_credito'),
    [contasAtivas]
  );
  const contasCartoes = useMemo(
    () => contasAtivas.filter((c) => c.tipo === 'cartao_credito_empresarial'),
    [contasAtivas]
  );

  const getEdicao = (c: ContaFinanceiraV4) => {
    if (edicoesSaldo[c.id]) return edicoesSaldo[c.id];
    const d = c.dataSaldoInicial ? new Date(c.dataSaldoInicial) : new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const localStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
    return {
      saldoCentavos: Math.round(c.saldoInicialCentavos || 0),
      dataHora: localStr,
      referencia: c.referenciaSaldoInicial || ('abertura_dia' as ReferenciaSaldoInicialV4),
    };
  };

  const setCampoEdicao = (
    contaId: string,
    conta: ContaFinanceiraV4,
    patch: Partial<{ saldoCentavos: number; dataHora: string; referencia: ReferenciaSaldoInicialV4 }>
  ) => {
    const atual = getEdicao(conta);
    setEdicoesSaldo((prev) => ({ ...prev, [contaId]: { ...atual, ...patch } }));
  };

  const salvarSaldosLista = async (lista: ContaFinanceiraV4[]) => {
    setSalvando(true);
    try {
      for (const c of lista) {
        const ed = getEdicao(c);
        await onAtualizarConta(c.id, {
          saldoInicialCentavos: ed.saldoCentavos,
          dataSaldoInicial: new Date(ed.dataHora).toISOString(),
          referenciaSaldoInicial: ed.referencia,
          marcoZeroConfirmado: true,
        });
      }
      toast.success('Marco Zero salvo com sucesso! Movimentações anteriores não serão duplicadas.');
    } finally {
      setSalvando(false);
    }
  };

  const adicionarRecebivelFuturo = async () => {
    const cent = recValorBrutoCentavos;
    if (!recOperadoraId || cent <= 0) {
      toast.error('Selecione a operadora e informe o valor do recebível futuro.');
      return;
    }
    const op = contasOperadoras.find((c) => c.id === recOperadoraId);
    const ok = await onCriarRecebivelInicial({
      contaOperadoraId: recOperadoraId,
      contaDestinoId: op?.contaDestinoPadraoId || null,
      modalidade: 'credito_parcelado',
      parcelas: 1,
      modoRepasse: 'programado',
      valorBrutoCentavos: cent,
      taxaOperadoraBps: 0,
      dataVenda: hojeIsoMaceio(),
      prazoRepasseDias: Math.max(
        1,
        Math.round(
          (new Date(`${recDataPrevista}T12:00:00Z`).getTime() - Date.now()) / (24 * 60 * 60 * 1000)
        )
      ),
      descricao: recDescricao || 'Recebível futuro pré-Marco Zero',
    });
    if (ok) {
      setRecValorBrutoCentavos(0);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-5 w-5 text-primary" />
            Assistente de Marco Zero & Conciliação Inicial
          </DialogTitle>
          <DialogDescription className="text-xs">
            Configure o ponto de partida real de cada conta sem apagar nem alterar lançamentos históricos.
            Pendências anteriores ao Marco Zero serão contabilizadas automaticamente quando forem liquidadas.
          </DialogDescription>
        </DialogHeader>

        {/* Barra de Etapas */}
        <div className="grid grid-cols-4 gap-1.5 text-[11px]">
          {[
            { n: 1, label: '1. Contas & Duplicidades' },
            { n: 2, label: '2. Saldos & Data/Hora' },
            { n: 3, label: '3. Operadoras & Recebíveis' },
            { n: 4, label: '4. Faturas & Resumo' },
          ].map((s) => (
            <button
              key={s.n}
              type="button"
              onClick={() => setEtapa(s.n as 1 | 2 | 3 | 4)}
              className={`px-2 py-1.5 rounded-md border text-center font-semibold transition-colors ${
                etapa === s.n
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted/30 text-muted-foreground hover:bg-muted/60'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* ETAPA 1: Confirmar contas reais e revisar duplicidades */}
        {etapa === 1 && (
          <div className="space-y-3 py-1">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">
                Confirme quais contas realmente existem na clínica ({contasAtivas.length} ativa(s))
              </p>
              <Button type="button" size="sm" variant="outline" onClick={onAbrirNovaConta} className="h-7 text-xs gap-1">
                <Plus className="h-3.5 w-3.5" /> Cadastrar Conta Real
              </Button>
            </div>

            {duplicadas.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4" />
                  Possíveis contas duplicadas detectadas para revisão
                </div>
                {duplicadas.map((d, i) => (
                  <p key={i} className="text-[11px] text-muted-foreground">
                    • {d.contas.map((c) => `"${c.nome}"`).join(' e ')} — arquive a redundante sem perder o histórico.
                  </p>
                ))}
              </div>
            )}

            {contas.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center space-y-2">
                <p className="text-xs font-semibold text-foreground">
                  Nenhuma conta cadastrada ainda (não criamos contas fictícias automaticamente).
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Clique em "Cadastrar Conta Real" para registrar somente os bancos, operadoras e cartões que a clínica realmente utiliza.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {contas.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border bg-card text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: c.cor }} />
                      <div className="min-w-0">
                        <p className="font-semibold truncate">
                          {c.nome}{' '}
                          <span className="font-normal text-muted-foreground">({c.instituicao})</span>
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <Badge variant="outline" className="text-[10px] py-0">
                            {LABELS_TIPO_CONTA_V4[c.tipo]}
                          </Badge>
                          {c.marcoZeroConfirmado && (
                            <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border-0 text-[10px] py-0">
                              Marco Zero OK
                            </Badge>
                          )}
                          {!c.ativa && (
                            <Badge variant="secondary" className="text-[10px] py-0">
                              Arquivada
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void onArquivarConta(c.id, c.ativa)}
                      className="h-7 text-[11px] gap-1 shrink-0"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {c.ativa ? 'Arquivar' : 'Reativar'}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ETAPA 2: Saldo real, data/hora e abertura vs encerramento */}
        {etapa === 2 && (
          <div className="space-y-3 py-1">
            <div className="rounded-md bg-blue-500/10 border border-blue-500/30 p-2.5 text-[11px] text-blue-800 dark:text-blue-300">
              <strong>Regra do Marco Zero:</strong> se escolher <strong>Abertura do dia</strong>, movimentações do dia de referência em diante somam ao saldo. Se escolher <strong>Encerramento do dia</strong>, o saldo já inclui o dia informado e só movimentações posteriores serão somadas.
            </div>

            {contasLiquidez.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-6">
                Nenhuma conta bancária, caixa ou reserva ativa cadastrada.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {contasLiquidez.map((c) => {
                  const ed = getEdicao(c);
                  return (
                    <div key={c.id} className="p-3 rounded-lg border bg-card space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-bold">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.cor }} />
                          <span>{c.nome}</span>
                          <Badge variant="outline" className="text-[10px] font-normal">
                            {LABELS_TIPO_CONTA_V4[c.tipo]}
                          </Badge>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <Label className="text-[10px]">Saldo Real (R$)</Label>
                          <CampoMoedaBRL
                            valueCentavos={ed.saldoCentavos}
                            onChangeCentavos={(val) => setCampoEdicao(c.id, c, { saldoCentavos: val })}
                            permitirNegativo={true}
                            className="h-8 text-xs font-bold"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px]">Data e Hora de Referência</Label>
                          <Input
                            type="datetime-local"
                            value={ed.dataHora}
                            onChange={(e) => setCampoEdicao(c.id, c, { dataHora: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px]">Posição do Saldo</Label>
                          <Select
                            value={ed.referencia}
                            onValueChange={(v) =>
                              setCampoEdicao(c.id, c, { referencia: v as ReferenciaSaldoInicialV4 })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="abertura_dia" className="text-xs">
                                Abertura do dia
                              </SelectItem>
                              <SelectItem value="encerramento_dia" className="text-xs">
                                Encerramento do dia
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {contasLiquidez.length > 0 && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={salvando}
                  onClick={() => void salvarSaldosLista(contasLiquidez)}
                  className="text-xs gap-1.5"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {salvando ? 'Salvando...' : 'Confirmar Marco Zero das Contas Bancárias'}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* ETAPA 3: Operadoras de cartão — saldo disponível e recebíveis futuros */}
        {etapa === 3 && (
          <div className="space-y-4 py-1">
            <div className="space-y-2">
              <p className="text-xs font-bold">Saldo já disponível para saque nas Operadoras</p>
              {contasOperadoras.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhuma operadora de cartão cadastrada. Cadastre na Etapa 1 se desejar acompanhar recebíveis.
                </p>
              ) : (
                contasOperadoras.map((op) => {
                  const ed = getEdicao(op);
                  return (
                    <div key={op.id} className="p-2.5 rounded-lg border bg-card grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                      <div className="text-xs font-bold flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: op.cor }} />
                        {op.nome}
                      </div>
                      <div>
                        <Label className="text-[10px]">Disponível p/ Saque (R$)</Label>
                        <CampoMoedaBRL
                          valueCentavos={ed.saldoCentavos}
                          onChangeCentavos={(val) => setCampoEdicao(op.id, op, { saldoCentavos: val })}
                          permitirNegativo={true}
                          className="h-8 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <Label className="text-[10px]">Data/Hora Ref.</Label>
                        <Input
                          type="datetime-local"
                          value={ed.dataHora}
                          onChange={(e) => setCampoEdicao(op.id, op, { dataHora: e.target.value })}
                          className="h-8 text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={salvando}
                        onClick={() => void salvarSaldosLista([op])}
                        className="h-8 text-xs"
                      >
                        Salvar Saldo
                      </Button>
                    </div>
                  );
                })
              )}
            </div>

            {contasOperadoras.length > 0 && (
              <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 space-y-2.5">
                <p className="text-xs font-bold text-blue-700 dark:text-blue-400">
                  Informar Recebíveis Futuros Ainda Não Liquidados (Opcional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <div>
                    <Label className="text-[10px]">Operadora</Label>
                    <Select value={recOperadoraId} onValueChange={setRecOperadoraId}>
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
                    <Label className="text-[10px]">Valor Líquido Previsto (R$)</Label>
                    <CampoMoedaBRL
                      placeholder="0,00"
                      valueCentavos={recValorBrutoCentavos}
                      onChangeCentavos={setRecValorBrutoCentavos}
                      vazioQuandoZero={true}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">Data Prevista Repasse</Label>
                    <Input
                      type="date"
                      value={recDataPrevista}
                      onChange={(e) => setRecDataPrevista(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button type="button" size="sm" onClick={() => void adicionarRecebivelFuturo()} className="h-8 w-full text-xs">
                      + Registrar Recebível
                    </Button>
                  </div>
                </div>
                <Input
                  placeholder="Descrição (ex: Vendas cartão Nov/2026 a cair em Jan/2027)"
                  value={recDescricao}
                  onChange={(e) => setRecDescricao(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            )}
          </div>
        )}

        {/* ETAPA 4: Cartões empresariais e compromissos pendentes preservados */}
        {etapa === 4 && (
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border p-3 bg-emerald-500/5 border-emerald-500/30 space-y-1">
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Contas a Receber Pendentes Preservadas
                </p>
                <p className="text-lg font-black">{formatarCentavosBRL(contasAReceberPendentesCentavos)}</p>
                <p className="text-[11px] text-muted-foreground">
                  Serão somadas ao saldo bancário somente na data efetiva da baixa pós-Marco Zero.
                </p>
              </div>
              <div className="rounded-lg border p-3 bg-rose-500/5 border-rose-500/30 space-y-1">
                <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                  Contas a Pagar Pendentes Preservadas
                </p>
                <p className="text-lg font-black">{formatarCentavosBRL(contasAPagarPendentesCentavos)}</p>
                <p className="text-[11px] text-muted-foreground">
                  Serão descontadas da conta escolhida somente quando o pagamento for confirmado.
                </p>
              </div>
            </div>

            <div className="rounded-lg border p-3 space-y-1.5">
              <p className="text-xs font-bold flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-purple-600" />
                Cartões de Crédito Empresariais ({contasCartoes.length})
              </p>
              <p className="text-[11px] text-muted-foreground">
                {contasCartoes.length > 0
                  ? 'Use a aba "Cartões Empresariais" para lançar faturas em aberto ou compras parceladas sem duplicar despesas nem somar limite ao caixa.'
                  : 'Nenhum cartão empresarial cadastrado ainda. Você pode cadastrá-lo a qualquer momento em "+ Nova Conta".'}
              </p>
            </div>

            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 flex items-start gap-2 text-xs">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <p className="text-[11px]">
                <strong>Garantia de integridade:</strong> nenhum lançamento anterior foi excluído ou modificado. Todo o histórico permanece intacto para auditoria, DRE e contratos.
              </p>
            </div>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between pt-2 border-t">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={etapa === 1}
            onClick={() => setEtapa((prev) => Math.max(1, prev - 1) as 1 | 2 | 3 | 4)}
            className="text-xs gap-1"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Anterior
          </Button>
          <div className="flex items-center gap-2">
            {etapa < 4 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setEtapa((prev) => Math.min(4, prev + 1) as 1 | 2 | 3 | 4)}
                className="text-xs gap-1"
              >
                Próximo <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={onClose} className="text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                <CheckCircle2 className="h-3.5 w-3.5" /> Concluir Assistente
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
