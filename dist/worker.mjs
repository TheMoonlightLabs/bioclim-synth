// Auto-generated standalone Cloudflare Worker bundle for BioClim-Synth
// Built by scripts/build-worker.mjs

// --- src/sources/europepmc.mjs ---
/**
 * EuropePMC REST API client and record normalizer.
 * Docs: https://europepmc.org/RestfulWebService
 */

const EUROPEPMC_ENDPOINT = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";

/**
 * Strip simple HTML tags (like <sub>, <i>, &lt;sub&gt;) from scientific titles.
 */
function cleanScientificText(text) {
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
function normalizeEuropePmcItem(item) {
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
async function searchEuropePmc(query, { limit = 12, fetchImpl = fetch } = {}) {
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

// --- src/sources/arxiv.mjs ---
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
function parseArxivAtom(xml) {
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
async function searchArxiv(query, { limit = 10, fetchImpl = fetch } = {}) {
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

// --- src/sources/openalex.mjs ---
/**
 * OpenAlex REST API client and record normalizer.
 * Docs: https://docs.openalex.org/api-entities/works
 */

const OPENALEX_ENDPOINT = "https://api.openalex.org/works";

/**
 * Reconstruct plain-text abstract from OpenAlex abstract_inverted_index.
 */
function reconstructOpenAlexAbstract(invertedIndex) {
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
function normalizeOpenAlexWork(work) {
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
async function searchOpenAlex(query, { limit = 10, fetchImpl = fetch } = {}) {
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

// --- src/scoring.mjs ---
/**
 * Deduplication and Cross-Disciplinary / Overlooked Breakthrough Scoring Engine.
 */

const BIOTECH_TERMS = [
  "enzyme", "enzymatic", "crispr", "synthetic biology", "metabolic", "microbial",
  "methanotroph", "rubisco", "petase", "hydrolase", "protein design", "microalgae",
  "macroalgae", "bioprospecting", "genome", "photosynthesis", "pathway", "biocatalysis",
  "bioengineering", "biomineralization", "cyanobacteria", "bioreactor", "cell-free"
];

const CLIMATE_TERMS = [
  "carbon", "co2", "methane", "climate", "sequestration", "carbon dioxide removal",
  "cdr", "mitigation", "net-zero", "depolymerization", "plastic", "upcycling",
  "greenhouse", "emissions", "sustainability", "circular", "direct air capture",
  "ocean", "crop resilience", "drought", "biofuel", "biodegradation"
];

/**
 * Normalize a title for fuzzy deduplication across EuropePMC and arXiv.
 */
function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Deduplicate papers by DOI first, then by normalized title.
 * When a duplicate is found, merge metadata (preferring richer citation counts / abstracts).
 */
function deduplicatePapers(papers) {
  const byDoi = new Map();
  const byTitle = new Map();
  const result = [];

  for (const paper of papers) {
    const doiKey = paper.doi ? paper.doi.toLowerCase().trim() : null;
    const titleKey = normalizeTitle(paper.title);

    let existing = (doiKey && byDoi.get(doiKey)) || (titleKey && byTitle.get(titleKey)) || null;

    if (existing) {
      // Merge richer fields
      if (!existing.abstract && paper.abstract) existing.abstract = paper.abstract;
      if ((paper.citations || 0) > (existing.citations || 0)) existing.citations = paper.citations;
      if (!existing.doi && paper.doi) existing.doi = paper.doi;
      if (!existing.pmid && paper.pmid) existing.pmid = paper.pmid;
      if (!existing.arxivId && paper.arxivId) existing.arxivId = paper.arxivId;
      if (paper.isOpenAccess) existing.isOpenAccess = true;
      if (!existing.sources.includes(paper.source)) existing.sources.push(paper.source);
    } else {
      const cloned = { ...paper, sources: [paper.source] };
      result.push(cloned);
      if (doiKey) byDoi.set(doiKey, cloned);
      if (titleKey) byTitle.set(titleKey, cloned);
    }
  }

  return result;
}

/**
 * Compute transparent Cross-Disciplinary & Overlooked Signal Score (0..100).
 * Rewards:
 * - Cross-domain bridge (mentions both biotech AND climate-tech mechanisms)
 * - Recency (2024-2026 breakthroughs)
 * - Open-access / reproducible preprints
 * - "Overlooked gem" sweet spot: primary research with emerging citations (1..80) rather than
 *   already-saturated mega-reviews, while still giving credit to high-impact papers.
 */
function scorePaper(paper, currentYear = 2026) {
  const haystack = `${paper.title || ""} ${paper.abstract || ""}`.toLowerCase();

  const bioHits = BIOTECH_TERMS.filter((t) => haystack.includes(t));
  const climHits = CLIMATE_TERMS.filter((t) => haystack.includes(t));

  // 1. Cross-disciplinary bridge score (0..40)
  const bioScore = Math.min(20, bioHits.length * 6);
  const climScore = Math.min(20, climHits.length * 6);
  const bridgeBonus = bioHits.length > 0 && climHits.length > 0 ? 10 : 0;
  const crossDisciplinaryScore = Math.min(40, bioScore + climScore + bridgeBonus);

  // 2. Recency score (0..25)
  const age = paper.year ? Math.max(0, currentYear - paper.year) : 4;
  const recencyScore = age <= 1 ? 25 : age === 2 ? 20 : age === 3 ? 14 : age <= 5 ? 8 : 3;

  // 3. Open-science & accessibility score (0..15)
  let openScienceScore = 0;
  if (paper.isOpenAccess) openScienceScore += 10;
  if (paper.doi || paper.arxivId) openScienceScore += 5;

  // 4. Overlooked-breakthrough signal (0..20)
  const cites = paper.citations || 0;
  const isReview = (paper.categories || []).some((c) => c.toLowerCase().includes("review"));
  let overlookedScore = 0;
  if (!isReview && age <= 2 && cites >= 1 && cites <= 80) {
    overlookedScore = 20; // Recent primary research with early traction
  } else if (!isReview && age <= 1 && cites === 0) {
    overlookedScore = 16; // Fresh preprint / newly published primary work
  } else if (cites > 80) {
    overlookedScore = 12; // Established high-impact work
  } else {
    overlookedScore = 8;
  }

  const total = Math.min(100, crossDisciplinaryScore + recencyScore + openScienceScore + overlookedScore);

  return {
    ...paper,
    signalScore: total,
    signalBreakdown: {
      crossDisciplinary: crossDisciplinaryScore,
      recency: recencyScore,
      openScience: openScienceScore,
      overlooked: overlookedScore,
      matchedBiotech: bioHits.slice(0, 5),
      matchedClimate: climHits.slice(0, 5),
    },
  };
}

/**
 * Sort scored papers by signal, recency, or citations.
 */
function sortPapers(papers, sortBy = "signal") {
  const copy = [...papers];
  if (sortBy === "recent") {
    return copy.sort((a, b) => (b.publishedDate || "").localeCompare(a.publishedDate || ""));
  }
  if (sortBy === "citations") {
    return copy.sort((a, b) => (b.citations || 0) - (a.citations || 0));
  }
  return copy.sort((a, b) => (b.signalScore || 0) - (a.signalScore || 0));
}

// --- src/briefs.mjs ---
/**
 * Curated, literature-verified Biotech x Climate-Tech Synthesis Briefs.
 * Every DOI and PMID below was directly verified against EuropePMC REST API.
 */

const SYNTHESIS_BRIEFS = [
  {
    id: "synthetic-carbon-fixation",
    title: "Synthetic Carbon Fixation Beyond the Calvin Cycle",
    frontier: "Carbon-Fixing Enzymes",
    summary:
      "Natural RuBisCO is slow and oxygen-sensitive. Recent breakthroughs demonstrate that engineered synthetic pathways—such as the reductive glycine pathway and cell-free CETCH-style enzymatic networks—can exceed Calvin-Benson-Bassham yields in vivo and open new routes for bio-based CO2 upcycling.",
    keyTakeaways: [
      "The synthetic reductive glycine pathway achieved higher one-carbon fixation yield than the native Calvin cycle (Nat Microbiol 2025).",
      "Multi-enzyme CO2 conversion cascades now bridge electrochemistry and biocatalysis for modular carbon capture.",
      "Photosynthetic optimization in crops combines light-harvesting tuning with CO2-concentrating mechanisms."
    ],
    defaultQuery: "\"synthetic carbon fixation\" OR \"reductive glycine pathway\" OR \"CETCH cycle\"",
    papers: [
      {
        title: "One-carbon fixation via the synthetic reductive glycine pathway exceeds yield of the Calvin cycle.",
        authors: "Dronsella B, Orsi E, Schulz-Mirbach H, Erb TJ, Claassens NJ, et al.",
        journal: "Nat Microbiol",
        year: 2025,
        doi: "10.1038/s41564-025-01941-9",
        pmid: "40016510",
        url: "https://doi.org/10.1038/s41564-025-01941-9"
      },
      {
        title: "Perspectives on improving photosynthesis to increase crop yield.",
        authors: "Croce R, Carmo-Silva E, Niyogi KK, Ort DR, Weber APM, Zhu XG, et al.",
        journal: "The Plant Cell",
        year: 2024,
        doi: "10.1093/plcell/koae132",
        pmid: "38701340",
        url: "https://doi.org/10.1093/plcell/koae132"
      },
      {
        title: "Enzymatic Conversion of CO2: From Natural to Artificial Utilization.",
        authors: "Bierbaumer S, Nattermann M, Schulz L, Erb TJ, Glueck SM, et al.",
        journal: "Chem Rev",
        year: 2023,
        doi: "10.1021/acs.chemrev.2c00581",
        pmid: "36692850",
        url: "https://doi.org/10.1021/acs.chemrev.2c00581"
      }
    ]
  },
  {
    id: "engineered-methanotrophs",
    title: "Direct Methane Removal via Aerobic Methanotrophs",
    frontier: "Biological Methane Mitigation",
    summary:
      "Methane has >80x the 20-year warming potential of CO2, yet low-concentration point sources (500-5000 ppm) are hard to flare. Newly isolated and genome-modeled aerobic methanotrophs can scrub dilute methane directly from air while converting it into single-cell protein or biopolymers.",
    keyTakeaways: [
      "Fast-growing methanotrophic strains (e.g., Methylotuvimicrobium buryatense 5GB1C) operate at low CH4 concentrations relevant to landfills and agriculture.",
      "Genome-scale metabolic models (GEMs) now guide flux engineering for simultaneous methane oxidation and value-added bioproduction.",
      "Psychrophilic Arctic methanotrophs expand the thermal envelope for cold-climate bioreactor deployment."
    ],
    defaultQuery: "\"methanotroph\" AND \"methane mitigation\"",
    papers: [
      {
        title: "A methanotrophic bacterium to enable methane removal for climate mitigation.",
        authors: "He L, Groom JD, Wilson EH, Beck DAC, Lidstrom ME, et al.",
        journal: "Proc Natl Acad Sci U S A",
        year: 2023,
        doi: "10.1073/pnas.2310046120",
        pmid: "37603746",
        url: "https://doi.org/10.1073/pnas.2310046120"
      },
      {
        title: "Direct Methane Removal from Air by Aerobic Methanotrophs.",
        authors: "Lidstrom ME.",
        journal: "Cold Spring Harb Perspect Biol",
        year: 2024,
        doi: "10.1101/cshperspect.a041671",
        pmid: "37923397",
        url: "https://doi.org/10.1101/cshperspect.a041671"
      },
      {
        title: "Leveraging genome-scale metabolic models to understand aerobic methanotrophs.",
        authors: "Wutkowska M, Tlaskal V, Bordel S, Stein LY, Daebeler A, et al.",
        journal: "ISME J",
        year: 2024,
        doi: "10.1093/ismejo/wrae102",
        pmid: "38861460",
        url: "https://doi.org/10.1093/ismejo/wrae102"
      }
    ]
  },
  {
    id: "enzymatic-plastic-upcycling",
    title: "ML-Guided Hydrolases for High-Solids Plastic Depolymerization",
    frontier: "Enzymatic Plastic Upcycling",
    summary:
      "Computational protein design and marine metagenomic bioprospecting are overcoming the thermal stability and high-solids bottlenecks of PETases, enabling near-complete enzymatic depolymerization at industrially relevant loadings.",
    keyTakeaways: [
      "Computationally redesigned hydrolases achieve nearly complete PET depolymerization at high-solids industrial loadings (Nat Commun 2024).",
      "Global marine microbial metagenome catalogs reveal thousands of novel plastic-active enzyme candidates (Nature 2024).",
      "Coupling enzymatic depolymerization with microbial upcycling closes circular plastics loops without virgin feedstock."
    ],
    defaultQuery: "\"PETase\" OR \"enzymatic plastic degradation\"",
    papers: [
      {
        title: "Computational redesign of a hydrolase for nearly complete PET depolymerization at industrially relevant high-solids loading.",
        authors: "Cui Y, Chen Y, Sun J, Zhu T, Wu B, et al.",
        journal: "Nat Commun",
        year: 2024,
        doi: "10.1038/s41467-024-45662-9",
        pmid: "38360963",
        url: "https://doi.org/10.1038/s41467-024-45662-9"
      },
      {
        title: "Global marine microbial diversity and its potential in bioprospecting.",
        authors: "Chen J, Jia Y, Sun Y, Mock T, Li S, Zhang W, Fan G, et al.",
        journal: "Nature",
        year: 2024,
        doi: "10.1038/s41586-024-07891-2",
        pmid: "39232160",
        url: "https://doi.org/10.1038/s41586-024-07891-2"
      },
      {
        title: "Depolymerization within a Circular Plastics System.",
        authors: "Clark RA, Shaver MP.",
        journal: "Chem Rev",
        year: 2024,
        doi: "10.1021/acs.chemrev.3c00739",
        pmid: "38386877",
        url: "https://doi.org/10.1021/acs.chemrev.3c00739"
      }
    ]
  },
  {
    id: "marine-bio-cdr",
    title: "Marine Bio-CDR: Macroalgae Sequestration & Air-Sea Equilibrium",
    frontier: "Marine Bio-CDR",
    summary:
      "Seaweed farming and microalgae cultivation are widely proposed for marine carbon dioxide removal (mCDR), but rigorous biogeochemical studies highlight air-sea CO2 equilibration lags, nutrient competition, and MRV requirements.",
    keyTakeaways: [
      "Air-sea CO2 equilibration timescales can decouple macroalgae biomass growth from verifiable atmospheric drawdown (J Phycol 2024).",
      "State-of-knowledge reviews emphasize combining durability verification with co-benefits (bio-materials, feed) rather than naive sinking offsets.",
      "Standardized natural climate solution principles require strict additionality and leakage accounting (Nat Commun 2024)."
    ],
    defaultQuery: "(\"microalgae\" OR \"macroalgae\") AND \"carbon dioxide removal\"",
    papers: [
      {
        title: "Air-sea carbon dioxide equilibrium: Will it be possible to use seaweeds for carbon removal offsets?",
        authors: "Hurd CL, Gattuso JP, Boyd PW.",
        journal: "J Phycol",
        year: 2024,
        doi: "10.1111/jpy.13405",
        pmid: "37943584",
        url: "https://doi.org/10.1111/jpy.13405"
      },
      {
        title: "Carbon removal and climate change mitigation by seaweed farming: A state of knowledge review.",
        authors: "Pessarrodona A, Howard J, Pidgeon E, Wernberg T, Filbee-Dexter K.",
        journal: "Sci Total Environ",
        year: 2024,
        doi: "10.1016/j.scitotenv.2024.170525",
        pmid: "38309363",
        url: "https://doi.org/10.1016/j.scitotenv.2024.170525"
      },
      {
        title: "The principles of natural climate solutions.",
        authors: "Ellis PW, Page AM, Wood S, Cook-Patton SC, et al.",
        journal: "Nat Commun",
        year: 2024,
        doi: "10.1038/s41467-023-44425-2",
        pmid: "38263156",
        url: "https://doi.org/10.1038/s41467-023-44425-2"
      }
    ]
  }
];

// --- src/paygate.mjs ---
/**
 * Zero-dependency x402 v2 (/verify + /settle + PAYMENT-RESPONSE) + timing-safe Stripe API-key gate
 * for BioClim-Synth. Derived from https://github.com/TheMoonlightLabs/x402-paygate
 */

const PAYGATE_FACILITATOR_URL = "https://x402.org/facilitator";
const PAYGATE_NETWORK = "eip155:84532";
const PAYGATE_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const PAYGATE_MAX_SIG_BYTES = 16 * 1024;
const PAYGATE_FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const paygateEncoder = new TextEncoder();
const paygateDecoder = new TextDecoder("utf-8", { fatal: true });

function paygateTimingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ba = paygateEncoder.encode(a);
  const bb = paygateEncoder.encode(b);
  let diff = ba.length ^ bb.length;
  const max = Math.max(ba.length, bb.length);
  for (let i = 0; i < max; i++) {
    diff |= (i < ba.length ? ba[i] : 0) ^ (i < bb.length ? bb[i] : 0);
  }
  return diff === 0;
}

function paygateUtf8ToBase64(str) {
  const bytes = paygateEncoder.encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function parsePaygateSignature(headerValue) {
  if (typeof headerValue !== "string" || !headerValue.trim() || headerValue.length > PAYGATE_MAX_SIG_BYTES) {
    return { ok: false, error: "Invalid or oversized PAYMENT-SIGNATURE header" };
  }
  try {
    const bin = atob(headerValue.trim());
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(paygateDecoder.decode(bytes), (k, v) => (PAYGATE_FORBIDDEN_KEYS.has(k) ? undefined : v));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "PAYMENT-SIGNATURE must decode to a JSON object" };
    }
    if ((parsed.x402Version !== 1 && parsed.x402Version !== 2) || typeof parsed.scheme !== "string" || typeof parsed.network !== "string" || !parsed.payload || typeof parsed.payload !== "object") {
      return { ok: false, error: "Malformed x402 payment payload" };
    }
    return { ok: true, payload: parsed };
  } catch (err) {
    return { ok: false, error: `Invalid PAYMENT-SIGNATURE: ${err.message}` };
  }
}

function buildBioclimWellKnownX402(env = {}) {
  const payTo = env.PAY_TO_ADDRESS || "0x0000000000000000000000000000000000000000";
  const network = env.X402_NETWORK || PAYGATE_NETWORK;
  const facilitator = env.X402_FACILITATOR_URL || PAYGATE_FACILITATOR_URL;
  return {
    x402Version: 2,
    service: "bioclim-synth",
    version: "1.1.0",
    repo: "https://github.com/TheMoonlightLabs/bioclim-synth",
    facilitator,
    ownerConfigured: payTo !== "0x0000000000000000000000000000000000000000",
    rails: {
      x402: { enabled: true, network, asset: PAYGATE_USDC, facilitator },
      stripe: { enabled: true, authHeaders: ["X-API-Key", "Authorization: Bearer <key>"] },
    },
    resources: [
      {
        route: "POST /api/batch-search",
        description: "Batch federated biotech & climate-tech literature synthesis (up to 10 queries)",
        scheme: "exact",
        network,
        asset: PAYGATE_USDC,
        maxAmountRequired: "2000",
        priceDisplay: "$0.002 USDC",
        payTo,
      },
    ],
  };
}

async function authorizeBioclimBatch(request, env = {}, fetchImpl = globalThis.fetch) {
  const keys = (env.BIOCLIM_API_KEYS || "").split(",").map((k) => k.trim()).filter(Boolean);
  const auth = request.headers.get("authorization") || "";
  const apiKey = request.headers.get("x-api-key") || (auth.startsWith("Bearer ") ? auth.slice(7).trim() : "");
  if (apiKey && keys.some((k) => paygateTimingSafeEqual(apiKey, k))) {
    return { ok: true, rail: "api_key", paymentResponseHeader: null };
  }

  const payTo = env.PAY_TO_ADDRESS || "0x0000000000000000000000000000000000000000";
  const network = env.X402_NETWORK || PAYGATE_NETWORK;
  const facilitator = env.X402_FACILITATOR_URL || PAYGATE_FACILITATOR_URL;
  const requirement = {
    scheme: "exact",
    network,
    asset: PAYGATE_USDC,
    payTo,
    maxAmountRequired: "2000",
    resource: request.url,
    description: "Batch federated biotech & climate-tech literature synthesis (up to 10 queries)",
    maxTimeoutSeconds: 60,
  };
  const challengeBody = {
    x402Version: 2,
    error: "Payment Required",
    accepts: [requirement],
    discovery: "/.well-known/x402",
  };
  const headerValue = paygateUtf8ToBase64(JSON.stringify(challengeBody));

  const sigHdr = request.headers.get("payment-signature");
  if (!sigHdr) {
    return { ok: false, status: 402, body: challengeBody, headerValue };
  }
  const parsed = parsePaygateSignature(sigHdr);
  if (!parsed.ok) {
    return { ok: false, status: 402, body: { ...challengeBody, invalidReason: parsed.error }, headerValue };
  }
  try {
    const vRes = await fetchImpl(`${facilitator.replace(/\/+$/, "")}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        x402Version: parsed.payload.x402Version,
        paymentPayload: parsed.payload,
        paymentRequirements: requirement,
      }),
    });
    const vData = vRes.ok ? await vRes.json() : null;
    if (!vData?.isValid) {
      return {
        ok: false,
        status: 402,
        body: { ...challengeBody, invalidReason: vData?.invalidReason || "Facilitator rejected payment" },
        headerValue,
      };
    }
    const sRes = await fetchImpl(`${facilitator.replace(/\/+$/, "")}/settle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        x402Version: parsed.payload.x402Version,
        paymentPayload: parsed.payload,
        paymentRequirements: requirement,
      }),
    });
    const sData = sRes.ok ? await sRes.json() : null;
    if (!sData?.success) {
      return {
        ok: false,
        status: 402,
        body: { ...challengeBody, invalidReason: sData?.errorReason || "Facilitator settlement failed" },
        headerValue,
      };
    }
    const paymentResponseHeader = paygateUtf8ToBase64(JSON.stringify({
      success: true,
      transaction: sData.transaction || null,
      network: sData.network || network,
    }));
    return { ok: true, rail: "x402", payer: vData.payer || null, paymentResponseHeader };
  } catch (err) {
    return {
      ok: false,
      status: 402,
      body: { ...challengeBody, invalidReason: `Facilitator unreachable: ${err.message}` },
      headerValue,
    };
  }
}

// --- src/app.mjs ---
/**
 * BioClim-Synth HTTP API Router (Cloudflare Worker & Node.js compatible).
 */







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
function toBibTeX(paper) {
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

async function handleRequest(request, { fetchImpl = fetch, env = {} } = {}) {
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

export default {
  async fetch(request, env) {
    return handleRequest(request, { env });
  },
};
