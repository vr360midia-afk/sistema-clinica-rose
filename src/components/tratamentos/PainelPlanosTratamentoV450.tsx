import React, { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileSignature,
  History,
  Layers,
  Loader2,
  PauseCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useProcedimentos } from '@/hooks/useProcedimentos';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { useCentralDocumentosClinicos } from '@/hooks/useCentralDocumentosClinicos';
import {
  LABELS_STATUS_ASSINATURA_DOC,
  LABELS_STATUS_PROCEDIMENTO,
  LABELS_TIPO_VALOR,
  SUGESTOES_ETAPAS_ILUSTRATIVAS,
  agruparPorPlanosDeTratamento,
  calcularProgressoProcedimento,
  criarNovaEtapaPadrao,
  gerarPreviaConferenciaHistorica,
} from '@/utils/integracaoClinicaEngine';
import type {
  EtapaProcedimento,
  ProcedimentoTratamento,
  StatusProcedimentoTratamento,
  TipoRegistroLenteRestauracao,
  TipoValorProcedimento,
} from '@/types/tratamento';

interface PainelPlanosTratamentoV450Props {
  patient: any;
  onAbrirRegistrarAtendimento?: (ctx?: {
    orcamentoId?: string | null;
    procedimentoId?: string | null;
    etapaId?: string | null;
  }) => void;
  onEmitirCienciaEtapaOuSessao?: (ctx: {
    modalidade: 'individual_etapa' | 'consolidada_sessao';
    procedimento: ProcedimentoTratamento;
    etapa?: EtapaProcedimento | null;
    sessaoId?: string | null;
  }) => void;
  onGerarOrcamentoDeSelecionados?: (procs: ProcedimentoTratamento[]) => void;
}

const badgeStatusProc = (st: StatusProcedimentoTratamento): string => {
  switch (st) {
    case 'concluido':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'em_tratamento':
    case 'parcialmente_realizado':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
    case 'suspenso':
    case 'pausado':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40';
    case 'cancelado':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    case 'pre_existente':
      return 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30';
    default:
      return 'bg-muted text-muted-foreground border-border';
  }
};

const formatarDataBr = (iso?: string | null): string => {
  if (!iso) return '—';
  const p = String(iso).slice(0, 10);
  const [y, m, d] = p.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

export const PainelPlanosTratamentoV450: React.FC<PainelPlanosTratamentoV450Props> = ({
  patient,
  onAbrirRegistrarAtendimento,
  onEmitirCienciaEtapaOuSessao,
  onGerarOrcamentoDeSelecionados,
}) => {
  const { user } = useAuth();
  const { procedimentos: catalogo } = useProcedimentos();
  const {
    procedimentos,
    isLoading,
    isSyncing,
    sincronizarOrcamento,
    criarProcedimentoClinico,
    atualizarEtapas,
    atualizarStatusProcedimento,
  } = useTratamentos(patient?.id);
  const { orcamentos } = useOrcamentos(patient?.id);
  const { documentos: docsCentral } = useCentralDocumentosClinicos(patient?.id, true);

  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [expandidoIds, setExpandidoIds] = useState<Record<string, boolean>>({});
  const [selecionadosParaOrcamento, setSelecionadosParaOrcamento] = useState<string[]>([]);

  // Modal: Novo procedimento clínico (SEM valor obrigatório!)
  const [novoProcOpen, setNovoProcOpen] = useState(false);
  const [nomeProc, setNomeProc] = useState('');
  const [procCatalogoId, setProcCatalogoId] = useState<string>('personalizado');
  const [tipoValor, setTipoValor] = useState<TipoValorProcedimento>('nao_informado');
  const [valorOpcional, setValorOpcional] = useState('');
  const [qtdProc, setQtdProc] = useState('1');
  const [elementosTxt, setElementosTxt] = useState('');
  const [regiaoTxt, setRegiaoTxt] = useState('');
  const [statusInicial, setStatusInicial] = useState<StatusProcedimentoTratamento>('nao_iniciado');
  const [obsProc, setObsProc] = useState('');
  const [registrarLenteRestauracao, setRegistrarLenteRestauracao] = useState(false);
  const [tipoLenteRest, setTipoLenteRest] = useState<TipoRegistroLenteRestauracao>('preexistente');
  const [materialLenteRest, setMaterialLenteRest] = useState('Resina composta');
  const [etapasNovo, setEtapasNovo] = useState<EtapaProcedimento[]>([]);
  const [novaEtapaTitulo, setNovaEtapaTitulo] = useState('');
  const [salvandoNovo, setSalvandoNovo] = useState(false);

  // Modal: Gerenciar etapas de procedimento existente
  const [procEditandoEtapas, setProcEditandoEtapas] = useState<ProcedimentoTratamento | null>(null);
  const [etapasEdit, setEtapasEdit] = useState<EtapaProcedimento[]>([]);
  const [tituloNovaEtapaEdit, setTituloNovaEtapaEdit] = useState('');
  const [descNovaEtapaEdit, setDescNovaEtapaEdit] = useState('');
  const [salvandoEtapas, setSalvandoEtapas] = useState(false);

  // Modal: Conferência histórica controlada (Seção 25)
  const [historicoModalOpen, setHistoricoModalOpen] = useState(false);

  const orcamentosAprovados = useMemo(
    () => (orcamentos || []).filter((o) => o.status === 'aprovado'),
    [orcamentos]
  );

  const previaHistorica = useMemo(
    () =>
      gerarPreviaConferenciaHistorica({
        orcamentosAprovados: orcamentosAprovados.map((o) => ({
          id: o.id,
          pacienteId: o.pacienteId,
          pacienteNome: o.pacienteNome || patient?.nome,
          titulo: o.titulo,
          contratoId: o.contratoId || null,
          total: o.total,
          itens: o.itens || [],
        })),
        tratamentosExistentes: procedimentos,
      }),
    [orcamentosAprovados, procedimentos, patient?.nome]
  );

  const orcamentosPendentesSync = useMemo(
    () => previaHistorica.filter((h) => h.itensPendentesVinculo > 0),
    [previaHistorica]
  );

  const procedimentosFiltrados = useMemo(() => {
    return (procedimentos || []).filter((p) => {
      if (filtroStatus === 'todos') return true;
      if (filtroStatus === 'a_realizar') return p.status === 'nao_iniciado';
      if (filtroStatus === 'iniciado')
        return p.status === 'em_tratamento' || p.status === 'parcialmente_realizado';
      if (filtroStatus === 'realizado') return p.status === 'concluido';
      if (filtroStatus === 'pre_existente') return p.status === 'pre_existente';
      if (filtroStatus === 'suspenso') return p.status === 'suspenso' || p.status === 'pausado';
      if (filtroStatus === 'cancelado') return p.status === 'cancelado';
      return true;
    });
  }, [procedimentos, filtroStatus]);

  const planosAgrupados = useMemo(
    () => agruparPorPlanosDeTratamento(procedimentosFiltrados, orcamentosAprovados),
    [procedimentosFiltrados, orcamentosAprovados]
  );

  const resetFormNovo = () => {
    setNomeProc('');
    setProcCatalogoId('personalizado');
    setTipoValor('nao_informado');
    setValorOpcional('');
    setQtdProc('1');
    setElementosTxt('');
    setRegiaoTxt('');
    setStatusInicial('nao_iniciado');
    setObsProc('');
    setRegistrarLenteRestauracao(false);
    setTipoLenteRest('preexistente');
    setMaterialLenteRest('Resina composta');
    setEtapasNovo([]);
    setNovaEtapaTitulo('');
  };

  const handleSalvarNovoProcedimento = async () => {
    if (!nomeProc.trim()) {
      toast.error('Informe o nome do procedimento clínico.');
      return;
    }
    setSalvandoNovo(true);
    try {
      const elems = Array.from(
        new Set(
          (elementosTxt.match(/\b(1[1-8]|2[1-8]|3[1-8]|4[1-8]|5[1-5]|6[1-5]|7[1-5]|8[1-5])\b/g) || [])
        )
      );
      const valNum =
        tipoValor === 'contratado' || tipoValor === 'adicional_cobrado'
          ? Number(String(valorOpcional).replace(/\./g, '').replace(',', '.')) || null
          : null;

      await criarProcedimentoClinico({
        procedimento_nome: nomeProc.trim(),
        procedimento_id: procCatalogoId !== 'personalizado' ? procCatalogoId : null,
        origem_clinica: statusInicial === 'pre_existente' ? 'pre_existente' : 'ficha_clinica',
        tipo_valor: tipoValor,
        valor_aprovado: valNum,
        quantidade: Math.max(parseInt(qtdProc, 10) || 1, 1),
        elementos_dentarios: elems,
        regiao: regiaoTxt.trim() || null,
        status: statusInicial,
        observacoes: obsProc.trim() || null,
        etapas: etapasNovo,
        condicao_lente_restauracao: registrarLenteRestauracao
          ? {
              tipo_registro: tipoLenteRest,
              material: materialLenteRest.trim() || undefined,
              elementos: elems,
              data_registro: new Date().toISOString().slice(0, 10),
              observacoes: obsProc.trim() || undefined,
              historico: [
                {
                  data: new Date().toISOString().slice(0, 10),
                  tipo_registro: tipoLenteRest,
                  descricao: `${nomeProc.trim()} (${materialLenteRest.trim() || 'Clínico'})`,
                  profissional: user?.user_metadata?.nome || user?.email || 'Profissional',
                },
              ],
            }
          : null,
      });

      toast.success('Procedimento clínico adicionado à Ficha Clínica (nenhuma cobrança financeira gerada).');
      resetFormNovo();
      setNovoProcOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao adicionar procedimento clínico.');
    } finally {
      setSalvandoNovo(false);
    }
  };

  const abrirEditorEtapas = (proc: ProcedimentoTratamento) => {
    setProcEditandoEtapas(proc);
    setEtapasEdit(Array.isArray(proc.etapas) ? [...proc.etapas] : []);
    setTituloNovaEtapaEdit('');
    setDescNovaEtapaEdit('');
  };

  const moverEtapa = (idx: number, dir: -1 | 1) => {
    const alvo = idx + dir;
    if (alvo < 0 || alvo >= etapasEdit.length) return;
    const copia = [...etapasEdit];
    const tmp = copia[idx];
    copia[idx] = copia[alvo];
    copia[alvo] = tmp;
    setEtapasEdit(copia.map((e, i) => ({ ...e, ordem: i + 1 })));
  };

  const salvarEtapasEditadas = async () => {
    if (!procEditandoEtapas) return;
    setSalvandoEtapas(true);
    try {
      await atualizarEtapas(procEditandoEtapas.id, etapasEdit);
      toast.success('Etapas personalizadas atualizadas.');
      setProcEditandoEtapas(null);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao atualizar etapas.');
    } finally {
      setSalvandoEtapas(false);
    }
  };

  const statusDocPorProc = (proc: ProcedimentoTratamento): string => {
    const docRel = (docsCentral || []).find(
      (d) =>
        d.tratamentoProcedimentoId === proc.id ||
        (proc.sessoes || []).some((s) => s.documento_ciencia_id === d.id)
    );
    if (docRel) return LABELS_STATUS_ASSINATURA_DOC[docRel.status] || docRel.status;
    if ((proc.sessoes || []).length > 0) return LABELS_STATUS_ASSINATURA_DOC.documento_nao_emitido;
    return 'Sem atendimento registrado';
  };

  const toggleSelecaoOrcamento = (id: string) => {
    setSelecionadosParaOrcamento((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-4" data-testid="painel-planos-tratamento-v450">
      {/* Cabeçalho de ações integradas */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-2xl border border-border bg-card p-3.5 sm:p-4">
        <div className="space-y-0.5">
          <h3 className="text-sm sm:text-base font-bold text-foreground flex items-center gap-2">
            <Layers className="h-4 w-4 text-primary shrink-0" />
            Planos de Tratamento, Etapas e Sessões
          </h3>
          <p className="text-xs text-muted-foreground">
            Procedimentos contratados de orçamentos aprovados e registros clínicos sem valor obrigatório — progresso independente do pagamento.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              resetFormNovo();
              setNovoProcOpen(true);
            }}
            data-testid="btn-novo-proc-clinico-v450"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Procedimento clínico
          </Button>
          {onAbrirRegistrarAtendimento && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onAbrirRegistrarAtendimento()}
              data-testid="btn-iniciar-atendimento-da-ficha"
            >
              <Stethoscope className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Registrar Atendimento
            </Button>
          )}
          {previaHistorica.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-xs"
              onClick={() => setHistoricoModalOpen(true)}
              data-testid="btn-conferencia-historica-v450"
            >
              <History className="h-3.5 w-3.5 mr-1" />
              Conferir históricos ({previaHistorica.length})
            </Button>
          )}
        </div>
      </div>

      {/* Pendência recuperável de sincronização com orçamentos aprovados */}
      {orcamentosPendentesSync.length > 0 && (
        <div
          className="rounded-xl border border-amber-500/45 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          data-testid="banner-pendencia-sync-orcamentos"
        >
          <div className="text-xs text-amber-950 dark:text-amber-200 space-y-0.5">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              {orcamentosPendentesSync.length} orçamento(s) aprovado(s) com itens ainda não vinculados à Ficha Clínica
            </p>
            <p className="opacity-90">
              Você pode conferir os itens antes de importar ou sincronizar agora sem duplicar contratos ou financeiro.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() => setHistoricoModalOpen(true)}
            >
              Prévia controlada
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              disabled={isSyncing}
              onClick={async () => {
                for (const h of orcamentosPendentesSync) {
                  await sincronizarOrcamento(h.orcamentoId);
                }
              }}
              data-testid="btn-sincronizar-pendentes-agora"
            >
              {isSyncing ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5 mr-1" />}
              Sincronizar agora
            </Button>
          </div>
        </div>
      )}

      {/* Barra compacta de filtros clínicos + ação Ficha -> Orçamento */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'todos', label: 'Ficha geral' },
            { id: 'a_realizar', label: 'A realizar' },
            { id: 'iniciado', label: 'Iniciado / Parcial' },
            { id: 'realizado', label: 'Realizado' },
            { id: 'pre_existente', label: 'Pré-existente' },
            { id: 'suspenso', label: 'Suspenso' },
            { id: 'cancelado', label: 'Cancelado' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroStatus(f.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filtroStatus === f.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted/60 text-muted-foreground hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {selecionadosParaOrcamento.length > 0 && onGerarOrcamentoDeSelecionados && (
          <Button
            type="button"
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              const escolhidos = procedimentos.filter((p) => selecionadosParaOrcamento.includes(p.id));
              onGerarOrcamentoDeSelecionados(escolhidos);
              setSelecionadosParaOrcamento([]);
            }}
            data-testid="btn-gerar-orcamento-selecionados-v450"
          >
            Gerar orçamento ({selecionadosParaOrcamento.length} selecionado{selecionadosParaOrcamento.length > 1 ? 's' : ''})
          </Button>
        )}
      </div>

      {/* Lista agrupada por múltiplos planos de tratamento (Seção 7) */}
      {isLoading ? (
        <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando planos e procedimentos clínicos...
        </div>
      ) : planosAgrupados.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-7 text-center space-y-2.5">
            <Layers className="h-7 w-7 mx-auto text-muted-foreground/60" />
            <p className="text-sm font-medium">Nenhum procedimento estruturado neste filtro</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Ao aprovar qualquer orçamento, os procedimentos são incorporados automaticamente aqui. Você também pode adicionar procedimentos clínicos sem valor obrigatório.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {planosAgrupados.map((plano) => (
            <div
              key={plano.chavePlano}
              className="rounded-2xl border border-border bg-card/70 p-3.5 sm:p-4 space-y-3"
              data-testid={`plano-tratamento-grupo-${plano.orcamentoId || 'avulso'}`}
            >
              {/* Cabeçalho do Plano de Tratamento */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-foreground">{plano.titulo}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {plano.statusPlano === 'ativo'
                        ? 'Tratamento ativo'
                        : plano.statusPlano === 'concluido'
                        ? 'Tratamento concluído'
                        : plano.statusPlano === 'suspenso'
                        ? 'Suspenso'
                        : 'Acompanhamento avulso'}
                    </Badge>
                    {plano.contratoId && (
                      <Badge variant="secondary" className="text-[10px] font-mono">
                        Contrato vinculado
                      </Badge>
                    )}
                    {plano.temDivergenciaContrato && (
                      <Badge className="text-[10px] bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30">
                        Divergência orçamento × contrato (revisar)
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {plano.procedimentosConcluidos}/{plano.totalProcedimentos} procedimentos concluídos •{' '}
                    {plano.sessoesRealizadas} {plano.sessoesRealizadas === 1 ? 'sessão realizada' : 'sessões realizadas'}
                    {plano.dataAprovacao ? ` • Aprovado em ${formatarDataBr(plano.dataAprovacao)}` : ''}
                  </p>
                </div>

                {onAbrirRegistrarAtendimento && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs shrink-0"
                    onClick={() => onAbrirRegistrarAtendimento({ orcamentoId: plano.orcamentoId })}
                  >
                    <Stethoscope className="h-3.5 w-3.5 mr-1 text-primary" />
                    Atender este plano
                  </Button>
                )}
              </div>

              {/* Procedimentos do Plano */}
              <div className="space-y-2.5">
                {plano.procedimentos.map((proc) => {
                  const prog = calcularProgressoProcedimento(proc);
                  const aberto = Boolean(expandidoIds[proc.id]);
                  const etapas = Array.isArray(proc.etapas) ? proc.etapas : [];
                  const sessoes = Array.isArray(proc.sessoes) ? proc.sessoes : [];
                  const elegivelOrcamento =
                    !proc.orcamento_id && proc.status !== 'pre_existente' && proc.status !== 'cancelado';

                  return (
                    <div
                      key={proc.id}
                      className="rounded-xl border border-border/80 bg-background p-3 space-y-2.5"
                      data-testid={`proc-ficha-card-${proc.id}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {elegivelOrcamento && onGerarOrcamentoDeSelecionados && (
                            <input
                              type="checkbox"
                              checked={selecionadosParaOrcamento.includes(proc.id)}
                              onChange={() => toggleSelecaoOrcamento(proc.id)}
                              className="mt-1 h-4 w-4 rounded border-border accent-primary cursor-pointer"
                              title="Selecionar para compor orçamento"
                            />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-semibold text-foreground">{proc.procedimento_nome}</span>
                              <Badge className={`text-[10px] ${badgeStatusProc(proc.status)}`}>
                                {LABELS_STATUS_PROCEDIMENTO[proc.status] || proc.status}
                              </Badge>
                              <Badge variant="outline" className="text-[10px]">
                                {LABELS_TIPO_VALOR[proc.tipo_valor || 'contratado']}
                              </Badge>
                              {proc.condicao_lente_restauracao && (
                                <Badge variant="secondary" className="text-[10px] bg-amber-500/15 text-amber-800 dark:text-amber-300">
                                  <Sparkles className="h-2.5 w-2.5 mr-1" />
                                  Lentes/Rest.: {proc.condicao_lente_restauracao.tipo_registro}
                                </Badge>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                              {proc.elementos_dentarios && proc.elementos_dentarios.length > 0 && (
                                <span>Elementos: <strong>{proc.elementos_dentarios.join(', ')}</strong></span>
                              )}
                              {proc.regiao && <span>Região: {proc.regiao}</span>}
                              <span>
                                Qtd: {prog.quantidadeRealizada}/{prog.quantidadePrevista} (restante: {prog.quantidadeRestante})
                              </span>
                              <span>Assinatura: <strong>{statusDocPorProc(proc)}</strong></span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setExpandidoIds((prev) => ({ ...prev, [proc.id]: !prev[proc.id] }))}
                          className="h-8 w-8 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground shrink-0"
                          aria-label="Expandir detalhes do procedimento"
                          data-testid={`btn-expandir-proc-${proc.id}`}
                        >
                          {aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </button>
                      </div>

                      {/* Barra de Progresso Clínico Objetivo (SEM percentuais fictícios!) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground font-medium">{prog.resumoTexto}</span>
                          {prog.percentualObjetivo !== null && (
                            <span className="font-semibold text-primary">{prog.percentualObjetivo}%</span>
                          )}
                        </div>
                        {prog.percentualObjetivo !== null && (
                          <Progress value={prog.percentualObjetivo} className="h-1.5" />
                        )}
                      </div>

                      {/* Detalhes expansíveis: Etapas + Sessões + Ações */}
                      {aberto && (
                        <div className="pt-2.5 border-t border-border/60 space-y-3 text-xs">
                          {proc.observacoes && (
                            <p className="text-muted-foreground bg-muted/30 rounded-lg p-2">
                              <strong>Observações:</strong> {proc.observacoes}
                            </p>
                          )}

                          {/* Etapas Personalizadas */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-foreground">
                                Etapas personalizadas ({etapas.length})
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => abrirEditorEtapas(proc)}
                                data-testid={`btn-gerenciar-etapas-${proc.id}`}
                              >
                                <Plus className="h-3 w-3 mr-1" />
                                Gerenciar etapas
                              </Button>
                            </div>
                            {etapas.length === 0 ? (
                              <p className="text-[11px] text-muted-foreground">
                                Procedimento simples sem subdivisões (adicione etapas se desejar acompanhar passo a passo).
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                {etapas.map((et) => (
                                  <div
                                    key={et.id}
                                    className="rounded-lg border border-border/70 bg-muted/20 p-2 flex flex-wrap items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-medium text-foreground">
                                        {et.ordem}. {et.titulo}
                                      </p>
                                      {et.descricao && (
                                        <p className="text-[11px] text-muted-foreground">{et.descricao}</p>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <Badge variant="outline" className="text-[10px]">
                                        {et.status}
                                      </Badge>
                                      {et.status !== 'concluida' && onAbrirRegistrarAtendimento && (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          className="h-7 px-2 text-[11px] text-primary"
                                          onClick={() =>
                                            onAbrirRegistrarAtendimento({
                                              orcamentoId: proc.orcamento_id,
                                              procedimentoId: proc.id,
                                              etapaId: et.id,
                                            })
                                          }
                                        >
                                          Executar em atendimento
                                        </Button>
                                      )}
                                      {et.status === 'concluida' && onEmitirCienciaEtapaOuSessao && (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          className="h-7 px-2 text-[11px] text-amber-700 dark:text-amber-400"
                                          onClick={() =>
                                            onEmitirCienciaEtapaOuSessao({
                                              modalidade: 'individual_etapa',
                                              procedimento: proc,
                                              etapa: et,
                                            })
                                          }
                                        >
                                          <FileSignature className="h-3 w-3 mr-1" />
                                          Ciência da etapa
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Sessões registradas */}
                          <div className="space-y-1.5">
                            <span className="font-semibold text-foreground">
                              Histórico de sessões ({sessoes.length})
                            </span>
                            {sessoes.length === 0 ? (
                              <p className="text-[11px] text-muted-foreground">
                                Nenhuma sessão clínica registrada ainda.
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                {sessoes.map((s) => (
                                  <div
                                    key={s.id}
                                    className="rounded-lg border border-border/70 p-2 flex flex-wrap items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0 space-y-0.5">
                                      <p className="font-medium">
                                        Sessão #{s.numero_sessao} • {formatarDataBr(s.data_realizada || s.data_prevista)} — {s.profissional_nome}
                                      </p>
                                      {s.evolucao_clinica && (
                                        <p className="text-[11px] text-muted-foreground line-clamp-2">
                                          {s.evolucao_clinica}
                                        </p>
                                      )}
                                    </div>
                                    {onEmitirCienciaEtapaOuSessao && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 text-[11px]"
                                        onClick={() =>
                                          onEmitirCienciaEtapaOuSessao({
                                            modalidade: 'consolidada_sessao',
                                            procedimento: proc,
                                            sessaoId: s.id,
                                          })
                                        }
                                      >
                                        <FileSignature className="h-3 w-3 mr-1" />
                                        Ciência da sessão
                                      </Button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Ações rápidas do procedimento */}
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
                            {onAbrirRegistrarAtendimento && proc.status !== 'cancelado' && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() =>
                                  onAbrirRegistrarAtendimento({
                                    orcamentoId: proc.orcamento_id,
                                    procedimentoId: proc.id,
                                  })
                                }
                              >
                                <Stethoscope className="h-3 w-3 mr-1" />
                                Registrar sessão
                              </Button>
                            )}
                            {proc.status !== 'suspenso' && proc.status !== 'concluido' && proc.status !== 'cancelado' && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => atualizarStatusProcedimento(proc.id, 'suspenso', 'Suspenso temporariamente pela profissional')}
                              >
                                <PauseCircle className="h-3 w-3 mr-1" />
                                Suspender
                              </Button>
                            )}
                            {proc.status !== 'cancelado' && proc.status !== 'concluido' && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs text-destructive"
                                onClick={() =>
                                  atualizarStatusProcedimento(
                                    proc.id,
                                    'cancelado',
                                    'Cancelamento clínico registrado na Ficha Clínica'
                                  )
                                }
                              >
                                <XCircle className="h-3 w-3 mr-1" />
                                Cancelar
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL: ADICIONAR PROCEDIMENTO CLÍNICO SEM VALOR OBRIGATÓRIO (Seção 5 + Seção 8 + Seção 14) */}
      <Dialog open={novoProcOpen} onOpenChange={setNovoProcOpen}>
        <DialogContent mobileFullScreen className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="modal-novo-proc-clinico-v450">
          <DialogHeader>
            <DialogTitle>Adicionar Procedimento Clínico</DialogTitle>
            <DialogDescription>
              Para acompanhamento e documentação clínica. Valor financeiro é opcional e nenhum lançamento financeiro será gerado.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Selecionar do catálogo (opcional)</Label>
                <Select
                  value={procCatalogoId}
                  onValueChange={(v) => {
                    setProcCatalogoId(v);
                    const found = (catalogo || []).find((c) => c.id === v);
                    if (found) setNomeProc(found.nome);
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Procedimento personalizado (sem cadastrar no catálogo)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="personalizado">Procedimento personalizado (livre)</SelectItem>
                    {(catalogo || []).filter((c) => c.ativo).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold">Nome do procedimento clínico *</Label>
                <Input
                  value={nomeProc}
                  onChange={(e) => setNomeProc(e.target.value)}
                  placeholder="Ex.: Avaliação estética, Polimento semestral, Registro fotográfico, Lentes em resina..."
                  data-testid="input-nome-proc-clinico-v450"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Classificação comercial / valor</Label>
                <Select value={tipoValor} onValueChange={(v) => setTipoValor(v as TipoValorProcedimento)}>
                  <SelectTrigger className="h-9 text-xs" data-testid="select-tipo-valor-v450">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nao_informado">Valor não informado (somente clínico)</SelectItem>
                    <SelectItem value="gratuito">Procedimento gratuito / cortesia</SelectItem>
                    <SelectItem value="contratado">Procedimento contratado</SelectItem>
                    <SelectItem value="adicional_cobrado">Procedimento adicional com cobrança</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {(tipoValor === 'contratado' || tipoValor === 'adicional_cobrado') ? (
                <div className="space-y-1">
                  <Label className="text-xs">Valor estimado (R$ — opcional)</Label>
                  <Input
                    value={valorOpcional}
                    onChange={(e) => setValorOpcional(e.target.value)}
                    placeholder="Ex.: 1500,00"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label className="text-xs">Status clínico inicial</Label>
                  <Select value={statusInicial} onValueChange={(v) => setStatusInicial(v as StatusProcedimentoTratamento)}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nao_iniciado">A realizar</SelectItem>
                      <SelectItem value="em_tratamento">Iniciado</SelectItem>
                      <SelectItem value="pre_existente">Condição pré-existente</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Elementos dentários (FDI)</Label>
                <Input
                  value={elementosTxt}
                  onChange={(e) => setElementosTxt(e.target.value)}
                  placeholder="Ex.: 13, 12, 11, 21, 22, 23"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Região</Label>
                  <Input
                    value={regiaoTxt}
                    onChange={(e) => setRegiaoTxt(e.target.value)}
                    placeholder="Ex.: Arcada superior"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Quantidade</Label>
                  <Input
                    type="number"
                    min={1}
                    value={qtdProc}
                    onChange={(e) => setQtdProc(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Integração de Lentes e Restaurações na Ficha Clínica (Seção 14) */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={registrarLenteRestauracao}
                  onChange={(e) => setRegistrarLenteRestauracao(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <span>Vincular ao histórico de Lentes & Restaurações por elemento dentário</span>
              </label>
              {registrarLenteRestauracao && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Select value={tipoLenteRest} onValueChange={(v) => setTipoLenteRest(v as TipoRegistroLenteRestauracao)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="preexistente">Condição preexistente</SelectItem>
                      <SelectItem value="planejado">Tratamento planejado</SelectItem>
                      <SelectItem value="contratado">Tratamento contratado</SelectItem>
                      <SelectItem value="realizado">Procedimento realizado</SelectItem>
                      <SelectItem value="manutencao">Manutenção preventiva</SelectItem>
                      <SelectItem value="reparo">Reparo</SelectItem>
                      <SelectItem value="substituicao">Substituição</SelectItem>
                      <SelectItem value="remocao">Remoção</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    className="h-8 text-xs"
                    value={materialLenteRest}
                    onChange={(e) => setMaterialLenteRest(e.target.value)}
                    placeholder="Material (ex.: Resina composta, Porcelana)"
                  />
                </div>
              )}
            </div>

            {/* Divisão opcional em etapas personalizadas */}
            <div className="rounded-xl border border-border/80 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold">Dividir em etapas (opcional)</Label>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() =>
                      setEtapasNovo(
                        SUGESTOES_ETAPAS_ILUSTRATIVAS.lentes_resina.map((s, i) =>
                          criarNovaEtapaPadrao(i + 1, s.titulo, s.descricao)
                        )
                      )
                    }
                  >
                    Exemplo 5 etapas (Lentes)
                  </Button>
                </div>
              </div>
              <div className="flex gap-2">
                <Input
                  className="h-8 text-xs"
                  value={novaEtapaTitulo}
                  onChange={(e) => setNovaEtapaTitulo(e.target.value)}
                  placeholder="Adicionar etapa personalizada..."
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs shrink-0"
                  onClick={() => {
                    if (!novaEtapaTitulo.trim()) return;
                    setEtapasNovo((prev) => [...prev, criarNovaEtapaPadrao(prev.length + 1, novaEtapaTitulo)]);
                    setNovaEtapaTitulo('');
                  }}
                >
                  Adicionar
                </Button>
              </div>
              {etapasNovo.length > 0 && (
                <div className="space-y-1">
                  {etapasNovo.map((et, i) => (
                    <div key={et.id} className="flex items-center justify-between text-xs bg-muted/30 rounded-md px-2.5 py-1.5">
                      <span>{i + 1}. {et.titulo}</span>
                      <button
                        type="button"
                        className="text-destructive text-[11px]"
                        onClick={() => setEtapasNovo((prev) => prev.filter((x) => x.id !== et.id))}
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Observações clínicas</Label>
              <Textarea
                rows={2}
                value={obsProc}
                onChange={(e) => setObsProc(e.target.value)}
                placeholder="Detalhes clínicos, planejamento ou achados relevantes..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setNovoProcOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={salvandoNovo}
                onClick={handleSalvarNovoProcedimento}
                data-testid="btn-salvar-proc-clinico-v450"
              >
                {salvandoNovo && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                Salvar na Ficha Clínica
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL: GERENCIAR ETAPAS DE PROCEDIMENTO EXISTENTE */}
      <Dialog open={Boolean(procEditandoEtapas)} onOpenChange={(o) => !o && setProcEditandoEtapas(null)}>
        <DialogContent mobileFullScreen className="max-w-xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Etapas — {procEditandoEtapas?.procedimento_nome}</DialogTitle>
            <DialogDescription>
              Adicione, reordene, suspenda ou cancele etapas. Etapas já formalizadas são preservadas contra alteração retroativa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() =>
                  setEtapasEdit((prev) => [
                    ...prev,
                    ...SUGESTOES_ETAPAS_ILUSTRATIVAS.lentes_resina.map((s, i) =>
                      criarNovaEtapaPadrao(prev.length + i + 1, s.titulo, s.descricao)
                    ),
                  ])
                }
              >
                Carregar exemplo 5 etapas (Lentes)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() =>
                  setEtapasEdit((prev) => [
                    ...prev,
                    ...SUGESTOES_ETAPAS_ILUSTRATIVAS.implante_dentario.map((s, i) =>
                      criarNovaEtapaPadrao(prev.length + i + 1, s.titulo, s.descricao)
                    ),
                  ])
                }
              >
                Carregar exemplo 5 etapas (Implante)
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                className="h-8 text-xs"
                value={tituloNovaEtapaEdit}
                onChange={(e) => setTituloNovaEtapaEdit(e.target.value)}
                placeholder="Título da nova etapa *"
              />
              <div className="flex gap-1.5">
                <Input
                  className="h-8 text-xs"
                  value={descNovaEtapaEdit}
                  onChange={(e) => setDescNovaEtapaEdit(e.target.value)}
                  placeholder="Descrição (opcional)"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs shrink-0"
                  onClick={() => {
                    if (!tituloNovaEtapaEdit.trim()) return;
                    setEtapasEdit((prev) => [
                      ...prev,
                      criarNovaEtapaPadrao(prev.length + 1, tituloNovaEtapaEdit, descNovaEtapaEdit),
                    ]);
                    setTituloNovaEtapaEdit('');
                    setDescNovaEtapaEdit('');
                  }}
                >
                  Adicionar
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              {etapasEdit.map((et, idx) => (
                <div key={et.id} className="rounded-lg border border-border p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {idx + 1}. {et.titulo} {et.formalizada && <Badge variant="secondary" className="text-[9px] ml-1">Formalizada</Badge>}
                    </p>
                    {et.descricao && <p className="text-[11px] text-muted-foreground">{et.descricao}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={idx === 0} onClick={() => moverEtapa(idx, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={idx === etapasEdit.length - 1} onClick={() => moverEtapa(idx, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    {!et.formalizada && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-destructive text-[11px]"
                        onClick={() => setEtapasEdit((prev) => prev.filter((x) => x.id !== et.id))}
                      >
                        Remover
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setProcEditandoEtapas(null)}>
                Fechar
              </Button>
              <Button type="button" size="sm" disabled={salvandoEtapas} onClick={salvarEtapasEditadas}>
                {salvandoEtapas && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                Salvar etapas
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL: CONFERÊNCIA CONTROLADA DE ORÇAMENTOS HISTÓRICOS (Seção 25) */}
      <Dialog open={historicoModalOpen} onOpenChange={setHistoricoModalOpen}>
        <DialogContent mobileFullScreen className="max-w-2xl max-h-[88vh] overflow-y-auto" data-testid="modal-conferencia-historica-v450">
          <DialogHeader>
            <DialogTitle>Conferência Controlada — Orçamentos Aprovados</DialogTitle>
            <DialogDescription>
              Auditoria somente leitura. Procedimentos antigos sem evidência clínica aparecem como "Situação a revisar" e só são vinculados mediante sua confirmação explícita.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {previaHistorica.map((item) => (
              <div key={item.orcamentoId} className="rounded-xl border border-border p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-semibold">{item.orcamentoTitulo}</span>
                  <Badge variant={item.itensPendentesVinculo === 0 ? 'secondary' : 'outline'}>
                    {item.itensPendentesVinculo === 0 ? 'Já vinculado à Ficha' : `Situação a revisar (${item.itensPendentesVinculo} pendente(s))`}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  Itens contratados: {item.itensContratados.map((i) => `${i.nome} (${i.quantidade}x)`).join(' • ') || 'Nenhum item clínico'}
                </p>
                {item.possiveisDuplicidades.length > 0 && (
                  <p className="text-amber-700 dark:text-amber-300">
                    ⚠ {item.possiveisDuplicidades.join(' ')}
                  </p>
                )}
                {item.itensPendentesVinculo > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={isSyncing}
                    onClick={() => sincronizarOrcamento(item.orcamentoId)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                    Confirmar vinculação deste orçamento
                  </Button>
                )}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PainelPlanosTratamentoV450;
