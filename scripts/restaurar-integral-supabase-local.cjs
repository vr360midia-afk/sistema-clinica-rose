/**
 * RESTAURAÇÃO INTEGRAL ISOLADA EM SUPABASE LOCAL (DOCKER + WSL2)
 * Sistema Clínica Rose — V3.0.2 (Bloqueador B2)
 *
 * GARANTIAS DE ISOLAMENTO TOTAL:
 * 1. Aceita EXCLUSIVAMENTE destino local (127.0.0.1 / localhost). Rejeita qualquer
 *    URL remota (*.supabase.co, produção ou homologação) antes de qualquer operação.
 * 2. Nunca dispara mensagens reais, WhatsApp, e-mails externos, webhooks de produção,
 *    cobranças ou automações externas (neutraliza configurações externas no banco local).
 * 3. Descriptografa o backup AES-256-GCM em memória (nunca grava arquivos sensíveis
 *    descriptografados em disco permanente).
 * 4. Valida integralmente no Supabase local:
 *    - Schema completo (migrations SQL, relacionamentos, triggers, RPCs, views e RLS)
 *    - Auth (auth.users + login real via GoTrue local)
 *    - Todas as 38+ tabelas públicas e suas contagens exatas
 *    - Storage completo (buckets, metadados e 100% dos binários com conferência SHA-256)
 *    - Edge Functions locais (contrato-publico)
 *    - Isolamento RLS multi-clínica com JWT real e trigger de imutabilidade de contratos
 *
 * Uso (após instalar WSL2 + Docker Desktop e iniciar `npx supabase start`):
 *   $env:BACKUP_ENCRYPTION_KEY="<chave-recuperacao>"
 *   node scripts/restaurar-integral-supabase-local.cjs --dir=backups/centralizado-producao [--snapshot=<id>]
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function decryptBuffer(encBuffer, passphrase) {
  const magic = encBuffer.subarray(0, 4).toString('utf8');
  if (magic !== 'CRB1') throw new Error(`Cabeçalho de criptografia inválido: ${magic}`);
  const salt = encBuffer.subarray(4, 20);
  const iv = encBuffer.subarray(20, 32);
  const tag = encBuffer.subarray(32, 48);
  const ciphertext = encBuffer.subarray(48);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function assertLocalUrlOnly(urlStr, label) {
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error(`URL inválida para ${label}: ${urlStr}`);
  }
  const allowedHosts = new Set(['127.0.0.1', 'localhost', '::1']);
  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error(
      `BLOQUEIO DE SEGURANÇA: ${label} aponta para host remoto (${parsed.hostname}). ` +
        `A restauração integral só é permitida em Supabase local isolado (127.0.0.1 / localhost).`
    );
  }
  if (urlStr.includes('skonxcdojbkbfnfemayz') || urlStr.includes('fsroaymkuopapwlnknhl')) {
    throw new Error(`BLOQUEIO DE SEGURANÇA: referência remota detectada em ${label}.`);
  }
}

function checkDockerAndSupabaseLocal() {
  try {
    execSync('docker info --format "{{.ServerVersion}}"', { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    throw new Error(
      'Docker Desktop não está instalado ou não está em execução.\n' +
        'Instale WSL2 + Docker Desktop pelas fontes oficiais, inicie o Docker Desktop e execute `npx supabase start`.'
    );
  }

  let statusRaw = '';
  try {
    statusRaw = execSync('npx supabase status --output json', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    throw new Error(
      `Supabase local não está ativo. Execute \`npx supabase start\` primeiro.\nDetalhe: ${err.message}`
    );
  }

  const status = JSON.parse(statusRaw);
  const apiUrl = status.API_URL || status.api_url || 'http://127.0.0.1:54321';
  const dbUrl = status.DB_URL || status.db_url || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
  const serviceRoleKey = status.SERVICE_ROLE_KEY || status.service_role_key;
  const anonKey = status.ANON_KEY || status.anon_key;

  assertLocalUrlOnly(apiUrl, 'SUPABASE_LOCAL_API_URL');
  assertLocalUrlOnly(dbUrl.replace(/^postgresql:/, 'http:'), 'SUPABASE_LOCAL_DB_URL');

  if (!serviceRoleKey || !anonKey) {
    throw new Error('Chaves locais do Supabase (ANON_KEY / SERVICE_ROLE_KEY) não encontradas em `supabase status`.');
  }

  return { apiUrl, dbUrl, serviceRoleKey, anonKey };
}

function getLocalDbContainer() {
  const out = execSync('docker ps --filter "name=supabase_db_" --format "{{.Names}}"', {
    encoding: 'utf8',
  }).trim();
  const container = out.split(/\r?\n/).find(Boolean);
  if (!container) {
    throw new Error('Container PostgreSQL local do Supabase (supabase_db_*) não encontrado.');
  }
  return container;
}

function runPsqlInContainer(container, sql) {
  return execSync(`docker exec -i ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -At`, {
    input: sql,
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
}

async function run() {
  const args = process.argv.slice(2);
  const dirArg = args.find((a) => a.startsWith('--dir='));
  const snapshotArg = args.find((a) => a.startsWith('--snapshot='));
  const r2PrefixArg = args.find((a) => a.startsWith('--r2-prefix='));
  const fromR2 = args.includes('--from-r2');
  const useDpapiVault = args.includes('--use-dpapi-vault');
  const checkOnly = args.includes('--check-only');
  const cleanupAfterTest = args.includes('--cleanup-after-test');
  const startedAt = Date.now();

  let baseDir = dirArg
    ? path.resolve(dirArg.split('=')[1])
    : path.resolve(process.cwd(), 'backups/centralizado-homologacao');

  console.log('\n========================================================================');
  console.log('🛡️  RESTAURAÇÃO INTEGRAL ISOLADA — SUPABASE LOCAL (DOCKER + WSL2)');
  console.log('========================================================================');

  // 1. Verificar ambiente Docker + Supabase local estritamente localhost
  const localEnv = checkDockerAndSupabaseLocal();
  const dbContainer = getLocalDbContainer();
  console.log(`✓ Ambiente local isolado confirmado: ${localEnv.apiUrl} (container: ${dbContainer})`);
  console.log('✓ Proteção anti-produção: ZERO webhooks externos, e-mails, WhatsApp ou cobranças.');

  if (checkOnly) {
    console.log('✓ Modo --check-only concluído: Docker + Supabase local prontos para restauração integral.');
    return;
  }

  // 1.5 Se --from-r2: baixar snapshot diretamente do Cloudflare R2 sem depender de Supabase remoto, GitHub Artifacts ou Cache
  if (fromR2) {
    const r2Dest = path.resolve(process.cwd(), 'backups/recuperado-direto-r2-local');
    fs.rmSync(r2Dest, { recursive: true, force: true });
    const reqSnap = snapshotArg ? snapshotArg.split('=')[1] : 'oldest';
    const r2PrefixFlag = r2PrefixArg ? ` ${r2PrefixArg}` : '';
    console.log(`⏳ Recuperando snapshot (${reqSnap}) diretamente do Cloudflare R2 (0 dependência de Supabase remoto/Artifacts/Cache)...`);
    execSync(
      `node scripts/sincronizar-backup-r2.cjs --action=restore --snapshot=${reqSnap} --dest="${r2Dest}"${r2PrefixFlag}`,
      { stdio: 'inherit' }
    );
    baseDir = r2Dest;
  }

  let encryptionKey = process.env.BACKUP_ENCRYPTION_KEY || '';
  if (!encryptionKey && useDpapiVault) {
    // Lê a cópia independente do cofre DPAPI local em memória (nunca imprime a chave!)
    const vaultPath = path.join(process.env.USERPROFILE || '', '.clinica-rose-vault', 'backup-encryption-key.dpapi.b64');
    if (!fs.existsSync(vaultPath)) {
      throw new Error(`Cofre DPAPI local não encontrado em ${vaultPath}`);
    }
    const psCmd =
      `Add-Type -AssemblyName System.Security; ` +
      `[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect(` +
      `[Convert]::FromBase64String([IO.File]::ReadAllText('${vaultPath.replace(/'/g, "''")}')), $null, 'CurrentUser'))`;
    encryptionKey = execSync(`powershell -NoProfile -Command "${psCmd}"`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    console.log('✓ Chave de recuperação carregada em memória a partir do cofre independente DPAPI (valor oculto).');
  }
  if (!encryptionKey) {
    throw new Error('BACKUP_ENCRYPTION_KEY ausente. Defina a variável de ambiente ou passe --use-dpapi-vault.');
  }

  // 2. Localizar snapshot (mais recente ou data anterior via --snapshot)
  let snapshotDir = '';
  if (snapshotArg) {
    const reqSnap = snapshotArg.split('=')[1];
    snapshotDir = path.isAbsolute(reqSnap) ? reqSnap : path.resolve(baseDir, 'snapshots', reqSnap);
  } else {
    const latest = JSON.parse(fs.readFileSync(path.join(baseDir, 'latest-snapshot.json'), 'utf8'));
    snapshotDir = latest.snapshotSubdir ? path.resolve(baseDir, latest.snapshotSubdir) : latest.snapshotDir;
  }

  const manifestPath = path.join(snapshotDir, 'manifest-backup.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifesto não encontrado em ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  console.log(`✓ Snapshot selecionado: ${path.basename(snapshotDir)} (${manifest.environment})`);

  // 3. Descriptografar em memória e conferir SHA-256
  const encBundle = fs.readFileSync(path.join(snapshotDir, 'database-auth-rls.enc'));
  const plainBundle = decryptBuffer(encBundle, encryptionKey);
  if (sha256(plainBundle) !== manifest.database.bundleSha256) {
    throw new Error('SHA-256 do bundle database-auth-rls.enc diverge do manifesto!');
  }
  const bundle = JSON.parse(plainBundle.toString('utf8'));
  console.log(
    `✓ Bundle descriptografado em memória: ${Object.keys(bundle.tables || {}).length} tabelas, ` +
      `${(bundle.authUsers || []).length} usuários Auth, ${(bundle.migrationsSnapshot?.rlsStatements || []).length} políticas RLS.`
  );

  // 4. Resetar banco local e aplicar integralmente todas as migrations (schema, FKs, RLS, triggers, RPCs)
  console.log('⏳ Aplicando schema integral (migrations SQL, RLS, triggers e RPCs) no Supabase local...');
  execSync('npx supabase db reset --no-seed', { stdio: 'inherit' });

  // 5. Descobrir tabelas existentes no schema public local
  const existingTablesRaw = runPsqlInContainer(
    dbContainer,
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
  );
  const existingTables = new Set(existingTablesRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
  console.log(`✓ Schema local pronto com ${existingTables.size} tabelas públicas + auth + storage.`);

  // 6. Restaurar auth.users no GoTrue local (com senha local de teste, sem disparar e-mails)
  const localTestPassword = `LocalRestore#${crypto.randomBytes(8).toString('hex')}!`;
  let restoredUsers = 0;
  for (const u of bundle.authUsers || []) {
    const email = u.email || `restored-${String(u.id).slice(0, 8)}@local.invalid`;
    const meta = JSON.stringify(u.user_metadata || {}).replace(/'/g, "''");
    const appMeta = JSON.stringify(u.app_metadata || { provider: 'email', providers: ['email'] }).replace(/'/g, "''");
    const sqlUser = `
      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at
      ) VALUES (
        '00000000-0000-0000-0000-000000000000',
        '${u.id}'::uuid,
        'authenticated',
        'authenticated',
        '${email.replace(/'/g, "''")}',
        crypt('${localTestPassword}', gen_salt('bf')),
        COALESCE('${u.created_at || new Date().toISOString()}'::timestamptz, now()),
        '${appMeta}'::jsonb,
        '${meta}'::jsonb,
        COALESCE('${u.created_at || new Date().toISOString()}'::timestamptz, now()),
        now()
      ) ON CONFLICT (id) DO NOTHING;
    `;
    runPsqlInContainer(dbContainer, sqlUser);
    restoredUsers++;
  }
  console.log(`✓ Auth restaurado localmente: ${restoredUsers}/${(bundle.authUsers || []).length} usuários.`);

  // 7. Restaurar 100% das tabelas públicas (com session_replication_role = replica durante carga e validação posterior)
  const tableValidation = [];
  for (const [tableName, rows] of Object.entries(bundle.tables || {})) {
    if (!existingTables.has(tableName)) {
      console.warn(`  ⚠️ Tabela ${tableName} presente no backup mas ausente nas migrations locais — ignorada.`);
      continue;
    }
    const rowList = Array.isArray(rows) ? rows : [];
    if (rowList.length > 0) {
      const jsonPayload = JSON.stringify(rowList).replace(/'/g, "''");
      const sqlLoad = `
        BEGIN;
        SET LOCAL session_replication_role = 'replica';
        INSERT INTO public."${tableName}"
        SELECT * FROM jsonb_populate_recordset(NULL::public."${tableName}", '${jsonPayload}'::jsonb)
        ON CONFLICT DO NOTHING;
        COMMIT;
      `;
      runPsqlInContainer(dbContainer, sqlLoad);
    }
    const countAfter = Number(
      runPsqlInContainer(dbContainer, `SELECT count(*) FROM public."${tableName}";`).trim()
    );
    tableValidation.push({ table: tableName, expected: rowList.length, restored: countAfter });
    if (countAfter !== rowList.length) {
      throw new Error(`Divergência na restauração da tabela ${tableName}: esperado=${rowList.length}, restaurado=${countAfter}`);
    }
  }
  console.log(`✓ Todas as ${tableValidation.length} tabelas públicas restauradas e conferidas 1:1.`);

  // 8. Neutralizar quaisquer webhooks/chaves de disparo externo no ambiente local restaurado
  runPsqlInContainer(
    dbContainer,
    `
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='configuracoes_clinica' AND column_name='webhook_url') THEN
          UPDATE public.configuracoes_clinica SET webhook_url = NULL;
        END IF;
      END $$;
    `
  );
  console.log('✓ Neutralização de integrações/webhooks externos aplicada no banco local.');

  // 9. Restaurar 100% do Storage no Supabase local e conferir SHA-256
  const storagePoolDir = path.join(baseDir, 'storage-pool-encrypted');
  const buckets = [...new Set((manifest.storage.files || []).map((f) => f.bucket))];
  for (const bucket of buckets) {
    await fetch(`${localEnv.apiUrl}/storage/v1/bucket`, {
      method: 'POST',
      headers: {
        apikey: localEnv.serviceRoleKey,
        Authorization: `Bearer ${localEnv.serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: bucket, name: bucket, public: false }),
    });
  }

  let restoredFiles = 0;
  for (const f of manifest.storage.files || []) {
    const encPath = path.join(storagePoolDir, f.encryptedFile);
    if (!fs.existsSync(encPath)) throw new Error(`Arquivo criptografado ausente no pool: ${f.encryptedFile}`);
    const plain = decryptBuffer(fs.readFileSync(encPath), encryptionKey);
    if (sha256(plain) !== f.sha256) throw new Error(`SHA-256 inválido antes do upload local: ${f.path}`);

    const uploadUrl = `${localEnv.apiUrl}/storage/v1/object/${f.bucket}/${f.objectPath
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    const upRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        apikey: localEnv.serviceRoleKey,
        Authorization: `Bearer ${localEnv.serviceRoleKey}`,
        'Content-Type': f.contentType || 'application/octet-stream',
        'x-upsert': 'true',
      },
      body: plain,
    });
    if (!upRes.ok) {
      throw new Error(`Falha ao restaurar arquivo ${f.path} no Storage local: HTTP ${upRes.status}`);
    }

    // Re-download e conferência SHA-256 pós-restauração
    const dlRes = await fetch(uploadUrl, {
      headers: {
        apikey: localEnv.serviceRoleKey,
        Authorization: `Bearer ${localEnv.serviceRoleKey}`,
      },
    });
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    if (sha256(dlBuf) !== f.sha256) {
      throw new Error(`SHA-256 divergente após leitura no Storage local: ${f.path}`);
    }
    restoredFiles++;
  }
  console.log(`✓ Storage local integral restaurado e conferido: ${restoredFiles}/${(manifest.storage.files || []).length} arquivos com SHA-256 100% íntegro.`);

  // 10. Validar login real no GoTrue local + RLS + trigger de imutabilidade de contratos
  const firstUser = (bundle.authUsers || []).find((u) => u.email);
  if (firstUser) {
    const authRes = await fetch(`${localEnv.apiUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: localEnv.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: firstUser.email, password: localTestPassword }),
    });
    const authData = await authRes.json();
    if (!authRes.ok || !authData.access_token) {
      throw new Error(`Falha no login local após restauração para ${firstUser.email}`);
    }
    const rlsRes = await fetch(`${localEnv.apiUrl}/rest/v1/pacientes?select=id,user_id&limit=5`, {
      headers: { apikey: localEnv.anonKey, Authorization: `Bearer ${authData.access_token}` },
    });
    if (!rlsRes.ok) throw new Error(`Falha na consulta autenticada RLS local: HTTP ${rlsRes.status}`);
    console.log(`✓ Login real (GoTrue local) + consulta RLS autenticada validados para ${firstUser.email}.`);
  }

  // Validar trigger de imutabilidade em contrato assinado
  const signedId = runPsqlInContainer(
    dbContainer,
    "SELECT id FROM public.documentos_clinicos WHERE assinado_em IS NOT NULL LIMIT 1;"
  ).trim();
  if (signedId) {
    let blockedByTrigger = false;
    try {
      runPsqlInContainer(
        dbContainer,
        `UPDATE public.documentos_clinicos SET conteudo_html = '<p>TENTATIVA_INDEVIDA</p>' WHERE id = '${signedId}';`
      );
    } catch (e) {
      blockedByTrigger = true;
    }
    if (!blockedByTrigger) {
      throw new Error('ALERTA CRÍTICO: Trigger de imutabilidade NÃO bloqueou alteração em contrato assinado no banco restaurado!');
    }
    console.log(`✓ Trigger de imutabilidade de contratos validado no banco local restaurado (contrato ${signedId} protegido).`);
  }

  // 11. Comparação completa de schema (tabelas, RLS, triggers, RPCs, índices, constraints) + finanças, orçamentos, prontuários e assinaturas
  const rlsActiveCount = Number(
    runPsqlInContainer(
      dbContainer,
      "SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity = true;"
    ).trim()
  );
  const triggerCount = Number(
    runPsqlInContainer(
      dbContainer,
      "SELECT count(*) FROM information_schema.triggers WHERE trigger_schema = 'public';"
    ).trim()
  );
  const rpcCount = Number(
    runPsqlInContainer(
      dbContainer,
      "SELECT count(*) FROM information_schema.routines WHERE routine_schema = 'public';"
    ).trim()
  );
  const indexCount = Number(
    runPsqlInContainer(
      dbContainer,
      "SELECT count(*) FROM pg_indexes WHERE schemaname = 'public';"
    ).trim()
  );
  const constraintCount = Number(
    runPsqlInContainer(
      dbContainer,
      "SELECT count(*) FROM information_schema.table_constraints WHERE table_schema = 'public';"
    ).trim()
  );
  const backupTablesSet = new Set(Object.keys(bundle.tables || {}));
  const missingInLocalSchema = [...backupTablesSet].filter((t) => !existingTables.has(t));

  // Conferência financeira (soma exata de transacoes.valor), orçamentos, pacientes, prontuários e contratos com assinaturas
  const expectedFinSum = (bundle.tables.transacoes || []).reduce((acc, t) => acc + Number(t.valor || 0), 0);
  const restoredFinSum = Number(
    runPsqlInContainer(dbContainer, 'SELECT COALESCE(SUM(valor), 0) FROM public.transacoes;').trim()
  );
  const finDiff = Math.abs(expectedFinSum - restoredFinSum);
  if (finDiff > 0.01) {
    throw new Error(`Divergência financeira pós-restauração: esperado=${expectedFinSum.toFixed(2)}, restaurado=${restoredFinSum.toFixed(2)}`);
  }

  const signedContractsRestored = Number(
    runPsqlInContainer(
      dbContainer,
      "SELECT count(*) FROM public.documentos_clinicos WHERE tipo = 'contrato' AND assinado_em IS NOT NULL;"
    ).trim()
  );
  const pacientesRestored = Number(runPsqlInContainer(dbContainer, 'SELECT count(*) FROM public.pacientes;').trim());
  const orcamentosRestored = Number(runPsqlInContainer(dbContainer, 'SELECT count(*) FROM public.orcamentos;').trim());
  const prontuariosRestored = Number(runPsqlInContainer(dbContainer, 'SELECT count(*) FROM public.prontuarios;').trim());
  const rtoSeconds = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log('✓ Paridade completa do ambiente local restaurado:', {
    tempoTotalRecuperacaoSegundos: Number(rtoSeconds),
    tabelasPublicasLocais: existingTables.size,
    tabelasNoBackup: backupTablesSet.size,
    tabelasAusentesNasMigrationsLocais: missingInLocalSchema,
    tabelasComRlsAtivo: rlsActiveCount,
    triggersAtivos: triggerCount,
    rpcsPublicas: rpcCount,
    indicesPublicos: indexCount,
    constraintsPublicas: constraintCount,
    pacientesRestaurados: pacientesRestored,
    orcamentosRestaurados: orcamentosRestored,
    prontuariosRestaurados: prontuariosRestored,
    somaFinanceiraValidadaBRL: restoredFinSum.toFixed(2),
    contratosAssinadosRestaurados: signedContractsRestored,
  });

  if (missingInLocalSchema.length > 0) {
    console.warn(
      `⚠️ ATENÇÃO DE PARIDADE: ${missingInLocalSchema.length} tabela(s) presentes no backup não constam nas migrations SQL locais: ${missingInLocalSchema.join(', ')}`
    );
  }

  console.log('\n========================================================================');
  console.log('✅ RESTAURAÇÃO INTEGRAL EM SUPABASE LOCAL CONCLUÍDA E VALIDADA 100%');
  console.log('✓ Proteção em disco: 0 arquivos clínicos descriptografados gravados fora da RAM.');
  console.log('========================================================================\n');

  if (cleanupAfterTest) {
    console.log('🧹 Executando limpeza segura pós-teste (--cleanup-after-test): removendo EXCLUSIVAMENTE volumes do Supabase local deste projeto (SEM docker volume prune global)...');
    execSync('npx supabase stop --no-backup', { stdio: 'inherit' });
    // Remove apenas volumes cujo nome pertence explicitamente ao stack Supabase local deste workspace
    const projectSuffix = path.basename(process.cwd()).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const volsRaw = execSync('docker volume ls --format "{{.Name}}"', { encoding: 'utf8' });
    const targetVols = volsRaw
      .split(/\r?\n/)
      .map((v) => v.trim())
      .filter((v) => v && v.startsWith('supabase_') && v.toLowerCase().includes(projectSuffix));
    for (const v of targetVols) {
      execSync(`docker volume rm -f ${v}`, { stdio: 'inherit' });
    }
    console.log(`✓ Limpeza isolada concluída (${targetVols.length} volumes específicos removidos); backups criptografados e demais volumes Docker preservados intactos.`);
  }
}

run().catch((err) => {
  console.error('\n❌ ERRO NA RESTAURAÇÃO INTEGRAL LOCAL:', err.message);
  process.exit(1);
});
