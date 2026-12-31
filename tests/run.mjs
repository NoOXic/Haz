import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;

async function test(name, fn){
  try {
    await fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (err) {
    console.error('  ✗ ' + name);
    throw err;
  }
}

/* ---------- Minimal DOM & Canvas mock for ESM browser modules ---------- */
class MockEl {
  constructor(tag){
    this.tagName = String(tag || 'div').toUpperCase();
    this.attrs = {};
    this.children = [];
    this.parent = null;
    this.textContent = '';
    this.className = '';
    this.value = '';
    this.disabled = false;
    this.open = false;
    this.scrollTop = 0;
    this.listeners = {};
    this.width = 0;
    this.height = 0;
    this.classList = {
      _set: new Set(),
      toggle(c, force){
        if (force === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); }
        else if (force) this._set.add(c);
        else this._set.delete(c);
      },
      add(c){ this._set.add(c); },
      remove(c){ this._set.delete(c); },
      contains(c){ return this._set.has(c); }
    };
  }
  setAttribute(k, v){
    this.attrs[k] = String(v);
    if (k === 'id') this.id = String(v);
    if (k === 'value') this.value = String(v);
    if (k === 'open') this.open = true;
  }
  getAttribute(k){ return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  appendChild(c){
    if (c && typeof c === 'object') c.parent = this;
    this.children.push(c);
    return c;
  }
  removeChild(c){
    const i = this.children.indexOf(c);
    if (i >= 0) this.children.splice(i, 1);
  }
  get firstChild(){ return this.children[0] || null; }
  addEventListener(ev, fn){ (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  dispatch(ev, evtObj){
    (this.listeners[ev] || []).forEach(fn => fn.call(this, evtObj || { target: this }));
  }
  contains(n){
    let cur = n;
    while (cur){ if (cur === this) return true; cur = cur.parent; }
    return false;
  }
  blur(){ if (globalThis.document.activeElement === this) globalThis.document.activeElement = null; }
  focus(){ globalThis.document.activeElement = this; }
  scrollIntoView(){}
  remove(){ if (this.parent) this.parent.removeChild(this); }
  click(){ this.dispatch('click'); }
  querySelectorAll(){ return []; }
  getContext(){
    return {
      fillStyle: '', strokeStyle: '', lineWidth: 1, lineJoin: '', font: '', textAlign: 'left',
      fillRect(){}, strokeRect(){}, beginPath(){}, moveTo(){}, lineTo(){}, arcTo(){}, arc(){}, quadraticCurveTo(){},
      closePath(){}, fill(){}, stroke(){}, save(){}, restore(){}, clip(){}, translate(){}, scale(){},
      drawImage(){}, fillText(){},
      measureText(s){ return { width: String(s || '').length * 10 }; }
    };
  }
  toBlob(cb){ cb(new Blob(['png'], { type: 'image/png' })); }
  toDataURL(){ return 'data:image/png;base64,AAAA'; }
}

function findAll(root, pred, out = []){
  if (!root || typeof root !== 'object') return out;
  if (pred(root)) out.push(root);
  (root.children || []).forEach(c => findAll(c, pred, out));
  return out;
}

const domIds = {};
function resetDom(ids = []){
  Object.keys(domIds).forEach(k => delete domIds[k]);
  ids.forEach(id => { const n = new MockEl('div'); n.id = id; domIds[id] = n; });
  globalThis.document.activeElement = null;
}

globalThis.document = {
  getElementById: id => domIds[id] || null,
  createElement: tag => new MockEl(tag),
  createElementNS: (_ns, tag) => new MockEl(tag),
  createTextNode: s => ({ text: String(s) }),
  querySelectorAll: () => [],
  body: new MockEl('body'),
  documentElement: { getAttribute: () => '' },
  activeElement: null,
  hidden: false
};
globalThis.window = globalThis;
globalThis.location = { origin: 'https://nooxic.github.io', pathname: '/Haz/', search: '', href: 'https://nooxic.github.io/Haz/' };
const lsMap = {};
globalThis.localStorage = {
  getItem: k => Object.prototype.hasOwnProperty.call(lsMap, k) ? lsMap[k] : null,
  setItem: (k, v) => { lsMap[k] = String(v); },
  removeItem: k => { delete lsMap[k]; }
};
globalThis.sessionStorage = {
  getItem: () => null, setItem(){}, removeItem(){}
};
globalThis.URL = Object.assign(globalThis.URL || {}, {
  createObjectURL: () => 'blob:mock',
  revokeObjectURL: () => {}
});

/* ---------- 1. Syntax & Static Regression Checks ---------- */
console.log('\n1. Syntax & static regression checks');

await test('node --check passes on all js/*.js and sw.js', () => {
  const jsFiles = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => path.join(ROOT, 'js', f));
  jsFiles.push(path.join(ROOT, 'sw.js'));
  jsFiles.forEach(f => execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }));
});

await test('no el("details", { ..., open: boolean }) bug across js/*.js', () => {
  const jsDir = path.join(ROOT, 'js');
  fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).forEach(f => {
    const src = fs.readFileSync(path.join(jsDir, f), 'utf8');
    assert.ok(!/el\(\s*['"]details['"][^)]*open\s*:\s*(?:!!|false\b|true\b)/.test(src),
      'Boolean open attribute on <details> found in js/' + f + ' — use `open: cond ? \'\' : null`');
  });
});

await test('renderKvkAdmin and renderSlAdmin both guard with isEditing', () => {
  const kvkSrc = fs.readFileSync(path.join(ROOT, 'js', 'kvk.js'), 'utf8');
  const slSrc = fs.readFileSync(path.join(ROOT, 'js', 'sl.js'), 'utf8');
  assert.match(kvkSrc, /export function renderKvkAdmin[\s\S]{0,200}isEditing\(box\)/);
  assert.match(slSrc, /export function renderSlAdmin[\s\S]{0,200}isEditing\(box\)/);
});

/* ---------- 2. Code.gs VM Backend Tests ---------- */
console.log('\n2. Code.gs VM tests');

function makeCodeGsSandbox(sheetData){
  const sheets = {};
  function makeSheet(name, rows){
    const grid = rows.map(r => r.slice());
    return {
      _grid: grid,
      getName: () => name,
      getLastRow: () => grid.length,
      getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
      getDataRange: () => ({ getValues: () => grid.map(r => r.slice()) }),
      appendRow(r){ grid.push(r.slice()); },
      deleteRow(row){ grid.splice(row - 1, 1); },
      hideSheet(){},
      getRange(row, col, numRows = 1, numCols = 1){
        return {
          setValue(v){
            for (let i = 0; i < numRows; i++){
              while (grid.length < row + i) grid.push([]);
              for (let j = 0; j < numCols; j++){
                while (grid[row - 1 + i].length < col + j) grid[row - 1 + i].push('');
                grid[row - 1 + i][col - 1 + j] = v;
              }
            }
          },
          clearContent(){ this.setValue(''); },
          setValues(vals){
            for (let i = 0; i < numRows; i++){
              while (grid.length < row + i) grid.push([]);
              for (let j = 0; j < numCols; j++){
                while (grid[row - 1 + i].length < col + j) grid[row - 1 + i].push('');
                grid[row - 1 + i][col - 1 + j] = vals[i][j];
              }
            }
          },
          setNumberFormat(){ return this; }
        };
      }
    };
  }
  Object.keys(sheetData).forEach(k => { sheets[k] = makeSheet(k, sheetData[k]); });

  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet(n){ sheets[n] = makeSheet(n, []); return sheets[n]; }
  };
  const props = { ADMIN_PASS: 'secret' };
  const cache = {};
  const fetches = [];
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null,
        getProperties: () => Object.assign({}, props),
        setProperty: (k, v) => { props[k] = String(v); },
        deleteProperty: k => { delete props[k]; }
      })
    },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = String(v); }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock(){}, releaseLock(){} }) },
    UrlFetchApp: {
      fetch(url, opts){
        fetches.push({ url, opts });
        return { getResponseCode: () => 204, getContentText: () => '' };
      }
    },
    Utilities: {
      formatDate: (d, _tz, fmt) => fmt.indexOf('HH') >= 0 ? '2026-12-21 12:00' : '2026-12-21',
      computeDigest: () => [1, 2, 3],
      base64Decode: s => Buffer.from(String(s || ''), 'base64'),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' }
    },
    ContentService: {
      createTextOutput: s => ({ setMimeType: () => ({ _text: s }) }),
      MimeType: { JSON: 'JSON' }
    },
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'Code.gs'), 'utf8'), ctx);
  return { ctx, sheets, props, fetches };
}

const ROSTER_HDR = [
  'Governor', 'Rank', 'Power', 'TC', 'Mystic Trial', 'Governor ID', 'PIN',
  'SL 14:00', 'SL 19:00', 'TA 14:00', 'TA 19:00', 'Viking', 'Viking troops',
  'Group SL 14:00', 'Group SL 19:00', 'Group TA 14:00', 'Group TA 19:00', 'Updated'
];

await test('Code.gs kvkRows_, kvkSet (role + avail + auto-header K1), and kvkReset', () => {
  const { ctx, sheets } = makeCodeGsSandbox({
    Roster: [
      ROSTER_HDR,
      ['Alice', 'R4', 100000000, 'TG8', 1500, '1001', '', '', '', 'Yes', '', '', '', '', '', '', '', ''],
      ['Bob',   'R3',  80000000, 'TG7', 1300, '1002', '', '', '', '',    '', '', '', '', '', '', '', '']
    ],
    Settings: [['Key', 'Value']],
    KvK: [
      // Legacy 10-column header (missing Availability col 11)
      ['Governor ID', 'Governor', 'Infantry', 'Cavalry', 'Archers', 'Arena heroes', 'MightPulse updated', 'Joiner heroes', 'Joiners updated', 'Lead role'],
      ['1001', 'Alice', 'T11 TG8', 'T11 TG8', 'T11 TG8', '[]', '2026-12-21', '{}', '2026-12-21', '']
    ]
  });

  // Safe read on legacy 10-col sheet
  const rows0 = ctx.kvkRows_();
  assert.equal(rows0.length, 1);
  assert.equal(rows0[0].avail, '');

  // Save role + avail -> auto-creates K1 header 'Availability'
  const r1 = ctx.admin_({ op: 'kvkSet', pass: 'secret', name: 'Alice', role: 'ATK1', avail: 'Full' });
  assert.equal(r1.ok, true);
  assert.equal(sheets.KvK._grid[0][10], 'Availability');
  assert.equal(sheets.KvK._grid[1][9], 'ATK1');
  assert.equal(sheets.KvK._grid[1][10], 'Full');

  // Invalid avail rejected
  assert.throws(() => ctx.admin_({ op: 'kvkSet', pass: 'secret', name: 'Alice', avail: 'Maybe' }), /Bad value/);

  // kvkReset clears role & avail while preserving troops
  const rReset = ctx.admin_({ op: 'kvkReset', pass: 'secret' });
  assert.equal(rReset.ok, true);
  assert.equal(sheets.KvK._grid[1][2], 'T11 TG8');
  assert.equal(sheets.KvK._grid[1][9], '');
  assert.equal(sheets.KvK._grid[1][10], '');
});

await test('Code.gs saveReview stores ISO date as text and bearSet blocks duplicate hits', () => {
  const { ctx, sheets } = makeCodeGsSandbox({
    Roster: [
      ROSTER_HDR,
      ['Alice', 'R4', 100000000, 'TG8', 1500, '1001', '', '', '', '', '', '', '', '', '', '', '', '']
    ],
    Settings: [['Key', 'Value']],
    Bear: [
      ['Governor ID', 'Governor', 'Session', 'TG', 'Pinned slot', 'Placed slot', 'Updated', 'Damage 1', 'Damage 2', 'Damage 3'],
      ['1001', 'Alice', '14', 8, '', '', '2026-12-21', '2026-12-21|800000000,750000000', '', '']
    ]
  });

  // Duplicate Bear hits should not shift history
  const rb = ctx.admin_({ op: 'bearSet', pass: 'secret', name: 'Alice', pref: '19', dmg: [800000000, 750000000] });
  assert.equal(rb.ok, true);
  assert.equal(sheets.Bear._grid[1][2], '19');
  assert.equal(sheets.Bear._grid[1][8], '', 'Duplicate Bear damage must not be duplicated into Damage 2');

  // saveReview prefixes date with apostrophe to stop Google Sheets auto-date formatting
  const rv = ctx.admin_({ op: 'saveReview', pass: 'secret', ev: 'sl14', sector: 'Blue', date: '2026-12-21', place: 1, temple: true, taken: 'SHRINE', lost: '', note: 'Clean win' });
  assert.equal(rv.ok, true);
  assert.equal(sheets.Reviews._grid[1][0], "'2026-12-21");
});

/* ---------- 3. Frontend Module Tests ---------- */
console.log('\n3. Frontend modules (kvk, sl, ta, bear, admin)');

const { state, hooks } = await import('../js/state.js');
const { kvkPlan, kvkHomeNode, kvkPlanText, exportKvkPng, renderKvk, renderKvkAdmin } = await import('../js/kvk.js');
const { slPlan, slChecks, renderSlAdmin } = await import('../js/sl.js');
const { SL_TEAMS } = await import('../js/sl-data.js');
const { taPlan, roleOf, membersOf, mapSvg, fullOrder, rosterRows, planChecks, orderText } = await import('../js/ta.js');
const { TA_GROUPS, MAP_ADJ, mapResolve } = await import('../js/data.js');
const { bearPlan, bearStats } = await import('../js/bear.js');
const { rosterAudit, rosterAuditText, renderRosterAudit } = await import('../js/admin.js');
const { matchDiscordNames, pasteListBox } = await import('../js/paste.js');
const { battleScores } = await import('../js/score.js');

function resetState(){
  state.members = [];
  state.kvk = [];
  state.bear = [];
  state.reviews = [];
  state.settings = { sector: { ta14: 'A', ta19: 'B' }, slSpawn: { sl14: 'Blue', sl19: 'Red' }, kvk: {} };
  state.admPass = 'secret';
  state.kvkSort = 'best';
  state.kvkFilter = 'all';
  state.kvkWindow = 'all';
  state.kvkQ = '';
  state.kvkHeroesOpen = false;
  state.admSlEv = 'sl14';
  state.admSlWhoOpen = false;
  state.admSlRvOpen = false;
  state.auditTab = '';
  hooks.renderAll = () => {};
}

await test('kvkPlan handles Full/Start/End shifts, leadAway, pins, and kvkHomeNode', () => {
  resetState();
  state.members = [
    { name: 'Lead1', gid: '1', rank: 'R5', power: 200e6, s: {}, g: {} },
    { name: 'FullJ', gid: '2', rank: 'R4', power: 150e6, s: {}, g: {} },
    { name: 'StartJ', gid: '3', rank: 'R3', power: 160e6, s: {}, g: {} },
    { name: 'EndJ', gid: '4', rank: 'R3', power: 170e6, s: {}, g: {} },
    { name: 'SkipMe', gid: '5', rank: 'R3', power: 180e6, s: {}, g: {} }
  ];
  state.kvk = [
    { gid: '1', name: 'Lead1', inf: 'T11 TG8', cav: 'T11 TG8', arc: 'T11 TG8', joiners: {}, role: 'ATK', avail: 'Start' },
    { gid: '2', name: 'FullJ', inf: 'T11 TG7', cav: 'T11 TG7', arc: 'T11 TG7', joiners: { Chenko: { s: 5, k: 5 } }, role: '', avail: 'Full' },
    { gid: '3', name: 'StartJ', inf: 'T11 TG7', cav: 'T11 TG7', arc: 'T11 TG7', joiners: { Chenko: { s: 5, k: 5 } }, role: '', avail: 'Start' },
    { gid: '4', name: 'EndJ', inf: 'T11 TG7', cav: 'T11 TG7', arc: 'T11 TG7', joiners: { Chenko: { s: 5, k: 5 } }, role: '', avail: 'End' },
    { gid: '5', name: 'SkipMe', inf: 'T11 TG8', cav: 'T11 TG8', arc: 'T11 TG8', joiners: { Amane: { s: 5, k: 5 } }, role: 'OFF', avail: 'Full' }
  ];

  const pAll = kvkPlan('all');
  assert.equal(pAll.ATK.length, 1);
  assert.equal(pAll.ATK[0].slots[0].who.name, 'FullJ', 'Full-battle player must win equal-skill tie in All');
  assert.ok(!pAll.placed.SkipMe, 'OFF player must never be placed');

  const pStart = kvkPlan('start');
  const startNames = pStart.ATK[0].slots.filter(s => s.who).map(s => s.who.name);
  assert.ok(!startNames.includes('EndJ'), 'End-only player must be excluded from Start shift');
  assert.equal(pStart.ATK[0].leadAway, false);

  const pEnd = kvkPlan('end');
  const endNames = pEnd.ATK[0].slots.filter(s => s.who).map(s => s.who.name);
  assert.ok(!endNames.includes('StartJ'), 'Start-only player must be excluded from End shift');
  assert.equal(pEnd.ATK[0].leadAway, true, 'Start-only leader must be flagged leadAway in End shift');

  // StartJ lost the 2nd Chenko slot in All to higher-power EndJ, so kvkHomeNode finds their Start shift slot
  const cardStart = kvkHomeNode(state.members[2], (...args) => args);
  assert.ok(cardStart, 'Start-only player placed in Start shift should get an Orders card');
  assert.ok(cardStart[5].some(l => l.includes('Start shift')), 'Orders card should mention Start shift');

  const cardEnd = kvkHomeNode(state.members[3], (...args) => args);
  assert.ok(cardEnd && cardEnd[5].some(l => l.includes('End only')), 'Orders card should show End only availability');

  const txt = kvkPlanText(pEnd);
  assert.match(txt, /End shift/);
});

await test('renderKvkAdmin optimistic toggle, isEditing protection, closed <details>, and exportKvkPng', async () => {
  resetState();
  resetDom(['kvkAdmin', 'kvkMe', 'kvkRallies', 'kvkFormBox', 'kfName', 'kfHeroes']);
  state.members = [
    { name: 'Lead1', gid: '1', rank: 'R5', power: 200e6, s: {}, g: {} },
    { name: 'Alice', gid: '2', rank: 'R4', power: 150e6, s: {}, g: {} }
  ];
  state.kvk = [
    { gid: '1', name: 'Lead1', inf: 'T11 TG8', cav: 'T11 TG8', arc: 'T11 TG8', joiners: {}, role: 'ATK', avail: 'Full' },
    { gid: '2', name: 'Alice', inf: 'T11 TG7', cav: 'T11 TG7', arc: 'T11 TG7', joiners: { Chenko: { s: 5, k: 5 } }, role: '', avail: '' }
  ];

  // Mock fetch to reject so we can test optimistic update + rollback
  let rejectFetch;
  const origFetch = globalThis.fetch;
  globalThis.fetch = () => new Promise((_res, rej) => { rejectFetch = rej; });
  try {
    renderKvkAdmin();
    const box = domIds.kvkAdmin;
    const det = findAll(box, n => n.tagName === 'DETAILS')[0];
    assert.ok(det && !('open' in det.attrs), 'Heroes in HAZ <details> must be closed without open attr');

    // isEditing protects active search input
    const qInp = findAll(box, n => n.tagName === 'INPUT')[0];
    globalThis.document.activeElement = qInp;
    const firstBefore = box.children[0];
    renderKvkAdmin();
    assert.equal(box.children[0], firstBefore, 'renderKvkAdmin must not clobber active input');
    globalThis.document.activeElement = null;

    // Compact 1-row-per-player: details are collapsed by default until tapped, troop badge shows .txt (never [object Object])
    assert.equal(findAll(box, n => n.className === 'kvk-det').length, 0, 'KvK roster rows must start collapsed (1 line per player)');
    const tBadges = findAll(box, n => n.className && n.className.includes('tchip')).map(n => n.textContent);
    assert.ok(tBadges.some(t => /T11 TG8/.test(t)) && tBadges.some(t => /T11 TG7/.test(t)), 'KvK compact troop badges must display .txt strings');
    assert.ok(!tBadges.some(t => /\[object/i.test(t)), 'KvK troop badge must never render [object Object]');
    const aliceBtn = findAll(box, n => n.className === 'kvk-main').find(b => findAll(b, x => x.textContent === 'Alice').length);
    assert.ok(aliceBtn, 'Expected compact 1-line row for Alice');
    aliceBtn.click();
    assert.equal(findAll(box, n => n.className === 'kvk-det').length, 1, 'Tapping Alice row must expand her details');

    // Optimistic click on Alice's "Start" availability pill
    const startBtn = findAll(box, n => n.tagName === 'BUTTON' && n.textContent === 'Start' && (n.attrs.style || '').includes('min-height:26px'))[0];
    assert.ok(startBtn, 'Expected Start pill inside expanded Alice details');
    startBtn.click();
    assert.equal(state.kvk[1].avail, 'Start', 'Availability must update optimistically before network finishes');

    // Network error rolls back cleanly
    rejectFetch(new Error('offline'));
    await new Promise(r => setTimeout(r, 10));
    assert.equal(state.kvk[1].avail, '', 'Failed network request must roll back optimistic change');
  } finally {
    globalThis.fetch = origFetch;
  }

  // Player-facing renderKvk: regular player sees shift switcher but NOT Export PNG
  lsMap.haz_find = 'Alice';
  state.admPass = null;
  state.kvkWindow = 'end';
  state.kvkViewWindow = 'all';
  renderKvk();
  const playerBtns = findAll(domIds.kvkRallies, n => n.tagName === 'BUTTON').map(b => b.textContent);
  assert.ok(playerBtns.includes('Start') && playerBtns.includes('End'), 'Player KvK view should have Start/End switcher');
  assert.ok(!playerBtns.includes('Export KvK plan (PNG)'), 'Regular players must NOT see Export KvK plan (PNG)');
  assert.equal(state.kvkWindow, 'end', 'Public KvK render must not overwrite R4/R5 kvkWindow');

  // Clicking Start on public KvK tab updates only kvkViewWindow, leaving R4/R5 kvkWindow untouched
  const pubStartBtn = findAll(domIds.kvkRallies, n => n.tagName === 'BUTTON' && n.textContent === 'Start')[0];
  pubStartBtn.click();
  assert.equal(state.kvkViewWindow, 'start');
  assert.equal(state.kvkWindow, 'end');

  // R4/R5 sees Export KvK plan (PNG) on KvK tab
  state.admPass = 'secret';
  renderKvk();
  const admBtns = findAll(domIds.kvkRallies, n => n.tagName === 'BUTTON').map(b => b.textContent);
  assert.ok(admBtns.includes('Export KvK plan (PNG)'), 'R4/R5 should see Export KvK plan (PNG)');

  // exportKvkPng executes without throwing
  exportKvkPng(kvkPlan('all'));
});

await test('slPlan, RAID Phase 1 route sanity, and renderSlAdmin isEditing + closed <details>', () => {
  resetState();
  resetDom(['slAdmin']);
  // Regression check: RAID Phase 1 goes SPAWN -> Abbey -> Sanctum (never 2 Abbeys)
  for (const sp of ['Blue', 'Red']){
    const p1 = SL_TEAMS.RAID.routes[sp][1];
    assert.equal(p1.length, 3, 'RAID Phase 1 route for ' + sp + ' must have 3 waypoints');
    assert.match(p1[1], /^ABBEY_/);
    assert.match(p1[2], /^SANCTUM_/);
  }

  // 34 players signed up -> 30 fighting + 4 subs
  for (let i = 1; i <= 34; i++){
    state.members.push({
      name: 'P' + i, gid: String(i), rank: 'R3', power: (100 - i) * 1e6,
      s: { sl14: 'Yes' }, g: i === 1 ? { sl14: 'CORE_M' } : {}
    });
  }
  const p = slPlan('sl14');
  assert.equal(p.fighting, 30);
  assert.equal(p.subs.length, 4);
  assert.equal(p.teams.CORE.mains[0].name, 'P1', 'Pinned CORE_M must lead CORE');
  assert.ok(slChecks('sl14', p).length > 0);

  renderSlAdmin();
  const dets = findAll(domIds.slAdmin, n => n.tagName === 'DETAILS');
  assert.equal(dets.length, 2, 'SL admin should have 2 collapsible steps (1. Roster and 3. After battle)');
  dets.forEach(d => assert.ok(!('open' in d.attrs), 'SL <details> cards must be closed by default'));

  // isEditing guard on SL search input
  const inp = findAll(domIds.slAdmin, n => n.tagName === 'INPUT' && n.attrs.type === 'search')[0];
  globalThis.document.activeElement = inp;
  const before = domIds.slAdmin.children[0];
  renderSlAdmin();
  assert.equal(domIds.slAdmin.children[0], before, 'renderSlAdmin must preserve active search input');
});

await test('taPlan adaptive modes: compact (≤20), mid (21–27), full (28+), pins, and UP/LO routes', () => {
  const mkMembers = (n, pins = {}) => {
    const out = [];
    for (let i = 1; i <= n; i++){
      const name = 'T' + i;
      out.push({
        name, gid: String(i), rank: 'R3', power: (100 - i) * 1e6, mt: 2000 - i * 10, mtSort: 2000 - i * 10,
        s: { ta14: 'Yes' }, g: pins[name] ? { ta14: pins[name] } : {}
      });
    }
    return out;
  };

  // Every route step in TA_GROUPS (including UP and LO) must follow valid map edges across A/B/C
  for (const home of ['A', 'B', 'C']){
    for (const key of Object.keys(TA_GROUPS)){
      for (const ph of [2, 3, 4]){
        const ids = TA_GROUPS[key].routes[ph].map(c => mapResolve(c, home));
        for (let i = 1; i < ids.length; i++){
          assert.ok((MAP_ADJ[ids[i - 1]] || []).includes(ids[i]),
            `Invalid map edge ${ids[i - 1]} -> ${ids[i]} in ${key} ph${ph} (sector ${home})`);
        }
      }
    }
  }

  // 1) Compact mode: 16 players (1 CMD + 15 fighters) + stray SF pin -> 4 groups L1/L2/UP/LO sized 4/4/4/3, zero SF/RT
  resetState();
  state.members = mkMembers(16, { T1: 'CMD', T10: 'L4M', T12: 'L3M', T15: 'SF' });
  const c16 = taPlan('ta14');
  assert.equal(c16.mode, 'compact');
  assert.equal(c16.fighting, 16);
  assert.deepEqual(c16.lanes.map(l => l.key), ['L1', 'L2', 'UP', 'LO']);
  assert.deepEqual(c16.lanes.map(l => 1 + l.sup.length), [4, 4, 4, 3]);
  assert.equal(c16.lanes.find(l => l.key === 'UP').main.name, 'T10', 'L4M pin must become UP Main in compact mode');
  assert.equal(c16.lanes.find(l => l.key === 'LO').main.name, 'T12', 'L3M pin must become LO Main in compact mode');
  assert.equal(c16.force.length, 0, 'Stray SF pin in compact mode must not create a 1-player SF group');
  assert.equal(c16.rt1.length, 0);
  assert.equal(c16.rt2.length, 0);
  assert.deepEqual(c16.activeKeys, ['L1', 'L2', 'UP', 'LO']);
  assert.equal(roleOf('ta14', 'T10').key, 'UP');
  assert.equal(membersOf(c16, 'UP').length, 4);
  assert.ok(planChecks('ta14', c16).some(x => x[0] === 'ok' && x[1] === 'Plan looks complete.'), '1 CMD should pass compact planChecks');
  assert.match(fullOrder('ta14'), /20:00 UP:/);
  assert.ok(!fullOrder('ta14').includes('RT1:'), 'Compact fullOrder must hide RT1');
  assert.ok(!orderText('CMD', 2, 'A', 'compact').includes('Special Force'), 'Compact CMD ph2 must not mention SF');
  assert.ok(!orderText('CMD', 3, 'A', 'compact').includes('RT1') && !orderText('CMD', 3, 'A', 'compact').includes('Lane 4'), 'Compact CMD ph3 must not mention RT or Lane 4');
  assert.ok(!orderText('L1', 2, 'A', 'compact').includes('SF'), 'Compact L1 ph2 must not mention SF');
  assert.ok(!orderText('L2', 2, 'A', 'compact').includes('SF'), 'Compact L2 ph2 must not mention SF');
  assert.deepEqual(rosterRows(c16, 'A').map(r => r.key), ['L1', 'L2', 'UP', 'LO', 'CMD']);
  const svgCompact = mapSvg('ta14', c16.activeKeys, 2);
  assert.match(svgCompact, /data-g="UP"/);
  assert.match(svgCompact, /data-g="LO"/);

  // 2) Mid mode: 23 players (2 CMD + 21 fighters) + stray RT1 pin -> 6 lanes 3/3/3/2/2/2 + SF 6, zero RT
  resetState();
  state.members = mkMembers(23, { T1: 'CMD', T2: 'CMD', T20: 'RT1' });
  const m23 = taPlan('ta14');
  assert.equal(m23.mode, 'mid');
  assert.equal(m23.fighting, 23);
  assert.deepEqual(m23.lanes.map(l => l.key), ['L1', 'L2', 'L3', 'L4', 'L5', 'L6']);
  assert.deepEqual(m23.lanes.map(l => 1 + l.sup.length), [3, 3, 3, 2, 2, 2]);
  assert.equal(m23.force.length, 6);
  assert.ok(m23.force.some(m => m.name === 'T20'), 'Stray RT1 pin in mid mode should fold into SF');
  assert.equal(m23.rt1.length, 0, 'Stray RT1 pin in mid mode must not create a 1-player RT1 group');
  assert.equal(m23.rt2.length, 0);
  assert.deepEqual(m23.activeKeys, ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'SF']);
  assert.ok(!fullOrder('ta14').includes('RT1:'), 'Mid fullOrder must hide RT1');
  assert.ok(!orderText('CMD', 3, 'A', 'mid').includes('RT1'), 'Mid CMD ph3 must not mention RT1/RT2');

  // 3) Mid mode upper edge: 29 players (2 CMD + 27 fighters) -> 6 lanes 3/3/3/3/3/3 + SF 9, still no RT
  resetState();
  state.members = mkMembers(29, { T1: 'CMD', T2: 'CMD' });
  const m29 = taPlan('ta14');
  assert.equal(m29.mode, 'mid');
  assert.deepEqual(m29.lanes.map(l => 1 + l.sup.length), [3, 3, 3, 3, 3, 3]);
  assert.equal(m29.force.length, 9);
  assert.equal(m29.rt1.length, 0);
  assert.equal(m29.rt2.length, 0);

  // 4) Full mode threshold: 30 players (2 CMD + 28 fighters) -> 6 lanes 3 each + SF 6 + RT1 2 + RT2 2
  resetState();
  state.members = mkMembers(30, { T1: 'CMD', T2: 'CMD' });
  const f30 = taPlan('ta14');
  assert.equal(f30.mode, 'full');
  assert.deepEqual(f30.lanes.map(l => 1 + l.sup.length), [3, 3, 3, 3, 3, 3]);
  assert.equal(f30.force.length, 6);
  assert.equal(f30.rt1.length, 2);
  assert.equal(f30.rt2.length, 2);
  assert.deepEqual(f30.activeKeys, ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'SF', 'RT1', 'RT2']);

  // 5) Full mode with overflow subs (32 players, 1 CMD -> 30 fighting + 2 subs)
  resetState();
  state.members = mkMembers(32, { T1: 'CMD' });
  const tp = taPlan('ta14');
  assert.equal(tp.mode, 'full');
  assert.equal(tp.fighting, 30);
  assert.equal(tp.subs.length, 2);
  assert.equal(tp.cmd[0].name, 'T1');
});

await test('Troop levels: SL uses Power + MT + troops, TA only breaks close MT, missing troops are not zero', () => {
  resetState();
  const add = (name, power, mt, troops) => {
    const gid = String(state.members.length + 1);
    state.members.push({ name, gid, rank: 'R3', power: power * 1e6, mt, mtSort: mt, s: { sl14: 'Yes', ta14: 'Yes' }, g: {} });
    state.kvk.push({ gid, name, inf: troops[0], cav: troops[1], arc: troops[2], heroes: [], joiners: {} });
  };
  const T10 = ['T10', 'T10', 'T10'], T11 = ['T11 TG8', 'T11 TG8', 'T11 TG8'], none = ['', '', ''];
  add('MorePower', 500, 1970, T10);
  add('MoreMt',    420, 2186, ['T11 TG8', 'T11 TG8', 'T10']);
  add('CloseT11',  450, 1900, T11);
  add('FarT11',    450, 1800, T11);
  add('Unknown',   450, 1890, none);
  add('Filler1',   430, 1750, T10);

  const ta = battleScores('ta'), get = n => ta.get(state.members.find(m => m.name === n));
  assert.equal(get('MorePower').troops, 0);
  assert.equal(get('MoreMt').troops, 67);
  assert.equal(get('CloseT11').troops, 100);
  assert.ok(get('Unknown').guess && get('Unknown').troops > 0, 'missing troops must be guessed, not zero');
  assert.ok(get('CloseT11').score > get('MorePower').score, 'MT within 100: troops decide');
  assert.ok(get('FarT11').score < get('MorePower').score, 'MT gap over 100: MT decides');

  const p = slPlan('sl14');
  assert.equal(p.teams.CORE.mains[0].name, 'MoreMt', 'SL must rank better MT + troops above raw Power');
  assert.ok(slChecks('sl14', p).some(x => /No troop levels for Unknown/.test(x[1])));
  assert.ok(planChecks('ta14', taPlan('ta14')).some(x => /No troop levels for Unknown/.test(x[1])));

  // Future TG > 8 stays capped at TROOP_MAX (100)
  add('FutureTg', 450, 1900, ['T11 TG10', 'T11 TG10', 'T11 TG10']);
  assert.equal(battleScores('ta').get(state.members.find(m => m.name === 'FutureTg')).troops, 100);

  // SL checks warn on missing MT, and renderSlAdmin displays MT in team rows
  add('NoMtGuy', 440, 0, T10);
  state.members.find(m => m.name === 'NoMtGuy').mtEst = true;
  state.members.find(m => m.name === 'NoMtGuy').mtSort = 1800;
  const p2 = slPlan('sl14');
  assert.ok(slChecks('sl14', p2).some(x => /No Mystic Trial for NoMtGuy \(~1800\)/.test(x[1])));
  state.admPass = 'ok';
  renderSlAdmin(true);
  const allStatTxt = [];
  const walk = n => { if (!n) return; if (n.className === 'stat') allStatTxt.push(n.textContent); (n.children || []).forEach(walk); };
  walk(domIds.slAdmin);
  assert.ok(allStatTxt.some(t => /MT 2186/.test(t)), 'SL team rows must display MT alongside Power');

  // No KvK data at all: TA order stays pure MT, no misleading "guessed" warning
  state.kvk = [];
  const taEmpty = taPlan('ta14');
  assert.equal(taEmpty.lanes[0].main.name, 'MoreMt');
  assert.ok([...battleScores('ta').values()].every(x => x.troops === 0 && !x.guess));
  assert.ok(!planChecks('ta14', taEmpty).some(x => /No troop levels/.test(x[1])));
  assert.ok(!slChecks('sl14', slPlan('sl14')).some(x => /No troop levels/.test(x[1])));
});

await test('bearPlan places sessions and bearStats computes stale (>30d) and damage trend %', () => {
  resetState();
  state.members = [
    { name: 'Fresh14', gid: '1', rank: 'R4', power: 100e6, mt: 1500, mtSort: 1500, s: {}, g: {} },
    { name: 'Stale19', gid: '2', rank: 'R3', power: 90e6, mt: 1400, mtSort: 1400, s: {}, g: {} }
  ];
  const today = new Date().toISOString().slice(0, 10);
  state.bear = [
    { gid: '1', name: 'Fresh14', pref: '14', tg: 8, pin: 0, placed: 0, d: [today + '|1200000000', '2026-12-18|1000000000'], updated: today },
    { gid: '2', name: 'Stale19', pref: '19', tg: 7, pin: 0, placed: 0, d: ['2026-01-01|700000000'], updated: '2026-01-01' }
  ];
  const bp = bearPlan();
  assert.ok(bp.placed.Fresh14 > 0, 'Fresh14 must be placed on Bear grid');
  assert.ok(bp.placed.Stale19 > 0, 'Stale19 must be placed on Bear grid');
  assert.equal(bearStats(state.members[0]).stale, false);
  assert.equal(bearStats(state.members[0]).trend, 20, '1.2B vs 1.0B should give +20% trend');
  assert.equal(bearStats(state.members[1]).stale, true);
  assert.equal(bearStats(state.members[1]).trend, null, 'Single Bear entry should have null trend');
});

await test('rosterAudit flags noMp, staleBear, noJoiners, noMt and renders Attention needed card', () => {
  resetState();
  resetDom(['admAudit']);
  const today = new Date().toISOString().slice(0, 10);
  state.members = [
    { name: 'CleanOne', gid: '1', rank: 'R5', power: 200e6, mt: 1800, mtSort: 1800, s: {}, g: {} },
    { name: 'GhostMP',  gid: '2', rank: 'R3', power: 100e6, mt: 0,    mtSort: 0,    s: {}, g: {} },
    { name: 'OldBear',  gid: '3', rank: 'R3', power: 120e6, mt: 1400, mtSort: 1400, s: {}, g: {} }
  ];
  state.kvk = [
    { gid: '1', name: 'CleanOne', inf: 'T11 TG8', cav: 'T11 TG8', arc: 'T11 TG8', joiners: { Chenko: { s: 5, k: 5 } }, role: '', avail: '' },
    { gid: '3', name: 'OldBear',  inf: 'T11 TG7', cav: 'T11 TG7', arc: 'T11 TG7', joiners: {}, role: '', avail: '' }
  ];
  state.bear = [
    { gid: '1', name: 'CleanOne', pref: '14', tg: 8, d: [today + '|900000000'], updated: today },
    { gid: '3', name: 'OldBear',  pref: '14', tg: 7, d: ['2026-01-01|500000000'], updated: '2026-01-01' }
  ];

  const au = rosterAudit();
  assert.deepEqual(au.noMp.map(m => m.name), ['GhostMP']);
  assert.deepEqual(au.staleBear.map(x => x.m.name), ['OldBear']);
  assert.deepEqual(au.noJoiners.map(m => m.name), ['OldBear', 'GhostMP']);
  assert.deepEqual(au.noMt.map(m => m.name), ['GhostMP']);
  assert.equal(au.total, 2);

  const txt = rosterAuditText(au);
  assert.match(txt, /GhostMP/);
  assert.match(txt, /OldBear/);

  renderRosterAudit(() => {});
  const det = findAll(domIds.admAudit, n => n.tagName === 'DETAILS')[0];
  assert.ok(det && !('open' in det.attrs), 'Attention needed should be collapsed by default');
  const sum = findAll(det, n => n.tagName === 'SUMMARY')[0];
  const sumText = findAll(sum, n => true).map(n => n.textContent || n.text || '').join(' ');
  assert.match(sumText, /Attention needed \(2\)/);
});

await test('matchDiscordNames and pasteListBox handle tags, mentions, stylized names, and typos', async () => {
  const members = [
    { name: 'BΞAT 69', gid: '1' },
    { name: 'Marrowgar', gid: '2' },
    { name: 'Edgar', gid: '3' },
    { name: 'NoOX', gid: '4' }
  ];
  const raw = [
    '1. @[HAZ] Beat 69 (Full)',
    '✅ Marrowgar — 140M',
    'edgr',
    'NoOX, NoOX',
    'UnknownGhost999'
  ].join('\n');
  const res = matchDiscordNames(raw, members);
  assert.deepEqual(res.matched.map(x => x.m.name), ['BΞAT 69', 'Marrowgar', 'Edgar', 'NoOX']);
  assert.deepEqual(res.unmatched, ['UnknownGhost999']);

  let applied = null;
  const widget = pasteListBox({
    title: 'Test paste',
    members,
    actions: [{ v: 'Full', t: 'Full battle' }],
    isAlready: m => m.name === 'NoOX',
    async onApply(list, act){ applied = { names: list.map(m => m.name), act }; }
  });
  assert.ok(!('open' in widget.attrs), 'pasteListBox must be closed by default');
  const ta = findAll(widget, n => n.tagName === 'TEXTAREA')[0];
  ta.value = 'Beat 69, NoOX';
  ta.dispatch('input');
  const applyBtn = findAll(widget, n => n.tagName === 'BUTTON' && n.textContent.startsWith('Apply'))[0];
  assert.ok(applyBtn && !applyBtn.disabled, 'Apply button should enable for unmatched-already players');
  applyBtn.click();
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(applied, { names: ['BΞAT 69'], act: 'Full' }, 'Already-set player NoOX must be skipped');
});

await test('PWA manifest.webmanifest and PNG icons are valid and referenced in index.html', () => {
  const manifestPath = path.join(ROOT, 'manifest.webmanifest');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  manifest.icons.forEach(ic => {
    const p = path.join(ROOT, ic.src);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 1000, 'Missing or empty icon: ' + ic.src);
  });
  assert.ok(fs.existsSync(path.join(ROOT, 'icons', 'apple-touch-icon.png')));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /rel="manifest"\s+href="manifest\.webmanifest"/);
  assert.match(html, /apple-touch-icon\.png/);
});

await test('Code.gs auto-backups before newWeek & kvkReset and restores cleanly via restoreBackup', () => {
  const { ctx, sheets } = makeCodeGsSandbox({
    Roster: [
      ROSTER_HDR,
      ['Alice', 'R4', 100000000, 'TG8', 1500, '1001', '', 'Yes', '', 'Yes', '', '', '', 'COREM', '', 'CMD', '', '']
    ],
    Settings: [['Key', 'Value']],
    KvK: [
      ['Governor ID', 'Governor', 'Infantry', 'Cavalry', 'Archers', 'Arena heroes', 'MightPulse updated', 'Joiner heroes', 'Joiners updated', 'Lead role', 'Availability'],
      ['1001', 'Alice', 'T11 TG8', 'T11 TG8', 'T11 TG8', '[]', '2026-12-21', '{}', '2026-12-21', 'ATK', 'Full']
    ]
  });

  // Reset Clash only -> creates backup, clears TA14 + g_ta14, preserves SL14
  ctx.admin_({ op: 'newWeek', pass: 'secret', scope: 'ta' });
  assert.equal(sheets.Roster._grid[1][9], '');
  assert.equal(sheets.Roster._grid[1][15], '');
  assert.equal(sheets.Roster._grid[1][7], 'Yes', 'SL14 must stay untouched on Clash-only reset');

  const bks1 = ctx.backupList_();
  assert.equal(bks1.length, 1);
  assert.equal(bks1[0].kind, 'newWeek');

  // Restore Clash backup
  const res1 = ctx.admin_({ op: 'restoreBackup', pass: 'secret', id: bks1[0].id });
  assert.equal(res1.ok, true);
  assert.equal(res1.restored, 1);
  assert.equal(sheets.Roster._grid[1][9], 'Yes');
  assert.equal(sheets.Roster._grid[1][15], 'CMD');

  // KvK reset -> creates backup, clears role + avail, restores cleanly
  ctx.admin_({ op: 'kvkReset', pass: 'secret' });
  assert.equal(sheets.KvK._grid[1][9], '');
  assert.equal(sheets.KvK._grid[1][10], '');
  const kvkBk = ctx.backupList_().find(b => b.kind === 'kvkReset');
  assert.ok(kvkBk);
  ctx.admin_({ op: 'restoreBackup', pass: 'secret', id: kvkBk.id });
  assert.equal(sheets.KvK._grid[1][9], 'ATK');
  assert.equal(sheets.KvK._grid[1][10], 'Full');
});

await test('Code.gs Attendance tracking + frontend attSortScore newcomer neutrality', async () => {
  const { ctx } = makeCodeGsSandbox({
    Roster: [
      ROSTER_HDR,
      ['Alice', 'R4', 100000000, 'TG8', 1500, '1001', '', 'Yes', '', '', '', '', '', '', '', '', '', ''],
      ['Flaker', 'R3', 90000000, 'TG7', 1400, '1002', '', 'Yes', '', '', '', '', '', '', '', '', '', '']
    ],
    Settings: [['Key', 'Value']]
  });

  ctx.admin_({ op: 'saveReview', pass: 'secret', ev: 'sl14', sector: 'Blue', date: '2026-12-14', place: 1, temple: true, taken: 'SHRINE', present: ['Alice'], absent: ['Flaker'] });
  ctx.admin_({ op: 'saveReview', pass: 'secret', ev: 'sl14', sector: 'Blue', date: '2026-12-21', place: 1, temple: true, taken: 'SHRINE', present: ['Alice'], absent: ['Flaker'] });
  const att = JSON.parse(JSON.stringify(ctx.attendanceStats_()));
  assert.deepEqual(att.Alice, { p: 2, a: 0, n: 2, pct: 100 });
  assert.deepEqual(att.Flaker, { p: 0, a: 2, n: 2, pct: 0 });

  const { attSortScore, attBadge } = await import('../js/state.js');
  state.attendance = att;
  assert.equal(attSortScore('Alice'), 100);
  assert.equal(attSortScore('Newcomer'), 75, 'Newcomers with 0 battles must remain neutral');
  assert.equal(attSortScore('Flaker'), 0);
  assert.match(attBadge('Flaker').textContent, /0\/2 \(0%\)/);
  assert.match(attBadge('Alice').textContent, /2\/2/);
});

await test('Code.gs Discord webhook validation, PNG multipart post, and 24h/1h reminder dedup', () => {
  const { ctx, fetches } = makeCodeGsSandbox({
    Roster: [ROSTER_HDR],
    Settings: [
      ['Key', 'Value'],
      ['Bear date', '2026-12-22']
    ]
  });

  // Invalid URL rejected
  assert.throws(() => ctx.admin_({ op: 'discordConfig', pass: 'secret', webhook: 'https://evil.example.com/hook' }), /Invalid Discord webhook/);

  // Valid webhook saved, never exposed in publicData_()
  const hook = 'https://discord.com/api/webhooks/123456789/abcDEF_123';
  ctx.admin_({ op: 'discordConfig', pass: 'secret', webhook: hook, reminders: true });
  const pub = ctx.publicData_();
  assert.equal(pub.settings.discord.main, true);
  assert.equal(pub.settings.discord.reminders, true);
  assert.ok(!JSON.stringify(pub).includes('abcDEF_123'), 'Webhook secret must NEVER leak into publicData_');

  // Post long message (30+ players, >2500 chars) + PNG -> splits into 2 chunks cleanly with zero data loss
  const longLines = [];
  for (let i = 1; i <= 35; i++) longLines.push('CORE · Player' + i + ' — https://nooxic.github.io/Haz/?me=Player' + i + '&extra=padding_text');
  const longText = longLines.join('\n');
  assert.ok(longText.length > 2200);
  ctx.admin_({ op: 'postDiscord', pass: 'secret', text: longText, pngBase64: 'data:image/png;base64,iVBORw0KGgo=', filename: 'haz-sl.png' });
  assert.equal(fetches.length, 2, 'Long Discord message must split into 2 posts instead of truncating');
  assert.equal(fetches[0].url, hook);
  assert.equal(fetches[0].opts.payload.file.mime, 'image/png');
  assert.equal(fetches[0].opts.payload.file.name, 'haz-sl.png');
  const part1 = JSON.parse(fetches[0].opts.payload.payload_json).content;
  const part2 = JSON.parse(fetches[1].opts.payload).content;
  assert.ok(part1.length <= 1900 && part2.length <= 1900);
  assert.equal(part1 + '\n' + part2, longText, 'Joined chunks must preserve every single line');

  // Automated 24h reminder fires once at T-24h and deduplicates on second check
  const t24 = Date.UTC(2026, 11, 21, 14, 0, 0); // 24h before 2026-12-22 14:00 UTC
  const r1 = ctx.checkReminders_(t24);
  assert.equal(r1.sent, 1);
  const r2 = ctx.checkReminders_(t24 + 60000);
  assert.equal(r2.sent, 0, 'Reminder must not double-post within the same window');

  // Automated 1h reminder fires at T-1h
  const t1 = Date.UTC(2026, 11, 22, 13, 0, 0); // 1h before 2026-12-22 14:00 UTC
  const r3 = ctx.checkReminders_(t1);
  assert.equal(r3.sent, 1);
});

await test('renderDiscordCard re-clicking active On button does not turn Auto reminders off', async () => {
  resetState();
  resetDom(['admDiscord']);
  state.settings.discord = { main: true, r4: false, reminders: true };
  let fetchCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = () => { fetchCalls++; return Promise.resolve({ json: () => Promise.resolve({ ok: true, data: { ok: true, members: [] } }) }); };
  try {
    const { renderDiscordCard } = await import('../js/admin.js');
    renderDiscordCard();
    const onBtn = findAll(domIds.admDiscord, n => n.tagName === 'BUTTON' && n.textContent === 'On')[0];
    assert.ok(onBtn, 'Expected On button');
    onBtn.click();
    assert.equal(fetchCalls, 0, 'Re-clicking already-active On button must not call discordConfig');
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test('Code.gs mpRoster_(true) and kvkSync_ sync Mystic Trial for all members via ranks', () => {
  const { ctx, sheets, props } = makeCodeGsSandbox({
    Roster: [
      ROSTER_HDR,
      ['OutsideTop100', 'R3', 100000000, 'TG7', 0, '2001', '', '', '', '', '', '', '', '', '', '', '', '']
    ],
    Settings: [['Key', 'Value']]
  });
  props.MIGHTPULSE_KEY = 'kss_test';
  ctx.UrlFetchApp.fetch = (url) => {
    if (url.includes('include=info,members_full')){
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          members: [{ governor_id: '2001', nick_name: 'OutsideTop100', power: 110000000, town_center_level: 30, alliance_rank: 3, ranks: { mystic_trial: 1650 } }]
        })
      };
    }
    if (url.includes('/players?ids=2001') && url.includes('ranks')){
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          players: [{ governor_id: '2001', troops: { infantry: { tier: 11, truegold: true, truegold_level: 7 } }, heroes: [], ranks: { mystic_trial: 1720 } }]
        })
      };
    }
    return { getResponseCode: () => 404, getContentText: () => '{}' };
  };

  const fullList = ctx.mpRoster_(true);
  assert.equal(fullList.length, 1);
  assert.equal(fullList[0].mt, 1650, 'mpRoster_(true) must extract ranks.mystic_trial from members_full');

  const ks = ctx.kvkSync_(0, true);
  assert.equal(ks.ok, true);
  assert.equal(sheets.Roster._grid[1][4], 1720, 'kvkSync_ must write updated Mystic Trial back to Roster');
});

await test('pasteListBox Replace mode blocks unrecognized/empty matches, defaults to Add, and applies cleanly once fixed', async () => {
  // Static check: neither Clash nor Swordland defaults to destructive Replace
  const admSrc = fs.readFileSync(path.join(ROOT, 'js', 'admin.js'), 'utf8');
  const slSrc = fs.readFileSync(path.join(ROOT, 'js', 'sl.js'), 'utf8');
  assert.ok(!/defaultAction:\s*['"]replace['"]/.test(admSrc), 'admin.js must not default to replace');
  assert.ok(!/defaultAction:\s*['"]replace['"]/.test(slSrc), 'sl.js must not default to replace');

  const members = [
    { name: 'Voter1', s: { ta14: '' } },
    { name: 'Voter2', s: { ta14: 'Yes' } },
    { name: 'OldNonVoter', s: { ta14: 'Yes' } }
  ];
  let got = null;
  const widget = pasteListBox({
    title: 'Replace test',
    members,
    actions: [
      { v: 'Yes', t: 'Add' },
      { v: 'replace', t: 'Replace (only pasted)' }
    ],
    defaultAction: 'Yes',
    isAlready: (m, act) => (m.s.ta14 === 'Yes') === (act === 'Yes' || act === 'replace'),
    getRemovals: (matched, act) => {
      if (act !== 'replace') return [];
      const keep = new Set(matched.map(m => m.name));
      return members.filter(m => m.s.ta14 === 'Yes' && !keep.has(m.name));
    },
    async onApply(add, act, _prog, removals){
      got = { add: add.map(m => m.name), remove: removals.map(m => m.name), act };
    }
  });
  const ta = findAll(widget, n => n.tagName === 'TEXTAREA')[0];
  const replaceChip = findAll(widget, n => n.tagName === 'BUTTON' && n.textContent === 'Replace (only pasted)')[0];
  const getApplyBtn = () => findAll(widget, n => n.tagName === 'BUTTON' && n.className === 'btn')[0];

  // Switch to Replace explicitly
  replaceChip.click();

  // 1) Garbage / 0 recognized names -> Replace MUST stay blocked (never wipes legion)
  ta.value = 'CompletelyUnknownName123';
  ta.dispatch('input');
  assert.equal(getApplyBtn().disabled, true, 'Replace must be disabled when 0 players match');
  getApplyBtn().click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(got, null, 'Blocked Replace must not invoke onApply');

  // 2) Valid players + 1 typo/unrecognized name -> Replace MUST stay blocked
  ta.value = 'Voter1\nVoter2\nMisspelledGhost999';
  ta.dispatch('input');
  assert.equal(getApplyBtn().disabled, true, 'Replace must be disabled while unrecognized names exist');
  getApplyBtn().click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(got, null, 'Blocked Replace with unmatched names must not invoke onApply');

  // 3) All pasted names recognized -> Replace enables and applies cleanly
  ta.value = 'Voter1\nVoter2';
  ta.dispatch('input');
  assert.equal(getApplyBtn().disabled, false, 'Replace should enable once all names are recognized');
  getApplyBtn().click();
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(got, { add: ['Voter1'], remove: ['OldNonVoter'], act: 'replace' });
});

await test('R4/R5 hub navigation (Today -> section -> Android Back), 3-dates alert, hints, and single-row Battles bar', async () => {
  const { showAdmSec, openAdmSec, goAdmBack, renderAdmToday, renderDatesCard } = await import('../js/admin.js');
  resetState();
  resetDom(['admNav', 'admNavTitle', 'admSec-today', 'admSec-ta', 'admSec-sl', 'admSec-bear', 'admSec-kvk', 'admSec-roster', 'admSec-settings', 'admToday', 'admDates', 'kvkAdmin']);
  state.members = [
    { name: 'P1', gid: '1', rank: 'R4', power: 100e6, mt: 1500, mtSort: 1500, s: { ta14: 'Yes' }, g: {} }
  ];

  // Mock browser history to verify Android Back / pushState integration
  const urlCalls = [];
  let backCalled = 0;
  hooks.writeUrl = push => { urlCalls.push({ sec: state.admSec, push: !!push }); };
  globalThis.history = { state: null, back(){ backCalled++; } };

  state.admSec = 'today';
  showAdmSec();
  assert.equal(domIds.admNav.classList.contains('hide'), true, 'Back bar must be hidden on Today hub');
  assert.equal(domIds['admSec-today'].classList.contains('hide'), false);
  assert.equal(domIds['admSec-settings'].classList.contains('hide'), true);

  // Only 1 of 3 event dates set -> missing dates warning MUST still appear naming Clash, Swordland
  state.settings.bearDate = '2026-12-22';
  renderAdmToday();
  assert.equal(findAll(domIds.admToday, n => n.tagName === 'INPUT').length, 0, 'Today hub must not embed date inputs');
  const alertTexts1 = findAll(domIds.admToday, n => n.className && n.className.includes('hub-alert')).map(n => findAll(n, x => x.textContent).map(x => x.textContent).join(' ')).join('\n');
  assert.match(alertTexts1, /Clash, Swordland/, 'Missing dates alert must stay visible until all 3 dates are set');

  // All 3 dates set -> missing dates warning disappears
  state.settings.taDate = '2026-12-26';
  state.settings.slDate = '2026-12-27';
  renderAdmToday();
  const alertTexts3 = findAll(domIds.admToday, n => n.className && n.className.includes('hub-alert')).map(n => findAll(n, x => x.textContent).map(x => x.textContent).join(' ')).join('\n');
  assert.ok(!/missing event date/i.test(alertTexts3), 'Missing dates alert should clear once all 3 dates are set');

  const settingsBtn = findAll(domIds.admToday, n => n.tagName === 'BUTTON' && n.className === 'hub-item').find(b => findAll(b, x => x.textContent === 'Settings').length);
  assert.ok(settingsBtn, 'Today hub must include Settings item');
  settingsBtn.click();
  assert.equal(state.admSec, 'settings');
  assert.ok(urlCalls.some(c => c.sec === 'settings' && c.push === true), 'Entering a section from Today must push history for Android Back');
  assert.equal(domIds.admNav.classList.contains('hide'), false, 'Back bar must show inside Settings');
  assert.equal(domIds.admNavTitle.textContent, 'Settings');
  assert.equal(domIds['admSec-settings'].classList.contains('hide'), false);
  assert.equal(domIds['admSec-today'].classList.contains('hide'), true);

  // goAdmBack uses history.back() when admPushed is active
  globalThis.history.state = { tab: 'admin', admSec: 'settings', admPushed: true };
  goAdmBack();
  assert.equal(backCalled, 1, 'goAdmBack must invoke history.back() when section was pushed');
  delete globalThis.history;
  hooks.writeUrl = () => {};

  // Dates live inside Settings and respect isEditing
  renderDatesCard();
  const dateInp = findAll(domIds.admDates, n => n.tagName === 'INPUT' && n.attrs.type === 'date')[0];
  assert.ok(dateInp, 'Settings must render event date inputs');
  globalThis.document.activeElement = dateInp;
  const firstChild = domIds.admDates.children[0];
  renderDatesCard();
  assert.equal(domIds.admDates.children[0], firstChild, 'renderDatesCard must not clobber active date input');
  globalThis.document.activeElement = null;

  // Reset KvK lives in Settings, Battles uses single-row #battleBar, and stale hints are fixed
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(ROOT, 'js', 'api.js'), 'utf8');
  const admSrc = fs.readFileSync(path.join(ROOT, 'js', 'admin.js'), 'utf8');
  assert.match(html, /id="battleBar"[\s\S]*id="battleMode"[\s\S]*id="prepToggleBtn"/);
  assert.ok(!html.includes('id="taSub"'), 'Old second-row #taSub bar should be merged into #battleBar');
  assert.match(html, /id="admSec-settings"[\s\S]*id="admDates"[\s\S]*id="admDiscord"[\s\S]*id="clearKvkBtn"[\s\S]*id="admBackups"/);
  assert.ok(!apiSrc.includes('R4/R5 → Discord'), 'Discord hint in api.js must point to R4/R5 → Settings');
  assert.ok(!admSrc.includes('"Players" below'), 'Vikings hint in admin.js must point to R4/R5 → Players');
  renderKvkAdmin(true);
  const kvkBtns = findAll(domIds.kvkAdmin, n => n.tagName === 'BUTTON').map(b => b.textContent);
  assert.ok(!kvkBtns.some(t => /Reset KvK/i.test(t)), 'KvK Data & tools must not render destructive Reset KvK button');
});

await test('PR 3/3: chips-wrap (no .wrap collision), Bear moves/search reset, and unified Player Card single Save + draft retention', async () => {
  const { renderBearAdmin } = await import('../js/bear.js');
  const { renderAdmEdit } = await import('../js/admin.js');
  resetState();
  resetDom(['bearAdmin', 'admEdit']);
  const today = new Date().toISOString().slice(0, 10);
  state.members = [
    { name: 'BearHero', gid: '1', rank: 'R4', power: 150e6, mt: 1600, mtSort: 1600, s: { ta14: 'Yes', sl14: 'Yes' }, g: {} }
  ];
  state.bear = [
    { gid: '1', name: 'BearHero', pref: '14', tg: 7, pin: 0, placed: 0, d: [today + '|900000000'], updated: today }
  ];

  // Bear: moves list collapsed by default, inline editor has TG + Delete damage, closing resets bearListQ opened via bearEdit
  state.bearEdit = 'BearHero';
  renderBearAdmin(bearPlan());
  const h3s = findAll(domIds.bearAdmin, n => n.tagName === 'H3').map(x => x.textContent);
  assert.ok(!h3s.includes('Edit a player'), 'Duplicate Bear "Edit a player" card must be removed');
  const mvDet = findAll(domIds.bearAdmin, n => n.tagName === 'DETAILS').find(d => findAll(d, x => x.tagName === 'SUMMARY' && /Moves since/i.test(x.textContent)).length);
  assert.ok(mvDet && !('open' in mvDet.attrs), 'Bear moves list must be collapsed by default');
  const bearTgInp = findAll(domIds.bearAdmin, n => n.tagName === 'INPUT' && n.attrs.type === 'number')[0];
  assert.ok(bearTgInp && bearTgInp.value === '7', 'Inline Bear editor must include True Gold input pre-filled with TG');
  const bearBtns = findAll(domIds.bearAdmin, n => n.tagName === 'BUTTON').map(b => b.textContent);
  assert.ok(bearBtns.includes('Delete all damage data'), 'Inline Bear editor must preserve Delete all damage data');
  assert.equal(state.bearListQ, 'BearHero');
  const closeBearBtn = findAll(domIds.bearAdmin, n => n.tagName === 'BUTTON' && n.textContent === 'Close')[0];
  assert.ok(closeBearBtn);
  closeBearBtn.click();
  assert.equal(state.bearListQ, '', 'Closing Bear inline editor opened via bearEdit must reset bearListQ');

  // Unified Player Card: single Save player button + preserves typed profile inputs across event/Bear pill re-renders
  state.admEdit = { name: 'BearHero', s: { ta14: 'Yes', sl14: 'Yes' } };
  renderAdmEdit();
  const secHeads = findAll(domIds.admEdit, n => n.tagName === 'H3').map(x => x.textContent);
  assert.deepEqual(secHeads, ['Profile', 'Weekly events', 'Bear Hunt', 'KvK']);
  const edBtns = findAll(domIds.admEdit, n => n.tagName === 'BUTTON').map(b => b.textContent);
  assert.ok(edBtns.includes('Save player'), 'Unified player card must have a single Save player button');
  assert.ok(!edBtns.includes('Save profile') && !edBtns.includes('Save events') && !edBtns.includes('Save Bear session & TG'),
    'Unified player card must not split saving across 3 separate Save buttons');
  assert.ok(edBtns.includes('Delete Bear damage data') && edBtns.includes('Edit KvK joiner heroes →'));

  // Type into Name and MT, then click Bear session "19" (triggers renderAdmEdit) -> typed values must survive
  const nameInp = findAll(domIds.admEdit, n => n.tagName === 'INPUT' && n.id === 'edName')[0];
  const mtInp = findAll(domIds.admEdit, n => n.tagName === 'INPUT' && n.id === 'edMt')[0];
  nameInp.value = 'BearHeroRenamed'; nameInp.dispatch('input');
  mtInp.value = '1750'; mtInp.dispatch('input');
  const bear19Btn = findAll(domIds.admEdit, n => n.tagName === 'BUTTON' && n.textContent === '19')[0];
  bear19Btn.click();
  assert.equal(findAll(domIds.admEdit, n => n.tagName === 'INPUT' && n.id === 'edName')[0].value, 'BearHeroRenamed', 'Typed Name must survive re-render');
  assert.equal(findAll(domIds.admEdit, n => n.tagName === 'INPUT' && n.id === 'edMt')[0].value, '1750', 'Typed MT must survive re-render');

  // CSS/JS check: never use `chips wrap` (collides with page `.wrap { min-height: 100vh }`), always `chips-wrap`
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css', 'styles.css'), 'utf8');
  const jsFiles = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js'));
  assert.ok(!cssSrc.includes('.chips.wrap'), 'css/styles.css must use .chips-wrap, not .chips.wrap');
  assert.ok(cssSrc.includes('.chips-wrap'), 'css/styles.css must define .chips-wrap');
  jsFiles.forEach(f => {
    const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
    assert.ok(!/chips wrap/.test(src), 'js/' + f + ' must use chips-wrap instead of chips wrap');
  });
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<details class="card" id="addPlayerBox">/, 'Add player manually should be collapsed by default');
});

await test('Player Card dirty tracking: external Bear/Power change + event edit sends ONLY setSignup (no bearSet / no updatePlayer) and resets originals', async () => {
  const { renderAdmEdit } = await import('../js/admin.js');
  resetState();
  resetDom(['admEdit']);
  const today = new Date().toISOString().slice(0, 10);
  state.members = [
    { name: 'BearHero', gid: '1', rank: 'R4', power: 150000000, mt: 1600, mtSort: 1600, s: { ta14: 'Yes', ta19: '', sl14: 'Yes', sl19: '', viking: '', vtroops: '' }, g: {} }
  ];
  state.bear = [
    { gid: '1', name: 'BearHero', pref: '14', tg: 7, pin: 0, placed: 0, d: [today + '|900000000'], updated: today }
  ];

  // 1. Open card
  state.admEdit = { name: 'BearHero' };
  renderAdmEdit();
  assert.equal(state.admEdit.orig.bearPref, '14');
  assert.equal(state.admEdit.orig.power, '150000000');

  // 2. External changes happen elsewhere (Bear session changed to '19', MightPulse bumped power to 160M)
  state.bear[0].pref = '19';
  state.members[0].power = 160000000;

  // 3. Edit ONLY one event (TA 19:00 -> Yes) in the open card
  const ta19Row = findAll(domIds.admEdit, n => n.className === 'row').find(r => findAll(r, x => x.textContent === 'TA 19:00').length);
  const ta19Yes = findAll(ta19Row, n => n.tagName === 'BUTTON' && n.textContent === 'Yes')[0];
  assert.ok(ta19Yes, 'Expected TA 19:00 Yes button');
  ta19Yes.click();

  // Untouched fields must refresh from live data on re-render (power -> 160000000, bearPref -> '19')
  assert.equal(findAll(domIds.admEdit, n => n.tagName === 'INPUT' && n.id === 'edPower')[0].value, '160000000', 'Untouched Power must refresh from live member');
  assert.equal(state.admEdit.vals.bearPref, '19', 'Untouched Bear session must refresh from live data');
  assert.equal(state.admEdit.orig.bearPref, '19', 'Untouched Bear orig must stay synced with live data');

  // 4. Intercept fetch and click Save player -> ONLY setSignup({ ta19: 'Yes' }) must be sent!
  const sent = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (_url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    if (body.op === 'setSignup') Object.assign(state.members[0].s, body.s);
    return Promise.resolve({
      json: () => Promise.resolve({
        ok: true,
        data: { ok: true, members: state.members, bear: state.bear, kvk: state.kvk, reviews: [], settings: state.settings }
      })
    });
  };
  try {
    const saveBtn = findAll(domIds.admEdit, n => n.tagName === 'BUTTON' && n.textContent === 'Save player')[0];
    assert.ok(saveBtn);
    saveBtn.click();
    await new Promise(r => setTimeout(r, 20));

    assert.equal(sent.length, 1, 'Only one admin request should be sent for event-only edit');
    assert.equal(sent[0].op, 'setSignup');
    assert.deepEqual(sent[0].s, { ta19: 'Yes' }, 'setSignup must send ONLY the changed event key');
    assert.ok(!sent.some(x => x.op === 'bearSet'), 'bearSet must NOT be sent when Bear was only changed externally');
    assert.ok(!sent.some(x => x.op === 'updatePlayer'), 'updatePlayer must NOT be sent (numeric power comparison & untouched profile)');

    // 5. Originals & dirty flags reset after save -> clicking Save again sends ZERO requests
    assert.deepEqual(state.admEdit.dirty, {}, 'Dirty flags must reset after successful save');
    assert.equal(state.admEdit.orig.ta19, 'Yes', 'Originals must reflect saved values');
    const saveBtn2 = findAll(domIds.admEdit, n => n.tagName === 'BUTTON' && n.textContent === 'Save player')[0];
    saveBtn2.click();
    await new Promise(r => setTimeout(r, 15));
    assert.equal(sent.length, 1, 'Second Save click with no new edits must send zero requests');
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test('Code.gs bearBatch: atomic validation, history shift, duplicate-hit guard', () => {
  const { ctx, sheets } = makeCodeGsSandbox({
    Roster: [
      ROSTER_HDR,
      ['Alice', 'R4', 500000000, '70', 2200, '1001', '', '', '', '', '', '', '', '', '', '', '', ''],
      ['Bob',   'R3', 400000000, '65', 1900, '1002', '', '', '', '', '', '', '', '', '', '', '', '']
    ],
    Settings: [['Key', 'Value']],
    Bear: [
      ['Governor ID', 'Governor', 'Session', 'TG', 'Pinned slot', 'Placed slot', 'Updated', 'Damage 1', 'Damage 2', 'Damage 3'],
      ['1001', 'Alice', '14', 8, '', '', '2026-12-19', '2026-12-19|800000000,780000000', '', '']
    ]
  });

  // 1. Atomic validation: invalid entry rejects whole batch without writing anything
  assert.throws(() => ctx.admin_({
    password: 'secret', op: 'bearBatch',
    entries: [
      { name: 'Alice', dmg: [900e6, 880e6, 850e6] },
      { name: 'Bob',   dmg: [100] } // too small (< 1e6)
    ]
  }), /Rally damage looks wrong/, 'Invalid rally in batch must throw');
  const bVals = () => sheets.Bear.getDataRange().getValues();
  assert.equal(bVals()[1][7], '2026-12-19|800000000,780000000', 'Atomic validation must leave Alice untouched');
  assert.equal(bVals().length, 2, 'Atomic validation must not append Bob');

  // 2. Duplicate player in same batch is rejected
  assert.throws(() => ctx.admin_({
    password: 'secret', op: 'bearBatch',
    entries: [
      { name: 'Alice', dmg: [900e6] },
      { name: 'Alice', dmg: [910e6] }
    ]
  }), /Duplicate player in batch/);

  // 3. Valid batch saves Alice (shifts d1 -> d2) and appends Bob in one shot
  const okRes = ctx.admin_({
    password: 'secret', op: 'bearBatch',
    entries: [
      { name: 'Alice', dmg: [950e6, 920e6, 900e6, 880e6, 850e6] },
      { name: 'Bob',   dmg: [750e6, 720e6, 700e6] }
    ]
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.saved, 2);
  assert.equal(okRes.skipped, 0);
  assert.equal(bVals()[1][7], '2026-12-21|950000000,920000000,900000000,880000000,850000000');
  assert.equal(bVals()[1][8], '2026-12-19|800000000,780000000', 'Alice previous hit must shift to Damage 2');
  assert.equal(bVals()[2][1], 'Bob');
  assert.equal(bVals()[2][7], '2026-12-21|750000000,720000000,700000000');

  // 4. Re-sending exact same hits on same day is skipped without overwriting history
  const repeatRes = ctx.admin_({
    password: 'secret', op: 'bearBatch',
    entries: [
      { name: 'Alice', dmg: [950e6, 920e6, 900e6, 880e6, 850e6] }
    ]
  });
  assert.equal(repeatRes.ok, true);
  assert.equal(repeatRes.saved, 0);
  assert.equal(repeatRes.skipped, 1);
  assert.equal(bVals()[1][8], '2026-12-19|800000000,780000000', 'Duplicate hit must not push out old history');
});

await test('Quick Bear batch entry: parseBearRallies, parseBearBatchText, saveBearBatch fallback & UI', async () => {
  const { parseBearRallies, parseBearBatchText, saveBearBatch, renderBearAdmin } = await import('../js/bear.js');
  resetState();
  resetDom(['bearAdmin']);
  const today = new Date().toISOString().slice(0, 10);
  state.admPass = 'secret';
  state.members = [
    { name: 'Proto', gid: '1', rank: 'R4', power: 900e6, mt: 3000, mtSort: 3000, s: {}, g: {} },
    { name: 'BΞAT 69', gid: '2', rank: 'R3', power: 500e6, mt: 2000, mtSort: 2000, s: {}, g: {} },
    { name: 'Daenerys', gid: '3', rank: 'R3', power: 600e6, mt: 2700, mtSort: 2700, s: {}, g: {} }
  ];
  state.bear = [
    { gid: '1', name: 'Proto', pref: '14', tg: 8, pin: 0, placed: 0, d: [today + '|1200000000,1150000000,1100000000'], updated: today },
    { gid: '2', name: 'BΞAT 69', pref: '14', tg: 7, pin: 0, placed: 0, d: [], updated: '' },
    { gid: '3', name: 'Daenerys', pref: '19', tg: 8, pin: 0, placed: 0, d: [], updated: '' }
  ];

  // 1. parseBearRallies: spaces, commas, European decimal comma, thousands commas, top-3 avg, validation
  const r5 = parseBearRallies('884M 874M 850M 100M 100M');
  assert.equal(r5.bad, null);
  assert.equal(r5.rallies.length, 5);
  assert.equal(r5.avg, Math.round((884e6 + 874e6 + 850e6) / 3), 'Must average top 3 of 5 rallies');

  const rEu = parseBearRallies('1,2B, 1,15B, 980M');
  assert.equal(rEu.bad, null);
  assert.deepEqual(rEu.rallies, [1.2e9, 1.15e9, 980e6]);

  const rFull = parseBearRallies('1,200,000,000 950,000,000');
  assert.equal(rFull.bad, null);
  assert.deepEqual(rFull.rallies, [1.2e9, 950e6]);

  const r6 = parseBearRallies('1B 1B 1B 1B 1B 1B');
  assert.ok(r6.tooMany && r6.bad, 'More than 5 rallies must error');

  const rBad = parseBearRallies('900M oops 800M');
  assert.equal(rBad.bad, 'oops');

  // 2. parseBearBatchText: handles :, space-only with numeric name ("Beat 69"), [HAZ], @, duplicates, unmatched
  const parsed = parseBearBatchText([
    '1. [HAZ] Proto: 1.2B 1.15B 1.1B',
    '@Beat 69 884M 874M 850M 796M 796M',
    'Daenerys - 980, 950, 920',
    'GhostPlayer: 500M 450M'
  ].join('\n'), state.members);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.matched.length, 3);
  assert.deepEqual(parsed.unmatched, ['GhostPlayer']);
  assert.equal(parsed.matched[0].m.name, 'Proto');
  assert.equal(parsed.matched[0].dup, true, 'Identical hit saved today must be flagged as dup');
  assert.equal(parsed.matched[1].m.name, 'BΞAT 69', 'Must match stylized name ending in 69 without stealing 69 as damage');
  assert.equal(parsed.matched[1].rallies.length, 5);
  assert.equal(parsed.matched[2].m.name, 'Daenerys');
  assert.deepEqual(parsed.matched[2].rallies, [980e6, 950e6, 920e6]);

  // Bare numbers with numeric name ("Beat 69 884 874 850")
  const bare = parseBearBatchText('Beat 69 884 874 850', state.members);
  assert.equal(bare.matched.length, 1);
  assert.equal(bare.matched[0].m.name, 'BΞAT 69');
  assert.deepEqual(bare.matched[0].rallies, [884e6, 874e6, 850e6]);

  // 3. saveBearBatch fallback to bearSet when Code.gs returns Unknown tool
  const ops = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (_url, init) => {
    const b = JSON.parse(init.body);
    ops.push(b.op);
    if (b.op === 'bearBatch') return Promise.resolve({ json: () => Promise.resolve({ ok: false, error: 'Unknown tool' }) });
    return Promise.resolve({ json: () => Promise.resolve({ ok: true, data: { ok: true, members: state.members, bear: state.bear, kvk: [], reviews: [], settings: state.settings } }) });
  };
  try {
    const res = await saveBearBatch([
      { name: 'BΞAT 69', dmg: [884e6, 874e6, 850e6] },
      { name: 'Daenerys', dmg: [980e6, 950e6, 920e6] }
    ]);
    assert.equal(res.fallback, true);
    assert.equal(res.saved, 2);
    assert.deepEqual(ops, ['bearBatch', 'bearSet', 'bearSet']);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 4. renderBearAdmin renders collapsed Quick damage entry card, and Paste list Save button is enabled when valid
  state.bearQuickOpen = false;
  state.bearQuickTab = 'paste';
  state.bearQuickPaste = 'Beat 69 884M 874M 850M\nDaenerys: 980M 950M';
  renderBearAdmin(bearPlan());
  const qCard = findAll(domIds.bearAdmin, n => n.id === 'bearQuickCard')[0];
  assert.ok(qCard, 'bearQuickCard must render in bearAdmin');
  const qDet = findAll(qCard, n => n.tagName === 'DETAILS')[0];
  assert.ok(qDet && qDet.getAttribute('open') === null, 'Quick damage entry <details> must be closed by default');
  const pasteSave = findAll(qCard, n => n.tagName === 'BUTTON' && n.textContent === 'Save matched (2)')[0];
  assert.ok(pasteSave, 'Expected Save matched (2) button in Paste list mode');
  assert.equal(pasteSave.getAttribute('disabled'), null, 'Save matched (2) must NOT have disabled="false" attribute');
  const { el } = await import('../js/state.js');
  assert.equal(el('button', { disabled: false }).getAttribute('disabled'), null, 'el() must omit disabled when false');
  assert.equal(el('button', { disabled: true }).getAttribute('disabled'), '', 'el() must set empty disabled attr when true');
});

await test('Frontend audit fixes (PR A): resolveText/CMD, admin() sequencing, After battle state, KvK leadAway, parsers, parseNum', async () => {
  const { resolveText, orderText, groupCard, renderReview } = await import('../js/ta.js');
  const { admin } = await import('../js/api.js');
  const { parseBearBatchText } = await import('../js/bear.js');
  const { parseDiscordNames } = await import('../js/paste.js');
  const { parseNum } = await import('../js/state.js');

  // 1. resolveText preserves L1/L2 while resolving 2-digit crossings, and CMD orders render in groupCard
  assert.equal(resolveText('Coordinate L1, L2, UP and LO near U30 and L18', 'B'), 'Coordinate L1, L2, UP and LO near C30 and A18');
  assert.match(orderText('CMD', 3, 'B', 'compact'), /Coordinate L1, L2, UP and LO/);
  const cmdCard = groupCard('CMD', [], 'ta14', false, 'compact');
  assert.ok(findAll(cmdCard, n => n.tagName === 'SUMMARY' && /Commander phase orders/.test(n.textContent)).length === 1);

  // 2. parseNum does not 10x bare decimals
  assert.equal(parseNum('312000000.0'), '312000000');
  assert.equal(parseNum('1,200,000'), '1200000');

  // 3. Unicode emoji names & spaceless comma rallies / numeric names in Bear paste
  assert.deepEqual(parseDiscordNames('👑King'), ['👑King'], 'Must not strip half of a surrogate-pair emoji');
  resetState();
  state.members = [
    { name: 'Alice', gid: '1', rank: 'R4', power: 500e6, mt: 2000, mtSort: 2000, s: { ta14: 'Yes' }, g: {} },
    { name: '420', gid: '2', rank: 'R3', power: 400e6, mt: 1800, mtSort: 1800, s: { ta14: 'Yes' }, g: {} },
    { name: '👑King', gid: '3', rank: 'R3', power: 450e6, mt: 1900, mtSort: 1900, s: {}, g: {} }
  ];
  const bp = parseBearBatchText('Alice 850M,820M,790M\n420: 750M 720M\n👑King: 900M', state.members);
  assert.equal(bp.errors.length, 0);
  assert.equal(bp.unmatched.length, 0);
  assert.equal(bp.matched.length, 3);
  assert.deepEqual(bp.matched[0].rallies, [850e6, 820e6, 790e6]);
  assert.equal(bp.matched[1].m.name, '420');
  assert.equal(bp.matched[2].m.name, '👑King');

  // 4. After battle review preserves checkboxes & note across toggle clicks
  resetDom(['reviewForm', 'reviewStats']);
  state.rv = null;
  renderReview();
  const note1 = findAll(domIds.reviewForm, n => n.id === 'rvNote')[0];
  note1.value = 'Hold B30 faster';
  note1.dispatch('input');
  const firstTaken = findAll(domIds.reviewForm, n => n.id === 'rvTaken')[0].children[0].children[0];
  firstTaken.checked = true;
  firstTaken.dispatch('change');
  // Click "1st" place button -> triggers renderReview()
  const btn1st = findAll(domIds.reviewForm, n => n.tagName === 'BUTTON' && n.textContent === '1st')[0];
  btn1st.click();
  assert.equal(findAll(domIds.reviewForm, n => n.id === 'rvNote')[0].value, 'Hold B30 faster', 'Note must survive toggle');
  assert.equal(findAll(domIds.reviewForm, n => n.id === 'rvTaken')[0].children[0].children[0].checked, true, 'Taken checkbox must survive toggle');

  // 5. KvK shift auto-fill assigns top joiner to active leader before leadAway leader
  resetState();
  state.settings.kvk = { heroes: ['Chenko'], attack: 'Chenko', defence: 'Saul' };
  state.members = [
    { name: 'AwayLead', gid: '1', rank: 'R4', power: 900e6, mt: 3000, mtSort: 3000, s: {}, g: {} },
    { name: 'ActiveLead', gid: '2', rank: 'R4', power: 800e6, mt: 2900, mtSort: 2900, s: {}, g: {} },
    { name: 'TopJoiner', gid: '3', rank: 'R3', power: 500e6, mt: 2000, mtSort: 2000, s: {}, g: {} }
  ];
  state.kvk = [
    { gid: '1', name: 'AwayLead', inf: 'T11 TG8', cav: 'T11 TG8', arc: 'T11 TG8', heroes: [], joiners: {}, role: 'ATK', avail: 'End' },
    { gid: '2', name: 'ActiveLead', inf: 'T11 TG8', cav: 'T11 TG8', arc: 'T11 TG8', heroes: [], joiners: {}, role: 'ATK', avail: 'Start' },
    { gid: '3', name: 'TopJoiner', inf: 'T10', cav: 'T10', arc: 'T10', heroes: [], joiners: { Chenko: { s: 5, k: 5 } }, role: '', avail: 'Start' }
  ];
  const kpStart = kvkPlan('start');
  const activeRa = kpStart.ATK.find(r => r.lead.name === 'ActiveLead');
  const awayRa = kpStart.ATK.find(r => r.lead.name === 'AwayLead');
  assert.equal(activeRa.slots[0].who && activeRa.slots[0].who.name, 'TopJoiner', 'Active leader must receive top joiner before leadAway leader');
  assert.equal(awayRa.slots[0].who, null);

  // 6. renderKvkAdmin returns empty when logged out
  resetDom(['kvkAdmin']);
  state.admPass = null;
  renderKvkAdmin(true);
  assert.equal(domIds.kvkAdmin.children.length, 0, 'renderKvkAdmin must skip DOM build when logged out');

  // 7. Concurrent admin() partial failure flushes Request 1's committed state instead of dropping it
  state.admPass = 'secret';
  let renders = 0;
  const origRenderAll = hooks.renderAll;
  const origFetch = globalThis.fetch;
  hooks.renderAll = () => { renders++; };
  let resolvers = [];
  globalThis.fetch = (_url, init) => new Promise(resolve => {
    resolvers.push({ body: JSON.parse(init.body), resolve });
  });
  try {
    const p1 = admin('setGroup', { ev: 'ta14', name: 'Alice', group: 'L1M' });
    const p2 = admin('setGroup', { ev: 'ta14', name: 'Bob', group: 'L1M' });
    assert.equal(resolvers.length, 2);
    // Request 1 succeeds while Request 2 is still in flight
    resolvers[0].resolve({
      json: () => Promise.resolve({
        ok: true,
        data: { ok: true, members: [{ name: 'Alice', gid: '1', rank: 'R4', power: 500e6, mt: 2000, s: { ta14: 'Yes' }, g: { ta14: 'L1M' } }], bear: [], kvk: [], reviews: [], settings: state.settings }
      })
    });
    await p1;
    // Request 2 fails -> flushAdmin() must still commit Request 1's state and renderAll
    resolvers[1].resolve({ json: () => Promise.resolve({ ok: false, error: 'L1 already has a pinned Main' }) });
    await assert.rejects(() => p2, /already has a pinned Main/);
    assert.equal(state.members.length, 1);
    assert.equal(state.members[0].g.ta14, 'L1M', 'Request 1 committed state must be applied even when Request 2 fails');
    assert.ok(renders >= 1, 'renderAll must run when pending committed state is flushed');
  } finally {
    hooks.renderAll = origRenderAll;
    globalThis.fetch = origFetch;
  }
});

await test('Code.gs audit fixes (PR B): kvkSync_ preservation, nested mpRoster_, GID safety, syncRoster order, backups, Bear/CMD/date, reminders', () => {
  const { ctx, sheets, props } = makeCodeGsSandbox({
    Roster: [
      ROSTER_HDR,
      ['Alpha', 'R4', 500000000, 'TG8', 2000, '1001', '', '', '', 'Yes', '', '', '', '', '', 'CMD', '', ''],
      ['Beta',  'R3', 400000000, 'TG7', 1800, '1002', '', '', '', 'No',  '', '', '', '', '', 'CMD', '', ''],
      ['Gamma', 'R3', 350000000, 'TG7', 1700, '1003', '', '', '', 'Yes', '', '', '', '', '', '',    '', '']
    ],
    Settings: [
      ['Setting', 'Value'],
      ['Admin password', ''],
      ['MightPulse API key', 'mp_test_key'],
      ['MightPulse kingdom', '745'],
      ['MightPulse alliance', 'HAZ'],
      ['Bear date', "'2027-01-10"]
    ],
    KvK: [
      ['Governor ID', 'Governor', 'Infantry', 'Cavalry', 'Archers', 'Arena heroes', 'MP updated', 'Joiner heroes', 'Joiners updated', 'Role', 'Availability'],
      ['1001', 'Alpha', 'T11 TG8', 'T11 TG7', 'T11 TG6', '[{"n":"Saul","st":5}]', '2026-12-20 10:00', '{}', '', 'ATK', 'Full']
    ],
    Bear: [
      ['Governor ID', 'Governor', 'Session', 'TG', 'Pin', 'Placed', 'Updated', 'Hit 1', 'Hit 2', 'Hit 3'],
      ['1001', 'Alpha', '14', 8, '', '', '2026-12-20', '2026-12-20|900000000', '', '']
    ],
    Attendance: [
      ['Date', 'Event', 'Present', 'Absent', 'Saved'],
      ["'2026-12-20", 'ta14', 'Alpha, Gamma', 'Beta', '2026-12-20 18:00 UTC']
    ]
  });

  // 1. date_() strips leading apostrophe
  assert.equal(ctx.date_("'2026-12-30"), '2026-12-30');
  assert.equal(ctx.settings_().bearDate, '2027-01-10');

  // 2. findRow_ rejects empty name
  assert.equal(ctx.findRow_(ctx.table_(), ''), -1);

  // 3. setGroup CMD ignores stale CMD on Beta (ta14 = 'No') so Gamma can become 2nd CMD
  const cmdRes = ctx.admin_({ op: 'setGroup', ev: 'ta14', name: 'Gamma', group: 'CMD' });
  assert.equal(cmdRes.ok, true, 'Gamma must be allowed as 2nd CMD when Beta is not signed up');

  // 4. bearSet allows clearing TG to '' and bearSwap rejects duplicate slots without appending ghost Bear rows
  ctx.admin_({ op: 'bearSet', name: 'Alpha', tg: '' });
  assert.equal(sheets.Bear._grid[1][3], '', 'TG must be clearable to empty string');
  const bearBefore = sheets.Bear._grid.length;
  assert.throws(() => ctx.admin_({ op: 'bearSwap', pins: [{ name: 'Alpha', slot: 1 }, { name: 'Gamma', slot: 1 }] }), /different/i);
  assert.equal(sheets.Bear._grid.length, bearBefore, 'Failed bearSwap must not append ghost Bear rows');

  // 5. kvkSync_ preserves existing troops/heroes on blank MP fields and parses array ranks via lb.board
  props.MIGHTPULSE_KEY = 'mp_test_key';
  ctx.UrlFetchApp.fetch = (url) => {
    if (/\/players\?/.test(url)) {
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          players: [
            { player: { governor_id: '1001' }, troops: {}, heroes: [], ranks: [{ board: 'mystic_trial', score: 2450 }] },
            { governor_id: '1002' } // empty stub -> must be skipped
          ],
          pending: 0
        })
      };
    }
    if (/\/alliances\/745\/HAZ/.test(url)) {
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          members_full: [
            { player: { governor_id: '1001', name: 'Alpha', power: 510000000, alliance_rank: 'R4', tc_level: 38 }, ranks: [{ board: 'mystic_trial', score: 2450 }] }
          ]
        })
      };
    }
    return { getResponseCode: () => 204, getContentText: () => '' };
  };
  const ks = ctx.kvkSync_(0, false);
  assert.equal(ks.updated, 1, 'Stub player with no fields must be skipped');
  assert.equal(sheets.KvK._grid[1][2], 'T11 TG8', 'Existing Infantry must NOT be wiped by empty MP troops');
  assert.equal(sheets.KvK._grid[1][5], '[{"n":"Saul","st":5}]', 'Existing Arena heroes must NOT be wiped by empty MP heroes');
  assert.equal(sheets.Roster._grid[1][4], 2450, 'Mystic Trial from array ranks (lb.board) must update Roster');
  const mpList = ctx.mpRoster_(true);
  assert.equal(mpList.length, 1);
  assert.equal(mpList[0].gid, '1001');
  assert.equal(mpList[0].mt, 2450);

  // 6. renameInAuxSheets_ updates Attendance sheet too
  ctx.admin_({ op: 'updatePlayer', name: 'Alpha', newName: 'AlphaPrime' });
  assert.equal(sheets.Attendance._grid[1][2], 'AlphaPrime, Gamma', 'Rename must update Attendance Present column');

  // 7. syncList_ never hijacks existing row with different GID, and syncRoster removes old before adding new
  const sr = ctx.admin_({
    op: 'syncRoster',
    list: [{ name: 'Beta', gid: '9999', power: 120000000, rank: 'R1', tc: 30, mt: 1000 }],
    remove: ['Beta']
  });
  assert.equal(sr.removed, 1);
  assert.equal(sr.added, 1);
  const betaRow = sheets.Roster._grid.slice(1).find(r => r[0] === 'Beta');
  assert.ok(betaRow && String(betaRow[5]) === '9999', 'New Beta (gid 9999) must survive after departing Beta (gid 1002) is removed first');

  // 8. restoreBackup_ pre-clears post-reset edits and skips deleted players without ghost KvK rows
  ctx.admin_({ op: 'newWeek', scope: 'ta' });
  ctx.admin_({ op: 'setSignup', name: 'Beta', s: { ta14: 'Yes' } }); // post-reset edit
  const nwBk = ctx.backupList_().find(b => b.kind === 'newWeek');
  ctx.admin_({ op: 'restoreBackup', id: nwBk.id });
  const betaAfterRestore = sheets.Roster._grid.slice(1).find(r => r[0] === 'Beta');
  assert.equal(betaAfterRestore[9], '', 'Post-reset TA signup must be pre-cleared when restoring earlier newWeek backup');

  ctx.admin_({ op: 'kvkReset' });
  const kvkBk = ctx.backupList_().find(b => b.kind === 'kvkReset');
  // Remove AlphaPrime from both KvK and Roster before restore -> restoreBackup must NOT append ghost KvK row
  ctx.admin_({ op: 'removePlayer', name: 'AlphaPrime' });
  const kvkRowsBefore = sheets.KvK._grid.length;
  ctx.admin_({ op: 'restoreBackup', id: kvkBk.id });
  assert.equal(sheets.KvK._grid.length, kvkRowsBefore, 'restoreBackup must not append ghost KvK rows for deleted players');

  // 9. checkReminders_ steps backward from future Bear date (2027-01-10 -> 2026-12-27) and prunes old REM_* keys
  props.DISCORD_WEBHOOK = 'https://discord.com/api/webhooks/123456/abcdef';
  props.DISCORD_REMINDERS = '1';
  props.REM_bear_2026_old = '1';
  props['REM_bear_2026-10-01_14_1h'] = '1'; // >30 days old -> must be pruned
  const sentMsgs = [];
  ctx.UrlFetchApp.fetch = (_url, opts) => {
    sentMsgs.push(JSON.parse(opts.payload).content);
    return { getResponseCode: () => 204, getContentText: () => '' };
  };
  // 2026-12-27 is 14 days (7 * 2d) before 2027-01-10; 13:15 UTC is 0.75h before 14:00 UTC -> 1h reminder!
  const remRes = ctx.checkReminders_(Date.UTC(2026, 11, 27, 13, 15, 0));
  assert.equal(remRes.sent, 1, 'Future reference date must step backward and fire 1h reminder');
  assert.equal(props['REM_bear_2026-10-01_14_1h'], undefined, 'REM_* key older than 30 days must be pruned');
  assert.match(sentMsgs[0], /Bear Hunt \(14:00 UTC\) starts in 1 hour/);
});

await test('Code.gs batchSignup & kvkBatch + frontend batch fallback', async () => {
  const { ctx, sheets } = makeCodeGsSandbox({
    Roster: [
      ROSTER_HDR,
      ['Alice', 'R4', 500000000, 'TG8', 2200, '1001', '', '', '', 'Yes', '', '', '', '', '', 'L1M', '', ''],
      ['Bob',   'R3', 400000000, 'TG7', 1900, '1002', '', '', '', '',    '', '', '', '', '', '',    '', '']
    ],
    Settings: [['Setting', 'Value'], ['Admin password', '']],
    KvK: [['Governor ID', 'Governor', 'Infantry', 'Cavalry', 'Archers', 'Arena heroes', 'MP updated', 'Joiner heroes', 'Joiners updated', 'Role']]
  });

  // 1. batchSignup atomic validation (throws without partial write on bad player)
  assert.throws(() => ctx.admin_({
    op: 'batchSignup', ev: 'ta14',
    updates: [{ name: 'Bob', val: 'Yes' }, { name: 'Ghost', val: 'Yes' }]
  }), /Player not found/);
  assert.equal(sheets.Roster._grid[2][9], '', 'Failed batchSignup must not partially write Bob');

  // 2. batchSignup success: sets Bob=Yes and clears Alice='' (also clearing Alice's g_ta14)
  const bs = ctx.admin_({
    op: 'batchSignup', ev: 'ta14',
    updates: [{ name: 'Bob', val: 'Yes' }, { name: 'Alice', val: '' }]
  });
  assert.equal(bs.ok, true);
  assert.equal(bs.updated, 2);
  assert.equal(sheets.Roster._grid[2][9], 'Yes');
  assert.equal(sheets.Roster._grid[1][9], '');
  assert.equal(sheets.Roster._grid[1][15], '', 'Leaving event via batchSignup must clear g_ta14');

  // 3. kvkBatch atomic validation & success (auto-creates K1 header)
  assert.throws(() => ctx.admin_({
    op: 'kvkBatch',
    entries: [{ name: 'Alice', avail: 'Full' }, { name: 'Bob', role: 'BADROLE' }]
  }), /Bad KvK role/);
  assert.equal(sheets.KvK._grid.length, 1, 'Failed kvkBatch must not create partial KvK rows');

  const kb = ctx.admin_({
    op: 'kvkBatch',
    entries: [{ name: 'Alice', avail: 'Full', role: 'ATK' }, { name: 'Bob', avail: 'Start' }]
  });
  assert.equal(kb.ok, true);
  assert.equal(kb.updated, 2);
  assert.equal(sheets.KvK._grid[0][10], 'Availability', 'kvkBatch must auto-create K1 Availability header');
  assert.equal(sheets.KvK._grid[1][9], 'ATK');
  assert.equal(sheets.KvK._grid[1][10], 'Full');
  assert.equal(sheets.KvK._grid[2][10], 'Start');

  // 4. Frontend KvK paste-list uses kvkBatch and falls back to kvkSet on Unknown tool
  resetState();
  resetDom(['kvkAdmin', 'toast']);
  state.admPass = 'secret';
  state.kvkPasteOpen = true;
  state.members = [
    { name: 'Alice', gid: '1001', rank: 'R4', power: 500e6, mt: 2200, mtSort: 2200, s: {}, g: {} },
    { name: 'Bob',   gid: '1002', rank: 'R3', power: 400e6, mt: 1900, mtSort: 1900, s: {}, g: {} }
  ];
  state.kvk = [];
  renderKvkAdmin(true);
  const ta = findAll(domIds.kvkAdmin, n => n.tagName === 'TEXTAREA')[0];
  ta.value = 'Alice\nBob';
  ta.dispatch('input');
  const applyBtn = findAll(domIds.kvkAdmin, n => n.tagName === 'BUTTON' && /^Apply .*2 change/.test(n.textContent))[0];
  assert.ok(applyBtn, 'Expected Apply button for 2 changes in KvK pasteListBox');
  const ops = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (_url, init) => {
    const b = JSON.parse(init.body);
    ops.push(b.op);
    if (b.op === 'kvkBatch') return Promise.resolve({ json: () => Promise.resolve({ ok: false, error: 'Unknown tool' }) });
    return Promise.resolve({ json: () => Promise.resolve({ ok: true, data: { ok: true, members: state.members, bear: [], kvk: state.kvk, reviews: [], settings: state.settings } }) });
  };
  try {
    applyBtn.click();
    await new Promise(r => setTimeout(r, 20));
    assert.deepEqual(ops, ['kvkBatch', 'kvkSet', 'kvkSet'], 'KvK paste must try kvkBatch first then fall back to kvkSet on Unknown tool');
  } finally {
    globalThis.fetch = origFetch;
  }
});

console.log('\nALL ' + passed + ' TESTS PASSED ✓\n');
