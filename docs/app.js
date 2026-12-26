const API_BASE = "https://an-priya-bioclim-synth.moonlightlabs.workers.dev";

const els = {
  statusDot: document.getElementById("status-dot"),
  statusText: document.getElementById("status-text"),
  searchForm: document.getElementById("search-form"),
  queryInput: document.getElementById("query-input"),
  srcEuropePmc: document.getElementById("src-europepmc"),
  srcArxiv: document.getElementById("src-arxiv"),
  srcOpenAlex: document.getElementById("src-openalex"),
  sortSelect: document.getElementById("sort-select"),
  briefsGrid: document.getElementById("briefs-grid"),
  resultsMeta: document.getElementById("results-meta"),
  resultsList: document.getElementById("results-list"),
  resultCount: document.getElementById("result-count"),
  tabs: document.querySelectorAll(".tab"),
  panels: document.querySelectorAll(".panel"),
  chips: document.querySelectorAll(".chip"),
};

function switchTab(tabName) {
  els.tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === tabName));
  els.panels.forEach((p) => p.classList.toggle("active", p.id === `panel-${tabName}`));
}

function makeEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function formatBibTeX(paper) {
  const firstAuthor = (paper.authors?.[0] || "unknown")
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();
  const year = paper.year || "nd";
  const authors = (paper.authors || []).join(" and ") || "Unknown";
  const lines = [
    `@article{${firstAuthor}${year},`,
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

async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`);
    const data = await res.json();
    if (data.ok) {
      els.statusDot.classList.add("online");
      els.statusText.textContent = `Live API v${data.version} (${data.briefCount} briefs)`;
      return;
    }
  } catch {
    // handled below
  }
  els.statusText.textContent = "API unreachable";
}

async function loadBriefs() {
  try {
    const res = await fetch(`${API_BASE}/api/briefs`);
    const data = await res.json();
    els.briefsGrid.textContent = "";

    for (const brief of data.briefs || []) {
      const card = makeEl("article", "card");
      card.appendChild(makeEl("span", "badge", brief.frontier));
      card.appendChild(makeEl("h2", "", brief.title));
      card.appendChild(makeEl("p", "muted", brief.summary));

      const ul = makeEl("ul", "takeaways");
      for (const tk of brief.keyTakeaways || []) {
        ul.appendChild(makeEl("li", "", tk));
      }
      card.appendChild(ul);

      const pList = makeEl("ul", "paper-mini-list");
      for (const p of brief.papers || []) {
        const li = makeEl("li");
        const a = makeEl("a", "", p.title);
        a.href = p.url;
        a.target = "_blank";
        a.rel = "noopener";
        li.appendChild(a);
        li.appendChild(makeEl("div", "muted", `${p.authors} — ${p.journal} (${p.year}) · DOI: ${p.doi}`));
        pList.appendChild(li);
      }
      card.appendChild(pList);

      const btn = makeEl("button", "btn-secondary", "Search Live Frontier →");
      btn.type = "button";
      btn.addEventListener("click", () => {
        els.queryInput.value = brief.defaultQuery;
        runSearch(brief.defaultQuery);
      });
      card.appendChild(btn);

      els.briefsGrid.appendChild(card);
    }
  } catch (err) {
    els.briefsGrid.textContent = `Failed to load briefs: ${err.message}`;
  }
}

function renderPaperCard(paper) {
  const card = makeEl("article", "card");

  const header = makeEl("div", "paper-header");
  const titleWrap = makeEl("div");
  const h3 = makeEl("h3");
  if (paper.url) {
    const a = makeEl("a", "", paper.title);
    a.href = paper.url;
    a.target = "_blank";
    a.rel = "noopener";
    h3.appendChild(a);
  } else {
    h3.textContent = paper.title;
  }
  titleWrap.appendChild(h3);

  const authorText = (paper.authors || []).slice(0, 5).join(", ") + (paper.authorCount > 5 ? " et al." : "");
  titleWrap.appendChild(
    makeEl(
      "div",
      "meta-line",
      `${authorText || "Unknown authors"} · ${paper.journal || "Unknown"} (${paper.year || "n.d."}) · Citations: ${paper.citations ?? 0}`
    )
  );
  header.appendChild(titleWrap);

  const scoreBox = makeEl("div", "score-box");
  scoreBox.appendChild(makeEl("span", "score-num", String(paper.signalScore ?? 0)));
  scoreBox.appendChild(makeEl("span", "score-lbl", "Signal"));
  header.appendChild(scoreBox);
  card.appendChild(header);

  const tagsRow = makeEl("div", "tags-row");
  for (const s of paper.sources || [paper.source]) {
    tagsRow.appendChild(makeEl("span", "tag", s));
  }
  if (paper.isOpenAccess) tagsRow.appendChild(makeEl("span", "tag oa", "Open Access"));
  for (const b of paper.signalBreakdown?.matchedBiotech || []) {
    tagsRow.appendChild(makeEl("span", "tag bio", b));
  }
  for (const c of paper.signalBreakdown?.matchedClimate || []) {
    tagsRow.appendChild(makeEl("span", "tag clim", c));
  }
  card.appendChild(tagsRow);

  if (paper.abstract) {
    const details = makeEl("details");
    details.appendChild(makeEl("summary", "", "Read abstract"));
    details.appendChild(makeEl("p", "", paper.abstract));
    card.appendChild(details);
  }

  const actions = makeEl("div", "tags-row");
  actions.style.marginTop = "0.75rem";
  const bibBtn = makeEl("button", "btn-secondary", "Copy BibTeX");
  bibBtn.type = "button";
  bibBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(formatBibTeX(paper));
      bibBtn.textContent = "Copied!";
      setTimeout(() => (bibBtn.textContent = "Copy BibTeX"), 1500);
    } catch {
      bibBtn.textContent = "Copy failed";
    }
  });
  actions.appendChild(bibBtn);
  card.appendChild(actions);

  return card;
}

async function runSearch(query) {
  const q = String(query || "").trim();
  if (!q) return;

  switchTab("results");
  els.resultsMeta.textContent = `Searching EuropePMC, arXiv & OpenAlex for "${q}"...`;
  els.resultsList.textContent = "";

  const sources = [];
  if (els.srcEuropePmc.checked) sources.push("europepmc");
  if (els.srcArxiv.checked) sources.push("arxiv");
  if (els.srcOpenAlex?.checked) sources.push("openalex");
  if (sources.length === 0) sources.push("europepmc");

  const params = new URLSearchParams({
    q,
    sources: sources.join(","),
    sort: els.sortSelect.value,
    limit: "15",
  });

  try {
    const res = await fetch(`${API_BASE}/api/search?${params.toString()}`);
    const data = await res.json();
    if (!data.ok) {
      els.resultsMeta.textContent = `Error: ${data.error}`;
      return;
    }

    els.resultCount.textContent = String(data.count);
    const statusParts = Object.entries(data.sourceStatus || {}).map(([k, v]) =>
      v.ok ? `${k}: ${v.totalHits} hits` : `${k}: error`
    );
    els.resultsMeta.textContent = `Showing ${data.count} deduplicated papers (${statusParts.join(" · ")})`;

    if (!data.papers || data.papers.length === 0) {
      els.resultsList.appendChild(makeEl("p", "muted", "No papers found. Try broader keywords."));
      return;
    }

    for (const paper of data.papers) {
      els.resultsList.appendChild(renderPaperCard(paper));
    }
  } catch (err) {
    els.resultsMeta.textContent = `Request failed: ${err.message}`;
  }
}

els.tabs.forEach((tab) => tab.addEventListener("click", () => switchTab(tab.dataset.tab)));
els.searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runSearch(els.queryInput.value);
});
els.chips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const q = chip.dataset.query;
    els.queryInput.value = q;
    runSearch(q);
  });
});

checkHealth();
loadBriefs();
