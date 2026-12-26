# BioClim-Synth

**Cross-Disciplinary Biotech & Climate-Tech Literature Synthesizer**

BioClim-Synth is an open-science reference engine that federates live literature searches across **EuropePMC** (PubMed, PMC, bioRxiv) and **arXiv** (`q-bio`, `physics.ao-ph`, etc.), deduplicates records by DOI and normalized title, and ranks papers using a transparent **Cross-Disciplinary & Overlooked Breakthrough Signal Score**.

## Live Endpoints
- **Live Web App (GitHub Pages):** https://themoonlightlabs.github.io/bioclim-synth/
- **Live API (Cloudflare Worker):** https://an-priya-bioclim-synth.moonlightlabs.workers.dev
  - `GET /health` — Service metadata & status
  - `GET /api/briefs` — Curated, DOI-verified synthesis briefs across 4 high-impact biotech × climate-tech frontiers
  - `GET /api/search?q=<query>&sources=europepmc,arxiv&limit=15&sort=signal|recent|citations` — Live federated search with deduplication & scoring

## Architecture
- `src/sources/europepmc.mjs` — EuropePMC REST API client & normalizer
- `src/sources/arxiv.mjs` — Zero-dependency arXiv Atom XML parser & client
- `src/scoring.mjs` — DOI/title deduplication & transparent 0–100 Cross-Disciplinary Signal scoring engine
- `src/briefs.mjs` — Literature-verified synthesis briefs (Synthetic Carbon Fixation, Engineered Methanotrophs, Enzymatic Plastic Upcycling, Marine Bio-CDR)
- `src/app.mjs` — Cloudflare Worker & Node.js compatible HTTP router with CORS & input bounds checks
- `scripts/build-worker.mjs` — Zero-dependency ESM bundler producing `dist/worker.mjs`
- `docs/` — Static GitHub Pages scientific reference web UI with BibTeX export
- `tests/bioclim.test.mjs` — Node.js built-in test suite (`node --test`)

## Local Development & Testing
```bash
npm test
npm run build:worker
```

## License
MIT
