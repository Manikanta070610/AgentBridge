const express = require("express");
const axios = require("axios");
const cache = require("./config/cache");
const db = require("./config/db");

// Configure test environment variables before running any code
process.env.AI_LOCAL_MODEL = "qwen2.5:1.5b"; // Fast model for testing

const API_KEY = "test_key_abc123";
const PORT_WITH_LLMS = 4000;
const PORT_WITHOUT_LLMS = 4001;
const PORT_WITH_MCP = 4002;
const SERVER_PORT = 3000;

// Setup Mock Target Server 1 (with llms.txt)
const targetApp1 = express();

targetApp1.get("/markdown", (req, res) => {
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.status(200).send("# Markdown Title\nThis is markdown text content.");
});

targetApp1.get("/llms.txt", (req, res) => {
  res.status(200).send("This is discovery index details from llms.txt");
});

targetApp1.get("/has-llms-txt", (req, res) => {
  res
    .status(200)
    .send("<html><body><h1>Welcome page with llms.txt</h1></body></html>");
});

// Setup Mock Target Server 2 (without llms.txt)
const targetApp2 = express();

targetApp2.get("/simple", (req, res) => {
  res.status(200).send(`
    <html>
      <head><title>Simple Form Page</title></head>
      <body>
        <h1>Simple Login Form</h1>
        <form action="/login" method="POST">
          <input type="text" name="username" placeholder="Username" />
          <input type="password" name="password" />
          <button type="submit">Login</button>
        </form>
      </body>
    </html>
  `);
});

// A complex page needs to have cleaned text length >= 1500 chars to trigger Layer 5
const longText =
  "This is a long text paragraph designed to exceed the fifteen hundred character threshold required to trigger Layer 5. ".repeat(
    13,
  );
targetApp2.get("/complex", (req, res) => {
  res.status(200).send(`
    <html>
      <head><title>Complex Text Portal</title></head>
      <body>
        <h1>Deep Content Index</h1>
        <p>${longText}</p>
        <form action="/submit-content" method="POST">
          <input type="text" name="content_id" />
          <button type="submit">Submit Content ID</button>
        </form>
      </body>
    </html>
  `);
});

// Setup Mock Target Server 3 (for MCP servers)
const targetApp3 = express();

targetApp3.get("/mcp-via-header", (req, res) => {
  res.setHeader("Link", '<http://localhost:4002/sse>; rel="mcp"');
  res
    .status(200)
    .send("<html><body><h1>Welcome Page with Link Header</h1></body></html>");
});

targetApp3.get("/mcp-via-html", (req, res) => {
  res.status(200).send(`
    <html>
      <head>
        <link rel="mcp-server" href="http://localhost:4002/sse-html" />
      </head>
      <body>
        <h1>Welcome Page with HTML link tag</h1>
      </body>
    </html>
  `);
});

targetApp3.get("/wellknown-trigger", (req, res) => {
  // Simple page that does not advertise MCP anywhere in page/headers, but the site host has well-known endpoint
  res.status(200).send("<html><body><h1>Plain page</h1></body></html>");
});

targetApp3.get("/.well-known/mcp.json", (req, res) => {
  res.status(200).json({ mcpServer: "http://localhost:4002/sse-wellknown" });
});

let targetServer1;
let targetServer2;
let targetServer3;
let testPgPool;

async function runTests() {
  console.log("--- Starting Integration Tests ---");

  // 1. Reset SQLite credits to 100 for clean test (and ensure user exists)
  db.prepare(
    "INSERT OR REPLACE INTO users (api_key, credits) VALUES (?, 100)",
  ).run(API_KEY);
  console.log("[Setup] Credits reset to 100 in SQLite.");

  // 2. Clear cache to avoid false cache hits
  cache.flushAll();
  console.log("[Setup] Cache flushed.");

  // 3. Start Mock Target Servers
  targetServer1 = targetApp1.listen(PORT_WITH_LLMS, () => {
    console.log(
      `[Setup] Mock Target Server 1 running on port ${PORT_WITH_LLMS}`,
    );
  });
  targetServer2 = targetApp2.listen(PORT_WITHOUT_LLMS, () => {
    console.log(
      `[Setup] Mock Target Server 2 running on port ${PORT_WITHOUT_LLMS}`,
    );
  });
  targetServer3 = targetApp3.listen(PORT_WITH_MCP, () => {
    console.log(
      `[Setup] Mock Target Server 3 running on port ${PORT_WITH_MCP}`,
    );
  });

  // Client for requesting the legacy website translation server
  const client = axios.create({
    baseURL: `http://localhost:${SERVER_PORT}`,
    headers: { "x-api-key": API_KEY, "Content-Type": "application/json" },
    validateStatus: () => true,
  });

  try {
    // --- Test 1: Unauthorized access ---
    console.log("\n--- Test 1: Unauthorized access (no API key) ---");
    const authErrRes = await axios.post(
      `http://localhost:${SERVER_PORT}/api/extract`,
      {
        url: `http://localhost:${PORT_WITH_LLMS}/markdown`,
      },
      { validateStatus: () => true },
    );

    console.log("Status Code:", authErrRes.status);
    console.log("Body:", authErrRes.data);
    if (authErrRes.status !== 401)
      throw new Error("Test 1 Failed: Request should have been unauthorized");
    console.log("Test 1 Passed!");

    // --- Test 2: Layer 2 Content Negotiation (Markdown) ---
    console.log("\n--- Test 2: Layer 2 Content Negotiation (Markdown) ---");
    const mdRes = await client.post("/api/extract", {
      url: `http://localhost:${PORT_WITH_LLMS}/markdown`,
    });

    console.log("Status Code:", mdRes.status);
    console.log("Body:", mdRes.data);
    if (mdRes.status !== 200) throw new Error("Test 2 Failed");
    if (mdRes.data.source_layer !== "content_negotiation")
      throw new Error(
        `Expected content_negotiation, got: ${mdRes.data.source_layer}`,
      );
    if (mdRes.data.credits_used !== 1)
      throw new Error("Expected 1 credit used");
    console.log("Test 2 Passed!");

    // --- Test 3: Layer 1 Caching (Redis Cache Hit for Test 2 URL) ---
    console.log("\n--- Test 3: Layer 1 Caching (Redis Cache Hit) ---");
    const cacheRes = await client.post("/api/extract", {
      url: `http://localhost:${PORT_WITH_LLMS}/markdown`,
    });

    console.log("Status Code:", cacheRes.status);
    console.log("Body:", cacheRes.data);
    if (cacheRes.status !== 200) throw new Error("Test 3 Failed");
    if (cacheRes.data.credits_used !== 0)
      throw new Error("Expected 0 credits used on cache hit");
    console.log("Test 3 Passed!");

    // --- Test 4: Layer 3 Discovery Index (llms.txt) ---
    console.log("\n--- Test 4: Layer 3 Discovery Index (llms.txt) ---");
    const llmsRes = await client.post("/api/extract", {
      url: `http://localhost:${PORT_WITH_LLMS}/has-llms-txt`,
    });

    console.log("Status Code:", llmsRes.status);
    console.log("Body:", llmsRes.data);
    if (llmsRes.status !== 200) throw new Error("Test 4 Failed");
    if (llmsRes.data.source_layer !== "llms_txt")
      throw new Error(`Expected llms_txt, got: ${llmsRes.data.source_layer}`);
    if (llmsRes.data.credits_used !== 1)
      throw new Error("Expected 1 credit used");
    console.log("Test 4 Passed!");

    // --- Test 5: Layer 4 Cheerio Extraction (Simple form page) ---
    console.log("\n--- Test 5: Layer 4 Cheerio Extraction (Simple HTML) ---");
    const cheerioRes = await client.post("/api/extract", {
      url: `http://localhost:${PORT_WITHOUT_LLMS}/simple`,
    });

    console.log("Status Code:", cheerioRes.status);
    console.log("Body:", JSON.stringify(cheerioRes.data, null, 2));
    if (cheerioRes.status !== 200) throw new Error("Test 5 Failed");
    if (cheerioRes.data.source_layer !== "cheerio")
      throw new Error(`Expected cheerio, got: ${cheerioRes.data.source_layer}`);
    if (cheerioRes.data.credits_used !== 2)
      throw new Error("Expected 2 credits used");
    console.log("Test 5 Passed!");

    // --- Test 6: Layer 5 LLM Fallback (Complex page) ---
    console.log(
      "\n--- Test 6: Layer 5 LLM Fallback (Complex page via Bull queue) ---",
    );
    const llmRes = await client.post("/api/extract", {
      url: `http://localhost:${PORT_WITHOUT_LLMS}/complex`,
    });

    console.log("Status Code:", llmRes.status);
    console.log("Body:", JSON.stringify(llmRes.data, null, 2));
    if (llmRes.status !== 200) throw new Error("Test 6 Failed");
    if (llmRes.data.source_layer !== "gemma_fallback")
      throw new Error(
        `Expected gemma_fallback, got: ${llmRes.data.source_layer}`,
      );
    if (llmRes.data.credits_used !== 10)
      throw new Error("Expected 10 credits used");
    console.log("Test 6 Passed!");

    // --- Test 7: MCP Detection via Link Header ---
    console.log("\n--- Test 7: MCP Detection via Link Header ---");
    const mcpHeaderRes = await client.post("/api/extract", {
      url: `http://localhost:${PORT_WITH_MCP}/mcp-via-header`,
    });

    console.log("Status Code:", mcpHeaderRes.status);
    console.log("Body:", JSON.stringify(mcpHeaderRes.data, null, 2));
    if (mcpHeaderRes.status !== 200) throw new Error("Test 7 Failed");
    if (mcpHeaderRes.data.source_layer !== "mcp_server")
      throw new Error(
        `Expected mcp_server, got: ${mcpHeaderRes.data.source_layer}`,
      );
    if (
      mcpHeaderRes.data.page.actions[0].endpoint !== "http://localhost:4002/sse"
    )
      throw new Error("Endpoint mismatch");
    if (mcpHeaderRes.data.credits_used !== 1)
      throw new Error("Expected 1 credit used");
    console.log("Test 7 Passed!");

    // --- Test 8: MCP Detection via HTML link tag ---
    console.log("\n--- Test 8: MCP Detection via HTML link tag ---");
    const mcpHtmlRes = await client.post("/api/extract", {
      url: `http://localhost:${PORT_WITH_MCP}/mcp-via-html`,
    });

    console.log("Status Code:", mcpHtmlRes.status);
    console.log("Body:", JSON.stringify(mcpHtmlRes.data, null, 2));
    if (mcpHtmlRes.status !== 200) throw new Error("Test 8 Failed");
    if (mcpHtmlRes.data.source_layer !== "mcp_server")
      throw new Error(
        `Expected mcp_server, got: ${mcpHtmlRes.data.source_layer}`,
      );
    if (
      mcpHtmlRes.data.page.actions[0].endpoint !==
      "http://localhost:4002/sse-html"
    )
      throw new Error("Endpoint mismatch");
    if (mcpHtmlRes.data.credits_used !== 1)
      throw new Error("Expected 1 credit used");
    console.log("Test 8 Passed!");

    // --- Test 9: MCP Detection via Well-Known Path ---
    console.log("\n--- Test 9: MCP Detection via Well-Known Path ---");
    const mcpWellknownRes = await client.post("/api/extract", {
      url: `http://localhost:${PORT_WITH_MCP}/wellknown-trigger`,
    });

    console.log("Status Code:", mcpWellknownRes.status);
    console.log("Body:", JSON.stringify(mcpWellknownRes.data, null, 2));
    if (mcpWellknownRes.status !== 200) throw new Error("Test 9 Failed");
    if (mcpWellknownRes.data.source_layer !== "mcp_server")
      throw new Error(
        `Expected mcp_server, got: ${mcpWellknownRes.data.source_layer}`,
      );
    if (
      mcpWellknownRes.data.page.actions[0].endpoint !==
      "http://localhost:4002/.well-known/mcp.json"
    )
      throw new Error("Endpoint mismatch");
    if (mcpWellknownRes.data.credits_used !== 1)
      throw new Error("Expected 1 credit used");
    console.log("Test 9 Passed!");

    console.log("\n--- All integration tests completed successfully! ---");
  } catch (error) {
    console.error("\n❌ Integration Test Suite Failed:", error.message);
    process.exitCode = 1;
  } finally {
    // Teardown
    console.log("\n[Teardown] Cleaning up servers and connections...");
    if (targetServer1) targetServer1.close();
    if (targetServer2) targetServer2.close();
    if (targetServer3) targetServer3.close();
    db.close();
    process.exit(process.exitCode || 0);
  }
}

// Run the suite
runTests();
