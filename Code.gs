var SHEET_ID = "1L-0TA37rHHJSLrFMSxVVIKNAqDwjs_Rn0FywIJL0jUg";
/**
 * HAZ Event Sign-up — backend (Google Apps Script)
 * Paste this whole file into Extensions > Apps Script of the
 * "HAZ Sign-up Site (data)" spreadsheet, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 */

var ROSTER = 'Roster';
var SETTINGS = 'Settings';
var REVIEWS = 'Reviews';
var BEAR = 'Bear';
var BEAR_COLS = ['Governor ID', 'Governor', 'Session', 'TG', 'Pinned slot', 'Placed slot', 'Updated', 'Damage 1', 'Damage 2', 'Damage 3'];
var BEAR_SLOTS = 83;
var KVK = 'KvK';
var KVK_COLS = ['Governor ID', 'Governor', 'Infantry', 'Cavalry', 'Archers', 'Arena heroes', 'MightPulse updated', 'Joiner heroes', 'Joiners updated', 'Lead role', 'Availability'];
var KVK_HEROES = 'Ava, Charles, Wee & Woo, Yang, Triton, Sophia, Vivian, Long Fei, Thrud, Rosa, Alcar, Margot, Jaeger, Eric, Petra, Hilde, Zoe, Marlin, Jabel, Amadeus, Helga, Saul, Amane, Yeonwoo, Fahd, Chenko, Gordon, Diana, Howard, Quinn';
var KVK_ATTACK = 'Chenko/Rosa, Chenko/Rosa, Amane/Margot, Amane/Margot';
var KVK_DEFENCE = 'Saul, Saul, Hilde, Hilde';
var REVIEW_COLS = ['Date', 'Event', 'Sector', 'Place', 'Temple', 'Enemy crossings taken', 'Our crossings lost', 'Note', 'Saved'];
var BACKUP = '_Backup';
var BACKUP_COLS = ['ID', 'Timestamp', 'Kind', 'Label', 'Data'];
var BACKUP_MAX = 5;
var ATTENDANCE = 'Attendance';
var ATTENDANCE_COLS = ['Date', 'Event', 'Present', 'Absent', 'Saved'];
var SITE_URL = 'https://nooxic.github.io/Haz/';
var EVENTS = ['sl14', 'sl19', 'ta14', 'ta19'];
var COLS = {
  name: 'Governor', rank: 'Rank', power: 'Power', tc: 'TC', mt: 'Mystic Trial', gid: 'Governor ID',
  pin: 'PIN',
  sl14: 'SL 14:00', sl19: 'SL 19:00', ta14: 'TA 14:00', ta19: 'TA 19:00',
  viking: 'Viking', vtroops: 'Viking troops',
  g_sl14: 'Group SL 14:00', g_sl19: 'Group SL 19:00', g_ta14: 'Group TA 14:00', g_ta19: 'Group TA 19:00',
  updated: 'Updated'
};
var TA_PINS = ['CMD', 'L1M', 'L2M', 'L3M', 'L4M', 'L5M', 'L6M', 'L1S', 'L2S', 'L3S', 'L4S', 'L5S', 'L6S', 'SF', 'RT1', 'RT2', 'SUB'];
var SL_PINS = ['COREM', 'CORE', 'NORTHM', 'NORTH', 'SOUTHM', 'SOUTH', 'RAIDM', 'RAID', 'RUNNER', 'SUB'];
var SL_MAIN_LIMIT = { COREM: 2, NORTHM: 2, SOUTHM: 2, RAIDM: 1 };
var OWNER_GID = '80232869';  // NoOX: logs in to R4/R5 with name + own PIN
var MAX_PIN_FAILS = 5;      // per player, then locked
var MAX_ADMIN_FAILS = 10;   // whole site, then locked
var LOCK_SECONDS = 15 * 60;

/* ---------- entry points ---------- */

function doGet(e) {
  try {
    return json_(publicData_());
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var extOp = req.action === 'admin' && (req.op === 'mpFetch' || req.op === 'kvkSync' || req.op === 'postDiscord');
    var res;
    if (extOp) {
      var auth = adminAuth_(req);
      if (!auth.ok) res = auth;
      else if (req.op === 'mpFetch') res = { ok: true, list: mpRoster_(true) };
      else if (req.op === 'kvkSync') {
        var res9 = kvkSync_(Math.max(0, parseInt(req.batch, 10) || 0), true);
        res = { ok: true, batches: res9.batches, updated: res9.updated, pending: res9.pending };
      } else {
        sendDiscord_(req.channel === 'r4' ? 'r4' : 'main', req.text, req.pngBase64, req.filename);
        res = { ok: true };
      }
    } else {
      res = withScriptLock_(function () {
        if (req.action === 'bear') return bearSave_(req);
        if (req.action === 'joiners') return kvkJoinersSave_(req);
        if (req.action === 'admin') return admin_(req);
        return { ok: false, error: 'Unknown action' };
      });
    }
    if (res.ok && !res.data) res.data = publicData_();
    return json_(res);
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

/* ---------- sheet helpers ---------- */

function sheet_(name) {
  var sh = (SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID)).getSheetByName(name);
  if (!sh) throw new Error('Missing sheet: ' + name);
  return sh;
}

function table_() {
  var sh = sheet_(ROSTER);
  var values = sh.getDataRange().getValues();
  var header = values[0].map(String);
  var idx = {};
  Object.keys(COLS).forEach(function (k) {
    var i = header.indexOf(COLS[k]);
    if (i < 0) throw new Error('Missing column: ' + COLS[k]);
    idx[k] = i;
  });
  return { sh: sh, values: values, idx: idx };
}

function findRow_(t, name) {
  var key = norm_(name);
  if (!key) return -1;
  for (var r = 1; r < t.values.length; r++) {
    if (norm_(t.values[r][t.idx.name]) === key) return r;
  }
  return -1;
}

function setCell_(t, r, key, value) {
  t.values[r][t.idx[key]] = value;
  t.sh.getRange(r + 1, t.idx[key] + 1).setValue(value);
}

function norm_(s) { return String(s == null ? '' : s).trim().toLowerCase(); }

function settings_() {
  var rows = sheet_(SETTINGS).getDataRange().getValues();
  var map = {};
  rows.forEach(function (r) { map[String(r[0]).trim()] = r[1]; });
  var rawPw = map['Admin password'];
  return {
    password: (rawPw === null || rawPw === undefined) ? '' : String(rawPw),
    sector: { ta14: sector_(map['Sector TA 14:00']), ta19: sector_(map['Sector TA 19:00']) },
    slSpawn: { sl14: spawn_(map['Spawn SL 14:00']), sl19: spawn_(map['Spawn SL 19:00']) },
    bearDate: date_(map['Bear date']),       // any Bear Hunt day (repeats every 2 days)
    taDate: date_(map['Clash date']),        // any Tri-Alliance Clash day (repeats every 14 days)
    slDate: date_(map['Swordland date']),    // any Swordland Showdown day (repeats every 14 days)
    kvk: {
      heroes: listSetting_(map['KvK joiner heroes'], KVK_HEROES),
      attack: String(map['KvK attack joiners'] || KVK_ATTACK),
      defence: String(map['KvK defence joiners'] || KVK_DEFENCE)
    }
  };
}

function listSetting_(v, d) {
  return String(v || d).split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; }).slice(0, 40);
}

// Tri-Alliance Clash start sector on the map: A, B or C (default B)
function sector_(v) {
  v = String(v || '').trim().toUpperCase();
  return ['A', 'B', 'C'].indexOf(v) >= 0 ? v : 'B';
}

// Swordland Showdown start spawn: Blue (left) or Red (right), default Blue
function spawn_(v) {
  v = String(v || '').trim().toLowerCase();
  return v === 'red' ? 'Red' : 'Blue';
}

function setSetting_(label, value) {
  var sh = sheet_(SETTINGS);
  var rows = sh.getDataRange().getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === label) { sh.getRange(i + 1, 2).setValue(value); return; }
  }
  sh.appendRow([label, value]);
}

function clampInt_(v, d) {
  var n = parseInt(v, 10);
  if (isNaN(n) || n < 1) return d;
  return Math.min(n, 10);
}

/* ---------- public data ---------- */

function publicData_() {
  var t = table_();
  var s = settings_();
  var members = [];
  for (var r = 1; r < t.values.length; r++) {
    var row = t.values[r];
    var name = String(row[t.idx.name]).trim();
    if (!name) continue;
    var m = {
      name: name,
      rank: String(row[t.idx.rank]),
      power: Number(String(row[t.idx.power]).replace(/[^0-9.]/g, '')) || 0,
      tc: Number(row[t.idx.tc]) || 0,
      mt: Number(String(row[t.idx.mt]).replace(/[^0-9.]/g, '')) || 0,
      gid: String(row[t.idx.gid] || '').trim(),
      s: {}, g: {},
      updated: row[t.idx.updated] ? String(row[t.idx.updated]) : ''
    };
    EVENTS.forEach(function (ev) {
      m.s[ev] = String(row[t.idx[ev]]);
      m.g[ev] = String(row[t.idx['g_' + ev]]);
    });
    m.s.viking = String(row[t.idx.viking]);
    m.s.vtroops = String(row[t.idx.vtroops]);
    members.push(m);
  }
  return { ok: true, members: members, reviews: reviews_(), bear: bearRows_(), kvk: kvkRows_(),
    attendance: attendanceStats_(), backups: backupList_(),
    settings: { sector: s.sector, slSpawn: s.slSpawn, open: !s.password, kvk: s.kvk,
      bearDate: s.bearDate, taDate: s.taDate, slDate: s.slDate, discord: discordStatus_() } };
}

/* ---------- MightPulse (key lives in Script Properties: MIGHTPULSE_KEY) ---------- */

function mpGet_(path) {
  var key = PropertiesService.getScriptProperties().getProperty('MIGHTPULSE_KEY');
  if (!key) throw new Error('No MightPulse key. Apps Script > Project Settings > Script Properties > MIGHTPULSE_KEY');
  var res = UrlFetchApp.fetch('https://api.mightpulse.com/v1' + path, { headers: { 'X-Api-Key': key }, muteHttpExceptions: true });
  var code = res.getResponseCode();
  if (code === 429) throw new Error('MightPulse limit reached, try again in a minute');
  if (code === 401 || code === 403) throw new Error('MightPulse key is not accepted');
  if (code === 404) throw new Error('MightPulse: alliance not found (check kingdom and tag)');
  if (code !== 200) throw new Error('MightPulse error ' + code);
  return JSON.parse(res.getContentText());
}

function firstArray_(o, names) {
  if (!o) return [];
  if (Array.isArray(o)) return o;
  for (var i = 0; i < names.length; i++) if (Array.isArray(o[names[i]])) return o[names[i]];
  if (o.data) return firstArray_(o.data, names);
  for (var k in o) if (Array.isArray(o[k])) return o[k];
  return [];
}

function mpRank_(m) {
  var l = String(m.alliance_rank_label || '').toUpperCase().trim();
  if (/^R[1-5]$/.test(l)) return l;
  var n = Number(m.alliance_rank);
  return n >= 1 && n <= 5 ? 'R' + n : '';
}

function mpMtFromPlayer_(m) {
  if (!m) return 0;
  var r = m.ranks || (m.player && m.player.ranks) || (m.base && m.base.ranks) || m;
  if (Array.isArray(r)) {
    for (var j = 0; j < r.length; j++) {
      var item = r[j] || {};
      var ik = String(item.key || item.name || item.board || '').toLowerCase();
      if (ik.indexOf('mystic') >= 0 && Number(item.value || item.score) > 0) return Number(item.value || item.score);
    }
    return 0;
  }
  var direct = r.mystic_trial;
  if (direct && typeof direct === 'object') direct = direct.value || direct.score || 0;
  if (Number(direct) > 0) return Number(direct);
  if (r.leaderboards && Array.isArray(r.leaderboards)) {
    for (var i = 0; i < r.leaderboards.length; i++) {
      var lb = r.leaderboards[i] || {};
      var k = String(lb.key || lb.name || lb.board || '').toLowerCase();
      if (k.indexOf('mystic') >= 0 && Number(lb.value || lb.score) > 0) return Number(lb.value || lb.score);
    }
  }
  return 0;
}

function mpExtractMember_(m, mtMap) {
  if (!m || typeof m !== 'object') return null;
  var p = (m.player && typeof m.player === 'object') ? m.player : ((m.base && typeof m.base === 'object') ? m.base : m);
  var gid = String(m.governor_id || p.governor_id || m.fid || p.fid || m.uid || p.uid || '').trim();
  var al = p.alliance || m.alliance;
  var rankLbl = mpRank_(p) || mpRank_(m) || (al ? mpRank_({ alliance_rank: al.rank, alliance_rank_label: al.rank_label }) : '');
  var mtVal = mpMtFromPlayer_(m) || (mtMap && gid ? mtMap[gid] : 0) || 0;
  var nm = String(p.nick_name || p.name || m.nick_name || m.name || '').trim();
  if (!nm) return null;
  return {
    gid: gid,
    name: nm,
    power: Number(p.power != null ? p.power : m.power) || 0,
    tc: Number(p.town_center_level != null ? p.town_center_level : m.town_center_level) || 0,
    rank: rankLbl,
    mt: mtVal
  };
}

// whole alliance + Mystic Trial (uses members_full for ALL members on manual sync, falls back to top-100 board)
function mpRoster_(useFull) {
  var s = settingsMap_();
  var kid = String(s['MightPulse kingdom'] || '745').trim(), tag = String(s['MightPulse tag'] || 'HAZ').trim();
  var members = [], usedFull = false;
  if (useFull) {
    try {
      var af = mpGet_('/alliances/' + encodeURIComponent(kid) + '/' + encodeURIComponent(tag) + '?include=info,members_full&wait=25');
      var mf = firstArray_(af, ['members', 'members_full', 'roster']);
      var parsedFull = mf.map(function (m) { return mpExtractMember_(m, null); }).filter(Boolean);
      if (parsedFull.length) {
        members = parsedFull;
        usedFull = true;
      }
    } catch (x0) {
      var msg0 = String((x0 && x0.message) || x0 || '');
      if (/limit reached|key|not found/i.test(msg0)) throw x0;
    }
  }
  if (!members.length) {
    var a = mpGet_('/alliances/' + encodeURIComponent(kid) + '/' + encodeURIComponent(tag) + '?include=info,roster');
    var rawList = firstArray_(a, ['members', 'roster']);
    var mt = {};
    if (rawList.length) {
      try {
        var rb = mpGet_('/kingdoms/' + encodeURIComponent(kid) + '/ranks?board=mystic_trial&limit=100');
        var rows = (rb.board && rb.board.rows) || (rb.boards && rb.boards[0] && rb.boards[0].rows) || firstArray_(rb, ['rows', 'ranks', 'entries']);
        rows.forEach(function (e) { var id = String(e.governor_id || e.fid || e.uid || ''); if (id) mt[id] = Number(e.score) || 0; });
      } catch (x) {}
    }
    members = rawList.map(function (m) { return mpExtractMember_(m, mt); }).filter(Boolean);
  }
  if (!members.length) throw new Error('MightPulse returned no members for ' + tag + ' in ' + kid);
  return members;
}

function settingsMap_() {
  var map = {};
  sheet_(SETTINGS).getDataRange().getValues().forEach(function (r) { map[String(r[0]).trim()] = r[1]; });
  return map;
}

function withScriptLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); }
  finally { try { lock.releaseLock(); } catch (x) {} }
}

// optional: Triggers > Add trigger > mpDailyUpdate > Time-driven > Day timer.
// Updates power / TC / rank / MT / name of players already in the sheet. Never adds or removes anyone.
function mpDailyUpdate() {
  var list = mpRoster_(false);
  withScriptLock_(function () { syncList_(table_(), list, false); });
  // KvK: troops + arena heroes + ranks (full MT for all members), 50 players per call
  var b = 0, n = 0;
  do {
    if (b) Utilities.sleep(62000);
    var res = null;
    try {
      res = kvkSync_(b, true);
    } catch (e) {
      if (/limit reached/i.test(String(e && e.message || ''))) {
        Utilities.sleep(62000);
        res = kvkSync_(b, true);
      } else {
        throw e;
      }
    }
    n = res.batches;
    b++;
  } while (b < n && b < 4);
}

// Bulk update: changes are made in memory, then written with a few setValues calls (one per changed column)
function syncList_(t, list, addNew) {
  var added = 0, updated = 0, newRows = [], dirty = {}, renamed = [];
  var width = t.values[0].length;
  var set = function (r, key, v) { t.values[r][t.idx[key]] = v; dirty[key] = true; };
  var byGid = {};
  for (var r0 = 1; r0 < t.values.length; r0++) { var g0 = String(t.values[r0][t.idx.gid]).trim(); if (g0) byGid[g0] = r0; }
  list.forEach(function (p) {
    var nm = String(p.name || '').trim();
    if (!nm || nm.length > 40) return;
    var gid = String(p.gid || '').trim();
    var rr = (gid && byGid[gid]) ? byGid[gid] : -1;
    if (rr < 0) {
      var cand = findRow_(t, nm);
      if (cand >= 1) {
        var existingGid = String(t.values[cand][t.idx.gid] || '').trim();
        // Never hijack a row that already belongs to a different GID
        if (!gid || !existingGid || existingGid === gid) rr = cand;
      }
    }
    if (rr < 0) {
      if (!addNew) return;
      for (var k = 0; k < newRows.length; k++) if (norm_(newRows[k][t.idx.name]) === norm_(nm)) return;
      var row = []; for (var c = 0; c < width; c++) row.push('');
      row[t.idx.name] = nm; row[t.idx.rank] = String(p.rank || 'R1'); row[t.idx.gid] = gid;
      row[t.idx.power] = num_(p.power); row[t.idx.mt] = num_(p.mt); row[t.idx.tc] = num_(p.tc);
      newRows.push(row); added++;
      return;
    }
    var ch = false;
    var oldNm = String(t.values[rr][t.idx.name]);
    var rowGid = gid || String(t.values[rr][t.idx.gid] || '').trim();
    if (gid && String(t.values[rr][t.idx.gid] || '').trim() !== gid) { set(rr, 'gid', gid); byGid[gid] = rr; ch = true; }
    if (norm_(oldNm) !== norm_(nm) && findRow_(t, nm) < 0) { set(rr, 'name', nm); renamed.push({ gid: rowGid, oldName: oldNm, newName: nm }); ch = true; }
    if (p.rank && String(t.values[rr][t.idx.rank]) !== String(p.rank)) { set(rr, 'rank', String(p.rank)); ch = true; }
    ['power', 'mt', 'tc'].forEach(function (k2) {
      if (p[k2] === undefined || p[k2] === '' || num_(p[k2]) === 0) return;
      if (num_(t.values[rr][t.idx[k2]]) !== num_(p[k2])) { set(rr, k2, num_(p[k2])); ch = true; }
    });
    if (ch) updated++;
  });
  var n = t.values.length - 1;
  if (n > 0) Object.keys(dirty).forEach(function (key) {
    var col = t.idx[key], out = [];
    for (var r1 = 1; r1 <= n; r1++) out.push([t.values[r1][col]]);
    t.sh.getRange(2, col + 1, n, 1).setValues(out);
  });
  if (newRows.length) {
    t.sh.getRange(t.values.length + 1, 1, newRows.length, width).setValues(newRows);
    newRows.forEach(function (row) { t.values.push(row); });
  }
  renamed.forEach(function (rn) { renameInAuxSheets_(rn.gid, rn.oldName, rn.newName); });
  return { added: added, updated: updated };
}

/* ---------- KvK: troops + arena heroes from MightPulse, joiner heroes from players ---------- */

function kvkSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(KVK);
  if (!sh) { sh = ss.insertSheet(KVK); sh.appendRow(KVK_COLS); }
  return { sh: sh, values: sh.getDataRange().getValues() };
}

function kvkRows_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(KVK);
  if (!sh) return [];
  var v = sh.getDataRange().getValues(), out = [];
  for (var r = 1; r < v.length; r++) {
    if (!v[r][0] && !v[r][1]) continue;
    var heroes = [], joiners = {};
    try { heroes = JSON.parse(String(v[r][5] || '[]')); } catch (x) {}
    try { joiners = JSON.parse(String(v[r][7] || '{}')); } catch (x2) {}
    var mpVal = v[r][6] instanceof Date ? Utilities.formatDate(v[r][6], 'Etc/UTC', 'yyyy-MM-dd HH:mm') : String(v[r][6] || '').slice(0, 16);
    var juVal = date_(v[r][8]) || String(v[r][8] || '').slice(0, 10);
    out.push({ gid: String(v[r][0]).trim(), name: String(v[r][1]), inf: String(v[r][2] || ''), cav: String(v[r][3] || ''), arc: String(v[r][4] || ''),
      heroes: heroes, mp: mpVal, joiners: joiners, jUpdated: juVal,
      role: String(v[r][9] || ''), avail: String(v[r][10] || '') });
  }
  return out;
}

function kvkRowFor_(kt, gid, name) {
  for (var r = 1; r < kt.values.length; r++) if (gid && String(kt.values[r][0]).trim() === gid) return r;
  for (var r2 = 1; r2 < kt.values.length; r2++) if (!String(kt.values[r2][0]).trim() && norm_(kt.values[r2][1]) === norm_(name)) return r2;
  var row = [gid, name, '', '', '', '', '', '', '', '', ''];
  kt.sh.appendRow(row); kt.values.push(row);
  return kt.values.length - 1;
}

function kvkSet_(kt, r, col, v) { kt.values[r][col] = v; kt.sh.getRange(r + 1, col + 1).setValue(v); }

// "T11 TG4" / "T10" / ""
function troopTxt_(o) {
  if (!o || !Number(o.tier)) return '';
  var t = Number(o.tier), tg = Number(o.truegold_level) || 0;
  return 'T' + t + (o.truegold || t >= 11 ? ' TG' + tg : '');
}

function heroList_(h) {
  var list = firstArray_(h, ['heroes', 'team', 'defense', 'defence', 'list']);
  return list.slice(0, 6).map(function (x) {
    var gear = firstArray_(x.gear, ['items', 'pieces']), enh = 0, red = 0;
    gear.forEach(function (g) { enh += Number(g.enhancement_level) || 0; if (g.red) red++; });
    return { n: String(x.name || x.id || '?').slice(0, 24), st: Number(x.stars || x.star) || 0, lv: Number(x.level) || 0, pw: Number(x.power) || 0,
      w: Number(x.exclusive_gear_level) || (x.exclusive_gear && Number(x.exclusive_gear.level)) || 0,
      g: gear.length ? Math.round(enh / gear.length) : 0, red: red };
  });
}

// one batch of up to 50 roster players (batch 0, 1, ...). Returns how many batches there are.
function kvkSync_(batch, useLock) {
  var t = table_(), ids = [];
  for (var r = 1; r < t.values.length; r++) {
    var gid = String(t.values[r][t.idx.gid] || '').trim();
    if (/^\d+$/.test(gid)) ids.push(gid);
  }
  var batches = Math.ceil(ids.length / 50) || 1;
  var part = ids.slice(batch * 50, batch * 50 + 50);
  if (!part.length) return { ok: true, batches: batches, updated: 0, pending: 0 };
  var res = mpGet_('/players?ids=' + part.join(',') + '&include=base,troops,heroes,ranks&wait=20');
  var players = Array.isArray(res && res.players) ? res.players
    : (res && res.data && Array.isArray(res.data.players) ? res.data.players : []);
  var apply = function () {
    var tNow = table_(), names = {}, rowByGid = {};
    for (var r2 = 1; r2 < tNow.values.length; r2++) {
      var gNow = String(tNow.values[r2][tNow.idx.gid] || '').trim();
      if (/^\d+$/.test(gNow)) { names[gNow] = String(tNow.values[r2][tNow.idx.name]); rowByGid[gNow] = r2; }
    }
    var kt = kvkSheet_(), updated = 0, mtDirty = false;
    players.forEach(function (p) {
      var pBase = (p && p.player && typeof p.player === 'object') ? p.player : p;
      var gid2 = String((p && (p.governor_id || p.fid || p.id)) || (pBase && (pBase.governor_id || pBase.fid || pBase.id)) || '').trim();
      if (!names[gid2]) return;
      var tr = (p && p.troops) || null;
      var infT = tr ? troopTxt_(tr.infantry) : '';
      var cavT = tr ? troopTxt_(tr.cavalry) : '';
      var arcT = tr ? troopTxt_(tr.archer || tr.archers) : '';
      var heroesArr = p && p.heroes ? heroList_(p.heroes) : [];
      var mtNew = mpMtFromPlayer_(p);
      var hasAny = !!(infT || cavT || arcT || heroesArr.length || mtNew > 0);
      if (!hasAny) return;
      var row = kvkRowFor_(kt, gid2, names[gid2]);
      while (kt.values[row].length < 7) kt.values[row].push('');
      kt.values[row][0] = gid2; kt.values[row][1] = names[gid2];
      if (infT) kt.values[row][2] = infT;
      if (cavT) kt.values[row][3] = cavT;
      if (arcT) kt.values[row][4] = arcT;
      if (heroesArr.length) kt.values[row][5] = JSON.stringify(heroesArr);
      kt.values[row][6] = stamp_();
      var rr2 = rowByGid[gid2];
      if (mtNew > 0 && rr2 >= 1 && num_(tNow.values[rr2][tNow.idx.mt]) !== mtNew) {
        tNow.values[rr2][tNow.idx.mt] = mtNew;
        mtDirty = true;
      }
      updated++;
    });
    if (kt.values.length > 1) {
      kt.sh.getRange(2, 1, kt.values.length - 1, 7).setValues(kt.values.slice(1).map(function (x) {
        var out7 = x.slice(0, 7);
        while (out7.length < 7) out7.push('');
        return out7;
      }));
    }
    if (mtDirty && tNow.values.length > 1) {
      var mtCol = tNow.idx.mt, mtOut = [];
      for (var r3 = 1; r3 < tNow.values.length; r3++) mtOut.push([tNow.values[r3][mtCol]]);
      tNow.sh.getRange(2, mtCol + 1, mtOut.length, 1).setValues(mtOut);
    }
    return updated;
  };
  var updated = useLock ? withScriptLock_(apply) : apply();
  var pending = typeof (res && res.pending) === 'number' ? res.pending : (firstArray_(res && res.pending, ['players', 'ids'])).length;
  return { ok: true, batches: batches, updated: updated, pending: pending };
}

function joinersClean_(j, heroes) {
  var out = {};
  Object.keys(j || {}).forEach(function (k) {
    var h = heroes.filter(function (x) { return norm_(x) === norm_(k); })[0];
    if (!h) return;
    var raw = j[k];
    if (raw == null || raw === '') return;
    var sv, sk = 0;
    if (typeof raw === 'object') {
      sv = raw.s != null ? raw.s : (raw.st != null ? raw.st : raw.stars);
      sk = parseInt(raw.k, 10) || 0;
    } else {
      sv = raw;
    }
    if (sv == null || sv === '') return;
    var s = Number(sv);
    if (isNaN(s) || s < 0 || s > 5) return;
    s = Math.round(s * 2) / 2;   // hero stars 0-5 in 0.5 steps
    if (sk < 0) sk = 0;
    if (sk > 5) sk = 5;
    out[h] = sk > 0 ? { s: s, k: sk } : { s: s };
  });
  return JSON.stringify(out);
}

function kvkJoinersSave_(req) {
  var chk = adminAuth_(req);
  if (!chk.ok) return chk;
  var t = table_();
  var r = findRow_(t, req.name);
  if (r < 0) return { ok: false, error: 'Player not found.' };
  var name = String(t.values[r][t.idx.name]);
  var kt = kvkSheet_(), kr = kvkRowFor_(kt, String(t.values[r][t.idx.gid] || '').trim(), name);
  kvkSet_(kt, kr, 7, joinersClean_(req.joiners, settings_().kvk.heroes));
  kvkSet_(kt, kr, 8, stamp_());
  return { ok: true };
}

/* ---------- post-battle reviews ---------- */

function reviewSheet_(create) {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(REVIEWS);
  if (!sh && create) { sh = ss.insertSheet(REVIEWS); sh.appendRow(REVIEW_COLS); }
  return sh;
}

function reviews_() {
  var sh = reviewSheet_(false);
  if (!sh) return [];
  var v = sh.getDataRange().getValues(), out = [];
  for (var r = v.length - 1; r >= 1 && out.length < 30; r--) {
    if (!v[r][0]) continue;
    out.push({ date: date_(v[r][0]) || String(v[r][0]), ev: String(v[r][1]), sector: String(v[r][2]), place: Number(v[r][3]) || 0,
      temple: String(v[r][4]), taken: String(v[r][5]), lost: String(v[r][6]), note: String(v[r][7]) });
  }
  return out;
}

function codes_(v) {
  return String(v || '').split(',').map(function (x) { return x.trim(); })
    .filter(function (x) { return /^([UL]?\d{1,2}|[A-Z][A-Z0-9_]{1,14})$/.test(x); }).join(', ');
}

/* ---------- owner PIN (players no longer use PINs; edits are R4/R5-only) ---------- */

// PIN is bound to Governor ID when known (survives renames), else to the name.
function pinKey_(t, r, name) {
  var gid = String(t.values[r][t.idx.gid] || '').trim();
  return gid ? 'id:' + gid : norm_(name);
}

function checkPin_(t, r, name, pin) {
  var key = pinKey_(t, r, name);
  var failKey = 'fail:' + key;
  if (fails_(failKey) >= MAX_PIN_FAILS) {
    return { ok: false, error: 'Too many wrong PINs. Try again in 15 minutes.' };
  }
  var stored = String(t.values[r][t.idx.pin]);
  var want = hash_(key, pin);
  var created = false;
  if (stored === '') {
    setCell_(t, r, 'pin', want);
    created = true;
  } else if (stored !== want) {
    if (key !== norm_(name) && stored === hash_(norm_(name), pin)) {
      setCell_(t, r, 'pin', want);   // old name-based PIN: move it to the Governor ID
    } else {
      addFail_(failKey);
      return { ok: false, error: 'Wrong PIN.' };
    }
  }
  clearFails_(failKey);
  return { ok: true, created: created };
}

// One-time cleanup: run manually in Apps Script to clear legacy player PIN hashes (keeps owner PIN).
function clearOldPlayerPins() {
  return withScriptLock_(function () {
    var t = table_(), col = t.idx.pin, out = [], cleared = 0;
    for (var r = 1; r < t.values.length; r++) {
      var gid = String(t.values[r][t.idx.gid] || '').trim();
      if (gid === OWNER_GID) { out.push([t.values[r][col]]); continue; }
      if (String(t.values[r][col]) !== '') cleared++;
      out.push(['']);
    }
    if (out.length) t.sh.getRange(2, col + 1, out.length, 1).setValues(out);
    return cleared;
  });
}

/* ---------- Bear Hunt ---------- */

function bearSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(BEAR);
  if (!sh) { sh = ss.insertSheet(BEAR); sh.appendRow(BEAR_COLS); }
  return sh;
}

function bearTable_() {
  var sh = bearSheet_();
  var values = sh.getDataRange().getValues();
  return { sh: sh, values: values };
}

function bearRows_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(BEAR);
  if (!sh) return [];
  var v = sh.getDataRange().getValues(), out = [];
  for (var r = 1; r < v.length; r++) {
    if (!v[r][0] && !v[r][1]) continue;
    out.push({ gid: String(v[r][0]).trim(), name: String(v[r][1]), pref: String(v[r][2]), tg: Number(v[r][3]) || 0,
      pin: Number(v[r][4]) || 0, placed: Number(v[r][5]) || 0, updated: date_(v[r][6]) || String(v[r][6] || '').slice(0, 10),
      d: [String(v[r][7] || ''), String(v[r][8] || ''), String(v[r][9] || '')].filter(function (x) { return x; }) });
  }
  return out;
}

// find (or create) the Bear row for a Roster player; matched by Governor ID, then by name
function bearRowFor_(bt, gid, name) {
  for (var r = 1; r < bt.values.length; r++) {
    if (gid && String(bt.values[r][0]).trim() === gid) return r;
  }
  for (var r2 = 1; r2 < bt.values.length; r2++) {
    if (!String(bt.values[r2][0]).trim() && norm_(bt.values[r2][1]) === norm_(name)) return r2;
  }
  var row = [gid, name, '', '', '', '', '', '', '', ''];
  bt.sh.appendRow(row); bt.values.push(row);
  return bt.values.length - 1;
}

function bearSetCell_(bt, r, col, v) {
  bt.values[r][col] = v;
  bt.sh.getRange(r + 1, col + 1).setValue(v);
}

function bearDamage_(list, today) {
  var a = (list || []).map(function (x) { return Math.round(Number(x) || 0); }).filter(function (x) { return x > 0; });
  if (!a.length) return '';
  if (a.length > 5) throw new Error('Max 5 rallies');
  a.forEach(function (x) { if (x < 1e6 || x > 2e10) throw new Error('Rally damage looks wrong: ' + x + '. Use full numbers like 750M.'); });
  return (today || stamp_().slice(0, 10)) + '|' + a.join(',');
}

function bearValidateReq_(req) {
  var out = {};
  if (req.pref !== undefined) out.pref = oneOf_(req.pref, ['14', '19', 'Both', 'No', '']);
  if (req.tg !== undefined) {
    if (req.tg === '' || req.tg === null) {
      out.tg = '';
    } else {
      var tg = parseInt(req.tg, 10);
      if (isNaN(tg) || tg < 0 || tg > 8) throw new Error('TG must be 0-8');
      out.tg = tg;
    }
  }
  out.entry = bearDamage_(req.dmg);
  return out;
}

function bearApply_(bt, r, req, name, gid, pre) {
  var v = pre || bearValidateReq_(req);
  bearSetCell_(bt, r, 1, name);
  if (gid) bearSetCell_(bt, r, 0, gid);
  if (req.pref !== undefined) bearSetCell_(bt, r, 2, v.pref);
  if (req.tg !== undefined) bearSetCell_(bt, r, 3, v.tg);
  if (v.entry && v.entry !== String(bt.values[r][7] || '')) {
    bearSetCell_(bt, r, 9, bt.values[r][8]); bearSetCell_(bt, r, 8, bt.values[r][7]); bearSetCell_(bt, r, 7, v.entry);
    bearSetCell_(bt, r, 6, stamp_());
  }
}

function bearSave_(req) {
  var chk = adminAuth_(req);
  if (!chk.ok) return chk;
  var t = table_();
  var r = findRow_(t, req.name);
  if (r < 0) return { ok: false, error: 'Player not found.' };
  var pre = bearValidateReq_({ pref: req.pref, tg: req.tg, dmg: req.dmg });
  var name = String(t.values[r][t.idx.name]);
  var gid = String(t.values[r][t.idx.gid] || '').trim();
  var bt = bearTable_();
  var br = bearRowFor_(bt, gid, name);
  bearApply_(bt, br, { pref: req.pref, tg: req.tg, dmg: req.dmg }, name, gid, pre);
  return { ok: true };
}

function validateSignup_(s) {
  EVENTS.forEach(function (ev) { if (ev in s) oneOf_(s[ev], ['Yes', 'No', '']); });
  if ('viking' in s) oneOf_(s.viking, ['Online', 'Offline', 'No', '']);
  if ('vtroops' in s) oneOf_(s.vtroops, ['Send', 'No', '']);
}

function applySignup_(t, r, s) {
  validateSignup_(s);
  EVENTS.forEach(function (ev) {
    if (!(ev in s)) return;
    var v = oneOf_(s[ev], ['Yes', 'No', '']);
    setCell_(t, r, ev, v);
    if (v !== 'Yes') setCell_(t, r, 'g_' + ev, ''); // leaving an event removes the group
  });
  if ('viking' in s) setCell_(t, r, 'viking', oneOf_(s.viking, ['Online', 'Offline', 'No', '']));
  if ('vtroops' in s) setCell_(t, r, 'vtroops', oneOf_(s.vtroops, ['Send', 'No', '']));
}

function oneOf_(v, list) {
  v = String(v == null ? '' : v);
  if (list.indexOf(v) < 0) throw new Error('Bad value: ' + v);
  return v;
}

/* ---------- R4/R5 tools ---------- */

// R4/R5 login check: R4/R5 password, or the owner's name + own PIN. Returns {ok:true} or an error.
function adminAuth_(req, s) {
  s = s || settings_();
  if (req.ownerName) {
    // owner login: name + own PIN (isolated from fail:admin so wrong-password spam cannot lock out owner)
    var to = table_(), ro = findRow_(to, req.ownerName);
    if (ro < 0 || String(to.values[ro][to.idx.gid] || '').trim() !== OWNER_GID) return { ok: false, error: 'This login is only for the alliance owner.' };
    var po = String(req.ownerPin || '');
    if (!/^\d{4}$/.test(po)) return { ok: false, error: 'PIN must be 4 digits.' };
    var first = String(to.values[ro][to.idx.pin]) === '';
    if (first && s.password) {
      if (fails_('fail:admin') >= MAX_ADMIN_FAILS) {
        return { ok: false, error: 'Too many wrong passwords. Try again in 15 minutes.' };
      }
      if (String(req.password || '') !== s.password) {
        addFail_('fail:admin');
        return { ok: false, error: 'First owner login: also type the R4/R5 password. It sets your PIN.' };
      }
    }
    var co = checkPin_(to, ro, String(to.values[ro][to.idx.name]), po);
    if (!co.ok) return co;
    clearFails_('fail:admin');
    return { ok: true };
  }
  if (fails_('fail:admin') >= MAX_ADMIN_FAILS) {
    return { ok: false, error: 'Too many wrong passwords. Try again in 15 minutes.' };
  }
  if (s.password && String(req.password || '') !== s.password) {
    // empty password in Settings = open mode (no login needed, for testing)
    addFail_('fail:admin');
    return { ok: false, error: 'Wrong R4/R5 password.' };
  }
  clearFails_('fail:admin');
  return { ok: true };
}

function admin_(req) {
  var s = settings_();
  var auth = adminAuth_(req, s);
  if (!auth.ok) return auth;

  var t = table_();
  var op = req.op;

  if (op === 'check') return { ok: true };

  if (op === 'setSector') {
    var evS = oneOf_(req.ev, ['ta14', 'ta19']);
    var sec = oneOf_(String(req.sector || ''), ['A', 'B', 'C']);
    setSetting_(evS === 'ta14' ? 'Sector TA 14:00' : 'Sector TA 19:00', sec);
    return { ok: true };
  }

  if (op === 'setSpawn') {
    var evSp = oneOf_(req.ev, ['sl14', 'sl19']);
    var sp = oneOf_(String(req.spawn || ''), ['Blue', 'Red']);
    setSetting_(evSp === 'sl14' ? 'Spawn SL 14:00' : 'Spawn SL 19:00', sp);
    return { ok: true };
  }

  if (op === 'setDates') {
    // shared countdown dates for everyone; '' clears. Stored as text so the sheet does not shift the day.
    var dateLabels = { bearDate: 'Bear date', taDate: 'Clash date', slDate: 'Swordland date' };
    ['bearDate', 'taDate', 'slDate'].forEach(function (k) {
      if (req[k] === undefined) return;
      var d = String(req[k] || '').trim();
      if (d && !date_(d)) throw new Error('Date must look like 2026-12-20');
      setSetting_(dateLabels[k], d ? "'" + d : '');
    });
    return { ok: true };
  }

  if (op === 'setGroup') {
    var ev = oneOf_(req.ev, EVENTS);
    var r = mustRow_(t, req.name);
    var g = String(req.group || '');
    var isTA = ev.indexOf('ta') === 0;
    var isSL = ev.indexOf('sl') === 0;
    if (g && isTA && TA_PINS.indexOf(g) < 0) throw new Error('Bad role');
    if (g && isSL && SL_PINS.indexOf(g) < 0) throw new Error('Bad role');
    if (g && String(t.values[r][t.idx[ev]]) !== 'Yes') throw new Error('Player is not signed up for this event');
    if (g === 'CMD') {
      // TriClash: max 2 Commanders, picked by R4/R5
      var cmds = 0;
      for (var c = 1; c < t.values.length; c++) {
        if (c !== r && String(t.values[c][t.idx['g_' + ev]]) === 'CMD' && String(t.values[c][t.idx[ev]]) === 'Yes') cmds++;
      }
      if (cmds >= 2) throw new Error('Max 2 Commanders. Remove one first.');
    }
    if (isTA && /^L\dM$/.test(g)) {
      // one Main per lane
      for (var c2 = 1; c2 < t.values.length; c2++) {
        if (c2 !== r && String(t.values[c2][t.idx['g_' + ev]]) === g && String(t.values[c2][t.idx[ev]]) === 'Yes') {
          throw new Error(g.slice(0, 2) + ' already has a pinned Main: ' + t.values[c2][t.idx.name] + '. Unpin first.');
        }
      }
    }
    if (isSL && SL_MAIN_LIMIT[g]) {
      var slMains = 0;
      for (var c3 = 1; c3 < t.values.length; c3++) {
        if (c3 !== r && String(t.values[c3][t.idx['g_' + ev]]) === g && String(t.values[c3][t.idx[ev]]) === 'Yes') slMains++;
      }
      if (slMains >= SL_MAIN_LIMIT[g]) {
        throw new Error(g.slice(0, -1) + ' already has ' + SL_MAIN_LIMIT[g] + ' pinned Main' + (SL_MAIN_LIMIT[g] > 1 ? 's' : '') + '. Unpin one first.');
      }
    }
    setCell_(t, r, 'g_' + ev, g);
    return { ok: true };
  }

  if (op === 'clearGroups') {
    var ev3 = oneOf_(req.ev, EVENTS);
    if (t.values.length > 1) t.sh.getRange(2, t.idx['g_' + ev3] + 1, t.values.length - 1, 1).clearContent();
    return { ok: true };
  }

  if (op === 'setSignup') {
    var r2 = mustRow_(t, req.name);
    applySignup_(t, r2, req.s || {});
    setCell_(t, r2, 'updated', stamp_() + ' (R4/R5)');
    return { ok: true };
  }

  if (op === 'batchSignup') {
    var evB = oneOf_(req.ev, EVENTS);
    var updates = req.updates || [];
    if (!Array.isArray(updates) || !updates.length) throw new Error('No signup updates');
    if (updates.length > 150) throw new Error('Too many updates (max 150)');
    var planS = [];
    updates.forEach(function (it) {
      if (!it || !it.name) throw new Error('Missing player name in batch');
      var rRow = mustRow_(t, it.name);
      var valS = oneOf_(it.val, ['Yes', 'No', '']);
      planS.push({ r: rRow, val: valS });
    });
    var evCol = t.idx[evB], gCol = t.idx['g_' + evB], updCol = t.idx.updated;
    var stampB = stamp_() + ' (R4/R5)';
    var changedS = 0;
    planS.forEach(function (it) {
      var prevVal = String(t.values[it.r][evCol] || '');
      var prevGrp = String(t.values[it.r][gCol] || '');
      if (prevVal === it.val && (it.val === 'Yes' || !prevGrp)) return;
      t.values[it.r][evCol] = it.val;
      if (it.val !== 'Yes') t.values[it.r][gCol] = '';
      t.values[it.r][updCol] = stampB;
      changedS++;
    });
    var nS = t.values.length - 1;
    if (changedS > 0 && nS > 0) {
      [evCol, gCol, updCol].forEach(function (col) {
        var outC = [];
        for (var iS = 1; iS <= nS; iS++) outC.push([t.values[iS][col]]);
        t.sh.getRange(2, col + 1, nS, 1).setValues(outC);
      });
    }
    return { ok: true, updated: changedS };
  }

  if (op === 'newWeek') {
    // clear sign-ups and groups by scope ('ta', 'sl', or 'all'); keep players and owner PIN
    var scope = oneOf_(req.scope || 'all', ['all', 'ta', 'sl']);
    var keys = scope === 'ta' ? ['ta14', 'ta19', 'g_ta14', 'g_ta19']
      : scope === 'sl' ? ['sl14', 'sl19', 'g_sl14', 'g_sl19']
      : ['sl14', 'sl19', 'ta14', 'ta19', 'g_sl14', 'g_sl19', 'g_ta14', 'g_ta19', 'viking', 'vtroops', 'updated'];
    var n = t.values.length - 1;
    if (n > 0) {
      var snapRows = [];
      for (var rnw = 1; rnw < t.values.length; rnw++) {
        var rVals = {}, hasAny = false;
        keys.forEach(function (k) {
          var v0 = String(t.values[rnw][t.idx[k]] || '');
          if (v0) { rVals[k] = v0; hasAny = true; }
        });
        if (hasAny) snapRows.push({
          gid: String(t.values[rnw][t.idx.gid] || '').trim(),
          name: String(t.values[rnw][t.idx.name] || '').trim(),
          vals: rVals
        });
      }
      if (snapRows.length) {
        var lbl = scope === 'ta' ? 'Clash reset' : (scope === 'sl' ? 'Swordland reset' : 'New week (all)');
        saveBackup_('newWeek', lbl, { scope: scope, keys: keys, rows: snapRows });
      }
      keys.forEach(function (k) {
        t.sh.getRange(2, t.idx[k] + 1, n, 1).clearContent();
      });
    }
    return { ok: true };
  }

  if (op === 'addPlayer') {
    var nm = String(req.name || '').trim();
    if (!nm || nm.length > 40) throw new Error('Enter a name (max 40 characters)');
    if (findRow_(t, nm) >= 0) throw new Error('Player already exists');
    var row = new Array(t.values[0].length).join('.').split('.').map(function () { return ''; });
    row[t.idx.name] = nm;
    row[t.idx.rank] = String(req.rank || 'R1');
    row[t.idx.power] = num_(req.power);
    row[t.idx.tc] = num_(req.tc);
    row[t.idx.mt] = num_(req.mt);
    t.sh.appendRow(row);
    return { ok: true };
  }

  if (op === 'updatePlayer') {
    var r5 = mustRow_(t, req.name);
    var oldName5 = String(t.values[r5][t.idx.name]);
    var gid5 = String(t.values[r5][t.idx.gid] || '').trim();
    var nn = String(req.newName || '').trim();
    if (nn && nn !== oldName5) {
      if (nn.length > 40) throw new Error('Name too long');
      if (norm_(nn) !== norm_(oldName5) && findRow_(t, nn) >= 0) throw new Error('Player already exists');
    }
    if (req.rank) setCell_(t, r5, 'rank', String(req.rank));
    ['power', 'mt', 'tc'].forEach(function (k) { if (req[k] !== undefined && req[k] !== '') setCell_(t, r5, k, num_(req[k])); });
    if (nn && nn !== oldName5) {
      setCell_(t, r5, 'name', nn);
      renameInAuxSheets_(gid5, oldName5, nn);
    }
    return { ok: true };
  }

  if (op === 'mpFetch') return { ok: true, list: mpRoster_(true) };

  if (op === 'syncRoster') {
    // list: [{name, power, mt, rank, tc, gid}] -> remove departing players first, then add/update
    var list = req.list || [];
    if (list.length > 150) throw new Error('Too many lines (max 150)');
    var removed = 0;
    (req.remove || []).forEach(function (nm3) {
      var t2 = table_(), r6 = findRow_(t2, nm3);
      if (r6 >= 1) {
        var gid6 = String(t2.values[r6][t2.idx.gid] || '').trim();
        var realNm6 = String(t2.values[r6][t2.idx.name]);
        t2.sh.deleteRow(r6 + 1);
        removeFromAuxSheets_(gid6, realNm6);
        removed++;
      }
    });
    var tAfter = removed ? table_() : t;
    var res = syncList_(tAfter, list, true);
    return { ok: true, added: res.added, updated: res.updated, removed: removed };
  }

  if (op === 'saveReview') {
    var ev2 = String(req.ev || '');
    if (EVENTS.indexOf(ev2) < 0) throw new Error('Pick the battle');
    var place = clampInt_(req.place, 0);
    var revDate = date_(req.date) || stamp_().slice(0, 10);
    var side = ev2.indexOf('sl') === 0 ? spawn_(req.sector) : sector_(req.sector);
    reviewSheet_(true).appendRow(["'" + revDate, ev2, side, place > 3 ? 0 : place,
      req.temple ? 'Yes' : 'No', codes_(req.taken), codes_(req.lost), String(req.note || '').slice(0, 300), stamp_()]);
    if (Array.isArray(req.present) || Array.isArray(req.absent)) {
      saveAttendance_(revDate, ev2, req.present || [], req.absent || []);
    }
    return { ok: true };
  }

  if (op === 'bearSet') {
    var rb = mustRow_(t, req.name);
    var sl;
    if (req.slot !== undefined) {
      sl = parseInt(req.slot, 10) || 0;
      if (sl < 0 || sl > BEAR_SLOTS) throw new Error('Bad slot');
    }
    var preB = bearValidateReq_(req);
    var nmb = String(t.values[rb][t.idx.name]), gidb = String(t.values[rb][t.idx.gid] || '').trim();
    var bt = bearTable_(), br = bearRowFor_(bt, gidb, nmb);
    if (req.clearDmg) { bearSetCell_(bt, br, 7, ''); bearSetCell_(bt, br, 8, ''); bearSetCell_(bt, br, 9, ''); }
    if (req.slot !== undefined) {
      if (sl) for (var q = 1; q < bt.values.length; q++) if (q !== br && Number(bt.values[q][4]) === sl) bearSetCell_(bt, q, 4, '');
      bearSetCell_(bt, br, 4, sl || '');
    }
    bearApply_(bt, br, req, nmb, gidb, preB);
    return { ok: true };
  }

  if (op === 'bearBatch') {
    var entries = req.entries || [];
    if (!Array.isArray(entries) || !entries.length) throw new Error('No Bear entries to save');
    if (entries.length > 120) throw new Error('Too many Bear entries (max 120)');
    var nowB = stamp_(), todayB = nowB.slice(0, 10);
    var plan = [], seenB = {};
    entries.forEach(function (it) {
      if (!it || !it.name) throw new Error('Missing player name in batch');
      var rb2 = mustRow_(t, it.name);
      var nm2 = String(t.values[rb2][t.idx.name]), gid2 = String(t.values[rb2][t.idx.gid] || '').trim();
      var key2 = gid2 || norm_(nm2);
      if (seenB[key2]) throw new Error('Duplicate player in batch: ' + nm2);
      seenB[key2] = 1;
      var entry2 = bearDamage_(it.dmg, todayB);
      if (!entry2) throw new Error('No rally damage for ' + nm2);
      plan.push({ name: nm2, gid: gid2, entry: entry2 });
    });
    var btb = bearTable_(), saved = 0, skipped = 0;
    plan.forEach(function (it) {
      var br2 = bearRowFor_(btb, it.gid, it.name);
      while (btb.values[br2].length < 10) btb.values[br2].push('');
      btb.values[br2][1] = it.name;
      if (it.gid) btb.values[br2][0] = it.gid;
      if (it.entry === String(btb.values[br2][7] || '')) { skipped++; return; }
      btb.values[br2][9] = btb.values[br2][8];
      btb.values[br2][8] = btb.values[br2][7];
      btb.values[br2][7] = it.entry;
      btb.values[br2][6] = nowB;
      saved++;
    });
    if (btb.values.length > 1) {
      var rowsOut = btb.values.slice(1).map(function (row) {
        var rCopy = row.slice(0, 10);
        while (rCopy.length < 10) rCopy.push('');
        return rCopy;
      });
      btb.sh.getRange(2, 1, rowsOut.length, 10).setValues(rowsOut);
    }
    return { ok: true, saved: saved, skipped: skipped };
  }

  if (op === 'bearSwap') {
    // pins: [{name, slot}] (1 = move to a free place, 2 = swap) - validated upfront before any sheet write
    var pins = req.pins || [];
    if (!pins.length || pins.length > 2) throw new Error('Pick one or two players');
    var parsedPins = [];
    pins.forEach(function (pn) {
      var rs = mustRow_(t, pn.name), sls = parseInt(pn.slot, 10) || 0;
      if (sls < 1 || sls > BEAR_SLOTS) throw new Error('Bad slot');
      var nms = String(t.values[rs][t.idx.name]), gids = String(t.values[rs][t.idx.gid] || '').trim();
      parsedPins.push({ slot: sls, name: nms, gid: gids, rRoster: rs });
    });
    if (parsedPins.length === 2) {
      if (parsedPins[0].rRoster === parsedPins[1].rRoster) throw new Error('Pick two different players');
      if (parsedPins[0].slot === parsedPins[1].slot) throw new Error('Slots must be different');
    }
    var bts = bearTable_(), todo = parsedPins.map(function (x) {
      return { r: bearRowFor_(bts, x.gid, x.name), slot: x.slot, name: x.name, gid: x.gid };
    });
    var mineR = todo.map(function (x) { return x.r; }), mineS = todo.map(function (x) { return x.slot; });
    for (var qs = 1; qs < bts.values.length; qs++) {
      if (mineR.indexOf(qs) < 0 && mineS.indexOf(Number(bts.values[qs][4])) >= 0) bearSetCell_(bts, qs, 4, '');
    }
    todo.forEach(function (x) { bearApply_(bts, x.r, {}, x.name, x.gid); bearSetCell_(bts, x.r, 4, x.slot); });
    return { ok: true };
  }

  if (op === 'bearPublish') {
    // placed: { governorName: slot } -> written in one block (matched by gid when present, else by name)
    var placed = req.placed || {}, bt2 = bearTable_();
    var tr = table_();
    var byGid2 = {}, byName2 = {};
    Object.keys(placed).forEach(function (nm4) {
      var pv4 = parseInt(placed[nm4], 10) || 0;
      var rr4 = findRow_(tr, nm4); if (rr4 < 0) return;
      var gid4 = String(tr.values[rr4][tr.idx.gid] || '').trim();
      var realNm4 = String(tr.values[rr4][tr.idx.name]);
      var br4 = bearRowFor_(bt2, gid4, realNm4);
      if (bt2.values[br4][1] !== realNm4) bearSetCell_(bt2, br4, 1, realNm4);
      if (gid4) byGid2[gid4] = pv4;
      byName2[norm_(realNm4)] = pv4;
    });
    var col = [];
    for (var q2 = 1; q2 < bt2.values.length; q2++) {
      var rowGid2 = String(bt2.values[q2][0] || '').trim();
      var pv = rowGid2 ? (byGid2[rowGid2] || 0) : (byName2[norm_(bt2.values[q2][1])] || 0);
      col.push([pv > 0 && pv <= BEAR_SLOTS ? pv : '']);
    }
    if (col.length) bt2.sh.getRange(2, 6, col.length, 1).setValues(col);
    return { ok: true };
  }

  if (op === 'bearClearPins') {
    var bt3 = bearTable_();
    if (bt3.values.length > 1) bt3.sh.getRange(2, 5, bt3.values.length - 1, 1).clearContent();
    return { ok: true };
  }

  if (op === 'kvkSync') {
    var res9 = kvkSync_(Math.max(0, parseInt(req.batch, 10) || 0));
    return { ok: true, batches: res9.batches, updated: res9.updated, pending: res9.pending };
  }

  if (op === 'kvkSet') {
    // R4/R5: lead/group role (ATK / DEF / ATK1..6 / DEF1..6 / OFF / ''), availability (Full / Start / End / ''), and/or joiner heroes
    var rk = mustRow_(t, req.name);
    var rVal;
    if (req.role !== undefined) {
      rVal = String(req.role == null ? '' : req.role);
      if (!/^((ATK|DEF)[1-6]?|OFF|)$/.test(rVal)) throw new Error('Bad KvK role: ' + rVal);
    }
    var avVal;
    if (req.avail !== undefined) avVal = oneOf_(req.avail, ['Full', 'Start', 'End', '']);
    var kt9 = kvkSheet_();
    var kr9 = kvkRowFor_(kt9, String(t.values[rk][t.idx.gid] || '').trim(), String(t.values[rk][t.idx.name]));
    if (req.role !== undefined) kvkSet_(kt9, kr9, 9, rVal);
    if (req.avail !== undefined) {
      if (!kt9.values[0] || !kt9.values[0][10]) kvkSet_(kt9, 0, 10, 'Availability');
      kvkSet_(kt9, kr9, 10, avVal);
    }
    if (req.joiners !== undefined) { kvkSet_(kt9, kr9, 7, joinersClean_(req.joiners, settings_().kvk.heroes)); kvkSet_(kt9, kr9, 8, stamp_()); }
    return { ok: true };
  }

  if (op === 'kvkBatch') {
    var kEntries = req.entries || [];
    if (!Array.isArray(kEntries) || !kEntries.length) throw new Error('No KvK updates');
    if (kEntries.length > 150) throw new Error('Too many KvK updates (max 150)');
    var kPlan = [], needAvailHdr = false;
    kEntries.forEach(function (it) {
      if (!it || !it.name) throw new Error('Missing player name in batch');
      var rRowK = mustRow_(t, it.name);
      var itemK = {
        gid: String(t.values[rRowK][t.idx.gid] || '').trim(),
        name: String(t.values[rRowK][t.idx.name])
      };
      if (it.role !== undefined) {
        var rvK = String(it.role == null ? '' : it.role);
        if (!/^((ATK|DEF)[1-6]?|OFF|)$/.test(rvK)) throw new Error('Bad KvK role: ' + rvK);
        itemK.role = rvK;
      }
      if (it.avail !== undefined) {
        itemK.avail = oneOf_(it.avail, ['Full', 'Start', 'End', '']);
        needAvailHdr = true;
      }
      kPlan.push(itemK);
    });
    var ktB = kvkSheet_();
    if (needAvailHdr && (!ktB.values[0] || !ktB.values[0][10])) kvkSet_(ktB, 0, 10, 'Availability');
    var updatedK = 0;
    kPlan.forEach(function (it) {
      var krB = kvkRowFor_(ktB, it.gid, it.name);
      while (ktB.values[krB].length < 11) ktB.values[krB].push('');
      var chK = false;
      if (it.role !== undefined && String(ktB.values[krB][9] || '') !== it.role) { ktB.values[krB][9] = it.role; chK = true; }
      if (it.avail !== undefined && String(ktB.values[krB][10] || '') !== it.avail) { ktB.values[krB][10] = it.avail; chK = true; }
      if (chK) updatedK++;
    });
    if (ktB.values.length > 1) {
      var outKB = [];
      for (var iK = 1; iK < ktB.values.length; iK++) {
        outKB.push([ktB.values[iK][9] || '', ktB.values[iK][10] || '']);
      }
      ktB.sh.getRange(2, 10, outKB.length, 2).setValues(outKB);
    }
    return { ok: true, updated: updatedK };
  }

  if (op === 'kvkReset') {
    var ktR = kvkSheet_(), nr = ktR.values.length - 1;
    if (nr > 0) {
      var kSnap = [];
      for (var rk2 = 1; rk2 < ktR.values.length; rk2++) {
        var krRole = String(ktR.values[rk2][9] || '').trim();
        var krAvail = String(ktR.values[rk2][10] || '').trim();
        if (krRole || krAvail) {
          kSnap.push({
            gid: String(ktR.values[rk2][0] || '').trim(),
            name: String(ktR.values[rk2][1] || '').trim(),
            role: krRole,
            avail: krAvail
          });
        }
      }
      if (kSnap.length) saveBackup_('kvkReset', 'KvK roles & availability', { rows: kSnap });
      ktR.sh.getRange(2, 10, nr, 2).setValue('');
    }
    return { ok: true };
  }

  if (op === 'restoreBackup') {
    return restoreBackup_(String(req.id || '').trim());
  }

  if (op === 'discordConfig') {
    var props = PropertiesService.getScriptProperties();
    var whRe = /^https:\/\/(?:ptb\.|canary\.)?(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+$/;
    if (req.webhook !== undefined) {
      var wMain = String(req.webhook || '').trim();
      if (wMain && !whRe.test(wMain)) throw new Error('Invalid Discord webhook URL');
      if (wMain) props.setProperty('DISCORD_WEBHOOK', wMain); else props.deleteProperty('DISCORD_WEBHOOK');
    }
    if (req.webhookR4 !== undefined) {
      var wR4 = String(req.webhookR4 || '').trim();
      if (wR4 && !whRe.test(wR4)) throw new Error('Invalid R4 Discord webhook URL');
      if (wR4) props.setProperty('DISCORD_WEBHOOK_R4', wR4); else props.deleteProperty('DISCORD_WEBHOOK_R4');
    }
    var trig = null;
    if (req.reminders !== undefined) {
      var en = !!req.reminders;
      props.setProperty('DISCORD_REMINDERS', en ? '1' : '0');
      trig = syncReminderTrigger_(en);
    }
    return { ok: true, trigger: trig };
  }

  if (op === 'postDiscord') {
    sendDiscord_(req.channel === 'r4' ? 'r4' : 'main', req.text, req.pngBase64, req.filename);
    return { ok: true };
  }

  if (op === 'removePlayer') {
    var r4 = mustRow_(t, req.name);
    var gid4r = String(t.values[r4][t.idx.gid] || '').trim();
    var realNm4r = String(t.values[r4][t.idx.name]);
    t.sh.deleteRow(r4 + 1);
    removeFromAuxSheets_(gid4r, realNm4r);
    return { ok: true };
  }

  return { ok: false, error: 'Unknown tool' };
}

/* ---------- Backups & Undo (_Backup sheet) ---------- */

function backupSheet_(create) {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(BACKUP);
  if (!sh && create) {
    sh = ss.insertSheet(BACKUP);
    sh.appendRow(BACKUP_COLS);
    try { sh.hideSheet(); } catch (e) {}
  }
  return sh;
}

function saveBackup_(kind, label, dataObj) {
  var sh = backupSheet_(true);
  var id = 'bk_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  sh.appendRow([id, "'" + stamp_(), String(kind || ''), String(label || ''), JSON.stringify(dataObj || {})]);
  // Keep only the latest BACKUP_MAX backups
  var last = sh.getLastRow();
  while (last - 1 > BACKUP_MAX) {
    sh.deleteRow(2);
    last--;
  }
  return id;
}

function backupList_() {
  var sh = backupSheet_(false);
  if (!sh) return [];
  var v = sh.getDataRange().getValues(), out = [];
  for (var r = v.length - 1; r >= 1; r--) {
    var id = String(v[r][0] || '').trim();
    if (!id) continue;
    out.push({
      id: id,
      ts: String(v[r][1] || '').replace(/^'/, ''),
      kind: String(v[r][2] || ''),
      label: String(v[r][3] || '')
    });
  }
  return out;
}

function restoreBackup_(id) {
  if (!id) throw new Error('Pick a backup to restore');
  var sh = backupSheet_(false);
  if (!sh) throw new Error('No backups found');
  var v = sh.getDataRange().getValues();
  var found = null;
  for (var r = v.length - 1; r >= 1; r--) {
    if (String(v[r][0] || '').trim() === id) {
      found = { kind: String(v[r][2] || ''), label: String(v[r][3] || ''), raw: String(v[r][4] || '') };
      break;
    }
  }
  if (!found) throw new Error('Backup not found: ' + id);
  var payload = JSON.parse(found.raw || '{}');
  var restored = 0;

  if (found.kind === 'newWeek') {
    var t = table_();
    var n = t.values.length - 1;
    var scope = payload.scope || 'all';
    var fallbackKeys = scope === 'ta' ? ['ta14', 'ta19', 'g_ta14', 'g_ta19']
      : scope === 'sl' ? ['sl14', 'sl19', 'g_sl14', 'g_sl19']
      : ['sl14', 'sl19', 'ta14', 'ta19', 'g_sl14', 'g_sl19', 'g_ta14', 'g_ta19', 'viking', 'vtroops', 'updated'];
    var keys = (Array.isArray(payload.keys) && payload.keys.length ? payload.keys : fallbackKeys)
      .filter(function (k) { return t.idx[k] !== undefined; });
    var dirtyCols = {};
    keys.forEach(function (k) {
      dirtyCols[k] = 1;
      for (var i = 1; i <= n; i++) t.values[i][t.idx[k]] = '';
    });
    var byGid = {};
    for (var g = 1; g <= n; g++) {
      var rg = String(t.values[g][t.idx.gid] || '').trim();
      if (rg) byGid[rg] = g;
    }
    (payload.rows || []).forEach(function (item) {
      var idx = -1;
      if (item.gid) idx = byGid[String(item.gid).trim()] || -1;
      else if (item.name) idx = findRow_(t, item.name);
      if (idx < 1) return;
      var vals = item.vals || {};
      Object.keys(vals).forEach(function (k) {
        if (t.idx[k] !== undefined) {
          t.values[idx][t.idx[k]] = vals[k];
          dirtyCols[k] = 1;
        }
      });
      restored++;
    });
    if (n > 0) {
      Object.keys(dirtyCols).forEach(function (k) {
        var col = t.idx[k], out = [];
        for (var i2 = 1; i2 <= n; i2++) out.push([t.values[i2][col]]);
        t.sh.getRange(2, col + 1, n, 1).setValues(out);
      });
    }
    return { ok: true, restored: restored, label: found.label };
  }

  if (found.kind === 'kvkReset') {
    var kt = kvkSheet_();
    var tr = table_();
    if (!kt.values[0] || !kt.values[0][10]) kvkSet_(kt, 0, 10, 'Availability');
    for (var ki = 1; ki < kt.values.length; ki++) {
      while (kt.values[ki].length < 11) kt.values[ki].push('');
      kt.values[ki][9] = '';
      kt.values[ki][10] = '';
    }
    var ktByGid = {}, ktByNameNoGid = {};
    for (var kj = 1; kj < kt.values.length; kj++) {
      var kg = String(kt.values[kj][0] || '').trim();
      if (kg) ktByGid[kg] = kj;
      else {
        var kn = norm_(kt.values[kj][1]);
        if (kn) ktByNameNoGid[kn] = kj;
      }
    }
    var rByGid = {};
    for (var rj = 1; rj < tr.values.length; rj++) {
      var rg2 = String(tr.values[rj][tr.idx.gid] || '').trim();
      if (rg2) rByGid[rg2] = rj;
    }
    (payload.rows || []).forEach(function (item) {
      var ig = String(item.gid || '').trim();
      var iname = String(item.name || '').trim();
      var kr = -1;
      if (ig) {
        if (ktByGid[ig]) kr = ktByGid[ig];
        else if (rByGid[ig]) {
          kr = kvkRowFor_(kt, ig, String(tr.values[rByGid[ig]][tr.idx.name]));
          ktByGid[ig] = kr;
        }
      } else if (iname) {
        var kn2 = norm_(iname);
        if (ktByNameNoGid[kn2]) kr = ktByNameNoGid[kn2];
        else {
          var rr2 = findRow_(tr, iname);
          if (rr2 >= 1) {
            kr = kvkRowFor_(kt, String(tr.values[rr2][tr.idx.gid] || '').trim(), String(tr.values[rr2][tr.idx.name]));
            ktByNameNoGid[kn2] = kr;
          }
        }
      }
      if (kr < 1) return;
      while (kt.values[kr].length < 11) kt.values[kr].push('');
      if (item.role !== undefined) kt.values[kr][9] = String(item.role || '');
      if (item.avail !== undefined) kt.values[kr][10] = String(item.avail || '');
      restored++;
    });
    if (kt.values.length > 1) {
      var outK = [];
      for (var kk = 1; kk < kt.values.length; kk++) {
        outK.push([kt.values[kk][9] || '', kt.values[kk][10] || '']);
      }
      kt.sh.getRange(2, 10, outK.length, 2).setValues(outK);
    }
    return { ok: true, restored: restored, label: found.label };
  }

  throw new Error('Unknown backup type: ' + found.kind);
}

/* ---------- Attendance tracking (Attendance sheet) ---------- */

function attendanceSheet_(create) {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(ATTENDANCE);
  if (!sh && create) { sh = ss.insertSheet(ATTENDANCE); sh.appendRow(ATTENDANCE_COLS); }
  return sh;
}

function cleanNameList_(arr) {
  var seen = {}, out = [];
  (arr || []).slice(0, 80).forEach(function (x) {
    var s = String(x || '').replace(/,/g, ' ').trim();
    if (!s || seen[s]) return;
    seen[s] = 1;
    out.push(s);
  });
  return out;
}

function saveAttendance_(revDate, ev, presentArr, absentArr) {
  var p = cleanNameList_(presentArr);
  var a = cleanNameList_(absentArr);
  if (!p.length && !a.length) return;
  attendanceSheet_(true).appendRow(["'" + revDate, String(ev || ''), p.join(', '), a.join(', '), stamp_()]);
}

function attendanceStats_() {
  var sh = attendanceSheet_(false);
  if (!sh) return {};
  var v = sh.getDataRange().getValues(), map = {};
  var bump = function (nm, field) {
    var s = String(nm || '').trim();
    if (!s) return;
    if (!map[s]) map[s] = { p: 0, a: 0, n: 0, pct: 0 };
    map[s][field]++;
  };
  for (var r = 1; r < v.length; r++) {
    String(v[r][2] || '').split(/,\s*/).forEach(function (nm) { bump(nm, 'p'); });
    String(v[r][3] || '').split(/,\s*/).forEach(function (nm) { bump(nm, 'a'); });
  }
  Object.keys(map).forEach(function (k) {
    map[k].n = map[k].p + map[k].a;
    map[k].pct = map[k].n ? Math.round(100 * map[k].p / map[k].n) : 0;
  });
  return map;
}

/* ---------- Discord Webhook & 24h / 1h Auto-Reminders ---------- */

function discordStatus_() {
  var props = PropertiesService.getScriptProperties();
  return {
    main: !!props.getProperty('DISCORD_WEBHOOK'),
    r4: !!props.getProperty('DISCORD_WEBHOOK_R4'),
    reminders: props.getProperty('DISCORD_REMINDERS') === '1'
  };
}

function splitDiscordChunks_(msg, limit) {
  var max = limit || 1900;
  var text = String(msg || '').trim();
  if (!text) return [];
  if (text.length <= max) return [text];
  var lines = text.split('\n'), chunks = [], cur = '';
  lines.forEach(function (line) {
    if (line.length > max) {
      if (cur) { chunks.push(cur); cur = ''; }
      var rem = line;
      while (rem.length > max) {
        var cut = Math.max(rem.lastIndexOf(', ', max), rem.lastIndexOf(' ', max));
        if (cut < Math.floor(max * 0.5)) cut = max;
        var piece = rem.slice(0, cut).trim();
        if (piece) chunks.push(piece);
        rem = rem.slice(cut).replace(/^[,\s]+/, '');
      }
      if (rem) cur = rem;
      return;
    }
    var next = cur ? cur + '\n' + line : line;
    if (next.length > max) {
      if (cur) chunks.push(cur);
      cur = line;
    } else {
      cur = next;
    }
  });
  if (cur) chunks.push(cur);
  return chunks.map(function (c) { return String(c || '').trim(); }).filter(function (c) { return c; });
}

function sendDiscord_(channel, text, pngBase64, filename) {
  var props = PropertiesService.getScriptProperties();
  var url = channel === 'r4'
    ? (props.getProperty('DISCORD_WEBHOOK_R4') || props.getProperty('DISCORD_WEBHOOK'))
    : props.getProperty('DISCORD_WEBHOOK');
  if (!url) throw new Error('Discord webhook is not configured yet (R4/R5 → Settings).');
  var chunks = splitDiscordChunks_(text, 1900);
  if (!chunks.length && !pngBase64) throw new Error('Nothing to post to Discord');
  if (!chunks.length) chunks = [''];

  chunks.forEach(function (part, idx) {
    if (idx > 0 && typeof Utilities !== 'undefined' && typeof Utilities.sleep === 'function') {
      Utilities.sleep(350);
    }
    var res;
    if (idx === 0 && pngBase64) {
      var b64 = String(pngBase64).replace(/^data:image\/png;base64,/, '');
      var bytes = Utilities.base64Decode(b64);
      var fname = String(filename || 'haz-plan.png').replace(/[^a-zA-Z0-9._-]/g, '') || 'haz-plan.png';
      var blob = Utilities.newBlob(bytes, 'image/png', fname);
      res = UrlFetchApp.fetch(url, {
        method: 'post',
        payload: {
          payload_json: JSON.stringify({ content: part }),
          file: blob
        },
        muteHttpExceptions: true
      });
    } else {
      res = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ content: part }),
        muteHttpExceptions: true
      });
    }
    var code = res.getResponseCode();
    if (code < 200 || code >= 300) {
      throw new Error('Discord error ' + code + ': ' + String(res.getContentText() || '').slice(0, 140));
    }
  });
}

function syncReminderTrigger_(enabled) {
  try {
    if (typeof ScriptApp === 'undefined') return 'manual';
    var existing = ScriptApp.getProjectTriggers();
    existing.forEach(function (tr) {
      if (tr.getHandlerFunction() === 'hourlyDiscordReminders') ScriptApp.deleteTrigger(tr);
    });
    if (enabled) {
      ScriptApp.newTrigger('hourlyDiscordReminders').timeBased().everyHours(1).create();
      return 'installed';
    }
    return 'removed';
  } catch (e) {
    return 'manual';
  }
}

function nextEventOccurrence_(dateStr, stepDays, hour, nowMs) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return null;
  var p = dateStr.split('-').map(Number);
  var t = Date.UTC(p[0], p[1] - 1, p[2], hour, 0, 0);
  var stepMs = stepDays * 86400000;
  if (stepMs > 0) {
    while (t < nowMs - 3600000) t += stepMs;
    while (t - stepMs >= nowMs - 3600000) t -= stepMs;
  }
  return t;
}

function checkReminders_(nowMs) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('DISCORD_REMINDERS') !== '1') return { sent: 0, reason: 'disabled' };
  if (!props.getProperty('DISCORD_WEBHOOK')) return { sent: 0, reason: 'no_webhook' };
  var now = nowMs || Date.now();
  if (typeof props.getProperties === 'function') {
    var allProps = props.getProperties() || {};
    var cutoffMs = now - 30 * 86400000;
    Object.keys(allProps).forEach(function (pk) {
      var m = /^REM_[a-z]+_(\d{4}-\d{2}-\d{2})_/.exec(pk);
      if (!m) return;
      var p2 = m[1].split('-').map(Number);
      if (Date.UTC(p2[0], p2[1] - 1, p2[2]) < cutoffMs) props.deleteProperty(pk);
    });
  }
  var s = settings_();
  var specs = [
    { key: 'bear', name: 'Bear Hunt', date: s.bearDate, step: 2, hours: [14, 19], tab: 'bear' },
    { key: 'ta',   name: 'Tri-Alliance Clash', date: s.taDate, step: 14, hours: [14, 19], tab: 'ta' },
    { key: 'sl',   name: 'Swordland Showdown', date: s.slDate, step: 14, hours: [14, 19], tab: 'sl' }
  ];
  var sent = 0;
  specs.forEach(function (ev) {
    if (!ev.date) return;
    ev.hours.forEach(function (hr) {
      var ts = nextEventOccurrence_(ev.date, ev.step, hr, now);
      if (!ts) return;
      var diffH = (ts - now) / 3600000;
      var win = (diffH >= 23 && diffH <= 24.75) ? '24h' : ((diffH >= 0.25 && diffH <= 1.75) ? '1h' : '');
      if (!win) return;
      var dayIso = new Date(ts).toISOString().slice(0, 10);
      var dedupKey = 'REM_' + ev.key + '_' + dayIso + '_' + hr + '_' + win;
      if (props.getProperty(dedupKey)) return;
      var leadTxt = win === '24h' ? 'in 24 hours' : 'in 1 hour';
      var msg = '**[HAZ] ' + ev.name + ' (' + hr + ':00 UTC) starts ' + leadTxt + '!**\n' +
        'Check your place & orders: ' + SITE_URL + '?tab=' + ev.tab;
      sendDiscord_('main', msg);
      props.setProperty(dedupKey, '1');
      sent++;
    });
  });
  return { sent: sent };
}

function hourlyDiscordReminders() {
  return withScriptLock_(function () { return checkReminders_(Date.now()); });
}

function renameInAuxSheets_(gid, oldName, newName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  [BEAR, KVK].forEach(function (shName) {
    var sh = ss.getSheetByName(shName);
    if (!sh) return;
    var v = sh.getDataRange().getValues();
    for (var r = 1; r < v.length; r++) {
      var rg = String(v[r][0] || '').trim();
      var match = (gid && rg === gid) || (!rg && norm_(v[r][1]) === norm_(oldName));
      if (!match) continue;
      if (gid && !rg) sh.getRange(r + 1, 1).setValue(gid);
      if (String(v[r][1]) !== newName) sh.getRange(r + 1, 2).setValue(newName);
    }
  });
  var ash = ss.getSheetByName(ATTENDANCE);
  if (ash) {
    var av = ash.getDataRange().getValues();
    var oldKey = norm_(oldName);
    var safeNew = String(newName || '').replace(/,/g, ' ').trim();
    if (oldKey && safeNew) {
      for (var ra = 1; ra < av.length; ra++) {
        [2, 3].forEach(function (col) {
          var raw = String(av[ra][col] || '');
          if (!raw) return;
          var parts = raw.split(/,\s*/);
          var changed = false;
          var next = parts.map(function (x) {
            if (norm_(x) === oldKey) { changed = true; return safeNew; }
            return x;
          });
          if (changed) ash.getRange(ra + 1, col + 1).setValue(next.join(', '));
        });
      }
    }
  }
}

function removeFromAuxSheets_(gid, name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
  [BEAR, KVK].forEach(function (shName) {
    var sh = ss.getSheetByName(shName);
    if (!sh) return;
    var v = sh.getDataRange().getValues();
    for (var r = v.length - 1; r >= 1; r--) {
      var rg = String(v[r][0] || '').trim();
      if ((gid && rg === gid) || (!rg && norm_(v[r][1]) === norm_(name))) {
        sh.deleteRow(r + 1);
      }
    }
  });
}

function mustRow_(t, name) {
  var r = findRow_(t, name);
  if (r < 0) throw new Error('Player not found: ' + name);
  return r;
}

function num_(v) { return Number(String(v == null ? '' : v).replace(/[^0-9.]/g, '')) || 0; }

/* ---------- security helpers ---------- */

function date_(v) {
  if (v instanceof Date) {
    var tz = 'Etc/UTC';
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
      if (ss && typeof ss.getSpreadsheetTimeZone === 'function') tz = ss.getSpreadsheetTimeZone();
      else if (typeof Session !== 'undefined' && typeof Session.getScriptTimeZone === 'function') tz = Session.getScriptTimeZone();
    } catch (e) {
      try { tz = Session.getScriptTimeZone(); } catch (e2) {}
    }
    return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  }
  var x = String(v || '').replace(/^'+/, '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '';
}

function hash_(key, pin) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'haz745|' + norm_(key) + '|' + pin);
  return 'h:' + Utilities.base64Encode(bytes);
}

function fails_(key) { return Number(CacheService.getScriptCache().get(key) || 0); }
function addFail_(key) { CacheService.getScriptCache().put(key, String(fails_(key) + 1), LOCK_SECONDS); }
function clearFails_(key) { CacheService.getScriptCache().remove(key); }

function stamp_() {
  return Utilities.formatDate(new Date(), 'Etc/UTC', 'yyyy-MM-dd HH:mm') + ' UTC';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
