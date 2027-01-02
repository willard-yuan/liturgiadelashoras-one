import {readFileSync, writeFileSync, readdirSync, existsSync} from 'node:fs';
import {join, dirname, basename} from 'node:path';

// Transform only generated output; original liturgical documents remain untouched.
const output = process.argv[2];
const audioBaseUrl = (process.env.AUDIO_BASE_URL ?? 'https://audio.liturgiadelashoras.one').replace(/\/+$/, '');
function files(dir) { return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]); }
const sources = new Map(files(join(output,'sync')).filter(p=>p.endsWith('.htm')).map(p=>[p,readFileSync(p,'utf8')]).filter(([,s])=>s.includes('class="prayer-heading"')));
const names=['oficio','laudes','tercia','sexta','nona','visperas','completas'];
const descriptions=['Salmos y lecturas','Oración de la mañana','Oración de media mañana','Oración del mediodía','Oración de media tarde','Oración al atardecer','Oración antes del descanso'];
const heading = source => /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(source)[1];
const originalBody = source => source.split(/<\/h1>/i)[1].split(/<\/body\s*>|<\/html\s*>/i)[0];
function hoursFor(folder) {
 const day=sources.get(join(folder,'index.htm'));
 const table=day?.match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0];
 return table ? [...table.matchAll(/<a\s+href="([^"]+)">([\s\S]*?)<\/a>/gi)].map(m=>({href:m[1],title:m[2],description:descriptions[names.indexOf(basename(m[1]).replace('.htm',''))]??'Oración del día'})) : names.filter(n=>sources.has(join(folder,n+'.htm'))).map(n=>({href:n+'.htm',title:heading(sources.get(join(folder,n+'.htm'))).split(' del ')[0],description:descriptions[names.indexOf(n)]}));
}
const esc = text => text.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const plain = html => html.replace(/<[^>]*>/g,'').replace(/&(?:aacute|eacute|iacute|oacute|uacute);/gi,m=>m[1]).replace(/&nbsp;?/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
function shell(source,body,isReader){
 const head=/<head>([\s\S]*?)<\/head>/i.exec(source)[1]
  .replace(/<meta\b[^>]*name="viewport"[^>]*>/i,'<meta name="viewport" content="width=device-width, initial-scale=1">')
  .replace(/<link\b[^>]*rel=stylesheet[^>]*>/i,'<link rel="stylesheet" href="/css/sample-pages.css?v=4">');
 const audioMeta = isReader && audioBaseUrl ? `<meta name="lh-audio-base" content="${esc(audioBaseUrl)}">` : '';
 return `<!doctype html><html lang="es"><head>${head}${audioMeta}${isReader?'<script src="/js/sample-reading.js?v=4"></script>':''}</head>
 <body class="sample-page ${isReader?'sample-reader':'sample-day'}">
 <a class="sample-skip" href="#main">Saltar al contenido</a>
 <header class="sample-site-header"><a class="sample-brand" href="/"><img src="/images/prayer-icon.png" width="36" height="36" alt="">Liturgia de las Horas</a><a href="/">Calendario <span aria-hidden="true">↗</span></a></header>
 ${body}</body></html>`;
}
function formatPrayer(source) {
  const fonts = [], emphasis = [], links = [], blocks = [], toc = [];
  let line = '', paragraph = [], number = 0;
  const flushParagraph = () => { if (paragraph.length) { blocks.push(`<p>${paragraph.join('<br>')}</p>`); paragraph = []; } };
  const flushLine = () => {
    const text = plain(line);
    if (!text) flushParagraph();
    else {
      const main = /^(INVITATORIO|HIMNO(?:\s*:.*)?|SALMODIA|LECTURA BREVE(?:\s.*)?|PRIMERA LECTURA|SEGUNDA LECTURA|RESPONSORIO(?:\s.*)?|CANTICO EVANGELICO|PRECES|ORACION\.?|CONCLUSION|EXAMEN DE CONCIENCIA|TE DEUM|ANTIFONA FINAL(?:.*)?)$/i.test(text);
      const sub = /^(Salmo\s+\d|Cantico:)/i.test(text);
      if (main || sub) {
        flushParagraph();
        const id = `seccion-${++number}`;
        const level = main || !toc.length ? 2 : 3;
        blocks.push(`<h${level} id="${id}" tabindex="-1">${line.trim()}</h${level}>`);
        toc.push({ id, text: line.replace(/<[^>]*>/g, '').trim(), level });
      } else paragraph.push(line.trim());
    }
    line = '';
  };
  for (const token of source.match(/<[^>]*>|[^<]+/g) ?? []) {
    if (token.startsWith('<')) {
      const tag = /^<\s*(\/?)\s*([\w]+)/.exec(token);
      if (!tag) continue;
      const closing = !!tag[1], name = tag[2].toLowerCase();
      if (name === 'br') flushLine();
      else if (name === 'hr') { flushLine(); flushParagraph(); /* Separate groups without retaining full-width legacy rules. */ }
      else if (name === 'font') {
        if (closing) fonts.pop();
        else fonts.push(/color\s*=\s*["']?([^\s"'>]+)/i.exec(token)?.[1]?.toLowerCase() ?? fonts.at(-1));
      } else if (['i', 'strong', 'b'].includes(name)) {
        if (closing) { const i = emphasis.lastIndexOf(name); if (i >= 0) emphasis.splice(i, 1); }
        else emphasis.push(name);
      } else if (name === 'a') {
        if (closing) links.pop();
        else links.push(/href\s*=\s*["']([^"']+)["']/i.exec(token)?.[1]);
      } else if (['td', 'tr', 'table', 'center', 'p', 'li', 'ul'].includes(name) && closing) { flushLine(); flushParagraph(); }
    } else {
      if (!token.trim()) { if (line) line += ' '; continue; }
      let fragment = token.replace(/\s+/g, ' ');
      if (emphasis.includes('i')) fragment = `<em>${fragment}</em>`;
      if (emphasis.includes('strong') || emphasis.includes('b')) fragment = `<strong>${fragment}</strong>`;
      if (fonts.at(-1) && !['#000000', 'black'].includes(fonts.at(-1))) fragment = `<span class="${['#ff0000','red','#a00000'].includes(fonts.at(-1))?'rubric':'liturgical-note'}">${fragment}</span>`;
      if (links.at(-1)) fragment = `<a href="${esc(links.at(-1))}">${fragment}</a>`;
      line += fragment;
    }
  }
  flushLine(); flushParagraph();
  return { html: blocks.join('\n'), toc };
}
const dates = [...readFileSync(join(output,'index.htm'),'utf8').matchAll(/href="(\/sync\/[^"]+)" data-date="([\d-]+)"/g)]
  .map(([,url,key])=>({url,key})).sort((a,b)=>a.key.localeCompare(b.key));
function nearby(path) {
 const file=basename(path);
 const i=dates.findIndex(d=>join(output,d.url,file)===path);
 if(i<0) return '';
 const links=[dates[i-1],dates[i+1]].map((d,n)=>{
   if(!d || !sources.has(join(output,d.url,file))) return '';
   const date=new Date(d.key+'T12:00:00Z').toLocaleDateString('es',{day:'numeric',month:'long',timeZone:'UTC'});
   return `<a class="sample-back" href="${d.url}${file==='index.htm'?'':file}">${n?'':'← '}${date}${n?' →':''}</a>`;
 });
 return `<nav class="nearby" aria-label="Otras fechas">${links[0]}<a class="sample-back" href="/semana-liturgica/">Semana litúrgica</a>${links[1]}</nav>`;
}
let days=0,readers=0;
for (const [path,source] of sources) {
 const folder=dirname(path), hours=hoursFor(folder), isReader=basename(path)!=='index.htm';
 const title=heading(source), split=title.indexOf(' del ');
 const displayTitle=split<0?title:`${title.slice(0,split)} <span>${title.slice(split+1)}</span>`;
 const original=originalBody(source);
 let body;
 if (!isReader) {
  const table=/<table\b[^>]*>[\s\S]*?<\/table>/i.exec(original);
  if(!table) {
   const context=formatPrayer(original).html;
   body=`<main id="main" class="sample-main">
   <nav class="sample-breadcrumb" aria-label="Ruta de navegación"><a href="/">Calendario</a><span aria-hidden="true">/</span><span>${title.split(' del ')[1]??title}</span></nav>
   <header class="sample-heading"><p class="sample-kicker">ORACIÓN COTIDIANA</p><h1>${displayTitle}</h1></header>
   <section class="sample-day-context" data-original aria-label="Celebración del día">${context}</section></main>`;
  } else {
   const context=formatPrayer(original.slice(0,table.index)).html;
   const suffix=formatPrayer(original.slice(table.index+table[0].length)).html;
   body=`<main id="main" class="sample-main">
   <nav class="sample-breadcrumb" aria-label="Ruta de navegación"><a href="/">Calendario</a><span aria-hidden="true">/</span><span>${title.split(' del ')[1]??title}</span></nav>
   <header class="sample-heading"><p class="sample-kicker">ORACIÓN COTIDIANA</p><h1>${displayTitle}</h1></header>
   <section class="sample-day-context" data-original aria-label="Celebración del día">${context}</section>
   <section class="sample-hours-section" aria-labelledby="hours-title"><h2 id="hours-title">Horas de oración</h2><p class="sample-muted">Elige una hora para leer o escuchar en voz alta.</p>
   <nav aria-label="Horas de oración"><ul class="sample-hours">${hours.map(h=>`<li><a href="${esc(h.href)}"><span><strong data-original>${h.title}</strong><small>${h.description}</small></span><span class="sample-arrow" aria-hidden="true">→</span></a></li>`).join('')}</ul></nav></section>
   <div data-original>${suffix}</div></main>`;
  }
  days++;
 } else {
 const {html,toc}=formatPrayer(original);
 const indexLinks=toc.filter(item=>item.level===2).map(item=>`<li><a href="#${item.id}">${item.text.toLocaleLowerCase('es').replace(/^./,c=>c.toLocaleUpperCase('es'))}</a></li>`).join('');
 const back=sources.has(join(folder,'index.htm'))?'./':'../';
 body=`<main id="main" class="sample-main">
 <a class="sample-back" href="${back}">← Oraciones del día</a>
 <header class="sample-heading"><p class="sample-kicker">LITURGIA DE LAS HORAS</p><h1>${displayTitle}</h1></header>
 <div class="sample-toolbar"><div class="sample-toolbar-row"><div class="sample-toolbar-primary"><button id="index-toggle" type="button" aria-controls="prayer-index" aria-expanded="true" hidden>Índice de la oración <span aria-hidden="true">⌄</span></button><button id="audio-toggle" type="button" class="audio-toggle" aria-controls="audio-bar" aria-pressed="false" hidden><span class="audio-icon" aria-hidden="true">▶</span> <span class="audio-label">Escuchar</span></button></div><div class="sample-toolbar-tools"><div class="sample-size" hidden><span>Tamaño <output id="size-status" aria-live="polite">100%</output></span><button type="button" id="size-down" aria-label="Reducir tamaño del texto">A−</button><button type="button" id="size-up" aria-label="Aumentar tamaño del texto">A+</button></div><button type="button" class="theme-toggle" data-theme-toggle hidden></button></div></div><div id="audio-hint" class="audio-hint" role="note" hidden><span><strong>Nuevo:</strong> escucha esta oración en voz alta con seguimiento de párrafos.</span><div class="audio-hint-actions"><button type="button" id="audio-hint-play">▶ Escuchar</button><button type="button" id="audio-hint-close" aria-label="Ocultar aviso" title="Ocultar aviso">✕</button></div></div><div id="audio-bar" class="audio-bar" role="region" aria-label="Lectura en voz alta" hidden><div class="audio-controls"><button type="button" id="audio-prev" aria-label="Párrafo anterior" title="Párrafo anterior">⏮</button><button type="button" id="audio-next" aria-label="Párrafo siguiente" title="Párrafo siguiente">⏭</button></div><p id="audio-status" class="audio-status" aria-live="polite"></p><div class="audio-actions"><button type="button" id="audio-voice" class="audio-voice" aria-label="Cambiar voz" title="Cambiar voz" hidden>Voz: Alex</button><button type="button" id="audio-rate" aria-label="Cambiar velocidad de lectura" title="Cambiar velocidad">0.9×</button><button type="button" id="audio-stop" aria-label="Detener lectura" title="Detener">✕</button></div></div><nav id="prayer-index" aria-label="Índice de la oración"><ol>${indexLinks}</ol></nav></div>
 <article id="cuerpo" class="sample-prayer">${html}</article>
 <nav class="sample-other-hours" aria-labelledby="other-hours-title"><h2 id="other-hours-title">Otras horas del día</h2><ul>${hours.map(h=>`<li><a href="${esc(h.href)}"${h.href===basename(path)?' aria-current="page"':''}>${h.title}</a></li>`).join('')}</ul><a class="sample-back" href="${back}">← Volver a las oraciones del día</a></nav>
 </main>`;
 readers++;
 }
 writeFileSync(path,shell(source,body.replace('</main>',nearby(path)+'</main>'),isReader));
}
console.log(`Built ${days} date pages and ${readers} prayer pages.`);
