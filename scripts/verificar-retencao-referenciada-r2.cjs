/**
 * AUDITORIA E GUARDA DE RETENÇÃO REFERENCIADA DE OBJETOS DEDUPLICADOS (R2 / ESPELHO)
 * Sistema Clínica Rose — V3.0.2 (Etapa C — Item 11)
 *
 * Garante que NENHUM arquivo deduplicado em `storage-pool-encrypted/` ainda referenciado
 * por qualquer manifesto de snapshot válido seja marcado ou elegível para exclusão,
 * independentemente da idade original do objeto.
 *
 * Modo estritamente SOMENTE LEITURA (nunca executa DELETE).
 */

const fs = require('fs');
const path = require('path');

function runReferenceRetentionAudit({ snapshots, poolBlobs, retentionDays = 35, nowMs = Date.now() }) {
  const cutoffMs = nowMs - retentionDays * 24 * 60 * 60 * 1000;
  const validSnapshots = [];
  const expiredSnapshots = [];
  const referencedByValid = new Set();

  for (const snap of snapshots) {
    const snapMs = new Date(snap.createdAt).getTime();
    if (snapMs >= cutoffMs) {
      validSnapshots.push(snap);
      for (const f of snap.files || []) {
        referencedByValid.add(f.encryptedFile);
      }
    } else {
      expiredSnapshots.push(snap);
    }
  }

  const protectedBlobs = [];
  const unreferencedOldBlobs = [];
  const lockedUnreferencedBlobs = [];
  const poolLockMs = 90 * 24 * 60 * 60 * 1000;

  for (const blob of poolBlobs) {
    if (referencedByValid.has(blob.name)) {
      protectedBlobs.push({ ...blob, reason: 'REFERENCED_BY_VALID_SNAPSHOT' });
    } else if (nowMs - new Date(blob.uploadedAt).getTime() < poolLockMs) {
      lockedUnreferencedBlobs.push({ ...blob, reason: 'PROTECTED_BY_90D_BUCKET_LOCK' });
    } else {
      unreferencedOldBlobs.push({ ...blob, reason: 'ELIGIBLE_FOR_AUDITED_MANUAL_GC' });
    }
  }

  return {
    validSnapshotsCount: validSnapshots.length,
    expiredSnapshotsCount: expiredSnapshots.length,
    protectedBlobsCount: protectedBlobs.length,
    lockedUnreferencedBlobsCount: lockedUnreferencedBlobs.length,
    eligibleForManualGcCount: unreferencedOldBlobs.length,
    protectedBlobs,
    lockedUnreferencedBlobs,
    unreferencedOldBlobs,
  };
}

function selfTest() {
  console.log('\n=== TESTE DE POLÍTICA DE RETENÇÃO REFERENCIADA (DEDUPLICAÇÃO SHA-256) ===');
  const now = new Date('2027-06-01T00:00:00Z').getTime();

  // Cenário crítico:
  // - blob-contrato-antigo.enc tem 180 dias de idade (mais velho que 35d e que 90d!), MAS continua referenciado pelo snapshot de hoje!
  // - blob-substituido-recente.enc não é mais referenciado, tem 40 dias -> ainda protegido pelo Bucket Lock de 90d!
  // - blob-orfao-150d.enc não é referenciado por nenhum snapshot válido nos últimos 35d e tem 150 dias -> elegível apenas para GC manual auditado!
  const result = runReferenceRetentionAudit({
    nowMs: now,
    retentionDays: 35,
    snapshots: [
      {
        id: '2027-05-31T06-00-00Z',
        createdAt: '2027-05-31T06:00:00Z',
        files: [{ encryptedFile: 'sha256-contrato-antigo-180d.enc' }],
      },
      {
        id: '2027-01-01T06-00-00Z',
        createdAt: '2027-01-01T06:00:00Z',
        files: [{ encryptedFile: 'sha256-orfao-150d.enc' }, { encryptedFile: 'sha256-contrato-antigo-180d.enc' }],
      },
    ],
    poolBlobs: [
      { name: 'sha256-contrato-antigo-180d.enc', uploadedAt: '2026-12-03T06:00:00Z' },
      { name: 'sha256-substituido-40d.enc', uploadedAt: '2027-04-22T06:00:00Z' },
      { name: 'sha256-orfao-150d.enc', uploadedAt: '2027-01-02T06:00:00Z' },
    ],
  });

  const oldContractProtected = result.protectedBlobs.some((b) => b.name === 'sha256-contrato-antigo-180d.enc');
  const oldContractMarkedForGc = result.unreferencedOldBlobs.some((b) => b.name === 'sha256-contrato-antigo-180d.enc');
  const recentSubLocked = result.lockedUnreferencedBlobs.some((b) => b.name === 'sha256-substituido-40d.enc');
  const orphan150dEligible = result.unreferencedOldBlobs.some((b) => b.name === 'sha256-orfao-150d.enc');

  if (!oldContractProtected || oldContractMarkedForGc || !recentSubLocked || !orphan150dEligible) {
    throw new Error('FALHA na política de retenção referenciada: ' + JSON.stringify(result));
  }

  console.log('✅ [1/3] Contrato de 180 dias ainda referenciado por snapshot válido = 100% PROTEGIDO (jamais excluído por idade)');
  console.log('✅ [2/3] Objeto substituído há 40 dias sem referência = PROTEGIDO pelo Bucket Lock de 90 dias');
  console.log('✅ [3/3] Objeto órfão há 150 dias sem referência em nenhum snapshot válido = sinalizado apenas para GC manual auditado (0 DELETE automático)');
  console.log('=== POLÍTICA DE RETENÇÃO REFERENCIADA: 3/3 APROVADOS ===\n');
}

if (require.main === module) {
  selfTest();
}

module.exports = { runReferenceRetentionAudit };
