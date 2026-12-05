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
 * - Limita o número de documentos mantidos em RAM para preservar memória em dispositivos móveis (iOS Safari).
 */
const MAX_ENTRIES = 4;
const sessionPdfMap = new Map<string, CachedOfficialPdf>();
const inflightMap = new Map<string, Promise<CachedOfficialPdf>>();

function evictIfNeeded() {
  while (sessionPdfMap.size > MAX_ENTRIES) {
    const oldestKey = sessionPdfMap.keys().next().value;
    if (oldestKey) sessionPdfMap.delete(oldestKey);
    else break;
  }
}

export function getCachedOfficialPdf(cacheKey: string): CachedOfficialPdf | null {
  return sessionPdfMap.get(cacheKey) || null;
}

export function setCachedOfficialPdf(cacheKey: string, entry: CachedOfficialPdf): void {
  sessionPdfMap.delete(cacheKey);
  sessionPdfMap.set(cacheKey, entry);
  evictIfNeeded();
}

export function clearOfficialPdfSessionCache(): void {
  sessionPdfMap.clear();
  inflightMap.clear();
}

/**
 * Carrega os bytes originais do PDF oficial a partir de uma URL assinada temporária (ou cache RAM),
 * sem regenerar nem alterar o documento, validando cabeçalho %PDF- e calculando SHA-256 determinístico.
 */
export async function fetchOfficialPdfOnce(
  cacheKey: string,
  signedUrl: string,
  opts?: {
    path?: string | null;
    onRefreshUrl?: () => Promise<string | null>;
  }
): Promise<CachedOfficialPdf> {
  const existing = sessionPdfMap.get(cacheKey);
  if (existing && existing.bytes.byteLength > 1000) {
    return existing;
  }

  const pending = inflightMap.get(cacheKey);
  if (pending) return pending;

  const task = (async () => {
    const downloadFromUrl = async (url: string): Promise<Uint8Array> => {
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
      });
      if (!res.ok) {
        const err: any = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      const buf = await res.arrayBuffer();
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
      // Se a URL temporária expirou (400/401/403/404), tenta renovar uma única vez via servidor autorizado
      if (opts?.onRefreshUrl) {
        const freshUrl = await opts.onRefreshUrl();
        if (freshUrl) {
          bytes = await downloadFromUrl(freshUrl);
        } else {
          throw firstErr;
        }
      } else {
        throw firstErr;
      }
    }

    const sha256 = await calcularSha256Binario(bytes).catch(() => '');
    const entry: CachedOfficialPdf = {
      bytes,
      sha256,
      size: bytes.byteLength,
      path: opts?.path || null,
      fetchedAt: Date.now(),
    };
    setCachedOfficialPdf(cacheKey, entry);
    return entry;
  })();

  inflightMap.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightMap.delete(cacheKey);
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
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}
