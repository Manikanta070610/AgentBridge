const axios = require("axios");

/**
 * Probes and detects local/cloud LLM inference servers running on the machine.
 */
async function detectInference() {
  console.log(
    "[InferenceDetector] Auto-detecting local LLM inference engines...",
  );

  // 1. Probe local Ollama instance (default port 11434)
  try {
    const ollamaUrl = "http://127.0.0.1:11434";
    const response = await axios.get(`${ollamaUrl}/api/tags`, {
      timeout: 1500,
    });
    if (
      response.status === 200 &&
      response.data.models &&
      response.data.models.length > 0
    ) {
      // Find a model preference (prefer qwen or gemma if available)
      let selectedModel = response.data.models[0].name;
      for (const m of response.data.models) {
        if (m.name.includes("qwen") || m.name.includes("gemma")) {
          selectedModel = m.name;
          break;
        }
      }
      console.log(
        `[InferenceDetector] Found Ollama running at ${ollamaUrl}. Selected model: ${selectedModel}`,
      );
      return {
        provider: "local",
        endpoint: `${ollamaUrl}/api/generate`,
        model: selectedModel,
      };
    }
  } catch (err) {
    // Ollama offline or failed
  }

  // 2. Probe local LM Studio (default port 1234)
  try {
    const lmUrl = "http://127.0.0.1:1234";
    const response = await axios.get(`${lmUrl}/v1/models`, { timeout: 1500 });
    if (
      response.status === 200 &&
      response.data.data &&
      response.data.data.length > 0
    ) {
      const selectedModel = response.data.data[0].id;
      console.log(
        `[InferenceDetector] Found LM Studio running at ${lmUrl}. Selected model: ${selectedModel}`,
      );
      return {
        provider: "api",
        endpoint: `${lmUrl}/v1/chat/completions`,
        model: selectedModel,
        apiKey: "lm-studio",
      };
    }
  } catch (err) {
    // LM Studio offline or failed
  }

  // 3. Probe vLLM / LocalAI / OpenAI compatible server running on standard port 8000
  try {
    const localOpenAiUrl = "http://127.0.0.1:8000";
    const response = await axios.get(`${localOpenAiUrl}/v1/models`, {
      timeout: 1500,
    });
    if (
      response.status === 200 &&
      response.data.data &&
      response.data.data.length > 0
    ) {
      const selectedModel = response.data.data[0].id;
      console.log(
        `[InferenceDetector] Found OpenAI-compatible server at ${localOpenAiUrl}. Selected model: ${selectedModel}`,
      );
      return {
        provider: "api",
        endpoint: `${localOpenAiUrl}/v1/chat/completions`,
        model: selectedModel,
        apiKey: "not-needed",
      };
    }
  } catch (err) {
    // OpenAI compatible server offline or failed
  }

  // 4. Fallback to configured Env variables (Cloud or manual override)
  if (
    process.env.AI_API_KEY &&
    process.env.AI_API_KEY !== "your_cloud_key_here"
  ) {
    console.log(
      "[InferenceDetector] Using configured Cloud AI Provider from environment variables.",
    );
    return {
      provider: "api",
      endpoint:
        process.env.AI_API_URL || "https://api.openai.com/v1/chat/completions",
      model: process.env.AI_MODEL_NAME || "llama-3.3-70b-specdec",
      apiKey: process.env.AI_API_KEY,
    };
  }

  // 5. Hardcoded Fallback (Ollama default setup)
  console.log(
    "[InferenceDetector] No active local inference engine detected. Using fallback default Ollama setup.",
  );
  return {
    provider: "local",
    endpoint: "http://127.0.0.1:11434/api/generate",
    model: "gemma4:e2b",
  };
}

module.exports = detectInference;
