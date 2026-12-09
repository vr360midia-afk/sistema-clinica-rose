import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';

export interface UserPermissions {
  pacientes: boolean;
  agenda: boolean;
  financeiro: boolean;
  prontuarios: boolean;
  estoque: boolean;
  configuracoes: boolean;
  aprovar_orcamentos?: boolean;
  admin?: boolean;
}

const defaultPermissions: UserPermissions = {
  pacientes: true,
  agenda: true,
  financeiro: true,
  prontuarios: true,
  estoque: true,
  configuracoes: true,
  aprovar_orcamentos: true,
  admin: true,
};

const defaultMemberPermissions: UserPermissions = {
  pacientes: false,
  agenda: false,
  financeiro: false,
  prontuarios: false,
  estoque: false,
  configuracoes: false,
  aprovar_orcamentos: false,
  admin: false,
};

export const usePermissoes = () => {
  const { user } = useAuth();
  const userId = user?.id;

  const { data, isLoading } = useQuery<{ permissoes: UserPermissions; isOwner: boolean }>({
    queryKey: ['permissoes', userId],
    enabled: Boolean(userId),
    staleTime: 10 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data: row, error } = await supabase
        .from('equipe')
        .select('permissoes, clinica_id')
        .eq('usuario_id', userId!)
        .maybeSingle();

      if (error) {
        console.error('Erro ao carregar permissões:', error);
        return { permissoes: defaultPermissions, isOwner: true };
      }

      if (row) {
        return {
          isOwner: false,
          permissoes: {
            ...defaultMemberPermissions,
            ...((row.permissoes as unknown) as Partial<UserPermissions>),
          },
        };
      }

      return { permissoes: defaultPermissions, isOwner: true };
    },
  });

  return {
    permissoes: data?.permissoes ?? defaultPermissions,
    isOwner: data?.isOwner ?? true,
    loading: Boolean(userId) && isLoading,
  };
};
