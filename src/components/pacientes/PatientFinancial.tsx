import { dataParaIsoMaceio } from '@/utils/dateMaceio';
import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { CheckCircle2, CalendarClock, DollarSign, TrendingUp, AlertTriangle, Stethoscope, MessageCircle, Loader2, ListChecks, Plus, Pencil, Trash2, QrCode } from 'lucide-react';
import { useSecurityGate } from '@/context/SecurityContext';
import { useDentalSystem } from '@/context/DentalSystemContext';
import EmptyState from '@/components/common/EmptyState';
import TransactionForm from '@/components/financeiro/TransactionForm';
import { ModalReceberPagamento } from '@/components/financeiro/ModalReceberPagamento';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { openWhatsApp, buildExtratoMessage } from '@/lib/whatsapp';
import { toast } from 'sonner';
import { formatMoney } from '@/utils/exportCsv';
import { useOrcamentos } from '@/hooks/useOrcamentos';
import { calcularSaldosOrcamentos } from '@/utils/orcamentoSaldo';
import { ehTransacaoPaga, ehTransacaoPendente } from '@/utils/financeiroCalculos';
import { FinanceiroComprovantes } from '@/components/financeiro/FinanceiroComprovantes';
import { ModalConciliarOrcamento } from '@/components/financeiro/ModalConciliarOrcamento';
import { Handshake, Activity, Layers, Calendar } from 'lucide-react';
import { useMaquinasCartao, calcularTaxaCartao } from '@/hooks/useMaquinasCartao';
import { slugifyNome } from '@/utils/anamneseEngine';
import { EditProcedimentoValorModal } from './EditProcedimentoValorModal';
import { ModalExportarNotaFiscalPaciente } from '@/components/financeiro/ModalExportarNotaFiscalPaciente';
import { DadosNotaFiscalPaciente } from '@/utils/notaFiscalExport';
import { FileText } from 'lucide-react';

interface PatientFinancialProps {
  patient: any;
}

const brl = (v: number) => `${formatMoney(Number(v || 0))}`;

const renderMetodoBadge = (metodo?: string) => {
  if (!metodo) return null;
  const m = metodo.toLowerCase();
  if (m === 'pix') {
    return (
      <Badge variant="outline" className="text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
        PIX
      </Badge>
    );
  }
  if (m === 'cartao') {
    return (
      <Badge variant="outline" className="text-[10px] font-semibold bg-blue-500/10 text-blue-600 border-blue-500/30">
        Cartão
      </Badge>
    );
  }
  if (m === 'dinheiro') {
    return (
      <Badge variant="outline" className="text-[10px] font-semibold bg-green-500/10 text-green-600 border-green-500/30">
        Dinheiro
      </Badge>
    );
  }
  if (m === 'boleto') {
    return (
      <Badge variant="outline" className="text-[10px] font-semibold bg-amber-500/10 text-amber-600 border-amber-500/30">
        Boleto
      </Badge>
    );
  }
  if (m === 'pix_parcelado') {
    return (
      <Badge variant="outline" className="text-[10px] font-semibold bg-purple-500/10 text-purple-600 border-purple-500/30">
        PIX Parcelado
      </Badge>
    );
  }
  if (m === 'transferencia') {
    return (
      <Badge variant="outline" className="text-[10px] font-semibold bg-cyan-500/10 text-cyan-600 border-cyan-500/30">
        Transferência
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[10px] font-semibold">
      {metodo}
    </Badge>
  );
};

const PatientFinancial = ({ patient }: PatientFinancialProps) => {
  const { consultas, prontuarios, transacoes, deleteTransacao } = useDentalSystem();
  const { orcamentos, reload: reloadOrcamentos } = useOrcamentos(patient?.id);
  const { orcamentos: todosOrcamentos } = useOrcamentos(); // Para sugestões de orçamentos órfãos
  const { pacientes } = useDentalSystem();

  const [modalConciliarOpen, setModalConciliarOpen] = useState(false);
  const [orcamentoParaConciliar, setOrcamentoParaConciliar] = useState<any | null>(null);
  const [modalNotaFiscalOpen, setModalNotaFiscalOpen] = useState(false);
  const [dadosNF, setDadosNF] = useState<DadosNotaFiscalPaciente | null>(null);

  const handleAbrirNotaFiscal = () => {
    const pacienteTrans = (transacoes || []).filter((t) => t?.pacienteId === patient?.id);
    const receitasPagas = pacienteTrans.filter((t) => t.tipo === 'receita' && ehTransacaoPaga(t));
    const totalPago = receitasPagas.reduce((acc, t) => acc + (t.valor || 0), 0);
    const metodos = Array.from(new Set(receitasPagas.map((t) => (t.metodoPagamento || 'pix').toUpperCase())));
    const contas = Array.from(new Set(receitasPagas.map((t) => t.contaBancariaNome).filter(Boolean))) as string[];
    const datas = Array.from(new Set(receitasPagas.map((t) => new Date(t.data).toLocaleDateString('pt-BR'))));

    const orcAprovado = (orcamentos || []).find((o) => o?.status === 'aprovado') || (orcamentos || [])[0];
    const procs = (orcAprovado?.itens || []).map((it) => ({
      nome: it.nome,
      quantidade: it.quantidade || 1,
      valorUnitario: it.valor || 0,
      valorTotal: (it.quantidade || 1) * (it.valor || 0),
    }));

    const valorTotalTrat = orcAprovado?.total || resumo?.total || totalPago;

    const dados: DadosNotaFiscalPaciente = {
      pacienteId: patient.id,
      pacienteNome: patient.nome,
      cpf: patient.cpf || '',
      rg: patient.rg,
      endereco: patient.endereco,
      telefone: patient.telefone,
      email: patient.email,
      orcamentoId: orcAprovado?.id,
      orcamentoTitulo: orcAprovado?.titulo || 'Tratamento Odontológico',
      procedimentos: procs.length > 0 ? procs : [{
        nome: orcAprovado?.titulo || 'Tratamento Odontológico Clínico',
        quantidade: 1,
        valorUnitario: valorTotalTrat,
        valorTotal: valorTotalTrat,
      }],
      tratamentoDescricao: orcAprovado?.titulo || 'Tratamento Odontológico',
      valorTotalTratamento: valorTotalTrat,
      valorRecebidoNoMes: totalPago,
      valorTotalPagoHistorico: totalPago,
      saldoRestante: Math.max(0, valorTotalTrat - totalPago),
      metodosPagamento: metodos,
      contasEntrada: contas,
      datasPagamentoMes: datas,
      transacoesIds: receitasPagas.map((t) => t.id),
      possuiCpf: Boolean(patient.cpf && patient.cpf.trim().length >= 11),
    };

    setDadosNF(dados);
    setModalNotaFiscalOpen(true);
  };

  // Orçamentos órfãos que possuem o nome deste paciente
  const orfaosSugeridos = useMemo(() => {
    if (!patient?.nome || !todosOrcamentos) return [];
    const nomeNorm = patient.nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    return todosOrcamentos.filter((o) => {
      const isOrfao = !o.pacienteId || !pacientes.some((p) => p.id === o.pacienteId);
      if (!isOrfao || !o.pacienteNome) return false;
      const oNomeNorm = o.pacienteNome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      return oNomeNorm === nomeNorm || (nomeNorm.length > 5 && oNomeNorm.includes(nomeNorm));
    });
  }, [patient?.nome, todosOrcamentos, pacientes]);

  // Tratamento ativo consolidado do paciente
  const tratamentoAtivo = useMemo(() => {
    const aprovados = (orcamentos || []).filter((o) => {
      if (!o || o.status !== 'aprovado') return false;
      const snap = (o as any).assinatura_paciente || (o as any).assinaturaPaciente || {};
      return (o as any).statusFinanceiro !== 'cancelado' && (o as any).statusFinanceiro !== 'arquivado' && snap.statusFinanceiro !== 'cancelado' && snap.statusFinanceiro !== 'arquivado';
    });

    if (aprovados.length === 0) return null;

    const totalContratado = aprovados.reduce((s, o) => s + Number(o.total || 0), 0);
    const saldosMap = calcularSaldosOrcamentos(aprovados, transacoes as any[]);
    const totalSaldoDevedor = aprovados.reduce((s, o) => s + (saldosMap.get(o.id)?.saldo || 0), 0);
    const totalPago = Math.max(0, totalContratado - totalSaldoDevedor);
    const percentualProgresso = totalContratado > 0 ? (totalPago / totalContratado) * 100 : 0;

    // Próxima parcela pendente vinculada aos orçamentos aprovados
    const idsAprovados = new Set(aprovados.map((o) => o.id));
    const transPendentes = (transacoes || [])
      .filter((t) => t.orcamentoId && idsAprovados.has(t.orcamentoId) && ehTransacaoPendente(t))
      .sort((a, b) => new Date(a.vencimento || a.data).getTime() - new Date(b.vencimento || b.data).getTime());

    const proxima = transPendentes[0] || null;
    const proximaValor = proxima ? Number(proxima.valor || 0) : totalSaldoDevedor;
    const proximaData = proxima ? (proxima.vencimento || proxima.data) : null;

    return {
      totalContratado,
      totalPago,
      totalSaldoDevedor,
      percentualProgresso,
      proximaValor,
      proximaData,
      totalParcelasPendentes: transPendentes.length,
      isQuitado: totalSaldoDevedor <= 0.009,
      orcamentos: aprovados,
    };
  }, [orcamentos, transacoes]);
  const { requireMasterPassword } = useSecurityGate();
  const { user } = useAuth();
  const { configuracoes } = useConfiguracoes();
  const { operadoraPadrao } = useMaquinasCartao();

  const getDetalhesCartao = (t: any) => {
    const descLower = (t?.descricao || '').toLowerCase();
    const isCartao =
      t?.metodoPagamento === 'cartao' ||
      descLower.includes('cartão') ||
      descLower.includes('cartao') ||
      descLower.includes('crédito') ||
      descLower.includes('debito');

    if (!isCartao || t?.tipo !== 'receita') return null;

    const valorBruto = Number(t?.valor || 0);
    const parcelas = Math.max(1, parseInt(t?.parcelas) || 1);

    let taxaPerc = Number(t?.taxaCartaoPercentual || 0);
    let taxaValor = Number(t?.taxaCartaoValor || 0);
    let valorLiquido = Number(t?.valorLiquido || 0);

    if (taxaValor <= 0 && valorBruto > 0) {
      const calc = calcularTaxaCartao(operadoraPadrao, parcelas, valorBruto, false);
      taxaPerc = calc.taxaPercentual;
      taxaValor = calc.taxaValor;
      valorLiquido = calc.valorLiquido;
    } else if (valorLiquido <= 0) {
      valorLiquido = Math.max(0, Number((valorBruto - taxaValor).toFixed(2)));
    }

    return {
      valorBruto,
      parcelas,
      taxaPerc,
      taxaValor,
      valorLiquido,
    };
  };
  const [enviando, setEnviando] = useState(false);
  const [showTransactionForm, setShowTransactionForm] = useState(false);
  const [editingTransacao, setEditingTransacao] = useState<any | null>(null);
  const [showModalReceber, setShowModalReceber] = useState(false);
  const [transacaoParaReceber, setTransacaoParaReceber] = useState<any | null>(null);
  const [itemToEdit, setItemToEdit] = useState<any | null>(null);


  const { realizados, previstos, etapas, resumo, lancamentos, lancamentosCancelados = [] } = useMemo(() => {
    const cons = consultas.filter((c) => c.pacienteId === patient.id);
    const pront = prontuarios.filter((p) => p.pacienteId === patient.id);
    const trans = transacoes.filter((t) => t?.pacienteId === patient?.id);

    const realizados = [
      ...cons
        .filter((c) => c?.status === 'realizado')
        .map((c) => ({
          id: `c-${c.id}`,
          nome: c.procedimento || 'Consulta',
          data: new Date(c.data),
          valor: Number(c.valor || 0),
          origem: 'Consulta',
          originalId: c.id,
          dentista: c.dentista,
        })),
      ...pront.flatMap((p) =>
        (p?.procedimentosRealizados || []).map((nome: any, i: number) => ({
          id: `p-${p.id}-${i}`,
          prontuarioId: p.id,
          index: i,
          nome: typeof nome === 'string' ? nome : nome?.nome || 'Procedimento',
          data: new Date(p.data),
          valor: typeof nome === 'object' ? Number(nome?.valor || 0) : 0,
          origem: 'Prontuário',
          dentista: undefined as string | undefined,
        }))
      ),
    ].sort((a, b) => b.data.getTime() - a.data.getTime());

    const previstos = cons
      .filter((c) => c?.status && ['agendado', 'confirmado'].includes(c.status))
      .map((c) => ({
        id: `f-${c.id}`,
        nome: c.procedimento || 'Consulta',
        data: new Date(c.data),
        valor: Number(c.valor || 0),
        status: c.status,
        hora: c.hora,
        dentista: c.dentista,
      }))
      .sort((a, b) => a.data.getTime() - b.data.getTime());

    const receitas = trans.filter((t) => t?.tipo === 'receita');
    const pago = receitas.filter((t) => ehTransacaoPaga(t)).reduce((s, t) => s + Number(t.valor || 0), 0);
    const aprovados = (orcamentos || []).filter((o) => {
      if (!o || o?.status !== 'aprovado') return false;
      const snap = (o as any).assinatura_paciente || (o as any).assinaturaPaciente || {};
      return (o as any).statusFinanceiro !== 'cancelado' && (o as any).statusFinanceiro !== 'arquivado' && snap.statusFinanceiro !== 'cancelado' && snap.statusFinanceiro !== 'arquivado';
    });
    const idsAprovados = new Set(aprovados.map((o) => o.id));
    const saldosMap = calcularSaldosOrcamentos(orcamentos || [], trans as any[]);
    const saldoOrcamentos = aprovados.reduce((s, o) => s + (saldosMap.get(o.id)?.saldo || 0), 0);

    const vencido = receitas
      .filter((t) => {
        if (!ehTransacaoPendente(t) || t?.status === 'cancelado') return false;
        const orcId = t?.orcamentoId || (t as any)?.orcamento_id;
        if (orcId && !idsAprovados.has(orcId)) return false;
        return t?.status === 'vencido' || (t.vencimento && new Date(t.vencimento) < new Date());
      })
      .reduce((s, t) => s + Number(t.valor || 0), 0);

    // Pendentes avulsos legítimos (sem nenhum orçamento vinculado)
    const pendenteAvulso = receitas
      .filter((t) => {
        if (!ehTransacaoPendente(t) || t?.status === 'cancelado') return false;
        const orcId = t?.orcamentoId || (t as any)?.orcamento_id;
        return !orcId;
      })
      .reduce((s, t) => s + Number(t.valor || 0), 0);
    const pendenteTotal = pendenteAvulso + saldoOrcamentos;
    const pendente = pendenteTotal;
    const total = pago + pendenteTotal;


    const previstoValor = previstos.reduce((s, p) => s + p.valor, 0);

    const etapasMap = new Map<string, any>();
    cons
      .filter((c) => c?.status && ['realizado', 'agendado', 'confirmado'].includes(c.status))
      .forEach((c) => {
        const key = dataParaIsoMaceio(c.data);
        const item = etapasMap.get(key) || { data: new Date(c.data), itens: [], valor: 0, status: c.status };
        item.itens.push({
          nome: c.procedimento || 'Consulta',
          valor: Number(c.valor || 0),
          status: c.status,
          hora: c.hora,
          dentista: c.dentista,
          origem: 'Consulta',
          originalId: c.id,
        });
        item.valor += Number(c.valor || 0);
        etapasMap.set(key, item);
      });
    pront.forEach((p) => {
      const key = dataParaIsoMaceio(p.data);
      const item = etapasMap.get(key) || { data: new Date(p.data), itens: [], valor: 0, status: 'realizado' };
      (p.procedimentosRealizados || []).forEach((n: any) => {
        item.itens.push({
          nome: typeof n === 'string' ? n : n?.nome || 'Procedimento',
          valor: typeof n === 'object' ? Number(n?.valor || 0) : 0,
          status: 'realizado',
          origem: 'Prontuário',
        });
        item.valor += typeof n === 'object' ? Number(n?.valor || 0) : 0;
      });
      etapasMap.set(key, item);
    });
    const etapas = Array.from(etapasMap.values()).sort((a, b) => a.data.getTime() - b.data.getTime());

    return {
      realizados,
      previstos,
      etapas,
      resumo: { pago, pendente: pendenteTotal, vencido, total, previstoValor, saldoOrcamentos, totalOrcamentos: aprovados.reduce((s, o) => s + Number(o.total || 0), 0) },
      lancamentos: receitas
        .filter((t) => {
          if (ehTransacaoPaga(t)) return true;
          if (t?.status === 'cancelado') return false;
          const orcId = t?.orcamentoId || (t as any)?.orcamento_id;
          if (orcId) {
            return idsAprovados.has(orcId);
          }
          return true;
        })
        .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime()),
      lancamentosCancelados: receitas
        .filter((t) => {
          if (ehTransacaoPaga(t)) return false;
          if (t?.status === 'cancelado') return true;
          const orcId = t?.orcamentoId || (t as any)?.orcamento_id;
          return orcId && !idsAprovados.has(orcId);
        })
        .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime()),
    };
  }, [consultas, prontuarios, transacoes, orcamentos, patient.id]);

  const percentPago = resumo.total > 0 ? Math.round((resumo.pago / resumo.total) * 100) : 0;

  const enviarParaAssinar = async () => {
    if (!patient.telefone) {
      toast.error('Paciente sem telefone cadastrado.');
      return;
    }
    setEnviando(true);
    try {
      const token = crypto.randomUUID().replace(/-/g, '');
      const payload = {
        user_id: user?.id,
        paciente_id: patient.id,
        paciente_nome: patient.nome,
        dados: {
          clinicaNome: configuracoes?.nomeClinica || '',
          logoUrl: configuracoes?.logoUrl || '',
          realizados: realizados.map((r) => ({ nome: r.nome, valor: r.valor, data: r.data.toLocaleDateString('pt-BR') })),
          previstos: previstos.map((p) => ({ nome: p.nome, valor: p.valor, data: p.data.toLocaleDateString('pt-BR') })),
          pagamentos: lancamentos.map((t: any) => ({
            descricao: t.descricao || 'Pagamento',
            valor: Number(t.valor || 0),
            status: t.status,
            data: new Date(t.data).toLocaleDateString('pt-BR'),
          })),
        },
        total_pago: resumo.pago,
        total_pendente: resumo.pendente,
        total_previsto: resumo.previstoValor,
        total: resumo.total,
        token_assinatura: token,
        data_expiracao_link: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        status_assinatura: 'pendente',
      };

      const { data, error } = await supabase
        .from('extratos_financeiros')
        .insert(payload as any)
        .select('id')
        .single();
      if (error) throw error;

      const slug = slugifyNome(patient?.nome || 'paciente');
      const link = `${window.location.origin}/assinar-extrato-${slug}?id=${data.id}&token=${token}`;
      const msg = buildExtratoMessage({
        pacienteNome: patient.nome,
        clinicaNome: configuracoes?.nomeClinica || undefined,
        totalPago: resumo.pago,
        totalPendente: resumo.pendente,
        totalPrevisto: resumo.previstoValor,
        link,
      });

      if (!openWhatsApp(patient.telefone, msg)) {
        toast.error('Telefone inválido para WhatsApp.');
        return;
      }
      toast.success('Extrato gerado e WhatsApp aberto.');
    } catch (e: any) {
      toast.error('Erro ao gerar extrato', { description: e?.message });
    } finally {
      setEnviando(false);
    }
  };


  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-foreground">Resumo financeiro e tratamento do paciente</p>
          <p className="text-xs text-muted-foreground">Registre recebimentos, consultas ou pagamentos combinados (PIX + Cartão/Boleto)</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <Button
            size="sm"
            onClick={() => { setEditingTransacao(null); setShowTransactionForm(true); }}
            className="w-full sm:w-auto shadow-sm"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Novo Pagamento
          </Button>
          <Button
            size="sm"
            onClick={handleAbrirNotaFiscal}
            variant="outline"
            className="w-full sm:w-auto border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 gap-1.5"
            title="Exportar dados do paciente e tratamentos para Nota Fiscal (NFS-e)"
          >
            <FileText className="h-4 w-4 text-amber-500" />
            Dados p/ Nota Fiscal
          </Button>
          <Button onClick={enviarParaAssinar} disabled={enviando} variant="outline" className="w-full sm:w-auto">
            {enviando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <MessageCircle className="h-4 w-4 mr-2" />}
            Enviar para assinar (WhatsApp)
          </Button>
        </div>
      </div>

      {/* Banner de Orçamentos Pendentes de Conciliação */}
      {orfaosSugeridos.length > 0 && (
        <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <Handshake className="h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <p className="font-bold text-amber-800 dark:text-amber-300">
                Identificamos {orfaosSugeridos.length} orçamento(s) registrado(s) em nome deste paciente aguardando conciliação.
              </p>
              <p className="text-amber-700/80 dark:text-amber-400/80 text-[11px]">
                A conciliação permite associar formalmente o plano e seu histórico à ficha clínica e financeira.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setOrcamentoParaConciliar(orfaosSugeridos[0]);
              setModalConciliarOpen(true);
            }}
            className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0 gap-1.5"
          >
            <Handshake className="h-3.5 w-3.5" /> Revisar e Conciliar
          </Button>
        </div>
      )}

      {/* Card Consolidado do Tratamento em Pagamento da Ficha do Paciente */}
      {tratamentoAtivo && (
        <Card className="border-amber-500/30 bg-gradient-to-br from-amber-500/5 to-yellow-500/10 dark:from-amber-950/20 dark:to-yellow-950/20">
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-amber-600" /> Resumo do Tratamento Aprovado
              </span>
              {tratamentoAtivo.isQuitado ? (
                <Badge className="bg-emerald-600 text-white text-[10px] font-bold gap-1">
                  <CheckCircle2 className="h-3 w-3" /> Tratamento Quitado
                </Badge>
              ) : (
                <Badge className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                  Em Pagamento
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
              <div className="space-y-0.5">
                <span className="text-muted-foreground block text-[11px]">Valor Contratado</span>
                <span className="text-lg font-black text-foreground">{brl(tratamentoAtivo.totalContratado)}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-muted-foreground block text-[11px]">Total Pago</span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">{brl(tratamentoAtivo.totalPago)}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-muted-foreground block text-[11px]">Saldo Devedor</span>
                <span className="text-lg font-black text-orange-600 dark:text-orange-400">{brl(tratamentoAtivo.totalSaldoDevedor)}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-muted-foreground block text-[11px]">Próxima Parcela</span>
                <span className="text-lg font-black text-foreground">
                  {tratamentoAtivo.isQuitado ? 'R$ 0,00' : brl(tratamentoAtivo.proximaValor)}
                </span>
                {tratamentoAtivo.proximaData && !tratamentoAtivo.isQuitado && (
                  <span className="text-[10px] text-muted-foreground block">
                    Venc: {new Date(tratamentoAtivo.proximaData).toLocaleDateString('pt-BR')}
                  </span>
                )}
              </div>
            </div>

            {/* Barra de Progresso Financeiro */}
            <div className="space-y-1 pt-1">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground font-medium">Progresso Financeiro</span>
                <span className="font-bold text-foreground">
                  {tratamentoAtivo.percentualProgresso.toFixed(1)}% ({brl(tratamentoAtivo.totalPago)} de {brl(tratamentoAtivo.totalContratado)})
                </span>
              </div>
              <Progress value={tratamentoAtivo.percentualProgresso} className="h-2 bg-muted" />
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

        <Card>
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Pago</p>
                <p className="text-base sm:text-xl font-bold text-emerald-500 truncate">{brl(resumo.pago)}</p>
              </div>
              <TrendingUp className="h-5 w-5 text-emerald-500 shrink-0" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Em aberto</p>
                <p className="text-base sm:text-xl font-bold text-amber-500 truncate">{brl(resumo.pendente)}</p>
                {resumo.saldoOrcamentos > 0 && (
                  <p className="text-[11px] text-muted-foreground truncate">
                    Orçamento aprovado: {brl(resumo.saldoOrcamentos)}
                  </p>
                )}
              </div>
              <DollarSign className="h-5 w-5 text-amber-500 shrink-0" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Vencido</p>
                <p className="text-base sm:text-xl font-bold text-destructive truncate">{brl(resumo.vencido)}</p>
              </div>
              <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Previsto (agenda)</p>
                <p className="text-base sm:text-xl font-bold truncate">{brl(resumo.previstoValor)}</p>
              </div>
              <CalendarClock className="h-5 w-5 text-muted-foreground shrink-0" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-3 sm:p-4 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Quitação do tratamento</span>
            <span className="font-medium">{percentPago}% · {brl(resumo.pago)} de {brl(resumo.total)}</span>
          </div>
          <Progress value={percentPago} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="p-3 sm:p-4 pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-primary" />
            Passo a passo por consulta ({etapas.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 sm:p-4 pt-0">
          {etapas.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">Nenhuma consulta registrada.</p>
          ) : (
            <ol className="relative border-l border-border ml-2 space-y-4">
              {etapas.map((e: any, idx: number) => (
                <li key={idx} className="ml-4">
                  <span className="absolute -left-[7px] flex h-3 w-3 rounded-full bg-primary" />
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-sm font-medium">
                      Etapa {idx + 1} · {e.data.toLocaleDateString('pt-BR')}
                    </p>
                    <div className="flex items-center gap-2">
                      <Badge variant={e?.status === 'realizado' ? 'default' : 'secondary'} className="text-[10px]">
                        {e?.status === 'realizado' ? 'realizado' : 'previsto'}
                      </Badge>
                      {e.valor > 0 && <span className="text-sm font-semibold">{brl(e.valor)}</span>}
                    </div>
                  </div>
                  <ul className="mt-1 space-y-1">
                    {e.itens.map((it: any, i: number) => (
                      <li key={i} className="text-xs text-muted-foreground flex justify-between gap-2">
                        <span className="truncate">
                          • {it.nome}
                          {it.hora ? ` · ${it.hora}` : ''}
                          {it.dentista ? ` · ${it.dentista}` : ''}
                          {` · ${it.origem}`}
                        </span>
                        {it.valor > 0 && <span className="shrink-0">{brl(it.valor)}</span>}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}

          {lancamentosCancelados.length > 0 && (
            <div className="pt-2 border-t mt-2">
              <details className="text-xs text-muted-foreground group">
                <summary className="cursor-pointer hover:text-foreground font-medium flex items-center justify-between py-1">
                  <span>Lançamentos cancelados / inativos ({lancamentosCancelados.length})</span>
                  <span className="text-[11px] underline">Ver detalhes</span>
                </summary>
                <div className="space-y-1.5 mt-2 pl-2 border-l border-muted">
                  {lancamentosCancelados.map((tc: any) => (
                    <div key={tc.id} className="flex items-center justify-between py-1 text-xs text-muted-foreground">
                      <span className="line-through">{tc.descricao || 'Parcela'} ({brl(tc.valor)})</span>
                      <Badge variant="outline" className="text-[9px] uppercase tracking-wider text-muted-foreground">
                        {tc.status || 'cancelado'}
                      </Badge>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          )}
        </CardContent>
      </Card>



      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="p-3 sm:p-4 pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Procedimentos realizados ({realizados.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 sm:p-4 pt-0 space-y-2">
            {realizados.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Nenhum procedimento realizado.</p>
            ) : (
              realizados.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 border rounded-md p-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{r.nome}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.data.toLocaleDateString('pt-BR')}
                      {r.dentista ? ` • ${r.dentista}` : ''} • {r.origem}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {r.valor > 0 && <span className="text-sm font-semibold">{brl(r.valor)}</span>}
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setItemToEdit(r)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-3 sm:p-4 pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-blue-500" />
              Previstos ({previstos.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 sm:p-4 pt-0 space-y-2">
            {previstos.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Nenhum procedimento agendado.</p>
            ) : (
              previstos.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 border rounded-md p-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{p.nome}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.data.toLocaleDateString('pt-BR')}
                      {p.hora ? ` às ${p.hora}` : ''}
                      {p.dentista ? ` • ${p.dentista}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="secondary" className="text-[10px]">{p?.status}</Badge>
                    {p.valor > 0 && <span className="text-sm font-semibold">{brl(p.valor)}</span>}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="p-3 sm:p-4 pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Stethoscope className="h-4 w-4 text-muted-foreground" />
            Pagamentos ({lancamentos.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 sm:p-4 pt-0 space-y-2">
          {lancamentos.length === 0 ? (
            <EmptyState
              icon={DollarSign}
              title="Sem lançamentos"
              description="Ainda não há pagamentos registrados para este paciente."
            />
          ) : (
            lancamentos.map((t: any) => (
              <div key={t.id} className="flex items-center justify-between gap-3 border rounded-lg p-2.5 sm:p-3 hover:bg-muted/30 transition-colors">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold truncate text-foreground">{t.descricao || 'Pagamento'}</p>
                    {renderMetodoBadge(t.metodoPagamento)}
                  </div>
                  <div className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                    <span>{new Date(t.data).toLocaleDateString('pt-BR')}</span>
                    {t.vencimento && (
                      <span className="text-[11px] text-muted-foreground/90">
                        • Venc: {new Date(t.vencimento).toLocaleDateString('pt-BR')}
                      </span>
                    )}
                    {t.parcelas && t.parcelas > 1 ? (
                      <span className="font-medium text-foreground/80">
                        • {t.parcelas}x {brl(t.valorParcela || (t.valor / t.parcelas))}
                      </span>
                    ) : null}
                    {t.taxaCartaoPercentual ? (
                      <span className="text-[10px] text-muted-foreground">
                        (Taxa: {t.taxaCartaoPercentual}%)
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    variant={ehTransacaoPaga(t) ? 'default' : t?.status === 'vencido' ? 'destructive' : 'secondary'}
                    className="text-[10px] capitalize font-medium"
                  >
                    {t?.status || 'pendente'}
                  </Badge>
                  {(() => {
                    const detCartao = getDetalhesCartao(t);
                    if (detCartao) {
                      return (
                        <div className="flex items-center gap-1.5 text-right">
                          <span className="text-xs text-muted-foreground line-through">
                            {brl(detCartao.valorBruto)}
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                            Líq: {brl(detCartao.valorLiquido)}
                          </span>
                        </div>
                      );
                    }
                    return <span className="text-sm sm:text-base font-bold">{brl(t?.valor || 0)}</span>;
                  })()}

                  {t?.status !== 'pago' && t?.tipo === 'receita' && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setTransacaoParaReceber(t);
                        setShowModalReceber(true);
                      }}
                      className="h-7 px-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1"
                      title="Confirmar recebimento em PIX e lançar no caixa"
                    >
                      <QrCode className="h-3 w-3" />
                      Baixa PIX
                    </Button>
                  )}

                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => { setEditingTransacao(t); setShowTransactionForm(true); }}
                    title="Editar lançamento"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={async () => {
                      const autorizado = await requireMasterPassword('O lançamento será movido para a lixeira por 30 dias.');
                      if (!autorizado) return;
                      try {
                        await deleteTransacao(t.id);
                        toast.success('Lançamento excluído');
                      } catch {
                        toast.error('Erro ao excluir lançamento');
                      }
                    }}
                    title="Excluir lançamento"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <FinanceiroComprovantes patient={patient} />

      {showTransactionForm && (
        <TransactionForm
          isOpen={showTransactionForm}
          onClose={() => { setShowTransactionForm(false); setEditingTransacao(null); }}
          onSave={() => { setShowTransactionForm(false); setEditingTransacao(null); }}
          transacao={editingTransacao}
          pacienteId={patient?.id}
        />
      )}

      <ModalReceberPagamento
        isOpen={showModalReceber}
        onClose={() => {
          setShowModalReceber(false);
          setTransacaoParaReceber(null);
        }}
        transacaoPendente={transacaoParaReceber}
        pacientePredefinidoId={patient?.id}
      />
      <ModalExportarNotaFiscalPaciente
        open={modalNotaFiscalOpen}
        onOpenChange={setModalNotaFiscalOpen}
        dados={dadosNF}
        configuracoes={configuracoes}
      />
      <EditProcedimentoValorModal isOpen={!!itemToEdit} onClose={() => setItemToEdit(null)} item={itemToEdit} />
    </div>
  );
};

export default PatientFinancial;
