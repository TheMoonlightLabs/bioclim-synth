/**
 * OpenAlex REST API client and record normalizer.
 * Docs: https://docs.openalex.org/api-entities/works
 */

const OPENALEX_ENDPOINT = "https://api.openalex.org/works";

/**
 * Reconstruct plain-text abstract from OpenAlex abstract_inverted_index.
 */
export function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== "object") return "";
  const pairs = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0) {
        pairs.push([pos, word]);
      }
    }
  }
  if (pairs.length === 0) return "";
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.map((p) => p[1]).join(" ").trim();
}

/**
 * Normalize an OpenAlex Work object into the unified BioClim-Synth paper schema.
 */
export function normalizeOpenAlexWork(work) {
  const rawDoi = work.doi ? String(work.doi).replace(/^https?:\/\/doi\.org\//i, "").trim().toLowerCase() : null;
  const openAlexId = work.id ? String(work.id).replace(/^https?:\/\/openalex\.org\//i, "").trim() : null;
  const authors = Array.isArray(work.authorships)
    ? work.authorships
        .map((a) => a?.author?.display_name)
        .filter(Boolean)
    : [];

  const year = Number.isFinite(Number(work.publication_year)) ? Number(work.publication_year) : null;
  const citations = Number.isFinite(Number(work.cited_by_count)) ? Number(work.cited_by_count) : 0;
  const journal =
    work.primary_location?.source?.display_name ||
    work.host_venue?.display_name ||
    "OpenAlex";

  const categories = Array.isArray(work.concepts)
    ? work.concepts
        .slice(0, 5)
        .map((c) => c?.display_name)
        .filter(Boolean)
    : [];

  return {
    id: rawDoi ? `doi:${rawDoi}` : openAlexId ? `openalex:${openAlexId}` : "openalex:unknown",
    source: "openalex",
    title: work.display_name || work.title || "Untitled",
    authors: authors.slice(0, 12),
    authorCount: authors.length,
    year,
    publishedDate: work.publication_date || (year ? `${year}-01-01` : null),
    journal,
    doi: rawDoi,
    pmid: work.ids?.pmid ? String(work.ids.pmid).replace(/^https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\//i, "").replace(/\/$/, "") : null,
    pmcid: null,
    arxivId: null,
    abstract: reconstructOpenAlexAbstract(work.abstract_inverted_index),
    citations,
    isOpenAccess: Boolean(work.open_access?.is_oa),
    isPreprint: work.type === "preprint",
    url: rawDoi ? `https://doi.org/${rawDoi}` : work.primary_location?.landing_page_url || work.id || null,
    categories,
  };
}

/**
 * Search OpenAlex for scientific works.
 */
export async function searchOpenAlex(query, { limit = 10, fetchImpl = fetch } = {}) {
  const safeLimit = Math.max(1, Math.min(25, Number(limit) || 10));
  const params = new URLSearchParams({
    search: String(query || "").trim(),
    "per-page": String(safeLimit),
    mailto: "bioclim-synth@themoonlightlabs.org",
  });

  const res = await fetchImpl(`${OPENALEX_ENDPOINT}?${params.toString()}`, {
    headers: { Accept: "application/json", "User-Agent": "BioClim-Synth/1.1" },
  });

  if (!res.ok) {
    throw new Error(`OpenAlex HTTP ${res.status}`);
  }

  const data = await res.json();
  const rawList = Array.isArray(data?.results) ? data.results : [];
  return {
    totalHits: Number(data?.meta?.count || rawList.length),
    items: rawList.map(normalizeOpenAlexWork),
  };
}
