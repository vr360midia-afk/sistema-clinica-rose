import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  Stethoscope,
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
import PatientPersonalInfo from './PatientPersonalInfo';
import PatientMedicalRecords from './PatientMedicalRecords';
import PatientAnamnesis from './PatientAnamnesis';
import PatientDocuments from './PatientDocuments';
import PatientFinancial from './PatientFinancial';
import PatientOrcamentos from './PatientOrcamentos';
import PatientDocumentosClinicos from './PatientDocumentosClinicos';
import PatientEtapasTratamento from '../tratamentos/PatientEtapasTratamento';
import ModalAgendarRetorno from './ModalAgendarRetorno';
import ContratoModal from '@/components/contratos/ContratoModal';
import { ModalGerarAtestado } from './ModalGerarAtestado';
import { ModalGerarReceita } from './ModalGerarReceita';
import { ModalEnviarAnamnese } from '@/components/anamnese/ModalEnviarAnamnese';
import AnamneseModal from '@/components/anamnese/AnamneseModal';
import PatientOrientacoesPos from '@/components/orientacoes/PatientOrientacoesPos';
import OrientacaoPosModal from '@/components/orientacoes/OrientacaoPosModal';
import PatientCentralDocumentosClinicos from '@/components/documentos-clinicos/PatientCentralDocumentosClinicos';
import CentralDocumentoClinicoModal from '@/components/documentos-clinicos/CentralDocumentoClinicoModal';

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
  labelCurto: string;
  descricao: string;
  icon: React.ReactNode;
}

const SECOES_PACIENTE: SecaoPacienteItem[] = [
  {
    id: 'overview',
    label: 'Visão geral',
    labelCurto: 'Resumo',
    descricao: 'Atalhos e resumo rápido do paciente',
    icon: <LayoutGrid className="h-4 w-4" />,
  },
  {
    id: 'personal',
    label: 'Dados pessoais',
    labelCurto: 'Dados',
    descricao: 'Cadastro, contato e endereço',
    icon: <User className="h-4 w-4" />,
  },
  {
    id: 'tratamentos',
    label: 'Ficha clínica',
    labelCurto: 'Ficha',
    descricao: 'Etapas e acompanhamento do tratamento',
    icon: <Activity className="h-4 w-4" />,
  },
  {
    id: 'orcamentos',
    label: 'Orçamentos',
    labelCurto: 'Orçamentos',
    descricao: 'Propostas, aprovações e fluxo contratual',
    icon: <ListChecks className="h-4 w-4" />,
  },
  {
    id: 'contratos',
    label: 'Contratos',
    labelCurto: 'Contratos',
    descricao: 'Contratos emitidos, assinaturas e PDFs',
    icon: <FileSignature className="h-4 w-4" />,
  },
  {
    id: 'financial',
    label: 'Financeiro',
    labelCurto: 'Financeiro',
    descricao: 'Recebimentos, parcelas e saldo',
    icon: <DollarSign className="h-4 w-4" />,
  },
  {
    id: 'records',
    label: 'Prontuários',
    labelCurto: 'Prontuários',
    descricao: 'Evoluções clínicas e atendimentos',
    icon: <FileText className="h-4 w-4" />,
  },
  {
    id: 'orientacoes',
    label: 'Orientações pós-proc.',
    labelCurto: 'Orientações',
    descricao: 'Orientações pós-procedimento e termos de ciência',
    icon: <ClipboardCheck className="h-4 w-4" />,
  },
  {
    id: 'central_clinica',
    label: 'Central clínica',
    labelCurto: 'Termos/TCLE',
    descricao: 'TCLEs prévios, acompanhamento, recusa e protocolos',
    icon: <BookOpen className="h-4 w-4" />,
  },
  {
    id: 'anamnesis',
    label: 'Anamneses',
    labelCurto: 'Anamneses',
    descricao: 'Questionários e histórico de saúde',
    icon: <ClipboardList className="h-4 w-4" />,
  },
  {
    id: 'documents',
    label: 'Documentos e fotos',
    labelCurto: 'Docs/Fotos',
    descricao: 'Arquivos, exames e fotografias clínicas',
    icon: <FolderOpen className="h-4 w-4" />,
  },
  {
    id: 'clinicos',
    label: 'Histórico e receitas',
    labelCurto: 'Histórico',
    descricao: 'Receitas, atestados e documentos emitidos',
    icon: <Clock className="h-4 w-4" />,
  },
];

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
  const [activeTab, setActiveTab] = useState<string>(() => {
    const saved = patient?.id ? sessionStorage.getItem(`dental_tab_${patient.id}`) : null;
    if (saved && SECOES_PACIENTE.some((s) => s.id === saved)) return saved;
    return 'overview';
  });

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

  const handleTabChange = (val: string) => {
    setActiveTab(val);
    if (patient?.id) {
      sessionStorage.setItem(`dental_tab_${patient.id}`, val);
    }
  };

  const statusInfo = mapStatusTone(patient?.status);
  const iniciais = extrairIniciaisNome(patient?.nome);
  const secaoAtual = SECOES_PACIENTE.find((s) => s.id === activeTab) || SECOES_PACIENTE[0];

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
        id: 'orientacoes',
        label: 'Orientações Pós-Procedimento',
        description: 'Criar e enviar orientações pós-operatórias com assinatura',
        icon: <ClipboardCheck className="h-4 w-4 text-amber-600" />,
        onClick: () => setOrientacaoModalOpen(true),
      },
      {
        id: 'central_clinica',
        label: 'Central de Documentos Clínicos',
        description: 'Emitir TCLEs prévios, termos de recusa, protocolos ou evolução',
        icon: <BookOpen className="h-4 w-4 text-amber-600" />,
        onClick: () => setCentralClinicaModalOpen(true),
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
    <div className="space-y-4 pb-16 lg:pb-6" data-testid="ficha-paciente-v430">
      {/* CABEÇALHO COMPACTO MOBILE-FIRST (Seção 3) */}
      <div
        data-testid="cabecalho-paciente-compacto"
        className="bg-card border border-border rounded-2xl p-3.5 sm:p-5 shadow-xs space-y-3"
      >
        {/* Linha 1: Voltar + Avatar + Nome + Status + Contato */}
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

          {/* Avatar / Iniciais */}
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

        {/* Linha 2: Exatamente as 4 ações rápidas essenciais (WhatsApp, Agendar, Novo orçamento, Mais) */}
        <div
          data-testid="acoes-rapidas-paciente-v430"
          className="grid grid-cols-4 gap-1.5 sm:gap-2 pt-2.5 border-t border-border/60"
        >
          <button
            type="button"
            data-testid="acao-rapida-whatsapp"
            disabled={!patient?.telefone}
            onClick={() => patient?.telefone && openWhatsApp(patient.telefone, '')}
            className="min-h-[48px] px-1.5 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors disabled:opacity-40"
          >
            <MessageCircle className="h-4 w-4 shrink-0" />
            <span className="truncate">WhatsApp</span>
          </button>

          <button
            type="button"
            data-testid="acao-rapida-agendar"
            onClick={onSchedule}
            className="min-h-[48px] px-1.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <CalendarPlus className="h-4 w-4 shrink-0 text-primary" />
            <span className="truncate">Agendar</span>
          </button>

          <button
            type="button"
            data-testid="acao-rapida-orcamento"
            onClick={() => handleTabChange('orcamentos')}
            className="min-h-[48px] px-1.5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors shadow-2xs"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="truncate">Orçamento</span>
          </button>

          <button
            type="button"
            data-testid="acao-rapida-mais"
            onClick={() => setMaisAcoesOpen(true)}
            className="min-h-[48px] px-1.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors"
          >
            <MoreHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="truncate">Mais</span>
          </button>
        </div>
      </div>

      {/* NAVEGAÇÃO ORGANIZADA DAS SEÇÕES (Sem redundância: seletor compacto no mobile, barra de abas no desktop) */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-3">
        {/* No mobile: exibe o seletor "Trocar" de forma enxuta (na visão geral aparece compacto no cabeçalho da grade) */}
        <div className="flex items-center justify-between gap-2 sm:hidden">
          <button
            type="button"
            data-testid="btn-seletor-secoes-mobile"
            onClick={() => setSecoesSheetOpen(true)}
            className="flex-1 min-h-[44px] px-3 rounded-xl border border-border bg-card flex items-center justify-between gap-2 text-xs font-semibold text-foreground shadow-2xs"
          >
            <span className="flex items-center gap-2 truncate">
              <span className="text-primary shrink-0">{secaoAtual.icon}</span>
              <span className="truncate">{secaoAtual.label}</span>
            </span>
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
              <span>Seções</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>

        {/* Barra de abas exclusiva para tablet/desktop (hidden no mobile para eliminar redundância) */}
        <TabsList className="hidden sm:!flex sm:!flex-wrap sm:!justify-start w-full !h-auto p-1.5 gap-1 border border-border bg-card/80 rounded-xl">
          {SECOES_PACIENTE.map((sec) => (
            <TabsTrigger
              key={sec.id}
              value={sec.id}
              className="flex items-center gap-1.5 shrink-0 text-xs py-2 px-3 rounded-lg min-h-[38px] data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs"
            >
              {sec.icon}
              <span>{sec.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        {/* 1. VISÃO GERAL — Navegação compacta estilo app nativo (sem descrições longas permanentes) */}
        {activeTab === 'overview' && (
          <TabsContent value="overview" className="mt-0">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {SECOES_PACIENTE.filter((s) => s.id !== 'overview').map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => handleTabChange(sec.id)}
                  className="px-3 py-2.5 rounded-xl border border-border bg-card hover:border-primary/40 hover:bg-muted/30 text-left flex items-center gap-2.5 transition-all min-h-[52px]"
                >
                  <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    {sec.icon}
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-foreground leading-tight truncate">
                    {sec.label}
                  </span>
                </button>
              ))}
            </div>
          </TabsContent>
        )}

        {/* 2. DADOS PESSOAIS */}
        {activeTab === 'personal' && (
          <TabsContent value="personal" className="space-y-4 mt-0">
            <PatientPersonalInfo patient={patient} onSchedule={onSchedule} />
          </TabsContent>
        )}

        {/* 3. FICHA CLÍNICA */}
        {activeTab === 'tratamentos' && (
          <TabsContent value="tratamentos" className="space-y-4 mt-0">
            <PatientEtapasTratamento patient={patient} onTabChange={handleTabChange} />
          </TabsContent>
        )}

        {/* 4. ORÇAMENTOS */}
        {activeTab === 'orcamentos' && (
          <TabsContent value="orcamentos" className="space-y-4 mt-0">
            <PatientOrcamentos patient={patient} />
          </TabsContent>
        )}

        {/* 5. CONTRATOS (foco direto em contratos & emissão/assinatura) */}
        {activeTab === 'contratos' && (
          <TabsContent value="contratos" className="space-y-4 mt-0">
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
          </TabsContent>
        )}

        {/* 6. FINANCEIRO */}
        {activeTab === 'financial' && (
          <TabsContent value="financial" className="space-y-4 mt-0">
            <PatientFinancial patient={patient} />
          </TabsContent>
        )}

        {/* 7. PRONTUÁRIOS */}
        {activeTab === 'records' && (
          <TabsContent value="records" className="space-y-4 mt-0">
            <PatientMedicalRecords patient={patient} />
          </TabsContent>
        )}

        {/* 7B. ORIENTAÇÕES PÓS-PROCEDIMENTO (V4.4.0) */}
        {activeTab === 'orientacoes' && (
          <TabsContent value="orientacoes" className="space-y-4 mt-0">
            <PatientOrientacoesPos paciente={patient} />
          </TabsContent>
        )}

        {/* 7C. CENTRAL DE DOCUMENTOS CLÍNICOS (V4.4.0 — 23 MODELOS + 3 COMPLEMENTOS) */}
        {activeTab === 'central_clinica' && (
          <TabsContent value="central_clinica" className="space-y-4 mt-0">
            <PatientCentralDocumentosClinicos paciente={patient} />
          </TabsContent>
        )}

        {/* 8. ANAMNESES */}
        {activeTab === 'anamnesis' && (
          <TabsContent value="anamnesis" className="space-y-4 mt-0">
            <PatientAnamnesis patient={patient} />
          </TabsContent>
        )}

        {/* 9. DOCUMENTOS E FOTOS */}
        {activeTab === 'documents' && (
          <TabsContent value="documents" className="space-y-4 mt-0">
            <PatientDocuments patient={patient} />
          </TabsContent>
        )}

        {/* 10. HISTÓRICO E RECEITAS */}
        {activeTab === 'clinicos' && (
          <TabsContent value="clinicos" className="space-y-4 mt-0">
            <PatientDocumentosClinicos patient={patient} />
          </TabsContent>
        )}
      </Tabs>

      {/* Bottom Sheet: Mais ações do paciente */}
      <MobileBottomSheet
        open={maisAcoesOpen}
        onClose={() => setMaisAcoesOpen(false)}
        title="Ações do paciente"
        subtitle={patient?.nome}
        actions={acoesSecundarias}
        testId="sheet-mais-acoes-paciente"
      />

      {/* Bottom Sheet: Navegação rápida entre as 10 seções no celular */}
      <MobileBottomSheet
        open={secoesSheetOpen}
        onClose={() => setSecoesSheetOpen(false)}
        title="Seções da ficha"
        subtitle={patient?.nome}
        testId="sheet-secoes-paciente"
        actions={SECOES_PACIENTE.map((sec) => ({
          id: sec.id,
          label: sec.label,
          description: sec.descricao,
          icon: <span className={cn(activeTab === sec.id ? 'text-primary' : 'text-muted-foreground')}>{sec.icon}</span>,
          tone: activeTab === sec.id ? 'primary' : 'default',
          badge: activeTab === sec.id ? 'Atual' : null,
          onClick: () => handleTabChange(sec.id),
        }))}
      />

      {/* Modais sob demanda (zero custo quando fechados) */}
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
    </div>
  );
};

export default PatientDetails;
