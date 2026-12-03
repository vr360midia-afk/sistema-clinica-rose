import React, { useState } from 'react';
import { Lock, ChevronDown, ChevronUp, ShieldCheck, CreditCard, Wallet, Handshake, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatMoney } from '@/utils/exportCsv';
import { useMaquinasCartao } from '@/hooks/useMaquinasCartao';
import {
  type PropostaComercialCanonica,
  calcularSimulacaoFinanceiraInterna,
  centavosParaReais,
} from '@/utils/composicaoFinanceira';

interface SimulacaoFinanceiraInternaProps {
  proposta: PropostaComercialCanonica;
  defaultOpen?: boolean;
  className?: string;
}

/**
 * Seção recolhível "Simulação Financeira Interna" (Req 12).
 * Exibe visão confidencial da clínica diferenciando estimativa de recebimento efetivo.
 * NUNCA exibida em PDFs, contratos, WhatsApp ou páginas públicas.
 */
export const SimulacaoFinanceiraInterna: React.FC<SimulacaoFinanceiraInternaProps> = ({
  proposta,
  defaultOpen = false,
  className = '',
}) => {
  const [aberta, setAberta] = useState(defaultOpen);
  const { operadoras, operadoraPadrao } = useMaquinasCartao();

  const sim = calcularSimulacaoFinanceiraInterna(proposta, operadoras, operadoraPadrao);

  return (
    <div
      className={`rounded-xl border border-amber-500/30 bg-amber-500/5 dark:bg-amber-950/15 overflow-hidden ${className}`}
    >
      <button
        type="button"
        onClick={() => setAberta((v) => !v)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-amber-500/10 transition-colors text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-6 w-6 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <Lock className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-200 block truncate">
              Simulação Financeira Interna
            </span>
            <span className="text-[10px] text-amber-700/80 dark:text-amber-300/80 block truncate">
              Receita líquida estimada: <strong>{formatMoney(sim.receitaLiquidaTotalEstimada)}</strong>
              {sim.temCartao && sim.valorDescontadoTaxas > 0
                ? ` (taxas estimadas: -${formatMoney(sim.valorDescontadoTaxas)})`
                : ''}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Badge
            variant="outline"
            className="hidden sm:inline-flex text-[10px] font-semibold bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300 gap-1"
          >
            <ShieldCheck className="h-3 w-3" />
            Uso interno
          </Badge>
          {aberta ? (
            <ChevronUp className="h-4 w-4 text-amber-700 dark:text-amber-300" />
          ) : (
            <ChevronDown className="h-4 w-4 text-amber-700 dark:text-amber-300" />
          )}
        </div>
      </button>

      {aberta && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-amber-500/20 space-y-3">
          {sim.temCartao && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-lg bg-background/90 border border-border/80">
                <span className="text-[10px] text-muted-foreground block">Bruto no cartão</span>
                <span className="text-sm font-bold text-foreground">
                  {formatMoney(sim.valorBrutoCartao)}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-background/90 border border-border/80">
                <span className="text-[10px] text-muted-foreground block">Taxa da operadora</span>
                <span className="text-sm font-bold text-amber-700 dark:text-amber-400">
                  {sim.taxaMediaPercentual.toFixed(2)}%
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-background/90 border border-rose-500/20">
                <span className="text-[10px] text-rose-600 dark:text-rose-400 block">Valor descontado</span>
                <span className="text-sm font-bold text-rose-600 dark:text-rose-400">
                  -{formatMoney(sim.valorDescontadoTaxas)}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold block">
                  Líquido estimado no cartão
                </span>
                <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                  {formatMoney(sim.liquidoEstimadoCartao)}
                </span>
              </div>
            </div>
          )}

          {sim.detalhesCartoes.length > 1 && (
            <div className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Detalhamento por transação de cartão
              </span>
              {sim.detalhesCartoes.map((d, i) => (
                <div
                  key={d.formaId || i}
                  className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-md bg-background/80 border border-border/60"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <CreditCard className="h-3 w-3 text-primary" />
                    {d.operadoraNome} ({d.isDebito ? 'Débito' : `${d.parcelas}x`})
                  </span>
                  <span className="text-muted-foreground">
                    Bruto {formatMoney(centavosParaReais(d.valorBrutoCentavos))} • Taxa {d.taxaPercentual.toFixed(2)}% (-
                    {formatMoney(centavosParaReais(d.taxaValorCentavos))}) •{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      Líquido {formatMoney(centavosParaReais(d.valorLiquidoCentavos))}
                    </strong>
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="p-2.5 rounded-lg bg-background/90 border border-border/80">
              <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                <Wallet className="h-3 w-3" /> Previsto nos demais meios
              </span>
              <span className="text-sm font-bold text-foreground">
                {formatMoney(sim.valoresPrevistosOutrosMeios)}
              </span>
              <span className="text-[9px] text-muted-foreground block">
                PIX, boleto, dinheiro e repasse de financiamento
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
              <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold block">
                Receita líquida total estimada
              </span>
              <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                {formatMoney(sim.receitaLiquidaTotalEstimada)}
              </span>
              <span className="text-[9px] text-emerald-700/80 dark:text-emerald-300/80 block">
                Estimativa após taxas (não representa caixa recebido)
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-background/90 border border-border/80">
              <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Efetivamente recebido
              </span>
              <span className="text-sm font-bold text-foreground">
                {formatMoney(sim.valoresEfetivamenteRecebidos)}
              </span>
              <span className="text-[9px] text-muted-foreground block">
                Somente valores liquidados / quitados no caixa
              </span>
            </div>
          </div>

          {sim.valorCompensacaoParceria > 0 && (
            <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/25 text-[11px] text-purple-800 dark:text-purple-300 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold">
                <Handshake className="h-3.5 w-3.5" />
                Compensação por parceria (não entra como dinheiro em caixa):
              </span>
              <strong>{formatMoney(sim.valorCompensacaoParceria)}</strong>
            </div>
          )}

          <p className="text-[10px] text-amber-800/85 dark:text-amber-300/85 leading-relaxed">
            Informação confidencial protegida no frontend e no backend. Taxas, operadoras e estimativas líquidas nunca são exibidas em PDFs, contratos, links públicos ou mensagens de WhatsApp.
          </p>
        </div>
      )}
    </div>
  );
};

export default SimulacaoFinanceiraInterna;
