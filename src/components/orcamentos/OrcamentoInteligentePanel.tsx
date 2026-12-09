/**
 * Painel de Orçamento Inteligente por Texto e Áudio (V4.2.0 — Homologação)
 *
 * Camada de preenchimento assistido acoplada integralmente ao motor financeiro
 * determinístico existente (`composicaoFinanceira.ts`).
 *
 * Regras de segurança inegociáveis:
 * - Nunca aprova orçamento, nunca assina contrato e nunca gera transações financeiras.
 * - Aplica somente nos campos do rascunho após revisão e clique explícito em "Aplicar configuração".
 * - Áudios permanecem em memória volátil e são descartados ao limpar/fechar (LGPD).
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileAudio,
  Info,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wand2,
  Wrench,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  centavosParaReais,
  formatarCentavos,
  formatarDataIsoParaBr,
  LABELS_MEIO_PAGAMENTO,
  obterLabelSituacao,
  PropostaComercialCanonica,
} from '@/utils/composicaoFinanceira';
import {
  ContaPadraoResolver,
  interpretarComandoOrcamento,
  ItemInterpretadoInteligente,
  ModoOrcamentoInteligente,
  PreferenciaInterpretacaoMultiplos,
  ProcedimentoCatalogoRef,
  ResultadoInterpretacaoInteligente,
} from '@/utils/orcamentoInteligenteEngine';
import { useGravacaoAudioOrcamento } from '@/hooks/useGravacaoAudioOrcamento';

export interface OrcamentoInteligentePanelProps {
  /** Valor final atual do orçamento (em centavos) para referência no Modo 1 e Alteração. */
  valorAtualOrcamentoCentavos: number;
  descontoAtualCentavos: number;
  itensAtuais: Array<{ nome: string; quantidade: number; valor: number }>;
  propostasAtuais: PropostaComercialCanonica[];
  propostaAtivaId: string | null;
  procedimentosCatalogo: ProcedimentoCatalogoRef[];
  resolverContaPadrao?: ContaPadraoResolver;
  somenteLeitura?: boolean;
  /** Callback disparado SOMENTE quando o usuário confirma "Aplicar configuração". */
  onAplicarConfiguracao: (resultado: ResultadoInterpretacaoInteligente) => void;
  /** Callback para rolar/focar nos campos manuais tradicionais. */
  onEditarManualmente?: () => void;
}

const EXEMPLOS_POR_MODO: Record<ModoOrcamentoInteligente, Array<{ label: string; texto: string }>> = {
  pagamento: [
    {
      label: 'Entrada PIX + 4x mensais',
      texto:
        'Dois mil de entrada no PIX e o restante em quatro parcelas mensais, começando dia 16 de janeiro de 2027.',
    },
    {
      label: '40% entrada + 10x cartão',
      texto: 'Quarenta por cento de entrada no PIX já paga e o restante em dez vezes no cartão sem juros.',
    },
    {
      label: 'Parceria 100%',
      texto: 'Tudo por parceria.',
    },
  ],
  completo: [
    {
      label: 'Lentes + Múltiplas formas',
      texto:
        'Lentes superiores por cinco mil, dois mil de entrada no PIX, mil em dinheiro e o restante em quatro vezes no cartão.',
    },
    {
      label: 'Duas opções de proposta',
      texto:
        'Lentes superiores por cinco mil e quinhentos. Primeira opção: cinco mil à vista no PIX. Segunda opção: cinco mil e quinhentos, com mil de entrada e o restante em dez vezes no cartão.',
    },
  ],
  alterar: [
    { label: 'Mudar entrada p/ R$ 1.500', texto: 'Muda a entrada para mil e quinhentos.' },
    { label: '2ª opção em 6x', texto: 'Coloque a segunda opção em 6 parcelas.' },
    { label: 'Desc. 15% só na 1ª', texto: 'Altere o desconto apenas da primeira proposta para 15%.' },
    { label: 'Remover 2ª opção', texto: 'Remova a segunda opção.' },
    { label: '+ Clareamento R$ 950', texto: 'Acrescente clareamento por R$ 950.' },
  ],
};

export const OrcamentoInteligentePanel: React.FC<OrcamentoInteligentePanelProps> = ({
  valorAtualOrcamentoCentavos,
  descontoAtualCentavos,
  itensAtuais,
  propostasAtuais,
  propostaAtivaId,
  procedimentosCatalogo,
  resolverContaPadrao,
  somenteLeitura = false,
  onAplicarConfiguracao,
  onEditarManualmente,
}) => {
  const temPropostas = propostasAtuais.length > 0;
  const modoInicial: ModoOrcamentoInteligente =
    valorAtualOrcamentoCentavos > 0 ? 'pagamento' : 'completo';

  const [expandido, setExpandido] = useState(true);
  const [modo, setModo] = useState<ModoOrcamentoInteligente>(modoInicial);
  const [propostaAlvoAlteracaoId, setPropostaAlvoAlteracaoId] = useState<string | null>(null);
  const [preferenciaMultiplos, setPreferenciaMultiplos] =
    useState<PreferenciaInterpretacaoMultiplos>('auto');
  const [texto, setTexto] = useState('');
  const [origemTexto, setOrigemTexto] = useState<'texto' | 'audio'>('texto');
  const [processando, setProcessando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoInterpretacaoInteligente | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const audio = useGravacaoAudioOrcamento((transcricao) => {
    setTexto(transcricao);
    setOrigemTexto('audio');
  });

  const handleInterpretar = (prefOverride?: PreferenciaInterpretacaoMultiplos) => {
    setProcessando(true);
    try {
      const prefUsada = prefOverride ?? preferenciaMultiplos;
      if (prefOverride) setPreferenciaMultiplos(prefOverride);
      const res = interpretarComandoOrcamento(texto, {
        modo,
        origemEntrada: origemTexto,
        valorReferenciaCentavos: valorAtualOrcamentoCentavos,
        descontoAtualCentavos,
        itensAtuais,
        propostasAtuais,
        propostaAtivaId:
          modo === 'alterar'
            ? propostaAlvoAlteracaoId ||
              propostasAtuais.find((p) => p.formas.some((f) => f.finalidade === 'entrada'))?.id ||
              propostaAtivaId
            : propostaAtivaId,
        procedimentosCatalogo,
        resolverContaPadrao,
        preferenciaMultiplos: prefUsada,
      });
      setResultado(res);
    } finally {
      setProcessando(false);
    }
  };

  const handleSelecionarCandidatoCatalogo = (
    itemId: string,
    cand: { id: string; nome: string; precoCentavos: number }
  ) => {
    if (!resultado || !resultado.itensInterpretados) return;
    const itensAtualizados: ItemInterpretadoInteligente[] = resultado.itensInterpretados.map((it) => {
      if (it.id !== itemId) return it;
      const manterNegociado = it.origemValor === 'informado' && it.valorUnitarioCentavos > 0;
      const unitCent = manterNegociado ? it.valorUnitarioCentavos : cand.precoCentavos;
      return {
        ...it,
        nome: cand.nome,
        procedimentoCatalogoId: cand.id,
        procedimentoCatalogoNome: cand.nome,
        precoCatalogoCentavos: cand.precoCentavos,
        valorUnitarioCentavos: unitCent,
        valorUnitario: centavosParaReais(unitCent),
        valorTotalCentavos: unitCent * it.quantidade,
        divergenciaPrecoCatalogo: manterNegociado && unitCent !== cand.precoCentavos,
        origemValor: manterNegociado ? 'informado' : 'catalogo',
      };
    });
    const novoSubtotal = itensAtualizados.reduce((acc, i) => acc + i.valorTotalCentavos, 0);
    setResultado({
      ...resultado,
      itensInterpretados: itensAtualizados,
      subtotalCentavos: novoSubtotal,
    });
  };

  const handleLimpar = () => {
    setTexto('');
    setOrigemTexto('texto');
    setPreferenciaMultiplos('auto');
    setResultado(null);
    audio.cancelarGravacao();
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAplicar = () => {
    if (!resultado || !resultado.validoParaAplicar) return;
    onAplicarConfiguracao(resultado);
    // Limpa áudio temporário após aplicar (política LGPD: não reter áudio)
    audio.cancelarGravacao();
  };

  const modoDescricao = useMemo(() => {
    if (modo === 'pagamento') {
      return `Usa o valor atual do orçamento (${formatarCentavos(valorAtualOrcamentoCentavos)}) sem alterar procedimentos.`;
    }
    if (modo === 'completo') {
      return 'Extrai procedimentos do catálogo, valores, descontos, múltiplas propostas e vencimentos como rascunho.';
    }
    return 'Ajusta a proposta atual preservando datas e valores manuais não citados, exibindo comparativo Antes → Depois.';
  }, [modo, valorAtualOrcamentoCentavos]);

  if (somenteLeitura) {
    return null;
  }

  return (
    <div
      data-testid="orcamento-inteligente-panel"
      className="rounded-xl border border-primary/35 bg-gradient-to-br from-primary/5 via-background to-violet-500/5 p-3.5 sm:p-4 space-y-3"
    >
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpandido((v) => !v)}
          className="flex items-center gap-2 text-left group"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-foreground">Orçamento Inteligente</span>
              <Badge variant="outline" className="text-[10px] border-primary/40 text-primary bg-primary/5">
                Texto e Áudio
              </Badge>
              <Badge variant="secondary" className="text-[10px]">
                Rascunho Revisável
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Descreva ou fale a negociação naturalmente — o motor financeiro calcula e preenche tudo em centavos exatos.
            </p>
          </div>
        </button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 text-xs text-muted-foreground"
          onClick={() => setExpandido((v) => !v)}
        >
          {expandido ? 'Recolher' : 'Abrir assistente'}
        </Button>
      </div>

      {expandido && (
        <div className="space-y-3 pt-1">
          {/* Seletor de Modos */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Modo do Orçamento Inteligente">
              <Button
                type="button"
                size="sm"
                variant={modo === 'pagamento' ? 'default' : 'outline'}
                className="h-8 text-xs"
                data-testid="oi-modo-pagamento"
                onClick={() => {
                  setModo('pagamento');
                  setResultado(null);
                }}
              >
                Configurar pagamento
              </Button>
              <Button
                type="button"
                size="sm"
                variant={modo === 'completo' ? 'default' : 'outline'}
                className="h-8 text-xs"
                data-testid="oi-modo-completo"
                onClick={() => {
                  setModo('completo');
                  setResultado(null);
                }}
              >
                Criar orçamento completo
              </Button>
              {temPropostas && (
                <Button
                  type="button"
                  size="sm"
                  variant={modo === 'alterar' ? 'default' : 'outline'}
                  className="h-8 text-xs"
                  data-testid="oi-modo-alterar"
                  onClick={() => {
                    setModo('alterar');
                    setResultado(null);
                  }}
                >
                  Alterar proposta atual
                </Button>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">{modoDescricao}</p>
            {modo === 'alterar' && propostasAtuais.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5" data-testid="oi-seletor-proposta-alvo">
                <span className="text-[11px] text-muted-foreground font-medium">Proposta a ajustar:</span>
                {propostasAtuais.map((p, idx) => {
                  const ativo =
                    (propostaAlvoAlteracaoId ||
                      propostasAtuais.find((x) => x.formas.some((f) => f.finalidade === 'entrada'))?.id ||
                      propostaAtivaId ||
                      propostasAtuais[0]?.id) === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPropostaAlvoAlteracaoId(p.id);
                        setResultado(null);
                      }}
                      className={`text-[11px] px-2.5 py-0.5 rounded-full border transition-colors ${
                        ativo
                          ? 'border-primary bg-primary/15 text-primary font-semibold'
                          : 'border-border bg-background hover:border-primary/40'
                      }`}
                    >
                      Proposta {idx + 1}: {p.titulo}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Controles de Gravação e Envio de Áudio */}
          <div className="rounded-lg border border-border/80 bg-background/80 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {audio.estado === 'ocioso' || audio.estado === 'erro' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5 border-primary/40 hover:bg-primary/10"
                  data-testid="oi-btn-gravar"
                  onClick={audio.iniciarGravacao}
                >
                  <Mic className="h-3.5 w-3.5 text-primary" />
                  Gravar áudio
                </Button>
              ) : null}

              {audio.estado === 'gravando' && (
                <>
                  <span
                    data-testid="oi-indicador-gravando"
                    className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 border border-rose-500/40 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400"
                  >
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                    Gravando {audio.tempoFormatado}
                  </span>
                  {audio.suportaPausa && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1"
                      data-testid="oi-btn-pausar"
                      onClick={audio.pausarGravacao}
                    >
                      <Pause className="h-3.5 w-3.5" />
                      Pausar
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700"
                    data-testid="oi-btn-finalizar-audio"
                    onClick={audio.finalizarGravacao}
                  >
                    <Square className="h-3 w-3 fill-current" />
                    Finalizar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs text-muted-foreground"
                    data-testid="oi-btn-cancelar-audio"
                    onClick={audio.cancelarGravacao}
                  >
                    Cancelar
                  </Button>
                </>
              )}

              {audio.estado === 'pausado' && (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    Pausado {audio.tempoFormatado}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1"
                    onClick={audio.retomarGravacao}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Retomar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700"
                    onClick={audio.finalizarGravacao}
                  >
                    <Square className="h-3 w-3 fill-current" />
                    Finalizar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs text-muted-foreground"
                    onClick={audio.cancelarGravacao}
                  >
                    Cancelar
                  </Button>
                </>
              )}

              {audio.estado === 'gravado' && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1"
                    data-testid="oi-btn-regravar"
                    onClick={audio.iniciarGravacao}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Regravar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-8 text-xs gap-1"
                    data-testid="oi-btn-transcrever-audio"
                    onClick={async () => {
                      const r = await audio.transcreverAudioViaBackend();
                      if (r.ok && r.texto) {
                        setTexto(r.texto);
                        setOrigemTexto('audio');
                      }
                    }}
                  >
                    <FileAudio className="h-3.5 w-3.5" />
                    Transcrever áudio
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs text-rose-500"
                    onClick={audio.cancelarGravacao}
                  >
                    Descartar áudio
                  </Button>
                </>
              )}

              {audio.estado === 'transcrevendo' && (
                <span className="inline-flex items-center gap-1.5 text-xs text-primary font-medium">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Transcrevendo áudio em PT-BR...
                </span>
              )}

              {/* Upload de arquivo de áudio existente */}
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm,.aac"
                className="hidden"
                data-testid="oi-input-arquivo-audio"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    audio.carregarArquivoAudio(f);
                    setOrigemTexto('audio');
                  }
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                data-testid="oi-btn-enviar-audio"
                onClick={() => fileInputRef.current?.click()}
                disabled={audio.estado === 'gravando' || audio.estado === 'transcrevendo'}
              >
                <Upload className="h-3.5 w-3.5" />
                Enviar arquivo de áudio
              </Button>

              {audio.suportaDitadoNativo && audio.estado === 'ocioso' && (
                <span className="text-[10px] text-muted-foreground ml-auto hidden sm:inline">
                  Ditado PT-BR gratuito ativo ao gravar
                </span>
              )}
            </div>

            {/* Player de reprodução antes do processamento */}
            {audio.audioCapturado && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1 border-t border-border/60">
                <audio
                  controls
                  src={audio.audioCapturado.url}
                  className="h-8 w-full sm:max-w-xs"
                  data-testid="oi-player-audio"
                />
                <span className="text-[11px] text-muted-foreground">
                  {audio.audioCapturado.nomeArquivo} ({Math.max(1, Math.round(audio.audioCapturado.tamanhoBytes / 1024))} KB • temporário em memória)
                </span>
              </div>
            )}

            {audio.erroAudio && (
              <div
                data-testid="oi-erro-audio"
                className="rounded-md border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{audio.erroAudio}</span>
              </div>
            )}

            {audio.avisoTranscricao && (
              <div
                data-testid="oi-aviso-transcricao"
                className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2"
              >
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{audio.avisoTranscricao}</span>
              </div>
            )}
          </div>

          {/* Campo de texto livre / Transcrição editável */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-foreground" htmlFor="oi-textarea-comando">
                {origemTexto === 'audio'
                  ? 'Transcrição (revise ou corrija qualquer palavra/número antes de interpretar)'
                  : 'Descreva a negociação com o paciente'}
              </label>
              {origemTexto === 'audio' && (
                <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600 dark:text-amber-400">
                  Origem: Áudio (editável)
                </Badge>
              )}
            </div>
            <Textarea
              id="oi-textarea-comando"
              data-testid="oi-texto-livre"
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                if (!audio.audioCapturado && audio.estado === 'ocioso') {
                  setOrigemTexto('texto');
                }
              }}
              placeholder={
                modo === 'pagamento'
                  ? 'Ex.: Dois mil de entrada no PIX e o restante em quatro parcelas mensais, começando dia 16 de janeiro de 2027.'
                  : modo === 'completo'
                    ? 'Ex.: Lentes superiores por 5 mil, 2 mil de entrada no PIX, mil em dinheiro e o restante em 4x no cartão.'
                    : 'Ex.: Muda a entrada para mil e quinhentos e coloca o restante em seis vezes.'
              }
              rows={3}
              className="text-sm bg-background resize-y"
              maxLength={2000}
            />

            {/* Atalhos rápidos de exemplo */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-muted-foreground">Exemplos:</span>
              {EXEMPLOS_POR_MODO[modo].map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => {
                    setTexto(ex.texto);
                    setOrigemTexto('texto');
                    setResultado(null);
                  }}
                  className="text-[11px] px-2 py-0.5 rounded-full border border-border bg-background hover:border-primary/50 hover:text-primary transition-colors"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>

          {/* Barra principal de ações */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              data-testid="oi-btn-interpretar"
              onClick={() => handleInterpretar('auto')}
              disabled={processando || !texto.trim()}
            >
              {processando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              {processando ? 'Interpretando...' : 'Interpretar e configurar'}
            </Button>

            {resultado && (
              <Button
                type="button"
                size="sm"
                variant="default"
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                data-testid="oi-btn-aplicar"
                disabled={!resultado.validoParaAplicar}
                onClick={handleAplicar}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Aplicar configuração
              </Button>
            )}

            {onEditarManualmente && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                data-testid="oi-btn-editar-manual"
                onClick={() => {
                  setExpandido(false);
                  onEditarManualmente();
                }}
              >
                <Wrench className="h-3.5 w-3.5" />
                Editar manualmente
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1 text-xs text-muted-foreground ml-auto"
              data-testid="oi-btn-limpar"
              onClick={handleLimpar}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar
            </Button>
          </div>

          {/* Prévia Estruturada dos Dados Interpretados */}
          {resultado && (
            <div
              data-testid="oi-previa"
              className={`rounded-xl border p-3.5 space-y-3 bg-background ${
                resultado.validoParaAplicar
                  ? 'border-emerald-500/45'
                  : 'border-rose-500/50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {resultado.validoParaAplicar && resultado.trechosNaoCompreendidos.length === 0 ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-rose-600" />
                  )}
                  <span className="text-xs font-bold uppercase tracking-wider">
                    {resultado.validoParaAplicar
                      ? 'Prévia Estruturada Validada (Motor Financeiro)'
                      : 'Prévia Incompleta — Revisão Obrigatória'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <Badge variant="outline" className="text-[10px]">
                    Subtotal: {formatarCentavos(resultado.subtotalCentavos)}
                  </Badge>
                  {resultado.propostasSolicitadas != null && (
                    <Badge
                      variant="outline"
                      data-testid="oi-badge-contagem-propostas"
                      className={`text-[10px] ${
                        resultado.propostasInterpretadas === resultado.propostasSolicitadas
                          ? 'border-emerald-500/40 text-emerald-600'
                          : 'border-rose-500/50 text-rose-600 font-bold'
                      }`}
                    >
                      Propostas: {resultado.propostasInterpretadas}/{resultado.propostasSolicitadas}
                    </Badge>
                  )}
                  {resultado.propostasSolicitadas == null && (
                    <Badge variant="outline" className="text-[10px]">
                      {resultado.propostasInterpretadas} proposta(s)
                    </Badge>
                  )}
                  <span className="text-muted-foreground">
                    Ref. Maceió: {formatarDataIsoParaBr(resultado.metadados.dataReferenciaIso)}
                  </span>
                </div>
              </div>

              {/* Desambiguação interativa Propostas Alternativas vs Formas Combinadas (Seção 3) */}
              {resultado.ambiguidadePropostasVsFormas && (
                <div
                  data-testid="oi-ambiguidade-propostas-formas"
                  className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-2.5 space-y-2 text-xs text-amber-900 dark:text-amber-200"
                >
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {resultado.ambiguidadePropostasVsFormas.pergunta}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      className="h-7 text-xs"
                      data-testid="oi-btn-resolver-propostas"
                      onClick={() => handleInterpretar('propostas_alternativas')}
                    >
                      Criar {resultado.ambiguidadePropostasVsFormas.quantidade} propostas alternativas
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      data-testid="oi-btn-resolver-combinadas"
                      onClick={() => handleInterpretar('formas_combinadas')}
                    >
                      Combinar em 1 única proposta
                    </Button>
                  </div>
                </div>
              )}

              {/* Trechos não compreendidos (Seção 6 & 8) */}
              {resultado.trechosNaoCompreendidos.length > 0 && (
                <div
                  data-testid="oi-trechos-nao-compreendidos"
                  className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-2.5 space-y-1 text-xs text-amber-900 dark:text-amber-200"
                >
                  <p className="font-semibold">Trechos não compreendidos (revise ou complemente):</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {resultado.trechosNaoCompreendidos.map((t, idx) => (
                      <li key={idx}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Erros bloqueantes */}
              {resultado.errosBloqueantes.length > 0 && (
                <div
                  data-testid="oi-erros-bloqueantes"
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 space-y-1 text-xs text-rose-700 dark:text-rose-300"
                >
                  <p className="font-semibold">Ajuste necessário antes de aplicar:</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {resultado.errosBloqueantes.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Comparativo Antes -> Depois (Seção 13) */}
              {resultado.comparativoAlteracoes.length > 0 && (
                <div
                  data-testid="oi-comparativo-alteracoes"
                  className="rounded-lg border border-blue-500/35 bg-blue-500/5 p-2.5 space-y-1.5"
                >
                  <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                    Comparativo da alteração proposta (demais campos e datas manuais preservados):
                  </p>
                  <div className="space-y-1">
                    {resultado.comparativoAlteracoes.map((c, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center gap-1.5 text-xs bg-background/80 rounded px-2 py-1 border border-border/60"
                      >
                        <span className="font-semibold text-foreground">{c.campo}:</span>
                        <span className="line-through text-muted-foreground">{c.antes}</span>
                        <ArrowRight className="h-3 w-3 text-blue-500" />
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">{c.depois}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Procedimentos interpretados (Modo Completo — Seção 11) */}
              {resultado.itensInterpretados && resultado.itensInterpretados.length > 0 && (
                <div className="space-y-1.5" data-testid="oi-previa-procedimentos">
                  <p className="text-xs font-semibold text-foreground">
                    Procedimentos identificados ({resultado.itensInterpretados.length}):
                  </p>
                  <div className="space-y-1.5">
                    {resultado.itensInterpretados.map((it) => (
                      <div
                        key={it.id}
                        className="rounded-lg border border-border/70 bg-muted/20 p-2 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold">{it.quantidade}× {it.nome}</span>
                            {it.procedimentoCatalogoNome && (
                              <Badge variant="outline" className="ml-2 text-[10px] border-emerald-500/40 text-emerald-600">
                                Catálogo vinculado
                              </Badge>
                            )}
                            {it.divergenciaPrecoCatalogo && it.precoCatalogoCentavos != null && (
                              <Badge variant="outline" className="ml-1 text-[10px] border-amber-500/40 text-amber-600">
                                Catálogo: {formatarCentavos(it.precoCatalogoCentavos)}
                              </Badge>
                            )}
                          </div>
                          <span className="font-bold">{formatarCentavos(it.valorTotalCentavos)}</span>
                        </div>

                        {it.candidatosCatalogo && it.candidatosCatalogo.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border/50">
                            <span className="text-[10px] text-muted-foreground">
                              Correspondências no catálogo:
                            </span>
                            {it.candidatosCatalogo.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => handleSelecionarCandidatoCatalogo(it.id, cand)}
                                className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                                  it.procedimentoCatalogoId === cand.id
                                    ? 'border-primary bg-primary/15 text-primary font-semibold'
                                    : 'border-border bg-background hover:border-primary/40'
                                }`}
                              >
                                {cand.nome} ({formatarCentavos(cand.precoCentavos)})
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Propostas e Cronograma Determinístico */}
              <div className="space-y-2.5" data-testid="oi-previa-propostas">
                {resultado.propostas.map((prop, pIdx) => {
                  const resumo = resultado.resumosPorProposta[prop.id];
                  return (
                    <div
                      key={prop.id}
                      className="rounded-lg border border-border bg-muted/15 p-2.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="secondary" className="text-[10px]">
                            Proposta {pIdx + 1}
                          </Badge>
                          <span className="text-xs font-bold">{prop.titulo}</span>
                        </div>
                        <div className="text-xs font-bold text-primary">
                          Total: {formatarCentavos(prop.valorFinalCentavos)}
                          {prop.descontoCentavos > 0 && (
                            <span className="ml-1.5 text-[10px] font-normal text-emerald-600">
                              (Desc. {formatarCentavos(prop.descontoCentavos)})
                            </span>
                          )}
                        </div>
                      </div>

                      {resumo && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                          <div className="rounded bg-background p-1.5 border border-border/60">
                            <span className="text-muted-foreground block text-[10px]">Entrada</span>
                            <span className="font-semibold">{formatarCentavos(resumo.valorEntradaCentavos)}</span>
                          </div>
                          <div className="rounded bg-background p-1.5 border border-border/60">
                            <span className="text-muted-foreground block text-[10px]">Já recebido</span>
                            <span className="font-semibold text-emerald-600">
                              {formatarCentavos(resumo.valorRecebidoEfetivoCentavos)}
                            </span>
                          </div>
                          <div className="rounded bg-background p-1.5 border border-border/60">
                            <span className="text-muted-foreground block text-[10px]">A receber</span>
                            <span className="font-semibold text-blue-600">
                              {formatarCentavos(resumo.valorAReceberTotalCentavos)}
                            </span>
                          </div>
                          <div className="rounded bg-background p-1.5 border border-border/60">
                            <span className="text-muted-foreground block text-[10px]">A distribuir</span>
                            <span
                              className={`font-semibold ${
                                resumo.saldoADistribuirCentavos === 0 ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              {formatarCentavos(resumo.saldoADistribuirCentavos)}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Formas e parcelas */}
                      <div className="space-y-1.5">
                        {prop.formas.map((f) => (
                          <div
                            key={f.id}
                            className="rounded border border-border/60 bg-background/90 p-2 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold">{LABELS_MEIO_PAGAMENTO[f.meio]}</span>
                                {f.finalidade === 'entrada' && (
                                  <Badge variant="outline" className="text-[10px]">
                                    Entrada{f.percentualSobreProposta != null ? ` (${f.percentualSobreProposta}%)` : ''}
                                  </Badge>
                                )}
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] ${
                                    f.situacao === 'recebido'
                                      ? 'border-emerald-500/40 text-emerald-600'
                                      : f.situacao === 'recebido_parcialmente'
                                        ? 'border-amber-500/40 text-amber-600'
                                        : 'border-blue-500/40 text-blue-600'
                                  }`}
                                >
                                  {obterLabelSituacao(f.situacao)}
                                </Badge>
                                {f.contaFinanceiraNome && (
                                  <span className="text-[10px] text-muted-foreground">
                                    • Conta: {f.contaFinanceiraNome}
                                  </span>
                                )}
                              </div>
                              <span className="font-bold">
                                {formatarCentavos(f.valorCentavos)}
                                {f.quantidadeParcelas > 1 ? ` (${f.quantidadeParcelas}×)` : ''}
                              </span>
                            </div>

                            {f.situacao === 'recebido_parcialmente' && (
                              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                                Recebido: {formatarCentavos(f.valorRecebidoCentavos || 0)} • Saldo pendente da entrada:{' '}
                                {formatarCentavos(Math.max(0, f.valorCentavos - (f.valorRecebidoCentavos || 0)))}
                              </p>
                            )}

                            {f.parcelas.length > 0 && f.meio !== 'parceria' && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {f.parcelas.map((p) => (
                                  <span
                                    key={p.id}
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-muted/60 border border-border/50"
                                  >
                                    {f.quantidadeParcelas > 1 ? `${p.numero}/${p.totalParcelas}: ` : ''}
                                    {formatarCentavos(p.valorCentavos)}
                                    {p.dataVencimento ? ` (${formatarDataIsoParaBr(p.dataVencimento)})` : ''}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Alertas de ambiguidade, confiança de áudio e padrões adotados */}
              {resultado.alertas.length > 0 && (
                <div className="space-y-1.5" data-testid="oi-alertas">
                  {resultado.alertas.map((a) => (
                    <div
                      key={a.id}
                      className={`rounded-lg border p-2 text-xs flex items-start gap-2 ${
                        a.severidade === 'alerta'
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                          : 'border-blue-500/30 bg-blue-500/5 text-blue-800 dark:text-blue-300'
                      }`}
                    >
                      {a.severidade === 'alerta' ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      ) : (
                        <Info className="h-4 w-4 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold">{a.titulo}</p>
                        <p className="opacity-90">{a.detalhe}</p>
                        {a.perguntaConfirmacao && (
                          <p className="font-medium mt-0.5">{a.perguntaConfirmacao}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Rodapé de garantia LGPD & fluxo oficial */}
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground pt-1 border-t border-border/60">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>
                  Apenas prévia de rascunho — não aprova orçamento, não assina contrato nem lança no financeiro. Áudios não são armazenados.
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
