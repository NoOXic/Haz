import { EVENTS, TA_GROUPS } from './data.js';
import {
  state, hooks, $, el, clear, fmtDmg, norm, ordinal, firstSentence,
  store, load, copyText, meLink, sectorOf,
  hasLocalOffset, utcToLocal, fmtSlot, tzLabel, getEventDates, saveLocalEventDates,
  nextCountdown, fmtCountdown
} from './state.js';
import { byName, saveMe, isAdm } from './api.js';
import { taPlan, roleOf, resolveText } from './ta.js';
import { slPlan, slHomeNodes } from './sl.js';
import { bearPlan, bearStats, bearRank, slotById } from './bear.js';
import { kvkHomeNode } from './kvk.js';

export function renderPicker(listNode, query, onPick){
  clear(listNode);
  const q = norm(query).trim(); if (!q) return;
  const hits = state.members.filter(m => norm(m.name).indexOf(q) >= 0).slice(0, 30);
  if (!hits.length){ listNode.appendChild(el('div',{cls:'empty small',text:'No player found. Ask R4/R5 to add you.'})); return; }
  hits.forEach(m => listNode.appendChild(el('button',{type:'button',cls:'pick', onclick(){ onPick(m); }},[
    el('span',{cls:'nm',text:m.name}),
    el('span',{cls:'tag',text:m.rank + (m.mt ? ' · MT ' + m.mt : '')})
  ])));
}

export function sealCard(seal, sealCls, title, lead, leadCls, lines, linkText, go){
  const body = el('div',{style:'min-width:0;flex:1'},[
    el('h2',{text:title}),
    lead ? el('div',{cls:'lead ' + (leadCls || ''),text:lead}) : null
  ]);
  lines.forEach(t => { if (t) body.appendChild(el('p',{text:t})); });
  if (linkText) body.appendChild(el('button',{type:'button',cls:'link',style:'padding:6px 0 0;font-size:15px',text:linkText,onclick:go}));
  return el('article',{cls:'card ocard'},[
    el('div',{cls:'seal ' + sealCls},[ el('small',{text:seal[0]}), el('b',{cls: String(seal[1]).length >= 4 ? 'long' : null, text:seal[1]}) ]),
    body
  ]);
}

function bearHomeNode(m){
  const plan = bearPlan(), st = bearStats(m), id = plan.placed[m.name], sl = id ? slotById(id) : null, ses = plan.session[m.name];
  const signed = ['14','19','Both'].indexOf(st.pref) >= 0;
  const adm = isAdm();
  const open = () => {
    hooks.setTab('bear');
    if (!sl && adm && $('bearFormBox')){ $('bearFormBox').open = true; setTimeout(() => $('bearFormBox').scrollIntoView({behavior:'smooth'}), 50); }
  };
  if (!sl) return sealCard(['PLACE','–'], 'blank', 'Bear Hunt', signed ? 'No place yet' : 'Not signed up yet', null,
    [ signed ? 'R4/R5 publish the places before the hunt.' : 'Ask R4/R5 on Discord to set your 14:00 / 19:00 session and rally hits.' ],
    !signed && adm ? 'Set session (R4/R5)' : 'Open Bear Hunt', open);
  const rk = bearRank(m), row = ['', 'First row', 'Second row', 'Third row', 'Fourth row', 'Outer row'][sl.ring] || 'Outer row';
  const mv = st.row && st.row.placed && st.row.placed !== id ? 'Moved: you were on place ' + st.row.placed + '.' : null;
  const score = st.entries ? 'Rally score ' + fmtDmg(st.score) + (rk ? ', ' + ordinal(rk.pos) + ' of ' + rk.of : '') + '.' : 'No rally hits yet: your place is a guess from Mystic Trial.';
  const trapLead = (ses === '19' ? 'Trap 1 · ' + fmtSlot(19) : 'Trap 2 · ' + fmtSlot(14)) + (st.pref === 'Both' ? ' (you said both)' : '');
  return sealCard(['PLACE', String(id)], ses === '19' ? '' : 'red', 'Bear Hunt', trapLead,
    ses === '19' ? 'blue' : 'red', [ row + ' from the trap. ' + score, mv ], 'Show me on the map', () => {
      state.bearFit = false; store('haz_bfit', ''); state.bearView = 'all'; state.bearSel = id; state.bearJump = ses;
      hooks.setTab('bear'); hooks.renderBear();
    });
}

function buildCountdownBar(label, opts){
  const cd = nextCountdown(opts);
  if (!cd) return null;
  const slotStr = fmtSlot(cd.hour);
  const slotEl = el('span',{cls:'small muted',text: slotStr});
  const valEl = el('span',{
    cls:'cdt',
    'data-cd-hours': (opts.hours || [cd.hour]).join(','),
    'data-cd-date': opts.dateStr || '',
    'data-cd-step': String(opts.stepDays || 0),
    text: cd.live ? 'LIVE NOW' : 'in ' + fmtCountdown(cd.diffMs)
  });
  return {
    diffMs: cd.live ? -1 : cd.diffMs,
    node: el('div',{cls:'cdbar'},[
      el('div',{cls:'cdlbl'},[
        el('b',{text: label}),
        slotEl
      ]),
      valEl
    ])
  };
}

export function updateCountdownNodes(){
  if (document.hidden) return;
  document.querySelectorAll('[data-cd-hours]').forEach(node => {
    const hours = String(node.getAttribute('data-cd-hours') || '').split(',').map(Number).filter(x => !isNaN(x));
    const dateStr = node.getAttribute('data-cd-date') || '';
    const stepDays = Number(node.getAttribute('data-cd-step') || 0);
    const cd = nextCountdown({ hours: hours.length ? hours : [14], dateStr, stepDays });
    if (!cd) return;
    node.textContent = cd.live ? 'LIVE NOW' : 'in ' + fmtCountdown(cd.diffMs);
    const lbl = node.parentElement && node.parentElement.querySelector('.cdlbl .muted');
    if (lbl) lbl.textContent = fmtSlot(cd.hour);
  });
}

export function renderMyRoles(name){
  const box = $('myRoles'); clear(box);
  const head = $('ordersHead'); clear(head);
  const m = byName(name); if (!m) return;
  const d = new Date();
  const tz = hasLocalOffset() ? (' Local times shown' + (tzLabel() ? ' (' + tzLabel() + ')' : '') + '.') : ' Times in UTC.';
  head.appendChild(el('div',{cls:'pagehead'},[
    el('h1',{text:'Your orders'}),
    el('p',{text: d.toLocaleDateString('en-GB',{weekday:'long', day:'numeric', month:'long', timeZone:'UTC'}) + '.' + tz})
  ]));
  head.appendChild(bearHomeNode(m));
  const kn = kvkHomeNode(m, sealCard); if (kn) head.appendChild(kn);
  let any = false;
  const slCards = slHomeNodes(m, sealCard);
  if (slCards.length){ any = true; slCards.forEach(card => head.appendChild(card)); }
  EVENTS.forEach(ev => {
    if (m.s[ev.k] !== 'Yes') return; any = true;
    const r = roleOf(ev.k, m.name), home = sectorOf(ev.k);
    const leg = (ev.k === 'ta14' ? 'Legion 1 · ' + fmtSlot(14) : 'Legion 2 · ' + fmtSlot(19));
    const go = () => {
      state.battleMode = 'ta'; state.battleModeTouched = true; state.ev = ev.k;
      hooks.setTab('ta','plan');
      if (r && r.key && r.key !== 'CMD') hooks.selectGroup(r.key);
      else { state.group = 'ALL'; state.groupTouched = false; hooks.renderPlan(); }
      hooks.renderTaMe(); hooks.renderPrep();
    };
    if (!r){ head.appendChild(sealCard(['TA','–'], 'blank', 'Tri-Alliance Clash', leg, 'red', ['Signed up. Your role appears when the plan is ready.'], 'Open the plan', go)); return; }
    if (!r.key){ head.appendChild(sealCard(['TA', r.role === 'Substitute' ? 'SUB' : 'RES'], 'blank', 'Tri-Alliance Clash', leg + ', ' + r.role, 'red',
      [ r.role === 'Substitute' ? 'Be online at the start. If a place is empty you play.' : 'No place this time. Watch chat in case someone drops out.' ], 'Open the plan', go)); return; }
    const g = TA_GROUPS[r.key];
    const role = r.key === 'CMD' ? 'Commander' : (r.role === 'Main Player' ? 'Main' : r.role === 'Supporter' ? 'Supporter' : '');
    const mates = r.mates && r.mates.length ? (r.mateLabel || 'With you') + ': ' + r.mates.map(x => x.name).join(', ') + '.' : null;
    head.appendChild(sealCard(['GROUP', g.short], 'wood', 'Tri-Alliance Clash', leg + (role ? ', ' + g.short + ' ' + role : ''), 'red',
      [ firstSentence(resolveText(g.job, home)), mates ], r.key === 'CMD' ? 'Open the plan' : 'Open my route', go));
  });
  if (m.s.viking === 'Online' || m.s.viking === 'Offline'){
    any = true;
    head.appendChild(sealCard(['VIKINGS', m.s.viking === 'Online' ? 'ON' : 'OFF'], 'plum', 'Vikings', m.s.viking + (m.s.vtroops === 'Send' ? ', sends troops' : ''), null, [], null));
  }
  const todo = el('section',{cls:'todo'},[ el('h2',{text:'Still to do'}) ]);
  let n = 0;
  const st = bearStats(m);
  if (!st.entries || st.stale){
    n++;
    if (isAdm()){
      todo.appendChild(el('button',{type:'button',cls:'btn ghost',style:'margin-top:6px;text-align:left',
        text: st.stale ? 'Update rally hits: the last ones are over a month old' : 'Add rally hits from the last Bear Hunt',
        onclick(){ hooks.setTab('bear'); $('bearFormBox').open = true; setTimeout(() => $('bearFormBox').scrollIntoView({behavior:'smooth'}), 50); }
      }));
    } else {
      todo.appendChild(el('p',{cls:'small muted',style:'margin:4px 0',
        text: st.stale ? 'Your Bear Hunt rally hits are over a month old — send an updated screenshot to R4/R5 on Discord.' : 'No Bear Hunt rally hits recorded yet — send a battle report screenshot to R4/R5 on Discord.'}));
    }
  }
  if (!any){ n++; todo.appendChild(el('p',{cls:'small muted',style:'margin:4px 0',text:'You are not in Clash or Swordland this week. Ask R4/R5 if you want to play.'})); }
  if (n) head.appendChild(todo);
  box.appendChild(el('div',{cls:'who',style:'margin-top:4px'},[
    el('span',{cls:'small muted',text:'Not you? Tap your name at the top.'}),
    el('button',{type:'button',cls:'link small',text:'Copy my link',onclick(){ copyText(meLink(m.name), 'Link copied ✓ Save it or pin it'); }})
  ]));
}

export function renderFind(){
  const q = $('findMe').value, me = load('haz_find'), mObj = me ? byName(me) : null;
  const hasMe = !!mObj;
  $('whoCard').classList.toggle('hide', hasMe && !state.pickMe && !q);
  $('whoClose').classList.toggle('hide', !(hasMe && state.pickMe));
  if ($('homeFallbackH1')) $('homeFallbackH1').classList.toggle('hide', hasMe && !q);
  if (!q && hasMe){ clear($('findList')); renderMyRoles(mObj.name); return; }
  if (!hasMe){ clear($('ordersHead')); clear($('myRoles')); }
  renderPicker($('findList'), q, m => {
    // another player picked: let the Clash and SL maps jump to the new player's group/team
    if (m.name !== load('haz_find')){
      state.group = 'ALL'; state.groupTouched = false; state.selNode = null;
      state.slTeam = 'ALL'; state.slTeamTouched = false; state.slSelNode = null;
    }
    saveMe(m); state.pickMe = false; $('findMe').value = ''; clear($('findList'));
    if ($('bfName')) $('bfName').value = m.name;
    if ($('bfTg')) $('bfTg').value = '';
    if ($('kfName') && (!$('kvkFormBox') || !$('kvkFormBox').open)) $('kfName').value = m.name;
    state.bfFor = null;
    state.bfPref = null;
    hooks.renderAll();
  });
}

export function renderHome(){
  const box = $('homeEvents'); if (!box) return; clear(box);
  const p14 = taPlan('ta14'), p19 = taPlan('ta19'), s14 = slPlan('sl14'), s19 = slPlan('sl19'), bp = bearPlan();
  const me = byName(load('haz_find') || '');
  const dates = getEventDates();
  const c = el('div',{cls:'card'},[ el('h2',{text:'This week in HAZ'}) ]);

  // Personal or alliance next slot countdowns (sorted soonest first)
  const myBearSes = me ? bp.session[me.name] : null;
  const bearHours = myBearSes === '14' ? [14] : myBearSes === '19' ? [19] : [14, 19];
  const myTaHours = [];
  if (me && me.s.ta14 === 'Yes') myTaHours.push(14);
  if (me && me.s.ta19 === 'Yes') myTaHours.push(19);
  const mySlHours = [];
  if (me && me.s.sl14 === 'Yes') mySlHours.push(14);
  if (me && me.s.sl19 === 'Yes') mySlHours.push(19);

  const bars = [];
  if (dates.bear){
    const bBar = buildCountdownBar(myBearSes ? 'Your next Bear Hunt' : 'Next Bear Hunt', { hours: bearHours, dateStr: dates.bear, stepDays: 2 });
    if (bBar) bars.push(bBar);
  }
  if (dates.ta){
    const tBar = buildCountdownBar(myTaHours.length ? 'Your next Tri-Alliance Clash' : 'Next Tri-Alliance Clash', { hours: myTaHours.length ? myTaHours : [14, 19], dateStr: dates.ta, stepDays: 14 });
    if (tBar) bars.push(tBar);
  }
  if (dates.sl){
    const sBar = buildCountdownBar(mySlHours.length ? 'Your next Swordland Showdown' : 'Next Swordland Showdown', { hours: mySlHours.length ? mySlHours : [14, 19], dateStr: dates.sl, stepDays: 14 });
    if (sBar) bars.push(sBar);
  }
  bars.sort((a, b) => a.diffMs - b.diffMs);
  bars.forEach(b => c.appendChild(b.node));

  if (!bars.length){
    const prefHours = myBearSes === '14' ? [14] : myBearSes === '19' ? [19] : (mySlHours.length ? mySlHours : myTaHours.length ? myTaHours : [14, 19]);
    const nextSlot = buildCountdownBar(me && (myBearSes || myTaHours.length || mySlHours.length) ? 'Your next daily event slot' : 'Next event slot', { hours: prefHours });
    if (nextSlot) c.appendChild(nextSlot.node);
  }

  const row = (title, sub, btn, go) => el('div',{cls:'hevt'},[
    el('div',null,[ el('b',{style:'font-size:16px',text:title}), el('div',{cls:'small muted',text:sub}) ]),
    el('button',{type:'button',cls:'btn ghost',style:'width:auto;min-height:44px;margin:0;padding:8px 14px',text:btn,onclick:go})
  ]);
  c.appendChild(row('Swordland Showdown',
    'Legion 1 (' + fmtSlot(14, true) + '): ' + s14.fighting + '/30 · Legion 2 (' + fmtSlot(19, true) + '): ' + s19.fighting + '/30.',
    'Open', () => { state.battleMode = 'sl'; state.battleModeTouched = true; hooks.setTab('ta','plan'); }));
  c.appendChild(row('Tri-Alliance Clash',
    'Legion 1 (' + fmtSlot(14, true) + '): ' + p14.fighting + '/30 · Legion 2 (' + fmtSlot(19, true) + '): ' + p19.fighting + '/30.',
    'Open', () => { state.battleMode = 'ta'; state.battleModeTouched = true; hooks.setTab('ta','plan'); }));
  c.appendChild(row('Bear Hunt',
    fmtSlot(14, true) + ': ' + bp.cnt['14'] + ' players · ' + fmtSlot(19, true) + ': ' + bp.cnt['19'] + ' players.',
    'Open', () => hooks.setTab('bear')));

  if (hasLocalOffset()){
    c.appendChild(el('p',{cls:'small muted',style:'margin:8px 0 0'},[
      'Times: 14:00 UTC = ', el('b',{text: utcToLocal(14)}), ', 19:00 UTC = ', el('b',{text: utcToLocal(19)}),
      tzLabel() ? ' (' + tzLabel() + ').' : ' in your timezone.'
    ]));
  }

  // Optional local date settings for exact multi-day countdowns (only for dates not set on the server)
  const needBear = !state.settings.bearDate, needTa = !state.settings.taDate, needSl = !state.settings.slDate;
  if (needBear || needTa || needSl){
    const det = el('details',{style:'margin-top:8px'},[
      el('summary',{cls:'small muted',style:'cursor:pointer;font-weight:700',text:'Set local event dates for countdown'})
    ]);
    const bInp = needBear ? el('input',{type:'date',id:'evDateBear',value:dates.bear}) : null;
    const tInp = needTa ? el('input',{type:'date',id:'evDateTa',value:dates.ta}) : null;
    const sInp = needSl ? el('input',{type:'date',id:'evDateSl',value:dates.sl}) : null;
    const fields = [];
    if (bInp) fields.push(el('div',null,[ el('label',{cls:'f','for':'evDateBear',style:'margin-top:0',text:'Bear Hunt (every 2d)'}), bInp ]));
    if (tInp) fields.push(el('div',null,[ el('label',{cls:'f','for':'evDateTa',style:'margin-top:0',text:'Clash (every 14d)'}), tInp ]));
    if (sInp) fields.push(el('div',null,[ el('label',{cls:'f','for':'evDateSl',style:'margin-top:0',text:'Swordland (every 14d)'}), sInp ]));
    det.appendChild(el('div',{cls: fields.length > 1 ? 'grid2' : '', style:'margin-top:6px'}, fields));
    const hasLoc = (needBear && !!dates.bear) || (needTa && !!dates.ta) || (needSl && !!dates.sl);
    det.appendChild(el('div',{cls:'btns'},[
      el('button',{type:'button',cls:'btn ghost',style:'min-height:40px;padding:8px',text:'Save dates',onclick(){
        saveLocalEventDates(bInp ? bInp.value : undefined, tInp ? tInp.value : undefined, sInp ? sInp.value : undefined);
        renderHome();
      }}),
      hasLoc ? el('button',{type:'button',cls:'btn ghost',style:'min-height:40px;padding:8px',text:'Clear',onclick(){ saveLocalEventDates('', '', ''); renderHome(); }}) : null
    ]));
    c.appendChild(det);
  }
  box.appendChild(c);
}

export function renderMeChip(){
  const me = load('haz_find'), m = me ? byName(me) : null;
  $('meChipName').textContent = m ? m.name : 'Pick your name';
}

export function initHomeEvents(){
  $('findMe').addEventListener('input', () => { clear($('myRoles')); renderFind(); });
  $('whoClose').addEventListener('click', () => { state.pickMe = false; $('findMe').value = ''; clear($('findList')); renderFind(); });
  $('meChip').addEventListener('click', () => {
    hooks.setTab('home'); state.pickMe = true; renderFind();
    setTimeout(() => { const f = $('findMe'); if (f){ f.focus(); f.scrollIntoView({block:'center'}); } }, 60);
  });
}
