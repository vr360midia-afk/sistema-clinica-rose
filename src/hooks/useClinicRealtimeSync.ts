import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { queryClient, setSyncScope, subscribeCrossTabSync } from '@/lib/queryClient';
import { clearOfficialPdfSessionCache } from '@/utils/pdfSessionCache';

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
 * Mapeia a rota ativa às tabelas que recebem verificação ultraleve de delta autenticada (~60 bytes),
 * respeitando integralmente o RLS do PostgreSQL no servidor (zero dados de outras clínicas).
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
 * Intervalo padrão da rede de segurança de delta autenticado (60s — metade do tráfego prolongado de 30s),
 * mantendo reconexão imediata em `online` e sincronia em tempo real via `postgres_changes` autenticado (RLS).
 */
export const SAFETY_DELTA_INTERVAL_MS = 60_000;

/**
 * Canal Realtime ÚNICO e consolidado por clínica autenticada (SEM Broadcast público — Opção A B1):
 * 1. `postgres_changes` autenticado (filtrado no servidor pelas políticas RLS do PostgreSQL).
 * 2. `BroadcastChannel` estritamente local no mesmo navegador, isolado por `clinicaId` e `userId`.
 * 3. Rede de segurança de delta autenticada (60s enquanto aba visível + imediata na reconexão `online`),
 *    respeitando integralmente o RLS no servidor e limpando cache de PDFs em caso de alteração/revogação de permissões.
 */
export function useClinicRealtimeSync(
  userId: string | null | undefined,
  clinicaId: string | null | undefined,
  onCoreTableChange?: (table: SyncTableName) => void
) {
  const onCoreRef = useRef(onCoreTableChange);
  onCoreRef.current = onCoreTableChange;

  useEffect(() => {
    if (!userId || !clinicaId) {
      setSyncScope(null, null);
      return;
    }

    setSyncScope(clinicaId, userId);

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
            // Alteração ou revogação de permissões: invalida imediatamente permissões e limpa PDFs em RAM
            clearOfficialPdfSessionCache();
            queryClient.invalidateQueries({ queryKey: ['user_roles', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['permissoes', userId] });
          } else if (table === 'crm_leads') {
            queryClient.invalidateQueries({ queryKey: ['crm_leads', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['crm_leads_badge', clinicaId] });
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('clinic:crm_leads_sync_refresh'));
            }
          } else if (table === 'orcamentos') {
            queryClient.invalidateQueries({ queryKey: ['orcamentos', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['documentos_clinicos', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['transacoes', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['pacientes', clinicaId] });
          } else if (table === 'documentos_clinicos') {
            queryClient.invalidateQueries({ queryKey: ['documentos_clinicos', clinicaId] });
            queryClient.invalidateQueries({ queryKey: ['orcamentos', clinicaId] });
          } else {
            queryClient.invalidateQueries({ queryKey: [table, clinicaId] });
          }

          onCoreRef.current?.(table);
        }, 350)
      );
    };

    // Canal estritamente para `postgres_changes` autenticado (enforced no servidor via RLS — zero Broadcast público!)
    const channel = supabase.channel(`clinic-pg-changes-${clinicaId}`);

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

    // Sincronia estritamente local entre abas do mesmo navegador, isolada por clínica e usuário (0 bytes de rede)
    const unsubscribeCrossTab = subscribeCrossTabSync(clinicaId, userId, (msg) => {
      if (WATCHED_TABLES.includes(msg.table as SyncTableName)) {
        scheduleInvalidation(msg.table as SyncTableName);
      }
    });

    // Delta ultraleve autenticado (RLS no servidor) — 60s enquanto aba visível + reconexão `online` imediata.
    // NÃO dispara em Alt-Tab, login inicial ou troca rápida de telas.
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
    let hiddenAt: number | null = null;
    const handleVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const agora = Date.now();
      const tempoFora = hiddenAt ? agora - hiddenAt : 0;
      hiddenAt = null;
      lastVisibilityAt = agora;
      // Ao retornar após >= 15s em segundo plano (ex.: paciente aprovou em outro dispositivo),
      // dispara uma única checagem ultraleve de delta (~60 bytes) sem polling contínuo.
      if (tempoFora >= 15_000) {
        void checkActiveRouteDeltas(true);
      }
    };

    const checkActiveRouteDeltas = async (force = false) => {
      if (typeof window === 'undefined') return;
      if (!force && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      // Evita disparos durante alternância rápida de abas (Alt-Tab)
      if (!force && Date.now() - lastVisibilityAt < 10_000) return;

      const tables = routeToActiveTables(window.location.pathname);
      await Promise.all(tables.map((t) => checkTableDelta(t, force)));
      await checkPermissionsDelta(force);
    };

    // Rede de segurança a cada 60s apenas enquanto o usuário permanece ativo na aba
    const deltaInterval = setInterval(() => {
      void checkActiveRouteDeltas(false);
    }, SAFETY_DELTA_INTERVAL_MS);

    // Reconexão automática imediata após perda de internet (offline -> online)
    const handleOnline = () => {
      void checkActiveRouteDeltas(true);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      setSyncScope(null, null);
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
