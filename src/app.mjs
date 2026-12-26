/**
 * BioClim-Synth HTTP API Router (Cloudflare Worker & Node.js compatible).
 */

import { searchEuropePmc } from "./sources/europepmc.mjs";
import { searchArxiv } from "./sources/arxiv.mjs";
import { deduplicatePapers, scorePaper, sortPapers } from "./scoring.mjs";
import { SYNTHESIS_BRIEFS } from "./briefs.mjs";

const VERSION = "1.0.0";
const MAX_QUERY_LEN = 300;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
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

export async function handleRequest(request, { fetchImpl = fetch } = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== "GET") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  if (path === "/" || path === "/health") {
    return jsonResponse({
      ok: true,
      service: "bioclim-synth",
      version: VERSION,
      description:
        "Cross-disciplinary Biotech & Climate-Tech Literature Synthesizer backed by live EuropePMC & arXiv APIs.",
      endpoints: [
        "GET /health",
        "GET /api/briefs",
        "GET /api/search?q=<query>&sources=europepmc,arxiv&limit=15&sort=signal|recent|citations",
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

    const rawSources = (url.searchParams.get("sources") || "europepmc,arxiv")
      .toLowerCase()
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s === "europepmc" || s === "arxiv");

    const sources = rawSources.length > 0 ? [...new Set(rawSources)] : ["europepmc", "arxiv"];
    const limit = Math.max(1, Math.min(25, Number.parseInt(url.searchParams.get("limit") || "15", 10) || 15));
    const sortBy = ["signal", "recent", "citations"].includes(url.searchParams.get("sort"))
      ? url.searchParams.get("sort")
      : "signal";

    const perSourceLimit = sources.length > 1 ? Math.ceil(limit * 0.75) : limit;

    const tasks = sources.map(async (src) => {
      try {
        if (src === "europepmc") {
          const res = await searchEuropePmc(q, { limit: perSourceLimit, fetchImpl });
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
