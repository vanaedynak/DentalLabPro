import EmbeddedPostgres from 'embedded-postgres';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, '.pgdata');

const PORT = Number(process.env.POSTGRES_PORT || 5432);
const USER = process.env.POSTGRES_USER || 'dentallab';
const PASSWORD = process.env.POSTGRES_PASSWORD || 'dentallab_secret_2026';
const DB_NAME = process.env.POSTGRES_DB || 'dentallab_pro';

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

async function main() {
  if (await isPortOpen(PORT)) {
    console.log(`[LocalPG] PostgreSQL already listening on localhost:${PORT}. Reusing active server.`);
    // Keep alive if invoked with --daemon
    if (process.argv.includes('--stay-alive')) {
      setInterval(() => {}, 60000);
    }
    return;
  }

  const isFirstInit = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: true,
    initdbFlags: ['-E', 'UTF8', '--no-locale'],
    onLog: () => {},
    onError: (msg) => {
      const s = String(msg);
      if (!s.includes('FATAL') && !s.includes('ERROR')) return;
      console.error('[LocalPG]', s);
    },
  });

  if (isFirstInit) {
    console.log(`[LocalPG] Initializing local PostgreSQL cluster in ${dataDir}...`);
    await pg.initialise();
  }

  console.log(`[LocalPG] Starting local PostgreSQL on localhost:${PORT}...`);
  await pg.start();

  if (isFirstInit) {
    console.log(`[LocalPG] Creating database "${DB_NAME}"...`);
    try {
      await pg.createDatabase(DB_NAME);
    } catch {
      // Already exists
    }
  }

  console.log(`[LocalPG] Ready! postgresql://${USER}:***@localhost:${PORT}/${DB_NAME}`);

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    console.log('\n[LocalPG] Stopping PostgreSQL gracefully...');
    try {
      await pg.stop();
    } catch {}
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Keep running
  setInterval(() => {}, 60000);
}

main().catch((err) => {
  console.error('[LocalPG] Startup failed:', err);
  process.exit(1);
});
