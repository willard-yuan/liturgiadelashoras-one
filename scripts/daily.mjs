import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const guides = [
 ['laudes-de-hoy','Laudes de hoy','laudes','Oración de la mañana',
 'Al despertar, piensa en una persona a la que encontrarás hoy. Tenla presente cuando llegues a las preces. Sigue el himno y la salmodia sin prisa, dejando un breve silencio al final de cada salmo.',
 '¿Cómo empezar si es mi primera oración del día?', 'Busca la indicación del Invitatorio al principio del texto. Si ya lo has rezado al comenzar el Oficio de Lectura, sigue la alternativa indicada. Después de la lectura breve encontrarás el cántico de Zacarías, el Benedictus.'],
 ['visperas-de-hoy','Vísperas de hoy','visperas','Oración de la tarde',
 'Al terminar la jornada, recuerda un gesto que hayas recibido y otro que te haya costado ofrecer. Lleva ambos al momento de acción de gracias. Tras la lectura y el responsorio, reza el Magníficat con su antífona.',
 '¿Por qué aparecen I o II Vísperas?', 'La celebración del domingo y de muchas solemnidades comienza la tarde anterior con las primeras Vísperas. Las segundas se rezan en la tarde del propio día. Elige la fecha civil de esta tarde y sigue el título del texto.'],
 ['completas-de-hoy','Completas de hoy','completas','Oración antes de dormir',
 'Antes de descansar, apaga las distracciones. En el examen de conciencia repasa el día con tres preguntas. ¿Qué agradezco? ¿Por qué necesito pedir perdón? ¿Qué puedo confiar a Dios esta noche?',
 '¿Cómo terminar la jornada?', 'Después de la salmodia y la lectura breve, deja que el cántico de Simeón marque el paso al descanso. Sigue la oración conclusiva y la antífona mariana que figuran en el texto del día.'],
 ['oficio-de-lectura-de-hoy','Oficio de Lectura de hoy','oficio','Salmos y lecturas',
 'Reserva un rato tranquilo para leer sin interrupciones. Tras la salmodia, identifica la referencia bíblica de la primera lectura. Haz una pausa antes del responsorio y vuelve a una frase que quieras recordar.',
 '¿Cómo se relacionan las dos lecturas?', 'La segunda suele ofrecer una reflexión de la tradición de la Iglesia o un texto relacionado con la celebración. Al terminar, pregúntate qué luz aporta a la primera lectura. Puedes rezar este oficio en distintos momentos del día.'],
 ['semana-liturgica','¿En qué semana de la Liturgia de las Horas estamos hoy?','','Tiempo litúrgico y Salterio',
 'Consulta la fecha y las indicaciones del calendario publicado. El tiempo litúrgico sitúa la celebración en el año. El Salterio organiza los salmos en un ciclo de cuatro semanas, indicado con los números I, II, III y IV.',
 '¿Cómo sé qué salmos corresponden?', 'Busca la indicación «Salterio» junto a la fecha. La semana comienza el domingo, pero una solemnidad puede tener textos propios. Si no aparece un número, abre la celebración y sigue sus indicaciones sin deducirlo del número de semana del año.'],
 ['calendario-liturgico','Calendario litúrgico','','Fechas y celebraciones disponibles',
 'Elige un día para consultar su celebración y las horas publicadas. Cada fecha conserva su propio enlace para que puedas preparar una oración en grupo y compartirla con antelación.',
 '¿Por qué cambia la celebración al atardecer?', 'Las primeras Vísperas pueden corresponder al domingo o a la solemnidad siguiente. Consulta el encabezado de la hora antes de elegir los textos.'],
 ['como-rezar-la-liturgia-de-las-horas','Cómo rezar la Liturgia de las Horas','','Guía para empezar',
 'Comienza por una hora que puedas repetir durante la semana. Por la mañana elige Laudes, al caer la tarde Vísperas y antes de dormir Completas. Abre la fecha y lee primero las indicaciones en rojo para distinguirlas del texto que vas a recitar.',
 '¿Cómo seguir un salmo y su antífona?', 'Lee la antífona antes del salmo y repítela donde se indica. En grupo podéis alternar las estrofas entre dos coros. En los responsorios, V. señala el versículo y R. la respuesta. Si rezas a solas, lee ambas partes. Tras la lectura, guarda unos instantes de silencio y continúa con la oración indicada.'],
 ['liturgia-de-las-horas-en-audio','Liturgia de las Horas en audio','','Audio natural en español',
 'Escucha hoy Laudes, Vísperas y Completas en español con voces naturales (Alex y Dora), seguimiento sincronizado de párrafos y reproducción con pantalla bloqueada, sin crear cuenta ni instalar aplicaciones.',
 '¿Qué horas tienen audio natural en español?', 'Laudes, Vísperas y Completas cuentan con audio natural en dos voces (Alex y Dora) listo para reproducir con la pantalla bloqueada. El resto de horas también dispone de lectura en voz alta integrada en el navegador.']
];

export function dailyPanel(days, hour='', current='') {
 const mode = current === 'liturgia-de-las-horas-en-audio' ? ' data-mode="audio"' : '';
 return `<section class="daily" aria-label="Oración por fecha" data-hour="${hour}"${mode}>
 <div class="daily-result" aria-live="polite">Elige una fecha para consultar los textos disponibles.</div>
 <nav aria-label="Oraciones y guías">${guides.filter(g=>g[0]!==current).map(([slug,title])=>`<a href="/${slug}/">${slug==='semana-liturgica'?'Semana litúrgica':slug.startsWith('como-')?'Cómo rezar':slug==='liturgia-de-las-horas-en-audio'?'Audio de hoy':title}</a>`).join('')}</nav>
 </section><script type="application/json" id="published-days">${JSON.stringify(days).replaceAll('<','\\u003c')}</script>`;
}

const shortDate = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function buildPsalterWeeksTable(days) {
 const sorted = Object.entries(days).sort(([a], [b]) => a.localeCompare(b));
 const weeks = new Map();
 for (const [iso, d] of sorted) {
  const dt = new Date(iso + 'T12:00:00Z');
  const sunday = new Date(dt);
  sunday.setUTCDate(dt.getUTCDate() - dt.getUTCDay());
  const weekKey = sunday.toISOString().slice(0, 10);
  if (!weeks.has(weekKey)) weeks.set(weekKey, []);
  weeks.get(weekKey).push({ iso, dt, ...d });
 }
 const rows = [...weeks.entries()]
  .sort(([a], [b]) => b.localeCompare(a))
  .map(([, items]) => {
   const first = items[0], last = items.at(-1);
   const range = first.iso === last.iso
    ? `${shortDate.format(first.dt)} ${first.iso.slice(0, 4)}`
    : `${shortDate.format(first.dt)} – ${shortDate.format(last.dt)} ${last.iso.slice(0, 4)}`;
   const pickMost = re => {
    const counts = new Map();
    for (const item of items) {
     const m = item.context?.match(re)?.[0];
     if (m) counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
   };
   const season = pickMost(/Tiempo (?:de |del )?(?:adviento|navidad|ordinario|pascua|cuaresma|pascual)/i) || 'Tiempo litúrgico';
   const weekNum = pickMost(/Semana [IVX]+/i);
   const psalter = pickMost(/Salterio [IV]+/i) || 'Propio / Solemnidades';
   const period = weekNum ? `${season} · ${weekNum}` : season;
   return `<tr><td><a href="${first.path}">${range}</a></td><td>${period}</td><td><strong>${psalter}</strong></td></tr>`;
  });
 if (!rows.length) return '';
 return `<section class="home-guide psalter-schedule" aria-labelledby="tabla-salterio">
  <h2 id="tabla-salterio">Tabla de semanas del Salterio y tiempo litúrgico</h2>
  <p>La semana del Salterio comienza cada domingo (desde las I Vísperas del sábado por la tarde) y sigue un ciclo de cuatro semanas (I, II, III y IV).</p>
  <div class="table-scroll"><table class="psalter-table"><thead><tr><th scope="col">Semana</th><th scope="col">Tiempo litúrgico</th><th scope="col">Salterio</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
 </section>`;
}

const hourExtras = {
 'laudes-de-hoy': {
  titleTag: 'Laudes de hoy – Liturgia de las Horas de la mañana',
  desc: 'Lee o escucha en voz alta los Laudes de hoy en español: invitatorio, himno, salmodia, lectura breve, Benedictus, preces y oración de la mañana.',
  orderTitle: 'Estructura de los Laudes',
  orderIntro: 'Los Laudes santifican el comienzo del día. Este es el orden habitual del texto que encontrarás al abrir la oración de hoy:',
  steps: [
   '<strong>Invocación inicial o Invitatorio:</strong> si es tu primera hora del día, comienza con el Invitatorio y su salmo.',
   '<strong>Himno:</strong> introduce el tono espiritual de la mañana y del tiempo litúrgico.',
   '<strong>Salmodia:</strong> un salmo de la mañana, un cántico del Antiguo Testamento y un salmo de alabanza, cada uno con su antífona.',
   '<strong>Lectura breve y responsorio:</strong> breve pasaje de la Escritura seguido de un momento de silencio y respuesta.',
   '<strong>Cántico evangélico (Benedictus):</strong> el cántico de Zacarías (Lc 1, 68-79) con la antífona propia del día.',
   '<strong>Preces, Padrenuestro y oración conclusiva:</strong> intercesión por la Iglesia y el mundo, cerrando con la bendición.'
  ],
  extraFaqs: [
   { q: '¿A qué hora se rezan los Laudes?', a: 'Se rezan por la mañana, al comenzar la jornada. Puedes rezarlos a solas o en comunidad, y suelen durar entre 10 y 15 minutos.' },
   { q: '¿Qué es el Benedictus en los Laudes?', a: 'Es el cántico evangélico de Zacarías (Lc 1, 68-79), punto culminante de la oración de la mañana, precedido y seguido de su antífona.' }
  ]
 },
 'visperas-de-hoy': {
  titleTag: 'Vísperas de hoy – Liturgia de las Horas de la tarde',
  desc: 'Lee o escucha en voz alta las Vísperas de hoy en español: himno, salmos, cántico del Nuevo Testamento, lectura breve, Magníficat, preces y oración al atardecer.',
  orderTitle: 'Estructura de las Vísperas',
  orderIntro: 'Las Vísperas ofrecen al Señor el trabajo de la jornada y dan gracias al caer la tarde siguiendo este orden:',
  steps: [
   '<strong>Invocación inicial e himno:</strong> «Dios mío, ven en mi auxilio» seguido del himno propio de la tarde.',
   '<strong>Salmodia:</strong> dos salmos y un cántico del Nuevo Testamento, cada uno enmarcado por su antífona.',
   '<strong>Lectura breve y responsorio:</strong> proclamación breve de la Palabra con una pausa de silencio.',
   '<strong>Cántico evangélico (Magníficat):</strong> el cántico de la Virgen María (Lc 1, 46-55) con su antífona propia.',
   '<strong>Preces, Padrenuestro y oración final:</strong> súplicas por la Iglesia, los necesitados y los difuntos.'
  ],
  extraFaqs: [
   { q: '¿A qué hora se rezan las Vísperas?', a: 'Se rezan al atardecer, al concluir la jornada laboral o antes de la cena, como acción de gracias por el día recibido.' },
   { q: '¿Qué es el Magníficat en las Vísperas?', a: 'Es el cántico de María (Lc 1, 46-55), centro evangélico de las Vísperas, que proclama la misericordia de Dios.' }
  ]
 },
 'completas-de-hoy': {
  titleTag: 'Completas de hoy – Oración de la noche (Liturgia de las Horas)',
  desc: 'Lee o escucha en voz alta las Completas de hoy antes de dormir en español: examen de conciencia, himno, salmo, Nunc dimittis y antífona mariana.',
  orderTitle: 'Estructura de las Completas',
  orderIntro: 'Completas es la oración breve y serena con la que la Iglesia concluye el día antes del descanso nocturno:',
  steps: [
   '<strong>Invocación inicial y examen de conciencia:</strong> breve repaso agradecido del día y acto penitencial.',
   '<strong>Himno y salmodia:</strong> himno nocturno seguido de uno o dos salmos de confianza en Dios.',
   '<strong>Lectura breve y responsorio:</strong> «En tus manos, Señor, encomiendo mi espíritu».',
   '<strong>Cántico evangélico (Nunc dimittis):</strong> el cántico de Simeón (Lc 2, 29-32) con su antífona.',
   '<strong>Oración conclusiva y antífona mariana:</strong> bendición final y canto u oración final a la Virgen María.'
  ],
  extraFaqs: [
   { q: '¿Se pueden rezar Completas después de medianoche?', a: 'Sí. Completas es la última oración antes de acostarse, incluso pasada la medianoche, manteniendo el texto del día que termina.' },
   { q: '¿Qué antífona mariana se reza al final de Completas?', a: 'Se recita una antífona final a la Virgen María según el tiempo litúrgico, como la Salve, Bajo tu amparo o Regina Caeli en Pascua.' }
  ]
 },
 'oficio-de-lectura-de-hoy': {
  titleTag: 'Oficio de Lectura de hoy – Liturgia de las Horas',
  desc: 'Lee o escucha en voz alta el Oficio de Lectura de hoy en español: salmos, primera lectura bíblica, segunda lectura patrística, responsorios y oración.',
  orderTitle: 'Estructura del Oficio de Lectura',
  orderIntro: 'El Oficio de Lectura ofrece una meditación más pausada de la Escritura y de la tradición de la Iglesia:',
  steps: [
   '<strong>Invocación inicial o Invitatorio:</strong> abre el oficio con el Invitatorio si es la primera oración del día.',
   '<strong>Himno y salmodia:</strong> himno seguido de tres salmos (o partes de salmo) con sus antífonas y un versículo de transición.',
   '<strong>Primera lectura y responsorio:</strong> lectura bíblica extensa seguida de su responsorio meditativo.',
   '<strong>Segunda lectura y responsorio:</strong> texto de los Padres de la Iglesia, del Magisterio o de la vida del santo del día.',
   '<strong>Te Deum (cuando corresponde) y oración conclusiva:</strong> himno de alabanza en domingos y fiestas, cerrando con la oración del día.'
  ],
  extraFaqs: [
   { q: '¿A qué hora del día se puede rezar el Oficio de Lectura?', a: 'Puede rezarse a cualquier hora del día o incluso durante la vigilia nocturna, eligiendo el momento de mayor silencio.' },
   { q: '¿Cuándo se reza el Te Deum en el Oficio de Lectura?', a: 'Se añade después de la segunda lectura los domingos fuera de Cuaresma, en solemnidades, fiestas y en las octavas de Navidad y Pascua.' }
  ]
 },
 'liturgia-de-las-horas-en-audio': {
  titleTag: 'Liturgia de las Horas en audio de hoy – Laudes, Vísperas y Completas',
  desc: 'Escucha hoy la Liturgia de las Horas en audio en español: Laudes, Vísperas y Completas con voces naturales (Alex y Dora), seguimiento de párrafos y pantalla bloqueada.',
  orderTitle: 'Cómo escuchar la Liturgia de las Horas en audio',
  orderIntro: 'El reproductor integrado está pensado para rezar con serenidad en casa, de camino al trabajo o antes de dormir:',
  steps: [
   '<strong>Elige tu voz preferida (Alex o Dora):</strong> alterna entre voz masculina y femenina directamente en la barra de reproducción; tu elección se guarda automáticamente.',
   '<strong>Seguimiento sincronizado de párrafos:</strong> cada estrofa se resalta mientras suena, y puedes pulsar cualquier párrafo para saltar a ese momento.',
   '<strong>Pantalla bloqueada en móvil:</strong> en Laudes, Vísperas y Completas con audio natural puedes apagar la pantalla y controlar la oración desde la pantalla de bloqueo.',
   '<strong>Ritmo de oración ajustable:</strong> cambia la velocidad entre 0,8×, 0,9×, 1× y 1,15× según tu preferencia.'
  ],
  extraFaqs: [
   { q: '¿Puedo escuchar la oración con la pantalla del móvil bloqueada?', a: 'Sí. Las horas con audio natural (Laudes, Vísperas y Completas) utilizan reproducción de audio compatible con pantalla bloqueada y controles multimedia en iOS y Android.' },
   { q: '¿Necesito registrarme o descargar una aplicación para escuchar?', a: 'No. El audio en español es gratuito y funciona directamente desde el navegador de tu teléfono u ordenador.' }
  ]
 }
};

export function publishGuides(output,days,paths) {
 const home=readFileSync(join(output,'index.htm'),'utf8');
 for(const [slug,title,hour,label,intro,question,answer] of guides){
  const url='/'+slug+'/';
  paths.push(url);
  const list=Object.entries(days)
   .filter(([,d])=>!hour || d.hours.includes(hour))
   .sort(([a],[b])=>b.slice(0,7).localeCompare(a.slice(0,7)) || a.localeCompare(b));
  const entries=list.map(([key,d])=>`<li><a href="${d.path}${hour?hour+'.htm':''}"><time datetime="${key}">${d.date}</time></a>${d.context?' · '+d.context:''}</li>`).join('');
  const isSemana = slug === 'semana-liturgica';
  const extra = hourExtras[slug];
  const name = isSemana
   ? '¿En qué semana de la Liturgia de las Horas estamos hoy? – Salterio I–IV'
   : extra ? extra.titleTag : (title.length>48?title:title+' – '+label);
  const desc = isSemana
   ? 'Consulta al instante en qué semana de la Liturgia de las Horas y del Salterio (I, II, III o IV) estamos hoy, con tabla semanal del tiempo litúrgico.'
   : extra ? extra.desc : title+' · '+label+'. '+intro.split('. ')[0]+'.';
  const fullUrl='https://liturgiadelashoras.one'+url;
  const faqItems = isSemana ? [
   { q: '¿En qué semana del Salterio estamos hoy?', a: 'Puedes ver la semana exacta en el recuadro de hoy al principio de esta página o consultarla en la tabla semanal del Salterio (I, II, III y IV).' },
   { q: '¿Cuándo cambia la semana del Salterio?', a: 'La semana litúrgica y del Salterio cambia cada domingo, comenzando el sábado por la tarde con las Primeras Vísperas.' },
   { q: question, a: answer },
  ] : extra ? [
   { q: question, a: answer },
   ...extra.extraFaqs,
  ] : [];
  const graph = [
   {'@type':'WebPage','@id':fullUrl+'#webpage',url:fullUrl,name,description:desc,inLanguage:'es',isPartOf:{'@id':'https://liturgiadelashoras.one/#website'}},
   {'@type':'BreadcrumbList','@id':fullUrl+'#breadcrumb',itemListElement:[
    {'@type':'ListItem',position:1,name:'Inicio',item:'https://liturgiadelashoras.one/'},
    {'@type':'ListItem',position:2,name:title,item:fullUrl}
   ]}
  ];
  if (faqItems.length) {
   graph.push({
    '@type': 'FAQPage',
    '@id': fullUrl + '#faq',
    mainEntity: faqItems.map(({ q, a }) => ({
     '@type': 'Question',
     name: q,
     acceptedAnswer: { '@type': 'Answer', text: a }
    }))
   });
  }
  const guideJsonLd=JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c');
  const extraSection = isSemana
   ? buildPsalterWeeksTable(days)
   : extra
    ? `<section class="home-guide"><h2>${extra.orderTitle}</h2><p>${extra.orderIntro}</p><ol>${extra.steps.map(s=>`<li>${s}</li>`).join('')}</ol></section>`
    : '';
  const extraFaqHtml = isSemana
   ? `<h2>¿Cuándo cambia la semana del Salterio?</h2><p>La semana litúrgica y del Salterio cambia cada domingo, comenzando el sábado por la tarde con las Primeras Vísperas.</p>`
   : extra
    ? extra.extraFaqs.map(({ q, a }) => `<h2>${q}</h2><p>${a}</p>`).join('')
    : '';
  const html=home.slice(0,home.indexOf('<body>'))
   .replaceAll('https://liturgiadelashoras.one/"',fullUrl+'"')
   .replaceAll(/Liturgia de las Horas de hoy – Laudes, Vísperas y Completas/g,name)
   .replaceAll(/Reza(?: o escucha en voz alta)? la Liturgia de las Horas de hoy[^"]+/g,desc)
   .replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/i,`<script type="application/ld+json">${guideJsonLd}</script>`)
   +`<body><main><p><a href="/">← Liturgia de las Horas</a></p><h1>${title}</h1>
   ${dailyPanel(days,hour,slug)}
   ${extraSection}
   <section class="home-guide"><h2>${label}</h2><p>${intro}</p><h2>${question}</h2><p>${answer}</p>${extraFaqHtml}</section>
   <section class="home-sources"><h2 id="calendario">Fechas disponibles</h2><ul>${entries}</ul></section></main></body></html>`;
  mkdirSync(join(output,slug),{recursive:true});
  writeFileSync(join(output,slug,'index.htm'),html);
 }
}
