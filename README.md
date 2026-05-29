# 🕸️ Agent Web Parser

> **Zero-Dependency Persistent Web Parsing Gateway for AI Agents.** Situate Agent Web Parser between autonomous LLM agents and the legacy web. Seamlessly navigate a **6-Layer Degradation Stack** using local persistent caching, MCP auto-discovery, clean markdown content negotiation, Cheerio parser parsing, and background task worker queue fallbacks.

---

```text
    ___                    __   _       __     __    ____                               
   /   | ____ ____  ____  / /_ | |     / /__  / /_  / __ \____ _________  _____ _____
  / /| |/ __ `/ _ \/ __ \/ __/ | | /| / / _ \/ __ \/ /_/ / __ `/ ___/ ___/ _ \/ ___/ 
 / ___ / /_/ /  __/ / / / /_   | |/ |/ /  __/ /_/ / ____/ /_/ / /  (__  )  __/ /   
/_/  |_\__, /\___/_/ /_/\__/   |__/|__/\___/_.___/_/    \__,_/_/  /____/\___/_/  
      /____/                                                                              

```

---

## ⚡ 100% Serverless Local-First Architecture

Agent Web Parser is architected to run as a high-performance, frictionless utility at the edge:

* **Zero PostgreSQL / MySQL setup:** Powered by SQLite (`better-sqlite3`) for persistent users and credits ledgering.
* **Zero Redis installation:** Caching is persistent and backed entirely inside a local `cache` SQLite table.
* **Zero RabbitMQ / Bull queue daemons:** Extraction concurrency scheduling is managed by a native in-process JavaScript concurrent queue.
* **Database & Cache Auto-init:** Connection database file `agent-web-parser.db` and all tables are initialized automatically on boot.

---

## 🚀 Key Features

* 📦 **One-Click Auto-Onboarding:** Dynamic environmental probing checks for a local Ollama daemon, configures the `.env` file, bootstraps SQLite, and seeds default test key credentials on your very first `npm install`.
* 🌐 **Bot Mitigation Resilient:** Out-of-the-box browser-like `User-Agent` headers spoofing to minimize `403 Forbidden` / `401` blocks on modern hosts like Wikipedia.
* 🛡️ **6-Layer Degradation Stack:** Resolves page semantic metadata using the cheapest and fastest layer available:
1. **Layer 1: Persistent SQLite Cache:** Serves cached results instantly (`0` credit charge).
2. **Layer 1.5: MCP Server Autodetect:** Auto-detects and connects to native Model Context Protocol (MCP) endpoints if advertised.
3. **Layer 2: Content Negotiation:** Resolves native markdown elements when `Accept: text/markdown` is supplied.
4. **Layer 3: Discovery Index (`llms.txt`):** Inspects domain documentation indexes.
5. **Layer 4: Cheerio Selector Extractor:** Parses clean HTML tables and forms under a 1500-char text threshold.
6. **Layer 5: LLM Fallback (In-Memory Queue):** Schedules and queue heavy layouts for local/remote LLM model engines.


* 🤖 **Smart Inference Autodetector:** Auto-detects running LLMs on Ollama (e.g., `gemma`, `qwen`), LM Studio, or vLLM/LocalAI servers.
* 💎 **Credit Tracking & API Auth:** Gated by `X-API-Key` headers, using atomic SQLite credit deductions to throttle agent request rates.

---

## 📊 Request Life Cycle

```mermaid
graph TD
    A[Agent API Request] --> B[Validate API Key & Check Credits]
    B --> C{SQLite Cache Hit?}
    C -- Yes (0 Credits) --> D[Return Cache Payload]
    C -- No --> E[Run 6-Layer Degradation Stack]
    E --> F{MCP Server Advertised?}
    F -- Yes (1 Credit) --> G[Return MCP Connection SSE Details]
    F -- No --> H{Markdown Content Negotiated?}
    H -- Yes (1 Credit) --> I[Return Raw Markdown Payload]
    H -- No --> J{llms.txt Discovery File Exists?}
    J -- Yes (1 Credit) --> K[Return Documentation Payload]
    J -- No --> L{Straightforward HTML < 1500 chars?}
    L -- Yes (2 Credits) --> M[Return Cheerio Extracted Actions & Forms]
    L -- No (10 Credits) --> N[Queue Job for LLM Fallback Worker]
    N --> O[Auto-Detected LLM Parse Ollama/LM Studio/Cloud API]
    O --> P[Deduct Credits Atomically & Save SQLite Cache]
    P --> Q[Return Clean Structured JSON Payload]

```

---

## 🛠️ Quick Start

### 1. Installation

Clone the repository and run:

```bash
npm install

```

*The auto-initializer script (`init-env.js`) will run post-install: it detects local Ollama settings, writes `.env`, creates `agent-web-parser.db`, and seeds a default `'pass'` credential.*

### 2. Run the Server

Launch the Express gateway:

```bash
npm start

```

### 3. Run the Mock Simulator

To test all parsing degradation layers offline without querying live anti-bot networks:

```bash
npm test

```

---

## 🔌 API Reference

### Extract Unified Structure

*Protects requests with API Key authentication headers and handles degradation parsing.*

* **Endpoint:** `POST /api/extract`
* **Headers:** `x-api-key: pass`
* **Body:**

```json
  {
    "url": "[https://example.com/login](https://example.com/login)"
  }

```

* **Response (Uniform JSON Output Schema):**

```json
  {
    "source_layer": "cheerio",
    "confidence": 0.85,
    "page": {
      "url": "http://localhost:4001/simple",
      "intent": "Interact with page: Simple Form Page",
      "primary_content": "Cheerio parsing succeeded for title: Simple Form Page",
      "entities": {
        "type": "Form/Interactive Document",
        "fields": ["username", "password"]
      },
      "actions": [
        {
          "label": "Login",
          "type": "form_submit",
          "endpoint": "http://localhost:4001/login",
          "method": "POST",
          "required_fields": ["username", "password"]
        }
      ]
    },
    "credits_used": 2,
    "credits_remaining": 98
  }

```

---

## ⚖️ Terms & Conditions Disclaimer

> [!WARNING]
> **DISCLAIMER OF LIABILITY AND TERMS OF USE**
> 1. **Compliance with Target Terms of Service:** Agent Web Parser is a parsing utility. You, the operator, are solely responsible for ensuring that all automated crawling, scraping, and parsing requests conducted via this software comply with the target website's Terms of Service, `robots.txt` guidelines, and local laws.
> 2. **No Warranty:** This software is provided "as is" and "with all faults," without warranty of any kind, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose, and non-infringement.
> 3. **Indemnification:** In no event shall the authors, contributors, or copyright holders of Agent Web Parser be liable for any claim, damages, or other liability, whether in an action of contract, tort, or otherwise, arising from, out of, or in connection with the software or the use or other dealings in the software.
> 
> 

