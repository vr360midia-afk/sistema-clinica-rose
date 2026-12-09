import React, { useEffect, useRef, useState } from 'react';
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
 * - Elimina o bug de captura/perda da primeira tecla ao digitar sobre "0,00" ou ao focar.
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
  onMouseUp,
  ...rest
}) => {
  const safeCentavos = Number.isFinite(valueCentavos) ? Math.max(0, Math.round(valueCentavos)) : 0;

  const formatarExterno = (c: number) => {
    if (c === 0 && vazioQuandoZero) return '';
    return formatarCentavosSemSimbolo(c);
  };

  const [focado, setFocado] = useState(false);
  const [texto, setTexto] = useState<string>(() => formatarExterno(safeCentavos));

  // Refs para evitar que `el.select()` assíncrono sobrescreva a 1ª tecla digitada pelo usuário
  const digitouDesdeFocoRef = useRef(false);
  const selecionarNoMouseUpRef = useRef(false);
  const rafSelectIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!focado) {
      setTexto(formatarExterno(safeCentavos));
    }
  }, [safeCentavos, focado, vazioQuandoZero]);

  useEffect(() => {
    return () => {
      if (rafSelectIdRef.current !== null) {
        cancelAnimationFrame(rafSelectIdRef.current);
      }
    };
  }, []);

  const cancelarSelecaoPendente = () => {
    selecionarNoMouseUpRef.current = false;
    if (rafSelectIdRef.current !== null) {
      cancelAnimationFrame(rafSelectIdRef.current);
      rafSelectIdRef.current = null;
    }
  };

  const sanitizarDigitacao = (raw: string): string => {
    // Remove prefixo R$, espaços e caracteres inválidos (inclusive sinal negativo '-')
    let s = raw.replace(/R\$/gi, '').replace(/\s+/g, '').replace(/[^\d.,]/g, '');

    // Proteção explícita contra digitação sobre "0,00" ainda presente no DOM:
    // ex.: "0,005" ou "50,00" quando o campo estava zerado -> preserva integralmente o dígito digitado!
    const matchAposZero = s.match(/^0,00(\d+)$/);
    if (matchAposZero) {
      return Number(matchAposZero[1].slice(0, 10)).toLocaleString('pt-BR');
    }
    const matchAntesZero = s.match(/^(\d+)0,00$/);
    if (matchAntesZero) {
      return Number(matchAntesZero[1].slice(0, 10)).toLocaleString('pt-BR');
    }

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
    digitouDesdeFocoRef.current = true;
    cancelarSelecaoPendente();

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
    digitouDesdeFocoRef.current = false;
    cancelarSelecaoPendente();

    if (!readOnly && !disabled) {
      if (safeCentavos === 0 || texto === '0,00' || texto === '0') {
        setTexto('');
      } else {
        // Marca seleção inicial apenas se o usuário ainda não tiver digitado nada
        selecionarNoMouseUpRef.current = true;
        const el = e.currentTarget;
        rafSelectIdRef.current = requestAnimationFrame(() => {
          rafSelectIdRef.current = null;
          if (!digitouDesdeFocoRef.current && document.activeElement === el) {
            try {
              el.select();
            } catch (_) {
              // ignore
            }
          }
        });
      }
    }
    onFocus?.(e);
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLInputElement>) => {
    if (selecionarNoMouseUpRef.current && !digitouDesdeFocoRef.current && !readOnly && !disabled) {
      selecionarNoMouseUpRef.current = false;
      const el = e.currentTarget;
      // Só seleciona tudo se o usuário clicou sem arrastar uma seleção manual
      if (el.selectionStart === el.selectionEnd && el.value && el.value !== '0,00') {
        e.preventDefault();
        try {
          el.select();
        } catch (_) {
          // ignore
        }
      }
    }
    onMouseUp?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocado(false);
    digitouDesdeFocoRef.current = false;
    cancelarSelecaoPendente();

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

    // Qualquer tecla de digitação cancela imediatamente a seleção assíncrona pendente
    if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') {
      digitouDesdeFocoRef.current = true;
      cancelarSelecaoPendente();

      // Se por qualquer race condition o valor exibido ainda for "0,00" e o usuário pressionar um dígito,
      // limpa o placeholder zero imediatamente para não engolir a 1ª tecla
      if (/^\d$/.test(e.key) && (texto === '0,00' || texto === '0')) {
        e.preventDefault();
        const digito = e.key;
        let centavos = parseMoedaBrlParaCentavos(digito);
        if (maxCentavos !== undefined && Number.isFinite(maxCentavos)) {
          centavos = Math.min(Math.max(0, Math.round(maxCentavos)), centavos);
        }
        setTexto(digito);
        onChangeCentavos(centavos);
        return;
      }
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
      onMouseUp={handleMouseUp}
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
