const express = require("express");
const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());

// Logger middleware to print incoming requests
app.use((req, res, next) => {
  console.log(
    `[MockServer] ${req.method} ${req.url} - Accept: ${req.headers["accept"] || "*/*"}`,
  );
  next();
});

// 1. /mock/mcp: Returns WebMCP headers, link tags, and JSON api-catalogs
app.get("/mock/mcp", (req, res) => {
  // Set the Link header advertising the MCP server endpoint
  res.setHeader(
    "Link",
    `<http://localhost:${PORT}/mock/mcp/sse>; rel="mcp-server"`,
  );

  // Return HTML including a <link> tag pointing to the MCP endpoint
  res.status(200).send(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>MCP Advertised Portal</title>
        <link rel="mcp-server" href="http://localhost:${PORT}/mock/mcp/sse" />
      </head>
      <body>
        <h1>Legacy Portal with Native AI Capabilities</h1>
        <p>This page advertises a Model Context Protocol (MCP) server endpoint via the HTTP Link header and the HTML link tag.</p>
        <div id="mcp-details">
          <p>MCP SSE Connection URL: <code>http://localhost:${PORT}/mock/mcp/sse</code></p>
        </div>
      </body>
    </html>
  `);
});

// Sub-route simulating the SSE endpoint for MCP
app.get("/mock/mcp/sse", (req, res) => {
  res.status(200).json({
    mcp: true,
    transport: "sse",
    capabilities: {
      tools: {
        list: true,
      },
      resources: {
        list: true,
      },
    },
    tools: [
      {
        name: "query_station_schedule",
        description: "Get train departures and arrivals for a given station",
        inputSchema: {
          type: "object",
          properties: {
            station: { type: "string" },
          },
          required: ["station"],
        },
      },
    ],
  });
});

// 2. /mock/markdown: Inspects headers and returns clean markdown or noisy HTML
app.get("/mock/markdown", (req, res) => {
  const acceptHeader = req.headers["accept"] || "";

  if (acceptHeader.includes("text/markdown")) {
    // If client negotiates for markdown, return clean markdown representation
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.status(200).send(`
# Station Booking Portal

Welcome to the direct agent interface. Use the actions below to query and book tickets.

## Actions

- **Search Trains**
  - Method: POST
  - Endpoint: /api/trains/search
  - Parameters:
    - \`source_station\` (string, required)
    - \`destination_station\` (string, required)
    - \`travel_date\` (string, YYYY-MM-DD, required)
`);
  }

  // Otherwise, return noisy, legacy HTML with sidebars, nav links, and ads
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(200).send(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Station Booking Home Page</title>
      </head>
      <body>
        <header>
          <nav>
            <a href="/home">Home</a> | <a href="/about">About Us</a> | <a href="/contact">Support</a>
          </nav>
        </header>
        <div class="row">
          <aside class="left-sidebar">
            <h3>Special Deals!</h3>
            <p>Get 20% off by using code AGENT20 on your next booking!</p>
          </aside>
          <main>
            <h1>Station Booking Portal</h1>
            <p>Welcome! We offer train ticket reservation services across the country. Please navigate using the menu above.</p>
          </main>
          <aside class="right-ad-bar">
            <div>[SPONSORED AD] Book hotels near stations!</div>
          </aside>
        </div>
        <footer>
          <p>&copy; 2026 Train Station Booking Inc. All rights reserved.</p>
        </footer>
      </body>
    </html>
  `);
});

// 3. /mock/llms-txt: Simulates a domain hosting a valid llms.txt file at the root
app.get("/mock/llms-txt", (req, res) => {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.status(200).send(`
# Train Booking Service (llms.txt)

Information for LLMs and AI Agents interacting with the Train Station Booking API.

## Main Endpoints

- GET /mock/clean-html: Legacy HTML search form
- POST /api/trains/book: Perform reservation (requires credits)

## Instructions

When automated agents interact with this domain, prefer parsing the structured forms on /mock/clean-html, or fallback to Gemma parsing on complex layout templates.
`);
});

// Shortcut/Alias redirecting a direct /llms.txt path query to /mock/llms-txt
app.get("/llms.txt", (req, res) => {
  res.redirect("/mock/llms-txt");
});

// 4. /mock/clean-html: Returns a simple legacy webpage with native forms for Cheerio extraction
app.get("/mock/clean-html", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(200).send(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Station Travel Search</title>
      </head>
      <body>
        <h1>Find Trains and Departures</h1>
        <p>Please enter your trip details below to locate active transit routes.</p>
        
        <form action="/api/trains/search" method="POST" id="search-form">
          <div class="form-group">
            <label for="source">Source Station:</label>
            <input type="text" id="source" name="source_station" placeholder="Enter starting station" required />
          </div>
          <div class="form-group">
            <label for="destination">Destination Station:</label>
            <input type="text" id="destination" name="destination_station" placeholder="Enter arrival station" required />
          </div>
          <div class="form-group">
            <label for="date">Travel Date:</label>
            <input type="date" id="date" name="travel_date" required />
          </div>
          <button type="submit" id="submit-btn">Search Routes</button>
        </form>
      </body>
    </html>
  `);
});

// 5. /mock/opaque: Returns heavily obfuscated, script-rendered HTML to force Gemma fallback
app.get("/mock/opaque", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(200).send(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Loading Route Schedule...</title>
        <style>
          body { font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; }
          #loader { font-size: 24px; color: #555; }
        </style>
      </head>
      <body>
        <div id="loader">Fetching transit ledger database, please wait...</div>
        
        <!-- JavaScript rendering obfuscated structures dynamically -->
        <script>
          (function() {
            setTimeout(function() {
              var container = document.createElement('div');
              container.id = 'obfuscated-content';
              
              var header = document.createElement('h2');
              header.innerText = 'Dynamic Ledger Index';
              container.appendChild(header);

              var desc = document.createElement('p');
              desc.innerText = 'This scheduling index requires dynamic rendering. Current schedule target is active.';
              container.appendChild(desc);

              // Obfuscated elements hidden inside cryptically built tables
              var tbl = document.createElement('table');
              var tr = document.createElement('tr');
              var td = document.createElement('td');
              td.innerHTML = 'Station Code: <b>NDLS</b> &rarr; <b>BCT</b>';
              tr.appendChild(td);
              tbl.appendChild(tr);
              container.appendChild(tbl);

              document.body.innerHTML = '';
              document.body.appendChild(container);
            }, 50);
          })();
        </script>
      </body>
    </html>
  `);
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({ status: "OK" });
});

app.listen(PORT, () => {
  console.log(`[MockServer] Local Web Simulator running on port ${PORT}`);
});
