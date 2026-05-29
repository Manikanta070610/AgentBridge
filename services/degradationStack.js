const axios = require("axios");
const cheerio = require("cheerio");
const cleanHtml = require("../utils/cleaner");
const extractionQueue = require("../queues/extractionQueue");

/**
 * Resolves a relative URL against a base URL.
 */
function resolveUrl(baseUrl, relativeUrl) {
  try {
    return new URL(relativeUrl, baseUrl).href;
  } catch (e) {
    return relativeUrl;
  }
}

/**
 * Parses Link headers to detect advertised MCP endpoints.
 */
function extractMcpFromHeaders(headers) {
  const linkHeader = headers["link"];
  if (linkHeader) {
    const matches = linkHeader.match(
      /<([^>]+)>;\s*rel=["']?(mcp|mcp-server)["']?/i,
    );
    if (matches) {
      return matches[1];
    }
  }
  return null;
}

/**
 * Parses HTML <link> tags to detect advertised MCP endpoints.
 */
function extractMcpFromHtml(html, baseUrl) {
  try {
    const $ = cheerio.load(html);
    const linkEl = $('link[rel="mcp"], link[rel="mcp-server"]').first();
    if (linkEl.length > 0) {
      const href = linkEl.attr("href");
      if (href) {
        return resolveUrl(baseUrl, href);
      }
    }
  } catch (e) {
    // ignore
  }
  return null;
}

/**
 * Checks if a well-known mcp.json endpoint exists on the host.
 */
async function checkWellKnownMcp(url) {
  try {
    const parsedUrl = new URL(url);
    const wellKnownUrl = `${parsedUrl.protocol}//${parsedUrl.host}/.well-known/mcp.json`;
    const response = await axios.get(wellKnownUrl, { timeout: 3000 });
    if (response.status === 200) {
      return wellKnownUrl;
    }
  } catch (err) {
    // ignore
  }
  return null;
}

/**
 * Extracted basic metadata structure using Cheerio.
 */
function extractCheerioMetadata(html, url) {
  const $ = cheerio.load(html);

  const title =
    $("title").text().trim() || $("h1").first().text().trim() || "Unknown Page";

  // Extract inputs/labels for entities
  const fields = [];
  $("input, select, textarea").each((i, el) => {
    const name =
      $(el).attr("name") || $(el).attr("id") || $(el).attr("placeholder");
    if (name && !fields.includes(name)) {
      fields.push(name);
    }
  });

  const actions = [];

  // Extract forms
  $("form").each((i, formEl) => {
    const actionAttr = $(formEl).attr("action") || "";
    const methodAttr = ($(formEl).attr("method") || "GET").toUpperCase();
    const endpoint = resolveUrl(url, actionAttr);

    // Find fields in this form
    const formFields = [];
    $(formEl)
      .find("input, select, textarea")
      .each((j, inputEl) => {
        const name = $(inputEl).attr("name") || $(inputEl).attr("id");
        if (name && !formFields.includes(name)) {
          formFields.push(name);
        }
      });

    const submitBtn = $(formEl)
      .find('input[type="submit"], button[type="submit"], button')
      .first();
    const label =
      submitBtn.text().trim() || submitBtn.attr("value") || "Submit Form";

    actions.push({
      label: label,
      type: "form_submit",
      endpoint: endpoint,
      method: methodAttr,
      required_fields: formFields,
    });
  });

  // Extract top links (limit to first 5 to avoid clutter)
  $("a")
    .slice(0, 5)
    .each((i, linkEl) => {
      const hrefAttr = $(linkEl).attr("href") || "";
      if (
        hrefAttr &&
        !hrefAttr.startsWith("#") &&
        !hrefAttr.startsWith("javascript:")
      ) {
        const endpoint = resolveUrl(url, hrefAttr);
        const label = $(linkEl).text().trim() || "Link";
        actions.push({
          label: label,
          type: "click",
          endpoint: endpoint,
          method: "GET",
          required_fields: [],
        });
      }
    });

  return {
    url: url,
    intent: `Interact with page: ${title}`,
    primary_content: `Cheerio parsing succeeded for title: ${title}`,
    entities: {
      type: "Form/Interactive Document",
      fields: fields,
    },
    actions: actions,
  };
}

/**
 * Primary engine logic to execute the degradation stack.
 * @param {string} url - Target URL to parse
 */
async function executeDegradationStack(url) {
  console.log(`[DegradationStack] Executing stack for: ${url}`);

  let html = null;
  let responseHeaders = {};

  // --- LAYER 2: Content Negotiation ---
  try {
    const response = await axios.get(url, {
      headers: {
        Accept: "text/markdown, text/html, application/xhtml+xml",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      timeout: 10000,
    });

    html = response.data;
    responseHeaders = response.headers || {};

    // --- MCP Server Detection (Layer 1.5) ---
    let mcpEndpoint = extractMcpFromHeaders(responseHeaders);

    const contentType = (responseHeaders["content-type"] || "").toLowerCase();
    if (
      !mcpEndpoint &&
      contentType.includes("html") &&
      typeof html === "string"
    ) {
      mcpEndpoint = extractMcpFromHtml(html, url);
    }

    if (!mcpEndpoint) {
      mcpEndpoint = await checkWellKnownMcp(url);
    }

    if (mcpEndpoint) {
      console.log(`[DegradationStack] MCP Server Detected: ${mcpEndpoint}`);
      return {
        source_layer: "mcp_server",
        confidence: 1.0,
        page: {
          url: url,
          intent: "Interact via Model Context Protocol (MCP) server",
          primary_content: `This site advertises a native MCP server at: ${mcpEndpoint}`,
          entities: {
            type: "MCP Server Endpoint",
            fields: [],
          },
          actions: [
            {
              label: "Connect to MCP Server",
              type: "mcp_connection",
              endpoint: mcpEndpoint,
              method: "SSE",
              required_fields: [],
            },
          ],
        },
      };
    }

    // Check if the response content-type indicates markdown
    if (contentType.includes("markdown")) {
      console.log("[DegradationStack] Layer 2 Matched: Markdown Content Type");
      return {
        source_layer: "content_negotiation",
        confidence: 1.0,
        page: {
          url: url,
          intent: "Render markdown content directly",
          primary_content:
            typeof html === "string" ? html : JSON.stringify(html),
          entities: {
            type: "Markdown Document",
            fields: [],
          },
          actions: [],
        },
      };
    }
  } catch (error) {
    console.error(
      `[DegradationStack] Layer 2 Request Failed: ${error.message}`,
    );
    throw new Error(`Failed to retrieve target URL: ${error.message}`);
  }

  // --- LAYER 3: Discovery Index (llms.txt) ---
  try {
    const parsedUrl = new URL(url);
    const llmsTxtUrl = `${parsedUrl.protocol}//${parsedUrl.host}/llms.txt`;

    console.log(
      `[DegradationStack] Layer 3 checking Discovery Index at: ${llmsTxtUrl}`,
    );
    const llmsResponse = await axios.get(llmsTxtUrl, { timeout: 5000 });

    if (llmsResponse.status === 200 && typeof llmsResponse.data === "string") {
      console.log("[DegradationStack] Layer 3 Matched: llms.txt found");
      return {
        source_layer: "llms_txt",
        confidence: 0.95,
        page: {
          url: url,
          intent: "Read LLM-oriented discovery file",
          primary_content: llmsResponse.data,
          entities: {
            type: "Discovery Index",
            fields: [],
          },
          actions: [],
        },
      };
    }
  } catch (error) {
    console.log(
      `[DegradationStack] Layer 3 check failed or bypassed: ${error.message}`,
    );
  }

  // --- LAYER 4: Cheerio Extraction ---
  if (!html) {
    throw new Error("No HTML content available to parse in Cheerio Extraction");
  }

  const cleanedText = cleanHtml(html);

  // Heuristic for "straightforward" layout: cleaned text is relatively short (under 1500 chars)
  const isStraightforward = cleanedText.length < 1500;

  if (isStraightforward) {
    console.log(
      `[DegradationStack] Layer 4 Matched: Straightforward text length (${cleanedText.length} chars)`,
    );
    const pageMetadata = extractCheerioMetadata(html, url);
    return {
      source_layer: "cheerio",
      confidence: 0.85,
      page: pageMetadata,
    };
  }

  // --- LAYER 5: LLM Fallback (Bull Queue) ---
  console.log(
    `[DegradationStack] Layer 5 Triggered: Complex content layout (${cleanedText.length} chars)`,
  );

  try {
    // Add job to extractionQueue and wait for the worker to finish processing
    const job = await extractionQueue.add({ text: cleanedText, url });
    const result = await job.finished();
    return result;
  } catch (error) {
    console.error(
      `[DegradationStack] Layer 5 Queue Job Failed: ${error.message}`,
    );
    throw new Error(`LLM semantic extraction failed: ${error.message}`);
  }
}

module.exports = {
  executeDegradationStack,
};
