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

    const channel = supabase.channel(`clinic-consolidated-sync-${clinicaId}`);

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

    channel.subscribe();

    // Sincronia entre abas do mesmo navegador (custo zero de rede)
    const unsubscribeCrossTab = subscribeCrossTabSync((msg) => {
      if (msg.clinicaId && msg.clinicaId !== clinicaId) return;
      if (WATCHED_TABLES.includes(msg.table as SyncTableName)) {
        scheduleInvalidation(msg.table as SyncTableName);
      }
    });

    // Delta ultraleve (~60 bytes por tabela ativa) para garantia multi-computador
    // (detecta INSERT, UPDATE e DELETE via count + última data de modificação)
    const fingerprints = new Map<string, string>();

    const checkTableDelta = async (table: SyncTableName, forceReloadOnMissingFp = false) => {
      try {
        const orderCol = table === 'crm_leads' ? 'data_atualizacao' : 'atualizado_em';
        let res = await (supabase as any)
          .from(table)
          .select(`id, ${orderCol}`, { count: 'exact' })
          .order(orderCol, { ascending: false })
          .limit(1);

        // Fallback caso a tabela use apenas criado_em / data_criacao
        if (res.error) {
          const fallbackCol = table === 'crm_leads' ? 'data_criacao' : 'criado_em';
          res = await (supabase as any)
            .from(table)
            .select(`id, ${fallbackCol}`, { count: 'exact' })
            .order(fallbackCol, { ascending: false })
            .limit(1);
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
      }
    };

    const checkPermissionsDelta = async (forceInvalidate = false) => {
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
      }
    };

    let tick = 0;
    const checkActiveRouteDeltas = async (force = false) => {
      if (typeof window === 'undefined') return;
      if (!force && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const tables = routeToActiveTables(window.location.pathname);
      await Promise.all(tables.map((t) => checkTableDelta(t, force)));

      tick++;
      // Captura baseline de permissões no 1º tick e verifica alterações periodicamente / na reconexão
      if (force || tick === 1 || tick % 3 === 0) {
        await checkPermissionsDelta(force);
      }
    };

    const deltaInterval = setInterval(() => {
      void checkActiveRouteDeltas(false);
    }, 6000);
    // Captura baseline inicial rapidamente (1.2s) e sempre ao trocar de rota (popstate)
    const initTimer = setTimeout(() => {
      void checkActiveRouteDeltas(false);
    }, 1200);

    const handleRouteChange = () => {
      setTimeout(() => {
        void checkActiveRouteDeltas(false);
      }, 600);
    };

    // Reconexão automática após perda de internet (offline -> online)
    const handleOnline = () => {
      void checkActiveRouteDeltas(true);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('popstate', handleRouteChange);
    }

    return () => {
      clearTimeout(initTimer);
      clearInterval(deltaInterval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('popstate', handleRouteChange);
      }
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      unsubscribeCrossTab();
      supabase.removeChannel(channel);
    };
  }, [userId, clinicaId]);
}
