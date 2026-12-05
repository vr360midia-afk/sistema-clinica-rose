import { calcularSha256Binario } from './contratoPdfOficial';

export interface CachedOfficialPdf {
  bytes: Uint8Array;
  sha256: string;
  size: number;
  path?: string | null;
  fetchedAt: number;
}

/**
 * Cache estritamente em memória RAM (por sessão da aba) para reutilização segura do PDF oficial:
 * - Elimina downloads duplicados entre visualização inline, modo tela cheia e botão "Baixar PDF".
 * - Garante correspondência bit-a-bit (SHA-256 idêntico) entre o PDF visualizado, baixado e arquivado.
 * - NUNCA grava documentos clínicos sensíveis em localStorage, IndexedDB ou Service Worker (LGPD).
 * - Usa contador de geração (`cacheEpoch`) + `AbortController` para cancelar requisições em voo
 *   e impedir que respostas antigas repovoem o cache após logout, troca de conta/clínica,
 *   expiração de sessão, revogação de acesso ou troca de contrato/token.
 * - Rastreia e revoga todas as Object URLs (`blob:`) ao limpar o cache.
 */
const MAX_ENTRIES = 4;
const sessionPdfMap = new Map<string, CachedOfficialPdf>();
const inflightMap = new Map<string, { promise: Promise<CachedOfficialPdf>; controller: AbortController; epoch: number }>();
const trackedObjectUrls = new Set<string>();
let cacheEpoch = 0;

function evictIfNeeded() {
  while (sessionPdfMap.size > MAX_ENTRIES) {
    const oldestKey = sessionPdfMap.keys().next().value;
    if (oldestKey) sessionPdfMap.delete(oldestKey);
    else break;
  }
}

export function getOfficialPdfCacheEpoch(): number {
  return cacheEpoch;
}

export function getOfficialPdfCacheSize(): number {
  return sessionPdfMap.size;
}

export function getTrackedObjectUrlsCount(): number {
  return trackedObjectUrls.size;
}

export function registerObjectUrl(url: string): string {
  if (url && url.startsWith('blob:')) {
    trackedObjectUrls.add(url);
  }
  return url;
}

export function revokeObjectUrlSafe(url?: string | null): void {
  if (!url) return;
  trackedObjectUrls.delete(url);
  try {
    URL.revokeObjectURL(url);
  } catch {
    // silencioso
  }
}

export function getCachedOfficialPdf(cacheKey: string): CachedOfficialPdf | null {
  return sessionPdfMap.get(cacheKey) || null;
}

export function setCachedOfficialPdf(cacheKey: string, entry: CachedOfficialPdf, expectedEpoch?: number): boolean {
  if (expectedEpoch !== undefined && expectedEpoch !== cacheEpoch) {
    // Resposta antiga descartada após limpeza de segurança
    return false;
  }
  sessionPdfMap.delete(cacheKey);
  sessionPdfMap.set(cacheKey, entry);
  evictIfNeeded();
  return true;
}

/**
 * Invalida integralmente o cache de PDFs em RAM, cancela todas as requisições em voo,
 * incrementa a geração (impedindo repovoamento tardio) e revoga todas as Object URLs ativas.
 */
export function clearOfficialPdfSessionCache(): void {
  cacheEpoch++;

  // 1. Aborta imediatamente qualquer download de PDF em andamento
  inflightMap.forEach(({ controller }) => {
    try {
      controller.abort();
    } catch {
      // silencioso
    }
  });
  inflightMap.clear();

  // 2. Limpa todos os buffers binários em RAM
  sessionPdfMap.clear();

  // 3. Revoga imediatamente todas as Object URLs (blob:) criadas nesta sessão
  trackedObjectUrls.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // silencioso
    }
  });
  trackedObjectUrls.clear();
}

/**
 * Carrega os bytes originais do PDF oficial a partir de uma URL assinada temporária (ou cache RAM),
 * sem regenerar nem alterar o documento, validando cabeçalho %PDF- e calculando SHA-256 determinístico.
 * Suporta cancelamento (AbortSignal) e proteção contra repovoamento após clearOfficialPdfSessionCache().
 */
export async function fetchOfficialPdfOnce(
  cacheKey: string,
  signedUrl: string,
  opts?: {
    path?: string | null;
    signal?: AbortSignal;
    onRefreshUrl?: () => Promise<string | null>;
  }
): Promise<CachedOfficialPdf> {
  const startEpoch = cacheEpoch;

  const existing = sessionPdfMap.get(cacheKey);
  if (existing && existing.bytes.byteLength > 1000) {
    return existing;
  }

  const pending = inflightMap.get(cacheKey);
  if (pending && pending.epoch === startEpoch) {
    return pending.promise;
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (opts?.signal) {
    if (opts.signal.aborted) {
      controller.abort();
    } else {
      opts.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const task = (async () => {
    const assertStillValid = () => {
      if (startEpoch !== cacheEpoch || controller.signal.aborted) {
        const abortErr: any = new Error('Carregamento de PDF cancelado por troca de contexto ou encerramento de sessão.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
    };

    const downloadFromUrl = async (url: string): Promise<Uint8Array> => {
      assertStillValid();
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      });
      assertStillValid();
      if (!res.ok) {
        const err: any = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      const buf = await res.arrayBuffer();
      assertStillValid();
      const bytes = new Uint8Array(buf);
      if (bytes.byteLength < 100) {
        throw new Error('Arquivo PDF oficial vazio ou corrompido');
      }
      const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
      if (!header.startsWith('%PDF-')) {
        throw new Error('Resposta recebida não corresponde a um arquivo PDF válido');
      }
      return bytes;
    };

    let bytes: Uint8Array;
    try {
      bytes = await downloadFromUrl(signedUrl);
    } catch (firstErr: any) {
      if (firstErr?.name === 'AbortError' || startEpoch !== cacheEpoch) {
        throw firstErr;
      }
      // Se a URL temporária expirou (400/401/403/404), tenta renovar uma única vez via servidor autorizado
      if (opts?.onRefreshUrl) {
        const freshUrl = await opts.onRefreshUrl();
        assertStillValid();
        if (freshUrl) {
          bytes = await downloadFromUrl(freshUrl);
        } else {
          throw firstErr;
        }
      } else {
        throw firstErr;
      }
    }

    assertStillValid();
    const sha256 = await calcularSha256Binario(bytes).catch(() => '');
    assertStillValid();

    const entry: CachedOfficialPdf = {
      bytes,
      sha256,
      size: bytes.byteLength,
      path: opts?.path || null,
      fetchedAt: Date.now(),
    };
    const stored = setCachedOfficialPdf(cacheKey, entry, startEpoch);
    if (!stored) {
      assertStillValid();
    }
    return entry;
  })();

  inflightMap.set(cacheKey, { promise: task, controller, epoch: startEpoch });
  try {
    return await task;
  } finally {
    if (opts?.signal) {
      opts.signal.removeEventListener('abort', onExternalAbort);
    }
    const cur = inflightMap.get(cacheKey);
    if (cur && cur.promise === task) {
      inflightMap.delete(cacheKey);
    }
  }
}

/**
 * Dispara o download do arquivo diretamente a partir dos bytes já verificados em memória,
 * sem nova requisição de rede e com garantia absoluta de SHA-256 idêntico ao visualizado.
 */
export function downloadOfficialPdfBytes(bytes: Uint8Array, filename: string): boolean {
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'application/pdf' });
    const url = registerObjectUrl(URL.createObjectURL(blob));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => revokeObjectUrlSafe(url), 4000);
    return true;
  } catch {
    return false;
  }
}
