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
  "2027/ene/01": "Santa María, Madre de Dios",
  "2027/ene/02": "Santos Basilio Magno y Gregorio Nacianceno",
  "2027/ene/06": "Epifanía del Señor",
  "2027/ene/10": "Bautismo del Señor",
  "2027/ene/21": "Santa Inés",
  "2027/ene/25": "Conversión de San Pablo",
  "2027/ene/26": "Santos Timoteo y Tito",
  "2027/ene/28": "Santo Tomás de Aquino",
};
const evenings = {
  "2026/dic/07": "Inmaculada Concepción",
  "2026/dic/24": "Navidad del Señor",
  "2026/dic/26": "Sagrada Familia",
  "2026/dic/31": "Santa María, Madre de Dios",
  "2027/ene/05": "Epifanía del Señor",
  "2027/ene/09": "Bautismo del Señor",
};
const variantNames = {
  "2026/dic/12/2": "Nuestra Señora de Guadalupe",
  "2026/dic/13/1": "Santa Lucía",
  "2027/ene/17/1": "San Antonio, abad",
  "2027/ene/21/1": "De la Feria",
  "2027/ene/24/1": "Memorias opcionales",
  "2027/ene/24/1/1": "San Francisco de Sales",
  "2027/ene/24/1/2": "Santa María, Reina de la Paz",
  "2027/ene/25/1": "De la Feria",
  "2027/ene/26/1": "De la Feria",
  "2027/ene/28/1": "De la Feria",
  "2027/ene/31/1": "San Juan Bosco",
};
const spanishList = new Intl.ListFormat("es");
const utf8 = new TextDecoder("utf-8", { fatal: true });
const latin = new TextDecoder("windows-1252");
const prayerBody = /<div\b[^>]*\bid=["']cuerpo["'][^>]*>/i;
const legacyHourHeading = /^(\s*<font\b[^>]*>\s*)<strong>([\s\S]*?)<\/strong>([ \t]*<br\s*\/?>)?/i;

export function writePrayerMetadata(dayDirectory, dayPath, date, entries, availableHours) {
  writePrayerGroup(dayDirectory, date, availableHours, celebrations[dayPath] ?? "", readHtml(join(dayDirectory, "index.htm")), dayPath);
  writeVariantDirectories(dayDirectory, dayPath, date, entries);
}

function writeVariantDirectories(parentDirectory, parentPath, date, entries, prefix = "") {
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^\d+$/.test(entry.name)) continue;

    const directory = join(parentDirectory, entry.name);
    const childEntries = readdirSync(directory, { withFileTypes: true });
    const files = childEntries
      .filter((file) => file.isFile())
      .map((file) => file.name);
    const variantHours = hourPages.filter((file) => files.includes(file));
    const index = files.includes("index.htm") ? readHtml(join(directory, "index.htm")) : "";
    const variantPath = `${parentPath}/${entry.name}`;
    const labelSuffix = prefix ? `${prefix}.${entry.name}` : entry.name;
    const variant = variantNames[variantPath]
      ?? (/del propio del tiempo/i.test(index) ? "Propio del Tiempo" : `Variante ${labelSuffix}`);
    writePrayerGroup(directory, date, variantHours, variant, index, variantPath);
    writeVariantDirectories(directory, variantPath, date, childEntries, labelSuffix);
  }
}

function writePrayerGroup(directory, date, availableHours, variant, index, dayPath) {
  const suffix = variant ? ` – ${variant}` : "";

  if (index) {
    const heading = `Liturgia de las Horas del ${date}${suffix}`;
    const hourList = spanishList.format(availableHours.map((file) => hours[file][0]));
    const description = `Consulta la ${heading}.${hourList ? ` Textos disponibles en español: ${hourList}.` : ""}`;
    writePage(join(directory, "index.htm"), index, heading, description, null, [], { date, dayPath });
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
    writePage(path, html, heading, description, opening, headingLines.slice(1), { date, dayPath, hour });
  }
}

function writePage(path, html, heading, description, opening, extraHeadingLines = [], context = {}) {
  const origin = "https://liturgiadelashoras.one";
  const image = `${origin}/images/liturgia-de-las-horas.png?v=2`;
  const headingHtml = escapeHtml(heading);
  const descriptionHtml = escapeHtml(description);
  const title = `<title>${headingHtml}</title>`;
  const url = `${origin}/sync/` + path.split("/sync/").at(-1).replace(/index\.htm$/, "");
  const isPrayer = Boolean(context.hour);
  const dayUrl = context.dayPath ? `${origin}/sync/${context.dayPath}/` : `${origin}/`;
  const breadcrumbs = isPrayer
    ? [
        { "@type": "ListItem", position: 1, name: "Inicio", item: `${origin}/` },
        { "@type": "ListItem", position: 2, name: `Liturgia de las Horas del ${context.date}`, item: dayUrl },
        { "@type": "ListItem", position: 3, name: context.hour, item: url },
      ]
    : [
        { "@type": "ListItem", position: 1, name: "Inicio", item: `${origin}/` },
        { "@type": "ListItem", position: 2, name: "Calendario litúrgico", item: `${origin}/calendario-liturgico/` },
        { "@type": "ListItem", position: 3, name: context.date || heading, item: url },
      ];
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: heading,
        description,
        inLanguage: "es",
        isPartOf: { "@id": `${origin}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: breadcrumbs,
      },
    ],
  }).replaceAll("<", "\\u003c");
  const meta = `<link rel="canonical" href="${url}">
  <meta name="description" content="${descriptionHtml}">
  <meta property="og:type" content="${isPrayer ? "article" : "website"}">
  <meta property="og:locale" content="es_ES">
  <meta property="og:site_name" content="Liturgia de las Horas">
  <meta property="og:title" content="${headingHtml}">
  <meta property="og:description" content="${descriptionHtml}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Liturgia de las Horas. Calendario de oración.">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${headingHtml}">
  <meta name="twitter:description" content="${descriptionHtml}">
  <meta name="twitter:image" content="${image}">
  <script type="application/ld+json">${jsonLd}</script>`;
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
    .replace(/<meta\b[^>]*(?:\bname\s*=\s*["'](?:description|twitter:[^"']+)["']|\bproperty\s*=\s*["']og:[^"']+["'])[^>]*>\s*/gi, "")
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>\s*/gi, "")
    .replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, "")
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
