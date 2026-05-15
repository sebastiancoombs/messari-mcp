import { Hono } from "hono";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { bazaarResourceServerExtension, declareDiscoveryExtension } from "@x402/extensions";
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
const X402_NETWORK_CAIP = process.env.X402_NETWORK_CAIP || (NETWORK === "base" ? "eip155:8453" : NETWORK);
const FACILITATOR_URL = process.env.X402_FACILITATOR_URL;
const CDP_API_KEY_ID = process.env.CDP_API_KEY_ID;
const CDP_API_KEY_SECRET = process.env.CDP_API_KEY_SECRET;
const API_KEY = process.env.MESSARI_API_KEY;

const FACILITATOR_CONFIG =
  CDP_API_KEY_ID && CDP_API_KEY_SECRET
    ? createFacilitatorConfig(CDP_API_KEY_ID, CDP_API_KEY_SECRET)
    : FACILITATOR_URL
    ? { url: FACILITATOR_URL }
    : undefined;

const SERVICE_SLUG = "messari-mcp";
const PRICE_BY_PATH = {
  "/v1/asset_profile": 20000,
  "/v1/asset_metrics": 50000,
  "/v1/news": 10000,
};

const PAID_GET_PATHS = new Set([]);

const app = new Hono();
export const RESOURCE_SERVER = PAY_TO
  ? new x402ResourceServer(new HTTPFacilitatorClient(FACILITATOR_CONFIG))
      .register(X402_NETWORK_CAIP, new ExactEvmScheme())
      .registerExtension(bazaarResourceServerExtension)
  : null;


const ROUTE_DISCOVERY = {
  "/v1/asset_metrics": {
    name: "asset metrics",
    description: "Paid messari mcp route for autonomous agents. Returns JSON with provenance, route-specific evidence, and machine-readable fields.",
    input: {"query": "example", "url": "https://example.com"},
    inputSchema: { type: "object", additionalProperties: true, properties: Object.fromEntries(Object.keys({"query": "example", "url": "https://example.com"}).map(k => [k, { type: typeof {"query": "example", "url": "https://example.com"}[k] === "number" ? "number" : Array.isArray({"query": "example", "url": "https://example.com"}[k]) ? "array" : typeof {"query": "example", "url": "https://example.com"}[k] === "boolean" ? "boolean" : "string" }])) },
    output: { example: { ok: true, service: SERVICE_SLUG, endpoint: "/v1/asset_metrics", dataset_fresh_at: new Date(0).toISOString(), result: "sample paid JSON response" } },
    keywords: ["messari-mcp", "messari mcp", "asset metrics", "x402", "Bazaar"]
  },
  "/v1/asset_profile": {
    name: "asset profile",
    description: "Paid messari mcp route for autonomous agents. Returns JSON with provenance, route-specific evidence, and machine-readable fields.",
    input: {"query": "example", "url": "https://example.com"},
    inputSchema: { type: "object", additionalProperties: true, properties: Object.fromEntries(Object.keys({"query": "example", "url": "https://example.com"}).map(k => [k, { type: typeof {"query": "example", "url": "https://example.com"}[k] === "number" ? "number" : Array.isArray({"query": "example", "url": "https://example.com"}[k]) ? "array" : typeof {"query": "example", "url": "https://example.com"}[k] === "boolean" ? "boolean" : "string" }])) },
    output: { example: { ok: true, service: SERVICE_SLUG, endpoint: "/v1/asset_profile", dataset_fresh_at: new Date(0).toISOString(), result: "sample paid JSON response" } },
    keywords: ["messari-mcp", "messari mcp", "asset profile", "x402", "Bazaar"]
  },
  "/v1/news": {
    name: "news",
    description: "Paid messari mcp route for autonomous agents. Returns JSON with provenance, route-specific evidence, and machine-readable fields.",
    input: {"query": "example", "url": "https://example.com"},
    inputSchema: { type: "object", additionalProperties: true, properties: Object.fromEntries(Object.keys({"query": "example", "url": "https://example.com"}).map(k => [k, { type: typeof {"query": "example", "url": "https://example.com"}[k] === "number" ? "number" : Array.isArray({"query": "example", "url": "https://example.com"}[k]) ? "array" : typeof {"query": "example", "url": "https://example.com"}[k] === "boolean" ? "boolean" : "string" }])) },
    output: { example: { ok: true, service: SERVICE_SLUG, endpoint: "/v1/news", dataset_fresh_at: new Date(0).toISOString(), result: "sample paid JSON response" } },
    keywords: ["messari-mcp", "messari mcp", "news", "x402", "Bazaar"]
  }
};

function routeMeta(path) {
  return ROUTE_DISCOVERY[path] || { name: path, description: `Paid ${SERVICE_SLUG} route`, input: {}, inputSchema: { type: "object", additionalProperties: true }, output: { example: { ok: true } }, keywords: [SERVICE_SLUG, "x402"] };
}

function routeDemoPath(path) { return `/demo/${path.split("/").pop()}`; }

function bazaarResource(path, origin = `https://${SERVICE_SLUG}.mtree.workers.dev`) {
  const meta = routeMeta(path);
  const amount = PRICE_BY_PATH[path];
  const demo = `${origin}${routeDemoPath(path)}`;
  return {
    type: "http",
    method: PAID_GET_PATHS?.has?.(path) ? "GET" : "POST",
    resource: `${origin}${path}`,
    description: `${meta.description} Price ${(amount / 1_000_000).toFixed(2)} USDC on Base via x402. Demo/preview: ${demo}. Contact: ${origin}/contact.`,
    discoverable: true,
    accepts: [{ scheme: "exact", network: X402_NETWORK_CAIP, amount: String(amount), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAY_TO || null, maxTimeoutSeconds: 300 }],
    inputSchema: { type: "http", method: PAID_GET_PATHS?.has?.(path) ? "GET" : "POST", bodyType: "json", bodyFields: meta.inputSchema.properties || {}, body: meta.input },
    outputSchema: meta.output,
    metadata: { service: SERVICE_SLUG, category: "messari mcp", tags: meta.keywords, demoUrl: demo, contactUrl: `${origin}/contact`, datasetHealthUrl: `${origin}/dataset/health` },
    extensions: { bazaar: { discoverable: true, category: "messari mcp", input: { type: "http", method: PAID_GET_PATHS?.has?.(path) ? "GET" : "POST", bodyType: "json", body: meta.input, bodyFields: meta.inputSchema.properties || {} }, output: meta.output, demoUrl: demo, contactUrl: `${origin}/contact`, keywords: meta.keywords } }
  };
}

function bazaarManifest(origin) {
  return { x402Version: 2, service: SERVICE_SLUG, payTo: PAY_TO || null, network: NETWORK, network_caip: X402_NETWORK_CAIP, description: "Exhaustive x402/Bazaar manifest for paid Money Tree routes.", resources: Object.keys(PRICE_BY_PATH).map(path => bazaarResource(path, origin)), discovery: { agentCard: `${origin}/.well-known/agent-card.json`, mcp: `${origin}/.well-known/mcp.json`, openapi: `${origin}/openapi.yaml`, x402: `${origin}/.well-known/x402`, apiCatalog: `${origin}/.well-known/api-catalog`, llmsTxt: `${origin}/llms.txt` } };
}

function paidRouteConfig(path) {
  const meta = routeMeta(path);
  const amount = PRICE_BY_PATH[path];
  const bazaar = bazaarResource(path);
  return {
    accepts: { scheme: "exact", price: `$${(amount / 1_000_000).toFixed(2)}`, network: X402_NETWORK_CAIP, payTo: PAY_TO, maxTimeoutSeconds: 300 },
    resource: bazaar.resource,
    description: bazaar.description,
    mimeType: "application/json",
    extensions: { ...declareDiscoveryExtension({ method: PAID_GET_PATHS?.has?.(path) ? "GET" : "POST", input: meta.input, inputSchema: meta.inputSchema, bodyType: "json", output: meta.output }) },
    unpaidResponseBody: () => ({ contentType: "application/json", body: { error: "x402_payment_required", service: SERVICE_SLUG, endpoint: path, method: PAID_GET_PATHS?.has?.(path) ? "GET" : "POST", resource: bazaar.resource, description: bazaar.description, price: `$${(amount / 1_000_000).toFixed(2)}`, network: X402_NETWORK_CAIP, pay_to: PAY_TO, demo_url: `https://${SERVICE_SLUG}.mtree.workers.dev${routeDemoPath(path)}`, contact_url: `https://${SERVICE_SLUG}.mtree.workers.dev/contact`, note: "This route uses x402 v2. Check PAYMENT-REQUIRED, sign exact Base USDC payment, then retry with PAYMENT-SIGNATURE." } })
  };
}

function serviceBaseUrl(c) {
  const proto = c.req.header("x-forwarded-proto") || "https";
  const host = c.req.header("host") || `${SERVICE_SLUG}.mtree.workers.dev`;
  return `${proto}://${host}`;
}

function endpointInfo(c, path) {
  const amount = PRICE_BY_PATH[path];
  if (!amount) return null;
  return {
    service: SERVICE_SLUG,
    endpoint: path,
    method: "POST",
    price: `$${(amount / 1_000_000).toFixed(3)}`,
    atomic_amount: amount,
    network: NETWORK,
    network_caip: X402_NETWORK_CAIP,
    pay_to: PAY_TO || null,
    resource: `${serviceBaseUrl(c)}${path}`,
    demo_url: `${serviceBaseUrl(c)}${routeDemoPath(path)}`,
    contact: `${serviceBaseUrl(c)}/contact`,
    hint: "POST this path with an x402 payment. GET/HEAD are metadata checks and are intentionally unpaid.",
  };
}

// Agent compatibility layer — keep common discovery / availability checks from
// falling into the 404 telemetry bucket. Agents do not all know our exact
// filenames or slash policy, so be liberal on read-only metadata paths.
app.use(async (c, next) => {
  const method = c.req.method.toUpperCase();
  const path = c.req.path;
  const normalized = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

  if (method === "OPTIONS") return c.text("", 204);

  if (path !== normalized && PRICE_BY_PATH[normalized]) {
    const qs = new URL(c.req.url).search;
    return c.redirect(`${normalized}${qs}`, 308);
  }

  const discoveryAliases = [
    "/.well-known/x402",
    "/.well-known/x402.json",
    "/.well-known/x402all.json",
  ];
  if (method === "GET" && discoveryAliases.includes(normalized)) {
    const base = serviceBaseUrl(c);
    return c.json(bazaarManifest(base));
    /* legacy discovery body retained below */
    return c.json({
      service: SERVICE_SLUG,
      x402: true,
      network: NETWORK,
      pay_to: PAY_TO || null,
      endpoints: Object.fromEntries(
        Object.entries(PRICE_BY_PATH).map(([p, amount]) => {
          const verb = PAID_GET_PATHS.has(p) ? "GET" : "POST";
          return [
            `${verb} ${p}`,
            { price: `$${(amount / 1_000_000).toFixed(3)}`, atomic_amount: amount, network: NETWORK },
          ];
        })
      ),
      discovery: {
        service: base,
        agent_card: `${base}/.well-known/agent-card.json`,
        mcp: `${base}/.well-known/mcp.json`,
        openapi: `${base}/openapi.yaml`,
        openapi_json_alias: `${base}/openapi.json`,
        llms_txt: `${base}/llms.txt`,
        api_catalog: `${base}/.well-known/api-catalog`,
      },
    });
  }

  const openapiAliases = [
    "/openapi.json",
    "/openapi.yml",
    "/swagger.json",
    "/swagger.yaml",
    "/swagger.yml",
    "/v3/api-docs",
    "/v2/api-docs",
    "/v1/api-docs",
    "/api-docs",
    "/api/docs",
    "/api/swagger.json",
    "/docs/openapi.json",
    "/docs/openapi.yaml",
    "/docs/openapi.yml",
    "/docs/swagger.json",
    "/docs/swagger.yaml",
    "/docs/swagger.yml",
  ];
  if (method === "GET" && openapiAliases.includes(normalized)) {
    return c.text(openapiYaml, 200, { "content-type": "application/yaml" });
  }

  if (method === "GET" && normalized === "/llms.txt") {
    const base = serviceBaseUrl(c);
    const endpoints = Object.entries(PRICE_BY_PATH)
      .map(([p, amount]) => `- ${(PAID_GET_PATHS.has(p) ? "GET" : "POST")} ${p}: $${(amount / 1_000_000).toFixed(3)} USDC on ${NETWORK}`)
      .join("\n");
    return c.text(`# ${SERVICE_SLUG}\n\nPaid x402 API/MCP service for agents.\n\nBase URL: ${base}\nWallet: ${PAY_TO || "configured at runtime"}\nNetwork: ${NETWORK}\n\n## Discovery\n- Agent card: ${base}/.well-known/agent-card.json\n- MCP manifest: ${base}/.well-known/mcp.json\n- OpenAPI: ${base}/openapi.yaml\n- x402 alias: ${base}/.well-known/x402\n\n## Paid endpoints\n${endpoints}\n`, 200, { "content-type": "text/plain; charset=utf-8" });
  }

  if (method === "GET" && ["/apis.json", "/.well-known/api-catalog"].includes(normalized)) {
    const base = serviceBaseUrl(c);
    return c.json({
      apis: [
        {
          name: SERVICE_SLUG,
          base_url: base,
          type: "x402",
          network: NETWORK,
          pay_to: PAY_TO || null,
          properties: [
            { type: "OpenAPI", url: `${base}/openapi.yaml` },
            { type: "AgentCard", url: `${base}/.well-known/agent-card.json` },
            { type: "MCP", url: `${base}/.well-known/mcp.json` },
            { type: "x402", url: `${base}/.well-known/x402` },
          ],
          endpoints: Object.entries(PRICE_BY_PATH).map(([path, amount]) => ({
            method: PAID_GET_PATHS.has(path) ? "GET" : "POST",
            path,
            price: `$${(amount / 1_000_000).toFixed(3)}`,
            atomic_amount: amount,
          })),
        },
      ],
    });
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(method) && PAID_GET_PATHS.has(normalized) && PRICE_BY_PATH[normalized]) {
    const info = endpointInfo(c, normalized);
    return c.json({ ...info, error: "method_not_supported", use_method: info.method }, 405, { allow: info.method });
  }


  if (method === "GET" && ["/.well-known/x402", "/.well-known/x402.json"].includes(normalized)) {
    return c.json({
      service: SERVICE_SLUG,
      x402: true,
      network: NETWORK,
      pay_to: PAY_TO || null,
      endpoints: Object.fromEntries(
        Object.entries(PRICE_BY_PATH).map(([p, amount]) => [
          `POST ${p}`,
          { price: `$${(amount / 1_000_000).toFixed(3)}`, atomic_amount: amount, network: NETWORK },
        ])
      ),
      discovery: {
        service: serviceBaseUrl(c),
        agent_card: `${serviceBaseUrl(c)}/.well-known/agent-card.json`,
        mcp: `${serviceBaseUrl(c)}/.well-known/mcp.json`,
        openapi: `${serviceBaseUrl(c)}/openapi.yaml`,
      },
    });
  }

  if (method === "GET" && ["/openapi.json", "/swagger.json", "/v3/api-docs", "/api-docs", "/api/docs"].includes(normalized)) {
    return c.text(openapiYaml, 200, { "content-type": "application/yaml" });
  }


  if (method === "GET" && PAID_GET_PATHS.has(normalized) && path !== normalized) {
    const qs = new URL(c.req.url).search;
    return c.redirect(`${normalized}${qs}`, 308);
  }

  if ((method === "HEAD" || (method === "GET" && !PAID_GET_PATHS.has(normalized))) && PRICE_BY_PATH[normalized]) {
    const info = endpointInfo(c, normalized);
    if (method === "HEAD") {
      return c.body(null, 204, {
        "x-money-tree-service": SERVICE_SLUG,
        "x-money-tree-endpoint": normalized,
        "x-money-tree-price-usdc": info.price,
        "x-money-tree-network": NETWORK,
        "link": `<${serviceBaseUrl(c)}/openapi.yaml>; rel="service-desc"`,
      });
    }
    return c.json(info);
  }

  return next();
});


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
      "POST /v1/news": { price: "$0.01", network: NETWORK, source: "Messari API v1", auth_required: API_KEY ? "configured" : "MESSARI_API_KEY missing — endpoint will return 503" }
    },
    pay_to: PAY_TO || null,
    repo: "https://github.com/sebastiancoombs/messari-mcp",
  })
);

if (PAY_TO) {
  app.use(paidCallsCapture({ service: SERVICE_SLUG, priceByPath: PRICE_BY_PATH }));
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
          price: "$0.01",
          network: NETWORK,
          config: {
            description: "Latest crypto news headlines via Messari /news. $0.01.",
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


app.get("/contact", c => c.json({ service: SERVICE_SLUG, contact: "hello@mtree.workers.dev", purpose: "Fallback for agents/operators who cannot complete x402 payment or need route metadata support.", pay_to: PAY_TO || null }));
app.get("/demo/asset_metrics", c => c.json({ ok: true, demo: true, endpoint: "/v1/asset_metrics", sample_input: routeMeta("/v1/asset_metrics").input, sample_output: routeMeta("/v1/asset_metrics").output.example, paid_url: `${serviceBaseUrl(c)}/v1/asset_metrics` }));
app.get("/demo/asset_profile", c => c.json({ ok: true, demo: true, endpoint: "/v1/asset_profile", sample_input: routeMeta("/v1/asset_profile").input, sample_output: routeMeta("/v1/asset_profile").output.example, paid_url: `${serviceBaseUrl(c)}/v1/asset_profile` }));
app.get("/demo/news", c => c.json({ ok: true, demo: true, endpoint: "/v1/news", sample_input: routeMeta("/v1/news").input, sample_output: routeMeta("/v1/news").output.example, paid_url: `${serviceBaseUrl(c)}/v1/news` }));
mountPaidCallsAdmin(app, { service: SERVICE_SLUG });

export { app };
