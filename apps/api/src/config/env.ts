import dotenv from 'dotenv';
import path from 'node:path';

// Load root .env or .env.local
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env.local') });

export function parseAllowedOrigins(): (string | RegExp)[] {
  const isProd = (process.env.NODE_ENV || 'development') === 'production';
  // In development, default to local web frontend.
  // In production, require explicit ALLOWED_ORIGINS (or fallback to exact WEB_URL, never wildcard *.vercel.app).
  const defaultDevOrigins = 'http://localhost:3000';
  const envOrigins = process.env.ALLOWED_ORIGINS || (isProd ? (process.env.WEB_URL || '') : defaultDevOrigins);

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

function parseTrustProxy(): boolean | number | string {
  const val = process.env.TRUST_PROXY;
  if (!val) return false;
  if (val === 'true') return 1;
  if (val === 'false') return false;
  const num = parseInt(val, 10);
  if (!isNaN(num)) return num;
  return val; // Specific loopback or CIDR e.g. "loopback, 127.0.0.1"
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.API_PORT || '4000', 10),
  host: process.env.API_HOST || '127.0.0.1', // Bind locally to prevent direct raw internet exposure
  get allowedOrigins() {
    return parseAllowedOrigins();
  },
  webUrl: process.env.WEB_URL || 'http://localhost:3000',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/elvora_os',
  sessionSecret: process.env.SESSION_SECRET || 'elvora-secret-key-min-32-chars-long-local-dev-only',
  encryptionKey: process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  cookieSameSite: (process.env.COOKIE_SAME_SITE || 'none') as 'lax' | 'strict' | 'none',
  get trustProxy() {
    return parseTrustProxy();
  }
};

// Startup validation
if (config.env === 'production') {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    throw new Error('FATAL: SESSION_SECRET must be set and at least 32 characters in production.');
  }
  if (!process.env.ENCRYPTION_KEY || process.env.ENCRYPTION_KEY.length < 64) {
    throw new Error('FATAL: ENCRYPTION_KEY must be a valid 64-character hex string (32 bytes).');
  }
}
