import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { broadcastTableChange } from '@/lib/queryClient';

export interface Dentista {
  id: string;
  nome: string;
  cro?: string | null;
  especialidade?: string | null;
  telefone?: string | null;
  email?: string | null;
  ativo: boolean;
}

export const useDentistas = () => {
  const { clinicaId } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const queryKey = ['dentistas', clinicaId] as const;

  const { data: dentistas = [], isLoading: loading } = useQuery<Dentista[]>({
    queryKey,
    enabled: Boolean(clinicaId),
    staleTime: 10 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('dentistas')
        .select('*')
        .eq('user_id', clinicaId!)
        .order('nome');
      if (error) {
        toast({ title: 'Erro ao carregar dentistas', description: error.message, variant: 'destructive' });
        return [];
      }
      return (data || []) as Dentista[];
    },
  });

  const fetchDentistas = useCallback(async () => {
    if (!clinicaId) return;
    await qc.invalidateQueries({ queryKey });
    broadcastTableChange('dentistas', clinicaId);
  }, [qc, clinicaId]);

  const addDentista = async (d: Omit<Dentista, 'id' | 'ativo'> & { ativo?: boolean }) => {
    if (!clinicaId) return;
    const { error } = await supabase.from('dentistas').insert({
      user_id: clinicaId,
      nome: d.nome,
      cro: d.cro || null,
      especialidade: d.especialidade || null,
      telefone: d.telefone || null,
      email: d.email || null,
      ativo: d.ativo ?? true,
    });
    if (error) {
      toast({ title: 'Erro ao adicionar', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Dentista adicionado!' });
    await fetchDentistas();
  };

  const updateDentista = async (id: string, patch: Partial<Dentista>) => {
    const { error } = await supabase.from('dentistas').update(patch).eq('id', id);
    if (error) {
      toast({ title: 'Erro ao atualizar', description: error.message, variant: 'destructive' });
      return;
    }
    await fetchDentistas();
  };

  const deleteDentista = async (id: string) => {
    const { error } = await supabase.from('dentistas').delete().eq('id', id);
    if (error) {
      toast({ title: 'Erro ao excluir', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Dentista removido' });
    await fetchDentistas();
  };

  return { dentistas, loading, addDentista, updateDentista, deleteDentista, refetch: fetchDentistas };
};
