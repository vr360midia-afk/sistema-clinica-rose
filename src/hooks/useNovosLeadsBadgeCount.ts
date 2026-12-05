import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { novosLeadsService } from '@/services/novosLeadsService';

/**
 * Contagem compartilhada de leads não revisados.
 * Usa cache TanStack Query (invalidado automaticamente pelo canal Realtime consolidado
 * useClinicRealtimeSync) — eliminando canais WebSocket duplicados e refetch a cada rota.
 */
export function useNovosLeadsBadgeCount() {
  const { user, clinicaId } = useAuth();
  const scopeId = clinicaId || user?.id || null;

  const { data: count = 0 } = useQuery<number>({
    queryKey: ['crm_leads_badge', scopeId],
    enabled: Boolean(user && scopeId),
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    queryFn: async () => {
      try {
        return await novosLeadsService.contarNaoRevisados();
      } catch {
        return 0;
      }
    },
  });

  return count;
}
