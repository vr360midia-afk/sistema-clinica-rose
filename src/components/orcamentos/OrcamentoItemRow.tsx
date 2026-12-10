import React, { useEffect, useRef, useState } from 'react';
import { Gift, Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CampoMoedaBRL } from '@/components/orcamentos/CampoMoedaBRL';
import { centavosParaReais, reaisParaCentavos } from '@/utils/composicaoFinanceira';
import { formatMoney } from '@/utils/exportCsv';
import type { OrcamentoItem } from '@/hooks/useOrcamentos';

export interface OrcamentoItemRowProps {
  item: OrcamentoItem;
  index: number;
  disabled?: boolean;
  onChangeNome: (nome: string) => void;
  onChangeQuantidade: (quantidade: number) => void;
  onChangeValorReais: (valor: number) => void;
  onToggleBonus: () => void;
  onRemove: () => void;
}

/**
 * Item individual do orçamento — layout adaptativo sem cortes ou rolagem horizontal:
 * - Desktop (>= lg): linha compacta com nome expansível completo, quantidade compacta (- / + e digitação),
 *   valor unitário sempre visível, subtotal do item quando qtd > 1, botão Bônus e botão Excluir.
 * - Mobile / Tablet (< lg): cartão individual com nome completo na 1ª linha e controles financeiros bem
 *   espaçados abaixo, compatível inclusive com 320px e valores altos (ex.: R$ 150.000,00).
 */
export const OrcamentoItemRow: React.FC<OrcamentoItemRowProps> = ({
  item,
  index,
  disabled = false,
  onChangeNome,
  onChangeQuantidade,
  onChangeValorReais,
  onToggleBonus,
  onRemove,
}) => {
  const nomeRef = useRef<HTMLTextAreaElement | null>(null);
  const [qtdTexto, setQtdTexto] = useState<string>(String(Math.max(1, Number(item.quantidade) || 1)));
  const [qtdFocado, setQtdFocado] = useState(false);

  const qtdSeguro = Math.max(1, Math.round(Number(item.quantidade) || 1));
  const totalItem = item.bonus ? 0 : (Number(item.valor) || 0) * qtdSeguro;
  const mostrarTotalItem = !item.bonus && qtdSeguro > 1;

  // Sincroniza quantidade externa quando o input numérico não está focado
  useEffect(() => {
    if (!qtdFocado) {
      setQtdTexto(String(qtdSeguro));
    }
  }, [qtdSeguro, qtdFocado]);

  // Ajusta altura do nome do procedimento automaticamente (inclusive ao redimensionar a tela / girar celular)
  useEffect(() => {
    const el = nomeRef.current;
    if (!el) return;
    const ajustarAltura = () => {
      el.style.height = 'auto';
      el.style.height = `${Math.max(38, el.scrollHeight)}px`;
    };
    ajustarAltura();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      ajustarAltura();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [item.nome]);

  const handleAlterarQtdDireta = (raw: string) => {
    const apenasDigitos = raw.replace(/[^\d]/g, '').slice(0, 4);
    setQtdTexto(apenasDigitos);
    const num = parseInt(apenasDigitos, 10);
    if (Number.isFinite(num) && num >= 1) {
      onChangeQuantidade(num);
    }
  };

  const handleBlurQtd = () => {
    setQtdFocado(false);
    const num = parseInt(qtdTexto, 10);
    const valido = Number.isFinite(num) && num >= 1 ? num : 1;
    setQtdTexto(String(valido));
    if (valido !== qtdSeguro) {
      onChangeQuantidade(valido);
    }
  };

  const decrementarQtd = () => {
    if (disabled || qtdSeguro <= 1) return;
    const novo = Math.max(1, qtdSeguro - 1);
    setQtdTexto(String(novo));
    onChangeQuantidade(novo);
  };

  const incrementarQtd = () => {
    if (disabled) return;
    const novo = Math.min(999, qtdSeguro + 1);
    setQtdTexto(String(novo));
    onChangeQuantidade(novo);
  };

  const controleQuantidade = (
    <div
      data-testid={`orcamento-item-qtd-wrapper-${index}`}
      className="inline-flex items-center h-9 w-[104px] shrink-0 rounded-md border border-input bg-background overflow-hidden focus-within:ring-1 focus-within:ring-ring"
    >
      <button
        type="button"
        disabled={disabled || qtdSeguro <= 1}
        onClick={decrementarQtd}
        aria-label={`Diminuir quantidade do procedimento ${index + 1}`}
        data-testid={`orcamento-item-qtd-menos-${index}`}
        className="h-9 w-8 min-h-0 shrink-0 flex items-center justify-center text-muted-foreground hover:bg-muted/70 hover:text-foreground disabled:opacity-35 disabled:pointer-events-none transition-colors"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={`Quantidade do procedimento ${index + 1}`}
        data-testid={`orcamento-item-qtd-${index}`}
        disabled={disabled}
        value={qtdTexto}
        onFocus={() => setQtdFocado(true)}
        onChange={(e) => handleAlterarQtdDireta(e.target.value)}
        onBlur={handleBlurQtd}
        className="w-10 min-w-0 h-9 min-h-0 px-0.5 text-center text-sm font-semibold tabular-nums bg-transparent text-foreground border-0 border-x border-input/70 focus:outline-none focus:ring-0"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={incrementarQtd}
        aria-label={`Aumentar quantidade do procedimento ${index + 1}`}
        data-testid={`orcamento-item-qtd-mais-${index}`}
        className="h-9 w-8 min-h-0 shrink-0 flex items-center justify-center text-muted-foreground hover:bg-muted/70 hover:text-foreground disabled:opacity-35 disabled:pointer-events-none transition-colors"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  const controleValorUnitario = item.bonus ? (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggleBonus}
      data-testid={`orcamento-item-bonus-pill-${index}`}
      title="Item marcado como Bônus. Clique para informar um valor em R$"
      className="w-full h-9 min-h-0 px-3 rounded-md border border-emerald-400/80 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors"
    >
      <Gift className="h-3.5 w-3.5 shrink-0" />
      <span>Bônus (R$ 0,00)</span>
    </button>
  ) : (
    <CampoMoedaBRL
      valueCentavos={reaisParaCentavos(item.valor)}
      onChangeCentavos={(centavos) => onChangeValorReais(centavosParaReais(centavos))}
      vazioQuandoZero={true}
      disabled={disabled}
      data-testid={`orcamento-item-valor-${index}`}
      aria-label={`Valor unitário do procedimento ${index + 1}`}
      wrapperClassName="w-full min-w-0"
      className="h-9 min-h-0 text-sm font-semibold"
    />
  );

  const botaoBonus = (
    <Button
      type="button"
      variant={item.bonus ? 'default' : 'outline'}
      size="sm"
      disabled={disabled}
      onClick={onToggleBonus}
      data-testid={`orcamento-item-btn-bonus-${index}`}
      title={
        item.bonus
          ? 'Remover marcação de Bônus e informar valor'
          : 'Marcar este procedimento como Bônus (sem cobrança)'
      }
      className={`h-9 min-h-0 px-2.5 text-xs font-semibold shrink-0 gap-1.5 ${
        item.bonus
          ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
          : 'text-muted-foreground hover:text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40'
      }`}
    >
      <Gift className="h-3.5 w-3.5 shrink-0" />
      <span>Bônus</span>
    </Button>
  );

  const botaoExcluir = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={disabled}
      onClick={onRemove}
      data-testid={`orcamento-item-btn-excluir-${index}`}
      aria-label={`Excluir procedimento ${item.nome || index + 1}`}
      title="Excluir procedimento"
      className="h-9 w-9 min-h-0 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );

  return (
    <div
      data-testid={`orcamento-item-row-${index}`}
      className={`rounded-xl border transition-colors p-2.5 sm:p-3 ${
        item.bonus
          ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
          : 'border-border/80 bg-card hover:border-border'
      }`}
    >
      {/* Layout principal: 1 coluna empilhada no mobile/tablet (< lg) e linha horizontal proporcional no desktop (>= lg) */}
      <div className="flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_104px_148px_auto] lg:items-start gap-2.5">
        {/* Nome completo do procedimento (nunca cortado) + Excluir no canto superior direito apenas no mobile/tablet */}
        <div className="flex items-start gap-1.5 min-w-0">
          <textarea
            ref={nomeRef}
            rows={1}
            disabled={disabled}
            value={item.nome}
            placeholder="Nome do procedimento..."
            aria-label={`Nome do procedimento ${index + 1}`}
            data-testid={`orcamento-item-nome-${index}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
              }
            }}
            onChange={(e) => onChangeNome(e.target.value.replace(/\r?\n/g, ' '))}
            className="w-full min-w-0 min-h-[38px] resize-none overflow-hidden rounded-md border border-input bg-background px-2.5 py-2 text-sm font-medium leading-snug text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
          />
          <div className="lg:hidden shrink-0">{botaoExcluir}</div>
        </div>

        {/* Controles Mobile / Tablet (< lg): Qtd + Valor Unitário na linha 2, Bônus + Total na linha 3 */}
        <div className="flex flex-col gap-2 lg:hidden min-w-0">
          <div className="flex items-end gap-2 min-w-0">
            <div className="space-y-1 shrink-0">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Qtd
              </span>
              {controleQuantidade}
            </div>
            <div className="space-y-1 flex-1 min-w-0">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Valor unitário
              </span>
              {controleValorUnitario}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/50 min-w-0">
            <div className="flex items-center gap-2 min-w-0">{botaoBonus}</div>
            <div className="text-right min-w-0">
              {mostrarTotalItem ? (
                <span
                  data-testid={`orcamento-item-total-mobile-${index}`}
                  className="text-xs font-semibold text-primary tabular-nums"
                >
                  Total ({qtdSeguro}×): {formatMoney(totalItem)}
                </span>
              ) : item.bonus ? (
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Cortesia sem cobrança
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* Controles Desktop (>= lg): colunas proporcionais sempre visíveis */}
        <div className="hidden lg:flex items-center justify-center">{controleQuantidade}</div>

        <div className="hidden lg:flex flex-col min-w-0">
          {controleValorUnitario}
          {mostrarTotalItem && (
            <span
              data-testid={`orcamento-item-total-desktop-${index}`}
              className="mt-1 text-[11px] font-semibold text-primary text-right tabular-nums"
            >
              Total: {formatMoney(totalItem)}
            </span>
          )}
        </div>

        <div className="hidden lg:flex items-center gap-1 shrink-0">
          {botaoBonus}
          {botaoExcluir}
        </div>
      </div>
    </div>
  );
};

export default OrcamentoItemRow;
