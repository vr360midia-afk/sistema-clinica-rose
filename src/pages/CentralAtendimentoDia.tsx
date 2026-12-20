import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import Layout from '@/components/layout/Layout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  ExternalLink,
  FileSignature,
  FileText,
  Image as ImageIcon,
  MessageCircle,
  Play,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  UserCheck,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { useCentralDocumentosClinicos } from '@/hooks/useCentralDocumentosClinicos';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import RegistrarAtendimentoModal, { DadosCienciaPosAtendimento } from '@/components/prontuarios/RegistrarAtendimentoModal';
import CentralDocumentoClinicoModal from '@/components/documentos-clinicos/CentralDocumentoClinicoModal';
import ConsultaModal from '@/components/agenda/ConsultaModal';
import {
  avaliarChecklistEncerramento,
  carregarRascunhoAtendimentoDia,
  construirPainelDiario,
  extrairContextoClinicoPaciente,
  extrairDataIsoConsulta,
  ItemPainelDia,
  limparRascunhoAtendimentoDia,
  salvarRascunhoAtendimentoDia,
  StatusAtendimentoDia,
} from '@/utils/centralAtendimentoEngine';
import { formatMoney } from '@/utils/exportCsv';
import { hojeDataCivilMaceio, parseDataCivilMaceio } from '@/utils/horarioConsulta';
import { openWhatsApp } from '@/lib/whatsapp';
import { getCacheMensagensWhatsapp, renderizarMensagemWhatsappCentral } from '@/utils/mensagensWhatsappCentral';

const STATUS_BADGE_MAP: Record<StatusAtendimentoDia, { label: string; cls: string }> = {
  aguardando: { label: 'Aguardando', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35' },
  em_atendimento: { label: 'Em atendimento', cls: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/35' },
  confirmado: { label: 'Confirmado', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35' },
  agendado: { label: 'Agendado', cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/35' },
  atrasado: { label: 'Atrasado', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35' },
  concluido: { label: 'Concluído', cls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/35' },
  ausente: { label: 'Ausente', cls: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35' },
  cancelado: { label: 'Cancelado', cls: 'bg-muted text-muted-foreground border-border' },
};

const addDiasIso = (iso: string, delta: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  return extrairDataIsoConsulta(dt);
};

const formatarDataPtBr = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
};

const detectarDispositivoCurto = (): string => {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent || '';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/Android/i.test(ua)) return 'Android';
  return 'Computador';
};

/**
 * Modo Atendimento Unificado — opera integralmente sobre os registros oficiais do paciente
 * com persistência segura cross-device (Supabase RLS + optimistic locking) para rascunhos.
 */
const ModoAtendimentoWorkspace: React.FC<{
  item: ItemPainelDia;
  onVoltar: () => void;
  onConcluirDia: (justificativa?: string) => Promise<void>;
}> = ({ item, onVoltar, onConcluirDia }) => {
  const navigate = useNavigate();
  const { user, clinicaId } = useAuth();
  const { consultas, prontuarios, anamneses, documentos, transacoes } = useDentalSystem();
  const { configuracoes } = useConfiguracoes();
  const paciente = item.paciente || { id: item.pacienteId, nome: item.pacienteNome };
  const { procedimentos: tratamentos = [] } = useTratamentos(paciente?.id);
  const { orcamentos = [] } = useOrcamentos(paciente?.id);
  const { documentos: docsCentrais = [] } = useCentralDocumentosClinicos(paciente?.id);

  // Rascunho seguro cross-device (Supabase + sessionStorage offline) com controle de concorrência
  const [notasRapidas, setNotasRapidas] = useState('');
  const [intercorrencias, setIntercorrencias] = useState('');
  const [justificativaPendencias, setJustificativaPendencias] = useState('');
  const [rascunhoRecuperado, setRascunhoRecuperado] = useState<string | null>(null);
  const [statusSyncRascunho, setStatusSyncRascunho] = useState<'sincronizado' | 'salvando' | 'offline' | 'conflito'>('sincronizado');
  const [versaoServidor, setVersaoServidor] = useState<number | null>(null);
  const [conflitoServidor, setConflitoServidor] = useState<{
    notas_rapidas: string;
    intercorrencias: string;
    justificativa_pendencias: string;
    versao: number;
    dispositivo_origem?: string | null;
  } | null>(null);
  const versaoRef = useRef<number | null>(null);
  const hidratadoRef = useRef(false);
  const ultimoHashSalvoRef = useRef('');

  // Modais oficiais reutilizados (zero fontes concorrentes)
  const [atendimentoModalOpen, setAtendimentoModalOpen] = useState(false);
  const [consultaModalOpen, setConsultaModalOpen] = useState(false);
  const [docModalState, setDocModalState] = useState<{
    open: boolean;
    modeloCodigo?: string;
    valores?: Record<string, string>;
    refs?: any;
    procs?: Array<{ id: string; nome: string; dataRealizacao?: string; origem?: string }>;
    dataIso?: string;
  }>({ open: false });
  const [encerrando, setEncerrando] = useState(false);
  const [whatsappPreview, setWhatsappPreview] = useState<string | null>(null);

  // 1. Hidratação cross-device: prioriza rascunho persistido no Supabase (PC <-> iPad <-> iPhone)
  useEffect(() => {
    let ativo = true;
    hidratadoRef.current = false;
    setConflitoServidor(null);

    const hidratar = async () => {
      const salvoSessao = carregarRascunhoAtendimentoDia(item.consultaId);

      if (user?.id && clinicaId) {
        try {
          const { data: remoto, error } = await (supabase as any)
            .from('rascunhos_atendimento_dia')
            .select('notas_rapidas, intercorrencias, justificativa_pendencias, versao, dispositivo_origem, atualizado_em')
            .eq('consulta_id', item.consultaId)
            .eq('user_id', user.id)
            .maybeSingle();

          if (!ativo) return;

          if (!error && remoto) {
            const notas = String(remoto.notas_rapidas || '');
            const interc = String(remoto.intercorrencias || '');
            const just = String(remoto.justificativa_pendencias || '');
            setNotasRapidas(notas);
            setIntercorrencias(interc);
            setJustificativaPendencias(just);
            versaoRef.current = Number(remoto.versao || 1);
            setVersaoServidor(Number(remoto.versao || 1));
            ultimoHashSalvoRef.current = JSON.stringify([notas, interc, just]);
            setStatusSyncRascunho('sincronizado');
            if (notas || interc) {
              setRascunhoRecuperado(
                `Rascunho sincronizado recuperado da nuvem (v${remoto.versao}${remoto.dispositivo_origem ? ` • ${remoto.dispositivo_origem}` : ''}).`
              );
            }
            hidratadoRef.current = true;
            return;
          }
        } catch {
          if (!ativo) return;
          setStatusSyncRascunho('offline');
        }
      }

      if (salvoSessao && ativo) {
        const notas = salvoSessao.notasRapidas || '';
        const interc = salvoSessao.intercorrencias || '';
        const just = salvoSessao.justificativaPendencias || '';
        setNotasRapidas(notas);
        setIntercorrencias(interc);
        setJustificativaPendencias(just);
        versaoRef.current = salvoSessao.versao ?? null;
        setVersaoServidor(salvoSessao.versao ?? null);
        ultimoHashSalvoRef.current = JSON.stringify([notas, interc, just]);
        if (notas || interc) {
          setRascunhoRecuperado('Rascunho volátil desta sessão recuperado automaticamente.');
        }
      }
      if (ativo) hidratadoRef.current = true;
    };

    hidratar();
    return () => {
      ativo = false;
    };
  }, [item.consultaId, user?.id, clinicaId]);

  const persistirRascunhoNuvem = async (forcar = false) => {
    if (!user?.id || !clinicaId || !paciente?.id) return;
    setStatusSyncRascunho('salvando');
    try {
      const { data, error } = await (supabase as any).rpc('salvar_rascunho_atendimento_v501', {
        p_consulta_id: item.consultaId,
        p_paciente_id: paciente.id,
        p_notas_rapidas: notasRapidas,
        p_intercorrencias: intercorrencias,
        p_justificativa_pendencias: justificativaPendencias,
        p_dispositivo_origem: detectarDispositivoCurto(),
        p_versao_esperada: forcar ? null : versaoRef.current,
        p_forcar: forcar,
      });

      if (error) {
        setStatusSyncRascunho('offline');
        return;
      }

      if (data?.conflito) {
        setStatusSyncRascunho('conflito');
        setConflitoServidor({
          notas_rapidas: String(data.registro?.notas_rapidas || ''),
          intercorrencias: String(data.registro?.intercorrencias || ''),
          justificativa_pendencias: String(data.registro?.justificativa_pendencias || ''),
          versao: Number(data.versao_servidor || 1),
          dispositivo_origem: data.registro?.dispositivo_origem || null,
        });
        toast.warning('Conflito de edição entre dispositivos detectado — nenhuma nota foi sobrescrita.');
        return;
      }

      if (data?.ok) {
        const novaVersao = Number(data.versao || 1);
        versaoRef.current = novaVersao;
        setVersaoServidor(novaVersao);
        setConflitoServidor(null);
        ultimoHashSalvoRef.current = JSON.stringify([notasRapidas, intercorrencias, justificativaPendencias]);
        setStatusSyncRascunho('sincronizado');
      }
    } catch {
      setStatusSyncRascunho('offline');
    }
  };

  // 2. Auto-save seguro: sessionStorage imediato + Supabase com debounce e optimistic locking
  useEffect(() => {
    if (!hidratadoRef.current) return;
    const hashAtual = JSON.stringify([notasRapidas, intercorrencias, justificativaPendencias]);
    salvarRascunhoAtendimentoDia({
      consultaId: item.consultaId,
      pacienteId: paciente?.id || '',
      notasRapidas,
      intercorrencias,
      justificativaPendencias,
      atualizadoEm: new Date().toISOString(),
      versao: versaoRef.current ?? undefined,
    });

    if (hashAtual === ultimoHashSalvoRef.current) return;
    if (!notasRapidas.trim() && !intercorrencias.trim() && !justificativaPendencias.trim() && versaoRef.current === null) {
      return;
    }

    const timer = window.setTimeout(() => {
      persistirRascunhoNuvem(false);
    }, 800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.consultaId, paciente?.id, notasRapidas, intercorrencias, justificativaPendencias]);

  const contexto = useMemo(
    () =>
      extrairContextoClinicoPaciente({
        paciente,
        anamneses,
        prontuarios,
        tratamentos,
        documentosCentrais: docsCentrais,
        documentosPaciente: documentos.filter((d: any) => (d?.pacienteId || d?.paciente_id) === paciente?.id),
        transacoes,
        orcamentos,
      }),
    [paciente, anamneses, prontuarios, tratamentos, docsCentrais, documentos, transacoes, orcamentos]
  );

  // Procedimentos pré-vinculados na consulta agendada
  const procedimentosVinculadosIds = useMemo(() => {
    const obsRaw = String(item.consulta?.observacoes || '');
    const m = obsRaw.match(/\[V450_PROCS:([^\]]+)\]/);
    if (m) return m[1].split(',').map((s) => s.trim()).filter(Boolean);
    const idUnico = item.consulta?.tratamentoProcedimentoId || item.consulta?.tratamento_procedimento_id;
    return idUnico ? [idUnico] : [];
  }, [item.consulta]);

  const hojeIso = extrairDataIsoConsulta(new Date());

  const checklist = useMemo(() => {
    const sessoesHoje = tratamentos.reduce(
      (acc, t) =>
        acc +
        (t.sessoes || []).filter(
          (s) => s.status === 'realizada' && extrairDataIsoConsulta(s.data_realizada) === hojeIso
        ).length,
      0
    );
    const evolucaoHoje = prontuarios.some(
      (p: any) =>
        (p?.pacienteId || p?.paciente_id) === paciente?.id &&
        extrairDataIsoConsulta(p?.data || p?.criado_em) === hojeIso
    );
    const orientacoesHoje = docsCentrais.filter(
      (d) => d.grupo === 'orientacao_pos_procedimento' && extrairDataIsoConsulta(d.data_emissao) === hojeIso
    ).length;
    const docsAssinadosHoje = docsCentrais.filter(
      (d) => d.status === 'concluido' && extrairDataIsoConsulta(d.assinado_paciente_em || d.data_emissao) === hojeIso
    ).length;
    const proximaSessaoAgendada = consultas.some(
      (c: any) =>
        (c?.pacienteId || c?.paciente_id) === paciente?.id &&
        c?.id !== item.consultaId &&
        !['cancelado', 'concluido', 'faltou'].includes(String(c?.status || '').toLowerCase()) &&
        extrairDataIsoConsulta(c?.data) > hojeIso
    );

    return avaliarChecklistEncerramento({
      procedimentosRegistradosHoje: sessoesHoje,
      sessoesRegistradasHoje: sessoesHoje,
      evolucaoRegistradaHoje: evolucaoHoje || notasRapidas.trim().length > 10,
      fotosAdicionadasHoje: 0,
      orientacoesEmitidasHoje: orientacoesHoje,
      docsAssinadosHoje,
      docsAguardandoAssinatura: contexto.confirmadoProfissional.documentosPendentesAssinatura,
      proximaSessaoAgendada,
      tratamentosAindaEmAndamento: contexto.confirmadoProfissional.tratamentosAtivos,
    });
  }, [tratamentos, prontuarios, docsCentrais, consultas, paciente?.id, hojeIso, item.consultaId, notasRapidas, contexto]);

  const pendenciasChecklist = checklist.filter((c) => c.aplicavel && !c.concluido);

  const handlePrepararWhatsApp = () => {
    const custom = getCacheMensagensWhatsapp();
    const msg = renderizarMensagemWhatsappCentral(
      'orientacoes_pos',
      {
        nome_paciente: paciente?.nome || 'Paciente',
        nome_clinica: configuracoes?.nomeClinica || 'Duracenski Odontologia',
        profissional: 'Dra. Rosângela',
        procedimento: item.procedimento,
        link: '',
      },
      custom
    );
    setWhatsappPreview(msg);
  };

  const handleEncerrarAtendimento = async () => {
    setEncerrando(true);
    try {
      await onConcluirDia(justificativaPendencias.trim() || undefined);
      limparRascunhoAtendimentoDia(item.consultaId);
      if (user?.id && clinicaId) {
        await (supabase as any)
          .from('rascunhos_atendimento_dia')
          .delete()
          .eq('consulta_id', item.consultaId)
          .eq('user_id', user.id);
      }
      toast.success('Atendimento do dia concluído! O status dos tratamentos contratados foi preservado.');
    } finally {
      setEncerrando(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="modo-atendimento-unificado-v460">
      {/* Barra superior do Modo Atendimento */}
      <div className="rounded-2xl border border-primary/30 bg-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button type="button" variant="outline" size="sm" onClick={onVoltar} className="h-10 px-3 shrink-0">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Painel do Dia
          </Button>
          <div className="h-11 w-11 rounded-full bg-primary/15 text-primary font-bold flex items-center justify-center shrink-0 overflow-hidden">
            {paciente?.foto_url || paciente?.avatar ? (
              <img
                src={paciente.foto_url || paciente.avatar}
                alt={paciente.nome}
                className="h-full w-full object-cover"
              />
            ) : (
              String(paciente?.nome || 'P').slice(0, 2).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-foreground truncate">{paciente?.nome}</h2>
              <Badge variant="outline" className="text-[11px]">
                {item.hora} – {item.horaFim}
              </Badge>
              <Badge className="text-[11px] bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/35">
                Em atendimento
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              {item.procedimento}
              {paciente?.cpf ? ` • CPF: ${paciente.cpf}` : ''}
              {paciente?.telefone ? ` • ${paciente.telefone}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Badge variant="secondary" className="text-xs px-2.5 py-1 flex items-center gap-1.5" data-testid="badge-financeiro-discreto-atendimento">
            <DollarSign className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            {contexto.financeiroDiscreto.rotulo}
            {contexto.financeiroDiscreto.saldoPendente > 0 && (
              <span className="font-semibold">({formatMoney(contexto.financeiroDiscreto.saldoPendente)})</span>
            )}
          </Badge>
          {paciente?.id && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate(`/pacientes?id=${paciente.id}`)}
              className="h-9 text-xs gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Ficha Completa
            </Button>
          )}
        </div>
      </div>

      {rascunhoRecuperado && (
        <div
          className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2"
          data-testid="banner-rascunho-sincronizado-v501"
        >
          <span>{rascunhoRecuperado}</span>
          <button
            type="button"
            onClick={() => setRascunhoRecuperado(null)}
            className="underline font-medium shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {conflitoServidor && (
        <div
          className="rounded-xl border border-amber-500/50 bg-amber-500/15 px-3.5 py-3 text-xs text-amber-900 dark:text-amber-200 space-y-2"
          data-testid="banner-conflito-rascunho-v501"
        >
          <p className="font-semibold">
            Outro dispositivo ({conflitoServidor.dispositivo_origem || 'outro acesso'}) salvou uma versão mais recente (v{conflitoServidor.versao}) deste rascunho. Nada foi sobrescrito automaticamente.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() => {
                setNotasRapidas(conflitoServidor.notas_rapidas);
                setIntercorrencias(conflitoServidor.intercorrencias);
                setJustificativaPendencias(conflitoServidor.justificativa_pendencias);
                versaoRef.current = conflitoServidor.versao;
                setVersaoServidor(conflitoServidor.versao);
                ultimoHashSalvoRef.current = JSON.stringify([
                  conflitoServidor.notas_rapidas,
                  conflitoServidor.intercorrencias,
                  conflitoServidor.justificativa_pendencias,
                ]);
                setConflitoServidor(null);
                setStatusSyncRascunho('sincronizado');
                toast.success(`Versão v${conflitoServidor.versao} carregada.`);
              }}
            >
              Carregar versão do outro dispositivo
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              onClick={() => persistirRascunhoNuvem(true)}
            >
              Manter minhas notas (salvar como v{conflitoServidor.versao + 1})
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 text-[11px] text-muted-foreground" data-testid="status-sync-rascunho-v501">
        {statusSyncRascunho === 'salvando' && <span>Sincronizando rascunho com segurança…</span>}
        {statusSyncRascunho === 'sincronizado' && versaoServidor !== null && (
          <span>Rascunho sincronizado entre dispositivos (v{versaoServidor})</span>
        )}
        {statusSyncRascunho === 'offline' && (
          <span className="text-amber-600 dark:text-amber-400">Sem conexão — protegido temporariamente nesta sessão</span>
        )}
      </div>

      {/* Bloco 1: Separação explícita — Informado pelo Paciente vs Confirmado pela Profissional */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-amber-500/30" data-testid="card-informado-paciente-v460">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Informado pelo Paciente (Anamnese)
            </CardTitle>
            <CardDescription className="text-xs">
              {contexto.informadoPaciente.possuiAnamnese
                ? `Última anamnese registrada em ${contexto.informadoPaciente.dataAnamnese || 'data não informada'}.`
                : 'Nenhuma anamnese registrada até o momento — nenhum dado clínico é inferido.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="rounded-lg bg-muted/40 p-2.5 space-y-1">
              <p>
                <span className="font-semibold text-foreground">Alergias informadas: </span>
                <span className={contexto.informadoPaciente.alergias ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-muted-foreground'}>
                  {contexto.informadoPaciente.alergias || 'Não informado pelo paciente'}
                </span>
              </p>
              <p>
                <span className="font-semibold text-foreground">Medicamentos em uso: </span>
                <span className="text-foreground">
                  {contexto.informadoPaciente.medicamentos || 'Não informado pelo paciente'}
                </span>
              </p>
              <p>
                <span className="font-semibold text-foreground">Queixa principal: </span>
                <span className="text-foreground">
                  {contexto.informadoPaciente.queixaPrincipal || 'Não informada'}
                </span>
              </p>
            </div>
            {contexto.informadoPaciente.condicoesSaude.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {contexto.informadoPaciente.condicoesSaude.map((c, idx) => (
                  <Badge key={idx} variant="destructive" className="text-[11px]">
                    {c}
                  </Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-emerald-500/30" data-testid="card-confirmado-profissional-v460">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Confirmado pela Profissional (Prontuário & Ficha Clínica)
            </CardTitle>
            <CardDescription className="text-xs">
              {contexto.confirmadoProfissional.tratamentosAtivos} tratamento(s) ativo(s) •{' '}
              {contexto.confirmadoProfissional.sessoesRealizadasTotal} sessão(ões) realizadas •{' '}
              {contexto.confirmadoProfissional.fotosAnterioresQtd} foto(s) •{' '}
              {contexto.confirmadoProfissional.documentosPendentesAssinatura} doc(s) pendentes
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {contexto.confirmadoProfissional.ultimaEvolucao ? (
              <div className="rounded-lg bg-muted/40 p-2.5 space-y-1">
                <p className="font-semibold text-foreground">
                  Última evolução ({contexto.confirmadoProfissional.ultimaEvolucao.data}):
                </p>
                <p className="text-muted-foreground line-clamp-3">
                  {contexto.confirmadoProfissional.ultimaEvolucao.texto || 'Sem texto descritivo.'}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground italic">Nenhuma evolução clínica registrada anteriormente.</p>
            )}

            {tratamentos.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="font-semibold text-foreground">Tratamentos contratados / ativos:</p>
                <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                  {tratamentos.map((t) => {
                    const real = (t.sessoes || []).filter((s) => s.status === 'realizada').length;
                    return (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-1.5 bg-background"
                      >
                        <span className="font-medium truncate">{t.procedimento_nome}</span>
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          {real} sessão(ões) • {t.status === 'concluido' ? 'Concluído' : t.status === 'em_andamento' ? 'Em andamento' : 'A realizar'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bloco 2: Execução Clínica Integrada (reutiliza 100% os motores e modais oficiais) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm sm:text-base flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            Execução Clínica Integrada
          </CardTitle>
          <CardDescription className="text-xs">
            Todas as ações gravam diretamente nos registros oficiais (Ficha Clínica, Prontuário, Central Clínica e Agenda), sem duplicar dados ou gerar cobranças automáticas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Button
              type="button"
              onClick={() => setAtendimentoModalOpen(true)}
              data-testid="btn-atendimento-registrar-sessao"
              className="h-12 text-xs font-semibold justify-start gap-2 bg-primary text-primary-foreground"
            >
              <Stethoscope className="h-4 w-4 shrink-0" />
              <span className="truncate">Registrar Procedimentos / Evolução</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setDocModalState({
                  open: true,
                  modeloCodigo: undefined,
                  dataIso: item.consulta?.data ? new Date(item.consulta.data).toISOString().slice(0, 10) : undefined,
                  valores: item.consulta?.procedimento
                    ? { procedimento_proposto: item.consulta.procedimento, procedimentos_realizados: item.consulta.procedimento }
                    : undefined,
                })
              }
              data-testid="btn-atendimento-emitir-orientacoes"
              className="h-12 text-xs font-semibold justify-start gap-2 border-amber-500/40"
            >
              <FileSignature className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="truncate">+ Novo Documento / TCLE / MOD-28</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => setConsultaModalOpen(true)}
              data-testid="btn-atendimento-agendar-proxima"
              className="h-12 text-xs font-semibold justify-start gap-2"
            >
              <CalendarPlus className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="truncate">Agendar Próxima Sessão / Retorno</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handlePrepararWhatsApp}
              data-testid="btn-atendimento-preparar-whatsapp"
              className="h-12 text-xs font-semibold justify-start gap-2"
            >
              <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="truncate">Preparar WhatsApp Contextual</span>
            </Button>
          </div>

          {whatsappPreview !== null && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  Revisão antes de abrir WhatsApp (nenhuma mensagem é enviada automaticamente)
                </span>
                <button
                  type="button"
                  onClick={() => setWhatsappPreview(null)}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Fechar
                </button>
              </div>
              <Textarea
                rows={3}
                value={whatsappPreview}
                onChange={(e) => setWhatsappPreview(e.target.value)}
                className="text-xs bg-background"
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={!paciente?.telefone}
                  onClick={() => {
                    if (paciente?.telefone) openWhatsApp(paciente.telefone, whatsappPreview);
                  }}
                  className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
                  Abrir no WhatsApp (manual)
                </Button>
              </div>
            </div>
          )}

          {/* Rascunho seguro (salvo localmente e recuperável após reload) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Notas rápidas da sessão (rascunho salvo automaticamente)
              </label>
              <Textarea
                rows={3}
                value={notasRapidas}
                onChange={(e) => setNotasRapidas(e.target.value)}
                placeholder="Anote rapidamente condutas, materiais ou observações enquanto atende..."
                className="text-xs"
                data-testid="textarea-rascunho-notas-v460"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                Intercorrências / alertas registrados no atendimento
              </label>
              <Textarea
                rows={3}
                value={intercorrencias}
                onChange={(e) => setIntercorrencias(e.target.value)}
                placeholder="Deixe em branco caso não haja intercorrências."
                className="text-xs"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bloco 3: Encerramento Inteligente com Checklist Contextual */}
      <Card data-testid="card-encerramento-inteligente-v460">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm sm:text-base flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Encerramento Inteligente do Atendimento
          </CardTitle>
          <CardDescription className="text-xs">
            Concluir o atendimento do dia registra o fechamento da consulta de hoje e <strong>não conclui automaticamente</strong> os tratamentos contratados em andamento.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {checklist.map((c) => (
              <div
                key={c.id}
                className={`rounded-xl border p-2.5 flex items-start gap-2.5 text-xs ${
                  c.concluido
                    ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
                    : c.aplicavel
                      ? 'border-amber-500/35 bg-amber-500/[0.05]'
                      : 'border-border/70 bg-muted/20'
                }`}
              >
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    c.concluido
                      ? 'text-emerald-600'
                      : c.aplicavel
                        ? 'text-amber-500'
                        : 'text-muted-foreground/60'
                  }`}
                />
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{c.label}</p>
                  <p className="text-[11px] text-muted-foreground">{c.detalhe}</p>
                </div>
              </div>
            ))}
          </div>

          {pendenciasChecklist.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-medium text-muted-foreground">
                Justificativa opcional para encerrar com {pendenciasChecklist.length} pendência(s) não impeditiva(s):
              </label>
              <Input
                value={justificativaPendencias}
                onChange={(e) => setJustificativaPendencias(e.target.value)}
                placeholder="Ex.: Avaliação concluída; paciente retornará na próxima semana para iniciar protocolo."
                className="h-9 text-xs"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/60">
            <Button type="button" variant="outline" onClick={onVoltar} className="h-10 text-xs">
              Manter em andamento
            </Button>
            <Button
              type="button"
              disabled={encerrando}
              onClick={handleEncerrarAtendimento}
              data-testid="btn-encerrar-atendimento-dia"
              className="h-10 px-4 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <CheckCircle2 className="h-4 w-4 mr-1.5" />
              Encerrar Atendimento do Dia
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Modais oficiais reutilizados */}
      {atendimentoModalOpen && paciente?.id && (
        <RegistrarAtendimentoModal
          open={atendimentoModalOpen}
          onOpenChange={setAtendimentoModalOpen}
          patient={paciente}
          consultaVinculada={item.consulta}
          procedimentosPreSelecionadosIds={procedimentosVinculadosIds}
          notasRapidasIniciais={notasRapidas}
          intercorrenciasIniciais={intercorrencias}
          onAbrirCienciaSessao={(dados: DadosCienciaPosAtendimento) => {
            setDocModalState({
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

      {docModalState.open && paciente?.id && (
        <CentralDocumentoClinicoModal
          open={docModalState.open}
          onOpenChange={(v) => setDocModalState((prev) => ({ ...prev, open: v }))}
          paciente={paciente}
          modeloPreSelecionadoCodigo={docModalState.modeloCodigo}
          valoresPrePreenchidos={docModalState.valores}
          referenciasClinicas={docModalState.refs}
          procedimentosPreSelecionados={docModalState.procs}
          dataProcedimentoInicial={docModalState.dataIso}
        />
      )}

      {consultaModalOpen && paciente?.id && (
        <ConsultaModal
          isOpen={consultaModalOpen}
          onClose={() => setConsultaModalOpen(false)}
          initialPatientId={paciente.id}
        />
      )}
    </div>
  );
};

const CentralAtendimentoDia: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const hojeIso = extrairDataIsoConsulta(new Date());
  const [dataIso, setDataIso] = useState<string>(searchParams.get('data') || hojeIso);
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [atendimentoAtivoId, setAtendimentoAtivoId] = useState<string | null>(searchParams.get('consulta') || null);
  const [novaConsultaOpen, setNovaConsultaOpen] = useState(false);

  const { consultas, pacientes, anamneses, updateConsulta } = useDentalSystem();

  const painel = useMemo(
    () =>
      construirPainelDiario({
        dataIso,
        consultas,
        pacientes,
        anamneses,
      }),
    [dataIso, consultas, pacientes, anamneses]
  );

  const itemAtivo = useMemo(
    () => (atendimentoAtivoId ? painel.itens.find((i) => i.consultaId === atendimentoAtivoId) || null : null),
    [atendimentoAtivoId, painel.itens]
  );

  const itensFiltrados = useMemo(() => {
    if (filtroStatus === 'todos') return painel.itens;
    if (filtroStatus === 'pendentes') {
      return painel.itens.filter((i) =>
        ['agendado', 'confirmado', 'aguardando', 'atrasado', 'em_atendimento'].includes(i.statusDia)
      );
    }
    return painel.itens.filter((i) => i.statusDia === filtroStatus);
  }, [painel.itens, filtroStatus]);

  const handleAlterarStatusRapido = async (item: ItemPainelDia, novoStatus: string) => {
    try {
      await updateConsulta(item.consultaId, { status: novoStatus });
      toast.success(`Status atualizado para ${novoStatus}.`);
    } catch {
      toast.error('Não foi possível atualizar o status da consulta.');
    }
  };

  const handleIniciarAtendimento = async (item: ItemPainelDia) => {
    if (item.statusDia !== 'em_atendimento' && item.statusDia !== 'concluido') {
      try {
        await updateConsulta(item.consultaId, { status: 'em_atendimento' });
      } catch {
        // prossegue abrindo o modo atendimento mesmo que o status já esteja em curso
      }
    }
    setAtendimentoAtivoId(item.consultaId);
    setSearchParams({ data: dataIso, consulta: item.consultaId });
  };

  const handleVoltarPainel = () => {
    setAtendimentoAtivoId(null);
    setSearchParams({ data: dataIso });
  };

  const handleConcluirAtendimento = async (item: ItemPainelDia, justificativa?: string) => {
    const obsAtual = String(item.consulta?.observacoes || '').trim();
    const novaObs = justificativa
      ? `${obsAtual ? obsAtual + '\n' : ''}[Encerramento do dia]: ${justificativa}`
      : obsAtual;
    await updateConsulta(item.consultaId, {
      status: 'concluido',
      ...(justificativa ? { observacoes: novaObs } : {}),
    });
    handleVoltarPainel();
  };

  return (
    <Layout>
      <div className="space-y-4 sm:space-y-5" data-testid="central-atendimento-dia-v460">
        {itemAtivo ? (
          <ModoAtendimentoWorkspace
            item={itemAtivo}
            onVoltar={handleVoltarPainel}
            onConcluirDia={(just) => handleConcluirAtendimento(itemAtivo, just)}
          />
        ) : (
          <>
            {/* Cabeçalho do Painel Diário */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
                  <Stethoscope className="h-6 w-6 text-primary shrink-0" />
                  Central de Atendimento do Dia
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground capitalize">
                  {formatarDataPtBr(dataIso)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setDataIso(addDiasIso(dataIso, -1))}
                  aria-label="Dia anterior"
                  className="h-9 w-9"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Input
                  type="date"
                  value={dataIso}
                  onChange={(e) => e.target.value && setDataIso(e.target.value)}
                  className="h-9 w-36 text-xs"
                  aria-label="Selecionar data"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setDataIso(addDiasIso(dataIso, 1))}
                  aria-label="Próximo dia"
                  className="h-9 w-9"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                {dataIso !== hojeIso && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setDataIso(hojeIso)}
                    className="h-9 text-xs font-semibold"
                  >
                    Hoje
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setNovaConsultaOpen(true)}
                  className="h-9 text-xs font-semibold gap-1.5"
                >
                  <CalendarPlus className="h-4 w-4" />
                  Novo agendamento
                </Button>
              </div>
            </div>

            {/* Indicadores do Dia */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <Card className="border-border/80">
                <CardContent className="p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">Previstos</p>
                  <p className="text-2xl font-bold text-foreground">{painel.indicadores.previstos}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {painel.indicadores.aguardando} aguardando • {painel.indicadores.emAtendimento} em curso
                  </p>
                </CardContent>
              </Card>
              <Card className="border-emerald-500/30">
                <CardContent className="p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">Realizados</p>
                  <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                    {painel.indicadores.realizados}
                  </p>
                  <p className="text-[11px] text-muted-foreground">Atendimentos concluídos</p>
                </CardContent>
              </Card>
              <Card className="border-amber-500/30">
                <CardContent className="p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">Pendentes</p>
                  <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                    {painel.indicadores.pendentes}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {painel.indicadores.atrasos} atraso(s) detectado(s)
                  </p>
                </CardContent>
              </Card>
              <Card className="border-border/80">
                <CardContent className="p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">Cancelados / Faltas</p>
                  <p className="text-2xl font-bold text-muted-foreground">
                    {painel.indicadores.cancelados + painel.indicadores.ausencias}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {painel.indicadores.cancelados} cancel. • {painel.indicadores.ausencias} ausên.
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Destaque Próximo Paciente + Intervalos Livres */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <Card className="lg:col-span-2 border-primary/30 bg-primary/[0.04]">
                <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
                  {painel.proximoPaciente ? (
                    <>
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5" />
                          Próximo paciente da fila
                        </p>
                        <p className="text-base font-bold text-foreground truncate">
                          {painel.proximoPaciente.hora} — {painel.proximoPaciente.pacienteNome}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {painel.proximoPaciente.procedimento} ({painel.proximoPaciente.duracaoMin} min)
                        </p>
                      </div>
                      <Button
                        type="button"
                        onClick={() => handleIniciarAtendimento(painel.proximoPaciente!)}
                        data-testid="btn-iniciar-proximo-atendimento"
                        className="h-11 px-4 text-xs font-semibold gap-2 shrink-0"
                      >
                        <Play className="h-4 w-4" />
                        Iniciar Atendimento
                      </Button>
                    </>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      Nenhum atendimento pendente restante nesta data.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4 space-y-2">
                  <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <CalendarClock className="h-4 w-4 text-primary" />
                    Intervalos disponíveis ({painel.intervalosDisponiveis.length})
                  </p>
                  {painel.intervalosDisponiveis.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Agenda completa no horário padrão.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {painel.intervalosDisponiveis.slice(0, 6).map((gap, idx) => (
                        <Badge key={idx} variant="secondary" className="text-[11px] font-medium">
                          {gap.inicio}–{gap.fim} ({gap.duracaoMin}m)
                        </Badge>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Filtros rápidos */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'todos', label: `Todos (${painel.itens.length})` },
                { id: 'pendentes', label: `Pendentes (${painel.indicadores.pendentes})` },
                { id: 'aguardando', label: `Aguardando (${painel.indicadores.aguardando})` },
                { id: 'em_atendimento', label: `Em atendimento (${painel.indicadores.emAtendimento})` },
                { id: 'concluido', label: `Concluídos (${painel.indicadores.realizados})` },
                { id: 'atrasado', label: `Atrasos (${painel.indicadores.atrasos})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltroStatus(f.id)}
                  className={`h-8 min-h-0 px-3 rounded-full text-xs font-medium border transition-colors ${
                    filtroStatus === f.id
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Fila Cronológica do Dia */}
            <div className="space-y-2.5" data-testid="lista-atendimentos-dia-v460">
              {itensFiltrados.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="py-10 text-center space-y-2">
                    <Calendar className="h-8 w-8 mx-auto text-muted-foreground/60" />
                    <p className="text-sm font-semibold">Nenhum atendimento nesta seleção</p>
                    <p className="text-xs text-muted-foreground">
                      Altere o filtro, navegue para outra data ou crie um novo agendamento.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                itensFiltrados.map((item) => {
                  const stBadge = STATUS_BADGE_MAP[item.statusDia];
                  return (
                    <Card key={item.consultaId} className="border-border/80 hover:border-primary/40 transition-colors">
                      <CardContent className="p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="rounded-xl bg-muted/60 px-2.5 py-2 text-center shrink-0 min-w-[68px]">
                            <p className="text-sm font-bold text-foreground leading-none">{item.hora}</p>
                            <p className="text-[10px] text-muted-foreground mt-1">{item.duracaoMin} min</p>
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-foreground truncate">{item.pacienteNome}</span>
                              <Badge className={`text-[10px] border ${stBadge.cls}`}>{stBadge.label}</Badge>
                              {item.atrasoMinutos > 0 && (
                                <Badge variant="destructive" className="text-[10px]">
                                  +{item.atrasoMinutos} min
                                </Badge>
                              )}
                              {item.temTratamentoVinculado && (
                                <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                                  Tratamento vinculado
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">{item.procedimento}</p>
                            {item.pendenciasRelevantes.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {item.pendenciasRelevantes.map((p, i) => (
                                  <span
                                    key={i}
                                    className="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25"
                                  >
                                    {p}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {item.statusDia !== 'aguardando' && item.statusDia !== 'concluido' && item.statusDia !== 'cancelado' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleAlterarStatusRapido(item, 'aguardando')}
                              className="h-9 text-xs gap-1"
                            >
                              <UserCheck className="h-3.5 w-3.5 text-amber-600" />
                              Chegou
                            </Button>
                          )}
                          {item.statusDia !== 'ausente' && item.statusDia !== 'concluido' && item.statusDia !== 'cancelado' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleAlterarStatusRapido(item, 'faltou')}
                              className="h-9 text-xs text-muted-foreground hover:text-foreground gap-1"
                            >
                              <UserX className="h-3.5 w-3.5" />
                              Falta
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleIniciarAtendimento(item)}
                            data-testid={`btn-iniciar-atendimento-${item.consultaId}`}
                            className="h-9 px-3.5 text-xs font-semibold gap-1.5"
                          >
                            <Play className="h-3.5 w-3.5" />
                            {item.statusDia === 'em_atendimento'
                              ? 'Retomar Atendimento'
                              : item.statusDia === 'concluido'
                                ? 'Revisar Atendimento'
                                : 'Iniciar Atendimento'}
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>

      {novaConsultaOpen && (
        <ConsultaModal
          isOpen={novaConsultaOpen}
          onClose={() => setNovaConsultaOpen(false)}
          selectedDate={parseDataCivilMaceio(dataIso) || hojeDataCivilMaceio()}
        />
      )}
    </Layout>
  );
};

export default CentralAtendimentoDia;
