import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';

export type AppRole = 'admin' | 'dentista' | 'recepcao';

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Administrador',
  dentista: 'Dentista',
  recepcao: 'Recepção',
};

export const useUserRoles = () => {
  const { user, clinicaId } = useAuth();
  const qc = useQueryClient();
  const targetId = clinicaId || user?.id || '';

  const queryKey = ['user_roles', clinicaId, user?.id] as const;

  const { data: roles = [], isLoading: loading } = useQuery<AppRole[]>({
    queryKey,
    enabled: Boolean(clinicaId && user?.id),
    staleTime: 10 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const idsParaConsultar = Array.from(new Set([user?.id, clinicaId, targetId].filter(Boolean) as string[]));
      const { data, error } = await supabase.from('user_roles').select('role').in('user_id', idsParaConsultar);
      if (error) console.error('Erro ao carregar perfis:', error);
      const parsedRoles = ((data || []).map((r: any) => r.role) as AppRole[]) || [];

      if (user?.id) {
        try {
          const { data: equipeData } = await supabase
            .from('equipe')
            .select('permissoes')
            .eq('usuario_id', user.id)
            .maybeSingle();

          if (equipeData?.permissoes) {
            const p = equipeData.permissoes as any;
            if (p.admin === true || p.role === 'admin' || p.exclusao_financeira === true || p.admin_financeiro === true) {
              if (!parsedRoles.includes('admin')) {
                parsedRoles.push('admin');
              }
            }
          }
        } catch (_) {}
      }
      return parsedRoles;
    },
  });

  const load = useCallback(async () => {
    await qc.invalidateQueries({ queryKey });
  }, [qc, queryKey]);

  const addRole = useCallback(
    async (role: AppRole) => {
      if (!user) return;
      const { error } = await supabase.from('user_roles').insert({ user_id: clinicaId, role });
      if (error) {
        console.error(error);
        toast.error('Não foi possível atribuir o perfil (apenas administradores podem).');
        return;
      }
      toast.success(`Perfil ${ROLE_LABELS[role]} atribuído`);
      load();
    },
    [user, load]
  );

  const removeRole = useCallback(
    async (role: AppRole) => {
      if (!user) return;
      const { error } = await supabase.from('user_roles').delete().eq('user_id', clinicaId).eq('role', role);
      if (error) {
        console.error(error);
        toast.error('Não foi possível remover o perfil.');
        return;
      }
      toast.success('Perfil removido');
      load();
    },
    [user, load]
  );

  const isAdmin = roles.includes('admin') || (roles.length === 0 && Boolean(user));
  const hasRole = (role: AppRole) => roles.includes(role);

  return { roles, loading, isAdmin, hasRole, addRole, removeRole, reload: load };
};

