import {dailyPanel, publishGuides} from './daily.mjs';
const published = {};
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hourPages, writePrayerMetadata } from "./prayer-metadata.mjs";

const output = process.argv[2];
const origin = "https://liturgiadelashoras.one";
const monthFolders = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const weekdays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const dateFormat = new Intl.DateTimeFormat("es", { dateStyle: "long", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("es", { month: "long", year: "numeric", timeZone: "UTC" });
const buildLastmod = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

const sync = join(output, "sync");
const months = [];
const infoPaths = ["/about/", "/contact/", "/privacy/", "/terms-conditions/", "/disclaimer/", "/sitemap/"];
const monthSitemapGroups = [];

for (const year of directories(sync).filter((name) => /^\d{4}$/.test(name))) {
  const yearPath = join(sync, year);
  const availableMonths = directories(yearPath);

  for (let month = 0; month < monthFolders.length; month += 1) {
    const folder = monthFolders[month];
    if (!availableMonths.includes(folder)) continue;

    const monthPath = join(yearPath, folder);
    const monthNumber = String(month + 1).padStart(2, "0");
    const datePrefix = `${year}-${monthNumber}`;
    const firstDay = new Date(`${datePrefix}-01T00:00:00Z`);
    const days = new Map();
    const monthUrls = [];

    for (const day of directories(monthPath).filter((name) => /^(0[1-9]|[12]\d|3[01])$/.test(name))) {
      const isoDate = `${datePrefix}-${day}`;
      const date = new Date(`${isoDate}T00:00:00Z`);
      const dayNumber = Number(day);
      if (date.getUTCDate() !== dayNumber) continue;

      const directory = join(monthPath, day);
      const entries = readdirSync(directory, { withFileTypes: true });
      const files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
      const availableHours = hourPages.filter((file) => files.includes(file));
      if (!files.includes("index.htm") || !availableHours.length) continue;

      const dayPath = `${year}/${folder}/${day}`;
      const formattedDate = dateFormat.format(date);
      const dayLastmod = fileIsoDate(join(directory, "index.htm"));
      writePrayerMetadata(directory, dayPath, formattedDate, entries, availableHours);

      const path = `/sync/${dayPath}/`;
      const source = readFileSync(join(directory,'index.htm'),'utf8');
      const text = source.split(/<center>/i)[1]?.split(/<\/center>/i)[0].replace(/<[^>]+>/g,' ') ?? '';
      const season = /TIEMPO (?:DE |DEL )?(?:ADVIENTO|NAVIDAD|ORDINARIO|PASCUA|CUARESMA|PASCUAL)/i.exec(text)?.[0];
      const week = /SEMANA\s+([IVX]+)\b/i.exec(text)?.[1];
      const psalter = /Salterio\s+([IV]+)\b/i.exec(text)?.[1];
      const feast = source.match(/<title>[^<]*? – ([^<]+)<\/title>/)?.[1];
      const context = [season && season[0]+season.slice(1).toLowerCase(),week && 'Semana '+week,psalter && 'Salterio '+psalter,feast].filter(Boolean).join(' · ');
      published[isoDate] = {path,date:formattedDate,context,hours:availableHours.map(f=>f.slice(0,-4))};
      days.set(dayNumber, `<a href="${path}" data-date="${isoDate}" aria-label="${formattedDate}">${dayNumber}</a>`);
      monthUrls.push({ path, lastmod: dayLastmod });
      for (const file of availableHours) {
        monthUrls.push({ path: path + file, lastmod: dayLastmod });
      }
    }

    if (days.size) {
      months.push({
        key: datePrefix,
        label: monthFormat.format(firstDay),
        table: calendarTable(firstDay, days),
      });
      monthSitemapGroups.push({ key: datePrefix, urls: monthUrls });
    }
  }
}

const calendar = renderCalendarSwitcher(months);
for (const page of ["index.htm", "sync/index.htm"]) {
  const file = join(output, page);
  const html = readFileSync(file, "utf8");
  writeFileSync(file, html.replace("<!-- AVAILABLE_DATES -->", calendar).replace("<!-- DAILY -->",dailyPanel(published)));
}

const guidePaths = [];
publishGuides(output, published, guidePaths);

const sitemapEntries = [
  { path: "/", lastmod: buildLastmod },
  ...guidePaths.map((path) => ({ path, lastmod: buildLastmod })),
  ...monthSitemapGroups
    .slice()
    .reverse()
    .flatMap((group) => group.urls),
  ...infoPaths.map((path) => ({ path, lastmod: infoLastmod(path) })),
];

writeFileSync(join(output, "sitemap.xml"), [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapEntries.map(({ path, lastmod }) => `  <url><loc>${origin}${path}</loc><lastmod>${lastmod}</lastmod></url>`),
  "</urlset>",
  "",
].join("\n"));

function fileIsoDate(filePath) {
  try {
    return statSync(filePath).mtime.toISOString().slice(0, 10);
  } catch {
    return buildLastmod;
  }
}

function infoLastmod(route) {
  if (route === "/sitemap/") return buildLastmod;
  return fileIsoDate(join(output, route.slice(1), "index.htm"));
}

function directories(path) {
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function currentMadridMonthKey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}`;
}

function renderCalendarSwitcher(monthEntries) {
  if (!monthEntries.length) return "<p>No hay fechas disponibles.</p>";

  const currentMonth = currentMadridMonthKey();
  const matchedIndex = monthEntries.findIndex((entry) => entry.key === currentMonth);
  const activeIndex = matchedIndex >= 0 ? matchedIndex : monthEntries.length - 1;
  const active = monthEntries[activeIndex];
  const prev = monthEntries[activeIndex - 1];
  const next = monthEntries[activeIndex + 1];

  const panels = monthEntries
    .map(
      (entry, index) =>
        `      <div class="calendar-panel" data-month="${entry.key}" data-label="${entry.label}"${index === activeIndex ? "" : " hidden"}>\n${entry.table}\n      </div>`,
    )
    .join("\n");

  return [
    '    <div class="calendar-switcher" data-calendar-switcher>',
    '      <div class="calendar-nav" role="group" aria-label="Cambiar de mes">',
    `        <button type="button" class="calendar-arrow" data-calendar-prev aria-label="${prev ? `Mes anterior: ${prev.label}` : "No hay mes anterior"}" title="${prev ? `Mes anterior: ${prev.label}` : "No hay mes anterior"}"${prev ? "" : " disabled"}><span aria-hidden="true">←</span></button>`,
    `        <p class="calendar-month-label" data-calendar-label aria-live="polite">${active.label}</p>`,
    `        <button type="button" class="calendar-arrow" data-calendar-next aria-label="${next ? `Mes siguiente: ${next.label}` : "No hay mes siguiente"}" title="${next ? `Mes siguiente: ${next.label}` : "No hay mes siguiente"}"${next ? "" : " disabled"}><span aria-hidden="true">→</span></button>`,
    "      </div>",
    panels,
    '      <div class="calendar-footer" data-calendar-footer hidden>',
    '        <button type="button" class="calendar-today" data-calendar-today>Volver a hoy</button>',
    "      </div>",
    "      <noscript><style>.calendar-panel[hidden]{display:block!important}.calendar-nav,.calendar-footer{display:none!important}.calendar-panel .sr-only{position:static;width:auto;height:auto;margin:0 0 .5rem;clip:auto;overflow:visible;white-space:normal}</style></noscript>",
    "    </div>",
  ].join("\n");
}

function calendarTable(firstDay, days) {
  const weekdayOffset = firstDay.getUTCDay();
  const lastWeek = Math.ceil((weekdayOffset + Math.max(...days.keys())) / 7);
  const rows = [];

  for (let week = 0; week < lastWeek; week += 1) {
    const cells = weekdays.map((_, weekday) => {
      const day = week * 7 + weekday - weekdayOffset + 1;
      return `<td>${days.get(day) ?? ""}</td>`;
    });
    rows.push(`            <tr>${cells.join("")}</tr>`);
  }

  return [
    '        <table class="calendar">',
    `          <caption class="sr-only">${monthFormat.format(firstDay)}</caption>`,
    `          <thead><tr>${weekdays.map((day) => `<th scope="col" abbr="${day}">${day.slice(0, 2)}</th>`).join("")}</tr></thead>`,
    "          <tbody>",
    ...rows,
    "          </tbody>",
    "        </table>",
  ].join("\n");
}
