-- =============================================================================
-- V4.5.0 — MIGRATION ADITIVA: INTEGRAÇÃO INTELIGENTE FICHA CLÍNICA, PRONTUÁRIO,
-- ORÇAMENTO, CONTRATO, ETAPAS, SESSÕES, AGENDA E DOCUMENTOS CLÍNICOS
--
-- 100% ADITIVA e compatível com todos os registros históricos existentes.
-- NÃO exclui colunas/tabelas, NÃO modifica documentos assinados, NÃO gera
-- lançamentos financeiros automáticos e preserva RLS + isolamento multi-clínica.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. tratamentos_procedimentos — suporta procedimentos SEM valor/orçamento,
--    etapas personalizadas, progresso objetivo, vínculo de proposta/contrato e
--    histórico de Lentes & Restaurações por elemento dentário.
-- -----------------------------------------------------------------------------
ALTER TABLE public.tratamentos_procedimentos
  ALTER COLUMN orcamento_id DROP NOT NULL,
  ALTER COLUMN item_orcamento_index DROP NOT NULL,
  ALTER COLUMN valor_aprovado DROP NOT NULL;

ALTER TABLE public.tratamentos_procedimentos
  ADD COLUMN IF NOT EXISTS proposta_aprovada_id TEXT,
  ADD COLUMN IF NOT EXISTS plano_titulo TEXT,
  ADD COLUMN IF NOT EXISTS item_contratado_uid TEXT,
  ADD COLUMN IF NOT EXISTS origem_clinica TEXT NOT NULL DEFAULT 'orcamento_aprovado',
  ADD COLUMN IF NOT EXISTS tipo_valor TEXT NOT NULL DEFAULT 'contratado',
  ADD COLUMN IF NOT EXISTS elementos_dentarios TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS regiao TEXT,
  ADD COLUMN IF NOT EXISTS quantidade_realizada INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS data_aprovacao TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS etapas JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS divergencia_contrato JSONB,
  ADD COLUMN IF NOT EXISTS condicao_lente_restauracao JSONB;

ALTER TABLE public.tratamentos_procedimentos
  DROP CONSTRAINT IF EXISTS tratamentos_procedimentos_status_check;

ALTER TABLE public.tratamentos_procedimentos
  ADD CONSTRAINT tratamentos_procedimentos_status_check
  CHECK (
    status = ANY (ARRAY[
      'nao_iniciado'::text,
      'em_tratamento'::text,
      'parcialmente_realizado'::text,
      'pausado'::text,
      'suspenso'::text,
      'concluido'::text,
      'cancelado'::text,
      'pre_existente'::text
    ])
  );

ALTER TABLE public.tratamentos_procedimentos
  DROP CONSTRAINT IF EXISTS tratamentos_procedimentos_valor_aprovado_check;

ALTER TABLE public.tratamentos_procedimentos
  ADD CONSTRAINT tratamentos_procedimentos_valor_aprovado_check
  CHECK (valor_aprovado IS NULL OR valor_aprovado >= 0);

ALTER TABLE public.tratamentos_procedimentos
  DROP CONSTRAINT IF EXISTS tratamentos_procedimentos_tipo_valor_check;

ALTER TABLE public.tratamentos_procedimentos
  ADD CONSTRAINT tratamentos_procedimentos_tipo_valor_check
  CHECK (
    tipo_valor = ANY (ARRAY[
      'nao_informado'::text,
      'gratuito'::text,
      'contratado'::text,
      'adicional_cobrado'::text
    ])
  );

CREATE INDEX IF NOT EXISTS idx_trat_proc_paciente_orcamento
  ON public.tratamentos_procedimentos (paciente_id, orcamento_id);

CREATE INDEX IF NOT EXISTS idx_trat_proc_clinica_status
  ON public.tratamentos_procedimentos (clinica_id, status);

-- -----------------------------------------------------------------------------
-- 2. tratamento_sessoes — controle completo de múltiplas sessões e ciência
-- -----------------------------------------------------------------------------
ALTER TABLE public.tratamento_sessoes
  ADD COLUMN IF NOT EXISTS prontuario_id UUID REFERENCES public.prontuarios(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS etapa_id TEXT,
  ADD COLUMN IF NOT EXISTS etapas_executadas JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS procedimentos_realizados_detalhes JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS quantidade_realizada INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS elementos_dentarios TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS regiao TEXT,
  ADD COLUMN IF NOT EXISTS profissional_cro TEXT,
  ADD COLUMN IF NOT EXISTS tecnicas TEXT,
  ADD COLUMN IF NOT EXISTS materiais TEXT,
  ADD COLUMN IF NOT EXISTS anestesia TEXT,
  ADD COLUMN IF NOT EXISTS evolucao_clinica TEXT,
  ADD COLUMN IF NOT EXISTS intercorrencias TEXT,
  ADD COLUMN IF NOT EXISTS condutas TEXT,
  ADD COLUMN IF NOT EXISTS orientacoes_fornecidas TEXT,
  ADD COLUMN IF NOT EXISTS proximo_atendimento DATE,
  ADD COLUMN IF NOT EXISTS documento_ciencia_id UUID,
  ADD COLUMN IF NOT EXISTS modalidade_assinatura TEXT,
  ADD COLUMN IF NOT EXISTS status_assinatura_doc TEXT NOT NULL DEFAULT 'documento_nao_emitido';

CREATE INDEX IF NOT EXISTS idx_trat_sessoes_prontuario
  ON public.tratamento_sessoes (prontuario_id)
  WHERE prontuario_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_trat_sessoes_paciente_data
  ON public.tratamento_sessoes (paciente_id, data_realizada DESC NULLS LAST);

-- -----------------------------------------------------------------------------
-- 3. prontuarios — atendimento estruturado vinculado a consulta, plano e sessões
-- -----------------------------------------------------------------------------
ALTER TABLE public.prontuarios
  ADD COLUMN IF NOT EXISTS consulta_id UUID REFERENCES public.consultas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS orcamento_id UUID REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS profissional_nome TEXT,
  ADD COLUMN IF NOT EXISTS profissional_cro TEXT,
  ADD COLUMN IF NOT EXISTS elementos_dentarios TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS regiao TEXT,
  ADD COLUMN IF NOT EXISTS tecnicas TEXT,
  ADD COLUMN IF NOT EXISTS materiais TEXT,
  ADD COLUMN IF NOT EXISTS anestesia TEXT,
  ADD COLUMN IF NOT EXISTS intercorrencias TEXT,
  ADD COLUMN IF NOT EXISTS condutas TEXT,
  ADD COLUMN IF NOT EXISTS orientacoes TEXT,
  ADD COLUMN IF NOT EXISTS proximo_atendimento DATE,
  ADD COLUMN IF NOT EXISTS etapas_executadas JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sessoes_vinculadas_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS documento_ciencia_id UUID,
  ADD COLUMN IF NOT EXISTS restauracoes_preexistentes JSONB;

CREATE INDEX IF NOT EXISTS idx_prontuarios_paciente_data
  ON public.prontuarios (paciente_id, data DESC);

-- -----------------------------------------------------------------------------
-- 4. consultas — vínculo opcional com plano de tratamento, procedimento e etapa
-- -----------------------------------------------------------------------------
ALTER TABLE public.consultas
  ADD COLUMN IF NOT EXISTS orcamento_id UUID REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tratamento_procedimento_id UUID REFERENCES public.tratamentos_procedimentos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS etapa_id TEXT,
  ADD COLUMN IF NOT EXISTS sessao_prevista_numero INTEGER;

-- -----------------------------------------------------------------------------
-- 5. documentos_clinicos_central — referências únicas (sem duplicar PDF/cópias)
-- -----------------------------------------------------------------------------
ALTER TABLE public.documentos_clinicos_central
  ADD COLUMN IF NOT EXISTS prontuario_id UUID REFERENCES public.prontuarios(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sessao_id UUID REFERENCES public.tratamento_sessoes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tratamento_procedimento_id UUID REFERENCES public.tratamentos_procedimentos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS etapa_id TEXT,
  ADD COLUMN IF NOT EXISTS orcamento_id UUID REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS modalidade_ciencia TEXT;

CREATE INDEX IF NOT EXISTS idx_docs_central_prontuario
  ON public.documentos_clinicos_central (prontuario_id)
  WHERE prontuario_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_docs_central_sessao
  ON public.documentos_clinicos_central (sessao_id)
  WHERE sessao_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 6. Modelos reutilizáveis opcionais de etapas (Seção 8) com RLS multi-clínica
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tratamento_modelos_etapas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  nome TEXT NOT NULL,
  categoria TEXT,
  etapas JSONB NOT NULL DEFAULT '[]'::jsonb,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.tratamento_modelos_etapas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tratamento_modelos_etapas FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tratamento_modelos_etapas TO authenticated;
GRANT ALL ON public.tratamento_modelos_etapas TO service_role;

DROP POLICY IF EXISTS "trat_modelos_etapas_select" ON public.tratamento_modelos_etapas;
CREATE POLICY "trat_modelos_etapas_select" ON public.tratamento_modelos_etapas
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.equipe e
      WHERE e.usuario_id = auth.uid() AND e.clinica_id = tratamento_modelos_etapas.user_id
    )
  );

DROP POLICY IF EXISTS "trat_modelos_etapas_write" ON public.tratamento_modelos_etapas;
CREATE POLICY "trat_modelos_etapas_write" ON public.tratamento_modelos_etapas
  FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.equipe e
      WHERE e.usuario_id = auth.uid() AND e.clinica_id = tratamento_modelos_etapas.user_id
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.equipe e
      WHERE e.usuario_id = auth.uid() AND e.clinica_id = tratamento_modelos_etapas.user_id
    )
  );

-- -----------------------------------------------------------------------------
-- 7. RPC idempotente aprimorada: sincronizar_procedimentos_orcamento (V4.5.0)
--    - Lê exclusivamente os itens da proposta efetivamente aprovada
--    - Vincula procedimentos pré-existentes da Ficha Clínica por ID explícito
--      (item.tratamento_procedimento_id) sem sobrescrever dados clínicos
--    - Não importa propostas alternativas não aprovadas nem duplica por formas
--      de pagamento
--    - Atualiza contrato_id e registra divergência se contrato divergir
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sincronizar_procedimentos_orcamento(
  p_orcamento_id UUID,
  p_usuario_id UUID,
  p_usuario_nome TEXT DEFAULT 'Profissional'::text,
  p_indices_selecionados INTEGER[] DEFAULT NULL::integer[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_orc RECORD;
  v_itens JSONB;
  v_item JSONB;
  v_idx INTEGER := 0;
  v_importados INTEGER := 0;
  v_vinculados INTEGER := 0;
  v_ignorados INTEGER := 0;
  v_nome_item TEXT;
  v_valor_item NUMERIC;
  v_qtd_item INTEGER;
  v_proc_id UUID;
  v_trat_existente_id UUID;
  v_clinica_id UUID;
  v_novo_id UUID;
  v_eh_financeiro BOOLEAN;
  v_proposta_id TEXT;
  v_elementos TEXT[];
  v_regiao TEXT;
  v_uid_item TEXT;
  v_contrato_valor NUMERIC;
  v_divergencia JSONB := NULL;
BEGIN
  -- 1. Validação de autenticação e isolamento multi-clínica
  IF auth.uid() IS NOT NULL AND auth.role() <> 'service_role' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = p_orcamento_id
        AND (
          o.user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.equipe e
            WHERE e.usuario_id = auth.uid()
              AND (
                e.clinica_id = o.user_id
                OR e.clinica_id = (SELECT e2.clinica_id FROM public.equipe e2 WHERE e2.usuario_id = o.user_id LIMIT 1)
              )
          )
        )
    ) THEN
      RAISE EXCEPTION 'Acesso negado: usuário não possui permissão para o orçamento %', p_orcamento_id;
    END IF;
  END IF;

  -- 2. Busca o orçamento aprovado
  SELECT
    id, user_id, paciente_id, contrato_id, status, titulo, total, valor_total,
    itens, condicao_escolhida, snapshot_aprovacao, aprovado_em
  INTO v_orc
  FROM public.orcamentos
  WHERE id = p_orcamento_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não localizado: %', p_orcamento_id;
  END IF;

  IF v_orc.status <> 'aprovado' THEN
    RAISE EXCEPTION 'Apenas orçamentos aprovados geram procedimentos na Ficha Clínica. Status atual: %', v_orc.status;
  END IF;

  SELECT COALESCE(e.clinica_id, v_orc.user_id) INTO v_clinica_id
  FROM public.equipe e
  WHERE e.usuario_id = COALESCE(p_usuario_id, v_orc.user_id)
  LIMIT 1;
  IF v_clinica_id IS NULL THEN
    v_clinica_id := v_orc.user_id;
  END IF;

  v_proposta_id := COALESCE(
    v_orc.snapshot_aprovacao ->> 'proposta_id',
    v_orc.snapshot_aprovacao ->> 'propostaId',
    v_orc.condicao_escolhida ->> 'proposta_id',
    v_orc.condicao_escolhida ->> 'id',
    'proposta_principal'
  );

  -- Seleciona exclusivamente os itens da proposta aprovada (snapshot_aprovacao.itens -> orcamentos.itens)
  IF jsonb_typeof(v_orc.snapshot_aprovacao -> 'itens') = 'array'
     AND jsonb_array_length(v_orc.snapshot_aprovacao -> 'itens') > 0 THEN
    v_itens := v_orc.snapshot_aprovacao -> 'itens';
  ELSIF jsonb_typeof(v_orc.itens) = 'array' THEN
    v_itens := v_orc.itens;
  ELSE
    v_itens := '[]'::jsonb;
  END IF;

  -- Verifica eventual divergência entre valor do orçamento aprovado e valor do contrato vinculado
  IF v_orc.contrato_id IS NOT NULL THEN
    SELECT valor_total INTO v_contrato_valor
    FROM public.documentos_clinicos
    WHERE (id::text = v_orc.contrato_id OR identificador = v_orc.contrato_id)
      AND tipo = 'contrato'
    LIMIT 1;

    IF v_contrato_valor IS NOT NULL
       AND ABS(COALESCE(v_contrato_valor, 0) - COALESCE(v_orc.total, v_orc.valor_total, 0)) > 0.05 THEN
      v_divergencia := jsonb_build_object(
        'tipo', 'divergencia_valor_orcamento_contrato',
        'valor_orcamento', COALESCE(v_orc.total, v_orc.valor_total, 0),
        'valor_contrato', v_contrato_valor,
        'contrato_id', v_orc.contrato_id,
        'detectado_em', now()
      );
    END IF;
  END IF;

  -- 3. Itera sobre os itens da proposta efetivamente aprovada
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_itens)
  LOOP
    v_idx := v_idx + 1;
    v_nome_item := COALESCE(TRIM(v_item ->> 'nome'), '');
    v_valor_item := COALESCE(NULLIF(v_item ->> 'valor', '')::numeric, 0);
    v_qtd_item := GREATEST(COALESCE(NULLIF(v_item ->> 'quantidade', '')::numeric::integer, 1), 1);

    BEGIN
      v_proc_id := NULLIF(v_item ->> 'procedimento_id', '')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_proc_id := NULL;
    END;

    BEGIN
      v_trat_existente_id := COALESCE(
        NULLIF(v_item ->> 'tratamento_procedimento_id', '')::uuid,
        NULLIF(v_item ->> 'ficha_procedimento_id', '')::uuid
      );
    EXCEPTION WHEN OTHERS THEN
      v_trat_existente_id := NULL;
    END;

    v_uid_item := COALESCE(NULLIF(v_item ->> 'uid', ''), v_orc.id::text || ':' || v_idx::text);
    v_regiao := NULLIF(TRIM(COALESCE(v_item ->> 'regiao', v_item ->> 'dente', '')), '');

    -- Extrai elementos dentários (do array explícito ou da nomenclatura do item)
    IF jsonb_typeof(v_item -> 'elementos_dentarios') = 'array' THEN
      SELECT COALESCE(array_agg(elem), '{}'::text[]) INTO v_elementos
      FROM jsonb_array_elements_text(v_item -> 'elementos_dentarios') AS elem;
    ELSIF jsonb_typeof(v_item -> 'dentes') = 'array' THEN
      SELECT COALESCE(array_agg(elem), '{}'::text[]) INTO v_elementos
      FROM jsonb_array_elements_text(v_item -> 'dentes') AS elem;
    ELSE
      SELECT COALESCE(array_agg(DISTINCT m[1]), '{}'::text[]) INTO v_elementos
      FROM regexp_matches(v_nome_item, '\m(1[1-8]|2[1-8]|3[1-8]|4[1-8]|5[1-5]|6[1-5]|7[1-5]|8[1-5])\M', 'g') AS m;
    END IF;

    IF p_indices_selecionados IS NOT NULL THEN
      IF NOT (v_idx = ANY(p_indices_selecionados)) THEN
        v_ignorados := v_ignorados + 1;
        CONTINUE;
      END IF;
    ELSE
      v_eh_financeiro := (
        v_nome_item = ''
        OR v_nome_item ~* '^(taxa|juros|acréscimo|acrescimo|desconto|maquininha|máquina|maquina|maquineta|parcelamento|cartão|cartao|ajuste\s+financeiro|tarifa|estorno)'
        OR v_valor_item < 0
      );
      IF v_eh_financeiro THEN
        v_ignorados := v_ignorados + 1;
        CONTINUE;
      END IF;
    END IF;

    -- 4A. Se o item originou-se de um registro pré-existente na Ficha Clínica (ID explícito),
    --     apenas VINCULA sem duplicar nem sobrescrever informações clínicas!
    IF v_trat_existente_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.tratamentos_procedimentos tp
      WHERE tp.id = v_trat_existente_id AND tp.paciente_id = v_orc.paciente_id
    ) THEN
      UPDATE public.tratamentos_procedimentos
      SET
        orcamento_id = COALESCE(orcamento_id, v_orc.id),
        item_orcamento_index = COALESCE(item_orcamento_index, v_idx),
        contrato_id = COALESCE(v_orc.contrato_id, contrato_id),
        proposta_aprovada_id = COALESCE(proposta_aprovada_id, v_proposta_id),
        plano_titulo = COALESCE(plano_titulo, NULLIF(v_orc.titulo, '')),
        item_contratado_uid = COALESCE(item_contratado_uid, v_uid_item),
        valor_aprovado = COALESCE(valor_aprovado, v_valor_item),
        tipo_valor = CASE WHEN tipo_valor = 'nao_informado' THEN 'contratado' ELSE tipo_valor END,
        data_aprovacao = COALESCE(data_aprovacao, COALESCE(v_orc.aprovado_em, now())),
        divergencia_contrato = COALESCE(v_divergencia, divergencia_contrato),
        atualizado_em = now()
      WHERE id = v_trat_existente_id;

      v_vinculados := v_vinculados + 1;
      CONTINUE;
    END IF;

    -- 4B. Caso contrário, insere idempotentemente via ON CONFLICT (orcamento_id, item_orcamento_index)
    INSERT INTO public.tratamentos_procedimentos (
      user_id,
      clinica_id,
      paciente_id,
      orcamento_id,
      contrato_id,
      proposta_aprovada_id,
      plano_titulo,
      item_contratado_uid,
      origem_clinica,
      tipo_valor,
      procedimento_nome,
      procedimento_id,
      item_orcamento_index,
      quantidade,
      quantidade_realizada,
      valor_aprovado,
      elementos_dentarios,
      regiao,
      data_aprovacao,
      divergencia_contrato,
      status,
      criado_em,
      atualizado_em
    ) VALUES (
      COALESCE(p_usuario_id, v_orc.user_id),
      v_clinica_id,
      v_orc.paciente_id,
      v_orc.id,
      v_orc.contrato_id,
      v_proposta_id,
      NULLIF(v_orc.titulo, ''),
      v_uid_item,
      'orcamento_aprovado',
      CASE WHEN v_valor_item = 0 THEN 'gratuito' ELSE 'contratado' END,
      v_nome_item,
      v_proc_id,
      v_idx,
      v_qtd_item,
      0,
      v_valor_item,
      COALESCE(v_elementos, '{}'::text[]),
      v_regiao,
      COALESCE(v_orc.aprovado_em, now()),
      v_divergencia,
      'nao_iniciado',
      now(),
      now()
    )
    ON CONFLICT (orcamento_id, item_orcamento_index) DO UPDATE
    SET
      contrato_id = COALESCE(EXCLUDED.contrato_id, tratamentos_procedimentos.contrato_id),
      proposta_aprovada_id = COALESCE(tratamentos_procedimentos.proposta_aprovada_id, EXCLUDED.proposta_aprovada_id),
      plano_titulo = COALESCE(tratamentos_procedimentos.plano_titulo, EXCLUDED.plano_titulo),
      divergencia_contrato = COALESCE(EXCLUDED.divergencia_contrato, tratamentos_procedimentos.divergencia_contrato),
      atualizado_em = now()
    RETURNING id INTO v_novo_id;

    -- Verifica se foi inserido agora (sem histórico anterior) para auditar sem duplicar
    IF v_novo_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.tratamento_historico_alteracoes h
      WHERE h.tratamento_procedimento_id = v_novo_id AND h.acao = 'PROCEDIMENTO_IMPORTADO'
    ) THEN
      v_importados := v_importados + 1;
      INSERT INTO public.tratamento_historico_alteracoes (
        tratamento_procedimento_id,
        clinica_id,
        usuario_id,
        usuario_nome,
        acao,
        dados_novos,
        justificativa
      ) VALUES (
        v_novo_id,
        v_clinica_id,
        COALESCE(p_usuario_id, v_orc.user_id),
        COALESCE(p_usuario_nome, 'Profissional'),
        'PROCEDIMENTO_IMPORTADO',
        jsonb_build_object(
          'procedimento_nome', v_nome_item,
          'valor_aprovado', v_valor_item,
          'item_orcamento_index', v_idx,
          'orcamento_id', v_orc.id,
          'proposta_aprovada_id', v_proposta_id,
          'contrato_id', v_orc.contrato_id
        ),
        'Sincronização automática idempotente a partir de orçamento aprovado (V4.5.0)'
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'sucesso', true,
    'importados', v_importados,
    'vinculados_existentes', v_vinculados,
    'ignorados_financeiros', v_ignorados,
    'total_itens_orcamento', v_idx,
    'divergencia_contrato', v_divergencia
  );
END;
$function$;

-- -----------------------------------------------------------------------------
-- 8. Trigger automático e idempotente em orcamentos:
--    - Ao aprovar um orçamento (seja Admin, Link Público, Orçamento Inteligente
--      ou Ficha Clínica), sincroniza imediatamente para tratamentos_procedimentos.
--    - Ao vincular contrato_id posteriormente, atualiza apenas o vínculo nos
--      procedimentos existentes (ZERO duplicação!).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_trg_orcamento_sync_ficha_clinica()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'auth', 'pg_temp'
AS $fn$
BEGIN
  IF NEW.status = 'aprovado' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'aprovado') THEN
    PERFORM public.sincronizar_procedimentos_orcamento(
      NEW.id,
      NEW.user_id,
      'Sincronização Automática V4.5.0',
      NULL
    );
  ELSIF NEW.status = 'aprovado'
    AND NEW.contrato_id IS NOT NULL
    AND (OLD.contrato_id IS DISTINCT FROM NEW.contrato_id) THEN
    PERFORM public.sincronizar_procedimentos_orcamento(
      NEW.id,
      NEW.user_id,
      'Vínculo de Contrato V4.5.0',
      NULL
    );
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Falha na sincronização clínica NUNCA invalida uma aprovação comercial válida;
  -- o sistema sinaliza pendência recuperável na interface para nova tentativa segura.
  RAISE WARNING '[V4.5.0] Falha não bloqueante na sincronização clínica do orçamento %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_orcamento_aprovado_sync_ficha_clinica ON public.orcamentos;
CREATE TRIGGER trg_orcamento_aprovado_sync_ficha_clinica
  AFTER INSERT OR UPDATE OF status, contrato_id ON public.orcamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_trg_orcamento_sync_ficha_clinica();

COMMIT;
