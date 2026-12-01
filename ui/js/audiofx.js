(function () {
  "use strict";

  const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const OCTAVE_Q = 1.41;

  const EQ_PRESETS = [
    { id: "flat", name: "Flat", gains: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0] },
    { id: "acoustic", name: "Acoustic", gains: [4.5, 4.5, 3.5, 1.0, 1.5, 1.5, 3.0, 3.5, 3.0, 1.5] },
    { id: "bass_boost", name: "Bass Booster", gains: [5.5, 4.5, 3.5, 2.5, 1.2, 0.0, 0.0, 0.0, 0.0, 0.0] },
    { id: "bass_cut", name: "Bass Reducer", gains: [-5.5, -4.5, -3.5, -2.5, -1.2, 0.0, 0.0, 0.0, 0.0, 0.0] },
    { id: "classical", name: "Classical", gains: [4.5, 3.5, 3.0, 2.5, -1.5, -1.5, 0.0, 2.0, 3.0, 3.5] },
    { id: "dance", name: "Dance", gains: [3.5, 6.5, 5.0, 0.0, 2.0, 3.5, 5.0, 4.5, 3.5, 0.0] },
    { id: "deep", name: "Deep", gains: [5.0, 3.5, 1.5, 1.0, 3.0, 2.5, 1.5, -2.0, -3.5, -4.5] },
    { id: "electronic", name: "Electronic", gains: [4.5, 4.0, 1.5, 0.0, -2.0, 2.0, 1.0, 1.5, 4.5, 5.0] },
    { id: "hiphop", name: "Hip-Hop", gains: [5.0, 4.0, 1.5, 3.0, -1.0, -1.0, 1.5, -0.5, 2.0, 3.0] },
    { id: "jazz", name: "Jazz", gains: [4.0, 3.0, 1.5, 2.0, -1.5, -1.5, 0.0, 1.5, 3.0, 3.5] },
    { id: "loudness", name: "Loudness", gains: [6.0, 4.0, 0.0, 0.0, -2.0, 0.0, -1.0, -5.0, 5.0, 1.0] },
    { id: "lounge", name: "Lounge", gains: [-3.0, -1.5, -0.5, 1.5, 4.0, 2.5, 0.0, -1.5, 2.0, 1.0] },
    { id: "piano", name: "Piano", gains: [3.0, 2.0, 0.0, 2.5, 3.0, 1.5, 3.5, 4.5, 3.0, 3.5] },
    { id: "pop", name: "Pop", gains: [-1.5, -1.0, 0.0, 2.0, 4.0, 4.0, 2.0, 0.0, -1.0, -1.5] },
    { id: "rnb", name: "R&B", gains: [2.5, 7.0, 5.5, 1.5, -2.5, -1.5, 2.5, 3.0, 3.0, 3.5] },
    { id: "rock", name: "Rock", gains: [5.0, 4.0, 3.0, 1.5, -0.5, -1.0, 0.5, 2.5, 3.5, 4.5] },
    { id: "small_speakers", name: "Small Speakers", gains: [5.5, 4.0, 3.5, 2.5, 1.0, 0.0, -1.0, -2.0, -3.5, -4.0] },
    { id: "spoken", name: "Spoken Word", gains: [-3.5, -0.5, 0.0, 0.5, 3.5, 4.5, 5.0, 4.0, 2.5, 0.0] },
    { id: "treble_boost", name: "Treble Booster", gains: [0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 2.5, 3.5, 4.5, 5.5] },
    { id: "treble_cut", name: "Treble Reducer", gains: [0.0, 0.0, 0.0, 0.0, 0.0, -1.0, -2.5, -3.5, -4.5, -5.5] },
    { id: "vocal", name: "Vocal Booster", gains: [-1.5, -3.0, -3.0, 1.5, 3.5, 3.5, 3.0, 1.5, 0.0, -1.5] }
  ];

  const BUILTIN_AUTOEQ_MODELS = [
    {
      model: "Apple AirPods Pro (2nd generation)",
      source: "crinacle",
      rig: "GRAS 43AG-7",
      path: "crinacle/GRAS 43AG-7 in-ear/Apple AirPods Pro 2",
      form: "InEar",
      preamp: -1.8,
      filters: [
        { freq: 31, gain: -2.5, q: 0.7, type: "LSC", enabled: true },
        { freq: 125, gain: -1.4, q: 1.2, type: "PK", enabled: true },
        { freq: 420, gain: 1.2, q: 1.4, type: "PK", enabled: true },
        { freq: 1850, gain: 1.6, q: 1.6, type: "PK", enabled: true },
        { freq: 3400, gain: -1.8, q: 2.2, type: "PK", enabled: true },
        { freq: 7200, gain: 1.8, q: 1.8, type: "PK", enabled: true },
        { freq: 12000, gain: -2.0, q: 0.7, type: "HSC", enabled: true }
      ]
    },
    {
      model: "Apple AirPods Max",
      source: "oratory1990",
      rig: "Harman Over-Ear",
      path: "oratory1990/Harman over-ear/Apple AirPods Max",
      form: "OverEar",
      preamp: -5.4,
      filters: [
        { freq: 52, gain: -2.1, q: 1.1, type: "PK", enabled: true },
        { freq: 180, gain: -1.8, q: 1.2, type: "PK", enabled: true },
        { freq: 620, gain: 1.5, q: 1.6, type: "PK", enabled: true },
        { freq: 2700, gain: 5.2, q: 1.9, type: "PK", enabled: true },
        { freq: 5800, gain: -2.4, q: 2.3, type: "PK", enabled: true },
        { freq: 9200, gain: 3.1, q: 1.4, type: "PK", enabled: true }
      ]
    },
    {
      model: "Sony WH-1000XM5",
      source: "oratory1990",
      rig: "Harman Over-Ear",
      path: "oratory1990/Harman over-ear/Sony WH-1000XM5",
      form: "OverEar",
      preamp: -4.8,
      filters: [
        { freq: 85, gain: -4.2, q: 0.7, type: "LSC", enabled: true },
        { freq: 210, gain: -3.5, q: 1.1, type: "PK", enabled: true },
        { freq: 950, gain: 1.8, q: 1.4, type: "PK", enabled: true },
        { freq: 2800, gain: 4.5, q: 1.7, type: "PK", enabled: true },
        { freq: 5200, gain: 2.2, q: 2.0, type: "PK", enabled: true },
        { freq: 8400, gain: -2.6, q: 2.4, type: "PK", enabled: true }
      ]
    },
    {
      model: "Sony WH-1000XM4",
      source: "oratory1990",
      rig: "Harman Over-Ear",
      path: "oratory1990/Harman over-ear/Sony WH-1000XM4",
      form: "OverEar",
      preamp: -5.2,
      filters: [
        { freq: 105, gain: -5.4, q: 0.7, type: "LSC", enabled: true },
        { freq: 240, gain: -2.8, q: 1.2, type: "PK", enabled: true },
        { freq: 1200, gain: 2.2, q: 1.5, type: "PK", enabled: true },
        { freq: 3100, gain: 4.9, q: 1.8, type: "PK", enabled: true },
        { freq: 6400, gain: -2.0, q: 2.2, type: "PK", enabled: true },
        { freq: 10500, gain: 2.5, q: 0.7, type: "HSC", enabled: true }
      ]
    },
    {
      model: "Sennheiser HD 600",
      source: "oratory1990",
      rig: "Harman Over-Ear",
      path: "oratory1990/Harman over-ear/Sennheiser HD 600",
      form: "OverEar",
      preamp: -5.6,
      filters: [
        { freq: 105, gain: 5.5, q: 0.7, type: "LSC", enabled: true },
        { freq: 215, gain: -1.3, q: 1.3, type: "PK", enabled: true },
        { freq: 1450, gain: -1.4, q: 1.6, type: "PK", enabled: true },
        { freq: 3300, gain: -2.2, q: 2.4, type: "PK", enabled: true },
        { freq: 5600, gain: 1.8, q: 2.0, type: "PK", enabled: true },
        { freq: 10000, gain: 2.2, q: 0.7, type: "HSC", enabled: true }
      ]
    },
    {
      model: "Sennheiser HD 650",
      source: "oratory1990",
      rig: "Harman Over-Ear",
      path: "oratory1990/Harman over-ear/Sennheiser HD 650",
      form: "OverEar",
      preamp: -5.9,
      filters: [
        { freq: 105, gain: 5.8, q: 0.7, type: "LSC", enabled: true },
        { freq: 240, gain: -2.1, q: 1.2, type: "PK", enabled: true },
        { freq: 1350, gain: -1.2, q: 1.8, type: "PK", enabled: true },
        { freq: 3200, gain: 1.8, q: 2.0, type: "PK", enabled: true },
        { freq: 8200, gain: 3.0, q: 1.6, type: "PK", enabled: true }
      ]
    },
    {
      model: "Audio-Technica ATH-M50x",
      source: "oratory1990",
      rig: "Harman Over-Ear",
      path: "oratory1990/Harman over-ear/Audio-Technica ATH-M50x",
      form: "OverEar",
      preamp: -4.2,
      filters: [
        { freq: 110, gain: -3.2, q: 0.7, type: "LSC", enabled: true },
        { freq: 275, gain: 2.4, q: 1.4, type: "PK", enabled: true },
        { freq: 1150, gain: -1.6, q: 1.6, type: "PK", enabled: true },
        { freq: 4400, gain: -3.4, q: 2.3, type: "PK", enabled: true },
        { freq: 6900, gain: 3.1, q: 1.9, type: "PK", enabled: true }
      ]
    },
    {
      model: "Beyerdynamic DT 770 Pro (250 Ohm)",
      source: "oratory1990",
      rig: "Harman Over-Ear",
      path: "oratory1990/Harman over-ear/Beyerdynamic DT 770 Pro 250 Ohm",
      form: "OverEar",
      preamp: -4.6,
      filters: [
        { freq: 105, gain: 2.5, q: 0.7, type: "LSC", enabled: true },
        { freq: 215, gain: 3.2, q: 1.4, type: "PK", enabled: true },
        { freq: 3750, gain: 3.8, q: 1.8, type: "PK", enabled: true },
        { freq: 6100, gain: -4.2, q: 3.2, type: "PK", enabled: true },
        { freq: 8500, gain: -5.4, q: 3.5, type: "PK", enabled: true }
      ]
    },
    {
      model: "Moondrop Blessing 3",
      source: "crinacle",
      rig: "5128 In-Ear",
      path: "crinacle/5128 in-ear/Moondrop Blessing 3",
      form: "InEar",
      preamp: -3.5,
      filters: [
        { freq: 95, gain: 3.4, q: 0.7, type: "LSC", enabled: true },
        { freq: 640, gain: -0.9, q: 1.3, type: "PK", enabled: true },
        { freq: 3100, gain: -2.1, q: 2.2, type: "PK", enabled: true },
        { freq: 6800, gain: -1.8, q: 2.4, type: "PK", enabled: true },
        { freq: 11500, gain: 1.5, q: 0.7, type: "HSC", enabled: true }
      ]
    },
    {
      model: "Bose QuietComfort Ultra Headphones",
      source: "Rtings",
      rig: "Harman Over-Ear",
      path: "Rtings/Harman over-ear/Bose QuietComfort Ultra",
      form: "OverEar",
      preamp: -4.1,
      filters: [
        { freq: 90, gain: -3.1, q: 0.7, type: "LSC", enabled: true },
        { freq: 320, gain: 1.5, q: 1.2, type: "PK", enabled: true },
        { freq: 2600, gain: 3.9, q: 1.7, type: "PK", enabled: true },
        { freq: 5900, gain: -2.3, q: 2.1, type: "PK", enabled: true }
      ]
    }
  ];

  const REVERB_PRESETS = [
    { id: "small_room", name: "Small Room", decay: 0.85, damping: 0.65, wet: 0.22 },
    { id: "studio", name: "Studio", decay: 1.25, damping: 0.55, wet: 0.26 },
    { id: "concert_hall", name: "Concert Hall", decay: 2.6, damping: 0.42, wet: 0.36 },
    { id: "cathedral", name: "Cathedral", decay: 4.2, damping: 0.28, wet: 0.46 },
    { id: "plate", name: "Warm Plate", decay: 1.9, damping: 0.35, wet: 0.32 },
    { id: "ambient", name: "Ambient Wash", decay: 5.0, damping: 0.2, wet: 0.58 }
  ];

  const MIXIT_EFFECTS = [
    { id: "NONE", label: "None", short: "Off", desc: "Clean volume curve only, no extra audio effect", out: true, inc: true },
    { id: "CROSSFADE", label: "Crossfade", short: "Fade", desc: "Smooth, natural blend with gentle top-end softening", out: true, inc: true },
    { id: "ECHO", label: "Echo", short: "Echo", desc: "Beat-synced echo repeats that trail smoothly into the next track", out: true, inc: true },
    { id: "DUB_ECHO", label: "Dub Echo", short: "Dub", desc: "Bouncing left-right stereo echo with warm dark repeats", out: true, inc: false },
    { id: "REVERB", label: "Reverb Wash", short: "Reverb", desc: "Spacious hall tail that melts the track into the atmosphere", out: true, inc: true },
    { id: "LOW_PASS", label: "Low-Pass Sweep", short: "LPF", desc: "Warm muffled sweep like music playing from behind a club wall", out: true, inc: true },
    { id: "HIGH_PASS", label: "High-Pass Lift", short: "HPF", desc: "Airy sweep that lifts the bass out so the next drop hits hard", out: true, inc: true },
    { id: "BACKSPIN", label: "Vinyl Backspin", short: "Spin", desc: "Classic DJ turntable pull-back right before the next song hits", out: true, inc: false },
    { id: "TAPE_STOP", label: "Tape Stop", short: "Stop", desc: "Slows the track down to a stop like turning off a vinyl deck", out: true, inc: false },
    { id: "STUTTER_GATE", label: "Stutter Gate", short: "Gate", desc: "Rhythmic beat-synced chopper pulsing in time with the groove", out: true, inc: false },
    { id: "PHASER", label: "Phaser Glide", short: "Phase", desc: "Swooshing jet-plane stereo swirl across the transition", out: true, inc: true },
    { id: "LOFI_MELT", label: "Lo-Fi Melt", short: "Lo-Fi", desc: "Warm retro radio texture that dissolves across the mix", out: true, inc: true },
    { id: "ORBIT", label: "3D Orbit", short: "Orbit", desc: "Circling spatial stereo movement wrapping around your ears", out: true, inc: true },
    { id: "DAMPEN", label: "Fade to Far", short: "Far", desc: "Softly pulls the song into the distance behind the incoming track", out: true, inc: false }
  ];

  const LIVEPROG_SCRIPTS = [
    {
      id: "tube_warmth",
      name: "Tube Warmth (Triode)",
      code: `desc: Warm analog vacuum-tube harmonic saturation and silky high-end sheen
tags: tube analog warmth saturation
drive:0.35<0,1,0.01>Tube Drive
warmth:2.5<0,6,0.1>Low Warmth (dB)
air:1.5<-3,6,0.1>Silky Air (dB)
@init
@slider
@sample
spl0 = tanh(spl0 * (1 + drive * 2.2));
spl1 = tanh(spl1 * (1 + drive * 2.2));`
    },
    {
      id: "haas_widener",
      name: "Haas Stereo Widener",
      code: `desc: Psychoacoustic stereo expansion using subtle micro-delay on the right channel
tags: spatial stereo widener haas
delayMs:11<0,28,0.5>Haas Delay (ms)
mix:0.45<0,1,0.01>Stereo Spread
@init
@slider
@sample
spl1 = delay(spl1, delayMs);`
    },
    {
      id: "sub_exciter",
      name: "Sub-Bass Exciter",
      code: `desc: Punchy low-end harmonic exciter for deep headphones and speakers
tags: bass sub exciter punch
subBoost:4.5<0,10,0.2>Sub Punch (dB)
freq:65<35,120,1>Crossover (Hz)
drive:0.25<0,1,0.01>Harmonic Grit
@init
@slider
@sample`
    },
    {
      id: "crystalizer",
      name: "Crystalizer Clarity",
      code: `desc: Restores crisp upper-mid detail and airy presence on compressed streams
tags: clarity exciter presence air
clarity:3.0<0,8,0.1>Presence (dB)
air:2.8<0,8,0.1>Sparkle (dB)
tightness:0.4<0,1,0.05>Transient Tightness
@init
@slider
@sample`
    },
    {
      id: "vinyl_lofi",
      name: "Warm Vinyl Tape",
      code: `desc: Cozy analog vinyl warmth with gentle top-end rolloff and soft saturation
tags: lofi vinyl tape warm
rolloff:9500<2500,16000,100>Tape Cutoff (Hz)
drive:0.32<0,1,0.01>Tape Saturation
warmth:3.0<0,6,0.1>Mid Warmth (dB)
@init
@slider
@sample`
    }
  ];

  function parseLiveprogScript(text) {
    let description = "";
    let tags = [];
    const knobs = [];
    const knobRe = /^\s*([A-Za-z_][\w.]*)\s*:\s*(?:([A-Za-z_][\w.]*)\s*=\s*)?(-?\d*\.?\d+)\s*<\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*(?:,\s*(-?\d*\.?\d+))?\s*(?:\{([^}]*)\})?\s*>\s*(.*)$/;
    const descRe = /^\s*desc\s*:\s*(.+)$/;
    const tagsRe = /^[\W/]*tags\s*:\s*(.+)$/;
    let inSection = false;
    for (const raw of String(text || "").split(/\r?\n/)) {
      const line = raw.trimEnd();
      const trimmed = line.trimStart();
      if (trimmed.startsWith("@")) {
        inSection = true;
        continue;
      }
      if (inSection) continue;
      const dm = descRe.exec(line);
      if (dm && !description) description = dm[1].trim();
      const tm = tagsRe.exec(line);
      if (tm) tags = tm[1].trim().split(/\s+/).filter(Boolean);
      const km = knobRe.exec(line);
      if (km) {
        const variable = km[2] || km[1];
        const def = parseFloat(km[3]);
        const min = parseFloat(km[4]);
        const max = parseFloat(km[5]);
        const step = km[6] ? parseFloat(km[6]) : (max - min) / 100;
        const choices = km[7] ? km[7].split(",").map((s) => s.trim()).filter(Boolean) : [];
        const name = (km[8] || variable).trim().replace(/^-/, "") || variable;
        if (isFinite(min) && isFinite(max) && max > min) {
          knobs.push({
            variable,
            name,
            default: Math.max(min, Math.min(max, isFinite(def) ? def : min)),
            min,
            max,
            step: isFinite(step) && step > 0 ? step : 0.01,
            choices
          });
        }
      }
    }
    return { description, tags, knobs };
  }

  function flatNodes() {
    return EQ_FREQUENCIES.map((freq) => ({
      freq,
      gain: 0.0,
      q: OCTAVE_Q,
      type: "PK",
      enabled: true
    }));
  }

  function defaultAudioLabState() {
    return {
      eq: {
        enabled: false,
        nodes: flatNodes(),
        preamp: 0.0,
        autoPreamp: true,
        presetId: "flat",
        correction: null,
        correctionEnabled: true
      },
      presets: [],
      quality: {
        stream: "auto"
      },
      fx: {
        bassBoostDb: 0,
        trebleBoostDb: 0,
        reverbEnabled: false,
        reverbPreset: "concert_hall",
        reverbWet: 0.32,
        reverbDecay: 2.4,
        eightDEnabled: false,
        eightDSpeed: 0.14,
        eightDDepth: 0.85,
        stereoWidth: 1.0,
        balance: 0.0,
        compressorEnabled: false,
        limiterEnabled: true,
        speed: 1.0,
        preservePitch: true
      },
      liveprog: {
        enabled: false,
        scriptId: "tube_warmth",
        customCode: LIVEPROG_SCRIPTS[0].code,
        values: { drive: 0.35, warmth: 2.5, air: 1.5 }
      },
      crossfade: {
        enabled: false,
        durationSec: 4.5,
        outgoingEffect: "CROSSFADE",
        incomingEffect: "CROSSFADE",
        beatMatch: "AUTO"
      }
    };
  }

  function biquadResponseDb(band, f, fs = 48000) {
    if (!band || band.enabled === false || Math.abs(band.gain) < 0.01) return 0;
    const f0 = Math.max(20, Math.min(fs * 0.45, Number(band.freq) || 1000));
    const q = Math.max(0.1, Math.min(20, Number(band.q) || OCTAVE_Q));
    const dbGain = Math.max(-24, Math.min(24, Number(band.gain) || 0));
    const A = Math.pow(10, dbGain / 40);
    const w0 = (2 * Math.PI * f0) / fs;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);

    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (band.type === "LSC") {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cosW0 + sq);
      b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
      b2 = A * (A + 1 - (A - 1) * cosW0 - sq);
      a0 = A + 1 + (A - 1) * cosW0 + sq;
      a1 = -2 * (A - 1 + (A + 1) * cosW0);
      a2 = A + 1 + (A - 1) * cosW0 - sq;
    } else if (band.type === "HSC") {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cosW0 + sq);
      b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
      b2 = A * (A + 1 + (A - 1) * cosW0 - sq);
      a0 = A + 1 - (A - 1) * cosW0 + sq;
      a1 = 2 * (A - 1 - (A + 1) * cosW0);
      a2 = A + 1 - (A - 1) * cosW0 - sq;
    } else {
      b0 = 1 + alpha * A;
      b1 = -2 * cosW0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosW0;
      a2 = 1 - alpha / A;
    }

    const w = (2 * Math.PI * f) / fs;
    const cw = Math.cos(w);
    const c2w = Math.cos(2 * w);
    const sw = Math.sin(w);
    const s2w = Math.sin(2 * w);

    const nr = (b0 + b1 * cw + b2 * c2w) / a0;
    const ni = (-b1 * sw - b2 * s2w) / a0;
    const dr = 1 + (a1 * cw + a2 * c2w) / a0;
    const di = (-a1 * sw - a2 * s2w) / a0;
    const magSq = Math.max(1e-12, (nr * nr + ni * ni) / Math.max(1e-12, dr * dr + di * di));
    return 10 * Math.log10(magSq);
  }

  function combinedEqResponseDb(eqState, f) {
    if (!eqState) return 0;
    let total = 0;
    for (const b of eqState.nodes || []) total += biquadResponseDb(b, f);
    if (eqState.correctionEnabled && eqState.correction?.filters?.length) {
      for (const b of eqState.correction.filters) total += biquadResponseDb(b, f);
    }
    return total;
  }

  function boostRoomDb(f) {
    return f <= 1000 ? 4.0 : 4.0 + 3.0 * Math.log2(f / 1000);
  }

  function computeAutoHeadroomDb(eqState) {
    if (!eqState) return 0;
    let over = 0;
    const steps = 80;
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);
    for (let i = 0; i <= steps; i++) {
      const f = Math.pow(10, minLog + ((maxLog - minLog) * i) / steps);
      const gain = combinedEqResponseDb(eqState, f);
      over = Math.max(over, gain - boostRoomDb(f));
    }
    return -over;
  }

  function createImpulseResponse(ctx, decaySec = 2.4, damping = 0.4) {
    const rate = ctx.sampleRate || 48000;
    const len = Math.max(2048, Math.floor(rate * Math.max(0.3, Math.min(6.5, decaySec))));
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      const dampAlpha = Math.max(0.05, Math.min(0.95, 1 - damping * 0.85));
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, 2.4) * (i < 420 ? i / 420 : 1);
        const white = Math.random() * 2 - 1;
        lp = lp + dampAlpha * (white - lp);
        data[i] = lp * env * 0.65;
      }
    }
    return buf;
  }

  function makeTubeCurve(drive) {
    const n = 2048;
    const curve = new Float32Array(n);
    const k = Math.max(0.001, drive * 3.8);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = drive <= 0.01 ? x : Math.tanh(x * (1 + k)) / Math.tanh(1 + k);
    }
    return curve;
  }

  function createAudioEngine() {
    const decks = [new Audio(), new Audio()];
    decks.forEach((d) => {
      d.crossOrigin = "anonymous";
      d.preload = "auto";
    });
    let activeIdx = 0;
    const activeDeck = () => decks[activeIdx];

    let ctx = null;
    let deckNodes = [];
    let mixBus = null;
    let eqPreampGain = null;
    let eqFilters = [];
    let bassFilter = null;
    let trebleFilter = null;
    let liveprogShaper = null;
    let liveprogLow = null;
    let liveprogHigh = null;
    let liveprogLpf = null;
    let liveprogDelayR = null;
    let reverbDry = null;
    let reverbWet = null;
    let reverbConvolver = null;
    let reverbKey = "";
    let widthSplitter = null;
    let widthMerger = null;
    let widthL2L = null;
    let widthR2L = null;
    let widthL2R = null;
    let widthR2R = null;
    let eightDPanner = null;
    let eightDFilter = null;
    let balancePanner = null;
    let compressor = null;
    let limiter = null;
    let normGain = null;
    let masterGain = null;
    let analyser = null;
    let analyserL = null;
    let analyserR = null;
    let echoDelay = null;
    let echoFeedback = null;
    let echoWet = null;

    const listeners = new Map();
    let volumeScalar = 0.85;
    let mutedState = false;
    let trackLoudnessDb = null;
    let labState = defaultAudioLabState();
    let normalizeEnabled = true;
    let autoAdvanceCb = null;
    let crossfadeTriggerCb = null;
    let silenceGapMs = 0;
    let pendingLoad = false;
    let crossfadeInProgress = false;
    let crossfadeTriggeredForSrc = "";
    let crossfadeFinishTimer = 0;
    let crossfadeStepTimers = [];
    let eightDPhase = 0;
    let eightDLastMs = performance.now();
    let eightDRafId = 0;
    let lufsShortBuf = [];

    const fftBuf = new Uint8Array(128);
    const waveBuf = new Uint8Array(256);
    const waveL = new Float32Array(256);
    const waveR = new Float32Array(256);

    function emit(name, detail) {
      const set = listeners.get(name);
      if (!set) return;
      for (const fn of set) {
        try {
          fn(detail);
        } catch (_) {}
      }
    }

    function ensureGraph() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();

        mixBus = ctx.createGain();
        eqPreampGain = ctx.createGain();
        bassFilter = ctx.createBiquadFilter();
        bassFilter.type = "lowshelf";
        bassFilter.frequency.value = 85;
        trebleFilter = ctx.createBiquadFilter();
        trebleFilter.type = "highshelf";
        trebleFilter.frequency.value = 9800;

        liveprogShaper = ctx.createWaveShaper();
        liveprogShaper.oversample = "2x";
        liveprogShaper.curve = makeTubeCurve(0);
        liveprogLow = ctx.createBiquadFilter();
        liveprogLow.type = "lowshelf";
        liveprogLow.frequency.value = 90;
        liveprogHigh = ctx.createBiquadFilter();
        liveprogHigh.type = "highshelf";
        liveprogHigh.frequency.value = 7200;
        liveprogLpf = ctx.createBiquadFilter();
        liveprogLpf.type = "lowpass";
        liveprogLpf.frequency.value = 20000;

        widthSplitter = ctx.createChannelSplitter(2);
        widthMerger = ctx.createChannelMerger(2);
        widthL2L = ctx.createGain();
        widthR2L = ctx.createGain();
        widthL2R = ctx.createGain();
        widthR2R = ctx.createGain();
        liveprogDelayR = ctx.createDelay(0.06);
        liveprogDelayR.delayTime.value = 0;

        reverbDry = ctx.createGain();
        reverbWet = ctx.createGain();
        reverbWet.gain.value = 0;
        reverbConvolver = ctx.createConvolver();
        reverbConvolver.buffer = createImpulseResponse(ctx, 2.4, 0.42);
        reverbKey = "2.4:0.42";

        echoDelay = ctx.createDelay(1.2);
        echoDelay.delayTime.value = 0.34;
        echoFeedback = ctx.createGain();
        echoFeedback.gain.value = 0.42;
        echoWet = ctx.createGain();
        echoWet.gain.value = 0;
        echoDelay.connect(echoFeedback);
        echoFeedback.connect(echoDelay);

        eightDPanner = ctx.createStereoPanner();
        eightDFilter = ctx.createBiquadFilter();
        eightDFilter.type = "peaking";
        eightDFilter.frequency.value = 3200;
        eightDFilter.Q.value = 0.8;
        balancePanner = ctx.createStereoPanner();

        compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.knee.value = 18;
        compressor.ratio.value = 1;
        compressor.attack.value = 0.015;
        compressor.release.value = 0.18;

        limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -1.2;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.06;

        normGain = ctx.createGain();
        masterGain = ctx.createGain();

        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.78;
        const meterSplit = ctx.createChannelSplitter(2);
        analyserL = ctx.createAnalyser();
        analyserR = ctx.createAnalyser();
        analyserL.fftSize = 256;
        analyserR.fftSize = 256;

        deckNodes = decks.map((el) => {
          const src = ctx.createMediaElementSource(el);
          const filter = ctx.createBiquadFilter();
          filter.type = "allpass";
          filter.frequency.value = 1000;
          const pan = ctx.createStereoPanner();
          const gain = ctx.createGain();
          gain.gain.value = 1;
          src.connect(filter);
          filter.connect(pan);
          pan.connect(gain);
          gain.connect(mixBus);
          return { src, filter, pan, gain };
        });

        mixBus.connect(eqPreampGain);

        bassFilter.connect(trebleFilter);
        trebleFilter.connect(liveprogShaper);
        liveprogShaper.connect(liveprogLow);
        liveprogLow.connect(liveprogHigh);
        liveprogHigh.connect(liveprogLpf);

        liveprogLpf.connect(widthSplitter);
        widthSplitter.connect(widthL2L, 0);
        widthSplitter.connect(widthL2R, 0);
        widthSplitter.connect(widthR2L, 1);
        widthSplitter.connect(widthR2R, 1);
        widthL2L.connect(widthMerger, 0, 0);
        widthR2L.connect(widthMerger, 0, 0);
        widthL2R.connect(liveprogDelayR);
        widthR2R.connect(liveprogDelayR);
        liveprogDelayR.connect(widthMerger, 0, 1);

        widthMerger.connect(reverbDry);
        widthMerger.connect(reverbConvolver);
        reverbConvolver.connect(reverbWet);
        widthMerger.connect(echoDelay);
        echoDelay.connect(echoWet);

        reverbDry.connect(eightDFilter);
        reverbWet.connect(eightDFilter);
        echoWet.connect(eightDFilter);

        eightDFilter.connect(eightDPanner);
        eightDPanner.connect(balancePanner);
        balancePanner.connect(compressor);
        compressor.connect(limiter);
        limiter.connect(normGain);
        normGain.connect(masterGain);
        masterGain.connect(analyser);
        masterGain.connect(meterSplit);
        meterSplit.connect(analyserL, 0);
        meterSplit.connect(analyserR, 1);
        analyser.connect(ctx.destination);

        rebuildEqChain();
        syncGraphParams();
        ensureEightDLoop();
      }
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return true;
    }

    function ensureEightDLoop() {
      if (eightDRafId || !ctx || !eightDPanner) return;
      if (!labState.fx?.eightDEnabled && Math.abs(eightDPanner.pan.value) <= 0.005) return;
      eightDLastMs = performance.now();
      const step = (now) => {
        const dt = Math.min(0.1, (now - eightDLastMs) / 1000);
        eightDLastMs = now;
        const fx = labState.fx || {};
        if (!ctx || !eightDPanner) {
          eightDRafId = 0;
          return;
        }
        if (fx.eightDEnabled) {
          if (!activeDeck().paused) {
            eightDPhase += dt * (fx.eightDSpeed || 0.14) * Math.PI * 2;
            const depth = Math.max(0.1, Math.min(1, fx.eightDDepth ?? 0.85));
            const pan = Math.sin(eightDPhase) * depth;
            const behind = Math.cos(eightDPhase);
            eightDPanner.pan.setTargetAtTime(pan, ctx.currentTime, 0.04);
            eightDFilter.gain.setTargetAtTime(behind < 0 ? behind * 3.5 : 0, ctx.currentTime, 0.06);
          }
          eightDRafId = requestAnimationFrame(step);
        } else if (Math.abs(eightDPanner.pan.value) > 0.005) {
          eightDPanner.pan.setTargetAtTime(0, ctx.currentTime, 0.12);
          eightDFilter.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
          eightDRafId = requestAnimationFrame(step);
        } else {
          eightDPanner.pan.setValueAtTime(0, ctx.currentTime);
          eightDFilter.gain.setValueAtTime(0, ctx.currentTime);
          eightDRafId = 0;
        }
      };
      eightDRafId = requestAnimationFrame(step);
    }

    function rebuildEqChain() {
      if (!ctx) return;
      try { eqPreampGain.disconnect(); } catch (_) {}
      for (const f of eqFilters) {
        try { f.disconnect(); } catch (_) {}
      }
      eqFilters = [];

      const eqCfg = labState.eq || {};
      const activeBands = [];
      if (eqCfg.enabled) {
        for (const n of eqCfg.nodes || []) {
          if (n && n.enabled !== false && Math.abs(n.gain || 0) >= 0.01) activeBands.push(n);
        }
        if (eqCfg.correctionEnabled && eqCfg.correction?.filters?.length) {
          for (const n of eqCfg.correction.filters) {
            if (n && n.enabled !== false && Math.abs(n.gain || 0) >= 0.01) activeBands.push(n);
          }
        }
      }

      let tail = eqPreampGain;
      for (const b of activeBands) {
        const node = ctx.createBiquadFilter();
        node.type = b.type === "LSC" ? "lowshelf" : b.type === "HSC" ? "highshelf" : "peaking";
        node.frequency.value = Math.max(20, Math.min(20000, b.freq || 1000));
        node.Q.value = Math.max(0.1, Math.min(18, b.q || OCTAVE_Q));
        node.gain.value = Math.max(-18, Math.min(18, b.gain || 0));
        tail.connect(node);
        eqFilters.push(node);
        tail = node;
      }
      tail.connect(bassFilter);
    }

    function syncGraphParams() {
      if (!ctx) return;
      const now = ctx.currentTime;
      const eqCfg = labState.eq || {};
      const fx = labState.fx || {};
      const lp = labState.liveprog || {};

      let preampDb = 0;
      if (eqCfg.enabled) {
        const headroom = eqCfg.autoPreamp
          ? computeAutoHeadroomDb(eqCfg)
          : eqCfg.correctionEnabled && eqCfg.correction
          ? eqCfg.correction.preamp || 0
          : 0;
        preampDb = (eqCfg.preamp || 0) + headroom;
      }
      eqPreampGain.gain.setTargetAtTime(Math.pow(10, Math.max(-24, Math.min(12, preampDb)) / 20), now, 0.03);

      bassFilter.gain.setTargetAtTime(Math.max(-12, Math.min(12, fx.bassBoostDb || 0)), now, 0.04);
      trebleFilter.gain.setTargetAtTime(Math.max(-12, Math.min(12, fx.trebleBoostDb || 0)), now, 0.04);

      if (lp.enabled) {
        const vals = lp.values || {};
        const drive = Number(vals.drive || 0);
        liveprogShaper.curve = makeTubeCurve(drive);
        const lowBoost = Number(vals.warmth ?? vals.subBoost ?? 0);
        liveprogLow.frequency.setTargetAtTime(Number(vals.freq || 90), now, 0.05);
        liveprogLow.gain.setTargetAtTime(Math.max(-12, Math.min(12, lowBoost)), now, 0.05);
        const hiBoost = Number(vals.air ?? vals.clarity ?? 0);
        liveprogHigh.gain.setTargetAtTime(Math.max(-12, Math.min(12, hiBoost)), now, 0.05);
        const cutoff = Number(vals.rolloff || 20000);
        liveprogLpf.frequency.setTargetAtTime(Math.max(1200, Math.min(20000, cutoff)), now, 0.05);
        const haasMs = Number(vals.delayMs || 0);
        liveprogDelayR.delayTime.setTargetAtTime(Math.max(0, Math.min(0.04, haasMs / 1000)), now, 0.04);
      } else {
        liveprogShaper.curve = makeTubeCurve(0);
        liveprogLow.gain.setTargetAtTime(0, now, 0.05);
        liveprogHigh.gain.setTargetAtTime(0, now, 0.05);
        liveprogLpf.frequency.setTargetAtTime(20000, now, 0.05);
        liveprogDelayR.delayTime.setTargetAtTime(0, now, 0.04);
      }

      const w = Math.max(0, Math.min(2.0, fx.stereoWidth ?? 1.0));
      const same = 0.5 * (1 + w);
      const cross = 0.5 * (1 - w);
      widthL2L.gain.setTargetAtTime(same, now, 0.03);
      widthR2R.gain.setTargetAtTime(same, now, 0.03);
      widthR2L.gain.setTargetAtTime(cross, now, 0.03);
      widthL2R.gain.setTargetAtTime(cross, now, 0.03);

      balancePanner.pan.setTargetAtTime(Math.max(-1, Math.min(1, fx.balance || 0)), now, 0.03);

      if (fx.reverbEnabled) {
        const preset = REVERB_PRESETS.find((p) => p.id === fx.reverbPreset) || REVERB_PRESETS[2];
        const decay = fx.reverbDecay ?? preset.decay;
        const damp = preset.damping;
        const key = `${decay.toFixed(1)}:${damp.toFixed(2)}`;
        if (key !== reverbKey) {
          reverbConvolver.buffer = createImpulseResponse(ctx, decay, damp);
          reverbKey = key;
        }
        const wet = Math.max(0, Math.min(0.85, fx.reverbWet ?? preset.wet));
        reverbWet.gain.setTargetAtTime(wet, now, 0.05);
        reverbDry.gain.setTargetAtTime(1 - wet * 0.45, now, 0.05);
      } else if (!crossfadeInProgress) {
        reverbWet.gain.setTargetAtTime(0, now, 0.06);
        reverbDry.gain.setTargetAtTime(1, now, 0.06);
      }

      compressor.ratio.setTargetAtTime(fx.compressorEnabled ? 4.2 : 1, now, 0.05);
      compressor.threshold.setTargetAtTime(fx.compressorEnabled ? -18 : 0, now, 0.05);
      limiter.ratio.setTargetAtTime(fx.limiterEnabled !== false ? 20 : 1, now, 0.05);

      const speed = Math.max(0.5, Math.min(2.0, fx.speed || 1.0));
      decks.forEach((d) => {
        if (!crossfadeInProgress) d.playbackRate = speed;
        try {
          d.preservesPitch = fx.preservePitch !== false;
          d.webkitPreservesPitch = fx.preservePitch !== false;
        } catch (_) {}
      });

      let normLinear = 1.0;
      if (normalizeEnabled && trackLoudnessDb != null) {
        normLinear = Math.min(1.4, Math.max(0.18, Math.pow(10, -trackLoudnessDb / 20)));
      }
      normGain.gain.setTargetAtTime(normLinear, now, 0.05);

      syncMasterVolumeGain();
      ensureEightDLoop();
    }

    function effectiveVolume() {
      if (mutedState) return 0;
      return Math.max(0, Math.min(1, volumeScalar));
    }

    function syncMasterVolumeGain() {
      const vol = effectiveVolume();
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.025);
        decks.forEach((d) => { d.volume = 1; });
      } else {
        decks.forEach((d) => { d.volume = vol; });
      }
    }

    function skipSilentStretch() {
      const d = activeDeck();
      if (!analyser || d.paused) return;
      analyser.getByteTimeDomainData(waveBuf);
      let peak = 0;
      for (let i = 0; i < waveBuf.length; i++) {
        const v = Math.abs(waveBuf[i] - 128) / 128;
        if (v > peak) peak = v;
      }
      if (peak < 0.008 && d.currentTime > 1.5 && d.duration - d.currentTime > 2.5) {
        silenceGapMs += 250;
        if (silenceGapMs > 900) {
          d.currentTime = Math.min(d.duration - 0.5, d.currentTime + 0.65);
        }
      } else {
        silenceGapMs = 0;
      }
    }

    function resetDeckNode(idx) {
      if (!ctx || !deckNodes[idx]) return;
      const n = deckNodes[idx];
      const now = ctx.currentTime;
      n.filter.type = "allpass";
      n.filter.frequency.cancelScheduledValues(now);
      n.filter.frequency.setValueAtTime(1000, now);
      n.filter.Q.setValueAtTime(1, now);
      n.pan.pan.cancelScheduledValues(now);
      n.pan.pan.setValueAtTime(0, now);
      n.gain.gain.cancelScheduledValues(now);
      n.gain.gain.setValueAtTime(1, now);
      decks[idx].playbackRate = Math.max(0.5, Math.min(2.0, labState.fx?.speed || 1.0));
    }

    function bindDeckEvents(idx) {
      const d = decks[idx];
      d.addEventListener("timeupdate", () => {
        if (idx !== activeIdx || pendingLoad) return;
        const cur = d.currentTime || 0;
        const dur = isFinite(d.duration) ? d.duration : 0;
        emit("timeupdate", { currentTime: cur, duration: dur });
        if (window.MochyAppSettings?.skipSilence) skipSilentStretch();

        const cf = labState.crossfade || {};
        if (
          cf.enabled &&
          !crossfadeInProgress &&
          dur > 14 &&
          cur > 4 &&
          dur - cur <= Math.max(1.5, Math.min(12, cf.durationSec || 4.5)) &&
          crossfadeTriggeredForSrc !== d.src
        ) {
          crossfadeTriggeredForSrc = d.src;
          crossfadeTriggerCb?.();
        }
      });
      d.addEventListener("loadedmetadata", () => {
        if (idx === activeIdx && !pendingLoad) {
          emit("timeupdate", { currentTime: d.currentTime || 0, duration: isFinite(d.duration) ? d.duration : 0 });
        }
      });
      d.addEventListener("durationchange", () => {
        if (idx === activeIdx && !pendingLoad) {
          emit("timeupdate", { currentTime: d.currentTime || 0, duration: isFinite(d.duration) ? d.duration : 0 });
        }
      });
      d.addEventListener("play", () => {
        if (idx === activeIdx && !pendingLoad) emit("play");
      });
      d.addEventListener("pause", () => {
        if (idx === activeIdx && !crossfadeInProgress) emit("pause");
      });
      d.addEventListener("ended", () => {
        if (idx === activeIdx && !pendingLoad && !crossfadeInProgress) autoAdvanceCb?.();
      });
      d.addEventListener("error", () => {
        if (idx === activeIdx && !pendingLoad) emit("error", d.error);
      });
    }
    bindDeckEvents(0);
    bindDeckEvents(1);

    function clearCrossfadeTimers() {
      if (crossfadeFinishTimer) {
        clearTimeout(crossfadeFinishTimer);
        crossfadeFinishTimer = 0;
      }
      if (crossfadeStepTimers.length) {
        for (const id of crossfadeStepTimers) clearTimeout(id);
        crossfadeStepTimers = [];
      }
    }

    function prepareLoad() {
      clearCrossfadeTimers();
      pendingLoad = true;
      silenceGapMs = 0;
      if (crossfadeInProgress) {
        crossfadeInProgress = false;
        resetDeckNode(0);
        resetDeckNode(1);
        if (ctx && echoWet) echoWet.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      }
      decks.forEach((d) => d.pause());
    }

    async function loadUrl(url, { autoPlay = true, loudnessDb = null, crossfade = false } = {}) {
      ensureGraph();
      clearCrossfadeTimers();
      const cf = labState.crossfade || {};
      const outDeck = decks[activeIdx];
      const canCrossfade = crossfade && cf.enabled && ctx && !outDeck.paused && outDeck.src;

      if (canCrossfade) {
        const outIdx = activeIdx;
        const inIdx = 1 - activeIdx;
        const inDeck = decks[inIdx];
        const outNode = deckNodes[outIdx];
        const inNode = deckNodes[inIdx];
        const dur = Math.max(1.2, Math.min(12, cf.durationSec || 4.5));
        const outFx = cf.outgoingEffect || "CROSSFADE";
        const inFx = cf.incomingEffect || "CROSSFADE";

        crossfadeInProgress = true;
        crossfadeTriggeredForSrc = "";
        activeIdx = inIdx;
        trackLoudnessDb = loudnessDb;
        resetDeckNode(inIdx);
        syncGraphParams();

        const now = ctx.currentTime;
        inNode.gain.gain.cancelScheduledValues(now);
        inNode.gain.gain.setValueAtTime(0.001, now);
        inNode.gain.gain.linearRampToValueAtTime(1.0, now + dur);

        outNode.gain.gain.cancelScheduledValues(now);
        outNode.gain.gain.setValueAtTime(1.0, now);
        outNode.gain.gain.linearRampToValueAtTime(0.0001, now + dur);

        if (outFx === "LOW_PASS" || outFx === "DAMPEN") {
          outNode.filter.type = "lowpass";
          outNode.filter.frequency.setValueAtTime(16000, now);
          outNode.filter.frequency.exponentialRampToValueAtTime(outFx === "DAMPEN" ? 420 : 240, now + dur);
        } else if (outFx === "HIGH_PASS") {
          outNode.filter.type = "highpass";
          outNode.filter.frequency.setValueAtTime(40, now);
          outNode.filter.frequency.exponentialRampToValueAtTime(2600, now + dur);
        } else if (outFx === "LOFI_MELT") {
          outNode.filter.type = "bandpass";
          outNode.filter.Q.setValueAtTime(1.6, now);
          outNode.filter.frequency.setValueAtTime(2400, now);
          outNode.filter.frequency.exponentialRampToValueAtTime(780, now + dur);
        } else if (outFx === "PHASER") {
          outNode.filter.type = "notch";
          outNode.filter.Q.setValueAtTime(5, now);
          outNode.filter.frequency.setValueAtTime(300, now);
          outNode.filter.frequency.exponentialRampToValueAtTime(4200, now + dur);
        } else if (outFx === "REVERB") {
          reverbWet.gain.setTargetAtTime(0.65, now, 0.3);
        } else if (outFx === "ECHO" || outFx === "DUB_ECHO") {
          echoDelay.delayTime.setValueAtTime(outFx === "DUB_ECHO" ? 0.42 : 0.28, now);
          echoWet.gain.setTargetAtTime(0.55, now, 0.2);
        } else if (outFx === "ORBIT") {
          outNode.pan.pan.setValueAtTime(-0.9, now);
          outNode.pan.pan.linearRampToValueAtTime(0.9, now + dur * 0.5);
          outNode.pan.pan.linearRampToValueAtTime(-0.9, now + dur);
        } else if (outFx === "TAPE_STOP" || outFx === "BACKSPIN") {
          const steps = 16;
          for (let i = 1; i <= steps; i++) {
            const tid = setTimeout(() => {
              try {
                outDeck.playbackRate = outFx === "TAPE_STOP"
                  ? Math.max(0.25, 1 - (i / steps) * 0.75)
                  : Math.min(2.6, 1 + (i / steps) * 1.4);
              } catch (_) {}
            }, (dur * 1000 * i) / steps);
            crossfadeStepTimers.push(tid);
          }
        } else if (outFx === "STUTTER_GATE") {
          for (let i = 0; i < 12; i++) {
            const t = now + (dur * i) / 12;
            outNode.gain.gain.setValueAtTime(i % 2 === 0 ? Math.max(0.1, 1 - i / 12) : 0.05, t);
          }
        }

        if (inFx === "LOW_PASS") {
          inNode.filter.type = "lowpass";
          inNode.filter.frequency.setValueAtTime(320, now);
          inNode.filter.frequency.exponentialRampToValueAtTime(18000, now + dur);
        } else if (inFx === "HIGH_PASS") {
          inNode.filter.type = "highpass";
          inNode.filter.frequency.setValueAtTime(1800, now);
          inNode.filter.frequency.exponentialRampToValueAtTime(24, now + dur);
        }

        emit("mixit", { active: true, outgoingEffect: outFx, incomingEffect: inFx, durationSec: dur });

        pendingLoad = false;
        inDeck.src = url;
        if (autoPlay) await inDeck.play();

        crossfadeFinishTimer = setTimeout(() => {
          crossfadeFinishTimer = 0;
          crossfadeStepTimers = [];
          outDeck.pause();
          outDeck.currentTime = 0;
          resetDeckNode(outIdx);
          resetDeckNode(inIdx);
          echoWet.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
          crossfadeInProgress = false;
          syncGraphParams();
          emit("mixit", { active: false });
        }, dur * 1000 + 180);
        return;
      }

      decks.forEach((d) => d.pause());
      resetDeckNode(0);
      resetDeckNode(1);
      if (ctx && echoWet) echoWet.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      crossfadeInProgress = false;
      trackLoudnessDb = loudnessDb;
      syncGraphParams();
      silenceGapMs = 0;
      crossfadeTriggeredForSrc = "";
      pendingLoad = false;
      activeDeck().src = url;
      if (autoPlay) await activeDeck().play();
    }

    function play() {
      ensureGraph();
      pendingLoad = false;
      return activeDeck().play();
    }

    function pause() {
      decks.forEach((d) => d.pause());
    }

    function getAudioMetrics() {
      if (!analyser || !analyserL || !analyserR || activeDeck().paused) {
        fftBuf.fill(0);
        return {
          peakL: -60,
          peakR: -60,
          rmsL: -60,
          rmsR: -60,
          lufsMomentary: -60,
          lufsShortTerm: -60,
          truePeakDb: -60,
          fft: fftBuf,
          waveform: waveBuf,
          energy: 0
        };
      }
      analyser.getByteFrequencyData(fftBuf);
      analyser.getByteTimeDomainData(waveBuf);
      analyserL.getFloatTimeDomainData(waveL);
      analyserR.getFloatTimeDomainData(waveR);

      let pL = 0, pR = 0, sL = 0, sR = 0;
      for (let i = 0; i < waveL.length; i++) {
        const aL = Math.abs(waveL[i]);
        const aR = Math.abs(waveR[i]);
        if (aL > pL) pL = aL;
        if (aR > pR) pR = aR;
        sL += waveL[i] * waveL[i];
        sR += waveR[i] * waveR[i];
      }
      const rmsLlin = Math.sqrt(sL / waveL.length);
      const rmsRlin = Math.sqrt(sR / waveR.length);
      const toDb = (v) => (v > 0.0001 ? Math.max(-60, 20 * Math.log10(v)) : -60);
      const peakL = toDb(pL);
      const peakR = toDb(pR);
      const rmsL = toDb(rmsLlin);
      const rmsR = toDb(rmsRlin);
      const lufsMomentary = toDb(Math.sqrt((rmsLlin * rmsLlin + rmsRlin * rmsRlin) * 0.5)) - 0.691;
      lufsShortBuf.push(lufsMomentary);
      if (lufsShortBuf.length > 45) lufsShortBuf.shift();
      const lufsShortTerm = lufsShortBuf.reduce((a, b) => a + b, 0) / lufsShortBuf.length;

      let bassSum = 0;
      for (let i = 0; i < 12; i++) bassSum += fftBuf[i];
      const energy = bassSum / (12 * 255);

      return {
        peakL,
        peakR,
        rmsL,
        rmsR,
        lufsMomentary,
        lufsShortTerm,
        truePeakDb: Math.max(peakL, peakR),
        fft: fftBuf,
        waveform: waveBuf,
        energy
      };
    }

    return {
      addEventListener(name, fn) {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name).add(fn);
      },
      onAutoAdvance(fn) {
        autoAdvanceCb = fn;
      },
      onCrossfadeTrigger(fn) {
        crossfadeTriggerCb = fn;
      },
      ensureContext() {
        ensureGraph();
        return ctx;
      },
      updateLabState(nextLab, { normalize = true, loudnessDb } = {}) {
        labState = { ...defaultAudioLabState(), ...(nextLab || {}) };
        normalizeEnabled = !!normalize;
        if (loudnessDb !== undefined) trackLoudnessDb = loudnessDb;
        if (ctx) {
          rebuildEqChain();
          syncGraphParams();
        }
      },
      setLoudnessDb(db) {
        trackLoudnessDb = db;
        syncGraphParams();
      },
      setVolume(v, muted) {
        volumeScalar = v;
        if (typeof muted === "boolean") mutedState = muted;
        syncMasterVolumeGain();
      },
      getAudioMetrics,
      prepareLoad,
      loadUrl,
      play,
      pause,
      get currentTime() {
        return pendingLoad ? 0 : activeDeck().currentTime || 0;
      },
      set currentTime(val) {
        try { activeDeck().currentTime = val; } catch (_) {}
      },
      get duration() {
        const d = activeDeck();
        return !pendingLoad && isFinite(d.duration) ? d.duration : 0;
      },
      get paused() {
        return activeDeck().paused;
      },
      get src() {
        return pendingLoad ? "" : activeDeck().src;
      },
      get volume() {
        return volumeScalar;
      },
      set volume(v) {
        volumeScalar = v;
        syncMasterVolumeGain();
      }
    };
  }

  window.MochyAudioFX = {
    EQ_FREQUENCIES,
    EQ_PRESETS,
    BUILTIN_AUTOEQ_MODELS,
    REVERB_PRESETS,
    MIXIT_EFFECTS,
    LIVEPROG_SCRIPTS,
    parseLiveprogScript,
    flatNodes,
    defaultAudioLabState,
    biquadResponseDb,
    combinedEqResponseDb,
    computeAutoHeadroomDb,
    createAudioEngine
  };
})();
