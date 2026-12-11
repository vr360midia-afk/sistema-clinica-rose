import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { OrcamentoItemRow } from '@/components/orcamentos/OrcamentoItemRow';
import { OrcamentoResumoFinanceiroCard, OrcamentoResumoCompactoBar } from '@/components/orcamentos/OrcamentoResumoFinanceiroCard';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ClipboardList, Plus, Trash2, Ban, MessageCircle, Check, X, Handshake, FileText, Pencil, FileSignature, Sparkles, CalendarDays, Link as LinkIcon, Layers, CreditCard, Wallet, CheckCircle2, RefreshCw, Search, ChevronsUpDown, Calculator, Eye, DollarSign, Lock, AlertCircle, AlertTriangle, Clock, Download, ExternalLink, ShieldCheck, Loader2, Gift, MoreVertical, ChevronDown, ChevronUp } from 'lucide-react';
import { resolverEstadoFluxoContratual } from '@/utils/contratoStatusOficial';
import { CompactContractTimeline, CompactToggleRow, MobileBottomSheet, type MobileSheetAction } from '@/components/mobile/MobileDesignSystem';
import { ModalExcluirRegistroFinanceiro } from '@/components/financeiro/ModalExcluirRegistroFinanceiro';
import { supabase } from '@/integrations/supabase/client';
import ModalApresentarOrcamento from '@/components/orcamentos/ModalApresentarOrcamento';
import { Switch } from '@/components/ui/switch';
import { useOrcamentos, OrcamentoItem, Orcamento } from '@/hooks/useOrcamentos';
import { useUserRoles } from '@/hooks/useUserRoles';
import { useProcedimentos } from '@/hooks/useProcedimentos';
import { useParceiros, TipoRepasse } from '@/hooks/useParceiros';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useConfiguracoesContrato } from '@/hooks/useConfiguracoesContrato';
import { useDocumentosClinicos } from '@/hooks/useDocumentosClinicos';
import { useDentistas } from '@/hooks/useDentistas';
import { gerarOrcamentoPdf } from '@/utils/orcamentoPdf';
import { openWhatsApp } from '@/lib/whatsapp';
import { extrairTextoModelo, getCacheMensagensWhatsapp, renderizarMensagemWhatsappCentral } from '@/utils/mensagensWhatsappCentral';
import { formatMoney } from '@/utils/exportCsv';
import { toast } from 'sonner';
import ContratoModal from '@/components/contratos/ContratoModal';
import {
  garantirOrcamentoPersistidoComToken,
  gerarContratoDoOrcamentoAprovado,
  construirUrlPublicaOrcamento,
  enviarNovaPropostaOrcamento,
} from '@/utils/orcamentoEngine';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { isContratoLenteResina, isContratoEndodontia, mapearDadosContrato, gerarLinkAssinaturaContrato, construirUrlPublicaContrato, parseBrMoney, garantirContratoPersistido, emitirContratoPersistido, gerarHtmlContrato, validarDadosContratada, validarCronogramaFinanceiroContrato } from '@/utils/contratoEngine';
import { copiarTextoParaClipboard } from '@/utils/clipboardHelper';
import { downloadHtmlAsPdf } from '@/utils/pdfDownload';
import { reconciliarContratosEOrcamentos } from '@/utils/reconciliacaoContratos';
import { obterPdfContratoOficialDefinitivo } from '@/utils/contratoPdfOficial';
import { somarMesesSeguro } from '@/utils/documentoFormat';
import { downloadTcleLentesResinaPdf } from '@/utils/tcleLentesResina';
import { useMaquinasCartao, calcularTaxaCartao, extrairDetalhesCartaoDeTexto } from '@/hooks/useMaquinasCartao';
import { useContasFinanceirasV4 } from '@/hooks/useContasFinanceirasV4';
import {
  CondicaoPagamento,
  TipoCondicaoPagamento,
  parseCondicoesPagamento,
  serializarCondicoesPagamento,
  calcularDescricaoCondicao,
  gerarTextoWhatsAppCondicoes,
  gerarTrioPropostasSugeridas,
  obterCondicaoAtiva,
  obterTextoCondicaoParaContrato,
  filtrarApenasCondicaoEscolhida,
  ItemFormaComposta,
  montarTextoFormasCompostas,
  parseTextoParaFormasCompostas,
  parseMoedaTexto,
  calcularResumoCartaoCondicao,
  recalcularValoresCondicaoComNovoTotal,
} from '@/utils/orcamentoCondicoes';
import CardSimulacaoTaxasCartao, { BadgeLiquidoInternoCartao } from '@/components/orcamentos/CardSimulacaoTaxasCartao';
import { EditorPropostasComerciais } from '@/components/orcamentos/EditorPropostasComerciais';
import { OrcamentoInteligentePanel } from '@/components/orcamentos/OrcamentoInteligentePanel';
import { isOrcamentoInteligenteEnabled } from '@/config/featureFlags';
import type { ResultadoInterpretacaoInteligente } from '@/utils/orcamentoInteligenteEngine';
import { CampoMoedaBRL } from '@/components/orcamentos/CampoMoedaBRL';
import { CampoPercentualBR } from '@/components/orcamentos/CampoPercentualBR';
import {
  type PropostaComercialCanonica,
  type NegociacaoCanonicaV3,
  reaisParaCentavos,
  centavosParaReais,
  calcularPercentualPorValorCentavos,
  calcularValorCentavosPorPercentual,
  extrairNegociacaoV3Direta,
  converterCondicaoLegadaParaPropostaV3,
  converterPropostaV3ParaCondicaoCompativel,
  serializarNegociacaoV3,
  aplicarModeloRapido,
  validarPropostaComercial,
  validarItensOrcamento,
  validarOrcamentoCompletoV3,
  calcularHierarquiaOrcamento,
  sincronizarPropostaComValorOrcamento,
  formatarCentavos,
  recalcularPropostaComercial,
  gerarResumoFinanceiroContratual,
} from '@/utils/composicaoFinanceira';
import { planejarSincronizacaoFinanceiraIdempotente } from '@/utils/sincronizacaoFinanceira';
import { useAuth } from '@/context/AuthContext';
import {
  lerRascunhoSeguro,
  removerRascunhoSeguro,
  salvarRascunhoSeguro,
  type EnvelopeRascunhoSeguro,
} from '@/utils/rascunhoSeguroEngine';
import { hojeIsoMaceio } from '@/utils/dateMaceio';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';

const formatIsoDate = (d: Date) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatBrDate = (isoStr: string) => {
  if (!isoStr) return '';
  if (isoStr.includes('/')) return isoStr;
  const partes = isoStr.split('-');
  if (partes.length === 3) {
    const [ano, mes, dia] = partes;
    return `${dia}/${mes}/${ano}`;
  }
  return isoStr;
};

const gerarDatasPadrao = (qtdParcelas: number, dia: number) => {
  const datas: string[] = [];
  const hoje = new Date();
  for (let i = 0; i < qtdParcelas; i++) {
    const d = somarMesesSeguro(hoje, i + 1, dia);
    datas.push(formatIsoDate(d));
  }
  return datas;
};

const parseDateSafe = (val: string | Date | undefined): Date => {
  if (!val) return new Date();
  if (val instanceof Date) return isNaN(val.getTime()) ? new Date() : val;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.split('T')[0].split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(s)) {
    const [d, m, y] = s.split('/').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
};

const calcularSequenciaParcelas = (
  qtd: number,
  valorTotalSaldo: number,
  dataPrimeiroVencIso: string | undefined,
  diaFixo: number | undefined,
  metodo: string
) => {
  if (qtd <= 0) return [];
  const baseDate = parseDateSafe(dataPrimeiroVencIso);
  const diaAlvo = diaFixo || baseDate.getDate();
  const valParc = qtd > 0 ? Number((valorTotalSaldo / qtd).toFixed(2)) : 0;

  const sequencia: Array<{
    numero: number;
    dataVencimento: string;
    dataIso: string;
    valor: number;
    metodo: string;
  }> = [];

  for (let i = 0; i < qtd; i++) {
    const d = i === 0 ? baseDate : somarMesesSeguro(baseDate, i, diaAlvo);
    sequencia.push({
      numero: i + 1,
      dataVencimento: d.toLocaleDateString('pt-BR'),
      dataIso: formatIsoDate(d),
      valor: valParc,
      metodo,
    });
  }
  return sequencia;
};

interface Props {
  patient: any;
}

const PatientOrcamentos = ({ patient }: Props) => {
  const {
    orcamentos,
    loading,
    saveOrcamento,
    updateStatus,
    aprovarOrcamentoAtomico,
    vincularContratoOrcamento,
    deleteOrcamento,
    reload,
  } = useOrcamentos(patient?.id);
  const { user, clinicaId } = useAuth();
  const { podeAprovarOrcamentos } = useUserRoles();
  const { procedimentos } = useProcedimentos();
  const { parceiros, addParceiro, refetch: refetchParceiros } = useParceiros();
  const { configuracoes } = useConfiguracoes();
  const { configContrato } = useConfiguracoesContrato();
  const { documentos, salvarDocumento, reload: reloadDocumentos } = useDocumentosClinicos(patient?.id);
  const [detalhesOrcamentoAberto, setDetalhesOrcamentoAberto] = useState<Record<string, boolean>>({});
  const [sheetAcoesOrcamento, setSheetAcoesOrcamento] = useState<Orcamento | null>(null);
  const { dentistas } = useDentistas();
  const { transacoes, addTransacao, updateTransacao, deleteTransacao, updatePaciente, reloadTransacoes } = useDentalSystem();
  const { operadoras, operadoraPadrao, config: configMaquinas } = useMaquinasCartao();
  const { contasAtivas: contasFinanceirasV4Ativas, obterResolucaoPadraoParaMeio } = useContasFinanceirasV4();

  const [open, setOpen] = useState(false);
  const orcamentoFormSnapshotInicialRef = useRef<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('Plano de tratamento');
  const [itens, setItens] = useState<OrcamentoItem[]>([]);
  const [desconto, setDesconto] = useState(0);
  const [ocultarValorTotal, setOcultarValorTotal] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [formasPagamento, setFormasPagamento] = useState('');
  const [modoFormaPagamento, setModoFormaPagamento] = useState<'propostas' | 'livre'>('propostas');
  const [condicoesNegociacao, setCondicoesNegociacao] = useState<CondicaoPagamento[]>([]);
  const [condicaoAtivaId, setCondicaoAtivaId] = useState<string>('');
  const [propostasV3, setPropostasV3] = useState<PropostaComercialCanonica[]>([]);
  const [propostaPadraoIdV3, setPropostaPadraoIdV3] = useState<string | null>(null);
  const [propostaAprovadaIdV3, setPropostaAprovadaIdV3] = useState<string | null>(null);
  const [historicoPropostasV3, setHistoricoPropostasV3] = useState<PropostaComercialCanonica[]>([]);
  const [modalEdicaoCondicaoOpen, setModalEdicaoCondicaoOpen] = useState(false);
  const [condicaoEmEdicao, setCondicaoEmEdicao] = useState<Partial<CondicaoPagamento> | null>(null);
  const [selectKey, setSelectKey] = useState(0);
  const [statusEdicao, setStatusEdicao] = useState<any>('rascunho');
  const [modalDetalhesAjusteOpen, setModalDetalhesAjusteOpen] = useState(false);
  const [orcamentoVisualizandoAjuste, setOrcamentoVisualizandoAjuste] = useState<Orcamento | null>(null);
  const [modalEnviarNovaPropostaOpen, setModalEnviarNovaPropostaOpen] = useState(false);
  const [orcamentoParaNovaProposta, setOrcamentoParaNovaProposta] = useState<Orcamento | null>(null);
  const [salvandoNovaProposta, setSalvandoNovaProposta] = useState(false);
  const [contratoModalOpen, setContratoModalOpen] = useState(false);
  const [contratoOrcamento, setContratoOrcamento] = useState<Orcamento | null>(null);
  const [apresentarOrcamento, setApresentarOrcamento] = useState<Orcamento | null>(null);

  // Estado para exclusão ou cancelamento financeiro seguro com governança
  const [modalExcluirOpen, setModalExcluirOpen] = useState(false);
  const [orcamentoParaExcluir, setOrcamentoParaExcluir] = useState<Orcamento | null>(null);
  const [modoCriacaoModal, setModoCriacaoModal] = useState<'manual' | 'inteligente'>('manual');
  const [etapaCriacaoMobile, setEtapaCriacaoMobile] = useState<1 | 2 | 3>(1);
  const [pendenteSubstituirInteligente, setPendenteSubstituirInteligente] =
    useState<ResultadoInterpretacaoInteligente | null>(null);
  const [rascunhoOrcamentoPendente, setRascunhoOrcamentoPendente] = useState<{
    envelope: EnvelopeRascunhoSeguro<{
      titulo: string;
      itens: OrcamentoItem[];
      desconto: number;
      ocultarValorTotal: boolean;
      observacoes: string;
      propostasV3: PropostaComercialCanonica[];
    }>;
    conflitoServidor: boolean;
    motivoConflito?: string;
  } | null>(null);

  const chaveRascunhoOrcamento = useMemo(() => {
    if (!clinicaId || !user?.id || !patient?.id) return null;
    return {
      clinicaId,
      userId: user.id,
      escopo: 'orcamento' as const,
      entidadeId: `${patient.id}:${editingId || 'novo'}`,
    };
  }, [clinicaId, user?.id, patient?.id, editingId]);

  useEffect(() => {
    if (!open || !chaveRascunhoOrcamento) {
      setRascunhoOrcamentoPendente(null);
      return;
    }
    const orcAtual = editingId ? orcamentos.find((o) => o.id === editingId) : null;
    const leitura = lerRascunhoSeguro<{
      titulo: string;
      itens: OrcamentoItem[];
      desconto: number;
      ocultarValorTotal: boolean;
      observacoes: string;
      propostasV3: PropostaComercialCanonica[];
    }>(chaveRascunhoOrcamento, {
      servidorAtual: orcAtual
        ? {
            updatedAt: (orcAtual as any).atualizadoEm || (orcAtual as any).updated_at || null,
            version: (orcAtual as any).versao ?? null,
          }
        : null,
    });
    if (leitura.encontrado && leitura.envelope) {
      setRascunhoOrcamentoPendente({
        envelope: leitura.envelope,
        conflitoServidor: leitura.conflitoServidor,
        motivoConflito: leitura.motivoConflito,
      });
    } else {
      setRascunhoOrcamentoPendente(null);
    }
  }, [open, chaveRascunhoOrcamento, editingId, orcamentos]);

  useEffect(() => {
    if (!open || !chaveRascunhoOrcamento) return;
    if (itens.length === 0 && !observacoes.trim() && propostasV3.length === 0) return;
    const orcAtual = editingId ? orcamentos.find((o) => o.id === editingId) : null;
    const timer = window.setTimeout(() => {
      salvarRascunhoSeguro(
        chaveRascunhoOrcamento,
        {
          titulo,
          itens,
          desconto,
          ocultarValorTotal,
          observacoes,
          propostasV3,
        },
        {
          baseServerUpdatedAt: (orcAtual as any)?.atualizadoEm || (orcAtual as any)?.updated_at || null,
          baseServerVersion: (orcAtual as any)?.versao ?? null,
        }
      );
    }, 900);
    return () => window.clearTimeout(timer);
  }, [open, chaveRascunhoOrcamento, editingId, orcamentos, titulo, itens, desconto, ocultarValorTotal, observacoes, propostasV3]);

  // Captura estado inicial ao abrir o modal de criação/edição para proteger contra descarte acidental (Seção 8)
  useEffect(() => {
    if (!open) {
      orcamentoFormSnapshotInicialRef.current = null;
      setEtapaCriacaoMobile(1);
      return;
    }
    const timer = window.setTimeout(() => {
      orcamentoFormSnapshotInicialRef.current = JSON.stringify({
        titulo,
        itens,
        desconto,
        observacoes,
        propostas: propostasV3.map((p) => ({
          id: p.id,
          titulo: p.titulo,
          descontoCentavos: p.descontoCentavos,
          acrescimoCentavos: p.acrescimoCentavos,
          formas: p.formas.map((f) => ({ m: f.meio, v: f.valorCentavos, n: f.parcelas })),
        })),
      });
    }, 60);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingId]);

  const aplicarResultadoInteligenteNoFormulario = (res: ResultadoInterpretacaoInteligente) => {
    if (!res.validoParaAplicar || res.propostas.length === 0) return;

    if (
      (res.modoAplicado === 'completo' || res.modoAplicado === 'alterar') &&
      res.itensInterpretados &&
      res.itensInterpretados.length > 0
    ) {
      setOcultarValorTotal(false);
      setItens(
        res.itensInterpretados.map((it) => ({
          nome: it.nome,
          quantidade: it.quantidade,
          valor: it.valorUnitario,
        }))
      );
      if (res.modoAplicado === 'completo') {
        setDesconto(centavosParaReais(res.descontoGlobalCentavos));
        if (res.tituloSugerido && (!titulo.trim() || titulo.trim().toLowerCase() === 'plano de tratamento')) {
          setTitulo(res.tituloSugerido);
        }
      }
    }

    if (res.observacoesSugeridas) {
      setObservacoes((prev) =>
        prev.trim() ? `${prev.trim()}\n${res.observacoesSugeridas}` : res.observacoesSugeridas || ''
      );
    }

    const padraoId = res.propostaPadraoId || res.propostas[0]?.id || null;
    setModoFormaPagamento('propostas');
    setPropostasV3(res.propostas);
    setPropostaPadraoIdV3(padraoId);
    setCondicoesNegociacao(
      res.propostas.map((p) => converterPropostaV3ParaCondicaoCompativel(p) as CondicaoPagamento)
    );
    setCondicaoAtivaId(padraoId || '');
    setPendenteSubstituirInteligente(null);

    toast.success(
      'Configuração aplicada ao rascunho! Revise os campos preenchidos e clique em Salvar orçamento.'
    );
  };

  const handleSolicitarExclusaoOrcamento = (orc: Orcamento) => {
    setOrcamentoParaExcluir(orc);
    setModalExcluirOpen(true);
  };

  // Estado para Visualizador Dedicado do PDF Bilateral Oficial Assinado (Storage privado)
  const [visualizadorPdfAssinado, setVisualizadorPdfAssinado] = useState<{
    isOpen: boolean;
    pdfUrl: string | null;
    titulo: string;
    identificador: string;
    loading: boolean;
    error: string | null;
    blob: Blob | null;
    signedUrl: string | null;
    tentarNovamenteFn?: () => void;
  }>({
    isOpen: false,
    pdfUrl: null,
    titulo: '',
    identificador: '',
    loading: false,
    error: null,
    blob: null,
    signedUrl: null,
  });

  // Auto-reconciliação de contratos e orçamentos assinados com Supabase
  useEffect(() => {
    if (!patient?.id || loading) return;
    const temAprovado = (orcamentos || []).some((o) => o.status === 'aprovado');
    const temContrato = (documentos || []).some((d) => d.tipo === 'contrato');
    if (temAprovado && temContrato) {
      void reconciliarContratosEOrcamentos(patient.id).then((res) => {
        if (res.orcamentosAtualizados > 0) {
          reload?.();
        }
      });
    }
  }, [patient?.id, loading, orcamentos?.length, documentos?.length]);

  // Aprovação com lançamento financeiro e fechamento de contrato
  const [aprovandoOrcamento, setAprovandoOrcamento] = useState<Orcamento | null>(null);
  const [lancandoFinanceiro, setLancandoFinanceiro] = useState(false);
  const [erroAprovacaoMsg, setErroAprovacaoMsg] = useState<string | null>(null);
  const aprovacaoEmAndamentoRef = useRef(false);
  const [darBaixaImediataAprovacao, setDarBaixaImediataAprovacao] = useState(false);
  const [condicoesAprovacao, setCondicoesAprovacao] = useState<CondicaoPagamento[]>([]);
  const [condicaoEscolhidaAprovacaoId, setCondicaoEscolhidaAprovacaoId] = useState<string>('');
  const [flexibilizandoAprovacao, setFlexibilizandoAprovacao] = useState(false);
  const [condicaoAprovacaoEmEdicao, setCondicaoAprovacaoEmEdicao] = useState<Partial<CondicaoPagamento> | null>(null);

  // Assistente de Máquina de Cartão (PagBank / InfinitePay / etc.)
  const [cartaoAssistenteAtivo, setCartaoAssistenteAtivo] = useState(false);
  const [cartaoOperadoraId, setCartaoOperadoraId] = useState<string>('infinitepay');
  const [cartaoTipo, setCartaoTipo] = useState<'credito' | 'debito'>('credito');
  const [cartaoParcelas, setCartaoParcelas] = useState<number>(3);
  const [cartaoTaxaPercentualManual, setCartaoTaxaPercentualManual] = useState<string>('');
  const [cartaoTaxaValorManual, setCartaoTaxaValorManual] = useState<string>('');

  // PIX Parcelado
  const [pixParceladoAtivo, setPixParceladoAtivo] = useState(false);
  const [pixEntrada, setPixEntrada] = useState<number>(0);
  const [pixDataEntrada, setPixDataEntrada] = useState<string>(() => formatIsoDate(new Date()));
  const [pixEntradaSituacao, setPixEntradaSituacao] = useState<'A vencer' | 'Quitada'>('A vencer');
  const [pixParcelas, setPixParcelas] = useState<number>(3);
  const [pixDiaVencimento, setPixDiaVencimento] = useState<number>(10);
  const [pixDatasParcelas, setPixDatasParcelas] = useState<string[]>(() => gerarDatasPadrao(3, 10));
  const [pixSituacoesParcelas, setPixSituacoesParcelas] = useState<Array<'A vencer' | 'Quitada'>>(() => ['A vencer', 'A vencer', 'A vencer']);

  // Assistente de Entrada + Saldo (Permite colocar um valor de entrada apenas e depois preencher o restante)
  const [entradaAssistenteAtivo, setEntradaAssistenteAtivo] = useState(false);
  const [valorEntrada, setValorEntrada] = useState<number>(0);
  const [metodoEntrada, setMetodoEntrada] = useState<'pix' | 'dinheiro' | 'cartao_debito' | 'cartao_credito' | 'transferencia'>('pix');
  const [dataEntrada, setDataEntrada] = useState<string>(() => formatIsoDate(new Date()));
  const [situacaoEntrada, setSituacaoEntrada] = useState<'Quitada' | 'A vencer'>('Quitada');
  const [modalidadeSaldo, setModalidadeSaldo] = useState<'combinar' | 'cartao' | 'pix_parcelado' | 'boleto' | 'conclusao'>('combinar');
  const [saldoCartaoOperadoraId, setSaldoCartaoOperadoraId] = useState<string>('infinitepay');
  const [saldoCartaoParcelas, setSaldoCartaoParcelas] = useState<number>(3);
  const [saldoCartaoTaxaPercentualManual, setSaldoCartaoTaxaPercentualManual] = useState<string>('');
  const [saldoCartaoTaxaValorManual, setSaldoCartaoTaxaValorManual] = useState<string>('');
  const [saldoPixParcelas, setSaldoPixParcelas] = useState<number>(3);
  const [saldoPixDiaVencimento, setSaldoPixDiaVencimento] = useState<number>(10);
  const [saldoBoletoParcelas, setSaldoBoletoParcelas] = useState<number>(3);
  const [saldoBoletoDiaVencimento, setSaldoBoletoDiaVencimento] = useState<number>(10);

  // Múltiplas Formas de Pagamento (Entrada + Cartão / Split)
  const [multiplasFormasAtivo, setMultiplasFormasAtivo] = useState(false);
  const [formasMultiplas, setFormasMultiplas] = useState<
    Array<{
      id: string;
      rotulo: string;
      metodo: 'pix' | 'cartao' | 'dinheiro' | 'boleto' | 'transferencia' | 'pix_parcelado';
      valor: number;
      parcelas: number;
      diaVencimento: number;
      dataPagamento?: string;
      datasParcelas?: string[];
      situacao?: 'A vencer' | 'Quitada' | 'Autorizado';
      situacoesParcelas?: Array<'A vencer' | 'Quitada' | 'Autorizado'>;
      operadoraCartaoId?: string;
      tipoCartao?: 'credito' | 'debito';
      taxaCartaoPercentual?: number;
      taxaCartaoValor?: number;
    }>
  >(() => {
    const hoje = formatIsoDate(new Date());
    return [
      { id: '1', rotulo: 'Entrada', metodo: 'pix', valor: 0, parcelas: 1, diaVencimento: 10, dataPagamento: hoje, datasParcelas: [hoje], situacao: 'A vencer', situacoesParcelas: ['A vencer'] },
      { id: '2', rotulo: 'Restante', metodo: 'cartao', valor: 0, parcelas: 3, diaVencimento: 10, dataPagamento: hoje, datasParcelas: gerarDatasPadrao(3, 10), situacao: 'Autorizado', situacoesParcelas: ['Autorizado', 'Autorizado', 'Autorizado'], operadoraCartaoId: 'infinitepay', tipoCartao: 'credito' },
    ];
  });

  // Busca e seleção rápida de procedimentos pré-cadastrados por nome
  const [openBuscaProcedimento, setOpenBuscaProcedimento] = useState(false);
  const [buscaProcedimento, setBuscaProcedimento] = useState('');
  const [selectedProcedimentoIndex, setSelectedProcedimentoIndex] = useState(0);
  const comboboxProcedimentoRef = useRef<HTMLDivElement>(null);
  const inputBuscaProcedimentoRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        comboboxProcedimentoRef.current &&
        !comboboxProcedimentoRef.current.contains(e.target as Node)
      ) {
        setOpenBuscaProcedimento(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (openBuscaProcedimento && itemRefs.current[selectedProcedimentoIndex]) {
      itemRefs.current[selectedProcedimentoIndex]?.scrollIntoView({
        block: 'nearest',
      });
    }
  }, [selectedProcedimentoIndex, openBuscaProcedimento]);

  // Parceria
  const [parceriaAtiva, setParceriaAtiva] = useState(false);
  const [parceiroId, setParceiroId] = useState('');
  const [tipoRepasse, setTipoRepasse] = useState<TipoRepasse>('percentual');
  const [valorRepasse, setValorRepasse] = useState(0);
  const [novoParceiro, setNovoParceiro] = useState(false);
  const [novoNome, setNovoNome] = useState('');

  const hierarquiaOrcamento = useMemo(
    () =>
      calcularHierarquiaOrcamento({
        itens,
        descontoGeralCentavos: reaisParaCentavos(desconto),
        modoProcedimentos: ocultarValorTotal ? 'alternativas' : 'cumulativo',
      }),
    [itens, desconto, ocultarValorTotal]
  );
  const subtotalCentavos = hierarquiaOrcamento.subtotalProcedimentosCentavos;
  const descontoCentavos = hierarquiaOrcamento.descontoGeralCentavos;
  const totalCentavos = hierarquiaOrcamento.valorFinalOrcamentoCentavos;
  const subtotal = hierarquiaOrcamento.subtotalProcedimentos;
  const total = hierarquiaOrcamento.valorFinalOrcamento;

  // Ajuste do Valor Final com cálculo automático de desconto (em centavos exatos)
  const [modoCalculoValor, setModoCalculoValor] = useState<'desconto' | 'valor_final'>('desconto');
  const [inputValorFinal, setInputValorFinal] = useState<string>('');

  const handleDescontoCentavosChange = (novoDescCentavos: number) => {
    const clamped = Math.max(0, Math.min(subtotalCentavos, Math.round(novoDescCentavos || 0)));
    setDesconto(centavosParaReais(clamped));
    setInputValorFinal(String(centavosParaReais(Math.max(0, subtotalCentavos - clamped))));
  };

  const handleValorFinalCentavosChange = (novoFinalCentavos: number) => {
    const alvo = Math.max(0, Math.round(novoFinalCentavos || 0));
    setInputValorFinal(String(centavosParaReais(alvo)));
    if (alvo >= subtotalCentavos) {
      setDesconto(0);
    } else {
      const novoDescCent = Math.max(0, subtotalCentavos - alvo);
      setDesconto(centavosParaReais(novoDescCent));
    }
  };

  const aplicarDescontoPercentual = (percentual: number) => {
    if (subtotalCentavos <= 0) return;
    const descCent = Math.round((subtotalCentavos * percentual) / 100);
    const finalCent = Math.max(0, subtotalCentavos - descCent);
    setDesconto(centavosParaReais(descCent));
    setInputValorFinal(String(centavosParaReais(finalCent)));
    toast.success(`Desconto de ${percentual}% aplicado (-${formatarCentavos(descCent)})! Valor final: ${formatarCentavos(finalCent)}`);
  };

  const arredondarValorFinalPara = (divisor: number) => {
    if (subtotal <= 0) return;
    const arredondado = Math.floor(subtotal / divisor) * divisor;
    if (arredondado <= 0 || arredondado >= subtotal) return;
    const arredCent = reaisParaCentavos(arredondado);
    const descCent = Math.max(0, subtotalCentavos - arredCent);
    setDesconto(centavosParaReais(descCent));
    setInputValorFinal(String(arredondado));
    toast.success(`Valor final arredondado para ${formatarCentavos(arredCent)}! Desconto calculado: ${formatarCentavos(descCent)}`);
  };

  const montarTextoMultiplasFormas = (lista: typeof formasMultiplas) => {
    const partes: string[] = [];
    for (const f of lista) {
      if (!f.valor || f.valor <= 0) continue;
      const op = operadoras.find((o) => o.id === f.operadoraCartaoId) || operadoraPadrao;
      const opNome = op?.nome || 'Cartão';
      const isDeb = f.tipoCartao === 'debito';

      const nomeMetodo =
        f.metodo === 'pix'
          ? 'PIX'
          : f.metodo === 'cartao'
            ? (isDeb ? `Cartão de Débito (${opNome})` : `Cartão de Crédito (${opNome})`)
            : f.metodo === 'dinheiro'
              ? 'Dinheiro'
              : f.metodo === 'boleto'
                ? 'Boleto Bancário'
                : f.metodo === 'pix_parcelado'
                  ? 'PIX Parcelado'
                  : 'Transferência';

      const sitPadrao = f.situacao || (f.metodo === 'cartao' ? 'Autorizado' : 'A vencer');
      const temSitsDiferentes =
        (f.parcelas || 1) > 1 &&
        f.situacoesParcelas &&
        f.situacoesParcelas.length === f.parcelas &&
        f.situacoesParcelas.some((s) => s !== f.situacoesParcelas![0]);

      let sitStr = '';
      if (temSitsDiferentes && f.situacoesParcelas) {
        sitStr = ` [${f.situacoesParcelas.join(', ')}]`;
      } else {
        sitStr = ` [${sitPadrao}]`;
      }

      if (f.metodo === 'cartao') {
        const taxaStr =
          f.taxaCartaoValor !== undefined && f.taxaCartaoValor > 0
            ? ` [taxa: ${formatMoney(f.taxaCartaoValor)}${f.taxaCartaoPercentual ? ` / ${f.taxaCartaoPercentual}%` : ''}]`
            : '';
        if (isDeb) {
          const dataStr = f.dataPagamento ? ` (em ${formatBrDate(f.dataPagamento)})` : '';
          partes.push(`${f.rotulo}: ${formatMoney(f.valor)} via Débito${taxaStr}${dataStr}${sitStr}`);
        } else {
          const valParc = (f.parcelas || 1) > 1 ? f.valor / f.parcelas : f.valor;
          if ((f.parcelas || 1) > 1) {
            partes.push(
              `${f.rotulo}: ${formatMoney(f.valor)} em ${f.parcelas}x de ${formatMoney(valParc)} no Cartão de Crédito${taxaStr}${sitStr}`
            );
          } else {
            const dataStr = f.dataPagamento ? ` (em ${formatBrDate(f.dataPagamento)})` : '';
            partes.push(`${f.rotulo}: ${formatMoney(f.valor)} via Cartão de Crédito à vista${taxaStr}${dataStr}${sitStr}`);
          }
        }
      } else if ((f.parcelas || 1) > 1 && (f.metodo === 'pix_parcelado' || f.metodo === 'boleto')) {
        const valParc = f.valor / f.parcelas;
        const datasBr = (f.datasParcelas || []).filter(Boolean).map(formatBrDate);
        let infoDatas = '';
        if (datasBr.length > 0) {
          infoDatas = ` (Vencimentos: ${datasBr.join(', ')})`;
        } else {
          infoDatas = ` (Vencimento todo dia ${f.diaVencimento || 10})`;
        }
        partes.push(
          `${f.rotulo}: ${formatMoney(f.valor)} em ${f.parcelas}x de ${formatMoney(valParc)} no ${nomeMetodo}${infoDatas}${sitStr}`
        );
      } else {
        const isSaldoCombinar = f.rotulo.toLowerCase().includes('combinar');
        if (isSaldoCombinar) {
          partes.push(`${f.rotulo}: ${formatMoney(f.valor)} a combinar`);
        } else {
          const dataStr = f.dataPagamento ? ` (em ${formatBrDate(f.dataPagamento)})` : '';
          partes.push(`${f.rotulo}: ${formatMoney(f.valor)} via ${nomeMetodo}${dataStr}${sitStr}`);
        }
      }
    }
    return partes.join(' + ');
  };

  const handleToggleMultiplasFormas = () => {
    const novo = !multiplasFormasAtivo;
    setMultiplasFormasAtivo(novo);
    if (novo) {
      setPixParceladoAtivo(false);
      setCartaoAssistenteAtivo(false);
      const entradaSugerida = Math.round(total * 0.2);
      const restanteSugerido = Math.max(0, total - entradaSugerida);
      const hojeIso = formatIsoDate(new Date());
      const inicial = [
        {
          id: '1',
          rotulo: 'Entrada',
          metodo: 'pix' as const,
          valor: entradaSugerida,
          parcelas: 1,
          diaVencimento: 10,
          dataPagamento: hojeIso,
          datasParcelas: [hojeIso],
          situacao: 'A vencer' as const,
          situacoesParcelas: ['A vencer' as const],
        },
        {
          id: '2',
          rotulo: 'Restante',
          metodo: 'cartao' as const,
          valor: restanteSugerido,
          parcelas: 3,
          diaVencimento: 10,
          dataPagamento: hojeIso,
          datasParcelas: gerarDatasPadrao(3, 10),
          situacao: 'Autorizado' as const,
          situacoesParcelas: ['Autorizado' as const, 'Autorizado' as const, 'Autorizado' as const],
          operadoraCartaoId: configMaquinas.operadoraPadraoId || 'infinitepay',
          tipoCartao: 'credito' as const,
        },
      ];
      setFormasMultiplas(inicial);
      setFormasPagamento(montarTextoMultiplasFormas(inicial));
    }
  };

  const handleAtualizarFormaMultipla = (idx: number, campos: Partial<(typeof formasMultiplas)[number]>) => {
    const novas = formasMultiplas.map((item, i) => {
      if (i !== idx) return item;
      const atualizado = { ...item, ...campos };

      // Se for cartão, garante operadora e modalidade
      if (atualizado.metodo === 'cartao') {
        if (!atualizado.operadoraCartaoId) {
          atualizado.operadoraCartaoId = configMaquinas.operadoraPadraoId || 'infinitepay';
        }
        if (!atualizado.tipoCartao) {
          atualizado.tipoCartao = 'credito';
        }
      }

      // Se alterou a quantidade de parcelas, ajusta o array de datas de vencimento e situações
      if (campos.parcelas !== undefined && campos.parcelas !== item.parcelas) {
        const qtd = campos.parcelas;
        const diaBase = atualizado.diaVencimento || 10;
        const hoje = new Date();
        const novasDatas: string[] = [];
        for (let p = 0; p < qtd; p++) {
          if (item.datasParcelas?.[p]) {
            novasDatas.push(item.datasParcelas[p]);
          } else {
            const targetMonth = hoje.getMonth() + (p + 1);
            const d = new Date(hoje.getFullYear(), targetMonth, 1);
            const maxDias = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
            d.setDate(Math.min(diaBase, maxDias));
            novasDatas.push(formatIsoDate(d));
          }
        }
        atualizado.datasParcelas = novasDatas;
        const sitBase = item.situacao || (atualizado.metodo === 'cartao' ? 'Autorizado' : 'A vencer');
        atualizado.situacoesParcelas = Array.from({ length: qtd }, (_, p) => item.situacoesParcelas?.[p] || sitBase);
      }

      // Se alterou a situação geral, sincroniza as parcelas
      if (campos.situacao !== undefined && campos.situacao !== item.situacao) {
        atualizado.situacoesParcelas = Array.from({ length: atualizado.parcelas || 1 }, () => campos.situacao!);
      }

      // Se alterou o método para cartão ou outro, ajusta situação padrão se apropriado
      if (campos.metodo !== undefined && campos.metodo !== item.metodo) {
        if (campos.metodo === 'cartao' && atualizado.situacao === 'A vencer') {
          atualizado.situacao = 'Autorizado';
          atualizado.situacoesParcelas = Array.from({ length: atualizado.parcelas || 1 }, () => 'Autorizado');
          atualizado.operadoraCartaoId = atualizado.operadoraCartaoId || configMaquinas.operadoraPadraoId || 'infinitepay';
          atualizado.tipoCartao = atualizado.tipoCartao || 'credito';
        } else if (campos.metodo !== 'cartao' && atualizado.situacao === 'Autorizado') {
          atualizado.situacao = 'A vencer';
          atualizado.situacoesParcelas = Array.from({ length: atualizado.parcelas || 1 }, () => 'A vencer');
        }
      }

      // Se alterou o dia base de vencimento, regenera as datas padrão
      if (campos.diaVencimento !== undefined && campos.diaVencimento !== item.diaVencimento) {
        atualizado.datasParcelas = gerarDatasPadrao(atualizado.parcelas, campos.diaVencimento);
      }

      // Se alterou a taxa manualmente (R$ ou %)
      if (campos.taxaCartaoValor !== undefined) {
        atualizado.taxaCartaoValor = campos.taxaCartaoValor;
        if (atualizado.valor > 0) {
          atualizado.taxaCartaoPercentual = Number(((campos.taxaCartaoValor / atualizado.valor) * 100).toFixed(2));
        }
      } else if (campos.taxaCartaoPercentual !== undefined) {
        atualizado.taxaCartaoPercentual = campos.taxaCartaoPercentual;
        if (atualizado.valor > 0) {
          atualizado.taxaCartaoValor = Number(((atualizado.valor * campos.taxaCartaoPercentual) / 100).toFixed(2));
        }
      } else if (atualizado.metodo === 'cartao') {
        const op = operadoras.find((o) => o.id === atualizado.operadoraCartaoId) || operadoraPadrao;
        const isDeb = atualizado.tipoCartao === 'debito';
        if (campos.operadoraCartaoId !== undefined || campos.parcelas !== undefined || campos.tipoCartao !== undefined) {
          // Se mudou máquina, parcelas ou modalidade, recalcula padrão da máquina
          const calc = calcularTaxaCartao(op, atualizado.parcelas || 1, atualizado.valor || 0, isDeb);
          atualizado.taxaCartaoPercentual = calc.taxaPercentual;
          atualizado.taxaCartaoValor = calc.taxaValor;
        } else if (campos.valor !== undefined) {
          if (atualizado.taxaCartaoPercentual !== undefined) {
            atualizado.taxaCartaoValor = Number(((atualizado.valor * atualizado.taxaCartaoPercentual) / 100).toFixed(2));
          } else {
            const calc = calcularTaxaCartao(op, atualizado.parcelas || 1, atualizado.valor || 0, isDeb);
            atualizado.taxaCartaoPercentual = calc.taxaPercentual;
            atualizado.taxaCartaoValor = calc.taxaValor;
          }
        }
      }

      return atualizado;
    });
    setFormasMultiplas(novas);
    setFormasPagamento(montarTextoMultiplasFormas(novas));
  };

  const handleAtualizarDataParcelaMultipla = (formaIdx: number, parcelaIdx: number, novaDataIso: string) => {
    const novas = formasMultiplas.map((item, i) => {
      if (i !== formaIdx) return item;
      const arrayDatas = [...(item.datasParcelas || gerarDatasPadrao(item.parcelas, item.diaVencimento || 10))];
      arrayDatas[parcelaIdx] = novaDataIso;
      return { ...item, datasParcelas: arrayDatas };
    });
    setFormasMultiplas(novas);
    setFormasPagamento(montarTextoMultiplasFormas(novas));
  };

  const handleAtualizarSituacaoParcelaMultipla = (formaIdx: number, parcelaIdx: number, novaSit: 'A vencer' | 'Quitada' | 'Autorizado') => {
    const novas = formasMultiplas.map((item, i) => {
      if (i !== formaIdx) return item;
      const arraySits = [...(item.situacoesParcelas || Array(item.parcelas).fill(item.situacao || 'A vencer'))];
      arraySits[parcelaIdx] = novaSit;
      return { ...item, situacoesParcelas: arraySits };
    });
    setFormasMultiplas(novas);
    setFormasPagamento(montarTextoMultiplasFormas(novas));
  };

  const handleAdicionarFormaMultipla = () => {
    const somaAtual = formasMultiplas.reduce((s, f) => s + (f.valor || 0), 0);
    const saldoFaltante = Math.max(0, total - somaAtual);
    const hojeIso = formatIsoDate(new Date());
    const novoItem = {
      id: String(Date.now()),
      rotulo: `Forma ${formasMultiplas.length + 1}`,
      metodo: 'cartao' as const,
      valor: saldoFaltante,
      parcelas: 1,
      diaVencimento: 10,
      dataPagamento: hojeIso,
      datasParcelas: [hojeIso],
      situacao: 'Autorizado' as const,
      situacoesParcelas: ['Autorizado' as const],
    };
    const novas = [...formasMultiplas, novoItem];
    setFormasMultiplas(novas);
    setFormasPagamento(montarTextoMultiplasFormas(novas));
  };

  const handleRemoverFormaMultipla = (idx: number) => {
    const novas = formasMultiplas.filter((_, i) => i !== idx);
    setFormasMultiplas(novas);
    setFormasPagamento(montarTextoMultiplasFormas(novas));
  };

  const montarTextoPixParcelado = (
    entradaVal: number,
    parcelasVal: number,
    diaVal: number,
    totalVal: number,
    dataEntradaStr?: string,
    datasParc?: string[],
    entradaSit?: 'A vencer' | 'Quitada',
    parcelasSits?: Array<'A vencer' | 'Quitada'>
  ) => {
    const qtd = Math.max(1, parcelasVal);
    const saldo = Math.max(0, totalVal - entradaVal);
    const valorParc = saldo / qtd;

    let textoEntrada = '';
    if (entradaVal > 0) {
      const dataFormatada = dataEntradaStr ? ` (em ${formatBrDate(dataEntradaStr)})` : '';
      const sitEntradaStr = ` [${entradaSit || 'A vencer'}]`;
      textoEntrada = `Entrada de ${formatMoney(entradaVal)}${dataFormatada}${sitEntradaStr} + `;
    }

    const datasBr = (datasParc || []).filter(Boolean).map(formatBrDate);
    const saoTodasMesmoDia =
      datasBr.length > 0 &&
      datasBr.every((d) => {
        const [dia] = d.split('/');
        return Number(dia) === diaVal;
      });

    let textoVencimento = `(Vencimento todo dia ${diaVal})`;
    if (datasBr.length > 0 && !saoTodasMesmoDia) {
      textoVencimento = `(Vencimentos: ${datasBr.join(', ')})`;
    } else if (datasBr.length > 0 && datasBr.length <= 4) {
      textoVencimento = `(Vencimento todo dia ${diaVal}: ${datasBr.join(', ')})`;
    }

    const temSitsDiferentes = parcelasSits && parcelasSits.length === qtd && parcelasSits.some((s) => s !== parcelasSits[0]);
    let sitParcStr = '';
    if (temSitsDiferentes && parcelasSits) {
      sitParcStr = ` [${parcelasSits.join(', ')}]`;
    } else if (parcelasSits && parcelasSits[0]) {
      sitParcStr = ` [${parcelasSits[0]}]`;
    } else {
      sitParcStr = ' [A vencer]';
    }

    return `PIX Parcelado: ${textoEntrada}${qtd}x de ${formatMoney(valorParc)} ${textoVencimento}${sitParcStr}`;
  };

  const handleTogglePixParcelado = () => {
    const novo = !pixParceladoAtivo;
    setPixParceladoAtivo(novo);
    if (novo) {
      setMultiplasFormasAtivo(false);
      const datas = gerarDatasPadrao(pixParcelas, pixDiaVencimento);
      setPixDatasParcelas(datas);
      setFormasPagamento(montarTextoPixParcelado(pixEntrada, pixParcelas, pixDiaVencimento, total, pixDataEntrada, datas, pixEntradaSituacao, pixSituacoesParcelas));
    }
  };

  const handleChangePixEntrada = (valor: number) => {
    const clamped = Math.min(total, Math.max(0, valor));
    setPixEntrada(clamped);
    if (pixParceladoAtivo) {
      setFormasPagamento(montarTextoPixParcelado(clamped, pixParcelas, pixDiaVencimento, total, pixDataEntrada, pixDatasParcelas, pixEntradaSituacao, pixSituacoesParcelas));
    }
  };

  const handleAtualizarDataEntrada = (novaDataIso: string) => {
    setPixDataEntrada(novaDataIso);
    if (pixParceladoAtivo) {
      setFormasPagamento(montarTextoPixParcelado(pixEntrada, pixParcelas, pixDiaVencimento, total, novaDataIso, pixDatasParcelas, pixEntradaSituacao, pixSituacoesParcelas));
    }
  };

  const handleAtualizarPixEntradaSituacao = (novaSit: 'A vencer' | 'Quitada') => {
    setPixEntradaSituacao(novaSit);
    if (pixParceladoAtivo) {
      setFormasPagamento(montarTextoPixParcelado(pixEntrada, pixParcelas, pixDiaVencimento, total, pixDataEntrada, pixDatasParcelas, novaSit, pixSituacoesParcelas));
    }
  };

  const handleAtualizarPixSituacaoParcela = (idx: number, novaSit: 'A vencer' | 'Quitada') => {
    const novas = [...pixSituacoesParcelas];
    novas[idx] = novaSit;
    setPixSituacoesParcelas(novas);
    if (pixParceladoAtivo) {
      setFormasPagamento(montarTextoPixParcelado(pixEntrada, pixParcelas, pixDiaVencimento, total, pixDataEntrada, pixDatasParcelas, pixEntradaSituacao, novas));
    }
  };

  const obterNomeMetodoEntrada = (met: string) => {
    switch (met) {
      case 'pix': return 'PIX';
      case 'dinheiro': return 'Dinheiro';
      case 'cartao_debito': return 'Cartão de Débito';
      case 'cartao_credito': return 'Cartão de Crédito';
      case 'transferencia': return 'Transferência';
      default: return 'PIX';
    }
  };

  const handleToggleEntradaAssistente = () => {
    const novo = !entradaAssistenteAtivo;
    setEntradaAssistenteAtivo(novo);
    if (novo) {
      setCartaoAssistenteAtivo(false);
      setPixParceladoAtivo(false);
      setMultiplasFormasAtivo(false);
      if (valorEntrada <= 0 && total > 0) {
        const entSugerida = Math.round(total * 0.2); // 20%
        setValorEntrada(entSugerida);
      }
    }
  };

  const aplicarEntradaApenas = (valEntradaCustom?: number) => {
    const vEnt = valEntradaCustom !== undefined ? valEntradaCustom : valorEntrada;
    if (vEnt <= 0) {
      toast.error('Informe um valor de entrada válido maior que zero.');
      return;
    }
    const saldo = Math.max(0, total - vEnt);
    const metNome = obterNomeMetodoEntrada(metodoEntrada);
    const dataStr = dataEntrada ? ` (em ${formatBrDate(dataEntrada)})` : '';
    const sitStr = ` [${situacaoEntrada}]`;

    let textoFinal = '';
    if (saldo <= 0) {
      textoFinal = `Entrada Integral: ${formatMoney(vEnt)} via ${metNome}${dataStr}${sitStr}`;
    } else {
      textoFinal = `Entrada: ${formatMoney(vEnt)} via ${metNome}${dataStr}${sitStr} + Saldo Restante: ${formatMoney(saldo)} a combinar`;
    }

    setFormasPagamento(textoFinal);
    toast.success(
      saldo > 0
        ? `Entrada de ${formatMoney(vEnt)} definida! Saldo de ${formatMoney(saldo)} registrado a combinar.`
        : `Entrada integral de ${formatMoney(vEnt)} definida!`
    );
  };

  const aplicarEntradaComSaldo = () => {
    if (valorEntrada <= 0) {
      toast.error('Informe um valor de entrada válido maior que zero.');
      return;
    }
    const saldo = Math.max(0, total - valorEntrada);
    const metNome = obterNomeMetodoEntrada(metodoEntrada);
    const dataStr = dataEntrada ? ` (em ${formatBrDate(dataEntrada)})` : '';
    const sitStr = ` [${situacaoEntrada}]`;

    const textoEntrada = `Entrada: ${formatMoney(valorEntrada)} via ${metNome}${dataStr}${sitStr}`;

    if (saldo <= 0) {
      setFormasPagamento(`Entrada Integral: ${formatMoney(valorEntrada)} via ${metNome}${dataStr}${sitStr}`);
      toast.success('Entrada cobre o valor total do orçamento!');
      return;
    }

    let textoSaldo = '';
    if (modalidadeSaldo === 'combinar') {
      textoSaldo = `Saldo Restante: ${formatMoney(saldo)} a combinar`;
    } else if (modalidadeSaldo === 'cartao') {
      const valParc = saldo / saldoCartaoParcelas;
      const op = operadoras.find((o) => o.id === saldoCartaoOperadoraId) || operadoraPadrao;
      const taxaVal = parseFloat(saldoCartaoTaxaValorManual) || 0;
      const taxaPerc = parseFloat(saldoCartaoTaxaPercentualManual) || 0;
      const taxaStr = taxaVal > 0 ? ` [taxa: ${formatMoney(taxaVal)} / ${taxaPerc}%]` : '';
      if (saldoCartaoParcelas === 1) {
        textoSaldo = `Saldo: ${formatMoney(saldo)} via Cartão de Crédito à vista (${op?.nome || 'Cartão'})${taxaStr} [Autorizado]`;
      } else {
        textoSaldo = `Saldo: ${formatMoney(saldo)} em ${saldoCartaoParcelas}x de ${formatMoney(valParc)} no Cartão de Crédito (${op?.nome || 'Cartão'})${taxaStr} [Autorizado]`;
      }
    } else if (modalidadeSaldo === 'pix_parcelado') {
      const valParc = saldo / saldoPixParcelas;
      textoSaldo = `Saldo: ${formatMoney(saldo)} em ${saldoPixParcelas}x de ${formatMoney(valParc)} no PIX Parcelado (Vencimento todo dia ${saldoPixDiaVencimento}) [A vencer]`;
    } else if (modalidadeSaldo === 'boleto') {
      const valParc = saldo / saldoBoletoParcelas;
      textoSaldo = `Saldo: ${formatMoney(saldo)} em ${saldoBoletoParcelas}x de ${formatMoney(valParc)} no Boleto Bancário (Vencimento todo dia ${saldoBoletoDiaVencimento}) [A vencer]`;
    } else if (modalidadeSaldo === 'conclusao') {
      textoSaldo = `Saldo: ${formatMoney(saldo)} via PIX/Dinheiro na Conclusão do Tratamento [A vencer]`;
    }

    const textoCompleto = `${textoEntrada} + ${textoSaldo}`;
    setFormasPagamento(textoCompleto);
    toast.success('Entrada e opções de pagamento do saldo aplicadas com sucesso!');
  };

  const handleGerarTrioSugeridoOrcamento = () => {
    const trio = gerarTrioPropostasSugeridas(total);
    setCondicoesNegociacao(trio);
    setCondicaoAtivaId('');
    toast.success('3 propostas de negociação geradas automaticamente com base no total!');
  };

  const handleAbrirNovaCondicaoOrcamento = () => {
    const novoId = String(Date.now());
    const pDef = 6;
    setCondicaoEmEdicao({
      id: novoId,
      titulo: `Opção ${condicoesNegociacao.length + 1}: Parcelado em ${pDef}x`,
      tipo: 'cartao',
      parcelas: pDef,
      valorTotal: total,
      tipoCartao: 'credito',
      destaque: false,
      selecionada: false,
    });
    setModalEdicaoCondicaoOpen(true);
  };

  const handleAbrirEditarCondicaoOrcamento = (c: CondicaoPagamento) => {
    let formas = c.formasCompostas;
    if ((!formas || formas.length === 0) && (c.tipo === 'personalizado' || !c.tipo)) {
      formas = parseTextoParaFormasCompostas(c.descricao || '', total);
    }
    setCondicaoEmEdicao({ ...c, formasCompostas: formas });
    setModalEdicaoCondicaoOpen(true);
  };

  const handleRemoverCondicaoOrcamento = (id: string) => {
    if (condicoesNegociacao.length <= 1) {
      toast.error('O orçamento precisa de pelo menos uma condição de pagamento.');
      return;
    }
    const novas = condicoesNegociacao.filter((c) => c.id !== id);
    setCondicoesNegociacao(novas);
    if (condicaoAtivaId === id) {
      setCondicaoAtivaId('');
    }
    toast.info('Condição removida');
  };

  const handleSalvarCondicaoEmEdicaoOrcamento = () => {
    if (!condicaoEmEdicao || !condicaoEmEdicao.titulo?.trim()) {
      toast.error('Informe um título para a condição.');
      return;
    }
    const isPersonalizadoComposto =
      (condicaoEmEdicao.tipo || 'personalizado') === 'personalizado' &&
      Array.isArray(condicaoEmEdicao.formasCompostas) &&
      condicaoEmEdicao.formasCompostas.length > 0;
    const descAuto = calcularDescricaoCondicao(condicaoEmEdicao, total);
    const condFinal: CondicaoPagamento = {
      id: condicaoEmEdicao.id || String(Date.now()),
      titulo: condicaoEmEdicao.titulo.trim(),
      tipo: condicaoEmEdicao.tipo || 'personalizado',
      descontoPercentual: condicaoEmEdicao.descontoPercentual,
      descontoValor: condicaoEmEdicao.descontoValor,
      valorTotal: typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total,
      parcelas: isPersonalizadoComposto ? undefined : condicaoEmEdicao.parcelas,
      valorParcela: isPersonalizadoComposto ? undefined : condicaoEmEdicao.valorParcela,
      operadoraCartaoId: condicaoEmEdicao.operadoraCartaoId,
      tipoCartao: condicaoEmEdicao.tipoCartao,
      valorEntrada: isPersonalizadoComposto ? undefined : condicaoEmEdicao.valorEntrada,
      metodoEntrada: isPersonalizadoComposto ? undefined : condicaoEmEdicao.metodoEntrada,
      saldoTipoPrazo: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoTipoPrazo,
      saldoPrazoDias: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoPrazoDias,
      saldoParcelas: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoParcelas,
      saldoMetodo: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoMetodo,
      saldoValorParcela: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoValorParcela,
      diaVencimento: condicaoEmEdicao.diaVencimento,
      dataEntrada: condicaoEmEdicao.dataEntrada,
      situacaoEntrada: isPersonalizadoComposto ? undefined : condicaoEmEdicao.situacaoEntrada,
      dataPrimeiroVencimento: condicaoEmEdicao.dataPrimeiroVencimento,
      situacaoSaldo: isPersonalizadoComposto ? undefined : condicaoEmEdicao.situacaoSaldo,
      formasCompostas: isPersonalizadoComposto ? condicaoEmEdicao.formasCompostas : undefined,
      descricao: condicaoEmEdicao.descricao?.trim() || descAuto,
      destaque: !!condicaoEmEdicao.destaque,
      selecionada: condicaoEmEdicao.selecionada ?? false,
    };

    setCondicoesNegociacao((prev) => {
      const idx = prev.findIndex((c) => c.id === condFinal.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = condFinal;
        return copy;
      }
      return [...prev, condFinal];
    });

    if (condFinal.selecionada) {
      setCondicaoAtivaId(condFinal.id);
    }

    setModalEdicaoCondicaoOpen(false);
    setCondicaoEmEdicao(null);
    toast.success('Condição de pagamento salva!');
  };

  const handleIniciarAprovacao = (o: Orcamento, condicaoPreSelecionadaId?: string) => {
    setErroAprovacaoMsg(null);
    setAprovandoOrcamento(o);
    const parsed = parseCondicoesPagamento(o.formasPagamento, o.total);
    let sel: CondicaoPagamento;
    if (parsed.length > 0) {
      setCondicoesAprovacao(parsed);
      sel = condicaoPreSelecionadaId
        ? parsed.find((c) => c.id === condicaoPreSelecionadaId) || parsed[0]
        : parsed.find((c) => c.selecionada) || parsed[0];
      setCondicaoEscolhidaAprovacaoId(sel.id);
    } else {
      sel = {
        id: '1',
        titulo: 'Condição de Pagamento',
        tipo: 'personalizado',
        valorTotal: o.total,
        descricao: o.formasPagamento || 'A combinar',
        selecionada: true,
      };
      setCondicoesAprovacao([sel]);
      setCondicaoEscolhidaAprovacaoId('1');
    }

    const hoje = formatIsoDate(new Date());
    const em30 = formatIsoDate(somarMesesSeguro(new Date(), 1));
    const condInicializada: CondicaoPagamento = {
      ...sel,
      dataEntrada: sel.dataEntrada || hoje,
      situacaoEntrada: sel.situacaoEntrada || 'Quitada',
      dataPrimeiroVencimento: sel.dataPrimeiroVencimento || em30,
      situacaoSaldo: sel.situacaoSaldo || (sel.tipo === 'cartao' ? 'Autorizado' : 'A vencer'),
    };
    condInicializada.descricao = sel.descricao || calcularDescricaoCondicao(condInicializada, o.total);

    setCondicaoAprovacaoEmEdicao(condInicializada);
    setFlexibilizandoAprovacao(true);
  };

  const handleConfirmarAprovacao = async (
    o: Orcamento,
    lancarFinanceiro: boolean,
    condicoesDefinidas?: CondicaoPagamento[],
    selecionadaId?: string,
    abrirContratoApos?: boolean
  ): Promise<boolean> => {
    // Bloqueio estrito contra cliques repetidos / requisições concorrentes (especialmente mobile)
    if (aprovacaoEmAndamentoRef.current) {
      return false;
    }
    aprovacaoEmAndamentoRef.current = true;
    setLancandoFinanceiro(true);
    setErroAprovacaoMsg(null);

    try {
      let formasAtualizadas = o.formasPagamento;
      let orcamentoFinal: Orcamento = { ...o };
      let condicaoEscolhidaObj: CondicaoPagamento | undefined = undefined;
      let totalFinal = o.total;
      let descontoFinal = o.desconto;

      if (condicoesDefinidas && condicoesDefinidas.length > 0) {
        // Ao aprovar o orçamento, apenas a opção escolhida é mantida;
        // propostas alternativas nunca geram receitas financeiras.
        const { condicaoEscolhida, formasPagamentoFinal } = filtrarApenasCondicaoEscolhida(
          condicoesDefinidas,
          selecionadaId
        );

        // Bloqueio obrigatório contra divergência financeira antes da aprovação/formalização
        if (condicaoEscolhida?.propostaV3) {
          const valAprov = validarPropostaComercial(condicaoEscolhida.propostaV3, {
            exigirConfirmacaoDescontoElevado: true,
            ignorarDivergenciaBaseSeAprovada: true,
          });
          if (!valAprov.valido) {
            const msgVal = valAprov.erros[0] || 'Divergência financeira na proposta selecionada.';
            setErroAprovacaoMsg(msgVal);
            toast.error('Aprovação bloqueada por divergência financeira', { description: msgVal });
            return false;
          }
        }

        formasAtualizadas = formasPagamentoFinal;
        condicaoEscolhidaObj = condicaoEscolhida;

        const subtotalItens = (o.itens || []).reduce(
          (acc: number, it: any) => acc + (it?.bonus ? 0 : Number(it.valor || 0) * Number(it.quantidade || 1)),
          0
        );

        if (typeof condicaoEscolhida?.valorTotal === 'number' && condicaoEscolhida.valorTotal > 0) {
          totalFinal = condicaoEscolhida.valorTotal;
          descontoFinal = Math.max(0, Number((subtotalItens - totalFinal).toFixed(2)));
        }

        orcamentoFinal = {
          ...o,
          total: totalFinal,
          desconto: descontoFinal,
          formasPagamento: formasAtualizadas,
          condicaoEscolhida: condicaoEscolhidaObj,
          condicoes: condicaoEscolhidaObj ? [condicaoEscolhidaObj] : undefined,
          status: 'aprovado',
        };
      } else {
        orcamentoFinal = { ...o, status: 'aprovado' };
      }

      // Planeja obrigações financeiras idempotentes para envio ATÔMICO na mesma transação PostgreSQL
      let transacoesParaRpc: Array<Record<string, any>> = [];
      let removerIdsParaRpc: string[] = [];
      let isIntegralParceria = false;

      if (condicaoEscolhidaObj?.propostaV3?.formas?.length) {
        const formasPositivas = condicaoEscolhidaObj.propostaV3.formas.filter((f) => (f.valorCentavos || 0) > 0);
        isIntegralParceria = formasPositivas.length > 0 && formasPositivas.every((f) => f.meio === 'parceria');
      } else if (String(condicaoEscolhidaObj?.tipo || '').toLowerCase() === 'parceria') {
        isIntegralParceria = true;
      }

      if (lancarFinanceiro) {
        const contasPadraoPorMeio: Record<string, { id: string; nome?: string } | null> = {};
        for (const meioChave of [
          'pix',
          'pix_parcelado',
          'dinheiro',
          'boleto',
          'boleto_parcelado',
          'cartao',
          'cartao_credito',
          'cartao_debito',
        ]) {
          const chaveBusca =
            meioChave === 'pix_parcelado' ? 'pix' : meioChave === 'boleto_parcelado' ? 'boleto' : meioChave;
          const resV4 = obterResolucaoPadraoParaMeio(chaveBusca);
          if (resV4.configurado && resV4.modoPreenchimento === 'automatico' && resV4.contaRecebimentoId) {
            const conta = (contasFinanceirasV4Ativas || []).find((c) => c.id === resV4.contaRecebimentoId && c.ativa);
            contasPadraoPorMeio[meioChave] = conta ? { id: conta.id, nome: conta.nome } : null;
          } else {
            contasPadraoPorMeio[meioChave] = null;
          }
        }

        const planoSync = planejarSincronizacaoFinanceiraIdempotente({
          orcamento: { ...orcamentoFinal, status: 'aprovado' },
          propostaAprovada: condicaoEscolhidaObj?.propostaV3
            ? { ...condicaoEscolhidaObj.propostaV3, aprovada: true }
            : null,
          transacoesExistentes: transacoes || [],
          contratoId: orcamentoFinal.contratoId || null,
          operadoras,
          operadoraPadrao,
          contasPadraoPorMeio,
          permitirNaoAprovado: true,
        });

        transacoesParaRpc = [
          ...planoSync.inserir.map((i) => i.payloadTransacao),
          ...planoSync.atualizar.map((u) => u.payloadTransacao),
        ];
        removerIdsParaRpc = planoSync.removerIds || [];
      }

      // ETAPA 1 (ATÔMICA NO POSTGRESQL): Aprova orçamento + paciente + financeiro na MESMA transação!
      const resAprov = await aprovarOrcamentoAtomico({
        orcamentoId: o.id,
        formasPagamento: formasAtualizadas ?? null,
        condicaoEscolhida: condicaoEscolhidaObj ?? null,
        desconto: descontoFinal,
        total: totalFinal,
        snapshotAprovacao: {
          origem: 'aprovacao_administrativa',
          totalFinal,
          desconto: descontoFinal,
          condicaoEscolhida: condicaoEscolhidaObj ?? null,
          isIntegralParceria,
          confirmadoEm: new Date().toISOString(),
        },
        lancarFinanceiro,
        transacoes: transacoesParaRpc,
        removerObrigacoesIds: removerIdsParaRpc,
      });

      // ZERO FALSO SUCESSO: se o banco rejeitou, interrompe IMEDIATAMENTE, mantém modal e dados preenchidos!
      if (!resAprov.ok || !resAprov.data || resAprov.data.status !== 'aprovado') {
        const msgErro =
          resAprov.erro ||
          'Não foi possível confirmar a aprovação do orçamento no banco de dados. Tente novamente.';
        setErroAprovacaoMsg(msgErro);
        toast.error('Aprovação não concluída', { description: msgErro });
        return false;
      }

      // Atualiza estado local com confirmação real do banco
      orcamentoFinal = {
        ...orcamentoFinal,
        status: 'aprovado',
        aprovadoEm: resAprov.data.aprovado_em || new Date().toISOString(),
        total: Number(resAprov.data.total ?? totalFinal),
        desconto: Number(resAprov.data.desconto ?? descontoFinal),
      };

      // Atualiza cache de transações imediatamente após commit atômico
      if (lancarFinanceiro && reloadTransacoes) {
        try {
          await reloadTransacoes();
        } catch (_) { }
      }

      // ETAPA 2 (SOMENTE QUANDO SOLICITADO — botão "Aprovar e Gerar Contrato" — e APÓS aprovação confirmada no DB!)
      let contratoGeradoComSucesso = false;
      let erroContrato: string | null = null;

      if (abrirContratoApos) {
        try {
          const tituloNorm = String(orcamentoFinal.titulo || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          const modeloContrato =
            tituloNorm.includes('lente') || tituloNorm.includes('faceta') || tituloNorm.includes('resina')
              ? 'lentes_resina'
              : tituloNorm.includes('canal') || tituloNorm.includes('endodont')
                ? 'endodontia'
                : 'geral';

          const resContrato = await gerarContratoDoOrcamentoAprovado({
            orcamento: orcamentoFinal,
            patient: patient || { id: orcamentoFinal.pacienteId, nome: orcamentoFinal.pacienteNome },
            configuracoes,
            configContrato,
            modeloId: modeloContrato,
          });

          if (resContrato && resContrato.ok && resContrato.contratoId) {
            const resVinc = await vincularContratoOrcamento(
              orcamentoFinal.id,
              resContrato.contratoId,
              resContrato.contratoToken
            );

            if (!resVinc.ok) {
              erroContrato = resVinc.erro || 'Contrato gerado, mas falhou ao vincular ao orçamento.';
            } else {
              orcamentoFinal.contratoId = resContrato.contratoId;
              orcamentoFinal.contratoToken = resContrato.contratoToken;
              contratoGeradoComSucesso = true;

              if (resContrato.snapshot) {
                try {
                  const docExistente = (documentos || []).find(
                    (d) =>
                      d.tipo === 'contrato' &&
                      !d.assinadoEm &&
                      (d.orcamentoId === orcamentoFinal.id ||
                        (d.itens as any)?.orcamentoId === orcamentoFinal.id ||
                        d.identificador === resContrato.contratoId)
                  );
                  if (docExistente && salvarDocumento) {
                    await salvarDocumento({
                      id: docExistente.id,
                      identificador: resContrato.contratoId,
                      pacienteId: patient?.id,
                      pacienteNome: patient?.nome,
                      tipo: 'contrato',
                      titulo:
                        docExistente.titulo || `Contrato Odontológico - Orçamento #${orcamentoFinal.id.slice(0, 8)}`,
                      itens: resContrato.snapshot as any,
                    });
                  }
                } catch (errSyncDoc) {
                  console.warn('[PatientOrcamentos] Sincronização de documento clínico pendente:', errSyncDoc);
                }
              }
            }
          } else {
            erroContrato = resContrato?.error || 'Falha ao gerar o contrato digital.';
          }
        } catch (errC: any) {
          console.error('Erro na geração do contrato após aprovação confirmada:', errC);
          erroContrato = errC?.message || 'Erro inesperado ao gerar o contrato.';
        }
      }

      // Mensagem honesta refletindo o estado real persistido (nunca falso sucesso completo se contrato falhou!)
      if (abrirContratoApos && erroContrato) {
        toast.warning('Orçamento aprovado no banco, mas o contrato não foi finalizado', {
          description: `${erroContrato} Clique em "Gerar Contrato" no orçamento aprovado para concluir sem duplicar a aprovação.`,
        });
      } else if (isIntegralParceria) {
        toast.success(
          contratoGeradoComSucesso
            ? 'Orçamento por Parceria aprovado e contrato gerado! Compensação registrada sem movimentação bancária.'
            : 'Orçamento por Parceria aprovado em Vendas! Compensação não monetária registrada (entrada bancária R$ 0,00).'
        );
      } else if (lancarFinanceiro) {
        const ins = resAprov.data.transacoes_inseridas || 0;
        const upd = resAprov.data.transacoes_atualizadas || 0;
        toast.success(
          contratoGeradoComSucesso
            ? `Orçamento aprovado, contrato gerado e ${ins + upd} obrigação(ões) sincronizada(s) no financeiro!`
            : `Orçamento aprovado em Vendas! ${ins + upd} obrigação(ões) sincronizada(s) sem duplicidade.`
        );
      } else {
        toast.success(
          resAprov.data.ja_estava_aprovado
            ? 'Orçamento já estava aprovado no banco de dados (nenhuma duplicidade gerada).'
            : 'Orçamento aprovado e contabilizado em Vendas com sucesso!'
        );
      }

      // Fecha modal SOMENTE após aprovação realmente confirmada no banco
      setAprovandoOrcamento(null);
      setErroAprovacaoMsg(null);

      if (abrirContratoApos && contratoGeradoComSucesso) {
        setContratoOrcamento(orcamentoFinal);
        setContratoModalOpen(true);
      }
      return true;
    } catch (err: any) {
      console.error('Erro inesperado ao aprovar orçamento:', err);
      const msg = err?.message || 'Erro de conexão ou banco de dados. Tente novamente.';
      setErroAprovacaoMsg(msg);
      toast.error('Erro ao aprovar orçamento', { description: msg });
      return false;
    } finally {
      aprovacaoEmAndamentoRef.current = false;
      setLancandoFinanceiro(false);
    }
  };

  const prepararEConfirmarAprovacao = async (
    lancarFinanceiro: boolean,
    abrirContratoApos: boolean
  ) => {
    if (!aprovandoOrcamento) return;

    let listaFinal = [...condicoesAprovacao];
    let idEscolhido = condicaoEscolhidaAprovacaoId;

    if (condicaoAprovacaoEmEdicao) {
      const finalCond: CondicaoPagamento = {
        ...condicaoAprovacaoEmEdicao,
        id: condicaoAprovacaoEmEdicao.id || idEscolhido || String(Date.now()),
        titulo: condicaoAprovacaoEmEdicao.titulo?.trim() || 'Condição Acordada',
        tipo: condicaoAprovacaoEmEdicao.tipo || 'personalizado',
        descontoPercentual: condicaoAprovacaoEmEdicao.descontoPercentual,
        descontoValor: condicaoAprovacaoEmEdicao.descontoValor,
        valorTotal: condicaoAprovacaoEmEdicao.valorTotal || aprovandoOrcamento.total,
        parcelas: condicaoAprovacaoEmEdicao.parcelas,
        valorParcela: condicaoAprovacaoEmEdicao.valorParcela,
        operadoraCartaoId: condicaoAprovacaoEmEdicao.operadoraCartaoId,
        valorEntrada: condicaoAprovacaoEmEdicao.valorEntrada,
        metodoEntrada: condicaoAprovacaoEmEdicao.metodoEntrada,
        saldoTipoPrazo: condicaoAprovacaoEmEdicao.saldoTipoPrazo,
        saldoPrazoDias: condicaoAprovacaoEmEdicao.saldoPrazoDias,
        saldoParcelas: condicaoAprovacaoEmEdicao.saldoParcelas,
        saldoMetodo: condicaoAprovacaoEmEdicao.saldoMetodo,
        saldoValorParcela: condicaoAprovacaoEmEdicao.saldoValorParcela,
        diaVencimento: condicaoAprovacaoEmEdicao.diaVencimento,
        tipoCartao: condicaoAprovacaoEmEdicao.tipoCartao,
        dataEntrada: condicaoAprovacaoEmEdicao.dataEntrada,
        situacaoEntrada: condicaoAprovacaoEmEdicao.situacaoEntrada,
        dataPrimeiroVencimento: condicaoAprovacaoEmEdicao.dataPrimeiroVencimento,
        situacaoSaldo: condicaoAprovacaoEmEdicao.situacaoSaldo,
        descricao:
          condicaoAprovacaoEmEdicao.descricao?.trim() ||
          calcularDescricaoCondicao(condicaoAprovacaoEmEdicao, aprovandoOrcamento.total),
        destaque: true,
        selecionada: true,
      };

      const idx = listaFinal.findIndex((c) => c.id === finalCond.id);
      if (idx >= 0) {
        listaFinal[idx] = finalCond;
      } else {
        listaFinal.push(finalCond);
      }
      idEscolhido = finalCond.id;
    }

    await handleConfirmarAprovacao(
      aprovandoOrcamento,
      lancarFinanceiro,
      listaFinal,
      idEscolhido,
      abrirContratoApos
    );
  };

  const aplicarPresetCondicao = (
    preset: 'a_vista_10' | 'entrada_50_30dias' | 'entrada_30_6x' | 'cartao_10x' | 'pix_parcelado' | 'conclusao',
    totalAlvo: number,
    setter: React.Dispatch<React.SetStateAction<Partial<CondicaoPagamento> | null>>
  ) => {
    const t = Math.max(0, totalAlvo);
    let updated: Partial<CondicaoPagamento> = {};

    switch (preset) {
      case 'a_vista_10': {
        const perc = 10;
        const desc = Number(((t * perc) / 100).toFixed(2));
        const valFinal = Math.max(0, t - desc);
        updated = {
          titulo: 'Opção: À Vista no PIX (10% de Desconto)',
          tipo: 'a_vista',
          descontoPercentual: perc,
          descontoValor: desc,
          valorTotal: valFinal,
        };
        break;
      }
      case 'entrada_50_30dias': {
        const ent = Number((t * 0.5).toFixed(2));
        const saldo = Math.max(0, Number((t - ent).toFixed(2)));
        updated = {
          titulo: 'Opção: Entrada 50% + Saldo em 30 dias',
          tipo: 'entrada_saldo',
          valorEntrada: ent,
          metodoEntrada: 'pix',
          saldoTipoPrazo: 'dias',
          saldoPrazoDias: 30,
          saldoParcelas: 1,
          saldoMetodo: 'cartao',
          saldoValorParcela: saldo,
          valorTotal: t,
        };
        break;
      }
      case 'entrada_30_6x': {
        const ent = Number((t * 0.3).toFixed(2));
        const saldo = Math.max(0, Number((t - ent).toFixed(2)));
        const parc = 6;
        updated = {
          titulo: 'Opção: Entrada 30% + Saldo em 6x',
          tipo: 'entrada_saldo',
          valorEntrada: ent,
          metodoEntrada: 'pix',
          saldoTipoPrazo: 'parcelas',
          saldoParcelas: parc,
          saldoMetodo: 'cartao',
          saldoValorParcela: Number((saldo / parc).toFixed(2)),
          valorTotal: t,
        };
        break;
      }
      case 'cartao_10x': {
        const parc = 10;
        updated = {
          titulo: 'Opção: Cartão de Crédito em 10x',
          tipo: 'cartao',
          parcelas: parc,
          tipoCartao: 'credito',
          valorParcela: Number((t / parc).toFixed(2)),
          valorTotal: t,
        };
        break;
      }
      case 'pix_parcelado': {
        const parc = 4;
        updated = {
          titulo: 'Opção: PIX Parcelado em 4x',
          tipo: 'pix_parcelado',
          parcelas: parc,
          diaVencimento: 10,
          valorParcela: Number((t / parc).toFixed(2)),
          valorTotal: t,
        };
        break;
      }
      case 'conclusao': {
        const ent = Number((t * 0.4).toFixed(2));
        const saldo = Math.max(0, Number((t - ent).toFixed(2)));
        updated = {
          titulo: 'Opção: Entrada + Saldo na Conclusão',
          tipo: 'entrada_saldo',
          valorEntrada: ent,
          metodoEntrada: 'pix',
          saldoTipoPrazo: 'conclusao',
          saldoMetodo: 'conclusao',
          saldoValorParcela: saldo,
          valorTotal: t,
        };
        break;
      }
    }

    setter((prev) => {
      const merged = { ...prev, ...updated };
      merged.descricao = calcularDescricaoCondicao(merged, t);
      return merged;
    });
  };

  const handleChangePixParcelas = (qtd: number) => {
    setPixParcelas(qtd);
    const novasDatas: string[] = [];
    const hoje = new Date();
    for (let i = 0; i < qtd; i++) {
      if (pixDatasParcelas[i]) {
        novasDatas.push(pixDatasParcelas[i]);
      } else {
        const targetMonth = hoje.getMonth() + (i + 1);
        const d = new Date(hoje.getFullYear(), targetMonth, 1);
        const maxDias = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        d.setDate(Math.min(pixDiaVencimento, maxDias));
        novasDatas.push(formatIsoDate(d));
      }
    }
    setPixDatasParcelas(novasDatas);
    const novasSits: Array<'A vencer' | 'Quitada'> = Array.from({ length: qtd }, (_, i) => pixSituacoesParcelas[i] || 'A vencer');
    setPixSituacoesParcelas(novasSits);
    if (pixParceladoAtivo) {
      setFormasPagamento(montarTextoPixParcelado(pixEntrada, qtd, pixDiaVencimento, total, pixDataEntrada, novasDatas, pixEntradaSituacao, novasSits));
    }
  };

  const handleChangePixDia = (dia: number) => {
    setPixDiaVencimento(dia);
    const novasDatas = gerarDatasPadrao(pixParcelas, dia);
    setPixDatasParcelas(novasDatas);
    if (pixParceladoAtivo) {
      setFormasPagamento(montarTextoPixParcelado(pixEntrada, pixParcelas, dia, total, pixDataEntrada, novasDatas, pixEntradaSituacao, pixSituacoesParcelas));
    }
  };

  const handleAtualizarDataParcela = (idx: number, novaDataIso: string) => {
    const novas = [...pixDatasParcelas];
    novas[idx] = novaDataIso;
    setPixDatasParcelas(novas);
    if (pixParceladoAtivo) {
      setFormasPagamento(montarTextoPixParcelado(pixEntrada, pixParcelas, pixDiaVencimento, total, pixDataEntrada, novas, pixEntradaSituacao, pixSituacoesParcelas));
    }
  };

  const addProcedimento = (id: string) => {
    const p = procedimentos.find((x) => x.id === id);
    if (!p) return;
    setItens((prev) => [...prev, { nome: p.nome, quantidade: 1, valor: p.preco }]);
    setSelectKey((k) => k + 1);
  };

  const normalizarTexto = (txt: string) =>
    (txt || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const procedimentosAtivos = useMemo(() => {
    return procedimentos.filter((p) => p.ativo);
  }, [procedimentos]);

  const procedimentosFiltrados = useMemo(() => {
    const termo = normalizarTexto(buscaProcedimento.trim());
    if (!termo) return procedimentosAtivos;

    return procedimentosAtivos.filter((p) => {
      const nomeNorm = normalizarTexto(p.nome);
      const catNorm = normalizarTexto(p.categoria || '');
      const descNorm = normalizarTexto(p.descricao || '');
      const precoFormatado = formatMoney(p.preco).toLowerCase();
      const precoNum = String(p.preco);

      return (
        nomeNorm.includes(termo) ||
        catNorm.includes(termo) ||
        descNorm.includes(termo) ||
        precoFormatado.includes(termo) ||
        precoNum.includes(termo)
      );
    });
  }, [procedimentosAtivos, buscaProcedimento]);

  const addItemManual = () => setItens((prev) => [...prev, { nome: '', quantidade: 1, valor: 0 }]);

  const parceiroSelecionado = parceiros.find((p) => p.id === parceiroId);
  const repasseCalculado = !parceriaAtiva
    ? 0
    : tipoRepasse === 'percentual'
      ? (total * (valorRepasse || 0)) / 100
      : valorRepasse || 0;

  const handleSelecionarParceiro = (id: string) => {
    setParceiroId(id);
    const p = parceiros.find((x) => x.id === id);
    if (p) {
      setTipoRepasse(p.tipoRepasse);
      setValorRepasse(p.valorRepasse);
    }
  };

  const criarParceiroRapido = async () => {
    if (!novoNome.trim()) {
      toast.error('Informe o nome do parceiro');
      return;
    }
    await addParceiro({
      nome: novoNome.trim(),
      tipoRepasse,
      valorRepasse: valorRepasse || 0,
      ativo: true,
    } as never);
    const lista = await refetchParceiros();
    setNovoParceiro(false);
    setNovoNome('');
    void lista;
  };

  const abrirNovo = () => {
    setEditingId(null);
    setStatusEdicao('rascunho');
    setTitulo('Plano de tratamento');
    setItens([]);
    setDesconto(0);
    setOcultarValorTotal(false);
    setObservacoes('');
    setFormasPagamento('');
    const trio = gerarTrioPropostasSugeridas(0);
    setCondicoesNegociacao(trio);
    setCondicaoAtivaId('');
    const propInicial = aplicarModeloRapido('pix_a_vista', 0);
    propInicial.titulo = 'Opção 1: PIX à vista';
    propInicial.tituloEditadoManualmente = false;
    propInicial.padrao = true;
    setPropostasV3([propInicial]);
    setPropostaPadraoIdV3(propInicial.id);
    setPropostaAprovadaIdV3(null);
    setHistoricoPropostasV3([]);
    setModoFormaPagamento('propostas');
    setPixParceladoAtivo(false);
    setCartaoAssistenteAtivo(false);
    setEntradaAssistenteAtivo(false);
    setValorEntrada(0);
    setMetodoEntrada('pix');
    setDataEntrada(formatIsoDate(new Date()));
    setSituacaoEntrada('Quitada');
    setModalidadeSaldo('combinar');
    setSaldoCartaoOperadoraId(configMaquinas.operadoraPadraoId || 'infinitepay');
    setSaldoCartaoParcelas(3);
    setSaldoPixParcelas(3);
    setSaldoPixDiaVencimento(10);
    setSaldoBoletoParcelas(3);
    setSaldoBoletoDiaVencimento(10);
    setCartaoOperadoraId(configMaquinas.operadoraPadraoId || 'infinitepay');
    setCartaoTipo('credito');
    setCartaoParcelas(3);
    setPixEntrada(0);
    setPixDataEntrada(formatIsoDate(new Date()));
    setPixEntradaSituacao('A vencer');
    setPixParcelas(3);
    setPixDiaVencimento(10);
    setPixDatasParcelas(gerarDatasPadrao(3, 10));
    setPixSituacoesParcelas(['A vencer', 'A vencer', 'A vencer']);
    setMultiplasFormasAtivo(false);
    const hojeIso = formatIsoDate(new Date());
    setFormasMultiplas([
      { id: '1', rotulo: 'Entrada', metodo: 'pix', valor: 0, parcelas: 1, diaVencimento: 10, dataPagamento: hojeIso, datasParcelas: [hojeIso], situacao: 'A vencer', situacoesParcelas: ['A vencer'] },
      { id: '2', rotulo: 'Restante', metodo: 'cartao', valor: 0, parcelas: 3, diaVencimento: 10, dataPagamento: hojeIso, datasParcelas: gerarDatasPadrao(3, 10), situacao: 'Autorizado', situacoesParcelas: ['Autorizado', 'Autorizado', 'Autorizado'], operadoraCartaoId: configMaquinas.operadoraPadraoId || 'infinitepay', tipoCartao: 'credito' },
    ]);
    setParceriaAtiva(false);
    setParceiroId('');
    setValorRepasse(0);
    setBuscaProcedimento('');
    setOpenBuscaProcedimento(false);
    setSelectedProcedimentoIndex(0);
    setModoCalculoValor('desconto');
    setInputValorFinal('');
    setOpen(true);
  };

  const abrirEdicao = (o: (typeof orcamentos)[number]) => {
    setEditingId(o.id);
    setStatusEdicao(o?.status || 'rascunho');
    setTitulo(o.titulo);
    setItens(o.itens.map((i) => ({ ...i })));
    setDesconto(o.desconto || 0);
    setOcultarValorTotal(Boolean(o.ocultarValorTotal));
    setObservacoes(o.observacoes || '');
    const textoFormaLimpo = obterTextoCondicaoParaContrato(o.formasPagamento);
    setFormasPagamento(o.formasPagamento?.trim().startsWith('{') ? textoFormaLimpo : (o.formasPagamento || ''));
    const parsed = parseCondicoesPagamento(o.formasPagamento, o.total);
    const negV3 = extrairNegociacaoV3Direta(o.formasPagamento);
    const baseCentavosOrc = reaisParaCentavos(o.total || 0);
    if (negV3 && negV3.propostas.length > 0) {
      setPropostasV3(negV3.propostas);
      setPropostaPadraoIdV3(negV3.propostaPadraoId || negV3.propostas[0].id);
      setPropostaAprovadaIdV3(negV3.propostaAprovadaId || null);
      setHistoricoPropostasV3(negV3.historicoPropostas || []);
    } else if (parsed.length > 0) {
      const convertidas = parsed.map((c) =>
        c.propostaV3 || converterCondicaoLegadaParaPropostaV3(c, baseCentavosOrc)
      );
      setPropostasV3(convertidas);
      const padrao = convertidas.find((p) => p.padrao) || convertidas[0];
      setPropostaPadraoIdV3(padrao?.id || null);
      setPropostaAprovadaIdV3(o.status === 'aprovado' ? padrao?.id || null : null);
      setHistoricoPropostasV3([]);
    } else {
      const inicial = aplicarModeloRapido('pix_a_vista', baseCentavosOrc);
      inicial.titulo = 'Opção 1: PIX à vista';
      inicial.padrao = true;
      setPropostasV3([inicial]);
      setPropostaPadraoIdV3(inicial.id);
      setPropostaAprovadaIdV3(null);
      setHistoricoPropostasV3([]);
    }
    if (parsed.length > 0) {
      setCondicoesNegociacao(parsed);
      const sel = o.status === 'aprovado' ? parsed.find((c) => c.selecionada) : undefined;
      setCondicaoAtivaId(sel ? sel.id : '');
      setModoFormaPagamento('propostas');
    } else {
      const trio = gerarTrioPropostasSugeridas(o.total || 0);
      setCondicoesNegociacao(trio);
      setCondicaoAtivaId('');
      setModoFormaPagamento('propostas');
    }
    setBuscaProcedimento('');
    setOpenBuscaProcedimento(false);
    setSelectedProcedimentoIndex(0);
    setModoCalculoValor('desconto');
    setInputValorFinal(o.total ? String(o.total) : '');

    // Detecta configurações do Assistente de Entrada + Saldo
    let ehApenasEntradaOuSaldoACombinar = false;
    if (o.formasPagamento && /(?<!data_?|metodo_?|situacao_?)\bentrada\b/i.test(o.formasPagamento)) {
      const matchEntrada = o.formasPagamento.match(/(?<!data_?|metodo_?|situacao_?)\bentrada\b[^\d\n\r]*?(?:de|:)?\s*(?:r\$\s*)?([\d.,]+)(?!\s*[-\/]\s*\d)/i);
      if (matchEntrada) {
        const parsedEnt = parseMoedaTexto(matchEntrada[1]);
        if (parsedEnt > 0) {
          setValorEntrada(parsedEnt);
        }
      }

      const parteEntrada = o.formasPagamento.split(/\+/)[0] || '';
      if (/cart[aã]o.*d[eé]bito|d[eé]bito/i.test(parteEntrada)) setMetodoEntrada('cartao_debito');
      else if (/cart[aã]o/i.test(parteEntrada)) setMetodoEntrada('cartao_credito');
      else if (/dinheiro/i.test(parteEntrada)) setMetodoEntrada('dinheiro');
      else if (/transfer[eê]ncia/i.test(parteEntrada)) setMetodoEntrada('transferencia');
      else setMetodoEntrada('pix');

      const matchData = parteEntrada.match(/\(em\s*(\d{1,2}\/\d{1,2}\/\d{4})\)/i);
      if (matchData) {
        const [d, m, y] = matchData[1].split('/');
        setDataEntrada(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
      } else {
        setDataEntrada(hojeIsoMaceio());
      }

      const matchSit = parteEntrada.match(/\[(?:situa[çc][aã]o:\s*)?([^\]]+)\]/i);
      if (matchSit && /quitad|pago/i.test(matchSit[1])) {
        setSituacaoEntrada('Quitada');
      } else {
        setSituacaoEntrada('A vencer');
      }

      const parteSaldo = o.formasPagamento.includes('+') ? o.formasPagamento.split('+').slice(1).join('+') : '';
      if (parteSaldo) {
        if (/combinar|definir|pendente/i.test(parteSaldo)) {
          setModalidadeSaldo('combinar');
        } else if (/cart[aã]o/i.test(parteSaldo)) {
          setModalidadeSaldo('cartao');
          const parcMatch = parteSaldo.match(/(\d+)\s*x/i);
          if (parcMatch) setSaldoCartaoParcelas(Number(parcMatch[1]) || 3);
          const det = extrairDetalhesCartaoDeTexto(parteSaldo, operadoras, configMaquinas.operadoraPadraoId);
          if (det.operadora) setSaldoCartaoOperadoraId(det.operadora.id);
        } else if (/pix\s*parcelado/i.test(parteSaldo)) {
          setModalidadeSaldo('pix_parcelado');
          const parcMatch = parteSaldo.match(/(\d+)\s*x/i);
          if (parcMatch) setSaldoPixParcelas(Number(parcMatch[1]) || 3);
          const diaMatch = parteSaldo.match(/(?:dia|vencimento todo dia)\s*(\d{1,2})/i);
          if (diaMatch) setSaldoPixDiaVencimento(Number(diaMatch[1]) || 10);
        } else if (/boleto/i.test(parteSaldo)) {
          setModalidadeSaldo('boleto');
          const parcMatch = parteSaldo.match(/(\d+)\s*x/i);
          if (parcMatch) setSaldoBoletoParcelas(Number(parcMatch[1]) || 3);
          const diaMatch = parteSaldo.match(/(?:dia|vencimento todo dia)\s*(\d{1,2})/i);
          if (diaMatch) setSaldoBoletoDiaVencimento(Number(diaMatch[1]) || 10);
        } else if (/conclus[aã]o|t[eé]rmino/i.test(parteSaldo)) {
          setModalidadeSaldo('conclusao');
        }
      }

      if (/saldo.*combinar|saldo restante|apenas entrada/i.test(o.formasPagamento) || !o.formasPagamento.includes('+')) {
        ehApenasEntradaOuSaldoACombinar = true;
        setEntradaAssistenteAtivo(true);
      }
    } else {
      setEntradaAssistenteAtivo(false);
      setValorEntrada(0);
      setMetodoEntrada('pix');
      setDataEntrada(hojeIsoMaceio());
      setSituacaoEntrada('Quitada');
      setModalidadeSaldo('combinar');
    }

    // Verifica se possui múltiplas formas de pagamento (ex: Entrada PIX + Restante Cartão)
    if (
      !ehApenasEntradaOuSaldoACombinar &&
      o.formasPagamento &&
      (o.formasPagamento.includes('+') ||
        /entrada.*cart[aã]o/i.test(o.formasPagamento) ||
        /entrada.*via/i.test(o.formasPagamento))
    ) {
      setMultiplasFormasAtivo(true);
      setPixParceladoAtivo(false);
      setCartaoAssistenteAtivo(false);
      setPixDataEntrada(formatIsoDate(new Date()));
      setPixEntradaSituacao('A vencer');
      setPixDatasParcelas(gerarDatasPadrao(3, 10));
      setPixSituacoesParcelas(['A vencer', 'A vencer', 'A vencer']);

      const partes = o.formasPagamento.split('+').map((p) => p.trim()).filter(Boolean);
      const formasCarregadas: typeof formasMultiplas = [];

      for (let i = 0; i < partes.length; i++) {
        const parte = partes[i];
        const rotuloMatch = parte.match(/^([^:]+):/);
        const rotulo = rotuloMatch ? rotuloMatch[1].trim() : (/entrada/i.test(parte) ? 'Entrada' : `Forma ${i + 1}`);
        const conteudo = rotuloMatch ? parte.slice(rotuloMatch[0].length).trim() : parte.trim();

        let metodo: 'pix' | 'cartao' | 'dinheiro' | 'boleto' | 'transferencia' | 'pix_parcelado' = 'pix';
        if (/cart[aã]o/i.test(conteudo) || /cart[aã]o/i.test(parte)) metodo = 'cartao';
        else if (/boleto/i.test(conteudo) || /boleto/i.test(parte)) metodo = 'boleto';
        else if (/pix\s*parcelado/i.test(conteudo) || /pix\s*parcelado/i.test(parte)) metodo = 'pix_parcelado';
        else if (/pix/i.test(conteudo) || /pix/i.test(parte)) metodo = 'pix';
        else if (/dinheiro/i.test(conteudo) || /dinheiro/i.test(parte)) metodo = 'dinheiro';
        else if (/transfer[eê]ncia/i.test(conteudo) || /transfer[eê]ncia/i.test(parte)) metodo = 'transferencia';

        const parcMatch = conteudo.match(/(\d+)\s*x(?:\s+(?:de\s+)?(?:r\$)?\s*([\d.,]+))?/i);
        const qtdParc = parcMatch ? Math.max(1, parseInt(parcMatch[1], 10)) : 1;
        const valParcExpl = parcMatch && parcMatch[2] ? parseBrMoney(parcMatch[2]) : 0;

        const valComMoedaMatch = conteudo.match(/r\$\s*([\d.,]+)/i);
        const valSemMoedaMatch = conteudo.match(/^([\d.,]+)/);
        const valStr = valComMoedaMatch ? valComMoedaMatch[1] : (valSemMoedaMatch ? valSemMoedaMatch[1] : '');
        let valorParte = parseBrMoney(valStr);

        if (qtdParc > 1 && valParcExpl > 0) {
          if (valorParte <= 0 || valorParte < valParcExpl) {
            valorParte = valParcExpl * qtdParc;
          }
        }

        const diaMatch = conteudo.match(/(?:vencimento|dia)\s*(?:todo\s*dia)?\s*(\d{1,2})/i);
        const diaVenc = diaMatch ? Math.min(28, Math.max(1, parseInt(diaMatch[1], 10))) : 10;

        // Data de pagamento única (em DD/MM/YYYY)
        const dataPagMatch = conteudo.match(/\(em\s*(\d{1,2}\/\d{1,2}\/\d{4})\)/i);
        let dataPagIso = formatIsoDate(new Date());
        if (dataPagMatch) {
          const [d, m, y] = dataPagMatch[1].split('/');
          dataPagIso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
        }

        // Datas de parcelas personalizadas se houver
        const trechoVenc = conteudo.match(/vencimentos?:\s*([^\)]+)/i);
        let datasDetectadas: string[] = [];
        if (trechoVenc) {
          const regexDatas = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
          const matches = Array.from(trechoVenc[1].matchAll(regexDatas));
          datasDetectadas = matches.map((m) => `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
        }

        const datasFinais = datasDetectadas.length === qtdParc
          ? datasDetectadas
          : gerarDatasPadrao(qtdParc, diaVenc);

        // Situação da forma e parcelas
        const sitMatch = parte.match(/\[(?:situa[çc][aã]o:\s*)?([^\]]+)\]/i);
        let situacaoForma: 'A vencer' | 'Quitada' | 'Autorizado' = metodo === 'cartao' ? 'Autorizado' : 'A vencer';
        let situacoesParcelasForma: Array<'A vencer' | 'Quitada' | 'Autorizado'> = [];

        if (sitMatch) {
          const rawSit = sitMatch[1].trim();
          if (rawSit.includes(',')) {
            const arr = rawSit.split(',').map((s) => s.trim());
            situacoesParcelasForma = arr.map((s) => {
              if (/quitad|pago/i.test(s)) return 'Quitada';
              if (/autoriz/i.test(s)) return 'Autorizado';
              return 'A vencer';
            });
            situacaoForma = situacoesParcelasForma[0] || situacaoForma;
          } else {
            if (/quitad|pago/i.test(rawSit)) situacaoForma = 'Quitada';
            else if (/autoriz/i.test(rawSit)) situacaoForma = 'Autorizado';
            else if (/venc/i.test(rawSit)) situacaoForma = 'A vencer';
            situacoesParcelasForma = Array(qtdParc).fill(situacaoForma);
          }
        } else {
          situacoesParcelasForma = Array(qtdParc).fill(situacaoForma);
        }

        let opCartaoId = configMaquinas.operadoraPadraoId || 'infinitepay';
        let tipoCartao: 'credito' | 'debito' = 'credito';
        let taxaCartaoPerc: number | undefined = undefined;
        let taxaCartaoVal: number | undefined = undefined;

        if (metodo === 'cartao') {
          const det = extrairDetalhesCartaoDeTexto(conteudo, operadoras, configMaquinas.operadoraPadraoId);
          if (det.operadora) opCartaoId = det.operadora.id;
          if (det.isDebito) tipoCartao = 'debito';
          const op = det.operadora || operadoraPadrao;
          const calc = calcularTaxaCartao(op, qtdParc, valorParte, tipoCartao === 'debito');
          taxaCartaoPerc = calc.taxaPercentual;
          taxaCartaoVal = calc.taxaValor;
        }

        formasCarregadas.push({
          id: String(i + 1),
          rotulo,
          metodo,
          valor: valorParte,
          parcelas: qtdParc,
          diaVencimento: diaVenc,
          dataPagamento: dataPagIso,
          datasParcelas: datasFinais,
          situacao: situacaoForma,
          situacoesParcelas: situacoesParcelasForma,
          operadoraCartaoId: opCartaoId,
          tipoCartao,
          taxaCartaoPercentual: taxaCartaoPerc,
          taxaCartaoValor: taxaCartaoVal,
        });
      }

      if (formasCarregadas.length > 0) {
        setFormasMultiplas(formasCarregadas);
      }
    } else if (o.formasPagamento && /pix\s*parcelado/i.test(o.formasPagamento)) {
      setMultiplasFormasAtivo(false);
      setCartaoAssistenteAtivo(false);
      setPixParceladoAtivo(true);
      const entradaMatch = o.formasPagamento.match(/(?<!data_?|metodo_?|situacao_?)\bentrada(?:\s+de)?\s*(?:r\$\s*)?([\d.,]+)(?!\s*[-\/]\s*\d)/i);
      const entVal = entradaMatch ? Number(entradaMatch[1].replace(/\./g, '').replace(',', '.')) || 0 : 0;
      setPixEntrada(entVal);

      const dataEntMatch = o.formasPagamento.match(/entrada[^\n]+?\(em\s*(\d{1,2}\/\d{1,2}\/\d{4})\)/i);
      if (dataEntMatch) {
        const [d, m, y] = dataEntMatch[1].split('/');
        setPixDataEntrada(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
      } else {
        setPixDataEntrada(formatIsoDate(new Date()));
      }

      // Situação da Entrada PIX
      const entSitMatch = o.formasPagamento.match(/entrada[^\+]+?\[(?:situa[çc][aã]o:\s*)?([^\]]+)\]/i);
      if (entSitMatch && /quitad|pago/i.test(entSitMatch[1])) {
        setPixEntradaSituacao('Quitada');
      } else {
        setPixEntradaSituacao('A vencer');
      }

      const parcMatch = o.formasPagamento.match(/(\d+)\s*x/i);
      const qtdParc = parcMatch ? Number(parcMatch[1]) || 3 : 3;
      setPixParcelas(qtdParc);

      const diaMatch = o.formasPagamento.match(/(?:vencimento|dia)\s*(?:todo\s*dia)?\s*(\d{1,2})/i);
      const diaVenc = diaMatch ? Number(diaMatch[1]) || 10 : 10;
      setPixDiaVencimento(diaVenc);

      // Extrai datas personalizadas de vencimento se houver
      const trechoVenc = o.formasPagamento.match(/vencimentos?:\s*([^\)]+)/i);
      let datasDetectadas: string[] = [];
      if (trechoVenc) {
        const regexDatas = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
        const matches = Array.from(trechoVenc[1].matchAll(regexDatas));
        datasDetectadas = matches.map((m) => `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
      }

      if (datasDetectadas.length === qtdParc) {
        setPixDatasParcelas(datasDetectadas);
      } else {
        setPixDatasParcelas(gerarDatasPadrao(qtdParc, diaVenc));
      }

      // Situação das Parcelas PIX
      const parcSitMatch = o.formasPagamento.match(/x\s+de[^\n]+?\[(?:situa[çc][aã]o:\s*)?([^\]]+)\]/i) || o.formasPagamento.match(/\)\[(?:situa[çc][aã]o:\s*)?([^\]]+)\]/i);
      let sitsParc: Array<'A vencer' | 'Quitada'> = Array(qtdParc).fill('A vencer');
      if (parcSitMatch) {
        const raw = parcSitMatch[1] ? parcSitMatch[1].trim() : '';
        if (raw.includes(',')) {
          sitsParc = raw.split(',').map((s) => (/quitad|pago/i.test(s.trim()) ? 'Quitada' : 'A vencer'));
        } else if (/quitad|pago/i.test(raw)) {
          sitsParc = Array(qtdParc).fill('Quitada');
        }
      }
      setPixSituacoesParcelas(sitsParc);
    } else {
      setMultiplasFormasAtivo(false);
      setPixParceladoAtivo(false);
      setPixEntrada(0);
      setPixDataEntrada(formatIsoDate(new Date()));
      setPixEntradaSituacao('A vencer');
      setPixParcelas(3);
      setPixDiaVencimento(10);
      setPixDatasParcelas(gerarDatasPadrao(3, 10));
      setPixSituacoesParcelas(['A vencer', 'A vencer', 'A vencer']);

      // Se for pagamento simples no cartão, detecta operadora para o assistente
      if (o.formasPagamento && /cart[aã]o|cr[eé]dito|d[eé]bito/i.test(o.formasPagamento)) {
        const det = extrairDetalhesCartaoDeTexto(o.formasPagamento, operadoras, configMaquinas.operadoraPadraoId);
        if (det.operadora) setCartaoOperadoraId(det.operadora.id);
        setCartaoTipo(det.isDebito ? 'debito' : 'credito');
        setCartaoParcelas(det.parcelas || 1);
        setCartaoAssistenteAtivo(true);
      } else {
        setCartaoAssistenteAtivo(false);
      }
    }
    setParceriaAtiva(!!o.parceiroId || !!o.parceiroNome);
    setParceiroId(o.parceiroId || '');
    setTipoRepasse((o.parceiroTipoRepasse as TipoRepasse) || 'percentual');
    setValorRepasse(o.parceiroValorRepasse || 0);
    setOpen(true);
  };

  // Auto-abertura do orçamento quando migrado da Ficha do Paciente
  useEffect(() => {
    try {
      const autoOpenId = sessionStorage.getItem('auto_open_orcamento_id');
      if (autoOpenId && orcamentos.length > 0) {
        sessionStorage.removeItem('auto_open_orcamento_id');
        const target = orcamentos.find((o) => o.id === autoOpenId);
        if (target) {
          abrirEdicao(target);
        }
      }
    } catch (_) { }
  }, [orcamentos]);

  // FONTE ÚNICA DE VERDADE (BUG-004): sincroniza SEMPRE todas as propostas não aprovadas
  // com o valor final oficial do orçamento (subtotal - desconto geral).
  // NUNCA modifica orçamentos já aprovados nem propostas já aprovadas.
  useEffect(() => {
    if (!open || ocultarValorTotal || statusEdicao === 'aprovado') return;
    setPropostasV3((prev) => {
      if (prev.length === 0) {
        if (totalCentavos <= 0) return prev;
        const p = aplicarModeloRapido('pix_a_vista', totalCentavos);
        p.titulo = 'Opção 1: PIX à vista';
        p.padrao = true;
        setPropostaPadraoIdV3(p.id);
        return [p];
      }

      let mudou = false;
      const atualizadas = prev.map((p) => {
        if (p.aprovada || p.id === propostaAprovadaIdV3) return p;
        if (p.valorBaseCentavos !== totalCentavos) {
          mudou = true;
          return sincronizarPropostaComValorOrcamento(p, totalCentavos);
        }
        return p;
      });
      return mudou ? atualizadas : prev;
    });
  }, [totalCentavos, open, ocultarValorTotal, statusEdicao, propostaAprovadaIdV3]);

  const [isSavingOrcamento, setIsSavingOrcamento] = useState(false);
  const inFlightSaveRef = React.useRef(false);

  const handleSave = async () => {
    if (inFlightSaveRef.current || isSavingOrcamento) return;
    // 1. Prepara propostas sincronizadas e valida a hierarquia financeira completa (BUG-004)
    let propostasFinais = propostasV3.map((p) => recalcularPropostaComercial(p));
    if (propostasFinais.length === 0 && !ocultarValorTotal) {
      const padrao = aplicarModeloRapido('pix_a_vista', totalCentavos);
      padrao.titulo = 'Opção 1: PIX à vista';
      padrao.padrao = true;
      propostasFinais = [padrao];
    }

    const validacaoCompleta = validarOrcamentoCompletoV3({
      itens,
      descontoGeralCentavos: descontoCentavos,
      ocultarValorTotal,
      propostas: propostasFinais,
      exigirConfirmacaoDescontoElevado: true,
    });

    if (!validacaoCompleta.valido) {
      toast.error('Inconsistência financeira detectada — não foi possível salvar', {
        description: validacaoCompleta.erros[0],
      });
      return;
    }

    const negV3: NegociacaoCanonicaV3 = {
      schemaVersion: 3,
      modoProcedimentos: ocultarValorTotal ? 'alternativas' : 'cumulativo',
      valorProcedimentosCentavos: totalCentavos,
      propostaPadraoId: propostaPadraoIdV3 || propostasFinais[0]?.id || null,
      propostaAprovadaId: propostaAprovadaIdV3 || null,
      propostas: propostasFinais,
      historicoPropostas: historicoPropostasV3,
    };

    const formasParaSalvar =
      propostasFinais.length > 0 ? serializarNegociacaoV3(negV3) : formasPagamento;

    inFlightSaveRef.current = true;
    setIsSavingOrcamento(true);
    try {
      const savedId = await saveOrcamento({
        id: editingId || undefined,
        titulo,
        itens,
        desconto: centavosParaReais(descontoCentavos),
        ocultarValorTotal,
        observacoes,
        formasPagamento: formasParaSalvar,
        pacienteId: patient.id,
        pacienteNome: patient.nome,
        status: statusEdicao,
        parceiroId: parceriaAtiva ? parceiroId || null : null,
        parceiroNome: parceriaAtiva ? parceiroSelecionado?.nome || novoNome || null : null,
        parceiroTipoRepasse: parceriaAtiva ? tipoRepasse : null,
        parceiroValorRepasse: parceriaAtiva ? valorRepasse || 0 : 0,
      });
      if (!savedId) return;
      if (statusEdicao === 'aprovado' && updatePaciente && patient?.id) {
        try {
          await updatePaciente(patient.id, { status: 'Em Tratamento' });
        } catch (errP) {
          console.error('Erro ao atualizar status do paciente para Em Tratamento:', errP);
        }
      }
      if (chaveRascunhoOrcamento) removerRascunhoSeguro(chaveRascunhoOrcamento);
      setRascunhoOrcamentoPendente(null);
      setOpen(false);
      setEditingId(null);
      setStatusEdicao('rascunho');
      setTitulo('Plano de tratamento');
      setItens([]);
      setDesconto(0);
      setOcultarValorTotal(false);
      setObservacoes('');
      setFormasPagamento('');
      setParceriaAtiva(false);
      setParceiroId('');
      setValorRepasse(0);
      setNovoParceiro(false);
      setNovoNome('');
      setEntradaAssistenteAtivo(false);
      setValorEntrada(0);
      setMetodoEntrada('pix');
      setDataEntrada(hojeIsoMaceio());
      setSituacaoEntrada('Quitada');
      setModalidadeSaldo('combinar');
    } finally {
      inFlightSaveRef.current = false;
      setIsSavingOrcamento(false);
    }
  };

  const baixarPdf = async (o: (typeof orcamentos)[number]) => {
    const t = toast.loading('Gerando PDF...');
    const dentistaResponsavel = dentistas.find((d) => d.ativo) || dentistas[0];
    const snapAprovacao = (o.snapshotAprovacao || (o as any).snapshot_aprovacao || {}) as any;
    const ok = await gerarOrcamentoPdf(
      {
        titulo: o.titulo,
        pacienteNome: o.pacienteNome || patient?.nome,
        pacienteCpf: patient?.cpf || null,
        dentistaNome: dentistaResponsavel?.nome || null,
        dentistaCro: dentistaResponsavel?.cro || null,
        itens: o.itens,
        desconto: o.desconto,
        total: o.total,
        ocultarValorTotal: o.ocultarValorTotal,
        observacoes: o.observacoes,
        formasPagamento: o.formasPagamento,
        validade: o.validade,
        criadoEm: o.criadoEm,
        status: o.status,
        condicaoEscolhida: o.condicaoEscolhida || snapAprovacao?.condicaoEscolhida || (o.assinaturaPaciente as any)?.condicaoEscolhida,
        aprovadoEm: o.aprovadoEm || snapAprovacao?.aprovadoEm || (o.assinaturaPaciente as any)?.dataAprovacao,
        snapshotAprovacao: o.snapshotAprovacao || (o as any).snapshot_aprovacao,
        contratoId: o.contratoId || snapAprovacao?.contratoId || (o.assinaturaPaciente as any)?.contratoId,
        identificador: (o as any).identificador || o.id,
        versao: (o as any).versao || 1,
      },
      {
        nomeClinica: configuracoes?.nomeClinica,
        logoUrl: configuracoes?.logoUrl,
        cnpj: configuracoes?.cnpj,
        endereco: configuracoes?.endereco,
        telefone: configuracoes?.telefone,
        email: configuracoes?.email,
      }
    );
    toast.dismiss(t);
    if (ok) toast.success('PDF baixado');
    else toast.error('Não foi possível gerar o PDF');
  };


  const copiarLinkOrcamento = async (o: (typeof orcamentos)[number]) => {
    const res = await garantirOrcamentoPersistidoComToken(o, patient);
    if (res.link) {
      const copiado = await copiarTextoParaClipboard(res.link);
      if (copiado) {
        toast.success('Link do orçamento copiado com sucesso!', {
          description: 'Envie para o paciente visualizar a proposta e aprovar pelo celular.',
        });
      } else {
        toast.error('Não foi possível copiar o link automaticamente.');
      }
    } else {
      toast.error('Erro ao gerar link do orçamento.');
    }
  };

  const visualizarComoPaciente = async (o: (typeof orcamentos)[number]) => {
    const res = await garantirOrcamentoPersistidoComToken(o, patient);
    if (res.link) {
      window.open(res.link, '_blank');
    }
  };

  // Recupera o PDF bilateral definitivo oficial arquivado no Supabase Storage (documentos-pacientes)
  const obterPdfContratoOficial = async (o: any, contObj: any, idContratoExibicao: string) => {
    return await obterPdfContratoOficialDefinitivo(idContratoExibicao, contObj || o);
  };

  // Abre visualizador dedicado com o PDF oficial bilateralmente assinado do Storage
  const handleAbrirVisualizadorPdfAssinado = async (o: any, contObj: any, idContratoExibicao: string) => {
    setVisualizadorPdfAssinado({
      isOpen: true,
      loading: true,
      error: null,
      pdfUrl: null,
      blob: null,
      signedUrl: null,
      identificador: idContratoExibicao,
      titulo: `Contrato Odontológico Formalizado #${idContratoExibicao}`,
      tentarNovamenteFn: () => handleAbrirVisualizadorPdfAssinado(o, contObj, idContratoExibicao),
    });

    try {
      const res = await obterPdfContratoOficial(o, contObj, idContratoExibicao);
      if (res?.blobUrl || res?.signedUrl) {
        setVisualizadorPdfAssinado((prev) => ({
          ...prev,
          loading: false,
          error: null,
          pdfUrl: res.blobUrl || res.signedUrl,
          blob: res.blob,
          signedUrl: res.signedUrl,
        }));
      } else {
        setVisualizadorPdfAssinado((prev) => ({
          ...prev,
          loading: false,
          error: 'O PDF bilateral definitivo com as assinaturas arquivadas não foi localizado no Storage privado (documentos-pacientes).',
        }));
      }
    } catch (err: any) {
      setVisualizadorPdfAssinado((prev) => ({
        ...prev,
        loading: false,
        error: 'Erro de comunicação ao recuperar o contrato oficial do Storage: ' + (err?.message || 'Tente novamente.'),
      }));
    }
  };

  const enviarWhatsAppOrcamento = async (o: (typeof orcamentos)[number]) => {
    let tel = patient?.telefone?.trim() || '';
    if (!tel) {
      const inputTel = window.prompt('Informe o número de WhatsApp do paciente com DDD (ex: 82999998888):', '');
      if (!inputTel) {
        toast.info('Envio cancelado: telefone não informado.');
        return;
      }
      tel = inputTel.trim();
    }

    const resOrc = await garantirOrcamentoPersistidoComToken(o, patient);
    const linkOrcamento = resOrc.link;

    const linhas = [
      `Olá, *${patient?.nome || 'Paciente'}*! Tudo bem?`,
      '',
      `Segue a proposta de tratamento odontológico da *${configuracoes?.nomeClinica || 'Clínica Odontológica'}*:`,
      `📋 *${o.titulo}*`,
      '',
      ...o.itens.map((i) => `• ${i.nome} ${i.quantidade > 1 ? `(${i.quantidade}x) ` : ''}— ${i.bonus ? '*Bônus*' : formatMoney(i.valor * i.quantidade)}`),
      ...(o.ocultarValorTotal
        ? ['💡 *Proposta com opções alternativas para o mesmo protocolo (valores discriminados individualmente por opção acima).*']
        : [
          o.desconto ? `Desconto especial: -${formatMoney(o.desconto)}` : null,
          `*Valor Total: ${formatMoney(o.total)}*`,
        ]),
      '',
      gerarTextoWhatsAppCondicoes(parseCondicoesPagamento(o.formasPagamento, o.total), o.total),
      o.observacoes ? `Observações: ${o.observacoes}` : null,
      '',
      `📱 *LINK PARA VISUALIZAR E APROVAR SEU ORÇAMENTO ONLINE:*`,
      `Clique no link abaixo pelo seu celular para escolher a forma de pagamento e aprovar:`,
      `👉 ${linkOrcamento}`,
      '',
      'Qualquer dúvida estamos à sua inteira disposição!',
    ];

    try {
      baixarPdf(o);
    } catch (_) { }

    const customWppOrc = getCacheMensagensWhatsapp();
    const textoEnvioOrcWpp =
      extrairTextoModelo(customWppOrc.orcamento_envio) && linkOrcamento
        ? renderizarMensagemWhatsappCentral(
            'orcamento_envio',
            {
              nome_paciente: patient?.nome || 'Paciente',
              nome_clinica: configuracoes?.nomeClinica || 'Clínica Odontológica',
              titulo: o.titulo,
              link: linkOrcamento,
            },
            customWppOrc
          )
        : linhas.filter(Boolean).join('\n');

    openWhatsApp(tel, textoEnvioOrcWpp);
    updateStatus(o.id, 'enviado');
    toast.info('Abrindo WhatsApp!', {
      description: 'Proposta com link do orçamento pronta para envio!',
    });
  };

  const copiarLinkContrato = async (o: (typeof orcamentos)[number]) => {
    const valContratada = validarDadosContratada(configContrato);
    if (!valContratada.valido) {
      toast.warning('Atenção: complete os dados da clínica em Configurações → Contrato & PIX.', {
        description: valContratada.erros[0],
      });
    }

    const snap = mapearDadosContrato({
      patient,
      orcamento: o,
      configuracoes,
      configuracoesContrato: configContrato,
      dentistas,
      dadosRestauracoesPreexistentes: patient?.restauracoesPreexistentes,
    });

    const valCronograma = validarCronogramaFinanceiroContrato(snap);
    if (!valCronograma.valido) {
      toast.error('Emissão do contrato bloqueada: cronograma financeiro incompleto.', {
        description: valCronograma.erros[0] || 'Aprove o orçamento selecionando a condição de pagamento acordada com o paciente.',
      });
      return;
    }

    // Geração instantânea do link (0ms) e persistência segura em segundo plano
    const link = gerarLinkAssinaturaContrato(snap, o.id);
    const copiou = await copiarTextoParaClipboard(link);
    if (copiou) {
      toast.success('Link de assinatura do contrato copiado com sucesso!', {
        description: 'Envie para o paciente assinar pelo celular.',
      });
    } else {
      toast.error('Não foi possível copiar o link automaticamente.');
    }
  };

  const enviarWhatsApp = enviarWhatsAppOrcamento;

  const enviarWhatsAppAntigo = async (o: (typeof orcamentos)[number]) => {
    let tel = patient?.telefone?.trim() || '';
    if (!tel) {
      const inputTel = window.prompt('Informe o número de WhatsApp do paciente com DDD (ex: 82999998888):', '');
      if (!inputTel) {
        toast.info('Envio cancelado: telefone não informado.');
        return;
      }
      tel = inputTel.trim();
    }

    const linhas = [
      `*${o.titulo}*`,
      ...o.itens.map((i) => `• ${i.nome} ${i.quantidade > 1 ? `(${i.quantidade}x) ` : ''}— ${i.bonus ? '*Bônus*' : formatMoney(i.valor * i.quantidade)}`),
      ...(o.ocultarValorTotal
        ? ['💡 *Proposta com opções alternativas para o mesmo protocolo (valores discriminados por opção).*']
        : [
          o.desconto ? `Desconto: ${formatMoney(o.desconto)}` : null,
          `*Total: ${formatMoney(o.total)}*`,
        ]),
      '',
      gerarTextoWhatsAppCondicoes(parseCondicoesPagamento(o.formasPagamento, o.total), o.total),
      o.observacoes || null,
    ];

    const valContratadaWhats = validarDadosContratada(configContrato);
    if (!valContratadaWhats.valido) {
      toast.warning('Atenção: complete os dados da clínica em Configurações → Contrato & PIX.', {
        description: valContratadaWhats.erros[0],
      });
    }

    const snap = mapearDadosContrato({
      patient,
      orcamento: o,
      configuracoes,
      configuracoesContrato: configContrato,
      dentistas,
      dadosRestauracoesPreexistentes: patient?.restauracoesPreexistentes,
    });

    const valCronogramaWhats = validarCronogramaFinanceiroContrato(snap);
    if (!valCronogramaWhats.valido) {
      toast.error('Emissão do contrato bloqueada: cronograma financeiro incompleto.', {
        description: valCronogramaWhats.erros[0] || 'Aprove o orçamento selecionando a condição de pagamento acordada com o paciente.',
      });
      return;
    }

    const resEmissaoWhats = await emitirContratoPersistido(snap, o.id);
    const link = resEmissaoWhats.link;

    linhas.push('');
    linhas.push(`✍️ *LINK PARA VISUALIZAR E ASSINAR O CONTRATO ONLINE:*`);
    linhas.push(`Clique no link abaixo pelo seu celular para ler o contrato e assinar digitalmente:`);
    linhas.push(`👉 ${link}`);

    // Baixa o PDF do orçamento automaticamente para facilitar o anexo se desejar
    try {
      baixarPdf(o);
    } catch (_) { }

    const customWppContrato = getCacheMensagensWhatsapp();
    const textoEnvioContratoWpp =
      extrairTextoModelo(customWppContrato.contrato_assinatura) && link
        ? renderizarMensagemWhatsappCentral(
            'contrato_assinatura',
            {
              nome_paciente: patient?.nome || 'Paciente',
              nome_clinica: configuracoes?.nomeClinica || 'Clínica Odontológica',
              profissional: configuracoes?.dentistaResponsavel || 'Dra. Rosângela',
              link,
            },
            customWppContrato
          )
        : linhas.filter(Boolean).join('\n');

    openWhatsApp(tel, textoEnvioContratoWpp);
    updateStatus(o.id, 'enviado');
    toast.info('Abrindo WhatsApp Web!', {
      description: 'Link de assinatura incluso na mensagem e PDF baixado para facilitar envio!',
    });
  };

  const renderStatusBadge = (status?: string, versao?: number) => {
    const v = versao && versao > 1 ? ` (v${versao})` : '';
    switch (status) {
      case 'aprovado':
        return (
          <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 shrink-0">
            <CheckCircle2 className="h-3 w-3" /> Aprovado{v}
          </Badge>
        );
      case 'ajuste_solicitado':
        return (
          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1 shrink-0 font-semibold animate-pulse">
            <Clock className="h-3 w-3 text-amber-600" /> Ajuste Solicitado{v}
          </Badge>
        );
      case 'em_revisao':
        return (
          <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30 flex items-center gap-1 shrink-0 font-semibold">
            <Pencil className="h-3 w-3 text-blue-600" /> Em Revisão{v}
          </Badge>
        );
      case 'nova_proposta_enviada':
        return (
          <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border border-indigo-500/30 flex items-center gap-1 shrink-0 font-semibold">
            <Sparkles className="h-3 w-3 text-indigo-600" /> Nova Proposta Enviada{v}
          </Badge>
        );
      case 'cancelado':
        return (
          <Badge variant="outline" className="text-destructive border-destructive/40 bg-destructive/5 flex items-center gap-1 shrink-0 font-semibold">
            <Ban className="h-3 w-3" /> Cancelado{v}
          </Badge>
        );
      case 'recusado':
        return (
          <Badge variant="destructive" className="flex items-center gap-1 shrink-0">
            <X className="h-3 w-3" /> Recusado{v}
          </Badge>
        );
      case 'expirado':
        return (
          <Badge variant="outline" className="text-muted-foreground border-muted-foreground/30 flex items-center gap-1 shrink-0">
            <Clock className="h-3 w-3" /> Expirado{v}
          </Badge>
        );
      case 'enviado':
      case 'aguardando_aprovacao':
        return (
          <Badge variant="secondary" className="flex items-center gap-1 shrink-0 text-muted-foreground">
            <Clock className="h-3 w-3" /> Aguardando Aprovação{v}
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="capitalize flex-shrink-0">
            {status || 'rascunho'}{v}
          </Badge>
        );
    }
  };

  const handleSalvarComoNovaProposta = async () => {
    if (!editingId) return;
    const propostasFinais = propostasV3.map((p) => recalcularPropostaComercial(p));
    const validacaoCompleta = validarOrcamentoCompletoV3({
      itens,
      descontoGeralCentavos: descontoCentavos,
      ocultarValorTotal,
      propostas: propostasFinais,
      exigirConfirmacaoDescontoElevado: true,
    });
    if (!validacaoCompleta.valido) {
      toast.error('Revise as inconsistências financeiras antes de enviar nova proposta', {
        description: validacaoCompleta.erros[0],
      });
      return;
    }
    try {
      setSalvandoNovaProposta(true);
      const negV3: NegociacaoCanonicaV3 = {
        schemaVersion: 3,
        modoProcedimentos: ocultarValorTotal ? 'alternativas' : 'cumulativo',
        valorProcedimentosCentavos: totalCentavos,
        propostaPadraoId: propostaPadraoIdV3 || propostasFinais[0]?.id || null,
        propostaAprovadaId: null,
        propostas: propostasFinais,
        historicoPropostas: historicoPropostasV3,
      };
      const formasParaSalvar =
        propostasFinais.length > 0 ? serializarNegociacaoV3(negV3) : formasPagamento;

      const res = await enviarNovaPropostaOrcamento({
        orcamentoId: editingId,
        novosItens: itens,
        novoDesconto: centavosParaReais(descontoCentavos),
        novasFormasPagamento: formasParaSalvar,
        usuarioNome: configuracoes?.dentistaResponsavel || 'Clínica',
        motivoAjuste: 'Nova versão revisada pela clínica',
      });

      if (res.ok) {
        toast.success(`Nova proposta (Versão ${res.novaVersao}) emitida com sucesso!`, {
          description: 'O paciente já pode acessar o link e aprovar as novas condições.',
        });
        setOpen(false);
        setEditingId(null);
        if (reload) reload();

        const tel = patient?.telefone?.trim() || patient?.whatsapp?.trim() || '';
        if (tel) {
          const customWpp = getCacheMensagensWhatsapp();
          const msg = renderizarMensagemWhatsappCentral(
            'orcamento_nova_versao',
            {
              nome_paciente: patient?.nome || 'Paciente',
              nome_clinica: configuracoes?.nomeClinica || 'Clínica Odontológica',
              titulo: titulo || 'Plano de Tratamento',
              link: res.link || '',
            },
            customWpp
          );
          openWhatsApp(tel, msg);
        }
      } else {
        toast.error(res.error || 'Erro ao enviar nova proposta.');
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Erro ao enviar nova proposta');
    } finally {
      setSalvandoNovaProposta(false);
    }
  };


  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg min-w-0">
          <ClipboardList className="h-5 w-5 text-primary shrink-0" />
          <span className="truncate">Orçamentos</span>
        </CardTitle>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setContratoOrcamento(null);
              setContratoModalOpen(true);
            }}
          >
            <FileSignature className="h-4 w-4 mr-1 text-primary" /> Contratos
          </Button>
          <Button size="sm" onClick={abrirNovo}>
            <Plus className="h-4 w-4 mr-1" /> Novo
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <p className="text-sm text-muted-foreground">Carregando...</p>
        ) : orcamentos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum orçamento criado para este paciente.</p>
        ) : (
          (orcamentos || []).filter(Boolean).map((o) => {
            // Fonte única de verdade para o fluxo contratual (idêntica ao ContratoModal!)
            const fluxoContrato = resolverEstadoFluxoContratual({
              orcamento: o,
              documentos: documentos || [],
              pacienteNome: patient.nome,
            });
            const contObj = fluxoContrato.contratoVigente;
            const temAmbiguidadeContrato = fluxoContrato.temAmbiguidadeReal;
            const idsDistintosContratos = fluxoContrato.idsDistintosContratos;
            const isContratoTotalmenteAssinado = fluxoContrato.contratoFinalizado;
            const temContratoEmitido = fluxoContrato.contratoEmitido;
            const idContratoExibicao = fluxoContrato.idContratoExibicao || 'Emitido';
            const linkContratoPublico = fluxoContrato.linkContratoPublico;

            const conds = o.formasPagamento ? parseCondicoesPagamento(o.formasPagamento, o.total) : [];
            const isAprovado = o.status === 'aprovado' || (o.status as string) === 'concluido';
            const detalhesAbertos = Boolean(detalhesOrcamentoAberto[o.id]);

            // Resumo conciso da condição de pagamento sem repetir valores já exibidos
            const resumoPagamentoCurto = (() => {
              if (!o.formasPagamento) return 'Condições de pagamento não configuradas';
              if (isAprovado) {
                const snapAprov = (o.snapshotAprovacao || (o as any).snapshot_aprovacao || {}) as any;
                const escolhida =
                  (o.condicaoEscolhida && typeof o.condicaoEscolhida === 'object' ? o.condicaoEscolhida : null) ||
                  (snapAprov?.condicaoEscolhida && typeof snapAprov.condicaoEscolhida === 'object' ? snapAprov.condicaoEscolhida : null) ||
                  conds.find((c) => c.selecionada) ||
                  (conds.length === 1 ? conds[0] : null);
                if (escolhida) {
                  return `${escolhida.titulo}${escolhida.descricao ? ` — ${escolhida.descricao}` : ''}`;
                }
                return 'Condição aprovada registrada';
              }
              if (conds.length > 1) {
                return `${conds.length} condições disponíveis • Padrão: ${conds[0]?.titulo || 'Opção 1'}`;
              }
              return conds[0]?.descricao || conds[0]?.titulo || o.formasPagamento;
            })();

            const handleExecutarProximaAcaoContrato = async () => {
              if (fluxoContrato.proximaAcaoTipo === 'verificar_ambiguidade') {
                toast.warning('Ambiguidade de contratos formalizados', {
                  description: `Existem múltiplos contratos distintos (${idsDistintosContratos.join(', ')}). Verifique na aba Documentos.`,
                });
                return;
              }
              if (fluxoContrato.proximaAcaoTipo === 'visualizar_assinado') {
                handleAbrirVisualizadorPdfAssinado(o, contObj, idContratoExibicao);
                return;
              }
              if (fluxoContrato.proximaAcaoTipo === 'enviar_paciente' && linkContratoPublico) {
                const copiou = await copiarTextoParaClipboard(linkContratoPublico);
                if (copiou) {
                  toast.success('Link de assinatura do contrato copiado!', {
                    description: 'Envie ao paciente pelo WhatsApp para assinatura digital.',
                  });
                } else {
                  window.open(linkContratoPublico, '_blank');
                }
                return;
              }
              setContratoOrcamento(o);
              setContratoModalOpen(true);
            };

            const subtotalItens = (o.itens || []).reduce(
              (s, i: any) => s + (i.bonus ? 0 : Number(i.valor ?? i.valorUnitario ?? i.preco ?? 0) * Math.max(1, Number(i.quantidade || 1))),
              0
            );

            return (
              <div
                key={o.id}
                data-testid={`cartao-orcamento-v430-${o.id}`}
                className="rounded-2xl border border-border bg-card p-3.5 sm:p-4 space-y-3 shadow-2xs"
              >
                {/* Cabeçalho enxuto: Nome do tratamento + Status + Valor Final */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {renderStatusBadge(o?.status, o?.versao)}
                      {temAmbiguidadeContrato && (
                        <Badge className="bg-amber-600 text-white font-semibold text-[10px] px-2 py-0.5 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3" /> Revisar contratos
                        </Badge>
                      )}
                    </div>
                    <h4 className="font-bold text-sm sm:text-base text-foreground leading-snug line-clamp-2">
                      {o.titulo}
                    </h4>
                  </div>

                  <div className="text-right shrink-0">
                    {o.ocultarValorTotal ? (
                      <span className="text-xs font-semibold text-primary">Opções alternativas</span>
                    ) : (
                      <span className="text-base sm:text-lg font-extrabold text-foreground tabular-nums whitespace-nowrap block">
                        {formatMoney(o.total || 0)}
                      </span>
                    )}
                    <span className="text-[11px] text-muted-foreground block">
                      {(o.itens || []).length} {(o.itens || []).length === 1 ? 'procedimento' : 'procedimentos'}
                    </span>
                    {isAprovado && !o.ocultarValorTotal && (o.desconto || 0) > 0 && (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 block tabular-nums">
                        Desconto: -{formatMoney(o.desconto || 0)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Resumo curto da condição de pagamento */}
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                  {resumoPagamentoCurto}
                </p>

                {/* Alerta compacto de ajuste solicitado pelo paciente */}
                {o.status === 'ajuste_solicitado' && (() => {
                  const ultAjuste =
                    Array.isArray(o.solicitacoesAjuste) && o.solicitacoesAjuste.length > 0
                      ? o.solicitacoesAjuste[o.solicitacoesAjuste.length - 1]
                      : null;
                  return (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                          <AlertCircle className="h-4 w-4 shrink-0" />
                          <span>Paciente solicitou ajuste</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setOrcamentoVisualizandoAjuste(o);
                            setModalDetalhesAjusteOpen(true);
                          }}
                          className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 underline shrink-0"
                          style={{ minHeight: 'auto' }}
                        >
                          Ver pedido
                        </button>
                      </div>
                      {ultAjuste?.motivo && (
                        <p className="text-[11px] text-foreground/90">
                          <strong>Motivo:</strong> {ultAjuste.motivo}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs border-amber-400"
                          onClick={() => {
                            updateStatus(o.id, 'em_revisao');
                            abrirEdicao(o);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5 mr-1" /> Revisar orçamento
                        </Button>
                        <Button
                          size="sm"
                          className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold gap-1"
                          onClick={() => {
                            setOrcamentoParaNovaProposta(o);
                            setModalEnviarNovaPropostaOpen(true);
                          }}
                        >
                          <Sparkles className="h-3.5 w-3.5" /> Enviar nova proposta
                        </Button>
                      </div>
                    </div>
                  );
                })()}

                {/* Linha compacta de acompanhamento de contratos (5 etapas — substitui os 4 cartões grandes!) */}
                {isAprovado && (
                  <CompactContractTimeline
                    estado={fluxoContrato}
                    onExecutarProximaAcao={handleExecutarProximaAcaoContrato}
                    onAbrirMaisAcoesContrato={() => {
                      setContratoOrcamento(o);
                      setContratoModalOpen(true);
                    }}
                  />
                )}

                {/* Seção expansível sob demanda: procedimentos, subtotal/desconto e todas as propostas */}
                {detalhesAbertos && (
                  <div
                    data-testid={`detalhes-orcamento-expandido-${o.id}`}
                    className="rounded-xl border border-border/70 bg-muted/25 p-3 space-y-2.5 text-xs animate-in fade-in duration-150"
                  >
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground block">
                        Procedimentos
                      </span>
                      <ul className="space-y-1">
                        {(o.itens || []).map((i: any, idx) => {
                          const unit = Number(i.valor ?? i.valorUnitario ?? i.preco ?? 0);
                          const qtd = Math.max(1, Number(i.quantidade || 1));
                          return (
                            <li key={idx} className="flex items-center justify-between gap-2 text-foreground">
                              <span className="truncate">
                                {i.nome || i.procedimento || 'Procedimento'} {qtd > 1 ? `(${qtd}x)` : ''}
                              </span>
                              <span className="font-semibold tabular-nums shrink-0">
                                {i.bonus ? (
                                  <span className="text-emerald-600 dark:text-emerald-400">Bônus</span>
                                ) : (
                                  formatMoney(unit * qtd)
                                )}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {!o.ocultarValorTotal && (o.desconto || 0) > 0 && (
                      <div className="pt-2 border-t border-border/60 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>Subtotal: {formatMoney(subtotalItens || o.total)}</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          Desconto: -{formatMoney(o.desconto || 0)}
                        </span>
                      </div>
                    )}

                    {o.parceiroNome && (
                      <div className="pt-2 border-t border-border/60 text-[11px] text-muted-foreground">
                        Parceiro: <strong className="text-foreground">{o.parceiroNome}</strong>
                      </div>
                    )}

                    {!isAprovado && conds.length > 1 && (
                      <div className="pt-2 border-t border-border/60 space-y-1.5">
                        <span className="text-[11px] font-semibold text-foreground block">
                          Opções de pagamento ({conds.length})
                        </span>
                        <div className="space-y-1.5">
                          {conds.map((c, idx) => (
                            <div
                              key={c.id || idx}
                              className="p-2.5 rounded-lg border border-border/70 bg-background flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-foreground truncate">{c.titulo}</p>
                                <p className="text-[11px] text-muted-foreground line-clamp-1">{c.descricao}</p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-bold tabular-nums">{formatMoney(c.valorTotal || o.total)}</span>
                                {o.status !== 'recusado' && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => handleIniciarAprovacao(o, c.id)}
                                    className="h-8 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                  >
                                    Aprovar
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Barra compacta de ações do cartão (ações essenciais + Detalhes + Menu Mais em linha limpa) */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/50">
                  <Button
                    type="button"
                    size="sm"
                    className="h-10 px-2.5 sm:px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-2xs gap-1.5 text-xs flex-1 sm:flex-none min-w-[120px]"
                    onClick={() => setApresentarOrcamento(o)}
                    title="Apresentar este plano de tratamento ao paciente"
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Apresentar ao Paciente</span>
                  </Button>

                  {!isAprovado && o?.status !== 'recusado' && (o?.status as string) !== 'cancelado' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleIniciarAprovacao(o)}
                      className="h-10 px-2.5 text-xs font-semibold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 gap-1 shrink-0"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      <span>Aprovar</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => abrirEdicao(o)}
                    className="h-10 px-2.5 text-xs gap-1 shrink-0"
                    title="Editar orçamento"
                  >
                    <Pencil className="h-3.5 w-3.5 shrink-0" />
                    <span>Editar</span>
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    data-testid={`btn-detalhes-orcamento-${o.id}`}
                    onClick={() =>
                      setDetalhesOrcamentoAberto((prev) => ({ ...prev, [o.id]: !prev[o.id] }))
                    }
                    className="h-10 px-2 text-xs text-muted-foreground hover:text-foreground gap-0.5 shrink-0"
                  >
                    <span>{detalhesAbertos ? 'Ocultar' : 'Detalhes'}</span>
                    {detalhesAbertos ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    data-testid={`btn-mais-orcamento-${o.id}`}
                    onClick={() => setSheetAcoesOrcamento(o)}
                    className="h-10 w-9 p-0 text-muted-foreground hover:text-foreground shrink-0"
                    title="Mais ações do orçamento"
                    aria-label="Mais ações do orçamento"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </CardContent>

      {/* Bottom Sheet de ações secundárias do orçamento selecionado */}
      {sheetAcoesOrcamento && (() => {
        const o = sheetAcoesOrcamento;
        const fluxo = resolverEstadoFluxoContratual({
          orcamento: o,
          documentos: documentos || [],
          pacienteNome: patient.nome,
        });
        const isAprov = o.status === 'aprovado' || (o.status as string) === 'concluido';
        const acoes: MobileSheetAction[] = [
          {
            id: 'pdf',
            label: 'Baixar PDF comercial',
            icon: <FileText className="h-4 w-4 text-muted-foreground" />,
            onClick: () => baixarPdf(o),
          },
          {
            id: 'whatsapp',
            label: 'Enviar via WhatsApp',
            icon: <MessageCircle className="h-4 w-4 text-emerald-600" />,
            tone: 'success',
            onClick: () => enviarWhatsApp(o),
          },
          {
            id: 'link',
            label: 'Copiar link do orçamento',
            icon: <LinkIcon className="h-4 w-4 text-blue-600" />,
            onClick: () => copiarLinkOrcamento(o),
          },
          {
            id: 'como-paciente',
            label: 'Abrir como paciente',
            icon: <ExternalLink className="h-4 w-4 text-primary" />,
            onClick: () => visualizarComoPaciente(o),
          },
          {
            id: 'contrato',
            label: fluxo.contratoFinalizado
              ? 'Visualizar contrato assinado'
              : fluxo.contratoEmitido
                ? 'Abrir contrato emitido'
                : 'Emitir contrato',
            icon: <FileSignature className="h-4 w-4 text-primary" />,
            onClick: () => {
              if (fluxo.contratoFinalizado && fluxo.idContratoExibicao) {
                handleAbrirVisualizadorPdfAssinado(o, fluxo.contratoVigente, fluxo.idContratoExibicao);
                return;
              }
              if (!isAprov) {
                toast.info('Aprove o orçamento primeiro para emitir o contrato formal.');
                handleIniciarAprovacao(o);
                return;
              }
              setContratoOrcamento(o);
              setContratoModalOpen(true);
            },
          },
        ];

        if (fluxo.linkContratoPublico) {
          acoes.push({
            id: 'link-contrato',
            label: 'Copiar link de assinatura do contrato',
            icon: <LinkIcon className="h-4 w-4 text-emerald-600" />,
            onClick: async () => {
              const ok = await copiarTextoParaClipboard(fluxo.linkContratoPublico!);
              if (ok) toast.success('Link do contrato copiado!');
            },
          });
        }

        if (isAprov) {
          acoes.push({
            id: 'financeiro',
            label: 'Sincronizar financeiro',
            description: 'Conferir ou relançar parcelas no Contas a Receber',
            icon: <RefreshCw className="h-4 w-4 text-emerald-600" />,
            onClick: () => handleIniciarAprovacao(o),
          });
        } else if (o.status !== 'recusado' && (o.status as string) !== 'cancelado') {
          acoes.push({
            id: 'recusar',
            label: 'Marcar como recusado',
            icon: <X className="h-4 w-4 text-amber-600" />,
            tone: 'warning',
            onClick: () => updateStatus(o.id, 'recusado'),
          });
        }

        acoes.push({
          id: 'excluir',
          label: isAprov || fluxo.contratoFinalizado ? 'Cancelar / arquivar tratamento' : 'Excluir orçamento',
          icon: <Trash2 className="h-4 w-4 text-rose-600" />,
          tone: 'danger',
          onClick: () => handleSolicitarExclusaoOrcamento(o),
        });

        return (
          <MobileBottomSheet
            open={true}
            onClose={() => setSheetAcoesOrcamento(null)}
            title={o.titulo || 'Ações do orçamento'}
            subtitle={o.ocultarValorTotal ? 'Opções alternativas' : formatMoney(o.total || 0)}
            actions={acoes}
            testId="sheet-acoes-orcamento"
          />
        );
      })()}

      {/* Modal de Governança para Exclusão / Cancelamento Seguro de Orçamentos */}
      <ModalExcluirRegistroFinanceiro
        open={modalExcluirOpen}
        onOpenChange={setModalExcluirOpen}
        orcamento={orcamentoParaExcluir}
        transacoes={transacoes}
        onSuccess={() => {
          setModalExcluirOpen(false);
          setOrcamentoParaExcluir(null);
          reloadTransacoes?.();
          reload?.();
        }}
      />

      <Sheet
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            const assinaturaAtual = JSON.stringify({
              titulo,
              itens,
              desconto,
              observacoes,
              propostas: propostasV3.map((p) => ({
                id: p.id,
                titulo: p.titulo,
                descontoCentavos: p.descontoCentavos,
                acrescimoCentavos: p.acrescimoCentavos,
                formas: p.formas.map((f) => ({ m: f.meio, v: f.valorCentavos, n: f.parcelas })),
              })),
            });
            if (
              orcamentoFormSnapshotInicialRef.current &&
              orcamentoFormSnapshotInicialRef.current !== assinaturaAtual
            ) {
              const confirmar = window.confirm(
                'Existem alterações não salvas neste orçamento. Deseja realmente fechar e descartar?'
              );
              if (!confirmar) return;
            }
          }
          setOpen(nextOpen);
        }}
      >
        <SheetContent
          side="right"
          data-testid="drawer-orcamento"
          className="w-full max-w-full sm:w-[96vw] sm:max-w-[96vw] lg:w-[90vw] lg:max-w-[1280px] xl:w-[86vw] xl:max-w-[1440px] h-[100dvh] max-h-[100dvh] p-0 gap-0 border-l border-border/80 bg-background flex flex-col overflow-hidden"
        >
          {/* Cabeçalho fixo + Navegação unificada em 3 etapas (Desktop, Tablet e Mobile) */}
          <div className="px-3.5 sm:px-6 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3 border-b border-border/80 bg-card shrink-0 space-y-3">
            <SheetHeader className="text-left pr-10 space-y-0.5">
              <SheetTitle className="text-base sm:text-lg font-bold flex flex-wrap items-center gap-2">
                <span>{editingId ? 'Editar orçamento' : 'Novo orçamento'}</span>
                {patient?.nome && (
                  <span className="text-xs font-medium text-muted-foreground truncate max-w-[260px] sm:max-w-md">
                    • {patient.nome}
                  </span>
                )}
              </SheetTitle>
            </SheetHeader>

            {rascunhoOrcamentoPendente && (
              <div
                className={`rounded-xl border p-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  rascunhoOrcamentoPendente.conflitoServidor
                    ? 'border-rose-500/50 bg-rose-50/70 dark:bg-rose-950/30 text-rose-950 dark:text-rose-200'
                    : 'border-amber-500/50 bg-amber-50/70 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200'
                }`}
                data-testid="banner-rascunho-seguro-orcamento"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {rascunhoOrcamentoPendente.conflitoServidor
                      ? 'Conflito detectado em rascunho de orçamento desta sessão'
                      : 'Rascunho de orçamento não salvo encontrado nesta sessão'}
                  </p>
                  <p className="text-[11px] opacity-90">
                    {rascunhoOrcamentoPendente.motivoConflito ||
                      'Escolha se deseja restaurar suas alterações em andamento ou descartar.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      const p = rascunhoOrcamentoPendente.envelope.payload;
                      if (p.titulo) setTitulo(p.titulo);
                      if (Array.isArray(p.itens)) setItens(p.itens);
                      if (typeof p.desconto === 'number') setDesconto(p.desconto);
                      setOcultarValorTotal(Boolean(p.ocultarValorTotal));
                      if (typeof p.observacoes === 'string') setObservacoes(p.observacoes);
                      if (Array.isArray(p.propostasV3)) setPropostasV3(p.propostasV3);
                      setRascunhoOrcamentoPendente(null);
                      toast.success('Rascunho de orçamento restaurado com segurança.');
                    }}
                  >
                    Restaurar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      if (chaveRascunhoOrcamento) removerRascunhoSeguro(chaveRascunhoOrcamento);
                      setRascunhoOrcamentoPendente(null);
                    }}
                  >
                    Descartar
                  </Button>
                </div>
              </div>
            )}

            {/* Stepper unificado de 3 etapas — acessível em todas as resoluções preservando 100% dos dados */}
            <nav
              aria-label="Etapas do orçamento"
              data-testid="stepper-orcamento-mobile"
              className="grid grid-cols-3 gap-1.5 sm:gap-2"
            >
              {[
                {
                  n: 1 as const,
                  labelCurto: '1. Itens',
                  labelCompleto: '1. Procedimentos',
                  meta: `${itens.length}`,
                },
                {
                  n: 2 as const,
                  labelCurto: '2. Pagamento',
                  labelCompleto: '2. Condições de pagamento',
                  meta: ocultarValorTotal ? 'Indep.' : `${propostasV3.length}`,
                },
                {
                  n: 3 as const,
                  labelCurto: '3. Revisão',
                  labelCompleto: '3. Revisão e salvar',
                  meta: null,
                },
              ].map((st) => {
                const ativo = etapaCriacaoMobile === st.n;
                const concluida = etapaCriacaoMobile > st.n;
                return (
                  <button
                    key={st.n}
                    type="button"
                    data-testid={`etapa-orcamento-${st.n}`}
                    aria-current={ativo ? 'step' : undefined}
                    onClick={() => setEtapaCriacaoMobile(st.n)}
                    className={`h-9 sm:h-10 min-h-0 rounded-xl px-2 sm:px-3 text-[11px] sm:text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 min-w-0 ${
                      ativo
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : concluida
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/15'
                          : 'bg-muted/35 text-muted-foreground border-border/70 hover:bg-muted/60 hover:text-foreground'
                    }`}
                  >
                    {concluida && <Check className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />}
                    <span className="sm:hidden truncate">{st.labelCurto}</span>
                    <span className="hidden sm:inline truncate">{st.labelCompleto}</span>
                    {st.meta !== null && (
                      <span
                        className={`hidden md:inline-flex items-center justify-center rounded-full px-1.5 py-0.2 text-[10px] font-bold shrink-0 ${
                          ativo
                            ? 'bg-primary-foreground/20 text-primary-foreground'
                            : 'bg-background/80 text-foreground border border-border/60'
                        }`}
                      >
                        {st.meta}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Área ÚNICA de rolagem vertical (sem rolagem horizontal) com coluna lateral de resumo em telas xl+ */}
          <div
            data-testid="conteudo-scroll-drawer-orcamento"
            className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3.5 sm:px-6 py-4"
          >
            <div className="mx-auto w-full max-w-[1360px] xl:grid xl:grid-cols-12 xl:gap-6 xl:items-start">
              {/* Coluna principal da etapa ativa */}
              <div className="xl:col-span-8 min-w-0 space-y-4">
                {isOrcamentoInteligenteEnabled() && statusEdicao !== 'aprovado' && etapaCriacaoMobile !== 3 && (
                  <div className="space-y-3">
                    {/* Seletor claro: Criar manualmente vs Criar por texto ou áudio */}
                    <div
                      data-testid="seletor-modo-criacao-orcamento"
                      className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-muted/30 p-1"
                    >
                      <button
                        type="button"
                        data-testid="modo-criacao-manual"
                        onClick={() => {
                          setModoCriacaoModal('manual');
                          setPendenteSubstituirInteligente(null);
                        }}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-2.5 text-xs font-semibold transition-all min-h-[38px] ${
                          modoCriacaoModal === 'manual'
                            ? 'bg-background text-foreground shadow-sm border border-border/70'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Criar manualmente</span>
                      </button>
                      <button
                        type="button"
                        data-testid="modo-criacao-inteligente"
                        onClick={() => setModoCriacaoModal('inteligente')}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-2.5 text-xs font-semibold transition-all min-h-[38px] ${
                          modoCriacaoModal === 'inteligente'
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Preenchimento inteligente</span>
                      </button>
                    </div>

                    {pendenteSubstituirInteligente && (
                      <div
                        data-testid="confirmacao-substituir-propostas"
                        className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 space-y-2 text-xs text-amber-900 dark:text-amber-200"
                      >
                        <p className="font-semibold">
                          Você já possui {propostasV3.length} proposta(s) configurada(s) neste orçamento. Deseja substituir pelas {pendenteSubstituirInteligente.propostas.length} nova(s) proposta(s) interpretada(s)?
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            data-testid="btn-confirmar-substituir-propostas"
                            onClick={() => {
                              aplicarResultadoInteligenteNoFormulario(pendenteSubstituirInteligente);
                              setModoCriacaoModal('manual');
                            }}
                            className="h-8 min-h-0 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                          >
                            Sim, substituir propostas
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setPendenteSubstituirInteligente(null)}
                            className="h-8 min-h-0 text-xs"
                          >
                            Cancelar e manter atuais
                          </Button>
                        </div>
                      </div>
                    )}

                    {modoCriacaoModal === 'inteligente' && (
                      <OrcamentoInteligentePanel
                        valorAtualOrcamentoCentavos={totalCentavos}
                        descontoAtualCentavos={descontoCentavos}
                        itensAtuais={itens}
                        propostasAtuais={propostasV3}
                        propostaAtivaId={propostaPadraoIdV3}
                        procedimentosCatalogo={procedimentosAtivos}
                        somenteLeitura={statusEdicao === 'aprovado'}
                        resolverContaPadrao={(meio) => {
                          if (meio === 'parceria' || !obterResolucaoPadraoParaMeio) {
                            return { id: null, nome: null };
                          }
                          const resV4 = obterResolucaoPadraoParaMeio(meio);
                          const conta = (contasFinanceirasV4Ativas || []).find(
                            (c) => c.id === resV4?.contaRecebimentoId && c.ativa
                          );
                          return conta ? { id: conta.id, nome: conta.nome } : { id: null, nome: null };
                        }}
                        onAplicarConfiguracao={(res: ResultadoInterpretacaoInteligente) => {
                          if (!res.validoParaAplicar || res.propostas.length === 0) return;
                          const jaTemPropostasConfiguradas =
                            res.modoAplicado !== 'alterar' &&
                            Boolean(editingId) &&
                            propostasV3.length > 0 &&
                            totalCentavos > 0;

                          if (jaTemPropostasConfiguradas) {
                            setPendenteSubstituirInteligente(res);
                            return;
                          }

                          aplicarResultadoInteligenteNoFormulario(res);
                        }}
                        onEditarManualmente={() => {
                          setModoCriacaoModal('manual');
                          setEtapaCriacaoMobile(1);
                          comboboxProcedimentoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                      />
                    )}
                  </div>
                )}

                {/* ETAPA 1: Procedimentos, quantidades, valores, bônus, subtotal e desconto */}
                {etapaCriacaoMobile === 1 && (
                  <div className="space-y-4 min-w-0" data-testid="secao-etapa-1-procedimentos">
                    {/* Título do orçamento */}
                    <div className="space-y-1.5">
                      <Label htmlFor="orcamento-titulo-input" className="text-xs sm:text-sm font-semibold">
                        Título do orçamento
                      </Label>
                      <Input
                        id="orcamento-titulo-input"
                        data-testid="orcamento-titulo-input"
                        value={titulo}
                        onChange={(e) => setTitulo(e.target.value)}
                        maxLength={120}
                        placeholder="Ex.: Plano de Tratamento Estético"
                        className="h-10 text-sm"
                      />
                    </div>

                    {/* Busca de procedimentos pré-cadastrados + Adição manual */}
                    <div className="space-y-2 relative min-w-0" ref={comboboxProcedimentoRef}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="text-xs sm:text-sm font-semibold">Adicionar procedimento</Label>
                        <span className="text-[11px] text-muted-foreground font-normal">
                          {procedimentosAtivos.length} pré-cadastrado{procedimentosAtivos.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                        <div className="relative flex-1 min-w-0">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                          <Input
                            ref={inputBuscaProcedimentoRef}
                            placeholder="Buscar procedimento cadastrado (ex: lentes, clareamento, canal)..."
                            value={buscaProcedimento}
                            onChange={(e) => {
                              setBuscaProcedimento(e.target.value);
                              setOpenBuscaProcedimento(true);
                              setSelectedProcedimentoIndex(0);
                            }}
                            onFocus={() => {
                              setOpenBuscaProcedimento(true);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                setOpenBuscaProcedimento(true);
                                setSelectedProcedimentoIndex((prev) =>
                                  Math.min(prev + 1, Math.max(0, procedimentosFiltrados.length - 1))
                                );
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                setSelectedProcedimentoIndex((prev) => Math.max(0, prev - 1));
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                if (procedimentosFiltrados.length > 0) {
                                  const idx = Math.min(
                                    selectedProcedimentoIndex,
                                    procedimentosFiltrados.length - 1
                                  );
                                  const p = procedimentosFiltrados[idx] || procedimentosFiltrados[0];
                                  if (p) {
                                    addProcedimento(p.id);
                                    setBuscaProcedimento('');
                                    setOpenBuscaProcedimento(false);
                                    toast.success(`Procedimento "${p.nome}" adicionado!`);
                                  }
                                } else if (buscaProcedimento.trim()) {
                                  setItens((prev) => [
                                    ...prev,
                                    { nome: buscaProcedimento.trim(), quantidade: 1, valor: 0 },
                                  ]);
                                  const nomeAdicionado = buscaProcedimento.trim();
                                  setBuscaProcedimento('');
                                  setOpenBuscaProcedimento(false);
                                  toast.success(`"${nomeAdicionado}" adicionado como item manual!`);
                                }
                              } else if (e.key === 'Escape') {
                                setOpenBuscaProcedimento(false);
                              }
                            }}
                            className="pl-9 pr-16 h-10 text-sm bg-background border-input focus-visible:ring-1 focus-visible:ring-primary"
                          />

                          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                            {buscaProcedimento && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 min-h-0 p-0 text-muted-foreground hover:text-foreground"
                                onClick={() => {
                                  setBuscaProcedimento('');
                                  setSelectedProcedimentoIndex(0);
                                  inputBuscaProcedimentoRef.current?.focus();
                                }}
                                title="Limpar busca"
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 min-h-0 p-0 text-muted-foreground hover:text-foreground"
                              onClick={() => {
                                setOpenBuscaProcedimento((prev) => !prev);
                                inputBuscaProcedimentoRef.current?.focus();
                              }}
                              title={openBuscaProcedimento ? 'Fechar lista' : 'Abrir lista'}
                            >
                              <ChevronsUpDown className="h-4 w-4 opacity-70" />
                            </Button>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="outline"
                          data-testid="btn-adicionar-item-manual"
                          className="h-10 shrink-0 gap-1.5 font-semibold"
                          onClick={addItemManual}
                        >
                          <Plus className="h-4 w-4" />
                          <span>Adicionar manual</span>
                        </Button>
                      </div>

                      {/* Dropdown de catálogo de procedimentos */}
                      {openBuscaProcedimento && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-popover rounded-xl border border-border shadow-2xl overflow-hidden animate-in fade-in-0 zoom-in-95">
                          <div className="px-3 py-1.5 border-b border-border bg-muted/40 flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>
                              {procedimentosFiltrados.length === 1
                                ? '1 procedimento encontrado'
                                : `${procedimentosFiltrados.length} procedimentos encontrados`}
                            </span>
                            <span className="text-[10px] text-primary hidden sm:inline">
                              ↑↓ navega • Enter seleciona • Esc fecha
                            </span>
                          </div>

                          <div
                            className="max-h-60 sm:max-h-72 overflow-y-auto divide-y divide-border/40 overscroll-contain"
                            tabIndex={-1}
                          >
                            {procedimentosFiltrados.length === 0 ? (
                              <div className="p-4 text-center space-y-2">
                                <p className="text-xs text-muted-foreground">
                                  Nenhum procedimento encontrado para{' '}
                                  <strong className="text-foreground">"{buscaProcedimento}"</strong>.
                                </p>
                                {buscaProcedimento.trim() && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="text-xs gap-1.5 border-dashed"
                                    onClick={() => {
                                      setItens((prev) => [
                                        ...prev,
                                        { nome: buscaProcedimento.trim(), quantidade: 1, valor: 0 },
                                      ]);
                                      const nome = buscaProcedimento.trim();
                                      setBuscaProcedimento('');
                                      setOpenBuscaProcedimento(false);
                                      toast.success(`"${nome}" adicionado como item manual!`);
                                    }}
                                  >
                                    <Plus className="h-3.5 w-3.5" /> Adicionar "{buscaProcedimento.trim()}" como item manual
                                  </Button>
                                )}
                              </div>
                            ) : (
                              procedimentosFiltrados.map((p, index) => {
                                const isSelected = index === selectedProcedimentoIndex;
                                return (
                                  <button
                                    key={p.id}
                                    ref={(el) => {
                                      itemRefs.current[index] = el;
                                    }}
                                    type="button"
                                    onMouseEnter={() => setSelectedProcedimentoIndex(index)}
                                    onClick={() => {
                                      addProcedimento(p.id);
                                      setBuscaProcedimento('');
                                      setOpenBuscaProcedimento(false);
                                      toast.success(`Procedimento "${p.nome}" adicionado!`);
                                    }}
                                    className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-center justify-between gap-3 group focus:outline-none ${
                                      isSelected
                                        ? 'bg-accent/90 text-accent-foreground'
                                        : 'hover:bg-accent/60'
                                    }`}
                                  >
                                    <div className="flex-1 min-w-0">
                                      <div
                                        className={`text-xs sm:text-sm font-medium truncate ${
                                          isSelected ? 'text-primary' : 'text-foreground'
                                        }`}
                                      >
                                        {p.nome}
                                      </div>
                                      <div className="flex items-center gap-2 mt-0.5">
                                        {p.categoria && (
                                          <span className="text-[10px] text-muted-foreground capitalize bg-muted/80 px-1.5 py-0.2 rounded border border-border/50">
                                            {p.categoria}
                                          </span>
                                        )}
                                        {p.duracaoMinutos && (
                                          <span className="text-[10px] text-muted-foreground">
                                            ⏱ {p.duracaoMinutos} min
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <span className="text-xs sm:text-sm font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                                        {formatMoney(p.preco)}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Lista de procedimentos adicionados — estrutura proporcional sem cortes */}
                    <div className="space-y-2 min-w-0" data-testid="lista-itens-orcamento">
                      {itens.length > 0 && (
                        <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_104px_148px_auto] lg:gap-3 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          <span>Procedimento</span>
                          <span className="text-center">Qtd</span>
                          <span className="text-right">Valor unitário</span>
                          <span className="text-right pr-1 min-w-[116px]">Ações</span>
                        </div>
                      )}

                      {itens.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 p-5 text-center space-y-2">
                          <p className="text-xs sm:text-sm text-muted-foreground">
                            Nenhum procedimento adicionado ainda. Busque no catálogo acima ou adicione um item manual.
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={addItemManual}
                            className="gap-1.5"
                          >
                            <Plus className="h-3.5 w-3.5" /> Adicionar primeiro procedimento
                          </Button>
                        </div>
                      ) : (
                        itens.map((i, idx) => (
                          <OrcamentoItemRow
                            key={idx}
                            item={i}
                            index={idx}
                            onChangeNome={(nome) =>
                              setItens((prev) =>
                                prev.map((x, k) => (k === idx ? { ...x, nome } : x))
                              )
                            }
                            onChangeQuantidade={(quantidade) =>
                              setItens((prev) =>
                                prev.map((x, k) => (k === idx ? { ...x, quantidade } : x))
                              )
                            }
                            onChangeValorReais={(valor) =>
                              setItens((prev) =>
                                prev.map((x, k) => (k === idx ? { ...x, valor } : x))
                              )
                            }
                            onToggleBonus={() =>
                              setItens((prev) =>
                                prev.map((x, k) =>
                                  k === idx
                                    ? x.bonus
                                      ? { ...x, bonus: false }
                                      : { ...x, bonus: true, valor: 0 }
                                    : x
                                )
                              )
                            }
                            onRemove={() =>
                              setItens((prev) => prev.filter((_, k) => k !== idx))
                            }
                          />
                        ))
                      )}
                    </div>

                    {/* Bloco de valores: Subtotal, Desconto (R$/%) e Valor Final editável */}
                    <div className="bg-muted/25 p-3.5 sm:p-4 rounded-xl border border-border space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50">
                        <span className="text-xs font-semibold text-muted-foreground">
                          Subtotal ({itens.length} {itens.length === 1 ? 'procedimento' : 'procedimentos'})
                        </span>
                        <span
                          data-testid="orcamento-subtotal-etapa1"
                          className="text-sm font-bold text-foreground tabular-nums"
                        >
                          {formatMoney(subtotal)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs text-muted-foreground">Desconto (R$ / %)</Label>
                            {desconto > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDesconto(0);
                                  setInputValorFinal(String(subtotal));
                                }}
                                className="min-h-0 text-[11px] text-muted-foreground hover:text-destructive underline"
                              >
                                Zerar
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-12 gap-1.5">
                            <CampoMoedaBRL
                              valueCentavos={descontoCentavos}
                              maxCentavos={subtotalCentavos}
                              onChangeCentavos={handleDescontoCentavosChange}
                              wrapperClassName="col-span-7 min-w-0"
                              className="h-10 text-sm font-medium focus-visible:ring-primary"
                              data-testid="orcamento-desconto-reais"
                            />
                            <CampoPercentualBR
                              valuePercentual={calcularPercentualPorValorCentavos(descontoCentavos, subtotalCentavos)}
                              maxPercentual={100}
                              disabled={subtotalCentavos <= 0}
                              onChangePercentual={(perc) => {
                                const descCent = calcularValorCentavosPorPercentual(subtotalCentavos, perc);
                                handleDescontoCentavosChange(descCent);
                              }}
                              wrapperClassName="col-span-5 min-w-0"
                              className="h-10 text-sm font-medium focus-visible:ring-primary"
                              data-testid="orcamento-desconto-percentual"
                            />
                          </div>
                        </div>

                        <div className="space-y-1 min-w-0">
                          <Label className="text-xs font-semibold text-foreground">Valor final</Label>
                          <CampoMoedaBRL
                            valueCentavos={totalCentavos}
                            maxCentavos={subtotalCentavos > 0 ? subtotalCentavos : undefined}
                            onChangeCentavos={handleValorFinalCentavosChange}
                            wrapperClassName="w-full min-w-0"
                            className="h-10 text-sm font-bold text-foreground"
                            data-testid="orcamento-valor-final"
                          />
                        </div>
                      </div>

                      {subtotal > 0 && (
                        <div className="pt-2 border-t border-border/40 flex flex-wrap items-center gap-1.5">
                          {[5, 10, 15].map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => aplicarDescontoPercentual(p)}
                              className="h-7 min-h-0 px-2.5 rounded-full border border-border bg-background hover:border-primary/50 text-[11px] font-medium text-foreground transition-colors"
                            >
                              -{p}%
                            </button>
                          ))}
                          {subtotal >= 200 && subtotal % 100 !== 0 && (
                            <button
                              type="button"
                              onClick={() => arredondarValorFinalPara(100)}
                              className="h-7 min-h-0 px-2.5 rounded-full border border-border bg-background hover:border-primary/50 text-[11px] font-medium text-foreground transition-colors"
                            >
                              Arredondar p/ {formatMoney(Math.floor(subtotal / 100) * 100)}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Opção compacta para propostas com alternativas do mesmo protocolo */}
                    <CompactToggleRow
                      id="toggleOcultarTotal"
                      testId="toggle-ocultar-valor-total"
                      infoTestId="info-ocultar-valor-total"
                      title="Ocultar valor total"
                      checked={ocultarValorTotal}
                      onCheckedChange={setOcultarValorTotal}
                      infoText="Ative quando a proposta apresentar alternativas de um mesmo tratamento (ex.: clareamento ou resina vs. porcelana). O subtotal e o total cumulativo não são somados no PDF nem no link do paciente, exibindo cada opção individualmente."
                    />
                    {ocultarValorTotal && (
                      <p className="text-[11px] text-primary font-medium px-1">
                        Modo de opções alternativas de tratamento ativo: cada item será exibido individualmente.
                      </p>
                    )}
                  </div>
                )}

                {/* ETAPA 2: Condições de pagamento, entradas, parcelamentos e múltiplas propostas */}
                {etapaCriacaoMobile === 2 && (
                  <div
                    data-testid="secao-etapa-2-pagamento"
                    className="rounded-xl border border-border bg-muted/15 p-3 sm:p-4 space-y-3 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs sm:text-sm font-bold flex items-center gap-1.5 text-foreground">
                        <Wallet className="h-4 w-4 text-primary" />
                        Condições de pagamento
                      </Label>
                      {!ocultarValorTotal && (
                        <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                          Base do orçamento: <strong className="text-foreground">{formatarCentavos(totalCentavos)}</strong>
                        </span>
                      )}
                    </div>

                    {ocultarValorTotal ? (
                      <div className="p-3.5 rounded-lg bg-primary/5 border border-primary/20 text-xs text-muted-foreground space-y-1.5">
                        <p>
                          Modo de <strong>opções alternativas de tratamento</strong> ativo: cada procedimento será exibido individualmente ao paciente sem soma cumulativa.
                        </p>
                        <button
                          type="button"
                          onClick={() => setEtapaCriacaoMobile(1)}
                          className="min-h-0 text-primary font-semibold hover:underline"
                        >
                          Voltar à etapa 1 para alterar esta opção
                        </button>
                      </div>
                    ) : (
                      <EditorPropostasComerciais
                        valorBaseCentavos={totalCentavos}
                        propostas={propostasV3}
                        propostaPadraoId={propostaPadraoIdV3}
                        propostaAprovadaId={propostaAprovadaIdV3}
                        somenteLeitura={statusEdicao === 'aprovado'}
                        onChange={({ propostas, propostaPadraoId }) => {
                          setPropostasV3(propostas);
                          setPropostaPadraoIdV3(propostaPadraoId);
                          setCondicoesNegociacao(
                            propostas.map((p) => converterPropostaV3ParaCondicaoCompativel(p) as CondicaoPagamento)
                          );
                          setCondicaoAtivaId(propostaPadraoId || '');
                        }}
                        onGerarTrioSugerido={() => {
                          const trio = gerarTrioPropostasSugeridas(total);
                          const v3 = trio.map(
                            (c) => c.propostaV3 || converterCondicaoLegadaParaPropostaV3(c, totalCentavos)
                          );
                          setPropostasV3(v3);
                          setPropostaPadraoIdV3(v3.find((p) => p.padrao)?.id || v3[0]?.id || null);
                          setCondicoesNegociacao(trio);
                          toast.success('3 propostas comerciais geradas com valores exatos!');
                        }}
                      />
                    )}
                  </div>
                )}

                {/* ETAPA 3: Revisão completa, prévia estruturada, parceiro e observações */}
                {etapaCriacaoMobile === 3 && (
                  <div
                    data-testid="secao-etapa-3-revisao"
                    className="space-y-4 min-w-0"
                  >
                    {/* Banner de validação final */}
                    {(() => {
                      const validacaoResumo = validarOrcamentoCompletoV3({
                        itens,
                        descontoGeralCentavos: descontoCentavos,
                        ocultarValorTotal,
                        propostas: propostasV3,
                        exigirConfirmacaoDescontoElevado: true,
                      });
                      const propDestaque =
                        propostasV3.find((p) => p.id === (propostaAprovadaIdV3 || propostaPadraoIdV3)) || propostasV3[0];
                      const resumoDestaque = propDestaque ? gerarResumoFinanceiroContratual(propDestaque) : null;
                      const tudoValido = validacaoResumo.valido;
                      return (
                        <div
                          className={`rounded-xl border p-3.5 sm:p-4 space-y-3 ${
                            tudoValido
                              ? 'border-emerald-500/35 bg-emerald-500/5'
                              : 'border-rose-500/50 bg-rose-500/5'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs sm:text-sm font-bold flex items-center gap-1.5 text-foreground">
                              {tudoValido ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                              ) : (
                                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                              )}
                              Revisão e validação do orçamento
                            </span>
                            <Badge
                              variant={tudoValido ? 'default' : 'destructive'}
                              className={tudoValido ? 'bg-emerald-600 text-white text-[10px]' : 'text-[10px]'}
                            >
                              {tudoValido ? 'Pronto para salvar' : 'Bloqueado: corrija as divergências'}
                            </Badge>
                          </div>

                          {!ocultarValorTotal && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                              <div className="p-2.5 rounded-lg bg-background/85 border border-border/70">
                                <span className="text-[10px] text-muted-foreground block">Procedimentos</span>
                                <strong className="text-foreground tabular-nums">{itens.length} item(ns)</strong>
                              </div>
                              <div className="p-2.5 rounded-lg bg-background/85 border border-border/70">
                                <span className="text-[10px] text-muted-foreground block">Valor final</span>
                                <strong className="text-primary tabular-nums">{formatarCentavos(totalCentavos)}</strong>
                              </div>
                              <div className="p-2.5 rounded-lg bg-background/85 border border-border/70">
                                <span className="text-[10px] text-muted-foreground block">Propostas</span>
                                <strong className="text-foreground tabular-nums">{propostasV3.length} opção(ões)</strong>
                              </div>
                              <div className="p-2.5 rounded-lg bg-background/85 border border-border/70">
                                <span className="text-[10px] text-muted-foreground block">Saldo à clínica</span>
                                <strong className="text-foreground tabular-nums">
                                  {resumoDestaque
                                    ? formatarCentavos(resumoDestaque.saldoDiretoClinicaCentavos)
                                    : formatarCentavos(totalCentavos)}
                                </strong>
                              </div>
                            </div>
                          )}

                          {!tudoValido && (
                            <div className="text-xs text-rose-700 dark:text-rose-300 space-y-1 font-medium">
                              {validacaoResumo.erros.map((e, i) => (
                                <div key={'ve' + i}>• {e}</div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Prévia estruturada dos procedimentos selecionados */}
                    <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold text-foreground truncate">
                            {titulo || 'Plano de tratamento'}
                          </h4>
                          <p className="text-[11px] text-muted-foreground">
                            {itens.length} procedimento{itens.length === 1 ? '' : 's'} selecionado{itens.length === 1 ? '' : 's'}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEtapaCriacaoMobile(1)}
                          className="h-8 min-h-0 px-2.5 text-xs text-primary shrink-0"
                        >
                          <Pencil className="h-3.5 w-3.5 mr-1" /> Editar itens
                        </Button>
                      </div>

                      {itens.length === 0 ? (
                        <p className="text-xs text-muted-foreground">Nenhum procedimento informado.</p>
                      ) : (
                        <div className="divide-y divide-border/50">
                          {itens.map((it, idx) => {
                            const qtd = Math.max(1, Number(it.quantidade) || 1);
                            const totalIt = it.bonus ? 0 : (Number(it.valor) || 0) * qtd;
                            return (
                              <div key={idx} className="py-2 flex items-start justify-between gap-3 text-xs sm:text-sm">
                                <div className="min-w-0 flex-1">
                                  <p className="font-medium text-foreground break-words leading-snug">
                                    {it.nome || `Procedimento ${idx + 1}`}
                                  </p>
                                  <p className="text-[11px] text-muted-foreground tabular-nums">
                                    {qtd}× {it.bonus ? 'Bônus (cortesia)' : formatMoney(it.valor)}
                                  </p>
                                </div>
                                <div className="shrink-0 text-right font-semibold tabular-nums">
                                  {it.bonus ? (
                                    <Badge
                                      variant="secondary"
                                      className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px]"
                                    >
                                      Bônus
                                    </Badge>
                                  ) : (
                                    <span className="text-foreground">{formatMoney(totalIt)}</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {!ocultarValorTotal && (
                        <div className="pt-2.5 border-t border-border/70 space-y-1 text-xs">
                          <div className="flex justify-between text-muted-foreground">
                            <span>Subtotal</span>
                            <span className="tabular-nums font-medium text-foreground">{formatMoney(subtotal)}</span>
                          </div>
                          {desconto > 0 && (
                            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                              <span>Desconto aplicado</span>
                              <span className="tabular-nums font-medium">-{formatMoney(desconto)}</span>
                            </div>
                          )}
                          <div className="flex justify-between text-sm font-bold text-foreground pt-1">
                            <span>Valor final</span>
                            <span className="tabular-nums text-primary">{formatMoney(total)}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Prévia das condições de pagamento */}
                    {!ocultarValorTotal && (
                      <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
                          <h4 className="text-xs sm:text-sm font-bold text-foreground">
                            Condições de pagamento ({propostasV3.length})
                          </h4>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEtapaCriacaoMobile(2)}
                            className="h-8 min-h-0 px-2.5 text-xs text-primary shrink-0"
                          >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Editar pagamento
                          </Button>
                        </div>
                        {propostasV3.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Nenhuma condição de pagamento configurada.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {propostasV3.map((p, idx) => (
                              <div
                                key={p.id}
                                className="rounded-lg border border-border/70 bg-muted/20 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-foreground">
                                    {p.titulo || `Opção ${idx + 1}`}
                                  </span>
                                  {p.id === propostaPadraoIdV3 && (
                                    <Badge variant="secondary" className="ml-1.5 text-[10px]">
                                      Padrão
                                    </Badge>
                                  )}
                                  <p className="text-[11px] text-muted-foreground mt-0.5 break-words">
                                    {converterPropostaV3ParaCondicaoCompativel(p).descricao || 'Configurada'}
                                  </p>
                                </div>
                                <strong className="text-foreground tabular-nums shrink-0">
                                  {formatarCentavos(p.valorFinalCentavos)}
                                </strong>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Parceiro e repasse */}
                    <div className="space-y-2.5">
                      <CompactToggleRow
                        id="toggleParceriaOrcamento"
                        testId="toggle-parceria-orcamento"
                        title="Procedimento com parceiro"
                        checked={parceriaAtiva}
                        onCheckedChange={setParceriaAtiva}
                        infoText="Ative quando o tratamento envolver profissional ou clínica parceira com controle de repasse."
                      />

                      {parceriaAtiva && (
                        <div className="rounded-xl border border-border bg-card/60 p-3 space-y-3">
                          {!novoParceiro ? (
                            <div className="space-y-1.5">
                              <Label>Parceiro</Label>
                              <Select value={parceiroId} onValueChange={handleSelecionarParceiro}>
                                <SelectTrigger><SelectValue placeholder="Selecione o parceiro" /></SelectTrigger>
                                <SelectContent>
                                  {parceiros.filter((p) => p.ativo).map((p) => (
                                    <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button type="button" variant="ghost" size="sm" onClick={() => setNovoParceiro(true)}>
                                <Plus className="h-4 w-4 mr-1" /> Cadastrar novo parceiro
                              </Button>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <Label>Nome do novo parceiro</Label>
                              <Input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Dr. João" />
                              <div className="flex gap-2">
                                <Button type="button" size="sm" onClick={criarParceiroRapido}>Salvar parceiro</Button>
                                <Button type="button" size="sm" variant="outline" onClick={() => setNovoParceiro(false)}>Cancelar</Button>
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                              <Label>Tipo de repasse</Label>
                              <Select value={tipoRepasse} onValueChange={(v) => setTipoRepasse(v as TipoRepasse)}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="percentual">Percentual (%)</SelectItem>
                                  <SelectItem value="fixo">Valor fixo (R$)</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-1.5">
                              <Label>{tipoRepasse === 'percentual' ? 'Percentual (%)' : 'Valor (R$)'}</Label>
                              {tipoRepasse === 'percentual' ? (
                                <CampoPercentualBR
                                  valuePercentual={valorRepasse || 0}
                                  onChangePercentual={setValorRepasse}
                                />
                              ) : (
                                <CampoMoedaBRL
                                  valueReais={valorRepasse || 0}
                                  vazioQuandoZero={true}
                                  onChangeReais={setValorRepasse}
                                />
                              )}
                            </div>
                          </div>

                          <p className="text-xs text-muted-foreground">
                            Repasse estimado ao parceiro: <span className="font-medium text-foreground">{formatMoney(repasseCalculado)}</span>
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Observações */}
                    <div className="space-y-1.5">
                      <Label htmlFor="orcamento-observacoes-textarea">Observações</Label>
                      <Textarea
                        id="orcamento-observacoes-textarea"
                        value={observacoes}
                        onChange={(e) => setObservacoes(e.target.value)}
                        maxLength={1000}
                        rows={3}
                        placeholder="Observações opcionais sobre validade, cuidados ou combinados comerciais..."
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Coluna lateral fixa de resumo financeiro em telas grandes (xl+) */}
              <div className="hidden xl:block xl:col-span-4 xl:sticky xl:top-0 min-w-0">
                <OrcamentoResumoFinanceiroCard
                  itens={itens}
                  subtotalCentavos={subtotalCentavos}
                  descontoCentavos={descontoCentavos}
                  totalCentavos={totalCentavos}
                  ocultarValorTotal={ocultarValorTotal}
                  propostas={propostasV3}
                  propostaDestaqueId={propostaAprovadaIdV3 || propostaPadraoIdV3}
                  etapaAtual={etapaCriacaoMobile}
                  onIrParaEtapa={(et) => setEtapaCriacaoMobile(et)}
                />
              </div>
            </div>
          </div>

          {/* Resumo financeiro compacto sempre visível acima do rodapé em Mobile/Tablet (< xl) */}
          <OrcamentoResumoCompactoBar
            qtdItens={itens.length}
            subtotalCentavos={subtotalCentavos}
            descontoCentavos={descontoCentavos}
            totalCentavos={totalCentavos}
            ocultarValorTotal={ocultarValorTotal}
          />

          {/* Rodapé fixo unificado: navegação entre etapas + ação principal sempre acessível */}
          <div
            data-testid="rodape-modal-orcamento"
            className="px-3.5 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border/80 bg-card shrink-0 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              {etapaCriacaoMobile > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  data-testid="btn-etapa-anterior-orcamento"
                  onClick={() => setEtapaCriacaoMobile((e) => (e === 3 ? 2 : 1))}
                  className="h-10 min-h-0 px-3 sm:px-4"
                >
                  Voltar
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                  className="h-10 min-h-0 px-3 sm:px-4"
                >
                  Cancelar
                </Button>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 flex-wrap">
              {etapaCriacaoMobile < 3 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSave}
                  className="hidden sm:inline-flex h-10 min-h-0 px-3.5 text-xs font-semibold"
                >
                  Salvar agora
                </Button>
              )}

              {etapaCriacaoMobile === 3 && editingId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSalvarComoNovaProposta}
                  disabled={salvandoNovaProposta}
                  className="hidden sm:inline-flex h-10 min-h-0 border-indigo-400 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 font-semibold gap-1.5 text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  Salvar e Enviar Nova Proposta
                </Button>
              )}

              {etapaCriacaoMobile < 3 ? (
                <Button
                  type="button"
                  data-testid="btn-proxima-etapa-orcamento"
                  onClick={() => setEtapaCriacaoMobile((e) => (e === 1 ? 2 : 3))}
                  className="h-10 min-h-0 px-4 sm:px-5 font-semibold"
                >
                  {etapaCriacaoMobile === 1 ? 'Continuar: Pagamento' : 'Revisar e salvar'}
                </Button>
              ) : (
                <Button
                  type="button"
                  data-testid="btn-salvar-orcamento"
                  disabled={isSavingOrcamento}
                  onClick={handleSave}
                  className="h-10 min-h-0 px-4 sm:px-5 font-semibold"
                >
                  {isSavingOrcamento ? 'Salvando...' : 'Salvar orçamento'}
                </Button>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {contratoModalOpen && (
        <ContratoModal
          isOpen={contratoModalOpen}
          onClose={() => {
            setContratoModalOpen(false);
            void reloadDocumentos?.();
            void reload?.();
          }}
          patient={patient}
          initialOrcamento={contratoOrcamento}
        />
      )}

      {/* Visualizador Dedicado do PDF Bilateral Oficial Assinado (Storage privado) */}
      <Dialog
        open={visualizadorPdfAssinado.isOpen}
        onOpenChange={(open) => {
          if (!open) {
            if (visualizadorPdfAssinado.blob && visualizadorPdfAssinado.pdfUrl?.startsWith('blob:')) {
              URL.revokeObjectURL(visualizadorPdfAssinado.pdfUrl);
            }
            setVisualizadorPdfAssinado({
              isOpen: false,
              pdfUrl: null,
              titulo: '',
              identificador: '',
              loading: false,
              error: null,
              blob: null,
              signedUrl: null,
            });
          }
        }}
      >
        <DialogContent className="max-w-5xl w-[96vw] h-[92vh] max-h-[94vh] flex flex-col p-0 overflow-hidden bg-background border border-border shadow-2xl">
          {/* Header do Visualizador */}
          <div className="p-4 sm:p-5 border-b border-border bg-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 sm:p-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                <ShieldCheck className="h-5 w-5 sm:h-6 sm:w-6" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-bold flex flex-wrap items-center gap-2 text-foreground">
                  <span>{visualizadorPdfAssinado.titulo}</span>
                  <Badge variant="outline" className="text-[10px] sm:text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" /> 100% Assinado Bilateralmente
                  </Badge>
                  <Badge variant="outline" className="text-[10px] sm:text-xs font-medium border-border text-muted-foreground">
                    Padrão A4 Oficial
                  </Badge>
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5 truncate">
                  Paciente: <strong className="text-foreground">{patient?.nome}</strong> • Arquivo definitivo arquivado no Storage
                </p>
              </div>
            </div>

            {/* Ações do Header */}
            <div className="flex items-center gap-2 shrink-0">
              {visualizadorPdfAssinado.pdfUrl && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1.5"
                    onClick={() => {
                      if (visualizadorPdfAssinado.signedUrl) {
                        window.open(visualizadorPdfAssinado.signedUrl, '_blank');
                      } else if (visualizadorPdfAssinado.pdfUrl) {
                        window.open(visualizadorPdfAssinado.pdfUrl, '_blank');
                      }
                    }}
                    title="Abrir PDF em nova aba no navegador"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Nova Aba</span>
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs"
                    onClick={() => {
                      if (visualizadorPdfAssinado.blob) {
                        const url = URL.createObjectURL(visualizadorPdfAssinado.blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `Contrato_Assinado_${visualizadorPdfAssinado.identificador}.pdf`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        URL.revokeObjectURL(url);
                        toast.success('Download do PDF oficial concluído!');
                      } else if (visualizadorPdfAssinado.signedUrl) {
                        window.open(visualizadorPdfAssinado.signedUrl, '_blank');
                      }
                    }}
                    title="Baixar cópia exata do contrato assinado"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Baixar PDF</span>
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Área Central: Iframe do PDF ou Loading ou Erro */}
          <div className="flex-1 min-h-0 bg-slate-900/90 dark:bg-slate-950 p-2 sm:p-4 flex items-center justify-center overflow-hidden">
            {visualizadorPdfAssinado.loading ? (
              <div className="flex flex-col items-center justify-center gap-3 p-8 text-center text-slate-300">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                <p className="text-sm font-medium">Localizando e carregando o PDF oficial bilateral no Storage...</p>
                <p className="text-xs text-slate-400">Recuperando o arquivo com ambas as assinaturas concluídas.</p>
              </div>
            ) : visualizadorPdfAssinado.error ? (
              <div className="max-w-md w-full bg-card p-6 rounded-lg border border-destructive/40 shadow-lg text-center space-y-3">
                <AlertCircle className="h-10 w-10 text-destructive mx-auto" />
                <h3 className="font-bold text-base text-foreground">Arquivo do Contrato Indisponível</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {visualizadorPdfAssinado.error}
                </p>
                <div className="pt-2 flex items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setVisualizadorPdfAssinado((prev) => ({ ...prev, isOpen: false }));
                    }}
                  >
                    Fechar
                  </Button>
                  {visualizadorPdfAssinado.tentarNovamenteFn && (
                    <Button
                      type="button"
                      size="sm"
                      className="bg-primary text-primary-foreground gap-1.5"
                      onClick={visualizadorPdfAssinado.tentarNovamenteFn}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Tentar Novamente
                    </Button>
                  )}
                </div>
              </div>
            ) : visualizadorPdfAssinado.pdfUrl ? (
              <iframe
                src={`${visualizadorPdfAssinado.pdfUrl}#toolbar=1&navpanes=0`}
                title={visualizadorPdfAssinado.titulo}
                className="w-full h-full max-w-[900px] rounded-md border border-slate-700 bg-white shadow-2xl"
              />
            ) : null}
          </div>

          {/* Rodapé Informativo */}
          <div className="px-4 py-2.5 sm:px-5 sm:py-3 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-1.5 text-center sm:text-left">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Contrato digital bilateralmente formalizado com assinaturas da Cirurgiã-Dentista e do Paciente.</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] bg-muted px-2 py-0.5 rounded border border-border">
                Hash SHA-256 Verificado
              </span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {apresentarOrcamento && (
        <ModalApresentarOrcamento
          isOpen={!!apresentarOrcamento}
          onClose={() => setApresentarOrcamento(null)}
          orcamento={apresentarOrcamento}
          patient={patient}
          onSalvarAlteracoes={async (dados) => {
            await saveOrcamento({
              ...dados,
              pacienteId: patient?.id,
              pacienteNome: patient?.nome,
            });
            setApresentarOrcamento(null);
          }}
          onAprovar={async (orcamentoAtualizado, lancarFin, darBaixa, condsPresencial, selIdPresencial) => {
            setDarBaixaImediataAprovacao(darBaixa);
            const ok = await handleConfirmarAprovacao(
              orcamentoAtualizado,
              lancarFin,
              condsPresencial,
              selIdPresencial
            );
            if (ok) {
              setApresentarOrcamento(null);
            }
            return ok;
          }}
          onGerarContrato={(o) => {
            setContratoOrcamento(o);
            setContratoModalOpen(true);
          }}
          onBaixarPdf={(o) => baixarPdf(o)}
          onEnviarWhatsApp={(o) => enviarWhatsApp(o)}
        />
      )}

      {/* Diálogo de Aprovação com Seleção e Flexibilização de Condição para Contrato */}
      {aprovandoOrcamento && (
        <Dialog
          open={!!aprovandoOrcamento}
          onOpenChange={(open) => {
            if (!open && !lancandoFinanceiro) {
              setAprovandoOrcamento(null);
              setErroAprovacaoMsg(null);
            }
          }}
        >
          <DialogContent className="max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Check className="h-5 w-5 text-emerald-600" />
                Aprovação e Definição de Pagamento para Contrato
              </DialogTitle>
              <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2 pt-1">
                <span>Plano: <strong className="text-foreground">{aprovandoOrcamento.titulo}</strong></span>
                <span>•</span>
                <span>Total: <strong className="text-foreground">{formatMoney(aprovandoOrcamento.total)}</strong></span>
                <span>•</span>
                <span className="font-mono text-[11px]">#{aprovandoOrcamento.id ? aprovandoOrcamento.id.slice(0, 8).toUpperCase() : ''}</span>
              </div>
            </DialogHeader>

            {!podeAprovarOrcamentos && (
              <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <p className="font-bold">Permissão administrativa necessária</p>
                  <p className="text-[11px] opacity-90">
                    Seu usuário atual não possui perfil <strong>Administrador</strong> nem a permissão <strong>Aprovar Orçamentos</strong>. Solicite ao titular da clínica a habilitação em <em>Configurações &gt; Equipe</em> ou utilize o link público oficial com o paciente.
                  </p>
                </div>
              </div>
            )}

            {erroAprovacaoMsg && (
              <div
                className="rounded-lg border border-rose-500/60 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
                role="alert"
                data-testid="erro-aprovacao-orcamento"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                <div className="space-y-0.5">
                  <p className="font-bold">Aprovação não concluída — status mantido sem alterações</p>
                  <p className="text-[11px]">{erroAprovacaoMsg}</p>
                  <p className="text-[10.5px] opacity-80">
                    Os dados preenchidos foram preservados. Corrija o motivo acima e tente novamente com segurança.
                  </p>
                </div>
              </div>
            )}

            {(() => {
              const condSel =
                condicaoAprovacaoEmEdicao ||
                condicoesAprovacao.find((c) => c.id === condicaoEscolhidaAprovacaoId) ||
                condicoesAprovacao[0];
              const formasP = condSel?.propostaV3?.formas?.filter((f) => (f.valorCentavos || 0) > 0) || [];
              const ehParceriaTotal =
                (formasP.length > 0 && formasP.every((f) => f.meio === 'parceria')) ||
                String(condSel?.tipo || '').toLowerCase() === 'parceria';
              if (!ehParceriaTotal) return null;
              const valTotalParc = Number(condSel?.valorTotal ?? aprovandoOrcamento.total ?? 0);
              return (
                <div className="rounded-lg border border-blue-500/40 bg-blue-500/10 p-3 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Handshake className="h-4 w-4 text-blue-600 shrink-0" />
                    Compensação 100% por Parceria (Natureza Não Monetária)
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                    <div><span className="opacity-75 block">Total contratado</span><strong>{formatMoney(valTotalParc)}</strong></div>
                    <div><span className="opacity-75 block">Compensado parceria</span><strong>{formatMoney(valTotalParc)}</strong></div>
                    <div><span className="opacity-75 block">Entrada bancária</span><strong>R$ 0,00</strong></div>
                    <div><span className="opacity-75 block">Saldo a receber</span><strong>R$ 0,00</strong></div>
                  </div>
                  <p className="text-[10.5px] opacity-85">
                    Nenhuma conta bancária é exigida e nenhuma movimentação fictícia em caixa será gerada.
                  </p>
                </div>
              );
            })()}

            <div className="space-y-4 py-2">
              {/* Etapa 1: Seleção da Condição Fechada */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Wallet className="h-4 w-4 text-primary" />
                    Qual condição de pagamento foi acordada para o Contrato?
                  </Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const condAtual = condicoesAprovacao.find((c) => c.id === condicaoEscolhidaAprovacaoId) || condicoesAprovacao[0];
                      setCondicaoAprovacaoEmEdicao({ ...condAtual });
                      setFlexibilizandoAprovacao(!flexibilizandoAprovacao);
                    }}
                    className="h-7 text-xs gap-1 border-primary/40 text-primary hover:bg-primary/10 font-medium"
                  >
                    <Pencil className="h-3 w-3" />
                    {flexibilizandoAprovacao ? 'Fechar Ajustes' : 'Flexibilizar / Alterar Condição'}
                  </Button>
                </div>

                {condicoesAprovacao.length > 1 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {condicoesAprovacao.map((c, idx) => {
                      const isSel = c.id === condicaoEscolhidaAprovacaoId;
                      return (
                        <div
                          key={c.id || idx}
                          onClick={() => {
                            setCondicaoEscolhidaAprovacaoId(c.id);
                            const hoje = formatIsoDate(new Date());
                            const em30 = formatIsoDate(somarMesesSeguro(new Date(), 1));
                            const atualizada: CondicaoPagamento = {
                              ...c,
                              dataEntrada: c.dataEntrada || hoje,
                              situacaoEntrada: c.situacaoEntrada || 'Quitada',
                              dataPrimeiroVencimento: c.dataPrimeiroVencimento || em30,
                              situacaoSaldo: c.situacaoSaldo || (c.tipo === 'cartao' ? 'Autorizado' : 'A vencer'),
                            };
                            atualizada.descricao = c.descricao || calcularDescricaoCondicao(atualizada, aprovandoOrcamento.total);
                            setCondicaoAprovacaoEmEdicao(atualizada);
                          }}
                          className={`p-3 rounded-xl border text-xs cursor-pointer transition-all flex flex-col justify-between gap-2 ${isSel
                            ? 'border-emerald-500 bg-emerald-500/10 dark:bg-emerald-950/20 shadow-xs ring-2 ring-emerald-500/20'
                            : 'border-border/80 bg-card hover:border-primary/40'
                            }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${isSel ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground'
                                  }`}
                              >
                                Opção {idx + 1}
                              </span>
                              {isSel && (
                                <Badge className="bg-emerald-600 text-white text-[9px] px-1.5 py-0 h-4">
                                  ✓ Escolhida
                                </Badge>
                              )}
                            </div>
                            <h5 className="font-bold text-foreground text-xs leading-snug">{c.titulo}</h5>
                            <p className="text-[11px] text-muted-foreground line-clamp-3 leading-tight">{c.descricao}</p>
                          </div>

                          <div className="pt-1.5 border-t border-border/50 text-[10px] text-right font-semibold text-emerald-600">
                            {formatMoney(c.valorTotal || aprovandoOrcamento.total)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-card border border-border flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-foreground block">
                        {condicoesAprovacao[0]?.titulo || 'Condição Única'}
                      </span>
                      <p className="text-[11px] text-muted-foreground">
                        {condicoesAprovacao[0]?.descricao || aprovandoOrcamento.formasPagamento || 'A combinar'}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-emerald-600 border-emerald-500/40 text-[10px]">
                      Padrão
                    </Badge>
                  </div>
                )}

                {/* Banner Informativo de Descarte Automático das Opções não Escolhidas */}
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold">Condição Selecionada para o Fechamento</p>
                    <p className="text-[11px] text-muted-foreground dark:text-emerald-400/90 leading-relaxed">
                      Ao aprovar, <strong>apenas a opção escolhida será mantida</strong> no orçamento e no contrato. As outras propostas saem automaticamente.
                    </p>
                  </div>
                </div>
              </div>

              {/* Painel de Flexibilização / Alteração da Condição */}
              {flexibilizandoAprovacao && condicaoAprovacaoEmEdicao && (
                <div className="p-3.5 rounded-xl bg-muted/40 border border-primary/30 space-y-3 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      Personalizar e Flexibilizar Condição para o Fechamento
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      Ajuste valores de entrada, parcelas, prazos ou texto antes de fechar
                    </span>
                  </div>

                  {/* Templates Rápidos na Aprovação */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-[10px] text-muted-foreground font-semibold">Modelos rápidos:</span>
                    <button
                      type="button"
                      onClick={() => aplicarPresetCondicao('a_vista_10', aprovandoOrcamento.total, setCondicaoAprovacaoEmEdicao)}
                      className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold"
                    >
                      À Vista (10% OFF)
                    </button>
                    <button
                      type="button"
                      onClick={() => aplicarPresetCondicao('entrada_50_30dias', aprovandoOrcamento.total, setCondicaoAprovacaoEmEdicao)}
                      className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold text-emerald-600"
                    >
                      Entrada 50% + Saldo 30 dias
                    </button>
                    <button
                      type="button"
                      onClick={() => aplicarPresetCondicao('entrada_30_6x', aprovandoOrcamento.total, setCondicaoAprovacaoEmEdicao)}
                      className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold"
                    >
                      Entrada 30% + Saldo em 6x
                    </button>
                    <button
                      type="button"
                      onClick={() => aplicarPresetCondicao('cartao_10x', aprovandoOrcamento.total, setCondicaoAprovacaoEmEdicao)}
                      className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold"
                    >
                      Cartão em 10x
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold">Título Comercial:</Label>
                      <Input
                        value={condicaoAprovacaoEmEdicao.titulo || ''}
                        onChange={(e) => setCondicaoAprovacaoEmEdicao((prev) => ({ ...prev, titulo: e.target.value }))}
                        className="h-8 text-xs font-semibold"
                        placeholder="Ex: Opção Acordada em Consulta"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold">Tipo de Pagamento:</Label>
                      <select
                        value={condicaoAprovacaoEmEdicao.tipo || 'personalizado'}
                        onChange={(e) => {
                          const t = e.target.value as any;
                          const upd: Partial<CondicaoPagamento> = { ...condicaoAprovacaoEmEdicao, tipo: t };
                          if (t === 'a_vista') {
                            upd.descontoPercentual = upd.descontoPercentual ?? 10;
                            upd.descontoValor = Number(((aprovandoOrcamento.total * (upd.descontoPercentual || 10)) / 100).toFixed(2));
                            upd.valorTotal = Math.max(0, aprovandoOrcamento.total - (upd.descontoValor || 0));
                          } else if (t === 'cartao') {
                            upd.parcelas = upd.parcelas || 6;
                            upd.valorTotal = aprovandoOrcamento.total;
                            upd.valorParcela = Number((aprovandoOrcamento.total / (upd.parcelas || 6)).toFixed(2));
                            upd.tipoCartao = 'credito';
                          } else if (t === 'entrada_saldo') {
                            upd.valorEntrada = upd.valorEntrada ?? Number((aprovandoOrcamento.total * 0.5).toFixed(2));
                            upd.metodoEntrada = upd.metodoEntrada || 'pix';
                            upd.saldoTipoPrazo = upd.saldoTipoPrazo || 'dias';
                            upd.saldoPrazoDias = upd.saldoPrazoDias || 30;
                            upd.saldoParcelas = upd.saldoParcelas || 1;
                            upd.saldoMetodo = upd.saldoMetodo || 'cartao';
                            const s = Math.max(0, aprovandoOrcamento.total - (upd.valorEntrada || 0));
                            upd.saldoValorParcela = s;
                            upd.valorTotal = aprovandoOrcamento.total;
                          } else if (t === 'pix_parcelado') {
                            upd.parcelas = upd.parcelas || 4;
                            upd.diaVencimento = upd.diaVencimento || 10;
                            upd.valorTotal = aprovandoOrcamento.total;
                            upd.valorParcela = Number((aprovandoOrcamento.total / (upd.parcelas || 4)).toFixed(2));
                          } else if (t === 'financiamento_capim') {
                            upd.parcelas = upd.parcelas || 12;
                            upd.taxaJuros = upd.taxaJuros ?? 1.99;
                            upd.valorEntrada = upd.valorEntrada ?? 0;
                            upd.valorTotal = aprovandoOrcamento.total;
                            const s = Math.max(0, aprovandoOrcamento.total - (upd.valorEntrada || 0));
                            upd.valorFinanciado = s;
                            upd.valorParcela = Number((s / (upd.parcelas || 12)).toFixed(2));
                          }
                          upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                          setCondicaoAprovacaoEmEdicao(upd);
                        }}
                        className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                      >
                        <option value="a_vista">À Vista (PIX / Transferência)</option>
                        <option value="cartao">Cartão de Crédito</option>
                        <option value="entrada_saldo">Entrada + Saldo (em Dias ou Parcelas)</option>
                        <option value="pix_parcelado">PIX Parcelado</option>
                        <option value="boleto">Boleto Bancário</option>
                        <option value="financiamento_capim">Financiamento Capim</option>
                        <option value="personalizado">Personalizado</option>
                      </select>
                    </div>
                  </div>

                  {/* Ajuste Direto do Valor Total da Condição Fechada */}
                  {(() => {
                    const vTot = typeof condicaoAprovacaoEmEdicao.valorTotal === 'number' && condicaoAprovacaoEmEdicao.valorTotal > 0
                      ? condicaoAprovacaoEmEdicao.valorTotal
                      : aprovandoOrcamento.total;
                    const diff = aprovandoOrcamento.total - vTot;
                    const temDesconto = diff > 0.01;
                    const percDesc = temDesconto ? ((diff / aprovandoOrcamento.total) * 100).toFixed(0) : 0;
                    return (
                      <div className="p-2.5 rounded-lg bg-muted/40 border border-border/80 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold flex items-center gap-1.5">
                            <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                            Valor Desta Condição (R$):
                          </Label>
                          {temDesconto && (
                            <button
                              type="button"
                              onClick={() => {
                                const recalculada = recalcularValoresCondicaoComNovoTotal(
                                  condicaoAprovacaoEmEdicao,
                                  aprovandoOrcamento.total,
                                  aprovandoOrcamento.total
                                );
                                setCondicaoAprovacaoEmEdicao(recalculada);
                              }}
                              className="text-[10px] text-muted-foreground hover:text-primary underline font-medium"
                            >
                              Resetar p/ Total Base ({formatMoney(aprovandoOrcamento.total)})
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <CampoMoedaBRL
                            valueReais={condicaoAprovacaoEmEdicao.valorTotal ?? aprovandoOrcamento.total}
                            onChangeReais={(vNovo) => {
                              const recalculada = recalcularValoresCondicaoComNovoTotal(
                                condicaoAprovacaoEmEdicao,
                                vNovo,
                                aprovandoOrcamento.total
                              );
                              setCondicaoAprovacaoEmEdicao(recalculada);
                            }}
                            wrapperClassName="w-40"
                            className="h-8 text-xs font-bold"
                          />
                          {temDesconto ? (
                            <span className="text-[11px] font-bold text-emerald-600 bg-emerald-500/10 px-2 py-1 rounded border border-emerald-500/30">
                              Desconto de {formatMoney(diff)} ({percDesc}% OFF)
                            </span>
                          ) : (
                            <span className="text-[10px] text-muted-foreground">
                              Valor idêntico ao total base do orçamento
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Campos contextuais por tipo */}
                  {condicaoAprovacaoEmEdicao.tipo === 'a_vista' && (
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded bg-background border border-border text-xs">
                      <div className="space-y-1">
                        <Label className="text-[11px]">% Desconto:</Label>
                        <CampoPercentualBR
                          valuePercentual={condicaoAprovacaoEmEdicao.descontoPercentual ?? 0}
                          onChangePercentual={(p) => {
                            const descVal = Number(((aprovandoOrcamento.total * p) / 100).toFixed(2));
                            const novoTotal = Math.max(0, aprovandoOrcamento.total - descVal);
                            const recalculada = recalcularValoresCondicaoComNovoTotal(
                              { ...condicaoAprovacaoEmEdicao, descontoPercentual: p },
                              novoTotal,
                              aprovandoOrcamento.total
                            );
                            setCondicaoAprovacaoEmEdicao(recalculada);
                          }}
                          className="h-7 text-xs font-bold"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px]">Valor Final com Desconto:</Label>
                        <div className="h-7 px-2 flex items-center font-bold text-xs text-emerald-600 bg-muted/30 rounded border border-border">
                          {formatMoney(condicaoAprovacaoEmEdicao.valorTotal || aprovandoOrcamento.total)}
                        </div>
                      </div>
                    </div>
                  )}

                  {condicaoAprovacaoEmEdicao.tipo === 'cartao' && (() => {
                    const vTot = typeof condicaoAprovacaoEmEdicao.valorTotal === 'number' && condicaoAprovacaoEmEdicao.valorTotal > 0
                      ? condicaoAprovacaoEmEdicao.valorTotal
                      : aprovandoOrcamento.total;
                    return (
                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded bg-background border border-border text-xs">
                        <div className="space-y-1">
                          <Label className="text-[11px]">Qtd. Parcelas Cartão:</Label>
                          <select
                            value={condicaoAprovacaoEmEdicao.parcelas || 1}
                            onChange={(e) => {
                              const p = Number(e.target.value) || 1;
                              const upd = {
                                ...condicaoAprovacaoEmEdicao,
                                parcelas: p,
                                valorParcela: Number((vTot / p).toFixed(2)),
                              };
                              upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                              setCondicaoAprovacaoEmEdicao(upd);
                            }}
                            className="w-full h-7 px-2 text-xs font-semibold rounded bg-background border border-border"
                          >
                            {[1, 2, 3, 4, 5, 6, 8, 10, 12, 18].map((n) => (
                              <option key={n} value={n}>
                                {n}x de {formatMoney(vTot / n)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Tipo:</Label>
                          <select
                            value={condicaoAprovacaoEmEdicao.tipoCartao || 'credito'}
                            onChange={(e) => {
                              const upd = { ...condicaoAprovacaoEmEdicao, tipoCartao: e.target.value as any };
                              upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                              setCondicaoAprovacaoEmEdicao(upd);
                            }}
                            className="w-full h-7 px-2 text-xs font-semibold rounded bg-background border border-border"
                          >
                            <option value="credito">Crédito</option>
                            <option value="debito">Débito (à vista)</option>
                          </select>
                        </div>
                      </div>
                    );
                  })()}

                  {condicaoAprovacaoEmEdicao.tipo === 'entrada_saldo' && (() => {
                    const vTot = typeof condicaoAprovacaoEmEdicao.valorTotal === 'number' && condicaoAprovacaoEmEdicao.valorTotal > 0
                      ? condicaoAprovacaoEmEdicao.valorTotal
                      : aprovandoOrcamento.total;
                    const entAtual = Math.min(vTot, Math.max(0, condicaoAprovacaoEmEdicao.valorEntrada || 0));
                    const saldoAtual = Math.max(0, vTot - entAtual);
                    const parcAtual = condicaoAprovacaoEmEdicao.saldoParcelas || 1;
                    return (
                      <div className="space-y-2.5 p-2.5 rounded bg-background border border-border text-xs">
                        {/* Chips de porcentagem rápida de entrada */}
                        <div className="flex items-center justify-between flex-wrap gap-1">
                          <Label className="text-[11px] font-semibold text-muted-foreground">
                            Atalhos de Entrada (% do Total):
                          </Label>
                          <div className="flex items-center gap-1 flex-wrap">
                            {[10, 20, 30, 40, 50, 60, 70, 100].map((perc) => (
                              <button
                                key={perc}
                                type="button"
                                onClick={() => {
                                  const ent = Number(((vTot * perc) / 100).toFixed(2));
                                  const saldo = Math.max(0, Number((vTot - ent).toFixed(2)));
                                  const upd: Partial<CondicaoPagamento> = {
                                    ...condicaoAprovacaoEmEdicao,
                                    valorEntrada: ent,
                                    saldoValorParcela: Number((saldo / parcAtual).toFixed(2)),
                                  };
                                  upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                  setCondicaoAprovacaoEmEdicao(upd);
                                }}
                                className="px-1.5 py-0.5 text-[10px] rounded bg-muted hover:bg-primary/20 hover:text-primary font-bold border border-border"
                              >
                                {perc}%
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px]">Valor Entrada (R$):</Label>
                            <CampoMoedaBRL
                              maxCentavos={Math.round(vTot * 100)}
                              valueReais={condicaoAprovacaoEmEdicao.valorEntrada ?? 0}
                              onChangeReais={(ent) => {
                                const s = Math.max(0, vTot - ent);
                                const parc = condicaoAprovacaoEmEdicao.saldoParcelas || 1;
                                const upd: Partial<CondicaoPagamento> = {
                                  ...condicaoAprovacaoEmEdicao,
                                  valorEntrada: ent,
                                  saldoValorParcela: Number((s / parc).toFixed(2)),
                                };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="h-7 text-xs font-bold"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px]">Método Entrada:</Label>
                            <select
                              value={condicaoAprovacaoEmEdicao.metodoEntrada || 'pix'}
                              onChange={(e) => {
                                const upd: Partial<CondicaoPagamento> = { ...condicaoAprovacaoEmEdicao, metodoEntrada: e.target.value as any };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="w-full h-7 px-2 text-xs font-semibold rounded bg-background border border-border"
                            >
                              <option value="pix">PIX</option>
                              <option value="dinheiro">Dinheiro</option>
                              <option value="cartao_debito">Débito</option>
                              <option value="cartao_credito">Crédito</option>
                              <option value="transferencia">Transferência</option>
                            </select>
                          </div>
                        </div>

                        {/* Modalidade do Saldo: Dias, Parcelas ou Conclusão */}
                        <div className="pt-2 border-t border-border/60 space-y-2">
                          <div className="flex items-center justify-between">
                            <Label className="text-[11px] font-semibold">Como o saldo será pago?</Label>
                            <select
                              value={condicaoAprovacaoEmEdicao.saldoTipoPrazo || (condicaoAprovacaoEmEdicao.saldoPrazoDias ? 'dias' : 'parcelas')}
                              onChange={(e) => {
                                const stp = e.target.value as 'dias' | 'parcelas' | 'conclusao';
                                const upd: Partial<CondicaoPagamento> = {
                                  ...condicaoAprovacaoEmEdicao,
                                  saldoTipoPrazo: stp,
                                };
                                if (stp === 'dias') {
                                  upd.saldoPrazoDias = upd.saldoPrazoDias || 30;
                                }
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="h-7 px-2 text-[11px] font-semibold rounded bg-background border border-primary/50"
                            >
                              <option value="dias">Prazo em Dias (ex: em 30 dias)</option>
                              <option value="parcelas">Parcelado em vezes mensais</option>
                              <option value="conclusao">Na Conclusão do Tratamento</option>
                            </select>
                          </div>

                          {(condicaoAprovacaoEmEdicao.saldoTipoPrazo === 'dias' || (!condicaoAprovacaoEmEdicao.saldoTipoPrazo && condicaoAprovacaoEmEdicao.saldoPrazoDias)) && (
                            <div className="space-y-1.5 p-2 rounded bg-muted/30 border border-border/60">
                              <div className="flex items-center justify-between gap-1 flex-wrap">
                                <span className="text-[10px] text-muted-foreground font-medium">Atalhos de prazo:</span>
                                <div className="flex items-center gap-1">
                                  {[15, 30, 45, 60, 90].map((dias) => (
                                    <button
                                      key={dias}
                                      type="button"
                                      onClick={() => {
                                        const upd: Partial<CondicaoPagamento> = {
                                          ...condicaoAprovacaoEmEdicao,
                                          saldoTipoPrazo: 'dias',
                                          saldoPrazoDias: dias,
                                        };
                                        upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                        setCondicaoAprovacaoEmEdicao(upd);
                                      }}
                                      className="px-1.5 py-0.5 text-[10px] rounded bg-background hover:bg-primary/20 hover:text-primary font-semibold border border-border"
                                    >
                                      {dias} dias
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <Label className="text-[11px]">Prazo em Dias:</Label>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={365}
                                    value={condicaoAprovacaoEmEdicao.saldoPrazoDias || 30}
                                    onChange={(e) => {
                                      const d = Number(e.target.value) || 30;
                                      const upd: Partial<CondicaoPagamento> = {
                                        ...condicaoAprovacaoEmEdicao,
                                        saldoTipoPrazo: 'dias',
                                        saldoPrazoDias: d,
                                      };
                                      upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                      setCondicaoAprovacaoEmEdicao(upd);
                                    }}
                                    className="h-7 text-xs font-bold"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-[11px]">Meio do Saldo:</Label>
                                  <select
                                    value={condicaoAprovacaoEmEdicao.saldoMetodo || 'cartao'}
                                    onChange={(e) => {
                                      const upd: Partial<CondicaoPagamento> = { ...condicaoAprovacaoEmEdicao, saldoMetodo: e.target.value as any };
                                      upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                      setCondicaoAprovacaoEmEdicao(upd);
                                    }}
                                    className="w-full h-7 px-2 text-xs font-semibold rounded bg-background border border-border"
                                  >
                                    <option value="cartao">Cartão de Crédito</option>
                                    <option value="pix_parcelado">PIX</option>
                                    <option value="boleto">Boleto Bancário</option>
                                  </select>
                                </div>
                              </div>
                            </div>
                          )}

                          {(condicaoAprovacaoEmEdicao.saldoTipoPrazo === 'parcelas' || (!condicaoAprovacaoEmEdicao.saldoTipoPrazo && !condicaoAprovacaoEmEdicao.saldoPrazoDias)) && (() => {
                            const saldo = saldoAtual;
                            const qtd = Math.max(1, condicaoAprovacaoEmEdicao.saldoParcelas || 1);
                            const diaVenc = condicaoAprovacaoEmEdicao.diaVencimento || 10;
                            const metodoAtual = condicaoAprovacaoEmEdicao.saldoMetodo || 'cartao';
                            const valParc = Number((saldo / qtd).toFixed(2));

                            return (
                              <div className="space-y-2.5 p-3 rounded-lg bg-background border border-primary/40">
                                {/* 1. Forma do Saldo em Botões Rápidos */}
                                <div className="space-y-1">
                                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                    <CreditCard className="w-3.5 h-3.5 text-primary" /> Forma de Pagamento do Saldo Restante:
                                  </Label>
                                  <div className="grid grid-cols-3 gap-1.5">
                                    {[
                                      { id: 'boleto', label: 'Boleto Bancário', icon: FileText },
                                      { id: 'pix_parcelado', label: 'PIX Parcelado', icon: DollarSign },
                                      { id: 'cartao', label: 'Cartão de Crédito', icon: CreditCard },
                                    ].map((m) => {
                                      const IconComponent = m.icon;
                                      const isSel = metodoAtual === m.id;
                                      return (
                                        <button
                                          key={m.id}
                                          type="button"
                                          onClick={() => {
                                            const upd: Partial<CondicaoPagamento> = {
                                              ...condicaoAprovacaoEmEdicao,
                                              saldoTipoPrazo: 'parcelas',
                                              saldoMetodo: m.id as any,
                                            };
                                            upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                            setCondicaoAprovacaoEmEdicao(upd);
                                          }}
                                          className={`py-1.5 px-2 rounded-md text-xs font-bold border transition-all flex items-center justify-center gap-1.5 ${isSel
                                            ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                                            : 'bg-muted/50 hover:bg-muted text-muted-foreground border-border'
                                            }`}
                                        >
                                          <IconComponent className="w-3.5 h-3.5" />
                                          <span>{m.label}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* 2. Quantas Vezes (Atalhos + Dropdown) */}
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between">
                                    <Label className="text-xs font-semibold text-foreground">
                                      Quantas vezes deseja parcelar o saldo ({formatMoney(saldo)}):
                                    </Label>
                                    <span className="text-[11px] font-extrabold text-primary">
                                      {qtd}x de {formatMoney(valParc)}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1 flex-wrap">
                                    {[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map((n) => {
                                      const isSel = qtd === n;
                                      return (
                                        <button
                                          key={n}
                                          type="button"
                                          onClick={() => {
                                            const upd: Partial<CondicaoPagamento> = {
                                              ...condicaoAprovacaoEmEdicao,
                                              saldoTipoPrazo: 'parcelas',
                                              saldoParcelas: n,
                                              saldoValorParcela: Number((saldo / n).toFixed(2)),
                                            };
                                            upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                            setCondicaoAprovacaoEmEdicao(upd);
                                          }}
                                          className={`px-2 py-1 text-xs rounded font-bold border transition-colors ${isSel
                                            ? 'bg-primary text-primary-foreground border-primary'
                                            : 'bg-muted/40 hover:bg-muted text-foreground border-border'
                                            }`}
                                        >
                                          {n}x
                                        </button>
                                      );
                                    })}
                                  </div>

                                  <div className="grid grid-cols-2 gap-2 pt-1">
                                    <div className="space-y-1">
                                      <Label className="text-[10px] text-muted-foreground font-medium">Ou selecione na lista:</Label>
                                      <select
                                        value={qtd}
                                        onChange={(e) => {
                                          const parc = Number(e.target.value) || 1;
                                          const upd: Partial<CondicaoPagamento> = {
                                            ...condicaoAprovacaoEmEdicao,
                                            saldoTipoPrazo: 'parcelas',
                                            saldoParcelas: parc,
                                            saldoValorParcela: Number((saldo / parc).toFixed(2)),
                                          };
                                          upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                          setCondicaoAprovacaoEmEdicao(upd);
                                        }}
                                        className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                                      >
                                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24].map((n) => (
                                          <option key={n} value={n}>
                                            {n === 1 ? `1x de ${formatMoney(saldo)}` : `${n}x de ${formatMoney(saldo / n)} (Saldo: ${formatMoney(saldo)})`}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    {/* 3. Dia de Vencimento Mensal */}
                                    <div className="space-y-1">
                                      <Label className="text-[10px] text-muted-foreground font-medium">Dia de Vencimento Mensal:</Label>
                                      <select
                                        value={diaVenc}
                                        onChange={(e) => {
                                          const d = Number(e.target.value) || 10;
                                          let novaDataPrimeiroVenc = condicaoAprovacaoEmEdicao.dataPrimeiroVencimento;
                                          if (novaDataPrimeiroVenc) {
                                            const parsed = parseDateSafe(novaDataPrimeiroVenc);
                                            parsed.setDate(Math.min(d, 28));
                                            novaDataPrimeiroVenc = formatIsoDate(parsed);
                                          } else {
                                            const hoje = new Date();
                                            const proximoMes = somarMesesSeguro(hoje, 1, d);
                                            novaDataPrimeiroVenc = formatIsoDate(proximoMes);
                                          }
                                          const upd: Partial<CondicaoPagamento> = {
                                            ...condicaoAprovacaoEmEdicao,
                                            saldoTipoPrazo: 'parcelas',
                                            diaVencimento: d,
                                            dataPrimeiroVencimento: novaDataPrimeiroVenc,
                                          };
                                          upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                          setCondicaoAprovacaoEmEdicao(upd);
                                        }}
                                        className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                                      >
                                        {[1, 5, 10, 15, 20, 25, 26, 28, 30].map((d) => (
                                          <option key={d} value={d}>
                                            Todo dia {d} do mês
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })()}

                  {condicaoAprovacaoEmEdicao.tipo === 'pix_parcelado' && (() => {
                    const vTot = typeof condicaoAprovacaoEmEdicao.valorTotal === 'number' && condicaoAprovacaoEmEdicao.valorTotal > 0
                      ? condicaoAprovacaoEmEdicao.valorTotal
                      : aprovandoOrcamento.total;
                    const ent = Math.min(vTot, Math.max(0, condicaoAprovacaoEmEdicao.valorEntrada || 0));
                    const saldo = Math.max(0, vTot - ent);
                    const qtd = Math.max(1, Math.min(10, condicaoAprovacaoEmEdicao.parcelas || 3));
                    const valParc = Number((saldo / qtd).toFixed(2));
                    return (
                      <div className="p-2.5 rounded bg-background border border-border text-xs space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Entrada no PIX (R$):</Label>
                            <CampoMoedaBRL
                              maxCentavos={Math.round(vTot * 100)}
                              placeholder="0,00"
                              valueReais={condicaoAprovacaoEmEdicao.valorEntrada || 0}
                              vazioQuandoZero={true}
                              onChangeReais={(valRaw) => {
                                const val = Math.min(vTot, Math.max(0, valRaw));
                                const s = Math.max(0, vTot - val);
                                const upd = {
                                  ...condicaoAprovacaoEmEdicao,
                                  valorEntrada: val,
                                  valorParcela: Number((s / qtd).toFixed(2)),
                                };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="h-7 text-xs font-semibold"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Saldo Restante:</Label>
                            <div className="h-7 px-2 flex items-center justify-between font-bold text-xs bg-muted/40 rounded border border-border">
                              <span>{formatMoney(saldo)}</span>
                              <span className="text-[10px] text-muted-foreground">({qtd}x de {formatMoney(valParc)})</span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Parcelas no PIX (1x a 10x):</Label>
                            <select
                              value={qtd}
                              onChange={(e) => {
                                const p = Math.max(1, Math.min(10, Number(e.target.value) || 1));
                                const upd = {
                                  ...condicaoAprovacaoEmEdicao,
                                  parcelas: p,
                                  valorParcela: Number((saldo / p).toFixed(2)),
                                };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="w-full h-7 px-2 text-xs font-bold rounded bg-background border border-primary/50 text-primary"
                            >
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                                <option key={n} value={n}>
                                  {n === 1 ? `1x à vista de ${formatMoney(saldo)}` : `${n}x de ${formatMoney(saldo / n)}`}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Dia de Vencimento:</Label>
                            <select
                              value={condicaoAprovacaoEmEdicao.diaVencimento || 10}
                              onChange={(e) => {
                                const d = Number(e.target.value) || 10;
                                const upd = { ...condicaoAprovacaoEmEdicao, diaVencimento: d };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="w-full h-7 px-2 text-xs font-semibold rounded bg-background border border-border"
                            >
                              {[1, 5, 10, 15, 20, 25, 28, 30].map((d) => (
                                <option key={d} value={d}>
                                  Todo dia {d}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {condicaoAprovacaoEmEdicao.tipo === 'financiamento_capim' && (() => {
                    const vTot = typeof condicaoAprovacaoEmEdicao.valorTotal === 'number' && condicaoAprovacaoEmEdicao.valorTotal > 0
                      ? condicaoAprovacaoEmEdicao.valorTotal
                      : aprovandoOrcamento.total;
                    const ent = Math.min(vTot, Math.max(0, condicaoAprovacaoEmEdicao.valorEntrada || 0));
                    const financiado = Math.max(0, vTot - ent);
                    const p = Math.max(1, condicaoAprovacaoEmEdicao.parcelas || 12);
                    const valParc = condicaoAprovacaoEmEdicao.valorParcela && condicaoAprovacaoEmEdicao.valorParcela > 0
                      ? condicaoAprovacaoEmEdicao.valorParcela
                      : Number((financiado / p).toFixed(2));
                    return (
                      <div className="p-2.5 rounded bg-background border border-border text-xs space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Parcelas Financiamento Capim:</Label>
                            <select
                              value={condicaoAprovacaoEmEdicao.parcelas || 12}
                              onChange={(e) => {
                                const parc = Number(e.target.value) || 12;
                                const upd = {
                                  ...condicaoAprovacaoEmEdicao,
                                  parcelas: parc,
                                  valorFinanciado: financiado,
                                  valorParcela: Number((financiado / parc).toFixed(2)),
                                };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="w-full h-7 px-2 text-xs font-semibold rounded bg-background border border-border"
                            >
                              {[1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24, 30, 36].map((n) => (
                                <option key={n} value={n}>
                                  {n}x parcelas
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Taxa de Juros (% a.m.):</Label>
                            <CampoPercentualBR
                              placeholder="Ex: 1,99"
                              valuePercentual={condicaoAprovacaoEmEdicao.taxaJuros ?? 0}
                              onChangePercentual={(tx) => {
                                const upd = { ...condicaoAprovacaoEmEdicao, taxaJuros: tx };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="h-7 text-xs font-bold"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Entrada (R$ opcional):</Label>
                            <CampoMoedaBRL
                              valueReais={condicaoAprovacaoEmEdicao.valorEntrada ?? 0}
                              vazioQuandoZero={true}
                              onChangeReais={(valEnt) => {
                                const saldoFin = Math.max(0, vTot - valEnt);
                                const upd = {
                                  ...condicaoAprovacaoEmEdicao,
                                  valorEntrada: valEnt,
                                  valorFinanciado: saldoFin,
                                  valorParcela: Number((saldoFin / p).toFixed(2)),
                                };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="h-7 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Valor da Parcela (R$):</Label>
                            <CampoMoedaBRL
                              valueReais={condicaoAprovacaoEmEdicao.valorParcela ?? valParc}
                              onChangeReais={(vp) => {
                                const upd = { ...condicaoAprovacaoEmEdicao, valorParcela: vp };
                                upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                setCondicaoAprovacaoEmEdicao(upd);
                              }}
                              className="h-7 text-xs font-bold text-primary"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Bloco de Ajuste de Datas e Situação de Pagamento */}
                  <div className="p-3 rounded-xl bg-muted/40 border border-border/80 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <CalendarDays className="h-4 w-4 text-primary" />
                        Ajuste de Datas e Situação de Pagamento (Contrato & Caixa)
                      </Label>
                      <span className="text-[10px] text-muted-foreground font-medium">
                        Define vencimentos e status no contrato e financeiro
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Entrada / À Vista */}
                      {(condicaoAprovacaoEmEdicao.tipo === 'entrada_saldo' ||
                        condicaoAprovacaoEmEdicao.tipo === 'a_vista' ||
                        (condicaoAprovacaoEmEdicao.valorEntrada && condicaoAprovacaoEmEdicao.valorEntrada > 0) ||
                        condicaoAprovacaoEmEdicao.tipo === 'personalizado') && (
                          <div className="p-2.5 rounded-lg bg-background border border-border/70 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                {condicaoAprovacaoEmEdicao.tipo === 'a_vista' ? 'Pagamento À Vista' : 'Entrada (Sinal)'}
                              </span>
                              {condicaoAprovacaoEmEdicao.situacaoEntrada === 'Quitada' ? (
                                <Badge className="bg-emerald-600 text-white text-[9px] px-1.5 py-0 h-4">
                                  ✓ Quitada no Caixa
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-amber-600 border-amber-500/40 text-[9px] px-1.5 py-0 h-4">
                                  A Vencer / Pendente
                                </Badge>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground font-medium">Data do Pagamento:</Label>
                                <Input
                                  type="date"
                                  value={condicaoAprovacaoEmEdicao.dataEntrada || formatIsoDate(new Date())}
                                  onChange={(e) => {
                                    const upd = { ...condicaoAprovacaoEmEdicao, dataEntrada: e.target.value };
                                    upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                    setCondicaoAprovacaoEmEdicao(upd);
                                  }}
                                  className="h-7 text-xs font-semibold"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground font-medium">Situação:</Label>
                                <select
                                  value={condicaoAprovacaoEmEdicao.situacaoEntrada || 'Quitada'}
                                  onChange={(e) => {
                                    const upd = { ...condicaoAprovacaoEmEdicao, situacaoEntrada: e.target.value as any };
                                    upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                    setCondicaoAprovacaoEmEdicao(upd);
                                  }}
                                  className="w-full h-7 px-1.5 text-xs font-semibold rounded bg-background border border-border"
                                >
                                  <option value="Quitada">Quitada (Recebida agora)</option>
                                  <option value="A vencer">A vencer (Pendente / A receber)</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        )}

                      {/* Saldo / Parcelas / Cartão */}
                      {(condicaoAprovacaoEmEdicao.tipo === 'cartao' ||
                        condicaoAprovacaoEmEdicao.tipo === 'entrada_saldo' ||
                        condicaoAprovacaoEmEdicao.tipo === 'pix_parcelado' ||
                        condicaoAprovacaoEmEdicao.tipo === 'boleto' ||
                        condicaoAprovacaoEmEdicao.tipo === 'personalizado') && (
                          <div className="p-2.5 rounded-lg bg-background border border-border/70 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-primary">
                                {condicaoAprovacaoEmEdicao.tipo === 'cartao' ? 'Cartão / Parcelamento' : 'Saldo Restante / Parcelas'}
                              </span>
                              <Badge variant="outline" className="text-primary border-primary/40 text-[9px] px-1.5 py-0 h-4">
                                {condicaoAprovacaoEmEdicao.situacaoSaldo || 'A vencer'}
                              </Badge>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground font-medium">
                                  {condicaoAprovacaoEmEdicao.tipo === 'entrada_saldo' && condicaoAprovacaoEmEdicao.saldoTipoPrazo === 'dias'
                                    ? 'Data Vencimento Saldo:'
                                    : 'Data 1º Vencimento:'}
                                </Label>
                                <Input
                                  type="date"
                                  value={condicaoAprovacaoEmEdicao.dataPrimeiroVencimento || formatIsoDate(somarMesesSeguro(new Date(), 1))}
                                  onChange={(e) => {
                                    const upd = { ...condicaoAprovacaoEmEdicao, dataPrimeiroVencimento: e.target.value };
                                    upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                    setCondicaoAprovacaoEmEdicao(upd);
                                  }}
                                  className="h-7 text-xs font-semibold"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground font-medium">Situação do Saldo:</Label>
                                <select
                                  value={condicaoAprovacaoEmEdicao.situacaoSaldo || (condicaoAprovacaoEmEdicao.tipo === 'cartao' ? 'Autorizado' : 'A vencer')}
                                  onChange={(e) => {
                                    const upd = { ...condicaoAprovacaoEmEdicao, situacaoSaldo: e.target.value as any };
                                    upd.descricao = calcularDescricaoCondicao(upd, aprovandoOrcamento.total);
                                    setCondicaoAprovacaoEmEdicao(upd);
                                  }}
                                  className="w-full h-7 px-1.5 text-xs font-semibold rounded bg-background border border-border"
                                >
                                  <option value="A vencer">A vencer no prazo</option>
                                  <option value="Quitado">Quitado antecipado</option>
                                  <option value="Autorizado">Autorizado na máquina</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        )}
                    </div>

                    {/* Cronograma das Parcelas em Sequência Automática */}
                    {(() => {
                      const isEntradaSaldo = condicaoAprovacaoEmEdicao.tipo === 'entrada_saldo';
                      const parc = isEntradaSaldo ? (condicaoAprovacaoEmEdicao.saldoParcelas || 1) : (condicaoAprovacaoEmEdicao.parcelas || 1);
                      if (parc <= 1) return null;

                      const ent = isEntradaSaldo ? (condicaoAprovacaoEmEdicao.valorEntrada || 0) : 0;
                      const saldo = Math.max(0, aprovandoOrcamento.total - ent);
                      const metodoNome = isEntradaSaldo
                        ? (condicaoAprovacaoEmEdicao.saldoMetodo === 'boleto' ? 'Boleto Bancário' : condicaoAprovacaoEmEdicao.saldoMetodo === 'pix_parcelado' ? 'PIX Parcelado' : 'Cartão de Crédito')
                        : (condicaoAprovacaoEmEdicao.tipo === 'boleto' ? 'Boleto Bancário' : condicaoAprovacaoEmEdicao.tipo === 'pix_parcelado' ? 'PIX Parcelado' : 'Cartão de Crédito');

                      const sequencia = calcularSequenciaParcelas(
                        parc,
                        saldo,
                        condicaoAprovacaoEmEdicao.dataPrimeiroVencimento,
                        condicaoAprovacaoEmEdicao.diaVencimento,
                        metodoNome
                      );

                      return (
                        <div className="mt-2 p-2 rounded-lg bg-muted/40 border border-primary/30 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-foreground flex items-center gap-1">
                              <CalendarDays className="h-3 w-3 text-primary" />
                              Cronograma das Parcelas em Sequência Automática ({parc}x):
                            </span>
                            <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 text-emerald-600 border-emerald-500/40 font-semibold">
                              {condicaoAprovacaoEmEdicao.diaVencimento ? `Todo dia ${condicaoAprovacaoEmEdicao.diaVencimento}` : 'Mensal'}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 max-h-36 overflow-y-auto">
                            {sequencia.map((p) => (
                              <div key={p.numero} className="p-1.5 rounded bg-background border border-border/70 text-[10px] space-y-0.5">
                                <div className="flex items-center justify-between font-bold">
                                  <span className="text-primary">{p.numero}/{parc}</span>
                                  <span className="text-foreground">{formatMoney(p.valor)}</span>
                                </div>
                                <div className="flex items-center justify-between text-[9px] text-muted-foreground">
                                  <span>📅 {p.dataVencimento}</span>
                                  <span className="truncate max-w-[65px]">{p.metodo}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Visão Interna da Clínica — Desconto das Taxas do Cartão */}
                  <CardSimulacaoTaxasCartao
                    condicao={condicaoAprovacaoEmEdicao}
                    totalBase={aprovandoOrcamento.total}
                    operadoraIdSelecionada={condicaoAprovacaoEmEdicao.operadoraCartaoId}
                    onAlterarOperadora={(opId) =>
                      setCondicaoAprovacaoEmEdicao((prev) => (prev ? { ...prev, operadoraCartaoId: opId } : null))
                    }
                  />

                  <div className="space-y-1">
                    <div className="flex justify-between items-center">
                      <Label className="text-[11px] font-semibold">Texto da Condição Fechada:</Label>
                      <button
                        type="button"
                        onClick={() => {
                          const desc = calcularDescricaoCondicao(condicaoAprovacaoEmEdicao, aprovandoOrcamento.total);
                          setCondicaoAprovacaoEmEdicao((prev) => ({ ...prev, descricao: desc }));
                          toast.info('Texto recalculado!');
                        }}
                        className="text-[10px] text-primary hover:underline font-medium"
                      >
                        Recalcular texto
                      </button>
                    </div>
                    <Textarea
                      rows={2}
                      value={condicaoAprovacaoEmEdicao.descricao || ''}
                      onChange={(e) => setCondicaoAprovacaoEmEdicao((prev) => ({ ...prev, descricao: e.target.value }))}
                      className="text-xs"
                      placeholder="Descrição dos pagamentos..."
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => setFlexibilizandoAprovacao(false)}
                    >
                      Cancelar Ajuste
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-xs font-bold"
                      onClick={() => {
                        if (!condicaoAprovacaoEmEdicao.titulo?.trim()) {
                          toast.error('Informe um título');
                          return;
                        }
                        const finalCond: CondicaoPagamento = {
                          id: condicaoAprovacaoEmEdicao.id || String(Date.now()),
                          titulo: condicaoAprovacaoEmEdicao.titulo.trim(),
                          tipo: condicaoAprovacaoEmEdicao.tipo || 'personalizado',
                          descontoPercentual: condicaoAprovacaoEmEdicao.descontoPercentual,
                          descontoValor: condicaoAprovacaoEmEdicao.descontoValor,
                          valorTotal: condicaoAprovacaoEmEdicao.valorTotal || aprovandoOrcamento.total,
                          parcelas: condicaoAprovacaoEmEdicao.parcelas,
                          valorParcela: condicaoAprovacaoEmEdicao.valorParcela,
                          valorEntrada: condicaoAprovacaoEmEdicao.valorEntrada,
                          metodoEntrada: condicaoAprovacaoEmEdicao.metodoEntrada,
                          saldoTipoPrazo: condicaoAprovacaoEmEdicao.saldoTipoPrazo,
                          saldoPrazoDias: condicaoAprovacaoEmEdicao.saldoPrazoDias,
                          saldoParcelas: condicaoAprovacaoEmEdicao.saldoParcelas,
                          saldoMetodo: condicaoAprovacaoEmEdicao.saldoMetodo,
                          saldoValorParcela: condicaoAprovacaoEmEdicao.saldoValorParcela,
                          diaVencimento: condicaoAprovacaoEmEdicao.diaVencimento,
                          tipoCartao: condicaoAprovacaoEmEdicao.tipoCartao,
                          dataEntrada: condicaoAprovacaoEmEdicao.dataEntrada,
                          situacaoEntrada: condicaoAprovacaoEmEdicao.situacaoEntrada,
                          dataPrimeiroVencimento: condicaoAprovacaoEmEdicao.dataPrimeiroVencimento,
                          situacaoSaldo: condicaoAprovacaoEmEdicao.situacaoSaldo,
                          descricao: condicaoAprovacaoEmEdicao.descricao?.trim() || calcularDescricaoCondicao(condicaoAprovacaoEmEdicao, aprovandoOrcamento.total),
                          destaque: true,
                          selecionada: true,
                        };

                        setCondicoesAprovacao((prev) => {
                          const idx = prev.findIndex((c) => c.id === finalCond.id);
                          if (idx >= 0) {
                            const cpy = [...prev];
                            cpy[idx] = finalCond;
                            return cpy;
                          }
                          return [...prev, finalCond];
                        });
                        setCondicaoEscolhidaAprovacaoId(finalCond.id);
                        setFlexibilizandoAprovacao(false);
                        toast.success('Condição atualizada para aprovação!');
                      }}
                    >
                      Aplicar Ajuste da Condição
                    </Button>
                  </div>
                </div>
              )}

              {/* Etapa 2: Lançamento Financeiro */}
              <div className="rounded-xl bg-muted/40 p-3 border border-border text-xs space-y-2">
                <div className="text-muted-foreground">
                  Deseja lançar no <strong>Contas a Receber (Financeiro)</strong> para monitoramento de receitas, taxas de máquina e extrato do paciente?
                </div>
                <label className="flex items-center gap-2 pt-2 border-t border-border/70 text-xs font-semibold text-emerald-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={darBaixaImediataAprovacao}
                    onChange={(e) => setDarBaixaImediataAprovacao(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>Dar baixa imediata apenas na entrada recebida agora (se for a receber ou passar cartão, deixe desmarcado)</span>
                </label>
              </div>
            </div>

            <DialogFooter className="flex-col sm:flex-row gap-2 pt-2 border-t border-border/70">
              <Button
                variant="outline"
                size="sm"
                disabled={lancandoFinanceiro}
                onClick={() => {
                  setAprovandoOrcamento(null);
                  setErroAprovacaoMsg(null);
                }}
                data-testid="btn-cancelar-aprovacao"
              >
                Cancelar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={lancandoFinanceiro}
                onClick={() => prepararEConfirmarAprovacao(false, false)}
                data-testid="btn-apenas-aprovar"
              >
                {lancandoFinanceiro ? 'Processando...' : 'Apenas Aprovar'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={lancandoFinanceiro}
                onClick={() => prepararEConfirmarAprovacao(true, false)}
                className="border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10"
                data-testid="btn-aprovar-financeiro"
              >
                {lancandoFinanceiro ? 'Lançando...' : 'Aprovar + Financeiro'}
              </Button>
              <Button
                size="sm"
                disabled={lancandoFinanceiro}
                onClick={() => prepararEConfirmarAprovacao(true, true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5 shadow-sm"
                data-testid="btn-aprovar-gerar-contrato"
              >
                <FileSignature className="h-4 w-4" />
                {lancandoFinanceiro ? 'Processando...' : '✓ Aprovar e Gerar Contrato'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {/* Modal para Adicionar / Editar Condição de Pagamento do Orçamento */}
      <Dialog open={modalEdicaoCondicaoOpen} onOpenChange={(open) => !open && setModalEdicaoCondicaoOpen(false)}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Wallet className="h-5 w-5 text-primary" />
              {condicaoEmEdicao?.id && condicoesNegociacao.some((c) => c.id === condicaoEmEdicao.id)
                ? 'Editar Condição de Pagamento'
                : 'Nova Condição de Pagamento'}
            </DialogTitle>
          </DialogHeader>

          {condicaoEmEdicao && (
            <div className="space-y-3.5 py-1">
              {/* Templates Rápidos de Condição */}
              <div className="space-y-1 p-2 rounded-xl bg-muted/40 border border-border/70">
                <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider block">
                  Modelos Prontos de Condição:
                </span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => aplicarPresetCondicao('a_vista_10', total, setCondicaoEmEdicao)}
                    className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold"
                  >
                    À Vista (10% OFF)
                  </button>
                  <button
                    type="button"
                    onClick={() => aplicarPresetCondicao('entrada_50_30dias', total, setCondicaoEmEdicao)}
                    className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold text-emerald-600"
                  >
                    Entrada 50% + Saldo 30 dias
                  </button>
                  <button
                    type="button"
                    onClick={() => aplicarPresetCondicao('entrada_30_6x', total, setCondicaoEmEdicao)}
                    className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold"
                  >
                    Entrada 30% + Saldo 6x
                  </button>
                  <button
                    type="button"
                    onClick={() => aplicarPresetCondicao('cartao_10x', total, setCondicaoEmEdicao)}
                    className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold"
                  >
                    Cartão 10x
                  </button>
                  <button
                    type="button"
                    onClick={() => aplicarPresetCondicao('pix_parcelado', total, setCondicaoEmEdicao)}
                    className="px-2 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold"
                  >
                    PIX Parcelado
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Título da Opção Comercial:</Label>
                <Input
                  value={condicaoEmEdicao.titulo || ''}
                  onChange={(e) => setCondicaoEmEdicao((prev) => ({ ...prev, titulo: e.target.value }))}
                  placeholder="Ex.: Opção 1: À Vista Especial (10% OFF)"
                  className="text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Modelo da Condição:</Label>
                <select
                  value={condicaoEmEdicao.tipo || 'personalizado'}
                  onChange={(e) => {
                    const t = e.target.value as any;
                    const updated: Partial<CondicaoPagamento> = {
                      ...condicaoEmEdicao,
                      tipo: t,
                    };
                    if (t === 'a_vista') {
                      updated.descontoPercentual = updated.descontoPercentual ?? 10;
                      updated.descontoValor = Number(((total * (updated.descontoPercentual || 10)) / 100).toFixed(2));
                      updated.valorTotal = Math.max(0, total - (updated.descontoValor || 0));
                    } else if (t === 'cartao') {
                      updated.parcelas = updated.parcelas || 10;
                      updated.valorTotal = total;
                      updated.valorParcela = Number((total / (updated.parcelas || 10)).toFixed(2));
                      updated.tipoCartao = 'credito';
                    } else if (t === 'entrada_saldo') {
                      updated.valorEntrada = updated.valorEntrada ?? Number((total * 0.5).toFixed(2));
                      updated.metodoEntrada = updated.metodoEntrada || 'pix';
                      updated.saldoTipoPrazo = updated.saldoTipoPrazo || 'dias';
                      updated.saldoPrazoDias = updated.saldoPrazoDias || 30;
                      updated.saldoParcelas = updated.saldoParcelas || 1;
                      updated.saldoMetodo = updated.saldoMetodo || 'cartao';
                      const s = Math.max(0, total - (updated.valorEntrada || 0));
                      updated.saldoValorParcela = s;
                      updated.valorTotal = total;
                    } else if (t === 'pix_parcelado') {
                      updated.parcelas = updated.parcelas || 4;
                      updated.diaVencimento = updated.diaVencimento || 10;
                      updated.valorTotal = total;
                      updated.valorParcela = Number((total / (updated.parcelas || 4)).toFixed(2));
                    } else if (t === 'financiamento_capim') {
                      updated.parcelas = updated.parcelas || 12;
                      updated.taxaJuros = updated.taxaJuros ?? 1.99;
                      updated.valorEntrada = updated.valorEntrada ?? 0;
                      updated.valorTotal = total;
                      const s = Math.max(0, total - (updated.valorEntrada || 0));
                      updated.valorFinanciado = s;
                      updated.valorParcela = Number((s / (updated.parcelas || 12)).toFixed(2));
                    } else if (t === 'personalizado') {
                      updated.valorEntrada = undefined;
                      updated.metodoEntrada = undefined;
                      updated.saldoTipoPrazo = undefined;
                      updated.saldoPrazoDias = undefined;
                      updated.saldoParcelas = undefined;
                      updated.saldoMetodo = undefined;
                      updated.saldoValorParcela = undefined;
                      updated.situacaoEntrada = undefined;
                      updated.situacaoSaldo = undefined;
                      updated.parcelas = undefined;
                      updated.valorParcela = undefined;
                      if (!updated.formasCompostas || updated.formasCompostas.length === 0) {
                        updated.formasCompostas = parseTextoParaFormasCompostas(updated.descricao || '', total);
                      }
                    }
                    updated.descricao = calcularDescricaoCondicao(updated, total);
                    setCondicaoEmEdicao(updated);
                  }}
                  className="w-full h-9 px-3 text-xs font-semibold rounded-md bg-background border border-border"
                >
                  <option value="a_vista">À Vista (PIX / Transferência com ou sem Desconto)</option>
                  <option value="cartao">Cartão de Crédito / Débito (Parcelamento)</option>
                  <option value="entrada_saldo">Entrada Facilitada + Saldo (em Dias ou Parcelas)</option>
                  <option value="pix_parcelado">PIX Parcelado (Sem Cartão)</option>
                  <option value="boleto">Boleto Bancário</option>
                  <option value="financiamento_capim">Financiamento Capim</option>
                  <option value="personalizado">Personalizado (Composição com Todas as Formas)</option>
                </select>
              </div>

              {/* Campo Editável de Valor Total da Condição */}
              <div className="space-y-1.5 p-3 rounded-xl bg-muted/30 border border-border/80">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <DollarSign className="h-4 w-4 text-emerald-600" />
                    <Label className="text-xs font-bold text-foreground">
                      Valor Total Desta Condição (R$):
                    </Label>
                  </div>
                  {Number(condicaoEmEdicao.valorTotal ?? total) !== Number(total) && (
                    <button
                      type="button"
                      onClick={() => {
                        const updated = recalcularValoresCondicaoComNovoTotal(condicaoEmEdicao, total, total);
                        setCondicaoEmEdicao(updated);
                        toast.info(`Valor resetado para o total base (${formatMoney(total)})`);
                      }}
                      className="text-[10px] text-primary hover:underline font-semibold"
                    >
                      Resetar p/ Total Base ({formatMoney(total)})
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <CampoMoedaBRL
                    valueReais={condicaoEmEdicao.valorTotal ?? total}
                    onChangeReais={(vNovo) => {
                      const updated = recalcularValoresCondicaoComNovoTotal(condicaoEmEdicao, Math.max(0, vNovo), total);
                      setCondicaoEmEdicao(updated);
                    }}
                    wrapperClassName="flex-1"
                    className="h-9 font-extrabold text-sm text-foreground bg-background"
                    placeholder="0,00"
                  />

                  {(() => {
                    const v = Number(condicaoEmEdicao.valorTotal ?? total);
                    const diff = v - total;
                    if (Math.abs(diff) < 0.05) {
                      return (
                        <Badge variant="outline" className="text-[10px] whitespace-nowrap border-border text-muted-foreground shrink-0">
                          Igual ao total base
                        </Badge>
                      );
                    }
                    if (diff < 0) {
                      const perc = Math.round((Math.abs(diff) / total) * 100);
                      return (
                        <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-[10px] whitespace-nowrap shrink-0">
                          Desconto de {formatMoney(Math.abs(diff))} ({perc}% OFF)
                        </Badge>
                      );
                    }
                    const perc = Math.round((diff / total) * 100);
                    return (
                      <Badge className="bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30 text-[10px] whitespace-nowrap shrink-0">
                        Acréscimo de {formatMoney(diff)} (+{perc}%)
                      </Badge>
                    );
                  })()}
                </div>
              </div>

              {/* Detalhes de À Vista */}
              {condicaoEmEdicao.tipo === 'a_vista' && (
                <div className="p-3 rounded-xl bg-muted/40 border border-border/70 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <Label className="text-xs font-semibold">Desconto Especial:</Label>
                    <div className="flex gap-1">
                      {[5, 10, 15].map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            const descVal = Number(((total * p) / 100).toFixed(2));
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              descontoPercentual: p,
                              descontoValor: descVal,
                              valorTotal: Math.max(0, total - descVal),
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="px-1.5 py-0.5 rounded text-[10px] bg-background border border-border hover:border-primary font-semibold"
                        >
                          {p}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[11px] text-muted-foreground">% Desconto:</Label>
                      <CampoPercentualBR
                        valuePercentual={condicaoEmEdicao.descontoPercentual ?? 0}
                        onChangePercentual={(p) => {
                          const descVal = Number(((total * p) / 100).toFixed(2));
                          const updated: Partial<CondicaoPagamento> = {
                            ...condicaoEmEdicao,
                            descontoPercentual: p,
                            descontoValor: descVal,
                            valorTotal: Math.max(0, total - descVal),
                          };
                          updated.descricao = calcularDescricaoCondicao(updated, total);
                          setCondicaoEmEdicao(updated);
                        }}
                        className="h-8 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-muted-foreground">Valor Final (R$):</Label>
                      <div className="h-8 px-2.5 flex items-center rounded-md bg-background border border-border font-bold text-xs text-emerald-600">
                        {formatMoney(condicaoEmEdicao.valorTotal || total)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Detalhes de Cartão */}
              {condicaoEmEdicao.tipo === 'cartao' && (() => {
                const vTotal = typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total;
                return (
                  <div className="p-3 rounded-xl bg-muted/40 border border-border/70 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Qtd. Parcelas:</Label>
                        <select
                          value={condicaoEmEdicao.parcelas || 1}
                          onChange={(e) => {
                            const p = Number(e.target.value) || 1;
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              parcelas: p,
                              valorParcela: Number((vTotal / p).toFixed(2)),
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                        >
                          {[1, 2, 3, 4, 5, 6, 8, 10, 12, 18].map((n) => (
                            <option key={n} value={n}>
                              {n === 1 ? '1x (À vista)' : `${n}x de ${formatMoney(vTotal / n)}`}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Tipo Cartão:</Label>
                        <select
                          value={condicaoEmEdicao.tipoCartao || 'credito'}
                          onChange={(e) => {
                            const tc = e.target.value as 'credito' | 'debito';
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              tipoCartao: tc,
                              parcelas: tc === 'debito' ? 1 : condicaoEmEdicao.parcelas || 1,
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                        >
                          <option value="credito">Crédito</option>
                          <option value="debito">Débito</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Detalhes de Entrada + Saldo */}
              {condicaoEmEdicao.tipo === 'entrada_saldo' && (() => {
                const vTotal = typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total;
                const entAtual = Math.min(vTotal, Math.max(0, condicaoEmEdicao.valorEntrada || 0));
                const saldoAtual = Math.max(0, vTotal - entAtual);
                const parcAtual = condicaoEmEdicao.saldoParcelas || 1;
                return (
                  <div className="p-3 rounded-xl bg-muted/40 border border-border/70 space-y-2.5">
                    {/* Chips de porcentagem rápida de entrada */}
                    <div className="flex items-center justify-between flex-wrap gap-1">
                      <Label className="text-[11px] font-semibold text-muted-foreground">
                        Atalhos de Entrada (% do Total com Desconto):
                      </Label>
                      <div className="flex items-center gap-1 flex-wrap">
                        {[10, 20, 30, 40, 50, 60, 70, 100].map((perc) => (
                          <button
                            key={perc}
                            type="button"
                            onClick={() => {
                              const ent = Number(((vTotal * perc) / 100).toFixed(2));
                              const saldo = Math.max(0, Number((vTotal - ent).toFixed(2)));
                              const updated: Partial<CondicaoPagamento> = {
                                ...condicaoEmEdicao,
                                valorEntrada: ent,
                                saldoValorParcela: Number((saldo / parcAtual).toFixed(2)),
                              };
                              updated.descricao = calcularDescricaoCondicao(updated, total);
                              setCondicaoEmEdicao(updated);
                            }}
                            className="px-1.5 py-0.5 text-[10px] rounded bg-background hover:bg-primary/20 hover:text-primary font-bold border border-border"
                          >
                            {perc}%
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Valor da Entrada (R$):</Label>
                        <CampoMoedaBRL
                          maxCentavos={Math.round(vTotal * 100)}
                          valueReais={condicaoEmEdicao.valorEntrada ?? 0}
                          onChangeReais={(ent) => {
                            const saldo = Math.max(0, vTotal - ent);
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              valorEntrada: ent,
                              saldoValorParcela: Number((saldo / parcAtual).toFixed(2)),
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="h-8 text-xs font-bold"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Meio da Entrada:</Label>
                        <select
                          value={condicaoEmEdicao.metodoEntrada || 'pix'}
                          onChange={(e) => {
                            const me = e.target.value as any;
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              metodoEntrada: me,
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                        >
                          <option value="pix">PIX</option>
                          <option value="dinheiro">Dinheiro</option>
                          <option value="cartao_debito">Débito</option>
                          <option value="cartao_credito">Crédito</option>
                          <option value="transferencia">Transferência</option>
                        </select>
                      </div>
                    </div>

                    {/* Modalidade do Saldo: Dias, Parcelas ou Conclusão */}
                    <div className="pt-2 border-t border-border/60 space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-[11px] font-semibold">Como o saldo será pago?</Label>
                        <select
                          value={condicaoEmEdicao.saldoTipoPrazo || (condicaoEmEdicao.saldoPrazoDias ? 'dias' : 'parcelas')}
                          onChange={(e) => {
                            const stp = e.target.value as 'dias' | 'parcelas' | 'conclusao';
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              saldoTipoPrazo: stp,
                            };
                            if (stp === 'dias') {
                              updated.saldoPrazoDias = updated.saldoPrazoDias || 30;
                            }
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="h-7 px-2 text-[11px] font-semibold rounded bg-background border border-primary/50"
                        >
                          <option value="dias">Prazo em Dias (ex: em 30 dias)</option>
                          <option value="parcelas">Parcelado em vezes mensais</option>
                          <option value="conclusao">Na Conclusão do Tratamento</option>
                        </select>
                      </div>

                      {(condicaoEmEdicao.saldoTipoPrazo === 'dias' || (!condicaoEmEdicao.saldoTipoPrazo && condicaoEmEdicao.saldoPrazoDias)) && (
                        <div className="space-y-1.5 p-2 rounded bg-background border border-border/70">
                          <div className="flex items-center justify-between gap-1 flex-wrap">
                            <span className="text-[10px] text-muted-foreground font-medium">Atalhos de prazo:</span>
                            <div className="flex items-center gap-1">
                              {[15, 30, 45, 60, 90].map((dias) => (
                                <button
                                  key={dias}
                                  type="button"
                                  onClick={() => {
                                    const updated: Partial<CondicaoPagamento> = {
                                      ...condicaoEmEdicao,
                                      saldoTipoPrazo: 'dias',
                                      saldoPrazoDias: dias,
                                    };
                                    updated.descricao = calcularDescricaoCondicao(updated, total);
                                    setCondicaoEmEdicao(updated);
                                  }}
                                  className="px-1.5 py-0.5 text-[10px] rounded bg-muted hover:bg-primary/20 hover:text-primary font-semibold border border-border"
                                >
                                  {dias} dias
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <Label className="text-[11px]">Prazo em Dias:</Label>
                              <Input
                                type="number"
                                min={1}
                                max={365}
                                value={condicaoEmEdicao.saldoPrazoDias || 30}
                                onChange={(e) => {
                                  const d = Number(e.target.value) || 30;
                                  const updated: Partial<CondicaoPagamento> = {
                                    ...condicaoEmEdicao,
                                    saldoTipoPrazo: 'dias',
                                    saldoPrazoDias: d,
                                  };
                                  updated.descricao = calcularDescricaoCondicao(updated, total);
                                  setCondicaoEmEdicao(updated);
                                }}
                                className="h-8 text-xs font-bold"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px]">Forma do Saldo:</Label>
                              <select
                                value={condicaoEmEdicao.saldoMetodo || 'cartao'}
                                onChange={(e) => {
                                  const sm = e.target.value as any;
                                  const updated: Partial<CondicaoPagamento> = {
                                    ...condicaoEmEdicao,
                                    saldoMetodo: sm,
                                  };
                                  updated.descricao = calcularDescricaoCondicao(updated, total);
                                  setCondicaoEmEdicao(updated);
                                }}
                                className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                              >
                                <option value="cartao">Cartão de Crédito</option>
                                <option value="pix_parcelado">PIX</option>
                                <option value="boleto">Boleto Bancário</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      )}

                      {(condicaoEmEdicao.saldoTipoPrazo === 'parcelas' || (!condicaoEmEdicao.saldoTipoPrazo && !condicaoEmEdicao.saldoPrazoDias)) && (() => {
                        const vTotal = typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total;
                        const ent = condicaoEmEdicao.valorEntrada || 0;
                        const saldo = Math.max(0, vTotal - ent);
                        const qtd = Math.max(1, condicaoEmEdicao.saldoParcelas || 1);
                        const diaVenc = condicaoEmEdicao.diaVencimento || 10;
                        const metodoAtual = condicaoEmEdicao.saldoMetodo || 'cartao';
                        const valParc = Number((saldo / qtd).toFixed(2));

                        return (
                          <div className="space-y-2.5 p-3 rounded-lg bg-background border border-primary/40">
                            {/* 1. Forma do Saldo em Botões Rápidos */}
                            <div className="space-y-1">
                              <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                <CreditCard className="w-3.5 h-3.5 text-primary" /> Forma de Pagamento do Saldo Restante:
                              </Label>
                              <div className="grid grid-cols-3 gap-1.5">
                                {[
                                  { id: 'boleto', label: 'Boleto Bancário', icon: FileText },
                                  { id: 'pix_parcelado', label: 'PIX Parcelado', icon: DollarSign },
                                  { id: 'cartao', label: 'Cartão de Crédito', icon: CreditCard },
                                ].map((m) => {
                                  const IconComponent = m.icon;
                                  const isSel = metodoAtual === m.id;
                                  return (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() => {
                                        const updated: Partial<CondicaoPagamento> = {
                                          ...condicaoEmEdicao,
                                          saldoTipoPrazo: 'parcelas',
                                          saldoMetodo: m.id as any,
                                        };
                                        updated.descricao = calcularDescricaoCondicao(updated, total);
                                        setCondicaoEmEdicao(updated);
                                      }}
                                      className={`py-1.5 px-2 rounded-md text-xs font-bold border transition-all flex items-center justify-center gap-1.5 ${isSel
                                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                                        : 'bg-muted/50 hover:bg-muted text-muted-foreground border-border'
                                        }`}
                                    >
                                      <IconComponent className="w-3.5 h-3.5" />
                                      <span>{m.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* 2. Quantas Vezes (Atalhos + Dropdown) */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <Label className="text-xs font-semibold text-foreground">
                                  Quantas vezes deseja parcelar o saldo ({formatMoney(saldo)}):
                                </Label>
                                <span className="text-[11px] font-extrabold text-primary">
                                  {qtd}x de {formatMoney(valParc)}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 flex-wrap">
                                {[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map((n) => {
                                  const isSel = qtd === n;
                                  return (
                                    <button
                                      key={n}
                                      type="button"
                                      onClick={() => {
                                        const updated: Partial<CondicaoPagamento> = {
                                          ...condicaoEmEdicao,
                                          saldoTipoPrazo: 'parcelas',
                                          saldoParcelas: n,
                                          saldoValorParcela: Number((saldo / n).toFixed(2)),
                                        };
                                        updated.descricao = calcularDescricaoCondicao(updated, total);
                                        setCondicaoEmEdicao(updated);
                                      }}
                                      className={`px-2 py-1 text-xs rounded font-bold border transition-colors ${isSel
                                        ? 'bg-primary text-primary-foreground border-primary'
                                        : 'bg-muted/40 hover:bg-muted text-foreground border-border'
                                        }`}
                                    >
                                      {n}x
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="grid grid-cols-2 gap-2 pt-1">
                                <div className="space-y-1">
                                  <Label className="text-[10px] text-muted-foreground font-medium">Ou selecione na lista:</Label>
                                  <select
                                    value={qtd}
                                    onChange={(e) => {
                                      const parc = Number(e.target.value) || 1;
                                      const updated: Partial<CondicaoPagamento> = {
                                        ...condicaoEmEdicao,
                                        saldoTipoPrazo: 'parcelas',
                                        saldoParcelas: parc,
                                        saldoValorParcela: Number((saldo / parc).toFixed(2)),
                                      };
                                      updated.descricao = calcularDescricaoCondicao(updated, total);
                                      setCondicaoEmEdicao(updated);
                                    }}
                                    className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                                  >
                                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24].map((n) => (
                                      <option key={n} value={n}>
                                        {n === 1 ? `1x de ${formatMoney(saldo)}` : `${n}x de ${formatMoney(saldo / n)} (Saldo: ${formatMoney(saldo)})`}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {/* 3. Dia de Vencimento Mensal */}
                                <div className="space-y-1">
                                  <Label className="text-[10px] text-muted-foreground font-medium">Dia de Vencimento Mensal:</Label>
                                  <select
                                    value={diaVenc}
                                    onChange={(e) => {
                                      const d = Number(e.target.value) || 10;
                                      let novaDataPrimeiroVenc = condicaoEmEdicao.dataPrimeiroVencimento;
                                      if (novaDataPrimeiroVenc) {
                                        const parsed = parseDateSafe(novaDataPrimeiroVenc);
                                        parsed.setDate(Math.min(d, 28));
                                        novaDataPrimeiroVenc = formatIsoDate(parsed);
                                      } else {
                                        const hoje = new Date();
                                        const proximoMes = somarMesesSeguro(hoje, 1, d);
                                        novaDataPrimeiroVenc = formatIsoDate(proximoMes);
                                      }
                                      const updated: Partial<CondicaoPagamento> = {
                                        ...condicaoEmEdicao,
                                        saldoTipoPrazo: 'parcelas',
                                        diaVencimento: d,
                                        dataPrimeiroVencimento: novaDataPrimeiroVenc,
                                      };
                                      updated.descricao = calcularDescricaoCondicao(updated, total);
                                      setCondicaoEmEdicao(updated);
                                    }}
                                    className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                                  >
                                    {[1, 5, 10, 15, 20, 25, 26, 28, 30].map((d) => (
                                      <option key={d} value={d}>
                                        Todo dia {d} do mês
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })()}

              {/* Detalhes de PIX Parcelado (1x a 10x com Entrada opcional) */}
              {condicaoEmEdicao.tipo === 'pix_parcelado' && (() => {
                const vTotal = typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total;
                const ent = Math.min(vTotal, Math.max(0, condicaoEmEdicao.valorEntrada || 0));
                const saldo = Math.max(0, vTotal - ent);
                const qtd = Math.max(1, Math.min(10, condicaoEmEdicao.parcelas || 3));
                const valParc = Number((saldo / qtd).toFixed(2));
                return (
                  <div className="p-3 rounded-xl bg-muted/40 border border-border/70 space-y-3">
                    <div className="flex items-center justify-between pb-1 border-b border-border/60">
                      <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                        <DollarSign className="w-3.5 h-3.5" /> Configuração do PIX Parcelado (1x a 10x)
                      </span>
                      <span className="text-xs font-extrabold text-foreground">
                        Total: {formatMoney(vTotal)}
                      </span>
                    </div>

                    {/* Opção de Entrada */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2 rounded-lg bg-background border border-border/60">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Entrada no PIX (R$):</Label>
                        <CampoMoedaBRL
                          maxCentavos={Math.round(vTotal * 100)}
                          placeholder="0,00"
                          valueReais={condicaoEmEdicao.valorEntrada || 0}
                          vazioQuandoZero={true}
                          onChangeReais={(valRaw) => {
                            const val = Math.min(vTotal, Math.max(0, valRaw));
                            const s = Math.max(0, vTotal - val);
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              valorEntrada: val,
                              valorParcela: Number((s / qtd).toFixed(2)),
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="h-8 text-xs font-bold"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Data da Entrada:</Label>
                        <Input
                          type="date"
                          value={condicaoEmEdicao.dataEntrada || formatIsoDate(new Date())}
                          onChange={(e) => {
                            const updated = { ...condicaoEmEdicao, dataEntrada: e.target.value };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="h-8 text-xs font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Situação da Entrada:</Label>
                        <select
                          value={condicaoEmEdicao.situacaoEntrada || 'A vencer'}
                          onChange={(e) => {
                            const updated = { ...condicaoEmEdicao, situacaoEntrada: e.target.value as any };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                        >
                          <option value="A vencer">A vencer</option>
                          <option value="Quitada">Quitada (Confirmada)</option>
                        </select>
                      </div>
                    </div>

                    {/* Saldo Restante e Parcelas (1x a 10x) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2 rounded-lg bg-background border border-border/60">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Parcelas no PIX (1x a 10x):</Label>
                        <select
                          value={qtd}
                          onChange={(e) => {
                            const p = Math.max(1, Math.min(10, Number(e.target.value) || 1));
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              parcelas: p,
                              valorParcela: Number((saldo / p).toFixed(2)),
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="w-full h-8 px-2 text-xs font-bold rounded-md bg-background border border-primary/60 text-primary"
                        >
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                            <option key={n} value={n}>
                              {n === 1 ? `1x à vista de ${formatMoney(saldo)}` : `${n}x mensais de ${formatMoney(saldo / n)}`}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Dia de Vencimento:</Label>
                        <select
                          value={condicaoEmEdicao.diaVencimento || 10}
                          onChange={(e) => {
                            const d = Number(e.target.value) || 10;
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              diaVencimento: d,
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                        >
                          {[1, 5, 10, 15, 20, 25, 28, 30].map((d) => (
                            <option key={d} value={d}>
                              Todo dia {d}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Saldo Restante:</Label>
                        <div className="h-8 px-2 flex items-center justify-between font-bold text-xs bg-muted/40 rounded border border-border">
                          <span>{formatMoney(saldo)}</span>
                          <span className="text-[10px] text-muted-foreground font-medium">({qtd}x de {formatMoney(valParc)})</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Detalhes de Financiamento Capim */}
              {condicaoEmEdicao.tipo === 'financiamento_capim' && (() => {
                const vTotal = typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total;
                const ent = Math.min(vTotal, Math.max(0, condicaoEmEdicao.valorEntrada || 0));
                const financiado = Math.max(0, vTotal - ent);
                const p = Math.max(1, condicaoEmEdicao.parcelas || 12);
                const valParc = condicaoEmEdicao.valorParcela && condicaoEmEdicao.valorParcela > 0
                  ? condicaoEmEdicao.valorParcela
                  : Number((financiado / p).toFixed(2));
                return (
                  <div className="p-3 rounded-xl bg-muted/40 border border-border/70 space-y-3">
                    <div className="flex items-center justify-between pb-1 border-b border-border/60">
                      <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                        <DollarSign className="w-3.5 h-3.5" /> Configuração Financiamento Capim
                      </span>
                      <span className="text-xs font-extrabold text-foreground">
                        Total: {formatMoney(vTotal)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2 rounded-lg bg-background border border-border/60">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Parcelas Capim:</Label>
                        <select
                          value={p}
                          onChange={(e) => {
                            const parc = Number(e.target.value) || 12;
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              parcelas: parc,
                              valorFinanciado: financiado,
                              valorParcela: Number((financiado / parc).toFixed(2)),
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="w-full h-8 px-2 text-xs font-bold rounded-md bg-background border border-primary/60 text-primary"
                        >
                          {[1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24, 30, 36].map((n) => (
                            <option key={n} value={n}>
                              {n}x parcelas
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Taxa de Juros (% a.m.):</Label>
                        <CampoPercentualBR
                          placeholder="Ex: 1,99"
                          valuePercentual={condicaoEmEdicao.taxaJuros ?? 0}
                          onChangePercentual={(tx) => {
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              taxaJuros: tx,
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="h-8 text-xs font-bold"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Entrada (R$ opcional):</Label>
                        <CampoMoedaBRL
                          maxCentavos={Math.round(vTotal * 100)}
                          placeholder="0,00"
                          valueReais={condicaoEmEdicao.valorEntrada || 0}
                          vazioQuandoZero={true}
                          onChangeReais={(valRaw) => {
                            const valEnt = Math.min(vTotal, Math.max(0, valRaw));
                            const saldoFin = Math.max(0, vTotal - valEnt);
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              valorEntrada: valEnt,
                              valorFinanciado: saldoFin,
                              valorParcela: Number((saldoFin / p).toFixed(2)),
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-lg bg-background border border-border/60">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Valor de Cada Parcela (R$):</Label>
                        <CampoMoedaBRL
                          valueReais={condicaoEmEdicao.valorParcela ?? valParc}
                          onChangeReais={(vp) => {
                            const updated: Partial<CondicaoPagamento> = {
                              ...condicaoEmEdicao,
                              valorParcela: vp,
                            };
                            updated.descricao = calcularDescricaoCondicao(updated, total);
                            setCondicaoEmEdicao(updated);
                          }}
                          className="h-8 text-xs font-bold text-primary"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold">Valor Financiado:</Label>
                        <div className="h-8 px-2 flex items-center justify-between font-bold text-xs bg-muted/40 rounded border border-border">
                          <span>{formatMoney(financiado)}</span>
                          <span className="text-[10px] text-muted-foreground font-medium">({p}x de {formatMoney(condicaoEmEdicao.valorParcela ?? valParc)})</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Construtor Visual Personalizado com Todas as Formas de Pagamento */}
              {condicaoEmEdicao.tipo === 'personalizado' && (() => {
                const formas: ItemFormaComposta[] =
                  condicaoEmEdicao.formasCompostas && condicaoEmEdicao.formasCompostas.length > 0
                    ? condicaoEmEdicao.formasCompostas
                    : parseTextoParaFormasCompostas(condicaoEmEdicao.descricao || '', total);
                const totalAlvo = typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total;
                const somaValores = formas.reduce((acc, f) => acc + (Number(f.valor) || 0), 0);
                const diferenca = Number((totalAlvo - somaValores).toFixed(2));
                const diferencaAbs = Math.abs(diferenca);
                const estaBalanceado = Math.abs(diferenca) < 0.05;

                const handleAtualizarFormaComposta = (idx: number, campos: Partial<ItemFormaComposta>) => {
                  const novasFormas = formas.map((item, i) => {
                    if (i !== idx) return item;
                    const atualizado = { ...item, ...campos };
                    if (campos.metodo === 'cartao' && !atualizado.tipoCartao) {
                      atualizado.tipoCartao = 'credito';
                    }
                    return atualizado;
                  });
                  const descAuto = montarTextoFormasCompostas(novasFormas, total);
                  setCondicaoEmEdicao((prev) => ({
                    ...prev,
                    formasCompostas: novasFormas,
                    descricao: descAuto,
                  }));
                };

                const handleAdicionarFormaComposta = () => {
                  const valorSugerido = Math.max(0, diferenca);
                  const novoItem: ItemFormaComposta = {
                    id: String(Date.now()),
                    rotulo: formas.length === 1 ? 'Restante' : `Forma ${formas.length + 1}`,
                    metodo: 'cartao',
                    valor: valorSugerido,
                    parcelas: 3,
                    tipoCartao: 'credito',
                    situacao: 'Autorizado',
                  };
                  const novasFormas = [...formas, novoItem];
                  const descAuto = montarTextoFormasCompostas(novasFormas, total);
                  setCondicaoEmEdicao((prev) => ({
                    ...prev,
                    formasCompostas: novasFormas,
                    descricao: descAuto,
                  }));
                };

                const handleRemoverFormaComposta = (idx: number) => {
                  if (formas.length <= 1) {
                    toast.error('Mantenha pelo menos uma forma de pagamento.');
                    return;
                  }
                  const novasFormas = formas.filter((_, i) => i !== idx);
                  const descAuto = montarTextoFormasCompostas(novasFormas, total);
                  setCondicaoEmEdicao((prev) => ({
                    ...prev,
                    formasCompostas: novasFormas,
                    descricao: descAuto,
                  }));
                };

                const handlePreencherRestante = (idx: number) => {
                  const somaOutras = formas.filter((_, i) => i !== idx).reduce((s, f) => s + (Number(f.valor) || 0), 0);
                  const valorSobra = Math.max(0, Number((total - somaOutras).toFixed(2)));
                  handleAtualizarFormaComposta(idx, { valor: valorSobra });
                  toast.success(`Valor ajustado para ${formatMoney(valorSobra)}!`);
                };

                return (
                  <div className="p-3.5 rounded-xl bg-muted/40 border border-border/80 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                          <Wallet className="h-3.5 w-3.5 text-primary" />
                          Composição com Todas as Formas de Pagamento
                        </Label>
                        <p className="text-[11px] text-muted-foreground">
                          Combine entradas, cartões, PIX, dinheiro e boletos livremente.
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] font-semibold border-primary/40 text-primary">
                        {formas.length} {formas.length === 1 ? 'forma' : 'formas'} combinadas
                      </Badge>
                    </div>

                    {/* Cards de cada forma */}
                    <div className="space-y-2.5">
                      {formas.map((forma, idx) => {
                        const isCartao = forma.metodo === 'cartao';
                        const isDebito = isCartao && forma.tipoCartao === 'debito';
                        const isPixParc = forma.metodo === 'pix_parcelado';
                        const isBoleto = forma.metodo === 'boleto';
                        const parcelas = forma.parcelas || 1;

                        return (
                          <div
                            key={forma.id || idx}
                            className="p-2.5 rounded-lg bg-background border border-border/70 space-y-2 shadow-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-1 max-w-xs">
                                <span className="h-5 w-5 rounded-full bg-primary/10 text-primary font-bold text-[10px] flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <Input
                                  value={forma.rotulo || ''}
                                  onChange={(e) => handleAtualizarFormaComposta(idx, { rotulo: e.target.value })}
                                  placeholder="Ex: Entrada, Restante..."
                                  className="h-7 text-xs font-semibold"
                                />
                              </div>

                              <div className="flex items-center gap-1">
                                {['Entrada', 'Restante', 'Parcela 2'].map((rot) => (
                                  <button
                                    key={rot}
                                    type="button"
                                    onClick={() => handleAtualizarFormaComposta(idx, { rotulo: rot })}
                                    className="px-1.5 py-0.5 text-[9px] rounded bg-muted hover:bg-primary/20 hover:text-primary font-medium text-muted-foreground"
                                  >
                                    {rot}
                                  </button>
                                ))}
                                {formas.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoverFormaComposta(idx)}
                                    className="p-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors ml-1"
                                    title="Remover esta forma"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Grid de Configurações da Linha */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {/* Meio / Método */}
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">Forma de Pagamento:</Label>
                                <select
                                  value={forma.metodo}
                                  onChange={(e) => {
                                    const m = e.target.value as any;
                                    const sitPadrao = m === 'cartao' ? 'Autorizado' : 'A vencer';
                                    handleAtualizarFormaComposta(idx, { metodo: m, situacao: sitPadrao });
                                  }}
                                  className="w-full h-8 px-2 text-xs font-semibold rounded bg-background border border-border"
                                >
                                  <option value="cartao">Cartão de Crédito</option>
                                  <option value="pix">PIX</option>
                                  <option value="dinheiro">Dinheiro</option>
                                  <option value="cartao_debito">Cartão de Débito</option>
                                  <option value="pix_parcelado">PIX Parcelado</option>
                                  <option value="boleto">Boleto Bancário</option>
                                  <option value="transferencia">Transferência</option>
                                </select>
                              </div>

                              {/* Valor */}
                              <div className="space-y-1">
                                <div className="flex justify-between items-center">
                                  <Label className="text-[10px] text-muted-foreground">Valor (R$):</Label>
                                  {!estaBalanceado && (
                                    <button
                                      type="button"
                                      onClick={() => handlePreencherRestante(idx)}
                                      className="text-[9px] text-primary hover:underline font-semibold"
                                      title="Ajusta para o saldo faltante do orçamento"
                                    >
                                      Cobrir Saldo
                                    </button>
                                  )}
                                </div>
                                <CampoMoedaBRL
                                  valueReais={forma.valor || 0}
                                  vazioQuandoZero={true}
                                  onChangeReais={(val) => handleAtualizarFormaComposta(idx, { valor: val })}
                                  className="h-8 text-xs font-bold text-foreground"
                                  placeholder="0,00"
                                />
                              </div>

                              {/* Detalhes de Parcelas ou Situação */}
                              {isCartao && !isDebito ? (
                                <div className="space-y-1">
                                  <Label className="text-[10px] text-muted-foreground">Parcelas no Cartão:</Label>
                                  <select
                                    value={forma.parcelas || 1}
                                    onChange={(e) => handleAtualizarFormaComposta(idx, { parcelas: Number(e.target.value) || 1 })}
                                    className="w-full h-8 px-2 text-xs font-semibold rounded bg-background border border-border"
                                  >
                                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 18].map((n) => (
                                      <option key={n} value={n}>
                                        {n === 1 ? '1x (À vista)' : `${n}x de ${formatMoney(forma.valor / n)}`}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : isPixParc || isBoleto ? (
                                <div className="space-y-1">
                                  <Label className="text-[10px] text-muted-foreground">Parcelas ({isPixParc ? 'PIX' : 'Boleto'}):</Label>
                                  <select
                                    value={forma.parcelas || 1}
                                    onChange={(e) => handleAtualizarFormaComposta(idx, { parcelas: Number(e.target.value) || 1 })}
                                    className="w-full h-8 px-2 text-xs font-semibold rounded bg-background border border-border"
                                  >
                                    {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                                      <option key={n} value={n}>
                                        {n === 1 ? '1x à vista' : `${n}x de ${formatMoney(forma.valor / n)}`}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <Label className="text-[10px] text-muted-foreground">Situação:</Label>
                                  <select
                                    value={forma.situacao || 'A vencer'}
                                    onChange={(e) => handleAtualizarFormaComposta(idx, { situacao: e.target.value as any })}
                                    className="w-full h-8 px-2 text-xs font-semibold rounded bg-background border border-border"
                                  >
                                    <option value="A vencer">● A vencer</option>
                                    <option value="Quitada">● Quitada</option>
                                    <option value="Autorizado">● Autorizado</option>
                                  </select>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Botão de Adicionar Forma */}
                    <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleAdicionarFormaComposta}
                        className="h-8 text-xs font-semibold gap-1.5 border-dashed border-primary/50 text-primary hover:bg-primary/10"
                      >
                        <Plus className="h-3.5 w-3.5" /> Adicionar Outra Forma de Pagamento
                      </Button>

                      {/* Barra de Balanço */}
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-muted-foreground text-[11px]">
                          Soma: <strong>{formatMoney(somaValores)}</strong> / {formatMoney(total)}
                        </span>
                        {estaBalanceado ? (
                          <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-[10px] gap-1">
                            <Check className="h-3 w-3" /> 100% Coberto
                          </Badge>
                        ) : diferenca > 0 ? (
                          <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 text-[10px]">
                            Falta cobrir {formatMoney(diferenca)}
                          </Badge>
                        ) : (
                          <Badge className="bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 text-[10px]">
                            Excede em {formatMoney(diferencaAbs)}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Bloco de Ajuste de Datas e Situação de Pagamento */}
              <div className="p-3 rounded-xl bg-muted/40 border border-border/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <CalendarDays className="h-4 w-4 text-primary" />
                    Datas e Situação de Pagamento (Contrato & Caixa)
                  </Label>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    Opcional: defina datas e situações
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* Entrada / À Vista */}
                  {(condicaoEmEdicao.tipo === 'entrada_saldo' ||
                    condicaoEmEdicao.tipo === 'a_vista' ||
                    (condicaoEmEdicao.valorEntrada && condicaoEmEdicao.valorEntrada > 0) ||
                    condicaoEmEdicao.tipo === 'personalizado') && (
                      <div className="p-2.5 rounded-lg bg-background border border-border/70 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                            {condicaoEmEdicao.tipo === 'a_vista' ? 'Pagamento À Vista' : 'Entrada (Sinal)'}
                          </span>
                          {condicaoEmEdicao.situacaoEntrada === 'Quitada' ? (
                            <Badge className="bg-emerald-600 text-white text-[9px] px-1.5 py-0 h-4">
                              ✓ Quitada no Caixa
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-amber-600 border-amber-500/40 text-[9px] px-1.5 py-0 h-4">
                              A Vencer / Pendente
                            </Badge>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground font-medium">Data do Pagamento:</Label>
                            <Input
                              type="date"
                              value={condicaoEmEdicao.dataEntrada || formatIsoDate(new Date())}
                              onChange={(e) => {
                                const upd = { ...condicaoEmEdicao, dataEntrada: e.target.value };
                                upd.descricao = calcularDescricaoCondicao(upd, total);
                                setCondicaoEmEdicao(upd);
                              }}
                              className="h-7 text-xs font-semibold"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground font-medium">Situação:</Label>
                            <select
                              value={condicaoEmEdicao.situacaoEntrada || 'Quitada'}
                              onChange={(e) => {
                                const upd = { ...condicaoEmEdicao, situacaoEntrada: e.target.value as any };
                                upd.descricao = calcularDescricaoCondicao(upd, total);
                                setCondicaoEmEdicao(upd);
                              }}
                              className="w-full h-7 px-1.5 text-xs font-semibold rounded bg-background border border-border"
                            >
                              <option value="Quitada">Quitada (Recebida agora)</option>
                              <option value="A vencer">A vencer (Pendente / A receber)</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                  {/* Saldo / Parcelas / Cartão */}
                  {(condicaoEmEdicao.tipo === 'cartao' ||
                    condicaoEmEdicao.tipo === 'entrada_saldo' ||
                    condicaoEmEdicao.tipo === 'pix_parcelado' ||
                    condicaoEmEdicao.tipo === 'boleto' ||
                    condicaoEmEdicao.tipo === 'personalizado') && (
                      <div className="p-2.5 rounded-lg bg-background border border-border/70 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-primary">
                            {condicaoEmEdicao.tipo === 'cartao' ? 'Cartão / Parcelamento' : 'Saldo Restante / Parcelas'}
                          </span>
                          <Badge variant="outline" className="text-primary border-primary/40 text-[9px] px-1.5 py-0 h-4">
                            {condicaoEmEdicao.situacaoSaldo || 'A vencer'}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground font-medium">
                              {condicaoEmEdicao.tipo === 'entrada_saldo' && condicaoEmEdicao.saldoTipoPrazo === 'dias'
                                ? 'Data Vencimento Saldo:'
                                : 'Data 1º Vencimento:'}
                            </Label>
                            <Input
                              type="date"
                              value={condicaoEmEdicao.dataPrimeiroVencimento || formatIsoDate(somarMesesSeguro(new Date(), 1))}
                              onChange={(e) => {
                                const upd = { ...condicaoEmEdicao, dataPrimeiroVencimento: e.target.value };
                                upd.descricao = calcularDescricaoCondicao(upd, total);
                                setCondicaoEmEdicao(upd);
                              }}
                              className="h-7 text-xs font-semibold"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground font-medium">Situação do Saldo:</Label>
                            <select
                              value={condicaoEmEdicao.situacaoSaldo || (condicaoEmEdicao.tipo === 'cartao' ? 'Autorizado' : 'A vencer')}
                              onChange={(e) => {
                                const upd = { ...condicaoEmEdicao, situacaoSaldo: e.target.value as any };
                                upd.descricao = calcularDescricaoCondicao(upd, total);
                                setCondicaoEmEdicao(upd);
                              }}
                              className="w-full h-7 px-1.5 text-xs font-semibold rounded bg-background border border-border"
                            >
                              <option value="A vencer">A vencer no prazo</option>
                              <option value="Quitado">Quitado antecipado</option>
                              <option value="Autorizado">Autorizado na máquina</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                </div>

                {/* Cronograma das Parcelas em Sequência Automática */}
                {(() => {
                  const isEntradaSaldo = condicaoEmEdicao.tipo === 'entrada_saldo';
                  const parc = isEntradaSaldo ? (condicaoEmEdicao.saldoParcelas || 1) : (condicaoEmEdicao.parcelas || 1);
                  if (parc <= 1) return null;

                  const ent = isEntradaSaldo ? (condicaoEmEdicao.valorEntrada || 0) : 0;
                  const vTotal = typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total;
                  const saldo = Math.max(0, vTotal - ent);
                  const metodoNome = isEntradaSaldo
                    ? (condicaoEmEdicao.saldoMetodo === 'boleto' ? 'Boleto Bancário' : condicaoEmEdicao.saldoMetodo === 'pix_parcelado' ? 'PIX Parcelado' : 'Cartão de Crédito')
                    : (condicaoEmEdicao.tipo === 'boleto' ? 'Boleto Bancário' : condicaoEmEdicao.tipo === 'pix_parcelado' ? 'PIX Parcelado' : 'Cartão de Crédito');

                  const sequencia = calcularSequenciaParcelas(
                    parc,
                    saldo,
                    condicaoEmEdicao.dataPrimeiroVencimento,
                    condicaoEmEdicao.diaVencimento,
                    metodoNome
                  );

                  return (
                    <div className="mt-2 p-2 rounded-lg bg-muted/40 border border-primary/30 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-foreground flex items-center gap-1">
                          <CalendarDays className="h-3 w-3 text-primary" />
                          Cronograma das Parcelas em Sequência Automática ({parc}x):
                        </span>
                        <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 text-emerald-600 border-emerald-500/40 font-semibold">
                          {condicaoEmEdicao.diaVencimento ? `Todo dia ${condicaoEmEdicao.diaVencimento}` : 'Mensal'}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 max-h-36 overflow-y-auto">
                        {sequencia.map((p) => (
                          <div key={p.numero} className="p-1.5 rounded bg-background border border-border/70 text-[10px] space-y-0.5">
                            <div className="flex items-center justify-between font-bold">
                              <span className="text-primary">{p.numero}/{parc}</span>
                              <span className="text-foreground">{formatMoney(p.valor)}</span>
                            </div>
                            <div className="flex items-center justify-between text-[9px] text-muted-foreground">
                              <span>📅 {p.dataVencimento}</span>
                              <span className="truncate max-w-[65px]">{p.metodo}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Visão Interna da Clínica — Desconto das Taxas do Cartão */}
              <CardSimulacaoTaxasCartao
                condicao={condicaoEmEdicao}
                totalBase={total}
                operadoraIdSelecionada={condicaoEmEdicao.operadoraCartaoId}
                onAlterarOperadora={(opId) =>
                  setCondicaoEmEdicao((prev) => (prev ? { ...prev, operadoraCartaoId: opId } : null))
                }
              />

              {/* Descrição em Texto da Condição */}
              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <Label className="text-xs font-semibold">Texto Detalhado da Condição:</Label>
                  <button
                    type="button"
                    onClick={() => {
                      const desc = calcularDescricaoCondicao(condicaoEmEdicao, total);
                      setCondicaoEmEdicao((prev) => ({ ...prev, descricao: desc }));
                      toast.info('Texto recalculado automaticamente!');
                    }}
                    className="text-[10px] text-primary hover:underline font-medium"
                  >
                    Recalcular texto
                  </button>
                </div>
                <Textarea
                  rows={2}
                  value={condicaoEmEdicao.descricao || ''}
                  onChange={(e) => setCondicaoEmEdicao((prev) => ({ ...prev, descricao: e.target.value }))}
                  placeholder="Descrição da condição..."
                  className="text-xs font-medium"
                />
              </div>

              {/* Destaque e Seleção */}
              <div className="flex flex-col sm:flex-row gap-3 pt-1 border-t border-border/60">
                <label className="flex items-center gap-2 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={!!condicaoEmEdicao.destaque}
                    onChange={(e) => setCondicaoEmEdicao((prev) => ({ ...prev, destaque: e.target.checked }))}
                    className="rounded border-border text-primary focus:ring-primary"
                  />
                  <span>Marcar como <strong>"★ Mais Escolhida / Recomendada"</strong></span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={!!condicaoEmEdicao.selecionada}
                    onChange={(e) => setCondicaoEmEdicao((prev) => ({ ...prev, selecionada: e.target.checked }))}
                    className="rounded border-border text-primary focus:ring-primary"
                  />
                  <span>Definir como <strong>Opção Padrão</strong></span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setModalEdicaoCondicaoOpen(false)}>
                  Cancelar
                </Button>
                <Button size="sm" onClick={handleSalvarCondicaoEmEdicaoOrcamento} className="font-bold">
                  Salvar Condição
                </Button>
              </div>
            </div>
          )
          }
        </DialogContent>
      </Dialog>

      {/* MODAL: Visualizar Detalhes das Solicitações de Ajuste */}
      <Dialog open={modalDetalhesAjusteOpen} onOpenChange={setModalDetalhesAjusteOpen}>
        <DialogContent className="max-w-lg w-full p-5 space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <Eye className="h-5 w-5 text-amber-600" />
              Solicitações de Ajuste do Paciente
            </DialogTitle>
          </DialogHeader>

          {orcamentoVisualizandoAjuste && (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-muted/60 border border-border/80 flex justify-between items-center">
                <div>
                  <span className="font-bold text-foreground text-sm block">
                    {orcamentoVisualizandoAjuste.titulo}
                  </span>
                  <span className="text-[11px] text-muted-foreground font-mono">
                    Ref: #{orcamentoVisualizandoAjuste.identificador || orcamentoVisualizandoAjuste.id.slice(0, 8).toUpperCase()} • Versão Atual: {orcamentoVisualizandoAjuste.versao || 1}
                  </span>
                </div>
                <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                  {orcamentoVisualizandoAjuste.status}
                </Badge>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {(orcamentoVisualizandoAjuste.solicitacoesAjuste || []).length === 0 ? (
                  <p className="text-muted-foreground text-center py-4">Nenhuma solicitação registrada.</p>
                ) : (
                  (orcamentoVisualizandoAjuste.solicitacoesAjuste || []).map((sol: any, idx: number) => (
                    <div key={sol.id || idx} className="p-3 rounded-xl border border-border/70 bg-card space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Badge variant="outline" className="text-[10px] bg-primary/5 text-primary border-primary/20">
                          Versão {sol.versaoOrcamento || 1}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground">
                          {sol.solicitadaEm ? new Date(sol.solicitadaEm).toLocaleString('pt-BR') : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-semibold">Motivo:</span>{' '}
                        <strong className="text-foreground">{sol.motivo}</strong>
                      </div>
                      {sol.mensagem && (
                        <div className="p-2 rounded bg-muted/40 text-foreground italic border-l-2 border-primary/40">
                          "{sol.mensagem}"
                        </div>
                      )}
                      <div className="pt-1 flex items-center justify-between text-[10px]">
                        <span className={sol.atendida ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
                          {sol.atendida ? '✓ Atendida em nova proposta' : '⏳ Aguardando revisão da clínica'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const ult = (orcamentoVisualizandoAjuste.solicitacoesAjuste || [])[orcamentoVisualizandoAjuste.solicitacoesAjuste!.length - 1];
                    const tel = patient?.telefone || patient?.whatsapp || '';
                    const primNome = patient?.nome ? patient.nome.split(' ')[0] : 'Olá';
                    const ref = orcamentoVisualizandoAjuste.identificador || `ORC-${orcamentoVisualizandoAjuste.id.slice(0, 8).toUpperCase()}`;
                    const msg = `Olá, ${primNome}! Recebemos seu pedido de ajuste no orçamento ${ref}. Gostaria de entender mais detalhadamente o que você prefere.`;
                    openWhatsApp(tel, msg);
                  }}
                  className="text-xs text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 border-emerald-300 gap-1"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Falar no WhatsApp
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setModalDetalhesAjusteOpen(false);
                    updateStatus(orcamentoVisualizandoAjuste.id, 'em_revisao');
                    abrirEdicao(orcamentoVisualizandoAjuste);
                  }}
                  className="text-xs gap-1"
                >
                  <Pencil className="h-3.5 w-3.5" /> Revisar Orçamento
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL: Enviar Nova Proposta Rápida */}
      <Dialog open={modalEnviarNovaPropostaOpen} onOpenChange={setModalEnviarNovaPropostaOpen}>
        <DialogContent className="max-w-md w-full p-5 space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              Enviar Nova Versão da Proposta
            </DialogTitle>
          </DialogHeader>

          {orcamentoParaNovaProposta && (
            <div className="space-y-3 text-xs">
              <p className="text-muted-foreground leading-relaxed">
                Esta ação gerará a <strong>Versão {(orcamentoParaNovaProposta.versao || 1) + 1}</strong> deste orçamento. O histórico da versão atual será arquivado e o paciente poderá aprovar as novas condições diretamente no <strong>mesmo link</strong> oficial já compartilhado.
              </p>

              <div className="p-3 rounded-xl bg-muted/60 border border-border/80 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Plano:</span>
                  <strong className="text-foreground">{orcamentoParaNovaProposta.titulo}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Valor Total Atual:</span>
                  <strong className="text-foreground font-mono">{formatMoney(orcamentoParaNovaProposta.total)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Versão:</span>
                  <Badge variant="outline">v{(orcamentoParaNovaProposta.versao || 1) + 1} (Nova)</Badge>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-950 dark:text-indigo-200 text-[11px]">
                Deseja alterar os procedimentos ou condições antes de enviar? Você pode abrir a tela de edição completa.
              </div>

              <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2 border-t border-border">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setModalEnviarNovaPropostaOpen(false);
                    abrirEdicao(orcamentoParaNovaProposta);
                  }}
                  className="text-xs w-full sm:w-auto"
                >
                  <Pencil className="h-3.5 w-3.5 mr-1" /> Editar Valores / Condições
                </Button>
                <Button
                  size="sm"
                  onClick={async () => {
                    try {
                      setSalvandoNovaProposta(true);
                      const res = await enviarNovaPropostaOrcamento({
                        orcamentoId: orcamentoParaNovaProposta.id,
                        novosItens: orcamentoParaNovaProposta.itens,
                        novoDesconto: orcamentoParaNovaProposta.desconto,
                        novasFormasPagamento: orcamentoParaNovaProposta.formasPagamento,
                        usuarioNome: configuracoes?.dentistaResponsavel || 'Clínica',
                        motivoAjuste: 'Nova proposta comercial formalizada',
                      });
                      if (res.ok) {
                        toast.success(`Versão ${res.novaVersao} emitida com sucesso!`);
                        setModalEnviarNovaPropostaOpen(false);
                        if (reload) reload();

                        const tel = patient?.telefone || patient?.whatsapp || '';
                        if (tel) {
                          const customWpp = getCacheMensagensWhatsapp();
                          const msg = renderizarMensagemWhatsappCentral(
                            'orcamento_nova_versao',
                            {
                              nome_paciente: patient?.nome || 'Paciente',
                              nome_clinica: configuracoes?.nomeClinica || 'Clínica Odontológica',
                              titulo: orcamentoParaNovaProposta.titulo || 'Plano de Tratamento',
                              link: res.link || '',
                            },
                            customWpp
                          );
                          openWhatsApp(tel, msg);
                        }
                      } else {
                        toast.error(res.error || 'Erro ao emitir nova proposta.');
                      }
                    } catch (e: any) {
                      toast.error('Erro ao emitir nova versão');
                    } finally {
                      setSalvandoNovaProposta(false);
                    }
                  }}
                  disabled={salvandoNovaProposta}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5 shadow-sm w-full sm:w-auto"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Confirmar e Enviar v{(orcamentoParaNovaProposta.versao || 1) + 1}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default PatientOrcamentos;
