# HOTFIX EMERGENCIAL INDEPENDENTE — SEGURANÇA PRODUÇÃO V4.0.2 (`main @ dc0020a`)

> **NÃO APLICADO EM PRODUÇÃO.** Pacote completo, isoladamente validado (11/11 PASS em schema puro V4.0.2 PGlite + 7/7 PASS em Storage real de homologação + `git apply --check` e `tsc --noEmit` exit `0` sobre `dc0020a`), aguardando sua autorização expressa.

## Escopo Completo do Hotfix (SQL + 7 Arquivos Frontend sobre `dc0020a`)

### 1. Banco/Storage Produção ([01_hardening_storage_rls_multitenant_v402.sql](01_hardening_storage_rls_multitenant_v402.sql))
- Altera `storage.buckets.public = false` para `documentos-pacientes` (bloqueia acesso anônimo por URL direta `/storage/v1/object/public/...`).
- Substitui `Acesso Publico aos Documentos` (`roles: {public}`) por 4 políticas granulares `TO authenticated` via `public.pode_acessar_objeto_storage_clinica(name, owner, operacao)`:
  - Autenticação obrigatória (`auth.uid() IS NOT NULL`) e bloqueio de path traversal (`..`).
  - Isolamento estrito por clínica (`public.clinica_id()`), usuário, prefixo (`clinica_id`, `user_id`, `paciente_id`), `owner` na mesma clínica/equipe e vínculo documental oficial.
  - **Cobertura 100% dos 32 contratos existentes na produção:** indexa e valida `identificador`, `itens->>'contratoId'`, `itens->>'pdfStoragePath'`, `itens->>'pdfPath'` e `id` (verificado em leitura na produção: **32/32 = 100%**).
  - Permissão por função (`admin`/`profissional`/`dentista`) exigida para `UPDATE`/`DELETE` (recepção/equipe sem privilégio administrativo fica restrita a `SELECT`/`INSERT`).
  - **Imutabilidade de PDFs de contratos assinados:** bloqueia `UPDATE` e `DELETE` via client tanto para contratos atuais quanto legados/retificados.
  - **Compatível com V4.0.2 sem migrations da V5** (validado em PGlite com schema puro V4.0.2: **11/11 PASS**).
  - **Compatível com as 4 Edge Functions ativas em produção** (`contrato-publico` v18, `orcamento-publico` v8, `assinatura-publica` v1, `agenda-sync` v4 — nenhuma usa `getPublicUrl`; `contrato-publico` usa `service_role` + `createSignedUrl`).

### 2. Frontend Produção V4.0.2 ([03_patch_frontend_v402_seguranca_completo.diff](03_patch_frontend_v402_seguranca_completo.diff))
Patch cirúrgico validado sobre `dc0020a` (`git apply --check = 0`, `tsc --noEmit = 0`, `0` ocorrências residuais de `getPublicUrl` e `Editing patient:`):
1. `src/components/common/DictationTextarea.tsx` — bloqueia transcrição remota de áudio (`allowExternalTranscription = false`).
2. `src/pages/Pacientes.tsx` — remove `console.log('Editing patient:', patient)`.
3. `src/components/financeiro/FinanceiroComprovantes.tsx` — grava caminho relativo (elimina `getPublicUrl`) e abre comprovantes novos e legados (14 existentes na produção) via `createSignedUrl(..., 300)`.
4. `src/components/pacientes/EvolucaoSorriso.tsx` — grava caminho relativo (elimina `getPublicUrl`) e resolve `createSignedUrl(..., 3600)` para galeria e comparação Antes/Depois (19 fotos existentes na produção).
5. `src/components/orcamentos/ModalApresentarOrcamento.tsx` — substitui `getPublicUrl` por `createSignedUrl(..., 3600)` mantendo `storagePath`.
6. `src/components/tratamentos/ModalMarcarRealizado.tsx` — substitui `getPublicUrl` por `createSignedUrl(..., 3600)` + `storagePath`.
7. `src/components/tratamentos/ModalNovoProcedimento.tsx` — substitui `getPublicUrl` por `createSignedUrl(..., 3600)` + `storagePath`.

## Rollback / Contenção 100% Multitenant-Safe ([02_rollback_storage_rls_seguro.sql](02_rollback_storage_rls_seguro.sql))
- **JAMAIS reabre `public = true`** nem cria política genérica `TO authenticated` sem filtro de clínica.
- **Preserva isolamento multitenant integral:** usuários autenticados de outras clínicas continuam **100% bloqueados** em `SELECT`, `INSERT`, `UPDATE` e `DELETE`.
- **Bloqueia temporariamente `UPDATE` e `DELETE`** no Storage via client (protegendo contratos assinados e documentos) até aplicação de correção progressiva (forward-fix).
- **Frontend:** reversão imediata no Cloudflare Pages para a tag `pre-hotfix-seguranca-v402` (`dc0020a`) em `< 2 min`.
