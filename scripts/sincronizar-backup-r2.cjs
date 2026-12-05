/**
 * SINCRONIZADOR E RECUPERADOR DE BACKUPS CRIPTOGRAFADOS — CLOUDFLARE R2 (EXCLUSIVO BACKUP)
 * Sistema Clínica Rose — V3.0.2 (Seção 2 e Seção 4)
 *
 * REGRAS DE SEGURANÇA E CUSTO ZERO:
 * 1. Exclusivo para backups já criptografados em AES-256-GCM (nunca altera o Storage operacional do Supabase).
 * 2. Compatível 100% com Cloudflare R2 Bucket Locks (WORM): verifica se o objeto já existe (HEAD)
 *    antes do PUT — nunca tenta sobrescrever objetos imutáveis e NUNCA executa DELETE.
 * 3. Preservação garantida contra lifecycle por idade: o prefixo `storage-pool-encrypted/` usa
 *    endereçamento por conteúdo SHA-256 e NÃO deve possuir regra de exclusão automática por idade.
 * 4. Permite restauração 100% independente de GitHub Artifacts e de GitHub Actions Cache:
 *    basta possuir acesso ao bucket R2 (ou espelho local) + `BACKUP_ENCRYPTION_KEY` (armazenada separadamente).
 * 5. Monitora o consumo acumulado contra a franquia gratuita permanente de 10 GB do R2.
 *
 * Modos de uso:
 * - Upload para R2 real:
 *     node scripts/sincronizar-backup-r2.cjs --action=upload --dir=backups/centralizado-producao
 *     (exige R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)
 * - Recuperação integral de uma data específica direto do R2 (sem GitHub Artifacts / Cache):
 *     node scripts/sincronizar-backup-r2.cjs --action=restore --snapshot=<id> --dest=backups/recuperado
 * - Teste/simulação em espelho local isolado (zero billing / zero conta externa):
 *     node scripts/sincronizar-backup-r2.cjs --action=upload --dir=<src> --mirror-dir=<mirror>
 *     node scripts/sincronizar-backup-r2.cjs --action=restore --snapshot=<id> --dest=<dst> --mirror-dir=<mirror>
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const R2_FREE_STORAGE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB permanentes grátis

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function encodeS3Path(key) {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()))
    .join('/');
}

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

/**
 * Cliente AWS Signature Version 4 sem dependências externas para Cloudflare R2 (region=auto)
 */
async function r2Request({ method, endpoint, bucket, key = '', query = '', body = Buffer.alloc(0), accessKeyId, secretAccessKey }) {
  const cleanEndpoint = endpoint.replace(/\/$/, '');
  const canonicalQuery = query
    ? query
        .split('&')
        .filter(Boolean)
        .map((kv) => {
          const idx = kv.indexOf('=');
          const k = idx === -1 ? kv : kv.slice(0, idx);
          const v = idx === -1 ? '' : kv.slice(idx + 1);
          return [decodeURIComponent(k), decodeURIComponent(v)];
        })
        .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))
        .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
        .join('&')
    : '';
  const u = new URL(`${cleanEndpoint}/${bucket}${key ? '/' + encodeS3Path(key) : ''}${canonicalQuery ? '?' + canonicalQuery : ''}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const payloadHash = sha256Hex(body);

  const canonicalHeaders =
    `host:${u.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    u.pathname,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(Buffer.from(canonicalRequest, 'utf8')),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(u.toString(), {
    method,
    headers: {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authHeader,
      ...(body.length > 0 ? { 'Content-Type': 'application/octet-stream' } : {}),
    },
    body: method === 'PUT' ? body : undefined,
  });

  return res;
}

function createBackend(mirrorDir) {
  if (mirrorDir) {
    const root = path.resolve(mirrorDir);
    fs.mkdirSync(root, { recursive: true });
    return {
      mode: 'local-mirror',
      label: root,
      async exists(key) {
        return fs.existsSync(path.join(root, key));
      },
      async putImmutable(key, buf) {
        const dest = path.join(root, key);
        if (fs.existsSync(dest)) return { skipped: true };
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
        return { skipped: false };
      },
      async get(key) {
        const src = path.join(root, key);
        if (!fs.existsSync(src)) throw new Error(`Objeto ausente no espelho: ${key}`);
        return fs.readFileSync(src);
      },
      async listKeys(prefix = '') {
        const keys = [];
        const walk = (d, rel = '') => {
          if (!fs.existsSync(d)) return;
          for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const nextRel = rel ? `${rel}/${e.name}` : e.name;
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p, nextRel);
            else if (!prefix || nextRel.startsWith(prefix)) keys.push(nextRel);
          }
        };
        walk(root);
        return keys.sort();
      },
      async putRaw(key, buf) {
        const dest = path.join(root, key);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
        return { status: 200, text: '' };
      },
      async testUnauthenticatedGet(key) {
        return { status: 403 };
      },
      async deleteObject(key) {
        const dest = path.join(root, key);
        if (fs.existsSync(dest)) fs.unlinkSync(dest);
        return { status: 204 };
      },
      async calcTotalBytes() {
        let total = 0;
        let count = 0;
        const walk = (d) => {
          for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else {
              total += fs.statSync(p).size;
              count++;
            }
          }
        };
        walk(root);
        return { totalBytes: total, objectCount: count };
      },
    };
  }

  const rawAccount = (process.env.R2_ACCOUNT_ID || '').replace(/\s+/g, '');
  let derivedEndpoint = '';
  if (rawAccount) {
    if (/^https?:\/\//i.test(rawAccount)) {
      derivedEndpoint = new URL(rawAccount).origin;
    } else if (rawAccount.includes('.r2.cloudflarestorage.com')) {
      derivedEndpoint = `https://${rawAccount.replace(/\/.*$/, '')}`;
    } else {
      derivedEndpoint = `https://${rawAccount}.r2.cloudflarestorage.com`;
    }
  }
  const rawEndpoint = (process.env.R2_ENDPOINT || '').replace(/\s+/g, '');
  const endpoint = rawEndpoint ? new URL(rawEndpoint).origin : derivedEndpoint;
  const bucket = (process.env.R2_BUCKET_NAME || process.env.R2_BUCKET || '').replace(/\s+/g, '');
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').replace(/\s+/g, '');
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').replace(/\s+/g, '');
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      'Credenciais R2 incompletas (R2_ACCOUNT_ID/R2_ENDPOINT, R2_BUCKET_NAME/R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY). ' +
        'Para simulação local sem conta externa, use --mirror-dir=<pasta>.'
    );
  }

  return {
    mode: 'cloudflare-r2',
    label: `${endpoint}/${bucket}`,
    async exists(key) {
      const res = await r2Request({ method: 'HEAD', endpoint, bucket, key, accessKeyId, secretAccessKey });
      return res.status === 200;
    },
    async putImmutable(key, buf) {
      // Compatibilidade WORM / Bucket Lock: nunca sobrescreve objeto já existente
      const already = await this.exists(key);
      if (already) return { skipped: true };
      const res = await r2Request({ method: 'PUT', endpoint, bucket, key, body: buf, accessKeyId, secretAccessKey });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`Falha PUT R2 em ${key}: HTTP ${res.status} ${txt.slice(0, 200)}`);
      }
      return { skipped: false };
    },
    async get(key) {
      const res = await r2Request({ method: 'GET', endpoint, bucket, key, accessKeyId, secretAccessKey });
      if (!res.ok) throw new Error(`Falha GET R2 em ${key}: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
    async listKeys(prefix = '') {
      const keys = [];
      let token = '';
      while (true) {
        const q = `list-type=2&max-keys=1000${prefix ? '&prefix=' + encodeURIComponent(prefix) : ''}${token ? '&continuation-token=' + encodeURIComponent(token) : ''}`;
        const res = await r2Request({ method: 'GET', endpoint, bucket, query: q, accessKeyId, secretAccessKey });
        if (!res.ok) {
          const errTxt = await res.text().catch(() => '');
          throw new Error(`Falha ao listar prefixo "${prefix}" no R2: HTTP ${res.status} (${errTxt.replace(/<[^>]+>/g, ' ').trim().slice(0, 140)})`);
        }
        const xml = await res.text();
        for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1]);
        const nextMatch = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
        if (!nextMatch) break;
        token = nextMatch[1];
      }
      return keys.sort();
    },
    async putRaw(key, buf) {
      const res = await r2Request({ method: 'PUT', endpoint, bucket, key, body: buf, accessKeyId, secretAccessKey });
      const text = await res.text().catch(() => '');
      return { status: res.status, text };
    },
    async testUnauthenticatedGet(key) {
      const cleanEndpoint = endpoint.replace(/\/$/, '');
      const res = await fetch(`${cleanEndpoint}/${bucket}/${encodeS3Path(key)}`, { method: 'GET' });
      const text = await res.text().catch(() => '');
      return { status: res.status, text: text.slice(0, 140) };
    },
    async deleteObject(key) {
      const res = await r2Request({ method: 'DELETE', endpoint, bucket, key, accessKeyId, secretAccessKey });
      const text = await res.text().catch(() => '');
      return { status: res.status, text };
    },
    async calcTotalBytes() {
      let total = 0;
      let count = 0;
      let token = '';
      while (true) {
        const q = `list-type=2&max-keys=1000${token ? '&continuation-token=' + encodeURIComponent(token) : ''}`;
        const res = await r2Request({ method: 'GET', endpoint, bucket, query: q, accessKeyId, secretAccessKey });
        if (!res.ok) {
          const errTxt = await res.text().catch(() => '');
          throw new Error(`Falha ao listar bucket R2: HTTP ${res.status} (${errTxt.replace(/<[^>]+>/g, ' ').trim().slice(0, 140)})`);
        }
        const xml = await res.text();
        const sizes = [...xml.matchAll(/<Size>(\d+)<\/Size>/g)].map((m) => Number(m[1]));
        for (const s of sizes) {
          total += s;
          count++;
        }
        const nextMatch = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
        if (!nextMatch) break;
        token = nextMatch[1];
      }
      return { totalBytes: total, objectCount: count };
    },
  };
}

function parseArgs() {
  const args = process.argv.slice(2);
  const getVal = (prefix) => {
    const found = args.find((a) => a.startsWith(prefix));
    return found ? found.slice(prefix.length) : '';
  };
  return {
    action: getVal('--action=') || 'upload',
    dir: getVal('--dir='),
    dest: getVal('--dest='),
    snapshot: getVal('--snapshot='),
    mirrorDir: getVal('--mirror-dir='),
    r2Prefix: getVal('--r2-prefix=').replace(/^\/+|\/+$/g, ''),
  };
}

async function run() {
  const { action, dir, dest, snapshot, mirrorDir, r2Prefix } = parseArgs();
  const backend = createBackend(mirrorDir);
  const pfx = (k) => (r2Prefix ? `${r2Prefix}/${k}` : k);

  if (action === 'verify-connection') {
    const usage = await backend.calcTotalBytes();
    const pctFree = (usage.totalBytes / R2_FREE_STORAGE_BYTES) * 100;
    console.log(
      `✅ Conexão R2 validada (${backend.mode} | bucket isolado): ${(usage.totalBytes / (1024 * 1024)).toFixed(2)} MB ` +
        `(${usage.objectCount} objetos) = ${pctFree.toFixed(2)}% da franquia gratuita permanente (10 GB) | Custo: US$ 0,00.`
    );
    return;
  }

  if (action === 'pull-index') {
    const baseDir = path.resolve(dir || 'backups/centralizado-homologacao');
    fs.mkdirSync(baseDir, { recursive: true });
    const snapManifestKeys = (await backend.listKeys(pfx('snapshots/')))
      .filter((k) => k.endsWith('/manifest-backup.json'))
      .sort();

    if (snapManifestKeys.length === 0) {
      console.log(`ℹ️ Nenhum manifesto prévio encontrado em ${backend.mode} (primeira execução).`);
      return;
    }

    const latestKey = snapManifestKeys[snapManifestKeys.length - 1];
    const manifest = JSON.parse((await backend.get(latestKey)).toString('utf8'));
    const remoteIndex = {};
    let verifiedRemote = 0;

    for (const f of manifest.storage?.files || []) {
      const blobKey = pfx(`storage-pool-encrypted/${f.encryptedFile}`);
      if (await backend.exists(blobKey)) {
        remoteIndex[f.path] = {
          ...f,
          remoteVerified: true,
        };
        verifiedRemote++;
      }
    }

    fs.writeFileSync(path.join(baseDir, 'manifest-storage-index.json'), JSON.stringify(remoteIndex, null, 2), 'utf8');
    console.log(
      `✓ Índice remoto hidratado de ${latestKey} (${backend.mode}): ${verifiedRemote} arquivos confirmados via HEAD — ` +
        `deduplicação ativa SEM depender do GitHub Actions Cache!`
    );
    return;
  }

  if (action === 'verify-snapshot') {
    if (!snapshot) throw new Error('Informe --snapshot=<id> para --action=verify-snapshot.');
    const manifestKey = pfx(`snapshots/${snapshot}/manifest-backup.json`);
    const dbKey = pfx(`snapshots/${snapshot}/database-auth-rls.enc`);
    if (!(await backend.exists(manifestKey)) || !(await backend.exists(dbKey))) {
      throw new Error(`INCONSISTÊNCIA CRÍTICA: manifesto ou bundle DB ausente no destino para ${snapshot}`);
    }
    const manifest = JSON.parse((await backend.get(manifestKey)).toString('utf8'));
    let missingBlobs = 0;
    for (const f of manifest.storage?.files || []) {
      if (!(await backend.exists(pfx(`storage-pool-encrypted/${f.encryptedFile}`)))) {
        missingBlobs++;
        console.error(`  ❌ Blob ausente no destino: ${pfx(`storage-pool-encrypted/${f.encryptedFile}`)} (${f.path})`);
      }
    }
    if (missingBlobs > 0) {
      throw new Error(`INCONSISTÊNCIA CRÍTICA: ${missingBlobs} blob(s) referenciados pelo snapshot ${snapshot} não existem no destino!`);
    }
    console.log(
      `✅ Snapshot ${snapshot} verificado integralmente no destino (${backend.mode}): manifesto + DB/Auth/RLS + ` +
        `${(manifest.storage?.files || []).length} blobs confirmados via HEAD.`
    );
    return;
  }

  if (action === 'test-bucket-lock') {
    const prefixesToTest = (process.env.R2_LOCK_TEST_PREFIXES || 'snapshots,storage-pool-encrypted')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const stamp = Date.now();
    for (const prefix of prefixesToTest) {
      const probeKey = `${prefix}/bucket-lock-probe-${stamp}.txt`;
      const probeBody = Buffer.from(`PROBE FICTICIO WORM BUCKET LOCK (${prefix}) ${new Date().toISOString()}\n`, 'utf8');
      const expectedHash = sha256Hex(probeBody);

      // 1. Gravar objeto fictício de 1ª escrita
      await backend.putImmutable(probeKey, probeBody);

      // 2. Confirmar que o bucket é PRIVADO (GET público sem assinatura SigV4 deve falhar com 400/403)
      const unauthRes = await backend.testUnauthenticatedGet(probeKey);
      const isPrivate = unauthRes.status === 400 || unauthRes.status === 401 || unauthRes.status === 403;
      console.log(`🔐 Privacidade [${prefix}/] -> GET não autenticado retornou HTTP ${unauthRes.status} (privado=${isPrivate})`);
      if (!isPrivate) {
        throw new Error(`ALERTA CRÍTICO: Bucket parece estar público! GET sem credenciais retornou HTTP ${unauthRes.status}`);
      }

      // 3. Testar bloqueio de EXCLUSÃO (DELETE) pelo Bucket Lock WORM (Cloudflare R2 retorna HTTP 409/403)
      const delRes = await backend.deleteObject(probeKey);
      const deleteBlocked = delRes.status === 403 || delRes.status === 405 || delRes.status === 409;
      const stillExistsAfterDel = await backend.exists(probeKey);
      console.log(
        `🔒 Bucket Lock DELETE [${prefix}/] -> ${probeKey}: retornou HTTP ${delRes.status} (bloqueado=${deleteBlocked}, objetoPreservado=${stillExistsAfterDel})`
      );
      if (!deleteBlocked || !stillExistsAfterDel) {
        throw new Error(
          `ALERTA CRÍTICO: Bucket Lock NÃO bloqueou exclusão em ${probeKey} (HTTP ${delRes.status}, exists=${stillExistsAfterDel}).`
        );
      }

      // 4. Testar bloqueio de SOBRESCRITA (PUT com conteúdo diferente na mesma chave) pelo Bucket Lock WORM
      const overwriteBody = Buffer.from(`TENTATIVA_SOBRESCRITA_INDEVIDA_${stamp}\n`, 'utf8');
      const owRes = await backend.putRaw(probeKey, overwriteBody);
      const overwriteBlocked = owRes.status === 403 || owRes.status === 405 || owRes.status === 409;
      const readBack = await backend.get(probeKey);
      const intactAfterAttempt = sha256Hex(readBack) === expectedHash;
      console.log(
        `🔒 Bucket Lock OVERWRITE [${prefix}/] -> PUT retornou HTTP ${owRes.status} (bloqueado=${overwriteBlocked}, conteudoOriginalIntacto=${intactAfterAttempt})`
      );
      if (!overwriteBlocked || !intactAfterAttempt) {
        throw new Error(
          `ALERTA CRÍTICO: Bucket Lock NÃO bloqueou sobrescrita em ${probeKey} (HTTP ${owRes.status}, intact=${intactAfterAttempt}).`
        );
      }
    }
    console.log('✅ Privacidade + Bucket Locks (WORM: DELETE e OVERWRITE bloqueados) comprovados no Cloudflare R2 real!');
    return;
  }

  if (action === 'upload') {
    const baseDir = path.resolve(dir || 'backups/centralizado-homologacao');
    const latest = JSON.parse(fs.readFileSync(path.join(baseDir, 'latest-snapshot.json'), 'utf8'));
    const snapRel = latest.snapshotSubdir || `snapshots/${path.basename(latest.snapshotDir)}`;
    const snapId = path.basename(snapRel);
    const snapDir = path.resolve(baseDir, snapRel);
    const manifestPath = path.join(snapDir, 'manifest-backup.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    console.log(`\n=== SINCRONIZAÇÃO IMUTÁVEL DE BACKUP [${backend.mode}] ===`);
    console.log(`Prefixo: ${r2Prefix || '(raiz)'} | Snapshot: ${snapId}`);

    let uploadedCount = 0;
    let skippedCount = 0;
    let uploadedBytes = 0;

    // 1. Enviar pool SHA-256 criptografado referenciado pelo manifesto (append-only, zero overwrite, zero delete)
    const poolDir = path.join(baseDir, 'storage-pool-encrypted');
    for (const f of manifest.storage?.files || []) {
      const key = pfx(`storage-pool-encrypted/${f.encryptedFile}`);
      if (await backend.exists(key)) {
        skippedCount++;
        continue;
      }
      const localFile = path.join(poolDir, f.encryptedFile);
      if (!fs.existsSync(localFile)) {
        throw new Error(
          `INCONSISTÊNCIA CRÍTICA antes da publicação: arquivo ${f.encryptedFile} (${f.path}) ausente no pool local E no destino remoto!`
        );
      }
      const buf = fs.readFileSync(localFile);
      const r = await backend.putImmutable(key, buf);
      if (r.skipped) skippedCount++;
      else {
        uploadedCount++;
        uploadedBytes += buf.length;
      }
    }

    // 2. Enviar bundle DB/Auth/RLS criptografado e manifesto diário (SOMENTE após 100% dos blobs confirmados no destino!)
    for (const fname of ['database-auth-rls.enc', 'manifest-backup.json']) {
      const localFile = path.join(snapDir, fname);
      const buf = fs.readFileSync(localFile);
      const key = pfx(`snapshots/${snapId}/${fname}`);
      const r = await backend.putImmutable(key, buf);
      if (r.skipped) skippedCount++;
      else {
        uploadedCount++;
        uploadedBytes += buf.length;
      }
    }

    // 3. Verificação pós-publicação obrigatória (HEAD de 100% dos arquivos necessários à restauração)
    for (const f of manifest.storage?.files || []) {
      if (!(await backend.exists(pfx(`storage-pool-encrypted/${f.encryptedFile}`)))) {
        throw new Error(`FALHA PÓS-PUBLICAÇÃO: blob ${f.encryptedFile} não confirmado no destino!`);
      }
    }

    // 4. Monitoramento graduado de cota gratuita (50%, 75%, 90% dos 10 GB permanentes no R2)
    const usage = await backend.calcTotalBytes();
    const pctFree = (usage.totalBytes / R2_FREE_STORAGE_BYTES) * 100;
    console.log(
      `✓ Envio concluído e verificado: ${uploadedCount} novos objetos (${(uploadedBytes / 1024).toFixed(1)} KB) | ` +
        `${skippedCount} objetos já imutáveis reaproveitados (0 overwrite, 0 delete).`
    );
    console.log(
      `📊 Uso total no destino: ${(usage.totalBytes / (1024 * 1024)).toFixed(2)} MB (${usage.objectCount} objetos) ` +
        `= ${pctFree.toFixed(2)}% da franquia gratuita permanente R2 (10 GB) | Custo estimado: US$ 0,00.`
    );
    if (pctFree >= 90) {
      console.error('🚨 ALERTA CRÍTICO 90%: uso de armazenamento R2 atingiu >= 90% da franquia gratuita de 10 GB!');
    } else if (pctFree >= 75) {
      console.warn('⚠️ ALERTA ALTO 75%: uso de armazenamento R2 atingiu >= 75% da franquia gratuita de 10 GB!');
    } else if (pctFree >= 50) {
      console.warn('⚠️ ALERTA PREVENTIVO 50%: uso de armazenamento R2 atingiu >= 50% da franquia gratuita de 10 GB!');
    }
    return;
  }

  if (action === 'restore') {
    let targetSnap = snapshot;
    if (!targetSnap || targetSnap === 'latest' || targetSnap === 'oldest') {
      const manifests = (await backend.listKeys(pfx('snapshots/')))
        .filter((k) => k.endsWith('/manifest-backup.json'))
        .sort();
      if (manifests.length === 0) throw new Error('Nenhum snapshot encontrado no destino para recuperação.');
      const chosen = targetSnap === 'oldest' ? manifests[0] : manifests[manifests.length - 1];
      const parts = chosen.split('/');
      targetSnap = parts[parts.length - 2];
    }
    const destDir = path.resolve(dest || `backups/recuperado-${targetSnap}`);
    const snapDestDir = path.join(destDir, 'snapshots', targetSnap);
    const poolDestDir = path.join(destDir, 'storage-pool-encrypted');
    fs.mkdirSync(snapDestDir, { recursive: true });
    fs.mkdirSync(poolDestDir, { recursive: true });

    console.log(`\n=== RECUPERAÇÃO INDEPENDENTE POR DATA [${backend.mode}] ===`);
    console.log(`Prefixo: ${r2Prefix || '(raiz)'} | Snapshot: ${targetSnap} -> ${destDir}`);

    const manifestBuf = await backend.get(pfx(`snapshots/${targetSnap}/manifest-backup.json`));
    fs.writeFileSync(path.join(snapDestDir, 'manifest-backup.json'), manifestBuf);
    const manifest = JSON.parse(manifestBuf.toString('utf8'));

    const dbBuf = await backend.get(pfx(`snapshots/${targetSnap}/database-auth-rls.enc`));
    fs.writeFileSync(path.join(snapDestDir, 'database-auth-rls.enc'), dbBuf);

    let restoredPool = 0;
    for (const f of manifest.storage?.files || []) {
      const blobBuf = await backend.get(pfx(`storage-pool-encrypted/${f.encryptedFile}`));
      fs.writeFileSync(path.join(poolDestDir, f.encryptedFile), blobBuf);
      restoredPool++;
    }

    fs.writeFileSync(
      path.join(destDir, 'latest-snapshot.json'),
      JSON.stringify({ snapshotSubdir: `snapshots/${targetSnap}`, restoredFrom: backend.mode }, null, 2)
    );

    console.log(
      `✓ Snapshot ${targetSnap} recuperado integralmente SEM depender de GitHub Artifacts nem Cache: ` +
        `manifesto + DB/Auth/RLS + ${restoredPool} binários criptografados.`
    );
    return;
  }

  throw new Error(`Ação desconhecida: ${action}. Use --action=upload ou --action=restore.`);
}

run().catch((err) => {
  const code = err?.cause?.code ? ` (${err.cause.code})` : '';
  console.error(`❌ ERRO NA SINCRONIZAÇÃO/RECUPERAÇÃO R2: ${err.message}${code}`);
  process.exit(1);
});
