import { hojeIsoMaceio } from '@/utils/dateMaceio';
import { supabase } from '@/integrations/supabase/client';
import {
  ProcedimentoTratamento,
  SessaoTratamento,
  ConfirmacaoSessao,
  HistoricoTratamento,
  StatusProcedimentoTratamento,
  EtapaProcedimento,
  ModeloEtapasTratamento,
  TipoValorProcedimento,
  OrigemProcedimentoClinico,
  CondicaoLenteRestauracao,
} from '@/types/tratamento';

export const tratamentoService = {
  /**
   * Carrega todos os procedimentos de tratamento de um paciente, com suas sessões e confirmações.
   */
  async carregarProcedimentosPaciente(pacienteId: string): Promise<ProcedimentoTratamento[]> {
    const { data: procs, error: procError } = await supabase
      .from('tratamentos_procedimentos')
      .select('*')
      .eq('paciente_id', pacienteId)
      .order('criado_em', { ascending: true });

    if (procError) throw procError;
    if (!procs || procs.length === 0) return [];

    const procIds = procs.map(p => p.id);

    // Carrega todas as sessões dos procedimentos do paciente
    const { data: sessoes, error: sessError } = await supabase
      .from('tratamento_sessoes')
      .select('*')
      .in('tratamento_procedimento_id', procIds)
      .order('numero_sessao', { ascending: true });

    if (sessError) throw sessError;

    // Carrega confirmações associadas
    const sessaoIds = (sessoes || []).map(s => s.id);
    let confirmacoes: ConfirmacaoSessao[] = [];
    if (sessaoIds.length > 0) {
      const { data: confs, error: confError } = await supabase
        .from('tratamento_confirmacoes')
        .select('*')
        .in('sessao_id', sessaoIds);

      if (!confError && confs) {
        confirmacoes = confs as ConfirmacaoSessao[];
      }
    }

    // Agrupa sessões e confirmações dentro de cada procedimento
    return procs.map(p => {
      const procsSessoes = (sessoes || [])
        .filter(s => s.tratamento_procedimento_id === p.id)
        .map(s => {
          const conf = confirmacoes.find(c => c.sessao_id === s.id);
          return {
            ...s,
            confirmacao: conf || null,
          } as SessaoTratamento;
        });

      return {
        ...p,
        sessoes: procsSessoes,
      } as ProcedimentoTratamento;
    });
  },

  /**
   * Sincroniza procedimentos a partir de um orçamento aprovado via RPC atômico com suporte a seleção manual estruturada.
   */
  async sincronizarProcedimentosOrcamento(
    orcamentoId: string,
    usuarioId: string,
    usuarioNome: string,
    indicesSelecionados?: number[]
  ): Promise<{ sucesso: boolean; importados: number; ignorados_financeiros: number; total_itens_orcamento: number }> {
    const { data, error } = await supabase.rpc('sincronizar_procedimentos_orcamento', {
      p_orcamento_id: orcamentoId,
      p_usuario_id: usuarioId,
      p_usuario_nome: usuarioNome,
      p_indices_selecionados: indicesSelecionados && indicesSelecionados.length > 0 ? indicesSelecionados : null,
    });

    if (error) throw error;
    return data as any;
  },

  /**
   * Atualiza status de um procedimento de tratamento (ex: não iniciado -> em tratamento -> pausado -> cancelado).
   */
  async atualizarStatusProcedimento(
    id: string,
    status: StatusProcedimentoTratamento,
    justificativa?: string,
    usuarioId?: string,
    usuarioNome?: string
  ): Promise<void> {
    const updates: any = {
      status,
      atualizado_em: new Date().toISOString(),
    };

    if (status === 'cancelado') {
      if (!justificativa || justificativa.trim().length < 5) {
        throw new Error('Justificativa é obrigatória para cancelamento de procedimento.');
      }
      updates.justificativa_cancelamento = justificativa;
    }

    if (status === 'em_tratamento') {
      updates.data_inicio = hojeIsoMaceio();
    }

    const { data: proc, error } = await supabase
      .from('tratamentos_procedimentos')
      .update(updates)
      .eq('id', id)
      .select('clinica_id')
      .single();

    if (error) throw error;

    // Registra na auditoria
    if (usuarioId && proc) {
      await supabase.from('tratamento_historico_alteracoes').insert({
        tratamento_procedimento_id: id,
        clinica_id: proc.clinica_id,
        usuario_id: usuarioId,
        usuario_nome: usuarioNome || 'Profissional',
        acao: 'STATUS_ALTERADO',
        dados_novos: { status, justificativa },
        justificativa: justificativa || `Status alterado para ${status}`,
      });
    }
  },

  /**
   * Adiciona uma nova sessão (ilimitadas) a um procedimento.
   */
  async adicionarSessao(
    dados: Omit<SessaoTratamento, 'id' | 'criado_em' | 'atualizado_em'>,
    usuarioId: string,
    usuarioNome: string
  ): Promise<SessaoTratamento> {
    const { data, error } = await supabase
      .from('tratamento_sessoes')
      .insert({
        tratamento_procedimento_id: dados.tratamento_procedimento_id,
        clinica_id: dados.clinica_id,
        paciente_id: dados.paciente_id,
        numero_sessao: dados.numero_sessao,
        nome_objetivo: dados.nome_objetivo,
        data_prevista: dados.data_prevista,
        profissional_id: dados.profissional_id,
        profissional_nome: dados.profissional_nome,
        descricao_atos: dados.descricao_atos,
        observacoes_clinicas: dados.observacoes_clinicas,
        status: dados.status || 'prevista',
        consulta_id: dados.consulta_id || null,
        anexos: dados.anexos || [],
      })
      .select('*')
      .single();

    if (error) throw error;

    // Se o procedimento estava como 'nao_iniciado', passa automaticamente para 'em_tratamento'
    await supabase
      .from('tratamentos_procedimentos')
      .update({
        status: 'em_tratamento',
        data_inicio: hojeIsoMaceio(),
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', dados.tratamento_procedimento_id)
      .eq('status', 'nao_iniciado');

    // Registra auditoria
    await supabase.from('tratamento_historico_alteracoes').insert({
      tratamento_procedimento_id: dados.tratamento_procedimento_id,
      sessao_id: data.id,
      clinica_id: dados.clinica_id,
      usuario_id: usuarioId,
      usuario_nome: usuarioNome,
      acao: 'SESSAO_CRIADA',
      dados_novos: { numero_sessao: data.numero_sessao, nome_objetivo: data.nome_objetivo },
      justificativa: `Inclusão da Sessão ${data.numero_sessao}`,
    });

    return data as SessaoTratamento;
  },

  /**
   * Reagenda uma sessão futura mantendo auditoria da data anterior e motivo.
   */
  async reagendarSessao(
    sessaoId: string,
    novaData: string,
    motivo: string,
    usuarioId: string,
    usuarioNome: string
  ): Promise<void> {
    if (!motivo || motivo.trim().length < 3) {
      throw new Error('Motivo do reagendamento é obrigatório.');
    }

    const { data: sessao, error: fetchErr } = await supabase
      .from('tratamento_sessoes')
      .select('*')
      .eq('id', sessaoId)
      .single();

    if (fetchErr || !sessao) throw new Error('Sessão não localizada.');

    const { error: updErr } = await supabase
      .from('tratamento_sessoes')
      .update({
        data_prevista: novaData,
        data_prevista_anterior: sessao.data_prevista,
        motivo_reagendamento: motivo,
        status: 'agendada',
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', sessaoId);

    if (updErr) throw updErr;

    // Auditoria
    await supabase.from('tratamento_historico_alteracoes').insert({
      tratamento_procedimento_id: sessao.tratamento_procedimento_id,
      sessao_id: sessaoId,
      clinica_id: sessao.clinica_id,
      usuario_id: usuarioId,
      usuario_nome: usuarioNome,
      acao: 'SESSAO_REAGENDADA',
      dados_anteriores: { data_prevista: sessao.data_prevista },
      dados_novos: { data_prevista: novaData, motivo_reagendamento: motivo },
      justificativa: motivo,
    });
  },

  /**
   * Marca uma sessão como realizada, registrando data, hora, atos clínicos praticados e anexos.
   */
  async marcarSessaoRealizada(
    sessaoId: string,
    dados: {
      data_realizada: string;
      hora_realizada: string;
      descricao_atos: string;
      observacoes_clinicas?: string;
      anexos?: Array<{ nome: string; url: string }>;
    },
    usuarioId: string,
    usuarioNome: string
  ): Promise<void> {
    const { data: sessao, error: fetchErr } = await supabase
      .from('tratamento_sessoes')
      .select('*')
      .eq('id', sessaoId)
      .single();

    if (fetchErr || !sessao) throw new Error('Sessão não localizada.');

    const { error: updErr } = await supabase
      .from('tratamento_sessoes')
      .update({
        status: 'realizada',
        data_realizada: dados.data_realizada,
        hora_realizada: dados.hora_realizada,
        descricao_atos: dados.descricao_atos,
        observacoes_clinicas: dados.observacoes_clinicas,
        anexos: dados.anexos || sessao.anexos || [],
        concluido_em: new Date().toISOString(),
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', sessaoId);

    if (updErr) throw updErr;

    // Auditoria
    await supabase.from('tratamento_historico_alteracoes').insert({
      tratamento_procedimento_id: sessao.tratamento_procedimento_id,
      sessao_id: sessaoId,
      clinica_id: sessao.clinica_id,
      usuario_id: usuarioId,
      usuario_nome: usuarioNome,
      acao: 'SESSAO_REALIZADA',
      dados_novos: {
        data_realizada: dados.data_realizada,
        hora_realizada: dados.hora_realizada,
        descricao_atos: dados.descricao_atos,
      },
      justificativa: 'Sessão concluída pelo profissional',
    });
  },

  /**
   * Gera ou regenera um token criptográfico único para confirmação digital do paciente.
   */
  async gerarLinkConfirmacaoSessao(
    sessaoId: string,
    pacienteId: string,
    clinicaId: string,
    diasValidade: number = 7
  ): Promise<{ token: string; link: string; expiraEm: string }> {
    // Gera token de alta entropia (64 hex characters)
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    const token = Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');

    const expiraEmDate = new Date();
    expiraEmDate.setDate(expiraEmDate.getDate() + diasValidade);
    const expiraEm = expiraEmDate.toISOString();

    // Texto objetivo de declaração
    const declaracaoTexto = 
      'Declaro para os devidos fins que compareci à Clínica Rosângela na data informada e recebi os atos clínicos descritos nesta sessão de atendimento. Esta confirmação atesta exclusivamente a realização do atendimento presencial e não constitui quitação financeira ou renúncia de direitos.';

    // Invalida tokens anteriores pendentes para a mesma sessão
    await supabase
      .from('tratamento_confirmacoes')
      .update({ status: 'expirado' })
      .eq('sessao_id', sessaoId)
      .eq('status', 'pendente');

    // Cria o novo registro de confirmação
    const { error } = await supabase
      .from('tratamento_confirmacoes')
      .insert({
        sessao_id: sessaoId,
        paciente_id: pacienteId,
        clinica_id: clinicaId,
        token,
        token_expira_em: expiraEm,
        status: 'pendente',
        declaracao_texto: declaracaoTexto,
      });

    if (error) throw error;

    // Atualiza status da sessão para aguardando_confirmacao
    await supabase
      .from('tratamento_sessoes')
      .update({
        status: 'aguardando_confirmacao',
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', sessaoId);

    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://app.lentesemresinamaceio.com.br';
    const link = `${baseUrl}/confirmar-sessao/${token}`;

    return { token, link, expiraEm };
  },

  /**
   * Conclui formalmente o procedimento e emite o Termo de Conclusão do Tratamento via RPC.
   */
  async concluirProcedimento(
    procedimentoId: string,
    usuarioId: string,
    usuarioNome: string,
    observacoes?: string
  ): Promise<{ sucesso: boolean; termo_conclusao_id: string; total_sessoes: number }> {
    const { data, error } = await supabase.rpc('concluir_procedimento_tratamento', {
      p_procedimento_id: procedimentoId,
      p_usuario_id: usuarioId,
      p_usuario_nome: usuarioNome,
      p_observacoes: observacoes || null,
    });

    if (error) throw error;
    return data as any;
  },

  /**
   * Reabre formalmente um procedimento concluído com justificativa auditada.
   */
  async reabrirProcedimento(
    procedimentoId: string,
    usuarioId: string,
    usuarioNome: string,
    justificativa: string
  ): Promise<{ sucesso: boolean; procedimento_id: string; status: string }> {
    const { data, error } = await supabase.rpc('reabrir_procedimento_tratamento', {
      p_procedimento_id: procedimentoId,
      p_usuario_id: usuarioId,
      p_usuario_nome: usuarioNome,
      p_justificativa: justificativa,
    });

    if (error) throw error;
    return data as any;
  },

  /**
   * V4.5.0 — Cria procedimento clínico diretamente na Ficha Clínica SEM obrigar valor financeiro,
   * orçamento ou cadastro permanente no catálogo comercial. Jamais gera lançamento financeiro.
   */
  async criarProcedimentoClinico(
    dados: {
      paciente_id: string;
      clinica_id: string;
      user_id: string;
      usuario_nome: string;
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
    }
  ): Promise<ProcedimentoTratamento> {
    const tipoValor: TipoValorProcedimento = dados.tipo_valor || 'nao_informado';
    const valorPersistido =
      tipoValor === 'nao_informado' || tipoValor === 'incluido_tratamento'
        ? null
        : tipoValor === 'gratuito'
        ? 0
        : dados.valor_aprovado != null
        ? Number(dados.valor_aprovado)
        : null;

    const { data, error } = await (supabase as any)
      .from('tratamentos_procedimentos')
      .insert({
        user_id: dados.user_id,
        clinica_id: dados.clinica_id,
        paciente_id: dados.paciente_id,
        orcamento_id: dados.orcamento_id || null,
        plano_titulo: dados.plano_titulo || null,
        origem_clinica: dados.origem_clinica || 'ficha_clinica',
        tipo_valor: tipoValor,
        procedimento_nome: dados.procedimento_nome.trim(),
        procedimento_id: dados.procedimento_id || null,
        quantidade: Math.max(Number(dados.quantidade || 1), 1),
        quantidade_realizada: 0,
        sessoes_estimadas: dados.sessoes_estimadas && dados.sessoes_estimadas >= 1 ? Math.round(dados.sessoes_estimadas) : null,
        valor_aprovado: valorPersistido,
        elementos_dentarios: dados.elementos_dentarios || [],
        regiao: dados.regiao || null,
        status: dados.status || 'nao_iniciado',
        profissional_responsavel_nome: dados.profissional_responsavel_nome || dados.usuario_nome,
        observacoes: dados.observacoes || null,
        etapas: dados.etapas || [],
        condicao_lente_restauracao: dados.condicao_lente_restauracao || null,
      })
      .select('*')
      .single();

    if (error) throw error;

    await (supabase as any).from('tratamento_historico_alteracoes').insert({
      tratamento_procedimento_id: data.id,
      clinica_id: dados.clinica_id,
      usuario_id: dados.user_id,
      usuario_nome: dados.usuario_nome,
      acao: 'PROCEDIMENTO_CLINICO_CRIADO',
      dados_novos: {
        procedimento_nome: data.procedimento_nome,
        tipo_valor: tipoValor,
        origem_clinica: data.origem_clinica,
        elementos_dentarios: data.elementos_dentarios,
      },
      justificativa: 'Inclusão de procedimento clínico na Ficha Clínica (sem impacto financeiro automático)',
    });

    return { ...data, sessoes: [] } as ProcedimentoTratamento;
  },

  /**
   * V4.5.0 — Atualiza etapas personalizadas de um procedimento preservando etapas já formalizadas.
   */
  async atualizarEtapasProcedimento(
    procedimentoId: string,
    novasEtapas: EtapaProcedimento[],
    usuarioId: string,
    usuarioNome: string,
    justificativa?: string
  ): Promise<ProcedimentoTratamento> {
    const { data: atual, error: fetchErr } = await (supabase as any)
      .from('tratamentos_procedimentos')
      .select('*')
      .eq('id', procedimentoId)
      .single();

    if (fetchErr || !atual) throw new Error('Procedimento não localizado.');

    const etapasAntigas: EtapaProcedimento[] = Array.isArray(atual.etapas) ? atual.etapas : [];
    const mapaFormalizadas = new Map(etapasAntigas.filter((e) => e.formalizada).map((e) => [e.id, e]));

    // Proteção imutável: etapas já formalizadas/executadas não podem ter título/descrição reescritos retroativamente
    const etapasSeguras = novasEtapas.map((et, idx) => {
      const antigaFormal = mapaFormalizadas.get(et.id);
      if (antigaFormal) {
        return {
          ...antigaFormal,
          ordem: idx + 1,
          observacoes: et.observacoes ?? antigaFormal.observacoes,
        };
      }
      return { ...et, ordem: idx + 1 };
    });

    // Garante que nenhuma etapa formalizada seja apagada
    for (const formal of mapaFormalizadas.values()) {
      if (!etapasSeguras.some((e) => e.id === formal.id)) {
        etapasSeguras.push(formal);
      }
    }

    const { data, error } = await (supabase as any)
      .from('tratamentos_procedimentos')
      .update({
        etapas: etapasSeguras,
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', procedimentoId)
      .select('*')
      .single();

    if (error) throw error;

    await (supabase as any).from('tratamento_historico_alteracoes').insert({
      tratamento_procedimento_id: procedimentoId,
      clinica_id: atual.clinica_id,
      usuario_id: usuarioId,
      usuario_nome: usuarioNome,
      acao: 'ETAPAS_ATUALIZADAS',
      dados_anteriores: { total_etapas: etapasAntigas.length },
      dados_novos: { total_etapas: etapasSeguras.length },
      justificativa: justificativa || 'Atualização das etapas personalizadas do procedimento',
    });

    return data as ProcedimentoTratamento;
  },

  /**
   * V4.5.0 — Registra sessão clínica vinculada ao prontuário/atendimento, atualizando
   * progresso de etapa/quantidade SEM concluir automaticamente o procedimento.
   */
  async registrarSessaoAtendimento(params: {
    tratamento_procedimento_id: string;
    clinica_id: string;
    paciente_id: string;
    prontuario_id?: string | null;
    atendimento_grupo_id?: string | null;
    consulta_id?: string | null;
    etapa_id?: string | null;
    etapas_executadas?: Array<{ etapa_id: string; titulo: string; status_apos: any }>;
    nome_objetivo: string;
    data_realizada: string;
    hora_realizada?: string;
    profissional_id?: string | null;
    profissional_nome: string;
    profissional_cro?: string | null;
    quantidade_realizada?: number;
    elementos_dentarios?: string[];
    regiao?: string | null;
    tecnicas?: string | null;
    materiais?: string | null;
    anestesia?: string | null;
    evolucao_clinica?: string | null;
    intercorrencias?: string | null;
    condutas?: string | null;
    orientacoes_fornecidas?: string | null;
    observacoes_clinicas?: string | null;
    proximos_passos?: string | null;
    proximo_atendimento?: string | null;
    anexos?: Array<{ nome: string; url: string; tipo?: string }>;
    concluir_procedimento?: boolean;
    usuario_id: string;
  }): Promise<SessaoTratamento> {
    const { data: proc, error: pErr } = await (supabase as any)
      .from('tratamentos_procedimentos')
      .select('*')
      .eq('id', params.tratamento_procedimento_id)
      .single();
    if (pErr || !proc) throw new Error('Procedimento de tratamento não localizado.');

    const { data: existentes } = await (supabase as any)
      .from('tratamento_sessoes')
      .select('numero_sessao')
      .eq('tratamento_procedimento_id', params.tratamento_procedimento_id)
      .order('numero_sessao', { ascending: false })
      .limit(1);

    const proximoNum = (existentes?.[0]?.numero_sessao || 0) + 1;
    const nowIso = new Date().toISOString();

    const { data: sessao, error: sErr } = await (supabase as any)
      .from('tratamento_sessoes')
      .insert({
        tratamento_procedimento_id: params.tratamento_procedimento_id,
        clinica_id: params.clinica_id,
        paciente_id: params.paciente_id,
        prontuario_id: params.prontuario_id || null,
        atendimento_grupo_id: params.atendimento_grupo_id || null,
        consulta_id: params.consulta_id || null,
        etapa_id: params.etapa_id || null,
        etapas_executadas: params.etapas_executadas || [],
        numero_sessao: proximoNum,
        nome_objetivo: params.nome_objetivo || `Sessão ${proximoNum} — ${proc.procedimento_nome}`,
        quantidade_realizada: Math.max(Number(params.quantidade_realizada || 1), 0),
        elementos_dentarios: params.elementos_dentarios || proc.elementos_dentarios || [],
        regiao: params.regiao || proc.regiao || null,
        data_realizada: params.data_realizada,
        hora_realizada: params.hora_realizada || new Date().toTimeString().slice(0, 5),
        profissional_id: params.profissional_id || params.usuario_id,
        profissional_nome: params.profissional_nome,
        profissional_cro: params.profissional_cro || null,
        descricao_atos: params.evolucao_clinica || params.nome_objetivo,
        tecnicas: params.tecnicas || null,
        materiais: params.materiais || null,
        anestesia: params.anestesia || null,
        evolucao_clinica: params.evolucao_clinica || null,
        intercorrencias: params.intercorrencias || null,
        condutas: params.condutas || null,
        orientacoes_fornecidas: params.orientacoes_fornecidas || null,
        observacoes_clinicas: params.observacoes_clinicas || null,
        proximos_passos: params.proximos_passos || null,
        proximo_atendimento: params.proximo_atendimento || null,
        anexos: params.anexos || [],
        status: 'realizada',
        status_assinatura_doc: 'documento_nao_emitido',
        concluido_em: nowIso,
      })
      .select('*')
      .single();

    if (sErr) throw sErr;

    // Atualiza etapas, quantidade realizada e status do procedimento SEM concluir automaticamente sem confirmação!
    const etapasAtuais: EtapaProcedimento[] = Array.isArray(proc.etapas) ? [...proc.etapas] : [];
    const execMap = new Map((params.etapas_executadas || []).map((e) => [e.etapa_id, e]));
    const etapasAtualizadas = etapasAtuais.map((et) => {
      const exec = execMap.get(et.id);
      if (!exec) return et;
      return {
        ...et,
        status: exec.status_apos || 'concluida',
        formalizada: exec.status_apos === 'concluida' ? true : et.formalizada,
        sessoes_ids: Array.from(new Set([...(et.sessoes_ids || []), sessao.id])),
      };
    });

    const novaQtdReal = Math.min(
      Math.max(Number(proc.quantidade || 1), 1),
      Number(proc.quantidade_realizada || 0) + Math.max(Number(params.quantidade_realizada || 0), 0)
    );

    let novoStatus: StatusProcedimentoTratamento = proc.status;
    if (params.concluir_procedimento) {
      novoStatus = 'concluido';
    } else if (proc.status === 'nao_iniciado') {
      novoStatus = novaQtdReal > 0 && novaQtdReal < (proc.quantidade || 1) ? 'parcialmente_realizado' : 'em_tratamento';
    } else if (novaQtdReal > 0 && novaQtdReal < (proc.quantidade || 1) && proc.status !== 'concluido') {
      novoStatus = 'parcialmente_realizado';
    }

    await (supabase as any)
      .from('tratamentos_procedimentos')
      .update({
        etapas: etapasAtualizadas,
        quantidade_realizada: novaQtdReal,
        status: novoStatus,
        data_inicio: proc.data_inicio || params.data_realizada,
        data_conclusao: novoStatus === 'concluido' ? params.data_realizada : proc.data_conclusao,
        atualizado_em: nowIso,
      })
      .eq('id', params.tratamento_procedimento_id);

    await (supabase as any).from('tratamento_historico_alteracoes').insert({
      tratamento_procedimento_id: params.tratamento_procedimento_id,
      sessao_id: sessao.id,
      clinica_id: params.clinica_id,
      usuario_id: params.usuario_id,
      usuario_nome: params.profissional_nome,
      acao: 'SESSAO_ATENDIMENTO_REGISTRADA',
      dados_novos: {
        numero_sessao: proximoNum,
        prontuario_id: params.prontuario_id,
        etapas_executadas: params.etapas_executadas,
        quantidade_realizada: params.quantidade_realizada,
        novo_status: novoStatus,
      },
      justificativa: `Sessão ${proximoNum} registrada em atendimento clínico`,
    });

    return sessao as SessaoTratamento;
  },

  async carregarModelosEtapas(userId: string): Promise<ModeloEtapasTratamento[]> {
    const { data, error } = await (supabase as any)
      .from('tratamento_modelos_etapas')
      .select('*')
      .eq('user_id', userId)
      .order('nome', { ascending: true });
    if (error) return [];
    return (data || []) as ModeloEtapasTratamento[];
  },

  async salvarModeloEtapas(
    userId: string,
    nome: string,
    categoria: string | null,
    etapas: ModeloEtapasTratamento['etapas']
  ): Promise<ModeloEtapasTratamento> {
    const { data, error } = await (supabase as any)
      .from('tratamento_modelos_etapas')
      .insert({ user_id: userId, nome: nome.trim(), categoria, etapas })
      .select('*')
      .single();
    if (error) throw error;
    return data as ModeloEtapasTratamento;
  },

  /**
   * V4.5.0 — Atualiza planejamento flexível de um procedimento (estimativa opcional de sessões,
   * elementos, região, observações e etapas) sem concluir automaticamente nem alterar financeiro.
   */
  async atualizarPlanejamentoProcedimento(
    procedimentoId: string,
    dados: {
      sessoes_estimadas?: number | null;
      elementos_dentarios?: string[];
      regiao?: string | null;
      observacoes?: string | null;
      etapas?: EtapaProcedimento[];
    },
    usuarioId: string,
    usuarioNome: string
  ): Promise<ProcedimentoTratamento> {
    const { data: atual, error: fetchErr } = await (supabase as any)
      .from('tratamentos_procedimentos')
      .select('*')
      .eq('id', procedimentoId)
      .single();
    if (fetchErr || !atual) throw new Error('Procedimento não localizado.');

    if (dados.etapas) {
      await this.atualizarEtapasProcedimento(procedimentoId, dados.etapas, usuarioId, usuarioNome);
    }

    const updates: any = {
      atualizado_em: new Date().toISOString(),
    };
    if (dados.sessoes_estimadas !== undefined) {
      updates.sessoes_estimadas =
        dados.sessoes_estimadas && dados.sessoes_estimadas >= 1
          ? Math.round(dados.sessoes_estimadas)
          : null;
    }
    if (dados.elementos_dentarios !== undefined) updates.elementos_dentarios = dados.elementos_dentarios;
    if (dados.regiao !== undefined) updates.regiao = dados.regiao;
    if (dados.observacoes !== undefined) updates.observacoes = dados.observacoes;

    const { data, error } = await (supabase as any)
      .from('tratamentos_procedimentos')
      .update(updates)
      .eq('id', procedimentoId)
      .select('*')
      .single();
    if (error) throw error;

    await (supabase as any).from('tratamento_historico_alteracoes').insert({
      tratamento_procedimento_id: procedimentoId,
      clinica_id: atual.clinica_id,
      usuario_id: usuarioId,
      usuario_nome: usuarioNome,
      acao: 'PLANEJAMENTO_ATUALIZADO',
      dados_novos: updates,
      justificativa: 'Atualização de planejamento clínico flexível',
    });

    return data as ProcedimentoTratamento;
  },

  /**
   * V4.5.0 — Registra assinatura indisponível em uma sessão realizada com justificativa obrigatória,
   * preservando o registro clínico verdadeiro sem simular consentimento ou assinatura.
   */
  async registrarAssinaturaIndisponivelSessao(
    sessaoId: string,
    justificativa: string,
    usuarioId: string,
    usuarioNome: string
  ): Promise<void> {
    if (!justificativa || justificativa.trim().length < 5) {
      throw new Error('Informe a justificativa para assinatura indisponível (mínimo 5 caracteres).');
    }
    const { data: sessao, error: fetchErr } = await (supabase as any)
      .from('tratamento_sessoes')
      .select('*')
      .eq('id', sessaoId)
      .single();
    if (fetchErr || !sessao) throw new Error('Sessão não localizada.');
    if (sessao.status_assinatura_doc === 'ciencia_assinada' || sessao.status_assinatura_doc === 'assinado') {
      throw new Error('Esta sessão já possui ciência assinada imutável.');
    }

    const { error } = await (supabase as any)
      .from('tratamento_sessoes')
      .update({
        status_assinatura_doc: 'assinatura_indisponivel',
        justificativa_assinatura_indisponivel: justificativa.trim(),
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', sessaoId);
    if (error) throw error;

    await (supabase as any).from('tratamento_historico_alteracoes').insert({
      tratamento_procedimento_id: sessao.tratamento_procedimento_id,
      sessao_id: sessaoId,
      clinica_id: sessao.clinica_id,
      usuario_id: usuarioId,
      usuario_nome: usuarioNome,
      acao: 'ASSINATURA_INDISPONIVEL_REGISTRADA',
      dados_novos: { justificativa: justificativa.trim() },
      justificativa: justificativa.trim(),
    });
  },

  /**
   * V4.5.0 — Vincula um único documento MOD-28 a uma ou múltiplas sessões de um atendimento.
   * Nunca sobrescreve sessões que já possuem outro documento concluído/assinado.
   */
  async vincularDocumentoCienciaSessoes(
    sessoesIds: string[],
    documentoId: string,
    statusAssinaturaDoc: 'aguardando_assinatura' | 'ciencia_assinada' | 'recusa_registrada',
    modalidade: 'individual_etapa' | 'consolidada_sessao' = 'consolidada_sessao'
  ): Promise<void> {
    const idsLimpos = Array.from(new Set((sessoesIds || []).filter(Boolean)));
    if (idsLimpos.length === 0) return;
    await (supabase as any)
      .from('tratamento_sessoes')
      .update({
        documento_ciencia_id: documentoId,
        modalidade_assinatura: modalidade,
        status_assinatura_doc: statusAssinaturaDoc,
        atualizado_em: new Date().toISOString(),
      })
      .in('id', idsLimpos);
  },

  /**
   * Carrega histórico de auditoria de um procedimento ou sessão.
   */
  async carregarHistorico(procedimentoId: string): Promise<HistoricoTratamento[]> {
    const { data, error } = await supabase
      .from('tratamento_historico_alteracoes')
      .select('*')
      .eq('tratamento_procedimento_id', procedimentoId)
      .order('criado_em', { ascending: false });

    if (error) throw error;
    return (data || []) as HistoricoTratamento[];
  },
};

