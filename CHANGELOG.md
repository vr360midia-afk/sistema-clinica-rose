# CHANGELOG — Sistema Clínica Rose

Todas as alterações relevantes do sistema são registradas neste arquivo, seguindo versionamento semântico (`MAJOR.MINOR.PATCH`).

---

## [3.0.0] — 2026-12-04 (Versão Estável Oficial)

- **Commit estável publicado em produção:** `461bca5914893cffea3c36539d82544dc724deaa` (`461bca5`)
- **Tag oficial:** `v3.0.0`
- **Tag de salvaguarda anterior:** `pre-hotfix-v3-prod` (`7680826f4f8eb073eb1a1f953fb8f086fa56d12a`)

### Adicionado
- **Motor Financeiro Canônico V3 (`src/utils/composicaoFinanceira.ts`):** fonte única de verdade com aritmética exata em centavos inteiros e hierarquia obrigatória de 7 níveis (Subtotal → Desconto geral → Valor final do orçamento → Desconto/Acréscimo da proposta → Valor final negociado → Composição de pagamentos → Parcelamento e vencimentos).
- **Construtor Universal de Pagamentos (`ConstrutorPagamentoUniversal.tsx`) e Editor de Múltiplas Propostas (`EditorPropostasComerciais.tsx`):** suporte individual e combinado aos 7 meios (`PIX`, `PIX Parcelado`, `Cartão de Crédito` até 24x, `Boleto Parcelado`, `Dinheiro`, `Parceria` e `Financiamento Capim`, além de `Cartão de Débito`).
- **Distribuição automática contínua:** recálculo automático em tempo real do saldo restante na última forma editável (ou em outra forma escolhida pelo usuário via `Assumir saldo`), preservando pagamentos já recebidos ou autorizados.
- **Máscara monetária brasileira (`CampoMoedaBRL.tsx`):** entrada monetária em `pt-BR` baseada em centavos inteiros.
- **Títulos dinâmicos e bloqueio de contradições:** atualização automática de títulos das propostas conforme os meios configurados e bloqueio frontend/backend contra nomenclaturas contraditórias (ex.: `PIX à vista` em proposta exclusivamente de cartão).
- **Auditoria de descontos elevados (`>= 30%`):** confirmação explícita vinculada ao valor original e negociado, registrada na tabela `public.orcamento_descontos_confirmacoes` via trigger `SECURITY DEFINER` (com invalidação automática quando o valor é alterado).
- **Sincronização financeira idempotente (`sincronizacaoFinanceira.ts`):** reconciliação por `obrigacao_id` sem duplicidade, distinguindo saldo direto do paciente, cartão autorizado (a receber de operadora), financiamento externo (Capim) e compensação por parceria.
- **Simulação financeira interna confidencial (`SimulacaoFinanceiraInterna.tsx`):** taxas de operadoras mantidas estritamente no painel interno e sanitizadas de PDFs, contratos, links públicos, WhatsApp e payloads de API.
- **Migrations aditivas de produção:** `20261203_reestruturacao_orcamentos_pagamentos_v3.sql` e `20261204_validacao_financeira_orcamentos_v3.sql` (+ script de reversão não destrutiva `rollback_20261203_reestruturacao_orcamentos_pagamentos_v3.sql`).
- **Suítes de testes automatizados:** `test:hotfix-23` (23 cenários) e `scripts/test-bug004-hierarquia-financeira.cjs` (12 testes incluindo PostgreSQL via PGlite).

### Corrigido
- **BUG-001:** redirecionamento pós-aprovação pública com múltiplas propostas falhando ao abrir o contrato (`Contrato Não Encontrado`) — corrigidos CORS/origin, cast de UUID, trava de concorrência atômica, `user_id` no contrato gerado e confirmação pré-redirecionamento.
- **BUG-002:** paridade estrutural completa do ambiente de homologação (prontuários, anamneses e demais módulos clínicos).
- **BUG-003 / BUG-004:** sincronização travada na primeira tecla digitada, falta de máscara BRL e ausência de validação frontend/backend entre valor do orçamento e proposta comercial.
- **Segurança pré-publicação (`461bca5`):** eliminação em tempo de build de referências de homologação no bundle oficial (`HomologacaoBanner.tsx`), RLS multi-clínica somente leitura na tabela de auditoria de descontos e validação *zero-trust* na Edge Function `orcamento-publico`.

### Preservado
- 100% dos registros legados V1 (texto livre) e V2 (JSON), contratos assinados (imutabilidade preservada e verificada por SHA-256), pacientes, prontuários, anamneses, documentos e lançamentos financeiros históricos.

---

## [2.x] — Anterior a 2026-12-04 (`pre-hotfix-v3-prod` / `7680826`)

- Baseline anterior em produção com jornada online de orçamentos, contratos digitais com assinatura bilateral, PDF oficial A4, prontuários, anamneses, agenda e módulo financeiro.
