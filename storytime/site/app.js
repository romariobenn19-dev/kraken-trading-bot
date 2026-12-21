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
    const heart = dataBy.get(`heart-${f.id}.json`), plays = dataBy.get(`heart-${f.id}-plays.json`);
    return {
      id: f.id, title: meta.title || b, note: meta.note || '', size: f.size, type: f.mime, added: f.created,
      cover: cover ? cover.id : null, words: meta.words || (words && words.text) || '', duration: meta.duration || null,
      cues: meta.cues || (oldCues ? parse(oldCues.text, []) : []), polish: meta.polish === undefined ? undefined : !!meta.polish, heart: heart ? (parse(heart.text, {}).at || heart.modified) : null,
      plays: plays ? parse(plays.text, null) : null,
      metaId: metaFile ? metaFile.id : null, extra: [oldCues, words, cover, plays].filter(Boolean).map((x) => x.id),
    };
  }).sort((a, b) => b.added - a.added);
  const music = files.filter((f) => f.folder === 'Music' && isAudio(f)).map((f) => ({ id: f.id, title: base(f.name) }));
  const scripts = data.filter((f) => /^script-.*\.txt$/i.test(f.name) && f.text).map((f) => ({ id: f.id, text: f.text, title: (/^#\s+(.+)$/m.exec(f.text) || [0, f.name.replace(/^script-|\.txt$/g, '')])[1] }));
  return { stories: out, music, scripts, reader: settings.reader || '', listener: settings.listener || '', dog: settings.dog || '' };
}

// ---- Saved on this device (IndexedDB) ---------------------------------------------------------
const db = new Promise((ok, no) => {
  const r = indexedDB.open('storytime', 2);
  r.onupgradeneeded = () => { for (const n of ['audio', 'covers', 'drafts']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function idb(storeName, mode, fn) {
  const d = await db;
  return new Promise((ok, no) => { const tx = d.transaction(storeName, mode); const req = fn(tx.objectStore(storeName)); tx.oncomplete = () => ok(req && req.result); tx.onerror = () => no(tx.error); });
}
const saved = { get: (s, k) => idb(s, 'readonly', (o) => o.get(k)), put: (s, k, v) => idb(s, 'readwrite', (o) => o.put(v, k)), del: (s, k) => idb(s, 'readwrite', (o) => o.delete(k)), keys: (s) => idb(s, 'readonly', (o) => o.getAllKeys()), all: (s) => idb(s, 'readonly', (o) => o.getAll()) };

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
let names = { reader: store.get('st_reader') || '', listener: store.get('st_listener') || '', dog: store.get('st_dog') || '' };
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
  $('readerBtn').parentElement.classList.toggle('hidden', !!(cfg().code && !cfg().pin)); // her app: no studio link (he uses …/#studio)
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
    names = { reader: j.reader || '', listener: j.listener || '', dog: j.dog || '' };
    store.set('st_reader', names.reader); store.set('st_listener', names.listener); store.set('st_dog', names.dog);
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
  if (String(id).startsWith('url:')) return id.slice(4); // a song that comes with the app
  if (trackUrls.has(id)) return trackUrls.get(id);
  const blob = await getAudio({ id, title: 'music' });
  const url = URL.createObjectURL(blob);
  trackUrls.set(id, url);
  return url;
}
const cueTracks = (cues) => (cues || []).filter((c) => c.type === 'music' && String(c.mood).startsWith('track:')).map((c) => c.mood.slice(6).split('@')[0]).filter((id) => !id.startsWith('url:'));
const show = (id) => { for (const sc of document.querySelectorAll('.screen')) sc.classList.toggle('hidden', sc.id !== id); window.scrollTo(0, 0); };

async function openStory(s) {
  if (listen.entry) listenEnd(false);
  current = s; listenStart(s);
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
  // (Enhanced recordings without music or effects play on the plain player.)
  const fancy = !!((s.cues && s.cues.length) || s.polish === true);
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
      herStage.setCues(s.cues, s.polish !== false);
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
  el.onpause = () => { if (el !== audio) return; playBtn.textContent = '▶'; playBtn.setAttribute('aria-label', 'Play'); savePos(); amb.fade(0); listenEnd(false); };
  el.onended = () => {
    if (el !== audio) return;
    if (current) store.set(`st_pos_${current.id}`, String(el.duration || 0));
    if (listen.entry) listenEnd(true);
    if (current) listenStart(current); // playing it again counts as another listen
    if (sleep.mode === 'end') sleepNow();
  };
  el.ontimeupdate = () => { if (el !== audio) return; tick(); listenTick(el); if (Math.round(el.currentTime) % 5 === 0) savePos(); };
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

// ---- Listens: how often she has listened to each story ------------------------------------------
// Her app keeps a small tally per story and saves it next to her hearts in his Drive (the storage
// script lets her app write "heart-…" files only, so the tally is "heart-<story>-plays.json").
// A listen counts once she has actually played 30 seconds of it (or a third of a short one);
// playing it to the end marks it finished. His own plays (this device has his PIN) don't count.
const isHim = () => !!cfg().pin;
const when = (t) => { if (!t) return ''; const d = new Date(t), now = new Date(), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), diff = Math.round((day(now) - day(d)) / 864e5), tm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return diff === 0 ? `today ${tm}` : diff === 1 ? `yesterday ${tm}` : diff < 7 ? `${d.toLocaleDateString([], { weekday: 'short' })} ${tm}` : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${tm}`; };
const playsKey = (id) => `st_plays_${id}`;
function playsGet(s) {
  let mine = null; try { mine = JSON.parse(store.get(playsKey(s.id)) || 'null'); } catch { mine = null; }
  const there = s.plays;
  // her other device may have counted some too: keep whichever tally is further on
  if (there && (!mine || (there.n || 0) > (mine.n || 0))) mine = there;
  return mine || { n: 0, done: 0, log: [] };
}
async function playsSave(s, p) {
  store.set(playsKey(s.id), JSON.stringify(p)); s.plays = p;
  try { await writeData(`heart-${s.id}-plays.json`, p, { code: cfg().code }); store.del(`st_plays_pending_${s.id}`); }
  catch { store.set(`st_plays_pending_${s.id}`, '1'); }
}
const listen = { s: null, secs: 0, lastT: 0, entry: null, finished: false };
function listenStart(s) { Object.assign(listen, { s, secs: 0, lastT: 0, entry: null, finished: false }); }
function listenTick(el) {
  const s = listen.s;
  if (!s || s !== current || el.paused || isHim()) return;
  const t = el.currentTime || 0, d = t - listen.lastT; listen.lastT = t;
  if (d > 0 && d < 2) listen.secs += d; // a jump (seeking) isn't listening
  const dur = el.duration || 0;
  if (!listen.entry && listen.secs >= Math.min(30, dur ? dur / 3 : 30)) {
    const p = playsGet(s); listen.entry = { at: Date.now(), mins: 0, done: false };
    p.n = (p.n || 0) + 1; p.last = listen.entry.at; p.log = [...(p.log || []), listen.entry].slice(-30);
    playsSave(s, p);
  }
  if (listen.entry && !listen.finished && dur && t >= dur * 0.95) listenEnd(true);
}
/** Note how long she listened (when she pauses, leaves, or reaches the end). */
function listenEnd(finished) {
  const s = listen.s;
  if (!s || !listen.entry || isHim()) return;
  const p = playsGet(s), e = (p.log || []).find((x) => x.at === listen.entry.at);
  if (!e) return;
  const mins = Math.round(listen.secs / 6) / 10;
  if (finished && !listen.finished) { listen.finished = true; e.done = true; p.done = (p.done || 0) + 1; }
  if (mins === e.mins && !finished) return;
  e.mins = mins; playsSave(s, p);
}
/**
 * Before counting began, her phone only remembered which stories she had opened and how far she got
 * (her last play). That's turned into a note once, so he knows she did listen, just not how often.
 */
async function backfillPlays() {
  if (isHim() || !cfg().code) return;
  for (const s of stories) {
    if (!store.get(`st_seen_${s.id}`)) continue;
    const p = playsGet(s);
    if (p.before || store.get(`st_plays_before_${s.id}`)) continue;
    const pos = Number(store.get(`st_pos_${s.id}`)) || 0, dur = Number(store.get(`st_dur_${s.id}`)) || s.duration || 0;
    p.before = { finished: !!(dur && pos >= Math.min(dur * 0.95, dur - 5)), mins: Math.round(pos / 6) / 10 };
    store.set(`st_plays_before_${s.id}`, '1');
    await playsSave(s, p);
  }
}
async function sendPendingPlays() {
  await backfillPlays().catch(() => {});
  for (const s of stories) if (store.get(`st_plays_pending_${s.id}`)) {
    try { await writeData(`heart-${s.id}-plays.json`, playsGet(s), { code: cfg().code }); store.del(`st_plays_pending_${s.id}`); } catch { return; }
  }
}
async function sendPendingHearts() {
  sendPendingPlays();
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
const ENH_VER = 2; // bump when Enhance voice changes, so saved drafts are re-enhanced
let recCues = [], draftId = null, enhancedCache = null; // draftId: the draft (on this phone) the open recording is saved as
let rec = null, chunks = [], recStart = 0, recPaused = 0, pausedAt = 0, recTimer = null, recBlob = null, recDur = 0, analyser = null, meterRaf = 0;
$('readerBtn').onclick = () => { show('studio'); location.hash = 'studio'; openStudio(); };
$('studioTop').onclick = () => $('readerBtn').click();
$('studioBack').onclick = () => { stopMeter(); goLibrary(); };
/** Ask for the microphone up front (and explain how to unblock it if it was blocked before). */
async function micState() {
  try { return (await navigator.permissions.query({ name: 'microphone' })).state; } catch { return 'prompt'; }
}
let micFailed = false; // asking failed: it's blocked, whatever the browser reports
async function checkMic() {
  let st = await micState();
  if (micFailed && st !== 'granted') st = 'denied';
  $('micCard').classList.toggle('hidden', st === 'granted');
  $('micAsk').classList.toggle('hidden', st !== 'prompt');
  $('micBlocked').classList.toggle('hidden', st !== 'denied');
}
async function askMic() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    micFailed = false;
    toast('Microphone allowed - ready to record 🎙️');
  } catch { micFailed = true; /* blocked: the card shows how to unblock it */ }
  checkMic();
}
$('noiseOn').checked = store.get('st_noise') === '1';
$('tightOn').checked = store.get('st_tight') !== '0';
$('tightOn').onchange = () => store.set('st_tight', $('tightOn').checked ? '1' : '0');
$('enhOn').checked = store.get('st_enh') !== '0';
$('enhOn').onchange = () => { store.set('st_enh', $('enhOn').checked ? '1' : '0'); enhancedCache = null; };
$('noiseOn').onchange = () => store.set('st_noise', $('noiseOn').checked ? '1' : '0');
$('micAllow').onclick = askMic;
$('micRetry').onclick = askMic;
try { navigator.permissions.query({ name: 'microphone' }).then((p) => { p.onchange = checkMic; }); } catch { /* older browser */ }
function openStudio() {
  const has = !!cfg().pin;
  $('pinCard').classList.toggle('hidden', has); $('studioMain').classList.toggle('hidden', !has);
  if (has) {
    checkMic();
    loadPublished();
    loadDrafts();
    const { api, code } = cfg();
    $('herLink').textContent = `${location.origin}${location.pathname}?api=${encodeURIComponent(api)}&code=${code}`;
  }
}
$('nSave').onclick = async () => {
  try { await writeData('settings.json', { reader: $('nReader').value.trim(), listener: $('nListener').value.trim(), dog: $('nDog').value.trim() }); names.dog = $('nDog').value.trim(); loadScripts(); toast('Saved 💛'); refresh(true); }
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
    $('nReader').value = j.reader; $('nListener').value = j.listener; $('nDog').value = j.dog;
    studioMusic = j.music || [];
    renderSongs();
    myScripts = j.scripts || []; names = { reader: j.reader || names.reader, listener: j.listener || names.listener, dog: j.dog || names.dog }; loadScripts();
    list.innerHTML = '';
    for (const s of j.stories) {
      const row = document.createElement('div'); row.className = 'pub';
      const t = document.createElement('span'); t.textContent = s.title;
      const h = document.createElement('span'); h.className = 'h'; h.textContent = s.heart ? `💗 ${new Date(s.heart).toLocaleDateString()}` : '';
      const pl = s.plays || { n: 0 }, ls = document.createElement('button'); ls.className = 'listens';
      const bf = pl.before ? `listened before counting started${pl.before.finished ? ' (got to the end)' : pl.before.mins >= 1 ? ` (got ${Math.round(pl.before.mins)} min in)` : ''}` : '';
      ls.textContent = pl.n ? `🎧 ${pl.n === 1 ? 'Listened once' : `Listened ${pl.n} times`}${pl.done ? ` · finished ${pl.done === pl.n ? (pl.n === 1 ? 'it' : 'every time') : pl.done}` : ''} · last ${when(pl.last)}${bf ? ' · plus' : ''}` : bf ? `🎧 ${bf[0].toUpperCase()}${bf.slice(1)}` : '🎧 Not listened to yet';
      ls.disabled = !pl.n && !bf;
      const log = document.createElement('div'); log.className = 'listen-log hidden';
      for (const e of (pl.log || []).slice().reverse()) {
        const r = document.createElement('div');
        r.textContent = `${when(e.at)} · ${e.done ? 'listened to the end ✓' : e.mins ? `${e.mins < 1 ? 'under a minute' : `${Math.round(e.mins)} min`}` : 'started'}`;
        log.append(r);
      }
      if (bf) { const r = document.createElement('div'); r.textContent = `Before counting started: opened it${pl.before.finished ? ' and got to the end ✓' : pl.before.mins >= 1 ? `, got ${Math.round(pl.before.mins)} min in` : ''} (how many times isn't known)`; log.append(r); }
      ls.onclick = () => log.classList.toggle('hidden');
      const fx = document.createElement('button'); fx.className = 'ghost fx'; const nCues = (s.cues || []).filter((c) => c.type !== 'tone' && c.type !== 'mix').length;
      fx.textContent = nCues ? `✨ Edit (${nCues})` : '✨ Music & effects';
      fx.onclick = () => openEditor(s, j.music || []);
      const del = document.createElement('button'); del.className = 'ghost'; del.textContent = 'Remove';
      del.onclick = async () => {
        if (!confirm(`Remove "${s.title}"? It goes to your Google Drive bin.`)) return;
        try { for (const id of [s.id, s.metaId, ...s.extra].filter(Boolean)) await apiPost({ action: 'delete', pin: cfg().pin, id }); } catch (e) { toast(e.message); }
        loadPublished(); refresh(true);
      };
      row.append(t, h, fx, del, ls, log); list.append(row);
    }
    if (!j.stories.length) list.innerHTML = '<p class="muted">Nothing published yet.</p>';
  } catch (e) { list.textContent = e.message; }
}
// ---- His songs: the Music folder in his Drive (for scripts' [song: ...] and the editor) ------------
function renderSongs() {
  const box = $('songList'); box.innerHTML = '';
  const all = [...studioMusic.map((m) => ({ title: m.title, where: 'Your Drive' })), ...bundledSongs.filter((b) => !studioMusic.some((m) => normName(m.title) === normName(b.title))).map((b) => ({ title: b.title, where: 'Comes with the app' }))];
  for (const m of all) { const r = document.createElement('div'); r.className = 'song-row'; r.innerHTML = '<span>🎵</span><b></b><span class="muted small"></span>'; r.children[1].textContent = m.title; r.children[2].textContent = m.where; box.append(r); }
  if (!all.length) box.innerHTML = '<p class="muted small">No songs yet.</p>';
}
$('songIn').onchange = async () => {
  const f = $('songIn').files[0]; $('songIn').value = '';
  if (!f) return;
  if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|wav|ogg|opus)$/i.test(f.name)) { toast('That doesn\'t look like a song file (mp3, m4a, wav…).'); return; }
  const PIECE = 9 * 1024 * 1024, count = Math.max(1, Math.ceil(f.size / PIECE)), uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const name = f.name.replace(/[\\/:*?"<>|]/g, '').slice(0, 140);
  const msg = $('songMsg'); $('songAdd').classList.add('busy');
  try {
    for (let i = 0; i < count; i++) {
      msg.textContent = `Adding "${name}"… ${Math.round((i / count) * 100)}%`;
      const data = await blobToBase64(f.slice(i * PIECE, (i + 1) * PIECE));
      await apiPost({ action: 'upload', pin: cfg().pin, folder: 'Music', name, mime: f.type || 'audio/mpeg', uploadId, index: i, count, data });
    }
    msg.textContent = ''; toast(`🎵 "${name.replace(/\.[^.]+$/, '')}" added. Scripts and the editor can use it now.`, 5000);
    await loadPublished();
    if (tp.script && tp.script.song && findSong(tp.script.song)) toast('Your script\'s song is linked up ✓', 3500);
  } catch (e) { msg.textContent = `Couldn't add it (${e.message}).`; }
  $('songAdd').classList.remove('busy');
};
$('songAdd').onclick = () => $('songIn').click();

// ---- Teleprompter: read a story script while recording; its markers become the music & effects ----
// Script format: "# Title", an optional line about it, paragraphs separated by blank lines, and markers on
// their own lines between paragraphs: [music: cosy] [sound: rain] [voice: dream] ... [voice: off].
// [read: slow and soft] is a reading direction, shown on the teleprompter only.
// {her} and {him} become your names, {dog} her dog's.
// [poem] (or [lines]) on its own line keeps every line as written and steps through them one at a time;
// [poem] also marks the rhyme at the end of each line.
const ALIAS = { dreamy: 'dream', echo: 'dream', cave: 'hall', radio: 'phone', deep: 'giant', tiny: 'fairy', stop: 'off', none: 'off' };
function parseScript(text) {
  const her = names.listener || 'my love', him = names.reader || 'me', dog = names.dog || 'your pup';
  // {dog} at the start of a sentence gets a capital letter ("Your pup runs ahead").
  const dogAt = (m, off, all) => { const b = all.slice(0, off).trimEnd(); return !b || /[.!?"\n]$/.test(b) ? dog[0].toUpperCase() + dog.slice(1) : dog; };
  const lines = String(text).replace(/\r/g, '').replace(/\{her\}/gi, her).replace(/\{him\}/gi, him).replace(/\{dog\}/gi, dogAt).split('\n');
  let title = '', about = '', i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (/^#\s+/.test(lines[i] || '')) { title = lines[i].replace(/^#\s+/, '').trim(); i++; if (lines[i] && lines[i].trim() && !/^\[/.test(lines[i].trim())) { about = lines[i].trim(); i++; } }
  const items = [];
  let para = [], style = '', song = '', breathe = 0;
  const flush = () => { if (para.length) { items.push({ kind: 'para', text: para.join(style ? '\n' : ' '), lines: style ? para.slice() : [para.join(' ')] }); para = []; } };
  for (; i < lines.length; i++) {
    const l = lines[i].trim();
    const st = /^\[\s*(poem|lines)\s*\]$/i.exec(l);
    if (st) { flush(); style = st[1].toLowerCase(); continue; }
    // [read: fast and punchy] is a note to the reader, shown on the teleprompter only
    const rd = /^\[\s*(?:read|tip|how)\s*:\s*(.+?)\s*\]$/i.exec(l);
    if (rd) { flush(); items.push({ kind: 'tip', text: rd[1] }); continue; }
    // [song: Under the Crimson Weight] names a song in his Music folder; [music: song 0:00 loop 0:11-0:36]
    // then plays a section of it (from a time, looping A-B), [music: song 1:53 loud] plays on to the end.
    // [breathe: 2.5] gives every gap between paragraphs a short hold, so the music can rise and settle
    const br = /^\[\s*breathe?\s*:?\s*([\d.]+)\s*s?\s*\]$/i.exec(l);
    if (br) { breathe = Math.min(8, Math.max(0.5, Number(br[1]) || 2)); continue; }
    const sg = /^\[\s*song\s*:\s*(.+?)\s*\]$/i.exec(l);
    if (sg) { flush(); song = sg[1]; continue; }
    const fd = /^\[\s*music\s*:\s*fade(?:\s*out)?\s*([\d.]+)?\s*s?\s*\]$/i.exec(l);
    if (fd) { flush(); items.push({ kind: 'cue', type: 'music', value: 'fade', secs: Math.min(60, Math.max(1, Number(fd[1]) || 10)) }); continue; }
    const sm = /^\[\s*music\s*:\s*song\b([^\]]*)\]$/i.exec(l);
    if (sm) {
      flush();
      const sec = (x) => { const [m, ss] = x.split(':'); return ss == null ? Number(m) : Number(m) * 60 + Number(ss); };
      const rest = sm[1], lp = /loop\s+([\d:.]+)\s*-\s*([\d:.]+)/i.exec(rest), fr = /^\s*(?:from\s+)?([\d:.]+)/i.exec(rest.replace(/loop\s+[\d:.]+\s*-\s*[\d:.]+/i, '').replace(/\bblend\s+[\d.]+/i, ''));
      const a = lp ? sec(lp[1]) : NaN, b = lp ? sec(lp[2]) : NaN;
      // 'blend 3': a long, smooth crossfade (seconds) at the loop seam and into this section (ambient songs)
      const bl = /\bblend\s+([\d.]+)/i.exec(rest);
      items.push({ kind: 'cue', type: 'music', value: 'song', seg: { from: fr ? sec(fr[1]) : (lp ? a : 0), a, b, loud: /\bloud\b/i.test(rest), xf: bl ? Math.min(8, Math.max(0.1, Number(bl[1]) || 0)) : 0 } });
      continue;
    }
    // [pause: 2] holds the reading for that many seconds (a countdown shows), e.g. to let a gunshot land
    const ps = /^\[\s*(?:pause|hold)\s*:?\s*([\d.]+)\s*s?\b\s*([^\]]*?)\s*\]$/i.exec(l);
    if (ps) { flush(); items.push({ kind: 'pause', secs: Math.min(30, Math.max(0.3, Number(ps[1]) || 1)), label: ps[2] || '' }); continue; }
    const m = /^\[\s*(music|sound|voice)\s*:\s*([a-z ]+?)\s*\]$/i.exec(l) || (/^\[\s*\/\s*voice\s*\]$/i.test(l) ? [l, 'voice', 'off'] : null);
    if (m) {
      flush();
      const kind = m[1].toLowerCase(); let v = m[2].toLowerCase().trim(); v = ALIAS[v] || v;
      const ok = kind === 'music' ? v === 'off' || Stage.MOODS[v] : kind === 'sound' ? Stage.SFX[v] : v === 'off' || Stage.VOICE[v];
      if (ok) items.push({ kind: 'cue', type: kind === 'sound' ? 'sfx' : kind, value: v });
    } else if (!l) flush();
    else para.push(l);
  }
  flush();
  if (breathe) {
    // into each gap between two paragraphs that has no hold of its own: after its music and sounds
    // (so a new part of the song is already playing), before its reading direction
    const paraAt = items.map((x, k) => (x.kind === 'para' ? k : -1)).filter((k) => k >= 0);
    for (let n = paraAt.length - 1; n > 0; n--) {
      const gap = items.slice(paraAt[n - 1] + 1, paraAt[n]);
      if (gap.some((x) => x.kind === 'pause')) continue;
      const tip = gap.findIndex((x) => x.kind === 'tip');
      items.splice(tip >= 0 ? paraAt[n - 1] + 1 + tip : paraAt[n], 0, { kind: 'pause', secs: breathe, label: 'breathe', auto: true });
    }
  }
  return { title, about, items, style, song, words: items.filter((x) => x.kind === 'para').map((x) => x.text).join('\n\n') };
}
const tp = { script: null, cur: -1, line: 0, times: [], cuts: [], verseStart: 0, size: Number(store.get('st_tpsize')) || 26 };
const tpParas = () => tp.script.items.map((x, i) => (x.kind === 'para' ? i : -1)).filter((i) => i >= 0);
function tpRender() {
  const box = $('prompter');
  box.innerHTML = '';
  box.style.fontSize = `${tp.size}px`;
  if (!tp.script) return;
  const paras = tpParas(), style = tp.script.style;
  if (style) {
    const tip = document.createElement('div'); tip.className = 'tp-tip';
    tip.textContent = style === 'poem'
      ? 'Reading a poem: one line per breath, no rushing. Let the gold word at the end of each line land softly (that\'s the rhyme). A little pause after every line, a longer one between verses. Tap after each line.'
      : 'One line at a time: read it, breathe, tap for the next.';
    box.append(tip);
  }
  tp.script.items.forEach((it, i) => {
    const el = document.createElement('div');
    if (it.kind === 'para') {
      const isNow = i === paras[tp.cur];
      el.className = 'tp-p' + (style ? ' verse' : '') + (isNow ? (tp.hold ? ' now wait' : ' now') : paras.indexOf(i) >= 0 && paras.indexOf(i) < tp.cur ? ' past' : '');
      if (isNow && tp.go) el.classList.add('go');
      if (!style) el.textContent = it.text;
      else it.lines.forEach((ln, k) => {
        const row = document.createElement('div');
        row.className = 'tp-l' + (isNow ? (k === tp.line ? ' on' : k < tp.line ? ' read' : '') : '');
        const m = style === 'poem' ? /^(.*?)([\p{L}\p{N}'’-]+)([^\p{L}\p{N}]*)$/u.exec(ln) : null;
        if (m) { const rh = document.createElement('span'); rh.className = 'rh'; rh.textContent = m[2]; row.append(m[1], rh, m[3]); }
        else row.textContent = ln;
        el.append(row);
      });
    } else if (it.kind === 'tip') {
      // lit up while it's about the paragraph you're on or about to read
      const from = tp.cur < 0 ? -1 : paras[tp.cur], to = paras[tp.cur + 1] ?? Infinity;
      const nextUp = i > from && i < to, onNow = tp.cur >= 0 && i < paras[tp.cur] && !tp.script.items.slice(i + 1, paras[tp.cur]).some((x) => x.kind === 'para' || x.kind === 'tip');
      el.className = 'tp-read' + (nextUp ? ' next' : onNow ? ' now' : '');
      el.textContent = `🎬 ${it.text}`;
    } else if (it.kind === 'pause') {
      const live = tp.hold && tp.hold.items.includes(i);
      el.className = 'tp-hold' + (live ? ' live' : tp.times[i] != null ? ' done' : '');
      const lab = it.label ? it.label[0].toUpperCase() + it.label.slice(1) : '';
      const pt = live && tp.hold.parts ? tp.hold.parts.find((x) => x.i === i) : null;
      el.textContent = live ? `⏸ ${lab || 'Hold'}… ${Math.max(0, ((pt ? pt.to : tp.hold.until) - Date.now()) / 1000).toFixed(1)}` : `⏸ ${lab ? `${lab} · ` : 'Stop reading, '}hold ${it.secs}s`;
      if (live) el.dataset.label = lab || 'Hold';
      if (live) el.id = 'tpHoldNow';
    } else {
      el.className = 'tp-cue';
      const held = tp.script.items.slice(i + 1).find((x) => x.kind !== 'cue' && x.kind !== 'tip');
      const under = it.type !== 'voice' && !(held && held.kind === 'pause');
      el.textContent = (it.type === 'music' ? (it.value === 'off' ? '🔇 music stops' : it.value === 'song' ? `🎵 ${tp.script.song || 'Your song'} · ${segText(it.seg)}` : it.value === 'fade' ? `🎵 music slowly fades out (${it.secs}s)` : `🎵 ${Stage.MOODS[it.value]}`) : it.type === 'sfx' ? Stage.SFX[it.value] : it.value === 'off' ? '🎭 voice back to normal' : `🎭 ${Stage.VOICE[it.value]}`) + (under ? ' · keep reading' : '');
      if (tp.times[i] != null) el.classList.add('done');
    }
    box.append(el);
  });
  const now = box.querySelector('#tpHoldNow') || box.querySelector('.tp-l.on') || box.querySelector('.tp-p.now');
  if (now) box.scrollTo({ top: now.offsetTop - box.clientHeight * 0.3, behavior: 'smooth' });
}
/**
 * Give every marker between the current paragraph and the next one the time t; anything after a
 * [pause] lands once the hold is over. Returns the holds passed: { secs, items }.
 */
function tpStamp(t, uptoParaIdx) {
  const paras = tpParas(), from = tp.cur < 0 ? 0 : paras[tp.cur] + 1, to = uptoParaIdx >= paras.length ? tp.script.items.length : paras[uptoParaIdx];
  let off = 0; const held = [];
  for (let i = from; i < to; i++) {
    const it = tp.script.items[i];
    if ((it.kind === 'cue' || it.kind === 'pause') && tp.times[i] == null) tp.times[i] = Math.round((t + off) * 10) / 10;
    if (it.kind === 'pause') { off += it.secs; held.push(i); }
  }
  return { secs: off, items: held };
}
/** The countdown while he holds (for a gunshot to land, a beat of silence...), then "go". */
function tpHold(h) {
  clearInterval(tp.holdTimer); clearTimeout(tp.goTimer);
  // back-to-back holds count down one after another, each with its own time and words
  const start = Date.now(); let acc = 0;
  const parts = h.items.map((i) => { const secs = tp.script.items[i].secs, p = { i, from: start + acc * 1000, to: start + (acc + secs) * 1000 }; acc += secs; return p; });
  tp.hold = { until: start + h.secs * 1000, items: [parts[0].i], parts }; tp.go = false;
  tpRender();
  tp.holdTimer = setInterval(() => {
    const now = Date.now(), part = tp.hold.parts.find((p) => now < p.to);
    if (part) {
      if (tp.hold.items[0] !== part.i) { tp.hold.items = [part.i]; tpRender(); }
      const el = document.getElementById('tpHoldNow'); if (el) el.textContent = `⏸ ${el.dataset.label || 'Hold'}… ${((part.to - now) / 1000).toFixed(1)}`;
      return;
    }
    clearInterval(tp.holdTimer); tp.hold = null; tp.go = !tp.endHold; tpRender();
    if (tp.endHold) { tp.endHold = false; toast("That's the end. Tap Finish ✓", 5000); return; }
    tp.goTimer = setTimeout(() => { tp.go = false; const g = document.querySelector('.tp-p.go'); if (g) g.classList.remove('go'); }, 1200);
  }, 100);
}
function tpHoldClear() { clearInterval(tp.holdTimer); clearTimeout(tp.goTimer); tp.hold = null; tp.go = false; tp.endHold = false; }
function tpAdvance() {
  if (!tp.script || !rec || rec.state !== 'recording' || tp.hold) return;
  const paras = tpParas();
  if (tp.script.style && tp.cur >= 0 && tp.line < tp.script.items[paras[tp.cur]].lines.length - 1) { tp.line++; tpRender(); return; }
  if (tp.cur >= paras.length - 1) {
    // after the last words: a closing hold (e.g. the song playing out), then Finish
    const h = tpStamp(elapsed() / 1000, paras.length);
    if (h.secs > 0) { tp.endHold = true; tpHold(h); } else toast("That's the end. Tap Finish when you're ready.", 3000);
    return;
  }
  const t = elapsed() / 1000, h = tpStamp(t, tp.cur + 1);
  tp.cur++; tp.line = 0; tp.verseStart = t + h.secs; // a retake doesn't cut out the hold
  if (h.secs > 0) tpHold(h); else tpRender();
}
$('prompter').onclick = tpAdvance;
$('prompter').onkeydown = (e) => { if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); tpAdvance(); } };
$('tpBack').onclick = () => {
  if (!tp.script) return;
  if (tp.script.style && tp.line > 0) { tp.line--; tpRender(); return; }
  if (tp.cur <= 0) return;
  tpHoldClear();
  const paras = tpParas();
  for (let i = paras[tp.cur - 1] + 1; i < paras[tp.cur]; i++) tp.times[i] = null; // those markers get placed again
  tp.cur--; tp.line = 0; tpRender();
};
// A slip while reading: cut what's been read of this verse (or paragraph) and go again from its top.
// The cut is taken out of the recording when you stop; music and effects stay in time.
$('tpRedo').onclick = () => {
  if (!tp.script || !rec || rec.state === 'inactive' || tp.cur < 0) { toast('This works while you are recording from a script.'); return; }
  if (tp.hold) { toast('Hold for the countdown, then read it again after ▶ Go.', 2500); return; }
  const t = elapsed() / 1000;
  if (t - tp.verseStart < 0.4) return;
  tp.cuts.push([tp.verseStart, t]); tp.verseStart = t; tp.line = 0;
  if (rec.state === 'paused') $('pauseBtn').onclick(); // carry straight on
  tpRender();
  const box = $('prompter'); box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
  toast(`✂️ Cut. Take a breath, then read ${tp.script.style === 'poem' ? 'this verse' : 'this part'} again from the top.`, 3500);
  box.focus();
};
/** Recording time -> time in the finished recording, once the retakes are cut out. */
const afterCuts = (cuts) => (t) => { let d = 0; for (const [a, b] of cuts) { if (t >= b) d += b - a; else if (t > a) d += t - a; } return Math.round((t - d) * 10) / 10; };
function tpLabels() {
  const st = tp.script && tp.script.style;
  $('tpBack').textContent = st ? '◂ Back a line' : '◂ Back a paragraph';
  $('tpHint').textContent = st ? 'Tap the text after each line. Slipped up? Tap ↺ and read the verse again; the slip is cut out.' : 'Keep reading straight through each part, then tap. Only stop where ⏸ counts you down. Slipped up? Tap ↺ and read it again; the slip is cut out.';
  $('tpRedo').textContent = st === 'poem' ? '↺ Read this verse again' : '↺ Read this part again';
}
$('tpBigger').onclick = () => { tp.size = Math.min(44, tp.size + 2); store.set('st_tpsize', String(tp.size)); tpRender(); };
$('tpSmaller').onclick = () => { tp.size = Math.max(16, tp.size - 2); store.set('st_tpsize', String(tp.size)); tpRender(); };
const normName = (x) => String(x || '').toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** His song for a script's [song: ...] line: the Music-folder file whose name matches (or contains) it. */
const findSong = (name) => {
  const n = normName(name); if (!n) return null;
  const pick = (list) => list.find((m) => normName(m.title) === n) || list.find((m) => normName(m.title).includes(n));
  return pick(studioMusic || []) || pick(bundledSongs.map((b) => ({ id: `url:music/${b.file}`, title: b.title }))) || null;
};
let bundledSongs = [];
fetch('music/index.json', { cache: 'no-cache' }).then((r) => r.json()).then((l) => { bundledSongs = Array.isArray(l) ? l : []; if (cfg().pin) renderSongs(); }).catch(() => {});
const songTitle = (id) => (String(id).startsWith('url:') ? (bundledSongs.find((b) => `url:music/${b.file}` === id) || { title: 'Song' }).title : null);
const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
const segOf = (mood) => { const [from, a, b, loud] = String(mood).split('@')[1].split('|'); return { from: Number(from), a: a === '' ? NaN : Number(a), b: b === '' ? NaN : Number(b), loud: loud === '1' }; };
const segText = (sg) => (Number.isFinite(sg.a) && Number.isFinite(sg.b) ? `${sg.from < sg.a ? `from ${mmss(sg.from)}, then ` : ''}loops ${mmss(sg.a)}–${mmss(sg.b)}` : `from ${mmss(sg.from)} to the end`) + (sg.loud ? ' (louder)' : '');
/** The markers reached while recording -> music, sound and voice cues. */
function tpCues(total) {
  if (!tp.script) return [];
  const cues = []; let openVoice = null;
  tp.script.items.forEach((it, i) => {
    const t = tp.times[i];
    if (it.kind !== 'cue' || t == null) return;
    if (it.type === 'music' && it.value === 'song') {
      const m = findSong(tp.script.song), sg = it.seg;
      cues.push({ type: 'music', t, mood: m ? `track:${m.id}@${sg.from}|${Number.isFinite(sg.a) ? sg.a : ''}|${Number.isFinite(sg.b) ? sg.b : ''}|${sg.loud ? 1 : 0}${sg.xf ? `|${sg.xf}` : ''}` : 'stealth' });
    } else if (it.type === 'music' && it.value === 'fade') cues.push({ type: 'music', t, mood: `fade:${it.secs}` });
    else if (it.type === 'music') cues.push({ type: 'music', t, mood: it.value });
    else if (it.type === 'sfx') cues.push({ type: 'sfx', t, sfx: it.value });
    else {
      if (openVoice) { openVoice.end = t; openVoice = null; }
      if (it.value !== 'off') { openVoice = { type: 'voice', t, end: null, fx: it.value }; cues.push(openVoice); }
    }
  });
  if (openVoice) openVoice.end = Math.round(total * 10) / 10;
  return cues;
}
let myScripts = [], studioMusic = [];
async function loadScripts() {
  const sel = $('scriptSel'), keep = sel.value;
  sel.innerHTML = '<option value="">📜 Read from a script… (or just record)</option>';
  let bundled = [];
  try { bundled = await (await fetch('scripts/index.json', { cache: 'no-cache' })).json(); } catch { /* offline */ }
  const g1 = document.createElement('optgroup'); g1.label = 'Stories written for you';
  for (const b of bundled) g1.append(new Option(`${b.title} · ${b.about}`, `b:${b.file}`));
  if (bundled.length) sel.append(g1);
  if (myScripts.length) {
    const g2 = document.createElement('optgroup'); g2.label = 'Your scripts';
    for (const m of myScripts) g2.append(new Option(m.title, `m:${m.id}`));
    sel.append(g2);
  }
  sel.append(new Option('✍️ Paste a script…', 'paste'));
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
}
async function useScript(text) {
  tp.script = parseScript(text); tp.cur = -1; tp.line = 0; tp.times = []; tp.cuts = []; tpLabels();
  if (tp.script.song && !findSong(tp.script.song)) toast(`This story plays the song "${tp.script.song}". Add it with 🎵 Add a song (below), then choose the script again. (Until then a built-in mood stands in.)`, 9000);
  if (tp.script.title) $('sTitle').value = tp.script.title;
  $('sWords').value = tp.script.words;
  $('prompter').classList.remove('hidden'); $('tpRow').classList.remove('hidden'); $('scriptPasteBox').classList.add('hidden');
  tpRender();
}
$('scriptSel').onchange = async () => {
  const v = $('scriptSel').value;
  $('scriptPasteBox').classList.toggle('hidden', v !== 'paste');
  if (!v || v === 'paste') { tp.script = null; $('prompter').classList.add('hidden'); $('tpRow').classList.add('hidden'); return; }
  try {
    const text = v.startsWith('b:') ? await (await fetch(`scripts/${v.slice(2)}`, { cache: 'no-cache' })).text() : (myScripts.find((m) => `m:${m.id}` === v) || {}).text;
    await useScript(text || '');
  } catch (e) { toast(`Couldn't open that script (${e.message}).`); }
};
$('scriptUse').onclick = async () => {
  const text = $('scriptPaste').value.trim();
  if (!text) return;
  const parsed = parseScript(text);
  const name = `script-${(parsed.title || 'my-story').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)}.txt`;
  try { await apiPost({ pin: cfg().pin, action: 'write', folder: 'data', name, text }); } catch (e) { toast(`Saved here only (${e.message}).`); }
  await useScript(text);
  loadPublished();
};

const recType = () => ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
const elapsed = () => (rec && rec.state === 'paused' ? pausedAt : Date.now()) - recStart - recPaused;
$('recBtn').onclick = async () => {
  let stream;
  // Studio quality: no phone-call processing (auto volume and echo removal squash a voice); noise
  // reduction only if he switches it on for a noisy room.
  const clean = $('noiseOn').checked;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: clean, autoGainControl: false, channelCount: 1, sampleRate: 48000, sampleSize: 16 } }); }
  catch { micFailed = true; checkMic(); $('micCard').classList.remove('hidden'); $('micCard').scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('The microphone is blocked - see the steps above.', 5000); return; }
  const type = recType();
  rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 128000 });
  chunks = []; recPaused = 0; recStart = Date.now();
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop()); stopMeter();
    recDur = elapsed() / 1000; recBlob = new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' });
    if (tp.script) tpStamp(recDur, tp.cur + 1); // markers after the last paragraph read (e.g. "music stops") land at the end
    if (tp.script) tpHoldClear();
    const remap = (map) => { tp.times = tp.times.map((t) => (t == null ? t : map(t))); recDur = map(recDur); };
    const said = [];
    if (tp.script && tp.cuts.length && window.Enhance && Enhance.splice) {
      $('pubMsg').textContent = `✂️ Taking out ${tp.cuts.length} retake${tp.cuts.length > 1 ? 's' : ''}…`;
      try {
        const map = afterCuts(tp.cuts);
        recBlob = await Enhance.splice(recBlob, tp.cuts); remap(map);
        said.push(`${tp.cuts.length} slip${tp.cuts.length > 1 ? 's' : ''} cut out`);
      } catch (e) { toast(`Couldn't cut the retakes out (${e.message}); the full take is kept.`, 6000); }
      tp.cuts = [];
    }
    // Then the long silences (stopping to find the place, the gap either side of a retake) are
    // shortened to a breath, so the reading flows. The timed holds are left exactly as they are.
    if ($('tightOn').checked && window.Enhance && Enhance.gaps) {
      $('pubMsg').textContent = '✂️ Smoothing out the long pauses…';
      try {
        const holds = tp.script ? tp.script.items.map((it, i) => (it.kind === 'pause' && tp.times[i] != null ? [tp.times[i] - 0.4, tp.times[i] + it.secs + 0.8] : null)).filter(Boolean) : [];
        const g = await Enhance.gaps(recBlob, { protect: holds });
        if (g.length) { const map = afterCuts(g); recBlob = await Enhance.splice(recBlob, g); remap(map); said.push(`${g.length} long pause${g.length > 1 ? 's' : ''} smoothed`); }
      } catch { /* keep it as it is */ }
    }
    $('pubMsg').textContent = '';
    if (said.length) toast(`✂️ ${said.join(', ')}`, 4000);
    if (tp.script) {
      recCues = tpCues(recDur);
      if (recCues.length) toast(`${recCues.length} music, sound and voice moments placed for you ✨`, 4500);
    } else recCues = [];
    draftId = null; enhancedCache = null; saveDraft(true); // kept safe on this phone straight away
    $('preview').src = URL.createObjectURL(recBlob); $('preview').classList.remove('hidden');
    $('afterRec').classList.remove('hidden');
    $('recBtn').classList.remove('hidden', 'live'); $('recBtn').disabled = true; $('pauseBtn').classList.add('hidden'); $('stopBtn').classList.add('hidden');
  };
  rec.start(1000);
  if (tp.script) { tpHoldClear(); tp.cur = -1; tp.line = 0; tp.times = []; tp.cuts = []; tp.verseStart = 0; const h0 = tpStamp(0, 0); tp.cur = 0; tp.verseStart = h0.secs; if (h0.secs > 0) tpHold(h0); else tpRender(); $('prompter').focus(); }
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
  if (!confirm('Record this one again from the start? (The take you have now stays in your Drafts.)')) return;
  draftId = null; recBlob = null; recCues = []; $('preview').classList.add('hidden'); $('afterRec').classList.add('hidden'); $('recBtn').disabled = false; $('recTime').textContent = '0:00';
  if (tp.script) { tp.cur = -1; tp.line = 0; tp.times = []; tp.cuts = []; tpRender(); }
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
  recBlob = f; recDur = 0; recCues = []; draftId = null; enhancedCache = null;
  if (!$('sTitle').value) $('sTitle').value = f.name.replace(/\.[^.]+$/, '');
  $('preview').src = URL.createObjectURL(f); $('preview').classList.remove('hidden'); $('afterRec').classList.remove('hidden');
  $('preview').onloadedmetadata = () => { if (Number.isFinite($('preview').duration)) recDur = $('preview').duration; saveDraft(true); };
};
const blobToBase64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
$('publishBtn').onclick = () => publishNow();
async function publishNow() {
  const title = $('sTitle').value.trim();
  if (!title) { toast('Give the story a title first.'); show('studio'); $('sTitle').focus(); return false; }
  if (!recBlob) return false;
  const btn = $('publishBtn'); btn.disabled = true;
  const fin = await finalRecording();
  const upBlob = fin.blob;
  const PIECE = 9 * 1024 * 1024; // (a multiple of 3 bytes isn't needed: each piece is decoded on its own)
  const count = Math.max(1, Math.ceil(upBlob.size / PIECE));
  const uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const type = upBlob.type || 'audio/webm';
  const ext = /mp4|m4a|aac/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : /mpeg|mp3/.test(type) ? 'mp3' : /wav/.test(type) ? 'wav' : 'webm';
  try {
    for (let i = 0; i < count; i++) {
      $('pubMsg').textContent = `Publishing… ${Math.round((i / count) * 100)}%`;
      const data = await blobToBase64(upBlob.slice(i * PIECE, (i + 1) * PIECE));
      const r = await apiPost({ action: 'upload', pin: cfg().pin, folder: '', name: `${title.replace(/[\\/:*?"<>|]/g, '').slice(0, 110) || 'Story'}.${ext}`, mime: type, uploadId, index: i, count, data });
      if (i === count - 1) {
        // The story's details live next to it, in data/<id>.json.
        await writeData(`${r.id}.json`, { title, note: $('sNote').value.trim(), words: $('sWords').value.trim(), duration: Math.round(recDur) || null, cues: recCues || [], polish: !fin.enhanced });
      }
    }
    $('pubMsg').textContent = '';
    toast('Published - it will appear on her side 💛', 5000);
    if (draftId) { await saved.del('drafts', draftId).catch(() => {}); draftId = null; loadDrafts(); }
    $('sTitle').value = ''; $('sNote').value = ''; $('sWords').value = ''; recBlob = null;
    $('preview').classList.add('hidden'); $('afterRec').classList.add('hidden'); $('recBtn').disabled = false; $('recTime').textContent = '0:00'; $('fileIn').value = '';
    loadPublished(); refresh(true);
    return true;
  } catch (e) { $('pubMsg').textContent = `Couldn't publish (${e.message}). Your recording is still here - try again.`; toast(`Couldn't publish (${e.message})`, 6000); return false; }
  finally { btn.disabled = false; }
}
// Hear it exactly as she will (polished voice, music, sounds, voice effects) and adjust, before publishing.
$('previewFx').onclick = async () => {
  if (!recBlob) return;
  const fin = await finalRecording();
  if (!fin) return;
  openEditor({ draft: true, id: 'draft', title: $('sTitle').value.trim() || 'Your new recording', cues: recCues || [], duration: recDur, blob: fin.blob, original: fin.enhanced ? recBlob : null, polish: !fin.enhanced }, studioMusic);
};
/** The recording as she'll get it: enhanced on this phone (once), unless switched off. */
async function finalRecording() {
  if (!$('enhOn').checked || !window.Enhance) return { blob: recBlob, enhanced: false };
  if (enhancedCache && enhancedCache.src === recBlob) return enhancedCache;
  const msg = $('pubMsg'), btns = [$('previewFx'), $('publishBtn')], labels = btns.map((b) => b.textContent);
  btns.forEach((b) => { b.disabled = true; });
  try {
    const t0 = Date.now();
    // Progress on the button itself (and a safety net: never hang - go out as recorded instead).
    const work = Enhance.run(recBlob, (step, f) => {
      const txt = `✨ ${step}${f > 0 && f < 1 ? ` ${Math.round(f * 100)}%` : ''}`;
      msg.textContent = txt; $('previewFx').textContent = txt.length > 34 ? `✨ Enhancing… ${f > 0 && f < 1 ? `${Math.round(f * 100)}%` : ''}` : txt;
    });
    const limit = Math.max(120000, (recDur || 60) * 1500);
    const r = await Promise.race([work, new Promise((_, no) => setTimeout(() => no(new Error('it took too long')), limit))]);
    msg.textContent = `✨ Enhanced in ${Math.max(1, Math.round((Date.now() - t0) / 1000))} s: gentle noise removal, warm EQ, softer "s" sounds, podcast loudness.`;
    enhancedCache = { src: recBlob, blob: r.blob, enhanced: true };
    saveDraft(true); // so opening the draft later doesn't need enhancing again
    return enhancedCache;
  } catch (e) {
    msg.textContent = `Couldn't enhance this one (${e.message}) - it will go out as recorded.`;
    toast(`Couldn't enhance this one (${e.message}). Carrying on with the original recording.`, 6000);
    return { blob: recBlob, enhanced: false };
  } finally {
    btns.forEach((b, i) => { b.disabled = false; b.textContent = labels[i]; });
  }
}

// ---- Drafts: recordings kept on this phone until he publishes them ------------------------------
async function saveDraft(quiet) {
  if (!recBlob) return;
  if (!draftId) draftId = `d${Date.now().toString(36)}`;
  const d = { id: draftId, title: $('sTitle').value.trim(), note: $('sNote').value.trim(), words: $('sWords').value.trim(), cues: recCues || [], duration: recDur || 0,
    blob: recBlob, enhanced: enhancedCache && enhancedCache.src === recBlob ? enhancedCache.blob : null, enhVer: ENH_VER, saved: Date.now() };
  try {
    await saved.put('drafts', draftId, d);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if (!quiet) toast('Saved in your Drafts on this phone 💾');
    loadDrafts();
  } catch (e) { toast(`Couldn't save the draft (${e.message})`, 6000); }
}
$('draftBtn').onclick = () => saveDraft(false);
async function loadDrafts() {
  let ds = [];
  try { ds = await saved.all('drafts'); } catch { /* no drafts store */ }
  ds.sort((a, b) => b.saved - a.saved);
  $('draftsTitle').classList.toggle('hidden', !ds.length);
  const list = $('draftList'); list.innerHTML = '';
  for (const d of ds) {
    const row = document.createElement('div'); row.className = 'pub draft' + (d.id === draftId ? ' open' : '');
    const t = document.createElement('span'); t.textContent = d.title || 'Untitled recording';
    const m = document.createElement('span'); m.className = 'h';
    m.textContent = `${new Date(d.saved).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}${d.duration ? ` · ${fmt(d.duration)}` : ''}${d.enhanced && d.enhVer === ENH_VER ? ' · ✨' : ''}${d.id === draftId ? ' · open now' : ''}`;
    const open = document.createElement('button'); open.className = 'ghost'; open.textContent = 'Open';
    open.onclick = () => openDraft(d);
    const del = document.createElement('button'); del.className = 'ghost'; del.textContent = 'Delete';
    del.onclick = async () => {
      if (!confirm(`Delete the draft "${d.title || 'Untitled recording'}"? This can't be undone.`)) return;
      await saved.del('drafts', d.id).catch(() => {});
      if (d.id === draftId) draftId = null;
      loadDrafts();
    };
    row.append(t, m, open, del); list.append(row);
  }
}
async function openDraft(d) {
  if (rec && rec.state !== 'inactive') { toast('Finish the recording first.'); return; }
  if (recBlob && draftId !== d.id) await saveDraft(true); // what's open now stays safe
  draftId = d.id; recBlob = d.blob; recCues = d.cues || []; recDur = d.duration || 0;
  // An enhancement made by an older version of Enhance voice is redone with the current one.
  enhancedCache = d.enhanced && d.enhVer === ENH_VER ? { src: recBlob, blob: d.enhanced, enhanced: true } : null;
  $('sTitle').value = d.title || ''; $('sNote').value = d.note || ''; $('sWords').value = d.words || '';
  $('preview').src = URL.createObjectURL(recBlob); $('preview').classList.remove('hidden'); $('afterRec').classList.remove('hidden');
  $('recBtn').disabled = true; $('recTime').textContent = fmt(recDur); $('pubMsg').textContent = '';
  if (tp.script) { tp.cur = -1; tp.times = []; tpRender(); }
  loadDrafts();
  $('afterRec').scrollIntoView({ behavior: 'smooth', block: 'center' });
  toast('Draft opened - preview, adjust or publish it 💛');
}

// ---- Editor (his side): music, voice effects and sounds on a published story ----------------------
const edEl = new Audio();
edEl.preload = 'auto';
let edStage = null, edStory = null, edCues = [], edMusic = [], edOpenVoice = null, edTimer = null;
const cueLabel = (c) => c.type === 'music'
  ? (c.mood === 'off' ? '🔇 Music stops' : String(c.mood).startsWith('fade:') ? `🎵 Music fades out (${c.mood.slice(5)}s)` : String(c.mood).startsWith('track:') ? `🎵 ${songTitle(c.mood.slice(6).split('@')[0]) || (edMusic.find((m) => `track:${m.id}` === c.mood.split('@')[0]) || { title: 'Song' }).title}${c.mood.includes('@') ? ` · ${segText(segOf(c.mood))}` : ''}` : `🎵 ${Stage.MOODS[c.mood] || c.mood}`)
  : c.type === 'voice' ? `${Stage.VOICE[c.fx] || c.fx}` : `${Stage.SFX[c.sfx] || c.sfx}`;
async function openEditor(s, music) {
  edStory = s; edMusic = music; edCues = (s.cues || []).map((c) => ({ ...c })); edOpenVoice = null;
  show('editor'); location.hash = 'editor';
  $('edTitle').textContent = s.draft ? `${s.title} · preview (not published yet)` : s.title;
  $('edSave').textContent = s.draft ? 'Publish to her ❤️' : 'Save for her ❤️';
  $('edMain').classList.add('hidden'); $('edLoading').classList.remove('hidden');
  try {
    const blob = s.draft ? s.blob : await getAudio(s, (f) => { $('edLoading').textContent = `Loading the recording… ${Math.round(f * 100)}%`; });
    edEl.src = URL.createObjectURL(blob);
    if (!edStage) edStage = new Stage(edEl, { trackUrl });
    edStage.setCues(edCues, s.polish !== false);
    $('edAB').classList.toggle('hidden', !(s.draft && s.original));
    $('edAB').textContent = '🅰🅱 Hear the original';
    $('edLoading').classList.add('hidden'); $('edMain').classList.remove('hidden');
    edEl.onloadedmetadata = () => edDraw();
    const tone = edCues.find((c) => c.type === 'tone');
    $('edTone').value = String(Math.round((tone ? tone.v : 0) * 100)); edToneText();
    const mix = edCues.find((c) => c.type === 'mix');
    $('edMusicVol').value = String(Math.round((mix ? mix.music : 1) * 100)); edMusicText();
    edDraw();
  } catch (e) { $('edLoading').textContent = `Couldn't load it (${e.message}).`; }
}
function edDraw() {
  const d = edEl.duration || edStory.duration || 1, t = edEl.currentTime || 0;
  $('edNow').textContent = fmt(t); $('edLen').textContent = fmt(d);
  $('edHead').style.left = `${(t / d) * 100}%`; $('edDone').style.width = `${(t / d) * 100}%`;
  const marks = $('edMarks'); marks.innerHTML = '';
  for (const c of edCues) {
    if (c.type === 'tone' || c.type === 'mix') continue;
    if (c.type === 'voice') { const sp = document.createElement('div'); sp.className = 'span-voice'; sp.style.left = `${(c.t / d) * 100}%`; sp.style.width = `${(((c.end || c.t + 20) - c.t) / d) * 100}%`; marks.append(sp); }
    const m = document.createElement('div'); m.className = `mark ${c.type}`; m.style.left = `${(c.t / d) * 100}%`;
    m.textContent = cueLabel(c).split(' ')[0]; marks.append(m);
  }
  const list = $('edCues'); list.innerHTML = '';
  const shown = edCues.filter((c) => c.type !== 'tone' && c.type !== 'mix');
  if (!shown.length) list.innerHTML = '<p class="muted small">Nothing yet - play it back and tap a button above at the right moment.</p>';
  for (const c of shown.slice().sort((a, b) => a.t - b.t)) {
    const row = document.createElement('div'); row.className = 'cue';
    const tm = document.createElement('button'); tm.className = 'tm'; tm.textContent = c.type === 'voice' ? `${fmt(c.t)}–${fmt(c.end || c.t + 20)}` : fmt(c.t);
    tm.onclick = () => { edEl.currentTime = Math.max(0, c.t - 2); edEl.play().catch(() => {}); };
    const lb = document.createElement('span'); lb.textContent = cueLabel(c);
    const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.setAttribute('aria-label', 'Remove');
    x.onclick = () => { edCues = edCues.filter((y) => y !== c); if (edOpenVoice === c) edOpenVoice = null; edChanged(); };
    row.append(tm, lb, x);
    if (c.type === 'voice') {
      // How strongly the effect is mixed in: a hint of it … the full effect.
      const amt = document.createElement('label'); amt.className = 'amt';
      const r = document.createElement('input'); r.type = 'range'; r.min = '10'; r.max = '100'; r.step = '5';
      r.value = String(Math.round((c.amt == null ? 1 : c.amt) * 100)); r.setAttribute('aria-label', 'Effect strength');
      const v = document.createElement('span'); const say = () => { v.textContent = `${r.value}%`; }; say();
      r.oninput = () => { c.amt = Number(r.value) / 100; say(); edStage.apply(false); };
      r.onchange = () => { if (edEl.paused || edEl.currentTime < c.t || edEl.currentTime > (c.end || c.t + 20)) { edEl.currentTime = c.t; edEl.play().catch(() => {}); } };
      amt.append('A hint', r, 'Full', v); row.append(amt);
    }
    list.append(row);
  }
  $('endVoice').classList.toggle('hidden', !edOpenVoice);
}
// His whole voice: softer and warmer … crisper and sharper (kept as a 'tone' cue at the start).
function edToneText() {
  const v = Number($('edTone').value);
  $('edToneVal').textContent = v === 0 ? 'As recorded' : v < 0 ? `Softer ${-v}%` : `Crisper ${v}%`;
}
$('edTone').oninput = () => {
  const v = Number($('edTone').value) / 100;
  edCues = edCues.filter((c) => c.type !== 'tone');
  if (v) edCues.push({ type: 'tone', t: 0, v });
  if (edStage) { edStage.cues = edStage.cues.filter((c) => c.type !== 'tone').concat(v ? [{ type: 'tone', t: 0, v }] : []); edStage.setTone(v); }
  edToneText();
};
$('edTone').onchange = () => { if (edEl.paused) edEl.play().catch(() => {}); };
$('edToneReset').onclick = () => { $('edTone').value = '0'; $('edTone').oninput(); };
// The background music level for the whole story (kept as a 'mix' cue; 100% = as it comes).
function edMusicText() {
  const v = Number($('edMusicVol').value);
  $('edMusicVal').textContent = v === 0 ? 'No music' : v === 100 ? 'Normal' : `${v}%`;
}
$('edMusicVol').oninput = () => {
  const v = Number($('edMusicVol').value) / 100;
  edCues = edCues.filter((c) => c.type !== 'mix');
  if (v !== 1) edCues.push({ type: 'mix', t: 0, music: v });
  if (edStage) { edStage.cues = edStage.cues.filter((c) => c.type !== 'mix').concat(v !== 1 ? [{ type: 'mix', t: 0, music: v }] : []); edStage.setMusicMix(v); }
  edMusicText();
};
$('edMusicVol').onchange = () => { if (edEl.paused) edEl.play().catch(() => {}); };
$('edMusicReset').onclick = () => { $('edMusicVol').value = '100'; $('edMusicVol').oninput(); };
function edChanged() { edStage.setCues(edCues, edStory.polish !== false); edDraw(); }
// Before / after: swap between the enhanced and the original recording at the same moment.
$('edAB').onclick = () => {
  const s = edStory; if (!s || !s.original) return;
  const t = edEl.currentTime, playing = !edEl.paused;
  s.showingOriginal = !s.showingOriginal;
  edEl.src = URL.createObjectURL(s.showingOriginal ? s.original : s.blob);
  edEl.onloadedmetadata = () => { edEl.currentTime = t; if (playing) edEl.play().catch(() => {}); edDraw(); };
  $('edAB').textContent = s.showingOriginal ? '✨ Hear it enhanced' : '🅰🅱 Hear the original';
  toast(s.showingOriginal ? 'Original recording' : 'Enhanced ✨');
};
edEl.onplay = () => { $('edPlay').textContent = '❚❚'; clearInterval(edTimer); edTimer = setInterval(edDraw, 250); };
edEl.onpause = () => { $('edPlay').textContent = '▶'; clearInterval(edTimer); edDraw(); };
$('edPlay').onclick = () => (edEl.paused ? edEl.play().catch(() => {}) : edEl.pause());
$('edBack5').onclick = () => { edEl.currentTime = Math.max(0, edEl.currentTime - 5); edDraw(); };
$('edFwd5').onclick = () => { edEl.currentTime = Math.min(edEl.duration || 0, edEl.currentTime + 5); edDraw(); };
$('edLine').onclick = (e) => { const r = $('edLine').getBoundingClientRect(); edEl.currentTime = ((e.clientX - r.left) / r.width) * (edEl.duration || 0); edDraw(); };
$('edBack').onclick = () => {
  edEl.pause();
  if (edStory && edStory.draft) { recCues = edCues.slice().sort((a, b) => a.t - b.t); saveDraft(true); } // keep the adjustments
  show('studio'); openStudio();
};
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
  const v = await pick([['Moods (made live)', Object.entries(Stage.MOODS)], ['Your songs', [...edMusic.map((m) => [`track:${m.id}`, `🎵 ${m.title}`]), ...bundledSongs.map((b) => [`track:url:music/${b.file}`, `🎵 ${b.title}`])]], ['', [['off', '🔇 Stop the music']]]]);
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
  if (edStory && edStory.draft) {
    edEl.pause();
    recCues = edCues.slice().sort((a, b) => a.t - b.t);
    show('studio'); openStudio();
    await publishNow();
    return;
  }
  const btn = $('edSave'); btn.disabled = true;
  try {
    const cues = edCues.slice().sort((a, b) => a.t - b.t);
    const s = edStory;
    await writeData(`${s.id}.json`, { title: s.title, note: s.note, words: s.words, duration: s.duration, cues, polish: s.polish });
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
// ---- Updates: check whenever the app is opened or brought back, and switch to the new version -------
const APP_VERSION = 38; // keep in step with CACHE in sw.js
$('appVer').textContent = `Story Time · version ${APP_VERSION}`;
const busyNow = () => (rec && rec.state !== 'inactive') || (audio && !audio.paused) || !edEl.paused || !$('editor').classList.contains('hidden');
$('updGo').onclick = () => location.reload();
if ('serviceWorker' in navigator) {
  let reg = null, had = !!navigator.serviceWorker.controller;
  const check = () => (reg ? reg.update().catch(() => {}) : Promise.resolve());
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => { reg = r; check(); }).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setInterval(check, 30 * 60 * 1000);
  // The new version has taken over: refresh now if nothing's going on, otherwise offer it.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) { had = true; return; } // first time the app is installed: nothing to refresh
    if (busyNow()) $('updBar').classList.remove('hidden'); else location.reload();
  });
  $('checkUpd').onclick = async () => {
    toast('Checking…');
    await check();
    setTimeout(() => { if (!reg || (!reg.installing && !reg.waiting)) toast(`You have the latest version (${APP_VERSION}) ✓`); }, 1500);
  };
} else $('checkUpd').classList.add('hidden');
start();
window.__st = { cfg, refresh, stories: () => stories, amb, sleep };
