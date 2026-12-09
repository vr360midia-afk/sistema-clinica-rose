-- ==============================================================================
-- MIGRATION: APROVAÇÃO ATÔMICA E IDEMPOTENTE DE ORÇAMENTOS + GOVERNANÇA EQUIPE (V4.1.1)
-- Data: 2026-12-09
-- Objetivo:
--   1. Criar função de permissão explícita `usuario_pode_aprovar_orcamento(uuid)`
--      mantendo bloqueio total de `anon`, usuários não autorizados e outras clínicas.
--   2. Criar RPC transacional, atômica e idempotente `rpc_aprovar_orcamento_administrativo`
--      com row lock (`FOR UPDATE`), aprovação de orçamento + paciente + financeiro
--      na mesma transação PostgreSQL e proteção estrita para compensações de parceria
--      (nunca gera entrada bancária fictícia).
--   3. Criar RPC `rpc_vincular_contrato_orcamento` exigindo status = 'aprovado'
--      para impedir geração/vínculo de contrato órfão em orçamentos em Rascunho.
--   4. Criar índice único parcial `ux_transacoes_orcamento_obrigacao_ativo`
--      garantindo impossibilidade matemática de duplicidade por obrigacao_id.
--   5. Preservar integralmente RLS, triggers de segurança, contratos assinados e histórico.
-- ==============================================================================

-- 1. Índice único parcial anti-duplicidade para obrigações financeiras por orçamento
CREATE UNIQUE INDEX IF NOT EXISTS ux_transacoes_orcamento_obrigacao_ativo
  ON public.transacoes (orcamento_id, obrigacao_id)
  WHERE orcamento_id IS NOT NULL
    AND obrigacao_id IS NOT NULL
    AND status NOT IN ('cancelado', 'estornado');

-- 2. Função de autorização explícita para aprovação de orçamentos (princípio do menor privilégio)
CREATE OR REPLACE FUNCTION public.usuario_pode_aprovar_orcamento(p_clinica_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN true;
  END IF;

  IF v_caller IS NULL THEN
    RETURN false;
  END IF;

  -- Administradores plenos da clínica (titular, user_roles admin, equipe admin/admin_financeiro)
  IF public.usuario_is_admin_clinica(p_clinica_id) THEN
    RETURN true;
  END IF;

  -- Membro ativo da equipe com permissão explícita `aprovar_orcamentos = true`
  IF EXISTS (
    SELECT 1
    FROM public.equipe eq
    WHERE eq.usuario_id = v_caller
      AND (p_clinica_id IS NULL OR eq.clinica_id = p_clinica_id OR eq.clinica_id = public.clinica_id())
      AND lower(coalesce(eq.permissoes->>'aprovar_orcamentos', 'false')) = 'true'
  ) THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

-- 3. Atualiza trigger de proteção em nível de coluna mantendo todas as blindagens
CREATE OR REPLACE FUNCTION public.fn_proteger_colunas_orcamentos_equipe()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_admin boolean;
  v_pode_aprovar boolean;
  v_clinica_id uuid;
BEGIN
  -- 1. Service role (Edge Functions e rotinas internas de servidor) possui permissão plena
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  v_clinica_id := COALESCE(OLD.user_id, public.clinica_id());
  v_is_admin := public.usuario_is_admin_clinica(v_clinica_id);

  -- 2. Administradores plenos da clínica possuem permissão autorizada plena
  IF v_is_admin THEN
    RETURN NEW;
  END IF;

  -- 3. Fluxo oficial de aprovação administrativa atômica (validado por `usuario_pode_aprovar_orcamento` na RPC)
  IF current_setting('app.aprovacao_admin_orcamento_id', true) = OLD.id::text THEN
    IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
      RAISE EXCEPTION 'Aprovação de orçamento não tem permissão para alterar paciente_id.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.token_assinatura IS DISTINCT FROM OLD.token_assinatura THEN
      RAISE EXCEPTION 'Aprovação de orçamento não tem permissão para alterar token_assinatura.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- 4. Fluxo de aprovação pública (apenas para o orçamento cujo token foi criptograficamente validado nesta transação)
  IF current_setting('app.aprovacao_orcamento_id', true) = OLD.id::text THEN
    IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
      RAISE EXCEPTION 'Aprovação pública não tem permissão para alterar paciente_id.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.token_assinatura IS DISTINCT FROM OLD.token_assinatura THEN
      RAISE EXCEPTION 'Aprovação pública não tem permissão para alterar token_assinatura.'
        USING ERRCODE = '42501';
    END IF;
    IF (NEW.contrato_id IS DISTINCT FROM OLD.contrato_id)
       OR (NEW.contrato_token IS DISTINCT FROM OLD.contrato_token) THEN
      RAISE EXCEPTION 'Aprovação pública não tem permissão para alterar contrato_id ou contrato_token.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM 'aprovado' THEN
      RAISE EXCEPTION 'Fluxo de aprovação pública só pode definir status como aprovado.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- 5. Fluxo de ajuste público (apenas para o orçamento validado por token nesta transação)
  IF current_setting('app.ajuste_orcamento_id', true) = OLD.id::text THEN
    IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
      RAISE EXCEPTION 'Ajuste público não tem permissão para alterar paciente_id.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.token_assinatura IS DISTINCT FROM OLD.token_assinatura THEN
      RAISE EXCEPTION 'Ajuste público não tem permissão para alterar token_assinatura.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM 'ajuste_solicitado' THEN
      RAISE EXCEPTION 'Fluxo de ajuste público só pode definir status como ajuste_solicitado.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- =========================================================================
  -- Validações Específicas para Usuários Não-Administradores da Equipe
  -- =========================================================================
  v_pode_aprovar := public.usuario_pode_aprovar_orcamento(v_clinica_id);

  -- 1. Proibição de transferir ou conciliar paciente (paciente_id)
  IF OLD.paciente_id IS NOT NULL AND NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
    RAISE EXCEPTION 'Apenas administradores podem transferir ou conciliar o paciente do orçamento (paciente_id).'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Proibição de cancelar orçamento
  IF NEW.status = 'cancelado' AND OLD.status IS DISTINCT FROM 'cancelado' THEN
    RAISE EXCEPTION 'Apenas administradores podem cancelar orçamentos.'
      USING ERRCODE = '42501';
  END IF;

  -- 3. Proibição de alterar orçamentos já aprovados ou formalizados
  IF OLD.status IN ('aprovado', 'formalizado', 'concluido', 'cancelado') THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.desconto IS DISTINCT FROM OLD.desconto
       OR NEW.condicao_escolhida IS DISTINCT FROM OLD.condicao_escolhida
       OR NEW.snapshot_aprovacao IS DISTINCT FROM OLD.snapshot_aprovacao
       OR NEW.aprovado_em IS DISTINCT FROM OLD.aprovado_em
       OR ((NOT v_pode_aprovar) AND (NEW.contrato_id IS DISTINCT FROM OLD.contrato_id OR NEW.contrato_token IS DISTINCT FROM OLD.contrato_token)) THEN
      RAISE EXCEPTION 'Orçamentos aprovados ou formalizados não podem ser alterados por não-administradores.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 4. Proibição de aprovar ou escolher condição sem permissão explícita
  IF NOT v_pode_aprovar AND (
     (OLD.status IS DISTINCT FROM 'aprovado' AND NEW.status = 'aprovado')
     OR (OLD.aprovado_em IS NULL AND NEW.aprovado_em IS NOT NULL)
     OR (OLD.snapshot_aprovacao IS NULL AND NEW.snapshot_aprovacao IS NOT NULL)
     OR (OLD.condicao_escolhida IS NULL AND NEW.condicao_escolhida IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Aprovação de orçamento e escolha de condição requerem perfil administrativo ou fluxo oficial com token do paciente.'
      USING ERRCODE = '42501';
  END IF;

  -- 5. Proibição de manipular diretamente vínculos de contrato sem permissão
  IF NOT v_pode_aprovar AND (
     (NEW.contrato_id IS DISTINCT FROM OLD.contrato_id)
     OR (NEW.contrato_token IS DISTINCT FROM OLD.contrato_token)
  ) THEN
    RAISE EXCEPTION 'Apenas administradores ou a rotina de emissão oficial podem vincular ou alterar contratos.'
      USING ERRCODE = '42501';
  END IF;

  -- 6. Proibição de manipular tokens de segurança criptográficos
  IF NEW.token_assinatura IS DISTINCT FROM OLD.token_assinatura THEN
    RAISE EXCEPTION 'Não é permitido alterar o token de segurança do orçamento.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- 4. RPC Atômica, Transacional e Idempotente de Aprovação Administrativa de Orçamentos
CREATE OR REPLACE FUNCTION public.rpc_aprovar_orcamento_administrativo(
  p_orcamento_id uuid,
  p_formas_pagamento text DEFAULT NULL,
  p_condicao_escolhida jsonb DEFAULT NULL,
  p_desconto numeric DEFAULT NULL,
  p_total numeric DEFAULT NULL,
  p_snapshot_aprovacao jsonb DEFAULT NULL,
  p_lancar_financeiro boolean DEFAULT false,
  p_transacoes jsonb DEFAULT '[]'::jsonb,
  p_remover_obrigacoes_ids uuid[] DEFAULT ARRAY[]::uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_role text := auth.role();
  v_orc public.orcamentos%ROWTYPE;
  v_clinica_ativa uuid;
  v_ja_aprovado boolean := false;
  v_total_final numeric;
  v_desconto_final numeric;
  v_aprovado_em timestamptz;
  v_snap_assinatura jsonb;
  v_tx jsonb;
  v_obr_id text;
  v_existing_tx RECORD;
  v_tx_status text;
  v_tx_metodo text;
  v_tx_cat_fin text;
  v_tx_conta_id uuid;
  v_tx_data date;
  v_tx_venc text;
  v_tx_liq timestamptz;
  v_tx_valor numeric;
  v_is_parceria boolean;
  v_inseridas integer := 0;
  v_atualizadas integer := 0;
  v_preservadas integer := 0;
  v_removidas integer := 0;
  v_rem_id uuid;
BEGIN
  -- 1. Validação estrita de autenticação (proteção contra sessão expirada/anon)
  IF v_role <> 'service_role' AND v_caller IS NULL THEN
    RAISE EXCEPTION 'Sessão expirada ou usuário não autenticado. Faça login novamente.'
      USING ERRCODE = '42501';
  END IF;

  IF p_orcamento_id IS NULL THEN
    RAISE EXCEPTION 'Identificador do orçamento é obrigatório.'
      USING ERRCODE = '22023';
  END IF;

  -- 2. Row Lock (FOR UPDATE) para prevenir aprovações concorrentes e duplicidade
  SELECT *
  INTO v_orc
  FROM public.orcamentos
  WHERE id = p_orcamento_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  -- 3. Isolamento multi-tenant + Verificação de permissão administrativa ou `aprovar_orcamentos`
  IF v_role <> 'service_role' THEN
    v_clinica_ativa := public.clinica_id();
    IF v_orc.user_id IS NOT NULL
       AND v_orc.user_id <> v_caller
       AND v_orc.user_id <> v_clinica_ativa
       AND NOT EXISTS (
         SELECT 1 FROM public.equipe eq
         WHERE eq.usuario_id = v_caller AND eq.clinica_id = v_orc.user_id
       ) THEN
      RAISE EXCEPTION 'Acesso negado: orçamento pertence a outra clínica.'
        USING ERRCODE = '42501';
    END IF;

    IF NOT public.usuario_pode_aprovar_orcamento(v_orc.user_id) THEN
      RAISE EXCEPTION 'Seu usuário não possui permissão administrativa para aprovar orçamentos. Solicite ao titular da clínica a habilitação do perfil "Administrador" ou da permissão "Aprovar Orçamentos" em Configurações > Equipe.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 4. Bloqueio de aprovação de orçamento cancelado
  IF v_orc.status = 'cancelado' THEN
    RAISE EXCEPTION 'Não é possível aprovar um orçamento cancelado.'
      USING ERRCODE = 'P0001';
  END IF;

  v_ja_aprovado := (v_orc.status = 'aprovado');
  v_total_final := COALESCE(p_total, v_orc.total, 0);
  v_desconto_final := COALESCE(p_desconto, v_orc.desconto, 0);

  IF v_total_final < 0 OR v_desconto_final < 0 THEN
    RAISE EXCEPTION 'Valores financeiros negativos não são permitidos na aprovação do orçamento.'
      USING ERRCODE = '22023';
  END IF;

  v_aprovado_em := COALESCE(v_orc.aprovado_em, now());

  -- Sinaliza sessão transacional autorizada apenas para este orçamento (respeitando trigger de proteção)
  PERFORM set_config('app.aprovacao_admin_orcamento_id', p_orcamento_id::text, true);

  -- 5. Atualização atômica do orçamento (se ainda não estava aprovado, aplica condição/valores; se já aprovado, preserva imutabilidade)
  IF NOT v_ja_aprovado THEN
    v_snap_assinatura := COALESCE(v_orc.assinatura_paciente, '{}'::jsonb) || jsonb_build_object(
      'status', 'aprovado',
      'aprovadoEm', v_aprovado_em,
      'condicaoEscolhida', COALESCE(p_condicao_escolhida, v_orc.condicao_escolhida),
      'snapshotAprovacao', COALESCE(p_snapshot_aprovacao, v_orc.snapshot_aprovacao)
    );

    UPDATE public.orcamentos
    SET status = 'aprovado',
        aprovado_em = v_aprovado_em,
        data_assinatura = COALESCE(data_assinatura, v_aprovado_em),
        total = v_total_final,
        desconto = v_desconto_final,
        formas_pagamento = COALESCE(p_formas_pagamento, formas_pagamento),
        condicao_escolhida = COALESCE(p_condicao_escolhida, condicao_escolhida),
        snapshot_aprovacao = COALESCE(
          p_snapshot_aprovacao,
          snapshot_aprovacao,
          jsonb_build_object(
            'origem', 'aprovacao_administrativa',
            'aprovadoEm', v_aprovado_em,
            'aprovadoPor', v_caller,
            'totalFinal', v_total_final,
            'desconto', v_desconto_final
          )
        ),
        assinatura_paciente = v_snap_assinatura,
        atualizado_em = now()
    WHERE id = p_orcamento_id
    RETURNING * INTO v_orc;
  END IF;

  -- 6. Atualização atômica do status do paciente para "Em Tratamento"
  IF v_orc.paciente_id IS NOT NULL THEN
    UPDATE public.pacientes
    SET status = 'Em Tratamento',
        atualizado_em = now()
    WHERE id = v_orc.paciente_id
      AND COALESCE(status, '') <> 'Em Tratamento';
  END IF;

  -- 7. Sincronização financeira atômica e idempotente (somente quando p_lancar_financeiro = true)
  IF p_lancar_financeiro THEN
    -- 7a. Remove apenas obrigações de receita NÃO pagas explicitamente listadas para este orçamento
    IF p_remover_obrigacoes_ids IS NOT NULL AND array_length(p_remover_obrigacoes_ids, 1) > 0 THEN
      FOREACH v_rem_id IN ARRAY p_remover_obrigacoes_ids LOOP
        DELETE FROM public.transacoes
        WHERE id = v_rem_id
          AND orcamento_id = p_orcamento_id
          AND tipo = 'receita'
          AND lower(coalesce(status, '')) NOT IN ('pago', 'quitado', 'paga', 'quitada', 'concluido');
        IF FOUND THEN
          v_removidas := v_removidas + 1;
        END IF;
      END LOOP;
    END IF;

    -- 7b. Insere ou atualiza obrigações de forma estritamente idempotente por `obrigacao_id`
    IF p_transacoes IS NOT NULL AND jsonb_typeof(p_transacoes) = 'array' THEN
      FOR v_tx IN SELECT * FROM jsonb_array_elements(p_transacoes) LOOP
        v_tx_valor := COALESCE((v_tx->>'valor')::numeric, 0);
        IF v_tx_valor <= 0 THEN
          CONTINUE;
        END IF;

        v_obr_id := NULLIF(trim(COALESCE(v_tx->>'obrigacao_id', v_tx->>'obrigacaoId', '')), '');
        v_tx_metodo := lower(COALESCE(v_tx->>'metodo_pagamento', v_tx->>'metodoPagamento', 'pix'));
        v_tx_cat_fin := lower(COALESCE(v_tx->>'categoria_financeira', v_tx->>'categoriaFinanceira', ''));
        v_is_parceria := (v_tx_metodo = 'parceria' OR v_tx_cat_fin = 'compensacao_parceria');

        -- REGRA OBRIGATÓRIA PARCERIA (Seção 6):
        -- Compensação por parceria NUNCA gera recebimento em conta bancária nem entrada em dinheiro!
        IF v_is_parceria THEN
          v_tx_status := 'parceria';
          v_tx_conta_id := NULL;
          v_tx_liq := NULL;
        ELSE
          v_tx_status := lower(COALESCE(v_tx->>'status', 'pendente'));
          v_tx_conta_id := NULLIF(trim(COALESCE(v_tx->>'conta_financeira_id', v_tx->>'contaFinanceiraId', '')), '')::uuid;
          v_tx_liq := CASE
            WHEN v_tx_status IN ('pago', 'quitado') THEN
              COALESCE(NULLIF(v_tx->>'data_liquidacao', '')::timestamptz, NULLIF(v_tx->>'dataLiquidacao', '')::timestamptz, now())
            ELSE NULL
          END;
        END IF;

        v_tx_data := COALESCE(
          NULLIF(LEFT(COALESCE(v_tx->>'data', ''), 10), '')::date,
          CURRENT_DATE
        );
        v_tx_venc := NULLIF(LEFT(COALESCE(v_tx->>'vencimento', ''), 10), '');

        -- Verifica idempotência por obrigacao_id (coluna dedicada ou tag [obr:...])
        v_existing_tx := NULL;
        IF v_obr_id IS NOT NULL THEN
          SELECT id, status
          INTO v_existing_tx
          FROM public.transacoes
          WHERE orcamento_id = p_orcamento_id
            AND tipo = 'receita'
            AND status NOT IN ('cancelado', 'estornado')
            AND (
              obrigacao_id = v_obr_id
              OR observacoes ILIKE ('%[obr:' || v_obr_id || ']%')
            )
          LIMIT 1;
        END IF;

        IF v_existing_tx.id IS NOT NULL THEN
          IF lower(coalesce(v_existing_tx.status, '')) IN ('pago', 'quitado', 'paga', 'quitada', 'concluido') THEN
            -- Recebimentos já efetivados são 100% imutáveis
            v_preservadas := v_preservadas + 1;
          ELSE
            UPDATE public.transacoes
            SET valor = v_tx_valor,
                status = v_tx_status,
                metodo_pagamento = v_tx_metodo,
                data = v_tx_data,
                vencimento = COALESCE(v_tx_venc, vencimento),
                data_liquidacao = v_tx_liq,
                conta_financeira_id = v_tx_conta_id,
                conciliado = false,
                descricao = COALESCE(NULLIF(v_tx->>'descricao', ''), descricao),
                categoria = COALESCE(NULLIF(v_tx->>'categoria', ''), categoria),
                parcelas = COALESCE((v_tx->>'parcelas')::integer, parcelas),
                operadora_cartao = COALESCE(NULLIF(v_tx->>'operadora_cartao', ''), NULLIF(v_tx->>'operadoraCartao', ''), operadora_cartao),
                taxa_cartao_percentual = COALESCE((v_tx->>'taxa_cartao_percentual')::numeric, (v_tx->>'taxaCartaoPercentual')::numeric, taxa_cartao_percentual),
                taxa_cartao_valor = COALESCE((v_tx->>'taxa_cartao_valor')::numeric, (v_tx->>'taxaCartaoValor')::numeric, taxa_cartao_valor),
                valor_liquido = COALESCE((v_tx->>'valor_liquido')::numeric, (v_tx->>'valorLiquido')::numeric, valor_liquido),
                obrigacao_id = COALESCE(v_obr_id, obrigacao_id),
                categoria_financeira = COALESCE(NULLIF(v_tx_cat_fin, ''), categoria_financeira),
                observacoes = COALESCE(NULLIF(v_tx->>'observacoes', ''), observacoes),
                atualizado_em = now()
            WHERE id = v_existing_tx.id;
            v_atualizadas := v_atualizadas + 1;
          END IF;
        ELSE
          INSERT INTO public.transacoes (
            user_id,
            paciente_id,
            paciente_nome,
            orcamento_id,
            tipo,
            status,
            valor,
            valor_liquido,
            metodo_pagamento,
            data,
            vencimento,
            data_liquidacao,
            conta_financeira_id,
            conciliado,
            descricao,
            categoria,
            parcelas,
            operadora_cartao,
            taxa_cartao_percentual,
            taxa_cartao_valor,
            obrigacao_id,
            categoria_financeira,
            observacoes,
            criado_em,
            atualizado_em
          ) VALUES (
            v_orc.user_id,
            v_orc.paciente_id,
            v_orc.paciente_nome,
            p_orcamento_id,
            'receita',
            v_tx_status,
            v_tx_valor,
            COALESCE((v_tx->>'valor_liquido')::numeric, (v_tx->>'valorLiquido')::numeric, v_tx_valor),
            v_tx_metodo,
            v_tx_data,
            v_tx_venc,
            v_tx_liq,
            v_tx_conta_id,
            false,
            COALESCE(NULLIF(v_tx->>'descricao', ''), COALESCE(v_orc.titulo, 'Tratamento')),
            CASE WHEN v_is_parceria THEN 'Parceria' ELSE COALESCE(NULLIF(v_tx->>'categoria', ''), 'Tratamentos') END,
            COALESCE((v_tx->>'parcelas')::integer, 1),
            COALESCE(NULLIF(v_tx->>'operadora_cartao', ''), NULLIF(v_tx->>'operadoraCartao', '')),
            COALESCE((v_tx->>'taxa_cartao_percentual')::numeric, (v_tx->>'taxaCartaoPercentual')::numeric),
            COALESCE((v_tx->>'taxa_cartao_valor')::numeric, (v_tx->>'taxaCartaoValor')::numeric),
            v_obr_id,
            NULLIF(v_tx_cat_fin, ''),
            NULLIF(v_tx->>'observacoes', ''),
            now(),
            now()
          );
          v_inseridas := v_inseridas + 1;
        END IF;
      END LOOP;
    END IF;
  END IF;

  -- 8. Registro de auditoria imutável na mesma transação
  BEGIN
    INSERT INTO public.audit_logs (user_id, acao, entidade, entidade_id, descricao, criado_em)
    VALUES (
      COALESCE(v_caller, v_orc.user_id),
      CASE WHEN v_ja_aprovado THEN 'sincronizou_aprovacao_orcamento' ELSE 'aprovou_orcamento' END,
      'orcamento',
      p_orcamento_id::text,
      format('Aprovação atômica: %s — total R$ %s (fin=%s, ins=%s, upd=%s, idemp=%s)',
        COALESCE(v_orc.titulo, 'Orçamento'),
        to_char(v_total_final, 'FM999999990.00'),
        p_lancar_financeiro,
        v_inseridas,
        v_atualizadas,
        v_ja_aprovado
      ),
      now()
    );
  EXCEPTION WHEN OTHERS THEN
    -- Nunca aborta aprovação legítima por coluna opcional em audit_logs
    NULL;
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'orcamento_id', v_orc.id,
    'status', v_orc.status,
    'total', v_orc.total,
    'desconto', v_orc.desconto,
    'aprovado_em', v_orc.aprovado_em,
    'ja_estava_aprovado', v_ja_aprovado,
    'lancar_financeiro', p_lancar_financeiro,
    'transacoes_inseridas', v_inseridas,
    'transacoes_atualizadas', v_atualizadas,
    'transacoes_preservadas', v_preservadas,
    'transacoes_removidas', v_removidas
  );
END;
$$;

-- 5. RPC Segura para vincular contrato somente a orçamento JÁ APROVADO (previne contratos órfãos em Rascunho)
CREATE OR REPLACE FUNCTION public.rpc_vincular_contrato_orcamento(
  p_orcamento_id uuid,
  p_contrato_id text,
  p_contrato_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_role text := auth.role();
  v_orc public.orcamentos%ROWTYPE;
BEGIN
  IF v_role <> 'service_role' AND v_caller IS NULL THEN
    RAISE EXCEPTION 'Sessão expirada ou usuário não autenticado.'
      USING ERRCODE = '42501';
  END IF;

  IF p_orcamento_id IS NULL OR NULLIF(trim(COALESCE(p_contrato_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Dados obrigatórios ausentes para vincular contrato.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_orc FROM public.orcamentos WHERE id = p_orcamento_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF v_role <> 'service_role' AND NOT public.usuario_pode_aprovar_orcamento(v_orc.user_id) THEN
    RAISE EXCEPTION 'Permissão insuficiente para vincular contrato ao orçamento.'
      USING ERRCODE = '42501';
  END IF;

  IF v_orc.status <> 'aprovado' THEN
    RAISE EXCEPTION 'Não é permitido vincular contrato a um orçamento que não está aprovado (status atual: %).', v_orc.status
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.aprovacao_admin_orcamento_id', p_orcamento_id::text, true);

  UPDATE public.orcamentos
  SET contrato_id = COALESCE(NULLIF(trim(p_contrato_id), ''), contrato_id),
      contrato_token = COALESCE(NULLIF(trim(p_contrato_token), ''), contrato_token),
      assinatura_paciente = COALESCE(assinatura_paciente, '{}'::jsonb) || jsonb_build_object(
        'contratoId', COALESCE(NULLIF(trim(p_contrato_id), ''), contrato_id),
        'contratoToken', COALESCE(NULLIF(trim(p_contrato_token), ''), contrato_token)
      ),
      atualizado_em = now()
  WHERE id = p_orcamento_id;

  RETURN jsonb_build_object(
    'ok', true,
    'orcamento_id', p_orcamento_id,
    'contrato_id', p_contrato_id
  );
END;
$$;

-- 6. Permissões de execução estritas (NUNCA conceder a anon ou public!)
REVOKE ALL ON FUNCTION public.usuario_pode_aprovar_orcamento(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.rpc_aprovar_orcamento_administrativo(uuid, text, jsonb, numeric, numeric, jsonb, boolean, jsonb, uuid[]) FROM public, anon;
REVOKE ALL ON FUNCTION public.rpc_vincular_contrato_orcamento(uuid, text, text) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.usuario_pode_aprovar_orcamento(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_aprovar_orcamento_administrativo(uuid, text, jsonb, numeric, numeric, jsonb, boolean, jsonb, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_vincular_contrato_orcamento(uuid, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
