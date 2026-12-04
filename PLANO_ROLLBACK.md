# PLANO DE ROLLBACK E RESTAURAÇÃO INTEGRAL — Sistema Clínica Rose

Este documento define os procedimentos testados de **reversão rápida (rollback)** em caso de incidente após publicação e de **restauração integral em ambiente isolado** a partir dos backups criptografados.

---

## 1. Critérios de Interrupção e Acionamento Imediato de Rollback

Acionar rollback imediatamente se ocorrer qualquer um dos eventos abaixo em produção:
- Perda, corrupção ou alteração indevida de dados (incluindo divergência em SHA-256 de contratos assinados).
- Falha generalizada de autenticação/login.
- Divergência financeira ou duplicação sistemática de lançamentos/contratos.
- Contratos ou PDFs inacessíveis.
- Exposição de informações confidenciais (taxas internas ou dados de pacientes para usuários não autorizados).
- Indisponibilidade de módulos essenciais (Agenda, Pacientes, Prontuários, Anamneses, Financeiro, Documentos).

---

## 2. Procedimento de Rollback Rápido (Sem Perda de Dados Criados Pós-Deploy)

**Tempo estimado de reversão completa:** `< 3 minutos` | **Impacto em dados criados após o deploy:** `ZERO` (nenhum paciente, orçamento, contrato ou transação é excluído).

### Etapa 1 — Frontend e Service Worker (~30 segundos)
1. No painel do Cloudflare Pages (`app.lentesemresinamaceio.com.br`), promover o *deployment* anterior correspondente à tag `pre-hotfix-v3-prod` (`7680826`).
2. Alternativamente via Git (somente com autorização): reverter a `main` para `pre-hotfix-v3-prod`.
3. O `sw.js` da versão revertida substitui automaticamente o cache PWA no navegador das usuárias no próximo carregamento.
4. **Compatibilidade garantida:** o frontend anterior (`7680826`) lê normalmente orçamentos criados na V3, pois toda negociação V3 mantém o array legado `condicoes` em `formas_pagamento` e todas as novas colunas do banco são opcionais.

### Etapa 2 — Edge Functions (~60 segundos)
1. Restaurar os arquivos anteriores a partir da tag `pre-hotfix-v3-prod` (ou da cópia externa em `edge_functions_anterior_7680826/`):
   - `git checkout pre-hotfix-v3-prod -- supabase/functions/orcamento-publico/index.ts supabase/functions/contrato-publico/index.ts`
2. Publicar as versões restauradas no projeto oficial (`--no-verify-jwt`).

### Etapa 3 — Banco de Dados (~5 segundos, 100% não destrutivo)
1. Executar `supabase/migrations/rollback_20261203_reestruturacao_orcamentos_pagamentos_v3.sql`:
   - Remove os triggers de validação `trg_validar_consistencia_financeira_orcamento_v3` e `trg_auditar_desconto_elevado_orcamento_v3`.
   - Restaura a RPC legada `get_orcamento_publico` preservando a sanitização de taxas internas.
   - **Não executa `DROP COLUMN` nem `DROP TABLE`**: 100% dos orçamentos, contratos, lançamentos financeiros e auditorias gravados após o deploy permanecem preservados.

### Validação pós-rollback
- Confirmar login, carregamento de todos os módulos, leitura de contratos assinados e integridade das contagens de tabelas.

---

## 3. Plano de Restauração Integral em Ambiente Isolado (Disaster Recovery)

Sempre validar qualquer restauração completa **primeiro em ambiente isolado** (nunca sobrescrever produção sem validação prévia).

### Passo 1 — Descriptografar e Verificar Integridade do Backup
1. Localizar o backup criptografado mais recente (local ou cópia externa) contendo:
   - `backup_producao_YYYYMMDD_HHMM.enc`
   - `backup_producao_YYYYMMDD_HHMM.sha256`
2. Validar o hash SHA-256 do arquivo `.enc` antes de descriptografar.
3. Descriptografar em diretório temporário isolado fora do Git usando o script:
   - `node scripts/backup-criptografado-producao.cjs --decrypt "<caminho_arquivo.enc>" --out "<diretorio_restauracao_isolado>"`
   - (Exige a variável `BACKUP_PASSPHRASE` do cofre de senhas.)

### Passo 2 — Restaurar Schema e Dados em Projeto Isolado (ou PGlite / Homologação)
1. Provisionar/limpar banco PostgreSQL de destino isolado (nunca usar o projeto oficial durante o teste de restauração).
2. Restaurar a estrutura de tabelas, funções, triggers e políticas RLS a partir de `db_schema/schema_completo_producao.json` e das migrations oficiais do repositório (`supabase/migrations/`).
3. Restaurar os dados na ordem de dependências de chave estrangeira:
   1. `auth.users` e `auth.identities` (via serviço administrativo/SQL com triggers de auth pausados no ambiente isolado).
   2. `public.perfis`, `public.user_roles`, `public.equipe`, `public.configuracoes`, `public.dentistas`, `public.parceiros`, `public.procedimentos`, `public.produtos`, `public.pacotes_procedimentos`.
   3. `public.pacientes`.
   4. `public.consultas`, `public.prontuarios`, `public.anamneses`, `public.odontogramas`, `public.odontograma_versoes`, `public.orcamentos`.
   5. `public.documentos_clinicos`, `public.documentos_paciente`, `public.transacoes`, `public.tratamentos_procedimentos`, `public.tratamento_sessoes`, `public.tratamento_confirmacoes`, `public.orcamento_descontos_confirmacoes`, `public.audit_logs`.
4. Reativar triggers e executar `NOTIFY pgrst, 'reload schema';`.

### Passo 3 — Restaurar Arquivos do Storage
1. Recriar o bucket `documentos-pacientes` no projeto isolado.
2. Fazer upload de todos os arquivos presentes em `storage/documentos-pacientes/` mantendo exatamente o caminho original (`<pasta>/<arquivo>`).
3. Conferir a contagem e o SHA-256 de 100% dos objetos contra `storageManifest` do manifesto de integridade.

### Passo 4 — Validação da Restauração Isolada (Critério de Aceite)
- [ ] Contagem de registros idêntica ao `manifest_integridade_*.json` em todas as tabelas.
- [ ] Somatórios de receitas e despesas idênticos ao centavo.
- [ ] **100% dos contratos assinados** com SHA-256 idêntico ao manifesto.
- [ ] Download de amostra de PDFs do bucket `documentos-pacientes` validado com HTTP `200`.
- [ ] Teste de login, abertura de prontuário, anamnese, orçamento, contrato e financeiro aprovado no ambiente isolado.
- [ ] Destruir/limpar o diretório temporário descriptografado após a verificação.
