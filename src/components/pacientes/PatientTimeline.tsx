import React, { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Activity,
  BookOpen,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  DollarSign,
  FileSignature,
  FileText,
  FolderOpen,
  History,
  ListChecks,
} from 'lucide-react';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useCentralDocumentosClinicos } from '@/hooks/useCentralDocumentosClinicos';
import { useDocumentosClinicos } from '@/hooks/useDocumentosClinicos';
import { Button } from '@/components/ui/button';
import { Image as ImageIcon, Search, UserPlus } from 'lucide-react';
import { calcularResumoInteligentePaciente } from '@/utils/jornadaPacienteEngine';
import GaleriaInteligenteFotos from '@/components/pacientes/GaleriaInteligenteFotos';
import EmptyState from '@/components/common/EmptyState';
import TransactionForm from '@/components/financeiro/TransactionForm';
import ConsultaModal from '@/components/agenda/ConsultaModal';
import ProntuarioModal from '@/components/prontuarios/ProntuarioModal';
import { formatMoney } from '@/utils/exportCsv';
import { obterLabelStatusCentral } from '@/utils/centralDocumentosClinicosEngine';

interface PatientTimelineProps {
  patient: any;
}

type TipoEventoTimeline =
  | 'cadastro'
  | 'consulta'
  | 'prontuario'
  | 'sessao'
  | 'orcamento'
  | 'documento_clinico'
  | 'anamnese'
  | 'documento'
  | 'transacao';

type TimelineItem = {
  id: string;
  dataEfetiva: Date;
  dataRegistro?: Date;
  tipo: TipoEventoTimeline;
  originalId?: string;
  titulo: string;
  descricao?: string;
  badge?: string;
  profissional?: string;
  planoId?: string;
  planoLabel?: string;
};

const config = {
  cadastro: { icon: UserPlus, label: 'Cadastro / Início', color: 'text-indigo-500' },
  consulta: { icon: Calendar, label: 'Consulta', color: 'text-blue-500' },
  prontuario: { icon: FileText, label: 'Atendimento / Prontuário', color: 'text-emerald-500' },
  sessao: { icon: Activity, label: 'Sessão de tratamento', color: 'text-teal-500' },
  orcamento: { icon: ListChecks, label: 'Orçamento / Plano', color: 'text-violet-500' },
  documento_clinico: { icon: FileSignature, label: 'Central Clínica', color: 'text-amber-600' },
  anamnese: { icon: ClipboardList, label: 'Anamnese', color: 'text-purple-500' },
  documento: { icon: FolderOpen, label: 'Documento / Foto', color: 'text-cyan-500' },
  transacao: { icon: DollarSign, label: 'Financeiro', color: 'text-amber-500' },
} as const;

const mesmaDataCalendario = (a: Date, b?: Date): boolean => {
  if (!b || isNaN(b.getTime())) return true;
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
};

const PatientTimeline = ({ patient }: PatientTimelineProps) => {
  const [editConsulta, setEditConsulta] = useState<any>(null);
  const [editProntuario, setEditProntuario] = useState<any>(null);
  const [editTransacao, setEditTransacao] = useState<any>(null);

  // Filtros integrados V4.5.0 / V4.7.0
  const [subVisaoJornada, setSubVisaoJornada] = useState<'timeline' | 'galeria'>('timeline');
  const [filtroTipo, setFiltroTipo] = useState<string>('todos');
  const [filtroPlano, setFiltroPlano] = useState<string>('todos');
  const [filtroProfissional, setFiltroProfissional] = useState<string>('todos');
  const [filtroPeriodo, setFiltroPeriodo] = useState<string>('todos');
  const [filtroBuscaTexto, setFiltroBuscaTexto] = useState<string>('');
  const [filtroBuscaData, setFiltroBuscaData] = useState<string>('');
  const [limitePagina, setLimitePagina] = useState<number>(25);

  const { consultas, prontuarios, transacoes, anamneses, documentos } = useDentalSystem();
  const { orcamentos } = useOrcamentos(patient?.id);
  const { documentos: docsClinicosLegado } = useDocumentosClinicos(patient?.id);
  const { procedimentos: tratamentos } = useTratamentos(patient?.id);
  const { documentos: docsCentral } = useCentralDocumentosClinicos(patient?.id, Boolean(patient?.id));

  const items = useMemo<TimelineItem[]>(() => {
    const list: TimelineItem[] = [];
    const mapaOrcamentoTitulo = new Map<string, string>();
    (orcamentos || []).forEach((o: any) => {
      mapaOrcamentoTitulo.set(o.id, o.titulo || `Plano #${String(o.id).slice(0, 8)}`);
    });

    consultas
      .filter((c) => c && c.pacienteId === patient?.id)
      .forEach((c) =>
        list.push({
          id: `c-${c.id}`,
          originalId: c.id,
          dataEfetiva: new Date(c.data),
          dataRegistro: c.criadoEm ? new Date(c.criadoEm) : undefined,
          tipo: 'consulta',
          titulo: c.procedimento || 'Consulta',
          descricao: [
            c.hora,
            c.dentista,
            c.sessaoPrevistaNumero ? `Sessão prevista #${c.sessaoPrevistaNumero}` : '',
          ]
            .filter(Boolean)
            .join(' • '),
          badge: c?.status,
          profissional: c.dentista || undefined,
          planoId: c.orcamentoId || undefined,
          planoLabel: c.orcamentoId ? mapaOrcamentoTitulo.get(c.orcamentoId) : undefined,
        })
      );

    prontuarios
      .filter((p) => p && p.pacienteId === patient?.id)
      .forEach((p) =>
        list.push({
          id: `p-${p.id}`,
          originalId: p.id,
          dataEfetiva: new Date(p.data),
          dataRegistro: p.criadoEm ? new Date(p.criadoEm) : undefined,
          tipo: 'prontuario',
          titulo: p.queixaPrincipal || 'Atendimento clínico',
          descricao: [
            p.historiaDoenca,
            p.elementosDentarios?.length ? `Dentes: ${p.elementosDentarios.join(', ')}` : '',
            p.diagnostico ? `Diag.: ${p.diagnostico}` : '',
          ]
            .filter(Boolean)
            .join(' • '),
          badge: p.documentoCienciaId ? 'Ciência vinculada' : 'Prontuário',
          profissional: p.profissionalNome || undefined,
          planoId: p.orcamentoId || undefined,
          planoLabel: p.orcamentoId ? mapaOrcamentoTitulo.get(p.orcamentoId) : undefined,
        })
      );

    // Sessões clínicas estruturadas (tratamento_sessoes)
    (tratamentos || []).forEach((proc) => {
      (proc.sessoes || []).forEach((s) => {
        const dataSessRaw = s.data_realizada || s.data_prevista || s.criado_em;
        list.push({
          id: `s-${s.id}`,
          originalId: s.id,
          dataEfetiva: new Date(`${String(dataSessRaw).slice(0, 10)}T12:00:00`),
          dataRegistro: s.criado_em ? new Date(s.criado_em) : undefined,
          tipo: 'sessao',
          titulo: `Sessão #${s.numero_sessao} — ${proc.procedimento_nome}`,
          descricao: [
            s.evolucao_clinica || s.descricao_atos || s.nome_objetivo,
            s.elementos_dentarios?.length ? `Dentes: ${s.elementos_dentarios.join(', ')}` : '',
            s.proximo_atendimento ? `Próx.: ${s.proximo_atendimento}` : '',
          ]
            .filter(Boolean)
            .join(' • '),
          badge:
            s.status_assinatura_doc && s.status_assinatura_doc !== 'sem_assinatura'
              ? s.status_assinatura_doc.replace(/_/g, ' ')
              : 'Sessão registrada',
          profissional: s.profissional_nome || undefined,
          planoId: proc.orcamento_id || undefined,
          planoLabel: proc.plano_titulo || (proc.orcamento_id ? mapaOrcamentoTitulo.get(proc.orcamento_id) : undefined),
        });
      });
    });

    // Orçamentos / Planos de tratamento
    (orcamentos || []).forEach((o: any) => {
      const dataBase = o.data_aprovacao || o.dataAprovacao || o.criado_em || o.criadoEm;
      if (!dataBase) return;
      list.push({
        id: `o-${o.id}`,
        originalId: o.id,
        dataEfetiva: new Date(dataBase),
        dataRegistro: o.criado_em ? new Date(o.criado_em) : undefined,
        tipo: 'orcamento',
        titulo: `Orçamento #${String(o.id).slice(0, 8)} — ${formatMoney(Number(o.total || 0))}`,
        descricao: [
          o.contratoId || o.contrato_id ? 'Com contrato vinculado' : '',
          Array.isArray(o.itens) ? `${o.itens.length} item(ns)` : '',
        ]
          .filter(Boolean)
          .join(' • '),
        badge: o.status,
        planoId: o.id,
        planoLabel: mapaOrcamentoTitulo.get(o.id),
      });
    });

    // Documentos da Central Clínica (TCLEs, Orientações, Ciência MOD-28, Termos de Conclusão)
    (docsCentral || []).forEach((doc) => {
      const dataBase = doc.dataProcedimento
        ? new Date(`${doc.dataProcedimento.slice(0, 10)}T12:00:00`)
        : new Date(doc.criadoEm);
      list.push({
        id: `dc-${doc.id}`,
        originalId: doc.id,
        dataEfetiva: dataBase,
        dataRegistro: new Date(doc.criadoEm),
        tipo: 'documento_clinico',
        titulo: `${doc.titulo} (${doc.codigoDocumento})`,
        descricao: [
          doc.versao > 1 ? `Retificação v${doc.versao}` : '',
          doc.modalidadeCiencia === 'individual_etapa'
            ? 'Ciência por etapa'
            : doc.modalidadeCiencia === 'consolidada_sessao'
              ? 'Ciência consolidada da sessão'
              : '',
          doc.profissionalNome,
        ]
          .filter(Boolean)
          .join(' • '),
        badge: obterLabelStatusCentral(doc.status),
        profissional: doc.profissionalNome || undefined,
        planoId: doc.orcamentoId || undefined,
        planoLabel: doc.orcamentoId ? mapaOrcamentoTitulo.get(doc.orcamentoId) : undefined,
      });
    });

    const orcamentosValidos = new Set((orcamentos || []).map((o) => o.id));
    const orcamentosCancelados = new Set(
      (orcamentos || [])
        .filter((o) => o.status === 'cancelado' || (o as any).statusFinanceiro === 'cancelado')
        .map((o) => o.id)
    );

    transacoes
      .filter((t) => t && t.pacienteId === patient?.id)
      .forEach((t) => {
        const isCancelado = t?.status === 'cancelado';
        const orcId = t?.orcamentoId || (t as any)?.orcamento_id;
        const ehPago = String(t?.status || '').toLowerCase().trim() === 'pago';

        if (!ehPago && orcId && !orcamentosValidos.has(orcId) && !isCancelado) {
          return;
        }

        const canceladoEfetivo = isCancelado || (!ehPago && orcId && orcamentosCancelados.has(orcId));
        list.push({
          id: `t-${t.id}`,
          originalId: t.id,
          dataEfetiva: new Date(t.data),
          dataRegistro: t.criadoEm ? new Date(t.criadoEm) : undefined,
          tipo: 'transacao',
          titulo: `${t.tipo === 'receita' ? 'Recebimento' : 'Despesa'}${canceladoEfetivo ? ' (Cancelado)' : ''} ${formatMoney(Number(t.valor || 0))}`,
          descricao: t.descricao,
          badge: canceladoEfetivo ? 'cancelado' : t?.status,
          planoId: orcId || undefined,
          planoLabel: orcId ? mapaOrcamentoTitulo.get(orcId) : undefined,
        });
      });

    anamneses
      .filter((a) => a && a.pacienteId === patient?.id)
      .forEach((a) =>
        list.push({
          id: `a-${a.id}`,
          dataEfetiva: new Date(a.data || a.criadoEm),
          dataRegistro: a.criadoEm ? new Date(a.criadoEm) : undefined,
          tipo: 'anamnese',
          titulo: 'Anamnese de Saúde',
          descricao: [
            a.queixaPrincipal,
            a.alergias ? `Alergias: ${a.alergias}` : '',
          ]
            .filter(Boolean)
            .join(' • '),
          badge: a?.statusAssinatura,
        })
      );

    documentos
      .filter((d) => d && d.pacienteId === patient?.id)
      .forEach((d) =>
        list.push({
          id: `d-${d.id}`,
          dataEfetiva: new Date(d.criadoEm),
          tipo: 'documento',
          titulo: d.nome,
          descricao: d.analiseIa || d.descricao,
          badge: d.tipo,
        })
      );

    if (patient?.criado_em || patient?.createdAt || patient?.dataCadastro) {
      const dtCad = new Date(patient.criado_em || patient.createdAt || patient.dataCadastro);
      if (!isNaN(dtCad.getTime())) {
        list.push({
          id: `cad-${patient.id}`,
          dataEfetiva: dtCad,
          tipo: 'cadastro',
          titulo: 'Cadastro na clínica',
          descricao: patient.origem ? `Origem: ${patient.origem}` : 'Início do relacionamento com a clínica',
          badge: patient.status || 'Ativo',
        });
      }
    }

    return list
      .filter((i) => !isNaN(i.dataEfetiva.getTime()))
      .sort((a, b) => b.dataEfetiva.getTime() - a.dataEfetiva.getTime());
  }, [consultas, prontuarios, tratamentos, transacoes, orcamentos, docsCentral, anamneses, documentos, patient?.id, patient?.criado_em, patient?.createdAt, patient?.dataCadastro, patient?.origem, patient?.status]);

  const resumoJornada = useMemo(
    () =>
      calcularResumoInteligentePaciente({
        paciente: patient,
        consultas,
        prontuarios,
        anamneses,
        orcamentos,
        tratamentos,
        documentosCentrais: docsCentral,
        documentosClinicos: docsClinicosLegado || [],
        transacoes,
      }),
    [patient, consultas, prontuarios, anamneses, orcamentos, tratamentos, docsCentral, docsClinicosLegado, transacoes]
  );

  const fotosPaciente = useMemo(
    () => (documentos || []).filter((d) => d && d.pacienteId === patient?.id),
    [documentos, patient?.id]
  );

  const opcoesPlanos = useMemo(() => {
    const mapa = new Map<string, string>();
    items.forEach((i) => {
      if (i.planoId) mapa.set(i.planoId, i.planoLabel || `Plano #${i.planoId.slice(0, 8)}`);
    });
    return Array.from(mapa.entries());
  }, [items]);

  const opcoesProfissionais = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.profissional) set.add(i.profissional);
    });
    return Array.from(set).sort();
  }, [items]);

  const itensFiltrados = useMemo(() => {
    const q = filtroBuscaTexto.trim().toLowerCase();
    const agoraMs = Date.now();
    const diasLimite =
      filtroPeriodo === '30d' ? 30 : filtroPeriodo === '90d' ? 90 : filtroPeriodo === '365d' ? 365 : 0;

    return items.filter((item) => {
      if (filtroTipo !== 'todos' && item.tipo !== filtroTipo) return false;
      if (filtroPlano !== 'todos' && item.planoId !== filtroPlano) return false;
      if (filtroProfissional !== 'todos' && item.profissional !== filtroProfissional) return false;
      if (diasLimite > 0 && agoraMs - item.dataEfetiva.getTime() > diasLimite * 86400000) return false;
      if (filtroBuscaData) {
        const iso = item.dataEfetiva.toISOString().slice(0, 10);
        if (!iso.startsWith(filtroBuscaData)) return false;
      }
      if (q) {
        const texto = `${item.titulo} ${item.descricao || ''} ${item.planoLabel || ''} ${item.profissional || ''} ${item.badge || ''} ${item.dataEfetiva.toLocaleDateString('pt-BR')}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [items, filtroTipo, filtroPlano, filtroProfissional, filtroPeriodo, filtroBuscaData, filtroBuscaTexto]);

  const itensPaginados = useMemo(() => itensFiltrados.slice(0, limitePagina), [itensFiltrados, limitePagina]);

  if (items.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="Sem histórico"
        description="Ainda não há consultas, atendimentos, documentos clínicos ou lançamentos para este paciente."
      />
    );
  }

  return (
    <>
      <div className="space-y-4" data-testid="timeline-clinica-unificada">
        {/* Resumo Inteligente da Jornada V4.7.0 (Clínico e Financeiro estritamente separados) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3" data-testid="resumo-inteligente-jornada-v470">
          <Card className="border-emerald-500/30">
            <CardContent className="p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Resumo Clínico & Relacionamento
                </span>
                <Badge variant="outline" className="text-[10px]">
                  Relacionamento: {resumoJornada.clinico.tempoRelacionamentoLabel}
                </Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg bg-muted/40 p-2">
                  <p className="text-[10px] text-muted-foreground">Tratamentos</p>
                  <p className="font-bold text-foreground">
                    {resumoJornada.clinico.tratamentosContratados} contrat.
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {resumoJornada.clinico.tratamentosEmAndamento} ativos • {resumoJornada.clinico.tratamentosConcluidos} concl.
                  </p>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <p className="text-[10px] text-muted-foreground">Sessões</p>
                  <p className="font-bold text-foreground">
                    {resumoJornada.clinico.sessoesRealizadas} realiz.
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {resumoJornada.clinico.sessoesPendentes} planej.
                  </p>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <p className="text-[10px] text-muted-foreground">Atendimentos</p>
                  <p className="font-semibold text-foreground truncate">
                    Últ.: {resumoJornada.clinico.ultimoAtendimento || '—'}
                  </p>
                  <p className="text-[10px] text-emerald-700 dark:text-emerald-300 truncate">
                    Próx.: {resumoJornada.clinico.proximoAtendimento || 'Sem agenda'}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <p className="text-[10px] text-muted-foreground">Pendências</p>
                  <p className="font-bold text-amber-600 dark:text-amber-400">
                    {resumoJornada.clinico.pendenciasClinicas} clín. • {resumoJornada.clinico.pendenciasDocumentais} doc.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-teal-500/30">
            <CardContent className="p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                  Resumo Financeiro (Independente do Clínico)
                </span>
                {resumoJornada.financeiro.parcelasVencidas > 0 && (
                  <Badge variant="destructive" className="text-[10px]">
                    {resumoJornada.financeiro.parcelasVencidas} vencida(s)
                  </Badge>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-muted/40 p-2">
                  <p className="text-[10px] text-muted-foreground">Total Contratado</p>
                  <p className="font-bold text-foreground">{formatMoney(resumoJornada.financeiro.totalContratado)}</p>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <p className="text-[10px] text-muted-foreground">Total Recebido</p>
                  <p className="font-bold text-emerald-600 dark:text-emerald-400">
                    {formatMoney(resumoJornada.financeiro.totalRecebido)}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <p className="text-[10px] text-muted-foreground">Saldo Financeiro</p>
                  <p className="font-bold text-foreground">{formatMoney(resumoJornada.financeiro.saldoFinanceiro)}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Alternador: Linha do Tempo Unificada vs Galeria Inteligente de Fotos */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border bg-muted/40 p-1 gap-1">
            <button
              type="button"
              onClick={() => setSubVisaoJornada('timeline')}
              data-testid="btn-subvisao-timeline-v470"
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                subVisaoJornada === 'timeline'
                  ? 'bg-background text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Linha do Tempo ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setSubVisaoJornada('galeria')}
              data-testid="btn-subvisao-galeria-v470"
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                subVisaoJornada === 'galeria'
                  ? 'bg-background text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Galeria de Fotos (Antes × Depois)
            </button>
          </div>
        </div>

        {subVisaoJornada === 'galeria' ? (
          <GaleriaInteligenteFotos documentosPaciente={fotosPaciente} pacienteNome={patient?.nome} />
        ) : (
        <>
        {/* Busca inteligente + Filtros integrados: Tipo, Período, Plano, Profissional e Data */}
        <div className="space-y-2 rounded-xl border bg-muted/20 p-2.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={filtroBuscaTexto}
              onChange={(e) => {
                setFiltroBuscaTexto(e.target.value);
                setLimitePagina(25);
              }}
              placeholder="Buscar no histórico (procedimento, documento, termo, data...)"
              className="h-8 pl-8 text-xs bg-background"
              data-testid="timeline-busca-inteligente"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <Select value={filtroTipo} onValueChange={setFiltroTipo}>
            <SelectTrigger className="h-8 text-xs bg-background" data-testid="timeline-filtro-tipo">
              <SelectValue placeholder="Todos os eventos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos" className="text-xs">Todos os tipos ({items.length})</SelectItem>
              <SelectItem value="cadastro" className="text-xs">Cadastro / Início</SelectItem>
              <SelectItem value="prontuario" className="text-xs">Atendimentos / Prontuários</SelectItem>
              <SelectItem value="sessao" className="text-xs">Sessões de tratamento</SelectItem>
              <SelectItem value="documento_clinico" className="text-xs">Central Clínica / Assinaturas</SelectItem>
              <SelectItem value="orcamento" className="text-xs">Orçamentos / Planos</SelectItem>
              <SelectItem value="consulta" className="text-xs">Consultas / Agenda</SelectItem>
              <SelectItem value="anamnese" className="text-xs">Anamneses</SelectItem>
              <SelectItem value="documento" className="text-xs">Documentos e Fotos</SelectItem>
              <SelectItem value="transacao" className="text-xs">Financeiro</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filtroPeriodo} onValueChange={setFiltroPeriodo}>
            <SelectTrigger className="h-8 text-xs bg-background" data-testid="timeline-filtro-periodo">
              <SelectValue placeholder="Todo o período" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos" className="text-xs">Todo o período</SelectItem>
              <SelectItem value="30d" className="text-xs">Últimos 30 dias</SelectItem>
              <SelectItem value="90d" className="text-xs">Últimos 90 dias</SelectItem>
              <SelectItem value="365d" className="text-xs">Último ano</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filtroPlano} onValueChange={setFiltroPlano}>
            <SelectTrigger className="h-8 text-xs bg-background" data-testid="timeline-filtro-plano">
              <SelectValue placeholder="Todos os planos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos" className="text-xs">Todos os planos</SelectItem>
              {opcoesPlanos.map(([id, label]) => (
                <SelectItem key={id} value={id} className="text-xs">{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={filtroProfissional} onValueChange={setFiltroProfissional}>
            <SelectTrigger className="h-8 text-xs bg-background" data-testid="timeline-filtro-profissional">
              <SelectValue placeholder="Todos os profissionais" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos" className="text-xs">Todos os profissionais</SelectItem>
              {opcoesProfissionais.map((prof) => (
                <SelectItem key={prof} value={prof} className="text-xs">{prof}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            type="month"
            value={filtroBuscaData}
            onChange={(e) => setFiltroBuscaData(e.target.value)}
            className="h-8 text-xs bg-background"
            title="Filtrar por mês/ano"
          />
          </div>
        </div>

        {itensFiltrados.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
            Nenhum evento encontrado com os filtros selecionados.
          </div>
        ) : (
          <div className="relative pl-5 sm:pl-6">
            <div className="absolute left-2 top-1 bottom-1 w-px bg-border" />
            <div className="space-y-3">
              {itensPaginados.map((item) => {
                const { icon: Icon, label, color } = config[item.tipo];
                const mostrarRegistroDistinto =
                  item.dataRegistro && !mesmaDataCalendario(item.dataEfetiva, item.dataRegistro);
                return (
                  <div key={item.id} className="relative">
                    <span className="absolute -left-[18px] sm:-left-[22px] top-4 flex h-4 w-4 items-center justify-center rounded-full bg-background border border-border">
                      <Icon className={`h-2.5 w-2.5 ${color}`} />
                    </span>
                    <Card>
                      <CardContent className="p-3 sm:p-4">
                        <div className="flex flex-wrap items-start gap-2 justify-between">
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-sm sm:text-base">{item.titulo}</p>
                            {item.descricao && (
                              <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2 mt-0.5">
                                {item.descricao}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-muted-foreground">
                              {item.profissional && <span>Profissional: {item.profissional}</span>}
                              {item.planoLabel && <span>• {item.planoLabel}</span>}
                              {mostrarRegistroDistinto && item.dataRegistro && (
                                <span>
                                  • Registrado em {item.dataRegistro.toLocaleDateString('pt-BR')}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {item.badge && (
                              <Badge variant="secondary" className="text-[10px]">
                                {item.badge}
                              </Badge>
                            )}
                            <Badge variant="outline" className="text-[10px]">
                              {label}
                            </Badge>
                            <span className="text-xs text-muted-foreground font-medium">
                              {item.dataEfetiva.toLocaleDateString('pt-BR')}
                            </span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                );
              })}
            </div>
            {itensFiltrados.length > limitePagina && (
              <div className="flex justify-center pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLimitePagina((n) => n + 25)}
                  className="h-9 text-xs"
                >
                  Carregar mais eventos ({itensFiltrados.length - limitePagina} restantes)
                </Button>
              </div>
            )}
          </div>
        )}
        </>
        )}
      </div>
      {editTransacao && (
        <TransactionForm
          isOpen={!!editTransacao}
          onClose={() => setEditTransacao(null)}
          transacao={editTransacao}
          isEdit={true}
          pacienteId={patient.id}
        />
      )}
      {editConsulta && (
        <ConsultaModal
          isOpen={!!editConsulta}
          onClose={() => setEditConsulta(null)}
          editingConsulta={editConsulta}
        />
      )}
      {editProntuario && (
        <ProntuarioModal
          isOpen={!!editProntuario}
          onClose={() => setEditProntuario(null)}
          prontuario={editProntuario}
          patient={patient}
        />
      )}
    </>
  );
};

export default PatientTimeline;
