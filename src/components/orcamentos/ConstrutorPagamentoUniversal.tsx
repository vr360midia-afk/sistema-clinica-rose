import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CreditCard,
  QrCode,
  FileText,
  Banknote,
  Handshake,
  Building2,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Calendar,
  Lock,
  Unlock,
  RotateCcw,
  RefreshCw,
  Landmark,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useMaquinasCartao, calcularTaxaCartao } from '@/hooks/useMaquinasCartao';
import { useContasFinanceirasV4 } from '@/hooks/useContasFinanceirasV4';
import {
  type PropostaComercialCanonica,
  type FormaPagamentoComposicao,
  type MeioPagamentoCanonico,
  type FinalidadePagamento,
  type SituacaoPagamentoCanonico,
  type FrequenciaParcelas,
  type ReferenciaDataVencimento,
  type RegraDistribuicaoAutomatica,
  type ModoCalculoEntrada,
  type ModeloRapidoId,
  MODELOS_RAPIDOS_PAGAMENTO,
  LABELS_FINALIDADE,
  LABELS_SITUACAO,
  LABELS_FREQUENCIA_PARCELAS,
  SITUACOES_POR_MEIO,
  reaisParaCentavos,
  centavosParaReais,
  formatarCentavos,
  formatarDataIsoParaBr,
  criarFormaPagamento,
  gerarParcelasForma,
  recalcularPropostaComercial,
  aplicarModeloRapido,
  calcularSaldoNaoDistribuidoCentavos,
  calcularResumoDistribuicaoProposta,
  calcularPercentualPorValorCentavos,
  aplicarPercentualNaFormaProposta,
  validarPropostaComercial,
  validarCronogramaDatasForma,
  distribuirParcelasCentavos,
  resumirDistribuicaoParcelas,
  isMeioCartao,
  isMeioComCronogramaParcelas,
  isMeioPagamentoDiretoClinica,
  obterSituacaoPadraoPorMeio,
  obterHojeIso,
  somarDiasCorridosIso,
  isFormaPagamentoBloqueadaEdicao,
  isFormaModoAutomatico,
  redistribuirSaldoAutomatico,
  preencherSaldoRestanteNaForma,
  distribuirSaldoRestanteAutomaticamente,
  aplicarPadraoEntradaQuitada,
  recalcularTodasDatasForma,
  recalcularDatasPosterioresForma,
  restaurarDatasAutomaticasForma,
  atualizarTituloAutomaticoSeElegivel,
} from '@/utils/composicaoFinanceira';
import { CampoMoedaBRL } from './CampoMoedaBRL';
import { CampoPercentualBR } from './CampoPercentualBR';
import { SimulacaoFinanceiraInterna } from './SimulacaoFinanceiraInterna';

interface ConstrutorPagamentoUniversalProps {
  proposta: PropostaComercialCanonica;
  onChange: (propostaAtualizada: PropostaComercialCanonica) => void;
  /** Valor final oficial do orçamento (Fonte Única de Verdade) em centavos */
  valorBaseOrcamentoCentavos?: number;
  mostrarModelosRapidos?: boolean;
  mostrarSimulacaoInterna?: boolean;
  compacto?: boolean;
  somenteLeitura?: boolean;
}

const MEIOS_DISPONIVEIS: Array<{
  meio: MeioPagamentoCanonico;
  label: string;
  icon: React.ReactNode;
}> = [
  { meio: 'pix', label: 'PIX', icon: <QrCode className="h-3.5 w-3.5" /> },
  { meio: 'pix_parcelado', label: 'PIX Parcelado', icon: <QrCode className="h-3.5 w-3.5" /> },
  { meio: 'cartao_credito', label: 'Cartão de Crédito (até 24x)', icon: <CreditCard className="h-3.5 w-3.5" /> },
  { meio: 'boleto_parcelado', label: 'Boleto Parcelado', icon: <FileText className="h-3.5 w-3.5" /> },
  { meio: 'dinheiro', label: 'Dinheiro', icon: <Banknote className="h-3.5 w-3.5" /> },
  { meio: 'parceria', label: 'Parceria', icon: <Handshake className="h-3.5 w-3.5" /> },
  { meio: 'financiamento_capim', label: 'Financiamento Capim', icon: <Building2 className="h-3.5 w-3.5" /> },
];

const FREQUENCIAS_DISPONIVEIS: FrequenciaParcelas[] = [
  'mensal',
  'semanal',
  'a_cada_10_dias',
  'a_cada_15_dias',
  'a_cada_20_dias',
  'a_cada_30_dias',
  'personalizado_dias',
  'manual',
];

const ATALHOS_PERCENTUAIS = [10, 20, 30, 40, 50, 60, 70, 100];

function obterClassesBadgeSituacao(situacao: SituacaoPagamentoCanonico): string {
  switch (situacao) {
    case 'recebido':
    case 'liquidado_operadora':
    case 'repasse_recebido':
    case 'cumprido':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'recebido_parcialmente':
    case 'cumprido_parcialmente':
    case 'aguardando_transacao':
    case 'aguardando_aprovacao':
    case 'aguardando_formalizacao':
      return 'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300';
    case 'vencido':
    case 'recusado':
    case 'cancelado':
    case 'estornado':
      return 'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-300';
    case 'a_vencer':
    case 'autorizado':
    case 'aprovado':
    case 'formalizado':
    default:
      return 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300';
  }
}

export const ConstrutorPagamentoUniversal: React.FC<ConstrutorPagamentoUniversalProps> = ({
  proposta,
  onChange,
  valorBaseOrcamentoCentavos,
  mostrarModelosRapidos = true,
  mostrarSimulacaoInterna = true,
  compacto = false,
  somenteLeitura = false,
}) => {
  const { operadorasAtivas, operadoraPadrao } = useMaquinasCartao();
  const { contasAtivas, obterResolucaoPadraoParaMeio } = useContasFinanceirasV4();

  const [cronogramaAberto, setCronogramaAberto] = useState<Record<string, boolean>>({});
  const [ultimaParcelaEditada, setUltimaParcelaEditada] = useState<Record<string, number | null>>({});
  const bloqueado = somenteLeitura || Boolean(proposta.aprovada);

  const validacao = useMemo(
    () =>
      validarPropostaComercial(proposta, {
        valorFinalOrcamentoCentavos: valorBaseOrcamentoCentavos,
        exigirConfirmacaoDescontoElevado: true,
        ignorarDivergenciaBaseSeAprovada: true,
      }),
    [proposta, valorBaseOrcamentoCentavos]
  );

  const resumoDist = useMemo(() => calcularResumoDistribuicaoProposta(proposta), [proposta]);
  const saldoNaoDistribuido = useMemo(() => calcularSaldoNaoDistribuidoCentavos(proposta), [proposta]);

  const dataEntradaDaProposta = useMemo(() => {
    const ent = (proposta.formas || []).find(
      (f) => (f.finalidade === 'entrada' || f.finalidade === 'sinal') && (f.dataRecebimento || f.dataPrevista)
    );
    return ent?.dataRecebimento || ent?.dataPrevista || null;
  }, [proposta.formas]);

  const contasRecebimentoAtivas = useMemo(
    () =>
      (contasAtivas || []).filter(
        (c) =>
          c.ativa &&
          c.tipo !== 'cartao_credito_empresarial' &&
          c.tipo !== 'operadora_cartao'
      ),
    [contasAtivas]
  );

  const qtdFormasAutomaticas = useMemo(
    () => (proposta.formas || []).filter((f) => isFormaModoAutomatico(f, proposta)).length,
    [proposta]
  );

  const resolverContaPadraoV4 = (meio: MeioPagamentoCanonico): { id: string | null; nome: string | null } => {
    const meioKey = meio === 'pix_parcelado' ? 'pix' : meio === 'boleto_parcelado' ? 'boleto' : meio;
    const res = obterResolucaoPadraoParaMeio(meioKey);
    if (res.configurado && res.modoPreenchimento === 'automatico' && res.contaRecebimentoId) {
      const conta = (contasAtivas || []).find((c) => c.id === res.contaRecebimentoId && c.ativa);
      if (conta) return { id: conta.id, nome: conta.nome };
    }
    return { id: null, nome: null };
  };

  const atualizarFormas = (
    novasFormas: FormaPagamentoComposicao[],
    opcoes?: {
      formaAlteradaId?: string | null;
      formaSaldoIdOverride?: string | null;
      redistribuir?: boolean;
      regraOverride?: RegraDistribuicaoAutomatica;
    }
  ) => {
    if (bloqueado) return;
    const baseAtualizada: PropostaComercialCanonica = {
      ...proposta,
      formaSaldoId:
        opcoes?.formaSaldoIdOverride !== undefined
          ? opcoes.formaSaldoIdOverride
          : proposta.formaSaldoId,
      regraDistribuicaoAutomatica:
        opcoes?.regraOverride ?? proposta.regraDistribuicaoAutomatica ?? 'igualitario_automaticos',
      formas: novasFormas,
    };
    if (opcoes?.redistribuir !== false) {
      onChange(
        redistribuirSaldoAutomatico(baseAtualizada, {
          formaAlteradaId: opcoes?.formaAlteradaId ?? null,
        })
      );
    } else {
      onChange(atualizarTituloAutomaticoSeElegivel(recalcularPropostaComercial(baseAtualizada)));
    }
  };

  const handleAlternarModoValor = (formaId: string, modo: 'automatico' | 'manual') => {
    if (bloqueado) return;
    const novas = proposta.formas.map((f) =>
      f.id === formaId ? { ...f, modoValor: modo } : f
    );
    atualizarFormas(novas, {
      formaSaldoIdOverride: modo === 'automatico' ? formaId : proposta.formaSaldoId,
      redistribuir: modo === 'automatico',
    });
  };

  const handleAlterarRegraDistribuicao = (regra: RegraDistribuicaoAutomatica) => {
    if (bloqueado) return;
    atualizarFormas(proposta.formas, {
      regraOverride: regra,
      redistribuir: true,
    });
  };

  const handleAplicarModeloRapido = (modeloId: ModeloRapidoId) => {
    if (bloqueado) return;
    const baseOficial =
      valorBaseOrcamentoCentavos !== undefined ? valorBaseOrcamentoCentavos : proposta.valorBaseCentavos;
    const nova = aplicarModeloRapido(modeloId, baseOficial);

    // Aplica padrões V4.1 (entrada quitada com conta padrão V4, segunda forma em modo automático)
    const formasEnriquecidas = nova.formas.map((f, idx) => {
      const isUltima = idx === nova.formas.length - 1;
      let forma = {
        ...f,
        modoValor: (nova.formas.length === 1 || isUltima ? 'automatico' : 'manual') as 'automatico' | 'manual',
      };
      if (forma.finalidade === 'entrada' && isMeioPagamentoDiretoClinica(forma.meio)) {
        const contaPad = resolverContaPadraoV4(forma.meio);
        forma = aplicarPadraoEntradaQuitada(forma, {
          contaPadraoId: contaPad.id,
          contaPadraoNome: contaPad.nome,
        });
        forma.modoValor = 'manual';
      }
      return forma;
    });

    const ultimaAuto = [...formasEnriquecidas].reverse().find((f) => f.modoValor === 'automatico');
    const atualizada: PropostaComercialCanonica = recalcularPropostaComercial({
      ...proposta,
      valorBaseCentavos: nova.valorBaseCentavos,
      descontoCentavos: nova.descontoCentavos,
      acrescimoCentavos: nova.acrescimoCentavos,
      valorFinalCentavos: nova.valorFinalCentavos,
      descontoElevadoConfirmado: false,
      descontoElevadoConfirmadoEm: null,
      descontoElevadoConfirmadoPor: null,
      descontoElevadoConfirmadoPorEmail: null,
      descontoElevadoValorOriginalCentavos: null,
      descontoElevadoValorNegociadoCentavos: null,
      descontoElevadoPercentual: null,
      formaSaldoId: ultimaAuto?.id || null,
      modeloRapidoOrigem: modeloId,
      formas: formasEnriquecidas,
    });
    onChange(atualizarTituloAutomaticoSeElegivel(atualizada));
  };

  const handleAdicionarForma = (
    meioInicial: MeioPagamentoCanonico = 'pix',
    finalidadeInicial: FinalidadePagamento | null = null
  ) => {
    if (bloqueado) return;
    const isEntrada = finalidadeInicial === 'entrada';
    const valorSugerido = isEntrada
      ? saldoNaoDistribuido > 0
        ? saldoNaoDistribuido
        : Math.round(proposta.valorFinalCentavos * 0.3)
      : Math.max(0, saldoNaoDistribuido);

    const contaPad = resolverContaPadraoV4(meioInicial);
    const qtdInicial = meioInicial === 'pix_parcelado' || meioInicial === 'boleto_parcelado' ? 4 : 1;

    let nova = criarFormaPagamento({
      meio: meioInicial,
      finalidade: finalidadeInicial,
      modoValor: isEntrada ? 'manual' : 'automatico',
      valorCentavos: valorSugerido,
      quantidadeParcelas: qtdInicial,
      dataPrevista:
        meioInicial === 'pix_parcelado' || meioInicial === 'boleto_parcelado'
          ? dataEntradaDaProposta || obterHojeIso()
          : obterHojeIso(),
      referenciaDataVencimento:
        (meioInicial === 'pix_parcelado' || meioInicial === 'boleto_parcelado') && dataEntradaDaProposta
          ? 'data_entrada'
          : 'primeira_parcela',
      dataEntradaReferenciaIso: dataEntradaDaProposta,
      contaFinanceiraId: contaPad.id,
      contaFinanceiraNome: contaPad.nome,
      _interno:
        isMeioCartao(meioInicial) && operadoraPadrao
          ? { operadoraId: operadoraPadrao.id, operadoraNome: operadoraPadrao.nome }
          : null,
    });

    if (isEntrada && isMeioPagamentoDiretoClinica(meioInicial)) {
      nova = aplicarPadraoEntradaQuitada(nova, {
        contaPadraoId: contaPad.id,
        contaPadraoNome: contaPad.nome,
      });
    }

    // Preserva os valores atuais das formas existentes como 'manual' se ainda não tiverem modo definido,
    // para que a nova forma absorva apenas o saldo restante sem sobrescrever o que o usuário já montou!
    const existentesComModo = proposta.formas.map((f) => ({
      ...f,
      modoValor: f.modoValor ?? (isEntrada ? 'automatico' : 'manual'),
    }));

    const listaFinal = isEntrada ? [nova, ...existentesComModo] : [...existentesComModo, nova];

    if (isMeioComCronogramaParcelas(meioInicial)) {
      setCronogramaAberto((prev) => ({ ...prev, [nova.id]: true }));
    }

    atualizarFormas(listaFinal, {
      formaSaldoIdOverride: isEntrada ? proposta.formaSaldoId : nova.id,
      redistribuir: true,
    });
  };

  const handleRemoverForma = (formaId: string) => {
    if (bloqueado || proposta.formas.length <= 1) return;
    const alvo = proposta.formas.find((f) => f.id === formaId);
    if (alvo && isFormaPagamentoBloqueadaEdicao(alvo, Boolean(proposta.aprovada))) return;
    const restantes = proposta.formas.filter((f) => f.id !== formaId);
    const novoSaldoId =
      proposta.formaSaldoId === formaId
        ? [...restantes].reverse().find((f) => f.modoValor === 'automatico')?.id ||
          restantes[restantes.length - 1]?.id ||
          null
        : proposta.formaSaldoId;
    atualizarFormas(restantes, {
      formaSaldoIdOverride: novoSaldoId,
      redistribuir: true,
    });
  };

  const handleDistribuirSaldoRestante = () => {
    if (bloqueado || proposta.formas.length === 0) return;
    onChange(distribuirSaldoRestanteAutomaticamente(proposta));
  };

  const handlePreencherSaldoNaForma = (formaId: string) => {
    if (bloqueado) return;
    onChange(preencherSaldoRestanteNaForma(proposta, formaId));
  };

  const handleAtualizarForma = (
    formaId: string,
    patch: Partial<FormaPagamentoComposicao>,
    opcoes?: {
      regenerarParcelas?: boolean;
      recalcularDatasAuto?: boolean;
      marcarComoManual?: boolean;
    }
  ) => {
    if (bloqueado) return;
    const regenerarParcelas = Boolean(opcoes?.regenerarParcelas);
    const recalcularDatasAuto = Boolean(opcoes?.recalcularDatasAuto);
    const alterarValorManualmente = patch.valorCentavos !== undefined || Boolean(opcoes?.marcarComoManual);

    let novaDataEntradaIso = dataEntradaDaProposta;

    const novas = proposta.formas.map((f) => {
      if (f.id !== formaId) return f;

      const meioFinal = patch.meio ?? f.meio;
      const finalidadeFinal = patch.finalidade !== undefined ? patch.finalidade : f.finalidade;
      let situacaoFinal = patch.situacao ?? f.situacao;
      let quantidadeFinal = patch.quantidadeParcelas ?? f.quantidadeParcelas;
      let contaIdFinal = patch.contaFinanceiraId !== undefined ? patch.contaFinanceiraId : f.contaFinanceiraId;
      let contaNomeFinal =
        patch.contaFinanceiraNome !== undefined ? patch.contaFinanceiraNome : f.contaFinanceiraNome;
      let dataRecebimentoFinal =
        patch.dataRecebimento !== undefined ? patch.dataRecebimento : f.dataRecebimento;
      let valorRecebidoFinal =
        patch.valorRecebidoCentavos !== undefined ? patch.valorRecebidoCentavos : f.valorRecebidoCentavos;

      const mudouParaMeioDiferente = Boolean(patch.meio && patch.meio !== f.meio);
      const marcouComoEntradaAgora = patch.finalidade === 'entrada' && f.finalidade !== 'entrada';

      if (mudouParaMeioDiferente) {
        situacaoFinal =
          finalidadeFinal === 'entrada' && isMeioPagamentoDiretoClinica(meioFinal)
            ? 'recebido'
            : obterSituacaoPadraoPorMeio(meioFinal);
        if (meioFinal === 'pix' || meioFinal === 'dinheiro' || meioFinal === 'parceria' || meioFinal === 'cartao_debito') {
          quantidadeFinal = 1;
        } else if (meioFinal === 'pix_parcelado' || meioFinal === 'boleto_parcelado') {
          quantidadeFinal = Math.max(2, quantidadeFinal === 1 ? 4 : quantidadeFinal);
        } else if (meioFinal === 'cartao_credito') {
          quantidadeFinal = Math.min(24, Math.max(1, quantidadeFinal));
        }
        const contaPad = resolverContaPadraoV4(meioFinal);
        if (!contaIdFinal && contaPad.id) {
          contaIdFinal = contaPad.id;
          contaNomeFinal = contaPad.nome;
        }
      }

      if (!SITUACOES_POR_MEIO[meioFinal].includes(situacaoFinal)) {
        situacaoFinal = obterSituacaoPadraoPorMeio(meioFinal);
      }

      const valorCentFinal = patch.valorCentavos !== undefined ? Math.max(0, Math.round(patch.valorCentavos)) : f.valorCentavos;
      const percentualCalculado = calcularPercentualPorValorCentavos(valorCentFinal, proposta.valorFinalCentavos);
      const modoCalculoEntradaFinal: ModoCalculoEntrada =
        patch.modoCalculoEntrada !== undefined
          ? patch.modoCalculoEntrada
          : patch.valorCentavos !== undefined
            ? 'valor_fixo'
            : (f.modoCalculoEntrada ?? 'valor_fixo');
      const percentualSobrePropostaFinal =
        patch.percentualSobreProposta !== undefined
          ? patch.percentualSobreProposta
          : patch.valorCentavos !== undefined
            ? percentualCalculado
            : (f.percentualSobreProposta ?? percentualCalculado);

      // Ao mudar status para 'recebido', sincroniza dataRecebimento e valorRecebido integral
      if (patch.situacao === 'recebido' && f.situacao !== 'recebido') {
        dataRecebimentoFinal = dataRecebimentoFinal || obterHojeIso();
        valorRecebidoFinal = valorCentFinal;
        if (!contaIdFinal) {
          const contaPad = resolverContaPadraoV4(meioFinal);
          contaIdFinal = contaPad.id;
          contaNomeFinal = contaPad.nome;
        }
      } else if (patch.situacao === 'a_vencer' || patch.situacao === 'vencido' || patch.situacao === 'cancelado') {
        valorRecebidoFinal = 0;
        dataRecebimentoFinal = null;
      } else if (situacaoFinal === 'recebido' && patch.valorCentavos !== undefined) {
        // Mantém valor recebido integral sincronizado ao editar valor de uma entrada quitada
        valorRecebidoFinal = valorCentFinal;
      }

      let atualizada: FormaPagamentoComposicao = {
        ...f,
        ...patch,
        meio: meioFinal,
        finalidade: finalidadeFinal,
        modoValor: alterarValorManualmente ? 'manual' : (patch.modoValor ?? f.modoValor),
        modoCalculoEntrada: modoCalculoEntradaFinal,
        percentualSobreProposta: percentualSobrePropostaFinal,
        valorCentavos: valorCentFinal,
        valor: centavosParaReais(valorCentFinal),
        situacao: situacaoFinal,
        valorRecebidoCentavos: valorRecebidoFinal,
        dataRecebimento: dataRecebimentoFinal,
        contaFinanceiraId: contaIdFinal ?? null,
        contaFinanceiraNome: contaNomeFinal ?? null,
        quantidadeParcelas: quantidadeFinal,
        transacaoConfirmada: isMeioCartao(meioFinal)
          ? Boolean(
              situacaoFinal === 'autorizado' ||
                situacaoFinal === 'liquidado_operadora' ||
                (patch.transacaoConfirmada ?? f.transacaoConfirmada)
            )
          : undefined,
      };

      // Ao marcar como ENTRADA pela primeira vez, aplica automaticamente os padrões de entrada quitada!
      if (marcouComoEntradaAgora && isMeioPagamentoDiretoClinica(meioFinal)) {
        const contaPad = resolverContaPadraoV4(meioFinal);
        atualizada = aplicarPadraoEntradaQuitada(atualizada, {
          contaPadraoId: contaPad.id,
          contaPadraoNome: contaPad.nome,
        });
        if (!atualizada.modoValor) atualizada.modoValor = 'manual';
      }

      if (atualizada.finalidade === 'entrada') {
        novaDataEntradaIso = atualizada.dataRecebimento || atualizada.dataPrevista || novaDataEntradaIso;
      }

      const precisaGerarParcelas =
        regenerarParcelas ||
        recalcularDatasAuto ||
        mudouParaMeioDiferente ||
        patch.valorCentavos !== undefined ||
        patch.quantidadeParcelas !== undefined ||
        patch.dataPrevista !== undefined ||
        patch.frequencia !== undefined ||
        patch.referenciaDataVencimento !== undefined ||
        patch.intervaloDiasPersonalizado !== undefined ||
        patch.deslocarParaDiaUtil !== undefined ||
        patch.prazoTipo !== undefined ||
        patch.prazoDiasCorridos !== undefined;

      if (precisaGerarParcelas) {
        atualizada.parcelas = gerarParcelasForma(atualizada, f.parcelas, {
          preservarManuais: true,
          recalcularDatasAutomaticas:
            recalcularDatasAuto ||
            patch.dataPrevista !== undefined ||
            patch.frequencia !== undefined ||
            patch.referenciaDataVencimento !== undefined ||
            patch.intervaloDiasPersonalizado !== undefined ||
            patch.deslocarParaDiaUtil !== undefined,
          dataEntradaReferenciaIso: novaDataEntradaIso,
        });
      } else if (
        patch.situacao !== undefined ||
        patch.valorRecebidoCentavos !== undefined ||
        patch.dataRecebimento !== undefined ||
        patch.contaFinanceiraId !== undefined
      ) {
        if (!isMeioComCronogramaParcelas(meioFinal)) {
          atualizada.parcelas = (atualizada.parcelas || []).map((p) => ({
            ...p,
            situacao: situacaoFinal,
            valorRecebidoCentavos:
              situacaoFinal === 'recebido'
                ? p.valorCentavos
                : situacaoFinal === 'recebido_parcialmente'
                  ? (valorRecebidoFinal ?? p.valorRecebidoCentavos)
                  : 0,
            dataRecebimento: dataRecebimentoFinal ?? null,
            contaFinanceiraId: contaIdFinal ?? null,
            contaFinanceiraNome: contaNomeFinal ?? null,
          }));
        }
      }

      return atualizada;
    });

    // Se a data da entrada mudou, atualiza automaticamente formas que usam `referenciaDataVencimento === 'data_entrada'`
    const formasComRefAtualizada = novas.map((f) => {
      if (
        f.id !== formaId &&
        isMeioComCronogramaParcelas(f.meio) &&
        f.referenciaDataVencimento === 'data_entrada' &&
        novaDataEntradaIso
      ) {
        return {
          ...f,
          parcelas: gerarParcelasForma(f, f.parcelas, {
            preservarManuais: true,
            recalcularDatasAutomaticas: true,
            dataEntradaReferenciaIso: novaDataEntradaIso,
          }),
        };
      }
      return f;
    });

    atualizarFormas(formasComRefAtualizada, {
      formaAlteradaId: alterarValorManualmente ? formaId : null,
      redistribuir: patch.valorCentavos !== undefined,
    });
  };

  const handleAplicarPercentualForma = (formaId: string, percentual: number) => {
    if (bloqueado) return;
    onChange(aplicarPercentualNaFormaProposta(proposta, formaId, percentual));
  };

  const handleAlterarModoCalculoEntrada = (formaId: string, modo: ModoCalculoEntrada) => {
    if (bloqueado) return;
    const alvo = proposta.formas.find((f) => f.id === formaId);
    if (!alvo) return;
    const percAtual = calcularPercentualPorValorCentavos(alvo.valorCentavos, proposta.valorFinalCentavos);
    handleAtualizarForma(
      formaId,
      {
        modoCalculoEntrada: modo,
        percentualSobreProposta: percAtual,
      },
      { marcarComoManual: true }
    );
  };

  const handleEditarParcela = (
    formaId: string,
    parcelaIndex: number,
    patch: {
      dataVencimento?: string;
      valorCentavos?: number;
      situacao?: SituacaoPagamentoCanonico;
      valorRecebidoCentavos?: number;
    }
  ) => {
    if (bloqueado) return;
    const novas = proposta.formas.map((f) => {
      if (f.id !== formaId) return f;
      const novasParcelas = f.parcelas.map((p, idx) => {
        if (idx !== parcelaIndex) return p;
        const vCent = patch.valorCentavos !== undefined ? Math.max(0, Math.round(patch.valorCentavos)) : p.valorCentavos;
        const alterouData = patch.dataVencimento !== undefined && patch.dataVencimento !== p.dataVencimento;
        return {
          ...p,
          ...patch,
          valorCentavos: vCent,
          valor: centavosParaReais(vCent),
          dataEditadaManualmente: alterouData ? true : p.dataEditadaManualmente,
        };
      });
      return {
        ...f,
        parcelas: novasParcelas,
      };
    });
    if (patch.dataVencimento !== undefined) {
      setUltimaParcelaEditada((prev) => ({ ...prev, [formaId]: parcelaIndex }));
    }
    onChange({
      ...proposta,
      formas: novas,
    });
  };

  const handleRecalcularTodasDatas = (formaId: string) => {
    if (bloqueado) return;
    const novas = proposta.formas.map((f) =>
      f.id === formaId ? recalcularTodasDatasForma(f, dataEntradaDaProposta) : f
    );
    setUltimaParcelaEditada((prev) => ({ ...prev, [formaId]: null }));
    onChange({ ...proposta, formas: novas });
  };

  const handleRecalcularPosteriores = (formaId: string, indiceBase: number) => {
    if (bloqueado) return;
    const novas = proposta.formas.map((f) =>
      f.id === formaId ? recalcularDatasPosterioresForma(f, indiceBase) : f
    );
    setUltimaParcelaEditada((prev) => ({ ...prev, [formaId]: null }));
    onChange({ ...proposta, formas: novas });
  };

  const handleRestaurarDatasAutomaticas = (formaId: string) => {
    if (bloqueado) return;
    const novas = proposta.formas.map((f) =>
      f.id === formaId ? restaurarDatasAutomaticasForma(f, dataEntradaDaProposta) : f
    );
    setUltimaParcelaEditada((prev) => ({ ...prev, [formaId]: null }));
    onChange({ ...proposta, formas: novas });
  };

  const temEntradaConfigurada = useMemo(
    () => (proposta.formas || []).some((f) => f.finalidade === 'entrada'),
    [proposta.formas]
  );

  return (
    <div className="space-y-3">
      {/* 1. Modelos Rápidos (apenas preenchem o construtor universal) */}
      {mostrarModelosRapidos && !bloqueado && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Modelos rápidos (100% editáveis abaixo)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MODELOS_RAPIDOS_PAGAMENTO.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleAplicarModeloRapido(m.id)}
                className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition-all ${
                  proposta.modeloRapidoOrigem === m.id
                    ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                    : 'bg-background border-border hover:border-primary/60 text-foreground'
                }`}
                title={m.descricaoCurta}
              >
                {m.nome}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2. Painel Permanente de Indicadores Financeiros da Composição (Seção 6) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
        <div className="rounded-lg border border-border/80 bg-background/90 px-2.5 py-1.5">
          <span className="text-[10px] text-muted-foreground block">Valor contratado</span>
          <strong className="text-foreground tabular-nums">{formatarCentavos(resumoDist.valorFinalCentavos)}</strong>
        </div>
        <div className="rounded-lg border border-border/80 bg-background/90 px-2.5 py-1.5">
          <span className="text-[10px] text-muted-foreground block">Entrada</span>
          <strong className="text-foreground tabular-nums">{formatarCentavos(resumoDist.valorEntradaCentavos)}</strong>
        </div>
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-2.5 py-1.5">
          <span className="text-[10px] text-emerald-700 dark:text-emerald-400 block">Já recebido</span>
          <strong className="text-emerald-700 dark:text-emerald-300 tabular-nums">
            {formatarCentavos(resumoDist.totalRecebidoCentavos)}
          </strong>
        </div>
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/[0.05] px-2.5 py-1.5">
          <span className="text-[10px] text-blue-700 dark:text-blue-400 block">A receber</span>
          <strong className="text-blue-700 dark:text-blue-300 tabular-nums">
            {formatarCentavos(resumoDist.totalAReceberCentavos)}
          </strong>
        </div>
        <div className="rounded-lg border border-border/80 bg-background/90 px-2.5 py-1.5">
          <span className="text-[10px] text-muted-foreground block">Distribuído</span>
          <strong className="text-foreground tabular-nums">{formatarCentavos(resumoDist.totalDistribuidoCentavos)}</strong>
        </div>
        <div
          className={`rounded-lg border px-2.5 py-1.5 ${
            resumoDist.excedenteCentavos > 0
              ? 'border-rose-500/50 bg-rose-500/10'
              : resumoDist.saldoRestanteCentavos > 0
                ? 'border-amber-500/50 bg-amber-500/10'
                : 'border-emerald-500/40 bg-emerald-500/10'
          }`}
        >
          <span className="text-[10px] text-muted-foreground block">
            {resumoDist.excedenteCentavos > 0 ? 'Excedente' : 'A distribuir'}
          </span>
          <strong
            className={`tabular-nums ${
              resumoDist.excedenteCentavos > 0
                ? 'text-rose-700 dark:text-rose-300'
                : resumoDist.saldoRestanteCentavos > 0
                  ? 'text-amber-800 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {resumoDist.excedenteCentavos > 0
              ? `+${formatarCentavos(resumoDist.excedenteCentavos)}`
              : formatarCentavos(resumoDist.saldoRestanteCentavos)}
          </strong>
        </div>
      </div>

      {/* 3. Barra de Status da Composição + Botão Distribuir Saldo Restante */}
      <div
        className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
          validacao.valido && saldoNaoDistribuido === 0
            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
            : saldoNaoDistribuido < 0
              ? 'bg-rose-500/10 border-rose-500/50 text-rose-800 dark:text-rose-300'
              : 'bg-amber-500/10 border-amber-500/45 text-amber-900 dark:text-amber-300'
        }`}
      >
        <div className="flex items-center gap-2">
          {validacao.valido && saldoNaoDistribuido === 0 ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : saldoNaoDistribuido < 0 ? (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
          )}
          <span className="font-bold">
            {validacao.valido && saldoNaoDistribuido === 0
              ? 'Composição financeira completa'
              : saldoNaoDistribuido > 0
                ? `Falta distribuir ${formatarCentavos(saldoNaoDistribuido)}`
                : saldoNaoDistribuido < 0
                  ? `Excede o total contratado em ${formatarCentavos(Math.abs(saldoNaoDistribuido))} (aprovação bloqueada)`
                  : 'Pendência de validação financeira'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!bloqueado && qtdFormasAutomaticas >= 2 && (
            <select
              value={proposta.regraDistribuicaoAutomatica || 'igualitario_automaticos'}
              onChange={(e) => handleAlterarRegraDistribuicao(e.target.value as RegraDistribuicaoAutomatica)}
              className="h-6 px-2 text-[10.5px] rounded-md bg-background border border-border text-foreground"
              title="Regra de distribuição quando há múltiplas formas em modo automático"
            >
              <option value="igualitario_automaticos">Automáticas: dividir igualmente</option>
              <option value="ultimo_automatico">Automáticas: concentrar na última</option>
            </select>
          )}
          {!bloqueado && saldoNaoDistribuido !== 0 && (
            <button
              type="button"
              onClick={handleDistribuirSaldoRestante}
              className={`text-[11px] font-bold px-2.5 py-1 rounded-md border transition-colors ${
                saldoNaoDistribuido < 0
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-200 hover:bg-rose-500/25'
                  : 'border-primary/50 bg-primary/10 text-primary hover:bg-primary/20'
              }`}
            >
              Distribuir saldo restante
            </button>
          )}
        </div>
      </div>

      {/* 4. Lista de Formas de Pagamento */}
      <div className="space-y-2.5">
        {proposta.formas.map((forma, idx) => {
          const opId = forma._interno?.operadoraId || operadoraPadrao?.id || 'infinitepay';
          const opAtual = operadorasAtivas.find((o) => o.id === opId) || operadoraPadrao;
          const taxaCalc = isMeioCartao(forma.meio)
            ? calcularTaxaCartao(opAtual, forma.quantidadeParcelas, forma.valor, forma.meio === 'cartao_debito')
            : null;
          const distParcelas = distribuirParcelasCentavos(forma.valorCentavos, forma.quantidadeParcelas);
          const resumoDistForma = resumirDistribuicaoParcelas(distParcelas);
          const modoAutoAtivo = isFormaModoAutomatico(forma, proposta);
          const formaTravada = bloqueado || isFormaPagamentoBloqueadaEdicao(forma, Boolean(proposta.aprovada));
          const isEntrada = forma.finalidade === 'entrada';
          const isCronoAberto =
            cronogramaAberto[forma.id] !== undefined
              ? cronogramaAberto[forma.id]
              : forma.quantidadeParcelas > 1 && isMeioComCronogramaParcelas(forma.meio);
          const validCrono = isMeioComCronogramaParcelas(forma.meio)
            ? validarCronogramaDatasForma(forma)
            : null;
          const temDatasManuais = (forma.parcelas || []).some((p) => p.dataEditadaManualmente);
          const idxEditadoRecentemente = ultimaParcelaEditada[forma.id];
          const valorParcialPendente =
            forma.situacao === 'recebido_parcialmente'
              ? Math.max(0, forma.valorCentavos - Math.round(forma.valorRecebidoCentavos || 0))
              : 0;

          return (
            <div
              key={forma.id}
              className={`rounded-xl border p-3 space-y-3 shadow-xs transition-colors ${
                isEntrada && forma.situacao === 'recebido'
                  ? 'border-emerald-500/45 bg-emerald-500/[0.025]'
                  : 'border-border/90 bg-card'
              }`}
            >
              {/* Cabeçalho do Card da Forma */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[200px]">
                  <Badge variant="secondary" className="text-[10px] font-bold">
                    #{idx + 1}
                  </Badge>

                  <select
                    value={forma.meio}
                    disabled={formaTravada}
                    onChange={(e) =>
                      handleAtualizarForma(
                        forma.id,
                        { meio: e.target.value as MeioPagamentoCanonico },
                        { regenerarParcelas: true, recalcularDatasAuto: true }
                      )
                    }
                    className="h-8 px-2 text-xs font-bold rounded-md bg-background border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {MEIOS_DISPONIVEIS.map((m) => (
                      <option key={m.meio} value={m.meio}>
                        {m.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={forma.finalidade || ''}
                    disabled={formaTravada}
                    onChange={(e) =>
                      handleAtualizarForma(forma.id, {
                        finalidade: (e.target.value || null) as FinalidadePagamento | null,
                      })
                    }
                    className="h-8 px-2 text-[11px] rounded-md bg-muted/40 border border-border/70 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    title="Identificação opcional de finalidade (Entrada, Sinal, Complemento, Saldo)"
                  >
                    <option value="">Sem finalidade</option>
                    {(Object.keys(LABELS_FINALIDADE) as FinalidadePagamento[]).map((k) => (
                      <option key={k} value={k}>
                        {LABELS_FINALIDADE[k]}
                      </option>
                    ))}
                  </select>

                  {/* Badge de Situação com código de cores (Verde/Azul/Amarelo/Vermelho) */}
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-semibold ${obterClassesBadgeSituacao(forma.situacao)}`}
                  >
                    {forma.situacao === 'recebido' && isEntrada ? '✓ Entrada quitada' : LABELS_SITUACAO[forma.situacao]}
                  </Badge>

                  {/* Toggle visual Automático vs Manual */}
                  {!formaTravada && (
                    <button
                      type="button"
                      onClick={() => handleAlternarModoValor(forma.id, modoAutoAtivo ? 'manual' : 'automatico')}
                      className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors ${
                        modoAutoAtivo
                          ? 'border-primary/45 bg-primary/10 text-primary hover:bg-primary/20'
                          : 'border-border bg-muted/50 text-muted-foreground hover:text-foreground'
                      }`}
                      title={
                        modoAutoAtivo
                          ? 'Valor calculado automaticamente a partir do saldo restante. Clique para travar como manual.'
                          : 'Valor definido manualmente (preservado em recálculos). Clique para voltar ao automático.'
                      }
                    >
                      {modoAutoAtivo ? (
                        <>
                          <Unlock className="h-2.5 w-2.5" /> Automático
                        </>
                      ) : (
                        <>
                          <Lock className="h-2.5 w-2.5" /> Manual
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black text-primary tabular-nums">
                    {formatarCentavos(forma.valorCentavos)}
                  </span>
                  {proposta.formas.length > 1 && !formaTravada && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoverForma(forma.id)}
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      title="Remover esta forma de pagamento"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Linha de Valor (R$) + Percentual Bidirecional (%) + Modo de Cálculo + Atalhos Rápidos */}
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-5 space-y-1">
                    <Label className="text-[11px] font-semibold">
                      {forma.meio === 'parceria'
                        ? 'Valor compensado (R$)'
                        : forma.meio === 'financiamento_capim'
                          ? 'Valor financiado (R$)'
                          : isEntrada
                            ? 'Valor da entrada (R$)'
                            : 'Valor (R$)'}
                    </Label>
                    <CampoMoedaBRL
                      valueCentavos={forma.valorCentavos}
                      maxCentavos={proposta.valorFinalCentavos}
                      onChangeCentavos={(centavos) =>
                        handleAtualizarForma(
                          forma.id,
                          {
                            valorCentavos: centavos,
                            modoCalculoEntrada: 'valor_fixo',
                            percentualSobreProposta: calcularPercentualPorValorCentavos(
                              centavos,
                              proposta.valorFinalCentavos
                            ),
                          },
                          { regenerarParcelas: true, marcarComoManual: true }
                        )
                      }
                      disabled={formaTravada}
                      className="h-8 text-xs font-bold"
                      data-testid={`forma-valor-${idx}`}
                    />
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <Label className="text-[11px] font-semibold">
                      {isEntrada ? '% da entrada' : '% do total'}
                    </Label>
                    <CampoPercentualBR
                      valuePercentual={
                        forma.modoCalculoEntrada === 'percentual' &&
                        typeof forma.percentualSobreProposta === 'number'
                          ? forma.percentualSobreProposta
                          : calcularPercentualPorValorCentavos(forma.valorCentavos, proposta.valorFinalCentavos)
                      }
                      maxPercentual={100}
                      onChangePercentual={(perc) => handleAplicarPercentualForma(forma.id, perc)}
                      disabled={formaTravada || proposta.valorFinalCentavos <= 0}
                      className="h-8 text-xs font-bold"
                      data-testid={`forma-percentual-${idx}`}
                    />
                  </div>

                  {!formaTravada && (
                    <div className="sm:col-span-4 space-y-1">
                      <Label className="text-[10.5px] text-muted-foreground block">
                        Ao mudar total/desconto
                      </Label>
                      <div className="grid grid-cols-2 rounded-md border border-border overflow-hidden bg-muted/30 p-0.5 gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleAlterarModoCalculoEntrada(forma.id, 'percentual')}
                          className={`h-7 text-[10px] font-semibold rounded transition-colors ${
                            forma.modoCalculoEntrada === 'percentual'
                              ? 'bg-primary text-primary-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                          title="Entrada por percentual: mantém o % escolhido e recalcula o valor em R$ quando o total da proposta mudar."
                          data-testid={`forma-modo-percentual-${idx}`}
                        >
                          Manter %
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAlterarModoCalculoEntrada(forma.id, 'valor_fixo')}
                          className={`h-7 text-[10px] font-semibold rounded transition-colors ${
                            forma.modoCalculoEntrada !== 'percentual'
                              ? 'bg-primary text-primary-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                          title="Entrada por valor fixo: mantém o valor em R$ fixo e atualiza o % correspondente quando o total mudar."
                          data-testid={`forma-modo-fixo-${idx}`}
                        >
                          Valor fixo
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {!formaTravada && (
                  <div className="flex flex-wrap items-center gap-1">
                    {ATALHOS_PERCENTUAIS.map((perc) => {
                      const percAtual =
                        forma.modoCalculoEntrada === 'percentual' &&
                        typeof forma.percentualSobreProposta === 'number'
                          ? forma.percentualSobreProposta
                          : calcularPercentualPorValorCentavos(forma.valorCentavos, proposta.valorFinalCentavos);
                      const ativo = Math.abs(percAtual - perc) < 0.01 && forma.valorCentavos > 0;
                      return (
                        <button
                          key={perc}
                          type="button"
                          onClick={() => handleAplicarPercentualForma(forma.id, perc)}
                          className={`text-[10.5px] font-semibold px-2 py-1 rounded-md border transition-colors ${
                            ativo
                              ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                              : 'border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/50 text-foreground'
                          }`}
                          data-testid={`atalho-perc-${idx}-${perc}`}
                        >
                          {perc}%
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => handlePreencherSaldoNaForma(forma.id)}
                      className="text-[10.5px] font-bold px-2.5 py-1 rounded-md border border-primary/45 bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      data-testid={`btn-preencher-saldo-${idx}`}
                    >
                      Preencher saldo restante
                    </button>
                  </div>
                )}
              </div>

              {/* A. PIX ou DINHEIRO (incluindo Entrada Quitada por padrão 100% editável) */}
              {(forma.meio === 'pix' || forma.meio === 'dinheiro') && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Situação do pagamento</Label>
                      <select
                        value={forma.situacao}
                        disabled={formaTravada}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, {
                            situacao: e.target.value as SituacaoPagamentoCanonico,
                          })
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {SITUACOES_POR_MEIO[forma.meio].map((s) => (
                          <option key={s} value={s}>
                            {s === 'recebido' ? 'Recebido / Quitado' : LABELS_SITUACAO[s]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Data de vencimento</Label>
                      <Input
                        type="date"
                        disabled={formaTravada}
                        value={forma.dataPrevista || ''}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { dataPrevista: e.target.value || null, prazoTipo: 'data_fixa', prazoDiasCorridos: null },
                            { regenerarParcelas: true, recalcularDatasAuto: true }
                          )
                        }
                        className="h-8 text-xs"
                      />
                    </div>

                    {(forma.situacao === 'recebido' || forma.situacao === 'recebido_parcialmente') && (
                      <div className="space-y-1">
                        <Label className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          Data efetiva do recebimento
                        </Label>
                        <Input
                          type="date"
                          disabled={formaTravada}
                          value={forma.dataRecebimento || obterHojeIso()}
                          onChange={(e) =>
                            handleAtualizarForma(forma.id, { dataRecebimento: e.target.value || null })
                          }
                          className="h-8 text-xs"
                        />
                      </div>
                    )}

                    <div className="space-y-1">
                      <Label className="text-[11px] flex items-center gap-1">
                        <Landmark className="h-3 w-3 text-muted-foreground" />
                        Conta financeira de destino
                      </Label>
                      <select
                        value={forma.contaFinanceiraId || ''}
                        disabled={formaTravada}
                        onChange={(e) => {
                          const cid = e.target.value || null;
                          const contaSel = contasRecebimentoAtivas.find((c) => c.id === cid);
                          handleAtualizarForma(forma.id, {
                            contaFinanceiraId: cid,
                            contaFinanceiraNome: contaSel?.nome || null,
                          });
                        }}
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        <option value="">
                          {contasRecebimentoAtivas.length > 0
                            ? 'Selecione a conta (nenhuma padrão)'
                            : 'Nenhuma conta V4 cadastrada'}
                        </option>
                        {contasRecebimentoAtivas.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome} ({c.instituicao || c.tipo})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {forma.situacao === 'recebido_parcialmente' && (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                          Valor efetivamente recebido (R$)
                        </Label>
                        <CampoMoedaBRL
                          valueCentavos={forma.valorRecebidoCentavos || 0}
                          maxCentavos={Math.max(0, forma.valorCentavos - 1)}
                          disabled={formaTravada}
                          onChangeCentavos={(cent) =>
                            handleAtualizarForma(forma.id, { valorRecebidoCentavos: cent })
                          }
                          className="h-8 text-xs font-bold"
                        />
                      </div>
                      <div className="text-xs text-amber-900 dark:text-amber-200 pb-1">
                        Saldo pendente desta forma:{' '}
                        <strong className="tabular-nums">{formatarCentavos(valorParcialPendente)}</strong>
                      </div>
                    </div>
                  )}

                  {isEntrada && forma.situacao === 'recebido' && !proposta.aprovada && (
                    <div className="text-[10.5px] text-emerald-800 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>
                        Entrada marcada como <strong>Recebida / Quitada</strong> (configuração inicial editável — será confirmada ao aprovar o orçamento, sem conciliação bancária automática).
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10.5px] text-muted-foreground">Observações desta forma (opcional)</Label>
                      <Input
                        disabled={formaTravada}
                        placeholder="Ex: Comprovante PIX conferido na recepção"
                        value={forma.observacoes || ''}
                        onChange={(e) => handleAtualizarForma(forma.id, { observacoes: e.target.value })}
                        className="h-7 text-xs"
                      />
                    </div>
                    {forma.situacao !== 'recebido' && (
                      <div className="space-y-1">
                        <Label className="text-[10.5px] text-muted-foreground">Ou prazo em dias corridos</Label>
                        <Input
                          type="number"
                          min="0"
                          disabled={formaTravada}
                          placeholder="Ex: 30 dias"
                          value={forma.prazoDiasCorridos ?? ''}
                          onChange={(e) => {
                            const dias = e.target.value ? Math.max(0, parseInt(e.target.value, 10)) : null;
                            handleAtualizarForma(
                              forma.id,
                              {
                                prazoTipo: dias ? 'dias_corridos' : 'data_fixa',
                                prazoDiasCorridos: dias,
                                dataPrevista: dias ? somarDiasCorridosIso(obterHojeIso(), dias) : forma.dataPrevista,
                              },
                              { regenerarParcelas: true, recalcularDatasAuto: true }
                            );
                          }}
                          className="h-7 text-xs"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* B. CARTÃO DE CRÉDITO (1 a 24x) */}
              {isMeioCartao(forma.meio) && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Parcelas (1 a 24x)</Label>
                      <select
                        value={forma.quantidadeParcelas}
                        disabled={formaTravada}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { quantidadeParcelas: Math.max(1, Math.min(24, Number(e.target.value))) },
                            { regenerarParcelas: true }
                          )
                        }
                        className="w-full h-8 px-2 text-xs font-semibold rounded-md bg-background border border-border"
                      >
                        {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}x {n === 1 ? '(à vista)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Situação da transação</Label>
                      <select
                        value={forma.situacao}
                        disabled={formaTravada}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, {
                            situacao: e.target.value as SituacaoPagamentoCanonico,
                            transacaoConfirmada:
                              e.target.value === 'autorizado' || e.target.value === 'liquidado_operadora',
                          })
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {SITUACOES_POR_MEIO[forma.meio].map((s) => (
                          <option key={s} value={s}>
                            {LABELS_SITUACAO[s]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Data da transação</Label>
                      <Input
                        type="date"
                        disabled={formaTravada}
                        value={forma.dataPrevista || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { dataPrevista: e.target.value || null })
                        }
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Liquidação na clínica</Label>
                      <Input
                        type="date"
                        disabled={formaTravada}
                        value={forma.previsaoLiquidacao || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { previsaoLiquidacao: e.target.value || null })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center p-2 rounded-lg bg-muted/35 border border-border/60 text-[11px]">
                    <div>
                      <span className="text-muted-foreground">Parcelamento paciente: </span>
                      <strong className="text-foreground">{resumoDistForma}</strong>
                      <span className="text-muted-foreground block text-[10px]">
                        Fatura do cartão do paciente (distinto da data de liquidação pela operadora na clínica)
                      </span>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2">
                      <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold">
                        Operadora (interno):
                      </span>
                      <select
                        value={opId}
                        disabled={formaTravada}
                        onChange={(e) => {
                          const opSel = operadorasAtivas.find((o) => o.id === e.target.value);
                          const c = calcularTaxaCartao(
                            opSel,
                            forma.quantidadeParcelas,
                            forma.valor,
                            forma.meio === 'cartao_debito'
                          );
                          handleAtualizarForma(forma.id, {
                            _interno: {
                              operadoraId: e.target.value,
                              operadoraNome: opSel?.nome || e.target.value,
                              taxaEstimadaPercentual: c.taxaPercentual,
                              taxaEstimadaCentavos: reaisParaCentavos(c.taxaValor),
                              valorLiquidoEstimadoCentavos: reaisParaCentavos(c.valorLiquido),
                            },
                          });
                        }}
                        className="h-7 px-2 text-[11px] rounded-md bg-background border border-amber-500/40"
                      >
                        {operadorasAtivas.map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.nome}{' '}
                            {taxaCalc
                              ? `(${calcularTaxaCartao(op, forma.quantidadeParcelas, forma.valor, forma.meio === 'cartao_debito').taxaPercentual}%)`
                              : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* C. PIX PARCELADO OU BOLETO PARCELADO — GERADOR INTELIGENTE DE DATAS (Seção 5) */}
              {isMeioComCronogramaParcelas(forma.meio) && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Qtd. parcelas</Label>
                      <Input
                        type="number"
                        min="1"
                        max="36"
                        disabled={formaTravada}
                        value={forma.quantidadeParcelas}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { quantidadeParcelas: Math.max(1, Math.min(36, parseInt(e.target.value || '1', 10))) },
                            { regenerarParcelas: true }
                          )
                        }
                        className="h-8 text-xs font-bold"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Referência de datas</Label>
                      <select
                        value={forma.referenciaDataVencimento || 'primeira_parcela'}
                        disabled={formaTravada}
                        onChange={(e) => {
                          const ref = e.target.value as ReferenciaDataVencimento;
                          handleAtualizarForma(
                            forma.id,
                            {
                              referenciaDataVencimento: ref,
                              dataPrevista:
                                ref === 'data_entrada' && dataEntradaDaProposta
                                  ? dataEntradaDaProposta
                                  : forma.dataPrevista || obterHojeIso(),
                            },
                            { regenerarParcelas: true, recalcularDatasAuto: true }
                          );
                        }}
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        <option value="primeira_parcela">Data da 1ª parcela</option>
                        <option value="data_entrada">Data da entrada</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">
                        {forma.referenciaDataVencimento === 'data_entrada'
                          ? 'Data da entrada (ref.)'
                          : '1º vencimento'}
                      </Label>
                      <Input
                        type="date"
                        disabled={formaTravada}
                        value={
                          forma.referenciaDataVencimento === 'data_entrada'
                            ? dataEntradaDaProposta || forma.dataPrevista || ''
                            : forma.dataPrevista || ''
                        }
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            {
                              dataPrevista: e.target.value || null,
                              diaVencimento: e.target.value ? Number(e.target.value.split('-')[2]) : null,
                            },
                            { regenerarParcelas: true, recalcularDatasAuto: true }
                          )
                        }
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Periodicidade</Label>
                      <select
                        value={forma.frequencia === 'quinzenal' ? 'a_cada_15_dias' : forma.frequencia || 'mensal'}
                        disabled={formaTravada}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            {
                              frequencia: e.target.value as FrequenciaParcelas,
                              prazoTipo: e.target.value === 'mensal' ? 'mensal' : 'data_fixa',
                            },
                            { regenerarParcelas: true, recalcularDatasAuto: e.target.value !== 'manual' }
                          )
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {FREQUENCIAS_DISPONIVEIS.map((fr) => (
                          <option key={fr} value={fr}>
                            {LABELS_FREQUENCIA_PARCELAS[fr]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Opções adicionais de cronograma: intervalo personalizado + conta + dia útil */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                    {forma.frequencia === 'personalizado_dias' && (
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold text-primary">Intervalo em dias</Label>
                        <Input
                          type="number"
                          min="1"
                          max="365"
                          disabled={formaTravada}
                          value={forma.intervaloDiasPersonalizado ?? 15}
                          onChange={(e) =>
                            handleAtualizarForma(
                              forma.id,
                              { intervaloDiasPersonalizado: Math.max(1, Math.min(365, parseInt(e.target.value || '1', 10))) },
                              { regenerarParcelas: true, recalcularDatasAuto: true }
                            )
                          }
                          className="h-8 text-xs font-bold"
                        />
                      </div>
                    )}

                    <div className="space-y-1">
                      <Label className="text-[11px]">Conta financeira (padrão das parcelas)</Label>
                      <select
                        value={forma.contaFinanceiraId || ''}
                        disabled={formaTravada}
                        onChange={(e) => {
                          const cid = e.target.value || null;
                          const contaSel = contasRecebimentoAtivas.find((c) => c.id === cid);
                          handleAtualizarForma(forma.id, {
                            contaFinanceiraId: cid,
                            contaFinanceiraNome: contaSel?.nome || null,
                          });
                        }}
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        <option value="">Usar conta padrão V4 (se houver)</option>
                        {contasRecebimentoAtivas.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground pb-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        disabled={formaTravada}
                        checked={Boolean(forma.deslocarParaDiaUtil)}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { deslocarParaDiaUtil: e.target.checked },
                            { regenerarParcelas: true, recalcularDatasAuto: true }
                          )
                        }
                        className="h-3.5 w-3.5 rounded border-border accent-primary"
                      />
                      <span>Mover fim de semana p/ dia útil</span>
                    </label>
                  </div>

                  {/* Alertas de vencimentos duplicados ou fora de ordem */}
                  {validCrono?.temAvisos && (
                    <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-2.5 space-y-1.5 text-[11px] text-amber-900 dark:text-amber-200">
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                        Atenção no cronograma de vencimentos:
                      </div>
                      {validCrono.avisos.map((av, i) => (
                        <div key={i}>• {av}</div>
                      ))}
                      {!formaTravada && (
                        <label className="flex items-center gap-1.5 pt-1 font-semibold cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(forma.confirmarExcecoesCronograma)}
                            onChange={(e) =>
                              handleAtualizarForma(forma.id, { confirmarExcecoesCronograma: e.target.checked })
                            }
                            className="h-3.5 w-3.5 rounded accent-amber-600"
                          />
                          <span>Confirmo estas datas excepcionais conforme combinado com o paciente</span>
                        </label>
                      )}
                    </div>
                  )}

                  {/* Cronograma completo editável */}
                  <div className="rounded-lg border border-border/70 bg-muted/20 overflow-hidden">
                    <div className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 bg-muted/30">
                      <button
                        type="button"
                        onClick={() =>
                          setCronogramaAberto((prev) => ({ ...prev, [forma.id]: !isCronoAberto }))
                        }
                        className="flex items-center gap-1.5 text-[11px] font-semibold hover:text-primary transition-colors"
                      >
                        <Calendar className="h-3.5 w-3.5 text-primary" />
                        <span>Cronograma de vencimentos ({resumoDistForma})</span>
                        {isCronoAberto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>

                      {!formaTravada && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRecalcularTodasDatas(forma.id)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border border-border bg-background hover:border-primary/50 hover:text-primary"
                            title="Recalcular todas as datas de parcelas não recebidas"
                          >
                            <RefreshCw className="h-2.5 w-2.5" /> Recalcular todas
                          </button>
                          {temDatasManuais && (
                            <button
                              type="button"
                              onClick={() => handleRestaurarDatasAutomaticas(forma.id)}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
                              title="Restaurar todas as datas automáticas das parcelas pendentes"
                            >
                              <RotateCcw className="h-2.5 w-2.5" /> Restaurar automáticas
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isCronoAberto && (
                      <div className="p-2 border-t border-border/60 space-y-1.5 max-h-64 overflow-y-auto">
                        {forma.parcelas.map((parc, pIdx) => {
                          const parcPaga = parc.situacao === 'recebido';
                          return (
                            <div
                              key={parc.id}
                              className="grid grid-cols-12 gap-1.5 items-center text-[11px] bg-background p-1.5 rounded-md border border-border/60"
                            >
                              <div className="col-span-3 sm:col-span-2 flex items-center gap-1">
                                <span className="font-bold text-muted-foreground">
                                  {parc.numero}/{parc.totalParcelas}
                                </span>
                                <span
                                  className={`text-[9px] px-1 py-0.2 rounded font-semibold ${
                                    parc.dataEditadaManualmente
                                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                                      : 'bg-primary/10 text-primary border border-primary/20'
                                  }`}
                                  title={
                                    parc.dataEditadaManualmente
                                      ? 'Data editada manualmente (preservada em recálculos)'
                                      : 'Data gerada automaticamente'
                                  }
                                >
                                  {parc.dataEditadaManualmente ? 'Manual' : 'Auto'}
                                </span>
                              </div>

                              <div className="col-span-5 sm:col-span-4 space-y-0.5">
                                <Input
                                  type="date"
                                  disabled={formaTravada || parcPaga}
                                  value={parc.dataVencimento || ''}
                                  onChange={(e) =>
                                    handleEditarParcela(forma.id, pIdx, { dataVencimento: e.target.value })
                                  }
                                  className="h-7 text-[11px] px-1.5"
                                />
                                {!formaTravada &&
                                  idxEditadoRecentemente === pIdx &&
                                  pIdx < forma.parcelas.length - 1 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRecalcularPosteriores(forma.id, pIdx)}
                                      className="text-[9.5px] font-semibold text-primary hover:underline block"
                                    >
                                      Recalcular posteriores a {formatarDataIsoParaBr(parc.dataVencimento)}
                                    </button>
                                  )}
                              </div>

                              <div className="col-span-4 sm:col-span-3">
                                <CampoMoedaBRL
                                  valueCentavos={parc.valorCentavos}
                                  onChangeCentavos={(centavos) =>
                                    handleEditarParcela(forma.id, pIdx, { valorCentavos: centavos })
                                  }
                                  mostrarPrefixo={false}
                                  disabled={formaTravada || parcPaga}
                                  className="h-7 text-[11px] px-1.5 font-semibold"
                                />
                              </div>

                              <div className="col-span-12 sm:col-span-3">
                                <select
                                  value={parc.situacao}
                                  disabled={formaTravada}
                                  onChange={(e) =>
                                    handleEditarParcela(forma.id, pIdx, {
                                      situacao: e.target.value as SituacaoPagamentoCanonico,
                                    })
                                  }
                                  className={`w-full h-7 text-[10px] px-1.5 rounded-md border font-semibold ${obterClassesBadgeSituacao(parc.situacao)}`}
                                >
                                  {SITUACOES_POR_MEIO[forma.meio].map((s) => (
                                    <option key={s} value={s} className="bg-background text-foreground">
                                      {LABELS_SITUACAO[s]}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* D. PARCERIA */}
              {forma.meio === 'parceria' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Identificação do parceiro</Label>
                      <Input
                        disabled={formaTravada}
                        placeholder="Ex: Nome / Instagram / Empresa"
                        value={forma.parceiroIdentificacao || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { parceiroIdentificacao: e.target.value })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Prazo de cumprimento</Label>
                      <Input
                        type="date"
                        disabled={formaTravada}
                        value={forma.prazoCumprimento || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { prazoCumprimento: e.target.value || null })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Situação da parceria</Label>
                      <select
                        value={forma.situacao}
                        disabled={formaTravada}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { situacao: e.target.value as SituacaoPagamentoCanonico })
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {SITUACOES_POR_MEIO.parceria.map((s) => (
                          <option key={s} value={s}>
                            {LABELS_SITUACAO[s]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Descrição do acordo</Label>
                    <Input
                      disabled={formaTravada}
                      placeholder="Ex: Divulgação em redes sociais / permuta acordada"
                      value={forma.descricaoAcordo || ''}
                      onChange={(e) =>
                        handleAtualizarForma(forma.id, { descricaoAcordo: e.target.value })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <p className="text-[10px] text-purple-700 dark:text-purple-300 bg-purple-500/10 border border-purple-500/20 rounded-md px-2.5 py-1">
                    Compensação por parceria (não monetária): não gera recebimento bancário fictício.
                  </p>
                </div>
              )}

              {/* E. FINANCIAMENTO CAPIM */}
              {forma.meio === 'financiamento_capim' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Situação da aprovação</Label>
                      <select
                        value={forma.situacao}
                        disabled={formaTravada}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { situacao: e.target.value as SituacaoPagamentoCanonico })
                        }
                        className="w-full h-8 px-2 text-xs rounded-md bg-background border border-border"
                      >
                        {SITUACOES_POR_MEIO.financiamento_capim.map((s) => (
                          <option key={s} value={s}>
                            {LABELS_SITUACAO[s]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Parcelas (paciente x Capim)</Label>
                      <Input
                        type="number"
                        min="1"
                        max="36"
                        disabled={formaTravada}
                        value={forma.quantidadeParcelas || ''}
                        onChange={(e) =>
                          handleAtualizarForma(
                            forma.id,
                            { quantidadeParcelas: Math.max(1, parseInt(e.target.value || '1', 10)) },
                            { regenerarParcelas: true }
                          )
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Previsão de repasse à clínica</Label>
                      <Input
                        type="date"
                        disabled={formaTravada}
                        value={forma.previsaoRepasse || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { previsaoRepasse: e.target.value || null })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Condições contratadas</Label>
                      <Input
                        disabled={formaTravada}
                        placeholder="Ex: Contrato Capim aprovado com repasse D+3"
                        value={forma.condicoesContratadas || ''}
                        onChange={(e) =>
                          handleAtualizarForma(forma.id, { condicoesContratadas: e.target.value })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    {forma.situacao === 'repasse_recebido' && (
                      <div className="space-y-1">
                        <Label className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          Repasse efetivamente recebido (R$)
                        </Label>
                        <CampoMoedaBRL
                          valueCentavos={forma.repasseRecebidoCentavos ?? forma.valorCentavos}
                          onChangeCentavos={(centavos) =>
                            handleAtualizarForma(forma.id, { repasseRecebidoCentavos: centavos })
                          }
                          disabled={formaTravada}
                          className="h-8 text-xs"
                        />
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-blue-700 dark:text-blue-300 bg-blue-500/10 border border-blue-500/20 rounded-md px-2.5 py-1">
                    O cronograma de parcelas do paciente é perante a financeira Capim; somente "Repasse recebido" contabiliza liquidação na conta da clínica.
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 5. Botões Adicionar Forma / Adicionar Entrada */}
      {!bloqueado && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {!temEntradaConfigurada && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleAdicionarForma('pix', 'entrada')}
                className="text-xs font-semibold gap-1.5 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
              >
                <Wallet className="h-3.5 w-3.5" />
                + Adicionar Entrada (PIX quitada)
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleAdicionarForma(saldoNaoDistribuido > 0 ? 'pix_parcelado' : 'cartao_credito')}
              className="text-xs font-semibold gap-1.5 border-dashed border-primary/50 text-primary hover:bg-primary/5"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar Forma de Pagamento
              {saldoNaoDistribuido > 0 && (
                <span className="text-[10px] opacity-80">
                  (preenche saldo: {formatarCentavos(saldoNaoDistribuido)})
                </span>
              )}
            </Button>
          </div>

          {!compacto && (
            <span className="text-[11px] text-muted-foreground">
              {proposta.formas.length} {proposta.formas.length === 1 ? 'forma configurada' : 'formas configuradas'}
            </span>
          )}
        </div>
      )}

      {/* 6. Erros de validação em tempo real */}
      {!validacao.valido && (
        <div className="rounded-lg border border-rose-500/45 bg-rose-500/10 p-2.5 space-y-1 text-xs text-rose-700 dark:text-rose-300">
          {validacao.erros.map((err, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* 7. Observações adicionais (sem alterar valores oficiais) */}
      {!compacto && (
        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground">
            Observações comerciais adicionais (opcional — não altera valores oficiais)
          </Label>
          <Input
            disabled={bloqueado}
            placeholder="Ex: Condição válida para fechamento na avaliação"
            value={proposta.observacoesAdicionais || ''}
            onChange={(e) => onChange({ ...proposta, observacoesAdicionais: e.target.value })}
            className="h-8 text-xs"
          />
        </div>
      )}

      {/* 8. Seção recolhível: Simulação Financeira Interna (Req 12) */}
      {mostrarSimulacaoInterna && <SimulacaoFinanceiraInterna proposta={proposta} />}
    </div>
  );
};

export default ConstrutorPagamentoUniversal;
