import { readFileSync, writeFileSync } from "node:fs";

const trackers = [
  '<script defer src="https://umami.yongyuan.name/script.js" data-website-id="e8f187bd-fb22-4fcb-81b8-f87eda4138ce"></script>',
  `<script type="text/javascript">
(function(c,l,a,r,i,t,y){
c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
})(window, document, "clarity", "script", "zvgmygp8jf");
</script>`,
];

for (const file of process.argv.slice(2)) {
  // Preserve the original bytes of pages that use legacy encodings.
  const html = readFileSync(file, "latin1");
  const missing = trackers.filter((tracker) => !html.includes(tracker));
  if (missing.length === 0) continue;
  if (!/<\/head\s*>/i.test(html)) {
    throw new Error(`No </head> found in ${file}`);
  }
  writeFileSync(
    file,
    html.replace(/<\/head\s*>/i, (tag) => `  ${missing.join("\n  ")}\n${tag}`),
    "latin1",
  );
}
