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
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileSignature,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  PenTool,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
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
import { extrairProcedimentosEfetivamenteRealizados } from '@/utils/orientacoesPosEngine';
import { baixarCentralDocumentoClinicoPdf } from '@/utils/centralDocumentosClinicosPdf';
import {
  LABELS_GRUPO_DOCUMENTO,
  LABELS_NIVEL_ASSINATURA,
  LABELS_STATUS_CENTRAL,
  combinarModelosBiblioteca,
  construirUrlPublicaDocumentoCentral,
  montarMensagemWhatsAppCentral,
  resolverVariaveisDocumento,
  type DocumentoClinicoCentral,
  type GrupoDocumentoClinico,
  type ModeloClinicoBiblioteca,
} from '@/utils/centralDocumentosClinicosEngine';
import type { Paciente } from '@/types';

interface CentralDocumentoClinicoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  paciente: Paciente;
  documentoInicial?: DocumentoClinicoCentral | null;
  grupoInicial?: GrupoDocumentoClinico;
  procedimentosPreSelecionados?: Array<{ id: string; nome: string; dataRealizacao?: string; origem?: string }>;
  onConcluido?: (doc: DocumentoClinicoCentral) => void;
}

const ETAPAS = [
  { id: 1, label: 'Modelo' },
  { id: 2, label: 'Preencher' },
  { id: 3, label: 'Revisar' },
  { id: 4, label: 'Emitir' },
] as const;

const formatarDataBr = (iso?: string | null): string => {
  if (!iso) return '';
  const p = String(iso).slice(0, 10);
  const [y, m, d] = p.split('-');
  return y && m && d ? `${d}/${m}/${y}` : p;
};

const limparTelefoneWhatsapp = (tel?: string | null): string => {
  const digits = String(tel || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
};

const CentralDocumentoClinicoModal: React.FC<CentralDocumentoClinicoModalProps> = ({
  open,
  onOpenChange,
  paciente,
  documentoInicial,
  grupoInicial,
  procedimentosPreSelecionados,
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

  const [etapa, setEtapa] = useState<1 | 2 | 3 | 4>(1);
  const [documentoAtual, setDocumentoAtual] = useState<DocumentoClinicoCentral | null>(null);

  // Etapa 1 — Seleção de modelos
  const [buscaModelo, setBuscaModelo] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState<string>(grupoInicial || 'todos');
  const [modelosSelecionadosIds, setModelosSelecionadosIds] = useState<string[]>([]);

  // Etapa 2 — Preenchimento dinâmico + personalização integral
  const [tituloDoc, setTituloDoc] = useState('');
  const [corpoTemplateEditavel, setCorpoTemplateEditavel] = useState('');
  const [blocoDeclaracaoEditavel, setBlocoDeclaracaoEditavel] = useState('');
  const [valoresVariaveis, setValoresVariaveis] = useState<Record<string, string>>({});
  const [profissionalNome, setProfissionalNome] = useState('');
  const [profissionalCro, setProfissionalCro] = useState('');
  const [dataProcedimento, setDataProcedimento] = useState(() => new Date().toISOString().split('T')[0]);
  const [dataRetorno, setDataRetorno] = useState('');
  const [conflitos, setConflitos] = useState<Array<{ id: string; descricao: string; modelos: string[] }>>([]);

  // Ditado local (100% navegador, zero IA externa, zero armazenamento de áudio)
  const [gravandoAudio, setGravandoAudio] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Etapa 3 — Revisão clínica
  const [revisaoConfirmada, setRevisaoConfirmada] = useState(false);

  // Etapa 4 — Emissão, Assinaturas e Recusa Formal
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

  const camposVariaveisAtuais = useMemo(() => {
    if (modelosSelecionados.length > 0) {
      return combinarModelosBiblioteca(modelosSelecionados).camposVariaveisCombinados;
    }
    return [];
  }, [modelosSelecionados]);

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
      telefone: paciente.telefone || '',
      dataNascimento: paciente.dataNascimento || '',
    }),
    [paciente]
  );

  // Inicialização ao abrir
  useEffect(() => {
    if (!open) return;

    const dentistaPadrao =
      configContrato?.dentistaResponsavelContrato ||
      dentistas.find((d) => d.ativo)?.nome ||
      'Dra. Rosângela Santos Pereira';
    const croPadrao =
      configContrato?.croResponsavelContrato || dentistas.find((d) => d.ativo)?.cro || 'CRO-AL 06267';

    const hojeIso = new Date().toISOString().split('T')[0];
    const procsTexto = procedimentosRealizados.map((p) => p.nome).join(', ');

    if (documentoInicial) {
      setDocumentoAtual(documentoInicial);
      setTituloDoc(documentoInicial.titulo);
      setCorpoTemplateEditavel(documentoInicial.textoRenderizado);
      setBlocoDeclaracaoEditavel(documentoInicial.blocoDeclaracao || '');
      setValoresVariaveis(documentoInicial.variaveisPreenchidas || {});
      setProfissionalNome(documentoInicial.profissionalNome || dentistaPadrao);
      setProfissionalCro(documentoInicial.profissionalCro || croPadrao);
      setDataProcedimento((documentoInicial.dataProcedimento || hojeIso).slice(0, 10));
      setDataRetorno(documentoInicial.dataRetorno ? documentoInicial.dataRetorno.slice(0, 10) : '');
      setRevisaoConfirmada(Boolean(documentoInicial.revisaoClinicaConfirmada));
      setModelosSelecionadosIds((documentoInicial.modelosUtilizados || []).map((m) => m.id));
      setEtapa(
        documentoInicial.status === 'assinatura_paciente_pendente' ||
          documentoInicial.status === 'concluido' ||
          documentoInicial.status === 'recusa_registrada'
          ? 4
          : 2
      );
    } else {
      setDocumentoAtual(null);
      setModelosSelecionadosIds([]);
      setTituloDoc('');
      setCorpoTemplateEditavel('');
      setBlocoDeclaracaoEditavel('');
      setProfissionalNome(dentistaPadrao);
      setProfissionalCro(croPadrao);
      setDataProcedimento(hojeIso);
      setDataRetorno('');
      setValoresVariaveis({
        nome_paciente: paciente.nome || '',
        identificacao_paciente: paciente.cpf || '',
        nome_profissional: dentistaPadrao,
        cro_profissional: croPadrao,
        nome_clinica: clinicaSnapshot.nomeClinica,
        telefone_clinica: clinicaSnapshot.telefone || '(82) 99740-0221',
        data_emissao: formatarDataBr(hojeIso),
        data_procedimento: formatarDataBr(hojeIso),
        data_conclusao: formatarDataBr(hojeIso),
        data_entrega: formatarDataBr(hojeIso),
        data_hora_atendimento: new Date().toLocaleString('pt-BR'),
        destinatario: paciente.nome || '',
        procedimentos_realizados: procsTexto,
      });
      setRevisaoConfirmada(false);
      setFiltroGrupo(grupoInicial || 'todos');
      setEtapa(1);
    }

    setConflitos([]);
    setMostrarRecusa(false);
    setMotivoRecusa('');
    setContextoRecusa('');
    setNomeAssinante(paciente.nome || '');
    setTipoAssinante('paciente');
    setParentesco('');
    setCienciaPresencial(false);

    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, [open, documentoInicial?.id]);

  const alternarSelecaoModelo = (m: ModeloClinicoBiblioteca) => {
    setModelosSelecionadosIds((prev) => {
      const proximos = prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id];
      const escolhidos = modelosAtivos.filter((x) => proximos.includes(x.id));
      const comb = combinarModelosBiblioteca(escolhidos);
      setTituloDoc(comb.tituloCombinado);
      setCorpoTemplateEditavel(comb.corpoCombinado);
      setBlocoDeclaracaoEditavel(comb.declaracaoCombinada);
      setConflitos(comb.conflitosDetectados);
      setRevisaoConfirmada(false);
      if (comb.conflitosDetectados.length > 0) {
        toast.warning(`${comb.conflitosDetectados.length} conflito(s) clínico(s) detectado(s) entre os modelos selecionados.`);
      }
      return proximos;
    });
  };

  // Valores combinados para resolução de {{...}}
  const valoresCombinados = useMemo(
    () => ({
      ...valoresVariaveis,
      nome_paciente: paciente.nome || '',
      identificacao_paciente: paciente.cpf || '',
      nome_profissional: profissionalNome,
      cro_profissional: profissionalCro,
      nome_clinica: clinicaSnapshot.nomeClinica,
      telefone_clinica: valoresVariaveis.telefone_clinica || clinicaSnapshot.telefone || '',
      data_procedimento: valoresVariaveis.data_procedimento || formatarDataBr(dataProcedimento),
      data_retorno: dataRetorno ? formatarDataBr(dataRetorno) : valoresVariaveis.data_retorno || '',
    }),
    [valoresVariaveis, paciente, profissionalNome, profissionalCro, clinicaSnapshot, dataProcedimento, dataRetorno]
  );

  const resolucao = useMemo(
    () =>
      resolverVariaveisDocumento({
        template: corpoTemplateEditavel,
        camposVariaveis: camposVariaveisAtuais,
        valores: valoresCombinados,
      }),
    [corpoTemplateEditavel, camposVariaveisAtuais, valoresCombinados]
  );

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

  const alternarDitadoLocal = () => {
    if (gravandoAudio) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setGravandoAudio(false);
      return;
    }
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) {
      toast.error('Ditado por voz não suportado neste navegador. Edite o texto diretamente.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'pt-BR';
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (ev: any) => {
        let trecho = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) trecho += `${ev.results[i][0].transcript.trim()}. `;
        }
        if (trecho) {
          setCorpoTemplateEditavel((prev) => `${prev}\n${trecho.trim()}`);
          setRevisaoConfirmada(false);
        }
      };
      rec.onerror = () => setGravandoAudio(false);
      rec.onend = () => setGravandoAudio(false);
      recognitionRef.current = rec;
      rec.start();
      setGravandoAudio(true);
      toast.info('Ditado local iniciado (zero envio externo, áudio não armazenado).');
    } catch {
      setGravandoAudio(false);
    }
  };

  const persistirRascunho = async (silencioso = false): Promise<DocumentoClinicoCentral | null> => {
    if (!tituloDoc.trim() || !corpoTemplateEditavel.trim()) {
      toast.error('Selecione um modelo ou informe o conteúdo do documento.');
      return null;
    }
    setSalvando(true);
    try {
      const salvo = await salvarRascunho({
        id: documentoAtual?.status === 'rascunho' || documentoAtual?.status === 'revisao_pendente' ? documentoAtual.id : undefined,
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
        variaveisPreenchidas: valoresCombinados,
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
      });
      setDocumentoAtual(salvo);
      if (!silencioso) toast.success(`Rascunho ${salvo.codigoDocumento} salvo.`);
      return salvo;
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar rascunho.');
      return null;
    } finally {
      setSalvando(false);
    }
  };

  const concluirAssinaturaProf = async (sigData: string, metodo: 'manual' | 'autorizada_automatica') => {
    if (!resolucao.prontoParaEmissao) {
      toast.error('Preencha todos os campos clínicos obrigatórios antes de emitir.');
      setEtapa(2);
      return;
    }
    if (!revisaoConfirmada) {
      toast.error('Confirme a revisão clínica na Etapa 3 antes de assinar.');
      setEtapa(3);
      return;
    }
    setSalvando(true);
    try {
      let base = documentoAtual;
      if (!base || base.status === 'rascunho' || base.status === 'revisao_pendente') {
        base = await persistirRascunho(true);
      }
      if (!base) return;
      const emitido = await assinarProfissionalEEmitir({
        documento: { ...base, revisaoClinicaConfirmada: true },
        assinaturaData: sigData,
        assinanteNome: profissionalNome.trim() || base.profissionalNome,
        cro: profissionalCro.trim() || base.profissionalCro,
        metodo,
      });
      setDocumentoAtual(emitido);
      onConcluido?.(emitido);
      toast.success(
        emitido.status === 'concluido'
          ? `Registro clínico ${emitido.codigoDocumento} concluído e arquivado em PDF!`
          : `Documento ${emitido.codigoDocumento} assinado pela profissional e pronto para o paciente!`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Erro na assinatura profissional.');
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
    if (!nomeAssinante.trim()) {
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
        assinanteNome: nomeAssinante.trim(),
        tipoAssinante,
        representanteParentesco: tipoAssinante === 'representante_legal' ? parentesco.trim() : null,
      });
      setDocumentoAtual(done);
      setPresencialOpen(false);
      onConcluido?.(done);
      toast.success('Assinatura presencial concluída e PDF arquivado com guarda mínima de 20 anos!');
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

  const handleWhatsapp = async () => {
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

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          mobileFullScreen
          className="max-w-3xl sm:max-h-[92vh] flex flex-col p-0 overflow-hidden"
          data-testid="modal-central-documento-clinico"
        >
          {/* Header + Stepper 4 etapas */}
          <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-border/70 bg-background shrink-0 space-y-3">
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

            <div className="grid grid-cols-4 gap-1.5">
              {ETAPAS.map((st) => {
                const ativo = etapa === st.id;
                const done = etapa > st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={jaEmitido && st.id < 4}
                    onClick={() => {
                      if (jaEmitido && st.id < 4) return;
                      if (st.id === 2 && !tituloDoc) return;
                      if (st.id === 3 && !corpoTemplateEditavel.trim()) return;
                      if (st.id === 4 && (!revisaoConfirmada || !resolucao.prontoParaEmissao)) return;
                      setEtapa(st.id);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium min-h-[38px] ${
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

          {/* Corpo */}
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
                      placeholder="Buscar modelo (TCLE, siso, recusa, protocolo...)"
                      className="pl-9"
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
                      Importar 25 modelos agora
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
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

                {conflitos.length > 0 && (
                  <div
                    className="rounded-xl border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-950 dark:text-amber-200 space-y-1"
                    data-testid="central-alerta-conflitos"
                  >
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Conflitos clínicos detectados ({conflitos.length})
                    </p>
                    {conflitos.map((c) => (
                      <p key={c.id}>• {c.descricao}</p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ETAPA 2: PREENCHER VARIÁVEIS DINÂMICAS + EDITAR INTEGRALMENTE */}
            {etapa === 2 && (
              <div className="space-y-4" data-testid="central-step-2">
                {bloqueiaRetroativo && (
                  <div className="rounded-xl border border-blue-500/40 bg-blue-50/60 dark:bg-blue-950/25 p-3 text-xs text-blue-950 dark:text-blue-200 flex items-start gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
                    <p>
                      <strong>Consentimento Prévio (CFO Art. 11, X):</strong> Este TCLE deve ser esclarecido e assinado <strong>antes</strong> da execução do procedimento, nunca de forma retroativa.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs font-semibold">Título do documento *</Label>
                    <Input value={tituloDoc} onChange={(e) => setTituloDoc(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Profissional responsável *</Label>
                    <Input value={profissionalNome} onChange={(e) => setProfissionalNome(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">CRO</Label>
                    <Input value={profissionalCro} onChange={(e) => setProfissionalCro(e.target.value)} />
                  </div>
                </div>

                {/* Variáveis dinâmicas {{...}} */}
                {camposVariaveisAtuais.length > 0 && (
                  <div className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-3.5">
                    <p className="text-xs font-semibold text-foreground">
                      Campos clínicos do modelo (* obrigatórios para emissão; opcionais vazios são ocultados)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {camposVariaveisAtuais.map((campo) => (
                        <div
                          key={campo.chave}
                          className={`space-y-1 ${campo.tipo === 'textarea' ? 'sm:col-span-2' : ''}`}
                        >
                          <Label className="text-xs">
                            {campo.label}
                            {campo.obrigatorio ? (
                              <span className="text-rose-600 ml-0.5">*</span>
                            ) : (
                              <span className="text-muted-foreground ml-1">(opcional)</span>
                            )}
                          </Label>
                          {campo.tipo === 'textarea' ? (
                            <Textarea
                              rows={2}
                              value={valoresVariaveis[campo.chave] || ''}
                              onChange={(e) => {
                                setRevisaoConfirmada(false);
                                setValoresVariaveis((v) => ({ ...v, [campo.chave]: e.target.value }));
                              }}
                              placeholder={campo.placeholder}
                              data-testid={`central-var-${campo.chave}`}
                            />
                          ) : (
                            <Input
                              value={valoresVariaveis[campo.chave] || ''}
                              onChange={(e) => {
                                setRevisaoConfirmada(false);
                                setValoresVariaveis((v) => ({ ...v, [campo.chave]: e.target.value }));
                              }}
                              placeholder={campo.placeholder}
                              data-testid={`central-var-${campo.chave}`}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Editor integral + ditado local */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-semibold">Texto integral personalizável</Label>
                    <Button
                      type="button"
                      size="sm"
                      variant={gravandoAudio ? 'destructive' : 'outline'}
                      className="h-7 text-xs"
                      onClick={alternarDitadoLocal}
                    >
                      {gravandoAudio ? <MicOff className="h-3.5 w-3.5 mr-1" /> : <Mic className="h-3.5 w-3.5 mr-1" />}
                      {gravandoAudio ? 'Parar ditado' : 'Ditar complemento (local)'}
                    </Button>
                  </div>
                  <Textarea
                    rows={7}
                    value={corpoTemplateEditavel}
                    onChange={(e) => {
                      setRevisaoConfirmada(false);
                      setCorpoTemplateEditavel(e.target.value);
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Declaração / manifestação de vontade</Label>
                  <Textarea
                    rows={3}
                    value={blocoDeclaracaoEditavel}
                    onChange={(e) => {
                      setRevisaoConfirmada(false);
                      setBlocoDeclaracaoEditavel(e.target.value);
                    }}
                  />
                </div>
              </div>
            )}

            {/* ETAPA 3: REVISAR E VALIDAR VARIÁVEIS OBRIGATÓRIAS */}
            {etapa === 3 && (
              <div className="space-y-4" data-testid="central-step-3">
                {!resolucao.prontoParaEmissao && (
                  <div
                    className="rounded-xl border border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 text-xs text-rose-900 dark:text-rose-200 space-y-1"
                    data-testid="central-bloqueio-obrigatorios"
                  >
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Emissão bloqueada — preencha os campos clínicos obrigatórios pendentes:
                    </p>
                    <ul className="list-disc pl-5">
                      {resolucao.camposObrigatoriosFaltantes.map((c) => (
                        <li key={c.chave}>{c.label}</li>
                      ))}
                      {resolucao.variaveisNaoResolvidas.map((v) => (
                        <li key={v}>Variável não resolvida: {`{{${v}}}`}</li>
                      ))}
                    </ul>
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
                    <p><strong>Profissional:</strong> {profissionalNome} ({profissionalCro || 'CRO'})</p>
                  </div>

                  <div
                    className="text-xs leading-relaxed whitespace-pre-wrap text-[#33291E]"
                    data-testid="central-preview-texto"
                  >
                    {resolucao.textoRenderizado}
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
                    <strong>Confirmação clínica obrigatória:</strong> Confirmo que revisei individualmente todo o conteúdo clínico acima para <strong>{paciente.nome}</strong> e autorizo a emissão do documento.
                  </span>
                </label>
              </div>
            )}

            {/* ETAPA 4: EMITIR, ASSINAR, RECUSA FORMAL E COMPARTILHAR */}
            {etapa === 4 && (
              <div className="space-y-4" data-testid="central-step-4">
                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs text-muted-foreground">Status oficial</span>
                    <Badge data-testid="central-status-badge">
                      {documentoAtual ? LABELS_STATUS_CENTRAL[documentoAtual.status] : 'Pronto para emissão'}
                    </Badge>
                  </div>
                  {documentoAtual && (
                    <p className="text-xs text-muted-foreground">
                      Código <strong className="font-mono text-foreground">{documentoAtual.codigoDocumento}</strong> • v{documentoAtual.versao} • Guarda mínima até {formatarDataBr(documentoAtual.retencaoMinimaAte)}
                    </p>
                  )}
                </div>

                {!jaEmitido && (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
                    <p className="text-sm font-semibold flex items-center gap-2">
                      <FileSignature className="h-4 w-4 text-primary" />
                      {exigeAssinaturaPac
                        ? 'Assinatura da profissional responsável para liberação ao paciente'
                        : 'Assinatura da profissional responsável (registro clínico interno)'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        onClick={() => setSignatureProfOpen(true)}
                        disabled={salvando || !revisaoConfirmada || !resolucao.prontoParaEmissao}
                        data-testid="central-btn-assinar-prof"
                      >
                        <PenTool className="h-4 w-4 mr-1.5" />
                        {exigeAssinaturaPac ? 'Assinar e emitir' : 'Assinar e concluir registro'}
                      </Button>
                      <Button type="button" variant="outline" disabled={salvando} onClick={() => persistirRascunho(false)}>
                        <Save className="h-4 w-4 mr-1.5" />
                        Salvar rascunho
                      </Button>
                    </div>
                  </div>
                )}

                {documentoAtual && jaEmitido && (
                  <div className="space-y-3">
                    {documentoAtual.status === 'assinatura_paciente_pendente' && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <Button
                            type="button"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white min-h-[44px]"
                            onClick={handleWhatsapp}
                            disabled={!linkPublico}
                          >
                            <MessageCircle className="h-4 w-4 mr-2" />
                            Enviar pelo WhatsApp
                          </Button>
                          <Button
                            type="button"
                            className="min-h-[44px]"
                            onClick={() => {
                              setCienciaPresencial(false);
                              setPresencialOpen(true);
                            }}
                          >
                            <UserCheck className="h-4 w-4 mr-2" />
                            Assinatura presencial
                          </Button>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {linkPublico && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={async () => {
                                  await navigator.clipboard.writeText(linkPublico);
                                  toast.success('Link copiado!');
                                }}
                              >
                                <Copy className="h-3.5 w-3.5 mr-1.5" />
                                Copiar link
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => window.open(linkPublico, '_blank', 'noopener,noreferrer')}
                              >
                                <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                                Abrir página pública
                              </Button>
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
                            </>
                          )}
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
                      className="w-full"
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
                    >
                      {baixandoPdf ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
                      Baixar PDF oficial
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Rodapé */}
          <div className="px-4 sm:px-6 py-3 border-t border-border/70 bg-background shrink-0 flex items-center justify-between gap-2">
            {etapa > 1 && !jaEmitido ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setEtapa((e) => ((e - 1) as any))}>
                <ArrowLeft className="h-4 w-4 mr-1" />
                Voltar
              </Button>
            ) : (
              <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
            )}

            <div className="flex items-center gap-2">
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
                  disabled={!corpoTemplateEditavel.trim()}
                  onClick={() => setEtapa(3)}
                  data-testid="central-avancar-2"
                >
                  Revisar documento <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              )}
              {etapa === 3 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!revisaoConfirmada || !resolucao.prontoParaEmissao}
                  onClick={() => setEtapa(4)}
                  data-testid="central-avancar-3"
                >
                  Ir para emissão <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              )}
              {etapa === 4 && jaEmitido && (
                <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
                  Concluir
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <SignatureModal
        isOpen={signatureProfOpen}
        onClose={() => setSignatureProfOpen(false)}
        title="Assinatura da Profissional Responsável"
        description={`Assine como responsável técnico para emitir "${tituloDoc}".`}
        signerName={profissionalNome || 'Dra. Rosângela Santos Pereira'}
        signerRole="dentista"
        documentType="orientacao"
        onSignatureComplete={(sig) => concluirAssinaturaProf(sig.signature, 'manual')}
      />

      <Dialog open={presencialOpen} onOpenChange={setPresencialOpen}>
        <DialogContent mobileFullScreen className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assinatura Presencial — {tituloDoc}</DialogTitle>
            <DialogDescription>Paciente ou representante legal.</DialogDescription>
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
                Paciente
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Input value={nomeAssinante} onChange={(e) => setNomeAssinante(e.target.value)} placeholder="Nome completo *" />
              {tipoAssinante === 'representante_legal' && (
                <Input value={parentesco} onChange={(e) => setParentesco(e.target.value)} placeholder="Vínculo / parentesco *" />
              )}
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 cursor-pointer">
              <Checkbox checked={cienciaPresencial} onCheckedChange={(v) => setCienciaPresencial(Boolean(v))} />
              <span className="text-xs leading-relaxed">
                Confirmo que li integralmente o documento acima, esclareci minhas dúvidas e manifesto minha concordância livremente.
              </span>
            </label>
            {cienciaPresencial && (
              <DigitalSignature
                title="Rubrica do Paciente / Representante Legal"
                signerName={nomeAssinante || paciente.nome}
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
