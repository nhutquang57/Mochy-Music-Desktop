(() => {
  "use strict";

  const STYLES = [
    { id: "flagship", name: "Flagship", tag: "Default", desc: "Ambient WebGL mesh, frosted cover, synced word-by-word lyrics & full controls" },
    { id: "classic", name: "Classic", tag: "Clean", desc: "3D tiltable album art with floor reflection and balanced centered controls" },
    { id: "poster", name: "Poster", tag: "Editorial", desc: "Giant circular cover, radial Cover Ring visualizer & expressive huge lyrics" },
    { id: "lyrics", name: "Lyrics", tag: "Karaoke", desc: "Immersive edge-to-edge word-by-word lyrics with bloom & fluid wave scroll" }
  ];

  const VALID_STYLE_IDS = new Set(STYLES.map((s) => s.id));

  let studioState = {
    open: false,
    previewIdx: 0,
    editing: false
  };

  let activeStyleHost = null;
  let studioCleanup = null;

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
    const offsetSec = (ctx.getLyricsOffsetMs?.() || 0) / 1000;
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

  function topBarHtml(ctx, cfg) {
    const st = ctx.getState();
    const I = ctx.ICONS;
    const styleMeta = STYLES.find((x) => x.id === cfg.style) || STYLES[0];
    const sleepLabel = window.MochyFeatures?.getSleepLabel?.() || "";
    const isDownloaded = window.MochyFeatures?.isDownloaded?.(st.currentSong?.id);

    return `
      <div class="full-player-topbar">
        <div class="fp-tb-left">
          <button class="fp-style-chip" id="fp-open-studio" title="Switch Player Style (4 Styles)">
            <span class="fp-style-dot"></span>
            <span>${esc(styleMeta.name)}</span>
            <span class="fp-style-chev"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 6 8 10 12 6"/></svg></span>
          </button>
          ${sleepLabel ? `<button class="fp-util-pill active" id="fp-sleep-pill" title="Sleep Timer">${I.moon}<span>${esc(sleepLabel)}</span></button>` : ""}
        </div>
        <div class="fp-tb-right">
          <button class="icon-btn" id="fp-btn-mixit" title="MixIt Transition Editor">${I.mix}</button>
          <button class="icon-btn" id="fp-btn-sleep" title="Sleep Timer">${I.clock}</button>
          <button class="icon-btn" id="fp-btn-share" title="Share Lyrics Card">${I.share}</button>
          <button class="icon-btn ${isDownloaded ? "active" : ""}" id="fp-btn-download" title="${isDownloaded ? "Downloaded for Offline" : "Download for Offline"}">${I.download}</button>
          <button class="icon-btn" id="fp-btn-about" title="About Song & Stream Info">${I.info}</button>
          <span class="fp-tb-sep"></span>
          ${cfg.style === "flagship" || cfg.style === "classic" ? `
            <button class="icon-btn ${st.fullPlayerMode === "lyrics" ? "active" : ""}" id="fp-mode-lyrics" title="Lyrics">${I.lyrics}</button>
            <button class="icon-btn ${st.fullPlayerMode === "queue" ? "active" : ""}" id="fp-mode-queue" title="Queue">${I.queue}</button>
          ` : ""}
          <button class="icon-btn" id="fp-close-btn" title="Close (Esc)">${I.close}</button>
        </div>
      </div>`;
  }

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
        <div class="fp-transport">
          <button class="icon-btn ${st.shuffleEnabled ? "active" : ""}" id="fp-shuffle-btn" title="Shuffle">${I.shuffle}</button>
          <button class="icon-btn" id="fp-prev-btn" title="Previous"></button>
          <button class="play-circle-btn" id="fp-play-btn" title="Play / Pause"></button>
          <button class="icon-btn" id="fp-next-btn" title="Next"></button>
          <button class="icon-btn ${st.repeatMode !== "off" ? "active" : ""}" id="fp-repeat-btn" title="Repeat">${repeatIcon}</button>
        </div>
        ${opts.hideVol ? "" : `
          <div class="seek-row fp-vol-row">
            <button class="icon-btn" id="fp-mute-btn" title="Mute">${st.isMuted ? I.mute : I.volume}</button>
            <div class="slider-track" id="fp-vol-track">
              <div class="slider-rail">
                <div class="slider-fill" id="fp-vol-fill" style="width:${((st.isMuted ? 0 : st.volume) * 100).toFixed(1)}%"></div>
              </div>
            </div>
          </div>
        `}
      </div>`;
  }

  function renderFlagshipHtml(ctx, cfg) {
    const st = ctx.getState();
    const song = st.currentSong;
    const thumb = ctx.songThumb(song);
    const liked = song ? ctx.isLiked(song.id) : false;
    const badge = cfg.showFormatBadge ? `<button class="fp-codec-badge" id="fp-codec-badge" title="View Stream Info">${esc(formatBadgeText(ctx))}</button>` : "";

    return `
      <div class="full-player-body style-flagship">
        <div class="fp-left-column">
          <div class="fp-cover-deck fp-tilt-cover ${st.isPlaying ? "" : "paused"}" id="fp-cover-dbltap" title="Double-click to Like!">
            ${thumb ? `<img src="${esc(ctx.proxyImg(ctx.sizedCover(thumb, 900)))}" alt="" />` : `<div class="fp-cover-empty">${ctx.ICONS.mochy}</div>`}
            <div class="fp-cover-glare"></div>
          </div>
          <div class="fp-song-info">
            <div style="min-width:0;flex:1;">
              <div class="fp-title-row">
                <div class="fp-song-title">${esc(song?.title || "Not Playing")}</div>
                ${badge}
              </div>
              <div class="fp-song-artist">${esc(song ? ctx.artistNames(song) : "Pick a track to play")}</div>
            </div>
            ${song ? `<button class="icon-btn fp-like-btn ${liked ? "liked" : ""}" id="fp-like-btn">${liked ? ctx.ICONS.heartFilled : ctx.ICONS.heart}</button>` : ""}
          </div>
          ${transportControlsHtml(ctx)}
        </div>

        <div class="fp-right-column">
          ${st.fullPlayerMode === "queue"
            ? `<div class="fp-queue-panel">
                 <div class="fp-queue-head">
                   <h3>Up Next</h3>
                   <span>${st.queue.length} tracks</span>
                 </div>
                 <div class="fp-queue-list">
                   ${st.queue.map((s, idx) => ctx.renderSongRowHtml(s, { index: idx, listId: "fpQueue" })).join("")}
                 </div>
               </div>`
            : `<div class="fp-lyrics-pane">
                 <div class="fp-lyrics-stage" id="fp-lyrics-stage">${ctx.buildSyncedLyricsBodyHtml(true)}</div>
               </div>`
          }
        </div>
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

  function renderFullPlayer(fp, ctx) {
    activeStyleHost = fp;
    const cfg = getStyleConfig(ctx);
    const keptCanvas = ctx.getAmbientCanvas?.();
    keptCanvas?.remove();

    let innerHtml = "";
    switch (cfg.style) {
      case "classic": innerHtml = renderClassicHtml(ctx, cfg); break;
      case "poster": innerHtml = renderPosterHtml(ctx, cfg); break;
      case "lyrics": innerHtml = renderLyricsFocusHtml(ctx); break;
      default: innerHtml = renderFlagshipHtml(ctx, cfg); break;
    }

    fp.dataset.playerStyle = cfg.style;
    fp.innerHTML = `
      <canvas id="ambient-canvas"></canvas>
      ${topBarHtml(ctx, cfg)}
      ${innerHtml}
    `;

    if (keptCanvas) fp.querySelector("#ambient-canvas")?.replaceWith(keptCanvas);
    else ctx.initAmbient?.(fp.querySelector("#ambient-canvas"));

    fp._vizCanvas = fp.querySelector("#fp-viz-canvas");
    fp._posterHero = fp.querySelector("#poster-lyrics-hero");
    fp._posterNext = fp.querySelector("#poster-lyrics-next");

    bindStyleEvents(fp, ctx);
  }

  function bindStyleEvents(fp, ctx) {
    const st = ctx.getState();
    const song = st.currentSong;

    fp.querySelector("#fp-close-btn")?.addEventListener("click", () => ctx.toggleFullPlayer());
    fp.querySelector("#fp-open-studio")?.addEventListener("click", () => openStudio(ctx));
    fp.querySelector("#fp-sleep-pill")?.addEventListener("click", () => window.MochyFeatures?.openSleepTimerModal(ctx));
    fp.querySelector("#fp-btn-mixit")?.addEventListener("click", () => window.MochyFeatures?.openMixItModal(ctx));
    fp.querySelector("#fp-btn-sleep")?.addEventListener("click", () => window.MochyFeatures?.openSleepTimerModal(ctx));
    fp.querySelector("#fp-btn-share")?.addEventListener("click", () => window.MochyFeatures?.openLyricsShareModal(ctx));
    fp.querySelector("#fp-btn-about")?.addEventListener("click", () => window.MochyFeatures?.openAboutSongModal(ctx, song));
    fp.querySelector("#fp-codec-badge")?.addEventListener("click", () => window.MochyFeatures?.openAboutSongModal(ctx, song));
    fp.querySelector("#fp-btn-download")?.addEventListener("click", () => {
      if (song) window.MochyFeatures?.toggleDownloadSong(ctx, song);
    });

    fp.querySelector("#fp-mode-lyrics")?.addEventListener("click", () => {
      st.fullPlayerMode = "lyrics";
      ctx.renderFullPlayer();
    });
    fp.querySelector("#fp-mode-queue")?.addEventListener("click", () => {
      st.fullPlayerMode = "queue";
      ctx.renderFullPlayer();
    });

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
    fp.querySelector("#fp-mute-btn")?.addEventListener("click", () => ctx.toggleMute());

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

    const coverEl = fp.querySelector("#fp-cover-dbltap");
    if (coverEl) {
      if (coverEl.classList.contains("fp-tilt-cover")) {
        window.MochyAnim?.bindCoverTilt(coverEl);
      }
      coverEl.addEventListener("dblclick", async (e) => {
        if (!song) return;
        window.MochyAnim?.triggerLikeBurst(e.clientX, e.clientY, fp.querySelector("#fp-like-btn"));
        if (!ctx.isLiked(song.id)) {
          st.library = await ctx.invoke("lib_toggle_like", { song });
          ctx.renderSidebar();
          ctx.renderAllPlayerSurfaces();
        }
      });
    }

    const seekTrack = fp.querySelector("#fp-seek-track");
    if (seekTrack) ctx.bindSliderDrag(seekTrack, (frac) => ctx.seekToFraction(frac));
    const volTrack = fp.querySelector("#fp-vol-track");
    if (volTrack) ctx.bindSliderDrag(volTrack, (frac) => ctx.setVolume(frac));

    ctx.bindLyricsSeekEvents?.(fp);
    ctx.bindItemAndSongCards?.(fp, { fpQueue: st.queue });
  }

  function tick(_now, ctx) {
    const fp = activeStyleHost;
    if (!fp || fp.classList.contains("hidden")) return;
    const st = ctx.getState();
    const style = fp.dataset.playerStyle || "flagship";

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
        return `<div class="sm-poster"><div class="sm-poster-orb">${img}</div><div class="sm-poster-words">Say I'm cold-hearted</div><div class="sm-meta"><b>${esc(songTitle)}</b></div></div>`;
      case "lyrics":
        return `<div class="sm-lyrics"><span class="dim">Got my eyes on the</span><span class="lit">Say I'm cold-hearted</span><span class="dim">But I'm just getting started</span><span class="dim2">Oh, oh, oh</span></div>`;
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
    const title = song?.title || "Blinding Lights";
    const artist = song ? ctx.artistNames(song) : "The Weeknd";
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
    activeLyricLineInfo
  };
})();
