import { readFileSync, writeFileSync } from "node:fs";

const tracker = '<script defer fetchpriority="low" src="https://cloud.umami.is/script.js" data-website-id="dd8a391c-5aa0-44d7-bbb2-814f8e0b15fc" data-domains="liturgiadelashoras.one"></script>';

for (const file of process.argv.slice(2)) {
  // Preserve the original bytes of pages that use legacy encodings.
  const html = readFileSync(file, "latin1");
  if (html.includes(tracker)) continue;
  writeFileSync(file, html.replace(/<\/head\s*>/i, (tag) => `  ${tracker}\n${tag}`), "latin1");
}
