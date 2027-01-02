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

  const parsePrayerRoute = () => {
    const m = location.pathname.match(/\/sync\/(\d{4})\/([a-z]{3})\/(\d{2})\/(oficio|laudes|tercia|sexta|nona|visperas|completas)\.htm$/i);
    if (!m) return null;
    return { year: m[1], month: m[2].toLowerCase(), day: m[3], hour: m[4].toLowerCase() };
  };

  const hourName = () => parsePrayerRoute()?.hour || 'prayer';

  const VOICE_LABELS = {
    em_alex: 'Alex',
    ef_dora: 'Dora',
    em_santa: 'Santa',
  };

  // --- V1 Web Speech Liturgical Text Cleaning ---
  const ACCENT_FIXES = [
    [/\boracion\b/gi, 'Oración'],
    [/\bantifona\b/gi, 'Antífona'],
    [/\bsantisima\b/gi, 'Santísima'],
    [/\bcantico\b/gi, 'Cántico'],
    [/\bconclusion\b/gi, 'Conclusión'],
    [/\bbendicion\b/gi, 'Bendición'],
    [/\binvocacion\b/gi, 'Invocación'],
  ];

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

    if (isPureRubricBlock(el)) {
      const raw = (clone.textContent || '').replace(/\s+/g, ' ').trim();
      if (!SPOKEN_RUBRIC_RE.test(raw)) return '';
      let spoken = stripBibleRef(raw).replace(/[†*]/g, '').replace(/\s+/g, ' ').trim();
      const canticle = spoken.match(/^(C[áa]ntico de (?:Zacar[íi]as|Mar[íi]a|Sime[óo]n))/i);
      if (canticle) spoken = canticle[1];
      return normalizeCaps(spoken);
    }

    for (const rubric of [...clone.querySelectorAll('.rubric')]) {
      const rText = (rubric.textContent || '').replace(/\s+/g, ' ').trim();
      if (!rText || RUBRIC_CUE_RE.test(rText) || /^\(.*\)$/.test(rText) || rText.startsWith('(') || rText.endsWith(')')) {
        rubric.remove();
      }
    }

    for (const br of [...clone.querySelectorAll('br')]) {
      const prev = br.previousSibling?.textContent?.trimEnd() || '';
      const sep = prev && !/[,.;:?!»"”–—-]$/.test(prev) ? '. ' : ' ';
      br.replaceWith(document.createTextNode(sep));
    }

    let text = (clone.textContent || '').replace(/[†*]/g, '').replace(/\s+/g, ' ').trim();
    if (!text || /^\([^)]*\)$/.test(text)) return '';
    text = text.replace(/^(?:[VR]\.|Ant(?:\s*\d+)?\.)\s*/i, '').trim();
    if (!text) return '';
    text = text.replace(/^OREMOS[,.:]?\s*/i, 'Oremos. ');
    return text;
  };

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

  const buildSpeechQueue = container => {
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

  const resolveAudioBaseUrl = () => {
    const meta = document.querySelector('meta[name="lh-audio-base"]')?.getAttribute('content') || '';
    if (meta) return meta.replace(/\/+$/, '');
    if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
      const override = new URLSearchParams(location.search).get('audio_base');
      if (override) return override.replace(/\/+$/, '');
    }
    return '';
  };

  const formatTime = sec => {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  document.addEventListener('DOMContentLoaded', () => {
    // --- Date Page: highlight hours that have V2 neural audio available ---
    if (document.body.classList.contains('sample-day')) {
      const audioBase = resolveAudioBaseUrl();
      const dayMatch = location.pathname.match(/\/sync\/(\d{4})\/([a-z]{3})\/(\d{2})\/(?:index\.html?)?$/i);
      if (!audioBase || !dayMatch) return;
      const [, year, month, day] = dayMatch;
      fetch(`${audioBase}/audio/${year}/${month.toLowerCase()}/manifest.json`)
        .then(r => (r.ok ? r.json() : null))
        .then(manifest => {
          const tracks = manifest?.tracks;
          if (!tracks) return;
          for (const anchor of document.querySelectorAll('.sample-hours a[href]')) {
            const m = anchor.getAttribute('href').match(/^(?:.*\/)?(oficio|laudes|tercia|sexta|nona|visperas|completas)\.htm$/i);
            if (!m) continue;
            const voices = tracks[`${day}/${m[1].toLowerCase()}`];
            if (!Array.isArray(voices) || !voices.length) continue;
            const arrow = anchor.querySelector('.sample-arrow');
            if (!arrow || anchor.querySelector('.sample-audio-badge')) continue;
            const wrap = document.createElement('span');
            wrap.className = 'sample-hour-right';
            const badge = document.createElement('span');
            badge.className = 'sample-audio-badge';
            badge.textContent = '🎧 Audio';
            badge.title = 'Audio natural en español (Alex y Dora)';
            arrow.replaceWith(wrap);
            wrap.append(badge, arrow);
          }
        })
        .catch(() => { /* Silently ignore if manifest unavailable */ });
      return;
    }

    document.body.classList.add('sample-enhanced');
    const toolbar = document.querySelector('.sample-toolbar');
    const toggle = document.querySelector('#index-toggle');
    const index = document.querySelector('#prayer-index');
    const down = document.querySelector('#size-down');
    const up = document.querySelector('#size-up');
    const status = document.querySelector('#size-status');
    if (!toolbar || !toggle || !index || !down || !up || !status) return;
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

    // --- Hybrid V2 Neural Audio (Cloudflare R2 MP3) + V1 Web Speech Fallback ---
    const synth = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined' ? window.speechSynthesis : null;
    const prayerBody = document.querySelector('#cuerpo');
    const audioToggle = document.querySelector('#audio-toggle');
    const audioHint = document.querySelector('#audio-hint');
    const audioHintPlay = document.querySelector('#audio-hint-play');
    const audioHintClose = document.querySelector('#audio-hint-close');
    const audioBar = document.querySelector('#audio-bar');
    const audioPrev = document.querySelector('#audio-prev');
    const audioNext = document.querySelector('#audio-next');
    const audioStatus = document.querySelector('#audio-status');
    const audioVoiceBtn = document.querySelector('#audio-voice');
    const audioRate = document.querySelector('#audio-rate');
    const audioStop = document.querySelector('#audio-stop');
    if (!prayerBody || !audioToggle || !audioBar) return;

    const speechQueue = synth ? buildSpeechQueue(prayerBody) : [];
    const prayerChildren = [...prayerBody.children];
    const route = parsePrayerRoute();
    const audioBase = resolveAudioBaseUrl();

    // Neural audio state (populated asynchronously if R2 manifest has this track)
    let neuralVoices = [];
    let selectedVoice = '';
    try { selectedVoice = localStorage.getItem('lh-audio-voice') || ''; } catch { /* Ignore */ }
    let mode = 'speech'; // 'neural' | 'speech'
    let audioEl = null;
    let neuralMeta = null; // { duration, segments: [{ i, s, e, sec, el }] }
    let neuralLoading = false;

    const rates = [0.8, 0.9, 1.0, 1.15];
    let rateIndex = 1;
    try {
      const savedRate = Number(localStorage.getItem('lh-audio-rate'));
      const found = rates.indexOf(savedRate);
      if (found >= 0) rateIndex = found;
    } catch { /* Default rate applies. */ }

    let speechVoice = synth ? pickSpanishVoice(synth) : null;
    if (synth) {
      const refreshVoice = () => { speechVoice = pickSpanishVoice(synth); };
      if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', refreshVoice);
      else synth.onvoiceschanged = refreshVoice;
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
      } catch { /* Optional */ }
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

    const syncVoiceButton = () => {
      if (!audioVoiceBtn) return;
      if (mode === 'neural' && neuralVoices.length > 1) {
        const label = VOICE_LABELS[selectedVoice] || selectedVoice;
        audioVoiceBtn.hidden = false;
        audioVoiceBtn.textContent = `Voz: ${label}`;
        audioVoiceBtn.setAttribute('aria-label', `Voz actual ${label}. Pulsar para cambiar de voz`);
      } else {
        audioVoiceBtn.hidden = true;
      }
    };

    const hintStorageKey = () => (mode === 'neural' ? 'lh-audio-v2-hint-seen' : 'lh-audio-hint-seen');

    const syncHintCopy = () => {
      if (!audioHint) return;
      const span = audioHint.querySelector('span');
      if (!span) return;
      if (mode === 'neural') {
        span.innerHTML = '<strong>Audio natural disponible:</strong> escucha con voz de <strong>Alex o Dora</strong>, seguimiento de párrafos y pantalla bloqueada.';
      }
    };

    const revealAudioControls = () => {
      audioToggle.hidden = false;
      syncHintCopy();
      if (audioHint && state === 'idle') {
        let seen = false;
        try { seen = localStorage.getItem(hintStorageKey()) === '1'; } catch { /* Ignore */ }
        if (!seen) {
          audioHint.hidden = false;
          offset();
        }
      }
    };

    if (speechQueue.length > 0) revealAudioControls();

    const dismissHint = () => {
      if (audioHint) audioHint.hidden = true;
      try {
        localStorage.setItem('lh-audio-hint-seen', '1');
        if (mode === 'neural') localStorage.setItem('lh-audio-v2-hint-seen', '1');
      } catch { /* Ignore */ }
      offset();
    };

    audioHintPlay?.addEventListener('click', () => {
      dismissHint();
      track('audio-hint-play', { hour: hourName(), mode });
      startFrom(0);
    });
    audioHintClose?.addEventListener('click', () => dismissHint());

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

    const setHighlightedElement = el => {
      if (activeEl === el) return;
      clearHighlight();
      if (!el) return;
      activeEl = el;
      activeEl.classList.add('is-speaking');
      scrollIfNeeded(activeEl);
    };

    const activeQueueLength = () =>
      mode === 'neural' ? (neuralMeta?.segments?.length || 0) : speechQueue.length;

    const syncUI = () => {
      const isPlaying = state === 'playing';
      const isActive = state !== 'idle';
      audioToggle.setAttribute('aria-pressed', String(isPlaying));
      audioToggle.querySelector('.audio-icon').textContent = isPlaying ? '⏸' : '▶';
      audioToggle.querySelector('.audio-label').textContent = isPlaying ? 'Pausar' : (state === 'paused' ? 'Reanudar' : 'Escuchar');
      audioBar.hidden = !isActive;
      toolbar.classList.toggle('audio-active', isActive);
      document.body.classList.toggle('audio-listening', isActive);
      syncVoiceButton();

      if (isActive) {
        const total = activeQueueLength();
        audioPrev.disabled = currentIdx <= 0;
        audioNext.disabled = total <= 0 || currentIdx >= total - 1;
        if (mode === 'neural') {
          if (neuralLoading) {
            audioStatus.textContent = 'Cargando audio…';
          } else {
            const seg = neuralMeta?.segments?.[currentIdx];
            const cur = formatTime(audioEl?.currentTime || 0);
            const dur = formatTime(audioEl?.duration || neuralMeta?.duration || 0);
            const prefix = state === 'paused' ? 'Pausado · ' : '';
            audioStatus.textContent = `${prefix}${seg?.sec || 'Oración'} · ${cur} / ${dur}`;
          }
        } else {
          const item = speechQueue[currentIdx];
          audioStatus.textContent = `${state === 'paused' ? 'Pausado · ' : ''}${item?.section || 'Oración'} (${currentIdx + 1}/${speechQueue.length})`;
        }
      } else {
        audioStatus.textContent = '';
      }
      offset();
    };

    // --- Media Session API (Lock-screen controls for V2 Neural MP3) ---
    const updateMediaSession = () => {
      if (!('mediaSession' in navigator)) return;
      const headingText = document.querySelector('.sample-heading h1')?.textContent?.replace(/\s+/g, ' ').trim() || document.title;
      const voiceLabel = VOICE_LABELS[selectedVoice] || selectedVoice;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: headingText,
          artist: 'Liturgia de las Horas',
          album: voiceLabel ? `Voz ${voiceLabel}` : 'Oficio Divino',
          artwork: [
            { src: '/images/apple-touch-icon-180x180.png?v=2', sizes: '180x180', type: 'image/png' },
            { src: '/images/liturgia-de-las-horas.png?v=2', sizes: '1200x630', type: 'image/png' },
          ],
        });
        navigator.mediaSession.setActionHandler('play', () => resumePlayback());
        navigator.mediaSession.setActionHandler('pause', () => pause());
        navigator.mediaSession.setActionHandler('previoustrack', () => { if (currentIdx > 0) startFrom(currentIdx - 1); });
        navigator.mediaSession.setActionHandler('nexttrack', () => { if (currentIdx < activeQueueLength() - 1) startFrom(currentIdx + 1); });
        navigator.mediaSession.setActionHandler('seekbackward', () => { if (audioEl) audioEl.currentTime = Math.max(0, audioEl.currentTime - 10); });
        navigator.mediaSession.setActionHandler('seekforward', () => { if (audioEl) audioEl.currentTime = Math.min(audioEl.duration || 0, audioEl.currentTime + 10); });
      } catch { /* Ignore unsupported MediaSession actions */ }
    };

    // --- V2 Neural Audio Helpers ---
    const trackUrls = voiceId => {
      const base = `${audioBase}/audio/${route.year}/${route.month}/${route.day}/${route.hour}/${voiceId}`;
      return { mp3: `${base}.mp3`, json: `${base}.json` };
    };

    const ensureAudioEl = () => {
      if (audioEl) return audioEl;
      audioEl = new Audio();
      audioEl.preload = 'metadata';

      audioEl.addEventListener('timeupdate', () => {
        if (mode !== 'neural' || state === 'idle' || !neuralMeta?.segments?.length) return;
        const t = audioEl.currentTime;
        const segs = neuralMeta.segments;
        // Find active segment for current playback time
        let idx = currentIdx;
        if (!segs[idx] || t < segs[idx].s || t > segs[idx].e + 0.4) {
          let found = 0;
          for (let i = 0; i < segs.length; i += 1) {
            if (t >= segs[i].s) found = i;
            else break;
          }
          idx = found;
        }
        currentIdx = idx;
        setHighlightedElement(segs[idx]?.el || null);
        syncUI();
      });

      audioEl.addEventListener('ended', () => {
        if (mode !== 'neural') return;
        stop(true);
      });

      audioEl.addEventListener('error', () => {
        if (mode !== 'neural' || state === 'idle') return;
        // Graceful fallback to V1 Web Speech if MP3 fails to load
        if (speechQueue.length > 0) {
          mode = 'speech';
          neuralLoading = false;
          startFrom(0);
        } else {
          stop(false);
        }
      });

      return audioEl;
    };

    const loadNeuralTrack = async voiceId => {
      const urls = trackUrls(voiceId);
      const res = await fetch(urls.json);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const segs = (data.segments || [])
        .map(seg => ({ ...seg, el: prayerChildren[seg.i] || null }))
        .filter(seg => seg.el);
      neuralMeta = { voice: voiceId, duration: data.duration || 0, segments: segs };
      const el = ensureAudioEl();
      if (el.src !== urls.mp3) {
        el.src = urls.mp3;
      }
      // Neural MP3 is already synthesized at 0.92 calm pace; map 0.9x -> 1.0 native playbackRate
      el.playbackRate = Number((rates[rateIndex] / 0.9).toFixed(2));
    };

    const startNeuralFrom = async idx => {
      const myRun = ++runId;
      state = 'playing';
      neuralLoading = true;
      syncUI();
      try {
        if (!neuralMeta || neuralMeta.voice !== selectedVoice) {
          await loadNeuralTrack(selectedVoice);
        }
        if (myRun !== runId || state !== 'playing') return;
        neuralLoading = false;
        const segs = neuralMeta.segments;
        currentIdx = Math.max(0, Math.min(segs.length - 1, idx));
        const targetTime = segs[currentIdx]?.s ?? 0;
        const el = ensureAudioEl();
        el.playbackRate = Number((rates[rateIndex] / 0.9).toFixed(2));
        if (Math.abs(el.currentTime - targetTime) > 0.35) {
          el.currentTime = targetTime;
        }
        setHighlightedElement(segs[currentIdx]?.el || null);
        updateMediaSession();
        if (!trackedSession) {
          trackedSession = true;
          track('audio-play', { hour: hourName(), mode: 'neural', voice: selectedVoice, rate: rates[rateIndex] });
        }
        await el.play();
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
        syncUI();
      } catch (err) {
        if (myRun !== runId) return;
        neuralLoading = false;
        if (err && err.name === 'NotAllowedError') {
          // Browser blocked autoplay without a gesture on this page: leave bar open and ready for 1 tap
          state = 'paused';
          syncUI();
          const voiceLabel = VOICE_LABELS[selectedVoice] || selectedVoice;
          audioStatus.textContent = `Listo para escuchar (Voz ${voiceLabel}) · pulsa ▶ Reanudar`;
          audioToggle.focus({ preventScroll: true });
          return;
        }
        if (speechQueue.length > 0) {
          mode = 'speech';
          startFrom(0);
        } else {
          stop(false);
        }
      }
    };

    // --- V1 Web Speech Helpers ---
    const cancelSpeech = () => {
      runId += 1;
      if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = 0; }
      if (synth) {
        try { synth.cancel(); } catch { /* Ignore */ }
      }
    };

    const speakChunk = (itemIdx, chunkIdx, myRun) => {
      if (myRun !== runId || state !== 'playing' || !synth) return;
      const item = speechQueue[itemIdx];
      if (!item) { stop(true); return; }
      currentIdx = itemIdx;
      setHighlightedElement(item.el);
      syncUI();

      const utter = new SpeechSynthesisUtterance(item.chunks[chunkIdx]);
      if (!speechVoice) speechVoice = pickSpanishVoice(synth);
      if (speechVoice) utter.voice = speechVoice;
      utter.lang = speechVoice ? speechVoice.lang : 'es-ES';
      utter.rate = rates[rateIndex];
      utter.pitch = 1;

      utter.onend = () => {
        if (myRun !== runId || state !== 'playing') return;
        if (chunkIdx + 1 < item.chunks.length) {
          speakChunk(itemIdx, chunkIdx + 1, myRun);
        } else if (itemIdx + 1 < speechQueue.length) {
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
        if (itemIdx + 1 < speechQueue.length) {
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

    // --- Unified Transport Controls ---
    const startFrom = idx => {
      if (mode === 'neural') {
        cancelSpeech();
        startNeuralFrom(idx);
        return;
      }
      if (!speechQueue.length) return;
      cancelSpeech();
      currentIdx = Math.max(0, Math.min(speechQueue.length - 1, idx));
      state = 'playing';
      acquireWakeLock();
      if (!trackedSession) {
        trackedSession = true;
        track('audio-play', { hour: hourName(), mode: 'speech', rate: rates[rateIndex] });
      }
      const myRun = runId;
      speakChunk(currentIdx, 0, myRun);
    };

    const resumePlayback = () => {
      if (mode === 'neural' && audioEl && neuralMeta) {
        state = 'playing';
        audioEl.playbackRate = Number((rates[rateIndex] / 0.9).toFixed(2));
        audioEl.play().catch(() => startNeuralFrom(currentIdx));
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
        syncUI();
      } else {
        startFrom(currentIdx);
      }
    };

    const pause = () => {
      if (state !== 'playing') return;
      if (mode === 'neural' && audioEl) {
        audioEl.pause();
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
      } else {
        cancelSpeech();
        releaseWakeLock();
      }
      state = 'paused';
      syncUI();
    };

    const stop = completed => {
      cancelSpeech();
      releaseWakeLock();
      if (audioEl) {
        audioEl.pause();
        try { audioEl.currentTime = 0; } catch { /* Ignore */ }
      }
      if ('mediaSession' in navigator) {
        try { navigator.mediaSession.playbackState = 'none'; } catch { /* Ignore */ }
      }
      if (completed) {
        track('audio-complete', {
          hour: hourName(),
          mode,
          ...(mode === 'neural' ? { voice: selectedVoice } : {}),
          rate: rates[rateIndex],
        });
      }
      state = 'idle';
      neuralLoading = false;
      currentIdx = 0;
      trackedSession = false;
      clearHighlight();
      syncUI();
    };

    audioToggle.addEventListener('click', () => {
      dismissHint();
      if (state === 'playing') pause();
      else if (state === 'paused') resumePlayback();
      else startFrom(0);
    });

    audioPrev.addEventListener('click', () => {
      if (currentIdx > 0) startFrom(currentIdx - 1);
    });

    audioNext.addEventListener('click', () => {
      if (currentIdx < activeQueueLength() - 1) startFrom(currentIdx + 1);
    });

    audioVoiceBtn?.addEventListener('click', () => {
      if (mode !== 'neural' || neuralVoices.length < 2) return;
      const nextIdx = (neuralVoices.indexOf(selectedVoice) + 1) % neuralVoices.length;
      selectedVoice = neuralVoices[nextIdx];
      try { localStorage.setItem('lh-audio-voice', selectedVoice); } catch { /* Ignore */ }
      syncVoiceButton();
      track('audio-voice', { hour: hourName(), voice: selectedVoice });
      const resumeAt = currentIdx;
      neuralMeta = null;
      if (state === 'playing') startNeuralFrom(resumeAt);
      else syncUI();
    });

    audioRate.addEventListener('click', () => {
      rateIndex = (rateIndex + 1) % rates.length;
      try { localStorage.setItem('lh-audio-rate', String(rates[rateIndex])); } catch { /* Ignore */ }
      syncRateButton();
      track('audio-rate', { hour: hourName(), mode, rate: rates[rateIndex] });
      if (mode === 'neural' && audioEl) {
        audioEl.playbackRate = Number((rates[rateIndex] / 0.9).toFixed(2));
      } else if (state === 'playing') {
        startFrom(currentIdx);
      }
    });

    audioStop.addEventListener('click', () => stop(false));

    audioBar.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        stop(false);
        audioToggle.focus();
      }
    });

    const speechElToIndex = new Map(speechQueue.map((item, i) => [item.el, i]));
    const indexForElement = target => {
      if (mode === 'neural' && neuralMeta?.segments) {
        return neuralMeta.segments.findIndex(seg => seg.el === target);
      }
      return speechElToIndex.has(target) ? speechElToIndex.get(target) : -1;
    };

    jumpAudioToElement = target => {
      if (state === 'idle') return;
      const idx = indexForElement(target);
      if (idx < 0) return;
      if (state === 'playing') startFrom(idx);
      else {
        currentIdx = idx;
        setHighlightedElement(target);
        if (mode === 'neural' && audioEl && neuralMeta?.segments?.[idx]) {
          audioEl.currentTime = neuralMeta.segments[idx].s;
        }
        syncUI();
      }
    };

    prayerBody.addEventListener('click', event => {
      if (state === 'idle') return;
      if (event.target.closest('a')) return;
      const target = event.target.closest('#cuerpo > p, #cuerpo > h2, #cuerpo > h3');
      if (!target) return;
      const idx = indexForElement(target);
      if (idx >= 0) startFrom(idx);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state === 'playing' && mode === 'speech') {
        acquireWakeLock();
      }
    });
    window.addEventListener('pagehide', () => stop(false));
    window.addEventListener('beforeunload', () => stop(false));

    // Check if user arrived via homepage/guide "Escuchar" CTA (?audio=1)
    const params = new URLSearchParams(location.search);
    const wantsAutoAudio = params.get('audio') === '1';
    if (wantsAutoAudio && history.replaceState) {
      params.delete('audio');
      const cleanUrl = location.pathname + (params.toString() ? `?${params}` : '') + location.hash;
      history.replaceState(null, '', cleanUrl);
    }

    const triggerAudioIntent = () => {
      dismissHint();
      if (mode === 'neural') {
        startFrom(0);
      } else if (speechQueue.length > 0) {
        // Web Speech requires a user gesture on most mobile browsers; open bar ready to tap
        state = 'paused';
        currentIdx = 0;
        syncUI();
        audioStatus.textContent = 'Listo para escuchar · pulsa ▶ Reanudar';
        audioToggle.focus({ preventScroll: true });
      }
    };

    // Probe monthly R2 audio manifest in background; upgrade to V2 Neural MP3 if available
    if (audioBase && route) {
      fetch(`${audioBase}/audio/${route.year}/${route.month}/manifest.json`)
        .then(r => (r.ok ? r.json() : null))
        .then(manifest => {
          const voices = manifest?.tracks?.[`${route.day}/${route.hour}`];
          if (Array.isArray(voices) && voices.length) {
            neuralVoices = voices;
            if (!selectedVoice || !neuralVoices.includes(selectedVoice)) {
              selectedVoice = neuralVoices.includes('em_alex') ? 'em_alex' : neuralVoices[0];
            }
            if (state === 'idle') {
              mode = 'neural';
              revealAudioControls();
              syncVoiceButton();
            }
          }
          if (wantsAutoAudio && state === 'idle') triggerAudioIntent();
        })
        .catch(() => {
          if (wantsAutoAudio && state === 'idle') triggerAudioIntent();
        });
    } else if (wantsAutoAudio) {
      triggerAudioIntent();
    }
  });
})();
