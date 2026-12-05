import { QueryClient } from '@tanstack/react-query';

/**
 * Cliente centralizado TanStack Query (cache estritamente em memória RAM).
 * - Isolado por [clinicaId, userId] em todas as queryKeys.
 * - refetchOnWindowFocus desabilitado para impedir rajadas ao alternar abas/apps.
 * - Atualizações multiusuário/multidispositivo chegam via canal Realtime consolidado.
 * - Integralmente limpo no logout ou troca de conta (clearClinicalQueryCache).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60 * 1000, // 2 minutos
      gcTime: 10 * 60 * 1000, // 10 minutos em memória
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      refetchOnMount: false,
      retry: 1,
    },
  },
});

const SYNC_CHANNEL_NAME = 'clinica-rose-cache-sync-v1';

export type SyncBroadcastMessage = {
  type: 'invalidate';
  table: string;
  clinicaId?: string | null;
  ts: number;
};

let sharedBroadcastChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedBroadcastChannel;
}

let realtimeBroadcaster: ((table: string, clinicaId?: string | null) => void) | null = null;

export function registerRealtimeBroadcaster(
  fn: ((table: string, clinicaId?: string | null) => void) | null
) {
  realtimeBroadcaster = fn;
}

export function broadcastTableChange(table: string, clinicaId?: string | null) {
  const ch = getBroadcastChannel();
  if (ch) {
    try {
      ch.postMessage({
        type: 'invalidate',
        table,
        clinicaId: clinicaId || null,
        ts: Date.now(),
      } satisfies SyncBroadcastMessage);
    } catch {
      // silencioso
    }
  }
  if (realtimeBroadcaster) {
    try {
      realtimeBroadcaster(table, clinicaId);
    } catch {
      // silencioso
    }
  }
}

export function subscribeCrossTabSync(handler: (msg: SyncBroadcastMessage) => void): () => void {
  const ch = getBroadcastChannel();
  if (!ch) return () => {};
  const listener = (ev: MessageEvent<SyncBroadcastMessage>) => {
    if (ev.data && ev.data.type === 'invalidate' && ev.data.table) {
      handler(ev.data);
    }
  };
  ch.addEventListener('message', listener);
  return () => ch.removeEventListener('message', listener);
}

/**
 * Limpa integralmente o cache em memória e chaves voláteis de sessão
 * ao fazer logout ou trocar de conta/clínica (isolamento multi-clínica LGPD).
 */
export function clearClinicalQueryCache() {
  queryClient.cancelQueries().catch(() => {});
  queryClient.clear();

  if (typeof window === 'undefined') return;
  try {
    const ssKeys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith('dental_roles_') || k.startsWith('dental_perms_'))) {
        ssKeys.push(k);
      }
    }
    ssKeys.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // silencioso
  }

  try {
    const lsKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith('dental_clinica_id_') ||
          k.startsWith('dental-system-') ||
          k.startsWith('config_contrato_'))
      ) {
        lsKeys.push(k);
      }
    }
    lsKeys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // silencioso
  }
}
