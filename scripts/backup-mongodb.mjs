import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;

export function logBackupEvent(level, message, details = {}) {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      service: 'elvora-mongodb-backup',
      level,
      message,
      ...details
    })
  );
}

export function validateEncryptionKey(hexKey) {
  if (!hexKey || !HEX_64_REGEX.test(hexKey)) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be a valid 64-character hex string (32 bytes).');
  }
  return Buffer.from(hexKey, 'hex');
}

/**
 * Encrypts a buffer using AES-256-GCM: [12-byte IV][16-byte AuthTag][Ciphertext]
 */
export function encryptBuffer(plaintext, hexKey) {
  const key = validateEncryptionKey(hexKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]);
}

/**
 * Decrypts an AES-256-GCM payload produced by encryptBuffer.
 */
export function decryptBuffer(payload, hexKey) {
  if (payload.length < 29) {
    throw new Error('Encrypted backup payload is truncated or invalid.');
  }
  const key = validateEncryptionKey(hexKey);
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * Verifies integrity of an encrypted gzip archive:
 * 1. SHA-256 matches companion .sha256 file (if provided)
 * 2. AES-256-GCM authentication & decryption succeeds
 * 3. Decrypted payload starts with valid gzip magic header (0x1f 0x8b)
 */
export function verifyEncryptedGzipBackup(encFilePath, hexKey, shaFilePath = `${encFilePath}.sha256`) {
  const payload = fs.readFileSync(encFilePath);
  const actualHash = crypto.createHash('sha256').update(payload).digest('hex');

  if (fs.existsSync(shaFilePath)) {
    const expectedHash = fs.readFileSync(shaFilePath, 'utf8').trim().split(/\s+/)[0];
    if (actualHash !== expectedHash) {
      throw new Error('Backup integrity check failed: SHA-256 mismatch.');
    }
  }

  const decrypted = decryptBuffer(payload, hexKey);
  if (decrypted.length < 2 || decrypted[0] !== GZIP_MAGIC_0 || decrypted[1] !== GZIP_MAGIC_1) {
    throw new Error('Backup integrity check failed: decrypted archive is not a valid gzip stream.');
  }

  return {
    verified: true,
    sha256: actualHash,
    encryptedBytes: payload.length,
    decryptedBytes: decrypted.length
  };
}

/**
 * Prunes older encrypted backups in a directory, keeping the newest `keepCount` archives.
 */
export function applyRetentionPolicy(dirPath, keepCount) {
  if (!fs.existsSync(dirPath)) return [];
  const archives = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.gz.enc'))
    .sort()
    .reverse();

  const toDelete = archives.slice(keepCount);
  for (const file of toDelete) {
    const fullPath = path.join(dirPath, file);
    fs.rmSync(fullPath, { force: true });
    fs.rmSync(`${fullPath}.sha256`, { force: true });
  }
  return toDelete;
}

export function runDockerMongoDumpBackup(options = {}) {
  const mongoUri = (options.mongodbUri || process.env.MONGODB_URI || '').trim();
  const hexKey = (options.encryptionKey || process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  const backupRoot = path.resolve(options.backupDir || process.env.BACKUP_DIR || 'backups');
  const dailyKeep = parseInt(process.env.BACKUP_RETENTION_DAILY || '14', 10);
  const weeklyKeep = parseInt(process.env.BACKUP_RETENTION_WEEKLY || '4', 10);
  const dockerImage = process.env.MONGO_TOOLS_IMAGE || 'mongo:7';

  if (!mongoUri) {
    throw new Error('MONGODB_URI is required to run backup.');
  }
  validateEncryptionKey(hexKey);

  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const dailyDir = path.join(backupRoot, 'daily');
  const weeklyDir = path.join(backupRoot, 'weekly');
  fs.mkdirSync(dailyDir, { recursive: true });
  fs.mkdirSync(weeklyDir, { recursive: true });

  const baseName = `elvora-backup-${stamp}.gz.enc`;
  const dailyEncPath = path.join(dailyDir, baseName);
  const dailyShaPath = `${dailyEncPath}.sha256`;

  logBackupEvent('INFO', 'Starting Docker mongodump backup', { dockerImage });

  const dump = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '-e',
      'MONGODB_URI',
      dockerImage,
      'sh',
      '-c',
      'mongodump --uri="$MONGODB_URI" --archive --gzip'
    ],
    {
      env: { ...process.env, MONGODB_URI: mongoUri },
      maxBuffer: 512 * 1024 * 1024
    }
  );

  if (dump.error || dump.status !== 0) {
    logBackupEvent('ERROR', 'Docker mongodump failed', { exitCode: dump.status });
    throw new Error(`mongodump failed with exit code ${dump.status}`);
  }

  const encrypted = encryptBuffer(dump.stdout, hexKey);
  const sha256 = crypto.createHash('sha256').update(encrypted).digest('hex');
  fs.writeFileSync(dailyEncPath, encrypted, { mode: 0o600 });
  fs.writeFileSync(dailyShaPath, `${sha256}  ${baseName}\n`, { mode: 0o600 });

  const verification = verifyEncryptedGzipBackup(dailyEncPath, hexKey, dailyShaPath);

  const isWeekly = options.forceWeekly || now.getUTCDay() === 0;
  if (isWeekly) {
    const weeklyEncPath = path.join(weeklyDir, baseName);
    fs.copyFileSync(dailyEncPath, weeklyEncPath);
    fs.copyFileSync(dailyShaPath, `${weeklyEncPath}.sha256`);
  }

  const prunedDaily = applyRetentionPolicy(dailyDir, dailyKeep);
  const prunedWeekly = applyRetentionPolicy(weeklyDir, weeklyKeep);

  logBackupEvent('INFO', 'Backup completed and verified', {
    archiveName: baseName,
    encryptedBytes: verification.encryptedBytes,
    sha256: verification.sha256,
    weeklyPromoted: isWeekly,
    prunedDailyCount: prunedDaily.length,
    prunedWeeklyCount: prunedWeekly.length
  });

  return { archivePath: dailyEncPath, verification, prunedDaily, prunedWeekly };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runDockerMongoDumpBackup({ forceWeekly: process.argv.includes('--weekly') });
  } catch (err) {
    logBackupEvent('ERROR', 'Backup script failed', { error: err?.message || 'Unknown error' });
    process.exit(1);
  }
}
