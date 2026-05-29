const db = require("./db");

/**
 * Retrieves a cached value if it exists and has not expired.
 * Since better-sqlite3 runs synchronously, this returns the value (or null) directly.
 */
function get(key) {
  try {
    const now = Date.now();
    // Clean up expired cache items synchronously
    db.prepare("DELETE FROM cache WHERE expires_at <= ?").run(now);

    const result = db
      .prepare(
        "SELECT value FROM cache WHERE key = ? AND (expires_at IS NULL OR expires_at > ?)",
      )
      .get(key, now);

    if (result) {
      return result.value;
    }
    return null;
  } catch (err) {
    console.error("[SQLite Cache] Get error:", err.message);
    return null;
  }
}

/**
 * Caches a value with an optional TTL (in seconds).
 */
function set(key, value, ttlSeconds = null) {
  try {
    let expiresAt = null;
    if (ttlSeconds) {
      expiresAt = Date.now() + ttlSeconds * 1000;
    }

    db.prepare(
      "INSERT OR REPLACE INTO cache (key, value, expires_at) VALUES (?, ?, ?)",
    ).run(key, value, expiresAt);
    return true;
  } catch (err) {
    console.error("[SQLite Cache] Set error:", err.message);
    throw err;
  }
}

/**
 * Clears the entire cache table.
 */
function flushAll() {
  try {
    db.prepare("DELETE FROM cache").run();
    console.log("[SQLite Cache] Flushed all cache items.");
    return true;
  } catch (err) {
    console.error("[SQLite Cache] FlushAll error:", err.message);
    throw err;
  }
}

module.exports = {
  get,
  set,
  flushAll,
};
