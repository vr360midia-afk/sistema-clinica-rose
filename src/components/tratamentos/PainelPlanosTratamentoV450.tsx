import { hojeIsoMaceio } from '@/utils/dateMaceio';
import React, { useEffect, useMemo, useState } from 'react';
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  DollarSign,
  Download,
  Eye,
  FileSignature,
  FileText,
  History,
  Layers,
  Link as LinkIcon,
  Loader2,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useProcedimentos } from '@/hooks/useProcedimentos';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { useDocumentosClinicos } from '@/hooks/useDocumentosClinicos';
import { useCentralDocumentosClinicos } from '@/hooks/useCentralDocumentosClinicos';
import {
  SUGESTOES_ETAPAS_ILUSTRATIVAS,
  agruparPorPlanosDeTratamento,
  calcularProgressoProcedimento,
  criarNovaEtapaPadrao,
  gerarPreviaConferenciaHistorica,
} from '@/utils/integracaoClinicaEngine';
import {
  agruparSessoesPorAtendimento,
  calcularEstadosProcedimentosClinicos,
  calcularResumoComercialFichaClinica,
  isSessaoRealizada,
  montarPayloadMod28AtendimentoUnificado,
  resolverSituacaoDocumentalSessao,
  type SituacaoClinica,
  type SituacaoComercial,
  type SituacaoDocumentalProcedimento,
  type SituacaoFinanceira,
} from '@/utils/fichaClinicaEstadosEngine';
import {
  construirUrlPublicaDocumentoCentral,
  type DocumentoClinicoCentral,
} from '@/utils/centralDocumentosClinicosEngine';
import { gerarCentralDocumentoClinicoPdf } from '@/utils/centralDocumentosClinicosPdf';
import { copiarTextoParaClipboard } from '@/utils/clipboardHelper';
import type {
  EtapaProcedimento,
  ProcedimentoTratamento,
  SessaoTratamento,
  StatusProcedimentoTratamento,
  TipoRegistroLenteRestauracao,
  TipoValorProcedimento,
} from '@/types/tratamento';

export interface PainelPlanosTratamentoV450Props {
  patient: any;
  selectedDentes?: string[];
  refreshTrigger?: number;
  onTabChange?: (tab: string) => void;
  onAbrirRegistrarAtendimento?: (ctx?: {
    orcamentoId?: string | null;
    procedimentoId?: string | null;
    etapaId?: string | null;
    atendimentoGrupoId?: string | null;
  }) => void;
  onEmitirCienciaUnificada?: (payload: ReturnType<typeof montarPayloadMod28AtendimentoUnificado>) => void;
  onAbrirDocumentoExistente?: (doc: DocumentoClinicoCentral) => void;
  onGerarOrcamentoDeSelecionados?: (procs: ProcedimentoTratamento[]) => void;
}

const badgeClinicaClass = (st: SituacaoClinica): string => {
  switch (st) {
    case 'concluido':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35';
    case 'em_andamento':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/35';
    case 'a_realizar':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40';
    case 'suspenso':
      return 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/40';
    case 'cancelado':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35';
    case 'pre_existente':
      return 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/35';
    default:
      return 'bg-muted text-muted-foreground border-border';
  }
};

const badgeComercialClass = (st: SituacaoComercial): string => {
  switch (st) {
    case 'contratado':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'contrato_aguardando_assinatura':
    case 'aprovado_contrato_pendente':
      return 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30';
    case 'orcamento_enviado':
    case 'orcamento_elaboracao':
      return 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30';
    case 'sem_cobranca':
      return 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/30';
    default:
      return 'bg-muted/70 text-muted-foreground border-border/70';
  }
};

const badgeFinanceiraClass = (st: SituacaoFinanceira): string => {
  switch (st) {
    case 'quitado':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'com_parcelas_vencidas':
      return 'text-rose-700 dark:text-rose-400 font-semibold';
    case 'parcialmente_pago':
    case 'a_receber':
      return 'text-amber-700 dark:text-amber-400';
    default:
      return 'text-muted-foreground';
  }
};

const badgeDocumentalClass = (st: SituacaoDocumentalProcedimento): string => {
  switch (st) {
    case 'ciencia_assinada':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'aguardando_assinatura':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35';
    case 'recusa_registrada':
    case 'assinatura_indisponivel':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    case 'documento_nao_emitido':
      return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30';
    default:
      return 'bg-muted/60 text-muted-foreground border-border/60';
  }
};

const formatarDataBr = (iso?: string | null): string => {
  if (!iso) return '—';
  const p = String(iso).slice(0, 10);
  const [y, m, d] = p.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

const ATALHOS_SEM_COBRANCA = [
  'Ajuste oclusal',
  'Polimento',
  'Retorno clínico',
  'Remoção de sutura',
  'Avaliação complementar',
  'Manutenção preventiva',
];

export const PainelPlanosTratamentoV450: React.FC<PainelPlanosTratamentoV450Props> = ({
  patient,
  selectedDentes = [],
  refreshTrigger = 0,
  onTabChange,
  onAbrirRegistrarAtendimento,
  onEmitirCienciaUnificada,
  onAbrirDocumentoExistente,
  onGerarOrcamentoDeSelecionados,
}) => {
  const { user, clinicaId } = useAuth();
  const { transacoes } = useDentalSystem();
  const { procedimentos: catalogo } = useProcedimentos();
  const {
    procedimentos,
    isLoading,
    isSyncing,
    recarregar: recarregarProcedimentos,
    sincronizarOrcamento,
    criarProcedimentoClinico,
    atualizarPlanejamento,
    atualizarStatusProcedimento,
    adicionarSessao,
    concluirProcedimento,
    reabrirProcedimento,
    registrarAssinaturaIndisponivel,
  } = useTratamentos(patient?.id);

  // Recarrega instantaneamente quando uma sessão/atendimento ou assinatura MOD-28 for salva pelo pai
  useEffect(() => {
    if (refreshTrigger > 0) {
      void recarregarProcedimentos(true);
    }
  }, [refreshTrigger, recarregarProcedimentos]);
  const { orcamentos } = useOrcamentos(patient?.id);
  const { documentos: docsLegado } = useDocumentosClinicos(patient?.id);
  const { documentos: docsCentral } = useCentralDocumentosClinicos(patient?.id, true);

  const [abaInterna, setAbaInterna] = useState<'procedimentos' | 'atendimentos'>('procedimentos');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [expandidoIds, setExpandidoIds] = useState<Record<string, boolean>>({});
  const [selecionadosParaOrcamento, setSelecionadosParaOrcamento] = useState<string[]>([]);
  const [sessoesSelecionadasAgrupar, setSessoesSelecionadasAgrupar] = useState<string[]>([]);

  // Drawer: Novo procedimento clínico (SEM valor obrigatório!)
  const [novoProcOpen, setNovoProcOpen] = useState(false);
  const [nomeProc, setNomeProc] = useState('');
  const [procCatalogoId, setProcCatalogoId] = useState<string>('personalizado');
  const [tipoValor, setTipoValor] = useState<TipoValorProcedimento>('nao_informado');
  const [valorOpcional, setValorOpcional] = useState('');
  const [qtdProc, setQtdProc] = useState('1');
  const [sessoesEstimadasNovo, setSessoesEstimadasNovo] = useState('');
  const [elementosTxt, setElementosTxt] = useState('');
  const [regiaoTxt, setRegiaoTxt] = useState('');
  const [statusInicial, setStatusInicial] = useState<StatusProcedimentoTratamento>('nao_iniciado');
  const [obsProc, setObsProc] = useState('');
  const [registrarLenteRestauracao, setRegistrarLenteRestauracao] = useState(false);
  const [tipoLenteRest, setTipoLenteRest] = useState<TipoRegistroLenteRestauracao>('planejado');
  const [materialLenteRest, setMaterialLenteRest] = useState('Resina composta');
  const [etapasNovo, setEtapasNovo] = useState<EtapaProcedimento[]>([]);
  const [novaEtapaTitulo, setNovaEtapaTitulo] = useState('');
  const [salvandoNovo, setSalvandoNovo] = useState(false);

  // Modal: Editar planejamento (sessões estimadas, etapas, elementos, observações)
  const [procEditandoPlan, setProcEditandoPlan] = useState<ProcedimentoTratamento | null>(null);
  const [sessoesEstEdit, setSessoesEstEdit] = useState('');
  const [elemsPlanEdit, setElemsPlanEdit] = useState('');
  const [regiaoPlanEdit, setRegiaoPlanEdit] = useState('');
  const [obsPlanEdit, setObsPlanEdit] = useState('');
  const [etapasEdit, setEtapasEdit] = useState<EtapaProcedimento[]>([]);
  const [tituloNovaEtapaEdit, setTituloNovaEtapaEdit] = useState('');
  const [descNovaEtapaEdit, setDescNovaEtapaEdit] = useState('');
  const [salvandoPlan, setSalvandoPlan] = useState(false);

  // Modal: Adicionar sessão planejada
  const [procAddSessaoPlan, setProcAddSessaoPlan] = useState<ProcedimentoTratamento | null>(null);
  const [tituloSessaoPlan, setTituloSessaoPlan] = useState('');
  const [dataSessaoPlan, setDataSessaoPlan] = useState('');
  const [obsSessaoPlan, setObsSessaoPlan] = useState('');
  const [salvandoSessaoPlan, setSalvandoSessaoPlan] = useState(false);

  // Modal: Finalizar procedimento (ação expressa obrigatória — Seção 4)
  const [procParaFinalizar, setProcParaFinalizar] = useState<ProcedimentoTratamento | null>(null);
  const [obsFinalizacao, setObsFinalizacao] = useState('');
  const [finalizando, setFinalizando] = useState(false);

  // Modal: Reabrir procedimento concluído (com justificativa auditada — Seção 5)
  const [procParaReabrir, setProcParaReabrir] = useState<ProcedimentoTratamento | null>(null);
  const [justificativaReabertura, setJustificativaReabertura] = useState('');
  const [reabrindo, setReabrindo] = useState(false);

  // Modal: Suspender / Interromper procedimento
  const [procParaSuspender, setProcParaSuspender] = useState<ProcedimentoTratamento | null>(null);
  const [justificativaSuspensao, setJustificativaSuspensao] = useState('');
  const [suspendendo, setSuspendendo] = useState(false);

  // Modal: Assinatura indisponível com justificativa (Seção 11)
  const [sessaoIndisponivelAlvo, setSessaoIndisponivelAlvo] = useState<{
    sessao: SessaoTratamento;
    procedimento: ProcedimentoTratamento;
  } | null>(null);
  const [justificativaIndisponivel, setJustificativaIndisponivel] = useState('');
  const [salvandoIndisponivel, setSalvandoIndisponivel] = useState(false);

  // Modal: Conferência histórica controlada (individual ou em lote com confirmação explícita — Seção 4)
  const [historicoModalOpen, setHistoricoModalOpen] = useState(false);
  const [orcsSelecionadosLote, setOrcsSelecionadosLote] = useState<string[]>([]);
  const [sincronizandoLote, setSincronizandoLote] = useState(false);

  // Contratos oficiais do paciente
  const contratosPaciente = useMemo(
    () => (docsLegado || []).filter((d) => d.tipo === 'contrato'),
    [docsLegado]
  );

  // Transações financeiras do paciente (fonte oficial única)
  const transacoesPaciente = useMemo(
    () => (transacoes || []).filter((t: any) => !patient?.id || !t?.pacienteId || t.pacienteId === patient.id),
    [transacoes, patient?.id]
  );

  // Motor canônico das 4 situações independentes por procedimento (Seções 1 e 2)
  const estadosPorProc = useMemo(
    () =>
      calcularEstadosProcedimentosClinicos({
        procedimentos: procedimentos || [],
        orcamentos: orcamentos || [],
        contratos: contratosPaciente,
        transacoes: transacoesPaciente,
        documentosCentral: docsCentral || [],
      }),
    [procedimentos, orcamentos, contratosPaciente, transacoesPaciente, docsCentral]
  );

  // Elegibilidade estrita para "Gerar Orçamento" + resumo financeiro discreto (Seção 2)
  const resumoComercial = useMemo(
    () =>
      calcularResumoComercialFichaClinica({
        procedimentos: procedimentos || [],
        estadosPorProc,
        orcamentos: orcamentos || [],
        transacoes: transacoesPaciente,
      }),
    [procedimentos, estadosPorProc, orcamentos, transacoesPaciente]
  );

  // Atendimentos agrupados por identificador de atendimento (Seção 7)
  const atendimentosAgrupados = useMemo(
    () => agruparSessoesPorAtendimento(procedimentos || [], docsCentral || []),
    [procedimentos, docsCentral]
  );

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

  // Contagens por situação clínica para pills
  const contagensClinicas = useMemo(() => {
    const all = procedimentos || [];
    const getSit = (id: string) => estadosPorProc.get(id)?.situacaoClinica;
    return {
      todos: all.length,
      a_realizar: all.filter((p) => {
        const s = getSit(p.id);
        return s === 'a_realizar' || s === 'planejado';
      }).length,
      em_andamento: all.filter((p) => getSit(p.id) === 'em_andamento').length,
      concluido: all.filter((p) => getSit(p.id) === 'concluido').length,
      pre_existente: all.filter((p) => getSit(p.id) === 'pre_existente').length,
      suspenso: all.filter((p) => getSit(p.id) === 'suspenso').length,
    };
  }, [procedimentos, estadosPorProc]);

  const procedimentosFiltrados = useMemo(() => {
    return (procedimentos || []).filter((p) => {
      const st = estadosPorProc.get(p.id)?.situacaoClinica;
      if (filtroStatus === 'a_realizar' && st !== 'a_realizar' && st !== 'planejado') return false;
      if (filtroStatus === 'em_andamento' && st !== 'em_andamento') return false;
      if (filtroStatus === 'concluido' && st !== 'concluido') return false;
      if (filtroStatus === 'pre_existente' && st !== 'pre_existente') return false;
      if (filtroStatus === 'suspenso' && st !== 'suspenso') return false;

      if (selectedDentes.length > 0) {
        const elems = p.elementos_dentarios || [];
        if (!selectedDentes.some((d) => elems.includes(d))) return false;
      }
      return true;
    });
  }, [procedimentos, estadosPorProc, filtroStatus, selectedDentes]);

  const planosAgrupados = useMemo(
    () => agruparPorPlanosDeTratamento(procedimentosFiltrados, orcamentosAprovados),
    [procedimentosFiltrados, orcamentosAprovados]
  );

  const resetFormNovo = (dentesPre?: string[]) => {
    setNomeProc('');
    setProcCatalogoId('personalizado');
    setTipoValor('nao_informado');
    setValorOpcional('');
    setQtdProc('1');
    setSessoesEstimadasNovo('');
    setElementosTxt((dentesPre && dentesPre.length > 0 ? dentesPre : selectedDentes).join(', '));
    setRegiaoTxt('');
    setStatusInicial('nao_iniciado');
    setObsProc('');
    setRegistrarLenteRestauracao(false);
    setTipoLenteRest('planejado');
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
        tipoValor === 'contratado' || tipoValor === 'adicional_cobrado' || (tipoValor === 'nao_informado' && valorOpcional.trim())
          ? Number(String(valorOpcional).replace(/\./g, '').replace(',', '.')) || null
          : tipoValor === 'gratuito'
            ? 0
            : null;
      const estSessoes = parseInt(sessoesEstimadasNovo, 10);

      await criarProcedimentoClinico({
        procedimento_nome: nomeProc.trim(),
        procedimento_id: procCatalogoId !== 'personalizado' ? procCatalogoId : null,
        origem_clinica: statusInicial === 'pre_existente' ? 'pre_existente' : 'ficha_clinica',
        tipo_valor: statusInicial === 'pre_existente' ? 'gratuito' : tipoValor,
        valor_aprovado: valNum,
        quantidade: Math.max(parseInt(qtdProc, 10) || 1, 1),
        sessoes_estimadas: Number.isFinite(estSessoes) && estSessoes >= 1 ? estSessoes : null,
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
              data_registro: hojeIsoMaceio(),
              observacoes: obsProc.trim() || undefined,
              historico: [
                {
                  data: hojeIsoMaceio(),
                  tipo_registro: tipoLenteRest,
                  descricao: `${nomeProc.trim()} (${materialLenteRest.trim() || 'Clínico'})`,
                  profissional: user?.user_metadata?.nome || user?.email || 'Profissional',
                },
              ],
            }
          : null,
      });

      toast.success('Procedimento clínico adicionado (nenhuma cobrança financeira automática foi criada).');
      resetFormNovo();
      setNovoProcOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao adicionar procedimento clínico.');
    } finally {
      setSalvandoNovo(false);
    }
  };

  const abrirEditorPlanejamento = (proc: ProcedimentoTratamento) => {
    setProcEditandoPlan(proc);
    setSessoesEstEdit(proc.sessoes_estimadas ? String(proc.sessoes_estimadas) : '');
    setElemsPlanEdit((proc.elementos_dentarios || []).join(', '));
    setRegiaoPlanEdit(proc.regiao || '');
    setObsPlanEdit(proc.observacoes || '');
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

  const salvarPlanejamentoEditado = async () => {
    if (!procEditandoPlan) return;
    setSalvandoPlan(true);
    try {
      const est = parseInt(sessoesEstEdit, 10);
      const elems = Array.from(
        new Set(
          (elemsPlanEdit.match(/\b(1[1-8]|2[1-8]|3[1-8]|4[1-8]|5[1-5]|6[1-5]|7[1-5]|8[1-5])\b/g) || [])
        )
      );
      await atualizarPlanejamento(procEditandoPlan.id, {
        sessoes_estimadas: Number.isFinite(est) && est >= 1 ? est : null,
        elementos_dentarios: elems,
        regiao: regiaoPlanEdit.trim() || null,
        observacoes: obsPlanEdit.trim() || null,
        etapas: etapasEdit,
      });
      toast.success('Planejamento clínico atualizado.');
      setProcEditandoPlan(null);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao atualizar planejamento.');
    } finally {
      setSalvandoPlan(false);
    }
  };

  const handleSalvarSessaoPlanejada = async () => {
    if (!procAddSessaoPlan) return;
    setSalvandoSessaoPlan(true);
    try {
      const proximoNum =
        (procAddSessaoPlan.sessoes || []).reduce((m, s) => Math.max(m, s.numero_sessao || 0), 0) + 1;
      await adicionarSessao({
        tratamento_procedimento_id: procAddSessaoPlan.id,
        clinica_id: procAddSessaoPlan.clinica_id || clinicaId || user?.id || '',
        paciente_id: procAddSessaoPlan.paciente_id,
        numero_sessao: proximoNum,
        nome_objetivo: tituloSessaoPlan.trim() || `Sessão ${proximoNum} — ${procAddSessaoPlan.procedimento_nome}`,
        data_prevista: dataSessaoPlan || null,
        profissional_id: user?.id || null,
        profissional_nome: user?.user_metadata?.nome || user?.email?.split('@')[0] || 'Profissional',
        observacoes_clinicas: obsSessaoPlan.trim() || null,
        status: dataSessaoPlan ? 'agendada' : 'prevista',
      });
      setProcAddSessaoPlan(null);
      setTituloSessaoPlan('');
      setDataSessaoPlan('');
      setObsSessaoPlan('');
    } catch (_) {
      // toast já emitido no hook
    } finally {
      setSalvandoSessaoPlan(false);
    }
  };

  const handleConfirmarFinalizar = async () => {
    if (!procParaFinalizar) return;
    setFinalizando(true);
    try {
      await concluirProcedimento(procParaFinalizar.id, obsFinalizacao.trim() || undefined);
      setProcParaFinalizar(null);
      setObsFinalizacao('');
    } catch (_) {
    } finally {
      setFinalizando(false);
    }
  };

  const handleConfirmarReabrir = async () => {
    if (!procParaReabrir) return;
    if (justificativaReabertura.trim().length < 5) {
      toast.error('Informe uma justificativa clínica (mínimo 5 caracteres) para reabrir.');
      return;
    }
    setReabrindo(true);
    try {
      await reabrirProcedimento(procParaReabrir.id, justificativaReabertura.trim());
      setProcParaReabrir(null);
      setJustificativaReabertura('');
    } catch (_) {
    } finally {
      setReabrindo(false);
    }
  };

  const handleConfirmarSuspender = async () => {
    if (!procParaSuspender) return;
    setSuspendendo(true);
    try {
      await atualizarStatusProcedimento(
        procParaSuspender.id,
        'suspenso',
        justificativaSuspensao.trim() || 'Tratamento suspenso/interrompido pela profissional'
      );
      setProcParaSuspender(null);
      setJustificativaSuspensao('');
    } catch (_) {
    } finally {
      setSuspendendo(false);
    }
  };

  const handleConfirmarAssinaturaIndisponivel = async () => {
    if (!sessaoIndisponivelAlvo) return;
    if (justificativaIndisponivel.trim().length < 5) {
      toast.error('Informe a justificativa clínica/operacional (mínimo 5 caracteres).');
      return;
    }
    setSalvandoIndisponivel(true);
    try {
      await registrarAssinaturaIndisponivel(
        sessaoIndisponivelAlvo.sessao.id,
        justificativaIndisponivel.trim()
      );
      setSessaoIndisponivelAlvo(null);
      setJustificativaIndisponivel('');
    } catch (_) {
    } finally {
      setSalvandoIndisponivel(false);
    }
  };

  const toggleSelecaoOrcamento = (id: string) => {
    setSelecionadosParaOrcamento((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSessaoAgrupar = (sessaoId: string) => {
    setSessoesSelecionadasAgrupar((prev) =>
      prev.includes(sessaoId) ? prev.filter((x) => x !== sessaoId) : [...prev, sessaoId]
    );
  };

  const handleEmitirDocumentoSessoesSelecionadas = () => {
    if (!onEmitirCienciaUnificada || sessoesSelecionadasAgrupar.length === 0) return;
    const pares: Array<{ procedimento: ProcedimentoTratamento; sessao: SessaoTratamento }> = [];
    for (const proc of procedimentos) {
      for (const s of proc.sessoes || []) {
        if (!sessoesSelecionadasAgrupar.includes(s.id)) continue;
        const sit = resolverSituacaoDocumentalSessao(s, docsCentral || []);
        if (sit.situacao === 'ciencia_assinada' || sit.situacao === 'recusa_registrada') {
          toast.error(`A Sessão #${s.numero_sessao} de "${proc.procedimento_nome}" já pertence a um documento encerrado e imutável.`);
          return;
        }
        pares.push({ procedimento: proc, sessao: s });
      }
    }
    if (pares.length === 0) return;
    const payload = montarPayloadMod28AtendimentoUnificado({ itens: pares });
    setSessoesSelecionadasAgrupar([]);
    onEmitirCienciaUnificada(payload);
  };

  const handleBaixarPdfDoc = async (doc: DocumentoClinicoCentral) => {
    try {
      const res = await gerarCentralDocumentoClinicoPdf(doc);
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível gerar o PDF do documento.');
    }
  };

  const handleCopiarLinkDoc = async (doc: DocumentoClinicoCentral) => {
    if (!doc.tokenPublico || doc.tokenRevogadoEm) {
      toast.error('Este documento não possui link público ativo.');
      return;
    }
    const url = construirUrlPublicaDocumentoCentral(doc.codigoDocumento, doc.tokenPublico);
    await copiarTextoParaClipboard(url);
    toast.success('Link público do documento copiado!');
  };

  return (
    <div className="space-y-4 min-w-0" data-testid="painel-planos-tratamento-v450">
      {/* Cabeçalho principal limpo da Ficha Clínica */}
      <div className="rounded-2xl border border-border bg-card p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-foreground flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary shrink-0" />
              <span>Central de Acompanhamento Clínico</span>
            </h3>
            <p className="text-xs text-muted-foreground">
              Progresso clínico, sessões flexíveis e assinaturas unificadas por atendimento — 100% independente da situação financeira.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                resetFormNovo();
                setNovoProcOpen(true);
              }}
              className="h-9 min-h-0 text-xs font-semibold"
              data-testid="btn-novo-proc-clinico-v450"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Procedimento
            </Button>

            {onAbrirRegistrarAtendimento && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onAbrirRegistrarAtendimento()}
                className="h-9 min-h-0 text-xs font-semibold border-emerald-500/45 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                data-testid="btn-iniciar-atendimento-da-ficha"
              >
                <Stethoscope className="h-3.5 w-3.5 mr-1.5" />
                Novo Atendimento
              </Button>
            )}

            {/* Botão "Gerar Orçamento" exibido SOMENTE quando existem procedimentos elegíveis (Seção 2) */}
            {resumoComercial.deveExibirBotaoGerarOrcamento && onGerarOrcamentoDeSelecionados && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-9 min-h-0 text-xs font-semibold"
                onClick={() => {
                  const alvos =
                    selecionadosParaOrcamento.length > 0
                      ? resumoComercial.elegiveisParaOrcamento.filter((p) =>
                          selecionadosParaOrcamento.includes(p.id)
                        )
                      : resumoComercial.elegiveisParaOrcamento;
                  onGerarOrcamentoDeSelecionados(alvos);
                  setSelecionadosParaOrcamento([]);
                }}
                data-testid="btn-gerar-orcamento-ficha-elegiveis"
              >
                <FileText className="h-3.5 w-3.5 mr-1.5" />
                {selecionadosParaOrcamento.length > 0
                  ? `Gerar Orçamento (${selecionadosParaOrcamento.length})`
                  : `Gerar Orçamento (${resumoComercial.elegiveisParaOrcamento.length})`}
              </Button>
            )}

            {previaHistorica.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-9 min-h-0 text-xs"
                onClick={() => setHistoricoModalOpen(true)}
                data-testid="btn-conferencia-historica-v450"
              >
                <History className="h-3.5 w-3.5 mr-1" />
                Históricos ({previaHistorica.length})
              </Button>
            )}
          </div>
        </div>

        {/* Faixa discreta de contexto comercial/financeiro (ZERO banner gigante de cobrança! — Seção 2) */}
        {(resumoComercial.resumoFinanceiroDiscreto ||
          resumoComercial.orcamentoRascunhoVinculado ||
          resumoComercial.orcamentosEnviadosVinculados.length > 0) && (
          <div
            data-testid="faixa-discreta-financeiro-ficha"
            className="pt-2.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-3">
              {resumoComercial.resumoFinanceiroDiscreto && (
                <div className="flex items-center gap-1.5">
                  <DollarSign
                    className={`h-3.5 w-3.5 shrink-0 ${
                      resumoComercial.resumoFinanceiroDiscreto.tipo === 'quitado'
                        ? 'text-emerald-600'
                        : 'text-amber-600'
                    }`}
                  />
                  <span
                    className={
                      resumoComercial.resumoFinanceiroDiscreto.tipo === 'quitado'
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : 'text-foreground font-medium'
                    }
                  >
                    {resumoComercial.resumoFinanceiroDiscreto.texto}
                  </span>
                  {resumoComercial.resumoFinanceiroDiscreto.tipo === 'saldo_aberto' && onTabChange && (
                    <button
                      type="button"
                      onClick={() => onTabChange('financial')}
                      className="min-h-0 text-primary font-semibold hover:underline inline-flex items-center gap-0.5 ml-1"
                    >
                      — Ver financeiro
                    </button>
                  )}
                </div>
              )}

              {resumoComercial.orcamentoRascunhoVinculado && onTabChange && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      sessionStorage.setItem(
                        'auto_open_orcamento_id',
                        resumoComercial.orcamentoRascunhoVinculado!.id
                      );
                    } catch (_) {}
                    onTabChange('orcamentos');
                  }}
                  data-testid="btn-continuar-rascunho-orcamento"
                  className="min-h-0 text-violet-700 dark:text-violet-300 font-medium hover:underline inline-flex items-center gap-1"
                >
                  <span>Continuar orçamento em elaboração</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}

              {resumoComercial.orcamentosEnviadosVinculados.length > 0 && onTabChange && (
                <button
                  type="button"
                  onClick={() => onTabChange('orcamentos')}
                  className="min-h-0 text-blue-700 dark:text-blue-300 font-medium hover:underline inline-flex items-center gap-1"
                >
                  <span>
                    Acompanhar {resumoComercial.orcamentosEnviadosVinculados.length} orçamento(s) enviado(s)
                  </span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Alternador compacto: Procedimentos vs Atendimentos & Assinaturas */}
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
              <button
                type="button"
                data-testid="tab-ficha-procedimentos"
                onClick={() => setAbaInterna('procedimentos')}
                className={`h-7 min-h-0 px-2.5 rounded-md text-[11px] font-semibold transition-colors ${
                  abaInterna === 'procedimentos'
                    ? 'bg-background text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Procedimentos ({procedimentos.length})
              </button>
              <button
                type="button"
                data-testid="tab-ficha-atendimentos"
                onClick={() => setAbaInterna('atendimentos')}
                className={`h-7 min-h-0 px-2.5 rounded-md text-[11px] font-semibold transition-colors ${
                  abaInterna === 'atendimentos'
                    ? 'bg-background text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Atendimentos e Assinaturas ({atendimentosAgrupados.length})
              </button>
            </div>
          </div>
        )}

        {/* Alternador visível mesmo quando não há faixa comercial acima */}
        {!resumoComercial.resumoFinanceiroDiscreto &&
          !resumoComercial.orcamentoRascunhoVinculado &&
          resumoComercial.orcamentosEnviadosVinculados.length === 0 && (
            <div className="pt-2 border-t border-border/60 flex items-center justify-end">
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                <button
                  type="button"
                  data-testid="tab-ficha-procedimentos"
                  onClick={() => setAbaInterna('procedimentos')}
                  className={`h-7 min-h-0 px-2.5 rounded-md text-[11px] font-semibold transition-colors ${
                    abaInterna === 'procedimentos'
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Procedimentos ({procedimentos.length})
                </button>
                <button
                  type="button"
                  data-testid="tab-ficha-atendimentos"
                  onClick={() => setAbaInterna('atendimentos')}
                  className={`h-7 min-h-0 px-2.5 rounded-md text-[11px] font-semibold transition-colors ${
                    abaInterna === 'atendimentos'
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Atendimentos e Assinaturas ({atendimentosAgrupados.length})
                </button>
              </div>
            </div>
          )}
      </div>

      {/* Pendência recuperável de sincronização com orçamentos aprovados */}
      {orcamentosPendentesSync.length > 0 && (
        <div
          className="rounded-xl border border-amber-500/45 bg-amber-50/70 dark:bg-amber-950/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          data-testid="banner-pendencia-sync-orcamentos"
        >
          <div className="text-xs text-amber-950 dark:text-amber-200 space-y-0.5">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              {orcamentosPendentesSync.length} orçamento(s) aprovado(s) com itens ainda não vinculados à Ficha Clínica
            </p>
            <p className="opacity-90">
              Conferir ou importar agora sem duplicar contratos ou lançamentos financeiros.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 min-h-0 text-xs"
              onClick={() => setHistoricoModalOpen(true)}
            >
              Conferir
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 min-h-0 text-xs"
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

      {/* Barra flutuante de agrupamento manual de sessões em documento único MOD-28 */}
      {sessoesSelecionadasAgrupar.length > 0 && onEmitirCienciaUnificada && (
        <div
          data-testid="barra-agrupar-sessoes-mod28"
          className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span className="font-semibold text-amber-900 dark:text-amber-200">
            {sessoesSelecionadasAgrupar.length} sessão(ões) selecionada(s) para documento único de atendimento
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 min-h-0 text-xs"
              onClick={() => setSessoesSelecionadasAgrupar([])}
            >
              Limpar seleção
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 min-h-0 text-xs bg-amber-600 hover:bg-amber-700 text-white"
              onClick={handleEmitirDocumentoSessoesSelecionadas}
              data-testid="btn-gerar-mod28-sessoes-selecionadas"
            >
              <FileSignature className="h-3.5 w-3.5 mr-1.5" />
              Gerar Documento Unificado (MOD-28)
            </Button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VISÃO 2: ATENDIMENTOS UNIFICADOS & ASSINATURAS (SEÇÕES 7, 9, 10, 11) */}
      {/* ===================================================================== */}
      {abaInterna === 'atendimentos' ? (
        <div className="space-y-3" data-testid="lista-atendimentos-unificados">
          {atendimentosAgrupados.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-8 text-center space-y-2.5">
                <Stethoscope className="h-7 w-7 mx-auto text-muted-foreground/60" />
                <p className="text-sm font-medium">Nenhum atendimento realizado registrado ainda</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Registre uma sessão ou atendimento unificado para reunir vários procedimentos em um único documento de ciência (MOD-28).
                </p>
                {onAbrirRegistrarAtendimento && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onAbrirRegistrarAtendimento()}
                    className="h-9 min-h-0 text-xs"
                  >
                    <Stethoscope className="h-3.5 w-3.5 mr-1.5" />
                    Registrar primeiro atendimento
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            atendimentosAgrupados.map((grupo) => {
              const doc = grupo.documentoUnificado;
              return (
                <div
                  key={grupo.chaveGrupo}
                  data-testid={`grupo-atendimento-${grupo.atendimentoGrupoId || grupo.chaveGrupo}`}
                  className="rounded-2xl border border-border bg-card p-3.5 sm:p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-border/60">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-foreground">
                          Atendimento de {formatarDataBr(grupo.dataAtendimento)}
                          {grupo.horaAtendimento ? ` às ${grupo.horaAtendimento}` : ''}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {grupo.itens.length} {grupo.itens.length === 1 ? 'sessão' : 'sessões'}
                        </Badge>
                        {doc ? (
                          <Badge
                            className={`text-[10px] border ${badgeDocumentalClass(
                              doc.status === 'concluido'
                                ? 'ciencia_assinada'
                                : doc.status === 'recusa_registrada'
                                  ? 'recusa_registrada'
                                  : 'aguardando_assinatura'
                            )}`}
                          >
                            {doc.codigoDocumento} •{' '}
                            {doc.status === 'concluido'
                              ? 'Ciência assinada'
                              : doc.status === 'recusa_registrada'
                                ? 'Recusa registrada'
                                : 'Aguardando paciente'}
                          </Badge>
                        ) : (
                          <Badge className={`text-[10px] border ${badgeDocumentalClass('documento_nao_emitido')}`}>
                            Documento não emitido
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Profissional: {grupo.profissionalNome}
                      </p>
                    </div>

                    {/* Ações contextuais de documento e assinatura */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {!doc && grupo.podeEmitirDocumentoUnificado && onEmitirCienciaUnificada && (
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 min-h-0 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                          onClick={() =>
                            onEmitirCienciaUnificada(
                              montarPayloadMod28AtendimentoUnificado({
                                itens: grupo.itens.map((i) => ({
                                  procedimento: i.procedimento,
                                  sessao: i.sessao,
                                })),
                                dataAtendimentoIso: grupo.dataAtendimento,
                                atendimentoGrupoId: grupo.atendimentoGrupoId,
                                prontuarioId: grupo.prontuarioId,
                              })
                            )
                          }
                          data-testid={`btn-emitir-doc-atendimento-${grupo.chaveGrupo}`}
                        >
                          <FileSignature className="h-3.5 w-3.5 mr-1.5" />
                          Emitir e assinar ({grupo.itens.length})
                        </Button>
                      )}

                      {!grupo.possuiDocumentoAssinadoImutavel && onAbrirRegistrarAtendimento && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 min-h-0 text-xs"
                          onClick={() =>
                            onAbrirRegistrarAtendimento({
                              atendimentoGrupoId: grupo.atendimentoGrupoId,
                            })
                          }
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" />
                          Adicionar procedimento
                        </Button>
                      )}

                      {doc && onAbrirDocumentoExistente && (
                        <>
                          {doc.status === 'assinatura_paciente_pendente' && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 min-h-0 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={() => onAbrirDocumentoExistente(doc)}
                              >
                                <FileSignature className="h-3.5 w-3.5 mr-1" />
                                Assinar agora
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 min-h-0 text-xs"
                                onClick={() => handleCopiarLinkDoc(doc)}
                              >
                                <Send className="h-3.5 w-3.5 mr-1" />
                                Copiar link
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 min-h-0 text-xs"
                            onClick={() => onAbrirDocumentoExistente(doc)}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1" />
                            Visualizar
                          </Button>
                          {doc.status === 'concluido' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 min-h-0 text-xs"
                              onClick={() => handleBaixarPdfDoc(doc)}
                            >
                              <Download className="h-3.5 w-3.5 mr-1" />
                              PDF
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Itens incluídos neste atendimento */}
                  <div className="space-y-1.5">
                    {grupo.itens.map(({ procedimento, sessao, situacaoDoc }) => (
                      <div
                        key={sessao.id}
                        className="rounded-lg border border-border/70 bg-background/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-semibold text-foreground">
                            {procedimento.procedimento_nome} — Sessão #{sessao.numero_sessao}
                          </p>
                          {sessao.evolucao_clinica && (
                            <p className="text-[11px] text-muted-foreground line-clamp-2">
                              {sessao.evolucao_clinica}
                            </p>
                          )}
                          {sessao.justificativa_assinatura_indisponivel && (
                            <p className="text-[11px] text-rose-700 dark:text-rose-400">
                              Assinatura indisponível: {sessao.justificativa_assinatura_indisponivel}
                            </p>
                          )}
                        </div>
                        <Badge className={`text-[10px] border shrink-0 ${badgeDocumentalClass(situacaoDoc)}`}>
                          {situacaoDoc === 'ciencia_assinada'
                            ? 'Ciência assinada'
                            : situacaoDoc === 'aguardando_assinatura'
                              ? 'Aguardando assinatura'
                              : situacaoDoc === 'recusa_registrada'
                                ? 'Recusa registrada'
                                : situacaoDoc === 'assinatura_indisponivel'
                                  ? 'Assinatura indisponível'
                                  : 'Documento não emitido'}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* ===================================================================== */
        /* VISÃO 1: PROCEDIMENTOS E SESSÕES FLEXÍVEIS (SEÇÕES 1, 2, 4, 5, 13)    */
        /* ===================================================================== */
        <>
          {/* Filtros clínicos compactos */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'todos', label: 'Todos', qtd: contagensClinicas.todos },
              { id: 'a_realizar', label: 'A realizar', qtd: contagensClinicas.a_realizar },
              { id: 'em_andamento', label: 'Em andamento', qtd: contagensClinicas.em_andamento },
              { id: 'concluido', label: 'Concluídos', qtd: contagensClinicas.concluido },
              { id: 'pre_existente', label: 'Pré-existentes', qtd: contagensClinicas.pre_existente },
              { id: 'suspenso', label: 'Suspensos', qtd: contagensClinicas.suspenso },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroStatus(f.id)}
                className={`h-8 min-h-0 px-2.5 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 border ${
                  filtroStatus === f.id
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card text-muted-foreground border-border/70 hover:text-foreground'
                }`}
              >
                <span>{f.label}</span>
                {f.qtd > 0 && (
                  <span
                    className={`text-[10px] px-1.5 rounded-full font-bold ${
                      filtroStatus === f.id
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-muted text-foreground'
                    }`}
                  >
                    {f.qtd}
                  </span>
                )}
              </button>
            ))}
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-10 text-xs text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando ficha clínica...
            </div>
          ) : planosAgrupados.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-8 text-center space-y-2.5">
                <Layers className="h-7 w-7 mx-auto text-muted-foreground/60" />
                <p className="text-sm font-medium">Nenhum procedimento neste filtro</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Adicione procedimentos clínicos (com ou sem valor) ou aprove um orçamento para acompanhar cada sessão aqui.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    resetFormNovo();
                    setNovoProcOpen(true);
                  }}
                  className="h-9 min-h-0 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 mr-1.5" />
                  Adicionar procedimento
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {planosAgrupados.map((plano) => (
                <div
                  key={plano.chavePlano}
                  className="rounded-2xl border border-border bg-card/80 p-3.5 sm:p-4 space-y-3"
                  data-testid={`plano-tratamento-grupo-${plano.orcamentoId || 'avulso'}`}
                >
                  {/* Cabeçalho discreto do Plano */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border/60">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-foreground">{plano.titulo}</span>
                        {plano.contratoId && (
                          <Badge variant="secondary" className="text-[10px]">
                            Contrato vinculado
                          </Badge>
                        )}
                        {plano.temDivergenciaContrato && (
                          <Badge className="text-[10px] bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30">
                            Divergência orçamento × contrato
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {plano.procedimentosConcluidos}/{plano.totalProcedimentos} concluídos •{' '}
                        {plano.sessoesRealizadas}{' '}
                        {plano.sessoesRealizadas === 1 ? 'sessão realizada' : 'sessões realizadas'}
                        {plano.dataAprovacao ? ` • Aprovado em ${formatarDataBr(plano.dataAprovacao)}` : ''}
                      </p>
                    </div>

                    {onAbrirRegistrarAtendimento && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 min-h-0 text-xs shrink-0"
                        onClick={() => onAbrirRegistrarAtendimento({ orcamentoId: plano.orcamentoId })}
                      >
                        <Stethoscope className="h-3.5 w-3.5 mr-1.5 text-primary" />
                        Atender este plano
                      </Button>
                    )}
                  </div>

                  {/* Cards limpos dos procedimentos */}
                  <div className="space-y-2.5">
                    {plano.procedimentos.map((proc) => {
                      const estado = estadosPorProc.get(proc.id);
                      const prog = calcularProgressoProcedimento(proc);
                      const aberto = Boolean(expandidoIds[proc.id]);
                      const etapas = Array.isArray(proc.etapas) ? proc.etapas : [];
                      const sessoes = Array.isArray(proc.sessoes) ? proc.sessoes : [];
                      const sessoesRealizadas = sessoes.filter(isSessaoRealizada);
                      const sessoesPlanejadas = sessoes.filter(
                        (s) => s.status === 'prevista' || s.status === 'agendada'
                      );
                      const elegivelOrc = Boolean(estado?.elegivelNovoOrcamento);

                      return (
                        <div
                          key={proc.id}
                          className="rounded-xl border border-border/80 bg-background p-3 sm:p-3.5 space-y-2.5"
                          data-testid={`proc-ficha-card-${proc.id}`}
                        >
                          {/* Linha 1: Prioridade visual — Nome, Região/Dentes, Estado Clínico, Sessões e Assinatura */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              {elegivelOrc && onGerarOrcamentoDeSelecionados && (
                                <input
                                  type="checkbox"
                                  checked={selecionadosParaOrcamento.includes(proc.id)}
                                  onChange={() => toggleSelecaoOrcamento(proc.id)}
                                  className="mt-1 h-4 w-4 rounded border-border accent-primary cursor-pointer shrink-0"
                                  title="Selecionar para gerar orçamento"
                                  data-testid={`chk-orcar-proc-${proc.id}`}
                                />
                              )}

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-sm font-bold text-foreground break-words">
                                    {proc.procedimento_nome}
                                  </span>
                                  {estado && (
                                    <Badge
                                      data-testid={`badge-clinica-${proc.id}`}
                                      className={`text-[10px] border ${badgeClinicaClass(estado.situacaoClinica)}`}
                                    >
                                      {estado.labelClinica}
                                    </Badge>
                                  )}
                                  <Badge variant="outline" className="text-[10px] tabular-nums">
                                    {sessoesRealizadas.length}{' '}
                                    {sessoesRealizadas.length === 1 ? 'sessão' : 'sessões'}
                                    {proc.sessoes_estimadas ? ` / ~${proc.sessoes_estimadas} est.` : ''}
                                  </Badge>
                                  {estado && estado.situacaoDocumental !== 'sem_sessoes' && (
                                    <Badge
                                      data-testid={`badge-doc-${proc.id}`}
                                      className={`text-[10px] border ${badgeDocumentalClass(estado.situacaoDocumental)}`}
                                    >
                                      {estado.situacaoDocumental === 'ciencia_assinada'
                                        ? 'Ciência assinada'
                                        : estado.situacaoDocumental === 'aguardando_assinatura'
                                          ? 'Aguardando assinatura'
                                          : estado.situacaoDocumental === 'recusa_registrada'
                                            ? 'Recusa registrada'
                                            : estado.situacaoDocumental === 'assinatura_indisponivel'
                                              ? 'Assinatura indisponível'
                                              : 'Doc. não emitido'}
                                    </Badge>
                                  )}
                                </div>

                                {/* Metadados secundários discretos: Dentes/Região + Situação Comercial + Situação Financeira */}
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
                                  {proc.elementos_dentarios && proc.elementos_dentarios.length > 0 && (
                                    <span>
                                      Dentes: <strong className="text-foreground">{proc.elementos_dentarios.join(', ')}</strong>
                                    </span>
                                  )}
                                  {proc.regiao && <span>Região: {proc.regiao}</span>}
                                  {estado && (
                                    <span
                                      data-testid={`badge-comercial-${proc.id}`}
                                      className={`inline-flex items-center px-1.5 py-0.2 rounded border text-[10px] font-medium ${badgeComercialClass(
                                        estado.situacaoComercial
                                      )}`}
                                    >
                                      {estado.labelComercial}
                                    </span>
                                  )}
                                  {estado && (
                                    <span
                                      data-testid={`badge-financeira-${proc.id}`}
                                      className={`text-[11px] ${badgeFinanceiraClass(estado.situacaoFinanceira)}`}
                                    >
                                      Financeiro: {estado.labelFinanceira}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandidoIds((prev) => ({ ...prev, [proc.id]: !prev[proc.id] }))
                              }
                              className="h-8 w-8 min-h-0 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground shrink-0"
                              aria-label="Expandir sessões e etapas"
                              data-testid={`btn-expandir-proc-${proc.id}`}
                            >
                              {aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </button>
                          </div>

                          {/* Progresso objetivo (sem percentuais fictícios) */}
                          {(prog.percentualObjetivo !== null || sessoesPlanejadas.length > 0) && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                <span>
                                  {prog.resumoTexto}
                                  {sessoesPlanejadas.length > 0
                                    ? ` • ${sessoesPlanejadas.length} planejada(s)`
                                    : ''}
                                </span>
                                {prog.percentualObjetivo !== null && (
                                  <span className="font-semibold text-primary tabular-nums">
                                    {prog.percentualObjetivo}%
                                  </span>
                                )}
                              </div>
                              {prog.percentualObjetivo !== null && (
                                <Progress value={prog.percentualObjetivo} className="h-1.5" />
                              )}
                            </div>
                          )}

                          {/* Ações Clínicas Diretas (visíveis sem depender do menu de 3 pontos — Seção 5) */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {proc.status === 'nao_iniciado' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 min-h-0 px-2.5 text-xs font-semibold"
                                  onClick={() =>
                                    atualizarStatusProcedimento(
                                      proc.id,
                                      'em_tratamento',
                                      'Início clínico do procedimento'
                                    )
                                  }
                                  data-testid={`btn-iniciar-proc-${proc.id}`}
                                >
                                  <Play className="h-3 w-3 mr-1 text-blue-600" />
                                  Iniciar
                                </Button>
                              )}

                              {proc.status !== 'cancelado' && proc.status !== 'pre_existente' && proc.status !== 'concluido' && onAbrirRegistrarAtendimento && (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-8 min-h-0 px-2.5 text-xs font-semibold"
                                  onClick={() =>
                                    onAbrirRegistrarAtendimento({
                                      orcamentoId: proc.orcamento_id,
                                      procedimentoId: proc.id,
                                    })
                                  }
                                  data-testid={`btn-registrar-sessao-${proc.id}`}
                                >
                                  <Stethoscope className="h-3.5 w-3.5 mr-1" />
                                  Registrar sessão
                                </Button>
                              )}

                              {(proc.status === 'em_tratamento' ||
                                proc.status === 'parcialmente_realizado' ||
                                proc.status === 'nao_iniciado') && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 min-h-0 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/10"
                                  onClick={() => {
                                    setProcParaFinalizar(proc);
                                    setObsFinalizacao('');
                                  }}
                                  data-testid={`btn-finalizar-proc-${proc.id}`}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                  Finalizar
                                </Button>
                              )}

                              {proc.status === 'concluido' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 min-h-0 px-2.5 text-xs font-semibold"
                                  onClick={() => {
                                    setProcParaReabrir(proc);
                                    setJustificativaReabertura('');
                                  }}
                                  data-testid={`btn-reabrir-proc-${proc.id}`}
                                >
                                  <RotateCcw className="h-3 w-3 mr-1" />
                                  Reabrir
                                </Button>
                              )}

                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-8 min-h-0 px-2 text-xs text-muted-foreground"
                                onClick={() =>
                                  setExpandidoIds((prev) => ({ ...prev, [proc.id]: !prev[proc.id] }))
                                }
                              >
                                Sessões ({sessoes.length})
                              </Button>
                            </div>

                            {/* Menu secundário organizado (Seção 5) */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="outline"
                                  className="h-8 w-8 min-h-0 shrink-0"
                                  aria-label="Mais ações do procedimento"
                                  data-testid={`btn-menu-proc-${proc.id}`}
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-60 text-xs">
                                {proc.status !== 'concluido' && proc.status !== 'cancelado' && (
                                  <DropdownMenuItem
                                    onClick={() => {
                                      setProcAddSessaoPlan(proc);
                                      setTituloSessaoPlan('');
                                      setDataSessaoPlan('');
                                      setObsSessaoPlan('');
                                    }}
                                    className="gap-2 cursor-pointer"
                                  >
                                    <CalendarPlus className="h-3.5 w-3.5 text-primary" />
                                    Adicionar sessão planejada
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem
                                  onClick={() => abrirEditorPlanejamento(proc)}
                                  className="gap-2 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5 text-primary" />
                                  Editar planejamento / etapas
                                </DropdownMenuItem>
                                {onTabChange && (
                                  <>
                                    <DropdownMenuItem
                                      onClick={() => onTabChange('records')}
                                      className="gap-2 cursor-pointer"
                                    >
                                      <FileText className="h-3.5 w-3.5 text-blue-600" />
                                      Visualizar evolução clínica (Prontuário)
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() => onTabChange('central_clinica')}
                                      className="gap-2 cursor-pointer"
                                    >
                                      <FileSignature className="h-3.5 w-3.5 text-amber-600" />
                                      Visualizar documentos e assinaturas
                                    </DropdownMenuItem>
                                    {estado?.orcamentoVinculado && (
                                      <DropdownMenuItem
                                        onClick={() => onTabChange('orcamentos')}
                                        className="gap-2 cursor-pointer"
                                      >
                                        <Eye className="h-3.5 w-3.5 text-violet-600" />
                                        Visualizar orçamento vinculado
                                      </DropdownMenuItem>
                                    )}
                                    {estado?.contratoVinculado && (
                                      <DropdownMenuItem
                                        onClick={() => onTabChange('contratos')}
                                        className="gap-2 cursor-pointer"
                                      >
                                        <FileSignature className="h-3.5 w-3.5 text-emerald-600" />
                                        Visualizar contrato vinculado
                                      </DropdownMenuItem>
                                    )}
                                    {estado && estado.situacaoFinanceira !== 'sem_cobranca' && (
                                      <DropdownMenuItem
                                        onClick={() => onTabChange('financial')}
                                        className="gap-2 cursor-pointer"
                                      >
                                        <DollarSign className="h-3.5 w-3.5 text-teal-600" />
                                        Visualizar situação financeira
                                      </DropdownMenuItem>
                                    )}
                                  </>
                                )}
                                {proc.status !== 'concluido' && proc.status !== 'cancelado' && (
                                  <>
                                    <DropdownMenuSeparator />
                                    {proc.status !== 'suspenso' && (
                                      <DropdownMenuItem
                                        onClick={() => {
                                          setProcParaSuspender(proc);
                                          setJustificativaSuspensao('');
                                        }}
                                        className="gap-2 cursor-pointer text-amber-700 dark:text-amber-400"
                                      >
                                        <PauseCircle className="h-3.5 w-3.5" />
                                        Suspender ou interromper
                                      </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem
                                      onClick={() =>
                                        atualizarStatusProcedimento(
                                          proc.id,
                                          'cancelado',
                                          'Cancelamento clínico registrado na Ficha Clínica'
                                        )
                                      }
                                      className="gap-2 cursor-pointer text-destructive focus:text-destructive"
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                      Cancelar procedimento
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>

                          {/* Conteúdo expandido: Sessões flexíveis + Etapas + Assinaturas */}
                          {aberto && (
                            <div className="pt-3 border-t border-border/60 space-y-3 text-xs">
                              {proc.observacoes && (
                                <p className="text-muted-foreground bg-muted/30 rounded-lg p-2.5">
                                  <strong>Observações:</strong> {proc.observacoes}
                                </p>
                              )}

                              {/* Sessões do procedimento */}
                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-semibold text-foreground">
                                    Sessões clínicas ({sessoes.length})
                                  </span>
                                  {proc.status !== 'concluido' && proc.status !== 'cancelado' && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="h-7 min-h-0 text-[11px]"
                                      onClick={() => {
                                        setProcAddSessaoPlan(proc);
                                        setTituloSessaoPlan('');
                                        setDataSessaoPlan('');
                                        setObsSessaoPlan('');
                                      }}
                                    >
                                      <CalendarPlus className="h-3 w-3 mr-1" />
                                      + Sessão planejada
                                    </Button>
                                  )}
                                </div>

                                {sessoes.length === 0 ? (
                                  <p className="text-[11px] text-muted-foreground">
                                    Nenhuma sessão registrada ainda. Clique em <strong>Registrar sessão</strong> para iniciar o acompanhamento.
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    {sessoes.map((s) => {
                                      const realizada = isSessaoRealizada(s);
                                      const docRes = resolverSituacaoDocumentalSessao(s, docsCentral || []);
                                      const docVinculado = docRes.documento;
                                      const qtdSessoesNoDoc = docVinculado
                                        ? Math.max(1, (docVinculado.sessoesIds || []).length)
                                        : 0;
                                      const podeSelecionarParaAgrupar =
                                        realizada && docRes.situacao === 'documento_nao_emitido';

                                      return (
                                        <div
                                          key={s.id}
                                          data-testid={`sessao-item-${s.id}`}
                                          className="rounded-lg border border-border/70 bg-muted/15 p-2.5 space-y-2"
                                        >
                                          <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="flex items-start gap-2 min-w-0 flex-1">
                                              {podeSelecionarParaAgrupar && onEmitirCienciaUnificada && (
                                                <input
                                                  type="checkbox"
                                                  checked={sessoesSelecionadasAgrupar.includes(s.id)}
                                                  onChange={() => toggleSessaoAgrupar(s.id)}
                                                  className="mt-0.5 h-4 w-4 accent-amber-600 cursor-pointer shrink-0"
                                                  title="Selecionar para documento unificado de atendimento"
                                                />
                                              )}
                                              <div className="min-w-0 space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  <span className="font-semibold text-foreground">
                                                    Sessão #{s.numero_sessao}
                                                  </span>
                                                  <span className="text-muted-foreground">
                                                    • {formatarDataBr(s.data_realizada || s.data_prevista)}
                                                    {s.hora_realizada ? ` (${s.hora_realizada})` : ''}
                                                  </span>
                                                  {!realizada ? (
                                                    <Badge variant="outline" className="text-[10px]">
                                                      Planejada
                                                    </Badge>
                                                  ) : (
                                                    <Badge
                                                      className={`text-[10px] border ${badgeDocumentalClass(
                                                        docRes.situacao
                                                      )}`}
                                                    >
                                                      {docRes.label}
                                                    </Badge>
                                                  )}
                                                  {docVinculado && (
                                                    <Badge variant="secondary" className="text-[10px] font-mono">
                                                      {docVinculado.codigoDocumento}
                                                      {qtdSessoesNoDoc > 1
                                                        ? ` • ${qtdSessoesNoDoc} sessões`
                                                        : ''}
                                                    </Badge>
                                                  )}
                                                </div>
                                                {s.nome_objetivo && (
                                                  <p className="text-[11px] font-medium text-foreground/90">
                                                    {s.nome_objetivo}
                                                  </p>
                                                )}
                                                {s.evolucao_clinica && (
                                                  <p className="text-[11px] text-muted-foreground">
                                                    {s.evolucao_clinica}
                                                  </p>
                                                )}
                                                {s.justificativa_assinatura_indisponivel && (
                                                  <p className="text-[11px] text-rose-700 dark:text-rose-400">
                                                    Justificativa: {s.justificativa_assinatura_indisponivel}
                                                  </p>
                                                )}
                                              </div>
                                            </div>

                                            {/* Ações contextuais de assinatura da sessão (Seção 11) */}
                                            {realizada && (
                                              <div className="flex flex-wrap items-center gap-1 shrink-0">
                                                {docRes.situacao === 'documento_nao_emitido' &&
                                                  onEmitirCienciaUnificada && (
                                                    <>
                                                      <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-7 min-h-0 px-2 text-[11px]"
                                                        onClick={() =>
                                                          onEmitirCienciaUnificada(
                                                            montarPayloadMod28AtendimentoUnificado({
                                                              itens: [{ procedimento: proc, sessao: s }],
                                                              dataAtendimentoIso: s.data_realizada || undefined,
                                                              atendimentoGrupoId: s.atendimento_grupo_id,
                                                              prontuarioId: s.prontuario_id,
                                                            })
                                                          )
                                                        }
                                                      >
                                                        <FileSignature className="h-3 w-3 mr-1" />
                                                        Emitir / Assinar
                                                      </Button>
                                                      <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-7 min-h-0 px-2 text-[11px] text-muted-foreground"
                                                        onClick={() => {
                                                          setSessaoIndisponivelAlvo({ sessao: s, procedimento: proc });
                                                          setJustificativaIndisponivel('');
                                                        }}
                                                        title="Registrar assinatura indisponível com justificativa"
                                                      >
                                                        <ShieldAlert className="h-3 w-3 mr-1" />
                                                        Indisponível
                                                      </Button>
                                                    </>
                                                  )}

                                                {docVinculado && onAbrirDocumentoExistente && (
                                                  <>
                                                    {docVinculado.status === 'assinatura_paciente_pendente' && (
                                                      <>
                                                        <Button
                                                          type="button"
                                                          size="sm"
                                                          className="h-7 min-h-0 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                                          onClick={() => onAbrirDocumentoExistente(docVinculado)}
                                                        >
                                                          Assinar agora
                                                        </Button>
                                                        <Button
                                                          type="button"
                                                          size="sm"
                                                          variant="outline"
                                                          className="h-7 min-h-0 px-2 text-[11px]"
                                                          onClick={() => handleCopiarLinkDoc(docVinculado)}
                                                        >
                                                          <LinkIcon className="h-3 w-3 mr-1" />
                                                          Link
                                                        </Button>
                                                      </>
                                                    )}
                                                    <Button
                                                      type="button"
                                                      size="sm"
                                                      variant="outline"
                                                      className="h-7 min-h-0 px-2 text-[11px]"
                                                      onClick={() => onAbrirDocumentoExistente(docVinculado)}
                                                    >
                                                      <Eye className="h-3 w-3 mr-1" />
                                                      Documento
                                                    </Button>
                                                    {docVinculado.status === 'concluido' && (
                                                      <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-7 min-h-0 px-2 text-[11px]"
                                                        onClick={() => handleBaixarPdfDoc(docVinculado)}
                                                      >
                                                        <Download className="h-3 w-3 mr-1" />
                                                        PDF
                                                      </Button>
                                                    )}
                                                  </>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              {/* Etapas opcionais do procedimento */}
                              {etapas.length > 0 && (
                                <div className="space-y-1.5 pt-2 border-t border-border/50">
                                  <div className="flex items-center justify-between">
                                    <span className="font-semibold text-foreground">
                                      Etapas planejadas ({etapas.length})
                                    </span>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 min-h-0 text-[11px] text-primary"
                                      onClick={() => abrirEditorPlanejamento(proc)}
                                    >
                                      Editar etapas
                                    </Button>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {etapas.map((et) => (
                                      <div
                                        key={et.id}
                                        className="rounded-lg border border-border/60 bg-muted/20 px-2.5 py-1.5 flex items-center justify-between gap-2"
                                      >
                                        <span className="truncate font-medium">
                                          {et.ordem}. {et.titulo}
                                        </span>
                                        <Badge variant="outline" className="text-[10px] shrink-0">
                                          {et.status}
                                        </Badge>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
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
        </>
      )}

      {/* ===================================================================== */}
      {/* DRAWER: ADICIONAR PROCEDIMENTO CLÍNICO SEM VALOR OBRIGATÓRIO (SEÇÃO 3)*/}
      {/* ===================================================================== */}
      <Sheet open={novoProcOpen} onOpenChange={setNovoProcOpen}>
        <SheetContent
          side="right"
          className="w-full max-w-full sm:w-[95vw] sm:max-w-[680px] h-[100dvh] max-h-[100dvh] p-0 gap-0 flex flex-col overflow-hidden bg-background"
          data-testid="modal-novo-proc-clinico-v450"
        >
          <div className="px-4 sm:px-6 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3 border-b border-border/80 bg-card shrink-0">
            <SheetHeader className="text-left pr-10 space-y-0.5">
              <SheetTitle className="text-base sm:text-lg font-bold">
                Adicionar Procedimento Clínico
              </SheetTitle>
              <SheetDescription className="text-xs">
                Valor financeiro é opcional. Procedimentos sem cobrança não geram receita, débito ou parcela.
              </SheetDescription>
            </SheetHeader>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-4 space-y-4">
            {/* Atalhos rápidos sem cobrança */}
            <div className="space-y-1.5">
              <Label className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">
                Atalhos rápidos (sem cobrança)
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {ATALHOS_SEM_COBRANCA.map((atalho) => (
                  <button
                    key={atalho}
                    type="button"
                    onClick={() => {
                      setNomeProc(atalho);
                      setTipoValor('gratuito');
                      setValorOpcional('');
                    }}
                    className="h-7 min-h-0 px-2.5 rounded-full border border-border bg-muted/30 hover:border-primary/50 text-[11px] font-medium transition-colors"
                  >
                    + {atalho}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Catálogo de procedimentos (opcional)</Label>
                <Select
                  value={procCatalogoId}
                  onValueChange={(v) => {
                    setProcCatalogoId(v);
                    const found = (catalogo || []).find((c) => c.id === v);
                    if (found) setNomeProc(found.nome);
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Procedimento personalizado (livre)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="personalizado">Procedimento personalizado (livre)</SelectItem>
                    {(catalogo || [])
                      .filter((c) => c.ativo)
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.nome}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold">Nome do procedimento *</Label>
                <Input
                  value={nomeProc}
                  onChange={(e) => setNomeProc(e.target.value)}
                  placeholder="Ex.: Ajuste oclusal, Polimento, Retorno, Lentes em resina..."
                  data-testid="input-nome-proc-clinico-v450"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold">Classificação comercial (valor opcional)</Label>
                <Select
                  value={statusInicial === 'pre_existente' ? 'pre_existente_opt' : tipoValor}
                  onValueChange={(v) => {
                    if (v === 'pre_existente_opt') {
                      setStatusInicial('pre_existente');
                      setTipoValor('gratuito');
                    } else {
                      if (statusInicial === 'pre_existente') setStatusInicial('nao_iniciado');
                      setTipoValor(v as TipoValorProcedimento);
                    }
                  }}
                >
                  <SelectTrigger className="h-9 text-xs" data-testid="select-tipo-valor-v450">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nao_informado">Orçar posteriormente (elegível para orçamento)</SelectItem>
                    <SelectItem value="incluido_tratamento">Incluído em tratamento já contratado (sem nova cobrança)</SelectItem>
                    <SelectItem value="gratuito">Procedimento sem cobrança / cortesia / retorno</SelectItem>
                    <SelectItem value="pre_existente_opt">Procedimento pré-existente (somente histórico clínico)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {tipoValor === 'nao_informado' && statusInicial !== 'pre_existente' && (
                <div className="space-y-1">
                  <Label className="text-xs">Valor estimado (R$ — opcional)</Label>
                  <Input
                    value={valorOpcional}
                    onChange={(e) => setValorOpcional(e.target.value)}
                    placeholder="Deixe vazio se ainda não definido"
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Sessões estimadas (opcional — não conclui auto)</Label>
                <Input
                  type="number"
                  min={1}
                  value={sessoesEstimadasNovo}
                  onChange={(e) => setSessoesEstimadasNovo(e.target.value)}
                  placeholder="Flexível (sem limite fixo)"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Elementos dentários (FDI)</Label>
                <Input
                  value={elementosTxt}
                  onChange={(e) => setElementosTxt(e.target.value)}
                  placeholder="Ex.: 13, 12, 11, 21, 22, 23"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Região</Label>
                <Input
                  value={regiaoTxt}
                  onChange={(e) => setRegiaoTxt(e.target.value)}
                  placeholder="Ex.: Arcada superior"
                />
              </div>
            </div>

            {/* Lentes e Restaurações */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={registrarLenteRestauracao}
                  onChange={(e) => setRegistrarLenteRestauracao(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <span>Vincular ao histórico de Lentes & Restaurações</span>
              </label>
              {registrarLenteRestauracao && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Select value={tipoLenteRest} onValueChange={(v) => setTipoLenteRest(v as TipoRegistroLenteRestauracao)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="planejado">Planejado</SelectItem>
                      <SelectItem value="contratado">Contratado</SelectItem>
                      <SelectItem value="preexistente">Pré-existente</SelectItem>
                      <SelectItem value="manutencao">Manutenção</SelectItem>
                      <SelectItem value="reparo">Reparo</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    className="h-8 text-xs"
                    value={materialLenteRest}
                    onChange={(e) => setMaterialLenteRest(e.target.value)}
                    placeholder="Material (ex.: Resina composta)"
                  />
                </div>
              )}
            </div>

            {/* Etapas opcionais */}
            <div className="rounded-xl border border-border/80 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold">Etapas planejadas (opcional)</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 min-h-0 text-[11px]"
                  onClick={() =>
                    setEtapasNovo(
                      SUGESTOES_ETAPAS_ILUSTRATIVAS.lentes_resina.map((s, i) =>
                        criarNovaEtapaPadrao(i + 1, s.titulo, s.descricao)
                      )
                    )
                  }
                >
                  Exemplo Lentes (5 etapas)
                </Button>
              </div>
              <div className="flex gap-2">
                <Input
                  className="h-8 text-xs"
                  value={novaEtapaTitulo}
                  onChange={(e) => setNovaEtapaTitulo(e.target.value)}
                  placeholder="Adicionar etapa opcional..."
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 min-h-0 text-xs shrink-0"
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
                        className="min-h-0 text-destructive text-[11px]"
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
                placeholder="Detalhes clínicos relevantes..."
              />
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/80 bg-card shrink-0 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setNovoProcOpen(false)} className="h-10 min-h-0">
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={salvandoNovo}
              onClick={handleSalvarNovoProcedimento}
              className="h-10 min-h-0 font-semibold"
              data-testid="btn-salvar-proc-clinico-v450"
            >
              {salvandoNovo && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Salvar na Ficha Clínica
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* MODAL: EDITAR PLANEJAMENTO FLEXÍVEL */}
      <Dialog open={Boolean(procEditandoPlan)} onOpenChange={(o) => !o && setProcEditandoPlan(null)}>
        <DialogContent mobileFullScreen className="max-w-xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Planejamento — {procEditandoPlan?.procedimento_nome}</DialogTitle>
            <DialogDescription>
              Ajuste sessões estimadas, dentes, região e etapas opcionais. Etapas já formalizadas são preservadas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Sessões estimadas (opcional)</Label>
                <Input
                  type="number"
                  min={1}
                  value={sessoesEstEdit}
                  onChange={(e) => setSessoesEstEdit(e.target.value)}
                  placeholder="Livre"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Elementos dentários</Label>
                <Input value={elemsPlanEdit} onChange={(e) => setElemsPlanEdit(e.target.value)} placeholder="11, 12, 21" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Região</Label>
                <Input value={regiaoPlanEdit} onChange={(e) => setRegiaoPlanEdit(e.target.value)} placeholder="Arcada superior" />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Observações</Label>
              <Textarea rows={2} value={obsPlanEdit} onChange={(e) => setObsPlanEdit(e.target.value)} />
            </div>

            <div className="space-y-2 pt-2 border-t">
              <Label className="text-xs font-semibold">Etapas opcionais</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  className="h-8 text-xs"
                  value={tituloNovaEtapaEdit}
                  onChange={(e) => setTituloNovaEtapaEdit(e.target.value)}
                  placeholder="Nova etapa..."
                />
                <div className="flex gap-1.5">
                  <Input
                    className="h-8 text-xs"
                    value={descNovaEtapaEdit}
                    onChange={(e) => setDescNovaEtapaEdit(e.target.value)}
                    placeholder="Descrição"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 min-h-0 text-xs shrink-0"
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
              {etapasEdit.map((et, idx) => (
                <div key={et.id} className="rounded-lg border border-border p-2 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium">
                    {idx + 1}. {et.titulo} {et.formalizada && <Badge variant="secondary" className="text-[9px] ml-1">Formalizada</Badge>}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button type="button" size="icon" variant="ghost" className="h-7 w-7 min-h-0" disabled={idx === 0} onClick={() => moverEtapa(idx, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="h-7 w-7 min-h-0" disabled={idx === etapasEdit.length - 1} onClick={() => moverEtapa(idx, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    {!et.formalizada && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 min-h-0 px-2 text-destructive text-[11px]"
                        onClick={() => setEtapasEdit((prev) => prev.filter((x) => x.id !== et.id))}
                      >
                        Remover
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProcEditandoPlan(null)}>Cancelar</Button>
            <Button type="button" disabled={salvandoPlan} onClick={salvarPlanejamentoEditado}>
              {salvandoPlan && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Salvar planejamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: ADICIONAR SESSÃO PLANEJADA */}
      <Dialog open={Boolean(procAddSessaoPlan)} onOpenChange={(o) => !o && setProcAddSessaoPlan(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Adicionar sessão planejada</DialogTitle>
            <DialogDescription>{procAddSessaoPlan?.procedimento_nome}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs">Objetivo da sessão</Label>
              <Input
                value={tituloSessaoPlan}
                onChange={(e) => setTituloSessaoPlan(e.target.value)}
                placeholder="Ex.: Finalização, acabamento e polimento"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Data prevista (opcional)</Label>
              <Input type="date" value={dataSessaoPlan} onChange={(e) => setDataSessaoPlan(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Observações</Label>
              <Textarea rows={2} value={obsSessaoPlan} onChange={(e) => setObsSessaoPlan(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProcAddSessaoPlan(null)}>Cancelar</Button>
            <Button type="button" disabled={salvandoSessaoPlan} onClick={handleSalvarSessaoPlanejada}>
              {salvandoSessaoPlan && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Adicionar sessão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: FINALIZAR PROCEDIMENTO (CONFIRMAÇÃO EXPRESSA — SEÇÃO 4) */}
      <Dialog open={Boolean(procParaFinalizar)} onOpenChange={(o) => !o && setProcParaFinalizar(null)}>
        <DialogContent className="max-w-md" data-testid="modal-confirmar-finalizar-proc">
          <DialogHeader>
            <DialogTitle>Finalizar procedimento clínico</DialogTitle>
            <DialogDescription>
              Confirma a conclusão clínica de <strong>{procParaFinalizar?.procedimento_nome}</strong>? Esta ação altera apenas a situação clínica (não gera nem altera cobranças financeiras).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label className="text-xs">Observações finais de conclusão (opcional)</Label>
            <Textarea
              rows={3}
              value={obsFinalizacao}
              onChange={(e) => setObsFinalizacao(e.target.value)}
              placeholder="Ex.: Finalização estética concluída com sucesso, paciente orientado sobre manutenção semestral."
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProcParaFinalizar(null)}>Cancelar</Button>
            <Button
              type="button"
              disabled={finalizando}
              onClick={handleConfirmarFinalizar}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              data-testid="btn-confirmar-finalizar-proc"
            >
              {finalizando && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Confirmar conclusão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: REABRIR PROCEDIMENTO CONCLUÍDO (JUSTIFICATIVA OBRIGATÓRIA — SEÇÃO 5) */}
      <Dialog open={Boolean(procParaReabrir)} onOpenChange={(o) => !o && setProcParaReabrir(null)}>
        <DialogContent className="max-w-md" data-testid="modal-reabrir-proc">
          <DialogHeader>
            <DialogTitle>Reabrir procedimento concluído</DialogTitle>
            <DialogDescription>
              Todo o histórico clínico e documentos já assinados serão preservados de forma imutável. Informe a justificativa para auditoria.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label className="text-xs font-semibold">Justificativa clínica obrigatória *</Label>
            <Textarea
              rows={3}
              value={justificativaReabertura}
              onChange={(e) => setJustificativaReabertura(e.target.value)}
              placeholder="Ex.: Necessidade de sessão adicional de ajuste oclusal / polimento complementar."
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProcParaReabrir(null)}>Cancelar</Button>
            <Button type="button" disabled={reabrindo} onClick={handleConfirmarReabrir}>
              {reabrindo && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Confirmar reabertura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: SUSPENDER / INTERROMPER PROCEDIMENTO */}
      <Dialog open={Boolean(procParaSuspender)} onOpenChange={(o) => !o && setProcParaSuspender(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Suspender ou interromper tratamento</DialogTitle>
            <DialogDescription>{procParaSuspender?.procedimento_nome}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label className="text-xs">Motivo / observação clínica</Label>
            <Textarea
              rows={2}
              value={justificativaSuspensao}
              onChange={(e) => setJustificativaSuspensao(e.target.value)}
              placeholder="Ex.: Paciente solicitou pausa temporária por viagem."
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProcParaSuspender(null)}>Cancelar</Button>
            <Button type="button" disabled={suspendendo} onClick={handleConfirmarSuspender}>
              Confirmar suspensão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: ASSINATURA INDISPONÍVEL COM JUSTIFICATIVA (SEÇÃO 11) */}
      <Dialog open={Boolean(sessaoIndisponivelAlvo)} onOpenChange={(o) => !o && setSessaoIndisponivelAlvo(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar assinatura indisponível</DialogTitle>
            <DialogDescription>
              A sessão clínica permanece registrada como realizada sem simular assinatura ou consentimento.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label className="text-xs font-semibold">Justificativa *</Label>
            <Textarea
              rows={3}
              value={justificativaIndisponivel}
              onChange={(e) => setJustificativaIndisponivel(e.target.value)}
              placeholder="Ex.: Paciente precisou sair com urgência e não dispunha de aparelho para assinatura no momento."
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSessaoIndisponivelAlvo(null)}>Cancelar</Button>
            <Button type="button" disabled={salvandoIndisponivel} onClick={handleConfirmarAssinaturaIndisponivel}>
              Registrar justificativa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CONFERÊNCIA HISTÓRICA CONTROLADA (INDIVIDUAL OU EM LOTE — SEÇÃO 4) */}
      <Dialog
        open={historicoModalOpen}
        onOpenChange={(o) => {
          setHistoricoModalOpen(o);
          if (!o) setOrcsSelecionadosLote([]);
        }}
      >
        <DialogContent mobileFullScreen className="max-w-2xl max-h-[88vh] overflow-y-auto" data-testid="modal-conferencia-historica-v450">
          <DialogHeader>
            <DialogTitle>Sincronização Segura — Orçamentos Aprovados</DialogTitle>
            <DialogDescription>
              Novas aprovações sincronizam automaticamente via trigger oficial. Registros aprovados anteriormente exigem sua conferência individual ou em lote, sem duplicar procedimentos nem alterar valores financeiros ou documentos assinados.
            </DialogDescription>
          </DialogHeader>

          {orcamentosPendentesSync.length > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    orcamentosPendentesSync.length > 0 &&
                    orcamentosPendentesSync.every((p) => orcsSelecionadosLote.includes(p.orcamentoId))
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      setOrcsSelecionadosLote(orcamentosPendentesSync.map((p) => p.orcamentoId));
                    } else {
                      setOrcsSelecionadosLote([]);
                    }
                  }}
                  className="h-4 w-4 accent-primary"
                />
                <span>Selecionar todos os pendentes ({orcamentosPendentesSync.length})</span>
              </label>

              <Button
                type="button"
                size="sm"
                disabled={sincronizandoLote || isSyncing || orcsSelecionadosLote.length === 0}
                onClick={async () => {
                  const ok = window.confirm(
                    `Confirmar sincronização segura de ${orcsSelecionadosLote.length} orçamento(s) aprovado(s) para a Ficha Clínica? Valores financeiros e contratos assinados não serão alterados.`
                  );
                  if (!ok) return;
                  setSincronizandoLote(true);
                  try {
                    for (const oid of orcsSelecionadosLote) {
                      await sincronizarOrcamento(oid);
                    }
                    setOrcsSelecionadosLote([]);
                  } finally {
                    setSincronizandoLote(false);
                  }
                }}
                className="h-8 min-h-0 text-xs font-semibold"
                data-testid="btn-sincronizar-lote-confirmado"
              >
                {sincronizandoLote && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                Sincronizar selecionados ({orcsSelecionadosLote.length})
              </Button>
            </div>
          )}

          <div className="space-y-3 py-1">
            {previaHistorica.map((item) => {
              const pendente = item.itensPendentesVinculo > 0;
              const selecionado = orcsSelecionadosLote.includes(item.orcamentoId);
              return (
                <div key={item.orcamentoId} className="rounded-xl border border-border p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      {pendente && (
                        <input
                          type="checkbox"
                          checked={selecionado}
                          onChange={() =>
                            setOrcsSelecionadosLote((prev) =>
                              prev.includes(item.orcamentoId)
                                ? prev.filter((x) => x !== item.orcamentoId)
                                : [...prev, item.orcamentoId]
                            )
                          }
                          className="h-4 w-4 accent-primary shrink-0"
                        />
                      )}
                      <span className="font-semibold truncate">{item.orcamentoTitulo}</span>
                    </div>
                    <Badge variant={!pendente ? 'secondary' : 'outline'}>
                      {!pendente
                        ? 'Já vinculado à Ficha'
                        : `Pendente (${item.itensPendentesVinculo} item(ns))`}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">
                    Itens contratados:{' '}
                    {item.itensContratados.map((i) => `${i.nome} (${i.quantidade}x)`).join(' • ') || 'Nenhum item clínico'}
                  </p>
                  {item.possiveisDuplicidades.length > 0 && (
                    <p className="text-amber-700 dark:text-amber-300">
                      ⚠ {item.possiveisDuplicidades.join(' ')}
                    </p>
                  )}
                  {pendente && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 min-h-0 text-xs"
                      disabled={isSyncing || sincronizandoLote}
                      onClick={() => sincronizarOrcamento(item.orcamentoId)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                      Sincronizar apenas este orçamento
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PainelPlanosTratamentoV450;
