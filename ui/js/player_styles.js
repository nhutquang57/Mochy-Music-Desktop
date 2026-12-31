(() => {
  "use strict";

  const STYLES = [
    { id: "flagship", name: "Flagship", tag: "Default", desc: "Ambient WebGL mesh, edge-to-edge or square cover, synced word-by-word lyrics & auto-hiding controls" },
    { id: "classic", name: "Classic", tag: "Clean", desc: "3D tiltable album art with floor reflection and balanced centered controls" },
    { id: "poster", name: "Poster", tag: "Editorial", desc: "Giant circular cover, radial Cover Ring visualizer & expressive huge lyrics" },
    { id: "lyrics", name: "Lyrics", tag: "Karaoke", desc: "Immersive edge-to-edge word-by-word lyrics with bloom & fluid wave scroll" }
  ];

  const VALID_STYLE_IDS = new Set(STYLES.map((s) => s.id));
  const CONTROLS_IDLE_MS = 1600;
  const VOLUME_FOLD_MS = 2200;
  const VOLUME_OPEN_H = 168;

  let studioState = {
    open: false,
    previewIdx: 0,
    editing: false
  };

  let activeStyleHost = null;
  let studioCleanup = null;

  const fpUi = {
    volumeOpen: false,
    volumeDragging: false,
    volumeFoldTimer: 0,
    openMenu: null, // "lyrics" | "more" | null
    idleTimer: 0,
    controlsHidden: false,
    cornersDim: false,
    pointer: null,
    isFullscreen: false,
    cleanup: null,
    lastCtx: null
  };

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normalizeStyleId(id) {
    return VALID_STYLE_IDS.has(id) ? id : "flagship";
  }

  function getStyleConfig(ctx) {
    const prefs = ctx.getSettings()?.prefs || {};
    const ps = prefs.playerStyle || {};
    return {
      style: normalizeStyleId(ps.style || ps.active || "flagship"),
      posterVisualizer: ps.posterVisualizer !== false,
      showFormatBadge: ps.showFormatBadge !== false
    };
  }

  function setStyleConfig(ctx, patch) {
    const s = ctx.getSettings();
    s.prefs = s.prefs || {};
    const next = { ...getStyleConfig(ctx), ...patch };
    next.style = normalizeStyleId(patch.style || patch.active || next.style);
    next.active = next.style;
    s.prefs.playerStyle = next;
    ctx.saveSettings(false);
  }

  function formatBadgeText(ctx) {
    const meta = ctx.getStreamMeta?.();
    const song = ctx.getState().currentSong;
    if (song?.source === "local") return "LOCAL";
    if (song?.source === "download") return "OFFLINE";
    if (meta?.codec) {
      const c = meta.codec.toUpperCase();
      if (c.includes("OPUS")) return "OPUS";
      if (c.includes("FLAC")) return "FLAC";
      if (c.includes("MP4A") || c.includes("AAC")) return "AAC";
      return c.slice(0, 6);
    }
    return "HI-FI";
  }

  function activeLyricLineInfo(ctx) {
    const st = ctx.getState();
    const lyr = st.currentLyrics;
    if (!lyr?.lines?.length) return { current: null, next: null, index: -1 };
    const offsetSec = ((ctx.getLyricsOffsetMs?.() || 0) + Number(ctx.getSettings()?.prefs?.nowPlaying?.lyricsOffsetMs || 0)) / 1000;
    const t = st.currentTime + offsetSec;
    const lines = lyr.lines;
    let lo = 0;
    let hi = lines.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].time <= t) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return {
      current: idx >= 0 ? lines[idx] : null,
      next: idx + 1 < lines.length ? lines[idx + 1] : null,
      index: idx
    };
  }

  function songSubline(ctx, song, squareMode) {
    if (!song) return "Pick a song";
    const album = song.album?.name || "";
    const artists = ctx.artistNames(song);
    if (!album) return artists;
    return squareMode ? `${artists} — ${album}` : `${album} - ${artists}`;
  }

  // Top-left (Windows/Linux) or top-right (macOS) floating circular Close & Fullscreen discs
  function topDiscsHtml(ctx) {
    const st = ctx.getState();
    const I = ctx.ICONS;
    const isMac = st.platform === "macos";
    const closeBtn = `<button type="button" class="fp-disc fp-top-disc" id="fp-close-btn" title="Close (Esc)" aria-label="Close full player">${I.close}</button>`;
    const fsBtn = `<button type="button" class="fp-disc fp-top-disc ${fpUi.isFullscreen ? "active" : ""}" id="fp-fullscreen-btn" title="${fpUi.isFullscreen ? "Exit Fullscreen" : "Fullscreen"}" aria-label="Toggle fullscreen">${I.expand}</button>`;
    return `
      <div class="fp-drag-strip" data-tauri-drag-region></div>
      <div class="fp-top-discs ${isMac ? "mac" : "win"}">
        ${isMac ? `${fsBtn}${closeBtn}` : `${closeBtn}${fsBtn}`}
      </div>`;
  }

  // Bottom-right corner stack: optional sleep badge, expanding vertical volume pill, lyrics source, more, queue
  function cornerStackHtml(ctx) {
    const st = ctx.getState();
    const I = ctx.ICONS;
    const level = st.isMuted ? 0 : Math.max(0, Math.min(1, st.volume ?? 0.85));
    const pctNum = Math.round(level * 100);
    const speakerIcon = level <= 0.001 ? I.mute : I.volume;
    const sleepLabel = window.MochyFeatures?.getSleepLabel?.() || "";
    const isQueue = st.fullPlayerMode === "queue";

    return `
      <div class="fp-corner-stack" id="fp-corner-stack">
        ${sleepLabel ? `
          <button type="button" class="fp-sleep-badge" id="fp-sleep-badge" title="Sleep Timer">
            ${I.clock}
            <span>${esc(sleepLabel)}</span>
          </button>
        ` : ""}

        <div class="fp-vol-wrap ${fpUi.volumeOpen ? "open" : ""}" id="fp-vol-wrap">
          <span class="fp-vol-pct" id="fp-vol-pct">${pctNum}%</span>
          <div class="fp-vol-pill" id="fp-vol-pill" role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pctNum}" title="Volume (click or drag)">
            <div class="fp-vol-pill-fill" id="fp-vol-pill-fill" style="height:${(level * 100).toFixed(1)}%"></div>
            <span class="fp-vol-ico" id="fp-vol-ico">${speakerIcon}</span>
          </div>
        </div>

        <button type="button" class="fp-disc ${fpUi.openMenu === "lyrics" ? "active" : ""}" id="fp-lyrics-src-btn" title="Lyrics options & providers" aria-label="Lyrics options">${I.lyrics}</button>
        <button type="button" class="fp-disc ${fpUi.openMenu === "more" ? "active" : ""}" id="fp-more-btn" title="More actions" aria-label="More actions">${I.more}</button>

        <button type="button" class="fp-queue-trigger ${isQueue ? "active" : ""}" id="fp-mode-queue" title="${isQueue ? "Show Lyrics" : "Show Queue"}">
          <span class="fp-queue-label">Queue</span>
          <span class="fp-disc ${isQueue ? "active" : ""}">${I.queue}</span>
        </button>
      </div>
      <div class="fp-corner-popover-host" id="fp-corner-popover-host"></div>`;
  }

  // Modern Mochy-Desktop 2.1.0 transport row ([Shuffle] [Prev] [Play] [Next] [Repeat])
  function modernTransportHtml(ctx) {
    const st = ctx.getState();
    const I = ctx.ICONS;
    const repeatIcon = st.repeatMode === "one" ? I.repeatOne : I.repeat;
    return `
      <div class="fp-transport-wrap">
        <div class="fp-transport fp-modern-transport">
          <button type="button" class="fp-mode-btn ${st.shuffleEnabled ? "active" : ""}" id="fp-shuffle-btn" title="Shuffle">
            ${I.shuffle}
          </button>
          <button type="button" class="fp-round-btn" id="fp-prev-btn" title="Previous"></button>
          <button type="button" class="fp-round-btn play" id="fp-play-btn" title="Play / Pause"></button>
          <button type="button" class="fp-round-btn" id="fp-next-btn" title="Next"></button>
          <button type="button" class="fp-mode-btn ${st.repeatMode !== "off" ? "active" : ""}" id="fp-repeat-btn" title="Repeat">
            ${repeatIcon}
          </button>
        </div>
      </div>`;
  }

  function seekLineHtml(ctx) {
    const st = ctx.getState();
    const pct = st.duration > 0 ? Math.min(100, (st.currentTime / st.duration) * 100) : 0;
    return `
      <div class="fp-seek-track slider-track" id="fp-seek-track">
        <div class="fp-seek-rail slider-rail">
          <div class="fp-seek-fill slider-fill" id="fp-seek-fill" style="width:${pct.toFixed(2)}%"></div>
        </div>
      </div>`;
  }

  function timeRowHtml(ctx) {
    const st = ctx.getState();
    return `
      <div class="fp-time-row">
        <span id="fp-time-cur">${ctx.formatTime(st.currentTime)}</span>
        <span id="fp-time-dur">${ctx.formatTime(st.duration)}</span>
      </div>`;
  }

  // Legacy compact transport used only by Classic / Poster / Lyrics Focus presets in Styles Studio
  function transportControlsHtml(ctx, opts = {}) {
    const st = ctx.getState();
    const I = ctx.ICONS;
    const pct = st.duration > 0 ? Math.min(100, (st.currentTime / st.duration) * 100) : 0;
    const repeatIcon = st.repeatMode === "one" ? I.repeatOne : I.repeat;
    const compact = !!opts.compact;

    return `
      <div class="fp-controls-stack ${compact ? "compact" : ""}">
        ${opts.hideSeek ? "" : `
          <div class="seek-row">
            <span class="seek-time" id="fp-time-cur">${ctx.formatTime(st.currentTime)}</span>
            <div class="slider-track" id="fp-seek-track">
              <div class="slider-rail">
                <div class="slider-fill" id="fp-seek-fill" style="width:${pct.toFixed(2)}%"></div>
              </div>
            </div>
            <span class="seek-time right" id="fp-time-dur">${ctx.formatTime(st.duration)}</span>
          </div>
        `}
        <div class="fp-transport fp-modern-transport">
          <button type="button" class="fp-mode-btn ${st.shuffleEnabled ? "active" : ""}" id="fp-shuffle-btn" title="Shuffle">${I.shuffle}</button>
          <button type="button" class="fp-round-btn" id="fp-prev-btn" title="Previous"></button>
          <button type="button" class="fp-round-btn play" id="fp-play-btn" title="Play / Pause"></button>
          <button type="button" class="fp-round-btn" id="fp-next-btn" title="Next"></button>
          <button type="button" class="fp-mode-btn ${st.repeatMode !== "off" ? "active" : ""}" id="fp-repeat-btn" title="Repeat">${repeatIcon}</button>
        </div>
      </div>`;
  }

  // Mochy-Desktop 2.1.0 Queue Panel (History + Clear, Now playing, Playing next + Shuffle/Repeat toggles)
  function renderMochyQueueHtml(ctx) {
    const st = ctx.getState();
    const I = ctx.ICONS;
    const q = st.queue || [];
    const curIdx = Math.max(0, Math.min(q.length - 1, st.currentIndex || 0));
    const historyStart = Math.max(0, curIdx - 30);
    const history = q.slice(historyStart, curIdx).map((s, k) => ({ song: s, index: historyStart + k }));
    const nowSong = q[curIdx] ? { song: q[curIdx], index: curIdx } : null;
    const upcoming = q.slice(curIdx + 1, curIdx + 61).map((s, k) => ({ song: s, index: curIdx + 1 + k }));
    const repeatIcon = st.repeatMode === "one" ? I.repeatOne : I.repeat;

    const rowHtml = (item, kind) => {
      const thumb = ctx.songThumb(item.song);
      const artUrl = thumb ? ctx.proxyImg(ctx.sizedCover(thumb, 120)) : "";
      const isNow = kind === "now";
      const isHist = kind === "history";
      return `
        <div class="fpq-row ${isNow ? "now" : ""} ${isHist ? "history" : ""}" data-fpq-play="${item.index}">
          <div class="fpq-thumb">
            ${artUrl ? `<img src="${esc(artUrl)}" alt="" loading="lazy" />` : `<span class="fpq-thumb-empty">${I.music}</span>`}
            ${isNow ? `<div class="fpq-now-badge">${I.volume}</div>` : ""}
          </div>
          <div class="fpq-meta">
            <div class="fpq-title">${esc(item.song.title || "Untitled")}</div>
            <div class="fpq-artist">${esc(ctx.artistNames(item.song))}</div>
          </div>
          ${kind === "upcoming" ? `
            <button type="button" class="fpq-remove-btn" data-fpq-remove="${item.index}" title="Remove from queue">${I.close}</button>
          ` : ""}
        </div>`;
    };

    return `
      <div class="fpq-panel">
        <div class="fpq-scroll" id="fpq-scroll">
          ${history.length ? `
            <div class="fpq-head">
              <h3>History</h3>
              <button type="button" class="fpq-clear-btn" id="fpq-clear-btn">Clear</button>
            </div>
            ${history.map((it) => rowHtml(it, "history")).join("")}
          ` : ""}

          <div class="fpq-head" id="fpq-now-anchor">
            <h3>Now playing</h3>
          </div>
          ${nowSong ? rowHtml(nowSong, "now") : `<div class="fpq-empty">Nothing playing right now.</div>`}

          <div class="fpq-head">
            <h3>Playing next</h3>
            <div class="fpq-toggles">
              <button type="button" class="fpq-toggle ${st.shuffleEnabled ? "on" : ""}" id="fpq-shuffle-btn" title="Shuffle">${I.shuffle}</button>
              <button type="button" class="fpq-toggle ${st.repeatMode !== "off" ? "on" : ""}" id="fpq-repeat-btn" title="Repeat">${repeatIcon}</button>
            </div>
          </div>
          ${upcoming.length
            ? upcoming.map((it) => rowHtml(it, "upcoming")).join("")
            : `<div class="fpq-empty">Nothing's queued after this song yet.</div>`
          }
        </div>
      </div>`;
  }

  function rightColumnHtml(ctx) {
    const st = ctx.getState();
    return `
      <div class="fp-right-column fp-mochy-right">
        ${st.fullPlayerMode === "queue"
          ? renderMochyQueueHtml(ctx)
          : `<div class="fp-lyrics-pane">
               <div class="fp-lyrics-stage" id="fp-lyrics-stage">${ctx.buildSyncedLyricsBodyHtml(true)}</div>
             </div>`
        }
      </div>`;
  }

  // Edge to edge look (exact port of dissolve_column + CoverColumn + info_block in player.rs)
  function renderEdgeToEdgeHtml(ctx) {
    const st = ctx.getState();
    const song = st.currentSong;
    const thumb = ctx.songThumb(song);
    const np = ctx.getSettings()?.prefs?.nowPlaying || {};
    const animEnabled = np.animatedCovers !== false;
    const animUrl = animEnabled && song ? ctx.getAnimatedCoverUrl?.(song.id) || "" : "";
    const artSrc = thumb ? ctx.proxyImg(ctx.sizedCover(thumb, 1000)) : "";

    return `
      <div class="fp-panel-shade"></div>
      <div class="full-player-body style-edge">
        <div class="fp-edge-left">
          ${artSrc ? `<div class="fp-edge-reflection" aria-hidden="true"><img src="${esc(artSrc)}" alt="" /></div>` : ""}
          <div class="fp-cover-deck fp-edge-cover ${st.isPlaying ? "" : "paused"}" id="fp-cover-dbltap" title="Double-click to Like!">
            ${artSrc ? `<img src="${esc(artSrc)}" alt="" />` : `<div class="fp-cover-empty">${ctx.ICONS.mochy}</div>`}
            ${animUrl ? `<video class="fp-cover-video" id="fp-cover-video" src="${esc(animUrl)}" autoplay loop muted playsinline preload="auto"></video>` : ""}
          </div>
          <div class="fp-edge-shade"></div>
          <div class="fp-edge-info">
            <div class="fp-info-lift">
              <button type="button" class="fp-song-info-pill" id="fp-song-info-btn" title="About song & stream info">
                <span class="fp-edge-title">${esc(song?.title || "Nothing playing")}</span>
                <span class="fp-edge-sub">${esc(songSubline(ctx, song, false))}</span>
              </button>
              <div class="fp-seek-wrap">${seekLineHtml(ctx)}</div>
              ${timeRowHtml(ctx)}
            </div>
            ${modernTransportHtml(ctx)}
          </div>
        </div>
        ${rightColumnHtml(ctx)}
      </div>`;
  }

  // Square look (exact port of player_square.rs)
  function renderFlagshipHtml(ctx) {
    const st = ctx.getState();
    const song = st.currentSong;
    const thumb = ctx.songThumb(song);
    const np = ctx.getSettings()?.prefs?.nowPlaying || {};
    const animEnabled = np.animatedCovers !== false;
    const animUrl = animEnabled && song ? ctx.getAnimatedCoverUrl?.(song.id) || "" : "";
    const artSrc = thumb ? ctx.proxyImg(ctx.sizedCover(thumb, 900)) : "";

    return `
      <div class="fp-sq-shade"></div>
      <div class="full-player-body style-flagship style-square">
        <div class="fp-sq-left">
          <div class="fp-sq-stage">
            <div class="fp-cover-deck fp-sq-cover fp-tilt-cover ${st.isPlaying ? "" : "paused"}" id="fp-cover-dbltap" title="Double-click to Like!">
              ${artSrc ? `<img src="${esc(artSrc)}" alt="" />` : `<div class="fp-cover-empty">${ctx.ICONS.mochy}</div>`}
              ${animUrl ? `<video class="fp-cover-video" id="fp-cover-video" src="${esc(animUrl)}" autoplay loop muted playsinline preload="auto"></video>` : ""}
              <div class="fp-cover-glare"></div>
            </div>
            <div class="fp-sq-info">
              <div class="fp-sq-seek-box">
                ${timeRowHtml(ctx)}
                <div class="fp-seek-wrap">${seekLineHtml(ctx)}</div>
              </div>
              <button type="button" class="fp-song-info-pill square" id="fp-song-info-btn" title="About song & stream info">
                <span class="fp-sq-title">${esc(song?.title || "Nothing playing")}</span>
                <span class="fp-sq-sub">${esc(songSubline(ctx, song, true))}</span>
              </button>
              ${modernTransportHtml(ctx)}
            </div>
          </div>
        </div>
        ${rightColumnHtml(ctx)}
      </div>`;
  }

  function renderClassicHtml(ctx, cfg) {
    const st = ctx.getState();
    const song = st.currentSong;
    const thumb = ctx.songThumb(song);
    const liked = song ? ctx.isLiked(song.id) : false;
    const imgSrc = thumb ? ctx.proxyImg(ctx.sizedCover(thumb, 900)) : "";

    return `
      <div class="full-player-body style-classic">
        <div class="classic-stage">
          <div class="classic-art-wrap">
            <div class="fp-cover-deck fp-tilt-cover classic-cover ${st.isPlaying ? "" : "paused"}" id="fp-cover-dbltap" title="Double-click to Like!">
              ${imgSrc ? `<img src="${esc(imgSrc)}" alt="" />` : `<div class="fp-cover-empty">${ctx.ICONS.mochy}</div>`}
              <div class="fp-cover-glare"></div>
            </div>
            ${imgSrc ? `<img class="classic-reflection" src="${esc(imgSrc)}" alt="" aria-hidden="true" />` : ""}
          </div>
          <canvas class="classic-viz-bar" id="fp-viz-canvas" data-viz-mode="bars"></canvas>
          <div class="classic-meta">
            <div>
              <div class="fp-title-row" style="justify-content:center;">
                <div class="fp-song-title">${esc(song?.title || "Not Playing")}</div>
                ${cfg.showFormatBadge ? `<button class="fp-codec-badge" id="fp-codec-badge">${esc(formatBadgeText(ctx))}</button>` : ""}
              </div>
              <div class="fp-song-artist">${esc(song ? ctx.artistNames(song) : "")}</div>
            </div>
            ${song ? `<button class="icon-btn fp-like-btn ${liked ? "liked" : ""}" id="fp-like-btn">${liked ? ctx.ICONS.heartFilled : ctx.ICONS.heart}</button>` : ""}
          </div>
          <div class="classic-controls">
            ${transportControlsHtml(ctx)}
          </div>
        </div>
      </div>`;
  }

  function renderPosterHtml(ctx, cfg) {
    const st = ctx.getState();
    const song = st.currentSong;
    const thumb = ctx.songThumb(song);
    const liked = song ? ctx.isLiked(song.id) : false;
    const imgSrc = thumb ? ctx.proxyImg(ctx.sizedCover(thumb, 1000)) : "";
    const lyrInfo = activeLyricLineInfo(ctx);
    const headline = lyrInfo.current?.text || song?.title || "Mochy Music";
    const subline = lyrInfo.next?.text || "";

    return `
      <div class="full-player-body style-poster">
        <div class="poster-circle-anchor">
          <div class="poster-circle-art" id="fp-cover-dbltap" title="Double-click to Like!">
            ${imgSrc ? `<img src="${esc(imgSrc)}" alt="" />` : ""}
          </div>
          ${cfg.posterVisualizer ? `<canvas class="poster-ring-canvas" id="fp-viz-canvas" data-viz-mode="radial"></canvas>` : ""}
        </div>

        <div class="poster-editorial">
          <div class="poster-lyrics-hero" id="poster-lyrics-hero">${esc(headline)}</div>
          <div class="poster-lyrics-next" id="poster-lyrics-next">${esc(subline)}</div>
          <div class="poster-credits">
            <div class="poster-artist">${esc(song ? ctx.artistNames(song) : "")}</div>
            <div class="poster-title">${esc(song?.title || "")}</div>
          </div>
        </div>

        <div class="poster-pills-dock">
          ${song ? `<button class="icon-btn fp-like-btn ${liked ? "liked" : ""}" id="fp-like-btn">${liked ? ctx.ICONS.heartFilled : ctx.ICONS.heart}</button>` : ""}
          ${transportControlsHtml(ctx, { compact: true, hideVol: true })}
        </div>
      </div>`;
  }

  function renderLyricsFocusHtml(ctx) {
    const st = ctx.getState();
    const song = st.currentSong;
    const thumb = ctx.songThumb(song);
    const liked = song ? ctx.isLiked(song.id) : false;
    const imgSrc = thumb ? ctx.proxyImg(ctx.sizedCover(thumb, 240)) : "";

    return `
      <div class="full-player-body style-lyrics-focus">
        <div class="lf-header">
          <div class="lf-song-chip">
            ${imgSrc ? `<img src="${esc(imgSrc)}" alt="" />` : ""}
            <div>
              <div class="lf-title">${esc(song?.title || "Not Playing")}</div>
              <div class="lf-artist">${esc(song ? ctx.artistNames(song) : "")}</div>
            </div>
            ${song ? `<button class="icon-btn fp-like-btn ${liked ? "liked" : ""}" id="fp-like-btn">${liked ? ctx.ICONS.heartFilled : ctx.ICONS.heart}</button>` : ""}
          </div>
        </div>

        <div class="lf-lyrics-stage" id="fp-lyrics-stage">
          ${ctx.buildSyncedLyricsBodyHtml(true)}
        </div>

        <div class="lf-bottom-dock">
          ${transportControlsHtml(ctx, { compact: true })}
        </div>
      </div>`;
  }

  // ---- Auto-hide Controls & Corner Dim Controller (exact port of player.rs) ----

  function applyVisibilityClasses(fp) {
    if (!fp) return;
    fp.classList.toggle("fp-controls-hidden", fpUi.controlsHidden);
    fp.classList.toggle("fp-corners-dim", fpUi.cornersDim);
  }

  function pointerInPlayerZone(fp, x, y) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const style = fp?.dataset.playerStyle || "edge";
    if (style === "flagship") {
      const card = fp.querySelector(".fp-sq-cover")?.getBoundingClientRect();
      if (card && card.width > 0) {
        return x > card.left - 40 && x < card.right + 40 && y > card.top + card.height * 0.7;
      }
      return x < w * 0.545 && y > h * 0.55;
    }
    return x < w * 0.485 && y > h * 0.62;
  }

  function pointerInCornerZone(x, y) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return (
      (x > w - 240 && y > h - 320) ||
      (x > w - 160 && y < 100) ||
      (x < 148 && y < 100)
    );
  }

  function shouldKeepControlsShown(fp, ctx) {
    if (!fp || !ctx) return true;
    const st = ctx.getState();
    const modalOpen = !document.getElementById("modal-layer")?.classList.contains("hidden");
    const popOpen = !document.getElementById("popover-layer")?.classList.contains("hidden");
    if (
      !st.isPlaying ||
      st.fullPlayerMode === "queue" ||
      fpUi.openMenu !== null ||
      fpUi.volumeDragging ||
      modalOpen ||
      popOpen
    ) {
      return true;
    }
    if (fpUi.pointer) {
      return pointerInPlayerZone(fp, fpUi.pointer.x, fpUi.pointer.y);
    }
    return false;
  }

  function evaluateAutoHide(fp, ctx, resetTimer = false) {
    if (!fp || !ctx) return;
    const keepControls = shouldKeepControlsShown(fp, ctx);
    const hoveringCorners = fpUi.pointer ? pointerInCornerZone(fpUi.pointer.x, fpUi.pointer.y) : false;
    const keepCorners = keepControls || hoveringCorners || fpUi.volumeOpen;

    if (keepControls) {
      clearTimeout(fpUi.idleTimer);
      fpUi.idleTimer = 0;
      fpUi.controlsHidden = false;
      fpUi.cornersDim = false;
      applyVisibilityClasses(fp);
      return;
    }

    if (keepCorners) {
      fpUi.cornersDim = false;
      applyVisibilityClasses(fp);
    }

    if (resetTimer || (!fpUi.controlsHidden && !fpUi.idleTimer)) {
      clearTimeout(fpUi.idleTimer);
      fpUi.idleTimer = setTimeout(() => {
        fpUi.idleTimer = 0;
        if (!activeStyleHost || activeStyleHost.classList.contains("hidden")) return;
        const stillKeep = shouldKeepControlsShown(activeStyleHost, fpUi.lastCtx);
        if (stillKeep) return;
        const ptr = fpUi.pointer;
        const inCorner = ptr ? pointerInCornerZone(ptr.x, ptr.y) : false;
        fpUi.controlsHidden = true;
        fpUi.cornersDim = !(inCorner || fpUi.volumeOpen);
        applyVisibilityClasses(activeStyleHost);
      }, CONTROLS_IDLE_MS);
    } else if (fpUi.controlsHidden) {
      fpUi.cornersDim = !keepCorners;
      applyVisibilityClasses(fp);
    }
  }

  function scheduleVolumeFold() {
    clearTimeout(fpUi.volumeFoldTimer);
    if (!fpUi.volumeOpen || fpUi.volumeDragging) return;
    fpUi.volumeFoldTimer = setTimeout(() => {
      if (fpUi.volumeDragging) return;
      fpUi.volumeOpen = false;
      const wrap = document.getElementById("fp-vol-wrap");
      if (wrap) wrap.classList.remove("open");
      if (activeStyleHost && fpUi.lastCtx) evaluateAutoHide(activeStyleHost, fpUi.lastCtx, false);
    }, VOLUME_FOLD_MS);
  }

  // ---- Corner Floating Menus (Lyrics Menu & More Menu) ----

  function closeCornerMenu(fp) {
    if (!fpUi.openMenu) return;
    fpUi.openMenu = null;
    const host = (fp || activeStyleHost)?.querySelector("#fp-corner-popover-host");
    if (host) host.innerHTML = "";
    (fp || activeStyleHost)?.querySelector("#fp-lyrics-src-btn")?.classList.remove("active");
    (fp || activeStyleHost)?.querySelector("#fp-more-btn")?.classList.remove("active");
    if (activeStyleHost && fpUi.lastCtx) evaluateAutoHide(activeStyleHost, fpUi.lastCtx, true);
  }

  function renderCornerMenu(fp, ctx) {
    const host = fp.querySelector("#fp-corner-popover-host");
    if (!host) return;
    fp.querySelector("#fp-lyrics-src-btn")?.classList.toggle("active", fpUi.openMenu === "lyrics");
    fp.querySelector("#fp-more-btn")?.classList.toggle("active", fpUi.openMenu === "more");
    if (!fpUi.openMenu) {
      host.innerHTML = "";
      return;
    }

    const st = ctx.getState();
    const song = st.currentSong;
    const I = ctx.ICONS;
    const settings = ctx.getSettings();
    const np = settings.prefs?.nowPlaying || {};

    if (fpUi.openMenu === "lyrics") {
      const providerName = st.currentLyrics?.provider || st.currentLyrics?.source || (st.lyricsLoading ? "Searching..." : "Auto");
      const romajiOn = np.showRomaji !== false;
      const blurOn = settings.lyricsBlur !== false;
      const glowOn = np.lyricsGlow !== false;
      const offsetMs = Number(ctx.getLyricsOffsetMs?.() || 0);

      host.innerHTML = `
        <div class="fp-glass-menu fp-lyrics-menu" id="fp-active-menu">
          <div class="fpm-head">
            <div>
              <strong>Lyrics</strong>
              <span>${esc(providerName)}</span>
            </div>
            <button type="button" class="fpm-chip-btn" id="fpm-pick-provider">Switch source</button>
          </div>
          <div class="fpm-sep"></div>
          <button type="button" class="fpm-row" id="fpm-toggle-romaji">
            <span>Romanise lyrics</span>
            <span class="fpm-pill-dot ${romajiOn ? "on" : ""}"></span>
          </button>
          <button type="button" class="fpm-row" id="fpm-toggle-blur">
            <span>Blur far away lines</span>
            <span class="fpm-pill-dot ${blurOn ? "on" : ""}"></span>
          </button>
          <button type="button" class="fpm-row" id="fpm-toggle-glow">
            <span>Glowing lyrics</span>
            <span class="fpm-pill-dot ${glowOn ? "on" : ""}"></span>
          </button>
          <div class="fpm-sep"></div>
          <div class="fpm-offset-row">
            <span>Timing</span>
            <div class="fpm-offset-ctrls">
              <button type="button" class="fpm-step-btn" id="fpm-off-minus">−0.1s</button>
              <button type="button" class="fpm-off-val" id="fpm-off-reset" title="Reset to 0ms">${offsetMs > 0 ? `+${offsetMs}` : offsetMs} ms</button>
              <button type="button" class="fpm-step-btn" id="fpm-off-plus">+0.1s</button>
            </div>
          </div>
          <div class="fpm-sep"></div>
          <button type="button" class="fpm-row" id="fpm-share-lyrics">
            <span>${I.share} Share lyrics card</span>
          </button>
        </div>`;

      host.querySelector("#fpm-pick-provider")?.addEventListener("click", (e) => {
        e.stopPropagation();
        const rect = fp.querySelector("#fp-lyrics-src-btn")?.getBoundingClientRect();
        closeCornerMenu(fp);
        if (rect) ctx.openLyricsPickerPopover?.(rect);
      });
      host.querySelector("#fpm-toggle-romaji")?.addEventListener("click", async (e) => {
        e.stopPropagation();
        settings.prefs = settings.prefs || {};
        settings.prefs.nowPlaying = settings.prefs.nowPlaying || {};
        settings.prefs.nowPlaying.showRomaji = !(settings.prefs.nowPlaying.showRomaji !== false);
        await ctx.saveSettings?.();
        ctx.applyAllEffects?.();
        renderCornerMenu(fp, ctx);
      });
      host.querySelector("#fpm-toggle-blur")?.addEventListener("click", async (e) => {
        e.stopPropagation();
        settings.lyricsBlur = !(settings.lyricsBlur !== false);
        await ctx.saveSettings?.();
        ctx.applyAllEffects?.();
        renderCornerMenu(fp, ctx);
      });
      host.querySelector("#fpm-toggle-glow")?.addEventListener("click", async (e) => {
        e.stopPropagation();
        settings.prefs = settings.prefs || {};
        settings.prefs.nowPlaying = settings.prefs.nowPlaying || {};
        settings.prefs.nowPlaying.lyricsGlow = !(settings.prefs.nowPlaying.lyricsGlow !== false);
        await ctx.saveSettings?.();
        ctx.applyAllEffects?.();
        renderCornerMenu(fp, ctx);
      });
      const stepOffset = async (nextMs) => {
        await ctx.setLyricsOffsetMs?.(nextMs);
        renderCornerMenu(fp, ctx);
      };
      host.querySelector("#fpm-off-minus")?.addEventListener("click", (e) => { e.stopPropagation(); stepOffset(offsetMs - 100); });
      host.querySelector("#fpm-off-plus")?.addEventListener("click", (e) => { e.stopPropagation(); stepOffset(offsetMs + 100); });
      host.querySelector("#fpm-off-reset")?.addEventListener("click", (e) => { e.stopPropagation(); stepOffset(0); });
      host.querySelector("#fpm-share-lyrics")?.addEventListener("click", (e) => {
        e.stopPropagation();
        closeCornerMenu(fp);
        window.MochyFeatures?.openLyricsShareModal?.(ctx);
      });
      return;
    }

    if (fpUi.openMenu === "more") {
      const liked = song ? ctx.isLiked(song.id) : false;
      const isDl = song ? window.MochyFeatures?.isDownloaded?.(song.id) : false;
      const sleepLbl = window.MochyFeatures?.getSleepLabel?.() || "";
      const isSquare = !!np.squarePlayer;
      const codec = formatBadgeText(ctx);

      host.innerHTML = `
        <div class="fp-glass-menu fp-more-menu" id="fp-active-menu">
          ${song ? `
            <button type="button" class="fpm-row ${liked ? "accent" : ""}" id="fpm-like">
              <span class="fpm-ico-label">${liked ? I.heartFilled : I.heart} ${liked ? "Remove from Liked" : "Like this song"}</span>
            </button>
            <button type="button" class="fpm-row" id="fpm-download">
              <span class="fpm-ico-label">${I.download} ${isDl ? "Remove Offline Download" : "Download for Offline"}</span>
            </button>
            <button type="button" class="fpm-row" id="fpm-about">
              <span class="fpm-ico-label">${I.info} Song details & stream</span>
              <span class="fpm-badge">${esc(codec)}</span>
            </button>
            <div class="fpm-sep"></div>
          ` : ""}
          <button type="button" class="fpm-row" id="fpm-mixit">
            <span class="fpm-ico-label">${I.mix} MixIt transitions</span>
          </button>
          <button type="button" class="fpm-row" id="fpm-share">
            <span class="fpm-ico-label">${I.share} Share lyrics card</span>
          </button>
          <button type="button" class="fpm-row" id="fpm-sleep">
            <span class="fpm-ico-label">${I.clock} Sleep timer</span>
            ${sleepLbl ? `<span class="fpm-badge">${esc(sleepLbl)}</span>` : ""}
          </button>
          <div class="fpm-sep"></div>
          <button type="button" class="fpm-row" id="fpm-toggle-layout">
            <span class="fpm-ico-label">${I.sparkles} Switch to ${isSquare ? "Edge to edge" : "Square"}</span>
          </button>
          <button type="button" class="fpm-row" id="fpm-studio">
            <span class="fpm-ico-label">${I.palette} Player Styles Studio</span>
          </button>
        </div>`;

      host.querySelector("#fpm-like")?.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!song) return;
        const wasLiked = ctx.isLiked(song.id);
        if (!wasLiked && window.MochyAnim) {
          const r = e.currentTarget.getBoundingClientRect();
          window.MochyAnim.triggerLikeBurst(r.left + r.width / 2, r.top + r.height / 2);
        }
        st.library = await ctx.invoke("lib_toggle_like", { song });
        ctx.renderSidebar();
        ctx.renderAllPlayerSurfaces();
        closeCornerMenu(fp);
      });
      host.querySelector("#fpm-download")?.addEventListener("click", (e) => {
        e.stopPropagation();
        closeCornerMenu(fp);
        if (song) window.MochyFeatures?.toggleDownloadSong?.(ctx, song);
      });
      host.querySelector("#fpm-about")?.addEventListener("click", (e) => {
        e.stopPropagation();
        closeCornerMenu(fp);
        window.MochyFeatures?.openAboutSongModal?.(ctx, song);
      });
      host.querySelector("#fpm-mixit")?.addEventListener("click", (e) => {
        e.stopPropagation();
        closeCornerMenu(fp);
        window.MochyFeatures?.openMixItModal?.(ctx);
      });
      host.querySelector("#fpm-share")?.addEventListener("click", (e) => {
        e.stopPropagation();
        closeCornerMenu(fp);
        window.MochyFeatures?.openLyricsShareModal?.(ctx);
      });
      host.querySelector("#fpm-sleep")?.addEventListener("click", (e) => {
        e.stopPropagation();
        closeCornerMenu(fp);
        window.MochyFeatures?.openSleepTimerModal?.(ctx);
      });
      host.querySelector("#fpm-toggle-layout")?.addEventListener("click", async (e) => {
        e.stopPropagation();
        settings.prefs = settings.prefs || {};
        settings.prefs.nowPlaying = settings.prefs.nowPlaying || {};
        settings.prefs.nowPlaying.squarePlayer = !isSquare;
        const ps = settings.prefs.playerStyle || (settings.prefs.playerStyle = {});
        ps.style = "flagship";
        ps.active = "flagship";
        closeCornerMenu(fp);
        await ctx.saveSettings?.();
        ctx.renderFullPlayer();
      });
      host.querySelector("#fpm-studio")?.addEventListener("click", (e) => {
        e.stopPropagation();
        closeCornerMenu(fp);
        openStudio(ctx);
      });
    }
  }

  function renderFullPlayer(fp, ctx) {
    activeStyleHost = fp;
    fpUi.lastCtx = ctx;
    fpUi.cleanup?.();
    fpUi.cleanup = null;

    const cfg = getStyleConfig(ctx);
    const keptCanvas = ctx.getAmbientCanvas?.();
    keptCanvas?.remove();

    const np = ctx.getSettings()?.prefs?.nowPlaying || {};
    const isSquare = !!np.squarePlayer;
    const st = ctx.getState();
    const song = st.currentSong;
    const animEnabled = np.animatedCovers !== false;
    const canvasBgEnabled = np.canvasBackground !== false;
    const animUrl = animEnabled && song ? ctx.getAnimatedCoverUrl?.(song.id) || "" : "";

    let innerHtml;
    let activeStyle = cfg.style;
    if (cfg.style === "classic") {
      innerHtml = renderClassicHtml(ctx, cfg);
    } else if (cfg.style === "poster") {
      innerHtml = renderPosterHtml(ctx, cfg);
    } else if (cfg.style === "lyrics") {
      innerHtml = renderLyricsFocusHtml(ctx);
    } else {
      innerHtml = isSquare ? renderFlagshipHtml(ctx) : renderEdgeToEdgeHtml(ctx);
      activeStyle = isSquare ? "flagship" : "edge";
    }

    fp.dataset.playerStyle = activeStyle;
    fp.innerHTML = `
      <canvas id="ambient-canvas"></canvas>
      ${animUrl && canvasBgEnabled ? `<video class="fp-canvas-bg-video" id="fp-canvas-bg-video" src="${esc(animUrl)}" autoplay loop muted playsinline preload="auto"></video>` : ""}
      ${topDiscsHtml(ctx)}
      ${innerHtml}
      ${cornerStackHtml(ctx)}
    `;

    if (keptCanvas) fp.querySelector("#ambient-canvas")?.replaceWith(keptCanvas);
    else ctx.initAmbient?.(fp.querySelector("#ambient-canvas"));

    fp.querySelectorAll("#fp-cover-video, #fp-canvas-bg-video").forEach((vid) => {
      const reveal = () => vid.classList.add("ready");
      vid.addEventListener("loadeddata", reveal, { once: true });
      vid.addEventListener("playing", reveal, { once: true });
      vid.addEventListener("error", () => vid.remove(), { once: true });
      vid.play().catch(() => {});
    });

    fp._vizCanvas = fp.querySelector("#fp-viz-canvas");
    fp._posterHero = fp.querySelector("#poster-lyrics-hero");
    fp._posterNext = fp.querySelector("#poster-lyrics-next");

    applyVisibilityClasses(fp);
    bindStyleEvents(fp, ctx);
    if (fpUi.openMenu) renderCornerMenu(fp, ctx);

    // Sync fullscreen state asynchronously
    ctx.isWindowFullscreen?.().then((fs) => {
      fpUi.isFullscreen = !!fs;
      fp.querySelector("#fp-fullscreen-btn")?.classList.toggle("active", fpUi.isFullscreen);
    }).catch(() => {});

    // Scroll Queue to "Now playing" on open
    if (st.fullPlayerMode === "queue") {
      requestAnimationFrame(() => {
        const sc = fp.querySelector("#fpq-scroll");
        const anchor = fp.querySelector("#fpq-now-anchor");
        if (sc && anchor) sc.scrollTop = Math.max(0, anchor.offsetTop - 8);
      });
    }

    evaluateAutoHide(fp, ctx, true);
  }

  function bindStyleEvents(fp, ctx) {
    const st = ctx.getState();
    const song = st.currentSong;

    // Top-left Close & Fullscreen discs
    const fpClose = fp.querySelector("#fp-close-btn");
    if (fpClose) {
      fpClose.onclick = (e) => {
        e.stopPropagation();
        ctx.toggleFullPlayer();
      };
    }
    const fpFs = fp.querySelector("#fp-fullscreen-btn");
    if (fpFs) {
      fpFs.onclick = async (e) => {
        e.stopPropagation();
        const nextFs = await ctx.toggleWindowFullscreen?.();
        if (typeof nextFs === "boolean") {
          fpUi.isFullscreen = nextFs;
          fpFs.classList.toggle("active", nextFs);
          fpFs.title = nextFs ? "Exit Fullscreen" : "Fullscreen";
        }
      };
    }

    // Song info click -> About Song & Stream Info
    fp.querySelector("#fp-song-info-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (song) window.MochyFeatures?.openAboutSongModal?.(ctx, song);
    });
    fp.querySelector("#fp-codec-badge")?.addEventListener("click", () => {
      window.MochyFeatures?.openAboutSongModal?.(ctx, song);
    });

    // Bottom-right Sleep Timer badge
    fp.querySelector("#fp-sleep-badge")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.MochyFeatures?.openSleepTimerModal?.(ctx);
    });

    // Bottom-right Expanding Vertical Volume Pill (exact port of volume.rs)
    const volWrap = fp.querySelector("#fp-vol-wrap");
    const volPill = fp.querySelector("#fp-vol-pill");
    if (volWrap && volPill) {
      const applyVolFromPointer = (clientY, nudge) => {
        let level;
        if (nudge) {
          level = nudge.fromLevel + (nudge.fromY - clientY) / VOLUME_OPEN_H;
        } else {
          const r = volPill.getBoundingClientRect();
          level = (r.bottom - clientY) / Math.max(1, r.height);
        }
        ctx.setVolume(Math.max(0, Math.min(1, level)));
      };

      volPill.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeCornerMenu(fp);
        const wasOpen = fpUi.volumeOpen;
        const startLevel = st.isMuted ? 0 : Math.max(0, Math.min(1, st.volume ?? 0.85));
        const nudge = wasOpen ? null : { fromY: e.clientY, fromLevel: startLevel };
        fpUi.volumeOpen = true;
        fpUi.volumeDragging = true;
        clearTimeout(fpUi.volumeFoldTimer);
        volWrap.classList.add("open", "dragging");
        if (wasOpen) applyVolFromPointer(e.clientY, null);

        const onMove = (ev) => {
          applyVolFromPointer(ev.clientY, nudge);
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          fpUi.volumeDragging = false;
          volWrap.classList.remove("dragging");
          scheduleVolumeFold();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });

      volWrap.addEventListener("pointerenter", () => {
        if (fpUi.volumeOpen) clearTimeout(fpUi.volumeFoldTimer);
      });
      volWrap.addEventListener("pointerleave", () => {
        if (fpUi.volumeOpen && !fpUi.volumeDragging) scheduleVolumeFold();
      });
      volWrap.addEventListener("wheel", (e) => {
        e.preventDefault();
        e.stopPropagation();
        fpUi.volumeOpen = true;
        volWrap.classList.add("open");
        const cur = st.isMuted ? 0 : (st.volume ?? 0.85);
        const step = e.deltaY < 0 ? 0.05 : -0.05;
        ctx.setVolume(Math.max(0, Math.min(1, cur + step)));
        scheduleVolumeFold();
      }, { passive: false });
    }

    // Bottom-right Lyrics Menu, More Menu, Queue Toggle
    const foldVol = () => {
      if (!fpUi.volumeOpen) return;
      fpUi.volumeOpen = false;
      clearTimeout(fpUi.volumeFoldTimer);
      fp.querySelector("#fp-vol-wrap")?.classList.remove("open");
    };
    fp.querySelector("#fp-lyrics-src-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      foldVol();
      fpUi.openMenu = fpUi.openMenu === "lyrics" ? null : "lyrics";
      renderCornerMenu(fp, ctx);
      evaluateAutoHide(fp, ctx, true);
    });
    fp.querySelector("#fp-more-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      foldVol();
      fpUi.openMenu = fpUi.openMenu === "more" ? null : "more";
      renderCornerMenu(fp, ctx);
      evaluateAutoHide(fp, ctx, true);
    });
    fp.querySelector("#fp-mode-queue")?.addEventListener("click", (e) => {
      e.stopPropagation();
      closeCornerMenu(fp);
      st.fullPlayerMode = st.fullPlayerMode === "queue" ? "lyrics" : "queue";
      ctx.renderFullPlayer();
    });

    // Queue list bindings
    fp.querySelector("#fpq-clear-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      ctx.clearQueueHistory?.();
    });
    fp.querySelector("#fpq-shuffle-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      ctx.applyShuffleState(!st.shuffleEnabled, true);
      ctx.renderAllPlayerSurfaces();
    });
    fp.querySelector("#fpq-repeat-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      st.repeatMode = st.repeatMode === "off" ? "all" : st.repeatMode === "all" ? "one" : "off";
      ctx.renderAllPlayerSurfaces();
    });
    fp.querySelectorAll("[data-fpq-remove]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        ctx.removeFromQueue?.(Number(btn.dataset.fpqRemove));
      });
    });
    fp.querySelectorAll("[data-fpq-play]").forEach((row) => {
      row.addEventListener("click", () => {
        ctx.playQueueIndex?.(Number(row.dataset.fpqPlay));
      });
    });

    // Transport bindings
    const prevBtn = fp.querySelector("#fp-prev-btn");
    const playBtn = fp.querySelector("#fp-play-btn");
    const nextBtn = fp.querySelector("#fp-next-btn");
    if (prevBtn || playBtn || nextBtn) {
      ctx.mountTransport("fp", prevBtn, playBtn, nextBtn);
    }

    fp.querySelector("#fp-shuffle-btn")?.addEventListener("click", () => {
      ctx.applyShuffleState(!st.shuffleEnabled, true);
      ctx.renderAllPlayerSurfaces();
    });
    fp.querySelector("#fp-repeat-btn")?.addEventListener("click", () => {
      st.repeatMode = st.repeatMode === "off" ? "all" : st.repeatMode === "all" ? "one" : "off";
      ctx.renderAllPlayerSurfaces();
    });

    // Like button (Classic / Poster / Lyrics Focus presets)
    const likeBtn = fp.querySelector("#fp-like-btn");
    if (likeBtn && song) {
      likeBtn.onclick = async () => {
        const wasLiked = ctx.isLiked(song.id);
        if (!wasLiked && window.MochyAnim) {
          const r = likeBtn.getBoundingClientRect();
          window.MochyAnim.triggerLikeBurst(r.left + r.width / 2, r.top + r.height / 2, likeBtn);
        }
        st.library = await ctx.invoke("lib_toggle_like", { song });
        ctx.renderSidebar();
        ctx.renderAllPlayerSurfaces();
      };
    }

    // Cover double-click to like + 3D tilt (Square / Classic)
    const coverEl = fp.querySelector("#fp-cover-dbltap");
    if (coverEl) {
      if (coverEl.classList.contains("fp-tilt-cover")) {
        window.MochyAnim?.bindCoverTilt(coverEl);
      }
      coverEl.addEventListener("dblclick", async (e) => {
        if (!song) return;
        window.MochyAnim?.triggerLikeBurst(e.clientX, e.clientY);
        if (!ctx.isLiked(song.id)) {
          st.library = await ctx.invoke("lib_toggle_like", { song });
          ctx.renderSidebar();
          ctx.renderAllPlayerSurfaces();
        }
      });
    }

    // Seek bar drag
    const seekTrack = fp.querySelector("#fp-seek-track");
    if (seekTrack) ctx.bindSliderDrag(seekTrack, (frac) => ctx.seekToFraction(frac));

    ctx.bindLyricsSeekEvents?.(fp);
    ctx.bindItemAndSongCards?.(fp, { fpQueue: st.queue });

    // Pointer tracking for auto-hide controls + clicking outside closes corner menus
    const onPointerMove = (e) => {
      fpUi.pointer = { x: e.clientX, y: e.clientY };
      evaluateAutoHide(fp, ctx, false);
    };
    const onPointerDown = (e) => {
      if (
        fpUi.openMenu &&
        !e.target.closest("#fp-active-menu") &&
        !e.target.closest("#fp-lyrics-src-btn") &&
        !e.target.closest("#fp-more-btn")
      ) {
        closeCornerMenu(fp);
      }
      if (fpUi.volumeOpen && !e.target.closest("#fp-vol-wrap")) {
        fpUi.volumeOpen = false;
        fp.querySelector("#fp-vol-wrap")?.classList.remove("open");
      }
      evaluateAutoHide(fp, ctx, true);
    };
    fp.addEventListener("pointermove", onPointerMove);
    fp.addEventListener("pointerdown", onPointerDown);
    fpUi.cleanup = () => {
      fp.removeEventListener("pointermove", onPointerMove);
      fp.removeEventListener("pointerdown", onPointerDown);
    };
  }

  function syncPlayState(isPlaying) {
    if (!activeStyleHost || activeStyleHost.classList.contains("hidden")) return;
    if (!isPlaying) {
      clearTimeout(fpUi.idleTimer);
      fpUi.idleTimer = 0;
      fpUi.controlsHidden = false;
      fpUi.cornersDim = false;
      applyVisibilityClasses(activeStyleHost);
    } else if (fpUi.lastCtx) {
      evaluateAutoHide(activeStyleHost, fpUi.lastCtx, true);
    }
  }

  function onClose() {
    clearTimeout(fpUi.idleTimer);
    clearTimeout(fpUi.volumeFoldTimer);
    fpUi.idleTimer = 0;
    fpUi.volumeFoldTimer = 0;
    fpUi.volumeOpen = false;
    fpUi.volumeDragging = false;
    fpUi.openMenu = null;
    fpUi.controlsHidden = false;
    fpUi.cornersDim = false;
    fpUi.cleanup?.();
    fpUi.cleanup = null;
  }

  function tick(_now, ctx) {
    const fp = activeStyleHost;
    if (!fp || fp.classList.contains("hidden")) return;
    const st = ctx.getState();
    const style = fp.dataset.playerStyle || "edge";

    const vizCanvas = fp._vizCanvas;
    if (vizCanvas && vizCanvas.isConnected && window.MochyAnim && ctx.audio?.getAudioMetrics) {
      const mode = vizCanvas.dataset.vizMode || "bars";
      window.MochyAnim.drawVisualizer(vizCanvas, mode, ctx.audio.getAudioMetrics(), st.palette);
    }

    if (style === "poster") {
      const info = activeLyricLineInfo(ctx);
      const hero = fp._posterHero;
      const nextEl = fp._posterNext;
      const txt = info.current?.text || st.currentSong?.title || "Mochy Music";
      if (hero && hero.textContent !== txt) {
        hero.textContent = txt;
        hero.classList.remove("pop");
        void hero.offsetWidth;
        hero.classList.add("pop");
      }
      const nextTxt = info.next?.text || "";
      if (nextEl && nextEl.textContent !== nextTxt) nextEl.textContent = nextTxt;
    }
  }

  function miniMockupHtml(styleId, thumbUrl, songTitle, artist) {
    const img = thumbUrl ? `<img src="${esc(thumbUrl)}" alt="" />` : "";
    switch (styleId) {
      case "poster":
        return `<div class="sm-poster"><div class="sm-poster-orb">${img}</div><div class="sm-poster-words">Mùa thu mang giấc mơ quay về</div><div class="sm-meta"><b>${esc(songTitle)}</b></div></div>`;
      case "lyrics":
        return `<div class="sm-lyrics"><span class="dim">Mùa thu mang giấc mơ quay về</span><span class="lit">Vẫn nguyên vẹn như hôm nào</span><span class="dim">Lá bay theo gió xôn xao</span><span class="dim2">Chốn xưa em chờ...</span></div>`;
      case "classic":
        return `<div class="sm-classic"><div class="sm-classic-art">${img}</div><div class="sm-meta"><b>${esc(songTitle)}</b><span>${esc(artist)}</span></div><div class="sm-ctrl-dots">◀ ❚❚ ▶</div></div>`;
      default:
        return `<div class="sm-flagship"><div class="sm-fl-art">${img}</div><div class="sm-meta"><b>${esc(songTitle)}</b><span>${esc(artist)}</span></div><div class="sm-bar"></div><div class="sm-ctrl-dots">◀ ▶ ▶</div></div>`;
    }
  }

  function openStudio(ctx) {
    const cfg = getStyleConfig(ctx);
    studioState.open = true;
    studioState.editing = false;
    studioState.previewIdx = Math.max(0, STYLES.findIndex((s) => s.id === cfg.style));
    renderStudioModal(ctx, true);
  }

  function renderStudioModal(ctx, centerInitial = false) {
    const prevScroll = document.getElementById("studio-carousel")?.scrollLeft || 0;
    const st = ctx.getState();
    const cfg = getStyleConfig(ctx);
    const I = ctx.ICONS;
    const song = st.currentSong;
    const thumb = song ? ctx.proxyImg(ctx.sizedCover(ctx.songThumb(song), 400)) : "";
    const title = song?.title || "Chúng Ta Của Hiện Tại";
    const artist = song ? ctx.artistNames(song) : "Sơn Tùng M-TP";
    const picked = STYLES[studioState.previewIdx] || STYLES[0];

    const html = `
      <div class="studio-modal" id="studio-modal-inner">
        <div class="studio-head">
          <button class="studio-back" id="studio-close" title="Close">${I.chevronLeft}</button>
          <div class="studio-titles">
            <h2>Player Styles</h2>
            <span id="studio-subtitle">${esc(picked.name)} · ${esc(picked.desc)}</span>
          </div>
          <div style="width:36px;"></div>
        </div>

        <div class="studio-carousel-wrap">
          <button class="studio-nav-btn left" id="studio-scroll-prev" title="Scroll Left">${I.chevronLeft}</button>
          <div class="studio-carousel" id="studio-carousel">
            ${STYLES.map((s, idx) => `
              <button type="button" class="studio-card ${idx === studioState.previewIdx ? "active" : ""} ${s.id === cfg.style ? "current" : ""}" data-studio-idx="${idx}" data-style-id="${esc(s.id)}">
                <div class="studio-card-stage">${miniMockupHtml(s.id, thumb, title, artist)}</div>
                <div class="studio-card-foot">
                  <strong>${esc(s.name)}</strong>
                  <span class="studio-tag">${s.id === cfg.style ? "Active" : esc(s.tag)}</span>
                </div>
              </button>`).join("")}
          </div>
          <button class="studio-nav-btn right" id="studio-scroll-next" title="Scroll Right">${I.chevronRight}</button>
        </div>

        ${studioState.editing ? `
          <div class="studio-edit-drawer">
            <div class="studio-edit-row">
              <span>Poster Radial Visualizer Ring</span>
              <button type="button" class="toggle-switch ${cfg.posterVisualizer ? "on" : ""}" id="st-ed-poster-viz"></button>
            </div>
            <div class="studio-edit-row">
              <span>Show Codec Badge (OPUS / AAC / FLAC)</span>
              <button type="button" class="toggle-switch ${cfg.showFormatBadge ? "on" : ""}" id="st-ed-badge"></button>
            </div>
          </div>
        ` : ""}

        <div class="studio-dots" id="studio-dots">
          ${STYLES.map((_, i) => `<i class="${i === studioState.previewIdx ? "on" : ""}" data-studio-dot="${i}"></i>`).join("")}
        </div>

        <div class="studio-actions">
          <button type="button" class="studio-pill-btn secondary" id="studio-edit-btn">${studioState.editing ? "Done Editing" : "Customize"}</button>
          <button type="button" class="studio-pill-btn primary" id="studio-set-btn">Set ${esc(picked.name)}</button>
        </div>
      </div>`;

    studioCleanup?.();
    studioCleanup = null;

    let isDown = false, dragMoved = false, startX = 0, startLeft = 0;
    let carousel = null;

    const onKey = (e) => {
      if (!studioState.open) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        selectPreview(Math.min(STYLES.length - 1, studioState.previewIdx + 1), true);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        selectPreview(Math.max(0, studioState.previewIdx - 1), true);
      } else if (e.key === "Enter") {
        e.preventDefault();
        applyPickedStyle();
      }
    };
    const onPointerMove = (e) => {
      if (!isDown || !carousel) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6) {
        dragMoved = true;
        carousel.scrollLeft = startLeft - dx;
      }
    };
    const onPointerUp = () => { isDown = false; };

    const detachListeners = () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      if (studioCleanup === detachListeners) studioCleanup = null;
    };

    const layer = window.MochyModal.open(html, {
      onClose: () => {
        studioState.open = false;
        detachListeners();
      }
    });
    if (!layer) return;
    studioCleanup = detachListeners;
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    carousel = layer.querySelector("#studio-carousel");
    const subtitleEl = layer.querySelector("#studio-subtitle");
    const setBtn = layer.querySelector("#studio-set-btn");

    const selectPreview = (idx, scrollToCard = false) => {
      studioState.previewIdx = Math.max(0, Math.min(STYLES.length - 1, idx));
      const p = STYLES[studioState.previewIdx] || STYLES[0];
      layer.querySelectorAll(".studio-card").forEach((c) => {
        c.classList.toggle("active", Number(c.dataset.studioIdx) === studioState.previewIdx);
      });
      layer.querySelectorAll("[data-studio-dot]").forEach((d) => {
        d.classList.toggle("on", Number(d.dataset.studioDot) === studioState.previewIdx);
      });
      if (subtitleEl) subtitleEl.textContent = `${p.name} · ${p.desc}`;
      if (setBtn) setBtn.textContent = `Set ${p.name}`;
      if (scrollToCard) {
        const card = layer.querySelector(`.studio-card[data-studio-idx="${studioState.previewIdx}"]`);
        card?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    };

    const applyPickedStyle = () => {
      const chosen = STYLES[studioState.previewIdx] || STYLES[0];
      setStyleConfig(ctx, { style: chosen.id });
      studioState.open = false;
      detachListeners();
      window.MochyModal.close();
      if (ctx.getState().showFullPlayer) {
        const fp = document.getElementById("full-player");
        if (fp) {
          fp.classList.add("fp-style-switching");
          ctx.renderFullPlayer();
          requestAnimationFrame(() => fp.classList.remove("fp-style-switching"));
        } else {
          ctx.renderFullPlayer();
        }
      } else {
        ctx.toggleFullPlayer();
      }
      ctx.showToast?.(`Player style set to ${chosen.name}`);
    };

    const modalBox = layer.querySelector("#studio-modal-inner");
    modalBox?.addEventListener("wheel", (e) => {
      if (!carousel) return;
      if (e.target.closest(".studio-edit-drawer")) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta !== 0) {
        e.preventDefault();
        carousel.scrollLeft += delta * 1.15;
      }
    }, { passive: false });

    carousel?.addEventListener("pointerdown", (e) => {
      isDown = true;
      dragMoved = false;
      startX = e.clientX;
      startLeft = carousel.scrollLeft;
    });

    layer.querySelector("#studio-scroll-prev")?.addEventListener("click", (e) => {
      e.stopPropagation();
      carousel?.scrollBy({ left: -240, behavior: "smooth" });
    });
    layer.querySelector("#studio-scroll-next")?.addEventListener("click", (e) => {
      e.stopPropagation();
      carousel?.scrollBy({ left: 240, behavior: "smooth" });
    });

    layer.querySelector("#studio-close").onclick = (e) => {
      e.stopPropagation();
      window.MochyModal.close();
    };
    layer.querySelectorAll(".studio-card").forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        if (dragMoved) return;
        selectPreview(Number(el.dataset.studioIdx), true);
      };
      el.ondblclick = (e) => {
        e.stopPropagation();
        selectPreview(Number(el.dataset.studioIdx), false);
        applyPickedStyle();
      };
    });
    layer.querySelectorAll("[data-studio-dot]").forEach((dot) => {
      dot.onclick = (e) => {
        e.stopPropagation();
        selectPreview(Number(dot.dataset.studioDot), true);
      };
    });
    layer.querySelector("#studio-edit-btn").onclick = (e) => {
      e.stopPropagation();
      studioState.editing = !studioState.editing;
      window.removeEventListener("keydown", onKey);
      renderStudioModal(ctx, false);
    };
    setBtn.onclick = (e) => {
      e.stopPropagation();
      applyPickedStyle();
    };

    layer.querySelector("#st-ed-poster-viz")?.addEventListener("click", (e) => {
      e.stopPropagation();
      setStyleConfig(ctx, { posterVisualizer: !cfg.posterVisualizer });
      window.removeEventListener("keydown", onKey);
      renderStudioModal(ctx, false);
    });
    layer.querySelector("#st-ed-badge")?.addEventListener("click", (e) => {
      e.stopPropagation();
      setStyleConfig(ctx, { showFormatBadge: !cfg.showFormatBadge });
      window.removeEventListener("keydown", onKey);
      renderStudioModal(ctx, false);
    });

    if (carousel) {
      if (centerInitial) {
        const activeCard = layer.querySelector(".studio-card.active");
        activeCard?.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
      } else {
        carousel.scrollLeft = prevScroll;
      }
    }
  }

  window.MochyPlayerStyles = {
    STYLES,
    getStyleConfig,
    setStyleConfig,
    renderFullPlayer,
    openStudio,
    tick,
    activeLyricLineInfo,
    syncPlayState,
    onClose
  };
})();
