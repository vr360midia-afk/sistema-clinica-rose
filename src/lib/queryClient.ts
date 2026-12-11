import { QueryClient } from '@tanstack/react-query';
import { clearOfficialPdfSessionCache } from '@/utils/pdfSessionCache';
import { limparTodosRascunhosSeguros } from '@/utils/rascunhoSeguroEngine';

/**
 * Cliente centralizado TanStack Query (cache estritamente em memória RAM).
 * - Isolado por [clinicaId, userId] em todas as queryKeys.
 * - refetchOnWindowFocus desabilitado para impedir rajadas ao alternar abas/apps.
 * - Atualizações multiusuário chegam via postgres_changes autenticado (RLS),
 *   BroadcastChannel local (isolado por usuário e clínica) e delta autenticado (RLS).
 * - Integralmente limpo no logout, troca de conta/clínica, expiração ou revogação de acesso
 *   (junto com o cache de PDFs em RAM e revogação de Object URLs).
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
  clinicaId: string;
  userId?: string | null;
  ts: number;
};

let sharedBroadcastChannel: BroadcastChannel | null = null;
let currentSyncScope: { clinicaId: string | null; userId: string | null } = {
  clinicaId: null,
  userId: null,
};

export function setSyncScope(clinicaId: string | null, userId: string | null) {
  currentSyncScope = { clinicaId, userId };
}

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

/**
 * Notifica outras abas do MESMO navegador com isolamento estrito por `clinicaId` e `userId`.
 * Nunca utiliza canal Broadcast público na rede (conformidade B1 / LGPD).
 */
export function broadcastTableChange(
  table: string,
  clinicaId?: string | null,
  userId?: string | null
) {
  const effectiveClinicaId = clinicaId || currentSyncScope.clinicaId;
  const effectiveUserId = userId || currentSyncScope.userId;
  if (!effectiveClinicaId) return;

  const ch = getBroadcastChannel();
  if (!ch) return;
  try {
    ch.postMessage({
      type: 'invalidate',
      table,
      clinicaId: effectiveClinicaId,
      userId: effectiveUserId || null,
      ts: Date.now(),
    } satisfies SyncBroadcastMessage);
  } catch {
    // silencioso
  }
}

export function subscribeCrossTabSync(
  expectedClinicaId: string,
  expectedUserId: string,
  handler: (msg: SyncBroadcastMessage) => void
): () => void {
  const ch = getBroadcastChannel();
  if (!ch) return () => {};
  const listener = (ev: MessageEvent<SyncBroadcastMessage>) => {
    const data = ev.data;
    if (!data || data.type !== 'invalidate' || !data.table) return;
    // Isolamento estrito por clínica e usuário: ignora qualquer mensagem sem correspondência exata
    if (!data.clinicaId || data.clinicaId !== expectedClinicaId) return;
    if (data.userId && data.userId !== expectedUserId) return;
    handler(data);
  };
  ch.addEventListener('message', listener);
  return () => ch.removeEventListener('message', listener);
}

/**
 * Limpa integralmente o cache em memória (TanStack Query + PDFs em RAM + Object URLs)
 * e chaves voláteis de sessão ao fazer logout, trocar de conta/clínica, expirar sessão ou revogar acesso.
 */
export function clearClinicalQueryCache() {
  currentSyncScope = { clinicaId: null, userId: null };
  clearOfficialPdfSessionCache();
  limparTodosRascunhosSeguros();
  queryClient.cancelQueries().catch(() => {});
  queryClient.clear();

  if (typeof window === 'undefined') return;
  try {
    const ssKeys: string[] = [];
    const ssPrefixes = [
      'dental_roles_',
      'dental_perms_',
      'dental_ultimo_paciente_id',
      'auto_open_orcamento_id',
      'atendimento_rascunho_',
      'clinica_v460_rascunho_atendimento_',
      'etapa_tratamento_',
      'spa_redirect',
    ];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && ssPrefixes.some((p) => k === p || k.startsWith(p))) {
        ssKeys.push(k);
      }
    }
    ssKeys.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // silencioso
  }

  try {
    const lsKeys: string[] = [];
    const lsPrefixes = [
      'dental_clinica_id_',
      'dental-system-',
      'config_contrato_',
      'resumo_ia_paciente_',
      'contrato_',
      'contrato_assinado_',
      'orcamento_',
      'anamnese_payload_',
      'anamnese_slug_',
      'anamnese_bloqueada_',
      'anamnese:atualizada',
      'atendimento_dia_rascunho_',
      'clinica_v460_rascunho_atendimento_',
      'pendencias_gestao_',
      'clinica_v480_pendencias_gestao_',
      'clinica_mensagens_whatsapp_',
      'sistema_clinica_pagador_nf_',
      'assinatura_padrao_',
      'autorizacao_assinatura_',
      'triagem_integridade_',
      'config_ia_',
      'contas_bancarias_',
      'maquinas_cartao_',
      'origens_lead_',
    ];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && lsPrefixes.some((p) => k === p || k.startsWith(p))) {
        lsKeys.push(k);
      }
    }
    lsKeys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // silencioso
  }
}
