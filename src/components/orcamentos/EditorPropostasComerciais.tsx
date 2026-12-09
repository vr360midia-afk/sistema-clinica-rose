/**
 * EditorPropostasComerciais (V4.2.2 — Cartões Recolhíveis + Bloco 1 Simplificado + Menu 3 Pontos)
 *
 * - Cada proposta aparece como cartão recolhível compacto mostrando nome, resumo comercial,
 *   valor final e selo de recomendada.
 * - Clicar expande SOMENTE a proposta selecionada.
 * - Bloco 1 simplificado: Valor base + Desconto opcional em campo único (R$ ou %) +
 *   Valor final negociado com ajuste direto (calcula desconto ou acréscimo automaticamente).
 * - Ações secundárias (Renomear, Duplicar, Recomendar, Padrão, Reordenar, Remover)
 *   centralizadas em menu de 3 pontos (⋮).
 * - Propostas permanecem 100% independentes sobre `composicaoFinanceira.ts`.
 */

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
  MoreVertical,
  Pencil,
  ArrowUp,
  ArrowDown,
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
  const [menuAbertoId, setMenuAbertoId] = useState<string | null>(null);
  const [renomeandoId, setRenomeandoId] = useState<string | null>(null);
  const [ajustandoValorId, setAjustandoValorId] = useState<string | null>(null);
  const [valorAjusteTempCentavos, setValorAjusteTempCentavos] = useState<number>(0);
  const [unidadeDesconto, setUnidadeDesconto] = useState<Record<string, 'reais' | 'percentual'>>({});

  const handleAtualizarProposta = (atualizada: PropostaComercialCanonica) => {
    const novas = propostas.map((p) => {
      if (p.id !== atualizada.id) return p;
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
    const nova = aplicarModeloRapido('pix_a_vista', valorBaseCentavos);
    nova.descontoCentavos = 0;
    nova.acrescimoCentavos = 0;
    nova.valorBaseCentavos = valorBaseCentavos;
    nova.valorFinalCentavos = valorBaseCentavos;
    nova.tituloEditadoManualmente = false;
    nova.titulo = gerarTituloAutomaticoProposta(nova, {
      prefixoOpcao: `Opção ${propostas.length + 1} — `,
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
    setMenuAbertoId(null);
  };

  const handleMoverProposta = (index: number, direcao: -1 | 1) => {
    if (somenteLeitura) return;
    const destino = index + direcao;
    if (destino < 0 || destino >= propostas.length) return;
    const novas = [...propostas];
    const [movida] = novas.splice(index, 1);
    novas.splice(destino, 0, movida);
    onChange({
      propostas: novas,
      propostaPadraoId: propostaPadraoId || novas[0]?.id || null,
    });
    setMenuAbertoId(null);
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
    setMenuAbertoId(null);
  };

  const handleDefinirPadrao = (id: string) => {
    if (somenteLeitura) return;
    onChange({
      propostas: propostas.map((p) => ({ ...p, padrao: p.id === id })),
      propostaPadraoId: id,
    });
    setMenuAbertoId(null);
  };

  const handleToggleRecomendada = (id: string) => {
    if (somenteLeitura) return;
    onChange({
      propostas: propostas.map((p) => (p.id === id ? { ...p, recomendada: !p.recomendada } : p)),
      propostaPadraoId: propostaPadraoId || null,
    });
    setMenuAbertoId(null);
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
    <div className="space-y-3" data-testid="editor-propostas-v422">
      {/* Cabeçalho minimalista */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
            Propostas ({propostas.length})
          </h4>
          <p className="text-[11px] text-muted-foreground">
            Base: <strong className="text-foreground">{formatarCentavos(valorBaseCentavos)}</strong> • Toque em uma opção para editar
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
                className="h-8 text-xs gap-1"
              >
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                3 sugestões
              </Button>
            )}
            <Button
              type="button"
              variant="default"
              size="sm"
              data-testid="btn-nova-proposta"
              onClick={handleAdicionarProposta}
              className="h-8 text-xs gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova opção
            </Button>
          </div>
        )}
      </div>

      {/* Lista de cartões recolhíveis */}
      <div className="space-y-2.5">
        {propostas.map((prop, index) => {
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
          const isRenomeando = renomeandoId === prop.id;
          const menuAberto = menuAbertoId === prop.id;
          const unDesc = unidadeDesconto[prop.id] || 'reais';
          const percDescAtual = calcularPercentualPorValorCentavos(
            prop.descontoCentavos,
            isAprovada ? prop.valorBaseCentavos : valorBaseCentavos
          );

          const resumoCompactoLinha = (() => {
            const descTxt =
              prop.descontoCentavos > 0
                ? `${percDescAtual % 1 === 0 ? percDescAtual.toFixed(0) : percDescAtual.toFixed(1)}% de desconto • `
                : '';
            return `${descTxt}${gerarDescricaoEstruturadaProposta(prop)}`;
          })();

          return (
            <div
              key={prop.id}
              data-testid={`proposta-card-${index}`}
              className={`rounded-xl border transition-all relative ${
                !valid.valido
                  ? 'border-rose-500/60 bg-rose-500/[0.02]'
                  : isAprovada
                    ? 'border-emerald-500/60 bg-emerald-500/[0.03]'
                    : isExpandida
                      ? 'border-primary/55 bg-card shadow-sm'
                      : 'border-border bg-card hover:border-primary/35'
              }`}
            >
              {/* Cabeçalho compacto do cartão recolhível */}
              <div className="px-3.5 py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExpandidaId(isExpandida ? null : prop.id);
                    setMenuAbertoId(null);
                  }}
                  className="min-w-0 flex-1 text-left space-y-0.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-sm text-foreground truncate">
                      {prop.titulo}
                    </span>
                    {isAprovada && (
                      <Badge className="bg-emerald-600 text-white text-[10px] gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Aprovada
                      </Badge>
                    )}
                    {prop.recomendada && (
                      <Badge
                        variant="outline"
                        className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 gap-0.5"
                      >
                        <Star className="h-2.5 w-2.5 fill-current" /> Recomendada
                      </Badge>
                    )}
                    {isPadrao && !isAprovada && propostas.length > 1 && (
                      <Badge variant="outline" className="text-[10px] border-primary/40 text-primary bg-primary/5">
                        Padrão
                      </Badge>
                    )}
                    {!valid.valido && (
                      <Badge variant="destructive" className="text-[10px] gap-1">
                        <AlertCircle className="h-3 w-3" /> Revisar
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-1">
                    {resumoCompactoLinha}
                  </p>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandidaId(isExpandida ? null : prop.id);
                      setMenuAbertoId(null);
                    }}
                    className="text-right pr-1"
                  >
                    <span className="text-sm font-black text-foreground block tabular-nums">
                      {formatarCentavos(prop.valorFinalCentavos)}
                    </span>
                    {prop.descontoCentavos > 0 && (
                      <span className="text-[10px] text-emerald-600 font-semibold block">
                        -{formatarCentavos(prop.descontoCentavos)}
                      </span>
                    )}
                  </button>

                  {/* Menu de 3 pontos (ações secundárias) */}
                  {!bloqueada && (
                    <div className="relative">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid={`proposta-menu-${index}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuAbertoId(menuAberto ? null : prop.id);
                        }}
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        title="Opções da proposta"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </Button>

                      {menuAberto && (
                        <div
                          data-testid={`proposta-menu-popover-${index}`}
                          className="absolute right-0 top-9 z-40 w-52 rounded-xl border border-border bg-popover p-1.5 shadow-xl space-y-0.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setExpandidaId(prop.id);
                              setRenomeandoId(prop.id);
                              setMenuAbertoId(null);
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                          >
                            <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                            Renomear opção
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicarProposta(prop)}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                          >
                            <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                            Duplicar proposta
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleRecomendada(prop.id)}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                          >
                            <Star className={`h-3.5 w-3.5 ${prop.recomendada ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground'}`} />
                            {prop.recomendada ? 'Remover recomendada' : 'Marcar como recomendada'}
                          </button>
                          {!isPadrao && (
                            <button
                              type="button"
                              onClick={() => handleDefinirPadrao(prop.id)}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                              Definir como padrão
                            </button>
                          )}
                          {propostas.length > 1 && index > 0 && (
                            <button
                              type="button"
                              onClick={() => handleMoverProposta(index, -1)}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                            >
                              <ArrowUp className="h-3.5 w-3.5 text-muted-foreground" />
                              Mover para cima
                            </button>
                          )}
                          {propostas.length > 1 && index < propostas.length - 1 && (
                            <button
                              type="button"
                              onClick={() => handleMoverProposta(index, 1)}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                            >
                              <ArrowDown className="h-3.5 w-3.5 text-muted-foreground" />
                              Mover para baixo
                            </button>
                          )}
                          {propostas.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoverProposta(prop.id)}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-rose-500/10 text-rose-600 text-left"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Remover proposta
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setExpandidaId(isExpandida ? null : prop.id);
                      setMenuAbertoId(null);
                    }}
                    className="p-1 text-muted-foreground hover:text-foreground"
                    aria-label={isExpandida ? 'Recolher proposta' : 'Expandir proposta'}
                  >
                    {isExpandida ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Corpo expandido da proposta (4 blocos minimalistas!) */}
              {isExpandida && (
                <div className="px-3.5 pb-4 pt-3 border-t border-border/70 space-y-4 bg-background/40">
                  {isAprovada && (
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      <span>Proposta já aprovada — valores e condições protegidos.</span>
                    </div>
                  )}

                  {baseDivergente && (
                    <div className="rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                      <span>
                        Base divergente ({formatarCentavos(prop.valorBaseCentavos)} ≠ {formatarCentavos(valorBaseCentavos)}).
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          handleAtualizarProposta(sincronizarPropostaComValorOrcamento(prop, valorBaseCentavos))
                        }
                        className="h-7 text-xs gap-1"
                      >
                        <RefreshCw className="h-3 w-3" /> Sincronizar
                      </Button>
                    </div>
                  )}

                  {/* Renomear inline (só aparece quando clicado no menu 3 pontos ou se título estiver inconsistente!) */}
                  {(isRenomeando || detectarInconsistenciaTituloMeios(prop)) && !bloqueada && (
                    <div className="space-y-1.5 rounded-lg border border-border/70 bg-muted/20 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs font-semibold">Nome da proposta</Label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              handleAtualizarProposta({
                                ...prop,
                                tituloEditadoManualmente: false,
                                titulo: gerarTituloAutomaticoProposta(prop),
                              });
                              setRenomeandoId(null);
                            }}
                            className="text-[11px] text-primary hover:underline"
                          >
                            Usar nome automático
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenomeandoId(null)}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <Input
                        value={prop.titulo}
                        onChange={(e) =>
                          handleAtualizarProposta({
                            ...prop,
                            titulo: e.target.value,
                            tituloEditadoManualmente: true,
                          })
                        }
                        className="h-9 text-sm"
                        placeholder="Ex.: Opção 1 — PIX à vista"
                      />
                      {detectarInconsistenciaTituloMeios(prop) && (
                        <p className="text-[11px] text-rose-600">{detectarInconsistenciaTituloMeios(prop)}</p>
                      )}
                    </div>
                  )}

                  {/* BLOCO 1: Valor da proposta (Valor base + Desconto único R$/% + Valor final ajustável) */}
                  <div
                    data-testid="bloco-valor-proposta"
                    className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground">
                        Valor base:{' '}
                        <strong className="text-foreground tabular-nums">
                          {formatarCentavos(isAprovada ? prop.valorBaseCentavos : valorBaseCentavos)}
                        </strong>
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Valor final:</span>
                        <span className="text-base font-black text-primary tabular-nums">
                          {formatarCentavos(prop.valorFinalCentavos)}
                        </span>
                        {!bloqueada && !isAjustando && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid={`btn-ajustar-valor-${index}`}
                            onClick={() => abrirAjusteValor(prop)}
                            className="h-7 px-2 text-[11px] gap-1 border-primary/40 text-primary"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            Ajustar
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Campo único de Desconto com seletor R$ ou % (elimina campos duplicados!) */}
                    {!isAjustando && (
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="flex items-center justify-between sm:justify-start gap-2">
                          <Label className="text-xs text-muted-foreground whitespace-nowrap">
                            Desconto opcional
                          </Label>
                          {!bloqueada && (
                            <div className="inline-flex rounded-md border border-border bg-background p-0.5">
                              <button
                                type="button"
                                data-testid={`desc-unit-reais-${index}`}
                                onClick={() => setUnidadeDesconto((prev) => ({ ...prev, [prop.id]: 'reais' }))}
                                className={`px-2 py-0.5 text-[11px] rounded font-semibold transition-colors ${
                                  unDesc === 'reais'
                                    ? 'bg-primary text-primary-foreground'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                R$
                              </button>
                              <button
                                type="button"
                                data-testid={`desc-unit-perc-${index}`}
                                onClick={() => setUnidadeDesconto((prev) => ({ ...prev, [prop.id]: 'percentual' }))}
                                className={`px-2 py-0.5 text-[11px] rounded font-semibold transition-colors ${
                                  unDesc === 'percentual'
                                    ? 'bg-primary text-primary-foreground'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                %
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 flex-1">
                          {unDesc === 'reais' ? (
                            <CampoMoedaBRL
                              valueCentavos={prop.descontoCentavos}
                              maxCentavos={valorBaseCentavos}
                              disabled={bloqueada}
                              onChangeCentavos={(descCent) =>
                                handleAtualizarProposta(
                                  aplicarDescontoOuAcrescimoProposta(prop, { descontoCentavos: descCent }, valorBaseCentavos)
                                )
                              }
                              wrapperClassName="flex-1"
                              className="h-9 text-sm"
                              data-testid="proposta-desconto-reais"
                            />
                          ) : (
                            <CampoPercentualBR
                              valuePercentual={percDescAtual}
                              maxPercentual={100}
                              disabled={bloqueada || valorBaseCentavos <= 0}
                              onChangePercentual={(perc) => {
                                const descCent = calcularValorCentavosPorPercentual(valorBaseCentavos, perc);
                                handleAtualizarProposta(
                                  aplicarDescontoOuAcrescimoProposta(prop, { descontoCentavos: descCent }, valorBaseCentavos)
                                );
                              }}
                              wrapperClassName="flex-1"
                              className="h-9 text-sm"
                              data-testid="proposta-desconto-percentual"
                            />
                          )}

                          {prop.descontoCentavos > 0 && (
                            <span className="text-[11px] text-emerald-600 font-semibold whitespace-nowrap">
                              {unDesc === 'reais'
                                ? `${percDescAtual.toFixed(1).replace(/\.0$/, '')}%`
                                : formatarCentavos(prop.descontoCentavos)}
                            </span>
                          )}
                          {!bloqueada && prop.descontoCentavos > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAtualizarProposta(
                                  aplicarDescontoOuAcrescimoProposta(prop, { descontoCentavos: 0 }, valorBaseCentavos)
                                )
                              }
                              className="text-[11px] text-muted-foreground hover:text-destructive underline"
                            >
                              Zerar
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Acréscimo aparece apenas se houver acréscimo ativo */}
                    {prop.acrescimoCentavos > 0 && !isAjustando && (
                      <div className="flex items-center justify-between text-xs text-amber-600 dark:text-amber-400">
                        <span>Acréscimo aplicado: +{formatarCentavos(prop.acrescimoCentavos)}</span>
                        {!bloqueada && (
                          <button
                            type="button"
                            onClick={() =>
                              handleAtualizarProposta(
                                aplicarDescontoOuAcrescimoProposta(prop, { acrescimoCentavos: 0 }, valorBaseCentavos)
                              )
                            }
                            className="underline text-[11px]"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    )}

                    {/* Ajuste direto do valor final (calcula desconto ou acréscimo automaticamente!) */}
                    {isAjustando && !bloqueada && (
                      <div className="rounded-lg border border-primary/40 bg-background p-2.5 space-y-2">
                        <Label className="text-xs font-semibold text-primary">
                          Informe o valor final desejado (desconto ou acréscimo será calculado automaticamente)
                        </Label>
                        <div className="flex flex-wrap items-center gap-2">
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
                            wrapperClassName="flex-1 min-w-[150px]"
                            className="h-9 text-sm font-bold border-primary/50"
                          />
                          <Button type="button" size="sm" onClick={() => confirmarAjusteValor(prop)} className="h-9 text-xs gap-1">
                            <Check className="h-3.5 w-3.5" /> Aplicar
                          </Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => setAjustandoValorId(null)} className="h-9 text-xs">
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Alerta de desconto elevado (>= 30%) preservado integralmente */}
                    {avalDesconto.exigeConfirmacao && !prop.descontoElevadoConfirmado && !bloqueada && (
                      <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>
                            Desconto elevado ({avalDesconto.percentualDesconto.toFixed(1)}%). Confirme para liberar.
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleAtualizarProposta(
                              confirmarDescontoElevadoProposta(
                                prop,
                                {
                                  userId: user?.id || null,
                                  email: user?.email || null,
                                },
                                valorBaseCentavos
                              )
                            )
                          }
                          className="h-7 text-xs border-amber-500/50"
                        >
                          Confirmar desconto
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* BLOCOS 2, 3 e 4 + Configurações avançadas */}
                  <ConstrutorPagamentoUniversal
                    proposta={prop}
                    valorBaseOrcamentoCentavos={valorBaseCentavos}
                    somenteLeitura={bloqueada}
                    onChange={handleAtualizarProposta}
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
