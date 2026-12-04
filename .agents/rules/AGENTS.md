# Instruções e Governança Permanente — Sistema Clínica Rose

## 1. Proteção Absoluta da Produção
- **Nenhuma alteração funcional, estrutural, visual, de Edge Function ou de banco de dados** pode ser publicada diretamente em produção (`main`, Supabase oficial ou domínio de produção) sem **autorização expressa** do responsável.
- Antes de qualquer publicação autorizada em produção: atualizar inventário, executar backup completo criptografado fora do repositório Git (banco + Storage), criar tag de segurança e confirmar integridade antes/depois.
- Nunca modificar contratos assinados, nunca recalcular retroativamente negociações antigas e nunca executar testes destrutivos com pacientes reais.

## 2. Homologação Permanente Obrigatória
- Toda nova funcionalidade, correção ou otimização deve ser desenvolvida em **branch independente** e validada primeiramente no **ambiente permanente de homologação** (Supabase de homologação + preview Cloudflare Pages), utilizando **exclusivamente dados fictícios**.
- Nunca copiar dados reais de pacientes para homologação e nunca incluir scripts exclusivos de reconstrução de homologação em `supabase/migrations/`.
- Nunca incorporar URLs, banners ou credenciais de homologação no build oficial de produção.

## 3. Documentação e Privacidade
- Manter atualizados os documentos permanentes do repositório: `CHANGELOG.md`, `ARQUITETURA.md`, `POLITICA_DEPLOY.md`, `PLANO_ROLLBACK.md` e `REGISTRO_BUGS.md`.
- **Nunca registrar** credenciais, senhas, tokens, chaves privilegiadas, dados pessoais ou clínicos de pacientes em arquivos do repositório ou logs.

## 4. Execução Ágil em Ambiente Seguro
- Em branches isoladas e no ambiente de homologação, executar commits, testes automatizados e scripts de validação de forma autônoma, reservando `npm run build` completo para validações de entrega ou quando solicitado.
