import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ArrowLeft,
  CalendarPlus,
  Edit2,
  Plus,
  User,
  FileText,
  ClipboardList,
  ListChecks,
  FolderOpen,
  DollarSign,
  MessageCircle,
  RotateCcw,
  Activity,
  MoreHorizontal,
  FileSignature,
  Pill,
  LayoutGrid,
  ChevronDown,
  Phone,
  Clock,
  ClipboardCheck,
  BookOpen,
  type LucideIcon,
} from 'lucide-react';
import { openWhatsApp } from '@/lib/whatsapp';
import { cn } from '@/lib/utils';
import {
  MobileBottomSheet,
  StatusPill,
  extrairIniciaisNome,
  type SemanticTone,
  type MobileSheetAction,
} from '@/components/mobile/MobileDesignSystem';
// V5.1 Frente B — Code splitting das abas e modais pesados da Ficha do Paciente
const PatientPersonalInfo = lazy(() => import('./PatientPersonalInfo'));
const PatientMedicalRecords = lazy(() => import('./PatientMedicalRecords'));
const PatientAnamnesis = lazy(() => import('./PatientAnamnesis'));
const PatientDocuments = lazy(() => import('./PatientDocuments'));
const PatientFinancial = lazy(() => import('./PatientFinancial'));
const PatientOrcamentos = lazy(() => import('./PatientOrcamentos'));
const PatientDocumentosClinicos = lazy(() => import('./PatientDocumentosClinicos'));
const PatientEtapasTratamento = lazy(() => import('../tratamentos/PatientEtapasTratamento'));
const ModalAgendarRetorno = lazy(() => import('./ModalAgendarRetorno'));
const ContratoModal = lazy(() => import('@/components/contratos/ContratoModal'));
const ModalGerarAtestado = lazy(() =>
  import('./ModalGerarAtestado').then((m) => ({ default: m.ModalGerarAtestado }))
);
const ModalGerarReceita = lazy(() =>
  import('./ModalGerarReceita').then((m) => ({ default: m.ModalGerarReceita }))
);
const ModalEnviarAnamnese = lazy(() =>
  import('@/components/anamnese/ModalEnviarAnamnese').then((m) => ({ default: m.ModalEnviarAnamnese }))
);
const AnamneseModal = lazy(() => import('@/components/anamnese/AnamneseModal'));
const OrientacaoPosModal = lazy(() => import('@/components/orientacoes/OrientacaoPosModal'));
const PatientCentralDocumentosClinicos = lazy(() => import('@/components/documentos-clinicos/PatientCentralDocumentosClinicos'));
const CentralDocumentoClinicoModal = lazy(() => import('@/components/documentos-clinicos/CentralDocumentoClinicoModal'));
const PatientTimeline = lazy(() => import('./PatientTimeline'));
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { useCentralDocumentosClinicos } from '@/hooks/useCentralDocumentosClinicos';
import { calcularPendenciasClinicasPaciente } from '@/utils/integracaoClinicaEngine';

interface PatientDetailsProps {
  patient: any;
  onClose: () => void;
  onEdit: () => void;
  onSchedule: () => void;
  onAddProcedimento?: () => void;
}

interface SecaoPacienteItem {
  id: string;
  label: string;
  descricao: string;
  Icon: LucideIcon;
  accentClass: string;
}

/**
 * Módulos unificados da Ficha do Paciente:
 * - "Orientações pós-procedimento" foi integrada à "Central clínica" como categoria própria,
 *   eliminando cartões e abas duplicadas e preservando 100% dos registros, assinaturas e links.
 */
const MODULOS_PACIENTE: SecaoPacienteItem[] = [
  {
    id: 'personal',
    label: 'Dados pessoais',
    descricao: 'Cadastro, contatos e endereço do paciente',
    Icon: User,
    accentClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  },
  {
    id: 'tratamentos',
    label: 'Ficha clínica',
    descricao: 'Etapas do tratamento e acompanhamento',
    Icon: Activity,
    accentClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'orcamentos',
    label: 'Orçamentos',
    descricao: 'Propostas comerciais e formas de pagamento',
    Icon: ListChecks,
    accentClass: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
  },
  {
    id: 'contratos',
    label: 'Contratos',
    descricao: 'Emissão, assinaturas digitais e PDFs',
    Icon: FileSignature,
    accentClass: 'bg-primary/15 text-primary',
  },
  {
    id: 'financial',
    label: 'Financeiro',
    descricao: 'Recebimentos, parcelas e saldo financeiro',
    Icon: DollarSign,
    accentClass: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
  },
  {
    id: 'records',
    label: 'Prontuários',
    descricao: 'Evoluções clínicas, consultas e odontograma',
    Icon: FileText,
    accentClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  },
  {
    id: 'central_clinica',
    label: 'Central clínica',
    descricao: 'TCLEs, orientações pós-proc. e termos',
    Icon: BookOpen,
    accentClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  },
  {
    id: 'anamnesis',
    label: 'Anamneses',
    descricao: 'Questionários de saúde e histórico médico',
    Icon: ClipboardList,
    accentClass: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'documents',
    label: 'Documentos e fotos',
    descricao: 'Exames, radiografias e fotos clínicas',
    Icon: FolderOpen,
    accentClass: 'bg-orange-500/15 text-orange-600 dark:text-orange-400',
  },
  {
    id: 'clinicos',
    label: 'Histórico e receitas',
    descricao: 'Receitas, atestados e comprovantes',
    Icon: Clock,
    accentClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  },
];

const IDS_MODULOS_VALIDOS = new Set(MODULOS_PACIENTE.map((m) => m.id));

function resolverSecaoDeUrl(raw?: string | null): {
  secao: string;
  centralSub?: 'documentos' | 'orientacoes_pos';
} {
  const norm = String(raw || '').trim();
  if (!norm || norm === 'overview') return { secao: 'overview' };
  // Compatibilidade integral com links diretos antigos para Orientações Pós-Procedimento
  if (norm === 'orientacoes' || norm === 'orientacoes_pos') {
    return { secao: 'central_clinica', centralSub: 'orientacoes_pos' };
  }
  if (IDS_MODULOS_VALIDOS.has(norm)) {
    return { secao: norm };
  }
  return { secao: 'overview' };
}

function mapStatusTone(status?: string): { label: string; tone: SemanticTone } {
  switch (status) {
    case 'Ativo':
      return { label: 'Ativo', tone: 'success' };
    case 'Pendente':
      return { label: 'Pendente', tone: 'warning' };
    case 'Em Tratamento':
      return { label: 'Em Tratamento', tone: 'info' };
    case 'Tratamento Concluido':
      return { label: 'Concluído', tone: 'brand' };
    case 'Arquivado':
      return { label: 'Arquivado', tone: 'neutral' };
    case 'Inativo':
      return { label: 'Inativo', tone: 'neutral' };
    default:
      return { label: status || 'Ativo', tone: 'success' };
  }
}

const PatientDetails = ({ patient, onClose, onEdit, onSchedule, onAddProcedimento }: PatientDetailsProps) => {
  const [searchParams, setSearchParams] = useSearchParams();

  const tabUrlRaw = searchParams.get('tab') || searchParams.get('secao');
  const subUrlRaw = searchParams.get('sub');

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (tabUrlRaw) return resolverSecaoDeUrl(tabUrlRaw).secao;
    return 'overview';
  });

  const [centralCategoriaInicial, setCentralCategoriaInicial] = useState<'documentos' | 'orientacoes_pos'>(() => {
    if (subUrlRaw === 'orientacoes_pos') return 'orientacoes_pos';
    return resolverSecaoDeUrl(tabUrlRaw).centralSub || 'documentos';
  });

  // Sincronização fiel com links diretos e botões Voltar/Avançar do navegador (histórico!)
  useEffect(() => {
    const resolvido = resolverSecaoDeUrl(tabUrlRaw);
    setActiveTab(resolvido.secao);
    if (resolvido.centralSub) {
      setCentralCategoriaInicial(resolvido.centralSub);
    } else if (subUrlRaw === 'orientacoes_pos') {
      setCentralCategoriaInicial('orientacoes_pos');
    } else if (resolvido.secao === 'central_clinica') {
      setCentralCategoriaInicial('documentos');
    }
  }, [tabUrlRaw, subUrlRaw]);

  const [maisAcoesOpen, setMaisAcoesOpen] = useState(false);
  const [secoesSheetOpen, setSecoesSheetOpen] = useState(false);

  // Modais secundários montados sob demanda (zero egress antecipado!)
  const [isRetornoModalOpen, setIsRetornoModalOpen] = useState(false);
  const [contratoOpen, setContratoOpen] = useState(false);
  const [atestadoOpen, setAtestadoOpen] = useState(false);
  const [receitaOpen, setReceitaOpen] = useState(false);
  const [anamneseLinkOpen, setAnamneseLinkOpen] = useState(false);
  const [anamneseClinicaOpen, setAnamneseClinicaOpen] = useState(false);
  const [orientacaoModalOpen, setOrientacaoModalOpen] = useState(false);
  const [centralClinicaModalOpen, setCentralClinicaModalOpen] = useState(false);
  const [historicoSubTab, setHistoricoSubTab] = useState<'timeline' | 'documentos'>('timeline');

  // V4.5.0: Central de Pendências Clínicas (calculada apenas quando na visão geral — zero egress extra)
  const { prontuarios, consultas } = useDentalSystem();
  const { procedimentos: tratamentosPaciente } = useTratamentos(activeTab === 'overview' ? patient?.id : undefined);
  const { orcamentos: orcamentosPaciente } = useOrcamentos(activeTab === 'overview' ? patient?.id : undefined);
  const { documentos: docsCentralPaciente } = useCentralDocumentosClinicos(
    patient?.id,
    activeTab === 'overview' && Boolean(patient?.id)
  );

  const pendenciasClinicas = useMemo(() => {
    if (activeTab !== 'overview' || !patient?.id) return [];
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const consultasFut = (consultas || []).filter(
      (c) => c.pacienteId === patient.id && c.data && new Date(c.data) >= hoje
    );
    const prontsPac = (prontuarios || []).filter((p) => p.pacienteId === patient.id);
    const orcsAprov = (orcamentosPaciente || []).filter(
      (o: any) => o.status === 'aprovado' || o.status === 'formalizado'
    );
    return calcularPendenciasClinicasPaciente({
      procedimentos: tratamentosPaciente || [],
      orcamentosAprovados: orcsAprov as any,
      documentosCentral: (docsCentralPaciente || []) as any,
      prontuarios: prontsPac as any,
      consultasFuturas: consultasFut as any,
    });
  }, [activeTab, patient?.id, prontuarios, consultas, orcamentosPaciente, tratamentosPaciente, docsCentralPaciente]);

  const handleTabChange = (val: string, subCategoria?: 'documentos' | 'orientacoes_pos') => {
    const resolvido = resolverSecaoDeUrl(val);
    const destino = resolvido.secao;
    const subFinal = subCategoria || resolvido.centralSub;

    setActiveTab(destino);
    if (destino === 'central_clinica') {
      setCentralCategoriaInicial(subFinal || 'documentos');
    }

    const next = new URLSearchParams(searchParams);
    if (patient?.id) {
      next.set('id', patient.id);
    }
    next.delete('secao');
    if (destino === 'overview') {
      next.delete('tab');
      next.delete('sub');
    } else {
      next.set('tab', destino);
      if (destino === 'central_clinica' && subFinal === 'orientacoes_pos') {
        next.set('sub', 'orientacoes_pos');
      } else {
        next.delete('sub');
      }
    }
    // Empilha no histórico do navegador para preservar Voltar / Avançar nativos
    setSearchParams(next, { replace: false });
  };

  const statusInfo = mapStatusTone(patient?.status);
  const iniciais = extrairIniciaisNome(patient?.nome);
  const moduloAtual = MODULOS_PACIENTE.find((m) => m.id === activeTab) || null;
  const ModuloAtualIcon = moduloAtual?.Icon || LayoutGrid;

  const acoesSecundarias: MobileSheetAction[] = useMemo(() => {
    const lista: MobileSheetAction[] = [
      {
        id: 'retorno',
        label: 'Agendar retorno',
        description: 'Definir prazo de 15, 30, 60 dias ou personalizado',
        icon: <RotateCcw className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
        onClick: () => setIsRetornoModalOpen(true),
      },
      {
        id: 'editar',
        label: 'Editar paciente',
        description: 'Atualizar dados cadastrais, CPF e endereço',
        icon: <Edit2 className="h-4 w-4 text-muted-foreground" />,
        onClick: onEdit,
      },
    ];
    if (onAddProcedimento) {
      lista.push({
        id: 'procedimento',
        label: 'Adicionar procedimento',
        description: 'Registrar procedimento clínico avulso',
        icon: <Plus className="h-4 w-4 text-primary" />,
        onClick: onAddProcedimento,
      });
    }
    lista.push(
      {
        id: 'anamnese',
        label: 'Anamnese',
        description: 'Enviar link ou preencher anamnese clínica',
        icon: <ClipboardList className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />,
        onClick: () => setAnamneseLinkOpen(true),
      },
      {
        id: 'contrato',
        label: 'Contrato',
        description: 'Emitir, assinar ou visualizar contrato odontológico',
        icon: <FileSignature className="h-4 w-4 text-primary" />,
        onClick: () => setContratoOpen(true),
      },
      {
        id: 'central_clinica',
        label: 'Central de Documentos Clínicos',
        description: 'Emitir TCLEs prévios, orientações pós-procedimento, termos ou evolução',
        icon: <BookOpen className="h-4 w-4 text-amber-600" />,
        onClick: () => setCentralClinicaModalOpen(true),
      },
      {
        id: 'orientacoes',
        label: 'Orientações Pós-Procedimento',
        description: 'Criar e enviar orientações pós-operatórias com assinatura',
        icon: <ClipboardCheck className="h-4 w-4 text-amber-600" />,
        onClick: () => setOrientacaoModalOpen(true),
      },
      {
        id: 'atestado',
        label: 'Atestado',
        description: 'Gerar atestado odontológico em PDF',
        icon: <FileText className="h-4 w-4 text-sky-500" />,
        onClick: () => setAtestadoOpen(true),
      },
      {
        id: 'receita',
        label: 'Receita',
        description: 'Gerar prescrição odontológica em PDF',
        icon: <Pill className="h-4 w-4 text-amber-500" />,
        onClick: () => setReceitaOpen(true),
      }
    );
    return lista;
  }, [onEdit, onAddProcedimento]);

  return (
    <div className="space-y-4 sm:space-y-5 pb-16 lg:pb-8" data-testid="ficha-paciente-v430">
      {/* CABEÇALHO DO PACIENTE + 4 BOTÕES RÁPIDOS PRESERVADOS (WhatsApp, Agendar, Orçamento, Mais) */}
      <div
        data-testid="cabecalho-paciente-compacto"
        className="bg-card border border-border rounded-2xl p-3.5 sm:p-5 shadow-xs space-y-3"
      >
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground"
            title="Voltar para a lista de pacientes"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>

          <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-primary/12 border border-primary/25 text-primary font-bold text-sm sm:text-base flex items-center justify-center shrink-0 select-none">
            {iniciais}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-xl font-bold text-foreground leading-tight truncate max-w-full">
                {patient?.nome}
              </h1>
              <StatusPill label={statusInfo.label} tone={statusInfo.tone} />
            </div>

            <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground min-w-0">
              {patient?.telefone ? (
                <button
                  type="button"
                  onClick={() => openWhatsApp(patient.telefone, '')}
                  className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 hover:underline min-h-0 py-0.5 truncate"
                  style={{ minHeight: 'auto' }}
                >
                  <Phone className="h-3 w-3 shrink-0" />
                  <span className="truncate">{patient.telefone}</span>
                </button>
              ) : (
                <span className="truncate">Sem telefone cadastrado</span>
              )}
              {patient?.email && (
                <span className="hidden sm:inline truncate text-muted-foreground/80">• {patient.email}</span>
              )}
            </div>
          </div>
        </div>

        {/* 5 Ações Rápidas Otimizadas V4.5.0: WhatsApp (ícone), Agendar (ícone), Orçamento, Financeiro, Mais */}
        <div
          data-testid="acoes-rapidas-paciente-v430"
          className="flex items-center gap-1.5 sm:gap-2 pt-2.5 border-t border-border/60 min-w-0"
        >
          {/* 1. WhatsApp — somente ícone oficial compacto */}
          <button
            type="button"
            data-testid="acao-rapida-whatsapp"
            disabled={!patient?.telefone}
            onClick={() => patient?.telefone && openWhatsApp(patient.telefone, '')}
            title={patient?.telefone ? `Enviar WhatsApp para ${patient.nome}` : 'Paciente sem telefone cadastrado'}
            aria-label="Enviar mensagem no WhatsApp"
            className="h-11 w-11 sm:w-12 min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center transition-colors disabled:opacity-40"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
              className="h-5 w-5 shrink-0"
            >
              <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.59 5.96L0 24l6.29-1.65a11.88 11.88 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.17-3.47-8.42Zm-8.46 18.33h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.88 9.88 0 0 1-1.51-5.27c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.45 9.89-9.92 9.89Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z" />
            </svg>
          </button>

          {/* 2. Agendamento — somente ícone de calendário compacto */}
          <button
            type="button"
            data-testid="acao-rapida-agendar"
            onClick={onSchedule}
            title="Agendar consulta ou sessão"
            aria-label="Agendar consulta"
            className="h-11 w-11 sm:w-12 min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-border bg-background hover:bg-muted text-foreground flex items-center justify-center transition-colors"
          >
            <CalendarPlus className="h-5 w-5 shrink-0 text-primary" />
          </button>

          {/* 3. Orçamento — ícone e texto proporcional */}
          <button
            type="button"
            data-testid="acao-rapida-orcamento"
            onClick={() => handleTabChange('orcamentos')}
            title="Abrir orçamentos do paciente"
            className="flex-1 min-w-0 h-11 min-h-[44px] px-1.5 sm:px-3 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors shadow-2xs"
          >
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span className="truncate">Orçamento</span>
          </button>

          {/* 4. Novo Documento — atalho direto para a Central de Documentos Personalizáveis */}
          <button
            type="button"
            data-testid="acao-rapida-novo-documento"
            onClick={() => setCentralClinicaModalOpen(true)}
            title="Emitir novo documento clínico, termo, declaração ou TCLE para este paciente"
            className="flex-1 min-w-0 h-11 min-h-[44px] px-1.5 sm:px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 text-amber-800 dark:text-amber-300 flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <BookOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span className="truncate">+ Novo Doc</span>
          </button>

          {/* 5. Financeiro — ícone e texto proporcional (abre financeiro do paciente) */}
          <button
            type="button"
            data-testid="acao-rapida-financeiro"
            onClick={() => handleTabChange('financial')}
            title="Abrir financeiro do paciente (contratado, recebimentos, parcelas e saldos)"
            className="flex-1 min-w-0 h-11 min-h-[44px] px-1.5 sm:px-3 rounded-xl border border-teal-500/35 bg-teal-500/10 hover:bg-teal-500/15 text-teal-700 dark:text-teal-300 flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <DollarSign className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span className="truncate">Financeiro</span>
          </button>

          {/* 5. Mais — ícone e texto proporcional (compacto no mobile para evitar cortes em Orçamento/Financeiro) */}
          <button
            type="button"
            data-testid="acao-rapida-mais"
            onClick={() => setMaisAcoesOpen(true)}
            title="Mais ações do paciente"
            className="flex-none sm:flex-1 min-w-0 h-11 min-h-[44px] px-2.5 sm:px-3 rounded-xl border border-border bg-background hover:bg-muted text-foreground flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <MoreHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-muted-foreground" />
            <span className="truncate">Mais</span>
          </button>
        </div>
      </div>

      {/* VISÃO GERAL — NAVEGAÇÃO PRINCIPAL POR CARTÕES (ZERO BARRA DE ABAS DUPLICADA!) */}
      {activeTab === 'overview' && (
        <section aria-label="Módulos do paciente" data-testid="visao-geral-modulos" className="space-y-3">
          {/* V4.5.0 — Central de Pendências Clínicas compacta e clicável */}
          {pendenciasClinicas.length > 0 && (
            <div
              className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 space-y-2"
              data-testid="central-pendencias-clinicas"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                  Pendências clínicas ({pendenciasClinicas.length})
                </span>
                <span className="text-[11px] text-muted-foreground hidden sm:inline">
                  Clique para ir direto ao módulo
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {pendenciasClinicas.map((pend) => (
                  <button
                    key={pend.id}
                    type="button"
                    onClick={() => handleTabChange(pend.abaDestino)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors text-left max-w-full',
                      pend.severidade === 'atencao'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20'
                        : 'border-border bg-background text-foreground hover:bg-muted'
                    )}
                    data-testid={`pendencia-pill-${pend.categoria}`}
                  >
                    <span className="truncate">{pend.titulo}</span>
                    {pend.quantidade && pend.quantidade > 1 && (
                      <span className="rounded-full bg-amber-500/20 px-1.5 text-[10px] font-bold shrink-0">
                        {pend.quantidade}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div
            data-testid="grid-modulos-visao-geral"
            className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 md:gap-3.5 lg:gap-4"
          >
            {MODULOS_PACIENTE.map((mod) => {
              const IconComp = mod.Icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  data-testid={`card-modulo-${mod.id}`}
                  onClick={() => handleTabChange(mod.id)}
                  className={cn(
                    'group w-full rounded-2xl border border-border/75 bg-card text-left',
                    'transition-all duration-200 ease-out',
                    'hover:border-primary/45 hover:bg-accent/20 hover:shadow-md lg:hover:-translate-y-0.5',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                    // Mobile (< 768px): cartões compactos 88–96px, ícone + título centralizados, sem descrição
                    'h-[92px] p-3 flex flex-col items-center justify-center text-center gap-2',
                    // Tablet (768–1023px): intermediário elegante sem corte de descrição
                    'md:h-[132px] md:p-4 md:items-start md:justify-between md:text-left md:gap-2',
                    // Desktop (>= 1024px): cartões elegantes 144px, ícones 28–32px, títulos 17–18px + descrição curta
                    'lg:h-[144px] lg:p-5 lg:gap-2.5'
                  )}
                >
                  <div
                    className={cn(
                      'rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105',
                      'h-10 w-10 md:h-11 md:w-11 lg:h-12 lg:w-12',
                      mod.accentClass
                    )}
                  >
                    <IconComp
                      className="h-5 w-5 md:h-6 md:w-6 lg:h-7 lg:w-7 xl:h-8 xl:w-8"
                      strokeWidth={1.85}
                    />
                  </div>

                  <div className="min-w-0 w-full space-y-0.5 lg:space-y-1">
                    <span className="block text-[13px] sm:text-sm md:text-base lg:text-[17px] xl:text-[18px] font-semibold text-foreground leading-tight tracking-tight line-clamp-2 md:truncate">
                      {mod.label}
                    </span>
                    <p className="hidden md:block text-xs text-muted-foreground leading-snug line-clamp-2">
                      {mod.descricao}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* DENTRO DE CADA MÓDULO: BARRA COMPACTA COM VOLTAR À VISÃO GERAL + SELETOR PARA ALTERNAR MÓDULOS */}
      {activeTab !== 'overview' && (
        <div className="space-y-4" data-testid={`modulo-ativo-${activeTab}`}>
          <div
            data-testid="barra-navegacao-modulo"
            className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/90 p-2 sm:px-3 sm:py-2 shadow-2xs"
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleTabChange('overview')}
              data-testid="btn-voltar-visao-geral"
              className="h-10 sm:h-9 px-2.5 sm:px-3 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground gap-1.5 shrink-0"
            >
              <LayoutGrid className="h-4 w-4 text-primary shrink-0" />
              <span>Visão geral</span>
            </Button>

            {/* Mobile (< 640px): botão compacto para trocar de módulo via BottomSheet */}
            <button
              type="button"
              data-testid="btn-seletor-secoes-mobile"
              onClick={() => setSecoesSheetOpen(true)}
              className="sm:hidden flex-1 min-w-0 h-10 px-3 rounded-lg border border-border bg-background flex items-center justify-between gap-2 text-xs font-semibold text-foreground"
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                <ModuloAtualIcon className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="truncate">{moduloAtual?.label || 'Módulo'}</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            </button>

            {/* Tablet / Desktop (>= 640px): seletor compacto para alternar diretamente entre módulos */}
            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <span className="text-xs text-muted-foreground hidden md:inline">Alternar módulo:</span>
              <Select value={activeTab} onValueChange={(v) => handleTabChange(v)}>
                <SelectTrigger
                  className="h-9 w-[220px] md:w-[250px] text-xs font-semibold bg-background"
                  data-testid="seletor-trocar-modulo"
                  aria-label="Alternar módulo do paciente"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {MODULOS_PACIENTE.map((mod) => {
                    const ModIcon = mod.Icon;
                    return (
                      <SelectItem key={mod.id} value={mod.id} className="text-xs">
                        <span className="inline-flex items-center gap-2">
                          <ModIcon className="h-3.5 w-3.5 text-primary shrink-0" />
                          <span>{mod.label}</span>
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* CONTEÚDO DO MÓDULO ATIVO (carregado sob demanda — code splitting V5.1) */}
          <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Carregando módulo...</div>}>
          {activeTab === 'personal' && (
            <PatientPersonalInfo patient={patient} onSchedule={onSchedule} />
          )}

          {activeTab === 'tratamentos' && (
            <PatientEtapasTratamento patient={patient} onTabChange={handleTabChange} />
          )}

          {activeTab === 'orcamentos' && (
            <PatientOrcamentos patient={patient} />
          )}

          {activeTab === 'contratos' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <FileSignature className="h-4 w-4 text-primary" />
                    Contratos do paciente
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Acompanhe status oficiais, emita novos contratos ou visualize documentos assinados.
                  </p>
                </div>
                <Button size="sm" onClick={() => setContratoOpen(true)} className="h-10 text-xs font-semibold gap-1.5 shrink-0">
                  <FileSignature className="h-4 w-4" />
                  Abrir central de contratos
                </Button>
              </div>
              <PatientDocumentosClinicos patient={patient} />
            </div>
          )}

          {activeTab === 'financial' && (
            <PatientFinancial patient={patient} />
          )}

          {activeTab === 'records' && (
            <PatientMedicalRecords patient={patient} />
          )}

          {activeTab === 'central_clinica' && (
            <PatientCentralDocumentosClinicos
              paciente={patient}
              categoriaInicial={centralCategoriaInicial}
            />
          )}

          {activeTab === 'anamnesis' && (
            <PatientAnamnesis patient={patient} />
          )}

          {activeTab === 'documents' && (
            <PatientDocuments patient={patient} />
          )}

          {activeTab === 'clinicos' && (
            <div className="space-y-4">
              <div className="inline-flex rounded-lg border bg-muted/40 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setHistoricoSubTab('timeline')}
                  className={cn(
                    'px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
                    historicoSubTab === 'timeline'
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  data-testid="subtab-linha-tempo-integrada"
                >
                  Linha do tempo integrada
                </button>
                <button
                  type="button"
                  onClick={() => setHistoricoSubTab('documentos')}
                  className={cn(
                    'px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
                    historicoSubTab === 'documentos'
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  data-testid="subtab-receitas-atestados"
                >
                  Receitas, atestados e contratos
                </button>
              </div>
              {historicoSubTab === 'timeline' ? (
                <PatientTimeline patient={patient} />
              ) : (
                <PatientDocumentosClinicos patient={patient} />
              )}
            </div>
          )}
          </Suspense>
        </div>
      )}

      {/* Bottom Sheet: Mais ações do paciente */}
      <MobileBottomSheet
        open={maisAcoesOpen}
        onClose={() => setMaisAcoesOpen(false)}
        title="Ações do paciente"
        subtitle={patient?.nome}
        actions={acoesSecundarias}
        testId="sheet-mais-acoes-paciente"
      />

      {/* Bottom Sheet: Trocar de módulo no celular */}
      <MobileBottomSheet
        open={secoesSheetOpen}
        onClose={() => setSecoesSheetOpen(false)}
        title="Módulos da ficha"
        subtitle={patient?.nome}
        testId="sheet-secoes-paciente"
        actions={[
          {
            id: 'overview',
            label: 'Visão geral',
            description: 'Voltar para a grade principal de módulos',
            icon: <LayoutGrid className="h-4 w-4 text-primary" />,
            tone: 'default',
            onClick: () => handleTabChange('overview'),
          },
          ...MODULOS_PACIENTE.map((mod) => {
            const ModIcon = mod.Icon;
            return {
              id: mod.id,
              label: mod.label,
              description: mod.descricao,
              icon: <ModIcon className={cn('h-4 w-4', activeTab === mod.id ? 'text-primary' : 'text-muted-foreground')} />,
              tone: (activeTab === mod.id ? 'primary' : 'default') as 'primary' | 'default',
              badge: activeTab === mod.id ? 'Atual' : null,
              onClick: () => handleTabChange(mod.id),
            };
          }),
        ]}
      />

      {/* Modais sob demanda (zero custo quando fechados — code splitting V5.1) */}
      <Suspense fallback={null}>
      {isRetornoModalOpen && (
        <ModalAgendarRetorno
          isOpen={isRetornoModalOpen}
          onClose={() => setIsRetornoModalOpen(false)}
          patient={patient}
        />
      )}
      {anamneseLinkOpen && (
        <ModalEnviarAnamnese
          isOpen={anamneseLinkOpen}
          onClose={() => setAnamneseLinkOpen(false)}
          patient={patient}
          onOpenClinicaModal={() => setAnamneseClinicaOpen(true)}
        />
      )}
      {anamneseClinicaOpen && (
        <AnamneseModal
          isOpen={anamneseClinicaOpen}
          onClose={() => setAnamneseClinicaOpen(false)}
          preSelectedPatient={patient?.id}
        />
      )}
      {contratoOpen && (
        <ContratoModal
          isOpen={contratoOpen}
          onClose={() => setContratoOpen(false)}
          patient={patient}
        />
      )}
      {atestadoOpen && (
        <ModalGerarAtestado
          isOpen={atestadoOpen}
          onClose={() => setAtestadoOpen(false)}
          patient={patient}
        />
      )}
      {receitaOpen && (
        <ModalGerarReceita
          isOpen={receitaOpen}
          onClose={() => setReceitaOpen(false)}
          patient={patient}
        />
      )}
      {orientacaoModalOpen && (
        <OrientacaoPosModal
          open={orientacaoModalOpen}
          onOpenChange={setOrientacaoModalOpen}
          paciente={patient}
        />
      )}
      {centralClinicaModalOpen && (
        <CentralDocumentoClinicoModal
          open={centralClinicaModalOpen}
          onOpenChange={setCentralClinicaModalOpen}
          paciente={patient}
        />
      )}
      </Suspense>
    </div>
  );
};

export default PatientDetails;
