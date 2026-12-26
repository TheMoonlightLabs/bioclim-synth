import test from "node:test";
import assert from "node:assert/strict";

import { normalizeEuropePmcItem, cleanScientificText } from "../src/sources/europepmc.mjs";
import { parseArxivAtom } from "../src/sources/arxiv.mjs";
import { reconstructOpenAlexAbstract, normalizeOpenAlexWork } from "../src/sources/openalex.mjs";
import { deduplicatePapers, scorePaper, sortPapers } from "../src/scoring.mjs";
import { handleRequest, toBibTeX } from "../src/app.mjs";

const SAMPLE_ARXIV_XML = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/" xmlns:arxiv="http://arxiv.org/schemas/atom" xmlns="http://www.w3.org/2005/Atom">
  <opensearch:totalResults>2</opensearch:totalResults>
  <entry>
    <id>http://arxiv.org/abs/2506.18335v1</id>
    <title>Engineered Methanotroph Bioreactors for Direct Methane Mitigation</title>
    <summary>We model aerobic methanotroph carbon capture pathways for climate mitigation.</summary>
    <published>2025-06-23T06:32:36Z</published>
    <category term="q-bio.MN" scheme="http://arxiv.org/schemas/atom"/>
    <author><name>Jane Doe</name></author>
    <author><name>John Smith</name></author>
    <arxiv:doi>10.1000/test-doi-1</arxiv:doi>
  </entry>
</feed>`;

test("cleanScientificText strips HTML tags and entities", () => {
  assert.equal(
    cleanScientificText("Enzymatic Conversion of CO&lt;sub&gt;2&lt;/sub&gt;: A &amp; B"),
    "Enzymatic Conversion of CO2: A & B"
  );
});

test("normalizeEuropePmcItem maps core fields accurately", () => {
  const item = normalizeEuropePmcItem({
    id: "40016510",
    source: "MED",
    pmid: "40016510",
    pmcid: "PMC11879842",
    doi: "10.1038/s41564-025-01941-9",
    title: "One-carbon fixation via the synthetic reductive glycine pathway.",
    authorString: "Dronsella B, Orsi E.",
    journalTitle: "Nat Microbiol",
    pubYear: "2025",
    citedByCount: 44,
    isOpenAccess: "Y",
    pubType: "research-article; journal article",
  });

  assert.equal(item.id, "doi:10.1038/s41564-025-01941-9");
  assert.equal(item.year, 2025);
  assert.equal(item.citations, 44);
  assert.equal(item.isOpenAccess, true);
  assert.equal(item.authors.length, 2);
});

test("parseArxivAtom extracts entries, authors, categories, and DOI", () => {
  const parsed = parseArxivAtom(SAMPLE_ARXIV_XML);
  assert.equal(parsed.totalHits, 2);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].arxivId, "2506.18335v1");
  assert.equal(parsed.items[0].doi, "10.1000/test-doi-1");
  assert.deepEqual(parsed.items[0].authors, ["Jane Doe", "John Smith"]);
  assert.deepEqual(parsed.items[0].categories, ["q-bio.MN"]);
});

test("deduplicatePapers merges records sharing a DOI and keeps richer metadata", () => {
  const p1 = {
    id: "doi:10.1000/test-doi-1",
    source: "europepmc",
    title: "Engineered Methanotroph Bioreactors",
    doi: "10.1000/test-doi-1",
    citations: 19,
    abstract: "",
    isOpenAccess: false,
  };
  const p2 = {
    id: "doi:10.1000/test-doi-1",
    source: "arxiv",
    title: "Engineered Methanotroph Bioreactors",
    doi: "10.1000/test-doi-1",
    citations: 0,
    abstract: "Full preprint abstract.",
    isOpenAccess: true,
    arxivId: "2506.18335v1",
  };
  const deduped = deduplicatePapers([p1, p2]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].citations, 19);
  assert.equal(deduped[0].abstract, "Full preprint abstract.");
  assert.equal(deduped[0].isOpenAccess, true);
  assert.deepEqual(deduped[0].sources, ["europepmc", "arxiv"]);
});

test("scorePaper rewards cross-disciplinary biotech + climate papers", () => {
  const cross = scorePaper({
    title: "Computational redesign of PETase enzyme for plastic depolymerization and carbon mitigation",
    abstract: "Synthetic biology hydrolase pathway for circular upcycling.",
    year: 2025,
    citations: 18,
    isOpenAccess: true,
    doi: "10.1038/example",
    categories: ["research-article"],
  }, 2026);

  const narrow = scorePaper({
    title: "A general survey of linear algebra",
    abstract: "Matrix decompositions.",
    year: 2018,
    citations: 0,
    isOpenAccess: false,
    categories: ["review"],
  }, 2026);

  assert.ok(cross.signalScore > narrow.signalScore + 40);
  assert.ok(cross.signalBreakdown.matchedBiotech.length > 0);
  assert.ok(cross.signalBreakdown.matchedClimate.length > 0);
});

test("handleRequest serves /health, /api/briefs, and /api/search with mocked fetch", async () => {
  const healthRes = await handleRequest(new Request("https://example.test/health"));
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.service, "bioclim-synth");

  const briefsRes = await handleRequest(new Request("https://example.test/api/briefs"));
  assert.equal(briefsRes.status, 200);
  const briefs = await briefsRes.json();
  assert.ok(briefs.count >= 4);

  const badSearch = await handleRequest(new Request("https://example.test/api/search"));
  assert.equal(badSearch.status, 400);

  const mockFetch = async (url) => {
    if (String(url).includes("europepmc")) {
      return new Response(
        JSON.stringify({
          hitCount: 1,
          resultList: {
            result: [
              {
                id: "123",
                pmid: "123",
                doi: "10.1000/test-doi-1",
                title: "Engineered Methanotroph Bioreactors for Direct Methane Mitigation",
                authorString: "Doe J, Smith J.",
                pubYear: "2025",
                citedByCount: 14,
                isOpenAccess: "Y",
              },
            ],
          },
        }),
        { status: 200 }
      );
    }
    return new Response(SAMPLE_ARXIV_XML, { status: 200 });
  };

  const searchRes = await handleRequest(
    new Request("https://example.test/api/search?q=methanotroph+methane&limit=10&sort=signal"),
    { fetchImpl: mockFetch }
  );
  assert.equal(searchRes.status, 200);
  const payload = await searchRes.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.count, 1); // deduplicated across EuropePMC + arXiv!
  assert.deepEqual(payload.papers[0].sources, ["europepmc", "arxiv"]);
});

test("toBibTeX formats valid BibTeX entry", () => {
  const bib = toBibTeX({
    title: "Synthetic Carbon Fixation",
    authors: ["Dronsella B", "Erb TJ"],
    journal: "Nat Microbiol",
    year: 2025,
    doi: "10.1038/s41564-025-01941-9",
    url: "https://doi.org/10.1038/s41564-025-01941-9",
  });
  assert.ok(bib.includes("@article{dronsella2025,"));
  assert.ok(bib.includes("doi = {10.1038/s41564-025-01941-9}"));
});

test("reconstructOpenAlexAbstract & normalizeOpenAlexWork handle inverted index", () => {
  const abstract = reconstructOpenAlexAbstract({
    Engineered: [0],
    methanotrophs: [1],
    capture: [2],
    methane: [3],
  });
  assert.equal(abstract, "Engineered methanotrophs capture methane");

  const norm = normalizeOpenAlexWork({
    id: "https://openalex.org/W12345",
    doi: "https://doi.org/10.1000/oa-1",
    display_name: "Methanotroph Climate Mitigation",
    publication_year: 2025,
    cited_by_count: 12,
    open_access: { is_oa: true },
    authorships: [{ author: { display_name: "Alice Lin" } }],
    abstract_inverted_index: { Methane: [0], removal: [1] },
  });
  assert.equal(norm.source, "openalex");
  assert.equal(norm.doi, "10.1000/oa-1");
  assert.equal(norm.abstract, "Methane removal");
  assert.equal(norm.isOpenAccess, true);
});

test("GET / serves HTML dashboard and /health includes canonical repo_url", async () => {
  const rootRes = await handleRequest(new Request("https://example.test/"));
  assert.equal(rootRes.status, 200);
  assert.ok(rootRes.headers.get("Content-Type").includes("text/html"));

  const healthRes = await handleRequest(new Request("https://example.test/health"));
  const health = await healthRes.json();
  assert.equal(health.repo_url, "https://github.com/TheMoonlightLabs/bioclim-synth");
  assert.ok(health.sources.includes("openalex"));
});
