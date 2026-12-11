/**
 * Utilitário Oficial de Datas Operacionais — Fuso Horário America/Maceio (BRT, UTC-3)
 *
 * Regra de arquitetura (V5.0.2 Frente A):
 * - Datas operacionais (atendimentos, lançamentos, vencimentos, documentos, filtros diários)
 *   SEMPRE usam America/Maceio para evitar a virada indevida de dia após as 21:00 locais
 *   causada por `new Date().toISOString().slice(0, 10)` (UTC).
 * - Timestamps técnicos de banco, assinaturas e auditoria (`created_at`, `updated_at`,
 *   `assinado_em`, `audit_logs`) continuam sendo gravados em UTC (`new Date().toISOString()`).
 */

export const TIMEZONE_OPERACIONAL = 'America/Maceio';

const formatterIsoMaceio = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE_OPERACIONAL,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const formatterDataBrMaceio = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIMEZONE_OPERACIONAL,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const formatterDataHoraBrMaceio = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIMEZONE_OPERACIONAL,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const formatterHoraBrMaceio = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIMEZONE_OPERACIONAL,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Retorna a data operacional de hoje no formato YYYY-MM-DD em America/Maceio.
 */
export function hojeIsoMaceio(referencia: Date = new Date()): string {
  return dataParaIsoMaceio(referencia);
}

/**
 * Converte Date ou string para YYYY-MM-DD em America/Maceio.
 * Se a entrada já for uma data pura YYYY-MM-DD (sem horário), preserva exatamente o dia civil.
 */
export function dataParaIsoMaceio(val?: Date | string | null): string {
  if (!val) return formatterIsoMaceio.format(new Date());

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatterIsoMaceio.format(parsed);
    }
    const prefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (prefix) return prefix[1];
    return formatterIsoMaceio.format(new Date());
  }

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return formatterIsoMaceio.format(val);
  }

  return formatterIsoMaceio.format(new Date());
}

/**
 * Soma (ou subtrai) dias civis sobre uma data YYYY-MM-DD sem sofrer deriva de fuso.
 */
export function somarDiasIsoMaceio(baseIso: string, dias: number): string {
  const clean = dataParaIsoMaceio(baseIso);
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + dias, 12, 0, 0));
  return formatterIsoMaceio.format(dt);
}

/**
 * Formata data civil ou timestamp para DD/MM/YYYY em America/Maceio.
 */
export function formatarDataBrMaceio(val?: Date | string | null): string {
  if (!val) return '—';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    const [y, m, d] = val.trim().split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = val instanceof Date ? val : new Date(String(val));
  if (Number.isNaN(dt.getTime())) return String(val);
  return formatterDataBrMaceio.format(dt);
}

/**
 * Formata timestamp UTC para data e hora brasileira (DD/MM/YYYY HH:mm) em America/Maceio.
 */
export function formatarDataHoraBrMaceio(val?: Date | string | null): string {
  if (!val) return '—';
  const dt = val instanceof Date ? val : new Date(String(val));
  if (Number.isNaN(dt.getTime())) return String(val);
  return formatterDataHoraBrMaceio.format(dt);
}

/**
 * Formata apenas o horário HH:mm em America/Maceio.
 */
export function formatarHoraBrMaceio(val?: Date | string | null): string {
  if (!val) return '';
  const dt = val instanceof Date ? val : new Date(String(val));
  if (Number.isNaN(dt.getTime())) return '';
  return formatterHoraBrMaceio.format(dt);
}
