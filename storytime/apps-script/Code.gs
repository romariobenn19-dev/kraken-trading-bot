/**
 * Story Time - the part that lives in your Google account.
 *
 * It keeps your recorded stories in a private folder in your Google Drive ("Story Time") and hands
 * them to her Story Time app. Nothing is shared publicly: the app needs the listening code to see
 * the stories, and the publishing PIN to add one.
 *
 * Setup (once):
 *   1. script.google.com -> New project -> paste this whole file -> Save.
 *   2. Choose the function "setup" at the top and click Run (allow access to your Drive when asked).
 *      The log shows your listening code and your PIN.
 *   3. Deploy -> New deployment -> type "Web app" -> Execute as: Me, Who has access: Anyone -> Deploy.
 *   4. Choose the function "link" and click Run: the log shows her personal Story Time link. Send it
 *      to her, and open it yourself too (then tap "Open the studio" and enter your PIN to record).
 */

var CHUNK = 6 * 1024 * 1024; // bytes per download piece (kept well under Google's limits)
var APP_URL = 'https://romariobenn19-dev.github.io/kraken-trading-bot/'; // where the Story Time app lives

function props_() { return PropertiesService.getScriptProperties(); }

/** Run once: makes the Drive folder and your codes. Safe to run again (shows the same codes). */
function setup() {
  var p = props_();
  if (!p.getProperty('FOLDER_ID')) {
    var folder = DriveApp.createFolder('Story Time');
    folder.setDescription('Your recorded stories for the Story Time app. Add audio files here (or publish from the app).');
    p.setProperty('FOLDER_ID', folder.getId());
  }
  musicFolder_(); // the "Music" folder inside it, for real songs
  if (!p.getProperty('LISTEN_CODE')) p.setProperty('LISTEN_CODE', randomCode_(12));
  if (!p.getProperty('PIN')) p.setProperty('PIN', String(Math.floor(100000 + Math.random() * 900000)));
  Logger.log('Story Time is ready.');
  Logger.log('Listening code (for her app): ' + p.getProperty('LISTEN_CODE'));
  Logger.log('Your publishing PIN (keep it to yourself): ' + p.getProperty('PIN'));
  Logger.log('Drive folder: ' + DriveApp.getFolderById(p.getProperty('FOLDER_ID')).getUrl());
}

/** After deploying: prints the link that connects the app to your stories (send it to her). */
function link() {
  var url = ScriptApp.getService().getUrl();
  if (!url) { Logger.log('Deploy the web app first (Deploy -> New deployment -> Web app).'); return; }
  Logger.log('Her Story Time link (send it to her, and open it yourself to record):');
  Logger.log(APP_URL + '?api=' + encodeURIComponent(url) + '&code=' + props_().getProperty('LISTEN_CODE'));
}

/** Optional: names shown in the app. Edit the two names in "names" below and run it. */
function names() { setNames('Daddy', 'Dolly'); Logger.log('Names saved.'); }

/** (Used by names.) */
function setNames(reader, listener) {
  props_().setProperty('READER', reader || '');
  props_().setProperty('LISTENER', listener || '');
}

function randomCode_(n) {
  var abc = 'abcdefghjkmnpqrstuvwxyz23456789', s = '';
  for (var i = 0; i < n; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return s;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function folder_() { return DriveApp.getFolderById(props_().getProperty('FOLDER_ID')); }
/** "Music" inside the Story Time folder: songs to use as background music. */
function musicFolder_() {
  var it = folder_().getFoldersByName('Music');
  if (it.hasNext()) return it.next();
  var m = folder_().createFolder('Music');
  m.setDescription('Background music for Story Time (e.g. free tracks from Pixabay Music).');
  return m;
}
/** Is this file in the Story Time folder (or its Music folder)? */
function ours_(f) {
  var fid = props_().getProperty('FOLDER_ID'), mid = musicFolder_().getId(), parents = f.getParents();
  while (parents.hasNext()) { var id = parents.next().getId(); if (id === fid || id === mid) return true; }
  return false;
}

function hearts_() {
  try { return JSON.parse(props_().getProperty('HEARTS') || '{}'); } catch (e) { return {}; }
}

/** Stories: every audio file in the folder. A picture or text file with the same name is its cover / words. */
function list_() {
  var files = folder_().getFiles(), audio = [], extras = {};
  while (files.hasNext()) {
    var f = files.next();
    if (f.isTrashed()) continue;
    var name = f.getName(), base = name.replace(/\.[^.]+$/, ''), type = f.getMimeType() || '';
    if (/\.cues\.json$/i.test(name)) { (extras[name.replace(/\.cues\.json$/i, '')] = extras[name.replace(/\.cues\.json$/i, '')] || {}).cues = f; continue; }
    if (/^audio\//.test(type) || /\.(m4a|mp3|ogg|opus|webm|wav|aac)$/i.test(name)) audio.push(f);
    else if (/^image\//.test(type)) (extras[base] = extras[base] || {}).cover = f.getId();
    else if (/^text\//.test(type) || type === MimeType.GOOGLE_DOCS) (extras[base] = extras[base] || {}).text = f;
  }
  var hearts = hearts_();
  var out = audio.map(function (f) {
    var base = f.getName().replace(/\.[^.]+$/, ''), ex = extras[base] || {};
    var words = '';
    if (ex.text) {
      try { words = ex.text.getMimeType() === MimeType.GOOGLE_DOCS ? DocumentApp.openById(ex.text.getId()).getBody().getText() : ex.text.getBlob().getDataAsString(); }
      catch (e) { words = ''; }
    }
    var cues = [];
    if (ex.cues) { try { cues = JSON.parse(ex.cues.getBlob().getDataAsString()) || []; } catch (e) { cues = []; } }
    var info = {};
    try { info = JSON.parse(f.getDescription() || '{}'); } catch (e) { info = { note: f.getDescription() || '' }; }
    return {
      id: f.getId(), title: info.title || base, note: info.note || '', size: f.getSize(),
      type: f.getMimeType(), added: f.getDateCreated().getTime(), cover: ex.cover || null,
      words: words.slice(0, 200000), duration: info.duration || null, heart: hearts[f.getId()] || null, cues: cues,
    };
  });
  out.sort(function (a, b) { return b.added - a.added; });
  return out;
}

function doGet(e) {
  var p = props_(), q = e.parameter || {};
  if (!p.getProperty('FOLDER_ID')) return json_({ error: 'Run setup first.' });
  if (q.code !== p.getProperty('LISTEN_CODE') && q.pin !== p.getProperty('PIN')) return json_({ error: 'Wrong code' });
  if (q.action === 'list') {
    var music = [], mf = musicFolder_().getFiles();
    while (mf.hasNext()) { var m = mf.next(); if (!m.isTrashed() && (/^audio\//.test(m.getMimeType() || '') || /\.(m4a|mp3|ogg|opus|webm|wav|aac)$/i.test(m.getName()))) music.push({ id: m.getId(), title: m.getName().replace(/\.[^.]+$/, '') }); }
    return json_({ reader: p.getProperty('READER') || '', listener: p.getProperty('LISTENER') || '', stories: list_(), music: music });
  }
  if (q.action === 'piece' || q.action === 'cover') {
    var f = DriveApp.getFileById(q.id);
    if (!ours_(f)) return json_({ error: 'Not a story' }); // only files in the Story Time folder
    var bytes = f.getBlob().getBytes();
    var start = Number(q.start) || 0, end = Math.min(bytes.length, start + CHUNK);
    return json_({ total: bytes.length, start: start, type: f.getMimeType(), data: Utilities.base64Encode(bytes.slice(start, end)) });
  }
  return json_({ ok: true, app: 'Story Time' });
}

/**
 * POST (sent as text/plain JSON):
 *   { action: 'heart', code, id }                      she sends a heart
 *   { action: 'upload', pin, uploadId, index, count, data(base64), title, note, type, ext, duration }
 *   { action: 'remove', pin, id }                      you remove a story
 */
function doPost(e) {
  var p = props_(), b = {};
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'Bad request' }); }
  if (b.action === 'heart') {
    if (b.code !== p.getProperty('LISTEN_CODE')) return json_({ error: 'Wrong code' });
    var h = hearts_(); h[String(b.id)] = Date.now(); p.setProperty('HEARTS', JSON.stringify(h));
    return json_({ ok: true });
  }
  if (b.pin !== p.getProperty('PIN')) return json_({ error: 'Wrong PIN' });
  if (b.action === 'cues') {
    // The music, voice effects and sounds placed on a story (saved next to it as "<name>.cues.json").
    var sf = DriveApp.getFileById(b.id);
    if (!ours_(sf)) return json_({ error: 'Not a story' });
    var cname = sf.getName().replace(/\.[^.]+$/, '') + '.cues.json', content = JSON.stringify(b.cues || []);
    var existing = folder_().getFilesByName(cname);
    if (existing.hasNext()) existing.next().setContent(content); else folder_().createFile(cname, content, 'application/json');
    return json_({ ok: true });
  }
  if (b.action === 'remove') {
    var f = DriveApp.getFileById(b.id); f.setTrashed(true);
    return json_({ ok: true });
  }
  if (b.action === 'upload') {
    // Big recordings come in pieces; keep them in the script's cache folder until the last one.
    var tmpName = 'upload-' + String(b.uploadId).replace(/[^a-z0-9-]/gi, '') + '-' + b.index;
    var folder = folder_();
    var parts = folder.getFoldersByName('.uploading');
    var tmp = parts.hasNext() ? parts.next() : folder.createFolder('.uploading');
    tmp.createFile(Utilities.newBlob(Utilities.base64Decode(b.data), 'application/octet-stream', tmpName));
    if (Number(b.index) < Number(b.count) - 1) return json_({ ok: true, got: b.index });
    var all = [];
    for (var i = 0; i < Number(b.count); i++) {
      var it = tmp.getFilesByName('upload-' + String(b.uploadId).replace(/[^a-z0-9-]/gi, '') + '-' + i);
      if (!it.hasNext()) return json_({ error: 'A piece went missing - please publish again.' });
      var pf = it.next();
      all = all.concat(pf.getBlob().getBytes());
      pf.setTrashed(true);
    }
    var safe = String(b.title || 'Story').replace(/[\\/:*?"<>|]/g, '').slice(0, 120) || 'Story';
    var file = folder.createFile(Utilities.newBlob(all, b.type || 'audio/webm', safe + '.' + String(b.ext || 'webm').replace(/[^a-z0-9]/gi, '')));
    file.setDescription(JSON.stringify({ title: b.title || safe, note: b.note || '', duration: b.duration || null }));
    if (b.words) folder.createFile(safe + '.txt', String(b.words), MimeType.PLAIN_TEXT);
    return json_({ ok: true, id: file.getId() });
  }
  return json_({ error: 'Unknown action' });
}
