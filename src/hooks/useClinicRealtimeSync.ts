import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { queryClient, registerRealtimeBroadcaster, subscribeCrossTabSync } from '@/lib/queryClient';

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
 * Mapeia a rota ativa às tabelas que devem receber verificação ultraleve de delta (~60 bytes)
 * garantindo sincronia multi-computador (inserção, edição e exclusão) nos 6 módulos críticos
 * (Pacientes, Agenda, Financeiro, CRM, Orçamentos e Contratos), mesmo quando uma tabela
 * não estiver na publicação supabase_realtime.
 */
function routeToActiveTables(pathname: string): SyncTableName[] {
  if (pathname.startsWith('/pacientes')) return ['pacientes', 'orcamentos', 'documentos_clinicos'];
  if (pathname.startsWith('/agenda')) return ['consultas', 'bloqueios_agenda'];
  if (pathname.startsWith('/financeiro')) return ['transacoes', 'orcamentos'];
  if (pathname.startsWith('/crm') || pathname.startsWith('/novos-leads')) return ['crm_leads'];
  if (pathname.startsWith('/anamnese')) return ['anamneses'];
  if (pathname.startsWith('/prontuarios')) return ['prontuarios'];
  if (pathname === '/' || pathname.startsWith('/dashboard')) {
    return ['pacientes', 'consultas', 'transacoes', 'orcamentos'];
  }
  return [];
}

/**
 * Canal Realtime ÚNICO e consolidado por clínica autenticada + Delta Ultraleve + Reconexão Online.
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

          if (table === 'procedimentos' || table === 'pacotes_procedimentos') {
            queryClient.invalidateQueries({ queryKey: ['procedimentos', clinicaId] });
          } else if (table === 'user_roles' || table === 'equipe') {
            queryClient.invalidateQueries({ queryKey: ['user_roles', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['permissoes', userId] });
          } else if (table === 'crm_leads') {
            queryClient.invalidateQueries({ queryKey: ['crm_leads', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['crm_leads_badge', clinicaId] });
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('clinic:crm_leads_sync_refresh'));
            }
          } else {
            queryClient.invalidateQueries({ queryKey: [table, clinicaId] });
          }

          onCoreRef.current?.(table);
        }, 350)
      );
    };

    const channel = supabase.channel(`clinic-consolidated-sync-${clinicaId}`, {
      config: { broadcast: { self: false } },
    });

    // Sincronia instantânea multi-computador via WebSocket Broadcast (0 egress REST, < 200ms)
    channel.on('broadcast', { event: 'table-change' }, ({ payload }) => {
      const table = payload?.table as SyncTableName | undefined;
      if (payload?.clinicaId && payload.clinicaId !== clinicaId) return;
      if (table && WATCHED_TABLES.includes(table)) {
        scheduleInvalidation(table);
      }
    });

    for (const table of WATCHED_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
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

    let channelSubscribed = false;
    channel.subscribe((status) => {
      channelSubscribed = status === 'SUBSCRIBED';
    });

    registerRealtimeBroadcaster((table, targetClinicaId) => {
      if (!channelSubscribed) return;
      void channel.send({
        type: 'broadcast',
        event: 'table-change',
        payload: { table, clinicaId: targetClinicaId || clinicaId },
      });
    });

    // Sincronia entre abas do mesmo navegador (custo zero de rede)
    const unsubscribeCrossTab = subscribeCrossTabSync((msg) => {
      if (msg.clinicaId && msg.clinicaId !== clinicaId) return;
      if (WATCHED_TABLES.includes(msg.table as SyncTableName)) {
        scheduleInvalidation(msg.table as SyncTableName);
      }
    });

    // Delta ultraleve (~60 bytes por tabela ativa) como rede de segurança para alterações
    // externas ao app (ex.: aprovação/assinatura pelo celular do paciente ou reconexão offline->online).
    // NÃO dispara em Alt-Tab, login inicial ou troca rápida de telas — evitando duplicidade e egress.
    const fingerprints = new Map<string, string>();
    const inFlight = new Set<string>();
    const TABLE_ORDER_COL: Partial<Record<SyncTableName, string>> = {
      crm_leads: 'data_atualizacao',
      anamneses: 'criado_em',
      prontuarios: 'criado_em',
    };

    const checkTableDelta = async (table: SyncTableName, forceReloadOnMissingFp = false) => {
      if (inFlight.has(table)) return;
      inFlight.add(table);
      try {
        const orderCol = TABLE_ORDER_COL[table] || 'atualizado_em';
        let res = await (supabase as any)
          .from(table)
          .select(`id, ${orderCol}`, { count: 'exact' })
          .order(orderCol, { ascending: false })
          .limit(1);

        if (res.error) {
          const fallbackCol = table === 'crm_leads' ? 'data_criacao' : 'criado_em';
          if (fallbackCol !== orderCol) {
            res = await (supabase as any)
              .from(table)
              .select(`id, ${fallbackCol}`, { count: 'exact' })
              .order(fallbackCol, { ascending: false })
              .limit(1);
          }
        }
        if (res.error) return;

        const top = Array.isArray(res.data) && res.data[0] ? res.data[0] : null;
        const tsVal =
          top?.atualizado_em || top?.data_atualizacao || top?.criado_em || top?.data_criacao || '';
        const fp = `${res.count ?? 0}|${top?.id ?? ''}|${tsVal}`;
        const prev = fingerprints.get(table);
        fingerprints.set(table, fp);
        if ((prev !== undefined && prev !== fp) || (forceReloadOnMissingFp && prev === undefined)) {
          scheduleInvalidation(table);
        }
      } catch {
        // silencioso
      } finally {
        inFlight.delete(table);
      }
    };

    const checkPermissionsDelta = async (forceInvalidate = false) => {
      if (inFlight.has('equipe_perms')) return;
      inFlight.add('equipe_perms');
      try {
        const { data } = await supabase
          .from('equipe')
          .select('permissoes')
          .eq('usuario_id', userId)
          .maybeSingle();
        const fp = JSON.stringify(data?.permissoes ?? null);
        const prev = fingerprints.get('equipe_perms');
        fingerprints.set('equipe_perms', fp);
        if (forceInvalidate || (prev !== undefined && prev !== fp)) {
          scheduleInvalidation('equipe');
        }
      } catch {
        // silencioso
      } finally {
        inFlight.delete('equipe_perms');
      }
    };

    let lastVisibilityAt = Date.now();
    const handleVisibility = () => {
      lastVisibilityAt = Date.now();
    };

    let tick = 0;
    const checkActiveRouteDeltas = async (force = false) => {
      if (typeof window === 'undefined') return;
      if (!force && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      // Evita disparos durante alternância rápida de abas (Alt-Tab)
      if (!force && Date.now() - lastVisibilityAt < 10_000) return;

      const tables = routeToActiveTables(window.location.pathname);
      await Promise.all(tables.map((t) => checkTableDelta(t, force)));

      tick++;
      if (force || tick % 2 === 0) {
        await checkPermissionsDelta(force);
      }
    };

    // Rede de segurança a cada 30s apenas enquanto o usuário permanece ativo na aba
    const deltaInterval = setInterval(() => {
      void checkActiveRouteDeltas(false);
    }, 30_000);

    // Reconexão automática imediata após perda de internet (offline -> online)
    const handleOnline = () => {
      void checkActiveRouteDeltas(true);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      registerRealtimeBroadcaster(null);
      clearInterval(deltaInterval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      unsubscribeCrossTab();
      supabase.removeChannel(channel);
    };
  }, [userId, clinicaId]);
}
