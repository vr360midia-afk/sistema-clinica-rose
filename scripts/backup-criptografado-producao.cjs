#!/usr/bin/env node
/**
 * Backup Automático, Criptografado (AES-256-GCM) e com Cópia Externa — Sistema Clínica Rose
 *
 * Modos de execução:
 *   1) Backup completo (somente leitura na produção):
 *      BACKUP_PASSPHRASE="..." node scripts/backup-criptografado-producao.cjs
 *
 *      Variáveis opcionais:
 *        SUPABASE_PROJECT_REF      (padrão: skonxcdojbkbfnfemayz)
 *        BACKUP_ROOT               (padrão: C:/Users/Jhonatha/Backups/sistema-clinica-rose/automaticos)
 *        BACKUP_EXTERNAL_COPY_DIR  (opcional: pasta sincronizada em nuvem/HD externo para cópia 3-2-1)
 *        BACKUP_RETENTION_DAILY    (padrão: 14 backups diários locais)
 *
 *   2) Descriptografia e extração para restauração isolada:
 *      BACKUP_PASSPHRASE="..." node scripts/backup-criptografado-producao.cjs --decrypt "<arquivo.enc>" --out "<pasta_isolada>"
 *
 *   3) Autoteste criptográfico isolado (não acessa produção):
 *      node scripts/backup-criptografado-producao.cjs --self-test
 *
 * Garantias de segurança:
 *   - Nenhuma credencial, token ou dado de paciente é gravado no repositório ou exibido em logs.
 *   - Todas as consultas ao banco oficial usam --read-only.
 *   - Recusa gravar ou extrair backups dentro da árvore Git do projeto.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const MAGIC = Buffer.from('CRBKV3\x00\x01', 'binary'); // 8 bytes
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

const DEFAULT_PROJECT_REF = 'skonxcdojbkbfnfemayz';
const DEFAULT_BACKUP_ROOT = path.join(os.homedir(), 'Backups', 'sistema-clinica-rose', 'automaticos');
const REPO_ROOT = path.resolve(__dirname, '..');

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(filePath) {
  return sha256Buffer(fs.readFileSync(filePath));
}

function isInsidePath(targetPath, parentPath) {
  const rel = path.relative(path.resolve(parentPath), path.resolve(targetPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function ensureOutsideRepo(targetDir, label) {
  if (isInsidePath(targetDir, REPO_ROOT)) {
    throw new Error(
      `BLOQUEIO DE SEGURANCA: ${label} ("${targetDir}") esta dentro do repositorio Git. ` +
        'Backups e restauracoes devem ficar estritamente fora do repositorio.'
    );
  }
}

function formatTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}`
  );
}

function deriveKey(passphrase, salt) {
  if (typeof passphrase !== 'string' || passphrase.length < 16) {
    throw new Error(
      'BACKUP_PASSPHRASE ausente ou fraca. Defina uma frase-chave segura com pelo menos 16 caracteres.'
    );
  }
  return crypto.scryptSync(passphrase, salt, 32, SCRYPT_PARAMS);
}

/**
 * Serializa um dicionário de entradas { [relativePath]: Buffer } em container binário gzipado
 * e criptografa com AES-256-GCM.
 */
function encryptBundle(entriesMap, passphrase) {
  const headerEntries = [];
  const dataChunks = [];
  let offset = 0;

  for (const [relPath, rawBuf] of Object.entries(entriesMap)) {
    const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (normalized.includes('..')) {
      throw new Error(`Caminho invalido no pacote de backup: ${relPath}`);
    }
    const buf = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf, 'utf8');
    headerEntries.push({
      path: normalized,
      offset,
      length: buf.length,
      sha256: sha256Buffer(buf),
    });
    dataChunks.push(buf);
    offset += buf.length;
  }

  const indexJson = Buffer.from(
    JSON.stringify({ version: 1, createdAt: new Date().toISOString(), entries: headerEntries }),
    'utf8'
  );
  const indexLenBuf = Buffer.alloc(4);
  indexLenBuf.writeUInt32BE(indexJson.length, 0);

  const plainContainer = Buffer.concat([indexLenBuf, indexJson, ...dataChunks]);
  const compressed = zlib.gzipSync(plainContainer, { level: 9 });

  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const key = deriveKey(passphrase, salt);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(MAGIC);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([MAGIC, salt, iv, authTag, encrypted]);
}

/**
 * Descriptografa, valida AuthTag AES-256-GCM + SHA-256 de cada arquivo interno
 * e retorna { index, entries }.
 */
function decryptBundle(encryptedBuf, passphrase) {
  const minLen = MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN + 1;
  if (!Buffer.isBuffer(encryptedBuf) || encryptedBuf.length < minLen) {
    throw new Error('Arquivo de backup corrompido ou truncado.');
  }

  const magic = encryptedBuf.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC)) {
    throw new Error('Assinatura de formato invalida (arquivo nao e um backup CRBKV3).');
  }

  let cursor = MAGIC.length;
  const salt = encryptedBuf.subarray(cursor, cursor + SALT_LEN);
  cursor += SALT_LEN;
  const iv = encryptedBuf.subarray(cursor, cursor + IV_LEN);
  cursor += IV_LEN;
  const authTag = encryptedBuf.subarray(cursor, cursor + TAG_LEN);
  cursor += TAG_LEN;
  const ciphertext = encryptedBuf.subarray(cursor);

  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(authTag);

  let compressed;
  try {
    compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error(
      'Falha na autenticacao criptografica (AES-256-GCM): frase-chave incorreta ou arquivo adulterado.'
    );
  }

  const plainContainer = zlib.gunzipSync(compressed);
  if (plainContainer.length < 4) {
    throw new Error('Container descriptografado invalido.');
  }
  const indexLen = plainContainer.readUInt32BE(0);
  const indexBuf = plainContainer.subarray(4, 4 + indexLen);
  const index = JSON.parse(indexBuf.toString('utf8'));
  const dataBase = 4 + indexLen;

  const entries = {};
  for (const item of index.entries) {
    const slice = plainContainer.subarray(dataBase + item.offset, dataBase + item.offset + item.length);
    const actualSha = sha256Buffer(slice);
    if (actualSha !== item.sha256) {
      throw new Error(`Falha de integridade SHA-256 interna no arquivo: ${item.path}`);
    }
    entries[item.path] = slice;
  }

  return { index, entries };
}

function runSupabaseCli(args) {
  const isWin = process.platform === 'win32';
  const res = isWin
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npx', 'supabase', ...args], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        maxBuffer: 128 * 1024 * 1024,
      })
    : spawnSync('npx', ['supabase', ...args], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        maxBuffer: 128 * 1024 * 1024,
      });
  if (res.error) {
    throw new Error(`Erro ao executar Supabase CLI: ${res.error.message}`);
  }
  if (res.status !== 0) {
    const errText = `${res.stderr || ''}\n${res.stdout || ''}`.trim().slice(0, 1000);
    throw new Error(`Supabase CLI retornou codigo ${res.status}: ${errText}`);
  }
  return res.stdout;
}

function queryReadOnly(projectRef, sql) {
  const tmpFile = path.join(os.tmpdir(), `crbk_q_${crypto.randomBytes(6).toString('hex')}.sql`);
  try {
    fs.writeFileSync(tmpFile, sql, 'utf8');
    const out = runSupabaseCli([
      'db',
      'query',
      `--remote=${projectRef}`,
      '--read-only',
      '--output-format',
      'json',
      '--file',
      tmpFile,
    ]);
    const start = out.indexOf('{');
    const end = out.lastIndexOf('}');
    if (start < 0 || end < start) return [];
    const parsed = JSON.parse(out.slice(start, end + 1));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.rows)) return parsed.rows;
    return [];
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

function getServiceRoleKeyInMemory(projectRef) {
  const out = runSupabaseCli([
    'projects',
    'api-keys',
    `--remote=${projectRef}`,
    '--reveal',
    '--output',
    'json',
  ]);
  const arrStart = out.indexOf('[');
  const arrEnd = out.lastIndexOf(']');
  const keys = JSON.parse(arrStart >= 0 && arrEnd >= arrStart ? out.slice(arrStart, arrEnd + 1) : out.trim());
  const serviceKey = keys.find(
    (k) =>
      k.name === 'service_role' ||
      k.id === 'service_role' ||
      (typeof k.api_key === 'string' && k.api_key.startsWith('sb_secret_'))
  );
  if (!serviceKey || !serviceKey.api_key) {
    throw new Error('Nao foi possivel obter chave de leitura de Storage via sessao autenticada do Supabase CLI.');
  }
  return serviceKey.api_key;
}

function quoteIdent(ident) {
  return `"${String(ident).replace(/"/g, '""')}"`;
}

async function downloadStorageObject(projectRef, serviceKey, bucketId, objectName) {
  const encodedPath = objectName
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const url = `https://${projectRef}.supabase.co/storage/v1/object/${encodeURIComponent(bucketId)}/${encodedPath}`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
  });
  if (!resp.ok) {
    throw new Error(`Falha ao baixar objeto do Storage (HTTP ${resp.status})`);
  }
  const arr = await resp.arrayBuffer();
  return Buffer.from(arr);
}

function pruneOldBackups(backupRoot, keepCount) {
  if (!Number.isFinite(keepCount) || keepCount < 1) return 0;
  const files = fs
    .readdirSync(backupRoot)
    .filter((f) => /^backup_producao_\d{8}_\d{4}\.enc$/.test(f))
    .sort()
    .reverse();

  let removed = 0;
  for (const oldEnc of files.slice(keepCount)) {
    const encPath = path.join(backupRoot, oldEnc);
    const shaPath = encPath.replace(/\.enc$/, '.sha256');
    if (fs.existsSync(encPath)) fs.unlinkSync(encPath);
    if (fs.existsSync(shaPath)) fs.unlinkSync(shaPath);
    removed += 1;
  }
  return removed;
}

async function runProductionBackup() {
  const projectRef = process.env.SUPABASE_PROJECT_REF || DEFAULT_PROJECT_REF;
  const backupRoot = path.resolve(process.env.BACKUP_ROOT || DEFAULT_BACKUP_ROOT);
  const externalCopyDir = process.env.BACKUP_EXTERNAL_COPY_DIR
    ? path.resolve(process.env.BACKUP_EXTERNAL_COPY_DIR)
    : null;
  const retentionDaily = Number(process.env.BACKUP_RETENTION_DAILY || 14);
  const passphrase = process.env.BACKUP_PASSPHRASE || '';

  // Valida frase-chave e diretórios antes de tocar na rede
  deriveKey(passphrase, crypto.randomBytes(SALT_LEN));
  ensureOutsideRepo(backupRoot, 'BACKUP_ROOT');
  if (externalCopyDir) {
    ensureOutsideRepo(externalCopyDir, 'BACKUP_EXTERNAL_COPY_DIR');
  }

  fs.mkdirSync(backupRoot, { recursive: true });
  const startedAt = new Date();
  console.log(`[BACKUP] Iniciando backup criptografado somente leitura (${projectRef})...`);

  const entries = {};
  const contagens = {};

  // 1. Descobrir todas as tabelas em public
  const publicTables = queryReadOnly(
    projectRef,
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name;`
  );

  // 2. Exportar metadados de schema (colunas, constraints, índices, funções, triggers, políticas RLS)
  const schemaMetadata = {
    capturedAt: startedAt.toISOString(),
    projectRef,
    columns: queryReadOnly(
      projectRef,
      `SELECT table_schema, table_name, ordinal_position, column_name, data_type, udt_name, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public'
       ORDER BY table_name, ordinal_position;`
    ),
    constraints: queryReadOnly(
      projectRef,
      `SELECT conrelid::regclass::text AS table_name, conname, contype, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint
       WHERE connamespace = 'public'::regnamespace
       ORDER BY 1, 2;`
    ),
    indexes: queryReadOnly(
      projectRef,
      `SELECT tablename, indexname, indexdef
       FROM pg_indexes
       WHERE schemaname = 'public'
       ORDER BY 1, 2;`
    ),
    functions: queryReadOnly(
      projectRef,
      `SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args, pg_get_functiondef(p.oid) AS definition
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prokind = 'f'
       ORDER BY 1, 2;`
    ),
    triggers: queryReadOnly(
      projectRef,
      `SELECT event_object_table AS table_name, trigger_name, action_timing, event_manipulation, action_statement
       FROM information_schema.triggers
       WHERE trigger_schema = 'public'
       ORDER BY 1, 2;`
    ),
    rlsPolicies: queryReadOnly(
      projectRef,
      `SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
       FROM pg_policies
       WHERE schemaname = 'public'
       ORDER BY 2, 3;`
    ),
  };
  entries['db_schema/schema_completo_producao.json'] = Buffer.from(
    JSON.stringify(schemaMetadata, null, 2),
    'utf8'
  );

  // 3. Exportar dados de todas as tabelas public + auth + storage
  const targetTables = [
    ...publicTables.map((t) => ({ schema: 'public', table: t.table_name })),
    { schema: 'auth', table: 'users' },
    { schema: 'auth', table: 'identities' },
    { schema: 'storage', table: 'buckets' },
    { schema: 'storage', table: 'objects' },
  ];

  for (const { schema, table } of targetTables) {
    const rows = queryReadOnly(
      projectRef,
      `SELECT COALESCE(json_agg(t), '[]'::json) AS payload FROM ${quoteIdent(schema)}.${quoteIdent(table)} t;`
    );
    const payload = rows[0] && Array.isArray(rows[0].payload) ? rows[0].payload : [];
    const keyName = `${schema}.${table}`;
    contagens[keyName] = payload.length;
    entries[`db_data/${schema}__${table}.json`] = Buffer.from(JSON.stringify(payload), 'utf8');
  }

  // 4. Exportar somatório financeiro e hashes SHA-256 dos contratos assinados (para validação de restauração)
  const finRows = queryReadOnly(
    projectRef,
    `SELECT
       COUNT(*)::int AS total_transacoes,
       COALESCE(SUM(CASE WHEN tipo = 'receita' THEN ROUND(valor * 100)::bigint ELSE 0 END), 0)::bigint AS soma_receitas_centavos,
       COALESCE(SUM(CASE WHEN tipo = 'despesa' THEN ROUND(valor * 100)::bigint ELSE 0 END), 0)::bigint AS soma_despesas_centavos
     FROM public.transacoes;`
  );
  const contratosAssinadosRaw = queryReadOnly(
    projectRef,
    `SELECT
       id,
       identificador,
       assinado_em,
       conteudo,
       itens
     FROM public.documentos_clinicos
     WHERE tipo = 'contrato'
       AND (assinado_em IS NOT NULL OR lower(COALESCE(itens->>'status', '')) IN ('assinado', 'formalizado'))
     ORDER BY id;`
  );
  const contratosAssinados = contratosAssinadosRaw.map((r) => ({
    id: r.id,
    identificador: r.identificador || (r.itens && r.itens.contratoId) || null,
    assinado_em: r.assinado_em || null,
    status: (r.itens && r.itens.status) || null,
    sha256: sha256Buffer(
      Buffer.from(`${r.conteudo || ''}|${JSON.stringify(r.itens || {})}|${r.assinado_em || ''}`, 'utf8')
    ),
  }));

  // 5. Baixar todos os arquivos do Storage
  const storageObjects = queryReadOnly(
    projectRef,
    `SELECT bucket_id, name FROM storage.objects ORDER BY bucket_id, name;`
  );
  const storageManifest = [];
  let storageTotalBytes = 0;

  if (storageObjects.length > 0) {
    const serviceKey = getServiceRoleKeyInMemory(projectRef);
    for (const obj of storageObjects) {
      const buf = await downloadStorageObject(projectRef, serviceKey, obj.bucket_id, obj.name);
      const relPath = `storage/${obj.bucket_id}/${obj.name}`;
      entries[relPath] = buf;
      storageTotalBytes += buf.length;
      storageManifest.push({
        bucket: obj.bucket_id,
        pathHash: sha256Buffer(Buffer.from(obj.name, 'utf8')),
        bytes: buf.length,
        sha256: sha256Buffer(buf),
      });
    }
  }

  // 6. Manifesto interno de integridade
  const finishedAt = new Date();
  const manifest = {
    createdAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    projectRef,
    contagens,
    financeiroBaseline: finRows[0] || {},
    contratosAssinadosCount: contratosAssinados.length,
    contratosAssinadosHashes: contratosAssinados,
    storageTotalArquivos: storageManifest.length,
    storageTotalBytes,
    storageManifest,
  };
  entries['manifest_integridade.json'] = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');

  // 7. Criptografar pacote com AES-256-GCM e gravar fora do Git
  const stamp = formatTimestamp(startedAt);
  const baseName = `backup_producao_${stamp}`;
  const encPath = path.join(backupRoot, `${baseName}.enc`);
  const shaPath = path.join(backupRoot, `${baseName}.sha256`);

  const encryptedBuf = encryptBundle(entries, passphrase);
  const encSha256 = sha256Buffer(encryptedBuf);

  fs.writeFileSync(encPath, encryptedBuf);

  // Manifesto público externo (ZERO PII — somente metadados técnicos e checksum)
  const shaSummary = {
    file: `${baseName}.enc`,
    sha256: encSha256,
    algorithm: 'AES-256-GCM + scrypt(N=16384,r=8,p=1) + gzip',
    encryptedBytes: encryptedBuf.length,
    createdAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    projectRef,
    totalTables: Object.keys(contagens).length,
    contratosAssinadosCount: contratosAssinados.length,
    storageTotalArquivos: storageManifest.length,
    storageTotalBytes,
  };
  fs.writeFileSync(shaPath, JSON.stringify(shaSummary, null, 2), 'utf8');

  // 8. Cópia externa secundária (regra 3-2-1)
  let externalCopied = false;
  if (externalCopyDir) {
    fs.mkdirSync(externalCopyDir, { recursive: true });
    const extEnc = path.join(externalCopyDir, `${baseName}.enc`);
    const extSha = path.join(externalCopyDir, `${baseName}.sha256`);
    fs.copyFileSync(encPath, extEnc);
    fs.copyFileSync(shaPath, extSha);
    if (sha256File(extEnc) !== encSha256) {
      throw new Error('Falha na verificacao SHA-256 da copia externa do backup.');
    }
    externalCopied = true;
  }

  // 9. Rotação de retenção local
  const pruned = pruneOldBackups(backupRoot, retentionDaily);

  console.log('[BACKUP] Concluido com sucesso!');
  console.log(
    JSON.stringify(
      {
        arquivoCriptografado: encPath,
        sha256: encSha256,
        tamanhoCriptografadoMB: Number((encryptedBuf.length / (1024 * 1024)).toFixed(2)),
        tabelasExportadas: Object.keys(contagens).length,
        contratosAssinadosProtegidos: contratosAssinados.length,
        arquivosStorageExportados: storageManifest.length,
        copiaExternaConfirmada: externalCopied,
        backupsAntigosRemovidos: pruned,
      },
      null,
      2
    )
  );
}

function runDecrypt(encFilePath, outDir) {
  const resolvedEnc = path.resolve(encFilePath);
  const resolvedOut = path.resolve(outDir);
  const passphrase = process.env.BACKUP_PASSPHRASE || '';

  ensureOutsideRepo(resolvedOut, 'diretorio de restauracao (--out)');
  if (!fs.existsSync(resolvedEnc)) {
    throw new Error(`Arquivo criptografado nao encontrado: ${resolvedEnc}`);
  }

  // Verifica checksum .sha256 irmão, se existir
  const siblingSha = resolvedEnc.replace(/\.enc$/, '.sha256');
  const encBuf = fs.readFileSync(resolvedEnc);
  const actualSha = sha256Buffer(encBuf);
  if (fs.existsSync(siblingSha)) {
    const meta = JSON.parse(fs.readFileSync(siblingSha, 'utf8'));
    if (meta.sha256 && meta.sha256 !== actualSha) {
      throw new Error('Divergencia SHA-256 entre o arquivo .enc e o manifesto .sha256.');
    }
  }

  const { entries } = decryptBundle(encBuf, passphrase);
  fs.mkdirSync(resolvedOut, { recursive: true });

  let extractedCount = 0;
  for (const [relPath, buf] of Object.entries(entries)) {
    const dest = path.join(resolvedOut, ...relPath.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
    extractedCount += 1;
  }

  console.log(
    JSON.stringify(
      {
        status: 'DESCRIPTOGRAFADO_E_VALIDADO',
        arquivoOrigem: resolvedEnc,
        sha256Validado: actualSha,
        diretorioDestino: resolvedOut,
        arquivosExtraidos: extractedCount,
      },
      null,
      2
    )
  );
}

function runSelfTest() {
  const testPass = 'TesteCriptograficoClinicaRoseV3#2026';
  const wrongPass = 'SenhaIncorretaParaValidarBloqueio#99';

  const syntheticPdf = Buffer.from('%PDF-1.4\n%Ficticio SelfTest\n%%EOF\n', 'utf8');
  const syntheticEntries = {
    'manifest_integridade.json': Buffer.from(
      JSON.stringify({ mode: 'self-test', contratosAssinadosCount: 23, ok: true }),
      'utf8'
    ),
    'db_data/public__orcamentos.json': Buffer.from(
      JSON.stringify([{ id: 'fict-001', valor_total: 5000, status: 'aprovado' }]),
      'utf8'
    ),
    'storage/documentos-pacientes/ficticio/contrato.pdf': syntheticPdf,
  };

  // 1. Criptografia AES-256-GCM
  const encrypted = encryptBundle(syntheticEntries, testPass);

  // 2. Bloqueio de senha incorreta
  let wrongPassRejected = false;
  try {
    decryptBundle(encrypted, wrongPass);
  } catch {
    wrongPassRejected = true;
  }
  if (!wrongPassRejected) {
    throw new Error('Self-test falhou: senha incorreta nao foi rejeitada.');
  }

  // 3. Detecção de adulteração (flip de 1 bit no ciphertext)
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 0x01;
  let tamperRejected = false;
  try {
    decryptBundle(tampered, testPass);
  } catch {
    tamperRejected = true;
  }
  if (!tamperRejected) {
    throw new Error('Self-test falhou: adulteracao de ciphertext nao foi detectada.');
  }

  // 4. Descriptografia e verificação de extração em diretório temporário fora do Git
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clinica-rose-bktest-'));
  const tmpEnc = path.join(tmpRoot, 'teste.enc');
  const tmpSha = path.join(tmpRoot, 'teste.sha256');
  const tmpOut = path.join(tmpRoot, 'restaurado');

  try {
    fs.writeFileSync(tmpEnc, encrypted);
    fs.writeFileSync(tmpSha, JSON.stringify({ sha256: sha256Buffer(encrypted) }), 'utf8');

    const prevPass = process.env.BACKUP_PASSPHRASE;
    process.env.BACKUP_PASSPHRASE = testPass;
    try {
      runDecrypt(tmpEnc, tmpOut);
    } finally {
      if (prevPass === undefined) delete process.env.BACKUP_PASSPHRASE;
      else process.env.BACKUP_PASSPHRASE = prevPass;
    }

    const restoredPdf = fs.readFileSync(
      path.join(tmpOut, 'storage', 'documentos-pacientes', 'ficticio', 'contrato.pdf')
    );
    if (!restoredPdf.equals(syntheticPdf)) {
      throw new Error('Self-test falhou: PDF restaurado difere do original.');
    }

    // 5. Garantir bloqueio de gravação dentro do repositório Git
    let insideRepoBlocked = false;
    try {
      ensureOutsideRepo(path.join(REPO_ROOT, 'backups-teste'), 'teste');
    } catch {
      insideRepoBlocked = true;
    }
    if (!insideRepoBlocked) {
      throw new Error('Self-test falhou: bloqueio contra gravacao no repositorio Git nao disparou.');
    }

    console.log(
      JSON.stringify(
        {
          selfTest: 'APROVADO',
          aes256GcmRoundTrip: true,
          wrongPassphraseRejected: wrongPassRejected,
          tamperDetectionVerified: tamperRejected,
          binaryStorageIntegrityVerified: true,
          gitRepoGuardVerified: insideRepoBlocked,
        },
        null,
        2
      )
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const args = { mode: 'backup', decryptFile: null, outDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--self-test') {
      args.mode = 'self-test';
    } else if (a === '--decrypt') {
      args.mode = 'decrypt';
      args.decryptFile = argv[++i];
    } else if (a === '--out') {
      args.outDir = argv[++i];
    }
  }
  return args;
}

(async () => {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.mode === 'self-test') {
      runSelfTest();
    } else if (parsed.mode === 'decrypt') {
      if (!parsed.decryptFile || !parsed.outDir) {
        throw new Error('Uso: --decrypt "<arquivo.enc>" --out "<diretorio_isolado>"');
      }
      runDecrypt(parsed.decryptFile, parsed.outDir);
    } else {
      await runProductionBackup();
    }
  } catch (err) {
    console.error(`[BACKUP ERRO] ${err.message}`);
    process.exit(1);
  }
})();
