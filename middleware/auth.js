const db = require("../config/db");

async function authMiddleware(req, res, next) {
  try {
    const apiKey = req.headers["x-api-key"];

    if (!apiKey) {
      return res
        .status(401)
        .json({ error: "Unauthorized: X-API-Key header is missing" });
    }

    // Query SQLite database synchronously using better-sqlite3
    const user = db
      .prepare("SELECT * FROM users WHERE api_key = ?")
      .get(apiKey);

    if (!user) {
      return res.status(401).json({ error: "Unauthorized: Invalid API key" });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error("Authentication middleware error:", error);
    return res
      .status(500)
      .json({ error: "Internal Server Error during authentication" });
  }
}

module.exports = authMiddleware;
