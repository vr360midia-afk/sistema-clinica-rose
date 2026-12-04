
import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { CalendarIcon, Stethoscope, Handshake, FileText, UploadCloud, Eye, Loader2, X, Plus, Trash2, Layers, CheckCircle2, AlertCircle, CreditCard, Wallet, Split, Sparkles } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useProcedimentos } from '@/hooks/useProcedimentos';
import { useParceiros } from '@/hooks/useParceiros';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { calcularSaldoOrcamento } from '@/utils/orcamentoSaldo';
import { TipoTransacao, StatusTransacao, MetodoPagamento } from '@/types/shared';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { somarMesesSeguro } from '@/utils/documentoFormat';
import { useMaquinasCartao, calcularTaxaCartao } from '@/hooks/useMaquinasCartao';
import { PacienteCombobox } from '@/components/pacientes/PacienteCombobox';
import QuickPatientModal from '@/components/agenda/QuickPatientModal';
import { useContasBancarias } from '@/hooks/useContasBancarias';
import { useContasFinanceirasV4 } from '@/hooks/useContasFinanceirasV4';
import { ModalContasBancarias } from './ModalContasBancarias';
import { ModalScannerDespesa } from './ModalScannerDespesa';
import { Building2 } from 'lucide-react';
import { carregarPagadorSalvo, salvarPagadorSalvo } from '@/utils/notaFiscalExport';
import {
  validarFormasSplitPagamento,
  validarSelecaoContaPagamento,
} from '@/utils/validacaoContaPagamento';

interface TransactionFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (transaction: any) => void;
  transacao?: any | null;
  pacienteId?: string;
  isEdit?: boolean;
  tipoInicial?: TipoTransacao;
}

const TransactionForm = ({ isOpen, onClose, onSave, transacao, pacienteId, tipoInicial = 'receita' }: TransactionFormProps) => {
  const { user } = useAuth();
  const [uploading, setUploading] = useState(false);
  const { pacientes, transacoes, addTransacao, updateTransacao, deleteTransacao, addDocumento } = useDentalSystem();
  const { procedimentos } = useProcedimentos();
  const { parceiros } = useParceiros();
  const { orcamentos } = useOrcamentos();
  const { operadoras, operadoraPadrao, config: configMaquinas } = useMaquinasCartao();
  const { contas: contasLegado, contasAtivas: contasAtivasLegado, getContaById: getContaLegadoById } = useContasBancarias();
  const contasV4 = useContasFinanceirasV4();
  const contasAtivas = contasV4.tabelaDisponivel && contasV4.contasAtivas.length > 0
    ? contasV4.contasAtivas.map((c) => ({
        id: c.id,
        codigoLegado: c.codigoLegado,
        nome: c.nome,
        banco: c.instituicao || c.nome,
        tipo: c.tipo === 'cartao_credito_empresarial' ? ('cartao' as const) : ('corrente' as const),
        cor: c.cor,
      }))
    : contasAtivasLegado.map((c) => ({ ...c, codigoLegado: c.id }));

  const getContaById = (id?: string) => {
    if (!id) return undefined;
    const v4Match = contasV4.contas.find((c) => c.id === id || c.codigoLegado === id);
    if (v4Match) return { id: v4Match.id, codigoLegado: v4Match.codigoLegado, nome: v4Match.nome, cor: v4Match.cor };
    return getContaLegadoById(id);
  };

  const resolverPadraoModoA = (m: string) => {
    const mapaMeio: Record<string, string> = {
      pix: 'pix',
      pix_parcelado: 'pix_parcelado',
      cartao: 'cartao_credito',
      dinheiro: 'dinheiro',
      boleto: 'boleto_parcelado',
    };
    const res = contasV4.obterResolucaoPadraoParaMeio(mapaMeio[m] || m);
    if (res.modoPreenchimento === 'automatico') {
      const id = res.contaRecebimentoId || res.contaOperadoraId || '';
      return { id, nome: id ? getContaById(id)?.nome || '' : '' };
    }
    return { id: '', nome: '' };
  };
  const [modalContasOpen, setModalContasOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [selectedOperadoraId, setSelectedOperadoraId] = useState<string>('');
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const [isQuickPatientModalOpen, setIsQuickPatientModalOpen] = useState(false);
  const isEdit = !!transacao?.id;
  const anoAtual = new Date().getFullYear();

  const [formData, setFormData] = useState({
    pacienteId: '',
    valor: '',
    tipo: 'receita' as TipoTransacao,
    status: 'pendente' as StatusTransacao,
    metodoPagamento: 'dinheiro' as MetodoPagamento,
    contaBancaria: '',
    contaBancariaNome: '',
    taxaCartaoPercentual: '',
    parcelas: '1',
    data: new Date(),
    vencimento: null as Date | null,
    descricao: '',
    observacoes: '',
    parceiroId: '',
    valorParceiro: '',
    orcamentoId: '',
    comprovantes: [] as string[],
    pagadorDiferente: false,
    pagadorTipo: 'cnpj' as 'cnpj' | 'cpf',
    pagadorNome: '',
    pagadorDocumento: '',
    pagadorEndereco: '',
  });

  // Múltiplas Formas de Pagamento (Split / Entrada + Restante)
  const [modoMultiplasFormas, setModoMultiplasFormas] = useState(false);
  const [formasSplit, setFormasSplit] = useState<
    Array<{
      id: string;
      rotulo: string;
      metodo: MetodoPagamento;
      valor: string;
      parcelas: string;
      taxaCartaoPercentual: string;
      taxaCartaoValor?: string;
      operadoraCartaoId?: string;
      contaBancaria?: string;
      contaBancariaNome?: string;
      status: StatusTransacao;
      data: Date;
      vencimento: Date | null;
    }>
  >([
    {
      id: '1',
      rotulo: 'Entrada PIX',
      metodo: 'pix',
      valor: '',
      parcelas: '1',
      taxaCartaoPercentual: '',
      taxaCartaoValor: '',
      operadoraCartaoId: '',
      contaBancaria: '',
      contaBancariaNome: '',
      status: 'pago',
      data: new Date(),
      vencimento: null,
    },
    {
      id: '2',
      rotulo: 'Restante Cartão',
      metodo: 'cartao',
      valor: '',
      parcelas: '3',
      taxaCartaoPercentual: '',
      taxaCartaoValor: '',
      operadoraCartaoId: '',
      contaBancaria: '',
      contaBancariaNome: '',
      status: 'pendente',
      data: new Date(),
      vencimento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  ]);

  const [taxaCartaoValorManual, setTaxaCartaoValorManual] = useState<string>('');

  const emptyForm = {
    pacienteId: '',
    valor: '',
    tipo: 'receita' as TipoTransacao,
    status: 'pendente' as StatusTransacao,
    metodoPagamento: 'dinheiro' as MetodoPagamento,
    contaBancaria: '',
    contaBancariaNome: '',
    taxaCartaoPercentual: '',
    parcelas: '1',
    data: new Date(),
    vencimento: null as Date | null,
    descricao: '',
    observacoes: '',
    parceiroId: '',
    valorParceiro: '',
    orcamentoId: '',
    comprovantes: [] as string[],
    pagadorDiferente: false,
    pagadorTipo: 'cnpj' as 'cnpj' | 'cpf',
    pagadorNome: '',
    pagadorDocumento: '',
    pagadorEndereco: '',
  };

  const prevIsOpenRef = useRef(false);
  const currentTransacaoIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const justOpened = isOpen && !prevIsOpenRef.current;
    const transacaoId = transacao?.id;
    const transacaoIdMudou = isOpen && transacaoId !== currentTransacaoIdRef.current;

    if (justOpened || transacaoIdMudou) {
      currentTransacaoIdRef.current = transacaoId;
      setTentouSalvar(false);

      if (transacao) {
        const metodoIni = (transacao.metodoPagamento || 'pix') as MetodoPagamento;
        const tipoIni = (transacao.tipo || 'receita') as TipoTransacao;
        const statusIni = (transacao.status || (tipoIni === 'receita' && (metodoIni === 'pix' || metodoIni === 'dinheiro') ? 'pago' : 'pago')) as StatusTransacao;
        // Só preserva conta/operadora já gravadas quando estiver editando transação já paga.
        // Ao lançar novo pagamento (prefill sem id) ou dar baixa em pendente, NUNCA pré-seleciona nada!
        const ehEdicaoTransacaoJaPaga = Boolean(transacao.id && transacao.status === 'pago');
        const contaIni = ehEdicaoTransacaoJaPaga ? (transacao.contaBancaria || '') : '';
        const contaNomeIni = ehEdicaoTransacaoJaPaga
          ? (transacao.contaBancariaNome || (transacao.contaBancaria ? getContaById(transacao.contaBancaria)?.nome || '' : ''))
          : '';
        setSelectedOperadoraId(ehEdicaoTransacaoJaPaga ? (transacao.operadoraCartao || '') : '');

        const pidParaPagador = transacao.pacienteId || pacienteId || '';
        const pagadorSalvo = pidParaPagador ? carregarPagadorSalvo(pidParaPagador) : null;
        const temPagadorNaTransacao = Boolean(
          transacao.pagadorDiferente ||
          transacao.pagadorNome ||
          (typeof transacao.observacoes === 'string' && transacao.observacoes.includes('[pagador:'))
        );
        const pagadorDiferente = temPagadorNaTransacao || Boolean(pagadorSalvo?.diferenteDoPaciente);
        const pagadorTipo = (transacao.pagadorTipo || pagadorSalvo?.tipo || 'cnpj') as 'cnpj' | 'cpf';
        const pagadorNome = transacao.pagadorNome || pagadorSalvo?.nomeRazaoSocial || '';
        const pagadorDocumento = transacao.pagadorDocumento || pagadorSalvo?.documento || '';
        const pagadorEndereco = transacao.pagadorEndereco || pagadorSalvo?.endereco || '';

        setFormData({
          pacienteId: transacao.pacienteId || pacienteId || '',
          valor: transacao.valor !== undefined && transacao.valor !== null ? String(transacao.valor) : '',
          tipo: tipoIni,
          status: statusIni,
          metodoPagamento: metodoIni,
          contaBancaria: contaIni,
          contaBancariaNome: contaNomeIni,
          taxaCartaoPercentual: transacao.taxaCartaoPercentual ? String(transacao.taxaCartaoPercentual) : '',
          parcelas: String(transacao.parcelas || 1),
          data: transacao.data ? new Date(transacao.data) : new Date(),
          vencimento: transacao.vencimento ? new Date(transacao.vencimento) : null,
          descricao: transacao.descricao || '',
          observacoes: transacao.observacoes || '',
          parceiroId: transacao.parceiroId || '',
          valorParceiro: transacao.valorParceiro ? String(transacao.valorParceiro) : '',
          orcamentoId: transacao.orcamentoId || '',
          comprovantes: Array.isArray(transacao.comprovantes)
            ? transacao.comprovantes
            : (transacao.comprovanteUrl ? [transacao.comprovanteUrl] : []),
          pagadorDiferente,
          pagadorTipo,
          pagadorNome,
          pagadorDocumento,
          pagadorEndereco,
        });
        if (transacao.taxaCartaoValor !== undefined && transacao.taxaCartaoValor !== null) {
          setTaxaCartaoValorManual(String(transacao.taxaCartaoValor));
        } else {
          setTaxaCartaoValorManual('');
        }
      } else {
        const tipoDefinido = tipoInicial || 'receita';
        const pagadorSalvoNovo = pacienteId ? carregarPagadorSalvo(pacienteId) : null;
        const padraoPix = resolverPadraoModoA('pix');

        setSelectedOperadoraId('');
        setFormData({
          ...emptyForm,
          tipo: tipoDefinido,
          status: 'pago',
          metodoPagamento: 'pix',
          contaBancaria: padraoPix.id,
          contaBancariaNome: padraoPix.nome,
          pacienteId: pacienteId || '',
          pagadorDiferente: Boolean(pagadorSalvoNovo?.diferenteDoPaciente),
          pagadorTipo: pagadorSalvoNovo?.tipo || 'cnpj',
          pagadorNome: pagadorSalvoNovo?.nomeRazaoSocial || '',
          pagadorDocumento: pagadorSalvoNovo?.documento || '',
          pagadorEndereco: pagadorSalvoNovo?.endereco || '',
        });
        setTaxaCartaoValorManual('');
        setModoMultiplasFormas(false);
        setFormasSplit([
          {
            id: '1',
            rotulo: 'Entrada PIX',
            metodo: 'pix',
            valor: '',
            parcelas: '1',
            taxaCartaoPercentual: '',
            taxaCartaoValor: '',
            operadoraCartaoId: '',
            contaBancaria: '',
            contaBancariaNome: '',
            status: 'pago',
            data: new Date(),
            vencimento: null,
          },
          {
            id: '2',
            rotulo: 'Restante Cartão',
            metodo: 'cartao',
            valor: '',
            parcelas: '3',
            taxaCartaoPercentual: '',
            taxaCartaoValor: '',
            operadoraCartaoId: '',
            contaBancaria: '',
            contaBancariaNome: '',
            status: 'pendente',
            data: new Date(),
            vencimento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        ]);
      }
    }

    if (!isOpen) {
      currentTransacaoIdRef.current = undefined;
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen, transacao?.id, pacienteId]);

  const valorBruto = parseFloat(formData.valor) || 0;
  const isCartao = formData.metodoPagamento === 'cartao';
  const isPixParcelado = formData.metodoPagamento === 'pix_parcelado';
  const permiteParcelamento = isCartao || isPixParcelado;
  const parcelas = permiteParcelamento ? Math.max(1, parseInt(formData.parcelas) || 1) : 1;

  let taxaValor = 0;
  let taxaPerc = 0;
  if (isCartao) {
    if (taxaCartaoValorManual !== '') {
      taxaValor = parseFloat(taxaCartaoValorManual) || 0;
      taxaPerc = valorBruto > 0 ? Number(((taxaValor / valorBruto) * 100).toFixed(2)) : (parseFloat(formData.taxaCartaoPercentual) || 0);
    } else {
      taxaPerc = parseFloat(formData.taxaCartaoPercentual) || 0;
      taxaValor = Number(((valorBruto * taxaPerc) / 100).toFixed(2));
    }
  }

  const valorLiquido = Math.max(0, Number((valorBruto - taxaValor).toFixed(2)));
  const valorParcela = parcelas > 0 ? valorBruto / parcelas : valorBruto;
  const parceiro = parceiros.find((p) => p.id === formData.parceiroId);
  const valorParceiro = parseFloat(formData.valorParceiro) || 0;
  const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const orcamentosDisponiveis = (orcamentos || []).filter((o) => {
    if (!o || o.status !== 'aprovado') return false;
    if (o.id === formData.orcamentoId) return true;
    if (formData.pacienteId && o.pacienteId && o.pacienteId !== formData.pacienteId) return false;
    return calcularSaldoOrcamento(o, transacoes as any[], orcamentos as any[]).saldo > 0;
  });
  const orcamentoSelecionado = orcamentos.find((o) => o.id === formData.orcamentoId);
  const saldoSelecionado = orcamentoSelecionado
    ? calcularSaldoOrcamento(orcamentoSelecionado, transacoes as any[], orcamentos as any[])
    : { total: 0, pago: 0, saldo: 0, percentual: 0 };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length || !user?.id) return;
    try {
      setUploading(true);
      const newUrls: string[] = [];
      const pid = formData.pacienteId || pacienteId;

      for (const file of Array.from(files)) {
        const path = `${user.id}/comprovantes/${Date.now()}-${file.name.replace(/[^\w.\-]/g, '_')}`;
        const { error } = await supabase.storage.from('documentos-pacientes').upload(path, file, { contentType: file.type || undefined });
        if (error) throw error;
        newUrls.push(path);

        // Se já tivermos um paciente selecionado no form, atrelamos a ele nos documentos tbm
        if (pid) {
          try {
            await addDocumento({
              pacienteId: pid,
              nome: file.name,
              tipo: 'comprovante',
              arquivo: path,
              tamanho: file.size,
              analiseStatus: 'pendente'
            });
          } catch (docErr) {
            console.warn('Erro ao salvar comprovante no prontuário:', docErr);
          }
        }
      }
      setFormData(prev => ({
        ...prev,
        pacienteId: prev.pacienteId || pid || '',
        comprovantes: [...(prev.comprovantes || []), ...newUrls]
      }));
      toast.success(files.length > 1 ? 'Comprovantes anexados!' : 'Comprovante anexado!');
    } catch (error) {
      console.error(error);
      toast.error('Erro ao fazer upload dos arquivos');
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleViewComprovante = async (url: string) => {
    if (!url) return;
    try {
      const { data, error } = await supabase.storage.from('documentos-pacientes').createSignedUrl(url, 60);
      if (error) throw error;
      if (data?.signedUrl) window.open(data.signedUrl, '_blank');
    } catch (error) {
      toast.error('Erro ao abrir comprovante');
    }
  };

  const handleRemoveComprovante = (index: number) => {
    setFormData(prev => {
      const novas = [...(prev.comprovantes || [])];
      novas.splice(index, 1);
      return { ...prev, comprovantes: novas };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTentouSalvar(true);

    const pid = formData.pacienteId || pacienteId;
    if (formData.tipo === 'receita' && !pid) {
      toast.error('Selecione o paciente para lançar a receita');
      return;
    }
    if (!formData.descricao) {
      toast.error('Informe a descrição do lançamento');
      return;
    }

    const pacienteObj = pacientes.find(p => p.id === pid);
    const pacienteNome = pacienteObj?.nome || (transacao as any)?.pacienteNome;

    // ========================================================================
    // CASO 1: MÚLTIPLAS FORMAS DE PAGAMENTO (SPLIT DE PAGAMENTO)
    // ========================================================================
    if (modoMultiplasFormas && !isEdit) {
      const valSplit = validarFormasSplitPagamento(formasSplit, formData.tipo);
      if (!valSplit.valido) {
        toast.error(valSplit.erro || 'Selecione a conta bancária ou cartão em todas as formas de pagamento');
        return;
      }
      const formasValidas = formasSplit.filter((f) => parseFloat(f.valor) > 0);

      try {
        let totalLancamentos = 0;
        const descBase = formData.descricao?.trim() || 'Pagamento';

        for (const forma of formasValidas) {
          const valBrutoForma = parseFloat(forma.valor) || 0;
          const fParcelas =
            (forma.metodo === 'cartao' || forma.metodo === 'pix_parcelado' || forma.metodo === 'boleto')
              ? Math.max(1, parseInt(forma.parcelas) || 1)
              : 1;
          const fTaxaValorManual = forma.taxaCartaoValor !== undefined && forma.taxaCartaoValor !== '' ? parseFloat(forma.taxaCartaoValor) : null;
          const fTaxaPerc = forma.metodo === 'cartao'
            ? (fTaxaValorManual !== null && valBrutoForma > 0
              ? Number(((fTaxaValorManual / valBrutoForma) * 100).toFixed(2))
              : (parseFloat(forma.taxaCartaoPercentual) || 0))
            : 0;
          const fTaxaValor = forma.metodo === 'cartao'
            ? (fTaxaValorManual !== null ? fTaxaValorManual : Number(((valBrutoForma * fTaxaPerc) / 100).toFixed(2)))
            : 0;
          const fValorLiquido = Math.max(0, valBrutoForma - fTaxaValor);
          const fValorParcela = valBrutoForma / fParcelas;

          if (fParcelas > 1) {
            for (let i = 0; i < fParcelas; i++) {
              const dataBase = forma.vencimento ? new Date(forma.vencimento) : new Date(forma.data);
              const dataVenc = somarMesesSeguro(dataBase, i);

              await addTransacao({
                pacienteId: pid,
                pacienteNome,
                tipo: formData.tipo,
                valor: fValorParcela,
                valorLiquido: fValorParcela - (fTaxaValor / fParcelas),
                status: i === 0 && forma.status === 'pago' ? 'pago' : 'pendente',
                metodoPagamento: forma.metodo,
                operadoraCartao: forma.metodo === 'cartao' ? forma.operadoraCartaoId || undefined : undefined,
                data: forma.data,
                vencimento: dataVenc,
                descricao: `${descBase} — ${forma.rotulo} (${i + 1}/${fParcelas})`,
                categoria: formData.tipo === 'despesa' && parceiro ? 'parceria' : undefined,
                taxaCartaoPercentual: fTaxaPerc,
                taxaCartaoValor: fTaxaValor / fParcelas,
                parcelas: 1,
                valorParcela: fValorParcela,
                orcamentoId: formData.orcamentoId || undefined,
                contaBancaria: forma.contaBancaria || undefined,
                contaBancariaNome: forma.contaBancariaNome || (forma.contaBancaria ? getContaById(forma.contaBancaria)?.nome : undefined),
                comprovantes: formData.comprovantes?.length ? formData.comprovantes : undefined,
                pagadorDiferente: formData.pagadorDiferente,
                pagadorTipo: formData.pagadorTipo,
                pagadorNome: formData.pagadorNome?.trim() || undefined,
                pagadorDocumento: formData.pagadorDocumento?.trim() || undefined,
                pagadorEndereco: formData.pagadorEndereco?.trim() || undefined,
              });
              totalLancamentos++;
            }
          } else {
            await addTransacao({
              pacienteId: pid,
              pacienteNome,
              tipo: formData.tipo,
              valor: valBrutoForma,
              valorLiquido: fValorLiquido,
              status: forma.status,
              metodoPagamento: forma.metodo,
              operadoraCartao: forma.metodo === 'cartao' ? forma.operadoraCartaoId || undefined : undefined,
              data: forma.data,
              vencimento: forma.vencimento || undefined,
              descricao: `${descBase} — ${forma.rotulo}`,
              categoria: formData.tipo === 'despesa' && parceiro ? 'parceria' : undefined,
              taxaCartaoPercentual: fTaxaPerc,
              taxaCartaoValor: fTaxaValor,
              parcelas: 1,
              valorParcela: valBrutoForma,
              orcamentoId: formData.orcamentoId || undefined,
              contaBancaria: forma.contaBancaria || undefined,
              contaBancariaNome: forma.contaBancariaNome || (forma.contaBancaria ? getContaById(forma.contaBancaria)?.nome : undefined),
              comprovantes: formData.comprovantes?.length ? formData.comprovantes : undefined,
              pagadorDiferente: formData.pagadorDiferente,
              pagadorTipo: formData.pagadorTipo,
              pagadorNome: formData.pagadorNome?.trim() || undefined,
              pagadorDocumento: formData.pagadorDocumento?.trim() || undefined,
              pagadorEndereco: formData.pagadorEndereco?.trim() || undefined,
            });
            totalLancamentos++;
          }

          // Lança a taxa da maquininha como despesa se houver taxa de cartão na forma
          if (forma.metodo === 'cartao' && fTaxaValor > 0 && formData.tipo === 'receita') {
            const catDespesa = configMaquinas?.categoriaDespesaPadrao || 'Taxas de Cartão';
            await addTransacao({
              pacienteId: pid,
              pacienteNome,
              tipo: 'despesa',
              status: forma.status,
              categoria: catDespesa,
              metodoPagamento: 'cartao',
              data: forma.data,
              vencimento: forma.vencimento || forma.data,
              descricao: `Taxa da Máquina (${fParcelas}x ${fTaxaPerc}%) — ${descBase} (${forma.rotulo})`,
              valor: Number(fTaxaValor.toFixed(2)),
              orcamentoId: formData.orcamentoId || undefined,
            });
            totalLancamentos++;
          }
        }

        // Repasse ao parceiro entra como despesa/parceria se houver
        if (parceiro && valorParceiro > 0 && formData.tipo === 'receita') {
          await addTransacao({
            pacienteId: pid,
            tipo: 'despesa',
            status: formData.status,
            categoria: 'parceria',
            metodoPagamento: 'pix',
            data: formData.data,
            descricao: `Repasse parceiro ${parceiro.nome} — ${formData.descricao}`,
            valor: valorParceiro,
            parceiroId: parceiro.id,
            parceiroNome: parceiro.nome,
            valorParceiro,
          });
        }

        if (formData.tipo === 'receita' && pid && formData.pagadorDiferente && formData.pagadorNome?.trim()) {
          salvarPagadorSalvo(pid, {
            diferenteDoPaciente: true,
            tipo: formData.pagadorTipo,
            nomeRazaoSocial: formData.pagadorNome.trim(),
            documento: formData.pagadorDocumento?.trim() || '',
            endereco: formData.pagadorEndereco?.trim() || '',
          });
        }

        toast.success(`Pagamento combinado registrado: ${totalLancamentos} lançamentos gerados com sucesso!`);
        onSave({});
        setFormData(emptyForm);
        setModoMultiplasFormas(false);
      } catch (error) {
        console.error('Erro ao salvar transações múltiplas:', error);
        toast.error('Erro ao salvar pagamento com múltiplas formas');
      }
      return;
    }

    // ========================================================================
    // CASO 2: FORMA ÚNICA (PADRÃO / EDIÇÃO)
    // ========================================================================
    if (!formData.valor) {
      toast.error('Informe o valor da transação');
      return;
    }

    const valContaUnica = validarSelecaoContaPagamento({
      contaId: formData.contaBancaria,
      metodo: formData.metodoPagamento,
      tipo: formData.tipo,
      operadoraCartaoId: selectedOperadoraId,
    });
    if (!valContaUnica.valido) {
      toast.error(valContaUnica.erro || 'Selecione de qual conta bancária ou cartão foi o pagamento.');
      return;
    }

    try {
      const { taxaCartaoPercentual, parcelas: _p, valorParceiro: _vp, orcamentoId: _oid, ...rest } = formData;

      const transactionData = {
        ...rest,
        pacienteId: pid,
        pacienteNome: pacienteNome || (rest as any).pacienteNome,
        valor: valorBruto,
        categoria: formData.tipo === 'despesa' && parceiro ? 'parceria' : (rest as any).categoria,
        operadoraCartao: isCartao && selectedOperadoraId ? selectedOperadoraId : undefined,
        taxaCartaoPercentual: taxaPerc,
        taxaCartaoValor: taxaValor,
        parcelas,
        valorParcela,
        valorLiquido,
        parceiroId: formData.parceiroId || undefined,
        parceiroNome: parceiro?.nome,
        valorParceiro: parceiro ? valorParceiro : undefined,
        orcamentoId: formData.orcamentoId || undefined,
        contaFinanceiraId: contasV4.contas.some((c) => c.id === formData.contaBancaria)
          ? formData.contaBancaria
          : undefined,
        contaBancaria: (getContaById(formData.contaBancaria) as any)?.codigoLegado || formData.contaBancaria || undefined,
        contaBancariaNome: formData.contaBancariaNome || (formData.contaBancaria ? getContaById(formData.contaBancaria)?.nome : undefined),
        dataLiquidacao: formData.status === 'pago' ? formData.data : undefined,
        comprovantes: formData.comprovantes?.length ? formData.comprovantes : undefined,
        pagadorDiferente: formData.pagadorDiferente,
        pagadorTipo: formData.pagadorTipo,
        pagadorNome: formData.pagadorNome?.trim() || undefined,
        pagadorDocumento: formData.pagadorDocumento?.trim() || undefined,
        pagadorEndereco: formData.pagadorEndereco?.trim() || undefined,
      };

      if (formData.tipo === 'receita' && pid) {
        if (formData.pagadorDiferente && formData.pagadorNome?.trim()) {
          salvarPagadorSalvo(pid, {
            diferenteDoPaciente: true,
            tipo: formData.pagadorTipo,
            nomeRazaoSocial: formData.pagadorNome.trim(),
            documento: formData.pagadorDocumento?.trim() || '',
            endereco: formData.pagadorEndereco?.trim() || '',
          });
        }
      }

      if (isEdit) {
        await updateTransacao(transacao.id, transactionData);

        if (formData.tipo === 'receita') {
          const descAntiga = transacao.descricao || '';
          const repasseExistente = (transacoes as any[]).find(
            (t) =>
              t.tipo === 'despesa' &&
              t.categoria === 'parceria' &&
              typeof t.descricao === 'string' &&
              t.descricao.startsWith('Repasse parceiro ') &&
              (t.descricao.endsWith(`— ${descAntiga}`) || t.descricao.endsWith(`— ${formData.descricao}`))
          );

          if (parceiro && valorParceiro > 0) {
            const repasseData = {
              pacienteId: formData.pacienteId,
              tipo: 'despesa' as TipoTransacao,
              status: formData.status,
              categoria: 'parceria',
              metodoPagamento: formData.metodoPagamento,
              data: formData.data,
              descricao: `Repasse parceiro ${parceiro.nome} — ${formData.descricao}`,
              valor: valorParceiro,
              parceiroId: parceiro.id,
              parceiroNome: parceiro.nome,
              valorParceiro,
            };
            if (repasseExistente) {
              await updateTransacao(repasseExistente.id, repasseData as any);
            } else {
              await addTransacao(repasseData as any);
            }
          } else if (repasseExistente) {
            await deleteTransacao(repasseExistente.id);
          }

          // Sincroniza taxa da máquina de cartão como despesa na edição
          const taxaExistente = (transacoes as any[]).find(
            (t) =>
              t.tipo === 'despesa' &&
              (t.categoria === 'Taxas de Cartão' || (typeof t.descricao === 'string' && t.descricao.startsWith('Taxa da Máquina '))) &&
              typeof t.descricao === 'string' &&
              (t.descricao.endsWith(`— ${descAntiga}`) || t.descricao.endsWith(`— ${formData.descricao}`))
          );

          if (isCartao && taxaValor > 0 && formData.tipo === 'receita') {
            const catDespesa = configMaquinas?.categoriaDespesaPadrao || 'Taxas de Cartão';
            const opNome = operadoras.find(o => o.id === selectedOperadoraId)?.nome || 'Cartão';
            const taxaData = {
              pacienteId: pid,
              pacienteNome: pacienteNome || (rest as any).pacienteNome,
              tipo: 'despesa' as TipoTransacao,
              status: formData.status,
              categoria: catDespesa,
              metodoPagamento: 'cartao' as MetodoPagamento,
              data: formData.data,
              vencimento: formData.vencimento || formData.data,
              descricao: `Taxa da Máquina (${opNome} ${parcelas}x ${taxaPerc}%) — ${formData.descricao}`,
              valor: Number(taxaValor.toFixed(2)),
              orcamentoId: formData.orcamentoId || undefined,
            };
            if (taxaExistente) {
              await updateTransacao(taxaExistente.id, taxaData as any);
            } else {
              await addTransacao(taxaData as any);
            }
          } else if (taxaExistente) {
            await deleteTransacao(taxaExistente.id);
          }
        }

        toast.success('Transação atualizada');
      } else {
        if (formData.metodoPagamento === 'pix_parcelado' && parcelas > 1) {
          for (let i = 0; i < parcelas; i++) {
            const dataBase = formData.vencimento ? new Date(formData.vencimento) : new Date(formData.data);
            const dataVencimento = somarMesesSeguro(dataBase, i);
            await addTransacao({
              ...transactionData,
              valor: valorParcela,
              valorLiquido: valorParcela,
              vencimento: dataVencimento,
              descricao: `${formData.descricao} (Parcela ${i + 1}/${parcelas})`,
              parcelas: 1,
              valorParcela: valorParcela,
              status: i === 0 ? formData.status : 'pendente'
            });
          }
        } else {
          await addTransacao(transactionData);
        }

        if (parceiro && valorParceiro > 0 && formData.tipo === 'receita') {
          await addTransacao({
            pacienteId: formData.pacienteId,
            tipo: 'despesa',
            status: formData.status,
            categoria: 'parceria',
            metodoPagamento: formData.metodoPagamento,
            data: formData.data,
            descricao: `Repasse parceiro ${parceiro.nome} — ${formData.descricao}`,
            valor: valorParceiro,
            parceiroId: parceiro.id,
            parceiroNome: parceiro.nome,
            valorParceiro,
          });
          toast.success('Transação criada com repasse ao parceiro');
        } else {
          toast.success('Transação criada');
        }

        // Lança taxa da máquina de cartão como despesa se houver taxa calculada
        if (isCartao && taxaValor > 0 && formData.tipo === 'receita') {
          const catDespesa = configMaquinas?.categoriaDespesaPadrao || 'Taxas de Cartão';
          const opNome = operadoras.find(o => o.id === selectedOperadoraId)?.nome || 'Cartão';
          await addTransacao({
            pacienteId: pid,
            pacienteNome: pacienteNome || (rest as any).pacienteNome,
            tipo: 'despesa',
            status: formData.status,
            categoria: catDespesa,
            metodoPagamento: 'cartao',
            data: formData.data,
            vencimento: formData.vencimento || formData.data,
            descricao: `Taxa da Máquina (${opNome} ${parcelas}x ${taxaPerc}%) — ${formData.descricao}`,
            valor: Number(taxaValor.toFixed(2)),
            orcamentoId: formData.orcamentoId || undefined,
          });
        }
      }
      onSave(transactionData);
      setFormData(emptyForm);
    } catch (error) {
      console.error('Erro ao salvar transação:', error);
      toast.error('Erro ao salvar transação');
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="max-w-lg sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {isEdit
                ? 'Editar Transação'
                : formData.tipo === 'despesa'
                  ? 'Lançar Despesa'
                  : 'Nova Transação'}
            </DialogTitle>
          </DialogHeader>

          {formData.tipo === 'despesa' && !isEdit && (
            <div className="bg-gradient-to-r from-purple-500/10 via-indigo-500/10 to-blue-500/10 border border-purple-500/30 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-purple-600/15 text-purple-600 dark:text-purple-400 shrink-0">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-foreground">
                    Economize tempo com o Scanner IA
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Tire foto ou anexe o cupom/nota da Dental, prótese ou motoboy. A IA lê e preenche tudo!
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onClose();
                  setScannerModalOpen(true);
                }}
                className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-semibold text-xs h-8 shrink-0 gap-1.5 shadow-sm"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Escanear Nota
              </Button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label htmlFor="paciente" className="text-xs font-semibold">
                  {formData.tipo === 'despesa' ? 'Paciente (opcional)' : 'Paciente *'}
                </Label>
                {formData.tipo === 'receita' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsQuickPatientModalOpen(true)}
                    className="h-6 text-[11px] text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-500/10 gap-1 px-1.5 font-medium"
                  >
                    <Plus className="h-3 w-3" /> Novo Paciente
                  </Button>
                )}
              </div>
              <PacienteCombobox
                id="paciente"
                pacientes={pacientes}
                value={formData.pacienteId}
                fallbackNome={(transacao as any)?.pacienteNome}
                onChange={(value) => {
                  const salvo = value ? carregarPagadorSalvo(value) : null;
                  setFormData((prev) => ({
                    ...prev,
                    pacienteId: value,
                    ...(salvo?.diferenteDoPaciente && !prev.pagadorNome
                      ? {
                        pagadorDiferente: true,
                        pagadorTipo: salvo.tipo || 'cnpj',
                        pagadorNome: salvo.nomeRazaoSocial || '',
                        pagadorDocumento: salvo.documento || '',
                        pagadorEndereco: salvo.endereco || '',
                      }
                      : {})
                  }));
                }}
                onAddNew={() => setIsQuickPatientModalOpen(true)}
                placeholder={formData.tipo === 'despesa' ? 'Vincular a um paciente (opcional)...' : 'Digite o nome para buscar ou selecione...'}
              />
            </div>

            {/* Opção de Pagador (Empresa CNPJ ou Terceiro) */}
            {formData.tipo === 'receita' && (
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-3 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <Label htmlFor="toggle-pagador" className="text-xs font-bold text-foreground cursor-pointer">
                        Pagador diferente do paciente? (Empresa CNPJ / Terceiro)
                      </Label>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Ative quando uma Empresa (CNPJ) pagar pelo paciente (favorecido do tratamento).
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {formData.pagadorDiferente ? 'Empresa / Terceiro' : 'Próprio Paciente'}
                    </span>
                    <Switch
                      id="toggle-pagador"
                      checked={formData.pagadorDiferente}
                      onCheckedChange={(checked) => {
                        let nome = formData.pagadorNome;
                        let doc = formData.pagadorDocumento;
                        let tipo = formData.pagadorTipo;
                        let end = formData.pagadorEndereco;
                        if (checked && !nome && formData.pacienteId) {
                          const salvo = carregarPagadorSalvo(formData.pacienteId);
                          if (salvo) {
                            nome = salvo.nomeRazaoSocial || '';
                            doc = salvo.documento || '';
                            tipo = salvo.tipo || 'cnpj';
                            end = salvo.endereco || '';
                          }
                        }
                        setFormData((prev) => ({
                          ...prev,
                          pagadorDiferente: checked,
                          pagadorNome: nome,
                          pagadorDocumento: doc,
                          pagadorTipo: tipo,
                          pagadorEndereco: end,
                        }));
                      }}
                    />
                  </div>
                </div>

                {formData.pagadorDiferente && (
                  <div className="pt-2.5 border-t border-blue-500/20 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                        Dados do Pagador (Tomador da Nota Fiscal):
                      </span>
                      <div className="flex items-center bg-background/80 border p-0.5 rounded-md text-[11px]">
                        <button
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, pagadorTipo: 'cnpj' }))}
                          className={`px-2 py-0.5 rounded text-[11px] transition-colors font-medium ${formData.pagadorTipo === 'cnpj'
                            ? 'bg-blue-600 text-white shadow-xs font-bold'
                            : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                          🏢 Empresa (CNPJ)
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, pagadorTipo: 'cpf' }))}
                          className={`px-2 py-0.5 rounded text-[11px] transition-colors font-medium ${formData.pagadorTipo === 'cpf'
                            ? 'bg-blue-600 text-white shadow-xs font-bold'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        👤 Pessoa (CPF)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div>
                        <Label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                          {formData.pagadorTipo === 'cnpj' ? 'Razão Social / Nome da Empresa *' : 'Nome Completo do Pagador *'}
                        </Label>
                        <Input
                          value={formData.pagadorNome}
                          onChange={(e) => setFormData((prev) => ({ ...prev, pagadorNome: e.target.value }))}
                          placeholder={formData.pagadorTipo === 'cnpj' ? 'Ex: Tech Soluções Odonto Ltda' : 'Ex: Nome de quem pagou'}
                          className="h-8 text-xs bg-background"
                        />
                      </div>

                      <div>
                        <Label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                          {formData.pagadorTipo === 'cnpj' ? 'CNPJ da Empresa *' : 'CPF do Pagador *'}
                        </Label>
                        <Input
                          value={formData.pagadorDocumento}
                          onChange={(e) => setFormData((prev) => ({ ...prev, pagadorDocumento: e.target.value }))}
                          placeholder={formData.pagadorTipo === 'cnpj' ? '00.000.000/0001-00' : '000.000.000-00'}
                          className="h-8 text-xs font-mono bg-background"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <Label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                          Endereço Fiscal do Pagador (Opcional)
                        </Label>
                        <Input
                          value={formData.pagadorEndereco}
                          onChange={(e) => setFormData((prev) => ({ ...prev, pagadorEndereco: e.target.value }))}
                          placeholder="Ex: Av. Paulista, 1000 - São Paulo/SP"
                          className="h-8 text-xs bg-background"
                        />
                      </div>
                    </div>

                    {/* Resumo visual: Favorecido vs Pagador */}
                <div className="p-2 bg-background/90 rounded-md border border-border/60 text-[11px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-muted-foreground">
                  <div>
                    👤 <strong>Favorecido (Paciente):</strong>{' '}
                    <span className="text-foreground font-semibold">
                      {pacientes.find(p => p.id === formData.pacienteId)?.nome || (transacao as any)?.pacienteNome || 'Paciente selecionado'}
                    </span>
                  </div>
                  {formData.pagadorNome && (
                    <div>
                      🏢 <strong>Pagador (NFS-e):</strong>{' '}
                      <span className="text-blue-600 dark:text-blue-400 font-semibold">
                        {formData.pagadorNome}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
            )}

          {formData.tipo === 'receita' && orcamentosDisponiveis.length > 0 && (
            <div>
              <Label htmlFor="orcamento">Orçamento aprovado (opcional)</Label>
              <Select
                value={formData.orcamentoId || 'none'}
                onValueChange={(value) => {
                  if (value === 'none') {
                    setFormData((prev) => ({ ...prev, orcamentoId: '' }));
                    return;
                  }
                  const orc = orcamentosDisponiveis.find((o) => o.id === value);
                  if (!orc) return;
                  const s = calcularSaldoOrcamento(orc, transacoes as any[], orcamentos as any[]);
                  setFormData((prev) => ({
                    ...prev,
                    orcamentoId: value,
                    pacienteId: orc.pacienteId || prev.pacienteId,
                    descricao: prev.descricao || orc.titulo,
                    valor: s.saldo > 0 ? String(s.saldo.toFixed(2)) : prev.valor,
                    tipo: 'receita',
                  }));
                }}
              >
                <SelectTrigger>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <SelectValue placeholder="Sem orçamento" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem orçamento</SelectItem>
                  {orcamentosDisponiveis.map((o) => {
                    const s = calcularSaldoOrcamento(o, transacoes as any[], orcamentos as any[]);
                    return (
                      <SelectItem key={o.id} value={o.id}>
                        {o.titulo}{o.pacienteNome ? ` — ${o.pacienteNome}` : ''} — resta {money(s.saldo)}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {orcamentoSelecionado && (
                <div className="mt-2 rounded-lg border p-2 text-xs space-y-0.5">
                  <p>Total do orçamento: {money(saldoSelecionado.total)}</p>
                  <p>Já pago: {money(saldoSelecionado.pago)}</p>
                  <p className="font-medium">
                    Saldo em aberto após este lançamento:{' '}
                    {money(Math.max(0, saldoSelecionado.saldo - (formData.status === 'pago' ? valorBruto : 0)))}
                  </p>
                </div>
              )}
            </div>
          )}

          {formData.tipo === 'receita' ? (
            <div>
              <Label htmlFor="procedimento">Procedimento cadastrado (preenchimento rápido)</Label>
              <div className="relative">
                <Stethoscope className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="procedimento"
                  list="procedimentos-financeiro"
                  className="pl-8"
                  placeholder="Selecione um procedimento ou escreva livremente..."
                  value={formData.descricao}
                  onChange={(e) => {
                    const value = e.target.value;
                    const proc = procedimentos.find((p) => p.nome === value);
                    setFormData((prev) => ({
                      ...prev,
                      descricao: value,
                      valor: proc ? String(proc.preco || '') : prev.valor,
                    }));
                  }}
                />
                <datalist id="procedimentos-financeiro">
                  {procedimentos.map((proc) => (
                    <option key={proc.id} value={proc.nome}>
                      {Number(proc.preco || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </option>
                  ))}
                </datalist>
              </div>
            </div>
          ) : (
            <div>
              <Label htmlFor="sugestao-despesa">Categoria ou Tipo de Despesa</Label>
              <div className="relative">
                <CreditCard className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-rose-500" />
                <Input
                  id="sugestao-despesa"
                  list="despesas-sugestoes"
                  className="pl-8"
                  placeholder="Selecione uma despesa comum ou digite..."
                  value={formData.descricao}
                  onChange={(e) => setFormData((prev) => ({ ...prev, descricao: e.target.value }))}
                />
                <datalist id="despesas-sugestoes">
                  <option value="Aluguel do Consultório" />
                  <option value="Energia Elétrica / Luz" />
                  <option value="Água e Saneamento" />
                  <option value="Internet, Telefonia e Software" />
                  <option value="Materiais Odontológicos / Dental Cremer" />
                  <option value="Laboratório de Prótese Dentária" />
                  <option value="Salários e Colaboradores" />
                  <option value="Manutenção de Equipamentos" />
                  <option value="Marketing, Google e Instagram Ads" />
                  <option value="Material de Limpeza e Copa" />
                  <option value="Taxas Bancárias e de Máquinas" />
                  <option value="Impostos, CRO e Contabilidade" />
                </datalist>
              </div>
            </div>
          )}


          <div>
            <Label htmlFor="parceiro">Parceiro (opcional)</Label>
            <Select
              value={formData.parceiroId || 'none'}
              onValueChange={(value) =>
                setFormData((prev) => ({ ...prev, parceiroId: value === 'none' ? '' : value, valorParceiro: '' }))
              }
            >
              <SelectTrigger>
                <div className="flex items-center gap-2">
                  <Handshake className="h-4 w-4 text-muted-foreground" />
                  <SelectValue placeholder="Sem parceiro" />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem parceiro</SelectItem>
                {parceiros.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nome} — {p.tipoRepasse === 'percentual' ? `${p.valorRepasse}%` : money(p.valorRepasse || 0)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="tipo">Tipo *</Label>
              <Select value={formData.tipo} onValueChange={(value: TipoTransacao) => setFormData(prev => ({ ...prev, tipo: value }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="receita">Receita</SelectItem>
                  <SelectItem value="despesa">Despesa</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="valor">Valor *</Label>
              <Input
                id="valor"
                type="number"
                step="0.01"
                placeholder="0.00"
                value={formData.valor}
                onChange={(e) => setFormData(prev => ({ ...prev, valor: e.target.value }))}
              />
            </div>
          </div>

          {parceiro && (
            <div className="space-y-2 rounded-lg border p-3">
              <Label htmlFor="valorParceiro">Valor pago ao parceiro (R$) *</Label>
              <Input
                id="valorParceiro"
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={formData.valorParceiro}
                onChange={(e) => setFormData((prev) => ({ ...prev, valorParceiro: e.target.value }))}
              />
              <div className="text-xs text-muted-foreground space-y-0.5">
                <p>Repasse ao parceiro: {money(valorParceiro)} (lançado como despesa/parceria)</p>
                <p>Resultado da clínica: {money(valorBruto - valorParceiro)}</p>
              </div>
            </div>
          )}

          <div>
            <Label htmlFor="descricao">Descrição *</Label>
            <Input
              id="descricao"
              placeholder="Ex: Consulta de rotina, Limpeza dental..."
              value={formData.descricao}
              onChange={(e) => setFormData(prev => ({ ...prev, descricao: e.target.value }))}
            />
          </div>

          {/* Toggle de Múltiplas Formas de Pagamento */}
          {!isEdit && formData.tipo === 'receita' && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-emerald-500/30 bg-emerald-950/20">
              <div className="space-y-0.5 flex-1 min-w-0 pr-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <Layers className="h-4 w-4 shrink-0" />
                  <span>Múltiplas Formas de Pagamento (Entrada + Cartão/PIX)</span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Permite dividir o pagamento do paciente (ex: R$ 500 no PIX e o restante no Cartão).
                </p>
              </div>
              <Switch
                className="shrink-0"
                checked={modoMultiplasFormas}
                onCheckedChange={(checked) => {
                  setModoMultiplasFormas(checked);
                  if (checked && valorBruto > 0) {
                    const ent = Math.round(valorBruto * 0.3);
                    const rest = Math.max(0, valorBruto - ent);
                    setFormasSplit([
                      {
                        id: '1',
                        rotulo: 'Entrada PIX',
                        metodo: 'pix',
                        valor: ent > 0 ? String(ent) : '',
                        parcelas: '1',
                        taxaCartaoPercentual: '',
                        taxaCartaoValor: '',
                        operadoraCartaoId: '',
                        contaBancaria: '',
                        contaBancariaNome: '',
                        status: 'pago',
                        data: new Date(),
                        vencimento: null,
                      },
                      {
                        id: '2',
                        rotulo: 'Restante Cartão',
                        metodo: 'cartao',
                        valor: rest > 0 ? String(rest) : '',
                        parcelas: '3',
                        taxaCartaoPercentual: '',
                        taxaCartaoValor: '',
                        operadoraCartaoId: '',
                        contaBancaria: '',
                        contaBancariaNome: '',
                        status: 'pendente',
                        data: new Date(),
                        vencimento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                      },
                    ]);
                  }
                }}
              />
            </div>
          )}

          {/* Seção Condicional: Múltiplas Formas vs Forma Única */}
          {modoMultiplasFormas && !isEdit ? (
            <div className="space-y-3 p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-950/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                  <Wallet className="h-4 w-4" /> Detalhamento das Formas de Pagamento
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Total da Venda: <strong className="text-foreground">{money(valorBruto)}</strong>
                </span>
              </div>

              <div className="space-y-3">
                {formasSplit.map((forma, idx) => (
                  <div key={forma.id} className="p-2.5 rounded-lg border border-border bg-background/90 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <Input
                          value={forma.rotulo}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormasSplit((prev) => prev.map((f, i) => (i === idx ? { ...f, rotulo: val } : f)));
                          }}
                          placeholder="Ex: Entrada PIX, Restante Cartão..."
                          className="h-7 text-xs w-36 font-semibold"
                        />
                      </div>

                      {formasSplit.length > 1 && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive"
                          onClick={() => setFormasSplit((prev) => prev.filter((_, i) => i !== idx))}
                          title="Remover forma"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Método</Label>
                        <Select
                          value={forma.metodo}
                          onValueChange={(val: MetodoPagamento) =>
                            setFormasSplit((prev) => prev.map((f, i) => (i === idx ? { ...f, metodo: val } : f)))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pix">PIX</SelectItem>
                            <SelectItem value="cartao">Cartão de Crédito</SelectItem>
                            <SelectItem value="dinheiro">Dinheiro</SelectItem>
                            <SelectItem value="boleto">Boleto Bancário</SelectItem>
                            <SelectItem value="pix_parcelado">PIX Parcelado</SelectItem>
                            <SelectItem value="transferencia">Transferência</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <Label className="text-[11px] text-muted-foreground">Valor (R$)</Label>
                          {idx === formasSplit.length - 1 && valorBruto > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const somaOutras = formasSplit
                                  .filter((_, i) => i !== idx)
                                  .reduce((s, f) => s + (parseFloat(f.valor) || 0), 0);
                                const saldoFaltante = Math.max(0, valorBruto - somaOutras);
                                setFormasSplit((prev) =>
                                  prev.map((f, i) => (i === idx ? { ...f, valor: String(saldoFaltante.toFixed(2)) } : f))
                                );
                              }}
                              className="text-[10px] text-emerald-400 hover:underline"
                            >
                              Preencher saldo
                            </button>
                          )}
                        </div>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={forma.valor}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormasSplit((prev) => prev.map((f, i) => (i === idx ? { ...f, valor: val } : f)));
                          }}
                          className="h-8 text-xs font-semibold"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Status</Label>
                        <Select
                          value={forma.status}
                          onValueChange={(val: StatusTransacao) =>
                            setFormasSplit((prev) => prev.map((f, i) => (i === idx ? { ...f, status: val } : f)))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pago">Pago (Recebido agora)</SelectItem>
                            <SelectItem value="pendente">Pendente (A receber)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">
                          {forma.status === 'pago' ? 'Data Recebimento' : '1º Vencimento'}
                        </Label>
                        <Input
                          type="date"
                          className="h-8 text-xs"
                          value={forma.vencimento ? format(forma.vencimento, 'yyyy-MM-dd') : format(forma.data, 'yyyy-MM-dd')}
                          onChange={(e) => {
                            const d = e.target.value ? new Date(e.target.value + 'T12:00:00') : new Date();
                            setFormasSplit((prev) =>
                              prev.map((f, i) => (i === idx ? { ...f, vencimento: d, data: d } : f))
                            );
                          }}
                        />
                      </div>
                    </div>

                    {/* Conta Bancária ou Cartão obrigatória por forma (sem pré-seleção) */}
                    <div className="space-y-1 pt-1 border-t border-border/40">
                      <Label className="text-[11px] font-semibold flex items-center gap-1 text-foreground">
                        <Building2 className="h-3 w-3 text-primary" />
                        <span>Conta Bancária ou Cartão *</span>
                      </Label>
                      <Select
                        value={forma.contaBancaria || ''}
                        onValueChange={(val) => {
                          const c = getContaById(val);
                          setFormasSplit((prev) =>
                            prev.map((f, i) =>
                              i === idx
                                ? { ...f, contaBancaria: val, contaBancariaNome: c?.nome || val }
                                : f
                            )
                          );
                        }}
                      >
                        <SelectTrigger
                          className={`h-8 text-xs ${
                            tentouSalvar && parseFloat(forma.valor) > 0 && !forma.contaBancaria
                              ? 'border-destructive ring-1 ring-destructive/40'
                              : !forma.contaBancaria
                              ? 'border-amber-500/50'
                              : ''
                          }`}
                        >
                          <SelectValue placeholder="Selecione a conta bancária ou cartão (obrigatório)..." />
                        </SelectTrigger>
                        <SelectContent>
                          {contasAtivas.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: c.cor }}
                                />
                                <span className="font-medium">{c.nome}</span>
                                <span className="text-[10px] text-muted-foreground">
                                  ({c.tipo === 'cartao' ? 'Cartão' : c.banco})
                                </span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {(forma.metodo === 'cartao' || forma.metodo === 'pix_parcelado' || forma.metodo === 'boleto') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-border/40">
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Parcelas</Label>
                          <Select
                            value={String(forma.parcelas || '1')}
                            onValueChange={(val) =>
                              setFormasSplit((prev) => prev.map((f, i) => (i === idx ? { ...f, parcelas: val } : f)))
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24].map((n) => (
                                <SelectItem key={n} value={String(n)}>
                                  {n}x {n > 1 && parseFloat(forma.valor) > 0 ? `(${money(parseFloat(forma.valor) / n)})` : ''}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {forma.metodo === 'cartao' && (
                          <div className="col-span-full grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1 border-t border-border/50">
                            <div className="space-y-1">
                              <Label className="text-[10px] text-foreground font-semibold">Máquina / Cartão *</Label>
                              <Select
                                value={forma.operadoraCartaoId || ''}
                                onValueChange={(opId) => {
                                  const op = operadoras.find((o) => o.id === opId) || operadoraPadrao;
                                  const p = parseInt(forma.parcelas) || 1;
                                  const fVal = parseFloat(forma.valor) || 0;
                                  const calc = calcularTaxaCartao(op, p, fVal || 100);
                                  setFormasSplit((prev) =>
                                    prev.map((f, i) =>
                                      i === idx
                                        ? {
                                          ...f,
                                          operadoraCartaoId: opId,
                                          taxaCartaoPercentual: String(calc.taxaPercentual),
                                          taxaCartaoValor: fVal > 0 ? String(calc.taxaValor) : '',
                                        }
                                        : f
                                    )
                                  );
                                }}
                              >
                                <SelectTrigger
                                  className={`h-8 text-xs font-semibold ${
                                    tentouSalvar && parseFloat(forma.valor) > 0 && !forma.operadoraCartaoId
                                      ? 'border-destructive ring-1 ring-destructive/40'
                                      : !forma.operadoraCartaoId
                                      ? 'border-amber-500/50'
                                      : ''
                                  }`}
                                >
                                  <SelectValue placeholder="Selecione..." />
                                </SelectTrigger>
                                <SelectContent>
                                  {operadoras
                                    .filter((o) => o.ativa !== false)
                                    .map((op) => (
                                      <SelectItem key={op.id} value={op.id}>
                                        <div className="flex items-center gap-1.5">
                                          <span
                                            className="w-2 h-2 rounded-full"
                                            style={{ backgroundColor: op.cor || '#10b981' }}
                                          />
                                          <span>{op.nome}</span>
                                        </div>
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground font-semibold">Valor da Taxa (R$)</Label>
                              <Input
                                type="number"
                                step="0.01"
                                placeholder="R$ 0,00"
                                value={forma.taxaCartaoValor ?? ''}
                                onChange={(e) => {
                                  const valStr = e.target.value;
                                  const v = parseFloat(valStr) || 0;
                                  const fVal = parseFloat(forma.valor) || 0;
                                  const p = fVal > 0 ? Number(((v / fVal) * 100).toFixed(2)) : 0;
                                  setFormasSplit((prev) =>
                                    prev.map((f, i) =>
                                      i === idx
                                        ? { ...f, taxaCartaoValor: valStr, taxaCartaoPercentual: p > 0 ? String(p) : '' }
                                        : f
                                    )
                                  );
                                }}
                                className="h-8 text-xs font-semibold"
                              />
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground font-semibold">Taxa da Máquina (%)</Label>
                              <Input
                                type="number"
                                step="0.01"
                                placeholder="Ex: 3.5"
                                value={forma.taxaCartaoPercentual}
                                onChange={(e) => {
                                  const percStr = e.target.value;
                                  const p = parseFloat(percStr) || 0;
                                  const fVal = parseFloat(forma.valor) || 0;
                                  const v = fVal > 0 ? Number(((fVal * p) / 100).toFixed(2)) : 0;
                                  setFormasSplit((prev) =>
                                    prev.map((f, i) =>
                                      i === idx
                                        ? { ...f, taxaCartaoPercentual: percStr, taxaCartaoValor: v > 0 ? String(v) : '' }
                                        : f
                                    )
                                  );
                                }}
                                className="h-8 text-xs font-semibold"
                              />
                            </div>

                            <div className="space-y-1 flex flex-col justify-end">
                              {(() => {
                                const fVal = parseFloat(forma.valor) || 0;
                                const fTaxaVal = parseFloat(forma.taxaCartaoValor || '') || (fVal * (parseFloat(forma.taxaCartaoPercentual) || 0)) / 100;
                                const fLiq = Math.max(0, fVal - fTaxaVal);
                                return (
                                  <div className="text-[10px] leading-tight text-right space-y-0.5 bg-muted/40 p-1.5 rounded border">
                                    <div>Cobrado: <strong>{money(fVal)}</strong></div>
                                    <div className="text-destructive font-medium">- Taxa: {money(fTaxaVal)}</div>
                                    <div className="text-emerald-600 font-bold">Líquido: {money(fLiq)}</div>
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const somaAtual = formasSplit.reduce((s, f) => s + (parseFloat(f.valor) || 0), 0);
                    const saldoFaltante = Math.max(0, valorBruto - somaAtual);
                    setFormasSplit((prev) => [
                      ...prev,
                      {
                        id: String(Date.now()),
                        rotulo: `Forma ${prev.length + 1}`,
                        metodo: 'cartao',
                        valor: saldoFaltante > 0 ? String(saldoFaltante.toFixed(2)) : '',
                        parcelas: '1',
                        taxaCartaoPercentual: '',
                        taxaCartaoValor: '',
                        operadoraCartaoId: '',
                        contaBancaria: '',
                        contaBancariaNome: '',
                        status: 'pendente',
                        data: new Date(),
                        vencimento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                      },
                    ]);
                  }}
                  className="w-full h-8 text-xs gap-1 border-dashed border-emerald-500/40 text-emerald-400 hover:bg-emerald-950/30"
                >
                  <Plus className="h-3.5 w-3.5" /> Adicionar Outra Forma de Pagamento
                </Button>

                {/* Balanceador em tempo real */}
                {(() => {
                  const soma = formasSplit.reduce((s, f) => s + (parseFloat(f.valor) || 0), 0);
                  const totalReferencia = valorBruto > 0 ? valorBruto : soma;
                  const dif = valorBruto > 0 ? valorBruto - soma : 0;
                  const bateu = valorBruto > 0 ? Math.abs(dif) < 0.01 : soma > 0;
                  return (
                    <div className="rounded-lg bg-background/90 border border-border p-2.5 text-xs space-y-1.5">
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">
                          {valorBruto > 0 ? 'Total Previsto da Venda:' : 'Total Previsto (Soma das Formas):'}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground">{money(totalReferencia)}</span>
                          {valorBruto === 0 && soma > 0 && (
                            <button
                              type="button"
                              onClick={() => setFormData((prev) => ({ ...prev, valor: String(soma.toFixed(2)) }))}
                              className="text-[10px] text-emerald-400 hover:underline"
                            >
                              Fixar no Total
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Soma das Formas:</span>
                        <span className="font-semibold">{money(soma)}</span>
                      </div>
                      <div className="flex justify-between items-center pt-1 border-t border-border/60">
                        <span className="font-medium">Status da Distribuição:</span>
                        {bateu ? (
                          <Badge className="bg-emerald-600/90 text-white text-[10px] gap-1">
                            <CheckCircle2 className="h-3 w-3" /> 100% Distribuído
                          </Badge>
                        ) : dif > 0 ? (
                          <span className="text-amber-500 font-semibold text-[11px]">
                            Faltam distribuir {money(dif)}
                          </span>
                        ) : (
                          <span className="text-red-500 font-semibold text-[11px]">
                            A soma excede o total em {money(Math.abs(dif))}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="metodo" className="text-xs font-semibold">Método de Pagamento *</Label>
                  <Select
                    value={formData.metodoPagamento}
                    onValueChange={(value: MetodoPagamento) => {
                      const padraoMetodo = resolverPadraoModoA(value);
                      setFormData((prev) => {
                        const ehAVista = value === 'pix' || value === 'dinheiro';
                        const novoStatus = ehAVista && prev.status === 'pendente' && !prev.vencimento ? 'pago' : prev.status;
                        return {
                          ...prev,
                          metodoPagamento: value,
                          status: novoStatus,
                          contaBancaria: padraoMetodo.id,
                          contaBancariaNome: padraoMetodo.nome,
                        };
                      });
                    }}
                  >
                    <SelectTrigger className="font-medium h-10 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pix">💎 PIX (Imediato / Baixa na hora)</SelectItem>
                      <SelectItem value="cartao">💳 Cartão de Crédito / Débito</SelectItem>
                      <SelectItem value="dinheiro">💵 Dinheiro em Espécie</SelectItem>
                      <SelectItem value="pix_parcelado">📅 PIX Parcelado (Recorrente)</SelectItem>
                      <SelectItem value="boleto">📄 Boleto Bancário</SelectItem>
                      <SelectItem value="transferencia">🏦 Transferência / TED</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="contaBancaria" className="text-xs font-semibold flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5 text-primary" />
                      {formData.tipo === 'receita'
                        ? 'Conta Bancária ou Cartão *'
                        : 'De qual Conta ou Cartão foi pago? *'}
                    </Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setModalContasOpen(true)}
                      className="h-5 text-[10px] text-primary hover:underline px-1 py-0 font-medium"
                    >
                      + Gerenciar
                    </Button>
                  </div>
                  <Select
                    value={formData.contaBancaria}
                    onValueChange={(val) => {
                      const c = getContaById(val);
                      setFormData((prev) => ({
                        ...prev,
                        contaBancaria: val,
                        contaBancariaNome: c?.nome || val,
                      }));
                    }}
                  >
                    <SelectTrigger
                      id="contaBancaria"
                      className={`h-10 text-xs ${
                        tentouSalvar && !formData.contaBancaria
                          ? 'border-destructive ring-1 ring-destructive/40'
                          : !formData.contaBancaria
                          ? 'border-amber-500/60'
                          : ''
                      }`}
                    >
                      <SelectValue placeholder="Selecione a conta bancária ou cartão (obrigatório)..." />
                    </SelectTrigger>
                    <SelectContent>
                      {contasAtivas.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.cor }} />
                            <span className="font-medium">{c.nome}</span>
                            <span className="text-[10px] text-muted-foreground">
                              ({c.tipo === 'cartao' ? 'Cartão' : c.banco})
                            </span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!formData.contaBancaria && (
                    <p
                      className={`text-[10px] font-medium ${
                        tentouSalvar ? 'text-destructive' : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      Obrigatório informar de qual conta bancária ou cartão foi o pagamento.
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Situação Financeira *</Label>
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <Button
                    type="button"
                    variant={formData.status === 'pago' ? 'default' : 'outline'}
                    className={`h-10 text-xs sm:text-sm font-semibold gap-2 transition-all ${formData.status === 'pago'
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm ring-1 ring-emerald-500'
                      : 'text-muted-foreground hover:bg-accent'
                      }`}
                    onClick={() => setFormData((prev) => ({ ...prev, status: 'pago' }))}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">{formData.tipo === 'receita' ? 'Recebido (Caixa)' : 'Pago (Saiu)'}</span>
                  </Button>
                  <Button
                    type="button"
                    variant={formData.status === 'pendente' ? 'default' : 'outline'}
                    className={`h-10 text-xs sm:text-sm font-semibold gap-2 transition-all ${formData.status === 'pendente'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-sm ring-1 ring-amber-500'
                      : 'text-muted-foreground hover:bg-accent'
                      }`}
                    onClick={() => setFormData((prev) => ({ ...prev, status: 'pendente' }))}
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span className="truncate">{formData.tipo === 'receita' ? 'A Receber' : 'A Pagar'}</span>
                  </Button>
                </div>
              </div>

              {formData.status === 'pago' ? (
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 p-2.5 rounded-md flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Este valor <strong>entra imediatamente</strong> na Receita Caixa do mês selecionado.</span>
                </div>
              ) : (
                <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 p-2.5 rounded-md flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Ficará como <strong>A Receber</strong> até que você confirme a baixa do pagamento.</span>
                </div>
              )}
            </div>
          )}

          {permiteParcelamento && (
            <div className="space-y-3 rounded-lg border p-3 bg-muted/20">
              <div className={`grid ${isCartao ? "grid-cols-1 sm:grid-cols-4" : "grid-cols-1 sm:grid-cols-2"} gap-3`}>
                {isCartao && formData.tipo === 'receita' && (
                  <div>
                    <Label htmlFor="operadora" className="text-xs font-semibold">Máquina / Cartão *</Label>
                    <Select
                      value={selectedOperadoraId}
                      onValueChange={(opId) => {
                        setSelectedOperadoraId(opId);
                        const op = operadoras.find(o => o.id === opId) || operadoraPadrao;
                        const p = parseInt(formData.parcelas) || 1;
                        const calc = calcularTaxaCartao(op, p, valorBruto || 100);
                        setFormData(prev => ({ ...prev, taxaCartaoPercentual: String(calc.taxaPercentual) }));
                        if (valorBruto > 0) {
                          setTaxaCartaoValorManual(String(calc.taxaValor));
                        } else {
                          setTaxaCartaoValorManual('');
                        }
                      }}
                    >
                      <SelectTrigger
                        id="operadora"
                        className={`h-9 text-xs font-semibold ${
                          tentouSalvar && !selectedOperadoraId
                            ? 'border-destructive ring-1 ring-destructive/40'
                            : !selectedOperadoraId
                            ? 'border-amber-500/60'
                            : ''
                        }`}
                      >
                        <SelectValue placeholder="Selecione a máquina..." />
                      </SelectTrigger>
                      <SelectContent>
                        {operadoras.filter(o => o.ativa !== false).map(op => (
                          <SelectItem key={op.id} value={op.id}>
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: op.cor || '#10b981' }}
                              />
                              <span>{op.nome}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className={!isCartao ? "col-span-2" : ""}>
                  <Label htmlFor="parcelas" className="text-xs font-semibold">Parcelas</Label>
                  <Input
                    id="parcelas"
                    type="number"
                    min="1"
                    max="24"
                    value={formData.parcelas}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData(prev => {
                        const updated = { ...prev, parcelas: val };
                        if (isCartao && selectedOperadoraId) {
                          const op = operadoras.find(o => o.id === selectedOperadoraId) || operadoraPadrao;
                          const p = parseInt(val) || 1;
                          const calc = calcularTaxaCartao(op, p, valorBruto || 100);
                          updated.taxaCartaoPercentual = String(calc.taxaPercentual);
                          if (valorBruto > 0) {
                            setTaxaCartaoValorManual(String(calc.taxaValor));
                          }
                        }
                        return updated;
                      });
                    }}
                    className="h-9 text-xs"
                  />
                </div>

                {isCartao && (
                  <div>
                    <Label htmlFor="taxaValor" className="text-xs font-semibold">Valor da Taxa (R$)</Label>
                    <Input
                      id="taxaValor"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="R$ 0,00"
                      value={taxaCartaoValorManual !== '' ? taxaCartaoValorManual : (taxaValor > 0 ? String(taxaValor) : '')}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTaxaCartaoValorManual(val);
                        const v = parseFloat(val) || 0;
                        if (valorBruto > 0) {
                          const p = Number(((v / valorBruto) * 100).toFixed(2));
                          setFormData(prev => ({ ...prev, taxaCartaoPercentual: p > 0 ? String(p) : '' }));
                        }
                      }}
                      className="h-9 text-xs font-semibold"
                    />
                  </div>
                )}

                {isCartao && (
                  <div>
                    <Label htmlFor="taxa" className="text-xs font-semibold">Taxa da Máquina (%)</Label>
                    <Input
                      id="taxa"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Ex: 3.99"
                      value={formData.taxaCartaoPercentual}
                      onChange={(e) => {
                        const percStr = e.target.value;
                        setFormData(prev => ({ ...prev, taxaCartaoPercentual: percStr }));
                        const p = parseFloat(percStr) || 0;
                        if (valorBruto > 0) {
                          const v = Number(((valorBruto * p) / 100).toFixed(2));
                          setTaxaCartaoValorManual(v > 0 ? String(v) : '');
                        }
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5 text-xs bg-card p-3 rounded-md border border-border/70">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Valor {isPixParcelado ? 'do PIX' : 'cobrado pelo cliente (bruto)'}</span>
                  <span className="font-semibold text-foreground">{money(valorBruto)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Parcelamento</span>
                  <span>{parcelas}x de {money(valorParcela)}</span>
                </div>
                {isCartao && (
                  <>
                    <div className="flex justify-between items-center text-rose-600 dark:text-rose-400">
                      <span className="font-medium">Valor descontado da taxa ({taxaPerc.toFixed(2)}%)</span>
                      <span className="font-bold">- {money(taxaValor)}</span>
                    </div>
                    <div className="flex justify-between items-center font-bold border-t pt-1.5 text-emerald-600 dark:text-emerald-400 text-sm">
                      <span>Valor líquido creditado</span>
                      <span>{money(valorLiquido)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold block min-h-[18px]">
                {formData.status === 'pago'
                  ? (formData.tipo === 'receita' ? 'Data do Recebimento (Caixa) *' : 'Data do Pagamento *')
                  : 'Data do Lançamento *'}
              </Label>
              <DatePickerInput
                value={formData.data}
                onChange={(date) => setFormData(prev => ({ ...prev, data: date || prev.data }))}
                required
                fromYear={anoAtual - 10}
                toYear={anoAtual + 10}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold block min-h-[18px]">
                {formData.status === 'pago' ? 'Vencimento (opcional)' : 'Vencimento *'}
              </Label>
              <DatePickerInput
                value={formData.vencimento}
                onChange={(date) => setFormData(prev => ({ ...prev, vencimento: date }))}
                required={formData.status !== 'pago'}
                placeholder="DD/MM/AAAA"
                fromYear={anoAtual - 10}
                toYear={anoAtual + 10}
              />
            </div>
          </div>


          <div>
            <Label>Comprovantes (PDF/Imagem)</Label>
            <div className="mt-2 flex flex-col gap-2">
              {formData.comprovantes && formData.comprovantes.length > 0 && formData.comprovantes.map((url, index) => (
                <div key={index} className="flex items-center gap-2 bg-muted p-2 rounded-md w-full justify-between">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground truncate">
                    <FileText className="h-4 w-4 flex-shrink-0" />
                    <span className="truncate max-w-[200px]">{url.split('/').pop()}</span>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Button type="button" variant="ghost" size="sm" onClick={() => handleViewComprovante(url)}>
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => handleRemoveComprovante(index)}>
                      <X className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}

              <div className="flex items-center gap-2 w-full mt-1">
                <Input type="file" id="comprovantes-upload" accept="image/*,.pdf" multiple className="hidden" onChange={handleFileUpload} />
                <Button type="button" variant="outline" onClick={() => document.getElementById('comprovantes-upload')?.click()} disabled={uploading} className="w-full">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <UploadCloud className="h-4 w-4 mr-2" />}
                  Anexar Comprovantes
                </Button>
              </div>
            </div>
          </div>

          <div>
            <Label htmlFor="observacoes">Observações</Label>
            <Textarea
              id="observacoes"
              placeholder="Observações adicionais..."
              value={formData.observacoes}
              onChange={(e) => setFormData(prev => ({ ...prev, observacoes: e.target.value }))}
            />
          </div>

          <div className="sticky bottom-0 z-10 flex gap-2 pt-3 pb-1 border-t bg-background/95 backdrop-blur-md">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1 h-10">
              Cancelar
            </Button>
            <Button type="submit" className="flex-1 h-10 font-bold bg-primary text-primary-foreground">
              Salvar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>

      <QuickPatientModal
        isOpen={isQuickPatientModalOpen}
        onClose={() => setIsQuickPatientModalOpen(false)}
        onPatientCreated={(newPatientId) => {
          setFormData((prev) => ({ ...prev, pacienteId: newPatientId }));
          setIsQuickPatientModalOpen(false);
          toast.success('Novo paciente cadastrado e selecionado!');
        }}
      />

      <ModalContasBancarias
        isOpen={modalContasOpen}
        onClose={() => setModalContasOpen(false)}
        onSelecionarConta={(c) => {
          setFormData((prev) => ({
            ...prev,
            contaBancaria: c.id,
            contaBancariaNome: c.nome,
          }));
        }}
      />

      <ModalScannerDespesa
        isOpen={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        onSucesso={() => onSave({})}
      />
    </>
  );
};

export default TransactionForm;


