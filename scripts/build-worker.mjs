/**
 * Zero-dependency bundler that combines src/ ES modules into a single
 * standalone Cloudflare Worker script at dist/worker.mjs.
 */

import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const files = [
  "src/sources/europepmc.mjs",
  "src/sources/arxiv.mjs",
  "src/sources/openalex.mjs",
  "src/scoring.mjs",
  "src/briefs.mjs",
  "src/paygate.mjs",
  "src/app.mjs",
];

function stripImportsAndExports(code) {
  return code
    .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
    .replace(/^export\s+(async\s+function|function|const|let|var|class)\s+/gm, "$1 ");
}

const chunks = [
  "// Auto-generated standalone Cloudflare Worker bundle for BioClim-Synth",
  "// Built by scripts/build-worker.mjs",
  "",
];

for (const rel of files) {
  const full = path.join(root, rel);
  const raw = fs.readFileSync(full, "utf8");
  chunks.push(`// --- ${rel} ---`);
  chunks.push(stripImportsAndExports(raw).trim());
  chunks.push("");
}

chunks.push("export default {");
chunks.push("  async fetch(request, env) {");
chunks.push("    return handleRequest(request, { env });");
chunks.push("  },");
chunks.push("};");
chunks.push("");

const distDir = path.join(root, "dist");
fs.mkdirSync(distDir, { recursive: true });
const outPath = path.join(distDir, "worker.mjs");
fs.writeFileSync(outPath, chunks.join("\n"), "utf8");
console.log(`Built ${outPath} (${fs.statSync(outPath).size} bytes)`);
