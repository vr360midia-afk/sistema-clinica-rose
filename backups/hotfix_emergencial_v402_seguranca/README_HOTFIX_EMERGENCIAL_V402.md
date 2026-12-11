# HOTFIX EMERGENCIAL INDEPENDENTE — SEGURANÇA PRODUÇÃO V4.0.2 (`main @ dc0020a`)

> **NÃO APLICADO EM PRODUÇÃO.** Este pacote foi preparado de forma independente para corrigir as duas vulnerabilidades críticas identificadas na Produção atual (`V4.0.2`), **sem depender da publicação completa da V5.0.2**, caso você autorize aplicá-lo antes da virada geral.

## Escopo Exato do Hotfix (2 Correções Críticas)

1. **Fechamento do bucket `documentos-pacientes` + RLS Multitenant (`01_hardening_storage_rls_multitenant_v402.sql`):**
   - Altera `storage.buckets.public = false` para `documentos-pacientes` (bloqueia acesso anônimo por URL direta `/storage/v1/object/public/documentos-pacientes/...`).
   - Substitui a política permissiva `Acesso Publico aos Documentos` (`roles: {public}`) por 4 políticas granulares `TO authenticated` controladas pela função `public.pode_acessar_objeto_storage_clinica(name, owner, operacao)`, validando:
     - Autenticação obrigatória (`auth.uid() IS NOT NULL`)
     - Isolamento por clínica (`public.clinica_id()`) e vínculo documental (`documentos_clinicos`, `documentos_paciente`, prefixo da clínica/paciente)
     - Papel administrativo/profissional exigido para `UPDATE`/`DELETE`
     - Imutabilidade de PDFs de contratos já assinados
   - **Compatibilidade comprovada com V4.0.2:** Auditoria somente leitura da produção (`skonxcdojbkbfnfemayz`) confirmou **0** URLs `/object/public/` armazenadas em `documentos_paciente`, `pacientes.foto` ou `documentos_clinicos`, e a função usa `to_regclass(...)` para tabelas V4.4+ ainda inexistentes na V4.0.2.
   - **Links públicos legítimos preservados:** Edge Functions (`contrato-publico`, `orcamento-publico`) usam `service_role` + Signed URLs temporárias (`300s`).

2. **Bloqueio de Transcrição Externa Não Autorizada de Áudio Clínico (`03_patch_dictation_textarea_v402.diff`):**
   - Aplica exclusivamente o patch de `src/components/common/DictationTextarea.tsx` sobre `main @ dc0020a`, adicionando `allowExternalTranscription = false` por padrão e bloqueando o envio de áudio do prontuário à Edge Function `transcrever-audio` sem autorização LGPD.

## Procedimento de Aplicação (SOMENTE APÓS AUTORIZAÇÃO EXPRESSA)

1. **Backup prévio obrigatório:** Executar backup emergencial criptografado AES-256-GCM atualizado da produção e criar tag `pre-hotfix-seguranca-v402` em `dc0020a`.
2. **Banco/Storage Produção (`skonxcdojbkbfnfemayz`):**
   ```powershell
   npx supabase db query --remote=skonxcdojbkbfnfemayz --yes -f backups/hotfix_emergencial_v402_seguranca/01_hardening_storage_rls_multitenant_v402.sql
   ```
3. **Frontend V4.0.2 (opcional se optar por hotfix antes da V5.0.2):**
   ```powershell
   git checkout -b hotfix/v4.0.3-seguranca-audio-storage dc0020a
   git apply backups/hotfix_emergencial_v402_seguranca/03_patch_dictation_textarea_v402.diff
   # Build + revisão + merge controlado em main
   ```
4. **Validação pós-aplicação imediata:**
   - Testar `GET https://skonxcdojbkbfnfemayz.supabase.co/storage/v1/object/public/documentos-pacientes/contratos/...` → deve retornar **HTTP 400/403/404**.
   - Testar download de PDF de contrato autenticado no painel → **HTTP 200**.
   - Testar abertura de contrato/orçamento público por link legítimo → **HTTP 200**.
   - Testar clique no microfone do Prontuário → bloqueio LGPD exibido, digitação preservada.

## Procedimento de Rollback Seguro
- **Storage:** Executar `02_rollback_storage_rls_seguro.sql` (mantém `public = false`, jamais reabrindo acesso anônimo, e relaxa apenas a validação de vínculo para `TO authenticated` caso algum arquivo legado inesperado falhe).
- **Frontend:** Reverter Cloudflare Pages para `pre-hotfix-seguranca-v402` (`dc0020a`) em `< 2 min`.
