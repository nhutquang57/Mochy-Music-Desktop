(() => {
  "use strict";

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  let sleepEndsAt = 0;
  let sleepEndOfTrack = false;
  let sleepInterval = 0;
  let downloadedIds = new Set();
  let downloadedList = [];
  let activeModules = [];
  let profilesCache = [];
  let offlineMode = false;

  function formatDurationShort(mins) {
    const m = Math.max(0, Math.round(mins || 0));
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return `${h}h ${rem}m`;
  }

  function formatDateShort(ms) {
    try {
      return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    } catch (_) {
      return "2026";
    }
  }

  function formatBytes(b) {
    const n = Number(b || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function getActiveProfile() {
    return profilesCache.find((p) => p.isActive) || profilesCache[0] || null;
  }

  async function linkDiscordAccount(ctx, opts = {}) {
    const s = ctx.getSettings();
    s.prefs = s.prefs || {};
    s.prefs.integrations = s.prefs.integrations || {};
    const cid = s.prefs.integrations.discordClientId || "1562099676591947876";
    const dcUser = await ctx.invoke("discord_connect_profile", { clientId: cid });
    const avatar = dcUser.avatarDataUrl || dcUser.avatarUrl || null;
    const displayName = (dcUser.displayName || dcUser.username || "").trim() || "Listener";

    s.prefs.integrations.discordLinked = true;
    s.prefs.integrations.discordEnabled = true;
    s.prefs.integrations.discordClientId = cid;
    s.prefs.integrations.discordProfile = {
      id: dcUser.id,
      username: dcUser.username,
      displayName,
      avatarUrl: dcUser.avatarUrl,
      avatarDataUrl: dcUser.avatarDataUrl || null
    };
    s.profileName = displayName;
    if (ctx.getState?.()) ctx.getState().userName = displayName;

    if (!profilesCache.length) {
      profilesCache = await ctx.invoke("profiles_list").catch(() => []);
    }
    const active = getActiveProfile();
    if (active) {
      profilesCache = await ctx.invoke("profile_update", {
        id: active.id,
        name: displayName,
        avatar,
        bio: null,
        accentColor: null,
        pin: null
      }).catch(() => profilesCache);
    }

    await ctx.saveSettings(false);
    ctx.renderSidebar?.();
    ctx.renderHomeTab?.();
    ctx.syncDiscordNow?.(false);
    if (opts.showToast) {
      ctx.showToast?.(`Linked Discord as ${displayName}`);
    }
    return dcUser;
  }

  async function syncInitialData(ctx) {
    try {
      const [dls, profs, mods] = await Promise.all([
        ctx.invoke("downloads_list").catch(() => []),
        ctx.invoke("profiles_list").catch(() => []),
        ctx.invoke("modules_list").catch(() => [])
      ]);
      downloadedList = dls || [];
      downloadedIds = new Set(downloadedList.map((d) => d.song.id));
      profilesCache = profs || [];
      applyActiveModules(mods || []);
      offlineMode = !!ctx.getSettings()?.prefs?.behaviour?.offlineMode;
    } catch (_) {}
  }

  const LIQUID_GLASS_SELECTOR = [
    ".top-player-pill",
    ".glass-pill",
    ".sidebar",
    ".right-pane",
    ".popover-card",
    ".context-menu",
    ".settings-card",
    ".mochy-dialog",
    ".studio-modal",
    ".fp-flagship-tools",
    ".fp-corner-disc",
    ".fp-style-chip",
    ".lyrics-switch-btn",
    ".corner-toggle-btn",
    ".back-button",
    ".win-linux-controls"
  ].join(", ");

  let lgTrackingActive = false;
  let lgRafPending = false;
  let lgLastX = 0;
  let lgLastY = 0;
  let lgLastTarget = null;

  function onLiquidGlassMove(ev) {
    lgLastX = ev.clientX;
    lgLastY = ev.clientY;
    lgLastTarget = ev.target;
    if (lgRafPending) return;
    lgRafPending = true;
    requestAnimationFrame(() => {
      lgRafPending = false;
      const el = lgLastTarget?.closest?.(LIQUID_GLASS_SELECTOR);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = Math.max(0, Math.min(100, ((lgLastX - rect.left) / rect.width) * 100));
      const py = Math.max(0, Math.min(100, ((lgLastY - rect.top) / rect.height) * 100));
      el.style.setProperty("--lg-x", `${px.toFixed(1)}%`);
      el.style.setProperty("--lg-y", `${py.toFixed(1)}%`);
    });
  }

  function setLiquidGlassTracking(enabled) {
    if (enabled && !lgTrackingActive) {
      document.addEventListener("pointermove", onLiquidGlassMove, { passive: true });
      lgTrackingActive = true;
    } else if (!enabled && lgTrackingActive) {
      document.removeEventListener("pointermove", onLiquidGlassMove);
      lgTrackingActive = false;
    }
  }

  function applyActiveModules(mods) {
    activeModules = mods || [];
    const root = document.getElementById("app");
    let styleEl = document.getElementById("mochy-modules-css");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "mochy-modules-css";
      document.head.appendChild(styleEl);
    }
    if (root) {
      for (const cls of Array.from(root.classList)) {
        if (cls.startsWith("mod-")) root.classList.remove(cls);
      }
    }
    let css = "";
    let hasLiquidGlass = false;
    for (const m of activeModules) {
      if (!m.enabled) continue;
      if (root) {
        const slug = m.id.replace(/^builtin-/, "");
        root.classList.add(`mod-${slug}`);
        if (slug === "liquid-glass") hasLiquidGlass = true;
      }
      if (m.css) css += `\n${m.css}\n`;
    }
    styleEl.textContent = css;
    setLiquidGlassTracking(hasLiquidGlass);
  }

  async function renderProfileRoute(container, ctx) {
    container.innerHTML = `<div class="mp-loading">Loading profile…</div>`;
    const [profiles, stats] = await Promise.all([
      ctx.invoke("profiles_list").catch(() => profilesCache),
      ctx.invoke("stats_report", { mode: "year", year: null, month: null }).catch(() => null)
    ]);
    profilesCache = profiles || [];
    const active = profilesCache.find((p) => p.isActive) || profilesCache[0] || {
      id: "default", handle: "USR#286698387", name: ctx.getState().userName || "Listener", joinedAt: Date.now(), bio: "Mochy Desktop Listener"
    };
    const totalMins = stats?.allTimeMinutes ?? ctx.getState().library?.recap?.minutes ?? 0;
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    const I = ctx.ICONS;
    const ytAuth = ctx.getYtAuth?.() || { signedIn: false };

    container.innerHTML = `
      <div class="mp-profile-page">
        <div class="mp-hero-surface">
          <div class="mp-watermark" aria-hidden="true">M</div>
          <div class="mp-brand-row">
            <span class="mp-logo-mark">${I.mochy}</span>
            <span class="mp-version-chip">Mochy 1.0.0 Desktop</span>
          </div>
          <h1 class="mp-hello">Hello again, ${esc(active.name)}!</h1>

          <div class="mp-id-card">
            <div class="mp-id-main">
              <div class="mp-id-top">
                <span>PROFILE ${esc(active.handle)}</span>
                <button class="mp-edit-ico" id="mp-edit-profile" title="Edit Profile">${I.edit}</button>
              </div>
              <div class="mp-id-body">
                <label class="mp-avatar-wrap" title="Click to change avatar">
                  ${active.avatar ? `<img src="${esc(active.avatar)}" alt="" />` : `<span>${esc((active.name || "M")[0].toUpperCase())}</span>`}
                  <input type="file" id="mp-avatar-input" accept="image/*" hidden />
                </label>
                <div class="mp-id-fields">
                  <div class="mp-id-label">ID CARD OF</div>
                  <div class="mp-id-name">${esc(active.name)}</div>
                  <div class="mp-id-joined">joined at ${esc(formatDateShort(active.joinedAt))}</div>
                  ${active.bio ? `<div class="mp-id-bio">${esc(active.bio)}</div>` : ""}
                </div>
              </div>
            </div>
            <div class="mp-id-ribbon">
              <span>ID · ${esc(active.name.toUpperCase())}'S CARD · MOCHY</span>
            </div>
          </div>
        </div>

        <div class="mp-yt-account-card">
          <div class="mp-yt-left">
            <div class="mp-yt-badge">${ytAuth.avatar ? `<img src="${esc(ytAuth.avatar)}" alt="" />` : I.user}</div>
            <div>
              <strong>${ytAuth.signedIn ? esc(ytAuth.name || "YouTube Music Account") : "YouTube Music Account"}</strong>
              <span>${ytAuth.signedIn ? esc(ytAuth.channelHandle || ytAuth.email || "Signed in · Personalized Home & Library active") : "Sign in to sync your personalized YouTube Music feed & liked songs"}</span>
            </div>
          </div>
          <div class="mp-yt-actions">
            ${ytAuth.signedIn ? `
              <button class="mp-pill-btn" id="mp-yt-sync">${I.sync}<span>Sync Liked</span></button>
              <button class="mp-pill-btn" id="mp-yt-signout">Sign Out</button>
            ` : `
              <button class="mp-pill-btn primary" id="mp-yt-signin">Sign in with YouTube Music</button>
            `}
          </div>
        </div>

        ${(() => {
          const ig = ctx.getSettings()?.prefs?.integrations || {};
          const dp = ig.discordProfile;
          const dcAv = dp?.avatarDataUrl || dp?.avatarUrl;
          return `
        <div class="mp-yt-account-card">
          <div class="mp-yt-left">
            <div class="mp-yt-badge">${dcAv ? `<img src="${esc(dcAv)}" alt="" />` : `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/></svg>`}</div>
            <div>
              <strong>${ig.discordLinked ? esc(dp?.displayName || "Discord Connected") : "Discord (Mochy Music <3)"}</strong>
              <span>${ig.discordLinked
                ? `${dp?.username ? `@${esc(dp.username)} · ` : ""}Rich Presence active · Name & avatar synced`
                : "Link with Mochy Music <3 to sync your Discord avatar & display name"}</span>
            </div>
          </div>
          <div class="mp-yt-actions">
            ${ig.discordLinked ? `
              <button class="mp-pill-btn" id="mp-dc-link">${I.sync}<span>Re-sync</span></button>
              <button class="mp-pill-btn" id="mp-dc-unlink">Unlink</button>
            ` : `
              <button class="mp-pill-btn primary" id="mp-dc-link">Link with Discord</button>
            `}
          </div>
        </div>`;
        })()}

        <div class="mp-cards-grid">
          <div class="mp-card mp-time-card" id="mp-open-stats">
            <div class="mp-time-row">
              <div class="mp-time-digits">
                <strong>${hrs}</strong><span>h</span>
                <i class="mp-time-sep"></i>
                <strong>${mins}</strong><span>m</span>
              </div>
              <div class="mp-time-lbl">Total Listening<br/>time</div>
            </div>
            <div class="mp-card-divider"></div>
            <div class="mp-card-link"><span>View Stats & Rewrap</span><span>${I.chevronRight}</span></div>
          </div>

          <div class="mp-card mp-ver-card">
            <div class="mp-ver-left">
              <div class="mp-ver-sub">Version & about app</div>
              <div class="mp-ver-num">1.0.0</div>
            </div>
            <button class="mp-pill-btn" id="mp-about-btn">About app</button>
          </div>
        </div>

        <div class="mp-section-head">
          <div>
            <h3>Profiles</h3>
            <span>Share this computer with separate libraries, history, playlists & settings</span>
          </div>
          <button class="mp-pill-btn primary" id="mp-add-profile">+ New Profile</button>
        </div>

        <div class="mp-profiles-row">
          ${profilesCache.map((p) => `
            <div class="mp-prof-tile ${p.isActive ? "active" : ""}" data-prof-id="${esc(p.id)}">
              <div class="mp-prof-av">
                ${p.avatar ? `<img src="${esc(p.avatar)}" alt="" />` : esc((p.name || "U")[0].toUpperCase())}
              </div>
              <div class="mp-prof-meta">
                <strong>${esc(p.name)}${p.hasPin ? ` <span class="mp-pin-tag">PIN</span>` : ""}</strong>
                <span>${p.isActive ? "Active now" : esc(p.handle)}</span>
              </div>
              ${!p.isActive ? `<button class="mp-mini-act" data-switch-prof="${esc(p.id)}" data-has-pin="${p.hasPin ? "1" : "0"}">Switch</button>` : `<span class="mp-active-badge">Active</span>`}
              ${p.id !== "default" && !p.isActive ? `<button class="mp-mini-del" data-del-prof="${esc(p.id)}" title="Delete">${I.close}</button>` : ""}
            </div>`).join("")}
        </div>

        <div class="mp-quick-links">
          <button class="mp-qbtn" id="mp-q-audiolab">${I.sliders}<span>Audio Lab & Mixer</span></button>
          <button class="mp-qbtn" id="mp-q-import">${I.plus}<span>Import Playlists</span></button>
          <button class="mp-qbtn" id="mp-q-downloads">${I.download}<span>Offline Downloads (${downloadedList.length})</span></button>
          <button class="mp-qbtn" id="mp-q-onboard">${I.sparkles}<span>Welcome Setup</span></button>
        </div>
      </div>`;

    container.querySelector("#mp-yt-signin")?.addEventListener("click", () => {
      ctx.invoke("yt_auth_open_login").catch((err) => ctx.showError(String(err)));
    });
    container.querySelector("#mp-yt-signout")?.addEventListener("click", async () => {
      await ctx.invoke("yt_auth_sign_out").catch(() => {});
      renderProfileRoute(container, ctx);
    });
    container.querySelector("#mp-yt-sync")?.addEventListener("click", async (e) => {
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
    container.querySelector("#mp-dc-link")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await linkDiscordAccount(ctx, { showToast: true });
        renderProfileRoute(container, ctx);
      } catch (err) {
        ctx.showError(String(err));
        btn.disabled = false;
      }
    });
    container.querySelector("#mp-dc-unlink")?.addEventListener("click", async () => {
      const s = ctx.getSettings();
      s.prefs = s.prefs || {};
      s.prefs.integrations = s.prefs.integrations || {};
      s.prefs.integrations.discordLinked = false;
      s.prefs.integrations.discordProfile = null;
      await ctx.saveSettings(false);
      ctx.showToast?.("Discord unlinked");
      renderProfileRoute(container, ctx);
    });

    container.querySelector("#mp-open-stats").onclick = () => ctx.pushRoute({ type: "stats" });
    container.querySelector("#mp-about-btn").onclick = () => openAboutAppModal(ctx);
    container.querySelector("#mp-q-audiolab").onclick = () => ctx.openSettings("audio_lab");
    container.querySelector("#mp-q-import").onclick = () => openImporterModal(ctx);
    container.querySelector("#mp-q-downloads").onclick = () => ctx.pushRoute({ type: "downloads" });
    container.querySelector("#mp-q-onboard").onclick = () => openOnboardingModal(ctx);

    container.querySelector("#mp-avatar-input")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          profilesCache = await ctx.invoke("profile_update", {
            id: active.id, name: null, avatar: String(reader.result), bio: null, accentColor: null, pin: null
          });
          renderProfileRoute(container, ctx);
        } catch (err) { ctx.showError(err); }
      };
      reader.readAsDataURL(file);
    });

    container.querySelector("#mp-edit-profile").onclick = () => {
      openProfileEditorModal(ctx, active, () => renderProfileRoute(container, ctx));
    };
    container.querySelector("#mp-add-profile").onclick = () => {
      openProfileEditorModal(ctx, null, () => renderProfileRoute(container, ctx));
    };

    container.querySelectorAll("[data-switch-prof]").forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.switchProf;
        let pin = null;
        if (btn.dataset.hasPin === "1") {
          pin = window.prompt("Enter profile PIN:");
          if (pin == null) return;
        }
        try {
          const [profs, snap, settings] = await ctx.invoke("profile_switch", { id, pin });
          profilesCache = profs;
          ctx.onProfileSwitched(snap, settings);
          renderProfileRoute(container, ctx);
        } catch (err) { ctx.showError(err); }
      };
    });

    container.querySelectorAll("[data-del-prof]").forEach((btn) => {
      btn.onclick = async () => {
        if (!window.confirm("Delete this profile and its library?")) return;
        try {
          profilesCache = await ctx.invoke("profile_delete", { id: btn.dataset.delProf });
          renderProfileRoute(container, ctx);
        } catch (err) { ctx.showError(err); }
      };
    });
  }

  function openProfileEditorModal(ctx, existing, onDone) {
    const isNew = !existing;
    const layer = window.MochyModal.open(`
      <div class="mochy-dialog">
        <div class="md-head">
          <h3>${isNew ? "Create Profile" : "Edit Profile"}</h3>
          <button class="icon-btn" id="md-close">${ctx.ICONS.close}</button>
        </div>
        <div class="md-body">
          <label class="md-field"><span>Display Name</span><input class="ms-input" id="pe-name" value="${esc(existing?.name || "")}" placeholder="Your name" /></label>
          ${!isNew ? `<label class="md-field"><span>Bio / Tagline</span><input class="ms-input" id="pe-bio" value="${esc(existing?.bio || "")}" placeholder="Mochy Desktop Listener" /></label>` : ""}
          <label class="md-field"><span>Optional PIN Lock (4–8 digits, leave blank for none)</span><input class="ms-input" id="pe-pin" type="password" placeholder="Optional PIN" /></label>
        </div>
        <div class="md-foot">
          <button class="ms-action-btn" id="pe-cancel">Cancel</button>
          <button class="ms-action-btn primary" id="pe-save">${isNew ? "Create" : "Save Changes"}</button>
        </div>
      </div>`);
    if (!layer) return;
    const close = () => window.MochyModal.close();
    layer.querySelector("#md-close").onclick = close;
    layer.querySelector("#pe-cancel").onclick = close;
    layer.querySelector("#pe-save").onclick = async () => {
      const name = layer.querySelector("#pe-name").value.trim();
      const pin = layer.querySelector("#pe-pin").value.trim();
      if (!name) return ctx.showError("Please enter a profile name");
      try {
        if (isNew) {
          profilesCache = await ctx.invoke("profile_create", { name, avatar: null, pin: pin || null });
        } else {
          const bio = layer.querySelector("#pe-bio")?.value ?? existing.bio;
          profilesCache = await ctx.invoke("profile_update", {
            id: existing.id, name, avatar: null, bio, accentColor: null, pin: pin ? pin : null
          });
        }
        close();
        onDone?.();
      } catch (err) { ctx.showError(err); }
    };
  }

  let statsViewState = { mode: "month", year: new Date().getFullYear(), month: new Date().getMonth() + 1 };

  async function renderStatsRoute(container, ctx) {
    container.innerHTML = `<div class="mp-loading">Crunching your listening stats…</div>`;
    const rep = await ctx.invoke("stats_report", {
      mode: statsViewState.mode,
      year: statsViewState.year,
      month: statsViewState.month
    }).catch(() => null);
    if (!rep) {
      container.innerHTML = `<div class="mp-loading">Could not load stats.</div>`;
      return;
    }

    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const fullMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const genres = rep.genres?.length ? rep.genres : [{ name: "Pop", percent: 100, count: 0, color: "#3b82f6" }];
    const domGenre = genres[0];

    const r = 54, circ = 2 * Math.PI * r;
    let offset = 0;
    const donutSegs = genres.map((g) => {
      const len = (Math.max(2, g.percent) / 100) * circ;
      const seg = `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${esc(g.color)}" stroke-width="18" stroke-dasharray="${len.toFixed(1)} ${(circ - len).toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}" stroke-linecap="butt" />`;
      offset += len;
      return seg;
    }).join("");

    const maxHour = Math.max(1, ...(rep.hourlyPlays || [1]));

    container.innerHTML = `
      <div class="stats-page">
        <div class="stats-head">
          <div class="stats-title-row">
            <h1>Stats</h1>
            <button class="stats-recap-trigger" id="stats-open-rewrap">${rep.year} Re'cap ›</button>
          </div>
          <div class="stats-mode-pills">
            <button class="fp-mini-pill ${statsViewState.mode === "month" ? "active" : ""}" data-st-mode="month">Month</button>
            <button class="fp-mini-pill ${statsViewState.mode === "year" ? "active" : ""}" data-st-mode="year">Year (${rep.year})</button>
            <button class="fp-mini-pill" id="stats-year-prev">‹ ${rep.year - 1}</button>
            <button class="fp-mini-pill" id="stats-year-next">${rep.year + 1} ›</button>
          </div>
        </div>

        <div class="stats-ruler-wrap">
          <div class="stats-ruler">
            ${months.map((m, i) => {
              const active = statsViewState.mode === "month" && i + 1 === rep.month;
              return `
                <button class="stats-ruler-month ${active ? "active" : ""}" data-st-month="${i + 1}">
                  <span class="stats-ruler-lbl">${active ? fullMonths[i] : m}</span>
                  <span class="stats-ticks"><i></i><i></i><i></i><i class="maj"></i><i></i><i></i><i></i></span>
                </button>`;
            }).join("")}
          </div>
        </div>

        <div class="stats-grid">
          <div class="stats-card big">
            <div class="stats-card-kicker">${statsViewState.mode === "year" ? `In ${rep.year}` : `In ${fullMonths[rep.month - 1]}`}, you've been listening for</div>
            <div class="stats-big-time">${rep.totalHours}<span>h</span>:${String(rep.remMinutes).padStart(2, "0")}<span>m</span></div>
            <div class="stats-divider"></div>
            <div class="stats-counts-row">
              <span><i></i>${rep.uniqueSongs} Songs</span>
              <span><i></i>${rep.uniqueArtists} Artists</span>
              <span><i></i>${rep.uniqueAlbums} Albums</span>
              <span><i></i>${rep.totalPlays} Plays</span>
            </div>
          </div>

          <div class="stats-card big">
            <div class="stats-card-kicker">Dominant Genre</div>
            <div class="stats-dom-title">${esc(domGenre.name)}</div>
            <div class="stats-donut-row">
              <svg viewBox="0 0 140 140" class="stats-donut-svg">
                <g transform="rotate(-90 70 70)">${donutSegs}</g>
              </svg>
              <div class="stats-donut-readout">
                <span class="stats-donut-dash"></span>
                <div>
                  <strong>${domGenre.percent}%</strong>
                  <span>${esc(domGenre.name)}</span>
                </div>
              </div>
            </div>
            <div class="stats-genre-legend">
              ${genres.map((g) => `<span><i style="background:${esc(g.color)}"></i>${esc(g.name)} (${g.percent}%)</span>`).join("")}
            </div>
          </div>
        </div>

        <div class="stats-card">
          <div class="stats-card-kicker">Listening Clock (24h Activity)</div>
          <div class="stats-hour-bars">
            ${(rep.hourlyPlays || []).map((cnt, h) => `
              <div class="stats-hbar-col" title="${h}:00 — ${cnt} plays">
                <div class="stats-hbar" style="height:${Math.max(8, Math.round((cnt / maxHour) * 100))}%"></div>
                <span>${h % 4 === 0 ? `${h}h` : ""}</span>
              </div>`).join("")}
          </div>
        </div>

        <div class="stats-two-col">
          <div class="stats-card">
            <div class="stats-card-kicker">Top Songs</div>
            ${rep.topSongs?.length
              ? rep.topSongs.slice(0, 10).map((e, idx) => `
                  <div class="stats-rank-row" data-stats-song="${idx}">
                    <span class="stats-rank-num">${idx + 1}</span>
                    ${e.song.thumbnail ? `<img src="${esc(ctx.proxyImg(ctx.sizedCover(e.song.thumbnail, 120)))}" alt="" />` : ""}
                    <div class="stats-rank-meta">
                      <strong>${esc(e.song.title)}</strong>
                      <span>${esc(ctx.artistNames(e.song))}</span>
                    </div>
                    <span class="stats-rank-plays">${e.plays} plays</span>
                  </div>`).join("")
              : `<div class="ms-empty">Play songs to populate your top tracks.</div>`}
          </div>

          <div class="stats-card">
            <div class="stats-card-kicker">Top Artists</div>
            ${rep.topArtists?.length
              ? rep.topArtists.slice(0, 10).map((a, idx) => `
                  <div class="stats-rank-row stats-artist-row" data-stats-artist="${idx}">
                    <span class="stats-rank-num">${idx + 1}</span>
                    ${a.thumbnail
                      ? `<img class="stats-artist-avatar" src="${esc(ctx.proxyImg(ctx.sizedCover(a.thumbnail, 160)))}" alt="" loading="lazy" />`
                      : `<div class="stats-artist-dot">${esc((a.name || "A")[0].toUpperCase())}</div>`}
                    <div class="stats-rank-meta"><strong>${esc(a.name)}</strong></div>
                    <span class="stats-rank-plays">${a.plays} plays</span>
                  </div>`).join("")
              : `<div class="ms-empty">Your most played artists will appear here.</div>`}
          </div>
        </div>
      </div>`;

    container.querySelector("#stats-open-rewrap").onclick = () => openRewrapStoryModal(ctx, rep);
    container.querySelectorAll("[data-st-mode]").forEach((b) => {
      b.onclick = () => {
        statsViewState.mode = b.dataset.stMode;
        renderStatsRoute(container, ctx);
      };
    });
    container.querySelectorAll("[data-st-month]").forEach((b) => {
      b.onclick = () => {
        statsViewState.mode = "month";
        statsViewState.month = Number(b.dataset.stMonth);
        renderStatsRoute(container, ctx);
      };
    });
    container.querySelector("#stats-year-prev").onclick = () => { statsViewState.year--; renderStatsRoute(container, ctx); };
    container.querySelector("#stats-year-next").onclick = () => { statsViewState.year++; renderStatsRoute(container, ctx); };
    container.querySelectorAll("[data-stats-song]").forEach((row) => {
      row.onclick = () => {
        const list = rep.topSongs.map((x) => x.song);
        const i = Number(row.dataset.statsSong);
        if (list[i]) ctx.playSong(list[i], list, i);
      };
    });
    container.querySelectorAll("[data-stats-artist]").forEach((row) => {
      row.onclick = () => {
        const a = rep.topArtists?.[Number(row.dataset.statsArtist)];
        if (!a) return;
        if (a.id) {
          ctx.pushRoute({ type: "artist", id: a.id, title: a.name });
        } else if (ctx.openSearchQuery) {
          ctx.openSearchQuery(a.name);
        }
      };
    });
  }

  function openRewrapStoryModal(ctx, rep) {
    const topSong = rep.topSongs?.[0];
    const topArtist = rep.topArtists?.[0];
    const domGenre = rep.genres?.[0] || { name: "Eclectic", percent: 100 };

    const slides = [
      { bg: "linear-gradient(145deg,#181b2a 0%,#29224a 55%,#441d48 100%)", kicker: "MOCHY REWRAP", big: `${rep.label}`, sub: "Your listening story, computed privately on your PC." },
      { bg: "linear-gradient(145deg,#101724 0%,#1d2e4c 55%,#1a4257 100%)", kicker: "TIME IN THE MUSIC", big: `${rep.totalHours}h ${rep.remMinutes}m`, sub: `Across ${rep.totalPlays} plays, ${rep.uniqueSongs} unique songs & ${rep.uniqueArtists} artists.` },
      { bg: "linear-gradient(145deg,#2a1438 0%,#541c4c 60%,#7a2342 100%)", kicker: "YOUR #1 SONG", art: topSong?.song?.thumbnail ? ctx.proxyImg(ctx.sizedCover(topSong.song.thumbnail, 600)) : "", big: topSong?.song?.title || "Keep Listening!", sub: topSong ? `${ctx.artistNames(topSong.song)} · ${topSong.plays} plays` : "Play a few tracks to crown your #1." },
      { bg: "linear-gradient(145deg,#0f2320 0%,#143f3c 55%,#1b495e 100%)", kicker: "TOP ARTIST & GENRE", big: topArtist?.name || domGenre.name, sub: topArtist ? `${topArtist.plays} plays · Dominant vibe: ${domGenre.name} (${domGenre.percent}%)` : `Dominant vibe: ${domGenre.name}` },
      { bg: "linear-gradient(145deg,#141418 0%,#232436 55%,#2e2b4b 100%)", kicker: "SUMMARY CARD", summary: true, big: rep.label, sub: `${rep.totalHours}h ${rep.remMinutes}m · ${rep.totalPlays} plays` }
    ];

    let idx = 0;
    const render = () => {
      const s = slides[idx];
      const layer = window.MochyModal.open(`
        <div class="rewrap-modal" style="background:${s.bg};">
          <div class="rw-bars">${slides.map((_, i) => `<span class="${i <= idx ? "on" : ""}"></span>`).join("")}</div>
          <button class="rw-close" id="rw-close">${ctx.ICONS.close}</button>
          <div class="rw-stage">
            <div class="rw-kicker">${esc(s.kicker)}</div>
            ${s.art ? `<img class="rw-art" src="${esc(s.art)}" alt="" />` : ""}
            <h1 class="rw-big">${esc(s.big)}</h1>
            <p class="rw-sub">${esc(s.sub)}</p>
            ${s.summary ? `<div class="rw-summary-list">${(rep.topSongs || []).slice(0, 5).map((e, i) => `<div><span>#${i + 1}</span><b>${esc(e.song.title)}</b><em>${e.plays}×</em></div>`).join("")}</div>` : ""}
          </div>
          <div class="rw-nav">
            <button class="studio-pill-btn secondary" id="rw-prev" ${idx === 0 ? "disabled" : ""}>Prev</button>
            <button class="studio-pill-btn primary" id="rw-next">${idx === slides.length - 1 ? "Done" : "Next"}</button>
          </div>
        </div>`);
      if (!layer) return;
      layer.querySelector("#rw-close").onclick = () => window.MochyModal.close();
      layer.querySelector("#rw-prev").onclick = () => { if (idx > 0) { idx--; render(); } };
      layer.querySelector("#rw-next").onclick = () => {
        if (idx < slides.length - 1) { idx++; render(); }
        else window.MochyModal.close();
      };
    };
    render();
  }

  function openMixItModal(ctx) {
    const settings = ctx.getSettings();
    window.MochySettingsUI?.ensurePrefsOnSettings(settings);
    const cf = settings.prefs.audioLab.crossfade || {
      enabled: false, durationSec: 4.5, outgoingEffect: "CROSSFADE", incomingEffect: "CROSSFADE", beatMatch: "AUTO"
    };
    settings.prefs.audioLab.crossfade = cf;
    const fxList = window.MochyAudioFX?.MIXIT_EFFECTS || [];

    const render = () => {
      const outObj = fxList.find((x) => x.id === cf.outgoingEffect) || fxList[1];
      const inObj = fxList.find((x) => x.id === cf.incomingEffect) || fxList[1];
      const dur = Number(cf.durationSec || 4.5);

      const layer = window.MochyModal.open(`
        <div class="mochy-dialog wide mixit-dialog">
          <div class="md-head">
            <div>
              <h3>MixIt · Transition Editor</h3>
              <span class="md-sub">Shape how one track blends into the next with real-time Dual-Deck DSP</span>
            </div>
            <div style="display:flex;align-items:center;gap:12px;">
              <button class="toggle-switch ${cf.enabled ? "on" : ""}" id="mx-enable"></button>
              <button class="icon-btn" id="md-close">${ctx.ICONS.close}</button>
            </div>
          </div>

          <div class="md-body">
            <div class="mx-stage">
              <svg viewBox="0 0 600 130" class="mx-curve-svg">
                <defs>
                  <linearGradient id="mxOut" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#f43f5e" stop-opacity="0.45"/><stop offset="100%" stop-color="#f43f5e" stop-opacity="0.02"/></linearGradient>
                  <linearGradient id="mxIn" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#e5e7eb" stop-opacity="0.02"/><stop offset="100%" stop-color="#e5e7eb" stop-opacity="0.38"/></linearGradient>
                </defs>
                <rect x="0" y="0" width="600" height="130" rx="14" fill="rgba(255,255,255,0.03)"/>
                <path d="M20,24 L${240 - dur * 10},24 C300,24 340,108 ${360 + dur * 10},108 L580,108 L580,115 L20,115 Z" fill="url(#mxOut)"/>
                <path d="M20,108 L${240 - dur * 10},108 C300,108 340,24 ${360 + dur * 10},24 L580,24 L580,115 L20,115 Z" fill="url(#mxIn)"/>
                <path d="M20,24 L${240 - dur * 10},24 C300,24 340,108 ${360 + dur * 10},108" fill="none" stroke="#fb7185" stroke-width="2.4"/>
                <path d="M${240 - dur * 10},108 C300,108 340,24 ${360 + dur * 10},24 L580,24" fill="none" stroke="#ffffff" stroke-width="2.4"/>
                <text x="32" y="46" fill="#fda4af" font-size="11" font-weight="700">SONG 1 · ${esc(outObj?.label || "Crossfade")}</text>
                <text x="568" y="46" text-anchor="end" fill="#f3f4f6" font-size="11" font-weight="700">SONG 2 · ${esc(inObj?.label || "Crossfade")}</text>
                <text x="300" y="122" text-anchor="middle" fill="rgba(255,255,255,0.55)" font-size="11">${dur.toFixed(1)}s overlap window</text>
              </svg>
            </div>

            <div class="ms-card-group" style="margin-top:12px;">
              <div class="ms-row ms-row-col">
                <div class="ms-row-head">
                  <div class="ms-row-text"><div class="ms-row-title">Transition Window</div><div class="ms-row-desc">Duration of dual-deck overlap before track end</div></div>
                  <span class="ms-val-pill" id="mx-dur-val">${dur.toFixed(1)} s</span>
                </div>
                <input class="ms-slider" type="range" id="mx-dur" min="1.5" max="12" step="0.5" value="${dur}" />
              </div>
            </div>

            <div class="ms-section-title">Outgoing Track Effect (Song 1)</div>
            <div class="mx-chips">
              ${fxList.filter((x) => x.out).map((fx) => `
                <button class="ms-chip ${cf.outgoingEffect === fx.id ? "active" : ""}" data-mx-out="${fx.id}" title="${esc(fx.desc)}">${esc(fx.label)}</button>`).join("")}
            </div>
            <div class="ms-row-desc" style="margin:4px 4px 10px;">${esc(outObj?.desc || "")}</div>

            <div class="ms-section-title">Incoming Track Effect (Song 2)</div>
            <div class="mx-chips">
              ${fxList.filter((x) => x.inc).map((fx) => `
                <button class="ms-chip ${cf.incomingEffect === fx.id ? "active" : ""}" data-mx-in="${fx.id}" title="${esc(fx.desc)}">${esc(fx.label)}</button>`).join("")}
            </div>
            <div class="ms-row-desc" style="margin:4px 4px 10px;">${esc(inObj?.desc || "")}</div>
          </div>

          <div class="md-foot">
            <button class="ms-action-btn" id="mx-test-next">Test Transition Now</button>
            <button class="ms-action-btn primary" id="mx-done">Save & Close</button>
          </div>
        </div>`);
      if (!layer) return;

      const save = () => { ctx.applyAllEffects(); ctx.saveSettings(false); };
      layer.querySelector("#md-close").onclick = () => window.MochyModal.close();
      layer.querySelector("#mx-done").onclick = () => { save(); window.MochyModal.close(); };
      layer.querySelector("#mx-enable").onclick = () => { cf.enabled = !cf.enabled; save(); render(); };
      layer.querySelector("#mx-dur").oninput = (e) => {
        cf.durationSec = parseFloat(e.target.value);
        layer.querySelector("#mx-dur-val").textContent = `${cf.durationSec.toFixed(1)} s`;
        save();
      };
      layer.querySelector("#mx-dur").onchange = () => render();
      layer.querySelectorAll("[data-mx-out]").forEach((b) => {
        b.onclick = () => { cf.outgoingEffect = b.dataset.mxOut; cf.enabled = true; save(); render(); };
      });
      layer.querySelectorAll("[data-mx-in]").forEach((b) => {
        b.onclick = () => { cf.incomingEffect = b.dataset.mxIn; cf.enabled = true; save(); render(); };
      });
      layer.querySelector("#mx-test-next").onclick = () => {
        cf.enabled = true;
        save();
        window.MochyModal.close();
        ctx.playNext(true);
      };
    };
    render();
  }

  function openLyricsShareModal(ctx) {
    const st = ctx.getState();
    const song = st.currentSong;
    const lyr = st.currentLyrics;
    if (!song) return ctx.showError("Play a song first to create a Lyrics Share Card.");
    const lines = (lyr?.lines || []).filter((l) => l.text?.trim());

    const themes = [
      { id: "mesh", name: "Cover Mesh", bg: ["#2b1a4a", "#120c22"], ink: "#ffffff" },
      { id: "oled", name: "OLED Ink", bg: ["#070709", "#141418"], ink: "#ffffff" },
      { id: "sunset", name: "Sunset", bg: ["#be185d", "#f97316"], ink: "#ffffff" },
      { id: "polaroid", name: "Paper Light", bg: ["#f8fafc", "#e2e8f0"], ink: "#0f172a" },
      { id: "emerald", name: "Aurora", bg: ["#064e3b", "#0ea5e9"], ink: "#ffffff" }
    ];

    const curIdx = Math.max(0, window.MochyPlayerStyles?.activeLyricLineInfo(ctx)?.index ?? 0);
    const selected = new Set(lines.length ? [curIdx, Math.min(lines.length - 1, curIdx + 1)] : []);
    let themeId = "mesh";

    const drawCard = (canvas) => {
      const c = canvas.getContext("2d");
      const W = 900, H = 1120;
      canvas.width = W;
      canvas.height = H;
      const th = themes.find((t) => t.id === themeId) || themes[0];
      const grad = c.createLinearGradient(0, 0, W, H);
      if (themeId === "mesh" && st.palette?.length >= 4) {
        const toRgb = (p) => `rgb(${Math.round(p[0] * 220)},${Math.round(p[1] * 220)},${Math.round(p[2] * 220)})`;
        grad.addColorStop(0, toRgb(st.palette[1]));
        grad.addColorStop(0.55, toRgb(st.palette[0]));
        grad.addColorStop(1, toRgb(st.palette[2]));
      } else {
        grad.addColorStop(0, th.bg[0]);
        grad.addColorStop(1, th.bg[1]);
      }
      c.fillStyle = grad;
      c.fillRect(0, 0, W, H);

      c.fillStyle = th.ink === "#ffffff" ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)";
      c.beginPath();
      c.roundRect(56, 56, W - 112, H - 112, 42);
      c.fill();

      c.fillStyle = th.ink;
      c.font = "700 34px Inter, Segoe UI, sans-serif";
      c.fillText(song.title.slice(0, 34), 108, 152);
      c.globalAlpha = 0.65;
      c.font = "600 24px Inter, Segoe UI, sans-serif";
      c.fillText(ctx.artistNames(song).slice(0, 44), 108, 192);
      c.globalAlpha = 1;

      const pickedLines = Array.from(selected).sort((a, b) => a - b).map((i) => lines[i]?.text).filter(Boolean);
      const display = pickedLines.length ? pickedLines : [`"${song.title}"`, ctx.artistNames(song)];
      c.fillStyle = th.ink;
      c.font = "700 46px Inter, Segoe UI, sans-serif";
      let y = 330;
      const maxW = W - 216;
      for (const text of display) {
        const words = text.split(/\s+/);
        let line = "";
        for (const w of words) {
          const test = line ? `${line} ${w}` : w;
          if (c.measureText(test).width > maxW && line) {
            c.fillText(line, 108, y);
            y += 60;
            line = w;
          } else {
            line = test;
          }
        }
        if (line) { c.fillText(line, 108, y); y += 72; }
        if (y > H - 190) break;
      }

      c.globalAlpha = 0.55;
      c.font = "700 22px Inter, Segoe UI, sans-serif";
      c.fillText("MOCHY MUSIC · 1.0.0", 108, H - 96);
      c.globalAlpha = 1;
    };

    const render = () => {
      const layer = window.MochyModal.open(`
        <div class="mochy-dialog wide share-dialog">
          <div class="md-head">
            <h3>Lyrics Share Card Studio</h3>
            <button class="icon-btn" id="md-close">${ctx.ICONS.close}</button>
          </div>
          <div class="share-split">
            <div class="share-left">
              <div class="ms-section-title" style="margin-top:0;">Pick up to 5 lyric lines</div>
              <div class="share-lines-list">
                ${lines.length
                  ? lines.map((l, i) => `<button class="share-line-pick ${selected.has(i) ? "on" : ""}" data-sl="${i}">${esc(l.text)}</button>`).join("")
                  : `<div class="ms-empty">No synced lines for this track — title card mode active.</div>`}
              </div>
              <div class="ms-section-title">Card Backdrop</div>
              <div class="mx-chips">
                ${themes.map((t) => `<button class="ms-chip ${themeId === t.id ? "active" : ""}" data-sth="${t.id}">${t.name}</button>`).join("")}
              </div>
            </div>
            <div class="share-right">
              <canvas id="share-preview-canvas" class="share-canvas"></canvas>
            </div>
          </div>
          <div class="md-foot">
            <button class="ms-action-btn" id="sh-cancel">Close</button>
            <button class="ms-action-btn primary" id="sh-export">Save High-Res PNG…</button>
          </div>
        </div>`);
      if (!layer) return;

      const canvas = layer.querySelector("#share-preview-canvas");
      drawCard(canvas);
      layer.querySelector("#md-close").onclick = () => window.MochyModal.close();
      layer.querySelector("#sh-cancel").onclick = () => window.MochyModal.close();
      layer.querySelectorAll("[data-sl]").forEach((b) => {
        b.onclick = () => {
          const i = Number(b.dataset.sl);
          if (selected.has(i)) selected.delete(i);
          else if (selected.size < 5) selected.add(i);
          render();
        };
      });
      layer.querySelectorAll("[data-sth]").forEach((b) => {
        b.onclick = () => { themeId = b.dataset.sth; render(); };
      });
      layer.querySelector("#sh-export").onclick = async () => {
        const dataUrl = canvas.toDataURL("image/png");
        const safe = (song.title || "mochy-lyrics").replace(/[^a-z0-9-_]+/gi, "_");
        try {
          const saved = await ctx.invoke("save_png_data_url", { defaultName: `${safe}_lyrics.png`, dataUrl });
          if (saved) ctx.showToast?.("Saved lyrics card PNG!");
        } catch (err) { ctx.showError(err); }
      };
    };
    render();
  }

  function getSleepLabel() {
    if (sleepEndOfTrack) return "End of track";
    if (!sleepEndsAt) return "";
    const rem = Math.max(0, Math.ceil((sleepEndsAt - Date.now()) / 1000));
    const m = Math.floor(rem / 60);
    const s = rem % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function startSleepTimer(ctx, minutes, endOfTrack = false) {
    clearInterval(sleepInterval);
    sleepEndOfTrack = endOfTrack;
    if (endOfTrack) {
      sleepEndsAt = 0;
      ctx.showToast?.("Sleep timer set: pause after current track");
      ctx.renderAllPlayerSurfaces();
      return;
    }
    if (!minutes || minutes <= 0) {
      sleepEndsAt = 0;
      ctx.renderAllPlayerSurfaces();
      return;
    }
    const baseVol = ctx.getState().volume;
    sleepEndsAt = Date.now() + minutes * 60 * 1000;
    ctx.showToast?.(`Sleep timer set for ${minutes} min`);
    sleepInterval = setInterval(() => {
      const remMs = sleepEndsAt - Date.now();
      if (remMs <= 0) {
        clearInterval(sleepInterval);
        sleepEndsAt = 0;
        ctx.audio?.pause();
        ctx.setVolume(baseVol);
        ctx.renderAllPlayerSurfaces();
        ctx.showToast?.("Sleep timer ended — playback paused");
      } else if (remMs < 10000) {
        ctx.audio?.setVolume(baseVol * (remMs / 10000));
      }
      const pill = document.getElementById("fp-sleep-pill");
      if (pill) {
        const span = pill.querySelector("span");
        if (span) span.textContent = getSleepLabel();
      }
    }, 500);
    ctx.renderAllPlayerSurfaces();
  }

  function checkSleepEndOfTrack(ctx) {
    if (!sleepEndOfTrack) return false;
    sleepEndOfTrack = false;
    ctx.audio?.pause();
    ctx.showToast?.("Sleep timer ended at end of track");
    ctx.renderAllPlayerSurfaces();
    return true;
  }

  function openSleepTimerModal(ctx) {
    const activeLbl = getSleepLabel();
    const layer = window.MochyModal.open(`
      <div class="mochy-dialog">
        <div class="md-head">
          <h3 style="display:flex;align-items:center;gap:8px;">${ctx.ICONS.moon}<span>Sleep Timer</span></h3>
          <button class="icon-btn" id="md-close">${ctx.ICONS.close}</button>
        </div>
        <div class="md-body">
          ${activeLbl ? `<div class="sleep-active-banner"><span>Active: <b>${esc(activeLbl)}</b></span><button class="ms-mini-btn danger" id="sl-cancel">Turn Off</button></div>` : ""}
          <div class="sleep-grid">
            ${[5, 15, 30, 45, 60, 90].map((m) => `<button class="sleep-opt" data-sl-min="${m}"><strong>${m}</strong><span>minutes</span></button>`).join("")}
          </div>
          <button class="ms-action-btn" id="sl-eot" style="width:100%;margin-top:10px;">Pause at end of current track</button>
        </div>
      </div>`);
    if (!layer) return;
    const close = () => window.MochyModal.close();
    layer.querySelector("#md-close").onclick = close;
    layer.querySelector("#sl-cancel")?.addEventListener("click", () => { startSleepTimer(ctx, 0, false); close(); });
    layer.querySelector("#sl-eot").onclick = () => { startSleepTimer(ctx, 0, true); close(); };
    layer.querySelectorAll("[data-sl-min]").forEach((b) => {
      b.onclick = () => { startSleepTimer(ctx, Number(b.dataset.slMin), false); close(); };
    });
  }

  async function openAboutSongModal(ctx, song) {
    if (!song) return;
    const meta = ctx.getStreamMeta?.();
    const thumb = ctx.songThumb(song);
    const imgSrc = thumb ? ctx.proxyImg(ctx.sizedCover(thumb, 400)) : "";

    const layer = window.MochyModal.open(`
      <div class="mochy-dialog wide">
        <div class="md-head">
          <h3>About Song & Stream Info</h3>
          <button class="icon-btn" id="md-close">${ctx.ICONS.close}</button>
        </div>
        <div class="md-body">
          <div class="about-song-top">
            ${imgSrc ? `<img src="${esc(imgSrc)}" alt="" />` : ""}
            <div>
              <h2>${esc(song.title)}</h2>
              <p>${esc(ctx.artistNames(song))}</p>
              <div class="about-badges">
                <span>${esc(meta?.codec || (song.source === "local" ? "LOCAL" : "OPUS"))}</span>
                ${meta?.bitrate ? `<span>${Math.round(meta.bitrate / 1000)} kbps</span>` : ""}
                ${meta?.sampleRate ? `<span>${(meta.sampleRate / 1000).toFixed(1)} kHz</span>` : ""}
                ${meta?.loudnessDb != null ? `<span>Loudness ${meta.loudnessDb.toFixed(1)} dB</span>` : ""}
                <span>ID: ${esc(song.id)}</span>
              </div>
            </div>
          </div>

          <div class="ms-section-title">Encyclopedia & Artist Notes</div>
          <div class="ms-card-group" id="about-wiki-box">
            <div class="ms-row-desc">Fetching song & artist story from Wikipedia…</div>
          </div>
        </div>
        <div class="md-foot">
          <button class="ms-action-btn" id="as-edit">Edit Song Metadata…</button>
          <button class="ms-action-btn primary" id="as-close">Done</button>
        </div>
      </div>`);
    if (!layer) return;

    layer.querySelector("#md-close").onclick = () => window.MochyModal.close();
    layer.querySelector("#as-close").onclick = () => window.MochyModal.close();
    layer.querySelector("#as-edit").onclick = () => openSongEditorModal(ctx, song);

    try {
      const info = await ctx.invoke("song_about", { title: song.title, artist: ctx.artistNames(song) });
      const box = layer.querySelector("#about-wiki-box");
      if (box && info) {
        box.innerHTML = `
          <div class="about-wiki-text">${esc(info.summary)}</div>
          ${info.artistBio && info.artistBio !== info.summary ? `<div class="ms-section-title" style="margin-top:12px;">About the Artist</div><div class="about-wiki-text">${esc(info.artistBio)}</div>` : ""}
          <div class="ms-row-desc" style="margin-top:8px;">Source: ${esc(info.source)}</div>`;
      }
    } catch (_) {}
  }

  function openSongEditorModal(ctx, song) {
    if (!song) return;
    const layer = window.MochyModal.open(`
      <div class="mochy-dialog">
        <div class="md-head">
          <h3>Edit Song Info</h3>
          <button class="icon-btn" id="md-close">${ctx.ICONS.close}</button>
        </div>
        <div class="md-body">
          <label class="md-field"><span>Title</span><input class="ms-input" id="se-title" value="${esc(song.title)}" /></label>
          <label class="md-field"><span>Artists (comma separated)</span><input class="ms-input" id="se-artist" value="${esc(ctx.artistNames(song))}" /></label>
          <label class="md-field"><span>Custom Cover URL</span><input class="ms-input" id="se-thumb" value="${esc(song.thumbnail || "")}" /></label>
        </div>
        <div class="md-foot">
          <button class="ms-action-btn" id="se-cancel">Cancel</button>
          <button class="ms-action-btn primary" id="se-save">Save Edits</button>
        </div>
      </div>`);
    if (!layer) return;
    const close = () => window.MochyModal.close();
    layer.querySelector("#md-close").onclick = close;
    layer.querySelector("#se-cancel").onclick = close;
    layer.querySelector("#se-save").onclick = async () => {
      const title = layer.querySelector("#se-title").value.trim();
      const artist = layer.querySelector("#se-artist").value.trim();
      const thumbnail = layer.querySelector("#se-thumb").value.trim();
      try {
        const snap = await ctx.invoke("song_save_edit", {
          edit: { songId: song.id, title: title || null, artist: artist || null, album: null, thumbnail: thumbnail || null, customLyrics: null }
        });
        if (title) song.title = title;
        if (artist) song.artists = artist.split(",").map((n) => ({ name: n.trim(), id: null })).filter((x) => x.name);
        if (thumbnail) song.thumbnail = thumbnail;
        ctx.getState().library = snap;
        ctx.renderAllPlayerSurfaces();
        ctx.renderSidebar();
        close();
        ctx.showToast?.("Song metadata updated");
      } catch (err) { ctx.showError(err); }
    };
  }

  function openImporterModal(ctx) {
    const I = ctx.ICONS;
    const layer = window.MochyModal.open(`
      <div class="mochy-dialog wide">
        <div class="md-head">
          <div>
            <h3>Import Your Music</h3>
            <span class="md-sub">Match playlists from YouTube Music, Spotify, Apple Music, CSV or M3U into Mochy</span>
          </div>
          <button class="icon-btn" id="md-close">${I.close}</button>
        </div>
        <div class="md-body">
          <div class="imp-badges-row">
            <span class="imp-srv yt">YouTube Music</span>
            <span class="imp-srv sp">Spotify</span>
            <span class="imp-srv am">Apple Music</span>
            <span class="imp-srv csv">CSV / M3U</span>
          </div>

          <div class="ms-section-title">Import by Playlist or Track Link</div>
          <div class="ms-inline-search">
            <input class="ms-input" id="imp-url" placeholder="Paste YouTube Music, YouTube, Spotify, or Apple Music URL…" />
            <button type="button" class="ms-action-btn primary" id="imp-url-go">Import URL</button>
          </div>

          <div class="ms-section-title">Or Import File (CSV / M3U / M3U8 / TXT)</div>
          <button type="button" class="ms-action-btn" id="imp-file-btn" style="width:100%;display:inline-flex;align-items:center;justify-content:center;gap:8px;">${I.folder}<span>Pick CSV / M3U / Track List File…</span></button>

          <div class="ms-section-title">Or Paste Track List (One "Artist - Song" per line)</div>
          <input class="ms-input" id="imp-text-name" placeholder="New playlist name" value="Imported Mix" style="margin-bottom:8px;" />
          <textarea class="ms-textarea" id="imp-text" rows="4" placeholder="The Weeknd - Blinding Lights&#10;Daft Punk - Instant Crush&#10;Sia - Unstoppable"></textarea>
          <button type="button" class="ms-action-btn" id="imp-text-go" style="margin-top:8px;">Match & Create Playlist</button>

          <div id="imp-status" class="imp-status"></div>
        </div>
      </div>`);
    if (!layer) return;

    const close = () => window.MochyModal.close();
    layer.querySelector("#md-close").onclick = close;
    const statusEl = layer.querySelector("#imp-status");
    const urlInput = layer.querySelector("#imp-url");
    const urlBtn = layer.querySelector("#imp-url-go");
    const fileBtn = layer.querySelector("#imp-file-btn");
    const textBtn = layer.querySelector("#imp-text-go");

    const setBusy = (busy, msg) => {
      urlBtn.disabled = busy;
      fileBtn.disabled = busy;
      textBtn.disabled = busy;
      if (msg !== undefined) statusEl.textContent = msg;
    };

    const finishImport = async (res) => {
      if (!res?.matched?.length) {
        statusEl.innerHTML = `<span style="color:#f87171;">No playable tracks matched. Make sure the playlist is public.</span>`;
        return;
      }
      const [pl] = await ctx.invoke("lib_create_playlist", { name: res.playlistName || "Imported Playlist" });
      const snap = await ctx.invoke("lib_add_songs_to_playlist", { songs: res.matched, playlistId: pl.id });
      ctx.getState().library = snap;
      ctx.renderSidebar();
      ctx.renderLibraryTab?.();
      statusEl.innerHTML = `
        <div class="imp-done-row">
          <span style="color:#34d399;">Imported <b>${res.matched.length}/${res.totalRequested}</b> songs into "<b>${esc(pl.name)}</b>"</span>
          <button type="button" class="ms-action-btn primary" id="imp-open-pl">Open Playlist</button>
        </div>`;
      statusEl.querySelector("#imp-open-pl").onclick = () => {
        close();
        ctx.pushRoute({ type: "localPlaylist", id: pl.id });
      };
      ctx.showToast?.(`Imported ${res.matched.length} songs into ${pl.name}`);
    };

    const runUrlImport = async () => {
      const url = urlInput.value.trim();
      if (!url) {
        statusEl.innerHTML = `<span style="color:#fbbf24;">Paste a YouTube Music, Spotify, or Apple Music link first.</span>`;
        urlInput.focus();
        return;
      }
      setBusy(true, "Fetching playlist & matching tracks via InnerTube…");
      try {
        const res = await ctx.invoke("import_playlist_url", { url });
        await finishImport(res);
      } catch (err) {
        statusEl.innerHTML = `<span style="color:#f87171;">${esc(err)}</span>`;
      } finally {
        setBusy(false);
      }
    };

    urlBtn.onclick = runUrlImport;
    urlInput.onkeydown = (e) => { if (e.key === "Enter") runUrlImport(); };

    fileBtn.onclick = async () => {
      setBusy(true, "Reading file and matching tracks…");
      try {
        const res = await ctx.invoke("import_playlist_file");
        if (res) await finishImport(res);
        else statusEl.textContent = "";
      } catch (err) {
        statusEl.innerHTML = `<span style="color:#f87171;">${esc(err)}</span>`;
      } finally {
        setBusy(false);
      }
    };

    textBtn.onclick = async () => {
      const text = layer.querySelector("#imp-text").value.trim();
      const playlistName = layer.querySelector("#imp-text-name").value.trim();
      if (!text) return;
      setBusy(true, "Matching tracks via InnerTube…");
      try {
        const res = await ctx.invoke("import_playlist_text", { playlistName, text });
        await finishImport(res);
      } catch (err) {
        statusEl.innerHTML = `<span style="color:#f87171;">${esc(err)}</span>`;
      } finally {
        setBusy(false);
      }
    };
  }

  async function toggleDownloadSong(ctx, song) {
    if (!song || song.source === "local") return;
    if (downloadedIds.has(song.id)) {
      await ctx.invoke("download_remove", { songId: song.id });
      downloadedIds.delete(song.id);
      downloadedList = downloadedList.filter((d) => d.song.id !== song.id);
      ctx.showToast?.(`Removed offline copy of ${song.title}`);
      ctx.renderAllPlayerSurfaces();
      return;
    }
    ctx.showToast?.(`Downloading "${song.title}" for offline listening…`);
    try {
      const entry = await ctx.invoke("download_song", { song, quality: ctx.getSettings()?.audioQuality || "high" });
      downloadedIds.add(song.id);
      downloadedList = [entry, ...downloadedList.filter((d) => d.song.id !== song.id)];
      ctx.showToast?.(`Downloaded "${song.title}" (${formatBytes(entry.bytes)}) ✓`);
      ctx.renderAllPlayerSurfaces();
    } catch (err) {
      ctx.showError(`Download failed: ${err}`);
    }
  }

  async function renderDownloadsRoute(container, ctx) {
    downloadedList = await ctx.invoke("downloads_list").catch(() => []);
    downloadedIds = new Set(downloadedList.map((d) => d.song.id));
    const totalBytes = downloadedList.reduce((a, d) => a + (d.bytes || 0), 0);

    container.innerHTML = `
      <div class="dl-page">
        <div class="dl-head">
          <div>
            <h1>Offline Downloads</h1>
            <span>${downloadedList.length} songs · ${formatBytes(totalBytes)} stored on this PC</span>
          </div>
          <div style="display:flex;gap:10px;">
            ${downloadedList.length ? `<button class="mp-pill-btn primary" id="dl-play-all">▶ Play All Offline</button>` : ""}
          </div>
        </div>
        ${downloadedList.length
          ? `<div class="dl-list">
              ${downloadedList.map((d, idx) => `
                <div class="dl-row" data-dl-idx="${idx}">
                  <img src="${esc(d.artPath ? `http://127.0.0.1:${ctx.getState().proxyPort}/download-art/${encodeURIComponent(d.song.id)}` : ctx.proxyImg(d.song.thumbnail))}" alt="" />
                  <div class="dl-meta">
                    <strong>${esc(d.song.title)}</strong>
                    <span>${esc(ctx.artistNames(d.song))} · ${esc(d.formatLabel || d.codec)} · ${formatBytes(d.bytes)}</span>
                  </div>
                  <button class="ms-mini-btn danger" data-dl-rm="${esc(d.song.id)}">Remove</button>
                </div>`).join("")}
            </div>`
          : `<div class="ms-empty" style="padding:60px 20px;">No offline downloads yet. Click the ↓ icon in the player or right-click any song to download it for offline playback.</div>`}
      </div>`;

    container.querySelector("#dl-play-all")?.addEventListener("click", () => {
      const songs = downloadedList.map((d) => d.song);
      if (songs.length) ctx.playSong(songs[0], songs, 0);
    });
    container.querySelectorAll("[data-dl-idx]").forEach((row) => {
      row.onclick = (e) => {
        if (e.target.closest("[data-dl-rm]")) return;
        const songs = downloadedList.map((d) => d.song);
        const i = Number(row.dataset.dlIdx);
        ctx.playSong(songs[i], songs, i);
      };
    });
    container.querySelectorAll("[data-dl-rm]").forEach((btn) => {
      btn.onclick = async () => {
        await ctx.invoke("download_remove", { songId: btn.dataset.dlRm });
        renderDownloadsRoute(container, ctx);
      };
    });
  }

  const DISCORD_SVG = `<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/></svg>`;

  function openDiscordLinkPrompt(ctx) {
    let status = "ask";
    let dcUser = null;
    let errorNote = "";

    const render = () => {
      let body = "";
      let foot = "";
      if (status === "connected" && dcUser) {
        const av = dcUser.avatarDataUrl || dcUser.avatarUrl;
        body = `
          <div class="dc-link-hero">
            <div class="dc-link-av synced">${av ? `<img src="${esc(av)}" alt="" />` : DISCORD_SVG}</div>
            <h2>Linked with Discord</h2>
            <p>Your profile name and avatar have been synced from Discord, and Rich Presence is ready with <strong>Mochy Music &lt;3</strong>.</p>
            <div class="dc-link-card connected">
              <div class="dc-link-row">
                <div class="dc-mini-av">${av ? `<img src="${esc(av)}" alt="" />` : esc((dcUser.displayName || "D")[0].toUpperCase())}</div>
                <div style="text-align:left;flex:1;min-width:0;">
                  <strong>${esc(dcUser.displayName)}</strong>
                  <span>@${esc(dcUser.username)} · Mochy Music &lt;3</span>
                </div>
                <span class="ob-check-pill">${ctx.ICONS.check} Synced</span>
              </div>
            </div>
          </div>`;
        foot = `<button type="button" class="ms-action-btn primary" id="dc-done">Continue</button>`;
      } else if (status === "waiting") {
        body = `
          <div class="dc-link-hero">
            <div class="dc-link-av">${DISCORD_SVG}</div>
            <h2>Discord Isn't Open Yet</h2>
            <p>${esc(errorNote || "Discord Desktop isn't running right now. Mochy Music <3 is enabled and will automatically sync your Discord name and avatar as soon as Discord opens.")}</p>
            <div class="dc-link-card">
              <div class="dc-link-bullet"><span>Application</span><strong>Mochy Music &lt;3 (1562099676591947876)</strong></div>
              <div class="dc-link-bullet"><span>Profile Sync</span><strong>Automatic once Discord launches</strong></div>
            </div>
          </div>`;
        foot = `
          <button type="button" class="ms-action-btn" id="dc-retry">Retry Now</button>
          <button type="button" class="ms-action-btn primary" id="dc-done">Done</button>`;
      } else {
        const busy = status === "connecting";
        body = `
          <div class="dc-link-hero">
            <div class="dc-link-av">${DISCORD_SVG}</div>
            <h2>Link with Discord?</h2>
            <p>Connect with <strong>Mochy Music &lt;3</strong> to show your live listening status on Discord and automatically use your Discord avatar and display name.</p>
            <div class="dc-link-card">
              <div class="dc-link-bullet"><span>Rich Presence</span><strong>Mochy Music &lt;3 · Live track, progress badge &amp; links</strong></div>
              <div class="dc-link-bullet"><span>Profile Sync</span><strong>Automatically imports your Discord name &amp; avatar</strong></div>
              <div class="dc-link-bullet"><span>Prefer Custom?</span><strong>Choose No to keep setting your own name &amp; avatar</strong></div>
            </div>
          </div>`;
        foot = `
          <button type="button" class="ms-action-btn" id="dc-no" ${busy ? "disabled" : ""}>No, Set Manually</button>
          <button type="button" class="ms-action-btn primary" id="dc-yes" ${busy ? "disabled" : ""}>${busy ? "Connecting to Discord…" : "Yes, Link Discord"}</button>`;
      }

      const layer = window.MochyModal.open(`
        <div class="mochy-dialog ob-dialog">
          ${body}
          <div class="md-foot">${foot}</div>
        </div>`, { dismissible: false });
      if (!layer) return;

      const doLink = async () => {
        status = "connecting";
        render();
        const s = ctx.getSettings();
        s.prefs = s.prefs || {};
        s.prefs.discordPromptCompleted = true;
        s.prefs.integrations = s.prefs.integrations || {};
        s.prefs.integrations.discordClientId = "1562099676591947876";
        s.prefs.integrations.discordEnabled = true;
        s.prefs.integrations.discordLinked = true;
        try {
          dcUser = await linkDiscordAccount(ctx, { showToast: false });
          status = "connected";
          render();
        } catch (err) {
          await ctx.saveSettings(false);
          errorNote = "Discord Desktop isn't running right now. Mochy Music <3 is enabled and will automatically sync your name and avatar as soon as Discord opens.";
          status = "waiting";
          render();
        }
      };

      layer.querySelector("#dc-yes")?.addEventListener("click", doLink);
      layer.querySelector("#dc-retry")?.addEventListener("click", doLink);
      layer.querySelector("#dc-no")?.addEventListener("click", async () => {
        const s = ctx.getSettings();
        s.prefs = s.prefs || {};
        s.prefs.discordPromptCompleted = true;
        s.prefs.integrations = s.prefs.integrations || {};
        s.prefs.integrations.discordLinked = false;
        await ctx.saveSettings(false);
        window.MochyModal.close();
      });
      layer.querySelector("#dc-done")?.addEventListener("click", () => {
        window.MochyModal.close();
      });
    };

    render();
  }

  function openOnboardingModal(ctx) {
    let step = 0;
    const st = ctx.getState();
    const activeProf = getActiveProfile();
    let pickedName = activeProf?.name || st.ytAuth?.name || st.userName || "Listener";
    let pickedAvatar = activeProf?.avatar || null;
    let pickedStyle = window.MochyPlayerStyles?.getStyleConfig(ctx).style || "flagship";
    let showCookieBox = false;
    let discordLinked = !!ctx.getSettings()?.prefs?.integrations?.discordLinked;
    let discordOn = ctx.getSettings()?.prefs?.integrations?.discordEnabled !== false;
    let discordProfile = ctx.getSettings()?.prefs?.integrations?.discordProfile || null;
    let discordBusy = false;
    let discordNotice = "";

    const unlistenPromise = window.__TAURI__?.event?.listen?.("yt-auth://changed", (ev) => {
      const a = ev?.payload;
      if (a?.signedIn) {
        if (!discordLinked && a.name) pickedName = a.name;
        if (window.MochyModal.isOpen()) render();
      }
    });

    const cleanupListener = () => {
      if (unlistenPromise && typeof unlistenPromise.then === "function") {
        unlistenPromise.then((fn) => { try { fn?.(); } catch (_) {} });
      }
    };

    const render = () => {
      const auth = ctx.getYtAuth?.() || { signedIn: false };
      let body = "";
      if (step === 0) {
        body = `
          <div class="ob-welcome">
            <img class="ob-mascot" src="mochy-mascot.webp" alt="Mochy" />
            <h1>Welcome to Mochy 1.0.0</h1>
            <p>Sign in with your YouTube Music account to personalize your Home feed and sync playlists — or jump straight in as a guest.</p>

            <div class="ob-auth-card">
              ${auth.signedIn ? `
                <div class="ob-auth-signed">
                  <div class="ob-auth-av">${auth.avatar ? `<img src="${esc(auth.avatar)}" alt="" />` : ctx.ICONS.user}</div>
                  <div style="text-align:left;flex:1;">
                    <strong>${esc(auth.name || "Signed in")}</strong>
                    <span>${esc(auth.channelHandle || auth.email || "Connected to YouTube Music")}</span>
                  </div>
                  <span class="ob-check-pill">${ctx.ICONS.check} Connected</span>
                </div>
              ` : `
                <button type="button" class="ms-action-btn primary ob-yt-btn" id="ob-yt-login">
                  ${ctx.ICONS.play}<span>Sign in with YouTube Music</span>
                </button>
                <button type="button" class="ob-link-btn" id="ob-toggle-cookie">${showCookieBox ? "Hide cookie login" : "Or sign in using YouTube Music cookie"}</button>
                ${showCookieBox ? `
                  <div class="ob-cookie-box">
                    <textarea class="ms-textarea" id="ob-cookie-input" rows="2" placeholder="Paste music.youtube.com Cookie header (containing SAPISID)…"></textarea>
                    <button type="button" class="ms-action-btn" id="ob-cookie-save">Connect Cookie</button>
                  </div>
                ` : ""}
              `}
            </div>
          </div>`;
      } else if (step === 1) {
        const dcAv = discordProfile?.avatarDataUrl || discordProfile?.avatarUrl;
        body = `
          <div class="ob-step dc-link-hero">
            <div class="dc-link-av ${dcAv ? "synced" : ""}">${dcAv ? `<img src="${esc(dcAv)}" alt="" />` : DISCORD_SVG}</div>
            <h2>Link with Discord?</h2>
            <p>Connect with <strong>Mochy Music &lt;3</strong> to share your listening status on Discord and automatically use your Discord avatar and display name.</p>
            ${discordLinked && discordProfile ? `
              <div class="dc-link-card connected">
                <div class="dc-link-row">
                  <div class="dc-mini-av">${dcAv ? `<img src="${esc(dcAv)}" alt="" />` : esc((discordProfile.displayName || "D")[0].toUpperCase())}</div>
                  <div style="text-align:left;flex:1;min-width:0;">
                    <strong>${esc(discordProfile.displayName)}</strong>
                    <span>@${esc(discordProfile.username)} · Synced via Mochy Music &lt;3</span>
                  </div>
                  <span class="ob-check-pill">${ctx.ICONS.check} Linked</span>
                </div>
              </div>
            ` : `
              <div class="ob-auth-card" style="margin-top:14px;">
                <button type="button" class="ms-action-btn primary ob-yt-btn" id="ob-dc-yes" ${discordBusy ? "disabled" : ""}>
                  <span>${discordBusy ? "Connecting to Discord…" : "Yes, Link with Discord"}</span>
                </button>
                <button type="button" class="ob-link-btn" id="ob-dc-no" ${discordBusy ? "disabled" : ""}>No, I'll set my name &amp; avatar manually</button>
                ${discordNotice ? `<div style="font-size:12px;opacity:0.72;line-height:1.45;">${esc(discordNotice)}</div>` : ""}
              </div>
            `}
          </div>`;
      } else if (step === 2) {
        body = `
          <div class="ob-step">
            <h2>Your Mochy Profile Card</h2>
            <p>${discordLinked ? "Synced automatically from your Discord profile — you can customize it anytime." : "Set your display name for greetings and your personal Listener ID Card."}</p>
            <input class="ms-input ob-big-input" id="ob-name" value="${esc(pickedName)}" placeholder="Your name" maxlength="32" />
            <div class="ob-id-preview">
              <div class="ob-id-av" id="ob-pv-av">${pickedAvatar ? `<img src="${esc(pickedAvatar)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />` : esc((pickedName || "M")[0].toUpperCase())}</div>
              <div style="text-align:left;">
                <div style="font-size:10px;letter-spacing:0.08em;opacity:0.5;">LISTENER ID CARD</div>
                <strong id="ob-pv-name" style="font-size:17px;">${esc(pickedName || "Listener")}</strong>
              </div>
            </div>
          </div>`;
      } else {
        body = `
          <div class="ob-step">
            <h2>Pick your Player Style</h2>
            <p>Switch anytime between all 4 animated styles directly inside the player.</p>
            <div class="ob-style-grid">
              ${(window.MochyPlayerStyles?.STYLES || []).map((s) => `
                <button type="button" class="ob-style-btn ${pickedStyle === s.id ? "active" : ""}" data-ob-st="${s.id}">
                  <strong>${esc(s.name)}</strong>
                  <span>${esc(s.tag)}</span>
                </button>`).join("")}
            </div>
            <div class="ob-rpc-row">
              <div style="text-align:left;">
                <strong>Discord Rich Presence (Mochy Music &lt;3)</strong>
                <span>Show what you're listening to on Discord</span>
              </div>
              <button type="button" class="toggle-switch ${discordOn ? "on" : ""}" id="ob-rpc-toggle"></button>
            </div>
          </div>`;
      }

      const layer = window.MochyModal.open(`
        <div class="mochy-dialog ob-dialog">
          <div class="ob-dots">${[0, 1, 2, 3].map((i) => `<i class="${i === step ? "on" : ""}"></i>`).join("")}</div>
          ${body}
          <div class="md-foot">
            <button type="button" class="ms-action-btn" id="ob-skip">${step === 0 ? "Continue as Guest" : "Back"}</button>
            <button type="button" class="ms-action-btn primary" id="ob-next">${step === 3 ? "Start Listening" : "Continue"}</button>
          </div>
        </div>`, { dismissible: false, onClose: cleanupListener });
      if (!layer) return;

      layer.querySelector("#ob-yt-login")?.addEventListener("click", () => {
        ctx.invoke("yt_auth_open_login").catch((err) => ctx.showError(String(err)));
      });
      layer.querySelector("#ob-toggle-cookie")?.addEventListener("click", () => {
        showCookieBox = !showCookieBox;
        render();
      });
      layer.querySelector("#ob-cookie-save")?.addEventListener("click", async () => {
        const cookie = layer.querySelector("#ob-cookie-input")?.value.trim();
        if (!cookie) return;
        try {
          const status = await ctx.invoke("yt_auth_save_cookie", { cookie });
          ctx.setYtAuth?.(status);
          if (!discordLinked && status?.name) pickedName = status.name;
          render();
        } catch (err) { ctx.showError(String(err)); }
      });

      layer.querySelector("#ob-dc-yes")?.addEventListener("click", async () => {
        discordBusy = true;
        discordNotice = "";
        render();
        try {
          const dcUser = await linkDiscordAccount(ctx, { showToast: false });
          discordLinked = true;
          discordOn = true;
          discordProfile = dcUser;
          pickedName = dcUser.displayName || dcUser.username || pickedName;
          pickedAvatar = dcUser.avatarDataUrl || dcUser.avatarUrl || pickedAvatar;
        } catch (_) {
          discordLinked = true;
          discordOn = true;
          discordNotice = "Discord Desktop isn't open right now — Mochy Music <3 is enabled and will sync your avatar & name as soon as Discord launches.";
        } finally {
          discordBusy = false;
          render();
        }
      });
      layer.querySelector("#ob-dc-no")?.addEventListener("click", () => {
        discordLinked = false;
        step = 2;
        render();
      });

      const nameInp = layer.querySelector("#ob-name");
      if (nameInp) {
        nameInp.oninput = () => {
          pickedName = nameInp.value;
          const pvName = layer.querySelector("#ob-pv-name");
          const pvAv = layer.querySelector("#ob-pv-av");
          if (pvName) pvName.textContent = pickedName.trim() || "Listener";
          if (pvAv && !pickedAvatar) pvAv.textContent = (pickedName.trim() || "M")[0].toUpperCase();
        };
      }

      layer.querySelectorAll("[data-ob-st]").forEach((b) => {
        b.onclick = () => { pickedStyle = b.dataset.obSt; render(); };
      });
      layer.querySelector("#ob-rpc-toggle")?.addEventListener("click", () => {
        discordOn = !discordOn;
        render();
      });
      layer.querySelector("#ob-skip").onclick = () => {
        if (step === 0) { step = 1; render(); }
        else { step--; render(); }
      };
      layer.querySelector("#ob-next").onclick = () => {
        if (step === 2) pickedName = layer.querySelector("#ob-name")?.value.trim() || pickedName || "Listener";
        if (step < 3) { step++; render(); }
        else finish();
      };
    };

    const finish = async () => {
      cleanupListener();
      const s = ctx.getSettings();
      s.profileName = pickedName || "Listener";
      s.prefs = s.prefs || {};
      s.prefs.onboardingCompleted = true;
      s.prefs.discordPromptCompleted = true;
      s.prefs.integrations = s.prefs.integrations || {};
      s.prefs.integrations.discordEnabled = discordOn;
      s.prefs.integrations.discordLinked = discordLinked;
      s.prefs.integrations.discordClientId = s.prefs.integrations.discordClientId || "1562099676591947876";
      window.MochyPlayerStyles?.setStyleConfig(ctx, { style: pickedStyle });
      await ctx.saveSettings(false);
      const active = getActiveProfile();
      if (active) {
        profilesCache = await ctx.invoke("profile_update", {
          id: active.id,
          name: s.profileName,
          avatar: pickedAvatar || null,
          bio: null,
          accentColor: null,
          pin: null
        }).catch(() => profilesCache);
      }
      window.MochyModal.close();
      ctx.renderSidebar?.();
      ctx.renderHomeTab?.();
    };
    render();
  }

  function openAboutAppModal(ctx) {
    const layer = window.MochyModal.open(`
      <div class="mochy-dialog wide">
        <div class="md-head">
          <h3>About Mochy Music Desktop</h3>
          <button class="icon-btn" id="md-close">${ctx.ICONS.close}</button>
        </div>
        <div class="md-body">
          <div class="about-app-hero">
            <img src="mochy-mascot.webp" alt="Mochy" />
            <div>
              <h2>Mochy Music 1.0.0 for Windows</h2>
              <p>Free, open-source (GPL-3.0) desktop port built in Rust (Tauri v2 + WebGL2 + Web Audio DSP). No ads, no paywalls, no telemetry.</p>
            </div>
          </div>

          <div class="ms-section-title">Upstream & Credits</div>
          <div class="ms-card-group about-credits-list">
            <div><b>Mochy Music (Original Mobile App)</b> — Created by realidkroo (github.com/realidkroo/Mochy-Music). All design language, player styles, Audio Lab, MixIt & modules system originate here.</div>
            <div><b>Mochy Desktop Base</b> — Built upon ryukeicii/Mochy-Desktop (Rust Tauri v2, InnerTube proxy & WebGL2 karaoke).</div>
            <div><b>ViviMusic & Metrolist</b> — Base upstream open-source projects by vivizzz007Z & Mostafa Alagamy.</div>
            <div><b>Audio DSP & Equalizer</b> — JamesDSP / JDSP4Linux (Liveprog EEL2), AutoEq by Jaakko Pasanen, MIT KEMAR spatial references.</div>
            <div><b>Lyrics & Metadata Providers</b> — Better Lyrics (Boidushya), YouLyPlus / LyricsPlus (Ibra Al Tabian), PaxSenix, SimpMusic (maxrave-dev), LRCLIB (tranxuanthang), InnerTubeX, Wikipedia.</div>
            <div><b>License</b> — GNU General Public License v3.0 (GPL-3.0). Always free and open source.</div>
          </div>
        </div>
        <div class="md-foot">
          <button class="ms-action-btn primary" id="aa-close">Close</button>
        </div>
      </div>`);
    if (!layer) return;
    layer.querySelector("#md-close").onclick = () => window.MochyModal.close();
    layer.querySelector("#aa-close").onclick = () => window.MochyModal.close();
  }

  window.MochyFeatures = {
    syncInitialData,
    applyActiveModules,
    getActiveModules: () => activeModules,
    getProfiles: () => profilesCache,
    getActiveProfile,
    linkDiscordAccount,
    openDiscordLinkPrompt,
    isDownloaded: (id) => !!id && downloadedIds.has(id),
    getDownloads: () => downloadedList,
    isOfflineMode: () => offlineMode,
    setOfflineMode: (v) => { offlineMode = !!v; },
    renderProfileRoute,
    renderStatsRoute,
    renderDownloadsRoute,
    openMixItModal,
    openLyricsShareModal,
    openSleepTimerModal,
    getSleepLabel,
    checkSleepEndOfTrack,
    openAboutSongModal,
    openSongEditorModal,
    openImporterModal,
    toggleDownloadSong,
    openOnboardingModal,
    openAboutAppModal
  };
})();
