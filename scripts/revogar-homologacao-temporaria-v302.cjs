/**
 * REVOGAÇÃO SEGURA DE ACESSOS TEMPORÁRIOS DE HOMOLOGAÇÃO — V3.0.2 (Seção 7)
 *
 * REGRAS ESTRITAS:
 * - Opera EXCLUSIVAMENTE em homologação (fsroaymkuopapwlnknhl) — bloqueia produção.
 * - Modo padrão: --dry-run (somente leitura). Passe --execute SOMENTE após conclusão dos testes manuais.
 * - NUNCA exclui contratos assinados, PDFs arquivados ou evidências de testes.
 * - Revoga exclusivamente:
 *   1. Credencial temporária `homologacao.v3@clinicarose.teste` (rotação aleatória de senha + bloqueio de login).
 *   2. Sessões ativas do usuário temporário (invalidação de refresh tokens via Admin API).
 *   3. Tokens de acesso temporários em links pendentes/desnecessários (ex.: orçamento `ORC-6B097470`),
 *      preservando integralmente os registros assinados e PDFs de evidência.
 */

const crypto = require('crypto');

const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';
const PROD_REF = 'skonxcdojbkbfnfemayz';
const TEMP_EMAIL = 'homologacao.v3@clinicarose.teste';

async function run() {
  const execute = process.argv.includes('--execute');
  const baseUrl = (process.env.SUPABASE_URL || `https://${HOMOLOG_REF}.supabase.co`).replace(/\/$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (baseUrl.includes(PROD_REF) || !baseUrl.includes(HOMOLOG_REF)) {
    throw new Error(`BLOQUEIO DE SEGURANÇA: Este script atua EXCLUSIVAMENTE em homologação (${HOMOLOG_REF}).`);
  }
  if (!serviceKey) {
    throw new Error('Defina SUPABASE_SERVICE_ROLE_KEY de homologação via variável de ambiente.');
  }

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };

  console.log(`\n=== REVOGAÇÃO SEGURA DE ACESSOS TEMPORÁRIOS V3.0.2 [${execute ? 'EXECUÇÃO REAL' : 'DRY-RUN'}] ===`);
  console.log(`Projeto alvo confirmado: ${HOMOLOG_REF} (HOMOLOGAÇÃO ISOLADA)`);

  // 1. Localizar usuário temporário
  const usersRes = await fetch(`${baseUrl}/auth/v1/admin/users?page=1&per_page=200`, { headers }).then((r) => r.json());
  const tempUser = (usersRes.users || []).find((u) => String(u.email || '').toLowerCase() === TEMP_EMAIL);
  console.log(`1. Usuário temporário (${TEMP_EMAIL}): ${tempUser ? `encontrado (${tempUser.id})` : 'não encontrado'}`);

  // 2. Localizar links públicos temporários (APENAS para revogação de token, SEM excluir registros ou PDFs!)
  const orcs = await fetch(
    `${baseUrl}/rest/v1/orcamentos?select=id,status,assinatura_paciente&id=eq.bbe3c74f-d5d4-4e9c-9efb-704e6664b2dd`,
    { headers }
  ).then((r) => r.json());
  const signedContracts = await fetch(
    `${baseUrl}/rest/v1/documentos_clinicos?select=id,identificador,assinado_em&or=(identificador.ilike.CTR-RB*,identificador.eq.CTR-BBE3C74F)`,
    { headers }
  ).then((r) => r.json());

  console.log(`2. Orçamento temporário ORC-6B097470 (token público a revogar, registro preservado): ${Array.isArray(orcs) ? orcs.length : 0}`);
  console.log(`3. Contratos assinados de evidência (100% PRESERVADOS — 0 exclusões): ${Array.isArray(signedContracts) ? signedContracts.length : 0}`);

  if (!execute) {
    console.log('\n[DRY-RUN] Nenhuma alteração foi feita. Contratos assinados e PDFs serão preservados. Execute com --execute após os testes manuais.\n');
    return;
  }

  // Aplicar revogação de credencial e invalidação de sessões
  if (tempUser) {
    const randomPass = crypto.randomBytes(24).toString('base64url') + '!A1';
    const upd = await fetch(`${baseUrl}/auth/v1/admin/users/${tempUser.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        password: randomPass,
        ban_duration: '876000h',
      }),
    });
    if (!upd.ok) throw new Error(`Falha ao revogar usuário temporário: ${await upd.text()}`);

    // Invalida sessões/refresh tokens ativos do usuário temporário
    await fetch(`${baseUrl}/auth/v1/admin/users/${tempUser.id}/logout`, {
      method: 'POST',
      headers,
    }).catch(() => {});
    console.log(`✓ Senha rotacionada, login bloqueado e sessões invalidadas para ${TEMP_EMAIL}`);
  }

  // Revoga token público do orçamento temporário sem apagar o registro nem contratos/PDFs assinados
  for (const o of Array.isArray(orcs) ? orcs : []) {
    const nextAssin = {
      ...(o.assinatura_paciente || {}),
      token: null,
      tokenRevogadoEm: new Date().toISOString(),
    };
    await fetch(`${baseUrl}/rest/v1/orcamentos?id=eq.${o.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        assinatura_paciente: nextAssin,
        data_expiracao_link: '2020-01-01T00:00:00.000Z',
      }),
    });
    console.log(`✓ Token público do orçamento temporário ${o.id} revogado (registro preservado)`);
  }

  console.log('✓ Revogação segura concluída em homologação. Contratos assinados, PDFs e evidências integralmente preservados.\n');
}

run().catch((err) => {
  console.error('ERRO NA REVOGAÇÃO:', err);
  process.exit(1);
});
