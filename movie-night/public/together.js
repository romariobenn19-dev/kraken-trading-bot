/* Movie Night - together features while watching: curtains countdown, live chat,
 * hold-to-cuddle, love notes, snapshots, skip intro, next episode, and the diary rating card.
 * Uses globals from app.js and home.js. */
'use strict';

// ---- Messages from the server ------------------------------------------------------------
function onFeatureMessage(m) {
  switch (m.t) {
    case 'fchanged': loadFeatures(); break;
    case 'chat': showChat(m); break;
    case 'cuddle': onCuddle(m); break;
    case 'countdown': showCurtains(m.at); break;
    case 'nextUp': showNextUp(m); break;
    case 'rateMe': if (typeof Downloads !== 'undefined' && m.movieId) Downloads.markWatched(m.movieId); openRateCard(m.entryId, m.title, m.movieId); break;
    case 'snap': flash(); toast(`📸 ${m.by === myName() ? 'You' : petName(m.by)} saved a moment to your diary`); break;
    case 'wheel': if (!meta) { showTab('pick'); showWheel(m); } break;
    case 'wantAck': toast(m.by === myName()
      ? `⏳ Getting "${m.title}" ready. It'll open on both screens in about a minute.`
      : `⏳ ${petName(m.by)} picked "${m.title}". It'll open on both screens in about a minute.`, 7000); break;
    default: if (typeof onFunMessage === 'function') onFunMessage(m);
  }
}

// ---- Curtains + 3-2-1 when a movie starts -----------------------------------------------
function showCurtains(at) {
  if (!meta) return;
  const el = $('curtains');
  el.classList.remove('hidden', 'open');
  const tick = () => {
    const left = at - serverNow();
    if (left <= 0) {
      el.classList.add('open');
      $('curtainCount').textContent = '';
      setTimeout(() => el.classList.add('hidden'), 1600);
      return;
    }
    $('curtainCount').textContent = String(Math.min(3, Math.ceil(left / 1000)));
    setTimeout(tick, 100);
  };
  tick();
}

// ---- Live chat --------------------------------------------------------------------------------
$('chatBtn').onclick = (e) => {
  e.stopPropagation();
  const bar = $('chatBar');
  bar.classList.toggle('hidden');
  if (!bar.classList.contains('hidden')) { showChrome(); $('chatInput').focus(); }
};
$('chatBar').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text) return;
  send({ t: 'chat', text });
  $('chatInput').value = '';
};
$('chatInput').addEventListener('keydown', (e) => {
  e.stopPropagation(); // don't let typing trigger player shortcuts (space = pause)
  if (e.key === 'Escape') $('chatBar').classList.add('hidden');
});
function showChat(m) {
  const log = $('chatLog');
  const el = document.createElement('div');
  el.className = `chat-msg ${m.from === myName() ? 'mine' : ''}`;
  el.innerHTML = `<span class="avatar">${Art.head(avatarFor({ name: m.from }))}</span><span class="chat-bubble"><b></b><span></span></span>`;
  el.querySelector('b').textContent = petName(m.from);
  el.querySelector('.chat-bubble span').textContent = m.text;
  log.appendChild(el);
  while (log.children.length > 4) log.firstChild.remove();
  setTimeout(() => el.classList.add('fade'), 9000);
  setTimeout(() => el.remove(), 10000);
}

// ---- Hold to cuddle ----------------------------------------------------------------------------
// Press and hold 🤗. If the other one is holding too, the cuddle scene opens: our white Christmas
// living room from behind the sofa, and the movie slides into the TV in front of us.
let holdingNow = false;
const startHold = (e) => {
  e.preventDefault();
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
  if (holdingNow) return;
  holdingNow = true; $('cuddleBtn').classList.add('holding'); showChrome(); send({ t: 'hold', on: true });
};
const endHold = () => { if (!holdingNow) return; holdingNow = false; $('cuddleBtn').classList.remove('holding'); send({ t: 'hold', on: false }); };
$('cuddleBtn').addEventListener('pointerdown', startHold);
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) $('cuddleBtn').addEventListener(ev, endHold);
$('cuddleBtn').addEventListener('contextmenu', (e) => e.preventDefault());
let heartTimer = null;
let cuddleState = { holders: [], on: false };
function onCuddle(m) {
  const me = myName();
  const others = m.holders.filter((n) => n !== me);
  const mine = m.holders.includes(me);
  const was = cuddleState;
  cuddleState = m;
  $('cuddleBtn').classList.toggle('invite', others.length > 0 && !mine);
  if (m.on) {
    cuddleAsk(null);
    if (!heartTimer) { heartTimer = setInterval(spawnHeart, 260); for (let i = 0; i < 14; i++) setTimeout(spawnHeart, i * 40); }
    if (!was.on && navigator.vibrate) { try { navigator.vibrate([40, 60, 40]); } catch { /* not allowed */ } }
    openCuddleRoom(m.holders);
    return;
  }
  clearInterval(heartTimer); heartTimer = null;
  closeCuddleRoom();
  if (others.length && !mine) {
    cuddleAsk('ask', others[0]);
    if (!was.holders.some((n) => n !== me) && navigator.vibrate) { try { navigator.vibrate([80, 80, 80]); } catch { /* not allowed */ } }
  } else if (mine) {
    const them = (peers || []).map((p) => p.name).find((n) => n !== me);
    cuddleAsk('wait', them);
  } else cuddleAsk(null);
}
/** The speech bubble over the 🤗 button: "X wants a cuddle" or "Waiting for X…". */
function cuddleAsk(kind, name) {
  let el = $('cuddleAsk');
  if (!kind) { if (el) el.remove(); $('stage').classList.remove('cuddle-asking'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'cuddleAsk'; el.setAttribute('role', 'status'); $('stage').appendChild(el); }
  const who = name ? petName(name) : '';
  const xmas = document.body.dataset.season === 'christmas';
  el.className = `cuddle-ask ${kind}`;
  el.innerHTML = kind === 'ask'
    ? `<span class="avatar">${Art.head(avatarFor({ name }))}</span><div><b>${escapeHtml(who || 'Someone')} wants a cuddle${xmas ? ' 🎄' : ''}</b><small>Press and hold 🤗 to cuddle up together</small></div>`
    : `<span class="cuddle-ring">🤗</span><div><b>Holding out your arms…</b><small>${who ? `Waiting for ${escapeHtml(who)} to hold 🤗 too` : 'Waiting for a cuddle back'}</small></div>`;
  $('stage').classList.add('cuddle-asking');
  showChrome();
  // point the bubble at the button
  requestAnimationFrame(() => {
    const b = $('cuddleBtn').getBoundingClientRect(), st = $('stage').getBoundingClientRect(), w = el.offsetWidth;
    if (!b.width) return;
    const cx = b.left - st.left + b.width / 2;
    const left = Math.max(12, Math.min(st.width - w - 12, cx - w / 2));
    el.style.left = `${left}px`; el.style.right = 'auto';
    el.style.bottom = `${st.bottom - b.top + 14}px`;
    el.style.setProperty('--tip', `${cx - left}px`);
  });
}

// ---- The cuddle scene ----
let roomOpenedAt = 0, roomCloseTimer = null;
function openCuddleRoom(holders) {
  clearTimeout(roomCloseTimer);
  if (!meta || $('player').classList.contains('hidden') || !Art.cuddleRoom) return;
  let room = $('cuddleRoom');
  if (!room) {
    room = document.createElement('div');
    room.id = 'cuddleRoom';
    room.className = 'cuddle-room';
    room.setAttribute('aria-hidden', 'true');
    room.innerHTML = `${Art.cuddleRoom()}<div class="cu-caption"></div>`;
    $('stage').insertBefore(room, $('subsLayer').nextSibling);
  }
  const names = holders.map((n) => (n === myName() ? 'you' : petName(n)));
  room.querySelector('.cu-caption').textContent = `🤍 Cuddled up: ${names.join(' & ')}${document.body.dataset.season === 'christmas' ? ' 🎄' : ''}`;
  if (room.classList.contains('on')) return;
  roomOpenedAt = Date.now();
  room.style.display = '';
  void room.offsetWidth;
  room.classList.add('on');
  $('stage').classList.add('cuddle-on');
  video.classList.add('cuddle-tv');
  fitTv();
}
/** Slide the movie into the TV: the picture (not the letterboxing) lands exactly on the screen. */
function fitTv() {
  const room = $('cuddleRoom');
  if (!room || !room.classList.contains('on')) return;
  const svg = room.querySelector('svg');
  const wide = innerWidth / Math.max(1, innerHeight) >= 1.2;
  svg.setAttribute('preserveAspectRatio', wide ? 'xMidYMid slice' : 'xMidYMid meet');
  svg.setAttribute('viewBox', wide ? '0 0 1600 900' : '330 40 940 860'); // a phone held upright: closer in on the TV and us
  const r = room.querySelector('#cuTv').getBoundingClientRect(), st = $('stage').getBoundingClientRect();
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
  const k = Math.min(st.width / vw, st.height / vh), pw = vw * k, ph = vh * k;
  const px = (st.width - pw) / 2, py = (st.height - ph) / 2;
  const sc = Math.min(r.width / pw, r.height / ph);
  const cx = r.left - st.left + r.width / 2, cy = r.top - st.top + r.height / 2;
  video.style.transformOrigin = '0 0';
  video.style.transform = `translate(${(cx - (px + pw / 2) * sc).toFixed(1)}px, ${(cy - (py + ph / 2) * sc).toFixed(1)}px) scale(${sc.toFixed(4)})`;
}
function closeCuddleRoom(now = false) {
  const room = $('cuddleRoom');
  if (!room || !room.classList.contains('on')) return;
  clearTimeout(roomCloseTimer);
  const wait = now ? 0 : Math.max(0, 6000 - (Date.now() - roomOpenedAt));
  roomCloseTimer = setTimeout(() => {
    if (cuddleState.on && !now) return;
    room.classList.remove('on');
    $('stage').classList.remove('cuddle-on');
    video.style.transform = '';
    setTimeout(() => { if (!room.classList.contains('on')) { video.classList.remove('cuddle-tv'); video.style.transformOrigin = ''; } }, 1300);
  }, wait);
}
addEventListener('resize', fitTv);
video.addEventListener('loadedmetadata', fitTv);

function spawnHeart() {
  const h = document.createElement('div');
  h.className = 'heart';
  const xmas = document.body.dataset.season === 'christmas';
  const set = xmas ? ['❤️', '💕', '🤍', '💖', '❄️', '✨', '🤍'] : ['❤️', '💕', '💗', '💖', '🤍'];
  h.textContent = set[Math.floor(Math.random() * set.length)];
  h.style.left = `${Math.random() * 100}%`;
  h.style.fontSize = `${20 + Math.random() * 30}px`;
  h.style.animationDuration = `${3 + Math.random() * 2}s`;
  $('hearts').appendChild(h);
  setTimeout(() => h.remove(), 5200);
}

// ---- Love notes ----------------------------------------------------------------------------
$('noteBtn').onclick = (e) => {
  e.stopPropagation();
  if (!meta) return;
  const t = video.currentTime;
  $('noteWhere').textContent = `At ${fmt(t)} in ${meta.title}. It'll pop up for the other person when they reach this moment.`;
  $('noteText').value = '';
  $('noteSheet').classList.remove('hidden');
  $('noteText').focus();
  $('noteSave').onclick = () => {
    const text = $('noteText').value.trim();
    if (!text) return;
    send({ t: 'note', movieId: meta.id, time: t, text });
    $('noteSheet').classList.add('hidden');
    toast('💌 Note left');
  };
};
$('noteText').addEventListener('keydown', (e) => e.stopPropagation());
function seenNotes() { try { return new Set(JSON.parse(store.get('mn_notesSeen') || '[]')); } catch { return new Set(); } }
function checkNotes() {
  if (!meta || video.paused) return;
  const t = video.currentTime;
  const seen = seenNotes();
  const due = fstate.notes.find((n) => n.movieId === meta.id && n.from !== myName() && !seen.has(n.id) && t >= n.time && t < n.time + 20);
  if (!due) return;
  seen.add(due.id);
  store.set('mn_notesSeen', JSON.stringify([...seen].slice(-500)));
  const el = $('noteToast');
  el.innerHTML = `<div class="note-env">💌</div><div><span class="muted small">A love note from</span> <b></b><p></p></div>`;
  el.querySelector('b').textContent = petName(due.from);
  el.querySelector('p').textContent = due.text;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 12000);
}
video.addEventListener('timeupdate', checkNotes);
$('noteToast').onclick = () => $('noteToast').classList.add('hidden');

// ---- Snapshot -------------------------------------------------------------------------------
$('snapBtn').onclick = async (e) => {
  e.stopPropagation();
  if (!meta || !video.videoWidth) return;
  const scale = Math.min(1, 1280 / video.videoWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(video.videoWidth * scale);
  c.height = Math.round(video.videoHeight * scale);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
  if (!blob) { toast("Couldn't capture this frame."); return; }
  try {
    const r = await fetch(`/api/f/snapshot?movieId=${encodeURIComponent(meta.id)}&t=${video.currentTime.toFixed(1)}&by=${encodeURIComponent(myName())}`, {
      method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob,
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
  } catch (err) { toast(`Couldn't save the snapshot: ${err.message}`); }
};
function flash() {
  const f = $('flash');
  f.classList.remove('hidden');
  f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  setTimeout(() => f.classList.add('hidden'), 700);
}

// ---- Skip intro -------------------------------------------------------------------------------
let skippedFor = null;
function updateSkipIntro() {
  const btn = $('skipIntro');
  const ep = meta && Series.parse(meta.title);
  const t = video.currentTime;
  const show = !!(ep && skippedFor !== meta.id && state && state.wantPlay && t > 10 && t < 8 * 60);
  btn.classList.toggle('hidden', !show);
}
video.addEventListener('timeupdate', updateSkipIntro);
$('skipIntro').onclick = () => {
  const ep = Series.parse(meta.title);
  const intro = (ep && fstate.series[ep.key] && fstate.series[ep.key].intro) || 85;
  skippedFor = meta.id;
  send({ t: 'seek', pos: Math.min(duration() - 5, expectedPos() + intro) });
  updateSkipIntro();
};

// ---- Next episode ----------------------------------------------------------------------------
let nextTimer = null;
function showNextUp(m) {
  const el = $('nextUp');
  clearInterval(nextTimer);
  if (m.cancel) { el.classList.add('hidden'); return; }
  const ep = Series.parse(m.title);
  const render = () => {
    const left = Math.max(0, Math.ceil((m.at - serverNow()) / 1000));
    el.innerHTML = `<span class="muted small">Next episode in ${left}s</span><b></b>
      <div class="row"><button class="ghost small" id="nextCancel">Cancel</button><button class="primary" id="nextNow">▶ Play now</button></div>`;
    el.querySelector('b').textContent = ep ? `E${ep.episode}${ep.name ? ` · ${ep.name}` : ''}` : m.title;
    $('nextCancel').onclick = () => send({ t: 'nextCancel' });
    $('nextNow').onclick = () => send({ t: 'nextNow' });
  };
  render();
  el.classList.remove('hidden');
  nextTimer = setInterval(render, 1000);
}

// ---- Review card (critic style) --------------------------------------------------------------
const REVIEW_TAGS = ['😭 Made me cry', '😂 So funny', '💘 Romantic', '😱 Scary', '🎭 Great acting', '🎨 Beautiful', '🎶 Great music', '🌀 Mind-blowing', '🐢 A bit slow', '🔁 Rewatch!'];
let rating = { entryId: null, movieId: null, stars: 0, tags: new Set() };
function openRateCard(entryId, title, movieId, manual) {
  const entry = entryId ? fstate.diary.find((e) => e.id === entryId) : [...fstate.diary].reverse().find((e) => e.movieId === movieId);
  const mine = entry && entry.ratings[myName()];
  if (mine && !manual) return; // already reviewed (the end-of-movie card only asks once)
  rating = { entryId: entry ? entry.id : null, movieId, stars: mine ? mine.stars : 0, tags: new Set(mine ? mine.tags || [] : []) };
  $('rateTitle').textContent = mine ? `Your review of ${title}` : `How was ${title}?`;
  $('rateArt').innerHTML = Art.couple('love');
  $('rateText').value = mine ? mine.text || '' : '';
  $('rateReview').value = mine ? mine.review || '' : '';
  $('rateMore').open = !!(mine && mine.review);
  $('rateSave').textContent = mine ? 'Save changes' : 'Save to our diary';
  renderStars();
  renderTags();
  $('rateCard').classList.remove('hidden');
}
function renderStars() {
  const s = rating.stars;
  $('rateStars').innerHTML = [1, 2, 3, 4, 5].map((n) => `<span class="star ${s >= n ? 'on' : s >= n - 0.5 ? 'half' : ''}" data-n="${n}">★</span>`).join('');
  $('rateStars').setAttribute('aria-valuenow', String(s));
  const v = starVerdict(s);
  $('rateVerdict').textContent = s ? `${starText(s)}  ${v}` : 'Tap a star (tap its left half for ½)';
  $('rateVerdict').classList.toggle('set', !!s);
}
$('rateStars').addEventListener('click', (e) => {
  const st = e.target.closest('.star');
  if (!st) return;
  const r = st.getBoundingClientRect();
  const n = Number(st.dataset.n);
  rating.stars = e.clientX - r.left < r.width / 2 ? n - 0.5 : n;
  renderStars();
});
$('rateStars').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') rating.stars = Math.min(5, (rating.stars || 0) + 0.5);
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') rating.stars = Math.max(0.5, (rating.stars || 1) - 0.5);
  else return;
  e.preventDefault(); e.stopPropagation(); renderStars();
});
function renderTags() {
  $('rateTags').innerHTML = REVIEW_TAGS.map((t) => `<button class="rtag ${rating.tags.has(t) ? 'on' : ''}" aria-pressed="${rating.tags.has(t)}"></button>`).join('');
  $('rateTags').querySelectorAll('.rtag').forEach((b, i) => {
    b.textContent = REVIEW_TAGS[i];
    b.onclick = () => { const t = REVIEW_TAGS[i]; if (rating.tags.has(t)) rating.tags.delete(t); else rating.tags.add(t); renderTags(); };
  });
}
$('rateSave').onclick = () => {
  if (!rating.stars) { toast('Tap the stars first ⭐'); return; }
  send({ t: 'rate', entryId: rating.entryId, movieId: rating.movieId, stars: rating.stars, text: $('rateText').value.trim(), review: $('rateReview').value.trim(), tags: [...rating.tags] });
  $('rateCard').classList.add('hidden');
  toast('Saved to your diary 📖');
};
$('rateSkip').onclick = () => $('rateCard').classList.add('hidden');
for (const id of ['rateText', 'rateReview']) $(id).addEventListener('keydown', (e) => e.stopPropagation());

// ---- Hooks from app.js ---------------------------------------------------------------------------
function afterOpenMovie() {
  $('nextUp').classList.add('hidden');
  $('chatBar').classList.add('hidden');
  updateSkipIntro();
  if (typeof funAfterOpen === 'function') funAfterOpen();
}
function afterCloseMovie() {
  $('nextUp').classList.add('hidden');
  $('curtains').classList.add('hidden');
  if (typeof funAfterClose === 'function') funAfterClose();
  loadFeatures();
}
function afterState() { updateSkipIntro(); if (typeof funAfterState === 'function') funAfterState(); }
function afterFeatures() { updateNotifyButton(); drawArt(); if (typeof funAfterFeatures === 'function') funAfterFeatures(); }

loadFeatures();
