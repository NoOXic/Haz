var SHEET_ID = "1L-0TA37rHHJSLrFMSxVVIKNAqDwjs_Rn0FywIJL0jUg";
/**
 * HAZ Event Sign-up — backend (Google Apps Script)
 * Paste this whole file into Extensions > Apps Script of the
 * "HAZ Sign-up Site (data)" spreadsheet, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 */

var ROSTER = 'Roster';
var SETTINGS = 'Settings';
var EVENTS = ['sl14', 'sl19', 'ta14', 'ta19'];
var COLS = {
  name: 'Governor', rank: 'Rank', power: 'Power', tc: 'TC', mt: 'Mystic Trial', gid: 'Governor ID',
  pin: 'PIN',
  sl14: 'SL 14:00', sl19: 'SL 19:00', ta14: 'TA 14:00', ta19: 'TA 19:00',
  viking: 'Viking', vtroops: 'Viking troops',
  g_sl14: 'Group SL 14:00', g_sl19: 'Group SL 19:00', g_ta14: 'Group TA 14:00', g_ta19: 'Group TA 19:00',
  updated: 'Updated'
};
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
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var res;
    if (req.action === 'signup') res = signup_(req);
    else if (req.action === 'admin') res = admin_(req);
    else res = { ok: false, error: 'Unknown action' };
    if (res.ok && !res.data) res.data = publicData_();
    return json_(res);
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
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
  return {
    password: String(map['Admin password'] || ''),
    slGroups: clampInt_(map['SL groups'], 4),
    taGroups: clampInt_(map['TA groups'], 3),
    sector: { ta14: sector_(map['Sector TA 14:00']), ta19: sector_(map['Sector TA 19:00']) }
  };
}

// Tri-Alliance Clash start sector on the map: A, B or C (default B)
function sector_(v) {
  v = String(v || '').trim().toUpperCase();
  return ['A', 'B', 'C'].indexOf(v) >= 0 ? v : 'B';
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

function groupLetters_(ev, s) {
  var n = ev.indexOf('sl') === 0 ? s.slGroups : s.taGroups;
  return 'ABCDEFGHIJ'.slice(0, n).split('');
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
      hasPin: String(row[t.idx.pin]) !== '',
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
  return { ok: true, members: members, settings: { slGroups: s.slGroups, taGroups: s.taGroups, sector: s.sector, open: !s.password } };
}

/* ---------- player sign-up ---------- */

function signup_(req) {
  var t = table_();
  var r = findRow_(t, req.name);
  if (r < 0) return { ok: false, error: 'Player not found. Ask R4/R5 to add you.' };
  var name = String(t.values[r][t.idx.name]);
  var pin = String(req.pin || '');
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: 'PIN must be 4 digits.' };

  var failKey = 'fail:' + norm_(name);
  if (fails_(failKey) >= MAX_PIN_FAILS) {
    return { ok: false, error: 'Too many wrong PINs. Try again in 15 minutes or ask R4/R5.' };
  }

  validateSignup_(req.s || {});
  var stored = String(t.values[r][t.idx.pin]);
  var created = false;
  if (stored === '') {
    setCell_(t, r, 'pin', hash_(name, pin));
    created = true;
  } else if (stored !== hash_(name, pin)) {
    addFail_(failKey);
    return { ok: false, error: 'Wrong PIN.' };
  }
  clearFails_(failKey);

  applySignup_(t, r, req.s || {});
  setCell_(t, r, 'updated', stamp_());
  return { ok: true, created: created };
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

function admin_(req) {
  var s = settings_();
  if (fails_('fail:admin') >= MAX_ADMIN_FAILS) {
    return { ok: false, error: 'Too many wrong passwords. Try again in 15 minutes.' };
  }
  // empty password in Settings = open mode (no login needed, for testing)
  if (s.password && String(req.password || '') !== s.password) {
    addFail_('fail:admin');
    return { ok: false, error: 'Wrong R4/R5 password.' };
  }
  clearFails_('fail:admin');

  var t = table_();
  var op = req.op;

  if (op === 'check') return { ok: true };

  if (op === 'setSector') {
    var evS = oneOf_(req.ev, ['ta14', 'ta19']);
    var sec = oneOf_(String(req.sector || ''), ['A', 'B', 'C']);
    setSetting_(evS === 'ta14' ? 'Sector TA 14:00' : 'Sector TA 19:00', sec);
    return { ok: true };
  }

  if (op === 'setGroup') {
    var ev = oneOf_(req.ev, EVENTS);
    var r = mustRow_(t, req.name);
    var g = String(req.group || '');
    var isTA = ev.indexOf('ta') === 0;
    if (g && isTA && g !== 'CMD') throw new Error('Bad group');
    if (g && !isTA && groupLetters_(ev, s).indexOf(g) < 0) throw new Error('Bad group');
    if (g && String(t.values[r][t.idx[ev]]) !== 'Yes') throw new Error('Player is not signed up for this event');
    if (g === 'CMD') {
      // TriClash: max 2 Commanders, picked by R4/R5
      var cmds = 0;
      for (var c = 1; c < t.values.length; c++) {
        if (c !== r && String(t.values[c][t.idx['g_' + ev]]) === 'CMD') cmds++;
      }
      if (cmds >= 2) throw new Error('Max 2 Commanders. Remove one first.');
    }
    setCell_(t, r, 'g_' + ev, g);
    return { ok: true };
  }

  if (op === 'autoGroups') {
    var ev2 = oneOf_(req.ev, EVENTS);
    var letters = groupLetters_(ev2, s);
    var yes = [];
    for (var i = 1; i < t.values.length; i++) {
      if (String(t.values[i][t.idx[ev2]]) === 'Yes') yes.push(i);
    }
    yes.sort(function (a, b) {
      return num_(t.values[b][t.idx.mt]) - num_(t.values[a][t.idx.mt]);
    });
    // snake draft by Mystic Trial so groups are balanced: A B C D D C B A ...
    yes.forEach(function (row, k) {
      var round = Math.floor(k / letters.length), pos = k % letters.length;
      var letter = letters[round % 2 === 0 ? pos : letters.length - 1 - pos];
      setCell_(t, row, 'g_' + ev2, letter);
    });
    return { ok: true };
  }

  if (op === 'clearGroups') {
    var ev3 = oneOf_(req.ev, EVENTS);
    for (var j = 1; j < t.values.length; j++) {
      if (String(t.values[j][t.idx['g_' + ev3]]) !== '') setCell_(t, j, 'g_' + ev3, '');
    }
    return { ok: true };
  }

  if (op === 'setSignup') {
    var r2 = mustRow_(t, req.name);
    applySignup_(t, r2, req.s || {});
    setCell_(t, r2, 'updated', stamp_() + ' (R4/R5)');
    return { ok: true };
  }

  if (op === 'resetPin') {
    var r3 = mustRow_(t, req.name);
    setCell_(t, r3, 'pin', '');
    clearFails_('fail:' + norm_(t.values[r3][t.idx.name]));
    return { ok: true };
  }

  if (op === 'newWeek') {
    // clear all sign-ups and groups, keep players and PINs
    var keys = ['sl14', 'sl19', 'ta14', 'ta19', 'g_sl14', 'g_sl19', 'g_ta14', 'g_ta19', 'viking', 'vtroops', 'updated'];
    var n = t.values.length - 1;
    if (n > 0) {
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

  if (op === 'removePlayer') {
    var r4 = mustRow_(t, req.name);
    t.sh.deleteRow(r4 + 1);
    return { ok: true };
  }

  return { ok: false, error: 'Unknown tool' };
}

function mustRow_(t, name) {
  var r = findRow_(t, name);
  if (r < 0) throw new Error('Player not found: ' + name);
  return r;
}

function num_(v) { return Number(String(v == null ? '' : v).replace(/[^0-9.]/g, '')) || 0; }

/* ---------- security helpers ---------- */

function hash_(name, pin) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'haz745|' + norm_(name) + '|' + pin);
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
