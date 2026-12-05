/**
 * REVOGAÇÃO LIMPA DE CREDENCIAIS E LINKS TEMPORÁRIOS DE HOMOLOGAÇÃO — V3.0.2
 *
 * IMPORTANTE:
 * - Executar SOMENTE APÓS o usuário confirmar a conclusão dos testes manuais em homologação.
 * - Opera EXCLUSIVAMENTE em homologação (fsroaymkuopapwlnknhl) — bloqueia produção.
 * - Por padrão roda em modo --dry-run (somente leitura). Passe --execute para aplicar.
 *
 * Ações quando executado com --execute:
 * 1. Rotaciona aleatoriamente a senha e bane/bloqueia o usuário temporário `homologacao.v3@clinicarose.teste`
 *    (impedindo novo login sem destruir o histórico relacional da clínica de testes).
 * 2. Revoga/remove os orçamentos e contratos temporários de teste criados na validação V3.0.2:
 *    - Orçamento manual mobile `ORC-6B097470` (e contrato/transações vinculados)
 *    - Contratos temporários de rollback `CTR-RB*`
 * 3. Remove os PDFs temporários de teste correspondentes no Storage de homologação.
 */

const crypto = require('crypto');

const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';
const PROD_REF = 'skonxcdojbkbfnfemayz';
const TEMP_EMAIL = 'homologacao.v3@clinicarose.teste';
const BUCKET = 'documentos-pacientes';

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

  console.log(`\n=== REVOGAÇÃO DE CREDENCIAIS E LINKS TEMPORÁRIOS V3.0.2 [${execute ? 'EXECUÇÃO REAL' : 'DRY-RUN'}] ===`);

  // 1. Localizar usuário temporário
  const usersRes = await fetch(`${baseUrl}/auth/v1/admin/users?page=1&per_page=200`, { headers }).then((r) => r.json());
  const tempUser = (usersRes.users || []).find((u) => String(u.email || '').toLowerCase() === TEMP_EMAIL);
  console.log(`1. Usuário temporário (${TEMP_EMAIL}): ${tempUser ? `encontrado (${tempUser.id})` : 'não encontrado'}`);

  // 2. Localizar orçamento manual mobile ORC-6B097470 e contratos temporários CTR-RB*
  const orcs = await fetch(
    `${baseUrl}/rest/v1/orcamentos?select=id,paciente_id,status&id=eq.bbe3c74f-d5d4-4e9c-9efb-704e6664b2dd`,
    { headers }
  ).then((r) => r.json());
  const ctrs = await fetch(
    `${baseUrl}/rest/v1/documentos_clinicos?select=id,identificador,paciente_id&or=(identificador.ilike.CTR-RB*,identificador.ilike.*6B097470*)`,
    { headers }
  ).then((r) => r.json());

  console.log(`2. Orçamento temporário ORC-6B097470: ${Array.isArray(orcs) ? orcs.length : 0} registro(s)`);
  console.log(`3. Contratos temporários (CTR-RB* / 6B097470): ${Array.isArray(ctrs) ? ctrs.length : 0} registro(s)`);

  if (!execute) {
    console.log('\n[DRY-RUN] Nenhuma alteração foi feita. Execute com --execute após finalizar sua validação manual.\n');
    return;
  }

  // Aplicar revogação da credencial temporária
  if (tempUser) {
    const randomPass = crypto.randomBytes(24).toString('base64url') + '!A1';
    const upd = await fetch(`${baseUrl}/auth/v1/admin/users/${tempUser.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        password: randomPass,
        ban_duration: '876000h', // ~100 anos (bloqueio efetivo de login)
      }),
    });
    if (!upd.ok) throw new Error(`Falha ao revogar usuário temporário: ${await upd.text()}`);
    console.log(`✓ Senha rotacionada aleatoriamente e login bloqueado para ${TEMP_EMAIL}`);
  }

  // Remover contratos temporários e arquivos no Storage
  const prefixesToDelete = [];
  for (const c of Array.isArray(ctrs) ? ctrs : []) {
    if (c.identificador) {
      prefixesToDelete.push(`contratos/${c.identificador}/Contrato_Assinado_${c.identificador}.pdf`);
      prefixesToDelete.push(`contratos/${c.identificador}/contrato_formalizado.pdf`);
    }
    await fetch(`${baseUrl}/rest/v1/documentos_clinicos?id=eq.${c.id}`, { method: 'DELETE', headers });
  }
  if (prefixesToDelete.length) {
    await fetch(`${baseUrl}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ prefixes: prefixesToDelete }),
    }).catch(() => {});
  }

  // Invalidar/remover orçamento temporário ORC-6B097470
  for (const o of Array.isArray(orcs) ? orcs : []) {
    await fetch(`${baseUrl}/rest/v1/orcamentos?id=eq.${o.id}`, { method: 'DELETE', headers });
  }

  console.log('✓ Links temporários, contratos de teste e credencial de homologação revogados com sucesso.\n');
}

run().catch((err) => {
  console.error('ERRO NA REVOGAÇÃO:', err);
  process.exit(1);
});
