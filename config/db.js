const Database = require("better-sqlite3");
require("dotenv").config();

const dbPath = process.env.DATABASE_PATH || "./agentbridge.db";
const db = new Database(dbPath);

// Enable WAL mode for better concurrency performance in SQLite
db.pragma("journal_mode = WAL");

// Execute schema auto-creation logic on boot for users and cache tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      api_key TEXT UNIQUE NOT NULL,
      credits INTEGER DEFAULT 100,
      tier TEXT DEFAULT 'free'
  );

  CREATE TABLE IF NOT EXISTS cache (
      key TEXT PRIMARY KEY,
      value TEXT,
      expires_at INTEGER
  );
`);

module.exports = db;
