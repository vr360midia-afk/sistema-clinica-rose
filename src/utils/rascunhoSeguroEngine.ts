/**
 * Motor de Rascunhos Automáticos Seguros (V5.0.2 — Frente A, Item 12)
 *
 * Garantias obrigatórias de privacidade, isolamento e prevenção de conflitos:
 * 1. Armazenamento exclusivo em `sessionStorage` (volátil à aba/sessão; nunca persiste em disco/localStorage).
 * 2. Chave composta isolada por `clinicaId` + `userId` + `escopo` + `entidadeId`.
 * 3. TTL automático (padrão: 4 horas) — rascunhos expirados são descartados na leitura.
 * 4. Detecção de conflito por `baseServerUpdatedAt` / `baseServerVersion`: se o registro
 *    no servidor foi atualizado por outro dispositivo/aba, o sistema NÃO sobrescreve silenciosamente.
 * 5. Limpeza integral e imediata em `limparTodosRascunhosSeguros()` acionada no logout,
 *    expiração de sessão ou troca de conta/clínica via `clearClinicalQueryCache()`.
 */

export const RASCUNHO_SEGURO_PREFIX = 'clinica_draft_seguro_v1::';
export const RASCUNHO_SEGURO_TTL_MS = 4 * 60 * 60 * 1000; // 4 horas

export type EscopoRascunhoSeguro = 'orcamento' | 'documento_clinico' | 'orientacao_pos';

export interface ChaveRascunhoSeguro {
  clinicaId: string;
  userId: string;
  escopo: EscopoRascunhoSeguro;
  entidadeId: string; // ex.: `pacienteId:novo` ou `pacienteId:docId`
}

export interface EnvelopeRascunhoSeguro<T = unknown> {
  v: 1;
  clinicaId: string;
  userId: string;
  escopo: EscopoRascunhoSeguro;
  entidadeId: string;
  savedAtUtc: string;
  expiresAtMs: number;
  baseServerUpdatedAt?: string | null;
  baseServerVersion?: number | null;
  payload: T;
}

export interface ResultadoLeituraRascunho<T = unknown> {
  encontrado: boolean;
  envelope: EnvelopeRascunhoSeguro<T> | null;
  conflitoServidor: boolean;
  motivoConflito?: string;
}

export function montarChaveRascunhoSeguro(chave: ChaveRascunhoSeguro): string {
  const safe = (s: string) => String(s || '').replace(/[^a-zA-Z0-9_:-]/g, '_');
  return `${RASCUNHO_SEGURO_PREFIX}${safe(chave.clinicaId)}::${safe(chave.userId)}::${safe(chave.escopo)}::${safe(chave.entidadeId)}`;
}

function getStorageSeguro(storageOverride?: Storage | null): Storage | null {
  if (storageOverride !== undefined) return storageOverride;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function salvarRascunhoSeguro<T>(
  chave: ChaveRascunhoSeguro,
  payload: T,
  meta?: {
    baseServerUpdatedAt?: string | null;
    baseServerVersion?: number | null;
    ttlMs?: number;
    storage?: Storage | null;
  }
): EnvelopeRascunhoSeguro<T> | null {
  if (!chave.clinicaId || !chave.userId || !chave.entidadeId) return null;
  const st = getStorageSeguro(meta?.storage);
  if (!st) return null;

  const now = Date.now();
  const envelope: EnvelopeRascunhoSeguro<T> = {
    v: 1,
    clinicaId: chave.clinicaId,
    userId: chave.userId,
    escopo: chave.escopo,
    entidadeId: chave.entidadeId,
    savedAtUtc: new Date(now).toISOString(),
    expiresAtMs: now + (meta?.ttlMs ?? RASCUNHO_SEGURO_TTL_MS),
    baseServerUpdatedAt: meta?.baseServerUpdatedAt ?? null,
    baseServerVersion: meta?.baseServerVersion ?? null,
    payload,
  };

  try {
    st.setItem(montarChaveRascunhoSeguro(chave), JSON.stringify(envelope));
    return envelope;
  } catch {
    return null;
  }
}

export function detectarConflitoRascunho(
  envelope: Pick<EnvelopeRascunhoSeguro, 'baseServerUpdatedAt' | 'baseServerVersion'>,
  servidorAtual?: {
    updatedAt?: string | null;
    version?: number | null;
  } | null
): { conflito: boolean; motivo?: string } {
  if (!servidorAtual) return { conflito: false };

  if (
    typeof servidorAtual.version === 'number' &&
    typeof envelope.baseServerVersion === 'number' &&
    servidorAtual.version !== envelope.baseServerVersion
  ) {
    return {
      conflito: true,
      motivo: `O registro foi atualizado no servidor (v${servidorAtual.version}) após o rascunho local (v${envelope.baseServerVersion}).`,
    };
  }

  if (
    servidorAtual.updatedAt &&
    envelope.baseServerUpdatedAt &&
    servidorAtual.updatedAt !== envelope.baseServerUpdatedAt
  ) {
    const tServ = Date.parse(servidorAtual.updatedAt);
    const tBase = Date.parse(envelope.baseServerUpdatedAt);
    if (Number.isNaN(tServ) || Number.isNaN(tBase) || tServ > tBase) {
      return {
        conflito: true,
        motivo: 'O registro foi alterado no servidor em outra aba ou dispositivo após este rascunho.',
      };
    }
  }

  return { conflito: false };
}

export function lerRascunhoSeguro<T>(
  chave: ChaveRascunhoSeguro,
  opcoes?: {
    servidorAtual?: { updatedAt?: string | null; version?: number | null } | null;
    storage?: Storage | null;
    agoraMs?: number;
  }
): ResultadoLeituraRascunho<T> {
  if (!chave.clinicaId || !chave.userId || !chave.entidadeId) {
    return { encontrado: false, envelope: null, conflitoServidor: false };
  }
  const st = getStorageSeguro(opcoes?.storage);
  if (!st) return { encontrado: false, envelope: null, conflitoServidor: false };

  const key = montarChaveRascunhoSeguro(chave);
  try {
    const raw = st.getItem(key);
    if (!raw) return { encontrado: false, envelope: null, conflitoServidor: false };

    const parsed = JSON.parse(raw) as EnvelopeRascunhoSeguro<T>;
    if (
      !parsed ||
      parsed.v !== 1 ||
      parsed.clinicaId !== chave.clinicaId ||
      parsed.userId !== chave.userId ||
      parsed.escopo !== chave.escopo ||
      parsed.entidadeId !== chave.entidadeId
    ) {
      st.removeItem(key);
      return { encontrado: false, envelope: null, conflitoServidor: false };
    }

    const agora = opcoes?.agoraMs ?? Date.now();
    if (typeof parsed.expiresAtMs === 'number' && agora > parsed.expiresAtMs) {
      st.removeItem(key);
      return { encontrado: false, envelope: null, conflitoServidor: false };
    }

    const conf = detectarConflitoRascunho(parsed, opcoes?.servidorAtual);
    return {
      encontrado: true,
      envelope: parsed,
      conflitoServidor: conf.conflito,
      motivoConflito: conf.motivo,
    };
  } catch {
    try {
      st.removeItem(key);
    } catch {
      // noop
    }
    return { encontrado: false, envelope: null, conflitoServidor: false };
  }
}

export function removerRascunhoSeguro(chave: ChaveRascunhoSeguro, storage?: Storage | null): void {
  const st = getStorageSeguro(storage);
  if (!st) return;
  try {
    st.removeItem(montarChaveRascunhoSeguro(chave));
  } catch {
    // noop
  }
}

/**
 * Remove integralmente todos os rascunhos seguros da sessão atual (logout, troca de conta ou expiração).
 */
export function limparTodosRascunhosSeguros(storage?: Storage | null): number {
  const st = getStorageSeguro(storage);
  if (!st) return 0;
  let removidos = 0;
  try {
    const keys: string[] = [];
    for (let i = 0; i < st.length; i++) {
      const k = st.key(i);
      if (k && k.startsWith(RASCUNHO_SEGURO_PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      st.removeItem(k);
      removidos++;
    }
  } catch {
    // noop
  }
  return removidos;
}
