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
  const isOwner = Boolean(user?.id && clinicaId && user.id === clinicaId);

  const queryKey = ['user_roles', clinicaId, user?.id] as const;

  const { data: roleState, isLoading: loading } = useQuery<{
    roles: AppRole[];
    isAdmin: boolean;
    podeAprovarOrcamentos: boolean;
  }>({
    queryKey,
    enabled: Boolean(user?.id),
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    queryFn: async () => {
      // SEGURANÇA: consulta user_roles EXCLUSIVAMENTE para o próprio user.id autenticado
      // (jamais consulta clinicaId para um membro da equipe, evitando falso isAdmin no frontend!)
      const { data, error } = await supabase
        .from('user_roles')
        .select('role, clinica_id')
        .eq('user_id', user!.id);
      if (error) console.error('Erro ao carregar perfis:', error);

      const parsedRoles = ((data || [])
        .filter((r: any) => !r.clinica_id || !clinicaId || r.clinica_id === clinicaId)
        .map((r: any) => r.role) as AppRole[]) || [];

      let equipeAdmin = false;
      let equipeAprovarOrcamentos = false;
      let ehMembroEquipe = false;

      if (user?.id) {
        try {
          const { data: equipeData } = await supabase
            .from('equipe')
            .select('permissoes, clinica_id')
            .eq('usuario_id', user.id)
            .maybeSingle();

          if (equipeData) {
            ehMembroEquipe = Boolean(equipeData.clinica_id && equipeData.clinica_id !== user.id);
            const p = (equipeData.permissoes || {}) as any;
            if (
              p.admin === true ||
              String(p.role || '').toLowerCase() === 'admin' ||
              p.exclusao_financeira === true ||
              p.admin_financeiro === true
            ) {
              equipeAdmin = true;
              if (!parsedRoles.includes('admin')) {
                parsedRoles.push('admin');
              }
            }
            if (p.aprovar_orcamentos === true) {
              equipeAprovarOrcamentos = true;
            }
          }
        } catch (_) {}
      }

      // Titular/dono da clínica (user.id === clinicaId e não subordinado a outra clínica) é admin
      const titular = Boolean(user?.id && (!ehMembroEquipe) && (!clinicaId || user.id === clinicaId));
      const isAdminReal = titular || parsedRoles.includes('admin') || equipeAdmin;
      const podeAprovarReal = isAdminReal || equipeAprovarOrcamentos;

      return {
        roles: parsedRoles,
        isAdmin: isAdminReal,
        podeAprovarOrcamentos: podeAprovarReal,
      };
    },
  });

  const roles = roleState?.roles ?? [];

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
    [user, clinicaId, load]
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
    [user, clinicaId, load]
  );

  const isAdmin = roleState?.isAdmin ?? isOwner;
  const podeAprovarOrcamentos = roleState?.podeAprovarOrcamentos ?? isAdmin;
  const hasRole = (role: AppRole) => roles.includes(role);

  return { roles, loading, isAdmin, isOwner, podeAprovarOrcamentos, hasRole, addRole, removeRole, reload: load };
};

