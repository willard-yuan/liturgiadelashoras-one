import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const output = process.argv[2];
const origin = 'https://liturgiadelashoras.one';
const links = [
  ['/about/', 'Sobre este sitio'], ['/contact/', 'Contacto'],
  ['/privacy/', 'Política de privacidad'], ['/terms-conditions/', 'Términos y condiciones'],
  ['/disclaimer/', 'Aviso de responsabilidad'], ['/sitemap/', 'Mapa del sitio'],
];
const ascii = value => value.replace(/[^\x00-\x7f]/g, char => `&#${char.codePointAt(0)};`);
const year = new Intl.DateTimeFormat('en', {year: 'numeric', timeZone: 'Asia/Shanghai'}).format(new Date());

// A human-readable index complements the existing machine-readable sitemap.
const xml = readFileSync(join(output, 'sitemap.xml'), 'utf8');
const dates = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(match => new URL(match[1]).pathname)
  .filter(path => /^\/sync\/\d{4}\/\w+\/\d{2}\/$/.test(path));
const guides = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname)
  .filter(path=>path!=='/' && !path.startsWith('/sync/') && !links.some(([url])=>url===path))
  .map(path=>`<li><a href="${path}">${readFileSync(join(output,path,'index.htm'),'utf8').match(/<h1>(.*?)<\/h1>/)[1]}</a></li>`);
const monthNames = {
  ene: 'Enero', feb: 'Febrero', mar: 'Marzo', abr: 'Abril',
  may: 'Mayo', jun: 'Junio', jul: 'Julio', ago: 'Agosto',
  sep: 'Septiembre', oct: 'Octubre', nov: 'Noviembre', dic: 'Diciembre',
};
const groupedDates = new Map();
for (const path of dates) {
  const match = /^\/sync\/(\d{4})\/(\w+)\/\d{2}\/$/.exec(path);
  const groupKey = match ? `${monthNames[match[2]] ?? match[2]} de ${match[1]}` : 'Fechas';
  const day = readFileSync(join(output, path.slice(1), 'index.htm'), 'utf8');
  const title = /<title>([\s\S]*?)<\/title>/i.exec(day)?.[1] ?? path;
  if (!groupedDates.has(groupKey)) groupedDates.set(groupKey, []);
  groupedDates.get(groupKey).push(`<li><a href="${path}">${title.replace(/^Liturgia de las Horas del /, '')}</a></li>`);
}
const dateSections = [...groupedDates.entries()]
  .map(([label, items]) => `<h3>${label}</h3><ul class="sitemap-dates">${items.join('')}</ul>`)
  .join('');
const template = readFileSync(join(output, 'about/index.htm'), 'utf8');
const sitemap = template
  .replaceAll('Sobre este sitio', 'Mapa del sitio')
  .replaceAll(`${origin}/about/`, `${origin}/sitemap/`)
  .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, '$1Encuentra el calendario, las fechas de oración y las páginas de información de Liturgia de las Horas.')
  .replace(/<p class="info-updated">[\s\S]*?<\/main>/, `<p class="info-lead">Encuentra las páginas de información y las fechas de oración disponibles.</p>
    <h2>Información del sitio</h2><ul><li><a href="/">Calendario de oración e introducción</a></li>${links.filter(([path]) => path !== '/sitemap/').map(([path, title]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>
    <h2>Oraciones y guías</h2><ul>${guides.join('')}</ul>
    <h2>Fechas disponibles</h2><p>Cada fecha enlaza con sus horas de oración. Solo se incluyen fechas con contenido publicado.</p>${dateSections}
    <h2>Mapa XML</h2><p><a href="/sitemap.xml">Consultar el sitemap XML</a> para buscadores.</p></main>`);
mkdirSync(join(output, 'sitemap'), {recursive: true});
for (const file of ['index.htm', 'index.html']) writeFileSync(join(output, 'sitemap', file), sitemap);

// Static homepage badge: third-party widget scripts must not rewrite its layout.
const homeBadge = `<div class="footer-badge">
    <a href="https://code.market?code.market=verified" title="ai tools code.market"><img src="https://code.market/assets/manage-product/featured-logo-bright.svg" alt="ai tools code.market" width="140" height="39" loading="lazy" decoding="async" /></a>
  </div>`;

function footer(current) {
  return ascii(`<footer class="site-info-footer" aria-label="Información de Liturgia de las Horas">
    <nav aria-label="Información y políticas"><ul>${links.map(([path, title]) => `<li><a href="${path}"${current === path ? ' aria-current="page"' : ''}>${title}</a></li>`).join('')}</ul></nav>
    <p class="footer-credit">© ${year} liturgiadelashoras.one <span aria-hidden="true">·</span> Textos litúrgicos: derechos de sus respectivos titulares.</p>
    ${current === '/' ? `<div class="footer-badges">${homeBadge}<div class="footer-badge"><a href="https://twelve.tools" target="_blank" rel="noopener noreferrer"><img src="https://twelve.tools/badge0-white.svg" alt="Featured on Twelve Tools" width="140" height="39" loading="lazy" decoding="async"></a></div><div class="footer-badge"><a href="https://peerpush.com/p/liturgia-de-las-horas" target="_blank" rel="noopener"><img src="https://peerpush.com/p/liturgia-de-las-horas/badge.png" alt="Liturgia de las Horas on PeerPush" width="140" height="39" loading="lazy" decoding="async"></a></div></div>` : ''}
  </footer>`);
}

// Legacy prayer documents leave formatting tags open and append hour links
// after </html>. Close that formatting after the existing content so the footer
// is a body-level landmark; never rewrite or re-encode the prayer itself.
function closeLegacyFormatting(body) {
  const stack = [];
  const paired = new Set(['div','font','center','p','i','b','strong','a','table','tr','td','th']);
  for (const match of body.matchAll(/<\s*(\/?)\s*([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const name = match[2].toLowerCase();
    if (!paired.has(name)) continue;
    if (!match[1]) stack.push(name);
    else {
      const index = stack.lastIndexOf(name);
      if (index >= 0) stack.splice(index, 1);
    }
  }
  return stack.reverse().map(name => `</${name}>`).join('');
}

const themeBoot = '<meta name="color-scheme" content="light dark"><script>(function(){try{var t=localStorage.getItem("lh-theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t;}catch(e){}})();</script>';

let count = 0;
function visit(directory) {
  for (const entry of readdirSync(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) { visit(path); continue; }
    if (!/\.html?$/.test(entry.name)) continue;
    let html = readFileSync(path, 'latin1');
    const route = '/' + relative(output, path).replace(/index\.html?$/, '');
    if (!/<body\b/i.test(html)) continue;
    html = html.replace(/<footer\b[^>]*class="(?:site-footer|site-info-footer)"[^>]*>[\s\S]*?<\/footer>/gi, '');
    if (!html.includes('name="color-scheme"')) html = html.replace(/<head\b[^>]*>/i, `$&\n${themeBoot}`);
    if (!html.includes('/css/site-info.css')) html = html.replace(/<\/head>/i, '<link rel="stylesheet" href="/css/site-info.css">\n</head>');
    if (!html.includes('/js/theme.js')) html = html.replace(/<\/head>/i, '<script src="/js/theme.js" defer></script>\n</head>');
    const start = /<body\b[^>]*>/i.exec(html);
    const head = html.slice(0, start.index + start[0].length);
    const body = html.slice(head.length).replace(/<\/(?:body|html)\s*>/gi, '').trimEnd();
    const closing = /\/sync\/\d{4}\//.test(route) ? closeLegacyFormatting(body) : '';
    writeFileSync(path, `${head}${body}${closing}\n${footer(route)}\n</body>\n</html>\n`, 'latin1');
    count++;
  }
}
visit(output);
console.log(`Added shared information footer to ${count} HTML files.`);
