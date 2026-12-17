/**
 * Database Seed Runner
 *
 * Executes src/config/seed.sql against the configured database to create default
 * users/rooms. The seed uses "ON DUPLICATE KEY UPDATE", so it is idempotent and
 * safe to run more than once.
 *
 * On server startup, seedIfEmpty() runs the seed automatically when the users
 * table has no rows (a freshly created database). Existing data is never touched.
 *
 * Connection can be provided either via the standard DB_* env vars, or via a full
 * connection URL in MYSQL_PUBLIC_URL / MYSQL_URL / DATABASE_URL / DB_URL
 * (handy for running against Railway's public proxy from your laptop).
 *
 * Usage:
 *   npm run seed
 *   MYSQL_PUBLIC_URL='mysql://root:pass@host.proxy.rlwy.net:12345/railway' npm run seed
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: '.env' });

const SEED_FILE = path.join(__dirname, 'config', 'seed.sql');

function getConnectionConfig() {
  const url =
    process.env.MYSQL_PUBLIC_URL ||
    process.env.MYSQL_URL ||
    process.env.DATABASE_URL ||
    process.env.DB_URL;
  if (url) return url; // mysql2 accepts a connection URI string

  return {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'dormitory_db',
  };
}

function readSeedStatements() {
  if (!fs.existsSync(SEED_FILE)) {
    throw new Error(`Seed file not found: ${SEED_FILE}`);
  }

  const sql = fs.readFileSync(SEED_FILE, 'utf8');

  // Strip comment lines, split into statements, and drop any "USE <db>" statements
  // (the connection already selects the target database).
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^USE\b/i.test(s));
}

/**
 * Run every seed statement on the given connection or pool. Any failure aborts the
 * run and is thrown to the caller.
 */
async function runSeed(db) {
  const statements = readSeedStatements();
  console.log(`🌱 Running ${statements.length} seed statement(s)...\n`);

  for (const statement of statements) {
    await db.query(statement);
    console.log(`  ✓ ${statement.replace(/\s+/g, ' ').substring(0, 60)}...`);
  }

  console.log(`\n✅ Seed complete (${statements.length} statement(s) executed).`);
}

/**
 * Seed the database only when the users table is empty. Called on server startup,
 * after migrations have created the tables.
 */
async function seedIfEmpty(db) {
  const [rows] = await db.query('SELECT COUNT(*) AS count FROM users');
  if (rows[0].count > 0) {
    console.log('✅ Users table already has data - skipping seed');
    return;
  }

  console.log('🌱 Users table is empty - seeding default data');
  await runSeed(db);
}

async function main() {
  const connection = await mysql.createConnection(getConnectionConfig());
  try {
    await runSeed(connection);
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('\n❌ Seed failed:', error.message);
    process.exit(1);
  });
}

module.exports = { runSeed, seedIfEmpty };
