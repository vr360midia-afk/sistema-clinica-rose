import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CalendarDays,
  Camera,
  CreditCard,
  Banknote,
  QrCode,
  Wallet,
  Sparkles,
  ShieldCheck,
  MessageCircle,
  Phone,
  Clock,
  ArrowRight,
  Handshake,
  Landmark,
  Layers,
  Info,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatMoney } from '@/utils/exportCsv';
import type { CondicaoPagamento } from '@/utils/orcamentoCondicoes';
import { sanitizarTextoPublicoCondicao } from '@/utils/orcamentoCondicoes';
import type { FotoPlanejamento } from '@/utils/orcamentoEngine';
import {
  sanitizarPropostaParaPublico,
  gerarResumoFinanceiroContratual,
  gerarDescricaoEstruturadaProposta,
  formatarCentavos,
  reaisParaCentavos,
  distribuirParcelasCentavos,
  resumirDistribuicaoParcelas,
  formatarDataIsoParaBr,
  LABELS_MEIO_PAGAMENTO,
  type PropostaComercialCanonica,
} from '@/utils/composicaoFinanceira';

export const LOGO_OFICIAL_DRA_ROSANGELA = '/logo-dra-rosangela-oficial.png';

/**
 * Resolve o logotipo oficial da Dra. Rosângela, priorizando o logo oficial configurado
 * na clínica e nunca exibindo logotipos genéricos de placeholder ("Dental Angel").
 */
export function resolverLogoOficialClinica(logoUrl?: string | null): string {
  const url = String(logoUrl || '').trim();
  if (!url) return LOGO_OFICIAL_DRA_ROSANGELA;
  const lower = url.toLowerCase();
  if (
    lower.endsWith('/logo.png') ||
    lower === 'logo.png' ||
    lower.includes('placeholder.svg') ||
    lower.includes('dental-angel')
  ) {
    return LOGO_OFICIAL_DRA_ROSANGELA;
  }
  return url;
}

export function extrairPrimeiroNome(nomeCompleto?: string | null): string {
  const limpo = String(nomeCompleto || '').trim();
  if (!limpo || /^paciente$/i.test(limpo)) return '';
  const primeiro = limpo.split(/\s+/)[0] || '';
  if (!primeiro) return '';
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase();
}

export interface ItemTratamentoApresentacao {
  nome?: string;
  procedimento?: string;
  descricao?: string | null;
  quantidade?: number;
  valor?: number;
  valorUnitario?: number;
  preco?: number;
  bonus?: boolean;
}

export interface ClinicaApresentacao {
  nome?: string | null;
  logoUrl?: string | null;
  dentistaResponsavel?: string | null;
  cro?: string | null;
  telefone?: string | null;
  email?: string | null;
  endereco?: string | null;
}

export interface ApresentacaoComercialPremiumProps {
  modo: 'paciente' | 'presencial';
  tituloPlano: string;
  pacienteNome?: string | null;
  clinica: ClinicaApresentacao;
  itens: ItemTratamentoApresentacao[];
  subtotal: number;
  descontoGeral: number;
  totalBase: number;
  ocultarValorTotal?: boolean;
  validade?: string | null;
  observacoes?: string | null;
  versao?: number;
  status?: string;
  condicoes: CondicaoPagamento[];
  condicaoSelecionadaId: string;
  condicaoAprovadaId?: string | null;
  fotosAutorizadas?: FotoPlanejamento[];
  onSelecionarCondicao: (id: string) => void;
  onIniciarTratamento: () => void;
  onSolicitarAjuste?: () => void;
  onAbrirFoto?: (foto: FotoPlanejamento) => void;
  onAbrirPix?: (condicao: CondicaoPagamento) => void;
  onFalarWhatsApp?: () => void;
  /** Slot opcional para banners de status (ex.: Aprovado + Contrato, Ajuste Solicitado, Nova Versão) */
  bannerStatus?: React.ReactNode;
  /** Slot opcional para barra discreta superior no modo presencial (ex.: voltar ao modo admin) */
  barraSuperiorDiscreta?: React.ReactNode;
}

interface LinhaParcelaDetalhe {
  rotulo: string;
  valorCentavos: number;
  vencimento: string;
}

export interface ModeloVisualProposta {
  id: string;
  titulo: string;
  recomendada: boolean;
  valorFinalCentavos: number;
  valorBaseCentavos: number;
  economiaCentavos: number;
  percentualEconomia: number;
  /** 'a_vista' | 'entrada_parcelado' | 'parcelado' | 'combinada' | 'parceria' | 'capim' */
  perfilVisual: 'a_vista' | 'entrada_parcelado' | 'parcelado' | 'combinada' | 'parceria' | 'capim';
  destaquePrincipal: string;
  subdestaqueSecundario: string | null;
  rotuloEntrada: string | null;
  linhasResumoFormas: Array<{ label: string; detalhe: string }>;
  linhasVencimentos: LinhaParcelaDetalhe[];
  temPix: boolean;
  descricaoCanonica: string;
  propostaLimpa: PropostaComercialCanonica | null;
}

/**
 * Converte uma CondicaoPagamento (priorizando propostaV3 sanitizada do motor determinístico)
 * em um modelo de apresentação comercial limpo, sem cálculos financeiros paralelos.
 */
export function montarModeloVisualProposta(
  cond: CondicaoPagamento,
  totalBaseOrcamento: number
): ModeloVisualProposta {
  const baseOrcCentavos = reaisParaCentavos(totalBaseOrcamento || 0);

  if (cond.propostaV3) {
    const limpa = sanitizarPropostaParaPublico(cond.propostaV3);
    const resumo = gerarResumoFinanceiroContratual(limpa);
    const valorFinalCentavos = Math.max(0, Math.round(limpa.valorFinalCentavos));
    const valorBaseCentavos = Math.max(
      valorFinalCentavos,
      Math.round(limpa.valorBaseCentavos || baseOrcCentavos)
    );
    const economiaCentavos = Math.max(
      0,
      Math.round(limpa.descontoCentavos || Math.max(0, valorBaseCentavos - valorFinalCentavos))
    );
    const percentualEconomia =
      valorBaseCentavos > 0 && economiaCentavos > 0
        ? Number(((economiaCentavos / valorBaseCentavos) * 100).toFixed(1))
        : 0;

    const formas = limpa.formas || [];
    const temPix = formas.some((f) => f.meio === 'pix' || f.meio === 'pix_parcelado');
    const recomendada = Boolean(limpa.recomendada || cond.destaque);

    const linhasVencimentos: LinhaParcelaDetalhe[] = [];
    for (const f of formas) {
      const meioLabel = LABELS_MEIO_PAGAMENTO[f.meio] || f.meio;
      if (f.meio === 'cartao_credito' || f.meio === 'cartao_debito') {
        const qtd = Math.max(1, f.quantidadeParcelas || 1);
        const dist = distribuirParcelasCentavos(f.valorCentavos, qtd);
        linhasVencimentos.push({
          rotulo: qtd > 1 ? `${meioLabel} (${resumirDistribuicaoParcelas(dist)})` : meioLabel,
          valorCentavos: f.valorCentavos,
          vencimento: f.meio === 'cartao_debito' ? 'No ato (débito)' : 'Conforme fatura do cartão',
        });
      } else if (f.meio === 'parceria') {
        linhasVencimentos.push({
          rotulo: 'Compensação por parceria',
          valorCentavos: f.valorCentavos,
          vencimento: 'Conforme acordo de parceria',
        });
      } else if (f.meio === 'financiamento_capim') {
        const qtd = Math.max(1, f.quantidadeParcelas || 1);
        linhasVencimentos.push({
          rotulo: `Financiamento Capim${qtd > 1 ? ` (${qtd}x)` : ''}`,
          valorCentavos: f.valorCentavos,
          vencimento: 'Conforme contrato da financeira',
        });
      } else if (f.parcelas && f.parcelas.length > 0) {
        for (const p of f.parcelas) {
          linhasVencimentos.push({
            rotulo:
              f.parcelas.length > 1
                ? `${meioLabel} — Parcela ${p.numero}/${p.totalParcelas || f.parcelas.length}`
                : f.finalidade === 'entrada'
                  ? `Entrada (${meioLabel})`
                  : meioLabel,
            valorCentavos: p.valorCentavos,
            vencimento: p.dataVencimento
              ? formatarDataIsoParaBr(p.dataVencimento)
              : p.situacao === 'recebido'
                ? 'Recebido'
                : 'A combinar',
          });
        }
      } else {
        linhasVencimentos.push({
          rotulo: f.finalidade === 'entrada' ? `Entrada (${meioLabel})` : meioLabel,
          valorCentavos: f.valorCentavos,
          vencimento: f.dataPrevista ? formatarDataIsoParaBr(f.dataPrevista) : 'No início do tratamento',
        });
      }
    }

    const linhasResumoFormas = resumo.blocos.map((b) => ({
      label: b.meioNome,
      detalhe: b.resumoPrincipal,
    }));

    // Perfil visual comercial estratégico (sem esconder valor total!)
    let perfilVisual: ModeloVisualProposta['perfilVisual'] = 'combinada';
    let destaquePrincipal = formatarCentavos(valorFinalCentavos);
    let subdestaqueSecundario: string | null = null;
    let rotuloEntrada: string | null = null;

    if (formas.length === 1) {
      const f0 = formas[0];
      const qtd = Math.max(1, f0.quantidadeParcelas || 1);
      if (f0.meio === 'parceria') {
        perfilVisual = 'parceria';
        destaquePrincipal = formatarCentavos(valorFinalCentavos);
        subdestaqueSecundario = 'Compensação por parceria';
      } else if (f0.meio === 'financiamento_capim') {
        perfilVisual = 'capim';
        destaquePrincipal = formatarCentavos(valorFinalCentavos);
        subdestaqueSecundario = qtd > 1 ? `Financiamento Capim em ${qtd}x` : 'Financiamento Capim';
      } else if (qtd > 1) {
        perfilVisual = 'parcelado';
        const dist = f0.parcelas?.length
          ? f0.parcelas.map((p) => p.valorCentavos)
          : distribuirParcelasCentavos(f0.valorCentavos, qtd);
        destaquePrincipal = resumirDistribuicaoParcelas(dist);
        subdestaqueSecundario = `Total: ${formatarCentavos(valorFinalCentavos)}`;
      } else {
        perfilVisual = 'a_vista';
        destaquePrincipal = formatarCentavos(valorFinalCentavos);
        subdestaqueSecundario =
          economiaCentavos > 0 ? `Economia de ${formatarCentavos(economiaCentavos)}` : 'Pagamento à vista';
      }
    } else if (formas.length === 2 && (formas[0].finalidade === 'entrada' || formas[0].finalidade === 'sinal')) {
      perfilVisual = 'entrada_parcelado';
      const fEnt = formas[0];
      const fRest = formas[1];
      const qtdRest = Math.max(1, fRest.quantidadeParcelas || 1);
      rotuloEntrada = `${formatarCentavos(fEnt.valorCentavos)} de entrada`;
      if (qtdRest > 1) {
        const distRest = fRest.parcelas?.length
          ? fRest.parcelas.map((p) => p.valorCentavos)
          : distribuirParcelasCentavos(fRest.valorCentavos, qtdRest);
        destaquePrincipal = resumirDistribuicaoParcelas(distRest);
      } else {
        destaquePrincipal = `+ ${formatarCentavos(fRest.valorCentavos)} (${LABELS_MEIO_PAGAMENTO[fRest.meio] || fRest.meio})`;
      }
      subdestaqueSecundario = `Total: ${formatarCentavos(valorFinalCentavos)}`;
    } else {
      perfilVisual = 'combinada';
      destaquePrincipal = formatarCentavos(valorFinalCentavos);
      subdestaqueSecundario = `${formas.length} formas combinadas`;
    }

    return {
      id: cond.id,
      titulo: sanitizarTextoPublicoCondicao(limpa.titulo || cond.titulo || 'Opção de pagamento'),
      recomendada,
      valorFinalCentavos,
      valorBaseCentavos,
      economiaCentavos,
      percentualEconomia,
      perfilVisual,
      destaquePrincipal,
      subdestaqueSecundario,
      rotuloEntrada,
      linhasResumoFormas,
      linhasVencimentos,
      temPix,
      descricaoCanonica: gerarDescricaoEstruturadaProposta(limpa),
      propostaLimpa: limpa,
    };
  }

  // Fallback seguro para condições legadas sem propostaV3
  const valorFinal = typeof cond.valorTotal === 'number' && cond.valorTotal > 0 ? cond.valorTotal : totalBaseOrcamento;
  const valorFinalCentavos = reaisParaCentavos(valorFinal);
  const economiaCentavos =
    cond.descontoValor && cond.descontoValor > 0
      ? reaisParaCentavos(cond.descontoValor)
      : Math.max(0, baseOrcCentavos - valorFinalCentavos);
  const percentualEconomia =
    cond.descontoPercentual && cond.descontoPercentual > 0
      ? cond.descontoPercentual
      : baseOrcCentavos > 0 && economiaCentavos > 0
        ? Number(((economiaCentavos / baseOrcCentavos) * 100).toFixed(1))
        : 0;
  const descricaoLimpa = sanitizarTextoPublicoCondicao(cond.descricao || '');
  const temPix =
    cond.tipo === 'a_vista' ||
    cond.tipo === 'pix_parcelado' ||
    (cond.tipo === 'entrada_saldo' && /pix/i.test(`${cond.titulo} ${descricaoLimpa}`)) ||
    /\bpix\b/i.test(`${cond.titulo} ${descricaoLimpa}`);

  let perfilVisual: ModeloVisualProposta['perfilVisual'] = 'a_vista';
  let destaquePrincipal = formatarCentavos(valorFinalCentavos);
  let subdestaqueSecundario: string | null = null;
  let rotuloEntrada: string | null = null;
  const linhasVencimentos: LinhaParcelaDetalhe[] = [];

  if (cond.tipo === 'entrada_saldo' && cond.valorEntrada) {
    perfilVisual = 'entrada_parcelado';
    const entCent = reaisParaCentavos(cond.valorEntrada);
    const saldoCent = Math.max(0, valorFinalCentavos - entCent);
    const qtdS = Math.max(1, cond.saldoParcelas || 1);
    rotuloEntrada = `${formatarCentavos(entCent)} de entrada`;
    destaquePrincipal =
      qtdS > 1
        ? resumirDistribuicaoParcelas(distribuirParcelasCentavos(saldoCent, qtdS))
        : `+ ${formatarCentavos(saldoCent)}`;
    subdestaqueSecundario = `Total: ${formatarCentavos(valorFinalCentavos)}`;
    linhasVencimentos.push({
      rotulo: 'Entrada inicial',
      valorCentavos: entCent,
      vencimento: cond.dataEntrada ? formatarDataIsoParaBr(cond.dataEntrada) : 'No início do tratamento',
    });
    if (saldoCent > 0) {
      linhasVencimentos.push({
        rotulo: qtdS > 1 ? `Saldo em ${qtdS}x` : 'Saldo restante',
        valorCentavos: saldoCent,
        vencimento: cond.diaVencimento ? `Todo dia ${cond.diaVencimento}` : 'Conforme acordado',
      });
    }
  } else if ((cond.tipo === 'cartao' || cond.tipo === 'pix_parcelado') && (cond.parcelas || 1) > 1) {
    perfilVisual = 'parcelado';
    const qtd = Math.max(1, cond.parcelas || 1);
    destaquePrincipal = resumirDistribuicaoParcelas(distribuirParcelasCentavos(valorFinalCentavos, qtd));
    subdestaqueSecundario = `Total: ${formatarCentavos(valorFinalCentavos)}`;
    linhasVencimentos.push({
      rotulo: cond.tipo === 'cartao' ? `Cartão de crédito (${qtd}x)` : `PIX parcelado (${qtd}x)`,
      valorCentavos: valorFinalCentavos,
      vencimento: cond.tipo === 'cartao' ? 'Conforme fatura do cartão' : cond.diaVencimento ? `Todo dia ${cond.diaVencimento}` : 'Mensal',
    });
  } else {
    perfilVisual = 'a_vista';
    subdestaqueSecundario =
      economiaCentavos > 0 ? `Economia de ${formatarCentavos(economiaCentavos)}` : 'Condição à vista';
    linhasVencimentos.push({
      rotulo: sanitizarTextoPublicoCondicao(cond.titulo || 'Pagamento à vista'),
      valorCentavos: valorFinalCentavos,
      vencimento: 'No início do tratamento',
    });
  }

  return {
    id: cond.id,
    titulo: sanitizarTextoPublicoCondicao(cond.titulo || 'Opção de pagamento'),
    recomendada: Boolean(cond.destaque),
    valorFinalCentavos,
    valorBaseCentavos: Math.max(valorFinalCentavos, baseOrcCentavos),
    economiaCentavos,
    percentualEconomia,
    perfilVisual,
    destaquePrincipal,
    subdestaqueSecundario,
    rotuloEntrada,
    linhasResumoFormas: descricaoLimpa ? [{ label: 'Condição', detalhe: descricaoLimpa }] : [],
    linhasVencimentos,
    temPix,
    descricaoCanonica: descricaoLimpa || sanitizarTextoPublicoCondicao(cond.titulo || ''),
    propostaLimpa: null,
  };
}

/**
 * Bloco reutilizável de resumo transparente para o Modal de Confirmação de Aprovação
 * (exibe tratamento, proposta, valor contratado, forma de pagamento, parcelas/vencimentos e consequências).
 */
export const ResumoConfirmacaoAprovacaoPremium: React.FC<{
  tituloPlano: string;
  qtdProcedimentos: number;
  condicao: CondicaoPagamento;
  totalBaseOrcamento: number;
}> = ({ tituloPlano, qtdProcedimentos, condicao, totalBaseOrcamento }) => {
  const modelo = useMemo(
    () => montarModeloVisualProposta(condicao, totalBaseOrcamento),
    [condicao, totalBaseOrcamento]
  );

  return (
    <div className="space-y-3.5 text-xs" style={{ color: '#2B241D' }}>
      <div
        className="rounded-2xl p-4 space-y-2.5 border"
        style={{ backgroundColor: '#FAF6EE', borderColor: '#E4D8C4' }}
      >
        <div className="flex items-start justify-between gap-3">
          <span style={{ color: '#7A6E5E' }}>Tratamento escolhido</span>
          <strong className="text-right font-semibold" style={{ color: '#231E18' }}>
            {tituloPlano} ({qtdProcedimentos} {qtdProcedimentos === 1 ? 'procedimento' : 'procedimentos'})
          </strong>
        </div>

        <div className="flex items-start justify-between gap-3">
          <span style={{ color: '#7A6E5E' }}>Proposta selecionada</span>
          <strong className="text-right font-semibold" style={{ color: '#8C6F3E' }}>
            {modelo.titulo}
          </strong>
        </div>

        <div className="flex items-start justify-between gap-3">
          <span style={{ color: '#7A6E5E' }}>Forma de pagamento</span>
          <span className="text-right leading-snug max-w-[230px]" style={{ color: '#3E362C' }}>
            {modelo.descricaoCanonica}
          </span>
        </div>

        <div
          className="pt-2.5 mt-1 border-t flex items-baseline justify-between gap-3"
          style={{ borderColor: '#E4D8C4' }}
        >
          <span className="font-semibold" style={{ color: '#231E18' }}>
            Valor contratado
          </span>
          <strong className="text-lg font-bold tabular-nums whitespace-nowrap" style={{ color: '#231E18' }}>
            {formatarCentavos(modelo.valorFinalCentavos)}
          </strong>
        </div>
      </div>

      {modelo.linhasVencimentos.length > 0 && (
        <div
          className="rounded-xl p-3.5 border space-y-2"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#EAE0CE' }}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: '#8C6F3E' }}>
            <CalendarDays className="h-3.5 w-3.5" />
            Parcelas e vencimentos
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {modelo.linhasVencimentos.map((l, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 text-[11.5px] py-1 border-b last:border-b-0"
                style={{ borderColor: '#F1E8D9' }}
              >
                <div className="min-w-0">
                  <span className="font-medium block truncate" style={{ color: '#2B241D' }}>
                    {l.rotulo}
                  </span>
                  <span className="text-[10.5px]" style={{ color: '#7D705F' }}>
                    {l.vencimento}
                  </span>
                </div>
                <span className="font-semibold tabular-nums whitespace-nowrap shrink-0" style={{ color: '#231E18' }}>
                  {formatarCentavos(l.valorCentavos)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        className="rounded-xl p-3.5 border text-[11.5px] leading-relaxed flex items-start gap-2.5"
        style={{ backgroundColor: '#FBF7EF', borderColor: '#E2D3B8', color: '#5A4E3F' }}
      >
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" style={{ color: '#9C7D46' }} />
        <div>
          <strong className="block mb-0.5" style={{ color: '#2B241D' }}>
            O que acontece ao confirmar
          </strong>
          Ao confirmar, você formaliza a escolha do plano e da condição acima. Em seguida, o contrato de prestação de serviços será preparado para sua leitura e assinatura digital — sem qualquer cobrança automática no cartão neste momento.
        </div>
      </div>
    </div>
  );
};

export const ApresentacaoComercialPremium: React.FC<ApresentacaoComercialPremiumProps> = ({
  modo,
  tituloPlano,
  pacienteNome,
  clinica,
  itens,
  subtotal,
  descontoGeral,
  totalBase,
  ocultarValorTotal = false,
  validade,
  observacoes,
  versao,
  status,
  condicoes,
  condicaoSelecionadaId,
  condicaoAprovadaId,
  fotosAutorizadas = [],
  onSelecionarCondicao,
  onIniciarTratamento,
  onSolicitarAjuste,
  onAbrirFoto,
  onAbrirPix,
  onFalarWhatsApp,
  bannerStatus,
  barraSuperiorDiscreta,
}) => {
  const [detalhesAbertos, setDetalhesAbertos] = useState<Record<string, boolean>>({});

  const isAprovado = status === 'aprovado';
  const logoSrc = resolverLogoOficialClinica(clinica.logoUrl);
  const primeiroNome = extrairPrimeiroNome(pacienteNome);

  const itensNormalizados = useMemo(() => {
    return (itens || []).map((item) => {
      const nome =
        String(item.nome || item.procedimento || '').trim() ||
        String(item.descricao || '').trim() ||
        'Procedimento odontológico';
      const descricaoRaw = String(item.descricao || '').trim();
      const descricao = descricaoRaw && descricaoRaw !== nome ? descricaoRaw : null;
      const quantidade = Math.max(1, Number(item.quantidade || 1));
      const unitario = Number(item.valor ?? item.valorUnitario ?? item.preco ?? 0);
      const bonus = Boolean(item.bonus);
      return {
        nome,
        descricao,
        quantidade,
        unitario,
        totalItem: bonus ? 0 : unitario * quantidade,
        bonus,
      };
    });
  }, [itens]);

  const subtotalEfetivo = useMemo(() => {
    if (subtotal > 0) return subtotal;
    const somaItens = itensNormalizados.reduce((acc, i) => acc + i.totalItem, 0);
    return somaItens > 0 ? somaItens : totalBase;
  }, [subtotal, itensNormalizados, totalBase]);

  const totalBaseEfetivo = useMemo(() => {
    if (totalBase > 0) return totalBase;
    return Math.max(0, subtotalEfetivo - (descontoGeral || 0));
  }, [totalBase, subtotalEfetivo, descontoGeral]);

  const propostasVisiveis = useMemo(() => {
    const lista = condicoes.map((c) => ({
      cond: c,
      modelo: montarModeloVisualProposta(c, totalBaseEfetivo),
    }));
    if (!isAprovado) return lista;
    const alvoId = condicaoAprovadaId || condicoes.find((c) => c.selecionada)?.id || condicaoSelecionadaId;
    const filtradas = lista.filter((x) => x.cond.id === alvoId || x.cond.selecionada);
    return filtradas.length > 0 ? [filtradas[0]] : lista.slice(0, 1);
  }, [condicoes, totalBaseEfetivo, isAprovado, condicaoAprovadaId, condicaoSelecionadaId]);

  const condicaoAtivaObj = useMemo(() => {
    if (!condicaoSelecionadaId) return null;
    return condicoes.find((c) => c.id === condicaoSelecionadaId) || null;
  }, [condicoes, condicaoSelecionadaId]);

  const gridPropostasClass = useMemo(() => {
    const n = propostasVisiveis.length;
    if (n <= 1) return 'grid-cols-1 max-w-xl mx-auto';
    if (n === 2) return 'grid-cols-1 md:grid-cols-2';
    if (n === 4) return 'grid-cols-1 md:grid-cols-2';
    return 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';
  }, [propostasVisiveis.length]);

  const iconePerfil = (perfil: ModeloVisualProposta['perfilVisual']) => {
    switch (perfil) {
      case 'a_vista':
        return <Banknote className="h-4 w-4" />;
      case 'parcelado':
        return <CreditCard className="h-4 w-4" />;
      case 'entrada_parcelado':
        return <Wallet className="h-4 w-4" />;
      case 'parceria':
        return <Handshake className="h-4 w-4" />;
      case 'capim':
        return <Landmark className="h-4 w-4" />;
      default:
        return <Layers className="h-4 w-4" />;
    }
  };

  return (
    <div
      data-testid={modo === 'paciente' ? 'apresentacao-premium-paciente' : 'apresentacao-premium-presencial'}
      className="min-h-full w-full overflow-x-hidden antialiased selection:bg-[#D8C299]/40"
      style={{
        background: 'linear-gradient(180deg, #F5EFE4 0%, #FAF7F1 38%, #F4EDE1 100%)',
        color: '#231E18',
        fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Barra superior discreta exclusiva para o profissional no Modo Presencial */}
      {barraSuperiorDiscreta && (
        <div
          className="sticky top-0 z-30 border-b backdrop-blur-md"
          style={{ backgroundColor: 'rgba(250, 246, 238, 0.92)', borderColor: '#E5D9C4' }}
        >
          {barraSuperiorDiscreta}
        </div>
      )}

      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-10 py-8 sm:py-12 lg:py-16 space-y-10 sm:space-y-14">
        {/* 1. CABEÇALHO INSTITUCIONAL BOUTIQUE */}
        <header
          data-testid="cabecalho-institucional-premium"
          className="relative rounded-3xl border px-6 py-9 sm:px-10 sm:py-12 text-center shadow-[0_12px_40px_-24px_rgba(74,56,28,0.22)] overflow-hidden"
          style={{
            background: 'linear-gradient(180deg, #FFFDF9 0%, #FAF5EB 100%)',
            borderColor: '#E4D7C1',
          }}
        >
          {/* Moldura interna dourada suave inspirada na identidade oficial */}
          <div
            className="pointer-events-none absolute inset-3 rounded-2xl border opacity-70"
            style={{ borderColor: '#DFCDAE' }}
          />

          <div className="relative z-10 flex flex-col items-center space-y-5 max-w-2xl mx-auto">
            {/* Logotipo oficial Dra. Rosângela */}
            <div className="flex flex-col items-center space-y-2.5">
              <img
                src={logoSrc}
                alt={clinica.nome || 'Dra. Rosângela Duracenski — Lapidação de Sorrisos'}
                data-testid="logo-oficial-apresentacao"
                className="h-14 sm:h-16 md:h-20 w-auto max-w-[280px] sm:max-w-[340px] object-contain"
              />
              <div className="flex items-center gap-3 w-44 justify-center">
                <span className="h-px flex-1" style={{ backgroundColor: '#D6BF97' }} />
                <span className="h-1.5 w-1.5 rotate-45 inline-block" style={{ backgroundColor: '#B5935A' }} />
                <span className="h-px flex-1" style={{ backgroundColor: '#D6BF97' }} />
              </div>
              <p
                className="text-base sm:text-lg italic tracking-wide"
                style={{
                  fontFamily: "'Cormorant Garamond', Georgia, serif",
                  color: '#8E7142',
                }}
              >
                Lapidando sorrisos.
              </p>
            </div>

            {/* Saudação personalizada apenas com o primeiro nome do paciente */}
            {primeiroNome && (
              <div
                className="inline-flex items-center gap-2 rounded-full border px-4 py-1 text-xs font-medium tracking-wide"
                style={{
                  backgroundColor: '#FBF7EE',
                  borderColor: '#E3D4B9',
                  color: '#735C36',
                }}
              >
                <span>Preparado especialmente para {primeiroNome}</span>
              </div>
            )}

            {/* Título Editorial Principal */}
            <div className="space-y-3 pt-1">
              <h1
                className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight leading-[1.12]"
                style={{
                  fontFamily: "'Cormorant Garamond', Georgia, serif",
                  color: '#211C16',
                }}
              >
                Seu novo sorriso começa aqui.
              </h1>
              <p
                className="text-sm sm:text-base leading-relaxed max-w-xl mx-auto font-normal"
                style={{ color: '#5E5447' }}
              >
                Cada detalhe foi planejado para valorizar sua beleza, respeitar sua individualidade e transformar sua experiência ao sorrir.
              </p>
            </div>

            {/* Metadados elegantes e discretos */}
            <div
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-2 text-xs"
              style={{ color: '#7D705F' }}
            >
              {clinica.dentistaResponsavel && (
                <span>
                  {clinica.dentistaResponsavel}
                  {clinica.cro ? ` • ${clinica.cro}` : ''}
                </span>
              )}
              {validade && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5" style={{ color: '#A5854D' }} />
                  Proposta válida até {validade}
                </span>
              )}
              {(versao || 1) > 1 && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-medium border"
                  style={{ backgroundColor: '#F7EFE1', borderColor: '#DFCEB0', color: '#7C6238' }}
                >
                  Proposta atualizada • v{versao}
                </span>
              )}
              {isAprovado && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Plano aprovado
                </span>
              )}
            </div>
          </div>
        </header>

        {/* Slot opcional para banners de status (Aprovado + Contrato / Ajuste Solicitado / Nova Proposta) */}
        {bannerStatus}

        {/* 2. PLANEJAMENTO VISUAL — FOTOGRAFIAS (100% OCULTO QUANDO VAZIO!) */}
        {fotosAutorizadas.length > 0 && (
          <section data-testid="secao-planejamento-visual" className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div className="space-y-1">
                <span
                  className="text-[11px] font-semibold uppercase tracking-[0.18em] block"
                  style={{ color: '#9D7F4C' }}
                >
                  Planejamento visual
                </span>
                <h2
                  className="text-2xl sm:text-3xl font-medium"
                  style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
                >
                  Referências do seu planejamento
                </h2>
              </div>
              <span className="text-xs inline-flex items-center gap-1.5" style={{ color: '#7A6E5E' }}>
                <Camera className="h-3.5 w-3.5" style={{ color: '#A5854D' }} />
                {fotosAutorizadas.length} {fotosAutorizadas.length === 1 ? 'imagem autorizada' : 'imagens autorizadas'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {fotosAutorizadas.map((foto, idx) => (
                <button
                  key={foto.id || idx}
                  type="button"
                  onClick={() => onAbrirFoto?.(foto)}
                  className="group text-left rounded-2xl overflow-hidden border transition-all duration-300 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#B6955C]"
                  style={{ backgroundColor: '#FFFDF9', borderColor: '#E6DAC7' }}
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[#EFE8DC]">
                    <img
                      src={foto.url}
                      alt={foto.titulo || `Planejamento ${idx + 1}`}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                  </div>
                  {(foto.titulo || foto.descricao) && (
                    <div className="p-3.5 space-y-0.5">
                      {foto.titulo && (
                        <p className="text-xs font-semibold truncate" style={{ color: '#231E18' }}>
                          {foto.titulo}
                        </p>
                      )}
                      {foto.descricao && (
                        <p className="text-[11px] line-clamp-2 leading-relaxed" style={{ color: '#6D6254' }}>
                          {foto.descricao}
                        </p>
                      )}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 3. SEU PLANO DE TRATAMENTO */}
        <section data-testid="secao-plano-tratamento" className="space-y-5">
          <div className="space-y-1.5">
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.18em] block"
              style={{ color: '#9D7F4C' }}
            >
              Seu plano de tratamento
            </span>
            <h2
              className="text-2xl sm:text-3xl font-medium leading-tight"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              {tituloPlano}
            </h2>
          </div>

          <div
            className="rounded-3xl border overflow-hidden shadow-[0_8px_30px_-24px_rgba(74,56,28,0.18)]"
            style={{ backgroundColor: '#FFFDF9', borderColor: '#E6DAC7' }}
          >
            <div className="divide-y" style={{ borderColor: '#EFE6D7' }}>
              {itensNormalizados.map((item, idx) => (
                <div
                  key={idx}
                  className="px-5 sm:px-7 py-4 sm:py-5 flex items-start sm:items-center justify-between gap-4 transition-colors hover:bg-[#FBF8F1]"
                  style={{ borderColor: '#EFE6D7' }}
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-medium leading-snug" style={{ color: '#231E18' }}>
                        {item.nome}
                      </span>
                      {item.quantidade > 1 && (
                        <span
                          className="text-[11px] font-medium rounded-full px-2.5 py-0.5 border whitespace-nowrap"
                          style={{ backgroundColor: '#F7F1E5', borderColor: '#E5D8C2', color: '#745E3B' }}
                        >
                          {item.quantidade}x
                        </span>
                      )}
                    </div>
                    {item.descricao && (
                      <p className="text-xs leading-relaxed" style={{ color: '#6E6254' }}>
                        {item.descricao}
                      </p>
                    )}
                    {item.quantidade > 1 && !item.bonus && (
                      <p className="text-[11.5px] tabular-nums" style={{ color: '#8A7D6C' }}>
                        {formatMoney(item.unitario)} por unidade
                      </p>
                    )}
                  </div>

                  <div className="shrink-0 text-right pt-0.5 sm:pt-0">
                    {item.bonus ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800 whitespace-nowrap">
                        Cortesia / Bônus
                      </span>
                    ) : (
                      <span
                        className="text-sm sm:text-base font-semibold tabular-nums whitespace-nowrap"
                        style={{ color: '#231E18' }}
                      >
                        {formatMoney(item.totalItem)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {observacoes && (
              <div
                className="px-5 sm:px-7 py-4 border-t text-xs sm:text-sm leading-relaxed space-y-1"
                style={{ backgroundColor: '#FAF5EB', borderColor: '#EAE0CE', color: '#564C40' }}
              >
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: '#8E7142' }}>
                  <Info className="h-3.5 w-3.5" />
                  Orientações do seu plano
                </span>
                <p className="whitespace-pre-line">{observacoes}</p>
              </div>
            )}
          </div>
        </section>

        {/* 4. INVESTIMENTO NO SEU SORRISO (claro, sem repetição desnecessária) */}
        <section data-testid="secao-investimento-sorriso">
          {ocultarValorTotal ? (
            <div
              className="rounded-3xl border px-6 py-6 sm:px-8 sm:py-7 space-y-2"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#E5D8C2' }}
            >
              <span
                className="text-[11px] font-semibold uppercase tracking-[0.18em] block"
                style={{ color: '#9D7F4C' }}
              >
                Investimento no seu sorriso
              </span>
              <h3
                className="text-xl sm:text-2xl font-medium"
                style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
              >
                Opções alternativas de tratamento
              </h3>
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: '#615648' }}>
                Os procedimentos acima apresentam alternativas clínicas individuais para sua livre decisão, sem soma cumulativa de opções excludentes.
              </p>
            </div>
          ) : (
            <div
              className="rounded-3xl border px-6 py-6 sm:px-8 sm:py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_8px_30px_-24px_rgba(74,56,28,0.16)]"
              style={{
                background: 'linear-gradient(135deg, #FFFDF9 0%, #F9F2E5 100%)',
                borderColor: '#E3D4BC',
              }}
            >
              <div className="space-y-1">
                <span
                  className="text-[11px] font-semibold uppercase tracking-[0.18em] block"
                  style={{ color: '#9D7F4C' }}
                >
                  Investimento no seu sorriso
                </span>
                <h3
                  className="text-xl sm:text-2xl font-medium"
                  style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
                >
                  Valor base do plano de tratamento
                </h3>
                {descontoGeral > 0 && (
                  <p className="text-xs font-medium text-emerald-800">
                    Condição especial aplicada: economia de {formatMoney(descontoGeral)} sobre {formatMoney(subtotalEfetivo)}
                  </p>
                )}
              </div>

              <div className="sm:text-right space-y-0.5 shrink-0">
                {descontoGeral > 0 && (
                  <span className="text-xs line-through block tabular-nums whitespace-nowrap" style={{ color: '#8F8271' }}>
                    {formatMoney(subtotalEfetivo)}
                  </span>
                )}
                <span
                  className="text-3xl sm:text-4xl font-semibold tracking-tight tabular-nums whitespace-nowrap block"
                  style={{ color: '#211C16' }}
                >
                  {formatMoney(totalBaseEfetivo)}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* 5. CONDIÇÕES DE PAGAMENTO — CARTÕES ELEGANTES E INDEPENDENTES */}
        <section data-testid="secao-condicoes-pagamento" className="space-y-6">
          <div className="text-center max-w-xl mx-auto space-y-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.18em] block"
              style={{ color: '#9D7F4C' }}
            >
              {isAprovado ? 'Condição escolhida' : 'Condições de pagamento'}
            </span>
            <h2
              className="text-3xl sm:text-4xl font-medium leading-tight"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
            >
              {isAprovado ? 'Condição confirmada para o seu tratamento.' : 'Escolha a melhor condição para você.'}
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed" style={{ color: '#615648' }}>
              {isAprovado
                ? 'Esta foi a opção selecionada e formalizada para dar início ao seu novo sorriso.'
                : 'Preparamos opções para facilitar a realização do seu novo sorriso.'}
            </p>
          </div>

          <div className={cn('grid gap-4 sm:gap-5', gridPropostasClass)}>
            {propostasVisiveis.map(({ cond, modelo }, idx) => {
              const isSelected = isAprovado ? true : cond.id === condicaoSelecionadaId;
              const isDetalheAberto = Boolean(detalhesAbertos[cond.id]);

              return (
                <div
                  key={cond.id || idx}
                  data-testid={`cartao-proposta-premium-${idx}`}
                  role={isAprovado ? undefined : 'button'}
                  tabIndex={isAprovado ? undefined : 0}
                  onClick={() => !isAprovado && onSelecionarCondicao(cond.id)}
                  onKeyDown={(e) => {
                    if (!isAprovado && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onSelecionarCondicao(cond.id);
                    }
                  }}
                  className={cn(
                    'rounded-3xl border p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-300 relative text-left',
                    !isAprovado && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_16px_36px_-22px_rgba(74,56,28,0.28)]',
                    isSelected
                      ? 'shadow-[0_14px_34px_-18px_rgba(140,111,62,0.34)]'
                      : 'shadow-[0_6px_22px_-18px_rgba(74,56,28,0.16)]'
                  )}
                  style={{
                    backgroundColor: isSelected ? '#FFFDF8' : '#FFFDFB',
                    borderColor: isSelected ? '#A88952' : '#E6DAC7',
                    boxShadow: isSelected ? '0 0 0 2px rgba(168, 137, 82, 0.28), 0 14px 34px -18px rgba(140,111,62,0.28)' : undefined,
                  }}
                >
                  <div className="space-y-4">
                    {/* Cabeçalho do cartão */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {modelo.recomendada && (
                            <span
                              data-testid={`badge-condicao-recomendada-${idx}`}
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide border"
                              style={{
                                backgroundColor: '#F7EEDB',
                                borderColor: '#D8BE8C',
                                color: '#7D6031',
                              }}
                            >
                              <Sparkles className="h-3 w-3" />
                              Condição recomendada
                            </span>
                          )}
                          {modelo.economiaCentavos > 0 && (
                            <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-800 whitespace-nowrap">
                              Economia de {formatarCentavos(modelo.economiaCentavos)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span style={{ color: '#9D7F4C' }} className="shrink-0">
                            {iconePerfil(modelo.perfilVisual)}
                          </span>
                          <h3 className="text-sm sm:text-base font-semibold leading-snug" style={{ color: '#231E18' }}>
                            {modelo.titulo}
                          </h3>
                        </div>
                      </div>

                      {/* Indicador de seleção circular elegante */}
                      <div
                        className="h-6 w-6 rounded-full border flex items-center justify-center shrink-0 transition-all"
                        style={{
                          backgroundColor: isSelected ? '#8C6F3E' : '#FAF6EE',
                          borderColor: isSelected ? '#8C6F3E' : '#D4C5AC',
                          color: '#FFFDF9',
                        }}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5 stroke-[2.8]" />}
                      </div>
                    </div>

                    {/* Área de Destaque Comercial (Parcela ou À vista em evidência, Total sempre claro!) */}
                    <div
                      className="rounded-2xl px-4 py-4 border space-y-1.5"
                      style={{
                        backgroundColor: isSelected ? '#FBF6EB' : '#FAF7F0',
                        borderColor: isSelected ? '#E2CFAF' : '#EDE4D5',
                      }}
                    >
                      {modelo.rotuloEntrada && (
                        <p className="text-sm font-semibold tabular-nums" style={{ color: '#7D6031' }}>
                          {modelo.rotuloEntrada}
                        </p>
                      )}

                      <div
                        className="text-2xl sm:text-[26px] font-semibold tracking-tight tabular-nums leading-tight break-words"
                        style={{ color: '#211C16' }}
                      >
                        {modelo.destaquePrincipal}
                      </div>

                      {modelo.subdestaqueSecundario && (
                        <p className="text-xs sm:text-[13px] font-medium tabular-nums" style={{ color: '#615648' }}>
                          {modelo.subdestaqueSecundario}
                        </p>
                      )}

                      {modelo.perfilVisual === 'combinada' && modelo.linhasResumoFormas.length > 0 && (
                        <div className="pt-2 mt-2 border-t space-y-1" style={{ borderColor: '#E9DFCE' }}>
                          {modelo.linhasResumoFormas.map((lr, lIdx) => (
                            <p key={lIdx} className="text-xs leading-snug" style={{ color: '#4E4438' }}>
                              <strong className="font-semibold" style={{ color: '#231E18' }}>{lr.label}:</strong> {lr.detalhe}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Seção Expansível: Vencimentos e detalhes completos */}
                    {modelo.linhasVencimentos.length > 0 && (
                      <div className="space-y-2">
                        <button
                          type="button"
                          data-testid={`btn-detalhes-proposta-${idx}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setDetalhesAbertos((prev) => ({ ...prev, [cond.id]: !prev[cond.id] }));
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium transition-colors hover:opacity-80"
                          style={{ color: '#8C6F3E' }}
                        >
                          <CalendarDays className="h-3.5 w-3.5" />
                          <span>{isDetalheAberto ? 'Ocultar vencimentos e detalhes' : 'Ver vencimentos e detalhes'}</span>
                          {isDetalheAberto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>

                        {isDetalheAberto && (
                          <div
                            data-testid={`detalhes-proposta-expandidos-${idx}`}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-2xl border p-3.5 space-y-2 text-xs"
                            style={{ backgroundColor: '#FFFDF9', borderColor: '#EAE0CE' }}
                          >
                            {modelo.linhasVencimentos.map((l, lIdx) => (
                              <div
                                key={lIdx}
                                className="flex items-center justify-between gap-3 py-1 border-b last:border-b-0"
                                style={{ borderColor: '#F2EADD' }}
                              >
                                <div className="min-w-0">
                                  <span className="font-medium block truncate" style={{ color: '#231E18' }}>
                                    {l.rotulo}
                                  </span>
                                  <span className="text-[11px]" style={{ color: '#7D705F' }}>
                                    {l.vencimento}
                                  </span>
                                </div>
                                <span className="font-semibold tabular-nums whitespace-nowrap shrink-0" style={{ color: '#231E18' }}>
                                  {formatarCentavos(l.valorCentavos)}
                                </span>
                              </div>
                            ))}

                            {modelo.temPix && onAbrirPix && (
                              <div className="pt-2 border-t" style={{ borderColor: '#EFE6D7' }}>
                                <button
                                  type="button"
                                  onClick={() => onAbrirPix(cond)}
                                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-900"
                                >
                                  <QrCode className="h-3.5 w-3.5" />
                                  Ver chave e QR Code PIX
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Rodapé discreto de seleção do cartão */}
                  {!isAprovado && (
                    <div
                      className="pt-3 border-t flex items-center justify-between gap-2 text-xs"
                      style={{ borderColor: '#EFE6D7' }}
                    >
                      <span
                        className="font-semibold"
                        style={{ color: isSelected ? '#8C6F3E' : '#7D705F' }}
                      >
                        {isSelected ? 'Condição selecionada' : 'Selecionar esta condição'}
                      </span>
                      <ArrowRight
                        className={cn('h-3.5 w-3.5 transition-transform', isSelected && 'translate-x-0.5')}
                        style={{ color: isSelected ? '#8C6F3E' : '#A99C8A' }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 6. EXPERIÊNCIA ACOLHEDORA DE APROVAÇÃO */}
        {!isAprovado && (
          <section
            data-testid="secao-aprovacao-acolhedora"
            className="rounded-3xl border px-6 py-8 sm:px-10 sm:py-10 text-center space-y-6 shadow-[0_12px_40px_-26px_rgba(74,56,28,0.22)]"
            style={{
              background: 'linear-gradient(180deg, #FFFDF9 0%, #F9F2E5 100%)',
              borderColor: '#E2D3B9',
            }}
          >
            <div className="space-y-2 max-w-xl mx-auto">
              <h3
                className="text-2xl sm:text-3xl font-medium"
                style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#211C16' }}
              >
                {condicaoAtivaObj
                  ? 'Tudo pronto para dar o próximo passo.'
                  : 'Selecione uma das condições acima para continuar.'}
              </h3>
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: '#615648' }}>
                {condicaoAtivaObj
                  ? `Condição selecionada: ${sanitizarTextoPublicoCondicao(condicaoAtivaObj.titulo)}. Antes de confirmar, você revisará todos os detalhes com total transparência.`
                  : 'Clique na opção de pagamento que melhor se adapta ao seu momento. Selecionar uma condição não aprova nem gera cobrança automaticamente.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                type="button"
                data-testid="btn-iniciar-tratamento"
                disabled={!condicaoAtivaObj}
                onClick={onIniciarTratamento}
                className="w-full sm:w-auto min-h-[52px] px-8 py-3.5 rounded-full text-sm font-semibold tracking-wide transition-all duration-200 inline-flex items-center justify-center gap-2 shadow-md disabled:opacity-45 disabled:cursor-not-allowed hover:opacity-95 active:scale-[0.99]"
                style={{
                  backgroundColor: '#262018',
                  color: '#FAF6EE',
                }}
              >
                <CheckCircle2 className="h-4 w-4" style={{ color: '#D9BC84' }} />
                Quero iniciar meu tratamento
              </button>

              {onSolicitarAjuste && (
                <button
                  type="button"
                  data-testid="btn-conversar-condicoes"
                  onClick={onSolicitarAjuste}
                  className="w-full sm:w-auto min-h-[52px] px-7 py-3.5 rounded-full text-sm font-medium border transition-all duration-200 inline-flex items-center justify-center gap-2 hover:bg-[#F5ECDC]"
                  style={{
                    backgroundColor: '#FFFDF9',
                    borderColor: '#D6C4A5',
                    color: '#463C30',
                  }}
                >
                  <MessageCircle className="h-4 w-4" style={{ color: '#9D7F4C' }} />
                  Gostaria de conversar sobre as condições
                </button>
              )}
            </div>

            <div
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11.5px] pt-1"
              style={{ color: '#7D705F' }}
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" style={{ color: '#9D7F4C' }} />
                Ambiente seguro e privado
              </span>
              <span>•</span>
              <span>Sem cobrança automática no cartão</span>
              <span>•</span>
              <span>Revisão completa antes da confirmação</span>
            </div>
          </section>
        )}

        {/* 7. RODAPÉ INSTITUCIONAL ELEGANTE */}
        <footer className="pt-4 pb-6 text-center space-y-4">
          {modo === 'paciente' && onFalarWhatsApp && (
            <div className="space-y-2.5">
              <p className="text-xs" style={{ color: '#766959' }}>
                Ficou com alguma dúvida sobre seu planejamento? Estamos à disposição para cuidar de você.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {clinica.telefone && (
                  <button
                    type="button"
                    onClick={onFalarWhatsApp}
                    className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition-colors hover:bg-[#F5ECDC]"
                    style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD2BC', color: '#3E352B' }}
                  >
                    <Phone className="h-3.5 w-3.5" style={{ color: '#9D7F4C' }} />
                    {clinica.telefone}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onFalarWhatsApp}
                  className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50/70 border-emerald-200 hover:bg-emerald-50 transition-colors"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Falar pelo WhatsApp
                </button>
              </div>
            </div>
          )}

          <div className="space-y-1 pt-2">
            <p
              className="text-sm italic"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: '#8E7142' }}
            >
              Lapidando sorrisos.
            </p>
            <p className="text-[11px]" style={{ color: '#8F8271' }}>
              © {new Date().getFullYear()} {clinica.nome || 'Dra. Rosângela Duracenski — Odontologia Estética'}
              {clinica.cro ? ` • ${clinica.cro}` : ''}
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default ApresentacaoComercialPremium;
