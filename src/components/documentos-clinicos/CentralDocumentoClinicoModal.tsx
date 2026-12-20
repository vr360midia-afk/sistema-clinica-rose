import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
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
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  Eraser,
  ExternalLink,
  FilePlus2,
  FileSignature,
  FileText,
  FileUp,
  Loader2,
  MessageCircle,
  PenTool,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
  Wand2,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useConfiguracoesContrato } from '@/hooks/useConfiguracoesContrato';
import { useDentistas } from '@/hooks/useDentistas';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useOrcamentos } from '@/hooks/useOrcamentos';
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
// Carregamento sob demanda do Editor Visual Completo (Seção 10 — Desempenho)
const EditorVisualDocumentoClinico = React.lazy(() => import('./EditorVisualDocumentoClinico'));
import { extrairProcedimentosEfetivamenteRealizados } from '@/utils/orientacoesPosEngine';
import { baixarCentralDocumentoClinicoPdf } from '@/utils/centralDocumentosClinicosPdf';
import {
  LABELS_GRUPO_DOCUMENTO,
  LABELS_MODO_ASSINATURA,
  LABELS_NIVEL_ASSINATURA,
  CATALOGO_INICIAL_MODELOS_CLINICOS,
  avaliarVisibilidadeEObrigatoriedadeCampo,
  combinarModelosBiblioteca,
  construirUrlPublicaDocumentoCentral,
  extrairDadosClinicosDeProntuario,
  montarMensagemWhatsAppCentral,
  normalizarCamposClinicosModelo,
  obterLabelStatusCentral,
  resolverVariaveisDocumento,
  sincronizarCampoComTextoManual,
  validarDataDocumentoRetroativo,
  type CampoVariavelModelo,
  type ConfigAssinaturaDocumento,
  type ConfigVisualDocumento,
  type DocumentoClinicoCentral,
  type GrupoDocumentoClinico,
  type ModeloClinicoBiblioteca,
  type ModoAssinaturaDocumento,
  type ModoCriacaoDocumento,
  type OrigemDadoCampo,
} from '@/utils/centralDocumentosClinicosEngine';
import {
  MAPA_ORIGEM_VISUAL,
  STARTERS_DOCUMENTOS_PERSONALIZAVEIS,
  hidratarContextoDocumentoClinico,
  type OpcaoContextualCampo,
} from '@/utils/centralDocumentosPersonalizacaoEngine';
import { importarArquivoParaDocumentoClinico } from '@/utils/documentoImportacaoEngine';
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
  modoCriacaoInicial?: ModoCriacaoDocumento;
  modoRapidoInicial?: boolean;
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
  { id: 1, label: 'Modo / Modelo' },
  { id: 2, label: 'Preencher e Editar' },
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
  modoCriacaoInicial = 'modelo_existente',
  modoRapidoInicial = true,
  procedimentosPreSelecionados,
  prontuarioVinculado,
  dataProcedimentoInicial,
  modeloPreSelecionadoCodigo,
  valoresPrePreenchidos,
  referenciasClinicas,
  onConcluido,
}) => {
  const { prontuarios, consultas, anamneses } = useDentalSystem();
  const { configuracoes } = useConfiguracoes();
  const { configContrato } = useConfiguracoesContrato() as any;
  const { dentistas } = useDentistas();
  const { procedimentos: tratamentos } = useTratamentos(open ? paciente.id : undefined);
  const { orcamentos } = useOrcamentos(open ? paciente.id : undefined);
  const { config: configOrientacoes } = useConfigOrientacoes(open);

  const { modelos, importarBibliotecaCompleta, salvarModelo, alternarFavorito } =
    useBibliotecaModelosClinicos(open);
  const {
    salvarRascunho,
    assinarProfissionalEEmitir,
    emitirSemAssinaturaProfissional,
    uploadAssetPrivadoCentral,
    assinarPacientePresencial,
    registrarRecusaSemAssinatura,
    revogarLinkPublico,
    registrarCompartilhamentoWhatsapp,
  } = useCentralDocumentosClinicos(paciente.id, open);

  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [documentoAtual, setDocumentoAtual] = useState<DocumentoClinicoCentral | null>(null);
  const [modoCriacao, setModoCriacao] = useState<ModoCriacaoDocumento>(modoCriacaoInicial);
  const [modoRapido, setModoRapido] = useState<boolean>(modoRapidoInicial);

  // Etapa 1 — Seleção de modelos / importação / criação do zero
  const [buscaModelo, setBuscaModelo] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState<string>(grupoInicial || 'todos');
  const [filtroOrigemModelo, setFiltroOrigemModelo] = useState<'todos' | 'biblioteca' | 'personalizado' | 'favoritos'>('todos');
  const [modelosSelecionadosIds, setModelosSelecionadosIds] = useState<string[]>([]);
  const [importandoArquivo, setImportandoArquivo] = useState(false);
  const [avisosImportacao, setAvisosImportacao] = useState<string[]>([]);
  const [exigeAssinaturaLivre, setExigeAssinaturaLivre] = useState(true);
  const [grupoLivre, setGrupoLivre] = useState<GrupoDocumentoClinico>('documentacao_complementar');
  const [modoAssinatura, setModoAssinatura] = useState<ModoAssinaturaDocumento>('paciente_e_profissional');
  const [responsavelNome, setResponsavelNome] = useState('');
  const [responsavelCpf, setResponsavelCpf] = useState('');
  const [responsavelParentesco, setResponsavelParentesco] = useState('');
  const [testemunhaNomeInput, setTestemunhaNomeInput] = useState('');
  const [testemunhasLista, setTestemunhasLista] = useState<Array<{ id: string; nome: string; documento?: string; opcional?: boolean }>>([]);

  // Camadas internas (6 camadas + visual A4 + rastreamento de origem de preenchimento)
  const [tituloDoc, setTituloDoc] = useState('');
  const [modeloOriginal, setModeloOriginal] = useState('');
  const [personalizacaoManualAtiva, setPersonalizacaoManualAtiva] = useState(false);
  const [textoManualOverride, setTextoManualOverride] = useState<string | null>(null);
  const [conflitoManual, setConflitoManual] = useState<ConflitoManualPendente | null>(null);
  const [blocoDeclaracaoEditavel, setBlocoDeclaracaoEditavel] = useState('');
  const [valoresVariaveis, setValoresVariaveis] = useState<Record<string, string>>({});
  const [origensCampos, setOrigensCampos] = useState<Record<string, OrigemDadoCampo>>({});
  const [camposEditadosManualmente, setCamposEditadosManualmente] = useState<Set<string>>(() => new Set());
  const [opcoesMultiplas, setOpcoesMultiplas] = useState<Record<string, OpcaoContextualCampo[]>>({});
  const [alertasIndividualizacaoTcle, setAlertasIndividualizacaoTcle] = useState<string[]>([]);
  const [configVisual, setConfigVisual] = useState<ConfigVisualDocumento>({
    usarIdentidadeClinica: true,
    tamanhoFonte: 'normal',
    espacamentoLinhas: 'normal',
    alinhamentoPadrao: 'left',
  });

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
      configVisual?: ConfigVisualDocumento;
    }>;
    conflitoServidor: boolean;
    motivoConflito?: string;
  } | null>(null);
  const [conflitosModelos, setConflitosModelos] = useState<
    Array<{ id: string; descricao: string; modelos: string[] }>
  >([]);

  // UX simplificada & mobile-first (Etapa 2 em 4 blocos A/B/C/D)
  const [cadastroExpandido, setCadastroExpandido] = useState(false);
  const [prePreenchidosExpandidos, setPrePreenchidosExpandidos] = useState(true);
  const [complementaresExpandidos, setComplementaresExpandidos] = useState(false);
  const [assistenteVozExpandido, setAssistenteVozExpandido] = useState(false);
  const [editorCompletoExpandido, setEditorCompletoExpandido] = useState(false);
  const [confirmarRestauracao, setConfirmarRestauracao] = useState(false);
  const [salvandoNovoModelo, setSalvandoNovoModelo] = useState(false);

  const camposManuaisRef = useRef<HTMLDivElement | null>(null);
  const editorSecaoRef = useRef<HTMLDivElement | null>(null);
  const fileImportRef = useRef<HTMLInputElement | null>(null);

  // Etapa 3 — Revisão + Emitir e Assinar + Pós-emissão
  const [revisaoConfirmada, setRevisaoConfirmada] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [signatureProfOpen, setSignatureProfOpen] = useState(false);
  const [presencialOpen, setPresencialOpen] = useState(false);
  const [tipoAssinante, setTipoAssinante] = useState<'paciente' | 'representante_legal'>('paciente');
  const [nomeAssinante, setNomeAssinante] = useState('');
  const [parentesco, setParentesco] = useState('');
  const [cienciaPresencial, setCienciaPresencial] = useState(false);

  // Recusa formal sem simular assinatura
  const [mostrarRecusa, setMostrarRecusa] = useState(false);
  const [motivoRecusa, setMotivoRecusa] = useState('');
  const [contextoRecusa, setContextoRecusa] = useState('');
  const [baixandoPdf, setBaixandoPdf] = useState(false);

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
        modelosSelecionados.map((m) => m.corpoTemplate),
        valoresVariaveis
      );
    }
    return normalizarCamposClinicosModelo([], [modeloOriginal], valoresVariaveis);
  }, [modelosSelecionados, modeloOriginal, valoresVariaveis]);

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

  const executarHidratacaoInteligente = (params: {
    campos: CampoVariavelModelo[];
    grupo: GrupoDocumentoClinico;
    baseValores?: Record<string, string>;
    baseOrigens?: Record<string, OrigemDadoCampo>;
    editadosManuais?: Set<string>;
    incluirSugestoesModelo?: boolean;
    apenasImportarProntuario?: boolean;
  }) => {
    const res = hidratarContextoDocumentoClinico({
      paciente,
      prontuarios,
      prontuarioVinculado: prontuarioMaisRecente,
      anamneses,
      tratamentos,
      orcamentos,
      consultas,
      procedimentosPreSelecionados: procedimentosRealizados,
      valoresAtuais: params.baseValores ?? valoresVariaveis,
      origensAtuais: params.baseOrigens ?? origensCampos,
      camposEditadosManualmente: params.editadosManuais ?? camposEditadosManualmente,
      grupoDocumento: params.grupo,
      camposModelo: params.campos,
      incluirSugestoesModelo: params.incluirSugestoesModelo ?? true,
      apenasImportarProntuario: params.apenasImportarProntuario ?? false,
    });
    setValoresVariaveis(res.valoresHidratados);
    setOrigensCampos(res.origensPorCampo);
    setOpcoesMultiplas(res.opcoesMultiplasPorCampo);
    setAlertasIndividualizacaoTcle(res.alertasIndividualizacaoTcle || []);
    return res;
  };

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

    if (documentoInicial) {
      const meta = parseMetaEdicao(documentoInicial.variaveisPreenchidas);
      const varsLimpas: Record<string, string> = {};
      for (const [k, v] of Object.entries(documentoInicial.variaveisPreenchidas || {})) {
        if (!k.startsWith('__')) varsLimpas[k] = String(v ?? '');
      }

      setDocumentoAtual(documentoInicial);
      setModoCriacao(documentoInicial.modoCriacao || 'modelo_existente');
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
      setOrigensCampos(documentoInicial.origemPreenchimento || {});
      setCamposEditadosManualmente(new Set());
      setOpcoesMultiplas({});
      setAlertasIndividualizacaoTcle([]);
      setConfigVisual(
        documentoInicial.configVisual || {
          usarIdentidadeClinica: true,
          tamanhoFonte: 'normal',
          espacamentoLinhas: 'normal',
          alinhamentoPadrao: 'left',
        }
      );
      setProfissionalNome(documentoInicial.profissionalNome || dentistaPadrao);
      setProfissionalCro(documentoInicial.profissionalCro || croPadrao);
      setDataProcedimento((documentoInicial.dataProcedimento || dataInicialAuto).slice(0, 10));
      setDataRetorno(documentoInicial.dataRetorno ? documentoInicial.dataRetorno.slice(0, 10) : '');
      setRevisaoConfirmada(Boolean(documentoInicial.revisaoClinicaConfirmada));
      setModelosSelecionadosIds((documentoInicial.modelosUtilizados || []).map((m) => m.id));
      setExigeAssinaturaLivre(documentoInicial.exigeAssinaturaPaciente);
      setGrupoLivre(documentoInicial.grupo);
      const cfgAssinDoc = documentoInicial.configVisual?.configAssinatura;
      setModoAssinatura(
        cfgAssinDoc?.modo || (documentoInicial.exigeAssinaturaPaciente ? 'paciente_e_profissional' : 'somente_profissional')
      );
      setResponsavelNome(cfgAssinDoc?.responsavelLegalNome || '');
      setResponsavelCpf(cfgAssinDoc?.responsavelLegalCpf || '');
      setResponsavelParentesco(cfgAssinDoc?.responsavelLegalParentesco || '');
      setTestemunhasLista(cfgAssinDoc?.testemunhas || []);
      setAvisosImportacao([]);
      setEditorCompletoExpandido((documentoInicial.modelosUtilizados || []).length === 0);
      setEtapa(
        documentoInicial.status === 'assinatura_paciente_pendente' ||
          documentoInicial.status === 'concluido' ||
          documentoInicial.status === 'recusa_registrada'
          ? 3
          : 2
      );
    } else {
      setDocumentoAtual(null);
      setModoCriacao(modoCriacaoInicial);
      setModoRapido(modoRapidoInicial);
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
      setValoresVariaveis({ ...(valoresPrePreenchidos || {}) });
      const origInit: Record<string, OrigemDadoCampo> = {};
      for (const k of Object.keys(valoresPrePreenchidos || {})) {
        origInit[k] = 'atendimento_atual';
      }
      setOrigensCampos(origInit);
      setCamposEditadosManualmente(new Set());
      setOpcoesMultiplas({});
      setAlertasIndividualizacaoTcle([]);
      setConfigVisual({
        usarIdentidadeClinica: true,
        tamanhoFonte: 'normal',
        espacamentoLinhas: 'normal',
        alinhamentoPadrao: 'left',
      });
      setExigeAssinaturaLivre(true);
      setGrupoLivre(grupoInicial || 'documentacao_complementar');
      setModoAssinatura('paciente_e_profissional');
      setResponsavelNome('');
      setResponsavelCpf('');
      setResponsavelParentesco('');
      setTestemunhasLista([]);
      setAvisosImportacao([]);
      setRevisaoConfirmada(false);
      setFiltroGrupo(grupoInicial || 'todos');
      setFiltroOrigemModelo('todos');

      if (modoCriacaoInicial === 'avulso') {
        setTituloDoc('Documento Avulso Personalizado');
        setModeloOriginal(STARTERS_DOCUMENTOS_PERSONALIZAVEIS[0].corpoInicial);
        setBlocoDeclaracaoEditavel(STARTERS_DOCUMENTOS_PERSONALIZAVEIS[0].blocoDeclaracao);
        setPersonalizacaoManualAtiva(true);
        setTextoManualOverride(STARTERS_DOCUMENTOS_PERSONALIZAVEIS[0].corpoInicial);
        setEditorCompletoExpandido(true);
        setEtapa(2);
      } else {
        setEditorCompletoExpandido(false);
        setEtapa(1);
      }
    }

    setConflitosModelos([]);
    setConflitoManual(null);
    setCadastroExpandido(!dentistaPadrao.trim());
    setPrePreenchidosExpandidos(true);
    setComplementaresExpandidos(false);
    setAssistenteVozExpandido(false);
    setConfirmarRestauracao(false);
    setMostrarRecusa(false);
    setMotivoRecusa('');
    setContextoRecusa('');
    setNomeAssinante(paciente.nome || '');
    setTipoAssinante('paciente');
    setParentesco('');
    setCienciaPresencial(false);
  }, [open, documentoInicial?.id, modoCriacaoInicial]);

  // Auto-seleção contextual de modelo (ex: MOD-28 ou clique direto na biblioteca)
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
    aplicarSelecaoDeModelos([alvo], true);
  }, [open, documentoInicial, modeloPreSelecionadoCodigo, modelosAtivos]);

  const aplicarSelecaoDeModelos = (escolhidos: ModeloClinicoBiblioteca[], irParaEtapa2 = false) => {
    const comb = combinarModelosBiblioteca(escolhidos);
    setModelosSelecionadosIds(escolhidos.map((x) => x.id));
    setTituloDoc(comb.tituloCombinado);
    setModeloOriginal(comb.corpoCombinado);
    setPersonalizacaoManualAtiva(false);
    setTextoManualOverride(null);
    setConflitoManual(null);
    setBlocoDeclaracaoEditavel(comb.declaracaoCombinada);
    setConflitosModelos(comb.conflitosDetectados);
    setRevisaoConfirmada(false);

    if (escolhidos.length === 1 && escolhidos[0].configVisual) {
      setConfigVisual((prev) => ({ ...prev, ...escolhidos[0].configVisual }));
    }

    if (escolhidos.length > 0) {
      const grupoAlvo = escolhidos[0].grupo;
      const baseVars: Record<string, string> = { ...(valoresPrePreenchidos || {}) };
      const baseOrig: Record<string, OrigemDadoCampo> = {};
      for (const k of Object.keys(baseVars)) baseOrig[k] = 'atendimento_atual';

      executarHidratacaoInteligente({
        campos: comb.camposVariaveisCombinados,
        grupo: grupoAlvo,
        baseValores: baseVars,
        baseOrigens: baseOrig,
        editadosManuais: new Set(),
        incluirSugestoesModelo: true,
      });
      setCamposEditadosManualmente(new Set());
      setEditorCompletoExpandido(comb.camposVariaveisCombinados.length === 0);
    }

    if (comb.conflitosDetectados.length > 0) {
      toast.warning(
        `${comb.conflitosDetectados.length} conflito(s) clínico(s) detectado(s) entre os modelos selecionados.`
      );
    }
    if (irParaEtapa2 && escolhidos.length > 0) {
      setEtapa(2);
    }
  };

  const iniciarDocumentoDoZero = (starterId: string) => {
    const st = STARTERS_DOCUMENTOS_PERSONALIZAVEIS.find((s) => s.id === starterId) || STARTERS_DOCUMENTOS_PERSONALIZAVEIS[0];
    setModoCriacao('do_zero');
    setModelosSelecionadosIds([]);
    setTituloDoc(st.titulo === 'Documento em Branco' ? 'Novo Documento Clínico' : st.titulo);
    setGrupoLivre(st.grupo);
    setExigeAssinaturaLivre(st.exigeAssinaturaPaciente);
    setModeloOriginal(st.corpoInicial);
    setBlocoDeclaracaoEditavel(st.blocoDeclaracao);
    const resolvido = resolverVariaveisDocumento({
      template: st.corpoInicial,
      camposVariaveis: [],
      valores: construirValoresCombinados(valoresVariaveis, dataProcedimento, dataRetorno),
    }).textoAoVivoSemPlaceholdersBrutos;
    setPersonalizacaoManualAtiva(true);
    setTextoManualOverride(resolvido);
    setEditorCompletoExpandido(true);
    setRevisaoConfirmada(false);
    setEtapa(2);
  };

  const handleImportarArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportandoArquivo(true);
    try {
      const res = await importarArquivoParaDocumentoClinico(file);
      let pdfStoragePath: string | undefined;
      if (res.pdfOriginalPreservado) {
        try {
          const up = await uploadAssetPrivadoCentral(file, 'originais');
          pdfStoragePath = up.storagePath;
        } catch {
          // fallback controlado sem bloquear edição em homologação
        }
      }

      setModoCriacao('importado');
      setModelosSelecionadosIds([]);
      setTituloDoc(res.tituloSugerido);
      setGrupoLivre('documentacao_complementar');
      setExigeAssinaturaLivre(true);
      setModoAssinatura('paciente_e_profissional');
      setModeloOriginal(res.conteudoEstruturado);
      setPersonalizacaoManualAtiva(true);
      setTextoManualOverride(res.conteudoEstruturado);
      setBlocoDeclaracaoEditavel(
        'Declaro que li integralmente este documento, conferi seus termos e assino livremente em sinal de ciência.'
      );
      setAvisosImportacao([...(res.avisosPerdaFormatacao || []), ...(res.avisos || [])]);
      if (res.pdfOriginalPreservado) {
        setConfigVisual((prev) => ({
          ...prev,
          pdfOriginalStoragePath: pdfStoragePath,
          pdfOriginalNome: res.pdfOriginalPreservado!.nomeArquivo,
          pdfOriginalTotalPaginas: res.pdfOriginalPreservado!.totalPaginas,
          posicoesAssinaturaPdf: res.pdfOriginalPreservado!.posicoesAssinatura,
        }));
      }
      setEditorCompletoExpandido(true);
      setRevisaoConfirmada(false);
      setEtapa(2);
      toast.success(`Documento "${res.tituloSugerido}" importado com sucesso (${res.totalParagrafos} blocos).`);
      if (res.avisosPerdaFormatacao.length > 0) {
        toast.warning(`${res.avisosPerdaFormatacao.length} aviso(s) de formatação detectado(s) na conversão.`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível importar o documento.');
    } finally {
      setImportandoArquivo(false);
    }
  };

  const construirValoresCombinados = (
    vars: Record<string, string>,
    dataProcIso: string,
    dataRetIso: string
  ): Record<string, string> => {
    const hojeIso = hojeIsoMaceio();
    const dataProcBr = formatarDataBr(dataProcIso);
    const dataRetBr = dataRetIso ? formatarDataBr(dataRetIso) : '';
    const horaAtual = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const nascBr = formatarNascimento(paciente.dataNascimento);
    const idadeCalculada = (() => {
      if (typeof paciente.idade === 'number' && paciente.idade > 0) return `${paciente.idade} anos`;
      if (paciente.dataNascimento) {
        const dt = new Date(paciente.dataNascimento);
        if (!Number.isNaN(dt.getTime())) {
          const anos = Math.floor((Date.now() - dt.getTime()) / (365.25 * 86400000));
          if (anos >= 0 && anos <= 130) return `${anos} anos`;
        }
      }
      return '';
    })();
    const dadosClinicaCompleto = [
      clinicaSnapshot.nomeClinica,
      clinicaSnapshot.cnpj ? `CNPJ ${clinicaSnapshot.cnpj}` : '',
      clinicaSnapshot.telefone || '',
      clinicaSnapshot.endereco || '',
    ]
      .filter(Boolean)
      .join(' • ');

    return {
      ...vars,
      nome_paciente: paciente.nome || '',
      identificacao_paciente: paciente.cpf || paciente.rg || '',
      cpf_paciente: paciente.cpf || '',
      rg_paciente: paciente.rg || '',
      data_nascimento_paciente: nascBr,
      idade_paciente: idadeCalculada,
      endereco_paciente: paciente.endereco || '',
      telefone_paciente: paciente.telefone || '',
      email_paciente: paciente.email || '',
      nome_responsavel_legal: responsavelNome.trim(),
      cpf_responsavel_legal: responsavelCpf.trim(),
      destinatario: paciente.nome || '',
      nome_profissional: profissionalNome.trim(),
      cro_profissional: profissionalCro.trim(),
      nome_clinica: clinicaSnapshot.nomeClinica,
      dados_clinica: dadosClinicaCompleto,
      cnpj_clinica: clinicaSnapshot.cnpj || '',
      telefone_clinica: clinicaSnapshot.telefone || '(82) 99740-0221',
      data_emissao: formatarDataBr(hojeIso),
      data_atual: formatarDataBr(hojeIso),
      data_procedimento: dataProcBr,
      data_atendimento: dataProcBr,
      data_conclusao: dataProcBr,
      data_entrega: dataProcBr,
      data_consulta: dataProcBr,
      data_hora_atendimento: dataProcBr ? `${dataProcBr} às ${horaAtual}` : `${formatarDataBr(hojeIso)} às ${horaAtual}`,
      data_retorno: dataRetBr,
      numero_documento: documentoAtual?.codigoDocumento || 'Será gerado na emissão',
      codigo_documento: documentoAtual?.codigoDocumento || 'Será gerado na emissão',
    };
  };

  const valoresCombinados = useMemo(
    () => construirValoresCombinados(valoresVariaveis, dataProcedimento, dataRetorno),
    [valoresVariaveis, dataProcedimento, dataRetorno, paciente, profissionalNome, profissionalCro, clinicaSnapshot]
  );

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
    const jaSel = modelosSelecionadosIds.includes(m.id);
    const proximosIds = jaSel
      ? modelosSelecionadosIds.filter((id) => id !== m.id)
      : [...modelosSelecionadosIds, m.id];
    const escolhidos = modelosAtivos.filter((x) => proximosIds.includes(x.id));
    aplicarSelecaoDeModelos(escolhidos, false);
  };

  const atualizarCampoClinico = (
    chave: string,
    label: string,
    novoValor: string,
    origemForcada: OrigemDadoCampo = 'manual'
  ) => {
    const valorAnterior = valoresVariaveis[chave] || '';
    const proximosVars = { ...valoresVariaveis, [chave]: novoValor };
    setValoresVariaveis(proximosVars);
    setOrigensCampos((prev) => ({ ...prev, [chave]: origemForcada }));
    if (origemForcada === 'manual') {
      setCamposEditadosManualmente((prev) => {
        const next = new Set(prev);
        next.add(chave);
        return next;
      });
    }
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

  const aplicarCamposDoAssistente = (campos: CampoAplicadoInteligente[]) => {
    if (!campos || campos.length === 0) return;

    const proximosVars = { ...valoresVariaveis };
    const proximasOrigens = { ...origensCampos };
    const novosManuais = new Set(camposEditadosManualmente);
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
        proximasOrigens[item.chave] = 'manual';
        novosManuais.add(item.chave);
        alteracoesParaSync.push({ label: item.label, anterior: ant, novo: item.valor });
      }
    }

    setValoresVariaveis(proximosVars);
    setOrigensCampos(proximasOrigens);
    setCamposEditadosManualmente(novosManuais);
    if (novaDataProc !== dataProcedimento) setDataProcedimento(novaDataProc);
    if (novaDataRet !== dataRetorno) setDataRetorno(novaDataRet);
    setRevisaoConfirmada(false);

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

  // Ações rápidas da Etapa 2 (Item 5 do Complemento)
  const handlePreencherSugestoesModelo = () => {
    const res = executarHidratacaoInteligente({
      campos: camposClinicos,
      grupo: grupoPrincipal,
      incluirSugestoesModelo: true,
      apenasImportarProntuario: false,
    });
    toast.success(
      res.camposAtualizados.length > 0
        ? `${res.camposAtualizados.length} campo(s) preenchido(s) com sugestões do modelo (suas edições manuais foram preservadas).`
        : 'Todos os campos sugeridos já estão preenchidos.'
    );
  };

  const handleImportarProntuario = () => {
    const res = executarHidratacaoInteligente({
      campos: camposClinicos,
      grupo: grupoPrincipal,
      incluirSugestoesModelo: false,
      apenasImportarProntuario: true,
    });
    toast.success(
      res.camposAtualizados.length > 0
        ? `${res.camposAtualizados.length} informação(ões) aproveitada(s) do prontuário/planejamento.`
        : 'Nenhuma informação nova encontrada no prontuário/planejamento além do já preenchido.'
    );
  };

  const handleRestaurarSugestoes = () => {
    const novosVars = { ...valoresVariaveis };
    const novasOrigens = { ...origensCampos };
    let restaurados = 0;
    for (const c of camposClinicos) {
      if (c.textoPadrao?.trim()) {
        novosVars[c.chave] = c.textoPadrao.trim();
        novasOrigens[c.chave] = 'sugestao_modelo';
        restaurados += 1;
      }
    }
    setValoresVariaveis(novosVars);
    setOrigensCampos(novasOrigens);
    setCamposEditadosManualmente(new Set());
    setPersonalizacaoManualAtiva(false);
    setTextoManualOverride(null);
    setRevisaoConfirmada(false);
    toast.success(`${restaurados} sugestão(ões) original(is) do modelo restaurada(s).`);
  };

  const handleLimparOpcionais = () => {
    const novosVars = { ...valoresVariaveis };
    const novasOrigens = { ...origensCampos };
    let limpos = 0;
    for (const c of camposOpcionais) {
      if (novosVars[c.chave]) {
        novosVars[c.chave] = '';
        delete novasOrigens[c.chave];
        limpos += 1;
      }
    }
    setValoresVariaveis(novosVars);
    setOrigensCampos(novasOrigens);
    setRevisaoConfirmada(false);
    toast.info(limpos > 0 ? `${limpos} campo(s) opcional(is) limpo(s).` : 'Nenhum campo opcional preenchido para limpar.');
  };

  const handleSalvarComoNovoModelo = async () => {
    if (!tituloDoc.trim() || !resolucao.textoAoVivoSemPlaceholdersBrutos.trim()) {
      toast.error('Informe título e conteúdo antes de salvar como modelo.');
      return;
    }
    setSalvandoNovoModelo(true);
    try {
      const criado = await salvarModelo({
        codigoCatalogo: `MOD-PERS-${Date.now().toString().slice(-4)}`,
        grupo: grupoPrincipal,
        categoria: 'personalizado',
        categoriaPersonalizada: 'Meus Modelos',
        origemModelo: modoCriacao === 'importado' ? 'importado' : 'personalizado',
        codigoModeloBase: modelosSelecionados[0]?.codigoCatalogo || null,
        modoEmissaoPadrao: camposClinicos.length === 0 ? 'texto_livre' : 'rapido',
        configVisual,
        titulo: `${tituloDoc.trim()} (Personalizado)`,
        subtitulo: configVisual.subtitulo || 'Modelo personalizado criado pela profissional',
        corpoTemplate: personalizacaoManualAtiva && textoManualOverride ? textoManualOverride : modeloOriginal,
        blocoDeclaracao: blocoDeclaracaoEditavel,
        camposVariaveis: camposClinicos.map((c) => ({
          ...c,
          textoPadrao: valoresVariaveis[c.chave]?.trim() || c.textoPadrao,
        })),
        exigeAssinaturaPaciente: exigeAssinaturaPac,
        permiteRecusaSemAssinatura: permiteRecusa,
        bloqueiaRetroativo,
        isModeloInicial: false,
      });
      toast.success(`Modelo "${criado.titulo}" salvo em Meus Modelos (pendente de revisão).`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar como novo modelo.');
    } finally {
      setSalvandoNovoModelo(false);
    }
  };

  const handleEditarTextoManual = (novoTexto: string) => {
    setRevisaoConfirmada(false);
    setPersonalizacaoManualAtiva(true);
    setTextoManualOverride(novoTexto);
    setConflitoManual(null);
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
    documentoAtual?.grupo || modelosSelecionados[0]?.grupo || grupoLivre;
  const codigoCatalogoPrincipal =
    documentoAtual?.codigoCatalogo ||
    modelosSelecionados[0]?.codigoCatalogo ||
    (modoCriacao === 'importado' ? 'MOD-IMPORT' : modoCriacao === 'do_zero' ? 'MOD-ZERO' : 'MOD-AVULSO');
  const configAssinaturaAtual: ConfigAssinaturaDocumento = useMemo(
    () => ({
      modo: modoAssinatura,
      exigeProfissional: modoAssinatura !== 'sem_assinatura' && modoAssinatura !== 'somente_paciente',
      exigePaciente: modoAssinatura !== 'sem_assinatura' && modoAssinatura !== 'somente_profissional',
      exigeResponsavelLegal: modoAssinatura === 'responsavel_legal',
      responsavelLegalNome: responsavelNome.trim() || undefined,
      responsavelLegalCpf: responsavelCpf.trim() || undefined,
      responsavelLegalParentesco: responsavelParentesco.trim() || undefined,
      testemunhas: testemunhasLista,
    }),
    [modoAssinatura, responsavelNome, responsavelCpf, responsavelParentesco, testemunhasLista]
  );

  const configVisualEfetiva: ConfigVisualDocumento = useMemo(
    () => ({
      ...configVisual,
      configAssinatura: configAssinaturaAtual,
    }),
    [configVisual, configAssinaturaAtual]
  );

  const exigeAssinaturaPac =
    documentoAtual?.exigeAssinaturaPaciente ?? configAssinaturaAtual.exigePaciente;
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

  // Separação inteligente dos campos na Etapa 2 em A (Essenciais), B (Previamente preenchidos) e C (Complementares)
  const { camposEssenciaisA, camposPrePreenchidosB, camposComplementaresC, qtdObrigatoriosPendentes } = useMemo(() => {
    const essenciais: CampoVariavelModelo[] = [];
    const prePreenchidos: CampoVariavelModelo[] = [];
    const complementares: CampoVariavelModelo[] = [];
    let pendObrig = 0;

    for (const c of camposClinicos) {
      const estado = avaliarVisibilidadeEObrigatoriedadeCampo(c, valoresVariaveis);
      if (!estado.visivel) continue;
      const val = String(valoresVariaveis[c.chave] || '').trim();
      const temValor = val.length > 0;
      const origem = origensCampos[c.chave];

      if (estado.obrigatorioEfetivo && !temValor) {
        pendObrig += 1;
        essenciais.push(c);
      } else if (estado.obrigatorioEfetivo && temValor) {
        // Campo obrigatório já preenchido aparece no bloco B (ou A se editado) para conferência rápida!
        if (origem && origem !== 'manual') {
          prePreenchidos.push(c);
        } else {
          essenciais.push(c);
        }
      } else if (temValor) {
        prePreenchidos.push(c);
      } else if (c.grupoVisual === 'essencial') {
        essenciais.push(c);
      } else {
        complementares.push(c);
      }
    }

    return {
      camposEssenciaisA: essenciais,
      camposPrePreenchidosB: prePreenchidos,
      camposComplementaresC: complementares,
      qtdObrigatoriosPendentes: pendObrig,
    };
  }, [camposClinicos, valoresVariaveis, origensCampos]);

  // Chave isolada (sessionStorage) para rascunho automático seguro
  const chaveRascunhoDoc = useMemo(() => {
    if (!clinicaId || !user?.id || !paciente?.id) return null;
    return {
      clinicaId,
      userId: user.id,
      escopo: 'documento_clinico' as const,
      entidadeId: `${paciente.id}:${documentoInicial?.id || 'novo'}`,
    };
  }, [clinicaId, user?.id, paciente?.id, documentoInicial?.id]);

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
      configVisual?: ConfigVisualDocumento;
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

  useEffect(() => {
    if (!open || !chaveRascunhoDoc || etapa < 2) return;
    if (
      documentoAtual &&
      !['rascunho', 'revisao_pendente', 'assinatura_profissional_pendente'].includes(documentoAtual.status)
    ) {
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
          configVisual,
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
    configVisual,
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
        modoCriacao,
        configVisual: configVisualEfetiva,
        origemPreenchimento: origensCampos,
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
      new Set(
        [
          ...(doc.sessoesIds || []),
          ...(referenciasClinicas?.sessoesIds || []),
          ...(doc.sessaoId ? [doc.sessaoId] : []),
          ...(referenciasClinicas?.sessaoId ? [referenciasClinicas.sessaoId] : []),
        ].filter(Boolean)
      )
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
      } catch {}
    }
    if (prontId) {
      try {
        await (supabase as any)
          .from('prontuarios')
          .update({ documento_ciencia_id: doc.id })
          .eq('id', prontId);
      } catch {}
    }
  };

  const acionarEmissaoConformeAssinatura = async () => {
    if (!validacaoRetroativo.permitido) {
      toast.error(validacaoRetroativo.mensagem);
      setEtapa(2);
      return;
    }
    if (!resolucao.prontoParaEmissao) {
      toast.error('Complete os campos obrigatórios pendentes antes de emitir.');
      setEtapa(2);
      return;
    }
    if (!revisaoConfirmada) {
      toast.error('Confirme a revisão antes de emitir o documento.');
      return;
    }
    if (modoAssinatura === 'responsavel_legal' && !responsavelNome.trim()) {
      toast.error('Informe o nome do responsável legal na configuração de assinaturas.');
      return;
    }

    if (modoAssinatura === 'sem_assinatura' || modoAssinatura === 'somente_paciente') {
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
        const emitido = await emitirSemAssinaturaProfissional({
          documento: {
            ...base,
            textoRenderizado: resolucao.textoRenderizado,
            blocoDeclaracao: blocoDeclaracaoEditavel,
            revisaoClinicaConfirmada: true,
            configVisual: configVisualEfetiva,
          },
          modo: modoAssinatura,
        });
        setDocumentoAtual(emitido);
        setEtapa(3);
        await sincronizarReferenciasAssinatura(emitido);
        onConcluido?.(emitido);
        toast.success(
          modoAssinatura === 'sem_assinatura'
            ? `Documento ${emitido.codigoDocumento} emitido e arquivado sem necessidade de assinatura!`
            : `Documento ${emitido.codigoDocumento} emitido — pronto para assinatura do paciente!`
        );
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao emitir documento.');
      } finally {
        setSalvando(false);
      }
      return;
    }

    setSignatureProfOpen(true);
  };

  const concluirAssinaturaProf = async (sigData: string, metodo: 'manual' | 'autorizada_automatica') => {
    if (!validacaoRetroativo.permitido) {
      toast.error(validacaoRetroativo.mensagem);
      setEtapa(2);
      return;
    }
    if (!resolucao.prontoParaEmissao) {
      toast.error('Complete os campos obrigatórios pendentes antes de emitir e assinar.');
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
          configVisual,
        },
        assinaturaData: sigData,
        assinanteNome: profissionalNome.trim() || base.profissionalNome,
        cro: profissionalCro.trim() || base.profissionalCro,
        metodo,
      });
      setDocumentoAtual(emitido);
      setSignatureProfOpen(false);
      setEtapa(3);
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
      if (filtroOrigemModelo === 'biblioteca' && !m.isModeloInicial) return false;
      if (filtroOrigemModelo === 'personalizado' && m.isModeloInicial) return false;
      if (filtroOrigemModelo === 'favoritos' && !m.favorito) return false;
      if (q) {
        const alvo = `${m.codigoCatalogo} ${m.titulo} ${m.categoriaPersonalizada || ''} ${(m.palavrasChave || []).join(' ')}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [modelosAtivos, buscaModelo, filtroGrupo, filtroOrigemModelo]);

  const jaEmitido =
    documentoAtual?.status === 'assinatura_paciente_pendente' ||
    documentoAtual?.status === 'concluido' ||
    documentoAtual?.status === 'recusa_registrada';

  const pendenciasCadastro: string[] = [];
  if (!profissionalNome.trim()) pendenciasCadastro.push('Profissional responsável');
  if (!clinicaSnapshot.telefone?.trim()) pendenciasCadastro.push('Telefone da clínica');

  const camposAutoEditor = useMemo(
    () => [
      { chave: 'nome_paciente', rotulo: 'Nome do paciente', valorAtual: valoresCombinados.nome_paciente },
      { chave: 'cpf_paciente', rotulo: 'CPF do paciente', valorAtual: valoresCombinados.cpf_paciente },
      { chave: 'rg_paciente', rotulo: 'RG do paciente', valorAtual: valoresCombinados.rg_paciente },
      { chave: 'data_nascimento_paciente', rotulo: 'Data de nascimento', valorAtual: valoresCombinados.data_nascimento_paciente },
      { chave: 'idade_paciente', rotulo: 'Idade do paciente', valorAtual: valoresCombinados.idade_paciente },
      { chave: 'endereco_paciente', rotulo: 'Endereço do paciente', valorAtual: valoresCombinados.endereco_paciente },
      { chave: 'telefone_paciente', rotulo: 'Telefone do paciente', valorAtual: valoresCombinados.telefone_paciente },
      { chave: 'email_paciente', rotulo: 'E-mail do paciente', valorAtual: valoresCombinados.email_paciente },
      { chave: 'nome_responsavel_legal', rotulo: 'Nome do responsável legal', valorAtual: valoresCombinados.nome_responsavel_legal },
      { chave: 'cpf_responsavel_legal', rotulo: 'CPF do responsável legal', valorAtual: valoresCombinados.cpf_responsavel_legal },
      { chave: 'nome_profissional', rotulo: 'Nome da profissional', valorAtual: valoresCombinados.nome_profissional },
      { chave: 'cro_profissional', rotulo: 'CRO da profissional', valorAtual: valoresCombinados.cro_profissional },
      { chave: 'dados_clinica', rotulo: 'Dados da clínica', valorAtual: valoresCombinados.dados_clinica },
      { chave: 'cnpj_clinica', rotulo: 'CNPJ da clínica', valorAtual: valoresCombinados.cnpj_clinica },
      { chave: 'procedimentos_realizados', rotulo: 'Procedimentos', valorAtual: valoresCombinados.procedimentos_realizados },
      { chave: 'regiao_tratada', rotulo: 'Elementos dentários', valorAtual: valoresCombinados.regiao_tratada },
      { chave: 'data_procedimento', rotulo: 'Data do atendimento', valorAtual: valoresCombinados.data_procedimento },
      { chave: 'data_emissao', rotulo: 'Data atual', valorAtual: valoresCombinados.data_emissao },
      { chave: 'numero_documento', rotulo: 'Número do documento', valorAtual: valoresCombinados.numero_documento },
    ],
    [valoresCombinados]
  );

  // Renderizador padronizado de campo com selo visual de origem e seletor de múltiplos registros
  const renderCampoInput = (campo: CampoVariavelModelo) => {
    const estado = avaliarVisibilidadeEObrigatoriedadeCampo(campo, valoresVariaveis);
    const valor = valoresVariaveis[campo.chave] || '';
    const preenchido = Boolean(valor.trim());
    const origem = origensCampos[campo.chave];
    const origemVisual = origem ? MAPA_ORIGEM_VISUAL[origem] : null;
    const multiplas = opcoesMultiplas[campo.chave] || [];

    return (
      <div
        key={campo.chave}
        className={`space-y-1.5 ${campo.tipo === 'textarea' ? 'sm:col-span-2' : ''}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <Label className="text-xs flex items-center gap-1">
            <span>{campo.label}</span>
            {estado.obrigatorioEfetivo && <span className="text-rose-600 font-bold">*</span>}
          </Label>
          {preenchido && origemVisual && (
            <Badge
              variant="outline"
              className={`text-[10px] py-0 px-1.5 font-medium ${origemVisual.badgeClass}`}
              data-testid={`badge-origem-${campo.chave}`}
            >
              {origemVisual.label}
            </Badge>
          )}
        </div>

        {campo.tipo === 'selecao' && campo.opcoes && campo.opcoes.length > 0 ? (
          <Select
            value={valor}
            onValueChange={(v) => atualizarCampoClinico(campo.chave, campo.label, v, 'manual')}
          >
            <SelectTrigger className="h-9 text-xs" data-testid={`central-var-${campo.chave}`}>
              <SelectValue placeholder={campo.placeholder || 'Selecione...'} />
            </SelectTrigger>
            <SelectContent>
              {campo.opcoes.map((op) => (
                <SelectItem key={op} value={op} className="text-xs">
                  {op}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : campo.tipo === 'checkbox' ? (
          <label className="flex items-center gap-2 rounded-lg border border-border p-2.5 text-xs cursor-pointer">
            <Checkbox
              checked={valor === 'Sim'}
              onCheckedChange={(v) => atualizarCampoClinico(campo.chave, campo.label, v ? 'Sim' : '', 'manual')}
              data-testid={`central-var-${campo.chave}`}
            />
            <span>{campo.placeholder || campo.label}</span>
          </label>
        ) : campo.tipo === 'data' ? (
          <Input
            type="date"
            value={valor}
            onChange={(e) => atualizarCampoClinico(campo.chave, campo.label, e.target.value, 'manual')}
            className={estado.obrigatorioEfetivo && !preenchido ? 'border-amber-400/80' : ''}
            data-testid={`central-var-${campo.chave}`}
          />
        ) : campo.tipo === 'textarea' ? (
          <Textarea
            rows={2}
            value={valor}
            onChange={(e) => atualizarCampoClinico(campo.chave, campo.label, e.target.value, 'manual')}
            placeholder={campo.placeholder}
            className={estado.obrigatorioEfetivo && !preenchido ? 'border-amber-400/80' : ''}
            data-testid={`central-var-${campo.chave}`}
          />
        ) : (
          <Input
            value={valor}
            onChange={(e) => atualizarCampoClinico(campo.chave, campo.label, e.target.value, 'manual')}
            placeholder={campo.placeholder}
            className={estado.obrigatorioEfetivo && !preenchido ? 'border-amber-400/80' : ''}
            data-testid={`central-var-${campo.chave}`}
          />
        )}

        {/* Seletor rápido quando houver múltiplos procedimentos ou registros conflitantes */}
        {multiplas.length > 1 && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5" data-testid={`opcoes-multiplas-${campo.chave}`}>
            <span className="text-[10px] text-muted-foreground">Selecionar registro:</span>
            {multiplas.slice(0, 5).map((op) => {
              const ativo = valor.trim() === op.valor.trim();
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => atualizarCampoClinico(campo.chave, campo.label, op.valor, op.origem)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] transition-colors max-w-full truncate ${
                    ativo
                      ? 'border-primary bg-primary/10 text-primary font-semibold'
                      : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                  }`}
                  title={`${op.rotuloOrigem}${op.detalhe ? ` (${op.detalhe})` : ''}: ${op.valor}`}
                >
                  {op.rotuloOrigem}: {op.valor.slice(0, 38)}
                  {op.valor.length > 38 ? '…' : ''}
                </button>
              );
            })}
          </div>
        )}

        {campo.textoAjuda && !preenchido && (
          <p className="text-[10px] text-muted-foreground leading-snug">{campo.textoAjuda}</p>
        )}
      </div>
    );
  };

  return (
    <>
      <input
        ref={fileImportRef}
        type="file"
        accept=".docx,.pdf,.txt,.md,.html,.htm"
        className="hidden"
        onChange={handleImportarArquivo}
      />

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          mobileFullScreen
          className="max-w-4xl sm:max-h-[93vh] flex flex-col p-0 overflow-hidden"
          data-testid="modal-central-documento-clinico"
        >
          {/* Header compacto + Modo Emissão Rápida + Stepper */}
          <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-border/70 bg-background shrink-0 space-y-2.5">
            <div className="flex items-start justify-between gap-2 pr-8">
              <DialogHeader className="text-left space-y-0.5 min-w-0">
                <DialogTitle className="text-base sm:text-lg flex items-center gap-2 flex-wrap">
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
                  {etapa >= 2 && tituloDoc ? ` • ${tituloDoc}` : ''}
                </DialogDescription>
              </DialogHeader>

              {!jaEmitido && (
                <button
                  type="button"
                  onClick={() => setModoRapido((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors shrink-0 ${
                    modoRapido
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-border bg-muted/40 text-muted-foreground'
                  }`}
                  title="Alternar Modo de Emissão Rápida"
                  data-testid="btn-toggle-modo-rapido"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{modoRapido ? 'Emissão Rápida' : 'Modo Guiado'}</span>
                </button>
              )}
            </div>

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
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium min-h-[36px] transition-colors ${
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

          {/* Corpo com rolagem */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {/* ============================================================== */}
            {/* ETAPA 1: 4 MODOS DE CRIAÇÃO + BIBLIOTECA / MEUS MODELOS        */}
            {/* ============================================================== */}
            {etapa === 1 && (
              <div className="space-y-4" data-testid="central-step-1">
                {/* 4 Modos de Criação */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-testid="central-modos-criacao">
                  <button
                    type="button"
                    onClick={() => setModoCriacao('modelo_existente')}
                    className={`rounded-xl border p-2.5 text-left transition-all space-y-1 ${
                      modoCriacao === 'modelo_existente'
                        ? 'border-primary bg-primary/10 shadow-xs'
                        : 'border-border/70 bg-card hover:bg-muted/30'
                    }`}
                    data-testid="modo-criar-modelo-existente"
                  >
                    <BookOpen className="h-4 w-4 text-amber-600" />
                    <p className="text-xs font-semibold">Usar modelo</p>
                    <p className="text-[10px] text-muted-foreground leading-tight">26 modelos + meus modelos</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModoCriacao('do_zero')}
                    className={`rounded-xl border p-2.5 text-left transition-all space-y-1 ${
                      modoCriacao === 'do_zero'
                        ? 'border-primary bg-primary/10 shadow-xs'
                        : 'border-border/70 bg-card hover:bg-muted/30'
                    }`}
                    data-testid="modo-criar-do-zero"
                  >
                    <FilePlus2 className="h-4 w-4 text-emerald-600" />
                    <p className="text-xs font-semibold">Criar do zero</p>
                    <p className="text-[10px] text-muted-foreground leading-tight">Em branco ou termo simples</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setModoCriacao('avulso');
                      iniciarDocumentoDoZero('em_branco');
                      setModoCriacao('avulso');
                      setTituloDoc('Documento Avulso para Assinatura');
                    }}
                    className={`rounded-xl border p-2.5 text-left transition-all space-y-1 ${
                      modoCriacao === 'avulso'
                        ? 'border-primary bg-primary/10 shadow-xs'
                        : 'border-border/70 bg-card hover:bg-muted/30'
                    }`}
                    data-testid="modo-criar-avulso"
                  >
                    <PenTool className="h-4 w-4 text-blue-600" />
                    <p className="text-xs font-semibold">Documento avulso</p>
                    <p className="text-[10px] text-muted-foreground leading-tight">Rápido para este paciente</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setModoCriacao('importado');
                      fileImportRef.current?.click();
                    }}
                    disabled={importandoArquivo}
                    className={`rounded-xl border p-2.5 text-left transition-all space-y-1 ${
                      modoCriacao === 'importado'
                        ? 'border-primary bg-primary/10 shadow-xs'
                        : 'border-border/70 bg-card hover:bg-muted/30'
                    }`}
                    data-testid="modo-criar-importar"
                  >
                    {importandoArquivo ? (
                      <Loader2 className="h-4 w-4 animate-spin text-purple-600" />
                    ) : (
                      <FileUp className="h-4 w-4 text-purple-600" />
                    )}
                    <p className="text-xs font-semibold">Importar arquivo</p>
                    <p className="text-[10px] text-muted-foreground leading-tight">DOCX, PDF, TXT ou HTML</p>
                  </button>
                </div>

                {/* Conteúdo do Modo A — Criar do Zero */}
                {modoCriacao === 'do_zero' && (
                  <div className="space-y-3" data-testid="painel-criar-do-zero">
                    <p className="text-xs text-muted-foreground">
                      Escolha um ponto de partida limpo com identidade visual da clínica — sem campos clínicos obrigatórios desnecessários:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {STARTERS_DOCUMENTOS_PERSONALIZAVEIS.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => iniciarDocumentoDoZero(st.id)}
                          className="rounded-xl border border-border/80 bg-card hover:border-primary hover:bg-primary/5 p-3.5 text-left transition-all space-y-1"
                          data-testid={`starter-doc-${st.id}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-foreground">{st.titulo}</p>
                            <Badge variant="secondary" className="text-[10px]">
                              {st.categoriaPersonalizada}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">{st.subtitulo}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Conteúdo do Modo D — Importar */}
                {modoCriacao === 'importado' && (
                  <div className="rounded-xl border border-dashed border-purple-500/40 bg-purple-50/30 dark:bg-purple-950/15 p-6 text-center space-y-3">
                    <FileUp className="h-8 w-8 mx-auto text-purple-600" />
                    <div>
                      <p className="text-sm font-semibold">Importar documento existente (100% local)</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Envie um arquivo .docx, .pdf, .txt, .md ou .html para converter automaticamente para o Editor Visual A4 pronto para assinatura.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={importandoArquivo}
                      onClick={() => fileImportRef.current?.click()}
                    >
                      {importandoArquivo ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <FileUp className="h-4 w-4 mr-1.5" />}
                      Selecionar arquivo do dispositivo
                    </Button>
                  </div>
                )}

                {/* Conteúdo do Modo B — Utilizar modelo existente */}
                {modoCriacao === 'modelo_existente' && (
                  <div className="space-y-3">
                    {/* Subfiltros rápidos de origem */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'todos', label: `Todos (${modelosAtivos.length})` },
                          { id: 'favoritos', label: `Favoritos (${modelosAtivos.filter((m) => m.favorito).length})` },
                          { id: 'biblioteca', label: `Biblioteca padrão (${modelosAtivos.filter((m) => m.isModeloInicial).length})` },
                          { id: 'personalizado', label: `Meus modelos (${modelosAtivos.filter((m) => !m.isModeloInicial).length})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFiltroOrigemModelo(tab.id)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                            filtroOrigemModelo === tab.id
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="relative">
                        <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                          value={buscaModelo}
                          onChange={(e) => setBuscaModelo(e.target.value)}
                          placeholder="Buscar modelo (clareamento, lentes, siso, recusa...)"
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
                      <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
                        {modelosFiltradosLista.map((m) => {
                          const sel = modelosSelecionadosIds.includes(m.id);
                          const qtdSugestoes = (m.camposVariaveis || []).filter((c) => Boolean(c.textoPadrao)).length;
                          return (
                            <div
                              key={m.id}
                              className={`w-full rounded-xl border p-3 transition-colors flex items-start justify-between gap-2 ${
                                sel ? 'border-primary bg-primary/5' : 'border-border/70 bg-card hover:bg-muted/30'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => alternarSelecaoModelo(m)}
                                className="flex-1 text-left min-w-0 space-y-0.5"
                                data-testid={`central-select-modelo-${m.codigoCatalogo}`}
                              >
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                    {m.codigoCatalogo}
                                  </span>
                                  <Badge variant="outline" className="text-[10px]">
                                    {LABELS_GRUPO_DOCUMENTO[m.grupo]}
                                  </Badge>
                                  {!m.isModeloInicial && (
                                    <Badge variant="secondary" className="text-[10px]">
                                      Personalizado
                                    </Badge>
                                  )}
                                  {qtdSugestoes > 0 && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                                    >
                                      Pré-preenchido ({qtdSugestoes})
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-sm font-medium text-foreground">{m.titulo}</p>
                                {m.subtitulo && <p className="text-[11px] text-muted-foreground">{m.subtitulo}</p>}
                              </button>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => alternarFavorito(m.id, !m.favorito)}
                                  className="p-1.5 rounded-lg hover:bg-muted"
                                  title={m.favorito ? 'Remover favorito' : 'Favoritar'}
                                >
                                  <Star
                                    className={`h-3.5 w-3.5 ${
                                      m.favorito ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground'
                                    }`}
                                  />
                                </button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={sel ? 'default' : 'outline'}
                                  className="h-7 text-xs px-2.5"
                                  onClick={() => {
                                    if (modoRapido) {
                                      aplicarSelecaoDeModelos([m], true);
                                    } else {
                                      alternarSelecaoModelo(m);
                                    }
                                  }}
                                  data-testid={`central-usar-rapido-${m.codigoCatalogo}`}
                                >
                                  {modoRapido ? (
                                    <>
                                      <Zap className="h-3 w-3 mr-1" />
                                      Usar
                                    </>
                                  ) : sel ? (
                                    '✓ Selecionado'
                                  ) : (
                                    'Selecionar'
                                  )}
                                </Button>
                              </div>
                            </div>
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
              </div>
            )}

            {/* ============================================================== */}
            {/* ETAPA 2: PREENCHIMENTO INTELIGENTE SIMPLIFICADO (A / B / C / D) */}
            {/* ============================================================== */}
            {etapa === 2 && (
              <div className="space-y-4" data-testid="central-step-2">
                {/* Banner de rascunho seguro */}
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
                        className="h-7 text-xs"
                        onClick={() => {
                          const p = rascunhoPendenteRecuperacao.envelope.payload;
                          if (p.tituloDoc) setTituloDoc(p.tituloDoc);
                          if (p.dataProcedimento) setDataProcedimento(p.dataProcedimento);
                          if (p.dataRetorno !== undefined) setDataRetorno(p.dataRetorno);
                          if (p.valoresVariaveis) setValoresVariaveis(p.valoresVariaveis);
                          if (p.configVisual) setConfigVisual(p.configVisual);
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

                {/* Alertas de data retroativa (TCLE bloqueio rigoroso vs registro tardio auditado) */}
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

                {/* Barra de Ações Inteligentes da Etapa 2 (Item 5 do Complemento) */}
                <div
                  className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-muted/25 p-2"
                  data-testid="central-barra-acoes-etapa2"
                >
                  {camposClinicos.length > 0 && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={handlePreencherSugestoesModelo}
                        data-testid="btn-acao-sugestoes-modelo"
                      >
                        <Sparkles className="h-3.5 w-3.5 mr-1 text-amber-600" />
                        Sugestões do modelo
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={handleImportarProntuario}
                        data-testid="btn-acao-importar-prontuario"
                      >
                        <Database className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                        Importar do prontuário
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-[11px]"
                        onClick={handleRestaurarSugestoes}
                        data-testid="btn-acao-restaurar-sugestoes"
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        Restaurar sugestões
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-[11px]"
                        onClick={handleLimparOpcionais}
                        data-testid="btn-acao-limpar-opcionais"
                      >
                        <Eraser className="h-3.5 w-3.5 mr-1" />
                        Limpar opcionais
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => {
                      setEditorCompletoExpandido(true);
                      requestAnimationFrame(() =>
                        editorSecaoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      );
                    }}
                    data-testid="btn-acao-editar-completo"
                  >
                    <FileText className="h-3.5 w-3.5 mr-1 text-blue-600" />
                    Editar documento completo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px] ml-auto"
                    disabled={salvandoNovoModelo}
                    onClick={handleSalvarComoNovoModelo}
                    data-testid="btn-acao-salvar-como-modelo"
                  >
                    {salvandoNovoModelo ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <BookMarked className="h-3.5 w-3.5 mr-1 text-amber-600" />
                    )}
                    Salvar como novo modelo
                  </Button>
                </div>

                {/* Dados cadastrais resumidos (recolhíveis) */}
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
                    className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left min-h-[40px]"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          pendenciasCadastro.length > 0 ? 'text-amber-600' : 'text-emerald-600'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">
                          Cadastro e profissional preenchidos automaticamente
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {paciente.nome}
                          {paciente.cpf ? ` • CPF ${paciente.cpf}` : ''} • {profissionalNome}
                          {profissionalCro ? ` (${profissionalCro})` : ''}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px] bg-sky-500/10 text-sky-700 border-sky-500/30 shrink-0 hidden sm:inline-flex">
                      Cadastro do paciente
                    </Badge>
                    {cadastroExpandido ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                  </button>

                  {cadastroExpandido && (
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-border/60 space-y-2.5 text-xs">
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
                        {modelosSelecionados.length === 0 && (
                          <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <Checkbox
                                checked={exigeAssinaturaLivre}
                                onCheckedChange={(v) => setExigeAssinaturaLivre(Boolean(v))}
                              />
                              <span>Exige assinatura do paciente</span>
                            </label>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* ========================================================== */}
                {/* BLOCO A: INFORMAÇÕES ESSENCIAIS                            */}
                {/* ========================================================== */}
                <div
                  ref={camposManuaisRef}
                  className="rounded-xl border border-border/80 bg-card p-3.5 space-y-3"
                  data-testid="central-campos-obrigatorios"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-xs font-bold text-foreground uppercase tracking-wide">
                      A. Informações essenciais
                    </p>
                    <Badge
                      variant={qtdObrigatoriosPendentes === 0 ? 'secondary' : 'outline'}
                      className={`text-[10px] ${
                        qtdObrigatoriosPendentes === 0
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40'
                      }`}
                      data-testid="central-contador-pendencias-obrigatorias"
                    >
                      {qtdObrigatoriosPendentes === 0
                        ? '✓ 0 pendências obrigatórias'
                        : `${qtdObrigatoriosPendentes} campo(s) obrigatório(s) pendente(s)`}
                    </Badge>
                  </div>

                  {grupoPrincipal === 'consentimento_previo' &&
                    alertasIndividualizacaoTcle.length > 0 &&
                    (!String(valoresVariaveis.diagnostico || '').trim() ||
                      !String(valoresVariaveis.regiao_tratada || valoresVariaveis.elementos_dentarios || '').trim()) && (
                      <div
                        className="rounded-lg border border-amber-500/35 bg-amber-50/40 dark:bg-amber-950/20 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 space-y-1"
                        data-testid="alerta-individualizacao-tcle"
                      >
                        <p className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          Individualização clínica recomendada neste TCLE
                        </p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                          {alertasIndividualizacaoTcle.map((msg, idx) => (
                            <li key={idx}>{msg}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                  {/* Data ÚNICA do procedimento + Data de retorno opcional */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="central-data-procedimento-unica" className="text-xs font-semibold">
                        Data do procedimento / documento <span className="text-rose-600">*</span>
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

                  {camposEssenciaisA.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {camposEssenciaisA.map(renderCampoInput)}
                    </div>
                  )}
                </div>

                {/* ========================================================== */}
                {/* BLOCO B: INFORMAÇÕES PREVIAMENTE PREENCHIDAS               */}
                {/* ========================================================== */}
                {camposPrePreenchidosB.length > 0 && (
                  <div
                    className="rounded-xl border border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/15"
                    data-testid="central-bloco-pre-preenchidos"
                  >
                    <button
                      type="button"
                      onClick={() => setPrePreenchidosExpandidos((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left min-h-[42px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span className="text-xs font-bold text-foreground uppercase tracking-wide">
                          B. Informações previamente preenchidas ({camposPrePreenchidosB.length})
                        </span>
                        <span className="text-[11px] text-muted-foreground hidden sm:inline">
                          — revise ou edite somente o necessário
                        </span>
                      </div>
                      {prePreenchidosExpandidos ? (
                        <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                      )}
                    </button>
                    {prePreenchidosExpandidos && (
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-emerald-500/20 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {camposPrePreenchidosB.map(renderCampoInput)}
                      </div>
                    )}
                  </div>
                )}

                {/* ========================================================== */}
                {/* BLOCO C: INFORMAÇÕES COMPLEMENTARES (RECOLHÍVEL)           */}
                {/* ========================================================== */}
                {(camposComplementaresC.length > 0 || camposClinicos.length > 0) && (
                  <div className="space-y-2">
                    {camposComplementaresC.length > 0 && (
                      <div className="rounded-xl border border-border/70 bg-muted/15" data-testid="central-bloco-complementares">
                        <button
                          type="button"
                          onClick={() => setComplementaresExpandidos((v) => !v)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-muted-foreground hover:text-foreground min-h-[40px]"
                          data-testid="central-toggle-opcionais"
                        >
                          <span>
                            C. Informações complementares opcionais ({camposComplementaresC.length})
                          </span>
                          {complementaresExpandidos ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                        {complementaresExpandidos && (
                          <div className="px-3.5 pb-3.5 pt-2 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {camposComplementaresC.map(renderCampoInput)}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Assistente local texto/áudio recolhível */}
                    {camposClinicos.length > 0 && (
                      <div className="rounded-xl border border-border/60 bg-muted/10">
                        <button
                          type="button"
                          onClick={() => setAssistenteVozExpandido((v) => !v)}
                          className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Wand2 className="h-3.5 w-3.5 text-primary" />
                            Organizar relato clínico por texto ou áudio local (opcional)
                          </span>
                          {assistenteVozExpandido ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </button>
                        {assistenteVozExpandido && (
                          <div className="p-2.5 pt-0">
                            <PreenchimentoClinicoInteligentePanel
                              grupoDocumento={grupoPrincipal}
                              codigoCatalogo={codigoCatalogoPrincipal}
                              camposModelo={camposClinicos}
                              usaDataRetorno={usaDataRetorno}
                              valoresAtuais={valoresVariaveis}
                              dataProcedimentoAtualIso={dataProcedimento}
                              dataRetornoAtualIso={dataRetorno}
                              onAplicarCampos={aplicarCamposDoAssistente}
                            />
                          </div>
                        )}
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

                {/* ========================================================== */}
                {/* BLOCO D: PRÉ-VISUALIZAÇÃO DO DOCUMENTO & EDITOR VISUAL     */}
                {/* ========================================================== */}
                <div ref={editorSecaoRef} className="space-y-2" data-testid="central-bloco-preview-editor">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-foreground uppercase tracking-wide">
                        D. Pré-visualização e Editor Visual do Documento
                      </p>
                      <Badge
                        variant={personalizacaoManualAtiva ? 'secondary' : 'outline'}
                        className="text-[10px]"
                        data-testid="central-badge-modo-texto"
                      >
                        {personalizacaoManualAtiva ? 'Personalizado manualmente' : 'Atualizado em tempo real'}
                      </Badge>
                    </div>
                    {modelosSelecionados.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => setEditorCompletoExpandido((v) => !v)}
                      >
                        {editorCompletoExpandido ? 'Ver somente prévia A4' : 'Abrir barra de edição completa'}
                      </Button>
                    )}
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

                  {avisosImportacao.length > 0 && (
                    <div
                      className="rounded-xl border border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/25 p-3 text-xs text-amber-950 dark:text-amber-200 space-y-1"
                      data-testid="central-avisos-importacao"
                    >
                      <p className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                        Avisos da importação / conversão do arquivo:
                      </p>
                      {avisosImportacao.map((av, i) => (
                        <p key={i}>• {av}</p>
                      ))}
                    </div>
                  )}

                  {editorCompletoExpandido || modelosSelecionados.length === 0 ? (
                    <Suspense
                      fallback={
                        <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2 rounded-xl border border-dashed">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Carregando editor visual sob demanda...
                        </div>
                      }
                    >
                      <EditorVisualDocumentoClinico
                        titulo={tituloDoc}
                        onTituloChange={modelosSelecionados.length === 0 ? setTituloDoc : undefined}
                        texto={resolucao.textoAoVivoSemPlaceholdersBrutos}
                        onTextoChange={handleEditarTextoManual}
                        configVisual={configVisualEfetiva}
                        onConfigVisualChange={setConfigVisual}
                        blocoDeclaracao={blocoDeclaracaoEditavel}
                        onBlocoDeclaracaoChange={setBlocoDeclaracaoEditavel}
                        clinicaSnapshot={clinicaSnapshot}
                        pacienteNome={paciente.nome}
                        pacienteCpf={paciente.cpf}
                        profissionalNome={profissionalNome}
                        profissionalCro={profissionalCro}
                        dataProcedimentoBr={formatarDataBr(dataProcedimento)}
                        exigeAssinaturaPaciente={exigeAssinaturaPac}
                        personalizacaoManualAtiva={personalizacaoManualAtiva}
                        onSolicitarRestauracao={() => setConfirmarRestauracao(true)}
                        camposAutomaticosDisponiveis={camposAutoEditor}
                        onUploadImagemPrivada={(file) => uploadAssetPrivadoCentral(file, 'imagens')}
                        textareaTestId="central-texto-integral"
                      />
                    </Suspense>
                  ) : (
                    <div className="rounded-2xl border border-[#E5D7BC] bg-[#FAF6EE] text-[#2F261C] p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 border-b border-[#E5D7BC] pb-2">
                        <div>
                          <p className="text-[10px] uppercase tracking-widest text-[#8C6F3E] font-semibold">
                            {clinicaSnapshot.nomeClinica} • Prévia ao vivo A4
                          </p>
                          <h4 className="text-sm font-bold text-[#2F261C]">{tituloDoc}</h4>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs bg-white border-[#DFCCA8]"
                          onClick={() => setEditorCompletoExpandido(true)}
                        >
                          <PenTool className="h-3 w-3 mr-1" />
                          Editar texto
                        </Button>
                      </div>
                      <div className="text-xs text-[#33291E] max-h-60 overflow-y-auto pr-1" data-testid="central-preview-texto-etapa2">
                        <DocumentoClinicoTextoFormatado
                          texto={resolucao.textoRenderizado || resolucao.textoAoVivoSemPlaceholdersBrutos}
                          configVisual={configVisual}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* ========================================================== */}
                {/* CONFIGURAÇÃO DAS ASSINATURAS (SEÇÃO 6 — 7 MODOS)           */}
                {/* ========================================================== */}
                {!jaEmitido && (
                  <div
                    className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-3 text-xs"
                    data-testid="central-configuracao-assinaturas"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                        <FileSignature className="h-3.5 w-3.5 text-amber-600" />
                        Configuração das Assinaturas
                      </p>
                      <span className="text-[10px] text-muted-foreground">
                        Assinatura eletrônica simples com trilha de auditoria (não ICP-Brasil)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px]">Signatários principais</Label>
                        <Select
                          value={modoAssinatura}
                          onValueChange={(v: ModoAssinaturaDocumento) => {
                            setModoAssinatura(v);
                            setExigeAssinaturaLivre(v !== 'sem_assinatura' && v !== 'somente_profissional');
                            if (v === 'responsavel_legal') {
                              setTipoAssinante('representante_legal');
                            } else {
                              setTipoAssinante('paciente');
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs bg-background" data-testid="select-modo-assinatura">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(Object.entries(LABELS_MODO_ASSINATURA) as Array<[ModoAssinaturaDocumento, string]>).map(
                              ([k, lbl]) => (
                                <SelectItem key={k} value={k} className="text-xs">
                                  {lbl}
                                </SelectItem>
                              )
                            )}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px]">Testemunha opcional (adicionar)</Label>
                        <div className="flex gap-1.5">
                          <Input
                            className="h-8 text-xs bg-background"
                            value={testemunhaNomeInput}
                            onChange={(e) => setTestemunhaNomeInput(e.target.value)}
                            placeholder="Nome da testemunha (opcional)"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs shrink-0"
                            onClick={() => {
                              if (!testemunhaNomeInput.trim()) return;
                              setTestemunhasLista((prev) => [
                                ...prev,
                                { id: `test_${Date.now().toString(36)}`, nome: testemunhaNomeInput.trim(), opcional: true },
                              ]);
                              setTestemunhaNomeInput('');
                            }}
                          >
                            + Incluir
                          </Button>
                        </div>
                      </div>
                    </div>

                    {modoAssinatura === 'responsavel_legal' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/20 p-2.5">
                        <div className="space-y-1">
                          <Label className="text-[11px]">Nome do responsável legal *</Label>
                          <Input
                            className="h-8 text-xs bg-background"
                            value={responsavelNome}
                            onChange={(e) => {
                              setResponsavelNome(e.target.value);
                              setNomeAssinante(e.target.value);
                            }}
                            placeholder="Nome completo"
                            data-testid="input-responsavel-legal-nome"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">CPF do responsável</Label>
                          <Input
                            className="h-8 text-xs bg-background"
                            value={responsavelCpf}
                            onChange={(e) => setResponsavelCpf(e.target.value)}
                            placeholder="000.000.000-00"
                            data-testid="input-responsavel-legal-cpf"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Vínculo / parentesco *</Label>
                          <Input
                            className="h-8 text-xs bg-background"
                            value={responsavelParentesco}
                            onChange={(e) => {
                              setResponsavelParentesco(e.target.value);
                              setParentesco(e.target.value);
                            }}
                            placeholder="Mãe, Pai, Tutor..."
                            data-testid="input-responsavel-legal-vinculo"
                          />
                        </div>
                      </div>
                    )}

                    {testemunhasLista.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {testemunhasLista.map((t) => (
                          <Badge key={t.id} variant="secondary" className="text-[11px] gap-1.5">
                            <span>Testemunha: {t.nome}</span>
                            <button
                              type="button"
                              onClick={() => setTestemunhasLista((prev) => prev.filter((x) => x.id !== t.id))}
                              className="text-muted-foreground hover:text-destructive"
                            >
                              ×
                            </button>
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ========================================================== */}
                {/* MODO DE EMISSÃO RÁPIDA — CONFIRMAÇÃO E ASSINATURA DIRETA   */}
                {/* ========================================================== */}
                {modoRapido && !jaEmitido && (
                  <div
                    className="rounded-2xl border border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-3"
                    data-testid="central-emissao-rapida-box"
                  >
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <Checkbox
                        checked={revisaoConfirmada}
                        onCheckedChange={(v) => setRevisaoConfirmada(Boolean(v))}
                        data-testid="central-checkbox-revisao-rapida"
                      />
                      <span className="text-xs leading-relaxed">
                        <strong>Confirmação clínica obrigatória:</strong> Revise e confirme que o conteúdo acima (incluindo sugestões do modelo) está adequado para <strong>{paciente.nome}</strong> antes de emitir.
                      </span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Button
                        type="button"
                        className="flex-1 min-h-[44px] font-semibold"
                        disabled={salvando || !revisaoConfirmada || !resolucao.prontoParaEmissao || !validacaoRetroativo.permitido}
                        onClick={acionarEmissaoConformeAssinatura}
                        data-testid="central-btn-emitir-rapido"
                      >
                        {salvando ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <FileSignature className="h-4 w-4 mr-2" />
                        )}
                        {modoAssinatura === 'sem_assinatura'
                          ? 'Emitir e arquivar (sem assinatura)'
                          : modoAssinatura === 'somente_paciente'
                            ? 'Emitir para assinatura do paciente'
                            : exigeAssinaturaPac
                              ? 'Emitir e assinar agora'
                              : 'Emitir, assinar e concluir'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* ETAPA 3: REVISAR, EMITIR E ASSINAR + AÇÕES PÓS-ASSINATURA      */}
            {/* ============================================================== */}
            {etapa === 3 && (
              <div className="space-y-4" data-testid="central-step-3">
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
                        {configVisual.subtitulo && (
                          <p className="text-xs italic text-[#6B5A45]">{configVisual.subtitulo}</p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs bg-white/80 rounded-xl p-3 border border-[#EADFCB]">
                        <p><strong>Paciente:</strong> {paciente.nome}</p>
                        {paciente.cpf && <p><strong>CPF:</strong> {paciente.cpf}</p>}
                        <p><strong>Profissional:</strong> {profissionalNome} ({profissionalCro || 'CRO'})</p>
                        <p><strong>Data do procedimento:</strong> {formatarDataBr(dataProcedimento)}</p>
                      </div>

                      <div className="text-xs text-[#33291E]" data-testid="central-preview-texto">
                        <DocumentoClinicoTextoFormatado texto={resolucao.textoRenderizado} configVisual={configVisual} />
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
                        onClick={acionarEmissaoConformeAssinatura}
                        data-testid="central-btn-emitir-e-assinar"
                      >
                        {salvando ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <FileSignature className="h-4 w-4 mr-2" />
                        )}
                        {modoAssinatura === 'sem_assinatura'
                          ? 'Emitir e concluir (sem assinatura)'
                          : modoAssinatura === 'somente_paciente'
                            ? 'Emitir para assinatura do paciente'
                            : exigeAssinaturaPac
                              ? 'Emitir e assinar'
                              : 'Emitir, assinar e concluir'}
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

      {/* Assinatura da profissional */}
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

      {/* Assinatura presencial do paciente */}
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
                <Input
                  value={nomeAssinante}
                  onChange={(e) => setNomeAssinante(e.target.value)}
                  placeholder="Nome completo do representante *"
                />
                <Input
                  value={parentesco}
                  onChange={(e) => setParentesco(e.target.value)}
                  placeholder="Vínculo / parentesco *"
                />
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
