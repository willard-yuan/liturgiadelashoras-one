const panel = document.querySelector('.daily');
const days = JSON.parse(document.querySelector('#published-days')?.textContent || '{}');
const labels = {laudes:'Laudes',visperas:'Vísperas',completas:'Completas',oficio:'Oficio de Lectura',tercia:'Tercia',sexta:'Sexta',nona:'Nona'};
const key = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
const monthKey = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0')].join('-');

function link(href, text) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  return a;
}

function initCalendarSwitchers() {
  const switchers = [];
  for (const root of document.querySelectorAll('[data-calendar-switcher]')) {
    const panels = [...root.querySelectorAll('.calendar-panel')];
    const prevBtn = root.querySelector('[data-calendar-prev]');
    const nextBtn = root.querySelector('[data-calendar-next]');
    const labelEl = root.querySelector('[data-calendar-label]');
    const footerEl = root.querySelector('[data-calendar-footer]');
    const todayBtn = root.querySelector('[data-calendar-today]');
    const navEl = root.querySelector('.calendar-nav');
    if (!panels.length || !prevBtn || !nextBtn || !labelEl) continue;

    let activeIndex = panels.findIndex(p => !p.hidden);
    if (activeIndex < 0) activeIndex = panels.length - 1;
    let todayIndex = -1;
    let userBrowsed = false;

    const render = () => {
      panels.forEach((p, i) => { p.hidden = i !== activeIndex; });
      const active = panels[activeIndex];
      const prev = panels[activeIndex - 1];
      const next = panels[activeIndex + 1];
      labelEl.textContent = active.dataset.label || '';

      prevBtn.disabled = !prev;
      const prevLabel = prev ? `Mes anterior: ${prev.dataset.label}` : 'No hay mes anterior';
      prevBtn.setAttribute('aria-label', prevLabel);
      prevBtn.title = prevLabel;

      nextBtn.disabled = !next;
      const nextLabel = next ? `Mes siguiente: ${next.dataset.label}` : 'No hay mes siguiente';
      nextBtn.setAttribute('aria-label', nextLabel);
      nextBtn.title = nextLabel;

      if (footerEl) {
        footerEl.hidden = !(todayIndex >= 0 && activeIndex !== todayIndex);
      }
    };

    const goTo = (index, manual = true) => {
      if (index < 0 || index >= panels.length) return;
      activeIndex = index;
      if (manual) userBrowsed = true;
      render();
    };

    prevBtn.addEventListener('click', () => goTo(activeIndex - 1));
    nextBtn.addEventListener('click', () => goTo(activeIndex + 1));
    todayBtn?.addEventListener('click', () => {
      if (todayIndex >= 0) {
        userBrowsed = false;
        goTo(todayIndex, false);
      }
    });
    navEl?.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goTo(activeIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goTo(activeIndex + 1);
      }
    });

    const syncToday = now => {
      const targetMonth = monthKey(now);
      const nextTodayIndex = panels.findIndex(p => p.dataset.month === targetMonth);
      todayIndex = nextTodayIndex;
      if (!userBrowsed && todayIndex >= 0 && activeIndex !== todayIndex) {
        activeIndex = todayIndex;
      }
      if (todayBtn && todayIndex >= 0) {
        const shortDay = now.toLocaleDateString('es', { day: 'numeric', month: 'short' });
        todayBtn.textContent = `Volver a hoy (${shortDay})`;
      }
      render();
    };

    switchers.push({ syncToday });
  }
  return switchers;
}

const calendarSwitchers = initCalendarSwitchers();

function refresh() {
  const now = new Date();
  const today = key(now);
  document.querySelector('.calendar [aria-current="date"]')?.removeAttribute('aria-current');
  document.querySelector(`[data-date="${today}"]`)?.setAttribute('aria-current','date');
  for (const switcher of calendarSwitchers) switcher.syncToday(now);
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
