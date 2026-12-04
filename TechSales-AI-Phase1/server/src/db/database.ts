import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { runMigrations } from './migrations.js';

export interface DbWrapper {
  exec(sql: string): void;
  run(sql: string, params?: SqlValue[]): { changes: number };
  get<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): T[];
  transaction<T>(fn: () => T): T;
  exportBytes(): Uint8Array;
  save(): void;
  close(): void;
  dbPath: string;
}

let sqlPromise: ReturnType<typeof initSqlJs> | null = null;

async function getSql() {
  if (!sqlPromise) {
    sqlPromise = initSqlJs();
  }
  return sqlPromise;
}

export async function createDatabase(dbPath: string): Promise<DbWrapper> {
  const SQL = await getSql();
  const isMemory = dbPath === ':memory:';

  let rawDb: Database;
  if (!isMemory && fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    rawDb = new SQL.Database(fileBuffer);
  } else {
    if (!isMemory) {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    rawDb = new SQL.Database();
  }

  rawDb.run('PRAGMA foreign_keys = ON;');

  let inTransaction = false;

  const save = () => {
    if (isMemory || inTransaction) return;
    const data = rawDb.export();
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, dbPath);
  };

  const wrapper: DbWrapper = {
    dbPath,
    exec(sql: string) {
      rawDb.exec(sql);
      save();
    },
    run(sql: string, params: SqlValue[] = []) {
      const stmt = rawDb.prepare(sql);
      try {
        stmt.bind(params);
        stmt.step();
      } finally {
        stmt.free();
      }
      const changes = rawDb.getRowsModified();
      save();
      return { changes };
    },
    get<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): T | undefined {
      const stmt = rawDb.prepare(sql);
      try {
        stmt.bind(params);
        if (stmt.step()) {
          return stmt.getAsObject() as unknown as T;
        }
        return undefined;
      } finally {
        stmt.free();
      }
    },
    all<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): T[] {
      const stmt = rawDb.prepare(sql);
      const rows: T[] = [];
      try {
        stmt.bind(params);
        while (stmt.step()) {
          rows.push(stmt.getAsObject() as unknown as T);
        }
      } finally {
        stmt.free();
      }
      return rows;
    },
    transaction<T>(fn: () => T): T {
      const wasInTx = inTransaction;
      if (!wasInTx) {
        rawDb.run('BEGIN TRANSACTION;');
        inTransaction = true;
      }
      try {
        const result = fn();
        if (!wasInTx) {
          rawDb.run('COMMIT;');
          inTransaction = false;
          save();
        }
        return result;
      } catch (err) {
        if (!wasInTx) {
          try {
            rawDb.run('ROLLBACK;');
          } catch {
            // ignore rollback error
          }
          inTransaction = false;
        }
        throw err;
      }
    },
    exportBytes() {
      return rawDb.export();
    },
    save,
    close() {
      save();
      rawDb.close();
    },
  };

  runMigrations(wrapper);
  save();
  return wrapper;
}

export async function restoreDatabaseFromBytes(
  targetDbPath: string,
  bytes: Uint8Array
): Promise<DbWrapper> {
  const SQL = await getSql();
  // Validate that the bytes represent a readable SQLite database with required tables
  const testDb = new SQL.Database(bytes);
  try {
    const stmt = testDb.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('companies','users','customers','enquiries','products','follow_ups')"
    );
    const tables: string[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject() as { name: string };
      tables.push(row.name);
    }
    stmt.free();
    if (tables.length < 6) {
      throw new Error('Invalid backup file: missing core TechSales AI tables.');
    }
  } finally {
    testDb.close();
  }

  if (targetDbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetDbPath), { recursive: true });
    const tmpPath = `${targetDbPath}.restore.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(bytes));
    fs.renameSync(tmpPath, targetDbPath);
  }
  return createDatabase(targetDbPath);
}
