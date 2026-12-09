/**
 * UTILITÁRIOS CENTRAIS DE FORMATAÇÃO, PARSING E VALIDAÇÃO MONETÁRIA E PERCENTUAL (pt-BR)
 *
 * Regras estruturais:
 * - Cálculos sempre em centavos inteiros (dinheiro) ou pontos-base inteiros (percentuais), sem erros de ponto flutuante.
 * - Números sem separadores representam REAIS inteiros: "5000" -> 500000 centavos (R$ 5.000,00), NUNCA R$ 50,00.
 * - Aceita: "5000", "5000,00", "5.000,00", "1500,50", "1.500,50", "0,50", "10000,99", "R$ 2.500,00".
 * - NUNCA converte silenciosamente entradas inválidas em 0 sem sinalizar erro (`valido: false`).
 * - Rejeita NaN, Infinity e valores negativos (exceto quando `permitirNegativo: true`).
 */

const MAX_CENTAVOS_SEGURO = 99999999999; // R$ 999.999.999,99

export interface ResultadoParseMoeda {
  valido: boolean;
  vazio: boolean;
  centavos: number;
  reais: number;
  erro?: string;
}

export interface OpcoesParseMoeda {
  permitirNegativo?: boolean;
  maxCentavos?: number;
}

/**
 * Faz o parse estrito e determinístico de uma string monetária brasileira para centavos inteiros.
 * Preserva estados intermediários (como "" ou "1500,") sem corromper o valor digitado.
 */
export function parseEntradaMonetariaBrl(
  raw: string | number | null | undefined,
  opcoes?: OpcoesParseMoeda
): ResultadoParseMoeda {
  const permitirNegativo = Boolean(opcoes?.permitirNegativo);

  if (raw === null || raw === undefined) {
    return { valido: true, vazio: true, centavos: 0, reais: 0 };
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Valor numérico inválido.' };
    }
    if (!permitirNegativo && raw < 0) {
      return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Valor não pode ser negativo.' };
    }
    const c = Math.round(raw * 100);
    if (Math.abs(c) > MAX_CENTAVOS_SEGURO) {
      return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Valor excede o limite suportado.' };
    }
    return {
      valido: true,
      vazio: false,
      centavos: c,
      reais: Number((c / 100).toFixed(2)),
    };
  }

  const trimmed = String(raw).trim();
  if (!trimmed) {
    return { valido: true, vazio: true, centavos: 0, reais: 0 };
  }

  // Remove símbolo R$ e espaços
  let limpo = trimmed.replace(/R\$/gi, '').replace(/\s+/g, '');
  if (!limpo) {
    return { valido: true, vazio: true, centavos: 0, reais: 0 };
  }

  let negativo = false;
  if (limpo.startsWith('-')) {
    if (!permitirNegativo) {
      return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Valor não pode ser negativo.' };
    }
    negativo = true;
    limpo = limpo.slice(1);
  }

  // Se sobrou apenas o sinal '-' durante digitação intermediária
  if (!limpo) {
    return { valido: true, vazio: true, centavos: 0, reais: 0 };
  }

  // Rejeita qualquer caractere que não seja dígito, ponto ou vírgula
  if (/[^0-9.,]/.test(limpo)) {
    return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Contém caracteres inválidos.' };
  }

  // Rejeita múltiplas vírgulas
  const qtdVirgulas = (limpo.match(/,/g) || []).length;
  if (qtdVirgulas > 1) {
    return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Formato inválido (múltiplas vírgulas).' };
  }

  let parteInteiraStr = '';
  let parteDecimalStr = '';

  if (qtdVirgulas === 1) {
    const idx = limpo.indexOf(',');
    const antes = limpo.slice(0, idx);
    const depois = limpo.slice(idx + 1);

    // Não permite pontos na parte decimal
    if (depois.includes('.')) {
      return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Separador inválido após a vírgula.' };
    }

    parteInteiraStr = antes.replace(/\./g, '') || '0';
    parteDecimalStr = depois.slice(0, 2);
  } else if (limpo.includes('.')) {
    // Sem vírgula, mas com ponto(s):
    // - "5.000" ou "1.500.000" -> separador de milhar brasileiro (3 dígitos após cada ponto)
    // - "1500.50" ou "0.50" ou "100.5" -> colagem em formato decimal americano (1 único ponto + 1 ou 2 dígitos)
    // - Caso especial de edição: "5.00" após apagar o último zero de "5.000" -> quando veio de edição manual
    //   nunca formatamos com ponto durante a digitação, portanto "5.00" só aparece se o usuário digitou ponto ou colou decimal.
    const partes = limpo.split('.');
    const ehMilharBr =
      partes.length >= 2 &&
      partes[0].length >= 1 &&
      partes[0].length <= 3 &&
      partes.slice(1).every((p) => p.length === 3);

    if (ehMilharBr) {
      parteInteiraStr = partes.join('');
      parteDecimalStr = '';
    } else if (partes.length === 2 && partes[1].length <= 2) {
      parteInteiraStr = partes[0] || '0';
      parteDecimalStr = partes[1];
    } else {
      // Múltiplos pontos irregulares (ex.: colou "5.000."): remove pontos e trata como inteiro
      parteInteiraStr = partes.join('') || '0';
      parteDecimalStr = '';
    }
  } else {
    // Número puro sem separadores: "5000" -> R$ 5.000,00 (NUNCA R$ 50,00!)
    parteInteiraStr = limpo;
    parteDecimalStr = '';
  }

  if (!/^\d+$/.test(parteInteiraStr) || (parteDecimalStr && !/^\d+$/.test(parteDecimalStr))) {
    return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Número inválido.' };
  }

  const intVal = Number(parteInteiraStr);
  const decVal = Number(parteDecimalStr.padEnd(2, '0'));
  if (!Number.isFinite(intVal) || !Number.isFinite(decVal)) {
    return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Valor numérico inválido.' };
  }

  const centavosAbs = intVal * 100 + decVal;
  if (!Number.isSafeInteger(centavosAbs) || centavosAbs > MAX_CENTAVOS_SEGURO) {
    return { valido: false, vazio: false, centavos: 0, reais: 0, erro: 'Valor excede o limite máximo permitido.' };
  }

  const centavos = negativo ? -centavosAbs : centavosAbs;
  const reais = Number((centavos / 100).toFixed(2));

  if (opcoes?.maxCentavos !== undefined && Number.isFinite(opcoes.maxCentavos) && centavos > Math.round(opcoes.maxCentavos)) {
    return {
      valido: false,
      vazio: false,
      centavos,
      reais,
      erro: `Valor excede o limite de R$ ${formatarCentavosBrlSemSimbolo(opcoes.maxCentavos)}.`,
    };
  }

  return { valido: true, vazio: false, centavos, reais };
}

/** Formata centavos inteiros para string pt-BR sem "R$" (ex: 150050 -> "1.500,50", -500 -> "-5,00") */
export function formatarCentavosBrlSemSimbolo(centavos: number): string {
  if (!Number.isFinite(centavos)) return '0,00';
  const rounded = Math.round(centavos);
  const neg = rounded < 0;
  const abs = Math.abs(rounded);
  const reais = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${reais.toLocaleString('pt-BR')},${cents}`;
}

/**
 * Converte centavos para texto limpo de edição (sem pontos de milhar), evitando pulos de cursor
 * e evitando que apagar um dígito de "5.000" vire "5.00" -> R$ 5,00.
 * Ex: 500000 -> "5000", 150050 -> "1500,50", 50 -> "0,50", 0 -> ""
 */
export function formatarCentavosParaEdicaoLimpa(centavos: number): string {
  if (!Number.isFinite(centavos) || Math.round(centavos) === 0) return '';
  const rounded = Math.round(centavos);
  const neg = rounded < 0;
  const abs = Math.abs(rounded);
  const reais = Math.floor(abs / 100);
  const cents = abs % 100;
  const prefix = neg ? '-' : '';
  if (cents === 0) {
    return `${prefix}${reais}`;
  }
  return `${prefix}${reais},${String(cents).padStart(2, '0')}`;
}

/**
 * Sanitiza texto digitado ao vivo SEM inserir pontos de milhar automaticamente (preserva 100% a posição do cursor!).
 * Permite dígitos, sinal '-' opcional no início, pontos opcionais antes da vírgula (ex: "5.000,00" ou "1500.50")
 * e no máximo uma vírgula com até 2 casas decimais. Jamais duplica vírgulas ou pontos consecutivos.
 */
export function sanitizarTextoDigitacaoMoeda(raw: string, permitirNegativo = false): string {
  const semSimbolo = String(raw ?? '').replace(/R\$/gi, '').replace(/\s+/g, '');
  let neg = '';
  let corpo = semSimbolo;
  if (permitirNegativo && corpo.startsWith('-')) {
    neg = '-';
    corpo = corpo.slice(1);
  }
  corpo = corpo.replace(/-/g, '');

  // Mantém apenas dígitos, vírgula e ponto
  corpo = corpo.replace(/[^0-9.,]/g, '');

  // Remove pontos consecutivos (ex: "5..000" -> "5.000") e ponto no início absoluto se seguido de vírgula
  corpo = corpo.replace(/\.{2,}/g, '.');

  // Se houver vírgula, limita a 1 vírgula + até 2 casas decimais e proíbe pontos após a vírgula
  const idxVirgula = corpo.indexOf(',');
  if (idxVirgula >= 0) {
    const intRaw = corpo.slice(0, idxVirgula).replace(/[^0-9.]/g, '');
    // Limita total de dígitos inteiros a 10 preservando eventuais pontos digitados pelo usuário
    let digitosInt = 0;
    let intPart = '';
    for (const ch of intRaw) {
      if (ch === '.') {
        if (intPart.length > 0 && !intPart.endsWith('.')) intPart += '.';
      } else if (digitosInt < 10) {
        intPart += ch;
        digitosInt++;
      }
    }
    const decPart = corpo.slice(idxVirgula + 1).replace(/[^0-9]/g, '').slice(0, 2);
    return `${neg}${intPart},${decPart}`;
  }

  // Sem vírgula: permite dígitos e pontos não consecutivos (ex: "5000", "5.000", "1500.50")
  let digitos = 0;
  let limpo = '';
  for (const ch of corpo) {
    if (ch === '.') {
      if (limpo.length > 0 && !limpo.endsWith('.')) limpo += '.';
    } else if (digitos < 10) {
      limpo += ch;
      digitos++;
    }
  }

  return `${neg}${limpo}`;
}

// ============================================================================
// PERCENTUAIS BRASILEIROS (0% a 100%, suportando fracionados ex: 12,5%, 33,33%)
// ============================================================================

export interface ResultadoParsePercentual {
  valido: boolean;
  vazio: boolean;
  percentual: number; // 0..100 com até 2 casas decimais
  erro?: string;
}

export function parseEntradaPercentualBr(
  raw: string | number | null | undefined,
  maxPercentual: number = 100
): ResultadoParsePercentual {
  if (raw === null || raw === undefined) {
    return { valido: true, vazio: true, percentual: 0 };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { valido: false, vazio: false, percentual: 0, erro: 'Percentual inválido.' };
    }
    if (raw < 0) {
      return { valido: false, vazio: false, percentual: 0, erro: 'Percentual não pode ser negativo.' };
    }
    if (raw > maxPercentual) {
      return { valido: false, vazio: false, percentual: raw, erro: `Percentual não pode ultrapassar ${maxPercentual}%.` };
    }
    return { valido: true, vazio: false, percentual: Number(raw.toFixed(2)) };
  }

  const trimmed = String(raw).trim().replace(/%/g, '').replace(/\s+/g, '');
  if (!trimmed) {
    return { valido: true, vazio: true, percentual: 0 };
  }
  if (trimmed.includes('-')) {
    return { valido: false, vazio: false, percentual: 0, erro: 'Percentual não pode ser negativo.' };
  }
  if (/[^0-9.,]/.test(trimmed)) {
    return { valido: false, vazio: false, percentual: 0, erro: 'Percentual contém caracteres inválidos.' };
  }

  const normalizado = trimmed.replace(',', '.');
  const pontos = (normalizado.match(/\./g) || []).length;
  if (pontos > 1) {
    return { valido: false, vazio: false, percentual: 0, erro: 'Formato de percentual inválido.' };
  }

  const num = Number(normalizado);
  if (!Number.isFinite(num)) {
    return { valido: false, vazio: false, percentual: 0, erro: 'Percentual inválido.' };
  }
  if (num < 0) {
    return { valido: false, vazio: false, percentual: 0, erro: 'Percentual não pode ser negativo.' };
  }
  if (num > maxPercentual) {
    return {
      valido: false,
      vazio: false,
      percentual: Number(num.toFixed(2)),
      erro: `Percentual não pode ultrapassar ${maxPercentual}%.`,
    };
  }

  return { valido: true, vazio: false, percentual: Number(num.toFixed(2)) };
}

export function formatarPercentualBr(percentual: number): string {
  if (!Number.isFinite(percentual)) return '0';
  const safe = Math.max(0, Number(percentual.toFixed(2)));
  if (Number.isInteger(safe)) return String(safe);
  // Remove zero à direita desnecessário (ex: 12.50 -> "12,5", 33.33 -> "33,33")
  return safe.toFixed(2).replace(/0$/, '').replace('.', ',');
}

export function sanitizarTextoDigitacaoPercentual(raw: string): string {
  let s = String(raw ?? '').replace(/%/g, '').replace(/\s+/g, '').replace(/-/g, '');
  // Converte ponto do teclado numérico em vírgula
  s = s.replace(/\./g, ',').replace(/[^0-9,]/g, '');
  const idx = s.indexOf(',');
  if (idx >= 0) {
    const intPart = s.slice(0, idx).replace(/[^0-9]/g, '').slice(0, 3);
    const decPart = s.slice(idx + 1).replace(/[^0-9]/g, '').slice(0, 2);
    return `${intPart},${decPart}`;
  }
  return s.slice(0, 3);
}
