import { hojeIsoMaceio } from '@/utils/dateMaceio';
import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  FileText,
  Plus,
  ChevronDown,
  ChevronUp,
  Receipt,
  QrCode,
  CheckCircle2,
  Clock,
  Eye,
  Trash2,
  CheckSquare,
  Square,
  AlertCircle,
  Handshake,
  Pencil,
  AlertTriangle,
  Filter,
  History,
  Sparkles,
  Calendar,
  MessageCircle,
  Target,
  Send,
  ExternalLink,
  User,
  TrendingUp,
  Search,
  MoreHorizontal,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import ModalApresentarOrcamento from '@/components/orcamentos/ModalApresentarOrcamento';
import { useOrcamentos, Orcamento } from '@/hooks/useOrcamentos';
import { useDentalSystem } from '@/context/DentalSystemContext';
import { useConfiguracoes } from '@/hooks/useConfiguracoes';
import { useConfiguracoesContrato } from '@/hooks/useConfiguracoesContrato';
import { gerarPayloadPix } from '@/utils/pixPayload';
import { construirUrlPublicaOrcamento } from '@/utils/orcamentoEngine';
import { parseCondicoesPagamento, gerarTextoWhatsAppCondicoes, obterTextoCondicaoParaContrato } from '@/utils/orcamentoCondicoes';
import { openWhatsApp } from '@/lib/whatsapp';
import { calcularSaldoOrcamento } from '@/utils/orcamentoSaldo';
import { isDataNoMesString, ehTransacaoPaga } from '@/utils/financeiroCalculos';
import { analisarOrcamentoNoMes } from '@/utils/orcamentoParcelasPrevisao';
import { formatMoney } from '@/utils/exportCsv';
import { ModalReceberPagamento } from './ModalReceberPagamento';
import { ModalExcluirRegistroFinanceiro } from './ModalExcluirRegistroFinanceiro';
import { ModalExclusaoLoteFinanceiro } from './ModalExclusaoLoteFinanceiro';
import { ModalConciliarOrcamento } from './ModalConciliarOrcamento';
import { ModalEditarRegistroFinanceiro } from './ModalEditarRegistroFinanceiro';
import { isRegistroFicticioTeste } from '@/utils/financeiroExclusao';
import { Transacao } from '@/types/shared';
import { toast } from 'sonner';
import { MobileBottomSheet, type MobileSheetAction } from '@/components/mobile/MobileDesignSystem';
import { planejarSincronizacaoFinanceiraIdempotente } from '@/utils/sincronizacaoFinanceira';
import { carregarConfiguracoesMaquinasSync } from '@/hooks/useMaquinasCartao';

interface Props {
  selectedMonth?: string;
  onLancarPagamento?: (prefill: any) => void;
  initialVisao?: 'aprovados' | 'aguardando';
}

export const OrcamentosAbertos = ({ selectedMonth, onLancarPagamento, initialVisao = 'aprovados' }: Props) => {
  const { orcamentos, loading, reload: reloadOrcamentos, updateStatus } = useOrcamentos();
  const { transacoes, pacientes, reloadTransacoes, addTransacao } = useDentalSystem();
  const { configuracoes } = useConfiguracoes();
  const { configContrato } = useConfiguracoesContrato();
  const navigate = useNavigate();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [apresentarOrcamento, setApresentarOrcamento] = useState<any | null>(null);

  // Modo de visualização principal: Contratos Aprovados vs Orçamentos em Aberto (Esperando Aprovação & Previsibilidade)
  const [visaoModo, setVisaoModo] = useState<'aprovados' | 'aguardando'>(initialVisao);

  // Filtros específicos para orçamentos aguardando aprovação
  const [buscaAguardando, setBuscaAguardando] = useState('');
  const [filtroStatusAguardando, setFiltroStatusAguardando] = useState<'todos' | 'enviados' | 'rascunhos'>('todos');

  const chavePix = configContrato?.chavePix || configuracoes?.telefone || configuracoes?.cnpj || '';
  const tipoChave = configContrato?.tipoChavePix;
  const nomeClinica = configContrato?.favorecidoPix || configuracoes?.nomeClinica || 'Clínica Odontológica';
  const cidade = (configuracoes?.cidade && !configuracoes.cidade.toUpperCase().includes('SAO PAULO')) ? configuracoes.cidade : 'MACEIO';

  const cobrarWhatsApp = (dados: { pacienteId?: string; valor: number; descricao: string; vencimento?: string }) => {
    const paciente = pacientes.find((p) => p.id === dados.pacienteId);
    if (!paciente?.telefone) {
      toast.error('Paciente não possui número de WhatsApp cadastrado.');
      return;
    }
    const primeiroNome = paciente.nome ? paciente.nome.trim().split(' ')[0] : 'Cliente';
    const vencimentoStr = dados.vencimento ? new Date(dados.vencimento).toLocaleDateString('pt-BR') : '';

    const payloadPix = chavePix
      ? gerarPayloadPix({
          chave: chavePix,
          tipoChave,
          nomeFavorecido: nomeClinica,
          cidade,
          valor: dados.valor,
          descricao: dados.descricao.slice(0, 30),
        })
      : '';

    const linhas = [
      `Olá, ${primeiroNome}! Tudo bem? Esperamos que sim.`,
      '',
      `Passando da equipe da *${nomeClinica}* para lembrar da parcela do seu tratamento:`,
      `📋 *Referente:* ${dados.descricao}`,
      vencimentoStr ? `📅 *Vencimento:* ${vencimentoStr}` : null,
      `💰 *Valor:* ${formatMoney(dados.valor)}`,
      chavePix ? `🔑 *Chave PIX:* ${chavePix}` : null,
      '',
      payloadPix
        ? `💎 *PIX Copia e Cola (com valor exato):*\n\`\`\`${payloadPix}\`\`\`\n\n📲 *Como pagar:*\nCopie o código acima, abra o app do seu banco e escolha *Pix Copia e Cola*.`
        : null,
      '',
      'Caso já tenha efetuado o pagamento, por favor nos envie o comprovante. Qualquer dúvida, estamos à disposição!',
    ]
      .filter(Boolean)
      .join('\n');

    if (openWhatsApp(paciente.telefone, linhas)) {
      toast.success(`Mensagem de cobrança com PIX aberta no WhatsApp para ${primeiroNome}!`);
    } else {
      toast.error('Não foi possível abrir o WhatsApp. Verifique o número de telefone.');
    }
  };

  const enviarFollowUpWhatsApp = (orc: Orcamento) => {
    const paciente = pacientes.find((p) => p.id === orc.pacienteId);
    const telefone = paciente?.telefone;
    if (!telefone) {
      toast.error('Paciente não possui número de WhatsApp cadastrado.');
      return;
    }
    const primeiroNome = (paciente?.nome || orc.pacienteNome || 'Cliente').trim().split(' ')[0];
    const valorNum = Number(orc.total || 0);
    const tituloPlano = orc.titulo || 'Plano de Tratamento';
    const linkProposta =
      orc.tokenAssinatura && (orc.identificador || orc.id)
        ? construirUrlPublicaOrcamento({
            pacienteNome: paciente?.nome || orc.pacienteNome || 'paciente',
            identificador: orc.identificador || `ORC-${orc.id.slice(0, 8).toUpperCase()}`,
            token: orc.tokenAssinatura,
          })
        : null;

    const condicoesParsed = parseCondicoesPagamento(orc.formasPagamento, valorNum);
    const textoCondicoes =
      condicoesParsed.length > 0
        ? gerarTextoWhatsAppCondicoes(condicoesParsed, valorNum)
        : orc.formasPagamento
          ? `💳 *Condições Previstas:* ${obterTextoCondicaoParaContrato(orc.formasPagamento)}`
          : null;

    const linhas = [
      `Olá, ${primeiroNome}! Tudo bem? Esperamos que sim.`,
      '',
      `Passando da equipe da *${nomeClinica}* para saber se você conseguiu analisar a proposta do seu tratamento:`,
      `📋 *Plano:* ${tituloPlano}`,
      !orc.ocultarValorTotal ? `💰 *Valor Total da Proposta:* ${formatMoney(valorNum)}` : null,
      !orc.ocultarValorTotal ? textoCondicoes : null,
      '',
      linkProposta
        ? `🔗 *Você pode revisar a proposta completa e aprovar online pelo link:*\n${linkProposta}\n`
        : null,
      'Ficou com alguma dúvida sobre os procedimentos ou formas de parcelamento? Estamos à disposição para agendarmos o seu início!',
    ]
      .filter(Boolean)
      .join('\n');

    if (openWhatsApp(telefone, linhas)) {
      toast.success(`Mensagem de acompanhamento comercial aberta no WhatsApp para ${primeiroNome}!`);
    } else {
      toast.error('Não foi possível abrir o WhatsApp. Verifique o número de telefone.');
    }
  };

  const handleAprovarContrato = async (orc: Orcamento) => {
    try {
      await updateStatus(orc.id, 'aprovado');
      toast.success(`Contrato de ${formatMoney(Number(orc.total || 0))} aprovado com sucesso!`, {
        description: `O plano de ${orc.pacienteNome || 'Paciente'} foi fechado e integrado ao financeiro.`,
      });
      reloadOrcamentos();
      reloadTransacoes();
    } catch (err) {
      console.error('Erro ao aprovar orçamento:', err);
      toast.error('Não foi possível aprovar o orçamento.');
    }
  };

  // Filtro de exibição mensal vs geral
  const [filtroAba, setFiltroAba] = useState<'ativos_mes' | 'em_aberto' | 'todos'>('ativos_mes');

  // Estado para Modal de Recebimento
  const [modalReceberOpen, setModalReceberOpen] = useState(false);
  const [transacaoSelecionada, setTransacaoSelecionada] = useState<Transacao | null>(null);
  const [dadosRecebimentoAvulso, setDadosRecebimentoAvulso] = useState<{
    orcamentoId?: string;
    pacienteId?: string;
    valor?: number;
    descricao?: string;
  } | null>(null);

  // Estados para Exclusão e Gerenciamento Seguro
  const [orcamentoParaExcluir, setOrcamentoParaExcluir] = useState<Orcamento | null>(null);
  const [modalExcluirIndividualOpen, setModalExcluirIndividualOpen] = useState(false);
  const [selecionadosIds, setSelecionadosIds] = useState<Set<string>>(new Set());
  const [modalLoteOpen, setModalLoteOpen] = useState(false);

  // Estados para Conciliação e Edição
  const [orcamentoParaConciliar, setOrcamentoParaConciliar] = useState<Orcamento | null>(null);
  const [modalConciliarOpen, setModalConciliarOpen] = useState(false);
  const [orcamentoParaEditar, setOrcamentoParaEditar] = useState<Orcamento | null>(null);
  const [modalEditarOpen, setModalEditarOpen] = useState(false);

  // V4.4.0: Menu secundário MobileBottomSheet, modo lote compacto e geração explícita de obrigações
  const [menuAcoesItem, setMenuAcoesItem] = useState<{
    orcamento: Orcamento;
    saldo: { total: number; pago: number; saldo: number; percentual: number };
    isQuitado: boolean;
    isOrfao: boolean;
    transacoesVinculadas: Transacao[];
  } | null>(null);
  const [mostrarAcoesLote, setMostrarAcoesLote] = useState(false);
  const [gerandoLancamentosId, setGerandoLancamentosId] = useState<string | null>(null);

  const handleGerarLancamentosOrcamento = async (orc: Orcamento, saldoRestante: number) => {
    try {
      setGerandoLancamentosId(orc.id);
      const configMaquinas = carregarConfiguracoesMaquinasSync(null);
      const opPadrao =
        configMaquinas.operadoras.find((o) => o.id === configMaquinas.operadoraPadraoId) ||
        configMaquinas.operadoras[0];

      const pacienteRef = pacientes.find((p) => p.id === orc.pacienteId);
      const propostaAprovada =
        (orc as any)?.condicaoEscolhida?.propostaV3 ||
        (orc as any)?.condicao_escolhida?.propostaV3 ||
        null;

      const planoSync = planejarSincronizacaoFinanceiraIdempotente({
        orcamento: {
          ...orc,
          status: 'aprovado',
          pacienteNome: pacienteRef?.nome || orc.pacienteNome,
        },
        propostaAprovada,
        transacoesExistentes: transacoes || [],
        contratoId: (orc as any).contratoId || null,
        operadoras: configMaquinas.operadoras,
        operadoraPadrao: opPadrao,
      });

      if (planoSync.inserir.length > 0) {
        for (const ins of planoSync.inserir) {
          await addTransacao(ins.payloadTransacao);
        }
        toast.success(`${planoSync.inserir.length} lançamento(s) gerado(s) com segurança!`, {
          description: 'Agora você pode acompanhar e dar baixa em cada parcela vinculada.',
        });
      } else if (saldoRestante > 0.009) {
        const hojeIso = hojeIsoMaceio();
        await addTransacao({
          tipo: 'receita',
          categoria: 'Tratamento Odontológico',
          descricao: `Saldo a receber - ${orc.titulo || 'Tratamento'}`,
          valor: Number(saldoRestante.toFixed(2)),
          data: new Date(`${hojeIso}T12:00:00`),
          vencimento: new Date(`${hojeIso}T12:00:00`),
          status: 'pendente',
          metodoPagamento: 'pix',
          pacienteId: orc.pacienteId || undefined,
          pacienteNome: pacienteRef?.nome || orc.pacienteNome || undefined,
          orcamentoId: orc.id,
          observacoes: 'Obrigação gerada explicitamente a partir de orçamento aprovado sem parcelas vinculadas.',
        } as any);
        toast.success('Lançamento pendente gerado para o saldo restante!');
      } else {
        toast.info('Este orçamento já não possui saldo pendente para gerar lançamentos.');
      }

      await Promise.all([reloadTransacoes(), reloadOrcamentos()]);
    } catch (err: any) {
      console.error('Erro ao gerar lançamentos do orçamento:', err);
      toast.error('Não foi possível gerar os lançamentos financeiros.', {
        description: err?.message || 'Tente novamente.',
      });
    } finally {
      setGerandoLancamentosId(null);
    }
  };

  // Nome formatado do mês selecionado
  const mesFormatado = useMemo(() => {
    try {
      if (!selectedMonth) return '';
      const [ano, mes] = selectedMonth.split('-');
      if (!ano || !mes) return selectedMonth;
      const data = new Date(Number(ano), Number(mes) - 1, 1);
      const str = data.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
      return str.charAt(0).toUpperCase() + str.slice(1);
    } catch {
      return selectedMonth || '';
    }
  }, [selectedMonth]);

  // Ano e Mês selecionados (0-indexed)
  const [anoAtual, mes0Atual] = useMemo(() => {
    if (!selectedMonth) {
      const d = new Date();
      return [d.getFullYear(), d.getMonth()];
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    return [y, (m || 1) - 1];
  }, [selectedMonth]);

  // Processa todos os orçamentos aprovados enriquecidos com saldo, histórico de pagamentos e quitação
  const todosAprovados = useMemo(() => {
    return (orcamentos || [])
      .filter((o) => {
        if (!o || o.status?.toLowerCase() !== 'aprovado') return false;
        const snap = (o as any).assinatura_paciente || (o as any).assinaturaPaciente || {};
        if (
          o.statusFinanceiro === 'cancelado' ||
          o.statusFinanceiro === 'arquivado' ||
          snap.statusFinanceiro === 'cancelado' ||
          snap.statusFinanceiro === 'arquivado'
        ) {
          return false;
        }
        return true;
      })
      .map((o) => {
        const analise = analisarOrcamentoNoMes(o, transacoes as any[], orcamentos as any[], anoAtual, mes0Atual);
        const transacoesVinculadas = (transacoes || []).filter(
          (t) => t.orcamentoId === o.id || (t as any).orcamento_id === o.id
        );

        return {
          orcamento: o,
          saldo: analise.saldoGeral,
          transacoesVinculadas,
          isQuitado: analise.isQuitadoGlobal,
          quitadoNoMesSelecionado: analise.quitadoNoMes,
          quitadoEmOutroMes: analise.quitadoEmOutroMes,
          pertenceAoMes: analise.pertenceAoMes,
          isPacienteOutroMes: analise.isPacienteOutroMes,
          isFechadoNesteMes: analise.isFechadoNesteMes,
          mesFechamento: analise.mesFechamento,
          mesQuitacao: analise.mesQuitacao,
          parcelaDoMes: analise.parcelaDoMes,
          proximasParcelas: analise.proximasParcelas,
        };
      })
      .sort((a, b) => b.saldo.saldo - a.saldo.saldo);
  }, [orcamentos, transacoes, anoAtual, mes0Atual]);

  // Contagens para os botões de filtro
  const qtdEmAberto = useMemo(() => todosAprovados.filter((a) => !a.isQuitado).length, [todosAprovados]);
  const qtdAtivosMes = useMemo(
    () => (selectedMonth ? todosAprovados.filter((a) => a.pertenceAoMes).length : todosAprovados.length),
    [todosAprovados, selectedMonth]
  );
  const qtdOcultosOutrosMeses = useMemo(
    () => (selectedMonth ? todosAprovados.filter((a) => a.quitadoEmOutroMes).length : 0),
    [todosAprovados, selectedMonth]
  );

  // Lista efetiva de exibição conforme a aba selecionada
  const aprovados = useMemo(() => {
    if (filtroAba === 'em_aberto') {
      return todosAprovados.filter((a) => !a.isQuitado);
    }
    if (filtroAba === 'ativos_mes' && selectedMonth) {
      return todosAprovados.filter((a) => a.pertenceAoMes);
    }
    return todosAprovados;
  }, [todosAprovados, filtroAba, selectedMonth]);

  const totalVendasAprovadas = aprovados.reduce((s, a) => s + Number(a.orcamento.total || 0), 0);
  const emAberto = aprovados.filter((a) => a.saldo.saldo > 0.009);
  const totalAberto = emAberto.reduce((s, a) => s + a.saldo.saldo, 0);
  const totalRecebido = aprovados.reduce((s, a) => s + a.saldo.pago, 0);

  // Itens selecionados para lote
  const itensSelecionados = aprovados
    .filter((a) => selecionadosIds.has(a.orcamento.id))
    .map((a) => a.orcamento);

  const totalValorSelecionados = itensSelecionados.reduce((s, o) => s + Number(o.total || 0), 0);

  const toggleSelecionado = (id: string) => {
    setSelecionadosIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelecionarTodos = () => {
    if (selecionadosIds.size === aprovados.length) {
      setSelecionadosIds(new Set());
    } else {
      setSelecionadosIds(new Set(aprovados.map((a) => a.orcamento.id)));
    }
  };

  const selecionarApenasFicticios = () => {
    const idsFicticios = aprovados
      .filter((a) => isRegistroFicticioTeste(a.orcamento))
      .map((a) => a.orcamento.id);
    setSelecionadosIds(new Set(idsFicticios));
  };

  // Todos os orçamentos que estão em aberto esperando aprovação
  const orcamentosAguardando = useMemo(() => {
    return (orcamentos || [])
      .filter((o) => {
        if (!o) return false;
        const st = String(o.status || '').toLowerCase().trim();
        return st !== 'aprovado' && st !== 'recusado' && st !== 'cancelado';
      })
      .sort((a, b) => Number(b.total || 0) - Number(a.total || 0)); // Maiores propostas no topo
  }, [orcamentos]);

  // Indicadores de Previsibilidade de Novos Contratos (Pipeline Comercial)
  const totalPrevisaoAguardando = useMemo(() => {
    return orcamentosAguardando.reduce((s, o) => s + Number(o.total || 0), 0);
  }, [orcamentosAguardando]);

  const orcamentosEnviados = useMemo(() => {
    return orcamentosAguardando.filter(
      (o) => o.status === 'enviado' || o.status === 'aguardando_aprovacao' || o.status === 'nova_proposta_enviada'
    );
  }, [orcamentosAguardando]);

  const totalEnviados = useMemo(() => {
    return orcamentosEnviados.reduce((s, o) => s + Number(o.total || 0), 0);
  }, [orcamentosEnviados]);

  const orcamentosRascunhos = useMemo(() => {
    return orcamentosAguardando.filter(
      (o) => o.status === 'rascunho' || o.status === 'em_revisao' || o.status === 'ajuste_solicitado'
    );
  }, [orcamentosAguardando]);

  const totalRascunhos = useMemo(() => {
    return orcamentosRascunhos.reduce((s, o) => s + Number(o.total || 0), 0);
  }, [orcamentosRascunhos]);

  const ticketMedioAguardando = useMemo(() => {
    return orcamentosAguardando.length > 0 ? totalPrevisaoAguardando / orcamentosAguardando.length : 0;
  }, [totalPrevisaoAguardando, orcamentosAguardando.length]);

  // Projeção ponderada realista: 70% de conversão para propostas já enviadas e 40% para rascunhos em negociação
  const previsaoPonderada = useMemo(() => {
    return (totalEnviados * 0.7) + (totalRascunhos * 0.4);
  }, [totalEnviados, totalRascunhos]);

  // Lista filtrada para exibição na aba de aguardando
  const listaAguardandoFiltrada = useMemo(() => {
    let base = orcamentosAguardando;
    if (filtroStatusAguardando === 'enviados') {
      base = orcamentosEnviados;
    } else if (filtroStatusAguardando === 'rascunhos') {
      base = orcamentosRascunhos;
    }

    if (!buscaAguardando.trim()) return base;
    const termo = buscaAguardando.toLowerCase().trim();

    return base.filter((o) => {
      const nomeP = String(o.pacienteNome || '').toLowerCase();
      const titulo = String(o.titulo || '').toLowerCase();
      const cod = String(o.id || '').toLowerCase();
      return nomeP.includes(termo) || titulo.includes(termo) || cod.includes(termo);
    });
  }, [orcamentosAguardando, filtroStatusAguardando, orcamentosEnviados, orcamentosRascunhos, buscaAguardando]);

  if (loading && aprovados.length === 0 && orcamentosAguardando.length === 0) return null;

  return (
    <>
      {/* Seletor Principal de Visão: Contratos Aprovados vs Esperando Aprovação (Pipeline) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
        <div className="grid grid-cols-2 sm:inline-flex p-1 rounded-xl bg-muted/60 border border-border/50 text-xs font-semibold shadow-xs w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setVisaoModo('aprovados')}
            className={`min-h-[40px] sm:min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-all min-w-0 ${
              visaoModo === 'aprovados'
                ? 'bg-background text-foreground shadow-xs font-bold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">Aprovados</span>
            <Badge variant="secondary" className="text-[10px] py-0 px-1.5 h-4 font-bold shrink-0">
              {todosAprovados.length}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setVisaoModo('aguardando')}
            className={`min-h-[40px] sm:min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-all min-w-0 ${
              visaoModo === 'aguardando'
                ? 'bg-indigo-600 text-white shadow-xs font-bold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Target className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Aguardando</span>
            <Badge className={`text-[10px] py-0 px-1.5 h-4 font-bold shrink-0 ${
              visaoModo === 'aguardando' ? 'bg-indigo-500/30 text-white border-indigo-300/40' : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
            }`}>
              {orcamentosAguardando.length}
            </Badge>
          </button>
        </div>

        <div className="text-xs text-muted-foreground hidden sm:block">
          {visaoModo === 'aprovados' ? (
            <span>{qtdAtivosMes} contrato(s) ativo(s) neste mês</span>
          ) : (
            <span className="font-semibold text-indigo-700 dark:text-indigo-300">
              Pipeline Comercial: {formatMoney(totalPrevisaoAguardando)} em potencial a fechar
            </span>
          )}
        </div>
      </div>

      {visaoModo === 'aguardando' ? (
        <Card className="border shadow-sm">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  <Target className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-base sm:text-lg font-bold text-foreground">
                      Orçamentos em Aberto • Previsibilidade de Fechamento
                    </CardTitle>
                    <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30 text-xs font-bold">
                      {orcamentosAguardando.length} propostas • {formatMoney(totalPrevisaoAguardando)} a fechar
                    </Badge>
                  </div>
                  <CardDescription className="text-xs text-muted-foreground mt-0.5">
                    Acompanhe propostas enviadas e em negociação para prever faturamento e acelerar o fechamento de novos contratos.
                  </CardDescription>
                </div>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar paciente ou tratamento em negociação..."
                  value={buscaAguardando}
                  onChange={(e) => setBuscaAguardando(e.target.value)}
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </div>

            {/* 4 Cards de Previsibilidade e Pipeline */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3">
              <div className="p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5">
                <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider block">
                  Potencial Total a Fechar
                </span>
                <span className="text-lg font-black text-indigo-700 dark:text-indigo-300 block mt-0.5">
                  {formatMoney(totalPrevisaoAguardando)}
                </span>
                <span className="text-[10px] text-muted-foreground block mt-0.5">
                  {orcamentosAguardando.length} contrato(s) no pipeline
                </span>
              </div>

              <div className="p-3 rounded-xl border border-sky-500/30 bg-sky-500/5">
                <span className="text-[10px] font-bold text-sky-700 dark:text-sky-300 uppercase tracking-wider block">
                  Aguardando Paciente
                </span>
                <span className="text-lg font-black text-sky-700 dark:text-sky-300 block mt-0.5">
                  {formatMoney(totalEnviados)}
                </span>
                <span className="text-[10px] text-muted-foreground block mt-0.5">
                  {orcamentosEnviados.length} proposta(s) apresentada(s)
                </span>
              </div>

              <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5">
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider block">
                  Em Elaboração / Rascunhos
                </span>
                <span className="text-lg font-black text-amber-700 dark:text-amber-300 block mt-0.5">
                  {formatMoney(totalRascunhos)}
                </span>
                <span className="text-[10px] text-muted-foreground block mt-0.5">
                  {orcamentosRascunhos.length} plano(s) em estudo
                </span>
              </div>

              <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5">
                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider block">
                  Expectativa Ponderada
                </span>
                <span className="text-lg font-black text-emerald-700 dark:text-emerald-300 block mt-0.5">
                  {formatMoney(previsaoPonderada)}
                </span>
                <span className="text-[10px] text-muted-foreground block mt-0.5">
                  Projeção realista (70% env / 40% rasc)
                </span>
              </div>
            </div>

            {/* Filtros Rápidos de Status */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/40 mt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant={filtroStatusAguardando === 'todos' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroStatusAguardando('todos')}
                  className="h-7 text-xs font-semibold px-2.5"
                >
                  Todos ({orcamentosAguardando.length})
                </Button>
                <Button
                  type="button"
                  variant={filtroStatusAguardando === 'enviados' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroStatusAguardando('enviados')}
                  className="h-7 text-xs font-semibold px-2.5 gap-1.5"
                >
                  <Send className="h-3 w-3 text-sky-500" />
                  Aguardando Paciente ({orcamentosEnviados.length})
                </Button>
                <Button
                  type="button"
                  variant={filtroStatusAguardando === 'rascunhos' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroStatusAguardando('rascunhos')}
                  className="h-7 text-xs font-semibold px-2.5 gap-1.5"
                >
                  <FileText className="h-3 w-3 text-amber-500" />
                  Em Elaboração ({orcamentosRascunhos.length})
                </Button>
              </div>

              <span className="text-xs text-muted-foreground">
                Ticket Médio: <strong className="text-foreground">{formatMoney(ticketMedioAguardando)}</strong>
              </span>
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-5 space-y-3">
            {listaAguardandoFiltrada.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <CheckCircle2 className="h-10 w-10 text-muted-foreground/40 mx-auto" />
                <h4 className="font-bold text-foreground text-sm">Nenhum orçamento encontrado</h4>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  {buscaAguardando
                    ? 'Nenhum resultado corresponde à busca informada.'
                    : 'Não há orçamentos em aberto nesta categoria.'}
                </p>
              </div>
            ) : (
              listaAguardandoFiltrada.map((orc) => {
                const paciente = pacientes.find((p) => p.id === orc.pacienteId);
                const valorNum = Number(orc.total || 0);
                const dataCriacaoStr = orc.criadoEm ? new Date(orc.criadoEm).toLocaleDateString('pt-BR') : '-';
                const validadeStr = orc.validade ? new Date(orc.validade).toLocaleDateString('pt-BR') : null;
                const isEnviado = orc.status === 'enviado' || orc.status === 'aguardando_aprovacao' || orc.status === 'nova_proposta_enviada';
                const isRascunho = orc.status === 'rascunho' || orc.status === 'em_revisao';
                const itensCount = Array.isArray(orc.itens) ? orc.itens.length : 0;

                const condicoesTextoRaw =
                  orc.formasPagamento ||
                  (orc as any).formas_pagamento ||
                  (orc as any).condicaoEscolhida?.descricao ||
                  (orc as any).condicaoEscolhida?.nome ||
                  (orc.observacoes ? orc.observacoes.slice(0, 60) + '...' : null);
                const condicoesTexto = condicoesTextoRaw
                  ? obterTextoCondicaoParaContrato(condicoesTextoRaw)
                  : null;

                return (
                  <div
                    key={orc.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border/80 bg-card hover:bg-muted/30 transition-all shadow-xs"
                  >
                    <div className="min-w-0 space-y-1.5 flex-1 pr-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-foreground flex items-center gap-1.5">
                          <User className="h-4 w-4 text-primary shrink-0" />
                          {paciente?.nome || orc.pacienteNome || 'Paciente não identificado'}
                        </span>

                        <Badge variant="outline" className="text-[10px] font-mono bg-muted/60">
                          {orc.id.slice(0, 8).toUpperCase()}
                        </Badge>

                        {isEnviado ? (
                          <Badge className="bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[10px] font-semibold gap-1">
                            <Send className="h-3 w-3" /> Aguardando Paciente
                          </Badge>
                        ) : isRascunho ? (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-semibold gap-1">
                            <FileText className="h-3 w-3" /> Em Elaboração
                          </Badge>
                        ) : (
                          <Badge className="bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 text-[10px] font-semibold gap-1">
                            <Clock className="h-3 w-3" /> {orc.status}
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-semibold text-foreground">{orc.titulo}</span>
                        {itensCount > 0 && <span>• {itensCount} procedimento(s)</span>}
                        <span>• Criado em: {dataCriacaoStr}</span>
                        {validadeStr && (
                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                            • Válido até: {validadeStr}
                          </span>
                        )}
                      </div>

                      {condicoesTexto && (
                        <p className="text-[11px] text-muted-foreground max-w-xl truncate" title={condicoesTexto}>
                          💳 <strong className="text-foreground">Condição prevista:</strong> {condicoesTexto}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-0 border-border/50">
                      <div className="text-left sm:text-right mr-1">
                        <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider block">
                          Previsão Total
                        </span>
                        <span className="text-lg font-black text-indigo-600 dark:text-indigo-400">
                          {formatMoney(valorNum)}
                        </span>
                      </div>

                      {/* Botão Follow-up WhatsApp */}
                      <Button
                        size="sm"
                        onClick={() => enviarFollowUpWhatsApp(orc)}
                        className="h-8 px-2.5 text-xs font-semibold gap-1.5 bg-[#25D366] hover:bg-[#20ba5a] text-white shadow-xs"
                        title="Enviar mensagem de acompanhamento comercial pelo WhatsApp para fechar"
                      >
                        <MessageCircle className="h-3.5 w-3.5 fill-white" />
                        <span>Follow-up WhatsApp</span>
                      </Button>

                      {/* Botão Apresentar Proposta */}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setApresentarOrcamento(orc)}
                        className="h-8 px-2.5 text-xs font-semibold gap-1 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                        title="Apresentar proposta completa para o paciente ou imprimir"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Apresentar</span>
                      </Button>

                      {/* Botão Aprovar e Fechar Contrato */}
                      <Button
                        size="sm"
                        onClick={() => handleAprovarContrato(orc)}
                        className="h-8 px-2.5 text-xs font-semibold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                        title="Aprovar orçamento e formalizar contrato fechado no financeiro"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Aprovar Contrato</span>
                      </Button>

                      {/* Botão Prontuário */}
                      {paciente?.id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate(`/pacientes/${paciente.id}?tab=orcamentos`)}
                          className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                          title="Acessar prontuário e ficha do paciente"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden">
        <CardHeader className="p-3.5 sm:p-5 pb-3 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-sm sm:text-base font-bold text-foreground">
                <FileText className="h-4 w-4 text-primary shrink-0" />
                <span className="truncate">Orçamentos Aprovados</span>
              </CardTitle>
              <CardDescription className="text-[11px] sm:text-xs mt-0.5">
                Carteira de contratos aprovados e parcelas vinculadas.
              </CardDescription>
            </div>

            {/* Resumo compacto em 3 colunas (sem sobreposição ou quebra feia) */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3 text-left sm:text-right">
              <div className="rounded-lg bg-muted/40 px-2 py-1.5 sm:bg-transparent sm:p-0">
                <span className="text-[10px] text-muted-foreground block leading-tight">Contratado</span>
                <strong className="text-xs sm:text-sm text-foreground font-bold tabular-nums">{formatMoney(totalVendasAprovadas)}</strong>
              </div>
              <div className="rounded-lg bg-emerald-500/5 px-2 py-1.5 sm:bg-transparent sm:p-0">
                <span className="text-[10px] text-muted-foreground block leading-tight">Recebido</span>
                <strong className="text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">{formatMoney(totalRecebido)}</strong>
              </div>
              <div className="rounded-lg bg-amber-500/5 px-2 py-1.5 sm:bg-transparent sm:p-0">
                <span className="text-[10px] text-muted-foreground block leading-tight">Saldo</span>
                <strong className="text-xs sm:text-sm text-amber-600 dark:text-amber-400 font-bold tabular-nums">{formatMoney(totalAberto)}</strong>
              </div>
            </div>
          </div>

          {/* Seletor compacto de filtro + botão discreto de seleção em lote */}
          <div className="flex items-center gap-2 pt-2 border-t border-border/40">
            <div className="flex-1 min-w-0 flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0 hidden sm:block" />
              <select
                data-testid="select-filtro-orcamentos-aprovados"
                aria-label="Filtrar orçamentos aprovados"
                value={filtroAba}
                onChange={(e) => setFiltroAba(e.target.value as 'ativos_mes' | 'em_aberto' | 'todos')}
                className="h-10 sm:h-8 w-full sm:w-auto sm:min-w-[240px] rounded-lg border border-input bg-background px-2.5 text-xs font-semibold text-foreground"
              >
                <option value="ativos_mes">
                  Ativos {mesFormatado ? `em ${mesFormatado}` : 'no mês'} ({qtdAtivosMes})
                </option>
                <option value="em_aberto">
                  Com saldo a receber ({qtdEmAberto})
                </option>
                <option value="todos">
                  Histórico completo ({todosAprovados.length})
                </option>
              </select>
            </div>

            {aprovados.length > 0 && (
              <Button
                type="button"
                variant={mostrarAcoesLote || selecionadosIds.size > 0 ? 'secondary' : 'outline'}
                size="sm"
                data-testid="btn-toggle-lote-orcamentos"
                onClick={() => setMostrarAcoesLote((v) => !v)}
                className="h-10 sm:h-8 px-2.5 text-xs font-semibold gap-1.5 shrink-0"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                <span className="hidden xs:inline">Lote</span>
                {selecionadosIds.size > 0 && (
                  <Badge variant="default" className="h-4 px-1.5 text-[10px]">
                    {selecionadosIds.size}
                  </Badge>
                )}
              </Button>
            )}
          </div>

          {/* Banner compacto quando há quitados ocultos */}
          {filtroAba === 'ativos_mes' && qtdOcultosOutrosMeses > 0 && (
            <div className="px-2.5 py-2 rounded-lg border border-border/60 bg-muted/40 text-[11px] flex items-center justify-between gap-2">
              <span className="text-muted-foreground truncate">
                <strong className="text-foreground">{qtdOcultosOutrosMeses}</strong> quitado(s) em outros meses ocultos.
              </span>
              <button
                type="button"
                onClick={() => setFiltroAba('todos')}
                className="text-primary font-semibold whitespace-nowrap hover:underline"
              >
                Ver todos
              </button>
            </div>
          )}

          {/* Barra compacta de ações em lote (somente quando ativada ou com itens selecionados) */}
          {aprovados.length > 0 && (mostrarAcoesLote || selecionadosIds.size > 0) && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/40">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleSelecionarTodos}
                  className="h-8 text-xs gap-1 font-medium px-2.5"
                >
                  {selecionadosIds.size === aprovados.length ? (
                    <>
                      <CheckSquare className="h-3.5 w-3.5 text-primary" />
                      Desmarcar
                    </>
                  ) : (
                    <>
                      <Square className="h-3.5 w-3.5 text-muted-foreground" />
                      Todos ({aprovados.length})
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={selecionarApenasFicticios}
                  className="h-8 text-xs gap-1 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800 px-2.5"
                >
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                  Testes
                </Button>
              </div>

              {selecionadosIds.size > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => setModalLoteOpen(true)}
                  className="h-8 text-xs gap-1.5 font-semibold"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Excluir ({selecionadosIds.size}) · {formatMoney(totalValorSelecionados)}
                </Button>
              )}
            </div>
          )}
        </CardHeader>
        <CardContent className="p-3 sm:p-5 pt-0 space-y-3">
          {aprovados.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">
              Nenhum orçamento aprovado encontrado para este período.
            </p>
          ) : (
            aprovados.map(({
              orcamento,
              saldo,
              isQuitado,
              quitadoNoMesSelecionado,
              quitadoEmOutroMes,
              transacoesVinculadas,
              isPacienteOutroMes,
              mesFechamento,
              mesQuitacao,
              parcelaDoMes,
              proximasParcelas,
            }) => {
              const isExpanded = expandedId === orcamento.id;
              const isSelected = selecionadosIds.has(orcamento.id);
              const isOrfao = !orcamento.pacienteId || !pacientes.some((p) => p.id === orcamento.pacienteId);

              // V4.4.0 GUARDA CRÍTICA DE INTEGRIDADE FINANCEIRA:
              // Identificar obrigações REAIS pendentes vinculadas a este orçamento.
              // NUNCA permitir baixar parcela inexistente quando transacoesVinculadas === 0!
              const transacoesPendentes = transacoesVinculadas
                .filter((t) => !ehTransacaoPaga(t) && t.status !== 'cancelado')
                .sort((a, b) => {
                  const da = new Date((a.vencimento as any) || a.data || 0).getTime();
                  const db = new Date((b.vencimento as any) || b.data || 0).getTime();
                  return da - db;
                });

              const transacaoPendenteDoMes = selectedMonth
                ? transacoesPendentes.find((t) =>
                    isDataNoMesString((t.vencimento as any) || t.data, selectedMonth)
                  )
                : null;
              const transacaoAlvoRecebimento = transacaoPendenteDoMes || transacoesPendentes[0] || null;
              const semLancamentoVinculado = !isQuitado && transacoesVinculadas.length === 0;
              const saldoSemObrigacaoPendente =
                !isQuitado && transacoesVinculadas.length > 0 && !transacaoAlvoRecebimento;

              const proximoVencimentoStr = (() => {
                if (transacaoAlvoRecebimento) {
                  const dtRaw = (transacaoAlvoRecebimento.vencimento as any) || transacaoAlvoRecebimento.data;
                  const dtBr = dtRaw ? new Date(dtRaw).toLocaleDateString('pt-BR') : null;
                  return dtBr
                    ? `Próx. venc.: ${dtBr} (${formatMoney(Number(transacaoAlvoRecebimento.valor || 0))})`
                    : `Parcela em aberto: ${formatMoney(Number(transacaoAlvoRecebimento.valor || 0))}`;
                }
                if (proximasParcelas && proximasParcelas.length > 0) {
                  return `Próx. venc.: ${proximasParcelas[0].dataBr} (${formatMoney(proximasParcelas[0].valor)})`;
                }
                if (parcelaDoMes?.vencimento) {
                  return `Vencimento: ${parcelaDoMes.vencimento}`;
                }
                return null;
              })();

              return (
                <div
                  key={orcamento.id}
                  data-testid="card-orcamento-aprovado-financeiro"
                  data-orcamento-id={orcamento.id}
                  className={`rounded-xl border p-3 sm:p-4 space-y-2.5 transition-all bg-card ${
                    isSelected
                      ? 'ring-2 ring-primary/60 border-primary/40 bg-primary/[0.02]'
                      : isQuitado
                        ? 'border-border/70'
                        : semLancamentoVinculado
                          ? 'border-amber-500/40 bg-amber-500/[0.02]'
                          : 'border-border/90'
                  }`}
                >
                  {/* Cabeçalho limpo: Checkbox quadrado 16x16 + Paciente + Tratamento + Status */}
                  <div
                    className="flex items-start gap-2.5 cursor-pointer"
                    onClick={() => setExpandedId(isExpanded ? null : orcamento.id)}
                  >
                    <div
                      className="pt-0.5 shrink-0 flex items-center"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <Checkbox
                        data-testid={`checkbox-orcamento-${orcamento.id.slice(0, 8)}`}
                        checked={isSelected}
                        onCheckedChange={() => toggleSelecionado(orcamento.id)}
                        className="h-4 w-4 shrink-0"
                        aria-label={`Selecionar orçamento ${orcamento.titulo}`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-sm text-foreground truncate">
                          {orcamento.pacienteNome || 'Paciente não vinculado'}
                        </p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isQuitado ? (
                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] font-semibold px-2 py-0.5">
                              Quitado
                            </Badge>
                          ) : semLancamentoVinculado ? (
                            <Badge
                              data-testid="badge-sem-lancamento"
                              className="bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30 text-[10px] font-semibold px-2 py-0.5"
                            >
                              Sem lançamento
                            </Badge>
                          ) : (
                            <Badge className="bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25 text-[10px] font-semibold px-2 py-0.5">
                              {saldo.percentual.toFixed(0)}% pago
                            </Badge>
                          )}
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                        {orcamento.titulo || 'Plano de Tratamento'}
                        {isPacienteOutroMes && mesFechamento ? ` · Fechado em ${mesFechamento}` : ''}
                        {quitadoEmOutroMes && mesQuitacao ? ` · Quitado em ${mesQuitacao}` : ''}
                        {quitadoNoMesSelecionado && mesFormatado ? ` · Quitado em ${mesFormatado}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Métricas essenciais em 3 colunas limpas */}
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/35 p-2 text-left">
                    <div className="min-w-0">
                      <span className="text-[10px] text-muted-foreground block">Contratado</span>
                      <span className="text-xs sm:text-sm font-bold text-foreground tabular-nums block truncate">
                        {formatMoney(saldo.total)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] text-muted-foreground block">Recebido</span>
                      <span className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums block truncate">
                        {formatMoney(saldo.pago)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] text-muted-foreground block">Restante</span>
                      <span className={`text-xs sm:text-sm font-bold tabular-nums block truncate ${
                        saldo.saldo > 0.009 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {formatMoney(saldo.saldo)}
                      </span>
                    </div>
                  </div>

                  <Progress value={saldo.percentual} className="h-1.5 bg-muted" />

                  {/* Linha compacta de vencimento + contagem de lançamentos */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
                    <span className={semLancamentoVinculado ? 'leading-snug' : 'truncate'}>
                      {semLancamentoVinculado ? (
                        <span
                          data-testid="alerta-sem-lancamento-vinculado"
                          className="text-amber-700 dark:text-amber-400 font-medium inline-flex items-center gap-1"
                        >
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>Sem parcelas lançadas — gere antes de baixar</span>
                        </span>
                      ) : proximoVencimentoStr ? (
                        <span className="inline-flex items-center gap-1 font-medium text-foreground/90">
                          <Calendar className="h-3 w-3 text-primary shrink-0" />
                          {proximoVencimentoStr}
                        </span>
                      ) : (
                        <span>{transacoesVinculadas.length} lançamento(s) vinculado(s)</span>
                      )}
                    </span>
                    {!semLancamentoVinculado && (
                      <span className="shrink-0">
                        {transacoesVinculadas.length} parcela(s)
                      </span>
                    )}
                  </div>

                  {/* Ações principais enxutas + menu secundário ⋯ */}
                  <div className="flex items-center gap-2 pt-2 border-t border-border/50">
                    {isOrfao && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-10 sm:h-8 text-xs text-amber-700 dark:text-amber-400 border-amber-400/60 bg-amber-500/10 gap-1 font-semibold flex-1 sm:flex-initial"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOrcamentoParaConciliar(orcamento);
                          setModalConciliarOpen(true);
                        }}
                      >
                        <Handshake className="h-3.5 w-3.5 shrink-0" />
                        Conciliar
                      </Button>
                    )}

                    {!isQuitado && semLancamentoVinculado && (
                      <Button
                        size="sm"
                        variant="outline"
                        data-testid="btn-gerar-lancamentos-orcamento"
                        disabled={gerandoLancamentosId === orcamento.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleGerarLancamentosOrcamento(orcamento, saldo.saldo);
                        }}
                        className="h-10 sm:h-8 text-xs font-semibold gap-1.5 border-amber-500/50 text-amber-800 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 flex-1 sm:flex-initial"
                      >
                        {gerandoLancamentosId === orcamento.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                        )}
                        Gerar lançamentos
                      </Button>
                    )}

                    {!isQuitado && saldoSemObrigacaoPendente && (
                      <Button
                        size="sm"
                        variant="outline"
                        data-testid="btn-gerar-saldo-restante"
                        disabled={gerandoLancamentosId === orcamento.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleGerarLancamentosOrcamento(orcamento, saldo.saldo);
                        }}
                        className="h-10 sm:h-8 text-xs font-semibold gap-1.5 border-amber-500/50 text-amber-800 dark:text-amber-300 bg-amber-500/10 flex-1 sm:flex-initial"
                      >
                        {gerandoLancamentosId === orcamento.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                        )}
                        Gerar saldo ({formatMoney(saldo.saldo)})
                      </Button>
                    )}

                    {!isQuitado && transacaoAlvoRecebimento && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            cobrarWhatsApp({
                              pacienteId: orcamento.pacienteId || transacaoAlvoRecebimento.pacienteId,
                              valor: Number(transacaoAlvoRecebimento.valor || 0),
                              descricao: transacaoAlvoRecebimento.descricao || `Parcela - ${orcamento.titulo}`,
                              vencimento: (transacaoAlvoRecebimento.vencimento as any) || (transacaoAlvoRecebimento.data as any),
                            });
                          }}
                          className="h-10 sm:h-8 px-2.5 sm:px-3 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 font-semibold gap-1 shrink-0"
                        >
                          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                          Cobrar
                        </Button>

                        <Button
                          size="sm"
                          data-testid="btn-receber-parcela-real"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDadosRecebimentoAvulso(null);
                            setTransacaoSelecionada(transacaoAlvoRecebimento);
                            setModalReceberOpen(true);
                          }}
                          className="h-10 sm:h-8 px-2.5 sm:px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1 flex-1 sm:flex-initial min-w-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            Receber {formatMoney(Number(transacaoAlvoRecebimento.valor || 0))}
                          </span>
                        </Button>
                      </>
                    )}

                    {isQuitado && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedId(isExpanded ? null : orcamento.id);
                        }}
                        className="h-10 sm:h-8 px-3 text-xs font-semibold gap-1.5 flex-1 sm:flex-initial"
                      >
                        <Receipt className="h-3.5 w-3.5 shrink-0" />
                        {isExpanded ? 'Ocultar parcelas' : 'Ver parcelas'}
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      data-testid="btn-menu-acoes-orcamento"
                      aria-label={`Mais ações para ${orcamento.pacienteNome || orcamento.titulo}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuAcoesItem({
                          orcamento,
                          saldo,
                          isQuitado,
                          isOrfao,
                          transacoesVinculadas,
                        });
                      }}
                      className="h-10 w-10 sm:h-8 sm:w-8 shrink-0 ml-auto"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </div>

                  {/* Expansão com histórico de pagamentos e parcelas */}
                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t text-sm space-y-2">
                      <p className="font-semibold text-xs text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider">
                        <Receipt className="h-4 w-4" /> Detalhamento de Parcelas & Lançamentos
                      </p>
                      {transacoesVinculadas.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-2 text-center bg-muted/20 rounded">
                          Nenhuma parcela lançada para este orçamento ainda.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {transacoesVinculadas.map((t) => {
                            const isPago = t.status === 'pago';
                            return (
                              <li
                                key={t.id}
                                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs p-2.5 rounded-lg border ${
                                  isPago ? 'bg-card' : 'bg-amber-500/10 border-amber-500/30'
                                }`}
                              >
                                <div className="min-w-0">
                                  <span className="font-bold text-foreground block truncate">{t.descricao}</span>
                                  <span className="text-muted-foreground flex items-center gap-1.5 mt-0.5">
                                    <span>{new Date(t.data).toLocaleDateString('pt-BR')}</span>
                                    <span>•</span>
                                    <span className="uppercase font-semibold">{t.metodoPagamento || 'PIX'}</span>
                                    {t.vencimento && !isPago && (
                                      <span className="text-amber-600 font-medium">
                                        • Venc: {new Date(t.vencimento).toLocaleDateString('pt-BR')}
                                      </span>
                                    )}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                  <div className="text-right">
                                    <span
                                      className={`font-black block text-sm ${
                                        isPago ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'
                                      }`}
                                    >
                                      {formatMoney(t.valor)}
                                    </span>
                                    <span className="text-[10px] text-muted-foreground uppercase font-semibold">
                                      {isPago ? '✓ Quitado' : '⏳ Em aberto'}
                                    </span>
                                  </div>

                                  {!isPago && (
                                    <div className="flex items-center gap-1.5">
                                      <Button
                                        size="sm"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          cobrarWhatsApp({
                                            pacienteId: orcamento.pacienteId || t.pacienteId,
                                            valor: Number(t.valor || 0),
                                            descricao: t.descricao || `Parcela - ${orcamento.titulo}`,
                                            vencimento: (t.vencimento as any) || t.data,
                                          });
                                        }}
                                        className="h-7 px-2 text-xs bg-[#25D366] hover:bg-[#20ba5a] text-white font-medium gap-1 shadow-xs"
                                        title="Cobrar esta parcela pelo WhatsApp com chave PIX e valor"
                                      >
                                        <MessageCircle className="h-3 w-3 fill-white" />
                                        Cobrar
                                      </Button>

                                      <Button
                                        size="sm"
                                        onClick={() => {
                                          setDadosRecebimentoAvulso(null);
                                          setTransacaoSelecionada(t);
                                          setModalReceberOpen(true);
                                        }}
                                        className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                                      >
                                        Receber
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
      )}

      {/* Modal de Apresentar Orçamento */}
      {apresentarOrcamento && (
        <ModalApresentarOrcamento
          open={!!apresentarOrcamento}
          onOpenChange={(open) => !open && setApresentarOrcamento(null)}
          orcamento={apresentarOrcamento}
        />
      )}

      {/* Modal de Recebimento de Parcela */}
      <ModalReceberPagamento
        isOpen={modalReceberOpen}
        onClose={() => {
          setModalReceberOpen(false);
          setTransacaoSelecionada(null);
          setDadosRecebimentoAvulso(null);
        }}
        transacaoPendente={transacaoSelecionada}
        pacientePredefinidoId={transacaoSelecionada?.pacienteId || dadosRecebimentoAvulso?.pacienteId}
        orcamentoIdPredefinido={transacaoSelecionada?.orcamentoId || dadosRecebimentoAvulso?.orcamentoId}
        valorSugerido={transacaoSelecionada?.valor ?? dadosRecebimentoAvulso?.valor}
        descricaoSugerida={transacaoSelecionada?.descricao || dadosRecebimentoAvulso?.descricao}
        onSuccess={() => {
          reloadTransacoes();
          reloadOrcamentos();
        }}
      />

      {/* Modal de Exclusão / Cancelamento Individual */}
      <ModalExcluirRegistroFinanceiro
        open={modalExcluirIndividualOpen}
        isOpen={modalExcluirIndividualOpen}
        onOpenChange={setModalExcluirIndividualOpen}
        onClose={() => setModalExcluirIndividualOpen(false)}
        orcamento={orcamentoParaExcluir}
        transacoes={transacoes}
        onSuccess={() => {
          reloadOrcamentos();
          setExpandedId(null);
        }}
        onSucesso={() => {
          reloadOrcamentos();
          setExpandedId(null);
        }}
      />

      {/* Modal de Exclusão em Lote */}
      <ModalExclusaoLoteFinanceiro
        open={modalLoteOpen}
        isOpen={modalLoteOpen}
        onOpenChange={setModalLoteOpen}
        onClose={() => setModalLoteOpen(false)}
        itens={itensSelecionados}
        orcamentosSelecionados={itensSelecionados}
        transacoes={transacoes}
        onSuccess={() => {
          setSelecionadosIds(new Set());
          reloadOrcamentos();
          setExpandedId(null);
        }}
        onSucesso={() => {
          setSelecionadosIds(new Set());
          reloadOrcamentos();
          setExpandedId(null);
        }}
      />

      {/* Modal de Conciliação de Orçamento Órfão */}
      <ModalConciliarOrcamento
        open={modalConciliarOpen}
        onOpenChange={setModalConciliarOpen}
        orcamento={orcamentoParaConciliar}
        pacientes={pacientes}
        onSuccess={() => {
          reloadOrcamentos();
          setExpandedId(null);
        }}
      />

      {/* Menu de Ações Secundárias do Orçamento Aprovado (MobileBottomSheet) */}
      <MobileBottomSheet
        open={!!menuAcoesItem}
        onClose={() => setMenuAcoesItem(null)}
        title={menuAcoesItem?.orcamento.pacienteNome || 'Ações do orçamento'}
        subtitle={menuAcoesItem?.orcamento.titulo || undefined}
        testId="sheet-acoes-orcamento-financeiro"
        actions={
          menuAcoesItem
            ? ([
                {
                  id: 'parcelas',
                  label: expandedId === menuAcoesItem.orcamento.id ? 'Ocultar parcelas vinculadas' : 'Ver parcelas vinculadas',
                  description: `${menuAcoesItem.transacoesVinculadas.length} lançamento(s)`,
                  icon: <Receipt className="h-4 w-4" />,
                  onClick: () =>
                    setExpandedId(
                      expandedId === menuAcoesItem.orcamento.id ? null : menuAcoesItem.orcamento.id
                    ),
                },
                {
                  id: 'apresentar',
                  label: 'Apresentar proposta',
                  description: 'Abrir apresentação comercial ao paciente',
                  icon: <Eye className="h-4 w-4" />,
                  onClick: () => setApresentarOrcamento(menuAcoesItem.orcamento),
                },
                ...(menuAcoesItem.orcamento.pacienteId
                  ? [
                      {
                        id: 'ficha',
                        label: 'Abrir ficha do paciente',
                        icon: <User className="h-4 w-4" />,
                        onClick: () =>
                          navigate(`/pacientes/${menuAcoesItem.orcamento.pacienteId}?tab=orcamentos`),
                      } as MobileSheetAction,
                    ]
                  : []),
                ...(!menuAcoesItem.isQuitado &&
                menuAcoesItem.transacoesVinculadas.length > 0 &&
                onLancarPagamento
                  ? [
                      {
                        id: 'outra_forma',
                        label: 'Lançar pagamento complementar',
                        description: 'Registrar recebimento manual em outra forma',
                        icon: <Plus className="h-4 w-4" />,
                        onClick: () =>
                          onLancarPagamento({
                            orcamentoId: menuAcoesItem.orcamento.id,
                            pacienteId: menuAcoesItem.orcamento.pacienteId || '',
                            pacienteNome: menuAcoesItem.orcamento.pacienteNome,
                            descricao: `Pagamento: ${menuAcoesItem.orcamento.titulo}`,
                            valor: menuAcoesItem.saldo.saldo,
                            tipo: 'receita',
                            status: 'pago',
                            metodoPagamento: 'pix',
                          }),
                      } as MobileSheetAction,
                    ]
                  : []),
                ...(menuAcoesItem.isOrfao
                  ? [
                      {
                        id: 'conciliar',
                        label: 'Conciliar paciente',
                        description: 'Vincular este orçamento à ficha de um paciente',
                        icon: <Handshake className="h-4 w-4" />,
                        tone: 'warning' as const,
                        onClick: () => {
                          setOrcamentoParaConciliar(menuAcoesItem.orcamento);
                          setModalConciliarOpen(true);
                        },
                      } as MobileSheetAction,
                    ]
                  : []),
                {
                  id: 'editar',
                  label: 'Editar informações',
                  icon: <Pencil className="h-4 w-4" />,
                  onClick: () => {
                    setOrcamentoParaEditar(menuAcoesItem.orcamento);
                    setModalEditarOpen(true);
                  },
                },
                {
                  id: 'excluir',
                  label: 'Excluir / cancelar registro',
                  icon: <Trash2 className="h-4 w-4" />,
                  tone: 'danger' as const,
                  onClick: () => {
                    setOrcamentoParaExcluir(menuAcoesItem.orcamento);
                    setModalExcluirIndividualOpen(true);
                  },
                },
              ] as MobileSheetAction[])
            : []
        }
      />

      {/* Modal de Edição de Registro Financeiro */}
      <ModalEditarRegistroFinanceiro
        open={modalEditarOpen}
        onOpenChange={setModalEditarOpen}
        orcamento={orcamentoParaEditar}
        onSuccess={() => {
          reloadOrcamentos();
        }}
      />
    </>
  );
};

export default OrcamentosAbertos;
