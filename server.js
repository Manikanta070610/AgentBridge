require("dotenv").config();
const express = require("express");
const rateLimit = require("express-rate-limit");
const cache = require("./config/cache");
const db = require("./config/db");
const authMiddleware = require("./middleware/auth");
const { executeDegradationStack } = require("./services/degradationStack");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Apply rate limiter: Max 30 requests per minute
const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  message: {
    error: "Rate limit exceeded. Please limit requests to 30 per minute.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Degradation stack layers credit cost mappings
const CREDIT_COST_MAP = {
  mcp_server: 1,
  content_negotiation: 1,
  llms_txt: 1,
  cheerio: 2,
  gemma_fallback: 10,
  cloud_api_fallback: 10,
};

// Endpoint protected by AuthMiddleware to extract web structures
app.post("/api/extract", authMiddleware, async (req, res) => {
  const { url } = req.body;
  const user = req.user;

  if (!url) {
    return res
      .status(400)
      .json({ error: "Missing target url parameter in request body" });
  }

  try {
    new URL(url);
  } catch (urlErr) {
    return res.status(400).json({ error: "Invalid target url parameter" });
  }

  try {
    // 1. Caching check: Query SQLite cache
    let cachedData = null;
    try {
      cachedData = cache.get(url);
    } catch (cacheErr) {
      console.error(
        "Cache fetch error (continuing without cache):",
        cacheErr.message,
      );
    }

    if (cachedData) {
      console.log(`[Cache Hit] Serving cached result for URL: ${url}`);
      const parsedResult = JSON.parse(cachedData);

      // Serve cache hit with 0 credits charged
      parsedResult.credits_used = 0;
      parsedResult.credits_remaining = user.credits;

      return res.status(200).json(parsedResult);
    }

    // 2. Cache Miss: Execute degradation stacks
    console.log(`[Cache Miss] Running degradation stack for: ${url}`);
    const stackResult = await executeDegradationStack(url);

    // Calculate credit deduction cost
    const sourceLayer = stackResult.source_layer;
    const creditsUsed = CREDIT_COST_MAP[sourceLayer] || 1;

    // 3. Deduct credits atomically in SQLite
    const result = db
      .prepare(
        "UPDATE users SET credits = credits - ? WHERE api_key = ? AND credits >= ?",
      )
      .run(creditsUsed, user.api_key, creditsUsed);

    if (result.changes === 0) {
      // Deduct failed due to insufficient credits - fetch actual current balance to inform user
      const balanceRes = db
        .prepare("SELECT credits FROM users WHERE api_key = ?")
        .get(user.api_key);
      const actualCredits = balanceRes ? balanceRes.credits : 0;
      return res.status(402).json({
        error: `Insufficient credits. Required: ${creditsUsed}, Available: ${actualCredits}`,
      });
    }

    const updatedUser = db
      .prepare("SELECT credits FROM users WHERE api_key = ?")
      .get(user.api_key);
    const creditsRemaining = updatedUser.credits;

    // Construct unified JSON schema response
    const finalPayload = {
      source_layer: sourceLayer,
      confidence: stackResult.confidence,
      page: stackResult.page,
      credits_used: creditsUsed,
      credits_remaining: creditsRemaining,
    };

    // 4. Cache the resulting payload inside SQLite Cache (TTL 24 hours)
    try {
      cache.set(url, JSON.stringify(finalPayload), 86400); // 24 hours in seconds
      console.log(`[Cache Write] Cached response for URL: ${url}`);
    } catch (cacheErr) {
      console.error("Cache write error:", cacheErr.message);
    }

    return res.status(200).json(finalPayload);
  } catch (error) {
    console.error("Error during extraction process:", error.message);
    return res
      .status(500)
      .json({ error: error.message || "An error occurred during extraction" });
  }
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({ status: "OK" });
});

// Start listening
const server = app.listen(PORT, () => {
  console.log(`AgentBridge server running on port ${PORT}`);
});

// Graceful shut down handlers
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

async function shutdown() {
  console.log("Shutting down server...");
  server.close(async () => {
    try {
      db.close();
      console.log("SQLite database connection closed.");
    } catch (err) {
      console.error("Error closing SQLite database:", err.message);
    }



    process.exit(0);
  });
}
