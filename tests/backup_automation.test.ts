import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {
  encryptBuffer,
  decryptBuffer,
  verifyEncryptedGzipBackup,
  applyRetentionPolicy
} from '../scripts/backup-mongodb.mjs';
import { assertSafeRestoreTarget } from '../scripts/restore-mongodb-test.mjs';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Phase 3.3.1 — Free-Tier Backup Automation & Retention Tests', () => {
  it('encrypts, verifies gzip integrity, and decrypts synthetic backup payload cleanly', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elvora-backup-test-'));
    try {
      const samplePayload = zlib.gzipSync(Buffer.from('synthetic-elvora-test-backup-data'));
      const encrypted = encryptBuffer(samplePayload, TEST_KEY);
      const encPath = path.join(tmpDir, 'elvora-backup-2026-12-01.gz.enc');
      const shaPath = `${encPath}.sha256`;
      const hash = crypto.createHash('sha256').update(encrypted).digest('hex');

      fs.writeFileSync(encPath, encrypted);
      fs.writeFileSync(shaPath, `${hash}  elvora-backup-2026-12-01.gz.enc\n`);

      const result = verifyEncryptedGzipBackup(encPath, TEST_KEY, shaPath);
      assert.equal(result.verified, true);
      assert.equal(result.sha256, hash);

      const decrypted = decryptBuffer(encrypted, TEST_KEY);
      assert.equal(zlib.gunzipSync(decrypted).toString(), 'synthetic-elvora-test-backup-data');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects tampered backup archives during integrity verification', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elvora-backup-tamper-'));
    try {
      const samplePayload = zlib.gzipSync(Buffer.from('synthetic-data'));
      const encrypted = encryptBuffer(samplePayload, TEST_KEY);
      const encPath = path.join(tmpDir, 'tampered.gz.enc');
      const shaPath = `${encPath}.sha256`;
      const hash = crypto.createHash('sha256').update(encrypted).digest('hex');

      // Flip a byte in ciphertext
      encrypted[encrypted.length - 1] ^= 0xff;
      fs.writeFileSync(encPath, encrypted);
      fs.writeFileSync(shaPath, `${hash}  tampered.gz.enc\n`);

      assert.throws(() => verifyEncryptedGzipBackup(encPath, TEST_KEY, shaPath), /SHA-256 mismatch/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces 14 daily and 4 weekly retention policies accurately', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elvora-retention-'));
    const dailyDir = path.join(tmpDir, 'daily');
    const weeklyDir = path.join(tmpDir, 'weekly');
    fs.mkdirSync(dailyDir, { recursive: true });
    fs.mkdirSync(weeklyDir, { recursive: true });

    try {
      for (let i = 1; i <= 18; i++) {
        const name = `elvora-backup-2026-11-${String(i).padStart(2, '0')}.gz.enc`;
        fs.writeFileSync(path.join(dailyDir, name), 'dummy');
        fs.writeFileSync(path.join(dailyDir, `${name}.sha256`), 'dummy');
      }
      for (let i = 1; i <= 6; i++) {
        const name = `elvora-backup-week-${String(i).padStart(2, '0')}.gz.enc`;
        fs.writeFileSync(path.join(weeklyDir, name), 'dummy');
        fs.writeFileSync(path.join(weeklyDir, `${name}.sha256`), 'dummy');
      }

      const prunedDaily = applyRetentionPolicy(dailyDir, 14);
      const prunedWeekly = applyRetentionPolicy(weeklyDir, 4);

      assert.equal(prunedDaily.length, 4);
      assert.equal(fs.readdirSync(dailyDir).filter((f) => f.endsWith('.gz.enc')).length, 14);

      assert.equal(prunedWeekly.length, 2);
      assert.equal(fs.readdirSync(weeklyDir).filter((f) => f.endsWith('.gz.enc')).length, 4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('refuses to restore into protected production database names', () => {
    assert.throws(() => assertSafeRestoreTarget('shopify-ecommerce'), /Refusing to restore/);
    assert.throws(() => assertSafeRestoreTarget('production'), /Refusing to restore/);
    assert.throws(() => assertSafeRestoreTarget(''), /Refusing to restore/);
    assert.doesNotThrow(() => assertSafeRestoreTarget('elvora_restore_test'));
  });
});
