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
export function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Deduplicate papers by DOI first, then by normalized title.
 * When a duplicate is found, merge metadata (preferring richer citation counts / abstracts).
 */
export function deduplicatePapers(papers) {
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
export function scorePaper(paper, currentYear = 2026) {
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
export function sortPapers(papers, sortBy = "signal") {
  const copy = [...papers];
  if (sortBy === "recent") {
    return copy.sort((a, b) => (b.publishedDate || "").localeCompare(a.publishedDate || ""));
  }
  if (sortBy === "citations") {
    return copy.sort((a, b) => (b.citations || 0) - (a.citations || 0));
  }
  return copy.sort((a, b) => (b.signalScore || 0) - (a.signalScore || 0));
}
