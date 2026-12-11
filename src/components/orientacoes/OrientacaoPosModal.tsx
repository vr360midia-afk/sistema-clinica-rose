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
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileSignature,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  PenTool,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useConfiguracoesContrato } from '@/hooks/useConfiguracoesContrato';
import { useDentistas } from '@/hooks/useDentistas';
import { useTratamentos } from '@/hooks/useTratamentos';
import { useConfigOrientacoes, useModelosOrientacoes, useOrientacoesPos } from '@/hooks/useOrientacoesPos';
import SignatureModal from '@/components/signature/SignatureModal';
import DigitalSignature, { type SignatureData } from '@/components/signature/DigitalSignature';
import { baixarOrientacoesPosPdf } from '@/utils/orientacoesPosPdf';
import {
  DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL,
  LABELS_CATEGORIA_ORIENTACAO,
  LABELS_STATUS_ORIENTACAO,
  combinarModelosOrientacoes,
  construirUrlPublicaOrientacoes,
  criarConteudoVazio,
  extrairProcedimentosEfetivamenteRealizados,
  montarMensagemWhatsAppOrientacoes,
  organizarTextoDitadoEmTopicos,
  sugerirModelosParaProcedimentos,
  type CategoriaOrientacaoClinica,
  type ConflitoOrientacao,
  type ConteudoOrientacoesEstruturado,
  type ModeloOrientacaoClinica,
  type OrientacaoPosDocumento,
  type ProcedimentoRealizadoItem,
} from '@/utils/orientacoesPosEngine';
import type { Paciente } from '@/types';

interface OrientacaoPosModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  paciente: Paciente;
  documentoInicial?: OrientacaoPosDocumento | null;
  procedimentosPreSelecionados?: ProcedimentoRealizadoItem[];
  dataProcedimentoInicial?: string;
  onConcluido?: (doc: OrientacaoPosDocumento) => void;
}

const ETAPAS = [
  { id: 1, label: 'Procedimentos' },
  { id: 2, label: 'Personalizar' },
  { id: 3, label: 'Revisar' },
  { id: 4, label: 'Emitir' },
] as const;

const linhasParaArray = (texto: string): string[] =>
  texto
    .split('\n')
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);

const arrayParaLinhas = (arr?: string[]): string => (Array.isArray(arr) ? arr.join('\n') : '');

const formatarDataBr = (iso?: string | null): string => {
  if (!iso) return '—';
  const parte = String(iso).slice(0, 10);
  const [y, m, d] = parte.split('-');
  if (y && m && d) return `${d}/${m}/${y}`;
  return iso;
};

const limparTelefoneWhatsapp = (tel?: string | null): string => {
  const digits = String(tel || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
};

const OrientacaoPosModal: React.FC<OrientacaoPosModalProps> = ({
  open,
  onOpenChange,
  paciente,
  documentoInicial,
  procedimentosPreSelecionados,
  dataProcedimentoInicial,
  onConcluido,
}) => {
  const { prontuarios, consultas } = useDentalSystem();
  const { configuracoes } = useConfiguracoes();
  const { configContrato } = useConfiguracoesContrato() as any;
  const { dentistas } = useDentistas();
  const { procedimentos: tratamentos } = useTratamentos(open ? paciente.id : undefined);

  const { modelos, inicializarModelosSugeridos, salvarModelo } = useModelosOrientacoes(open);
  const { config: configOrientacoes } = useConfigOrientacoes(open);
  const {
    salvarRascunho,
    assinarProfissionalEEmitir,
    assinarPacientePresencial,
    registrarCompartilhamentoWhatsapp,
  } = useOrientacoesPos(paciente.id, open);

  const [etapa, setEtapa] = useState<1 | 2 | 3 | 4>(1);
  const [documentoAtual, setDocumentoAtual] = useState<OrientacaoPosDocumento | null>(null);

  // Etapa 1 — Procedimentos EFETIVAMENTE realizados
  const [procedimentosSelecionados, setProcedimentosSelecionados] = useState<ProcedimentoRealizadoItem[]>([]);
  const [novoProcedimentoManual, setNovoProcedimentoManual] = useState('');
  const [dataProcedimento, setDataProcedimento] = useState(() => new Date().toISOString().split('T')[0]);
  const [dataRetorno, setDataRetorno] = useState('');
  const [profissionalNome, setProfissionalNome] = useState('');
  const [profissionalCro, setProfissionalCro] = useState('');

  // Etapa 2 — Modelos, combinação, conflitos e edição
  const [modelosSelecionadosIds, setModelosSelecionadosIds] = useState<string[]>([]);
  const [conflitos, setConflitos] = useState<ConflitoOrientacao[]>([]);
  const [duplicidadesRemovidas, setDuplicidadesRemovidas] = useState(0);
  const [conteudo, setConteudo] = useState<ConteudoOrientacoesEstruturado>(criarConteudoVazio);

  // Criação local por texto/áudio (ZERO IA externa, ZERO armazenamento permanente de áudio)
  const [mostrarDitado, setMostrarDitado] = useState(false);
  const [textoDitado, setTextoDitado] = useState('');
  const [gravandoAudio, setGravandoAudio] = useState(false);
  const [alertasMedicacao, setAlertasMedicacao] = useState<string[]>([]);
  const recognitionRef = useRef<any>(null);

  // Salvar texto personalizado como novo modelo
  const [mostrarSalvarModelo, setMostrarSalvarModelo] = useState(false);
  const [tituloNovoModelo, setTituloNovoModelo] = useState('');
  const [categoriaNovoModelo, setCategoriaNovoModelo] = useState<CategoriaOrientacaoClinica>('outros_procedimentos');
  const [salvandoNovoModelo, setSalvandoNovoModelo] = useState(false);

  // Etapa 3 — Revisão clínica obrigatória
  const [revisaoConfirmada, setRevisaoConfirmada] = useState(false);

  // Etapa 4 — Emissão e assinaturas
  const [salvando, setSalvando] = useState(false);
  const [signatureProfOpen, setSignatureProfOpen] = useState(false);
  const [presencialOpen, setPresencialOpen] = useState(false);
  const [tipoAssinantePresencial, setTipoAssinantePresencial] = useState<'paciente' | 'representante_legal'>('paciente');
  const [nomeAssinantePresencial, setNomeAssinantePresencial] = useState('');
  const [parentescoPresencial, setParentescoPresencial] = useState('');
  const [docAssinantePresencial, setDocAssinantePresencial] = useState('');
  const [cienciaPresencialMarcada, setCienciaPresencialMarcada] = useState(false);
  const [assinandoPresencial, setAssinandoPresencial] = useState(false);
  const [baixandoPdf, setBaixandoPdf] = useState(false);

  const procedimentosRealizadosDisponiveis = useMemo(
    () =>
      extrairProcedimentosEfetivamenteRealizados({
        prontuarios,
        tratamentos,
        consultas,
        pacienteId: paciente.id,
      }),
    [prontuarios, tratamentos, consultas, paciente.id]
  );

  const modelosAtivos = useMemo(() => modelos.filter((m) => !m.arquivado), [modelos]);

  const modelosSugeridos = useMemo(
    () =>
      sugerirModelosParaProcedimentos(
        procedimentosSelecionados.map((p) => p.nome),
        modelosAtivos
      ),
    [procedimentosSelecionados, modelosAtivos]
  );

  // Inicializa estado ao abrir o modal
  useEffect(() => {
    if (!open) return;

    const dentistaPadrao =
      configContrato?.dentistaResponsavelContrato ||
      dentistas.find((d) => d.ativo)?.nome ||
      'Dra. Rosângela Santos Pereira';
    const croPadrao =
      configContrato?.croResponsavelContrato ||
      dentistas.find((d) => d.ativo)?.cro ||
      'CRO-AL 06267';

    if (documentoInicial) {
      setDocumentoAtual(documentoInicial);
      setProcedimentosSelecionados(documentoInicial.procedimentosRealizados || []);
      setDataProcedimento(
        (documentoInicial.dataProcedimento || new Date().toISOString().split('T')[0]).slice(0, 10)
      );
      setDataRetorno(documentoInicial.dataRetorno ? documentoInicial.dataRetorno.slice(0, 10) : '');
      setProfissionalNome(documentoInicial.profissionalNome || dentistaPadrao);
      setProfissionalCro(documentoInicial.profissionalCro || croPadrao);
      setConteudo({ ...criarConteudoVazio(), ...(documentoInicial.conteudoEstruturado || {}) });
      setModelosSelecionadosIds((documentoInicial.modelosUtilizados || []).map((m) => m.id));
      setRevisaoConfirmada(Boolean(documentoInicial.revisadoPelaProfissional));
      setEtapa(
        documentoInicial.status === 'aguardando_assinatura_paciente' ||
          documentoInicial.status === 'assinaturas_concluidas'
          ? 4
          : 2
      );
    } else {
      setDocumentoAtual(null);
      setProcedimentosSelecionados(
        procedimentosPreSelecionados && procedimentosPreSelecionados.length > 0
          ? procedimentosPreSelecionados
          : procedimentosRealizadosDisponiveis.slice(0, 1)
      );
      setDataProcedimento(
        (dataProcedimentoInicial || new Date().toISOString().split('T')[0]).slice(0, 10)
      );
      setDataRetorno('');
      setProfissionalNome(dentistaPadrao);
      setProfissionalCro(croPadrao);
      setConteudo(criarConteudoVazio());
      setModelosSelecionadosIds([]);
      setRevisaoConfirmada(false);
      setEtapa(1);
    }

    setConflitos([]);
    setDuplicidadesRemovidas(0);
    setMostrarDitado(false);
    setTextoDitado('');
    setAlertasMedicacao([]);
    setMostrarSalvarModelo(false);
    setNomeAssinantePresencial(paciente.nome || '');
    setTipoAssinantePresencial('paciente');
    setParentescoPresencial('');
    setDocAssinantePresencial(paciente.cpf || '');
    setCienciaPresencialMarcada(false);

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
    };
  }, [open, documentoInicial?.id]);

  const clinicaSnapshot = useMemo(
    () => ({
      nomeClinica:
        configContrato?.nomeClinicaContrato ||
        configuracoes?.nomeClinica ||
        'Dra. Rosângela — Duracenski Odontologia',
      logoUrl: configuracoes?.logoUrl || '/logo-dra-rosangela-oficial.png',
      cnpj: configContrato?.cnpjClinicaContrato || configuracoes?.cnpj || '',
      telefone: configContrato?.telefoneContrato || configuracoes?.telefone || '',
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

  const alternarProcedimento = (item: ProcedimentoRealizadoItem) => {
    setProcedimentosSelecionados((prev) => {
      const existe = prev.some((p) => p.id === item.id);
      if (existe) return prev.filter((p) => p.id !== item.id);
      return [...prev, item];
    });
  };

  const adicionarProcedimentoRealizadoManual = () => {
    const nome = novoProcedimentoManual.trim();
    if (!nome) return;
    const item: ProcedimentoRealizadoItem = {
      id: `manual_${Date.now()}`,
      nome,
      dataRealizacao: dataProcedimento,
      origem: 'registro_manual_realizado',
      origemId: null,
    };
    setProcedimentosSelecionados((prev) => [...prev, item]);
    setNovoProcedimentoManual('');
    toast.success(`Procedimento realizado "${nome}" adicionado à seleção.`);
  };

  const aplicarModelosSelecionados = (ids: string[]) => {
    setModelosSelecionadosIds(ids);
    const escolhidos = modelosAtivos.filter((m) => ids.includes(m.id));
    if (escolhidos.length === 0) {
      setConflitos([]);
      setDuplicidadesRemovidas(0);
      return;
    }
    const { conteudoCombinado, conflitosDetectados, duplicidadesRemovidas: rem } =
      combinarModelosOrientacoes(escolhidos);
    setConteudo((prev) => ({
      ...conteudoCombinado,
      observacoesProfissional: prev.observacoesProfissional || conteudoCombinado.observacoesProfissional,
    }));
    setConflitos(conflitosDetectados);
    setDuplicidadesRemovidas(rem);
    setRevisaoConfirmada(false);

    if (conflitosDetectados.length > 0) {
      toast.warning(
        `${conflitosDetectados.length} conflito(s) clínico(s) detectado(s) entre os modelos combinados. Revise antes de emitir.`
      );
    } else if (rem > 0) {
      toast.info(`${escolhidos.length} modelo(s) combinado(s) — ${rem} recomendação(ões) repetida(s) removida(s).`);
    }
  };

  const alternarModelo = (modeloId: string) => {
    setModelosSelecionadosIds((prev) => {
      const proximos = prev.includes(modeloId)
        ? prev.filter((id) => id !== modeloId)
        : [...prev, modeloId];
      const escolhidos = modelosAtivos.filter((m) => proximos.includes(m.id));
      if (escolhidos.length === 0) {
        setConflitos([]);
        setDuplicidadesRemovidas(0);
      } else {
        const { conteudoCombinado, conflitosDetectados, duplicidadesRemovidas: rem } =
          combinarModelosOrientacoes(escolhidos);
        setConteudo((curr) => ({
          ...conteudoCombinado,
          observacoesProfissional: curr.observacoesProfissional || conteudoCombinado.observacoesProfissional,
        }));
        setConflitos(conflitosDetectados);
        setDuplicidadesRemovidas(rem);
        setRevisaoConfirmada(false);
        if (conflitosDetectados.length > 0) {
          toast.warning(
            `${conflitosDetectados.length} conflito(s) clínico(s) detectado(s) entre os modelos combinados. Revise antes de emitir.`
          );
        } else if (rem > 0) {
          toast.info(`${escolhidos.length} modelo(s) combinado(s) — ${rem} recomendação(ões) repetida(s) removida(s).`);
        }
      }
      return proximos;
    });
  };

  // Ditado estritamente local: só permite SpeechRecognition quando o navegador
  // comprova suporte explícito a processamento 100% on-device (processLocally + available()).
  // Caso contrário, bloqueia para impedir envio de áudio clínico a servidores externos (LGPD).
  const alternarGravacaoLocal = () => {
    if (gravandoAudio) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setGravandoAudio(false);
      return;
    }

    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      toast.info(
        'Ditado por voz indisponível neste navegador. Digite ou cole as orientações abaixo para organizar localmente.'
      );
      return;
    }

    let suportaProcessLocally = false;
    try {
      const probe = new SpeechRecognitionCtor();
      suportaProcessLocally =
        'processLocally' in probe && typeof SpeechRecognitionCtor.available === 'function';
    } catch {
      suportaProcessLocally = false;
    }

    if (!suportaProcessLocally) {
      toast.info('Ditado por voz em nuvem bloqueado por privacidade clínica (LGPD)', {
        description:
          'Este navegador não comprova processamento 100% local (processLocally). Para evitar envio de áudio clínico a servidores externos, digite ou cole o texto abaixo e clique em Organizar.',
      });
      return;
    }

    try {
      const rec = new SpeechRecognitionCtor();
      rec.lang = 'pt-BR';
      rec.continuous = true;
      rec.interimResults = false;
      rec.processLocally = true;
      rec.onresult = (event: any) => {
        let novoTexto = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            novoTexto += `${event.results[i][0].transcript.trim()}. `;
          }
        }
        if (novoTexto) {
          setTextoDitado((prev) => `${prev}${prev ? '\n' : ''}${novoTexto.trim()}`);
        }
      };
      rec.onerror = (ev: any) => {
        setGravandoAudio(false);
        if (ev?.error !== 'aborted') {
          toast.error('Não foi possível captar áudio local. Verifique a permissão do microfone e o pacote de idioma offline.');
        }
      };
      rec.onend = () => setGravandoAudio(false);
      recognitionRef.current = rec;
      rec.start();
      setGravandoAudio(true);
      toast.info('Ditado 100% local (on-device) iniciado.');
    } catch {
      setGravandoAudio(false);
      toast.error('Erro ao iniciar ditado local.');
    }
  };

  const handleOrganizarDitadoLocal = () => {
    if (!textoDitado.trim()) {
      toast.error('Digite ou dite as orientações antes de organizar.');
      return;
    }
    const { conteudoOrganizado, alertasMedicacaoDetectada, totalFrasesProcessadas } =
      organizarTextoDitadoEmTopicos(textoDitado);
    if (totalFrasesProcessadas === 0) {
      toast.error('Nenhuma frase identificada para organizar.');
      return;
    }

    setConteudo((prev) => ({
      ...prev,
      orientacoesGerais: [...prev.orientacoesGerais, ...conteudoOrganizado.orientacoesGerais],
      cuidadosAlimentacao: [...prev.cuidadosAlimentacao, ...conteudoOrganizado.cuidadosAlimentacao],
      cuidadosHigiene: [...prev.cuidadosHigiene, ...conteudoOrganizado.cuidadosHigiene],
      restricoesEspecificas: [...prev.restricoesEspecificas, ...conteudoOrganizado.restricoesEspecificas],
      sinaisAlerta: [...prev.sinaisAlerta, ...conteudoOrganizado.sinaisAlerta],
      quandoContatarClinica: [...prev.quandoContatarClinica, ...conteudoOrganizado.quandoContatarClinica],
    }));
    setAlertasMedicacao(alertasMedicacaoDetectada);
    setRevisaoConfirmada(false);

    if (alertasMedicacaoDetectada.length > 0) {
      toast.warning(
        'Menção a medicamento/dose detectada no texto ditado. Confirme explicitamente com a dentista antes de emitir.'
      );
    } else {
      toast.success(`${totalFrasesProcessadas} orientação(ões) organizada(s) localmente nos tópicos.`);
    }
  };

  const handleSalvarComoNovoModelo = async () => {
    if (!tituloNovoModelo.trim()) {
      toast.error('Informe um nome para salvar o novo modelo.');
      return;
    }
    setSalvandoNovoModelo(true);
    try {
      await salvarModelo({
        titulo: tituloNovoModelo.trim(),
        categoria: categoriaNovoModelo,
        palavrasChave: procedimentosSelecionados.map((p) => p.nome.toLowerCase()),
        conteudoEstruturado: conteudo,
        statusRevisao: 'aprovado_profissional',
      });
      toast.success('Orientações salvas como novo modelo na biblioteca da clínica.');
      setMostrarSalvarModelo(false);
      setTituloNovoModelo('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar novo modelo.');
    } finally {
      setSalvandoNovoModelo(false);
    }
  };

  const totalItensConteudo = useMemo(
    () =>
      conteudo.orientacoesGerais.length +
      conteudo.cuidadosAlimentacao.length +
      conteudo.cuidadosHigiene.length +
      conteudo.restricoesEspecificas.length +
      conteudo.sinaisAlerta.length +
      conteudo.quandoContatarClinica.length +
      conteudo.topicosPersonalizados.reduce((acc, t) => acc + t.itens.length, 0) +
      (conteudo.observacoesProfissional.trim() ? 1 : 0),
    [conteudo]
  );

  const modelosUtilizadosResumo = useMemo(
    () =>
      modelosAtivos
        .filter((m) => modelosSelecionadosIds.includes(m.id))
        .map((m) => ({ id: m.id, titulo: m.titulo, categoria: m.categoria })),
    [modelosAtivos, modelosSelecionadosIds]
  );

  const persistirRascunho = async (silencioso = false): Promise<OrientacaoPosDocumento | null> => {
    if (procedimentosSelecionados.length === 0) {
      toast.error('Selecione ao menos um procedimento efetivamente realizado.');
      setEtapa(1);
      return null;
    }
    if (totalItensConteudo === 0) {
      toast.error('Adicione ao menos uma orientação clínica antes de salvar.');
      setEtapa(2);
      return null;
    }
    setSalvando(true);
    try {
      const salvo = await salvarRascunho({
        id: documentoAtual?.status === 'rascunho' ? documentoAtual.id : undefined,
        pacienteId: paciente.id,
        pacienteNome: paciente.nome,
        dataProcedimento,
        dataRetorno: dataRetorno || null,
        profissionalNome: profissionalNome.trim() || 'Dra. Rosângela Santos Pereira',
        profissionalCro: profissionalCro.trim() || null,
        procedimentosRealizados: procedimentosSelecionados,
        modelosUtilizados: modelosUtilizadosResumo,
        conteudoEstruturado: conteudo,
        clinicaSnapshot,
        pacienteSnapshot,
        revisadoPelaProfissional: revisaoConfirmada,
        versao: documentoAtual?.versao || 1,
        documentoAnteriorId: documentoAtual?.documentoAnteriorId || null,
      });
      setDocumentoAtual(salvo);
      if (!silencioso) toast.success(`Rascunho ${salvo.codigoDocumento} salvo com sucesso.`);
      return salvo;
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar rascunho.');
      return null;
    } finally {
      setSalvando(false);
    }
  };

  const concluirAssinaturaProfissional = async (
    assinaturaData: string,
    metodo: 'manual' | 'autorizada_automatica'
  ) => {
    if (!revisaoConfirmada) {
      toast.error('Confirme a revisão clínica na Etapa 3 antes de assinar e emitir.');
      setEtapa(3);
      return;
    }
    setSalvando(true);
    try {
      let base = documentoAtual;
      if (!base || base.status === 'rascunho') {
        base = await persistirRascunho(true);
      }
      if (!base) return;

      const emitido = await assinarProfissionalEEmitir({
        documento: { ...base, revisadoPelaProfissional: true },
        assinaturaData,
        assinanteNome: profissionalNome.trim() || base.profissionalNome,
        cro: profissionalCro.trim() || base.profissionalCro,
        metodo,
      });
      setDocumentoAtual(emitido);
      onConcluido?.(emitido);
      toast.success(`Documento ${emitido.codigoDocumento} assinado pela profissional e pronto para o paciente!`);
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível concluir a assinatura profissional.');
    } finally {
      setSalvando(false);
    }
  };

  const handleAssinaturaPresencialPaciente = async (sigData: SignatureData) => {
    if (!documentoAtual) return;
    if (!cienciaPresencialMarcada) {
      toast.error('O paciente ou representante legal deve marcar a confirmação de leitura e ciência.');
      return;
    }
    if (!nomeAssinantePresencial.trim()) {
      toast.error('Informe o nome completo de quem está assinando.');
      return;
    }
    if (tipoAssinantePresencial === 'representante_legal' && !parentescoPresencial.trim()) {
      toast.error('Informe o vínculo/parentesco do representante legal.');
      return;
    }
    setAssinandoPresencial(true);
    try {
      const finalizado = await assinarPacientePresencial({
        documento: documentoAtual,
        assinaturaData: sigData.signature,
        assinanteNome: nomeAssinantePresencial.trim(),
        tipoAssinante: tipoAssinantePresencial,
        representanteParentesco:
          tipoAssinantePresencial === 'representante_legal' ? parentescoPresencial.trim() : null,
        documentoNumero: docAssinantePresencial.trim() || null,
      });
      setDocumentoAtual(finalizado);
      setPresencialOpen(false);
      onConcluido?.(finalizado);
      toast.success('Assinatura presencial confirmada e PDF arquivado no prontuário do paciente!');
    } catch (err: any) {
      toast.error(err?.message || 'Falha ao registrar assinatura presencial.');
    } finally {
      setAssinandoPresencial(false);
    }
  };

  const linkPublico = useMemo(() => {
    if (!documentoAtual?.codigoDocumento || !documentoAtual?.tokenPublico) return '';
    return construirUrlPublicaOrientacoes(documentoAtual.codigoDocumento, documentoAtual.tokenPublico);
  }, [documentoAtual]);

  const handleCopiarLink = async () => {
    if (!linkPublico) return;
    try {
      await navigator.clipboard.writeText(linkPublico);
      toast.success('Link das orientações copiado!');
    } catch {
      toast.error('Não foi possível copiar automaticamente.');
    }
  };

  const handleEnviarWhatsApp = async () => {
    if (!documentoAtual || !linkPublico) return;
    const msg = montarMensagemWhatsAppOrientacoes({
      template: configOrientacoes.mensagemWhatsappPadrao,
      nomePaciente: paciente.nome,
      linkOrientacoes: linkPublico,
    });
    const tel = limparTelefoneWhatsapp(paciente.telefone);
    const url = tel
      ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    try {
      await registrarCompartilhamentoWhatsapp(documentoAtual);
      setDocumentoAtual((prev) =>
        prev ? { ...prev, compartilhadoWhatsappEm: new Date().toISOString() } : prev
      );
    } catch {}
  };

  const handleBaixarPdf = async () => {
    if (!documentoAtual) return;
    setBaixandoPdf(true);
    try {
      await baixarOrientacoesPosPdf(documentoAtual);
      toast.success('PDF das orientações baixado.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gerar PDF.');
    } finally {
      setBaixandoPdf(false);
    }
  };

  const podeAvancarEtapa1 = procedimentosSelecionados.length > 0 && Boolean(dataProcedimento);
  const podeAvancarEtapa2 = totalItensConteudo > 0;
  const documentoJaEmitido =
    documentoAtual?.status === 'aguardando_assinatura_paciente' ||
    documentoAtual?.status === 'assinaturas_concluidas';

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          mobileFullScreen
          className="max-w-3xl sm:max-h-[92vh] flex flex-col p-0 overflow-hidden"
          data-testid="modal-orientacao-pos"
        >
          {/* Cabeçalho compacto + Stepper 4 etapas (Seção 12) */}
          <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-border/70 bg-background shrink-0 space-y-3">
            <DialogHeader className="text-left space-y-0.5 pr-8">
              <DialogTitle className="text-base sm:text-lg flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-amber-600 shrink-0" />
                <span className="truncate">Orientações Pós-Procedimento</span>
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

            <div className="grid grid-cols-4 gap-1.5" role="tablist" aria-label="Etapas das orientações">
              {ETAPAS.map((step) => {
                const ativo = etapa === step.id;
                const concluido = etapa > step.id;
                return (
                  <button
                    key={step.id}
                    type="button"
                    disabled={documentoJaEmitido && step.id < 4}
                    onClick={() => {
                      if (documentoJaEmitido && step.id < 4) return;
                      if (step.id === 2 && !podeAvancarEtapa1) return;
                      if (step.id >= 3 && (!podeAvancarEtapa1 || !podeAvancarEtapa2)) return;
                      if (step.id === 4 && !revisaoConfirmada) return;
                      setEtapa(step.id);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors min-h-[38px] ${
                      ativo
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : concluido
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-muted/60 text-muted-foreground'
                    }`}
                    data-testid={`wizard-orientacao-etapa-${step.id}`}
                  >
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-background/20 text-[10px] font-bold">
                      {concluido ? '✓' : step.id}
                    </span>
                    <span className="truncate">{step.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Corpo rolável */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {/* ==================== ETAPA 1: SELECIONAR PROCEDIMENTOS REALIZADOS ==================== */}
            {etapa === 1 && (
              <div className="space-y-4" data-testid="orientacao-step-1">
                <div className="rounded-xl border border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                  <p>
                    Exibimos <strong>exclusivamente procedimentos efetivamente realizados</strong> (prontuários, etapas concluídas e consultas realizadas). Procedimentos apenas orçados, aprovados ou agendados não são incluídos automaticamente.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Procedimentos realizados registrados ({procedimentosRealizadosDisponiveis.length})</Label>
                  {procedimentosRealizadosDisponiveis.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                      Nenhum procedimento realizado encontrado no prontuário deste paciente ainda. Você pode registrar abaixo o procedimento realizado hoje.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {procedimentosRealizadosDisponiveis.map((proc) => {
                        const checked = procedimentosSelecionados.some((p) => p.id === proc.id);
                        return (
                          <label
                            key={proc.id}
                            className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition-colors min-h-[48px] ${
                              checked
                                ? 'border-primary bg-primary/5'
                                : 'border-border/70 bg-card hover:bg-muted/30'
                            }`}
                          >
                            <Checkbox checked={checked} onCheckedChange={() => alternarProcedimento(proc)} />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-foreground truncate">{proc.nome}</p>
                              <p className="text-[11px] text-muted-foreground">
                                Realizado em {formatarDataBr(proc.dataRealizacao)} •{' '}
                                {proc.origem === 'prontuario'
                                  ? 'Prontuário'
                                  : proc.origem === 'tratamento_concluido'
                                  ? 'Tratamento concluído'
                                  : 'Consulta realizada'}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Procedimentos manuais adicionais realizados */}
                {procedimentosSelecionados.filter((p) => p.origem === 'registro_manual_realizado').length > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Adicionados manualmente como realizados</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {procedimentosSelecionados
                        .filter((p) => p.origem === 'registro_manual_realizado')
                        .map((p) => (
                          <Badge key={p.id} variant="secondary" className="gap-1.5 py-1 px-2.5">
                            <span>{p.nome}</span>
                            <button
                              type="button"
                              onClick={() => alternarProcedimento(p)}
                              className="text-muted-foreground hover:text-destructive"
                              aria-label={`Remover ${p.nome}`}
                            >
                              ×
                            </button>
                          </Badge>
                        ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs">Registrar outro procedimento efetivamente realizado hoje</Label>
                  <div className="flex gap-2">
                    <Input
                      value={novoProcedimentoManual}
                      onChange={(e) => setNovoProcedimentoManual(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          adicionarProcedimentoRealizadoManual();
                        }
                      }}
                      placeholder="Ex.: Extração de siso inferior direito"
                      data-testid="input-procedimento-realizado-manual"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={adicionarProcedimentoRealizadoManual}
                      data-testid="btn-add-procedimento-realizado"
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Adicionar
                    </Button>
                  </div>
                </div>

                {/* Dados do atendimento e profissional */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/60">
                  <div className="space-y-1.5">
                    <Label>Data do procedimento *</Label>
                    <Input
                      type="date"
                      value={dataProcedimento}
                      onChange={(e) => setDataProcedimento(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Data de retorno (opcional)</Label>
                    <Input
                      type="date"
                      value={dataRetorno}
                      onChange={(e) => setDataRetorno(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Profissional responsável *</Label>
                    <Input
                      value={profissionalNome}
                      onChange={(e) => setProfissionalNome(e.target.value)}
                      placeholder="Dra. Rosângela Santos Pereira"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>CRO da profissional</Label>
                    <Input
                      value={profissionalCro}
                      onChange={(e) => setProfissionalCro(e.target.value)}
                      placeholder="CRO-AL 06267"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ==================== ETAPA 2: PERSONALIZAR ORIENTAÇÕES ==================== */}
            {etapa === 2 && (
              <div className="space-y-4" data-testid="orientacao-step-2">
                {/* Seleção e combinação de modelos */}
                <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-amber-600" />
                      <span className="text-sm font-semibold">Biblioteca de modelos clínicos</span>
                    </div>
                    {modelosAtivos.length === 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => inicializarModelosSugeridos()}
                      >
                        <Sparkles className="h-3.5 w-3.5 mr-1 text-amber-600" />
                        Carregar 13 modelos
                      </Button>
                    )}
                  </div>

                  {modelosSugeridos.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-muted-foreground">Sugeridos para os procedimentos:</span>
                      {modelosSugeridos.map((m) => (
                        <Button
                          key={m.id}
                          type="button"
                          size="sm"
                          variant={modelosSelecionadosIds.includes(m.id) ? 'default' : 'outline'}
                          className="h-7 text-xs"
                          onClick={() => alternarModelo(m.id)}
                        >
                          {modelosSelecionadosIds.includes(m.id) ? '✓ ' : '+ '}
                          {LABELS_CATEGORIA_ORIENTACAO[m.categoria] || m.titulo}
                        </Button>
                      ))}
                    </div>
                  )}

                  {modelosAtivos.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
                      {modelosAtivos.map((m) => {
                        const ativo = modelosSelecionadosIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => alternarModelo(m.id)}
                            className={`rounded-full px-2.5 py-1 text-xs border transition-colors ${
                              ativo
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-background text-foreground border-border hover:bg-muted'
                            }`}
                            data-testid={`chip-modelo-${m.categoria}`}
                          >
                            {ativo ? '✓ ' : ''}
                            {m.titulo}
                            {m.statusRevisao === 'pendente_revisao' ? ' (revisar)' : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {duplicidadesRemovidas > 0 && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      ✓ {duplicidadesRemovidas} orientação(ões) duplicada(s) removida(s) automaticamente na combinação.
                    </p>
                  )}

                  {conflitos.length > 0 && (
                    <div
                      className="rounded-lg border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-1.5 text-xs text-amber-950 dark:text-amber-200"
                      data-testid="alerta-conflitos-orientacoes"
                    >
                      <div className="font-semibold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        Conflitos clínicos detectados entre modelos combinados ({conflitos.length})
                      </div>
                      {conflitos.map((c) => (
                        <p key={c.id} className="leading-relaxed">
                          • <strong>{c.secao}:</strong> {c.descricao}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {/* Criação por texto livre ou áudio local (Seção 4) */}
                <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      className="flex items-center gap-2 text-sm font-semibold text-left"
                      onClick={() => setMostrarDitado((v) => !v)}
                      data-testid="toggle-ditado-orientacoes"
                    >
                      <Mic className="h-4 w-4 text-primary" />
                      Criar orientações por texto ou áudio (local e privado)
                    </button>
                    <Badge variant="outline" className="text-[10px]">
                      Sem IA externa
                    </Badge>
                  </div>

                  {mostrarDitado && (
                    <div className="space-y-2.5 pt-1">
                      <p className="text-xs text-muted-foreground">
                        Digite ou dite livremente as recomendações específicas deste paciente. O texto é organizado localmente nos tópicos sem inventar orientações e sem salvar áudios permanentemente.
                      </p>
                      <Textarea
                        rows={4}
                        value={textoDitado}
                        onChange={(e) => setTextoDitado(e.target.value)}
                        placeholder="Ex.: Aplicar compressa gelada por 15 minutos nas primeiras 24 horas. Evitar alimentos quentes e duros por 3 dias. Não fumar. Procurar a clínica se houver febre ou sangramento persistente."
                        data-testid="textarea-ditado-orientacoes"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={gravandoAudio ? 'destructive' : 'outline'}
                          onClick={alternarGravacaoLocal}
                        >
                          {gravandoAudio ? (
                            <>
                              <MicOff className="h-3.5 w-3.5 mr-1.5" />
                              Parar ditado
                            </>
                          ) : (
                            <>
                              <Mic className="h-3.5 w-3.5 mr-1.5" />
                              Ditar por voz
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleOrganizarDitadoLocal}
                          data-testid="btn-organizar-ditado"
                        >
                          <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                          Organizar em tópicos
                        </Button>
                      </div>

                      {alertasMedicacao.length > 0 && (
                        <div className="rounded-lg border border-rose-500/40 bg-rose-50/70 dark:bg-rose-950/30 p-2.5 text-xs text-rose-900 dark:text-rose-200 space-y-1">
                          <p className="font-semibold flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            Menção a medicamento/dose detectada — exige revisão expressa da dentista:
                          </p>
                          {alertasMedicacao.map((a, i) => (
                            <p key={i}>• {a}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Editores estruturados (1 orientação por linha) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Orientações gerais</Label>
                    <Textarea
                      rows={4}
                      value={arrayParaLinhas(conteudo.orientacoesGerais)}
                      onChange={(e) => {
                        setRevisaoConfirmada(false);
                        setConteudo((c) => ({ ...c, orientacoesGerais: linhasParaArray(e.target.value) }));
                      }}
                      placeholder="Uma orientação por linha..."
                      data-testid="editor-orientacoes-gerais"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Cuidados com alimentação</Label>
                    <Textarea
                      rows={4}
                      value={arrayParaLinhas(conteudo.cuidadosAlimentacao)}
                      onChange={(e) => {
                        setRevisaoConfirmada(false);
                        setConteudo((c) => ({ ...c, cuidadosAlimentacao: linhasParaArray(e.target.value) }));
                      }}
                      placeholder="Uma orientação por linha..."
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Cuidados com higiene</Label>
                    <Textarea
                      rows={4}
                      value={arrayParaLinhas(conteudo.cuidadosHigiene)}
                      onChange={(e) => {
                        setRevisaoConfirmada(false);
                        setConteudo((c) => ({ ...c, cuidadosHigiene: linhasParaArray(e.target.value) }));
                      }}
                      placeholder="Uma orientação por linha..."
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Restrições específicas</Label>
                    <Textarea
                      rows={4}
                      value={arrayParaLinhas(conteudo.restricoesEspecificas)}
                      onChange={(e) => {
                        setRevisaoConfirmada(false);
                        setConteudo((c) => ({ ...c, restricoesEspecificas: linhasParaArray(e.target.value) }));
                      }}
                      placeholder="Uma restrição por linha..."
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      Sinais de alerta
                    </Label>
                    <Textarea
                      rows={4}
                      value={arrayParaLinhas(conteudo.sinaisAlerta)}
                      onChange={(e) => {
                        setRevisaoConfirmada(false);
                        setConteudo((c) => ({ ...c, sinaisAlerta: linhasParaArray(e.target.value) }));
                      }}
                      placeholder="Um sinal de alerta por linha..."
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Quando entrar em contato com a clínica</Label>
                    <Textarea
                      rows={4}
                      value={arrayParaLinhas(conteudo.quandoContatarClinica)}
                      onChange={(e) => {
                        setRevisaoConfirmada(false);
                        setConteudo((c) => ({ ...c, quandoContatarClinica: linhasParaArray(e.target.value) }));
                      }}
                      placeholder="Uma orientação por linha..."
                    />
                  </div>
                </div>

                {/* Observações da profissional */}
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Observações personalizadas da profissional</Label>
                  <Textarea
                    rows={2}
                    value={conteudo.observacoesProfissional}
                    onChange={(e) => {
                      setRevisaoConfirmada(false);
                      setConteudo((c) => ({ ...c, observacoesProfissional: e.target.value }));
                    }}
                    placeholder="Observações específicas para este paciente..."
                  />
                </div>

                {/* Tópicos personalizados + Salvar como modelo */}
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setConteudo((c) => ({
                          ...c,
                          topicosPersonalizados: [
                            ...c.topicosPersonalizados,
                            { id: `top_${Date.now()}`, titulo: '', itens: [] },
                          ],
                        }))
                      }
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      Adicionar tópico personalizado
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setMostrarSalvarModelo((v) => !v)}
                    >
                      <Save className="h-3.5 w-3.5 mr-1" />
                      Salvar como novo modelo
                    </Button>
                  </div>

                  {conteudo.topicosPersonalizados.map((t, idx) => (
                    <div key={t.id} className="rounded-lg border border-border/70 p-2.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <Input
                          value={t.titulo}
                          onChange={(e) =>
                            setConteudo((c) => {
                              const arr = [...c.topicosPersonalizados];
                              arr[idx] = { ...arr[idx], titulo: e.target.value };
                              return { ...c, topicosPersonalizados: arr };
                            })
                          }
                          placeholder="Título do tópico..."
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="text-destructive shrink-0"
                          onClick={() =>
                            setConteudo((c) => ({
                              ...c,
                              topicosPersonalizados: c.topicosPersonalizados.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <Textarea
                        rows={2}
                        value={arrayParaLinhas(t.itens)}
                        onChange={(e) =>
                          setConteudo((c) => {
                            const arr = [...c.topicosPersonalizados];
                            arr[idx] = { ...arr[idx], itens: linhasParaArray(e.target.value) };
                            return { ...c, topicosPersonalizados: arr };
                          })
                        }
                        placeholder="Um item por linha..."
                      />
                    </div>
                  ))}

                  {mostrarSalvarModelo && (
                    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
                      <p className="text-xs font-semibold">Salvar conteúdo atual na biblioteca de modelos</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          value={tituloNovoModelo}
                          onChange={(e) => setTituloNovoModelo(e.target.value)}
                          placeholder="Nome do novo modelo..."
                        />
                        <Select
                          value={categoriaNovoModelo}
                          onValueChange={(v: CategoriaOrientacaoClinica) => setCategoriaNovoModelo(v)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(LABELS_CATEGORIA_ORIENTACAO).map(([k, label]) => (
                              <SelectItem key={k} value={k}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSalvarComoNovoModelo}
                        disabled={salvandoNovoModelo}
                      >
                        {salvandoNovoModelo && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                        Confirmar novo modelo
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== ETAPA 3: REVISAR DOCUMENTO OFICIAL ==================== */}
            {etapa === 3 && (
              <div className="space-y-4" data-testid="orientacao-step-3">
                <div className="rounded-2xl border border-[#E5D7BC] bg-[#FAF6EE] text-[#2F261C] p-4 sm:p-5 space-y-4">
                  <div className="border-b border-[#E5D7BC] pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-[#8C6F3E] font-semibold">
                        {clinicaSnapshot.nomeClinica}
                      </p>
                      <h3 className="text-base sm:text-lg font-bold text-[#2F261C]">
                        Termo de Ciência e Recebimento das Orientações Pós-Procedimento
                      </h3>
                    </div>
                    <Badge className="bg-[#8C6F3E]/15 text-[#755A2E] border-[#8C6F3E]/30 self-start">
                      Prévia oficial
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-white/80 rounded-xl p-3 border border-[#EADFCB]">
                    <p>
                      <strong>Paciente:</strong> {paciente.nome}
                    </p>
                    <p>
                      <strong>Data do procedimento:</strong> {formatarDataBr(dataProcedimento)}
                    </p>
                    <p>
                      <strong>Profissional:</strong> {profissionalNome}
                      {profissionalCro ? ` (${profissionalCro})` : ''}
                    </p>
                    <p>
                      <strong>Retorno previsto:</strong> {dataRetorno ? formatarDataBr(dataRetorno) : 'Conforme agenda'}
                    </p>
                    <div className="sm:col-span-2">
                      <strong>Procedimentos realizados:</strong>{' '}
                      {procedimentosSelecionados.map((p) => p.nome).join(', ')}
                    </div>
                  </div>

                  {(
                    [
                      ['Orientações gerais', conteudo.orientacoesGerais],
                      ['Cuidados com alimentação', conteudo.cuidadosAlimentacao],
                      ['Cuidados com higiene', conteudo.cuidadosHigiene],
                      ['Restrições específicas', conteudo.restricoesEspecificas],
                      ['Sinais de alerta', conteudo.sinaisAlerta],
                      ['Quando entrar em contato com a clínica', conteudo.quandoContatarClinica],
                    ] as Array<[string, string[]]>
                  )
                    .filter(([, itens]) => itens.length > 0)
                    .map(([titulo, itens]) => (
                      <div key={titulo} className="space-y-1">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-[#8C6F3E]">{titulo}</h4>
                        <ul className="space-y-1 text-xs leading-relaxed pl-4 list-disc">
                          {itens.map((it, idx) => (
                            <li key={idx}>{it}</li>
                          ))}
                        </ul>
                      </div>
                    ))}

                  {conteudo.topicosPersonalizados
                    .filter((t) => t.titulo.trim() && t.itens.length > 0)
                    .map((t) => (
                      <div key={t.id} className="space-y-1">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-[#8C6F3E]">{t.titulo}</h4>
                        <ul className="space-y-1 text-xs leading-relaxed pl-4 list-disc">
                          {t.itens.map((it, idx) => (
                            <li key={idx}>{it}</li>
                          ))}
                        </ul>
                      </div>
                    ))}

                  {conteudo.observacoesProfissional.trim() && (
                    <div className="rounded-xl bg-white/80 border border-[#EADFCB] p-3 text-xs">
                      <strong className="text-[#8C6F3E]">Observações da profissional:</strong>{' '}
                      {conteudo.observacoesProfissional}
                    </div>
                  )}

                  <div className="rounded-xl bg-[#F3EAD8] border border-[#DFCCA8] p-3 text-[11px] leading-relaxed text-[#4B3D2C]">
                    <strong>Declaração de ciência e recebimento:</strong> {DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL}
                  </div>
                </div>

                {/* Confirmação obrigatória de revisão clínica (Seção 2 e 4) */}
                <label
                  className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 cursor-pointer"
                  data-testid="label-revisao-clinica-orientacao"
                >
                  <Checkbox
                    checked={revisaoConfirmada}
                    onCheckedChange={(v) => setRevisaoConfirmada(Boolean(v))}
                    data-testid="checkbox-revisao-clinica-orientacao"
                  />
                  <span className="text-xs leading-relaxed text-foreground">
                    <strong>Confirmação clínica obrigatória:</strong> Confirmo que revisei pessoalmente todas as orientações personalizadas acima para <strong>{paciente.nome}</strong> e autorizo a emissão do documento.
                  </span>
                </label>
              </div>
            )}

            {/* ==================== ETAPA 4: EMITIR, ASSINAR E COMPARTILHAR ==================== */}
            {etapa === 4 && (
              <div className="space-y-4" data-testid="orientacao-step-4">
                {/* Status atual */}
                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">Status do documento</span>
                    <Badge
                      className={
                        documentoAtual?.status === 'assinaturas_concluidas'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : documentoAtual?.status === 'aguardando_assinatura_paciente'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                          : 'bg-muted text-foreground'
                      }
                      data-testid="badge-status-orientacao-wizard"
                    >
                      {documentoAtual
                        ? LABELS_STATUS_ORIENTACAO[documentoAtual.status]
                        : 'Pronto para salvar ou emitir'}
                    </Badge>
                  </div>
                  {documentoAtual && (
                    <div className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
                      <span>Código: <strong className="font-mono text-foreground">{documentoAtual.codigoDocumento}</strong></span>
                      <span>Versão: <strong>v{documentoAtual.versao}</strong></span>
                      {documentoAtual.assinadoProfissionalEm && (
                        <span>Assinatura profissional: {new Date(documentoAtual.assinadoProfissionalEm).toLocaleString('pt-BR')}</span>
                      )}
                      {documentoAtual.assinadoPacienteEm && (
                        <span>Assinatura paciente: {new Date(documentoAtual.assinadoPacienteEm).toLocaleString('pt-BR')}</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Ação 1: Assinar como profissional (se ainda não emitido) */}
                {!documentoJaEmitido && (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <FileSignature className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold">Assinatura da profissional responsável</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Ao assinar, o documento recebe hash SHA-256 e libera o link seguro para leitura e assinatura do paciente.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        onClick={() => setSignatureProfOpen(true)}
                        disabled={salvando || !revisaoConfirmada}
                        data-testid="btn-assinar-profissional-manual"
                      >
                        {salvando ? (
                          <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                        ) : (
                          <PenTool className="h-4 w-4 mr-1.5" />
                        )}
                        Assinar e emitir orientações
                      </Button>

                      {configOrientacoes.autorizarAssinaturaAutoProfissional &&
                        configContrato?.assinaturaPadraoDentista && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={salvando || !revisaoConfirmada}
                            onClick={() =>
                              concluirAssinaturaProfissional(
                                configContrato.assinaturaPadraoDentista,
                                'autorizada_automatica'
                              )
                            }
                            data-testid="btn-assinar-profissional-auto"
                          >
                            <ShieldCheck className="h-4 w-4 mr-1.5 text-emerald-600" />
                            Emitir com rubrica autorizada
                          </Button>
                        )}

                      <Button
                        type="button"
                        variant="ghost"
                        disabled={salvando}
                        onClick={() => persistirRascunho(false)}
                        data-testid="btn-salvar-rascunho-orientacao"
                      >
                        <Save className="h-4 w-4 mr-1.5" />
                        Salvar como rascunho
                      </Button>
                    </div>
                  </div>
                )}

                {/* Ações pós-emissão: WhatsApp, Link, Assinatura Presencial, PDF */}
                {documentoAtual && documentoJaEmitido && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <Button
                        type="button"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white min-h-[44px]"
                        onClick={handleEnviarWhatsApp}
                        data-testid="btn-enviar-whatsapp-orientacao"
                      >
                        <MessageCircle className="h-4 w-4 mr-2" />
                        Enviar orientações pelo WhatsApp
                      </Button>

                      {documentoAtual.status === 'aguardando_assinatura_paciente' ? (
                        <Button
                          type="button"
                          variant="default"
                          className="min-h-[44px]"
                          onClick={() => {
                            setCienciaPresencialMarcada(false);
                            setPresencialOpen(true);
                          }}
                          data-testid="btn-assinar-presencial-orientacao"
                        >
                          <UserCheck className="h-4 w-4 mr-2" />
                          Assinatura presencial (consultório)
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="default"
                          className="min-h-[44px]"
                          onClick={handleBaixarPdf}
                          disabled={baixandoPdf}
                          data-testid="btn-baixar-pdf-orientacao"
                        >
                          {baixandoPdf ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          ) : (
                            <Download className="h-4 w-4 mr-2" />
                          )}
                          Baixar PDF assinado
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={handleCopiarLink}>
                        <Copy className="h-3.5 w-3.5 mr-1.5" />
                        Copiar link
                      </Button>
                      {linkPublico && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => window.open(linkPublico, '_blank', 'noopener,noreferrer')}
                          data-testid="btn-abrir-link-publico-orientacao"
                        >
                          <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                          Abrir página do paciente
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleBaixarPdf}
                        disabled={baixandoPdf}
                      >
                        <Download className="h-3.5 w-3.5 mr-1.5" />
                        Baixar PDF
                      </Button>
                    </div>

                    {documentoAtual.status === 'assinaturas_concluidas' && (
                      <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                        <FileCheck2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                        <div>
                          <p className="font-semibold">Assinaturas concluídas e documento imutável</p>
                          <p className="mt-0.5">
                            Assinado por <strong>{documentoAtual.assinaturaPaciente?.assinanteNome}</strong> (
                            {documentoAtual.assinaturaPaciente?.tipoAssinante === 'representante_legal'
                              ? `Representante legal — ${documentoAtual.assinaturaPaciente?.representanteParentesco || 'Responsável'}`
                              : 'Paciente'}
                            ). PDF arquivado no histórico documental do paciente.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Rodapé compacto com 1 ação principal por etapa (Seção 12) */}
          <div className="px-4 sm:px-6 py-3 border-t border-border/70 bg-background shrink-0 flex items-center justify-between gap-2">
            <div>
              {etapa > 1 && !documentoJaEmitido ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEtapa((e) => (e > 1 ? ((e - 1) as 1 | 2 | 3 | 4) : e))}
                >
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Voltar
                </Button>
              ) : (
                <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                  Fechar
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {etapa === 2 && !documentoJaEmitido && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={salvando || !podeAvancarEtapa2}
                  onClick={() => persistirRascunho(false)}
                >
                  <Save className="h-3.5 w-3.5 mr-1" />
                  Rascunho
                </Button>
              )}

              {etapa === 1 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!podeAvancarEtapa1}
                  onClick={() => setEtapa(2)}
                  data-testid="btn-orientacao-avancar-1"
                >
                  Continuar
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              )}

              {etapa === 2 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!podeAvancarEtapa2}
                  onClick={() => setEtapa(3)}
                  data-testid="btn-orientacao-avancar-2"
                >
                  Revisar documento
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              )}

              {etapa === 3 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!revisaoConfirmada}
                  onClick={() => setEtapa(4)}
                  data-testid="btn-orientacao-avancar-3"
                >
                  Ir para emissão
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              )}

              {etapa === 4 && documentoJaEmitido && (
                <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
                  Concluir
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de assinatura manual da profissional */}
      <SignatureModal
        isOpen={signatureProfOpen}
        onClose={() => setSignatureProfOpen(false)}
        title="Assinatura da Profissional Responsável"
        description="Assine para emitir oficialmente o Termo de Ciência e Recebimento das Orientações Pós-Procedimento."
        signerName={profissionalNome || 'Dra. Rosângela Santos Pereira'}
        signerRole="dentista"
        documentType="orientacao"
        onSignatureComplete={(sig) => {
          concluirAssinaturaProfissional(sig.signature, 'manual');
        }}
      />

      {/* Modal de assinatura presencial (Paciente ou Representante Legal) */}
      <Dialog open={presencialOpen} onOpenChange={setPresencialOpen}>
        <DialogContent mobileFullScreen className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assinatura Presencial — Orientações Pós-Procedimento</DialogTitle>
            <DialogDescription>
              Coleta presencial no consultório para o paciente ou representante legal.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={tipoAssinantePresencial === 'paciente' ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setTipoAssinantePresencial('paciente');
                  setNomeAssinantePresencial(paciente.nome || '');
                }}
              >
                Paciente
              </Button>
              <Button
                type="button"
                variant={tipoAssinantePresencial === 'representante_legal' ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setTipoAssinantePresencial('representante_legal');
                  setNomeAssinantePresencial('');
                }}
              >
                Representante legal
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Nome completo de quem assina *</Label>
                <Input
                  value={nomeAssinantePresencial}
                  onChange={(e) => setNomeAssinantePresencial(e.target.value)}
                  placeholder="Nome completo"
                />
              </div>
              {tipoAssinantePresencial === 'representante_legal' ? (
                <div className="space-y-1">
                  <Label>Vínculo / parentesco *</Label>
                  <Input
                    value={parentescoPresencial}
                    onChange={(e) => setParentescoPresencial(e.target.value)}
                    placeholder="Ex.: Mãe, Pai, Cônjuge, Responsável legal"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label>CPF / Documento (opcional)</Label>
                  <Input
                    value={docAssinantePresencial}
                    onChange={(e) => setDocAssinantePresencial(e.target.value)}
                    placeholder="000.000.000-00"
                  />
                </div>
              )}
            </div>

            <div className="rounded-xl bg-[#FAF6EE] border border-[#E5D7BC] p-3 text-xs text-[#3A2E20] leading-relaxed">
              {DECLARACAO_CIENCIA_ORIENTACOES_OFICIAL}
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 cursor-pointer">
              <Checkbox
                checked={cienciaPresencialMarcada}
                onCheckedChange={(v) => setCienciaPresencialMarcada(Boolean(v))}
              />
              <span className="text-xs leading-relaxed">
                Declaro que li, compreendi e recebi as orientações pós-procedimento acima e tive a oportunidade de esclarecer dúvidas.
              </span>
            </label>

            {cienciaPresencialMarcada ? (
              <DigitalSignature
                title="Rubrica do Paciente / Representante Legal"
                signerName={nomeAssinantePresencial || paciente.nome}
                signerRole="paciente"
                documentType="orientacao"
                onSignatureComplete={handleAssinaturaPresencialPaciente}
                onCancel={() => setPresencialOpen(false)}
              />
            ) : (
              <p className="text-xs text-muted-foreground text-center py-2">
                Marque a declaração de ciência acima para liberar o campo de assinatura.
              </p>
            )}

            {assinandoPresencial && (
              <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Registrando assinatura e arquivando PDF...
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default OrientacaoPosModal;
