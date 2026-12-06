import { readFileSync, writeFileSync } from "node:fs";

const tracker = '<script defer src="https://umami.yongyuan.name/script.js" data-website-id="e8f187bd-fb22-4fcb-81b8-f87eda4138ce"></script>';

for (const file of process.argv.slice(2)) {
  // Preserve the original bytes of pages that use legacy encodings.
  const html = readFileSync(file, "latin1");
  if (html.includes(tracker)) continue;
  writeFileSync(file, html.replace(/<\/head\s*>/i, (tag) => `  ${tracker}\n${tag}`), "latin1");
}
