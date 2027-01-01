(() => {
  const root = document.documentElement;
  const steps = [1.125, 1.25, 1.375, 1.5, 1.625];
  let size = 1;
  try {
    const saved = localStorage.getItem('lh-sample-text-size');
    if (saved !== null && steps[Number(saved)]) size = Number(saved);
  } catch { /* Text controls still work if storage is blocked. */ }
  root.style.setProperty('--sample-reading-size', `${steps[size]}rem`);

  const track = (event, data) => {
    try { window.umami?.track?.(event, data); } catch { /* Analytics are optional. */ }
  };

  const hourName = () => {
    const m = location.pathname.match(/\/(oficio|laudes|tercia|sexta|nona|visperas|completas)\.htm$/i);
    return m ? m[1].toLowerCase() : 'prayer';
  };

  // Restore missing Spanish accents on common upstream liturgical headings so
  // TTS pronounces them with authentic liturgical stress.
  const ACCENT_FIXES = [
    [/\boracion\b/gi, 'Oración'],
    [/\bantifona\b/gi, 'Antífona'],
    [/\bsantisima\b/gi, 'Santísima'],
    [/\bcantico\b/gi, 'Cántico'],
    [/\bconclusion\b/gi, 'Conclusión'],
    [/\bbendicion\b/gi, 'Bendición'],
    [/\binvocacion\b/gi, 'Invocación'],
  ];

  // Convert ALL-CAPS words (>=4 letters, excluding Roman numerals) into natural
  // sentence case so TTS doesn't spell them out or mis-stress them.
  const normalizeCaps = text => {
    let out = text.replace(/[A-ZÁÉÍÓÚÜÑ]{4,}/g, word =>
      /^[IVXLCDM]+$/.test(word) ? word : word.toLocaleLowerCase('es')
    );
    for (const [re, replacement] of ACCENT_FIXES) {
      out = out.replace(re, match =>
        /^[A-ZÁÉÍÓÚÜÑ]/.test(match) ? replacement : replacement.toLocaleLowerCase('es')
      );
    }
    return out.replace(/^[a-záéíóúüñ]/, c => c.toLocaleUpperCase('es'));
  };

  const stripBibleRef = text =>
    text
      .replace(/^(LECTURA BREVE)\s+[A-ZÁÉÍÓÚ][a-z]+\s+\d.*$/i, '$1')
      .replace(/\s*(?:[-–—]\s*)?\b(?:Gn|Ex|Lv|Nm|Dt|Jos|Jue|Rt|Sm|Re|Cro|Esd|Neh|Tob|Jdt|Est|Mac|Job|Sal|Prov|Ecl|Cant|Sab|Eclo|Is|Jr|Lam|Bar|Ez|Dn|Os|Jl|Am|Abd|Jon|Mi|Miq|Nah|Hab|Sof|Ag|Zac|Mal|Mt|Mc|Lc|Jn|Hch|Rm|Rom|Co|Cor|Ga|Gal|Ef|Flp|Col|Ts|Tes|Tm|Tim|Tit|Flm|Hb|Heb|St|Sant|Pe|Ped|Jds|Ap)\s+\d[\d,.\s\-a-z]*$/gi, '')
      .replace(/\s*-\s*\d+\s*$/g, '')
      .trim();

  const RUBRIC_CUE_RE = /^(?:[VR]\.|Ant(?:\s*\d+)?\.?|V\/|R\/|[–—\-†*]|\([^)]*\)|O bien:?)$/i;
  const SPOKEN_RUBRIC_RE = /^(?:INVOCACI[OÓ]N INICIAL|BENDICI[OÓ]N|Padre nuestro\.{0,3}|C[áa]ntico de (?:Zacar[íi]as|Mar[íi]a|Sime[óo]n)\b)/i;

  const isPureRubricBlock = el => {
    const clone = el.cloneNode(true);
    for (const r of [...clone.querySelectorAll('.rubric')]) r.remove();
    return !(clone.textContent || '').replace(/\s+/g, '').trim();
  };

  const extractReadableText = el => {
    const isHeading = el.tagName === 'H2' || el.tagName === 'H3';
    const clone = el.cloneNode(true);

    if (isHeading) {
      let text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) return '';
      text = stripBibleRef(text).replace(/[†*]/g, '').replace(/\s+/g, ' ').trim();
      return normalizeCaps(text);
    }

    // Handle pure-rubric paragraphs (stage directions vs. spoken liturgical cues)
    if (isPureRubricBlock(el)) {
      const raw = (clone.textContent || '').replace(/\s+/g, ' ').trim();
      if (!SPOKEN_RUBRIC_RE.test(raw)) return '';
      let spoken = stripBibleRef(raw).replace(/[†*]/g, '').replace(/\s+/g, ' ').trim();
      // Keep concise canticle title like "Cántico de Zacarías" without all-caps subtitle noise
      const canticle = spoken.match(/^(C[áa]ntico de (?:Zacar[íi]as|Mar[íi]a|Sime[óo]n))/i);
      if (canticle) spoken = canticle[1];
      return normalizeCaps(spoken);
    }

    // Remove inline rubric cues (e.g. "V.", "R.", "Ant. 1", "(en tiempo pascual)")
    for (const rubric of [...clone.querySelectorAll('.rubric')]) {
      const rText = (rubric.textContent || '').replace(/\s+/g, ' ').trim();
      if (!rText || RUBRIC_CUE_RE.test(rText) || /^\(.*\)$/.test(rText) || rText.startsWith('(') || rText.endsWith(')')) {
        rubric.remove();
      }
    }

    // Preserve natural pauses across <br> line breaks where no punctuation exists
    for (const br of [...clone.querySelectorAll('br')]) {
      const prev = br.previousSibling?.textContent?.trimEnd() || '';
      const sep = prev && !/[,.;:?!»"”–—-]$/.test(prev) ? '. ' : ' ';
      br.replaceWith(document.createTextNode(sep));
    }

    let text = (clone.textContent || '').replace(/[†*]/g, '').replace(/\s+/g, ' ').trim();
    if (!text || /^\([^)]*\)$/.test(text)) return '';
    text = text.replace(/^(?:[VR]\.|Ant(?:\s*\d+)?\.)\s*/i, '').trim();
    if (!text) return '';
    // Normalize ALL-CAPS opening cues like "OREMOS," inside prayer paragraphs
    text = text.replace(/^OREMOS[,.:]?\s*/i, 'Oremos. ');
    return text;
  };

  // Split long paragraphs (e.g. Patristic readings in Oficio de Lectura) into
  // ~210-char sentence chunks to avoid Chrome's ~15s SpeechSynthesis stall.
  const splitChunks = text => {
    if (text.length <= 210) return [text];
    const parts = text.match(/[^.?!;:]+[.?!;:]*\s*/g) || [text];
    const chunks = [];
    let buf = '';
    for (const raw of parts) {
      const part = raw.trim();
      if (!part) continue;
      if (buf && (buf.length + 1 + part.length) > 210) {
        chunks.push(buf);
        buf = part;
      } else {
        buf = buf ? `${buf} ${part}` : part;
      }
    }
    if (buf) chunks.push(buf);
    return chunks.length ? chunks : [text];
  };

  const buildQueue = container => {
    const items = [];
    let currentSection = '';
    for (const el of container.children) {
      if (!['P', 'H2', 'H3'].includes(el.tagName)) continue;
      const text = extractReadableText(el);
      if (!text) continue;
      const isHeading = el.tagName === 'H2' || el.tagName === 'H3';
      if (isHeading) {
        currentSection = text.length > 36 ? `${text.slice(0, 35)}…` : text;
      }
      items.push({
        el,
        isHeading,
        section: currentSection || 'Oración',
        chunks: splitChunks(text),
      });
    }
    return items;
  };

  const pickSpanishVoice = synth => {
    const voices = synth.getVoices?.() || [];
    const spanish = voices.filter(v => /^es([-_]|$)/i.test(v.lang));
    if (!spanish.length) return null;
    const navLang = (navigator.language || '').toLowerCase();
    const score = v => {
      let s = 0;
      const name = (v.name || '').toLowerCase();
      const lang = (v.lang || '').toLowerCase().replace('_', '-');
      if (lang === navLang) s += 25;
      else if (lang === 'es-mx' || lang === 'es-us' || lang === 'es-419') s += 14;
      else if (lang === 'es-es') s += 12;
      if (/natural|neural|enhanced|premium|google|paulina|mónica|monica|jorge|dalia|elena|sabina|luciana|marisol|isabela|paloma/i.test(name)) s += 30;
      if (v.localService) s += 5;
      if (/eloquence|compact|espeak|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox/i.test(name)) s -= 100;
      return s;
    };
    return spanish.sort((a, b) => score(b) - score(a))[0];
  };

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

    let jumpAudioToElement = null;
    index.querySelectorAll('a').forEach(link => link.addEventListener('click', event => {
      const target = document.getElementById(link.hash.slice(1));
      if (!target) return;
      event.preventDefault(); index.hidden = true; toggle.setAttribute('aria-expanded', 'false'); offset();
      history.pushState(null, '', link.hash);
      target.focus({preventScroll: true}); target.scrollIntoView();
      if (jumpAudioToElement) jumpAudioToElement(target);
    }));

    // --- Spanish Liturgical Read-Aloud Engine ---
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
    const prayerBody = document.querySelector('#cuerpo');
    const audioToggle = document.querySelector('#audio-toggle');
    const audioHint = document.querySelector('#audio-hint');
    const audioHintPlay = document.querySelector('#audio-hint-play');
    const audioHintClose = document.querySelector('#audio-hint-close');
    const audioBar = document.querySelector('#audio-bar');
    const audioPrev = document.querySelector('#audio-prev');
    const audioNext = document.querySelector('#audio-next');
    const audioStatus = document.querySelector('#audio-status');
    const audioRate = document.querySelector('#audio-rate');
    const audioStop = document.querySelector('#audio-stop');
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined' || !prayerBody || !audioToggle || !audioBar) return;

    const queue = buildQueue(prayerBody);
    if (!queue.length) return;

    const rates = [0.8, 0.9, 1.0, 1.15];
    let rateIndex = 1;
    try {
      const savedRate = Number(localStorage.getItem('lh-audio-rate'));
      const found = rates.indexOf(savedRate);
      if (found >= 0) rateIndex = found;
    } catch { /* Default rate applies. */ }

    let voice = pickSpanishVoice(synth);
    const refreshVoice = () => { voice = pickSpanishVoice(synth); };
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', refreshVoice);
    } else {
      synth.onvoiceschanged = refreshVoice;
    }

    let state = 'idle'; // 'idle' | 'playing' | 'paused'
    let currentIdx = 0;
    let runId = 0;
    let pauseTimer = 0;
    let activeEl = null;
    let trackedSession = false;
    let wakeLock = null;

    const acquireWakeLock = async () => {
      if (wakeLock || !navigator.wakeLock?.request) return;
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener?.('release', () => { wakeLock = null; });
      } catch { /* Wake Lock is optional and requires active visible tab. */ }
    };

    const releaseWakeLock = () => {
      if (!wakeLock) return;
      try { wakeLock.release(); } catch { /* Ignore */ }
      wakeLock = null;
    };

    const formatRate = r => `${String(r).replace('.', ',')}×`;
    const syncRateButton = () => {
      audioRate.textContent = formatRate(rates[rateIndex]);
      audioRate.setAttribute('aria-label', `Velocidad de lectura ${formatRate(rates[rateIndex])}. Pulsar para cambiar`);
    };
    syncRateButton();
    audioToggle.hidden = false;

    const dismissHint = () => {
      if (audioHint) audioHint.hidden = true;
      try { localStorage.setItem('lh-audio-hint-seen', '1'); } catch { /* Ignore */ }
      offset();
    };
    if (audioHint) {
      let seen = false;
      try { seen = localStorage.getItem('lh-audio-hint-seen') === '1'; } catch { /* Ignore */ }
      if (!seen) {
        audioHint.hidden = false;
        offset();
      }
      audioHintPlay?.addEventListener('click', () => {
        dismissHint();
        track('audio-hint-play', { hour: hourName() });
        startFrom(0);
      });
      audioHintClose?.addEventListener('click', () => dismissHint());
    }

    const clearHighlight = () => {
      activeEl?.classList.remove('is-speaking');
      activeEl = null;
    };

    const scrollIfNeeded = el => {
      const rect = el.getBoundingClientRect();
      const topLimit = (getComputedStyle(toolbar).position === 'sticky' ? toolbar.getBoundingClientRect().bottom : 0) + 16;
      const bottomLimit = window.innerHeight * 0.8;
      if (rect.top < topLimit || rect.bottom > bottomLimit) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    const syncUI = () => {
      const isPlaying = state === 'playing';
      const isActive = state !== 'idle';
      audioToggle.setAttribute('aria-pressed', String(isPlaying));
      audioToggle.querySelector('.audio-icon').textContent = isPlaying ? '⏸' : '▶';
      audioToggle.querySelector('.audio-label').textContent = isPlaying ? 'Pausar' : (state === 'paused' ? 'Reanudar' : 'Escuchar');
      audioBar.hidden = !isActive;
      toolbar.classList.toggle('audio-active', isActive);
      document.body.classList.toggle('audio-listening', isActive);
      if (isActive) {
        const item = queue[currentIdx];
        audioPrev.disabled = currentIdx <= 0;
        audioNext.disabled = currentIdx >= queue.length - 1;
        audioStatus.textContent = `${state === 'paused' ? 'Pausado · ' : ''}${item.section} (${currentIdx + 1}/${queue.length})`;
      } else {
        audioStatus.textContent = '';
      }
      offset();
    };

    const cancelSpeech = () => {
      runId += 1;
      if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = 0; }
      try { synth.cancel(); } catch { /* Ignore browser cancel quirks. */ }
    };

    const speakChunk = (itemIdx, chunkIdx, myRun) => {
      if (myRun !== runId || state !== 'playing') return;
      const item = queue[itemIdx];
      if (!item) {
        stop(true);
        return;
      }
      currentIdx = itemIdx;
      if (activeEl !== item.el) {
        clearHighlight();
        activeEl = item.el;
        activeEl.classList.add('is-speaking');
        scrollIfNeeded(activeEl);
      }
      syncUI();

      const utter = new SpeechSynthesisUtterance(item.chunks[chunkIdx]);
      if (!voice) voice = pickSpanishVoice(synth);
      if (voice) utter.voice = voice;
      utter.lang = voice ? voice.lang : 'es-ES';
      utter.rate = rates[rateIndex];
      utter.pitch = 1;

      utter.onend = () => {
        if (myRun !== runId || state !== 'playing') return;
        if (chunkIdx + 1 < item.chunks.length) {
          speakChunk(itemIdx, chunkIdx + 1, myRun);
        } else if (itemIdx + 1 < queue.length) {
          const delay = item.isHeading ? 600 : 280;
          pauseTimer = setTimeout(() => {
            pauseTimer = 0;
            speakChunk(itemIdx + 1, 0, myRun);
          }, delay);
        } else {
          stop(true);
        }
      };

      utter.onerror = event => {
        if (myRun !== runId) return;
        if (event?.error === 'canceled' || event?.error === 'interrupted') return;
        if (itemIdx + 1 < queue.length) {
          pauseTimer = setTimeout(() => {
            pauseTimer = 0;
            speakChunk(itemIdx + 1, 0, myRun);
          }, 200);
        } else {
          stop(false);
        }
      };

      synth.speak(utter);
    };

    const startFrom = idx => {
      cancelSpeech();
      currentIdx = Math.max(0, Math.min(queue.length - 1, idx));
      state = 'playing';
      acquireWakeLock();
      if (!trackedSession) {
        trackedSession = true;
        track('audio-play', { hour: hourName(), rate: rates[rateIndex] });
      }
      const myRun = runId;
      speakChunk(currentIdx, 0, myRun);
    };

    const pause = () => {
      if (state !== 'playing') return;
      cancelSpeech();
      releaseWakeLock();
      state = 'paused';
      syncUI();
    };

    const stop = completed => {
      cancelSpeech();
      releaseWakeLock();
      if (completed) {
        track('audio-complete', { hour: hourName(), rate: rates[rateIndex] });
      }
      state = 'idle';
      currentIdx = 0;
      trackedSession = false;
      clearHighlight();
      syncUI();
    };

    audioToggle.addEventListener('click', () => {
      dismissHint();
      if (state === 'playing') pause();
      else if (state === 'paused') startFrom(currentIdx);
      else startFrom(0);
    });

    audioPrev.addEventListener('click', () => {
      if (currentIdx > 0) startFrom(currentIdx - 1);
    });

    audioNext.addEventListener('click', () => {
      if (currentIdx < queue.length - 1) startFrom(currentIdx + 1);
    });

    audioRate.addEventListener('click', () => {
      rateIndex = (rateIndex + 1) % rates.length;
      try { localStorage.setItem('lh-audio-rate', String(rates[rateIndex])); } catch { /* Ignore */ }
      syncRateButton();
      track('audio-rate', { hour: hourName(), rate: rates[rateIndex] });
      if (state === 'playing') startFrom(currentIdx);
    });

    audioStop.addEventListener('click', () => stop(false));

    audioBar.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        stop(false);
        audioToggle.focus();
      }
    });

    const elToIndex = new Map(queue.map((item, i) => [item.el, i]));
    jumpAudioToElement = target => {
      if (state === 'idle' || !elToIndex.has(target)) return;
      if (state === 'playing') startFrom(elToIndex.get(target));
      else {
        currentIdx = elToIndex.get(target);
        clearHighlight();
        activeEl = target;
        activeEl.classList.add('is-speaking');
        syncUI();
      }
    };

    // While audio bar is open, clicking any prayer paragraph jumps playback there
    prayerBody.addEventListener('click', event => {
      if (state === 'idle') return;
      if (event.target.closest('a')) return;
      const target = event.target.closest('#cuerpo > p, #cuerpo > h2, #cuerpo > h3');
      if (!target || !elToIndex.has(target)) return;
      startFrom(elToIndex.get(target));
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state === 'playing') {
        acquireWakeLock();
      }
    });
    window.addEventListener('pagehide', () => stop(false));
    window.addEventListener('beforeunload', () => stop(false));
  });
})();
