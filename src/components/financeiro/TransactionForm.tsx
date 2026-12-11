import { hojeIsoMaceio } from '@/utils/dateMaceio';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowRightLeft,
  ArrowUpCircle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Eye,
  FileText,
  Handshake,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Split,
  Trash2,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useProcedimentos } from '@/hooks/useProcedimentos';
import { useParceiros } from '@/hooks/useParceiros';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { useMaquinasCartao, calcularTaxaCartao } from '@/hooks/useMaquinasCartao';
import { useContasBancarias } from '@/hooks/useContasBancarias';
import { useContasFinanceirasV4 } from '@/hooks/useContasFinanceirasV4';
import { PacienteCombobox } from '@/components/pacientes/PacienteCombobox';
import QuickPatientModal from '@/components/agenda/QuickPatientModal';
import { CompactToggleRow } from '@/components/mobile/MobileDesignSystem';
import { CampoMoedaBRL } from '@/components/orcamentos/CampoMoedaBRL';
import { CampoPercentualBR } from '@/components/orcamentos/CampoPercentualBR';
import { ModalContasBancarias } from './ModalContasBancarias';
import { ModalScannerDespesa } from './ModalScannerDespesa';
import { ModalTransferenciaContasV4 } from './contas-v4/ModalTransferenciaContasV4';
import TransacaoInteligentePanel from './TransacaoInteligentePanel';
import { carregarPagadorSalvo, salvarPagadorSalvo } from '@/utils/notaFiscalExport';
import { somarMesesSeguro } from '@/utils/documentoFormat';
import { centavosParaReais, reaisParaCentavos } from '@/utils/contasFinanceirasEngine';
import {
  calcularResumoFinanceiroContextual,
  listarObrigacoesAbertasOrcamento,
  simularLiquidacaoParcelas,
  type ModalidadePagamentoExpandida,
  type OperacaoFinanceiraPrincipal,
  type ResultadoInterpretacaoTransacao,
} from '@/utils/transacaoInteligenteEngine';
import type { MetodoPagamento, StatusTransacao, TipoTransacao } from '@/types/shared';

interface TransactionFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (transaction: any) => void;
  transacao?: any | null;
  pacienteId?: string;
  isEdit?: boolean;
  tipoInicial?: TipoTransacao;
  operacaoInicial?: OperacaoFinanceiraPrincipal | 'escolher';
}

interface FormaSplitItem {
  id: string;
  modalidade: ModalidadePagamentoExpandida;
  valorReais: number;
  parcelas: number;
  contaId: string;
  operadoraId: string;
  taxaPercentual: string;
  status: StatusTransacao;
  vencimentoIso: string;
  valorManualEditado?: boolean;
}

const CATEGORIAS_DESPESA = [
  'Material Odontológico',
  'Laboratório / Prótese',
  'Contas Fixas',
  'Equipe / Repasses',
  'Marketing',
  'Impostos / Contabilidade',
  'Logística / Transporte',
  'Manutenção / Limpeza',
  'Outros',
];

const CATEGORIAS_RECEITA = [
  'Tratamento Odontológico',
  'Consulta / Avaliação',
  'Manutenção / Retorno',
  'Outras Receitas',
];

const MODALIDADES_RECEBIMENTO: Array<{
  id: ModalidadePagamentoExpandida;
  label: string;
  metodoLegado: MetodoPagamento;
}> = [
  { id: 'pix', label: 'PIX', metodoLegado: 'pix' },
  { id: 'dinheiro', label: 'Dinheiro', metodoLegado: 'dinheiro' },
  { id: 'cartao_credito', label: 'Cartão de Crédito', metodoLegado: 'cartao' },
  { id: 'cartao_debito', label: 'Cartão de Débito', metodoLegado: 'cartao' },
  { id: 'pix_parcelado', label: 'PIX Parcelado', metodoLegado: 'pix_parcelado' },
  { id: 'boleto_parcelado', label: 'Boleto Parcelado', metodoLegado: 'boleto' },
  { id: 'parceria', label: 'Parceria (não monetária)', metodoLegado: 'dinheiro' },
  { id: 'financiamento_capim', label: 'Financiamento Capim', metodoLegado: 'boleto' },
  { id: 'transferencia', label: 'Transferência Bancária', metodoLegado: 'transferencia' },
];

const MODALIDADES_DESPESA: Array<{
  id: ModalidadePagamentoExpandida;
  label: string;
  metodoLegado: MetodoPagamento;
}> = [
  { id: 'pix', label: 'PIX', metodoLegado: 'pix' },
  { id: 'dinheiro', label: 'Dinheiro (Caixa físico)', metodoLegado: 'dinheiro' },
  { id: 'cartao_credito', label: 'Cartão de Crédito / Empresarial', metodoLegado: 'cartao' },
  { id: 'cartao_debito', label: 'Cartão de Débito', metodoLegado: 'cartao' },
  { id: 'boleto_parcelado', label: 'Boleto', metodoLegado: 'boleto' },
  { id: 'transferencia', label: 'Transferência Bancária', metodoLegado: 'transferencia' },
];

const brl = (v: number) =>
  `R$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const toIsoDate = (d?: Date | string | null): string => {
  if (!d) return hojeIsoMaceio();
  if (d instanceof Date && !Number.isNaN(d.getTime())) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const s = String(d);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : hojeIsoMaceio();
};

const isoParaDateLocal = (iso: string): Date => {
  const [y, m, d] = (iso || toIsoDate(new Date())).split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0);
};

const mapModalidadeParaMetodoLegado = (m: ModalidadePagamentoExpandida): MetodoPagamento => {
  const f = MODALIDADES_RECEBIMENTO.find((x) => x.id === m);
  return f?.metodoLegado || 'pix';
};

const mapModalidadeParaChavePadraoV4 = (m: ModalidadePagamentoExpandida): string => {
  switch (m) {
    case 'cartao_credito':
      return 'cartao_credito';
    case 'cartao_debito':
      return 'cartao_debito';
    case 'pix_parcelado':
      return 'pix_parcelado';
    case 'boleto_parcelado':
      return 'boleto_parcelado';
    case 'financiamento_capim':
      return 'capim';
    case 'parceria':
      return 'parceria';
    case 'dinheiro':
      return 'dinheiro';
    default:
      return 'pix';
  }
};

const TransactionForm = ({
  isOpen,
  onClose,
  onSave,
  transacao,
  pacienteId,
  tipoInicial = 'receita',
  operacaoInicial,
}: TransactionFormProps) => {
  const { user } = useAuth();
  const { pacientes, transacoes, addTransacao, updateTransacao, deleteTransacao, addDocumento } = useDentalSystem();
  const { procedimentos } = useProcedimentos();
  const { parceiros } = useParceiros();
  const { orcamentos } = useOrcamentos();
  const { operadoras } = useMaquinasCartao();
  const { contasAtivas: contasAtivasLegado, getContaById: getContaLegadoById } = useContasBancarias();
  const contasV4 = useContasFinanceirasV4();

  const isEdit = Boolean(transacao?.id);
  const temPrefill = Boolean(transacao && !transacao.id);

  // Lista unificada de contas ativas (preserva tipos V4: banco, caixa físico, operadora, cartão empresarial!)
  const contasAtivas = useMemo(() => {
    if (contasV4.tabelaDisponivel && contasV4.contasAtivas.length > 0) {
      return contasV4.contasAtivas.map((c) => ({
        id: c.id,
        codigoLegado: c.codigoLegado,
        nome: c.nome,
        instituicao: c.instituicao || c.nome,
        tipoV4: c.tipo,
        cor: c.cor,
      }));
    }
    return contasAtivasLegado.map((c) => ({
      id: c.id,
      codigoLegado: c.id,
      nome: c.nome,
      instituicao: c.banco || c.nome,
      tipoV4: c.tipo === 'cartao' ? ('cartao_credito_empresarial' as const) : ('conta_bancaria' as const),
      cor: c.cor,
    }));
  }, [contasV4.tabelaDisponivel, contasV4.contasAtivas, contasAtivasLegado]);

  const getContaById = (id?: string) => {
    if (!id) return undefined;
    const v4Match = contasV4.contas.find((c) => c.id === id || c.codigoLegado === id);
    if (v4Match) {
      return {
        id: v4Match.id,
        codigoLegado: v4Match.codigoLegado,
        nome: v4Match.nome,
        tipoV4: v4Match.tipo,
      };
    }
    const leg = getContaLegadoById(id);
    return leg ? { id: leg.id, codigoLegado: leg.id, nome: leg.nome, tipoV4: 'conta_bancaria' } : undefined;
  };

  // Resolve conta padrão SOMENTE se configurada explicitamente no modo automático (ZERO conta arbitrária!)
  const resolverContaPadraoExplicita = (mod: ModalidadePagamentoExpandida): { contaId: string; operadoraId: string } => {
    if (mod === 'parceria') return { contaId: '', operadoraId: '' };
    const res = contasV4.obterResolucaoPadraoParaMeio(mapModalidadeParaChavePadraoV4(mod));
    if (res.modoPreenchimento === 'automatico') {
      return {
        contaId: res.contaRecebimentoId || res.contaOperadoraId || '',
        operadoraId: res.contaOperadoraId || '',
      };
    }
    return { contaId: '', operadoraId: '' };
  };

  // Estado da operação e modo (Manual vs Inteligente)
  const [etapaEscolhaOperacao, setEtapaEscolhaOperacao] = useState(false);
  const [operacao, setOperacao] = useState<OperacaoFinanceiraPrincipal>('recebimento');
  const [modoPreenchimento, setModoPreenchimento] = useState<'manual' | 'inteligente'>('manual');
  const [modalTransferenciaOpen, setModalTransferenciaOpen] = useState(false);
  const [modalContasOpen, setModalContasOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [isQuickPatientModalOpen, setIsQuickPatientModalOpen] = useState(false);

  // Campos principais contextuais
  const [outraReceitaSemPaciente, setOutraReceitaSemPaciente] = useState(false);
  const [pacienteSelId, setPacienteSelId] = useState('');
  const [orcamentoSelId, setOrcamentoSelId] = useState('');
  const [valorReais, setValorReais] = useState<number>(0);
  const [modalidade, setModalidade] = useState<ModalidadePagamentoExpandida>('pix');
  const [contaSelId, setContaSelId] = useState('');
  const [operadoraSelId, setOperadoraSelId] = useState('');
  const [parcelas, setParcelas] = useState<number>(1);
  const [taxaCartaoPerc, setTaxaCartaoPerc] = useState<string>('');
  const [registrarRecebiveisFuturos, setRegistrarRecebiveisFuturos] = useState(true);
  const [dataIso, setDataIso] = useState(() => toIsoDate(new Date()));
  const [vencimentoIso, setVencimentoIso] = useState(() => toIsoDate(new Date()));
  const [despesaSituacao, setDespesaSituacao] = useState<'pago' | 'pendente'>('pago');
  const [categoria, setCategoria] = useState('Tratamento Odontológico');
  const [descricao, setDescricao] = useState('');

  // Integração crítica com parcelas existentes (Seção 6)
  const [liquidarParcelasAtivo, setLiquidarParcelasAtivo] = useState(true);
  const [parcelasSelecionadasIds, setParcelasSelecionadasIds] = useState<string[]>([]);
  const [permitirCreditoExcedente, setPermitirCreditoExcedente] = useState(false);

  // Múltiplas formas de pagamento (Seção 10)
  const [modoMultiplasFormas, setModoMultiplasFormas] = useState(false);
  const [formasSplit, setFormasSplit] = useState<FormaSplitItem[]>([]);

  // Opções adicionais (seção recolhível — Seção 8)
  const [opcoesAdicionaisAbertas, setOpcoesAdicionaisAbertas] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [fornecedor, setFornecedor] = useState('');
  const [parceiroId, setParceiroId] = useState('');
  const [valorParceiroReais, setValorParceiroReais] = useState<number>(0);
  const [comprovantes, setComprovantes] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pagadorDiferente, setPagadorDiferente] = useState(false);
  const [pagadorTipo, setPagadorTipo] = useState<'cnpj' | 'cpf'>('cnpj');
  const [pagadorNome, setPagadorNome] = useState('');
  const [pagadorDocumento, setPagadorDocumento] = useState('');
  const [pagadorEndereco, setPagadorEndereco] = useState('');

  // Proteção contra cliques repetidos e estado real do servidor
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inFlightRef = useRef(false);
  const prevOpenRef = useRef(false);

  // Orçamentos aprovados do paciente selecionado
  const orcamentosDoPaciente = useMemo(() => {
    if (!pacienteSelId) return [];
    return (orcamentos || []).filter(
      (o: any) => o && o.pacienteId === pacienteSelId && (o.status === 'aprovado' || o.status === 'formalizado')
    );
  }, [orcamentos, pacienteSelId]);

  const orcamentoSelecionadoObj = useMemo(
    () => orcamentosDoPaciente.find((o: any) => o.id === orcamentoSelId) || null,
    [orcamentosDoPaciente, orcamentoSelId]
  );

  // Obrigações/parcelas abertas do orçamento selecionado
  const obrigacoesAbertas = useMemo(
    () => (orcamentoSelId ? listarObrigacoesAbertasOrcamento(orcamentoSelId, transacoes) : []),
    [orcamentoSelId, transacoes]
  );

  // Valor total efetivo (simples ou soma do split)
  const valorEfetivoCentavos = useMemo(() => {
    if (modoMultiplasFormas && formasSplit.length > 0) {
      return formasSplit.reduce((acc, f) => acc + reaisParaCentavos(f.valorReais || 0), 0);
    }
    return reaisParaCentavos(valorReais || 0);
  }, [modoMultiplasFormas, formasSplit, valorReais]);

  // Resumo financeiro compacto do orçamento (Seção 5)
  const resumoOrcamento = useMemo(() => {
    if (!orcamentoSelecionadoObj || operacao === 'despesa' || operacao === 'transferencia') return null;
    return calcularResumoFinanceiroContextual({
      orcamento: orcamentoSelecionadoObj,
      todosOrcamentos: orcamentos || [],
      transacoes,
      recebiveisCartao: contasV4.recebiveisCartao,
      valorLancamentoAtualCentavos: valorEfetivoCentavos,
    });
  }, [orcamentoSelecionadoObj, operacao, orcamentos, transacoes, contasV4.recebiveisCartao, valorEfetivoCentavos]);

  // Prévia de liquidação de parcelas (Seção 6)
  const previaLiquidacao = useMemo(() => {
    if (operacao !== 'recebimento' || !liquidarParcelasAtivo || obrigacoesAbertas.length === 0 || isEdit) {
      return null;
    }
    const alvo =
      parcelasSelecionadasIds.length > 0
        ? obrigacoesAbertas.filter((o) => parcelasSelecionadasIds.includes(o.id))
        : obrigacoesAbertas;
    if (alvo.length === 0 || valorEfetivoCentavos <= 0) return null;
    return simularLiquidacaoParcelas({
      valorRecebidoCentavos: valorEfetivoCentavos,
      parcelasAlvo: alvo,
    });
  }, [operacao, liquidarParcelasAtivo, obrigacoesAbertas, parcelasSelecionadasIds, valorEfetivoCentavos, isEdit]);

  // Inicialização limpa ao abrir
  useEffect(() => {
    if (!isOpen) {
      prevOpenRef.current = false;
      return;
    }
    if (prevOpenRef.current) return;
    prevOpenRef.current = true;

    setIsSubmitting(false);
    inFlightRef.current = false;
    setModoPreenchimento('manual');
    setOpcoesAdicionaisAbertas(false);
    setModoMultiplasFormas(false);
    setFormasSplit([]);
    setPermitirCreditoExcedente(false);
    setModalTransferenciaOpen(false);

    if (transacao) {
      // Edição ou Prefill de parcela/orçamento
      const tipoTr: TipoTransacao = transacao.tipo || tipoInicial || 'receita';
      const statusTr: StatusTransacao = transacao.status || (tipoTr === 'despesa' ? 'pago' : 'pago');
      const op: OperacaoFinanceiraPrincipal =
        tipoTr === 'despesa'
          ? 'despesa'
          : statusTr === 'pendente' && !transacao.id
            ? 'conta_a_receber'
            : 'recebimento';

      setEtapaEscolhaOperacao(false);
      setOperacao(op);
      setDespesaSituacao(statusTr === 'pendente' ? 'pendente' : 'pago');
      const pid = transacao.pacienteId || pacienteId || '';
      setPacienteSelId(pid);
      setOutraReceitaSemPaciente(!pid && tipoTr === 'receita' && Boolean(transacao.id));
      setOrcamentoSelId(transacao.orcamentoId || '');
      setValorReais(Number(transacao.valor || 0));

      const modIni: ModalidadePagamentoExpandida =
        transacao.naturezaMovimento === 'parceria_nao_monetaria'
          ? 'parceria'
          : transacao.metodoPagamento === 'cartao'
            ? 'cartao_credito'
            : transacao.metodoPagamento === 'pix_parcelado'
              ? 'pix_parcelado'
              : transacao.metodoPagamento === 'boleto'
                ? 'boleto_parcelado'
                : transacao.metodoPagamento === 'dinheiro'
                  ? 'dinheiro'
                  : transacao.metodoPagamento === 'transferencia'
                    ? 'transferencia'
                    : 'pix';
      setModalidade(modIni);

      if (transacao.id && transacao.status === 'pago') {
        setContaSelId(transacao.contaFinanceiraId || transacao.contaBancaria || '');
        setOperadoraSelId(transacao.operadoraCartao || '');
      } else {
        const pad = resolverContaPadraoExplicita(modIni);
        setContaSelId(pad.contaId);
        setOperadoraSelId(pad.operadoraId);
      }

      setParcelas(Math.max(1, Number(transacao.parcelas || 1)));
      setTaxaCartaoPerc(transacao.taxaCartaoPercentual ? String(transacao.taxaCartaoPercentual) : '');
      setDataIso(toIsoDate(transacao.data));
      setVencimentoIso(toIsoDate(transacao.vencimento || transacao.data));
      setCategoria(transacao.categoria || (tipoTr === 'despesa' ? 'Material Odontológico' : 'Tratamento Odontológico'));
      setDescricao(transacao.descricao || '');
      setObservacoes(transacao.observacoes || '');
      setFornecedor('');
      setParceiroId(transacao.parceiroId || '');
      setValorParceiroReais(Number(transacao.valorParceiro || 0));
      setComprovantes(Array.isArray(transacao.comprovantes) ? transacao.comprovantes : []);
      setPagadorDiferente(Boolean(transacao.pagadorDiferente || transacao.pagadorNome));
      setPagadorTipo(transacao.pagadorTipo || 'cnpj');
      setPagadorNome(transacao.pagadorNome || '');
      setPagadorDocumento(transacao.pagadorDocumento || '');
      setPagadorEndereco(transacao.pagadorEndereco || '');
      setLiquidarParcelasAtivo(!transacao.id);
      setParcelasSelecionadasIds([]);
      return;
    }

    // Nova transação limpa — verifica se o contexto já define a operação!
    const mostrarSelecao = operacaoInicial === 'escolher';
    const opInicial: OperacaoFinanceiraPrincipal =
      operacaoInicial && operacaoInicial !== 'escolher'
        ? operacaoInicial
        : tipoInicial === 'despesa'
          ? 'despesa'
          : 'recebimento';

    setEtapaEscolhaOperacao(mostrarSelecao);
    setOperacao(opInicial);
    setDespesaSituacao('pago');
    setOutraReceitaSemPaciente(false);
    setPacienteSelId(pacienteId || '');
    setOrcamentoSelId('');
    setValorReais(0);
    setModalidade('pix');
    const padPix = resolverContaPadraoExplicita('pix');
    setContaSelId(padPix.contaId);
    setOperadoraSelId(padPix.operadoraId);
    setParcelas(1);
    setTaxaCartaoPerc('');
    const hoje = toIsoDate(new Date());
    setDataIso(hoje);
    setVencimentoIso(hoje);
    setCategoria(opInicial === 'despesa' ? 'Material Odontológico' : 'Tratamento Odontológico');
    setDescricao('');
    setObservacoes('');
    setFornecedor('');
    setParceiroId('');
    setValorParceiroReais(0);
    setComprovantes([]);
    setPagadorDiferente(false);
    setPagadorTipo('cnpj');
    setPagadorNome('');
    setPagadorDocumento('');
    setPagadorEndereco('');
    setLiquidarParcelasAtivo(true);
    setParcelasSelecionadasIds([]);
  }, [isOpen, transacao, pacienteId, tipoInicial, operacaoInicial]);

  // Auto-sugestão de orçamento quando há EXATAMENTE 1 orçamento aprovado elegível para o paciente (Seção 4)
  useEffect(() => {
    if (!isOpen || isEdit || !pacienteSelId || operacao === 'despesa' || operacao === 'transferencia') return;
    if (orcamentoSelId) return;
    if (orcamentosDoPaciente.length === 1) {
      const unico = orcamentosDoPaciente[0];
      setOrcamentoSelId(unico.id);
      if (!descricao.trim()) {
        setDescricao(unico.titulo || (unico.itens?.[0]?.nome ? `Tratamento: ${unico.itens[0].nome}` : ''));
      }
    }
  }, [isOpen, isEdit, pacienteSelId, orcamentosDoPaciente, orcamentoSelId, operacao]);

  // Carrega pagador salvo automaticamente quando seleciona paciente
  useEffect(() => {
    if (!pacienteSelId || isEdit) return;
    const salvo = carregarPagadorSalvo(pacienteSelId);
    if (salvo?.diferenteDoPaciente && !pagadorNome) {
      setPagadorDiferente(true);
      setPagadorTipo(salvo.tipo || 'cnpj');
      setPagadorNome(salvo.nomeRazaoSocial || '');
      setPagadorDocumento(salvo.documento || '');
      setPagadorEndereco(salvo.endereco || '');
    }
  }, [pacienteSelId]);

  // Atualiza conta padrão quando muda modalidade (SOMENTE se existir padrão automático configurado!)
  const handleMudarModalidade = (novaMod: ModalidadePagamentoExpandida) => {
    setModalidade(novaMod);
    if (novaMod === 'parceria') {
      setContaSelId('');
      setOperadoraSelId('');
      setParcelas(1);
      setTaxaCartaoPerc('');
      return;
    }
    const pad = resolverContaPadraoExplicita(novaMod);
    setContaSelId(pad.contaId);
    setOperadoraSelId(pad.operadoraId);
    if (novaMod === 'pix' || novaMod === 'dinheiro' || novaMod === 'transferencia' || novaMod === 'cartao_debito') {
      setParcelas(1);
    }
    if (novaMod === 'cartao_credito' || novaMod === 'cartao_debito') {
      const op = operadoras.find((o) => o.id === pad.operadoraId);
      if (op) {
        const calc = calcularTaxaCartao(valorReais || 0, novaMod === 'cartao_debito' ? 1 : parcelas, op);
        if (calc.taxaPercentual > 0) setTaxaCartaoPerc(String(calc.taxaPercentual));
      }
    } else {
      setTaxaCartaoPerc('');
    }
  };

  // Auto-calcula taxa quando muda operadora ou parcelas do cartão
  const handleMudarOperadora = (opId: string) => {
    setOperadoraSelId(opId);
    const op = operadoras.find((o) => o.id === opId);
    if (op) {
      const calc = calcularTaxaCartao(valorReais || 0, modalidade === 'cartao_debito' ? 1 : parcelas, op);
      setTaxaCartaoPerc(calc.taxaPercentual > 0 ? String(calc.taxaPercentual) : '');
    }
  };

  const handleMudarParcelas = (n: number) => {
    const safe = Math.max(1, Math.min(36, Math.trunc(n || 1)));
    setParcelas(safe);
    if ((modalidade === 'cartao_credito' || modalidade === 'cartao_debito') && operadoraSelId) {
      const op = operadoras.find((o) => o.id === operadoraSelId);
      if (op) {
        const calc = calcularTaxaCartao(valorReais || 0, safe, op);
        setTaxaCartaoPerc(calc.taxaPercentual > 0 ? String(calc.taxaPercentual) : '');
      }
    }
  };

  // Ativar Múltiplas Formas de Pagamento com divisão automática do saldo restante (Seção 10)
  const handleAtivarMultiplasFormas = () => {
    const baseTotal = valorReais > 0 ? valorReais : resumoOrcamento?.atalhos.totalReais || 0;
    const metade = Math.round((baseTotal / 2) * 100) / 100;
    const resto = Math.max(0, Math.round((baseTotal - metade) * 100) / 100);
    const pad1 = resolverContaPadraoExplicita(modalidade);
    const pad2 = resolverContaPadraoExplicita('cartao_credito');
    setFormasSplit([
      {
        id: `sp_1_${Date.now()}`,
        modalidade,
        valorReais: metade,
        parcelas: 1,
        contaId: contaSelId || pad1.contaId,
        operadoraId: operadoraSelId || pad1.operadoraId,
        taxaPercentual: taxaCartaoPerc,
        status: operacao === 'conta_a_receber' ? 'pendente' : 'pago',
        vencimentoIso: dataIso,
      },
      {
        id: `sp_2_${Date.now() + 1}`,
        modalidade: 'cartao_credito',
        valorReais: resto,
        parcelas: 3,
        contaId: pad2.contaId,
        operadoraId: pad2.operadoraId,
        taxaPercentual: '',
        status: operacao === 'conta_a_receber' ? 'pendente' : 'pago',
        vencimentoIso: dataIso,
      },
    ]);
    setModoMultiplasFormas(true);
  };

  const handleAdicionarFormaSplit = () => {
    const totalAlvo = resumoOrcamento?.atalhos.totalReais || valorReais || 0;
    const jaAlocado = formasSplit.reduce((s, f) => s + Number(f.valorReais || 0), 0);
    const restante = Math.max(0, Math.round((totalAlvo - jaAlocado) * 100) / 100);
    const pad = resolverContaPadraoExplicita('pix');
    setFormasSplit((prev) => [
      ...prev,
      {
        id: `sp_${Date.now()}_${prev.length}`,
        modalidade: 'pix',
        valorReais: restante,
        parcelas: 1,
        contaId: pad.contaId,
        operadoraId: pad.operadoraId,
        taxaPercentual: '',
        status: operacao === 'conta_a_receber' ? 'pendente' : 'pago',
        vencimentoIso: dataIso,
      },
    ]);
  };

  const handleAtualizarFormaSplit = (id: string, patch: Partial<FormaSplitItem>) => {
    setFormasSplit((prev) => {
      const next = prev.map((f) => (f.id === id ? { ...f, ...patch } : f));
      // Se alterou valor manualmente em uma forma e existe uma última forma não editada com orçamento alvo, recalcula saldo residual!
      if (patch.valorReais !== undefined && resumoOrcamento && next.length === 2) {
        const outroIdx = next.findIndex((f) => f.id !== id && !f.valorManualEditado);
        if (outroIdx >= 0) {
          const novoResto = Math.max(
            0,
            Math.round((resumoOrcamento.atalhos.totalReais - Number(patch.valorReais || 0)) * 100) / 100
          );
          next[outroIdx] = { ...next[outroIdx], valorReais: novoResto };
        }
      }
      return next;
    });
  };

  // Aplica a prévia do Preenchimento Inteligente (NUNCA salva automaticamente!)
  const handleAplicarInterpretacao = (res: ResultadoInterpretacaoTransacao) => {
    setEtapaEscolhaOperacao(false);

    if (res.operacao === 'transferencia') {
      setOperacao('transferencia');
      setModalTransferenciaOpen(true);
      toast.info('Transferência identificada. Confira as contas e o valor para confirmar.');
      return;
    }

    setOperacao(res.operacao);
    if (res.operacao === 'despesa') {
      setDespesaSituacao(res.status === 'pendente' ? 'pendente' : 'pago');
    }
    if (res.pacienteId) {
      setPacienteSelId(res.pacienteId);
      setOutraReceitaSemPaciente(false);
    }
    if (res.orcamentoId) {
      setOrcamentoSelId(res.orcamentoId);
    }
    if (res.valorTotalCentavos !== null) {
      setValorReais(centavosParaReais(res.valorTotalCentavos));
    }
    if (res.dataIso) setDataIso(res.dataIso);
    if (res.vencimentoIso) setVencimentoIso(res.vencimentoIso);
    if (res.categoriaSugerida) setCategoria(res.categoriaSugerida);
    if (res.descricaoSugerida) setDescricao(res.descricaoSugerida);

    if (res.formas.length > 1) {
      setModoMultiplasFormas(true);
      setFormasSplit(
        res.formas.map((f, i) => {
          const pad = resolverContaPadraoExplicita(f.modalidade);
          return {
            id: `int_${Date.now()}_${i}`,
            modalidade: f.modalidade,
            valorReais: centavosParaReais(f.valorCentavos),
            parcelas: f.parcelas || 1,
            contaId: f.contaId || pad.contaId,
            operadoraId: f.operadoraId || pad.operadoraId,
            taxaPercentual: '',
            status: res.status,
            vencimentoIso: res.vencimentoIso || res.dataIso || toIsoDate(new Date()),
            valorManualEditado: true,
          };
        })
      );
    } else if (res.formas.length === 1) {
      setModoMultiplasFormas(false);
      const f = res.formas[0];
      const pad = resolverContaPadraoExplicita(f.modalidade);
      setModalidade(f.modalidade);
      setParcelas(f.parcelas || 1);
      setContaSelId(f.contaId || pad.contaId);
      setOperadoraSelId(f.operadoraId || pad.operadoraId);
    }

    setModoPreenchimento('manual');
    if (res.ambiguidades.length > 0) {
      toast.warning('Dados aplicados para conferência. Resolva as ambiguidades destacadas antes de confirmar.');
    } else {
      toast.success('Informações aplicadas ao formulário! Revise os dados antes de confirmar.');
    }
  };

  // Upload de comprovante (Opções adicionais)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const novasUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const path = `${user?.id || 'clinica'}/comprovantes/${safeName}`;
        const { error } = await supabase.storage.from('documentos-pacientes').upload(path, file, { upsert: false });
        if (error) throw error;
        // Salva caminho relativo no bucket privado (URL assinada gerada sob demanda ao abrir)
        novasUrls.push(path);
        if (pacienteSelId) {
          try {
            await addDocumento({
              pacienteId: pacienteSelId,
              tipo: 'outro',
              nome: `Comprovante - ${file.name}`,
              arquivo: path,
              tamanho: file.size,
              descricao: descricao || 'Comprovante financeiro',
            });
          } catch {}
        }
      }
      setComprovantes((prev) => [...prev, ...novasUrls]);
      toast.success('Comprovante anexado!');
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível enviar o comprovante.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleOpenComprovante = async (rawRef: string) => {
    try {
      if (!rawRef) return;
      if (rawRef.startsWith('data:') || (rawRef.startsWith('http') && !rawRef.includes('documentos-pacientes/'))) {
        window.open(rawRef, '_blank', 'noopener,noreferrer');
        return;
      }
      const cleanPath = rawRef
        .replace(/^.*?documentos-pacientes\//, '')
        .split('?')[0]
        .replace(/^\/+/, '')
        .trim();
      const { data, error } = await supabase.storage.from('documentos-pacientes').createSignedUrl(cleanPath, 300);
      if (error || !data?.signedUrl) {
        throw error || new Error('Não foi possível gerar link temporário seguro.');
      }
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível abrir o comprovante.');
    }
  };

  // =========================================================================
  // VALIDAÇÃO E PERSISTÊNCIA ATÔMICA / IDEMPOTENTE (SEÇÕES 6, 9, 10, 12, 15)
  // =========================================================================
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || isSubmitting) return;

    if (operacao === 'transferencia') {
      setModalTransferenciaOpen(true);
      return;
    }

    const tipoFinal: TipoTransacao = operacao === 'despesa' ? 'despesa' : 'receita';
    const statusFinal: StatusTransacao =
      operacao === 'conta_a_receber'
        ? 'pendente'
        : operacao === 'despesa'
          ? despesaSituacao
          : 'pago';

    // 1. Validação de paciente (recebimento permite "outra receita sem paciente"; despesa nunca exige!)
    if (tipoFinal === 'receita' && !outraReceitaSemPaciente && !pacienteSelId) {
      toast.error('Selecione o paciente ou marque "Outra receita (sem paciente)".');
      return;
    }

    // 2. Validação de valor
    if (valorEfetivoCentavos <= 0) {
      toast.error('Informe um valor maior que zero.');
      return;
    }

    // 3. Bloqueio de recebimento acima do saldo sem consentimento explícito de crédito/adiantamento (Seção 5)
    if (
      resumoOrcamento &&
      resumoOrcamento.excedeSaldoEmAberto &&
      !permitirCreditoExcedente &&
      !isEdit
    ) {
      toast.error(
        `O valor informado excede o saldo em aberto (${brl(centavosParaReais(resumoOrcamento.saldoEmAbertoCentavos))}). Ajuste o valor ou marque explicitamente "Registrar excedente como crédito/adiantamento".`
      );
      return;
    }

    // 4. Descrição automática inteligente quando vazia (Seção 7 — zero redigitação!)
    const pacienteObj = pacientes.find((p) => p.id === pacienteSelId);
    const descricaoEfetiva =
      descricao.trim() ||
      (orcamentoSelecionadoObj
        ? orcamentoSelecionadoObj.titulo ||
          (orcamentoSelecionadoObj.itens?.[0]?.nome
            ? `${orcamentoSelecionadoObj.itens[0].nome}`
            : `Recebimento — ${pacienteObj?.nome || 'Paciente'}`)
        : tipoFinal === 'despesa'
          ? `${categoria}${fornecedor ? ` — ${fornecedor}` : ''}`
          : pacienteObj?.nome
            ? `Recebimento — ${pacienteObj.nome}`
            : categoria);

    if (!descricaoEfetiva.trim()) {
      toast.error('Informe a descrição da transação.');
      return;
    }

    // 5. Validação de conta / operadora (NUNCA salva sem conta quando liquidado monetariamente!)
    const validarForma = (mod: ModalidadePagamentoExpandida, cId: string, opId: string, st: StatusTransacao): string | null => {
      if (mod === 'parceria') return null; // Natureza não monetária!
      if (st === 'pendente') return null; // Conta futura / a pagar / a receber
      if (mod === 'cartao_credito' || mod === 'cartao_debito') {
        if (!cId && !opId) return 'Selecione a operadora/conta do cartão.';
        return null;
      }
      if (!cId) return 'Selecione a conta financeira (nenhuma conta padrão automática configurada).';
      return null;
    };

    if (modoMultiplasFormas) {
      if (formasSplit.length < 2) {
        toast.error('Adicione pelo menos 2 formas de pagamento ou desative o modo múltiplas formas.');
        return;
      }
      for (let i = 0; i < formasSplit.length; i++) {
        const f = formasSplit[i];
        if (reaisParaCentavos(f.valorReais || 0) <= 0) {
          toast.error(`Informe um valor maior que zero na ${i + 1}ª forma de pagamento.`);
          return;
        }
        const errConta = validarForma(f.modalidade, f.contaId, f.operadoraId, f.status);
        if (errConta) {
          toast.error(`Forma ${i + 1}: ${errConta}`);
          return;
        }
      }
    } else {
      const errConta = validarForma(modalidade, contaSelId, operadoraSelId, statusFinal);
      if (errConta) {
        toast.error(errConta);
        return;
      }
    }

    inFlightRef.current = true;
    setIsSubmitting(true);

    try {
      const dataObj = isoParaDateLocal(dataIso);
      const vencObj = isoParaDateLocal(vencimentoIso || dataIso);
      const parceiroObj = parceiros.find((p) => p.id === parceiroId);

      if (tipoFinal === 'receita' && pacienteSelId && pagadorDiferente && pagadorNome.trim()) {
        salvarPagadorSalvo(pacienteSelId, {
          diferenteDoPaciente: true,
          tipo: pagadorTipo,
          nomeRazaoSocial: pagadorNome.trim(),
          documento: pagadorDocumento.trim(),
          endereco: pagadorEndereco.trim(),
        });
      }

      // =====================================================================
      // CAMINHO A — DESPESA NO CARTÃO DE CRÉDITO EMPRESARIAL (Fatura V4!)
      // =====================================================================
      const contaObjSel = getContaById(contaSelId);
      if (
        !isEdit &&
        tipoFinal === 'despesa' &&
        contaObjSel?.tipoV4 === 'cartao_credito_empresarial' &&
        contasV4.tabelaDisponivel
      ) {
        const okFatura = await contasV4.registrarCompraCartaoEmpresarial({
          contaCartaoId: contaObjSel.id,
          descricao: fornecedor ? `${descricaoEfetiva} (${fornecedor})` : descricaoEfetiva,
          categoria,
          valorTotalCentavos: valorEfetivoCentavos,
          parcelas: Math.max(1, parcelas),
          dataCompra: dataIso,
        });
        if (!okFatura) {
          throw new Error('Não foi possível registrar a compra na fatura do cartão empresarial.');
        }
        onSave({ tipo: 'despesa', descricao: descricaoEfetiva, valor: centavosParaReais(valorEfetivoCentavos) });
        return;
      }

      // =====================================================================
      // CAMINHO B — LIQUIDAÇÃO DE PARCELAS EXISTENTES DO ORÇAMENTO (SEÇÃO 6!)
      // Atualiza as parcelas existentes em vez de duplicar receita!
      // =====================================================================
      if (!isEdit && previaLiquidacao && previaLiquidacao.itens.length > 0 && !modoMultiplasFormas) {
        const ehCartao = modalidade === 'cartao_credito' || modalidade === 'cartao_debito';
        const ehParceria = modalidade === 'parceria';
        const taxaP = ehCartao ? Math.max(0, Number(String(taxaCartaoPerc).replace(',', '.') || 0)) : 0;
        const contaFinalId = ehParceria ? undefined : contaSelId || undefined;
        const contaObj = getContaById(contaFinalId);
        const isContaV4 = Boolean(contaFinalId && contasV4.contas.some((c) => c.id === contaFinalId));

        for (const item of previaLiquidacao.itens) {
          const valorAplicadoReais = centavosParaReais(item.valorAplicadoCentavos);
          const taxaValor = ehCartao ? Math.round(valorAplicadoReais * (taxaP / 100) * 100) / 100 : 0;
          const valorLiquido = Math.max(0, Math.round((valorAplicadoReais - taxaValor) * 100) / 100);
          const orig = obrigacoesAbertas.find((o) => o.id === item.transacaoId)?.original;

          await updateTransacao(item.transacaoId, {
            valor: valorAplicadoReais,
            status: 'pago',
            metodoPagamento: mapModalidadeParaMetodoLegado(modalidade),
            data: dataObj,
            dataLiquidacao: ehCartao && registrarRecebiveisFuturos ? undefined : dataObj,
            contaFinanceiraId: isContaV4 ? contaFinalId : undefined,
            contaBancaria: ehParceria ? undefined : contaObj?.codigoLegado || contaFinalId,
            contaBancariaNome: ehParceria ? undefined : contaObj?.nome,
            operadoraCartao: ehCartao && operadoraSelId ? operadoraSelId : undefined,
            taxaCartaoPercentual: taxaP,
            taxaCartaoValor: taxaValor,
            valorLiquido,
            parcelas: ehCartao ? Math.max(1, parcelas) : 1,
            naturezaMovimento: ehParceria
              ? 'parceria_nao_monetaria'
              : modalidade === 'financiamento_capim'
                ? 'financiamento_capim'
                : 'operacional',
            comprovantes: comprovantes.length > 0 ? comprovantes : orig?.comprovantes,
            observacoes: [orig?.observacoes, observacoes.trim()].filter(Boolean).join(' • ') || undefined,
            pagadorDiferente,
            pagadorTipo,
            pagadorNome: pagadorNome.trim() || undefined,
            pagadorDocumento: pagadorDocumento.trim() || undefined,
            pagadorEndereco: pagadorEndereco.trim() || undefined,
          });

          // Baixa parcial: cria SOMENTE o saldo residual pendente na mesma obrigação (ZERO duplicidade!)
          if (item.acao === 'baixar_parcial' && item.valorRestanteAposCentavos > 0) {
            const residuoReais = centavosParaReais(item.valorRestanteAposCentavos);
            await addTransacao({
              pacienteId: pacienteSelId || orig?.pacienteId || '',
              pacienteNome: pacienteObj?.nome || orig?.pacienteNome,
              orcamentoId: orcamentoSelId || orig?.orcamentoId,
              tipo: 'receita',
              status: 'pendente',
              metodoPagamento: orig?.metodoPagamento || 'pix',
              data: orig?.data || dataObj,
              vencimento: orig?.vencimento || vencObj,
              valor: residuoReais,
              valorLiquido: residuoReais,
              categoria: orig?.categoria || categoria,
              descricao: `${item.descricao.replace(/\s*\(Saldo residual\)$/i, '')} (Saldo residual)`,
              observacoes: `Saldo restante após baixa parcial de ${brl(valorAplicadoReais)} em ${dataIso}.`,
            });
          }
        }

        // Se for venda no cartão com recebíveis futuros, registra cronograma na operadora (NÃO entra como caixa imediato!)
        if (ehCartao && registrarRecebiveisFuturos && contasV4.tabelaDisponivel && (operadoraSelId || contaFinalId)) {
          const contaOpId = contasV4.contas.some((c) => c.id === operadoraSelId)
            ? operadoraSelId
            : contaFinalId || '';
          if (contaOpId) {
            await contasV4.criarRecebiveisVendaCartao({
              contaOperadoraId: contaOpId,
              contaDestinoId: isContaV4 && contaFinalId !== contaOpId ? contaFinalId : null,
              modalidade: modalidade === 'cartao_debito' ? 'debito' : parcelas > 1 ? 'credito_parcelado' : 'credito_vista',
              parcelas: modalidade === 'cartao_debito' ? 1 : Math.max(1, parcelas),
              modoRepasse: 'programado',
              valorBrutoCentavos: previaLiquidacao.totalAlocadoEmParcelasCentavos,
              taxaOperadoraBps: Math.round(taxaP * 100),
              dataVenda: dataIso,
              descricao: descricaoEfetiva,
              orcamentoId: orcamentoSelId || null,
            });
          }
        }

        // Excedente explícito como crédito/adiantamento (somente se usuário autorizou!)
        if (previaLiquidacao.valorAvulsoExcedenteCentavos > 0 && permitirCreditoExcedente) {
          const excReais = centavosParaReais(previaLiquidacao.valorAvulsoExcedenteCentavos);
          await addTransacao({
            pacienteId: pacienteSelId,
            pacienteNome: pacienteObj?.nome,
            orcamentoId: orcamentoSelId || undefined,
            tipo: 'receita',
            status: 'pago',
            metodoPagamento: mapModalidadeParaMetodoLegado(modalidade),
            data: dataObj,
            valor: excReais,
            valorLiquido: excReais,
            categoria,
            descricao: `${descricaoEfetiva} (Adiantamento / Crédito)`,
            contaFinanceiraId: isContaV4 ? contaFinalId : undefined,
            contaBancaria: contaObj?.codigoLegado || contaFinalId,
            contaBancariaNome: contaObj?.nome,
            dataLiquidacao: dataObj,
          });
        }

        toast.success(`Recebimento confirmado: ${previaLiquidacao.resumoTexto}.`);
        onSave({ tipo: 'receita', liquidacaoParcelas: previaLiquidacao.itens.length });
        return;
      }

      // =====================================================================
      // CAMINHO C — MÚLTIPLAS FORMAS DE PAGAMENTO (SPLIT — SEÇÃO 10)
      // =====================================================================
      if (!isEdit && modoMultiplasFormas) {
        // Se há parcelas abertas do orçamento, liquida na proporção exata sem duplicar total!
        if (previaLiquidacao && previaLiquidacao.itens.length > 0) {
          for (const item of previaLiquidacao.itens) {
            if (item.acao === 'quitar_total') {
              await updateTransacao(item.transacaoId, {
                status: 'cancelado',
                observacoes: `Substituída por liquidação composta em ${dataIso} (${formasSplit.length} formas).`,
              });
            } else if (item.acao === 'baixar_parcial' && item.valorRestanteAposCentavos > 0) {
              const residuoReais = centavosParaReais(item.valorRestanteAposCentavos);
              await updateTransacao(item.transacaoId, {
                valor: residuoReais,
                valorLiquido: residuoReais,
                observacoes: `Abatimento parcial via pagamento composto em ${dataIso}.`,
              });
            }
          }
        }

        for (let idx = 0; idx < formasSplit.length; idx++) {
          const f = formasSplit[idx];
          const ehCartao = f.modalidade === 'cartao_credito' || f.modalidade === 'cartao_debito';
          const ehParceria = f.modalidade === 'parceria';
          const taxaP = ehCartao ? Math.max(0, Number(String(f.taxaPercentual).replace(',', '.') || 0)) : 0;
          const taxaVal = ehCartao ? Math.round(f.valorReais * (taxaP / 100) * 100) / 100 : 0;
          const valLiq = Math.max(0, Math.round((f.valorReais - taxaVal) * 100) / 100);
          const contaObj = getContaById(f.contaId);
          const isContaV4 = Boolean(f.contaId && contasV4.contas.some((c) => c.id === f.contaId));

          await addTransacao({
            pacienteId: outraReceitaSemPaciente ? '' : pacienteSelId,
            pacienteNome: outraReceitaSemPaciente ? undefined : pacienteObj?.nome,
            orcamentoId: orcamentoSelId || undefined,
            tipo: tipoFinal,
            status: f.status,
            metodoPagamento: mapModalidadeParaMetodoLegado(f.modalidade),
            data: dataObj,
            vencimento: f.status === 'pendente' ? isoParaDateLocal(f.vencimentoIso) : undefined,
            valor: f.valorReais,
            valorLiquido: valLiq,
            taxaCartaoPercentual: taxaP,
            taxaCartaoValor: taxaVal,
            parcelas: ehCartao ? Math.max(1, f.parcelas) : 1,
            valorParcela: f.parcelas > 1 ? Math.round((f.valorReais / f.parcelas) * 100) / 100 : f.valorReais,
            operadoraCartao: ehCartao && f.operadoraId ? f.operadoraId : undefined,
            contaFinanceiraId: !ehParceria && isContaV4 ? f.contaId : undefined,
            contaBancaria: ehParceria ? undefined : contaObj?.codigoLegado || f.contaId || undefined,
            contaBancariaNome: ehParceria ? undefined : contaObj?.nome,
            dataLiquidacao: f.status === 'pago' && !(ehCartao && registrarRecebiveisFuturos) ? dataObj : undefined,
            naturezaMovimento: ehParceria
              ? 'parceria_nao_monetaria'
              : f.modalidade === 'financiamento_capim'
                ? 'financiamento_capim'
                : 'operacional',
            categoria,
            descricao: `${descricaoEfetiva} — ${MODALIDADES_RECEBIMENTO.find((m) => m.id === f.modalidade)?.label || f.modalidade} (${idx + 1}/${formasSplit.length})`,
            observacoes: observacoes.trim() || undefined,
            comprovantes: comprovantes.length > 0 ? comprovantes : undefined,
            pagadorDiferente,
            pagadorTipo,
            pagadorNome: pagadorNome.trim() || undefined,
            pagadorDocumento: pagadorDocumento.trim() || undefined,
            pagadorEndereco: pagadorEndereco.trim() || undefined,
          });
        }

        toast.success(`Lançamento composto confirmado com ${formasSplit.length} formas de pagamento!`);
        onSave({ tipo: tipoFinal, splitCount: formasSplit.length });
        return;
      }

      // =====================================================================
      // CAMINHO D — LANÇAMENTO SIMPLES / PARCELADO OU EDIÇÃO
      // =====================================================================
      const ehCartao = modalidade === 'cartao_credito' || modalidade === 'cartao_debito';
      const ehParceria = modalidade === 'parceria';
      const taxaP = ehCartao ? Math.max(0, Number(String(taxaCartaoPerc).replace(',', '.') || 0)) : 0;
      const valorBruto = centavosParaReais(valorEfetivoCentavos);
      const taxaValor = ehCartao ? Math.round(valorBruto * (taxaP / 100) * 100) / 100 : 0;
      const valorLiquido = Math.max(0, Math.round((valorBruto - taxaValor) * 100) / 100);
      const contaObj = getContaById(contaSelId);
      const isContaV4 = Boolean(contaSelId && contasV4.contas.some((c) => c.id === contaSelId));

      const payloadBase: any = {
        pacienteId: tipoFinal === 'despesa' ? pacienteSelId || '' : outraReceitaSemPaciente ? '' : pacienteSelId,
        pacienteNome:
          tipoFinal === 'despesa'
            ? pacienteObj?.nome
            : outraReceitaSemPaciente
              ? undefined
              : pacienteObj?.nome,
        orcamentoId: orcamentoSelId || undefined,
        tipo: tipoFinal,
        status: statusFinal,
        metodoPagamento: mapModalidadeParaMetodoLegado(modalidade),
        data: dataObj,
        vencimento: statusFinal === 'pendente' || modalidade === 'pix_parcelado' || modalidade === 'boleto_parcelado' ? vencObj : undefined,
        valor: valorBruto,
        valorLiquido,
        taxaCartaoPercentual: taxaP,
        taxaCartaoValor: taxaValor,
        parcelas: Math.max(1, parcelas),
        valorParcela: parcelas > 1 ? Math.round((valorBruto / parcelas) * 100) / 100 : valorBruto,
        operadoraCartao: ehCartao && operadoraSelId ? operadoraSelId : undefined,
        contaFinanceiraId: !ehParceria && isContaV4 ? contaSelId : undefined,
        contaBancaria: ehParceria ? undefined : contaObj?.codigoLegado || contaSelId || undefined,
        contaBancariaNome: ehParceria ? undefined : contaObj?.nome,
        dataLiquidacao:
          statusFinal === 'pago' && !ehParceria && !(ehCartao && registrarRecebiveisFuturos)
            ? dataObj
            : undefined,
        naturezaMovimento: ehParceria
          ? 'parceria_nao_monetaria'
          : modalidade === 'financiamento_capim'
            ? 'financiamento_capim'
            : 'operacional',
        categoria: tipoFinal === 'despesa' && parceiroObj ? 'parceria' : categoria,
        descricao: fornecedor && tipoFinal === 'despesa' ? `${descricaoEfetiva} — ${fornecedor}` : descricaoEfetiva,
        observacoes: observacoes.trim() || undefined,
        parceiroId: parceiroObj?.id || undefined,
        parceiroNome: parceiroObj?.nome || undefined,
        valorParceiro: parceiroObj && valorParceiroReais > 0 ? valorParceiroReais : undefined,
        comprovantes: comprovantes.length > 0 ? comprovantes : undefined,
        pagadorDiferente: tipoFinal === 'receita' ? pagadorDiferente : false,
        pagadorTipo: tipoFinal === 'receita' ? pagadorTipo : undefined,
        pagadorNome: tipoFinal === 'receita' && pagadorNome.trim() ? pagadorNome.trim() : undefined,
        pagadorDocumento: tipoFinal === 'receita' && pagadorDocumento.trim() ? pagadorDocumento.trim() : undefined,
        pagadorEndereco: tipoFinal === 'receita' && pagadorEndereco.trim() ? pagadorEndereco.trim() : undefined,
      };

      if (isEdit) {
        await updateTransacao(transacao.id, payloadBase);
        toast.success('Transação atualizada com sucesso!');
      } else if ((modalidade === 'pix_parcelado' || modalidade === 'boleto_parcelado') && parcelas > 1) {
        const valorParcBaseCent = Math.floor(valorEfetivoCentavos / parcelas);
        const restoCent = valorEfetivoCentavos - valorParcBaseCent * parcelas;
        for (let i = 0; i < parcelas; i++) {
          const vCent = valorParcBaseCent + (i === parcelas - 1 ? restoCent : 0);
          const vReais = centavosParaReais(vCent);
          const dataVenc = somarMesesSeguro(vencObj, i);
          await addTransacao({
            ...payloadBase,
            valor: vReais,
            valorLiquido: vReais,
            parcelas: 1,
            valorParcela: vReais,
            vencimento: dataVenc,
            data: i === 0 && statusFinal === 'pago' ? dataObj : dataVenc,
            status: i === 0 ? statusFinal : 'pendente',
            dataLiquidacao: i === 0 && statusFinal === 'pago' ? dataObj : undefined,
            descricao: `${descricaoEfetiva} (Parcela ${i + 1}/${parcelas})`,
          });
        }
        toast.success(`${parcelas} parcelas registradas com cronograma automático!`);
      } else {
        await addTransacao(payloadBase);

        // Cartão de crédito/débito com recebíveis futuros (distinção venda vs liquidação bancária!)
        if (
          tipoFinal === 'receita' &&
          ehCartao &&
          registrarRecebiveisFuturos &&
          contasV4.tabelaDisponivel &&
          (operadoraSelId || contaSelId)
        ) {
          const contaOpId = contasV4.contas.some((c) => c.id === operadoraSelId) ? operadoraSelId : contaSelId;
          if (contaOpId) {
            await contasV4.criarRecebiveisVendaCartao({
              contaOperadoraId: contaOpId,
              contaDestinoId: isContaV4 && contaSelId !== contaOpId ? contaSelId : null,
              modalidade: modalidade === 'cartao_debito' ? 'debito' : parcelas > 1 ? 'credito_parcelado' : 'credito_vista',
              parcelas: modalidade === 'cartao_debito' ? 1 : Math.max(1, parcelas),
              modoRepasse: 'programado',
              valorBrutoCentavos: valorEfetivoCentavos,
              taxaOperadoraBps: Math.round(taxaP * 100),
              dataVenda: dataIso,
              descricao: descricaoEfetiva,
              orcamentoId: orcamentoSelId || null,
            });
          }
        }

        // Repasse de parceiro se configurado
        if (tipoFinal === 'receita' && parceiroObj && valorParceiroReais > 0) {
          await addTransacao({
            pacienteId: pacienteSelId,
            tipo: 'despesa',
            status: statusFinal,
            categoria: 'parceria',
            metodoPagamento: payloadBase.metodoPagamento,
            data: dataObj,
            descricao: `Repasse parceiro ${parceiroObj.nome} — ${descricaoEfetiva}`,
            valor: valorParceiroReais,
            valorLiquido: valorParceiroReais,
            parceiroId: parceiroObj.id,
            parceiroNome: parceiroObj.nome,
            valorParceiro: valorParceiroReais,
          });
        }

        const msgSucesso =
          operacao === 'despesa'
            ? statusFinal === 'pago'
              ? 'Despesa registrada e baixada com sucesso!'
              : 'Conta a pagar registrada com sucesso!'
            : operacao === 'conta_a_receber'
              ? 'Conta a receber registrada com sucesso!'
              : ehParceria
                ? 'Compensação por parceria registrada (sem impacto bancário)!'
                : 'Recebimento confirmado com sucesso!';
        toast.success(msgSucesso);
      }

      onSave(payloadBase);
    } catch (err: any) {
      console.error('Erro ao salvar transação:', err);
      toast.error(err?.message || 'Erro de comunicação com o servidor. Nenhum dado foi perdido — tente novamente.');
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const labelBotaoPrincipal = isEdit
    ? 'Salvar alterações'
    : operacao === 'despesa'
      ? despesaSituacao === 'pendente'
        ? 'Registrar conta a pagar'
        : 'Registrar despesa'
      : operacao === 'conta_a_receber'
        ? 'Registrar conta a receber'
        : operacao === 'transferencia'
          ? 'Confirmar transferência'
          : 'Confirmar recebimento';

  const modalidadesLista = operacao === 'despesa' ? MODALIDADES_DESPESA : MODALIDADES_RECEBIMENTO;

  const contasFiltradasParaModalidade = useMemo(() => {
    if (operacao === 'despesa') return contasAtivas;
    if (modalidade === 'dinheiro') {
      const caixas = contasAtivas.filter((c) => c.tipoV4 === 'caixa_fisico' || /caixa/i.test(c.nome));
      return caixas.length > 0 ? caixas : contasAtivas.filter((c) => c.tipoV4 !== 'cartao_credito_empresarial');
    }
    return contasAtivas.filter((c) => c.tipoV4 !== 'cartao_credito_empresarial');
  }, [contasAtivas, operacao, modalidade]);

  const opcoesAdicionaisContagem = [
    pagadorDiferente,
    Boolean(parceiroId),
    comprovantes.length > 0,
    Boolean(observacoes.trim()),
    Boolean(fornecedor.trim()),
  ].filter(Boolean).length;

  return (
    <>
      <Dialog open={isOpen && !modalTransferenciaOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          mobileFullScreen
          className="w-full sm:max-w-2xl max-h-[92vh] p-0 flex flex-col overflow-hidden gap-0"
          data-testid="modal-nova-transacao-v450"
        >
          {/* CABEÇALHO FIXO COMPACTO */}
          <DialogHeader className="px-4 sm:px-6 pt-4 pb-3 border-b shrink-0 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle className="text-base sm:text-lg font-semibold">
                {isEdit
                  ? 'Editar Transação'
                  : etapaEscolhaOperacao
                    ? 'Nova Transação'
                    : operacao === 'despesa'
                      ? 'Registrar Despesa'
                      : operacao === 'conta_a_receber'
                        ? 'Registrar Conta a Receber'
                        : 'Registrar Recebimento'}
              </DialogTitle>

              {!isEdit && !etapaEscolhaOperacao && (
                <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setModoPreenchimento('manual')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      modoPreenchimento === 'manual'
                        ? 'bg-background text-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                    data-testid="btn-modo-manual-transacao"
                  >
                    Manual
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoPreenchimento('inteligente')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors inline-flex items-center gap-1 ${
                      modoPreenchimento === 'inteligente'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                    data-testid="btn-modo-inteligente-transacao"
                  >
                    <Sparkles className="h-3 w-3" />
                    Inteligente
                  </button>
                </div>
              )}
            </div>

            {/* Alternador rápido entre as 4 operações quando não está editando */}
            {!isEdit && !etapaEscolhaOperacao && (
              <div className="flex flex-wrap gap-1.5" data-testid="switcher-operacao-financeira">
                {(
                  [
                    { id: 'recebimento', label: 'Recebimento', icon: ArrowDownCircle },
                    { id: 'despesa', label: 'Despesa', icon: ArrowUpCircle },
                    { id: 'conta_a_receber', label: 'Conta a receber', icon: CalendarClock },
                    { id: 'transferencia', label: 'Transferir', icon: ArrowRightLeft },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const ativa = operacao === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === 'transferencia') {
                          setModalTransferenciaOpen(true);
                          return;
                        }
                        setOperacao(item.id);
                        setCategoria(
                          item.id === 'despesa' ? 'Material Odontológico' : 'Tratamento Odontológico'
                        );
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                        ativa
                          ? 'bg-primary/10 border-primary/40 text-primary'
                          : 'bg-background border-border text-muted-foreground hover:text-foreground'
                      }`}
                      data-testid={`tab-op-${item.id}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </DialogHeader>

          {/* ÁREA ÚNICA DE ROLAGEM (ZERO rolagem aninhada, ZERO sobreposição do rodapé!) */}
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
              {/* TELA INICIAL OPCIONAL DE SELEÇÃO DAS 4 OPERAÇÕES (SEÇÃO 2) */}
              {etapaEscolhaOperacao && !isEdit ? (
                <div className="space-y-4" data-testid="seletor-operacao-inicial">
                  <p className="text-xs sm:text-sm text-muted-foreground">
                    Escolha o tipo de movimentação ou descreva naturalmente com o preenchimento inteligente:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setOperacao('recebimento');
                        setEtapaEscolhaOperacao(false);
                      }}
                      className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 hover:bg-emerald-500/10 p-4 text-left space-y-1 transition-colors"
                      data-testid="card-op-recebimento"
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm text-emerald-700 dark:text-emerald-300">
                        <ArrowDownCircle className="h-5 w-5" />
                        Registrar recebimento
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Receber PIX, dinheiro, cartão, baixar parcelas ou quitar tratamento
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOperacao('despesa');
                        setCategoria('Material Odontológico');
                        setEtapaEscolhaOperacao(false);
                      }}
                      className="rounded-xl border border-rose-500/35 bg-rose-500/5 hover:bg-rose-500/10 p-4 text-left space-y-1 transition-colors"
                      data-testid="card-op-despesa"
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm text-rose-700 dark:text-rose-300">
                        <ArrowUpCircle className="h-5 w-5" />
                        Registrar despesa
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Despesa já paga, conta a pagar ou compra no cartão empresarial
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOperacao('conta_a_receber');
                        setEtapaEscolhaOperacao(false);
                      }}
                      className="rounded-xl border border-amber-500/35 bg-amber-500/5 hover:bg-amber-500/10 p-4 text-left space-y-1 transition-colors"
                      data-testid="card-op-conta-receber"
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm text-amber-700 dark:text-amber-300">
                        <CalendarClock className="h-5 w-5" />
                        Registrar conta a receber
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Lançar parcela futura, boleto ou valor pendente de recebimento
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOperacao('transferencia');
                        setModalTransferenciaOpen(true);
                      }}
                      className="rounded-xl border border-blue-500/35 bg-blue-500/5 hover:bg-blue-500/10 p-4 text-left space-y-1 transition-colors"
                      data-testid="card-op-transferencia"
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm text-blue-700 dark:text-blue-300">
                        <ArrowRightLeft className="h-5 w-5" />
                        Transferir entre contas
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Movimentar saldo entre bancos/caixa sem gerar receita ou despesa
                      </p>
                    </button>
                  </div>

                  <TransacaoInteligentePanel
                    pacientes={pacientes}
                    orcamentos={orcamentos || []}
                    transacoes={transacoes}
                    contas={contasAtivas}
                    operadoras={operadoras}
                    onAplicarInterpretacao={handleAplicarInterpretacao}
                  />
                </div>
              ) : (
                <>
                  {/* MODO INTELIGENTE (TEXTO OU DITADO — SEÇÃO 11) */}
                  {modoPreenchimento === 'inteligente' && !isEdit && (
                    <TransacaoInteligentePanel
                      pacientes={pacientes}
                      orcamentos={orcamentos || []}
                      transacoes={transacoes}
                      contas={contasAtivas}
                      operadoras={operadoras}
                      onAplicarInterpretacao={handleAplicarInterpretacao}
                      onIrParaManual={() => setModoPreenchimento('manual')}
                    />
                  )}

                  {/* =========================================================== */}
                  {/* FLUXO 1 & 3: RECEBIMENTO / CONTA A RECEBER (6 CAMPOS CHAVE) */}
                  {/* =========================================================== */}
                  {(operacao === 'recebimento' || operacao === 'conta_a_receber') && (
                    <div className="space-y-4">
                      {/* Linha 1: Paciente + Tratamento/Orçamento */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Label className="text-xs font-semibold">
                              {outraReceitaSemPaciente ? 'Origem da receita' : 'Paciente *'}
                            </Label>
                            <div className="flex items-center gap-2">
                              {!outraReceitaSemPaciente && (
                                <button
                                  type="button"
                                  onClick={() => setIsQuickPatientModalOpen(true)}
                                  className="text-[11px] font-medium text-emerald-600 hover:underline inline-flex items-center gap-0.5"
                                >
                                  <Plus className="h-3 w-3" /> Novo
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const next = !outraReceitaSemPaciente;
                                  setOutraReceitaSemPaciente(next);
                                  if (next) {
                                    setPacienteSelId('');
                                    setOrcamentoSelId('');
                                  }
                                }}
                                className="text-[11px] text-muted-foreground hover:text-foreground underline"
                              >
                                {outraReceitaSemPaciente ? 'Vincular paciente' : 'Sem paciente'}
                              </button>
                            </div>
                          </div>

                          {outraReceitaSemPaciente ? (
                            <Input
                              value={descricao}
                              onChange={(e) => setDescricao(e.target.value)}
                              placeholder="Ex: Consultoria, locação, reembolso..."
                              className="h-9 text-sm"
                              data-testid="input-outra-receita-desc"
                            />
                          ) : (
                            <PacienteCombobox
                              id="paciente-tx"
                              pacientes={pacientes}
                              value={pacienteSelId}
                              fallbackNome={transacao?.pacienteNome}
                              onChange={(val) => {
                                setPacienteSelId(val);
                                setOrcamentoSelId('');
                                setParcelasSelecionadasIds([]);
                              }}
                              onAddNew={() => setIsQuickPatientModalOpen(true)}
                              placeholder="Buscar paciente..."
                            />
                          )}
                        </div>

                        {!outraReceitaSemPaciente && (
                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                              Tratamento / Orçamento {orcamentosDoPaciente.length > 1 ? '(escolha)' : '(opcional)'}
                            </Label>
                            <Select
                              value={orcamentoSelId || 'nenhum'}
                              onValueChange={(val) => {
                                const nextId = val === 'nenhum' ? '' : val;
                                setOrcamentoSelId(nextId);
                                setParcelasSelecionadasIds([]);
                                const chosen = orcamentosDoPaciente.find((o: any) => o.id === nextId);
                                if (chosen && !descricao.trim()) {
                                  setDescricao(chosen.titulo || chosen.itens?.[0]?.nome || '');
                                }
                              }}
                            >
                              <SelectTrigger className="h-9 text-xs" data-testid="select-orcamento-vinculado">
                                <SelectValue
                                  placeholder={
                                    orcamentosDoPaciente.length === 0
                                      ? 'Sem orçamento aprovado'
                                      : orcamentosDoPaciente.length > 1
                                        ? `Selecione entre ${orcamentosDoPaciente.length} tratamentos...`
                                        : 'Selecionar orçamento'
                                  }
                                />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="nenhum" className="text-xs">
                                  Avulso (sem orçamento vinculado)
                                </SelectItem>
                                {orcamentosDoPaciente.map((o: any) => (
                                  <SelectItem key={o.id} value={o.id} className="text-xs">
                                    {o.titulo || o.itens?.[0]?.nome || `Orçamento #${String(o.id).slice(0, 8)}`} —{' '}
                                    {brl(Number(o.total || 0))}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </div>

                      {/* RESUMO FINANCEIRO COMPACTO DO ORÇAMENTO (SEÇÃO 5) */}
                      {resumoOrcamento && (
                        <div
                          className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2.5"
                          data-testid="resumo-financeiro-compacto"
                        >
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                            <div>
                              <span className="text-[10px] text-muted-foreground block">Contratado</span>
                              <strong className="text-foreground">
                                {brl(centavosParaReais(resumoOrcamento.totalContratadoCentavos))}
                              </strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-muted-foreground block">Recebido</span>
                              <strong className="text-emerald-600 dark:text-emerald-400">
                                {brl(centavosParaReais(resumoOrcamento.totalEfetivamenteRecebidoCentavos))}
                              </strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-muted-foreground block">Saldo em aberto</span>
                              <strong className="text-amber-700 dark:text-amber-300">
                                {brl(centavosParaReais(resumoOrcamento.saldoEmAbertoCentavos))}
                              </strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-muted-foreground block">Este lançamento</span>
                              <strong className="text-primary">
                                {brl(centavosParaReais(resumoOrcamento.valorLancamentoAtualCentavos))}
                              </strong>
                            </div>
                            <div className="col-span-2 sm:col-span-1">
                              <span className="text-[10px] text-muted-foreground block">Saldo após</span>
                              <strong className="text-foreground">
                                {brl(centavosParaReais(resumoOrcamento.saldoAposLancamentoCentavos))}
                              </strong>
                            </div>
                          </div>

                          {(resumoOrcamento.parcelasFuturasPendentesCentavos > 0 ||
                            resumoOrcamento.recebiveisCartaoAguardandoCentavos > 0) && (
                            <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground pt-1 border-t border-emerald-500/20">
                              {resumoOrcamento.parcelasFuturasPendentesCentavos > 0 && (
                                <span>
                                  Parcelas futuras em aberto:{' '}
                                  <strong>{brl(centavosParaReais(resumoOrcamento.parcelasFuturasPendentesCentavos))}</strong>
                                </span>
                              )}
                              {resumoOrcamento.recebiveisCartaoAguardandoCentavos > 0 && (
                                <span>
                                  • Recebíveis de cartão aguardando repasse:{' '}
                                  <strong>{brl(centavosParaReais(resumoOrcamento.recebiveisCartaoAguardandoCentavos))}</strong>
                                </span>
                              )}
                            </div>
                          )}

                          {/* Atalhos rápidos de valor */}
                          {resumoOrcamento.saldoEmAbertoCentavos > 0 && !modoMultiplasFormas && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] px-2.5"
                                onClick={() => setValorReais(resumoOrcamento.atalhos.totalReais)}
                                data-testid="btn-atalho-saldo-total"
                              >
                                Saldo total ({brl(resumoOrcamento.atalhos.totalReais)})
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] px-2.5"
                                onClick={() => setValorReais(resumoOrcamento.atalhos.cinquentaPorCentoReais)}
                                data-testid="btn-atalho-50-saldo"
                              >
                                50% ({brl(resumoOrcamento.atalhos.cinquentaPorCentoReais)})
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] px-2.5"
                                onClick={() => setValorReais(resumoOrcamento.atalhos.vinteCincoPorCentoReais)}
                                data-testid="btn-atalho-25-saldo"
                              >
                                25% ({brl(resumoOrcamento.atalhos.vinteCincoPorCentoReais)})
                              </Button>
                            </div>
                          )}

                          {resumoOrcamento.excedeSaldoEmAberto && !isEdit && (
                            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs space-y-1.5">
                              <p className="font-medium text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                Valor superior ao saldo em aberto em{' '}
                                {brl(centavosParaReais(resumoOrcamento.excessoCentavos))}.
                              </p>
                              <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                                <Checkbox
                                  checked={permitirCreditoExcedente}
                                  onCheckedChange={(v) => setPermitirCreditoExcedente(Boolean(v))}
                                />
                                <span>Registrar excedente explicitamente como crédito / adiantamento</span>
                              </label>
                            </div>
                          )}
                        </div>
                      )}

                      {/* INTEGRAÇÃO CRÍTICA COM PARCELAS EXISTENTES (SEÇÃO 6) */}
                      {operacao === 'recebimento' && obrigacoesAbertas.length > 0 && !isEdit && (
                        <div
                          className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-3 space-y-2.5"
                          data-testid="bloco-liquidacao-parcelas"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 text-xs font-semibold text-blue-900 dark:text-blue-200 cursor-pointer">
                              <Checkbox
                                checked={liquidarParcelasAtivo}
                                onCheckedChange={(v) => setLiquidarParcelasAtivo(Boolean(v))}
                              />
                              <span>
                                Liquidar parcelas em aberto deste orçamento ({obrigacoesAbertas.length}) — sem duplicar receita
                              </span>
                            </label>
                            {liquidarParcelasAtivo && (
                              <button
                                type="button"
                                className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                                onClick={() => {
                                  if (parcelasSelecionadasIds.length === obrigacoesAbertas.length) {
                                    setParcelasSelecionadasIds([]);
                                  } else {
                                    setParcelasSelecionadasIds(obrigacoesAbertas.map((o) => o.id));
                                    const soma = obrigacoesAbertas.reduce((s, o) => s + o.valorCentavos, 0);
                                    if (!modoMultiplasFormas) setValorReais(centavosParaReais(soma));
                                  }
                                }}
                              >
                                {parcelasSelecionadasIds.length === obrigacoesAbertas.length
                                  ? 'Limpar seleção'
                                  : 'Selecionar todas'}
                              </button>
                            )}
                          </div>

                          {liquidarParcelasAtivo && (
                            <>
                              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                                {obrigacoesAbertas.map((ob) => {
                                  const marcada = parcelasSelecionadasIds.includes(ob.id);
                                  return (
                                    <label
                                      key={ob.id}
                                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                                        marcada
                                          ? 'border-blue-500/50 bg-blue-500/10'
                                          : 'border-border/70 bg-background hover:bg-muted/40'
                                      }`}
                                    >
                                      <span className="flex items-center gap-2 min-w-0">
                                        <Checkbox
                                          checked={marcada}
                                          onCheckedChange={(chk) => {
                                            const next = chk
                                              ? [...parcelasSelecionadasIds, ob.id]
                                              : parcelasSelecionadasIds.filter((id) => id !== ob.id);
                                            setParcelasSelecionadasIds(next);
                                            if (next.length > 0 && !modoMultiplasFormas) {
                                              const soma = obrigacoesAbertas
                                                .filter((x) => next.includes(x.id))
                                                .reduce((s, x) => s + x.valorCentavos, 0);
                                              setValorReais(centavosParaReais(soma));
                                            }
                                          }}
                                        />
                                        <span className="truncate font-medium">{ob.descricao}</span>
                                        {ob.vencimentoIso && (
                                          <span className="text-[10px] text-muted-foreground shrink-0">
                                            Venc. {ob.vencimentoIso.split('-').reverse().join('/')}
                                          </span>
                                        )}
                                      </span>
                                      <strong className="shrink-0">{brl(centavosParaReais(ob.valorCentavos))}</strong>
                                    </label>
                                  );
                                })}
                              </div>

                              {previaLiquidacao && (
                                <div
                                  className="rounded-lg bg-background/90 border border-blue-500/25 p-2 text-[11px] space-y-1"
                                  data-testid="previa-liquidacao-parcelas"
                                >
                                  <p className="font-semibold text-blue-800 dark:text-blue-300">
                                    Prévia da baixa: {previaLiquidacao.resumoTexto}
                                  </p>
                                  {previaLiquidacao.itens.map((it) => (
                                    <div key={it.transacaoId} className="flex justify-between gap-2 text-muted-foreground">
                                      <span className="truncate">{it.descricao}</span>
                                      <span className="shrink-0">
                                        {it.acao === 'quitar_total' ? (
                                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                            Quitar {brl(centavosParaReais(it.valorAplicadoCentavos))}
                                          </span>
                                        ) : (
                                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                                            Baixar {brl(centavosParaReais(it.valorAplicadoCentavos))} (resta{' '}
                                            {brl(centavosParaReais(it.valorRestanteAposCentavos))})
                                          </span>
                                        )}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* =========================================================== */}
                  {/* FLUXO 2: DESPESA SIMPLIFICADA (6-7 CAMPOS CHAVE — SEÇÃO 12) */}
                  {/* =========================================================== */}
                  {operacao === 'despesa' && (
                    <div className="space-y-3">
                      {!isEdit && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-500/25 bg-indigo-500/5 px-3 py-2 text-xs">
                          <span className="text-muted-foreground flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                            Tem a foto da nota ou cupom fiscal?
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => {
                              onClose();
                              setScannerModalOpen(true);
                            }}
                          >
                            Escanear nota
                          </Button>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Descrição da despesa *</Label>
                          <Input
                            value={descricao}
                            onChange={(e) => setDescricao(e.target.value)}
                            placeholder="Ex: Resina composta, Aluguel, Laboratório..."
                            className="h-9 text-sm"
                            data-testid="input-despesa-descricao"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Categoria *</Label>
                          <Select value={categoria} onValueChange={setCategoria}>
                            <SelectTrigger className="h-9 text-xs" data-testid="select-despesa-categoria">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {CATEGORIAS_DESPESA.map((cat) => (
                                <SelectItem key={cat} value={cat} className="text-xs">
                                  {cat}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {/* Situação da Despesa: Pago x Conta a Pagar */}
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">Situação:</span>
                        <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setDespesaSituacao('pago')}
                            className={`px-3 py-1 rounded-md font-medium transition-colors ${
                              despesaSituacao === 'pago'
                                ? 'bg-emerald-600 text-white'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                            data-testid="btn-despesa-situacao-pago"
                          >
                            Já paga
                          </button>
                          <button
                            type="button"
                            onClick={() => setDespesaSituacao('pendente')}
                            className={`px-3 py-1 rounded-md font-medium transition-colors ${
                              despesaSituacao === 'pendente'
                                ? 'bg-amber-600 text-white'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                            data-testid="btn-despesa-situacao-pendente"
                          >
                            Conta a pagar
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* =========================================================== */}
                  {/* BLOCO COMUM DE VALOR + FORMA + CONTA + DATA (SEÇÕES 9 & 10) */}
                  {/* =========================================================== */}
                  {!modoMultiplasFormas ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">
                            {operacao === 'despesa' ? 'Valor da despesa *' : 'Valor *'}
                          </Label>
                          <CampoMoedaBRL
                            value={valorReais}
                            onChange={(v) => setValorReais(v)}
                            placeholder="0,00"
                            data-testid="input-valor-transacao"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Forma de pagamento *</Label>
                          <Select
                            value={modalidade}
                            onValueChange={(v) => handleMudarModalidade(v as ModalidadePagamentoExpandida)}
                          >
                            <SelectTrigger className="h-9 text-xs" data-testid="select-forma-pagamento">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {modalidadesLista.map((m) => (
                                <SelectItem key={m.id} value={m.id} className="text-xs">
                                  {m.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">
                            {operacao === 'conta_a_receber' || (operacao === 'despesa' && despesaSituacao === 'pendente')
                              ? 'Vencimento *'
                              : operacao === 'despesa'
                                ? 'Data do pagamento *'
                                : 'Data do recebimento *'}
                          </Label>
                          <Input
                            type="date"
                            value={
                              operacao === 'conta_a_receber' || (operacao === 'despesa' && despesaSituacao === 'pendente')
                                ? vencimentoIso
                                : dataIso
                            }
                            onChange={(e) => {
                              if (
                                operacao === 'conta_a_receber' ||
                                (operacao === 'despesa' && despesaSituacao === 'pendente')
                              ) {
                                setVencimentoIso(e.target.value);
                              } else {
                                setDataIso(e.target.value);
                              }
                            }}
                            className="h-9 text-xs"
                            data-testid="input-data-transacao"
                          />
                        </div>
                      </div>

                      {/* Campos condicionais da forma de pagamento escolhida (Seção 9) */}
                      {modalidade === 'parceria' ? (
                        <div className="rounded-lg border border-purple-500/35 bg-purple-500/10 p-2.5 text-xs text-purple-800 dark:text-purple-300 flex items-center gap-2">
                          <Handshake className="h-4 w-4 shrink-0" />
                          <span>
                            <strong>Compensação não monetária (Parceria):</strong> não gera saldo bancário fictício.
                          </span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {(modalidade === 'cartao_credito' || modalidade === 'cartao_debito') &&
                            operacao !== 'despesa' &&
                            operadoras.length > 0 && (
                              <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Operadora / Maquininha</Label>
                                <Select value={operadoraSelId || 'nenhuma'} onValueChange={(v) => handleMudarOperadora(v === 'nenhuma' ? '' : v)}>
                                  <SelectTrigger className="h-9 text-xs" data-testid="select-operadora-cartao">
                                    <SelectValue placeholder="Selecione a operadora..." />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="nenhuma" className="text-xs">Selecione...</SelectItem>
                                    {operadoras.map((op) => (
                                      <SelectItem key={op.id} value={op.id} className="text-xs">
                                        {op.nome}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            )}

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <Label className="text-xs font-semibold">
                                {operacao === 'despesa'
                                  ? 'Conta de origem / Cartão'
                                  : modalidade === 'dinheiro'
                                    ? 'Caixa físico'
                                    : 'Conta de destino'}
                                {operacao !== 'conta_a_receber' &&
                                !(operacao === 'despesa' && despesaSituacao === 'pendente')
                                  ? ' *'
                                  : ' (opcional)'}
                              </Label>
                              <button
                                type="button"
                                onClick={() => setModalContasOpen(true)}
                                className="text-[11px] text-primary hover:underline"
                              >
                                + Contas
                              </button>
                            </div>
                            <Select value={contaSelId || 'nenhuma'} onValueChange={(v) => setContaSelId(v === 'nenhuma' ? '' : v)}>
                              <SelectTrigger className="h-9 text-xs" data-testid="select-conta-financeira">
                                <SelectValue placeholder="Selecione a conta..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="nenhuma" className="text-xs">Selecione a conta...</SelectItem>
                                {contasFiltradasParaModalidade.map((c) => (
                                  <SelectItem key={c.id} value={c.id} className="text-xs">
                                    {c.nome}
                                    {c.tipoV4 === 'cartao_credito_empresarial' ? ' (Cartão Empresarial)' : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          {(modalidade === 'cartao_credito' ||
                            modalidade === 'pix_parcelado' ||
                            modalidade === 'boleto_parcelado' ||
                            (operacao === 'despesa' && getContaById(contaSelId)?.tipoV4 === 'cartao_credito_empresarial')) && (
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Parcelas</Label>
                                <Input
                                  type="number"
                                  min={1}
                                  max={36}
                                  value={parcelas}
                                  onChange={(e) => handleMudarParcelas(Number(e.target.value))}
                                  className="h-9 text-xs"
                                  data-testid="input-parcelas-transacao"
                                />
                              </div>

                              {(modalidade === 'cartao_credito' || modalidade === 'cartao_debito') && operacao !== 'despesa' && (
                                <div className="space-y-1.5">
                                  <Label className="text-xs font-semibold">Taxa (%)</Label>
                                  <CampoPercentualBR
                                    value={Number(String(taxaCartaoPerc).replace(',', '.') || 0)}
                                    onChange={(v) => setTaxaCartaoPerc(v > 0 ? String(v) : '')}
                                    placeholder="0,00"
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Cartão: aviso claro de liquidação futura vs dinheiro no banco */}
                      {(modalidade === 'cartao_credito' || modalidade === 'cartao_debito') && operacao === 'recebimento' && (
                        <div className="rounded-lg border border-blue-500/25 bg-blue-500/5 p-2.5 text-xs space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-muted-foreground">
                              {parcelas > 1 ? `${parcelas}x de ${brl(valorReais / parcelas)}` : `À vista ${brl(valorReais)}`}
                              {Number(String(taxaCartaoPerc).replace(',', '.') || 0) > 0 && (
                                <>
                                  {' • '}Líquido previsto:{' '}
                                  <strong className="text-foreground">
                                    {brl(
                                      valorReais *
                                        (1 - Number(String(taxaCartaoPerc).replace(',', '.') || 0) / 100)
                                    )}
                                  </strong>
                                </>
                              )}
                            </span>
                            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                              <Checkbox
                                checked={registrarRecebiveisFuturos}
                                onCheckedChange={(v) => setRegistrarRecebiveisFuturos(Boolean(v))}
                              />
                              <span>Registrar como recebível da operadora (não entra no banco antes do repasse)</span>
                            </label>
                          </div>
                        </div>
                      )}

                      {modalidade === 'financiamento_capim' && (
                        <div className="rounded-lg border border-teal-500/30 bg-teal-500/10 p-2.5 text-xs text-teal-800 dark:text-teal-300">
                          <strong>Financiamento Capim:</strong> controle de recebíveis, taxas e liquidação preservado sem misturar com caixa imediato.
                        </div>
                      )}

                      {/* Botão discreto para Múltiplas Formas de Pagamento (Seção 10) */}
                      {!isEdit && operacao !== 'despesa' && (
                        <div className="pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1.5"
                            onClick={handleAtivarMultiplasFormas}
                            data-testid="btn-adicionar-outra-forma"
                          >
                            <Split className="h-3.5 w-3.5 text-primary" />
                            Adicionar outra forma de pagamento
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* COMPOSITOR DE MÚLTIPLAS FORMAS DE PAGAMENTO (SEÇÃO 10) */
                    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-3" data-testid="bloco-multiplas-formas">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold flex items-center gap-1.5">
                          <Split className="h-4 w-4 text-primary" />
                          Múltiplas formas de pagamento ({formasSplit.length}) — Soma:{' '}
                          <strong>{brl(centavosParaReais(valorEfetivoCentavos))}</strong>
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => setModoMultiplasFormas(false)}
                        >
                          Voltar para 1 forma
                        </Button>
                      </div>

                      <div className="space-y-2.5">
                        {formasSplit.map((f, idx) => (
                          <div key={f.id} className="rounded-lg border bg-background p-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-muted-foreground">
                                {idx + 1}ª forma de pagamento
                              </span>
                              {formasSplit.length > 2 && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="h-6 w-6 text-destructive"
                                  onClick={() =>
                                    setFormasSplit((prev) => prev.filter((x) => x.id !== f.id))
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <Select
                                value={f.modalidade}
                                onValueChange={(v) => {
                                  const mod = v as ModalidadePagamentoExpandida;
                                  const pad = resolverContaPadraoExplicita(mod);
                                  handleAtualizarFormaSplit(f.id, {
                                    modalidade: mod,
                                    contaId: pad.contaId,
                                    operadoraId: pad.operadoraId,
                                  });
                                }}
                              >
                                <SelectTrigger className="h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {MODALIDADES_RECEBIMENTO.map((m) => (
                                    <SelectItem key={m.id} value={m.id} className="text-xs">
                                      {m.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>

                              <CampoMoedaBRL
                                value={f.valorReais}
                                onChange={(v) =>
                                  handleAtualizarFormaSplit(f.id, {
                                    valorReais: v,
                                    valorManualEditado: true,
                                  })
                                }
                              />

                              {f.modalidade !== 'parceria' ? (
                                <Select
                                  value={f.contaId || 'nenhuma'}
                                  onValueChange={(v) =>
                                    handleAtualizarFormaSplit(f.id, { contaId: v === 'nenhuma' ? '' : v })
                                  }
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue placeholder="Conta..." />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="nenhuma" className="text-xs">Selecione a conta...</SelectItem>
                                    {contasFiltradasParaModalidade.map((c) => (
                                      <SelectItem key={c.id} value={c.id} className="text-xs">
                                        {c.nome}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <Badge variant="secondary" className="h-8 justify-center text-[11px]">
                                  Não monetária
                                </Badge>
                              )}
                            </div>

                            {(f.modalidade === 'cartao_credito' || f.modalidade === 'cartao_debito') && (
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                <Select
                                  value={f.operadoraId || 'nenhuma'}
                                  onValueChange={(v) =>
                                    handleAtualizarFormaSplit(f.id, { operadoraId: v === 'nenhuma' ? '' : v })
                                  }
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue placeholder="Operadora..." />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="nenhuma" className="text-xs">Operadora...</SelectItem>
                                    {operadoras.map((op) => (
                                      <SelectItem key={op.id} value={op.id} className="text-xs">
                                        {op.nome}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <Input
                                  type="number"
                                  min={1}
                                  max={24}
                                  value={f.parcelas}
                                  onChange={(e) =>
                                    handleAtualizarFormaSplit(f.id, {
                                      parcelas: Math.max(1, Number(e.target.value) || 1),
                                    })
                                  }
                                  placeholder="Parcelas"
                                  className="h-8 text-xs"
                                />
                                <CampoPercentualBR
                                  value={Number(String(f.taxaPercentual).replace(',', '.') || 0)}
                                  onChange={(v) =>
                                    handleAtualizarFormaSplit(f.id, { taxaPercentual: v > 0 ? String(v) : '' })
                                  }
                                  placeholder="Taxa %"
                                />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs gap-1"
                        onClick={handleAdicionarFormaSplit}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar mais uma forma
                      </Button>
                    </div>
                  )}

                  {/* =========================================================== */}
                  {/* OPÇÕES ADICIONAIS RECOLHÍVEIS (SEÇÃO 8)                     */}
                  {/* =========================================================== */}
                  <div className="rounded-xl border border-border/80 bg-muted/15">
                    <button
                      type="button"
                      onClick={() => setOpcoesAdicionaisAbertas((v) => !v)}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-left hover:bg-muted/30 rounded-xl"
                      data-testid="btn-toggle-opcoes-adicionais"
                    >
                      <span className="flex items-center gap-2">
                        <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>Opções adicionais</span>
                        {opcoesAdicionaisContagem > 0 && (
                          <Badge variant="secondary" className="text-[10px] h-5">
                            {opcoesAdicionaisContagem} ativa(s)
                          </Badge>
                        )}
                      </span>
                      {opcoesAdicionaisAbertas ? (
                        <ChevronUp className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      )}
                    </button>

                    {opcoesAdicionaisAbertas && (
                      <div
                        className="px-3.5 pb-3.5 pt-2 border-t space-y-3"
                        data-testid="conteudo-opcoes-adicionais"
                      >
                        {/* Descrição personalizada e Categoria */}
                        {operacao !== 'despesa' && !outraReceitaSemPaciente && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <Label className="text-xs">Descrição personalizada (automática se vazia)</Label>
                              <Input
                                value={descricao}
                                onChange={(e) => setDescricao(e.target.value)}
                                placeholder="Auto-preenchida pelo orçamento/paciente"
                                className="h-8 text-xs bg-background"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Categoria</Label>
                              <Select value={categoria} onValueChange={setCategoria}>
                                <SelectTrigger className="h-8 text-xs bg-background">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {CATEGORIAS_RECEITA.map((cat) => (
                                    <SelectItem key={cat} value={cat} className="text-xs">
                                      {cat}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        )}

                        {operacao === 'despesa' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <Label className="text-xs">Fornecedor (opcional)</Label>
                              <Input
                                value={fornecedor}
                                onChange={(e) => setFornecedor(e.target.value)}
                                placeholder="Ex: Dental Cremer, Laboratório..."
                                className="h-8 text-xs bg-background"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Vincular a paciente (opcional)</Label>
                              <PacienteCombobox
                                id="paciente-despesa-opc"
                                pacientes={pacientes}
                                value={pacienteSelId}
                                onChange={setPacienteSelId}
                                placeholder="Somente se despesa clínica específica..."
                              />
                            </div>
                          </div>
                        )}

                        {/* Pagador diferente do paciente */}
                        {operacao !== 'despesa' && (
                          <div className="space-y-2">
                            <CompactToggleRow
                              id="toggle-pagador-v450"
                              testId="toggle-pagador-diferente"
                              title="Pagador diferente do paciente (Empresa CNPJ ou terceiro)"
                              checked={pagadorDiferente}
                              onCheckedChange={setPagadorDiferente}
                              infoText="Usado na emissão de recibos e Nota Fiscal quando outra pessoa ou empresa efetua o pagamento."
                            />
                            {pagadorDiferente && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border bg-background p-2.5">
                                <div className="sm:col-span-2 flex gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={pagadorTipo === 'cnpj' ? 'default' : 'outline'}
                                    className="h-7 text-[11px]"
                                    onClick={() => setPagadorTipo('cnpj')}
                                  >
                                    Empresa (CNPJ)
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={pagadorTipo === 'cpf' ? 'default' : 'outline'}
                                    className="h-7 text-[11px]"
                                    onClick={() => setPagadorTipo('cpf')}
                                  >
                                    Pessoa Física (CPF)
                                  </Button>
                                </div>
                                <Input
                                  value={pagadorNome}
                                  onChange={(e) => setPagadorNome(e.target.value)}
                                  placeholder={pagadorTipo === 'cnpj' ? 'Razão Social *' : 'Nome completo *'}
                                  className="h-8 text-xs"
                                />
                                <Input
                                  value={pagadorDocumento}
                                  onChange={(e) => setPagadorDocumento(e.target.value)}
                                  placeholder={pagadorTipo === 'cnpj' ? 'CNPJ' : 'CPF'}
                                  className="h-8 text-xs"
                                />
                                <Input
                                  value={pagadorEndereco}
                                  onChange={(e) => setPagadorEndereco(e.target.value)}
                                  placeholder="Endereço fiscal (opcional)"
                                  className="h-8 text-xs sm:col-span-2"
                                />
                              </div>
                            )}
                          </div>
                        )}

                        {/* Parceiro / Repasse */}
                        {parceiros.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <Label className="text-xs">Parceiro vinculado (opcional)</Label>
                              <Select
                                value={parceiroId || 'nenhum'}
                                onValueChange={(v) => setParceiroId(v === 'nenhum' ? '' : v)}
                              >
                                <SelectTrigger className="h-8 text-xs bg-background">
                                  <SelectValue placeholder="Sem parceiro" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="nenhum" className="text-xs">Sem parceiro</SelectItem>
                                  {parceiros.map((p) => (
                                    <SelectItem key={p.id} value={p.id} className="text-xs">
                                      {p.nome}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            {parceiroId && (
                              <div className="space-y-1">
                                <Label className="text-xs">Valor do repasse ao parceiro</Label>
                                <CampoMoedaBRL value={valorParceiroReais} onChange={setValorParceiroReais} />
                              </div>
                            )}
                          </div>
                        )}

                        {/* Comprovantes */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs">Comprovantes ({comprovantes.length})</Label>
                            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-primary cursor-pointer hover:underline">
                              {uploading ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <UploadCloud className="h-3.5 w-3.5" />
                              )}
                              Anexar comprovante
                              <input
                                type="file"
                                accept="image/*,.pdf"
                                multiple
                                className="hidden"
                                onChange={handleFileUpload}
                              />
                            </label>
                          </div>
                          {comprovantes.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {comprovantes.map((url, idx) => (
                                <div
                                  key={idx}
                                  className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-[11px]"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleOpenComprovante(url)}
                                    className="inline-flex items-center gap-1 text-primary hover:underline"
                                  >
                                    <Eye className="h-3 w-3" />
                                    Anexo {idx + 1}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setComprovantes((prev) => prev.filter((_, i) => i !== idx))
                                    }
                                    className="text-destructive"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Observações */}
                        <div className="space-y-1">
                          <Label className="text-xs">Observações</Label>
                          <Textarea
                            rows={2}
                            value={observacoes}
                            onChange={(e) => setObservacoes(e.target.value)}
                            placeholder="Notas internas opcionais..."
                            className="text-xs bg-background"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* RODAPÉ FIXO CONTEXTUAL (NUNCA SOBREPONDO CAMPOS, SAFE-AREA MOBILE!) */}
            {!etapaEscolhaOperacao && (
              <div
                className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t bg-background shrink-0"
                data-testid="rodape-transacao-v450"
              >
                <div className="text-xs text-muted-foreground hidden sm:block">
                  {valorEfetivoCentavos > 0 && (
                    <span>
                      Total: <strong className="text-foreground">{brl(centavosParaReais(valorEfetivoCentavos))}</strong>
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onClose}
                    disabled={isSubmitting}
                    className="h-10 sm:h-9 px-4 text-xs flex-1 sm:flex-initial"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className={`h-10 sm:h-9 px-5 text-xs font-semibold flex-1 sm:flex-initial ${
                      operacao === 'despesa'
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                    data-testid="btn-confirmar-transacao-v450"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        Confirmando...
                      </>
                    ) : (
                      labelBotaoPrincipal
                    )}
                  </Button>
                </div>
              </div>
            )}
          </form>
        </DialogContent>
      </Dialog>

      {/* Reaproveita o fluxo especializado V4 para Transferência entre Contas! */}
      <ModalTransferenciaContasV4
        isOpen={modalTransferenciaOpen}
        onClose={() => {
          setModalTransferenciaOpen(false);
          if (etapaEscolhaOperacao) onClose();
        }}
        contas={contasV4.contas}
        onExecutarTransferencia={async (params) => {
          const res = await contasV4.executarTransferenciaInterna(params);
          if (res) {
            setModalTransferenciaOpen(false);
            onSave({ tipo: 'transferencia', ...params });
          }
          return res;
        }}
      />

      <ModalContasBancarias isOpen={modalContasOpen} onClose={() => setModalContasOpen(false)} />

      <ModalScannerDespesa
        isOpen={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        onSuccess={() => {
          setScannerModalOpen(false);
          onSave({ tipo: 'despesa' });
        }}
      />

      <QuickPatientModal
        isOpen={isQuickPatientModalOpen}
        onClose={() => setIsQuickPatientModalOpen(false)}
        onPatientCreated={(newId) => {
          setPacienteSelId(newId);
          setIsQuickPatientModalOpen(false);
          toast.success('Paciente cadastrado e selecionado!');
        }}
      />
    </>
  );
};

export default TransactionForm;
