import { hojeIsoMaceio } from '@/utils/dateMaceio';
import React, { useState, useRef, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Camera,
  Upload,
  Sparkles,
  Loader2,
  CheckCircle2,
  Receipt,
  RotateCw,
  Building2,
  Calendar,
  DollarSign,
  Package,
  FileText,
  AlertCircle,
  Eye,
  RefreshCw,
  X,
  CreditCard,
  QrCode,
  FileCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useContasFinanceirasV4 } from '@/hooks/useContasFinanceirasV4';
import { supabase } from '@/integrations/supabase/client';
import {
  extrairDadosNotaFiscalComGemini,
  traduzirErroGemini,
  type DadosNotaFiscalExtraida,
  type ItemNotaFiscalExtraido,
} from '@/services/geminiService';
import type { MetodoPagamento, StatusTransacao } from '@/types/shared';
import { validarSelecaoContaPagamento } from '@/utils/validacaoContaPagamento';

interface ModalScannerDespesaProps {
  isOpen: boolean;
  onClose: () => void;
  onSucesso?: () => void;
}

const CATEGORIAS_DESPESA = [
  { id: 'Dental / Materiais', label: 'Dental / Materiais Odontológicos', badge: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' },
  { id: 'Laboratório de Prótese', label: 'Laboratório de Prótese (Facetas/Modelos)', badge: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300' },
  { id: 'Motoboy / Logística', label: 'Motoboy / Entregas Rápidas', badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  { id: 'Equipamentos / Manutenção', label: 'Equipamentos & Manutenção Clínica', badge: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200' },
  { id: 'Limpeza / Copa / Descartáveis', label: 'Limpeza, Copa & Descartáveis Gerais', badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  { id: 'Serviços Terceiros', label: 'Serviços Terceiros & Consultoria', badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300' },
  { id: 'Outros', label: 'Outras Despesas Operacionais', badge: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200' },
];

export const ModalScannerDespesa = ({
  isOpen,
  onClose,
  onSucesso,
}: ModalScannerDespesaProps) => {
  const { user } = useAuth();
  const { addTransacao } = useDentalSystem();
  const { configuracoes } = useConfiguracoes();
  const { contasAtivas, obterResolucaoPadraoParaMeio } = useContasFinanceirasV4();

  // Estados de captura de imagem
  const [modoEntrada, setModoEntrada] = useState<'upload' | 'camera'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Estados de processamento e IA
  const [processandoIa, setProcessandoIa] = useState(false);
  const [salvandoDespesa, setSalvandoDespesa] = useState(false);
  const [dadosIa, setDadosIa] = useState<DadosNotaFiscalExtraida | null>(null);
  const [mostrarItens, setMostrarItens] = useState(true);

  // Estados dos campos do formulário (preenchidos pela IA e editáveis)
  const [fornecedorNome, setFornecedorNome] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [numeroNota, setNumeroNota] = useState('');
  const [chaveAcesso, setChaveAcesso] = useState('');
  const [valorTotal, setValorTotal] = useState('');
  const [categoria, setCategoria] = useState('Dental / Materiais');
  const [status, setStatus] = useState<StatusTransacao>('pendente');
  const [metodoPagamento, setMetodoPagamento] = useState<MetodoPagamento>('boleto');
  const [dataEmissao, setDataEmissao] = useState('');
  const [dataVencimento, setDataVencimento] = useState('');
  const [contaBancariaId, setContaBancariaId] = useState('');
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [itens, setItens] = useState<ItemNotaFiscalExtraido[]>([]);

  // Inicializa data padrão e garante conta bancária/cartão sem pré-seleção
  useEffect(() => {
    if (isOpen) {
      const hoje = hojeIsoMaceio();
      setDataEmissao(hoje);
      setDataVencimento(hoje);
      setContaBancariaId('');
      setTentouSalvar(false);
    }
  }, [isOpen]);

  // Carrega câmeras disponíveis ao entrar no modo câmera
  useEffect(() => {
    if (modoEntrada === 'camera' && isOpen) {
      iniciarCamera();
    } else {
      pararCamera();
    }
    return () => {
      pararCamera();
    };
  }, [modoEntrada, isOpen]);

  // Ouve eventos de colar imagem (Ctrl+V)
  useEffect(() => {
    if (!isOpen) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            handleArquivoSelecionado(file);
            toast.info('Imagem colada da área de transferência!');
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen]);

  const iniciarCamera = async (deviceId?: string) => {
    try {
      pararCamera();

      // Lista dispositivos
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      setCameraDevices(videoInputs);

      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      mediaStreamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setIsCameraActive(true);
    } catch (err: any) {
      console.warn('Erro ao acessar câmera:', err);
      toast.error('Não foi possível acessar a câmera', {
        description: 'Verifique se concedeu permissão de câmera ao navegador ou use o upload de arquivo.',
      });
      setModoEntrada('upload');
    }
  };

  const pararCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsCameraActive(false);
  };

  const capturarFotoDaCamera = () => {
    if (!videoRef.current) return;

    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `comprovante-camera-${Date.now()}.jpg`, {
        type: 'image/jpeg',
      });
      handleArquivoSelecionado(file);
      pararCamera();
      setModoEntrada('upload');
      toast.success('Foto da nota capturada com sucesso!');
    }, 'image/jpeg', 0.92);
  };

  const handleArquivoSelecionado = (file: File) => {
    setSelectedFile(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);

    // Dispara análise automática com a IA imediatamente após selecionar
    void processarNotaComIa(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleArquivoSelecionado(e.target.files[0]);
    }
  };

  const processarNotaComIa = async (arquivoParaProcessar?: File) => {
    const file = arquivoParaProcessar || selectedFile;
    if (!file) {
      toast.warning('Selecione ou capture uma foto da nota fiscal antes de analisar.');
      return;
    }

    const apiKey = (configuracoes?.geminiApiKey || import.meta.env.VITE_GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      toast.error('Chave de API do Gemini não configurada', {
        description: 'Acesse Configurações > APIs para configurar sua chave do Google Gemini.',
      });
      return;
    }

    setProcessandoIa(true);
    try {
      const activeModel =
        (configuracoes?.geminiModel || '').replace(/^models\//, '') || 'gemini-3.8-flash';

      const dados = await extrairDadosNotaFiscalComGemini({
        file,
        apiKey,
        modelName: activeModel,
      });

      setDadosIa(dados);

      // Preenche os campos do formulário
      setFornecedorNome(dados.fornecedorNome || '');
      setCnpj(dados.cnpj || '');
      setNumeroNota(dados.numeroNota || '');
      setChaveAcesso(dados.chaveAcesso || '');
      setValorTotal(dados.valorTotal ? dados.valorTotal.toFixed(2) : '');
      setCategoria(dados.categoriaSugerida || 'Dental / Materiais');
      setMetodoPagamento(dados.metodoPagamentoSugerido || 'boleto');

      if (dados.dataEmissao) {
        setDataEmissao(dados.dataEmissao);
      }
      if (dados.dataVencimento) {
        setDataVencimento(dados.dataVencimento);
        // Se a data de vencimento for futura, sugere como pendente; se for hoje/passada com recibo, pode ser pago
        const venc = new Date(dados.dataVencimento);
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        setStatus(venc > hoje ? 'pendente' : 'pago');
      }

      setItens(dados.itens || []);
      setObservacoes(dados.observacoes || '');

      // Modo A ajustado: só preenche se houver padrão explícito configurado no modo automático; nunca fallback silencioso
      const resolucao = obterResolucaoPadraoParaMeio(dados.metodoPagamentoSugerido || 'boleto_parcelado');
      setContaBancariaId(resolucao.modoPreenchimento === 'automatico' ? resolucao.contaRecebimentoId : '');

      toast.success('Nota Fiscal lida com sucesso pelo Gemini 3.8 Flash!');
    } catch (err: any) {
      const diag = traduzirErroGemini(err, undefined, 'gemini-3.8-flash');
      toast.error('Não foi possível ler a nota fiscal', { description: diag.error });
    } finally {
      setProcessandoIa(false);
    }
  };

  const handleSalvarDespesa = async () => {
    setTentouSalvar(true);
    if (!fornecedorNome.trim()) {
      toast.error('Informe o nome ou razão social do fornecedor.');
      return;
    }

    const valorNum = parseFloat(valorTotal.replace(',', '.'));
    if (isNaN(valorNum) || valorNum <= 0) {
      toast.error('Informe um valor válido para a despesa.');
      return;
    }

    const valConta = validarSelecaoContaPagamento({
      contaId: contaBancariaId,
      metodo: metodoPagamento,
      tipo: 'despesa',
    });
    if (!valConta.valido) {
      toast.error(valConta.erro || 'Selecione de qual conta bancária ou cartão foi o pagamento.');
      return;
    }

    if (!user?.id) {
      toast.error('Sessão de usuário não identificada.');
      return;
    }

    setSalvandoDespesa(true);
    try {
      let caminhoStorage = '';

      // 1. Faz upload do comprovante para o Storage do Supabase se houver arquivo
      if (selectedFile) {
        try {
          const path = `${user.id}/comprovantes/${Date.now()}-${selectedFile.name.replace(/[^\w.\-]/g, '_')}`;
          const { error: uploadErr } = await supabase.storage
            .from('documentos-pacientes')
            .upload(path, selectedFile, { contentType: selectedFile.type || 'image/jpeg' });

          if (!uploadErr) {
            caminhoStorage = path;
          } else {
            console.warn('Falha no upload do arquivo físico:', uploadErr);
          }
        } catch (uploadEx) {
          console.warn('Erro ao persistir imagem do comprovante:', uploadEx);
        }
      }

      // 2. Monta o texto descritivo dos itens e observações
      const itensFormatados = itens.length
        ? itens
            .map(
              (it) =>
                `• ${it.quantidade}x ${it.descricao} (R$ ${it.valorTotal.toFixed(2)})`
            )
            .join('\n')
        : '';

      const obsFinal = [
        itensFormatados ? `ITENS COMPRADOS:\n${itensFormatados}` : '',
        numeroNota ? `Número da Nota/Cupom: ${numeroNota}` : '',
        chaveAcesso ? `Chave NFe: ${chaveAcesso}` : '',
        observacoes ? `Observações Adicionais: ${observacoes}` : '',
        'Lançado via Scanner Inteligente de Notas Fiscais (Google Gemini AI)',
      ]
        .filter(Boolean)
        .join('\n\n');

      const contaSelecionada = contasAtivas.find((c) => c.id === contaBancariaId);

      // 3. Grava a despesa no contas a pagar / financeiro
      await addTransacao({
        pacienteId: '',
        tipo: 'despesa',
        status,
        valor: valorNum,
        descricao: `${fornecedorNome} - ${categoria}`,
        data: dataEmissao ? new Date(`${dataEmissao}T12:00:00`) : new Date(),
        vencimento: dataVencimento ? new Date(`${dataVencimento}T12:00:00`) : undefined,
        metodoPagamento,
        categoria,
        contaFinanceiraId: contaBancariaId || undefined,
        contaBancaria: contaSelecionada?.codigoLegado || contaBancariaId || undefined,
        contaBancariaNome: contaSelecionada?.nome || undefined,
        dataLiquidacao: status === 'pago' ? new Date() : undefined,
        pagadorNome: fornecedorNome,
        pagadorDocumento: cnpj || undefined,
        pagadorTipo: 'cnpj',
        observacoes: obsFinal,
        comprovantes: caminhoStorage ? [caminhoStorage] : [],
        comprovanteUrl: caminhoStorage || undefined,
      });

      toast.success(
        status === 'pendente'
          ? 'Despesa lançada com sucesso no Contas a Pagar!'
          : 'Despesa quitada e registrada com sucesso no Financeiro!'
      );

      // Limpa estados e fecha
      handleReset();
      onSucesso?.();
      onClose();
    } catch (err: any) {
      toast.error('Erro ao salvar despesa', {
        description: err.message || 'Falha ao registrar transação.',
      });
    } finally {
      setSalvandoDespesa(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setDadosIa(null);
    setFornecedorNome('');
    setCnpj('');
    setNumeroNota('');
    setChaveAcesso('');
    setValorTotal('');
    setCategoria('Dental / Materiais');
    setStatus('pendente');
    setMetodoPagamento('boleto');
    setItens([]);
    setObservacoes('');
    pararCamera();
    setModoEntrada('upload');
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          handleReset();
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="pb-3 border-b">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-gradient-to-br from-purple-500 to-indigo-600 text-white rounded-lg shadow-sm">
                <Receipt className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold flex items-center gap-2">
                  Scanner de Notas Fiscais & Comprovantes
                  <Badge variant="secondary" className="text-[10px] bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-300">
                    <Sparkles className="h-3 w-3 mr-1" /> Gemini 3.8 Flash
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Tire uma foto ou anexe a nota de dentais, laboratórios ou motoboys para preencher o Contas a Pagar automaticamente.
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* ÁREA DE CAPTURA / PREVIEW */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3">
          {/* LADO ESQUERDO: FOTO / CÂMERA (5 colunas) */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            {/* Seletor de Modo: Upload vs Câmera */}
            <div className="flex gap-2">
              <Button
                type="button"
                variant={modoEntrada === 'upload' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setModoEntrada('upload')}
                className="flex-1 text-xs gap-1.5 h-8"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload / Colar (Ctrl+V)
              </Button>
              <Button
                type="button"
                variant={modoEntrada === 'camera' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setModoEntrada('camera')}
                className="flex-1 text-xs gap-1.5 h-8"
              >
                <Camera className="h-3.5 w-3.5" />
                Câmera do Celular / PC
              </Button>
            </div>

            {/* Painel do Modo Câmera */}
            {modoEntrada === 'camera' && (
              <div className="relative border-2 border-dashed border-indigo-300 dark:border-indigo-800 rounded-xl overflow-hidden bg-black/90 flex flex-col items-center justify-center min-h-[260px]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-[260px] object-cover"
                />

                {isCameraActive && (
                  <div className="absolute bottom-3 left-0 right-0 flex items-center justify-center gap-3 px-3">
                    {cameraDevices.length > 1 && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const next = cameraDevices.find((d) => d.deviceId !== selectedCameraId);
                          if (next) {
                            setSelectedCameraId(next.deviceId);
                            void iniciarCamera(next.deviceId);
                          }
                        }}
                        className="h-9 px-3 text-xs bg-white/80 hover:bg-white text-black gap-1"
                        title="Alternar câmera"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Trocar
                      </Button>
                    )}
                    <Button
                      type="button"
                      onClick={capturarFotoDaCamera}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-9 px-4 gap-1.5 shadow-lg"
                    >
                      <Camera className="h-4 w-4" />
                      Capturar Nota
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Painel do Modo Upload / Preview */}
            {modoEntrada === 'upload' && (
              <div className="flex flex-col gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {previewUrl ? (
                  <div className="relative border rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 group">
                    <img
                      src={previewUrl}
                      alt="Prévia do comprovante"
                      className="w-full max-h-[280px] object-contain p-2"
                    />
                    <div className="absolute top-2 right-2 flex gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-7 w-7 bg-white/90 dark:bg-black/80 hover:bg-white text-xs shadow-sm"
                        title="Trocar imagem"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        onClick={() => {
                          setSelectedFile(null);
                          setPreviewUrl(null);
                          setDadosIa(null);
                        }}
                        className="h-7 w-7 text-xs shadow-sm"
                        title="Remover imagem"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-600 rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer bg-slate-50/50 dark:bg-slate-900/30 transition-colors min-h-[240px]"
                  >
                    <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-full mb-2">
                      <Upload className="h-6 w-6" />
                    </div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Clique para selecionar a Nota ou Cupom
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Ou simplesmente tire um print e dê <kbd className="px-1 py-0.5 bg-slate-200 dark:bg-slate-800 rounded font-mono text-[10px]">Ctrl + V</kbd> aqui
                    </p>
                    <Badge variant="outline" className="mt-3 text-[10px] text-muted-foreground">
                      PNG, JPG, WEBP ou PDF até 15 MB
                    </Badge>
                  </div>
                )}

                {previewUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void processarNotaComIa()}
                    disabled={processandoIa}
                    className="w-full text-xs h-8 gap-1.5 border-purple-200 text-purple-700 hover:bg-purple-50 dark:hover:bg-purple-950/40"
                  >
                    {processandoIa ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-600" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-purple-600" />
                    )}
                    {processandoIa ? 'Decifrando nota com Gemini...' : 'Reanalisar Imagem c/ IA'}
                  </Button>
                )}
              </div>
            )}

            {/* Alerta de feedback de IA */}
            {processandoIa && (
              <div className="p-3 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-xs text-purple-800 dark:text-purple-300 flex items-start gap-2 animate-pulse">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-purple-600 mt-0.5" />
                <div>
                  <span className="font-semibold block">Lendo dados fiscais com visão multimodal...</span>
                  <span className="text-[11px] opacity-90">
                    O Gemini 3.8 Flash está extraindo CNPJ, razão social, itens discriminados e valor total da despesa.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* LADO DIREITO: FORMULÁRIO PRÉ-PREENCHIDO PELA IA (7 colunas) */}
          <div className="lg:col-span-7 flex flex-col gap-3.5">
            <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border rounded-xl space-y-3">
              <div className="flex items-center justify-between pb-1 border-b">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-indigo-600" />
                  Dados Extraídos para o Contas a Pagar
                </span>
                {dadosIa && (
                  <Badge variant="secondary" className="text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Campos preenchidos por IA
                  </Badge>
                )}
              </div>

              {/* Linha 1: Fornecedor e CNPJ */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-8">
                  <Label htmlFor="fornecedorNome" className="text-xs">
                    Fornecedor / Prestador *
                  </Label>
                  <Input
                    id="fornecedorNome"
                    value={fornecedorNome}
                    onChange={(e) => setFornecedorNome(e.target.value)}
                    placeholder="Ex: Dental Cremer, Lab Art Dental, Motoboy..."
                    className="text-xs h-8 mt-1 font-medium"
                  />
                </div>
                <div className="sm:col-span-4">
                  <Label htmlFor="cnpj" className="text-xs">
                    CNPJ / Documento
                  </Label>
                  <Input
                    id="cnpj"
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    placeholder="00.000.000/0000-00"
                    className="text-xs h-8 mt-1 font-mono"
                  />
                </div>
              </div>

              {/* Linha 2: Valor Total, Categoria e Status */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-4">
                  <Label htmlFor="valorTotal" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                    Valor Total (R$) *
                  </Label>
                  <div className="relative mt-1">
                    <span className="absolute left-2.5 top-1.5 text-xs text-muted-foreground font-semibold">
                      R$
                    </span>
                    <Input
                      id="valorTotal"
                      value={valorTotal}
                      onChange={(e) => setValorTotal(e.target.value)}
                      placeholder="0,00"
                      className="text-xs h-8 pl-8 font-bold text-rose-600 dark:text-rose-400"
                    />
                  </div>
                </div>

                <div className="sm:col-span-4">
                  <Label htmlFor="categoria" className="text-xs">
                    Categoria
                  </Label>
                  <Select value={categoria} onValueChange={setCategoria}>
                    <SelectTrigger id="categoria" className="text-xs h-8 mt-1">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIAS_DESPESA.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id} className="text-xs">
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="sm:col-span-4">
                  <Label htmlFor="status" className="text-xs">
                    Situação da Despesa
                  </Label>
                  <Select value={status} onValueChange={(val) => setStatus(val as StatusTransacao)}>
                    <SelectTrigger id="status" className="text-xs h-8 mt-1">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pendente" className="text-xs text-amber-700">
                        ⏳ A Pagar (Contas a Pagar)
                      </SelectItem>
                      <SelectItem value="pago" className="text-xs text-emerald-700">
                        ✓ Já Quitado (Baixa Imediata)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Linha 3: Data Emissão, Data Vencimento e Método de Pagamento */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-4">
                  <Label htmlFor="dataEmissao" className="text-xs">
                    Data da Emissão / Compra
                  </Label>
                  <Input
                    id="dataEmissao"
                    type="date"
                    value={dataEmissao}
                    onChange={(e) => setDataEmissao(e.target.value)}
                    className="text-xs h-8 mt-1"
                  />
                </div>

                <div className="sm:col-span-4">
                  <Label htmlFor="dataVencimento" className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    Data de Vencimento
                  </Label>
                  <Input
                    id="dataVencimento"
                    type="date"
                    value={dataVencimento}
                    onChange={(e) => setDataVencimento(e.target.value)}
                    className="text-xs h-8 mt-1"
                  />
                </div>

                <div className="sm:col-span-4">
                  <Label htmlFor="metodoPagamento" className="text-xs">
                    Forma de Pagamento
                  </Label>
                  <Select
                    value={metodoPagamento}
                    onValueChange={(val) => setMetodoPagamento(val as MetodoPagamento)}
                  >
                    <SelectTrigger id="metodoPagamento" className="text-xs h-8 mt-1">
                      <SelectValue placeholder="Forma" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="boleto" className="text-xs">📄 Boleto Bancário</SelectItem>
                      <SelectItem value="pix" className="text-xs">⚡ PIX</SelectItem>
                      <SelectItem value="cartao" className="text-xs">💳 Cartão de Crédito / Débito</SelectItem>
                      <SelectItem value="transferencia" className="text-xs">🏦 Transferência / TED</SelectItem>
                      <SelectItem value="dinheiro" className="text-xs">💵 Dinheiro (Caixa Físico)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Linha 4: Conta Bancária de Saída e Número da Nota */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-7">
                  <Label htmlFor="contaBancaria" className="text-xs font-semibold">
                    De qual Conta Bancária ou Cartão foi o pagamento? *
                  </Label>
                  <Select value={contaBancariaId} onValueChange={setContaBancariaId}>
                    <SelectTrigger
                      id="contaBancaria"
                      className={`text-xs h-8 mt-1 ${
                        tentouSalvar && !contaBancariaId
                          ? 'border-destructive ring-1 ring-destructive/40'
                          : !contaBancariaId
                          ? 'border-amber-500/60'
                          : ''
                      }`}
                    >
                      <SelectValue placeholder="Selecione a conta bancária ou cartão (obrigatório)..." />
                    </SelectTrigger>
                    <SelectContent>
                      {contasAtivas.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          {c.nome} ({c.instituicao})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!contaBancariaId && (
                    <p
                      className={`text-[10px] font-medium mt-0.5 ${
                        tentouSalvar ? 'text-destructive' : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      Preenchimento obrigatório.
                    </p>
                  )}
                </div>

                <div className="sm:col-span-5">
                  <Label htmlFor="numeroNota" className="text-xs">
                    Nº da Nota / Cupom
                  </Label>
                  <Input
                    id="numeroNota"
                    value={numeroNota}
                    onChange={(e) => setNumeroNota(e.target.value)}
                    placeholder="Ex: NF-e 12458"
                    className="text-xs h-8 mt-1 font-mono"
                  />
                </div>
              </div>

              {/* Tabela de Itens Comprados (Discriminação) */}
              {itens.length > 0 && (
                <div className="border rounded-lg overflow-hidden bg-white dark:bg-black/30 pt-2">
                  <div className="flex items-center justify-between px-3 pb-1 border-b">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Package className="h-3 w-3 text-indigo-500" />
                      Itens Discriminados na Nota ({itens.length})
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setMostrarItens(!mostrarItens)}
                      className="h-5 px-1.5 text-[10px] text-indigo-600"
                    >
                      {mostrarItens ? 'Ocultar' : 'Ver Detalhes'}
                    </Button>
                  </div>

                  {mostrarItens && (
                    <div className="max-h-36 overflow-y-auto divide-y text-[11px]">
                      {itens.map((it, idx) => (
                        <div key={idx} className="px-3 py-1.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-900/40">
                          <div className="flex items-center gap-1.5 truncate pr-2">
                            <span className="font-semibold text-indigo-600">{it.quantidade}x</span>
                            <span className="truncate">{it.descricao}</span>
                          </div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                            R$ {it.valorTotal.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Observações */}
              <div>
                <Label htmlFor="observacoes" className="text-xs">
                  Observações & Chave NFe
                </Label>
                <Textarea
                  id="observacoes"
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Informações adicionais da nota..."
                  className="text-xs mt-1 font-mono"
                />
              </div>
            </div>

            {/* BOTÕES DE AÇÃO */}
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  handleReset();
                  onClose();
                }}
                disabled={salvandoDespesa}
                className="text-xs h-9 px-4"
              >
                Cancelar
              </Button>

              <Button
                type="button"
                onClick={handleSalvarDespesa}
                disabled={salvandoDespesa || !fornecedorNome || !valorTotal}
                className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-semibold text-xs h-9 px-5 gap-1.5 shadow-md"
              >
                {salvandoDespesa ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileCheck className="h-4 w-4" />
                )}
                {status === 'pendente'
                  ? 'Lançar no Contas a Pagar'
                  : 'Lançar Despesa Quitada'}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ModalScannerDespesa;
