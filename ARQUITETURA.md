# ARQUITETURA — Sistema Clínica Rose (Versão V3)

Este documento descreve a arquitetura técnica oficial do Sistema Clínica Rose após a consolidação da versão estável **V3 (`v3.0.0` / commit `461bca5`)**.

---

## 1. Visão Geral da Arquitetura

```mermaid
flowchart TB
  subgraph Client["Frontend SPA + PWA (React 18 + Vite + TypeScript)"]
    UI["Interface Clínica (Autenticada)\nPacientes, Orçamentos V3, Contratos, Financeiro,\nAgenda, Prontuários, Anamneses, Documentos"]
    PubUI["Páginas Públicas (Token Individual)\nVisualizarOrcamento & AssinarContrato"]
    Engine["Motor Canônico V3\ncomposicaoFinanceira.ts\nsincronizacaoFinanceira.ts\ncontratoEngine.ts"]
    SW["Service Worker (vite-plugin-pwa / Workbox)"]
  end

  subgraph Edge["Cloudflare Pages (CDN + Deploy Atômico)"]
    ProdSite["Produção: app.lentesemresinamaceio.com.br (branch main)"]
    HomSite["Homologação: Preview isolado (branch independente)"]
  end

  subgraph Backend["Supabase (PostgreSQL + Auth + Storage + Edge Functions)"]
    Auth["Supabase Auth (JWT + Sessões)"]
    RLS["PostgreSQL + RLS Multi-Clínica\n+ Triggers de Imutabilidade e Validação V3"]
    EF["Edge Functions (Deno)\norcamento-publico | contrato-publico"]
    Storage["Storage Privado/Documentos\nBucket documentos-pacientes"]
  end

  Client --> Edge
  UI --> Auth
  UI --> RLS
  UI --> Storage
  PubUI --> EF
  EF --> RLS
  EF --> Storage
```

---

## 2. Stack Tecnológica

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS, shadcn/ui (Radix UI), Lucide Icons, `vite-plugin-pwa` (Workbox).
- **Hospedagem Frontend:** Cloudflare Pages com builds separados por modo (`vite build` para produção; `vite build --mode homologacao` para homologação) protegidos por `scripts/pre-build-check.cjs`.
- **Backend / Banco de Dados:** Supabase PostgreSQL com Row Level Security (RLS) multi-clínica, triggers PL/pgSQL e RPCs.
- **Funções Serverless:** Supabase Edge Functions (Deno) para fluxos públicos autenticados por token criptográfico individual (`orcamento-publico` e `contrato-publico`).
- **Geração de Documentos:** PDFs A4 padronizados (`orcamentoPdf.ts`, `contratoPdfOficial.ts`, `tcleLentesResina.ts`) com arquivamento definitivo no Storage.

---

## 3. Fonte Única de Verdade Financeira (V3)

Todos os cálculos monetários do sistema utilizam **centavos inteiros** (`src/utils/composicaoFinanceira.ts`), seguindo estritamente a hierarquia de 7 níveis:

1. **Subtotal dos procedimentos** (somatório de itens cumulativos; alternativas de tratamento nunca são somadas).
2. **Desconto ou ajuste geral do orçamento** (`0 <= descontoGeral <= subtotal`).
3. **Valor final do orçamento** (`subtotal - descontoGeral`).
4. **Desconto ou acréscimo específico da proposta** (`>= 0`, iniciando em zero).
5. **Valor final negociado da proposta** (`valorFinalOrcamento - descontoProposta + acrescimoProposta`).
6. **Composição dos meios de pagamento** (soma exata em centavos igual ao valor final da proposta; redistribuição automática contínua preservando pagamentos recebidos/autorizados).
7. **Parcelamento e vencimentos** (distribuição determinística de centavos sem perda de resto).

### Camadas de Validação (Defesa em Profundidade)
- **Camada 1 — Interface:** `CampoMoedaBRL`, `EditorPropostasComerciais`, `ConstrutorPagamentoUniversal` e `PatientOrcamentos` bloqueiam divergências, valores negativos, títulos contraditórios e descontos elevados (`>= 30%`) sem confirmação explícita.
- **Camada 2 — Hooks/Engines cliente:** `useOrcamentos.ts` e `orcamentoEngine.ts` revalidam antes de persistir ou publicar links.
- **Camada 3 — Edge Functions (Zero-Trust):** `orcamento-publico` resolve a proposta **exclusivamente a partir do banco de dados**, rejeitando qualquer payload adulterado enviado pelo navegador; `contrato-publico` bloqueia divergências em contratos pendentes e rejeita alterações em contratos assinados (`HTTP 409`).
- **Camada 4 — PostgreSQL:** triggers `trg_validar_consistencia_financeira_orcamento_v3` e `trg_auditar_desconto_elevado_orcamento_v3` validam a hierarquia, bloqueiam contradições de título e registram auditoria imutável em `public.orcamento_descontos_confirmacoes`.

---

## 4. Separação Financeira e Confidencialidade

- **Classificação oficial de recebíveis:**
  - *A receber direto do paciente:* PIX, PIX Parcelado, Boleto Parcelado, Dinheiro (`a_vencer` / `vencido`).
  - *A receber de operadoras de cartão:* Cartão `autorizado` (nunca classificado como quitado em caixa nem como inadimplência do paciente; entra em caixa somente em `liquidado_operadora`).
  - *A receber de financeiras:* Financiamento Capim `aprovado`/`formalizado` (entra em caixa somente em `repasse_recebido`).
  - *Compensação não financeira:* Parceria (nunca contabilizada como dinheiro recebido nem inadimplência).
- **Confidencialidade de taxas internas:** dados de operadora, percentual/valor de taxa e valor líquido ficam isolados no campo `_interno` e são removidos em todas as saídas públicas (página do paciente, contrato, PDF, WhatsApp, Edge Functions e RPC SQL).

---

## 5. Ambientes Independentes

| Ambiente | Branch / Deploy | Banco Supabase | Dados | Banner Visual |
|---|---|---|---|---|
| **Produção** | `main` → `app.lentesemresinamaceio.com.br` | Projeto oficial de produção | Dados reais protegidos por RLS | Nenhum (eliminado no build) |
| **Homologação Permanente** | Branches de trabalho → Preview Cloudflare Pages | Projeto isolado de homologação | Exclusivamente fictícios | Tarja `HOMOLOGAÇÃO` ativa |

---

## 6. Compatibilidade Retroativa e Imutabilidade

- **Registros legados V1 (texto) e V2 (JSON):** preservados e lidos via camada de compatibilidade sem recálculo retroativo; triggers V3 validam estritamente payloads `schemaVersion = 3`.
- **Contratos assinados:** protegidos por trava de imutabilidade no banco e nas Edge Functions (`HTTP 409 CONTRATO_FORMALIZADO_IMUTAVEL`).
- **Idempotência sob concorrência:** aprovações simultâneas ou repetidas utilizam trava atômica no orçamento e chave `obrigacao_id` em `transacoes`, impedindo duplicidade de contratos e lançamentos financeiros.
