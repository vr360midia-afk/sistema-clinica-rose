import React from 'react';
import { AlertCircle, CheckCircle2, Gift, Layers, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  type PropostaComercialCanonica,
  calcularPercentualPorValorCentavos,
  formatarCentavos,
  gerarResumoFinanceiroContratual,
  validarOrcamentoCompletoV3,
} from '@/utils/composicaoFinanceira';
import type { OrcamentoItem } from '@/hooks/useOrcamentos';

export interface OrcamentoResumoFinanceiroProps {
  itens: OrcamentoItem[];
  subtotalCentavos: number;
  descontoCentavos: number;
  totalCentavos: number;
  ocultarValorTotal: boolean;
  propostas: PropostaComercialCanonica[];
  propostaDestaqueId: string | null;
  etapaAtual: 1 | 2 | 3;
  onIrParaEtapa?: (etapa: 1 | 2 | 3) => void;
}

/**
 * Painel lateral de resumo financeiro em tempo real para Desktop amplo (xl+).
 * Atualiza instantaneamente com qualquer edição de quantidade, valor unitário, bônus ou desconto.
 */
export const OrcamentoResumoFinanceiroCard: React.FC<OrcamentoResumoFinanceiroProps> = ({
  itens,
  subtotalCentavos,
  descontoCentavos,
  totalCentavos,
  ocultarValorTotal,
  propostas,
  propostaDestaqueId,
  etapaAtual,
  onIrParaEtapa,
}) => {
  const totalUnidades = itens.reduce((acc, i) => acc + Math.max(1, Number(i.quantidade) || 1), 0);
  const qtdBonus = itens.filter((i) => i.bonus).length;
  const percentualDesconto = calcularPercentualPorValorCentavos(descontoCentavos, subtotalCentavos);

  const validacao = validarOrcamentoCompletoV3({
    itens,
    descontoGeralCentavos: descontoCentavos,
    ocultarValorTotal,
    propostas,
    exigirConfirmacaoDescontoElevado: true,
  });

  const propostaDestaque =
    propostas.find((p) => p.id === propostaDestaqueId) || propostas[0] || null;
  const resumoDestaque = propostaDestaque
    ? gerarResumoFinanceiroContratual(propostaDestaque)
    : null;

  return (
    <aside
      data-testid="resumo-financeiro-lateral"
      className="rounded-2xl border border-border/80 bg-card/95 p-4 space-y-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-border/70">
        <div className="flex items-center gap-2 min-w-0">
          <Receipt className="h-4 w-4 text-primary shrink-0" />
          <h3 className="text-sm font-bold text-foreground truncate">Resumo financeiro</h3>
        </div>
        <Badge
          variant={validacao.valido ? 'secondary' : 'destructive'}
          className={`text-[10px] shrink-0 ${
            validacao.valido
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
              : ''
          }`}
        >
          {validacao.valido ? 'Consistente' : 'Revisar'}
        </Badge>
      </div>

      {/* Métricas principais */}
      <div className="space-y-2.5 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Procedimentos</span>
          <div className="text-right">
            <span className="text-xs font-semibold text-foreground tabular-nums">
              {itens.length} {itens.length === 1 ? 'item' : 'itens'}
            </span>
            {totalUnidades > itens.length && (
              <span className="text-[11px] text-muted-foreground ml-1 tabular-nums">
                ({totalUnidades} un.)
              </span>
            )}
          </div>
        </div>

        {qtdBonus > 0 && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Gift className="h-3 w-3 text-emerald-600" /> Itens bônus
            </span>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {qtdBonus} {qtdBonus === 1 ? 'cortesia' : 'cortesias'}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Subtotal</span>
          <span
            data-testid="resumo-lateral-subtotal"
            className="text-xs font-semibold text-foreground tabular-nums"
          >
            {formatarCentavos(subtotalCentavos)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Desconto</span>
          <span
            data-testid="resumo-lateral-desconto"
            className={`text-xs font-semibold tabular-nums ${
              descontoCentavos > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-muted-foreground'
            }`}
          >
            {descontoCentavos > 0
              ? `-${formatarCentavos(descontoCentavos)} (${percentualDesconto.toLocaleString('pt-BR', {
                  maximumFractionDigits: 1,
                })}%)`
              : 'R$ 0,00'}
          </span>
        </div>

        <div className="pt-2.5 border-t border-border/70 flex items-baseline justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Valor final
          </span>
          {ocultarValorTotal ? (
            <span className="text-xs font-semibold text-primary text-right">
              Opções independentes
            </span>
          ) : (
            <span
              data-testid="resumo-lateral-valor-final"
              className="text-lg font-extrabold text-primary tabular-nums"
            >
              {formatarCentavos(totalCentavos)}
            </span>
          )}
        </div>
      </div>

      {/* Propostas comerciais */}
      {!ocultarValorTotal && (
        <div className="pt-3 border-t border-border/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-primary" />
              Propostas ({propostas.length})
            </span>
            {etapaAtual !== 2 && onIrParaEtapa && (
              <button
                type="button"
                onClick={() => onIrParaEtapa(2)}
                className="min-h-0 text-[11px] font-semibold text-primary hover:underline"
              >
                Configurar
              </button>
            )}
          </div>

          {propostas.length === 0 ? (
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Nenhuma condição de pagamento configurada ainda. Avance para a etapa 2 para definir.
            </p>
          ) : (
            <div className="space-y-1.5">
              {propostas.slice(0, 4).map((p, idx) => {
                const isDestaque = p.id === propostaDestaque?.id;
                return (
                  <div
                    key={p.id}
                    className={`rounded-lg border px-2.5 py-2 text-xs ${
                      isDestaque
                        ? 'border-primary/40 bg-primary/5'
                        : 'border-border/60 bg-muted/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-semibold text-foreground truncate">
                        {p.titulo || `Opção ${idx + 1}`}
                      </span>
                      <span className="font-bold text-foreground tabular-nums shrink-0">
                        {formatarCentavos(p.valorFinalCentavos)}
                      </span>
                    </div>
                  </div>
                );
              })}
              {propostas.length > 4 && (
                <p className="text-[11px] text-muted-foreground">
                  +{propostas.length - 4} opção(ões) adicional(is)
                </p>
              )}
              {resumoDestaque && (
                <div className="pt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Saldo direto à clínica</span>
                  <strong className="text-foreground tabular-nums">
                    {formatarCentavos(resumoDestaque.saldoDiretoClinicaCentavos)}
                  </strong>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Status de validação resumido */}
      <div
        className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
          validacao.valido
            ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300'
            : 'border-rose-500/35 bg-rose-500/5 text-rose-800 dark:text-rose-300'
        }`}
      >
        {validacao.valido ? (
          <>
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600" />
            <span>Valores e composição prontos para salvar.</span>
          </>
        ) : (
          <>
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-600" />
            <span className="leading-snug">{validacao.erros[0] || 'Verifique os valores.'}</span>
          </>
        )}
      </div>
    </aside>
  );
};

/**
 * Barra compacta de resumo financeiro exibida acima do rodapé em Mobile/Tablet (< xl).
 */
export const OrcamentoResumoCompactoBar: React.FC<{
  qtdItens: number;
  subtotalCentavos: number;
  descontoCentavos: number;
  totalCentavos: number;
  ocultarValorTotal: boolean;
}> = ({ qtdItens, subtotalCentavos, descontoCentavos, totalCentavos, ocultarValorTotal }) => {
  return (
    <div
      data-testid="resumo-financeiro-compacto"
      className="xl:hidden px-3 sm:px-6 py-2 border-t border-border/70 bg-muted/35 shrink-0 flex items-center justify-between gap-2 text-xs"
    >
      <div className="flex items-center gap-2 min-w-0 truncate text-muted-foreground">
        <span className="font-semibold text-foreground shrink-0">
          {qtdItens} {qtdItens === 1 ? 'item' : 'itens'}
        </span>
        <span aria-hidden="true">•</span>
        <span className="truncate tabular-nums">
          Sub: {formatarCentavos(subtotalCentavos)}
          {descontoCentavos > 0 ? ` (-${formatarCentavos(descontoCentavos)})` : ''}
        </span>
      </div>
      <div className="shrink-0 text-right">
        {ocultarValorTotal ? (
          <span className="text-[11px] font-semibold text-primary">Opções separadas</span>
        ) : (
          <span
            data-testid="resumo-compacto-valor-final"
            className="text-sm font-extrabold text-primary tabular-nums"
          >
            {formatarCentavos(totalCentavos)}
          </span>
        )}
      </div>
    </div>
  );
};

export default OrcamentoResumoFinanceiroCard;
