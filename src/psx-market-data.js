const { parseDocument } = require("htmlparser2");
const { selectAll } = require("css-select");
const { getAttributeValue, nextElementSibling, textContent } = require("domutils");

const MARKET_SUMMARY_URL = "https://www.psx.com.pk/market-summary/";
const CACHE_TTL_MS = 60_000;

let cache = { prices: null, fetchedAt: 0 };

// Returns the <td> siblings that follow a cell, in document order.
function followingCells(cell) {
  const cells = [];
  for (let el = nextElementSibling(cell); el; el = nextElementSibling(el)) {
    if (el.name === "td") cells.push(el);
  }
  return cells;
}

function parseMarketPrices(html) {
  const document = parseDocument(html);
  const prices = {};

  for (const symbolCell of selectAll("td.dataportal[data-srip]", document)) {
    const symbol = getAttributeValue(symbolCell, "data-srip")?.trim();
    if (!symbol) continue;

    // Current price is the 5th <td> sibling after the symbol cell:
    // LDCP, Open, High, Low, Current.
    const currentCell = followingCells(symbolCell)[4];
    if (!currentCell) continue;

    const currentText = textContent(currentCell).replace(/,/g, "").trim();
    // Number("") is 0, so skip blank cells explicitly.
    if (!currentText) continue;

    const price = Number(currentText);
    if (Number.isFinite(price)) {
      prices[symbol] = price;
    }
  }

  return prices;
}

/**
 * PSX has no official public API. This scrapes PSX's own market-summary
 * page (server-rendered HTML) for full ~690-symbol coverage, unlike
 * third-party aggregators that only mirror the ~100 most-liquid names.
 */
async function fetchPsxMarketPrices() {
  const now = Date.now();
  if (cache.prices && now - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.prices;
  }

  const response = await fetch(MARKET_SUMMARY_URL, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  if (!response.ok) {
    throw new Error("Failed to fetch PSX market data.");
  }

  const prices = parseMarketPrices(await response.text());
  // An empty result means the page layout changed or we got a block page.
  if (Object.keys(prices).length === 0) {
    throw new Error("No prices found in PSX market data.");
  }

  cache = { prices, fetchedAt: now };
  return prices;
}

module.exports = { fetchPsxMarketPrices };