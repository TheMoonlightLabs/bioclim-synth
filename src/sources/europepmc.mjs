/**
 * EuropePMC REST API client and record normalizer.
 * Docs: https://europepmc.org/RestfulWebService
 */

const EUROPEPMC_ENDPOINT = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";

/**
 * Strip simple HTML tags (like <sub>, <i>, &lt;sub&gt;) from scientific titles.
 */
export function cleanScientificText(text) {
  if (!text || typeof text !== "string") return "";
  return text
    .replace(/&lt;\/?[^&]+&gt;/g, "")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalize a single EuropePMC result object into the unified BioClim-Synth paper schema.
 */
export function normalizeEuropePmcItem(item) {
  const doi = item.doi ? String(item.doi).trim().toLowerCase() : null;
  const pmid = item.pmid ? String(item.pmid).trim() : null;
  const pmcid = item.pmcid ? String(item.pmcid).trim() : null;
  const year = item.pubYear ? Number.parseInt(item.pubYear, 10) : null;
  const citations = Number.isFinite(Number(item.citedByCount))
    ? Number(item.citedByCount)
    : 0;

  let url = null;
  if (doi) {
    url = `https://doi.org/${doi}`;
  } else if (pmcid) {
    url = `https://europepmc.org/article/PMC/${pmcid.replace(/^PMC/i, "")}`;
  } else if (pmid) {
    url = `https://europepmc.org/article/MED/${pmid}`;
  } else if (item.id) {
    url = `https://europepmc.org/article/${item.source || "MED"}/${item.id}`;
  }

  const authors = item.authorString
    ? item.authorString
        .replace(/\.$/, "")
        .split(/,\s*/)
        .map((a) => a.trim())
        .filter(Boolean)
    : [];

  return {
    id: doi ? `doi:${doi}` : pmid ? `pmid:${pmid}` : `epmc:${item.id || "unknown"}`,
    source: "europepmc",
    title: cleanScientificText(item.title || "Untitled"),
    authors: authors.slice(0, 12),
    authorCount: authors.length,
    year: Number.isFinite(year) ? year : null,
    publishedDate: item.firstPublicationDate || (year ? `${year}-01-01` : null),
    journal: item.journalTitle || item.journalInfo?.journal?.title || (item.source === "PPR" ? "Preprint" : "Unknown"),
    doi,
    pmid,
    pmcid,
    arxivId: null,
    abstract: cleanScientificText(item.abstractText || ""),
    citations,
    isOpenAccess: item.isOpenAccess === "Y",
    isPreprint: item.source === "PPR" || String(item.pubType || "").toLowerCase().includes("preprint"),
    url,
    categories: item.pubType
      ? String(item.pubType)
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
  };
}

/**
 * Search EuropePMC for scientific papers.
 */
export async function searchEuropePmc(query, { limit = 12, fetchImpl = fetch } = {}) {
  const safeLimit = Math.max(1, Math.min(25, Number(limit) || 12));
  const params = new URLSearchParams({
    query: String(query || "").trim(),
    format: "json",
    resultType: "core",
    pageSize: String(safeLimit),
  });

  const res = await fetchImpl(`${EUROPEPMC_ENDPOINT}?${params.toString()}`, {
    headers: { Accept: "application/json", "User-Agent": "BioClim-Synth/1.0" },
  });

  if (!res.ok) {
    throw new Error(`EuropePMC HTTP ${res.status}`);
  }

  const data = await res.json();
  const rawList = data?.resultList?.result || [];
  return {
    totalHits: Number(data?.hitCount || rawList.length),
    items: rawList.map(normalizeEuropePmcItem),
  };
}
