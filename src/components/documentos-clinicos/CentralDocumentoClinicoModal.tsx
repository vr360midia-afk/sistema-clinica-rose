import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Bold,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileSignature,
  List,
  Loader2,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  PenTool,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useConfiguracoesContrato } from '@/hooks/useConfiguracoesContrato';
import { useDentistas } from '@/hooks/useDentistas';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useConfigOrientacoes } from '@/hooks/useOrientacoesPos';
import {
  useBibliotecaModelosClinicos,
  useCentralDocumentosClinicos,
} from '@/hooks/useCentralDocumentosClinicos';
import SignatureModal from '@/components/signature/SignatureModal';
import DigitalSignature, { type SignatureData } from '@/components/signature/DigitalSignature';
import DocumentoClinicoTextoFormatado from './DocumentoClinicoTextoFormatado';
import PreenchimentoClinicoInteligentePanel, {
  type CampoAplicadoInteligente,
} from './PreenchimentoClinicoInteligentePanel';
import { extrairProcedimentosEfetivamenteRealizados } from '@/utils/orientacoesPosEngine';
import { baixarCentralDocumentoClinicoPdf } from '@/utils/centralDocumentosClinicosPdf';
import {
  LABELS_GRUPO_DOCUMENTO,
  LABELS_NIVEL_ASSINATURA,
  CATALOGO_INICIAL_MODELOS_CLINICOS,
  combinarModelosBiblioteca,
  construirUrlPublicaDocumentoCentral,
  extrairDadosClinicosDeProntuario,
  montarMensagemWhatsAppCentral,
  normalizarCamposClinicosModelo,
  obterLabelStatusCentral,
  resolverVariaveisDocumento,
  sincronizarCampoComTextoManual,
  validarDataDocumentoRetroativo,
  type DocumentoClinicoCentral,
  type GrupoDocumentoClinico,
  type ModeloClinicoBiblioteca,
} from '@/utils/centralDocumentosClinicosEngine';
import { dataParaIsoMaceio, hojeIsoMaceio } from '@/utils/dateMaceio';
import {
  lerRascunhoSeguro,
  removerRascunhoSeguro,
  salvarRascunhoSeguro,
  type EnvelopeRascunhoSeguro,
} from '@/utils/rascunhoSeguroEngine';
import { supabase } from '@/integrations/supabase/client';
import type { Paciente, Prontuario } from '@/types';

export interface ReferenciasClinicasDocumento {
  prontuarioId?: string | null;
  sessaoId?: string | null;
  sessoesIds?: string[];
  atendimentoGrupoId?: string | null;
  tratamentoProcedimentoId?: string | null;
  etapaId?: string | null;
  orcamentoId?: string | null;
  modalidadeCiencia?: 'individual_etapa' | 'consolidada_sessao' | null;
}

interface CentralDocumentoClinicoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  paciente: Paciente;
  documentoInicial?: DocumentoClinicoCentral | null;
  grupoInicial?: GrupoDocumentoClinico;
  procedimentosPreSelecionados?: Array<{ id: string; nome: string; dataRealizacao?: string; origem?: string }>;
  prontuarioVinculado?: Prontuario | null;
  dataProcedimentoInicial?: string;
  modeloPreSelecionadoCodigo?: string;
  valoresPrePreenchidos?: Record<string, string>;
  referenciasClinicas?: ReferenciasClinicasDocumento;
  onConcluido?: (doc: DocumentoClinicoCentral) => void;
}

interface MetaEdicaoRascunho {
  modeloOriginal: string;
  personalizacaoManualAtiva: boolean;
  textoManualOverride: string | null;
}

interface ConflitoManualPendente {
  campoLabel: string;
  valorNovo: string;
  textoSugeridoPeloModelo: string;
}

const ETAPAS = [
  { id: 1, label: 'Modelo' },
  { id: 2, label: 'Preencher' },
  { id: 3, label: 'Emitir e Assinar' },
] as const;

const formatarDataBr = (iso?: string | null): string => {
  if (!iso) return '';
  const p = String(iso).slice(0, 10);
  const [y, m, d] = p.split('-');
  return y && m && d ? `${d}/${m}/${y}` : p;
};

const formatarNascimento = (val?: Date | string | null): string => {
  if (!val) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return formatarDataBr(dataParaIsoMaceio(val));
  }
  return formatarDataBr(String(val));
};

const limparTelefoneWhatsapp = (tel?: string | null): string => {
  const digits = String(tel || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
};

const parseMetaEdicao = (vars?: Record<string, string> | null): MetaEdicaoRascunho | null => {
  try {
    const raw = vars?.__meta_edicao;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.modeloOriginal === 'string') {
      return {
        modeloOriginal: parsed.modeloOriginal,
        personalizacaoManualAtiva: Boolean(parsed.personalizacaoManualAtiva),
        textoManualOverride: typeof parsed.textoManualOverride === 'string' ? parsed.textoManualOverride : null,
      };
    }
  } catch {}
  return null;
};

const CentralDocumentoClinicoModal: React.FC<CentralDocumentoClinicoModalProps> = ({
  open,
  onOpenChange,
  paciente,
  documentoInicial,
  grupoInicial,
  procedimentosPreSelecionados,
  prontuarioVinculado,
  dataProcedimentoInicial,
  modeloPreSelecionadoCodigo,
  valoresPrePreenchidos,
  referenciasClinicas,
  onConcluido,
}) => {
  const { prontuarios, consultas } = useDentalSystem();
  const { configuracoes } = useConfiguracoes();
  const { configContrato } = useConfiguracoesContrato() as any;
  const { dentistas } = useDentistas();
  const { procedimentos: tratamentos } = useTratamentos(open ? paciente.id : undefined);
  const { config: configOrientacoes } = useConfigOrientacoes(open);

  const { modelos, importarBibliotecaCompleta } = useBibliotecaModelosClinicos(open);
  const {
    salvarRascunho,
    assinarProfissionalEEmitir,
    assinarPacientePresencial,
    registrarRecusaSemAssinatura,
    revogarLinkPublico,
    registrarCompartilhamentoWhatsapp,
  } = useCentralDocumentosClinicos(paciente.id, open);

  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [documentoAtual, setDocumentoAtual] = useState<DocumentoClinicoCentral | null>(null);

  // Etapa 1 — Seleção de modelos
  const [buscaModelo, setBuscaModelo] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState<string>(grupoInicial || 'todos');
  const [modelosSelecionadosIds, setModelosSelecionadosIds] = useState<string[]>([]);

  // Camadas internas (6 camadas: modeloOriginal, variáveis, valores, personalizações, texto revisado, snapshot)
  const [tituloDoc, setTituloDoc] = useState('');
  const [modeloOriginal, setModeloOriginal] = useState('');
  const [personalizacaoManualAtiva, setPersonalizacaoManualAtiva] = useState(false);
  const [textoManualOverride, setTextoManualOverride] = useState<string | null>(null);
  const [conflitoManual, setConflitoManual] = useState<ConflitoManualPendente | null>(null);
  const [blocoDeclaracaoEditavel, setBlocoDeclaracaoEditavel] = useState('');
  const [valoresVariaveis, setValoresVariaveis] = useState<Record<string, string>>({});

  // Dados cadastrais + data única
  const [profissionalNome, setProfissionalNome] = useState('');
  const [profissionalCro, setProfissionalCro] = useState('');
  const { user, clinicaId } = useAuth();
  const [dataProcedimento, setDataProcedimento] = useState(() => hojeIsoMaceio());
  const [dataRetorno, setDataRetorno] = useState('');
  const [registroTardioConfirmado, setRegistroTardioConfirmado] = useState(false);
  const [justificativaRegistroTardio, setJustificativaRegistroTardio] = useState('');
  const [rascunhoPendenteRecuperacao, setRascunhoPendenteRecuperacao] = useState<{
    envelope: EnvelopeRascunhoSeguro<{
      tituloDoc: string;
      dataProcedimento: string;
      dataRetorno: string;
      valoresVariaveis: Record<string, string>;
      textoManualOverride: string | null;
      personalizacaoManualAtiva: boolean;
    }>;
    conflitoServidor: boolean;
    motivoConflito?: string;
  } | null>(null);
  const [conflitosModelos, setConflitosModelos] = useState<Array<{ id: string; descricao: string; modelos: string[] }>>([]);

  // UX simplificada & mobile-first
  const [cadastroExpandido, setCadastroExpandido] = useState(false);
  const [opcionaisExpandidos, setOpcionaisExpandidos] = useState(false);
  const [editorTelaCheia, setEditorTelaCheia] = useState(false);
  const [confirmarRestauracao, setConfirmarRestauracao] = useState(false);

  const textareaNormalRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaFullRef = useRef<HTMLTextAreaElement | null>(null);
  const camposManuaisRef = useRef<HTMLDivElement | null>(null);

  // Sem ditado paralelo duplicado: todo preenchimento assistido passa pelo PreenchimentoClinicoInteligentePanel auditado.

  // Etapa 3 — Revisão + Emitir e Assinar + Pós-emissão
  const [revisaoConfirmada, setRevisaoConfirmada] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [signatureProfOpen, setSignatureProfOpen] = useState(false);
  const [presencialOpen, setPresencialOpen] = useState(false);
  const [tipoAssinante, setTipoAssinante] = useState<'paciente' | 'representante_legal'>('paciente');
  const [nomeAssinante, setNomeAssinante] = useState('');
  const [parentesco, setParentesco] = useState('');
  const [cienciaPresencial, setCienciaPresencial] = useState(false);

  // Recusa formal sem simular assinatura (Categoria C — modelos 19–23)
  const [mostrarRecusa, setMostrarRecusa] = useState(false);
  const [motivoRecusa, setMotivoRecusa] = useState('');
  const [contextoRecusa, setContextoRecusa] = useState('');
  const [baixandoPdf, setBaixandoPdf] = useState(false);

  // Prontuário mais recente do paciente (quando nenhum específico foi passado)
  const prontuarioMaisRecente = useMemo(() => {
    if (prontuarioVinculado) return prontuarioVinculado;
    const lista = prontuarios.filter((p) => p.pacienteId === paciente.id);
    if (lista.length === 0) return null;
    return [...lista].sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime())[0];
  }, [prontuarioVinculado, prontuarios, paciente.id]);

  const procedimentosRealizados = useMemo(
    () =>
      procedimentosPreSelecionados && procedimentosPreSelecionados.length > 0
        ? procedimentosPreSelecionados
        : extrairProcedimentosEfetivamenteRealizados({
            prontuarios,
            tratamentos,
            consultas,
            pacienteId: paciente.id,
          }),
    [procedimentosPreSelecionados, prontuarios, tratamentos, consultas, paciente.id]
  );

  const modelosAtivos = useMemo(() => modelos.filter((m) => !m.arquivado), [modelos]);
  const modelosSelecionados = useMemo(
    () => modelosAtivos.filter((m) => modelosSelecionadosIds.includes(m.id)),
    [modelosAtivos, modelosSelecionadosIds]
  );

  const { camposClinicos, camposObrigatorios, camposOpcionais, usaDataRetorno } = useMemo(() => {
    if (modelosSelecionados.length > 0) {
      const comb = combinarModelosBiblioteca(modelosSelecionados);
      return normalizarCamposClinicosModelo(
        comb.camposVariaveisCombinados,
        modelosSelecionados.map((m) => m.corpoTemplate)
      );
    }
    return normalizarCamposClinicosModelo([], [modeloOriginal]);
  }, [modelosSelecionados, modeloOriginal]);

  const clinicaSnapshot = useMemo(
    () => ({
      nomeClinica:
        configContrato?.nomeClinicaContrato ||
        configuracoes?.nomeClinica ||
        'Dra. Rosângela — Duracenski Odontologia',
      logoUrl: configuracoes?.logoUrl || '/logo-dra-rosangela-oficial.png',
      cnpj: configContrato?.cnpjClinicaContrato || configuracoes?.cnpj || '',
      telefone: configContrato?.telefoneContrato || configuracoes?.telefone || '(82) 99740-0221',
      endereco: configContrato?.enderecoContrato || configuracoes?.endereco || '',
      email: configContrato?.emailContrato || configuracoes?.email || '',
    }),
    [configContrato, configuracoes]
  );

  const pacienteSnapshot = useMemo(
    () => ({
      nome: paciente.nome,
      cpf: paciente.cpf || '',
      rg: paciente.rg || '',
      telefone: paciente.telefone || '',
      email: paciente.email || '',
      endereco: paciente.endereco || '',
      dataNascimento: formatarNascimento(paciente.dataNascimento),
    }),
    [paciente]
  );

  // Inicialização ao abrir o modal
  useEffect(() => {
    if (!open) return;

    const dentistaPadrao =
      configContrato?.dentistaResponsavelContrato ||
      dentistas.find((d) => d.ativo)?.nome ||
      'Dra. Rosângela Santos Pereira';
    const croPadrao =
      configContrato?.croResponsavelContrato || dentistas.find((d) => d.ativo)?.cro || 'CRO-AL 06267';

    const hojeIso = hojeIsoMaceio();
    const dadosProntuario = extrairDadosClinicosDeProntuario(prontuarioMaisRecente);
    const dataInicialAuto =
      dataProcedimentoInicial?.slice(0, 10) ||
      procedimentosPreSelecionados?.[0]?.dataRealizacao?.slice(0, 10) ||
      dadosProntuario.dataProcedimentoIso ||
      hojeIso;

    const procsTexto =
      procedimentosRealizados.length > 0
        ? procedimentosRealizados.map((p) => p.nome).join(', ')
        : dadosProntuario.valoresIniciais.procedimentos_realizados || '';

    if (documentoInicial) {
      const meta = parseMetaEdicao(documentoInicial.variaveisPreenchidas);
      const varsLimpas: Record<string, string> = {};
      for (const [k, v] of Object.entries(documentoInicial.variaveisPreenchidas || {})) {
        if (!k.startsWith('__')) varsLimpas[k] = String(v ?? '');
      }

      setDocumentoAtual(documentoInicial);
      setTituloDoc(documentoInicial.titulo);
      setModeloOriginal(meta?.modeloOriginal || documentoInicial.textoRenderizado);
      setPersonalizacaoManualAtiva(Boolean(meta?.personalizacaoManualAtiva));
      setTextoManualOverride(
        meta?.personalizacaoManualAtiva
          ? meta.textoManualOverride ?? documentoInicial.textoRenderizado
          : null
      );
      setBlocoDeclaracaoEditavel(documentoInicial.blocoDeclaracao || '');
      setValoresVariaveis(varsLimpas);
      setProfissionalNome(documentoInicial.profissionalNome || dentistaPadrao);
      setProfissionalCro(documentoInicial.profissionalCro || croPadrao);
      setDataProcedimento((documentoInicial.dataProcedimento || dataInicialAuto).slice(0, 10));
      setDataRetorno(documentoInicial.dataRetorno ? documentoInicial.dataRetorno.slice(0, 10) : '');
      setRevisaoConfirmada(Boolean(documentoInicial.revisaoClinicaConfirmada));
      setModelosSelecionadosIds((documentoInicial.modelosUtilizados || []).map((m) => m.id));
      setEtapa(
        documentoInicial.status === 'assinatura_paciente_pendente' ||
          documentoInicial.status === 'concluido' ||
          documentoInicial.status === 'recusa_registrada'
          ? 3
          : 2
      );
    } else {
      setDocumentoAtual(null);
      setModelosSelecionadosIds([]);
      setTituloDoc('');
      setModeloOriginal('');
      setPersonalizacaoManualAtiva(false);
      setTextoManualOverride(null);
      setBlocoDeclaracaoEditavel('');
      setProfissionalNome(dentistaPadrao);
      setProfissionalCro(croPadrao);
      setDataProcedimento(dataInicialAuto);
      setDataRetorno('');
      setValoresVariaveis({
        ...dadosProntuario.valoresIniciais,
        procedimentos_realizados: procsTexto,
        ...(valoresPrePreenchidos || {}),
      });
      setRevisaoConfirmada(false);
      setFiltroGrupo(grupoInicial || 'todos');
      setEtapa(1);
    }

    setConflitosModelos([]);
    setConflitoManual(null);
    setCadastroExpandido(!dentistaPadrao.trim());
    setOpcionaisExpandidos(false);
    setEditorTelaCheia(false);
    setConfirmarRestauracao(false);
    setMostrarRecusa(false);
    setMotivoRecusa('');
    setContextoRecusa('');
    setNomeAssinante(paciente.nome || '');
    setTipoAssinante('paciente');
    setParentesco('');
    setCienciaPresencial(false);
  }, [open, documentoInicial?.id]);

  // V4.5.0: Auto-seleção contextual de modelo (ex: MOD-28 ao emitir ciência pós-atendimento ou etapa)
  const autoSelectAplicadoRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      autoSelectAplicadoRef.current = null;
      return;
    }
    if (documentoInicial || !modeloPreSelecionadoCodigo || modelosAtivos.length === 0) return;
    if (autoSelectAplicadoRef.current === modeloPreSelecionadoCodigo) return;

    const alvo = modelosAtivos.find(
      (m) => m.codigoCatalogo.toUpperCase() === modeloPreSelecionadoCodigo.toUpperCase()
    );
    if (!alvo) return;

    autoSelectAplicadoRef.current = modeloPreSelecionadoCodigo;
    const comb = combinarModelosBiblioteca([alvo]);
    setModelosSelecionadosIds([alvo.id]);
    setTituloDoc(comb.tituloCombinado);
    setModeloOriginal(comb.corpoCombinado);
    setPersonalizacaoManualAtiva(false);
    setTextoManualOverride(null);
    setConflitoManual(null);
    setBlocoDeclaracaoEditavel(comb.declaracaoCombinada);
    setConflitosModelos(comb.conflitosDetectados);
    if (valoresPrePreenchidos) {
      setValoresVariaveis((prev) => ({ ...prev, ...valoresPrePreenchidos }));
    }
    setEtapa(2);
  }, [open, documentoInicial, modeloPreSelecionadoCodigo, modelosAtivos, valoresPrePreenchidos]);

  // Valores combinados (fonte única para resolução em tempo real)
  const construirValoresCombinados = (
    vars: Record<string, string>,
    dataProcIso: string,
    dataRetIso: string
  ): Record<string, string> => {
    const hojeIso = hojeIsoMaceio();
    const dataProcBr = formatarDataBr(dataProcIso);
    const dataRetBr = dataRetIso ? formatarDataBr(dataRetIso) : '';
    const horaAtual = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return {
      ...vars,
      nome_paciente: paciente.nome || '',
      identificacao_paciente: paciente.cpf || paciente.rg || '',
      destinatario: paciente.nome || '',
      nome_profissional: profissionalNome.trim(),
      cro_profissional: profissionalCro.trim(),
      nome_clinica: clinicaSnapshot.nomeClinica,
      telefone_clinica: clinicaSnapshot.telefone || '(82) 99740-0221',
      data_emissao: formatarDataBr(hojeIso),
      data_procedimento: dataProcBr,
      data_conclusao: dataProcBr,
      data_entrega: dataProcBr,
      data_consulta: dataProcBr,
      data_hora_atendimento: dataProcBr ? `${dataProcBr} às ${horaAtual}` : `${formatarDataBr(hojeIso)} às ${horaAtual}`,
      data_retorno: dataRetBr,
    };
  };

  const valoresCombinados = useMemo(
    () => construirValoresCombinados(valoresVariaveis, dataProcedimento, dataRetorno),
    [valoresVariaveis, dataProcedimento, dataRetorno, paciente, profissionalNome, profissionalCro, clinicaSnapshot]
  );

  // Resolução em tempo real (ZERO {{...}} brutos no editor!)
  const resolucao = useMemo(
    () =>
      resolverVariaveisDocumento({
        template: modeloOriginal,
        camposVariaveis: camposClinicos,
        valores: valoresCombinados,
        textoPersonalizadoManual: personalizacaoManualAtiva ? textoManualOverride : null,
      }),
    [modeloOriginal, camposClinicos, valoresCombinados, personalizacaoManualAtiva, textoManualOverride]
  );

  const alternarSelecaoModelo = (m: ModeloClinicoBiblioteca) => {
    setModelosSelecionadosIds((prev) => {
      const proximos = prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id];
      const escolhidos = modelosAtivos.filter((x) => proximos.includes(x.id));
      const comb = combinarModelosBiblioteca(escolhidos);
      setTituloDoc(comb.tituloCombinado);
      setModeloOriginal(comb.corpoCombinado);
      setPersonalizacaoManualAtiva(false);
      setTextoManualOverride(null);
      setConflitoManual(null);
      setBlocoDeclaracaoEditavel(comb.declaracaoCombinada);
      setConflitosModelos(comb.conflitosDetectados);
      setRevisaoConfirmada(false);
      if (comb.conflitosDetectados.length > 0) {
        toast.warning(`${comb.conflitosDetectados.length} conflito(s) clínico(s) detectado(s) entre os modelos selecionados.`);
      }
      return proximos;
    });
  };

  // Atualiza um campo clínico preservando personalizações manuais e detectando conflitos reais
  const atualizarCampoClinico = (chave: string, label: string, novoValor: string) => {
    const valorAnterior = valoresVariaveis[chave] || '';
    const proximosVars = { ...valoresVariaveis, [chave]: novoValor };
    setValoresVariaveis(proximosVars);
    setRevisaoConfirmada(false);

    if (personalizacaoManualAtiva && textoManualOverride !== null) {
      const novoAuto = resolverVariaveisDocumento({
        template: modeloOriginal,
        camposVariaveis: camposClinicos,
        valores: construirValoresCombinados(proximosVars, dataProcedimento, dataRetorno),
      }).textoAoVivoSemPlaceholdersBrutos;

      const sync = sincronizarCampoComTextoManual({
        textoManualAtual: textoManualOverride,
        campoLabel: label,
        valorAnterior,
        valorNovo: novoValor,
        textoAutoNovo: novoAuto,
      });

      if (sync.conflito && sync.conflitoInfo) {
        setConflitoManual(sync.conflitoInfo);
      } else {
        setTextoManualOverride(sync.textoAtualizado);
        setConflitoManual(null);
      }
    }
  };

  // Atualiza a ÚNICA data do procedimento sincronizando com o texto ao vivo e com edições manuais
  const atualizarDataProcedimentoUnica = (novaDataIso: string) => {
    const anteriorBr = formatarDataBr(dataProcedimento);
    const novaBr = formatarDataBr(novaDataIso);
    setDataProcedimento(novaDataIso);
    setRevisaoConfirmada(false);

    if (personalizacaoManualAtiva && textoManualOverride !== null) {
      const novoAuto = resolverVariaveisDocumento({
        template: modeloOriginal,
        camposVariaveis: camposClinicos,
        valores: construirValoresCombinados(valoresVariaveis, novaDataIso, dataRetorno),
      }).textoAoVivoSemPlaceholdersBrutos;

      const sync = sincronizarCampoComTextoManual({
        textoManualAtual: textoManualOverride,
        campoLabel: 'Data do procedimento',
        valorAnterior: anteriorBr,
        valorNovo: novaBr,
        textoAutoNovo: novoAuto,
      });

      if (sync.conflito && sync.conflitoInfo) {
        setConflitoManual(sync.conflitoInfo);
      } else {
        setTextoManualOverride(sync.textoAtualizado);
        setConflitoManual(null);
      }
    }
  };

  // Aplica atomicamente os campos confirmados pelo Preenchimento Clínico Inteligente
  // Preservando edições manuais, data única e revisão clínica obrigatória!
  const aplicarCamposDoAssistente = (campos: CampoAplicadoInteligente[]) => {
    if (!campos || campos.length === 0) return;

    const proximosVars = { ...valoresVariaveis };
    let novaDataProc = dataProcedimento;
    let novaDataRet = dataRetorno;
    const alteracoesParaSync: Array<{ label: string; anterior: string; novo: string }> = [];

    for (const item of campos) {
      if (item.chave === 'data_procedimento' && item.valorIso) {
        const antBr = formatarDataBr(novaDataProc);
        const novBr = formatarDataBr(item.valorIso);
        novaDataProc = item.valorIso;
        alteracoesParaSync.push({ label: 'Data do procedimento', anterior: antBr, novo: novBr });
      } else if (item.chave === 'data_retorno' && item.valorIso) {
        const antBr = formatarDataBr(novaDataRet);
        const novBr = formatarDataBr(item.valorIso);
        novaDataRet = item.valorIso;
        alteracoesParaSync.push({ label: 'Data de retorno', anterior: antBr, novo: novBr });
      } else {
        const ant = String(proximosVars[item.chave] || '');
        proximosVars[item.chave] = item.valor;
        alteracoesParaSync.push({ label: item.label, anterior: ant, novo: item.valor });
      }
    }

    setValoresVariaveis(proximosVars);
    if (novaDataProc !== dataProcedimento) setDataProcedimento(novaDataProc);
    if (novaDataRet !== dataRetorno) setDataRetorno(novaDataRet);
    setRevisaoConfirmada(false);

    // Se a profissional já havia editado o texto manualmente, aplica sincronização cirúrgica protegida
    if (personalizacaoManualAtiva && textoManualOverride !== null) {
      const novoAuto = resolverVariaveisDocumento({
        template: modeloOriginal,
        camposVariaveis: camposClinicos,
        valores: construirValoresCombinados(proximosVars, novaDataProc, novaDataRet),
      }).textoAoVivoSemPlaceholdersBrutos;

      let textoSync = textoManualOverride;
      let primeiroConflito: ConflitoManualPendente | null = null;

      for (const alt of alteracoesParaSync) {
        const sync = sincronizarCampoComTextoManual({
          textoManualAtual: textoSync,
          campoLabel: alt.label,
          valorAnterior: alt.anterior,
          valorNovo: alt.novo,
          textoAutoNovo: novoAuto,
        });
        if (sync.conflito && sync.conflitoInfo) {
          if (!primeiroConflito) primeiroConflito = sync.conflitoInfo;
        } else {
          textoSync = sync.textoAtualizado;
        }
      }

      setTextoManualOverride(textoSync);
      setConflitoManual(primeiroConflito);
    }
  };

  const handleEditarTextoManual = (novoTexto: string) => {
    setRevisaoConfirmada(false);
    setPersonalizacaoManualAtiva(true);
    setTextoManualOverride(novoTexto);
    setConflitoManual(null);
  };

  // Formatação rápida (Negrito e Lista) no editor
  const aplicarFormatacao = (tipo: 'negrito' | 'lista') => {
    const el = editorTelaCheia ? textareaFullRef.current : textareaNormalRef.current;
    const textoBase = resolucao.textoAoVivoSemPlaceholdersBrutos;
    const start = el?.selectionStart ?? textoBase.length;
    const end = el?.selectionEnd ?? textoBase.length;
    const selecionado = textoBase.slice(start, end);

    let inserido = '';
    if (tipo === 'negrito') {
      inserido = selecionado ? `**${selecionado}**` : '**texto em destaque**';
    } else {
      if (selecionado) {
        inserido = selecionado
          .split('\n')
          .map((l) => (l.trim() ? `• ${l.replace(/^[•\-]\s*/, '')}` : l))
          .join('\n');
      } else {
        const prefixo = start > 0 && textoBase[start - 1] !== '\n' ? '\n' : '';
        inserido = `${prefixo}• `;
      }
    }

    const atualizado = textoBase.slice(0, start) + inserido + textoBase.slice(end);
    handleEditarTextoManual(atualizado);

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const pos = start + inserido.length;
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const restaurarModeloOriginalConfirmado = () => {
    setPersonalizacaoManualAtiva(false);
    setTextoManualOverride(null);
    setConflitoManual(null);
    setConfirmarRestauracao(false);
    setRevisaoConfirmada(false);
    toast.success('Conteúdo restaurado para o texto automático do modelo.');
  };

  const grupoPrincipal: GrupoDocumentoClinico =
    documentoAtual?.grupo || modelosSelecionados[0]?.grupo || 'orientacao_pos_procedimento';
  const codigoCatalogoPrincipal =
    documentoAtual?.codigoCatalogo || modelosSelecionados[0]?.codigoCatalogo || 'MOD-CUSTOM';
  const exigeAssinaturaPac =
    documentoAtual?.exigeAssinaturaPaciente ??
    (modelosSelecionados.length > 0 ? modelosSelecionados.some((m) => m.exigeAssinaturaPaciente) : true);
  const permiteRecusa =
    documentoAtual?.permiteRecusaSemAssinatura ??
    modelosSelecionados.some((m) => m.permiteRecusaSemAssinatura);
  const bloqueiaRetroativo = modelosSelecionados.some((m) => m.bloqueiaRetroativo);
  const validacaoRetroativo = useMemo(
    () =>
      validarDataDocumentoRetroativo({
        dataProcedimentoIso: dataProcedimento,
        bloqueiaRetroativo,
        registroTardioConfirmado,
        justificativaRegistroTardio,
      }),
    [dataProcedimento, bloqueiaRetroativo, registroTardioConfirmado, justificativaRegistroTardio]
  );

  // Chave isolada (sessionStorage) para rascunho automático seguro deste documento (Item 12)
  const chaveRascunhoDoc = useMemo(() => {
    if (!clinicaId || !user?.id || !paciente?.id) return null;
    return {
      clinicaId,
      userId: user.id,
      escopo: 'documento_clinico' as const,
      entidadeId: `${paciente.id}:${documentoInicial?.id || 'novo'}`,
    };
  }, [clinicaId, user?.id, paciente?.id, documentoInicial?.id]);

  // Verifica se há rascunho recuperável na abertura do modal (sem sobrescrever automaticamente!)
  useEffect(() => {
    if (!open || !chaveRascunhoDoc) {
      setRascunhoPendenteRecuperacao(null);
      return;
    }
    const leitura = lerRascunhoSeguro<{
      tituloDoc: string;
      dataProcedimento: string;
      dataRetorno: string;
      valoresVariaveis: Record<string, string>;
      textoManualOverride: string | null;
      personalizacaoManualAtiva: boolean;
    }>(chaveRascunhoDoc, {
      servidorAtual: documentoInicial
        ? {
            updatedAt: (documentoInicial as any).atualizadoEm || (documentoInicial as any).updated_at || null,
            version: documentoInicial.versao ?? null,
          }
        : null,
    });
    if (leitura.encontrado && leitura.envelope) {
      setRascunhoPendenteRecuperacao({
        envelope: leitura.envelope,
        conflitoServidor: leitura.conflitoServidor,
        motivoConflito: leitura.motivoConflito,
      });
    } else {
      setRascunhoPendenteRecuperacao(null);
    }
  }, [open, chaveRascunhoDoc, documentoInicial]);

  // Auto-salva rascunho volátil em sessionStorage com debounce (somente em rascunho/edição, limpo no logout)
  useEffect(() => {
    if (!open || !chaveRascunhoDoc || etapa < 2) return;
    if (documentoAtual && !['rascunho', 'revisao_pendente', 'assinatura_profissional_pendente'].includes(documentoAtual.status)) {
      return;
    }
    if (!tituloDoc.trim() && Object.keys(valoresVariaveis).length === 0) return;

    const timer = window.setTimeout(() => {
      salvarRascunhoSeguro(
        chaveRascunhoDoc,
        {
          tituloDoc,
          dataProcedimento,
          dataRetorno,
          valoresVariaveis,
          textoManualOverride,
          personalizacaoManualAtiva,
        },
        {
          baseServerUpdatedAt: (documentoInicial as any)?.atualizadoEm || null,
          baseServerVersion: documentoInicial?.versao ?? null,
        }
      );
    }, 800);

    return () => window.clearTimeout(timer);
  }, [
    open,
    chaveRascunhoDoc,
    etapa,
    documentoAtual,
    documentoInicial,
    tituloDoc,
    dataProcedimento,
    dataRetorno,
    valoresVariaveis,
    textoManualOverride,
    personalizacaoManualAtiva,
  ]);

  const montarVariaveisParaPersistencia = (): Record<string, string> => {
    const meta: MetaEdicaoRascunho = {
      modeloOriginal,
      personalizacaoManualAtiva,
      textoManualOverride: personalizacaoManualAtiva ? textoManualOverride : null,
    };
    const auditoriaRetroativo: Record<string, string> = validacaoRetroativo.isRetroativo
      ? {
          __registro_tardio: 'true',
          __justificativa_registro_tardio: justificativaRegistroTardio.trim(),
          __registrado_em_utc: new Date().toISOString(),
        }
      : {};
    return {
      ...valoresCombinados,
      ...auditoriaRetroativo,
      __meta_edicao: JSON.stringify(meta),
    };
  };

  const persistirRascunho = async (silencioso = false): Promise<DocumentoClinicoCentral | null> => {
    if (!tituloDoc.trim() || !resolucao.textoAoVivoSemPlaceholdersBrutos.trim()) {
      toast.error('Selecione um modelo ou informe o conteúdo do documento.');
      return null;
    }
    if (!validacaoRetroativo.permitido) {
      toast.error(validacaoRetroativo.mensagem);
      setEtapa(2);
      return null;
    }
    setSalvando(true);
    try {
      const salvo = await salvarRascunho({
        id:
          documentoAtual?.status === 'rascunho' ||
          documentoAtual?.status === 'revisao_pendente' ||
          documentoAtual?.status === 'assinatura_profissional_pendente'
            ? documentoAtual.id
            : undefined,
        pacienteId: paciente.id,
        pacienteNome: paciente.nome,
        grupo: grupoPrincipal,
        codigoCatalogo: codigoCatalogoPrincipal,
        titulo: tituloDoc.trim(),
        modelosUtilizados: modelosSelecionados.map((m) => ({
          id: m.id,
          codigoCatalogo: m.codigoCatalogo,
          titulo: m.titulo,
          versao: m.versao,
        })),
        dataProcedimento: dataProcedimento || null,
        dataRetorno: dataRetorno || null,
        profissionalNome: profissionalNome.trim() || 'Dra. Rosângela Santos Pereira',
        profissionalCro: profissionalCro.trim() || null,
        procedimentosVinculados: procedimentosRealizados,
        variaveisPreenchidas: montarVariaveisParaPersistencia(),
        textoRenderizado: resolucao.textoRenderizado,
        blocoDeclaracao: blocoDeclaracaoEditavel,
        clinicaSnapshot,
        pacienteSnapshot,
        exigeAssinaturaPaciente: exigeAssinaturaPac,
        permiteRecusaSemAssinatura: permiteRecusa,
        revisaoClinicaConfirmada: revisaoConfirmada,
        status: revisaoConfirmada ? 'assinatura_profissional_pendente' : 'rascunho',
        versao: documentoAtual?.versao || 1,
        documentoAnteriorId: documentoAtual?.documentoAnteriorId || null,
        prontuarioId: referenciasClinicas?.prontuarioId ?? prontuarioVinculado?.id ?? documentoAtual?.prontuarioId ?? null,
        sessaoId: referenciasClinicas?.sessaoId ?? referenciasClinicas?.sessoesIds?.[0] ?? documentoAtual?.sessaoId ?? null,
        sessoesIds: Array.from(
          new Set([
            ...(referenciasClinicas?.sessoesIds || []),
            ...(documentoAtual?.sessoesIds || []),
            ...(referenciasClinicas?.sessaoId ? [referenciasClinicas.sessaoId] : []),
            ...(documentoAtual?.sessaoId ? [documentoAtual.sessaoId] : []),
          ])
        ),
        atendimentoGrupoId: referenciasClinicas?.atendimentoGrupoId ?? documentoAtual?.atendimentoGrupoId ?? null,
        tratamentoProcedimentoId: referenciasClinicas?.tratamentoProcedimentoId ?? documentoAtual?.tratamentoProcedimentoId ?? null,
        etapaId: referenciasClinicas?.etapaId ?? documentoAtual?.etapaId ?? null,
        orcamentoId: referenciasClinicas?.orcamentoId ?? documentoAtual?.orcamentoId ?? null,
        modalidadeCiencia: referenciasClinicas?.modalidadeCiencia ?? documentoAtual?.modalidadeCiencia ?? null,
      });
      setDocumentoAtual(salvo);
      if (chaveRascunhoDoc) removerRascunhoSeguro(chaveRascunhoDoc);
      setRascunhoPendenteRecuperacao(null);
      if (!silencioso) toast.success(`Rascunho ${salvo.codigoDocumento} salvo com suas personalizações.`);
      return salvo;
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar rascunho.');
      return null;
    } finally {
      setSalvando(false);
    }
  };

  const sincronizarReferenciasAssinatura = async (doc: DocumentoClinicoCentral) => {
    const todasSessoesIds = Array.from(
      new Set([
        ...(doc.sessoesIds || []),
        ...(referenciasClinicas?.sessoesIds || []),
        ...(doc.sessaoId ? [doc.sessaoId] : []),
        ...(referenciasClinicas?.sessaoId ? [referenciasClinicas.sessaoId] : []),
      ].filter(Boolean))
    );
    const prontId = doc.prontuarioId || referenciasClinicas?.prontuarioId || prontuarioVinculado?.id;
    const statusMap =
      doc.status === 'concluido'
        ? 'ciencia_assinada'
        : doc.status === 'recusa_registrada'
          ? 'recusa_registrada'
          : doc.status === 'assinatura_paciente_pendente'
            ? 'aguardando_assinatura'
            : 'documento_nao_emitido';

    if (todasSessoesIds.length > 0) {
      try {
        await (supabase as any)
          .from('tratamento_sessoes')
          .update({
            documento_ciencia_id: doc.id,
            modalidade_assinatura: doc.modalidadeCiencia || referenciasClinicas?.modalidadeCiencia || 'consolidada_sessao',
            status_assinatura_doc: statusMap,
          })
          .in('id', todasSessoesIds);
      } catch (e) {
        console.warn('[CentralDoc] Falha não bloqueante ao vincular ciência nas sessões:', e);
      }
    }
    if (prontId) {
      try {
        await (supabase as any)
          .from('prontuarios')
          .update({ documento_ciencia_id: doc.id })
          .eq('id', prontId);
      } catch (e) {
        console.warn('[CentralDoc] Falha não bloqueante ao vincular ciência no prontuário:', e);
      }
    }
  };

  const concluirAssinaturaProf = async (sigData: string, metodo: 'manual' | 'autorizada_automatica') => {
    if (!validacaoRetroativo.permitido) {
      toast.error(validacaoRetroativo.mensagem);
      setEtapa(2);
      return;
    }
    if (!resolucao.prontoParaEmissao) {
      toast.error('Preencha todos os campos clínicos obrigatórios antes de emitir e assinar.');
      setEtapa(2);
      return;
    }
    if (!revisaoConfirmada) {
      toast.error('Confirme a revisão clínica individualizada antes de assinar.');
      return;
    }
    setSalvando(true);
    try {
      let base = documentoAtual;
      if (
        !base ||
        base.status === 'rascunho' ||
        base.status === 'revisao_pendente' ||
        base.status === 'assinatura_profissional_pendente'
      ) {
        base = await persistirRascunho(true);
      }
      if (!base) return;
      const emitido = await assinarProfissionalEEmitir({
        documento: {
          ...base,
          textoRenderizado: resolucao.textoRenderizado,
          blocoDeclaracao: blocoDeclaracaoEditavel,
          revisaoClinicaConfirmada: true,
        },
        assinaturaData: sigData,
        assinanteNome: profissionalNome.trim() || base.profissionalNome,
        cro: profissionalCro.trim() || base.profissionalCro,
        metodo,
      });
      setDocumentoAtual(emitido);
      setSignatureProfOpen(false);
      await sincronizarReferenciasAssinatura(emitido);
      onConcluido?.(emitido);
      toast.success(
        emitido.status === 'concluido'
          ? `Registro clínico ${emitido.codigoDocumento} assinado pela profissional e concluído!`
          : `Documento ${emitido.codigoDocumento} assinado pela profissional — aguardando paciente!`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao confirmar assinatura da profissional no servidor.');
    } finally {
      setSalvando(false);
    }
  };

  const handleAssinarPresencial = async (sigData: SignatureData) => {
    if (!documentoAtual) return;
    if (!cienciaPresencial) {
      toast.error('Confirme a declaração antes de assinar.');
      return;
    }
    const assinanteEfetivo = tipoAssinante === 'paciente' ? paciente.nome : nomeAssinante.trim();
    if (!assinanteEfetivo) {
      toast.error('Informe o nome completo.');
      return;
    }
    if (tipoAssinante === 'representante_legal' && !parentesco.trim()) {
      toast.error('Informe o vínculo/parentesco.');
      return;
    }
    setSalvando(true);
    try {
      const done = await assinarPacientePresencial({
        documento: documentoAtual,
        assinaturaData: sigData.signature,
        assinanteNome: assinanteEfetivo,
        tipoAssinante,
        representanteParentesco: tipoAssinante === 'representante_legal' ? parentesco.trim() : null,
      });
      setDocumentoAtual(done);
      setPresencialOpen(false);
      await sincronizarReferenciasAssinatura(done);
      onConcluido?.(done);
      toast.success('Assinaturas concluídas! PDF definitivo arquivado com guarda mínima de 20 anos.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao concluir assinatura presencial.');
    } finally {
      setSalvando(false);
    }
  };

  const handleRegistrarRecusa = async () => {
    if (!documentoAtual || !motivoRecusa.trim()) {
      toast.error('Descreva o motivo/circunstância da recusa.');
      return;
    }
    setSalvando(true);
    try {
      const rec = await registrarRecusaSemAssinatura(documentoAtual, motivoRecusa, contextoRecusa);
      setDocumentoAtual(rec);
      setMostrarRecusa(false);
      await sincronizarReferenciasAssinatura(rec);
      onConcluido?.(rec);
      toast.success('Recusa formal registrada sem simular assinatura do paciente.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao registrar recusa.');
    } finally {
      setSalvando(false);
    }
  };

  const linkPublico = useMemo(() => {
    if (!documentoAtual?.codigoDocumento || !documentoAtual?.tokenPublico || documentoAtual?.tokenRevogadoEm) return '';
    return construirUrlPublicaDocumentoCentral(documentoAtual.codigoDocumento, documentoAtual.tokenPublico);
  }, [documentoAtual]);

  const handleWhatsapp = async (reenvio = false) => {
    if (!documentoAtual || !linkPublico) return;
    const msg = montarMensagemWhatsAppCentral({
      template:
        documentoAtual.grupo === 'orientacao_pos_procedimento'
          ? configOrientacoes.mensagemWhatsappPadrao
          : undefined,
      nomePaciente: paciente.nome,
      tituloDocumento: documentoAtual.titulo,
      linkDocumento: linkPublico,
      isOrientacao: documentoAtual.grupo === 'orientacao_pos_procedimento',
    });
    const tel = limparTelefoneWhatsapp(paciente.telefone);
    window.open(
      tel ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
    try {
      await registrarCompartilhamentoWhatsapp(documentoAtual);
      if (reenvio) toast.success('Reenvio pelo WhatsApp registrado.');
    } catch {}
  };

  const modelosFiltradosLista = useMemo(() => {
    const q = buscaModelo.trim().toLowerCase();
    return modelosAtivos.filter((m) => {
      if (filtroGrupo !== 'todos' && m.grupo !== filtroGrupo) return false;
      if (q) {
        const alvo = `${m.codigoCatalogo} ${m.titulo} ${(m.palavrasChave || []).join(' ')}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [modelosAtivos, buscaModelo, filtroGrupo]);

  const jaEmitido =
    documentoAtual?.status === 'assinatura_paciente_pendente' ||
    documentoAtual?.status === 'concluido' ||
    documentoAtual?.status === 'recusa_registrada';

  const pendenciasCadastro: string[] = [];
  if (!profissionalNome.trim()) pendenciasCadastro.push('Profissional responsável');
  if (!clinicaSnapshot.telefone?.trim()) pendenciasCadastro.push('Telefone da clínica');

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          mobileFullScreen
          className="max-w-3xl sm:max-h-[92vh] flex flex-col p-0 overflow-hidden"
          data-testid="modal-central-documento-clinico"
        >
          {/* Header compacto + Stepper 3 etapas */}
          <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-border/70 bg-background shrink-0 space-y-2.5">
            <DialogHeader className="text-left space-y-0.5 pr-8">
              <DialogTitle className="text-base sm:text-lg flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-amber-600 shrink-0" />
                <span className="truncate">Central de Documentos Clínicos</span>
                {documentoAtual && (
                  <Badge variant="outline" className="text-[11px] font-mono shrink-0">
                    {documentoAtual.codigoDocumento} v{documentoAtual.versao}
                  </Badge>
                )}
              </DialogTitle>
              <DialogDescription className="text-xs truncate">
                Paciente: <strong className="text-foreground">{paciente.nome}</strong>
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-3 gap-1.5">
              {ETAPAS.map((st) => {
                const ativo = etapa === st.id;
                const done = etapa > st.id || (jaEmitido && st.id === 3);
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={jaEmitido && st.id < 3}
                    onClick={() => {
                      if (jaEmitido && st.id < 3) return;
                      if (st.id === 2 && !tituloDoc) return;
                      if (st.id === 3 && !resolucao.textoAoVivoSemPlaceholdersBrutos.trim()) return;
                      setEtapa(st.id);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium min-h-[38px] transition-colors ${
                      ativo
                        ? 'bg-primary text-primary-foreground'
                        : done
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-muted/60 text-muted-foreground'
                    }`}
                  >
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-background/20 text-[10px] font-bold">
                      {done ? '✓' : st.id}
                    </span>
                    <span className="truncate">{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Corpo com rolagem confortável */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {/* ETAPA 1: SELECIONAR / COMBINAR MODELOS */}
            {etapa === 1 && (
              <div className="space-y-3" data-testid="central-step-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={buscaModelo}
                      onChange={(e) => setBuscaModelo(e.target.value)}
                      placeholder="Buscar modelo (MOD-27, TCLE, siso, recusa...)"
                      className="pl-9"
                      data-testid="central-busca-modelo"
                    />
                  </div>
                  <Select value={filtroGrupo} onValueChange={setFiltroGrupo}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos os grupos</SelectItem>
                      {Object.entries(LABELS_GRUPO_DOCUMENTO).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {modelosAtivos.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center space-y-2.5">
                    <p className="text-sm font-medium">Biblioteca clínica ainda não importada</p>
                    <Button type="button" size="sm" variant="outline" onClick={() => importarBibliotecaCompleta()}>
                      <Sparkles className="h-4 w-4 mr-1.5 text-amber-600" />
                      Importar {CATALOGO_INICIAL_MODELOS_CLINICOS.length} modelos agora
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[48vh] overflow-y-auto pr-1">
                    {modelosFiltradosLista.map((m) => {
                      const sel = modelosSelecionadosIds.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => alternarSelecaoModelo(m)}
                          className={`w-full text-left rounded-xl border p-3 transition-colors flex items-start justify-between gap-2 ${
                            sel ? 'border-primary bg-primary/5' : 'border-border/70 bg-card hover:bg-muted/30'
                          }`}
                          data-testid={`central-select-modelo-${m.codigoCatalogo}`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                {m.codigoCatalogo}
                              </span>
                              <Badge variant="outline" className="text-[10px]">
                                {LABELS_GRUPO_DOCUMENTO[m.grupo]}
                              </Badge>
                              {m.favorito && <Star className="h-3 w-3 fill-amber-500 text-amber-500" />}
                            </div>
                            <p className="text-sm font-medium text-foreground">{m.titulo}</p>
                            {m.subtitulo && <p className="text-[11px] text-muted-foreground">{m.subtitulo}</p>}
                          </div>
                          <span className="text-xs font-semibold text-primary shrink-0">{sel ? '✓ Selecionado' : 'Selecionar'}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {conflitosModelos.length > 0 && (
                  <div
                    className="rounded-xl border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-950 dark:text-amber-200 space-y-1"
                    data-testid="central-alerta-conflitos"
                  >
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Conflitos clínicos detectados ({conflitosModelos.length})
                    </p>
                    {conflitosModelos.map((c) => (
                      <p key={c.id}>• {c.descricao}</p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ETAPA 2: PREENCHER (INTELIGENTE + MANUAL SEM DUPLICIDADES) + TEXTO AO VIVO */}
            {etapa === 2 && (
              <div className="space-y-4" data-testid="central-step-2">
                {rascunhoPendenteRecuperacao && (
                  <div
                    className={`rounded-xl border p-3 text-xs space-y-2 ${
                      rascunhoPendenteRecuperacao.conflitoServidor
                        ? 'border-rose-500/50 bg-rose-50/70 dark:bg-rose-950/30 text-rose-950 dark:text-rose-200'
                        : 'border-amber-500/50 bg-amber-50/70 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200'
                    }`}
                    data-testid="banner-rascunho-seguro-doc"
                  >
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      {rascunhoPendenteRecuperacao.conflitoServidor
                        ? 'Conflito detectado em rascunho não salvo desta sessão'
                        : 'Rascunho não salvo encontrado nesta sessão'}
                    </p>
                    <p>
                      {rascunhoPendenteRecuperacao.motivoConflito ||
                        'Você tinha alterações em andamento nesta aba. Escolha se deseja restaurar ou descartar.'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        className="h-7 text-xs"
                        onClick={() => {
                          const p = rascunhoPendenteRecuperacao.envelope.payload;
                          if (p.tituloDoc) setTituloDoc(p.tituloDoc);
                          if (p.dataProcedimento) setDataProcedimento(p.dataProcedimento);
                          if (p.dataRetorno !== undefined) setDataRetorno(p.dataRetorno);
                          if (p.valoresVariaveis) setValoresVariaveis(p.valoresVariaveis);
                          setPersonalizacaoManualAtiva(Boolean(p.personalizacaoManualAtiva));
                          setTextoManualOverride(p.textoManualOverride ?? null);
                          setRascunhoPendenteRecuperacao(null);
                          toast.success('Rascunho da sessão restaurado com sucesso.');
                        }}
                      >
                        Restaurar rascunho
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          if (chaveRascunhoDoc) removerRascunhoSeguro(chaveRascunhoDoc);
                          setRascunhoPendenteRecuperacao(null);
                        }}
                      >
                        Descartar rascunho
                      </Button>
                    </div>
                  </div>
                )}

                {bloqueiaRetroativo && (
                  <div
                    className={`rounded-xl border p-2.5 text-xs flex items-start gap-2 ${
                      validacaoRetroativo.tipo === 'bloqueio_consentimento_previo'
                        ? 'border-rose-500/60 bg-rose-50/80 dark:bg-rose-950/35 text-rose-950 dark:text-rose-200'
                        : 'border-blue-500/40 bg-blue-50/60 dark:bg-blue-950/25 text-blue-950 dark:text-blue-200'
                    }`}
                    data-testid="banner-bloqueio-retroativo-tcle"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>
                      <strong>Consentimento Prévio:</strong>{' '}
                      {validacaoRetroativo.tipo === 'bloqueio_consentimento_previo'
                        ? validacaoRetroativo.mensagem
                        : 'Esclarecer e assinar antes do procedimento (emissão retroativa bloqueada).'}
                    </p>
                  </div>
                )}

                {validacaoRetroativo.exigeRegistroTardioAuditado && (
                  <div
                    className="rounded-xl border border-amber-500/50 bg-amber-50/70 dark:bg-amber-950/25 p-3 text-xs space-y-2"
                    data-testid="card-registro-tardio-auditado"
                  >
                    <p className="font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      Registro Tardio Identificado (data anterior a hoje em America/Maceio)
                    </p>
                    <p className="text-amber-900/90 dark:text-amber-200/90">
                      A data real de emissão será gravada separadamente para trilha de auditoria. Confirme e informe a justificativa clínica:
                    </p>
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="chk-registro-tardio-central"
                        checked={registroTardioConfirmado}
                        onCheckedChange={(v) => setRegistroTardioConfirmado(Boolean(v))}
                      />
                      <label htmlFor="chk-registro-tardio-central" className="cursor-pointer font-medium">
                        Confirmo que se trata de registro clínico tardio referente ao atendimento de {formatarDataBr(dataProcedimento)}.
                      </label>
                    </div>
                    <Input
                      value={justificativaRegistroTardio}
                      onChange={(e) => setJustificativaRegistroTardio(e.target.value)}
                      placeholder="Justificativa breve para auditoria (ex.: evolução registrada após encerramento do turno)"
                      className="h-8 text-xs bg-background"
                    />
                  </div>
                )}

                {/* Preenchimento Clínico Inteligente (Texto e Áudio — 100% local e revisável) */}
                {camposClinicos.length > 0 && (
                  <PreenchimentoClinicoInteligentePanel
                    grupoDocumento={grupoPrincipal}
                    codigoCatalogo={codigoCatalogoPrincipal}
                    camposModelo={camposClinicos}
                    usaDataRetorno={usaDataRetorno}
                    valoresAtuais={valoresVariaveis}
                    dataProcedimentoAtualIso={dataProcedimento}
                    dataRetornoAtualIso={dataRetorno}
                    onAplicarCampos={aplicarCamposDoAssistente}
                    onIrParaManual={() => {
                      camposManuaisRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  />
                )}

                {/* Seção recolhível — Dados cadastrais preenchidos automaticamente */}
                <div
                  className={`rounded-xl border ${
                    pendenciasCadastro.length > 0
                      ? 'border-amber-500/50 bg-amber-50/40 dark:bg-amber-950/20'
                      : 'border-border/70 bg-muted/20'
                  }`}
                  data-testid="central-dados-cadastrais-resumo"
                >
                  <button
                    type="button"
                    onClick={() => setCadastroExpandido((v) => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left min-h-[44px]"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          pendenciasCadastro.length > 0 ? 'text-amber-600' : 'text-emerald-600'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">
                          Dados cadastrais preenchidos automaticamente
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {paciente.nome}
                          {paciente.cpf ? ` • CPF ${paciente.cpf}` : ''} • {profissionalNome}
                          {profissionalCro ? ` (${profissionalCro})` : ''}
                        </p>
                      </div>
                    </div>
                    {cadastroExpandido ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                  </button>

                  {cadastroExpandido && (
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-border/60 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg bg-background/70 p-2.5 border border-border/50">
                        <p><strong>Paciente:</strong> {pacienteSnapshot.nome}</p>
                        <p><strong>CPF:</strong> {pacienteSnapshot.cpf || 'Não informado'}</p>
                        {pacienteSnapshot.rg && <p><strong>RG:</strong> {pacienteSnapshot.rg}</p>}
                        {pacienteSnapshot.dataNascimento && (
                          <p><strong>Nascimento:</strong> {pacienteSnapshot.dataNascimento}</p>
                        )}
                        <p><strong>Telefone:</strong> {pacienteSnapshot.telefone || 'Não informado'}</p>
                        {pacienteSnapshot.email && <p><strong>E-mail:</strong> {pacienteSnapshot.email}</p>}
                        {pacienteSnapshot.endereco && (
                          <p className="sm:col-span-2"><strong>Endereço:</strong> {pacienteSnapshot.endereco}</p>
                        )}
                        <p className="sm:col-span-2 text-muted-foreground">
                          <strong>Clínica:</strong> {clinicaSnapshot.nomeClinica}
                          {clinicaSnapshot.cnpj ? ` • CNPJ ${clinicaSnapshot.cnpj}` : ''}
                          {clinicaSnapshot.telefone ? ` • ${clinicaSnapshot.telefone}` : ''}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-xs">Título do documento</Label>
                          <Input value={tituloDoc} onChange={(e) => setTituloDoc(e.target.value)} />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Profissional responsável *</Label>
                          <Input value={profissionalNome} onChange={(e) => setProfissionalNome(e.target.value)} />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">CRO / UF</Label>
                          <Input value={profissionalCro} onChange={(e) => setProfissionalCro(e.target.value)} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Data ÚNICA do procedimento + Data de retorno opcional */}
                <div ref={camposManuaisRef} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="central-data-procedimento-unica" className="text-xs font-semibold">
                      Data do procedimento <span className="text-rose-600">*</span>
                    </Label>
                    <Input
                      id="central-data-procedimento-unica"
                      type="date"
                      value={dataProcedimento}
                      onChange={(e) => atualizarDataProcedimentoUnica(e.target.value)}
                      data-testid="central-data-procedimento-unica"
                    />
                  </div>
                  {usaDataRetorno && (
                    <div className="space-y-1">
                      <Label htmlFor="central-data-retorno-unica" className="text-xs font-medium text-muted-foreground">
                        Data de retorno (opcional)
                      </Label>
                      <Input
                        id="central-data-retorno-unica"
                        type="date"
                        value={dataRetorno}
                        onChange={(e) => {
                          setRevisaoConfirmada(false);
                          setDataRetorno(e.target.value);
                        }}
                        data-testid="central-data-retorno-unica"
                      />
                    </div>
                  )}
                </div>

                {/* Campos clínicos obrigatórios (prioritários) */}
                {camposObrigatorios.length > 0 && (
                  <div className="space-y-3 rounded-xl border border-border/80 bg-card p-3.5" data-testid="central-campos-obrigatorios">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-foreground">Informações clínicas obrigatórias</p>
                      <Badge variant="outline" className="text-[10px]">
                        {camposObrigatorios.filter((c) => String(valoresVariaveis[c.chave] || '').trim()).length}/{camposObrigatorios.length}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {camposObrigatorios.map((campo) => {
                        const preenchido = Boolean(String(valoresVariaveis[campo.chave] || '').trim());
                        return (
                          <div
                            key={campo.chave}
                            className={`space-y-1 ${campo.tipo === 'textarea' ? 'sm:col-span-2' : ''}`}
                          >
                            <Label className="text-xs flex items-center gap-1">
                              <span>{campo.label}</span>
                              <span className="text-rose-600">*</span>
                            </Label>
                            {campo.tipo === 'textarea' ? (
                              <Textarea
                                rows={2}
                                value={valoresVariaveis[campo.chave] || ''}
                                onChange={(e) => atualizarCampoClinico(campo.chave, campo.label, e.target.value)}
                                placeholder={campo.placeholder}
                                className={!preenchido ? 'border-amber-400/70' : ''}
                                data-testid={`central-var-${campo.chave}`}
                              />
                            ) : (
                              <Input
                                value={valoresVariaveis[campo.chave] || ''}
                                onChange={(e) => atualizarCampoClinico(campo.chave, campo.label, e.target.value)}
                                placeholder={campo.placeholder}
                                className={!preenchido ? 'border-amber-400/70' : ''}
                                data-testid={`central-var-${campo.chave}`}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Campos clínicos opcionais (recolhíveis) */}
                {camposOpcionais.length > 0 && (
                  <div className="rounded-xl border border-border/70 bg-muted/15">
                    <button
                      type="button"
                      onClick={() => setOpcionaisExpandidos((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground min-h-[42px]"
                      data-testid="central-toggle-opcionais"
                    >
                      <span>Campos clínicos opcionais ({camposOpcionais.length})</span>
                      {opcionaisExpandidos ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                    {opcionaisExpandidos && (
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {camposOpcionais.map((campo) => (
                          <div
                            key={campo.chave}
                            className={`space-y-1 ${campo.tipo === 'textarea' ? 'sm:col-span-2' : ''}`}
                          >
                            <Label className="text-xs text-muted-foreground">{campo.label}</Label>
                            {campo.tipo === 'textarea' ? (
                              <Textarea
                                rows={2}
                                value={valoresVariaveis[campo.chave] || ''}
                                onChange={(e) => atualizarCampoClinico(campo.chave, campo.label, e.target.value)}
                                placeholder={campo.placeholder}
                                data-testid={`central-var-${campo.chave}`}
                              />
                            ) : (
                              <Input
                                value={valoresVariaveis[campo.chave] || ''}
                                onChange={(e) => atualizarCampoClinico(campo.chave, campo.label, e.target.value)}
                                placeholder={campo.placeholder}
                                data-testid={`central-var-${campo.chave}`}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Alerta não destrutivo de conflito entre campo atualizado e edição manual */}
                {conflitoManual && (
                  <div
                    className="rounded-xl border border-amber-500/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs space-y-2"
                    data-testid="central-conflito-edicao-manual"
                  >
                    <p className="font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      O campo "{conflitoManual.campoLabel}" foi alterado, mas o texto já contém personalizações manuais.
                    </p>
                    <p className="text-amber-900/90 dark:text-amber-300">
                      Sua edição manual foi preservada. Escolha como deseja prosseguir:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        onClick={() => setConflitoManual(null)}
                        data-testid="central-btn-manter-edicao-manual"
                      >
                        Manter minha edição
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => {
                          setPersonalizacaoManualAtiva(false);
                          setTextoManualOverride(null);
                          setConflitoManual(null);
                          toast.info('Texto sincronizado com os novos valores dos campos.');
                        }}
                        data-testid="central-btn-aplicar-novo-valor"
                      >
                        Atualizar com novo valor do modelo
                      </Button>
                    </div>
                  </div>
                )}

                {/* Editor integral EM TEMPO REAL (zero {{...}} brutos!) */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Label className="text-xs font-semibold">Texto integral personalizável</Label>
                      <Badge
                        variant={personalizacaoManualAtiva ? 'secondary' : 'outline'}
                        className="text-[10px]"
                        data-testid="central-badge-modo-texto"
                      >
                        {personalizacaoManualAtiva ? 'Personalizado manualmente' : 'Atualizado em tempo real'}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        title="Negrito (**texto**)"
                        onClick={() => aplicarFormatacao('negrito')}
                        data-testid="central-btn-negrito"
                      >
                        <Bold className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        title="Lista com marcadores"
                        onClick={() => aplicarFormatacao('lista')}
                        data-testid="central-btn-lista"
                      >
                        <List className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => setEditorTelaCheia(true)}
                        data-testid="central-btn-expandir-editor"
                      >
                        <Maximize2 className="h-3.5 w-3.5 mr-1" />
                        Expandir
                      </Button>
                      {personalizacaoManualAtiva && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-amber-700 dark:text-amber-400"
                          onClick={() => setConfirmarRestauracao(true)}
                          data-testid="central-btn-restaurar-modelo"
                        >
                          <RotateCcw className="h-3.5 w-3.5 mr-1" />
                          Restaurar
                        </Button>
                      )}
                    </div>
                  </div>

                  {confirmarRestauracao && (
                    <div
                      className="rounded-lg border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                      data-testid="central-confirmar-restauracao"
                    >
                      <span>Descartar personalizações manuais e restaurar o modelo original preenchido?</span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => setConfirmarRestauracao(false)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          className="h-7 text-xs"
                          onClick={restaurarModeloOriginalConfirmado}
                          data-testid="central-btn-confirmar-restaurar"
                        >
                          Confirmar restauração
                        </Button>
                      </div>
                    </div>
                  )}

                  <Textarea
                    ref={textareaNormalRef}
                    rows={8}
                    value={resolucao.textoAoVivoSemPlaceholdersBrutos}
                    onChange={(e) => handleEditarTextoManual(e.target.value)}
                    className="font-sans text-sm leading-relaxed"
                    data-testid="central-texto-integral"
                  />
                </div>
              </div>
            )}

            {/* ETAPA 3: REVISAR, EMITIR E ASSINAR + AÇÕES IMEDIATAS PÓS-ASSINATURA */}
            {etapa === 3 && (
              <div className="space-y-4" data-testid="central-step-3">
                {/* Estado pós-emissão (já assinado pela profissional ou concluído) */}
                {documentoAtual && jaEmitido ? (
                  <div className="space-y-4" data-testid="central-pos-emissao">
                    <div className="rounded-2xl border border-emerald-500/35 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                          <span className="text-sm font-semibold text-foreground">
                            {documentoAtual.status === 'concluido'
                              ? documentoAtual.exigeAssinaturaPaciente
                                ? 'Documento formalizado — Assinaturas concluídas'
                                : 'Registro clínico concluído e arquivado'
                              : 'Assinado pela profissional com sucesso'}
                          </span>
                        </div>
                        <Badge
                          className={
                            documentoAtual.status === 'concluido'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40'
                          }
                          data-testid="central-status-badge"
                        >
                          {obterLabelStatusCentral(documentoAtual)}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Código <strong className="font-mono text-foreground">{documentoAtual.codigoDocumento}</strong> • v
                        {documentoAtual.versao}
                        {documentoAtual.assinadoProfissionalEm && (
                          <>
                            {' '}• Profissional assinou em{' '}
                            <strong>{new Date(documentoAtual.assinadoProfissionalEm).toLocaleString('pt-BR')}</strong>
                          </>
                        )}
                        {documentoAtual.assinadoPacienteEm && (
                          <>
                            {' '}• Paciente assinou em{' '}
                            <strong>{new Date(documentoAtual.assinadoPacienteEm).toLocaleString('pt-BR')}</strong>
                          </>
                        )}
                      </p>
                    </div>

                    {documentoAtual.status === 'assinatura_paciente_pendente' && (
                      <>
                        {/* Ação principal: Enviar pelo WhatsApp */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <Button
                            type="button"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white min-h-[46px]"
                            onClick={() => handleWhatsapp(false)}
                            disabled={!linkPublico}
                            data-testid="central-btn-whatsapp"
                          >
                            <MessageCircle className="h-4 w-4 mr-2" />
                            Enviar pelo WhatsApp
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-[46px]"
                            onClick={async () => {
                              if (!linkPublico) return;
                              await navigator.clipboard.writeText(linkPublico);
                              toast.success('Link copiado!');
                            }}
                            disabled={!linkPublico}
                            data-testid="central-btn-copiar-link"
                          >
                            <Copy className="h-4 w-4 mr-2" />
                            Copiar link
                          </Button>
                        </div>

                        {/* Ações imediatas complementares */}
                        <div className="flex flex-wrap gap-2">
                          {linkPublico && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => window.open(linkPublico, '_blank', 'noopener,noreferrer')}
                                data-testid="central-btn-visualizar-doc"
                              >
                                <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                                Visualizar documento
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleWhatsapp(true)}
                                data-testid="central-btn-reenviar-doc"
                              >
                                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                                Reenviar documento
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setCienciaPresencial(false);
                              setPresencialOpen(true);
                            }}
                            data-testid="central-btn-presencial"
                          >
                            <UserCheck className="h-3.5 w-3.5 mr-1.5" />
                            Assinatura presencial
                          </Button>
                          {permiteRecusa && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="border-amber-500/40 text-amber-800 dark:text-amber-300"
                              onClick={() => setMostrarRecusa((v) => !v)}
                              data-testid="central-btn-abrir-recusa"
                            >
                              Registrar recusa sem assinatura
                            </Button>
                          )}
                          {linkPublico && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-destructive"
                              onClick={async () => {
                                await revogarLinkPublico(documentoAtual);
                                setDocumentoAtual((d) =>
                                  d ? { ...d, tokenRevogadoEm: new Date().toISOString() } : d
                                );
                                toast.success('Link público revogado.');
                              }}
                            >
                              <Ban className="h-3.5 w-3.5 mr-1.5" />
                              Revogar link
                            </Button>
                          )}
                        </div>

                        {mostrarRecusa && (
                          <div className="rounded-xl border border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/25 p-3.5 space-y-2.5">
                            <p className="text-xs font-semibold">
                              Registro formal de recusa (jamais simula assinatura do paciente)
                            </p>
                            <Textarea
                              rows={2}
                              value={motivoRecusa}
                              onChange={(e) => setMotivoRecusa(e.target.value)}
                              placeholder="Descreva a recusa ou circunstância objetiva..."
                            />
                            <Input
                              value={contextoRecusa}
                              onChange={(e) => setContextoRecusa(e.target.value)}
                              placeholder="Contexto / testemunha presente (opcional)"
                            />
                            <Button type="button" size="sm" onClick={handleRegistrarRecusa} disabled={salvando}>
                              Confirmar registro de recusa
                            </Button>
                          </div>
                        )}
                      </>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      className="w-full min-h-[44px]"
                      disabled={baixandoPdf}
                      onClick={async () => {
                        setBaixandoPdf(true);
                        try {
                          await baixarCentralDocumentoClinicoPdf(documentoAtual);
                          toast.success('PDF baixado.');
                        } finally {
                          setBaixandoPdf(false);
                        }
                      }}
                      data-testid="central-btn-baixar-pdf"
                    >
                      {baixandoPdf ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
                      {documentoAtual.status === 'assinatura_paciente_pendente'
                        ? 'Baixar versão assinada pela profissional (PDF)'
                        : 'Baixar PDF oficial assinado'}
                    </Button>
                  </div>
                ) : (
                  /* Revisão final + CTA integrado "Emitir e assinar" */
                  <>
                    {!resolucao.prontoParaEmissao && (
                      <div
                        className="rounded-xl border border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 text-xs text-rose-900 dark:text-rose-200 space-y-2"
                        data-testid="central-bloqueio-obrigatorios"
                      >
                        <p className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          Emissão bloqueada — complete os campos obrigatórios pendentes:
                        </p>
                        <ul className="list-disc pl-5 space-y-0.5">
                          {resolucao.camposObrigatoriosFaltantes.map((c) => (
                            <li key={c.chave}>{c.label}</li>
                          ))}
                          {resolucao.variaveisNaoResolvidas.map((v) => (
                            <li key={v}>Pendência no texto: {v}</li>
                          ))}
                        </ul>
                        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEtapa(2)}>
                          Voltar e completar
                        </Button>
                      </div>
                    )}

                    <div className="rounded-2xl border border-[#E5D7BC] bg-[#FAF6EE] text-[#2F261C] p-4 sm:p-5 space-y-3">
                      <div className="border-b border-[#E5D7BC] pb-2.5">
                        <p className="text-[11px] uppercase tracking-widest text-[#8C6F3E] font-semibold">
                          {clinicaSnapshot.nomeClinica} • {LABELS_GRUPO_DOCUMENTO[grupoPrincipal]}
                        </p>
                        <h3 className="text-base font-bold text-[#2F261C] mt-0.5">{tituloDoc}</h3>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs bg-white/80 rounded-xl p-3 border border-[#EADFCB]">
                        <p><strong>Paciente:</strong> {paciente.nome}</p>
                        {paciente.cpf && <p><strong>CPF:</strong> {paciente.cpf}</p>}
                        <p><strong>Profissional:</strong> {profissionalNome} ({profissionalCro || 'CRO'})</p>
                        <p><strong>Data do procedimento:</strong> {formatarDataBr(dataProcedimento)}</p>
                      </div>

                      <div className="text-xs text-[#33291E]" data-testid="central-preview-texto">
                        <DocumentoClinicoTextoFormatado texto={resolucao.textoRenderizado} />
                      </div>

                      {blocoDeclaracaoEditavel.trim() && (
                        <div className="rounded-xl bg-[#F3EAD8] border border-[#DFCCA8] p-3 text-[11px] leading-relaxed text-[#4B3D2C]">
                          <strong>Declaração:</strong> {blocoDeclaracaoEditavel}
                        </div>
                      )}

                      <p className="text-[10px] text-[#7D6A52]">
                        {LABELS_NIVEL_ASSINATURA.simples_com_trilha_auditoria}. Guarda mínima de 20 anos (Lei 13.787/2018).
                      </p>
                    </div>

                    <label className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 cursor-pointer">
                      <Checkbox
                        checked={revisaoConfirmada}
                        onCheckedChange={(v) => setRevisaoConfirmada(Boolean(v))}
                        data-testid="central-checkbox-revisao"
                      />
                      <span className="text-xs leading-relaxed">
                        <strong>Confirmação clínica obrigatória:</strong> Confirmo que revisei individualmente todo o documento acima para{' '}
                        <strong>{paciente.nome}</strong> e desejo emitir e assinar como profissional responsável.
                      </span>
                    </label>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                      <Button
                        type="button"
                        className="flex-1 min-h-[46px] text-sm font-semibold"
                        disabled={salvando || !revisaoConfirmada || !resolucao.prontoParaEmissao}
                        onClick={() => setSignatureProfOpen(true)}
                        data-testid="central-btn-emitir-e-assinar"
                      >
                        {salvando ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <FileSignature className="h-4 w-4 mr-2" />
                        )}
                        {exigeAssinaturaPac ? 'Emitir e assinar' : 'Emitir, assinar e concluir'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-[46px]"
                        disabled={salvando}
                        onClick={() => persistirRascunho(false)}
                        data-testid="central-btn-salvar-rascunho"
                      >
                        <Save className="h-4 w-4 mr-1.5" />
                        Salvar rascunho
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Rodapé limpo */}
          <div className="px-4 sm:px-6 py-3 border-t border-border/70 bg-background shrink-0 flex items-center justify-between gap-2">
            {etapa > 1 && !jaEmitido ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setEtapa((e) => ((e - 1) as 1 | 2 | 3))}>
                <ArrowLeft className="h-4 w-4 mr-1" />
                Voltar
              </Button>
            ) : (
              <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
            )}

            <div className="flex items-center gap-2">
              {etapa === 2 && !jaEmitido && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={salvando}
                  onClick={() => persistirRascunho(false)}
                  data-testid="central-btn-salvar-rascunho-etapa2"
                >
                  <Save className="h-3.5 w-3.5 mr-1" />
                  Rascunho
                </Button>
              )}
              {etapa === 1 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!tituloDoc}
                  onClick={() => setEtapa(2)}
                  data-testid="central-avancar-1"
                >
                  Continuar <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              )}
              {etapa === 2 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!resolucao.textoAoVivoSemPlaceholdersBrutos.trim()}
                  onClick={() => setEtapa(3)}
                  data-testid="central-avancar-2"
                >
                  Revisar e emitir <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              )}
              {etapa === 3 && jaEmitido && (
                <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
                  Concluir
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Editor Expandido em Tela Cheia */}
      <Dialog open={editorTelaCheia} onOpenChange={setEditorTelaCheia}>
        <DialogContent
          mobileFullScreen
          className="max-w-5xl w-[96vw] h-[92vh] flex flex-col p-0 overflow-hidden"
          data-testid="central-editor-tela-cheia"
        >
          <div className="px-4 sm:px-6 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <DialogTitle className="text-sm sm:text-base truncate">Editor Expandido — {tituloDoc}</DialogTitle>
              <DialogDescription className="text-xs truncate">
                Personalize títulos, parágrafos, negrito (**texto**) e listas (• item).
              </DialogDescription>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => aplicarFormatacao('negrito')}>
                <Bold className="h-3.5 w-3.5 mr-1" />
                Negrito
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => aplicarFormatacao('lista')}>
                <List className="h-3.5 w-3.5 mr-1" />
                Lista
              </Button>
              <Button type="button" size="sm" onClick={() => setEditorTelaCheia(false)}>
                <Minimize2 className="h-3.5 w-3.5 mr-1" />
                Fechar tela cheia
              </Button>
            </div>
          </div>
          <div className="flex-1 p-4 sm:p-6 overflow-hidden">
            <Textarea
              ref={textareaFullRef}
              value={resolucao.textoAoVivoSemPlaceholdersBrutos}
              onChange={(e) => handleEditarTextoManual(e.target.value)}
              className="w-full h-full resize-none text-sm sm:text-base leading-relaxed"
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Assinatura expressa da profissional integrada ao "Emitir e assinar" */}
      <SignatureModal
        isOpen={signatureProfOpen}
        onClose={() => setSignatureProfOpen(false)}
        title="Emitir e Assinar — Profissional Responsável"
        description={`Confirme expressamente sua assinatura para emitir "${tituloDoc}" para ${paciente.nome}.`}
        signerName={profissionalNome || 'Dra. Rosângela Santos Pereira'}
        signerRole="dentista"
        documentType="orientacao"
        onSignatureComplete={(sig) => concluirAssinaturaProf(sig.signature, 'manual')}
      />

      {/* Assinatura presencial do paciente (também sem redigitação cadastral!) */}
      <Dialog open={presencialOpen} onOpenChange={setPresencialOpen}>
        <DialogContent mobileFullScreen className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assinatura Presencial — {tituloDoc}</DialogTitle>
            <DialogDescription>Dados cadastrais já preenchidos automaticamente.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant={tipoAssinante === 'paciente' ? 'default' : 'outline'}
                onClick={() => {
                  setTipoAssinante('paciente');
                  setNomeAssinante(paciente.nome || '');
                }}
              >
                Paciente ({paciente.nome.split(' ')[0]})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={tipoAssinante === 'representante_legal' ? 'default' : 'outline'}
                onClick={() => {
                  setTipoAssinante('representante_legal');
                  setNomeAssinante('');
                }}
              >
                Representante legal
              </Button>
            </div>

            {tipoAssinante === 'paciente' ? (
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs">
                <p><strong>Assinando como:</strong> {paciente.nome}</p>
                {paciente.cpf && <p className="text-muted-foreground">CPF: {paciente.cpf}</p>}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Input value={nomeAssinante} onChange={(e) => setNomeAssinante(e.target.value)} placeholder="Nome completo do representante *" />
                <Input value={parentesco} onChange={(e) => setParentesco(e.target.value)} placeholder="Vínculo / parentesco *" />
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 cursor-pointer">
              <Checkbox checked={cienciaPresencial} onCheckedChange={(v) => setCienciaPresencial(Boolean(v))} />
              <span className="text-xs leading-relaxed">
                Confirmo que li integralmente o documento acima, esclareci minhas dúvidas e manifesto minha concordância livremente.
              </span>
            </label>
            {cienciaPresencial && (
              <DigitalSignature
                title="Rubrica do Paciente / Representante Legal"
                signerName={tipoAssinante === 'paciente' ? paciente.nome : nomeAssinante}
                signerRole="paciente"
                documentType="orientacao"
                onSignatureComplete={handleAssinarPresencial}
                onCancel={() => setPresencialOpen(false)}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CentralDocumentoClinicoModal;
