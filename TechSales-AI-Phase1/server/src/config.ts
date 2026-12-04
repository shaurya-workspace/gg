import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  jwtSecret: string;
  isProduction: boolean;
}

function resolveJwtSecret(dataDir: string): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) {
    return process.env.JWT_SECRET;
  }
  const secretPath = path.join(dataDir, '.jwt_secret');
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

export function loadConfig(overrides?: Partial<AppConfig>): AppConfig {
  const rootDir = path.resolve(process.cwd(), '..');
  const dataDir = process.env.DATA_DIR || path.join(rootDir, 'data');
  const dbPath = overrides?.dbPath ?? process.env.DB_PATH ?? path.join(dataDir, 'techsales.sqlite');
  const jwtSecret =
    overrides?.jwtSecret ??
    (dbPath === ':memory:' ? crypto.randomBytes(32).toString('hex') : resolveJwtSecret(path.dirname(dbPath)));

  return {
    port: overrides?.port ?? Number(process.env.PORT || 4000),
    host: overrides?.host ?? (process.env.HOST || '127.0.0.1'),
    dbPath,
    jwtSecret,
    isProduction: process.env.NODE_ENV === 'production',
  };
}
