(function () {
  "use strict";

  const FX = () => window.MochyAudioFX;

  function defaultPrefs() {
    const lab = FX() ? FX().defaultAudioLabState() : {};
    return {
      audioLab: lab,
      playback: {
        autoplay: true,
        pauseWhenMuted: false,
        saveLastState: true,
        keepShuffleOn: true,
        skipSilence: false,
        dontSkipOnFailure: false,
        skipTimeoutSec: 6
      },
      nowPlaying: {
        squarePlayer: false,
        animatedCovers: true,
        canvasBestQuality: true,
        ytVideoBackground: false,
        canvasBackground: true,
        lyricsOffsetMs: 0,
        lyricsHighBloom: true,
        showRomaji: true,
        hangulReadings: false,
        lyricsOrderOverride: false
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
        scrollBars: false,
        blurEnabled: true,
        blurQuality: "low",
        elementBlur: true,
        animationEnabled: true,
        animationSpeed: 1.0,
        transitionPreset: "ios",
        efficientRendering: false,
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

  const SIDEBAR_GROUPS = [
    {
      label: "Playing music",
      items: [
        { id: "audio_lab", title: "Sound", icon: "graphicEq", about: "Shape how songs sound and how one leads into the next." },
        { id: "quality", title: "Quality & downloads", icon: "download", about: "How good songs sound, and which formats Mochy goes for first." },
        { id: "playback", title: "Playback", icon: "play", about: "What happens when a song ends, stops or won't play." }
      ]
    },
    {
      label: "Look",
      items: [
        { id: "now_playing", title: "Player & lyrics", icon: "lyrics", about: "How the full player looks and how lyrics read." },
        { id: "customisation", title: "Look & motion", icon: "sparkles", about: "Covers, blur and how things move." },
        { id: "modules", title: "Modules", icon: "flask", about: "Looks, song sources and small add-ons." }
      ]
    },
    {
      label: "Your music",
      items: [
        { id: "import", title: "Import & sync", icon: "libraryFilled", about: "Bring playlists and likes over from somewhere else." },
        { id: "local", title: "Files on this computer", icon: "music", about: "Songs you already have, played right from where they are." },
        { id: "integrations", title: "Connected apps", icon: "link", about: "Show what you play and keep count of it elsewhere." }
      ]
    },
    {
      label: "App",
      items: [
        { id: "behaviour", title: "General", icon: "settings", about: "Language, offline mode and behaviour." },
        { id: "storage", title: "Storage & backup", icon: "folderFilled", about: "What Mochy keeps on this computer, and a copy to keep safe." },
        { id: "advanced", title: "Start over", icon: "repeat", about: "Diagnostics and putting things back the way they were." }
      ]
    }
  ];

  const CATEGORIES = [
    { id: "profiles", title: "Profiles", icon: "profile", about: "Everyone gets their own library, settings and logins." },
    ...SIDEBAR_GROUPS.flatMap((g) => g.items)
  ];

  const SEARCH_INDEX = [
    { cat: "profiles", title: "Profiles, name & avatar", kw: "profile account avatar pin add someone switch user" },
    { cat: "audio_lab", sub: "equalizer", title: "Equalizer & AutoEQ", kw: "eq parametric 10 band autoeq preset bass treble preamp" },
    { cat: "audio_lab", sub: "fx", title: "Audio FX Mixer", kw: "reverb 8d spatial rotation speed stereo width balance compressor limiter speed pitch nightcore" },
    { cat: "audio_lab", sub: "liveprog", title: "Liveprog DSP Scripts", kw: "jamesdsp eel2 script tube warmth vinyl haas crystalizer sub bass" },
    { cat: "audio_lab", sub: "meter", title: "Loudness Meter & Spectrum", kw: "lufs vu meter true peak rms spectrum analyzer" },
    { cat: "quality", title: "Streaming quality & Offline downloads", kw: "quality bitrate opus aac high medium low offline download" },
    { cat: "playback", title: "Autoplay continuous radio", kw: "autoplay continuous next song end playlist radio queue" },
    { cat: "playback", title: "MixIt Custom Transition Editor", kw: "crossfade crossmix dj transition echo reverb backspin tape stop" },
    { cat: "playback", title: "Pause music when muted", kw: "volume zero auto pause" },
    { cat: "playback", title: "Save Player's last state", kw: "persistent queue session restore" },
    { cat: "playback", title: "Keep shuffle on", kw: "persistent shuffle across queues" },
    { cat: "playback", title: "Skip Silence", kw: "trim quiet gaps silence detector" },
    { cat: "playback", title: "Even out songs", kw: "normalize normalise loudness volume level replaygain" },
    { cat: "now_playing", title: "Player style (Edge to edge / Square)", kw: "edge square full player style layout cover" },
    { cat: "now_playing", title: "Moving covers & canvas background", kw: "animated cover canvas video background sharpest apple music tidal" },
    { cat: "now_playing", title: "Lyrics text size, timing offset, romaji, Hangul, blur & glow", kw: "blur glow bloom size timing earlier later offset translate romaji hangul order provider" },
    { cat: "customisation", title: "Cover rounding & Typeface", kw: "corner radius px typeface font family typography display weight letter spacing tracking" },
    { cat: "customisation", title: "Blur, Blur quality, Soft edges & Scroll bars", kw: "blur ultra low high soft edges scroll bars scrollbars ambient hero auto turn" },
    { cat: "customisation", title: "Animations & Reduce GPU usage", kw: "spring bezier speed motion performance gpu efficient rendering" },
    { cat: "modules", title: "Module Manager, Store, Sources & Looks", kw: "modules look theme source store add link zip mochypck" },
    { cat: "import", title: "Import & sync playlists", kw: "import spotify apple music csv youtube music sync liked" },
    { cat: "local", title: "Files on this computer & Rescan", kw: "local music flac mp3 wav shared folders" },
    { cat: "integrations", title: "YouTube Music, Discord RPC & ListenBrainz", kw: "youtube google login sign in discord rpc spotify status scrobble listenbrainz" },
    { cat: "behaviour", title: "Offline Mode & Hide explicit songs", kw: "offline downloads local tracks explicit clean filter descriptions" },
    { cat: "storage", title: "Storage & backup", kw: "cache clear usage backup export import json" },
    { cat: "advanced", title: "Diagnostics & Start over", kw: "diagnostics stream source toast about reset default" }
  ];

  const UI_ICONS = {
    search: `<svg viewBox="0 0 43 44" width="16" height="16" fill="none"><circle cx="17" cy="17" r="14.5" stroke="currentColor" stroke-width="5"/><line x1="28.5355" y1="30" x2="40" y2="41.4645" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>`,
    graphicEq: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4,10v4"/><path d="M8,7v10"/><path d="M12,4v16"/><path d="M16,7v10"/><path d="M20,10v4"/></svg>`,
    download: `<svg viewBox="0 0 960 960" width="18" height="18"><path fill="currentColor" d="M240,800Q207,800 183.5,776.5Q160,753 160,720L160,600L240,600L240,720L720,720L720,600L800,600L800,720Q800,753 776.5,776.5Q753,800 720,800L240,800ZM480,640L280,440L336,382L440,486L440,160L520,160L520,486L624,382L680,440L480,640Z"/></svg>`,
    play: `<svg viewBox="-1 -2 30 35" width="15" height="17" fill="currentColor"><path d="M25.2291 20.3919c3.6945-2.1078 3.6945-7.676 0-9.7838L7.83413 .683455C4.30091-1.33253.000003 1.35322.000002 5.57537L0 25.4247c0 4.2221 4.30091 6.9078 7.83413 4.8919l17.39497-9.9247z"/></svg>`,
    lyrics: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="8" y1="8.5" x2="16" y2="8.5"/><line x1="8" y1="12.5" x2="13" y2="12.5"/></svg>`,
    sparkles: `<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M12 2L14.4 8.6L21 11L14.4 13.4L12 20L9.6 13.4L3 11L9.6 8.6L12 2Z"/></svg>`,
    flask: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"/><path d="M10 3v6.5L4.8 18.2A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.8L14 9.5V3"/><path d="M7.5 15h9"/></svg>`,
    libraryFilled: `<svg viewBox="0 0 57 51" width="18" height="18" fill="currentColor"><line x1="2" y1="10" x2="2" y2="43" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M45 0.5C51.3513 0.5 56.5 5.64873 56.5 12V39C56.5 45.3513 51.3513 50.5 45 50.5H18C11.6487 50.5 6.5 45.3513 6.5 39V12C6.5 5.64873 11.6487 0.5 18 0.5H45ZM33 15C31.8954 15 31 15.8954 31 17V26.208C30.5231 26.0731 30.0201 26 29.5 26H27.5C24.4624 26 22 28.4624 22 31.5C22 34.5376 24.4624 37 27.5 37H29.5C32.5376 37 35 34.5376 35 31.5C35 31.1796 34.9705 30.8659 34.918 30.5605C34.9699 30.3825 35 30.1948 35 30V19H39C40.1046 19 41 18.1046 41 17C41 15.8954 40.1046 15 39 15H33Z"/></svg>`,
    music: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
    link: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1 1"/><path d="M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1-1"/></svg>`,
    settings: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    folderFilled: `<svg viewBox="0 0 48 48" width="18" height="18" fill="currentColor"><path d="M3 13C3 8.58172 6.58172 5 11 5H17.3431C19.4649 5 21.4997 5.84285 23 7.34315L25.6569 10C26.0319 10.3751 26.5406 10.5858 27.0711 10.5858H37C41.4183 10.5858 45 14.1675 45 18.5858V35C45 39.4183 41.4183 43 37 43H11C6.58172 43 3 39.4183 3 35V13Z"/></svg>`,
    folder: `<svg viewBox="0 0 48 48" width="17" height="17" fill="none"><path d="M5 13C5 9.68629 7.68629 7 11 7H17.3431C18.9344 7 20.4606 7.63214 21.5858 8.75736L24.2426 11.4142C24.9928 12.1644 26.0101 12.5858 27.0711 12.5858H37C40.3137 12.5858 43 15.2721 43 18.5858V35C43 38.3137 40.3137 41 37 41H11C7.68629 41 5 38.3137 5 35V13Z" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/></svg>`,
    repeat: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
    profile: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="12" cy="8.5" r="3.6"/><path d="M5.5 19.5c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>`,
    plug: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none"><path fill="currentColor" d="M16.01,7L16,3.5C16,2.95 15.55,2.5 15,2.5C14.45,2.5 14,2.95 14,3.5V7H10V3.5C10,2.95 9.55,2.5 9,2.5C8.45,2.5 8,2.95 8,3.5V7H7C5.9,7 5,7.9 5,9V12.5C5,15.24 6.95,17.52 9.54,18.02L10,21.5H14L14.46,18.02C17.05,17.52 19,15.24 19,12.5V9C19,7.9 18.1,7 17,7H16.01Z"/></svg>`,
    chevron: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9.5 6 15.5 12 9.5 18"/></svg>`,
    check: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
    plus: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    arrowLeft: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>`,
    close: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`,
    closeThin: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`
  };

  const ROW_GLYPHS = {
    album: '<path d="M21,12A9,9 0 1,1 3,12A9,9 0 1,1 21,12"/><path d="M14,12a2,2 0 1,1 -4,0a2,2 0 1,1 4,0"/>',
    expand: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
    play: '<polygon points="7 5 19 12 7 19 7 5" fill="currentColor" stroke="none"/>',
    sparkles: '<path d="M12 2L14.4 8.6L21 11L14.4 13.4L12 20L9.6 13.4L3 11L9.6 8.6L12 2Z" fill="currentColor" stroke="none"/>',
    lyrics: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="8" y1="8.5" x2="16" y2="8.5"/><line x1="8" y1="12.5" x2="13" y2="12.5"/>',
    list: '<line x1="5" y1="7" x2="19" y2="7"/><line x1="5" y1="12" x2="19" y2="12"/><line x1="5" y1="17" x2="19" y2="17"/>',
    home: '<path d="M4 11l8-6 8 6v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
    radio: '<circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13"/>',
    volumeOff: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
    volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>',
    restore: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
    shuffle: '<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>',
    skip: '<path d="m5 4 10 8-10 8z"/><path d="M19 5v14"/>',
    timer: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>',
    wave: '<path d="M4,10v4"/><path d="M8,7v10"/><path d="M12,4v16"/><path d="M16,7v10"/><path d="M20,10v4"/>',
    textSize: '<path d="M4 7V5h10v2M9 5v14M7 19h4M14 13v-2h7v2M17.5 11v8M16 19h3"/>',
    data: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    explicit: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M14 8h-4v8h4M10 12h3"/>',
    lines: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    corner: '<path d="M4 20V10a6 6 0 0 1 6-6h10"/>',
    bars: '<path d="M6 18v-6M12 18V6M18 18v-9"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>'
  };

  const ROW_ICONS = {
    "aq-stream": "bars",
    "aq-hq-toggle": "wave",
    "pb-autoplay": "radio",
    "pb-pause-mute": "volumeOff",
    "pb-even-out": "volume",
    "pb-save-state": "restore",
    "pb-keep-shuffle": "shuffle",
    "pb-skip-silence": "skip",
    "pb-dont-skip": "skip",
    "pb-skip-timeout": "timer",
    "np-anim-cov": "album",
    "np-anim-hq": "expand",
    "np-yt-vid": "play",
    "np-canvas-bg": "sparkles",
    "np-lyr-size": "textSize",
    "np-lyr-offset": "timer",
    "np-lyr-romaji": "lyrics",
    "np-lyr-hangul": "lyrics",
    "np-lyr-blur": "expand",
    "np-lyr-glow": "sparkles",
    "np-lyrics-order": "list",
    "bh-offline": "data",
    "bh-hide-explicit": "explicit",
    "bh-no-desc": "lines",
    "cu-rounding": "corner",
    "cu-hero-auto": "home",
    "cu-anim-bg": "sparkles",
    "cu-scrollbars": "list",
    "cu-anim": "play",
    "cu-blur": "expand",
    "cu-el-blur": "lyrics",
    "cu-efficient": "sparkles",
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
    modulesView: "hub",
    moduleLinkDraft: "",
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
        <div class="sp-list-body" id="sp-list-body">${listBodyHtml(ctx)}</div>
      </aside>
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
    const closeBtn = host.querySelector("#sp-close");
    if (closeBtn) {
      closeBtn.onclick = (e) => {
        e.stopPropagation();
        closeSettings();
      };
    }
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

    const pageKey = `${modalState.category}/${modalState.audioLabSub || ""}/${modalState.modulesView || ""}`;
    const prevKey = host._pageKey;
    const keepPage = prevKey === pageKey;
    const pane = host.querySelector("#ms-right-pane");
    const pageTop = keepPage ? pane?.scrollTop || 0 : 0;
    host._pageKey = pageKey;

    const listBody = host.querySelector("#sp-list-body");
    if (listBody) {
      if (!modalState.searchQuery.trim() && listBody.querySelector("[data-hit-cat]")) {
        listBody.innerHTML = listBodyHtml(ctx);
        bindListBody(host, ctx);
        const inp = host.querySelector("#ms-search-input");
        const clr = host.querySelector("#ms-search-clear");
        if (inp) inp.value = "";
        if (clr) clr.classList.add("hidden");
      }
      listBody.querySelectorAll(".sp-bubble[data-ms-cat], .sp-you-card[data-ms-cat]").forEach((b) => {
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

  function listBodyHtml(ctx) {
    const q = modalState.searchQuery.trim();
    if (!q) {
      const settings = ctx?.getSettings?.() || {};
      const st = ctx?.getState?.() || {};
      const activeProf = window.MochyFeatures?.getActiveProfile?.();
      const allProfs = window.MochyFeatures?.getProfiles?.() || [];
      const name = activeProf?.name || settings.profileName || st.ytAuth?.name || st.userName || "You";
      const avatar =
        activeProf?.avatar ||
        settings.prefs?.integrations?.discordProfile?.avatarDataUrl ||
        settings.prefs?.integrations?.discordProfile?.avatarUrl ||
        st.ytAuth?.avatar ||
        null;
      const initial = name.trim().slice(0, 1).toUpperCase() || "Y";
      const note = allProfs.length > 1 ? `${allProfs.length} people listen here` : "Name, picture and profiles";

      const youCard = `
        <button class="sp-you-card ${modalState.category === "profiles" ? "selected" : ""}" data-ms-cat="profiles">
          <span class="sp-you-av">${avatar ? `<img src="${esc(avatar)}" alt="" />` : esc(initial)}</span>
          <span class="sp-you-meta">
            <strong>${esc(name)}</strong>
            <span>${esc(note)}</span>
          </span>
          <span class="sp-you-chev">${UI_ICONS.chevron}</span>
        </button>`;

      const groupsHtml = SIDEBAR_GROUPS.map(
        (g) => `
        <div class="sp-group-label">${esc(g.label)}</div>
        ${g.items
          .map(
            (c) => `
          <button class="sp-bubble ${modalState.category === c.id ? "selected" : ""}" data-ms-cat="${esc(c.id)}">
            <span class="sp-bubble-icon">${UI_ICONS[c.icon] || UI_ICONS.settings}</span>
            <span class="sp-bubble-title">${esc(c.title)}</span>
          </button>`
          )
          .join("")}`
      ).join("");

      return youCard + groupsHtml;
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
            <span class="sp-bubble-icon small">${UI_ICONS[cat?.icon] || UI_ICONS.settings}</span>
            <span class="sp-bubble-text">
              <span class="sp-bubble-title">${esc(h.title)}</span>
              <span class="sp-bubble-page">${esc(cat?.title || h.cat)}</span>
            </span>
          </button>`;
      })
      .join("");
  }

  function pageHeadHtml(catId, customTitle = null) {
    const meta = CATEGORIES.find((c) => c.id === catId);
    const title = customTitle || meta?.title || "Settings";
    const about = meta?.about || "";
    return `
      <div class="ms-pane-head col">
        <h3 class="ms-pane-title">${esc(title)}</h3>
        ${about ? `<div class="ms-pane-about">${esc(about)}</div>` : ""}
      </div>`;
  }

  function renderCategoryHtml(cat, settings, prefs, hideDesc, ctx) {
    switch (cat) {
      case "profiles":
        return renderProfilesHtml(settings, ctx);
      case "audio_lab":
        if (modalState.audioLabSub === "equalizer") return renderEqualizerHtml(prefs, hideDesc);
        if (modalState.audioLabSub === "fx") return renderAudioFxMixerHtml(prefs, hideDesc);
        if (modalState.audioLabSub === "liveprog") return renderLiveprogHtml(prefs, hideDesc);
        if (modalState.audioLabSub === "meter") return renderLoudnessMeterHtml();
        if (modalState.audioLabSub === "quality") return renderAudioQualityHtml(settings, prefs, hideDesc, ctx, true);
        return renderAudioLabHubHtml(settings, prefs);
      case "quality":
        return renderAudioQualityHtml(settings, prefs, hideDesc, ctx, false);
      case "playback":
        return renderPlaybackHtml(settings, prefs, hideDesc);
      case "now_playing":
        return renderNowPlayingHtml(settings, prefs, hideDesc, ctx);
      case "behaviour":
        return renderBehaviourHtml(settings, prefs, hideDesc);
      case "customisation":
        return renderCustomisationHtml(settings, prefs, hideDesc, ctx);
      case "modules":
        return renderModulesHtml(ctx);
      case "import":
        return renderImportSyncHtml(ctx);
      case "storage":
        return renderStorageHtml(settings, prefs, hideDesc);
      case "local":
        return renderLocalMusicHtml(settings);
      case "integrations":
        return renderIntegrationsHtml(settings, prefs, hideDesc, ctx);
      case "advanced":
        return renderAdvancedHtml(settings, prefs, hideDesc);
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

  function renderProfilesHtml(settings, ctx) {
    const active = window.MochyFeatures?.getActiveProfile?.();
    const list = window.MochyFeatures?.getProfiles?.() || [];
    const st = ctx.getState?.() || {};
    const displayName = active?.name || settings.profileName || st.ytAuth?.name || st.userName || "You";

    return `
      ${pageHeadHtml("profiles")}
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">${esc(displayName)}</div>
            <div class="ms-row-desc">Active profile · Edit your display name, avatar, or view stats</div>
          </div>
          <div style="display:flex;gap:8px;flex-shrink:0;">
            <button class="ms-action-btn" id="prof-open-page">Your page</button>
            <button class="ms-action-btn primary" id="prof-add-btn">Add someone</button>
          </div>
        </div>
      </div>

      ${list.length ? `
        <div class="ms-section-title">Everyone on this computer</div>
        <div class="ms-card-group">
          ${list
            .map((p) => {
              const isCur = active && p.id === active.id;
              const init = (p.name || "?").trim().slice(0, 1).toUpperCase();
              return `
                <div class="ms-row">
                  <span class="sp-you-av small">${p.avatar ? `<img src="${esc(p.avatar)}" alt="" />` : esc(init)}</span>
                  <div class="ms-row-text">
                    <div class="ms-row-title">${esc(p.name)} ${p.hasPin ? `<span class="ms-pill-tag">PIN</span>` : ""}</div>
                    <div class="ms-row-desc">${isCur ? "Listening now" : "Separate library, history & settings"}</div>
                  </div>
                  ${isCur
                    ? `<span class="ms-pill-tag" style="color:#34d399;background:rgba(52,211,153,0.14);">Active</span>`
                    : `<button class="ms-mini-btn" data-prof-switch="${esc(p.id)}" data-prof-pin="${p.hasPin ? "1" : "0"}">Switch</button>`}
                </div>`;
            })
            .join("")}
        </div>` : ""}`;
  }

  function renderAudioQualityHtml(settings, prefs, hideDesc, ctx, asSub = false) {
    const q = prefs.audioLab.quality;
    return `
      ${asSub ? renderSubHeadHtml("Audio Quality", "audio_lab") : pageHeadHtml("quality")}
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
      </div>
      <div class="ms-section-title">Offline downloads</div>
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">Manage downloaded songs</div>
            <div class="ms-row-desc">View and play songs saved for offline listening</div>
          </div>
          <button class="ms-action-btn" id="aq-open-downloads">Open Downloads</button>
        </div>
      </div>`;
  }

  function renderPlaybackHtml(settings, prefs, hideDesc) {
    const p = prefs.playback;
    return `
      ${pageHeadHtml("playback")}
      <div class="ms-section-title">While you listen</div>
      <div class="ms-card-group">
        ${toggleRowHtml("pb-autoplay", "Autoplay", "Automatically keep playing similar songs when a song or playlist ends", p.autoplay !== false, hideDesc)}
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

  function renderNowPlayingHtml(settings, prefs, hideDesc, ctx) {
    const np = prefs.nowPlaying;
    const isSquare = !!np.squarePlayer;
    const isMoving = np.animatedCovers !== false;
    const isVideo = !!np.ytVideoBackground;
    const isRomaji = np.showRomaji !== false;
    const isOwnOrder = !!np.lyricsOrderOverride;
    const size = Math.max(0.8, Math.min(1.6, Number(settings.lyricsSize || 1.0)));
    const offsetSec = Math.max(-5, Math.min(5, Number(np.lyricsOffsetMs || 0) / 1000));
    const offsetLabel = Math.abs(offsetSec) < 0.005 ? "On time" : `${offsetSec > 0 ? "+" : ""}${offsetSec.toFixed(2)}s`;
    const providers = ctx?.getProviders?.() || [];

    const st = ctx?.getState?.() || {};
    const song = st.currentSong || st.library?.recentSongs?.[0] || st.library?.likedSongs?.[0] || st.quickPicks?.[0];
    const thumbRaw = song ? ctx?.songThumb?.(song) : "";
    const thumbUrl = thumbRaw ? ctx.proxyImg(ctx.sizedCover(thumbRaw, 220)) : "";

    const styleCard = (key, label, picked) => `
      <button type="button" class="np-style-card ${picked ? "picked" : ""}" data-np-style="${key}">
        <div class="np-style-pic ${key}">
          <div class="np-pic-left">
            ${key === "square"
              ? `<div class="np-pic-sq">${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="" />` : ""}</div>
                 <div class="np-pic-bar"></div>
                 <div class="np-pic-bar short"></div>`
              : `<div class="np-pic-edge">${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="" />` : ""}<div class="np-pic-fade"></div></div>
                 <div class="np-pic-edge-bar"></div>`}
          </div>
          <div class="np-pic-right">
            <span class="l1"></span>
            <span class="l2"></span>
            <span class="l3"></span>
            <span class="l4"></span>
          </div>
        </div>
        <div class="np-style-foot">
          <span>${esc(label)}</span>
          <span class="np-style-check">${picked ? UI_ICONS.check : ""}</span>
        </div>
      </button>`;

    return `
      ${pageHeadHtml("now_playing")}

      <div class="np-style-grid">
        ${styleCard("edge", "Edge to edge", !isSquare)}
        ${styleCard("square", "Square", isSquare)}
      </div>

      <div class="ms-section-title">Cover</div>
      <div class="ms-card-group">
        ${toggleRowHtml("np-anim-cov", "Moving covers", "Covers that move, for songs that have one on Apple Music or Tidal.", isMoving, hideDesc)}
        ${isMoving ? toggleRowHtml("np-anim-hq", "Sharpest moving covers", "Looks best on a big window and uses more data.", np.canvasBestQuality !== false, hideDesc) : ""}
        ${toggleRowHtml("np-yt-vid", "Music videos as covers", "Plays the song's video in the cover's place when it has one.", isVideo, hideDesc)}
        ${isMoving || isVideo ? toggleRowHtml("np-canvas-bg", "Show it behind the player too", "The moving cover also fills the background, blurred.", np.canvasBackground !== false, hideDesc) : ""}
      </div>

      <div class="ms-section-title">Lyrics</div>
      <div class="np-lyrics-sample" id="np-lyrics-sample" style="--sample-scale:${size.toFixed(2)};">
        <div class="np-sample-line dim">This is where the last line was</div>
        <div class="np-sample-line lit">This is the line being sung</div>
        <div class="np-sample-line dim">And this one comes next</div>
      </div>

      <div class="ms-card-group">
        ${sliderRowHtml("np-lyr-size", "Text size", "Scale lyrics font size across right pane & full player", `${Math.round(size * 100)}%`, { min: 0.8, max: 1.6, step: 0.05, value: size }, hideDesc)}
        ${sliderRowHtml("np-lyr-offset", "Earlier or later", "Shift synced lyrics timing forward or backward globally", offsetLabel, { min: -5, max: 5, step: 0.05, value: offsetSec }, hideDesc)}
        ${toggleRowHtml("np-lyr-romaji", "Romanise lyrics", "Writes how Korean, Japanese and Chinese lines sound under them.", isRomaji, hideDesc)}
        ${isRomaji ? toggleRowHtml("np-lyr-hangul", "Readings in Hangul (Japanese, Chinese)", "Writes the sound in Hangul instead of Latin letters.", !!np.hangulReadings, hideDesc) : ""}
        ${toggleRowHtml("np-lyr-blur", "Blur far away lines", "Lines go softer the further they are from the one being sung.", settings.lyricsBlur !== false, hideDesc)}
        ${toggleRowHtml("np-lyr-glow", "Glowing lyrics", "Held notes light up. Uses a little more of the GPU.", !!np.lyricsHighBloom, hideDesc)}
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
      </div>

      <div class="ms-section-title">Where lyrics come from</div>
      <div class="ms-card-group">
        ${toggleRowHtml("np-lyrics-order", "Use my own order", "Off picks the lyrics with the most to them, like word by word timing.", isOwnOrder, hideDesc)}
      </div>
      ${isOwnOrder ? `
        <div class="ms-row-desc" style="margin:-8px 6px 10px;">Move the one you trust most to the top, and switch off the ones you don't want.</div>
        <div class="ms-card-group">
          ${providers
            .map(
              (p, idx) => `
            <div class="provider-order-row">
              <div>
                <div class="ms-row-title" style="font-size:13px;">${idx + 1}. ${esc(p.displayName)}</div>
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
        </div>` : ""}

      <div class="ms-section-title">More</div>
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">Player Styles Studio</div>
            <div class="ms-row-desc">Switch between Flagship, Classic, Poster and Karaoke Lyrics Focus</div>
          </div>
          <button class="ms-action-btn" id="np-open-studio">Open Studio</button>
        </div>
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">MixIt Transition Editor</div>
            <div class="ms-row-desc">Customize dual-deck crossfade curves and DJ effects between tracks</div>
          </div>
          <button class="ms-action-btn" id="np-open-mixit">Edit Transitions</button>
        </div>
      </div>`;
  }

  function renderBehaviourHtml(settings, prefs, hideDesc) {
    const b = prefs.behaviour;
    return `
      ${pageHeadHtml("behaviour")}
      <div class="ms-section-title">General</div>
      <div class="ms-card-group">
        ${toggleRowHtml("bh-offline", "Offline mode", "Only play local music folders and downloaded offline tracks", !!b.offlineMode, hideDesc)}
        ${toggleRowHtml("bh-hide-explicit", "Hide explicit songs on Home", "Filter explicit items out of Home cards and carousels", !!settings.hideExplicit, hideDesc)}
        ${toggleRowHtml("bh-no-desc", "Hide descriptions in settings", "Only titles show, for short clean rows", !!b.disableSettingDescriptions, hideDesc)}
      </div>`;
  }

  function renderCustomisationHtml(settings, prefs, hideDesc, ctx) {
    const c = prefs.customisation;
    const rad = Math.max(0, Math.min(24, Number(c.coverRoundingPx ?? 18)));
    const speed = Number(c.animationSpeed ?? 1.0);
    const bq = c.blurQuality || "low";
    const bqNote =
      bq === "ultraLow"
        ? "Lightest, for older computers"
        : bq === "high"
        ? "Smoothest, uses more of the GPU"
        : "Balanced look and speed";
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

    const mods = window.MochyFeatures?.getActiveModules?.() || [];
    const activeLook = mods.find((m) => m.kind === "look" && m.enabled);
    const lookName = activeLook ? activeLook.name : "Mochy";

    // Gather up to 3 covers for live cover rounding strip
    const st = ctx?.getState?.() || {};
    const coverPool = [];
    const seenCov = new Set();
    const pushCov = (s) => {
      const th = s ? ctx?.songThumb?.(s) : "";
      if (th && !seenCov.has(th) && coverPool.length < 3) {
        seenCov.add(th);
        coverPool.push(ctx.proxyImg(ctx.sizedCover(th, 180)));
      }
    };
    (st.library?.likedSongs || []).forEach(pushCov);
    (st.library?.recentSongs || []).forEach(pushCov);
    (st.quickPicks || []).forEach(pushCov);
    for (const sec of st.homePage?.sections || []) {
      for (const it of sec.items || []) {
        if (it?.data) pushCov(it.data);
      }
    }

    return `
      ${pageHeadHtml("customisation")}

      <button type="button" class="lk-active-card" id="lk-goto-looks">
        <div class="lk-active-meta">
          <strong>${esc(lookName)}</strong>
          <span>The look all of Mochy wears. Click to try another.</span>
        </div>
        <span class="lk-active-chev">${UI_ICONS.chevron}</span>
      </button>

      <div class="ms-section-title">Covers</div>
      <div class="ms-card-group">
        ${coverPool.length ? `
          <div class="lk-covers-strip" id="lk-covers-strip">
            ${coverPool.map((u) => `<div class="lk-cover-tile" style="border-radius:${rad}px;"><img src="${esc(u)}" alt="" /></div>`).join("")}
          </div>` : ""}
        ${sliderRowHtml("cu-rounding", "Cover rounding", "Square (0 px) to rounded (24 px) across covers and cards", `${rad} px`, { min: 0, max: 24, step: 2, value: rad }, hideDesc)}
      </div>

      <div class="ms-section-title">Pages</div>
      <div class="ms-card-group">
        ${toggleRowHtml("cu-hero-auto", "Turn the Home covers by themselves", "The big cover on Home moves on every few seconds.", settings.heroAutoTurn !== false, hideDesc)}
        ${toggleRowHtml("cu-anim-bg", "Colours behind pages", "The playing song's colours drift softly in the background.", settings.animatedBackgrounds !== false, hideDesc)}
        ${toggleRowHtml("cu-scrollbars", "Show scroll bars", "A thin bar down the side of pages that scroll.", !!c.scrollBars, hideDesc)}
      </div>

      <div class="ms-section-title">Blur & motion</div>
      <div class="ms-card-group">
        ${toggleRowHtml("cu-anim", "Animations", "Pages slide, covers fly and buttons bounce.", c.animationEnabled !== false, hideDesc)}
        ${toggleRowHtml("cu-blur", "Blur", "Frosted glass under the player bar and menus.", c.blurEnabled !== false, hideDesc)}
        <div class="ms-row lk-bq-row">
          <span class="ms-row-icon"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">${ROW_GLYPHS.sparkles}</svg></span>
          <div class="ms-row-text">
            <div class="ms-row-title">Blur quality</div>
            <div class="ms-row-desc" id="cu-bq-note">${esc(bqNote)}</div>
          </div>
          <div class="lk-blur-pills">
            ${[
              ["ultraLow", "Ultra low"],
              ["low", "Low"],
              ["high", "High"]
            ]
              .map(([val, lbl]) => `<button type="button" class="ms-chip ${bq === val ? "active" : ""}" data-cu-bq="${val}">${lbl}</button>`)
              .join("")}
          </div>
        </div>
        ${toggleRowHtml("cu-el-blur", "Soft edges", "Lyrics and lists melt away at the edges instead of being cut.", c.elementBlur !== false, hideDesc)}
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
      </div>

      <div class="ms-section-title">Performance</div>
      <div class="ms-card-group">
        ${toggleRowHtml("cu-efficient", "Reduce GPU usage", "Lighter blurs and calmer motion. Scrolling stays just as smooth.", !!c.efficientRendering, hideDesc)}
      </div>

      <div class="ms-section-title">Typeface</div>
      <div class="ms-card-group">
        <div class="cu-font-preview" id="cu-font-preview" style="font-family:'${esc(c.fontFamily || "Inter")}',sans-serif;font-weight:${c.fontWeight || 600};letter-spacing:${c.letterSpacing ?? -0.01}em;">
          <span>Mochy Music · Tiếng Việt &amp; Aa Bb Cc</span>
          <em>Âm nhạc mượt mà cùng lời bài hát đồng bộ từng chữ.</em>
        </div>
        ${selectRowHtml("cu-font-family", "Typeface", "Font used across titles, player & synced lyrics", fontOpts, c.fontFamily || "Inter", hideDesc, { isFont: true })}
        ${sliderRowHtml("cu-font-weight", "Display weight", "Adjust crispness of headings", `${c.fontWeight || 600}`, { min: 400, max: 800, step: 100, value: c.fontWeight || 600 }, hideDesc)}
        ${sliderRowHtml("cu-letter-spacing", "Letter spacing", "Tight editorial tracking or airy spacing", `${Number(c.letterSpacing ?? -0.01).toFixed(2)} em`, { min: -0.04, max: 0.08, step: 0.01, value: c.letterSpacing ?? -0.01 }, hideDesc)}
      </div>`;
  }

  function renderModulesHtml(ctx) {
    const mods = (window.MochyFeatures?.getActiveModules?.() || []).filter(
      (m) => m && !m.builtIn && !String(m.id || "").startsWith("builtin-") && !String(m.id || "").toLowerCase().includes("liquid-glass")
    );
    const lookMods = mods.filter((m) => m.kind === "look");
    const sourceMods = mods.filter((m) => m.kind !== "look");
    const view = modalState.modulesView || "hub";

    if (view === "sources" || view === "looks") {
      const isLooks = view === "looks";
      const list = isLooks ? lookMods : sourceMods;
      return `
        <div class="ms-pane-head sub">
          <div class="ms-sub-left">
            <button class="ms-back-pill" id="mod-back-hub">${UI_ICONS.arrowLeft}<span>Module Manager</span></button>
            <h3 class="ms-pane-title">${isLooks ? "Looks" : "Sources"}</h3>
          </div>
          <div class="ms-sub-actions">
            <button class="ms-mini-btn" id="mod-install-btn">+ Choose a file</button>
          </div>
        </div>
        ${list.length
          ? `<div class="mod-grid">
              ${list
                .map(
                  (m) => `
                <div class="mod-card ${m.enabled ? "on" : ""}">
                  ${m.previewColors?.length ? `<div class="mod-swatches">${m.previewColors.map((col) => `<i style="background:${esc(col)}"></i>`).join("")}</div>` : ""}
                  <div class="mod-info">
                    <strong>${esc(m.name)} <em>v${esc(m.version || "1.0")}</em></strong>
                    <span>${esc(m.description || "")}</span>
                    ${m.author ? `<div class="mod-author">by ${esc(m.author)}</div>` : ""}
                  </div>
                  <div class="mod-ctrl">
                    <button class="toggle-switch ${m.enabled ? "on" : ""}" data-mod-toggle="${esc(m.id)}" data-mod-on="${m.enabled ? "1" : "0"}"></button>
                    <button class="ms-mini-btn danger" data-mod-rm="${esc(m.id)}">Remove</button>
                  </div>
                </div>`
                )
                .join("")}
            </div>`
          : `<div class="ms-card-group">
              <div class="ms-row">
                <div class="ms-row-text">
                  <div class="ms-row-title">No ${isLooks ? "look" : "source"} modules installed</div>
                  <div class="ms-row-desc">Install a .zip or .json module file from your computer to customize Mochy.</div>
                </div>
                <button class="ms-action-btn" id="mod-install-empty">Choose a file</button>
              </div>
            </div>`}`;
    }

    if (view === "store") {
      return `
        <div class="ms-pane-head sub">
          <div class="ms-sub-left">
            <button class="ms-back-pill" id="mod-back-hub">${UI_ICONS.arrowLeft}<span>Module Manager</span></button>
            <h3 class="ms-pane-title">Module store</h3>
          </div>
        </div>
        <div class="ms-card-group">
          <div class="ms-row">
            <div class="ms-row-text">
              <div class="ms-row-title">Community Looks &amp; Sources</div>
              <div class="ms-row-desc">Download Mochy .mochypck / .zip / .json modules and load them below. All code modules are scanned before enabling.</div>
            </div>
            <button class="ms-action-btn primary" id="mod-install-btn">Choose a file</button>
          </div>
        </div>`;
    }

    return `
      ${pageHeadHtml("modules", "Module Manager")}

      <button type="button" class="mod-store-card" id="mod-open-store">
        <img class="mod-store-pic" src="modules-box.webp" alt="" />
        <div class="mod-store-meta">
          <strong>Module store</strong>
          <span>Sources and looks other people made</span>
        </div>
        <span class="mod-store-chev">${UI_ICONS.chevron}</span>
      </button>

      <div class="mod-shelves-row">
        <button type="button" class="mod-shelf-tile" data-mod-shelf="sources">
          <span class="mod-shelf-ico">${UI_ICONS.plug}</span>
          <span class="mod-shelf-meta">
            <strong>Sources</strong>
            <span>${sourceMods.length} ${sourceMods.length === 1 ? "module" : "modules"}</span>
          </span>
        </button>
        <button type="button" class="mod-shelf-tile" data-mod-shelf="looks">
          <span class="mod-shelf-ico gold">${UI_ICONS.sparkles}</span>
          <span class="mod-shelf-meta">
            <strong>Looks</strong>
            <span>${lookMods.length} ${lookMods.length === 1 ? "module" : "modules"}</span>
          </span>
        </button>
      </div>

      <div class="mod-adder-card">
        <div class="mod-adder-title">Add modules</div>
        <div class="mod-adder-row">
          <label class="mod-link-field">
            <span class="mod-link-ico">${UI_ICONS.link}</span>
            <input type="text" id="mod-link-input" placeholder="Paste a module link" value="${esc(modalState.moduleLinkDraft || "")}" autocomplete="off" spellcheck="false" />
          </label>
          <button type="button" class="ms-action-btn primary ${modalState.moduleLinkDraft?.trim() ? "" : "hidden"}" id="mod-add-link-btn">Add</button>
          <button type="button" class="ms-action-btn mod-pick-btn" id="mod-install-btn">${UI_ICONS.folder}<span>Choose a file</span></button>
        </div>
        <div class="mod-adder-foot">
          <span>Links, .mochypck packs and .zip files all work.</span>
        </div>
      </div>

      ${mods.length ? `
        <div class="ms-section-title" style="margin-top:16px;">Installed (${mods.length})</div>
        <div class="mod-grid">
          ${mods
            .map(
              (m) => `
            <div class="mod-card ${m.enabled ? "on" : ""}">
              <div class="mod-info">
                <strong>${esc(m.name)} <em>v${esc(m.version || "1.0")}</em></strong>
                <span>${esc(m.description || "")}</span>
              </div>
              <div class="mod-ctrl">
                <button class="toggle-switch ${m.enabled ? "on" : ""}" data-mod-toggle="${esc(m.id)}" data-mod-on="${m.enabled ? "1" : "0"}"></button>
                <button class="ms-mini-btn danger" data-mod-rm="${esc(m.id)}">Remove</button>
              </div>
            </div>`
            )
            .join("")}
        </div>` : ""}`;
  }

  function renderImportSyncHtml(ctx) {
    const ytAuth = ctx.getYtAuth?.() || { signedIn: false };
    return `
      ${pageHeadHtml("import")}
      <div class="ms-section-title">Bring playlists over</div>
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">Import from Spotify, Apple Music, CSV or text</div>
            <div class="ms-row-desc">Paste a track list or playlist URL and match every track automatically</div>
          </div>
          <button class="ms-action-btn primary" id="imp-open-importer">Open Importer</button>
        </div>
      </div>
      <div class="ms-section-title">YouTube Music sync</div>
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">${ytAuth.signedIn ? esc(ytAuth.name || "Signed in") : "Not signed in"}</div>
            <div class="ms-row-desc">${ytAuth.signedIn ? "Sync your YouTube Music Liked Songs into Mochy" : "Sign in to sync your YouTube Music library"}</div>
          </div>
          <div style="display:flex;gap:8px;">
            ${ytAuth.signedIn
              ? `<button class="ms-action-btn primary" id="int-yt-sync">Sync Liked</button>`
              : `<button class="ms-action-btn primary" id="int-yt-signin">Sign In</button>`}
          </div>
        </div>
      </div>`;
  }

  function renderStorageHtml(settings, prefs, hideDesc) {
    const st = modalState.storageStats;
    return `
      ${pageHeadHtml("storage")}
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
          <button class="ms-action-btn" id="st-clear-cache-btn">Clear stream, lyrics &amp; cover cache</button>
        </div>
      </div>

      <div class="ms-section-title">Transfer &amp; Backup</div>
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
      ${pageHeadHtml("local")}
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
    const integ = prefs.integrations || {};
    const ytAuth = ctx.getYtAuth?.() || { signedIn: false };

    return `
      ${pageHeadHtml("integrations")}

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
      </div>`;
  }

  function renderAdvancedHtml(settings, prefs, hideDesc) {
    const ex = prefs.experimental || {};
    return `
      ${pageHeadHtml("advanced")}
      <div class="ms-section-title">Diagnostics</div>
      <div class="ms-card-group">
        ${toggleRowHtml("ex-stream-toast", "Show where songs play from", "Display stream codec & source toast on track start", !!ex.showStreamSourceToast, hideDesc)}
        <div class="ms-btn-row" style="margin-top:6px;">
          <button class="ms-action-btn" id="ex-diag-btn">Inspect Playback Diagnostics</button>
          <button class="ms-action-btn" id="ex-about-btn">About &amp; Credits (GPL-3.0)</button>
        </div>
        ${modalState.diagnosticsInfo ? `<pre class="ms-diag-box">${esc(modalState.diagnosticsInfo)}</pre>` : ""}
      </div>
      <div class="ms-section-title">Reset</div>
      <div class="ms-card-group">
        <div class="ms-row">
          <div class="ms-row-text">
            <div class="ms-row-title">Reset all settings to default</div>
            <div class="ms-row-desc">Keeps your library, likes and playlists intact</div>
          </div>
          <button class="ms-action-btn danger" id="ex-reset-prefs-btn">Reset settings</button>
        </div>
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

    const closeBtn = layer.querySelector("#sp-close");
    if (closeBtn) {
      closeBtn.onclick = (e) => {
        e.stopPropagation();
        closeSettings();
      };
    }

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

    bindToggle("pb-autoplay", () => getPb().autoplay !== false, (v) => (getPb().autoplay = v));
    bindToggle("pb-even-out", () => !!getS().normalizeVolume, (v) => (getS().normalizeVolume = v));
    bindToggle("pb-pause-mute", () => !!getPb().pauseWhenMuted, (v) => (getPb().pauseWhenMuted = v));
    bindToggle("pb-save-state", () => getPb().saveLastState !== false, (v) => (getPb().saveLastState = v));
    bindToggle("pb-keep-shuffle", () => getPb().keepShuffleOn !== false, (v) => (getPb().keepShuffleOn = v));
    bindToggle("pb-skip-silence", () => !!getPb().skipSilence, (v) => (getPb().skipSilence = v));
    bindToggle("pb-dont-skip", () => !!getPb().dontSkipOnFailure, (v) => (getPb().dontSkipOnFailure = v), true);
    bindSlider("pb-skip-timeout", (v) => `${Math.round(v)} s`, (v) => (getPb().skipTimeoutSec = Math.round(v)));

    document.getElementById("aq-open-downloads")?.addEventListener("click", () => {
      closeSettings();
      ctx.pushRoute?.({ type: "downloads" });
    });
    document.getElementById("imp-open-importer")?.addEventListener("click", () => {
      closeSettings();
      window.MochyFeatures?.openImporterModal?.(ctx);
    });
    document.getElementById("prof-open-page")?.addEventListener("click", () => {
      closeSettings();
      ctx.pushRoute?.({ type: "profile" });
    });
    document.getElementById("prof-add-btn")?.addEventListener("click", () => {
      closeSettings();
      window.MochyFeatures?.openProfileEditorModal?.(ctx, null);
    });
    layer.querySelectorAll("[data-prof-switch]").forEach((btn) => {
      btn.onclick = async () => {
        const pid = btn.dataset.profSwitch;
        const needsPin = btn.dataset.profPin === "1";
        let pin = null;
        if (needsPin) {
          pin = window.prompt("Enter profile PIN:");
          if (pin === null) return;
        }
        try {
          const [snap, newSettings, profiles] = await ctx.invoke("profile_switch", { id: pid, pin });
          if (profiles) window.MochyFeatures?.setProfiles?.(profiles);
          ctx.onProfileSwitched?.(snap, newSettings);
          rerender();
        } catch (err) {
          ctx.showError?.(String(err));
        }
      };
    });

    layer.querySelectorAll("[data-np-style]").forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.npStyle;
        getNp().squarePlayer = key === "square";
        const ps = getP().playerStyle || (getP().playerStyle = { active: "flagship", posterVisualizer: true, showFormatBadge: true });
        ps.active = "flagship";
        ps.style = "flagship";
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    });
    bindToggle("np-anim-cov", () => getNp().animatedCovers !== false, (v) => (getNp().animatedCovers = v), true);
    bindToggle("np-anim-hq", () => getNp().canvasBestQuality !== false, (v) => (getNp().canvasBestQuality = v));
    bindToggle("np-yt-vid", () => !!getNp().ytVideoBackground, (v) => (getNp().ytVideoBackground = v), true);
    bindToggle("np-canvas-bg", () => getNp().canvasBackground !== false, (v) => (getNp().canvasBackground = v));

    document.getElementById("np-open-studio")?.addEventListener("click", () => {
      closeSettings();
      window.MochyPlayerStyles?.openStudio?.(ctx);
    });
    document.getElementById("np-open-mixit")?.addEventListener("click", () => {
      closeSettings();
      window.MochyFeatures?.openMixItModal(ctx);
    });
    bindSlider(
      "np-lyr-size",
      (v) => `${Math.round(v * 100)}%`,
      (v) => (getS().lyricsSize = v),
      (v) => {
        const sample = document.getElementById("np-lyrics-sample");
        if (sample) sample.style.setProperty("--sample-scale", Number(v).toFixed(2));
      }
    );
    bindSlider(
      "np-lyr-offset",
      (v) => (Math.abs(v) < 0.005 ? "On time" : `${v > 0 ? "+" : ""}${v.toFixed(2)}s`),
      (v) => (getNp().lyricsOffsetMs = Math.round(v * 1000))
    );
    bindToggle("np-lyr-romaji", () => getNp().showRomaji !== false, (v) => (getNp().showRomaji = v), true);
    bindToggle("np-lyr-hangul", () => !!getNp().hangulReadings, (v) => (getNp().hangulReadings = v));
    bindToggle("np-lyr-blur", () => getS().lyricsBlur !== false, (v) => (getS().lyricsBlur = v));
    bindToggle("np-lyr-glow", () => !!getNp().lyricsHighBloom, (v) => { getNp().lyricsHighBloom = v; getS().lyricsGlow = v; });
    bindToggle("np-lyrics-order", () => !!getNp().lyricsOrderOverride, (v) => (getNp().lyricsOrderOverride = v), true);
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

    document.getElementById("lk-goto-looks")?.addEventListener("click", () => {
      modalState.category = "modules";
      modalState.modulesView = "looks";
      renderSettingsPage(ctx, { animateSwitch: true, switchDir: 1 });
    });

    bindSlider("cu-rounding", (v) => `${Math.round(v)} px`, (v) => (getCu().coverRoundingPx = Math.round(v)), (v) => {
      const r = Math.round(v);
      document.querySelectorAll("#lk-covers-strip .lk-cover-tile").forEach((t) => {
        t.style.borderRadius = `${r}px`;
      });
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
    layer.querySelectorAll("[data-cu-bq]").forEach((btn) => {
      btn.onclick = async () => {
        getCu().blurQuality = btn.dataset.cuBq;
        ctx.applyAllEffects();
        await saveAndRerender();
      };
    });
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
    bindToggle("cu-scrollbars", () => !!getCu().scrollBars, (v) => (getCu().scrollBars = v));
    bindToggle("cu-blur", () => getCu().blurEnabled !== false, (v) => (getCu().blurEnabled = v));
    bindToggle("cu-el-blur", () => getCu().elementBlur !== false, (v) => (getCu().elementBlur = v));
    bindToggle("cu-anim", () => getCu().animationEnabled !== false, (v) => (getCu().animationEnabled = v));
    bindToggle("cu-efficient", () => !!getCu().efficientRendering, (v) => (getCu().efficientRendering = v));

    document.getElementById("mod-back-hub")?.addEventListener("click", () => {
      modalState.modulesView = "hub";
      renderSettingsPage(ctx, { animateSwitch: true, switchDir: -1 });
    });
    document.getElementById("mod-open-store")?.addEventListener("click", () => {
      modalState.modulesView = "store";
      renderSettingsPage(ctx, { animateSwitch: true, switchDir: 0 });
    });
    layer.querySelectorAll("[data-mod-shelf]").forEach((btn) => {
      btn.onclick = () => {
        modalState.modulesView = btn.dataset.modShelf;
        renderSettingsPage(ctx, { animateSwitch: true, switchDir: 0 });
      };
    });
    const modLinkInp = document.getElementById("mod-link-input");
    const modAddBtn = document.getElementById("mod-add-link-btn");
    if (modLinkInp) {
      modLinkInp.oninput = () => {
        modalState.moduleLinkDraft = modLinkInp.value;
        modAddBtn?.classList.toggle("hidden", !modLinkInp.value.trim());
      };
      modLinkInp.onkeydown = (e) => {
        if (e.key === "Enter" && modLinkInp.value.trim()) modAddBtn?.click();
      };
    }
    if (modAddBtn) {
      modAddBtn.onclick = () => {
        const url = (modalState.moduleLinkDraft || "").trim();
        if (!url) return;
        ctx.showToast?.("Download the .zip / .json pack from that link and pick it via 'Choose a file'.");
        modalState.moduleLinkDraft = "";
        rerender();
      };
    }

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
    const handlePickModuleFile = async () => {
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
    };
    document.getElementById("mod-install-btn")?.addEventListener("click", handlePickModuleFile);
    document.getElementById("mod-install-empty")?.addEventListener("click", handlePickModuleFile);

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
    body.innerHTML = listBodyHtml(ctx);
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
        modalState.modulesView = "hub";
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
        modalState.modulesView = "hub";
      }
      if (modalState.category === "storage") loadStorageStats(ctx);
      renderSettingsPage(ctx);
      if (!modalState.open) showLayer(layer);
    },
    close: closeSettings
  };
})();
