import React, { useEffect, useMemo, useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  AlertTriangle,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileSignature,
  Loader2,
  Plus,
  Sparkles,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useDentistas } from '@/hooks/useDentistas';
import { useConfiguracoesContrato } from '@/hooks/useConfiguracoesContrato';
import { useProcedimentos } from '@/hooks/useProcedimentos';
import PreenchimentoClinicoInteligentePanel, {
  type CampoAplicadoInteligente,
} from '@/components/documentos-clinicos/PreenchimentoClinicoInteligentePanel';
import {
  agruparPorPlanosDeTratamento,
  calcularProgressoProcedimento,
} from '@/utils/integracaoClinicaEngine';
import { dataParaIsoMaceio, hojeIsoMaceio } from '@/utils/dateMaceio';

/**
 * Mescla notas rápidas do Modo Atendimento em um campo de evolução/intercorrência
 * sem sobrescrever conteúdo existente e sem duplicar o texto caso já esteja presente.
 */
export function mesclarNotasSemDuplicar(textoAtual: string, notasNovas?: string | null): string {
  const atual = String(textoAtual || '').trim();
  const novas = String(notasNovas || '').trim();
  if (!novas) return textoAtual || '';
  if (!atual) return novas;

  const normalizar = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .toLowerCase()
      .trim();

  const atualNorm = normalizar(atual);
  const novasNorm = normalizar(novas);
  if (atualNorm.includes(novasNorm)) {
    return atual;
  }
  if (novasNorm.includes(atualNorm)) {
    return novas;
  }
  return `${atual}\n\n${novas}`;
}
import type { CampoVariavelModelo } from '@/utils/centralDocumentosClinicosEngine';
import type { ProcedimentoTratamento, SessaoTratamento } from '@/types/tratamento';
import type { Consulta, Paciente, Prontuario } from '@/types/shared';

export interface DadosCienciaPosAtendimento {
  prontuario: Prontuario;
  sessaoPrincipal?: SessaoTratamento | null;
  sessoesCriadas?: SessaoTratamento[];
  sessoesIds?: string[];
  atendimentoGrupoId?: string | null;
  procedimentosRealizados: Array<{ id: string; nome: string; dataRealizacao: string; origem: string }>;
  valoresPrePreenchidos: Record<string, string>;
  orcamentoId?: string | null;
  tratamentoProcedimentoId?: string | null;
  etapaId?: string | null;
  modalidadeCiencia: 'individual_etapa' | 'consolidada_sessao';
}

interface RegistrarAtendimentoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: Paciente;
  consultaVinculada?: Consulta | null;
  procedimentoPreSelecionado?: ProcedimentoTratamento | null;
  procedimentosPreSelecionadosIds?: string[];
  etapaPreSelecionadaId?: string | null;
  atendimentoGrupoIdInicial?: string | null;
  notasRapidasIniciais?: string;
  intercorrenciasIniciais?: string;
  onAtendimentoSalvo?: (resultado: DadosCienciaPosAtendimento) => void;
  onAbrirCienciaSessao?: (dados: DadosCienciaPosAtendimento) => void;
  onAbrirOrientacoesPos?: (dados: DadosCienciaPosAtendimento) => void;
  onAbrirCentralDocumentos?: (dados: DadosCienciaPosAtendimento) => void;
  onAbrirOrcamentoComplementar?: (nomesExtras: string[]) => void;
  onAgendarProximaSessao?: (sugestao?: string) => void;
}

interface SelecaoProcedimentoPlano {
  selecionado: boolean;
  etapasIds: string[];
  quantidadeRealizada: string;
  elementosTexto: string;
  marcarConcluido: boolean;
}

interface ProcedimentoExtraItem {
  uid: string;
  nome: string;
  elementosTexto: string;
  justificativa: string;
  marcarConcluido: boolean;
}

const CAMPOS_ATENDIMENTO_INTELIGENTE: CampoVariavelModelo[] = [
  { chave: 'procedimentos_realizados', label: 'Procedimentos realizados', tipo: 'textarea' },
  { chave: 'regiao_tratada', label: 'Região / elementos dentários', tipo: 'text' },
  { chave: 'avaliacao_clinica', label: 'Evolução e avaliação clínica', tipo: 'textarea' },
  { chave: 'diagnostico', label: 'Diagnóstico', tipo: 'text' },
  { chave: 'tecnicas_materiais', label: 'Técnicas e materiais', tipo: 'textarea' },
  { chave: 'anestesia', label: 'Anestesia', tipo: 'text' },
  { chave: 'intercorrencias', label: 'Intercorrências', tipo: 'textarea' },
  { chave: 'condutas', label: 'Condutas', tipo: 'textarea' },
  { chave: 'orientacoes_pos', label: 'Orientações fornecidas', tipo: 'textarea' },
  { chave: 'proximo_atendimento', label: 'Próximo atendimento', tipo: 'text' },
];

const parseElementos = (raw: string): string[] => {
  const tokens = String(raw || '')
    .split(/[,;|\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(tokens));
};

const formatarDataBr = (iso?: string): string => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

export const RegistrarAtendimentoModal: React.FC<RegistrarAtendimentoModalProps> = ({
  open,
  onOpenChange,
  patient,
  consultaVinculada,
  procedimentoPreSelecionado,
  procedimentosPreSelecionadosIds,
  etapaPreSelecionadaId,
  atendimentoGrupoIdInicial,
  notasRapidasIniciais,
  intercorrenciasIniciais,
  onAtendimentoSalvo,
  onAbrirCienciaSessao,
  onAbrirOrientacoesPos,
  onAbrirCentralDocumentos,
  onAbrirOrcamentoComplementar,
  onAgendarProximaSessao,
}) => {
  const { prontuarios, anamneses, addProntuario, updateConsulta } = useDentalSystem();
  const {
    procedimentos: procedimentosTratamento,
    criarProcedimentoClinico,
    registrarSessaoAtendimento,
  } = useTratamentos(open ? patient?.id : undefined);
  const { dentistas } = useDentistas();
  const { configContrato } = useConfiguracoesContrato() as any;
  const { procedimentos: catalogoProcedimentos } = useProcedimentos();

  const [dataAtendimento, setDataAtendimento] = useState(() => hojeIsoMaceio());
  const [profissionalNome, setProfissionalNome] = useState('');
  const [profissionalCro, setProfissionalCro] = useState('');
  const [evolucaoClinica, setEvolucaoClinica] = useState('');
  const [diagnosticoAtual, setDiagnosticoAtual] = useState('');
  const [elementosGlobais, setElementosGlobais] = useState('');
  const [regiaoTratada, setRegiaoTratada] = useState('');
  const [tecnicas, setTecnicas] = useState('');
  const [materiais, setMateriais] = useState('');
  const [anestesia, setAnestesia] = useState('');
  const [intercorrencias, setIntercorrencias] = useState('');
  const [condutas, setCondutas] = useState('');
  const [orientacoes, setOrientacoes] = useState('');
  const [proximosPassos, setProximosPassos] = useState('');
  const [proximoAtendimento, setProximoAtendimento] = useState('');
  const [atendimentoGrupoIdAtivo, setAtendimentoGrupoIdAtivo] = useState<string | null>(null);
  const [sessoesAcumuladasAtendimento, setSessoesAcumuladasAtendimento] = useState<
    Array<{ sessao: SessaoTratamento; procedimentoNome: string; elementos?: string[] }>
  >([]);
  const [rascunhoRestaurado, setRascunhoRestaurado] = useState(false);

  // Condições pré-existentes / lentes & restaurações (recolhível)
  const [possuiPreexistentes, setPossuiPreexistentes] = useState(false);
  const [tipoPreexistente, setTipoPreexistente] = useState('');
  const [dentesPreexistentes, setDentesPreexistentes] = useState('');
  const [condicoesAposRemocao, setCondicoesAposRemocao] = useState('');

  // Seleção de procedimentos do plano
  const [selecoesPlano, setSelecoesPlano] = useState<Record<string, SelecaoProcedimentoPlano>>({});
  // Procedimentos extras/não planejados (SEM cobrança financeira automática!)
  const [mostrarFormExtra, setMostrarFormExtra] = useState(false);
  const [extraNome, setExtraNome] = useState('');
  const [extraElementos, setExtraElementos] = useState('');
  const [extraJustificativa, setExtraJustificativa] = useState('');
  const [extras, setExtras] = useState<ProcedimentoExtraItem[]>([]);

  // Seções recolhíveis
  const [mostrarContextoAnterior, setMostrarContextoAnterior] = useState(false);
  const [mostrarComplementares, setMostrarComplementares] = useState(false);
  const [mostrarConcluidosPlano, setMostrarConcluidosPlano] = useState(false);
  const [atualizarStatusConsulta, setAtualizarStatusConsulta] = useState(true);

  const [salvando, setSalvando] = useState(false);
  const [posRegistro, setPosRegistro] = useState<DadosCienciaPosAtendimento | null>(null);

  const prontuariosPaciente = useMemo(
    () =>
      (prontuarios || [])
        .filter((p) => p.pacienteId === patient?.id)
        .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime()),
    [prontuarios, patient?.id]
  );

  const ultimaAnamnese = useMemo(() => {
    const lista = (anamneses || []).filter((a) => a.pacienteId === patient?.id);
    if (lista.length === 0) return null;
    return [...lista].sort(
      (a, b) => new Date(b.data || b.criadoEm).getTime() - new Date(a.data || a.criadoEm).getTime()
    )[0];
  }, [anamneses, patient?.id]);

  const ultimoProntuario = prontuariosPaciente[0] || null;

  const planosAgrupados = useMemo(
    () => agruparPorPlanosDeTratamento(procedimentosTratamento || []),
    [procedimentosTratamento]
  );

  // Separação por grupos objetivos de status (SEM valores/preços comerciais!)
  const gruposPlano = useMemo(() => {
    const ativos = (procedimentosTratamento || []).filter(
      (p) => p.status !== 'cancelado' && p.status !== 'pre_existente'
    );
    return {
      pendentes: ativos.filter((p) => p.status === 'nao_iniciado'),
      emAndamento: ativos.filter((p) => p.status === 'em_tratamento' || p.status === 'pausado'),
      parciais: ativos.filter((p) => p.status === 'parcialmente_realizado'),
      concluidos: ativos.filter((p) => p.status === 'concluido'),
      suspensos: ativos.filter((p) => p.status === 'suspenso'),
    };
  }, [procedimentosTratamento]);

  // Inicialização limpa ao abrir
  useEffect(() => {
    if (!open) return;

    const dentistaAtivo = dentistas.find((d) => d.ativo);
    const nomeProf =
      consultaVinculada?.dentista ||
      configContrato?.dentistaResponsavelContrato ||
      dentistaAtivo?.nome ||
      'Dra. Rosângela Santos Pereira';
    const croProf =
      configContrato?.croResponsavelContrato || dentistaAtivo?.cro || 'CRO-AL 06267';

    const dataBase = consultaVinculada?.data
      ? dataParaIsoMaceio(consultaVinculada.data)
      : hojeIsoMaceio();

    setDataAtendimento(dataBase);
    setProfissionalNome(nomeProf);
    setProfissionalCro(croProf);
    setEvolucaoClinica((prev) => mesclarNotasSemDuplicar(prev, notasRapidasIniciais));
    setDiagnosticoAtual('');
    setElementosGlobais('');
    setRegiaoTratada('');
    setTecnicas('');
    setMateriais('');
    setAnestesia('');
    setIntercorrencias((prev) => mesclarNotasSemDuplicar(prev, intercorrenciasIniciais));
    setCondutas('');
    setOrientacoes('');
    setProximosPassos('');
    setProximoAtendimento('');
    setAtendimentoGrupoIdAtivo(atendimentoGrupoIdInicial || null);
    setSessoesAcumuladasAtendimento([]);
    setRascunhoRestaurado(false);
    setPossuiPreexistentes(false);
    setTipoPreexistente('');
    setDentesPreexistentes('');
    setCondicoesAposRemocao('');
    setMostrarFormExtra(false);
    setExtraNome('');
    setExtraElementos('');
    setExtraJustificativa('');
    setExtras([]);
    setMostrarContextoAnterior(false);
    setMostrarComplementares(false);
    setMostrarConcluidosPlano(false);
    setAtualizarStatusConsulta(Boolean(consultaVinculada));
    setPosRegistro(null);

    const selecoesIniciais: Record<string, SelecaoProcedimentoPlano> = {};
    const idsExtrasPre = Array.isArray(procedimentosPreSelecionadosIds)
      ? procedimentosPreSelecionadosIds.filter(Boolean)
      : [];
    const targetProcId =
      procedimentoPreSelecionado?.id || consultaVinculada?.tratamentoProcedimentoId || null;
    const targetEtapaId = etapaPreSelecionadaId || consultaVinculada?.etapaId || null;

    const todosIdsPre = Array.from(new Set([...(targetProcId ? [targetProcId] : []), ...idsExtrasPre]));
    for (const pid of todosIdsPre) {
      const obj =
        (pid === procedimentoPreSelecionado?.id ? procedimentoPreSelecionado : null) ||
        (procedimentosTratamento || []).find((p) => p.id === pid);
      selecoesIniciais[pid] = {
        selecionado: true,
        etapasIds: pid === targetProcId && targetEtapaId ? [targetEtapaId] : [],
        quantidadeRealizada: '1',
        elementosTexto: (obj?.elementos_dentarios || []).join(', '),
        marcarConcluido: false,
      };
    }
    setSelecoesPlano(selecoesIniciais);

    // Restaura rascunho salvo deste paciente se não veio de um procedimento pré-selecionado específico
    if (patient?.id && todosIdsPre.length === 0 && !atendimentoGrupoIdInicial) {
      try {
        const rawDraft = sessionStorage.getItem(`atendimento_rascunho_v450_${patient.id}`);
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft);
          if (parsed?.dataAtendimento) setDataAtendimento(parsed.dataAtendimento);
          if (parsed?.evolucaoClinica) setEvolucaoClinica(parsed.evolucaoClinica);
          if (parsed?.orientacoes) setOrientacoes(parsed.orientacoes);
          if (parsed?.proximosPassos) setProximosPassos(parsed.proximosPassos);
          if (parsed?.proximoAtendimento) setProximoAtendimento(parsed.proximoAtendimento);
          if (parsed?.selecoesPlano) setSelecoesPlano(parsed.selecoesPlano);
          if (Array.isArray(parsed?.extras)) setExtras(parsed.extras);
          setRascunhoRestaurado(true);
        }
      } catch (_) {}
    }
  }, [
    open,
    patient?.id,
    consultaVinculada?.id,
    procedimentoPreSelecionado?.id,
    etapaPreSelecionadaId,
    atendimentoGrupoIdInicial,
    dentistas,
    configContrato,
  ]);

  const handleSalvarRascunho = () => {
    if (!patient?.id) return;
    try {
      sessionStorage.setItem(
        `atendimento_rascunho_v450_${patient.id}`,
        JSON.stringify({
          dataAtendimento,
          evolucaoClinica,
          orientacoes,
          proximosPassos,
          proximoAtendimento,
          selecoesPlano,
          extras,
          salvoEm: new Date().toISOString(),
        })
      );
      toast.success('Rascunho de atendimento salvo! Você pode continuar mais tarde sem perder os dados.');
      onOpenChange(false);
    } catch (_) {
      toast.error('Não foi possível salvar o rascunho localmente.');
    }
  };

  const toggleProcedimentoPlano = (proc: ProcedimentoTratamento) => {
    setSelecoesPlano((prev) => {
      const atual = prev[proc.id];
      if (atual?.selecionado) {
        const next = { ...prev };
        delete next[proc.id];
        return next;
      }
      const etapaSugerida =
        (proc.etapas || []).find((e) => e.status === 'em_andamento' || e.status === 'pendente')?.id;
      return {
        ...prev,
        [proc.id]: {
          selecionado: true,
          etapasIds: etapaSugerida ? [etapaSugerida] : [],
          quantidadeRealizada: proc.quantidade > 1 ? '1' : String(proc.quantidade || 1),
          elementosTexto: (proc.elementos_dentarios || []).join(', '),
          marcarConcluido: false,
        },
      };
    });
  };

  const toggleEtapaProcedimento = (procId: string, etapaId: string) => {
    setSelecoesPlano((prev) => {
      const atual = prev[procId];
      if (!atual) return prev;
      const existe = atual.etapasIds.includes(etapaId);
      return {
        ...prev,
        [procId]: {
          ...atual,
          etapasIds: existe
            ? atual.etapasIds.filter((id) => id !== etapaId)
            : [...atual.etapasIds, etapaId],
        },
      };
    });
  };

  const atualizarCampoSelecao = (
    procId: string,
    patch: Partial<SelecaoProcedimentoPlano>
  ) => {
    setSelecoesPlano((prev) => {
      const atual = prev[procId];
      if (!atual) return prev;
      return {
        ...prev,
        [procId]: { ...atual, ...patch },
      };
    });
  };

  const adicionarExtra = () => {
    const nome = extraNome.trim();
    if (!nome) {
      toast.error('Informe o nome do procedimento adicional realizado.');
      return;
    }
    setExtras((prev) => [
      ...prev,
      {
        uid: `ext_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        nome,
        elementosTexto: extraElementos.trim(),
        justificativa: extraJustificativa.trim(),
        marcarConcluido: false,
      },
    ]);
    setExtraNome('');
    setExtraElementos('');
    setExtraJustificativa('');
    setMostrarFormExtra(false);
  };

  // Valores atuais para detecção complementar no Preenchimento Inteligente
  const valoresAtuaisInteligente = useMemo(
    () => ({
      avaliacao_clinica: evolucaoClinica,
      diagnostico: diagnosticoAtual,
      regiao_tratada: [regiaoTratada, elementosGlobais].filter(Boolean).join(' • '),
      tecnicas_materiais: [tecnicas, materiais].filter(Boolean).join(' • '),
      anestesia,
      intercorrencias,
      condutas,
      orientacoes_pos: orientacoes,
      proximo_atendimento: proximoAtendimento,
    }),
    [
      evolucaoClinica,
      diagnosticoAtual,
      regiaoTratada,
      elementosGlobais,
      tecnicas,
      materiais,
      anestesia,
      intercorrencias,
      condutas,
      orientacoes,
      proximoAtendimento,
    ]
  );

  const handleAplicarInteligente = (campos: CampoAplicadoInteligente[]) => {
    let abriuComplementar = false;

    for (const c of campos) {
      const val = c.valor.trim();
      if (!val) continue;

      switch (c.chave) {
        case 'avaliacao_clinica':
          setEvolucaoClinica((prev) => (prev.trim() ? `${prev.trim()}\n${val}` : val));
          break;
        case 'diagnostico':
          setDiagnosticoAtual(val);
          abriuComplementar = true;
          break;
        case 'regiao_tratada': {
          const dentesEncontrados = val.match(/\b(1[1-8]|2[1-8]|3[1-8]|4[1-8]|5[1-5]|6[1-5]|7[1-5]|8[1-5])\b/g);
          if (dentesEncontrados && dentesEncontrados.length > 0) {
            setElementosGlobais(Array.from(new Set(dentesEncontrados)).join(', '));
          }
          setRegiaoTratada(val);
          break;
        }
        case 'tecnicas_materiais':
          setTecnicas((prev) => (prev.trim() ? `${prev.trim()}; ${val}` : val));
          abriuComplementar = true;
          break;
        case 'anestesia':
          setAnestesia(val);
          abriuComplementar = true;
          break;
        case 'intercorrencias':
          setIntercorrencias(val);
          abriuComplementar = true;
          break;
        case 'condutas':
          setCondutas(val);
          abriuComplementar = true;
          break;
        case 'orientacoes_pos':
          setOrientacoes(val);
          break;
        case 'proximo_atendimento':
          setProximoAtendimento(val);
          break;
        case 'procedimentos_realizados': {
          // Tenta associar automaticamente com procedimentos do plano de tratamento ativo
          const normVal = val.toLowerCase();
          let marcouAlgumDoPlano = false;
          for (const proc of procedimentosTratamento || []) {
            if (proc.status === 'cancelado' || proc.status === 'pre_existente') continue;
            const palavras = proc.procedimento_nome
              .toLowerCase()
              .split(/\s+/)
              .filter((w) => w.length >= 4);
            if (palavras.some((w) => normVal.includes(w))) {
              setSelecoesPlano((prev) => {
                if (prev[proc.id]?.selecionado) return prev;
                return {
                  ...prev,
                  [proc.id]: {
                    selecionado: true,
                    etapasIds: [],
                    quantidadeRealizada: '1',
                    elementosTexto: (proc.elementos_dentarios || []).join(', '),
                    marcarConcluido: false,
                  },
                };
              });
              marcouAlgumDoPlano = true;
            }
          }
          if (!marcouAlgumDoPlano) {
            setEvolucaoClinica((prev) =>
              prev.trim().includes(val) ? prev : prev.trim() ? `${prev.trim()}\nProcedimentos: ${val}` : val
            );
          }
          break;
        }
        default:
          break;
      }
    }

    if (abriuComplementar) {
      setMostrarComplementares(true);
    }
    toast.success(`${campos.length} informação(ões) aplicada(s) ao atendimento para sua revisão.`);
  };

  const procedimentosSelecionadosLista = useMemo(() => {
    return (procedimentosTratamento || []).filter((p) => selecoesPlano[p.id]?.selecionado);
  }, [procedimentosTratamento, selecoesPlano]);

  const handleSalvarAtendimento = async () => {
    const temProcedimentos = procedimentosSelecionadosLista.length > 0 || extras.length > 0;
    if (!temProcedimentos && !evolucaoClinica.trim()) {
      toast.error('Selecione ao menos um procedimento realizado ou registre a evolução clínica do atendimento.');
      return;
    }

    setSalvando(true);
    try {
      const nomesRealizados: string[] = [];
      const etapasExecutadasResumo: Array<Record<string, any>> = [];
      const elementosCombinados = new Set<string>(parseElementos(elementosGlobais));

      for (const proc of procedimentosSelecionadosLista) {
        const sel = selecoesPlano[proc.id];
        nomesRealizados.push(proc.procedimento_nome);
        parseElementos(sel?.elementosTexto || '').forEach((el) => elementosCombinados.add(el));
        for (const eid of sel?.etapasIds || []) {
          const et = (proc.etapas || []).find((x) => x.id === eid);
          if (et) {
            etapasExecutadasResumo.push({
              procedimentoId: proc.id,
              procedimentoNome: proc.procedimento_nome,
              etapaId: et.id,
              etapaNome: et.titulo,
            });
          }
        }
      }

      for (const ext of extras) {
        nomesRealizados.push(ext.nome);
        parseElementos(ext.elementosTexto).forEach((el) => elementosCombinados.add(el));
      }

      const orcamentoPrincipalId =
        procedimentosSelecionadosLista.find((p) => p.orcamento_id)?.orcamento_id ||
        consultaVinculada?.orcamentoId ||
        undefined;

      const queixaResumo =
        nomesRealizados.length > 0
          ? `Atendimento: ${nomesRealizados.join(', ')}`
          : ultimoProntuario?.queixaPrincipal || 'Evolução clínica de atendimento';

      const [ano, mes, dia] = dataAtendimento.split('-').map(Number);
      const dataLocal = new Date(ano, (mes || 1) - 1, dia || 1, 12, 0, 0);

      // 1. Cria o Prontuário / Evolução Clínica estruturada (NUNCA bloqueia por falta de assinatura!)
      const prontuarioSalvo = await addProntuario({
        pacienteId: patient.id,
        consultaId: consultaVinculada?.id,
        orcamentoId: orcamentoPrincipalId,
        data: dataLocal,
        queixaPrincipal: queixaResumo,
        historiaDoenca: evolucaoClinica.trim() || `Atendimento realizado em ${formatarDataBr(dataAtendimento)}.`,
        exameClinico: [
          regiaoTratada.trim() ? `Região: ${regiaoTratada.trim()}` : '',
          elementosCombinados.size > 0 ? `Elementos: ${Array.from(elementosCombinados).join(', ')}` : '',
          tecnicas.trim() ? `Técnicas: ${tecnicas.trim()}` : '',
          materiais.trim() ? `Materiais: ${materiais.trim()}` : '',
          anestesia.trim() ? `Anestesia: ${anestesia.trim()}` : '',
        ]
          .filter(Boolean)
          .join(' | '),
        diagnostico: diagnosticoAtual.trim() || ultimoProntuario?.diagnostico || undefined,
        planoTratamento:
          planosAgrupados.length > 0
            ? planosAgrupados.map((pl) => pl.titulo).join(' • ')
            : undefined,
        procedimentosRealizados: nomesRealizados,
        observacoes: [
          intercorrencias.trim() ? `Intercorrências: ${intercorrencias.trim()}` : '',
          condutas.trim() ? `Condutas: ${condutas.trim()}` : '',
          orientacoes.trim() ? `Orientações: ${orientacoes.trim()}` : '',
          proximoAtendimento.trim() ? `Próximo atendimento: ${proximoAtendimento.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n') || undefined,
        profissionalNome: profissionalNome.trim() || undefined,
        profissionalCro: profissionalCro.trim() || undefined,
        elementosDentarios: Array.from(elementosCombinados),
        regiao: regiaoTratada.trim() || undefined,
        tecnicas: tecnicas.trim() || undefined,
        materiais: materiais.trim() || undefined,
        anestesia: anestesia.trim() || undefined,
        intercorrencias: intercorrencias.trim() || undefined,
        condutas: condutas.trim() || undefined,
        orientacoes: orientacoes.trim() || undefined,
        proximoAtendimento: proximoAtendimento.trim() || undefined,
        etapasExecutadas: etapasExecutadasResumo,
        restauracoesPreexistentes: possuiPreexistentes
          ? {
              possuiPreexistentes: true,
              tipoRestauracao: tipoPreexistente.trim() || undefined,
              dentesEnvolvidos: dentesPreexistentes.trim() || undefined,
              condicoesAposRemocao: condicoesAposRemocao.trim() || undefined,
            }
          : undefined,
      });

      // 2. Registra sessões clínicas vinculadas a cada procedimento do plano selecionado
      const grupoIdEfetivo =
        atendimentoGrupoIdAtivo ||
        (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      setAtendimentoGrupoIdAtivo(grupoIdEfetivo);

      const sessoesCriadas: SessaoTratamento[] = [];
      const detalhesNovasSessoes: Array<{ sessao: SessaoTratamento; procedimentoNome: string; elementos?: string[] }> = [];
      const profNomeEfetivo = profissionalNome.trim() || 'Dra. Rosângela Santos Pereira';
      const horaAtual = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

      for (const proc of procedimentosSelecionadosLista) {
        const sel = selecoesPlano[proc.id];
        const qtdSessao = Math.max(0, Number(sel?.quantidadeRealizada || 1));
        const etapasExec = (sel?.etapasIds || []).map((eid) => {
          const et = (proc.etapas || []).find((x) => x.id === eid);
          return {
            etapa_id: eid,
            titulo: et?.titulo || 'Etapa',
            status_apos: sel?.marcarConcluido ? 'concluida' : 'em_andamento',
          };
        });

        const elemsProc = parseElementos(sel?.elementosTexto || '');
        const sessao = await registrarSessaoAtendimento({
          tratamento_procedimento_id: proc.id,
          prontuario_id: prontuarioSalvo.id,
          atendimento_grupo_id: grupoIdEfetivo,
          consulta_id: consultaVinculada?.id || null,
          etapa_id: sel?.etapasIds?.[0] || null,
          etapas_executadas: etapasExec,
          nome_objetivo: `Atendimento: ${proc.procedimento_nome}`,
          data_realizada: dataAtendimento,
          hora_realizada: horaAtual,
          profissional_nome: profNomeEfetivo,
          profissional_cro: profissionalCro.trim() || null,
          quantidade_realizada: qtdSessao,
          elementos_dentarios: elemsProc,
          regiao: regiaoTratada.trim() || null,
          tecnicas: tecnicas.trim() || null,
          materiais: materiais.trim() || null,
          anestesia: anestesia.trim() || null,
          evolucao_clinica: evolucaoClinica.trim() || null,
          intercorrencias: intercorrencias.trim() || null,
          condutas: condutas.trim() || null,
          orientacoes_fornecidas: orientacoes.trim() || null,
          proximos_passos: proximosPassos.trim() || null,
          proximo_atendimento: proximoAtendimento.trim() || null,
          concluir_procedimento: Boolean(sel?.marcarConcluido),
        });
        sessoesCriadas.push(sessao);
        detalhesNovasSessoes.push({
          sessao,
          procedimentoNome: proc.procedimento_nome,
          elementos: elemsProc.length > 0 ? elemsProc : proc.elementos_dentarios,
        });
      }

      // 3. Para procedimentos extras/não planejados: cria registro clínico SEM valor / SEM cobrança financeira automática
      for (const ext of extras) {
        const elemsExt = parseElementos(ext.elementosTexto);
        const novoProc = await criarProcedimentoClinico({
          procedimento_nome: ext.nome,
          origem_clinica: 'adicional_atendimento',
          tipo_valor: 'gratuito',
          valor_aprovado: 0,
          elementos_dentarios: elemsExt,
          regiao: regiaoTratada.trim() || null,
          status: ext.marcarConcluido ? 'concluido' : 'em_tratamento',
          profissional_responsavel_nome: profNomeEfetivo,
          observacoes: ext.justificativa
            ? `Procedimento sem cobrança realizado em atendimento (${formatarDataBr(dataAtendimento)}). Justificativa: ${ext.justificativa}`
            : `Procedimento sem cobrança realizado em atendimento (${formatarDataBr(dataAtendimento)}).`,
        });
        const sessaoExtra = await registrarSessaoAtendimento({
          tratamento_procedimento_id: novoProc.id,
          prontuario_id: prontuarioSalvo.id,
          atendimento_grupo_id: grupoIdEfetivo,
          consulta_id: consultaVinculada?.id || null,
          nome_objetivo: `Procedimento sem cobrança: ${ext.nome}`,
          data_realizada: dataAtendimento,
          hora_realizada: horaAtual,
          profissional_nome: profNomeEfetivo,
          profissional_cro: profissionalCro.trim() || null,
          quantidade_realizada: 1,
          elementos_dentarios: elemsExt,
          regiao: regiaoTratada.trim() || null,
          evolucao_clinica: evolucaoClinica.trim() || null,
          orientacoes_fornecidas: orientacoes.trim() || null,
          proximos_passos: proximosPassos.trim() || null,
          concluir_procedimento: ext.marcarConcluido,
        });
        sessoesCriadas.push(sessaoExtra);
        detalhesNovasSessoes.push({
          sessao: sessaoExtra,
          procedimentoNome: ext.nome,
          elementos: elemsExt,
        });
      }

      const todasDetalhesAtendimento = [...sessoesAcumuladasAtendimento, ...detalhesNovasSessoes];
      setSessoesAcumuladasAtendimento(todasDetalhesAtendimento);

      // Limpa rascunho local após persistência oficial bem-sucedida
      if (patient?.id) {
        try {
          sessionStorage.removeItem(`atendimento_rascunho_v450_${patient.id}`);
        } catch (_) {}
      }

      // 4. Atualiza consulta vinculada para "realizado" se marcado
      if (consultaVinculada?.id && atualizarStatusConsulta && consultaVinculada.status !== 'realizado') {
        try {
          await updateConsulta(consultaVinculada.id, { status: 'realizado' });
        } catch (err) {
          console.warn('Não foi possível atualizar status da consulta vinculada:', err);
        }
      }

      const todasSessoesIds = Array.from(
        new Set(todasDetalhesAtendimento.map((d) => d.sessao.id).filter(Boolean))
      );
      const linhasMod28 =
        todasDetalhesAtendimento.length > 0
          ? todasDetalhesAtendimento.map(
              (d) =>
                `• ${d.procedimentoNome} — Sessão ${d.sessao.numero_sessao}${
                  d.elementos && d.elementos.length > 0 ? ` (Elementos: ${d.elementos.join(', ')})` : ''
                }`
            )
          : nomesRealizados.map((n) => `• ${n}`);

      const dadosCiencia: DadosCienciaPosAtendimento = {
        prontuario: prontuarioSalvo,
        sessaoPrincipal: todasDetalhesAtendimento[0]?.sessao || sessoesCriadas[0] || null,
        sessoesCriadas: todasDetalhesAtendimento.map((d) => d.sessao),
        sessoesIds: todasSessoesIds,
        atendimentoGrupoId: grupoIdEfetivo,
        procedimentosRealizados:
          todasDetalhesAtendimento.length > 0
            ? todasDetalhesAtendimento.map((d) => ({
                id: d.sessao.id,
                nome: `${d.procedimentoNome} — Sessão ${d.sessao.numero_sessao}`,
                dataRealizacao: dataAtendimento,
                origem: 'tratamento',
              }))
            : nomesRealizados.map((nome, idx) => ({
                id: `atend_${prontuarioSalvo.id}_${idx}`,
                nome,
                dataRealizacao: dataAtendimento,
                origem: 'prontuario',
              })),
        orcamentoId: orcamentoPrincipalId || null,
        tratamentoProcedimentoId: procedimentosSelecionadosLista[0]?.id || null,
        etapaId:
          todasDetalhesAtendimento.length === 1 &&
          procedimentosSelecionadosLista.length === 1 &&
          selecoesPlano[procedimentosSelecionadosLista[0].id]?.etapasIds?.length === 1
            ? selecoesPlano[procedimentosSelecionadosLista[0].id].etapasIds[0]
            : null,
        modalidadeCiencia:
          todasDetalhesAtendimento.length === 1 &&
          procedimentosSelecionadosLista.length === 1 &&
          selecoesPlano[procedimentosSelecionadosLista[0].id]?.etapasIds?.length === 1
            ? 'individual_etapa'
            : 'consolidada_sessao',
        valoresPrePreenchidos: {
          modalidade_atendimento:
            todasDetalhesAtendimento.length > 1
              ? `Registro unificado de atendimento (${todasDetalhesAtendimento.length} procedimentos/sessões)`
              : 'Registro de atendimento e ciência dos procedimentos realizados',
          procedimentos_realizados: linhasMod28.join('\n'),
          etapas_executadas:
            etapasExecutadasResumo.length > 0
              ? etapasExecutadasResumo.map((e) => `${e.procedimentoNome} (${e.etapaNome})`).join('; ')
              : todasDetalhesAtendimento.map((d) => `${d.procedimentoNome} — Sessão ${d.sessao.numero_sessao}`).join('; '),
          etapas_realizadas:
            etapasExecutadasResumo.length > 0
              ? etapasExecutadasResumo.map((e) => `${e.procedimentoNome} (${e.etapaNome})`).join('; ')
              : 'Atendimento clínico registrado na sessão',
          regiao_tratada:
            [
              regiaoTratada.trim(),
              elementosCombinados.size > 0
                ? `Elementos ${Array.from(elementosCombinados).join(', ')}`
                : '',
            ]
              .filter(Boolean)
              .join(' — ') || 'Conforme plano clínico',
          informacoes_atendimento:
            [
              evolucaoClinica.trim() || `Atendimento realizado conforme planejamento clínico em ${formatarDataBr(dataAtendimento)}.`,
              proximosPassos.trim() ? `Próximos passos: ${proximosPassos.trim()}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
          evolucao_resumida:
            evolucaoClinica.trim() ||
            `Atendimento realizado conforme planejamento clínico em ${formatarDataBr(dataAtendimento)}.`,
          avaliacao_clinica: evolucaoClinica.trim(),
          tecnicas_materiais: [tecnicas.trim(), materiais.trim()].filter(Boolean).join(' • '),
          intercorrencias: intercorrencias.trim() || 'Sem intercorrências relatadas.',
          orientacoes_fornecidas:
            orientacoes.trim() || 'Orientações clínicas verbais e cuidados pós-atendimento repassados.',
          orientacoes_pos: orientacoes.trim(),
          data_retorno: proximoAtendimento.trim() || 'A definir conforme evolução clínica.',
          proximo_atendimento: proximoAtendimento.trim() || 'A definir conforme evolução clínica.',
        },
      };

      setPosRegistro(dadosCiencia);
      onAtendimentoSalvo?.(dadosCiencia);
    } catch (err: any) {
      console.error('Erro ao registrar atendimento:', err);
      toast.error(err?.message || 'Não foi possível salvar o atendimento.');
    } finally {
      setSalvando(false);
    }
  };

  const renderCardProcedimentoPlano = (proc: ProcedimentoTratamento) => {
    const sel = selecoesPlano[proc.id];
    const marcado = Boolean(sel?.selecionado);
    const prog = calcularProgressoProcedimento(proc);

    return (
      <div
        key={proc.id}
        className={`rounded-xl border p-3 transition-colors ${
          marcado
            ? 'border-emerald-500/50 bg-emerald-500/5'
            : 'border-border bg-card hover:border-border/80'
        }`}
        data-testid={`atendimento-proc-plano-${proc.id}`}
      >
        <div className="flex items-start gap-2.5">
          <Checkbox
            id={`proc-sel-${proc.id}`}
            checked={marcado}
            onCheckedChange={() => toggleProcedimentoPlano(proc)}
            className="mt-0.5"
          />
          <div className="flex-1 min-w-0">
            <label
              htmlFor={`proc-sel-${proc.id}`}
              className="text-sm font-medium cursor-pointer flex flex-wrap items-center gap-1.5"
            >
              <span>{proc.procedimento_nome}</span>
              <Badge variant="outline" className="text-[10px]">
                {prog.resumoTexto}
              </Badge>
              {proc.elementos_dentarios && proc.elementos_dentarios.length > 0 && (
                <Badge variant="secondary" className="text-[10px]">
                  Dentes {proc.elementos_dentarios.join(', ')}
                </Badge>
              )}
            </label>
            {proc.plano_titulo && (
              <p className="text-[11px] text-muted-foreground mt-0.5">{proc.plano_titulo}</p>
            )}

            {marcado && sel && (
              <div className="mt-2.5 pt-2.5 border-t border-border/60 space-y-2.5">
                {proc.etapas && proc.etapas.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Etapas executadas nesta sessão (permite múltiplas sessões por etapa):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {proc.etapas.map((et) => {
                        const ativa = sel.etapasIds.includes(et.id);
                        return (
                          <button
                            key={et.id}
                            type="button"
                            onClick={() => toggleEtapaProcedimento(proc.id, et.id)}
                            className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                              ativa
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-background text-foreground border-border hover:bg-muted'
                            }`}
                          >
                            {et.ordem}. {et.titulo}
                            {(et.sessoes_ids || []).length > 0 ? ` (${(et.sessoes_ids || []).length}s)` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {proc.quantidade > 1 && (
                    <div>
                      <Label className="text-[11px]">
                        Quantidade realizada nesta sessão (restam {Math.max(0, proc.quantidade - (proc.quantidade_realizada || 0))})
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        max={proc.quantidade}
                        value={sel.quantidadeRealizada}
                        onChange={(e) =>
                          atualizarCampoSelecao(proc.id, { quantidadeRealizada: e.target.value })
                        }
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                  )}
                  <div>
                    <Label className="text-[11px]">Elementos dentários / região desta sessão</Label>
                    <Input
                      value={sel.elementosTexto}
                      onChange={(e) =>
                        atualizarCampoSelecao(proc.id, { elementosTexto: e.target.value })
                      }
                      placeholder="Ex: 11, 21 ou arcada superior"
                      className="h-8 text-xs mt-1"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <Checkbox
                    checked={sel.marcarConcluido}
                    onCheckedChange={(chk) =>
                      atualizarCampoSelecao(proc.id, { marcarConcluido: Boolean(chk) })
                    }
                  />
                  <span>
                    Confirmar conclusão clínica deste procedimento agora (se desmarcado, permanece em andamento/parcial)
                  </span>
                </label>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full max-w-full sm:w-[96vw] sm:max-w-[96vw] lg:w-[86vw] lg:max-w-[1160px] h-[100dvh] max-h-[100dvh] p-0 gap-0 border-l border-border/80 bg-background flex flex-col overflow-hidden"
        data-testid="modal-registrar-atendimento"
      >
        <div className="px-4 sm:px-6 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3 border-b border-border/80 bg-card shrink-0">
          <SheetHeader className="text-left pr-10 space-y-0.5">
            <SheetTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
              <Stethoscope className="h-5 w-5 text-emerald-600 shrink-0" />
              <span>
                {posRegistro ? 'Atendimento registrado com sucesso' : 'Registrar Sessão / Atendimento Unificado'}
              </span>
            </SheetTitle>
            <SheetDescription className="text-xs sm:text-sm">
              {patient?.nome} • {profissionalNome || 'Profissional responsável'}
              {profissionalCro ? ` (${profissionalCro})` : ''}
              {consultaVinculada ? ` • Consulta ${consultaVinculada.hora || ''}` : ''}
              {sessoesAcumuladasAtendimento.length > 0 && !posRegistro
                ? ` • ${sessoesAcumuladasAtendimento.length} sessão(ões) já incluída(s) neste atendimento`
                : ''}
            </SheetDescription>
          </SheetHeader>
          {rascunhoRestaurado && !posRegistro && (
            <div className="mt-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-[11px] text-blue-800 dark:text-blue-200 flex items-center justify-between gap-2">
              <span>Rascunho de atendimento restaurado automaticamente.</span>
              <button
                type="button"
                onClick={() => {
                  if (patient?.id) sessionStorage.removeItem(`atendimento_rascunho_v450_${patient.id}`);
                  setRascunhoRestaurado(false);
                }}
                className="min-h-0 underline font-semibold"
              >
                Descartar aviso
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-6 py-4">

        {posRegistro ? (
          <div className="space-y-4 py-2" data-testid="tela-pos-registro-atendimento">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span>Prontuário e progresso clínico salvos com segurança</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Os dados deste atendimento já foram integrados à Ficha Clínica, ao Prontuário e à
                Linha do Tempo do paciente — sem necessidade de redigitar nada. A assinatura de
                ciência é opcional e não bloqueia o registro clínico.
              </p>
              {posRegistro.procedimentosRealizados.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {posRegistro.procedimentosRealizados.map((p) => (
                    <Badge key={p.id} variant="secondary" className="text-xs">
                      {p.nome}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {onAbrirCienciaSessao && (
                <Button
                  type="button"
                  className="h-auto py-3 px-4 justify-start text-left bg-amber-600 hover:bg-amber-700 text-white"
                  onClick={() => {
                    onOpenChange(false);
                    onAbrirCienciaSessao(posRegistro);
                  }}
                  data-testid="btn-pos-atendimento-emitir-ciencia"
                >
                  <FileSignature className="h-4 w-4 mr-2.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold">
                      Emitir e assinar atendimento ({posRegistro.procedimentosRealizados.length}{' '}
                      {posRegistro.procedimentosRealizados.length === 1 ? 'item' : 'itens'})
                    </div>
                    <div className="text-[11px] opacity-90 font-normal">
                      Documento único MOD-28 — Assinar agora ou enviar link
                    </div>
                  </div>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                className="h-auto py-3 px-4 justify-start text-left border-emerald-500/40"
                onClick={() => {
                  setPosRegistro(null);
                  setSelecoesPlano({});
                  setExtras([]);
                  setEvolucaoClinica('');
                }}
                data-testid="btn-pos-atendimento-adicionar-outro"
              >
                <Plus className="h-4 w-4 mr-2.5 text-emerald-600 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Registrar outro procedimento neste atendimento</div>
                  <div className="text-[11px] text-muted-foreground font-normal">
                    Agrupa no mesmo documento de ciência (sem assinatura duplicada)
                  </div>
                </div>
              </Button>

              {onAbrirOrientacoesPos && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto py-3 px-4 justify-start text-left"
                  onClick={() => {
                    onOpenChange(false);
                    onAbrirOrientacoesPos(posRegistro);
                  }}
                  data-testid="btn-pos-atendimento-orientacoes"
                >
                  <ClipboardCheck className="h-4 w-4 mr-2.5 text-amber-600 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold">Gerar orientações pós-procedimento</div>
                    <div className="text-[11px] text-muted-foreground font-normal">
                      Já preenchido com o que foi realizado hoje
                    </div>
                  </div>
                </Button>
              )}

              {onAbrirCentralDocumentos && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto py-3 px-4 justify-start text-left"
                  onClick={() => {
                    onOpenChange(false);
                    onAbrirCentralDocumentos(posRegistro);
                  }}
                >
                  <BookOpen className="h-4 w-4 mr-2.5 text-blue-600 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold">Outros termos / Termo de Conclusão</div>
                    <div className="text-[11px] text-muted-foreground font-normal">
                      Abrir Central Clínica com contexto do atendimento
                    </div>
                  </div>
                </Button>
              )}

              {onAgendarProximaSessao && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto py-3 px-4 justify-start text-left"
                  onClick={() => {
                    onOpenChange(false);
                    onAgendarProximaSessao(proximoAtendimento || undefined);
                  }}
                >
                  <CalendarPlus className="h-4 w-4 mr-2.5 text-emerald-600 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold">Agendar próxima sessão / retorno</div>
                    <div className="text-[11px] text-muted-foreground font-normal">
                      {proximoAtendimento || 'Definir data da próxima etapa'}
                    </div>
                  </div>
                </Button>
              )}
            </div>

            {extras.length > 0 && onAbrirOrcamentoComplementar && (
              <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <p className="text-muted-foreground">
                  Você registrou <strong>{extras.length} procedimento(s) adicional(is)</strong> sem
                  cobrança automática. Deseja iniciar um orçamento complementar separado?
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    onAbrirOrcamentoComplementar(extras.map((e) => e.nome));
                  }}
                >
                  Criar orçamento complementar
                </Button>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t">
              <Button
                type="button"
                variant="secondary"
                onClick={() => onOpenChange(false)}
                data-testid="btn-pos-atendimento-concluir-sem-assinatura"
              >
                Concluir sem assinatura agora
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Cabeçalho compacto: Data efetiva + Profissional */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border bg-muted/20 p-3">
              <div>
                <Label className="text-xs">Data do atendimento</Label>
                <Input
                  type="date"
                  value={dataAtendimento}
                  onChange={(e) => setDataAtendimento(e.target.value)}
                  className="h-9 text-sm mt-1"
                  data-testid="input-atendimento-data"
                />
              </div>
              <div>
                <Label className="text-xs">Profissional responsável</Label>
                <Input
                  value={profissionalNome}
                  onChange={(e) => setProfissionalNome(e.target.value)}
                  className="h-9 text-sm mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">CRO</Label>
                <Input
                  value={profissionalCro}
                  onChange={(e) => setProfissionalCro(e.target.value)}
                  className="h-9 text-sm mt-1"
                />
              </div>
            </div>

            {/* Contexto clínico anterior recolhível (reaproveita sem obrigar redigitação!) */}
            {(ultimaAnamnese || ultimoProntuario) && (
              <div className="rounded-xl border border-border/80 bg-muted/15">
                <button
                  type="button"
                  onClick={() => setMostrarContextoAnterior((v) => !v)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-left hover:bg-muted/30 rounded-xl"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                    Contexto clínico já cadastrado (anamnese, alergias e último atendimento)
                  </span>
                  {mostrarContextoAnterior ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>
                {mostrarContextoAnterior && (
                  <div className="px-3.5 pb-3 pt-1 border-t border-border/50 text-xs space-y-1.5 text-muted-foreground">
                    {ultimaAnamnese?.alergias && (
                      <p className="text-amber-700 dark:text-amber-400 font-medium">
                        Alergias declaradas: {ultimaAnamnese.alergias}
                      </p>
                    )}
                    {ultimaAnamnese?.medicamentos && (
                      <p>Medicamentos em uso: {ultimaAnamnese.medicamentos}</p>
                    )}
                    {ultimaAnamnese?.queixaPrincipal && (
                      <p>Queixa da anamnese: {ultimaAnamnese.queixaPrincipal}</p>
                    )}
                    {ultimoProntuario && (
                      <p>
                        Último atendimento ({new Date(ultimoProntuario.data).toLocaleDateString('pt-BR')}):{' '}
                        {ultimoProntuario.queixaPrincipal}
                        {ultimoProntuario.diagnostico ? ` — Diag.: ${ultimoProntuario.diagnostico}` : ''}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 1. Procedimentos do Plano de Tratamento (SEM preços comerciais!) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-sm font-semibold">Procedimentos realizados neste atendimento</h4>
                  <p className="text-xs text-muted-foreground">
                    Selecione no plano de tratamento ativo (sem valores financeiros) ou adicione um procedimento extra.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => setMostrarFormExtra((v) => !v)}
                  data-testid="btn-atendimento-adicionar-extra"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Adicionar outro procedimento
                </Button>
              </div>

              {gruposPlano.emAndamento.length === 0 &&
              gruposPlano.parciais.length === 0 &&
              gruposPlano.pendentes.length === 0 &&
              gruposPlano.suspensos.length === 0 ? (
                <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                  Nenhum procedimento ativo no plano de tratamento deste paciente. Você pode
                  descrever livremente o atendimento abaixo ou clicar em{' '}
                  <strong>+ Adicionar outro procedimento</strong>.
                </div>
              ) : (
                <div className="space-y-3">
                  {gruposPlano.emAndamento.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                        Em andamento ({gruposPlano.emAndamento.length})
                      </span>
                      <div className="space-y-2">
                        {gruposPlano.emAndamento.map(renderCardProcedimentoPlano)}
                      </div>
                    </div>
                  )}

                  {gruposPlano.parciais.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                        Parcialmente realizados ({gruposPlano.parciais.length})
                      </span>
                      <div className="space-y-2">
                        {gruposPlano.parciais.map(renderCardProcedimentoPlano)}
                      </div>
                    </div>
                  )}

                  {gruposPlano.pendentes.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Pendentes ({gruposPlano.pendentes.length})
                      </span>
                      <div className="space-y-2">
                        {gruposPlano.pendentes.map(renderCardProcedimentoPlano)}
                      </div>
                    </div>
                  )}

                  {gruposPlano.concluidos.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setMostrarConcluidosPlano((v) => !v)}
                        className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                      >
                        {mostrarConcluidosPlano ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        Mostrar procedimentos já concluídos ({gruposPlano.concluidos.length}) — ex: manutenção/retoque
                      </button>
                      {mostrarConcluidosPlano && (
                        <div className="space-y-2 mt-2">
                          {gruposPlano.concluidos.map(renderCardProcedimentoPlano)}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Formulário secundário para procedimento adicional sem cobrança automática */}
              {mostrarFormExtra && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-3 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Procedimento adicional / não planejado (não gera cobrança financeira automática)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">Nome do procedimento</Label>
                      <Input
                        list="catalogo-procs-extra"
                        value={extraNome}
                        onChange={(e) => setExtraNome(e.target.value)}
                        placeholder="Ex: Ajuste oclusal, Profilaxia, Polimento..."
                        className="h-8 text-xs mt-1"
                        data-testid="input-extra-nome"
                      />
                      <datalist id="catalogo-procs-extra">
                        {(catalogoProcedimentos || [])
                          .filter((c) => c.ativo)
                          .map((c) => (
                            <option key={c.id} value={c.nome} />
                          ))}
                      </datalist>
                    </div>
                    <div>
                      <Label className="text-xs">Elementos dentários / região</Label>
                      <Input
                        value={extraElementos}
                        onChange={(e) => setExtraElementos(e.target.value)}
                        placeholder="Ex: 14, 15"
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Justificativa clínica (opcional)</Label>
                    <Input
                      value={extraJustificativa}
                      onChange={(e) => setExtraJustificativa(e.target.value)}
                      placeholder="Motivo clínico do procedimento adicional"
                      className="h-8 text-xs mt-1"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setMostrarFormExtra(false)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={adicionarExtra}
                      data-testid="btn-confirmar-extra"
                    >
                      Adicionar ao atendimento
                    </Button>
                  </div>
                </div>
              )}

              {extras.length > 0 && (
                <div className="space-y-1.5">
                  {extras.map((ext) => (
                    <div
                      key={ext.uid}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium">{ext.nome}</span>
                        <Badge variant="outline" className="ml-2 text-[10px]">
                          Adicional (sem cobrança)
                        </Badge>
                        {ext.elementosTexto && (
                          <span className="ml-2 text-muted-foreground">Dentes: {ext.elementosTexto}</span>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive shrink-0"
                        onClick={() => setExtras((prev) => prev.filter((x) => x.uid !== ext.uid))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Preenchimento Inteligente por Texto e Áudio (100% local, zero invenção) */}
            <PreenchimentoClinicoInteligentePanel
              grupoDocumento="acompanhamento_clinico"
              codigoCatalogo="MOD-28"
              camposModelo={CAMPOS_ATENDIMENTO_INTELIGENTE}
              usaDataRetorno={false}
              valoresAtuais={valoresAtuaisInteligente}
              dataProcedimentoAtualIso={dataAtendimento}
              onAplicarCampos={handleAplicarInteligente}
            />

            {/* 3. Evolução clínica + Orientações + Próximo passo */}
            <div className="space-y-3">
              <div>
                <Label className="text-xs font-medium">Evolução clínica do atendimento</Label>
                <Textarea
                  rows={4}
                  value={evolucaoClinica}
                  onChange={(e) => setEvolucaoClinica(e.target.value)}
                  placeholder="Descreva objetivamente o atendimento realizado, resposta do paciente e observações clínicas..."
                  className="mt-1 text-sm"
                  data-testid="textarea-atendimento-evolucao"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs">Orientações fornecidas ao paciente</Label>
                  <Input
                    value={orientacoes}
                    onChange={(e) => setOrientacoes(e.target.value)}
                    placeholder="Ex: Evitar alimentos pigmentados por 48h..."
                    className="h-9 text-sm mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Próximos passos clínicos</Label>
                  <Input
                    value={proximosPassos}
                    onChange={(e) => setProximosPassos(e.target.value)}
                    placeholder="Ex: Sessão de polimento e acabamento final"
                    className="h-9 text-sm mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Retorno previsto</Label>
                  <Input
                    value={proximoAtendimento}
                    onChange={(e) => setProximoAtendimento(e.target.value)}
                    placeholder="Ex: 15 dias / 20/12/2026"
                    className="h-9 text-sm mt-1"
                  />
                </div>
              </div>
            </div>

            {/* 4. Detalhes técnicos e clínicos complementares (recolhível!) */}
            <div className="rounded-xl border">
              <button
                type="button"
                onClick={() => setMostrarComplementares((v) => !v)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-left hover:bg-muted/30 rounded-xl"
                data-testid="btn-toggle-complementares"
              >
                <span>
                  Detalhes clínicos complementares (diagnóstico, técnicas, materiais, anestesia,
                  intercorrências, restaurações pré-existentes)
                </span>
                {mostrarComplementares ? (
                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                )}
              </button>
              {mostrarComplementares && (
                <div className="px-3.5 pb-3.5 pt-2 border-t space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <Label className="text-xs">Diagnóstico (se atualizado)</Label>
                      <Input
                        value={diagnosticoAtual}
                        onChange={(e) => setDiagnosticoAtual(e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Região / Elementos dentários</Label>
                      <Input
                        value={elementosGlobais}
                        onChange={(e) => setElementosGlobais(e.target.value)}
                        placeholder="Ex: 11, 12, 21, 22"
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Técnicas utilizadas</Label>
                      <Input
                        value={tecnicas}
                        onChange={(e) => setTecnicas(e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Materiais utilizados</Label>
                      <Input
                        value={materiais}
                        onChange={(e) => setMateriais(e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Anestesia</Label>
                      <Input
                        value={anestesia}
                        onChange={(e) => setAnestesia(e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Condutas</Label>
                      <Input
                        value={condutas}
                        onChange={(e) => setCondutas(e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Intercorrências</Label>
                    <Input
                      value={intercorrencias}
                      onChange={(e) => setIntercorrencias(e.target.value)}
                      placeholder="Deixe vazio se não houve intercorrências"
                      className="h-8 text-xs mt-1"
                    />
                  </div>
                  <div className="pt-2 border-t space-y-2">
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <Checkbox
                        checked={possuiPreexistentes}
                        onCheckedChange={(v) => setPossuiPreexistentes(Boolean(v))}
                      />
                      <span>Registrar / atualizar condições de lentes ou restaurações pré-existentes</span>
                    </label>
                    {possuiPreexistentes && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Input
                          value={tipoPreexistente}
                          onChange={(e) => setTipoPreexistente(e.target.value)}
                          placeholder="Tipo (ex: Resina antiga)"
                          className="h-8 text-xs"
                        />
                        <Input
                          value={dentesPreexistentes}
                          onChange={(e) => setDentesPreexistentes(e.target.value)}
                          placeholder="Dentes envolvidos"
                          className="h-8 text-xs"
                        />
                        <Input
                          value={condicoesAposRemocao}
                          onChange={(e) => setCondicoesAposRemocao(e.target.value)}
                          placeholder="Condição observada"
                          className="h-8 text-xs"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {consultaVinculada && consultaVinculada.status !== 'realizado' && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <Checkbox
                  checked={atualizarStatusConsulta}
                  onCheckedChange={(v) => setAtualizarStatusConsulta(Boolean(v))}
                />
                <span>Marcar a consulta vinculada ({consultaVinculada.hora}) como realizada</span>
              </label>
            )}

            </div>
          )}
        </div>

        {/* Rodapé fixo do Drawer de Atendimento */}
        {!posRegistro && (
          <div className="px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/80 bg-card shrink-0 flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="h-10 min-h-0">
              Cancelar
            </Button>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                variant="outline"
                onClick={handleSalvarRascunho}
                data-testid="btn-salvar-rascunho-atendimento"
                className="h-10 min-h-0 text-xs sm:text-sm"
              >
                Salvar rascunho
              </Button>
              <Button
                type="button"
                disabled={salvando}
                onClick={handleSalvarAtendimento}
                className="h-10 min-h-0 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                data-testid="btn-salvar-registrar-atendimento"
              >
                {salvando ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Salvando atendimento...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                    Salvar sessão / atendimento
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default RegistrarAtendimentoModal;
