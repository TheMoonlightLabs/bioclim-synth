/**
 * arXiv Atom XML API client and zero-dependency parser.
 * Docs: https://info.arxiv.org/help/api/user-manual.html
 */

const ARXIV_ENDPOINT = "https://export.arxiv.org/api/query";

function decodeXmlEntities(str) {
  if (!str) return "";
  return str
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : "";
}

function extractAllTags(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  const out = [];
  let m;
  while ((m = re.exec(block)) !== null) {
    out.push(decodeXmlEntities(m[1]));
  }
  return out;
}

function extractCategories(block) {
  const re = /<category\s+[^>]*term=["']([^"']+)["'][^>]*\/?>/gi;
  const out = [];
  let m;
  while ((m = re.exec(block)) !== null) {
    if (m[1] && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/**
 * Parse an arXiv Atom XML feed into normalized BioClim-Synth paper objects.
 */
export function parseArxivAtom(xml) {
  if (!xml || typeof xml !== "string") return { totalHits: 0, items: [] };

  const totalMatch = xml.match(/<opensearch:totalResults[^>]*>(\d+)<\/opensearch:totalResults>/i);
  const totalHits = totalMatch ? Number.parseInt(totalMatch[1], 10) : 0;

  const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
  const items = [];
  let match;

  while ((match = entryRe.exec(xml)) !== null) {
    const block = match[1];
    const rawId = extractTag(block, "id");
    const arxivId = rawId.replace(/^https?:\/\/arxiv\.org\/abs\//i, "").trim() || null;
    const title = extractTag(block, "title");
    const summary = extractTag(block, "summary");
    const published = extractTag(block, "published");
    const doi = extractTag(block, "arxiv:doi").toLowerCase() || null;
    const journalRef = extractTag(block, "arxiv:journal_ref") || null;

    const authorBlocks = extractAllTags(block, "author");
    const authors = authorBlocks
      .map((ab) => extractTag(ab, "name"))
      .filter(Boolean);

    const categories = extractCategories(block);
    const year = published ? Number.parseInt(published.slice(0, 4), 10) : null;

    items.push({
      id: doi ? `doi:${doi}` : arxivId ? `arxiv:${arxivId}` : `arxiv:unknown-${items.length}`,
      source: "arxiv",
      title: title || "Untitled",
      authors: authors.slice(0, 12),
      authorCount: authors.length,
      year: Number.isFinite(year) ? year : null,
      publishedDate: published ? published.slice(0, 10) : null,
      journal: journalRef || (categories[0] ? `arXiv (${categories[0]})` : "arXiv"),
      doi,
      pmid: null,
      pmcid: null,
      arxivId,
      abstract: summary,
      citations: 0,
      isOpenAccess: true,
      isPreprint: true,
      url: arxivId ? `https://arxiv.org/abs/${arxivId}` : rawId || null,
      categories,
    });
  }

  return { totalHits: totalHits || items.length, items };
}

/**
 * Search arXiv for scientific papers.
 */
export async function searchArxiv(query, { limit = 10, fetchImpl = fetch } = {}) {
  const safeLimit = Math.max(1, Math.min(25, Number(limit) || 10));
  const cleanQ = String(query || "")
    .trim()
    .replace(/["<>]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => `all:${term}`)
    .join("+AND+");

  const url = `${ARXIV_ENDPOINT}?search_query=${cleanQ}&start=0&max_results=${safeLimit}&sortBy=submittedDate&sortOrder=descending`;
  const res = await fetchImpl(url, {
    headers: { Accept: "application/atom+xml", "User-Agent": "BioClim-Synth/1.0" },
  });

  if (!res.ok) {
    throw new Error(`arXiv HTTP ${res.status}`);
  }

  const xml = await res.text();
  return parseArxivAtom(xml);
}
