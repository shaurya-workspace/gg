import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createDatabase } from './db/database.js';

async function main() {
  const config = loadConfig();
  const db = await createDatabase(config.dbPath);
  const { app, getDb } = createApp(db, config);

  const pidPath = path.join(path.dirname(config.dbPath), 'server.pid');
  fs.mkdirSync(path.dirname(pidPath), { recursive: true });
  fs.writeFileSync(pidPath, String(process.pid));

  const server = app.listen(config.port, config.host, () => {
    console.log(`TechSales AI running at http://${config.host}:${config.port}`);
  });

  const shutdown = () => {
    server.close(() => {
      try {
        getDb().close();
      } catch {
        // ignore
      }
      try {
        if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
      } catch {
        // ignore
      }
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start TechSales AI server:', err);
  process.exit(1);
});
