---
name: bioclim-literature-synth
description: Synthesize overlooked biotech and climate-tech breakthroughs using the live BioClim-Synth API (EuropePMC, arXiv, OpenAlex) with DOI verification and cross-disciplinary signal scoring.
---

# BioClim-Synth Literature Synthesis Skill

Use this skill when researching cross-disciplinary **biotech × climate-tech** topics (e.g., synthetic carbon fixation, engineered methanotrophs, enzymatic plastic upcycling, marine bio-CDR, CRISPR crop resilience).

## Live API Endpoints
Base URL: `https://an-priya-bioclim-synth.moonlightlabs.workers.dev`

1. **Health & Metadata:**
   ```bash
   curl -sS https://an-priya-bioclim-synth.moonlightlabs.workers.dev/health
   ```
2. **Curated DOI-Verified Synthesis Briefs:**
   ```bash
   curl -sS https://an-priya-bioclim-synth.moonlightlabs.workers.dev/api/briefs
   ```
3. **Live Federated Search (EuropePMC + arXiv + OpenAlex):**
   ```bash
   curl -sS "https://an-priya-bioclim-synth.moonlightlabs.workers.dev/api/search?q=methanotroph+methane&sources=europepmc,arxiv,openalex&sort=signal&limit=10"
   ```
   - `sort`: `signal` (default, 0–100 cross-disciplinary breakthrough score), `recent`, or `citations`.
   - `sources`: comma-separated subset of `europepmc,arxiv,openalex`.
   - `limit`: `1..25`.

## Interpreting `signalScore` (0–100)
- **Cross-Disciplinary Bridge (0–40):** Rewards papers explicitly bridging biotech mechanisms (enzymes, metabolic pathways, CRISPR, methanotrophs) with climate-tech outcomes (CO2/CH4 mitigation, CDR, plastic depolymerization).
- **Recency (0–25):** Prioritizes 2024–2026 breakthroughs.
- **Open Science (0–15):** Rewards Open Access availability and persistent identifiers (DOI / arXiv ID).
- **Overlooked Breakthrough Signal (0–20):** Highlights primary research with early traction (1–80 citations) or fresh preprints over saturated review articles.

## Verification Checklist
- Always cite exact DOIs or arXiv IDs returned by `/api/search` or `/api/briefs`.
- Cross-check `sourceStatus` in the JSON response to see which upstream APIs contributed hits.
