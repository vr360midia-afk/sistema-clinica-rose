import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';

export interface AuditEntry {
  id: string;
  acao: string;
  entidade: string;
  entidadeId?: string | null;
  descricao?: string | null;
  atorEmail?: string | null;
  criadoEm: Date;
}

/** Registra uma ação no log de auditoria (não lança erro para não travar a UI) */
export const registrarAuditoria = async (params: {
  acao: string;
  entidade: string;
  entidadeId?: string;
  descricao?: string;
  dados?: Record<string, unknown>;
}) => {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) return;
    await supabase.from('audit_logs').insert({
      user_id: user.id,
      ator_email: user.email ?? null,
      acao: params.acao,
      entidade: params.entidade,
      entidade_id: params.entidadeId ?? null,
      descricao: params.descricao ?? null,
      dados: (params.dados ?? null) as never,
    });
  } catch (e) {
    console.warn('Falha ao registrar auditoria', e);
  }
};

export const useAuditLog = (initialLimit = 50) => {
  const { user, clinicaId } = useAuth();
  const qc = useQueryClient();
  const [limit, setLimit] = useState(initialLimit);
  const scopeId = clinicaId || user?.id || null;

  const { data, isLoading: loading } = useQuery<{ entries: AuditEntry[]; hasMore: boolean }>({
    queryKey: ['audit_logs', scopeId, limit],
    enabled: Boolean(user && scopeId),
    staleTime: 2 * 60 * 1000,
    queryFn: async () => {
      // Seleciona apenas as colunas exibidas na UI (exclui payload JSONB pesado `dados`)
      const { data: rows, error } = await supabase
        .from('audit_logs')
        .select('id, acao, entidade, entidade_id, descricao, ator_email, criado_em')
        .order('criado_em', { ascending: false })
        .range(0, limit);

      if (error) {
        console.error('Erro ao carregar auditoria:', error);
        return { entries: [], hasMore: false };
      }

      const list = (rows || []).map((r: any) => ({
        id: r.id,
        acao: r.acao,
        entidade: r.entidade,
        entidadeId: r.entidade_id,
        descricao: r.descricao,
        atorEmail: r.ator_email,
        criadoEm: new Date(r.criado_em),
      }));

      return {
        entries: list.slice(0, limit),
        hasMore: list.length > limit,
      };
    },
  });

  const load = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ['audit_logs', scopeId] });
  }, [qc, scopeId]);

  const loadMore = useCallback(() => {
    setLimit((prev) => prev + initialLimit);
  }, [initialLimit]);

  return {
    entries: data?.entries ?? [],
    hasMore: data?.hasMore ?? false,
    loadMore,
    loading,
    reload: load,
  };
};
