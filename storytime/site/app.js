/* Story Time - stories read to her, whenever she needs them.
 *
 * The stories live in his Google Drive; a small Google Apps Script (apps-script/Code.gs) hands them
 * to this app. Every story is saved on her device the first time, so it plays without Wi-Fi.
 *
 * Linking: his share link opens this app with ?api=<script url>&code=<listening code>.
 */
'use strict';
const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(x).padStart(2, '0')}`; };
function toast(t, ms = 3200) { const el = $('toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), ms); }

// ---- Link to his stories ------------------------------------------------------------------
(function readLink() {
  const u = new URL(location.href);
  const api = u.searchParams.get('api'), code = u.searchParams.get('code');
  if (api && code) {
    store.set('st_api', api); store.set('st_code', code);
    u.searchParams.delete('api'); u.searchParams.delete('code');
    history.replaceState(null, '', u.pathname + u.hash);
  }
})();
const cfg = () => ({ api: store.get('st_api'), code: store.get('st_code'), pin: store.get('st_pin') });

async function apiGet(params) {
  const { api, code, pin } = cfg();
  const q = new URLSearchParams({ ...params, ...(params.pin ? {} : code ? { code } : { pin }) });
  const r = await fetch(`${api}?${q}`, { redirect: 'follow' });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j;
}
async function apiPost(body) {
  // text/plain keeps it a "simple" request (no CORS preflight, which Apps Script can't answer).
  const r = await fetch(cfg().api, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow' });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j;
}

// ---- Saved on this device (IndexedDB) ---------------------------------------------------------
const db = new Promise((ok, no) => {
  const r = indexedDB.open('storytime', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('audio'); r.result.createObjectStore('covers'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function idb(storeName, mode, fn) {
  const d = await db;
  return new Promise((ok, no) => { const tx = d.transaction(storeName, mode); const req = fn(tx.objectStore(storeName)); tx.oncomplete = () => ok(req && req.result); tx.onerror = () => no(tx.error); });
}
const saved = { get: (s, k) => idb(s, 'readonly', (o) => o.get(k)), put: (s, k, v) => idb(s, 'readwrite', (o) => o.put(v, k)), del: (s, k) => idb(s, 'readwrite', (o) => o.delete(k)), keys: (s) => idb(s, 'readonly', (o) => o.getAllKeys()) };

/** A whole file from his Drive, in pieces (Apps Script sends each piece as text). */
async function fetchFile(id, action, onProgress) {
  const parts = []; let start = 0, total = 1, type = '';
  while (start < total) {
    const j = await apiGet({ action, id, start });
    total = j.total; type = j.type;
    const bin = atob(j.data), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    parts.push(bytes); start += bytes.length;
    if (onProgress) onProgress(start / total);
    if (!bytes.length) break;
  }
  return new Blob(parts, { type });
}

// ---- Stories --------------------------------------------------------------------------------
let stories = [];
try { stories = JSON.parse(store.get('st_list') || '[]'); } catch { stories = []; }
let names = { reader: store.get('st_reader') || '', listener: store.get('st_listener') || '' };
const downloading = new Map(); // id -> Promise<Blob>
let have = new Set();

const pos = (id) => Number(store.get(`st_pos_${id}`)) || 0;
const dur = (s) => Number(store.get(`st_dur_${s.id}`)) || s.duration || 0;
const isNew = (s) => !store.get(`st_seen_${s.id}`);

function hash(str) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }
/** A painted night-sky cover made from the title (or his picture if he added one). */
function coverEl(s, big = false) {
  const el = document.createElement('div');
  el.className = 'cover' + (big ? ' big' : '');
  // Night-sky colours only: blues, violets, plums and roses.
  const h = hash(s.title), a = 220 + (h % 120), b = (a + 25 + ((h >> 8) % 40)) % 360;
  el.style.background = `radial-gradient(circle at 75% 25%, hsla(${(a + 30) % 360},80%,75%,.35), transparent 45%), linear-gradient(160deg, hsl(${a},45%,32%), hsl(${b},50%,18%))`;
  el.innerHTML = '<div class="c-moon"></div><div class="c-hill"></div><div class="c-initial"></div>';
  el.querySelector('.c-initial').textContent = (s.title.trim()[0] || '✦').toUpperCase();
  if (s.cover) loadCover(s).then((url) => { if (url) { el.style.background = `center/cover no-repeat url("${url}")`; el.innerHTML = ''; } }).catch(() => {});
  return el;
}
const coverUrls = new Map();
async function loadCover(s) {
  if (coverUrls.has(s.cover)) return coverUrls.get(s.cover);
  let blob = await saved.get('covers', s.cover);
  if (!blob && navigator.onLine) { blob = await fetchFile(s.cover, 'cover'); await saved.put('covers', s.cover, blob); }
  const url = blob ? URL.createObjectURL(blob) : null;
  coverUrls.set(s.cover, url);
  return url;
}

function render() {
  const r = names.reader, l = names.listener;
  $('hello').textContent = l ? `Hi ${l} 🌙` : 'Story Time';
  $('sub').textContent = r ? `Stories read to you by ${r}` : 'Stories read to you';
  const list = $('stories');
  list.innerHTML = '';
  $('empty').classList.toggle('hidden', stories.length > 0);
  for (const s of stories) {
    const b = document.createElement('button');
    b.className = 'story';
    b.append(coverEl(s));
    const t = document.createElement('div'); t.className = 't'; t.textContent = s.title;
    const m = document.createElement('div'); m.className = 'm';
    const d = dur(s);
    m.innerHTML = `${isNew(s) ? '<span class="badge">New</span>' : ''}<span>${d ? fmt(d) : ''}</span><span>${have.has(s.id) ? '✓ saved' : downloading.has(s.id) ? 'saving…' : ''}</span>`;
    b.append(t, m);
    if (pos(s.id) > 5 && d) { const p = document.createElement('div'); p.className = 'prog'; p.innerHTML = `<i style="width:${Math.min(100, (pos(s.id) / d) * 100)}%"></i>`; b.append(p); }
    b.onclick = () => openStory(s);
    list.append(b);
  }
  // Carry on where she stopped.
  const last = stories.find((s) => s.id === store.get('st_last'));
  const cont = $('continue');
  if (last && pos(last.id) > 5 && !(dur(last) && pos(last.id) > dur(last) - 10)) {
    cont.innerHTML = '';
    cont.append(coverEl(last));
    const info = document.createElement('div');
    info.innerHTML = '<div class="kicker">Carry on listening</div><div class="t"></div><div class="muted small"></div>';
    info.querySelector('.t').textContent = last.title;
    info.querySelector('.muted').textContent = `${fmt(pos(last.id))}${dur(last) ? ` of ${fmt(dur(last))}` : ''}`;
    cont.append(info);
    cont.onclick = () => openStory(last);
    cont.classList.remove('hidden');
  } else cont.classList.add('hidden');
}

function status(t) { $('status').textContent = t || ''; $('status').classList.toggle('hidden', !t); }

async function refresh(quiet) {
  if (!cfg().api) return;
  have = new Set(await saved.keys('audio').catch(() => []));
  render();
  if (!navigator.onLine) { if (!quiet) status('Offline - your saved stories still play.'); return; }
  try {
    const j = await apiGet({ action: 'list' });
    const before = new Set(stories.map((s) => s.id));
    stories = j.stories || [];
    names = { reader: j.reader || '', listener: j.listener || '' };
    store.set('st_reader', names.reader); store.set('st_listener', names.listener);
    store.set('st_list', JSON.stringify(stories));
    const fresh = stories.filter((s) => !before.has(s.id)).length;
    status(fresh && before.size ? `${fresh} new ${fresh === 1 ? 'story' : 'stories'} 💛` : '');
    // Stories removed from his Drive: forget them here too.
    for (const id of have) if (!stories.some((s) => s.id === id)) saved.del('audio', id);
    render();
    saveAll();
  } catch (e) { status(quiet ? '' : `Couldn't check for new stories (${e.message}). Saved ones still play.`); }
}

/** Save every story on this device, one at a time, so they play offline. */
async function saveAll() {
  for (const s of stories) {
    if (have.has(s.id)) continue;
    try { await getAudio(s); } catch { /* try again next time */ }
  }
}
function getAudio(s, onProgress) {
  if (downloading.has(s.id)) return downloading.get(s.id);
  const p = (async () => {
    const got = await saved.get('audio', s.id);
    if (got) return got;
    render();
    const blob = await fetchFile(s.id, 'piece', onProgress);
    await saved.put('audio', s.id, blob);
    have.add(s.id);
    return blob;
  })();
  downloading.set(s.id, p);
  p.finally(() => { downloading.delete(s.id); render(); }).catch(() => {});
  return p;
}

// ---- Player ---------------------------------------------------------------------------------
const audio = $('audio');
let current = null, objUrl = null;
const show = (id) => { for (const sc of document.querySelectorAll('.screen')) sc.classList.toggle('hidden', sc.id !== id); window.scrollTo(0, 0); };

async function openStory(s) {
  current = s;
  store.set('st_last', s.id); store.set(`st_seen_${s.id}`, '1');
  show('player');
  location.hash = 'play';
  $('nowFrom').textContent = names.reader ? `Read by ${names.reader}` : '';
  const cw = $('cover'); cw.replaceWith(Object.assign(coverEl(s, true), { id: 'cover' }));
  $('pTitle').textContent = s.title;
  $('pNote').textContent = s.note || ''; $('pNote').classList.toggle('hidden', !s.note);
  $('words').textContent = s.words || ''; $('wordsBtn').classList.toggle('hidden', !s.words); $('words').classList.add('hidden');
  $('heartBtn').classList.toggle('sent', !!(s.heart || store.get(`st_heart_${s.id}`)));
  $('heartBtn').firstChild.textContent = s.heart || store.get(`st_heart_${s.id}`) ? '💗 ' : '🤍 ';
  audio.pause();
  $('pLoading').classList.remove('hidden');
  $('pLoadBar').style.width = '0';
  $('pLoadText').textContent = have.has(s.id) ? 'Opening…' : 'Getting the story…';
  try {
    const blob = await getAudio(s, (f) => { $('pLoadBar').style.width = `${Math.round(f * 100)}%`; });
    if (current !== s) return;
    if (objUrl) URL.revokeObjectURL(objUrl);
    objUrl = URL.createObjectURL(blob);
    audio.src = objUrl;
    audio.playbackRate = Number(store.get('st_speed')) || 1;
    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(audio.duration)) store.set(`st_dur_${s.id}`, String(audio.duration));
      const p = pos(s.id);
      audio.currentTime = p > 5 && (!audio.duration || p < audio.duration - 5) ? p - 2 : 0;
      tick();
    }, { once: true });
    $('pLoading').classList.add('hidden');
    play();
  } catch (e) {
    $('pLoadText').textContent = navigator.onLine ? `Couldn't get this story (${e.message}).` : "You're offline and this story isn't saved yet.";
  }
  mediaSession(s);
}
function play() { audio.play().catch(() => {}); }
const playBtn = $('play');
playBtn.onclick = () => (audio.paused ? play() : audio.pause());
audio.onplay = () => { playBtn.textContent = '❚❚'; playBtn.setAttribute('aria-label', 'Pause'); amb.resume(); };
audio.onpause = () => { playBtn.textContent = '▶'; playBtn.setAttribute('aria-label', 'Play'); savePos(); };
audio.onended = () => { if (current) store.set(`st_pos_${current.id}`, String(audio.duration || 0)); if (sleep.mode === 'end') sleepNow(); };
$('back15').onclick = () => { audio.currentTime = Math.max(0, audio.currentTime - 15); };
$('fwd30').onclick = () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 30); };
$('back').onclick = () => { history.length > 1 && location.hash === '#play' ? history.back() : goLibrary(); };
function goLibrary() { savePos(); show('library'); render(); }
window.addEventListener('hashchange', () => { if (location.hash !== '#play' && !$('player').classList.contains('hidden')) goLibrary(); });
$('wordsBtn').onclick = () => $('words').classList.toggle('hidden');

const seek = $('seek');
let dragging = false;
seek.oninput = () => { dragging = true; $('tNow').textContent = fmt((seek.value / 1000) * (audio.duration || 0)); };
seek.onchange = () => { dragging = false; if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration; };
function tick() {
  const d = audio.duration || 0, t = audio.currentTime || 0;
  if (!dragging && d) seek.value = String(Math.round((t / d) * 1000));
  $('tNow').textContent = fmt(t); $('tLeft').textContent = `-${fmt(Math.max(0, d - t))}`;
}
audio.ontimeupdate = () => { tick(); if (Math.round(audio.currentTime) % 5 === 0) savePos(); };
function savePos() { if (current && audio.currentTime > 0) store.set(`st_pos_${current.id}`, String(audio.currentTime)); }

// Speed
const SPEEDS = [0.8, 0.9, 1, 1.1, 1.25];
$('speedText').textContent = `${Number(store.get('st_speed')) || 1}×`;
$('speedBtn').onclick = () => {
  const cur = Number(store.get('st_speed')) || 1;
  const next = SPEEDS[(SPEEDS.indexOf(cur) + 1) % SPEEDS.length] || 1;
  store.set('st_speed', String(next)); audio.playbackRate = next; $('speedText').textContent = `${next}×`;
};

// Heart
$('heartBtn').onclick = async () => {
  if (!current) return;
  const s = current;
  store.set(`st_heart_${s.id}`, '1');
  $('heartBtn').classList.add('sent'); $('heartBtn').firstChild.textContent = '💗 ';
  try { await apiPost({ action: 'heart', code: cfg().code, id: s.id }); toast('Heart sent 💗'); } catch { toast('Heart saved - it will reach him next time you are online.'); store.set(`st_heart_pending_${s.id}`, '1'); }
};
async function sendPendingHearts() {
  for (const s of stories) if (store.get(`st_heart_pending_${s.id}`)) {
    try { await apiPost({ action: 'heart', code: cfg().code, id: s.id }); store.del(`st_heart_pending_${s.id}`); } catch { return; }
  }
}

// Sleep timer: fades out gently, then pauses.
const sleep = { mode: 0, until: 0, timer: null };
function menu(id, open) { for (const m of ['sleepMenu', 'ambMenu']) $(m).classList.toggle('hidden', m !== id || !open); }
$('sleepBtn').onclick = (e) => { e.stopPropagation(); menu('sleepMenu', $('sleepMenu').classList.contains('hidden')); };
$('ambBtn').onclick = (e) => { e.stopPropagation(); menu('ambMenu', $('ambMenu').classList.contains('hidden')); };
document.addEventListener('click', (e) => { if (!e.target.closest('.menu')) menu(null, false); });
for (const b of document.querySelectorAll('[data-sleep]')) b.onclick = () => {
  const v = b.dataset.sleep; menu(null, false);
  clearInterval(sleep.timer); audio.volume = 1;
  sleep.mode = v === 'end' ? 'end' : Number(v);
  if (!sleep.mode) { $('sleepText').textContent = 'Sleep timer'; $('sleepBtn').classList.remove('on'); return; }
  $('sleepBtn').classList.add('on');
  if (sleep.mode === 'end') { $('sleepText').textContent = 'End of story'; return; }
  sleep.until = Date.now() + sleep.mode * 60000;
  sleep.timer = setInterval(() => {
    const left = (sleep.until - Date.now()) / 1000;
    $('sleepText').textContent = `${fmt(Math.max(0, left))}`;
    if (left < 25) { audio.volume = Math.max(0, left / 25); amb.fade(Math.max(0, left / 25)); } // fade over the last 25 s
    if (left <= 0) sleepNow();
  }, 500);
  toast(`Sleep timer: ${sleep.mode} minutes 🌙`);
};
function sleepNow() {
  clearInterval(sleep.timer); audio.pause(); audio.volume = 1; amb.set('off');
  sleep.mode = 0; $('sleepText').textContent = 'Sleep timer'; $('sleepBtn').classList.remove('on');
}

// ---- Background sounds, made live (no files): rain, fireplace, waves ---------------------------------
const amb = (() => {
  let ctx = null, gain = null, nodes = [], kind = store.get('st_amb') || 'off', vol = Number(store.get('st_ambvol') || 35) / 100;
  const noise = (seconds = 4, brown = false) => {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true; return src;
  };
  function start() {
    stop();
    if (kind === 'off') return;
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    gain = ctx.createGain(); gain.gain.value = vol; gain.connect(ctx.destination);
    if (kind === 'rain') {
      const n = noise(), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.5;
      const g = ctx.createGain(); g.gain.value = 0.35; n.connect(f).connect(g).connect(gain); n.start(); nodes.push(n);
      const n2 = noise(3, true), g2 = ctx.createGain(); g2.gain.value = 0.25; n2.connect(g2).connect(gain); n2.start(); nodes.push(n2);
    } else if (kind === 'fire') {
      const n = noise(4, true), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
      const g = ctx.createGain(); g.gain.value = 0.5; n.connect(f).connect(g).connect(gain); n.start(); nodes.push(n);
      const crackle = () => { // little pops
        if (kind !== 'fire' || !ctx) return;
        const c = noise(0.03), hp = ctx.createBiquadFilter(), cg = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 2000;
        cg.gain.value = 0.15 + Math.random() * 0.3; c.loop = false; c.connect(hp).connect(cg).connect(gain); c.start();
        nodes.push(c); setTimeout(crackle, 80 + Math.random() * 600);
      };
      crackle();
    } else if (kind === 'waves') {
      const n = noise(6, true), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      const g = ctx.createGain(); g.gain.value = 0.2;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 0.3;
      lfo.connect(lg).connect(g.gain); lfo.start(); nodes.push(lfo);
      n.connect(f).connect(g).connect(gain); n.start(); nodes.push(n);
    }
  }
  function stop() { for (const n of nodes) { try { n.stop(); } catch { /* done */ } } nodes = []; if (gain) { gain.disconnect(); gain = null; } }
  const LABEL = { off: 'Rain: off', rain: 'Rain', fire: 'Fireplace', waves: 'Waves' };
  function set(k) {
    kind = k; store.set('st_amb', k);
    $('ambText').textContent = LABEL[k]; $('ambBtn').classList.toggle('on', k !== 'off'); $('ambVolRow').classList.toggle('hidden', k === 'off');
    if (!audio.paused || k === 'off') start();
  }
  return {
    set, resume() { if (kind !== 'off' && !nodes.length) start(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
    fade(f) { if (gain) gain.gain.value = vol * f; },
    volume(v) { vol = v; store.set('st_ambvol', String(Math.round(v * 100))); if (gain) gain.gain.value = v; },
    init() { $('ambVol').value = String(Math.round(vol * 100)); $('ambText').textContent = LABEL[kind]; $('ambBtn').classList.toggle('on', kind !== 'off'); $('ambVolRow').classList.toggle('hidden', kind === 'off'); },
  };
})();
amb.init();
for (const b of document.querySelectorAll('[data-amb]')) b.onclick = () => { menu(null, false); amb.set(b.dataset.amb); if (!audio.paused) amb.resume(); };
$('ambVol').oninput = () => amb.volume($('ambVol').value / 100);
audio.addEventListener('pause', () => { /* keep the rain going only while the story plays */ amb.fade(0); });
audio.addEventListener('play', () => amb.fade(1));

// Lock screen / headphones controls
function mediaSession(s) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: names.reader ? `Read by ${names.reader}` : 'Story Time', album: 'Story Time',
    artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] });
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', play); ms.setActionHandler('pause', () => audio.pause());
  ms.setActionHandler('seekbackward', () => $('back15').click()); ms.setActionHandler('seekforward', () => $('fwd30').click());
}

// ---- Studio (his side): record, then publish -------------------------------------------------------
let rec = null, chunks = [], recStart = 0, recPaused = 0, pausedAt = 0, recTimer = null, recBlob = null, recDur = 0, analyser = null, meterRaf = 0;
$('readerBtn').onclick = () => { show('studio'); location.hash = 'studio'; openStudio(); };
$('studioBack').onclick = () => { stopMeter(); goLibrary(); };
function openStudio() {
  const has = !!cfg().pin;
  $('pinCard').classList.toggle('hidden', has); $('studioMain').classList.toggle('hidden', !has);
  if (has) {
    loadPublished();
    const { api, code } = cfg();
    $('herLink').textContent = `${location.origin}${location.pathname}?api=${encodeURIComponent(api)}&code=${code}`;
  }
}
$('copyHer').onclick = async () => {
  try { await navigator.clipboard.writeText($('herLink').textContent); toast('Copied - send it to her 💛'); } catch { toast('Select the link and copy it'); }
};
$('pinGo').onclick = async () => {
  const pin = $('pinInput').value.trim();
  if (!pin) return;
  store.set('st_pin', pin);
  try { await apiGet({ action: 'list', pin }); openStudio(); } catch (e) { store.del('st_pin'); $('pinMsg').textContent = `That didn't work (${e.message}).`; }
};
async function loadPublished() {
  const list = $('pubList');
  try {
    const j = await apiGet({ action: 'list', pin: cfg().pin });
    list.innerHTML = '';
    for (const s of j.stories) {
      const row = document.createElement('div'); row.className = 'pub';
      const t = document.createElement('span'); t.textContent = s.title;
      const h = document.createElement('span'); h.className = 'h'; h.textContent = s.heart ? `💗 ${new Date(s.heart).toLocaleDateString()}` : '';
      const del = document.createElement('button'); del.className = 'ghost'; del.textContent = 'Remove';
      del.onclick = async () => { if (!confirm(`Remove "${s.title}"? It goes to your Google Drive bin.`)) return; await apiPost({ action: 'remove', pin: cfg().pin, id: s.id }).catch((e) => toast(e.message)); loadPublished(); };
      row.append(t, h, del); list.append(row);
    }
    if (!j.stories.length) list.innerHTML = '<p class="muted">Nothing published yet.</p>';
  } catch (e) { list.textContent = e.message; }
}
const recType = () => ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
const elapsed = () => (rec && rec.state === 'paused' ? pausedAt : Date.now()) - recStart - recPaused;
$('recBtn').onclick = async () => {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
  catch { toast('The microphone is blocked. Allow it in the browser and try again.'); return; }
  const type = recType();
  rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64000 });
  chunks = []; recPaused = 0; recStart = Date.now();
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = () => {
    stream.getTracks().forEach((t) => t.stop()); stopMeter();
    recDur = elapsed() / 1000; recBlob = new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' });
    $('preview').src = URL.createObjectURL(recBlob); $('preview').classList.remove('hidden');
    $('afterRec').classList.remove('hidden');
    $('recBtn').classList.remove('hidden', 'live'); $('recBtn').disabled = true; $('pauseBtn').classList.add('hidden'); $('stopBtn').classList.add('hidden');
  };
  rec.start(1000);
  $('recBtn').classList.add('hidden'); $('pauseBtn').classList.remove('hidden'); $('stopBtn').classList.remove('hidden');
  $('pauseBtn').textContent = 'Pause'; $('afterRec').classList.add('hidden'); $('preview').classList.add('hidden');
  clearInterval(recTimer); recTimer = setInterval(() => { $('recTime').textContent = fmt(elapsed() / 1000); }, 250);
  startMeter(stream);
};
$('pauseBtn').onclick = () => {
  if (!rec) return;
  if (rec.state === 'recording') { rec.pause(); pausedAt = Date.now(); $('pauseBtn').textContent = 'Carry on'; }
  else if (rec.state === 'paused') { recPaused += Date.now() - pausedAt; rec.resume(); $('pauseBtn').textContent = 'Pause'; }
};
$('stopBtn').onclick = () => { if (rec && rec.state !== 'inactive') { if (rec.state === 'paused') recPaused += Date.now() - pausedAt; rec.stop(); clearInterval(recTimer); } };
$('redoBtn').onclick = () => {
  if (!confirm('Record this one again from the start?')) return;
  recBlob = null; $('preview').classList.add('hidden'); $('afterRec').classList.add('hidden'); $('recBtn').disabled = false; $('recTime').textContent = '0:00';
};
function startMeter(stream) {
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  analyser = ac.createAnalyser(); analyser.fftSize = 512;
  ac.createMediaStreamSource(stream).connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  const loop = () => {
    analyser.getByteTimeDomainData(data);
    let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
    $('meter').style.width = `${Math.min(100, (peak / 90) * 100)}%`;
    meterRaf = requestAnimationFrame(loop);
  };
  loop();
}
function stopMeter() { cancelAnimationFrame(meterRaf); $('meter').style.width = '0'; }
$('fileIn').onchange = () => {
  const f = $('fileIn').files[0];
  if (!f) return;
  recBlob = f; recDur = 0;
  if (!$('sTitle').value) $('sTitle').value = f.name.replace(/\.[^.]+$/, '');
  $('preview').src = URL.createObjectURL(f); $('preview').classList.remove('hidden'); $('afterRec').classList.remove('hidden');
  $('preview').onloadedmetadata = () => { if (Number.isFinite($('preview').duration)) recDur = $('preview').duration; };
};
const blobToBase64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
$('publishBtn').onclick = async () => {
  const title = $('sTitle').value.trim();
  if (!title) { toast('Give the story a title first.'); $('sTitle').focus(); return; }
  if (!recBlob) return;
  const btn = $('publishBtn'); btn.disabled = true;
  const PIECE = 9 * 1024 * 1024; // (a multiple of 3 bytes isn't needed: each piece is decoded on its own)
  const count = Math.max(1, Math.ceil(recBlob.size / PIECE));
  const uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const type = recBlob.type || 'audio/webm';
  const ext = /mp4|m4a|aac/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : /mpeg|mp3/.test(type) ? 'mp3' : /wav/.test(type) ? 'wav' : 'webm';
  try {
    for (let i = 0; i < count; i++) {
      $('pubMsg').textContent = `Publishing… ${Math.round((i / count) * 100)}%`;
      const data = await blobToBase64(recBlob.slice(i * PIECE, (i + 1) * PIECE));
      await apiPost({ action: 'upload', pin: cfg().pin, uploadId, index: i, count, data, title, note: $('sNote').value.trim(), words: $('sWords').value.trim(), type, ext, duration: Math.round(recDur) || null });
    }
    $('pubMsg').textContent = '';
    toast('Published - it will appear on her side 💛', 5000);
    $('sTitle').value = ''; $('sNote').value = ''; $('sWords').value = ''; recBlob = null;
    $('preview').classList.add('hidden'); $('afterRec').classList.add('hidden'); $('recBtn').disabled = false; $('recTime').textContent = '0:00'; $('fileIn').value = '';
    loadPublished(); refresh(true);
  } catch (e) { $('pubMsg').textContent = `Couldn't publish (${e.message}). Your recording is still here - try again.`; }
  finally { btn.disabled = false; }
};

// ---- Start --------------------------------------------------------------------------------
$('setupGo').onclick = () => {
  try {
    const u = new URL($('setupLink').value.trim());
    const api = u.searchParams.get('api'), code = u.searchParams.get('code');
    if (!api || !code) throw new Error('missing');
    store.set('st_api', api); store.set('st_code', code); start();
  } catch { $('setupMsg').textContent = "That doesn't look like a Story Time link - check it was copied completely."; }
};
$('refresh').onclick = () => refresh(false);
function start() {
  if (!cfg().api) { show('setup'); return; }
  show(location.hash === '#studio' ? 'studio' : 'library');
  if (location.hash === '#studio') openStudio();
  render();
  refresh(true).then(sendPendingHearts);
}
window.addEventListener('online', () => refresh(true));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && $('library') && !$('library').classList.contains('hidden')) refresh(true); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
window.__st = { cfg, refresh, stories: () => stories, amb, sleep };
