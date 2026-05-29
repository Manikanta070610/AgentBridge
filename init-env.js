const fs = require("fs");
const path = require("path");
const http = require("http");

const envPath = path.join(__dirname, ".env");

/**
 * Probes the local Ollama daemon for installed models.
 * Timeout is restricted to 1200ms.
 */
function discoverOllama() {
  return new Promise((resolve) => {
    const options = {
      hostname: "127.0.0.1",
      port: 11434,
      path: "/api/tags",
      method: "GET",
      timeout: 1200,
    };

    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => {
        data += chunk;
      });
      res.on("end", () => {
        if (res.statusCode === 200) {
          try {
            const parsed = JSON.parse(data);
            if (parsed.models && parsed.models.length > 0) {
              const fullModelName = parsed.models[0].name;
              // Strip the tag (e.g. gemma:latest -> gemma)
              const strippedModelName = fullModelName.split(":")[0];
              resolve(strippedModelName);
              return;
            }
          } catch (e) {}
        }
        resolve(null);
      });
    });

    req.on("error", () => resolve(null));
    req.on("timeout", () => {
      req.destroy();
      resolve(null);
    });
    req.end();
  });
}

async function initialize() {
  console.log("\n==================================================");
  console.log("       🌉 AgentBridge Auto-Initializer");
  console.log("==================================================\n");

  // 1. File Guard: Check if .env already exists
  if (fs.existsSync(envPath)) {
    console.log(
      "ℹ️  .env file already exists. Skipping initialization to protect custom settings.\n",
    );
    bootstrapDatabase();
    return;
  }

  console.log("🔍 Detecting local environment details...");
  const discoveredModelName = await discoverOllama();

  let provider = "api";
  let modelName = "llama-3.3-70b-specdec";

  if (discoveredModelName) {
    provider = "local";
    modelName = discoveredModelName;
    console.log(
      `✅ Discovered local Ollama service running. Selected Model: "${modelName}"`,
    );
  } else {
    console.log(
      "⚠️  No active local Ollama daemon detected. Setting default to Cloud API provider fallback.",
    );
  }

  // 3. Write .env system configuration
  const envContent = `PORT=3000
DATABASE_PATH=./agentbridge.db
AI_PROVIDER=${provider}
AI_API_KEY=your_cloud_key_here
AI_MODEL_NAME=${modelName}
`;

  try {
    fs.writeFileSync(envPath, envContent, "utf8");
    console.log("💾 Successfully generated local .env configuration file.");
  } catch (err) {
    console.error("❌ Failed to write .env file:", err.message);
  }

  // 4. Synchronous database bootstrapping
  bootstrapDatabase();
}

function bootstrapDatabase() {
  console.log("⚡ Bootstrapping local SQLite storage...");
  try {
    const Database = require("better-sqlite3");
    const dbPath = path.join(__dirname, "agentbridge.db");
    const db = new Database(dbPath);

    // Auto-create database schemas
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

    // Insert test seed user with token 'pass' and 100 credits
    const seedResult = db
      .prepare("INSERT OR REPLACE INTO users (api_key, credits) VALUES (?, ?)")
      .run("pass", 100);

    console.log("🔑 SQLite database initialized successfully.");
    console.log(
      '🔑 Seeded test user credentials (Token: "pass", Credits: 100).',
    );
    db.close();

    console.log("\n==================================================");
    console.log("🎉 Onboarding completed successfully!");
    console.log('👉 Run "npm start" to launch the AgentBridge gateway.');
    console.log("==================================================\n");
  } catch (err) {
    console.error("❌ Failed to initialize SQLite database:", err.message);
  }
}

// Execute the async lifecycle function
initialize();
