import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Star,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Copy,
  ChevronDown,
  ChevronUp,
  Sparkles,
  SlidersHorizontal,
  Lock,
  RefreshCw,
  Check,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  type PropostaComercialCanonica,
  aplicarModeloRapido,
  recalcularPropostaComercial,
  validarPropostaComercial,
  gerarDescricaoEstruturadaProposta,
  gerarTituloAutomaticoProposta,
  detectarInconsistenciaTituloMeios,
  confirmarDescontoElevadoProposta,
  invalidarConfirmacaoDescontoElevado,
  gerarIdEstavel,
  formatarCentavos,
  avaliarDescontoElevado,
  aplicarDescontoOuAcrescimoProposta,
  ajustarValorFinalProposta,
  sincronizarPropostaComValorOrcamento,
  calcularPercentualPorValorCentavos,
  calcularValorCentavosPorPercentual,
} from '@/utils/composicaoFinanceira';
import { useAuth } from '@/context/AuthContext';
import { CampoMoedaBRL } from './CampoMoedaBRL';
import { CampoPercentualBR } from './CampoPercentualBR';
import { ConstrutorPagamentoUniversal } from './ConstrutorPagamentoUniversal';

interface EditorPropostasComerciaisProps {
  /** Valor final oficial do orçamento (Subtotal - Desconto geral) em centavos */
  valorBaseCentavos: number;
  propostas: PropostaComercialCanonica[];
  propostaPadraoId?: string | null;
  propostaAprovadaId?: string | null;
  somenteLeitura?: boolean;
  onChange: (dados: {
    propostas: PropostaComercialCanonica[];
    propostaPadraoId: string | null;
  }) => void;
  onGerarTrioSugerido?: () => void;
}

/**
 * Gerenciador compacto de múltiplas propostas comerciais (Fonte Única de Verdade).
 * - Toda proposta herda automaticamente o valor final do orçamento.
 * - Desconto e acréscimo iniciam em R$ 0,00.
 * - Valor final é calculado automaticamente (Valor do orçamento - Desconto + Acréscimo).
 * - Botão "Ajustar valor" recalcula automaticamente o desconto ou acréscimo correspondente.
 * - Desconto elevado (>= 30%) exige confirmação explícita antes de salvar/publicar.
 */
export const EditorPropostasComerciais: React.FC<EditorPropostasComerciaisProps> = ({
  valorBaseCentavos,
  propostas,
  propostaPadraoId,
  propostaAprovadaId,
  somenteLeitura = false,
  onChange,
  onGerarTrioSugerido,
}) => {
  const { user } = useAuth();
  const [expandidaId, setExpandidaId] = useState<string | null>(propostas[0]?.id || null);
  const [ajustandoValorId, setAjustandoValorId] = useState<string | null>(null);
  const [valorAjusteTempCentavos, setValorAjusteTempCentavos] = useState<number>(0);

  const handleAtualizarProposta = (atualizada: PropostaComercialCanonica) => {
    const novas = propostas.map((p) => {
      if (p.id !== atualizada.id) return p;
      // Protege propostas anteriormente aprovadas contra alterações acidentais
      if (p.aprovada) return p;
      return recalcularPropostaComercial(atualizada);
    });
    onChange({
      propostas: novas,
      propostaPadraoId: propostaPadraoId || novas[0]?.id || null,
    });
  };

  const handleAdicionarProposta = () => {
    if (somenteLeitura) return;
    // Toda nova proposta herda automaticamente o valor final do orçamento, com desconto/acréscimo = 0
    // e a primeira forma assumindo 100% do valor, com título automático dinâmico.
    const nova = aplicarModeloRapido('pix_a_vista', valorBaseCentavos);
    nova.descontoCentavos = 0;
    nova.acrescimoCentavos = 0;
    nova.valorBaseCentavos = valorBaseCentavos;
    nova.valorFinalCentavos = valorBaseCentavos;
    nova.tituloEditadoManualmente = false;
    nova.titulo = gerarTituloAutomaticoProposta(nova, {
      prefixoOpcao: `Opção ${propostas.length + 1}: `,
    });
    const novas = [...propostas, recalcularPropostaComercial(nova)];
    onChange({
      propostas: novas,
      propostaPadraoId: propostaPadraoId || nova.id,
    });
    setExpandidaId(nova.id);
  };

  const handleDuplicarProposta = (origem: PropostaComercialCanonica) => {
    if (somenteLeitura) return;
    const novoId = gerarIdEstavel('prop');
    const copiaBase: PropostaComercialCanonica = {
      ...origem,
      id: novoId,
      titulo: `${origem.titulo} (cópia)`,
      padrao: false,
      aprovada: false,
      aprovadaEm: null,
      descontoElevadoConfirmado: false,
      descontoElevadoConfirmadoEm: null,
      formas: origem.formas.map((f) => {
        const fId = gerarIdEstavel('fp');
        return {
          ...f,
          id: fId,
          obrigacaoId: `obr_${fId}`,
          parcelas: f.parcelas.map((p, idx) => ({
            ...p,
            id: `${fId}-p${idx + 1}`,
            obrigacaoId: `obr_${fId}-p${idx + 1}`,
          })),
        };
      }),
    };
    const copia = sincronizarPropostaComValorOrcamento(copiaBase, valorBaseCentavos);
    const novas = [...propostas, copia];
    onChange({
      propostas: novas,
      propostaPadraoId: propostaPadraoId || novas[0]?.id || null,
    });
    setExpandidaId(copia.id);
  };

  const handleRemoverProposta = (id: string) => {
    if (somenteLeitura || propostas.length <= 1) return;
    const alvo = propostas.find((p) => p.id === id);
    if (alvo?.aprovada) return;
    const novas = propostas.filter((p) => p.id !== id);
    const novoPadrao = propostaPadraoId === id ? novas[0]?.id || null : propostaPadraoId || null;
    onChange({
      propostas: novas.map((p) => ({ ...p, padrao: p.id === novoPadrao })),
      propostaPadraoId: novoPadrao,
    });
    if (expandidaId === id) {
      setExpandidaId(novas[0]?.id || null);
    }
  };

  const handleDefinirPadrao = (id: string) => {
    if (somenteLeitura) return;
    onChange({
      propostas: propostas.map((p) => ({ ...p, padrao: p.id === id })),
      propostaPadraoId: id,
    });
  };

  const handleToggleRecomendada = (id: string) => {
    if (somenteLeitura) return;
    onChange({
      propostas: propostas.map((p) => (p.id === id ? { ...p, recomendada: !p.recomendada } : p)),
      propostaPadraoId: propostaPadraoId || null,
    });
  };

  const abrirAjusteValor = (prop: PropostaComercialCanonica) => {
    setAjustandoValorId(prop.id);
    setValorAjusteTempCentavos(prop.valorFinalCentavos);
  };

  const confirmarAjusteValor = (prop: PropostaComercialCanonica) => {
    const ajustada = ajustarValorFinalProposta(prop, valorAjusteTempCentavos, valorBaseCentavos);
    handleAtualizarProposta(ajustada);
    setAjustandoValorId(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
            Propostas Comerciais ({propostas.length})
          </h4>
          <p className="text-[11px] text-muted-foreground">
            Valor base herdado do orçamento: <strong className="text-foreground">{formatarCentavos(valorBaseCentavos)}</strong>. Somente a proposta aprovada gera contrato e financeiro.
          </p>
        </div>
        {!somenteLeitura && (
          <div className="flex flex-wrap items-center gap-1.5">
            {onGerarTrioSugerido && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onGerarTrioSugerido}
                className="h-7 text-[11px] gap-1"
              >
                <Sparkles className="h-3 w-3 text-primary" />
                Gerar 3 opções
              </Button>
            )}
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={handleAdicionarProposta}
              className="h-7 text-[11px] gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova proposta
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        {propostas.map((prop) => {
          const isAprovada = propostaAprovadaId === prop.id || Boolean(prop.aprovada);
          const bloqueada = somenteLeitura || isAprovada;
          const valid = validarPropostaComercial(prop, {
            valorFinalOrcamentoCentavos: valorBaseCentavos,
            exigirConfirmacaoDescontoElevado: true,
            ignorarDivergenciaBaseSeAprovada: true,
          });
          const avalDesconto = avaliarDescontoElevado(
            isAprovada ? prop.valorBaseCentavos : valorBaseCentavos,
            prop.descontoCentavos
          );
          const baseDivergente = !isAprovada && prop.valorBaseCentavos !== valorBaseCentavos;
          const isExpandida = expandidaId === prop.id;
          const isPadrao = propostaPadraoId === prop.id || Boolean(prop.padrao);
          const isAjustando = ajustandoValorId === prop.id;

          const diffAjustePreview = valorBaseCentavos - valorAjusteTempCentavos;

          return (
            <div
              key={prop.id}
              className={`rounded-xl border transition-all overflow-hidden ${
                !valid.valido
                  ? 'border-rose-500/60 bg-rose-500/[0.02]'
                  : isAprovada
                    ? 'border-emerald-500/60 bg-emerald-500/[0.03]'
                    : isPadrao
                      ? 'border-primary/50 bg-primary/[0.02]'
                      : 'border-border bg-card'
              }`}
            >
              {/* Cabeçalho compacto da proposta */}
              <div
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-muted/30 transition-colors"
                onClick={() => setExpandidaId(isExpandida ? null : prop.id)}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-xs sm:text-sm text-foreground truncate">
                      {prop.titulo}
                    </span>
                    {isAprovada && (
                      <Badge className="bg-emerald-600 text-white text-[10px] gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Aprovada
                      </Badge>
                    )}
                    {isPadrao && !isAprovada && (
                      <Badge variant="outline" className="text-[10px] border-primary/40 text-primary bg-primary/5">
                        Padrão
                      </Badge>
                    )}
                    {prop.recomendada && (
                      <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 gap-0.5">
                        <Star className="h-2.5 w-2.5 fill-current" /> Recomendada
                      </Badge>
                    )}
                    {!valid.valido && (
                      <Badge variant="destructive" className="text-[10px] gap-1">
                        <AlertCircle className="h-3 w-3" /> Divergência
                      </Badge>
                    )}
                    {avalDesconto.exigeConfirmacao && prop.descontoElevadoConfirmado && (
                      <Badge variant="outline" className="text-[10px] border-amber-500/50 text-amber-700 dark:text-amber-300 bg-amber-500/10">
                        Desconto {avalDesconto.percentualDesconto.toFixed(0)}% confirmado
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground line-clamp-1">
                    {gerarDescricaoEstruturadaProposta(prop)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <span className="text-sm font-black text-foreground block">
                      {formatarCentavos(prop.valorFinalCentavos)}
                    </span>
                    {prop.descontoCentavos > 0 && (
                      <span className="text-[10px] text-emerald-600 font-semibold block">
                        -{formatarCentavos(prop.descontoCentavos)} desc.
                      </span>
                    )}
                    {prop.acrescimoCentavos > 0 && (
                      <span className="text-[10px] text-amber-600 font-semibold block">
                        +{formatarCentavos(prop.acrescimoCentavos)} acrésc.
                      </span>
                    )}
                  </div>
                  {isExpandida ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
              </div>

              {/* Corpo expandido da proposta */}
              {isExpandida && (
                <div className="p-3.5 border-t border-border/70 space-y-3 bg-background/50">
                  {isAprovada && (
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      <span>Proposta já aprovada — valores e condições estão protegidos contra alteração.</span>
                    </div>
                  )}

                  {/* Alerta de base divergente (recuperação em 1 clique caso venha de dado antigo) */}
                  {baseDivergente && (
                    <div className="rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>
                          Valor base desta proposta ({formatarCentavos(prop.valorBaseCentavos)}) diverge do orçamento ({formatarCentavos(valorBaseCentavos)}).
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          handleAtualizarProposta(sincronizarPropostaComValorOrcamento(prop, valorBaseCentavos))
                        }
                        className="h-7 text-[11px] gap-1"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Sincronizar agora
                      </Button>
                    </div>
                  )}

                  {/* Título da proposta (atualizado automaticamente pelos meios; bloqueia contradições) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-[11px] font-semibold">
                        Título da proposta
                        {!prop.tituloEditadoManualmente && (
                          <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                            (automático conforme meios)
                          </span>
                        )}
                      </Label>
                      {!bloqueada && (prop.tituloEditadoManualmente || detectarInconsistenciaTituloMeios(prop)) && (
                        <button
                          type="button"
                          onClick={() =>
                            handleAtualizarProposta({
                              ...prop,
                              tituloEditadoManualmente: false,
                              titulo: gerarTituloAutomaticoProposta(prop),
                            })
                          }
                          className="text-[10px] text-primary hover:underline flex items-center gap-1 font-medium"
                        >
                          <RefreshCw className="h-3 w-3" /> Sincronizar título automático
                        </button>
                      )}
                    </div>
                    <Input
                      value={prop.titulo}
                      disabled={bloqueada}
                      onChange={(e) =>
                        handleAtualizarProposta({
                          ...prop,
                          titulo: e.target.value,
                          tituloEditadoManualmente: true,
                        })
                      }
                      className={`h-8 text-xs font-semibold ${
                        detectarInconsistenciaTituloMeios(prop) ? 'border-rose-500 focus-visible:ring-rose-500' : ''
                      }`}
                      placeholder="Ex: Opção 1: Cartão + PIX"
                    />
                    {detectarInconsistenciaTituloMeios(prop) && (
                      <p className="text-[10.5px] text-rose-600 dark:text-rose-400 font-medium">
                        {detectarInconsistenciaTituloMeios(prop)}
                      </p>
                    )}
                  </div>

                  {/* Hierarquia Oficial da Proposta: Base do Orçamento -> Desconto / Acréscimo -> Valor Final Calculado + Botão Ajustar Valor */}
                  <div className="rounded-xl border border-border/80 bg-muted/20 p-2.5 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-3 space-y-1">
                        <Label className="text-[10.5px] text-muted-foreground">Valor do orçamento</Label>
                        <div className="h-8 px-2.5 rounded-md border border-border/70 bg-muted/50 flex items-center justify-between text-xs font-bold text-foreground">
                          <span className="text-[10px] text-muted-foreground font-normal">Base</span>
                          <span className="tabular-nums">
                            {formatarCentavos(isAprovada ? prop.valorBaseCentavos : valorBaseCentavos)}
                          </span>
                        </div>
                      </div>

                      <div className="sm:col-span-4 space-y-1">
                        <div className="flex items-center justify-between">
                          <Label className="text-[10.5px]">Desconto da proposta (R$ / %)</Label>
                          {!bloqueada && prop.descontoCentavos > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAtualizarProposta(
                                  aplicarDescontoOuAcrescimoProposta(prop, { descontoCentavos: 0 }, valorBaseCentavos)
                                )
                              }
                              className="text-[10px] text-muted-foreground hover:text-destructive underline"
                            >
                              Zerar
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-12 gap-1.5">
                          <CampoMoedaBRL
                            valueCentavos={prop.descontoCentavos}
                            maxCentavos={valorBaseCentavos}
                            disabled={bloqueada}
                            onChangeCentavos={(descCent) =>
                              handleAtualizarProposta(
                                aplicarDescontoOuAcrescimoProposta(prop, { descontoCentavos: descCent }, valorBaseCentavos)
                              )
                            }
                            wrapperClassName="col-span-7"
                            className="h-8 text-xs"
                            data-testid="proposta-desconto-reais"
                          />
                          <CampoPercentualBR
                            valuePercentual={calcularPercentualPorValorCentavos(
                              prop.descontoCentavos,
                              isAprovada ? prop.valorBaseCentavos : valorBaseCentavos
                            )}
                            maxPercentual={100}
                            disabled={bloqueada || valorBaseCentavos <= 0}
                            onChangePercentual={(perc) => {
                              const descCent = calcularValorCentavosPorPercentual(valorBaseCentavos, perc);
                              handleAtualizarProposta(
                                aplicarDescontoOuAcrescimoProposta(prop, { descontoCentavos: descCent }, valorBaseCentavos)
                              );
                            }}
                            wrapperClassName="col-span-5"
                            className="h-8 text-xs"
                            data-testid="proposta-desconto-percentual"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <div className="flex items-center justify-between">
                          <Label className="text-[10.5px]">Acréscimo</Label>
                          {!bloqueada && prop.acrescimoCentavos > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAtualizarProposta(
                                  aplicarDescontoOuAcrescimoProposta(prop, { acrescimoCentavos: 0 }, valorBaseCentavos)
                                )
                              }
                              className="text-[10px] text-muted-foreground hover:text-destructive underline"
                            >
                              Zerar
                            </button>
                          )}
                        </div>
                        <CampoMoedaBRL
                          valueCentavos={prop.acrescimoCentavos}
                          disabled={bloqueada}
                          onChangeCentavos={(acrCent) =>
                            handleAtualizarProposta(
                              aplicarDescontoOuAcrescimoProposta(prop, { acrescimoCentavos: acrCent }, valorBaseCentavos)
                            )
                          }
                          className="h-8 text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-1">
                        <Label className="text-[10.5px] font-bold text-primary">
                          Valor final negociado (automático)
                        </Label>
                        <div className="h-8 px-2.5 rounded-md border border-primary/40 bg-primary/5 flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-black text-primary tabular-nums">
                            {formatarCentavos(prop.valorFinalCentavos)}
                          </span>
                          {!bloqueada && !isAjustando && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => abrirAjusteValor(prop)}
                              className="h-6 px-2 text-[10px] gap-1 border-primary/40 text-primary hover:bg-primary/10"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              Ajustar valor
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Painel inline do botão "Ajustar valor" — calcula automaticamente desconto ou acréscimo */}
                    {isAjustando && !bloqueada && (
                      <div className="rounded-lg border border-primary/40 bg-background p-2.5 space-y-2">
                        <div className="flex flex-wrap items-end gap-2">
                          <div className="flex-1 min-w-[160px] space-y-1">
                            <Label className="text-[11px] font-semibold text-primary">
                              Novo valor final desejado para esta proposta
                            </Label>
                            <CampoMoedaBRL
                              valueCentavos={valorAjusteTempCentavos}
                              onChangeCentavos={setValorAjusteTempCentavos}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  confirmarAjusteValor(prop);
                                } else if (e.key === 'Escape') {
                                  setAjustandoValorId(null);
                                }
                              }}
                              className="h-8 text-xs font-bold border-primary/50"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => confirmarAjusteValor(prop)}
                              className="h-8 text-xs gap-1"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Aplicar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setAjustandoValorId(null)}
                              className="h-8 text-xs gap-1"
                            >
                              <X className="h-3.5 w-3.5" />
                              Cancelar
                            </Button>
                          </div>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {diffAjustePreview > 0 ? (
                            <>
                              Será registrado <strong className="text-emerald-700 dark:text-emerald-400">desconto explícito de {formatarCentavos(diffAjustePreview)}</strong>
                              {valorBaseCentavos > 0 && ` (${((diffAjustePreview / valorBaseCentavos) * 100).toFixed(1)}%)`}.
                            </>
                          ) : diffAjustePreview < 0 ? (
                            <>
                              Será registrado <strong className="text-amber-700 dark:text-amber-300">acréscimo explícito de {formatarCentavos(Math.abs(diffAjustePreview))}</strong>.
                            </>
                          ) : (
                            <>Igual ao valor do orçamento (desconto e acréscimo zerados).</>
                          )}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Confirmação adicional obrigatória para desconto elevado (>= 30%) */}
                  {avalDesconto.exigeConfirmacao && !isAprovada && (
                    <div
                      className={`rounded-xl border p-3 space-y-2 text-xs ${
                        prop.descontoElevadoConfirmado
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                          : 'border-rose-500/60 bg-rose-500/10 text-rose-900 dark:text-rose-200'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <div className="space-y-1 flex-1">
                          <p className="font-bold">
                            Desconto elevado detectado: -{formatarCentavos(avalDesconto.descontoCentavos)} ({avalDesconto.percentualDesconto.toFixed(1)}%)
                          </p>
                          <p className="text-[11px] opacity-90">
                            O orçamento de {formatarCentavos(avalDesconto.valorBaseCentavos)} está sendo negociado por{' '}
                            <strong>{formatarCentavos(prop.valorFinalCentavos)}</strong>. Para evitar erros comerciais, confirme explicitamente este desconto antes de salvar.
                          </p>
                        </div>
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer select-none pt-1 font-semibold text-[11.5px]">
                        <input
                          type="checkbox"
                          checked={Boolean(prop.descontoElevadoConfirmado) && !valid.exigeConfirmacaoDescontoElevado}
                          disabled={bloqueada}
                          onChange={(e) =>
                            handleAtualizarProposta(
                              e.target.checked
                                ? confirmarDescontoElevadoProposta(
                                    prop,
                                    { userId: user?.id ?? null, email: user?.email ?? null },
                                    valorBaseCentavos
                                  )
                                : invalidarConfirmacaoDescontoElevado(prop)
                            )
                          }
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                        <span>
                          Confirmo conscientemente o desconto elevado de {formatarCentavos(avalDesconto.descontoCentavos)} ({avalDesconto.percentualDesconto.toFixed(1)}%) nesta proposta.
                        </span>
                      </label>
                      {prop.descontoElevadoConfirmado && !valid.exigeConfirmacaoDescontoElevado && (
                        <p className="text-[10px] opacity-80">
                          Confirmado por {prop.descontoElevadoConfirmadoPorEmail || user?.email || 'usuário autenticado'} para o valor negociado de {formatarCentavos(prop.valorFinalCentavos)} (será auditado no backend ao salvar; qualquer alteração de valor invalida esta confirmação).
                        </p>
                      )}
                    </div>
                  )}

                  {/* Ações rápidas da proposta */}
                  {!somenteLeitura && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant={isPadrao ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => handleDefinirPadrao(prop.id)}
                          className="h-7 text-[11px]"
                        >
                          {isPadrao ? 'Proposta padrão' : 'Definir como padrão'}
                        </Button>
                        <Button
                          type="button"
                          variant={prop.recomendada ? 'secondary' : 'outline'}
                          size="sm"
                          onClick={() => handleToggleRecomendada(prop.id)}
                          className="h-7 text-[11px] gap-1"
                        >
                          <Star className={`h-3 w-3 ${prop.recomendada ? 'fill-amber-500 text-amber-500' : ''}`} />
                          {prop.recomendada ? 'Recomendada' : 'Marcar recomendada'}
                        </Button>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDuplicarProposta(prop)}
                          className="h-7 text-[11px] gap-1 text-muted-foreground"
                        >
                          <Copy className="h-3 w-3" /> Duplicar
                        </Button>
                        {propostas.length > 1 && !isAprovada && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoverProposta(prop.id)}
                            className="h-7 text-[11px] gap-1 text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-3 w-3" /> Remover
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Construtor Universal de Pagamentos */}
                  <ConstrutorPagamentoUniversal
                    proposta={prop}
                    valorBaseOrcamentoCentavos={isAprovada ? prop.valorBaseCentavos : valorBaseCentavos}
                    somenteLeitura={bloqueada}
                    onChange={handleAtualizarProposta}
                    mostrarModelosRapidos={!bloqueada}
                    mostrarSimulacaoInterna={true}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default EditorPropostasComerciais;
