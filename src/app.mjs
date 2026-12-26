/**
 * BioClim-Synth HTTP API Router (Cloudflare Worker & Node.js compatible).
 */

import { searchEuropePmc } from "./sources/europepmc.mjs";
import { searchArxiv } from "./sources/arxiv.mjs";
import { searchOpenAlex } from "./sources/openalex.mjs";
import { deduplicatePapers, scorePaper, sortPapers } from "./scoring.mjs";
import { SYNTHESIS_BRIEFS } from "./briefs.mjs";
import { buildBioclimWellKnownX402, authorizeBioclimBatch } from "./paygate.mjs";

const VERSION = "1.1.0";
const REPO_URL = "https://github.com/TheMoonlightLabs/bioclim-synth";
const PAGES_URL = "https://themoonlightlabs.github.io/bioclim-synth/";
const MAX_QUERY_LEN = 300;
const MAX_BATCH_BODY_BYTES = 64 * 1024;
const MAX_BATCH_QUERIES = 10;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key, PAYMENT-SIGNATURE",
  "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE",
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

/**
 * Format a normalized paper into a BibTeX entry.
 */
export function toBibTeX(paper) {
  const firstAuthor = (paper.authors?.[0] || "unknown")
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();
  const year = paper.year || "nd";
  const key = `${firstAuthor}${year}`;
  const authors = (paper.authors || []).join(" and ") || "Unknown";
  const lines = [
    `@article{${key},`,
    `  title = {${paper.title || "Untitled"}},`,
    `  author = {${authors}},`,
    `  journal = {${paper.journal || "Unknown"}},`,
    `  year = {${year}},`,
  ];
  if (paper.doi) lines.push(`  doi = {${paper.doi}},`);
  if (paper.url) lines.push(`  url = {${paper.url}},`);
  lines.push("}");
  return lines.join("\n");
}

export async function handleRequest(request, { fetchImpl = fetch, env = {} } = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method === "POST" && path === "/api/batch-search") {
    const cl = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(cl) && cl > MAX_BATCH_BODY_BYTES) {
      return jsonResponse({ ok: false, error: `Payload exceeds ${MAX_BATCH_BODY_BYTES} bytes.` }, 413);
    }
    const rawText = await request.text();
    if (new TextEncoder().encode(rawText).length > MAX_BATCH_BODY_BYTES) {
      return jsonResponse({ ok: false, error: `Payload exceeds ${MAX_BATCH_BODY_BYTES} bytes.` }, 413);
    }

    const auth = await authorizeBioclimBatch(request, env, fetchImpl);
    if (!auth.ok) {
      return jsonResponse(auth.body, auth.status, { "PAYMENT-REQUIRED": auth.headerValue });
    }

    let body;
    try {
      body = JSON.parse(rawText);
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
    }
    if (!body || !Array.isArray(body.queries) || body.queries.length === 0) {
      return jsonResponse({ ok: false, error: "Request must include a non-empty 'queries' array." }, 400);
    }
    if (body.queries.length > MAX_BATCH_QUERIES) {
      return jsonResponse({ ok: false, error: `Batch exceeds maximum of ${MAX_BATCH_QUERIES} queries.` }, 400);
    }

    const limit = Math.max(1, Math.min(15, Number.parseInt(body.limit || "8", 10) || 8));
    const sortBy = ["signal", "recent", "citations"].includes(body.sort) ? body.sort : "signal";
    const results = [];
    for (const rawQ of body.queries) {
      const q = typeof rawQ === "string" ? rawQ.trim() : "";
      if (!q || q.length > MAX_QUERY_LEN) {
        return jsonResponse({ ok: false, error: `Each query must be a non-empty string <= ${MAX_QUERY_LEN} chars.` }, 400);
      }
      const perSource = Math.ceil(limit * 0.6);
      const settled = await Promise.all(
        ["europepmc", "arxiv", "openalex"].map(async (src) => {
          try {
            if (src === "europepmc") return { source: src, ok: true, ...(await searchEuropePmc(q, { limit: perSource, fetchImpl })) };
            if (src === "openalex") return { source: src, ok: true, ...(await searchOpenAlex(q, { limit: perSource, fetchImpl })) };
            return { source: src, ok: true, ...(await searchArxiv(q, { limit: perSource, fetchImpl })) };
          } catch (err) {
            return { source: src, ok: false, error: err?.message || "Upstream error", items: [] };
          }
        })
      );
      const papers = sortPapers(deduplicatePapers(settled.flatMap((s) => s.items)).map((p) => scorePaper(p)), sortBy).slice(0, limit);
      results.push({ query: q, count: papers.length, papers });
    }

    return jsonResponse(
      { ok: true, rail: auth.rail, count: results.length, results },
      200,
      auth.paymentResponseHeader ? { "PAYMENT-RESPONSE": auth.paymentResponseHeader } : {}
    );
  }

  if (request.method !== "GET") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  if (path === "/.well-known/x402") {
    return jsonResponse(buildBioclimWellKnownX402(env), 200);
  }

  if (path === "/") {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>BioClim-Synth v${VERSION} — Biotech &amp; Climate-Tech Literature Synthesizer</title>
  <style>
    body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#0b1120;color:#f1f5f9;line-height:1.5}
    .wrap{max-width:960px;margin:0 auto;padding:2rem 1.25rem}
    h1{margin:0 0 .4rem;color:#14b8a6}
    .muted{color:#94a3b8}
    .row{display:flex;gap:.5rem;margin:1rem 0;flex-wrap:wrap}
    input{flex:1;min-width:240px;padding:.7rem .9rem;border-radius:8px;border:1px solid #334155;background:#111827;color:#f1f5f9}
    button{padding:.7rem 1.1rem;border:none;border-radius:8px;background:#14b8a6;color:#042f2e;font-weight:700;cursor:pointer}
    .card{background:#111827;border:1px solid #334155;border-radius:10px;padding:1rem;margin:.8rem 0}
    a{color:#14b8a6;text-decoration:none} a:hover{text-decoration:underline}
    .pill{display:inline-block;font-size:.75rem;padding:.15rem .5rem;border-radius:999px;background:#1e293b;border:1px solid #334155;margin-right:.35rem}
  </style>
</head>
<body>
  <div class="wrap">
    <h1>BioClim-Synth v${VERSION}</h1>
    <p class="muted">Live federated Biotech &amp; Climate-Tech literature synthesizer across <strong>EuropePMC</strong>, <strong>arXiv</strong>, and <strong>OpenAlex</strong>. <a href="/health">/health</a> &middot; <a href="/api/briefs">/api/briefs</a> &middot; <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a></p>
    <form id="f" class="row">
      <input id="q" placeholder="Search e.g. synthetic carbon fixation, methanotroph, PETase..." required />
      <button type="submit">Search Live</button>
    </form>
    <div id="meta" class="muted"></div>
    <div id="out"></div>
  </div>
  <script>
    const out = document.getElementById('out');
    const meta = document.getElementById('meta');
    async function run(q) {
      meta.textContent = 'Querying EuropePMC, arXiv, and OpenAlex...';
      out.textContent = '';
      const r = await fetch('/api/search?q=' + encodeURIComponent(q) + '&sources=europepmc,arxiv,openalex&limit=12');
      const d = await r.json();
      meta.textContent = d.ok ? 'Found ' + d.count + ' deduplicated papers.' : ('Error: ' + d.error);
      for (const p of (d.papers || [])) {
        const c = document.createElement('div'); c.className = 'card';
        const a = document.createElement('a'); a.href = p.url || '#'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = p.title;
        const h = document.createElement('div'); h.style.fontWeight = '700'; h.appendChild(a); c.appendChild(h);
        const m = document.createElement('div'); m.className = 'muted'; m.textContent = (p.journal || '') + ' (' + (p.year || 'n.d.') + ') · Citations: ' + (p.citations || 0) + ' · Signal: ' + p.signalScore + '/100'; c.appendChild(m);
        const s = document.createElement('div'); s.style.marginTop = '.4rem';
        for (const src of (p.sources || [p.source])) { const sp = document.createElement('span'); sp.className = 'pill'; sp.textContent = src; s.appendChild(sp); }
        c.appendChild(s); out.appendChild(c);
      }
    }
    document.getElementById('f').addEventListener('submit', e => { e.preventDefault(); run(document.getElementById('q').value); });
  </script>
</body>
</html>`;
    return new Response(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", ...CORS_HEADERS },
    });
  }

  if (path === "/health") {
    return jsonResponse({
      ok: true,
      service: "bioclim-synth",
      version: VERSION,
      repo_url: REPO_URL,
      pages_url: PAGES_URL,
      sources: ["europepmc", "arxiv", "openalex"],
      description:
        "Cross-disciplinary Biotech & Climate-Tech Literature Synthesizer backed by live EuropePMC, arXiv & OpenAlex APIs.",
      endpoints: [
        "GET /",
        "GET /health",
        "GET /.well-known/x402",
        "GET /api/briefs",
        "GET /api/search?q=<query>&sources=europepmc,arxiv,openalex&limit=15&sort=signal|recent|citations",
        "POST /api/batch-search (x402 v2 / API key, max 10 queries)",
      ],
      briefCount: SYNTHESIS_BRIEFS.length,
    });
  }

  if (path === "/api/briefs") {
    return jsonResponse(
      {
        ok: true,
        count: SYNTHESIS_BRIEFS.length,
        briefs: SYNTHESIS_BRIEFS,
      },
      200,
      { "Cache-Control": "public, max-age=300" }
    );
  }

  if (path === "/api/search") {
    const q = (url.searchParams.get("q") || "").trim();
    if (!q) {
      return jsonResponse({ ok: false, error: "Missing required query parameter 'q'." }, 400);
    }
    if (q.length > MAX_QUERY_LEN) {
      return jsonResponse(
        { ok: false, error: `Query exceeds maximum length of ${MAX_QUERY_LEN} characters.` },
        400
      );
    }

    const rawSources = (url.searchParams.get("sources") || "europepmc,arxiv,openalex")
      .toLowerCase()
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s === "europepmc" || s === "arxiv" || s === "openalex");

    const sources = rawSources.length > 0 ? [...new Set(rawSources)] : ["europepmc", "arxiv", "openalex"];
    const limit = Math.max(1, Math.min(25, Number.parseInt(url.searchParams.get("limit") || "15", 10) || 15));
    const sortBy = ["signal", "recent", "citations"].includes(url.searchParams.get("sort"))
      ? url.searchParams.get("sort")
      : "signal";

    const perSourceLimit = sources.length > 1 ? Math.ceil(limit * 0.6) : limit;

    const tasks = sources.map(async (src) => {
      try {
        if (src === "europepmc") {
          const res = await searchEuropePmc(q, { limit: perSourceLimit, fetchImpl });
          return { source: src, ok: true, ...res };
        }
        if (src === "openalex") {
          const res = await searchOpenAlex(q, { limit: perSourceLimit, fetchImpl });
          return { source: src, ok: true, ...res };
        }
        const res = await searchArxiv(q, { limit: perSourceLimit, fetchImpl });
        return { source: src, ok: true, ...res };
      } catch (err) {
        return { source: src, ok: false, error: err?.message || "Upstream error", totalHits: 0, items: [] };
      }
    });

    const settled = await Promise.all(tasks);
    const allRaw = settled.flatMap((s) => s.items);
    const deduped = deduplicatePapers(allRaw);
    const scored = deduped.map((p) => scorePaper(p));
    const sorted = sortPapers(scored, sortBy).slice(0, limit);

    const sourceStatus = Object.fromEntries(
      settled.map((s) => [s.source, s.ok ? { ok: true, totalHits: s.totalHits, returned: s.items.length } : { ok: false, error: s.error }])
    );

    return jsonResponse(
      {
        ok: true,
        query: q,
        sort: sortBy,
        count: sorted.length,
        sourceStatus,
        papers: sorted,
      },
      200,
      { "Cache-Control": "public, max-age=120" }
    );
  }

  return jsonResponse({ ok: false, error: "Not found" }, 404);
}
