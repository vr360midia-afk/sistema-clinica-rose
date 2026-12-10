import React, { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useGravacaoAudioOrcamento } from '@/hooks/useGravacaoAudioOrcamento';
import type {
  CampoVariavelModelo,
  GrupoDocumentoClinico,
} from '@/utils/centralDocumentosClinicosEngine';
import {
  organizarPreenchimentoClinico,
  type ResultadoOrganizacaoClinica,
  type SugestaoCampoClinico,
} from '@/utils/preenchimentoClinicoInteligenteEngine';

export interface CampoAplicadoInteligente {
  chave: string;
  label: string;
  valor: string;
  valorIso?: string;
}

interface PreenchimentoClinicoInteligentePanelProps {
  grupoDocumento: GrupoDocumentoClinico;
  codigoCatalogo?: string;
  camposModelo: CampoVariavelModelo[];
  usaDataRetorno?: boolean;
  valoresAtuais: Record<string, string>;
  dataProcedimentoAtualIso?: string;
  dataRetornoAtualIso?: string;
  onAplicarCampos: (campos: CampoAplicadoInteligente[]) => void;
  onIrParaManual?: () => void;
}

const PreenchimentoClinicoInteligentePanel: React.FC<PreenchimentoClinicoInteligentePanelProps> = ({
  grupoDocumento,
  codigoCatalogo,
  camposModelo,
  usaDataRetorno = false,
  valoresAtuais,
  dataProcedimentoAtualIso,
  dataRetornoAtualIso,
  onAplicarCampos,
  onIrParaManual,
}) => {
  const [expandido, setExpandido] = useState(true);
  const [caixaAmpliada, setCaixaAmpliada] = useState(false);
  const [textoLivre, setTextoLivre] = useState('');
  const [resultado, setResultado] = useState<ResultadoOrganizacaoClinica | null>(null);
  const [aceitos, setAceitos] = useState<Record<string, boolean>>({});
  const [valoresEditados, setValoresEditados] = useState<Record<string, string>>({});
  const [jaAplicouUmaVez, setJaAplicouUmaVez] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Política estrita de privacidade clínica: bloqueia webkitSpeechRecognition em nuvem
  // e qualquer envio externo de áudio; mantém gravação/arquivo somente em memória volátil para reprodução local.
  const audio = useGravacaoAudioOrcamento(
    (transcricao) => {
      setTextoLivre(transcricao);
    },
    { politicaPrivacidade: 'clinico_estrito' }
  );

  const handleOrganizar = () => {
    if (!textoLivre.trim()) {
      toast.info('Descreva ou dite as informações clínicas antes de organizar.');
      return;
    }

    const res = organizarPreenchimentoClinico({
      textoBruto: textoLivre,
      grupoDocumento,
      codigoCatalogo,
      camposModelo,
      usaDataRetorno,
      valoresAtuais,
      dataProcedimentoAtualIso,
      dataRetornoAtualIso,
      modoComplementar: jaAplicouUmaVez ? undefined : false,
    });

    setResultado(res);
    const mapAceitos: Record<string, boolean> = {};
    const mapEditados: Record<string, string> = {};
    for (const s of res.sugestoes) {
      mapAceitos[s.id] = s.aceitoPorPadrao;
      mapEditados[s.id] = s.valorProposto;
    }
    setAceitos(mapAceitos);
    setValoresEditados(mapEditados);
  };

  const handleLimpar = () => {
    setTextoLivre('');
    setResultado(null);
    setAceitos({});
    setValoresEditados({});
    audio.cancelarGravacao();
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAplicarSelecionados = () => {
    if (!resultado) return;
    const selecionadas: CampoAplicadoInteligente[] = [];
    for (const s of resultado.sugestoes) {
      if (!aceitos[s.id]) continue;
      const valorFinal = String(valoresEditados[s.id] ?? s.valorProposto).trim();
      if (!valorFinal) continue;
      selecionadas.push({
        chave: s.chave,
        label: s.label,
        valor: valorFinal,
        valorIso: s.chave === 'data_procedimento' || s.chave === 'data_retorno' ? s.valorIso : undefined,
      });
    }

    if (selecionadas.length === 0) {
      toast.info('Selecione ao menos um campo na prévia para aplicar.');
      return;
    }

    onAplicarCampos(selecionadas);
    setJaAplicouUmaVez(true);
    setResultado(null);
    setTextoLivre('');
    // Descarta áudio temporário em memória após aplicar (LGPD: não reter áudio permanentemente)
    audio.cancelarGravacao();
    toast.success(`${selecionadas.length} campo(s) atualizado(s) após sua confirmação.`);
  };

  const qtdSelecionados = resultado
    ? resultado.sugestoes.filter((s) => aceitos[s.id]).length
    : 0;

  const badgePorAcao = (s: SugestaoCampoClinico) => {
    if (s.acao === 'complementar') {
      return (
        <Badge className="text-[10px] bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30">
          Complementar
        </Badge>
      );
    }
    if (s.acao === 'substituir') {
      return (
        <Badge className="text-[10px] bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40">
          Já preenchido — confirmar
        </Badge>
      );
    }
    return (
      <Badge className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
        Preencher
      </Badge>
    );
  };

  return (
    <div
      data-testid="painel-preenchimento-clinico-inteligente"
      className="rounded-xl border border-primary/35 bg-gradient-to-br from-primary/5 via-background to-amber-500/5 p-3 sm:p-4 space-y-3"
    >
      {/* Cabeçalho compacto com opção de recolher */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpandido((v) => !v)}
          className="flex items-center gap-2 text-left min-w-0"
          data-testid="btn-toggle-preenchimento-inteligente"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary shrink-0">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-bold text-foreground">Preenchimento clínico inteligente</span>
              <Badge variant="outline" className="text-[10px] border-primary/35 text-primary">
                {audio.reconhecimentoVozNuvemBloqueado ? 'Texto local • Voz nuvem bloqueada' : 'Texto e Áudio'}
              </Badge>
              {jaAplicouUmaVez && (
                <Badge variant="secondary" className="text-[10px]">
                  Modo complementar pronto
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              Descreva ou dite o caso livremente — organizamos os campos deste modelo sem inventar dados.
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {onIrParaManual && expandido && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px] text-muted-foreground hidden sm:inline-flex"
              onClick={onIrParaManual}
            >
              Preencher manual
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs text-muted-foreground"
            onClick={() => setExpandido((v) => !v)}
          >
            {expandido ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {expandido && (
        <div className="space-y-3">
          {/* Barra de áudio 100% local (Iniciar, Pausar, Continuar, Finalizar, Cancelar, Gravar novamente, Upload) */}
          <div className="flex flex-wrap items-center gap-1.5" data-testid="controles-audio-clinico">
            {audio.estado === 'ocioso' || audio.estado === 'erro' ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs border-primary/40 text-primary hover:bg-primary/10"
                onClick={() => audio.iniciarGravacao()}
                data-testid="btn-audio-clinico-gravar"
              >
                <Mic className="h-3.5 w-3.5 mr-1.5" />
                {audio.reconhecimentoVozNuvemBloqueado
                  ? 'Gravar áudio (reprodução local)'
                  : audio.suportaDitadoNativo
                    ? 'Gravar e ditar (on-device)'
                    : 'Gravar áudio'}
              </Button>
            ) : audio.estado === 'gravando' ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-mono font-semibold">
                  <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                  {audio.tempoFormatado}
                </span>
                {audio.suportaPausa && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => audio.pausarGravacao()}
                    data-testid="btn-audio-clinico-pausar"
                  >
                    <Pause className="h-3.5 w-3.5 mr-1" />
                    Pausar
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  className="h-8 text-xs"
                  onClick={() => audio.finalizarGravacao()}
                  data-testid="btn-audio-clinico-finalizar"
                >
                  <Square className="h-3.5 w-3.5 mr-1" />
                  Finalizar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs text-destructive"
                  onClick={() => audio.cancelarGravacao()}
                  data-testid="btn-audio-clinico-cancelar"
                >
                  Cancelar
                </Button>
              </>
            ) : audio.estado === 'pausado' ? (
              <>
                <Badge variant="outline" className="h-8 px-2.5 text-xs font-mono">
                  Pausado • {audio.tempoFormatado}
                </Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => audio.retomarGravacao()}
                  data-testid="btn-audio-clinico-continuar"
                >
                  <Play className="h-3.5 w-3.5 mr-1" />
                  Continuar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  className="h-8 text-xs"
                  onClick={() => audio.finalizarGravacao()}
                >
                  <Square className="h-3.5 w-3.5 mr-1" />
                  Finalizar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs text-destructive"
                  onClick={() => audio.cancelarGravacao()}
                >
                  Cancelar
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => audio.iniciarGravacao()}
                  data-testid="btn-audio-clinico-regravar"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1" />
                  Gravar novamente
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs text-destructive"
                  onClick={() => audio.cancelarGravacao()}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1" />
                  Descartar áudio
                </Button>
              </>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm,.aac"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  audio.carregarArquivoAudio(file);
                  toast.info('Áudio carregado em memória local apenas para reprodução (sem transcrição automática nem envio externo).');
                }
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() => fileInputRef.current?.click()}
              data-testid="btn-audio-clinico-upload"
            >
              <Upload className="h-3.5 w-3.5 mr-1" />
              Arquivo de áudio
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-xs ml-auto"
              onClick={() => setCaixaAmpliada((v) => !v)}
              data-testid="btn-expandir-caixa-inteligente"
            >
              {caixaAmpliada ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 mr-1" />
                  Reduzir
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 mr-1" />
                  Expandir
                </>
              )}
            </Button>
          </div>

          {/* Player local volátil (LGPD: memória temporária apenas) */}
          {audio.audioCapturado && (
            <div className="rounded-lg border border-border bg-background/80 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Áudio temporário ({audio.audioCapturado.nomeArquivo}) — descartado automaticamente</span>
                <span className="font-mono">{audio.tempoFormatado}</span>
              </div>
              <audio controls src={audio.audioCapturado.url} className="w-full h-9" />
              {!textoLivre.trim() && (
                <p className="text-[11px] text-muted-foreground">
                  Para privacidade LGPD, áudios clínicos não são enviados a servidores externos. Reproduza acima e digite/revise a transcrição abaixo.
                </p>
              )}
            </div>
          )}

          {audio.erroAudio && (
            <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {audio.erroAudio}
            </p>
          )}
          {audio.avisoTranscricao && (
            <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0" />
              {audio.avisoTranscricao}
            </p>
          )}

          {/* Caixa de texto ampla (digitação livre, colagem ou edição da transcrição) */}
          <Textarea
            rows={caixaAmpliada ? 9 : 4}
            value={textoLivre}
            onChange={(e) => setTextoLivre(e.target.value)}
            placeholder={
              jaAplicouUmaVez
                ? 'Acrescente informações complementares (ex.: "Acrescente que o procedimento está planejado para o elemento 25" ou "Adicione retorno em 20/12/2026")...'
                : 'Descreva ou dite livremente o caso clínico: diagnóstico, queixa, procedimento planejado ou realizado, elementos dentários, técnica, riscos esclarecidos, alternativas, intercorrências, orientações e retorno...'
            }
            className="text-sm leading-relaxed bg-background"
            data-testid="textarea-preenchimento-clinico-inteligente"
          />

          {/* Ações da seção inteligente */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              100% local • revisável • não inventa dados clínicos
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={!textoLivre && !resultado && !audio.audioCapturado}
                onClick={handleLimpar}
                data-testid="btn-limpar-preenchimento-inteligente"
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                Limpar
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs"
                disabled={!textoLivre.trim()}
                onClick={handleOrganizar}
                data-testid="btn-organizar-informacoes-clinicas"
              >
                <Wand2 className="h-3.5 w-3.5 mr-1.5" />
                Organizar informações
              </Button>
            </div>
          </div>

          {/* Prévia Estruturada Revisável (aceitar, editar ou descartar individualmente!) */}
          {resultado && (
            <div
              className="rounded-xl border border-border bg-card p-3.5 space-y-3 shadow-xs"
              data-testid="previa-preenchimento-clinico-inteligente"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-foreground">
                    Prévia das informações identificadas ({resultado.sugestoes.length})
                  </span>
                  {resultado.estatisticas.correcoesOrtograficas > 0 && (
                    <Badge variant="outline" className="text-[10px]">
                      {resultado.estatisticas.correcoesOrtograficas} ajuste(s) ortográfico(s)
                    </Badge>
                  )}
                  {resultado.modoComplementarDetectado && (
                    <Badge variant="secondary" className="text-[10px]">
                      Complementação incremental
                    </Badge>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs text-muted-foreground"
                  onClick={() => setResultado(null)}
                >
                  Descartar prévia
                </Button>
              </div>

              {/* Alertas de segurança clínica / contradições */}
              {resultado.alertas.length > 0 && (
                <div className="space-y-1.5" data-testid="alertas-clinicos-inteligente">
                  {resultado.alertas.map((al) => (
                    <div
                      key={al.id}
                      className={`rounded-lg border p-2.5 text-xs flex items-start gap-2 ${
                        al.severidade === 'contradicao'
                          ? 'border-rose-500/45 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                          : al.severidade === 'atencao'
                          ? 'border-amber-500/45 bg-amber-50/70 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200'
                          : 'border-blue-500/35 bg-blue-50/60 dark:bg-blue-950/25 text-blue-950 dark:text-blue-200'
                      }`}
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">{al.titulo}</p>
                        <p className="opacity-90">{al.descricao}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Lista editável de campos propostos */}
              {resultado.sugestoes.length > 0 && (
                <div className="space-y-2.5">
                  {resultado.sugestoes.map((s) => {
                    const marcado = Boolean(aceitos[s.id]);
                    return (
                      <div
                        key={s.id}
                        data-testid={`sugestao-clinica-${s.chave}`}
                        className={`rounded-lg border p-2.5 space-y-2 transition-colors ${
                          marcado ? 'border-primary/40 bg-primary/5' : 'border-border/70 bg-muted/20 opacity-80'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-foreground">
                            <Checkbox
                              checked={marcado}
                              onCheckedChange={(v) =>
                                setAceitos((prev) => ({ ...prev, [s.id]: Boolean(v) }))
                              }
                              data-testid={`checkbox-sugestao-${s.chave}`}
                            />
                            <span>
                              {s.label}
                              {s.obrigatorio && <span className="text-rose-600 ml-0.5">*</span>}
                            </span>
                          </label>
                          {badgePorAcao(s)}
                        </div>

                        {s.valorAtual && (
                          <p className="text-[11px] text-muted-foreground">
                            <strong>Valor atual:</strong> {s.valorAtual}
                          </p>
                        )}

                        {s.tipo === 'textarea' ? (
                          <Textarea
                            rows={2}
                            value={valoresEditados[s.id] ?? s.valorProposto}
                            onChange={(e) =>
                              setValoresEditados((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                            className="text-xs bg-background"
                            data-testid={`edit-sugestao-${s.chave}`}
                          />
                        ) : (
                          <Input
                            value={valoresEditados[s.id] ?? s.valorProposto}
                            onChange={(e) =>
                              setValoresEditados((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                            className="h-8 text-xs bg-background"
                            data-testid={`edit-sugestao-${s.chave}`}
                          />
                        )}

                        {s.avisoCampo && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300">{s.avisoCampo}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Campos obrigatórios ainda não informados */}
              {resultado.camposObrigatoriosAindaFaltantes.length > 0 && (
                <div
                  className="rounded-lg border border-amber-500/35 bg-amber-50/40 dark:bg-amber-950/20 p-2.5 text-[11px] text-amber-900 dark:text-amber-200"
                  data-testid="obrigatorios-faltantes-inteligente"
                >
                  <strong>Campos obrigatórios não informados no texto:</strong>{' '}
                  {resultado.camposObrigatoriosAindaFaltantes.map((c) => c.label).join(', ')}.
                </div>
              )}

              {resultado.sugestoes.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-border/60">
                  <Button
                    type="button"
                    size="sm"
                    disabled={qtdSelecionados === 0}
                    onClick={handleAplicarSelecionados}
                    data-testid="btn-aplicar-campos-inteligente"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                    Aplicar informações selecionadas ({qtdSelecionados})
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PreenchimentoClinicoInteligentePanel;
