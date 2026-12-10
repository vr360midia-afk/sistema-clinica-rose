import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import {
  MODELOS_INICIAIS_ORIENTACOES,
  MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO,
  gerarCodigoOrientacao,
  gerarTokenPublicoSeguro,
  calcularHashIntegridadeOrientacao,
  criarConteudoVazio,
  type CategoriaOrientacaoClinica,
  type ConteudoOrientacoesEstruturado,
  type ModeloOrientacaoClinica,
  type OrientacaoPosDocumento,
  type ProcedimentoRealizadoItem,
  type StatusOrientacaoDocumento,
  type StatusRevisaoModelo,
} from '@/utils/orientacoesPosEngine';
import { gerarOrientacoesPosPdf } from '@/utils/orientacoesPosPdf';

export interface ConfigOrientacoesClinicas {
  mensagemWhatsappPadrao: string;
  autorizarAssinaturaAutoProfissional: boolean;
  autorizacaoAssinaturaProfissionalEm?: string | null;
  autorizacaoAssinaturaProfissionalPor?: string | null;
}

const mapModeloRow = (r: any): ModeloOrientacaoClinica => ({
  id: r.id,
  userId: r.user_id,
  titulo: r.titulo,
  categoria: r.categoria as CategoriaOrientacaoClinica,
  palavrasChave: Array.isArray(r.palavras_chave) ? r.palavras_chave : [],
  conteudoEstruturado: {
    ...criarConteudoVazio(),
    ...(r.conteudo_estruturado || {}),
  },
  statusRevisao: (r.status_revisao || 'pendente_revisao') as StatusRevisaoModelo,
  revisadoPor: r.revisado_por || null,
  revisadoEm: r.revisado_em || null,
  isModeloInicial: Boolean(r.is_modelo_inicial),
  arquivado: Boolean(r.arquivado),
  criadoEm: r.criado_em,
  atualizadoEm: r.atualizado_em,
});

const mapDocumentoRow = (r: any): OrientacaoPosDocumento => ({
  id: r.id,
  userId: r.user_id,
  pacienteId: r.paciente_id,
  pacienteNome: r.paciente_nome,
  codigoDocumento: r.codigo_documento,
  versao: Number(r.versao || 1),
  documentoAnteriorId: r.documento_anterior_id || null,
  status: r.status as StatusOrientacaoDocumento,
  dataProcedimento: r.data_procedimento,
  dataRetorno: r.data_retorno || null,
  profissionalNome: r.profissional_nome,
  profissionalCro: r.profissional_cro || null,
  procedimentosRealizados: Array.isArray(r.procedimentos_realizados) ? r.procedimentos_realizados : [],
  modelosUtilizados: Array.isArray(r.modelos_utilizados) ? r.modelos_utilizados : [],
  conteudoEstruturado: {
    ...criarConteudoVazio(),
    ...(r.conteudo_estruturado || {}),
  },
  clinicaSnapshot: r.clinica_snapshot || { nomeClinica: 'Clínica Odontológica' },
  pacienteSnapshot: r.paciente_snapshot || { nome: r.paciente_nome },
  revisadoPelaProfissional: Boolean(r.revisado_pela_profissional),
  revisadoEm: r.revisado_em || null,
  assinaturaProfissional: r.assinatura_profissional || null,
  assinadoProfissionalEm: r.assinado_profissional_em || null,
  assinaturaPaciente: r.assinatura_paciente || null,
  assinadoPacienteEm: r.assinado_paciente_em || null,
  tokenPublico: r.token_publico || null,
  tokenExpiraEm: r.token_expira_em || null,
  hashIntegridade: r.hash_integridade || null,
  pdfStoragePath: r.pdf_storage_path || null,
  documentoClinicoArquivadoId: r.documento_clinico_arquivado_id || null,
  compartilhadoWhatsappEm: r.compartilhado_whatsapp_em || null,
  visualizadoPacienteEm: r.visualizado_paciente_em || null,
  historicoEventos: Array.isArray(r.historico_eventos) ? r.historico_eventos : [],
  criadoEm: r.criado_em,
  atualizadoEm: r.atualizado_em,
});

export function useModelosOrientacoes(enabled = true) {
  const { clinicaId, user } = useAuth();
  const qc = useQueryClient();
  const queryKey = ['modelos_orientacoes_clinicas', clinicaId] as const;

  const { data: modelos = [], isLoading, refetch } = useQuery<ModeloOrientacaoClinica[]>({
    queryKey,
    enabled: enabled && Boolean(clinicaId),
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('modelos_orientacoes_clinicas')
        .select('*')
        .eq('user_id', clinicaId!)
        .order('categoria', { ascending: true })
        .order('titulo', { ascending: true });
      if (error) {
        console.error('[useModelosOrientacoes] Erro:', error);
        return [];
      }
      return (data || []).map(mapModeloRow);
    },
  });

  const inicializarModelosSugeridos = useCallback(async () => {
    if (!clinicaId) return [];
    const categoriasExistentes = new Set(modelos.filter((m) => m.isModeloInicial).map((m) => m.categoria));
    const faltantes = MODELOS_INICIAIS_ORIENTACOES.filter((m) => !categoriasExistentes.has(m.categoria));
    if (faltantes.length === 0) {
      toast.info('Todos os 13 modelos iniciais já estão disponíveis na biblioteca.');
      return modelos;
    }

    const payload = faltantes.map((m) => ({
      user_id: clinicaId,
      titulo: m.titulo,
      categoria: m.categoria,
      palavras_chave: m.palavrasChave,
      conteudo_estruturado: m.conteudoEstruturado,
      status_revisao: 'pendente_revisao',
      is_modelo_inicial: true,
      arquivado: false,
    }));

    const { data, error } = await (supabase as any)
      .from('modelos_orientacoes_clinicas')
      .insert(payload)
      .select('*');

    if (error) {
      toast.error('Erro ao inicializar biblioteca de modelos: ' + error.message);
      throw error;
    }

    await qc.invalidateQueries({ queryKey });
    toast.success(`${payload.length} modelo(s) inicial(is) adicionado(s) como sugestão pendente de revisão.`);
    return (data || []).map(mapModeloRow);
  }, [clinicaId, modelos, qc, queryKey]);

  const salvarModelo = useCallback(
    async (dados: {
      id?: string;
      titulo: string;
      categoria: CategoriaOrientacaoClinica;
      palavrasChave?: string[];
      conteudoEstruturado: ConteudoOrientacoesEstruturado;
      statusRevisao?: StatusRevisaoModelo;
      arquivado?: boolean;
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      const nowIso = new Date().toISOString();
      const rowPayload: any = {
        user_id: clinicaId,
        titulo: dados.titulo.trim(),
        categoria: dados.categoria,
        palavras_chave: dados.palavrasChave || [],
        conteudo_estruturado: dados.conteudoEstruturado,
        status_revisao: dados.statusRevisao || 'aprovado_profissional',
        arquivado: dados.arquivado ?? false,
        atualizado_em: nowIso,
      };
      if (rowPayload.status_revisao === 'aprovado_profissional') {
        rowPayload.revisado_por = user?.user_metadata?.nome || user?.email || 'Profissional';
        rowPayload.revisado_em = nowIso;
      }

      if (dados.id) {
        const { data, error } = await (supabase as any)
          .from('modelos_orientacoes_clinicas')
          .update(rowPayload)
          .eq('id', dados.id)
          .eq('user_id', clinicaId)
          .select('*')
          .single();
        if (error) throw error;
        await qc.invalidateQueries({ queryKey });
        return mapModeloRow(data);
      } else {
        const { data, error } = await (supabase as any)
          .from('modelos_orientacoes_clinicas')
          .insert(rowPayload)
          .select('*')
          .single();
        if (error) throw error;
        await qc.invalidateQueries({ queryKey });
        return mapModeloRow(data);
      }
    },
    [clinicaId, user, qc, queryKey]
  );

  const duplicarModelo = useCallback(
    async (modelo: ModeloOrientacaoClinica) => {
      return salvarModelo({
        titulo: `${modelo.titulo} (Cópia)`,
        categoria: modelo.categoria,
        palavrasChave: modelo.palavrasChave,
        conteudoEstruturado: modelo.conteudoEstruturado,
        statusRevisao: 'pendente_revisao',
        arquivado: false,
      });
    },
    [salvarModelo]
  );

  const aprovarRevisaoModelo = useCallback(
    async (modeloId: string) => {
      if (!clinicaId) return;
      const nowIso = new Date().toISOString();
      const { error } = await (supabase as any)
        .from('modelos_orientacoes_clinicas')
        .update({
          status_revisao: 'aprovado_profissional',
          revisado_por: user?.user_metadata?.nome || user?.email || 'Profissional',
          revisado_em: nowIso,
          atualizado_em: nowIso,
        })
        .eq('id', modeloId)
        .eq('user_id', clinicaId);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey });
    },
    [clinicaId, user, qc, queryKey]
  );

  const alternarArquivarModelo = useCallback(
    async (modeloId: string, arquivar: boolean) => {
      if (!clinicaId) return;
      const { error } = await (supabase as any)
        .from('modelos_orientacoes_clinicas')
        .update({ arquivado: arquivar, atualizado_em: new Date().toISOString() })
        .eq('id', modeloId)
        .eq('user_id', clinicaId);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey });
    },
    [clinicaId, qc, queryKey]
  );

  return {
    modelos,
    isLoading,
    refetch,
    inicializarModelosSugeridos,
    salvarModelo,
    duplicarModelo,
    aprovarRevisaoModelo,
    alternarArquivarModelo,
  };
}

export function useConfigOrientacoes(enabled = true) {
  const { clinicaId, user } = useAuth();
  const qc = useQueryClient();
  const queryKey = ['config_orientacoes_clinicas', clinicaId] as const;

  const { data: config, isLoading } = useQuery<ConfigOrientacoesClinicas>({
    queryKey,
    enabled: enabled && Boolean(clinicaId),
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('config_orientacoes_clinicas')
        .select('*')
        .eq('user_id', clinicaId!)
        .maybeSingle();
      if (error || !data) {
        return {
          mensagemWhatsappPadrao: MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO,
          autorizarAssinaturaAutoProfissional: false,
        };
      }
      return {
        mensagemWhatsappPadrao: data.mensagem_whatsapp_padrao || MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO,
        autorizarAssinaturaAutoProfissional: Boolean(data.autorizar_assinatura_auto_profissional),
        autorizacaoAssinaturaProfissionalEm: data.autorizacao_assinatura_profissional_em || null,
        autorizacaoAssinaturaProfissionalPor: data.autorizacao_assinatura_profissional_por || null,
      };
    },
  });

  const salvarConfig = useCallback(
    async (novo: Partial<ConfigOrientacoesClinicas>) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      const nowIso = new Date().toISOString();
      const atual = config || {
        mensagemWhatsappPadrao: MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO,
        autorizarAssinaturaAutoProfissional: false,
      };
      const autoSig = novo.autorizarAssinaturaAutoProfissional ?? atual.autorizarAssinaturaAutoProfissional;

      const { error } = await (supabase as any).from('config_orientacoes_clinicas').upsert(
        {
          user_id: clinicaId,
          mensagem_whatsapp_padrao: (novo.mensagemWhatsappPadrao ?? atual.mensagemWhatsappPadrao).trim() || MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO,
          autorizar_assinatura_auto_profissional: autoSig,
          autorizacao_assinatura_profissional_em: autoSig ? nowIso : null,
          autorizacao_assinatura_profissional_por: autoSig
            ? user?.user_metadata?.nome || user?.email || 'Profissional'
            : null,
          atualizado_em: nowIso,
        },
        { onConflict: 'user_id' }
      );
      if (error) throw error;
      await qc.invalidateQueries({ queryKey });
    },
    [clinicaId, config, user, qc, queryKey]
  );

  return {
    config: config || {
      mensagemWhatsappPadrao: MENSAGEM_WHATSAPP_ORIENTACOES_PADRAO,
      autorizarAssinaturaAutoProfissional: false,
    },
    isLoading,
    salvarConfig,
  };
}

export function useOrientacoesPos(pacienteId?: string, enabled = true) {
  const { clinicaId } = useAuth();
  const qc = useQueryClient();
  const queryKey = ['orientacoes_pos_procedimento', clinicaId, pacienteId || 'todos'] as const;

  const { data: orientacoes = [], isLoading, refetch } = useQuery<OrientacaoPosDocumento[]>({
    queryKey,
    enabled: enabled && Boolean(clinicaId),
    staleTime: 60 * 1000,
    queryFn: async () => {
      let q = (supabase as any)
        .from('orientacoes_pos_procedimento')
        .select('*')
        .eq('user_id', clinicaId!)
        .order('criado_em', { ascending: false })
        .limit(100);
      if (pacienteId) {
        q = q.eq('paciente_id', pacienteId);
      }
      const { data, error } = await q;
      if (error) {
        console.error('[useOrientacoesPos] Erro:', error);
        return [];
      }
      return (data || []).map(mapDocumentoRow);
    },
  });

  const invalidar = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ['orientacoes_pos_procedimento', clinicaId] });
  }, [qc, clinicaId]);

  const salvarRascunho = useCallback(
    async (params: {
      id?: string;
      pacienteId: string;
      pacienteNome: string;
      dataProcedimento: string;
      dataRetorno?: string | null;
      profissionalNome: string;
      profissionalCro?: string | null;
      procedimentosRealizados: ProcedimentoRealizadoItem[];
      modelosUtilizados: Array<{ id: string; titulo: string; categoria: string }>;
      conteudoEstruturado: ConteudoOrientacoesEstruturado;
      clinicaSnapshot: OrientacaoPosDocumento['clinicaSnapshot'];
      pacienteSnapshot: OrientacaoPosDocumento['pacienteSnapshot'];
      revisadoPelaProfissional: boolean;
      versao?: number;
      documentoAnteriorId?: string | null;
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      const nowIso = new Date().toISOString();

      if (params.id) {
        const { data, error } = await (supabase as any)
          .from('orientacoes_pos_procedimento')
          .update({
            data_procedimento: params.dataProcedimento,
            data_retorno: params.dataRetorno || null,
            profissional_nome: params.profissionalNome,
            profissional_cro: params.profissionalCro || null,
            procedimentos_realizados: params.procedimentosRealizados,
            modelos_utilizados: params.modelosUtilizados,
            conteudo_estruturado: params.conteudoEstruturado,
            clinica_snapshot: params.clinicaSnapshot,
            paciente_snapshot: params.pacienteSnapshot,
            revisado_pela_profissional: params.revisadoPelaProfissional,
            revisado_em: params.revisadoPelaProfissional ? nowIso : null,
            atualizado_em: nowIso,
          })
          .eq('id', params.id)
          .eq('user_id', clinicaId)
          .select('*')
          .single();
        if (error) throw error;
        await invalidar();
        return mapDocumentoRow(data);
      }

      const codigo = gerarCodigoOrientacao();
      const token = gerarTokenPublicoSeguro();
      const expira = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

      const { data, error } = await (supabase as any)
        .from('orientacoes_pos_procedimento')
        .insert({
          user_id: clinicaId,
          paciente_id: params.pacienteId,
          paciente_nome: params.pacienteNome,
          codigo_documento: codigo,
          versao: params.versao || 1,
          documento_anterior_id: params.documentoAnteriorId || null,
          status: 'rascunho',
          data_procedimento: params.dataProcedimento,
          data_retorno: params.dataRetorno || null,
          profissional_nome: params.profissionalNome,
          profissional_cro: params.profissionalCro || null,
          procedimentos_realizados: params.procedimentosRealizados,
          modelos_utilizados: params.modelosUtilizados,
          conteudo_estruturado: params.conteudoEstruturado,
          clinica_snapshot: params.clinicaSnapshot,
          paciente_snapshot: params.pacienteSnapshot,
          revisado_pela_profissional: params.revisadoPelaProfissional,
          revisado_em: params.revisadoPelaProfissional ? nowIso : null,
          token_publico: token,
          token_expira_em: expira,
          historico_eventos: [{ tipo: 'criado_rascunho', dataHora: nowIso }],
        })
        .select('*')
        .single();

      if (error) throw error;
      await invalidar();
      return mapDocumentoRow(data);
    },
    [clinicaId, invalidar]
  );

  const assinarProfissionalEEmitir = useCallback(
    async (params: {
      documento: OrientacaoPosDocumento;
      assinaturaData: string;
      assinanteNome: string;
      cro?: string | null;
      metodo: 'manual' | 'autorizada_automatica';
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (!params.documento.revisadoPelaProfissional) {
        throw new Error('Confirme a revisão clínica das orientações antes de emitir o documento.');
      }
      if (!params.assinaturaData || !params.assinaturaData.startsWith('data:image/')) {
        throw new Error('Assinatura da profissional inválida.');
      }
      const nowIso = new Date().toISOString();
      const token = params.documento.tokenPublico || gerarTokenPublicoSeguro();
      const expira = params.documento.tokenExpiraEm || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

      const assinaturaProf = {
        assinaturaData: params.assinaturaData,
        assinanteNome: params.assinanteNome,
        cro: params.cro || params.documento.profissionalCro || null,
        dataHora: nowIso,
        metodo: params.metodo,
      };

      const hash = await calcularHashIntegridadeOrientacao({
        codigo: params.documento.codigoDocumento,
        versao: params.documento.versao,
        procedimentosRealizados: params.documento.procedimentosRealizados,
        conteudoEstruturado: params.documento.conteudoEstruturado,
        assinadoProfissionalEm: nowIso,
      });

      const hist = [
        ...(params.documento.historicoEventos || []),
        { tipo: 'assinado_profissional_emitido', dataHora: nowIso, metodo: params.metodo },
      ];

      const { data, error } = await (supabase as any)
        .from('orientacoes_pos_procedimento')
        .update({
          status: 'aguardando_assinatura_paciente',
          assinatura_profissional: assinaturaProf,
          assinado_profissional_em: nowIso,
          token_publico: token,
          token_expira_em: expira,
          hash_integridade: hash,
          historico_eventos: hist,
        })
        .eq('id', params.documento.id)
        .eq('user_id', clinicaId)
        .select('*')
        .single();

      if (error) throw error;
      await invalidar();
      return mapDocumentoRow(data);
    },
    [clinicaId, invalidar]
  );

  const arquivarPdfDefinitivo = useCallback(
    async (doc: OrientacaoPosDocumento) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (doc.status !== 'assinaturas_concluidas') {
        throw new Error('O arquivamento definitivo exige ambas as assinaturas concluídas.');
      }
      if (doc.pdfStoragePath) return doc;

      const pdfRes = await gerarOrientacoesPosPdf(doc);
      const safeCode = doc.codigoDocumento.replace(/[^A-Za-z0-9_-]/g, '');
      const storagePath = `orientacoes/${safeCode}/Orientacoes_Assinadas_${safeCode}_v${doc.versao}.pdf`;

      const { error: upErr } = await supabase.storage
        .from('documentos-pacientes')
        .upload(storagePath, pdfRes.blob, {
          contentType: 'application/pdf',
          upsert: false,
        });

      if (upErr && !String(upErr.message || '').toLowerCase().includes('already exists')) {
        throw upErr;
      }

      let docClinicoId = doc.documentoClinicoArquivadoId || null;
      if (!docClinicoId) {
        const { data: insDoc } = await (supabase as any)
          .from('documentos_clinicos')
          .insert({
            user_id: clinicaId,
            paciente_id: doc.pacienteId,
            paciente_nome: doc.pacienteNome,
            tipo: 'orientacao_pos_procedimento',
            titulo: `Termo de Ciência e Orientações Pós-Procedimento (${doc.codigoDocumento} v${doc.versao})`,
            identificador: doc.codigoDocumento,
            dentista: doc.profissionalNome,
            assinado_em: doc.assinadoPacienteEm,
            assinante_nome: doc.assinaturaPaciente?.assinanteNome || doc.pacienteNome,
            hash_integridade: doc.hashIntegridade,
            itens: {
              categoria: 'orientacao_pos_procedimento',
              orientacaoId: doc.id,
              codigoDocumento: doc.codigoDocumento,
              versao: doc.versao,
              pdfPath: storagePath,
              procedimentosRealizados: doc.procedimentosRealizados,
            },
          })
          .select('id')
          .maybeSingle();
        if (insDoc?.id) docClinicoId = insDoc.id;
      }

      const nowIso = new Date().toISOString();
      const { data, error } = await (supabase as any)
        .from('orientacoes_pos_procedimento')
        .update({
          pdf_storage_path: storagePath,
          documento_clinico_arquivado_id: docClinicoId,
          historico_eventos: [
            ...(doc.historicoEventos || []),
            { tipo: 'pdf_arquivado', dataHora: nowIso, pdfStoragePath: storagePath },
          ],
        })
        .eq('id', doc.id)
        .eq('user_id', clinicaId)
        .select('*')
        .single();
      if (error) throw error;
      await invalidar();
      return mapDocumentoRow(data);
    },
    [clinicaId, invalidar]
  );

  const assinarPacientePresencial = useCallback(
    async (params: {
      documento: OrientacaoPosDocumento;
      assinaturaData: string;
      assinanteNome: string;
      tipoAssinante: 'paciente' | 'representante_legal';
      representanteParentesco?: string | null;
      documentoNumero?: string | null;
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (!params.documento.assinadoProfissionalEm) {
        throw new Error('A assinatura da profissional deve ser concluída antes da assinatura do paciente.');
      }
      const nowIso = new Date().toISOString();
      const assinaturaPac = {
        assinaturaData: params.assinaturaData,
        assinanteNome: params.assinanteNome.trim(),
        tipoAssinante: params.tipoAssinante,
        representanteParentesco: params.representanteParentesco?.trim() || null,
        documentoNumero: params.documentoNumero?.trim() || null,
        cienciaDeclarada: true,
        dataHora: nowIso,
        canal: 'presencial' as const,
      };

      const hash = await calcularHashIntegridadeOrientacao({
        codigo: params.documento.codigoDocumento,
        versao: params.documento.versao,
        pacienteId: params.documento.pacienteId,
        dataProcedimento: params.documento.dataProcedimento,
        procedimentosRealizados: params.documento.procedimentosRealizados,
        conteudoEstruturado: params.documento.conteudoEstruturado,
        assinadoProfissionalEm: params.documento.assinadoProfissionalEm,
        assinantePaciente: assinaturaPac.assinanteNome,
        tipoAssinante: assinaturaPac.tipoAssinante,
        assinadoPacienteEm: nowIso,
      });

      const { data, error } = await (supabase as any)
        .from('orientacoes_pos_procedimento')
        .update({
          status: 'assinaturas_concluidas',
          assinatura_paciente: assinaturaPac,
          assinado_paciente_em: nowIso,
          hash_integridade: hash,
          historico_eventos: [
            ...(params.documento.historicoEventos || []),
            { tipo: 'assinado_paciente', dataHora: nowIso, canal: 'presencial', tipoAssinante: params.tipoAssinante },
          ],
        })
        .eq('id', params.documento.id)
        .eq('user_id', clinicaId)
        .eq('status', 'aguardando_assinatura_paciente')
        .select('*')
        .single();

      if (error) throw error;
      const assinado = mapDocumentoRow(data);
      // Arquiva PDF definitivo automaticamente após conclusão de ambas as assinaturas (Seção 10)
      try {
        return await arquivarPdfDefinitivo(assinado);
      } catch (archErr) {
        console.warn('[useOrientacoesPos] Assinado com sucesso, mas arquivamento PDF ficou pendente:', archErr);
        await invalidar();
        return assinado;
      }
    },
    [clinicaId, arquivarPdfDefinitivo, invalidar]
  );

  const criarNovaVersao = useCallback(
    async (docAnterior: OrientacaoPosDocumento) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      const nowIso = new Date().toISOString();

      // Marca a versão anterior como 'substituido' SEM alterar nenhum conteúdo ou assinatura original (trigger permite)
      const { error: subErr } = await (supabase as any)
        .from('orientacoes_pos_procedimento')
        .update({
          status: 'substituido',
          historico_eventos: [
            ...(docAnterior.historicoEventos || []),
            { tipo: 'substituido_por_nova_versao', dataHora: nowIso, novaVersao: docAnterior.versao + 1 },
          ],
        })
        .eq('id', docAnterior.id)
        .eq('user_id', clinicaId);
      if (subErr) throw subErr;

      // Cria novo rascunho v+1 vinculado ao documento anterior
      return salvarRascunho({
        pacienteId: docAnterior.pacienteId,
        pacienteNome: docAnterior.pacienteNome,
        dataProcedimento: docAnterior.dataProcedimento,
        dataRetorno: docAnterior.dataRetorno,
        profissionalNome: docAnterior.profissionalNome,
        profissionalCro: docAnterior.profissionalCro,
        procedimentosRealizados: docAnterior.procedimentosRealizados,
        modelosUtilizados: docAnterior.modelosUtilizados,
        conteudoEstruturado: docAnterior.conteudoEstruturado,
        clinicaSnapshot: docAnterior.clinicaSnapshot,
        pacienteSnapshot: docAnterior.pacienteSnapshot,
        revisadoPelaProfissional: false,
        versao: docAnterior.versao + 1,
        documentoAnteriorId: docAnterior.id,
      });
    },
    [clinicaId, salvarRascunho]
  );

  const cancelarDocumento = useCallback(
    async (doc: OrientacaoPosDocumento) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (doc.status === 'assinaturas_concluidas') {
        throw new Error('Documentos já assinados são imutáveis e não podem ser cancelados; emita uma nova versão se necessário.');
      }
      const nowIso = new Date().toISOString();
      const { error } = await (supabase as any)
        .from('orientacoes_pos_procedimento')
        .update({
          status: 'cancelado',
          historico_eventos: [...(doc.historicoEventos || []), { tipo: 'cancelado', dataHora: nowIso }],
        })
        .eq('id', doc.id)
        .eq('user_id', clinicaId);
      if (error) throw error;
      await invalidar();
    },
    [clinicaId, invalidar]
  );

  const registrarCompartilhamentoWhatsapp = useCallback(
    async (doc: OrientacaoPosDocumento) => {
      if (!clinicaId) return;
      const nowIso = new Date().toISOString();
      await (supabase as any)
        .from('orientacoes_pos_procedimento')
        .update({
          compartilhado_whatsapp_em: nowIso,
          historico_eventos: [
            ...(doc.historicoEventos || []),
            { tipo: 'compartilhado_whatsapp_acao', dataHora: nowIso },
          ],
        })
        .eq('id', doc.id)
        .eq('user_id', clinicaId);
      await invalidar();
    },
    [clinicaId, invalidar]
  );

  return {
    orientacoes,
    isLoading,
    refetch,
    salvarRascunho,
    assinarProfissionalEEmitir,
    assinarPacientePresencial,
    arquivarPdfDefinitivo,
    criarNovaVersao,
    cancelarDocumento,
    registrarCompartilhamentoWhatsapp,
  };
}
