'use strict';

const { loadConfig } = require('./config');
const { openDb } = require('./db');
const { createApp } = require('./app');

function main() {
  const config = loadConfig(process.env);
  const db = openDb(config.dbPath);
  const app = createApp({ config, db });

  for (const w of config.warnings) console.warn(`[sakhi] WARNING: ${w}`);

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`[sakhi] listening on http://0.0.0.0:${config.port}`);
    console.log(`[sakhi] database: ${config.dbPath} (schema + demo seed ready)`);
    console.log('[sakhi] routes: GET /health, POST /hooks/call-start, POST /hooks/call-end, POST /tools/*, GET /api/*');
  });
}

main();
