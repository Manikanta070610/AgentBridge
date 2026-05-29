const axios = require("axios");
const db = require("./config/db");
const cache = require("./config/cache");

const API_KEY = "test_key_abc123";
const SERVER_PORT = 3000;

const client = axios.create({
  baseURL: `http://localhost:${SERVER_PORT}`,
  headers: { "x-api-key": API_KEY, "Content-Type": "application/json" },
  validateStatus: () => true,
});

async function runRealTests() {
  console.log("=== Testing with Real Websites ===");

  // 1. Reset SQLite credits
  db.prepare("UPDATE users SET credits = 100 WHERE api_key = ?").run(API_KEY);
  console.log("[Setup] SQLite credits reset to 100.");

  // 2. Clear SQLite cache
  cache.flushAll();
  console.log("[Setup] Cache cleared.");

  try {
    // --- Test 1: Simple HTML website (https://example.com) ---
    console.log(
      "\n--- Test 1: Extracting https://example.com (Simple HTML -> Cheerio Layer 4) ---",
    );
    const res1 = await client.post("/api/extract", {
      url: "https://example.com",
    });
    console.log("Status:", res1.status);
    console.log("Source Layer:", res1.data.source_layer);
    console.log("Credits Used:", res1.data.credits_used);
    console.log("Credits Remaining:", res1.data.credits_remaining);
    console.log("Page Details:", JSON.stringify(res1.data.page, null, 2));

    // --- Test 2: Website with llms.txt (https://www.llms-text.com) ---
    console.log(
      "\n--- Test 2: Extracting https://www.llms-text.com (Has llms.txt -> Discovery Layer 3) ---",
    );
    const res2 = await client.post("/api/extract", {
      url: "https://www.llms-text.com",
    });
    console.log("Status:", res2.status);
    console.log("Source Layer:", res2.data.source_layer);
    console.log("Credits Used:", res2.data.credits_used);
    console.log("Credits Remaining:", res2.data.credits_remaining);
    console.log("Page Title/Intent:", res2.data.page.intent);
    console.log(
      "Discovery Content Preview:",
      res2.data.page.primary_content.substring(0, 300) + "...",
    );

    // --- Test 3: Caching Verification (Duplicate request to https://www.llms-text.com) ---
    console.log(
      "\n--- Test 3: Caching Check (Duplicate https://www.llms-text.com -> Cache Layer 1) ---",
    );
    const res3 = await client.post("/api/extract", {
      url: "https://www.llms-text.com",
    });
    console.log("Status:", res3.status);
    console.log("Source Layer:", res3.data.source_layer);
    console.log("Credits Used:", res3.data.credits_used);
    console.log("Credits Remaining:", res3.data.credits_remaining);
  } catch (error) {
    console.error("Test Execution Failed:", error.message);
  } finally {
    db.close();
  }
}

runRealTests();
