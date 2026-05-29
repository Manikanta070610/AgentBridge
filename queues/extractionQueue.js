const axios = require("axios");
require("dotenv").config();

// In-Memory Queue with Concurrency Limit to replace Bull backed by Redis
class SimpleQueue {
  constructor(concurrency = 1) {
    this.concurrency = concurrency;
    this.running = 0;
    this.queue = [];
    this.processor = null;
    this.jobIdCounter = 0;
  }

  /**
   * Registers the worker processor function.
   */
  process(processor) {
    this.processor = processor;
  }

  /**
   * Adds a task to the queue and returns a mock job object.
   */
  async add(data) {
    const jobId = ++this.jobIdCounter;

    const finishedPromise = new Promise((resolve, reject) => {
      this.queue.push({
        job: { id: jobId, data },
        resolve,
        reject,
      });
    });

    // Schedule queue processing
    process.nextTick(() => this.next());

    return {
      id: jobId,
      finished: () => finishedPromise,
    };
  }

  /**
   * Processes the next item in the queue if concurrency limit allows.
   */
  async next() {
    if (this.running >= this.concurrency || this.queue.length === 0) {
      return;
    }

    const { job, resolve, reject } = this.queue.shift();
    this.running++;

    try {
      if (this.processor) {
        const result = await this.processor(job);
        resolve(result);
      } else {
        reject(new Error("No worker processor registered for queue"));
      }
    } catch (err) {
      reject(err);
    } finally {
      this.running--;
      // Schedule next item execution
      process.nextTick(() => this.next());
    }
  }
}

// Initialize the in-memory queue. Concurrency limit is set to 1.
const extractionQueue = new SimpleQueue(1);

// System prompt helper function
function getSystemPrompt(url) {
  return `You are a web semantic parsing agent. Your task is to extract structured semantic data from a cleaned web page text block.
Analyze the provided web text and return a valid JSON object matching the following structure. Output ONLY the JSON. Do NOT wrap the JSON in markdown code blocks.

JSON Structure:
{
  "intent": "A concise description of the page's purpose (e.g. login form, search portal)",
  "primary_content": "A summary of the main text block content",
  "entities": {
    "type": "Classification of the main entity type on this page",
    "fields": ["List of data fields or labels extracted from the text"]
  },
  "actions": [
    {
      "label": "Label of the interactive button or link",
      "type": "form_submit" or "click",
      "endpoint": "Target endpoint URL or path if visible/inferred, else empty string",
      "method": "POST" or "GET",
      "required_fields": ["List of fields needed for this action"]
    }
  ]
}

Target URL: ${url}
`;
}

/**
 * Robust JSON extraction helper that parses raw LLM output even if wrapped in markdown code blocks.
 */
function extractJsonFromString(str) {
  const trimmed = str.trim();
  try {
    return JSON.parse(trimmed);
  } catch (e) {
    // Attempt to extract content inside the first '{' and matching '}'
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch (innerErr) {
        throw new Error(
          `Regex matched block but failed to parse as JSON: ${innerErr.message}`,
        );
      }
    }
    throw new Error(
      `Failed to parse response as JSON: ${e.message}. Raw text: ${str}`,
    );
  }
}

// Register the worker processor
let inferenceConfig = null;
async function getInferenceConfig() {
  if (!inferenceConfig) {
    const detectInference = require("../utils/inferenceDetector");
    inferenceConfig = await detectInference();
  }
  return inferenceConfig;
}

extractionQueue.process(async (job) => {
  const { text, url } = job.data;
  const config = await getInferenceConfig();
  const provider = config.provider;
  const modelName = config.model;

  console.log(
    `[Worker] Processing job ${job.id} using AI_PROVIDER=${provider}, model=${modelName} for URL: ${url}`,
  );

  let resultJson = null;
  if (provider === "local") {
    const prompt = getSystemPrompt(url) + `\n\nWeb Page Clean Text:\n${text}`;
    try {
      const response = await axios.post(
        config.endpoint,
        {
          model: modelName,
          prompt: prompt,
          format: "json",
          stream: false,
        },
        { timeout: 120000 },
      ); // 120s timeout for local LLMs

      const parsedOllama = response.data;
      const rawText = parsedOllama.response || "";
      resultJson = extractJsonFromString(rawText);
    } catch (err) {
      console.error("[Worker] Ollama Local LLM processing error:", err.message);
      throw new Error(`Ollama processing failed: ${err.message}`);
    }
  } else if (provider === "api") {
    const systemPrompt = getSystemPrompt(url);
    const apiURL = config.endpoint;
    const apiKey = config.apiKey;

    try {
      const response = await axios.post(
        apiURL,
        {
          model: modelName,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: text },
          ],
          response_format: { type: "json_object" },
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: 120000,
        },
      );

      const rawText = response.data.choices[0].message.content;
      resultJson = extractJsonFromString(rawText);
    } catch (err) {
      console.error("[Worker] API LLM processing error:", err.message);
      throw new Error(`API LLM processing failed: ${err.message}`);
    }
  } else {
    throw new Error(`Invalid AI_PROVIDER: ${provider}`);
  }

  // Format matching the expected inner schema
  return {
    source_layer:
      provider === "local" ? "gemma_fallback" : "cloud_api_fallback",
    confidence: 0.95,
    page: {
      url: url,
      intent: resultJson.intent || "Unknown intent",
      primary_content: resultJson.primary_content || "",
      entities: {
        type: (resultJson.entities && resultJson.entities.type) || "Unknown",
        fields: (resultJson.entities && resultJson.entities.fields) || [],
      },
      actions: resultJson.actions || [],
    },
  };
});

module.exports = extractionQueue;
