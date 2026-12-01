(() => {
  "use strict";

  const HEART_SVG = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;

  const TRANSITION_PRESETS = {
    ios: { id: "ios", name: "Mochy Fluid (iOS)", bezier: "cubic-bezier(0.32, 0.72, 0, 1)", ms: 420 },
    elastic: { id: "elastic", name: "Spring Bounce", bezier: "cubic-bezier(0.34, 1.42, 0.64, 1)", ms: 480 },
    snappy: { id: "snappy", name: "Snappy", bezier: "cubic-bezier(0.2, 0.9, 0.25, 1)", ms: 260 },
    silk: { id: "silk", name: "Silk Smooth", bezier: "cubic-bezier(0.22, 1, 0.36, 1)", ms: 560 },
    instant: { id: "instant", name: "Minimal", bezier: "cubic-bezier(0.4, 0, 0.2, 1)", ms: 140 }
  };

  let animSpeed = 1.0;
  let activeTransition = TRANSITION_PRESETS.ios;

  function applyTransitionPrefs(custom) {
    const c = custom || {};
    animSpeed = Math.max(0.4, Math.min(2.2, Number(c.animationSpeed || 1.0)));
    const preset = TRANSITION_PRESETS[c.transitionPreset] || TRANSITION_PRESETS.ios;
    const bezier = c.transitionPreset === "custom" && c.customBezier ? c.customBezier : preset.bezier;
    activeTransition = { ...preset, bezier };
    const root = document.documentElement;
    root.style.setProperty("--ease-ios", bezier);
    root.style.setProperty("--anim-speed", String(animSpeed));
    root.style.setProperty("--dur-fast", `${Math.round(180 / animSpeed)}ms`);
    root.style.setProperty("--dur-med", `${Math.round(340 / animSpeed)}ms`);
    root.style.setProperty("--dur-slow", `${Math.round(520 / animSpeed)}ms`);

    const fontFamily = c.fontFamily || "Inter";
    const fontWeight = c.fontWeight || 600;
    const letterSpacing = c.letterSpacing ?? -0.01;
    root.style.setProperty("--mochy-font", fontFamily === "Inter"
      ? `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
      : `"${fontFamily}", "Inter", -apple-system, "Segoe UI", sans-serif`);
    root.style.setProperty("--mochy-weight", String(fontWeight));
    root.style.setProperty("--mochy-tracking", `${letterSpacing}em`);
  }

  function isReduced() {
    return !!document.querySelector(".app-root.no-anim");
  }

  function ensureBurstLayer() {
    let layer = document.getElementById("like-burst-layer");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "like-burst-layer";
      layer.className = "like-burst-layer";
      document.body.appendChild(layer);
    }
    return layer;
  }

  function triggerLikeBurst(originX, originY, targetEl) {
    if (isReduced()) return;
    const layer = ensureBurstLayer();
    const cx = window.innerWidth * 0.5;
    const cy = window.innerHeight * 0.46;
    const targetRect = targetEl?.getBoundingClientRect?.();
    const homeX = targetRect ? targetRect.left + targetRect.width / 2 : originX;
    const homeY = targetRect ? targetRect.top + targetRect.height / 2 : originY;

    const mainHeart = document.createElement("div");
    mainHeart.className = "like-burst-heart";
    mainHeart.innerHTML = HEART_SVG;
    layer.appendChild(mainHeart);

    const side = Math.random() > 0.5 ? 1 : -1;
    const tTravel = Math.round(420 / animSpeed);
    const tFloat = Math.round(520 / animSpeed);
    const tHome = Math.round(480 / animSpeed);

    const midX = (originX + cx) * 0.5 + side * 70;
    const midY = Math.min(originY, cy) - 65;

    const a1 = mainHeart.animate(
      [
        { transform: `translate(${originX}px, ${originY}px) translate(-50%,-50%) scale(0.24) rotate(${-side * 12}deg)`, color: "#ffffff", opacity: 0.9 },
        { transform: `translate(${midX}px, ${midY}px) translate(-50%,-50%) scale(0.75) rotate(${side * 8}deg)`, color: "#ff5c7c", opacity: 1, offset: 0.5 },
        { transform: `translate(${cx}px, ${cy}px) translate(-50%,-50%) scale(1.18) rotate(0deg)`, color: "#ff2d55", opacity: 1, offset: 0.85 },
        { transform: `translate(${cx}px, ${cy}px) translate(-50%,-50%) scale(1.0) rotate(0deg)`, color: "#ff2d55", opacity: 1 }
      ],
      { duration: tTravel, easing: "cubic-bezier(0.3, 1.22, 0.5, 1)", fill: "forwards" }
    );

    a1.onfinish = () => {
      const palette = ["#ff2d55", "#ff8fab", "#ffffff"];
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI * 2) / 8 + (Math.random() - 0.5) * 0.45;
        const reach = 64 + Math.random() * 52;
        const dx = Math.cos(angle) * reach;
        const dy = Math.sin(angle) * reach;
        const spin = (Math.random() - 0.5) * 75;
        const sc = 0.65 + Math.random() * 0.5;
        const p = document.createElement("div");
        p.className = "like-burst-particle";
        p.style.color = palette[i % palette.length];
        p.innerHTML = HEART_SVG;
        layer.appendChild(p);
        const pa = p.animate(
          [
            { transform: `translate(${cx}px, ${cy}px) translate(-50%,-50%) scale(0.2) rotate(0deg)`, opacity: 1 },
            { transform: `translate(${cx + dx * 0.72}px, ${cy + dy * 0.72}px) translate(-50%,-50%) scale(${sc}) rotate(${spin * 0.7}deg)`, opacity: 0.95, offset: 0.55 },
            { transform: `translate(${cx + dx}px, ${cy + dy}px) translate(-50%,-50%) scale(0.05) rotate(${spin}deg)`, opacity: 0 }
          ],
          { duration: Math.round(620 / animSpeed), easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "forwards" }
        );
        pa.onfinish = () => p.remove();
      }

      const a2 = mainHeart.animate(
        [
          { transform: `translate(${cx}px, ${cy}px) translate(-50%,-50%) scale(1.0)`, color: "#ff2d55", opacity: 1 },
          { transform: `translate(${cx}px, ${cy - 14}px) translate(-50%,-50%) scale(1.08)`, color: "#ff8fab", opacity: 1, offset: 0.5 },
          { transform: `translate(${cx}px, ${cy - 8}px) translate(-50%,-50%) scale(0.95)`, color: "#ffffff", opacity: 1 }
        ],
        { duration: tFloat, easing: "ease-in-out", fill: "forwards" }
      );

      a2.onfinish = () => {
        const a3 = mainHeart.animate(
          [
            { transform: `translate(${cx}px, ${cy - 8}px) translate(-50%,-50%) scale(0.95)`, opacity: 1 },
            { transform: `translate(${homeX}px, ${homeY}px) translate(-50%,-50%) scale(0.2)`, opacity: 0.85 }
          ],
          { duration: tHome, easing: "cubic-bezier(0.5, -0.18, 0.7, 1)", fill: "forwards" }
        );
        a3.onfinish = () => {
          mainHeart.remove();
          if (targetEl && targetEl.isConnected) {
            targetEl.animate(
              [
                { transform: "scale(1)" },
                { transform: "scale(1.42)", offset: 0.35 },
                { transform: "scale(0.88)", offset: 0.7 },
                { transform: "scale(1)" }
              ],
              { duration: Math.round(380 / animSpeed), easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
            );
          }
        };
      };
    };
  }

  function bindCoverTilt(el) {
    if (!el || el.dataset.tiltBound) return;
    el.dataset.tiltBound = "1";
    el.addEventListener("pointermove", (e) => {
      if (isReduced()) return;
      const r = el.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      const ny = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      el.style.setProperty("--tilt-rx", `${(-ny * 11).toFixed(2)}deg`);
      el.style.setProperty("--tilt-ry", `${(nx * 11).toFixed(2)}deg`);
      el.style.setProperty("--glare-x", `${((nx + 0.5) * 100).toFixed(1)}%`);
      el.style.setProperty("--glare-y", `${((ny + 0.5) * 100).toFixed(1)}%`);
    });
    el.addEventListener("pointerleave", () => {
      el.style.setProperty("--tilt-rx", "0deg");
      el.style.setProperty("--tilt-ry", "0deg");
    });
  }

  function drawVisualizer(canvas, mode, metrics, palette) {
    if (!canvas || !canvas.isConnected) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(rect.width * dpr);
    const H = Math.round(rect.height * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);

    const fft = metrics?.fft || new Uint8Array(64);
    const energy = metrics?.energy || 0;
    const p0 = palette?.[1] || [0.55, 0.65, 1.0];
    const rgbA = `rgb(${Math.min(255, Math.round(p0[0] * 255 + 75))}, ${Math.min(255, Math.round(p0[1] * 255 + 75))}, ${Math.min(255, Math.round(p0[2] * 255 + 75))})`;

    if (mode === "bars") {
      const bars = 48;
      const gap = 4 * dpr;
      const bw = Math.max(2 * dpr, (W - gap * (bars - 1)) / bars);
      const grad = ctx.createLinearGradient(0, H, 0, 0);
      grad.addColorStop(0, "rgba(255,255,255,0.22)");
      grad.addColorStop(0.5, rgbA);
      grad.addColorStop(1, "#ffffff");
      ctx.fillStyle = grad;
      for (let i = 0; i < bars; i++) {
        const idx = Math.floor((i / bars) * 64);
        const val = (fft[idx] || 0) / 255;
        const bh = Math.max(4 * dpr, val * H * 0.92);
        const x = i * (bw + gap);
        const y = H - bh;
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, bw * 0.5);
        ctx.fill();
      }
    } else if (mode === "radial") {
      const cx = W * 0.5;
      const cy = H * 0.5;
      const baseR = Math.min(W, H) * 0.34;
      const bars = 72;
      ctx.lineCap = "round";
      for (let i = 0; i < bars; i++) {
        const ang = (i / bars) * Math.PI * 2 - Math.PI / 2;
        const idx = Math.floor(((i % 36) / 36) * 56);
        const v = (fft[idx] || 0) / 255;
        const len = (6 + v * Math.min(W, H) * 0.14) * (1 + energy * 0.25);
        const x1 = cx + Math.cos(ang) * baseR;
        const y1 = cy + Math.sin(ang) * baseR;
        const x2 = cx + Math.cos(ang) * (baseR + len);
        const y2 = cy + Math.sin(ang) * (baseR + len);
        ctx.strokeStyle = i % 2 === 0 ? "rgba(255,255,255,0.82)" : rgbA;
        ctx.lineWidth = 3 * dpr;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || isReduced()) return;
    const btn = e.target?.closest?.(
      ".sp-bubble, .alab-hub-card, .ms-action-btn, .ms-mini-btn, .ms-chip, .mp-pill-btn, .studio-pill-btn, .fp-style-chip, .fp-mini-pill, .ob-style-btn"
    );
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    btn.classList.add("mochy-ripple-host");
    const size = Math.max(rect.width, rect.height) * 0.72;
    const dot = document.createElement("span");
    dot.className = "mochy-ripple";
    dot.style.width = `${size}px`;
    dot.style.height = `${size}px`;
    dot.style.left = `${e.clientX - rect.left - size / 2}px`;
    dot.style.top = `${e.clientY - rect.top - size / 2}px`;
    btn.appendChild(dot);
    setTimeout(() => dot.remove(), 480);
  }, { passive: true });

  const smoothScrollStates = new WeakMap();
  const SMOOTH_SCROLL_SKIP = "#studio-carousel, .synced-lyrics-scroll, .ms-cselect-menu, textarea";

  function findVerticalScroller(startEl, deltaY) {
    let el = startEl;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.nodeType === 1) {
        const max = el.scrollHeight - el.clientHeight;
        if (max > 2) {
          const oy = getComputedStyle(el).overflowY;
          if (oy === "auto" || oy === "scroll" || oy === "overlay") {
            const st = smoothScrollStates.get(el);
            const cur = st && st.raf ? st.target : el.scrollTop;
            const canScroll = (deltaY > 0 && cur < max - 0.5) || (deltaY < 0 && cur > 0.5);
            if (canScroll) return el;
          }
        }
      }
      el = el.parentElement;
    }
    return null;
  }

  function stepSmoothScroll(el, now) {
    const st = smoothScrollStates.get(el);
    if (!st) return;
    if (st.lastWritten !== null && Math.abs(el.scrollTop - st.lastWritten) > 2.5) {
      st.raf = 0;
      st.lastWritten = null;
      return;
    }
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    st.target = Math.max(0, Math.min(max, st.target));
    const dt = Math.min(48, Math.max(4, now - st.lastTime));
    st.lastTime = now;
    const alpha = 1 - Math.exp(-dt / 82);
    const diff = st.target - st.current;
    if (Math.abs(diff) < 0.45) {
      st.current = st.target;
      el.scrollTop = st.target;
      st.lastWritten = null;
      st.raf = 0;
      return;
    }
    st.current += diff * alpha;
    el.scrollTop = st.current;
    st.lastWritten = el.scrollTop;
    st.raf = requestAnimationFrame((t) => stepSmoothScroll(el, t));
  }

  window.addEventListener("wheel", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || isReduced()) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.deltaY === 0) return;
    if (e.target?.closest?.(SMOOTH_SCROLL_SKIP)) return;

    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 36;
    else if (e.deltaMode === 2) dy *= window.innerHeight * 0.85;

    if (e.deltaMode === 0 && Math.abs(dy) < 16 && !Number.isInteger(dy)) return;

    const scroller = findVerticalScroller(e.target, dy);
    if (!scroller) return;

    e.preventDefault();
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    let st = smoothScrollStates.get(scroller);
    if (!st) {
      st = { current: scroller.scrollTop, target: scroller.scrollTop, lastTime: performance.now(), lastWritten: null, raf: 0 };
      smoothScrollStates.set(scroller, st);
    }
    if (!st.raf) {
      st.current = scroller.scrollTop;
      st.target = scroller.scrollTop;
      st.lastTime = performance.now();
    }
    const impulse = Math.max(-460, Math.min(460, dy * 1.12));
    st.target = Math.max(0, Math.min(max, st.target + impulse));
    if (!st.raf) {
      st.raf = requestAnimationFrame((t) => stepSmoothScroll(scroller, t));
    }
  }, { passive: false });

  window.addEventListener("pointerdown", (e) => {
    const scroller = e.target?.closest?.(".tab-page, .route-container, .ms-right-pane, .sp-list, .right-pane-body");
    const st = scroller && smoothScrollStates.get(scroller);
    if (st && st.raf) {
      cancelAnimationFrame(st.raf);
      st.raf = 0;
      st.lastWritten = null;
    }
  }, { passive: true });

  window.MochyAnim = {
    TRANSITION_PRESETS,
    applyTransitionPrefs,
    triggerLikeBurst,
    bindCoverTilt,
    drawVisualizer,
    getSpeed: () => animSpeed,
    getTransition: () => activeTransition
  };
})();
