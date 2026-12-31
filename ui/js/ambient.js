(() => {
  "use strict";

  const VS = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

  // Port of ryukeicii/Mochy-Desktop warp.agsl (1.6x zoom + sin/cos liquid warp + 22% shade)
  // with smooth crossfade between covers and palette-mesh fallback before artwork loads.
  const FS = `
precision highp float;
uniform vec2 u_size;
uniform float u_time;
uniform vec3 u_deep;
uniform vec3 u_left;
uniform vec3 u_right;
uniform vec3 u_accent;
uniform float u_scale;
uniform sampler2D u_texPrev;
uniform sampler2D u_texCurr;
uniform float u_hasCover;
uniform float u_mix;

const float WARP_ZOOM = 1.6;
const float WARP_SHADE = 0.22;

vec3 paletteMesh(vec2 position, vec2 uv) {
  float aspect = u_size.y / max(u_size.x, 1.0);
  vec2 p = vec2(uv.x, uv.y * aspect);
  float w = 6.2831853 / 50.0;
  float t = u_time;

  vec2 a = vec2(0.22 + 0.16 * sin(t * w + 0.4), (0.38 + 0.10 * cos(t * w * 2.0)) * aspect);
  vec2 b = vec2(0.80 + 0.14 * cos(t * w + 1.3), (0.42 + 0.12 * sin(t * w * 2.0 + 0.7)) * aspect);
  vec2 c = vec2(0.48 + 0.24 * cos(t * w * 3.0 + 2.1), (0.92 + 0.06 * sin(t * w + 1.9)) * aspect);
  vec2 d = vec2(0.62 + 0.22 * sin(t * w * 2.0 + 3.4), (0.70 + 0.12 * cos(t * w * 3.0 + 0.4)) * aspect);

  vec2 da = p - a; vec2 db = p - b; vec2 dc = p - c; vec2 dd = p - d;
  float wa = exp(-dot(da, da) * 3.2);
  float wb = exp(-dot(db, db) * 3.2);
  float wc = exp(-dot(dc, dc) * 2.4);
  float wd = exp(-dot(dd, dd) * 4.0) * 0.8;
  float sum = wa + wb + wc + wd + 0.0001;
  vec3 col = (u_left * wa + u_right * wb + u_deep * wc + u_accent * wd) / sum;
  col *= 1.0 - 0.16 * smoothstep(0.6, 1.0, uv.y);
  return col;
}

vec3 sampleWarpCover(vec2 uv) {
  vec2 centre = vec2(0.5);
  vec2 p = centre + (uv - centre) / WARP_ZOOM;
  float t = u_time * 0.5;

  vec2 warpOffset = vec2(
    sin(p.y * 3.0 + t) * 0.05 + cos(p.x * 2.0 - t * 0.6) * 0.04,
    cos(p.x * 3.0 + t * 0.7) * 0.05 + sin(p.y * 2.5 + t * 0.9) * 0.04
  );

  vec2 suv = clamp(p + warpOffset, vec2(0.004), vec2(0.996));
  vec3 prevCol = texture2D(u_texPrev, suv).rgb;
  vec3 currCol = texture2D(u_texCurr, suv).rgb;
  vec3 col = mix(prevCol, currCol, u_mix);
  col *= (1.0 - WARP_SHADE);
  // Subtle bottom & radial vignette so white lyrics and controls always stay crisp
  col *= 1.0 - 0.14 * smoothstep(0.58, 1.0, uv.y);
  return col;
}

void main() {
  vec2 position = vec2(gl_FragCoord.x, u_size.y - gl_FragCoord.y);
  vec2 uv = position / max(u_size, vec2(1.0));

  vec3 col = paletteMesh(position, uv);
  if (u_hasCover > 0.001) {
    vec3 coverCol = sampleWarpCover(uv);
    col = mix(col, coverCol, clamp(u_hasCover, 0.0, 1.0));
  }

  float grain = fract(sin(dot(position * u_scale, vec2(12.9898, 78.233))) * 43758.5453);
  col += (grain - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

  const SCALE = 0.5;
  const FRAME_MS = 1000 / 30;
  const SOFT_PX = 48;
  const SOFT_BLUR = 2.5;
  const TEX_SIZE = 256;
  const FADE_MS = 650;

  function createTexture(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([20, 20, 22, 255])
    );
    return tex;
  }

  // Soft-blur cover artwork matching Mochy-Desktop (SOFT_PX=48, SOFT_BLUR=2.5)
  // then render onto a 256x256 canvas with slight edge bleed to prevent dark borders.
  function buildSoftCoverCanvas(img) {
    const small = document.createElement("canvas");
    small.width = SOFT_PX;
    small.height = SOFT_PX;
    const sctx = small.getContext("2d");
    if (!sctx) return null;
    const pad = 6;
    const sw = img.naturalWidth || img.width || SOFT_PX;
    const sh = img.naturalHeight || img.height || SOFT_PX;
    const side = Math.min(sw, sh);
    const sx = (sw - side) * 0.5;
    const sy = (sh - side) * 0.5;
    // Draw sharp base first so blurred edges never blend with transparent black
    sctx.drawImage(img, sx, sy, side, side, 0, 0, SOFT_PX, SOFT_PX);
    sctx.filter = `blur(${SOFT_BLUR}px)`;
    sctx.drawImage(img, sx, sy, side, side, -pad, -pad, SOFT_PX + pad * 2, SOFT_PX + pad * 2);
    sctx.filter = "none";

    const out = document.createElement("canvas");
    out.width = TEX_SIZE;
    out.height = TEX_SIZE;
    const octx = out.getContext("2d");
    if (!octx) return small;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(small, 0, 0, TEX_SIZE, TEX_SIZE);
    return out;
  }

  class Ambient {
    constructor(canvas) {
      this.canvas = canvas;
      this.gl = canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power"
      });
      this.current = [
        [0.055, 0.055, 0.065],
        [0.075, 0.075, 0.088],
        [0.06, 0.06, 0.072],
        [0.08, 0.08, 0.095]
      ];
      this.target = this.current.map((c) => c.slice());
      this.last = 0;
      this.animated = true;
      this.efficient = false;
      this.coverUrl = "";
      this.coverReqId = 0;
      this.hasCover = 0;
      this.targetHasCover = 0;
      this.mix = 1;
      this.mixStart = 0;
      this.hasLoadedAnyCover = false;
      this.lastCoverCanvas = null;

      if (!this.gl) return;
      const gl = this.gl;
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        this.gl = null;
        return;
      }
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "a_pos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      this.texPrev = createTexture(gl);
      this.texCurr = createTexture(gl);

      const u = (n) => gl.getUniformLocation(prog, n);
      this.u = {
        size: u("u_size"),
        time: u("u_time"),
        deep: u("u_deep"),
        left: u("u_left"),
        right: u("u_right"),
        accent: u("u_accent"),
        scale: u("u_scale"),
        texPrev: u("u_texPrev"),
        texCurr: u("u_texCurr"),
        hasCover: u("u_hasCover"),
        mix: u("u_mix")
      };
      gl.uniform1i(this.u.texPrev, 0);
      gl.uniform1i(this.u.texCurr, 1);
      this.started = performance.now();
    }

    setPalette(stops, immediate = false) {
      if (!stops || stops.length < 4) return;
      this.target = [
        stops[2].map((c) => c * 0.72),
        stops[0].slice(),
        stops[1].slice(),
        stops[3].slice()
      ];
      if (immediate) {
        this.current = this.target.map((c) => c.slice());
      }
    }

    _uploadCoverCanvas(softCanvas, immediate) {
      const gl = this.gl;
      if (!gl || !softCanvas) return;
      try {
        if (this.hasLoadedAnyCover && !immediate && this.lastCoverCanvas) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, this.texPrev);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.lastCoverCanvas);

          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.texCurr);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, softCanvas);

          this.mix = 0;
          this.mixStart = performance.now();
        } else {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, this.texPrev);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, softCanvas);

          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.texCurr);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, softCanvas);

          this.mix = 1;
        }
        this.lastCoverCanvas = softCanvas;
        this.hasLoadedAnyCover = true;
        this.targetHasCover = 1;
        if (immediate) this.hasCover = 1;
        this.render(performance.now(), true);
      } catch (_) {
        // Ignore tainted-canvas or lost-context errors and fall back to palette mesh
      }
    }

    setCover(url, immediate = false) {
      if (!this.gl) return;
      const clean = (url || "").trim();
      if (!clean) {
        this.coverUrl = "";
        this.targetHasCover = 0;
        if (immediate) this.hasCover = 0;
        return;
      }
      if (clean === this.coverUrl && this.hasLoadedAnyCover) return;
      this.coverUrl = clean;
      const reqId = ++this.coverReqId;

      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        if (!this.gl || reqId !== this.coverReqId) return;
        const soft = buildSoftCoverCanvas(img);
        if (soft) this._uploadCoverCanvas(soft, immediate);
      };
      img.onerror = () => {
        if (reqId === this.coverReqId && !this.hasLoadedAnyCover) {
          this.targetHasCover = 0;
        }
      };
      img.src = clean;
    }

    render(now, force) {
      const gl = this.gl;
      if (!gl) return;
      const frameMs = this.efficient ? 1000 / 16 : FRAME_MS;
      if (!force && (document.hidden || now - this.last < frameMs)) return;
      const dt = Math.min(200, now - (this.last || now));
      this.last = now;
      const canvas = this.canvas;
      const scale = this.efficient ? 0.3 : SCALE;
      const w = Math.max(1, Math.round(canvas.clientWidth * scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * scale));
      const resized = canvas.width !== w || canvas.height !== h;
      if (resized) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }

      const k = 1 - Math.exp(-dt / 380);
      let drift = 0;
      for (let i = 0; i < 4; i++) {
        for (let c = 0; c < 3; c++) {
          const gap = this.target[i][c] - this.current[i][c];
          this.current[i][c] += gap * k;
          drift = Math.max(drift, Math.abs(gap));
        }
      }

      const coverGap = this.targetHasCover - this.hasCover;
      if (Math.abs(coverGap) > 0.001) {
        this.hasCover += coverGap * (1 - Math.exp(-dt / 260));
        drift = Math.max(drift, Math.abs(coverGap));
      } else {
        this.hasCover = this.targetHasCover;
      }

      if (this.mix < 1) {
        const p = Math.min(1, Math.max(0, (now - this.mixStart) / FADE_MS));
        this.mix = p * p * (3 - 2 * p);
        drift = Math.max(drift, 1 - this.mix);
      }

      if (!force && !this.animated && !resized && drift < 0.0006) return;
      const t = this.animated ? (now - this.started) / 1000 : 0.0;

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texPrev);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texCurr);

      gl.uniform2f(this.u.size, w, h);
      gl.uniform1f(this.u.time, t);
      gl.uniform1f(this.u.scale, 1 / SCALE);
      gl.uniform3fv(this.u.deep, this.current[0]);
      gl.uniform3fv(this.u.left, this.current[1]);
      gl.uniform3fv(this.u.right, this.current[2]);
      gl.uniform3fv(this.u.accent, this.current[3]);
      gl.uniform1f(this.u.hasCover, this.hasCover);
      gl.uniform1f(this.u.mix, this.mix);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    dispose() {
      const gl = this.gl;
      this.gl = null;
      this.lastCoverCanvas = null;
      if (gl) {
        if (this.texPrev) gl.deleteTexture(this.texPrev);
        if (this.texCurr) gl.deleteTexture(this.texCurr);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    }
  }

  window.MochyAmbient = Ambient;
})();
