/**
 * ConstrutorPagamentoUniversal (V4.2.2 — Redesign Minimalista & Mobile-First)
 *
 * Princípios:
 * - A complexidade permanece 100% no motor financeiro determinístico (`composicaoFinanceira.ts`).
 * - A interface exibe somente os campos relevantes para a modalidade escolhida.
 * - Configurações técnicas (taxas, maquininha, finalidade, distribuição manual, NSU,
 *   conta V4 manual, observações, dia útil) ficam organizadas na seção recolhível
 *   "Configurações avançadas".
 * - Cronograma de parcelas inicia recolhido exibindo resumo claro ("4 parcelas de R$ 750,00")
 *   com botão "Ver vencimentos" para edição individual completa.
 * - Preserva integralmente todos os `data-testid` e regras das versões V4.1.0, V4.1.1 e V4.2.1.
 */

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
  Calendar,
  Lock,
  RotateCcw,
  RefreshCw,
  Settings2,
  Layers,
  Split,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useMaquinasCartao } from '@/hooks/useMaquinasCartao';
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
  LABELS_FINALIDADE,
  LABELS_SITUACAO,
  LABELS_FREQUENCIA_PARCELAS,
  SITUACOES_POR_MEIO,
  formatarCentavos,
  formatarDataIsoParaBr,
  criarFormaPagamento,
  gerarParcelasForma,
  recalcularPropostaComercial,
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
  adicionarMesesCalendarioIso,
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

type ModalidadeRapidaId =
  | 'pix_a_vista'
  | 'cartao_credito'
  | 'pix_parcelado'
  | 'boleto_parcelado'
  | 'dinheiro'
  | 'financiamento_capim'
  | 'parceria'
  | 'entrada_parcelado'
  | 'combinar';

const MODALIDADES_PRINCIPAIS: Array<{
  id: ModalidadeRapidaId;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'pix_a_vista', label: 'PIX à vista', icon: <QrCode className="h-3.5 w-3.5" /> },
  { id: 'cartao_credito', label: 'Cartão de crédito', icon: <CreditCard className="h-3.5 w-3.5" /> },
  { id: 'pix_parcelado', label: 'PIX parcelado', icon: <QrCode className="h-3.5 w-3.5" /> },
  { id: 'boleto_parcelado', label: 'Boleto parcelado', icon: <FileText className="h-3.5 w-3.5" /> },
  { id: 'dinheiro', label: 'Dinheiro', icon: <Banknote className="h-3.5 w-3.5" /> },
  { id: 'financiamento_capim', label: 'Capim', icon: <Building2 className="h-3.5 w-3.5" /> },
  { id: 'parceria', label: 'Parceria', icon: <Handshake className="h-3.5 w-3.5" /> },
  { id: 'entrada_parcelado', label: 'Entrada + parcelado', icon: <Split className="h-3.5 w-3.5" /> },
  { id: 'combinar', label: 'Combinar formas', icon: <Layers className="h-3.5 w-3.5" /> },
];

const MEIOS_SELECT: Array<{ meio: MeioPagamentoCanonico; label: string }> = [
  { meio: 'pix', label: 'PIX' },
  { meio: 'pix_parcelado', label: 'PIX Parcelado' },
  { meio: 'cartao_credito', label: 'Cartão de Crédito (até 24x)' },
  { meio: 'boleto_parcelado', label: 'Boleto Parcelado' },
  { meio: 'dinheiro', label: 'Dinheiro' },
  { meio: 'parceria', label: 'Parceria' },
  { meio: 'financiamento_capim', label: 'Financiamento Capim' },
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

function detectarModalidadeAtiva(proposta: PropostaComercialCanonica): ModalidadeRapidaId {
  const formas = proposta.formas || [];
  if (formas.length >= 3) return 'combinar';
  if (formas.length === 2) {
    const temEntrada = formas.some((f) => f.finalidade === 'entrada');
    return temEntrada ? 'entrada_parcelado' : 'combinar';
  }
  const f = formas[0];
  if (!f) return 'pix_a_vista';
  if (f.meio === 'pix') return 'pix_a_vista';
  if (f.meio === 'cartao_credito' || f.meio === 'cartao_debito') return 'cartao_credito';
  if (f.meio === 'pix_parcelado') return 'pix_parcelado';
  if (f.meio === 'boleto_parcelado') return 'boleto_parcelado';
  if (f.meio === 'dinheiro') return 'dinheiro';
  if (f.meio === 'financiamento_capim') return 'financiamento_capim';
  if (f.meio === 'parceria') return 'parceria';
  return 'pix_a_vista';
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
  const { operadorasAtivas: maquinas, operadoraPadrao: maquinaPadrao } = useMaquinasCartao();
  const { contasAtivas, obterResolucaoPadraoParaMeio } = useContasFinanceirasV4();

  const [cronogramaAberto, setCronogramaAberto] = useState<Record<string, boolean>>({});
  const [avancadasAberto, setAvancadasAberto] = useState(false);
  const [seletorModalidadeAberto, setSeletorModalidadeAberto] = useState(false);

  const modoLeituraEfetivo = somenteLeitura || Boolean(proposta.aprovada);
  const modalidadeAtiva = useMemo(() => detectarModalidadeAtiva(proposta), [proposta]);

  const valorTotalFinal = Math.max(0, Math.round(proposta.valorFinalCentavos));
  const resumoDistribuicao = useMemo(() => calcularResumoDistribuicaoProposta(proposta), [proposta]);
  const saldoRestanteCentavos = resumoDistribuicao.saldoRestanteCentavos;
  const excedenteCentavos = resumoDistribuicao.excedenteCentavos;

  const validacao = useMemo(
    () =>
      validarPropostaComercial(proposta, {
        valorFinalOrcamentoCentavos: valorBaseOrcamentoCentavos,
        exigirConfirmacaoDescontoElevado: false,
        ignorarDivergenciaBaseSeAprovada: true,
      }),
    [proposta, valorBaseOrcamentoCentavos]
  );

  const resolverContaPadraoForma = (meio: MeioPagamentoCanonico) => {
    if (meio === 'parceria') return { contaFinanceiraId: null, contaFinanceiraNome: null };
    const res = obterResolucaoPadraoParaMeio(meio);
    if (!res?.contaRecebimentoId) return { contaFinanceiraId: null, contaFinanceiraNome: null };
    const conta = contasAtivas.find((c) => c.id === res.contaRecebimentoId && c.ativa);
    if (!conta) return { contaFinanceiraId: null, contaFinanceiraNome: null };
    return { contaFinanceiraId: conta.id, contaFinanceiraNome: conta.nome };
  };

  const emitirProposta = (proxima: PropostaComercialCanonica, redistribuir = true) => {
    if (modoLeituraEfetivo) return;
    const base = redistribuir
      ? redistribuirSaldoAutomatico(proxima)
      : recalcularPropostaComercial(proxima);
    const comTitulo = atualizarTituloAutomaticoSeElegivel(base);
    onChange(comTitulo);
  };

  // === BLOCO 2: Seleção em 1 clique de "Como o paciente vai pagar?" ===
  const handleSelecionarModalidade = (modId: ModalidadeRapidaId) => {
    if (modoLeituraEfetivo) return;
    const hoje = obterHojeIso();
    const proxMes = adicionarMesesCalendarioIso(hoje, 1);
    const total = valorTotalFinal;

    if (modId === 'combinar') {
      // Se já tem >=2 formas, apenas mantém em modo combinação; senão abre com 2 formas (PIX + Cartão)
      if (proposta.formas.length >= 2) {
        const ajustadas = proposta.formas.map((f, i) => (i === 0 ? { ...f, finalidade: null } : f));
        emitirProposta({ ...proposta, formas: ajustadas }, true);
        return;
      }
      const metade = Math.round(total / 2);
      const contaPix = resolverContaPadraoForma('pix');
      const f1 = criarFormaPagamento({
        meio: 'pix',
        finalidade: null,
        modoValor: 'manual',
        valorCentavos: metade,
        situacao: 'a_vencer',
        dataPrevista: hoje,
        ...contaPix,
      });
      const f2 = criarFormaPagamento({
        meio: 'cartao_credito',
        finalidade: null,
        modoValor: 'automatico',
        valorCentavos: Math.max(0, total - metade),
        quantidadeParcelas: 4,
        _interno: maquinaPadrao
          ? { operadoraId: maquinaPadrao.id, operadoraNome: maquinaPadrao.nome }
          : null,
      });
      emitirProposta({ ...proposta, formas: [f1, f2], formaSaldoId: f2.id }, true);
      return;
    }

    if (modId === 'entrada_parcelado') {
      // 40% de entrada quitada por padrão + restante automático em 4x PIX parcelado (tudo editável!)
      const entradaCent = Math.round(total * 0.4);
      const restanteCent = Math.max(0, total - entradaCent);
      const contaPix = resolverContaPadraoForma('pix');
      const fEnt = criarFormaPagamento({
        meio: 'pix',
        finalidade: 'entrada',
        modoValor: 'manual',
        valorCentavos: entradaCent,
        situacao: 'recebido',
        dataPrevista: hoje,
        dataRecebimento: hoje,
        ...contaPix,
      });
      fEnt.percentualSobreProposta = 40;
      fEnt.modoCalculoEntrada = 'percentual';

      const fRest = criarFormaPagamento({
        meio: 'pix_parcelado',
        finalidade: 'saldo',
        modoValor: 'automatico',
        valorCentavos: restanteCent,
        quantidadeParcelas: 4,
        frequencia: 'mensal',
        dataPrevista: proxMes,
        situacao: 'a_vencer',
        ...contaPix,
      });
      emitirProposta({ ...proposta, formas: [fEnt, fRest], formaSaldoId: fRest.id }, true);
      return;
    }

    const meioMapa: Record<Exclude<ModalidadeRapidaId, 'entrada_parcelado' | 'combinar'>, MeioPagamentoCanonico> = {
      pix_a_vista: 'pix',
      cartao_credito: 'cartao_credito',
      pix_parcelado: 'pix_parcelado',
      boleto_parcelado: 'boleto_parcelado',
      dinheiro: 'dinheiro',
      financiamento_capim: 'financiamento_capim',
      parceria: 'parceria',
    };
    const meio = meioMapa[modId];
    const conta = resolverContaPadraoForma(meio);
    const qtdInicial =
      meio === 'cartao_credito' ? 10 : meio === 'pix_parcelado' || meio === 'boleto_parcelado' ? 4 : 1;

    const formaUnica = criarFormaPagamento({
      meio,
      finalidade: null,
      modoValor: 'automatico',
      valorCentavos: total,
      quantidadeParcelas: qtdInicial,
      frequencia: qtdInicial > 1 ? 'mensal' : 'unico',
      dataPrevista: qtdInicial > 1 ? proxMes : hoje,
      situacao: isMeioPagamentoDiretoClinica(meio) ? 'a_vencer' : undefined,
      ...conta,
      _interno:
        isMeioCartao(meio) && maquinaPadrao
          ? { operadoraId: maquinaPadrao.id, operadoraNome: maquinaPadrao.nome }
          : null,
    });

    emitirProposta({ ...proposta, formas: [formaUnica], formaSaldoId: formaUnica.id }, true);
  };

  // === Handlers de edição das formas (100% determinísticos) ===
  const atualizarForma = (
    formaId: string,
    patch: Partial<FormaPagamentoComposicao>,
    opcoes?: {
      regenerarParcelas?: boolean;
      recalcularDatas?: boolean;
      redistribuirSaldo?: boolean;
      marcarComoManual?: boolean;
    }
  ) => {
    if (modoLeituraEfetivo) return;
    const hojeIso = obterHojeIso();
    const entradaRefIso =
      proposta.formas.find((x) => x.finalidade === 'entrada')?.dataPrevista ||
      proposta.formas.find((x) => x.finalidade === 'entrada')?.dataRecebimento ||
      hojeIso;

    const novasFormas = proposta.formas.map((f) => {
      if (f.id !== formaId || isFormaPagamentoBloqueadaEdicao(f, proposta.aprovada)) return f;

      let atualizada: FormaPagamentoComposicao = { ...f, ...patch };
      if (opcoes?.marcarComoManual) atualizada.modoValor = 'manual';

      // Troca de meio de pagamento
      if (patch.meio && patch.meio !== f.meio) {
        const novoMeio = patch.meio;
        const contaPad = resolverContaPadraoForma(novoMeio);
        const maxParc =
          novoMeio === 'cartao_credito'
            ? 24
            : novoMeio === 'cartao_debito' || novoMeio === 'pix' || novoMeio === 'dinheiro' || novoMeio === 'parceria'
              ? 1
              : 60;
        const novaQtd =
          novoMeio === 'cartao_credito' && f.quantidadeParcelas <= 1
            ? 4
            : (novoMeio === 'pix_parcelado' || novoMeio === 'boleto_parcelado') && f.quantidadeParcelas <= 1
              ? 4
              : Math.max(1, Math.min(maxParc, atualizada.quantidadeParcelas || 1));

        const novaSit: SituacaoPagamentoCanonico =
          atualizada.finalidade === 'entrada' && isMeioPagamentoDiretoClinica(novoMeio)
            ? 'recebido'
            : obterSituacaoPadraoPorMeio(novoMeio);

        atualizada = {
          ...atualizada,
          quantidadeParcelas: novaQtd,
          frequencia: novaQtd > 1 ? (atualizada.frequencia === 'unico' ? 'mensal' : atualizada.frequencia || 'mensal') : 'unico',
          situacao: novaSit,
          valorRecebidoCentavos: novaSit === 'recebido' ? atualizada.valorCentavos : 0,
          dataRecebimento: novaSit === 'recebido' ? hojeIso : null,
          ...contaPad,
          _interno:
            isMeioCartao(novoMeio) && maquinaPadrao
              ? { ...(atualizada._interno || {}), operadoraId: maquinaPadrao.id, operadoraNome: maquinaPadrao.nome }
              : atualizada._interno,
        };
      }

      // Se marcou finalidade como 'entrada' em meio direto -> quitação padrão editável
      if (patch.finalidade === 'entrada' && f.finalidade !== 'entrada') {
        const contaPad = resolverContaPadraoForma(atualizada.meio);
        atualizada = aplicarPadraoEntradaQuitada(atualizada, {
          dataHojeIso: hojeIso,
          contaPadraoId: contaPad.contaFinanceiraId,
          contaPadraoNome: contaPad.contaFinanceiraNome,
        });
      }

      // Atualização explícita de situação
      if (patch.situacao && patch.situacao !== f.situacao) {
        if (patch.situacao === 'recebido') {
          atualizada.valorRecebidoCentavos = atualizada.valorCentavos;
          atualizada.dataRecebimento = atualizada.dataRecebimento || hojeIso;
          const contaPad = resolverContaPadraoForma(atualizada.meio);
          if (!atualizada.contaFinanceiraId && contaPad.contaFinanceiraId) {
            atualizada.contaFinanceiraId = contaPad.contaFinanceiraId;
            atualizada.contaFinanceiraNome = contaPad.contaFinanceiraNome;
          }
        } else if (patch.situacao === 'a_vencer' || patch.situacao === 'vencido' || patch.situacao === 'cancelado') {
          atualizada.valorRecebidoCentavos = 0;
          atualizada.dataRecebimento = null;
        } else if (patch.situacao === 'recebido_parcialmente') {
          atualizada.dataRecebimento = atualizada.dataRecebimento || hojeIso;
          if (!atualizada.valorRecebidoCentavos || atualizada.valorRecebidoCentavos >= atualizada.valorCentavos) {
            atualizada.valorRecebidoCentavos = Math.max(0, Math.round(atualizada.valorCentavos / 2));
          }
        }
      }

      // Regenera parcelas preservando datas editadas manualmente
      if (
        opcoes?.regenerarParcelas ||
        patch.meio !== undefined ||
        patch.valorCentavos !== undefined ||
        patch.quantidadeParcelas !== undefined ||
        patch.frequencia !== undefined ||
        patch.intervaloDiasPersonalizado !== undefined ||
        patch.dataPrevista !== undefined ||
        patch.referenciaDataVencimento !== undefined ||
        patch.deslocarParaDiaUtil !== undefined ||
        patch.situacao !== undefined
      ) {
        atualizada.parcelas = gerarParcelasForma(atualizada, atualizada.parcelas, {
          preservarManuais: true,
          recalcularDatasAutomaticas: Boolean(opcoes?.recalcularDatas || patch.frequencia || patch.dataPrevista || patch.intervaloDiasPersonalizado),
          dataEntradaReferenciaIso: entradaRefIso,
        });
      }

      return atualizada;
    });

    emitirProposta({ ...proposta, formas: novasFormas }, opcoes?.redistribuirSaldo !== false);
  };

  const handleAdicionarForma = () => {
    if (modoLeituraEfetivo) return;
    const restante = Math.max(0, saldoRestanteCentavos);
    const meioNovo: MeioPagamentoCanonico = proposta.formas.some((f) => f.meio === 'pix')
      ? 'cartao_credito'
      : 'pix';
    const conta = resolverContaPadraoForma(meioNovo);
    const nova = criarFormaPagamento({
      meio: meioNovo,
      finalidade: proposta.formas.length === 0 ? 'entrada' : 'saldo',
      modoValor: 'automatico',
      valorCentavos: restante,
      quantidadeParcelas: meioNovo === 'cartao_credito' ? 4 : 1,
      ...conta,
      _interno:
        isMeioCartao(meioNovo) && maquinaPadrao
          ? { operadoraId: maquinaPadrao.id, operadoraNome: maquinaPadrao.nome }
          : null,
    });
    emitirProposta({ ...proposta, formas: [...proposta.formas, nova], formaSaldoId: nova.id }, true);
  };

  const handleRemoverForma = (formaId: string) => {
    if (modoLeituraEfetivo || proposta.formas.length <= 1) return;
    const alvo = proposta.formas.find((f) => f.id === formaId);
    if (alvo && isFormaPagamentoBloqueadaEdicao(alvo, proposta.aprovada)) return;
    const restantes = proposta.formas.filter((f) => f.id !== formaId);
    emitirProposta(
      {
        ...proposta,
        formas: restantes,
        formaSaldoId: proposta.formaSaldoId === formaId ? restantes[restantes.length - 1]?.id || null : proposta.formaSaldoId,
      },
      true
    );
  };

  const handleAlterarDataParcela = (formaId: string, parcelaIdx: number, novaDataIso: string) => {
    if (modoLeituraEfetivo) return;
    const novasFormas = proposta.formas.map((f) => {
      if (f.id !== formaId) return f;
      const novasParcelas = f.parcelas.map((p, idx) =>
        idx === parcelaIdx
          ? { ...p, dataVencimento: novaDataIso || null, dataEditadaManualmente: true }
          : p
      );
      return { ...f, parcelas: novasParcelas };
    });
    emitirProposta({ ...proposta, formas: novasFormas }, false);
  };

  // Resumo comercial compacto para o Bloco 4 (mostra apenas o que existe!)
  const resumoBloco4 = useMemo(() => {
    const formaEntrada = proposta.formas.find((f) => f.finalidade === 'entrada');
    const formaParcelada = proposta.formas.find((f) => f.quantidadeParcelas > 1);
    const textoParcelas = formaParcelada
      ? resumirDistribuicaoParcelas(
          formaParcelada.parcelas.length > 0
            ? formaParcelada.parcelas.map((p) => p.valorCentavos)
            : distribuirParcelasCentavos(formaParcelada.valorCentavos, formaParcelada.quantidadeParcelas)
        )
      : null;

    return {
      valorFinal: valorTotalFinal,
      entradaCentavos: formaEntrada?.valorCentavos || 0,
      entradaStatus: formaEntrada ? LABELS_SITUACAO[formaEntrada.situacao] : null,
      textoParcelas,
      jaRecebido: resumoDistribuicao.totalRecebidoCentavos,
      aReceber: resumoDistribuicao.totalAReceberCentavos,
    };
  }, [proposta.formas, valorTotalFinal, resumoDistribuicao]);

  return (
    <div className="space-y-3.5" data-testid="construtor-pagamento-v422">
      {/* BLOCO 2: Seletor compacto de forma de pagamento (substitui grade permanente de 9 botões) */}
      {mostrarModelosRapidos && !modoLeituraEfetivo && (
        <div className="space-y-1.5" data-testid="seletor-modalidade-pagamento">
          <Label className="text-xs font-semibold text-foreground">
            Forma de pagamento
          </Label>
          {(() => {
            const atual = MODALIDADES_PRINCIPAIS.find((m) => m.id === modalidadeAtiva) || MODALIDADES_PRINCIPAIS[0];
            return (
              <div className="space-y-2">
                <button
                  type="button"
                  data-testid="btn-trocar-modalidade"
                  aria-expanded={seletorModalidadeAberto}
                  onClick={() => setSeletorModalidadeAberto((v) => !v)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-border bg-background hover:border-primary/50 flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-foreground transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="text-primary shrink-0">{atual.icon}</span>
                    <span className="truncate">{atual.label}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground shrink-0">
                    <span>{seletorModalidadeAberto ? 'Fechar' : 'Alterar'}</span>
                    {seletorModalidadeAberto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </span>
                </button>

                {seletorModalidadeAberto && (
                  <div
                    data-testid="lista-modalidades-compacta"
                    className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-2 rounded-xl border border-border bg-muted/25 animate-in fade-in duration-150"
                  >
                    {MODALIDADES_PRINCIPAIS.map((mod) => {
                      const ativo = modalidadeAtiva === mod.id;
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          data-testid={`modalidade-${mod.id}`}
                          onClick={() => {
                            handleSelecionarModalidade(mod.id);
                            setSeletorModalidadeAberto(false);
                          }}
                          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all min-h-[40px] ${
                            ativo
                              ? 'border-primary bg-primary/12 text-primary font-semibold'
                              : 'border-border/80 bg-background hover:border-primary/40 text-foreground'
                          }`}
                        >
                          <span className="shrink-0 opacity-85">{mod.icon}</span>
                          <span className="truncate">{mod.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* BLOCO 3: Configuração dinâmica do pagamento (somente campos relevantes!) */}
      <div className="space-y-2.5" data-testid="bloco-configuracao-pagamento">
        {proposta.formas.map((forma, idx) => {
          const bloqueada = modoLeituraEfetivo || isFormaPagamentoBloqueadaEdicao(forma, proposta.aprovada);
          const ehAutomatica = isFormaModoAutomatico(forma, proposta);
          const ehEntrada = forma.finalidade === 'entrada';
          const ehDireto = isMeioPagamentoDiretoClinica(forma.meio);
          const ehCartao = isMeioCartao(forma.meio);
          const temCronograma = isMeioComCronogramaParcelas(forma.meio);
          const mostrarVencimentos = Boolean(cronogramaAberto[forma.id]);
          const valDatas = temCronograma
            ? validarCronogramaDatasForma(forma)
            : { temAvisos: false, datasDuplicadas: [], foraDeOrdem: [], avisos: [] };

          const percAtual =
            forma.percentualSobreProposta != null
              ? forma.percentualSobreProposta
              : calcularPercentualPorValorCentavos(forma.valorCentavos, valorTotalFinal);
          const modoCalcEntrada: ModoCalculoEntrada = forma.modoCalculoEntrada || 'valor_fixo';

          const resumoParcelasForma =
            forma.quantidadeParcelas > 1
              ? resumirDistribuicaoParcelas(
                  forma.parcelas.length > 0
                    ? forma.parcelas.map((p) => p.valorCentavos)
                    : distribuirParcelasCentavos(forma.valorCentavos, forma.quantidadeParcelas)
                )
              : null;

          const tituloForma =
            proposta.formas.length === 1
              ? MEIOS_SELECT.find((m) => m.meio === forma.meio)?.label || 'Pagamento'
              : ehEntrada
                ? '1. Entrada'
                : proposta.formas.length === 2 && proposta.formas[0]?.finalidade === 'entrada'
                  ? '2. Restante (saldo automático)'
                  : `Forma #${idx + 1}`;

          return (
            <div
              key={forma.id}
              data-testid={`forma-card-${idx}`}
              className="rounded-xl border border-border/80 bg-background p-3 space-y-3"
            >
              {/* Cabeçalho limpo da forma */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold text-foreground truncate">{tituloForma}</span>
                  {ehAutomatica && proposta.formas.length > 1 && (
                    <Badge variant="outline" className="text-[10px] border-primary/35 text-primary bg-primary/5">
                      Automático
                    </Badge>
                  )}
                  {ehEntrada && forma.situacao === 'recebido' && (
                    <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-600 bg-emerald-500/10">
                      ✓ Recebida
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!bloqueada && saldoRestanteCentavos > 0 && proposta.formas.length > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid={`btn-preencher-saldo-${idx}`}
                      onClick={() => emitirProposta(preencherSaldoRestanteNaForma(proposta, forma.id), false)}
                      className="h-7 px-2 text-[10.5px] text-primary border-primary/40"
                    >
                      Preencher saldo restante
                    </Button>
                  )}
                  {!bloqueada && proposta.formas.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoverForma(forma.id)}
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                      title="Remover forma"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Meio de pagamento (exibido quando há 2+ formas para escolher facilmente PIX/Cartão/Boleto/Dinheiro) */}
              {proposta.formas.length > 1 && (
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Forma de pagamento</Label>
                  <select
                    value={forma.meio}
                    disabled={bloqueada}
                    onChange={(e) =>
                      atualizarForma(forma.id, { meio: e.target.value as MeioPagamentoCanonico }, { regenerarParcelas: true })
                    }
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {MEIOS_SELECT.map((m) => (
                      <option key={m.meio} value={m.meio}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Valor + Percentual (para entrada ou combinações; em pagamento único, mostra valor limpo) */}
              <div className={`grid gap-2.5 ${ehEntrada || proposta.formas.length > 1 ? 'grid-cols-12' : 'grid-cols-1'}`}>
                <div className={ehEntrada || proposta.formas.length > 1 ? 'col-span-7 space-y-1' : 'space-y-1'}>
                  <Label className="text-[11px] text-muted-foreground">
                    {ehEntrada ? 'Valor da entrada (R$)' : 'Valor (R$)'}
                  </Label>
                  <CampoMoedaBRL
                    valueCentavos={forma.valorCentavos}
                    maxCentavos={valorTotalFinal > 0 ? valorTotalFinal : undefined}
                    disabled={bloqueada}
                    onChangeCentavos={(novoCent) => {
                      const novoPerc = calcularPercentualPorValorCentavos(novoCent, valorTotalFinal);
                      atualizarForma(
                        forma.id,
                        {
                          valorCentavos: novoCent,
                          valor: novoCent / 100,
                          percentualSobreProposta: novoPerc,
                          modoCalculoEntrada: ehEntrada ? 'valor_fixo' : forma.modoCalculoEntrada,
                          valorRecebidoCentavos:
                            forma.situacao === 'recebido' ? novoCent : forma.valorRecebidoCentavos,
                        },
                        { regenerarParcelas: true, redistribuirSaldo: true, marcarComoManual: true }
                      );
                    }}
                    className="h-10 text-sm font-semibold"
                    data-testid={`forma-valor-${idx}`}
                  />
                </div>

                {(ehEntrada || proposta.formas.length > 1) && (
                  <div className="col-span-5 space-y-1">
                    <Label className="text-[11px] text-muted-foreground">
                      {ehEntrada ? '% entrada' : '% total'}
                    </Label>
                    <CampoPercentualBR
                      valuePercentual={percAtual}
                      maxPercentual={100}
                      disabled={bloqueada || valorTotalFinal <= 0}
                      onChangePercentual={(novoPerc) => {
                        const atualizada = aplicarPercentualNaFormaProposta(proposta, forma.id, novoPerc);
                        emitirProposta(atualizada, false);
                      }}
                      className="h-10 text-sm"
                      data-testid={`forma-percentual-${idx}`}
                    />
                  </div>
                )}
              </div>

              {/* Atalhos rápidos de percentual + Manter % / Valor fixo (SOMENTE na Entrada!) */}
              {ehEntrada && !bloqueada && valorTotalFinal > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {ATALHOS_PERCENTUAIS.map((perc) => {
                      const selecionado = Math.abs(percAtual - perc) < 0.05;
                      return (
                        <button
                          key={perc}
                          type="button"
                          data-testid={`atalho-perc-${idx}-${perc}`}
                          onClick={() => {
                            const atualizada = aplicarPercentualNaFormaProposta(proposta, forma.id, perc);
                            emitirProposta(atualizada, false);
                          }}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors min-h-[32px] ${
                            selecionado
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-muted/30 hover:border-primary/50 text-foreground'
                          }`}
                        >
                          {perc}%
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>Se o total mudar:</span>
                    <button
                      type="button"
                      data-testid={`forma-modo-percentual-${idx}`}
                      onClick={() => atualizarForma(forma.id, { modoCalculoEntrada: 'percentual' }, { redistribuirSaldo: false })}
                      className={`px-2 py-0.5 rounded border text-[11px] transition-colors ${
                        modoCalcEntrada === 'percentual'
                          ? 'border-primary bg-primary/10 text-primary font-semibold'
                          : 'border-border hover:border-primary/40'
                      }`}
                    >
                      Manter %
                    </button>
                    <button
                      type="button"
                      data-testid={`forma-modo-fixo-${idx}`}
                      onClick={() => atualizarForma(forma.id, { modoCalculoEntrada: 'valor_fixo' }, { redistribuirSaldo: false })}
                      className={`px-2 py-0.5 rounded border text-[11px] transition-colors ${
                        modoCalcEntrada === 'valor_fixo'
                          ? 'border-primary bg-primary/10 text-primary font-semibold'
                          : 'border-border hover:border-primary/40'
                      }`}
                    >
                      Valor fixo
                    </button>
                  </div>
                </div>
              )}

              {/* Parcelamento (SOMENTE para Cartão de Crédito, PIX Parcelado ou Boleto Parcelado!) */}
              {(ehCartao || temCronograma) && forma.meio !== 'cartao_debito' && (
                <div className="space-y-2.5">
                  <div className={`grid gap-2.5 ${temCronograma ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">
                        Parcelas {ehCartao ? '(até 24x)' : ''}
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={ehCartao ? 24 : 60}
                          disabled={bloqueada}
                          value={forma.quantidadeParcelas}
                          onChange={(e) => {
                            const max = ehCartao ? 24 : 60;
                            const q = Math.max(1, Math.min(max, Number(e.target.value) || 1));
                            atualizarForma(forma.id, { quantidadeParcelas: q }, { regenerarParcelas: true, redistribuirSaldo: false });
                          }}
                          className="h-10 text-sm font-semibold w-20 text-center"
                          data-testid={`forma-parcelas-${idx}`}
                        />
                        {!bloqueada && (
                          <div className="flex flex-wrap gap-1">
                            {(ehCartao ? [3, 6, 10, 12] : [2, 3, 4, 6]).map((qAt) => (
                              <button
                                key={qAt}
                                type="button"
                                onClick={() =>
                                  atualizarForma(forma.id, { quantidadeParcelas: qAt }, { regenerarParcelas: true, redistribuirSaldo: false })
                                }
                                className={`px-2 py-1 rounded text-[11px] border font-medium ${
                                  forma.quantidadeParcelas === qAt
                                    ? 'border-primary bg-primary/15 text-primary font-semibold'
                                    : 'border-border bg-muted/30 hover:border-primary/40'
                                }`}
                              >
                                {qAt}x
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {temCronograma && (
                      <>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">1º vencimento</Label>
                          <Input
                            type="date"
                            disabled={bloqueada}
                            value={forma.dataPrevista || ''}
                            onChange={(e) =>
                              atualizarForma(
                                forma.id,
                                { dataPrevista: e.target.value || null },
                                { regenerarParcelas: true, recalcularDatas: true, redistribuirSaldo: false }
                              )
                            }
                            className="h-10 text-sm"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Frequência</Label>
                          <select
                            disabled={bloqueada}
                            value={forma.frequencia || 'mensal'}
                            onChange={(e) =>
                              atualizarForma(
                                forma.id,
                                { frequencia: e.target.value as FrequenciaParcelas },
                                { regenerarParcelas: true, recalcularDatas: true, redistribuirSaldo: false }
                              )
                            }
                            className="w-full h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground"
                          >
                            {FREQUENCIAS_DISPONIVEIS.map((fr) => (
                              <option key={fr} value={fr}>
                                {LABELS_FREQUENCIA_PARCELAS[fr]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Intervalo personalizado em dias (só aparece se escolheu "Personalizado") */}
                  {temCronograma && forma.frequencia === 'personalizado_dias' && (
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground">A cada quantos dias?</Label>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={180}
                        disabled={bloqueada}
                        value={forma.intervaloDiasPersonalizado || 15}
                        onChange={(e) =>
                          atualizarForma(
                            forma.id,
                            { intervaloDiasPersonalizado: Math.max(1, Number(e.target.value) || 15) },
                            { regenerarParcelas: true, recalcularDatas: true, redistribuirSaldo: false }
                          )
                        }
                        className="h-9 w-24 text-sm"
                      />
                    </div>
                  )}

                  {/* Resumo limpo das parcelas + Botão "Ver vencimentos" (Seção 6 — cronograma recolhido!) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/35 border border-border/60 px-3 py-2">
                    <span className="text-xs font-semibold text-foreground" data-testid={`resumo-parcelas-${idx}`}>
                      {forma.quantidadeParcelas > 1
                        ? `${forma.quantidadeParcelas} parcelas (${resumoParcelasForma})`
                        : `Pagamento único de ${formatarCentavos(forma.valorCentavos)}`}
                    </span>

                    {temCronograma && forma.parcelas.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid={`btn-ver-vencimentos-${idx}`}
                        onClick={() =>
                          setCronogramaAberto((prev) => ({ ...prev, [forma.id]: !prev[forma.id] }))
                        }
                        className="h-7 px-2 text-xs text-primary gap-1"
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        {mostrarVencimentos ? 'Ocultar vencimentos' : 'Ver vencimentos'}
                        {mostrarVencimentos ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </Button>
                    )}
                  </div>

                  {/* Cronograma expandido sob demanda (preserva todas as ações de edição individual & recálculo!) */}
                  {temCronograma && mostrarVencimentos && forma.parcelas.length > 0 && (
                    <div
                      data-testid={`cronograma-expandido-${idx}`}
                      className="rounded-lg border border-border/70 bg-muted/15 p-2.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          Vencimentos individuais ({forma.parcelas.length})
                        </span>
                        {!bloqueada && (
                          <div className="flex flex-wrap gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                const atual = recalcularTodasDatasForma(forma);
                                emitirProposta(
                                  { ...proposta, formas: proposta.formas.map((x) => (x.id === forma.id ? atual : x)) },
                                  false
                                );
                              }}
                              className="h-6 px-2 text-[10px] gap-1"
                            >
                              <RefreshCw className="h-3 w-3" /> Recalcular
                            </Button>
                            {forma.parcelas.some((p) => p.dataEditadaManualmente) && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const atual = restaurarDatasAutomaticasForma(forma);
                                  emitirProposta(
                                    { ...proposta, formas: proposta.formas.map((x) => (x.id === forma.id ? atual : x)) },
                                    false
                                  );
                                }}
                                className="h-6 px-2 text-[10px] gap-1 text-muted-foreground"
                              >
                                <RotateCcw className="h-3 w-3" /> Restaurar automáticas
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      {valDatas.temAvisos && valDatas.avisos.length > 0 && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>{valDatas.avisos[0]}</span>
                        </div>
                      )}

                      <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                        {forma.parcelas.map((p, pIdx) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-muted-foreground w-9">
                                {p.numero}/{p.totalParcelas}
                              </span>
                              <span className="font-bold tabular-nums">{formatarCentavos(p.valorCentavos)}</span>
                              {p.dataEditadaManualmente && (
                                <Badge variant="outline" className="text-[9.5px] border-amber-500/40 text-amber-600">
                                  Manual
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Input
                                type="date"
                                disabled={bloqueada || p.situacao === 'recebido'}
                                value={p.dataVencimento || ''}
                                onChange={(e) => handleAlterarDataParcela(forma.id, pIdx, e.target.value)}
                                className="h-8 w-36 text-xs"
                              />
                              {!bloqueada && p.dataEditadaManualmente && pIdx < forma.parcelas.length - 1 && (
                                <button
                                  type="button"
                                  title="Recalcular somente parcelas posteriores"
                                  onClick={() => {
                                    const atual = recalcularDatasPosterioresForma(forma, pIdx);
                                    emitirProposta(
                                      { ...proposta, formas: proposta.formas.map((x) => (x.id === forma.id ? atual : x)) },
                                      false
                                    );
                                  }}
                                  className="text-[10px] text-primary hover:underline px-1"
                                >
                                  Prop. →
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Status simples e comercial (SOMENTE para meios diretos ou Parceria!) */}
              {ehDireto && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground mr-1">
                      {ehEntrada ? 'Entrada:' : 'Status:'}
                    </span>
                    <button
                      type="button"
                      disabled={bloqueada}
                      onClick={() => atualizarForma(forma.id, { situacao: 'recebido' }, { redistribuirSaldo: false })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors min-h-[34px] ${
                        forma.situacao === 'recebido'
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                          : 'border-border bg-background hover:border-emerald-500/40 text-muted-foreground'
                      }`}
                    >
                      ✓ Já recebida
                    </button>
                    <button
                      type="button"
                      disabled={bloqueada}
                      onClick={() => atualizarForma(forma.id, { situacao: 'a_vencer' }, { redistribuirSaldo: false })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors min-h-[34px] ${
                        forma.situacao === 'a_vencer'
                          ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'border-border bg-background hover:border-blue-500/40 text-muted-foreground'
                      }`}
                    >
                      A vencer
                    </button>
                    {ehEntrada && (
                      <button
                        type="button"
                        disabled={bloqueada}
                        onClick={() =>
                          atualizarForma(forma.id, { situacao: 'recebido_parcialmente' }, { redistribuirSaldo: false })
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors min-h-[34px] ${
                          forma.situacao === 'recebido_parcialmente'
                            ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold'
                            : 'border-border bg-background hover:border-amber-500/40 text-muted-foreground'
                        }`}
                      >
                        Parcial
                      </button>
                    )}
                  </div>

                  {/* Valor efetivamente recebido (só aparece quando status = Parcial!) */}
                  {forma.situacao === 'recebido_parcialmente' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-amber-500/35 bg-amber-500/5 p-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-amber-700 dark:text-amber-300">
                          Valor já recebido (R$)
                        </Label>
                        <CampoMoedaBRL
                          valueCentavos={forma.valorRecebidoCentavos || 0}
                          maxCentavos={forma.valorCentavos}
                          disabled={bloqueada}
                          onChangeCentavos={(v) =>
                            atualizarForma(forma.id, { valorRecebidoCentavos: v }, { redistribuirSaldo: false })
                          }
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="flex flex-col justify-center text-xs">
                        <span className="text-muted-foreground">Saldo pendente desta entrada:</span>
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                          {formatarCentavos(Math.max(0, forma.valorCentavos - (forma.valorRecebidoCentavos || 0)))}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {forma.meio === 'parceria' && (
                <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-2.5 text-xs text-blue-800 dark:text-blue-200 space-y-1">
                  <p className="font-semibold">Compensação não monetária por parceria</p>
                  <p className="text-[11px] opacity-90">
                    Nenhuma conta bancária é exigida e nenhum valor fictício entra no caixa.
                  </p>
                </div>
              )}
            </div>
          );
        })}

        {/* Botão discreto para adicionar outra forma de pagamento */}
        {!modoLeituraEfetivo && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAdicionarForma}
            className="w-full h-9 text-xs gap-1.5 border-dashed"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar forma de pagamento
          </Button>
        )}
      </div>

      {/* BLOCO 4: Resumo compacto da negociação (apenas informações relevantes!) */}
      <div
        data-testid="resumo-negociacao-compacto"
        className={`rounded-xl border p-3 space-y-2 ${
          validacao.valido && saldoRestanteCentavos === 0 && excedenteCentavos === 0
            ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
            : 'border-rose-500/50 bg-rose-500/[0.04]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold flex items-center gap-1.5 text-foreground">
            {validacao.valido && saldoRestanteCentavos === 0 && excedenteCentavos === 0 ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Composição financeira completa
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 text-rose-600" />
                {saldoRestanteCentavos > 0
                  ? `Faltam ${formatarCentavos(saldoRestanteCentavos)} para completar`
                  : excedenteCentavos > 0
                    ? `Excede o total contratado em ${formatarCentavos(excedenteCentavos)}`
                    : 'Ajuste necessário na composição'}
              </>
            )}
          </span>
          <span className="text-sm font-black text-primary tabular-nums">
            {formatarCentavos(resumoBloco4.valorFinal)}
          </span>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {resumoBloco4.entradaCentavos > 0 && (
            <span>
              Entrada: <strong className="text-foreground">{formatarCentavos(resumoBloco4.entradaCentavos)}</strong>
              {resumoBloco4.entradaStatus ? ` (${resumoBloco4.entradaStatus})` : ''}
            </span>
          )}
          {resumoBloco4.textoParcelas && (
            <span>
              Parcelas: <strong className="text-foreground">{resumoBloco4.textoParcelas}</strong>
            </span>
          )}
          {resumoBloco4.jaRecebido > 0 && (
            <span>
              Já recebido:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {formatarCentavos(resumoBloco4.jaRecebido)}
              </strong>
            </span>
          )}
          {resumoBloco4.aReceber > 0 && (
            <span>
              Saldo a receber:{' '}
              <strong className="text-blue-600 dark:text-blue-400">{formatarCentavos(resumoBloco4.aReceber)}</strong>
            </span>
          )}
        </div>

        {!validacao.valido && validacao.erros.length > 0 && (
          <ul className="text-[11px] text-rose-600 dark:text-rose-400 list-disc pl-4 space-y-0.5 pt-1">
            {validacao.erros.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        )}
      </div>

      {/* SEÇÃO RECOLHÍVEL: Configurações avançadas (Seção 3 — fechada por padrão!) */}
      <div className="rounded-xl border border-border/70 bg-muted/15 overflow-hidden">
        <button
          type="button"
          data-testid="btn-configuracoes-avancadas"
          onClick={() => setAvancadasAberto((v) => !v)}
          className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors"
        >
          <span className="flex items-center gap-1.5">
            <Settings2 className="h-3.5 w-3.5" />
            Configurações avançadas
            <span className="text-[10px] font-normal opacity-80 hidden sm:inline">
              (contas V4, taxas de cartão, finalidade, distribuição e liquidação)
            </span>
          </span>
          {avancadasAberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {avancadasAberto && (
          <div className="p-3 border-t border-border/60 space-y-3 bg-background/70" data-testid="painel-configuracoes-avancadas">
            {/* Distribuição automática de saldo entre múltiplas formas */}
            {proposta.formas.length > 1 && !modoLeituraEfetivo && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Regra do saldo automático:</span>
                  <select
                    value={proposta.regraDistribuicaoAutomatica || 'ultimo_automatico'}
                    onChange={(e) =>
                      emitirProposta(
                        { ...proposta, regraDistribuicaoAutomatica: e.target.value as RegraDistribuicaoAutomatica },
                        true
                      )
                    }
                    className="h-8 rounded border border-input bg-background px-2 text-xs"
                  >
                    <option value="ultimo_automatico">Última forma automática</option>
                    <option value="igualitario_automaticos">Dividir igualmente entre automáticas</option>
                  </select>
                </div>
                {saldoRestanteCentavos > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => emitirProposta(distribuirSaldoRestanteAutomaticamente(proposta), false)}
                    className="h-7 text-[11px]"
                  >
                    Distribuir saldo restante
                  </Button>
                )}
              </div>
            )}

            {/* Configurações técnicas individuais por forma */}
            {proposta.formas.map((forma, idx) => {
              const bloqueada = modoLeituraEfetivo || isFormaPagamentoBloqueadaEdicao(forma, proposta.aprovada);
              return (
                <div key={forma.id} className="rounded-lg border border-border/60 p-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">
                      #{idx + 1} {MEIOS_SELECT.find((m) => m.meio === forma.meio)?.label} ({formatarCentavos(forma.valorCentavos)})
                    </span>
                    {bloqueada && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10.5px] text-muted-foreground">Finalidade</Label>
                      <select
                        disabled={bloqueada}
                        value={forma.finalidade || ''}
                        onChange={(e) =>
                          atualizarForma(
                            forma.id,
                            { finalidade: (e.target.value || null) as FinalidadePagamento | null },
                            { redistribuirSaldo: false }
                          )
                        }
                        className="w-full h-8 rounded border border-input bg-background px-2 text-xs"
                      >
                        <option value="">Sem finalidade</option>
                        {(['entrada', 'sinal', 'complemento', 'saldo'] as FinalidadePagamento[]).map((fin) => (
                          <option key={fin} value={fin}>
                            {LABELS_FINALIDADE[fin]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[10.5px] text-muted-foreground">Situação detalhada</Label>
                      <select
                        disabled={bloqueada}
                        value={forma.situacao}
                        onChange={(e) =>
                          atualizarForma(
                            forma.id,
                            { situacao: e.target.value as SituacaoPagamentoCanonico },
                            { redistribuirSaldo: false }
                          )
                        }
                        className="w-full h-8 rounded border border-input bg-background px-2 text-xs"
                      >
                        {SITUACOES_POR_MEIO[forma.meio].map((sit) => (
                          <option key={sit} value={sit}>
                            {LABELS_SITUACAO[sit]}
                          </option>
                        ))}
                      </select>
                    </div>

                    {forma.meio !== 'parceria' && (
                      <div className="space-y-1">
                        <Label className="text-[10.5px] text-muted-foreground">Conta financeira V4 de destino</Label>
                        <select
                          disabled={bloqueada}
                          value={forma.contaFinanceiraId || ''}
                          onChange={(e) => {
                            const id = e.target.value || null;
                            const conta = contasAtivas.find((c) => c.id === id);
                            atualizarForma(
                              forma.id,
                              { contaFinanceiraId: id, contaFinanceiraNome: conta?.nome || null },
                              { redistribuirSaldo: false }
                            );
                          }}
                          className="w-full h-8 rounded border border-input bg-background px-2 text-xs"
                        >
                          <option value="">Padrão / Selecionar no recebimento</option>
                          {contasAtivas.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nome}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {isMeioCartao(forma.meio) && maquinas.length > 0 && (
                      <div className="space-y-1">
                        <Label className="text-[10.5px] text-muted-foreground">Operadora / Maquininha (uso interno)</Label>
                        <select
                          disabled={bloqueada}
                          value={forma._interno?.operadoraId || ''}
                          onChange={(e) => {
                            const mId = e.target.value;
                            const m = maquinas.find((x) => x.id === mId);
                            atualizarForma(
                              forma.id,
                              {
                                _interno: m
                                  ? { ...(forma._interno || {}), operadoraId: m.id, operadoraNome: m.nome }
                                  : null,
                              },
                              { redistribuirSaldo: false }
                            );
                          }}
                          className="w-full h-8 rounded border border-input bg-background px-2 text-xs"
                        >
                          <option value="">Selecione operadora...</option>
                          {maquinas.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.nome}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {isMeioPagamentoDiretoClinica(forma.meio) && (forma.situacao === 'recebido' || forma.situacao === 'recebido_parcialmente') && (
                      <div className="space-y-1">
                        <Label className="text-[10.5px] text-muted-foreground">Data efetiva do recebimento</Label>
                        <Input
                          type="date"
                          disabled={bloqueada}
                          value={forma.dataRecebimento || ''}
                          onChange={(e) =>
                            atualizarForma(forma.id, { dataRecebimento: e.target.value || null }, { redistribuirSaldo: false })
                          }
                          className="h-8 text-xs"
                        />
                      </div>
                    )}

                    {isMeioComCronogramaParcelas(forma.meio) && (
                      <div className="space-y-1">
                        <Label className="text-[10.5px] text-muted-foreground">Referência das parcelas</Label>
                        <select
                          disabled={bloqueada}
                          value={forma.referenciaDataVencimento || 'primeira_parcela'}
                          onChange={(e) =>
                            atualizarForma(
                              forma.id,
                              { referenciaDataVencimento: e.target.value as ReferenciaDataVencimento },
                              { regenerarParcelas: true, recalcularDatas: true, redistribuirSaldo: false }
                            )
                          }
                          className="w-full h-8 rounded border border-input bg-background px-2 text-xs"
                        >
                          <option value="primeira_parcela">A partir da 1ª parcela</option>
                          <option value="data_entrada">A partir da data da entrada</option>
                        </select>
                      </div>
                    )}

                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-[10.5px] text-muted-foreground">Observações desta forma</Label>
                      <Input
                        disabled={bloqueada}
                        value={forma.observacoes || ''}
                        onChange={(e) =>
                          atualizarForma(forma.id, { observacoes: e.target.value || null }, { redistribuirSaldo: false })
                        }
                        placeholder="Ex.: Comprovante PIX conferido na recepção"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Simulação interna de taxas e valor líquido (uso estritamente interno) */}
            {mostrarSimulacaoInterna && !compacto && (
              <SimulacaoFinanceiraInterna proposta={proposta} />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ConstrutorPagamentoUniversal;
