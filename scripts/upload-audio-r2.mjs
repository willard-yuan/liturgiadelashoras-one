#!/usr/bin/env node
/**
 * Upload staged neural audio files (.audio-out/audio/**) to Cloudflare R2
 * via Wrangler with optimal Content-Type and Cache-Control headers.
 *
 * Usage:
 *   node scripts/upload-audio-r2.mjs --bucket=liturgiadelashoras-audio [--month=2027/ene] [--force]
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function resolveWranglerBin() {
  if (process.env.WRANGLER_BIN && existsSync(process.env.WRANGLER_BIN)) {
    return { cmd: process.env.WRANGLER_BIN, prefix: [] };
  }
  const npxCache = join(homedir(), ".npm", "_npx");
  if (existsSync(npxCache)) {
    for (const dir of readdirSync(npxCache)) {
      const candidate = join(npxCache, dir, "node_modules", ".bin", "wrangler");
      if (existsSync(candidate)) return { cmd: candidate, prefix: [] };
    }
  }
  return { cmd: "npx", prefix: ["wrangler"] };
}

function parseArgs(argv) {
  const opts = {
    bucket: process.env.R2_BUCKET || "liturgiadelashoras-audio",
    outDir: resolve(ROOT, ".audio-out"),
    month: "",
    force: false,
    dryRun: false,
  };
  for (const arg of argv) {
    if (arg === "--force") opts.force = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg.startsWith("--bucket=")) opts.bucket = arg.slice(9);
    else if (arg.startsWith("--out-dir=")) opts.outDir = resolve(ROOT, arg.slice(10));
    else if (arg.startsWith("--month=")) opts.month = arg.slice(8);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  const res = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) res.push(...walkFiles(full));
    else if (entry.isFile() && /\.(mp3|json)$/i.test(entry.name)) res.push(full);
  }
  return res.sort();
}

function sha256(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex").slice(0, 16);
}

const opts = parseArgs(process.argv.slice(2));
const audioRoot = join(opts.outDir, "audio");
const scanDir = opts.month ? join(audioRoot, opts.month) : audioRoot;
const files = walkFiles(scanDir);
if (!files.length) {
  console.error(`No .mp3/.json files found under ${scanDir}`);
  process.exit(1);
}

const statePath = join(opts.outDir, ".uploaded.json");
const uploaded = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};

const wrangler = resolveWranglerBin();
let sent = 0;
let skipped = 0;

for (const filePath of files) {
  const key = "audio/" + relative(audioRoot, filePath).replaceAll("\\", "/");
  const hash = sha256(filePath);
  const isManifest = key.endsWith("/manifest.json");

  if (!opts.force && !isManifest && uploaded[key] === hash) {
    skipped += 1;
    continue;
  }

  const contentType = key.endsWith(".mp3") ? "audio/mpeg" : "application/json; charset=utf-8";
  const cacheControl = isManifest
    ? "public, max-age=300"
    : "public, max-age=31536000, immutable";

  if (opts.dryRun) {
    console.log(`[dry-run] PUT r2://${opts.bucket}/${key} (${contentType})`);
    sent += 1;
    continue;
  }

  execFileSync(
    wrangler.cmd,
    [
      ...wrangler.prefix,
      "r2",
      "object",
      "put",
      `${opts.bucket}/${key}`,
      "--remote",
      "--file",
      filePath,
      "--content-type",
      contentType,
      "--cache-control",
      cacheControl,
    ],
    { stdio: "inherit" },
  );
  uploaded[key] = hash;
  writeFileSync(statePath, JSON.stringify(uploaded, null, 2));
  sent += 1;
}

console.log(`Done. Uploaded: ${sent}, Skipped unchanged: ${skipped} (bucket: ${opts.bucket})`);
