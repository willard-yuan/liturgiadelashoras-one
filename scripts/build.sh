#!/bin/sh
# Build the site for Cloudflare Pages / Workers static assets.
#
# Why this exists:
#   Cloudflare resolves a directory URL (e.g. /sync/2026/dic/01/) only via
#   index.html. This repository uses index.htm everywhere, so without this
#   build step Cloudflare would fall back to the root index.html (SPA-style)
#   and silently show the home calendar instead of the requested day.
#
# Usage: sh scripts/build.sh   -> produces ./dist (requires Node.js)
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
OUT="$ROOT/dist"

mkdir -p "$OUT"
find "$OUT" -mindepth 1 -delete

# Copy the static site, leaving out repo/build metadata.
( cd "$ROOT" && tar -cf - \
    --exclude='./.git' \
    --exclude='./.github' \
    --exclude='./.audio-out' \
    --exclude='./.workbuddy' \
    --exclude='./dist' \
    --exclude='./.wrangler' \
    --exclude='./*Performance-on-Search-*' \
    --exclude='./.tranco' \
    --exclude='./scripts' \
    --exclude='./.gitignore' \
    --exclude='./readme.md' \
    --exclude='./_config.yml' \
    --exclude='./wrangler.jsonc' \
    . ) | ( cd "$OUT" && tar -xf - )

find "$OUT" -type f -name '.DS_Store' -delete

node "$ROOT/scripts/build-calendar.mjs" "$OUT"
node "$ROOT/scripts/build-sample-pages.mjs" "$OUT"

# Cloudflare-compatible directory indexes (one per index.htm).
find "$OUT" -type f -name 'index.htm' -print | while IFS= read -r f; do
  cp "$f" "${f%.htm}.html"
done

# A top-level 404.html lets missing dates return a real 404.
cat > "$OUT/404.html" <<'HTML'
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>404 - Liturgia de las Horas</title>
  <link rel="icon" href="/images/favicon.ico?v=2" type="image/x-icon">
  <link rel="apple-touch-icon" sizes="180x180" href="/images/apple-touch-icon-180x180.png?v=2">
</head>
<body style="font-family:Verdana,Arial,sans-serif;background:var(--site-bg,#f7f5e8);color:var(--site-text,#30362e);text-align:center;padding:3rem">
  <h1>P&aacute;gina no encontrada</h1>
  <p>La p&aacute;gina solicitada no existe.</p>
  <p><a href="/">Volver al calendario</a></p>
</body>
</html>
HTML

node "$ROOT/scripts/build-site-info.mjs" "$OUT"

# Add the tracker to every published HTML page, including generated pages.
find "$OUT" -type f \( -name '*.htm' -o -name '*.html' \) \
    -exec node "$ROOT/scripts/add-analytics.mjs" {} +

count=$(find "$OUT" -type f | wc -l | tr -d ' ')
printf 'Built %s files into %s\n' "$count" "$OUT"
