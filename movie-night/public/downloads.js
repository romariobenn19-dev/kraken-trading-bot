/* Movie Night - save a movie on this device.
 *
 * The movie is downloaded ahead of time (one quality, chosen by her) into this browser's storage.
 * When it's opened, the player reads it from here, so during the film the internet only carries the
 * tiny "play / pause / jump to 1:02:10" sync messages, reactions and chat.
 *
 * Stored in Cache Storage as "mn-dl-<movie id>", under /offline/<id>/... addresses that the service
 * worker (sw.js) answers from that cache. The master playlist is written last, so it only exists
 * once every piece is in. Downloads resume where they stopped (closing the app pauses them).
 */
'use strict';
const Downloads = (() => {
  const KEY = 'mn_dl';
  const PARALLEL = 4; // pieces at once (long-distance links are faster with a few connections)
  const cacheName = (id) => `mn-dl-${id}`;
  const enc = (id) => encodeURIComponent(id);
  const offBase = (id) => `/offline/${enc(id)}/`;
  const libBase = (id) => `/library/${enc(id)}/`;
  const isHevc = (codec) => /^(hvc|hev)/i.test(codec || '');
  let list = {};
  try { list = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { list = {}; }
  const active = new Map(); // id -> { stop, speed, err }
  const listeners = new Set();
  let saveTimer = 0;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode */ } };
  function changed(now) {
    clearTimeout(saveTimer);
    if (now) persist(); else saveTimer = setTimeout(persist, 1500);
    for (const f of listeners) { try { f(); } catch { /* a closed screen */ } }
  }
  const canWork = () => 'caches' in window && 'serviceWorker' in navigator;
  const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);

  /** Saved completely, and this device can play it from here. */
  function ready(id) {
    const d = list[id];
    if (!d || !d.done || !navigator.serviceWorker || !navigator.serviceWorker.controller) return false;
    if (isHevc(d.codec) && typeof hevcFailed !== 'undefined' && hevcFailed) return false;
    return true;
  }
  const src = (id) => `${offBase(id)}master.m3u8`;
  const info = (id) => list[id] || null;
  const job = (id) => active.get(id) || null;

  /** The versions of this movie that this device can play, with their sizes. */
  async function options(mv) {
    const hevcOk = !!mv.hevc && !(typeof hevcFailed !== 'undefined' && hevcFailed) && await hevcSupport.catch(() => false);
    // A version still being converted can't be saved yet; the finished ones can, even mid-conversion.
    // (A film from an older laptop version that doesn't say which are growing: wait for it to finish.)
    if (mv.converting && !Array.isArray(mv.growingDirs)) return [];
    const growing = new Set(mv.growingDirs || []);
    const all = (mv.renditions || [])
      .filter((r) => !growing.has(r.dir))
      .filter((r) => (isHevc(r.codec) ? hevcOk : !!mv.avc))
      .map((r) => ({ ...r, tag: (/^\d+p-(\w+)_/.exec(r.dir || '') || [])[1] || '', master: isHevc(r.codec) ? mv.hevc : mv.avc, bytes: Math.round(((r.avg || 0) * (mv.duration || 0)) / 8) }));
    // The same quality in both formats: keep the smaller (HEVC) file.
    const seen = new Set();
    return all
      .sort((a, b) => b.height - a.height || (isHevc(b.codec) ? 1 : 0) - (isHevc(a.codec) ? 1 : 0) || (b.avg || 0) - (a.avg || 0))
      .filter((o) => { const k = `${o.height}-${o.tag}`; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  /** What to save by default: full 1080p at a size that's quick to download. */
  function pickBest(opts) {
    return opts.find((o) => o.height >= 1000 && isHevc(o.codec) && !o.tag)
      || opts.find((o) => o.height >= 1000 && o.tag !== 'hq')
      || opts[0];
  }
  /** A friendly name for a version. */
  function nice(o, all = []) {
    if (o.tag === 'lite' && !all.some((x) => x !== o && x.height === o.height)) return o.label; // the only 1080p
    const what = o.tag === 'hq' ? 'sharpest' : o.tag === 'lite' ? 'quickest to save' : '';
    return `${o.label}${o.tag === 'lite' ? ' Lite' : o.tag === 'hq' ? ' HQ' : ''}${what ? ` · ${what}` : ''}`;
  }
  async function freeSpace() {
    try { const e = await navigator.storage.estimate(); return Math.max(0, (e.quota || 0) - (e.usage || 0)); } catch { return null; }
  }

  async function start(mv, r, auto = false) {
    if (!canWork()) throw new Error("This browser can't save movies");
    if (active.has(mv.id)) return;
    skip.delete(mv.id); saveSkip();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const title = (mv.tmdb && mv.tmdb.title) || mv.title;
    list[mv.id] = { id: mv.id, title, dir: r.dir, label: r.label, codec: r.codec, master: r.master, total: r.bytes, got: 0, pieces: 0, have: 0, done: false, at: Date.now(), auto: !!auto };
    changed(true);
    run(mv.id);
  }

  async function fetchOk(url) {
    const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) { const e = new Error(r.status === 404 ? 'not on the laptop any more' : `HTTP ${r.status}`); e.status = r.status; throw e; }
    return r;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---- Chrome's Background Fetch: the download carries on with the app closed or the screen off,
  // and Chrome waits out Wi-Fi drops by itself. Pieces go in batches (sw.js stores each batch and
  // starts the next), so the phone never holds a whole extra copy of the film while it saves.
  const BATCH = 120; // keep in step with sw.js
  const PLAN = '/offline/__plan__';
  // This browser refused it, or it never moved here: use the in-app download instead.
  let bgOff = (() => { try { return localStorage.getItem('mn_bg_off') === '1'; } catch { return false; } })();
  async function bgReg() {
    if (bgOff || !('BackgroundFetchManager' in window) || !navigator.serviceWorker || !navigator.serviceWorker.controller) return null;
    try { const reg = await navigator.serviceWorker.ready; return reg.backgroundFetch ? reg : null; } catch { return null; }
  }
  async function activeBg(reg, id) {
    for (const x of await reg.backgroundFetch.getIds()) {
      if (!x.startsWith(`mn~${id}~`)) continue;
      const r = await reg.backgroundFetch.get(x);
      if (r && !r.result) return r;
    }
    return null;
  }
  /** Returns false if Background Fetch can't be used here (then the in-app download does it all). */
  async function backgroundSave(id, d, j, cache, urls) {
    const reg = await bgReg();
    if (!reg) return false;
    const title = `Saving "${d.title}" for movie night`;
    if (!(await activeBg(reg, id))) {
      await cache.put(PLAN, new Response(JSON.stringify({ urls, title, batch: 0 }), { headers: { 'Content-Type': 'application/json' } }));
      try {
        await reg.backgroundFetch.fetch(`mn~${id}~0`, urls.slice(0, BATCH), { title, icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }] });
      } catch (e) {
        bgOff = true;
        await cache.delete(PLAN).catch(() => {});
        return false;
      }
    }
    j.bg = true; changed();
    const ch = 'BroadcastChannel' in window ? new BroadcastChannel('mn-dl') : null;
    let base = d.got || 0, idle = 0, lastDl = -1, movedAt = Date.now();
    const recent = [];
    try {
      await new Promise((resolve) => {
        let timer = 0;
        const finish = () => { clearInterval(timer); resolve(); };
        if (ch) ch.onmessage = (ev) => {
          const m = ev.data;
          if (!m || m.id !== id) return;
          if (m.t === 'stored') { d.have = Math.min(d.pieces, (d.have || 0) + m.n); base += m.bytes; d.got = base; changed(); if (!m.ok) finish(); }
          if (m.t === 'pieces-done') finish();
        };
        timer = setInterval(async () => {
          try {
            if (j.stop) {
              const cur = await activeBg(reg, id);
              if (cur) await cur.abort();
              await cache.delete(PLAN);
              finish(); return;
            }
            const cur = await activeBg(reg, id);
            if (!cur) { if (++idle > 20) finish(); return; } // between batches, or it gave up: check by hand
            idle = 0;
            // Not moving for a minute although we're online (some browsers never really start it):
            // stop it and save in the app instead.
            if (cur.downloaded !== lastDl) { lastDl = cur.downloaded; movedAt = Date.now(); }
            else if (navigator.onLine && document.visibilityState === 'visible' && Date.now() - movedAt > 60000) {
              await cur.abort().catch(() => {});
              await cache.delete(PLAN).catch(() => {});
              bgOff = true;
              try { if (!localStorage.getItem('mn_bg_ok')) localStorage.setItem('mn_bg_off', '1'); } catch { /* fine */ }
              finish(); return;
            }
            if (cur.downloaded > 0) { try { localStorage.setItem('mn_bg_ok', '1'); } catch { /* fine */ } }
            d.got = base + cur.downloaded;
            const t = performance.now();
            recent.push([t, d.got]);
            while (recent.length > 2 && recent[0][0] < t - 20000) recent.shift();
            const span = (t - recent[0][0]) / 1000;
            j.speed = span > 3 ? ((d.got - recent[0][1]) * 8) / span : j.speed;
            j.err = ''; changed();
          } catch { /* try again next tick */ }
        }, 1500);
      });
    } finally {
      if (ch) ch.close();
      j.bg = false;
    }
    return true;
  }
  /** Don't compete with a film being streamed right now (one that isn't saved here). */
  const streamingNow = () => typeof state !== 'undefined' && state && !state.paused && typeof meta !== 'undefined' && meta && !ready(meta.id);

  async function run(id) {
    const d = list[id];
    if (!d || d.done || active.has(id)) return;
    const j = { stop: false, speed: 0, err: '', waiting: false };
    active.set(id, j); changed();
    let lock = null;
    try { if (navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch { /* not allowed now */ }
    const relock = async () => { if (document.visibilityState === 'visible' && navigator.wakeLock && (!lock || lock.released)) { try { lock = await navigator.wakeLock.request('screen'); } catch { /* fine */ } } };
    document.addEventListener('visibilitychange', relock);
    try {
      const cache = await caches.open(cacheName(id));
      // A master playlist with only the saved version in it (so the player can't wander to others).
      const masterLines = (await (await fetchOk(libBase(id) + d.master)).text()).split(/\r?\n/);
      const master = [];
      for (let i = 0; i < masterLines.length; i++) {
        const l = masterLines[i];
        if (l.startsWith('#EXT-X-STREAM-INF')) { if ((masterLines[i + 1] || '').trim() === `${d.dir}/index.m3u8`) master.push(l, `${d.dir}/index.m3u8`); i++; }
        else if (l.trim() && l.startsWith('#')) master.push(l);
      }
      if (master.length < 3) throw new Error('that version is not on the laptop any more');
      const playlist = await (await fetchOk(`${libBase(id)}${d.dir}/index.m3u8`)).text();
      if (!/#EXT-X-ENDLIST/.test(playlist)) throw new Error('the laptop is still converting it - try again when it has finished');
      const files = [];
      const map = /#EXT-X-MAP:URI="([^"]+)"/.exec(playlist);
      if (map) files.push(map[1]);
      for (const l of playlist.split(/\r?\n/)) if (l.trim() && !l.startsWith('#')) files.push(l.trim());
      const have = new Set((await cache.keys()).map((r) => decodeURIComponent(new URL(r.url).pathname)));
      const key = (f) => `${offBase(id)}${d.dir}/${f}`;
      const todo = files.filter((f) => !have.has(decodeURIComponent(key(f))));
      d.pieces = files.length; d.have = files.length - todo.length;
      if (!d.have) d.got = 0;
      else if (!d.got && d.total) d.got = Math.round((d.total * d.have) / d.pieces);
      // On Chrome (her tablet): Chrome's own download manager does it, even with the app closed.
      if (todo.length > 8 && !streamingNow() && await backgroundSave(id, d, j, cache, todo.map((f) => `${libBase(id)}${d.dir}/${f}`))) {
        if (j.stop) return;
        const have2 = new Set((await cache.keys()).map((r) => decodeURIComponent(new URL(r.url).pathname)));
        todo.splice(0, todo.length, ...files.filter((f) => !have2.has(decodeURIComponent(key(f)))));
        d.have = files.length - todo.length;
        changed();
      }
      const recent = []; // [time, bytes] for the speed
      let next = 0;
      const worker = async () => {
        while (!j.stop && next < todo.length) {
          while (streamingNow() && !j.stop) { if (!j.waiting) { j.waiting = true; changed(); } await sleep(2000); }
          if (j.waiting) { j.waiting = false; changed(); }
          if (j.stop) break;
          const f = todo[next++];
          for (let attempt = 0; ; attempt++) {
            try {
              const r = await fetchOk(`${libBase(id)}${d.dir}/${f}`);
              const buf = await r.arrayBuffer();
              await cache.put(key(f), new Response(buf, { headers: { 'Content-Type': f.endsWith('.m4s') ? 'video/iso.segment' : 'video/mp4', 'Content-Length': String(buf.byteLength) } }));
              d.got += buf.byteLength; d.have++;
              const t = performance.now(); recent.push([t, buf.byteLength]);
              while (recent.length && recent[0][0] < t - 15000) recent.shift();
              const span = recent.length > 1 ? (t - recent[0][0]) / 1000 : 0;
              j.speed = span > 1 ? (recent.slice(1).reduce((a, x) => a + x[1], 0) * 8) / span : 0;
              j.err = ''; changed();
              break;
            } catch (e) {
              if (e.name === 'QuotaExceededError') throw new Error('this device ran out of space');
              if (e.status === 404 || j.stop) throw e;
              j.err = 'Connection dropped - retrying…'; changed();
              await sleep(Math.min(30000, 1000 * 2 ** Math.min(attempt, 5))); // keep trying: Wi-Fi comes back
            }
          }
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      if (j.stop) return;
      await cache.delete(PLAN).catch(() => {});
      // Everything is in: the playlists go last (their presence means "complete").
      await cache.put(`${offBase(id)}${d.dir}/index.m3u8`, new Response(playlist, { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } }));
      await cache.put(src(id), new Response(`${master.join('\n')}\n`, { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } }));
      d.done = true; d.total = d.got || d.total; d.doneAt = Date.now();
      if (typeof toast === 'function') toast(`✓ "${d.title}" is saved on this device`, 6000);
    } catch (e) {
      j.err = e.message || 'Download failed';
      d.error = j.err;
      if (typeof toast === 'function') toast(`Couldn't save "${d.title}": ${j.err}`, 7000);
    } finally {
      document.removeEventListener('visibilitychange', relock);
      if (lock) lock.release().catch(() => {});
      const stopped = j.stop;
      active.delete(id);
      changed(true);
      if (!stopped) setTimeout(() => autoRun(), 3000);
    }
  }

  function pause(id) { const j = active.get(id); if (j) j.stop = true; }
  function resume(id) { const d = list[id]; if (d) { delete d.error; run(id); } }
  async function remove(id) {
    pause(id);
    for (let i = 0; i < 20 && active.has(id); i++) await sleep(100);
    try { const reg = await bgReg(); const cur = reg && await activeBg(reg, id); if (cur) await cur.abort(); } catch { /* nothing running */ }
    skip.add(id); saveSkip();
    try { await caches.delete(cacheName(id)); } catch { /* already gone */ }
    delete list[id];
    changed(true);
  }

  // ---- Save new movies automatically (her tablet) -------------------------------------------
  // The newest films are saved ahead of time, so they're already on her tablet on movie night.
  // At most 3 unwatched at once; films she has watched (auto-saved ones) make room for new ones.
  const AUTO_KEY = 'mn_dl_auto', SKIP_KEY = 'mn_dl_skip', MAX_AUTO = 3;
  let skip = new Set();
  try { skip = new Set(JSON.parse(localStorage.getItem(SKIP_KEY) || '[]')); } catch { /* fresh */ }
  const saveSkip = () => { try { localStorage.setItem(SKIP_KEY, JSON.stringify([...skip].slice(-300))); } catch { /* private mode */ } };
  const autoOn = () => { try { const v = localStorage.getItem(AUTO_KEY); return v == null ? true : v === '1'; } catch { return false; } };
  function setAuto(on) { try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* private mode */ } changed(); if (on) autoRun(); }
  let lastMovies = [], autoBusy = false;
  async function autoRun(movieList) {
    if (movieList) lastMovies = movieList;
    if (autoBusy || !canWork() || !autoOn() || typeof roleKnown === 'undefined' || !roleKnown || isHost) return;
    if (active.size || Object.values(list).some((d) => !d.done && !d.error)) return; // one at a time
    autoBusy = true;
    try {
      const unwatched = Object.values(list).filter((d) => d.auto && !d.watchedAt).length;
      if (unwatched >= MAX_AUTO) return;
      const cand = lastMovies.filter((m) => !m.converting && !m.partial && !list[m.id] && !skip.has(m.id)).slice(0, MAX_AUTO - unwatched);
      for (const mv of cand) {
        const opts = await options(mv);
        if (!opts.length) continue;
        const o = pickBest(opts);
        const need = o.bytes * 1.15 + 1.5e9; // and leave her tablet some room
        let free = await freeSpace();
        while (free != null && free < need) {
          const old = Object.values(list).filter((d) => d.auto && d.done && d.watchedAt).sort((a, b) => a.watchedAt - b.watchedAt)[0];
          if (!old) break;
          await remove(old.id);
          free = await freeSpace();
        }
        if (free != null && free < need) continue;
        await start(mv, o, true);
        return;
      }
    } finally { autoBusy = false; }
  }
  /** She finished watching it: an auto-saved copy can make room for the next film. */
  function markWatched(id) { if (list[id] && !list[id].watchedAt) { list[id].watchedAt = Date.now(); changed(true); setTimeout(() => autoRun(), 5000); } }

  // On start: forget copies the browser has cleared, and carry on with unfinished downloads.
  (async () => {
    if (!canWork()) return;
    for (const id of Object.keys(list)) {
      const d = list[id];
      const has = await caches.has(cacheName(id)).catch(() => true);
      if (!has && d.done) { delete list[id]; continue; }
      if (!d.done && !d.error) setTimeout(() => run(id), 4000);
    }
    changed(true);
  })();

  return { ready, src, info, job, options, pickBest, nice, freeSpace, start, pause, resume, remove, gb, autoRun, autoOn, setAuto, markWatched, all: () => Object.values(list), on: (f) => listeners.add(f), off: (f) => listeners.delete(f), isHevc };
})();

// ---- The "Save to this device" sheet --------------------------------------------------------
let dlOpenFor = null;
function dlBadge(mv) {
  const d = Downloads.info(mv.id), j = Downloads.job(mv.id);
  if (!d) return '⬇';
  if (d.done) return '✓ Saved';
  if (j) return `⬇ ${Math.floor(((d.have || 0) / Math.max(1, d.pieces || 1)) * 100)}%`;
  return '⬇ Paused';
}
function refreshDlBadges() {
  for (const el of document.querySelectorAll('[data-dl]')) {
    const mv = movies.find((m) => m.id === el.dataset.dl);
    if (mv) { el.textContent = dlBadge(mv); el.classList.toggle('on', !!(Downloads.info(mv.id) || {}).done); }
  }
}
Downloads.on(() => { refreshDlBadges(); if (dlOpenFor) renderDlSheet(); });

function openDlSheet(mv) { dlOpenFor = mv; renderDlSheet(); $('dlDialog').classList.remove('hidden'); }
$('dlClose').onclick = () => { dlOpenFor = null; $('dlDialog').classList.add('hidden'); };

async function renderDlSheet() {
  const mv = dlOpenFor;
  if (!mv) return;
  const body = $('dlBody');
  const d = Downloads.info(mv.id), j = Downloads.job(mv.id);
  const name = (mv.tmdb && mv.tmdb.title) || mv.title;
  const h = (s) => escapeHtml(String(s));
  let html = `<p><b>${h(name)}</b></p>`;
  if (d && d.done) {
    html += `<p class="dl-ok">✓ Saved on this device · ${h(d.label)} · ${Downloads.gb(d.total)}</p>
      <p class="muted small">It plays from here: during the film your internet only keeps the two of you in sync.</p>
      <div class="dl-buttons"><button class="ghost" data-act="remove">Remove from this device</button></div>`;
  } else if (d) {
    const pct = Math.floor(((d.have || 0) / Math.max(1, d.pieces || 1)) * 100);
    const left = j && j.speed > 0 ? Math.max(0, (d.total - d.got) * 8 / j.speed) : 0;
    const status = j ? (j.waiting ? 'Waiting while you watch something else…' : j.err || (j.speed ? `${(j.speed / 1e6).toFixed(1)} Mbps${left ? ` · about ${left > 3600 ? `${Math.floor(left / 3600)} h ${Math.round((left % 3600) / 60)} min` : `${Math.max(1, Math.round(left / 60))} min`} left` : ''}` : 'Starting…'))
      : d.error ? `Stopped: ${d.error}` : 'Paused';
    html += `<p>Saving ${h(d.label)} · ${Downloads.gb(d.got || 0)} of about ${Downloads.gb(d.total)}</p>
      <div class="dl-bar"><i style="width:${pct}%"></i></div>
      <p class="muted small">${h(status)}</p>
      <p class="muted small">${j && j.bg ? 'Saving in the background: you can close Movie Night or turn the screen off. If the Wi-Fi drops, it carries on when it\'s back.' : 'Keep Movie Night open while it saves (the screen stays on by itself). If it closes, it carries on from where it stopped next time.'}</p>
      <div class="dl-buttons">${j ? '<button class="ghost" data-act="pause">Pause</button>' : '<button class="primary" data-act="resume">Carry on</button>'}<button class="ghost" data-act="remove">Cancel and delete</button></div>`;
  } else {
    const opts = await Downloads.options(mv);
    if (dlOpenFor !== mv) return;
    const free = await Downloads.freeSpace();
    html += `<p class="muted small">Save it here ahead of time and it plays from this device: during the film your internet only keeps you in sync, so a weak connection can't make it buffer or go blurry.</p>`;
    if ((mv.converting || mv.partial) && !opts.length) html += '<p class="muted small">The laptop is still getting this one ready. The first version she can save appears here as soon as it\'s finished.</p>';
    else if (!opts.length) html += '<p class="muted small">There is no version this device can save yet.</p>';
    else {
      const best = Downloads.pickBest(opts);
      const speed = dlSpeedGuess();
      const eta = (b) => { if (!speed) return ''; const s = (b * 8) / speed; return ` · about ${s > 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`}`; };
      html += '<div class="dl-opts">';
      for (const [i, o] of opts.entries()) {
        const fits = free == null || o.bytes * 1.1 < free;
        html += `<button class="dl-opt ${o === best ? 'best' : ''}" data-i="${i}" ${fits ? '' : 'disabled'}><b>${h(Downloads.nice(o, opts))}${o === best ? ' <span class="dl-rec">Recommended</span>' : ''}</b><span>${Downloads.gb(o.bytes)}${fits ? eta(o.bytes) : ' · not enough space'}</span></button>`;
      }
      html += '</div>';
      if (speed) html += `<p class="muted small">Times are from this device's last download speed (${(speed / 1e6).toFixed(1)} Mbps).</p>`;
      const top = Math.max(...opts.map((o) => o.height));
      const busy = mv.converting || mv.partial;
      if (busy) html += `<p class="muted small">⏳ The laptop is still making the other versions of this film${top < 1000 ? ' (1080p may appear here soon)' : ''}. The ones above are finished and can be saved now.</p>`;
      else if (top < 1000 && mv.height && mv.height < 1000) html += `<p class="muted small">ℹ️ The laptop's original file of this film is ${h(mv.height)}p, so ${h(top)}p is as sharp as it gets. For 1080p, add a 1080p copy of the film.</p>`;
      else if (top < 1000 && (mv.height || 0) >= 1000) html += `<p class="muted small">This film is 1080p on the laptop, but not yet in a format this device plays.</p><div class="dl-buttons"><button class="ghost" data-act="want1080">Ask the laptop for a 1080p copy</button></div>`;
      if (free != null) html += `<p class="muted small">Space Movie Night can use on this device: ${Downloads.gb(free)}</p>`;
    }
    body.innerHTML = html + dlOthersHtml(mv);
    body.querySelectorAll('.dl-opt').forEach((b) => { b.onclick = () => Downloads.start(mv, opts[Number(b.dataset.i)]).catch((e) => toast(e.message)); });
    wireDlButtons(body, mv);
    return;
  }
  body.innerHTML = html + dlOthersHtml(mv);
  wireDlButtons(body, mv);
}
/** Her last download speed (bits/s), remembered so the sheet can say how long a film takes. */
function dlSpeedGuess() { try { return Number(localStorage.getItem('mn_dl_speed')) || 0; } catch { return 0; } }
setInterval(() => {
  for (const d of Downloads.all()) { const j = Downloads.job(d.id); if (j && j.speed > 2e5) { try { localStorage.setItem('mn_dl_speed', String(Math.round(j.speed))); } catch { /* fine */ } } }
}, 10000);
function dlAutoHtml() {
  if (typeof isHost !== 'undefined' && isHost) return '';
  return `<label class="dl-auto"><input type="checkbox" id="dlAuto" ${Downloads.autoOn() ? 'checked' : ''}> <span><b>Save new movies here by themselves</b><br><span class="muted small">The newest 3 are saved ahead of time, so they're ready on movie night. Ones you've watched make room for new ones.</span></span></label>`;
}
function dlOthersHtml(mv) {
  const others = Downloads.all().filter((d) => d.id !== mv.id);
  if (!others.length) return dlAutoHtml();
  const used = others.reduce((a, d) => a + (d.got || 0), 0);
  return `<div class="field-title">Also on this device <span class="muted small">(${Downloads.gb(used)})</span></div>
    <div class="dl-list">${others.map((d) => `<div class="dl-row"><span>${escapeHtml(d.title)} <span class="muted small">· ${escapeHtml(d.label)} · ${d.done ? Downloads.gb(d.total) : Downloads.job(d.id) ? 'saving now' : 'not finished'}${d.watchedAt ? ' · watched' : ''}${movies.some((m) => m.id === d.id) ? '' : ' · no longer on the laptop'}</span></span><button class="ghost small" data-remove="${escapeHtml(d.id)}">Remove</button></div>`).join('')}</div>${dlAutoHtml()}`;
}
function wireDlButtons(body, mv) {
  const auto = body.querySelector('#dlAuto');
  if (auto) auto.onchange = () => Downloads.setAuto(auto.checked);
  body.querySelectorAll('[data-act]').forEach((b) => {
    b.onclick = () => {
      const a = b.dataset.act;
      if (a === 'pause') Downloads.pause(mv.id);
      else if (a === 'resume') Downloads.resume(mv.id);
      else if (a === 'want1080') { send({ t: 'want1080', movieId: mv.id }); b.disabled = true; b.textContent = 'Asked: the laptop is making it (usually 10-30 min)'; }
      else if (a === 'remove' && confirm('Remove the saved copy from this device? (It stays on the laptop, and you can still stream it.)')) Downloads.remove(mv.id);
    };
  });
  body.querySelectorAll('[data-remove]').forEach((b) => {
    b.onclick = () => { if (confirm('Remove this saved movie from this device?')) Downloads.remove(b.dataset.remove); };
  });
}
