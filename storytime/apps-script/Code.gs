/**
 * Story Time - the storage box in your Google account. FINAL VERSION: you never need to change it.
 *
 * It only keeps files in a private "Story Time" folder in your Google Drive (your recordings, a "Music"
 * folder for songs, and a "data" folder with small settings files) and hands them to the Story Time app.
 * Everything else (stories, notes, music & effects, hearts, names) is worked out by the app itself, so
 * new features and fixes come with the app - not here.
 *
 * Nothing is public: reading needs the listening code; changing anything needs your PIN (her app may
 * only leave hearts).
 *
 * Setup (once):
 *   1. script.google.com -> New project -> paste this whole file -> Save.
 *   2. Choose "setup" at the top and click Run (allow access to your Drive when asked).
 *   3. Deploy -> New deployment -> type "Web app" -> Execute as: Me, Who has access: Anyone -> Deploy.
 *      (Already deployed before? Deploy -> Manage deployments -> pencil -> Version: New version -> Deploy.)
 *   4. Choose "link" and click Run: the log shows her Story Time link.
 */

var VERSION = 2;
var CHUNK = 6 * 1024 * 1024;        // bytes per download piece
var INLINE = 200 * 1024;            // small text/JSON files are sent inside the file list
var APP_URL = 'https://romariobenn19-dev.github.io/kraken-trading-bot/';

function props_() { return PropertiesService.getScriptProperties(); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function root_() { return DriveApp.getFolderById(props_().getProperty('FOLDER_ID')); }
function sub_(name) {
  var it = root_().getFoldersByName(name);
  return it.hasNext() ? it.next() : root_().createFolder(name);
}
/** '' = the Story Time folder itself; 'Music'; 'data'. */
function folderOf_(name) { return name === 'Music' || name === 'data' ? sub_(name) : root_(); }

function setup() {
  var p = props_();
  if (!p.getProperty('FOLDER_ID')) {
    var folder = DriveApp.createFolder('Story Time');
    folder.setDescription('Your recorded stories for the Story Time app.');
    p.setProperty('FOLDER_ID', folder.getId());
  }
  sub_('Music'); sub_('data');
  if (!p.getProperty('LISTEN_CODE')) p.setProperty('LISTEN_CODE', randomCode_(12));
  if (!p.getProperty('PIN')) p.setProperty('PIN', String(Math.floor(100000 + Math.random() * 900000)));
  Logger.log('Story Time storage is ready (version ' + VERSION + ').');
  Logger.log('Listening code (for her app): ' + p.getProperty('LISTEN_CODE'));
  Logger.log('Your publishing PIN (keep it to yourself): ' + p.getProperty('PIN'));
  Logger.log('Drive folder: ' + root_().getUrl());
}

function link() {
  var url = ScriptApp.getService().getUrl();
  if (!url) { Logger.log('Deploy the web app first (Deploy -> New deployment -> Web app).'); return; }
  if (/\/dev$/.test(url)) {
    Logger.log('Google gave the private test address (/dev). Use the real one instead: Deploy -> Manage deployments -> copy the Web app URL (ends in /exec), and build the link as:');
    Logger.log(APP_URL + '?api=<that URL>&code=' + props_().getProperty('LISTEN_CODE'));
    return;
  }
  Logger.log('Her Story Time link (send it to her, and open it yourself to record):');
  Logger.log(APP_URL + '?api=' + encodeURIComponent(url) + '&code=' + props_().getProperty('LISTEN_CODE'));
}

function randomCode_(n) {
  var abc = 'abcdefghjkmnpqrstuvwxyz23456789', s = '';
  for (var i = 0; i < n; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return s;
}

/** Which of our folders a file is in ('' / 'Music' / 'data'), or null if it isn't ours. */
function where_(f) {
  var ids = {}; ids[root_().getId()] = ''; ids[sub_('Music').getId()] = 'Music'; ids[sub_('data').getId()] = 'data';
  var parents = f.getParents();
  while (parents.hasNext()) { var id = parents.next().getId(); if (ids.hasOwnProperty(id)) return ids[id]; }
  return null;
}

function listFiles_() {
  var out = [];
  [['', root_()], ['Music', sub_('Music')], ['data', sub_('data')]].forEach(function (pair) {
    var it = pair[1].getFiles();
    while (it.hasNext()) {
      var f = it.next();
      if (f.isTrashed()) continue;
      var mime = f.getMimeType() || '', item = {
        id: f.getId(), name: f.getName(), folder: pair[0], mime: mime, size: f.getSize(),
        created: f.getDateCreated().getTime(), modified: f.getLastUpdated().getTime(), desc: f.getDescription() || '',
      };
      if (f.getSize() <= INLINE && (/^text\//.test(mime) || /json/.test(mime) || /\.(json|txt)$/i.test(f.getName()))) {
        try { item.text = f.getBlob().getDataAsString(); } catch (e) { /* skip */ }
      } else if (mime === MimeType.GOOGLE_DOCS) {
        try { item.text = DocumentApp.openById(f.getId()).getBody().getText(); } catch (e) { /* skip */ }
      }
      out.push(item);
    }
  });
  return out;
}

function doGet(e) {
  var p = props_(), q = (e && e.parameter) || {};
  if (!p.getProperty('FOLDER_ID')) return json_({ error: 'Run setup first.' });
  var asHim = q.pin && q.pin === p.getProperty('PIN');
  if (!asHim && q.code !== p.getProperty('LISTEN_CODE')) return json_({ error: 'Wrong code' });
  try {
    if (q.action === 'files') return json_({ version: VERSION, him: !!asHim, files: listFiles_() });
    if (q.action === 'piece') {
      var f = DriveApp.getFileById(q.id);
      if (where_(f) === null) return json_({ error: 'Not ours' });
      var bytes = f.getBlob().getBytes(), start = Number(q.start) || 0, end = Math.min(bytes.length, start + CHUNK);
      return json_({ total: bytes.length, start: start, type: f.getMimeType(), data: Utilities.base64Encode(bytes.slice(start, end)) });
    }
    return json_({ ok: true, app: 'Story Time', version: VERSION });
  } catch (err) { return json_({ error: String(err && err.message || err) }); }
}

/**
 * POST (text/plain JSON):
 *   { pin, action: 'write',  folder, name, text }                         create or replace a small text file
 *   { pin, action: 'upload', folder, name, mime, uploadId, index, count, data (base64) }   a file, in pieces
 *   { pin, action: 'delete', id }                                         to the Drive bin
 *   { code, action: 'write', folder: 'data', name: 'heart-<id>.json', text }   her app: hearts only
 */
function doPost(e) {
  var p = props_(), b = {};
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'Bad request' }); }
  var asHim = b.pin && b.pin === p.getProperty('PIN');
  var heart = b.code === p.getProperty('LISTEN_CODE') && b.action === 'write' && b.folder === 'data' && /^heart-[A-Za-z0-9_-]+\.json$/.test(String(b.name));
  if (!asHim && !heart) return json_({ error: b.pin ? 'Wrong PIN' : 'Wrong code' });
  try {
    var name = String(b.name || '').replace(/[\\/:*?"<>|]/g, '').slice(0, 150);
    if (b.action === 'write') {
      var folder = folderOf_(b.folder), it = folder.getFilesByName(name);
      if (it.hasNext()) { var ex = it.next(); ex.setContent(String(b.text)); return json_({ ok: true, id: ex.getId() }); }
      return json_({ ok: true, id: folder.createFile(name, String(b.text), /\.json$/i.test(name) ? 'application/json' : MimeType.PLAIN_TEXT).getId() });
    }
    if (b.action === 'upload') {
      var key = String(b.uploadId).replace(/[^a-z0-9-]/gi, ''), tmp = sub_('data');
      tmp.createFile(Utilities.newBlob(Utilities.base64Decode(b.data), 'application/octet-stream', '.part-' + key + '-' + b.index));
      if (Number(b.index) < Number(b.count) - 1) return json_({ ok: true, got: b.index });
      var all = [];
      for (var i = 0; i < Number(b.count); i++) {
        var pit = tmp.getFilesByName('.part-' + key + '-' + i);
        if (!pit.hasNext()) return json_({ error: 'A piece went missing - please try again.' });
        var pf = pit.next(); all = all.concat(pf.getBlob().getBytes()); pf.setTrashed(true);
      }
      var file = folderOf_(b.folder).createFile(Utilities.newBlob(all, b.mime || 'application/octet-stream', name || 'Story'));
      return json_({ ok: true, id: file.getId() });
    }
    if (b.action === 'delete') {
      var df = DriveApp.getFileById(b.id);
      if (where_(df) === null) return json_({ error: 'Not ours' });
      df.setTrashed(true);
      return json_({ ok: true });
    }
    return json_({ error: 'Unknown action' });
  } catch (err) { return json_({ error: String(err && err.message || err) }); }
}
