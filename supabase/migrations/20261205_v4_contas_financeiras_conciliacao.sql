-- ============================================================================
-- MIGRATION V4 (ADITIVA E REVERSÍVEL): CONTAS FINANCEIRAS E CONCILIAÇÃO BANCÁRIA
-- Sistema Clínica Rose — 100% compatível com a V3 (zero DROP/ALTER destrutivo)
-- Todos os valores monetários em centavos inteiros (BIGINT)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. FUNÇÃO DE PERMISSÕES GRANULARES MULTI-CLÍNICA PARA CONTAS/CONCILIAÇÃO V4
-- Ações suportadas: 'visualizar' | 'operar' | 'conciliar' | 'ajustar_saldo'
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.usuario_tem_permissao_financeira_v4(
  p_clinica_id uuid,
  p_acao text DEFAULT 'visualizar'
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinica_ativa uuid := public.clinica_id();
  v_perm jsonb;
BEGIN
  IF v_uid IS NULL OR p_clinica_id IS NULL THEN
    RETURN false;
  END IF;

  -- Isolamento multi-clínica estrito
  IF p_clinica_id IS DISTINCT FROM v_clinica_ativa THEN
    RETURN false;
  END IF;

  -- Titular/Admin da clínica possui todas as permissões financeiras
  IF public.usuario_is_admin_clinica(p_clinica_id) THEN
    RETURN true;
  END IF;

  -- Verifica permissões granulares do membro da equipe
  SELECT eq.permissoes
    INTO v_perm
  FROM public.equipe eq
  WHERE eq.usuario_id = v_uid
    AND eq.clinica_id = p_clinica_id
  LIMIT 1;

  IF v_perm IS NULL THEN
    RETURN false;
  END IF;

  IF lower(coalesce(p_acao, 'visualizar')) = 'visualizar' THEN
    RETURN coalesce((v_perm->>'financeiro')::boolean, false)
        OR coalesce((v_perm->>'financeiro_contas_visualizar')::boolean, false)
        OR coalesce((v_perm->>'financeiro_contas_conciliar')::boolean, false)
        OR coalesce((v_perm->>'financeiro_contas_ajustar_saldo')::boolean, false);
  ELSIF lower(p_acao) = 'operar' THEN
    RETURN coalesce((v_perm->>'financeiro')::boolean, false)
        OR coalesce((v_perm->>'financeiro_contas_conciliar')::boolean, false);
  ELSIF lower(p_acao) = 'conciliar' THEN
    RETURN coalesce((v_perm->>'financeiro_contas_conciliar')::boolean, false)
        OR coalesce((v_perm->>'admin_financeiro')::boolean, false);
  ELSIF lower(p_acao) = 'ajustar_saldo' THEN
    RETURN coalesce((v_perm->>'financeiro_contas_ajustar_saldo')::boolean, false)
        OR coalesce((v_perm->>'admin_financeiro')::boolean, false);
  END IF;

  RETURN false;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. TABELA PRINCIPAL: CONTAS FINANCEIRAS (9 tipos + Marco Zero + Arquivamento)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contas_financeiras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  nome text NOT NULL CHECK (length(trim(nome)) >= 2),
  instituicao text NOT NULL DEFAULT '',
  tipo text NOT NULL CHECK (
    tipo IN (
      'conta_corrente',
      'conta_pagamento',
      'operadora_cartao',
      'cartao_credito_empresarial',
      'caixa_fisico',
      'poupanca_reserva',
      'investimentos',
      'financeira_credito',
      'outros'
    )
  ),
  tipo_personalizado text,
  codigo_legado text,
  cor text NOT NULL DEFAULT '#2563EB',
  icone text NOT NULL DEFAULT 'building-2',
  saldo_inicial_centavos bigint NOT NULL DEFAULT 0,
  data_saldo_inicial timestamptz NOT NULL DEFAULT now(),
  referencia_saldo_inicial text NOT NULL DEFAULT 'abertura_dia' CHECK (
    referencia_saldo_inicial IN ('abertura_dia', 'encerramento_dia')
  ),
  marco_zero_confirmado boolean NOT NULL DEFAULT false,
  marco_zero_confirmado_em timestamptz,
  ultimo_saldo_conciliado_centavos bigint,
  data_ultima_conciliacao timestamptz,
  conta_destino_padrao_id uuid REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
  ativa boolean NOT NULL DEFAULT true,
  arquivada_em timestamptz,
  observacoes text,
  chave_pix text,
  tipo_chave_pix text,
  agencia text,
  numero_conta text,
  titular text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contas_financeiras_clinica
  ON public.contas_financeiras (clinica_id, ativa, tipo);
CREATE INDEX IF NOT EXISTS idx_contas_financeiras_codigo_legado
  ON public.contas_financeiras (clinica_id, codigo_legado)
  WHERE codigo_legado IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. CENTRAL DE CONTAS PADRÃO POR MEIO DE PAGAMENTO (Modo A ajustado)
-- Separa: conta_recebimento_id, conta_operadora_id, conta_destino_repasse_id
-- Configura individualmente cada meio: 'automatico' | 'manual_obrigatorio'
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contas_padrao_meio_pagamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  meio_pagamento text NOT NULL CHECK (length(trim(meio_pagamento)) >= 2),
  nome_exibicao text NOT NULL,
  modo_preenchimento text NOT NULL DEFAULT 'automatico' CHECK (
    modo_preenchimento IN ('automatico', 'manual_obrigatorio')
  ),
  conta_recebimento_id uuid REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
  conta_operadora_id uuid REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
  conta_destino_repasse_id uuid REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
  tratamento_nao_monetario boolean NOT NULL DEFAULT false,
  atualizado_por uuid DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_contas_padrao_clinica_meio UNIQUE (clinica_id, meio_pagamento)
);

CREATE INDEX IF NOT EXISTS idx_contas_padrao_meio_clinica
  ON public.contas_padrao_meio_pagamento (clinica_id);

-- ----------------------------------------------------------------------------
-- 4. OPERADORAS DE CARTÃO: CONFIGURAÇÃO DE TAXAS (1x a 24x) E RECEBÍVEIS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.operadora_taxas_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  conta_operadora_id uuid NOT NULL REFERENCES public.contas_financeiras(id) ON DELETE CASCADE,
  modalidade text NOT NULL CHECK (modalidade IN ('debito', 'credito_avista', 'credito_parcelado')),
  parcelas integer NOT NULL CHECK (parcelas BETWEEN 1 AND 24),
  taxa_operadora_bps integer NOT NULL DEFAULT 0 CHECK (taxa_operadora_bps BETWEEN 0 AND 5000),
  taxa_antecipacao_bps integer NOT NULL DEFAULT 0 CHECK (taxa_antecipacao_bps BETWEEN 0 AND 5000),
  prazo_repasse_dias integer NOT NULL DEFAULT 1 CHECK (prazo_repasse_dias >= 0),
  modo_repasse text NOT NULL DEFAULT 'programado' CHECK (
    modo_repasse IN ('imediato', 'programado', 'parcelado', 'antecipado')
  ),
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_operadora_taxa_mod_parc UNIQUE (conta_operadora_id, modalidade, parcelas)
);

CREATE INDEX IF NOT EXISTS idx_operadora_taxas_clinica
  ON public.operadora_taxas_config (clinica_id, conta_operadora_id);

CREATE TABLE IF NOT EXISTS public.recebiveis_cartao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  transacao_id uuid REFERENCES public.transacoes(id) ON DELETE SET NULL,
  orcamento_id uuid REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  conta_operadora_id uuid NOT NULL REFERENCES public.contas_financeiras(id) ON DELETE RESTRICT,
  conta_destino_id uuid REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
  modalidade text NOT NULL DEFAULT 'credito_parcelado' CHECK (
    modalidade IN ('debito', 'credito_avista', 'credito_parcelado')
  ),
  modo_repasse text NOT NULL DEFAULT 'programado' CHECK (
    modo_repasse IN ('imediato', 'programado', 'parcelado', 'antecipado')
  ),
  numero_parcela integer NOT NULL DEFAULT 1 CHECK (numero_parcela >= 1),
  total_parcelas integer NOT NULL DEFAULT 1 CHECK (total_parcelas BETWEEN 1 AND 24),
  valor_bruto_centavos bigint NOT NULL CHECK (valor_bruto_centavos > 0),
  taxa_operadora_centavos bigint NOT NULL DEFAULT 0 CHECK (taxa_operadora_centavos >= 0),
  taxa_antecipacao_centavos bigint NOT NULL DEFAULT 0 CHECK (taxa_antecipacao_centavos >= 0),
  valor_liquido_previsto_centavos bigint NOT NULL CHECK (valor_liquido_previsto_centavos >= 0),
  data_venda date NOT NULL,
  data_prevista_repasse date NOT NULL,
  data_efetiva_repasse date,
  valor_efetivamente_recebido_centavos bigint,
  diferenca_conciliacao_centavos bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'autorizado' CHECK (
    status IN ('autorizado', 'programado', 'antecipado', 'liquidado', 'estornado', 'contestado')
  ),
  transacao_liquidacao_id uuid REFERENCES public.transacoes(id) ON DELETE SET NULL,
  descricao text,
  idempotency_key text UNIQUE,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recebiveis_cartao_clinica_status
  ON public.recebiveis_cartao (clinica_id, status, data_prevista_repasse);
CREATE INDEX IF NOT EXISTS idx_recebiveis_cartao_operadora
  ON public.recebiveis_cartao (conta_operadora_id, status);

-- ----------------------------------------------------------------------------
-- 5. CARTÃO DE CRÉDITO EMPRESARIAL: CONFIGURAÇÃO E FATURAS
-- Limite nunca entra no saldo disponível; pagamento de fatura não duplica despesa
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cartoes_credito_config (
  conta_cartao_id uuid PRIMARY KEY REFERENCES public.contas_financeiras(id) ON DELETE CASCADE,
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  limite_total_centavos bigint NOT NULL DEFAULT 0 CHECK (limite_total_centavos >= 0),
  dia_fechamento integer NOT NULL DEFAULT 5 CHECK (dia_fechamento BETWEEN 1 AND 31),
  dia_vencimento integer NOT NULL DEFAULT 12 CHECK (dia_vencimento BETWEEN 1 AND 31),
  conta_pagamento_padrao_id uuid REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
  bandeira text,
  ultimos_4_digitos text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cartoes_credito_config_clinica
  ON public.cartoes_credito_config (clinica_id);

CREATE TABLE IF NOT EXISTS public.faturas_cartao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  conta_cartao_id uuid NOT NULL REFERENCES public.contas_financeiras(id) ON DELETE CASCADE,
  competencia text NOT NULL CHECK (competencia ~ '^\d{4}-\d{2}$'),
  data_fechamento date NOT NULL,
  data_vencimento date NOT NULL,
  valor_total_centavos bigint NOT NULL DEFAULT 0 CHECK (valor_total_centavos >= 0),
  valor_pago_centavos bigint NOT NULL DEFAULT 0 CHECK (valor_pago_centavos >= 0),
  status text NOT NULL DEFAULT 'aberta' CHECK (
    status IN ('aberta', 'fechada', 'paga_parcial', 'paga', 'vencida')
  ),
  conta_pagamento_id uuid REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
  data_pagamento date,
  transacao_pagamento_id uuid REFERENCES public.transacoes(id) ON DELETE SET NULL,
  idempotency_key text UNIQUE,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_fatura_cartao_competencia UNIQUE (conta_cartao_id, competencia)
);

CREATE INDEX IF NOT EXISTS idx_faturas_cartao_clinica
  ON public.faturas_cartao (clinica_id, conta_cartao_id, status);

-- ----------------------------------------------------------------------------
-- 6. TRANSFERÊNCIAS INTERNAS ENTRE CONTAS (Atômicas e não-DRE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transferencias_contas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  conta_origem_id uuid NOT NULL REFERENCES public.contas_financeiras(id) ON DELETE RESTRICT,
  conta_destino_id uuid NOT NULL REFERENCES public.contas_financeiras(id) ON DELETE RESTRICT,
  valor_centavos bigint NOT NULL CHECK (valor_centavos > 0),
  data_transferencia timestamptz NOT NULL DEFAULT now(),
  descricao text NOT NULL DEFAULT 'Transferência interna entre contas',
  transacao_saida_id uuid REFERENCES public.transacoes(id) ON DELETE SET NULL,
  transacao_entrada_id uuid REFERENCES public.transacoes(id) ON DELETE SET NULL,
  idempotency_key text UNIQUE,
  status text NOT NULL DEFAULT 'concluida' CHECK (status IN ('concluida', 'estornada')),
  criado_por uuid NOT NULL DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_transferencia_contas_distintas CHECK (conta_origem_id <> conta_destino_id)
);

CREATE INDEX IF NOT EXISTS idx_transferencias_contas_clinica
  ON public.transferencias_contas (clinica_id, data_transferencia DESC);

-- ----------------------------------------------------------------------------
-- 7. CONCILIAÇÃO BANCÁRIA, EXTRATOS IMPORTADOS (OFX/CSV) E AJUSTES AUDITADOS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conciliacoes_bancarias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  conta_financeira_id uuid NOT NULL REFERENCES public.contas_financeiras(id) ON DELETE RESTRICT,
  data_referencia timestamptz NOT NULL,
  saldo_real_informado_centavos bigint NOT NULL,
  saldo_calculado_sistema_centavos bigint NOT NULL,
  diferenca_centavos bigint NOT NULL,
  status text NOT NULL DEFAULT 'em_andamento' CHECK (
    status IN ('em_andamento', 'conciliada', 'conciliada_com_ajuste')
  ),
  observacoes text,
  conciliado_por uuid NOT NULL DEFAULT auth.uid(),
  conciliado_em timestamptz NOT NULL DEFAULT now(),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conciliacoes_clinica_conta
  ON public.conciliacoes_bancarias (clinica_id, conta_financeira_id, data_referencia DESC);

CREATE TABLE IF NOT EXISTS public.extratos_importados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  conta_financeira_id uuid NOT NULL REFERENCES public.contas_financeiras(id) ON DELETE CASCADE,
  origem_formato text NOT NULL DEFAULT 'ofx' CHECK (origem_formato IN ('ofx', 'csv', 'manual')),
  arquivo_nome text,
  fitid_ou_hash text NOT NULL,
  data_movimento date NOT NULL,
  valor_centavos bigint NOT NULL CHECK (valor_centavos > 0),
  tipo_sinal text NOT NULL CHECK (tipo_sinal IN ('credito', 'debito')),
  descricao_banco text NOT NULL,
  categoria_sugerida text,
  status_match text NOT NULL DEFAULT 'pendente' CHECK (
    status_match IN ('pendente', 'conciliado', 'ignorado', 'divergente')
  ),
  conciliacao_id uuid REFERENCES public.conciliacoes_bancarias(id) ON DELETE SET NULL,
  importado_por uuid NOT NULL DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_extrato_importado_conta_hash UNIQUE (conta_financeira_id, fitid_ou_hash)
);

CREATE INDEX IF NOT EXISTS idx_extratos_importados_conta_status
  ON public.extratos_importados (clinica_id, conta_financeira_id, status_match, data_movimento DESC);

CREATE TABLE IF NOT EXISTS public.conciliacao_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  conciliacao_id uuid NOT NULL REFERENCES public.conciliacoes_bancarias(id) ON DELETE CASCADE,
  extrato_item_id uuid REFERENCES public.extratos_importados(id) ON DELETE SET NULL,
  transacao_id uuid REFERENCES public.transacoes(id) ON DELETE SET NULL,
  valor_alocado_centavos bigint NOT NULL CHECK (valor_alocado_centavos > 0),
  tipo_vinculo text NOT NULL DEFAULT 'exato' CHECK (
    tipo_vinculo IN ('exato', 'parcial', 'taxa', 'estorno', 'transferencia', 'manual')
  ),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conciliacao_itens_conciliacao
  ON public.conciliacao_itens (conciliacao_id);

-- Tabela IMUTÁVEL de ajustes de saldo (somente INSERT + SELECT via RLS)
CREATE TABLE IF NOT EXISTS public.ajustes_saldo_conta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL DEFAULT public.clinica_id(),
  conta_financeira_id uuid NOT NULL REFERENCES public.contas_financeiras(id) ON DELETE RESTRICT,
  conciliacao_id uuid REFERENCES public.conciliacoes_bancarias(id) ON DELETE SET NULL,
  valor_ajuste_centavos bigint NOT NULL CHECK (valor_ajuste_centavos <> 0),
  data_ajuste timestamptz NOT NULL DEFAULT now(),
  motivo text NOT NULL CHECK (length(trim(motivo)) >= 5),
  transacao_ajuste_id uuid REFERENCES public.transacoes(id) ON DELETE SET NULL,
  usuario_id uuid NOT NULL DEFAULT auth.uid(),
  usuario_email text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ajustes_saldo_clinica_conta
  ON public.ajustes_saldo_conta (clinica_id, conta_financeira_id, criado_em DESC);

-- ----------------------------------------------------------------------------
-- 8. COLUNAS ADITIVAS E OPCIONAIS EM public.transacoes (100% COMPATÍVEL V3)
-- ----------------------------------------------------------------------------
ALTER TABLE public.transacoes
  ADD COLUMN IF NOT EXISTS conta_financeira_id uuid REFERENCES public.contas_financeiras(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS natureza_movimento text DEFAULT 'operacional',
  ADD COLUMN IF NOT EXISTS transferencia_id uuid REFERENCES public.transferencias_contas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fatura_cartao_id uuid REFERENCES public.faturas_cartao(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recebivel_cartao_id uuid REFERENCES public.recebiveis_cartao(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS conciliado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS conciliado_em timestamptz,
  ADD COLUMN IF NOT EXISTS conciliacao_id uuid REFERENCES public.conciliacoes_bancarias(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS data_liquidacao timestamptz,
  ADD COLUMN IF NOT EXISTS excluido_dupla_taxa_legado boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_transacoes_conta_financeira
  ON public.transacoes (conta_financeira_id, status, data);
CREATE INDEX IF NOT EXISTS idx_transacoes_natureza_movimento
  ON public.transacoes (natureza_movimento)
  WHERE natureza_movimento IS DISTINCT FROM 'operacional';

-- ----------------------------------------------------------------------------
-- 9. RPCs ATÔMICAS, CONCORRENTES (FOR UPDATE) E IDEMPOTENTES
-- ----------------------------------------------------------------------------

-- 9.1 Transferência interna entre contas (saída na origem + entrada no destino)
CREATE OR REPLACE FUNCTION public.rpc_executar_transferencia_contas(
  p_conta_origem_id uuid,
  p_conta_destino_id uuid,
  p_valor_centavos bigint,
  p_data_transferencia timestamptz DEFAULT now(),
  p_descricao text DEFAULT 'Transferência interna entre contas',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinica_id uuid := public.clinica_id();
  v_origem record;
  v_destino record;
  v_existente record;
  v_transfer_id uuid;
  v_tx_saida_id uuid;
  v_tx_entrada_id uuid;
  v_valor_numeric numeric(14,2);
  v_data_date date := (coalesce(p_data_transferencia, now()) AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para transferir entre contas.';
  END IF;

  IF NOT public.usuario_tem_permissao_financeira_v4(v_clinica_id, 'operar') THEN
    RAISE EXCEPTION 'Sem permissão financeira para executar transferências entre contas.';
  END IF;

  IF p_conta_origem_id IS NULL OR p_conta_destino_id IS NULL THEN
    RAISE EXCEPTION 'Informe conta de origem e conta de destino.';
  END IF;

  IF p_conta_origem_id = p_conta_destino_id THEN
    RAISE EXCEPTION 'Conta de origem e conta de destino devem ser diferentes.';
  END IF;

  IF p_valor_centavos IS NULL OR p_valor_centavos <= 0 THEN
    RAISE EXCEPTION 'Valor da transferência deve ser maior que zero.';
  END IF;

  -- Idempotência estrita
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existente
    FROM public.transferencias_contas
    WHERE idempotency_key = p_idempotency_key
      AND clinica_id = v_clinica_id
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', true,
        'idempotente', true,
        'transferencia_id', v_existente.id,
        'transacao_saida_id', v_existente.transacao_saida_id,
        'transacao_entrada_id', v_existente.transacao_entrada_id
      );
    END IF;
  END IF;

  -- Trava ordenada por UUID para evitar deadlock em concorrência
  IF p_conta_origem_id < p_conta_destino_id THEN
    SELECT * INTO v_origem FROM public.contas_financeiras WHERE id = p_conta_origem_id AND clinica_id = v_clinica_id FOR UPDATE;
    SELECT * INTO v_destino FROM public.contas_financeiras WHERE id = p_conta_destino_id AND clinica_id = v_clinica_id FOR UPDATE;
  ELSE
    SELECT * INTO v_destino FROM public.contas_financeiras WHERE id = p_conta_destino_id AND clinica_id = v_clinica_id FOR UPDATE;
    SELECT * INTO v_origem FROM public.contas_financeiras WHERE id = p_conta_origem_id AND clinica_id = v_clinica_id FOR UPDATE;
  END IF;

  IF v_origem.id IS NULL OR v_destino.id IS NULL THEN
    RAISE EXCEPTION 'Conta de origem ou destino não encontrada na clínica ativa.';
  END IF;

  IF v_origem.tipo = 'cartao_credito_empresarial' OR v_destino.tipo = 'cartao_credito_empresarial' THEN
    RAISE EXCEPTION 'Use o fluxo de pagamento de fatura para movimentações de cartão de crédito empresarial.';
  END IF;

  v_valor_numeric := round(p_valor_centavos::numeric / 100.0, 2);

  INSERT INTO public.transferencias_contas (
    clinica_id, conta_origem_id, conta_destino_id, valor_centavos,
    data_transferencia, descricao, idempotency_key, status, criado_por
  ) VALUES (
    v_clinica_id, p_conta_origem_id, p_conta_destino_id, p_valor_centavos,
    coalesce(p_data_transferencia, now()),
    coalesce(NULLIF(trim(p_descricao), ''), 'Transferência interna: ' || v_origem.nome || ' -> ' || v_destino.nome),
    NULLIF(trim(coalesce(p_idempotency_key, '')), ''),
    'concluida',
    v_uid
  ) RETURNING id INTO v_transfer_id;

  -- Perna 1: Saída na origem (natureza_movimento = 'transferencia_saida' -> fora do DRE)
  INSERT INTO public.transacoes (
    user_id, tipo, status, valor, valor_liquido, metodo_pagamento, data, data_liquidacao,
    descricao, categoria, observacoes, conta_financeira_id, natureza_movimento, transferencia_id
  ) VALUES (
    v_clinica_id, 'despesa', 'pago', v_valor_numeric, v_valor_numeric, 'transferencia',
    v_data_date, coalesce(p_data_transferencia, now()),
    'Transferência enviada para ' || v_destino.nome || ' — ' || coalesce(NULLIF(trim(p_descricao), ''), 'Transferência interna'),
    'Transferência Interna',
    '[conta:' || coalesce(v_origem.codigo_legado, v_origem.id::text) || '|' || v_origem.nome || '] [transferencia:' || v_transfer_id::text || ']',
    p_conta_origem_id, 'transferencia_saida', v_transfer_id
  ) RETURNING id INTO v_tx_saida_id;

  -- Perna 2: Entrada no destino (natureza_movimento = 'transferencia_entrada' -> fora do DRE)
  INSERT INTO public.transacoes (
    user_id, tipo, status, valor, valor_liquido, metodo_pagamento, data, data_liquidacao,
    descricao, categoria, observacoes, conta_financeira_id, natureza_movimento, transferencia_id
  ) VALUES (
    v_clinica_id, 'receita', 'pago', v_valor_numeric, v_valor_numeric, 'transferencia',
    v_data_date, coalesce(p_data_transferencia, now()),
    'Transferência recebida de ' || v_origem.nome || ' — ' || coalesce(NULLIF(trim(p_descricao), ''), 'Transferência interna'),
    'Transferência Interna',
    '[conta:' || coalesce(v_destino.codigo_legado, v_destino.id::text) || '|' || v_destino.nome || '] [transferencia:' || v_transfer_id::text || ']',
    p_conta_destino_id, 'transferencia_entrada', v_transfer_id
  ) RETURNING id INTO v_tx_entrada_id;

  UPDATE public.transferencias_contas
  SET transacao_saida_id = v_tx_saida_id,
      transacao_entrada_id = v_tx_entrada_id
  WHERE id = v_transfer_id;

  INSERT INTO public.audit_logs (user_id, acao, entidade, entidade_id, descricao, dados)
  VALUES (
    v_uid, 'criar', 'transferencia_conta', v_transfer_id::text,
    'Transferência interna entre contas concluída',
    jsonb_build_object(
      'valor_centavos', p_valor_centavos,
      'conta_origem_id', p_conta_origem_id,
      'conta_destino_id', p_conta_destino_id
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'idempotente', false,
    'transferencia_id', v_transfer_id,
    'transacao_saida_id', v_tx_saida_id,
    'transacao_entrada_id', v_tx_entrada_id
  );
END;
$$;

-- 9.2 Liquidação de recebível de cartão (evita dupla contabilização entre operadora e banco)
CREATE OR REPLACE FUNCTION public.rpc_liquidar_recebivel_cartao(
  p_recebivel_id uuid,
  p_conta_destino_id uuid,
  p_valor_recebido_centavos bigint,
  p_data_efetiva date DEFAULT CURRENT_DATE,
  p_taxa_antecipacao_centavos bigint DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinica_id uuid := public.clinica_id();
  v_rec record;
  v_destino record;
  v_operadora record;
  v_liquido_previsto bigint;
  v_diferenca bigint;
  v_tx_id uuid;
  v_valor_numeric numeric(14,2);
BEGIN
  IF v_uid IS NULL OR NOT public.usuario_tem_permissao_financeira_v4(v_clinica_id, 'operar') THEN
    RAISE EXCEPTION 'Sem permissão para liquidar recebível de cartão.';
  END IF;

  SELECT * INTO v_rec
  FROM public.recebiveis_cartao
  WHERE id = p_recebivel_id AND clinica_id = v_clinica_id
  FOR UPDATE;

  IF v_rec.id IS NULL THEN
    RAISE EXCEPTION 'Recebível de cartão não encontrado.';
  END IF;

  IF v_rec.status = 'liquidado' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotente', true,
      'recebivel_id', v_rec.id,
      'transacao_liquidacao_id', v_rec.transacao_liquidacao_id,
      'diferenca_conciliacao_centavos', v_rec.diferenca_conciliacao_centavos
    );
  END IF;

  SELECT * INTO v_destino
  FROM public.contas_financeiras
  WHERE id = p_conta_destino_id AND clinica_id = v_clinica_id
  FOR UPDATE;

  SELECT * INTO v_operadora
  FROM public.contas_financeiras
  WHERE id = v_rec.conta_operadora_id AND clinica_id = v_clinica_id;

  IF v_destino.id IS NULL THEN
    RAISE EXCEPTION 'Conta bancária de destino não encontrada.';
  END IF;

  IF p_valor_recebido_centavos IS NULL OR p_valor_recebido_centavos < 0 THEN
    RAISE EXCEPTION 'Valor efetivamente recebido inválido.';
  END IF;

  v_liquido_previsto := greatest(0, v_rec.valor_bruto_centavos - v_rec.taxa_operadora_centavos - coalesce(p_taxa_antecipacao_centavos, v_rec.taxa_antecipacao_centavos, 0));
  v_diferenca := p_valor_recebido_centavos - v_liquido_previsto;
  v_valor_numeric := round(p_valor_recebido_centavos::numeric / 100.0, 2);

  -- Registra entrada líquida efetiva na conta de destino (repasse_operadora) sem duplicar na operadora
  INSERT INTO public.transacoes (
    user_id, tipo, status, valor, valor_liquido, metodo_pagamento,
    data, data_liquidacao, descricao, categoria, observacoes,
    orcamento_id, conta_financeira_id, natureza_movimento, recebivel_cartao_id
  ) VALUES (
    v_clinica_id, 'receita', 'pago', v_valor_numeric, v_valor_numeric, 'cartao',
    coalesce(p_data_efetiva, CURRENT_DATE), (coalesce(p_data_efetiva, CURRENT_DATE)::timestamp AT TIME ZONE 'America/Sao_Paulo'),
    'Repasse ' || coalesce(v_operadora.nome, 'Operadora') || ' (' || v_rec.numero_parcela || '/' || v_rec.total_parcelas || ')' ||
      CASE WHEN coalesce(v_rec.descricao, '') <> '' THEN ' — ' || v_rec.descricao ELSE '' END,
    'Repasse de Cartão',
    '[conta:' || coalesce(v_destino.codigo_legado, v_destino.id::text) || '|' || v_destino.nome || '] [recebivel:' || v_rec.id::text || ']',
    v_rec.orcamento_id, p_conta_destino_id, 'repasse_operadora', v_rec.id
  ) RETURNING id INTO v_tx_id;

  UPDATE public.recebiveis_cartao
  SET conta_destino_id = p_conta_destino_id,
      taxa_antecipacao_centavos = coalesce(p_taxa_antecipacao_centavos, taxa_antecipacao_centavos, 0),
      valor_liquido_previsto_centavos = v_liquido_previsto,
      data_efetiva_repasse = coalesce(p_data_efetiva, CURRENT_DATE),
      valor_efetivamente_recebido_centavos = p_valor_recebido_centavos,
      diferenca_conciliacao_centavos = v_diferenca,
      status = 'liquidado',
      transacao_liquidacao_id = v_tx_id,
      atualizado_em = now()
  WHERE id = v_rec.id;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotente', false,
    'recebivel_id', v_rec.id,
    'transacao_liquidacao_id', v_tx_id,
    'diferenca_conciliacao_centavos', v_diferenca
  );
END;
$$;

-- 9.3 Pagamento de fatura de cartão empresarial (NÃO duplica despesas já lançadas)
CREATE OR REPLACE FUNCTION public.rpc_pagar_fatura_cartao(
  p_fatura_id uuid,
  p_conta_pagamento_id uuid,
  p_valor_pago_centavos bigint,
  p_data_pagamento date DEFAULT CURRENT_DATE,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinica_id uuid := public.clinica_id();
  v_fatura record;
  v_cartao record;
  v_banco record;
  v_tx_id uuid;
  v_novo_pago bigint;
  v_novo_status text;
  v_valor_numeric numeric(14,2);
BEGIN
  IF v_uid IS NULL OR NOT public.usuario_tem_permissao_financeira_v4(v_clinica_id, 'operar') THEN
    RAISE EXCEPTION 'Sem permissão para pagar fatura de cartão.';
  END IF;

  SELECT * INTO v_fatura
  FROM public.faturas_cartao
  WHERE id = p_fatura_id AND clinica_id = v_clinica_id
  FOR UPDATE;

  IF v_fatura.id IS NULL THEN
    RAISE EXCEPTION 'Fatura de cartão não encontrada.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND v_fatura.idempotency_key = p_idempotency_key THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotente', true,
      'fatura_id', v_fatura.id,
      'transacao_pagamento_id', v_fatura.transacao_pagamento_id,
      'status', v_fatura.status
    );
  END IF;

  IF v_fatura.status = 'paga' THEN
    RAISE EXCEPTION 'Esta fatura já está totalmente paga.';
  END IF;

  IF p_valor_pago_centavos IS NULL OR p_valor_pago_centavos <= 0 THEN
    RAISE EXCEPTION 'Valor pago da fatura deve ser maior que zero.';
  END IF;

  SELECT * INTO v_cartao FROM public.contas_financeiras WHERE id = v_fatura.conta_cartao_id AND clinica_id = v_clinica_id;
  SELECT * INTO v_banco FROM public.contas_financeiras WHERE id = p_conta_pagamento_id AND clinica_id = v_clinica_id FOR UPDATE;

  IF v_banco.id IS NULL OR v_banco.tipo = 'cartao_credito_empresarial' THEN
    RAISE EXCEPTION 'Selecione uma conta bancária válida para pagar a fatura.';
  END IF;

  v_valor_numeric := round(p_valor_pago_centavos::numeric / 100.0, 2);

  -- Saída financeira marcada como pagamento_fatura (NÃO contabilizada como nova despesa no DRE)
  INSERT INTO public.transacoes (
    user_id, tipo, status, valor, valor_liquido, metodo_pagamento,
    data, data_liquidacao, descricao, categoria, observacoes,
    conta_financeira_id, natureza_movimento, fatura_cartao_id
  ) VALUES (
    v_clinica_id, 'despesa', 'pago', v_valor_numeric, v_valor_numeric, 'transferencia',
    coalesce(p_data_pagamento, CURRENT_DATE), (coalesce(p_data_pagamento, CURRENT_DATE)::timestamp AT TIME ZONE 'America/Sao_Paulo'),
    'Pagamento de Fatura ' || coalesce(v_cartao.nome, 'Cartão') || ' (' || v_fatura.competencia || ')',
    'Pagamento de Fatura',
    '[conta:' || coalesce(v_banco.codigo_legado, v_banco.id::text) || '|' || v_banco.nome || '] [fatura:' || v_fatura.id::text || ']',
    p_conta_pagamento_id, 'pagamento_fatura', v_fatura.id
  ) RETURNING id INTO v_tx_id;

  v_novo_pago := v_fatura.valor_pago_centavos + p_valor_pago_centavos;
  v_novo_status := CASE WHEN v_novo_pago >= v_fatura.valor_total_centavos THEN 'paga' ELSE 'paga_parcial' END;

  UPDATE public.faturas_cartao
  SET valor_pago_centavos = v_novo_pago,
      status = v_novo_status,
      conta_pagamento_id = p_conta_pagamento_id,
      data_pagamento = coalesce(p_data_pagamento, CURRENT_DATE),
      transacao_pagamento_id = v_tx_id,
      idempotency_key = coalesce(NULLIF(trim(coalesce(p_idempotency_key, '')), ''), idempotency_key),
      atualizado_em = now()
  WHERE id = v_fatura.id;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotente', false,
    'fatura_id', v_fatura.id,
    'transacao_pagamento_id', v_tx_id,
    'status', v_novo_status,
    'valor_pago_centavos', v_novo_pago
  );
END;
$$;

-- 9.4 Registro de ajuste justificado de saldo na conciliação (auditado e imutável)
CREATE OR REPLACE FUNCTION public.rpc_registrar_ajuste_conciliacao(
  p_conta_id uuid,
  p_conciliacao_id uuid,
  p_valor_ajuste_centavos bigint,
  p_data_ajuste timestamptz,
  p_motivo text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinica_id uuid := public.clinica_id();
  v_email text := coalesce(auth.jwt()->>'email', '');
  v_conta record;
  v_tx_id uuid;
  v_ajuste_id uuid;
  v_abs_numeric numeric(14,2);
  v_tipo text;
  v_data_date date := (coalesce(p_data_ajuste, now()) AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF v_uid IS NULL OR NOT public.usuario_tem_permissao_financeira_v4(v_clinica_id, 'ajustar_saldo') THEN
    RAISE EXCEPTION 'Permissão administrativa obrigatória para registrar ajuste de saldo.';
  END IF;

  IF p_motivo IS NULL OR length(trim(p_motivo)) < 5 THEN
    RAISE EXCEPTION 'Informe um motivo detalhado (mínimo de 5 caracteres) para o ajuste de saldo.';
  END IF;

  IF p_valor_ajuste_centavos IS NULL OR p_valor_ajuste_centavos = 0 THEN
    RAISE EXCEPTION 'O valor do ajuste deve ser diferente de zero.';
  END IF;

  SELECT * INTO v_conta
  FROM public.contas_financeiras
  WHERE id = p_conta_id AND clinica_id = v_clinica_id
  FOR UPDATE;

  IF v_conta.id IS NULL THEN
    RAISE EXCEPTION 'Conta financeira não encontrada na clínica ativa.';
  END IF;

  v_tipo := CASE WHEN p_valor_ajuste_centavos > 0 THEN 'receita' ELSE 'despesa' END;
  v_abs_numeric := round(abs(p_valor_ajuste_centavos)::numeric / 100.0, 2);

  INSERT INTO public.transacoes (
    user_id, tipo, status, valor, valor_liquido, metodo_pagamento,
    data, data_liquidacao, descricao, categoria, observacoes,
    conta_financeira_id, natureza_movimento, conciliado, conciliado_em, conciliacao_id
  ) VALUES (
    v_clinica_id, v_tipo, 'pago', v_abs_numeric, v_abs_numeric, 'transferencia',
    v_data_date, coalesce(p_data_ajuste, now()),
    'Ajuste de Conciliação (' || v_conta.nome || '): ' || trim(p_motivo),
    'Ajuste de Conciliação',
    '[conta:' || coalesce(v_conta.codigo_legado, v_conta.id::text) || '|' || v_conta.nome || '] [ajuste_conciliacao]',
    p_conta_id, 'ajuste_conciliacao', true, now(), p_conciliacao_id
  ) RETURNING id INTO v_tx_id;

  INSERT INTO public.ajustes_saldo_conta (
    clinica_id, conta_financeira_id, conciliacao_id, valor_ajuste_centavos,
    data_ajuste, motivo, transacao_ajuste_id, usuario_id, usuario_email
  ) VALUES (
    v_clinica_id, p_conta_id, p_conciliacao_id, p_valor_ajuste_centavos,
    coalesce(p_data_ajuste, now()), trim(p_motivo), v_tx_id, v_uid, v_email
  ) RETURNING id INTO v_ajuste_id;

  INSERT INTO public.audit_logs (user_id, acao, entidade, entidade_id, descricao, ator_email, dados)
  VALUES (
    v_uid, 'ajuste_saldo', 'conta_financeira', p_conta_id::text,
    'Ajuste justificado de conciliação: ' || trim(p_motivo),
    v_email,
    jsonb_build_object(
      'ajuste_id', v_ajuste_id,
      'conciliacao_id', p_conciliacao_id,
      'valor_ajuste_centavos', p_valor_ajuste_centavos,
      'transacao_ajuste_id', v_tx_id
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'ajuste_id', v_ajuste_id,
    'transacao_ajuste_id', v_tx_id
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. RLS MULTI-CLÍNICA E REVOGAÇÃO ESTRITA DE ACESSO ANÔNIMO
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'contas_financeiras',
    'contas_padrao_meio_pagamento',
    'operadora_taxas_config',
    'recebiveis_cartao',
    'cartoes_credito_config',
    'faturas_cartao',
    'transferencias_contas',
    'conciliacoes_bancarias',
    'extratos_importados',
    'conciliacao_itens',
    'ajustes_saldo_conta'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon;', v_tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', v_tbl);
  END LOOP;
END $$;

-- Ajustes de saldo são imutáveis (sem UPDATE/DELETE mesmo para authenticated)
REVOKE UPDATE, DELETE ON TABLE public.ajustes_saldo_conta FROM authenticated;

-- Políticas por tabela
DROP POLICY IF EXISTS pol_contas_fin_select ON public.contas_financeiras;
CREATE POLICY pol_contas_fin_select ON public.contas_financeiras FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_contas_fin_write ON public.contas_financeiras;
CREATE POLICY pol_contas_fin_write ON public.contas_financeiras FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'));

DROP POLICY IF EXISTS pol_padrao_meio_select ON public.contas_padrao_meio_pagamento;
CREATE POLICY pol_padrao_meio_select ON public.contas_padrao_meio_pagamento FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_padrao_meio_write ON public.contas_padrao_meio_pagamento;
CREATE POLICY pol_padrao_meio_write ON public.contas_padrao_meio_pagamento FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'));

DROP POLICY IF EXISTS pol_op_taxas_select ON public.operadora_taxas_config;
CREATE POLICY pol_op_taxas_select ON public.operadora_taxas_config FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_op_taxas_write ON public.operadora_taxas_config;
CREATE POLICY pol_op_taxas_write ON public.operadora_taxas_config FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'));

DROP POLICY IF EXISTS pol_rec_cartao_select ON public.recebiveis_cartao;
CREATE POLICY pol_rec_cartao_select ON public.recebiveis_cartao FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_rec_cartao_write ON public.recebiveis_cartao;
CREATE POLICY pol_rec_cartao_write ON public.recebiveis_cartao FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'));

DROP POLICY IF EXISTS pol_cartao_cfg_select ON public.cartoes_credito_config;
CREATE POLICY pol_cartao_cfg_select ON public.cartoes_credito_config FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_cartao_cfg_write ON public.cartoes_credito_config;
CREATE POLICY pol_cartao_cfg_write ON public.cartoes_credito_config FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'));

DROP POLICY IF EXISTS pol_faturas_select ON public.faturas_cartao;
CREATE POLICY pol_faturas_select ON public.faturas_cartao FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_faturas_write ON public.faturas_cartao;
CREATE POLICY pol_faturas_write ON public.faturas_cartao FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'));

DROP POLICY IF EXISTS pol_transf_select ON public.transferencias_contas;
CREATE POLICY pol_transf_select ON public.transferencias_contas FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_transf_write ON public.transferencias_contas;
CREATE POLICY pol_transf_write ON public.transferencias_contas FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'operar'));

DROP POLICY IF EXISTS pol_concil_select ON public.conciliacoes_bancarias;
CREATE POLICY pol_concil_select ON public.conciliacoes_bancarias FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_concil_write ON public.conciliacoes_bancarias;
CREATE POLICY pol_concil_write ON public.conciliacoes_bancarias FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'conciliar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'conciliar'));

DROP POLICY IF EXISTS pol_extrato_imp_select ON public.extratos_importados;
CREATE POLICY pol_extrato_imp_select ON public.extratos_importados FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_extrato_imp_write ON public.extratos_importados;
CREATE POLICY pol_extrato_imp_write ON public.extratos_importados FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'conciliar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'conciliar'));

DROP POLICY IF EXISTS pol_concil_itens_select ON public.conciliacao_itens;
CREATE POLICY pol_concil_itens_select ON public.conciliacao_itens FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_concil_itens_write ON public.conciliacao_itens;
CREATE POLICY pol_concil_itens_write ON public.conciliacao_itens FOR ALL TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'conciliar'))
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'conciliar'));

DROP POLICY IF EXISTS pol_ajustes_select ON public.ajustes_saldo_conta;
CREATE POLICY pol_ajustes_select ON public.ajustes_saldo_conta FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao_financeira_v4(clinica_id, 'visualizar'));
DROP POLICY IF EXISTS pol_ajustes_insert ON public.ajustes_saldo_conta;
CREATE POLICY pol_ajustes_insert ON public.ajustes_saldo_conta FOR INSERT TO authenticated
  WITH CHECK (public.usuario_tem_permissao_financeira_v4(clinica_id, 'ajustar_saldo'));

-- Revogar RPCs de anon e conceder apenas a authenticated
REVOKE ALL ON FUNCTION public.usuario_tem_permissao_financeira_v4(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usuario_tem_permissao_financeira_v4(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_executar_transferencia_contas(uuid, uuid, bigint, timestamptz, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_executar_transferencia_contas(uuid, uuid, bigint, timestamptz, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_liquidar_recebivel_cartao(uuid, uuid, bigint, date, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_liquidar_recebivel_cartao(uuid, uuid, bigint, date, bigint) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_pagar_fatura_cartao(uuid, uuid, bigint, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_pagar_fatura_cartao(uuid, uuid, bigint, date, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_registrar_ajuste_conciliacao(uuid, uuid, bigint, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_registrar_ajuste_conciliacao(uuid, uuid, bigint, timestamptz, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
