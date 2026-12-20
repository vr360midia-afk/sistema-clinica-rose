/**
 * Utilitários seguros de data civil (America/Maceio) e cálculo de horários/duração de consultas.
 *
 * Regras (Pendência 002):
 * - Nunca lança `RangeError: Invalid time value` em datas vazias, nulas ou corrompidas.
 * - Nunca mascara datas/horários inválidos com valores arbitrários silenciosos: retorna `null`
 *   e sinaliza explicitamente para tratamento seguro na interface.
 * - Preserva o dia civil em America/Maceio (evita recuo de 1 dia em strings YYYY-MM-DD UTC).
 */

import { dataParaIsoMaceio, hojeIsoMaceio } from './dateMaceio';

export const HORA_REGEX_ESTRITO = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Verifica se o valor é uma instância Date válida (não NaN). */
export const isDataValida = (val: unknown): val is Date => {
  return val instanceof Date && !Number.isNaN(val.getTime());
};

/** Cria uma Date local segura ao meio-dia/09:00 para o dia civil (ano, mes 1-12, dia 1-31). */
export const criarDataCivilLocal = (ano: number, mes: number, dia: number, hora = 9, minuto = 0): Date | null => {
  if (!Number.isInteger(ano) || !Number.isInteger(mes) || !Number.isInteger(dia)) return null;
  if (ano < 1900 || ano > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(ano, mes - 1, dia, hora, minuto, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getFullYear() !== ano || d.getMonth() !== mes - 1 || d.getDate() !== dia) return null;
  return d;
};

/** Retorna a data civil de hoje no fuso America/Maceio (evita virada UTC após 21h). */
export const hojeDataCivilMaceio = (referencia: Date = new Date()): Date => {
  const iso = hojeIsoMaceio(referencia);
  const [y, m, d] = iso.split('-').map(Number);
  return criarDataCivilLocal(y, m, d, 9, 0) || new Date();
};

/**
 * Converte Date válida, 'YYYY-MM-DD', 'DD/MM/YYYY' ou ISO timestamp em Date civil
 * preservando o dia em America/Maceio. Rejeita eventos DOM, objetos arbitrários,
 * datas inexistentes (ex.: 2026-02-31) e Invalid Date retornando `null`.
 */
export const parseDataCivilMaceio = (val: unknown): Date | null => {
  if (val === null || val === undefined || val === '') return null;

  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const iso = dataParaIsoMaceio(val);
    const [y, m, d] = iso.split('-').map(Number);
    return criarDataCivilLocal(y, m, d, 9, 0);
  }

  if (typeof val === 'string') {
    const s = val.trim();
    if (!s) return null;

    // Data civil pura: YYYY-MM-DD (preserva dia sem shift UTC)
    const mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (mIso) {
      return criarDataCivilLocal(Number(mIso[1]), Number(mIso[2]), Number(mIso[3]), 9, 0);
    }

    // Data brasileira: DD/MM/YYYY
    const mBr = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (mBr) {
      return criarDataCivilLocal(Number(mBr[3]), Number(mBr[2]), Number(mBr[1]), 9, 0);
    }

    // Timestamp ISO completo com horário/offset
    if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(s)) {
      // Primeiro valida se o dia civil prefixado existe de fato no calendário
      const prefix = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (prefix && !criarDataCivilLocal(Number(prefix[1]), Number(prefix[2]), Number(prefix[3]))) {
        return null;
      }
      const parsed = new Date(s);
      if (Number.isNaN(parsed.getTime())) return null;
      const iso = dataParaIsoMaceio(parsed);
      const [y, m, d] = iso.split('-').map(Number);
      return criarDataCivilLocal(y, m, d, 9, 0);
    }

    return null;
  }

  // Rejeita explicitamente SyntheticBaseEvent, números soltos, objetos desconhecidos etc.
  return null;
};

/**
 * Normaliza e valida horário para o padrão estrito "HH:mm" (00:00 a 23:59).
 * Aceita "H:mm", "HH:mm" e "HH:mm:ss". Retorna `null` se vazio ou inválido.
 */
export const normalizarHoraHHmm = (val: unknown): string | null => {
  if (typeof val !== 'string') return null;
  const s = val.trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
};

/** Converte "HH:mm" válido para total de minutos desde 00:00 (retorna null se inválido). */
export const timeToMinutesSeguro = (timeStr?: string | null): number | null => {
  const norm = normalizarHoraHHmm(timeStr);
  if (!norm) return null;
  const [h, m] = norm.split(':').map(Number);
  return h * 60 + m;
};

/** Converte "HH:mm" para o total de minutos desde 00:00 (compatibilidade). */
export const timeToMinutes = (timeStr?: string | null): number => {
  return timeToMinutesSeguro(timeStr) ?? 0;
};

/** Converte total de minutos desde 00:00 para formato "HH:mm". */
export const minutesToTime = (totalMinutes: number): string => {
  if (!Number.isFinite(totalMinutes)) return '09:00';
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/** Calcula o horário de término com base na hora de início e duração em minutos. */
export const calcularHoraFim = (horaInicio?: string | null, duracaoMinutos?: number | null): string => {
  const inicioMin = timeToMinutesSeguro(horaInicio);
  if (inicioMin === null) return '';
  const dur =
    typeof duracaoMinutos === 'number' && Number.isFinite(duracaoMinutos) && duracaoMinutos >= 5
      ? Math.round(duracaoMinutos)
      : 60;
  return minutesToTime(inicioMin + dur);
};

/** Calcula a duração em minutos entre horário de início e horário de término. */
export const calcularDuracaoMinutos = (horaInicio?: string | null, horaFim?: string | null): number => {
  const inicioMin = timeToMinutesSeguro(horaInicio);
  const fimMinRaw = timeToMinutesSeguro(horaFim);
  if (inicioMin === null || fimMinRaw === null) return 60;
  let fimMin = fimMinRaw;
  if (fimMin <= inicioMin) {
    fimMin += 1440; // ultrapassou meia-noite
  }
  return Math.max(5, fimMin - inicioMin);
};

/** Formata a duração de forma amigável (ex: "1h 15min (75 min)", "45 min", "2h (120 min)"). */
export const formatarDuracaoAmigavel = (minutos?: number | null): string => {
  const total =
    typeof minutos === 'number' && Number.isFinite(minutos) && minutos > 0 ? Math.round(minutos) : 60;
  const h = Math.floor(total / 60);
  const m = total % 60;

  if (h > 0 && m > 0) {
    return `${h}h ${m}min (${total} min)`;
  }
  if (h > 0) {
    return `${h}h (${total} min)`;
  }
  return `${m} min`;
};

/** Formata o intervalo completo (ex: "09:00 às 10:00 (1h (60 min))") sem nunca gerar NaN. */
export const formatarIntervaloHorario = (
  horaInicio?: string | null,
  duracaoOuHoraFim?: number | string | null
): string => {
  const inicio = normalizarHoraHHmm(horaInicio);
  if (!inicio) return 'Defina um horário válido';

  let fim = '';
  let dur = 60;

  if (typeof duracaoOuHoraFim === 'number' && Number.isFinite(duracaoOuHoraFim) && duracaoOuHoraFim >= 5) {
    dur = Math.round(duracaoOuHoraFim);
    fim = calcularHoraFim(inicio, dur);
  } else if (typeof duracaoOuHoraFim === 'string') {
    const fimNorm = normalizarHoraHHmm(duracaoOuHoraFim);
    if (fimNorm) {
      fim = fimNorm;
      dur = calcularDuracaoMinutos(inicio, fim);
    } else {
      fim = calcularHoraFim(inicio, 60);
    }
  } else {
    fim = calcularHoraFim(inicio, 60);
  }

  return `${inicio} às ${fim} (${formatarDuracaoAmigavel(dur)})`;
};

export interface ContextoInicialConsulta {
  data: Date | undefined;
  hora: string;
  horaFim: string;
  duracao: number;
  avisoDataInvalida: string | null;
  avisoHoraInvalida: string | null;
}

/**
 * Resolve de forma determinística e transparente data, hora inicial, hora final e duração
 * conforme o contexto de abertura (Nova Consulta, clique em slot, Ficha do Paciente,
 * Atendimento do Dia ou Edição/Remarcação).
 *
 * Nunca mascara entradas corrompidas silenciosamente: quando uma data ou hora explícita
 * recebida for inválida, retorna `data: undefined` / `hora: ''` com aviso claro para seleção manual.
 */
export const resolverContextoDataHoraConsulta = (params: {
  editingConsulta?: any;
  selectedDate?: unknown;
  selectedTime?: unknown;
  referenciaHoje?: Date;
}): ContextoInicialConsulta => {
  const { editingConsulta, selectedDate, selectedTime, referenciaHoje } = params;
  let avisoDataInvalida: string | null = null;
  let avisoHoraInvalida: string | null = null;

  // 1. Resolução da data
  let dataResolvida: Date | undefined;
  const rawDataEdicao = editingConsulta ? (editingConsulta.data ?? editingConsulta.date) : undefined;

  if (editingConsulta && rawDataEdicao !== undefined && rawDataEdicao !== null && rawDataEdicao !== '') {
    const parsed = parseDataCivilMaceio(rawDataEdicao);
    if (parsed) {
      dataResolvida = parsed;
    } else {
      dataResolvida = undefined;
      avisoDataInvalida =
        'A data original desta consulta está inválida. Selecione uma data válida antes de salvar.';
    }
  } else if (selectedDate !== undefined && selectedDate !== null && selectedDate !== '') {
    const parsed = parseDataCivilMaceio(selectedDate);
    if (parsed) {
      dataResolvida = parsed;
    } else {
      dataResolvida = undefined;
      avisoDataInvalida =
        'A data recebida pelo contexto estava inválida. Selecione uma data válida no calendário.';
    }
  } else {
    dataResolvida = hojeDataCivilMaceio(referenciaHoje);
  }

  // 2. Resolução da duração
  const durRaw = editingConsulta
    ? Number(editingConsulta.duracao) ||
      (typeof editingConsulta.duration === 'string'
        ? parseInt(editingConsulta.duration, 10)
        : Number(editingConsulta.duration))
    : 60;
  const duracao = Number.isFinite(durRaw) && durRaw >= 5 ? Math.round(durRaw) : 60;

  // 3. Resolução da hora inicial
  let horaResolvida = '09:00';
  const rawHora = editingConsulta
    ? (editingConsulta.hora ?? editingConsulta.time ?? selectedTime)
    : selectedTime;

  if (rawHora !== undefined && rawHora !== null && String(rawHora).trim() !== '') {
    const norm = normalizarHoraHHmm(String(rawHora));
    if (norm) {
      horaResolvida = norm;
    } else {
      horaResolvida = '';
      avisoHoraInvalida =
        'O horário recebido estava inválido. Informe um horário válido (HH:mm) antes de salvar.';
    }
  }

  const horaFim = horaResolvida ? calcularHoraFim(horaResolvida, duracao) : '';

  return {
    data: dataResolvida,
    hora: horaResolvida,
    horaFim,
    duracao,
    avisoDataInvalida,
    avisoHoraInvalida,
  };
};
