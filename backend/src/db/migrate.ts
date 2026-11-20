import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db, pool } from './index';

async function run() {
  const migrationsFolder = path.resolve(__dirname, '../../drizzle');
  await migrate(db, { migrationsFolder });
  console.log('✅ Migrações aplicadas');
  await pool.end();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
