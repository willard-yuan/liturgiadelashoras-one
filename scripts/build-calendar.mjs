import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hourPages, writePrayerMetadata } from "./prayer-metadata.mjs";

const output = process.argv[2];
const origin = "https://liturgiadelashoras.one";
const monthFolders = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const weekdays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const dateFormat = new Intl.DateTimeFormat("es", { dateStyle: "long", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("es", { month: "long", year: "numeric", timeZone: "UTC" });

const sync = join(output, "sync");
const months = [];
const sitemapPaths = ["/", "/about/", "/contact/", "/privacy/", "/terms-conditions/", "/disclaimer/", "/sitemap/"];

for (const year of directories(sync).filter((name) => /^\d{4}$/.test(name)).reverse()) {
  const yearPath = join(sync, year);
  const availableMonths = directories(yearPath);

  for (let month = monthFolders.length - 1; month >= 0; month -= 1) {
    const folder = monthFolders[month];
    if (!availableMonths.includes(folder)) continue;

    const monthPath = join(yearPath, folder);
    const monthNumber = String(month + 1).padStart(2, "0");
    const datePrefix = `${year}-${monthNumber}`;
    const firstDay = new Date(`${datePrefix}-01T00:00:00Z`);
    const days = new Map();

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
      writePrayerMetadata(directory, dayPath, formattedDate, entries, availableHours);

      const path = `/sync/${dayPath}/`;
      days.set(dayNumber, `<a href="${path}" data-date="${isoDate}" aria-label="${formattedDate}">${dayNumber}</a>`);
      sitemapPaths.push(path, ...availableHours.map((file) => path + file));
    }

    if (days.size) months.push(calendarTable(firstDay, days));
  }
}

const calendar = months.join("\n") || "<p>No hay fechas disponibles.</p>";
for (const page of ["index.htm", "sync/index.htm"]) {
  const file = join(output, page);
  const html = readFileSync(file, "utf8");
  writeFileSync(file, html.replace("<!-- AVAILABLE_DATES -->", calendar));
}

writeFileSync(join(output, "sitemap.xml"), [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapPaths.map((path) => `  <url><loc>${origin}${path}</loc></url>`),
  "</urlset>",
  "",
].join("\n"));

function directories(path) {
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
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
    rows.push(`        <tr>${cells.join("")}</tr>`);
  }

  return [
    '    <table class="calendar">',
    `      <caption>${monthFormat.format(firstDay)}</caption>`,
    `      <thead><tr>${weekdays.map((day) => `<th scope="col" abbr="${day}">${day.slice(0, 2)}</th>`).join("")}</tr></thead>`,
    "      <tbody>",
    ...rows,
    "      </tbody>",
    "    </table>",
  ].join("\n");
}
