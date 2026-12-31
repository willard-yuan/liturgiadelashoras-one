#!/usr/bin/env node
/**
 * Incrementally sync upcoming liturgical month directories (sync/<YYYY>/<mes>/)
 * from the upstream repository without touching customized local assets,
 * overwriting local fixes, or pulling years of historical archives.
 *
 * Usage:
 *   node scripts/sync-upstream.mjs [--dry-run] [--months=2027/ene,2027/feb] [--overwrite-existing]
 *   node scripts/sync-upstream.mjs --check-only [--warn-days=3]
 */

import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL_SYNC = join(ROOT, "sync");
const MONTH_FOLDERS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];
const IGNORED_FILES = new Set([".DS_Store", "Thumbs.db"]);
const HOUR_FILE_RE =
  /(\bhref\s*=\s*")((?:oficio|laudes|tercia|sexta|nona|visperas|completas)\.htm)(")/gi;

function getMadridDateParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    year: Number(byType.year),
    month: Number(byType.month),
    day: Number(byType.day),
  };
}

function getDefaultTargetMonths(now = new Date()) {
  const { year, month } = getMadridDateParts(now);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return [
    `${year}/${MONTH_FOLDERS[month - 1]}`,
    `${nextYear}/${MONTH_FOLDERS[nextMonth - 1]}`,
  ];
}

function parseArgs(argv) {
  const opts = {
    repo:
      process.env.UPSTREAM_REPO ||
      "https://github.com/liturgiadelashoras/liturgiadelashoras.github.io.git",
    branch: process.env.UPSTREAM_BRANCH || "master",
    subpath: process.env.UPSTREAM_SUBPATH || "sync",
    months: null,
    dryRun: false,
    checkOnly: false,
    repairDir: "",
    overwriteExisting: false,
    warnDays: Number(process.env.WARN_DAYS_BEFORE_MONTH_END ?? 3),
    githubOutput: process.env.GITHUB_OUTPUT || "",
    summaryFile: process.env.GITHUB_STEP_SUMMARY || "",
  };

  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--check-only") opts.checkOnly = true;
    else if (arg === "--overwrite-existing") opts.overwriteExisting = true;
    else if (arg.startsWith("--repair-dir=")) opts.repairDir = arg.slice(13);
    else if (arg.startsWith("--warn-days=")) opts.warnDays = Number(arg.slice(12));
    else if (arg.startsWith("--months=")) {
      const list = arg
        .slice(9)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const m of list) {
        if (!/^\d{4}\/(?:ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)$/.test(m)) {
          throw new Error(`Invalid month format in --months: ${m} (expected YYYY/mes)`);
        }
      }
      opts.months = list;
    } else if (arg.startsWith("--repo=")) opts.repo = arg.slice(7);
    else if (arg.startsWith("--branch=")) opts.branch = arg.slice(9);
    else if (arg.startsWith("--subpath=")) opts.subpath = arg.slice(10);
    else if (arg.startsWith("--github-output=")) opts.githubOutput = arg.slice(16);
    else if (arg.startsWith("--summary-file=")) opts.summaryFile = arg.slice(15);
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (!Number.isInteger(opts.warnDays) || opts.warnDays < 0 || opts.warnDays > 31) {
    throw new Error(`Invalid --warn-days value: ${opts.warnDays}`);
  }
  if (!opts.months || opts.months.length === 0) {
    opts.months = getDefaultTargetMonths();
  }
  return opts;
}

function writeGithubOutputs(outputFile, values) {
  if (!outputFile) return;
  const lines = Object.entries(values).map(
    ([k, v]) => `${k}=${String(v).replace(/\r?\n/g, " ")}`,
  );
  appendFileSync(outputFile, `${lines.join("\n")}\n`);
}

function appendSummary(summaryFile, markdown) {
  if (!summaryFile) return;
  appendFileSync(summaryFile, `${markdown}\n`);
}

function countValidDays(monthDir) {
  if (!existsSync(monthDir)) return 0;
  let count = 0;
  for (const entry of readdirSync(monthDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^(0[1-9]|[12]\d|3[01])$/.test(entry.name)) continue;
    if (existsSync(join(monthDir, entry.name, "index.htm"))) count += 1;
  }
  return count;
}

function checkNextMonthReadiness(warnDays, summaryFile) {
  const { year, month, day } = getMadridDateParts();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const daysRemaining = daysInMonth - day;

  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextMonthFolder = MONTH_FOLDERS[nextMonth - 1];
  const nextMonthRel = `${nextYear}/${nextMonthFolder}`;
  const nextMonthDir = join(LOCAL_SYNC, String(nextYear), nextMonthFolder);
  const firstDayFile = join(nextMonthDir, "01", "index.htm");
  const validDays = countValidDays(nextMonthDir);

  if (existsSync(firstDayFile) && validDays > 0) {
    const msg = `Next-month readiness OK: sync/${nextMonthRel}/ has ${validDays} published days.`;
    console.log(msg);
    appendSummary(
      summaryFile,
      `- **Next-month readiness**: OK (\`sync/${nextMonthRel}/\` has ${validDays} days)`,
    );
    return true;
  }

  if (daysRemaining <= warnDays) {
    const msg =
      `Missing next month liturgical data: sync/${nextMonthRel}/01/index.htm not found ` +
      `(${daysRemaining} day(s) left in ${year}-${String(month).padStart(2, "0")} Europe/Madrid time).`;
    if (process.env.GITHUB_ACTIONS === "true") {
      console.error(`::error::${msg}`);
    } else {
      console.error(`ERROR: ${msg}`);
    }
    appendSummary(
      summaryFile,
      `- **Next-month readiness**: MISSING \`sync/${nextMonthRel}/\` (${daysRemaining} day(s) left)`,
    );
    return false;
  }

  const msg =
    `Next-month check deferred: sync/${nextMonthRel}/ not yet published, ` +
    `but ${daysRemaining} day(s) remain in current month (threshold: <= ${warnDays}).`;
  console.log(msg);
  appendSummary(
    summaryFile,
    `- **Next-month readiness**: Not due yet (${daysRemaining} day(s) remaining)`,
  );
  return true;
}

/**
 * Upstream variant folders (e.g. sync/2026/dic/13/1/ or sync/2027/ene/24/1/1/)
 * sometimes omit minor hours while still linking to "tercia.htm" etc. in the
 * same folder. Walk upward (up to 3 levels, stopping before the month folder)
 * and rewrite missing links to "../<hour>.htm" or "../../<hour>.htm" when an
 * ancestor day folder provides them.
 */
function repairVariantLinks(filePath) {
  const variantDir = dirname(filePath);
  const raw = readFileSync(filePath, "latin1");
  let repaired = 0;
  const fixed = raw.replace(HOUR_FILE_RE, (full, prefix, file, suffix) => {
    const lower = file.toLowerCase();
    if (existsSync(join(variantDir, lower))) return full;
    let ancestor = variantDir;
    for (let up = 1; up <= 3; up += 1) {
      ancestor = dirname(ancestor);
      if (ancestor === LOCAL_SYNC || !ancestor.startsWith(LOCAL_SYNC)) break;
      if (existsSync(join(ancestor, lower))) {
        repaired += 1;
        return `${prefix}${"../".repeat(up)}${lower}${suffix}`;
      }
    }
    return full;
  });
  if (repaired > 0) {
    writeFileSync(filePath, fixed, "latin1");
  }
  return repaired;
}

function repairLocalDirectory(targetDir) {
  const absDir = resolve(ROOT, targetDir);
  if (!existsSync(absDir)) {
    throw new Error(`Directory not found for --repair-dir: ${absDir}`);
  }
  let filesScanned = 0;
  let totalRepaired = 0;
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || IGNORED_FILES.has(entry.name)) continue;
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (entry.isFile() && entry.name.endsWith(".htm")) {
        filesScanned += 1;
        totalRepaired += repairVariantLinks(fullPath);
      }
    }
  }
  walk(absDir);
  console.log(`Scanned ${filesScanned} .htm files in ${targetDir}; repaired ${totalRepaired} broken variant hour links.`);
}

function syncDirectory(srcDir, destDir, monthKey, depth, stats, opts) {
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || IGNORED_FILES.has(entry.name)) continue;

    const srcPath = join(srcDir, entry.name);
    const destPath = join(destDir, entry.name);

    if (entry.isDirectory()) {
      syncDirectory(srcPath, destPath, monthKey, depth + 1, stats, opts);
      continue;
    }
    if (!entry.isFile()) continue;

    if (!existsSync(destPath)) {
      stats.addedFiles += 1;
      stats.changedMonths.add(monthKey);
      if (!opts.dryRun) {
        mkdirSync(dirname(destPath), { recursive: true });
        copyFileSync(srcPath, destPath);
        if (depth >= 2 && destPath.endsWith(".htm")) {
          stats.writtenVariantFiles.push(destPath);
        }
      }
      continue;
    }

    if (!opts.overwriteExisting) {
      stats.skippedExisting += 1;
      continue;
    }

    const srcBuf = readFileSync(srcPath);
    const destBuf = readFileSync(destPath);
    if (Buffer.compare(srcBuf, destBuf) !== 0) {
      stats.updatedFiles += 1;
      stats.changedMonths.add(monthKey);
      if (!opts.dryRun) {
        copyFileSync(srcPath, destPath);
        if (depth >= 2 && destPath.endsWith(".htm")) {
          stats.writtenVariantFiles.push(destPath);
        }
      }
    } else {
      stats.skippedExisting += 1;
    }
  }
}

function syncUpstream(opts) {
  const workDir = mkdtempSync(join(tmpdir(), "liturgia-sync-"));
  try {
    const sparsePaths = opts.months.map((m) => `${opts.subpath}/${m}`);
    console.log(
      `Cloning ${opts.repo} (${opts.branch}, sparse: ${sparsePaths.join(", ")})...`,
    );
    execFileSync(
      "git",
      [
        "clone",
        "--depth",
        "1",
        "--filter=blob:none",
        "--sparse",
        "--branch",
        opts.branch,
        opts.repo,
        workDir,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    execFileSync("git", ["-C", workDir, "sparse-checkout", "set", "--cone", ...sparsePaths], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    const upstreamSha = execFileSync("git", ["-C", workDir, "rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
    }).trim();
    const upstreamDate = execFileSync("git", ["-C", workDir, "show", "-s", "--format=%ci", "HEAD"], {
      encoding: "utf8",
    }).trim();

    const stats = {
      addedFiles: 0,
      updatedFiles: 0,
      skippedExisting: 0,
      repairedLinks: 0,
      changedMonths: new Set(),
      foundMonths: [],
      missingMonths: [],
      writtenVariantFiles: [],
    };

    for (const monthKey of opts.months) {
      const upstreamMonthDir = join(workDir, opts.subpath, monthKey);
      if (!existsSync(upstreamMonthDir)) {
        stats.missingMonths.push(monthKey);
        continue;
      }
      stats.foundMonths.push(monthKey);
      syncDirectory(upstreamMonthDir, join(LOCAL_SYNC, monthKey), monthKey, 0, stats, opts);
    }

    // Repair any broken relative links in newly synced variant subdirectories
    // after all files for the month are in place.
    for (const filePath of stats.writtenVariantFiles) {
      stats.repairedLinks += repairVariantLinks(filePath);
    }

    const changed = stats.addedFiles > 0 || stats.updatedFiles > 0;
    const syncedMonths = [...stats.changedMonths].sort().join(", ");

    console.log(
      [
        `Upstream HEAD: ${upstreamSha} (${upstreamDate})`,
        `Target months: ${opts.months.join(", ")}`,
        `Found upstream: ${stats.foundMonths.join(", ") || "None"}`,
        `Not yet upstream: ${stats.missingMonths.join(", ") || "None"}`,
        `Mode: ${opts.dryRun ? "dry-run" : "apply"} (overwrite-existing: ${opts.overwriteExisting})`,
        `Added: ${stats.addedFiles}, Updated: ${stats.updatedFiles}, Existing kept: ${stats.skippedExisting}, Variant links repaired: ${stats.repairedLinks}`,
        syncedMonths ? `Changed months: ${syncedMonths}` : "No new liturgical files to sync.",
      ].join("\n"),
    );

    writeGithubOutputs(opts.githubOutput, {
      upstream_sha: upstreamSha,
      upstream_date: upstreamDate,
      added_files: stats.addedFiles,
      updated_files: stats.updatedFiles,
      skipped_existing: stats.skippedExisting,
      repaired_links: stats.repairedLinks,
      synced_months: syncedMonths,
      changed: changed ? "true" : "false",
    });

    appendSummary(
      opts.summaryFile,
      [
        `### Upstream Liturgical Sync (${opts.dryRun ? "Dry Run" : "Live"})`,
        `- **Upstream commit**: \`${upstreamSha}\` (${upstreamDate})`,
        `- **Target months**: \`${opts.months.join(", ")}\``,
        `- **Found upstream**: ${stats.foundMonths.length ? `\`${stats.foundMonths.join(", ")}\`` : "None"}`,
        `- **Files**: ${stats.addedFiles} added, ${stats.updatedFiles} updated, ${stats.skippedExisting} kept`,
        `- **Variant links auto-repaired**: ${stats.repairedLinks}`,
        `- **Changed months**: ${syncedMonths ? `\`${syncedMonths}\`` : "None"}`,
      ].join("\n"),
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

const opts = parseArgs(process.argv.slice(2));

if (opts.checkOnly) {
  const ready = checkNextMonthReadiness(opts.warnDays, opts.summaryFile);
  if (!ready) process.exit(2);
} else if (opts.repairDir) {
  repairLocalDirectory(opts.repairDir);
} else {
  syncUpstream(opts);
}
