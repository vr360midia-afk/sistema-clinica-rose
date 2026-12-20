import React, { useState, useEffect, useMemo } from 'react';
import Layout from '@/components/layout/Layout';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, Plus, Bell, Lock, CalendarCheck2, RotateCcw, RefreshCw, Smartphone, MoreHorizontal } from 'lucide-react';
import { MobileBottomSheet } from '@/components/mobile/MobileDesignSystem';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useDentalSystem } from '@/context/DentalSystemContext';

import ConsultaModal from '@/components/agenda/ConsultaModal';
import { BloqueioModal } from '@/components/agenda/BloqueioModal';
import { BloqueioDetailsModal } from '@/components/agenda/BloqueioDetailsModal';
import { AgendaBigCalendar } from '@/components/agenda/AgendaBigCalendar';
import AppointmentDetailsModal from '@/components/agenda/AppointmentDetailsModal';
import ModalAgendarRetorno from '@/components/pacientes/ModalAgendarRetorno';
import { ModalSincronizarCalendario } from '@/components/agenda/ModalSincronizarCalendario';
import PendentesModal from '@/components/agenda/PendentesModal';
import { useAgendaViews } from '@/hooks/useAgendaViews';
import { useBloqueios, BloqueioAgenda, encontrarBloqueio } from '@/hooks/useBloqueios';
import { downloadICS, AgendaEvento } from '@/utils/calendarExport';
import {
  hojeDataCivilMaceio,
  isDataValida,
  normalizarHoraHHmm,
  parseDataCivilMaceio,
} from '@/utils/horarioConsulta';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

const Agenda = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { updateConsulta, consultas, pacientes, loadAllData } = useDentalSystem();
  const { bloqueios, addBloqueio, updateBloqueio, deleteBloqueio } = useBloqueios();

  const initialDate = useMemo(() => {
    const dataParam = searchParams.get('data');
    if (dataParam) {
      const parsed = parseDataCivilMaceio(dataParam);
      if (parsed) return parsed;
    }
    return hojeDataCivilMaceio();
  }, [searchParams]);

  const [selectedDate, setSelectedDate] = useState<Date | undefined>(initialDate);

  useEffect(() => {
    const dataParam = searchParams.get('data');
    if (dataParam) {
      const parsed = parseDataCivilMaceio(dataParam);
      if (parsed) setSelectedDate(parsed);
    }
  }, [searchParams]);
  const [selectedAppointment, setSelectedAppointment] = useState<any>(null);
  const [isConsultaModalOpen, setIsConsultaModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [consultaFormDate, setConsultaFormDate] = useState<Date | undefined>(undefined);
  const [consultaFormTime, setConsultaFormTime] = useState<string | undefined>(undefined);
  const [consultaEmEdicao, setConsultaEmEdicao] = useState<any>(null);
  const [pendentes, setPendentes] = useState<any[]>([]);
  const [isPendentesModalOpen, setIsPendentesModalOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Estados para Bloqueio de Horário
  const [isBloqueioModalOpen, setIsBloqueioModalOpen] = useState(false);
  const [isBloqueioDetailsOpen, setIsBloqueioDetailsOpen] = useState(false);
  const [selectedBloqueio, setSelectedBloqueio] = useState<BloqueioAgenda | null>(null);
  const [bloqueioEmEdicao, setBloqueioEmEdicao] = useState<BloqueioAgenda | null>(null);
  const [isRetornoModalOpen, setIsRetornoModalOpen] = useState(false);
  const [retornoPatient, setRetornoPatient] = useState<any>(null);
  const [retornoConsultaOrigem, setRetornoConsultaOrigem] = useState<any>(null);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [agendaMaisAcoesOpen, setAgendaMaisAcoesOpen] = useState(false);

  const handleOpenNewRetorno = (patient?: any, consultaOrigem?: any) => {
    setRetornoPatient(patient || null);
    setRetornoConsultaOrigem(consultaOrigem || null);
    setIsRetornoModalOpen(true);
  };

  const carregarPendentes = async () => {
    try {
      const { data, error } = await supabase
        .from('agendamentos_pendentes')
        .select('*')
        .eq('status', 'pendente')
        .order('criado_em', { ascending: false });
      
      if (!error && data) {
        setPendentes(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    carregarPendentes();
  }, []);

  const {
    view,
    setView,
    transformedConsultas,
    appointmentsForSelectedDate,
    handleStatusChange,
    handleConfirmacaoChange,
    handleDeleteAppointment
  } = useAgendaViews(selectedDate || new Date());

  const handleDownloadICS = () => {
    const eventos: AgendaEvento[] = [];

    // 1. Consultas
    (transformedConsultas || []).forEach((c: any) => {
      try {
        if (!c.data) return;
        const horaStr = c.hora || '08:00';
        const [h, m] = horaStr.split(':').map(Number);
        const [ano, mes, dia] = c.data.split('-').map(Number);
        const dtInicio = new Date(ano, mes - 1, dia, h || 8, m || 0);
        if (isNaN(dtInicio.getTime())) return;

        eventos.push({
          id: `consulta-${c.id}`,
          titulo: `🦷 ${c.pacienteNome || 'Paciente'} - ${c.procedimento || 'Consulta'}`,
          descricao: `Dentista: ${c.dentista || 'Clínica'}\nStatus: ${c.status || 'agendado'}${c.observacoes ? `\nObs: ${c.observacoes}` : ''}`,
          inicio: dtInicio,
          duracaoMinutos: Number(c.duracao) || 60,
          allDay: false,
        });
      } catch (e) {
        console.warn('Erro ao processar consulta para ICS:', e);
      }
    });

    // 2. Bloqueios de Horário
    (bloqueios || []).forEach((b) => {
      try {
        if (!b.dataInicio) return;
        const [yI, mI, dI] = b.dataInicio.split('-').map(Number);
        const dtInicio = new Date(yI, mI - 1, dI);
        const [yF, mF, dF] = (b.dataFim || b.dataInicio).split('-').map(Number);
        const dtFim = new Date(yF, mF - 1, dF);

        const titulo = `🔒 Bloqueio: ${b.titulo}${b.dentista ? ` (${b.dentista})` : ''}`;
        const desc = `Dentista: ${b.dentista || 'Todos'}${b.observacoes ? `\nMotivo: ${b.observacoes}` : ''}`;

        if (b.diaInteiro) {
          eventos.push({
            id: `bloqueio-${b.id}`,
            titulo,
            descricao: desc,
            inicio: dtInicio,
            fim: dtFim,
            allDay: true,
          });
        } else {
          const cur = new Date(dtInicio);
          let count = 0;
          while (cur <= dtFim && count < 90) {
            const ano = cur.getFullYear();
            const mes = cur.getMonth();
            const dia = cur.getDate();
            const [hI, mI] = (b.horaInicio || '08:00').split(':').map(Number);
            const [hF, mF] = (b.horaFim || '18:00').split(':').map(Number);

            const startDt = new Date(ano, mes, dia, hI || 8, mI || 0);
            const endDt = new Date(ano, mes, dia, hF || 18, mF || 0);

            eventos.push({
              id: `bloqueio-${b.id}-${count}`,
              titulo,
              descricao: `${desc}\nHorário: ${b.horaInicio || '08:00'} às ${b.horaFim || '18:00'}`,
              inicio: startDt,
              fim: endDt,
              allDay: false,
            });
            cur.setDate(cur.getDate() + 1);
            count++;
          }
        }
      } catch (e) {
        console.warn('Erro ao processar bloqueio para ICS:', e);
      }
    });

    // 3. Aniversários dos Pacientes (com bolinho 🎂 em destaque nas agendas de iPhone / Mac / Google)
    const currentYear = new Date().getFullYear();
    const anosAlvo = [currentYear - 1, currentYear, currentYear + 1];

    (pacientes || []).forEach((p: any) => {
      try {
        if (!p || p.status?.toLowerCase() === 'arquivado') return;
        const rawDate = p.dataNascimento || p.data_nascimento;
        if (!rawDate) return;

        let dia = 0;
        let mes = -1;
        let anoNasc: number | null = null;

        if (typeof rawDate === 'string' && rawDate.includes('-')) {
          const parts = rawDate.split('T')[0].split('-');
          if (parts.length === 3) {
            dia = parseInt(parts[2], 10);
            mes = parseInt(parts[1], 10) - 1;
            const y = parseInt(parts[0], 10);
            if (!isNaN(y) && y > 1900 && y < 2100) anoNasc = y;
          }
        } else if (typeof rawDate === 'string' && rawDate.includes('/')) {
          const parts = rawDate.split('/');
          if (parts.length >= 2) {
            dia = parseInt(parts[0], 10);
            mes = parseInt(parts[1], 10) - 1;
            const y = parts[2] ? parseInt(parts[2], 10) : null;
            if (y && !isNaN(y) && y > 1900 && y < 2100) anoNasc = y;
          }
        } else {
          const d = new Date(rawDate);
          if (!isNaN(d.getTime())) {
            dia = d.getDate();
            mes = d.getMonth();
            const y = d.getFullYear();
            if (y > 1900 && y < 2100) anoNasc = y;
          }
        }

        if (dia < 1 || dia > 31 || mes < 0 || mes > 11) return;

        anosAlvo.forEach((ano) => {
          let diaAjustado = dia;
          if (mes === 1 && dia === 29) {
            const isBissexto = (ano % 4 === 0 && ano % 100 !== 0) || (ano % 400 === 0);
            if (!isBissexto) diaAjustado = 28;
          }

          const dtInicio = new Date(ano, mes, diaAjustado, 0, 0, 0);
          const dtFim = new Date(ano, mes, diaAjustado, 23, 59, 59);

          let idadeTexto = '';
          if (anoNasc && ano >= anoNasc) {
            const idade = ano - anoNasc;
            if (idade > 0) idadeTexto = ` (${idade} anos)`;
          }

          const titulo = `🎂 Aniversário: ${p.nome || 'Paciente'}${idadeTexto}`;
          const telefoneRaw = (p.telefone || '').replace(/\D/g, '');
          const desc = [
            `🎂 Aniversário de ${p.nome || 'Paciente'}`,
            idadeTexto ? `🎉 Comemora: ${idadeTexto.replace(/[()]/g, '')}` : '',
            p.telefone ? `📱 Telefone: ${p.telefone}` : '',
            telefoneRaw ? `💬 WhatsApp: https://wa.me/55${telefoneRaw}` : '',
            '✨ Lembrete sincronizado Dental IA / Clínica'
          ].filter(Boolean).join('\n');

          eventos.push({
            id: `aniversario-${p.id || p.nome}-${ano}`,
            titulo,
            descricao: desc,
            inicio: dtInicio,
            fim: dtFim,
            allDay: true,
          });
        });
      } catch (errNasc) {
        console.warn('Erro ao processar aniversário de paciente para ICS:', errNasc);
      }
    });

    downloadICS(eventos, 'agenda-clinica.ics');
  };

  const totalAniversariantes = useMemo(() => {
    return (pacientes || []).filter((p: any) => {
      const raw = p?.dataNascimento || p?.data_nascimento;
      return Boolean(raw && p?.status?.toLowerCase() !== 'arquivado');
    }).length;
  }, [pacientes]);

  const handleAppointmentClick = (appointmentOrResource: any) => {
    if (appointmentOrResource?.isBloqueio) {
      setSelectedBloqueio(appointmentOrResource);
      setIsBloqueioDetailsOpen(true);
      return;
    }
    setSelectedAppointment(appointmentOrResource);
    setIsDetailsModalOpen(true);
  };

  const handleNewAppointment = (dateOverride?: Date, timeOverride?: string) => {
    setConsultaEmEdicao(null);
    // Protege contra passagem acidental de SyntheticEvent (React onClick) ou datas inválidas
    const safeDate = isDataValida(dateOverride)
      ? dateOverride
      : isDataValida(selectedDate)
        ? selectedDate
        : hojeDataCivilMaceio();
    const safeTime = typeof timeOverride === 'string' ? normalizarHoraHHmm(timeOverride) || undefined : undefined;
    setConsultaFormDate(safeDate);
    setConsultaFormTime(safeTime);
    setIsConsultaModalOpen(true);
  };

  const handleOpenNewBloqueio = () => {
    setBloqueioEmEdicao(null);
    setIsBloqueioModalOpen(true);
  };

  const handleSaveBloqueio = async (data: Omit<BloqueioAgenda, 'id'>, id?: string) => {
    if (id) {
      return await updateBloqueio(id, data);
    } else {
      return await addBloqueio(data);
    }
  };

  const handleDeleteBloqueio = async (id: string) => {
    return await deleteBloqueio(id);
  };

  const handleEditBloqueio = (bloqueio: BloqueioAgenda) => {
    setBloqueioEmEdicao(bloqueio);
    setIsBloqueioModalOpen(true);
  };

  const handleReschedule = (appointment: any) => {
    setIsDetailsModalOpen(false);
    // Busca a consulta completa (com pacienteId, observações, valor) pelo id
    const original = consultas.find((c) => c.id === appointment.id);
    const completa = transformedConsultas.find((c: any) => c.id === appointment.id) || original || appointment;
    const finalConsulta = {
      ...appointment,
      ...original,
      ...completa,
      pacienteId: completa.pacienteId || original?.pacienteId || appointment.pacienteId || appointment.paciente_id || ''
    };
    setConsultaEmEdicao(finalConsulta);
    const dataParsed = parseDataCivilMaceio(finalConsulta.data) || (isDataValida(selectedDate) ? selectedDate : undefined);
    setConsultaFormDate(dataParsed);
    setConsultaFormTime(normalizarHoraHHmm(finalConsulta.hora || appointment.time) || undefined);
    setIsConsultaModalOpen(true);
  };

  const handleDateClick = (date: Date, time?: string) => {
    setSelectedDate(date);
    setView('day');
  };

  const handleDateChange = (date: Date) => {
    setSelectedDate(date);
  };

  const handleCalendarSelect = (date: Date | undefined) => {
    if (date) {
      setSelectedDate(date);
    }
  };

  

  const bigCalendarEvents = useMemo(() => {
    const events: any[] = [];

    // 1. Consultas dos pacientes
    transformedConsultas.forEach((c: any) => {
      if (!c.data) return;
      const start = new Date(c.data);
      if (isNaN(start.getTime())) return;

      const [h, m] = (c.hora || '08:00').split(':').map(Number);
      start.setHours(h || 8, m || 0, 0, 0);
      const end = new Date(start);
      end.setMinutes(start.getMinutes() + (Number(c.duracao) || 30));
      
      events.push({
        id: c.id,
        title: `${c.patient} - ${c.procedimento || 'Consulta'}`,
        start,
        end,
        resource: c
      });
    });

    // 2. Bloqueios de horários na agenda
    (bloqueios || []).forEach((b) => {
      if (!b.dataInicio) return;

      const dInicio = new Date(`${b.dataInicio}T00:00:00`);
      const dataFimStr = b.dataFim || b.dataInicio;
      const dFim = new Date(`${dataFimStr}T00:00:00`);

      if (isNaN(dInicio.getTime())) return;

      if (b.diaInteiro) {
        const endAllDay = new Date(dFim);
        endAllDay.setHours(23, 59, 59, 999);
        events.push({
          id: `bloqueio-${b.id}`,
          title: `🔒 ${b.titulo}${b.dentista ? ` (${b.dentista})` : ' (Todos)'}`,
          start: dInicio,
          end: endAllDay,
          allDay: true,
          resource: {
            ...b,
            isBloqueio: true
          }
        });
      } else {
        const [hiH, hiM] = (b.horaInicio || '08:00').split(':').map(Number);
        const [hfH, hfM] = (b.horaFim || '18:00').split(':').map(Number);

        // Se abranger múltiplos dias, gera um evento correspondente por dia no intervalo
        const cur = new Date(dInicio);
        let count = 0;
        while (cur <= dFim && count < 90) {
          const slotStart = new Date(cur);
          slotStart.setHours(hiH, hiM, 0, 0);

          const slotEnd = new Date(cur);
          slotEnd.setHours(hfH, hfM, 0, 0);

          events.push({
            id: `bloqueio-${b.id}-${count}`,
            title: `🔒 ${b.titulo}${b.dentista ? ` (${b.dentista})` : ' (Todos)'}`,
            start: slotStart,
            end: slotEnd,
            allDay: false,
            resource: {
              ...b,
              isBloqueio: true
            }
          });

          cur.setDate(cur.getDate() + 1);
          count++;
        }
      }
    });

    return events;
  }, [transformedConsultas, bloqueios]);

  const handleEventDropOrResize = async ({ event, start, end }: { event: any, start: Date, end: Date }) => {
    if (event.resource?.isBloqueio) {
      toast.info('Para alterar este bloqueio de horário, clique nele.');
      return;
    }

    try {
      if (!isDataValida(start) || !isDataValida(end)) {
        toast.error('Data ou horário inválido ao mover a consulta.');
        return;
      }
      const novaData = format(start, 'yyyy-MM-dd');
      const novaHora = format(start, 'HH:mm');
      const duracaoMinutos = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000));
      
      const bloqueioConflito = encontrarBloqueio(
        bloqueios,
        novaData,
        novaHora,
        duracaoMinutos,
        event.resource?.dentista,
        event.resource?.patient
      );

      if (bloqueioConflito) {
        toast.error(`Horário bloqueado: ${bloqueioConflito.titulo}${bloqueioConflito.observacoes ? ` (${bloqueioConflito.observacoes})` : ''}.`);
        return;
      }

      await updateConsulta(event.id, {
        data: novaData,
        hora: novaHora,
        duracao: duracaoMinutos
      });
      
      const horaFim = format(end, 'HH:mm');
      toast.success(`Horário atualizado: ${novaHora} às ${horaFim} (${duracaoMinutos} min)`);
    } catch (e) {
      toast.error('Erro ao reagendar consulta');
    }
  };

  const renderCurrentView = () => {
    if (!selectedDate) return null;

    return (
      <AgendaBigCalendar
        events={bigCalendarEvents}
        view={view as any}
        date={selectedDate}
        onNavigate={handleDateChange}
        onView={setView as any}
        onEventClick={(event) => handleAppointmentClick(event.resource)}
        onEventDrop={handleEventDropOrResize}
        onEventResize={handleEventDropOrResize}
        onSelectSlot={(slotInfo) => {
          const clickedDate = slotInfo.start instanceof Date ? slotInfo.start : new Date(slotInfo.start);
          if (!isDataValida(clickedDate)) {
            handleNewAppointment(isDataValida(selectedDate) ? selectedDate : hojeDataCivilMaceio());
            return;
          }
          const hasExplicitHour =
            view === 'day' || view === 'week' || clickedDate.getHours() > 0 || clickedDate.getMinutes() > 0;
          const clickedTime = hasExplicitHour ? format(clickedDate, 'HH:mm') : undefined;
          setSelectedDate(clickedDate);
          handleNewAppointment(clickedDate, clickedTime);
        }}
      />
    );
  };

  return (
    <Layout>
      <div className="space-y-1 w-full max-w-none pb-16 lg:pb-6">
        {/* Header */}
        <div className="flex flex-col space-y-2 lg:flex-row lg:justify-between lg:items-start lg:space-y-0">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-foreground">Agenda</h1>
            <p className="text-sm sm:text-base text-muted-foreground">Gerencie seus agendamentos e consultas</p>
          </div>
          {/* Ações Mobile Compactas (Seção 9): 1 ação principal + Mais ações em Bottom Sheet */}
          <div className="flex sm:hidden items-center gap-2 w-full">
            <Button
              className="flex items-center gap-1.5 flex-1 justify-center min-h-[44px] font-semibold"
              onClick={() => handleNewAppointment()}
            >
              <Plus className="h-4 w-4" />
              Nova Consulta
            </Button>
            {pendentes.length > 0 && (
              <Button
                variant="destructive"
                className="min-h-[44px] px-3 gap-1 shrink-0"
                onClick={() => setIsPendentesModalOpen(true)}
                aria-label="Aprovações pendentes"
              >
                <Bell className="h-4 w-4" />
                <span>{pendentes.length}</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              data-testid="btn-agenda-mais-mobile"
              className="min-h-[44px] px-3 gap-1.5 shrink-0"
              onClick={() => setAgendaMaisAcoesOpen(true)}
            >
              <MoreHorizontal className="h-4 w-4" />
              <span>Mais</span>
            </Button>
          </div>

          <MobileBottomSheet
            open={agendaMaisAcoesOpen}
            onClose={() => setAgendaMaisAcoesOpen(false)}
            title="Ações da Agenda"
            testId="sheet-acoes-agenda"
            actions={[
              {
                id: 'agendar-retorno',
                label: 'Agendar retorno',
                icon: <RotateCcw className="h-4 w-4 text-blue-500" />,
                onClick: () => handleOpenNewRetorno(),
              },
              {
                id: 'bloquear-horario',
                label: 'Bloquear horário',
                icon: <Lock className="h-4 w-4 text-amber-500" />,
                onClick: handleOpenNewBloqueio,
              },
              {
                id: 'tarefas-equipe',
                label: 'Tarefas da equipe',
                icon: <CalendarCheck2 className="h-4 w-4 text-teal-600" />,
                onClick: () => navigate('/tarefas'),
              },
              {
                id: 'sincronizar-banco',
                label: isSyncing ? 'Sincronizando...' : 'Sincronizar agenda',
                icon: <RefreshCw className={`h-4 w-4 text-emerald-500 ${isSyncing ? 'animate-spin' : ''}`} />,
                disabled: isSyncing,
                onClick: async () => {
                  setIsSyncing(true);
                  try {
                    await loadAllData(true);
                    toast.success('Agenda sincronizada com o banco!');
                  } catch {
                    toast.error('Erro ao sincronizar agenda');
                  } finally {
                    setIsSyncing(false);
                  }
                },
              },
              {
                id: 'sincronizar-celular',
                label: 'Sincronizar celular (iPhone / Google)',
                icon: <Smartphone className="h-4 w-4 text-emerald-600" />,
                onClick: () => setIsSyncModalOpen(true),
              },
            ]}
          />

          {/* Barra Desktop/Tablet */}
          <div className="hidden sm:flex flex-wrap gap-2 w-full sm:w-auto">
            {pendentes.length > 0 && (
              <Button
                variant="destructive"
                className="flex items-center gap-2 flex-1 sm:flex-none justify-center animate-pulse"
                onClick={() => setIsPendentesModalOpen(true)}
              >
                <Bell className="h-4 w-4" />
                Aprovações ({pendentes.length})
              </Button>
            )}
            <Button
              variant="outline"
              className="flex items-center gap-2 flex-1 sm:flex-none justify-center border-teal-500/40 text-teal-700 dark:text-teal-300 hover:bg-teal-500/10 font-medium"
              onClick={() => navigate('/tarefas')}
              title="Ver Calendário de Tarefas e Follow-up de Leads"
            >
              <CalendarCheck2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              Tarefas da Equipe
            </Button>
            <Button
              variant="outline"
              className="flex items-center gap-2 flex-1 sm:flex-none justify-center border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 hover:border-amber-500/60 font-medium"
              onClick={handleOpenNewBloqueio}
            >
              <Lock className="h-4 w-4 text-amber-500" />
              Bloquear Horário
            </Button>
            <Button
              variant="outline"
              className="flex items-center gap-2 flex-1 sm:flex-none justify-center border-blue-500/40 text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 hover:border-blue-500/60 font-medium"
              onClick={() => handleOpenNewRetorno()}
            >
              <RotateCcw className="h-4 w-4 text-blue-500" />
              Agendar Retorno
            </Button>
            <Button
              variant="outline"
              disabled={isSyncing}
              className="flex items-center gap-2 flex-1 sm:flex-none justify-center border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 hover:border-emerald-500/60 font-medium"
              onClick={async () => {
                setIsSyncing(true);
                try {
                  await loadAllData(true);
                  toast.success('Agenda sincronizada com o banco!');
                } catch {
                  toast.error('Erro ao sincronizar agenda');
                } finally {
                  setIsSyncing(false);
                }
              }}
              title="Sincronizar consultas com o banco de dados"
            >
              <RefreshCw className={`h-4 w-4 text-emerald-500 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Sincronizando...' : 'Sincronizar'}
            </Button>
            <Button
              variant="outline"
              className="flex items-center gap-2 flex-1 sm:flex-none justify-center border-emerald-600/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/10 font-medium"
              onClick={() => setIsSyncModalOpen(true)}
              title="Sincronizar consultas e bloqueios no iPhone ou Google Agenda"
            >
              <Smartphone className="h-4 w-4 text-emerald-600" />
              Sincronizar Celular
            </Button>
            <Button
              className="flex items-center gap-2 flex-1 sm:flex-none justify-center"
              onClick={() => handleNewAppointment()}
            >
              <Plus className="h-4 w-4" />
              Nova Consulta
            </Button>
          </div>

        </div>

        <div className="flex flex-wrap gap-1 border-b border-border pb-2">
          <Button 
            variant={view === 'week' ? 'default' : 'outline'}
            onClick={() => setView('week')}
            size="sm"
            className="flex-1 sm:flex-none"
          >
            Semana
          </Button>
          <Button 
            variant={view === 'day' ? 'default' : 'outline'}
            onClick={() => setView('day')}
            size="sm"
            className="flex-1 sm:flex-none"
          >
            Dia
          </Button>
          <Button 
            variant={view === 'month' ? 'default' : 'outline'}
            onClick={() => setView('month')}
            size="sm"
            className="flex-1 sm:flex-none"
          >
            Mês
          </Button>
        </div>

        {/* Main content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-1 lg:gap-2">
          {view === 'day' && (
            <div className="lg:col-span-4 order-2 lg:order-1">
              <Card className="w-full">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <CalendarDays className="h-5 w-5" />
                    Calendário
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-2 sm:p-4">
                  <div className="w-full overflow-hidden">
                    <Calendar
                      mode="single"
                      selected={selectedDate}
                      onSelect={handleCalendarSelect}
                      locale={ptBR}
                      className="w-full max-w-none mx-auto"
                      modifiers={{
                        booked: transformedConsultas.map(c => new Date(c.data)).filter(d => !isNaN(d.getTime())),
                        blocked: (bloqueios || []).map(b => new Date(b.dataInicio + 'T00:00:00')).filter(d => !isNaN(d.getTime()))
                      }}
                      modifiersClassNames={{
                        booked: "relative after:content-[''] after:absolute after:bottom-1.5 after:left-1/2 after:-translate-x-1/2 after:w-1.5 after:h-1.5 after:bg-blue-500 after:rounded-full font-bold",
                        blocked: "relative before:content-[''] before:absolute before:top-1 before:right-1 before:w-1.5 before:h-1.5 before:bg-amber-500 before:rounded-full"
                      }}
                      classNames={{
                        months: "flex flex-col space-y-4",
                        month: "space-y-4 w-full",
                        caption: "flex justify-center pt-1 relative items-center mb-4",
                        caption_label: "text-sm font-medium",
                        nav: "space-x-1 flex items-center",
                        nav_button: "h-7 w-7 bg-transparent p-0 opacity-50 hover:opacity-100 border border-border rounded-md",
                        nav_button_previous: "absolute left-1",
                        nav_button_next: "absolute right-1",
                        table: "w-full border-collapse space-y-1",
                        head_row: "flex w-full",
                        head_cell: "text-muted-foreground rounded-md flex-1 font-normal text-[0.8rem] flex items-center justify-center h-8",
                        row: "flex w-full mt-2",
                        cell: "flex-1 h-8 sm:h-10 text-center text-sm p-0 relative flex items-center justify-center",
                        day: "h-8 w-8 sm:h-9 sm:w-9 p-0 font-normal aria-selected:opacity-100 hover:bg-accent hover:text-accent-foreground rounded-md transition-colors",
                        day_selected: "bg-blue-600 text-white hover:bg-blue-700 hover:text-white focus:bg-blue-600 focus:text-white font-bold",
                        day_today: "bg-accent text-accent-foreground font-semibold",
                        day_outside: "text-muted-foreground opacity-50 pointer-events-none",
                        day_disabled: "text-muted-foreground opacity-50",
                      }}
                    />
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          <div className={`${view === 'day' ? 'lg:col-span-8' : 'col-span-12'} order-1 lg:order-2`}>
            {renderCurrentView()}
          </div>
        </div>

        {/* Modals */}
        <ConsultaModal
          isOpen={isConsultaModalOpen}
          onClose={() => {
            setIsConsultaModalOpen(false);
            setConsultaFormDate(undefined);
            setConsultaFormTime(undefined);
            setConsultaEmEdicao(null);
          }}
          selectedDate={consultaFormDate}
          selectedTime={consultaFormTime}
          editingConsulta={consultaEmEdicao}
          onSaved={(data) => {
            setSelectedDate(data);
            setView('day');
          }}
        />

        {/* Modal de Criação / Edição de Bloqueio */}
        <BloqueioModal
          isOpen={isBloqueioModalOpen}
          onClose={() => {
            setIsBloqueioModalOpen(false);
            setBloqueioEmEdicao(null);
          }}
          bloqueioToEdit={bloqueioEmEdicao}
          initialDate={selectedDate}
          onSave={handleSaveBloqueio}
        />

        {/* Modal de Detalhes do Bloqueio com Descrição e Desbloqueio */}
        <BloqueioDetailsModal
          isOpen={isBloqueioDetailsOpen}
          onClose={() => {
            setIsBloqueioDetailsOpen(false);
            setSelectedBloqueio(null);
          }}
          bloqueio={selectedBloqueio}
          onEdit={handleEditBloqueio}
          onDelete={handleDeleteBloqueio}
        />

        <AppointmentDetailsModal
          isOpen={isDetailsModalOpen}
          onClose={() => setIsDetailsModalOpen(false)}
          appointment={selectedAppointment}
          onEdit={handleReschedule}
          onDelete={handleDeleteAppointment}
          onStatusChange={handleStatusChange}
          onConfirmacaoChange={handleConfirmacaoChange}
          onReschedule={handleReschedule}
          onAgendarRetorno={(appointment) => {
            setIsDetailsModalOpen(false);
            const pt = appointment.patientData || (pacientes || []).find((p: any) => p.id === appointment.pacienteId);
            handleOpenNewRetorno(pt, appointment);
          }}
        />

        {/* Modal Dedicado para Agendar Retorno */}
        <ModalAgendarRetorno
          isOpen={isRetornoModalOpen}
          onClose={() => {
            setIsRetornoModalOpen(false);
            setRetornoPatient(null);
            setRetornoConsultaOrigem(null);
          }}
          patient={retornoPatient}
          consultaOrigem={retornoConsultaOrigem}
        />
        <ModalSincronizarCalendario
          isOpen={isSyncModalOpen}
          onClose={() => setIsSyncModalOpen(false)}
          onDownloadICS={handleDownloadICS}
          totalConsultas={transformedConsultas.length}
          totalBloqueios={(bloqueios || []).length}
          totalAniversariantes={totalAniversariantes}
        />
        <PendentesModal
          isOpen={isPendentesModalOpen}
          onClose={() => setIsPendentesModalOpen(false)}
          pendentes={pendentes}
          onRefresh={carregarPendentes}
          onApprove={async (pendente) => {
            // Marca como aprovado no banco de dados para sumir da lista
            await supabase.from('agendamentos_pendentes').update({ status: 'aprovado' }).eq('id', pendente.id);
            carregarPendentes();
            
            // Set data for new appointment
            setConsultaEmEdicao({
              patient: pendente.nome,
              telefone: pendente.telefone,
              procedimento: pendente.motivo,
              observacoes: `[Agendamento Online] Motivo: ${pendente.motivo}`
            });
            setConsultaFormDate(parseDataCivilMaceio(pendente.data) || undefined);
            setConsultaFormTime(normalizarHoraHHmm(pendente.hora) || undefined);
            
            setIsConsultaModalOpen(true);
          }}
        />
      </div>
    </Layout>
  );
};

export default Agenda;
