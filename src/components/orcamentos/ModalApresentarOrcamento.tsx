import React, { useState, useMemo, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CampoMoedaBRL } from '@/components/orcamentos/CampoMoedaBRL';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { CompactToggleRow } from '@/components/mobile/MobileDesignSystem';
import {
  FileText,
  CheckCircle2,
  QrCode,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  CreditCard,
  Banknote,
  CalendarDays,
  Percent,
  Download,
  MessageCircle,
  FileSignature,
  Building2,
  Wallet,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Tag,
  Link as LinkIcon,
  Plus,
  Trash2,
  Sparkles,
  Pencil,
  Layers,
  ArrowRight,
  DollarSign,
  Lock,
  Eye,
  Camera,
  ExternalLink,
  AlertCircle,
  Clock,
  MoreVertical,
  Share2,
  Presentation,
  ArrowLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatMoney } from '@/utils/exportCsv';
import { gerarPayloadPix, gerarQrCodePixUrl } from '@/utils/pixPayload';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useConfiguracoesContrato } from '@/hooks/useConfiguracoesContrato';
import { useAuth } from '@/context/AuthContext';
import { Orcamento, OrcamentoItem } from '@/hooks/useOrcamentos';
import { mapearDadosContrato, gerarLinkAssinaturaContrato, garantirContratoPersistido, emitirContratoPersistido } from '@/utils/contratoEngine';
import { copiarTextoParaClipboard } from '@/utils/clipboardHelper';
import {
  garantirOrcamentoPersistidoComToken,
  construirUrlPublicaOrcamento,
  gerarContratoDoOrcamentoAprovado,
  enviarNovaPropostaOrcamento,
  FotoPlanejamento,
} from '@/utils/orcamentoEngine';
import { openWhatsApp } from '@/lib/whatsapp';
import { supabase } from '@/integrations/supabase/client';
import {
  CondicaoPagamento,
  TipoCondicaoPagamento,
  parseCondicoesPagamento,
  serializarCondicoesPagamento,
  calcularDescricaoCondicao,
  gerarTextoWhatsAppCondicoes,
  gerarTrioPropostasSugeridas,
  obterCondicaoAtiva,
  filtrarApenasCondicaoEscolhida,
  ItemFormaComposta,
  montarTextoFormasCompostas,
  parseTextoParaFormasCompostas,
  recalcularValoresCondicaoComNovoTotal,
} from '@/utils/orcamentoCondicoes';
import { somarMesesSeguro } from '@/utils/documentoFormat';
import CardSimulacaoTaxasCartao, { BadgeLiquidoInternoCartao } from '@/components/orcamentos/CardSimulacaoTaxasCartao';
import { ConstrutorPagamentoUniversal } from '@/components/orcamentos/ConstrutorPagamentoUniversal';
import {
  ApresentacaoComercialPremium,
  ResumoConfirmacaoAprovacaoPremium,
  resolverLogoOficialClinica,
} from '@/components/orcamentos/ApresentacaoComercialPremium';
import {
  type PropostaComercialCanonica,
  converterCondicaoLegadaParaPropostaV3,
  converterPropostaV3ParaCondicaoCompativel,
  reaisParaCentavos,
  validarPropostaComercial,
  gerarDescricaoEstruturadaProposta,
  aplicarDescontoOuAcrescimoProposta,
  ajustarValorFinalProposta,
  avaliarDescontoElevado,
  confirmarDescontoElevadoProposta,
  invalidarConfirmacaoDescontoElevado,
  formatarCentavos,
} from '@/utils/composicaoFinanceira';

const formatIsoDate = (d: Date) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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

interface ModalApresentarOrcamentoProps {
  isOpen: boolean;
  onClose: () => void;
  orcamento: Orcamento | null;
  patient?: any;
  onSalvarAlteracoes?: (novoOrcamento: Partial<Orcamento> & { itens: OrcamentoItem[] }) => Promise<void>;
  onAprovar?: (orcamentoAtualizado: Orcamento, lancarFinanceiro: boolean, darBaixaImediata: boolean) => Promise<void>;
  onGerarContrato?: (orcamento: Orcamento) => void;
  onBaixarPdf?: (orcamento: Orcamento) => void;
  onEnviarWhatsApp?: (orcamento: Orcamento) => void;
}

type AbaPagamento = 'a_vista_pix' | 'cartao_parcelado' | 'entrada_parcelas' | 'pix_parcelado' | 'personalizado';

export const ModalApresentarOrcamento: React.FC<ModalApresentarOrcamentoProps> = ({
  isOpen,
  onClose,
  orcamento,
  patient,
  onSalvarAlteracoes,
  onAprovar,
  onGerarContrato,
  onBaixarPdf,
  onEnviarWhatsApp,
}) => {
  const { configuracoes } = useConfiguracoes();
  const { configContrato } = useConfiguracoesContrato();
  const { user } = useAuth();

  const [isFullScreen, setIsFullScreen] = useState(false);
  const [modoTela, setModoTela] = useState<'administrativo' | 'presencial'>('administrativo');
  const [menuAcoesAberto, setMenuAcoesAberto] = useState(false);
  const [menuCompartilharAberto, setMenuCompartilharAberto] = useState(false);
  const [fotoAmpliadaPresencial, setFotoAmpliadaPresencial] = useState<FotoPlanejamento | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [aprovando, setAprovando] = useState(false);

  // Estados de Desconto e Valor (oculto por padrão conforme solicitação)
  const [desconto, setDesconto] = useState<number>(0);
  const [inputValorFinal, setInputValorFinal] = useState<string>('');
  const [mostrarDesconto, setMostrarDesconto] = useState(false);

  // Estados de Múltiplas Condições de Pagamento / Propostas de Negociação
  const [condicoes, setCondicoes] = useState<CondicaoPagamento[]>([]);
  const [condicaoSelecionadaId, setCondicaoSelecionadaId] = useState<string>('');
  const [mostrarMargemInterna, setMostrarMargemInterna] = useState(false);

  // Modal para Criar / Editar Condição de Negociação
  const [modalCondicaoOpen, setModalCondicaoOpen] = useState(false);
  const [condicaoEmEdicao, setCondicaoEmEdicao] = useState<Partial<CondicaoPagamento> | null>(null);

  // Opções de Aprovação
  const [mostrarOpcoesAprovacao, setMostrarOpcoesAprovacao] = useState(false);
  const [lancarFinanceiro, setLancarFinanceiro] = useState(true);
  const [darBaixaImediata, setDarBaixaImediata] = useState(false);

  // Estado para copiar PIX e QR ampliado
  const [copiouPix, setCopiouPix] = useState(false);
  const [qrCodeAmpliadoOpen, setQrCodeAmpliadoOpen] = useState(false);
  const [copiouLinkContrato, setCopiouLinkContrato] = useState(false);
  const [copiouLinkOrcamento, setCopiouLinkOrcamento] = useState(false);
  const [fotosPlanejamento, setFotosPlanejamento] = useState<FotoPlanejamento[]>([]);
  const [modalFotosOpen, setModalFotosOpen] = useState(false);
  const [uploadingFoto, setUploadingFoto] = useState(false);

  // Sincroniza dados do orçamento selecionado ao abrir
  useEffect(() => {
    if (orcamento) {
      setDesconto(orcamento.desconto || 0);
      setInputValorFinal(orcamento.total ? String(orcamento.total) : '');

      if (orcamento.fotosPlanejamento && Array.isArray(orcamento.fotosPlanejamento)) {
        setFotosPlanejamento(orcamento.fotosPlanejamento);
      } else {
        setFotosPlanejamento([]);
      }

      const parsed = parseCondicoesPagamento(orcamento.formasPagamento, orcamento.total || 0);
      if (parsed.length > 0) {
        setCondicoes(parsed);
        const sel = orcamento.status === 'aprovado' ? parsed.find((c) => c.selecionada) : undefined;
        setCondicaoSelecionadaId(sel ? sel.id : '');
      } else {
        const trio = gerarTrioPropostasSugeridas(orcamento.total || 0);
        setCondicoes(trio);
        setCondicaoSelecionadaId('');
      }
    }
  }, [orcamento, isOpen]);

  // Reseta menus ao abrir/fechar
  useEffect(() => {
    if (!isOpen) {
      setMenuAcoesAberto(false);
      setMenuCompartilharAberto(false);
      setFotoAmpliadaPresencial(null);
      setModoTela('administrativo');
    }
  }, [isOpen]);

  // Cálculos de subtotal e total (com normalização segura de nomes/valores)
  const itens = orcamento?.itens || [];
  const subtotal = useMemo(() => {
    const soma = itens.reduce((acc, i: any) => {
      if (i?.bonus) return acc;
      const unit = Number(i?.valor ?? i?.valorUnitario ?? i?.preco ?? 0);
      const qtd = Math.max(1, Number(i?.quantidade || 1));
      return acc + unit * qtd;
    }, 0);
    if (soma > 0) return soma;
    return Number(orcamento?.total || 0) + Number(orcamento?.desconto || 0);
  }, [itens, orcamento?.total, orcamento?.desconto]);

  const total = useMemo(() => {
    return Math.max(0, subtotal - (desconto || 0));
  }, [subtotal, desconto]);

  // Atualiza campo de desconto quando digita o valor final desejado
  const handleMudarValorFinal = (valorStr: string) => {
    setInputValorFinal(valorStr);
    const num = Number(valorStr.replace(/[^\d.,]/g, '').replace(',', '.'));
    if (isNaN(num) || num <= 0) {
      setDesconto(0);
      return;
    }
    if (num >= subtotal) {
      setDesconto(0);
    } else {
      const descCalculado = Math.max(0, Number((subtotal - num).toFixed(2)));
      setDesconto(descCalculado);
    }
  };

  // Aplica percentual rápido de desconto
  const aplicarDescontoPercentual = (perc: number) => {
    if (subtotal <= 0) return;
    if (perc === 0) {
      setDesconto(0);
      setInputValorFinal(String(subtotal));
      toast.info('Desconto removido. Valor integral mantido.');
      return;
    }
    const desc = Number(((subtotal * perc) / 100).toFixed(2));
    const valFinal = Number((subtotal - desc).toFixed(2));
    setDesconto(desc);
    setInputValorFinal(String(valFinal));
    toast.success(`Desconto de ${perc}% aplicado (-${formatMoney(desc)})! Novo total: ${formatMoney(valFinal)}`);
  };

  // Condição de pagamento ativa / selecionada pelo paciente
  const condicaoAtiva = useMemo(() => {
    if (!condicaoSelecionadaId) return null;
    return condicoes.find((c) => c.id === condicaoSelecionadaId) || null;
  }, [condicoes, condicaoSelecionadaId]);

  // Serializa texto das condições para salvar e para o contrato
  const formasPagamentoTexto = useMemo(() => {
    return serializarCondicoesPagamento(condicoes, condicaoSelecionadaId);
  }, [condicoes, condicaoSelecionadaId]);

  // Identifica se há PIX na forma escolhida e qual o valor alvo do PIX
  const { temPix, valorPixAlvo, labelPixAlvo } = useMemo(() => {
    if (!condicaoAtiva) return { temPix: false, valorPixAlvo: 0, labelPixAlvo: '' };

    if (condicaoAtiva.tipo === 'a_vista') {
      return {
        temPix: true,
        valorPixAlvo: condicaoAtiva.valorTotal || total,
        labelPixAlvo: 'Valor com Desconto à Vista',
      };
    }

    if (condicaoAtiva.tipo === 'entrada_saldo') {
      const isPix = !condicaoAtiva.metodoEntrada || condicaoAtiva.metodoEntrada === 'pix';
      if (isPix && (condicaoAtiva.valorEntrada || 0) > 0) {
        return {
          temPix: true,
          valorPixAlvo: condicaoAtiva.valorEntrada || 0,
          labelPixAlvo: 'Valor da Entrada via PIX',
        };
      }
    }

    if (condicaoAtiva.tipo === 'pix_parcelado') {
      const ent = condicaoAtiva.valorEntrada || 0;
      if (ent > 0) {
        return {
          temPix: true,
          valorPixAlvo: ent,
          labelPixAlvo: 'Valor da Entrada via PIX',
        };
      }
      const p = Math.max(1, condicaoAtiva.parcelas || 3);
      const valParc = (condicaoAtiva.valorTotal || total) / p;
      return {
        temPix: true,
        valorPixAlvo: valParc,
        labelPixAlvo: 'Valor da 1ª Parcela via PIX',
      };
    }

    if (/pix/i.test(condicaoAtiva.descricao || '')) {
      const matchV = (condicaoAtiva.descricao || '').match(/(?:r\$)?\s*([\d.,]+)/i);
      const val = matchV ? Number(matchV[1].replace(/\./g, '').replace(',', '.')) : total;
      return {
        temPix: true,
        valorPixAlvo: val || total,
        labelPixAlvo: 'Valor via PIX',
      };
    }

    return { temPix: false, valorPixAlvo: 0, labelPixAlvo: '' };
  }, [condicaoAtiva, total]);

  // Ações de gerenciamento de condições
  const handleSelecionarCondicao = (id: string) => {
    const novoId = condicaoSelecionadaId === id ? '' : id;
    setCondicaoSelecionadaId(novoId);
    setCondicoes((prev) =>
      prev.map((c) => ({
        ...c,
        selecionada: novoId ? c.id === novoId : false,
      }))
    );
    if (novoId) {
      const cond = condicoes.find((c) => c.id === novoId);
      toast.success(`"${cond?.titulo || 'Proposta'}" selecionada como condição escolhida!`);
    } else {
      toast.info('Seleção removida. Nenhuma opção marcada como escolhida.');
    }
  };

  const handleGerarTrioSugerido = () => {
    const trio = gerarTrioPropostasSugeridas(total);
    setCondicoes(trio);
    setCondicaoSelecionadaId('');
    toast.success('3 propostas de negociação geradas com base no total do orçamento!');
  };

  const handleRemoverCondicao = (id: string) => {
    if (condicoes.length <= 1) {
      toast.error('Mantenha pelo menos uma condição de pagamento no orçamento.');
      return;
    }
    const novas = condicoes.filter((c) => c.id !== id);
    setCondicoes(novas);
    if (condicaoSelecionadaId === id) {
      setCondicaoSelecionadaId(novas[0].id);
    }
    toast.info('Condição de negociação removida');
  };

  const handleAbrirNovaCondicao = () => {
    const baseCent = reaisParaCentavos(total);
    const prop = converterCondicaoLegadaParaPropostaV3(
      {
        id: String(Date.now()),
        titulo: `Opção ${condicoes.length + 1}: Cartão de crédito em 6x`,
        tipo: 'cartao',
        parcelas: 6,
        valorTotal: total,
        tipoCartao: 'credito',
      },
      baseCent
    );
    setCondicaoEmEdicao({
      id: prop.id,
      titulo: prop.titulo,
      tipo: 'cartao',
      parcelas: 6,
      valorTotal: total,
      tipoCartao: 'credito',
      destaque: false,
      selecionada: false,
      propostaV3: prop,
    });
    setModalCondicaoOpen(true);
  };

  const handleAbrirEditarCondicao = (c: CondicaoPagamento) => {
    const propostaV3 =
      c.propostaV3 || converterCondicaoLegadaParaPropostaV3(c, reaisParaCentavos(total || c.valorTotal || 0));
    setCondicaoEmEdicao({ ...c, propostaV3 });
    setModalCondicaoOpen(true);
  };

  const handleSalvarCondicaoEmEdicao = () => {
    if (!condicaoEmEdicao || !condicaoEmEdicao.titulo?.trim()) {
      toast.error('Informe um título para a condição (ex: Opção 1: PIX à vista).');
      return;
    }

    if (condicaoEmEdicao.propostaV3) {
      const propAtualizada: PropostaComercialCanonica = {
        ...condicaoEmEdicao.propostaV3,
        titulo: condicaoEmEdicao.titulo.trim(),
        recomendada: Boolean(condicaoEmEdicao.destaque ?? condicaoEmEdicao.propostaV3.recomendada),
      };
      const val = validarPropostaComercial(propAtualizada, {
        valorFinalOrcamentoCentavos: reaisParaCentavos(total),
        exigirConfirmacaoDescontoElevado: true,
        ignorarDivergenciaBaseSeAprovada: true,
      });
      if (!val.valido) {
        toast.error('Divergência na composição de pagamento', { description: val.erros[0] });
        return;
      }
      const compat = converterPropostaV3ParaCondicaoCompativel(propAtualizada) as CondicaoPagamento;
      const condFinal: CondicaoPagamento = {
        ...condicaoEmEdicao,
        ...compat,
        id: condicaoEmEdicao.id || propAtualizada.id,
        titulo: propAtualizada.titulo,
        descricao: gerarDescricaoEstruturadaProposta(propAtualizada),
        destaque: Boolean(propAtualizada.recomendada),
        selecionada: condicaoEmEdicao.selecionada ?? false,
        propostaV3: propAtualizada,
      };
      setCondicoes((prev) => {
        const idx = prev.findIndex((c) => c.id === condFinal.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = condFinal;
          return copy;
        }
        return [...prev, condFinal];
      });
      if (condFinal.selecionada) setCondicaoSelecionadaId(condFinal.id);
      setModalCondicaoOpen(false);
      setCondicaoEmEdicao(null);
      toast.success('Condição de pagamento salva!');
      return;
    }

    const isPersonalizadoComposto =
      (condicaoEmEdicao.tipo || 'personalizado') === 'personalizado' &&
      Array.isArray(condicaoEmEdicao.formasCompostas) &&
      condicaoEmEdicao.formasCompostas.length > 0;
    const descAuto = calcularDescricaoCondicao(condicaoEmEdicao, total);
    const condFinal: CondicaoPagamento = {
      ...condicaoEmEdicao,
      id: condicaoEmEdicao.id || String(Date.now()),
      titulo: condicaoEmEdicao.titulo.trim(),
      tipo: condicaoEmEdicao.tipo || 'personalizado',
      valorTotal: typeof condicaoEmEdicao.valorTotal === 'number' && condicaoEmEdicao.valorTotal > 0 ? condicaoEmEdicao.valorTotal : total,
      parcelas: isPersonalizadoComposto ? undefined : condicaoEmEdicao.parcelas,
      valorParcela: isPersonalizadoComposto ? undefined : condicaoEmEdicao.valorParcela,
      valorEntrada: isPersonalizadoComposto ? undefined : condicaoEmEdicao.valorEntrada,
      metodoEntrada: isPersonalizadoComposto ? undefined : condicaoEmEdicao.metodoEntrada,
      saldoTipoPrazo: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoTipoPrazo,
      saldoPrazoDias: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoPrazoDias,
      saldoParcelas: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoParcelas,
      saldoMetodo: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoMetodo,
      saldoValorParcela: isPersonalizadoComposto ? undefined : condicaoEmEdicao.saldoValorParcela,
      formasCompostas: isPersonalizadoComposto ? condicaoEmEdicao.formasCompostas : undefined,
      descricao: condicaoEmEdicao.descricao?.trim() || descAuto,
      destaque: !!condicaoEmEdicao.destaque,
      selecionada: condicaoEmEdicao.selecionada ?? false,
    };

    setCondicoes((prev) => {
      const idx = prev.findIndex((c) => c.id === condFinal.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = condFinal;
        return copy;
      }
      return [...prev, condFinal];
    });

    if (condFinal.selecionada) {
      setCondicaoSelecionadaId(condFinal.id);
    }

    setModalCondicaoOpen(false);
    setCondicaoEmEdicao(null);
    toast.success('Condição de pagamento salva!');
  };

  // Dados oficiais da clínica para o PIX
  const chavePixOficial =
    configContrato?.chavePix ||
    configuracoes?.telefone ||
    configuracoes?.cnpj ||
    '';
  const tipoChavePixOficial = configContrato?.tipoChavePix || 'telefone';
  const favorecidoPixOficial =
    configContrato?.favorecidoPix ||
    configuracoes?.nomeClinica ||
    'Clínica Odontológica';
  const cidadePixOficial = configContrato?.cidadeForoContrato || 'Maceió';

  // Gera o Payload Oficial Bacen com o valor em tempo real
  const payloadPix = useMemo(() => {
    if (!temPix || !chavePixOficial || valorPixAlvo <= 0) return '';
    return gerarPayloadPix({
      chave: chavePixOficial,
      tipoChave: tipoChavePixOficial,
      nomeFavorecido: favorecidoPixOficial,
      cidade: cidadePixOficial,
      valor: valorPixAlvo,
      descricao: `Orc #${orcamento?.id ? orcamento.id.slice(0, 8).toUpperCase() : ''}`.slice(0, 25),
    });
  }, [temPix, chavePixOficial, tipoChavePixOficial, favorecidoPixOficial, cidadePixOficial, valorPixAlvo, orcamento?.id]);

  const qrCodeUrl = useMemo(() => {
    if (payloadPix) {
      return gerarQrCodePixUrl(payloadPix, 280);
    }
    return chavePixOficial
      ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=4&data=${encodeURIComponent(chavePixOficial)}`
      : '';
  }, [payloadPix, chavePixOficial]);

  const qrCodeGrandeUrl = useMemo(() => {
    if (payloadPix) {
      return gerarQrCodePixUrl(payloadPix, 450);
    }
    return qrCodeUrl;
  }, [payloadPix, qrCodeUrl]);

  // Copia o código Copia e Cola
  const handleCopiarPix = () => {
    if (!payloadPix) {
      if (chavePixOficial) {
        navigator.clipboard.writeText(chavePixOficial);
        setCopiouPix(true);
        toast.success('Chave PIX da clínica copiada!');
        setTimeout(() => setCopiouPix(false), 2500);
      }
      return;
    }
    navigator.clipboard.writeText(payloadPix);
    setCopiouPix(true);
    toast.success(`Código PIX Copia e Cola (${formatMoney(valorPixAlvo)}) copiado com sucesso!`);
    setTimeout(() => setCopiouPix(false), 2500);
  };

  // Snapshot do contrato atualizado com as condições negociadas nesta tela
  const obterSnapshotContratoAtual = () => {
    if (!orcamento) return null;
    const orcAtualizado: Orcamento = {
      ...orcamento,
      desconto,
      total,
      formasPagamento: formasPagamentoTexto,
    };
    return mapearDadosContrato({
      patient,
      orcamento: orcAtualizado,
      configuracoes,
      configContrato,
      dadosRestauracoesPreexistentes: patient?.restauracoesPreexistentes,
    });
  };

  // Copia o link público seguro do orçamento online
  const handleCopiarLinkOrcamento = async () => {
    if (!orcamento) return;
    try {
      const res = await garantirOrcamentoPersistidoComToken(
        {
          ...orcamento,
          desconto,
          total,
          formasPagamento: formasPagamentoTexto,
          fotosPlanejamento,
          itens: orcamento.itens,
        },
        patient
      );

      if (res.link) {
        await copiarTextoParaClipboard(res.link);
        setCopiouLinkOrcamento(true);
        toast.success('Link do orçamento copiado com sucesso!', {
          description: 'Envie para o paciente visualizar a proposta e aprovar online.',
        });
        setTimeout(() => setCopiouLinkOrcamento(false), 2500);
      }
    } catch (e) {
      toast.error('Erro ao gerar link do orçamento.');
    }
  };

  // Envia proposta de orçamento e link seguro direto pelo WhatsApp
  const handleEnviarWhatsAppOrcamento = async () => {
    if (!orcamento) return;
    try {
      const res = await garantirOrcamentoPersistidoComToken(
        {
          ...orcamento,
          desconto,
          total,
          formasPagamento: formasPagamentoTexto,
          fotosPlanejamento,
          itens: orcamento.itens,
        },
        patient
      );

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
        `Olá, *${patient?.nome || 'Paciente'}*! Tudo bem?`,
        '',
        `Segue o orçamento oficial de tratamento da *${configuracoes?.nomeClinica || 'Clínica Odontológica'}*:`,
        `📋 *${orcamento.titulo}*`,
        '',
        ...orcamento.itens.map((i) => `• ${i.nome} ${i.quantidade > 1 ? `(${i.quantidade}x) ` : ''}— ${i.bonus ? '*Bônus*' : formatMoney(i.valor * i.quantidade)}`),
        !orcamento.ocultarValorTotal && desconto > 0 ? `Desconto especial: -${formatMoney(desconto)}` : null,
        !orcamento.ocultarValorTotal ? `*Valor Total: ${formatMoney(total)}*` : `_Opções terapêuticas alternativas — valores discriminados individualmente acima._`,
        '',
        !orcamento.ocultarValorTotal ? gerarTextoWhatsAppCondicoes(condicoes, total) : null,
      ];

      if (temPix && chavePixOficial) {
        linhas.push('');
        linhas.push(`✦ *Dados para Pagamento via PIX:*`);
        linhas.push(`• Chave: ${chavePixOficial}`);
        linhas.push(`• Titular: ${favorecidoPixOficial}`);
        if (valorPixAlvo > 0) {
          linhas.push(`• Valor (${labelPixAlvo}): ${formatMoney(valorPixAlvo)}`);
        }
      }

      if (res.link) {
        linhas.push('');
        linhas.push(`📱 *ACESSE O LINK PARA CONFERIR OS DETALHES E APROVAR SEU ORÇAMENTO:*`);
        linhas.push(`Clique no link abaixo pelo seu celular para escolher a forma de pagamento e aprovar:`);
        linhas.push(`👉 ${res.link}`);
      }

      linhas.push('');
      linhas.push('Qualquer dúvida estamos à sua inteira disposição!');

      openWhatsApp(tel, linhas.filter(Boolean).join('\n'));
      toast.success('Abrindo WhatsApp com a proposta do orçamento!');
    } catch (e) {
      toast.error('Erro ao gerar mensagem para o WhatsApp.');
    }
  };

  // Abre a página pública do orçamento em nova aba para visualizar exatamente como o paciente vê
  const handleVisualizarComoPaciente = async () => {
    if (!orcamento) return;
    try {
      const res = await garantirOrcamentoPersistidoComToken(
        {
          ...orcamento,
          desconto,
          total,
          formasPagamento: formasPagamentoTexto,
          fotosPlanejamento,
          itens: orcamento.itens,
        },
        patient
      );

      if (res.link) {
        window.open(res.link, '_blank');
      }
    } catch (e) {
      toast.error('Erro ao abrir visualização como paciente.');
    }
  };

  // Copia o link público e auto-contido de assinatura digital do contrato (somente quando solicitado explicitamente)
  const handleCopiarLinkContrato = async () => {
    const snap = obterSnapshotContratoAtual();
    if (!snap) {
      toast.error('Não foi possível gerar o link do contrato.');
      return;
    }
    // Geração instantânea (0ms) e cópia imediata garantida no clipboard
    const link = gerarLinkAssinaturaContrato(snap, orcamento?.id);
    const copiou = await copiarTextoParaClipboard(link);
    if (copiou) {
      setCopiouLinkContrato(true);
      toast.success('Link de assinatura do contrato copiado com sucesso!', {
        description: 'Envie para o paciente assinar pelo celular.',
      });
      setTimeout(() => setCopiouLinkContrato(false), 2500);
    } else {
      toast.error('Não foi possível copiar o link automaticamente.');
    }
  };

  // Upload e gerenciamento de fotos de planejamento vinculadas ao orçamento
  const handleUploadFotoPlanejamento = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !orcamento) return;
    try {
      setUploadingFoto(true);
      const ext = file.name.split('.').pop();
      const fileName = `${patient?.id || 'geral'}/planejamento_${Date.now()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from('documentos-pacientes')
        .upload(fileName, file);

      if (upErr) throw upErr;

      const { data: urlData } = supabase.storage
        .from('documentos-pacientes')
        .getPublicUrl(fileName);

      const novaFoto: FotoPlanejamento = {
        id: String(Date.now()),
        url: urlData.publicUrl,
        storagePath: fileName,
        titulo: file.name.replace(/\.[^/.]+$/, ''),
        descricao: '',
        tipo: 'planejamento',
        autorizada: true,
        criadaEm: new Date().toISOString(),
      };

      const novasFotos = [...fotosPlanejamento, novaFoto];
      setFotosPlanejamento(novasFotos);

      if (orcamento.id) {
        await supabase
          .from('orcamentos')
          .update({
            fotos_planejamento: novasFotos as never,
            atualizado_em: new Date().toISOString(),
          })
          .eq('id', orcamento.id);
      }

      toast.success('Foto de planejamento adicionada com sucesso!');
    } catch (err: any) {
      console.error(err);
      toast.error('Erro ao enviar imagem: ' + (err.message || ''));
    } finally {
      setUploadingFoto(false);
    }
  };

  const handleToggleAutorizacaoFoto = async (fotoId: string) => {
    const atualizadas = fotosPlanejamento.map((f) =>
      f.id === fotoId ? { ...f, autorizada: !f.autorizada } : f
    );
    setFotosPlanejamento(atualizadas);
    if (orcamento?.id) {
      await supabase
        .from('orcamentos')
        .update({
          fotos_planejamento: atualizadas as never,
          atualizado_em: new Date().toISOString(),
        })
        .eq('id', orcamento.id);
    }
    toast.info('Autorização da imagem atualizada.');
  };

  const handleRemoverFoto = async (fotoId: string) => {
    const filtradas = fotosPlanejamento.filter((f) => f.id !== fotoId);
    setFotosPlanejamento(filtradas);
    if (orcamento?.id) {
      await supabase
        .from('orcamentos')
        .update({
          fotos_planejamento: filtradas as never,
          atualizado_em: new Date().toISOString(),
        })
        .eq('id', orcamento.id);
    }
    toast.info('Foto removida do planejamento.');
  };

  // Salvar alterações de desconto e formas de pagamento
  const handleSalvarCondicoes = async () => {
    if (!orcamento || !onSalvarAlteracoes) return;
    try {
      setSalvando(true);
      await onSalvarAlteracoes({
        id: orcamento.id,
        titulo: orcamento.titulo,
        itens: orcamento.itens,
        desconto,
        formasPagamento: formasPagamentoTexto,
        status: orcamento.status,
      });
      toast.success('Condições do orçamento atualizadas com sucesso!');
    } catch (err: any) {
      console.error(err);
      toast.error('Erro ao salvar condições');
    } finally {
      setSalvando(false);
    }
  };

  // Enviar como nova proposta comercial revisada (incrementa versão)
  const handleEnviarNovaProposta = async () => {
    if (!orcamento) return;
    try {
      setSalvando(true);
      const res = await enviarNovaPropostaOrcamento({
        orcamentoId: orcamento.id,
        novosItens: orcamento.itens,
        novoDesconto: desconto,
        novasFormasPagamento: formasPagamentoTexto,
        usuarioNome: configuracoes?.dentistaResponsavel || 'Clínica',
        motivoAjuste: 'Nova proposta comercial formalizada na apresentação',
      });

      if (res.ok) {
        toast.success(`Nova proposta (Versão ${res.novaVersao}) enviada com sucesso!`, {
          description: 'O paciente já pode acessar o mesmo link e aprovar as novas condições.',
        });

        const tel = patient?.telefone?.trim() || '';
        if (tel) {
          const primNome = patient?.nome ? patient.nome.split(' ')[0] : 'tudo bem';
          const msg = `Olá, ${primNome}! Atualizamos sua proposta de tratamento com novas condições. Você pode conferir os detalhes e aprovar online através do link: ${res.link}`;
          openWhatsApp(tel, msg);
        }

        if (onSalvarAlteracoes) {
          await onSalvarAlteracoes({
            id: orcamento.id,
            titulo: orcamento.titulo,
            itens: orcamento.itens,
            desconto,
            formasPagamento: formasPagamentoTexto,
            status: 'nova_proposta_enviada',
            versao: res.novaVersao,
          });
        }
        onClose();
      } else {
        toast.error(res.error || 'Erro ao enviar nova proposta.');
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Erro ao processar nova proposta');
    } finally {
      setSalvando(false);
    }
  };

  // Aprovação imediata com o paciente na sala
  const handleConfirmarAprovacao = async () => {
    if (!orcamento || !onAprovar) return;
    try {
      setAprovando(true);
      const { condicaoEscolhida, formasPagamentoFinal } = filtrarApenasCondicaoEscolhida(condicoes, condicaoSelecionadaId);

      const subtotalItens = (orcamento.itens || []).reduce((acc: number, it: any) => acc + (Number(it.valor || 0) * Number(it.quantidade || 1)), 0);
      let totalFinal = total;
      let descontoFinal = desconto;

      if (typeof condicaoEscolhida?.valorTotal === 'number' && condicaoEscolhida.valorTotal > 0) {
        totalFinal = condicaoEscolhida.valorTotal;
        descontoFinal = Math.max(0, Number((subtotalItens - totalFinal).toFixed(2)));
      }

      const orcamentoAtualizado: Orcamento = {
        ...orcamento,
        desconto: descontoFinal,
        total: totalFinal,
        formasPagamento: formasPagamentoFinal,
        condicaoEscolhida,
        status: 'aprovado',
      };

      if (onSalvarAlteracoes) {
        await onSalvarAlteracoes({
          id: orcamento.id,
          titulo: orcamento.titulo,
          itens: orcamento.itens,
          desconto: descontoFinal,
          formasPagamento: formasPagamentoFinal,
          condicaoEscolhida,
          status: 'aprovado',
        });
      }

      await onAprovar(orcamentoAtualizado, lancarFinanceiro, darBaixaImediata);
      toast.success('Orçamento APROVADO com sucesso com o paciente!');
      setMostrarOpcoesAprovacao(false);
      onClose();
    } catch (err: any) {
      console.error(err);
      toast.error('Erro ao aprovar orçamento');
    } finally {
      setAprovando(false);
    }
  };

  if (!orcamento) return null;

  const isAprovado = orcamento.status === 'aprovado';
  const fotosAutorizadasPresencial = fotosPlanejamento.filter((f) => f.autorizada !== false);
  const logoOficial = resolverLogoOficialClinica(configuracoes?.logoUrl);

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          position="center"
          className={cn(
            'transition-all duration-200 overflow-hidden flex flex-col p-0 gap-0',
            modoTela === 'presencial'
              ? '!fixed !inset-0 !left-0 !top-0 !right-0 !bottom-0 !translate-x-0 !translate-y-0 !w-screen !max-w-[100vw] !h-screen !max-h-screen !rounded-none !border-0 !p-0 bg-[#F6F1E7] [&>button.absolute]:hidden'
              : isFullScreen
                ? '!fixed !inset-0 !left-0 !top-0 !right-0 !bottom-0 !translate-x-0 !translate-y-0 !w-screen !max-w-[100vw] !h-screen !max-h-screen !rounded-none border-border bg-background'
                : 'max-w-5xl w-[95vw] max-h-[92vh] rounded-2xl shadow-2xl border-border bg-background'
          )}
        >
          {modoTela === 'presencial' ? (
            <div className="flex-1 overflow-y-auto h-full w-full">
              <ApresentacaoComercialPremium
                modo="presencial"
                tituloPlano={orcamento.titulo || 'Plano de Tratamento Odontológico'}
                pacienteNome={patient?.nome || orcamento.pacienteNome || ''}
                clinica={{
                  nome: configuracoes?.nomeClinica || 'Dra. Rosângela Duracenski — Odontologia Estética',
                  logoUrl: configuracoes?.logoUrl || null,
                  dentistaResponsavel: (configuracoes as any)?.dentistaResponsavel || 'Dra. Rosângela Santos Pereira',
                  cro: (configuracoes as any)?.cro || 'CRO-AL 06267',
                  telefone: configuracoes?.telefone || null,
                  email: configuracoes?.email || null,
                }}
                itens={itens}
                subtotal={subtotal}
                descontoGeral={desconto}
                totalBase={total}
                ocultarValorTotal={orcamento.ocultarValorTotal}
                validade={orcamento.validade || null}
                observacoes={orcamento.observacoes || null}
                versao={orcamento.versao}
                status={orcamento.status}
                condicoes={condicoes}
                condicaoSelecionadaId={condicaoSelecionadaId}
                condicaoAprovadaId={orcamento.condicaoEscolhida?.id || null}
                fotosAutorizadas={fotosAutorizadasPresencial}
                onSelecionarCondicao={(id) => !isAprovado && handleSelecionarCondicao(id)}
                onIniciarTratamento={() => {
                  if (!condicaoAtiva) {
                    toast.info('Selecione uma condição de pagamento antes de iniciar o tratamento.');
                    return;
                  }
                  setMostrarOpcoesAprovacao(true);
                }}
                onAbrirFoto={(foto) => setFotoAmpliadaPresencial(foto)}
                onAbrirPix={(cond) => {
                  handleSelecionarCondicao(cond.id);
                  setQrCodeAmpliadoOpen(true);
                }}
                barraSuperiorDiscreta={
                  <div className="mx-auto max-w-5xl px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      data-testid="btn-voltar-modo-admin"
                      onClick={() => setModoTela('administrativo')}
                      className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors hover:bg-[#EFE6D6]"
                      style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD2BC', color: '#463C30' }}
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Voltar ao modo administrativo
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="hidden sm:inline text-[11px] font-medium" style={{ color: '#8A7D6B' }}>
                        Apresentação presencial
                      </span>
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[#EFE6D6]"
                        style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD2BC', color: '#463C30' }}
                      >
                        Fechar
                      </button>
                    </div>
                  </div>
                }
              />
            </div>
          ) : (
            <>
              {/* MODO ADMINISTRATIVO — Topo limpo com identidade oficial */}
              <div className="bg-card dark:bg-card/95 border-b border-border/80 px-5 sm:px-6 py-4 flex-shrink-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-8">
                  <div className="flex items-center gap-3.5">
                    <div className="h-11 px-2 rounded-xl bg-[#FAF6EE] border border-[#E4D7C1] flex items-center justify-center shrink-0 shadow-xs">
                      <img
                        src={logoOficial}
                        alt="Dra. Rosângela Duracenski"
                        className="h-8 w-auto max-w-[120px] object-contain"
                      />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground bg-muted/60 px-2 py-0.5 rounded-md border border-border/40">
                          Gerenciamento da Proposta
                        </span>
                        {(orcamento.versao || 1) > 1 && (
                          <Badge variant="outline" className="text-[10px] font-bold px-2 py-0.5 bg-primary/10 text-primary border-primary/20">
                            v{orcamento.versao}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] font-semibold py-0.5 px-2 capitalize',
                            isAprovado
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                              : orcamento.status === 'ajuste_solicitado'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 font-bold'
                                : orcamento.status === 'nova_proposta_enviada'
                                  ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border border-indigo-500/30 font-bold'
                                  : 'bg-muted text-muted-foreground'
                          )}
                        >
                          {orcamento.status || 'rascunho'}
                        </Badge>
                      </div>

                      <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground truncate">
                        {orcamento.titulo || 'Plano de Tratamento Odontológico'}
                      </h2>

                      <div className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                        <span>
                          Paciente:{' '}
                          <strong className="text-foreground font-semibold">
                            {patient?.nome || orcamento.pacienteNome || 'Não informado'}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Atalho imediato para Apresentação Presencial em Tela Cheia */}
                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <Button
                      type="button"
                      size="sm"
                      data-testid="btn-entrar-modo-presencial-topo"
                      onClick={() => setModoTela('presencial')}
                      className="h-9 px-3.5 text-xs font-semibold gap-1.5 rounded-full bg-[#262018] hover:bg-[#19150F] text-[#FAF6EE] shadow-xs"
                    >
                      <Presentation className="h-3.5 w-3.5 text-[#D9BC84]" />
                      Apresentar ao paciente
                    </Button>
                  </div>
                </div>
              </div>

              {/* Banner de Ajuste Solicitado se houver */}
              {orcamento.status === 'ajuste_solicitado' && (
                <div className="mx-4 sm:mx-6 mt-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-950 dark:text-amber-200 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>Ajuste Solicitado pelo Paciente:</strong> Revise descontos ou condições e envie uma nova proposta.
                    </span>
                  </div>
                  <Button
                    size="sm"
                    onClick={handleEnviarNovaProposta}
                    disabled={salvando}
                    className="h-7 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold gap-1 shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Enviar Nova Proposta (v{(orcamento.versao || 1) + 1})
                  </Button>
                </div>
              )}

              {/* Corpo Rolável */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
                {/* 1. Procedimentos e Plano de Tratamento */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <h3 className="font-bold text-sm sm:text-base text-foreground flex items-center gap-2">
                      <FileText className="h-4 w-4 text-primary" />
                      Procedimentos Inclusos no Tratamento
                    </h3>
                    <span className="text-xs text-muted-foreground font-medium">
                      {itens.length} {itens.length === 1 ? 'item' : 'itens planejados'}
                    </span>
                  </div>

                  <div className="border rounded-xl overflow-hidden shadow-xs bg-card">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-muted/70 text-muted-foreground font-semibold text-left border-b">
                        <tr>
                          <th className="p-3 w-12 text-center">#</th>
                          <th className="p-3">Procedimento</th>
                          <th className="p-3 text-center">Qtd.</th>
                          <th className="p-3 text-right">Valor Unit.</th>
                          <th className="p-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {itens.map((item: any, idx) => {
                          const nomeProc =
                            String(item?.nome || item?.procedimento || '').trim() ||
                            String(item?.descricao || '').trim() ||
                            'Procedimento planejado';
                          const unitVal = Number(item?.valor ?? item?.valorUnitario ?? item?.preco ?? 0);
                          const qtdItem = Math.max(1, Number(item?.quantidade || 1));
                          return (
                            <tr key={idx} className="hover:bg-muted/30 transition-colors">
                              <td className="p-3 text-center font-bold text-muted-foreground">{idx + 1}</td>
                              <td className="p-3 font-semibold text-foreground">{nomeProc}</td>
                              <td className="p-3 text-center text-muted-foreground font-medium">{qtdItem}x</td>
                              <td className="p-3 text-right text-muted-foreground tabular-nums whitespace-nowrap">
                                {item?.bonus ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Bônus</span>
                                ) : (
                                  formatMoney(unitVal)
                                )}
                              </td>
                              <td className="p-3 text-right font-bold text-foreground tabular-nums whitespace-nowrap">
                                {item?.bonus ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                                    Bônus
                                  </span>
                                ) : (
                                  formatMoney(unitVal * qtdItem)
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {orcamento.observacoes && (
                    <div className="p-3 rounded-xl bg-muted/40 border border-border/70 text-xs text-foreground/90">
                      <span className="font-semibold block mb-0.5 text-foreground">
                        Observações Clínicas e Orientações:
                      </span>
                      {orcamento.observacoes}
                    </div>
                  )}
                </div>

                {/* 2. Resumo de Investimento & Negociação Oculta */}
                <div className="rounded-2xl border border-border/80 bg-card overflow-hidden shadow-xs">
                  {/* Barra Principal do Investimento */}
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-card via-card to-muted/20">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {orcamento.ocultarValorTotal ? 'Proposta com Opções Alternativas' : 'Investimento Total do Tratamento'}
                        </span>
                        {orcamento.ocultarValorTotal && (
                          <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20 font-medium">
                            Multi-Opções do Mesmo Protocolo
                          </Badge>
                        )}
                        {!orcamento.ocultarValorTotal && desconto > 0 && (
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 font-medium">
                            Condição Especial Aplicada
                          </Badge>
                        )}
                      </div>

                      {orcamento.ocultarValorTotal ? (
                        <div className="space-y-1 py-1">
                          <span className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
                            Valores Discriminados por Opção
                          </span>
                          <p className="text-xs text-muted-foreground">
                            Total cumulativo oculto para que o paciente decida e selecione uma das opções alternativas planejadas.
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-baseline gap-3 flex-wrap">
                            <span className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
                              {formatMoney(total)}
                            </span>
                            {desconto > 0 && (
                              <div className="text-xs text-muted-foreground flex items-center gap-1.5 font-medium">
                                <span className="line-through">{formatMoney(subtotal)}</span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                  (-{formatMoney(desconto)})
                                </span>
                              </div>
                            )}
                          </div>

                          <p className="text-xs text-muted-foreground">
                            Inclui todos os {itens.length} {itens.length === 1 ? 'procedimento clínico planejado' : 'procedimentos clínicos planejados'} para o paciente.
                          </p>
                        </>
                      )}
                    </div>

                    {/* Gatilho Discreto para Expandir Negociação / Desconto */}
                    <div className="flex items-center gap-2 self-start sm:self-center">
                      {desconto > 0 && !mostrarDesconto && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => aplicarDescontoPercentual(0)}
                          className="h-8 px-2.5 text-xs text-muted-foreground hover:text-destructive"
                          title="Remover desconto aplicado"
                        >
                          Remover Desconto
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setMostrarDesconto(!mostrarDesconto)}
                        className={cn(
                          'h-8 px-3 text-xs gap-1.5 transition-all border-border/70',
                          mostrarDesconto
                            ? 'bg-muted text-foreground border-border'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                        )}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>{mostrarDesconto ? 'Fechar Negociação' : 'Condição Especial / Desconto'}</span>
                        {mostrarDesconto ? (
                          <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                        )}
                      </Button>
                    </div>
                  </div>

                  {/* Gaveta Expansível de Negociação / Descontos (Apenas visível se o profissional abrir) */}
                  {mostrarDesconto && (
                    <div className="p-4 sm:p-5 border-t border-border/70 bg-muted/30 animate-in slide-in-from-top-2 duration-200 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Tag className="h-4 w-4 text-primary" />
                          <span className="text-xs font-bold text-foreground">
                            Painel Interno de Negociação
                          </span>
                          <span className="text-[11px] text-muted-foreground hidden sm:inline">
                            (Ajuste valores e condições somente se necessário)
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setMostrarDesconto(false)}
                          className="h-7 text-xs text-muted-foreground hover:text-foreground"
                        >
                          Concluir Ajuste
                        </Button>
                      </div>

                      {/* Chips Rápidos */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Descontos rápidos pré-definidos:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {[0, 5, 8, 10, 15, 20].map((perc) => (
                            <Button
                              key={perc}
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => aplicarDescontoPercentual(perc)}
                              className={cn(
                                'h-7 px-2.5 text-xs font-semibold rounded-lg transition-all',
                                perc === 0
                                  ? 'border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                                  : 'border-border/80 text-foreground hover:border-primary/50 hover:bg-primary/5'
                              )}
                            >
                              {perc === 0 ? 'Sem Desconto (Integral)' : `${perc}% OFF`}
                            </Button>
                          ))}
                        </div>
                      </div>

                      {/* Entradas Manuais */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Desconto em Reais (R$)</Label>
                          <CampoMoedaBRL
                            maxCentavos={Math.round(subtotal * 100)}
                            valueReais={desconto}
                            vazioQuandoZero={true}
                            onChangeReais={(val) => {
                              const safeVal = Math.max(0, Math.min(subtotal, val));
                              setDesconto(safeVal);
                              setInputValorFinal(String(Math.max(0, Number((subtotal - safeVal).toFixed(2)))));
                            }}
                            placeholder="0,00"
                            className="h-9 font-bold text-foreground"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Ou Digite o Valor Final Desejado (R$)</Label>
                          <CampoMoedaBRL
                            maxCentavos={Math.round(subtotal * 100)}
                            valueReais={inputValorFinal || subtotal}
                            onChangeReais={(val) => handleMudarValorFinal(String(val))}
                            placeholder={formatMoney(subtotal)}
                            className="h-9 font-bold text-foreground"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Propostas & Condições de Pagamento / Negociação */}
                <div className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-card space-y-4 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="font-bold text-sm sm:text-base text-foreground flex items-center gap-2">
                        {orcamento?.status === 'aprovado' ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            Condição de Pagamento Aprovada
                            <Badge className="bg-emerald-600 text-white text-[11px] font-semibold">
                              Opção Contratada
                            </Badge>
                          </>
                        ) : (
                          <>
                            <Wallet className="h-4 w-4 text-primary" />
                            Condições & Propostas de Negociação
                            <Badge variant="outline" className="text-[11px] font-normal border-primary/30 text-primary">
                              {condicoes.length} {condicoes.length === 1 ? 'opção' : 'opções'} de pagamento
                            </Badge>
                          </>
                        )}
                      </h4>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {orcamento?.status === 'aprovado'
                          ? 'Este orçamento já se encontra aprovado, exibindo exclusivamente a condição de pagamento contratada pelo paciente.'
                          : 'Apresente e compare condições diferentes para o paciente escolher na consulta (ex.: À Vista com desconto, Entrada facilitada, Parcelado).'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {orcamento?.status !== 'aprovado' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleGerarTrioSugerido}
                          className="h-8 text-xs gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                          title="Gera automaticamente 3 opções recomendadas: À Vista com 10% OFF, Entrada Facilitada + 5x, e 10x sem juros"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Sugerir 3 Opções Rápidas
                        </Button>
                      )}
                      {mostrarMargemInterna && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setMostrarMargemInterna(false)}
                          className="h-8 text-xs gap-1.5 font-semibold bg-amber-600 hover:bg-amber-700 text-white border-amber-600 shadow-xs"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          Ocultar margem interna
                        </Button>
                      )}
                      {orcamento?.status !== 'aprovado' && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleAbrirNovaCondicao}
                          className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 font-medium"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Nova Condição
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Grid de Cards de Propostas de Negociação */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {condicoes.map((c, index) => {
                      const isAprovado = orcamento?.status === 'aprovado';
                      const isSelected = c.id === condicaoSelecionadaId;

                      // Se o orçamento já foi formalmente aprovado, exibe exclusivamente a condição escolhida pelo paciente
                      if (isAprovado && condicaoSelecionadaId && !isSelected) {
                        return null;
                      }
                      const isAVista = c.tipo === 'a_vista';
                      const isEntrada = c.tipo === 'entrada_saldo';
                      const isCartao = c.tipo === 'cartao';
                      const isPixParc = c.tipo === 'pix_parcelado';

                      return (
                        <div
                          key={c.id || index}
                          className={cn(
                            'rounded-2xl border p-4 transition-all relative flex flex-col justify-between gap-3 text-xs',
                            isSelected
                              ? 'border-emerald-500 bg-emerald-500/5 dark:bg-emerald-950/20 shadow-md ring-2 ring-emerald-500/20'
                              : 'border-border/80 bg-background hover:border-primary/40 hover:bg-muted/20'
                          )}
                        >
                          {/* Topo do Card */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={cn(
                                    'px-2 py-0.5 rounded-full font-bold text-[10px]',
                                    isSelected
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-muted text-muted-foreground'
                                  )}
                                >
                                  Opção {index + 1}
                                </span>
                                {(c.destaque || c.propostaV3?.recomendada) && (
                                  <span className="px-2 py-0.5 rounded-full font-semibold text-[10px] bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1">
                                    ★ Condição recomendada
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleAbrirEditarCondicao(c)}
                                  className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                  title="Editar esta condição"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {condicoes.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoverCondicao(c.id)}
                                    className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                    title="Remover esta condição"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Título da Opção */}
                            <h5 className="font-bold text-sm text-foreground leading-snug">
                              {c.titulo}
                            </h5>

                            {/* Destaque Visual de Valores */}
                            <div className="p-3 rounded-xl bg-card border border-border/70 space-y-2">
                              {/* Barra do Valor Total da Forma */}
                              {(() => {
                                const vTotalCond = typeof c.valorTotal === 'number' && c.valorTotal > 0 ? c.valorTotal : total;
                                const diff = total - vTotalCond;
                                const temDesc = diff > 0.01;
                                const pDesc = temDesc ? Math.round((diff / total) * 100) : 0;
                                return (
                                  <div className="flex items-center justify-between pb-1.5 border-b border-border/50">
                                    <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1">
                                      <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
                                      Valor Total da Forma:
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                                        {formatMoney(vTotalCond)}
                                      </span>
                                      {temDesc && (
                                        <span className="text-[10px] font-bold text-emerald-600 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/30">
                                          -{pDesc}% OFF
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })()}

                              {isAVista ? (
                                <div>
                                  <span className="text-[10px] text-muted-foreground block">Valor à vista:</span>
                                  <div className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                                    {formatMoney(c.valorTotal || total)}
                                  </div>
                                  {(c.descontoPercentual || 0) > 0 && (
                                    <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-none font-semibold text-[10px] mt-0.5">
                                      Economia de {formatMoney(c.descontoValor || (total * (c.descontoPercentual || 0)) / 100)} ({c.descontoPercentual}% OFF)
                                    </Badge>
                                  )}
                                </div>
                              ) : isEntrada ? (
                                <div>
                                  <div className="flex justify-between items-baseline">
                                    <span className="text-[10px] text-muted-foreground">Entrada + Saldo:</span>
                                  </div>
                                  <div className="text-base sm:text-lg font-extrabold text-foreground">
                                    Entrada: {formatMoney(c.valorEntrada || 0)}
                                  </div>
                                  <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                    + {c.saldoParcelas || 1}x de {formatMoney(c.saldoValorParcela || (Math.max(0, (c.valorTotal || total) - (c.valorEntrada || 0)) / (c.saldoParcelas || 1)))}
                                  </div>
                                </div>
                              ) : isCartao ? (
                                <div>
                                  <span className="text-[10px] text-muted-foreground block">Parcelado no Cartão:</span>
                                  <div className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                                    {c.parcelas || 1}x de {formatMoney(c.valorParcela || (c.valorTotal || total) / (c.parcelas || 1))}
                                  </div>
                                  <span className="text-[10px] text-muted-foreground block mt-0.5">
                                    Sem juros (Total: {formatMoney(c.valorTotal || total)})
                                  </span>
                                </div>
                              ) : isPixParc ? (
                                <div>
                                  <span className="text-[10px] text-muted-foreground block">PIX Parcelado:</span>
                                  <div className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                                    {c.parcelas || 3}x de {formatMoney((c.valorTotal || total) / (c.parcelas || 3))}
                                  </div>
                                  <span className="text-[10px] text-muted-foreground block mt-0.5">
                                    Vencimento mensal todo dia {c.diaVencimento || 10}
                                  </span>
                                </div>
                              ) : (
                                <div>
                                  <span className="text-[10px] text-muted-foreground block">Condição especial:</span>
                                  <div className="text-lg font-bold text-foreground">
                                    {formatMoney(c.valorTotal || total)}
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Descrição legível */}
                            <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-3">
                              {c.descricao}
                            </p>

                            {/* Visão Interna Confidencial do Líquido do Cartão para a Clínica (Ativada pelo Toggle) */}
                            {mostrarMargemInterna && (
                              <BadgeLiquidoInternoCartao condicao={c} totalBase={total} />
                            )}
                          </div>

                          {/* Botão de Selecionar Proposta */}
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleSelecionarCondicao(c.id)}
                            variant={isSelected ? 'default' : 'outline'}
                            className={cn(
                              'w-full h-8 text-xs font-bold gap-1.5 transition-all',
                              isSelected
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                                : 'border-border/80 hover:bg-primary/10 hover:text-primary hover:border-primary/50'
                            )}
                          >
                            {isSelected ? (
                              <>
                                <CheckCircle2 className="h-4 w-4" />
                                Proposta Escolhida pelo Paciente
                              </>
                            ) : (
                              <>
                                Escolher esta Proposta
                                <ArrowRight className="h-3 w-3 opacity-70" />
                              </>
                            )}
                          </Button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Barra da Condição Escolhida Atual */}
                  {condicaoAtiva && (
                    <div className="rounded-xl bg-muted/40 border border-border/70 p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                        <div>
                          <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                            Condição Selecionada para Fechamento & Contrato:
                          </span>
                          <strong className="text-foreground text-xs sm:text-sm">
                            {condicaoAtiva.titulo}
                          </strong>
                          <span className="text-muted-foreground ml-2 hidden sm:inline">
                            — {condicaoAtiva.descricao}
                          </span>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleAbrirEditarCondicao(condicaoAtiva)}
                        className="h-7 text-xs text-primary hover:text-primary gap-1 shrink-0"
                      >
                        <Pencil className="h-3 w-3" /> Ajustar Detalhes
                      </Button>
                    </div>
                  )}
                </div>

                {/* 4. Card do QR Code PIX em Tempo Real se a forma for PIX */}
                {temPix && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-muted/20 border border-border/80 shadow-xs flex flex-col sm:flex-row items-center gap-5">
                    <div className="bg-white p-2.5 rounded-xl border border-border shadow-xs shrink-0 text-center">
                      <img
                        src={qrCodeUrl}
                        alt="QR Code PIX Bacen"
                        className="w-36 h-36 sm:w-40 sm:h-40 block mx-auto rounded"
                      />
                      <button
                        type="button"
                        onClick={() => setQrCodeAmpliadoOpen(true)}
                        className="text-[10px] text-muted-foreground hover:text-foreground font-semibold block mt-1.5 transition-colors"
                      >
                        🔍 Clique p/ Ampliar
                      </button>
                    </div>

                    <div className="flex-1 space-y-2 text-center sm:text-left">
                      <div className="flex items-center gap-2 justify-center sm:justify-start">
                        <span className="p-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          <QrCode className="h-4 w-4" />
                        </span>
                        <span className="font-bold text-sm text-foreground">
                          QR Code Oficial Bacen — {labelPixAlvo}
                        </span>
                      </div>

                      <div className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                        {formatMoney(valorPixAlvo)}
                      </div>

                      <div className="text-xs text-muted-foreground space-y-0.5">
                        <p>Chave PIX: <strong className="font-mono text-foreground">{chavePixOficial || 'Sob consulta'}</strong></p>
                        <p>Favorecido: <strong className="text-foreground">{favorecidoPixOficial}</strong></p>
                      </div>

                      <p className="text-[11px] text-muted-foreground pt-0.5">
                        O paciente pode apontar a câmera do celular agora mesmo para efetuar o pagamento.
                      </p>

                      <div className="flex flex-wrap gap-2 pt-1 justify-center sm:justify-start">
                        <Button
                          size="sm"
                          onClick={handleCopiarPix}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs gap-1.5"
                        >
                          {copiouPix ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiouPix ? 'Código PIX Copiado!' : 'Copiar Código Copia e Cola'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setQrCodeAmpliadoOpen(true)}
                          className="border-border text-foreground hover:bg-muted text-xs gap-1"
                        >
                          <Maximize2 className="h-3.5 w-3.5" /> Tela Cheia
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Rodapé Administrativo Compacto e Organizado (3 ações principais + menu secundário) */}
              <div
                data-testid="rodape-admin-compacto"
                className="bg-card border-t border-border/80 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0 relative"
              >
                {/* 3 Ações Principais + Menu Organizado de Ações Secundárias */}
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="btn-admin-salvar-alteracoes"
                    onClick={handleSalvarCondicoes}
                    disabled={salvando}
                    className="h-9 px-3 text-xs font-medium border-border/80"
                  >
                    Salvar alterações
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    data-testid="btn-admin-apresentar-paciente"
                    onClick={() => {
                      setMenuAcoesAberto(false);
                      setMenuCompartilharAberto(false);
                      setModoTela('presencial');
                    }}
                    className="h-9 px-3.5 text-xs font-semibold gap-1.5 bg-[#262018] hover:bg-[#19150F] text-[#FAF6EE]"
                  >
                    <Presentation className="h-3.5 w-3.5 text-[#D9BC84]" />
                    Apresentar ao paciente
                  </Button>

                  {/* Compartilhar proposta (Popover organizado) */}
                  <div className="relative">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="btn-admin-compartilhar-proposta"
                      onClick={() => {
                        setMenuCompartilharAberto((v) => !v);
                        setMenuAcoesAberto(false);
                      }}
                      className="h-9 px-3 text-xs font-medium gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Compartilhar proposta
                    </Button>

                    {menuCompartilharAberto && (
                      <div
                        data-testid="popover-compartilhar-proposta"
                        className="absolute left-0 bottom-11 z-50 w-56 rounded-xl border border-border bg-popover p-1.5 shadow-xl space-y-0.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setMenuCompartilharAberto(false);
                            handleEnviarWhatsAppOrcamento();
                          }}
                          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left text-emerald-600 font-medium"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Enviar via WhatsApp
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuCompartilharAberto(false);
                            handleCopiarLinkOrcamento();
                          }}
                          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                        >
                          {copiouLinkOrcamento ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <LinkIcon className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                          {copiouLinkOrcamento ? 'Link copiado!' : 'Copiar link público'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuCompartilharAberto(false);
                            handleVisualizarComoPaciente();
                          }}
                          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                        >
                          <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                          Abrir link como paciente
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Menu Secundário Organizado (Mais ações) */}
                  <div className="relative">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="btn-admin-mais-acoes"
                      onClick={() => {
                        setMenuAcoesAberto((v) => !v);
                        setMenuCompartilharAberto(false);
                      }}
                      className="h-9 px-2.5 text-xs gap-1 border-border/80 text-muted-foreground hover:text-foreground"
                      title="Mais ações administrativas"
                    >
                      <MoreVertical className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Mais ações</span>
                    </Button>

                    {menuAcoesAberto && (
                      <div
                        data-testid="menu-acoes-secundarias-admin"
                        className="absolute left-0 sm:left-auto sm:right-0 bottom-11 z-50 w-60 rounded-xl border border-border bg-popover p-1.5 shadow-xl space-y-0.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setMenuAcoesAberto(false);
                            handleCopiarLinkOrcamento();
                          }}
                          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                        >
                          <LinkIcon className="h-3.5 w-3.5 text-muted-foreground" />
                          Copiar link
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuAcoesAberto(false);
                            handleEnviarWhatsAppOrcamento();
                          }}
                          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                          WhatsApp
                        </button>
                        {onBaixarPdf && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuAcoesAberto(false);
                              onBaixarPdf({ ...orcamento, desconto, total, formasPagamento: formasPagamentoTexto });
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                          >
                            <Download className="h-3.5 w-3.5 text-muted-foreground" />
                            Baixar PDF
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setMenuAcoesAberto(false);
                            handleEnviarNovaProposta();
                          }}
                          disabled={salvando}
                          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                          Salvar nova versão (v{(orcamento?.versao || 1) + 1})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuAcoesAberto(false);
                            setModalFotosOpen(true);
                          }}
                          className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                        >
                          <span className="flex items-center gap-2">
                            <Camera className="h-3.5 w-3.5 text-muted-foreground" />
                            Gerenciar fotos
                          </span>
                          {fotosPlanejamento.length > 0 && (
                            <span className="text-[10px] rounded-full bg-muted px-1.5 py-0.5 font-semibold">
                              {fotosPlanejamento.length}
                            </span>
                          )}
                        </button>
                        {onGerarContrato && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuAcoesAberto(false);
                              onGerarContrato({ ...orcamento, desconto, total, formasPagamento: formasPagamentoTexto });
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                          >
                            <FileSignature className="h-3.5 w-3.5 text-primary" />
                            Visualizar contrato
                          </button>
                        )}
                        <div className="my-1 border-t border-border/60" />
                        <button
                          type="button"
                          onClick={() => {
                            setMenuAcoesAberto(false);
                            setMostrarMargemInterna((prev) => !prev);
                          }}
                          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left text-amber-600 dark:text-amber-400"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          {mostrarMargemInterna ? 'Ocultar margem interna e taxas' : 'Margem interna e taxas'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuAcoesAberto(false);
                            handleVisualizarComoPaciente();
                          }}
                          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-muted text-left"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                          Visualizar como paciente
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 justify-end ml-auto">
                  <Button variant="ghost" size="sm" onClick={onClose} className="h-9 text-xs text-muted-foreground hover:text-foreground">
                    Fechar
                  </Button>

                  {!isAprovado ? (
                    <Button
                      size="sm"
                      onClick={() => setMostrarOpcoesAprovacao(true)}
                      className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 text-xs gap-1.5 shadow-xs"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Aprovar
                    </Button>
                  ) : (
                    <Badge className="bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 border border-emerald-600/30 text-xs px-3 py-1 font-bold gap-1">
                      <Check className="h-3.5 w-3.5" /> Aprovado
                    </Badge>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Lightbox de Foto Ampliada no Modo Apresentação Presencial */}
      <Dialog open={!!fotoAmpliadaPresencial} onOpenChange={(open) => !open && setFotoAmpliadaPresencial(null)}>
        <DialogContent
          position="center"
          className="max-w-2xl w-[95vw] p-3 sm:p-5 rounded-3xl border"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E4D7C1', color: '#231E18' }}
        >
          {fotoAmpliadaPresencial && (
            <div className="space-y-3">
              <div className="aspect-[4/3] sm:aspect-[16/10] rounded-2xl overflow-hidden bg-[#1B1713] flex items-center justify-center">
                <img
                  src={fotoAmpliadaPresencial.url}
                  alt={fotoAmpliadaPresencial.titulo || 'Referência do planejamento'}
                  className="max-h-[70vh] w-full object-contain"
                />
              </div>
              {(fotoAmpliadaPresencial.titulo || fotoAmpliadaPresencial.descricao) && (
                <div className="px-1 space-y-0.5">
                  {fotoAmpliadaPresencial.titulo && (
                    <h4 className="font-semibold text-sm" style={{ color: '#231E18' }}>
                      {fotoAmpliadaPresencial.titulo}
                    </h4>
                  )}
                  {fotoAmpliadaPresencial.descricao && (
                    <p className="text-xs leading-relaxed" style={{ color: '#6D6254' }}>
                      {fotoAmpliadaPresencial.descricao}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Subdialog de Confirmação Transparente de Aprovação e Lançamento Financeiro */}
      <Dialog open={mostrarOpcoesAprovacao} onOpenChange={setMostrarOpcoesAprovacao}>
        <DialogContent
          position="center"
          className="max-w-lg w-[95vw] p-6 space-y-4 rounded-3xl border max-h-[90vh] overflow-y-auto"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E4D7C1', color: '#231E18' }}
        >
          <DialogHeader className="space-y-1">
            <DialogTitle
              className="text-2xl font-medium flex items-center gap-2"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: '#9D7F4C' }} />
              Confirmar início do tratamento
            </DialogTitle>
            <DialogDescription className="text-xs" style={{ color: '#6D6254' }}>
              Revise com o paciente os termos exatos da condição escolhida antes da formalização:
            </DialogDescription>
          </DialogHeader>

          {condicaoAtiva ? (
            <ResumoConfirmacaoAprovacaoPremium
              tituloPlano={orcamento.titulo}
              qtdProcedimentos={itens.length}
              condicao={condicaoAtiva}
              totalBaseOrcamento={total}
            />
          ) : (
            <div className="p-3.5 rounded-2xl border text-xs" style={{ backgroundColor: '#FAF5EB', borderColor: '#E4D7C1', color: '#5A4E3F' }}>
              Plano <strong>{orcamento.titulo}</strong> — Valor final: <strong>{formatMoney(total)}</strong>.
            </div>
          )}

          <div className="space-y-2">
            <CompactToggleRow
              id="toggleLancarFinanceiroPresencial"
              testId="toggle-lancar-financeiro-presencial"
              title="Lançar no Contas a Receber"
              tone="warm"
              checked={lancarFinanceiro}
              onCheckedChange={setLancarFinanceiro}
              infoText="Cria automaticamente as parcelas e obrigações no financeiro da clínica ao confirmar a aprovação."
            />

            {lancarFinanceiro && (
              <CompactToggleRow
                id="toggleDarBaixaEntradaPresencial"
                testId="toggle-dar-baixa-entrada-presencial"
                title="Dar baixa imediata na entrada"
                tone="warm"
                checked={darBaixaImediata}
                onCheckedChange={setDarBaixaImediata}
                infoText="Marque apenas se o recebimento da entrada já foi efetivamente confirmado."
              />
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMostrarOpcoesAprovacao(false)}
              disabled={aprovando}
              className="w-full sm:w-auto rounded-full border px-5 py-2.5 text-xs font-medium transition-colors hover:bg-[#F5ECDC]"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD2BC', color: '#463C30' }}
            >
              Voltar e revisar
            </button>
            <button
              type="button"
              data-testid="btn-confirmar-aprovacao-presencial"
              onClick={handleConfirmarAprovacao}
              disabled={aprovando}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
              style={{ backgroundColor: '#262018', color: '#FAF6EE' }}
            >
              {aprovando ? 'Confirmando...' : 'Confirmar e aprovar'}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Dialog de QR Code Ampliado em Alta Resolução */}
      <Dialog open={qrCodeAmpliadoOpen} onOpenChange={setQrCodeAmpliadoOpen}>
        <DialogContent className="max-w-md w-full p-6 text-center">
          <DialogHeader className="text-center">
            <DialogTitle className="text-lg font-bold text-foreground flex items-center justify-center gap-2">
              <QrCode className="h-5 w-5 text-emerald-600" />
              PIX Oficial — {labelPixAlvo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Aponte a câmera do aplicativo bancário para pagar o valor de <strong>{formatMoney(valorPixAlvo)}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="my-3 p-4 bg-white rounded-2xl border-2 border-emerald-400 inline-block mx-auto shadow-md">
            <img src={qrCodeGrandeUrl} alt="QR Code PIX Grande" className="w-64 h-64 mx-auto block rounded" />
            <span className="text-[10px] font-bold text-emerald-700 block mt-2 uppercase tracking-wide">
              Padrão Oficial Banco Central (Bacen)
            </span>
          </div>

          <div className="p-3 bg-muted/60 rounded-lg text-left text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Valor:</span>
              <strong className="text-emerald-600 text-sm">{formatMoney(valorPixAlvo)}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Chave:</span>
              <span className="font-mono font-bold text-foreground">{chavePixOficial}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Favorecido:</span>
              <span className="font-medium text-foreground">{favorecidoPixOficial}</span>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <Button
              onClick={handleCopiarPix}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 gap-2 text-xs"
            >
              {copiouPix ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiouPix ? 'Código PIX Copiado!' : 'Copiar Código Copia e Cola'}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setQrCodeAmpliadoOpen(false)} className="w-full text-xs">
              Fechar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Modal Dialog Universal para Criar ou Editar uma Proposta Comercial */}
      <Dialog open={modalCondicaoOpen} onOpenChange={setModalCondicaoOpen}>
        <DialogContent className="max-w-2xl w-[95vw] p-5 space-y-4 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <Pencil className="h-4 w-4 text-primary" />
              {condicaoEmEdicao?.id && condicoes.some((c) => c.id === condicaoEmEdicao.id)
                ? 'Editar Proposta Comercial'
                : 'Nova Proposta Comercial'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Combine quantas formas de pagamento precisar. O valor distribuído deve corresponder exatamente ao valor negociado.
            </DialogDescription>
          </DialogHeader>

          {condicaoEmEdicao && (() => {
            const propV3Atual =
              condicaoEmEdicao.propostaV3 ||
              converterCondicaoLegadaParaPropostaV3(condicaoEmEdicao, reaisParaCentavos(total || condicaoEmEdicao.valorTotal || 0));

            return (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-6 space-y-1">
                    <Label className="text-xs font-semibold">Título da Proposta</Label>
                    <Input
                      value={condicaoEmEdicao.titulo || ''}
                      onChange={(e) =>
                        setCondicaoEmEdicao((prev) => ({
                          ...prev,
                          titulo: e.target.value,
                          propostaV3: prev?.propostaV3 ? { ...prev.propostaV3, titulo: e.target.value } : propV3Atual,
                        }))
                      }
                      placeholder="Ex: Opção 1: Cartão + PIX"
                      className="h-8 text-xs font-semibold"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <Label className="text-xs">Desconto (R$)</Label>
                    <CampoMoedaBRL
                      valueCentavos={propV3Atual.descontoCentavos}
                      maxCentavos={reaisParaCentavos(total)}
                      onChangeCentavos={(descCent) => {
                        const atualizada = aplicarDescontoOuAcrescimoProposta(
                          propV3Atual,
                          { descontoCentavos: descCent },
                          reaisParaCentavos(total)
                        );
                        setCondicaoEmEdicao((prev) => ({
                          ...prev,
                          descontoValor: atualizada.desconto,
                          valorTotal: atualizada.valorFinal,
                          propostaV3: atualizada,
                        }));
                      }}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <Label className="text-xs font-bold text-primary">Ajustar Valor Final</Label>
                    <CampoMoedaBRL
                      valueCentavos={propV3Atual.valorFinalCentavos}
                      onChangeCentavos={(finalCent) => {
                        const atualizada = ajustarValorFinalProposta(
                          propV3Atual,
                          finalCent,
                          reaisParaCentavos(total)
                        );
                        setCondicaoEmEdicao((prev) => ({
                          ...prev,
                          valorTotal: atualizada.valorFinal,
                          descontoValor: atualizada.desconto,
                          propostaV3: atualizada,
                        }));
                      }}
                      className="h-8 text-xs font-black text-primary"
                    />
                  </div>
                </div>

                {(() => {
                  const avalDescModal = avaliarDescontoElevado(
                    reaisParaCentavos(total),
                    propV3Atual.descontoCentavos
                  );
                  if (!avalDescModal.exigeConfirmacao || propV3Atual.aprovada) return null;
                  return (
                    <div className="rounded-lg border border-rose-500/50 bg-rose-500/10 p-2.5 text-xs space-y-1.5 text-rose-900 dark:text-rose-200">
                      <p className="font-bold">
                        Desconto elevado: -{formatarCentavos(avalDescModal.descontoCentavos)} ({avalDescModal.percentualDesconto.toFixed(1)}%)
                      </p>
                      <label className="flex items-center gap-2 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={Boolean(propV3Atual.descontoElevadoConfirmado)}
                          onChange={(e) =>
                            setCondicaoEmEdicao((prev) => ({
                              ...prev,
                              propostaV3: e.target.checked
                                ? confirmarDescontoElevadoProposta(
                                  propV3Atual,
                                  { userId: user?.id ?? null, email: user?.email ?? null },
                                  reaisParaCentavos(total)
                                )
                                : invalidarConfirmacaoDescontoElevado(propV3Atual),
                            }))
                          }
                          className="h-4 w-4 rounded accent-primary"
                        />
                        <span>Confirmo este desconto elevado nesta proposta.</span>
                      </label>
                    </div>
                  );
                })()}

                <ConstrutorPagamentoUniversal
                  proposta={propV3Atual}
                  valorBaseOrcamentoCentavos={reaisParaCentavos(total)}
                  onChange={(novaProp) =>
                    setCondicaoEmEdicao((prev) => ({
                      ...prev,
                      titulo: prev?.titulo || novaProp.titulo,
                      valorTotal: novaProp.valorFinal,
                      descontoValor: novaProp.desconto,
                      propostaV3: novaProp,
                    }))
                  }
                  mostrarModelosRapidos={true}
                  mostrarSimulacaoInterna={true}
                />

                <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-border/60">
                  <label className="flex items-center gap-2 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={!!condicaoEmEdicao.destaque}
                      onChange={(e) =>
                        setCondicaoEmEdicao((prev) => ({
                          ...prev,
                          destaque: e.target.checked,
                          propostaV3: prev?.propostaV3
                            ? { ...prev.propostaV3, recomendada: e.target.checked }
                            : undefined,
                        }))
                      }
                      className="rounded border-border text-primary"
                    />
                    <span>Marcar como <strong>Recomendada</strong></span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={!!condicaoEmEdicao.selecionada}
                      onChange={(e) => setCondicaoEmEdicao((prev) => ({ ...prev, selecionada: e.target.checked }))}
                      className="rounded border-border text-primary"
                    />
                    <span>Definir como <strong>Proposta Padrão</strong></span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={() => setModalCondicaoOpen(false)}>
                    Cancelar
                  </Button>
                  <Button size="sm" onClick={handleSalvarCondicaoEmEdicao} className="font-bold">
                    Salvar Proposta
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Modal Dialog de Gerenciamento da Galeria de Fotos do Planejamento */}
      <Dialog open={modalFotosOpen} onOpenChange={setModalFotosOpen}>
        <DialogContent className="max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <Camera className="h-5 w-5 text-primary" />
              Galeria de Planejamento & Imagens Clínicas Autorizadas
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Anexe fotos iniciais, enceramento diagnóstico, simulações ou planejamento visual para compartilhar na proposta online do paciente.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Botão de Envio de Foto */}
            <div className="p-4 rounded-xl border border-dashed border-primary/40 bg-primary/5 flex flex-col items-center justify-center text-center gap-2">
              <input
                type="file"
                id="upload-planejamento-input"
                className="hidden"
                accept="image/*"
                onChange={handleUploadFotoPlanejamento}
                disabled={uploadingFoto}
              />
              <label
                htmlFor="upload-planejamento-input"
                className="cursor-pointer flex flex-col items-center gap-2"
              >
                <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                  <Camera className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-xs font-bold text-primary block">
                    {uploadingFoto ? 'Enviando imagem...' : 'Clique para selecionar uma foto'}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Formatos JPG, PNG, WEBP (Armazenamento privado seguro)
                  </span>
                </div>
              </label>
            </div>

            {/* Lista de Fotos Adicionadas */}
            {fotosPlanejamento.length === 0 ? (
              <div className="text-center py-6 text-xs text-muted-foreground border rounded-xl">
                Nenhuma foto anexada a este orçamento ainda.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {fotosPlanejamento.map((f) => (
                  <div
                    key={f.id}
                    className="p-3 rounded-xl border border-border/80 bg-card space-y-2 relative"
                  >
                    <div className="aspect-4/3 rounded-lg overflow-hidden bg-muted relative">
                      <img src={f.url} alt={f.titulo} className="w-full h-full object-cover" />
                      <Badge
                        variant={f.autorizada ? 'default' : 'secondary'}
                        className={cn(
                          'absolute top-2 right-2 text-[10px]',
                          f.autorizada ? 'bg-emerald-600 text-white' : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {f.autorizada ? 'Visível ao Paciente' : 'Oculta'}
                      </Badge>
                    </div>

                    <div className="space-y-1">
                      <Input
                        value={f.titulo || ''}
                        onChange={(e) => {
                          const novos = fotosPlanejamento.map((item) =>
                            item.id === f.id ? { ...item, titulo: e.target.value } : item
                          );
                          setFotosPlanejamento(novos);
                        }}
                        placeholder="Título da foto (ex: Simulação Mockup)"
                        className="h-8 text-xs font-semibold"
                      />
                      <Input
                        value={f.descricao || ''}
                        onChange={(e) => {
                          const novos = fotosPlanejamento.map((item) =>
                            item.id === f.id ? { ...item, descricao: e.target.value } : item
                          );
                          setFotosPlanejamento(novos);
                        }}
                        placeholder="Legenda explicativa opcional"
                        className="h-7 text-[11px]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-border/60">
                      <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                        <input
                          type="checkbox"
                          checked={f.autorizada !== false}
                          onChange={() => handleToggleAutorizacaoFoto(f.id)}
                          className="rounded border-border text-primary"
                        />
                        <span>Autorizar no link público</span>
                      </label>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoverFoto(f.id)}
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button size="sm" onClick={() => setModalFotosOpen(false)} className="text-xs">
              Concluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ModalApresentarOrcamento;
