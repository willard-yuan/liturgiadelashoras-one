(() => {
  const root = document.documentElement;
  const steps = [1.125, 1.25, 1.375, 1.5, 1.625];
  let size = 1;
  try {
    const saved = localStorage.getItem('lh-sample-text-size');
    if (saved !== null && steps[Number(saved)]) size = Number(saved);
  } catch { /* Text controls still work if storage is blocked. */ }
  root.style.setProperty('--sample-reading-size', `${steps[size]}rem`);
  document.addEventListener('DOMContentLoaded', () => {
    document.body.classList.add('sample-enhanced');
    const toolbar = document.querySelector('.sample-toolbar');
    const toggle = document.querySelector('#index-toggle');
    const index = document.querySelector('#prayer-index');
    const down = document.querySelector('#size-down');
    const up = document.querySelector('#size-up');
    const status = document.querySelector('#size-status');
    index.hidden = true; toggle.hidden = false; toggle.setAttribute('aria-expanded', 'false');
    document.querySelector('.sample-size').hidden = false;
    const offset = () => root.style.setProperty('--sample-toolbar-offset', getComputedStyle(toolbar).position === 'sticky' ? `${toolbar.getBoundingClientRect().height + 20}px` : '20px');
    if ('ResizeObserver' in window) new ResizeObserver(offset).observe(toolbar);
    window.addEventListener('resize', offset); offset();
    const sync = () => { down.disabled = size === 0; up.disabled = size === steps.length - 1; status.textContent = `${Math.round(steps[size] / 1.25 * 100)}%`; };
    sync();
    const resize = change => {
      const anchor = [...document.querySelectorAll('.sample-prayer > *')].find(el => el.getBoundingClientRect().bottom > toolbar.getBoundingClientRect().bottom);
      const before = anchor?.getBoundingClientRect().top;
      size = Math.max(0, Math.min(steps.length - 1, size + change));
      root.style.setProperty('--sample-reading-size', `${steps[size]}rem`);
      if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - before);
      try { localStorage.setItem('lh-sample-text-size', String(size)); } catch { /* Current-page setting is still applied. */ }
      sync();
    };
    down.addEventListener('click', () => resize(-1)); up.addEventListener('click', () => resize(1));
    toggle.addEventListener('click', () => { index.hidden = !index.hidden; toggle.setAttribute('aria-expanded', String(!index.hidden)); });
    index.addEventListener('keydown', event => { if (event.key === 'Escape') { index.hidden = true; toggle.setAttribute('aria-expanded','false'); toggle.focus(); } });
    index.querySelectorAll('a').forEach(link => link.addEventListener('click', event => {
      const target = document.getElementById(link.hash.slice(1));
      if (!target) return;
      event.preventDefault(); index.hidden = true; toggle.setAttribute('aria-expanded', 'false'); offset();
      history.pushState(null, '', link.hash);
      target.focus({preventScroll: true}); target.scrollIntoView();
    }));
  });
})();
