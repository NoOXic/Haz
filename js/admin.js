import { EVENTS, BEAR_GRID } from './data.js';
import { SL_EVENTS } from './sl-data.js';
import {
  state, hooks, $, el, clear, isEditing, fmtPow, fmtDmg, parseNum, norm, daysAgo,
  sstore, toast, copyText, twoTap, seg, sectorOf, attBadge, attSortScore, discordReady
} from './state.js';
import { mtTxt, byName, admin, flushAdmin, run, postDiscord } from './api.js';
import { taPlan, renderChips, groupCard, lanesCard, simpleCard, checkCard, linksText, exportPng, renderReview, renderReviewStats } from './ta.js';
import { slPlan } from './sl.js';
import { bearPlan, bearAll, bearStats, bearMoves } from './bear.js';
import { kvkPlan, kvkStats, drawKf, stopKvkSync } from './kvk.js';
import { renderPicker } from './home.js';
import { pasteListBox } from './paste.js';

const ADM_TITLES = {
  today: 'R4/R5',
  ta: 'Tri-Alliance Clash',
  sl: 'Swordland Showdown',
  bear: 'Bear Hunt',
  kvk: 'KvK',
  roster: 'Players',
  settings: 'Settings'
};

export function showAdmSec(){
  if (!ADM_TITLES[state.admSec]) state.admSec = 'today';
  Object.keys(ADM_TITLES).forEach(k => {
    const elSec = $('admSec-' + k);
    if (elSec) elSec.classList.toggle('hide', k !== state.admSec);
  });
  const nav = $('admNav');
  if (nav) nav.classList.toggle('hide', state.admSec === 'today');
  const title = $('admNavTitle');
  if (title) title.textContent = ADM_TITLES[state.admSec] || 'R4/R5';
}

export function openAdmSec(sec, extra){
  if (extra) extra();
  const target = ADM_TITLES[sec] ? sec : 'today';
  const fromToday = state.admSec === 'today' && target !== 'today';
  if (fromToday && hooks.writeUrl) hooks.writeUrl(false); // ensure base history entry is Today
  state.admSec = target;
  showAdmSec();
  if (hooks.writeUrl) hooks.writeUrl(fromToday);
  try { window.scrollTo(0, 0); } catch(e){}
}

export function goAdmBack(){
  if (typeof history !== 'undefined' && history.state && history.state.admPushed){
    history.back();
    return;
  }
  state.admSec = 'today';
  showAdmSec();
  if (hooks.writeUrl) hooks.writeUrl(false);
  try { window.scrollTo(0, 0); } catch(e){}
}

export function rosterAudit(){
  const byPow = (a, b) => (b.power - a.power) || a.name.localeCompare(b.name);
  const noMp = [], staleBear = [], noJoiners = [], noMt = [];
  const flagged = {};
  state.members.forEach(m => {
    const ks = kvkStats(m), bs = bearStats(m);
    if (!ks.has){ noMp.push(m); flagged[m.name] = 1; }
    if (bs.stale){ staleBear.push({ m, days: Math.floor(daysAgo(bs.updated)) }); flagged[m.name] = 1; }
    if (!Object.keys(ks.joiners).length){ noJoiners.push(m); flagged[m.name] = 1; }
    if (!m.mt){ noMt.push(m); flagged[m.name] = 1; }
  });
  noMp.sort(byPow);
  staleBear.sort((a, b) => (b.days - a.days) || a.m.name.localeCompare(b.m.name));
  noJoiners.sort(byPow);
  noMt.sort(byPow);
  return { noMp, staleBear, noJoiners, noMt, total: Object.keys(flagged).length };
}

export function rosterAuditText(au){
  const a = au || rosterAudit();
  const lines = ['**[HAZ] Roster Audit — Attention Needed**'];
  if (!a.total){
    lines.push('All ' + state.members.length + ' members are synced and up to date! ✓');
    return lines.join('\n');
  }
  if (a.noMp.length) lines.push('', 'No MightPulse data (' + a.noMp.length + ' — may have left or renamed):', a.noMp.map(m => m.name).join(', '));
  if (a.staleBear.length) lines.push('', 'Bear hits older than 30 days (' + a.staleBear.length + '):', a.staleBear.map(x => x.m.name + ' (' + x.days + 'd)').join(', '));
  if (a.noJoiners.length) lines.push('', 'No KvK joiner heroes (' + a.noJoiners.length + '):', a.noJoiners.map(m => m.name).join(', '));
  if (a.noMt.length) lines.push('', 'No Mystic Trial (' + a.noMt.length + '):', a.noMt.map(m => m.name).join(', '));
  return lines.join('\n');
}

export function rosterRemindersText(){
  const noMt = state.members.filter(m => !m.mt).map(m => m.name).sort((a,b) => a.localeCompare(b));
  const lines = ['**[HAZ] Roster Housekeeping**'];
  if (noMt.length) lines.push('', 'No Mystic Trial recorded (' + noMt.length + '):', noMt.join(', '));
  else lines.push('Everyone has Mystic Trial recorded! ✓');
  lines.push('', location.origin + location.pathname);
  return lines.join('\n');
}

// Shared countdown dates: rendered inside Settings
export function renderDatesCard(){
  const box = $('admDates'); if (!box) return;
  if (isEditing(box)) return; // keep date fields while R4/R5 is typing
  clear(box);
  const st = state.settings || {};
  const bInp = el('input',{type:'date',id:'admDateBear',value: st.bearDate || ''});
  const tInp = el('input',{type:'date',id:'admDateTa',value: st.taDate || ''});
  const sInp = el('input',{type:'date',id:'admDateSl',value: st.slDate || ''});
  const save = (bear, ta, sl, msg) => run(admin('setDates',{bearDate: bear, taDate: ta, slDate: sl}), msg);
  box.appendChild(el('div',{cls:'card'},[
    el('h2',{text:'Event dates'}),
    el('p',{cls:'small muted',style:'margin:0 0 8px',text: st.bearDate && st.taDate && st.slDate ? 'All 3 countdown dates are set for everyone on the Orders page.' : 'Set all 3 dates here so everyone sees accurate Bear, Clash, and Swordland timers.'}),
    el('div',{cls:'grid2'},[
      el('div',null,[ el('label',{cls:'f','for':'admDateBear',style:'margin-top:0',text:'Bear Hunt (every 2d)'}), bInp ]),
      el('div',null,[ el('label',{cls:'f','for':'admDateTa',style:'margin-top:0',text:'Clash (every 14d)'}), tInp ]),
      el('div',null,[ el('label',{cls:'f','for':'admDateSl',style:'margin-top:0',text:'Swordland (every 14d)'}), sInp ])
    ]),
    el('div',{cls:'btns'},[
      el('button',{type:'button',cls:'btn',text:'Save dates',onclick(){ save(bInp.value, tInp.value, sInp.value, 'Dates saved for everyone ✓'); }}),
      (st.bearDate || st.taDate || st.slDate) ? el('button',{type:'button',cls:'btn ghost',text:'Clear',onclick: twoTap(() => save('', '', '', 'Dates cleared'))}) : null
    ])
  ]));
}

export function renderAdmToday(){
  const box = $('admToday'); if (!box) return;
  clear(box);
  const p14 = taPlan('ta14'), p19 = taPlan('ta19'), s14 = slPlan('sl14'), s19 = slPlan('sl19'), bp = bearPlan(), kp = kvkPlan();
  const withDmg = bearAll().filter(x => !x.est).length, free = BEAR_GRID.slots.length - Object.keys(bp.taken).length;
  const moves = bearMoves(bp).length, au = rosterAudit();
  const st = state.settings || {}, dc = discordReady();
  const missingDates = [];
  if (!st.bearDate) missingDates.push('Bear');
  if (!st.taDate) missingDates.push('Clash');
  if (!st.slDate) missingDates.push('Swordland');
  const setDatesN = 3 - missingDates.length;

  const openSec = (sec, extra) => () => openAdmSec(sec, extra);

  // Actionable alerts (only shown when something needs attention)
  const alerts = [];
  const c14Need = p14.mode === 'compact' ? 1 : 2;
  const c19Need = p19.mode === 'compact' ? 1 : 2;
  const needCmd14 = p14.total > 0 && p14.cmd.length < c14Need;
  const needCmd19 = p19.total > 0 && p19.cmd.length < c19Need;
  if (needCmd14) alerts.push({ bad: true, text: 'TA 14:00: ' + p14.cmd.length + '/' + c14Need + ' Commander' + (c14Need > 1 ? 's' : '') + ' picked', fn: openSec('ta', () => { state.admEv = 'ta14'; renderAdmin(); }) });
  if (needCmd19) alerts.push({ bad: true, text: 'TA 19:00: ' + p19.cmd.length + '/' + c19Need + ' Commander' + (c19Need > 1 ? 's' : '') + ' picked', fn: openSec('ta', () => { state.admEv = 'ta19'; renderAdmin(); }) });
  if (moves > 0) alerts.push({ bad: false, text: 'Bear Hunt: ' + moves + ' city move' + (moves > 1 ? 's' : '') + ' not published yet', fn: openSec('bear') });
  if (au.noMp.length > 0) alerts.push({ bad: false, text: 'Players: ' + au.noMp.length + ' missing MightPulse data', fn: openSec('roster') });
  if (missingDates.length > 0) alerts.push({ bad: false, text: 'Settings: missing event date' + (missingDates.length > 1 ? 's' : '') + ' (' + missingDates.join(', ') + ')', fn: openSec('settings') });

  if (alerts.length){
    const ac = el('div',{cls:'card'},[ el('h2',{text:'Needs attention'}) ]);
    alerts.forEach(a => ac.appendChild(el('button',{type:'button',cls:'hub-alert' + (a.bad ? ' bad' : ''), onclick: a.fn},[
      el('span',{text: (a.bad ? '✗ ' : '• ') + a.text}),
      el('span',{cls:'hub-chev',text:'›'})
    ])));
    box.appendChild(ac);
  }

  const auditParts = [];
  if (au.noMp.length) auditParts.push(au.noMp.length + ' no MP');
  if (au.staleBear.length) auditParts.push(au.staleBear.length + ' stale Bear');
  if (au.noMt.length) auditParts.push(au.noMt.length + ' no MT');

  const setParts = [
    setDatesN === 3 ? 'Dates 3/3 ✓' : 'Dates ' + setDatesN + '/3',
    dc.main ? ('Discord ✓' + (dc.reminders ? ' · 24h/1h' : '')) : 'Discord off',
    'Resets & backups'
  ];

  const hubItem = (title, sub, fn, warn) => el('button',{type:'button',cls:'hub-item',onclick:fn},[
    el('div',{style:'min-width:0;flex:1'},[
      el('b',{text:title}),
      el('div',{cls:'sub' + (warn ? ' warn' : ''),text:sub})
    ]),
    el('span',{cls:'hub-chev','aria-hidden':'true',text:'›'})
  ]);

  const card = el('div',{cls:'card'},[
    el('h2',{text:'R4/R5'}),
    state.admPass && typeof state.admPass === 'object' ? el('div',{cls:'small muted',style:'margin:-2px 0 6px',text:'Signed in as owner: ' + state.admPass.name}) : null,
    hubItem('Tri-Alliance Clash', '14:00: ' + p14.fighting + '/30 · 19:00: ' + p19.fighting + '/30' + ((needCmd14 || needCmd19) ? ' · pick CMD' : ''), openSec('ta'), needCmd14 || needCmd19),
    hubItem('Swordland Showdown', '14:00: ' + s14.fighting + '/30 · 19:00: ' + s19.fighting + '/30', openSec('sl')),
    hubItem('Bear Hunt', withDmg + '/' + state.members.length + ' with damage · ' + free + ' free' + (moves ? ' · ' + moves + ' unpublished moves' : ''), openSec('bear'), moves > 0),
    hubItem('KvK', kp.reported + '/' + state.members.length + ' joiners · ' + ((kp.ATK || []).length + (kp.DEF || []).length) + ' rallies', openSec('kvk')),
    hubItem('Players', state.members.length + ' members' + (auditParts.length ? ' · ' + auditParts.join(' · ') : ' · all synced ✓'), openSec('roster'), au.noMp.length > 0 || au.staleBear.length > 0),
    hubItem('Settings', setParts.join(' · '), openSec('settings'), missingDates.length > 0)
  ]);
  box.appendChild(card);
}

export function renderRosterAudit(pickEdit){
  const box = $('admAudit'); if (!box) return;
  clear(box);
  const au = rosterAudit();
  if (!au.total){
    box.appendChild(el('div',{cls:'card'},[
      el('div',{cls:'ck ok',style:'margin:0',text:'✓ All ' + state.members.length + ' members are synced (MightPulse, Bear, KvK joiners, MT).'})
    ]));
    return;
  }

  const tabs = [
    { k: 'nomp', t: 'No MightPulse', n: au.noMp.length, hint: 'Not found in MightPulse troop data — may have left or renamed.' },
    { k: 'bear', t: 'Bear > 30d', n: au.staleBear.length, hint: 'Last Bear rally score is over 30 days old.' },
    { k: 'join', t: 'No joiners', n: au.noJoiners.length, hint: 'No KvK joiner heroes recorded yet.' },
    { k: 'nomt', t: 'No MT', n: au.noMt.length, hint: 'Mystic Trial is not filled in yet.' }
  ];
  const validTab = tabs.some(x => x.k === state.auditTab) ? state.auditTab : (tabs.find(x => x.n > 0) || tabs[0]).k;
  state.auditTab = validTab;

  const badgeBits = [];
  if (au.noMp.length) badgeBits.push(au.noMp.length + ' no MP');
  if (au.staleBear.length) badgeBits.push(au.staleBear.length + ' stale Bear');
  if (au.noJoiners.length) badgeBits.push(au.noJoiners.length + ' no joiners');
  if (au.noMt.length) badgeBits.push(au.noMt.length + ' no MT');

  const det = el('details',{cls:'card',open: state.admAuditOpen ? '' : null});
  det.addEventListener('toggle', () => { state.admAuditOpen = det.open; });
  det.appendChild(el('summary',{style:'cursor:pointer;font-weight:700'},[
    'Attention needed (' + au.total + ')',
    el('span',{cls:'small muted',style:'font-weight:500;margin-left:6px',text: badgeBits.join(' · ')})
  ]));

  const chips = el('div',{cls:'chips chips-wrap',style:'margin:10px 0 8px'});
  tabs.forEach(x => {
    chips.appendChild(el('button',{type:'button',cls:'chip' + (validTab === x.k ? ' on' : ''), onclick(){
      state.auditTab = x.k; state.admAuditOpen = true; renderRosterAudit(pickEdit);
    }},[ x.t, el('span',{cls:'n',text:String(x.n)}) ]));
  });
  det.appendChild(chips);

  const curTab = tabs.find(x => x.k === validTab) || tabs[0];
  det.appendChild(el('p',{cls:'small muted',style:'margin:0 0 6px',text: curTab.hint}));

  const list = el('div',{cls:'list',style:'max-height:280px'});
  const addPick = (m, tag) => {
    list.appendChild(el('button',{type:'button',cls:'pick',onclick(){
      if (pickEdit) pickEdit(m);
      if ($('admEdit')) setTimeout(() => $('admEdit').scrollIntoView({behavior:'smooth'}), 40);
    }},[
      el('span',{cls:'nm',text:m.name}),
      el('span',{cls:'tag',text:tag})
    ]));
  };

  if (validTab === 'nomp'){
    if (!au.noMp.length) list.appendChild(el('div',{cls:'empty small',text:'Everyone has MightPulse data ✓'}));
    au.noMp.forEach(m => addPick(m, m.rank + ' · ' + fmtPow(m.power) + (m.gid ? '' : ' · no GID')));
  } else if (validTab === 'bear'){
    if (!au.staleBear.length) list.appendChild(el('div',{cls:'empty small',text:'No Bear scores older than 30 days ✓'}));
    au.staleBear.forEach(x => addPick(x.m, x.m.rank + ' · ' + x.days + 'd old'));
  } else if (validTab === 'join'){
    if (!au.noJoiners.length) list.appendChild(el('div',{cls:'empty small',text:'Everyone has KvK joiner heroes ✓'}));
    au.noJoiners.forEach(m => addPick(m, m.rank + ' · ' + fmtPow(m.power)));
  } else {
    if (!au.noMt.length) list.appendChild(el('div',{cls:'empty small',text:'Everyone has Mystic Trial filled in ✓'}));
    au.noMt.forEach(m => addPick(m, m.rank + ' · ' + fmtPow(m.power)));
  }
  det.appendChild(list);

  det.appendChild(el('div',{cls:'btns',style:'margin-top:8px'},[
    el('button',{type:'button',cls:'btn ghost',text:'Copy audit list (Discord)',onclick(){ copyText(rosterAuditText(au), 'Roster audit copied ✓'); }}),
    au.noMt.length ? el('button',{type:'button',cls:'btn ghost',text:'Copy no-MT reminder',onclick(){ copyText(rosterRemindersText(), 'Roster reminder copied ✓'); }}) : null
  ]));
  box.appendChild(det);
}

function admEditSnap(m, bs){
  return {
    newName: m.name,
    rank: m.rank || 'R1',
    power: m.power ? String(m.power) : '',
    mt: m.mt ? String(m.mt) : '',
    ta14: (m.s && m.s.ta14) || '',
    ta19: (m.s && m.s.ta19) || '',
    sl14: (m.s && m.s.sl14) || '',
    sl19: (m.s && m.s.sl19) || '',
    viking: (m.s && m.s.viking) || '',
    vtroops: (m.s && m.s.vtroops) || '',
    bearPref: bs.pref || '',
    bearTg: bs.tg ? String(bs.tg) : ''
  };
}

function admEditSame(k, a, b){
  if (k === 'power') return (Number(parseNum(a)) || 0) === (Number(parseNum(b)) || 0);
  if (k === 'mt' || k === 'bearTg') return (Number(String(a == null ? '' : a).trim()) || 0) === (Number(String(b == null ? '' : b).trim()) || 0);
  if (k === 'newName') return String(a == null ? '' : a).trim() === String(b == null ? '' : b).trim();
  return String(a == null ? '' : a) === String(b == null ? '' : b);
}

export function renderAdmEdit(){
  const box = $('admEdit');
  if (isEditing(box)) return; // protect active edit fields during background refresh
  clear(box);
  const e = state.admEdit; box.classList.toggle('hide', !e); if (!e) return;
  const m = byName(e.name) || (e.pendingRename ? byName(e.pendingRename) : null);
  if (!m){ state.admEdit = null; box.classList.add('hide'); return; }
  e.name = m.name;
  const bs = bearStats(m), ks = kvkStats(m);
  const live = admEditSnap(m, bs);
  if (!e.orig || !e.vals || !e.dirty){
    e.orig = Object.assign({}, live);
    e.vals = Object.assign({}, live);
    e.dirty = {};
  } else {
    // Refresh untouched fields from current member/Bear data on every re-render
    Object.keys(live).forEach(k => {
      if (!e.dirty[k]){
        e.vals[k] = live[k];
        e.orig[k] = live[k];
      }
    });
  }
  const setField = (k, val) => {
    e.vals[k] = val;
    e.dirty[k] = !admEditSame(k, val, e.orig[k]);
  };

  box.appendChild(el('div',{cls:'who'},[
    el('b',{style:'font-size:18px',text:m.name}),
    el('button',{type:'button',cls:'link',text:'Close',onclick(){ state.admEdit=null; renderAdmEdit(); }})
  ]));

  // 1. Profile (persists edited inputs in state.admEdit across re-renders)
  const profSec = el('div',{cls:'ed-sec'},[ el('h3',{text:'Profile'}) ]);
  const makeInp = (id, lbl, val, type, onVal) => {
    const f = el('input',{id, type:type||'number', inputmode: type ? null : 'numeric', value: val == null ? '' : String(val)});
    f.addEventListener('input', () => onVal(f.value));
    return el('div',null,[ el('label',{cls:'f','for':id,text:lbl}), f ]);
  };
  const rk = el('select',{id:'edRank'});
  ['R1','R2','R3','R4','R5'].forEach(r => { const o = el('option',{text:r}); if (r === e.vals.rank) o.selected = true; rk.appendChild(o); });
  rk.addEventListener('change', () => setField('rank', rk.value));
  profSec.appendChild(el('div',{cls:'grid2'},[
    makeInp('edName','Name', e.vals.newName, 'text', v => setField('newName', v)),
    el('div',null,[el('label',{cls:'f','for':'edRank',text:'Rank'}), rk]),
    makeInp('edPower','Power', e.vals.power, null, v => setField('power', v)),
    makeInp('edMt','Mystic Trial', e.vals.mt, null, v => setField('mt', v))
  ]));
  box.appendChild(profSec);

  // 2. Weekly events
  const evSec = el('div',{cls:'ed-sec'},[ el('h3',{text:'Weekly events'}) ]);
  EVENTS.concat(SL_EVENTS).forEach(ev => evSec.appendChild(el('div',{cls:'row'},[el('span',{cls:'lbl',text:ev.short}), seg([{v:'Yes',t:'Yes',c:'yes'},{v:'No',t:'No',c:'no'}], e.vals[ev.k], v => { setField(ev.k, v); renderAdmEdit(); })])));
  evSec.appendChild(el('div',{cls:'row'},[el('span',{cls:'lbl',text:'Vikings'}), seg([{v:'Online',t:'On',c:'yes'},{v:'Offline',t:'Off',c:'mid'},{v:'No',t:'No',c:'no'}], e.vals.viking, v => { setField('viking', v); renderAdmEdit(); })]));
  evSec.appendChild(el('div',{cls:'row'},[el('span',{cls:'lbl',text:'Send troops'}), seg([{v:'Send',t:'Yes',c:'yes'},{v:'No',t:'No',c:'no'}], e.vals.vtroops, v => { setField('vtroops', v); renderAdmEdit(); })]));
  box.appendChild(evSec);

  // 3. Bear Hunt (session, True Gold, clear damage)
  const bearSec = el('div',{cls:'ed-sec'},[
    el('h3',{text:'Bear Hunt'}),
    el('div',{cls:'small muted',style:'margin-bottom:6px',text:'Score: ' + (bs.est ? '~' : '') + fmtDmg(bs.score) + (bs.entries ? ' (' + bs.entries + ' entries · ' + bs.updated + ')' : ' · no rally hits yet')})
  ]);
  bearSec.appendChild(el('div',{cls:'row'},[
    el('span',{cls:'lbl',text:'Session'}),
    seg([{v:'14',t:'14',c:'c14'},{v:'19',t:'19',c:'c19'},{v:'Both',t:'Both',c:'cboth'},{v:'No',t:'No',c:''}], e.vals.bearPref, v => { setField('bearPref', v); renderAdmEdit(); })
  ]));
  const bTg = el('input',{id:'edUnifiedTg',type:'number',inputmode:'numeric',min:'0',max:'8',value:e.vals.bearTg,placeholder:'0–8'});
  bTg.addEventListener('input', () => setField('bearTg', bTg.value));
  bearSec.appendChild(el('div',{cls:'row'},[
    el('label',{cls:'lbl','for':'edUnifiedTg',text:'True Gold (TG)'}),
    el('div',{style:'width:96px;flex:none'},[bTg])
  ]));
  bearSec.appendChild(el('button',{type:'button',cls:'btn ghost',text:'Add rally damage →',onclick(){
    state.bearEdit = m.name; openAdmSec('bear'); hooks.renderBear();
  }}));
  if (bs.entries){
    bearSec.appendChild(el('button',{type:'button',cls:'btn danger',text:'Delete Bear damage data',onclick: twoTap(() => run(admin('bearSet',{name:m.name, clearDmg:true}), 'Bear damage deleted'))}));
  }
  box.appendChild(bearSec);

  // 4. KvK heroes shortcut
  const jCnt = Object.keys(ks.joiners || {}).length;
  const kvkSec = el('div',{cls:'ed-sec'},[
    el('h3',{text:'KvK'}),
    el('div',{cls:'small muted',text: (ks.has ? 'Troops synced · ' : 'No MightPulse troops · ') + (jCnt ? jCnt + ' joiner hero' + (jCnt > 1 ? 'es' : '') : 'No joiner heroes recorded')}),
    el('button',{type:'button',cls:'btn ghost',text:'Edit KvK joiner heroes →',onclick(){
      hooks.setTab('kvk');
      if ($('kfName')) $('kfName').value = m.name;
      drawKf();
      if ($('kvkFormBox')){ $('kvkFormBox').open = true; setTimeout(() => $('kvkFormBox').scrollIntoView({behavior:'smooth'}), 50); }
    }})
  ]);
  box.appendChild(kvkSec);

  // Single Save: sends ONLY fields edited in this card (never overwrites concurrent changes)
  const saveAll = () => {
    const curM = byName(e.name);
    if (!curM){ state.admEdit = null; renderAdmEdit(); return; }
    const curLive = admEditSnap(curM, bearStats(curM));
    const changed = k => !!(e.dirty[k] && !admEditSame(k, e.vals[k], curLive[k]));

    const profPatch = {};
    if (changed('newName')){
      const nn = String(e.vals.newName || '').trim();
      if (!nn) return toast('Enter a name', true);
      profPatch.newName = nn;
    }
    if (changed('rank')) profPatch.rank = e.vals.rank;
    if (changed('power')) profPatch.power = Number(parseNum(e.vals.power)) || 0;
    if (changed('mt')) profPatch.mt = Number(String(e.vals.mt || '').trim()) || 0;

    const evPatch = {};
    ['ta14','ta19','sl14','sl19','viking','vtroops'].forEach(k => {
      if (changed(k)) evPatch[k] = e.vals[k];
    });

    const bearPatch = {};
    if (changed('bearPref')) bearPatch.pref = e.vals.bearPref;
    if (changed('bearTg')) bearPatch.tg = String(e.vals.bearTg || '').trim();

    const hasProf = Object.keys(profPatch).length > 0;
    const hasEv = Object.keys(evPatch).length > 0;
    const hasBear = Object.keys(bearPatch).length > 0;
    if (!hasProf && !hasEv && !hasBear) return toast('Nothing changed');

    if (document.activeElement && box.contains(document.activeElement) && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    const p = (async () => {
      let curName = curM.name;
      if (hasProf){
        if (profPatch.newName) e.pendingRename = profPatch.newName;
        try {
          await admin('updatePlayer', Object.assign({ name: curName }, profPatch));
        } finally {
          delete e.pendingRename;
        }
        if (profPatch.newName) curName = profPatch.newName;
      }
      if (hasEv) await admin('setSignup', { name: curName, s: evPatch });
      if (hasBear) await admin('bearSet', Object.assign({ name: curName }, bearPatch));
      const freshM = byName(curName) || curM;
      const freshSnap = admEditSnap(freshM, bearStats(freshM));
      // Reset originals & dirty flags cleanly after successful save
      state.admEdit = {
        name: curName,
        orig: Object.assign({}, freshSnap),
        vals: Object.assign({}, freshSnap),
        dirty: {}
      };
    })();
    if (saveBtn) saveBtn.disabled = true;
    run(p.then(() => { renderAdmEdit(); }), 'Player saved ✓').then(() => { if (saveBtn) saveBtn.disabled = false; });
  };
  const saveBtn = el('button',{type:'button',cls:'btn',text:'Save player',onclick:saveAll});
  box.appendChild(el('div',{cls:'ed-sec'},[
    saveBtn,
    el('button',{type:'button',cls:'btn danger',text:'Remove player',onclick:twoTap(() => { state.admEdit=null; run(admin('removePlayer',{name:m.name}),'Player removed'); })})
  ]));
}

export function renderDiscordCard(){
  const box = $('admDiscord'); if (!box) return;
  if (isEditing(box)) return; // protect webhook input while pasting
  clear(box);
  const dc = discordReady();
  const hasAny = !!(dc.main || dc.r4);
  const statusTxt = dc.main
    ? ('Connected ✓' + (dc.reminders ? ' · 24h/1h ON' : ''))
    : (dc.r4 ? 'R4 channel only ✓' : 'Not configured');
  const det = el('details', { cls: 'card', open: state.admDiscordOpen ? '' : null });
  det.addEventListener('toggle', () => { state.admDiscordOpen = det.open; });
  det.appendChild(el('summary', { style: 'cursor:pointer;font-weight:700' }, [
    'Discord & auto-reminders ',
    el('span', { cls: 'small muted', style: 'font-weight:500;margin-left:6px;color:' + (hasAny ? 'var(--yes)' : 'var(--muted)'), text: statusTxt })
  ]));
  det.appendChild(el('p', { cls: 'small muted', style: 'margin:8px 0', text: 'Webhook URLs are stored privately in Google Apps Script Properties (never in GitHub). Enables one-click "Post to Discord" (text + PNG) and hourly 24h / 1h reminders.' }));

  const wMain = el('input', {
    id: 'admWhMain', type: 'password', autocomplete: 'off',
    placeholder: dc.main ? 'Configured ✓ (paste new URL to replace)' : 'https://discord.com/api/webhooks/…'
  });
  const wR4 = el('input', {
    id: 'admWhR4', type: 'password', autocomplete: 'off',
    placeholder: dc.r4 ? 'R4 channel configured ✓ (paste to replace)' : 'Optional R4 channel webhook URL…'
  });
  let remOn = !!dc.reminders;
  const remRow = el('div', { cls: 'row', style: 'margin-top:8px' }, [
    el('span', { cls: 'lbl', text: 'Auto reminders (24h & 1h before Bear/Clash/SL)' }),
    seg([{ v: true, t: 'On', c: 'yes' }, { v: false, t: 'Off', c: 'no' }], remOn, v => {
      if (v !== true && v !== false) return; // ignore re-tapping already active On/Off
      if (v === remOn) return;
      remOn = v;
      run(admin('discordConfig', { reminders: remOn }).then(r => {
        if (remOn && r && r.trigger === 'manual') toast('Saved ✓ Add hourly trigger for hourlyDiscordReminders in Apps Script');
      }), remOn ? 'Auto reminders enabled ✓' : 'Auto reminders turned off');
    })
  ]);

  det.appendChild(el('label', { cls: 'f', 'for': 'admWhMain', text: 'Main channel Discord webhook' }));
  det.appendChild(wMain);
  det.appendChild(el('label', { cls: 'f', 'for': 'admWhR4', text: 'R4 channel webhook (optional)' }));
  det.appendChild(wR4);
  det.appendChild(remRow);

  const btns = [
    el('button', { type: 'button', cls: 'btn', text: 'Save webhook', onclick(){
      const patch = {};
      if (wMain.value.trim()) patch.webhook = wMain.value.trim();
      if (wR4.value.trim()) patch.webhookR4 = wR4.value.trim();
      if (!Object.keys(patch).length) return toast('Paste a Discord webhook URL first', true);
      if (document.activeElement && box.contains(document.activeElement) && typeof document.activeElement.blur === 'function') document.activeElement.blur();
      run(admin('discordConfig', patch).then(() => { wMain.value = ''; wR4.value = ''; }), 'Discord webhook saved ✓');
    } }),
    hasAny ? el('button', { type: 'button', cls: 'btn ghost', text: 'Send test message', onclick(){
      postDiscord({ channel: dc.main ? 'main' : 'r4', text: '**[HAZ] Test message** — Discord webhook is connected! ✓', okMsg: 'Test message sent to Discord ✓' });
    } }) : null,
    hasAny ? el('button', { type: 'button', cls: 'btn ghost', text: 'Remove webhook', onclick: twoTap(() => run(admin('discordConfig', { webhook: '', webhookR4: '', reminders: false }), 'Discord webhook removed')) }) : null
  ];
  det.appendChild(el('div', { cls: 'btns', style: 'margin-top:8px' }, btns));
  box.appendChild(det);
}

export function renderBackupsCard(){
  const box = $('admBackups'); if (!box) return;
  clear(box);
  const bks = state.backups || [];
  const card = el('div', { cls: 'card' }, [
    el('h2', { text: 'Recent backups (Undo reset)' }),
    el('p', { cls: 'small muted', style: 'margin:0 0 8px', text: bks.length ? 'Saved automatically before every New week or KvK reset. Tap Restore twice to roll back.' : 'No backups saved yet. One will be created automatically before your next reset.' })
  ]);
  bks.forEach(b => {
    const restoreBtn = el('button', { type: 'button', cls: 'btn ghost', style: 'width:auto;min-height:38px;margin:0;padding:6px 12px;flex:none', text: 'Restore' });
    restoreBtn.addEventListener('click', twoTap(() => run(admin('restoreBackup', { id: b.id }), 'Restored: ' + b.label + ' ✓')));
    card.appendChild(el('div', { cls: 'hevt' }, [
      el('div', null, [
        el('b', { style: 'font-size:15px', text: b.label || b.kind }),
        el('div', { cls: 'small muted', text: b.ts })
      ]),
      restoreBtn
    ]));
  });
  box.appendChild(card);
}

export function renderAdmin(){
  const on = state.admPass !== null;
  $('loginCard').classList.toggle('hide', on);
  $('admPanel').classList.toggle('hide', !on);
  if (!on) return;
  showAdmSec();
  renderAdmToday();
  renderDatesCard();
  renderDiscordCard();
  renderBackupsCard();

  const ev = state.admEv;
  const topBox = $('admTaTop');
  if (topBox){
    clear(topBox);
    const topCard = el('div',{cls:'card'});
    const chips = el('div',{cls:'chips chips-wrap'});
    renderChips(chips, ev, k => { state.admEv = k; renderAdmin(); }, true);
    topCard.appendChild(chips);
    if (ev !== 'viking'){
      const cur = sectorOf(ev), secSeg = el('div',{cls:'seg'});
      ['A','B','C'].forEach(s => secSeg.appendChild(el('button',{type:'button',cls: s===cur?'on':null, text:s, onclick(){ run(admin('setSector',{ev, sector:s}), 'Start sector '+s+' saved'); }})));
      topCard.appendChild(el('div',{cls:'row',style:'padding:8px 0 0;border-bottom:0;border-top:1px solid var(--line);margin-top:6px'},[
        el('div',null,[el('div',{cls:'lbl',text:'Start sector'}), el('div',{cls:'small muted',text:'HQ letter on the map.'})]),
        secSeg
      ]));
    }
    topBox.appendChild(topCard);
  }

  $('admWhoBox').classList.toggle('hide', ev === 'viking');
  if (ev !== 'viking'){
    const p = taPlan(ev);
    const evShort = EVENTS.filter(e => e.k === ev)[0].short;
    const step1Tab = state.admTaStep1 === 'manual' ? 'manual' : 'paste';
    $('admWhoSum').textContent = '1. Roster — ' + evShort + ' (' + p.total + ' selected)';

    const tabsBox = $('admTaStep1Tabs');
    if (tabsBox){
      clear(tabsBox);
      tabsBox.appendChild(seg([
        { v: 'paste', t: 'Paste Discord', c: '' },
        { v: 'manual', t: 'Pick manually', c: '' }
      ], step1Tab, v => {
        if (!v || v === step1Tab) return;
        state.admTaStep1 = v;
        renderAdmin();
      }));
    }
    const tpBox = $('admTaPaste'), manBox = $('admTaManual');
    if (tpBox) tpBox.classList.toggle('hide', step1Tab !== 'paste');
    if (manBox) manBox.classList.toggle('hide', step1Tab !== 'manual');

    if (step1Tab === 'paste' && tpBox && !isEditing(tpBox)){
      clear(tpBox);
      tpBox.appendChild(pasteListBox({
        inline: true,
        hint: 'Paste names from Discord. Defaults to Add; pick "Replace" to keep ONLY the pasted players in ' + evShort + '.',
        members: state.members,
        actions: [
          { v: 'Yes', t: 'Add to ' + evShort },
          { v: 'replace', t: 'Replace (only pasted)' },
          { v: '', t: 'Move to bench' }
        ],
        defaultAction: 'Yes',
        isAlready: (m, act) => (m.s[ev] === 'Yes') === (act === 'Yes' || act === 'replace'),
        getRemovals: (matched, act) => {
          if (act !== 'replace') return [];
          const keep = {}; matched.forEach(m => { keep[m.name] = 1; });
          return state.members.filter(m => m.s[ev] === 'Yes' && !keep[m.name]);
        },
        async onApply(list2, act, onProgress, removals){
          const rem = removals || [];
          const total = list2.length + rem.length;
          const setVal = act === '' ? '' : 'Yes';
          const updates = list2.map(m => ({ name: m.name, val: setVal }))
            .concat(rem.map(m => ({ name: m.name, val: '' })));
          if (!updates.length) return;
          let done = 0;
          try {
            onProgress(updates.length, total);
            await admin('batchSignup', { ev, updates }, { silent: true });
            list2.forEach(m => { m.s[ev] = setVal; if (!setVal) m.g[ev] = ''; });
            rem.forEach(m => { m.s[ev] = ''; m.g[ev] = ''; });
            done = updates.length;
          } catch (e) {
            if (!/Unknown tool/i.test(String(e && e.message || e))) throw e;
            for (let i = 0; i < list2.length; i++){
              const m = list2[i];
              onProgress(++done, total);
              const patch = {}; patch[ev] = setVal;
              await admin('setSignup', { name: m.name, s: patch }, { silent: true });
              m.s[ev] = setVal; if (!setVal) m.g[ev] = '';
            }
            for (let j = 0; j < rem.length; j++){
              const m = rem[j];
              onProgress(++done, total);
              const patch = {}; patch[ev] = '';
              await admin('setSignup', { name: m.name, s: patch }, { silent: true });
              m.s[ev] = ''; m.g[ev] = '';
            }
          } finally {
            flushAdmin();
          }
          if (document.activeElement && tpBox.contains(document.activeElement) && typeof document.activeElement.blur === 'function') document.activeElement.blur();
          hooks.renderAll();
          toast('Updated ' + done + ' player' + (done > 1 ? 's' : '') + ' for ' + evShort + ' ✓');
        }
      }));
    }

    drawAdmWhoList();
  }

  const ap = $('admPlan'); clear(ap);
  if (ev !== 'viking'){
    const pl = taPlan(ev);
    const pubCard = checkCard(ev, pl);
    const h2 = pubCard.firstChild;
    if (h2) h2.textContent = '2. Plan & publish';
    pubCard.appendChild(el('button',{type:'button',cls:'btn',text:'Post Clash plan to Discord',onclick(){
      exportPng(ev, (cv, fname) => postDiscord({
        text: linksText(ev),
        pngBase64: cv.toDataURL('image/png'),
        filename: fname,
        okMsg: 'Clash plan + PNG posted to Discord ✓'
      }));
    }}));
    pubCard.appendChild(el('div',{cls:'btns'},[
      el('button',{type:'button',cls:'btn ghost',text:'Copy personal links',onclick(){ copyText(linksText(ev), 'Links copied ✓ Paste into Discord'); }}),
      el('button',{type:'button',cls:'btn ghost',text:'Export PNG',onclick(){ exportPng(ev); }})
    ]));
    pubCard.appendChild(el('p',{cls:'small muted',style:'margin:8px 0 0',text:'Pin any role (📌) via the dropdown next to a player. Auto places the rest by Mystic Trial, plus up to 100 for T11 troops.'}));
    ap.appendChild(pubCard);
    ap.appendChild(groupCard('CMD', pl.cmd, ev, true, pl.mode));
    ap.appendChild(lanesCard('strike', pl, ev, sectorOf(ev), true));
    ap.appendChild(lanesCard('hold', pl, ev, sectorOf(ev), true));
    if (pl.mode !== 'compact' || pl.force.length) ap.appendChild(groupCard('SF', pl.force, ev, true, pl.mode));
    if (pl.mode === 'full' || pl.rt1.length) ap.appendChild(groupCard('RT1', pl.rt1, ev, true, pl.mode));
    if (pl.mode === 'full' || pl.rt2.length) ap.appendChild(groupCard('RT2', pl.rt2, ev, true, pl.mode));
    if (pl.subs.length) ap.appendChild(simpleCard('Substitutes', pl.subs, 'Fill empty places at the start. Matchmaking counts the squad power of the top 20 governors, substitutes included: keep only confirmed players here.', ev, true, pl.mode));
    if (pl.reserve.length) ap.appendChild(simpleCard('Reserve', pl.reserve, 'No place this time.', ev, true, pl.mode));
  } else {
    ap.appendChild(el('div',{cls:'card'},[
      el('h2',{text:'Vikings'}),
      el('p',{cls:'small muted',style:'margin:0 0 8px',text:'Set Online / Offline per player in R4/R5 → Players.'}),
      el('button',{type:'button',cls:'btn ghost',text:'Open Players',onclick(){ openAdmSec('roster'); }})
    ]));
  }
  if ($('reviewBox')) $('reviewBox').classList.toggle('hide', ev === 'viking');
  if (!$('reviewBox').open) renderReview(); else renderReviewStats();
  renderRosterAudit(pickAdmEdit);
  drawAdmPickList();
  renderAdmEdit();
}

function pickAdmEdit(m){
  state.admEdit = { name: m.name };
  if ($('admSearch')) $('admSearch').value = '';
  drawAdmPickList();
  renderAdmEdit();
}

function drawAdmPickList(){
  if (!$('admPickList') || !$('admSearch')) return;
  renderPicker($('admPickList'), $('admSearch').value, pickAdmEdit);
}

function drawAdmWhoList(){
  const ev = state.admEv, list = $('admWhoList'), fb = $('admWhoFilter');
  if (!list || !fb || ev === 'viking') return;
  const keepTop = list.scrollTop; clear(list);
  const q = norm(($('admWhoSearch') && $('admWhoSearch').value) || '').trim(), wf = state.whoFilter || 'all', relSort = !!state.whoRelSort;
  const nSel = state.members.filter(m => m.s[ev] === 'Yes').length;
  clear(fb);
  fb.appendChild(seg([{v:'all',t:'All ('+state.members.length+')',c:''},{v:'sel',t:'Selected ('+nSel+')',c:'yes'},{v:'bench',t:'Bench ('+(state.members.length-nSel)+')',c:'mid'}], wf, v => { state.whoFilter = v || 'all'; drawAdmWhoList(); }));
  fb.appendChild(el('button',{type:'button',cls:'chip' + (relSort ? ' on' : ''),style:'margin-top:6px',text: relSort ? '✓ Reliable first' : 'Sort: Reliable first',onclick(){ state.whoRelSort = !state.whoRelSort; drawAdmWhoList(); }}));
  state.members.slice().sort((a,b) => (relSort ? (attSortScore(b.name) - attSortScore(a.name)) : 0) || (b.mtSort-a.mtSort) || (b.power-a.power))
    .filter(m => !q || norm(m.name).indexOf(q) >= 0)
    .filter(m => wf === 'all' || (wf === 'sel') === (m.s[ev] === 'Yes'))
    .forEach(m => {
      const yes = m.s[ev] === 'Yes';
      list.appendChild(el('button',{type:'button',cls:'pick' + (yes ? ' sel' : ''), onclick(){
        const old = m.s[ev], oldPin = m.g[ev], val = yes ? '' : 'Yes', patch = {}; patch[ev] = val;
        m.s[ev] = val; if (!val) m.g[ev] = ''; hooks.renderAll();
        admin('setSignup',{name:m.name, s:patch}).catch(e => { m.s[ev] = old; m.g[ev] = oldPin; hooks.renderAll(); toast(e.message, true); });
      }},[ el('span',{cls:'nm'},[ el('span',{style:'display:inline-block;width:22px;color:'+(yes?'var(--gold)':'var(--muted)'),text: yes ? '✓' : '○'}), m.name, attBadge(m.name) ]), el('span',{cls:'tag',text:m.rank+' · MT '+mtTxt(m)}) ]));
    });
  list.scrollTop = keepTop;
}

/* ---------- roster sync ---------- */
function parseRoster(txt){
  const out = [];
  String(txt||'').split(/\r?\n/).forEach(line => {
    if (!line.trim()) return;
    const parts = line.split(/\t|;|\||,\s+/).map(x => x.trim()).filter(x => x !== '');
    if (!parts.length) return;
    const name = parts.shift(); if (/^(governor|name|ник|имя)$/i.test(name)) return;
    const p = {name:name.slice(0,40)}, nums = [];
    parts.forEach(x => { if (/^R[1-5]$/i.test(x)) p.rank = x.toUpperCase(); else if (/^[0-9.,\s]+[KMB]?$/i.test(x)) nums.push(parseNum(x)); });
    if (nums[0]) p.power = nums[0]; if (nums[1]) p.mt = nums[1];
    out.push(p);
  });
  return out;
}

function renderSyncPreview(fromApi){
  const box = $('syncPreview'); clear(box);
  const list = Array.isArray(fromApi) ? fromApi : parseRoster($('syncText').value);
  if (!list.length){ box.appendChild(el('div',{cls:'ck warn',text:'Nothing to read. One player per line: Name, Power, MT, Rank.'})); return; }
  const seen = {}, added = [], changed = [];
  let same = 0;
  list.forEach(p => {
    const m = (p.gid && state.members.filter(x => x.gid && x.gid === String(p.gid))[0]) ||
              state.members.filter(x => norm(x.name).trim() === norm(p.name).trim())[0];
    if (!m){ seen[norm(p.name).trim()] = 1; added.push(p.name); return; }
    seen[norm(m.name).trim()] = 1;
    const d = [];
    if (norm(m.name).trim() !== norm(p.name).trim()) d.push('name → ' + p.name);
    if (p.power && Number(p.power) !== m.power) d.push('power ' + fmtPow(m.power) + '→' + fmtPow(Number(p.power)));
    if (p.mt && Number(p.mt) !== m.mt) d.push('MT ' + mtTxt(m) + '→' + p.mt);
    if (p.rank && p.rank !== m.rank) d.push(m.rank + '→' + p.rank);
    if (d.length) changed.push(m.name + ': ' + d.join(', ')); else same++;
  });
  const gone = state.members.filter(m => !seen[norm(m.name).trim()]);
  box.appendChild(el('div',{cls:'ck ok',text:list.length + ' lines read · ' + added.length + ' new · ' + changed.length + ' changed · ' + same + ' unchanged'}));
  if (added.length) box.appendChild(el('div',{cls:'ck warn',text:'New: ' + added.join(', ')}));
  if (changed.length) box.appendChild(el('div',{cls:'ck warn',text:'Changed: ' + changed.slice(0,12).join(' · ') + (changed.length > 12 ? ' · and ' + (changed.length-12) + ' more' : '')}));
  const rm = el('div',{cls:'chk'});
  if (gone.length){
    box.appendChild(el('div',{cls:'small muted',style:'margin-top:8px',text: Array.isArray(fromApi) ? 'Not in the alliance on MightPulse (' + gone.length + '). Probably left. Tick the ones to remove:' : 'Not in your list (' + gone.length + '). Tick only players who really left. If you pasted part of the list, tick nobody:'}));
    gone.forEach(m => rm.appendChild(el('label',null,[ el('input',{type:'checkbox',value:m.name}), m.name ])));
    box.appendChild(rm);
  }
  box.appendChild(el('button',{type:'button',cls:'btn',text:'Apply',onclick(){
    const remove = []; rm.querySelectorAll('input:checked').forEach(i => remove.push(i.value));
    const b = this; b.disabled = true;
    admin('syncRoster',{list, remove}).then(r => {
      toast('Roster updated ✓ +' + (r.added||0) + ' new · ' + (r.updated||0) + ' changed · ' + (r.removed||0) + ' removed');
      if (!Array.isArray(fromApi)) $('syncText').value = ''; clear(box);
    }).catch(e => { b.disabled = false; toast(e.message||'Error', true); });
  }}));
}

export function initAdminEvents(){
  if ($('admBackBtn')) $('admBackBtn').addEventListener('click', goAdmBack);
  showAdmSec();
  $('admWhoSearch').addEventListener('input', () => drawAdmWhoList());
  $('admSearch').addEventListener('input', () => drawAdmPickList());
  $('loginBtn').addEventListener('click', function(){
    const pw = $('admPass').value; if (!pw) return;
    state.admPass = pw; const b = this; b.disabled = true;
    admin('check').then(() => { sstore('haz_adm', pw); toast('Logged in ✓'); })
      .catch(e => { state.admPass = null; toast(e.message, true); })
      .then(() => { b.disabled = false; hooks.renderAll(); });
  });
  $('logoutBtn').addEventListener('click', () => {
    stopKvkSync();
    state.admPass = null; state.admSec = 'today'; sstore('haz_adm', null); $('admPass').value='';
    hooks.writeUrl();
    hooks.renderAll();
  });
  $('ownBtn').addEventListener('click', function(){
    const nm = $('ownName').value.trim(), pin = $('ownPin').value.trim(), pw = $('ownPass').value;
    if (!nm || !/^\d{4}$/.test(pin)) return toast('Type your governor name and a 4-digit PIN', true);
    state.admPass = {name: nm, pin, pass: pw}; const b = this; b.disabled = true;
    admin('check').then(() => { state.admPass = {name: nm, pin}; sstore('haz_adm', JSON.stringify(state.admPass)); $('ownPin').value = ''; $('ownPass').value = ''; toast('Logged in as owner ✓'); })
      .catch(e => { state.admPass = null; toast(e.message, true); })
      .then(() => { b.disabled = false; hooks.renderAll(); });
  });
  if ($('clearTaBtn')) $('clearTaBtn').addEventListener('click', twoTap(() => run(admin('newWeek', {scope:'ta'}), 'Clash sign-ups cleared (backup saved)')));
  if ($('clearSlBtn')) $('clearSlBtn').addEventListener('click', twoTap(() => run(admin('newWeek', {scope:'sl'}), 'Swordland sign-ups cleared (backup saved)')));
  if ($('clearKvkBtn')) $('clearKvkBtn').addEventListener('click', twoTap(() => run(admin('kvkReset'), 'KvK roles & availability cleared ✓ (backup saved)')));
  $('weekBtn').addEventListener('click', twoTap(() => run(admin('newWeek'),'New week started (backup saved)')));
  $('addBtn').addEventListener('click', () => {
    const n = $('addName').value.trim(); if (!n) return toast('Enter a name', true);
    run(admin('addPlayer',{name:n, rank:$('addRank').value, mt:$('addMt').value, power:$('addPower').value, tc:$('addTc').value}).then(() => {
      ['addName','addMt','addPower','addTc'].forEach(i => { $(i).value = ''; });
    }), 'Player added ✓');
  });
  $('syncCheck').addEventListener('click', () => renderSyncPreview());
  $('mpBtn').addEventListener('click', function(){
    const b = this; b.disabled = true; b.textContent = 'Loading all members + MT…';
    admin('mpFetch').then(r => renderSyncPreview(r.list || []), e => toast(e.message || 'MightPulse error', true))
      .then(() => { b.disabled = false; b.textContent = 'Load from MightPulse (all members + MT)'; });
  });
}
