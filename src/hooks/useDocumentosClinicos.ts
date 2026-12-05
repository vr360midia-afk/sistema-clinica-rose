import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { broadcastTableChange } from '@/lib/queryClient';

export type DocumentoClinicoTipo = 'prescricao' | 'atestado' | 'contrato';

export interface DocumentoClinicoItem {
  nome: string;
  posologia?: string;
  quantidade?: string;
  [key: string]: any;
}

export interface DocumentoClinico {
  id: string;
  pacienteId?: string | null;
  pacienteNome?: string | null;
  tipo: DocumentoClinicoTipo;
  titulo: string;
  conteudo?: string | null;
  itens: any;
  orcamentoId?: string | null;
  contratoId?: string | null;
  identificador?: string | null;
  status?: string | null;
  pdfPath?: string | null;
  diasAfastamento?: number | null;
  cid?: string | null;
  dentista?: string | null;
  assinaturaId?: string | null;
  assinaturaData?: string | null;
  assinanteNome?: string | null;
  assinadoEm?: Date | null;
  cfoLinkValidacao?: string | null;
  cfoCodigoValidacao?: string | null;
  cfoEmitidoEm?: Date | null;
  criadoEm: Date;
  /** Versionamento de contratos (itens.versao / itens.contratoAnteriorId) */
  versao?: number;
  contratoAnteriorId?: string | null;
  /** Versões anteriores (históricas e imutáveis) da versão vigente, da mais recente para a mais antiga */
  versoesAnteriores?: DocumentoClinico[];
}

const parseJsonField = (field: any) => {
  if (typeof field === 'string') {
    try {
      return JSON.parse(field);
    } catch (_) {
      return field;
    }
  }
  return field;
};

const rowToDoc = (row: any): DocumentoClinico => {
  const parsedItens = parseJsonField(row.itens);
  const snap = (parsedItens && typeof parsedItens === 'object') ? parsedItens : {};
  return {
    id: row.id,
    pacienteId: row.paciente_id || snap.pacienteId,
    pacienteNome: row.paciente_nome || snap.pacienteNome || snap.paciente?.nome,
    tipo: row.tipo,
    titulo: row.titulo,
    conteudo: row.conteudo,
    itens: parsedItens || [],
    orcamentoId: row.orcamento_id || snap.orcamentoId || null,
    contratoId: snap.contratoId || (row.tipo === 'contrato' ? row.id : null),
    identificador: snap.contratoId || row.identificador || (row.tipo === 'contrato' ? row.id : null),
    status: row.status || snap.status || null,
    pdfPath: row.pdf_path || snap.pdfPath || null,
    diasAfastamento: row.dias_afastamento,
    cid: row.cid,
    dentista: row.dentista || snap.clinica?.dentistaResponsavel,
    assinaturaId: row.assinatura_id,
    assinaturaData: row.assinatura_data,
    assinanteNome: row.assinante_nome,
    assinadoEm: row.assinado_em
      ? new Date(row.assinado_em)
      : (snap.assinaturaPaciente?.dataHora ? new Date(snap.assinaturaPaciente.dataHora) : null),
    cfoLinkValidacao: row.cfo_link_validacao ?? null,
    cfoCodigoValidacao: row.cfo_codigo_validacao ?? null,
    cfoEmitidoEm: row.cfo_emitido_em ? new Date(row.cfo_emitido_em) : null,
    criadoEm: new Date(row.criado_em),
    versao: Number(snap.versao) || 1,
    contratoAnteriorId: row.tipo === 'contrato' ? (snap.contratoAnteriorId || null) : null,
  };
};

/**
 * Agrupa as versões de contratos: retorna somente a versão VIGENTE de cada cadeia
 * (a que não foi substituída por outra via itens.contratoAnteriorId) e anexa as versões
 * anteriores em `versoesAnteriores`, preservadas como histórico identificável.
 */
export const agruparVersoesContrato = (docs: DocumentoClinico[]): DocumentoClinico[] => {
  const porId = new Map(docs.map((d) => [d.id, d]));
  const substituidos = new Set(
    docs
      .filter((d) => d.tipo === 'contrato' && d.contratoAnteriorId && d.contratoAnteriorId !== d.id)
      .map((d) => String(d.contratoAnteriorId))
  );
  return docs
    .filter((d) => !(d.tipo === 'contrato' && substituidos.has(d.id)))
    .map((d) => {
      // Preserva versões arquivadas em itens.versoesAnteriores (retificação in-place)
      const versoesInPlace: DocumentoClinico[] = Array.isArray(d.itens?.versoesAnteriores)
        ? d.itens.versoesAnteriores.map((v: any, idx: number) => ({
            id: `${d.id}_v_${v.versao || idx}`,
            pacienteId: d.pacienteId,
            tipo: 'contrato' as DocumentoClinicoTipo,
            titulo: `${d.titulo} (Versão ${v.versao || 'anterior'})`,
            conteudo: v.conteudoHtml || null,
            itens: v,
            criadoEm: v.substituidoEm ? new Date(v.substituidoEm) : d.criadoEm,
            versao: Number(v.versao) || 1,
            assinadoEm: null,
          }))
        : [];

      if (d.tipo !== 'contrato' || !d.contratoAnteriorId || d.contratoAnteriorId === d.id) {
        return versoesInPlace.length > 0 ? { ...d, versoesAnteriores: versoesInPlace } : d;
      }

      const anteriores: DocumentoClinico[] = [...versoesInPlace];
      let ant = porId.get(String(d.contratoAnteriorId));
      const vistos = new Set<string>([d.id]);
      while (ant && !vistos.has(ant.id)) {
        vistos.add(ant.id);
        anteriores.push(ant);
        ant = ant.contratoAnteriorId && ant.contratoAnteriorId !== ant.id ? porId.get(String(ant.contratoAnteriorId)) : undefined;
      }
      return { ...d, versoesAnteriores: anteriores };
    });
};

const isUuid = (val: unknown): val is string =>
  typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

export interface UseDocumentosClinicosOptions {
  pageSize?: number;
  searchTerm?: string;
}

const sanitizePostgrestSearch = (raw: string) =>
  raw.trim().replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim();

export const useDocumentosClinicos = (
  pacienteId?: string,
  options?: UseDocumentosClinicosOptions
) => {
  const { user, clinicaId } = useAuth();
  const qc = useQueryClient();
  const scopeId = clinicaId || user?.id || null;
  const pageSize = Math.max(10, options?.pageSize ?? (pacienteId ? 50 : 100));
  const searchClean = sanitizePostgrestSearch(options?.searchTerm || '');
  const [limit, setLimit] = useState<number>(pageSize);

  useEffect(() => {
    setLimit(pageSize);
  }, [pacienteId, pageSize, searchClean]);

  const queryKey = useMemo(
    () => ['documentos_clinicos', scopeId, pacienteId || 'all', limit, searchClean] as const,
    [scopeId, pacienteId, limit, searchClean]
  );

  const { data: queryResult, isLoading: loading, isFetching } = useQuery<{
    docs: DocumentoClinico[];
    rawCount: number;
    totalCount: number;
  }>({
    queryKey,
    enabled: Boolean(user && scopeId),
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      // Listagens globais sem pacienteId omitem a coluna pesada `conteudo` (HTML completo)
      // para evitar transferência de dezenas de MB; fichas de um paciente específico
      // carregam sob demanda com paginação ilimitada (50/100 por página + busca no servidor).
      const selectCols = pacienteId
        ? 'id,paciente_id,paciente_nome,tipo,titulo,conteudo,itens,identificador,dentista,assinado_em,assinante_nome,assinatura_data,assinatura_id,dias_afastamento,cid,cfo_link_validacao,cfo_codigo_validacao,cfo_emitido_em,criado_em,atualizado_em,hash_integridade'
        : 'id,paciente_id,paciente_nome,tipo,titulo,identificador,dentista,assinado_em,assinante_nome,criado_em,atualizado_em,hash_integridade';

      const buildBaseQuery = () => {
        let q = supabase
          .from('documentos_clinicos')
          .select(selectCols, { count: 'exact' })
          .order('criado_em', { ascending: false });

        if (pacienteId) {
          if (isUuid(pacienteId)) {
            q = q.or(`paciente_id.eq.${pacienteId},itens->>pacienteId.eq.${pacienteId}`);
          } else {
            q = q.filter('itens->>pacienteId', 'eq', pacienteId);
          }
        }

        if (searchClean) {
          q = q.or(
            `titulo.ilike.%${searchClean}%,identificador.ilike.%${searchClean}%,paciente_nome.ilike.%${searchClean}%`
          );
        }
        return q;
      };

      // Busca em lotes de até 1000 linhas (respeitando limite PostgREST) até atingir `limit` solicitado
      const allRows: any[] = [];
      let totalCount = 0;
      let offset = 0;
      const chunkMax = 1000;

      while (offset < limit) {
        const end = Math.min(offset + chunkMax - 1, limit - 1);
        const { data, error, count } = await buildBaseQuery().range(offset, end);
        if (error) {
          console.error('Erro ao carregar documentos clínicos:', error);
          break;
        }
        if (typeof count === 'number') totalCount = count;
        const batch = data || [];
        allRows.push(...batch);
        if (batch.length < end - offset + 1) break;
        offset += batch.length;
      }

      if (totalCount < allRows.length) totalCount = allRows.length;

      return {
        docs: agruparVersoesContrato(allRows.map(rowToDoc)),
        rawCount: allRows.length,
        totalCount,
      };
    },
  });

  const documentos = queryResult?.docs ?? [];
  const totalCount = queryResult?.totalCount ?? documentos.length;
  const loadedCount = queryResult?.rawCount ?? documentos.length;
  const hasMore = loadedCount < totalCount;

  const loadMore = useCallback(() => {
    setLimit((prev) => prev + pageSize);
  }, [pageSize]);

  const carregarTodos = useCallback(() => {
    setLimit((prev) => Math.max(totalCount || prev + pageSize, prev + pageSize));
  }, [totalCount, pageSize]);

  const load = useCallback(async () => {
    if (!scopeId) return;
    await qc.invalidateQueries({ queryKey: ['documentos_clinicos', scopeId] });
    broadcastTableChange('documentos_clinicos', scopeId);
  }, [qc, scopeId]);

  const carregarDocumentoCompleto = useCallback(async (id: string): Promise<DocumentoClinico | null> => {
    if (!id) return null;
    const { data, error } = await supabase
      .from('documentos_clinicos')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) {
      if (error) console.error('Erro ao carregar documento completo:', error);
      return null;
    }
    return rowToDoc(data);
  }, []);

  const salvarDocumento = async (doc: Partial<DocumentoClinico>) => {
    if (!user) return null;
    const rawPacienteId = doc.pacienteId ?? pacienteId ?? null;
    const safePacienteId = isUuid(rawPacienteId) ? rawPacienteId : null;
    const effectiveUserId = clinicaId || user.id;

    // Preserva pacienteId dentro do payload JSON de itens caso não seja UUID nativo
    let safeItens: any = doc.itens || [];
    if (rawPacienteId && !Array.isArray(safeItens) && typeof safeItens === 'object') {
      safeItens = { ...safeItens, pacienteId: rawPacienteId };
    }

    // Se for contrato e doc.id não estiver definido, verifica se já existe registro prévio
    // para a mesma emissão e paciente, evitando duplicação indevida de registros
    if (doc.tipo === 'contrato' && !doc.id) {
      const targetIdentificador = (((doc as any).identificador || (doc.itens as any)?.contratoId || '')).trim();
      if (targetIdentificador && safePacienteId) {
        const idUpper = targetIdentificador.toUpperCase();
        try {
          const { data: existingContract } = await supabase
            .from('documentos_clinicos')
            .select('id')
            .eq('tipo', 'contrato')
            .eq('paciente_id', safePacienteId)
            .or(`identificador.eq.${targetIdentificador},identificador.eq.${idUpper},itens->>contratoId.eq.${targetIdentificador},itens->>contratoId.eq.${idUpper}`)
            .order('criado_em', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (existingContract?.id) {
            doc.id = existingContract.id;
          }
        } catch (_) {}
      }
    }

    const payload: any = {
      user_id: effectiveUserId,
      paciente_id: safePacienteId,
      paciente_nome: doc.pacienteNome ?? null,
      tipo: doc.tipo || 'prescricao',
      titulo: doc.titulo || (doc.tipo === 'atestado' ? 'Atestado odontológico' : doc.tipo === 'contrato' ? 'Contrato de prestação de serviços' : 'Prescrição odontológica'),
      conteudo: doc.conteudo || null,
      itens: safeItens as never,
      dias_afastamento: doc.diasAfastamento ?? null,
      cid: doc.cid || null,
      dentista: doc.dentista || null,
      ...((doc as any).identificador || safeItens?.contratoId ? { identificador: (doc as any).identificador || safeItens?.contratoId } : {}),
    };

    let { data, error } = doc.id
      ? await supabase.from('documentos_clinicos').update(payload).eq('id', doc.id).select().single()
      : await supabase.from('documentos_clinicos').insert(payload).select().single();

    // Se falhou por violação de RLS (42501) com clinica_id, tenta novamente usando user.id direto da sessão
    if (error && (error.code === '42501' || error.message?.includes('policy')) && effectiveUserId !== user.id) {
      console.warn('[useDocumentosClinicos] RLS falhou com clinica_id, tentando com user.id da sessão...', error);
      const retryPayload = { ...payload, user_id: user.id };
      const retry = await supabase.from('documentos_clinicos').insert(retryPayload).select().single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.error('[useDocumentosClinicos] Erro ao salvar documento:', error);
      toast.error('Erro ao salvar documento: ' + (error.message || 'Verifique a conexão'));
      return null;
    }
    toast.success('Documento salvo');
    await load();
    return rowToDoc(data);
  };

  const registrarAssinatura = async (
    id: string,
    params: { assinaturaData: string; assinanteNome: string; assinaturaId?: string | null }
  ) => {
    const { error } = await supabase
      .from('documentos_clinicos')
      .update({
        assinatura_data: new Date().toISOString(),
        assinante_nome: params.assinanteNome,
        assinatura_id: params.assinaturaId || null,
        assinado_em: new Date().toISOString(),
      })
      .eq('id', id);
    if (error) {
      console.error(error);
      toast.error('Erro ao salvar assinatura');
      return false;
    }
    toast.success('Documento assinado digitalmente');
    await load();
    return true;
  };

  const registrarCfo = async (
    id: string,
    params: { link?: string | null; codigo?: string | null }
  ) => {
    const { error } = await supabase
      .from('documentos_clinicos')
      .update({
        cfo_link_validacao: params.link || null,
        cfo_codigo_validacao: params.codigo || null,
        cfo_emitido_em: params.link || params.codigo ? new Date().toISOString() : null,
      })
      .eq('id', id);
    if (error) {
      console.error(error);
      toast.error('Erro ao salvar dados do CFO');
      return false;
    }
    toast.success('Prescrição do CFO vinculada ao documento');
    await load();
    return true;
  };

  const deleteDocumento = async (id: string) => {
    const { error } = await supabase.from('documentos_clinicos').delete().eq('id', id);
    if (error) {
      toast.error('Erro ao remover documento');
      return;
    }
    toast.success('Documento removido');
    await load();
  };

  return {
    documentos,
    loading,
    isFetching,
    totalCount,
    loadedCount,
    hasMore,
    loadMore,
    carregarTodos,
    salvarDocumento,
    registrarAssinatura,
    registrarCfo,
    deleteDocumento,
    carregarDocumentoCompleto,
    reload: load,
  };
};

