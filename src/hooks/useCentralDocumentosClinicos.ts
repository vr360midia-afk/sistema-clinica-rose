import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import {
  BIBLIOTECA_INICIAL_CENTRAL_V440,
  MENSAGEM_WHATSAPP_CENTRAL_PADRAO,
  calcularSha256Hex,
  enriquecerModeloComSugestoesPadrao,
  gerarCodigoDocumentoCentral,
  gerarTokenSeguroCentral,
  obterModeloOriginalCatalogo,
  type CampoVariavelModelo,
  type ConfigVisualDocumento,
  type DocumentoClinicoCentral,
  type GrupoDocumentoClinico,
  type ModeloClinicoBiblioteca,
  type ModoCriacaoDocumento,
  type ModoEmissaoDocumento,
  type OrigemDadoCampo,
  type StatusDocumentoCentral,
  type StatusRevisaoClinica,
  type StatusRevisaoJuridica,
} from '@/utils/centralDocumentosClinicosEngine';
import { gerarCentralDocumentoClinicoPdf } from '@/utils/centralDocumentosClinicosPdf';
import { hojeIsoMaceio } from '@/utils/dateMaceio';

const isErroColunaInexistente = (err: any): boolean => {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  return code === '42703' || code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
};

const extrairConfigVisualDeRow = (r: any): ConfigVisualDocumento | null => {
  if (r?.config_visual && typeof r.config_visual === 'object' && Object.keys(r.config_visual).length > 0) {
    return r.config_visual as ConfigVisualDocumento;
  }
  try {
    const raw = r?.variaveis_preenchidas?.__visual_doc;
    if (typeof raw === 'string') return JSON.parse(raw);
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return null;
};

const mapModelo = (r: any): ModeloClinicoBiblioteca =>
  enriquecerModeloComSugestoesPadrao({
    id: r.id,
    userId: r.user_id,
    codigoCatalogo: r.codigo_catalogo,
    grupo: r.grupo as GrupoDocumentoClinico,
    categoria: r.categoria,
    categoriaPersonalizada: r.categoria_personalizada || null,
    origemModelo: (r.origem_modelo || (r.is_modelo_inicial ? 'biblioteca' : 'personalizado')) as
      | 'biblioteca'
      | 'personalizado'
      | 'importado',
    codigoModeloBase: r.codigo_modelo_base || (r.is_modelo_inicial ? r.codigo_catalogo : null),
    modoEmissaoPadrao: (r.modo_emissao_padrao || 'rapido') as ModoEmissaoDocumento,
    configVisual: r.config_visual && typeof r.config_visual === 'object' ? r.config_visual : null,
    titulo: r.titulo,
    subtitulo: r.subtitulo || null,
    palavrasChave: Array.isArray(r.palavras_chave) ? r.palavras_chave : [],
    corpoTemplate: r.corpo_template || '',
    blocoDeclaracao: r.bloco_declaracao || '',
    camposVariaveis: Array.isArray(r.campos_variaveis) ? r.campos_variaveis : [],
    sugestoesRevisao: r.sugestoes_revisao || null,
    exigeAssinaturaPaciente: Boolean(r.exige_assinatura_paciente),
    permiteRecusaSemAssinatura: Boolean(r.permite_recusa_sem_assinatura),
    bloqueiaRetroativo: Boolean(r.bloqueia_retroativo),
    versao: Number(r.versao || 1),
    modeloAnteriorId: r.modelo_anterior_id || null,
    favorito: Boolean(r.favorito),
    statusRevisaoClinica: (r.status_revisao_clinica || 'pendente_revisao') as StatusRevisaoClinica,
    revisadoClinicoPor: r.revisado_clinico_por || null,
    revisadoClinicoEm: r.revisado_clinico_em || null,
    statusRevisaoJuridica: (r.status_revisao_juridica || 'pendente_revisao') as StatusRevisaoJuridica,
    revisadoJuridicoPor: r.revisado_juridico_por || null,
    revisadoJuridicoEm: r.revisado_juridico_em || null,
    referenciasNormativas: Array.isArray(r.referencias_normativas) ? r.referencias_normativas : [],
    isModeloInicial: Boolean(r.is_modelo_inicial),
    arquivado: Boolean(r.arquivado),
    criadoEm: r.criado_em,
    atualizadoEm: r.atualizado_em,
  });

const mapDocumento = (r: any): DocumentoClinicoCentral => ({
  id: r.id,
  userId: r.user_id,
  pacienteId: r.paciente_id,
  pacienteNome: r.paciente_nome,
  codigoDocumento: r.codigo_documento,
  versao: Number(r.versao || 1),
  documentoAnteriorId: r.documento_anterior_id || null,
  grupo: r.grupo as GrupoDocumentoClinico,
  codigoCatalogo: r.codigo_catalogo,
  titulo: r.titulo,
  modelosUtilizados: Array.isArray(r.modelos_utilizados) ? r.modelos_utilizados : [],
  status: r.status as StatusDocumentoCentral,
  dataEmissao: r.data_emissao,
  dataProcedimento: r.data_procedimento || null,
  dataRetorno: r.data_retorno || null,
  profissionalNome: r.profissional_nome,
  profissionalCro: r.profissional_cro || null,
  procedimentosVinculados: Array.isArray(r.procedimentos_vinculados) ? r.procedimentos_vinculados : [],
  variaveisPreenchidas: r.variaveis_preenchidas || {},
  textoRenderizado: r.texto_renderizado || '',
  blocoDeclaracao: r.bloco_declaracao || '',
  clinicaSnapshot: r.clinica_snapshot || { nomeClinica: 'Dra. Rosângela — Duracenski Odontologia' },
  pacienteSnapshot: r.paciente_snapshot || { nome: r.paciente_nome },
  exigeAssinaturaPaciente: Boolean(r.exige_assinatura_paciente),
  permiteRecusaSemAssinatura: Boolean(r.permite_recusa_sem_assinatura),
  revisaoClinicaConfirmada: Boolean(r.revisao_clinica_confirmada),
  revisaoClinicaEm: r.revisao_clinica_em || null,
  assinaturaProfissional: r.assinatura_profissional || null,
  assinadoProfissionalEm: r.assinado_profissional_em || null,
  assinaturaPaciente: r.assinatura_paciente || null,
  assinadoPacienteEm: r.assinado_paciente_em || null,
  nivelAssinaturaTecnico: r.nivel_assinatura_tecnico || 'simples_com_trilha_auditoria',
  recusaRegistro: r.recusa_registro || null,
  tokenPublico: r.token_publico || null,
  tokenExpiraEm: r.token_expira_em || null,
  tokenRevogadoEm: r.token_revogado_em || null,
  verificacaoIdentidadeHash: r.verificacao_identidade_hash || null,
  hashIntegridade: r.hash_integridade || null,
  pdfStoragePath: r.pdf_storage_path || null,
  documentoClinicoArquivadoId: r.documento_clinico_arquivado_id || null,
  compartilhadoWhatsappEm: r.compartilhado_whatsapp_em || null,
  visualizadoPacienteEm: r.visualizado_paciente_em || null,
  retencaoMinimaAte: r.retencao_minima_ate || null,
  prontuarioId: r.prontuario_id || null,
  sessaoId: r.sessao_id || null,
  sessoesIds: Array.isArray(r.sessoes_ids)
    ? r.sessoes_ids
    : r.sessao_id
      ? [r.sessao_id]
      : [],
  atendimentoGrupoId: r.atendimento_grupo_id || null,
  tratamentoProcedimentoId: r.tratamento_procedimento_id || null,
  etapaId: r.etapa_id || null,
  orcamentoId: r.orcamento_id || null,
  modalidadeCiencia: r.modalidade_ciencia || null,
  modoCriacao: (r.modo_criacao || r.variaveis_preenchidas?.__modo_criacao || 'modelo_existente') as ModoCriacaoDocumento,
  configVisual: extrairConfigVisualDeRow(r),
  origemPreenchimento: (r.origem_preenchimento ||
    (() => {
      try {
        return r.variaveis_preenchidas?.__origens_campos
          ? JSON.parse(r.variaveis_preenchidas.__origens_campos)
          : undefined;
      } catch {
        return undefined;
      }
    })()) as Record<string, OrigemDadoCampo> | undefined,
  historicoEventos: Array.isArray(r.historico_eventos) ? r.historico_eventos : [],
  criadoEm: r.criado_em,
  atualizadoEm: r.atualizado_em,
});

export function useBibliotecaModelosClinicos(enabled = true) {
  const { clinicaId, user } = useAuth();
  const qc = useQueryClient();
  const queryKey = ['biblioteca_modelos_clinicos', clinicaId] as const;

  const { data: modelos = [], isLoading, refetch } = useQuery<ModeloClinicoBiblioteca[]>({
    queryKey,
    enabled: enabled && Boolean(clinicaId),
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('biblioteca_modelos_clinicos')
        .select('*')
        .eq('user_id', clinicaId!)
        .order('favorito', { ascending: false })
        .order('codigo_catalogo', { ascending: true });
      if (error) {
        console.error('[useBibliotecaModelosClinicos] Erro:', error);
        return [];
      }
      return (data || []).map(mapModelo);
    },
  });

  const importarBibliotecaCompleta = useCallback(async () => {
    if (!clinicaId) return [];
    const codigosExistentes = new Set(modelos.filter((m) => m.isModeloInicial).map((m) => m.codigoCatalogo));
    const faltantes = BIBLIOTECA_INICIAL_CENTRAL_V440.filter((m) => !codigosExistentes.has(m.codigoCatalogo));
    if (faltantes.length === 0) {
      toast.info('Todos os 23 modelos + 3 complementos já estão cadastrados na biblioteca.');
      return modelos;
    }

    const payload = faltantes.map((m) => ({
      user_id: clinicaId,
      codigo_catalogo: m.codigoCatalogo,
      grupo: m.grupo,
      categoria: m.categoria,
      titulo: m.titulo,
      subtitulo: m.subtitulo || null,
      palavras_chave: m.palavrasChave,
      corpo_template: m.corpoTemplate,
      bloco_declaracao: m.blocoDeclaracao,
      campos_variaveis: m.camposVariaveis,
      sugestoes_revisao: m.sugestoesRevisao || null,
      exige_assinatura_paciente: m.exigeAssinaturaPaciente,
      permite_recusa_sem_assinatura: m.permiteRecusaSemAssinatura,
      bloqueia_retroativo: m.bloqueiaRetroativo,
      versao: 1,
      favorito: false,
      status_revisao_clinica: 'pendente_revisao',
      status_revisao_juridica: 'pendente_revisao',
      referencias_normativas: m.referenciasNormativas,
      is_modelo_inicial: true,
      arquivado: false,
    }));

    const { data, error } = await (supabase as any)
      .from('biblioteca_modelos_clinicos')
      .insert(payload)
      .select('*');
    if (error) {
      toast.error('Erro ao importar biblioteca clínica: ' + error.message);
      throw error;
    }
    await qc.invalidateQueries({ queryKey });
    toast.success(`${payload.length} modelos importados como minutas pendentes de revisão clínica e jurídica.`);
    return (data || []).map(mapModelo);
  }, [clinicaId, modelos, qc, queryKey]);

  const salvarModelo = useCallback(
    async (dados: {
      id?: string;
      criarNovaVersao?: boolean;
      versaoAtual?: number;
      codigoCatalogo: string;
      grupo: GrupoDocumentoClinico;
      categoria: string;
      categoriaPersonalizada?: string | null;
      origemModelo?: 'biblioteca' | 'personalizado' | 'importado';
      codigoModeloBase?: string | null;
      modoEmissaoPadrao?: ModoEmissaoDocumento;
      configVisual?: ConfigVisualDocumento | null;
      titulo: string;
      subtitulo?: string | null;
      palavrasChave?: string[];
      corpoTemplate: string;
      blocoDeclaracao: string;
      camposVariaveis: CampoVariavelModelo[];
      sugestoesRevisao?: string | null;
      exigeAssinaturaPaciente: boolean;
      permiteRecusaSemAssinatura: boolean;
      bloqueiaRetroativo: boolean;
      referenciasNormativas?: string[];
      isModeloInicial?: boolean;
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      const nowIso = new Date().toISOString();
      const baseLegado: any = {
        user_id: clinicaId,
        codigo_catalogo: dados.codigoCatalogo.trim(),
        grupo: dados.grupo,
        categoria: dados.categoria.trim() || 'personalizado',
        titulo: dados.titulo.trim(),
        subtitulo: dados.subtitulo?.trim() || null,
        palavras_chave: dados.palavrasChave || [],
        corpo_template: dados.corpoTemplate,
        bloco_declaracao: dados.blocoDeclaracao,
        campos_variaveis: dados.camposVariaveis,
        sugestoes_revisao: dados.sugestoesRevisao || null,
        exige_assinatura_paciente: dados.exigeAssinaturaPaciente,
        permite_recusa_sem_assinatura: dados.permiteRecusaSemAssinatura,
        bloqueia_retroativo: dados.bloqueiaRetroativo,
        referencias_normativas: dados.referenciasNormativas || [],
        atualizado_em: nowIso,
      };
      const extensoesV52: any = {
        categoria_personalizada: dados.categoriaPersonalizada?.trim() || null,
        origem_modelo: dados.origemModelo || (dados.isModeloInicial ? 'biblioteca' : 'personalizado'),
        codigo_modelo_base: dados.codigoModeloBase || null,
        modo_emissao_padrao: dados.modoEmissaoPadrao || 'rapido',
        config_visual: dados.configVisual || {},
      };
      const basePayload = { ...baseLegado, ...extensoesV52 };

      const executarComFallback = async (
        operacao: (payload: any) => Promise<{ data: any; error: any }>
      ) => {
        const res = await operacao(basePayload);
        if (res.error && isErroColunaInexistente(res.error)) {
          return operacao(baseLegado);
        }
        return res;
      };

      if (dados.id && dados.criarNovaVersao) {
        await (supabase as any)
          .from('biblioteca_modelos_clinicos')
          .update({ arquivado: true, atualizado_em: nowIso })
          .eq('id', dados.id)
          .eq('user_id', clinicaId);

        const { data, error } = await executarComFallback((p) =>
          (supabase as any)
            .from('biblioteca_modelos_clinicos')
            .insert({
              ...p,
              versao: (dados.versaoAtual || 1) + 1,
              modelo_anterior_id: dados.id,
              status_revisao_clinica: 'pendente_revisao',
              status_revisao_juridica: 'pendente_revisao',
              is_modelo_inicial: Boolean(dados.isModeloInicial),
              arquivado: false,
            })
            .select('*')
            .single()
        );
        if (error) throw error;
        await qc.invalidateQueries({ queryKey });
        return mapModelo(data);
      }

      if (dados.id) {
        const { data, error } = await executarComFallback((p) =>
          (supabase as any)
            .from('biblioteca_modelos_clinicos')
            .update(p)
            .eq('id', dados.id)
            .eq('user_id', clinicaId)
            .select('*')
            .single()
        );
        if (error) throw error;
        await qc.invalidateQueries({ queryKey });
        return mapModelo(data);
      }

      const { data, error } = await executarComFallback((p) =>
        (supabase as any)
          .from('biblioteca_modelos_clinicos')
          .insert({
            ...p,
            versao: 1,
            status_revisao_clinica: 'pendente_revisao',
            status_revisao_juridica: 'pendente_revisao',
            is_modelo_inicial: Boolean(dados.isModeloInicial),
            arquivado: false,
          })
          .select('*')
          .single()
      );
      if (error) throw error;
      await qc.invalidateQueries({ queryKey });
      return mapModelo(data);
    },
    [clinicaId, qc, queryKey]
  );

  const duplicarModelo = useCallback(
    async (m: ModeloClinicoBiblioteca) => {
      return salvarModelo({
        codigoCatalogo: `${m.codigoCatalogo}-PERS-${Date.now().toString().slice(-3)}`,
        grupo: m.grupo,
        categoria: m.categoria,
        categoriaPersonalizada: m.categoriaPersonalizada || 'Meus Modelos',
        origemModelo: 'personalizado',
        codigoModeloBase: m.codigoModeloBase || m.codigoCatalogo,
        modoEmissaoPadrao: m.modoEmissaoPadrao || 'rapido',
        configVisual: m.configVisual || null,
        titulo: `${m.titulo} (Personalizado)`,
        subtitulo: m.subtitulo,
        palavrasChave: m.palavrasChave,
        corpoTemplate: m.corpoTemplate,
        blocoDeclaracao: m.blocoDeclaracao,
        camposVariaveis: m.camposVariaveis,
        sugestoesRevisao: m.sugestoesRevisao,
        exigeAssinaturaPaciente: m.exigeAssinaturaPaciente,
        permiteRecusaSemAssinatura: m.permiteRecusaSemAssinatura,
        bloqueiaRetroativo: m.bloqueiaRetroativo,
        referenciasNormativas: m.referenciasNormativas,
        isModeloInicial: false,
      });
    },
    [salvarModelo]
  );

  const restaurarPadraoOriginal = useCallback(
    async (m: ModeloClinicoBiblioteca) => {
      const original = obterModeloOriginalCatalogo(m.codigoModeloBase || m.codigoCatalogo);
      if (!original) {
        throw new Error('Este modelo não possui padrão original de biblioteca para restauração.');
      }
      return salvarModelo({
        id: m.id,
        codigoCatalogo: m.codigoCatalogo,
        grupo: original.grupo,
        categoria: original.categoria,
        categoriaPersonalizada: m.categoriaPersonalizada,
        origemModelo: m.isModeloInicial ? 'biblioteca' : 'personalizado',
        codigoModeloBase: original.codigoCatalogo,
        modoEmissaoPadrao: original.modoEmissaoPadrao || 'rapido',
        configVisual: {},
        titulo: m.isModeloInicial ? original.titulo : m.titulo,
        subtitulo: original.subtitulo,
        palavrasChave: original.palavrasChave,
        corpoTemplate: original.corpoTemplate,
        blocoDeclaracao: original.blocoDeclaracao,
        camposVariaveis: original.camposVariaveis,
        sugestoesRevisao: original.sugestoesRevisao,
        exigeAssinaturaPaciente: original.exigeAssinaturaPaciente,
        permiteRecusaSemAssinatura: original.permiteRecusaSemAssinatura,
        bloqueiaRetroativo: original.bloqueiaRetroativo,
        referenciasNormativas: original.referenciasNormativas,
        isModeloInicial: m.isModeloInicial,
      });
    },
    [salvarModelo]
  );

  const alternarFavorito = useCallback(
    async (id: string, favorito: boolean) => {
      if (!clinicaId) return;
      const { error } = await (supabase as any)
        .from('biblioteca_modelos_clinicos')
        .update({ favorito, atualizado_em: new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', clinicaId);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey });
    },
    [clinicaId, qc, queryKey]
  );

  const aprovarRevisao = useCallback(
    async (id: string, tipo: 'clinica' | 'juridica') => {
      if (!clinicaId) return;
      const nowIso = new Date().toISOString();
      const autor = user?.user_metadata?.nome || user?.email || 'Profissional';
      const patch =
        tipo === 'clinica'
          ? { status_revisao_clinica: 'aprovado_clinico', revisado_clinico_por: autor, revisado_clinico_em: nowIso }
          : { status_revisao_juridica: 'aprovado_juridico', revisado_juridico_por: autor, revisado_juridico_em: nowIso };
      const { error } = await (supabase as any)
        .from('biblioteca_modelos_clinicos')
        .update({ ...patch, atualizado_em: nowIso })
        .eq('id', id)
        .eq('user_id', clinicaId);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey });
    },
    [clinicaId, user, qc, queryKey]
  );

  const alternarArquivar = useCallback(
    async (id: string, arquivado: boolean) => {
      if (!clinicaId) return;
      const { error } = await (supabase as any)
        .from('biblioteca_modelos_clinicos')
        .update({ arquivado, atualizado_em: new Date().toISOString() })
        .eq('id', id)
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
    importarBibliotecaCompleta,
    salvarModelo,
    duplicarModelo,
    restaurarPadraoOriginal,
    alternarFavorito,
    aprovarRevisao,
    alternarArquivar,
  };
}

export function useCentralDocumentosClinicos(pacienteId?: string, enabled = true) {
  const { clinicaId, user } = useAuth();
  const qc = useQueryClient();
  const queryKey = ['documentos_clinicos_central', clinicaId, pacienteId || 'todos'] as const;

  const { data: documentos = [], isLoading, refetch } = useQuery<DocumentoClinicoCentral[]>({
    queryKey,
    enabled: enabled && Boolean(clinicaId),
    staleTime: 60 * 1000,
    queryFn: async () => {
      let q = (supabase as any)
        .from('documentos_clinicos_central')
        .select('*')
        .eq('user_id', clinicaId!)
        .order('criado_em', { ascending: false })
        .limit(120);
      if (pacienteId) q = q.eq('paciente_id', pacienteId);
      const { data, error } = await q;
      if (error) {
        console.error('[useCentralDocumentosClinicos] Erro:', error);
        return [];
      }
      return (data || []).map(mapDocumento);
    },
  });

  const invalidar = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ['documentos_clinicos_central', clinicaId] });
  }, [qc, clinicaId]);

  const salvarRascunho = useCallback(
    async (params: {
      id?: string;
      pacienteId: string;
      pacienteNome: string;
      grupo: GrupoDocumentoClinico;
      codigoCatalogo: string;
      titulo: string;
      modelosUtilizados: DocumentoClinicoCentral['modelosUtilizados'];
      dataProcedimento?: string | null;
      dataRetorno?: string | null;
      profissionalNome: string;
      profissionalCro?: string | null;
      procedimentosVinculados: DocumentoClinicoCentral['procedimentosVinculados'];
      variaveisPreenchidas: Record<string, string>;
      textoRenderizado: string;
      blocoDeclaracao: string;
      clinicaSnapshot: DocumentoClinicoCentral['clinicaSnapshot'];
      pacienteSnapshot: DocumentoClinicoCentral['pacienteSnapshot'];
      exigeAssinaturaPaciente: boolean;
      permiteRecusaSemAssinatura: boolean;
      revisaoClinicaConfirmada: boolean;
      status?: StatusDocumentoCentral;
      versao?: number;
      documentoAnteriorId?: string | null;
      prontuarioId?: string | null;
      sessaoId?: string | null;
      sessoesIds?: string[];
      atendimentoGrupoId?: string | null;
      tratamentoProcedimentoId?: string | null;
      etapaId?: string | null;
      orcamentoId?: string | null;
      modalidadeCiencia?: 'individual_etapa' | 'consolidada_sessao' | null;
      modoCriacao?: ModoCriacaoDocumento;
      configVisual?: ConfigVisualDocumento | null;
      origemPreenchimento?: Record<string, OrigemDadoCampo>;
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      const nowIso = new Date().toISOString();

      const variaveisComMeta: Record<string, string> = {
        ...params.variaveisPreenchidas,
        ...(params.modoCriacao ? { __modo_criacao: params.modoCriacao } : {}),
        ...(params.configVisual && Object.keys(params.configVisual).length > 0
          ? { __visual_doc: JSON.stringify(params.configVisual) }
          : {}),
        ...(params.origemPreenchimento && Object.keys(params.origemPreenchimento).length > 0
          ? { __origens_campos: JSON.stringify(params.origemPreenchimento) }
          : {}),
      };

      const v52ExtraCols = {
        modo_criacao: params.modoCriacao || 'modelo_existente',
        config_visual: params.configVisual || {},
        origem_preenchimento: params.origemPreenchimento || {},
      };

      if (params.id) {
        const updateBase = {
          titulo: params.titulo,
          modelos_utilizados: params.modelosUtilizados,
          status: params.status || (params.revisaoClinicaConfirmada ? 'assinatura_profissional_pendente' : 'rascunho'),
          data_procedimento: params.dataProcedimento || null,
          data_retorno: params.dataRetorno || null,
          profissional_nome: params.profissionalNome,
          profissional_cro: params.profissionalCro || null,
          procedimentos_vinculados: params.procedimentosVinculados,
          variaveis_preenchidas: variaveisComMeta,
          texto_renderizado: params.textoRenderizado,
          bloco_declaracao: params.blocoDeclaracao,
          clinica_snapshot: params.clinicaSnapshot,
          paciente_snapshot: params.pacienteSnapshot,
          revisao_clinica_confirmada: params.revisaoClinicaConfirmada,
          revisao_clinica_em: params.revisaoClinicaConfirmada ? nowIso : null,
          sessoes_ids: Array.from(
            new Set([...(params.sessoesIds || []), ...(params.sessaoId ? [params.sessaoId] : [])])
          ),
          atendimento_grupo_id: params.atendimentoGrupoId ?? undefined,
          atualizado_em: nowIso,
        };

        let res = await (supabase as any)
          .from('documentos_clinicos_central')
          .update({ ...updateBase, ...v52ExtraCols })
          .eq('id', params.id)
          .eq('user_id', clinicaId)
          .select('*')
          .single();
        if (res.error && isErroColunaInexistente(res.error)) {
          res = await (supabase as any)
            .from('documentos_clinicos_central')
            .update(updateBase)
            .eq('id', params.id)
            .eq('user_id', clinicaId)
            .select('*')
            .single();
        }
        if (res.error) throw res.error;
        await invalidar();
        return mapDocumento(res.data);
      }

      const codigo = gerarCodigoDocumentoCentral();
      const token = gerarTokenSeguroCentral();
      const expira = new Date(Date.now() + 90 * 86400000).toISOString();
      const cpfDigitos = String(params.pacienteSnapshot?.cpf || '').replace(/\D/g, '');
      const verificacaoHash =
        cpfDigitos.length >= 11 ? await calcularSha256Hex(`${codigo}:${cpfDigitos.slice(-4)}`) : null;

      const insertBase = {
        user_id: clinicaId,
        paciente_id: params.pacienteId,
        paciente_nome: params.pacienteNome,
        codigo_documento: codigo,
        versao: params.versao || 1,
        documento_anterior_id: params.documentoAnteriorId || null,
        grupo: params.grupo,
        codigo_catalogo: params.codigoCatalogo,
        titulo: params.titulo,
        modelos_utilizados: params.modelosUtilizados,
        status: params.status || (params.revisaoClinicaConfirmada ? 'assinatura_profissional_pendente' : 'rascunho'),
        data_emissao: hojeIsoMaceio(),
        data_procedimento: params.dataProcedimento || null,
        data_retorno: params.dataRetorno || null,
        profissional_nome: params.profissionalNome,
        profissional_cro: params.profissionalCro || null,
        procedimentos_vinculados: params.procedimentosVinculados,
        variaveis_preenchidas: variaveisComMeta,
        texto_renderizado: params.textoRenderizado,
        bloco_declaracao: params.blocoDeclaracao,
        clinica_snapshot: params.clinicaSnapshot,
        paciente_snapshot: params.pacienteSnapshot,
        exige_assinatura_paciente: params.exigeAssinaturaPaciente,
        permite_recusa_sem_assinatura: params.permiteRecusaSemAssinatura,
        revisao_clinica_confirmada: params.revisaoClinicaConfirmada,
        revisao_clinica_em: params.revisaoClinicaConfirmada ? nowIso : null,
        token_publico: token,
        token_expira_em: expira,
        verificacao_identidade_hash: verificacaoHash,
        prontuario_id: params.prontuarioId || null,
        sessao_id: params.sessaoId || params.sessoesIds?.[0] || null,
        sessoes_ids: Array.from(
          new Set([...(params.sessoesIds || []), ...(params.sessaoId ? [params.sessaoId] : [])])
        ),
        atendimento_grupo_id: params.atendimentoGrupoId || null,
        tratamento_procedimento_id: params.tratamentoProcedimentoId || null,
        etapa_id: params.etapaId || null,
        orcamento_id: params.orcamentoId || null,
        modalidade_ciencia: params.modalidadeCiencia || null,
        historico_eventos: [{ tipo: 'criado_rascunho', dataHora: nowIso }],
      };

      let res = await (supabase as any)
        .from('documentos_clinicos_central')
        .insert({ ...insertBase, ...v52ExtraCols })
        .select('*')
        .single();
      if (res.error && isErroColunaInexistente(res.error)) {
        res = await (supabase as any)
          .from('documentos_clinicos_central')
          .insert(insertBase)
          .select('*')
          .single();
      }
      if (res.error) throw res.error;
      await invalidar();
      return mapDocumento(res.data);
    },
    [clinicaId, invalidar]
  );

  const arquivarPdfDefinitivo = useCallback(
    async (doc: DocumentoClinicoCentral) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (doc.status !== 'concluido' && doc.status !== 'recusa_registrada') return doc;
      if (doc.pdfStoragePath) return doc;

      const pdfRes = await gerarCentralDocumentoClinicoPdf(doc);
      const safeCode = doc.codigoDocumento.replace(/[^A-Za-z0-9_-]/g, '');
      const storagePath = `central-clinica/${safeCode}/Documento_Clinico_${safeCode}_v${doc.versao}.pdf`;

      const { error: upErr } = await supabase.storage
        .from('documentos-pacientes')
        .upload(storagePath, pdfRes.blob, { contentType: 'application/pdf', upsert: false });
      if (upErr && !String(upErr.message || '').toLowerCase().includes('already exists')) throw upErr;

      let docClinicoId = doc.documentoClinicoArquivadoId || null;
      if (!docClinicoId) {
        const { data: insDoc } = await (supabase as any)
          .from('documentos_clinicos')
          .insert({
            user_id: clinicaId,
            paciente_id: doc.pacienteId,
            paciente_nome: doc.pacienteNome,
            tipo: 'documento_clinico_central',
            titulo: `${doc.titulo} (${doc.codigoDocumento} v${doc.versao})`,
            identificador: doc.codigoDocumento,
            dentista: doc.profissionalNome,
            assinado_em: doc.assinadoPacienteEm || doc.assinadoProfissionalEm,
            assinante_nome: doc.assinaturaPaciente?.assinanteNome || doc.profissionalNome,
            hash_integridade: doc.hashIntegridade,
            itens: {
              categoria: 'documento_clinico_central',
              centralDocumentoId: doc.id,
              grupo: doc.grupo,
              codigoCatalogo: doc.codigoCatalogo,
              codigoDocumento: doc.codigoDocumento,
              versao: doc.versao,
              pdfPath: storagePath,
              retencaoMinimaAte: doc.retencaoMinimaAte,
            },
          })
          .select('id')
          .maybeSingle();
        if (insDoc?.id) docClinicoId = insDoc.id;
      }

      const nowIso = new Date().toISOString();
      const { data, error } = await (supabase as any)
        .from('documentos_clinicos_central')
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
      return mapDocumento(data);
    },
    [clinicaId, invalidar]
  );

  const assinarProfissionalEEmitir = useCallback(
    async (params: {
      documento: DocumentoClinicoCentral;
      assinaturaData: string;
      assinanteNome: string;
      cro?: string | null;
      metodo: 'manual' | 'autorizada_automatica';
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (!params.documento.revisaoClinicaConfirmada) {
        throw new Error('Confirme a revisão clínica individualizada antes de emitir o documento.');
      }
      const nowIso = new Date().toISOString();
      const proximoStatus: StatusDocumentoCentral = params.documento.exigeAssinaturaPaciente
        ? 'assinatura_paciente_pendente'
        : 'concluido';

      const assinaturaProf = {
        assinaturaData: params.assinaturaData,
        assinanteNome: params.assinanteNome,
        cro: params.cro || params.documento.profissionalCro || null,
        dataHora: nowIso,
        metodo: params.metodo,
      };

      const hash = await calcularSha256Hex(
        JSON.stringify({
          codigo: params.documento.codigoDocumento,
          versao: params.documento.versao,
          grupo: params.documento.grupo,
          textoRenderizado: params.documento.textoRenderizado,
          blocoDeclaracao: params.documento.blocoDeclaracao,
          assinadoProfissionalEm: nowIso,
        })
      );

      const { data, error } = await (supabase as any)
        .from('documentos_clinicos_central')
        .update({
          status: proximoStatus,
          assinatura_profissional: assinaturaProf,
          assinado_profissional_em: nowIso,
          hash_integridade: hash,
          historico_eventos: [
            ...(params.documento.historicoEventos || []),
            { tipo: 'assinado_profissional', dataHora: nowIso, metodo: params.metodo, proximoStatus },
          ],
        })
        .eq('id', params.documento.id)
        .eq('user_id', clinicaId)
        .select('*')
        .single();
      if (error) throw error;
      const mapped = mapDocumento(data);
      if (proximoStatus === 'concluido') {
        try {
          return await arquivarPdfDefinitivo(mapped);
        } catch {
          await invalidar();
          return mapped;
        }
      }
      await invalidar();
      return mapped;
    },
    [clinicaId, arquivarPdfDefinitivo, invalidar]
  );

  /**
   * Emite documentos configurados como "sem_assinatura" (conclui imediatamente) ou
   * "somente_paciente" (gera link público / assinatura presencial sem exigir assinatura prévia da profissional).
   */
  const emitirSemAssinaturaProfissional = useCallback(
    async (params: {
      documento: DocumentoClinicoCentral;
      modo: 'sem_assinatura' | 'somente_paciente';
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (!params.documento.revisaoClinicaConfirmada) {
        throw new Error('Confirme a revisão antes de emitir o documento.');
      }
      const nowIso = new Date().toISOString();
      const proximoStatus: StatusDocumentoCentral =
        params.modo === 'sem_assinatura' ? 'concluido' : 'assinatura_paciente_pendente';

      const hash = await calcularSha256Hex(
        JSON.stringify({
          codigo: params.documento.codigoDocumento,
          versao: params.documento.versao,
          grupo: params.documento.grupo,
          modoAssinatura: params.modo,
          textoRenderizado: params.documento.textoRenderizado,
          blocoDeclaracao: params.documento.blocoDeclaracao,
          emitidoEm: nowIso,
        })
      );

      const { data, error } = await (supabase as any)
        .from('documentos_clinicos_central')
        .update({
          status: proximoStatus,
          hash_integridade: hash,
          historico_eventos: [
            ...(params.documento.historicoEventos || []),
            {
              tipo: params.modo === 'sem_assinatura' ? 'emitido_sem_assinatura' : 'emitido_somente_paciente',
              dataHora: nowIso,
              proximoStatus,
            },
          ],
        })
        .eq('id', params.documento.id)
        .eq('user_id', clinicaId)
        .select('*')
        .single();
      if (error) throw error;
      const mapped = mapDocumento(data);
      if (proximoStatus === 'concluido') {
        try {
          return await arquivarPdfDefinitivo(mapped);
        } catch {
          await invalidar();
          return mapped;
        }
      }
      await invalidar();
      return mapped;
    },
    [clinicaId, arquivarPdfDefinitivo, invalidar]
  );

  /**
   * Faz upload seguro de anexos (imagens ou PDF original preservado) para o bucket privado
   * `documentos-pacientes`, evitando armazenamento de Base64 pesado no banco de dados.
   */
  const uploadAssetPrivadoCentral = useCallback(
    async (file: File, subpasta: 'imagens' | 'originais' = 'imagens'): Promise<{ storagePath: string; signedUrl: string | null }> => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const storagePath = `central-clinica/${subpasta}/${clinicaId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('documentos-pacientes')
        .upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (upErr) throw upErr;
      const { data: signed } = await supabase.storage
        .from('documentos-pacientes')
        .createSignedUrl(storagePath, 3600);
      return { storagePath, signedUrl: signed?.signedUrl || null };
    },
    [clinicaId]
  );

  const assinarPacientePresencial = useCallback(
    async (params: {
      documento: DocumentoClinicoCentral;
      assinaturaData: string;
      assinanteNome: string;
      tipoAssinante: 'paciente' | 'representante_legal';
      representanteParentesco?: string | null;
      documentoNumero?: string | null;
    }) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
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
        nivelAssinaturaTecnico: 'simples_com_trilha_auditoria' as const,
      };
      const hash = await calcularSha256Hex(
        JSON.stringify({
          codigo: params.documento.codigoDocumento,
          versao: params.documento.versao,
          textoRenderizado: params.documento.textoRenderizado,
          assinadoProfissionalEm: params.documento.assinadoProfissionalEm,
          assinantePaciente: assinaturaPac.assinanteNome,
          assinadoPacienteEm: nowIso,
        })
      );
      const { data, error } = await (supabase as any)
        .from('documentos_clinicos_central')
        .update({
          status: 'concluido',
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
        .eq('status', 'assinatura_paciente_pendente')
        .select('*')
        .single();
      if (error) throw error;
      const assinado = mapDocumento(data);
      try {
        return await arquivarPdfDefinitivo(assinado);
      } catch {
        await invalidar();
        return assinado;
      }
    },
    [clinicaId, arquivarPdfDefinitivo, invalidar]
  );

  const registrarRecusaSemAssinatura = useCallback(
    async (doc: DocumentoClinicoCentral, motivo: string, contexto?: string) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (!motivo.trim()) throw new Error('Informe o motivo/circunstância da recusa.');
      const nowIso = new Date().toISOString();
      const recusaObj = {
        motivo: motivo.trim(),
        testemunhaOuContexto: contexto?.trim() || '',
        registradoPor: user?.user_metadata?.nome || user?.email || doc.profissionalNome,
        dataHora: nowIso,
      };
      const hash = await calcularSha256Hex(
        JSON.stringify({
          codigo: doc.codigoDocumento,
          versao: doc.versao,
          textoRenderizado: doc.textoRenderizado,
          recusa: recusaObj,
        })
      );
      const { data, error } = await (supabase as any)
        .from('documentos_clinicos_central')
        .update({
          status: 'recusa_registrada',
          recusa_registro: recusaObj,
          hash_integridade: hash,
          historico_eventos: [
            ...(doc.historicoEventos || []),
            { tipo: 'recusa_registrada_sem_assinatura', dataHora: nowIso },
          ],
        })
        .eq('id', doc.id)
        .eq('user_id', clinicaId)
        .select('*')
        .single();
      if (error) throw error;
      const mapped = mapDocumento(data);
      try {
        return await arquivarPdfDefinitivo(mapped);
      } catch {
        await invalidar();
        return mapped;
      }
    },
    [clinicaId, user, arquivarPdfDefinitivo, invalidar]
  );

  const criarNovaVersao = useCallback(
    async (docAnterior: DocumentoClinicoCentral) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      const nowIso = new Date().toISOString();
      const { error: subErr } = await (supabase as any)
        .from('documentos_clinicos_central')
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

      return salvarRascunho({
        pacienteId: docAnterior.pacienteId,
        pacienteNome: docAnterior.pacienteNome,
        grupo: docAnterior.grupo,
        codigoCatalogo: docAnterior.codigoCatalogo,
        titulo: docAnterior.titulo,
        modelosUtilizados: docAnterior.modelosUtilizados,
        dataProcedimento: docAnterior.dataProcedimento,
        dataRetorno: docAnterior.dataRetorno,
        profissionalNome: docAnterior.profissionalNome,
        profissionalCro: docAnterior.profissionalCro,
        procedimentosVinculados: docAnterior.procedimentosVinculados,
        variaveisPreenchidas: docAnterior.variaveisPreenchidas,
        textoRenderizado: docAnterior.textoRenderizado,
        blocoDeclaracao: docAnterior.blocoDeclaracao,
        clinicaSnapshot: docAnterior.clinicaSnapshot,
        pacienteSnapshot: docAnterior.pacienteSnapshot,
        exigeAssinaturaPaciente: docAnterior.exigeAssinaturaPaciente,
        permiteRecusaSemAssinatura: docAnterior.permiteRecusaSemAssinatura,
        revisaoClinicaConfirmada: false,
        status: 'rascunho',
        versao: docAnterior.versao + 1,
        documentoAnteriorId: docAnterior.id,
      });
    },
    [clinicaId, salvarRascunho]
  );

  const revogarLinkPublico = useCallback(
    async (doc: DocumentoClinicoCentral) => {
      if (!clinicaId) return;
      const nowIso = new Date().toISOString();
      const { error } = await (supabase as any)
        .from('documentos_clinicos_central')
        .update({
          token_revogado_em: nowIso,
          historico_eventos: [...(doc.historicoEventos || []), { tipo: 'token_revogado', dataHora: nowIso }],
        })
        .eq('id', doc.id)
        .eq('user_id', clinicaId);
      if (error) throw error;
      await invalidar();
    },
    [clinicaId, invalidar]
  );

  const cancelarDocumento = useCallback(
    async (doc: DocumentoClinicoCentral) => {
      if (!clinicaId) throw new Error('Clínica não identificada');
      if (doc.status === 'concluido' || doc.status === 'recusa_registrada') {
        throw new Error('Documentos formalizados são imutáveis; emita uma nova versão vinculada se necessário.');
      }
      const nowIso = new Date().toISOString();
      const { error } = await (supabase as any)
        .from('documentos_clinicos_central')
        .update({
          status: 'cancelado',
          token_revogado_em: nowIso,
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
    async (doc: DocumentoClinicoCentral) => {
      if (!clinicaId) return;
      const nowIso = new Date().toISOString();
      await (supabase as any)
        .from('documentos_clinicos_central')
        .update({
          compartilhado_whatsapp_em: nowIso,
          historico_eventos: [...(doc.historicoEventos || []), { tipo: 'compartilhado_whatsapp_acao', dataHora: nowIso }],
        })
        .eq('id', doc.id)
        .eq('user_id', clinicaId);
      await invalidar();
    },
    [clinicaId, invalidar]
  );

  return {
    documentos,
    isLoading,
    refetch,
    salvarRascunho,
    assinarProfissionalEEmitir,
    emitirSemAssinaturaProfissional,
    uploadAssetPrivadoCentral,
    assinarPacientePresencial,
    registrarRecusaSemAssinatura,
    arquivarPdfDefinitivo,
    criarNovaVersao,
    revogarLinkPublico,
    cancelarDocumento,
    registrarCompartilhamentoWhatsapp,
  };
}
