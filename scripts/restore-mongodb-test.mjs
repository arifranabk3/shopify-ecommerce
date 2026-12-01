import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { decryptBuffer, verifyEncryptedGzipBackup, logBackupEvent } from './backup-mongodb.mjs';

const PROTECTED_PROD_DBS = new Set(['shopify-ecommerce', 'elvora_prod', 'production']);

export function assertSafeRestoreTarget(targetDbName) {
  const normalized = (targetDbName || '').trim().toLowerCase();
  if (!normalized || PROTECTED_PROD_DBS.has(normalized)) {
    throw new Error(
      `Refusing to restore into protected/empty database '${targetDbName}'. Use a dedicated test database (e.g. elvora_restore_test).`
    );
  }
}

export function runDockerTestRestore({ archivePath, targetMongoUri, sourceDbName = 'shopify-ecommerce', targetDbName, encryptionKey }) {
  assertSafeRestoreTarget(targetDbName);

  const resolvedArchive = path.resolve(archivePath);
  const verification = verifyEncryptedGzipBackup(resolvedArchive, encryptionKey);
  const encrypted = fs.readFileSync(resolvedArchive);
  const plaintextGzip = decryptBuffer(encrypted, encryptionKey);

  const dockerImage = process.env.MONGO_TOOLS_IMAGE || 'mongo:7';
  const restore = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '-i',
      '-e',
      'TARGET_MONGODB_URI',
      dockerImage,
      'sh',
      '-c',
      `mongorestore --uri="$TARGET_MONGODB_URI" --archive --gzip --nsFrom="${sourceDbName}.*" --nsTo="${targetDbName}.*"`
    ],
    {
      env: { ...process.env, TARGET_MONGODB_URI: targetMongoUri },
      input: plaintextGzip,
      maxBuffer: 512 * 1024 * 1024
    }
  );

  if (restore.error || restore.status !== 0) {
    throw new Error(`mongorestore failed with exit code ${restore.status}`);
  }

  logBackupEvent('INFO', 'Test database restore completed', {
    targetDbName,
    verifiedSha256: verification.sha256
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const archivePath = process.argv[2];
    const targetDbName = process.env.RESTORE_TARGET_DB || 'elvora_restore_test';
    const targetMongoUri = (process.env.RESTORE_TARGET_MONGODB_URI || '').trim();
    const encryptionKey = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();

    if (!archivePath || !targetMongoUri) {
      throw new Error('Usage: RESTORE_TARGET_MONGODB_URI=... BACKUP_ENCRYPTION_KEY=... node scripts/restore-mongodb-test.mjs <archive.gz.enc>');
    }

    runDockerTestRestore({ archivePath, targetMongoUri, targetDbName, encryptionKey });
  } catch (err) {
    logBackupEvent('ERROR', 'Test restore failed', { error: err?.message || 'Unknown error' });
    process.exit(1);
  }
}
