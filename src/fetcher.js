// Messari API client.
// Docs: https://messari.io/api/docs
// Requires MESSARI_API_KEY (free signup at https://messari.io/api).

const BASE = "https://data.messari.io/api";

function headers(apiKey) {
  return { accept: "application/json", "x-messari-api-key": apiKey };
}

async function callJson(url, apiKey) {
  if (!apiKey) {
    const e = new Error("MESSARI_API_KEY not configured. Free signup at https://messari.io/api.");
    e.status = 503;
    throw e;
  }
  const res = await fetch(url, { headers: headers(apiKey) });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const e = new Error(`Messari upstream ${res.status}: ${text.slice(0, 240)}`);
    e.status = res.status === 401 || res.status === 403 ? 503 : 502;
    throw e;
  }
  return res.json();
}

export async function fetchMessariProfile({ apiKey, asset, fields }) {
  if (!asset) { const e = new Error("`asset` is required"); e.status = 400; throw e; }
  const params = new URLSearchParams();
  if (fields) params.set("fields", String(fields));
  const qs = params.toString();
  const url = `${BASE}/v2/assets/${encodeURIComponent(asset)}/profile${qs ? `?${qs}` : ""}`;
  const data = await callJson(url, apiKey);
  return { source: "messari.io", endpoint: "v2/assets/:id/profile", asset, data };
}

export async function fetchMessariMetrics({ apiKey, asset }) {
  if (!asset) { const e = new Error("`asset` is required"); e.status = 400; throw e; }
  const url = `${BASE}/v1/assets/${encodeURIComponent(asset)}/metrics`;
  const data = await callJson(url, apiKey);
  return { source: "messari.io", endpoint: "v1/assets/:id/metrics", asset, data };
}

export async function fetchMessariNews({ apiKey, asset, limit }) {
  const cap = Math.max(1, Math.min(100, Number(limit) || 25));
  const path = asset ? `/v1/news/${encodeURIComponent(asset)}` : `/v1/news`;
  const params = new URLSearchParams({ limit: String(cap) });
  const url = `${BASE}${path}?${params}`;
  const data = await callJson(url, apiKey);
  return { source: "messari.io", endpoint: "v1/news", asset: asset || null, data };
}
