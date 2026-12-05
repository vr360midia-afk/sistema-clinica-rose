/**
 * BACKUP CENTRALIZADO, AUTOMÁTICO, CRIPTOGRAFADO (AES-256-GCM) E INCREMENTAL DE STORAGE
 * Sistema Clínica Rose — V3.0.2
 *
 * Substitui os backups completos redundantes disparados individualmente por cada navegador desktop.
 *
 * Recursos:
 * 1. Banco de dados (todas as tabelas operacionais do schema public) com paginação completa e hash SHA-256.
 * 2. Autenticação (auth.users via Admin API) com hash SHA-256.
 * 3. Schema e Políticas RLS (snapshot consolidado das migrations SQL + verificação de integridade).
 * 4. Storage incremental (bucket privado `documentos-pacientes`): mantém manifesto de arquivos
 *    já arquivados e baixa EXCLUSIVAMENTE objetos novos ou modificados (0 bytes de egress em PDFs imutáveis).
 * 5. Criptografia AES-256-GCM com derivação de chave scrypt e IV aleatório por artefato.
 *
 * SEGURANÇA:
 * - Por padrão executa EXCLUSIVAMENTE em homologação (fsroaymkuopapwlnknhl).
 * - Para produção exige flag explícita `--allow-prod` + variáveis de ambiente dedicadas.
 * - Nenhuma credencial de produção fica gravada no código.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PROD_REF = 'skonxcdojbkbfnfemayz';
const HOMOLOG_REF = 'fsroaymkuopapwlnknhl';
const BUCKET = 'documentos-pacientes';

const FALLBACK_BACKUP_TABLES = [
  'perfis',
  'profiles',
  'user_roles',
  'equipe',
  'configuracoes',
  'seguranca_config',
  'certificados_digitais',
  'autorizacoes_assinatura_profissional',
  'historico_autorizacoes_assinatura',
  'dentistas',
  'parceiros',
  'medicamentos',
  'procedimentos',
  'pacotes_procedimentos',
  'produtos',
  'estoque',
  'pacientes',
  'consultas',
  'agendamentos_pendentes',
  'transacoes',
  'prontuarios',
  'anamneses',
  'orcamentos',
  'orcamento_descontos_confirmacoes',
  'assinaturas',
  'documentos_paciente',
  'documentos_clinicos',
  'fila_arquivamento_pdf',
  'odontogramas',
  'odontograma_versoes',
  'tratamentos_procedimentos',
  'tratamento_sessoes',
  'tratamento_confirmacoes',
  'tratamento_historico_alteracoes',
  'extratos_financeiros',
  'bloqueios_agenda',
  'notas',
  'crm_leads',
  'crm_messages',
  'whatsapp_mensagens',
  'tarefas_internas',
  'audit_logs',
  'lixeira',
];

/**
 * Descobre dinamicamente TODAS as tabelas do schema public via OpenAPI do PostgREST
 * (unindo com a lista explícita de contingência) para garantir que nenhuma tabela
 * operacional seja omitida no backup (cobrindo 100% das 38+ tabelas reais de produção).
 */
async function discoverPublicTables(baseUrl, serviceKey) {
  const discovered = new Set(FALLBACK_BACKUP_TABLES);
  try {
    const res = await fetch(`${baseUrl}/rest/v1/`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/openapi+json',
      },
    });
    if (res.ok) {
      const spec = await res.json();
      const paths = Object.keys(spec?.paths || {});
      for (const p of paths) {
        if (!p.startsWith('/') || p === '/' || p.startsWith('/rpc/')) continue;
        const name = p.slice(1).trim();
        if (name && /^[a-z0-9_]+$/i.test(name)) {
          discovered.add(name);
        }
      }
    }
  } catch {
    // fallback para lista explícita completa
  }
  return Array.from(discovered).sort();
}

function parseArgs() {
  const args = process.argv.slice(2);
  const allowProd = args.includes('--allow-prod');
  const pruneSnapshots = args.includes('--prune-snapshots');
  const outArg = args.find((a) => a.startsWith('--out='));
  const outDir = outArg
    ? path.resolve(outArg.split('=')[1])
    : path.resolve(process.cwd(), 'backups/centralizado-homologacao');
  return { allowProd, pruneSnapshots, outDir };
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32);
}

function encryptBuffer(plainBuffer, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Formato: MAGIC(4) + SALT(16) + IV(12) + TAG(16) + CIPHERTEXT
  return Buffer.concat([Buffer.from('CRB1'), salt, iv, tag, encrypted]);
}

async function fetchAllRows(baseUrl, serviceKey, table) {
  const pageSize = 1000;
  let offset = 0;
  let expectedTotal = null;
  const all = [];
  while (true) {
    const url = `${baseUrl}/rest/v1/${table}?select=*`;
    const res = await fetch(url, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Range: `${offset}-${offset + pageSize - 1}`,
        Prefer: 'count=exact',
      },
    });
    if (res.status === 404 || res.status === 400) {
      return { skipped: true, status: res.status, rows: [] };
    }
    if (!res.ok && res.status !== 206) {
      const txt = await res.text().catch(() => '');
      return { skipped: true, status: res.status, error: txt.slice(0, 200), rows: [] };
    }
    const contentRange = res.headers.get('content-range') || '';
    const totalMatch = contentRange.match(/\/(\d+)$/);
    if (totalMatch) {
      expectedTotal = Number(totalMatch[1]);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    offset += batch.length;
    if (expectedTotal !== null) {
      if (all.length >= expectedTotal) break;
    } else if (batch.length < pageSize) {
      break;
    }
  }
  if (expectedTotal !== null && all.length !== expectedTotal) {
    throw new Error(
      `TRUNCAMENTO DETECTADO na tabela ${table}: servidor informou ${expectedTotal} registros, mas backup coletou ${all.length}.`
    );
  }
  return { skipped: false, rows: all, expectedTotal };
}

async function fetchAllAuthUsers(baseUrl, serviceKey) {
  const users = [];
  let page = 1;
  while (true) {
    const res = await fetch(`${baseUrl}/auth/v1/admin/users?page=${page}&per_page=200`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    });
    if (!res.ok) break;
    const data = await res.json();
    const batch = data.users || [];
    users.push(...batch);
    if (batch.length < 200) break;
    page++;
  }
  return users;
}

async function listStorageRecursive(baseUrl, serviceKey, prefix = '') {
  const files = [];
  let offset = 0;
  while (true) {
    const res = await fetch(`${baseUrl}/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prefix,
        limit: 1000,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      }),
    });
    if (!res.ok) break;
    const items = await res.json();
    if (!Array.isArray(items) || items.length === 0) break;

    for (const item of items) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id) {
        files.push({
          path: fullPath,
          id: item.id,
          updated_at: item.updated_at || item.created_at || null,
          lastModified: item.metadata?.lastModified || null,
          etag: item.metadata?.eTag || item.metadata?.etag || null,
          size: Number(item.metadata?.size || 0),
          mimetype: item.metadata?.mimetype || 'application/octet-stream',
        });
      } else {
        const sub = await listStorageRecursive(baseUrl, serviceKey, fullPath);
        files.push(...sub);
      }
    }
    if (items.length < 1000) break;
    offset += items.length;
  }
  return files;
}

function collectMigrationsSnapshot() {
  const migDir = path.resolve(process.cwd(), 'supabase/migrations');
  if (!fs.existsSync(migDir)) return { count: 0, rlsPolicyCount: 0, rlsStatements: [], files: [] };
  const sqlFiles = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith('.sql') && !f.startsWith('rollback_'))
    .sort();
  const rlsStatements = [];
  const files = [];
  for (const f of sqlFiles) {
    const content = fs.readFileSync(path.join(migDir, f), 'utf8');
    files.push({ name: f, sha256: sha256(Buffer.from(content, 'utf8')), bytes: Buffer.byteLength(content, 'utf8') });
    const matches = content.match(/(?:ALTER TABLE[\s\S]*?ENABLE ROW LEVEL SECURITY;|CREATE POLICY[\s\S]*?;)/gi) || [];
    for (const m of matches) {
      rlsStatements.push({ file: f, sql: m.trim() });
    }
  }
  return { count: files.length, rlsPolicyCount: rlsStatements.length, rlsStatements, files };
}

async function run() {
  const { allowProd, pruneSnapshots, outDir } = parseArgs();
  const baseUrl = (
    process.env.SUPABASE_URL ||
    'https://fsroaymkuopapwlnknhl.supabase.co'
  ).replace(/\/$/, '');

  if (baseUrl.includes(PROD_REF) && !allowProd) {
    throw new Error(
      `BLOQUEIO DE SEGURANÇA: Backup direcionado à PRODUÇÃO (${PROD_REF}) exige flag explícita --allow-prod.`
    );
  }
  if (!allowProd && !baseUrl.includes(HOMOLOG_REF)) {
    throw new Error(`Ambiente não reconhecido sem --allow-prod: ${baseUrl}`);
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY || '';

  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY ausente. Defina via variável de ambiente segura.');
  }
  if (!encryptionKey) {
    throw new Error('BACKUP_ENCRYPTION_KEY ausente. Defina uma chave forte e recuperável via variável de ambiente.');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const snapshotsRoot = path.join(outDir, 'snapshots');
  const snapshotSubdir = path.posix.join('snapshots', stamp);
  const snapshotDir = path.join(snapshotsRoot, stamp);
  const storagePoolDir = path.join(outDir, 'storage-pool-encrypted');
  const storageIndexFile = path.join(outDir, 'manifest-storage-index.json');

  if (pruneSnapshots && fs.existsSync(snapshotsRoot)) {
    for (const entry of fs.readdirSync(snapshotsRoot)) {
      fs.rmSync(path.join(snapshotsRoot, entry), { recursive: true, force: true });
    }
  }

  fs.mkdirSync(snapshotDir, { recursive: true });
  fs.mkdirSync(storagePoolDir, { recursive: true });

  console.log(`\n=== BACKUP CENTRALIZADO INCREMENTAL [${baseUrl.includes(HOMOLOG_REF) ? 'HOMOLOGAÇÃO' : 'PRODUÇÃO'}] ===`);
  console.log(`Destino: ${snapshotDir}`);

  // 1. Exportar banco de dados (descoberta dinâmica de 100% das tabelas do schema public)
  const backupTables = await discoverPublicTables(baseUrl, serviceKey);
  const dbTables = {};
  const tableStats = {};
  let totalDbPlainBytes = 0;

  for (const table of backupTables) {
    const res = await fetchAllRows(baseUrl, serviceKey, table);
    if (res.skipped) {
      tableStats[table] = { rows: 0, skipped: true, status: res.status };
      continue;
    }
    dbTables[table] = res.rows;
    const rawBuf = Buffer.from(JSON.stringify(res.rows), 'utf8');
    totalDbPlainBytes += rawBuf.length;
    tableStats[table] = {
      rows: res.rows.length,
      plainBytes: rawBuf.length,
      sha256: sha256(rawBuf),
    };
  }

  // 2. Exportar autenticação (auth.users)
  const authUsers = await fetchAllAuthUsers(baseUrl, serviceKey);
  const authBuf = Buffer.from(JSON.stringify(authUsers), 'utf8');
  const authSha256 = sha256(authBuf);

  // 3. Snapshot de Schema e Políticas RLS
  const migrationsSnapshot = collectMigrationsSnapshot();

  // Criptografar pacote consolidado do banco + auth + RLS
  const dbBundlePlain = Buffer.from(
    JSON.stringify({
      version: '3.0.2',
      createdAt: new Date().toISOString(),
      environment: baseUrl.includes(HOMOLOG_REF) ? 'homologacao' : 'producao',
      tables: dbTables,
      authUsers,
      migrationsSnapshot,
    }),
    'utf8'
  );
  const dbBundleSha256 = sha256(dbBundlePlain);
  const dbBundleEnc = encryptBuffer(dbBundlePlain, encryptionKey);
  fs.writeFileSync(path.join(snapshotDir, 'database-auth-rls.enc'), dbBundleEnc);

  const keyFingerprint = sha256(Buffer.from(`CRB1-KEY-FP:${encryptionKey}`, 'utf8')).slice(0, 16);

  // 4. Backup INCREMENTAL de Storage (baixa apenas arquivos novos, alterados ou se a chave de criptografia for rotacionada)
  const prevStorageIndex = fs.existsSync(storageIndexFile)
    ? JSON.parse(fs.readFileSync(storageIndexFile, 'utf8'))
    : {};
  const nextStorageIndex = { ...prevStorageIndex };

  const remoteFiles = await listStorageRecursive(baseUrl, serviceKey, '');
  let downloadedCount = 0;
  let downloadedBytes = 0;
  let skippedIncrementalCount = 0;
  let skippedIncrementalBytes = 0;
  let failedDownloadCount = 0;
  const failedDownloads = [];

  const storageManifestEntries = [];

  for (const rf of remoteFiles) {
    const prev = prevStorageIndex[rf.path];
    const prevEncFullPath = prev?.encryptedFile ? path.join(storagePoolDir, prev.encryptedFile) : null;
    const existsLocallyOrRemote = Boolean(
      (prevEncFullPath && fs.existsSync(prevEncFullPath)) || prev?.remoteVerified === true
    );

    const unchanged =
      prev &&
      prev.updated_at === rf.updated_at &&
      prev.lastModified === rf.lastModified &&
      prev.etag === rf.etag &&
      prev.size === rf.size &&
      prev.keyFingerprint === keyFingerprint &&
      existsLocallyOrRemote;

    if (unchanged) {
      skippedIncrementalCount++;
      skippedIncrementalBytes += prev.plainBytes || rf.size || 0;
      storageManifestEntries.push({
        path: rf.path,
        updated_at: rf.updated_at,
        lastModified: rf.lastModified,
        etag: rf.etag,
        size: rf.size,
        plainBytes: prev.plainBytes,
        sha256: prev.sha256,
        encryptedFile: prev.encryptedFile,
        keyFingerprint,
        deduplicated: true,
        remoteVerified: Boolean(prev.remoteVerified),
        mode: prev.remoteVerified ? 'incremental_reused_remote_r2' : 'incremental_reused',
      });
      continue;
    }

    const encodedPath = rf.path.split('/').map(encodeURIComponent).join('/');
    // Cache-buster + no-cache garantem que um arquivo sobrescrito nunca retorne versão antiga do CDN edge
    const cacheBust = encodeURIComponent(rf.etag || rf.updated_at || String(Date.now()));
    const fetchFreshObject = async (nonce) =>
      fetch(`${baseUrl}/storage/v1/object/${BUCKET}/${encodedPath}?v=${cacheBust}&n=${nonce}`, {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Cache-Control': 'no-cache, no-store',
          Pragma: 'no-cache',
        },
      });

    let dlRes = await fetchFreshObject(Date.now());
    if (!dlRes.ok) {
      failedDownloadCount++;
      failedDownloads.push({ path: rf.path, status: dlRes.status });
      console.error(`  ❌ [INCONSISTÊNCIA] Falha ao baixar ${rf.path} (HTTP ${dlRes.status})`);
      continue;
    }
    let plainBuf = Buffer.from(await dlRes.arrayBuffer());
    if (rf.size > 0 && plainBuf.length !== rf.size) {
      await new Promise((r) => setTimeout(r, 400));
      dlRes = await fetchFreshObject(`${Date.now()}-retry`);
      if (dlRes.ok) {
        plainBuf = Buffer.from(await dlRes.arrayBuffer());
      }
    }
    const fileHash = sha256(plainBuf);
    // Deduplicação por conteúdo SHA-256 + fingerprint da chave: arquivos idênticos ocupam 1 único objeto criptografado
    const encFileName = `sha256-${fileHash}-${keyFingerprint}.enc`;
    const encFullPath = path.join(storagePoolDir, encFileName);
    if (!fs.existsSync(encFullPath)) {
      const encBuf = encryptBuffer(plainBuf, encryptionKey);
      fs.writeFileSync(encFullPath, encBuf);
    }

    downloadedCount++;
    downloadedBytes += plainBuf.length;

    const entry = {
      path: rf.path,
      updated_at: rf.updated_at,
      lastModified: rf.lastModified,
      etag: rf.etag,
      size: rf.size || plainBuf.length,
      plainBytes: plainBuf.length,
      sha256: fileHash,
      encryptedFile: encFileName,
      keyFingerprint,
      deduplicated: true,
      mode: 'downloaded',
    };
    nextStorageIndex[rf.path] = entry;
    storageManifestEntries.push(entry);
  }

  // 5. Trava estrita de consistência Banco <-> Storage (interrompe publicação em caso de inconsistência/alteração concorrente)
  if (failedDownloadCount > 0) {
    fs.rmSync(snapshotDir, { recursive: true, force: true });
    throw new Error(
      `PUBLICAÇÃO DO SNAPSHOT INTERROMPIDA POR INCONSISTÊNCIA: ${failedDownloadCount} arquivo(s) do Storage falharam durante o backup ` +
        `(${failedDownloads.map((x) => `${x.path}:HTTP${x.status}`).join(', ')}). Snapshot incompleto removido.`
    );
  }

  const backedUpPaths = new Set(storageManifestEntries.map((e) => e.path));
  const signedDocsMissingStorage = [];
  for (const doc of dbTables.documentos_clinicos || []) {
    const pdfPath = doc?.itens?.pdfPath;
    if (doc?.assinado_em && typeof pdfPath === 'string' && pdfPath.trim() && !backedUpPaths.has(pdfPath.trim())) {
      signedDocsMissingStorage.push({ id: doc.identificador || doc.id, pdfPath });
    }
  }
  if (signedDocsMissingStorage.length > 0) {
    console.warn(
      `⚠️ [CONSISTÊNCIA DB<->STORAGE] ${signedDocsMissingStorage.length} contrato(s) assinado(s) referenciam pdfPath ausente no Storage (legado/pendente):`,
      signedDocsMissingStorage.slice(0, 5)
    );
  }

  fs.writeFileSync(storageIndexFile, JSON.stringify(nextStorageIndex, null, 2), 'utf8');

  const manifest = {
    version: '3.0.2',
    createdAt: new Date().toISOString(),
    environment: baseUrl.includes(HOMOLOG_REF) ? 'homologacao' : 'producao',
    encryption: 'AES-256-GCM (scrypt)',
    selfContained: true,
    snapshotSubdir,
    snapshotDir,
    database: {
      tablesCount: Object.keys(dbTables).length,
      totalRows: Object.values(dbTables).reduce((acc, arr) => acc + arr.length, 0),
      plainBytes: totalDbPlainBytes,
      bundlePlainBytes: dbBundlePlain.length,
      bundleEncryptedBytes: dbBundleEnc.length,
      bundleSha256: dbBundleSha256,
      tableStats,
    },
    auth: {
      usersCount: authUsers.length,
      sha256: authSha256,
    },
    rls: {
      migrationFilesCount: migrationsSnapshot.count,
      rlsPolicyStatementsCount: migrationsSnapshot.rlsPolicyCount,
    },
    storage: {
      bucket: BUCKET,
      totalRemoteFiles: remoteFiles.length,
      downloadedCount,
      downloadedBytes,
      skippedIncrementalCount,
      skippedIncrementalBytes,
      files: storageManifestEntries,
    },
  };

  fs.writeFileSync(path.join(snapshotDir, 'manifest-backup.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(outDir, 'latest-snapshot.json'),
    JSON.stringify({ snapshotSubdir, snapshotDir, createdAt: manifest.createdAt, selfContained: true }, null, 2),
    'utf8'
  );

  console.log(`✓ Banco: ${manifest.database.tablesCount} tabelas | ${manifest.database.totalRows} registros | ${(totalDbPlainBytes / 1024).toFixed(1)} KB`);
  console.log(`✓ Auth: ${authUsers.length} usuários | RLS: ${migrationsSnapshot.rlsPolicyCount} declarações de política`);
  console.log(
    `✓ Storage: ${remoteFiles.length} arquivos | Baixados agora: ${downloadedCount} (${(downloadedBytes / 1024).toFixed(1)} KB) | Reaproveitados incrementalmente: ${skippedIncrementalCount} (${(skippedIncrementalBytes / 1024).toFixed(1)} KB economizados!)`
  );
  console.log(`✓ Manifesto salvo em: ${path.join(snapshotDir, 'manifest-backup.json')}\n`);
}

run().catch((err) => {
  console.error('ERRO NO BACKUP CENTRALIZADO:', err);
  process.exit(1);
});
