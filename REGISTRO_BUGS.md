# REGISTRO DE BUGS — Sistema Clínica Rose

Histórico estruturado de incidentes identificados, causa raiz, correção aplicada e status de validação.
> **Nota de privacidade:** este registro não contém dados pessoais de pacientes, credenciais ou identificadores confidenciais.

---

## Resumo Atual

- **Bugs críticos abertos:** `0`
- **Bugs pendentes:** `0`
- **Versão estável em produção:** `v3.0.0` (`461bca5`, publicada em `04/12/2026`)

---

## Bugs Resolvidos

### BUG-001 — Aprovação de múltiplas propostas não abria o contrato (`Contrato Não Encontrado`)
- **Severidade:** Crítica
- **Status:** **Resolvido e validado em homologação e produção** (`ee6ac26` → `461bca5`)
- **Causa raiz:**
  1. Regex de origem pública na Edge Function `orcamento-publico` não aceitava subdomínios de preview e redirecionamento ocorria antes da confirmação de persistência do contrato.
  2. Query `.or("id.eq.CTR-...")` causava erro de cast UUID quando o identificador era amigável (`CTR-XXXXXXXX`).
  3. Ausência de `user_id` na inserção de `documentos_clinicos` pela Edge Function (corrigido adicionalmente na auditoria pré-produção em `461bca5`).
- **Correção:**
  - Trava atômica de concorrência na aprovação, preenchimento de `user_id`, confirmação de leitura pública via `contrato-publico` antes do redirecionamento, mensagem amigável `"Estamos preparando seu contrato. Aguarde alguns instantes..."` e bloqueio de duplo clique no frontend.
- **Validação:** aprovado em Desktop/Mobile, Slow 3G, 5 aprovações simultâneas (`Promise.all`) sem duplicação e teste pós-deploy em produção.

### BUG-002 — Falha no carregamento de prontuários e anamneses em homologação
- **Severidade:** Alta (ambiente de homologação)
- **Status:** **Resolvido e validado em homologação e produção**
- **Causa raiz:** divergência estrutural entre o banco de homologação e o banco oficial (20 tabelas, 52 colunas, 10 funções, 1 trigger e 48 políticas RLS ausentes na homologação).
- **Correção:** auditoria estrutural somente leitura em produção e replicação exclusivamente de DDL na homologação (zero cópia de dados reais), mantendo os scripts de reconstrução fora de `supabase/migrations/`.
- **Validação:** CRUD sob RLS validado em `prontuarios` e `anamneses`; todos os módulos carregam sem toasts de erro em homologação e produção.

### BUG-003 — Campos monetários sem máscara brasileira e digitação redundante
- **Severidade:** Alta
- **Status:** **Resolvido e validado em homologação e produção** (`c7ee0a9` → `feff2d6` → `461bca5`)
- **Causa raiz:** uso de `<input type="number">` sem máscara pt-BR e exigência de redigitar valores manualmente ao compor pagamentos ou ajustar o valor final.
- **Correção:** criação do componente `CampoMoedaBRL.tsx` (centavos inteiros, máscara brasileira), botão `Ajustar valor` com cálculo automático de desconto/acréscimo e distribuição automática contínua do saldo restante entre múltiplas formas de pagamento.

### BUG-004 — Validação incorreta do valor comercial da proposta (orçamento R\$ 1.500,00 com proposta R\$ 5,00 sem divergência)
- **Severidade:** Crítica
- **Status:** **Resolvido e validado em homologação e produção** (`c7ee0a9` → `feff2d6` → `9623b61` → `461bca5`)
- **Causa raiz:**
  1. `useEffect` em `PatientOrcamentos.tsx` sincronizava `propostasV3` apenas enquanto todas as propostas estavam zeradas, travando no primeiro dígito digitado.
  2. `validarPropostaComercial` não confrontava `valorBaseCentavos` da proposta contra o valor final oficial do orçamento.
  3. Ausência de bloqueio backend (triggers PostgreSQL e validação *zero-trust* em `orcamento-publico`) e ausência de confirmação auditada para descontos elevados (`>= 30%`).
  4. Títulos de propostas não acompanhavam automaticamente alterações dos meios de pagamento.
- **Correção:**
  - Fonte única de verdade com hierarquia de 7 níveis em `composicaoFinanceira.ts`.
  - Sincronização contínua em tempo real e títulos automáticos com bloqueio de contradições (`TITLE_PAYMENT_MISMATCH`).
  - Validação obrigatória no frontend, Edge Functions (*zero-trust* contra dados do banco) e PostgreSQL (`20261204_validacao_financeira_orcamentos_v3.sql`).
  - Auditoria imutável de descontos elevados (`>= 30%`) em `public.orcamento_descontos_confirmacoes` com invalidação automática ao alterar valor.

### SEC-001 (Achado de Auditoria Pré-Publicação) — Referência de homologação no bundle oficial e RLS permissiva na auditoria
- **Severidade:** Alta (detectado e corrigido antes da publicação em produção)
- **Status:** **Resolvido antes do deploy oficial** (`461bca5`)
- **Correção:**
  - `HomologacaoBanner.tsx` condicionado exclusivamente à flag de build `VITE_APP_ENV === 'homologacao'` (dead-code elimination comprovada: **0 vazamentos** no bundle oficial).
  - RLS da tabela `public.orcamento_descontos_confirmacoes` restringida a leitura multi-clínica herdada de `public.orcamentos` com escrita exclusiva via trigger `SECURITY DEFINER`.

---

## Bugs Pendentes / Em Monitoramento

- *Nenhum bug aberto no momento.* Monitoramento ativo durante a janela de estabilidade pós-publicação de 7 dias (`04/12/2026` a `11/12/2026`).
