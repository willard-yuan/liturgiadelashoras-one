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
 '¿Cómo seguir un salmo y su antífona?', 'Lee la antífona antes del salmo y repítela donde se indica. En grupo podéis alternar las estrofas entre dos coros. En los responsorios, V. señala el versículo y R. la respuesta. Si rezas a solas, lee ambas partes. Tras la lectura, guarda unos instantes de silencio y continúa con la oración indicada.']
];

export function dailyPanel(days, hour='', current='') {
 return `<section class="daily" aria-label="Oración por fecha" data-hour="${hour}">
 <div class="daily-result" aria-live="polite">Elige una fecha para consultar los textos disponibles.</div>
 <nav aria-label="Oraciones y guías">${guides.filter(g=>g[0]!==current).map(([slug,title])=>`<a href="/${slug}/">${slug==='semana-liturgica'?'Semana litúrgica':slug.startsWith('como-')?'Cómo rezar':title}</a>`).join('')}</nav>
 </section><script type="application/json" id="published-days">${JSON.stringify(days).replaceAll('<','\\u003c')}</script>`;
}

export function publishGuides(output,days,paths) {
 const home=readFileSync(join(output,'index.htm'),'utf8');
 for(const [slug,title,hour,label,intro,question,answer] of guides){
  const url='/'+slug+'/';
  paths.push(url);
  const list=Object.entries(days).filter(([,d])=>!hour || d.hours.includes(hour)).sort(([a],[b])=>a.localeCompare(b));
  const entries=list.map(([key,d])=>`<li><a href="${d.path}${hour?hour+'.htm':''}"><time datetime="${key}">${d.date}</time></a>${d.context?' · '+d.context:''}</li>`).join('');
  const name=title.length>48?title:title+' – '+label;
  const html=home.slice(0,home.indexOf('<body>'))
   .replaceAll('https://liturgiadelashoras.one/"','https://liturgiadelashoras.one'+url+'"')
   .replaceAll(/Liturgia de las Horas de hoy – Laudes, Vísperas y Completas/g,name)
   .replaceAll(/Reza la Liturgia de las Horas de hoy[^"]+/g,title+' · '+label+'. '+intro.split('. ')[0]+'.')
   +`<body><main><p><a href="/">← Liturgia de las Horas</a></p><h1>${title}</h1>
   ${dailyPanel(days,hour,slug)}
   <section class="home-guide"><h2>${label}</h2><p>${intro}</p><h2>${question}</h2><p>${answer}</p></section>
   <section class="home-sources"><h2 id="calendario">Fechas disponibles</h2><ul>${entries}</ul></section></main></body></html>`;
  mkdirSync(join(output,slug),{recursive:true});
  writeFileSync(join(output,slug,'index.htm'),html);
 }
}
