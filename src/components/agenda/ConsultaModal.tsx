import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { consultaSchema, ConsultaFormData } from '@/schemas/validations';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { CalendarIcon, Clock, User, UserPlus, Loader2, ChevronDown, ChevronUp, SlidersHorizontal, Stethoscope, Layers, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useAuth } from '@/context/AuthContext';
import QuickPatientModal from './QuickPatientModal';
import { PacienteCombobox } from '@/components/pacientes/PacienteCombobox';
import { useDentistas } from '@/hooks/useDentistas';
import { useProcedimentos } from '@/hooks/useProcedimentos';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { useDocumentosClinicos } from '@/hooks/useDocumentosClinicos';
import { useCentralDocumentosClinicos } from '@/hooks/useCentralDocumentosClinicos';
import { calcularEstadosProcedimentosClinicos, isSessaoRealizada } from '@/utils/fichaClinicaEstadosEngine';
import RegistrarAtendimentoModal, { type DadosCienciaPosAtendimento } from '@/components/prontuarios/RegistrarAtendimentoModal';
import CentralDocumentoClinicoModal, { type ReferenciasClinicasDocumento } from '@/components/documentos-clinicos/CentralDocumentoClinicoModal';
import { useBloqueios, encontrarBloqueio, toISODate } from '@/hooks/useBloqueios';
import { Link } from 'react-router-dom';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { buildConsultaMessage, openWhatsApp } from '@/lib/whatsapp';
import { supabase } from '@/integrations/supabase/client';
import {
  calcularHoraFim,
  calcularDuracaoMinutos,
  formatarDuracaoAmigavel,
  formatarIntervaloHorario,
  isDataValida,
  normalizarHoraHHmm,
  resolverContextoDataHoraConsulta,
  timeToMinutesSeguro,
} from '@/utils/horarioConsulta';

// Períodos completos: ocupam e bloqueiam a agenda no intervalo inteiro
const PERIODOS = [
  { value: 'manha', label: 'Manhã inteira (08:00 - 12:00)', horaInicio: '08:00', horaFim: '12:00', duracao: 240 },
  { value: 'tarde', label: 'Tarde inteira (13:00 - 18:00)', horaInicio: '13:00', horaFim: '18:00', duracao: 300 },
  { value: 'noite', label: 'Noite inteira (18:00 - 22:00)', horaInicio: '18:00', horaFim: '22:00', duracao: 240 },
  { value: 'dia', label: 'Dia inteiro (08:00 - 22:00)', horaInicio: '08:00', horaFim: '22:00', duracao: 840 },
] as const;

interface ConsultaModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate?: Date;
  selectedTime?: string;
  initialPatientId?: string;
  editingConsulta?: any;
  onSaved?: (data: Date) => void;
}

const ConsultaModal = ({ isOpen, onClose, selectedDate, selectedTime, initialPatientId, editingConsulta, onSaved }: ConsultaModalProps) => {
  const { pacientes, consultas, transacoes, addConsulta, updateConsulta } = useDentalSystem();
  const { user } = useAuth();
  const { dentistas } = useDentistas();
  const { bloqueios, addBloqueio, reload: reloadBloqueios } = useBloqueios();
  const { procedimentos } = useProcedimentos();
  const procedimentosAtivos = procedimentos.filter((p) => p.ativo);
  const dentistasAtivos = dentistas.filter((d) => d.ativo);
  const [isQuickPatientModalOpen, setIsQuickPatientModalOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [pendingPatientId, setPendingPatientId] = React.useState<string | null>(null);
  const [periodoSelecionado, setPeriodoSelecionado] = React.useState<string | null>(null);
  const [isCalendarOpen, setIsCalendarOpen] = React.useState(false);
  const [mostrarOpcoesAdicionais, setMostrarOpcoesAdicionais] = React.useState(false);

  // V4.5.0: Agendamento integrado em destaque — múltiplos procedimentos, tipo de sessão e atendimento unificado
  type TipoSessaoAgenda = 'proxima_sessao' | 'sessao_planejada' | 'sessao_adicional' | 'retorno' | 'manutencao';
  const [vinculoProcId, setVinculoProcId] = React.useState<string>('nenhum');
  const [vinculoProcsIds, setVinculoProcsIds] = React.useState<string[]>([]);
  const [tipoSessaoAgenda, setTipoSessaoAgenda] = React.useState<TipoSessaoAgenda>('proxima_sessao');
  const [sessaoPlanejadaSelecionadaId, setSessaoPlanejadaSelecionadaId] = React.useState<string>('');
  const [vinculoEtapaId, setVinculoEtapaId] = React.useState<string>('nenhuma');
  const [sessaoPrevistaNum, setSessaoPrevistaNum] = React.useState<string>('');
  const [atendimentoModalOpen, setAtendimentoModalOpen] = React.useState(false);
  const [cienciaModalState, setCienciaModalState] = React.useState<{
    open: boolean;
    modeloCodigo?: string;
    valores?: Record<string, string>;
    refs?: ReferenciasClinicasDocumento;
    procs?: Array<{ id: string; nome: string; dataRealizacao?: string; origem?: string }>;
    dataIso?: string;
  }>({ open: false });


  const [avisoContextoDataHora, setAvisoContextoDataHora] = React.useState<string | null>(null);

  const contextoPadrao = React.useMemo(
    () =>
      resolverContextoDataHoraConsulta({
        editingConsulta,
        selectedDate,
        selectedTime,
      }),
    // Apenas para defaultValues iniciais do useForm
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const form = useForm<ConsultaFormData>({
    resolver: zodResolver(consultaSchema),
    defaultValues: {
      data: contextoPadrao.data as any,
      hora: contextoPadrao.hora,
      horaFim: contextoPadrao.horaFim,
      duracao: contextoPadrao.duracao,
      status: 'agendado',
      procedimento: '',
      dentista: '',
      pacienteId: '',
      observacoes: ''
    }
  });

  const prevOpenRef = React.useRef(false);
  const prevEditingIdRef = React.useRef<string | null>(null);

  // Inicializar todos os campos somente ao abrir (sem sobrescrever dados
  // digitados pelo usuário caso o componente pai sofra re-renderização externa).
  React.useEffect(() => {
    if (!isOpen) {
      prevOpenRef.current = false;
      prevEditingIdRef.current = null;
      return;
    }

    const currentEditingId = editingConsulta?.id || null;
    const isOpening = !prevOpenRef.current;
    const isEditingChanged = currentEditingId !== prevEditingIdRef.current;

    if (isOpening || isEditingChanged) {
      prevOpenRef.current = true;
      prevEditingIdRef.current = currentEditingId;

      const ctx = resolverContextoDataHoraConsulta({
        editingConsulta,
        selectedDate,
        selectedTime,
      });
      const avisos = [ctx.avisoDataInvalida, ctx.avisoHoraInvalida].filter(Boolean);
      setAvisoContextoDataHora(avisos.length > 0 ? avisos.join(' ') : null);

      if (editingConsulta) {
        form.reset({
          data: ctx.data as any,
          hora: ctx.hora,
          horaFim: ctx.horaFim,
          duracao: ctx.duracao,
          status: editingConsulta.status === 'remarcado' ? 'agendado' : (editingConsulta.status || 'agendado'),
          procedimento: editingConsulta.procedimento || editingConsulta.procedure || '',
          dentista: (editingConsulta.dentista || editingConsulta.dentist || '') === 'none' ? '' : (editingConsulta.dentista || editingConsulta.dentist || ''),
          pacienteId: editingConsulta.pacienteId || editingConsulta.paciente_id || initialPatientId || '',
          observacoes: String(editingConsulta.observacoes || '').replace(/\s*\[V450_PROCS:[^\]]+\]/g, '').trim(),
          valor: editingConsulta.valor !== null && editingConsulta.valor !== undefined && !isNaN(Number(editingConsulta.valor)) ? Number(editingConsulta.valor) : undefined,
        });
      } else {
        form.reset({
          data: ctx.data as any,
          hora: ctx.hora,
          horaFim: ctx.horaFim,
          duracao: ctx.duracao,
          status: 'agendado',
          procedimento: '',
          dentista: '',
          pacienteId: initialPatientId || '',
          observacoes: ''
        });
      }
      setPeriodoSelecionado(null);
      setIsCalendarOpen(false);
      setMostrarOpcoesAdicionais(false);
      const idPrincipal = editingConsulta?.tratamentoProcedimentoId || 'nenhum';
      // Extrai múltiplos IDs se salvos anteriormente nas observações técnicas ou usa o principal
      const obsRaw = String(editingConsulta?.observacoes || '');
      const matchMulti = obsRaw.match(/\[V450_PROCS:([^\]]+)\]/);
      const idsSalvos = matchMulti
        ? matchMulti[1].split(',').map((s) => s.trim()).filter(Boolean)
        : idPrincipal !== 'nenhum'
          ? [idPrincipal]
          : [];
      setVinculoProcId(idPrincipal);
      setVinculoProcsIds(idsSalvos);
      setTipoSessaoAgenda('proxima_sessao');
      setSessaoPlanejadaSelecionadaId('');
      setVinculoEtapaId(editingConsulta?.etapaId || 'nenhuma');
      setSessaoPrevistaNum(
        editingConsulta?.sessaoPrevistaNumero ? String(editingConsulta.sessaoPrevistaNumero) : ''
      );
    }
  }, [isOpen, selectedDate, selectedTime, initialPatientId, editingConsulta, form]);

  const pacienteSelecionadoId = form.watch('pacienteId');
  const pacienteSelecionadoObj = React.useMemo(
    () => pacientes.find((p) => p.id === pacienteSelecionadoId) || null,
    [pacientes, pacienteSelecionadoId]
  );
  const { procedimentos: tratamentosPaciente } = useTratamentos(
    isOpen && pacienteSelecionadoId ? pacienteSelecionadoId : undefined
  );
  const { orcamentos: orcamentosPaciente } = useOrcamentos(
    isOpen && pacienteSelecionadoId ? pacienteSelecionadoId : undefined
  );
  const { documentos: docsPaciente } = useDocumentosClinicos(
    isOpen && pacienteSelecionadoId ? pacienteSelecionadoId : undefined
  );
  const { documentos: docsCentralPaciente } = useCentralDocumentosClinicos(
    pacienteSelecionadoId || undefined,
    isOpen && Boolean(pacienteSelecionadoId)
  );

  const estadosTratamentosPaciente = React.useMemo(
    () =>
      calcularEstadosProcedimentosClinicos({
        procedimentos: tratamentosPaciente || [],
        orcamentos: orcamentosPaciente || [],
        contratos: (docsPaciente || []).filter((d) => d.tipo === 'contrato'),
        transacoes: (transacoes || []).filter(
          (t: any) => !pacienteSelecionadoId || !t?.pacienteId || t.pacienteId === pacienteSelecionadoId
        ),
        documentosCentral: docsCentralPaciente || [],
      }),
    [tratamentosPaciente, orcamentosPaciente, docsPaciente, transacoes, pacienteSelecionadoId, docsCentralPaciente]
  );

  // Prioriza: (1) contratados/aprovados em andamento ou a realizar (inclusive quitados!), (2) sessões pendentes, (3) demais ativos
  const tratamentosAtivosPaciente = React.useMemo(() => {
    const elegiveis = (tratamentosPaciente || []).filter(
      (t) => t.status !== 'cancelado' && t.status !== 'pre_existente'
    );
    const pesoPrioridade = (t: (typeof elegiveis)[number]) => {
      const est = estadosTratamentosPaciente.get(t.id);
      let score = 0;
      if (est?.situacaoClinica === 'em_andamento') score += 50;
      else if (est?.situacaoClinica === 'a_realizar') score += 45;
      else if (est?.situacaoClinica === 'planejado') score += 20;
      else if (est?.situacaoClinica === 'concluido') score -= 30;
      if (est?.situacaoComercial === 'contratado') score += 30;
      else if (est?.situacaoComercial === 'contrato_aguardando_assinatura' || est?.situacaoComercial === 'aprovado_contrato_pendente') score += 25;
      if (est?.situacaoFinanceira === 'quitado' && est?.situacaoClinica !== 'concluido') score += 15;
      if ((est?.sessoesPlanejadasQtd || 0) > 0) score += 10;
      return score;
    };
    return [...elegiveis].sort((a, b) => pesoPrioridade(b) - pesoPrioridade(a));
  }, [tratamentosPaciente, estadosTratamentosPaciente]);

  const procVinculadoObj = React.useMemo(
    () =>
      tratamentosAtivosPaciente.find((t) => t.id === (vinculoProcsIds[0] || vinculoProcId)) || null,
    [tratamentosAtivosPaciente, vinculoProcsIds, vinculoProcId]
  );

  const atualizarResumoProcedimentoAgenda = (
    idsSelecionados: string[],
    tipoSess: TipoSessaoAgenda,
    numSess?: string
  ) => {
    const procs = tratamentosAtivosPaciente.filter((t) => idsSelecionados.includes(t.id));
    if (procs.length === 0) return;
    const labelTipo: Record<TipoSessaoAgenda, string> = {
      proxima_sessao: numSess ? `Sessão ${numSess}` : 'Próxima sessão',
      sessao_planejada: numSess ? `Sessão planejada ${numSess}` : 'Sessão planejada',
      sessao_adicional: numSess ? `Sessão adicional ${numSess}` : 'Sessão adicional',
      retorno: 'Retorno',
      manutencao: 'Manutenção',
    };
    const texto =
      procs.length === 1
        ? `${procs[0].procedimento_nome} — ${labelTipo[tipoSess]}`
        : `${procs.map((p) => p.procedimento_nome).join(' + ')} (${labelTipo[tipoSess]})`;
    form.setValue('procedimento', texto, { shouldDirty: true, shouldValidate: true });
  };

  const toggleTratamentoNoAgendamento = (proc: (typeof tratamentosAtivosPaciente)[number]) => {
    setVinculoProcsIds((prev) => {
      const existe = prev.includes(proc.id);
      const next = existe ? prev.filter((id) => id !== proc.id) : [...prev, proc.id];
      const principal = next[0] || 'nenhum';
      setVinculoProcId(principal);
      setVinculoEtapaId('nenhuma');
      setSessaoPlanejadaSelecionadaId('');

      if (next.length > 0) {
        const firstObj = tratamentosAtivosPaciente.find((t) => t.id === next[0]);
        const realizadas = (firstObj?.sessoes || []).filter(isSessaoRealizada).length;
        const proxNum = String(realizadas + 1);
        setSessaoPrevistaNum(proxNum);
        atualizarResumoProcedimentoAgenda(next, tipoSessaoAgenda, proxNum);
      } else {
        setSessaoPrevistaNum('');
      }
      return next;
    });
  };

  const handleHoraInicioChange = (novoInicio: string) => {
    form.setValue('hora', novoInicio, { shouldValidate: true, shouldDirty: true });
    const horaValida = normalizarHoraHHmm(novoInicio);
    if (!horaValida) {
      form.setValue('horaFim', '', { shouldDirty: true });
      return;
    }
    const durAtual = form.getValues('duracao') || 60;
    const novoFim = calcularHoraFim(horaValida, durAtual);
    form.setValue('horaFim', novoFim, { shouldValidate: true, shouldDirty: true });
    if (avisoContextoDataHora) setAvisoContextoDataHora(null);
  };

  const handleHoraFimChange = (novoFim: string) => {
    form.setValue('horaFim', novoFim, { shouldValidate: true, shouldDirty: true });
    const inicioValido = normalizarHoraHHmm(form.getValues('hora'));
    const fimValido = normalizarHoraHHmm(novoFim);
    if (inicioValido && fimValido) {
      const novaDuracao = calcularDuracaoMinutos(inicioValido, fimValido);
      form.setValue('duracao', novaDuracao, { shouldValidate: true, shouldDirty: true });
    }
    setPeriodoSelecionado(null);
  };

  const handleDuracaoChange = (novaDuracao: number) => {
    const durClamped = Number.isFinite(novaDuracao) ? Math.max(5, Math.round(novaDuracao)) : 60;
    form.setValue('duracao', durClamped, { shouldValidate: true, shouldDirty: true });
    const inicioValido = normalizarHoraHHmm(form.getValues('hora'));
    if (inicioValido) {
      const novoFim = calcularHoraFim(inicioValido, durClamped);
      form.setValue('horaFim', novoFim, { shouldValidate: true, shouldDirty: true });
    }
    setPeriodoSelecionado(null);
  };

  const handlePeriodoChange = (val: string) => {
    const periodo = PERIODOS.find((p) => p.value === val);
    if (periodo) {
      setPeriodoSelecionado(periodo.value);
      form.setValue('hora', periodo.horaInicio, { shouldValidate: true, shouldDirty: true });
      form.setValue('horaFim', periodo.horaFim, { shouldValidate: true, shouldDirty: true });
      form.setValue('duracao', periodo.duracao, { shouldValidate: true, shouldDirty: true });
    } else {
      setPeriodoSelecionado(null);
      setIsCalendarOpen(false);
      setMostrarOpcoesAdicionais(false);
    }
  };



  // Quando um paciente acabou de ser criado e apareceu na lista, seleciona-o
  React.useEffect(() => {
    if (!pendingPatientId) return;
    if (pacientes.some((p) => p.id === pendingPatientId)) {
      form.setValue('pacienteId', pendingPatientId, { shouldValidate: true, shouldDirty: true });
      setPendingPatientId(null);
    }
  }, [pendingPatientId, pacientes, form]);

  const toMinutes = (hora: string) => timeToMinutesSeguro(hora) ?? 0;

  // Detecta sobreposição de horário para o mesmo dentista na mesma data
  const findConflito = (data: ConsultaFormData) => {
    const dataIsoAlvo = toISODate(data.data);
    if (!dataIsoAlvo) return undefined;
    const inicio = toMinutes(data.hora);
    const fim = inicio + (data.duracao || 60);
    return consultas.find((c) => {
      // Ignora a própria consulta em edição
      if (editingConsulta && (c.id === editingConsulta.id || c.id === editingConsulta._id)) return false;
      // Ignora consultas canceladas ou remarcadas
      if (c.status === 'cancelado' || c.status === 'remarcado') return false;
      // Se a consulta pertencer à MESMA paciente, permite editar e prolongar!
      if (c.pacienteId && data.pacienteId && c.pacienteId === data.pacienteId) return false;
      if (!c.dentista || !data.dentista) return false;
      if (c.dentista !== data.dentista) return false;
      const cIso = toISODate(c.data);
      if (!cIso || cIso !== dataIsoAlvo) return false;
      const cInicio = toMinutes(c.hora);
      const cFim = cInicio + (c.duracao || 60);
      return inicio < cFim && cInicio < fim;
    });
  };

  const onSubmit = async (data: ConsultaFormData) => {
    const currentUserId = user?.id || (await supabase.auth.getSession()).data.session?.user?.id;
    if (!currentUserId && !editingConsulta?.id) {
      toast.error('Usuário não autenticado. Por favor, recarregue a página.');
      return;
    }

    const pacienteAtual = pacientes.find((p) => p.id === data.pacienteId);
    const pacienteNome = pacienteAtual?.nome;

    // Passa o nome da paciente para que o bloqueio gerado para ela mesma não impeça a edição/prolongamento
    const bloqueio = encontrarBloqueio(
      bloqueios,
      data.data,
      data.hora,
      data.duracao || 60,
      data.dentista,
      pacienteNome
    );
    if (bloqueio) {
      toast.error(`Horário bloqueado: ${bloqueio.titulo || 'indisponível'}.`);
      return;
    }

    const conflito = findConflito(data);
    if (conflito) {
      const nomeConflito = pacientes.find((p) => p.id === conflito.pacienteId)?.nome || 'outro paciente';
      toast.error(
        `Conflito de horário: ${data.dentista} já tem consulta às ${conflito.hora} (${conflito.duracao || 60}min) com ${nomeConflito}.`
      );
      return;
    }

    try {
      setIsLoading(true);
      const obsLimpa = String(data.observacoes || '').replace(/\s*\[V450_PROCS:[^\]]+\]/g, '').trim();
      const obsComMulti =
        vinculoProcsIds.length > 1
          ? `${obsLimpa ? `${obsLimpa}\n` : ''}[V450_PROCS:${vinculoProcsIds.join(',')}]`
          : obsLimpa;

      const consultaData = {
        pacienteId: data.pacienteId,
        pacienteNome: pacienteNome || '',
        data: data.data,
        hora: data.hora,
        duracao: data.duracao,
        procedimento: data.procedimento,
        status: data.status,
        dentista: data.dentista === 'none' ? '' : (data.dentista || ''),
        observacoes: obsComMulti,
        valor: data.valor ?? undefined,
        confirmacaoStatus: 'pendente' as const,
        orcamentoId: procVinculadoObj?.orcamento_id || editingConsulta?.orcamentoId || undefined,
        tratamentoProcedimentoId: vinculoProcsIds[0] || (vinculoProcId !== 'nenhum' ? vinculoProcId : undefined),
        etapaId: vinculoEtapaId !== 'nenhuma' ? vinculoEtapaId : undefined,
        sessaoPrevistaNumero: sessaoPrevistaNum ? Number(sessaoPrevistaNum) || undefined : undefined,
      };

      if (editingConsulta?.id) {
        await updateConsulta(editingConsulta.id, consultaData);
        // Se tinha bloqueio antigo gerado para esse paciente neste mesmo dia, limpa para atualizar
        const dia = toISODate(data.data);
        if (pacienteNome) {
          try {
            await supabase
              .from('bloqueios_agenda')
              .delete()
              .eq('data_inicio', dia)
              .ilike('titulo', `%${pacienteNome}%`);
          } catch (e) {
            console.warn('Aviso ao limpar bloqueio anterior:', e);
          }
        }
      } else {
        await addConsulta({ ...consultaData, userId: currentUserId || '' });
      }

      // Período completo: bloquear a agenda no intervalo
      const periodo = PERIODOS.find((p) => p.value === periodoSelecionado);
      if (periodo) {
        const dia = toISODate(data.data);
        await addBloqueio({
          titulo: `${periodo.label.split(' (')[0]} reservada - ${pacienteNome || 'Paciente'}`,
          dentista: data.dentista || null,
          dataInicio: dia,
          dataFim: dia,
          horaInicio: periodo.horaInicio,
          horaFim: periodo.horaFim,
          diaInteiro: false,
          observacoes: data.procedimento || null,
        });
      } else {
        reloadBloqueios();
      }

      // Avisar a dentista pelo WhatsApp
      const dentista = dentistasAtivos.find((d) => d.nome === data.dentista);
      const paciente = pacientes.find((p) => p.id === data.pacienteId);
      if (dentista) {
        const mensagem = buildConsultaMessage({
          dentistaNome: dentista.nome,
          pacienteNome: paciente?.nome,
          data: data.data,
          hora: data.hora,
          duracao: data.duracao,
          procedimento: data.procedimento,
          observacoes: data.observacoes || undefined,
        });
        const aberto = openWhatsApp(dentista.telefone, mensagem);
        if (!aberto) {
          toast.warning(`Sem WhatsApp válido para ${dentista.nome}. Cadastre o telefone em Configurações > Dentistas.`);
        }
      }

      onSaved?.(data.data);
      onClose();
      form.reset();
    } catch (error: any) {
      console.error('Erro ao salvar consulta:', error);
      toast.error(
        (editingConsulta ? 'Erro ao salvar remarcação: ' : 'Erro ao agendar consulta: ') +
          (error?.message || 'Tente novamente')
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handlePatientCreated = (patientId: string) => {
    // Seta imediatamente; o useEffect garante a seleção quando a lista atualizar
    form.setValue('pacienteId', patientId, { shouldValidate: true, shouldDirty: true });
    setPendingPatientId(patientId);
    setIsQuickPatientModalOpen(false);
    toast.success('Paciente selecionado! Complete o agendamento da consulta.');
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent
          mobileFullScreen
          className="max-w-lg sm:max-w-xl p-0 gap-0 overflow-hidden"
          data-testid="modal-nova-consulta"
          onInteractOutside={(e) => {
            const target = e.target as HTMLElement;
            if (isCalendarOpen || target?.closest?.('[data-radix-popper-content-wrapper]') || target?.closest?.('.rdp')) {
              e.preventDefault();
            }
          }}
          onPointerDownOutside={(e) => {
            if (isCalendarOpen) {
              e.preventDefault();
            }
          }}
        >
          <DialogHeader className="px-4 sm:px-5 py-3 border-b border-border/70 shrink-0 text-left pr-12">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <CalendarIcon className="h-4 w-4 text-primary shrink-0" />
              <span>{editingConsulta ? 'Remarcar Consulta' : 'Nova Consulta'}</span>
            </DialogTitle>
          </DialogHeader>

          <Form {...form}>
            <form
              onSubmit={(e) => {
                form.handleSubmit(
                  async (formData) => {
                    await onSubmit(formData);
                  },
                  (errors) => {
                    console.error('Erros no formulário de consulta:', errors);
                    const errorMsgs = Object.entries(errors)
                      .map(([key, err]) => `${key}: ${err?.message || 'inválido'}`)
                      .join(' | ');
                    toast.error(`Verifique os campos: ${errorMsgs}`);
                  }
                )(e);
              }}
              className="flex flex-col flex-1 min-h-0"
            >
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 space-y-3.5">
                {avisoContextoDataHora && (
                  <div
                    data-testid="alerta-data-hora-invalida-consulta"
                    className="rounded-lg border border-amber-500/50 bg-amber-50/90 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
                  >
                    {avisoContextoDataHora}
                  </div>
                )}

                {/* 1. Paciente */}
                <FormField
                  control={form.control}
                  name="pacienteId"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel className="flex items-center gap-1.5 text-xs font-semibold">
                        <User className="h-3.5 w-3.5 text-primary" />
                        Paciente
                      </FormLabel>
                      <div className="flex gap-2 items-center">
                        <div className="flex-1 min-w-0">
                          <PacienteCombobox
                            pacientes={pacientes}
                            value={field.value}
                            onChange={field.onChange}
                            onAddNew={() => setIsQuickPatientModalOpen(true)}
                            placeholder="Buscar paciente por nome..."
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => setIsQuickPatientModalOpen(true)}
                          className="shrink-0 h-11 w-11 sm:h-10 sm:w-10 hover:bg-emerald-500/10 hover:text-emerald-600 hover:border-emerald-500/40 transition-colors"
                          title="Cadastrar novo paciente"
                          aria-label="Cadastrar novo paciente"
                        >
                          <UserPlus className="h-4 w-4" />
                        </Button>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 1B. AGENDAMENTO INTEGRADO EM DESTAQUE — Tratamentos Contratados e Sessões (V4.5.0 Seção 2) */}
                {pacienteSelecionadoId && tratamentosAtivosPaciente.length > 0 && (
                  <div
                    data-testid="bloco-tratamentos-agendamento-destaque"
                    className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <Layers className="h-3.5 w-3.5 shrink-0" />
                        Tratamentos do paciente ({tratamentosAtivosPaciente.length})
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Opcional • marque 1 ou mais procedimentos (ou agende avulso abaixo)
                      </span>
                    </div>

                    <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                      {tratamentosAtivosPaciente.map((t) => {
                        const est = estadosTratamentosPaciente.get(t.id);
                        const marcado = vinculoProcsIds.includes(t.id);
                        const sessReal = est?.sessoesRealizadasQtd || 0;
                        const sessPlan = est?.sessoesPlanejadasQtd || 0;
                        const cbId = `cb-agenda-trat-${t.id}`;
                        return (
                          <label
                            key={t.id}
                            htmlFor={cbId}
                            data-testid={`agenda-tratamento-item-${t.id}`}
                            className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-colors ${
                              marcado
                                ? 'border-emerald-500 bg-emerald-500/12'
                                : 'border-border/80 bg-background hover:border-emerald-500/40'
                            }`}
                          >
                            <Checkbox
                              id={cbId}
                              checked={marcado}
                              onCheckedChange={() => toggleTratamentoNoAgendamento(t)}
                              className="mt-0.5 shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-foreground leading-snug">
                                  {t.procedimento_nome}
                                </span>
                                {est && (
                                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                    {est.labelClinica}
                                  </Badge>
                                )}
                                {est?.situacaoComercial === 'contratado' && (
                                  <Badge className="text-[10px] px-1.5 py-0 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                    Contratado
                                  </Badge>
                                )}
                                {est?.situacaoFinanceira === 'quitado' && est?.situacaoClinica !== 'concluido' && (
                                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                    Quitado
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[11px] text-muted-foreground">
                                {sessReal} {sessReal === 1 ? 'sessão realizada' : 'sessões realizadas'}
                                {t.sessoes_estimadas ? ` (est. ${t.sessoes_estimadas})` : ''}
                                {sessPlan > 0 ? ` • ${sessPlan} planejada(s)` : ''}
                                {t.plano_titulo ? ` • ${t.plano_titulo}` : ''}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {/* Opções de sessão quando 1 ou mais tratamentos forem marcados */}
                    {vinculoProcsIds.length > 0 && (
                      <div className="pt-2 border-t border-emerald-500/25 space-y-2">
                        <div className="flex flex-wrap gap-1.5" data-testid="seletor-tipo-sessao-agenda">
                          {(
                            [
                              { id: 'proxima_sessao', label: 'Próxima sessão' },
                              { id: 'sessao_planejada', label: 'Sessão planejada' },
                              { id: 'sessao_adicional', label: 'Sessão adicional' },
                              { id: 'retorno', label: 'Retorno' },
                              { id: 'manutencao', label: 'Manutenção' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setTipoSessaoAgenda(opt.id);
                                atualizarResumoProcedimentoAgenda(vinculoProcsIds, opt.id, sessaoPrevistaNum);
                              }}
                              className={`h-7 min-h-0 px-2.5 rounded-full text-[11px] font-semibold border transition-colors ${
                                tipoSessaoAgenda === opt.id
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-background text-foreground border-border hover:border-emerald-500/50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {tipoSessaoAgenda === 'sessao_planejada' && procVinculadoObj && (
                            <Select
                              value={sessaoPlanejadaSelecionadaId || 'nenhuma'}
                              onValueChange={(sid) => {
                                setSessaoPlanejadaSelecionadaId(sid === 'nenhuma' ? '' : sid);
                                const sp = (procVinculadoObj.sessoes || []).find((s) => s.id === sid);
                                if (sp) {
                                  const numStr = String(sp.numero_sessao);
                                  setSessaoPrevistaNum(numStr);
                                  atualizarResumoProcedimentoAgenda(vinculoProcsIds, 'sessao_planejada', numStr);
                                }
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue placeholder="Escolher sessão planejada..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="nenhuma" className="text-xs">Nova / sem pré-cadastro</SelectItem>
                                {(procVinculadoObj.sessoes || [])
                                  .filter((s) => s.status === 'prevista' || s.status === 'agendada')
                                  .map((s) => (
                                    <SelectItem key={s.id} value={s.id} className="text-xs">
                                      Sessão #{s.numero_sessao} — {s.nome_objetivo}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          )}

                          {procVinculadoObj?.etapas && procVinculadoObj.etapas.length > 0 && (
                            <Select value={vinculoEtapaId} onValueChange={setVinculoEtapaId}>
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue placeholder="Etapa prevista (opcional)" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="nenhuma" className="text-xs">Etapa livre / todas</SelectItem>
                                {procVinculadoObj.etapas.map((et) => (
                                  <SelectItem key={et.id} value={et.id} className="text-xs">
                                    {et.ordem}. {et.titulo}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}

                          <Input
                            type="number"
                            min={1}
                            value={sessaoPrevistaNum}
                            onChange={(e) => {
                              setSessaoPrevistaNum(e.target.value);
                              atualizarResumoProcedimentoAgenda(vinculoProcsIds, tipoSessaoAgenda, e.target.value);
                            }}
                            placeholder="Sessão nº (sem limite fixo)"
                            className="h-8 text-xs bg-background"
                          />
                        </div>

                        <p className="text-[10px] text-muted-foreground">
                          Agendar esta sessão não a marca como realizada nem gera cobrança financeira.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. Procedimento */}
                <FormField
                  control={form.control}
                  name="procedimento"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel className="text-xs font-semibold">Procedimento</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Selecione ou digite o procedimento..."
                          list="lista-procedimentos"
                          className="h-11 sm:h-10 text-sm sm:text-xs"
                          {...field}
                          onChange={(e) => {
                            field.onChange(e);
                            const proc = procedimentosAtivos.find(
                              (p) => p.nome.toLowerCase() === e.target.value.toLowerCase()
                            );
                            if (proc) {
                              handleDuracaoChange(proc.duracaoMinutos || 60);
                              if (proc.preco > 0) form.setValue('valor', proc.preco);
                            }
                          }}
                        />
                      </FormControl>
                      <datalist id="lista-procedimentos">
                        {procedimentosAtivos.map((p) => (
                          <option key={p.id} value={p.nome} />
                        ))}
                      </datalist>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* 3. Data */}
                <FormField
                  control={form.control}
                  name="data"
                  render={({ field }) => (
                    <FormItem className="flex flex-col space-y-1">
                      <div className="flex items-center justify-between">
                        <FormLabel className="text-xs font-semibold">Data</FormLabel>
                        {isCalendarOpen && (
                          <button
                            type="button"
                            onClick={() => setIsCalendarOpen(false)}
                            className="text-xs text-primary font-medium hover:underline cursor-pointer"
                          >
                            Ocultar calendário
                          </button>
                        )}
                      </div>
                      <FormControl>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setIsCalendarOpen((prev) => !prev)}
                          className={cn(
                            'w-full justify-between text-left font-medium h-11 sm:h-10 text-sm sm:text-xs border-input transition-colors',
                            !field.value && 'text-muted-foreground',
                            isCalendarOpen && 'border-primary ring-1 ring-primary bg-primary/5 font-semibold text-primary'
                          )}
                        >
                          <span className="truncate" data-testid="consulta-data-label">
                            {isDataValida(field.value)
                              ? format(field.value, 'dd/MM/yyyy (EEEE)', { locale: ptBR })
                              : 'Selecione uma data válida'}
                          </span>
                          <CalendarIcon className="h-4 w-4 text-primary opacity-80 shrink-0 ml-1" />
                        </Button>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {isCalendarOpen && (
                  <div className="p-2.5 border rounded-xl bg-muted/20 border-primary/30 flex flex-col items-center justify-center w-full">
                    <Calendar
                      mode="single"
                      selected={isDataValida(form.watch('data')) ? form.watch('data') : undefined}
                      onSelect={(date) => {
                        if (!isDataValida(date)) return;
                        form.setValue('data', new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9, 0, 0), {
                          shouldValidate: true,
                          shouldDirty: true,
                        });
                        if (avisoContextoDataHora) setAvisoContextoDataHora(null);
                        setIsCalendarOpen(false);
                      }}
                      locale={ptBR}
                      className="p-1 pointer-events-auto max-w-full"
                    />
                  </div>
                )}

                {/* 4. Horário inicial, Duração e Horário final (automático e editável) */}
                <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                      <Clock className="h-3.5 w-3.5 text-primary shrink-0" />
                      Horário e duração
                    </span>
                    <span className="text-[11px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full whitespace-nowrap">
                      {formatarIntervaloHorario(form.watch('hora'), form.watch('duracao'))}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <FormField
                      control={form.control}
                      name="hora"
                      render={({ field }) => (
                        <FormItem className="space-y-1">
                          <FormLabel className="text-[11px] text-muted-foreground font-medium">
                            Início
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="time"
                              value={field.value}
                              onChange={(e) => handleHoraInicioChange(e.target.value)}
                              className="h-10 text-xs font-semibold bg-background px-2"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="horaFim"
                      render={({ field }) => (
                        <FormItem className="space-y-1">
                          <FormLabel className="text-[11px] text-muted-foreground font-medium">
                            Fim
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="time"
                              value={field.value || calcularHoraFim(form.watch('hora'), form.watch('duracao'))}
                              onChange={(e) => handleHoraFimChange(e.target.value)}
                              className="h-10 text-xs font-semibold bg-background px-2"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormItem className="space-y-1">
                      <FormLabel className="text-[11px] text-muted-foreground font-medium">
                        Duração
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={5}
                          step={5}
                          value={form.watch('duracao') || 60}
                          onChange={(e) => handleDuracaoChange(Number(e.target.value) || 60)}
                          className="h-10 text-xs font-bold text-center bg-background px-2"
                          aria-label="Duração em minutos"
                        />
                      </FormControl>
                    </FormItem>
                  </div>

                  {/* Atalhos compactos de duração */}
                  <div className="grid grid-cols-5 gap-1.5 pt-1">
                    {[
                      { min: 30, label: '30m' },
                      { min: 45, label: '45m' },
                      { min: 60, label: '1h' },
                      { min: 90, label: '1h30' },
                      { min: 120, label: '2h' },
                    ].map((item) => {
                      const ativo = form.watch('duracao') === item.min && !periodoSelecionado;
                      return (
                        <button
                          key={item.min}
                          type="button"
                          onClick={() => handleDuracaoChange(item.min)}
                          className={cn(
                            'min-h-[36px] text-xs rounded-lg font-semibold border transition-colors cursor-pointer',
                            ativo
                              ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                              : 'bg-background hover:bg-muted text-muted-foreground border-border'
                          )}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {periodoSelecionado && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                      Período completo selecionado: a agenda será bloqueada neste intervalo.
                    </p>
                  )}
                </div>

                {/* 5. Opções adicionais (recolhível: Status, Dentista, Período completo e Observações) */}
                <div className="rounded-xl border border-border/80 bg-card overflow-hidden">
                  <button
                    type="button"
                    data-testid="btn-opcoes-adicionais-consulta"
                    onClick={() => setMostrarOpcoesAdicionais((v) => !v)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-muted/40 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <SlidersHorizontal className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="text-xs font-semibold text-foreground">Opções adicionais</span>
                      <span className="text-[11px] text-muted-foreground truncate">
                        ({form.watch('status') === 'agendado' ? 'Agendado' : form.watch('status')}
                        {form.watch('dentista') ? ` · ${form.watch('dentista')}` : ''})
                      </span>
                    </div>
                    {mostrarOpcoesAdicionais ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                  </button>

                  {mostrarOpcoesAdicionais && (
                    <div
                      data-testid="secao-opcoes-adicionais-consulta"
                      className="px-3.5 pb-3.5 pt-2 border-t border-border/60 space-y-3 bg-muted/15"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <FormField
                          control={form.control}
                          name="status"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs">Status</FormLabel>
                              <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl>
                                  <SelectTrigger className="h-10 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="agendado">Agendado</SelectItem>
                                  <SelectItem value="confirmado">Confirmado</SelectItem>
                                  <SelectItem value="realizado">Realizado</SelectItem>
                                  <SelectItem value="remarcado">Remarcado</SelectItem>
                                  <SelectItem value="faltou">Faltou</SelectItem>
                                  <SelectItem value="cancelado">Cancelado</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="dentista"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs">Dentista</FormLabel>
                              <Select onValueChange={field.onChange} value={field.value || 'none'}>
                                <FormControl>
                                  <SelectTrigger className="h-10 text-xs">
                                    <SelectValue placeholder="Selecione um dentista" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="none">Sem dentista específico</SelectItem>
                                  {dentistasAtivos.map((d) => (
                                    <SelectItem key={d.id} value={d.nome}>
                                      {d.nome}{d.especialidade ? ' - ' + d.especialidade : ''}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-medium text-foreground block">Período completo</label>
                        <Select
                          value={periodoSelecionado ?? 'none_periodo'}
                          onValueChange={(val) => handlePeriodoChange(val === 'none_periodo' ? '' : val)}
                        >
                          <SelectTrigger className="h-10 text-xs bg-background">
                            <SelectValue placeholder="Horário normal (sem bloqueio de período)" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none_periodo" className="text-xs">
                              Horário normal
                            </SelectItem>
                            {PERIODOS.map((p) => (
                              <SelectItem key={p.value} value={p.value} className="text-xs">
                                {p.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <FormField
                        control={form.control}
                        name="observacoes"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs">Observações</FormLabel>
                            <FormControl>
                              <Textarea
                                placeholder="Observações adicionais..."
                                className="resize-none text-xs min-h-[64px] py-2"
                                rows={2}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Rodapé fixo compacto */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-border/70 bg-background/95 backdrop-blur-sm shrink-0">
                <div>
                  {editingConsulta?.id && pacienteSelecionadoObj && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setAtendimentoModalOpen(true)}
                      className="h-9 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                      data-testid="btn-consulta-iniciar-atendimento"
                    >
                      <Stethoscope className="h-3.5 w-3.5 mr-1.5" />
                      Iniciar atendimento
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={onClose} className="h-10 sm:h-9 px-4 text-xs">
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={isLoading} className="h-10 sm:h-9 px-4 text-xs font-semibold bg-primary text-primary-foreground shadow-xs">
                    {isLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                    {editingConsulta ? 'Salvar alterações' : 'Agendar consulta'}
                  </Button>
                </div>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {atendimentoModalOpen && pacienteSelecionadoObj && (
        <RegistrarAtendimentoModal
          open={atendimentoModalOpen}
          onOpenChange={(v) => {
            setAtendimentoModalOpen(v);
            if (!v && !cienciaModalState.open) onClose();
          }}
          patient={pacienteSelecionadoObj}
          consultaVinculada={editingConsulta}
          procedimentoPreSelecionado={procVinculadoObj}
          procedimentosPreSelecionadosIds={vinculoProcsIds}
          etapaPreSelecionadaId={vinculoEtapaId !== 'nenhuma' ? vinculoEtapaId : null}
          onAbrirCienciaSessao={(dados: DadosCienciaPosAtendimento) => {
            setCienciaModalState({
              open: true,
              modeloCodigo: 'MOD-28',
              dataIso: dados.procedimentosRealizados[0]?.dataRealizacao,
              procs: dados.procedimentosRealizados,
              valores: dados.valoresPrePreenchidos,
              refs: {
                prontuarioId: dados.prontuario.id,
                sessaoId: dados.sessaoPrincipal?.id || dados.sessoesIds?.[0] || null,
                sessoesIds: dados.sessoesIds || (dados.sessaoPrincipal?.id ? [dados.sessaoPrincipal.id] : []),
                atendimentoGrupoId: dados.atendimentoGrupoId || null,
                tratamentoProcedimentoId: dados.tratamentoProcedimentoId || null,
                etapaId: dados.etapaId || null,
                orcamentoId: dados.orcamentoId || null,
                modalidadeCiencia: dados.modalidadeCiencia,
              },
            });
          }}
        />
      )}

      {cienciaModalState.open && pacienteSelecionadoObj && (
        <CentralDocumentoClinicoModal
          open={cienciaModalState.open}
          onOpenChange={(v) => {
            setCienciaModalState((prev) => ({ ...prev, open: v }));
            if (!v) onClose();
          }}
          paciente={pacienteSelecionadoObj}
          modeloPreSelecionadoCodigo={cienciaModalState.modeloCodigo}
          valoresPrePreenchidos={cienciaModalState.valores}
          referenciasClinicas={cienciaModalState.refs}
          procedimentosPreSelecionados={cienciaModalState.procs}
          dataProcedimentoInicial={cienciaModalState.dataIso}
        />
      )}

      <QuickPatientModal
        isOpen={isQuickPatientModalOpen}
        onClose={() => setIsQuickPatientModalOpen(false)}
        onPatientCreated={handlePatientCreated}
      />
    </>
  );
};

export default ConsultaModal;




