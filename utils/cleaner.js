const cheerio = require("cheerio");

/**
 * Strips script, style, nav, footer, head, and iframe tags.
 * Normalizes extra whitespace and extracts raw text representation for parsing.
 * @param {string} html - Raw web page HTML content
 * @returns {string} Cleaned plain text
 */
function cleanHtml(html) {
  if (typeof html !== "string") return "";

  const $ = cheerio.load(html);

  // Remove interactive scripts, style wrappers, header structures, and footers
  $(
    "script, style, link, noscript, iframe, svg, nav, footer, header, head, aside",
  ).remove();

  // Extract content
  const text = $("body").text() || $.text();

  // Normalize consecutive whitespace down to a single space
  return text.replace(/\s+/g, " ").trim();
}

module.exports = cleanHtml;
