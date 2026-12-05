import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';

export interface ItemLixeira {
  id: string;
  entidade: string;
  entidade_id: string | null;
  titulo: string | null;
  dados: Record<string, any>;
  excluido_por: string | null;
  excluido_em: string;
  expira_em: string;
}

export const diasRestantes = (expiraEm: string): number => {
  const diff = new Date(expiraEm).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
};

export const ENTIDADE_LABELS: Record<string, string> = {
  pacientes: 'Paciente',
  consultas: 'Consulta',
  transacoes: 'Transação',
  prontuarios: 'Prontuário',
  anamneses: 'Anamnese',
  documentos_paciente: 'Documento',
  produtos: 'Produto',
  orcamentos: 'Orçamento',
  dentistas: 'Dentista',
};

const PAGE_SIZE = 50;

export const useLixeira = () => {
  const { user, clinicaId } = useAuth();
  const qc = useQueryClient();
  const [limit, setLimit] = useState(PAGE_SIZE);

  const queryKey = ['lixeira', clinicaId, limit] as const;

  const { data, isLoading: loading } = useQuery<{ itens: ItemLixeira[]; hasMore: boolean }>({
    queryKey,
    enabled: Boolean(user && clinicaId),
    staleTime: 2 * 60 * 1000,
    queryFn: async () => {
      // Purga automática dos itens expirados (> 30 dias)
      await (supabase as any)
        .from('lixeira')
        .delete()
        .eq('user_id', clinicaId)
        .lt('expira_em', new Date().toISOString());

      const { data: rows, error } = await (supabase as any)
        .from('lixeira')
        .select('id, entidade, entidade_id, titulo, dados, excluido_por, excluido_em, expira_em')
        .eq('user_id', clinicaId)
        .order('excluido_em', { ascending: false })
        .range(0, limit);

      if (error) {
        console.error('Erro ao carregar lixeira:', error);
        return { itens: [], hasMore: false };
      }

      const list = (rows || []) as ItemLixeira[];
      return {
        itens: list.slice(0, limit),
        hasMore: list.length > limit,
      };
    },
  });

  const load = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ['lixeira', clinicaId] });
  }, [qc, clinicaId]);

  const loadMore = useCallback(() => {
    setLimit((prev) => prev + PAGE_SIZE);
  }, []);

  const restaurar = useCallback(
    async (item: ItemLixeira) => {
      const { error } = await (supabase as any).from(item.entidade).upsert(item.dados);
      if (error) {
        console.error(error);
        toast.error('Não foi possível restaurar este item.');
        return false;
      }
      await (supabase as any).from('lixeira').delete().eq('id', item.id);
      toast.success('Item restaurado com sucesso!');
      await load();
      return true;
    },
    [load]
  );

  const excluirDefinitivo = useCallback(
    async (item: ItemLixeira) => {
      const { error } = await (supabase as any).from('lixeira').delete().eq('id', item.id);
      if (error) {
        console.error(error);
        toast.error('Não foi possível excluir definitivamente.');
        return false;
      }
      toast.success('Item excluído definitivamente.');
      await load();
      return true;
    },
    [load]
  );

  const esvaziar = useCallback(async () => {
    if (!user || !clinicaId) return;
    const { error } = await (supabase as any).from('lixeira').delete().eq('user_id', clinicaId);
    if (error) {
      console.error(error);
      toast.error('Não foi possível esvaziar a lixeira.');
      return;
    }
    toast.success('Lixeira esvaziada.');
    await load();
  }, [user, clinicaId, load]);

  return {
    itens: data?.itens ?? [],
    hasMore: data?.hasMore ?? false,
    loadMore,
    loading,
    reload: load,
    restaurar,
    excluirDefinitivo,
    esvaziar,
  };
};
