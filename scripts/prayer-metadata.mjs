import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const hours = {
  "oficio.htm": ["Oficio de Lectura", "Salmos y lecturas del Oficio Divino."],
  "laudes.htm": ["Laudes", "Oración de la mañana con salmos, cántico y preces."],
  "tercia.htm": ["Tercia", "Oración de media mañana con salmos y una lectura breve."],
  "sexta.htm": ["Sexta", "Oración del mediodía con salmos y una lectura breve."],
  "nona.htm": ["Nona", "Oración de media tarde con salmos y una lectura breve."],
  "visperas.htm": ["Vísperas", "Oración de la tarde con salmos, el Magníficat y las preces."],
  "completas.htm": ["Completas", "Oración antes del descanso nocturno con el cántico de Simeón."],
};

export const hourPages = Object.keys(hours);

// Reviewed against the published calendar. Evening offices can start the next feast.
const celebrations = {
  "2026/dic/08": "Inmaculada Concepción",
  "2026/dic/12": "Nuestra Señora de Guadalupe",
  "2026/dic/24": "Nochebuena",
  "2026/dic/25": "Navidad del Señor",
  "2026/dic/26": "San Esteban",
  "2026/dic/27": "Sagrada Familia",
  "2026/dic/28": "Santos Inocentes",
  "2026/dic/31": "Fin de año",
};
const evenings = {
  "2026/dic/07": "Inmaculada Concepción",
  "2026/dic/24": "Navidad del Señor",
  "2026/dic/26": "Sagrada Familia",
  "2026/dic/31": "Santa María, Madre de Dios",
};
const variantNames = {
  "2026/dic/12/2": "Nuestra Señora de Guadalupe",
  "2026/dic/13/1": "Santa Lucía",
};
const spanishList = new Intl.ListFormat("es");
const utf8 = new TextDecoder("utf-8", { fatal: true });
const latin = new TextDecoder("windows-1252");
const prayerBody = /<div\b[^>]*\bid=["']cuerpo["'][^>]*>/i;
const legacyHourHeading = /^(\s*<font\b[^>]*>\s*)<strong>([\s\S]*?)<\/strong>([ \t]*<br\s*\/?>)?/i;

export function writePrayerMetadata(dayDirectory, dayPath, date, entries, availableHours) {
  writePrayerGroup(dayDirectory, date, availableHours, celebrations[dayPath] ?? "", readHtml(join(dayDirectory, "index.htm")), dayPath);

  for (const entry of entries) {
    if (!entry.isDirectory() || !/^\d+$/.test(entry.name)) continue;

    const directory = join(dayDirectory, entry.name);
    const files = readdirSync(directory, { withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => file.name);
    const variantHours = hourPages.filter((file) => files.includes(file));
    const index = files.includes("index.htm") ? readHtml(join(directory, "index.htm")) : "";
    const variant = variantNames[`${dayPath}/${entry.name}`]
      ?? (/del propio del tiempo/i.test(index) ? "Propio del Tiempo" : `Variante ${entry.name}`);
    writePrayerGroup(directory, date, variantHours, variant, index, dayPath + "/" + entry.name);
  }
}

function writePrayerGroup(directory, date, availableHours, variant, index, dayPath) {
  const suffix = variant ? ` – ${variant}` : "";

  if (index) {
    const heading = `Liturgia de las Horas del ${date}${suffix}`;
    const hourList = spanishList.format(availableHours.map((file) => hours[file][0]));
    const description = `Consulta la ${heading}.${hourList ? ` Textos disponibles en español: ${hourList}.` : ""}`;
    writePage(join(directory, "index.htm"), index, heading, description);
  }

  for (const file of availableHours) {
    const path = join(directory, file);
    const html = readHtml(path);
    const body = prayerBody.exec(html);
    const opening = body && legacyHourHeading.exec(html.slice(body.index + body[0].length));
    const headingLines = opening?.[2].split(/<br\s*\/?>/i) ?? [];
    const order = file === "visperas.htm" && /^\s*(II?)\s/i.exec(headingLines[0] ?? "");
    const [name, summary] = hours[file];
    const hour = order ? `${order[1].toUpperCase()} ${name}` : name;
    const evening = file === "visperas.htm" || file === "completas.htm";
    const feast = evening && evenings[dayPath] ? evenings[dayPath]
      : (order && order[1] === "I" || file === "completas.htm" && dayPath === "2026/dic/12") ? "" : variant;
    const heading = `${hour} del ${date}${feast ? " – " + feast : ""}`;
    const description = `Reza ${heading} en español. ${summary}`;
    writePage(path, html, heading, description, opening, headingLines.slice(1));
  }
}

function writePage(path, html, heading, description, opening, extraHeadingLines = []) {
  const headingHtml = escapeHtml(heading);
  const title = `<title>${headingHtml}</title>`;
  const url = "https://liturgiadelashoras.one/sync/" + path.split("/sync/").at(-1).replace(/index\.htm$/, "");
  const meta = `<link rel="canonical" href="${url}">
  <meta name="description" content="${escapeHtml(description)}">`;
  const h1 = `<h1 class="prayer-heading">${headingHtml}</h1>`;
  const existingH1 = /(<h1\b[^>]*>)[\s\S]*?(<\/h1>)/i;

  if (existingH1.test(html)) {
    html = html.replace(existingH1, (_, start, end) => start + headingHtml + end);
  } else if (opening) {
    const [original, font, , lineBreak = ""] = opening;
    const extra = extraHeadingLines.length ? `<strong>${extraHeadingLines.join("<br>")}</strong>${lineBreak}` : "";
    const body = prayerBody.exec(html);
    const start = body.index + body[0].length;
    html = html.slice(0, start) + `\n    ${h1}${font}${extra}` + html.slice(start + original.length);
  } else {
    const body = prayerBody.test(html) ? prayerBody : /<body\b[^>]*>/i;
    html = html.replace(body, (tag) => `${tag}\n    ${h1}`);
  }

  html = html
    .replace(/<html\b([^>]*)>/i, (tag, attributes) => /\blang\s*=/i.test(attributes) ? tag : `<html lang="es"${attributes}>`)
    .replace(/<meta\b[^>]*\bcharset\s*=[^>]*>/i, '<meta charset="utf-8">')
    .replace(/<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*>\s*/gi, "")
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, "")
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, () => `${title}\n  ${meta}`)
    .replace(/<link\b[^>]*\brel=["'](?:shortcut icon|icon|apple-touch-icon)["'][^>]*>\s*/gi, "")
    .replace(/<\/head>/i, `  <link rel="icon" href="/images/favicon.ico?v=2" type="image/x-icon">
  <link rel="apple-touch-icon" sizes="180x180" href="/images/apple-touch-icon-180x180.png?v=2">
</head>`);

  writeFileSync(path, html);
}

function readHtml(path) {
  const bytes = readFileSync(path);
  try {
    return utf8.decode(bytes);
  } catch {
    return latin.decode(bytes);
  }
}

function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
