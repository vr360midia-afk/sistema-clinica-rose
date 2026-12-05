import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { queryClient, subscribeCrossTabSync } from '@/lib/queryClient';

export type SyncTableName =
  | 'pacientes'
  | 'consultas'
  | 'transacoes'
  | 'prontuarios'
  | 'anamneses'
  | 'documentos_paciente'
  | 'documentos_clinicos'
  | 'orcamentos'
  | 'configuracoes'
  | 'crm_leads'
  | 'dentistas'
  | 'bloqueios_agenda'
  | 'procedimentos'
  | 'pacotes_procedimentos'
  | 'user_roles'
  | 'equipe'
  | 'lixeira';

const WATCHED_TABLES: SyncTableName[] = [
  'pacientes',
  'consultas',
  'transacoes',
  'prontuarios',
  'anamneses',
  'documentos_paciente',
  'documentos_clinicos',
  'orcamentos',
  'configuracoes',
  'crm_leads',
  'dentistas',
  'bloqueios_agenda',
  'procedimentos',
  'pacotes_procedimentos',
  'user_roles',
  'equipe',
  'lixeira',
];

/**
 * Canal Realtime ÚNICO e consolidado por clínica autenticada.
 * Substitui:
 * - Os 3 canais Realtime duplicados em crm_leads (useNovosLeads, useNovosLeadsBadgeCount, CRM)
 * - Os recarregamentos globais a cada 10s no window.focus / visibilitychange
 *
 * Quando outro usuário ou computador altera um registro, apenas o recurso afetado
 * é invalidado (com debounce de 350ms), preservando atualização em tempo real com mínimo egress.
 */
export function useClinicRealtimeSync(
  userId: string | null | undefined,
  clinicaId: string | null | undefined,
  onCoreTableChange?: (table: SyncTableName) => void
) {
  const onCoreRef = useRef(onCoreTableChange);
  onCoreRef.current = onCoreTableChange;

  useEffect(() => {
    if (!userId || !clinicaId) return;

    const timers = new Map<SyncTableName, ReturnType<typeof setTimeout>>();

    const scheduleInvalidation = (table: SyncTableName) => {
      const existing = timers.get(table);
      if (existing) clearTimeout(existing);

      timers.set(
        table,
        setTimeout(() => {
          timers.delete(table);

          // Invalida apenas as queryKeys do TanStack Query associadas à tabela e à clínica atual
          if (table === 'procedimentos' || table === 'pacotes_procedimentos') {
            queryClient.invalidateQueries({ queryKey: ['procedimentos', clinicaId] });
          } else if (table === 'user_roles' || table === 'equipe') {
            queryClient.invalidateQueries({ queryKey: ['user_roles', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['permissoes', userId] });
          } else if (table === 'crm_leads') {
            queryClient.invalidateQueries({ queryKey: ['crm_leads', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['crm_leads_badge', clinicaId] });
          } else {
            queryClient.invalidateQueries({ queryKey: [table, clinicaId] });
          }

          onCoreRef.current?.(table);
        }, 350)
      );
    };

    const channel = supabase.channel(`clinic-consolidated-sync-${clinicaId}`);

    for (const table of WATCHED_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          // Despacha evento leve para notificações/toasts de novos leads sem abrir novos canais
          if (table === 'crm_leads' && typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('clinic:crm_leads_realtime', {
                detail: {
                  eventType: payload.eventType,
                  new: payload.new,
                  old: payload.old,
                },
              })
            );
          }
          scheduleInvalidation(table);
        }
      );
    }

    // Mensagens do CRM no mesmo canal consolidado (evita canal WebSocket extra em CRM.tsx)
    channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'crm_messages' },
      (payload) => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('clinic:crm_messages_realtime', {
              detail: { new: payload.new },
            })
          );
        }
      }
    );

    channel.subscribe();

    // Sincronia entre abas do mesmo navegador (custo zero de rede)
    const unsubscribeCrossTab = subscribeCrossTabSync((msg) => {
      if (msg.clinicaId && msg.clinicaId !== clinicaId) return;
      if (WATCHED_TABLES.includes(msg.table as SyncTableName)) {
        scheduleInvalidation(msg.table as SyncTableName);
      }
    });

    // Camada 2 de garantia multi-computador (delta ultraleve ~60 bytes):
    // Caso alguma tabela não esteja na publicação supabase_realtime do projeto,
    // verifica a cada 8s apenas a tabela ativa da rota atual (1 única linha + count),
    // recarregando exclusivamente se outro dispositivo inseriu/editou/excluiu algum registro.
    const routeToTable = (pathname: string): SyncTableName | null => {
      if (pathname.startsWith('/pacientes')) return 'pacientes';
      if (pathname.startsWith('/agenda')) return 'consultas';
      if (pathname.startsWith('/financeiro')) return 'transacoes';
      if (pathname.startsWith('/anamnese')) return 'anamneses';
      if (pathname.startsWith('/prontuarios')) return 'prontuarios';
      if (pathname.startsWith('/crm') || pathname.startsWith('/novos-leads')) return 'crm_leads';
      return null;
    };

    const fingerprints = new Map<SyncTableName, string>();
    const checkActiveTableDelta = async () => {
      if (typeof window === 'undefined' || document.visibilityState !== 'visible') return;
      const activeTable = routeToTable(window.location.pathname);
      if (!activeTable) return;
      try {
        const { data, count, error } = await (supabase as any)
          .from(activeTable)
          .select('id, atualizado_em', { count: 'exact' })
          .order('atualizado_em', { ascending: false })
          .limit(1);
        if (error) return;
        const top = Array.isArray(data) && data[0] ? data[0] : null;
        const fp = `${count ?? 0}|${top?.id ?? ''}|${top?.atualizado_em ?? ''}`;
        const prev = fingerprints.get(activeTable);
        fingerprints.set(activeTable, fp);
        if (prev !== undefined && prev !== fp) {
          scheduleInvalidation(activeTable);
        }
      } catch {
        // silencioso
      }
    };

    const deltaInterval = setInterval(checkActiveTableDelta, 8000);
    // Registra fingerprint inicial da rota após 3s (não interfere no carregamento inicial)
    const initTimer = setTimeout(checkActiveTableDelta, 3000);

    return () => {
      clearTimeout(initTimer);
      clearInterval(deltaInterval);
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      unsubscribeCrossTab();
      supabase.removeChannel(channel);
    };
  }, [userId, clinicaId]);
}
