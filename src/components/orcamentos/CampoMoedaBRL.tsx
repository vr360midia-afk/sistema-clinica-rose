import React, { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import {
  formatarCentavosSemSimbolo,
  parseMoedaBrlParaCentavos,
} from '@/utils/composicaoFinanceira';

export interface CampoMoedaBRLProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Valor oficial exato em centavos inteiros (>= 0) */
  valueCentavos: number;
  /** Callback emitido com valor exato em centavos inteiros (>= 0) */
  onChangeCentavos: (centavos: number) => void;
  /** Limite máximo permitido em centavos (opcional) */
  maxCentavos?: number;
  /** Exibir prefixo visual "R$" à esquerda dentro do campo */
  mostrarPrefixo?: boolean;
  /** Quando zero e sem foco, mostrar placeholder em vez de "0,00" */
  vazioQuandoZero?: boolean;
  /** Classe extra para o wrapper quando mostrarPrefixo=true */
  wrapperClassName?: string;
}

/**
 * Campo monetário brasileiro (pt-BR) em centavos inteiros.
 * - Aceita digitação natural ("1500", "1.500", "1.500,50", "1500,5") e colagem ("R$ 1.500,00").
 * - Rejeita sinais negativos, letras e formatações inválidas.
 * - Aplica máscara brasileira ("1.500,00") sem bugs de ponto flutuante.
 */
export const CampoMoedaBRL: React.FC<CampoMoedaBRLProps> = ({
  valueCentavos,
  onChangeCentavos,
  maxCentavos,
  mostrarPrefixo = true,
  vazioQuandoZero = false,
  wrapperClassName = '',
  className = '',
  placeholder = '0,00',
  disabled,
  readOnly,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const safeCentavos = Number.isFinite(valueCentavos) ? Math.max(0, Math.round(valueCentavos)) : 0;

  const formatarExterno = (c: number) => {
    if (c === 0 && vazioQuandoZero) return '';
    return formatarCentavosSemSimbolo(c);
  };

  const [focado, setFocado] = useState(false);
  const [texto, setTexto] = useState<string>(() => formatarExterno(safeCentavos));

  useEffect(() => {
    if (!focado) {
      setTexto(formatarExterno(safeCentavos));
    }
  }, [safeCentavos, focado, vazioQuandoZero]);

  const sanitizarDigitacao = (raw: string): string => {
    // Remove prefixo R$, espaços e caracteres inválidos (inclusive sinal negativo '-')
    let s = raw.replace(/R\$/gi, '').replace(/\s+/g, '').replace(/[^\d.,]/g, '');

    // Se digitou vírgula, limita a 1 vírgula e no máximo 2 casas decimais
    const idxVirgula = s.indexOf(',');
    if (idxVirgula >= 0) {
      const parteInt = s.slice(0, idxVirgula).replace(/[^\d]/g, '').slice(0, 10);
      const parteDec = s.slice(idxVirgula + 1).replace(/[^\d]/g, '').slice(0, 2);
      const intFormatado = parteInt ? Number(parteInt).toLocaleString('pt-BR') : '0';
      return `${intFormatado},${parteDec}`;
    }

    // Sem vírgula: se houver ponto com 1 ou 2 dígitos finais (ex: colou "1500.50"), converte para vírgula
    const partesPonto = s.split('.');
    if (partesPonto.length === 2 && partesPonto[1].length >= 1 && partesPonto[1].length <= 2 && raw.includes('.')) {
      const parteInt = partesPonto[0].replace(/[^\d]/g, '').slice(0, 10);
      const parteDec = partesPonto[1].replace(/[^\d]/g, '').slice(0, 2);
      // Só converte ponto em vírgula se parecer colagem ou edição decimal (não milhar parcial)
      if (raw.length - s.length > 0 || partesPonto[1].length === 2) {
        const intFormatado = parteInt ? Number(parteInt).toLocaleString('pt-BR') : '0';
        return `${intFormatado},${parteDec}`;
      }
    }

    // Apenas dígitos inteiros: formata separador de milhar brasileiro ao vivo
    const apenasDigitos = s.replace(/[^\d]/g, '').slice(0, 10);
    if (!apenasDigitos) return '';
    return Number(apenasDigitos).toLocaleString('pt-BR');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled || readOnly) return;
    const raw = e.target.value;

    if (!raw.trim()) {
      setTexto('');
      onChangeCentavos(0);
      return;
    }

    const formatado = sanitizarDigitacao(raw);
    let centavos = parseMoedaBrlParaCentavos(formatado);

    if (maxCentavos !== undefined && Number.isFinite(maxCentavos)) {
      const limite = Math.max(0, Math.round(maxCentavos));
      if (centavos > limite) {
        centavos = limite;
        setTexto(formatarCentavosSemSimbolo(limite));
        onChangeCentavos(limite);
        return;
      }
    }

    setTexto(formatado);
    onChangeCentavos(centavos);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocado(true);
    if (!readOnly && !disabled) {
      if (safeCentavos === 0) {
        setTexto('');
      } else {
        // Facilita sobrescrever o valor inteiro sem precisar apagar dígito por dígito
        const el = e.currentTarget;
        requestAnimationFrame(() => {
          try {
            el.select();
          } catch (_) {
            // ignore
          }
        });
      }
    }
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocado(false);
    const cent = parseMoedaBrlParaCentavos(texto);
    const finalCent =
      maxCentavos !== undefined && Number.isFinite(maxCentavos)
        ? Math.min(Math.max(0, Math.round(maxCentavos)), cent)
        : cent;
    setTexto(formatarExterno(finalCent));
    if (finalCent !== safeCentavos) {
      onChangeCentavos(finalCent);
    }
    onBlur?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Bloqueia sinal negativo, expoente científico e sinal de mais
    if (e.key === '-' || e.key === '+' || e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      return;
    }
    onKeyDown?.(e);
  };

  const inputElement = (
    <Input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={texto}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={`${mostrarPrefixo ? 'pl-8' : ''} text-right tabular-nums ${className}`}
    />
  );

  if (!mostrarPrefixo) {
    return inputElement;
  }

  return (
    <div className={`relative ${wrapperClassName}`}>
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted-foreground select-none">
        R$
      </span>
      {inputElement}
    </div>
  );
};

export default CampoMoedaBRL;
