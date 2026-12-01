import dotenv from 'dotenv';
import path from 'node:path';

// Load root .env or .env.local
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env.local') });

export function parseAllowedOrigins(envObj: NodeJS.ProcessEnv = process.env): (string | RegExp)[] {
  const isProd = (envObj.NODE_ENV || 'development') === 'production';
  // In development, default to local web frontend.
  // In production, require explicit ALLOWED_ORIGINS (never wildcard *.vercel.app by default).
  const defaultDevOrigins = 'http://localhost:3000';
  const envOrigins = envObj.ALLOWED_ORIGINS || (isProd ? '' : defaultDevOrigins);

  return envOrigins
    .split(',')
    .map(o => o.trim())
    .filter(Boolean)
    .map(o => {
      // Support specific wildcard subdomains only if explicitly defined by administrator
      if (o.includes('*')) {
        const escaped = o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\*', '.*');
        return new RegExp(`^${escaped}$`);
      }
      return o;
    });
}

function parseTrustProxy(envObj: NodeJS.ProcessEnv = process.env): boolean | number | string {
  const val = envObj.TRUST_PROXY;
  if (!val) return false;
  if (val === 'true') return 1;
  if (val === 'false') return false;
  const num = parseInt(val, 10);
  if (!isNaN(num)) return num;
  return val; // Specific loopback or CIDR e.g. "loopback, 127.0.0.1"
}

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const LOCALHOST_MONGO_REGEX = /^mongodb(\+srv)?:\/\/([^@]*@)?(localhost|127\.0\.0\.1|\[::1\])([:/?]|$)/i;

export function buildConfig(envObj: NodeJS.ProcessEnv = process.env) {
  const env = envObj.NODE_ENV || 'development';
  const isProd = env === 'production';

  const cookieSecure = envObj.COOKIE_SECURE === 'true';
  const rawSameSite = (envObj.COOKIE_SAME_SITE || envObj.COOKIE_SAMESITE || (cookieSecure ? 'none' : 'lax')).toLowerCase();
  if (!['lax', 'strict', 'none'].includes(rawSameSite)) {
    throw new Error('FATAL: COOKIE_SAME_SITE must be one of: lax, strict, none.');
  }
  const cookieSameSite = rawSameSite as 'lax' | 'strict' | 'none';

  if (cookieSameSite === 'none' && !cookieSecure) {
    throw new Error('FATAL: COOKIE_SAME_SITE=none requires COOKIE_SECURE=true.');
  }

  if (isProd) {
    const mongoUri = (envObj.MONGODB_URI || '').trim();
    if (!mongoUri) {
      throw new Error('FATAL: MONGODB_URI must be set in production.');
    }
    if (LOCALHOST_MONGO_REGEX.test(mongoUri)) {
      throw new Error('FATAL: MONGODB_URI cannot point to localhost in production.');
    }

    const sessionSecret = envObj.SESSION_SECRET || '';
    if (sessionSecret.length < 32) {
      throw new Error('FATAL: SESSION_SECRET must be set and at least 32 characters in production.');
    }

    const encryptionKey = envObj.ENCRYPTION_KEY || '';
    if (!HEX_64_REGEX.test(encryptionKey)) {
      throw new Error('FATAL: ENCRYPTION_KEY must be a valid 64-character hex string (32 bytes) in production.');
    }

    const allowedOrigins = parseAllowedOrigins(envObj);
    if (allowedOrigins.length === 0) {
      throw new Error('FATAL: ALLOWED_ORIGINS must be explicitly configured in production.');
    }

    if (!cookieSecure) {
      throw new Error('FATAL: COOKIE_SECURE must be set to true in production.');
    }
  }

  return {
    env,
    port: parseInt(envObj.API_PORT || '4000', 10),
    host: envObj.API_HOST || '127.0.0.1',
    get allowedOrigins() {
      return parseAllowedOrigins(envObj);
    },
    webUrl: envObj.WEB_URL || 'http://localhost:3000',
    mongodbUri: isProd
      ? envObj.MONGODB_URI!.trim()
      : envObj.MONGODB_URI || 'mongodb://127.0.0.1:27017/elvora_os',
    sessionSecret: isProd
      ? envObj.SESSION_SECRET!
      : envObj.SESSION_SECRET || 'elvora-secret-key-min-32-chars-long-local-dev-only',
    encryptionKey: isProd
      ? envObj.ENCRYPTION_KEY!
      : envObj.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    cookieSecure,
    cookieSameSite,
    get trustProxy() {
      return parseTrustProxy(envObj);
    }
  };
}

export const config = buildConfig(process.env);
