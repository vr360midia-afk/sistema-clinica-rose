import React, { useState, useMemo, useRef } from 'react';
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
  AlertTriangle,
  CheckCircle2,
  FileUp,
  History,
  Link2,
  Lock,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import {
  AjusteSaldoContaV4,
  ConciliacaoBancariaV4,
  ContaFinanceiraV4,
  ExtratoImportadoV4,
  ResumoContaFinanceiraV4,
} from '@/types/contasFinanceirasV4';
import {
  formatarCentavosBRL,
  reaisParaCentavos,
  resolverContaExplicitamenteVinculada,
} from '@/utils/contasFinanceirasEngine';
import { CampoMoedaBRL } from '@/components/orcamentos/CampoMoedaBRL';
import {
  LinhaExtratoParseada,
  parsearExtratoCSV,
  parsearExtratoOFX,
  sugerirCorrespondenciasConciliacao,
} from '@/utils/extratoParser';
import { useSecurityGate } from '@/context/SecurityContext';
import { toast } from 'sonner';

interface ModalConciliacaoContaV4Props {
  isOpen: boolean;
  onClose: () => void;
  resumoConta: ResumoContaFinanceiraV4 | null;
  todasContas: ContaFinanceiraV4[];
  transacoes: any[];
  extratosImportados: ExtratoImportadoV4[];
  conciliacoes: ConciliacaoBancariaV4[];
  ajustesSaldo: AjusteSaldoContaV4[];
  onImportarExtrato: (
    contaId: string,
    formato: 'ofx' | 'csv',
    arquivoNome: string,
    linhas: LinhaExtratoParseada[]
  ) => Promise<number>;
  onRegistrarConciliacao: (params: {
    contaFinanceiraId: string;
    dataReferencia: string;
    saldoRealInformadoCentavos: number;
    saldoCalculadoSistemaCentavos: number;
    observacoes?: string;
    ajuste?: { motivo: string };
  }) => Promise<any>;
  onConciliarItem: (params: {
    extratoItemId: string;
    transacaoId: string;
    conciliacaoId?: string | null;
    valorAlocadoCentavos: number;
    tipoVinculo: 'exato' | 'parcial' | 'taxa' | 'estorno' | 'transferencia' | 'manual';
  }) => Promise<boolean>;
  onReverterConciliacaoItem?: (extratoItemId: string, motivo?: string) => Promise<boolean>;
}

export const ModalConciliacaoContaV4: React.FC<ModalConciliacaoContaV4Props> = ({
  isOpen,
  onClose,
  resumoConta,
  todasContas,
  transacoes,
  extratosImportados,
  conciliacoes,
  ajustesSaldo,
  onImportarExtrato,
  onRegistrarConciliacao,
  onConciliarItem,
  onReverterConciliacaoItem,
}) => {
  const { requireMasterPassword } = useSecurityGate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dataReferencia, setDataReferencia] = useState(() => new Date().toISOString().slice(0, 16));
  const [saldoRealCentavos, setSaldoRealCentavos] = useState<number>(0);
  const [temSaldoRealInformado, setTemSaldoRealInformado] = useState<boolean>(false);
  const [observacoes, setObservacoes] = useState('');
  const [motivoAjuste, setMotivoAjuste] = useState('');
  const [querRegistrarAjuste, setQuerRegistrarAjuste] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [selecaoManualPorItem, setSelecaoManualPorItem] = useState<Record<string, string>>({});

  const conta = resumoConta?.conta || null;

  const itensExtratoConta = useMemo(() => {
    if (!conta) return [];
    return extratosImportados.filter((e) => e.contaFinanceiraId === conta.id);
  }, [extratosImportados, conta]);

  const transacoesDaConta = useMemo(() => {
    if (!conta) return [];
    return transacoes.filter((t) => resolverContaExplicitamenteVinculada(t, todasContas)?.id === conta.id);
  }, [transacoes, todasContas, conta]);

  const sugestoes = useMemo(() => {
    return sugerirCorrespondenciasConciliacao(itensExtratoConta, transacoesDaConta, todasContas);
  }, [itensExtratoConta, transacoesDaConta, todasContas]);

  const historicoConciliacoes = useMemo(() => {
    if (!conta) return [];
    return conciliacoes.filter((c) => c.contaFinanceiraId === conta.id);
  }, [conciliacoes, conta]);

  const historicoAjustes = useMemo(() => {
    if (!conta) return [];
    return ajustesSaldo.filter((a) => a.contaFinanceiraId === conta.id);
  }, [ajustesSaldo, conta]);

  if (!resumoConta || !conta) return null;

  const saldoCalculadoCent = resumoConta.saldoCalculadoCentavos;
  const saldoRealCent = temSaldoRealInformado ? saldoRealCentavos : saldoCalculadoCent;
  const diferencaCent = saldoRealCent - saldoCalculadoCent;

  const handleImportarArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const isOfx = file.name.toLowerCase().endsWith('.ofx') || text.includes('<OFX>') || text.includes('<STMTTRN>');
      const parsed = isOfx ? parsearExtratoOFX(text) : parsearExtratoCSV(text);
      if (parsed.avisos.length > 0 && parsed.linhas.length === 0) {
        toast.error(parsed.avisos[0]);
        return;
      }
      if (parsed.saldoExtratoCentavos !== undefined && parsed.saldoExtratoCentavos !== null) {
        setSaldoRealCentavos(Math.round(parsed.saldoExtratoCentavos));
        setTemSaldoRealInformado(true);
      }
      await onImportarExtrato(conta.id, parsed.formato, file.name, parsed.linhas);
    } catch (err: any) {
      toast.error(`Erro ao ler extrato: ${err?.message || 'arquivo inválido'}`);
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleSalvarConciliacao = async () => {
    if (!temSaldoRealInformado) {
      toast.error('Informe o saldo real conferido no extrato bancário.');
      return;
    }
    if (diferencaCent !== 0 && querRegistrarAjuste) {
      if (motivoAjuste.trim().length < 5) {
        toast.error('Informe um motivo detalhado (mínimo 5 caracteres) para o ajuste de saldo.');
        return;
      }
      const autorizado = await requireMasterPassword(
        `Confirme sua senha administrativa para registrar ajuste auditado de ${formatarCentavosBRL(
          diferencaCent
        )} em "${conta.nome}".`
      );
      if (!autorizado) return;
    }

    setSalvando(true);
    try {
      const res = await onRegistrarConciliacao({
        contaFinanceiraId: conta.id,
        dataReferencia: new Date(dataReferencia).toISOString(),
        saldoRealInformadoCentavos: saldoRealCent,
        saldoCalculadoSistemaCentavos: saldoCalculadoCent,
        observacoes: observacoes.trim() || undefined,
        ajuste:
          diferencaCent !== 0 && querRegistrarAjuste
            ? { motivo: motivoAjuste.trim() }
            : undefined,
      });
      if (res) {
        setMotivoAjuste('');
        setQuerRegistrarAjuste(false);
        if (diferencaCent === 0 || querRegistrarAjuste) onClose();
      }
    } finally {
      setSalvando(false);
    }
  };

  const badgeSugestao = (tipo: string) => {
    switch (tipo) {
      case 'match_exato':
        return <Badge className="bg-emerald-600 text-white text-[10px] py-0">Match Exato</Badge>;
      case 'match_parcial':
        return <Badge className="bg-blue-600 text-white text-[10px] py-0">Receb. Parcial</Badge>;
      case 'possivel_duplicidade':
        return <Badge variant="destructive" className="text-[10px] py-0">Possível Duplicidade</Badge>;
      case 'taxa_bancaria':
        return <Badge className="bg-amber-600 text-white text-[10px] py-0">Taxa / Tarifa</Badge>;
      case 'transferencia_interna':
        return <Badge className="bg-purple-600 text-white text-[10px] py-0">Transferência</Badge>;
      case 'estorno':
        return <Badge variant="destructive" className="text-[10px] py-0">Estorno</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px] py-0">Sem Correspondência</Badge>;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2 text-base pr-6">
            <span className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-primary" />
              Conciliação Bancária — {conta.nome}
            </span>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".ofx,.csv,.txt"
                onChange={handleImportarArquivo}
                className="hidden"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 text-xs gap-1.5"
              >
                <FileUp className="h-3.5 w-3.5" /> Importar Extrato OFX / CSV
              </Button>
            </div>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Compare o saldo calculado pelo sistema com o saldo real do extrato. O sistema nunca sobrescreve saldos silenciosamente nem modifica contratos assinados.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Painel de Conferência de Saldo */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 rounded-xl border bg-muted/20">
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Data/Hora de Referência *</Label>
              <Input
                type="datetime-local"
                value={dataReferencia}
                onChange={(e) => setDataReferencia(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Saldo Real no Extrato (R$) *</Label>
              <CampoMoedaBRL
                placeholder="Informe o saldo real..."
                valueCentavos={saldoRealCentavos}
                vazioQuandoZero={!temSaldoRealInformado}
                permitirNegativo={true}
                onChangeCentavos={(c) => {
                  setSaldoRealCentavos(c);
                }}
                onValidacaoChange={({ vazio, valido }) => {
                  setTemSaldoRealInformado(valido && !vazio);
                }}
                className="h-8 text-xs font-bold"
              />
            </div>

            <div className="p-2 rounded-lg border bg-card">
              <span className="text-[10px] text-muted-foreground block">Saldo Calculado (Sistema)</span>
              <span className="text-sm font-black">{formatarCentavosBRL(saldoCalculadoCent)}</span>
            </div>

            <div
              className={`p-2 rounded-lg border ${
                !temSaldoRealInformado
                  ? 'bg-card'
                  : diferencaCent === 0
                  ? 'bg-emerald-500/10 border-emerald-500/40'
                  : 'bg-amber-500/10 border-amber-500/40'
              }`}
            >
              <span className="text-[10px] text-muted-foreground block">Diferença de Conciliação</span>
              <span
                className={`text-sm font-black ${
                  !temSaldoRealInformado
                    ? 'text-muted-foreground'
                    : diferencaCent === 0
                    ? 'text-emerald-600'
                    : 'text-amber-600'
                }`}
              >
                {temSaldoRealInformado ? formatarCentavosBRL(diferencaCent) : 'Aguardando saldo real'}
              </span>
            </div>
          </div>

          {/* Ajuste Justificado mediante confirmação administrativa */}
          {temSaldoRealInformado && diferencaCent !== 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 text-xs">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-amber-800 dark:text-amber-300">
                      Diferença detectada de {formatarCentavosBRL(diferencaCent)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Concilie os itens do extrato abaixo ou, se a diferença já estiver investigada, registre um ajuste justificado (exige motivo + senha administrativa + trilha de auditoria imutável).
                    </p>
                  </div>
                </div>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={querRegistrarAjuste}
                    onChange={(e) => setQuerRegistrarAjuste(e.target.checked)}
                    className="rounded"
                  />
                  Registrar Ajuste Justificado
                </label>
              </div>

              {querRegistrarAjuste && (
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">
                    Motivo Obrigatório do Ajuste (Auditado) *
                  </Label>
                  <Input
                    value={motivoAjuste}
                    onChange={(e) => setMotivoAjuste(e.target.value)}
                    placeholder="Ex: Tarifa bancária de manutenção não lançada anteriormente conforme extrato OFX..."
                    className="h-8 text-xs bg-background"
                  />
                </div>
              )}
            </div>
          )}

          {/* Itens do Extrato Importado (OFX / CSV) e Sugestões de Match */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-foreground">
                Extrato Importado & Sugestões de Correspondência ({itensExtratoConta.length} item(ns))
              </h4>
              <span className="text-[11px] text-muted-foreground">
                {itensExtratoConta.filter((i) => i.statusMatch === 'conciliado').length} conciliado(s) •{' '}
                {itensExtratoConta.filter((i) => i.statusMatch !== 'conciliado').length} pendente(s)
              </span>
            </div>

            {itensExtratoConta.length === 0 ? (
              <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                Nenhum extrato OFX ou CSV importado para esta conta ainda. Você pode importar um arquivo acima ou conciliar diretamente pelo saldo real conferido.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {itensExtratoConta.map((item) => {
                  const sug = sugestoes.find((s) => s.extratoItemId === item.id);
                  return (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        item.statusMatch === 'conciliado' ? 'bg-emerald-500/5 border-emerald-500/30 opacity-75' : 'bg-card'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {item.dataMovimento.split('-').reverse().join('/')}
                          </span>
                          <span className="font-semibold truncate">{item.descricaoBanco}</span>
                          {item.statusMatch === 'conciliado' ? (
                            <Badge className="bg-emerald-600 text-white text-[10px] py-0">Conciliado</Badge>
                          ) : (
                            sug && badgeSugestao(sug.tipoSugestao)
                          )}
                        </div>
                        {sug && item.statusMatch !== 'conciliado' && (
                          <p className="text-[10px] text-muted-foreground">{sug.motivo}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-black text-xs ${
                            item.tipoSinal === 'credito' ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {item.tipoSinal === 'credito' ? '+' : '-'}{' '}
                          {formatarCentavosBRL(item.valorCentavos)}
                        </span>

                        {item.statusMatch === 'conciliado' && onReverterConciliacaoItem && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void onReverterConciliacaoItem(item.id, 'Reversão manual no modal de conciliação')}
                            className="h-7 text-[11px] gap-1 border-amber-500/40 text-amber-700 dark:text-amber-400"
                          >
                            Reverter
                          </Button>
                        )}

                        {item.statusMatch !== 'conciliado' && sug?.transacaoSugeridaId && !sug?.ambiguo && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void onConciliarItem({
                                extratoItemId: item.id,
                                transacaoId: sug.transacaoSugeridaId!,
                                valorAlocadoCentavos: item.valorCentavos,
                                tipoVinculo:
                                  sug.tipoSugestao === 'match_parcial' ? 'parcial' : 'exato',
                              })
                            }
                            className="h-7 text-[11px] gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                          >
                            <Link2 className="h-3 w-3" /> Conciliar
                          </Button>
                        )}

                        {item.statusMatch !== 'conciliado' && (!sug?.transacaoSugeridaId || sug?.ambiguo) && (
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label="Selecionar lançamento para conciliação manual"
                              value={selecaoManualPorItem[item.id] || ''}
                              onChange={(e) =>
                                setSelecaoManualPorItem((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              className="h-7 max-w-[180px] rounded-md border bg-background px-1.5 text-[10px]"
                            >
                              <option value="">Selecionar lançamento...</option>
                              {transacoesDaConta
                                .filter((t) => !t.conciliado && t.status !== 'estornado' && t.status !== 'cancelado')
                                .slice(0, 40)
                                .map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {String(t.data || '').slice(0, 10)} • {t.descricao?.slice(0, 28)} ({formatarCentavosBRL(reaisParaCentavos(t.valorLiquido ?? t.valor))})
                                  </option>
                                ))}
                            </select>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!selecaoManualPorItem[item.id]}
                              onClick={() =>
                                void onConciliarItem({
                                  extratoItemId: item.id,
                                  transacaoId: selecaoManualPorItem[item.id],
                                  valorAlocadoCentavos: item.valorCentavos,
                                  tipoVinculo: 'manual',
                                })
                              }
                              className="h-7 text-[10px] gap-1"
                            >
                              <Link2 className="h-3 w-3" /> Vincular
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Histórico de Conciliações e Ajustes Auditados */}
          {(historicoConciliacoes.length > 0 || historicoAjustes.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold flex items-center gap-1 text-muted-foreground">
                  <History className="h-3.5 w-3.5" /> Últimas Conciliações ({historicoConciliacoes.length})
                </p>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {historicoConciliacoes.slice(0, 5).map((c) => (
                    <div key={c.id} className="text-[11px] p-1.5 rounded border bg-muted/20 flex justify-between">
                      <span>{new Date(c.dataReferencia).toLocaleDateString('pt-BR')}</span>
                      <span className="font-semibold">{formatarCentavosBRL(c.saldoRealInformadoCentavos)}</span>
                      <Badge variant="outline" className="text-[9px] py-0">
                        {c.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold flex items-center gap-1 text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5" /> Auditoria de Ajustes ({historicoAjustes.length})
                </p>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {historicoAjustes.slice(0, 5).map((a) => (
                    <div key={a.id} className="text-[11px] p-1.5 rounded border bg-muted/20 space-y-0.5">
                      <div className="flex justify-between font-semibold">
                        <span>{formatarCentavosBRL(a.valorAjusteCentavos)}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(a.dataAjuste).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground truncate">{a.motivo}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="pt-2 border-t">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} className="text-xs">
            Fechar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={salvando || !temSaldoRealInformado}
            onClick={() => void handleSalvarConciliacao()}
            className="text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {querRegistrarAjuste && diferencaCent !== 0 ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {salvando
              ? 'Registrando...'
              : diferencaCent === 0
              ? 'Confirmar Conta Conciliada'
              : querRegistrarAjuste
              ? 'Conciliar com Ajuste Auditado'
              : 'Salvar Divergência em Andamento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
