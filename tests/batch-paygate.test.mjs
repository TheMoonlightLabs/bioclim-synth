import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/app.mjs";
import { paygateUtf8ToBase64 } from "../src/paygate.mjs";

const mockUpstreamFetch = async (url) => {
  if (url.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xabc" }), { status: 200 });
  if (url.endsWith("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx9", network: "eip155:84532" }), { status: 200 });
  if (url.includes("ebi.ac.uk")) return new Response(JSON.stringify({ hitCount: 0, resultList: { result: [] } }), { status: 200 });
  if (url.includes("openalex.org")) return new Response(JSON.stringify({ meta: { count: 0 }, results: [] }), { status: 200 });
  return new Response("<feed></feed>", { status: 200 });
};

test("GET /.well-known/x402 returns x402 v2 discovery manifest", async () => {
  const res = await handleRequest(new Request("https://bc.example/.well-known/x402"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.x402Version, 2);
  assert.equal(body.service, "bioclim-synth");
  assert.equal(body.resources[0].route, "POST /api/batch-search");
});

test("POST /api/batch-search returns 402 + PAYMENT-REQUIRED when unpaid and 200 with valid API key", async () => {
  const unpaid = await handleRequest(
    new Request("https://bc.example/api/batch-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queries: ["PETase"] }),
    }),
    { fetchImpl: mockUpstreamFetch }
  );
  assert.equal(unpaid.status, 402);
  assert.ok(unpaid.headers.get("PAYMENT-REQUIRED"));

  const paid = await handleRequest(
    new Request("https://bc.example/api/batch-search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": "bc_live_1" },
      body: JSON.stringify({ queries: ["PETase"] }),
    }),
    { fetchImpl: mockUpstreamFetch, env: { BIOCLIM_API_KEYS: "bc_live_1" } }
  );
  assert.equal(paid.status, 200);
  const data = await paid.json();
  assert.equal(data.rail, "api_key");
  assert.equal(data.count, 1);
});

test("POST /api/batch-search verifies+settles x402, rejects unsettled replay, and enforces 10-query cap", async () => {
  const sig = paygateUtf8ToBase64(JSON.stringify({ x402Version: 2, scheme: "exact", network: "eip155:84532", payload: { sig: "0x1" } }));

  const okRes = await handleRequest(
    new Request("https://bc.example/api/batch-search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "PAYMENT-SIGNATURE": sig },
      body: JSON.stringify({ queries: ["methanotroph"] }),
    }),
    { fetchImpl: mockUpstreamFetch }
  );
  assert.equal(okRes.status, 200);
  assert.ok(okRes.headers.get("PAYMENT-RESPONSE"));
  assert.equal((await okRes.json()).rail, "x402");

  const replayRes = await handleRequest(
    new Request("https://bc.example/api/batch-search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "PAYMENT-SIGNATURE": sig },
      body: JSON.stringify({ queries: ["methanotroph"] }),
    }),
    {
      fetchImpl: async (u) => u.endsWith("/verify")
        ? new Response(JSON.stringify({ isValid: true }), { status: 200 })
        : new Response(JSON.stringify({ success: false, errorReason: "Replay" }), { status: 200 }),
    }
  );
  assert.equal(replayRes.status, 402);

  const capRes = await handleRequest(
    new Request("https://bc.example/api/batch-search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "PAYMENT-SIGNATURE": sig },
      body: JSON.stringify({ queries: Array.from({ length: 11 }, (_, i) => `q${i}`) }),
    }),
    { fetchImpl: mockUpstreamFetch }
  );
  assert.equal(capRes.status, 400);
});
