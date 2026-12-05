-- ==============================================================================
-- MIGRATION: HOTFIX V4.0.1 - COMPLEMENTAÇÃO CADASTRAL SEGURA EM CONTRATO PENDENTE
-- Data: 2026-12-05
-- Branch: hotfix/v4.0.1-dados-cadastrais-contrato
-- Objetivo:
--   Corrigir conflito entre o trigger `trg_garantir_imutabilidade_contrato`
--   (V3.0.1) e a operação `update_snapshot` da Edge Function `contrato-publico`
--   em contratos PENDENTES pré-assinados pela profissional (assinado_em IS NULL).
--
-- Garantias de Segurança (ZERO enfraquecimento):
--   1. Contratos ASSINADOS / FORMALIZADOS (REGRA 1 e REGRA 2) permanecem 100%
--      estritamente imutáveis (nenhuma alteração na REGRA 1 ou REGRA 2).
--   2. Contratos PENDENTES pré-assinados (REGRA 3) mantêm 100% das proteções
--      de retificação forense (REGRA 3C, incluindo equivalência numérica e
--      incremento sequencial +1) e de assinatura do paciente.
--   3. Nova transição estritamente controlada em REGRA 3B (`v_eh_complementacao_cadastral`):
--      - Permite EXCLUSIVAMENTE preencher campos anteriormente VAZIOS/placeholder
--        dentre {cpf, endereco, telefone} em `itens->'paciente'` de contrato pendente.
--      - Proíbe alterar QUALQUER coluna da tabela (exceto `itens` e `atualizado_em`).
--      - Proíbe alterar QUALQUER seção JSONB fora de `paciente` (financeiro,
--        orcamento, procedimentos, parcelas, clinica, assinaturas, token, versao,
--        status, cláusulas, termoUsoImagem, etc.).
--      - Proíbe alterar QUALQUER campo de identidade ou protegido dentro de `paciente`
--        (id, nome, responsavelLegal, rg, email, dataNascimento, idade, profissao,
--        estadoCivil, ou chaves extras).
--      - Proíbe SOBRESCREVER ou APAGAR `cpf`, `endereco` ou `telefone` já preenchidos.
--      - Exige CPF com 11 dígitos numéricos não-repetidos quando preenchido.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.garantir_imutabilidade_contrato_v3()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_formalizado_paciente boolean := false;
  v_tem_preassinatura_dra boolean := false;
  v_qtd_versoes_old integer := 0;
  v_qtd_versoes_new integer := 0;
  v_qtd_revogados_old integer := 0;
  v_qtd_revogados_new integer := 0;
  v_ultima_arquivada jsonb;
  v_orcamento_id text;
  v_linhas_orcamento integer := 0;
  v_eh_assinatura_paciente boolean := false;
  v_eh_metadata_admin boolean := false;
  v_eh_complementacao_cadastral boolean := false;
  v_old_pac jsonb;
  v_new_pac jsonb;
  v_old_cpf text;
  v_new_cpf text;
  v_new_cpf_digits text;
  v_old_end text;
  v_new_end text;
  v_old_tel text;
  v_new_tel text;
  v_new_tel_digits text;
BEGIN
  -- Se o documento não for do tipo 'contrato', permite a alteração normalmente
  IF OLD.tipo IS DISTINCT FROM 'contrato' THEN
    RETURN NEW;
  END IF;

  -- ---------------------------------------------------------------------------
  -- REGRA 1: DETECÇÃO ROBUSTA DE FORMALIZAÇÃO BILATERAL / ASSINATURA DO PACIENTE
  -- (Inclusive proteção de contratos históricos com assinaturaDra, independentemente de outros indicadores)
  -- ---------------------------------------------------------------------------
  v_formalizado_paciente := (
    OLD.assinado_em IS NOT NULL
    OR OLD.assinatura_data IS NOT NULL
    OR (OLD.itens IS NOT NULL AND OLD.itens->'assinaturaPaciente' IS NOT NULL AND jsonb_typeof(OLD.itens->'assinaturaPaciente') = 'object')
    OR (OLD.itens IS NOT NULL AND OLD.itens->'assinaturaDra' IS NOT NULL AND jsonb_typeof(OLD.itens->'assinaturaDra') != 'null')
    OR (OLD.itens IS NOT NULL AND OLD.itens->>'assinaturaDra' IS NOT NULL)
    OR (OLD.itens IS NOT NULL AND OLD.itens->>'statusAssinaturaPaciente' = 'assinado')
    OR (OLD.itens IS NOT NULL AND OLD.itens->>'isFormalizadoTotal' = 'true')
    OR (OLD.itens IS NOT NULL AND OLD.itens->>'status' IN ('formalizado', 'assinado'))
  );

  -- ---------------------------------------------------------------------------
  -- REGRA 2: CONTRATO FORMALIZADO / ASSINADO (BLINDAGEM TOTAL - INALTERADA)
  -- ---------------------------------------------------------------------------
  IF v_formalizado_paciente THEN
    -- A) Imutabilidade de colunas estruturais e de dados da tabela documentos_clinicos
    IF (NEW.identificador IS DISTINCT FROM OLD.identificador)
       OR ((NEW.itens->>'contratoId') IS DISTINCT FROM (OLD.itens->>'contratoId')) THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o identificador de um contrato formalizado.';
    END IF;

    IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o paciente de um contrato formalizado.';
    END IF;

    IF NEW.paciente_nome IS DISTINCT FROM OLD.paciente_nome THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o nome do paciente de um contrato formalizado.';
    END IF;

    IF NEW.tipo IS DISTINCT FROM OLD.tipo THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o tipo de um contrato formalizado.';
    END IF;

    IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido transferir a titularidade de clínica de um contrato formalizado.';
    END IF;

    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o criador de um contrato formalizado.';
    END IF;

    IF NEW.conteudo IS DISTINCT FROM OLD.conteudo THEN
      RAISE EXCEPTION 'Violação de integridade: O conteúdo textual de um contrato formalizado é estritamente imutável.';
    END IF;

    IF NEW.titulo IS DISTINCT FROM OLD.titulo THEN
      RAISE EXCEPTION 'Violação de integridade: O título de um contrato formalizado é estritamente imutável.';
    END IF;

    IF NEW.valor_total IS DISTINCT FROM OLD.valor_total THEN
      RAISE EXCEPTION 'Violação de integridade: O valor financeiro de um contrato formalizado é estritamente imutável.';
    END IF;

    IF (OLD.assinado_em IS NOT NULL) AND NEW.assinado_em IS DISTINCT FROM OLD.assinado_em THEN
      RAISE EXCEPTION 'Violação de integridade: O carimbo de formalização de um contrato formalizado não pode ser alterado.';
    END IF;

    IF (OLD.assinatura_data IS NOT NULL) AND NEW.assinatura_data IS DISTINCT FROM OLD.assinatura_data THEN
      RAISE EXCEPTION 'Violação de integridade: A data de assinatura de um contrato formalizado não pode ser alterada.';
    END IF;

    IF NEW.assinante_nome IS DISTINCT FROM OLD.assinante_nome
       OR NEW.dentista IS DISTINCT FROM OLD.dentista
       OR NEW.criado_em IS DISTINCT FROM OLD.criado_em THEN
      RAISE EXCEPTION 'Violação de integridade: Colunas documentais de contrato formalizado são estritamente imutáveis.';
    END IF;

    -- B) Imutabilidade integral de 'itens' (exceto whitelist de metadados administrativos)
    IF (OLD.itens IS NOT NULL) THEN
      IF (OLD.itens - '{pdfUrl,pdf_url,pdfPath,pdfGeradoEm,dadosAuditoria,metadataAuditoria}'::text[])
         IS DISTINCT FROM
         (NEW.itens - '{pdfUrl,pdf_url,pdfPath,pdfGeradoEm,dadosAuditoria,metadataAuditoria}'::text[]) THEN
        RAISE EXCEPTION 'Violação de integridade: Modificação proibida em contrato formalizado. Todos os termos, cláusulas, financeiro e assinaturas são estritamente imutáveis; apenas metadados de PDF e auditoria são permitidos.';
      END IF;

      -- Proteção específica e integral de assinaturaDra histórica se presente
      IF (OLD.itens->'assinaturaDra' IS NOT NULL AND jsonb_typeof(OLD.itens->'assinaturaDra') != 'null')
         AND (NEW.itens->'assinaturaDra') IS DISTINCT FROM (OLD.itens->'assinaturaDra') THEN
        RAISE EXCEPTION 'Violação de integridade: A assinatura histórica da profissional titular (assinaturaDra) é estritamente imutável.';
      END IF;

      -- O status formalizado não pode ser revertido
      IF NEW.itens->>'status' NOT IN ('formalizado', 'assinado') THEN
        RAISE EXCEPTION 'Violação de integridade: O status de um contrato formalizado não pode ser revertido.';
      END IF;

      -- Se já possuía assinatura do paciente, ela não pode ser corrompida ou excluída
      IF (OLD.itens->'assinaturaPaciente' IS NOT NULL AND jsonb_typeof(OLD.itens->'assinaturaPaciente') = 'object')
         AND (NEW.itens->'assinaturaPaciente') IS DISTINCT FROM (OLD.itens->'assinaturaPaciente') THEN
        RAISE EXCEPTION 'Violação de integridade: A assinatura formalizada do paciente não pode ser modificada.';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  -- ---------------------------------------------------------------------------
  -- REGRA 3: CONTRATO PENDENTE COM PRÉ-ASSINATURA DA PROFISSIONAL
  -- (Ainda aguardando assinatura do paciente: assinado_em IS NULL)
  -- ---------------------------------------------------------------------------
  v_tem_preassinatura_dra := (
    OLD.itens IS NOT NULL
    AND OLD.itens->'assinaturaDentista' IS NOT NULL
    AND jsonb_typeof(OLD.itens->'assinaturaDentista') = 'object'
  );

  IF v_tem_preassinatura_dra THEN
    -- A) Imutabilidade cadastral absoluta em propostas emitidas
    IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o paciente de um contrato emitido.';
    END IF;

    IF NEW.paciente_nome IS DISTINCT FROM OLD.paciente_nome THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o nome do paciente de um contrato emitido.';
    END IF;

    IF (NEW.identificador IS DISTINCT FROM OLD.identificador)
       OR ((NEW.itens->>'contratoId') IS DISTINCT FROM (OLD.itens->>'contratoId')) THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o identificador CTR de um contrato emitido.';
    END IF;

    IF NEW.tipo IS DISTINCT FROM OLD.tipo THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar o tipo de um contrato emitido.';
    END IF;

    IF NEW.clinica_id IS DISTINCT FROM OLD.clinica_id THEN
      RAISE EXCEPTION 'Violação de integridade: Não é permitido alterar a clínica de um contrato emitido.';
    END IF;

    -- B) TRANSIÇÕES AUTORIZADAS QUANDO CONTEÚDO E FINANCEIRO NÃO MUDAM:
    IF (NEW.conteudo IS NOT DISTINCT FROM OLD.conteudo)
       AND ((NEW.itens->'financeiro') IS NOT DISTINCT FROM (OLD.itens->'financeiro')) THEN

      -- 1. Transição Autorizada: Assinatura do Paciente
      v_eh_assinatura_paciente := (
        OLD.assinado_em IS NULL
        AND NEW.assinado_em IS NOT NULL
        AND (OLD.itens->'assinaturaPaciente' IS NULL OR jsonb_typeof(OLD.itens->'assinaturaPaciente') = 'null')
        AND (NEW.itens->'assinaturaPaciente' IS NOT NULL AND jsonb_typeof(NEW.itens->'assinaturaPaciente') = 'object')
      );

      -- 2. Transição Autorizada: Atualização Puramente Administrativa de Metadados
      -- Aplica whitelist estrita tanto às propriedades JSONB quanto a TODAS as colunas da tabela
      v_eh_metadata_admin := (
        (OLD.itens - '{pdfUrl,pdf_url,pdfPath,pdfGeradoEm,dadosAuditoria,metadataAuditoria}'::text[])
        IS NOT DISTINCT FROM
        (NEW.itens - '{pdfUrl,pdf_url,pdfPath,pdfGeradoEm,dadosAuditoria,metadataAuditoria}'::text[])
        AND NEW.id IS NOT DISTINCT FROM OLD.id
        AND NEW.identificador IS NOT DISTINCT FROM OLD.identificador
        AND NEW.paciente_id IS NOT DISTINCT FROM OLD.paciente_id
        AND NEW.paciente_nome IS NOT DISTINCT FROM OLD.paciente_nome
        AND NEW.tipo IS NOT DISTINCT FROM OLD.tipo
        AND NEW.clinica_id IS NOT DISTINCT FROM OLD.clinica_id
        AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id
        AND NEW.titulo IS NOT DISTINCT FROM OLD.titulo
        AND NEW.conteudo IS NOT DISTINCT FROM OLD.conteudo
        AND NEW.valor_total IS NOT DISTINCT FROM OLD.valor_total
        AND NEW.dentista IS NOT DISTINCT FROM OLD.dentista
        AND NEW.assinado_em IS NOT DISTINCT FROM OLD.assinado_em
        AND NEW.assinatura_data IS NOT DISTINCT FROM OLD.assinatura_data
        AND NEW.assinante_nome IS NOT DISTINCT FROM OLD.assinante_nome
        AND NEW.criado_em IS NOT DISTINCT FROM OLD.criado_em
      );

      -- 3. Transição Autorizada (Hotfix V4.0.1): Complementação Cadastral Estrita de Contrato Pendente
      -- Permite EXCLUSIVAMENTE preencher campos anteriormente vazios/placeholder dentre {cpf, endereco, telefone}
      -- em `itens->'paciente'`, preservando integralmente todas as colunas da tabela, todas as demais seções
      -- do contrato e todos os dados já registrados (sem sobrescrever CPF/endereço/telefone preenchidos).
      IF NOT v_eh_assinatura_paciente
         AND NOT v_eh_metadata_admin
         AND OLD.assinado_em IS NULL
         AND NEW.assinado_em IS NULL
         AND NEW.assinatura_data IS NULL
         AND NEW.id IS NOT DISTINCT FROM OLD.id
         AND NEW.identificador IS NOT DISTINCT FROM OLD.identificador
         AND NEW.paciente_id IS NOT DISTINCT FROM OLD.paciente_id
         AND NEW.paciente_nome IS NOT DISTINCT FROM OLD.paciente_nome
         AND NEW.tipo IS NOT DISTINCT FROM OLD.tipo
         AND NEW.clinica_id IS NOT DISTINCT FROM OLD.clinica_id
         AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id
         AND NEW.titulo IS NOT DISTINCT FROM OLD.titulo
         AND NEW.conteudo IS NOT DISTINCT FROM OLD.conteudo
         AND NEW.valor_total IS NOT DISTINCT FROM OLD.valor_total
         AND NEW.dentista IS NOT DISTINCT FROM OLD.dentista
         AND NEW.assinante_nome IS NOT DISTINCT FROM OLD.assinante_nome
         AND NEW.criado_em IS NOT DISTINCT FROM OLD.criado_em
         AND NEW.itens IS NOT NULL
         AND (OLD.itens - 'paciente') IS NOT DISTINCT FROM (NEW.itens - 'paciente')
         AND NEW.itens->'paciente' IS NOT NULL
         AND jsonb_typeof(NEW.itens->'paciente') = 'object' THEN

        v_old_pac := CASE
          WHEN OLD.itens->'paciente' IS NOT NULL AND jsonb_typeof(OLD.itens->'paciente') = 'object'
            THEN OLD.itens->'paciente'
          ELSE '{}'::jsonb
        END;
        v_new_pac := NEW.itens->'paciente';

        -- Todos os campos fora de {cpf, endereco, telefone} dentro de `paciente` devem ser idênticos
        IF (v_old_pac - '{cpf,endereco,telefone}'::text[])
           IS NOT DISTINCT FROM
           (v_new_pac - '{cpf,endereco,telefone}'::text[]) THEN

          v_old_cpf := lower(btrim(COALESCE(v_old_pac->>'cpf', '')));
          v_new_cpf := btrim(COALESCE(v_new_pac->>'cpf', ''));
          v_new_cpf_digits := regexp_replace(v_new_cpf, '[^0-9]', '', 'g');

          v_old_end := lower(btrim(COALESCE(v_old_pac->>'endereco', '')));
          v_new_end := btrim(COALESCE(v_new_pac->>'endereco', ''));

          v_old_tel := lower(btrim(COALESCE(v_old_pac->>'telefone', '')));
          v_new_tel := btrim(COALESCE(v_new_pac->>'telefone', ''));
          v_new_tel_digits := regexp_replace(v_new_tel, '[^0-9]', '', 'g');

          -- Regra estrita por campo:
          -- - Se já estava preenchido com valor válido em OLD -> NÃO pode mudar (proibida sobrescrita ou apagamento).
          -- - Se estava vazio/placeholder em OLD e mudou -> novo valor deve ser válido e não-vazio.
          IF (
            -- CPF
            (
              (v_new_pac->>'cpf') IS NOT DISTINCT FROM (v_old_pac->>'cpf')
              OR (
                v_old_cpf IN ('', 'não informado', 'nao informado', 'não informada', 'nao informada', 'null', 'undefined')
                AND length(v_new_cpf_digits) = 11
                AND v_new_cpf_digits !~ '^([0-9])\1{10}$'
              )
            )
            AND
            -- ENDEREÇO
            (
              (v_new_pac->>'endereco') IS NOT DISTINCT FROM (v_old_pac->>'endereco')
              OR (
                v_old_end IN ('', 'não informado', 'nao informado', 'não informada', 'nao informada', 'null', 'undefined')
                AND lower(v_new_end) NOT IN ('', 'não informado', 'nao informado', 'não informada', 'nao informada', 'null', 'undefined')
                AND length(v_new_end) >= 5
              )
            )
            AND
            -- TELEFONE
            (
              (v_new_pac->>'telefone') IS NOT DISTINCT FROM (v_old_pac->>'telefone')
              OR (
                v_old_tel IN ('', 'não informado', 'nao informado', 'não informada', 'nao informada', 'null', 'undefined')
                AND length(v_new_tel_digits) >= 8
              )
            )
          ) THEN
            v_eh_complementacao_cadastral := true;
          END IF;
        END IF;
      END IF;

      IF v_eh_assinatura_paciente THEN
        -- AJUSTE 1: COMPARAÇÃO INTEGRAL DOS DADOS CONTRATUAIS NA FORMALIZAÇÃO
        -- Permite exclusivamente as propriedades de assinatura e formalização:
        -- {assinaturaPaciente, status, statusAssinaturaPaciente, isFormalizadoTotal, assinadoEm, termoUsoImagem, pdfUrl, pdf_url, pdfPath, pdfGeradoEm, dadosAuditoria, metadataAuditoria}
        IF (OLD.itens - '{assinaturaPaciente,status,statusAssinaturaPaciente,isFormalizadoTotal,assinadoEm,termoUsoImagem,pdfUrl,pdf_url,pdfPath,pdfGeradoEm,dadosAuditoria,metadataAuditoria}'::text[])
           IS DISTINCT FROM
           (NEW.itens - '{assinaturaPaciente,status,statusAssinaturaPaciente,isFormalizadoTotal,assinadoEm,termoUsoImagem,pdfUrl,pdf_url,pdfPath,pdfGeradoEm,dadosAuditoria,metadataAuditoria}'::text[]) THEN
          RAISE EXCEPTION 'Violação de integridade: Comparação integral falhou. Cláusulas, procedimentos, parcelas, financeiro, tokens ou termos contratuais não podem sofrer qualquer alteração durante a assinatura do paciente.';
        END IF;

        -- Validação estrita do consentimento de uso de imagem (anti-adulteração de termoUsoImagem):
        IF (NEW.itens->'termoUsoImagem') IS DISTINCT FROM (OLD.itens->'termoUsoImagem') THEN
          IF NEW.itens->'termoUsoImagem' IS NULL
             OR jsonb_typeof(NEW.itens->'termoUsoImagem') != 'object'
             OR (((NEW.itens->'termoUsoImagem') - '{ativo,autorizado,usoDidaticoCientifico,usoPublicitarioRedesSociais,identificacaoFacialVoz,depoimentos,canalContatoLgpd}'::text[]) IS DISTINCT FROM '{}'::jsonb)
             OR (NEW.itens->'termoUsoImagem'->'autorizado' IS NOT NULL AND jsonb_typeof(NEW.itens->'termoUsoImagem'->'autorizado') != 'boolean') THEN
            RAISE EXCEPTION 'Violação de integridade: O consentimento de uso de imagem contém propriedades não autorizadas ou estrutura inválida.';
          END IF;
        END IF;

        -- Colunas da tabela na formalização: apenas assinado_em, assinatura_data, assinante_nome e atualizado_em podem mudar
        IF NEW.id IS DISTINCT FROM OLD.id
           OR NEW.identificador IS DISTINCT FROM OLD.identificador
           OR NEW.paciente_id IS DISTINCT FROM OLD.paciente_id
           OR NEW.paciente_nome IS DISTINCT FROM OLD.paciente_nome
           OR NEW.tipo IS DISTINCT FROM OLD.tipo
           OR NEW.clinica_id IS DISTINCT FROM OLD.clinica_id
           OR NEW.user_id IS DISTINCT FROM OLD.user_id
           OR NEW.titulo IS DISTINCT FROM OLD.titulo
           OR NEW.conteudo IS DISTINCT FROM OLD.conteudo
           OR NEW.valor_total IS DISTINCT FROM OLD.valor_total
           OR NEW.dentista IS DISTINCT FROM OLD.dentista
           OR NEW.criado_em IS DISTINCT FROM OLD.criado_em THEN
          RAISE EXCEPTION 'Violação de integridade: Colunas cadastrais e estruturais não podem ser alteradas durante a formalização do paciente.';
        END IF;

        -- Status deve transicionar para formalizado/assinado
        IF NEW.itens->>'status' NOT IN ('formalizado', 'assinado') THEN
          RAISE EXCEPTION 'Violação de integridade: O status de formalização deve ser formalizado ou assinado.';
        END IF;

        RETURN NEW;
      ELSIF v_eh_metadata_admin THEN
        -- Atualização puramente administrativa autorizada
        RETURN NEW;
      ELSIF v_eh_complementacao_cadastral THEN
        -- Complementação cadastral estrita de campos ausentes (cpf/endereco/telefone) em contrato pendente
        RETURN NEW;
      ELSE
        -- Qualquer outra alteração arbitrária em proposta pré-assinada é bloqueada
        RAISE EXCEPTION 'Violação de integridade: Modificação não autorizada em proposta pré-assinada. Alterações em cláusulas, assinaturas, tokens ou dados cadastrais sem retificação forense são estritamente proibidas.';
      END IF;
    END IF;

    -- C) RETIFICAÇÃO CONTROLADA (ALTERAÇÃO DE CONTEÚDO OU VALORES FINANCEIROS)
    IF (NEW.conteudo IS DISTINCT FROM OLD.conteudo)
       OR ((NEW.itens->'financeiro') IS DISTINCT FROM (OLD.itens->'financeiro')) THEN

      -- Paciente não pode assinar simultaneamente a uma retificação (deve assinar em etapa posterior)
      IF NEW.assinado_em IS NOT NULL OR (NEW.itens->'assinaturaPaciente' IS NOT NULL AND jsonb_typeof(NEW.itens->'assinaturaPaciente') = 'object') THEN
        RAISE EXCEPTION 'Violação de processo: O paciente não pode assinar simultaneamente a uma alteração nos termos contratuais.';
      END IF;

      -- Exigência 1: Histórico de versões obrigatório e controle de concorrência
      IF NEW.itens->'versoesAnteriores' IS NULL OR jsonb_typeof(NEW.itens->'versoesAnteriores') != 'array' THEN
        RAISE EXCEPTION 'Violação de auditoria: A retificação de contrato emitido exige arquivamento da versão anterior em versoesAnteriores.';
      END IF;

      v_qtd_versoes_old := COALESCE(jsonb_array_length(OLD.itens->'versoesAnteriores'), 0);
      v_qtd_versoes_new := jsonb_array_length(NEW.itens->'versoesAnteriores');

      -- Exige exatamente uma versão a mais (impede sobrescrita concorrente ou perda de histórico)
      IF v_qtd_versoes_new != (v_qtd_versoes_old + 1) THEN
        RAISE EXCEPTION 'Violação de concorrência: O contrato foi modificado por outra sessão (esperado: % versões no histórico, recebido: %). Recarregue a página antes de retificar.', v_qtd_versoes_old + 1, v_qtd_versoes_new;
      END IF;

      -- Validação de versão atômica (Optimistic Concurrency Control):
      v_ultima_arquivada := NEW.itens->'versoesAnteriores'->(v_qtd_versoes_new - 1);

      -- Validação rigorosa dos formatos das versões (rejeita nulos, vazios ou malformados como "1.0abc")
      IF (OLD.itens->>'versao') IS NULL OR (OLD.itens->>'versao') !~ '^[0-9]+(\.[0-9]+)?$' THEN
        RAISE EXCEPTION 'Violação de versionamento: A versão ativa no banco (%) possui formato inválido ou malformado.', COALESCE(OLD.itens->>'versao', 'NULL');
      END IF;

      IF (v_ultima_arquivada->>'versao') IS NULL OR (v_ultima_arquivada->>'versao') !~ '^[0-9]+(\.[0-9]+)?$' THEN
        RAISE EXCEPTION 'Violação de versionamento: A versão anterior arquivada (%) possui formato inválido ou malformado.', COALESCE(v_ultima_arquivada->>'versao', 'NULL');
      END IF;

      IF (NEW.itens->>'versao') IS NULL OR (NEW.itens->>'versao') !~ '^[0-9]+(\.[0-9]+)?$' THEN
        RAISE EXCEPTION 'Violação de versionamento: A nova versão proposta (%) possui formato inválido ou malformado.', COALESCE(NEW.itens->>'versao', 'NULL');
      END IF;

      -- A última versão arquivada DEVE corresponder com exatidão ou equivalência numérica à versão ativa no banco
      IF NOT (
        (v_ultima_arquivada->>'versao') = (OLD.itens->>'versao')
        OR ((v_ultima_arquivada->>'versao')::numeric = (OLD.itens->>'versao')::numeric)
      ) THEN
        RAISE EXCEPTION 'Violação de concorrência: A versão anterior arquivada (%) não coincide com a versão ativa no banco (%). Operação abortada para evitar sobrescrita concorrente.', (v_ultima_arquivada->>'versao'), (OLD.itens->>'versao');
      END IF;

      IF (v_ultima_arquivada->>'token') IS DISTINCT FROM (OLD.itens->>'token') THEN
        RAISE EXCEPTION 'Violação de concorrência: O token da versão arquivada não coincide com o token ativo no banco. O contrato foi retificado por outra sessão concorrente.';
      END IF;

      -- Exigência 2: Rotação obrigatória do token de acesso
      IF (NEW.itens->>'token') IS NOT DISTINCT FROM (OLD.itens->>'token') THEN
        RAISE EXCEPTION 'Violação de segurança: A retificação de contrato emitido exige obrigatoriamente a rotação para um novo token de acesso.';
      END IF;

      -- Exigência 3: Registro do token anterior na lista de tokens revogados
      IF NEW.itens->'tokensRevogados' IS NULL OR jsonb_typeof(NEW.itens->'tokensRevogados') != 'array' THEN
        RAISE EXCEPTION 'Violação de segurança: A retificação exige registrar o token anterior na lista tokensRevogados.';
      END IF;

      v_qtd_revogados_old := COALESCE(jsonb_array_length(OLD.itens->'tokensRevogados'), 0);
      v_qtd_revogados_new := jsonb_array_length(NEW.itens->'tokensRevogados');
      IF v_qtd_revogados_new <= v_qtd_revogados_old THEN
        RAISE EXCEPTION 'Violação de segurança: O token de acesso anterior deve ser expressamente adicionado a tokensRevogados.';
      END IF;

      IF NOT (NEW.itens->'tokensRevogados' @> to_jsonb(OLD.itens->>'token')) THEN
        RAISE EXCEPTION 'Violação de segurança: O token anterior específico (%) deve constar em tokensRevogados.', (OLD.itens->>'token');
      END IF;

      -- Exigência 4: Incremento estritamente sequencial (+1) do número da versão
      IF ((NEW.itens->>'versao')::numeric != ((OLD.itens->>'versao')::numeric + 1)) THEN
        RAISE EXCEPTION 'Violação de versionamento: Incremento inesperado de versão. Esperava-se a versão sequencial %, mas recebeu %. Operação abortada.', ((OLD.itens->>'versao')::numeric + 1), (NEW.itens->>'versao');
      END IF;

      -- AJUSTE 3: SINCRONIZAÇÃO ATÔMICA COM VALIDAÇÃO DE EXATAMENTE 1 LINHA (ROW_COUNT = 1)
      v_orcamento_id := COALESCE(NEW.itens->>'orcamentoId', NEW.itens->'orcamento'->>'id');
      IF v_orcamento_id IS NOT NULL AND v_orcamento_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        UPDATE public.orcamentos
        SET contrato_token = NEW.itens->>'token',
            contrato_id = NEW.id::text,
            atualizado_em = now()
        WHERE id = v_orcamento_id::uuid;

        GET DIAGNOSTICS v_linhas_orcamento = ROW_COUNT;
        IF v_linhas_orcamento != 1 THEN
          RAISE EXCEPTION 'Violação de integridade referencial: Esperava-se exatamente 1 orçamento vinculado (%) para sincronização atômica do token, mas % foram afetados. Operação abortada.', v_orcamento_id, v_linhas_orcamento;
        END IF;
      ELSE
        UPDATE public.orcamentos
        SET contrato_token = NEW.itens->>'token',
            atualizado_em = now()
        WHERE contrato_id = NEW.id::text;

        GET DIAGNOSTICS v_linhas_orcamento = ROW_COUNT;
        IF v_linhas_orcamento != 1 THEN
          RAISE EXCEPTION 'Violação de integridade referencial: Esperava-se exatamente 1 orçamento vinculado ao contrato (%) no caminho alternativo, mas % foram afetados. Operação abortada.', NEW.id, v_linhas_orcamento;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;
