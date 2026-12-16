const panel = document.querySelector('.daily');
const days = JSON.parse(document.querySelector('#published-days')?.textContent || '{}');
const labels = {laudes:'Laudes',visperas:'Vísperas',completas:'Completas',oficio:'Oficio de Lectura',tercia:'Tercia',sexta:'Sexta',nona:'Nona'};
const key = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
function link(href, text) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  return a;
}
function refresh() {
  const now = new Date();
  const today = key(now);
  document.querySelector('.calendar [aria-current="date"]')?.removeAttribute('aria-current');
  document.querySelector(`[data-date="${today}"]`)?.setAttribute('aria-current','date');
  if (!panel) return;
  const result = panel.querySelector('.daily-result');
  const selected = panel.dataset.hour;
  const entry = days[today];
  const stamp = document.createElement('time');
  stamp.dateTime = today;
  stamp.textContent = now.toLocaleDateString('es',{dateStyle:'full'});
  result.replaceChildren(stamp);
  if (!entry || (selected && !entry.hours.includes(selected))) {
    result.append('Todavía no hay texto disponible para hoy. ',link('#calendario','Ver fechas disponibles'));
    return;
  }
  const h = now.getHours();
  const suggested = h<5?'oficio':h<9?'laudes':h<12?'tercia':h<15?'sexta':h<17?'nona':h<21?'visperas':'completas';
  const hour = selected || suggested;
  const action = entry.hours.includes(hour) ? link(entry.path+hour+'.htm','Rezar '+labels[hour]) : link(entry.path,'Ver las horas de hoy');
  action.className = 'daily-action';
  result.append(entry.context,action);
  const shortcuts = document.createElement('div');
  for (const name of ['laudes','visperas','completas']) {
    if (name!==hour && entry.hours.includes(name)) shortcuts.append(link(entry.path+name+'.htm',labels[name]));
  }
  shortcuts.append(link(entry.path,'Todas las horas'));
  result.append(shortcuts);
}
refresh();
window.addEventListener('pageshow',refresh);
document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh()});
let previousHour = new Date().getHours();
setInterval(()=>{
  const now = new Date();
  if (now.getHours()!==previousHour || (panel && panel.querySelector('time')?.dateTime!==key(now))) refresh();
  previousHour = now.getHours();
},60000);
