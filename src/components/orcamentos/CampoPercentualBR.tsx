import React, { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import {
  formatarPercentualBr,
  parseEntradaPercentualBr,
  sanitizarTextoDigitacaoPercentual,
} from '@/utils/monetarioBr';

export interface CampoPercentualBRProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Valor oficial em percentual (0 a 100, suportando fracionados ex: 12.5, 33.33) */
  valuePercentual: number;
  /** Callback emitido somente quando o percentual digitado for válido (0 <= p <= maxPercentual) */
  onChangePercentual: (percentual: number) => void;
  /** Percentual máximo permitido (padrão: 100) */
  maxPercentual?: number;
  /** Exibir sufixo "%" dentro do campo à direita */
  mostrarSufixo?: boolean;
  /** Classe extra para o wrapper */
  wrapperClassName?: string;
}

/**
 * Campo percentual brasileiro padronizado (ex: "10", "12,5", "33,33", "45,5", "100").
 * - Separa o estado textual de edição do valor numérico (zero loops com campos monetários).
 * - Permite apagar completamente, editar no meio e digitar vírgula sem interrupção.
 * - Bloqueia valores negativos e superiores ao máximo (100%) com feedback visual imediato.
 */
export const CampoPercentualBR: React.FC<CampoPercentualBRProps> = ({
  valuePercentual,
  onChangePercentual,
  maxPercentual = 100,
  mostrarSufixo = true,
  wrapperClassName = '',
  className = '',
  placeholder = '0',
  disabled,
  readOnly,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const safePerc = Number.isFinite(valuePercentual) ? Math.max(0, Number(valuePercentual.toFixed(2))) : 0;

  const [focado, setFocado] = useState(false);
  const [texto, setTexto] = useState<string>(() => (safePerc === 0 ? '' : formatarPercentualBr(safePerc)));
  const [erroVisual, setErroVisual] = useState<string | null>(null);

  useEffect(() => {
    if (!focado) {
      setTexto(safePerc === 0 ? '' : formatarPercentualBr(safePerc));
      setErroVisual(null);
    }
  }, [safePerc, focado]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled || readOnly) return;
    const raw = e.target.value;

    if (raw === '') {
      setTexto('');
      setErroVisual(null);
      onChangePercentual(0);
      return;
    }

    const limpo = sanitizarTextoDigitacaoPercentual(raw);
    setTexto(limpo);

    const parsed = parseEntradaPercentualBr(limpo, maxPercentual);
    if (!parsed.valido) {
      setErroVisual(parsed.erro || `Informe entre 0% e ${maxPercentual}%.`);
      return;
    }

    setErroVisual(null);
    onChangePercentual(parsed.percentual);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocado(true);
    if (!readOnly && !disabled) {
      setTexto(safePerc === 0 ? '' : formatarPercentualBr(safePerc));
    }
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocado(false);
    const parsed = parseEntradaPercentualBr(texto, maxPercentual);
    if (parsed.valido) {
      setErroVisual(null);
      setTexto(parsed.percentual === 0 ? '' : formatarPercentualBr(parsed.percentual));
      onChangePercentual(parsed.percentual);
    } else {
      // Bloqueia valor > maxPercentual exibindo alerta e restaurando o último válido
      setErroVisual(parsed.erro || `Máximo permitido: ${maxPercentual}%.`);
    }
    onBlur?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === '-' || e.key === '+' || e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      return;
    }
    if (e.key === ',' || e.key === '.') {
      const el = e.currentTarget;
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      const fora = texto.slice(0, selStart) + texto.slice(selEnd);
      if (fora.includes(',')) {
        e.preventDefault();
        return;
      }
    }
    onKeyDown?.(e);
  };

  return (
    <div className={wrapperClassName}>
      <div className="relative">
        <Input
          {...rest}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={texto}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={Boolean(erroVisual)}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className={`${mostrarSufixo ? 'pr-7' : ''} text-right tabular-nums ${
            erroVisual ? 'border-rose-500 focus-visible:ring-rose-500' : ''
          } ${className}`}
        />
        {mostrarSufixo && (
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted-foreground select-none">
            %
          </span>
        )}
      </div>
      {erroVisual && (
        <span className="text-[10px] text-rose-600 dark:text-rose-400 font-medium block mt-0.5">
          {erroVisual}
        </span>
      )}
    </div>
  );
};

export default CampoPercentualBR;
