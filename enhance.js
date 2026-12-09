/* Story Time - "Enhance voice": a studio treatment for a recording, done on the phone before publishing
 * (like CapCut's voice enhance):
 *   1. AI noise removal (RNNoise, vendor/rnnoise.js), blended with a little of the original so the voice
 *      keeps its natural air and never sounds watery or metallic
 *   2. Warm broadcast EQ: rumble out, close-mic warmth (proximity), body kept, harshness at 3-5 kHz
 *      softened, a silky (rolled-off) top instead of a crispy one
 *   3. A de-esser that only turns "s" sounds down when they're loud
 *   4. Gentle, slow-attack compression, so consonants, breaths and clicks aren't snapped forward
 *   4. Loudness to podcast level (-16 LUFS) with a peak limiter
 *   5. Saved as a high-quality Opus/WebM file (or WAV where the phone can't encode)
 *
 *   const { blob, report } = await Enhance.run(recording, (step, fraction) => ...);
 */
'use strict';
(function () {
  const RATE = 48000;
  let rnnoise = null, muxerLoaded = null;

  function loadScript(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error(`Couldn't load ${src}`)); document.head.append(s); });
  }
  async function decode(blob) {
    const buf = await blob.arrayBuffer();
    const ctx = new OfflineAudioContext(1, RATE, RATE); // decodeAudioData resamples to 48 kHz
    const audio = await ctx.decodeAudioData(buf);
    const out = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) { const d = audio.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / audio.numberOfChannels; }
    return out;
  }

  /** 1. AI noise removal, split across several cores (each part starts 1 s early so the AI settles in). */
  async function denoise(x, onProgress, keep = 0.22) {
    const wet = await denoiseAI(x, onProgress);
    // Keep a little of the original under the cleaned voice: natural air, no watery "AI" tails.
    // (About -13 dB of the room noise remains, which reads as a quiet, real room rather than a gate.)
    for (let i = 0; i < wet.length; i++) wet[i] = wet[i] * (1 - keep) + x[i] * keep;
    return wet;
  }
  async function denoiseAI(x, onProgress) {
    const parts = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1, Math.ceil(x.length / (RATE * 20))));
    if (parts > 1 && window.Worker) {
      try { return await denoiseParallel(x, parts, onProgress); } catch { /* fall back to one core */ }
    }
    return denoiseOne(x, onProgress);
  }
  async function denoiseParallel(x, parts, onProgress) {
    const WARM = RATE, size = Math.ceil(x.length / parts), out = new Float32Array(x.length), prog = new Array(parts).fill(0);
    const rnnoiseUrl = new URL('vendor/rnnoise.js', document.baseURI).href, workerUrl = new URL('denoise-worker.js', document.baseURI).href;
    await Promise.all(Array.from({ length: parts }, (_, k) => new Promise((ok, no) => {
      const start = k * size, from = Math.max(0, start - WARM), end = Math.min(x.length, start + size);
      const w = new Worker(workerUrl, { type: 'module' });
      w.onmessage = (e) => {
        if (e.data.progress != null) { prog[k] = e.data.progress; if (onProgress) onProgress(prog.reduce((a, b) => a + b, 0) / parts); return; }
        w.terminate();
        if (e.data.error) return no(new Error(e.data.error));
        out.set(e.data.out.subarray(0, end - start), start); ok();
      };
      w.onerror = (e) => { w.terminate(); no(new Error(e.message || 'worker failed')); };
      const piece = x.slice(from, end);
      w.postMessage({ x: piece, warm: start - from, rnnoiseUrl }, [piece.buffer]);
    })));
    return out;
  }
  async function denoiseOne(x, onProgress) {
    if (!rnnoise) rnnoise = await (await import('./vendor/rnnoise.js')).Rnnoise.load();
    const st = rnnoise.createDenoiseState(), N = rnnoise.frameSize, out = new Float32Array(x.length), frame = new Float32Array(N);
    try {
      for (let i = 0; i + N <= x.length; i += N) {
        for (let k = 0; k < N; k++) frame[k] = x[i + k] * 32768;
        st.processFrame(frame);
        for (let k = 0; k < N; k++) out[i + k] = frame[k] / 32768;
        if (onProgress && (i / N) % 500 === 0) { onProgress(i / x.length); await new Promise((r) => setTimeout(r)); }
      }
    } finally { st.destroy(); }
    // RNNoise delays the sound by two frames (one frame plus its look-ahead): line it back up exactly,
    // which matters because the original is blended back in underneath.
    out.copyWithin(0, 2 * N); out.fill(0, out.length - 2 * N);
    return out;
  }

  /** 2 + 3. EQ and compression, rendered faster than real time. */
  async function studio(x) {
    // Warm and velvety (a deep voice close to the mic), not crispy: no presence or air boosts.
    const ctx = new OfflineAudioContext(1, x.length, RATE);
    const buf = ctx.createBuffer(1, x.length, RATE); buf.copyToChannel(x, 0);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = (type, freq, gain = 0, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.gain.value = gain; b.Q.value = q; return b; };
    const chain = [
      f('highpass', 70, 0, 0.7),          // sub rumble, handling noise
      f('peaking', 140, 2.5, 0.6),        // warmth: proximity-effect fullness, wide
      f('peaking', 300, -1, 1.2),         // the slightest de-box, keeping the body
      f('peaking', 4000, -3, 0.9),        // harsh presence (t, k, p snapping)
      f('highshelf', 10000, -3),          // silky top, not crispy
    ];
    // Slow attack (25 ms) so the start of each word stays natural; 3:1, 100 ms release.
    const c1 = ctx.createDynamicsCompressor(); c1.threshold.value = -24; c1.knee.value = 10; c1.ratio.value = 3; c1.attack.value = 0.025; c1.release.value = 0.1;
    let node = src;
    for (const n of [...chain, c1]) { node.connect(n); node = n; }
    node.connect(ctx.destination);
    src.start();
    return (await ctx.startRendering()).getChannelData(0);
  }

  /** 3. De-esser: find the "s" band (5.5-8 kHz) and turn just that band down while it's loud. */
  async function deEss(x) {
    const ctx = new OfflineAudioContext(1, x.length, RATE);
    const buf = ctx.createBuffer(1, x.length, RATE); buf.copyToChannel(x, 0);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6600; bp.Q.value = 1.1;
    src.connect(bp).connect(ctx.destination); src.start();
    const band = (await ctx.startRendering()).getChannelData(0);
    // Voice level (for a threshold relative to it) and the band's envelope.
    let sum = 0; for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
    const voice = Math.sqrt(sum / Math.max(1, x.length)) || 1e-4;
    const thr = voice * 0.35, att = Math.exp(-1 / (RATE * 0.001)), rel = Math.exp(-1 / (RATE * 0.06));
    const out = new Float32Array(x.length);
    let env = 0;
    for (let i = 0; i < x.length; i++) {
      const a = Math.abs(band[i]);
      env = a > env ? a + (env - a) * att : a + (env - a) * rel;
      // Above the threshold, reduce the band 3:1, at most about 8 dB.
      const g = env > thr ? Math.max(0.4, Math.pow(thr / env, 2 / 3)) : 1;
      out[i] = x[i] - band[i] * (1 - g);
      if ((i & 0x3ffff) === 0) await new Promise((r) => setTimeout(r));
    }
    return out;
  }

  /** Integrated loudness (LUFS, simplified BS.1770: K-weighting, 400 ms blocks, gating). */
  async function lufs(x) {
    const ctx = new OfflineAudioContext(1, x.length, RATE);
    const buf = ctx.createBuffer(1, x.length, RATE); buf.copyToChannel(x, 0);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 1681; shelf.gain.value = 4;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = 0.5;
    src.connect(shelf).connect(hp).connect(ctx.destination); src.start();
    const k = (await ctx.startRendering()).getChannelData(0);
    const block = RATE * 0.4, hop = RATE * 0.1, ms = [];
    for (let i = 0; i + block <= k.length; i += hop) { let s = 0; for (let j = i; j < i + block; j++) s += k[j] * k[j]; ms.push(s / block); }
    const L = (m) => -0.691 + 10 * Math.log10(m || 1e-12);
    let gated = ms.filter((m) => L(m) > -70);
    if (!gated.length) return -70;
    const rel = L(gated.reduce((a, b) => a + b, 0) / gated.length) - 10;
    gated = gated.filter((m) => L(m) > rel);
    return L(gated.reduce((a, b) => a + b, 0) / gated.length);
  }

  /** 4. To -16 LUFS, then a look-ahead limiter at -1 dB so nothing clips. */
  async function loudness(x, measured, target = -16) {
    const g = Math.pow(10, (target - measured) / 20), ceil = Math.pow(10, -1 / 20);
    const look = Math.round(RATE * 0.005), rel = Math.exp(-1 / (RATE * 0.08)), n = x.length;
    // The loudest sample over the next 5 ms, for every sample, in one pass (blocks of 'look').
    const ahead = new Float32Array(n);
    const B = look, nb = Math.ceil(n / B), bmax = new Float32Array(nb);
    for (let b = 0; b < nb; b++) { let m = 0; for (let i = b * B, e = Math.min(n, i + B); i < e; i++) { const a = Math.abs(x[i]); if (a > m) m = a; } bmax[b] = m; }
    for (let i = 0; i < n; i++) { const b = Math.floor(i / B); ahead[i] = Math.max(bmax[b], b + 1 < nb ? bmax[b + 1] : 0) * g; }
    const out = new Float32Array(n);
    let env = 1;
    for (let i = 0; i < n; i++) {
      const need = ahead[i] > ceil ? ceil / ahead[i] : 1;
      env = need < env ? need : 1 - (1 - env) * rel;
      const y = x[i] * g * env;
      out[i] = y > ceil ? ceil : y < -ceil ? -ceil : y;
      if ((i & 0x3ffff) === 0) await new Promise((r) => setTimeout(r)); // keep the screen responsive
    }
    return out;
  }

  /** 5. Save: Opus in WebM (small, high quality), or WAV if this phone can't encode. */
  async function save(x) {
    if (window.AudioEncoder && await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1, bitrate: 128000 }).then((r) => r.supported).catch(() => false)) {
      if (!muxerLoaded) muxerLoaded = loadScript(new URL('vendor/webm-muxer.js', document.baseURI).href);
      await muxerLoaded;
      const { Muxer, ArrayBufferTarget } = window.WebMMuxer;
      const muxer = new Muxer({ target: new ArrayBufferTarget(), audio: { codec: 'A_OPUS', numberOfChannels: 1, sampleRate: RATE }, firstTimestampBehavior: 'offset' });
      let fail = null;
      const enc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { fail = e; } });
      enc.configure({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1, bitrate: 128000 });
      const step = RATE; // one second per AudioData
      for (let i = 0; i < x.length; i += step) {
        const part = x.subarray(i, Math.min(x.length, i + step));
        enc.encode(new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round((i / RATE) * 1e6), data: part }));
      }
      await enc.flush(); enc.close();
      if (fail) throw fail;
      muxer.finalize();
      return new Blob([muxer.target.buffer], { type: 'audio/webm;codecs=opus' });
    }
    // WAV, 16-bit
    const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, x.length * 2, true);
    for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 0x7fff, true);
    return new Blob([b], { type: 'audio/wav' });
  }

  async function run(blob, onStep = () => {}, opts = {}) {
    onStep('Reading your recording…', 0);
    let x = await decode(blob);
    const before = await lufs(x);
    if (opts.denoise !== false) { onStep('Removing background noise (AI)…', 0); x = await denoise(x, (f) => onStep('Removing background noise (AI)…', f), opts.keep ?? 0.22); }
    onStep('Warm studio EQ and compression…', 0);
    x = await studio(x);
    x = await deEss(x);
    onStep('Making it podcast-loud…', 0);
    const mid = await lufs(x);
    x = await loudness(x, mid);
    onStep('Saving…', 0);
    const out = await save(x);
    onStep('Done', 1);
    return { blob: out, report: { before: Math.round(before), after: -16, seconds: x.length / RATE } };
  }
  /** Cut stretches ([from, to] seconds) out of a recording, with short fades so the joins are seamless. */
  async function splice(blob, cuts) {
    const x = await decode(blob), F = Math.round(0.03 * RATE);
    const keep = []; let at = 0;
    for (const [a, b] of cuts.slice().sort((p, q) => p[0] - q[0])) { const s0 = Math.round(a * RATE), s1 = Math.round(b * RATE); if (s0 > at) keep.push([at, Math.min(s0, x.length)]); at = Math.max(at, s1); }
    if (at < x.length) keep.push([at, x.length]);
    const out = new Float32Array(keep.reduce((n, [a, b]) => n + Math.max(0, b - a), 0));
    let o = 0;
    keep.forEach(([a, b], k) => {
      const part = x.subarray(a, b), n = part.length; out.set(part, o);
      for (let i = 0; i < Math.min(F, n); i++) { const g = i / F; if (k > 0) out[o + i] *= g; if (k < keep.length - 1) out[o + n - 1 - i] *= g; }
      o += n;
    });
    return save(out);
  }
  /**
   * The long silences in a recording (where he stopped to find his place, or after a retake), as
   * [from, to] seconds to cut so each is left at about `keep` seconds: a natural breath. Silence at
   * the very start and end, and anything inside a `protect` window (the timed holds), is left alone.
   */
  async function gaps(blob, { min = 1.1, keep = 0.6, protect = [] } = {}) {
    const x = await decode(blob), W = Math.round(0.02 * RATE), n = Math.floor(x.length / W);
    if (n < 10) return [];
    const db = new Float32Array(n);
    for (let f = 0; f < n; f++) { let e = 0; for (let i = f * W; i < (f + 1) * W; i++) e += x[i] * x[i]; db[f] = 10 * Math.log10(e / W + 1e-12); }
    const sorted = Float32Array.from(db).sort(), floor = sorted[Math.floor(n * 0.1)], peak = sorted[Math.floor(n * 0.98)];
    const thr = floor + Math.max(6, (peak - floor) * 0.3);
    const loud = Array.from(db, (v) => v > thr);
    // a click or a bump under 80 ms isn't speech
    for (let f = 0; f < n;) { if (!loud[f]) { f++; continue; } let e = f; while (e < n && loud[e]) e++; if (e - f < 4) for (let k = f; k < e; k++) loud[k] = false; f = e; }
    const sec = W / RATE, cuts = [];
    for (let f = 0; f < n;) {
      if (loud[f]) { f++; continue; }
      let e = f; while (e < n && !loud[e]) e++;
      let a = f * sec, b = e * sec;
      // A timed hold inside this silence stays whole; only the extra silence before or after it
      // (a pause before the tap, a breath before a retake) is trimmed.
      for (const [p, q] of protect) {
        if (p >= b || q <= a) continue;
        if (q - a <= b - p) a = Math.max(a, q); else b = Math.min(b, p);
      }
      if (f > 0 && e < n && b - a > min) cuts.push([a + keep * 0.55, b - keep * 0.45]);
      f = e;
    }
    return cuts;
  }
  window.Enhance = { run, splice, gaps, _denoiseAI: (x) => denoiseAI(x) };
})();
