# POLÍTICA DE DEPLOY, SEGURANÇA E BACKUPS — Sistema Clínica Rose

Esta política estabelece regras permanentes e obrigatórias para evolução, publicação, backup e monitoramento do Sistema Clínica Rose.

---

## 1. Regras Permanentes de Proteção

1. **Proibição de publicação direta em produção:** nenhuma alteração funcional, visual, estrutural, de Edge Function ou de banco de dados pode ser aplicada na branch `main`, no Supabase oficial ou no domínio de produção sem **autorização expressa** do responsável.
2. **Fluxo obrigatório via Homologação Permanente:**
   - Criar branch independente a partir da `main` estável (ex.: `feat/...`, `fix/...`, `docs/...`).
   - Desenvolver, testar e validar integralmente no ambiente isolado de homologação utilizando **exclusivamente dados fictícios**.
   - Nunca copiar dados reais de pacientes para o ambiente de homologação.
   - Nunca incluir scripts exclusivos de reconstrução de homologação dentro de `supabase/migrations/`.
3. **Isolamento de build e segredos:**
   - O build oficial (`npm run build`) é protegido por `scripts/pre-build-check.cjs` e não pode conter nenhuma URL, banner, conta de teste ou referência de homologação.
   - Nenhuma chave privilegiada (`service_role`, tokens administrativos, senhas ou PII) pode existir em `src/`, `dist/`, documentação ou logs.

---

## 2. Checklist Obrigatório Pré-Publicação (Gate de Go/No-Go)

Se **qualquer item** abaixo falhar, a publicação deve ser interrompida imediatamente:

- [ ] Inventário atualizado de produção consultado em modo `--read-only` (contagens + somatórios financeiros + SHA-256 dos contratos assinados).
- [ ] Backup externo completo concluído e validado (banco + auth + Storage) **fora do repositório Git**.
- [ ] Tag Git de segurança criada sobre a `main` atual (ex.: `pre-release-vX.Y.Z`) e enviada ao remoto.
- [ ] Verificação de ausência de commits paralelos não integrados em `origin/main`.
- [ ] Snapshot das Edge Functions anteriores salvo fora do Git para restauração imediata.
- [ ] Todos os testes automatizados aprovados (`npx tsc --noEmit`, `test:hotfix-23`, `test-bug004`, `test:contrato-composto`, `test:jornada`, `test:contrato`).
- [ ] Build oficial *dry-run* validado com **0 ocorrências** de strings de homologação ou segredos.
- [ ] Testes de segurança (anônimo + usuário autenticado restrito) e concorrência validados em homologação.
- [ ] Autorização expressa registrada para o commit exato candidato.

---

## 3. Sequência Padrão de Publicação Controlada

1. **Backup externo criptografado + Tag de segurança** sobre o commit atual da `main`.
2. **Migrations aditivas no banco oficial** (somente migrations idempotentes e retrocompatíveis; jamais rodar rollback ou scripts de homologação).
3. **Deploy das Edge Functions afetadas** no projeto oficial.
4. **Merge `fast-forward` em `main`** com o commit exato autorizado e push para `origin/main`.
5. **Verificação do deploy no Cloudflare Pages:** confirmar novo hash do bundle, atualização do `sw.js` e 0 vazamentos no bundle servido.
6. **Comparação de integridade Antes vs Depois:** contagens de tabelas, somatórios financeiros e SHA-256 de 100% dos contratos assinados.
7. **Validação pós-publicação não destrutiva:** testar módulos e fluxo ponta a ponta usando exclusivamente registro fictício isolado por RLS (removendo apenas registros fictícios não assinados ao final; nunca tocar pacientes reais ou contratos assinados).
8. **Registro da tag estável** (ex.: `v3.0.0`) e atualização de `CHANGELOG.md` e `REGISTRO_BUGS.md`.

---

## 4. Estratégia de Backups Automáticos, Criptografados e com Cópia Externa

### 4.1 Política de Retenção e Regra 3-2-1
- **Frequência:**
  - **Diário automático (02:00 -03:00):** dump completo de banco (`public` + `auth` + `storage` metadados + schema) + sincronização incremental/completa dos arquivos do bucket `documentos-pacientes`.
  - **Pré-deploy obrigatório:** snapshot integral antes de qualquer publicação autorizada.
- **Criptografia em repouso:** todo pacote de backup é compactado e criptografado com **AES-256-GCM** (derivação de chave via `scrypt` + IV aleatório + AuthTag) usando frase-chave armazenada exclusivamente em variável de ambiente local segura (`BACKUP_PASSPHRASE` / cofre de senhas), **nunca no repositório Git**.
- **Armazenamento externo (3-2-1):**
  1. Cópia local criptografada fora do Git (ex.: `C:\Users\Jhonatha\Backups\sistema-clinica-rose\`).
  2. Cópia externa secundária sincronizada em nuvem privada ou mídia externa (`BACKUP_EXTERNAL_COPY_DIR`, ex.: Google Drive / OneDrive / HD externo com sincronização do arquivo `.enc` + `.sha256`).
  3. Retenção recomendada: **14 backups diários**, **8 backups semanais** e **6 backups mensais** (+ retenção permanente dos backups pré-release).

### 4.2 Script Automatizado
- Script operacional: `scripts/backup-criptografado-producao.cjs` (somente leitura na produção; exige `BACKUP_PASSPHRASE` no ambiente; gera pacote `.enc`, manifesto `.sha256` e suporta cópia automática para diretório externo via `BACKUP_EXTERNAL_COPY_DIR`).
- Agendamento recomendado no Windows Task Scheduler (diariamente às 02:00):
  - Comando: `node c:\Projetos\sistema-clinica\scripts\backup-criptografado-producao.cjs`
  - Com variáveis `BACKUP_PASSPHRASE` e `BACKUP_EXTERNAL_COPY_DIR` configuradas no usuário do sistema (fora do código-fonte).

---

## 5. Monitoramento Pós-Publicação (Janela de 7 Dias)

Durante os 7 dias subsequentes a cada publicação relevante, executar diariamente o script somente leitura `scripts/monitoramento-pos-deploy-7dias.cjs`, que monitora:

1. **Disponibilidade e integridade do Frontend/PWA:** status HTTP `200`, hash do bundle oficial, ausência de vazamentos e status do `sw.js`.
2. **Saúde das Edge Functions:** resposta controlada de `orcamento-publico` e `contrato-publico` (sem erros `5xx`).
3. **Autenticação e Segurança RLS:** verificação de acesso anônimo (`0` linhas expostas em tabelas sensíveis) e integridade de `auth.users`.
4. **Integridade de Contratos Assinados e PDFs:** conferência de SHA-256 dos contratos assinados contra o baseline + acessibilidade no Storage.
5. **Saúde Financeira e Anti-Duplicidade:** verificação de ausência de `obrigacao_id` duplicado em `transacoes`, valores negativos ou divergências financeiras.
6. **Auditoria de Descontos Elevados e Logs:** contagem agregada de registros em `orcamento_descontos_confirmacoes` e `audit_logs`.

> **Privacidade em logs:** o script registra apenas contagens agregadas, códigos HTTP, latência e identificadores técnicos — **nenhum nome, CPF, telefone, e-mail ou dado clínico de paciente é gravado nos logs**.
