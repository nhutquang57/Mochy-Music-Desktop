(function () {
  "use strict";

  const ACTIVE_SCALE = 1.06;
  const UPCOMING_SCALE = 0.98;
  const PAST_SCALE = 0.93;
  const DEFAULT_SCALE = 0.95;

  const UPCOMING_ALPHA = 0.50;
  const PAST_ALPHA = 0.24;
  const RESTING_ALPHA = 0.38;
  const UNSUNG_ALPHA = 0.58;

  const LOOK_SECS = 0.60;
  const BLUR_SECS = 0.35;
  const RECENTER_SECS = 0.95;
  const HANDS_OFF = 3.5;
  const STAGGER_PER_ROW = 0.055;
  const STAGGER_ROWS = 9;
  const BLUR_STEP = 2.2;
  const FOLLOW_AT = 0.26;

  const DROP_EM = 0.094;
  const RISE_DONE_AT = 0.85;
  const LETTER_SHARE = 0.55;
  const LETTER_LEAD = 0.50;
  const LETTER_SPAN = 2.50;
  const SOFT = 0.60;
  const RISE_FOLLOW_SEC = 0.08;
  const SWELL_FOLLOW_SEC = 0.20;
  const SPACE_TIME_WEIGHT = 0.40;
  const NO_GAP_SEC = 0.03;

  const SYLLABLE_GLYPH_WEIGHT = 3;
  const FAST_SEC_PER_CHAR = 0.10;
  const SLOW_SEC_PER_CHAR = 0.34;
  const GLOW_ATTACK = 0.35;
  const GLOW_RELEASE = 0.30;
  const SWELL_ATTACK = 0.20;
  const SWELL_RELEASE = 0.12;
  const SWELL_LEAD = 0.35;
  const SWELL_SPAN = 1.40;
  const HELD_ZOOM = 0.075;
  const HELD_LIFT_EM = 0.08;
  const BLOOM_STRENGTH = 1.6;
  const BLOOM_RADIUS_PX = 2.6;
  const BLOOM_LAG_CHARS = 1.6;
  const BLOOM_SPAN_CHARS = 3.5;
  const REST_GLOW = 0.45;

  const BACKING_LEAD_IN = 0.35;
  const BACKING_TAIL = 0.60;

  const WHOLE_LINE_STIFFNESS = 50.0;
  const WHOLE_LINE_DAMPING = 1.0;

  const INTERLUDE_SECS = 4.0;
  const INTERLUDE_OPEN_STIFFNESS = 200.0;
  const DOT_STAGGER_SECS = 0.07;
  const DOT_POP_STIFFNESS = 260.0;
  const DOT_POP_DAMPING = 0.55;
  const DOT_FADE_FRAC = 0.55;
  const DOT_BOB_PERIOD = 2.6;
  const DOT_BOB_PHASE = 0.9;
  const DOT_FLARE_DECAY = 0.9;
  const DOT_FINALE_FRAC = 0.88;
  const TAU = Math.PI * 2;

  const scrollStates = new WeakMap();

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(t) {
    const u = clamp(t, 0, 1);
    return u * u * (3 - 2 * u);
  }

  function cubicBezier(x1, y1, x2, y2, x) {
    const cx = clamp(x, 0, 1);
    if (cx <= 0) return 0;
    if (cx >= 1) return 1;
    let t = cx;
    for (let i = 0; i < 8; i++) {
      const u = 1 - t;
      const bx = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t;
      const err = bx - cx;
      if (Math.abs(err) < 1e-5) break;
      const d = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
      if (Math.abs(d) < 1e-6) break;
      t = clamp(t - err / d, 0, 1);
    }
    const u = 1 - t;
    return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
  }

  function curveFastOutSlowIn(t) {
    return cubicBezier(0.4, 0.0, 0.2, 1.0, t);
  }

  function curveRecenter(t) {
    return cubicBezier(0.42, 0.0, 0.16, 1.0, t);
  }

  function dampedStep(x, v, target, tau, dt) {
    if (tau <= 0 || dt <= 0) return [target, 0];
    const omega = 1 / tau;
    const e = Math.exp(-omega * dt);
    const diff = x - target;
    const tmp = (v + omega * diff) * dt;
    return [target + (diff + tmp) * e, (v - omega * tmp) * e];
  }

  function makeSpring(x) {
    return { x, v: 0 };
  }

  function stepSpring(sp, target, stiffness, ratio, dt) {
    const damping = 2 * ratio * Math.sqrt(stiffness);
    let left = Math.min(dt, 0.05);
    while (left > 0) {
      const h = Math.min(left, 1 / 240);
      sp.v += (-stiffness * (sp.x - target) - damping * sp.v) * h;
      sp.x += sp.v * h;
      left -= h;
    }
    if (Math.abs(sp.x - target) < 0.0008 && Math.abs(sp.v) < 0.01) {
      sp.x = target;
      sp.v = 0;
    }
  }

  function tweenValue(tw, target, duration, curveFn, now) {
    if (!tw) {
      return { from: target, to: target, start: now, duration, val: target };
    }
    const cur = tw.duration <= 0
      ? tw.to
      : tw.from + (tw.to - tw.from) * curveFn((now - tw.start) / tw.duration);
    if (Math.abs(tw.to - target) > 1e-4) {
      tw.from = cur;
      tw.to = target;
      tw.start = now;
      tw.duration = duration;
    }
    tw.val = tw.duration <= 0
      ? tw.to
      : tw.from + (tw.to - tw.from) * curveFn((now - tw.start) / tw.duration);
    return tw;
  }

  function isSyllableGlyph(code) {
    return (
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0xac00 && code <= 0xd7af)
    );
  }

  function weightedCharLen(str) {
    let w = 0;
    for (const ch of str) {
      w += isSyllableGlyph(ch.codePointAt(0)) ? SYLLABLE_GLYPH_WEIGHT : 1;
    }
    return w;
  }

  function heldWeight(start, end, weightedLen) {
    const span = Math.max(0, end - start);
    const len = Math.max(1, weightedLen);
    const spc = span / len;
    return smoothstep((spc - FAST_SEC_PER_CHAR) / (SLOW_SEC_PER_CHAR - FAST_SEC_PER_CHAR));
  }

  function noteEnvelope(start, end, now, attack, release) {
    if (end <= start || now < start || now > end) return 0;
    const p = (now - start) / (end - start);
    const a = attack > 0 ? p / attack : 1;
    const r = release > 0 ? (1 - p) / release : 1;
    return smoothstep(clamp(Math.min(a, r), 0, 1));
  }

  function isOpenBracket(ch) {
    return ch === "(" || ch === "[" || ch === "\uff08";
  }

  function isCloseBracket(ch) {
    return ch === ")" || ch === "]" || ch === "\uff09";
  }

  function splitLine(line, nextTime) {
    const lineEnd = line.end ?? nextTime ?? (line.time + 4);
    if (line.backing && line.backing.text && line.backing.text.trim()) {
      const bw = line.backing.words || [];
      const bEnd = bw.length ? bw[bw.length - 1].end : lineEnd;
      return {
        leadText: line.text || "",
        leadWords: line.words || [],
        backing: {
          time: line.backing.time ?? line.time,
          end: bEnd,
          text: line.backing.text.trim(),
          words: bw
        },
        centered: true
      };
    }

    const text = line.text || "";
    let hasOpen = false;
    for (let i = 0; i < text.length; i++) {
      if (isOpenBracket(text[i])) {
        hasOpen = true;
        break;
      }
    }
    if (!hasOpen) {
      return { leadText: text, leadWords: line.words || [], backing: null, centered: false };
    }

    const inBracket = new Uint8Array(text.length);
    let depth = 0;
    let lead = "";
    let backing = "";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const bracketed = depth > 0 || isOpenBracket(ch);
      if (isOpenBracket(ch)) {
        depth++;
      } else if (isCloseBracket(ch) && depth > 0) {
        depth--;
        if (depth === 0) backing += " ";
      } else if (depth > 0) {
        backing += ch;
      } else if (!(/\s/.test(ch) && (!lead.length || lead.endsWith(" ")))) {
        lead += /\s/.test(ch) ? " " : ch;
      }
      if (bracketed) inBracket[i] = 1;
    }

    backing = backing.trim().replace(/\s+/g, " ");
    lead = lead.trim();
    if (depth !== 0 || !backing || !lead) {
      return { leadText: text, leadWords: line.words || [], backing: null, centered: false };
    }

    const leadWords = [];
    const backingWords = [];
    let from = 0;
    for (const w of (line.words || [])) {
      const t = (w.text || "").trim();
      if (!t) continue;
      const found = text.indexOf(t, from);
      if (found < 0) continue;
      from = found + t.length;
      const bare = w.text.replace(/[()[\]\uff08\uff09]/g, "");
      if (!bare.trim()) continue;
      const copy = { text: bare, start: w.start, end: w.end, spaceAfter: w.spaceAfter };
      if (inBracket[found]) backingWords.push(copy);
      else leadWords.push(copy);
    }

    const bTime = backingWords.length ? backingWords[0].start : line.time;
    const bEnd = backingWords.length ? backingWords[backingWords.length - 1].end : lineEnd;
    return {
      leadText: lead,
      leadWords,
      backing: { time: bTime, end: bEnd, text: backing, words: backingWords },
      centered: false
    };
  }

  function isRightToLeft(lines) {
    let rtl = 0;
    let letters = 0;
    const lim = Math.min(lines.length, 40);
    for (let i = 0; i < lim; i++) {
      const t = lines[i]?.text || "";
      for (const ch of t) {
        const cp = ch.codePointAt(0);
        if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || cp >= 0xc0) {
          letters++;
          if ((cp >= 0x0590 && cp <= 0x08ff) || (cp >= 0xfb1d && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff)) {
            rtl++;
          }
        }
      }
    }
    return letters > 0 && rtl * 2 > letters;
  }

  function backingPresence(start, end, now) {
    if (now < start - BACKING_LEAD_IN || now > end + BACKING_TAIL) return 0;
    if (now < start) return smoothstep((now - (start - BACKING_LEAD_IN)) / BACKING_LEAD_IN);
    if (now > end) return 1 - smoothstep((now - end) / BACKING_TAIL);
    return 1;
  }

  function wordProgress(spans, i, now) {
    const w = spans[i];
    if (now <= w.start) return 0;
    const span = Math.max(0.01, w.end - w.start);
    if (now >= w.end) return 1;
    const raw = (now - w.start) / span;
    if (w.glideSpace && w.letters > 0) {
      return clamp((raw * (w.letters + SPACE_TIME_WEIGHT)) / w.letters, 0, 1);
    }
    return clamp(raw, 0, 1);
  }

  function buildWordSpans(words) {
    const spans = [];
    let offset = 0;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const chars = Array.from(w.text || "");
      const letters = chars.length;
      const next = words[i + 1];
      const glideSpace = !!(next && Math.abs(next.start - w.end) <= NO_GAP_SEC);
      spans.push({
        chars,
        letters,
        weightedLen: weightedCharLen((w.text || "").trim()),
        cellOffset: offset,
        start: w.start,
        end: w.end,
        glideSpace
      });
      offset += Math.max(1, letters);
    }
    return { spans, totalCells: offset };
  }

  function createLineMotion(words) {
    const { spans, totalCells } = buildWordSpans(words || []);
    const cells = new Array(totalCells);
    for (let i = 0; i < totalCells; i++) {
      cells[i] = { rise: 0, riseV: 0, swell: 0, swellV: 0 };
    }
    return {
      spans,
      cells,
      glowNow: 0,
      wholeRise: makeSpring(0),
      initialized: false
    };
  }

  function stepKaraokeMotion(mem, now, wordSynced, active, waveAmp, dt, animate) {
    const timed = wordSynced && mem.spans.length > 0;
    const wholeTarget = active ? 1 : 0;
    if (!animate || !mem.initialized) {
      mem.wholeRise = makeSpring(wholeTarget);
    } else {
      stepSpring(mem.wholeRise, wholeTarget, WHOLE_LINE_STIFFNESS, WHOLE_LINE_DAMPING, dt);
    }

    let headGlobal = 0;
    let nextGlow = 0;

    if (timed) {
      for (let wi = 0; wi < mem.spans.length; wi++) {
        const w = mem.spans[wi];
        const letters = Math.max(1, w.letters);
        const p = wordProgress(mem.spans, wi, now);
        const head = -SOFT + p * (letters + 2 * SOFT);
        if (now >= w.start) {
          headGlobal = w.cellOffset + clamp(head, 0, letters);
        }

        const hold = heldWeight(w.start, w.end, w.weightedLen);
        if (hold > 0) {
          const ge = hold * noteEnvelope(w.start, w.end, now, GLOW_ATTACK, GLOW_RELEASE);
          if (ge > nextGlow) nextGlow = ge;
        }
        const swellEnv = hold > 0
          ? hold * noteEnvelope(w.start, w.end, now, SWELL_ATTACK, SWELL_RELEASE) * waveAmp
          : 0;
        const wordRise = clamp(p / RISE_DONE_AT, 0, 1);

        for (let ci = 0; ci < letters; ci++) {
          const letterRise = clamp((head - ci + LETTER_LEAD) / LETTER_SPAN, 0, 1);
          const targetRise = smoothstep(wordRise * (1 - LETTER_SHARE) + letterRise * LETTER_SHARE);
          const targetSwell = swellEnv * smoothstep((head - ci + SWELL_LEAD) / SWELL_SPAN);
          const cell = mem.cells[w.cellOffset + ci];
          if (!animate || !mem.initialized) {
            cell.rise = targetRise;
            cell.riseV = 0;
            cell.swell = targetSwell;
            cell.swellV = 0;
          } else {
            const [r, rv] = dampedStep(cell.rise, cell.riseV, targetRise, RISE_FOLLOW_SEC, dt);
            const [s, sv] = dampedStep(cell.swell, cell.swellV, targetSwell, SWELL_FOLLOW_SEC, dt);
            if (Math.abs(r - targetRise) < 0.0005 && Math.abs(rv) < 0.005) {
              cell.rise = targetRise;
              cell.riseV = 0;
            } else {
              cell.rise = r;
              cell.riseV = rv;
            }
            if (Math.abs(s - targetSwell) < 0.0005 && Math.abs(sv) < 0.005) {
              cell.swell = targetSwell;
              cell.swellV = 0;
            } else {
              cell.swell = s;
              cell.swellV = sv;
            }
          }
        }
      }

      if (!animate || nextGlow >= mem.glowNow) {
        mem.glowNow = nextGlow;
      } else {
        const k = 1 - Math.pow(1 - 0.12, clamp(dt * 60, 0.1, 4));
        mem.glowNow += (nextGlow - mem.glowNow) * k;
        if (mem.glowNow < 0.002) mem.glowNow = 0;
      }
    } else {
      mem.glowNow = 0;
    }

    mem.initialized = true;
    return {
      timed,
      glow: mem.glowNow,
      headGlobal,
      wholeRise: mem.wholeRise.x
    };
  }

  function ensureCharSpans(wordEl, chars) {
    if (wordEl._chEls) return wordEl._chEls;
    const frag = document.createDocumentFragment();
    const list = [];
    for (let i = 0; i < chars.length; i++) {
      const sp = document.createElement("span");
      sp.className = "lyr-ch";
      sp.textContent = chars[i];
      frag.appendChild(sp);
      list.push(sp);
    }
    wordEl.textContent = "";
    wordEl.appendChild(frag);
    wordEl._chEls = list;
    return list;
  }

  function resetWordContainer(wrapEl) {
    if (!wrapEl || !wrapEl._karaokePainted) return;
    wrapEl._karaokePainted = false;
    wrapEl.style.transform = "";
    wrapEl.style.textShadow = "";
    const words = wrapEl._wordEls || [];
    for (let i = 0; i < words.length; i++) {
      const wEl = words[i];
      const chs = wEl._chEls;
      if (chs) {
        for (let c = 0; c < chs.length; c++) {
          const el = chs[c];
          el.style.transform = "";
          el.style.backgroundImage = "";
          el.style.webkitBackgroundClip = "";
          el.style.backgroundClip = "";
          el.style.color = "";
          el.style.textShadow = "";
          el.style.filter = "";
        }
      }
    }
  }

  function paintKaraokeWords(wrapEl, mem, frame, now, fontSize, waveAmp, opts) {
    if (!wrapEl) return;
    wrapEl._karaokePainted = true;
    const bloomVal = opts.glow ? clamp(BLOOM_STRENGTH * frame.glow * waveAmp, 0, BLOOM_STRENGTH) : 0;
    const restVal = opts.glow ? REST_GLOW * waveAmp : 0;
    const bloomScale = clamp(fontSize / 32, 0.85, 1.35);
    const bloomR = BLOOM_RADIUS_PX * bloomScale;

    if (!frame.timed) {
      const dy = DROP_EM * fontSize * (1 - frame.wholeRise) * waveAmp;
      wrapEl.style.transform = Math.abs(dy) > 0.04 ? `translate3d(0, ${dy.toFixed(2)}px, 0)` : "";
      if (restVal > 0.02) {
        const a1 = (restVal * 0.42).toFixed(3);
        const a2 = (restVal * 0.2).toFixed(3);
        wrapEl.style.textShadow = `0 0 ${(bloomR * 2.2).toFixed(1)}px rgba(255,255,255,${a1}), 0 0 ${(bloomR * 5.2).toFixed(1)}px rgba(255,255,255,${a2})`;
      } else {
        wrapEl.style.textShadow = "";
      }
      return;
    }

    const wordEls = wrapEl._wordEls || [];
    for (let wi = 0; wi < mem.spans.length; wi++) {
      const w = mem.spans[wi];
      const wEl = wordEls[wi];
      if (!wEl) continue;
      const chEls = ensureCharSpans(wEl, w.chars);
      const letters = Math.max(1, w.letters);
      const head = -SOFT + wordProgress(mem.spans, wi, now) * (letters + 2 * SOFT);

      let swellSum = 0;
      for (let ci = 0; ci < letters; ci++) {
        const s = mem.cells[w.cellOffset + ci].swell;
        swellSum += s < 0.002 ? 0 : s;
      }
      const meanSwell = swellSum / letters;

      for (let ci = 0; ci < chEls.length; ci++) {
        const el = chEls[ci];
        const cell = mem.cells[w.cellOffset + ci];
        const swell = cell.swell < 0.002 ? 0 : cell.swell;
        const lit = clamp((head + SOFT - ci) / (2 * SOFT), 0, 1);
        const litEnd = clamp((head + SOFT - (ci + 1)) / (2 * SOFT), 0, 1);

        const sc = 1 + HELD_ZOOM * swell;
        const dx = (ci + 0.5 - letters * 0.5) * (fontSize * 0.30) * HELD_ZOOM * meanSwell;
        const dy = DROP_EM * fontSize * waveAmp * (1 - cell.rise) - HELD_LIFT_EM * fontSize * swell;

        if (Math.abs(dx) > 0.03 || Math.abs(dy) > 0.03 || Math.abs(sc - 1) > 0.0008) {
          el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
        } else {
          el.style.transform = "";
        }

        let isPartial = false;
        if (lit <= 0.001) {
          el.style.backgroundImage = "";
          el.style.webkitBackgroundClip = "";
          el.style.backgroundClip = "";
          el.style.color = `rgba(255, 255, 255, ${UNSUNG_ALPHA})`;
        } else if (lit >= 0.999 && litEnd >= 0.999) {
          el.style.backgroundImage = "";
          el.style.webkitBackgroundClip = "";
          el.style.backgroundClip = "";
          el.style.color = "#ffffff";
        } else {
          isPartial = true;
          const p0 = clamp((head - SOFT - ci) * 100, 0, 100);
          const p1 = clamp((head + SOFT - ci) * 100, 0, 100);
          el.style.backgroundImage = `linear-gradient(90deg, #ffffff ${p0.toFixed(1)}%, rgba(255, 255, 255, ${UNSUNG_ALPHA}) ${p1.toFixed(1)}%)`;
          el.style.webkitBackgroundClip = "text";
          el.style.backgroundClip = "text";
          el.style.color = "transparent";
        }

        let gain = 0;
        if (restVal > 0.004 && lit > 0.01) {
          gain += restVal * lit;
        }
        if (bloomVal > 0.01 && lit > 0.01) {
          const gPos = w.cellOffset + ci;
          const ba = Math.min(1, Math.abs((gPos - frame.headGlobal) + BLOOM_LAG_CHARS) / BLOOM_SPAN_CHARS);
          const bw = 1 - ba;
          const bell = bw * bw * (3 - 2 * bw);
          gain += bloomVal * bell;
        }

        if (gain > 0.02) {
          const mult = opts.highBloom ? 1.25 : 1.0;
          const a1 = clamp(gain * 0.34 * mult, 0, 0.85).toFixed(3);
          const a2 = clamp(gain * 0.17 * mult, 0, 0.55).toFixed(3);
          const r1 = (bloomR * (2.2 + gain * 1.4)).toFixed(1);
          const r2 = (bloomR * (4.8 + gain * 2.8)).toFixed(1);
          if (isPartial) {
            el.style.textShadow = "";
            el.style.filter = `drop-shadow(0 0 ${r1}px rgba(255,255,255,${a1}))`;
          } else {
            el.style.filter = "";
            el.style.textShadow = `0 0 ${r1}px rgba(255,255,255,${a1}), 0 0 ${r2}px rgba(255,255,255,${a2})`;
          }
        } else {
          el.style.textShadow = "";
          el.style.filter = "";
        }
      }
    }
  }

  function createInterludeState() {
    return {
      wasActive: false,
      activeSince: 0,
      closedSince: 0,
      closeStartHeight: 0,
      heightSpring: makeSpring(0),
      height: 0,
      dotPops: [makeSpring(0), makeSpring(0), makeSpring(0)],
      dotLitAt: [null, null, null],
      lastProgress: 0
    };
  }

  function stepInterlude(st, active, progress, uiTime, dt, animate) {
    if (active && !st.wasActive) {
      st.activeSince = uiTime;
      st.dotLitAt = [null, null, null];
    } else if (!active && st.wasActive) {
      st.closedSince = uiTime;
      st.closeStartHeight = st.height;
    }
    st.wasActive = active;
    if (active) st.lastProgress = progress;

    if (!animate) {
      st.height = active ? 1 : 0;
      st.heightSpring = makeSpring(st.height);
    } else if (active) {
      stepSpring(st.heightSpring, 1, INTERLUDE_OPEN_STIFFNESS, 1.0, dt);
      st.height = clamp(st.heightSpring.x, 0, 1);
    } else if (st.closeStartHeight > 0.001) {
      const u = clamp((uiTime - st.closedSince) / RECENTER_SECS, 0, 1);
      st.height = st.closeStartHeight * (1 - curveRecenter(u));
      st.heightSpring = makeSpring(st.height);
      if (u >= 1) {
        st.closeStartHeight = 0;
        st.height = 0;
      }
    } else {
      st.height = 0;
    }

    const p = active ? progress : st.lastProgress;
    const closeDotU = active ? 0 : clamp((uiTime - st.closedSince) / (RECENTER_SECS * 0.5), 0, 1);
    let finale = 0;
    if (active && p > DOT_FINALE_FRAC) {
      const f = clamp((p - DOT_FINALE_FRAC) / (1 - DOT_FINALE_FRAC), 0, 1);
      finale = Math.sin(Math.PI * f) * 0.7;
    }

    const scales = [0, 0, 0];
    const alphas = [0, 0, 0];
    const bobY = [0, 0, 0];
    const glows = [0, 0, 0];

    for (let k = 0; k < 3; k++) {
      let pop;
      if (!animate) {
        pop = active ? 1 : 0;
      } else if (active) {
        const elapsed = uiTime - st.activeSince;
        const target = elapsed >= k * DOT_STAGGER_SECS ? 1 : 0;
        stepSpring(st.dotPops[k], target, DOT_POP_STIFFNESS, DOT_POP_DAMPING, dt);
        pop = Math.max(0, st.dotPops[k].x);
      } else {
        const shrink = 1 - curveFastOutSlowIn(closeDotU);
        st.dotPops[k] = makeSpring(shrink);
        pop = shrink;
      }

      const segStart = k / 3;
      const fill = smoothstep(clamp((p - segStart) / ((1 / 3) * DOT_FADE_FRAC), 0, 1));
      if (active && fill > 0.85 && st.dotLitAt[k] === null) {
        st.dotLitAt[k] = uiTime;
      }
      const flare = st.dotLitAt[k] !== null
        ? Math.exp(-Math.max(0, uiTime - st.dotLitAt[k]) / DOT_FLARE_DECAY)
        : 0;
      const glow = Math.min(1, flare * 0.55 + finale) * pop;

      scales[k] = pop * (0.82 + 0.18 * fill);
      alphas[k] = (0.30 + 0.70 * fill) * Math.min(pop, 1);
      bobY[k] = animate
        ? Math.sin((uiTime * TAU) / DOT_BOB_PERIOD + k * DOT_BOB_PHASE) * Math.min(pop, 1)
        : 0;
      glows[k] = glow;
    }

    return { heightFrac: st.height, scales, alphas, bobY, glows };
  }

  function getScrollState(scrollEl) {
    let st = scrollStates.get(scrollEl);
    if (!st) {
      st = {
        userScrollAt: -999,
        follow: { line: null, from: 0, to: 0, start: 0, lags: [] },
        rows: null,
        gaps: null,
        lyricsRef: null
      };
      const markManual = () => {
        st.userScrollAt = performance.now() * 0.001;
      };
      scrollEl.addEventListener("wheel", markManual, { passive: true });
      scrollEl.addEventListener("touchmove", markManual, { passive: true });
      scrollEl.addEventListener("pointerdown", markManual, { passive: true });
      scrollStates.set(scrollEl, st);
    }
    return st;
  }

  function ensureCache(scrollEl, st, lyr) {
    if (st.lyricsRef === lyr && st.rows) return;
    st.lyricsRef = lyr;
    st.follow = { line: null, from: 0, to: 0, start: 0, lags: [] };

    const lineEls = Array.from(scrollEl.querySelectorAll(".lyric-line"));
    const rows = lineEls.map((el) => {
      const idx = Number(el.dataset.lyricIdx);
      const rawLine = lyr.lines[idx] || {};
      const nextLine = lyr.lines[idx + 1];
      const parts = splitLine(rawLine, nextLine?.time);
      const leadEl = el.querySelector(".lyric-lead");
      if (leadEl) {
        leadEl._wordEls = Array.from(leadEl.querySelectorAll(".lyric-word"));
      }
      const backingWrap = el.querySelector(".lyric-backing");
      const backingInner = backingWrap?.querySelector(".lyric-backing-inner") || null;
      if (backingInner) {
        backingInner._wordEls = Array.from(backingInner.querySelectorAll(".lyric-word"));
      }
      return {
        el,
        idx,
        line: rawLine,
        parts,
        leadEl,
        backingWrap,
        backingInner,
        subEl: el.querySelector(".lyric-translation"),
        leadMem: createLineMotion(parts.leadWords),
        backingMem: parts.backing ? createLineMotion(parts.backing.words) : null,
        alphaTw: null,
        scaleTw: null,
        blurTw: null,
        waveTw: null,
        fontSize: parseFloat(getComputedStyle(el).fontSize) || (el.classList.contains("full-size") ? 28 : 19)
      };
    });

    const gapEls = Array.from(scrollEl.querySelectorAll(".lyric-interlude-dots"));
    const gaps = gapEls.map((el) => ({
      el,
      start: parseFloat(el.dataset.gapStart || "0"),
      end: parseFloat(el.dataset.gapEnd || "0"),
      dots: Array.from(el.querySelectorAll("i")),
      state: createInterludeState()
    }));

    st.rows = rows;
    st.gaps = gaps;
    st.follow.lags = rows.map(() => [0, 0]);
  }

  function findSungRow(rows, now) {
    let lo = 0;
    let hi = rows.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].line.time <= now) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  function update(lyr, playTime, dtMs, opts) {
    if (!lyr || !lyr.lines || !lyr.lines.length) return;
    const scrolls = document.querySelectorAll(".synced-lyrics-scroll");
    if (!scrolls.length) return;

    const dt = clamp((dtMs || 16) * 0.001, 0.001, 0.064);
    const uiTime = performance.now() * 0.001;
    const animate = !opts.reduced;
    const wordSynced = (lyr.syncRaw || 0) >= 3 || lyr.lines.some((l) => l.words && l.words.length > 0);
    const synced = !!lyr.isSynced;

    for (let s = 0; s < scrolls.length; s++) {
      const scrollEl = scrolls[s];
      if (!scrollEl.offsetHeight) continue;
      const st = getScrollState(scrollEl);
      ensureCache(scrollEl, st, lyr);
      const rows = st.rows;
      if (!rows.length) continue;

      if (!synced) {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          r.el.style.opacity = "0.82";
          r.el.style.filter = "none";
          r.el.style.transform = "none";
        }
        continue;
      }

      const sung = findSungRow(rows, playTime);
      const handsOff = uiTime - st.userScrollAt < HANDS_OFF;
      scrollEl.classList.toggle("lyr-user-scrolling", handsOff);

      const f = st.follow;
      if (f.lags.length !== rows.length) {
        f.lags = rows.map(() => [0, 0]);
      }

      const viewH = scrollEl.clientHeight;
      const offset = scrollEl.scrollTop;
      const activeRow = rows[sung];
      if (activeRow) {
        const lineTop = activeRow.el.offsetTop;
        const maxScroll = Math.max(0, scrollEl.scrollHeight - viewH);
        const target = clamp(lineTop - viewH * FOLLOW_AT, 0, maxScroll);
        const jump = !animate || f.line === null || Math.abs(target - offset) > viewH * 0.8;

        if (f.line !== sung || Math.abs(target - f.to) > 2) {
          f.from = jump ? target : offset;
          f.to = target;
          f.start = uiTime;
          f.line = sung;
          if (jump) {
            for (let i = 0; i < f.lags.length; i++) {
              f.lags[i][0] = 0;
              f.lags[i][1] = 0;
            }
            scrollEl.scrollTop = target;
          }
        }

        if (!handsOff) {
          const u = !animate ? 1 : clamp((uiTime - f.start) / RECENTER_SECS, 0, 1);
          const v = f.from + (f.to - f.from) * curveRecenter(u);
          const moved = v - scrollEl.scrollTop;
          if (Math.abs(moved) > 0.01) {
            scrollEl.scrollTop = v;
            if (animate) {
              const endIdx = Math.min(rows.length, sung + 1 + STAGGER_ROWS * 2);
              for (let r = sung + 1; r < endIdx; r++) {
                f.lags[r][0] += moved;
              }
            }
          }
        }
      }

      const anchor = f.line ?? 0;
      for (let r = 0; r < f.lags.length; r++) {
        const pair = f.lags[r];
        if (pair[0] === 0 && pair[1] === 0) continue;
        const k = clamp(Math.max(0, r - anchor), 1, STAGGER_ROWS);
        const [next, nextV] = dampedStep(pair[0], pair[1], 0, STAGGER_PER_ROW * k, dt);
        if (Math.abs(next) < 0.3 && Math.abs(nextV) < 4) {
          pair[0] = 0;
          pair[1] = 0;
        } else {
          pair[0] = next;
          pair[1] = nextV;
        }
      }

      const blurOn = opts.blur && !handsOff;
      const farBlur = blurOn ? BLUR_STEP * 2.4 : 0;
      const durLook = animate ? LOOK_SECS : 0;
      const durBlur = animate ? BLUR_SECS : 0;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const d = i - sung;
        const lagY = f.lags[i][0];
        const drop = DROP_EM * row.fontSize;

        let tAlpha;
        let tScale;
        let tBlur;
        if (d === 0) {
          tAlpha = 1.0;
          tScale = ACTIVE_SCALE;
          tBlur = 0;
        } else if (d === 1) {
          tAlpha = UPCOMING_ALPHA;
          tScale = UPCOMING_SCALE;
          tBlur = blurOn ? BLUR_STEP : 0;
        } else if (d === -1) {
          tAlpha = PAST_ALPHA;
          tScale = PAST_SCALE;
          tBlur = blurOn ? BLUR_STEP : 0;
        } else if (d < 0) {
          tAlpha = PAST_ALPHA;
          tScale = PAST_SCALE;
          tBlur = farBlur;
        } else {
          tAlpha = RESTING_ALPHA;
          tScale = DEFAULT_SCALE;
          tBlur = farBlur;
        }

        row.alphaTw = tweenValue(row.alphaTw, tAlpha, durLook, curveFastOutSlowIn, uiTime);
        row.scaleTw = tweenValue(row.scaleTw, tScale, durLook, curveFastOutSlowIn, uiTime);
        row.blurTw = tweenValue(row.blurTw, tBlur, durBlur, curveFastOutSlowIn, uiTime);
        row.waveTw = tweenValue(row.waveTw, d === 0 ? 1 : 0, durLook, curveFastOutSlowIn, uiTime);

        const alpha = row.alphaTw.val;
        const scale = row.scaleTw.val;
        const blur = row.blurTw.val;
        const waveAmp = row.waveTw.val;
        const stayKaraoke = d === 0 || waveAmp > 0.01;
        const waiting = d > 0 && !stayKaraoke ? drop : 0;
        const yShift = lagY + waiting;

        row.el.classList.toggle("active", d === 0);
        row.el.style.opacity = alpha.toFixed(3);
        row.el.style.transform = `translate3d(0, ${yShift.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        row.el.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";

        if (stayKaraoke) {
          const frame = stepKaraokeMotion(row.leadMem, playTime, wordSynced, d === 0, waveAmp, dt, animate);
          paintKaraokeWords(row.leadEl, row.leadMem, frame, playTime, row.fontSize, waveAmp, opts);
          if (row.subEl) {
            row.subEl.style.opacity = (0.72 + 0.2 * waveAmp).toFixed(3);
          }
        } else {
          resetWordContainer(row.leadEl);
          if (row.subEl) {
            row.subEl.style.opacity = "0.6";
          }
        }

        if (row.parts.backing && row.backingWrap) {
          const b = row.parts.backing;
          const bPres = backingPresence(b.time, b.end, playTime);
          if (bPres > 0.01) {
            const bSize = row.fontSize * (21 / 32);
            row.backingWrap.style.display = "block";
            row.backingWrap.style.opacity = bPres.toFixed(3);
            row.backingWrap.style.marginTop = `${(4 * bPres).toFixed(1)}px`;
            if (bPres < 0.999) {
              row.backingWrap.style.maxHeight = `${(bSize * 1.2 * 3 * bPres).toFixed(1)}px`;
              row.backingWrap.style.overflow = "hidden";
            } else {
              row.backingWrap.style.maxHeight = "none";
              row.backingWrap.style.overflow = "visible";
            }
            if (row.backingMem && row.backingInner) {
              const bFrame = stepKaraokeMotion(row.backingMem, playTime, wordSynced, true, bPres, dt, animate);
              paintKaraokeWords(row.backingInner, row.backingMem, bFrame, playTime, bSize, bPres, { glow: false, highBloom: false });
            }
          } else {
            row.backingWrap.style.display = "none";
            row.backingWrap.style.opacity = "0";
            row.backingWrap.style.maxHeight = "0px";
            resetWordContainer(row.backingInner);
          }
        }
      }

      const refSize = rows[0]?.fontSize || 24;
      const dotPx = refSize * 0.28;
      const bobAmp = refSize * 0.06;
      const gaps = st.gaps;
      for (let g = 0; g < gaps.length; g++) {
        const gap = gaps[g];
        const span = gap.end - gap.start;
        if (span < INTERLUDE_SECS) {
          gap.el.style.height = "0px";
          gap.el.style.opacity = "0";
          continue;
        }
        const active = playTime >= gap.start && playTime < gap.end;
        const progress = clamp((playTime - gap.start) / span, 0, 1);
        const frame = stepInterlude(gap.state, active, progress, uiTime, dt, animate);
        if (frame.heightFrac < 0.002) {
          gap.el.style.height = "0px";
          gap.el.style.margin = "0px";
          gap.el.style.opacity = "0";
          continue;
        }
        gap.el.style.height = `${(refSize * 1.25 * frame.heightFrac).toFixed(1)}px`;
        gap.el.style.margin = `${(4 * frame.heightFrac).toFixed(1)}px 0`;
        gap.el.style.opacity = "1";
        for (let k = 0; k < 3; k++) {
          const dot = gap.dots[k];
          if (!dot) continue;
          const sc = frame.scales[k];
          const by = frame.bobY[k] * bobAmp;
          const gl = frame.glows[k];
          dot.style.width = `${dotPx.toFixed(1)}px`;
          dot.style.height = `${dotPx.toFixed(1)}px`;
          dot.style.opacity = frame.alphas[k].toFixed(3);
          dot.style.transform = `translate3d(0, ${by.toFixed(2)}px, 0) scale(${sc.toFixed(3)})`;
          dot.style.boxShadow = gl > 0.02
            ? `0 0 ${(dotPx * (1.2 + gl * 1.4)).toFixed(1)}px rgba(255,255,255,${(0.55 * gl).toFixed(3)})`
            : "none";
        }
      }
    }
  }

  function resetUserScroll(scrollEl) {
    if (!scrollEl) return;
    const st = scrollStates.get(scrollEl);
    if (st) {
      st.userScrollAt = -999;
      st.follow.line = null;
    }
    scrollEl.classList.remove("lyr-user-scrolling");
  }

  window.MochyLyrics = {
    INTERLUDE_SECS,
    splitLine,
    isRightToLeft,
    update,
    resetUserScroll
  };
})();
