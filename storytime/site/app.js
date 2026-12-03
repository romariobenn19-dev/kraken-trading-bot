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

// The Google side is only a storage box (apps-script/Code.gs): files in his Drive folder, nothing else.
// Everything about stories is worked out here, so fixes and new features only need the app.
const REACH = "Couldn't reach your Google storage. In Apps Script: Deploy → Manage deployments → it should say Execute as: Me, Who has access: Anyone";
async function call(url, init) {
  let r;
  try { r = await fetch(url, { redirect: 'follow', ...init }); } catch { throw new Error(REACH); }
  let j;
  try { j = await r.json(); } catch { throw new Error(REACH); }
  if (j.error) throw new Error(j.error);
  return j;
}
function apiGet(params) {
  const { api, code, pin } = cfg();
  if (/\/dev(\?|$)/.test(api || '')) throw new Error("This link has Google's private test address (it ends in /dev), which only works on your own laptop. In Apps Script: Deploy → Manage deployments → copy the Web app URL (it ends in /exec).");
  const q = new URLSearchParams({ ...params, ...(params.pin ? {} : code ? { code } : { pin }) });
  return call(`${api}?${q}`);
}
// text/plain keeps it a "simple" request (no CORS preflight, which Apps Script can't answer).
const apiPost = (body) => call(cfg().api, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
const writeData = (name, obj, auth = { pin: cfg().pin }) => apiPost({ ...auth, action: 'write', folder: 'data', name, text: JSON.stringify(obj) });

/** All the files in his Story Time folder -> the stories, songs and settings the app shows. */
async function loadFiles(auth = {}) {
  const j = await apiGet({ action: 'files', ...auth });
  if (!Array.isArray(j.files)) throw new Error('Your Google script is an older version: paste the final Code.gs once (see the Story Time guide), then deploy a new version.');
  return fromFiles(j.files);
}
const parse = (t, d) => { try { return JSON.parse(t); } catch { return d; } };
function fromFiles(files) {
  const isAudio = (f) => /^audio\//.test(f.mime) || /\.(m4a|mp3|ogg|opus|webm|wav|aac)$/i.test(f.name);
  const base = (n) => n.replace(/\.cues\.json$/i, '').replace(/\.[^.]+$/, '');
  const root = files.filter((f) => f.folder === ''), data = files.filter((f) => f.folder === 'data');
  const dataBy = new Map(data.map((f) => [f.name, f]));
  const side = (b, test) => root.find((f) => base(f.name) === b && test(f));
  const settings = parse((dataBy.get('settings.json') || {}).text, {}) || {};
  const out = root.filter(isAudio).map((f) => {
    const b = base(f.name), metaFile = dataBy.get(`${f.id}.json`);
    const legacy = parse(f.desc, null) || (f.desc ? { note: f.desc } : {});   // stories published by the first version
    const meta = metaFile ? parse(metaFile.text, {}) : legacy;
    const oldCues = side(b, (x) => /\.cues\.json$/i.test(x.name)), words = side(b, (x) => /\.txt$/i.test(x.name) || x.mime === 'application/vnd.google-apps.document');
    const cover = side(b, (x) => /^image\//.test(x.mime));
    const heart = dataBy.get(`heart-${f.id}.json`);
    return {
      id: f.id, title: meta.title || b, note: meta.note || '', size: f.size, type: f.mime, added: f.created,
      cover: cover ? cover.id : null, words: meta.words || (words && words.text) || '', duration: meta.duration || null,
      cues: meta.cues || (oldCues ? parse(oldCues.text, []) : []), heart: heart ? (parse(heart.text, {}).at || heart.modified) : null,
      metaId: metaFile ? metaFile.id : null, extra: [oldCues, words, cover].filter(Boolean).map((x) => x.id),
    };
  }).sort((a, b) => b.added - a.added);
  const music = files.filter((f) => f.folder === 'Music' && isAudio(f)).map((f) => ({ id: f.id, title: base(f.name) }));
  return { stories: out, music, reader: settings.reader || '', listener: settings.listener || '' };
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
  if (!blob && navigator.onLine) { blob = await fetchFile(s.cover, 'piece'); await saved.put('covers', s.cover, blob); }
  const url = blob ? URL.createObjectURL(blob) : null;
  coverUrls.set(s.cover, url);
  return url;
}

function render() {
  $('studioTop').classList.toggle('hidden', !cfg().pin); // only on his devices (where the PIN was entered)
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
    const j = await loadFiles();
    const before = new Set(stories.map((s) => s.id));
    stories = j.stories || [];
    names = { reader: j.reader || '', listener: j.listener || '' };
    store.set('st_reader', names.reader); store.set('st_listener', names.listener);
    store.set('st_list', JSON.stringify(stories));
    musicList = j.music || []; store.set('st_music', JSON.stringify(musicList));
    const fresh = stories.filter((s) => !before.has(s.id)).length;
    status(fresh && before.size ? `${fresh} new ${fresh === 1 ? 'story' : 'stories'} 💛` : '');
    // Stories removed from his Drive: forget them here too.
    const keep = new Set([...stories.map((s) => s.id), ...musicList.map((m) => m.id)]);
    for (const id of have) if (!keep.has(id)) saved.del('audio', id);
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
  // Music tracks the stories use, so they play offline too.
  for (const id of new Set(stories.flatMap((s) => cueTracks(s.cues)))) { if (!have.has(id)) { try { await getAudio({ id, title: 'music' }); have.add(id); } catch { /* next time */ } } }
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
// Plain stories play through the normal player (safest with the screen off); stories with music or
// effects play through the sound stage (stage.js) on a second player.
const plainEl = $('audio'), fxEl = new Audio();
fxEl.preload = 'auto';
let audio = plainEl, herStage = null;
let current = null, objUrl = null;
let musicList = [];
try { musicList = JSON.parse(store.get('st_music') || '[]'); } catch { musicList = []; }
/** A music track from his Drive, saved on this device like the stories. */
const trackUrls = new Map();
async function trackUrl(id) {
  if (trackUrls.has(id)) return trackUrls.get(id);
  const blob = await getAudio({ id, title: 'music' });
  const url = URL.createObjectURL(blob);
  trackUrls.set(id, url);
  return url;
}
const cueTracks = (cues) => (cues || []).filter((c) => c.type === 'music' && String(c.mood).startsWith('track:')).map((c) => c.mood.slice(6));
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
  const fancy = !!(s.cues && s.cues.length);
  audio = fancy ? fxEl : plainEl;
  $('musicVolRow').classList.toggle('hidden', !fancy);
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
    if (fancy) {
      if (!herStage) herStage = new Stage(fxEl, { trackUrl });
      herStage.setCues(s.cues);
      $('musicVol').value = String(Math.round(herStage.musicLevel * 100));
    }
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
for (const el of [plainEl, fxEl]) {
  el.onplay = () => { if (el !== audio) return; playBtn.textContent = '❚❚'; playBtn.setAttribute('aria-label', 'Pause'); amb.resume(); amb.fade(1); };
  el.onpause = () => { if (el !== audio) return; playBtn.textContent = '▶'; playBtn.setAttribute('aria-label', 'Play'); savePos(); amb.fade(0); };
  el.onended = () => { if (el !== audio) return; if (current) store.set(`st_pos_${current.id}`, String(el.duration || 0)); if (sleep.mode === 'end') sleepNow(); };
  el.ontimeupdate = () => { if (el !== audio) return; tick(); if (Math.round(el.currentTime) % 5 === 0) savePos(); };
}
$('musicVol').oninput = () => { if (herStage) herStage.setMusicVolume($('musicVol').value / 100); };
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
  try { await sendHeart(s.id); toast('Heart sent 💗'); } catch { toast('Heart saved - it will reach him next time you are online.'); store.set(`st_heart_pending_${s.id}`, '1'); }
};
const sendHeart = (id) => writeData(`heart-${id}.json`, { at: Date.now() }, { code: cfg().code });
async function sendPendingHearts() {
  for (const s of stories) if (store.get(`st_heart_pending_${s.id}`)) {
    try { await sendHeart(s.id); store.del(`st_heart_pending_${s.id}`); } catch { return; }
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
$('studioTop').onclick = () => $('readerBtn').click();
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
$('nSave').onclick = async () => {
  try { await writeData('settings.json', { reader: $('nReader').value.trim(), listener: $('nListener').value.trim() }); toast('Saved 💛'); refresh(true); }
  catch (e) { toast(e.message, 6000); }
};
$('copyHer').onclick = async () => {
  try { await navigator.clipboard.writeText($('herLink').textContent); toast('Copied - send it to her 💛'); } catch { toast('Select the link and copy it'); }
};
$('pinGo').onclick = async () => {
  const pin = $('pinInput').value.trim();
  if (!pin) return;
  store.set('st_pin', pin);
  try { await loadFiles({ pin }); openStudio(); } catch (e) { store.del('st_pin'); $('pinMsg').textContent = `That didn't work (${e.message}).`; }
};
async function loadPublished() {
  const list = $('pubList');
  try {
    const j = await loadFiles({ pin: cfg().pin });
    $('nReader').value = j.reader; $('nListener').value = j.listener;
    list.innerHTML = '';
    for (const s of j.stories) {
      const row = document.createElement('div'); row.className = 'pub';
      const t = document.createElement('span'); t.textContent = s.title;
      const h = document.createElement('span'); h.className = 'h'; h.textContent = s.heart ? `💗 ${new Date(s.heart).toLocaleDateString()}` : '';
      const fx = document.createElement('button'); fx.className = 'ghost fx'; fx.textContent = s.cues && s.cues.length ? `✨ Edit (${s.cues.length})` : '✨ Music & effects';
      fx.onclick = () => openEditor(s, j.music || []);
      const del = document.createElement('button'); del.className = 'ghost'; del.textContent = 'Remove';
      del.onclick = async () => {
        if (!confirm(`Remove "${s.title}"? It goes to your Google Drive bin.`)) return;
        try { for (const id of [s.id, s.metaId, ...s.extra].filter(Boolean)) await apiPost({ action: 'delete', pin: cfg().pin, id }); } catch (e) { toast(e.message); }
        loadPublished(); refresh(true);
      };
      row.append(t, h, fx, del); list.append(row);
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
      const r = await apiPost({ action: 'upload', pin: cfg().pin, folder: '', name: `${title.replace(/[\\/:*?"<>|]/g, '').slice(0, 110) || 'Story'}.${ext}`, mime: type, uploadId, index: i, count, data });
      if (i === count - 1) {
        // The story's details live next to it, in data/<id>.json.
        await writeData(`${r.id}.json`, { title, note: $('sNote').value.trim(), words: $('sWords').value.trim(), duration: Math.round(recDur) || null, cues: [] });
      }
    }
    $('pubMsg').textContent = '';
    toast('Published - it will appear on her side 💛', 5000);
    $('sTitle').value = ''; $('sNote').value = ''; $('sWords').value = ''; recBlob = null;
    $('preview').classList.add('hidden'); $('afterRec').classList.add('hidden'); $('recBtn').disabled = false; $('recTime').textContent = '0:00'; $('fileIn').value = '';
    loadPublished(); refresh(true);
  } catch (e) { $('pubMsg').textContent = `Couldn't publish (${e.message}). Your recording is still here - try again.`; }
  finally { btn.disabled = false; }
};

// ---- Editor (his side): music, voice effects and sounds on a published story ----------------------
const edEl = new Audio();
edEl.preload = 'auto';
let edStage = null, edStory = null, edCues = [], edMusic = [], edOpenVoice = null, edTimer = null;
const cueLabel = (c) => c.type === 'music'
  ? (c.mood === 'off' ? '🔇 Music stops' : String(c.mood).startsWith('track:') ? `🎵 ${(edMusic.find((m) => `track:${m.id}` === c.mood) || { title: 'Song' }).title}` : `🎵 ${Stage.MOODS[c.mood] || c.mood}`)
  : c.type === 'voice' ? `${Stage.VOICE[c.fx] || c.fx}` : `${Stage.SFX[c.sfx] || c.sfx}`;
async function openEditor(s, music) {
  edStory = s; edMusic = music; edCues = (s.cues || []).map((c) => ({ ...c })); edOpenVoice = null;
  show('editor'); location.hash = 'editor';
  $('edTitle').textContent = s.title;
  $('edMain').classList.add('hidden'); $('edLoading').classList.remove('hidden');
  try {
    const blob = await getAudio(s, (f) => { $('edLoading').textContent = `Loading the recording… ${Math.round(f * 100)}%`; });
    edEl.src = URL.createObjectURL(blob);
    if (!edStage) edStage = new Stage(edEl, { trackUrl });
    edStage.setCues(edCues);
    $('edLoading').classList.add('hidden'); $('edMain').classList.remove('hidden');
    edEl.onloadedmetadata = () => edDraw();
    edDraw();
  } catch (e) { $('edLoading').textContent = `Couldn't load it (${e.message}).`; }
}
function edDraw() {
  const d = edEl.duration || edStory.duration || 1, t = edEl.currentTime || 0;
  $('edNow').textContent = fmt(t); $('edLen').textContent = fmt(d);
  $('edHead').style.left = `${(t / d) * 100}%`; $('edDone').style.width = `${(t / d) * 100}%`;
  const marks = $('edMarks'); marks.innerHTML = '';
  for (const c of edCues) {
    if (c.type === 'voice') { const sp = document.createElement('div'); sp.className = 'span-voice'; sp.style.left = `${(c.t / d) * 100}%`; sp.style.width = `${(((c.end || c.t + 20) - c.t) / d) * 100}%`; marks.append(sp); }
    const m = document.createElement('div'); m.className = `mark ${c.type}`; m.style.left = `${(c.t / d) * 100}%`;
    m.textContent = cueLabel(c).split(' ')[0]; marks.append(m);
  }
  const list = $('edCues'); list.innerHTML = '';
  if (!edCues.length) list.innerHTML = '<p class="muted small">Nothing yet - play it back and tap a button above at the right moment.</p>';
  for (const c of edCues.slice().sort((a, b) => a.t - b.t)) {
    const row = document.createElement('div'); row.className = 'cue';
    const tm = document.createElement('button'); tm.className = 'tm'; tm.textContent = c.type === 'voice' ? `${fmt(c.t)}–${fmt(c.end || c.t + 20)}` : fmt(c.t);
    tm.onclick = () => { edEl.currentTime = Math.max(0, c.t - 2); edEl.play().catch(() => {}); };
    const lb = document.createElement('span'); lb.textContent = cueLabel(c);
    const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.setAttribute('aria-label', 'Remove');
    x.onclick = () => { edCues = edCues.filter((y) => y !== c); if (edOpenVoice === c) edOpenVoice = null; edChanged(); };
    row.append(tm, lb, x); list.append(row);
  }
  $('endVoice').classList.toggle('hidden', !edOpenVoice);
}
function edChanged() { edStage.setCues(edCues); edDraw(); }
edEl.onplay = () => { $('edPlay').textContent = '❚❚'; clearInterval(edTimer); edTimer = setInterval(edDraw, 250); };
edEl.onpause = () => { $('edPlay').textContent = '▶'; clearInterval(edTimer); edDraw(); };
$('edPlay').onclick = () => (edEl.paused ? edEl.play().catch(() => {}) : edEl.pause());
$('edBack5').onclick = () => { edEl.currentTime = Math.max(0, edEl.currentTime - 5); edDraw(); };
$('edFwd5').onclick = () => { edEl.currentTime = Math.min(edEl.duration || 0, edEl.currentTime + 5); edDraw(); };
$('edLine').onclick = (e) => { const r = $('edLine').getBoundingClientRect(); edEl.currentTime = ((e.clientX - r.left) / r.width) * (edEl.duration || 0); edDraw(); };
$('edBack').onclick = () => { edEl.pause(); show('studio'); openStudio(); };
/** A little menu of choices; resolves with the chosen value (or null). */
function pick(groups) {
  return new Promise((resolve) => {
    const m = $('pickMenu'); m.innerHTML = '';
    for (const [head, items] of groups) {
      if (!items.length) continue;
      const h = document.createElement('div'); h.className = 'head'; h.textContent = head; m.append(h);
      for (const [value, label] of items) { const b = document.createElement('button'); b.textContent = label; b.onclick = (e) => { e.stopPropagation(); m.classList.add('hidden'); resolve(value); }; m.append(b); }
    }
    const cancel = document.createElement('button'); cancel.textContent = 'Cancel'; cancel.className = 'muted';
    cancel.onclick = (e) => { e.stopPropagation(); m.classList.add('hidden'); resolve(null); }; m.append(cancel);
    m.classList.remove('hidden');
  });
}
$('addMusic').onclick = async (e) => {
  e.stopPropagation();
  const t = edEl.currentTime || 0;
  const v = await pick([['Moods (made live)', Object.entries(Stage.MOODS)], ['Your songs (Music folder)', edMusic.map((m) => [`track:${m.id}`, `🎵 ${m.title}`])], ['', [['off', '🔇 Stop the music']]]]);
  if (!v) return;
  edCues.push({ type: 'music', t: Math.round(t * 10) / 10, mood: v }); edChanged();
};
$('addVoice').onclick = async (e) => {
  e.stopPropagation();
  const t = edEl.currentTime || 0;
  const v = await pick([['Voice effect', Object.entries(Stage.VOICE)]]);
  if (!v) return;
  const c = { type: 'voice', t: Math.round(t * 10) / 10, end: Math.round((t + 15) * 10) / 10, fx: v };
  edCues.push(c); edOpenVoice = c; edChanged();
  toast('Now tap "End the voice effect here" where it should stop (or it lasts 15 s).', 5000);
  if (edEl.paused) edEl.play().catch(() => {});
};
$('endVoice').onclick = () => {
  if (!edOpenVoice) return;
  const t = edEl.currentTime || 0;
  if (t > edOpenVoice.t + 0.5) edOpenVoice.end = Math.round(t * 10) / 10;
  edOpenVoice = null; edChanged();
};
$('addSfx').onclick = async (e) => {
  e.stopPropagation();
  const t = edEl.currentTime || 0;
  const v = await pick([['Sound', Object.entries(Stage.SFX)]]);
  if (!v) return;
  edCues.push({ type: 'sfx', t: Math.round(t * 10) / 10, sfx: v }); edChanged();
  edStage.sfx(v); // hear it now
};
$('edSave').onclick = async () => {
  const btn = $('edSave'); btn.disabled = true;
  try {
    const cues = edCues.slice().sort((a, b) => a.t - b.t);
    const s = edStory;
    await writeData(`${s.id}.json`, { title: s.title, note: s.note, words: s.words, duration: s.duration, cues });
    toast('Saved - she will hear it with the music and effects 💛', 4500);
    edStory.cues = cues;
    refresh(true);
  } catch (e) { toast(`Couldn't save (${e.message}).`, 5000); }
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
