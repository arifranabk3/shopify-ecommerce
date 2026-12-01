import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import envPkg from '../apps/api/dist/config/env.js';

const { buildConfig } = envPkg;

const VALID_PROD_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://produser:supersecret@cluster0.example.mongodb.net/elvora',
  SESSION_SECRET: 'a-very-strong-production-session-secret-32-chars-min',
  ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  ALLOWED_ORIGINS: 'https://app.elvora.io,https://admin.elvora.io',
  COOKIE_SECURE: 'true',
  COOKIE_SAME_SITE: 'none',
  API_HOST: '0.0.0.0',
  API_PORT: '8080'
};

describe('Phase 3.1 — Production Configuration Hardening', () => {
  it('preserves safe development defaults without requiring production secrets', () => {
    const cfg = buildConfig({ NODE_ENV: 'development' });
    assert.equal(cfg.env, 'development');
    assert.equal(cfg.host, '127.0.0.1');
    assert.equal(cfg.port, 4000);
    assert.equal(cfg.mongodbUri, 'mongodb://127.0.0.1:27017/elvora_os');
    assert.equal(cfg.cookieSecure, false);
    assert.equal(cfg.cookieSameSite, 'lax');
    assert.deepEqual(cfg.allowedOrigins, ['http://localhost:3000']);
  });

  it('accepts a valid hardened production configuration including API_HOST=0.0.0.0', () => {
    const cfg = buildConfig(VALID_PROD_ENV);
    assert.equal(cfg.env, 'production');
    assert.equal(cfg.host, '0.0.0.0');
    assert.equal(cfg.port, 8080);
    assert.equal(cfg.cookieSecure, true);
    assert.equal(cfg.cookieSameSite, 'none');
    assert.deepEqual(cfg.allowedOrigins, ['https://app.elvora.io', 'https://admin.elvora.io']);
  });

  it('fails fast in production if MONGODB_URI is missing or points to localhost', () => {
    const { MONGODB_URI: _, ...missingMongo } = VALID_PROD_ENV;
    assert.throws(() => buildConfig(missingMongo), /MONGODB_URI must be set in production/);

    assert.throws(
      () => buildConfig({ ...VALID_PROD_ENV, MONGODB_URI: 'mongodb://127.0.0.1:27017/elvora' }),
      /cannot point to localhost in production/
    );

    assert.throws(
      () => buildConfig({ ...VALID_PROD_ENV, MONGODB_URI: 'mongodb://localhost:27017/elvora' }),
      /cannot point to localhost in production/
    );
  });

  it('validates SESSION_SECRET and ENCRYPTION_KEY without leaking secret values in errors', () => {
    const shortSecret = 'too-short-secret-value';
    assert.throws(
      () => buildConfig({ ...VALID_PROD_ENV, SESSION_SECRET: shortSecret }),
      (err: any) => {
        assert.match(err.message, /SESSION_SECRET/);
        assert.ok(!err.message.includes(shortSecret), 'Error must not print secret value');
        return true;
      }
    );

    const badKey = 'not-a-valid-64-char-hex-encryption-key-value';
    assert.throws(
      () => buildConfig({ ...VALID_PROD_ENV, ENCRYPTION_KEY: badKey }),
      (err: any) => {
        assert.match(err.message, /ENCRYPTION_KEY/);
        assert.ok(!err.message.includes(badKey), 'Error must not print encryption key value');
        return true;
      }
    );
  });

  it('requires ALLOWED_ORIGINS in production', () => {
    const { ALLOWED_ORIGINS: _, ...noOrigins } = VALID_PROD_ENV;
    assert.throws(() => buildConfig(noOrigins), /ALLOWED_ORIGINS must be explicitly configured/);
  });

  it('requires COOKIE_SECURE=true in production', () => {
    assert.throws(
      () => buildConfig({ ...VALID_PROD_ENV, COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'lax' }),
      /COOKIE_SECURE must be set to true in production/
    );
  });

  it('rejects COOKIE_SAME_SITE=none (or COOKIE_SAMESITE=none) when COOKIE_SECURE=false', () => {
    assert.throws(
      () => buildConfig({ NODE_ENV: 'development', COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'none' }),
      /COOKIE_SAME_SITE=none requires COOKIE_SECURE=true/
    );

    assert.throws(
      () => buildConfig({ NODE_ENV: 'development', COOKIE_SECURE: 'false', COOKIE_SAMESITE: 'none' }),
      /COOKIE_SAME_SITE=none requires COOKIE_SECURE=true/
    );
  });
});
