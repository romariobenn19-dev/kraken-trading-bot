/* Movie Night - web player (runs on both the host laptop and the partner's tablet). */
'use strict';

/**
 * Fetches each video chunk as several byte ranges in parallel.
 * Over long distances (e.g. Barbados -> Greece) a single connection rarely reaches the
 * line's real speed; 4 parallel ones get much closer. Falls back to one request if the
 * server doesn't do ranges. Plugs into hls.js as its fragment loader.
 */
// ---- Getting the most out of a long-distance connection ------------------------------------------
// The player asks for one piece of the film at a time. Over a long distance most of each request is
// spent waiting for the reply, and small pieces (360p) never get up to full speed. So while one
// piece downloads, the next few are already on their way (pipelining), and the speed the player
// sees is measured over all of them together.
const PIPELINE = 3;
const prefetched = new Map(); // url -> Promise<{ data }>
const Meter = {
  events: [], active: 0, last: 0,
  start() { this.tick(0); this.active++; },
  stop() { this.tick(0); this.active = Math.max(0, this.active - 1); },
  /** Bytes received; time only counts while something is downloading. */
  tick(bytes) {
    const t = performance.now();
    const dt = this.active > 0 && this.last ? t - this.last : 0;
    this.last = t;
    if (!bytes && !dt) return;
    this.events.push([t, bytes, dt]);
    while (this.events.length && this.events[0][0] < t - 10000) this.events.shift();
  },
  /** Total speed over the last ~10 s of downloading, in bits per second (0 if unknown). */
  bps() {
    let b = 0, ms = 0;
    for (const [, n, dt] of this.events) { b += n; ms += dt; }
    return ms > 300 && b > 64 * 1024 ? (b * 8000) / ms : 0;
  },
};
function prefetchAfter(context) {
  if (!hls || !context || !context.frag || typeof context.frag.sn !== 'number') return;
  const lv = hls.levels[context.frag.level];
  const frags = lv && lv.details && lv.details.fragments;
  if (!frags) return;
  const i = frags.findIndex((f) => f.sn === context.frag.sn);
  if (i < 0) return;
  let room = (hls.config.maxBufferLength || 120) - bufferAhead() - context.frag.duration;
  for (let k = i + 1; k < Math.min(frags.length, i + 1 + PIPELINE); k++) {
    room -= frags[k].duration;
    if (room < 0) break;
    const url = frags[k].url;
    if (prefetched.has(url)) continue;
    const ld = new ParallelFragmentLoader();
    ld.isPrefetch = true;
    const p = new Promise((ok, no) => ld.load({ url }, { loadPolicy: { maxLoadTimeMs: 120000 } }, {
      onSuccess: (resp) => ok({ data: resp.data }), onError: (e) => no(new Error(e && e.text || 'load failed')),
      onTimeout: () => no(new Error('timeout')), onAbort: () => no(new Error('aborted')),
    }));
    p.loader = ld; // (its live progress is shown to the player while it waits for this piece)
    p.catch(() => { if (prefetched.get(url) === p) prefetched.delete(url); });
    prefetched.set(url, p);
  }
  while (prefetched.size > 4 * PIPELINE) prefetched.delete(prefetched.keys().next().value);
}

class ParallelFragmentLoader {
  constructor() {
    this.controllers = [];
    this.stats = {
      aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0,
      loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 },
    };
  }

  destroy() { this.abortAll(); }

  abortAll() { for (const c of this.controllers) c.abort(); this.controllers = []; clearTimeout(this.timer); }

  abort() {
    this.stats.aborted = true;
    this.abortAll();
    if (this.callbacks && this.callbacks.onAbort) this.callbacks.onAbort(this.stats, this.context, null);
  }

  load(context, config, callbacks) {
    this.context = context;
    this.callbacks = callbacks;
    const stats = this.stats;
    stats.loading.start = performance.now();
    const timeout = (config && (config.loadPolicy ? config.loadPolicy.maxLoadTimeMs : config.timeout)) || 90000;
    this.timer = setTimeout(() => { this.abortAll(); callbacks.onTimeout(stats, context, null); }, timeout);
    if (!this.isPrefetch) {
      const pre = prefetched.get(context.url);
      prefetchAfter(context); // keep the pipeline full
      if (pre) {
        prefetched.delete(context.url);
        // Mirror the download's progress, or the player thinks nothing is arriving, panics,
        // drops the quality and records a near-zero speed (the "0.2 Mbps on strong Wi-Fi" bug).
        const src = pre.loader && pre.loader.stats;
        const mirror = () => {
          if (!src) return;
          stats.loaded = src.loaded;
          if (src.total) stats.total = src.total;
          if (src.loading.first && !stats.loading.first) stats.loading.first = Math.max(stats.loading.start, src.loading.first);
        };
        mirror();
        const poll = setInterval(mirror, 100);
        pre.finally(() => clearInterval(poll)).catch(() => {});
        pre.then(({ data }) => {
          if (stats.aborted) return;
          clearTimeout(this.timer);
          // Report it as if it came at the connection's real total speed (not instantly, and not
          // at the slower speed of one of several downloads sharing the line).
          const now = performance.now(), bytes = data.byteLength, agg = Meter.bps();
          const ms = agg > 0 ? Math.max(1, (bytes * 8000) / agg) : Math.max(1, now - stats.loading.start);
          stats.loading.start = now - ms; stats.loading.first = now - ms; stats.loading.end = now;
          stats.loaded = bytes; stats.total = bytes;
          callbacks.onSuccess({ url: context.url, data }, stats, context, null);
        }, () => { if (!stats.aborted) this.runNow(context, callbacks); });
        return;
      }
    }
    this.runNow(context, callbacks);
  }

  runNow(context, callbacks) {
    const stats = this.stats;
    this.run(context, callbacks).catch((err) => {
      if (stats.aborted) return;
      clearTimeout(this.timer);
      callbacks.onError({ code: err.status || 0, text: err.message || 'load failed' }, context, null, stats);
    });
  }

  /** One ranged request; streams into `into` at `offset`, counting progress for the ABR. */
  async part(url, start, end, onHeaders, into) {
    const ctrl = new AbortController();
    this.controllers.push(ctrl);
    const flow = { on: false };
    try {
      return await this.partInner(url, start, end, onHeaders, into, ctrl, flow);
    } finally { if (flow.on) Meter.stop(); }
  }

  async partInner(url, start, end, onHeaders, into, ctrl, flow) {
    const r = await fetch(url, { headers: { Range: `bytes=${start}-${end}` }, signal: ctrl.signal, credentials: 'same-origin' });
    if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
    const info = onHeaders(r);
    const target = into || info.buffer;
    let pos = info.offset;
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!this.stats.loading.first) this.stats.loading.first = performance.now();
      if (target && pos + value.length <= target.length) target.set(value, pos);
      else info.overflow.push(value);
      pos += value.length;
      this.stats.loaded += value.length;
      if (!flow.on) { flow.on = true; Meter.start(); } // (only time with data flowing counts)
      Meter.tick(value.length);
    }
    return { r, pos };
  }

  async run(context, callbacks) {
    const url = context.url;
    const FIRST = 384 * 1024;
    const PARALLEL = 4;
    let total = 0;
    let buffer = null;
    const overflow = [];
    // First request: the start of the file, which also tells us the full size.
    const first = this.part(url, 0, FIRST - 1, (r) => {
      const cr = r.headers.get('Content-Range');
      total = cr ? Number(cr.split('/')[1]) : Number(r.headers.get('Content-Length')) || 0;
      if (r.status === 200 || !total) total = 0; // no range support: whole file in one go
      buffer = total ? new Uint8Array(total) : null;
      this.stats.total = total;
      return { buffer, offset: 0, overflow };
    });
    // Wait just for the headers of the first request before starting the others.
    const firstDone = first;
    await new Promise((resolve) => {
      const check = () => (buffer || total === 0 && this.stats.loading.first ? resolve() : setTimeout(check, 5));
      check();
      firstDone.then(resolve, resolve);
    });
    const parts = [firstDone];
    if (buffer && total > FIRST) {
      const rest = total - FIRST;
      const size = Math.ceil(rest / (PARALLEL - 1));
      for (let start = FIRST; start < total; start += size) {
        const end = Math.min(total - 1, start + size - 1);
        parts.push(this.part(url, start, end, () => ({ buffer, offset: start, overflow: [] }), buffer));
      }
    }
    const results = await Promise.all(parts);
    clearTimeout(this.timer);
    let data;
    if (buffer) data = buffer.buffer;
    else {
      // Server sent the whole file in one response.
      const len = overflow.reduce((n, c) => n + c.length, 0);
      const all = new Uint8Array(len);
      let o = 0;
      for (const c of overflow) { all.set(c, o); o += c.length; }
      data = all.buffer;
      this.stats.total = len;
    }
    const stats = this.stats;
    stats.loading.end = performance.now();
    if (!stats.loading.first) stats.loading.first = stats.loading.end;
    stats.total = stats.total || stats.loaded;
    callbacks.onSuccess({ url: results[0].r.url || url, data }, stats, context, null);
  }

  getCacheAge() { return null; }
  getResponseHeader() { return null; }
}

const $ = (id) => document.getElementById(id);

// If the artwork file is missing (e.g. an interrupted update), keep working with plain emojis.
if (!window.Art) {
  const blank = () => '';
  window.Art = {
    head: blank, bowSvg: blank, scene: blank, couple: blank, fetchingPup: blank, reaction: blank,
    SCENES: [], REACTIONS: [], fallback: true,
  };
}
const video = $('video');

// ---- Identity ---------------------------------------------------------------
const params = new URLSearchParams(location.search);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
if (params.get('role')) store.set('mn_role', params.get('role'));
const role = store.get('mn_role') === 'host' ? 'host' : 'guest';
// A random id per device, so the laptop knows which devices can play HEVC.
let deviceId = store.get('mn_device');
if (!deviceId) { deviceId = Math.random().toString(36).slice(2, 14).padEnd(12, '0'); store.set('mn_device', deviceId); }
// The server already stored the key in a cookie; keep it out of the address bar.
if (params.has('key')) {
  params.delete('key');
  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : ''));
}

// ---- State ------------------------------------------------------------------
let ws = null;
let state = null;          // latest room state from the server
let peers = [];
let movies = [];
let meta = null;           // the open movie
let hls = null;
let qualityLevels = [];    // [{ index, label }]
let manualQuality = null;  // { movieId, name }: picked by hand, for this film only
// Once: older versions remembered a hand-picked quality forever (so one 360p pick stuck for every film
// after), and pauses on the old, slow network would keep Auto careful for a week. Start fresh.
if (!store.get('mn_q_reset_242')) { store.set('mn_quality', ''); store.set('mn_stalls', '[]'); store.set('mn_q_reset_242', '1'); }
let stalled = false;
let clockOffset = 0;       // serverTime - localTime
let clockSamples = [];
let wakeLock = null;
let openId = null;          // movie currently open (or opening)
let playerError = null;     // e.g. 'needs-hevc' when this browser can't play the movie
let isHost = false;         // true on the laptop running Movie Night
let roleKnown = false;      // set once the laptop has said who we are
let appVersion = null;

const serverNow = () => Date.now() + clockOffset;
const expectedPos = () => (!state ? 0 : state.paused ? state.pos : state.pos + (serverNow() - state.at) / 1000);

// ---- Join ---------------------------------------------------------------------
$('name').value = store.get('mn_name') || '';
$('joinBtn').onclick = join;
$('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
// After the first visit, skip the name screen entirely - just open the link and you're in.
if (store.get('mn_name')) join();

function join() {
  const name = $('name').value.trim() || (role === 'host' ? 'Host' : 'Guest');
  store.set('mn_name', name);
  $('join').classList.add('hidden');
  showScreen('library');
  connect();
  refreshMovies();
  loadPersonal();
  if (typeof loadFeatures === 'function') loadFeatures(); // your own answers & puzzles need your name
}

// ---- Networking ---------------------------------------------------------------
let retry = 0;
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/sync`);
  ws.onopen = () => {
    retry = 0;
    $('netBanner').classList.add('hidden');
    hevcSupport.then((hevc) => {
      send({ t: 'hello', name: store.get('mn_name'), role, deviceId, hevc });
      try { send({ t: 'tz', tz: Intl.DateTimeFormat().resolvedOptions().timeZone }); } catch { /* old browser */ }
    });
    clockSamples = [];
    for (let i = 0; i < 6; i++) setTimeout(ping, i * 300);
  };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'state') onState(m);
    else if (m.t === 'pong') onPong(m);
    else if (m.t === 'peers') { peers = m.peers; renderPeers(); renderHold(); }
    else if (m.t === 'react') { floatEmoji(m.emoji, m.from); if (typeof onReactEvent === 'function') onReactEvent(m); }
    else if (m.t === 'welcome') onWelcome(m);
    else if (m.t === 'replaced') onReplaced();
    else if (m.t === 'jobs') renderJobs(m.jobs);
    else if (m.t === 'library') refreshMovies().then(() => {
      syncOpenMovieSubs();
      // Waiting for a version this device can play? Start as soon as it's there.
      const fresh = meta && movies.find((x) => x.id === meta.id);
      if (playerError === 'needs-hevc' && fresh && fresh.avc && openId === fresh.id) openMovie(fresh.id);
    });
    else if (m.t === 'personal') loadPersonal();
    else if (m.t === 'restarting') { toast('Updating Movie Night… back in a few seconds'); appVersion = 'restarting'; }
    else if (typeof onFeatureMessage === 'function') onFeatureMessage(m); // together features (home.js / together.js)
  };
  ws.onclose = (ev) => {
    if (replaced || ev.code === 4001) return; // opened somewhere else: don't fight over it
    $('netBanner').classList.remove('hidden');
    setTimeout(connect, Math.min(10000, 500 * 2 ** retry++));
  };
}
function send(m) {
  // Can't skip past the part that's been converted yet.
  if (m && m.t === 'seek' && typeof convertedUpTo === 'function') {
    const end = convertedUpTo();
    if (Number.isFinite(end) && m.pos > end - 8) {
      m = { ...m, pos: Math.max(0, end - 8) };
      toast(`Still converting: you can skip up to ${fmt(end - 8)} for now.`);
    }
  }
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
}
function ping() { send({ t: 'ping', c: Date.now() }); }
setInterval(ping, 10000);

function onPong(m) {
  const now = Date.now();
  const rtt = now - m.c;
  clockSamples.push({ rtt, off: m.s - (m.c + rtt / 2) });
  clockSamples = clockSamples.slice(-12);
  // The sample with the lowest round-trip time is the most trustworthy.
  clockOffset = clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).off;
}

// ---- Library ------------------------------------------------------------------
async function refreshMovies() {
  try {
    const r = await fetch('/api/movies', { cache: 'no-store' });
    movies = await r.json();
  } catch { movies = []; }
  if (typeof Downloads !== 'undefined') Downloads.autoRun(movies);
  if (typeof renderHome === 'function') { renderHome(); return; }
  const grid = $('movies');
  grid.innerHTML = '';
  $('noMovies').classList.toggle('hidden', movies.length > 0);
  for (const mv of movies) {
    const b = document.createElement('button');
    b.className = 'card';
    const best = mv.renditions && mv.renditions[0] ? mv.renditions[0].label : '';
    b.innerHTML = `<div class="poster"></div><div class="meta"><b></b><span></span></div>`;
    const poster = b.querySelector('.poster');
    if (mv.poster) poster.style.backgroundImage = `url("/library/${encodeURIComponent(mv.id)}/${mv.poster}")`;
    else if (Art.SCENES.length) poster.innerHTML = Art.scene(Art.SCENES[movies.indexOf(mv) % Art.SCENES.length]);
    else poster.textContent = '🎞️';
    b.insertAdjacentHTML('beforeend', `<span class="card-bow">${Art.bowSvg()}</span>`);
    b.querySelector('b').textContent = mv.title;
    b.querySelector('span').textContent = `${fmt(mv.duration)} · up to ${best}${mv.subtitles ? ' · CC' : ''}${mv.partial ? ' · finishing backups…' : ''}`;
    b.onclick = () => send({ t: 'load', movieId: mv.id });
    if (isHost) {
      const del = document.createElement('span');
      del.className = 'del';
      del.setAttribute('role', 'button');
      del.title = 'Delete this movie from the laptop';
      del.textContent = '🗑';
      del.onclick = (e) => { e.stopPropagation(); deleteMovie(mv); };
      b.appendChild(del);
      const cc = document.createElement('span');
      cc.className = 'subs-btn';
      cc.setAttribute('role', 'button');
      cc.title = 'Subtitles for this movie';
      cc.textContent = subsOf(mv).length ? `CC ${subsOf(mv).length}` : 'CC+';
      cc.onclick = (e) => { e.stopPropagation(); openSubsDialog(mv); };
      b.appendChild(cc);
    }
    grid.appendChild(b);
  }
}

function showScreen(id) {
  for (const s of ['library', 'player']) $(s).classList.toggle('hidden', s !== id);
}

// ---- Room state -----------------------------------------------------------------
async function onState(s) {
  state = s;
  if ((s.movieId || null) !== openId) {
    openId = s.movieId || null;
    if (openId) await openMovie(openId);
    else closeMovie();
    if (openId !== (state.movieId || null)) return; // a newer state took over meanwhile
  }
  applyState();
  renderHold();
  updatePlayButton();
  renderIntermission();
  if (typeof afterState === 'function') afterState();
}

function closeMovie() {
  if (hls) { hls.destroy(); hls = null; }
  video.removeAttribute('src');
  video.load();
  meta = null;
  releaseWakeLock();
  if (typeof afterCloseMovie === 'function') afterCloseMovie();
  if (typeof closeCuddleRoom === 'function') { closeCuddleRoom(true); cuddleAsk(null); }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  showScreen('library');
  refreshMovies();
}

async function openMovie(id) {
  if (!movies.find((m) => m.id === id)) await refreshMovies();
  const mv = movies.find((m) => m.id === id);
  if (id !== openId) return;
  if (!mv) { showScreen('library'); return; }
  if (hls) { hls.destroy(); hls = null; }
  meta = mv;
  $('title').textContent = mv.title;
  showScreen('player');
  for (const t of [...video.querySelectorAll('track')]) t.remove();
  buildSubtitleTracks(mv);
  if (typeof afterOpenMovie === 'function') afterOpenMovie(mv);

  const base = `/library/${encodeURIComponent(mv.id)}/`;
  setPlayerError(null);
  mediaErrors = 0;
  // Quality hiccups belong to the film they happened in (their version numbers mean nothing in the next one).
  lastLevelError = null; levelErrors.length = 0; manualRetries = []; topReady.level = -1; topReady.to = Infinity;
  // Saved on this device? Play it from here: the internet then only carries the sync.
  const local = typeof Downloads !== 'undefined' && Downloads.ready(mv.id);
  const useHevc = local ? Downloads.isHevc(Downloads.info(mv.id).codec) : mv.hevc && !hevcFailed && await hevcSupport;
  usingHevc = !!useHevc;
  playingLocal = !!local;
  if (!local && !useHevc && !mv.avc) { setPlayerError('needs-hevc'); showChrome(); return; }
  if (id !== openId) return;
  const src = local ? Downloads.src(mv.id) : base + (useHevc ? mv.hevc : mv.avc || mv.hevc);
  if (local) toast('▶ Playing from this device: your internet only keeps you in sync 💛', 4500);
  const startPosition = state ? expectedPos() : 0;

  $('quality').classList.add('hidden');
  updateTime();
  if (window.Hls && Hls.isSupported()) {
    hls = new Hls({
      // Deep buffer: keep up to ~2 minutes ahead so short Wi-Fi dips never show.
      maxBufferLength: 120,
      maxMaxBufferLength: 300,
      maxBufferSize: 120 * 1000 * 1000,
      backBufferLength: 20,
      startPosition,
      // Don't start downloading until we've picked the starting quality (see setupQuality).
      autoStartLoad: false,
      capLevelToPlayerSize: false,
      // Never show closed captions hidden inside the video: they'd fight with the real
      // subtitles (different timing, popping on and off).
      enableCEA708Captions: false,
      renderTextTracksNatively: true,
      // Be a bit conservative so quality doesn't flip-flop on a shaky connection.
      // Start from this device's last measured speed (or assume a decent connection).
      abrEwmaDefaultEstimate: savedBandwidth() || 8_000_000,
      abrBandWidthFactor: 0.8,
      abrBandWidthUpFactor: 0.7,
      // Forget a bad patch quickly so the picture climbs back up once Wi-Fi recovers.
      abrEwmaFastVoD: 3,
      abrEwmaSlowVoD: 8,
      // Long-distance links: fetch each chunk over several connections at once.
      fLoader: ParallelFragmentLoader,
      fragLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 15000,
          maxLoadTimeMs: 90000,
          timeoutRetry: { maxNumRetry: 6, retryDelayMs: 500, maxRetryDelayMs: 4000 },
          errorRetry: { maxNumRetry: 10, retryDelayMs: 1000, maxRetryDelayMs: 8000 },
        },
      },
    });
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      // Safety net: whatever happens while choosing quality, start loading.
      setupQuality().catch(() => {}).finally(() => beginLoading(hls ? hls.levels.length - 1 : 0, null));
    });
    hls.on(Hls.Events.LEVEL_SWITCHED, () => updateQualityLabel());
    hls.on(Hls.Events.FRAG_CHANGED, () => updateQualityLabel());
    hls.on(Hls.Events.ERROR, (_e, data) => {
      noteLevelError(data);
      if (!data.fatal) return;
      // HEVC said yes but doesn't actually play here: use H.264 on this device from now on.
      // (Only when the browser really can't decode it - not on any hiccup.)
      const decodeFail = video.error && (video.error.code === 3 || video.error.code === 4);
      if (usingHevc && (data.details === Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR || (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaErrors >= 2 && decodeFail))) {
        hevcGaveUp(); return;
      }
      if (data.details === Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR) { setPlayerError('needs-hevc'); return; }
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) setTimeout(() => hls && hls.startLoad(), 2000);
      else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        mediaErrors++;
        if (mediaErrors > 3) setPlayerError('playback'); else hls.recoverMediaError();
      } else setPlayerError('playback');
    });
    pendingStart = startPosition;
    hls.loadSource(src);
    hls.attachMedia(video);
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
    // Safari / iPad: native HLS.
    video.src = src;
    video.addEventListener('loadedmetadata', () => { video.currentTime = startPosition; }, { once: true });
    $('quality').innerHTML = '<option>Auto</option>';
  }
  showChrome();
}

/** HEVC gives the same picture at ~60% of the data, so prefer it when the device decodes it in hardware. */
/** HEVC failed for real on this device: remember it, and switch to H.264 (or ask the laptop for it). */
// (Remembered for a day, then HEVC gets another chance - a one-off glitch shouldn't stick.)
const noHevcUntil = Number(store.get('mn_nohevc_until')) || 0;
if (store.get('mn_nohevc') === '1') store.set('mn_nohevc', ''); // older versions remembered it forever
let hevcFailed = Date.now() < noHevcUntil;
let usingHevc = false;
let playingLocal = false; // playing a copy saved on this device
function hevcGaveUp() {
  hevcFailed = true;
  usingHevc = false;
  store.set('mn_nohevc_until', String(Date.now() + 86400000));
  if (meta && meta.avc && openId) openMovie(openId);
  else { setPlayerError('needs-hevc'); showChrome(); }
}

async function canPlayHevc() {
  if (Date.now() < (Number(store.get('mn_nohevc_until')) || 0)) return false;
  // Can this browser decode HEVC at all? (1080p, or at least 360p on a modest laptop.) Only
  // 'supported' counts: budget laptops on battery often say "not smooth" yet play it fine, and
  // the qualities this device can handle are picked per quality later (setupQuality).
  if (!window.MediaSource) return false;
  const tries = [['hvc1.1.6.L123.90', 1920, 1080, 3_500_000], ['hvc1.1.6.L90.90', 640, 360, 500_000]];
  for (const [codec, width, height, bitrate] of tries) {
    const type = `video/mp4; codecs="${codec}"`;
    if (!MediaSource.isTypeSupported(type)) continue;
    if (!navigator.mediaCapabilities) return true;
    try {
      const r = await navigator.mediaCapabilities.decodingInfo({ type: 'media-source', video: { contentType: type, width, height, bitrate, framerate: 24 } });
      if (r.supported) return true;
    } catch { return true; }
  }
  return false;
}

/**
 * Only offer qualities this device can actually show and decode smoothly.
 * e.g. a 1920x1200 tablet gets up to 1080p; a 4K-capable laptop gets 2160p.
 */
async function setupQuality() {
  const levels = hls.levels;
  const screenPx = Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1);
  let maxOk = 0;
  for (let i = 0; i < levels.length; i++) {
    const lv = levels[i];
    if (i > 0 && lv.width > screenPx * 1.15) continue;
    let ok = true;
    if (navigator.mediaCapabilities && lv.videoCodec) {
      try {
        const r = await navigator.mediaCapabilities.decodingInfo({
          type: 'media-source',
          video: { contentType: `video/mp4; codecs="${lv.videoCodec}"`, width: lv.width, height: lv.height,
            bitrate: lv.bitrate, framerate: lv.frameRate || (meta && meta.fps) || 24 },
        });
        // Only 'supported' is reliable; many phones wrongly report smooth=false.
        ok = r.supported;
      } catch { /* assume ok */ }
    }
    if (ok || i === 0) maxOk = i;
  }
  if (!hls) return;
  hls.autoLevelCapping = maxOk;
  deviceMaxLevel = maxOk;
  smoothCap = -1;
  $('quality').classList.toggle('hidden', maxOk < 1);
  qualityLevels = levels.slice(0, maxOk + 1).map((lv, index) => ({ index, label: labelFor(lv) })).reverse();
  const sel = $('quality');
  sel.innerHTML = '';
  const auto = new Option('Auto', '-1');
  sel.appendChild(auto);
  for (const q of qualityLevels) sel.appendChild(new Option(q.label, String(q.index)));
  // A quality picked by hand lasts for this film only: the next one starts on Auto again.
  const saved = manualQuality && manualQuality.movieId === (meta && meta.id) ? manualQuality.name : null;
  const savedLevel = qualityLevels.find((q) => q.label.split(' · ')[0] === saved);
  sel.value = savedLevel ? String(savedLevel.index) : '-1';
  if (savedLevel) hls.loadLevel = savedLevel.index;
  updateQualityLabel();
  beginLoading(maxOk, savedLevel);
}

/**
 * Start with the sharpest version this device can show, unless this device's
 * connection was measured too slow for it last time; then the best that fits.
 */
let pendingStart = null;
function beginLoading(maxOk, savedLevel) {
  if (!hls || pendingStart === null) return;
  let start = maxOk;
  let bw = savedBandwidth();
  // The phone/tablet often knows its current link speed (rough, but it catches
  // "I'm on a slow network now" when last time was fast).
  const link = navigator.connection && navigator.connection.downlink; // Mbps, capped at 10
  if (link > 0 && link < 10) bw = bw ? Math.min(bw, link * 1e6) : link * 1e6;
  if (bw) {
    // Shaky connection lately? Start more carefully.
    const factor = isShaky() ? 0.5 : 0.75;
    while (start > 0 && (hls.levels[start].averageBitrate || hls.levels[start].bitrate) > bw * factor) start--;
  }
  hls.startLevel = savedLevel ? savedLevel.index : start;
  hls.startLoad(pendingStart);
  pendingStart = null;
}

/** Remember this device's real download speed for next time. */
function savedBandwidth() {
  const v = Number(store.get('mn_bw'));
  return Number.isFinite(v) && v > 100000 ? v : 0;
}
let bwSavedAt = 0;
function rememberBandwidth() {
  if (!hls || !hls.bandwidthEstimate || Date.now() - bwSavedAt < 15000) return;
  // Only trust the estimate once real chunks have been downloaded.
  if (!hls.levels.length || hls.currentLevel < 0) return;
  bwSavedAt = Date.now();
  store.set('mn_bw', String(Math.round(hls.bandwidthEstimate)));
}

function labelFor(lv) {
  const name = lv.height >= 2000 || lv.width >= 3800 ? '2160p' : lv.width >= 2500 ? '1440p' : lv.width >= 1900 ? '1080p'
    : lv.width >= 1260 ? '720p' : lv.width >= 840 ? '480p' : '360p';
  const uri = String(lv.uri || [].concat(lv.url || [])[0] || '');
  const tag = name === '1080p' ? (uri.includes('-hq_') ? ' HQ' : uri.includes('-lite_') ? ' Lite' : '') : '';
  return `${name}${tag} · ${((lv.averageBitrate || lv.bitrate) / 1e6).toFixed(1)} Mbps`;
}

function updateQualityLabel() {
  const sel = $('quality');
  const autoOpt = sel.querySelector('option[value="-1"]');
  if (!autoOpt || !hls) return;
  const cur = hls.levels[hls.currentLevel];
  const name = (l) => labelFor(l).split(' · ')[0];
  const next = hls.levels[hls.nextLoadLevel];
  let why = '';
  const behind = topReady.level >= 0 && hls.levels[topReady.level] && Number.isFinite(topReady.to) && topReady.to < video.currentTime + 60;
  if (cur && hls.currentLevel < deviceMaxLevel) {
    if (behind) why = ` · ${name(hls.levels[topReady.level])} converted to ${fmt(topReady.to)} so far`;
    else if (next && hls.nextLoadLevel > hls.currentLevel) why = ` → ${name(next)} loading`;
    else if (lastLevelError && lastLevelError.at > Date.now() - 60000 && hls.levels[lastLevelError.level]) why = ` · ${name(hls.levels[lastLevelError.level])}: ${lastLevelError.what}`;
    else { const bw = lowBandwidth(90000); if (bw) why = ` · connection ${(bw / 1e6).toFixed(1)} Mbps`; }
  }
  autoOpt.textContent = cur ? `Auto (${name(cur)}${why})` : 'Auto';
}

$('quality').onchange = (e) => {
  if (!hls) return;
  const i = Number(e.target.value);
  const q = qualityLevels.find((x) => x.index === i);
  manualQuality = q ? { movieId: meta && meta.id, name: q.label.split(' · ')[0] } : null;
  hls.loadLevel = i; // from now on, chunks are fetched in this quality (or chosen automatically)
  if (i >= 0) switchNow(i, q ? q.label.split(' · ')[0] : '');
  updateQualityLabel();
};
/**
 * A quality picked by hand shows within seconds: what's loaded ahead (up to minutes of it) is swapped
 * for the new quality, keeping only a short cushion, sized to how long the next chunk takes to arrive
 * on this connection, so the picture doesn't pause while it changes.
 */
let manualSwitchUntil = 0, switchWatch = null;
// While the film converts: how far its sharpest version has got (the reason Auto may be on 360p).
const topReady = { level: -1, to: Infinity, at: 0 };
setInterval(async () => {
  if (!hls || !meta || !meta.converting || deviceMaxLevel < 0) { topReady.level = -1; return; }
  if (Date.now() - topReady.at < 10000) return;
  topReady.at = Date.now();
  const to = await levelReadyTo(deviceMaxLevel);
  topReady.level = deviceMaxLevel; topReady.to = to;
  updateQualityLabel();
}, 2000);
/** How far a version has been converted (Infinity when it's complete), read from its playlist. */
async function levelReadyTo(i) {
  const lv = hls && hls.levels[i];
  const url = lv && [].concat(lv.url || lv.uri || [])[0];
  if (!url || !meta || !meta.converting) return Infinity;
  try {
    const text = await (await fetch(url, { cache: 'no-store', credentials: 'same-origin' })).text();
    if (/#EXT-X-ENDLIST/.test(text)) return Infinity;
    let t = 0; for (const m of text.matchAll(/#EXTINF:([\d.]+)/g)) t += Number(m[1]);
    return t;
  } catch { return Infinity; }
}
async function switchNow(i, name) {
  // Still being converted, and not this far yet: keep what's loaded and switch when it catches up.
  const ready = await levelReadyTo(i);
  if (!hls) return;
  if (ready < video.currentTime + 40) {
    toast(`${name} is only converted up to ${fmt(ready)} so far. It switches by itself when the laptop gets there; until then you keep the version that's ready.`, 7000);
    return;
  }
  const sc = hls.streamController;
  const bw = lowBandwidth(30000) || hls.bandwidthEstimate || 0;
  const chunk = 4 * levelRate(i); // bits in one 4-second chunk at the new quality
  const keep = Math.max(5, Math.min(30, bw ? 3 + (2 * chunk) / bw : 12));
  manualSwitchUntil = Date.now() + 15000;
  upgradeGraceUntil = Date.now() + 15000; // (a short buffer on purpose: not a stall to the others)
  if (sc && typeof sc.flushMainBuffer === 'function') {
    if (typeof sc.abortCurrentFrag === 'function') sc.abortCurrentFrag();
    const from = stalled || bufferAhead() < keep ? video.currentTime + 0.5 : video.currentTime + keep;
    sc.flushMainBuffer(from, Number.POSITIVE_INFINITY);
  } else hls.nextLevel = i;
  toast(`Switching to ${name}…`);
  // Say so when it's actually on screen.
  if (switchWatch) hls.off(Hls.Events.FRAG_CHANGED, switchWatch);
  switchWatch = (_e, d) => {
    if (!d || !d.frag || d.frag.level !== i) return;
    hls.off(Hls.Events.FRAG_CHANGED, switchWatch); switchWatch = null;
    toast(`Now showing ${name} ✓`);
  };
  hls.on(Hls.Events.FRAG_CHANGED, switchWatch);
}
/**
 * When a version hits a loading error, hls.js quietly goes back to Auto and treats that version as
 * broken for the rest of the film, so one hiccup on 1080p meant 360p until the end, even on a fast
 * connection. Here: say what went wrong, forgive the version after a short while (so Auto may use it
 * again), and put back a quality picked by hand (a few tries, then explain).
 */
const levelErrors = []; // [{ at, level, what }]
let lastLevelError = null, manualRetries = [];
function noteLevelError(data) {
  if (!hls || data.type === Hls.ErrorTypes.OTHER_ERROR) return;
  const level = data.frag && data.frag.level != null ? data.frag.level : data.level;
  if (level == null || level < 0 || !hls.levels[level]) return;
  const code = data.response && data.response.code;
  const what = ({ fragLoadError: 'couldn\'t load a piece', fragLoadTimeOut: 'a piece took too long', levelLoadError: 'couldn\'t load its list',
    levelLoadTimeOut: 'its list took too long', bufferAppendError: 'this device couldn\'t play it', fragParsingError: 'a piece was damaged',
    fragGap: 'a gap in it', levelEmptyError: 'nothing converted yet' })[data.details] || data.details;
  lastLevelError = { at: Date.now(), level, what: `${what}${code ? ` (${code})` : ''}` };
  levelErrors.push(lastLevelError); while (levelErrors.length > 20) levelErrors.shift();
  console.warn('[quality]', labelFor(hls.levels[level]).split(' · ')[0], data.details, code || '', data.fatal ? 'fatal' : '');
  // A quality picked by hand that hls.js just dropped: put it back in a moment.
  const mq = manualQuality && meta && manualQuality.movieId === meta.id ? qualityLevels.find((q) => q.label.split(' · ')[0] === manualQuality.name) : null;
  if (mq && mq.index === level) setTimeout(() => restoreManual(mq), 3000);
}
function restoreManual(mq) {
  if (!hls || !manualQuality || hls.loadLevel === mq.index) return;
  manualRetries = manualRetries.filter((t) => t > Date.now() - 120000);
  const name = mq.label.split(' · ')[0];
  if (manualRetries.length >= 3) {
    toast(`${name} keeps failing here (${lastLevelError ? lastLevelError.what : 'unknown problem'}), so it's back on Auto.`, 8000);
    manualQuality = null; $('quality').value = '-1'; updateQualityLabel(); return;
  }
  manualRetries.push(Date.now());
  const lv = hls.levels[mq.index]; lv.loadError = 0; lv.fragmentError = 0;
  hls.loadLevel = mq.index;
  $('quality').value = String(mq.index);
  toast(`${name} had a hiccup (${lastLevelError ? lastLevelError.what : 'loading'}); trying it again…`, 4000);
}
// Forgive versions that errored a while ago, so Auto can go back up to them.
setInterval(() => {
  if (!hls || !hls.levels) return;
  const recent = new Set(levelErrors.filter((e) => e.at > Date.now() - 30000).map((e) => e.level));
  hls.levels.forEach((lv, i) => { if (!recent.has(i) && (lv.loadError || lv.fragmentError)) { lv.loadError = 0; lv.fragmentError = 0; } });
}, 10000);
/** Mark the qualities this connection can't keep up with right now. */
function markHeavyQualities() {
  if (!hls || !qualityLevels.length) return;
  const bw = lowBandwidth(60000);
  for (const opt of $('quality').options) {
    const i = Number(opt.value); if (i < 0) continue;
    const q = qualityLevels.find((x) => x.index === i); if (!q) continue;
    const heavy = bw > 0 && levelRate(i) * 1.25 > bw;
    opt.textContent = q.label + (heavy ? ' · may pause' : '');
  }
}
$('quality').addEventListener('focus', markHeavyQualities);
$('quality').addEventListener('pointerdown', markHeavyQualities);

// ---- Applying the shared state to the local video -----------------------------
function applyState() {
  if (!state || !meta) return;
  const exp = expectedPos();
  if (state.paused) {
    if (!video.paused) video.pause();
    video.playbackRate = 1;
    if (Math.abs(video.currentTime - exp) > 0.3) video.currentTime = exp;
    stalled = false;
    releaseWakeLock();
  } else {
    if (Math.abs(video.currentTime - exp) > 1) video.currentTime = exp;
    if (video.paused) {
      video.play().then(() => $('tapToPlay').classList.add('hidden')).catch(() => $('tapToPlay').classList.remove('hidden'));
    }
    requestWakeLock();
  }
}

// Gentle drift correction: speed up/slow down by a few % instead of jumping.
setInterval(() => {
  if (!state || !meta || state.paused || video.paused || video.seeking) return;
  const drift = video.currentTime - expectedPos();
  if (Math.abs(drift) > 1.5) { video.currentTime = expectedPos(); video.playbackRate = 1; }
  else if (Math.abs(drift) > 0.12) video.playbackRate = drift > 0 ? 0.96 : 1.04;
  else video.playbackRate = 1;
}, 500);

$('tapToPlay').onclick = () => { $('tapToPlay').classList.add('hidden'); applyState(); };

// ---- Reporting this device's health to the room --------------------------------
function bufferAhead() {
  const b = video.buffered, ct = video.currentTime;
  for (let i = 0; i < b.length; i++) {
    if (b.start(i) <= ct + 0.5 && b.end(i) >= ct) return b.end(i) - ct;
  }
  return 0;
}
/**
 * After a Wi-Fi dip the buffer is full of low-quality video that would play for a minute or more.
 * Once the connection is clearly healthy again, swap that out for the sharp version.
 */
let lastUpgrade = 0;
let upgradeGraceUntil = 0;
function maybeUpgradeBuffered() {
  if (!hls || !hls.autoLevelEnabled || !state || state.paused) return;
  const playing = hls.currentLevel;
  if (playing < 0 || bufferAhead() < 30 || Date.now() - lastUpgrade < 30000) return;
  // Re-downloading what's loaded costs buffer: only when the connection has been solid
  // for a minute and a half, with twice the room the sharper version needs.
  const bw = lowBandwidth(90000);
  const top0 = hls.autoLevelCapping >= 0 ? hls.autoLevelCapping : hls.levels.length - 1;
  const plenty = levelRate(top0) * 3 <= bw; // a fast connection: no reason to wait after a pause
  if (!plenty && Date.now() - lastStallAt < 600000) return; // had a pause recently: smooth beats sharp
  const top = hls.autoLevelCapping >= 0 ? hls.autoLevelCapping : hls.levels.length - 1;
  let target = -1;
  for (let i = top; i > playing; i--) {
    if (levelRate(i) * 2 <= bw) { target = i; break; }
  }
  if (target < 0) return;
  const KEEP = 20; // seconds of what's already loaded to keep as a safety cushion
  const sc = hls.streamController;
  if (sc && typeof sc.flushMainBuffer === 'function' && typeof sc.getBufferedFrag === 'function') {
    // Only worth it if what's queued up after the cushion is lower quality than we can now get.
    const queued = sc.getBufferedFrag(video.currentTime + KEEP + 2);
    if (!queued || queued.level >= target) return;
    lastUpgrade = Date.now();
    if (typeof sc.abortCurrentFrag === 'function') sc.abortCurrentFrag();
    sc.flushMainBuffer(video.currentTime + KEEP, Number.POSITIVE_INFINITY); // hls.js re-downloads it, sharper
    return;
  }
  // Fallback: switch from the next chunk on (re-downloads everything after it).
  lastUpgrade = Date.now();
  upgradeGraceUntil = Date.now() + 12000;
  hls.nextLevel = target;
  hls.once(Hls.Events.LEVEL_SWITCHED, () => { if (hls) hls.loadLevel = -1; }); // back to automatic
}
const levelRate = (i) => hls.levels[i].averageBitrate || hls.levels[i].bitrate;

function reportStatus() {
  const visible = document.visibilityState !== 'hidden';
  if (!meta) { send({ t: 'status', movieId: null, visible }); return; }
  maybeUpgradeBuffered();
  rememberBandwidth();
  tuneAbrForBuffer();
  // During a quality upgrade the buffer is briefly short on purpose; real stalls still report via 'waiting'.
  const ahead = Date.now() < upgradeGraceUntil ? Math.max(bufferAhead(), 5) : bufferAhead();
  const dur = duration(); // the whole movie, even while it's still converting
  const lv = hls && hls.levels[hls.currentLevel];
  send({
    t: 'status', movieId: meta.id, ct: video.currentTime, buffer: ahead, visible, error: playerError,
    full: dur > 0 && video.currentTime + ahead >= dur - 1,
    stalled, quality: qualityText(lv) + (topReady.level >= 0 && Number.isFinite(topReady.to) && topReady.to < video.currentTime + 60 && lv && hls.currentLevel < topReady.level ? ' (1080p still converting)' : '') + (hls && lastLevelError && lastLevelError.at > Date.now() - 60000 && hls.levels[lastLevelError.level] ? ` (${labelFor(hls.levels[lastLevelError.level]).split(' · ')[0]} failed)` : ''), shaky: isShaky(),
    codec: lv && lv.videoCodec ? (/^(hvc1|hev1)/.test(lv.videoCodec) ? 'hevc' : 'avc') : '', bw: hls ? Math.round(Math.max(hls.bandwidthEstimate || 0, Meter.bps())) : 0, // (the speed actually measured on the downloads)
  });
}
setInterval(reportStatus, 1000);
video.addEventListener('waiting', () => {
  if (state && !state.paused) {
    if (!stalled && Date.now() > manualSwitchUntil) noteStall(); // (not a weak connection: a quality being changed)
    stalled = true;
    reportStatus();
  }
});
video.addEventListener('playing', () => { stalled = false; });
video.addEventListener('timeupdate', updateTime);
video.addEventListener('loadedmetadata', updateTime);
video.addEventListener('progress', paintSeek);
video.addEventListener('ended', () => {
  send({ t: 'pause', pos: video.duration || expectedPos() });
  if (meta) send({ t: 'ended', movieId: meta.id });
});

// ---- Controls --------------------------------------------------------------------
$('playBtn').onclick = () => {
  if (!state) return;
  if (state.wantPlay) send({ t: 'pause', pos: expectedPos() });
  else send({ t: 'play', pos: video.currentTime });
};
$('back10').onclick = () => send({ t: 'seek', pos: Math.max(0, expectedPos() - 10) });
$('fwd10').onclick = () => send({ t: 'seek', pos: Math.min(duration() - 1, expectedPos() + 10) });
$('backBtn').onclick = () => {
  if (confirm('Go back to the movie list for both of you?')) send({ t: 'load', movieId: '' });
};

let seeking = false;
$('seek').addEventListener('input', () => {
  seeking = true;
  $('time').textContent = `${fmt(seekValue())} / ${fmt(duration())}`;
});
$('seek').addEventListener('change', () => {
  seeking = false;
  send({ t: 'seek', pos: seekValue() });
});
function seekValue() { return (Number($('seek').value) / 1000) * duration(); }
function duration() {
  // While a movie is still converting, the browser only knows the part that's done.
  const d = video.duration;
  if (meta && (meta.converting || !Number.isFinite(d) || !d)) return meta.duration || (Number.isFinite(d) ? d : 0);
  return d || (meta && meta.duration) || 0;
}

/** How far the movie has been converted so far (Infinity once it's finished). */
function convertedUpTo() {
  if (!meta || !meta.converting || !hls) return Infinity;
  const lv = hls.levels[hls.currentLevel >= 0 ? hls.currentLevel : 0];
  const d = lv && lv.details;
  if (!d || !d.live) return Infinity; // the playlist has its end marker: fully converted
  return d.totalduration || 0;
}

function updateTime() {
  if (seeking) return;
  const d = duration();
  const conv = convertedUpTo();
  $('time').textContent = `${fmt(video.currentTime)} / ${fmt(d)}${Number.isFinite(conv) ? ` · ready up to ${fmt(conv)}` : ''}`;
  $('seek').value = d ? String(Math.round((video.currentTime / d) * 1000)) : '0';
  paintSeek();
}
/** Seek bar shows what's played and how much is already loaded. */
function paintSeek() {
  const d = duration();
  const played = d ? (Number($('seek').value) / 10) : 0;
  const loaded = d ? Math.min(100, ((video.currentTime + bufferAhead()) / d) * 100) : 0;
  $('seek').style.setProperty('--played', `${played}%`);
  $('seek').style.setProperty('--loaded', `${Math.max(played, loaded)}%`);
}
function updatePlayButton() {
  const playing = !!(state && state.wantPlay);
  $('playBtn').innerHTML = playing ? ICONS.pause : ICONS.play;
  $('playBtn').setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

$('subsBtn').onclick = (e) => { e.stopPropagation(); toggleSubsMenu(); };

document.addEventListener('fullscreenchange', () => {
  $('fsBtn').innerHTML = document.fullscreenElement ? ICONS.exitFs : ICONS.fs;
});
$('fsBtn').onclick = async () => {
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  try {
    await $('stage').requestFullscreen({ navigationUI: 'hide' });
    if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
  } catch { /* not supported */ }
};

// Reactions are little cartoon versions of us.
const REACT_LABELS = { love: 'Heart eyes', laugh: 'Laughing', cry: 'Crying', shock: 'Shocked pup', kiss: 'Kiss' };
const FALLBACK_REACTS = { love: '😍', laugh: '😂', cry: '😭', shock: '😮', kiss: '😘' };
for (const key of (Art.fallback ? Object.keys(FALLBACK_REACTS) : Art.REACTIONS)) {
  const b = document.createElement('button');
  b.className = 'react';
  b.dataset.key = key;
  b.title = REACT_LABELS[key] || key;
  b.setAttribute('aria-label', b.title);
  if (Art.fallback) { b.textContent = FALLBACK_REACTS[key]; b.style.fontSize = '24px'; } else b.innerHTML = Art.reaction(key);
  b.onclick = (e) => { e.stopPropagation(); send({ t: 'react', emoji: key }); };
  $('reacts').appendChild(b);
}
function floatEmoji(key, from) {
  const el = document.createElement('div');
  el.className = 'floater';
  el.style.left = `${8 + Math.random() * 76}%`;
  const face = document.createElement('div');
  face.className = 'face';
  if (Art.REACTIONS.includes(key)) face.innerHTML = Art.reaction(key);
  else { face.textContent = (typeof FALLBACK_REACTS !== 'undefined' && FALLBACK_REACTS[key]) || key; face.style.cssText = 'font-size:52px;display:grid;place-items:center'; }
  el.appendChild(face);
  const s = document.createElement('small');
  s.textContent = petName(from);
  el.appendChild(s);
  $('floaters').appendChild(el);
  setTimeout(() => el.remove(), 3100);
}

document.addEventListener('keydown', (e) => {
  if (!meta || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); $('playBtn').click(); }
  else if (e.code === 'ArrowLeft') $('back10').click();
  else if (e.code === 'ArrowRight') $('fwd10').click();
  else if (e.code === 'KeyF') $('fsBtn').click();
});

// Show controls on tap/move, hide after a few seconds of playback.
let hideTimer = null;
function showChrome() {
  $('chrome').classList.remove('off');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (state && !state.paused && !seeking && $('funMenu').classList.contains('hidden') && !$('cuddleBtn').classList.contains('holding') && !$('stage').classList.contains('cuddle-asking')) $('chrome').classList.add('off');
  }, 3500);
}
$('stage').addEventListener('pointerdown', (e) => {
  const off = $('chrome').classList.contains('off');
  if (off) { e.preventDefault(); showChrome(); return; }
  if (e.target === video || e.target === $('stage') || e.target.classList.contains('chrome')) {
    $('chrome').classList.add('off');
  } else showChrome();
});
$('stage').addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') showChrome(); });

// ---- Status UI ------------------------------------------------------------------
function renderPeers() {
  const html = peers.map((p) => {
    const health = p.full || p.buffer >= 20 ? '' : p.buffer >= 5 ? 'warn' : 'bad';
    const parts = [escapeHtml(petName(p.name))];
    if (meta && p.ready) {
      if (p.quality) parts.push(p.quality);
      if (!p.quality && !p.full) parts.push('loading…');
      else {
        parts.push(p.full ? 'fully loaded' : `${Math.floor(p.buffer)}s ahead`);
        if (p.bw) parts.push(`${(p.bw / 1e6).toFixed(1)} Mbps`);
      }
    }
    return `<span class="peer"><span class="avatar">${Art.head(avatarFor(p))}</span><span class="dot ${meta && p.ready ? health : ''}"></span>${parts.join(' · ')}</span>`;
  }).join('');
  $('peersLib').innerHTML = html;
  $('peersPlayer').innerHTML = html;
}

function renderHold() {
  const el = $('hold');
  if (!state || !meta || !state.hold || state.hold.reason === 'countdown' || state.hold.reason === 'kisses') { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const need = state.hold.reason === 'starting' ? state.startBuffer : state.resumeTarget;
  const needFor = (p) => (state.hold.reason === 'starting' && p.shaky ? Math.max(need, 45) : need);
  const who = (state.hold.who || []).map(petName).join(' & ');
  const pup = personalInfo.dog || 'The pup';
  const conv = convertedUpTo();
  if (Number.isFinite(conv) && conv - expectedPos() < 12) {
    $('holdText').textContent = `The laptop is still converting this part of the movie (ready up to ${fmt(conv)}). It'll carry on in a moment.`;
  } else $('holdText').textContent = state.hold.reason === 'buffering'
    ? `${who || 'Someone'}'s Wi-Fi had a hiccup, so we've paused together. ${pup} is fetching a bigger buffer (${need}s) so it doesn't happen again.`
    : `${pup} is fetching the movie…${who ? ` (waiting for ${who})` : ''}`;
  $('holdBars').innerHTML = peers.map((p) => {
    let note = '';
    if (!p.ready) note = 'browsing the movie list';
    else if (p.error === 'needs-hevc') note = 'this browser can\'t play the movie';
    else if (p.error) note = 'playback problem';
    else if (!p.visible) note = 'app not on screen';
    else if (p.late) note = 'still loading, will catch up';
    const pct = p.full ? 100 : Math.min(100, (p.buffer / needFor(p)) * 100);
    return `<div class="hold-peer"><span class="avatar">${Art.head(avatarFor(p))}</span><div class="hold-peer-main">
      <div class="hold-peer-top"><b>${escapeHtml(petName(p.name))}</b><span class="muted">${note ? escapeHtml(note) : p.quality || ''}</span></div>
      ${note ? '' : `<div class="meter"><i style="width:${pct.toFixed(0)}%"></i></div>`}</div></div>`;
  }).join('');
  const waitingOnOthers = (state.hold.who || []).some((n) => n !== store.get('mn_name'));
  $('forceStart').classList.toggle('hidden', !waitingOnOthers);
  $('forceStart').textContent = state.hold.reason === 'starting' ? 'Start without waiting' : 'Carry on without waiting';
}

// ---- Misc ------------------------------------------------------------------------
async function requestWakeLock() {
  if (wakeLock || !('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* not allowed right now */ }
}
function releaseWakeLock() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { applyState(); if (state && !state.paused) requestWakeLock(); }
});

function fmt(s) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---- Host tools (only on the laptop running Movie Night) -------------------------
let hostInfo = null;
let pickedFile = null;
let currentDir = null;

function onWelcome(m) {
  // After an update the server restarts with new code: reload to pick it up.
  if (appVersion && appVersion !== m.version) { location.reload(); return; }
  appVersion = m.version;
  isHost = !!m.isHost;
  roleKnown = true;
  if (typeof Downloads !== 'undefined') setTimeout(() => Downloads.autoRun(), 2000);
  $('hostBar').classList.toggle('hidden', !isHost);
  if (typeof updateNotifyButton === 'function') updateNotifyButton();
  if (isHost) { loadHostInfo(); refreshMovies(); }
}

async function api(path, body) {
  let r;
  const go = () => fetch(path, body === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  try { r = await go(); } catch {
    // One retry: a connection dropping at the wrong moment is the usual cause.
    await new Promise((res) => setTimeout(res, 800));
    try { r = await go(); } catch { r = null; }
  }
  if (!r) {
    throw new Error("Can't reach Movie Night on this laptop. It may have stopped: click the Movie Night icon on your desktop.");
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Something went wrong (${r.status})`);
  return data;
}

async function loadHostInfo() {
  try {
    hostInfo = await api('/api/host/info');
    $('herLink').textContent = hostInfo.links.her || 'Start Tailscale on this laptop to get her link';
    $('copyLink').disabled = !hostInfo.links.her;
    renderHttpsNote();
    if (hostInfo.watchFolder) { $('watchPath').textContent = hostInfo.watchFolder; $('watchRow').classList.remove('hidden'); }
    if (!hostInfo.ffmpegFound) toast('FFmpeg is missing — run setup.bat once so movies can be prepared.', 8000);
    showRecentError(hostInfo.recentError);
  } catch (e) { toast(e.message); }
}

/** A problem was caught on the laptop: show it once so it can be screenshotted and fixed. */
function showRecentError(e) {
  if (!e || String(e.at) === store.get('mn_errSeen')) return;
  store.set('mn_errSeen', String(e.at));
  const box = document.createElement('div');
  box.className = 'error-note';
  box.innerHTML = '<b>Movie Night hit a problem (it kept running).</b> Please send a screenshot of this:<pre></pre><button class="ghost small">Close</button>';
  box.querySelector('pre').textContent = e.text;
  box.querySelector('button').onclick = () => box.remove();
  document.body.appendChild(box);
}

$('copyLink').onclick = async () => {
  if (!hostInfo || !hostInfo.links.her) return;
  try { await navigator.clipboard.writeText(hostInfo.links.her); toast('Copied! Send it to her on WhatsApp.'); }
  catch { prompt('Copy her link:', hostInfo.links.her); }
};

$('updateBtn').onclick = async () => {
  const btn = $('updateBtn');
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    const info = await api('/api/host/update');
    if (!info.newer) { toast(`You're up to date (version ${info.current}).`); return; }
    if (!confirm(`Update Movie Night from ${info.current} to ${info.latest}? It restarts in a few seconds.`)) return;
    btn.textContent = 'Updating…';
    await api('/api/host/update', {});
    toast('Updated! Restarting…');
  } catch (e) { toast(`Couldn't update: ${e.message}`, 7000); }
  finally { btn.disabled = false; btn.textContent = 'Check for updates'; }
};

// ---- Free up space (laptop) --------------------------------------------------------
const gb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
function renderSpace(r) {
  $('spaceTotal').textContent = `Movie Night is using ${gb(r.total)} for ${r.films.length} movie${r.films.length === 1 ? '' : 's'} and episodes.`;
  $('spaceExtra').classList.toggle('hidden', r.extra < 5e6);
  $('spaceExtraSize').textContent = gb(r.extra);
  const list = $('spaceList');
  list.innerHTML = '';
  for (const f of r.films) {
    const row = document.createElement('div');
    row.className = 'space-row' + (f.watched ? ' watched' : '');
    const name = document.createElement('span'); name.className = 'space-name'; name.textContent = (f.watched ? '✓ ' : '') + f.title;
    const size = document.createElement('span'); size.className = 'space-size'; size.textContent = gb(f.bytes);
    const del = document.createElement('button'); del.className = 'ghost small'; del.textContent = 'Delete';
    del.disabled = f.busy; if (f.busy) del.title = 'Playing or converting right now';
    del.onclick = async () => {
      if (!confirm(`Delete "${f.title}" from Movie Night (${gb(f.bytes)})? Your original movie file is not touched.`)) return;
      del.disabled = true;
      try { await api('/api/host/delete', { id: f.id }); toast(`Deleted - ${gb(f.bytes)} freed.`); openSpace(); } catch (e) { toast(e.message); del.disabled = false; }
    };
    row.append(name, size, del);
    list.appendChild(row);
  }
}
async function openSpace() {
  $('spaceDialog').classList.remove('hidden');
  try { renderSpace(await api('/api/host/storage', {})); } catch (e) { $('spaceTotal').textContent = e.message; }
}
$('spaceBtn').onclick = openSpace;
$('spaceClose').onclick = () => $('spaceDialog').classList.add('hidden');
$('spaceFree').onclick = async () => {
  const btn = $('spaceFree');
  btn.disabled = true; btn.textContent = 'Freeing…';
  try { const r = await api('/api/host/free-space', {}); toast(`Freed ${gb(r.freed)}.`); renderSpace(r); }
  catch (e) { toast(e.message); }
  finally { btn.disabled = false; btn.textContent = 'Free it up'; }
};

async function deleteMovie(mv) {
  if (!confirm(`Delete "${mv.title}" from Movie Night? Your original movie file is not touched.`)) return;
  try { await api('/api/host/delete', { id: mv.id }); toast('Deleted.'); } catch (e) { toast(e.message); }
}

// Conversion progress
let jobsExpanded = false;
let lastJobs = [];
function renderJobs(allJobs) {
  lastJobs = allJobs;
  const box = $('jobs');
  box.innerHTML = '';
  // Keep the home screen tidy: show what's converting now (and recent problems); fold the rest.
  const recent = (j) => j.finishedAt && Date.now() - j.finishedAt < 60000;
  const important = allJobs.filter((j) => j.status === 'running' || j.status === 'failed' || ((j.status === 'done' || j.status === 'cancelled') && recent(j)));
  const waiting = allJobs.filter((j) => j.status === 'queued');
  const jobs = jobsExpanded ? allJobs.filter((j) => j.status !== 'done' && j.status !== 'cancelled' || recent(j)) : important;
  for (const j of jobs) {
    const el = document.createElement('div');
    el.className = `job ${j.status}`;
    const p = j.progress;
    let detail = '', pct = 0;
    if (j.status === 'queued') detail = j.phase === 'backups' ? 'Backups: waiting until every movie is watchable' : j.priority ? 'Starting next (someone wants to watch it)' : 'Waiting its turn';
    else if (j.status === 'running') {
      if (p && p.steps) {
        pct = ((p.step - 1) + p.pct / 100) / p.steps * 100;
        detail = (j.ready ? (p.step === 1 ? 'Watchable now ✓ · converting ahead of you: ' : 'Ready to watch ✓ · making backups: ') : 'Making the version you\'ll watch: ') +
          `${p.label} (${p.step} of ${p.steps}) · ${p.pct}%` + (p.eta ? ` · this part ~${fmt(p.eta)} left` : '');
      } else detail = 'Starting…';
    } else if (j.status === 'done') { detail = j.phase === 'watch' && !j.complete ? 'Watchable ✓ · backups queued' : 'Ready to watch ✓'; pct = 100; }
    else if (j.status === 'cancelled') detail = 'Stopped';
    else if (j.status === 'failed') detail = 'Something went wrong';
    el.innerHTML = `<div class="job-top"><b></b><span class="muted small"></span><button class="ghost small"></button></div>
      ${j.status === 'running' || j.status === 'done' ? `<div class="meter"><i style="width:${pct.toFixed(1)}%"></i></div>` : ''}
      ${j.error ? '<pre></pre>' : ''}`;
    if (j.source && j.source.width && (j.status === 'running' || j.status === 'done')) {
      const srcP = Math.min(j.source.height, Math.round(j.source.width * 9 / 16));
      detail += ` · original file: ${j.source.width}×${j.source.height}` + (srcP < 700 ? ' (that\'s as sharp as this file goes)' : '');
    }
    el.querySelector('b').textContent = `${j.auto ? '📂 ' : ''}${j.phase === 'backups' ? 'Backups · ' : ''}${j.title}`;
    el.querySelector('.muted').textContent = detail;
    const btn = el.querySelector('button');
    if (j.status === 'running' || j.status === 'queued') {
      btn.textContent = 'Stop';
      btn.onclick = () => { if (confirm(`Stop preparing "${j.title}"?`)) api('/api/host/cancel', { id: j.id }).catch((e) => toast(e.message)); };
    } else {
      btn.textContent = 'Dismiss';
      btn.onclick = () => api('/api/host/clear', {}).catch(() => {});
    }
    if (j.error) el.querySelector('pre').textContent = j.error;
    box.appendChild(el);
  }
  renderJobsSummary(waiting);
}

function renderJobsSummary(waiting) {
  if (!waiting.length) return;
  const line = document.createElement('button');
  line.className = 'jobs-more';
  const watch = waiting.filter((j) => j.phase !== 'backups').length;
  const backups = waiting.length - watch;
  line.textContent = jobsExpanded ? 'Show less'
    : `${[watch ? `${watch} more waiting` : '', backups ? `${backups} backup${backups === 1 ? '' : 's'} to make` : ''].filter(Boolean).join(' · ')} · show`;
  line.onclick = () => { jobsExpanded = !jobsExpanded; renderJobs(lastJobs); };
  $('jobs').appendChild(line);
}
setInterval(() => { if (lastJobs.some((j) => j.finishedAt && Date.now() - j.finishedAt < 70000)) renderJobs(lastJobs); }, 15000);

// File picker
$('addMovieBtn').onclick = () => openPicker('movie');
$('pickerClose').onclick = closePicker;
$('picker').addEventListener('click', (e) => { if (e.target === $('picker')) closePicker(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('picker').classList.contains('hidden')) closePicker(); });
$('upBtn').onclick = () => { if (currentDir && currentDir.parent) browseTo(currentDir.parent); else browseTo(null); };
$('backToBrowse').onclick = () => { $('confirmView').classList.add('hidden'); $('browseView').classList.remove('hidden'); };

let pickerMode = { kind: 'movie' };
function openPicker(kind = 'movie', onPick = null) {
  pickerMode = { kind, onPick };
  $('picker').querySelector('.sheet-head b').textContent = kind === 'subs' ? 'Choose a subtitle file' : kind === 'folder' ? 'Choose the auto-add folder' : 'Add a movie';
  $('useFolder').classList.toggle('hidden', kind !== 'folder');
  $('picker').classList.remove('hidden');
  $('confirmView').classList.add('hidden');
  $('browseView').classList.remove('hidden');
  browseTo(store.get('mn_lastDir') || null);
}
function closePicker() { $('picker').classList.add('hidden'); }

async function browseTo(dir) {
  let data;
  try { data = await api(`/api/host/browse?kind=${pickerMode.kind}${dir ? `&dir=${encodeURIComponent(dir)}` : ''}`); }
  catch (e) { toast(e.message); return; }
  if (data.error && dir) { toast(data.error); if (dir !== null) return browseTo(null); }
  currentDir = data;
  if (data.dir) store.set('mn_lastDir', data.dir);
  const places = $('places');
  places.innerHTML = '';
  for (const p of data.places || []) {
    const b = document.createElement('button');
    b.textContent = p.label;
    b.onclick = () => browseTo(p.path);
    places.appendChild(b);
  }
  $('crumb').textContent = data.dir || 'Choose a place to look for your movie';
  $('useFolder').disabled = !data.dir;
  $('upBtn').disabled = !data.dir;
  const list = $('entries');
  list.innerHTML = '';
  if (!data.dir) {
    list.innerHTML = '<p class="muted small" style="padding:8px 10px">Your movies are usually in <b>Downloads</b> or <b>Videos</b>.</p>';
    return;
  }
  if (!data.entries.length) {
    list.innerHTML = '<p class="muted small" style="padding:8px 10px">No folders or movie files here.</p>';
  }
  for (const e of data.entries) {
    const b = document.createElement('button');
    b.className = `entry ${e.type}`;
    b.innerHTML = `<span>${e.type === 'dir' ? '📁' : '🎬'}</span><span class="name"></span><span class="muted small"></span>`;
    b.querySelector('.name').textContent = e.name;
    if (e.type === 'file') b.querySelector('.muted').textContent = fmtSize(e.size);
    b.onclick = () => (e.type === 'dir' ? browseTo(e.path) : pickerMode.kind === 'folder' ? null : pickFile(e));
    list.appendChild(b);
  }
  list.scrollTop = 0;
}

function pickFile(e) {
  if (pickerMode.kind === 'subs') { closePicker(); if (pickerMode.onPick) pickerMode.onPick(e); return; }
  pickedFile = e;
  loadSubChoices({ file: e.path });
  $('browseView').classList.add('hidden');
  $('confirmView').classList.remove('hidden');
  $('confirmFile').textContent = `${e.name} · ${fmtSize(e.size)}`;
  $('titleInput').value = e.title;
  $('optDenoise').checked = false;
  $('optQuick').checked = true;
  const confirmed = hostInfo && hostInfo.hevcConfirmed;
  $('optSkipAvc').checked = !!confirmed;
  const cannot = (hostInfo && hostInfo.cannotPlayHevc) || [];
  $('skipHint').textContent = confirmed
    ? 'Every device you two use can play HEVC, so the H.264 backups aren\'t needed.'
    : cannot.length
      ? `Keep the backups: ${cannot.join(', ')} can't play HEVC. (On the laptop, Chrome can.)`
      : 'Keep the backups until her tablet has opened Movie Night. The app checks each device and ticks this for you.';
  $('titleInput').focus();
}

$('startPrep').onclick = async () => {
  if (!pickedFile) return;
  try {
    await api('/api/host/prepare', {
      file: pickedFile.path, title: $('titleInput').value.trim(),
      denoise: $('optDenoise').checked, skipAvc: $('optSkipAvc').checked, quick: $('optQuick').checked,
      subtitles: $('subsChoices')._items ? chosenSubs($('subsChoices')) : null,
    });
    closePicker();
    toast('Preparing in the background. You can keep using your laptop.');
  } catch (e) { toast(e.message); }
};

function fmtSize(bytes) {
  if (!bytes) return '';
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

let toastTimer = null;
function toast(text, ms = 4000) {
  const t = $('toast');
  t.textContent = text;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

// ---- Personal touches -----------------------------------------------------------
let personalInfo = { him: '', her: '', himLogins: [], herLogins: [], guessed: [], others: [], dog: '', since: '', nights: 0, photos: [] };
/** 'him' | 'her' | null for a sign-in name (or a pet name). */
function whoIs(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  const eq = (x) => x && String(x).trim().toLowerCase() === n;
  if ((personalInfo.himLogins || []).some(eq)) return 'him';
  if ((personalInfo.herLogins || []).some(eq)) return 'her';
  if (eq(personalInfo.him)) return 'him';
  if (eq(personalInfo.her)) return 'her';
  return null;
}
/** The pet name from Personalize for this person, else the name they signed in with. */
function petName(name) {
  const w = whoIs(name);
  return (w === 'him' && personalInfo.him) || (w === 'her' && personalInfo.her) || name;
}

const CAPTIONS = { cinema: 'Popcorn date', space: 'Lost in space', horror: 'Scary movie night', heroes: 'Superhero duo', romance: 'Under the stars', pirates: 'Pirates of the sofa' };
const TILTS = [-3, 2, -1.5, 3, -2.5, 1.5, -1, 2.5];

function polaroid(inner, caption, i) {
  const tilt = TILTS[i % TILTS.length];
  return `<figure class="polaroid" style="--tilt:${tilt}deg;--delay:${-(i * 1.3)}s">
    <span class="pin">${Art.bowSvg()}</span><div class="pic">${inner}</div><figcaption>${escapeHtml(caption)}</figcaption></figure>`;
}

function collageItems() {
  if (!Art.SCENES.length && !personalInfo.photos.length) return [];
  const items = Art.SCENES.map((n) => ({ html: Art.scene(n), cap: CAPTIONS[n] || '' }));
  // Mix in your real photos (from the private personal\photos folder on the laptop).
  const photos = [...personalInfo.photos.map((src) => ({ html: `<img src="${src}" alt="" loading="lazy">`, cap: '♡' })),
    ...(typeof extraMoments === 'function' ? extraMoments() : [])];
  const out = [];
  const n = Math.max(items.length, photos.length);
  for (let i = 0; i < n; i++) {
    if (items[i]) out.push(items[i]);
    if (photos[i]) out.push(photos[i]);
  }
  return out;
}

function drawArt() {
  for (const el of document.querySelectorAll('.title-bow')) el.innerHTML = Art.bowSvg();
  $('joinArt').innerHTML = Art.couple();
  $('emptyArt').innerHTML = Art.couple('laugh');
  $('holdArt').innerHTML = Art.fetchingPup();
  $('errorArt').innerHTML = Art.reaction('shock');
  const items = collageItems();
  // Join screen: a wall of polaroids.
  const wall = [];
  for (let i = 0; i < (items.length ? 18 : 0); i++) wall.push(polaroid(items[i % items.length].html, items[i % items.length].cap, i));
  $('joinCollage').innerHTML = wall.join('');
  // Library: a slowly drifting strip (doubled so it loops seamlessly).
  const strip = items.map((it, i) => polaroid(it.html, it.cap, i)).join('');
  $('strip').innerHTML = strip + strip;
}

async function loadPersonal() {
  try {
    const r = await fetch('/api/personal', { cache: 'no-store' });
    if (r.ok) personalInfo = await r.json();
  } catch { /* offline */ }
  const names = personalInfo.him && personalInfo.her ? `${personalInfo.him} & ${personalInfo.her}'s Movie Night` : 'Movie Night';
  for (const el of document.querySelectorAll('.couple-title')) el.textContent = names;
  document.title = names;
  const bits = [];
  if (personalInfo.since) {
    const days = Math.floor((Date.now() - new Date(`${personalInfo.since}T00:00:00`)) / 86400000);
    if (days >= 0) bits.push(`Together <b>${days.toLocaleString()} days</b>`);
  }
  if (personalInfo.nights) bits.push(`Movie night <b>#${personalInfo.nights}</b>`);
  if (personalInfo.dog) bits.push(`<b>${escapeHtml(personalInfo.dog)}</b> approved 🐾`);
  $('tidbits').innerHTML = bits.map((b) => `<span>${b}</span>`).join(' · ');
  $('tidbits').classList.toggle('hidden', !bits.length);
  drawArt();
}

function renderIntermission() {
  if (typeof renderSnackBreak === 'function' && renderSnackBreak()) return; // a snack break is on
  const el = $('intermission');
  if (el.classList.contains('snack')) return;
  if (!el.textContent.trim() || el.children.length > 1) el.innerHTML = `<span class="title-bow">${Art.bowSvg()}</span>Intermission`;
  const show = !!(state && meta && state.paused && !state.wantPlay && !state.hold && video.currentTime > 5);
  el.classList.toggle('hidden', !show);
}

// Personalize dialog (laptop only)
$('personalBtn').onclick = () => {
  $('pHim').value = personalInfo.him || store.get('mn_name') || '';
  $('pHer').value = personalInfo.her || '';
  loginDraft = { him: [...(personalInfo.himLogins || [])], her: [...(personalInfo.herLogins || [])] };
  if (!loginDraft.him.length && store.get('mn_name')) loginDraft.him.push(store.get('mn_name'));
  renderLoginChips();
  $('pDog').value = personalInfo.dog || '';
  $('pSince').value = personalInfo.since || '';
  $('settings').classList.remove('hidden');
  $('pHer').focus();
};
/** Sign-in names seen anywhere (devices online now, time zones, diary, wheel…). */
function knownSignInNames() {
  const f = typeof fstate !== 'undefined' ? fstate : {};
  return [...new Set([store.get('mn_name'), ...peers.map((p) => p.name), ...Object.keys(f.people || {}),
    ...(f.diary || []).flatMap((e) => Object.keys(e.ratings || {})), ...(personalInfo.himLogins || []), ...(personalInfo.herLogins || [])]
    .filter((n) => n && !/^(host|guest)$/i.test(n)))];
}
let loginDraft = { him: [], her: [] };
function renderLoginChips() {
  const known = knownSignInNames();
  for (const who of ['him', 'her']) {
    const box = $(who === 'him' ? 'pHimLogins' : 'pHerLogins');
    const other = who === 'him' ? 'her' : 'him';
    const free = known.filter((n) => !loginDraft.him.includes(n) && !loginDraft.her.includes(n));
    box.innerHTML = `${loginDraft[who].map((n) => `<span class="chip">${escapeHtml(n)}<button data-rm="${escapeHtml(n)}" aria-label="Remove ${escapeHtml(n)}">✕</button></span>`).join('')}
      <select aria-label="Add a sign-in name"><option value="">＋ add a name</option>${free.map((n) => `<option>${escapeHtml(n)}</option>`).join('')}
      ${known.filter((n) => loginDraft[other].includes(n)).map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)} (move here)</option>`).join('')}</select>`;
    for (const b of box.querySelectorAll('[data-rm]')) b.onclick = () => { loginDraft[who] = loginDraft[who].filter((x) => x !== b.dataset.rm); renderLoginChips(); };
    box.querySelector('select').onchange = (e) => {
      const n = e.target.value;
      if (!n) return;
      loginDraft[other] = loginDraft[other].filter((x) => x !== n);
      loginDraft[who] = [...new Set([...loginDraft[who], n])];
      renderLoginChips();
    };
  }
}

/** On the laptop: a name we're not sure about joined -> ask once who it is. */
const askedWho = new Set();
function askWhoIsWho() {
  if (!isHost || meta || !$('settings').classList.contains('hidden') || $('whoAsk')) return; // not over a movie
  const dismissed = (store.get('mn_whoDismissed') || '').split('|');
  const assigned = [...(personalInfo.himLogins || []), ...(personalInfo.herLogins || []), ...(personalInfo.others || [])].map((x) => x.toLowerCase());
  const online = peers.map((p) => p.name).filter((n) => n && !/^(host|guest)$/i.test(n));
  const unsure = [...(personalInfo.guessed || []), ...online.filter((n) => !assigned.includes(n.toLowerCase()))]
    .find((n) => !askedWho.has(n) && !dismissed.includes(n));
  if (!unsure || (!personalInfo.him && !personalInfo.her && !personalInfo.himLogins.length)) return;
  askedWho.add(unsure);
  const el = document.createElement('div');
  el.id = 'whoAsk';
  el.className = 'who-ask';
  el.innerHTML = `<b>Who's "${escapeHtml(unsure)}"?</b><span class="muted small">Someone joined with this name. Tell Movie Night so it uses the right pet name.</span>
    <div class="row"><button class="ghost small" data-who="him">That's me${personalInfo.him ? ` (${escapeHtml(personalInfo.him)})` : ''}</button>
    <button class="ghost small" data-who="her">That's ${escapeHtml(personalInfo.her || 'her')}</button>
    <button class="ghost small" data-who="other">Someone else</button></div>`;
  document.body.appendChild(el);
  for (const b of el.querySelectorAll('[data-who]')) b.onclick = async () => {
    el.remove();
    if (b.dataset.who === 'other') store.set('mn_whoDismissed', [...dismissed, unsure].slice(-20).join('|'));
    try { await api('/api/host/personal', { assign: { name: unsure, who: b.dataset.who } }); } catch (e) { toast(e.message); }
  };
}
setInterval(askWhoIsWho, 4000);

$('settingsClose').onclick = () => $('settings').classList.add('hidden');
$('settings').addEventListener('click', (e) => { if (e.target === $('settings')) $('settings').classList.add('hidden'); });
$('savePersonal').onclick = async () => {
  try {
    await api('/api/host/personal', { him: $('pHim').value, her: $('pHer').value, himLogins: loginDraft.him, herLogins: loginDraft.her, dog: $('pDog').value, since: $('pSince').value });
    $('settings').classList.add('hidden');
    toast('Saved 🎀');
  } catch (e) { toast(e.message); }
};
$('openPhotos').onclick = async () => {
  try { await api('/api/host/open-photos', {}); toast('Drop photos in that folder, then refresh this page.', 6000); } catch (e) { toast(e.message); }
};

drawArt();

/** Whose little face to show next to a name. */
function avatarFor(p) {
  const w = whoIs(p.name);
  if (w) return w;
  return p.role === 'host' ? 'him' : 'her';
}

// ---- Playback problems on this device ------------------------------------------
let mediaErrors = 0;
const hevcSupport = canPlayHevc();

function setPlayerError(kind) {
  playerError = kind;
  const box = $('playError');
  if (!kind) { box.classList.add('hidden'); return; }
  const chrome = /Edg\//.test(navigator.userAgent) ? 'Microsoft Edge can\'t play this movie\'s format (HEVC) unless the "HEVC Video Extensions" app is installed. '
    : 'This browser can\'t play this movie\'s format (HEVC). ';
  $('playErrorText').textContent = kind === 'needs-hevc'
    ? `${chrome}The laptop is making a version this device can play - it starts here by itself when it's ready (usually 5-20 minutes). Or open Movie Night in Google Chrome, which may play it now.`
    : 'Something went wrong playing this movie on this device. Try going back to Movies and opening it again.';
  box.classList.remove('hidden');
  reportStatus();
}

$('forceStart').onclick = () => send({ t: 'force' });
document.addEventListener('visibilitychange', () => reportStatus());

// ---- Icons --------------------------------------------------------------------
const svgIcon = (d, extra = '') => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICONS = {
  play: svgIcon('<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>'),
  pause: svgIcon('<rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/>'),
  back10: svgIcon('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/><text x="12" y="15.6" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-family="system-ui,sans-serif" font-weight="700">10</text>'),
  fwd10: svgIcon('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/><text x="12" y="15.6" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-family="system-ui,sans-serif" font-weight="700">10</text>'),
  fs: svgIcon('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  exitFs: svgIcon('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  cc: svgIcon('<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M10.5 10.2a2.5 2.5 0 1 0 0 3.6M17 10.2a2.5 2.5 0 1 0 0 3.6"/>'),
  back: svgIcon('<path d="M15 5l-7 7 7 7"/>'),
};
$('back10').innerHTML = ICONS.back10; $('back10').setAttribute('aria-label', 'Back 10 seconds');
$('fwd10').innerHTML = ICONS.fwd10; $('fwd10').setAttribute('aria-label', 'Forward 10 seconds');
$('fsBtn').innerHTML = ICONS.fs; $('fsBtn').setAttribute('aria-label', 'Full screen');
$('subsBtn').innerHTML = ICONS.cc; $('subsBtn').setAttribute('aria-label', 'Subtitles');
$('backBtn').innerHTML = `${ICONS.back}<span>Movies</span>`;
updatePlayButton();

// ---- Only one of each of us at a time ------------------------------------------
let replaced = false;
function onReplaced() {
  replaced = true;
  try { video.pause(); } catch { /* ignore */ }
  if (hls) { hls.destroy(); hls = null; }
  releaseWakeLock();
  $('replacedArt').innerHTML = Art.reaction('shock');
  $('replaced').classList.remove('hidden');
}
$('useHere').onclick = () => location.reload();

// ---- Install as an app ------------------------------------------------------------
let installPrompt = null;
// ---- Keep it smooth: cartoon pictures only animate while they're on screen ------------------
// (Each blinking eye or wagging tail makes the browser redraw its whole picture every frame,
// textures included. Off-screen ones were doing that for nothing.)
(() => {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    // (tiny ones, like the faces in name bubbles, stay still: a blink that small isn't seen anyway)
    for (const e of entries) e.target.classList.toggle('mn-off', !e.isIntersecting || (e.boundingClientRect.width > 0 && e.boundingClientRect.width < 56 && !e.target.closest('.react, .floater')));
  }, { rootMargin: '120px' });
  const watch = (root) => {
    for (const svg of root.querySelectorAll ? root.querySelectorAll('svg:not([data-io])') : []) {
      if (svg.parentElement && svg.parentElement.closest('svg')) continue; // only whole pictures
      svg.setAttribute('data-io', '');
      io.observe(svg);
    }
  };
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; watch(document.body); });
  }).observe(document.body, { childList: true, subtree: true });
  watch(document.body);
})();

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* not critical */ });
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('installBtn').classList.remove('hidden');
});
$('installBtn').onclick = async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  const choice = await installPrompt.userChoice.catch(() => null);
  if (choice && choice.outcome === 'accepted') $('installBtn').classList.add('hidden');
  installPrompt = null;
};
window.addEventListener('appinstalled', () => {
  $('installBtn').classList.add('hidden');
  toast('Installed! Movie Night now has its own icon 🎀');
});

/** On the laptop: how her link works (no Tailscale needed on her side), and whether Movie Night starts by itself. */
function renderHttpsNote() {
  const el = $('httpsNote');
  const h = hostInfo && hostInfo.https;
  const a = hostInfo && hostInfo.autostart;
  const parts = [];
  if (a && a.supported && !a.on) {
    parts.push(`<div class="note-line"><span>⚠️ Movie Night isn't set to start by itself${a.disabled ? ' (it\'s switched off in Windows Startup apps)' : ''}, so you'd have to open it each time.</span>
      <button class="ghost small" id="autoFix">Start it with Windows</button></div>`);
  }
  if (h && h.status === 'needs-enable') {
    parts.push(`<div class="note-line"><span>🌍 ${h.mode === 'anywhere' ? 'So her link opens on her phone <b>without Tailscale</b>' : 'So her link is secure (https)'}, Tailscale needs a one-time OK. Click it, press the button there, then come back.</span>
      <a class="ghost small" href="${h.enableUrl}" target="_blank" rel="noopener">Open Tailscale</a>
      <button class="ghost small" id="httpsRetry">I've done it — check again</button></div>`);
  } else if (h && h.status === 'ok') {
    parts.push(h.mode === 'anywhere'
      ? `<div class="note-line ok"><span>🌍 Her link opens anywhere — <b>she doesn't need Tailscale</b> on her phone. Only send it to her: anyone with the full link could join you.</span>
        <button class="ghost small" id="herPrivate">Tailscale devices only</button></div>`
      : `<div class="note-line ok"><span>🔒 Private: only your Tailscale devices can open her link, so she needs Tailscale on.</span>
        <button class="ghost small" id="herAnywhere">Let her open it without Tailscale</button></div>`);
  } else if (h && h.status !== 'checking' && hostInfo.links.her !== undefined) {
    parts.push(`<div class="note-line"><span>🔗 Her link needs Tailscale running on <b>this laptop</b> (not on hers). ${escapeHtml(h.detail || '')}</span>
      <button class="ghost small" id="httpsRetry">Check again</button></div>`);
  }
  el.innerHTML = parts.join('');
  el.classList.toggle('hidden', !parts.length);
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  on('httpsRetry', async () => {
    $('httpsRetry').textContent = 'Checking…';
    try { await api('/api/host/https-retry', {}); } catch { /* shown below */ }
    await loadHostInfo();
    if (hostInfo.https.status === 'ok') toast(hostInfo.https.mode === 'anywhere' ? 'Done! Her link now opens on her phone without Tailscale.' : 'Her link is secure now.', 7000);
  });
  const setMode = async (mode, btn) => {
    btn.textContent = 'Switching…'; btn.disabled = true;
    try { await api('/api/host/her-access', { mode }); } catch (e) { toast(e.message); }
    await loadHostInfo();
  };
  on('herPrivate', (e) => { if (confirm('Make her link private? She will need Tailscale switched on to open it.')) setMode('private', e.target); });
  on('herAnywhere', (e) => setMode('anywhere', e.target));
  on('autoFix', async () => {
    $('autoFix').textContent = 'Setting up…';
    try { await api('/api/host/autostart-fix', {}); } catch (e) { toast(e.message); }
    await loadHostInfo();
    toast(hostInfo.autostart && hostInfo.autostart.on ? 'Done: Movie Night now starts by itself when you sign in to Windows.' : "Windows didn't allow it. Open Task Manager → Startup apps and switch Movie Night on.", 8000);
  });
}

// ---- Subtitles ------------------------------------------------------------------
/** meta.subtitles used to be one file name; now it's a list. */
function subsOf(mv) {
  if (!mv || !mv.subtitles) return [];
  if (typeof mv.subtitles === 'string') return [{ file: mv.subtitles, label: 'Subtitles', lang: 'en' }];
  return mv.subtitles;
}
const subKey = (s) => `${s.lang}|${s.label}`;
const appliedOffset = new WeakMap();
let currentSubKey = 'off';
// A caption track added by anything other than us (e.g. hidden captions in a stream) stays off.
video.textTracks.addEventListener('addtrack', (e) => {
  const ours = [...video.querySelectorAll('track')].some((el) => el.track === e.track);
  if (!ours) e.track.mode = 'disabled';
});
let subOffset = 0;

function buildSubtitleTracks(mv) {
  for (const t of [...video.querySelectorAll('track')]) t.remove();
  const subs = subsOf(mv);
  $('subsBtn').classList.toggle('hidden', !subs.length);
  $('subsMenu').classList.add('hidden');
  subOffset = Number(store.get(`mn_suboff_${mv.id}`)) || 0;
  // The laptop re-timed these subtitles: a hand nudge made for the old timing would now push them off.
  const version = String(Math.max(0, ...subs.map((x) => x.retimed || 0)));
  if (subOffset && store.get(`mn_subv_${mv.id}`) !== version && version !== '0') {
    subOffset = 0;
    store.set(`mn_suboff_${mv.id}`, '0');
    toast('Subtitle timing was fixed automatically, so your timing nudge was reset.', 6000);
  }
  store.set(`mn_subv_${mv.id}`, version);
  for (const sub of subs) {
    const tr = document.createElement('track');
    tr.kind = 'subtitles';
    tr.label = sub.label;
    tr.srclang = sub.lang && sub.lang !== 'und' ? sub.lang : 'en';
    tr.src = `/library/${encodeURIComponent(mv.id)}/${sub.file}${sub.v ? `?v=${sub.v}` : ''}`;
    tr.dataset.key = subKey(sub);
    tr.addEventListener('load', applySubOffset);
    video.appendChild(tr);
  }
  applySubSize();
  selectSub(preferredSub(subs));
}

/** This device's choice: the same language/label as last time, else English, else the first. */
function preferredSub(subs) {
  const saved = store.get('mn_subChoice');
  if (saved === 'off' || (!saved && store.get('mn_subs') === 'off')) return 'off';
  if (!subs.length) return 'off';
  const exact = subs.find((x) => subKey(x) === saved);
  const sameLang = saved && subs.find((x) => x.lang === saved.split('|')[0]);
  return subKey(exact || sameLang || subs.find((x) => x.lang === 'en') || subs[0]);
}

function selectSub(key) {
  // Match tracks by label/language, not position: anything else that appears is switched off.
  const els = [...video.querySelectorAll('track')];
  for (const t of video.textTracks) {
    const el = els.find((e) => e.track === t);
    // 'hidden': the browser still times the lines, but we draw them ourselves (see drawSubs):
    // the browser's own drawing vanishes in full screen once the controls fade away.
    t.mode = el && el.dataset.key === key ? 'hidden' : 'disabled';
    if (el && el.dataset.key === key && !t._mnHooked) { t._mnHooked = true; t.addEventListener('cuechange', drawSubs); }
  }
  currentSubKey = key;
  drawSubs();
  $('subsBtn').classList.toggle('on', key !== 'off');
  setTimeout(applySubOffset, 300);
}

/**
 * Subtitles are drawn by Movie Night as text over the picture. (When nothing else is on
 * screen, Chrome hands a full-screen video straight to the graphics chip and its own
 * subtitles can disappear until the controls are shown again.)
 */
let lastSubsHtml = '';
function drawSubs() {
  const layer = $('subsLayer');
  if (!layer) return;
  const els = [...video.querySelectorAll('track')];
  const el = currentSubKey === 'off' ? null : els.find((e) => e.dataset.key === currentSubKey);
  const cues = el && el.track && el.track.mode !== 'disabled' && el.track.activeCues ? [...el.track.activeCues] : [];
  const top = [], bottom = [];
  for (const c of cues) {
    let frag;
    try { frag = c.getCueAsHTML(); } catch { frag = document.createTextNode(c.text || ''); }
    const box = document.createElement('div');
    box.appendChild(frag);
    // Signs and song lyrics placed at the top (line under 50%) stay at the top.
    const atTop = typeof c.line === 'number' && c.snapToLines === false && c.line < 50;
    (atTop ? top : bottom).push(`<span class="sub-line">${box.innerHTML.replace(/\n/g, '<br>')}</span>`);
  }
  const html = `${top.join('')}|${bottom.join('')}`;
  if (html === lastSubsHtml) return;
  lastSubsHtml = html;
  layer.querySelector('.subs-top').innerHTML = top.join('');
  layer.querySelector('.subs-bottom').innerHTML = bottom.join('');
}
video.addEventListener('timeupdate', drawSubs);
video.addEventListener('seeked', drawSubs);

/** Shift every subtitle line by the timing nudge (positive = later). */
function applySubOffset() {
  for (const t of video.textTracks) {
    if (!t.cues || !t.cues.length) continue;
    const delta = subOffset - (appliedOffset.get(t) || 0);
    if (!delta) continue;
    for (const c of [...t.cues]) {
      c.startTime = Math.max(0, c.startTime + delta);
      c.endTime = Math.max(c.startTime + 0.1, c.endTime + delta);
    }
    appliedOffset.set(t, subOffset);
  }
  drawSubs();
}

function applySubSize() {
  const size = store.get('mn_subSize') || 'm';
  $('stage').classList.remove('subs-s', 'subs-m', 'subs-l');
  $('stage').classList.add(`subs-${size}`);
}

function toggleSubsMenu(force) {
  const menu = $('subsMenu');
  const open = force !== undefined ? force : menu.classList.contains('hidden');
  if (!open) { menu.classList.add('hidden'); return; }
  renderSubsMenu();
  menu.classList.remove('hidden');
  showChrome();
}

function renderSubsMenu() {
  const menu = $('subsMenu');
  const subs = subsOf(meta);
  const current = [...video.querySelectorAll('track')].find((el) => el.track && el.track.mode !== 'disabled');
  const currentKey = current ? current.dataset.key : 'off';
  const size = store.get('mn_subSize') || 'm';
  const off = subOffset === 0 ? 'On time' : `${subOffset > 0 ? '+' : '−'}${Math.abs(subOffset).toFixed(1)}s ${subOffset > 0 ? 'later' : 'earlier'}`;
  menu.innerHTML = `
    <h4>Subtitles</h4>
    <div>
      <button class="opt ${currentKey === 'off' ? 'on' : ''}" data-key="off">Off</button>
      ${subs.map((x) => `<button class="opt ${subKey(x) === currentKey ? 'on' : ''}" data-key="${escapeHtml(subKey(x))}">${escapeHtml(x.label)}</button>`).join('')}
    </div>
    <h4>Text size</h4>
    <div class="seg">${[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']].map(([k, l]) => `<button data-size="${k}" class="${size === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <h4>Timing</h4>
    <div class="timing"><button data-nudge="-0.5" aria-label="Show subtitles earlier">−½s</button><span>${off}</span><button data-nudge="0.5" aria-label="Show subtitles later">+½s</button>
      ${subOffset ? '<button data-nudge="reset">Reset</button>' : ''}</div>
    <p class="hint">Words appearing too early? Use +½s. Too late? Use −½s. Only changes your screen.</p>`;
  for (const b of menu.querySelectorAll('[data-key]')) b.onclick = () => {
    store.set('mn_subChoice', b.dataset.key);
    selectSub(b.dataset.key);
    renderSubsMenu();
  };
  for (const b of menu.querySelectorAll('[data-size]')) b.onclick = () => { store.set('mn_subSize', b.dataset.size); applySubSize(); renderSubsMenu(); };
  for (const b of menu.querySelectorAll('[data-nudge]')) b.onclick = () => {
    subOffset = b.dataset.nudge === 'reset' ? 0 : Math.round((subOffset + Number(b.dataset.nudge)) * 10) / 10;
    store.set(`mn_suboff_${meta.id}`, String(subOffset));
    applySubOffset();
    renderSubsMenu();
  };
}
document.addEventListener('pointerdown', (e) => {
  if (!$('subsMenu').classList.contains('hidden') && !e.target.closest('#subsMenu') && !e.target.closest('#subsBtn')) toggleSubsMenu(false);
});

/** Subtitles were added on the laptop while a movie is open: show them without interrupting playback. */
function syncOpenMovieSubs() {
  if (!meta) return;
  const fresh = movies.find((m) => m.id === meta.id);
  if (fresh && meta.converting && !fresh.converting) { meta.converting = false; meta.partial = fresh.partial; updateTime(); }
  if (!fresh || JSON.stringify(subsOf(fresh)) === JSON.stringify(subsOf(meta))) return;
  const had = subsOf(meta).length;
  meta = fresh;
  buildSubtitleTracks(meta);
  if (subsOf(meta).length > had) toast('New subtitles added. Tap CC to choose them.');
}

// Subtitle choices (Add movie dialog and Subtitles dialog)
function renderSubChoices(container, items, checked) {
  container._items = items;
  if (!items.length) { container.innerHTML = '<p class="muted small">No subtitles found inside this file or next to it. You can add a subtitle file later from the movie\'s CC+ button.</p>'; return; }
  container.innerHTML = items.map((it, i) => {
    const already = (container._existing || []).includes(it.label);
    const usable = (it.type === 'file' || it.textBased) && !already;
    const where = it.type === 'file' ? `file: ${it.name}` : `built in${it.forced ? ' · forced' : ''}${it.codec ? ` · ${it.codec}` : ''}`;
    return `<label class="check ${usable ? '' : 'disabled'}"><input type="checkbox" data-i="${i}" ${checked.has(i) && usable ? 'checked' : ''} ${usable ? '' : 'disabled'}>
      <span>${escapeHtml(it.label)} <span class="note">· ${escapeHtml(where)}${already ? ' · already added' : usable ? '' : ' · picture-based, can\'t be used'}</span></span></label>`;
  }).join('');
}
function chosenSubs(container) {
  return (container._items || []).filter((it, i) => { const cb = container.querySelector(`input[data-i="${i}"]`); return cb && cb.checked; })
    .map((it) => (it.type === 'track' ? { type: 'track', stream: it.stream, label: it.label, lang: it.lang } : { type: 'file', path: it.path, label: it.label, lang: it.lang }));
}
const sameSource = (a, b) => a.type === b.type && (a.type === 'track' ? a.stream === b.stream : a.path === b.path);

async function loadSubChoices({ file, id }) {
  const box = id ? $('subsAvailable') : $('subsChoices');
  box._items = null;
  box._existing = id && subsDialogMovie ? subsOf(subsDialogMovie).map((x) => x.label) : [];
  box.innerHTML = '<p class="muted small">Looking for subtitles…</p>';
  try {
    const src = await api(`/api/host/subsources?${id ? `id=${encodeURIComponent(id)}` : `file=${encodeURIComponent(file)}`}`);
    const items = [...src.files, ...src.tracks];
    const checked = new Set(id ? [] : items.map((it, i) => (src.defaults.some((d) => sameSource(d, it)) ? i : -1)).filter((i) => i >= 0));
    renderSubChoices(box, items, checked);
    if (id && src.sourceMissing) box.insertAdjacentHTML('afterbegin', '<p class="muted small">The original movie file has moved, so only subtitle files can be added.</p>');
  } catch (e) { box.innerHTML = `<p class="muted small">${escapeHtml(e.message)}</p>`; box._items = null; }
}

// Subtitles dialog for a movie already in the library
let subsDialogMovie = null;
function openSubsDialog(mv) {
  subsDialogMovie = mv;
  $('subsDialogTitle').textContent = `Subtitles · ${mv.title}`;
  renderCurrentSubs();
  $('subsDialog').classList.remove('hidden');
  loadSubChoices({ id: mv.id });
}
function renderCurrentSubs() {
  const subs = subsOf(subsDialogMovie);
  $('subsCurrent').innerHTML = subs.length
    ? subs.map((x) => `<span class="chip">${escapeHtml(x.label)}<button data-file="${escapeHtml(x.file)}" aria-label="Remove ${escapeHtml(x.label)}">✕</button></span>`).join('')
    : '<span class="muted small">None yet.</span>';
  for (const b of $('subsCurrent').querySelectorAll('button')) b.onclick = async () => {
    if (!confirm('Remove these subtitles?')) return;
    try {
      await api('/api/host/remove-subs', { id: subsDialogMovie.id, file: b.dataset.file });
      subsDialogMovie = { ...subsDialogMovie, subtitles: subsOf(subsDialogMovie).filter((x) => x.file !== b.dataset.file) };
      renderCurrentSubs();
      loadSubChoices({ id: subsDialogMovie.id });
    } catch (e) { toast(e.message); }
  };
}
$('subsDialogClose').onclick = () => $('subsDialog').classList.add('hidden');
$('subsDialog').addEventListener('click', (e) => { if (e.target === $('subsDialog')) $('subsDialog').classList.add('hidden'); });
$('subsBrowse').onclick = () => {
  const box = $('subsAvailable');
  openPicker('subs', (f) => {
    const items = box._items || [];
    const checked = new Set(items.map((it, i) => { const cb = box.querySelector(`input[data-i="${i}"]`); return cb && cb.checked ? i : -1; }).filter((i) => i >= 0));
    const lang = (f.name.match(/\.([a-z]{2,3})\.[a-z]+$/i) || [])[1] || '';
    items.unshift({ type: 'file', path: f.path, name: f.name, lang: lang.toLowerCase(), label: ({ en: 'English', eng: 'English', el: 'Greek', gre: 'Greek' })[lang.toLowerCase()] || 'Subtitles' });
    renderSubChoices(box, items, new Set([0, ...[...checked].map((i) => i + 1)]));
  });
};
$('subsAdd').onclick = async () => {
  const items = chosenSubs($('subsAvailable'));
  if (!items.length) { toast('Tick at least one subtitle, or choose a subtitle file.'); return; }
  $('subsAdd').disabled = true;
  $('subsAdd').textContent = 'Adding…';
  try {
    const r = await api('/api/host/add-subs', { id: subsDialogMovie.id, items });
    toast(`Added: ${r.added.map((x) => x.label).join(', ')}`);
    $('subsDialog').classList.add('hidden');
  } catch (e) { toast(e.message, 7000); }
  finally { $('subsAdd').disabled = false; $('subsAdd').textContent = 'Add subtitles'; }
};

/**
 * With minutes already loaded, it's safe to aim higher: be braver about switching up
 * the more buffer there is (a dip can't cause a pause before quality drops back).
 */
function tuneAbrForBuffer() {
  if (!hls || !hls.levels.length) return;
  const ahead = bufferAhead();
  // Shaky Wi-Fi (pauses here this week, or the speed dipping below what 360p needs): load far
  // ahead - up to 25 minutes - whenever the connection is good, so a long drop to 0.1 Mbps is
  // covered by what's already loaded. (360p is about 4 MB a minute, so this stays small.)
  if (!deepLoad && (isShaky() || (bwSamples.length > 5 && lowBandwidth(180000) < levelRate(0) * 1.3))) deepLoad = true;
  // ...but a connection that loads the best quality 3x faster than it plays doesn't need it (and a deep
  // cushion would only fill with lower quality that then has to be played through).
  const best = deviceMaxLevel >= 0 ? deviceMaxLevel : hls.levels.length - 1;
  const deep = deepLoad && !(bwSamples.length > 5 && lowBandwidth(90000) >= levelRate(best) * 3);
  hls.config.maxBufferLength = deep ? 1500 : 120;
  hls.config.maxMaxBufferLength = deep ? 1800 : 300;
  hls.config.maxBufferSize = (deep ? 140 : 120) * 1000 * 1000;
  updateSmoothCap(ahead);
  // Smooth first: going sharper needs plenty of spare speed; staying put is easy.
  hls.config.abrBandWidthUpFactor = isShaky() ? 0.55 : 0.65;
  hls.config.abrBandWidthFactor = ahead > 45 ? 0.9 : 0.8;
  // Don't panic on a short dip: with plenty loaded, keep a quality floor.
  // (If the connection really collapses, the buffer drains below these and the floor lifts.)
  const levels = hls.levels;
  const top = hls.autoLevelCapping >= 0 ? hls.autoLevelCapping : levels.length - 1;
  const firstAtLeast = (w) => { const i = levels.findIndex((l) => l.width >= w); return i < 0 ? top : Math.min(i, top); };
  // Stay at 1080p (at least the Lite version) as long as there's a safe cushion loaded.
  // Only if the cushion drops under ~12 s may it step down, so it never runs dry.
  const lowest1080 = levels.findIndex((l) => l.width >= 1900);
  // ...but only when the connection can actually carry it. On a ~1 Mbps phone a forced
  // 1080p just drains the cushion and pauses; better to drop to a light version and keep playing.
  const lite = lowest1080 >= 0 ? levels[Math.min(lowest1080, top)] : null;
  const carries = lite && lowest1080 <= top && lowBandwidth(90000) >= (lite.averageBitrate || lite.bitrate) * 1.4;
  let floor = ahead >= 12 && carries ? Math.min(lowest1080, top) : 0;
  hls.config.minAutoBitrate = floor > 0 ? levels[floor].maxBitrate || levels[floor].bitrate : 0;
}

/** "1080p HQ", or "480p ↗ 1080p HQ" while sharper video is being loaded after a dip. */
function qualityText(lv) {
  if (!lv) return '';
  const name = (l) => labelFor(l).split(' · ')[0];
  const next = hls && hls.levels[hls.nextLoadLevel];
  return next && next !== lv && (next.bitrate > lv.bitrate) ? `${name(lv)} ↗ ${name(next)}` : name(lv);
}

// ---- Steady mode for shaky connections --------------------------------------------
const bwSamples = []; // [time, bits/s] over the last minute
let lastStallAt = 0;
setInterval(() => {
  if (!hls || !hls.bandwidthEstimate || hls.currentLevel < 0) return;
  bwSamples.push([Date.now(), Math.max(hls.bandwidthEstimate, Meter.bps())]);
  while (bwSamples.length && bwSamples[0][0] < Date.now() - 180000) bwSamples.shift();
}, 2000);

/** The slowest the connection has been over the last `ms` (what we can really count on). */
function lowBandwidth(ms) {
  const recent = bwSamples.filter(([t]) => t > Date.now() - ms).map(([, b]) => b);
  if (!recent.length) return hls ? hls.bandwidthEstimate || 0 : 0;
  return Math.min(...recent);
}

/**
 * Smooth first. The sharpest version allowed right now is one the connection has carried,
 * with room to spare, for the last 90 seconds (even at its slowest moment). It comes down
 * straight away when the connection gets slow, and only goes back up one step at a time:
 * after 90 s of steady speed, with a minute loaded, and never within 10 minutes of a pause.
 * So a connection that keeps dropping to 0.3 Mbps simply stays at 360p and keeps playing.
 */
let deviceMaxLevel = -1;
let deepLoad = false; // loading far ahead (see tuneAbrForBuffer)
let smoothCap = -1;
let smoothCapRaisedAt = 0;
function updateSmoothCap(ahead) {
  if (!hls || !hls.levels.length || deviceMaxLevel < 0) return;
  if (!hls.autoLevelEnabled) { hls.autoLevelCapping = deviceMaxLevel; return; } // a quality picked by hand
  const low = lowBandwidth(90000);
  if (!low) return;
  let fit = 0;
  // Room to spare: long-distance links wobble, so a quality needs 1.6x its rate at the connection's slowest.
  for (let i = 0; i <= deviceMaxLevel; i++) if (levelRate(i) * 1.6 <= low) fit = i;
  if (smoothCap < 0) smoothCap = deviceMaxLevel; // the start: the starting-quality logic decides
  const history = bwSamples.length && bwSamples[0][0] < Date.now() - 85000;
  // "Plenty": even at its slowest, the connection loads this quality at least 3x faster than it plays.
  // Then there's no risk in it, whatever happened before (a fast connection shouldn't be held back).
  const plenty = (i) => levelRate(i) * 3 <= low;
  let roomy = -1;
  for (let i = 0; i <= deviceMaxLevel; i++) if (plenty(i)) roomy = i;
  // Shaky Wi-Fi: build a 5-minute cushion first, at a quality that loads 3x faster than it plays.
  if (deepLoad && ahead < 300) fit = Math.max(0, Math.min(fit, roomy));
  if (fit < smoothCap && (history || ahead < 30 || deepLoad)) smoothCap = fit;   // slow now: come down at once
  else if (fit > smoothCap && roomy > smoothCap && ahead >= 15) {
    smoothCap = Math.min(fit, roomy);                                // plenty of speed: straight back up
    smoothCapRaisedAt = Date.now();
  } else if (fit > smoothCap && history && ahead >= (deepLoad ? 300 : 60) && Date.now() - lastStallAt > 600000 && Date.now() - smoothCapRaisedAt > 120000) {
    smoothCap += 1;                                                  // borderline speed, steady for a while: one step up
    smoothCapRaisedAt = Date.now();
  }
  if (hls.autoLevelCapping !== smoothCap) hls.autoLevelCapping = Math.min(deviceMaxLevel, smoothCap);
}

/** The slowest the connection has been over the last 30 s (what we can count on). */
function safeBandwidth() {
  const recent = bwSamples.filter(([t]) => t > Date.now() - 30000).map(([, b]) => b);
  if (!recent.length) return hls ? hls.bandwidthEstimate || 0 : 0;
  return Math.min(...recent);
}

function noteStall() {
  lastStallAt = Date.now();
  deepLoad = true; // a pause on this device: from now on, build a big cushion
  if (hls && deviceMaxLevel >= 0 && hls.autoLevelEnabled) {
    smoothCap = Math.max(0, Math.min(smoothCap < 0 ? deviceMaxLevel : smoothCap, hls.currentLevel) - 1);
    hls.autoLevelCapping = smoothCap;
  }
  let log = [];
  try { log = JSON.parse(store.get('mn_stalls') || '[]'); } catch { /* ignore */ }
  log = [...log.filter((t) => t > Date.now() - 7 * 86400000), Date.now()].slice(-20);
  store.set('mn_stalls', JSON.stringify(log));
}

/** Two or more pauses on this device in the last week: be careful. */
function isShaky() {
  try { return JSON.parse(store.get('mn_stalls') || '[]').filter((t) => t > Date.now() - 7 * 86400000).length >= 2; }
  catch { return false; }
}

// ---- Auto-add folder (laptop) -----------------------------------------------------
$('watchOpen').onclick = () => api('/api/host/open-watch-folder', {}).catch((e) => toast(e.message));
$('watchChange').onclick = () => {
  openPicker('folder');
  if (hostInfo && hostInfo.watchFolder) browseTo(hostInfo.watchFolder);
};
$('useFolder').onclick = async () => {
  if (!currentDir || !currentDir.dir) return;
  try {
    const r = await api('/api/host/watch-folder', { dir: currentDir.dir });
    closePicker();
    toast(`Auto-add folder: ${r.folder}`);
    loadHostInfo();
  } catch (e) { toast(e.message); }
};
