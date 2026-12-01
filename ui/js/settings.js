(function () {
  "use strict";

  const FX = () => window.MochyAudioFX;

  function defaultPrefs() {
    const lab = FX() ? FX().defaultAudioLabState() : {};
    return {
      audioLab: lab,
      playback: {
        pauseWhenMuted: false,
        saveLastState: true,
        keepShuffleOn: true,
        skipSilence: false,
        dontSkipOnFailure: false,
        skipTimeoutSec: 6
      },
      nowPlaying: {
        lyricsHighBloom: true
      },
      behaviour: {
        disableSettingDescriptions: false,
        offlineMode: false,
        translateLang: "vi"
      },
      onboardingCompleted: false,
      discordPromptCompleted: false,
      customisation: {
        coverRoundingPx: 18,
        blurEnabled: true,
        elementBlur: true,
        animationEnabled: true,
        animationSpeed: 1.0,
        transitionPreset: "ios",
        fontFamily: "Inter",
        fontWeight: 600,
        letterSpacing: -0.01
      },
      integrations: {
        discordEnabled: true,
        discordLinked: false,
        discordClientId: "1562099676591947876",
        discordProfile: null,
        listenBrainzEnabled: false,
        listenBrainzToken: "",
        listenBrainzUser: ""
      },
      playerStyle: {
        active: "flagship",
        posterVisualizer: true,
        showFormatBadge: true
      },
      experimental: {
        showStreamSourceToast: false
      }
    };
  }

  function deepMerge(target, patch) {
    if (!patch || typeof patch !== "object") return target;
    const out = Array.isArray(target) ? [...target] : { ...target };
    for (const k of Object.keys(patch)) {
      const pv = patch[k];
      const tv = out[k];
      if (pv && typeof pv === "object" && !Array.isArray(pv) && tv && typeof tv === "object" && !Array.isArray(tv)) {
        out[k] = deepMerge(tv, pv);
      } else if (pv !== undefined) {
        out[k] = pv;
      }
    }
    return out;
  }

  function ensurePrefsOnSettings(settings) {
    const def = defaultPrefs();
    settings.prefs = deepMerge(def, settings.prefs || {});
    if (!settings.prefs.integrations) settings.prefs.integrations = {};
    if (!settings.prefs._discordAutoMigrated) {
      settings.prefs.integrations.discordEnabled = true;
      settings.prefs._discordAutoMigrated = true;
    }
    if (!settings.prefs.integrations.discordClientId) {
      settings.prefs.integrations.discordClientId = "1562099676591947876";
    }
    if (settings.prefs.audioLab && "stage" in settings.prefs.audioLab) {
      delete settings.prefs.audioLab.stage;
    }
    const validStyles = new Set(["flagship", "classic", "poster", "lyrics"]);
    const ps = settings.prefs.playerStyle || (settings.prefs.playerStyle = { active: "flagship", posterVisualizer: true, showFormatBadge: true });
    if (!validStyles.has(ps.active)) ps.active = "flagship";
    if (ps.style && !validStyles.has(ps.style)) ps.style = "flagship";
    delete ps.ipodFinish;
    delete ps.bedsideFace;
    delete ps.videoVisualizer;
    return settings.prefs;
  }

  const CATEGORIES = [
    { id: "audio_lab", title: "Audio Lab", icon: "eq", sub: "EQ, FX Mixer, Liveprog, Meter" },
    { id: "playback", title: "Playback", icon: "play", sub: "Queue, loudness, MixIt, skip silence" },
    { id: "now_playing", title: "Now playing", icon: "lyrics", sub: "Player styles, lyrics glow & translation" },
    { id: "behaviour", title: "App behaviour", icon: "tune", sub: "Offline mode, explicit filter" },
    { id: "customisation", title: "Customisation", icon: "palette", sub: "Rounding, fonts, transitions, glass" },
    { id: "modules", title: "Modules", icon: "puzzle", sub: "Liquid Glass, themes & script modules", gapBefore: true },
    { id: "storage", title: "Storage", icon: "storage", sub: "Usage, downloads, cache, backup" },
    { id: "local", title: "Local music", icon: "folder", sub: "Music folders, rescan" },
    { id: "integrations", title: "Account & Integrations", icon: "puzzle", sub: "YouTube Music, Discord RPC, ListenBrainz" }
  ];

  const SEARCH_INDEX = [
    { cat: "audio_lab", sub: "equalizer", title: "Equalizer & AutoEQ", kw: "eq parametric 10 band autoeq preset bass treble preamp" },
    { cat: "audio_lab", sub: "fx", title: "Audio FX Mixer", kw: "reverb 8d spatial rotation speed stereo width balance compressor limiter speed pitch nightcore" },
    { cat: "audio_lab", sub: "liveprog", title: "Liveprog DSP Scripts", kw: "jamesdsp eel2 script tube warmth vinyl haas crystalizer sub bass" },
    { cat: "audio_lab", sub: "meter", title: "Loudness Meter & Spectrum", kw: "lufs vu meter true peak rms spectrum analyzer" },
    { cat: "audio_lab", sub: "quality", title: "Audio Quality", kw: "bitrate opus aac streaming tier" },
    { cat: "playback", title: "MixIt Custom Transition Editor", kw: "crossfade crossmix dj transition echo reverb backspin tape stop" },
    { cat: "playback", title: "Pause music when muted", kw: "volume zero auto pause" },
    { cat: "playback", title: "Save Player's last state", kw: "persistent queue session restore" },
    { cat: "playback", title: "Keep shuffle on", kw: "persistent shuffle across queues" },
    { cat: "playback", title: "Skip Silence", kw: "trim quiet gaps silence detector" },
    { cat: "playback", title: "Even out songs", kw: "normalize normalise loudness volume level replaygain" },
    { cat: "now_playing", title: "Player Styles Studio (4 Styles)", kw: "flagship classic poster lyrics" },
    { cat: "now_playing", title: "Lyrics text size, blur, glow & translation", kw: "blur glow bloom size translate" },
    { cat: "behaviour", title: "Offline Mode", kw: "offline downloads local tracks" },
    { cat: "behaviour", title: "Hide explicit songs on Home", kw: "explicit clean filter" },
    { cat: "customisation", title: "Cover rounding & Typeface (Font Customizer)", kw: "corner radius px typeface font family typography display weight letter spacing tracking" },
    { cat: "customisation", title: "Animation speed & Transition curves", kw: "spring bezier speed glass blur motion ambient" },
    { cat: "modules", title: "Look & Script Modules (Liquid Glass)", kw: "liquid glass oled sakura cyber zip manifest theme" },
    { cat: "storage", title: "Storage breakdown & clear cache", kw: "cache clear usage backup json" },
    { cat: "local", title: "Local music folders & Rescan", kw: "flac mp3 wav shared folders" },
    { cat: "integrations", title: "YouTube Music Account, Discord RPC & ListenBrainz", kw: "youtube google login sign in discord rpc spotify status scrobble listenbrainz lyrics provider diagnostics" }
  ];

  const UI_ICONS = {
    search: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2" stroke-linecap="round"/></svg>`,
    eq: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="4" x2="5" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/><line x1="19" y1="4" x2="19" y2="20"/><circle cx="5" cy="9" r="2.2" fill="currentColor"/><circle cx="12" cy="15" r="2.2" fill="currentColor"/><circle cx="19" cy="8" r="2.2" fill="currentColor"/></svg>`,
    play: `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7.5 5.2c0-1 1.1-1.6 2-1.1l10.2 6.8c.8.5.8 1.7 0 2.2L9.5 19.9c-.9.5-2-.1-2-1.1V5.2z"/></svg>`,
    lyrics: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>`,
    tune: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M3 12h3M18 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>`,
    palette: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="9.5" cy="9.5" r="1" fill="currentColor"/><circle cx="14.5" cy="9.5" r="1" fill="currentColor"/><circle cx="9" cy="14" r="1" fill="currentColor"/></svg>`,
    storage: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="6.5" rx="2"/><rect x="3" y="13.5" width="18" height="6.5" rx="2"/><circle cx="7" cy="7.25" r="1" fill="currentColor"/><circle cx="7" cy="16.75" r="1" fill="currentColor"/></svg>`,
    devices: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="15" height="11" rx="2"/><rect x="14" y="10" width="8" height="11" rx="1.8"/><line x1="6" y1="19" x2="11" y2="19"/></svg>`,
    folder: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="11" cy="14.5" r="1.8"/><path d="M12.8 14.5V10l2.7-.8"/></svg>`,
    puzzle: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L14.4 8.6L21 11L14.4 13.4L12 20L9.6 13.4L3 11L9.6 8.6L12 2Z"/></svg>`,
    arrowLeft: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>`,
    close: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`,
    closeThin: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`
  };

  const ROW_GLYPHS = {
    volumeOff: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>',
    volume: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
    skip: '<path d="m5 4 10 8-10 8z"/><path d="M19 5v14"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
    wave: '<path d="M2 12h3l3-7 4 14 3-9 2 2h5"/>',
    textSize: '<path d="M4 7V5h10v2M9 5v14M7 19h4M14 13v-2h7v2M17.5 11v8M16 19h3"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    glow: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
    data: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    explicit: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M14 8h-4v8h4M10 12h3"/>',
    lines: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    corner: '<path d="M4 20V10a6 6 0 0 1 6-6h10"/>',
    slides: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M19 8v8M22 10v4"/>',
    palette: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="9.5" r="1"/><circle cx="14.5" cy="9.5" r="1"/><circle cx="9" cy="14" r="1"/>',
    glass: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M7 17 17 7"/>',
    motion: '<path d="M5 12h9M9 7h11M7 17h8"/>',
    bars: '<path d="M6 18v-6M12 18V6M18 18v-9"/>',
    laptop: '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'
  };

  const ROW_ICONS = {
    "aq-stream": "bars",
    "aq-hq-toggle": "wave",
    "pb-pause-mute": "volumeOff",
    "pb-even-out": "volume",
    "pb-save-state": "restore",
    "pb-keep-shuffle": "shuffle",
    "pb-skip-silence": "skip",
    "pb-dont-skip": "skip",
    "pb-skip-timeout": "timer",
    "np-lyr-size": "textSize",
    "np-lyr-blur": "drop",
    "np-lyr-glow": "glow",
    "bh-datasaver": "data",
    "bh-hide-explicit": "explicit",
    "bh-no-desc": "lines",
    "cu-rounding": "corner",
    "cu-hero-auto": "slides",
    "cu-anim-bg": "palette",
    "cu-blur": "glass",
    "cu-el-blur": "drop",
    "cu-anim": "motion",
    "ex-stream-toast": "bell"
  };

  function rowIconHtml(id) {
    const glyph = ROW_GLYPHS[ROW_ICONS[id]];
    if (!glyph) return "";
    return `<span class="ms-row-icon"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${glyph}</svg></span>`;
  }

  let modalState = {
    host: null,
    open: false,
    hideTimer: 0,
    category: "audio_lab",
    audioLabSub: null,
    eqTab: "graph",
    selectedEqNode: 0,
    searchQuery: "",
    autoEqQuery: "",
    remoteAutoEqList: null,
    remoteAutoEqLoading: false,
    storageStats: null,
    diagnosticsInfo: ""
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatBytes(b) {
    const n = Number(b || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function eqCurveSvgPath(eqState, width, height, paddingY = 8) {
    if (!FX()) return "";
    const pts = [];
    const steps = 64;
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * width;
      const f = Math.pow(10, minLog + ((maxLog - minLog) * i) / steps);
      const db = Math.max(-13, Math.min(13, FX().combinedEqResponseDb(eqState, f)));
      const y = height / 2 - (db / 13) * (height / 2 - paddingY);
      pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(" ");
  }

  function eqMiniHubCardSvg(eq) {
    const d = eqCurveSvgPath(eq, 220, 62, 10);
    const col = eq.enabled ? "#ffffff" : "rgba(255,255,255,0.34)";
    return `
      <svg viewBox="0 0 220 62" width="100%" height="58" style="display:block;">
        <line x1="0" y1="31" x2="220" y2="31" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 3"/>
        <path d="${d}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }

  function toggleRowHtml(id, title, desc, checked, hideDesc) {
    return `
      <div class="ms-row" data-setting-row="${esc(id)}">
        ${rowIconHtml(id)}
        <div class="ms-row-text">
          <div class="ms-row-title">${esc(title)}</div>
          ${!hideDesc && desc ? `<div class="ms-row-desc" title="${esc(desc)}">${esc(desc)}</div>` : ""}
        </div>
        <button class="toggle-switch ${checked ? "on" : ""}" id="${esc(id)}" aria-pressed="${checked ? "true" : "false"}"></button>
      </div>`;
  }

  function sliderRowHtml(id, title, desc, valText, { min, max, step = 1, value }, hideDesc) {
    const numMin = Number(min);
    const numMax = Number(max);
    const numVal = Number(value);
    const pct = numMax > numMin ? Math.max(0, Math.min(100, ((numVal - numMin) / (numMax - numMin)) * 100)) : 0;
    return `
      <div class="ms-row ms-row-col">
        <div class="ms-row-head">
          ${rowIconHtml(id)}
          <div class="ms-row-text">
            <div class="ms-row-title">${esc(title)}</div>
            ${!hideDesc && desc ? `<div class="ms-row-desc" title="${esc(desc)}">${esc(desc)}</div>` : ""}
          </div>
          <span class="ms-val-pill" id="${esc(id)}-val">${esc(valText)}</span>
        </div>
        <div class="ms-slider-wrap" style="--val-num:${pct.toFixed(2)};">
          <span class="ms-slider-bubble" id="${esc(id)}-bubble">${esc(valText)}</span>
          <input class="ms-slider" type="range" id="${esc(id)}" min="${min}" max="${max}" step="${step}" value="${value}" style="--val-pct:${pct.toFixed(2)}%;" />
        </div>
      </div>`;
  }

  const selectOptionsMap = new Map();
  let activeSelectClose = null;

  function closeCustomSelect(immediate = false) {
    if (activeSelectClose) {
      const fn = activeSelectClose;
      activeSelectClose = null;
      fn(immediate);
    }
  }

  function selectRowHtml(id, title, desc, options, currentVal, hideDesc, opts = {}) {
    selectOptionsMap.set(id, { options, isFont: !!opts.isFont });
    const activeOpt = options.find(([v]) => v === currentVal) || options[0] || ["", ""];
    const fontStyle = opts.isFont ? ` style="font-family:'${esc(activeOpt[0])}',sans-serif;"` : "";
    return `
      <div class="ms-row">
        ${rowIconHtml(id)}
        <div class="ms-row-text">
          <div class="ms-row-title">${esc(title)}</div>
          ${!hideDesc && desc ? `<div class="ms-row-desc" title="${esc(desc)}">${esc(desc)}</div>` : ""}
        </div>
        <button type="button" class="ms-select ms-cselect-btn" id="${esc(id)}" data-value="${esc(activeOpt[0])}" aria-haspopup="listbox" aria-expanded="false"${fontStyle}>
          <span class="ms-cselect-label">${esc(activeOpt[1])}</span>
          <svg class="ms-cselect-chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
      </div>`;
  }

  function ensureSettingsShell(host, ctx) {
    if (host.querySelector("#ms-right-pane")) return;
    host.innerHTML = `
      <aside class="sp-list">
        <h1 class="page-title" id="sp-title">Settings</h1>
        <label class="pill-field" id="ms-search-wrap" for="ms-search-input">
          <span class="pill-field-lead" aria-hidden="true">${UI_ICONS.search}</span>
          <input type="text" id="ms-search-input" tabindex="0" aria-label="Search settings" placeholder="Search settings" value="${esc(modalState.searchQuery)}" autocomplete="off" spellcheck="false" />
          <button type="button" class="pill-field-clear ${modalState.searchQuery ? "" : "hidden"}" id="ms-search-clear" title="Clear">${UI_ICONS.close}</button>
        </label>
        <div class="sp-list-body" id="sp-list-body">${listBodyHtml()}</div>
      </aside>
      <div class="sp-divider"></div>
      <main class="ms-right-pane" id="ms-right-pane"></main>
      <button type="button" class="sp-close" id="sp-close" title="Close (Esc)" aria-label="Close settings">${UI_ICONS.closeThin}</button>
    `;

    const searchWrap = host.querySelector("#ms-search-wrap");
    const searchInput = host.querySelector("#ms-search-input");
    const clrSearch = host.querySelector("#ms-search-clear");
    if (searchWrap && searchInput) {
      searchWrap.onmousedown = (e) => {
        if (e.target.closest("#ms-search-clear")) return;
        if (e.target !== searchInput) {
          e.preventDefault();
          searchInput.focus();
        }
      };
      searchWrap.onclick = (e) => {
        if (e.target.closest("#ms-search-clear")) return;
        if (document.activeElement !== searchInput) searchInput.focus();
      };
      searchInput.oninput = () => {
        modalState.searchQuery = searchInput.value;
        clrSearch?.classList.toggle("hidden", !searchInput.value);
        refreshListBody(host, ctx);
      };
      searchInput.onkeydown = (e) => {
        if (e.key !== "Escape" || !searchInput.value) return;
        e.stopPropagation();
        searchInput.value = "";
        searchInput.oninput();
      };
    }
    if (clrSearch && searchInput) {
      clrSearch.onclick = (e) => {
        e.stopPropagation();
        searchInput.value = "";
        searchInput.oninput();
        searchInput.focus();
      };
    }
    host.querySelector("#sp-close").onclick = closeSettings;
    bindListBody(host, ctx);
  }

  function syncActiveCategoryPill(host, animate = true) {
    const body = host?.querySelector("#sp-list-body");
    if (!body) return;
    let pill = body.querySelector("#sp-active-pill");
    const sel = body.querySelector(".sp-bubble.selected");
    if (!sel) {
      if (pill) pill.style.opacity = "0";
      return;
    }
    if (!pill) {
      pill = document.createElement("div");
      pill.id = "sp-active-pill";
      pill.className = "sp-active-pill";
      body.prepend(pill);
    }
    if (!animate || motionIsReduced()) pill.classList.add("no-trans");
    else pill.classList.remove("no-trans");
    pill.style.opacity = "1";
    pill.style.height = `${sel.offsetHeight}px`;
    pill.style.transform = `translate3d(0, ${sel.offsetTop}px, 0)`;
    if (!animate) {
      void pill.offsetWidth;
      pill.classList.remove("no-trans");
    }
  }

  function animateSettingsRightPane(pane, dir = 1) {
    if (!pane || motionIsReduced()) return;
    pane.classList.remove("ms-pane-enter-up", "ms-pane-enter-down", "ms-pane-enter-sub");
    void pane.offsetWidth;
    const cls = dir === 0 ? "ms-pane-enter-sub" : dir > 0 ? "ms-pane-enter-up" : "ms-pane-enter-down";
    pane.classList.add(cls);
  }

  function renderSettingsPage(ctx, { animateSwitch = false, switchDir = 1 } = {}) {
    const host = modalState.host;
    if (!host) return;

    const settings = ctx.getSettings();
    const prefs = ensurePrefsOnSettings(settings);
    const hideDesc = !!prefs.behaviour.disableSettingDescriptions;

    ensureSettingsShell(host, ctx);

    const pageKey = `${modalState.category}/${modalState.audioLabSub || ""}`;
    const prevKey = host._pageKey;
    const keepPage = prevKey === pageKey;
    const pane = host.querySelector("#ms-right-pane");
    const pageTop = keepPage ? pane?.scrollTop || 0 : 0;
    host._pageKey = pageKey;

    const listBody = host.querySelector("#sp-list-body");
    if (listBody) {
      if (!modalState.searchQuery.trim() && listBody.querySelector("[data-hit-cat]")) {
        listBody.innerHTML = listBodyHtml();
        bindListBody(host, ctx);
        const inp = host.querySelector("#ms-search-input");
        const clr = host.querySelector("#ms-search-clear");
        if (inp) inp.value = "";
        if (clr) clr.classList.add("hidden");
      }
      listBody.querySelectorAll(".sp-bubble[data-ms-cat]").forEach((b) => {
        const isSel = b.dataset.msCat === modalState.category;
        const wasSel = b.classList.contains("selected");
        b.classList.toggle("selected", isSel);
        if (isSel && !wasSel && !motionIsReduced()) {
          b.classList.remove("just-picked");
          void b.offsetWidth;
          b.classList.add("just-picked");
        }
      });
      requestAnimationFrame(() => syncActiveCategoryPill(host, !!prevKey));
    }

    if (pane) {
      pane.innerHTML = renderCategoryHtml(modalState.category, settings, prefs, hideDesc, ctx);
      pane.scrollTop = pageTop;
      if (!keepPage && (animateSwitch || prevKey)) {
        animateSettingsRightPane(pane, switchDir);
      }
    }

    bindSettingsEvents(host, ctx);
  }

  function listBodyHtml() {
    const q = modalState.searchQuery.trim();
    if (!q) {
      return CATEGORIES.map(
        (c) => `
        <button class="sp-bubble ${modalState.category === c.id ? "selected" : ""} ${c.gapBefore ? "gap-before" : ""}" data-ms-cat="${esc(c.id)}">
          <span class="sp-bubble-icon">${UI_ICONS[c.icon]}</span>
          <span class="sp-bubble-title">${esc(c.title)}</span>
        </button>`
      ).join("");
    }
    const needle = q.toLowerCase();
    const hits = SEARCH_INDEX.filter(
      (item) => item.title.toLowerCase().includes(needle) || item.kw.toLowerCase().includes(needle) || item.cat.toLowerCase().includes(needle)
    );
    if (!hits.length) return `<div class="ms-empty">Nothing matches "${esc(q)}".</div>`;
    return hits
      .map((h) => {
        const cat = CATEGORIES.find((c) => c.id === h.cat);
        return `
          <button class="sp-bubble hit" data-hit-cat="${esc(h.cat)}" data-hit-sub="${esc(h.sub || "")}">
            <span class="sp-bubble-icon small">${UI_ICONS.tune}</span>
            <span class="sp-bubble-text">
              <span class="sp-bubble-title">${esc(h.title)}</span>
              <span class="sp-bubble-page">${esc(cat?.title || h.cat)}</span>
            </span>
          </button>`;
      })
      .join("");
  }

  function renderCategoryHtml(cat, settings, prefs, hideDesc, ctx) {
    switch (cat) {
      case "audio_lab":
        if (modalState.audioLabSub === "equalizer") return renderEqualizerHtml(prefs, hideDesc);
        if (modalState.audioLabSub === "fx") return renderAudioFxMixerHtml(prefs, hideDesc);
        if (modalState.audioLabSub === "liveprog") return renderLiveprogHtml(prefs, hideDesc);
        if (modalState.audioLabSub === "meter") return renderLoudnessMeterHtml();
        if (modalState.audioLabSub === "quality") return renderAudioQualityHtml(settings, prefs, hideDesc);
        return renderAudioLabHubHtml(settings, prefs);
      case "playback":
        return renderPlaybackHtml(settings, prefs, hideDesc);
      case "now_playing":
        return renderNowPlayingHtml(settings, prefs, hideDesc);
      case "behaviour":
        return renderBehaviourHtml(settings, prefs, hideDesc);
      case "customisation":
        return renderCustomisationHtml(settings, prefs, hideDesc);
      case "modules":
        return renderModulesHtml(ctx);
      case "storage":
        return renderStorageHtml(settings, prefs, hideDesc);
      case "local":
        return renderLocalMusicHtml(settings);
      case "integrations":
        return renderIntegrationsHtml(settings, prefs, hideDesc, ctx);
      default:
        return "";
    }
  }

  function renderAudioLabHubHtml(settings, prefs) {
    const lab = prefs.audioLab;
    const fx = lab.fx || {};
    const lp = lab.liveprog || {};
    const cf = lab.crossfade || {};
    const presetObj =
      FX()?.EQ_PRESETS.find((p) => p.id === lab.eq.presetId) ||
      (lab.presets || []).find((p) => p.id === lab.eq.presetId);
    const eqStatus = !lab.eq.enabled ? "OFF" : presetObj ? presetObj.name.toUpperCase() : "CUSTOM";
    const fxActiveCount = [fx.reverbEnabled, fx.eightDEnabled, fx.compressorEnabled, Math.abs(fx.bassBoostDb || 0) > 0.1, Math.abs(fx.trebleBoostDb || 0) > 0.1, Math.abs((fx.speed || 1) - 1) > 0.01].filter(Boolean).length;
    const quality = settings.audioQuality || lab.quality.stream;
    const qLabel = { auto: "YOUTUBE · AUTO", high: "YOUTUBE · HIGH OPUS", medium: "YOUTUBE · MEDIUM AAC", low: "YOUTUBE · LOW BITRATE" }[quality] || "YOUTUBE · AUTO";

    return `
      <div class="ms-pane-head">
        <div>
          <h3 class="ms-pane-title">Audio <span style="opacity:0.58;">Lab</span></h3>
          <div class="ms-row-desc">Parametric EQ, FX Mixer, Liveprog EEL2 scripts, Loudness Meter & MixIt</div>
        </div>
      </div>

      <div class="alab-hub-grid-2">
        <button class="alab-card big ${lab.eq.enabled ? "active" : ""}" data-alab-sub="equalizer">
          <div class="alab-card-top">
            <span class="alab-status-pill"><i class="alab-dot ${lab.eq.enabled ? "on" : ""}"></i>${esc(eqStatus)}</span>
          </div>
          <div class="alab-card-title big">Equalizer</div>
          <div class="alab-card-sub">${lab.eq.correction && lab.eq.correctionEnabled ? esc(lab.eq.correction.model) : "16-node Parametric & AutoEQ"}</div>
          <div class="alab-sketch">${eqMiniHubCardSvg(lab.eq)}</div>
        </button>

        <button class="alab-card big ${fxActiveCount ? "active" : ""}" data-alab-sub="fx">
          <div class="alab-card-top">
            <span class="alab-status-pill"><i class="alab-dot ${fxActiveCount ? "on" : ""}"></i>${fxActiveCount ? `${fxActiveCount} ACTIVE` : "ALL OFF"}</span>
          </div>
          <div class="alab-card-title big">Audio Effect</div>
          <div class="alab-card-sub">Reverb, 8D Spatial, Stereo Width, Speed & Pitch</div>
          <div class="alab-watermark-fx">FX</div>
        </button>

        <button class="alab-card ${lp.enabled ? "active" : ""}" data-alab-sub="liveprog">
          <div class="alab-card-top">
            <span class="alab-status-pill"><i class="alab-dot ${lp.enabled ? "on" : ""}"></i>${lp.enabled ? "RUNNING" : "OFF"}</span>
          </div>
          <div class="alab-card-title">Liveprog DSP</div>
          <div class="alab-card-sub">JamesDSP EEL2-style audio scripts</div>
        </button>

        <button class="alab-card" data-alab-sub="meter">
          <div class="alab-card-top">
            <span class="alab-status-pill"><i class="alab-dot on"></i>LIVE</span>
          </div>
          <div class="alab-card-title">Loudness Meter</div>
          <div class="alab-card-sub">Real-time LUFS, True Peak & FFT spectrum</div>
        </button>

        <button class="alab-card wide ${cf.enabled ? "active" : ""}" id="alab-open-mixit">
          <div>
            <div class="alab-card-top" style="margin-bottom:6px;">
              <span class="alab-status-pill"><i class="alab-dot ${cf.enabled ? "on" : ""}"></i>${cf.enabled ? `${cf.durationSec || 4.5}S` : "OFF"}</span>
            </div>
            <div class="alab-card-title">MixIt Transitions</div>
            <div class="alab-card-sub">${esc(cf.outgoingEffect || "CROSSFADE")} → ${esc(cf.incomingEffect || "CROSSFADE")}</div>
          </div>
          <span style="opacity:0.55;font-size:18px;">›</span>
        </button>

        <button class="alab-card wide" data-alab-sub="quality">
          <div>
            <div class="alab-card-title">Audio Quality</div>
            <div class="alab-card-sub">${esc(qLabel)}</div>
          </div>
          <div class="alab-wave-glyph"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        </button>
      </div>`;
  }

  function renderAudioFxMixerHtml(prefs, hideDesc) {
    const fx = prefs.audioLab.fx || {};
    const revPresets = FX()?.REVERB_PRESETS || [];
    return `
      ${renderSubHeadHtml("Audio FX Mixer", "audio_lab", `<button class="ms-mini-btn" id="fx-reset-all">Reset FX</button>`)}

      <div class="ms-section-title">Tone & Spatial</div>
      <div class="ms-card-group">
        ${sliderRowHtml("fx-bass", "Bass Boost", "Low-shelf punch at 85 Hz", `${(fx.bassBoostDb || 0) > 0 ? "+" : ""}${Number(fx.bassBoostDb || 0).toFixed(1)} dB`, { min: -12, max: 12, step: 0.5, value: fx.bassBoostDb || 0 }, hideDesc)}
        ${sliderRowHtml("fx-treble", "Treble Enhancer", "Air & clarity shelf at 10 kHz", `${(fx.trebleBoostDb || 0) > 0 ? "+" : ""}${Number(fx.trebleBoostDb || 0).toFixed(1)} dB`, { min: -12, max: 12, step: 0.5, value: fx.trebleBoostDb || 0 }, hideDesc)}
        ${sliderRowHtml("fx-width", "Stereo Width (M/S)", "0% Mono · 100% Natural · 200% Wide", `${Math.round((fx.stereoWidth ?? 1) * 100)}%`, { min: 0, max: 2, step: 0.05, value: fx.stereoWidth ?? 1 }, hideDesc)}
        ${sliderRowHtml("fx-balance", "L / R Balance", "Shift stereo center left or right", Math.abs(fx.balance || 0) < 0.03 ? "Center" : (fx.balance < 0 ? `L ${Math.round(-fx.balance * 100)}%` : `R ${Math.round(fx.balance * 100)}%`), { min: -1, max: 1, step: 0.05, value: fx.balance || 0 }, hideDesc)}
      </div>

      <div class="ms-section-title">Algorithmic Reverb</div>
      <div class="ms-card-group">
        ${toggleRowHtml("fx-reverb-on", "Convolver Reverb", "Lush acoustic space simulation", !!fx.reverbEnabled, hideDesc)}
        <div class="ms-chip-scroll" style="padding:6px 0;">
          ${revPresets.map((p) => `<button class="ms-chip ${fx.reverbPreset === p.id ? "active" : ""}" data-rev-preset="${p.id}">${esc(p.name)}</button>`).join("")}
        </div>
        ${sliderRowHtml("fx-reverb-wet", "Reverb Mix (Wet)", "How much reverberated tail blends in", `${Math.round((fx.reverbWet ?? 0.32) * 100)}%`, { min: 0, max: 0.85, step: 0.02, value: fx.reverbWet ?? 0.32 }, hideDesc)}
        ${sliderRowHtml("fx-reverb-decay", "Room Decay", "Length of the acoustic tail", `${Number(fx.reverbDecay ?? 2.4).toFixed(1)} s`, { min: 0.4, max: 6.0, step: 0.2, value: fx.reverbDecay ?? 2.4 }, hideDesc)}
      </div>

      <div class="ms-section-title">8D Rotating Audio & Dynamics</div>
      <div class="ms-card-group">
        ${toggleRowHtml("fx-8d-on", "8D Spatial Audio", "Smoothly orbits the soundstage around your head", !!fx.eightDEnabled, hideDesc)}
        ${sliderRowHtml("fx-8d-speed", "8D Rotation Speed", "Cycles per second", `${Number(fx.eightDSpeed ?? 0.14).toFixed(2)} Hz`, { min: 0.04, max: 0.5, step: 0.01, value: fx.eightDSpeed ?? 0.14 }, hideDesc)}
        ${toggleRowHtml("fx-comp-on", "Dynamics Compressor", "Tightens punch & brings out quiet details", !!fx.compressorEnabled, hideDesc)}
        ${toggleRowHtml("fx-lim-on", "True Peak Limiter", "Prevents harsh digital clipping on boosts", fx.limiterEnabled !== false, hideDesc)}
      </div>

      <div class="ms-section-title">Playback Speed & Pitch (Slowed + Reverb / Nightcore)</div>
      <div class="ms-card-group">
        ${sliderRowHtml("fx-speed", "Playback Speed", "Adjust tempo smoothly from 0.50× to 2.00×", `${Number(fx.speed ?? 1.0).toFixed(2)}×`, { min: 0.5, max: 2.0, step: 0.05, value: fx.speed ?? 1.0 }, hideDesc)}
        ${toggleRowHtml("fx-preserve-pitch", "Preserve Pitch", "Turn off for authentic Slowed + Reverb or Nightcore pitch shift", fx.preservePitch !== false, hideDesc)}
      </div>`;
  }

  function renderLiveprogHtml(prefs, hideDesc) {
    const lp = prefs.audioLab.liveprog || {};
    const scripts = FX()?.LIVEPROG_SCRIPTS || [];
    const code = lp.customCode || scripts[0]?.code || "";
    const parsed = FX()?.parseLiveprogScript(code) || { description: "", knobs: [] };
    const vals = lp.values || {};

    return `
      ${renderSubHeadHtml("Liveprog DSP (EEL2)", "audio_lab", `<button class="toggle-switch ${lp.enabled ? "on" : ""}" id="lp-enable"></button>`)}
      <div class="ms-chip-scroll">
        ${scripts.map((s) => `<button class="ms-chip ${lp.scriptId === s.id ? "active" : ""}" data-lp-script="${s.id}">${esc(s.name)}</button>`).join("")}
      </div>
      ${parsed.description ? `<div class="ms-row-desc" style="margin:6px 2px 10px;">${esc(parsed.description)}</div>` : ""}

      <div class="ms-card-group">
        ${parsed.knobs.length
          ? parsed.knobs.map((k) => {
              const v = vals[k.variable] ?? k.default;
              return sliderRowHtml(`lp-knob-${k.variable}`, k.name, `EEL2 var: ${k.variable}`, Number(v).toFixed(2), { min: k.min, max: k.max, step: k.step, value: v }, hideDesc);
            }).join("")
          : `<div class="ms-row-desc">Declare parameters above @init (e.g. drive:0.35&lt;0,1,0.01&gt;Drive) to auto-generate sliders.</div>`}
      </div>

      <div class="ms-section-title">EEL2 Script Editor</div>
      <div class="ms-card-group">
        <textarea class="ms-textarea code" id="lp-code-editor" rows="9" spellcheck="false">${esc(code)}</textarea>
        <div class="ms-btn-row" style="margin-top:8px;">
          <button class="ms-action-btn primary" id="lp-apply-code">Compile & Apply Script</button>
        </div>
      </div>`;
  }

  function renderLoudnessMeterHtml() {
    return `
      ${renderSubHeadHtml("Loudness Meter", "audio_lab")}
      <div class="meter-grid">
        <div class="meter-stat"><span>Momentary</span><strong id="m-lufs-m">-∞</strong><em>LUFS</em></div>
        <div class="meter-stat"><span>Short-Term</span><strong id="m-lufs-s">-∞</strong><em>LUFS</em></div>
        <div class="meter-stat"><span>True Peak</span><strong id="m-peak">-∞</strong><em>dBTP</em></div>
      </div>
      <div class="ms-card-group" style="margin-top:12px;">
        <div class="vu-row"><span>L</span><div class="vu-track"><div class="vu-fill" id="vu-bar-l"></div></div><em id="vu-val-l">-60 dB</em></div>
        <div class="vu-row"><span>R</span><div class="vu-track"><div class="vu-fill" id="vu-bar-r"></div></div><em id="vu-val-r">-60 dB</em></div>
      </div>
      <div class="ms-section-title">Real-Time Frequency Spectrum (20 Hz – 20 kHz)</div>
      <div class="ms-card-group">
        <canvas id="meter-fft-canvas" class="meter-fft-canvas"></canvas>
      </div>`;
  }

  function renderSubHeadHtml(title, backTarget, extraHtml = "") {
    return `
      <div class="ms-pane-head sub">
        <div class="ms-sub-left">
          <button class="ms-back-pill" data-ms-back="${esc(backTarget)}">${UI_ICONS.arrowLeft}<span>Audio Lab</span></button>
          <h3 class="ms-pane-title">${esc(title)}</h3>
        </div>
        <div class="ms-sub-actions">${extraHtml}</div>
      </div>`;
  }

  function renderEqualizerHtml(prefs, hideDesc) {
    const eq = prefs.audioLab.eq;
    const headroom = FX().computeAutoHeadroomDb(eq);
    const effectivePreamp = ((eq.preamp || 0) + (eq.autoPreamp ? headroom : 0)).toFixed(1);
    const nodes = eq.nodes || FX().flatNodes();
    const selIdx = Math.max(0, Math.min(nodes.length - 1, modalState.selectedEqNode));
    const selNode = nodes[selIdx] || nodes[0];

    const headerRight = `
      <button class="ms-mini-btn" id="eq-reset-btn">Reset</button>
      <button class="ms-mini-btn" id="eq-save-btn">Save</button>
      <button class="toggle-switch ${eq.enabled ? "on" : ""}" id="eq-master-toggle"></button>`;

    const presetChips = `
      <div class="ms-chip-scroll">
        ${(prefs.audioLab.presets || [])
          .map(
            (p) => `
          <div class="ms-chip-wrap">
            <button class="ms-chip ${eq.presetId === p.id ? "active" : ""}" data-eq-user-preset="${esc(p.id)}">${esc(p.name)}</button>
            <button class="ms-chip-del" data-eq-del-preset="${esc(p.id)}" title="Delete">×</button>
          </div>`
          )
          .join("")}
        ${eq.presetId == null ? `<button class="ms-chip active" disabled>Custom</button>` : ""}
        ${FX().EQ_PRESETS.map(
          (p) => `<button class="ms-chip ${eq.presetId === p.id ? "active" : ""}" data-eq-preset="${esc(p.id)}">${esc(p.name)}</button>`
        ).join("")}
      </div>`;

    let bodyHtml = "";
    if (modalState.eqTab === "graph") {
      const W = 540, H = 190, PAD_Y = 18;
      const minLog = Math.log10(20), maxLog = Math.log10(20000);
      const fToX = (f) => ((Math.log10(Math.max(20, Math.min(20000, f))) - minLog) / (maxLog - minLog)) * W;
      const dbToY = (db) => H / 2 - (Math.max(-13, Math.min(13, db)) / 13) * (H / 2 - PAD_Y);
      const gridFreqs = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
      const pathD = eqCurveSvgPath(eq, W, H, PAD_Y);
      const areaD = `${pathD} L${W},${H / 2} L0,${H / 2} Z`;

      bodyHtml = `
        <div class="eq-graph-card">
          <div class="eq-graph-toolbar">
            <span>20 Hz – 20 kHz Parametric Curve (${nodes.length}/16 nodes)</span>
            <button class="ms-mini-btn" id="eq-add-node-btn" ${nodes.length >= 16 ? "disabled" : ""}>+ Add node</button>
          </div>
          <svg class="eq-graph-svg" id="eq-graph-svg" viewBox="0 0 ${W} ${H}">
            <defs>
              <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="rgba(255,255,255,0.22)"/>
                <stop offset="100%" stop-color="rgba(255,255,255,0.02)"/>
              </linearGradient>
            </defs>
            ${gridFreqs
              .map((f) => {
                const x = fToX(f).toFixed(1);
                return `<line x1="${x}" y1="6" x2="${x}" y2="${H - 18}" stroke="rgba(255,255,255,0.06)"/>
                        <text x="${x}" y="${H - 4}" text-anchor="middle" fill="rgba(255,255,255,0.38)" font-size="9">${f >= 1000 ? `${f / 1000}k` : f}</text>`;
              })
              .join("")}
            ${[-12, -6, 0, 6, 12]
              .map((db) => `<line x1="0" y1="${dbToY(db).toFixed(1)}" x2="${W}" y2="${dbToY(db).toFixed(1)}" stroke="rgba(255,255,255,${db === 0 ? "0.18" : "0.06"})"/>`)
              .join("")}
            <path d="${areaD}" fill="url(#eqFill)"/>
            <path d="${pathD}" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
            ${nodes
              .map((n, i) => {
                const cx = fToX(n.freq).toFixed(1);
                const cy = dbToY(n.gain).toFixed(1);
                const active = i === selIdx;
                return `<circle class="eq-node-dot ${active ? "selected" : ""} ${n.enabled === false ? "muted" : ""}" data-eq-node="${i}" cx="${cx}" cy="${cy}" r="${active ? 7 : 5}" />`;
              })
              .join("")}
          </svg>
        </div>

        <div class="ms-card-group">
          <div class="ms-node-pills">
            ${nodes
              .map(
                (n, i) => `
              <button class="ms-node-pill ${i === selIdx ? "active" : ""}" data-eq-sel="${i}">
                #${i + 1} · ${n.freq >= 1000 ? `${(n.freq / 1000).toFixed(1)}k` : Math.round(n.freq)}
              </button>`
              )
              .join("")}
          </div>
          ${
            selNode
              ? `
            <div class="ms-filter-chips">
              ${[
                ["LSC", "Low shelf"],
                ["PK", "Peak"],
                ["HSC", "High shelf"]
              ]
                .map(([t, lbl]) => `<button class="ms-chip ${selNode.type === t ? "active" : ""}" data-eq-type="${t}">${lbl}</button>`)
                .join("")}
              <button class="toggle-switch ${selNode.enabled !== false ? "on" : ""}" id="eq-node-enable" title="Enable node"></button>
              ${nodes.length > 1 ? `<button class="ms-mini-btn danger" id="eq-remove-node-btn">Remove</button>` : ""}
            </div>
            ${sliderRowHtml("eq-node-gain", "Gain", "Boost or cut for this node", `${selNode.gain > 0 ? "+" : ""}${Number(selNode.gain).toFixed(1)} dB`, { min: -12, max: 12, step: 0.1, value: selNode.gain }, hideDesc)}
            ${sliderRowHtml("eq-node-freq", "Frequency", "Center / corner frequency", `${Math.round(selNode.freq)} Hz`, { min: Math.log10(20).toFixed(3), max: Math.log10(20000).toFixed(3), step: 0.005, value: Math.log10(Math.max(20, selNode.freq)).toFixed(3) }, hideDesc)}
            ${sliderRowHtml("eq-node-q", "Q factor", "Bandwidth sharpness", `${Number(selNode.q).toFixed(2)}`, { min: -1, max: 1, step: 0.01, value: Math.log10(Math.max(0.1, selNode.q)).toFixed(2) }, hideDesc)}
          `
              : ""
          }
        </div>`;
    } else if (modalState.eqTab === "bands") {
      bodyHtml = `
        <div class="eq-bands-wrap">
          ${nodes
            .slice(0, 16)
            .map(
              (n, i) => `
            <div class="eq-band-col">
              <span class="eq-band-db" id="eq-band-val-${i}">${n.gain > 0 ? "+" : ""}${Number(n.gain).toFixed(1)}</span>
              <input class="eq-vert-slider" type="range" orient="vertical" min="-12" max="12" step="0.5" value="${n.gain}" data-eq-band="${i}" />
              <span class="eq-band-hz">${n.freq >= 1000 ? `${Math.round((n.freq / 1000) * 10) / 10}k` : Math.round(n.freq)}</span>
            </div>`
            )
            .join("")}
        </div>`;
    } else {
      const corr = eq.correction;
      const q = modalState.autoEqQuery.trim().toLowerCase();
      const basePool = modalState.remoteAutoEqList || FX().BUILTIN_AUTOEQ_MODELS;
      const matches = (q
        ? basePool.filter((m) => m.model.toLowerCase().includes(q) || (m.source || "").toLowerCase().includes(q))
        : basePool
      ).slice(0, 14);

      bodyHtml = `
        <div class="ms-card-group">
          ${
            corr
              ? `
            <div class="ms-row">
              <div class="ms-row-text">
                <div class="ms-row-title">${esc(corr.model)}</div>
                <div class="ms-row-desc">${esc(corr.source)}${corr.rig ? ` · ${esc(corr.rig)}` : ""} · ${corr.filters?.length || 0} filters</div>
              </div>
              <button class="ms-mini-btn danger" id="autoeq-remove-btn">Remove</button>
            </div>
            ${toggleRowHtml("autoeq-enable-toggle", "Apply correction", "Flattens headphones toward Harman target under your curve", eq.correctionEnabled !== false, hideDesc)}
            ${sliderRowHtml("autoeq-bass", "Target Bass", "Low shelf warmth adjustment", `${(corr.tuning?.bass || 0) > 0 ? "+" : ""}${Number(corr.tuning?.bass || 0).toFixed(0)} dB`, { min: -6, max: 6, step: 1, value: corr.tuning?.bass || 0 }, hideDesc)}
          `
              : `<div class="ms-row-desc" style="padding:4px 2px;">Pick your headphones below or search AutoEQ catalog.</div>`
          }
          <div class="ms-inline-search">
            <input type="text" class="ms-input" id="autoeq-search-input" placeholder="Search headphones (AirPods, Sony XM5, HD 600...)" value="${esc(modalState.autoEqQuery)}" />
            <button class="ms-mini-btn" id="autoeq-fetch-btn">${modalState.remoteAutoEqLoading ? "Loading..." : modalState.remoteAutoEqList ? `${modalState.remoteAutoEqList.length} loaded` : "Load full GitHub DB"}</button>
          </div>
          <div class="autoeq-list">
            ${matches
              .map(
                (m) => `
              <button class="ms-row autoeq-item" data-autoeq-pick="${esc(m.path)}">
                <div class="ms-row-text">
                  <div class="ms-row-title">${esc(m.model)}</div>
                  <div class="ms-row-desc">${esc(m.source)}${m.rig ? ` · ${esc(m.rig)}` : ""}</div>
                </div>
                <span class="ms-pill-tag">${corr?.path === m.path ? "Active" : "Apply"}</span>
              </button>`
              )
              .join("")}
          </div>
        </div>`;
    }

    return `
      ${renderSubHeadHtml("Equalizer", "audio_lab", headerRight)}
      <div class="ms-seg-bar">
        <button class="ms-seg-btn ${modalState.eqTab === "graph" ? "active" : ""}" data-eq-tab="graph">Graph</button>
        <button class="ms-seg-btn ${modalState.eqTab === "bands" ? "active" : ""}" data-eq-tab="bands">Bands</button>
        <button class="ms-seg-btn ${modalState.eqTab === "autoeq" ? "active" : ""}" data-eq-tab="autoeq">AutoEQ</button>
      </div>
      ${presetChips}
      ${bodyHtml}
      <div class="ms-section-title">Output</div>
      <div class="ms-card-group">
        ${sliderRowHtml("eq-preamp-slider", "Preamp", `Effective output: ${effectivePreamp} dB (with Auto preamp: ${headroom.toFixed(1)} dB)`, `${eq.preamp > 0 ? "+" : ""}${Number(eq.preamp || 0).toFixed(1)} dB`, { min: -12, max: 6, step: 0.5, value: eq.preamp || 0 }, hideDesc)}
        ${toggleRowHtml("eq-auto-preamp", "Auto preamp", "Automatically backs off gain when boosts approach digital clipping", eq.autoPreamp !== false, hideDesc)}
      </div>`;
  }

  function renderAudioQualityHtml(settings, prefs, hideDesc) {
    const q = prefs.audioLab.quality;
    return `
      ${renderSubHeadHtml("Audio Quality", "audio_lab")}
      <div class="ms-section-title">Streaming</div>
      <div class="ms-card-group">
        ${selectRowHtml(
          "aq-stream",
          "YouTube Music",
          "High picks highest bitrate Opus/AAC; Medium saves data (~128 kbps)",
          [
            ["auto", "Auto · Best available"],
            ["high", "High · Highest bitrate (~160+ kbps)"],
            ["medium", "Medium · Balanced (~128 kbps AAC)"],
            ["low", "Low (~64 kbps)"]
          ],
          settings.audioQuality || q.stream || "auto",
          hideDesc
        )}
        ${toggleRowHtml("aq-hq-toggle", "Prefer highest bitrate streams", "Always ask InnerTube for top audio stream", settings.highQualityAudio !== false, hideDesc)}
      </div>`;
  }

  function renderPlaybackHtml(settings, prefs, hideDesc) {
    const p = prefs.playback;
    return `
      <div class="ms-pane-head"><h3 class="ms-pane-title">Playback</h3></div>
      <div class="ms-section-title">While you listen</div>
      <div class="ms-card-group">
        ${toggleRowHtml("pb-even-out", "Even out songs", "Plays every song at the same loudness", !!settings.normalizeVolume, hideDesc)}
        ${toggleRowHtml("pb-pause-mute", "Pause music when muted", "Pause automatically when volume hits zero and resume when raised", !!p.pauseWhenMuted, hideDesc)}
        ${toggleRowHtml("pb-save-state", "Save Player's last state", "Restore current track and queue across restarts", p.saveLastState !== false, hideDesc)}
        ${toggleRowHtml("pb-keep-shuffle", "Keep shuffle on", "Shuffle stays active when switching albums or playlists", p.keepShuffleOn !== false, hideDesc)}
        ${toggleRowHtml("pb-skip-silence", "Skip Silence", "Jump over quiet gaps in songs automatically", !!p.skipSilence, hideDesc)}
      </div>
      <div class="ms-section-title">When a song won't play</div>
      <div class="ms-card-group">
        ${toggleRowHtml("pb-dont-skip", "Don't skip on failure", "Stay on a failed stream instead of jumping to the next track", !!p.dontSkipOnFailure, hideDesc)}
        ${
          !p.dontSkipOnFailure
            ? sliderRowHtml("pb-skip-timeout", "Skip timeout", "Seconds before skipping a stalled stream", `${p.skipTimeoutSec || 6} s`, { min: 5, max: 20, step: 1, value: p.skipTimeoutSec || 6 }, hideDesc)
            : ""
        }
      </div>`;
  }

  function renderNowPlayingHtml(settings, prefs, hideDesc) {
    const np = prefs.nowPlaying;
    const ps = prefs.playerStyle || { active: "flagship" };
    return `
      <div class="ms-pane-head"><h3 class="ms-pane-title">Now playing</h3></div>

      <div class="ms-section-title">Player Style & Transitions</div>
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">Player Style Studio (4 Styles)</div>
            <div class="ms-row-desc">Active: <b>${esc((ps.active || "flagship").toUpperCase())}</b> — Flagship, Classic, Poster, Lyrics</div>
          </div>
          <button class="ms-action-btn primary" id="np-open-studio">Open Studio</button>
        </div>
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">MixIt Transition Editor</div>
            <div class="ms-row-desc">Customize dual-deck crossfade curves and DJ effects between tracks</div>
          </div>
          <button class="ms-action-btn" id="np-open-mixit">Edit Transitions</button>
        </div>
      </div>

      <div class="ms-section-title">Lyrics</div>
      <div class="ms-card-group">
        ${sliderRowHtml("np-lyr-size", "Text size", "Scale lyrics font size across right pane & full player", `${Math.round((settings.lyricsSize || 1) * 100)}%`, { min: 0.8, max: 1.35, step: 0.05, value: settings.lyricsSize || 1 }, hideDesc)}
        ${toggleRowHtml("np-lyr-blur", "Distance blur on inactive lines", "Apple Music-style progressive blur away from active line", settings.lyricsBlur !== false, hideDesc)}
        ${toggleRowHtml("np-lyr-glow", "High quality bloom", "Extra soft bloom glow on held notes", !!np.lyricsHighBloom, hideDesc)}
        ${selectRowHtml("bh-tr-lang", "Lyrics translation language", "Target language when clicking Translate on synced lyrics", [
          ["vi", "Tiếng Việt (Vietnamese)"],
          ["en", "English"],
          ["ja", "日本語 (Japanese)"],
          ["ko", "한국어 (Korean)"],
          ["zh-CN", "中文 (Chinese)"],
          ["es", "Español"],
          ["fr", "Français"],
          ["de", "Deutsch"]
        ], prefs.behaviour?.translateLang || "vi", hideDesc)}
      </div>`;
  }

  function renderBehaviourHtml(settings, prefs, hideDesc) {
    const b = prefs.behaviour;
    return `
      <div class="ms-pane-head"><h3 class="ms-pane-title">App behaviour</h3></div>
      <div class="ms-section-title">General</div>
      <div class="ms-card-group">
        ${toggleRowHtml("bh-offline", "Offline mode", "Only play local music folders and downloaded offline tracks", !!b.offlineMode, hideDesc)}
        ${toggleRowHtml("bh-hide-explicit", "Hide explicit songs on Home", "Filter explicit items out of Home cards and carousels", !!settings.hideExplicit, hideDesc)}
        ${toggleRowHtml("bh-no-desc", "Hide descriptions in settings", "Only titles show, for short clean rows", !!b.disableSettingDescriptions, hideDesc)}
      </div>`;
  }

  function renderCustomisationHtml(settings, prefs, hideDesc) {
    const c = prefs.customisation;
    const rad = c.coverRoundingPx ?? 18;
    const speed = Number(c.animationSpeed ?? 1.0);
    const presets = window.MochyAnim?.TRANSITION_PRESETS || {};
    const fontOpts = [
      ["Inter", "Inter (Mochy Default)"],
      ["Plus Jakarta Sans", "Plus Jakarta Sans"],
      ["Outfit", "Outfit (Modern Geometric)"],
      ["Space Grotesk", "Space Grotesk (Editorial)"],
      ["DM Sans", "DM Sans (Clean Rounded)"],
      ["Playfair Display", "Playfair Display (Serif)"],
      ["JetBrains Mono", "JetBrains Mono (Studio)"],
      ["Segoe UI", "Segoe UI (Windows Native)"],
      ["Georgia", "Georgia (Classic Serif)"],
      ["Consolas", "Consolas (System Mono)"]
    ];

    return `
      <div class="ms-pane-head"><h3 class="ms-pane-title">Customisation</h3></div>

      <div class="cu-round-showcase">
        <div class="cu-round-left">
          <div class="cu-round-kicker">Cover<br/>rounding</div>
          <div class="cu-round-px" id="cu-round-big">${rad}px</div>
        </div>
        <div class="cu-round-preview">
          <div class="cu-round-box" id="cu-round-box" style="border-bottom-left-radius:${Math.round(rad * 1.9)}px;"></div>
          <div class="cu-round-arc" id="cu-round-arc" style="border-bottom-left-radius:${Math.round(rad * 1.9 + 14)}px;"></div>
        </div>
      </div>

      <div class="ms-card-group">
        ${sliderRowHtml("cu-rounding", "Customize corner rounding", "Square (0px) to super-rounded (32px) across covers & cards", `${rad} px`, { min: 0, max: 32, step: 1, value: rad }, hideDesc)}
        ${toggleRowHtml("cu-hero-auto", "Auto-advance Home hero", "Smoothly cycle hero slides every few seconds", settings.heroAutoTurn !== false, hideDesc)}
      </div>

      <div class="ms-section-title">Animated Font Customizer</div>
      <div class="ms-card-group">
        <div class="cu-font-preview" id="cu-font-preview" style="font-family:'${esc(c.fontFamily || "Inter")}',sans-serif;font-weight:${c.fontWeight || 600};letter-spacing:${c.letterSpacing ?? -0.01}em;">
          <span>Mochy Music · Aa Bb Cc 1.0.0</span>
          <em>The quick brown fox jumps smoothly over synced lyrics.</em>
        </div>
        ${selectRowHtml("cu-font-family", "Typeface", "Font used across titles, player & synced lyrics", fontOpts, c.fontFamily || "Inter", hideDesc, { isFont: true })}
        ${sliderRowHtml("cu-font-weight", "Display weight", "Adjust crispness of headings", `${c.fontWeight || 600}`, { min: 400, max: 800, step: 100, value: c.fontWeight || 600 }, hideDesc)}
        ${sliderRowHtml("cu-letter-spacing", "Letter spacing", "Tight editorial tracking or airy spacing", `${Number(c.letterSpacing ?? -0.01).toFixed(2)} em`, { min: -0.04, max: 0.08, step: 0.01, value: c.letterSpacing ?? -0.01 }, hideDesc)}
      </div>

      <div class="ms-section-title">Glass, Motion & Transitions</div>
      <div class="ms-card-group">
        ${sliderRowHtml("cu-anim-speed", "Animation speed", "Speed up or slow down springs and transitions", `${speed.toFixed(2)}×`, { min: 0.5, max: 2.0, step: 0.1, value: speed }, hideDesc)}
        <div class="ms-row ms-row-col">
          <div class="ms-row-head">
            <div class="ms-row-text"><div class="ms-row-title">Motion Curve Preset</div><div class="ms-row-desc">Spring feel for sheets, player morph & page slides</div></div>
            <button class="ms-mini-btn" id="cu-test-motion">Test Bounce</button>
          </div>
          <div class="ms-chip-scroll" style="padding-top:4px;">
            ${Object.values(presets).map((p) => `<button class="ms-chip ${(c.transitionPreset || "ios") === p.id ? "active" : ""}" data-cu-curve="${p.id}">${esc(p.name)}</button>`).join("")}
          </div>
          <div class="cu-motion-track"><div class="cu-motion-ball" id="cu-motion-ball"></div></div>
        </div>
        ${toggleRowHtml("cu-anim-bg", "Animated ambient backdrop", "Moving colour behind the full player", settings.animatedBackgrounds !== false, hideDesc)}
        ${toggleRowHtml("cu-blur", "Liquid Glass & Frosted Blur", "Frosted glass on the top bar, panes, menus and the hero", c.blurEnabled !== false, hideDesc)}
        ${toggleRowHtml("cu-el-blur", "Soft blur on lyrics and sections", "Lines away from the sung one and sections as they appear", c.elementBlur !== false, hideDesc)}
        ${toggleRowHtml("cu-anim", "Animations", "Smooth springs, heart bursts and page slides", c.animationEnabled !== false, hideDesc)}
      </div>`;
  }

  function renderModulesHtml(ctx) {
    const mods = window.MochyFeatures?.getActiveModules?.() || [];
    const lookMods = mods.filter((m) => m.kind === "look");
    const scriptMods = mods.filter((m) => m.kind !== "look");
    return `
      <div class="ms-pane-head">
        <div style="display:flex;align-items:center;gap:10px;">
          <h3 class="ms-pane-title">Modules</h3>
          <span class="mod-beta-pill">BETA</span>
        </div>
      </div>

      <div class="mod-mascot-banner">
        <img src="mochy-mascot.webp" alt="Mochy" />
        <div>
          <strong>Look, Glass & Script Modules</strong>
          <p>Install .zip or .json Mochy modules. Code modules show a security scan warning before enabling.</p>
        </div>
      </div>

      <div class="ms-section-title">Look & Glass Modules</div>
      <div class="mod-grid">
        ${lookMods.map((m) => `
          <div class="mod-card ${m.enabled ? "on" : ""}">
            <div class="mod-swatches">
              ${(m.previewColors || ["#fff"]).map((c) => `<i style="background:${esc(c)}"></i>`).join("")}
            </div>
            <div class="mod-info">
              <strong>${esc(m.name)} <em>v${esc(m.version)}</em></strong>
              <span>${esc(m.description)}</span>
              <div class="mod-author">by ${esc(m.author)}</div>
            </div>
            <div class="mod-ctrl">
              <button class="toggle-switch ${m.enabled ? "on" : ""}" data-mod-toggle="${esc(m.id)}" data-mod-on="${m.enabled ? "1" : "0"}"></button>
              ${!m.builtIn ? `<button class="ms-mini-btn danger" data-mod-rm="${esc(m.id)}">✕</button>` : ""}
            </div>
          </div>`).join("")}
      </div>

      <button class="mod-add-dropzone" id="mod-install-btn">
        <span class="mod-plus">+</span>
        <div>
          <strong>Install Module (.zip / .json)</strong>
          <span>Import a Mochy look theme or DSP script package with automatic security check</span>
        </div>
      </button>

      ${scriptMods.length ? `
        <div class="ms-section-title">JS & Source Modules</div>
        <div class="ms-card-group">
          ${scriptMods.map((m) => `
            <div class="ms-row">
              <div class="ms-row-text">
                <div class="ms-row-title">${esc(m.name)} <em style="opacity:0.5;font-size:11px;">v${esc(m.version)}</em></div>
                <div class="ms-row-desc">${esc(m.description)}</div>
              </div>
              <button class="toggle-switch ${m.enabled ? "on" : ""}" data-mod-toggle="${esc(m.id)}" data-mod-on="${m.enabled ? "1" : "0"}"></button>
              <button class="ms-mini-btn danger" data-mod-rm="${esc(m.id)}">Remove</button>
            </div>`).join("")}
        </div>` : ""}`;
  }

  function renderStorageHtml(settings, prefs, hideDesc) {
    const st = modalState.storageStats;
    return `
      <div class="ms-pane-head"><h3 class="ms-pane-title">Storage</h3></div>
      <div class="ms-card-group">
        <div class="ms-stat-grid">
          <div class="ms-stat-box"><span>Library DB</span><strong>${st ? formatBytes(st.libraryBytes) : "…"}</strong></div>
          <div class="ms-stat-box"><span>Local Audio (${st ? st.localTrackCount : "…"})</span><strong>${st ? formatBytes(st.localAudioBytes) : "…"}</strong></div>
          <div class="ms-stat-box"><span>Cached Streams / Lyrics</span><strong>${st ? `${st.streamCacheCount} streams · ${st.lyricsCacheCount} lyrics` : "…"}</strong></div>
        </div>
        ${st?.dataDir ? `<div class="ms-row-desc" style="margin-top:6px;word-break:break-all;">Data path: ${esc(st.dataDir)}</div>` : ""}
      </div>

      <div class="ms-section-title">Cleanup</div>
      <div class="ms-card-group">
        <div class="ms-btn-row">
          <button class="ms-action-btn" id="st-clear-cache-btn">Clear stream, lyrics & cover cache</button>
        </div>
      </div>

      <div class="ms-section-title">Transfer & Backup</div>
      <div class="ms-card-group">
        <div class="ms-btn-row">
          <button class="ms-action-btn" id="st-export-btn">Export user data (.json)</button>
          <button class="ms-action-btn" id="st-import-btn">Import user data (.json)</button>
        </div>
      </div>`;
  }

  function renderLocalMusicHtml(settings) {
    const folders = settings.sharedFolders || [];

    return `
      <div class="ms-pane-head"><h3 class="ms-pane-title">Local music</h3></div>
      <div class="ms-section-title">Local Music Folders</div>
      <div class="ms-card-group">
        <div class="ms-btn-row" style="margin-bottom:8px;">
          <button class="ms-action-btn" id="loc-add-folder-btn">+ Add music folder</button>
          <button class="ms-action-btn" id="loc-rescan-btn">Rescan folders</button>
        </div>
        ${
          folders.length
            ? folders
                .map(
                  (f, idx) => `
                <div class="ms-row">
                  <div class="ms-row-text"><div class="ms-row-title" style="font-size:12px;word-break:break-all;">${esc(f)}</div></div>
                  <button class="ms-mini-btn danger" data-loc-rm="${idx}">Remove</button>
                </div>`
                )
                .join("")
            : `<div class="ms-row-desc">No shared music folders configured.</div>`
        }
      </div>`;
  }

  function renderIntegrationsHtml(settings, prefs, hideDesc, ctx) {
    const ex = prefs.experimental;
    const integ = prefs.integrations || {};
    const providers = ctx.getProviders() || [];
    const ytAuth = ctx.getYtAuth?.() || { signedIn: false };

    return `
      <div class="ms-pane-head"><h3 class="ms-pane-title">Account & Integrations</h3></div>

      <div class="ms-section-title">YouTube Music Account</div>
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">${ytAuth.signedIn ? esc(ytAuth.name || "Signed in") : "Not signed in"}</div>
            <div class="ms-row-desc">${ytAuth.signedIn ? esc(ytAuth.channelHandle || ytAuth.email || "Personalized Home feed & playlist sync active") : "Sign in with Google to personalize Home and sync your YouTube Music playlists"}</div>
          </div>
          <div style="display:flex;gap:8px;">
            ${ytAuth.signedIn
              ? `<button class="ms-action-btn" id="int-yt-sync">Sync Liked</button><button class="ms-action-btn danger" id="int-yt-signout">Sign Out</button>`
              : `<button class="ms-action-btn primary" id="int-yt-signin">Sign In</button>`}
          </div>
        </div>
      </div>

      <div class="ms-section-title">Discord Rich Presence (Mochy Music &lt;3)</div>
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text" style="display:flex;align-items:center;gap:12px;">
            ${integ.discordLinked && integ.discordProfile?.avatarDataUrl
              ? `<img src="${esc(integ.discordProfile.avatarDataUrl)}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex-shrink:0;" />`
              : integ.discordLinked && integ.discordProfile?.avatarUrl
              ? `<img src="${esc(integ.discordProfile.avatarUrl)}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex-shrink:0;" />`
              : ""}
            <div style="min-width:0;">
              <div class="ms-row-title">${integ.discordLinked ? esc(integ.discordProfile?.displayName || "Linked with Discord") : "Discord not linked"}</div>
              <div class="ms-row-desc">${integ.discordLinked
                ? `${integ.discordProfile?.username ? `@${esc(integ.discordProfile.username)} · ` : ""}Using Mochy Music <3 (1562099676591947876) · Profile name & avatar synced`
                : "Link with Mochy Music <3 to sync your Discord avatar & name and show live listening status"}</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-shrink:0;">
            ${integ.discordLinked
              ? `<button class="ms-action-btn" id="int-discord-link">Re-sync</button><button class="ms-action-btn danger" id="int-discord-unlink">Unlink</button>`
              : `<button class="ms-action-btn primary" id="int-discord-link">Link Discord</button>`}
          </div>
        </div>
        ${toggleRowHtml("int-discord-on", "Show Listening status on Discord", "Displays song, artist, live progress badge & See on YouTube Music button via Mochy Music <3", integ.discordEnabled !== false, hideDesc)}
        <div class="ms-inline-search" style="margin-top:6px;">
          <input class="ms-input" id="int-discord-cid" placeholder="Discord Application ID (default: 1562099676591947876)" value="${esc(integ.discordClientId || "1562099676591947876")}" />
          <button class="ms-mini-btn" id="int-discord-test">Sync Now</button>
        </div>
      </div>

      <div class="ms-section-title">ListenBrainz Scrobbling</div>
      <div class="ms-card-group">
        ${toggleRowHtml("int-lb-on", "Scrobble plays to ListenBrainz", integ.listenBrainzUser ? `Signed in as ${integ.listenBrainzUser}` : "Submit now-playing and completed listens to listenbrainz.org", !!integ.listenBrainzEnabled, hideDesc)}
        <div class="ms-inline-search" style="margin-top:6px;">
          <input class="ms-input" id="int-lb-token" type="password" placeholder="Paste ListenBrainz User Token" value="${esc(integ.listenBrainzToken || "")}" />
          <button class="ms-mini-btn" id="int-lb-verify">Verify</button>
        </div>
      </div>

      <div class="ms-section-title">Lyrics Provider Priority</div>
      <div class="ms-card-group">
        ${providers
          .map(
            (p, idx) => `
          <div class="provider-order-row">
            <div>
              <div class="ms-row-title" style="font-size:12.5px;">${idx + 1}. ${esc(p.displayName)}</div>
              ${!hideDesc && p.detail ? `<div class="ms-row-desc">${esc(p.detail)}</div>` : ""}
            </div>
            <div class="provider-order-btns" style="align-items:center;">
              <button data-move-prov="${idx}" data-dir="-1">↑</button>
              <button data-move-prov="${idx}" data-dir="1">↓</button>
              <button class="toggle-switch ${p.enabled ? "on" : ""}" data-toggle-prov="${esc(p.id)}" style="transform:scale(0.8);"></button>
            </div>
          </div>`
          )
          .join("")}
      </div>

      <div class="ms-section-title">Diagnostics</div>
      <div class="ms-card-group">
        ${toggleRowHtml("ex-stream-toast", "Show where songs play from", "Display stream codec & source toast on track start", !!ex.showStreamSourceToast, hideDesc)}
        <div class="ms-btn-row" style="margin-top:6px;">
          <button class="ms-action-btn" id="ex-diag-btn">Inspect Playback Diagnostics</button>
          <button class="ms-action-btn" id="ex-about-btn">About & Credits (GPL-3.0)</button>
          <button class="ms-action-btn danger" id="ex-reset-prefs-btn">Reset all Settings to Default</button>
        </div>
        ${modalState.diagnosticsInfo ? `<pre class="ms-diag-box">${esc(modalState.diagnosticsInfo)}</pre>` : ""}
      </div>`;
  }

  let pendingToggleTimer = 0;

  function bindSettingsEvents(layer, ctx) {
    const getS = () => ctx.getSettings();
    const getP = () => ensurePrefsOnSettings(getS());
    const getLab = () => getP().audioLab;
    const getEq = () => getLab().eq;
    const getFx = () => {
      const l = getLab();
      return (l.fx = l.fx || FX().defaultAudioLabState().fx);
    };
    const getLp = () => {
      const l = getLab();
      return (l.liveprog = l.liveprog || FX().defaultAudioLabState().liveprog);
    };
    const getPb = () => getP().playback;
    const getNp = () => getP().nowPlaying;
    const getBh = () => getP().behaviour;
    const getCu = () => getP().customisation;
    const getExp = () => {
      const p = getP();
      return (p.experimental = p.experimental || {});
    };
    const getInteg = () => {
      const p = getP();
      return (p.integrations = p.integrations || {});
    };

    if (modalState.meterRafId) {
      cancelAnimationFrame(modalState.meterRafId);
      modalState.meterRafId = 0;
    }

    const rerender = () => modalState.open && renderSettingsPage(ctx);
    const save = () => ctx.saveSettings(false);
    const saveAndRerender = async () => {
      await ctx.saveSettings(true);
      rerender();
    };

    layer.querySelectorAll("[data-alab-sub]").forEach((btn) => {
      btn.onclick = () => {
        modalState.audioLabSub = btn.dataset.alabSub;
        renderSettingsPage(ctx, { animateSwitch: true, switchDir: 0 });
      };
    });
    layer.querySelectorAll("[data-ms-back]").forEach((btn) => {
      btn.onclick = () => {
        modalState.audioLabSub = null;
        renderSettingsPage(ctx, { animateSwitch: true, switchDir: -1 });
      };
    });

    const bindToggle = (id, get, set, shouldRerender = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      (el.closest(".ms-row") || el).onclick = async () => {
        const nextVal = !get();
        set(nextVal);
        el.classList.toggle("on", nextVal);
        el.setAttribute("aria-pressed", nextVal ? "true" : "false");
        el.classList.remove("toggling");
        void el.offsetWidth;
        el.classList.add("toggling");
        ctx.audio?.ensureContext?.();
        ctx.applyAllEffects();
        await save();
        if (shouldRerender) {
          clearTimeout(pendingToggleTimer);
          pendingToggleTimer = setTimeout(() => rerender(), 270);
        }
      };
    };

    const sliderPct = (el) => {
      const min = parseFloat(el.min || "0");
      const max = parseFloat(el.max || "100");
      const val = parseFloat(el.value || "0");
      return max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    };

    const setVisualPct = (el, wrap, pct) => {
      el.style.setProperty("--val-pct", `${pct.toFixed(2)}%`);
      if (wrap) wrap.style.setProperty("--val-num", pct.toFixed(2));
      el._visPct = pct;
    };

    const bindSlider = (id, getLabel, set, onLive, onRelease) => {
      const el = document.getElementById(id);
      if (!el) return;
      const wrap = el.closest(".ms-slider-wrap");
      const bubble = document.getElementById(`${id}-bubble`);
      const pill = document.getElementById(`${id}-val`);
      let dragActive = false;
      let glideRaf = 0;
      let tiltTimer = 0;
      let lastPct = sliderPct(el);
      setVisualPct(el, wrap, lastPct);

      const stopGlide = () => {
        if (glideRaf) {
          cancelAnimationFrame(glideRaf);
          glideRaf = 0;
        }
      };

      const animateToPct = (targetPct) => {
        stopGlide();
        const startPct = typeof el._visPct === "number" ? el._visPct : targetPct;
        if (Math.abs(targetPct - startPct) < 2.5) {
          setVisualPct(el, wrap, targetPct);
          return;
        }
        const t0 = performance.now();
        const dur = 180;
        const step = (now) => {
          const u = Math.min(1, (now - t0) / dur);
          const ease = 1 - Math.pow(1 - u, 3);
          setVisualPct(el, wrap, startPct + (targetPct - startPct) * ease);
          if (u < 1) glideRaf = requestAnimationFrame(step);
          else glideRaf = 0;
        };
        glideRaf = requestAnimationFrame(step);
      };

      const endDrag = () => {
        if (!dragActive) return;
        dragActive = false;
        el.classList.remove("is-dragging");
        wrap?.classList.remove("is-dragging");
        pill?.classList.remove("is-dragging");
        if (bubble) bubble.style.setProperty("--tilt", "0deg");
        window.removeEventListener("pointerup", endDrag);
        window.removeEventListener("pointercancel", endDrag);
      };

      const startDrag = (e) => {
        clearTimeout(pendingToggleTimer);
        e.stopPropagation();
        dragActive = true;
        el.classList.add("is-dragging");
        wrap?.classList.add("is-dragging");
        pill?.classList.add("is-dragging");
        window.addEventListener("pointerup", endDrag);
        window.addEventListener("pointercancel", endDrag);
      };

      el.onpointerdown = startDrag;
      el.onmousedown = (e) => {
        clearTimeout(pendingToggleTimer);
        e.stopPropagation();
      };
      el.oninput = () => {
        clearTimeout(pendingToggleTimer);
        const val = parseFloat(el.value);
        if (Number.isNaN(val)) return;
        const pct = sliderPct(el);
        const delta = pct - lastPct;
        lastPct = pct;
        if (dragActive && Math.abs(delta) < 12) {
          stopGlide();
          setVisualPct(el, wrap, pct);
        } else {
          animateToPct(pct);
        }
        if (bubble) {
          const tilt = Math.max(-11, Math.min(11, delta * 1.4));
          bubble.style.setProperty("--tilt", `${tilt.toFixed(1)}deg`);
          clearTimeout(tiltTimer);
          tiltTimer = setTimeout(() => {
            bubble.style.setProperty("--tilt", "0deg");
          }, 95);
        }
        const label = getLabel(val);
        set(val);
        if (pill) pill.textContent = label;
        if (bubble) bubble.textContent = label;
        ctx.audio?.ensureContext?.();
        ctx.applyAllEffects();
        if (onLive) onLive(val);
      };
      el.onchange = async () => {
        endDrag();
        const val = parseFloat(el.value);
        if (!Number.isNaN(val)) {
          const pct = sliderPct(el);
          lastPct = pct;
          stopGlide();
          setVisualPct(el, wrap, pct);
          const label = getLabel(val);
          set(val);
          if (pill) pill.textContent = label;
          if (bubble) bubble.textContent = label;
          ctx.applyAllEffects();
        }
        await save();
        if (onRelease) onRelease();
      };
    };

    const bindSelect = (id, set, rerenderAfter = true) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      const meta = selectOptionsMap.get(id);
      if (!meta) return;

      btn.onclick = (e) => {
        e.stopPropagation();
        const wasOpen = btn.getAttribute("aria-expanded") === "true";
        closeCustomSelect();
        if (wasOpen) return;

        const rect = btn.getBoundingClientRect();
        const currentVal = btn.dataset.value || "";
        const menu = document.createElement("div");
        menu.id = "ms-cselect-portal";
        menu.className = "ms-cselect-menu";
        menu.setAttribute("role", "listbox");

        const estHeight = Math.min(310, meta.options.length * 38 + 12);
        const openAbove = rect.bottom + estHeight + 16 > window.innerHeight && rect.top > estHeight;
        const menuWidth = Math.max(rect.width, meta.isFont ? 248 : 210);
        const left = Math.max(12, Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth));
        menu.style.width = `${menuWidth}px`;
        menu.style.left = `${left}px`;
        if (openAbove) {
          menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
          menu.classList.add("from-bottom");
        } else {
          menu.style.top = `${rect.bottom + 6}px`;
          menu.classList.add("from-top");
        }

        menu.innerHTML = meta.options
          .map(([val, label]) => {
            const active = val === currentVal;
            const ff = meta.isFont ? ` style="font-family:'${esc(val)}',sans-serif;"` : "";
            return `
              <button type="button" class="ms-cselect-opt ${active ? "active" : ""}" data-opt-val="${esc(val)}" role="option" aria-selected="${active}"${ff}>
                <span>${esc(label)}</span>
                <svg class="ms-cselect-chk" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              </button>`;
          })
          .join("");

        document.body.appendChild(menu);
        btn.setAttribute("aria-expanded", "true");
        btn.classList.add("open");
        void menu.offsetWidth;
        menu.classList.add("open");

        let closed = false;
        const cleanup = (immediate = false) => {
          if (closed) return;
          closed = true;
          btn.setAttribute("aria-expanded", "false");
          btn.classList.remove("open");
          window.removeEventListener("pointerdown", onOutside, true);
          window.removeEventListener("keydown", onEsc, true);
          if (immediate || motionIsReduced()) {
            menu.remove();
          } else {
            menu.classList.remove("open");
            menu.classList.add("closing");
            setTimeout(() => menu.remove(), 180);
          }
        };

        const onOutside = (ev) => {
          if (!menu.contains(ev.target) && !btn.contains(ev.target)) {
            closeCustomSelect();
          }
        };
        const onEsc = (ev) => {
          if (ev.key === "Escape") {
            ev.stopPropagation();
            closeCustomSelect();
          }
        };
        activeSelectClose = cleanup;
        setTimeout(() => {
          window.addEventListener("pointerdown", onOutside, true);
          window.addEventListener("keydown", onEsc, true);
        }, 0);

        menu.querySelectorAll("[data-opt-val]").forEach((optBtn) => {
          optBtn.onclick = async (ev) => {
            ev.stopPropagation();
            const val = optBtn.dataset.optVal;
            closeCustomSelect();
            set(val);
            ctx.applyAllEffects();
            if (id === "cu-font-family") {
              const prev = document.getElementById("cu-font-preview");
              if (prev) prev.style.fontFamily = `'${val}', sans-serif`;
            }
            await save();
            if (rerenderAfter) rerender();
          };
        });
      };
    };

    bindToggle("eq-master-toggle", () => getEq().enabled, (v) => (getEq().enabled = v));
    bindToggle("eq-auto-preamp", () => getEq().autoPreamp !== false, (v) => (getEq().autoPreamp = v));
    bindSlider(
      "eq-preamp-slider",
      (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`,
      (v) => (getEq().preamp = v),
      null,
      () => rerender()
    );

    const eqReset = document.getElementById("eq-reset-btn");
    if (eqReset) {
      eqReset.onclick = async () => {
        const eq = getEq();
        eq.nodes = FX().flatNodes();
        eq.preamp = 0;
        eq.presetId = "flat";
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    }

    const eqSave = document.getElementById("eq-save-btn");
    if (eqSave) {
      eqSave.onclick = () => {
        const curLab = getLab();
        const eq = curLab.eq;
        const name = window.prompt("Preset name:", `Preset ${(curLab.presets?.length || 0) + 1}`);
        if (!name || !name.trim()) return;
        const preset = {
          id: `user_${Date.now()}`,
          name: name.trim(),
          nodes: JSON.parse(JSON.stringify(eq.nodes)),
          preamp: eq.preamp || 0
        };
        curLab.presets = [...(curLab.presets || []), preset];
        eq.presetId = preset.id;
        saveAndRerender();
      };
    }

    layer.querySelectorAll("[data-eq-tab]").forEach((btn) => {
      btn.onclick = () => {
        modalState.eqTab = btn.dataset.eqTab;
        rerender();
      };
    });

    layer.querySelectorAll("[data-eq-preset]").forEach((btn) => {
      btn.onclick = async () => {
        const preset = FX().EQ_PRESETS.find((p) => p.id === btn.dataset.eqPreset);
        if (!preset) return;
        const eq = getEq();
        eq.enabled = true;
        eq.presetId = preset.id;
        eq.nodes = FX().EQ_FREQUENCIES.map((freq, idx) => ({
          freq,
          gain: preset.gains[idx],
          q: 1.41,
          type: "PK",
          enabled: true
        }));
        modalState.selectedEqNode = 0;
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    });

    layer.querySelectorAll("[data-eq-user-preset]").forEach((btn) => {
      btn.onclick = async () => {
        const curLab = getLab();
        const preset = (curLab.presets || []).find((p) => p.id === btn.dataset.eqUserPreset);
        if (!preset) return;
        curLab.eq.enabled = true;
        curLab.eq.presetId = preset.id;
        curLab.eq.nodes = JSON.parse(JSON.stringify(preset.nodes));
        curLab.eq.preamp = preset.preamp || 0;
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    });
    layer.querySelectorAll("[data-eq-del-preset]").forEach((btn) => {
      btn.onclick = async () => {
        const curLab = getLab();
        const id = btn.dataset.eqDelPreset;
        curLab.presets = (curLab.presets || []).filter((p) => p.id !== id);
        if (curLab.eq.presetId === id) curLab.eq.presetId = null;
        await saveAndRerender();
      };
    });

    layer.querySelectorAll("[data-eq-sel]").forEach((btn) => {
      btn.onclick = () => {
        modalState.selectedEqNode = Number(btn.dataset.eqSel);
        rerender();
      };
    });
    const addNodeBtn = document.getElementById("eq-add-node-btn");
    if (addNodeBtn) {
      addNodeBtn.onclick = async () => {
        const eq = getEq();
        if ((eq.nodes || []).length >= 16) return;
        eq.nodes.push({ freq: 1000, gain: 0, q: 1.0, type: "PK", enabled: true });
        eq.presetId = null;
        modalState.selectedEqNode = eq.nodes.length - 1;
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    }
    const rmNodeBtn = document.getElementById("eq-remove-node-btn");
    if (rmNodeBtn) {
      rmNodeBtn.onclick = async () => {
        const eq = getEq();
        if (eq.nodes.length <= 1) return;
        eq.nodes.splice(modalState.selectedEqNode, 1);
        eq.presetId = null;
        modalState.selectedEqNode = Math.max(0, modalState.selectedEqNode - 1);
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    }

    const getSelNode = () => getEq().nodes?.[modalState.selectedEqNode];
    if (getSelNode()) {
      bindToggle("eq-node-enable", () => getSelNode()?.enabled !== false, (v) => {
        const n = getSelNode();
        if (!n) return;
        n.enabled = v;
        getEq().presetId = null;
      });
      layer.querySelectorAll("[data-eq-type]").forEach((btn) => {
        btn.onclick = async () => {
          const n = getSelNode();
          if (!n) return;
          n.type = btn.dataset.eqType;
          if (n.type === "LSC" || n.type === "HSC") n.q = 0.7;
          getEq().presetId = null;
          ctx.applyAllEffects();
          await saveAndRerender();
        };
      });
      bindSlider("eq-node-gain", (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`, (v) => {
        const n = getSelNode();
        if (!n) return;
        n.gain = Math.abs(v) < 0.35 ? 0 : Number(v.toFixed(1));
        getEq().presetId = null;
      }, null, () => rerender());
      bindSlider("eq-node-freq", (v) => `${Math.round(Math.pow(10, v))} Hz`, (v) => {
        const n = getSelNode();
        if (!n) return;
        n.freq = Math.round(Math.pow(10, v));
        getEq().presetId = null;
      }, null, () => rerender());
      bindSlider("eq-node-q", (v) => `${Math.pow(10, v).toFixed(2)}`, (v) => {
        const n = getSelNode();
        if (!n) return;
        n.q = Number(Math.pow(10, v).toFixed(2));
        getEq().presetId = null;
      }, null, () => rerender());
    }

    const svg = document.getElementById("eq-graph-svg");
    if (svg) {
      let draggingIdx = -1;
      const rectToNode = (clientX, clientY) => {
        const r = svg.getBoundingClientRect();
        const xFrac = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
        const yFrac = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
        const minLog = Math.log10(20), maxLog = Math.log10(20000);
        const freq = Math.round(Math.pow(10, minLog + xFrac * (maxLog - minLog)));
        const padFrac = 18 / 190;
        const normY = (0.5 - yFrac) / (0.5 - padFrac);
        let gain = Math.max(-12, Math.min(12, normY * 13));
        gain = Math.abs(gain) < 0.35 ? 0 : Math.round(gain * 10) / 10;
        return { freq, gain };
      };
      svg.querySelectorAll("[data-eq-node]").forEach((dot) => {
        dot.onpointerdown = (e) => {
          e.stopPropagation();
          draggingIdx = Number(dot.dataset.eqNode);
          modalState.selectedEqNode = draggingIdx;
          svg.setPointerCapture?.(e.pointerId);
        };
      });
      svg.onpointermove = (e) => {
        const eq = getEq();
        if (draggingIdx < 0 || !eq.nodes[draggingIdx]) return;
        const { freq, gain } = rectToNode(e.clientX, e.clientY);
        eq.nodes[draggingIdx].freq = freq;
        eq.nodes[draggingIdx].gain = gain;
        eq.presetId = null;
        eq.enabled = true;
        ctx.applyAllEffects();
        const pathEl = svg.querySelector("path[fill='none']");
        const fillEl = svg.querySelector("path[fill^='url']");
        if (pathEl) {
          const d = eqCurveSvgPath(eq, 540, 190, 18);
          pathEl.setAttribute("d", d);
          if (fillEl) fillEl.setAttribute("d", `${d} L540,95 L0,95 Z`);
        }
        const dotEl = svg.querySelector(`[data-eq-node='${draggingIdx}']`);
        if (dotEl) {
          const minLog = Math.log10(20), maxLog = Math.log10(20000);
          dotEl.setAttribute("cx", (((Math.log10(freq) - minLog) / (maxLog - minLog)) * 540).toFixed(1));
          dotEl.setAttribute("cy", (95 - (gain / 13) * (95 - 18)).toFixed(1));
        }
      };
      svg.onpointerup = async () => {
        if (draggingIdx >= 0) {
          draggingIdx = -1;
          await saveAndRerender();
        }
      };
    }

    layer.querySelectorAll("[data-eq-band]").forEach((inp) => {
      const idx = Number(inp.dataset.eqBand);
      inp.oninput = () => {
        const eq = getEq();
        let v = parseFloat(inp.value);
        if (Math.abs(v) < 0.5) v = 0;
        if (eq.nodes[idx]) eq.nodes[idx].gain = v;
        eq.enabled = true;
        eq.presetId = null;
        const lbl = document.getElementById(`eq-band-val-${idx}`);
        if (lbl) lbl.textContent = `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
        ctx.applyAllEffects();
      };
      inp.onchange = () => saveAndRerender();
    });

    const aeqSearch = document.getElementById("autoeq-search-input");
    if (aeqSearch) {
      aeqSearch.oninput = () => {
        const pos = aeqSearch.selectionStart;
        modalState.autoEqQuery = aeqSearch.value;
        rerender();
        const el = document.getElementById("autoeq-search-input");
        if (el) {
          el.focus();
          try {
            el.setSelectionRange(pos, pos);
          } catch (_) {}
        }
      };
    }
    const aeqFetch = document.getElementById("autoeq-fetch-btn");
    if (aeqFetch) {
      aeqFetch.onclick = async () => {
        if (modalState.remoteAutoEqLoading || modalState.remoteAutoEqList) return;
        modalState.remoteAutoEqLoading = true;
        rerender();
        try {
          const resp = await fetch("https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/INDEX.md");
          const md = await resp.text();
          const parsed = [];
          for (const line of md.split("\n")) {
            const m = line.match(/^\-\s+\[([^\]]+)\]\(([^)]+)\)\s+by\s+(.+?)\s+on\s+(.+)$/i);
            if (m) {
              parsed.push({
                model: m[1].trim(),
                path: decodeURIComponent(m[2]).replace(/^\.\//, ""),
                source: m[3].trim(),
                rig: m[4].trim(),
                preamp: -4.0,
                filters: []
              });
            }
          }
          if (parsed.length) modalState.remoteAutoEqList = parsed;
        } catch (_) {}
        modalState.remoteAutoEqLoading = false;
        rerender();
      };
    }
    layer.querySelectorAll("[data-autoeq-pick]").forEach((btn) => {
      btn.onclick = async () => {
        const path = btn.dataset.autoeqPick;
        const pool = modalState.remoteAutoEqList || FX().BUILTIN_AUTOEQ_MODELS;
        let pick = pool.find((m) => m.path === path);
        if (!pick) return;
        pick = JSON.parse(JSON.stringify(pick));
        if (!pick.filters || !pick.filters.length) {
          try {
            const name = pick.path.split("/").pop();
            const txtUrl = `https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/${encodeURI(pick.path)}/${encodeURIComponent(name)}%20ParametricEQ.txt`;
            const res = await fetch(txtUrl);
            if (res.ok) {
              const txt = await res.text();
              const filters = [];
              for (const row of txt.split("\n")) {
                const pm = row.match(/Preamp:\s*([-\d.]+)/i);
                if (pm) pick.preamp = parseFloat(pm[1]);
                const fm = row.match(/Filter\s+\d+:\s+ON\s+(PK|LSC|HSC)\s+Fc\s+([\d.]+)\s+Hz\s+Gain\s+([-\d.]+)\s+dB\s+Q\s+([\d.]+)/i);
                if (fm) filters.push({ type: fm[1], freq: parseFloat(fm[2]), gain: parseFloat(fm[3]), q: parseFloat(fm[4]), enabled: true });
              }
              pick.filters = filters;
            }
          } catch (_) {}
        }
        if (!pick.filters.length) {
          pick.filters = [{ freq: 105, gain: 3.5, q: 0.7, type: "LSC", enabled: true }];
        }
        pick.tuning = { bass: 0, tilt: 0 };
        const eq = getEq();
        eq.correction = pick;
        eq.correctionEnabled = true;
        eq.enabled = true;
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    });
    const aeqRm = document.getElementById("autoeq-remove-btn");
    if (aeqRm) {
      aeqRm.onclick = async () => {
        getEq().correction = null;
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    }
    bindToggle("autoeq-enable-toggle", () => getEq().correctionEnabled !== false, (v) => (getEq().correctionEnabled = v));
    bindSlider(
      "autoeq-bass",
      (v) => `${v > 0 ? "+" : ""}${Math.round(v)} dB`,
      (v) => {
        const eq = getEq();
        if (!eq.correction) return;
        eq.correction.tuning = eq.correction.tuning || {};
        eq.correction.tuning.bass = v;
        const idx = eq.correction.filters.findIndex((f) => f._bass);
        if (idx >= 0) eq.correction.filters[idx].gain = v;
        else if (v !== 0) eq.correction.filters.unshift({ freq: 105, gain: v, q: 0.7, type: "LSC", enabled: true, _bass: true });
      },
      null,
      () => rerender()
    );

    bindSelect("aq-stream", (v) => {
      const s = getS();
      s.audioQuality = v;
      s.highQualityAudio = v === "high" || v === "auto";
      getLab().quality.stream = v;
    });
    bindToggle("aq-hq-toggle", () => getS().highQualityAudio !== false, (v) => {
      const s = getS();
      s.highQualityAudio = v;
      s.audioQuality = v ? "high" : "low";
    });

    document.getElementById("alab-open-mixit")?.addEventListener("click", () => {
      closeSettings();
      window.MochyFeatures?.openMixItModal(ctx);
    });

    bindSlider("fx-bass", (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`, (v) => (getFx().bassBoostDb = v));
    bindSlider("fx-treble", (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`, (v) => (getFx().trebleBoostDb = v));
    bindSlider("fx-width", (v) => `${Math.round(v * 100)}%`, (v) => (getFx().stereoWidth = v));
    bindSlider("fx-balance", (v) => Math.abs(v) < 0.03 ? "Center" : (v < 0 ? `L ${Math.round(-v * 100)}%` : `R ${Math.round(v * 100)}%`), (v) => (getFx().balance = v));
    bindToggle("fx-reverb-on", () => !!getFx().reverbEnabled, (v) => (getFx().reverbEnabled = v));
    bindSlider("fx-reverb-wet", (v) => `${Math.round(v * 100)}%`, (v) => (getFx().reverbWet = v));
    bindSlider("fx-reverb-decay", (v) => `${v.toFixed(1)} s`, (v) => (getFx().reverbDecay = v));
    bindToggle("fx-8d-on", () => !!getFx().eightDEnabled, (v) => (getFx().eightDEnabled = v));
    bindSlider("fx-8d-speed", (v) => `${v.toFixed(2)} Hz`, (v) => (getFx().eightDSpeed = v));
    bindToggle("fx-comp-on", () => !!getFx().compressorEnabled, (v) => (getFx().compressorEnabled = v));
    bindToggle("fx-lim-on", () => getFx().limiterEnabled !== false, (v) => (getFx().limiterEnabled = v));
    bindSlider("fx-speed", (v) => `${v.toFixed(2)}×`, (v) => (getFx().speed = v));
    bindToggle("fx-preserve-pitch", () => getFx().preservePitch !== false, (v) => (getFx().preservePitch = v));
    layer.querySelectorAll("[data-rev-preset]").forEach((btn) => {
      btn.onclick = async () => {
        const p = FX().REVERB_PRESETS.find((x) => x.id === btn.dataset.revPreset);
        if (!p) return;
        const f = getFx();
        f.reverbEnabled = true;
        f.reverbPreset = p.id;
        f.reverbWet = p.wet;
        f.reverbDecay = p.decay;
        ctx.audio?.ensureContext?.();
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    });
    document.getElementById("fx-reset-all")?.addEventListener("click", async () => {
      getLab().fx = FX().defaultAudioLabState().fx;
      ctx.applyAllEffects();
      await saveAndRerender();
    });

    bindToggle("lp-enable", () => !!getLp().enabled, (v) => (getLp().enabled = v));
    layer.querySelectorAll("[data-lp-script]").forEach((btn) => {
      btn.onclick = async () => {
        const sc = FX().LIVEPROG_SCRIPTS.find((x) => x.id === btn.dataset.lpScript);
        if (!sc) return;
        const l = getLp();
        l.enabled = true;
        l.scriptId = sc.id;
        l.customCode = sc.code;
        const parsed = FX().parseLiveprogScript(sc.code);
        l.values = {};
        parsed.knobs.forEach((k) => (l.values[k.variable] = k.default));
        ctx.audio?.ensureContext?.();
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    });
    const parsedLp = FX().parseLiveprogScript(getLp().customCode || "");
    parsedLp.knobs.forEach((k) => {
      bindSlider(`lp-knob-${k.variable}`, (v) => v.toFixed(2), (v) => {
        const l = getLp();
        l.values = l.values || {};
        l.values[k.variable] = v;
        l.enabled = true;
      });
    });
    document.getElementById("lp-apply-code")?.addEventListener("click", async () => {
      const ta = document.getElementById("lp-code-editor");
      if (!ta) return;
      const l = getLp();
      l.customCode = ta.value;
      l.scriptId = "custom";
      l.enabled = true;
      const p = FX().parseLiveprogScript(l.customCode);
      const nextVals = {};
      p.knobs.forEach((k) => (nextVals[k.variable] = l.values?.[k.variable] ?? k.default));
      l.values = nextVals;
      ctx.applyAllEffects();
      await saveAndRerender();
    });

    if (modalState.category === "audio_lab" && modalState.audioLabSub === "meter") {
      const meterCanvas = document.getElementById("meter-fft-canvas");
      const loopMeter = () => {
        if (!modalState.open || modalState.category !== "audio_lab" || modalState.audioLabSub !== "meter") {
          modalState.meterRafId = 0;
          return;
        }
        const m = ctx.getAudioMetrics?.();
        if (m) {
          const fmt = (v) => (v <= -58 ? "-∞" : v.toFixed(1));
          const elM = document.getElementById("m-lufs-m");
          const elS = document.getElementById("m-lufs-s");
          const elP = document.getElementById("m-peak");
          if (elM) elM.textContent = fmt(m.lufsMomentary);
          if (elS) elS.textContent = fmt(m.lufsShortTerm);
          if (elP) elP.textContent = fmt(m.truePeakDb);
          const pctL = Math.max(0, Math.min(100, ((m.peakL + 60) / 60) * 100));
          const pctR = Math.max(0, Math.min(100, ((m.peakR + 60) / 60) * 100));
          const bL = document.getElementById("vu-bar-l");
          const bR = document.getElementById("vu-bar-r");
          const vL = document.getElementById("vu-val-l");
          const vR = document.getElementById("vu-val-r");
          if (bL) bL.style.width = `${pctL.toFixed(1)}%`;
          if (bR) bR.style.width = `${pctR.toFixed(1)}%`;
          if (vL) vL.textContent = `${fmt(m.peakL)} dB`;
          if (vR) vR.textContent = `${fmt(m.peakR)} dB`;
          if (meterCanvas && window.MochyAnim) {
            window.MochyAnim.drawVisualizer(meterCanvas, "bars", m);
          }
        }
        modalState.meterRafId = requestAnimationFrame(loopMeter);
      };
      modalState.meterRafId = requestAnimationFrame(loopMeter);
    }

    bindToggle("pb-even-out", () => !!getS().normalizeVolume, (v) => (getS().normalizeVolume = v));
    bindToggle("pb-pause-mute", () => !!getPb().pauseWhenMuted, (v) => (getPb().pauseWhenMuted = v));
    bindToggle("pb-save-state", () => getPb().saveLastState !== false, (v) => (getPb().saveLastState = v));
    bindToggle("pb-keep-shuffle", () => getPb().keepShuffleOn !== false, (v) => (getPb().keepShuffleOn = v));
    bindToggle("pb-skip-silence", () => !!getPb().skipSilence, (v) => (getPb().skipSilence = v));
    bindToggle("pb-dont-skip", () => !!getPb().dontSkipOnFailure, (v) => (getPb().dontSkipOnFailure = v));
    bindSlider("pb-skip-timeout", (v) => `${Math.round(v)} s`, (v) => (getPb().skipTimeoutSec = Math.round(v)));

    document.getElementById("np-open-studio")?.addEventListener("click", () => {
      closeSettings();
      window.MochyPlayerStyles?.openStudio(ctx);
    });
    document.getElementById("np-open-mixit")?.addEventListener("click", () => {
      closeSettings();
      window.MochyFeatures?.openMixItModal(ctx);
    });
    bindSlider("np-lyr-size", (v) => `${Math.round(v * 100)}%`, (v) => (getS().lyricsSize = v));
    bindToggle("np-lyr-blur", () => getS().lyricsBlur !== false, (v) => (getS().lyricsBlur = v));
    bindToggle("np-lyr-glow", () => !!getNp().lyricsHighBloom, (v) => { getNp().lyricsHighBloom = v; getS().lyricsGlow = v; });
    bindSelect("bh-tr-lang", (v) => (getBh().translateLang = v));

    bindToggle("bh-offline", () => !!getBh().offlineMode, (v) => {
      getBh().offlineMode = v;
      window.MochyFeatures?.setOfflineMode(v);
    });
    bindToggle("bh-no-desc", () => !!getBh().disableSettingDescriptions, (v) => (getBh().disableSettingDescriptions = v), true);
    bindToggle("bh-hide-explicit", () => !!getS().hideExplicit, (v) => {
      getS().hideExplicit = v;
      ctx.onHomeRefresh();
    });

    bindSlider("cu-rounding", (v) => `${Math.round(v)} px`, (v) => (getCu().coverRoundingPx = Math.round(v)), (v) => {
      const r = Math.round(v);
      const big = document.getElementById("cu-round-big");
      const box = document.getElementById("cu-round-box");
      const arc = document.getElementById("cu-round-arc");
      if (big) big.textContent = `${r}px`;
      if (box) box.style.borderBottomLeftRadius = `${Math.round(r * 1.9)}px`;
      if (arc) arc.style.borderBottomLeftRadius = `${Math.round(r * 1.9 + 14)}px`;
    });
    bindSelect("cu-font-family", (v) => (getCu().fontFamily = v));
    bindSlider("cu-font-weight", (v) => `${Math.round(v)}`, (v) => (getCu().fontWeight = Math.round(v)), (v) => {
      const prev = document.getElementById("cu-font-preview");
      if (prev) prev.style.fontWeight = String(Math.round(v));
    });
    bindSlider("cu-letter-spacing", (v) => `${v.toFixed(2)} em`, (v) => (getCu().letterSpacing = v), (v) => {
      const prev = document.getElementById("cu-font-preview");
      if (prev) prev.style.letterSpacing = `${v}em`;
    });
    bindSlider("cu-anim-speed", (v) => `${v.toFixed(2)}×`, (v) => (getCu().animationSpeed = v));
    layer.querySelectorAll("[data-cu-curve]").forEach((btn) => {
      btn.onclick = async () => {
        getCu().transitionPreset = btn.dataset.cuCurve;
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    });
    document.getElementById("cu-test-motion")?.addEventListener("click", () => {
      const ball = document.getElementById("cu-motion-ball");
      if (!ball) return;
      const tr = window.MochyAnim?.getTransition() || { bezier: "cubic-bezier(0.32,0.72,0,1)", ms: 420 };
      const spd = window.MochyAnim?.getSpeed() || 1;
      ball.animate(
        [{ transform: "translateX(0)" }, { transform: "translateX(260px)" }, { transform: "translateX(0)" }],
        { duration: Math.round((tr.ms * 2) / spd), easing: tr.bezier }
      );
    });
    bindToggle("cu-hero-auto", () => getS().heroAutoTurn !== false, (v) => {
      getS().heroAutoTurn = v;
      ctx.onHeroAutoChange();
    });
    bindToggle("cu-anim-bg", () => getS().animatedBackgrounds !== false, (v) => (getS().animatedBackgrounds = v));
    bindToggle("cu-blur", () => getCu().blurEnabled !== false, (v) => (getCu().blurEnabled = v));
    bindToggle("cu-el-blur", () => getCu().elementBlur !== false, (v) => (getCu().elementBlur = v));
    bindToggle("cu-anim", () => getCu().animationEnabled !== false, (v) => (getCu().animationEnabled = v));

    layer.querySelectorAll("[data-mod-toggle]").forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.modToggle;
        const nextOn = btn.dataset.modOn !== "1";
        const mods = await ctx.invoke("module_toggle", { id, enabled: nextOn }).catch(() => null);
        if (mods) {
          window.MochyFeatures?.applyActiveModules(mods);
          rerender();
        }
      };
    });
    layer.querySelectorAll("[data-mod-rm]").forEach((btn) => {
      btn.onclick = async () => {
        const mods = await ctx.invoke("module_remove", { id: btn.dataset.modRm }).catch((e) => { ctx.showError(e); return null; });
        if (mods) {
          window.MochyFeatures?.applyActiveModules(mods);
          rerender();
        }
      };
    });
    document.getElementById("mod-install-btn")?.addEventListener("click", async () => {
      try {
        const scan = await ctx.invoke("module_pick_and_scan");
        if (!scan) return;
        const m = scan.module;
        if (scan.hasCode || scan.warnings?.length) {
          const warnTxt = [
            `SECURITY WARNING — Mochy Module Sandbox`,
            `Module: ${m.name} v${m.version} by ${m.author}`,
            `Risk level: ${String(scan.riskLevel || "caution").toUpperCase()}`,
            `Permissions: ${(m.permissions || []).join("; ")}`,
            scan.warnings?.length ? `Warnings:\n- ${scan.warnings.join("\n- ")}` : "",
            `\nOnly install code/script modules from trusted sources. Install anyway?`
          ].filter(Boolean).join("\n");
          if (!window.confirm(warnTxt)) return;
        }
        const mods = await ctx.invoke("module_install", { module: m });
        window.MochyFeatures?.applyActiveModules(mods);
        rerender();
      } catch (err) { ctx.showError(err); }
    });

    document.getElementById("int-yt-signin")?.addEventListener("click", () => {
      ctx.invoke("yt_auth_open_login").catch((err) => ctx.showError(String(err)));
    });
    document.getElementById("int-yt-signout")?.addEventListener("click", async () => {
      await ctx.invoke("yt_auth_sign_out").catch(() => {});
      rerender();
    });
    document.getElementById("int-yt-sync")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const [count, snap] = await ctx.invoke("yt_auth_sync_liked");
        if (snap) ctx.getState().library = snap;
        ctx.renderSidebar();
        ctx.renderLibraryTab?.();
        ctx.showToast?.(`Synced ${count} liked tracks from YouTube Music`);
      } catch (err) {
        ctx.showError(`Sync failed: ${err}`);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("int-discord-link")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Connecting…";
      try {
        await window.MochyFeatures?.linkDiscordAccount?.(ctx, { showToast: true });
        rerender();
      } catch (err) {
        ctx.showError(String(err));
        rerender();
      }
    });
    document.getElementById("int-discord-unlink")?.addEventListener("click", async () => {
      const ig = getInteg();
      ig.discordLinked = false;
      ig.discordProfile = null;
      await save();
      ctx.showToast?.("Discord account unlinked");
      rerender();
    });
    bindToggle("int-discord-on", () => getInteg().discordEnabled !== false, (v) => {
      getInteg().discordEnabled = v;
      if (!v) ctx.invoke("discord_clear").catch(() => {});
      else ctx.syncDiscordNow?.(false);
    });
    const cidInp = document.getElementById("int-discord-cid");
    if (cidInp) cidInp.onchange = () => { getInteg().discordClientId = cidInp.value.trim() || "1562099676591947876"; save(); };
    document.getElementById("int-discord-test")?.addEventListener("click", () => {
      getInteg().discordEnabled = true;
      save();
      ctx.syncDiscordNow?.(true);
    });
    bindToggle("int-lb-on", () => !!getInteg().listenBrainzEnabled, (v) => (getInteg().listenBrainzEnabled = v));
    const lbTok = document.getElementById("int-lb-token");
    if (lbTok) lbTok.onchange = () => { getInteg().listenBrainzToken = lbTok.value.trim(); save(); };
    document.getElementById("int-lb-verify")?.addEventListener("click", async () => {
      const tok = document.getElementById("int-lb-token")?.value?.trim() || "";
      const ig = getInteg();
      ig.listenBrainzToken = tok;
      try {
        const user = await ctx.invoke("listenbrainz_validate", { token: tok });
        ig.listenBrainzUser = user;
        ig.listenBrainzEnabled = true;
        ctx.showToast?.(`Connected to ListenBrainz as ${user} ✓`);
        await saveAndRerender();
      } catch (err) { ctx.showError(err); }
    });
    document.getElementById("ex-about-btn")?.addEventListener("click", () => {
      closeSettings();
      window.MochyFeatures?.openAboutAppModal(ctx);
    });

    const clrCacheBtn = document.getElementById("st-clear-cache-btn");
    if (clrCacheBtn) {
      clrCacheBtn.onclick = async () => {
        await ctx.invoke("clear_app_caches");
        await loadStorageStats(ctx);
        rerender();
      };
    }
    const expBtn = document.getElementById("st-export-btn");
    if (expBtn) expBtn.onclick = () => ctx.invoke("export_user_data").catch((e) => ctx.showError(e));
    const impBtn = document.getElementById("st-import-btn");
    if (impBtn) {
      impBtn.onclick = async () => {
        const res = await ctx.invoke("import_user_data").catch((e) => {
          ctx.showError(e);
          return null;
        });
        if (Array.isArray(res) && res[0]) {
          await ctx.onImportedBackup(res[0], res[1]);
          rerender();
        }
      };
    }

    const addFolderBtn = document.getElementById("loc-add-folder-btn");
    if (addFolderBtn) {
      addFolderBtn.onclick = async () => {
        const path = await ctx.invoke("pick_local_folder");
        const s = getS();
        if (path && !(s.sharedFolders || []).includes(path)) {
          s.sharedFolders = [...(s.sharedFolders || []), path];
          await saveAndRerender();
        }
      };
    }
    const rescanBtn = document.getElementById("loc-rescan-btn");
    if (rescanBtn) {
      rescanBtn.onclick = async () => {
        await ctx.invoke("local_rescan");
        await loadStorageStats(ctx);
      };
    }
    layer.querySelectorAll("[data-loc-rm]").forEach((btn) => {
      btn.onclick = async () => {
        const idx = Number(btn.dataset.locRm);
        getS().sharedFolders.splice(idx, 1);
        await saveAndRerender();
      };
    });

    layer.querySelectorAll("[data-move-prov]").forEach((btn) => {
      btn.onclick = async () => {
        const s = getS();
        const idx = Number(btn.dataset.moveProv);
        const dir = Number(btn.dataset.dir);
        const arr = [...(s.lyricsProviderOrder || [])];
        const target = idx + dir;
        if (target < 0 || target >= arr.length) return;
        [arr[idx], arr[target]] = [arr[target], arr[idx]];
        s.lyricsProviderOrder = arr;
        await saveAndRerender();
      };
    });
    layer.querySelectorAll("[data-toggle-prov]").forEach((btn) => {
      btn.onclick = async () => {
        const s = getS();
        const id = btn.dataset.toggleProv;
        const dis = new Set(s.lyricsProvidersDisabled || []);
        if (dis.has(id)) dis.delete(id);
        else dis.add(id);
        s.lyricsProvidersDisabled = [...dis];
        await saveAndRerender();
      };
    });
    bindToggle("ex-stream-toast", () => !!getExp().showStreamSourceToast, (v) => (getExp().showStreamSourceToast = v));

    const diagBtn = document.getElementById("ex-diag-btn");
    if (diagBtn) {
      diagBtn.onclick = () => {
        modalState.diagnosticsInfo = ctx.getDiagnosticsText();
        rerender();
      };
    }
    const resetPrefsBtn = document.getElementById("ex-reset-prefs-btn");
    if (resetPrefsBtn) {
      resetPrefsBtn.onclick = async () => {
        const s = getS();
        s.prefs = defaultPrefs();
        s.highQualityAudio = true;
        s.audioQuality = "auto";
        s.normalizeVolume = true;
        s.hideExplicit = false;
        s.lyricsBlur = true;
        s.lyricsGlow = true;
        s.animatedBackgrounds = true;
        s.heroAutoTurn = true;
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    }
  }

  function refreshListBody(host, ctx) {
    const body = document.getElementById("sp-list-body");
    if (!body) return;
    body.innerHTML = listBodyHtml();
    bindListBody(host, ctx);
    requestAnimationFrame(() => syncActiveCategoryPill(host, false));
  }

  function bindListBody(host, ctx) {
    host.querySelectorAll("[data-ms-cat], [data-hit-cat]").forEach((btn) => {
      btn.onclick = () => {
        const isHit = !!btn.dataset.hitCat;
        const nextCat = isHit ? btn.dataset.hitCat : btn.dataset.msCat;
        const prevIdx = CATEGORIES.findIndex((c) => c.id === modalState.category);
        const nextIdx = CATEGORIES.findIndex((c) => c.id === nextCat);
        const dir = isHit ? 0 : nextIdx >= prevIdx ? 1 : -1;
        modalState.category = nextCat;
        modalState.audioLabSub = isHit ? btn.dataset.hitSub || null : null;
        if (isHit) modalState.searchQuery = "";
        if (modalState.category === "storage") loadStorageStats(ctx);
        renderSettingsPage(ctx, { animateSwitch: true, switchDir: dir });
      };
    });
  }

  function pageIsShowing(category) {
    return modalState.open && modalState.category === category;
  }

  async function loadStorageStats(ctx) {
    try {
      modalState.storageStats = await ctx.invoke("storage_stats");
      if (pageIsShowing("storage")) renderSettingsPage(ctx);
    } catch (_) {}
  }

  function ensureLayer() {
    let layer = document.getElementById("settings-layer");
    if (layer) return layer;
    layer = document.createElement("div");
    layer.id = "settings-layer";
    layer.className = "settings-layer hidden";
    layer.innerHTML = `<div class="settings-card" role="dialog" aria-modal="true" aria-labelledby="sp-title"></div>`;
    let downOnScrim = false;
    layer.onpointerdown = (e) => (downOnScrim = e.target === layer);
    layer.onclick = (e) => {
      if (downOnScrim && e.target === layer) closeSettings();
    };
    (document.getElementById("app") || document.body).appendChild(layer);
    return layer;
  }

  function motionIsReduced() {
    return !!document.querySelector(".app-root.no-anim");
  }

  function showLayer(layer) {
    clearTimeout(modalState.hideTimer);
    modalState.open = true;
    document.getElementById("app")?.classList.add("settings-open");
    layer.classList.remove("hidden", "closing");
    void layer.offsetWidth;
    layer.classList.add("open");
    requestAnimationFrame(() => syncActiveCategoryPill(modalState.host, false));
  }

  function closeSettings() {
    closeCustomSelect(true);
    if (modalState.meterRafId) {
      cancelAnimationFrame(modalState.meterRafId);
      modalState.meterRafId = 0;
    }
    if (!modalState.open) return false;
    modalState.open = false;
    const layer = document.getElementById("settings-layer");
    layer.classList.remove("open");
    layer.classList.add("closing");
    document.getElementById("app")?.classList.remove("settings-open");
    modalState.hideTimer = setTimeout(() => {
      layer.classList.remove("closing");
      layer.classList.add("hidden");
      modalState.host.innerHTML = "";
      modalState.host._pageKey = null;
    }, motionIsReduced() ? 0 : 300);
    return true;
  }

  window.MochySettingsUI = {
    defaultPrefs,
    ensurePrefsOnSettings,
    open(ctx, initialCat = null, initialSub = null) {
      const layer = ensureLayer();
      modalState.host = layer.querySelector(".settings-card");
      if (initialCat) {
        modalState.category = initialCat;
        modalState.audioLabSub = initialSub;
      }
      if (modalState.category === "storage") loadStorageStats(ctx);
      renderSettingsPage(ctx);
      if (!modalState.open) showLayer(layer);
    },
    close: closeSettings
  };
})();
