import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CreditCard,
  QrCode,
  FileText,
  Banknote,
  Handshake,
  Building2,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Calendar,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { formatMoney } from '@/utils/exportCsv';
import { useMaquinasCartao, calcularTaxaCartao } from '@/hooks/useMaquinasCartao';
import {
  type PropostaComercialCanonica,
  type FormaPagamentoComposicao,
  type MeioPagamentoCanonico,
  type FinalidadePagamento,
  type SituacaoPagamentoCanonico,
  type FrequenciaParcelas,
  type ModeloRapidoId,
  MODELOS_RAPIDOS_PAGAMENTO,
  LABELS_MEIO_PAGAMENTO,
  LABELS_FINALIDADE,
  LABELS_SITUACAO,
  SITUACOES_POR_MEIO,
  reaisParaCentavos,
  centavosParaReais,
  formatarCentavos,
  criarFormaPagamento,
  gerarParcelasForma,
  recalcularPropostaComercial,
  aplicarModeloRapido,
  calcularSaldoNaoDistribuidoCentavos,
  validarPropostaComercial,
  distribuirParcelasCentavos,
  resumirDistribuicaoParcelas,
  isMeioCartao,
  isMeioComCronogramaParcelas,
  obterSituacaoPadraoPorMeio,
  obterHojeIso,
  somarDiasCorridosIso,
  isFormaPagamentoProtegida,
  obterFormaSaldoId,
  redistribuirSaldoAutomatico,
  atualizarTituloAutomaticoSeElegivel,
} from '@/utils/composicaoFinanceira';
import { CampoMoedaBRL } from './CampoMoedaBRL';
import { SimulacaoFinanceiraInterna } from './SimulacaoFinanceiraInterna';

interface ConstrutorPagamentoUniversalProps {
  proposta: PropostaComercialCanonica;
  onChange: (propostaAtualizada: PropostaComercialCanonica) => void;
  /** Valor final oficial do orçamento (Fonte Única de Verdade) em centavos */
  valorBaseOrcamentoCentavos?: number;
  mostrarModelosRapidos?: boolean;
  mostrarSimulacaoInterna?: boolean;
  compacto?: boolean;
  somenteLeitura?: boolean;
}

const MEIOS_DISPONIVEIS: Array<{
  meio: MeioPagamentoCanonico;
  label: string;
  icon: React.ReactNode;
}> = [
  { meio: 'pix', label: 'PIX', icon: <QrCode className="h-3.5 w-3.5" /> },
  { meio: 'pix_parcelado', label: 'PIX Parcelado', icon: <QrCode className="h-3.5 w-3.5" /> },
  { meio: 'cartao_credito', label: 'Cartão de Crédito (até 24x)', icon: <CreditCard className="h-3.5 w-3.5" /> },
  { meio: 'boleto_parcelado', label: 'Boleto Parcelado', icon: <FileText className="h-3.5 w-3.5" /> },
  { meio: 'dinheiro', label: 'Dinheiro', icon: <Banknote className="h-3.5 w-3.5" /> },
  { meio: 'parceria', label: 'Parceria', icon: <Handshake className="h-3.5 w-3.5" /> },
  { meio: 'financiamento_capim', label: 'Financiamento Capim', icon: <Building2 className="h-3.5 w-3.5" /> },
];

const ATALHOS_PERCENTUAIS = [10, 20, 30, 50, 70, 100];

export const ConstrutorPagamentoUniversal: React.FC<ConstrutorPagamentoUniversalProps> = ({
  proposta,
  onChange,
  valorBaseOrcamentoCentavos,
  mostrarModelosRapidos = true,
  mostrarSimulacaoInterna = true,
  compacto = false,
  somenteLeitura = false,
}) => {
  const { operadorasAtivas, operadoraPadrao } = useMaquinasCartao();
  const [cronogramaAberto, setCronogramaAberto] = useState<Record<string, boolean>>({});
  const bloqueado = somenteLeitura || Boolean(proposta.aprovada);

  const validacao = useMemo(
    () =>
      validarPropostaComercial(proposta, {
        valorFinalOrcamentoCentavos: valorBaseOrcamentoCentavos,
        exigirConfirmacaoDescontoElevado: true,
        ignorarDivergenciaBaseSeAprovada: true,
      }),
    [proposta, valorBaseOrcamentoCentavos]
  );
  const saldoNaoDistribuido = useMemo(() => calcularSaldoNaoDistribuidoCentavos(proposta), [proposta]);
  const formaSaldoAtualId = useMemo(() => obterFormaSaldoId(proposta), [proposta]);

  const atualizarFormas = (
    novasFormas: FormaPagamentoComposicao[],
    opcoes?: {
      formaAlteradaId?: string | null;
      formaSaldoIdOverride?: string | null;
      redistribuir?: boolean;
    }
  ) => {
    if (bloqueado) return;
    const baseAtualizada: PropostaComercialCanonica = {
      ...proposta,
      formaSaldoId:
        opcoes?.formaSaldoIdOverride !== undefined
          ? opcoes.formaSaldoIdOverride
          : proposta.formaSaldoId,
      formas: novasFormas,
    };
    if (opcoes?.redistribuir !== false) {
      onChange(
        redistribuirSaldoAutomatico(baseAtualizada, {
          formaAlteradaId: opcoes?.formaAlteradaId ?? null,
        })
      );
    } else {
      onChange(atualizarTituloAutomaticoSeElegivel(recalcularPropostaComercial(baseAtualizada)));
    }
  };

  const handleDefinirFormaSaldo = (formaId: string) => {
    if (bloqueado) return;
    onChange(
      redistribuirSaldoAutomatico({
        ...proposta,
        formaSaldoId: formaId,
      })
    );
  };

  const handleAplicarModeloRapido = (modeloId: ModeloRapidoId) => {
    if (bloqueado) return;
    const baseOficial =
      valorBaseOrcamentoCentavos !== undefined ? valorBaseOrcamentoCentavos : proposta.valorBaseCentavos;
    const nova = aplicarModeloRapido(modeloId, baseOficial);
    const ultimaEditavel = [...nova.formas].reverse().find((f) => !isFormaPagamentoProtegida(f));
    const atualizada: PropostaComercialCanonica = recalcularPropostaComercial({
      ...proposta,
      valorBaseCentavos: nova.valorBaseCentavos,
      descontoCentavos: nova.descontoCentavos,
      acrescimoCentavos: nova.acrescimoCentavos,
      valorFinalCentavos: nova.valorFinalCentavos,
      descontoElevadoConfirmado: false,
      descontoElevadoConfirmadoEm: null,
      descontoElevadoConfirmadoPor: null,
      descontoElevadoConfirmadoPorEmail: null,
      descontoElevadoValorOriginalCentavos: null,
      descontoElevadoValorNegociadoCentavos: null,
      descontoElevadoPercentual: null,
      formaSaldoId: ultimaEditavel?.id || null,
      modeloRapidoOrigem: modeloId,
      formas: nova.formas,
    });
    onChange(atualizarTituloAutomaticoSeElegivel(atualizada));
  };

  const handleAdicionarForma = (meioInicial: MeioPagamentoCanonico = 'pix') => {
    if (bloqueado) return;
    const valorSugerido = saldoNaoDistribuido > 0 ? saldoNaoDistribuido : 0;
    const nova = criarFormaPagamento({
      meio: meioInicial,
      valorCentavos: valorSugerido,
      dataPrevista: obterHojeIso(),
      _interno:
        isMeioCartao(meioInicial) && operadoraPadrao
          ? { operadoraId: operadoraPadrao.id, operadoraNome: operadoraPadrao.nome }
          : null,
    });
    // A nova última forma passa a ser a absorvedora automática do saldo restante por padrão
    atualizarFormas([...proposta.formas, nova], {
      formaSaldoIdOverride: nova.id,
      redistribuir: true,
    });
  };

  const handleRemoverForma = (formaId: string) => {
    if (bloqueado || proposta.formas.length <= 1) return;
    const alvo = proposta.formas.find((f) => f.id === formaId);
    if (alvo && isFormaPagamentoProtegida(alvo)) return;
    const restantes = proposta.formas.filter((f) => f.id !== formaId);
    const novoSaldoId =
      proposta.formaSaldoId === formaId
        ? [...restantes].reverse().find((f) => !isFormaPagamentoProtegida(f))?.id || null
        : proposta.formaSaldoId;
    atualizarFormas(restantes, {
      formaSaldoIdOverride: novoSaldoId,
      redistribuir: true,
    });
  };

  const handleDistribuirSaldoRestante = () => {
    if (bloqueado || proposta.formas.length === 0) return;
    onChange(redistribuirSaldoAutomatico(proposta));
  };

  const handleAtualizarForma = (formaId: string, patch: Partial<FormaPagamentoComposicao>, regenerarParcelas = false) => {
    const novas = proposta.formas.map((f) => {
      if (f.id !== formaId) return f;

      let meioFinal = patch.meio ?? f.meio;
      let situacaoFinal = patch.situacao ?? f.situacao;
      let quantidadeFinal = patch.quantidadeParcelas ?? f.quantidadeParcelas;

      if (patch.meio && patch.meio !== f.meio) {
        situacaoFinal = obterSituacaoPadraoPorMeio(patch.meio);
        if (patch.meio === 'pix' || patch.meio === 'dinheiro' || patch.meio === 'parceria' || patch.meio === 'cartao_debito') {
          quantidadeFinal = 1;
        } else if (patch.meio === 'pix_parcelado' || patch.meio === 'boleto_parcelado') {
          quantidadeFinal = Math.max(2, quantidadeFinal);
        } else if (patch.meio === 'cartao_credito') {
          quantidadeFinal = Math.min(24, Math.max(1, quantidadeFinal));
        }
      }

      if (!SITUACOES_POR_MEIO[meioFinal].includes(situacaoFinal)) {
        situacaoFinal = obterSituacaoPadraoPorMeio(meioFinal);
      }

      const atualizada: FormaPagamentoComposicao = {
        ...f,
        ...patch,
        meio: meioFinal,
        situacao: situacaoFinal,
        quantidadeParcelas: quantidadeFinal,
        valor: centavosParaReais(patch.valorCentavos ?? f.valorCentavos),
        transacaoConfirmada: isMeioCartao(meioFinal)
          ? Boolean(
              situacaoFinal === 'autorizado' ||
                situacaoFinal === 'liquidado_operadora' ||
                (patch.transacaoConfirmada ?? f.transacaoConfirmada)
            )
          : undefined,
      };

      if (
        regenerarParcelas ||
        patch.meio !== undefined ||
        patch.valorCentavos !== undefined ||
        patch.quantidadeParcelas !== undefined ||
        patch.dataPrevista !== undefined ||
        patch.frequencia !== undefined ||
        patch.prazoTipo !== undefined ||
        patch.prazoDiasCorridos !== undefined
      ) {
        atualizada.parcelas = gerarParcelasForma(atualizada);
      } else if (patch.situacao !== undefined && !isMeioComCronogramaParcelas(meioFinal)) {
        atualizada.parcelas = (atualizada.parcelas || []).map((p) => ({
          ...p,
          situacao: situacaoFinal,
          valorRecebidoCentavos: patch.valorRecebidoCentavos ?? p.valorRecebidoCentavos,
        }));
      }

      return atualizada;
    });

    const alterouValor = patch.valorCentavos !== undefined;
    atualizarFormas(novas, {
      formaAlteradaId: alterouValor ? formaId : null,
      redistribuir: alterouValor,
    });
  };

  const handleAplicarPercentualForma = (formaId: string, percentual: number) => {
    const novoValorCent = Math.round((proposta.valorFinalCentavos * percentual) / 100);
    handleAtualizarForma(formaId, { valorCentavos: novoValorCent }, true);
  };

  const handleCobrirSaldoForma = (formaId: string) => {
    const atual = proposta.formas.find((f) => f.id === formaId);
    if (!atual) return;
    const somaOutras = proposta.formas
      .filter((f) => f.id !== formaId)
      .reduce((acc, f) => acc + f.valorCentavos, 0);
    const restante = Math.max(0, proposta.valorFinalCentavos - somaOutras);
    handleAtualizarForma(formaId, { valorCentavos: restante }, true);
  };

  const handleEditarParcela = (
    formaId: string,
    parcelaIndex: number,
    patch: { dataVencimento?: string; valorCentavos?: number; situacao?: SituacaoPagamentoCanonico; valorRecebidoCentavos?: number }
  ) => {
    const novas = proposta.formas.map((f) => {
      if (f.id !== formaId) return f;
      const novasParcelas = f.parcelas.map((p, idx) => {
        if (idx !== parcelaIndex) return p;
        const vCent = patch.valorCentavos !== undefined ? Math.max(0, Math.round(patch.valorCentavos)) : p.valorCentavos;
        return {
          ...p,
          ...patch,
          valorCentavos: vCent,
          valor: centavosParaReais(vCent),
        };
      });
      return {
        ...f,
        parcelas: novasParcelas,
      };
    });
    onChange({
      ...proposta,
      formas: novas,
    });
  };

  return (
    <div className="space-y-3">
      {/* 1. Modelos Rápidos (apenas preenchem o construtor universal) */}
      {mostrarModelosRapidos && !bloqueado && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Modelos rápidos (100% editáveis abaixo)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MODELOS_RAPIDOS_PAGAMENTO.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleAplicarModeloRapido(m.id)}
                className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition-all ${
                  proposta.modeloRapidoOrigem === m.id
                    ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                    : 'bg-background border-border hover:border-primary/60 text-foreground'
                }`}
                title={m.descricaoCurta}
              >
                {m.nome}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2. Indicador de Balanço / Saldo não distribuído */}
      <div
        className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
          validacao.valido && saldoNaoDistribuido === 0
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
            : 'bg-amber-500/10 border-amber-500/40 text-amber-900 dark:text-amber-300'
        }`}
      >
        <div className="flex items-center gap-2">
          {validacao.valido && saldoNaoDistribuido === 0 ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
          )}
          <span>
            Negociado: <strong>{formatarCentavos(proposta.valorFinalCentavos)}</strong> • Distribuído:{' '}
            <strong>{formatarCentavos(validacao.somaFormasCentavos)}</strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-bold">
          {validacao.valido && saldoNaoDistribuido === 0 ? (
            <span className="text-emerald-700 dark:text-emerald-400">Composição fechada exata</span>
          ) : saldoNaoDistribuido > 0 ? (
            <>
              <span className="text-amber-700 dark:text-amber-300">
                Saldo não distribuído: {formatarCentavos(saldoNaoDistribuido)}
              </span>
              {!bloqueado && (
                <button
                  type="button"
                  onClick={handleDistribuirSaldoRestante}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-md border border-primary/50 bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                >
                  Distribuir saldo restante
                </button>
              )}
            </>
          ) : saldoNaoDistribuido < 0 ? (
            <>
              <span className="text-rose-600 dark:text-rose-400">
                Excedente: {formatarCentavos(Math.abs(saldoNaoDistribuido))}
              </span>
              {!bloqueado && (
                <button
                  type="button"
                  onClick={handleDistribuirSaldoRestante}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-md border border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition-colors"
                >
                  Ajustar saldo
                </button>
              )}
            </>
          ) : (
            <span className="text-rose-600 dark:text-rose-400">
              Pendência de validação financeira
            </span>
          )}
        </div>
      </div>

      {/* 3. Lista de Formas de Pagamento (Cards Compactos com Campos Dinâmicos) */}
      <div className="space-y-2.5">
        {proposta.formas.map((forma, idx) => {
          const opId = forma._interno?.operadoraId || operadoraPadrao?.id || 'infinitepay';
          const opAtual = operadorasAtivas.find((o) => o.id === opId) || operadoraPadrao;
          const taxaCalc = isMeioCartao(forma.meio)
            ? calcularTaxaCartao(opAtual, forma.quantidadeParcelas, forma.valor, forma.meio === 'cartao_debito')
            : null;
          const distParcelas = distribuirParcelasCentavos(forma.valorCentavos, forma.quantidadeParcelas);
          const resumoDist = resumirDistribuicaoParcelas(distParcelas);
          const isCronoAberto = Boolean(cronogramaAberto[forma.id]);

          return (
            <div
              key={forma.id}
              className="rounded-xl border border-border/90 bg-card p-3 space-y-3 shadow-xs"
            >
              {/* Cabeçalho do Card da Forma */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                  <Badge variant="secondary" className="text-[10px] font-bold">
                    #{idx + 1}
                  </Badge>
                  <select
                    value={forma.meio}
                    onChange={(e) =>
                      handleAtualizarForma(forma.id, { meio: e.target.value as MeioPagamentoCanonico }, true)
                    }
                    className="h-8 px-2.5 text-xs font-bold rounded-md bg-background border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {MEIOS_DISPONIVEIS.map((m) => (
                      <option key={m.meio} value={m.meio}>
                        {m.label}
                      </option>
                    ))}
                  </select>

                  {/* Finalidade ESTRITAMENTE OPCIONAL */}
                  <select
                    value={forma.finalidade || ''}
                    disabled={bloqueado}
                    onChange={(e) =>
                      handleAtualizarForma(forma.id, {
                        finalidade: (e.target.value || null) as FinalidadePagamento | null,
                      })
                    }
                    className="h-8 px-2 text-[11px] rounded-md bg-muted/40 border border-border/70 text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    title="Identificação opcional de finalidade"
                  >
                    <option value="">Sem finalidade</option>
                    {(Object.keys(LABELS_FINALIDADE) as FinalidadePagamento[]).map((k) => (
                      <option key={k} value={k}>
                        {LABELS_FINALIDADE[k]}
                      </option>
                    ))}
                  </select>

                  {isFormaPagamentoProtegida(forma) ? (
                    <Badge variant="outline" className="text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      Protegido (recebido/autorizado)
                    </Badge>
                  ) : proposta.formas.length > 1 && formaSaldoAtualId === forma.id ? (
                    <Badge variant="outline" className="text-[10px] border-primary/40 bg-primary/10 text-primary font-semibold">
                      Saldo automático
                    </Badge>
                  ) : proposta.formas.length > 1 && !bloqueado ? (
                    <button
                      type="button"
                      onClick={() => handleDefinirFormaSaldo(forma.id)}
                      className="text-[10px] font-medium px-2 py-0.5 rounded-full border border-border bg-muted/40 text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors"
                      title="Definir esta forma para absorver automaticamente o saldo restante"
                    >
                      Assumir saldo
                    </button>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black text-primary">
                    {formatarCentavos(forma.valorCentavos)}
                  </span>
                  {proposta.formas.length > 1 && !bloqueado && !isFormaPagamentoProtegida(forma) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoverForma(forma.id)}
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      title="Remover esta forma de pagamento"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Linha de Valor + Atalhos Percentuais + Cobrir Saldo */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4 space-y-1">
                    <Label className="text-[11px] font-semibold">
                      {forma.meio === 'parceria'
                        ? 'Valor compensado (R$)'
                        : forma.meio === 'financiamento_capim'
                          ? 'Valor financiado (R$)'
                          : 'Valor (R$)'}
                    </Label>
                    <CampoMoedaBRL
                      valueCentavos={forma.valorCentavos}
                      onChangeCentavos={(centavos) =>
                        handleAtualizarForma(forma.id, { valorCentavos: centavos }, true)
                      }
                      disabled={bloqueado || isFormaPagamentoProtegida(forma)}
                      className="h-8 text-xs font-bold"
                    />
                  </div>

                  <div className="sm:col-span-8 flex flex-wrap items-center gap-1">
                    {ATALHOS_PERCENTUAIS.map((perc) => (
                      <button
                        key={perc}
                        type="button"
                        onClick={() => handleAplicarPercentualForma(forma.id, perc)}
                        className="text-[10px] font-semibold px-2 py-1 rounded-md border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/50 transition-colors"
                      >
                        {perc}%
                      </button>
                    ))}
                    {saldoNaoDistribuido !== 0 && (
                      <button
                        type="button"
                        onClick={() => handleCobrirSaldoForma(forma.id)}
                        className="text-[10px] font-bold px-2 py-1 rounded-md border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        Cobrir saldo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* CAMPOS DINÂMICOS POR MEIO SELECIONADO (REQ 4) */}
              {/* A. PIX ou DINHEIRO */}
              {(forma.meio === 'pix' || forma.meio === 'dinheiro') && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Data prevista / vencimento</Label>
                    <Input
                      type="date"
                      value={forma.dataPrevista || ''}
                      onChange={(e) =>
                        handleAtualizarForma(
                          forma.id,
                          { dataPrevista: e.target.value || null, prazoTipo: 'data_fixa', prazoDiasCorridos: null },
                          true
                        )
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Ou prazo em dias corridos</Label>
                    <Input
                      type="number"
                      min="0"
                      placeholder="Ex: 30 dias"
                      value={forma.prazoDiasCorridos ?? ''}
                      onChange={(e) => {
                        const dias = e.target.value ? Math.max(0, parseInt(e.target.value, 10)) : null;
                        handleAtualizarForma(
                          forma.id,
                          {
                            prazoTipo: dias ? 'dias_corridos' : 'data_fixa',
                            prazoDiasCorridos: dias,
                            dataPrevista: dias ? somarDiasCorridosIso(obterHojeIso(), dias) : forma.dataPrevista,
                          },
                          true
                        );
                      }}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Situação</Label>
                    <select
                      value={forma.situacao}
                      onChange={(e) =>
                        handleAtualizarForma(forma.id, { situacao: e.target.value as SituacaoPagamentoCanonico })
                      }
                      className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                    >
                      {SITUACOES_POR_MEIO[forma.meio].map((s) => (
                        <option key={s} value={s}>
                          {LABELS_SITUACAO[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  {forma.situacao === 'recebido_parcialmente' && (
                    <div className="sm:col-span-3 space-y-1">
                      <Label className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        Valor já recebido (R$)
                      </Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={centavosParaReais(forma.valorRecebidoCentavos || 0) || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, {
                            valorRecebidoCentavos: reaisParaCentavos(e.target.value),
                          })
                        }
                        className="h-8 text-xs max-w-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* B. CARTÃO DE CRÉDITO (1 a 24x) */}
              {isMeioCartao(forma.meio) && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Parcelas (1 a 24x)</Label>
                      <select
                        value={forma.quantidadeParcelas}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { quantidadeParcelas: Math.max(1, Math.min(24, Number(e.target.value))) },
                            true
                          )
                        }
                        className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                      >
                        {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}x {n === 1 ? '(à vista)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Situação da transação</Label>
                      <select
                        value={forma.situacao}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, {
                            situacao: e.target.value as SituacaoPagamentoCanonico,
                            transacaoConfirmada:
                              e.target.value === 'autorizado' || e.target.value === 'liquidado_operadora',
                          })
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {SITUACOES_POR_MEIO[forma.meio].map((s) => (
                          <option key={s} value={s}>
                            {LABELS_SITUACAO[s]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Data prevista/efetiva</Label>
                      <Input
                        type="date"
                        value={forma.dataPrevista || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { dataPrevista: e.target.value || null })
                        }
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Previsão de liquidação</Label>
                      <Input
                        type="date"
                        value={forma.previsaoLiquidacao || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { previsaoLiquidacao: e.target.value || null })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>

                  {/* Resumo exato das parcelas + seletor interno de operadora */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center p-2 rounded-lg bg-muted/35 border border-border/60 text-[11px]">
                    <div>
                      <span className="text-muted-foreground">Parcelamento: </span>
                      <strong className="text-foreground">{resumoDist}</strong>
                      <span className="text-muted-foreground block text-[10px]">
                        Vencimentos conforme a fatura do cartão
                      </span>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2">
                      <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold">
                        Operadora (interno):
                      </span>
                      <select
                        value={opId}
                        onChange={(e) => {
                          const opSel = operadorasAtivas.find((o) => o.id === e.target.value);
                          const c = calcularTaxaCartao(
                            opSel,
                            forma.quantidadeParcelas,
                            forma.valor,
                            forma.meio === 'cartao_debito'
                          );
                          handleAtualizarForma(forma.id, {
                            _interno: {
                              operadoraId: e.target.value,
                              operadoraNome: opSel?.nome || e.target.value,
                              taxaEstimadaPercentual: c.taxaPercentual,
                              taxaEstimadaCentavos: reaisParaCentavos(c.taxaValor),
                              valorLiquidoEstimadoCentavos: reaisParaCentavos(c.valorLiquido),
                            },
                          });
                        }}
                        className="h-7 px-2 text-[11px] rounded-md bg-background border border-amber-500/40"
                      >
                        {operadorasAtivas.map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.nome} {taxaCalc ? `(${calcularTaxaCartao(op, forma.quantidadeParcelas, forma.valor, forma.meio === 'cartao_debito').taxaPercentual}%)` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* C. PIX PARCELADO OU BOLETO PARCELADO */}
              {isMeioComCronogramaParcelas(forma.meio) && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Qtd. parcelas</Label>
                      <Input
                        type="number"
                        min="1"
                        max="36"
                        value={forma.quantidadeParcelas}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { quantidadeParcelas: Math.max(1, Math.min(36, parseInt(e.target.value || '1', 10))) },
                            true
                          )
                        }
                        className="h-8 text-xs font-bold"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">1º vencimento</Label>
                      <Input
                        type="date"
                        value={forma.dataPrevista || ''}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            {
                              dataPrevista: e.target.value || null,
                              diaVencimento: e.target.value ? Number(e.target.value.split('-')[2]) : null,
                            },
                            true
                          )
                        }
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Frequência</Label>
                      <select
                        value={forma.frequencia || 'mensal'}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { frequencia: e.target.value as FrequenciaParcelas, prazoTipo: 'mensal' },
                            true
                          )
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        <option value="mensal">Mensal</option>
                        <option value="quinzenal">Quinzenal</option>
                        <option value="semanal">Semanal</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Situação padrão</Label>
                      <select
                        value={forma.situacao}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { situacao: e.target.value as SituacaoPagamentoCanonico },
                            true
                          )
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {SITUACOES_POR_MEIO[forma.meio].map((s) => (
                          <option key={s} value={s}>
                            {LABELS_SITUACAO[s]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Cronograma editável individual */}
                  <div className="rounded-lg border border-border/70 bg-muted/20 overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        setCronogramaAberto((prev) => ({ ...prev, [forma.id]: !prev[forma.id] }))
                      }
                      className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-semibold hover:bg-muted/40 transition-colors"
                    >
                      <span className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-primary" />
                        Cronograma editável ({resumoDist})
                      </span>
                      {isCronoAberto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>

                    {isCronoAberto && (
                      <div className="p-2 border-t border-border/60 space-y-1.5 max-h-56 overflow-y-auto">
                        {forma.parcelas.map((parc, pIdx) => (
                          <div
                            key={parc.id}
                            className="grid grid-cols-12 gap-1.5 items-center text-[11px] bg-background p-1.5 rounded-md border border-border/60"
                          >
                            <span className="col-span-2 font-bold text-muted-foreground">
                              {parc.numero}/{parc.totalParcelas}
                            </span>
                            <Input
                              type="date"
                              value={parc.dataVencimento || ''}
                              onChange={(e) =>
                                handleEditarParcela(forma.id, pIdx, { dataVencimento: e.target.value })
                              }
                              className="col-span-4 h-7 text-[11px] px-1.5"
                            />
                            <CampoMoedaBRL
                              valueCentavos={parc.valorCentavos}
                              onChangeCentavos={(centavos) =>
                                handleEditarParcela(forma.id, pIdx, {
                                  valorCentavos: centavos,
                                })
                              }
                              mostrarPrefixo={false}
                              disabled={bloqueado}
                              className="col-span-3 h-7 text-[11px] px-1.5 font-semibold"
                            />
                            <select
                              value={parc.situacao}
                              onChange={(e) =>
                                handleEditarParcela(forma.id, pIdx, {
                                  situacao: e.target.value as SituacaoPagamentoCanonico,
                                })
                              }
                              className="col-span-3 h-7 text-[10px] px-1 rounded-md bg-background border border-border"
                            >
                              {SITUACOES_POR_MEIO[forma.meio].map((s) => (
                                <option key={s} value={s}>
                                  {LABELS_SITUACAO[s]}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* D. PARCERIA */}
              {forma.meio === 'parceria' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Identificação do parceiro</Label>
                      <Input
                        placeholder="Ex: Nome / Instagram / Empresa"
                        value={forma.parceiroIdentificacao || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { parceiroIdentificacao: e.target.value })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Prazo de cumprimento</Label>
                      <Input
                        type="date"
                        value={forma.prazoCumprimento || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { prazoCumprimento: e.target.value || null })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Situação da parceria</Label>
                      <select
                        value={forma.situacao}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { situacao: e.target.value as SituacaoPagamentoCanonico })
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {SITUACOES_POR_MEIO.parceria.map((s) => (
                          <option key={s} value={s}>
                            {LABELS_SITUACAO[s]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Descrição do acordo</Label>
                    <Input
                      placeholder="Ex: Divulgação em redes sociais / permuta acordada"
                      value={forma.descricaoAcordo || ''}
                      onChange={(e) =>
                        handleAtualizarForma(forma.id, { descricaoAcordo: e.target.value })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <p className="text-[10px] text-purple-700 dark:text-purple-300 bg-purple-500/10 border border-purple-500/20 rounded-md px-2.5 py-1">
                    Compensação por parceria: não é contabilizada como recebimento em dinheiro no caixa.
                  </p>
                </div>
              )}

              {/* E. FINANCIAMENTO CAPIM */}
              {forma.meio === 'financiamento_capim' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Situação da aprovação</Label>
                      <select
                        value={forma.situacao}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { situacao: e.target.value as SituacaoPagamentoCanonico })
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {SITUACOES_POR_MEIO.financiamento_capim.map((s) => (
                          <option key={s} value={s}>
                            {LABELS_SITUACAO[s]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Parcelas (se conhecidas)</Label>
                      <Input
                        type="number"
                        min="1"
                        max="36"
                        value={forma.quantidadeParcelas || ''}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { quantidadeParcelas: Math.max(1, parseInt(e.target.value || '1', 10)) },
                            true
                          )
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Previsão de repasse</Label>
                      <Input
                        type="date"
                        value={forma.previsaoRepasse || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { previsaoRepasse: e.target.value || null })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Condições contratadas</Label>
                      <Input
                        placeholder="Ex: Contrato Capim aprovado com repasse D+3"
                        value={forma.condicoesContratadas || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { condicoesContratadas: e.target.value })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    {forma.situacao === 'repasse_recebido' && (
                      <div className="space-y-1">
                        <Label className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          Repasse efetivamente recebido (R$)
                        </Label>
                        <CampoMoedaBRL
                          valueCentavos={forma.repasseRecebidoCentavos ?? forma.valorCentavos}
                          onChangeCentavos={(centavos) =>
                            handleAtualizarForma(forma.id, {
                              repasseRecebidoCentavos: centavos,
                            })
                          }
                          disabled={bloqueado}
                          className="h-8 text-xs"
                        />
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-blue-700 dark:text-blue-300 bg-blue-500/10 border border-blue-500/20 rounded-md px-2.5 py-1">
                    Financiamento aprovado/formalizado representa valor a receber da financeira — somente "Repasse recebido" contabiliza como dinheiro em caixa.
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 4. Botão Adicionar Forma de Pagamento */}
      {!bloqueado && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleAdicionarForma(saldoNaoDistribuido > 0 ? 'pix' : 'cartao_credito')}
            className="text-xs font-semibold gap-1.5 border-dashed border-primary/50 text-primary hover:bg-primary/5"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar Forma de Pagamento
            {saldoNaoDistribuido > 0 && (
              <span className="text-[10px] opacity-80">
                (assume saldo: {formatarCentavos(saldoNaoDistribuido)})
              </span>
            )}
          </Button>

          {!compacto && (
            <span className="text-[11px] text-muted-foreground">
              {proposta.formas.length} {proposta.formas.length === 1 ? 'forma configurada' : 'formas configuradas'}
            </span>
          )}
        </div>
      )}

      {/* 5. Erros de validação em tempo real */}
      {!validacao.valido && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 space-y-1 text-xs text-rose-700 dark:text-rose-300">
          {validacao.erros.map((err, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* 6. Observações adicionais (sem alterar valores oficiais) */}
      {!compacto && (
        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground">
            Observações comerciais adicionais (opcional — não altera valores oficiais)
          </Label>
          <Input
            placeholder="Ex: Condição válida para fechamento na avaliação"
            value={proposta.observacoesAdicionais || ''}
            onChange={(e) => onChange({ ...proposta, observacoesAdicionais: e.target.value })}
            className="h-8 text-xs"
          />
        </div>
      )}

      {/* 7. Seção recolhível: Simulação Financeira Interna (Req 12) */}
      {mostrarSimulacaoInterna && <SimulacaoFinanceiraInterna proposta={proposta} />}
    </div>
  );
};

export default ConstrutorPagamentoUniversal;
