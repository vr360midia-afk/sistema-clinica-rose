import { hojeIsoMaceio } from '@/utils/dateMaceio';
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { registrarAuditoria } from './useAuditLog';
import { gerarTokenAcessoOrcamento } from '@/utils/orcamentoEngine';
import { broadcastTableChange } from '@/lib/queryClient';
import {
  extrairNegociacaoV3Direta,
  reaisParaCentavos,
  centavosParaReais,
  validarOrcamentoCompletoV3,
  calcularHierarquiaOrcamento,
} from '@/utils/composicaoFinanceira';

export type StatusOrcamento =
  | 'rascunho'
  | 'enviado'
  | 'aguardando_aprovacao'
  | 'ajuste_solicitado'
  | 'em_revisao'
  | 'nova_proposta_enviada'
  | 'aprovado'
  | 'recusado'
  | 'expirado';

export interface OrcamentoItem {
  nome: string;
  quantidade: number;
  valor: number;
  bonus?: boolean;
}

export interface Orcamento {
  id: string;
  identificador?: string;
  pacienteId?: string | null;
  pacienteNome?: string | null;
  titulo: string;
  itens: OrcamentoItem[];
  desconto: number;
  total: number;
  status: StatusOrcamento;
  versao?: number;
  solicitacoesAjuste?: any[];
  historicoVersoes?: any[];
  validade?: string | null;
  observacoes?: string | null;
  formasPagamento?: string | null;
  tokenAssinatura?: string | null;
  dataExpiracaoLink?: string | null;
  aprovadoEm?: string | null;
  condicaoEscolhida?: any;
  snapshotAprovacao?: any;
  fotosPlanejamento?: any[];
  contratoId?: string | null;
  contratoToken?: string | null;
  contratoStatus?: string | null;
  contratoFormalizadoEm?: string | null;
  assinaturaDraStatus?: string | null;
  assinaturaPacienteStatus?: string | null;
  pdfPath?: string | null;
  ocultarValorTotal?: boolean;

  parceiroId?: string | null;
  parceiroNome?: string | null;
  parceiroTipoRepasse?: 'percentual' | 'fixo' | null;
  parceiroValorRepasse?: number;
  criadoEm: Date;
  atualizadoEm: Date;
}

const rowToOrcamento = (row: any): Orcamento | null => {
  if (!row) return null;
  const snap = row.assinatura_paciente || {};
  return {
    id: row.id,
    identificador: row.identificador || snap.identificador || (row.id ? `ORC-${String(row.id).slice(0, 8).toUpperCase()}` : undefined),
    pacienteId: row.paciente_id,
    pacienteNome: row.paciente_nome,
    titulo: row.titulo || 'Plano de tratamento',
    itens: Array.isArray(row.itens) ? row.itens : [],
    desconto: Number(row.desconto || 0),
    total: Number(row.total || 0),
    status: (row.status || snap.status || 'rascunho') as StatusOrcamento,
    versao: Number(row.versao || snap.versao || 1),
    solicitacoesAjuste: Array.isArray(row.solicitacoes_ajuste) ? row.solicitacoes_ajuste : (snap.solicitacoesAjuste || []),
    historicoVersoes: Array.isArray(row.historico_versoes) ? row.historico_versoes : (snap.historicoVersoes || []),
    validade: row.validade,
    observacoes: row.observacoes,
    formasPagamento: (row as any).formas_pagamento ?? snap.formasPagamento ?? snap.formas_pagamento ?? null,
    tokenAssinatura: row.token_assinatura || snap.tokenAssinatura,
    dataExpiracaoLink: row.data_expiracao_link || snap.dataExpiracaoLink,
    aprovadoEm: row.aprovado_em || snap.aprovadoEm || row.data_assinatura,
    condicaoEscolhida: row.condicao_escolhida || snap.condicaoEscolhida,
    snapshotAprovacao: row.snapshot_aprovacao || snap.snapshotAprovacao,
    fotosPlanejamento: Array.isArray(row.fotos_planejamento) ? row.fotos_planejamento : (snap.fotosPlanejamento || []),
    contratoId: row.contrato_id || snap.contratoId,
    contratoToken: row.contrato_token || snap.contratoToken,
    contratoStatus: row.contrato_status || snap.contratoStatus || snap.statusContrato || null,
    contratoFormalizadoEm: row.contrato_formalizado_em || snap.contratoFormalizadoEm || null,
    assinaturaDraStatus: row.assinatura_dra_status || snap.assinaturaDraStatus || null,
    assinaturaPacienteStatus: row.assinatura_paciente_status || snap.assinaturaPacienteStatus || null,
    pdfPath: row.pdf_path || snap.pdfPath || null,
    ocultarValorTotal: Boolean((row as any).ocultar_valor_total ?? snap.ocultarValorTotal ?? snap.ocultar_valor_total ?? false),
    parceiroId: row.parceiro_id,
    parceiroNome: row.parceiro_nome,
    parceiroTipoRepasse: row.parceiro_tipo_repasse,
    parceiroValorRepasse: Number(row.parceiro_valor_repasse || 0),
    criadoEm: new Date(row.criado_em || row.created_at || new Date()),
    atualizadoEm: new Date(row.atualizado_em || row.updated_at || row.criado_em || row.created_at || new Date()),
  };
};

export const useOrcamentos = (pacienteId?: string) => {
  const { user, clinicaId } = useAuth();
  const qc = useQueryClient();
  const scopeId = clinicaId || user?.id || null;

  const { data: todosOrcamentos = [], isLoading: loading } = useQuery<Orcamento[]>({
    queryKey: ['orcamentos', scopeId],
    enabled: Boolean(user && scopeId),
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orcamentos')
        .select('*')
        .order('criado_em', { ascending: false });
      if (error) {
        console.error('Erro ao carregar orçamentos:', error);
        return [];
      }
      return (data || []).map(rowToOrcamento).filter(Boolean) as Orcamento[];
    },
  });

  const orcamentos = useMemo(() => {
    if (!pacienteId) return todosOrcamentos;
    return todosOrcamentos.filter((o) => o.pacienteId === pacienteId);
  }, [todosOrcamentos, pacienteId]);

  const load = useCallback(async () => {
    if (!scopeId) return;
    await qc.invalidateQueries({ queryKey: ['orcamentos', scopeId] });
    broadcastTableChange('orcamentos', scopeId);
  }, [qc, scopeId]);

  const saveOrcamento = async (o: Partial<Orcamento> & { itens: OrcamentoItem[] }) => {
    if (!user) return;
    const itensNormalizados: OrcamentoItem[] = (o.itens || []).map((item) =>
      item.bonus
        ? { ...item, valor: 0, bonus: true }
        : { nome: item.nome, quantidade: item.quantidade, valor: item.valor }
    );
    const descontoCent = reaisParaCentavos(o.desconto || 0);
    const hierarquia = calcularHierarquiaOrcamento({
      itens: itensNormalizados,
      descontoGeralCentavos: Math.max(0, descontoCent),
      modoProcedimentos: o.ocultarValorTotal ? 'alternativas' : 'cumulativo',
    });

    // Defesa em profundidade (BUG-004): impede persistir orçamento V3 com inconsistência financeira
    // (preserva orçamentos já aprovados e fluxos legados sem schemaVersion 3)
    const negV3 = extrairNegociacaoV3Direta(o.formasPagamento);
    if (negV3 && negV3.modoProcedimentos === 'cumulativo' && o.status !== 'aprovado') {
      const valCompleta = validarOrcamentoCompletoV3({
        itens: itensNormalizados,
        descontoGeralCentavos: descontoCent,
        ocultarValorTotal: Boolean(o.ocultarValorTotal),
        propostas: negV3.propostas || [],
        exigirConfirmacaoDescontoElevado: true,
      });
      if (!valCompleta.valido) {
        toast.error('Orçamento bloqueado por inconsistência financeira', {
          description: valCompleta.erros[0],
        });
        return;
      }
    }

    const total = o.ocultarValorTotal
      ? Number(
          itensNormalizados
            .reduce((s, i) => s + (i.bonus ? 0 : (Number(i.valor) || 0) * (Number(i.quantidade) || 1)), 0)
            .toFixed(2)
        )
      : hierarquia.valorFinalOrcamento;
    const payload: Record<string, any> = {
      user_id: clinicaId,
      paciente_id: o.pacienteId ?? pacienteId ?? null,
      paciente_nome: o.pacienteNome ?? null,
      titulo: o.titulo || 'Plano de tratamento',
      itens: itensNormalizados as never,
      desconto: centavosParaReais(Math.max(0, descontoCent)),
      total,
      status: o.status || 'rascunho',
      validade: o.validade || null,
      observacoes: o.observacoes || null,
      formas_pagamento: o.formasPagamento || null,
      parceiro_id: o.parceiroId || null,
      parceiro_nome: o.parceiroNome || null,
      parceiro_tipo_repasse: o.parceiroTipoRepasse || null,
      parceiro_valor_repasse: o.parceiroValorRepasse || 0,
      atualizado_em: new Date().toISOString(),
    };

    const identificador = o.identificador || (o.id ? `ORC-${String(o.id).slice(0, 8).toUpperCase()}` : undefined);
    const snapAssinatura = {
      identificador,
      tokenAssinatura: o.tokenAssinatura,
      dataExpiracaoLink: o.dataExpiracaoLink,
      aprovadoEm: o.aprovadoEm,
      condicaoEscolhida: o.condicaoEscolhida,
      snapshotAprovacao: o.snapshotAprovacao,
      fotosPlanejamento: o.fotosPlanejamento || [],
      contratoId: o.contratoId,
      contratoToken: o.contratoToken,
      contratoStatus: o.contratoStatus,
      contratoFormalizadoEm: o.contratoFormalizadoEm,
      assinaturaDraStatus: o.assinaturaDraStatus,
      assinaturaPacienteStatus: o.assinaturaPacienteStatus,
      pdfPath: o.pdfPath,
      ocultarValorTotal: Boolean(o.ocultarValorTotal),
      versao: o.versao || 1,
      solicitacoesAjuste: o.solicitacoesAjuste || [],
      historicoVersoes: o.historicoVersoes || [],
    };
    payload.assinatura_paciente = snapAssinatura;

    const tokenAssinaturaFinal = o.tokenAssinatura || (o as any).token_assinatura || (!o.id ? gerarTokenAcessoOrcamento() : undefined);
    if (tokenAssinaturaFinal) {
      payload.token_assinatura = tokenAssinaturaFinal;
      snapAssinatura.tokenAssinatura = tokenAssinaturaFinal;
      (snapAssinatura as any).token = tokenAssinaturaFinal;
    }
    if (o.dataExpiracaoLink) payload.data_expiracao_link = o.dataExpiracaoLink;
    if (o.aprovadoEm) payload.data_assinatura = o.aprovadoEm;

    let { data: savedRow, error } = o.id
      ? await supabase.from('orcamentos').update(payload).eq('id', o.id).select('id').maybeSingle()
      : await supabase.from('orcamentos').insert(payload).select('id').maybeSingle();

    if (error && (error.code === 'PGRST204' || error.message?.includes('column'))) {
      const retry = o.id
        ? await supabase.from('orcamentos').update(payload).eq('id', o.id).select('id').maybeSingle()
        : await supabase.from('orcamentos').insert(payload).select('id').maybeSingle();
      error = retry.error;
      savedRow = retry.data;
    }

    if (error) {
      console.error('[useOrcamentos] Erro DB ao salvar orçamento:', error);
      toast.error('Erro ao salvar orçamento no banco de dados', {
        description: error.message || 'Verifique sua conexão e permissões.',
      });
      return null;
    }

    const savedId = o.id || savedRow?.id;
    if (!savedId) {
      toast.error('O banco de dados não confirmou o salvamento do orçamento.');
      return null;
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const cacheItem = {
          ...o,
          id: savedId,
          identificador: identificador || `ORC-${String(savedId).slice(0, 8).toUpperCase()}`,
          tokenAssinatura: o.tokenAssinatura,
          ocultarValorTotal: o.ocultarValorTotal,
          total,
          versao: o.versao || 1,
          solicitacoesAjuste: o.solicitacoesAjuste || [],
          historicoVersoes: o.historicoVersoes || [],
        };
        if (identificador) {
          window.localStorage.setItem(`orcamento_${identificador}`, JSON.stringify(cacheItem));
        }
        window.localStorage.setItem(`orcamento_${savedId}`, JSON.stringify(cacheItem));
      } catch (_) {}
    }

    if (payload.status === 'aprovado' && payload.paciente_id) {
      try {
        await supabase
          .from('pacientes')
          .update({
            status: 'Em Tratamento',
            atualizado_em: new Date().toISOString(),
          })
          .eq('id', payload.paciente_id);
      } catch (errPac) {
        console.error('Erro ao atualizar status do paciente para Em Tratamento:', errPac);
      }
    }

    await registrarAuditoria({
      acao: o.id ? 'atualizou' : 'criou',
      entidade: 'orcamento',
      entidadeId: savedId,
      descricao: `${payload.titulo} — total ${total.toFixed(2)}`,
    });
    toast.success('Orçamento salvo');
    await load();
    return savedId;
  };

  /**
   * Garante sessão autenticada válida (especialmente no mobile/iOS PWA após retornar do segundo plano)
   * antes de executar mutações críticas de aprovação.
   */
  const garantirSessaoAtiva = async (): Promise<{ ok: boolean; erro?: string; codigo?: string }> => {
    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr) {
        return { ok: false, codigo: 'SESSION_ERROR', erro: 'Não foi possível validar sua sessão. Faça login novamente.' };
      }
      let sess = sessionData?.session;
      const nowSec = Math.floor(Date.now() / 1000);
      if (!sess) {
        const { data: refreshed, error: refErr } = await supabase.auth.refreshSession();
        if (refErr || !refreshed?.session) {
          return { ok: false, codigo: 'SESSION_EXPIRED', erro: 'Sua sessão expirou. Faça login novamente para aprovar o orçamento.' };
        }
        sess = refreshed.session;
      } else if (sess.expires_at && sess.expires_at <= nowSec + 60) {
        const { data: refreshed, error: refErr } = await supabase.auth.refreshSession();
        if (refErr || !refreshed?.session) {
          return { ok: false, codigo: 'SESSION_EXPIRED', erro: 'Sua sessão expirou e não pôde ser renovada. Faça login novamente.' };
        }
        sess = refreshed.session;
      }
      if (!sess?.access_token) {
        return { ok: false, codigo: 'SESSION_EXPIRED', erro: 'Sessão inválida. Faça login novamente.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, codigo: 'NETWORK_ERROR', erro: 'Sem conexão com o servidor para validar a sessão. Verifique sua internet e tente novamente.' };
    }
  };

  /**
   * Aprovação ATÔMICA, TRANSACIONAL e IDEMPOTENTE de orçamento via PostgreSQL RPC (`rpc_aprovar_orcamento_administrativo`).
   * - Atualiza orçamento + paciente + obrigações financeiras na MESMA transação (tudo ou nada).
   * - Nunca reporta sucesso se o banco rejeitar permissão, sessão, validação ou rede.
   * - Invalida caches relacionados imediatamente após confirmação real do banco.
   */
  const aprovarOrcamentoAtomico = async (params: {
    orcamentoId: string;
    formasPagamento?: string | null;
    condicaoEscolhida?: any;
    desconto?: number;
    total?: number;
    snapshotAprovacao?: any;
    lancarFinanceiro: boolean;
    transacoes?: Array<Record<string, any>>;
    removerObrigacoesIds?: string[];
  }): Promise<{
    ok: boolean;
    codigo?: string;
    erro?: string;
    data?: {
      orcamento_id: string;
      status: string;
      total: number;
      desconto: number;
      aprovado_em: string;
      ja_estava_aprovado: boolean;
      lancar_financeiro: boolean;
      transacoes_inseridas: number;
      transacoes_atualizadas: number;
      transacoes_preservadas: number;
      transacoes_removidas: number;
    };
  }> => {
    const sessCheck = await garantirSessaoAtiva();
    if (!sessCheck.ok) {
      return { ok: false, codigo: sessCheck.codigo, erro: sessCheck.erro };
    }

    const transacoesRpc = (params.transacoes || []).map((t) => {
      const dataIso =
        t.data instanceof Date
          ? t.data.toISOString().slice(0, 10)
          : String(t.data || hojeIsoMaceio()).slice(0, 10);
      const vencIso =
        t.vencimento instanceof Date
          ? t.vencimento.toISOString().slice(0, 10)
          : t.vencimento
            ? String(t.vencimento).slice(0, 10)
            : dataIso;
      return {
        obrigacao_id: t.obrigacaoId || t.obrigacao_id || null,
        categoria_financeira: t.categoriaFinanceira || t.categoria_financeira || null,
        valor: Number(t.valor || 0),
        valor_liquido: t.valorLiquido !== undefined ? Number(t.valorLiquido) : undefined,
        status: t.status || 'pendente',
        metodo_pagamento: t.metodoPagamento || t.metodo_pagamento || 'pix',
        data: dataIso,
        vencimento: vencIso,
        data_liquidacao: t.dataLiquidacao || t.data_liquidacao || null,
        conta_financeira_id: t.contaFinanceiraId || t.conta_financeira_id || null,
        descricao: t.descricao || 'Tratamento',
        categoria: t.categoria || 'Tratamentos',
        parcelas: Number(t.parcelas || 1),
        operadora_cartao: t.operadoraCartao || t.operadora_cartao || null,
        taxa_cartao_percentual: t.taxaCartaoPercentual ?? t.taxa_cartao_percentual ?? null,
        taxa_cartao_valor: t.taxaCartaoValor ?? t.taxa_cartao_valor ?? null,
        observacoes: t.observacoes || null,
      };
    });

    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('rpc_aprovar_orcamento_administrativo', {
        p_orcamento_id: params.orcamentoId,
        p_formas_pagamento: params.formasPagamento ?? null,
        p_condicao_escolhida: params.condicaoEscolhida ?? null,
        p_desconto: params.desconto !== undefined ? Number(params.desconto) : null,
        p_total: params.total !== undefined ? Number(params.total) : null,
        p_snapshot_aprovacao: params.snapshotAprovacao ?? null,
        p_lancar_financeiro: Boolean(params.lancarFinanceiro),
        p_transacoes: transacoesRpc as any,
        p_remover_obrigacoes_ids: params.removerObrigacoesIds || [],
      });

      if (rpcError) {
        const msg = rpcError.message || 'Erro ao aprovar orçamento no banco de dados.';
        const isPerm = rpcError.code === '42501' || /permiss|administrativ|sessão|autenticad/i.test(msg);
        return {
          ok: false,
          codigo: isPerm ? 'PERMISSION_DENIED' : rpcError.code || 'DB_ERROR',
          erro: msg,
        };
      }

      const parsed = rpcData as any;
      if (!parsed || parsed.ok !== true || String(parsed.status || '').toLowerCase() !== 'aprovado') {
        return {
          ok: false,
          codigo: 'UNCONFIRMED_STATUS',
          erro: 'O banco de dados não confirmou a aprovação do orçamento. Nenhuma alteração foi considerada concluída.',
        };
      }

      // Invalidação seletiva e imediata de todos os caches relacionados após confirmação real no PostgreSQL
      if (scopeId) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['orcamentos', scopeId] }),
          qc.invalidateQueries({ queryKey: ['tratamentos'] }),
          qc.invalidateQueries({ queryKey: ['transacoes'] }),
          qc.invalidateQueries({ queryKey: ['pacientes'] }),
        ]);
        broadcastTableChange('orcamentos', scopeId);
        broadcastTableChange('transacoes', scopeId);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('financeiro:transacoes-atualizadas', {
            detail: { orcamentoId: params.orcamentoId, tipo: 'aprovado' },
          })
        );
      }

      return { ok: true, data: parsed };
    } catch (err: any) {
      return {
        ok: false,
        codigo: 'NETWORK_ERROR',
        erro: err?.message || 'Falha de conexão durante a aprovação. Verifique sua internet e tente novamente.',
      };
    }
  };

  /**
   * Vincula contrato a um orçamento JÁ APROVADO via RPC segura (`rpc_vincular_contrato_orcamento`).
   */
  const vincularContratoOrcamento = async (
    orcamentoId: string,
    contratoId: string,
    contratoToken: string
  ): Promise<{ ok: boolean; erro?: string }> => {
    try {
      const { data, error } = await supabase.rpc('rpc_vincular_contrato_orcamento', {
        p_orcamento_id: orcamentoId,
        p_contrato_id: contratoId,
        p_contrato_token: contratoToken,
      });
      if (error || !(data as any)?.ok) {
        return {
          ok: false,
          erro: error?.message || 'Não foi possível vincular o contrato ao orçamento no banco de dados.',
        };
      }
      await load();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, erro: err?.message || 'Falha ao vincular contrato ao orçamento.' };
    }
  };

  const updateStatus = async (id: string, status: Orcamento['status']): Promise<{ ok: boolean; error?: string }> => {
    const sessCheck = await garantirSessaoAtiva();
    if (!sessCheck.ok) {
      toast.error(sessCheck.erro || 'Sessão expirada.');
      return { ok: false, error: sessCheck.erro };
    }

    const { data, error } = await supabase
      .from('orcamentos')
      .update({
        status,
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', id)
      .select('id, status')
      .maybeSingle();

    if (error || !data || data.status !== status) {
      const msg = error?.message || 'Não foi possível confirmar a alteração de status no banco de dados.';
      toast.error('Erro ao atualizar status do orçamento', { description: msg });
      return { ok: false, error: msg };
    }
    await registrarAuditoria({ acao: 'status', entidade: 'orcamento', entidadeId: id, descricao: status });

    if (status === 'aprovado') {
      try {
        const orcAlvo = orcamentos.find((o) => o.id === id);
        let pId = orcAlvo?.pacienteId || pacienteId;
        if (!pId) {
          const { data: orcDb } = await supabase
            .from('orcamentos')
            .select('paciente_id')
            .eq('id', id)
            .maybeSingle();
          pId = orcDb?.paciente_id;
        }
        if (pId) {
          await supabase
            .from('pacientes')
            .update({
              status: 'Em Tratamento',
              atualizado_em: new Date().toISOString(),
            })
            .eq('id', pId);
        }
      } catch (errPac) {
        console.error('Erro ao atualizar status do paciente para Em Tratamento:', errPac);
      }
    }

    await load();
    return { ok: true };
  };

  const deleteOrcamento = async (id: string): Promise<boolean> => {
    // 1. Verificação defensiva prévia: proíbe exclusão física de orçamentos aprovados ou com contrato
    const { data: checkRow } = await supabase
      .from('orcamentos')
      .select('status, contrato_id, assinatura_paciente')
      .eq('id', id)
      .maybeSingle();

    if (checkRow) {
      const snap = (checkRow.assinatura_paciente || {}) as any;
      const temContrato = Boolean(checkRow.contrato_id || snap.contratoId);
      if (checkRow.status === 'aprovado' || checkRow.status === 'formalizado' || temContrato) {
        toast.error('Exclusão física bloqueada por segurança jurídica', {
          description: 'Orçamentos aprovados ou com contrato formalizado devem ser cancelados/arquivados administrativamente, preservando a validade jurídica dos documentos.',
        });
        return false;
      }
    }

    // 2. Verifica se existem movimentações quitadas no Caixa
    const { data: transVinculadas } = await supabase
      .from('transacoes')
      .select('id, status, valor, descricao')
      .eq('orcamento_id', id);

    const temPagas = (transVinculadas || []).some((t: any) => {
      const s = String(t?.status || '').toLowerCase().trim();
      return s === 'pago' || s === 'quitado' || s === 'paga' || s === 'quitada' || s === 'concluido';
    });

    if (temPagas) {
      toast.error('Exclusão física bloqueada: existem recebimentos quitados no Caixa', {
        description: 'Orçamentos com recebimentos já confirmados devem ser cancelados/arquivados administrativamente para proteger o histórico financeiro.',
      });
      return false;
    }

    // 3. Tenta primeiro via RPC administrativa com governança e auditoria
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('rpc_excluir_orcamento_administrativo', {
        p_orcamento_id: id,
        p_motivo: 'Exclusão solicitada via painel de orçamentos',
      });
      if (!rpcErr && rpcRes?.ok) {
        await registrarAuditoria({ acao: 'removeu', entidade: 'orcamento', entidadeId: id });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('financeiro:transacoes-atualizadas', { detail: { orcamentoId: id, tipo: 'excluido' } })
          );
        }
        toast.success('Orçamento removido com sucesso');
        load();
        return true;
      }
      if (rpcRes && rpcRes.ok === false) {
        toast.error('Exclusão física bloqueada', {
          description: rpcRes.mensagem || 'Não é possível excluir este orçamento pois há registros vinculados.',
        });
        return false;
      }
    } catch (_) {}

    // Fallback: exclusão direta caso a RPC não esteja disponível
    if (transVinculadas && transVinculadas.length > 0) {
      await supabase.from('transacoes').delete().eq('orcamento_id', id).neq('status', 'pago');
    }

    // 3.1 Limpa procedimentos de tratamento vinculados (se houver)
    try {
      await supabase.from('tratamentos_procedimentos').delete().eq('orcamento_id', id);
    } catch (tpErr) {
      console.warn('[useOrcamentos] Aviso ao limpar tratamentos_procedimentos vinculados:', tpErr);
    }

    // 4. Executa delete exigindo confirmação de linhas afetadas no banco via .select('id')
    const { data, error } = await supabase.from('orcamentos').delete().eq('id', id).select('id');
    if (error) {
      toast.error('Erro ao remover orçamento: ' + error.message);
      return false;
    }

    if (!data || data.length === 0) {
      toast.error('O orçamento não pôde ser removido', {
        description: 'Operação não autorizada pela segurança do banco (RLS) ou registro inexistente.',
      });
      return false;
    }

    await registrarAuditoria({ acao: 'removeu', entidade: 'orcamento', entidadeId: id });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('financeiro:transacoes-atualizadas', { detail: { orcamentoId: id, tipo: 'excluido' } })
      );
    }
    toast.success('Orçamento removido com sucesso');
    load();
    return true;
  };

  return {
    orcamentos,
    loading,
    saveOrcamento,
    updateStatus,
    aprovarOrcamentoAtomico,
    vincularContratoOrcamento,
    deleteOrcamento,
    reload: load,
  };
};
