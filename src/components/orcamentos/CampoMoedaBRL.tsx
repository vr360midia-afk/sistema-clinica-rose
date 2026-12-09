import React, { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import {
  formatarCentavosBrlSemSimbolo,
  formatarCentavosParaEdicaoLimpa,
  parseEntradaMonetariaBrl,
  sanitizarTextoDigitacaoMoeda,
} from '@/utils/monetarioBr';

export interface CampoMoedaBRLProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Valor oficial exato em centavos inteiros */
  valueCentavos?: number;
  /** Callback emitido com valor exato em centavos inteiros */
  onChangeCentavos?: (centavos: number) => void;
  /** Alternativa conveniente em reais (ex: telas legadas/financeiro V4) — convertido internamente em centavos exatos */
  valueReais?: number | string | null;
  /** Callback alternativo em reais (número com 2 casas decimais exatas) */
  onChangeReais?: (reais: number) => void;
  /** Callback opcional notificando o texto cru/validação quando útil para formulários com validação explícita */
  onValidacaoChange?: (estado: { valido: boolean; vazio: boolean; erro?: string }) => void;
  /** Limite máximo permitido em centavos (opcional) */
  maxCentavos?: number;
  /** Permite valores negativos (ex: saldo bancário inicial no Marco Zero / ajuste de saldo) */
  permitirNegativo?: boolean;
  /** Exibir prefixo visual "R$" à esquerda dentro do campo */
  mostrarPrefixo?: boolean;
  /** Quando zero e sem foco, mostrar placeholder em vez de "0,00" */
  vazioQuandoZero?: boolean;
  /** Classe extra para o wrapper quando mostrarPrefixo=true */
  wrapperClassName?: string;
}

/**
 * Campo monetário brasileiro (pt-BR) padronizado para TODO o sistema.
 *
 * Experiência moderna sem máscaras agressivas:
 * - Separa o estado textual de edição (`texto`) do valor numérico oficial em centavos inteiros.
 * - NÃO insere pontos de milhar durante a digitação -> preserva 100% a posição do cursor (permite editar no início, meio ou fim).
 * - Permite apagar completamente, Ctrl+A + substituir, Backspace, Delete, estados intermediários ("", "1500,", "0,").
 * - "5000" sempre significa R$ 5.000,00 (NUNCA R$ 50,00).
 * - Aceita colagem de qualquer formato brasileiro ("R$ 2.500,00", "5.000,00", "1.500,50", "0,50").
 * - Aplica formatação completa ("1.500,00") somente ao finalizar a edição (onBlur).
 * - Nunca sobrescreve o texto enquanto o campo estiver focado.
 * - Teclado decimal nativo em dispositivos móveis (`inputMode="decimal"`).
 */
export const CampoMoedaBRL: React.FC<CampoMoedaBRLProps> = ({
  valueCentavos,
  onChangeCentavos,
  valueReais,
  onChangeReais,
  onValidacaoChange,
  maxCentavos,
  permitirNegativo = false,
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
  onPaste,
  ...rest
}) => {
  const safeCentavos = (() => {
    if (valueCentavos !== undefined && Number.isFinite(valueCentavos)) {
      const r = Math.round(valueCentavos);
      return permitirNegativo ? r : Math.max(0, r);
    }
    if (valueReais !== undefined && valueReais !== null && valueReais !== '') {
      const parsed = parseEntradaMonetariaBrl(valueReais, { permitirNegativo });
      if (parsed.valido) return parsed.centavos;
    }
    return 0;
  })();

  const formatarExibicao = (c: number) => {
    if (c === 0 && vazioQuandoZero) return '';
    return formatarCentavosBrlSemSimbolo(c);
  };

  const [focado, setFocado] = useState(false);
  const [texto, setTexto] = useState<string>(() => formatarExibicao(safeCentavos));
  const [erroVisual, setErroVisual] = useState<string | null>(null);
  const ultimoEmitidoRef = useRef<number>(safeCentavos);

  // Sincroniza valor externo SOMENTE quando o campo NÃO está focado (jamais interrompe a digitação!)
  useEffect(() => {
    if (!focado) {
      setTexto(formatarExibicao(safeCentavos));
      ultimoEmitidoRef.current = safeCentavos;
      if (maxCentavos !== undefined && Number.isFinite(maxCentavos) && safeCentavos > Math.round(maxCentavos)) {
        setErroVisual(`Excede o máximo de R$ ${formatarCentavosBrlSemSimbolo(maxCentavos)}`);
      } else {
        setErroVisual(null);
      }
    }
  }, [safeCentavos, focado, vazioQuandoZero, maxCentavos]);

  const emitirValor = (centavos: number) => {
    const finalCent = permitirNegativo ? Math.round(centavos) : Math.max(0, Math.round(centavos));
    ultimoEmitidoRef.current = finalCent;
    onChangeCentavos?.(finalCent);
    onChangeReais?.(Number((finalCent / 100).toFixed(2)));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled || readOnly) return;

    const inputEl = e.target;
    const raw = inputEl.value;
    const caretAnterior = inputEl.selectionStart;

    // Permite deixar o campo temporariamente completamente vazio durante a edição
    if (raw === '') {
      setTexto('');
      setErroVisual(null);
      onValidacaoChange?.({ valido: true, vazio: true });
      emitirValor(0);
      return;
    }

    // Sanitiza mantendo a posição do cursor (SEM inserir pontos de milhar durante a digitação!)
    const limpo = sanitizarTextoDigitacaoMoeda(raw, permitirNegativo);
    const diffLen = raw.length - limpo.length;
    setTexto(limpo);

    // Restaura a posição exata do cursor caso algum caractere inválido tenha sido filtrado
    if (diffLen > 0 && caretAnterior !== null) {
      const novaPos = Math.max(0, caretAnterior - diffLen);
      requestAnimationFrame(() => {
        try {
          if (document.activeElement === inputEl) {
            inputEl.setSelectionRange(novaPos, novaPos);
          }
        } catch (_) {
          // ignore
        }
      });
    }

    const parsed = parseEntradaMonetariaBrl(limpo, { permitirNegativo, maxCentavos });
    if (!parsed.valido) {
      setErroVisual(parsed.erro || 'Valor inválido.');
      onValidacaoChange?.({ valido: false, vazio: false, erro: parsed.erro });
      // Se o erro for apenas exceder maxCentavos, ainda emite o valor para que a validação da proposta
      // mostre o excedente exato e bloqueie a aprovação (sem truncar silenciosamente durante a digitação!)
      if (maxCentavos !== undefined && parsed.centavos > Math.round(maxCentavos)) {
        emitirValor(parsed.centavos);
      }
      return;
    }

    setErroVisual(null);
    onValidacaoChange?.({ valido: true, vazio: parsed.vazio });
    emitirValor(parsed.centavos);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (disabled || readOnly) return;
    const pasted = e.clipboardData?.getData('text') || '';
    if (!pasted) return;

    // Se colou um valor monetário completo (ex: "R$ 5.000,00" ou "1.500,50"), faz parse limpo
    const parsed = parseEntradaMonetariaBrl(pasted, { permitirNegativo });
    if (parsed.valido && !parsed.vazio) {
      e.preventDefault();
      const limpoEdicao = formatarCentavosParaEdicaoLimpa(parsed.centavos) || '0';
      setTexto(limpoEdicao);
      const valMax = parseEntradaMonetariaBrl(limpoEdicao, { permitirNegativo, maxCentavos });
      setErroVisual(valMax.valido ? null : valMax.erro || null);
      onValidacaoChange?.({ valido: valMax.valido, vazio: false, erro: valMax.erro });
      emitirValor(parsed.centavos);
    }
    onPaste?.(e);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocado(true);
    if (!readOnly && !disabled) {
      // Converte exibição formatada ("5.000,00") para texto de edição limpo ("5000") sem pontos de milhar
      // Assim: 0 -> "" (vazio p/ digitar direto), 5.000,00 -> "5000", 1.500,50 -> "1500,50"
      const textoLimpo = formatarCentavosParaEdicaoLimpa(safeCentavos);
      setTexto(textoLimpo);
    }
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocado(false);
    const trimmed = texto.trim();
    if (!trimmed) {
      setTexto(formatarExibicao(0));
      setErroVisual(null);
      onValidacaoChange?.({ valido: true, vazio: true });
      if (ultimoEmitidoRef.current !== 0) {
        emitirValor(0);
      }
      onBlur?.(e);
      return;
    }

    const parsed = parseEntradaMonetariaBrl(trimmed, { permitirNegativo, maxCentavos });
    if (parsed.valido) {
      setErroVisual(null);
      setTexto(formatarExibicao(parsed.centavos));
      onValidacaoChange?.({ valido: true, vazio: parsed.vazio });
      if (parsed.centavos !== ultimoEmitidoRef.current) {
        emitirValor(parsed.centavos);
      }
    } else if (maxCentavos !== undefined && parsed.centavos > Math.round(maxCentavos)) {
      // Mantém visível o valor formatado com alerta de excedente (não trunca silenciosamente)
      setErroVisual(parsed.erro || 'Valor excede o máximo permitido.');
      setTexto(formatarExibicao(parsed.centavos));
      onValidacaoChange?.({ valido: false, vazio: false, erro: parsed.erro });
      if (parsed.centavos !== ultimoEmitidoRef.current) {
        emitirValor(parsed.centavos);
      }
    } else {
      // Valor realmente inválido: não converte silenciosamente para zero; sinaliza erro claro
      setErroVisual(parsed.erro || 'Valor monetário inválido.');
      onValidacaoChange?.({ valido: false, vazio: false, erro: parsed.erro });
    }
    onBlur?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Bloqueia letras e sinais não permitidos sem interferir em atalhos (Ctrl+A, Ctrl+C, Ctrl+V, Backspace, Delete, setas)
    if (e.key === '+' || e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      return;
    }
    if (e.key === '-' && !permitirNegativo) {
      e.preventDefault();
      return;
    }
    // Bloqueia segunda vírgula se já existir vírgula fora da seleção atual
    if (e.key === ',') {
      const el = e.currentTarget;
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      const textoForaSelecao = texto.slice(0, selStart) + texto.slice(selEnd);
      if (textoForaSelecao.includes(',')) {
        e.preventDefault();
        return;
      }
    }
    // Bloqueia ponto após a vírgula ou dois pontos consecutivos ("..")
    if (e.key === '.') {
      const el = e.currentTarget;
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      const idxVirgula = texto.indexOf(',');
      if (idxVirgula >= 0 && selStart > idxVirgula) {
        e.preventDefault();
        return;
      }
      const charAntes = selStart > 0 ? texto[selStart - 1] : '';
      const charDepois = selEnd < texto.length ? texto[selEnd] : '';
      if (charAntes === '.' || charDepois === '.' || selStart === 0) {
        e.preventDefault();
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
      spellCheck={false}
      value={texto}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      aria-invalid={Boolean(erroVisual)}
      onChange={handleChange}
      onPaste={handlePaste}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={`${mostrarPrefixo ? 'pl-8' : ''} text-right tabular-nums ${
        erroVisual ? 'border-rose-500 focus-visible:ring-rose-500' : ''
      } ${className}`}
    />
  );

  if (!mostrarPrefixo) {
    return (
      <div className={wrapperClassName}>
        {inputElement}
        {erroVisual && <span className="text-[10px] text-rose-600 dark:text-rose-400 font-medium block mt-0.5">{erroVisual}</span>}
      </div>
    );
  }

  return (
    <div className={`relative ${wrapperClassName}`}>
      <div className="relative">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted-foreground select-none">
          R$
        </span>
        {inputElement}
      </div>
      {erroVisual && <span className="text-[10px] text-rose-600 dark:text-rose-400 font-medium block mt-0.5">{erroVisual}</span>}
    </div>
  );
};

export default CampoMoedaBRL;
