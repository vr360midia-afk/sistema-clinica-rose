import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import {
  AjusteSaldoContaV4,
  CartaoCreditoConfigV4,
  ConciliacaoBancariaV4,
  ContaFinanceiraV4,
  ContaPadraoMeioPagamentoV4,
  ExtratoImportadoV4,
  FaturaCartaoV4,
  IndicadoresPainelContasV4,
  ModalidadeCartaoV4,
  ModoPreenchimentoMeioV4,
  ModoRepasseCartaoV4,
  OperadoraTaxaConfigV4,
  RecebivelCartaoV4,
  ReferenciaSaldoInicialV4,
  ResumoContaFinanceiraV4,
  TipoContaFinanceiraV4,
  TransferenciaContaV4,
} from '@/types/contasFinanceirasV4';
import {
  calcularCompetenciaFaturaCartao,
  calcularCronogramaRecebiveisCartao,
  calcularIndicadoresPainelV4,
  calcularResumoContaV4,
  reaisParaCentavos,
  resolverContaPadraoParaMeio,
} from '@/utils/contasFinanceirasEngine';
import { LinhaExtratoParseada } from '@/utils/extratoParser';

const EVENT_V4_UPDATED = 'sistema_clinica_contas_v4_updated';

function mapContaFromDb(r: any): ContaFinanceiraV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    userId: r.user_id,
    nome: r.nome,
    instituicao: r.instituicao || '',
    tipo: r.tipo as TipoContaFinanceiraV4,
    tipoPersonalizado: r.tipo_personalizado || null,
    codigoLegado: r.codigo_legado || null,
    cor: r.cor || '#2563EB',
    icone: r.icone || 'building-2',
    saldoInicialCentavos: Number(r.saldo_inicial_centavos || 0),
    dataSaldoInicial: r.data_saldo_inicial,
    referenciaSaldoInicial: (r.referencia_saldo_inicial || 'abertura_dia') as ReferenciaSaldoInicialV4,
    marcoZeroConfirmado: Boolean(r.marco_zero_confirmado),
    marcoZeroConfirmadoEm: r.marco_zero_confirmado_em || null,
    ultimoSaldoConciliadoCentavos:
      r.ultimo_saldo_conciliado_centavos !== null && r.ultimo_saldo_conciliado_centavos !== undefined
        ? Number(r.ultimo_saldo_conciliado_centavos)
        : null,
    dataUltimaConciliacao: r.data_ultima_conciliacao || null,
    contaDestinoPadraoId: r.conta_destino_padrao_id || null,
    ativa: r.ativa !== false,
    arquivadaEm: r.arquivada_em || null,
    observacoes: r.observacoes || null,
    chavePix: r.chave_pix || null,
    tipoChavePix: r.tipo_chave_pix || null,
    agencia: r.agencia || null,
    numeroConta: r.numero_conta || null,
    titular: r.titular || null,
    criadoEm: r.criado_em,
    atualizadoEm: r.atualizado_em,
  };
}

function mapPadraoFromDb(r: any): ContaPadraoMeioPagamentoV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    meioPagamento: r.meio_pagamento,
    nomeExibicao: r.nome_exibicao,
    modoPreenchimento: (r.modo_preenchimento || 'automatico') as ModoPreenchimentoMeioV4,
    contaRecebimentoId: r.conta_recebimento_id || null,
    contaOperadoraId: r.conta_operadora_id || null,
    contaDestinoRepasseId: r.conta_destino_repasse_id || null,
    tratamentoNaoMonetario: Boolean(r.tratamento_nao_monetario),
    atualizadoEm: r.atualizado_em,
  };
}

function mapTaxaFromDb(r: any): OperadoraTaxaConfigV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    contaOperadoraId: r.conta_operadora_id,
    modalidade: r.modalidade as ModalidadeCartaoV4,
    parcelas: Number(r.parcelas || 1),
    taxaOperadoraBps: Number(r.taxa_operadora_bps || 0),
    taxaAntecipacaoBps: Number(r.taxa_antecipacao_bps || 0),
    prazoRepasseDias: Number(r.prazo_repasse_dias || 1),
    modoRepasse: (r.modo_repasse || 'programado') as ModoRepasseCartaoV4,
  };
}

function mapRecebivelFromDb(r: any): RecebivelCartaoV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    transacaoId: r.transacao_id || null,
    orcamentoId: r.orcamento_id || null,
    contaOperadoraId: r.conta_operadora_id,
    contaDestinoId: r.conta_destino_id || null,
    modalidade: r.modalidade as ModalidadeCartaoV4,
    modoRepasse: r.modo_repasse as ModoRepasseCartaoV4,
    numeroParcela: Number(r.numero_parcela || 1),
    totalParcelas: Number(r.total_parcelas || 1),
    valorBrutoCentavos: Number(r.valor_bruto_centavos || 0),
    taxaOperadoraCentavos: Number(r.taxa_operadora_centavos || 0),
    taxaAntecipacaoCentavos: Number(r.taxa_antecipacao_centavos || 0),
    valorLiquidoPrevistoCentavos: Number(r.valor_liquido_previsto_centavos || 0),
    dataVenda: r.data_venda,
    dataPrevistaRepasse: r.data_prevista_repasse,
    dataEfetivaRepasse: r.data_efetiva_repasse || null,
    valorEfetivamenteRecebidoCentavos:
      r.valor_efetivamente_recebido_centavos !== null && r.valor_efetivamente_recebido_centavos !== undefined
        ? Number(r.valor_efetivamente_recebido_centavos)
        : null,
    diferencaConciliacaoCentavos: Number(r.diferenca_conciliacao_centavos || 0),
    status: r.status,
    transacaoLiquidacaoId: r.transacao_liquidacao_id || null,
    descricao: r.descricao || null,
    idempotencyKey: r.idempotency_key || null,
  };
}

function mapCartaoConfigFromDb(r: any): CartaoCreditoConfigV4 {
  return {
    contaCartaoId: r.conta_cartao_id,
    clinicaId: r.clinica_id,
    limiteTotalCentavos: Number(r.limite_total_centavos || 0),
    diaFechamento: Number(r.dia_fechamento || 5),
    diaVencimento: Number(r.dia_vencimento || 12),
    contaPagamentoPadraoId: r.conta_pagamento_padrao_id || null,
    bandeira: r.bandeira || null,
    ultimos4Digitos: r.ultimos_4_digitos || null,
  };
}

function mapFaturaFromDb(r: any): FaturaCartaoV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    contaCartaoId: r.conta_cartao_id,
    competencia: r.competencia,
    dataFechamento: r.data_fechamento,
    dataVencimento: r.data_vencimento,
    valorTotalCentavos: Number(r.valor_total_centavos || 0),
    valorPagoCentavos: Number(r.valor_pago_centavos || 0),
    status: r.status,
    contaPagamentoId: r.conta_pagamento_id || null,
    dataPagamento: r.data_pagamento || null,
    transacaoPagamentoId: r.transacao_pagamento_id || null,
  };
}

function mapTransferenciaFromDb(r: any): TransferenciaContaV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    contaOrigemId: r.conta_origem_id,
    contaDestinoId: r.conta_destino_id,
    valorCentavos: Number(r.valor_centavos || 0),
    dataTransferencia: r.data_transferencia,
    descricao: r.descricao || '',
    transacaoSaidaId: r.transacao_saida_id || null,
    transacaoEntradaId: r.transacao_entrada_id || null,
    idempotencyKey: r.idempotency_key || null,
    status: r.status,
    criadoPor: r.criado_por,
    criadoEm: r.criado_em,
  };
}

function mapExtratoFromDb(r: any): ExtratoImportadoV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    contaFinanceiraId: r.conta_financeira_id,
    origemFormato: r.origem_formato,
    arquivoNome: r.arquivo_nome || null,
    fitidOuHash: r.fitid_ou_hash,
    dataMovimento: r.data_movimento,
    valorCentavos: Number(r.valor_centavos || 0),
    tipoSinal: r.tipo_sinal,
    descricaoBanco: r.descricao_banco,
    categoriaSugerida: r.categoria_sugerida || null,
    statusMatch: r.status_match,
    conciliacaoId: r.conciliacao_id || null,
  };
}

function mapConciliacaoFromDb(r: any): ConciliacaoBancariaV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    contaFinanceiraId: r.conta_financeira_id,
    dataReferencia: r.data_referencia,
    saldoRealInformadoCentavos: Number(r.saldo_real_informado_centavos || 0),
    saldoCalculadoSistemaCentavos: Number(r.saldo_calculado_sistema_centavos || 0),
    diferencaCentavos: Number(r.diferenca_centavos || 0),
    status: r.status,
    observacoes: r.observacoes || null,
    conciliadoPor: r.conciliado_por,
    conciliadoEm: r.conciliado_em,
  };
}

function mapAjusteFromDb(r: any): AjusteSaldoContaV4 {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    contaFinanceiraId: r.conta_financeira_id,
    conciliacaoId: r.conciliacao_id || null,
    valorAjusteCentavos: Number(r.valor_ajuste_centavos || 0),
    dataAjuste: r.data_ajuste,
    motivo: r.motivo,
    transacaoAjusteId: r.transacao_ajuste_id || null,
    usuarioId: r.usuario_id,
    usuarioEmail: r.usuario_email || null,
    criadoEm: r.criado_em,
  };
}

export const useContasFinanceirasV4 = (transacoes: any[] = []) => {
  const { user, clinicaId } = useAuth();
  const queryClient = useQueryClient();
  const queryKeyV4 = useMemo(() => ['contas_financeiras_v4', clinicaId || user?.id || 'anon'], [clinicaId, user?.id]);

  const {
    data: bundleV4,
    isLoading: loading,
    refetch,
  } = useQuery({
    queryKey: queryKeyV4,
    enabled: Boolean(user?.id),
    staleTime: 5 * 60 * 1000, // 5 min cache compartilhado entre todas as telas/modais (otimização de egress V3.0.2)
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const sb = supabase as any;
      const [
        resContas,
        resPadroes,
        resTaxas,
        resRec,
        resCartCfg,
        resFat,
        resTransf,
        resExt,
        resConc,
        resAj,
      ] = await Promise.all([
        sb.from('contas_financeiras').select('*').order('ativa', { ascending: false }).order('nome'),
        sb.from('contas_padrao_meio_pagamento').select('*').order('meio_pagamento'),
        sb.from('operadora_taxas_config').select('*').order('modalidade').order('parcelas'),
        sb.from('recebiveis_cartao').select('*').order('data_prevista_repasse', { ascending: true }),
        sb.from('cartoes_credito_config').select('*'),
        sb.from('faturas_cartao').select('*').order('competencia', { ascending: false }),
        sb.from('transferencias_contas').select('*').order('data_transferencia', { ascending: false }).limit(100),
        sb.from('extratos_importados').select('*').order('data_movimento', { ascending: false }).limit(500),
        sb.from('conciliacoes_bancarias').select('*').order('data_referencia', { ascending: false }).limit(100),
        sb.from('ajustes_saldo_conta').select('*').order('criado_em', { ascending: false }).limit(100),
      ]);

      if (resContas.error) {
        if (String(resContas.error.code) === '42P01' || String(resContas.error.message || '').includes('does not exist')) {
          return {
            tabelaDisponivel: false,
            contas: [] as ContaFinanceiraV4[],
            padroesMeio: [] as ContaPadraoMeioPagamentoV4[],
            taxasOperadoras: [] as OperadoraTaxaConfigV4[],
            recebiveis: [] as RecebivelCartaoV4[],
            cartoesConfig: [] as CartaoCreditoConfigV4[],
            faturas: [] as FaturaCartaoV4[],
            transferencias: [] as TransferenciaContaV4[],
            extratosImportados: [] as ExtratoImportadoV4[],
            conciliacoes: [] as ConciliacaoBancariaV4[],
            ajustesSaldo: [] as AjusteSaldoContaV4[],
          };
        }
        throw resContas.error;
      }

      return {
        tabelaDisponivel: true,
        contas: (resContas.data || []).map(mapContaFromDb) as ContaFinanceiraV4[],
        padroesMeio: (resPadroes.data || []).map(mapPadraoFromDb) as ContaPadraoMeioPagamentoV4[],
        taxasOperadoras: (resTaxas.data || []).map(mapTaxaFromDb) as OperadoraTaxaConfigV4[],
        recebiveis: (resRec.data || []).map(mapRecebivelFromDb) as RecebivelCartaoV4[],
        cartoesConfig: (resCartCfg.data || []).map(mapCartaoConfigFromDb) as CartaoCreditoConfigV4[],
        faturas: (resFat.data || []).map(mapFaturaFromDb) as FaturaCartaoV4[],
        transferencias: (resTransf.data || []).map(mapTransferenciaFromDb) as TransferenciaContaV4[],
        extratosImportados: (resExt.data || []).map(mapExtratoFromDb) as ExtratoImportadoV4[],
        conciliacoes: (resConc.data || []).map(mapConciliacaoFromDb) as ConciliacaoBancariaV4[],
        ajustesSaldo: (resAj.data || []).map(mapAjusteFromDb) as AjusteSaldoContaV4[],
      };
    },
  });

  const tabelaDisponivel = bundleV4?.tabelaDisponivel ?? true;
  const contas = bundleV4?.contas ?? [];
  const padroesMeio = bundleV4?.padroesMeio ?? [];
  const taxasOperadoras = bundleV4?.taxasOperadoras ?? [];
  const recebiveis = bundleV4?.recebiveis ?? [];
  const cartoesConfig = bundleV4?.cartoesConfig ?? [];
  const faturas = bundleV4?.faturas ?? [];
  const transferencias = bundleV4?.transferencias ?? [];
  const extratosImportados = bundleV4?.extratosImportados ?? [];
  const conciliacoes = bundleV4?.conciliacoes ?? [];
  const ajustesSaldo = bundleV4?.ajustesSaldo ?? [];

  const emitUpdate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['contas_financeiras_v4'] });
    window.dispatchEvent(new CustomEvent(EVENT_V4_UPDATED));
  }, [queryClient]);

  const recarregar = useCallback(async () => {
    if (!user?.id) return;
    await refetch();
  }, [user?.id, refetch]);

  const contasAtivas = useMemo(() => contas.filter((c) => c.ativa), [contas]);
  const contasArquivadas = useMemo(() => contas.filter((c) => !c.ativa), [contas]);

  const resumosContas: ResumoContaFinanceiraV4[] = useMemo(() => {
    const competenciaAtual = new Date().toISOString().slice(0, 7);
    return contas.map((conta) =>
      calcularResumoContaV4({
        conta,
        transacoes,
        contas,
        recebiveis,
        faturas,
        cartaoConfig: cartoesConfig.find((cc) => cc.contaCartaoId === conta.id) || null,
        padroesMeio,
        competenciaAtual,
      })
    );
  }, [contas, transacoes, recebiveis, faturas, cartoesConfig, padroesMeio]);

  const indicadores: IndicadoresPainelContasV4 = useMemo(() => {
    return calcularIndicadoresPainelV4({
      resumos: resumosContas,
      transacoes,
      contas,
      recebiveis,
      faturas,
    });
  }, [resumosContas, transacoes, contas, recebiveis, faturas]);

  const obterResolucaoPadraoParaMeio = useCallback(
    (meioPagamento: string) => resolverContaPadraoParaMeio(meioPagamento, padroesMeio, contas),
    [padroesMeio, contas]
  );

  // ========================================================================
  // CRUD CONTAS FINANCEIRAS + MARCO ZERO + ARQUIVAMENTO
  // ========================================================================
  const criarConta = useCallback(
    async (dados: {
      nome: string;
      instituicao: string;
      tipo: TipoContaFinanceiraV4;
      tipoPersonalizado?: string;
      codigoLegado?: string;
      cor: string;
      icone?: string;
      saldoInicialCentavos: number;
      dataSaldoInicial: string;
      referenciaSaldoInicial: ReferenciaSaldoInicialV4;
      marcoZeroConfirmado?: boolean;
      contaDestinoPadraoId?: string | null;
      observacoes?: string;
      chavePix?: string;
      tipoChavePix?: string;
      agencia?: string;
      numeroConta?: string;
      titular?: string;
      cartaoConfig?: {
        limiteTotalCentavos: number;
        diaFechamento: number;
        diaVencimento: number;
        contaPagamentoPadraoId?: string | null;
        bandeira?: string;
        ultimos4Digitos?: string;
      };
    }) => {
      const sb = supabase as any;
      const { data, error } = await sb
        .from('contas_financeiras')
        .insert({
          nome: dados.nome.trim(),
          instituicao: (dados.instituicao || dados.nome).trim(),
          tipo: dados.tipo,
          tipo_personalizado: dados.tipoPersonalizado?.trim() || null,
          codigo_legado: dados.codigoLegado?.trim() || null,
          cor: dados.cor || '#2563EB',
          icone: dados.icone || 'building-2',
          saldo_inicial_centavos: Math.trunc(dados.saldoInicialCentavos || 0),
          data_saldo_inicial: dados.dataSaldoInicial,
          referencia_saldo_inicial: dados.referenciaSaldoInicial || 'abertura_dia',
          marco_zero_confirmado: Boolean(dados.marcoZeroConfirmado),
          marco_zero_confirmado_em: dados.marcoZeroConfirmado ? new Date().toISOString() : null,
          conta_destino_padrao_id: dados.contaDestinoPadraoId || null,
          observacoes: dados.observacoes?.trim() || null,
          chave_pix: dados.chavePix?.trim() || null,
          tipo_chave_pix: dados.tipoChavePix || null,
          agencia: dados.agencia?.trim() || null,
          numero_conta: dados.numeroConta?.trim() || null,
          titular: dados.titular?.trim() || null,
          ativa: true,
        })
        .select('*')
        .single();

      if (error) {
        toast.error(`Erro ao criar conta: ${error.message}`);
        return null;
      }

      if (dados.tipo === 'cartao_credito_empresarial' && dados.cartaoConfig && data?.id) {
        const { error: ccErr } = await sb.from('cartoes_credito_config').upsert({
          conta_cartao_id: data.id,
          limite_total_centavos: Math.trunc(dados.cartaoConfig.limiteTotalCentavos || 0),
          dia_fechamento: dados.cartaoConfig.diaFechamento || 5,
          dia_vencimento: dados.cartaoConfig.diaVencimento || 12,
          conta_pagamento_padrao_id: dados.cartaoConfig.contaPagamentoPadraoId || null,
          bandeira: dados.cartaoConfig.bandeira?.trim() || null,
          ultimos_4_digitos: dados.cartaoConfig.ultimos4Digitos?.trim() || null,
        });
        if (ccErr) {
          toast.warning(`Conta criada, mas houve erro ao salvar limite do cartão: ${ccErr.message}`);
        }
      }

      toast.success(`Conta "${dados.nome}" cadastrada!`);
      emitUpdate();
      return mapContaFromDb(data);
    },
    []
  );

  const atualizarConta = useCallback(
    async (
      id: string,
      updates: Partial<{
        nome: string;
        instituicao: string;
        tipo: TipoContaFinanceiraV4;
        tipoPersonalizado: string | null;
        cor: string;
        icone: string;
        saldoInicialCentavos: number;
        dataSaldoInicial: string;
        referenciaSaldoInicial: ReferenciaSaldoInicialV4;
        marcoZeroConfirmado: boolean;
        contaDestinoPadraoId: string | null;
        observacoes: string | null;
        chavePix: string | null;
        tipoChavePix: string | null;
        agencia: string | null;
        numeroConta: string | null;
        titular: string | null;
        cartaoConfig?: {
          limiteTotalCentavos: number;
          diaFechamento: number;
          diaVencimento: number;
          contaPagamentoPadraoId?: string | null;
          bandeira?: string;
          ultimos4Digitos?: string;
        };
      }>
    ) => {
      const sb = supabase as any;
      const payload: Record<string, any> = { atualizado_em: new Date().toISOString() };
      if (updates.nome !== undefined) payload.nome = updates.nome.trim();
      if (updates.instituicao !== undefined) payload.instituicao = updates.instituicao.trim();
      if (updates.tipo !== undefined) payload.tipo = updates.tipo;
      if (updates.tipoPersonalizado !== undefined) payload.tipo_personalizado = updates.tipoPersonalizado;
      if (updates.cor !== undefined) payload.cor = updates.cor;
      if (updates.icone !== undefined) payload.icone = updates.icone;
      if (updates.saldoInicialCentavos !== undefined)
        payload.saldo_inicial_centavos = Math.trunc(updates.saldoInicialCentavos);
      if (updates.dataSaldoInicial !== undefined) payload.data_saldo_inicial = updates.dataSaldoInicial;
      if (updates.referenciaSaldoInicial !== undefined)
        payload.referencia_saldo_inicial = updates.referenciaSaldoInicial;
      if (updates.marcoZeroConfirmado !== undefined) {
        payload.marco_zero_confirmado = updates.marcoZeroConfirmado;
        if (updates.marcoZeroConfirmado) payload.marco_zero_confirmado_em = new Date().toISOString();
      }
      if (updates.contaDestinoPadraoId !== undefined)
        payload.conta_destino_padrao_id = updates.contaDestinoPadraoId;
      if (updates.observacoes !== undefined) payload.observacoes = updates.observacoes;
      if (updates.chavePix !== undefined) payload.chave_pix = updates.chavePix;
      if (updates.tipoChavePix !== undefined) payload.tipo_chave_pix = updates.tipoChavePix;
      if (updates.agencia !== undefined) payload.agencia = updates.agencia;
      if (updates.numeroConta !== undefined) payload.numero_conta = updates.numeroConta;
      if (updates.titular !== undefined) payload.titular = updates.titular;

      const { error } = await sb.from('contas_financeiras').update(payload).eq('id', id);
      if (error) {
        toast.error(`Erro ao atualizar conta: ${error.message}`);
        return false;
      }

      if (updates.cartaoConfig) {
        await sb.from('cartoes_credito_config').upsert({
          conta_cartao_id: id,
          limite_total_centavos: Math.trunc(updates.cartaoConfig.limiteTotalCentavos || 0),
          dia_fechamento: updates.cartaoConfig.diaFechamento || 5,
          dia_vencimento: updates.cartaoConfig.diaVencimento || 12,
          conta_pagamento_padrao_id: updates.cartaoConfig.contaPagamentoPadraoId || null,
          bandeira: updates.cartaoConfig.bandeira?.trim() || null,
          ultimos_4_digitos: updates.cartaoConfig.ultimos4Digitos?.trim() || null,
          atualizado_em: new Date().toISOString(),
        });
      }

      toast.success('Conta atualizada com sucesso!');
      emitUpdate();
      return true;
    },
    []
  );

  const arquivarConta = useCallback(async (id: string, arquivar = true) => {
    const sb = supabase as any;
    const { error } = await sb
      .from('contas_financeiras')
      .update({
        ativa: !arquivar,
        arquivada_em: arquivar ? new Date().toISOString() : null,
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) {
      toast.error(`Erro ao ${arquivar ? 'arquivar' : 'reativar'} conta: ${error.message}`);
      return false;
    }
    toast.success(
      arquivar
        ? 'Conta arquivada! Todo o histórico financeiro foi preservado.'
        : 'Conta reativada com sucesso!'
    );
    emitUpdate();
    return true;
  }, []);

  // ========================================================================
  // CENTRAL DE CONTAS PADRÃO POR MEIO DE PAGAMENTO
  // ========================================================================
  const salvarPadraoMeioPagamento = useCallback(
    async (dados: {
      meioPagamento: string;
      nomeExibicao: string;
      modoPreenchimento: ModoPreenchimentoMeioV4;
      contaRecebimentoId?: string | null;
      contaOperadoraId?: string | null;
      contaDestinoRepasseId?: string | null;
      tratamentoNaoMonetario?: boolean;
    }) => {
      const sb = supabase as any;
      const { error } = await sb.from('contas_padrao_meio_pagamento').upsert(
        {
          meio_pagamento: dados.meioPagamento.toLowerCase().trim(),
          nome_exibicao: dados.nomeExibicao.trim(),
          modo_preenchimento: dados.modoPreenchimento,
          conta_recebimento_id: dados.tratamentoNaoMonetario ? null : dados.contaRecebimentoId || null,
          conta_operadora_id: dados.tratamentoNaoMonetario ? null : dados.contaOperadoraId || null,
          conta_destino_repasse_id: dados.tratamentoNaoMonetario ? null : dados.contaDestinoRepasseId || null,
          tratamento_nao_monetario: Boolean(dados.tratamentoNaoMonetario),
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: 'clinica_id,meio_pagamento' }
      );

      if (error) {
        toast.error(`Erro ao salvar configuração do meio: ${error.message}`);
        return false;
      }
      toast.success(`Configuração de "${dados.nomeExibicao}" salva! Afeta apenas novos lançamentos.`);
      emitUpdate();
      return true;
    },
    []
  );

  // ========================================================================
  // OPERADORAS DE CARTÃO: TAXAS (ATÉ 24x) E RECEBÍVEIS
  // ========================================================================
  const salvarTaxaOperadora = useCallback(
    async (dados: {
      contaOperadoraId: string;
      modalidade: ModalidadeCartaoV4;
      parcelas: number;
      taxaOperadoraBps: number;
      taxaAntecipacaoBps: number;
      prazoRepasseDias: number;
      modoRepasse: ModoRepasseCartaoV4;
    }) => {
      const sb = supabase as any;
      const { error } = await sb.from('operadora_taxas_config').upsert(
        {
          conta_operadora_id: dados.contaOperadoraId,
          modalidade: dados.modalidade,
          parcelas: Math.max(1, Math.min(24, Math.trunc(dados.parcelas))),
          taxa_operadora_bps: Math.max(0, Math.trunc(dados.taxaOperadoraBps)),
          taxa_antecipacao_bps: Math.max(0, Math.trunc(dados.taxaAntecipacaoBps)),
          prazo_repasse_dias: Math.max(0, Math.trunc(dados.prazoRepasseDias)),
          modo_repasse: dados.modoRepasse,
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: 'conta_operadora_id,modalidade,parcelas' }
      );

      if (error) {
        toast.error(`Erro ao salvar taxa da operadora: ${error.message}`);
        return false;
      }
      toast.success('Taxa de operadora atualizada!');
      emitUpdate();
      return true;
    },
    []
  );

  const criarRecebiveisVendaCartao = useCallback(
    async (params: {
      contaOperadoraId: string;
      contaDestinoId?: string | null;
      modalidade: ModalidadeCartaoV4;
      parcelas: number;
      modoRepasse: ModoRepasseCartaoV4;
      valorBrutoCentavos: number;
      taxaOperadoraBps: number;
      taxaAntecipacaoBps?: number;
      dataVenda: string;
      prazoRepasseDias?: number;
      descricao?: string;
      transacaoId?: string | null;
      orcamentoId?: string | null;
    }) => {
      const cronograma = calcularCronogramaRecebiveisCartao(params);
      const sb = supabase as any;
      const rows = cronograma.map((p) => ({
        conta_operadora_id: params.contaOperadoraId,
        conta_destino_id: params.contaDestinoId || null,
        modalidade: params.modalidade,
        modo_repasse: params.modoRepasse,
        numero_parcela: p.numeroParcela,
        total_parcelas: p.totalParcelas,
        valor_bruto_centavos: p.valorBrutoCentavos,
        taxa_operadora_centavos: p.taxaOperadoraCentavos,
        taxa_antecipacao_centavos: p.taxaAntecipacaoCentavos,
        valor_liquido_previsto_centavos: p.valorLiquidoPrevistoCentavos,
        data_venda: params.dataVenda,
        data_prevista_repasse: p.dataPrevistaRepasse,
        status: params.modoRepasse === 'antecipado' ? 'antecipado' : 'programado',
        descricao: params.descricao || null,
        transacao_id: params.transacaoId || null,
        orcamento_id: params.orcamentoId || null,
        idempotency_key: `rec_${params.contaOperadoraId}_${params.dataVenda}_${params.valorBrutoCentavos}_${p.numeroParcela}_${p.totalParcelas}_${Date.now()}`,
      }));

      const { error } = await sb.from('recebiveis_cartao').insert(rows);
      if (error) {
        toast.error(`Erro ao registrar recebíveis de cartão: ${error.message}`);
        return false;
      }
      toast.success(
        `${rows.length} recebível(is) de cartão registrado(s) — aguardando liquidação na conta de destino.`
      );
      emitUpdate();
      return true;
    },
    []
  );

  const liquidarRecebivelCartao = useCallback(
    async (params: {
      recebivelId: string;
      contaDestinoId: string;
      valorRecebidoCentavos: number;
      dataEfetiva: string;
      taxaAntecipacaoCentavos?: number;
    }) => {
      const sb = supabase as any;
      const { data, error } = await sb.rpc('rpc_liquidar_recebivel_cartao', {
        p_recebivel_id: params.recebivelId,
        p_conta_destino_id: params.contaDestinoId,
        p_valor_recebido_centavos: Math.trunc(params.valorRecebidoCentavos),
        p_data_efetiva: params.dataEfetiva,
        p_taxa_antecipacao_centavos: Math.trunc(params.taxaAntecipacaoCentavos || 0),
      });
      if (error) {
        toast.error(`Erro ao liquidar recebível: ${error.message}`);
        return null;
      }
      toast.success('Repasse liquidado e creditado na conta de destino!');
      emitUpdate();
      return data;
    },
    []
  );

  // ========================================================================
  // CARTÃO DE CRÉDITO EMPRESARIAL: COMPRAS PARCELADAS & PAGAMENTO DE FATURA
  // ========================================================================
  const registrarCompraCartaoEmpresarial = useCallback(
    async (params: {
      contaCartaoId: string;
      descricao: string;
      categoria: string;
      valorTotalCentavos: number;
      parcelas: number;
      dataCompra: string; // YYYY-MM-DD
    }) => {
      const cfg = cartoesConfig.find((c) => c.contaCartaoId === params.contaCartaoId);
      const contaCartao = contas.find((c) => c.id === params.contaCartaoId);
      if (!contaCartao) {
        toast.error('Cartão empresarial não encontrado.');
        return false;
      }

      const diaFech = cfg?.diaFechamento || 5;
      const diaVenc = cfg?.diaVencimento || 12;
      const nParcelas = Math.max(1, Math.min(24, Math.trunc(params.parcelas || 1)));
      const baseCent = Math.floor(params.valorTotalCentavos / nParcelas);
      const restoCent = params.valorTotalCentavos - baseCent * nParcelas;

      const sb = supabase as any;

      for (let i = 0; i < nParcelas; i += 1) {
        const valorParcCent = baseCent + (i < restoCent ? 1 : 0);
        const { competencia, dataFechamento, dataVencimento } = calcularCompetenciaFaturaCartao(
          params.dataCompra,
          diaFech,
          diaVenc,
          i
        );

        // Busca ou cria fatura da competência
        const { data: fatExist } = await sb
          .from('faturas_cartao')
          .select('*')
          .eq('conta_cartao_id', params.contaCartaoId)
          .eq('competencia', competencia)
          .maybeSingle();

        let faturaId = fatExist?.id;
        if (!faturaId) {
          const { data: novaFat, error: fatErr } = await sb
            .from('faturas_cartao')
            .insert({
              conta_cartao_id: params.contaCartaoId,
              competencia,
              data_fechamento: dataFechamento,
              data_vencimento: dataVencimento,
              valor_total_centavos: valorParcCent,
              valor_pago_centavos: 0,
              status: 'aberta',
              conta_pagamento_id: cfg?.contaPagamentoPadraoId || null,
            })
            .select('*')
            .single();
          if (fatErr) {
            toast.error(`Erro ao criar fatura ${competencia}: ${fatErr.message}`);
            return false;
          }
          faturaId = novaFat.id;
        } else {
          await sb
            .from('faturas_cartao')
            .update({
              valor_total_centavos: Number(fatExist.valor_total_centavos || 0) + valorParcCent,
              atualizado_em: new Date().toISOString(),
            })
            .eq('id', faturaId);
        }

        // Registra a despesa na competência (vinculada ao cartão e à fatura; não tira saldo do banco)
        const valorReais = Number((valorParcCent / 100).toFixed(2));
        await sb.from('transacoes').insert({
          user_id: clinicaId || user?.id,
          tipo: 'despesa',
          status: 'pago',
          valor: valorReais,
          valor_liquido: valorReais,
          metodo_pagamento: 'cartao',
          data: params.dataCompra,
          vencimento: dataVencimento,
          parcelas: nParcelas,
          valor_parcela: valorReais,
          descricao:
            nParcelas > 1
              ? `${params.descricao} (${i + 1}/${nParcelas})`
              : params.descricao,
          categoria: params.categoria || 'Despesas Cartão Empresarial',
          observacoes: `[conta:${contaCartao.codigoLegado || contaCartao.id}|${contaCartao.nome}] [fatura_comp:${competencia}]`,
          conta_financeira_id: contaCartao.id,
          fatura_cartao_id: faturaId,
          natureza_movimento: 'operacional',
        });
      }

      toast.success(
        nParcelas > 1
          ? `Compra parcelada em ${nParcelas}x lançada nas faturas do cartão!`
          : 'Compra registrada na fatura do cartão!'
      );
      emitUpdate();
      return true;
    },
    [cartoesConfig, contas, clinicaId, user?.id]
  );

  const pagarFaturaCartao = useCallback(
    async (params: {
      faturaId: string;
      contaPagamentoId: string;
      valorPagoCentavos: number;
      dataPagamento: string;
    }) => {
      const sb = supabase as any;
      const { data, error } = await sb.rpc('rpc_pagar_fatura_cartao', {
        p_fatura_id: params.faturaId,
        p_conta_pagamento_id: params.contaPagamentoId,
        p_valor_pago_centavos: Math.trunc(params.valorPagoCentavos),
        p_data_pagamento: params.dataPagamento,
        p_idempotency_key: `fat_${params.faturaId}_${params.valorPagoCentavos}_${params.dataPagamento}`,
      });
      if (error) {
        toast.error(`Erro ao pagar fatura: ${error.message}`);
        return null;
      }
      toast.success('Pagamento de fatura registrado (sem duplicar despesas no DRE)!');
      emitUpdate();
      return data;
    },
    []
  );

  // ========================================================================
  // TRANSFERÊNCIA INTERNA ATÔMICA ENTRE CONTAS
  // ========================================================================
  const executarTransferenciaInterna = useCallback(
    async (params: {
      contaOrigemId: string;
      contaDestinoId: string;
      valorCentavos: number;
      dataTransferencia: string;
      descricao: string;
      idempotencyKey?: string;
    }) => {
      const sb = supabase as any;
      const key =
        params.idempotencyKey ||
        `trf_${params.contaOrigemId}_${params.contaDestinoId}_${params.valorCentavos}_${Date.now()}`;
      const { data, error } = await sb.rpc('rpc_executar_transferencia_contas', {
        p_conta_origem_id: params.contaOrigemId,
        p_conta_destino_id: params.contaDestinoId,
        p_valor_centavos: Math.trunc(params.valorCentavos),
        p_data_transferencia: params.dataTransferencia,
        p_descricao: params.descricao,
        p_idempotency_key: key,
      });
      if (error) {
        toast.error(`Erro na transferência: ${error.message}`);
        return null;
      }
      toast.success('Transferência interna concluída com rastreabilidade (sem impactar receitas/despesas)!');
      emitUpdate();
      return data;
    },
    []
  );

  const estornarTransferenciaInterna = useCallback(
    async (transferenciaId: string, motivo = 'Estorno de transferência interna') => {
      const sb = supabase as any;
      const { data, error } = await sb.rpc('rpc_estornar_transferencia_contas', {
        p_transferencia_id: transferenciaId,
        p_motivo: motivo,
      });
      if (error) {
        toast.error(`Erro ao estornar transferência: ${error.message}`);
        return null;
      }
      toast.success(
        data?.idempotente
          ? 'Esta transferência já havia sido estornada anteriormente.'
          : 'Transferência estornada atomicamente! Saldos de origem e destino revertidos.'
      );
      emitUpdate();
      return data;
    },
    [emitUpdate]
  );

  // ========================================================================
  // CONCILIAÇÃO BANCÁRIA: IMPORTAÇÃO OFX/CSV, MATCH E AJUSTE AUDITADO
  // ========================================================================
  const importarExtratoConta = useCallback(
    async (
      contaFinanceiraId: string,
      formato: 'ofx' | 'csv',
      arquivoNome: string,
      linhas: LinhaExtratoParseada[]
    ) => {
      if (!linhas.length) {
        toast.warning('Nenhuma movimentação válida encontrada no arquivo.');
        return 0;
      }
      const sb = supabase as any;
      const rows = linhas.map((l) => ({
        conta_financeira_id: contaFinanceiraId,
        origem_formato: formato,
        arquivo_nome: arquivoNome,
        fitid_ou_hash: l.fitidOuHash,
        data_movimento: l.dataMovimento,
        valor_centavos: l.valorCentavos,
        tipo_sinal: l.tipoSinal,
        descricao_banco: l.descricaoBanco,
        categoria_sugerida: l.categoriaSugerida,
        status_match: 'pendente',
      }));

      const { data, error } = await sb
        .from('extratos_importados')
        .upsert(rows, { onConflict: 'conta_financeira_id,fitid_ou_hash', ignoreDuplicates: true })
        .select('id');

      if (error) {
        toast.error(`Erro ao importar extrato: ${error.message}`);
        return 0;
      }
      const inseridos = (data || []).length;
      toast.success(
        inseridos > 0
          ? `${inseridos} movimentação(ões) importada(s) do ${formato.toUpperCase()} (duplicadas ignoradas automaticamente)!`
          : 'Todas as linhas deste arquivo já haviam sido importadas anteriormente.'
      );
      emitUpdate();
      return inseridos;
    },
    []
  );

  const registrarConciliacaoConta = useCallback(
    async (params: {
      contaFinanceiraId: string;
      dataReferencia: string;
      saldoRealInformadoCentavos: number;
      saldoCalculadoSistemaCentavos: number;
      observacoes?: string;
      ajuste?: { motivo: string };
    }) => {
      const sb = supabase as any;
      const diferenca =
        Math.trunc(params.saldoRealInformadoCentavos) -
        Math.trunc(params.saldoCalculadoSistemaCentavos);
      const status =
        diferenca === 0
          ? 'conciliada'
          : params.ajuste
          ? 'conciliada_com_ajuste'
          : 'em_andamento';

      const { data: conc, error } = await sb
        .from('conciliacoes_bancarias')
        .insert({
          conta_financeira_id: params.contaFinanceiraId,
          data_referencia: params.dataReferencia,
          saldo_real_informado_centavos: Math.trunc(params.saldoRealInformadoCentavos),
          saldo_calculado_sistema_centavos: Math.trunc(params.saldoCalculadoSistemaCentavos),
          diferenca_centavos: diferenca,
          status,
          observacoes: params.observacoes?.trim() || null,
        })
        .select('*')
        .single();

      if (error) {
        toast.error(`Erro ao salvar conciliação: ${error.message}`);
        return null;
      }

      if (diferenca !== 0 && params.ajuste) {
        const { error: ajErr } = await sb.rpc('rpc_registrar_ajuste_conciliacao', {
          p_conta_id: params.contaFinanceiraId,
          p_conciliacao_id: conc.id,
          p_valor_ajuste_centavos: diferenca,
          p_data_ajuste: params.dataReferencia,
          p_motivo: params.ajuste.motivo,
        });
        if (ajErr) {
          toast.error(`Erro ao registrar ajuste auditado: ${ajErr.message}`);
          return null;
        }
      }

      if (status === 'conciliada' || status === 'conciliada_com_ajuste') {
        await sb
          .from('contas_financeiras')
          .update({
            ultimo_saldo_conciliado_centavos: Math.trunc(params.saldoRealInformadoCentavos),
            data_ultima_conciliacao: params.dataReferencia,
            atualizado_em: new Date().toISOString(),
          })
          .eq('id', params.contaFinanceiraId);
      }

      toast.success(
        status === 'conciliada'
          ? 'Conta conciliada com diferença zero!'
          : status === 'conciliada_com_ajuste'
          ? 'Conta conciliada com ajuste justificado e auditado!'
          : 'Divergência registrada para conciliação dos itens pendentes.'
      );
      emitUpdate();
      return mapConciliacaoFromDb(conc);
    },
    []
  );

  const conciliarItemExtratoComTransacao = useCallback(
    async (params: {
      extratoItemId: string;
      transacaoId: string;
      conciliacaoId?: string | null;
      valorAlocadoCentavos: number;
      tipoVinculo: 'exato' | 'parcial' | 'taxa' | 'estorno' | 'transferencia' | 'manual';
    }) => {
      const sb = supabase as any;
      const { data, error } = await sb.rpc('rpc_conciliar_item_extrato', {
        p_extrato_item_id: params.extratoItemId,
        p_transacao_id: params.transacaoId,
        p_conciliacao_id: params.conciliacaoId || null,
        p_valor_alocado_centavos: Math.trunc(params.valorAlocadoCentavos),
        p_tipo_vinculo: params.tipoVinculo,
      });
      if (error) {
        toast.error(`Erro ao conciliar item: ${error.message}`);
        return false;
      }
      toast.success(
        data?.idempotente
          ? 'Item já estava conciliado.'
          : 'Item do extrato conciliado atomicamente com o lançamento!'
      );
      emitUpdate();
      return true;
    },
    [emitUpdate]
  );

  const reverterConciliacaoItem = useCallback(
    async (extratoItemId: string, motivo = 'Reversão manual de conciliação') => {
      const sb = supabase as any;
      const { data, error } = await sb.rpc('rpc_reverter_conciliacao_item', {
        p_extrato_item_id: extratoItemId,
        p_motivo: motivo,
      });
      if (error) {
        toast.error(`Erro ao reverter conciliação: ${error.message}`);
        return false;
      }
      toast.success(
        data?.idempotente
          ? 'Item já estava pendente.'
          : 'Conciliação revertida com sucesso! Item e lançamento voltaram a pendentes.'
      );
      emitUpdate();
      return true;
    },
    [emitUpdate]
  );

  // Assistente de classificação em lote para registros legados sem conta (não destrutivo)
  const vincularTransacaoAConta = useCallback(
    async (transacaoId: string, conta: ContaFinanceiraV4, observacoesAtuais?: string) => {
      const sb = supabase as any;
      const tag = `[conta:${conta.codigoLegado || conta.id}|${conta.nome}]`;
      const obsLimpa = (observacoesAtuais || '').replace(/\[conta:[^\]]*\]/g, '').trim();
      const novaObs = obsLimpa ? `${obsLimpa} ${tag}` : tag;

      const { error } = await sb
        .from('transacoes')
        .update({
          conta_financeira_id: conta.id,
          observacoes: novaObs,
        })
        .eq('id', transacaoId);

      if (error) {
        toast.error(`Erro ao vincular conta: ${error.message}`);
        return false;
      }
      toast.success(`Lançamento vinculado à conta "${conta.nome}"!`);
      emitUpdate();
      return true;
    },
    []
  );

  return {
    loading,
    tabelaDisponivel,
    contas,
    contasAtivas,
    contasArquivadas,
    padroesMeio,
    taxasOperadoras,
    recebiveis,
    cartoesConfig,
    faturas,
    transferencias,
    extratosImportados,
    conciliacoes,
    ajustesSaldo,
    resumosContas,
    indicadores,
    recarregar,
    obterResolucaoPadraoParaMeio,
    criarConta,
    atualizarConta,
    arquivarConta,
    salvarPadraoMeioPagamento,
    salvarTaxaOperadora,
    criarRecebiveisVendaCartao,
    liquidarRecebivelCartao,
    registrarCompraCartaoEmpresarial,
    pagarFaturaCartao,
    executarTransferenciaInterna,
    estornarTransferenciaInterna,
    importarExtratoConta,
    registrarConciliacaoConta,
    conciliarItemExtratoComTransacao,
    reverterConciliacaoItem,
    vincularTransacaoAConta,
  };
};
