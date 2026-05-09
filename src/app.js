import { Hono } from "hono";
import { paymentMiddleware } from "x402-hono";
import { paidCallsCapture, mountPaidCallsAdmin } from "./paid-calls.js";
import { createFacilitatorConfig } from "@coinbase/x402";
import { fetchMessariMetrics, fetchMessariNews, fetchMessariProfile } from "./fetcher.js";
import { mcpHandler, mcpInfoHandler } from "./mcp.js";

import agentCard from "./static/.well-known/agent-card.json" with { type: "json" };
import mcpManifest from "./static/.well-known/mcp.json" with { type: "json" };
import aiPlugin from "./static/.well-known/ai-plugin.json" with { type: "json" };
import openapiYaml from "./static/openapi.yaml";
import agentDiscoveryHtml from "./static/agent-discovery.html";

const PAY_TO = process.env.PAY_TO_ADDRESS;
const NETWORK = process.env.X402_NETWORK || "base";
const FACILITATOR_URL = process.env.X402_FACILITATOR_URL;
const CDP_API_KEY_ID = process.env.CDP_API_KEY_ID;
const CDP_API_KEY_SECRET = process.env.CDP_API_KEY_SECRET;
const API_KEY = process.env.MESSARI_API_KEY;

const FACILITATOR =
  CDP_API_KEY_ID && CDP_API_KEY_SECRET
    ? createFacilitatorConfig(CDP_API_KEY_ID, CDP_API_KEY_SECRET)
    : FACILITATOR_URL
    ? { url: FACILITATOR_URL }
    : undefined;

const SERVICE_SLUG = "messari-mcp";
const PRICE_BY_PATH = {
  "/v1/asset_profile": 20000,
  "/v1/asset_metrics": 50000,
  "/v1/news": 5000,
};

const app = new Hono();

app.get("/healthz", (c) =>
  c.json({
    ok: true,
    service: "messari-mcp",
    sources: ["Messari API v1"], messari_api_key_configured: Boolean(API_KEY),
  })
);

// Discovery surfaces — UNPAID. Mounted before the paywall.
app.get("/.well-known/agent-card.json", (c) => c.json(agentCard));
app.get("/.well-known/mcp.json", (c) => c.json(mcpManifest));
app.get("/.well-known/ai-plugin.json", (c) => c.json(aiPlugin));
app.get("/openapi.yaml", (c) =>
  c.text(openapiYaml, 200, { "content-type": "application/yaml" })
);
app.get("/agent-discovery", (c) => c.html(agentDiscoveryHtml));

// MCP transport — unpaid (catalog discovery).
app.get("/mcp", mcpInfoHandler);
app.post("/mcp", mcpHandler);

app.get("/", (c) =>
  c.json({
    service: "messari-mcp",
    version: "0.1.0",
    description: "Pay-per-call MCP for Messari's institutional-grade crypto research API (asset profiles, market metrics, news). USDC on Base via x402.",
    source: { name: "Messari API v1", url: "https://messari.io/api", docs: "https://messari.io/api/docs" },
    endpoints: {
      "POST /v1/asset_profile": { price: "$0.02", network: NETWORK, source: "Messari API v1", auth_required: API_KEY ? "configured" : "MESSARI_API_KEY missing — endpoint will return 503" },
      "POST /v1/asset_metrics": { price: "$0.05", network: NETWORK, source: "Messari API v1", auth_required: API_KEY ? "configured" : "MESSARI_API_KEY missing — endpoint will return 503" },
      "POST /v1/news": { price: "$0.005", network: NETWORK, source: "Messari API v1", auth_required: API_KEY ? "configured" : "MESSARI_API_KEY missing — endpoint will return 503" }
    },
    pay_to: PAY_TO || null,
    repo: "https://github.com/sebastiancoombs/messari-mcp",
  })
);

if (PAY_TO) {
  app.use(
    paymentMiddleware(
      PAY_TO,
      {
        "POST /v1/asset_profile": {
          price: "$0.02",
          network: NETWORK,
          config: {
            description: "Asset profile (project background, supply schedule, governance, technology, ecosystem) via Messari /v2/assets/:id/profile. $0.02.",
            discoverable: true,
            inputSchema: {
              bodyType: "json",
              bodyFields: {
              asset: { type: "string", description: "Asset symbol or slug (e.g., bitcoin, eth)", example: "bitcoin" },
              fields: { type: "string", description: "Comma-separated profile sections (optional)", example: "general,economics" },
              },
            },
          },
        },
        "POST /v1/asset_metrics": {
          price: "$0.05",
          network: NETWORK,
          config: {
            description: "Current market metrics (price, supply, market cap, ROI, on-chain stats) via Messari /v2/assets/:id/metrics. $0.05.",
            discoverable: true,
            inputSchema: {
              bodyType: "json",
              bodyFields: {
              asset: { type: "string", description: "Asset symbol or slug", example: "bitcoin" },
              },
            },
          },
        },
        "POST /v1/news": {
          price: "$0.005",
          network: NETWORK,
          config: {
            description: "Latest crypto news headlines via Messari /news. $0.005.",
            discoverable: true,
            inputSchema: {
              bodyType: "json",
              bodyFields: {
              asset: { type: "string", description: "Filter to a specific asset (optional)", example: "bitcoin" },
              limit: { type: "integer", description: "Max headlines (1\u2013100)", example: 25 },
              },
            },
          },
        },
      },
      FACILITATOR
    )
  );
  app.use(paidCallsCapture({ service: SERVICE_SLUG, priceByPath: PRICE_BY_PATH }));
  console.log(
    `[startup] facilitator=${
      CDP_API_KEY_ID && CDP_API_KEY_SECRET
        ? "coinbase-cdp"
        : FACILITATOR_URL || "x402.org-default"
    } messari_api_key=${API_KEY ? "configured" : "missing"}`
  );
} else {
  console.warn("[startup] PAY_TO_ADDRESS not set — running in UNPAID mode.");
}

app.post("/v1/asset_profile", async (c) => {
  let body;
  try { body = await c.req.json(); } catch { body = {}; }
  const { asset, fields } = body || {};
  try {
    const out = await fetchMessariProfile({ apiKey: API_KEY, asset, fields });
    return c.json(out);
  } catch (err) {
    const status = err.status || 500;
    return c.json({ error: "fetchMessariProfile_failed", message: String(err.message || err) }, status);
  }
});

app.post("/v1/asset_metrics", async (c) => {
  let body;
  try { body = await c.req.json(); } catch { body = {}; }
  const { asset } = body || {};
  try {
    const out = await fetchMessariMetrics({ apiKey: API_KEY, asset });
    return c.json(out);
  } catch (err) {
    const status = err.status || 500;
    return c.json({ error: "fetchMessariMetrics_failed", message: String(err.message || err) }, status);
  }
});

app.post("/v1/news", async (c) => {
  let body;
  try { body = await c.req.json(); } catch { body = {}; }
  const { asset, limit } = body || {};
  try {
    const out = await fetchMessariNews({ apiKey: API_KEY, asset, limit });
    return c.json(out);
  } catch (err) {
    const status = err.status || 500;
    return c.json({ error: "fetchMessariNews_failed", message: String(err.message || err) }, status);
  }
});

mountPaidCallsAdmin(app);

export { app };
