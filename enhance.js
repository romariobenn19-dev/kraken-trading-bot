/* Story Time - "Enhance voice": a studio treatment for a recording, done on the phone before publishing
 * (like CapCut's voice enhance):
 *   1. AI noise removal (RNNoise, vendor/rnnoise.js)
 *   2. Studio EQ: low rumble out, a little warmth, less boxiness, clarity, air, softer "s" sounds
 *   3. Two-stage compression, so the voice is close, full and even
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
  async function denoise(x, onProgress) {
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
    // RNNoise delays the sound by one frame: line it back up with the original timing.
    out.copyWithin(0, N); out.fill(0, out.length - N);
    return out;
  }

  /** 2 + 3. EQ and compression, rendered faster than real time. */
  async function studio(x) {
    const ctx = new OfflineAudioContext(1, x.length, RATE);
    const buf = ctx.createBuffer(1, x.length, RATE); buf.copyToChannel(x, 0);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = (type, freq, gain = 0, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.gain.value = gain; b.Q.value = q; return b; };
    const chain = [
      f('highpass', 80, 0, 0.7),          // rumble, handling noise
      f('lowshelf', 160, 1.5),            // warmth
      f('peaking', 320, -2.5, 1.0),       // boxiness / "mud"
      f('peaking', 3200, 3, 0.9),         // clarity, presence
      f('peaking', 6800, -2.5, 3),        // harsh "s" sounds (a gentle de-esser)
      f('highshelf', 11000, 3),           // air
    ];
    const c1 = ctx.createDynamicsCompressor(); c1.threshold.value = -26; c1.knee.value = 6; c1.ratio.value = 3; c1.attack.value = 0.005; c1.release.value = 0.12;
    const c2 = ctx.createDynamicsCompressor(); c2.threshold.value = -16; c2.knee.value = 4; c2.ratio.value = 2; c2.attack.value = 0.02; c2.release.value = 0.3;
    let node = src;
    for (const n of [...chain, c1, c2]) { node.connect(n); node = n; }
    node.connect(ctx.destination);
    src.start();
    return (await ctx.startRendering()).getChannelData(0);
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
    if (opts.denoise !== false) { onStep('Removing background noise (AI)…', 0); x = await denoise(x, (f) => onStep('Removing background noise (AI)…', f)); }
    onStep('Studio EQ and compression…', 0);
    x = await studio(x);
    onStep('Making it podcast-loud…', 0);
    const mid = await lufs(x);
    x = await loudness(x, mid);
    onStep('Saving…', 0);
    const out = await save(x);
    onStep('Done', 1);
    return { blob: out, report: { before: Math.round(before), after: -16, seconds: x.length / RATE } };
  }
  window.Enhance = { run };
})();
