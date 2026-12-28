(() => {
  const KEY = 'lh-theme';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  const MOON_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const SUN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>';

  const getSaved = () => {
    try {
      const value = localStorage.getItem(KEY);
      return value === 'dark' || value === 'light' ? value : null;
    } catch {
      return null;
    }
  };

  const setSaved = value => {
    try {
      if (value) localStorage.setItem(KEY, value);
      else localStorage.removeItem(KEY);
    } catch { /* Current-page setting is still applied. */ }
  };

  const isDark = () => {
    const saved = getSaved();
    if (saved) return saved === 'dark';
    return media.matches;
  };

  const applyTheme = theme => {
    if (theme === 'dark' || theme === 'light') root.dataset.theme = theme;
    else delete root.dataset.theme;
  };

  const buttons = [];
  const syncButtons = () => {
    const dark = isDark();
    for (const btn of buttons) {
      btn.setAttribute('aria-pressed', String(dark));
      btn.setAttribute('aria-label', dark ? 'Activar modo claro' : 'Activar modo oscuro');
      btn.title = dark ? 'Activar modo claro' : 'Activar modo oscuro';
      btn.innerHTML = (dark ? SUN_ICON : MOON_ICON) +
        `<span class="theme-toggle-label">${dark ? 'Claro' : 'Oscuro'}</span>`;
    }
  };

  const toggleTheme = () => {
    const next = isDark() ? 'light' : 'dark';
    setSaved(next);
    applyTheme(next);
    syncButtons();
  };

  const bindButton = btn => {
    btn.hidden = false;
    btn.addEventListener('click', toggleTheme);
    buttons.push(btn);
  };

  const createButton = () => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-toggle';
    btn.dataset.themeToggle = '';
    bindButton(btn);
    return btn;
  };

  const mount = () => {
    const existing = document.querySelectorAll('[data-theme-toggle]');
    if (existing.length) {
      existing.forEach(bindButton);
    } else {
      const header = document.querySelector('.sample-site-header, .info-header');
      const daily = document.querySelector('.daily');
      if (header) {
        const trailingLink = header.querySelector(':scope > a:last-child');
        const actions = document.createElement('div');
        actions.className = 'theme-header-actions';
        if (trailingLink && header.children.length > 1) {
          header.replaceChild(actions, trailingLink);
          actions.append(trailingLink, createButton());
        } else {
          actions.append(createButton());
          header.append(actions);
        }
      } else if (daily) {
        daily.append(createButton());
      } else {
        const bar = document.createElement('div');
        bar.className = 'theme-top-bar';
        bar.append(createButton());
        const target = document.querySelector('main') || document.body;
        target.prepend(bar);
      }
    }
    syncButtons();
  };

  media.addEventListener('change', () => {
    if (!getSaved()) {
      applyTheme(null);
      syncButtons();
    }
  });

  window.addEventListener('storage', event => {
    if (event.key !== KEY) return;
    applyTheme(event.newValue === 'dark' || event.newValue === 'light' ? event.newValue : null);
    syncButtons();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
