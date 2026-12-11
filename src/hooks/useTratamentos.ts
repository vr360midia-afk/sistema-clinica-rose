import { useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import {
  ProcedimentoTratamento,
  StatusProcedimentoTratamento,
  SessaoTratamento,
  EtapaProcedimento,
  TipoValorProcedimento,
  OrigemProcedimentoClinico,
  CondicaoLenteRestauracao,
} from '@/types/tratamento';
import { tratamentoService } from '@/services/tratamentoService';

export function useTratamentos(pacienteId?: string) {
  const { user, clinicaId } = useAuth();
  const queryClient = useQueryClient();
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const queryKey = ['tratamentos_paciente', clinicaId || user?.id || 'anon', pacienteId || ''] as const;

  const {
    data: procedimentos = [],
    isLoading,
    refetch,
  } = useQuery<ProcedimentoTratamento[]>({
    queryKey,
    enabled: Boolean(pacienteId && (clinicaId || user?.id)),
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!pacienteId) return [];
      try {
        return await tratamentoService.carregarProcedimentosPaciente(pacienteId);
      } catch (err: any) {
        console.error('[useTratamentos] Erro ao carregar procedimentos:', err);
        toast.error('Erro ao carregar etapas do tratamento.');
        throw err;
      }
    },
  });

  const carregar = useCallback(async (_silencioso = false) => {
    if (!pacienteId) return;
    await queryClient.invalidateQueries({ queryKey });
    await refetch();
  }, [pacienteId, queryClient, refetch, clinicaId, user?.id]);

  const sincronizarOrcamento = async (orcamentoId: string, indicesSelecionados?: number[]) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    setIsSyncing(true);
    try {
      const res = await tratamentoService.sincronizarProcedimentosOrcamento(
        orcamentoId,
        user.id,
        user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional',
        indicesSelecionados
      );
      await carregar(true);
      toast.success(
        `Sincronização concluída! ${res.importados} procedimento(s) clínico(s) importado(s). ${res.ignorados_financeiros} ajuste(s) financeiro(s) filtrado(s).`
      );
      return res;
    } catch (err: any) {
      console.error('[useTratamentos] Erro na sincronização:', err);
      toast.error(`Falha ao sincronizar: ${err.message}`);
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const atualizarStatusProcedimento = async (
    procedimentoId: string,
    status: StatusProcedimentoTratamento,
    justificativa?: string
  ) => {
    try {
      await tratamentoService.atualizarStatusProcedimento(
        procedimentoId,
        status,
        justificativa,
        user?.id,
        user?.user_metadata?.nome || user?.email?.split('@')[0]
      );
      await carregar(true);
      toast.success(`Status do procedimento alterado para: ${status.replace('_', ' ')}`);
    } catch (err: any) {
      toast.error(`Erro: ${err.message}`);
      throw err;
    }
  };

  const adicionarSessao = async (dados: Omit<SessaoTratamento, 'id' | 'criado_em' | 'atualizado_em'>) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    try {
      const sessao = await tratamentoService.adicionarSessao(
        dados,
        user.id,
        user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional'
      );
      await carregar(true);
      toast.success(`Sessão ${sessao.numero_sessao} adicionada com sucesso!`);
      return sessao;
    } catch (err: any) {
      toast.error(`Erro ao adicionar sessão: ${err.message}`);
      throw err;
    }
  };

  const reagendarSessao = async (sessaoId: string, novaData: string, motivo: string) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    try {
      await tratamentoService.reagendarSessao(
        sessaoId,
        novaData,
        motivo,
        user.id,
        user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional'
      );
      await carregar(true);
      toast.success('Sessão reagendada com sucesso!');
    } catch (err: any) {
      toast.error(`Erro ao reagendar: ${err.message}`);
      throw err;
    }
  };

  const marcarSessaoRealizada = async (
    sessaoId: string,
    dados: {
      data_realizada: string;
      hora_realizada: string;
      descricao_atos: string;
      observacoes_clinicas?: string;
      anexos?: Array<{ nome: string; url: string }>;
    }
  ) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    try {
      await tratamentoService.marcarSessaoRealizada(
        sessaoId,
        dados,
        user.id,
        user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional'
      );
      await carregar(true);
      toast.success('Sessão marcada como realizada!');
    } catch (err: any) {
      toast.error(`Erro ao concluir sessão: ${err.message}`);
      throw err;
    }
  };

  const gerarLinkConfirmacao = async (sessaoId: string, diasValidade: number = 7) => {
    if (!pacienteId) throw new Error('Paciente não selecionado');
    try {
      const sessao = procedimentos.flatMap(p => p.sessoes || []).find(s => s.id === sessaoId);
      const clinicaId = sessao?.clinica_id || user?.id || '';
      const res = await tratamentoService.gerarLinkConfirmacaoSessao(
        sessaoId,
        pacienteId,
        clinicaId,
        diasValidade
      );
      await carregar(true);
      toast.success('Link de confirmação digital gerado com sucesso!');
      return res;
    } catch (err: any) {
      toast.error(`Erro ao gerar link de confirmação: ${err.message}`);
      throw err;
    }
  };

  const concluirProcedimento = async (procedimentoId: string, observacoes?: string) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    try {
      const res = await tratamentoService.concluirProcedimento(
        procedimentoId,
        user.id,
        user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional',
        observacoes
      );
      await carregar(true);
      toast.success('Procedimento concluído e Termo de Conclusão emitido com sucesso!');
      return res;
    } catch (err: any) {
      toast.error(`Erro ao concluir procedimento: ${err.message}`);
      throw err;
    }
  };

  const reabrirProcedimento = async (procedimentoId: string, justificativa: string) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    try {
      const res = await tratamentoService.reabrirProcedimento(
        procedimentoId,
        user.id,
        user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional',
        justificativa
      );
      await carregar(true);
      toast.success('Procedimento reaberto com sucesso!');
      return res;
    } catch (err: any) {
      toast.error(`Erro ao reabrir procedimento: ${err.message}`);
      throw err;
    }
  };

  const criarProcedimentoClinico = async (dados: {
    procedimento_nome: string;
    procedimento_id?: string | null;
    orcamento_id?: string | null;
    plano_titulo?: string | null;
    origem_clinica?: OrigemProcedimentoClinico;
    tipo_valor?: TipoValorProcedimento;
    valor_aprovado?: number | null;
    quantidade?: number;
    elementos_dentarios?: string[];
    regiao?: string | null;
    status?: StatusProcedimentoTratamento;
    profissional_responsavel_nome?: string | null;
    observacoes?: string | null;
    sessoes_estimadas?: number | null;
    etapas?: EtapaProcedimento[];
    condicao_lente_restauracao?: CondicaoLenteRestauracao | null;
  }) => {
    if (!user?.id || !pacienteId) throw new Error('Paciente ou profissional não identificado');
    const created = await tratamentoService.criarProcedimentoClinico({
      ...dados,
      paciente_id: pacienteId,
      clinica_id: clinicaId || user.id,
      user_id: user.id,
      usuario_nome: user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional',
    });
    await carregar(true);
    return created;
  };

  const atualizarEtapas = async (procedimentoId: string, etapas: EtapaProcedimento[], justificativa?: string) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    const updated = await tratamentoService.atualizarEtapasProcedimento(
      procedimentoId,
      etapas,
      user.id,
      user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional',
      justificativa
    );
    await carregar(true);
    return updated;
  };

  const registrarSessaoAtendimento = async (
    params: Omit<Parameters<typeof tratamentoService.registrarSessaoAtendimento>[0], 'clinica_id' | 'paciente_id' | 'usuario_id'>
  ) => {
    if (!user?.id || !pacienteId) throw new Error('Paciente ou profissional não identificado');
    const sessao = await tratamentoService.registrarSessaoAtendimento({
      ...params,
      clinica_id: clinicaId || user.id,
      paciente_id: pacienteId,
      usuario_id: user.id,
    });
    await carregar(true);
    return sessao;
  };

  const atualizarPlanejamento = async (
    procedimentoId: string,
    dados: Parameters<typeof tratamentoService.atualizarPlanejamentoProcedimento>[1]
  ) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    const updated = await tratamentoService.atualizarPlanejamentoProcedimento(
      procedimentoId,
      dados,
      user.id,
      user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional'
    );
    await carregar(true);
    return updated;
  };

  const registrarAssinaturaIndisponivel = async (sessaoId: string, justificativa: string) => {
    if (!user?.id) throw new Error('Usuário não autenticado');
    await tratamentoService.registrarAssinaturaIndisponivelSessao(
      sessaoId,
      justificativa,
      user.id,
      user.user_metadata?.nome || user.email?.split('@')[0] || 'Profissional'
    );
    await carregar(true);
    toast.success('Justificativa de assinatura indisponível registrada.');
  };

  return {
    procedimentos,
    isLoading,
    isSyncing,
    recarregar: carregar,
    sincronizarOrcamento,
    criarProcedimentoClinico,
    atualizarEtapas,
    atualizarPlanejamento,
    registrarSessaoAtendimento,
    registrarAssinaturaIndisponivel,
    atualizarStatusProcedimento,
    adicionarSessao,
    reagendarSessao,
    marcarSessaoRealizada,
    gerarLinkConfirmacao,
    concluirProcedimento,
    reabrirProcedimento,
  };
}

