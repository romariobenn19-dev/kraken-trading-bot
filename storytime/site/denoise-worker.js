/* Story Time: AI noise removal for one part of a recording (several parts run at once, one per core). */
let mod = null;
self.onmessage = async (e) => {
  const { x, warm, rnnoiseUrl } = e.data;
  try {
    if (!mod) mod = await (await import(rnnoiseUrl)).Rnnoise.load();
    const st = mod.createDenoiseState(), N = mod.frameSize, out = new Float32Array(x.length), frame = new Float32Array(N);
    for (let i = 0; i + N <= x.length; i += N) {
      for (let k = 0; k < N; k++) frame[k] = x[i + k] * 32768;
      st.processFrame(frame);
      for (let k = 0; k < N; k++) out[i + k] = frame[k] / 32768;
      if ((i / N) % 1000 === 0) self.postMessage({ progress: i / x.length });
    }
    st.destroy();
    out.copyWithin(0, 2 * N); out.fill(0, out.length - 2 * N); // RNNoise delays by two frames (frame + look-ahead)
    self.postMessage({ done: true, out: out.subarray(warm) }, [out.buffer]);
  } catch (err) { self.postMessage({ error: String(err && err.message || err) }); }
};
