import { HERO_GEN } from './data.js';
import {
  state, hooks, $, el, clear, isEditing, norm, load, toast, copyText, fmtPow, seg, twoTap
} from './state.js';
import { apiPost, setData, byName, admin, run, isAdm, admCred } from './api.js';

export const KVK_AVAIL_LABEL = { Full: 'Full battle', Start: 'Start only', End: 'End only' };

function availRank(a){ return a === 'Full' ? 3 : (a === 'Start' || a === 'End' ? 2 : 1); }
function availAllowed(a, win){
  if (win === 'start') return a !== 'End';
  if (win === 'end') return a !== 'Start';
  return true;
}
function availTag(a){ return a ? ' [' + a + ']' : ''; }

export function kvkCfg(){
  const k = (state.settings && state.settings.kvk) || {};
  return {
    heroes: k.heroes || Object.keys(HERO_GEN),
    attack: k.attack || 'Chenko/Rosa, Chenko/Rosa, Amane/Margot, Amane/Margot',
    defence: k.defence || 'Saul, Saul, Hilde, Hilde'
  };
}

export function kvkRow(m){
  const k = state.kvk || [];
  for (let i = 0; i < k.length; i++) if (m.gid && k[i].gid === m.gid) return k[i];
  for (let j = 0; j < k.length; j++) if (!k[j].gid && norm(k[j].name) === norm(m.name)) return k[j];
  return null;
}

function troopOf(txt){
  const mm = /T(\d+)(?:\s*TG(\d+))?/.exec(txt || '');
  return mm ? {t: +mm[1], tg: mm[2] ? +mm[2] : 0, txt} : null;
}

export function kvkStats(m){
  const r = kvkRow(m) || {}, ty = {Inf: troopOf(r.inf), Cav: troopOf(r.cav), Arc: troopOf(r.arc)};
  const sc = x => x ? x.t * 10 + x.tg : 0;
  const inf = sc(ty.Inf), cav = sc(ty.Cav), arc = sc(ty.Arc);
  const troopSum = inf + cav + arc;
  let best = 0, main = '';
  Object.keys(ty).forEach(k => { if (sc(ty[k]) > best){ best = sc(ty[k]); main = k; } });
  const heroes = r.heroes || [];
  let hp = 0, red = 0, w = 0, stars = 0;
  heroes.forEach(h => { stars += h.st || 0; hp += (h.st || 0) * 1000 + (h.w || 0) * 100 + (h.g || 0); red += h.red || 0; w = Math.max(w, h.w || 0); });
  return {
    row: r, ty, best, main, inf, cav, arc, troopSum,
    heroes, heroPow: hp, stars, red, widget: w,
    joiners: r.joiners || {}, role: r.role || '', avail: r.avail || '',
    hasTroops: !!(ty.Inf || ty.Cav || ty.Arc),
    has: !!(r.inf || r.cav || r.arc || heroes.length)
  };
}

function tchip(label, x){ return x ? el('span',{cls:'tchip' + (x.t >= 11 ? ' t11' : ''),text: label + ' ' + x.txt}) : null; }
function heroTxt(h){ return h.n + (h.st ? ' ' + h.st + '★' : '') + (h.w ? ' W' + h.w : ''); }
// a hero entry is stars (old) or {s: stars, k: first expedition skill level (S1)}
function jv(v){
  if (v == null || v === '') return null;
  if (typeof v === 'object'){
    const s = +(v.s != null ? v.s : v.st != null ? v.st : v.stars != null ? v.stars : 0) || 0;
    return { s, k: +v.k || 0 };
  }
  const n = +v;
  return isNaN(n) ? null : { s: n, k: 0 };
}
// skill level first (the game picks joiners by it), then stars
function jrank(o){ return o ? (o.k || 0) * 10 + o.s : -1; }
function jlabel(o){ return o ? o.s + '★' + (o.k ? ' S1 ' + o.k : '') : ''; }
function joinTxt(j, limit){
  const items = Object.keys(j || {}).map(h => ({h, o: jv(j[h])})).filter(x => x.o);
  if (!items.length) return '';
  const sorted = items.sort((a,b) => jrank(b.o) - jrank(a.o));
  const slice = limit ? sorted.slice(0, limit) : sorted;
  return slice.map(x => x.h + ' ' + jlabel(x.o)).join(', ') + (limit && sorted.length > limit ? ' +' + (sorted.length - limit) : '');
}
function recipe(txt){ return String(txt || '').split(',').map(x => x.split('/').map(y => y.trim()).filter(Boolean)).filter(a => a.length).slice(0, 4); }

export function kvkPlan(win){
  const w = win === 'start' || win === 'end' ? win : 'all';
  const cfg = kvkCfg(), all = state.members.map(m => ({m, st: kvkStats(m)}));
  const out = { win: w, ATK: [], DEF: [], orphanPins: [], placed: {} };

  // Mark leaders and skipped (OFF) players before slot assignment
  const globalUsed = {};
  all.forEach(x => {
    if (x.st.role === 'ATK' || x.st.role === 'DEF' || x.st.role === 'OFF') globalUsed[x.m.name] = 1;
  });

  [['ATK', cfg.attack], ['DEF', cfg.defence]].forEach(p => {
    const role = p[0], rec = recipe(p[1]);
    const leadSort = role === 'DEF'
      ? (a,b) => (b.st.inf - a.st.inf) || (b.st.best - a.st.best) || (b.st.troopSum - a.st.troopSum) || (b.st.heroPow - a.st.heroPow) || (b.m.power - a.m.power)
      : (a,b) => (b.st.best - a.st.best) || (b.st.troopSum - a.st.troopSum) || (b.st.heroPow - a.st.heroPow) || (b.m.power - a.m.power);
    const leaders = all.filter(x => x.st.role === role).sort(leadSort);
    const rallies = leaders.map((x, idx) => {
      out.placed[x.m.name] = { role, n: idx + 1, lead: x.m.name, kind: 'lead', pinned: true };
      return {
        lead: x.m, leadAvail: x.st.avail, leadAway: !availAllowed(x.st.avail, w),
        slots: rec.map(alts => ({ alts, who: null, hero: '', lv: 0, o: null, pinned: false, avail: '' })),
        extra: []
      };
    });

    // Reserve all players manually pinned to ANY rally of this role (ATK1..ATK6 / DEF1..DEF6)
    const used = Object.assign({}, globalUsed);
    const pinRe = new RegExp('^' + role + '([1-6])$');
    const byRally = {};
    all.forEach(x => {
      const mPin = pinRe.exec(x.st.role || '');
      if (!mPin) return;
      const idx = +mPin[1] - 1;
      used[x.m.name] = 1;
      if (idx >= rallies.length){
        out.orphanPins.push({ m: x.m, code: x.st.role });
        return;
      }
      if (!availAllowed(x.st.avail, w)) return;
      (byRally[idx] = byRally[idx] || []).push(x);
    });

    // Pass 1: place manually pinned players into their exact rally (matching recipe slot first, then extra group list)
    rallies.forEach((ra, idx) => {
      const pinned = (byRally[idx] || []).sort((a,b) => (availRank(b.st.avail) - availRank(a.st.avail)) || (b.st.best - a.st.best) || (b.st.troopSum - a.st.troopSum) || (b.m.power - a.m.power));
      pinned.forEach(x => {
        let bestSlot = null;
        ra.slots.forEach((slot, si) => {
          if (slot.who) return;
          slot.alts.forEach(h => {
            const o = jv(x.st.joiners[h]); if (!o) return;
            const lv = jrank(o);
            if (!bestSlot || lv > bestSlot.lv) bestSlot = { si, h, lv, o };
          });
        });
        if (bestSlot){
          const sl = ra.slots[bestSlot.si];
          sl.who = x.m; sl.hero = bestSlot.h; sl.lv = bestSlot.lv; sl.o = bestSlot.o; sl.pinned = true; sl.avail = x.st.avail;
          out.placed[x.m.name] = { role, n: idx + 1, lead: ra.lead.name, kind: 'joiner', pinned: true, hero: bestSlot.h };
        } else {
          ra.extra.push({ m: x.m, st: x.st });
          out.placed[x.m.name] = { role, n: idx + 1, lead: ra.lead.name, kind: 'extra', pinned: true, hero: '' };
        }
      });
    });

    // Pass 2: auto-fill remaining open set-joiner slots with eligible unpinned players (Full preferred on ties)
    for (let si = 0; si < rec.length; si++) rallies.forEach((ra, idx) => {
      const slot = ra.slots[si];
      if (slot.who) return;
      let best = null;
      all.forEach(x => {
        if (used[x.m.name]) return;
        if (/^(ATK|DEF)[1-6]$/.test(x.st.role || '')) return;
        if (!availAllowed(x.st.avail, w)) return;
        const ar = availRank(x.st.avail);
        slot.alts.forEach(h => {
          const o = jv(x.st.joiners[h]); if (!o) return;
          const lv = jrank(o);
          const better = !best
            || lv > best.lv
            || (lv === best.lv && ar > best.ar)
            || (lv === best.lv && ar === best.ar && x.st.best > best.x.st.best)
            || (lv === best.lv && ar === best.ar && x.st.best === best.x.st.best && x.m.power > best.x.m.power);
          if (better) best = { x, h, lv, o, ar };
        });
      });
      if (best){
        slot.who = best.x.m; slot.hero = best.h; slot.lv = best.lv; slot.o = best.o; slot.pinned = false; slot.avail = best.x.st.avail;
        used[best.x.m.name] = 1;
        if (!out.placed[best.x.m.name]){
          out.placed[best.x.m.name] = { role, n: idx + 1, lead: ra.lead.name, kind: 'joiner', pinned: false, hero: best.h };
        }
      }
    });

    out[role] = rallies;
  });
  out.reported = all.filter(x => Object.keys(x.st.joiners).length).length;
  out.withMp = all.filter(x => x.st.has).length;
  return out;
}

export function kvkMyPlace(plan, name){
  const res = [];
  ['ATK','DEF'].forEach(role => (plan[role] || []).forEach((ra, i) => {
    if (ra.lead.name === name) res.push({role, lead: true, extra: false, n: i + 1, ra});
    ra.slots.forEach(sl => { if (sl.who && sl.who.name === name) res.push({role, lead: false, extra: false, n: i + 1, ra, hero: sl.hero, lv: sl.lv, o: sl.o, pinned: !!sl.pinned}); });
    (ra.extra || []).forEach(ex => { if (ex.m.name === name) res.push({role, lead: false, extra: true, n: i + 1, ra, hero: '', pinned: true}); });
  }));
  return res;
}

function rallyNode(ra, role, n, meName){
  const headKids = [
    el('span',{cls:'small muted',text:(role === 'ATK' ? 'Attack rally ' : 'Defence ') + n + ' · lead '}),
    el('b',{cls:'lead',text:ra.lead.name})
  ];
  if (ra.leadAvail){
    headKids.push(el('span',{
      cls:'small',
      style:'margin-left:6px;font-weight:700;color:' + (ra.leadAway ? 'var(--no)' : 'var(--muted)'),
      text: ra.leadAway ? ('⚠ ' + ra.leadAvail + ' only') : ('[' + ra.leadAvail + ']')
    }));
  }
  const box = el('div',{cls:'rally' + (role === 'DEF' ? ' def' : '')},[ el('div',{},headKids) ]);
  const ol = el('ol',{});
  ra.slots.forEach(sl => {
    ol.appendChild(sl.who ? el('li',{
      style: meName && sl.who.name === meName ? 'font-weight:800' : null,
      text: (sl.pinned ? '📌 ' : '') + sl.who.name + ': ' + sl.hero + ' ' + jlabel(sl.o) + availTag(sl.avail)
    }) : el('li',{cls:'miss',text:'Missing: ' + sl.alts.join(' or ')}));
  });
  box.appendChild(ol);
  if (ra.extra && ra.extra.length){
    box.appendChild(el('div',{cls:'small',style:'margin-top:6px'},[
      el('span',{cls:'muted',text:'📌 Group fillers (' + ra.extra.length + '): '}),
      ra.extra.map(ex => ex.m.name + availTag(ex.st.avail)).join(', ')
    ]));
  }
  return box;
}

export function kvkPlanText(plan){
  const winLbl = plan.win === 'start' ? ' · Start shift' : (plan.win === 'end' ? ' · End shift' : '');
  const lines = ['**[HAZ] KvK Rallies & Groups' + winLbl + '**'];
  let any = false;
  [['ATK', 'Attack rally'], ['DEF', 'Defence']].forEach(p => {
    (plan[p[0]] || []).forEach((ra, i) => {
      any = true;
      lines.push('', '**' + p[1] + ' ' + (i + 1) + ' — Lead: ' + ra.lead.name + availTag(ra.leadAvail) + '**');
      ra.slots.forEach((sl, j) => {
        lines.push((j + 1) + '. ' + (sl.who ? (sl.pinned ? '📌 ' : '') + sl.who.name + ' (' + sl.hero + ' ' + jlabel(sl.o) + ')' + availTag(sl.avail) : 'Missing: ' + sl.alts.join('/')));
      });
      if (ra.extra && ra.extra.length){
        lines.push('Fillers: ' + ra.extra.map(ex => ex.m.name + availTag(ex.st.avail)).join(', '));
      }
    });
  });
  if (!any) lines.push('No rally leaders picked yet.');
  return lines.join('\n');
}

export function kvkHomeNode(m, sealCardFn){
  const plan = kvkPlan(), mine = kvkMyPlace(plan, m.name);
  if (!mine.length) return null;
  const x = mine[0], lines = [];
  mine.forEach(p => {
    if (p.lead) lines.push('You lead ' + (p.role === 'ATK' ? 'attack rally ' : 'defence ') + p.n + '.');
    else if (p.extra) lines.push((p.role === 'ATK' ? 'Attack group ' : 'Defence group ') + p.n + ': join ' + p.ra.lead.name + ' (troops / filler).');
    else lines.push((p.role === 'ATK' ? 'Attack: join ' : 'Defence: reinforce ') + p.ra.lead.name + ' with ' + p.hero + ' as your first hero.');
  });
  return sealCardFn(['KVK', x.lead ? 'LEAD' : x.role], x.role === 'DEF' ? '' : 'red', 'KvK', x.lead ? 'Rally leader' : (x.extra ? 'Group filler' : 'Set joiner'), x.role === 'DEF' ? 'blue' : 'red', lines, 'Open KvK', () => hooks.setTab('kvk'));
}

export function kvkRemindersText(){
  const url = location.origin + location.pathname + '?tab=kvk';
  const missing = state.members
    .filter(m => !Object.keys(kvkStats(m).joiners).length)
    .sort((a,b) => (b.power - a.power) || a.name.localeCompare(b.name))
    .map(m => m.name);
  const lines = ['**[HAZ] KvK — Joiner Heroes Missing**'];
  if (missing.length){
    lines.push('', 'Not filled in yet (' + missing.length + ' of ' + state.members.length + '):', missing.join(', '));
  } else {
    lines.push('KvK heroes are recorded for everyone in HAZ! ✓');
  }
  lines.push('', 'Send a screenshot of your heroes to R4/R5 on Discord. Rallies: ' + url);
  return lines.join('\n');
}

let kfSel = {};
let _renderPickerFn = null;
export function setKvkPicker(fn){ _renderPickerFn = fn; }

export function drawKf(){
  const m = byName($('kfName').value.trim()), box = $('kfHeroes'); clear(box);
  const cur = m ? kvkStats(m).joiners : {};
  kfSel = {}; let lastG = null;
  kvkCfg().heroes.forEach(h => {
    const gname = HERO_GEN[h] || 'Other';
    if (gname !== lastG){ box.appendChild(el('div',{cls:'kgen',text:gname})); lastG = gname; }
    const s = el('select',{},[ el('option',{value:'',text:'—'}) ].concat([0,0.5,1,1.5,2,2.5,3,3.5,4,4.5,5].map(n => el('option',{value:String(n),text:n + '★'}))));
    const o = jv(cur[h]);
    s.value = o ? String(o.s) : '';
    const lab = el('label',{cls: o ? 'has' : null},[ h, s ]);
    s.addEventListener('change', () => lab.classList.toggle('has', s.value !== ''));
    kfSel[h] = s; box.appendChild(lab);
  });
}

export function renderKvk(){
  const me = byName(load('haz_find') || ''), box = $('kvkMe'); clear(box);
  const plan = kvkPlan(), adm = isAdm();
  if ($('kvkFormBox')) $('kvkFormBox').classList.toggle('hide', !adm);
  if (me){
    const st = kvkStats(me), c = el('div',{cls:'card'},[ el('h2',{text: me.name}) ]);
    if (st.has){
      c.appendChild(el('div',{},[ tchip('Inf', st.ty.Inf), tchip('Cav', st.ty.Cav), tchip('Arc', st.ty.Arc) ]));
      if (st.heroes.length) c.appendChild(el('p',{cls:'small',style:'margin:6px 0 0',text:'Arena team: ' + st.heroes.map(heroTxt).join(', ')}));
      c.appendChild(el('p',{cls:'small muted',style:'margin:4px 0 0',text:'From MightPulse' + (st.row.mp ? ', ' + st.row.mp : '') + '.'}));
    } else c.appendChild(el('p',{cls:'small muted',text:'No troop data from MightPulse yet. It updates once a day.'}));
    if (st.avail){
      c.appendChild(el('p',{cls:'small',style:'margin:6px 0 0'},[ el('b',{text:'Availability: '}), KVK_AVAIL_LABEL[st.avail] || st.avail ]));
    }
    const jt = joinTxt(st.joiners);
    c.appendChild(el('p',{style:'margin:8px 0 0'},[
      el('b',{text:'My heroes: '}),
      jt ? jt + '. ' : (adm ? 'not set yet. ' : 'not set yet — send your joiner heroes to R4/R5 on Discord.'),
      adm ? el('button',{type:'button',cls:'link',style:'padding:0',text: jt ? 'Change' : 'Add them',onclick(){
        $('kvkFormBox').open = true; $('kfName').value = me.name; drawKf();
        setTimeout(() => $('kvkFormBox').scrollIntoView({behavior:'smooth'}), 50);
      }}) : null
    ]));
    kvkMyPlace(plan, me.name).forEach(p => c.appendChild(rallyNode(p.ra, p.role, p.n, me.name)));
    box.appendChild(c);
  }
  const rb = $('kvkRallies'); clear(rb);
  if ((plan.ATK || []).length || (plan.DEF || []).length){
    const card = el('div',{cls:'card'},[ el('h2',{text:'Rallies'}), el('p',{cls:'small muted',style:'margin:0 0 4px',text:'Set joiners: put this hero first, with its first skill as high as you can. Everyone else joins with troops and no hero, or a hero with a weaker first skill, so you do not push the set joiners out.'}) ]);
    ['ATK','DEF'].forEach(role => plan[role].forEach((ra, i) => card.appendChild(rallyNode(ra, role, i + 1, me && me.name))));
    rb.appendChild(card);
  }
  if (!state.kfInit && me){ state.kfInit = true; $('kfName').value = me.name; }
  if (adm && (!$('kvkFormBox').open || !$('kfHeroes').firstChild)) drawKf();
}

const kvkSyncState = { running: false, text: '', timer: null };

function updateKvkSyncBtn(){
  const btn = $('kvkSyncBtn');
  if (!btn) return;
  btn.disabled = kvkSyncState.running;
  btn.textContent = kvkSyncState.running ? kvkSyncState.text : 'Update troops & heroes now';
}

function setKvkSyncState(running, text){
  kvkSyncState.running = running;
  kvkSyncState.text = text || '';
  updateKvkSyncBtn();
}

function startKvkSync(){
  if (kvkSyncState.running) return;
  if (kvkSyncState.timer){ clearInterval(kvkSyncState.timer); kvkSyncState.timer = null; }
  const step = b => {
    setKvkSyncState(true, 'Updating part ' + (b + 1) + '…');
    return admin('kvkSync',{batch: b}).then(r => {
      if (b + 1 < r.batches){
        let left = 62;
        setKvkSyncState(true, 'MightPulse limit: next part in ' + left + ' s');
        kvkSyncState.timer = setInterval(() => {
          left--;
          if (left <= 0){
            clearInterval(kvkSyncState.timer);
            kvkSyncState.timer = null;
            step(b + 1);
          } else {
            setKvkSyncState(true, 'MightPulse limit: next part in ' + left + ' s');
          }
        }, 1000);
        return;
      }
      setKvkSyncState(false, '');
      toast('Troops & heroes updated ✓');
    }).catch(e => {
      if (kvkSyncState.timer){ clearInterval(kvkSyncState.timer); kvkSyncState.timer = null; }
      setKvkSyncState(false, '');
      toast((e && e.message) || 'Error', true);
    });
  };
  step(0);
}

function kvkRoleOptions(plan){
  const opts = [
    { v: '', t: 'Auto' },
    { v: 'ATK', t: '★ Attack lead' },
    { v: 'DEF', t: '★ Defence lead' }
  ];
  const nAtk = Math.min(6, Math.max((plan.ATK || []).length, 1));
  for (let i = 0; i < nAtk; i++){
    const lead = plan.ATK[i] ? ' (' + plan.ATK[i].lead.name + ')' : '';
    opts.push({ v: 'ATK' + (i + 1), t: '📌 Attack ' + (i + 1) + lead });
  }
  const nDef = Math.min(6, Math.max((plan.DEF || []).length, 1));
  for (let i = 0; i < nDef; i++){
    const lead = plan.DEF[i] ? ' (' + plan.DEF[i].lead.name + ')' : '';
    opts.push({ v: 'DEF' + (i + 1), t: '📌 Defence ' + (i + 1) + lead });
  }
  opts.push({ v: 'OFF', t: 'Skip (not playing)' });
  return opts;
}

const KVK_SORTS = {
  best: (a,b) => (b.st.best - a.st.best) || (b.st.troopSum - a.st.troopSum) || (b.st.heroPow - a.st.heroPow) || (b.m.power - a.m.power) || a.m.name.localeCompare(b.m.name),
  inf:  (a,b) => (b.st.inf - a.st.inf) || (b.st.best - a.st.best) || (b.st.troopSum - a.st.troopSum) || (b.m.power - a.m.power),
  cav:  (a,b) => (b.st.cav - a.st.cav) || (b.st.best - a.st.best) || (b.st.troopSum - a.st.troopSum) || (b.m.power - a.m.power),
  arc:  (a,b) => (b.st.arc - a.st.arc) || (b.st.best - a.st.best) || (b.st.troopSum - a.st.troopSum) || (b.m.power - a.m.power),
  pow:  (a,b) => (b.m.power - a.m.power) || (b.st.best - a.st.best) || a.m.name.localeCompare(b.m.name)
};

export function renderKvkAdmin(force){
  const box = $('kvkAdmin'); if (!box) return;
  if (!force && isEditing(box)) return; // protect active search / dropdown during background refresh
  clear(box);
  const win = state.kvkWindow === 'start' || state.kvkWindow === 'end' ? state.kvkWindow : 'all';
  const plan = kvkPlan(win), cfg = kvkCfg();

  // 1. Data sync & quick exports
  const sync = el('div',{cls:'card'},[ el('h2',{text:'Data & tools'}),
    el('p',{cls:'small muted',style:'margin:0 0 8px',text: plan.withMp + ' of ' + state.members.length + ' players have troop data from MightPulse. ' + plan.reported + ' have joiner heroes recorded.'}) ]);
  const sb = el('button',{
    id:'kvkSyncBtn', type:'button', cls:'btn ghost',
    text: kvkSyncState.running ? kvkSyncState.text : 'Update troops & heroes now',
    onclick: startKvkSync
  });
  sb.disabled = kvkSyncState.running;
  const resetBtn = el('button',{type:'button',cls:'btn ghost',text:'Reset KvK roles & availability'});
  resetBtn.addEventListener('click', twoTap(() => run(admin('kvkReset').then(() => { renderKvkAdmin(true); }), 'KvK roles & availability cleared ✓')));
  sync.appendChild(el('div',{cls:'btns'},[
    sb,
    el('button',{type:'button',cls:'btn ghost',text:'Copy KvK plan (Discord)',onclick(){ copyText(kvkPlanText(plan), 'KvK plan copied ✓'); }}),
    el('button',{type:'button',cls:'btn ghost',text:'Copy missing heroes reminder',onclick(){ copyText(kvkRemindersText(), 'KvK reminder copied ✓'); }}),
    resetBtn
  ]));
  box.appendChild(sync);

  // 2. Live Rallies & Groups overview (with All / Start / End shift switcher)
  const rc = el('div',{cls:'card'},[
    el('div',{cls:'who'},[
      el('h2',{text:'Rallies and groups'}),
      seg([
        { v: 'all', t: 'All', c: '' },
        { v: 'start', t: 'Start', c: 'yes' },
        { v: 'end', t: 'End', c: 'mid' }
      ], win, v => { state.kvkWindow = v || 'all'; renderKvkAdmin(true); })
    ]),
    el('p',{cls:'small muted',style:'margin:4px 0',text:
      win === 'start' ? 'Opening shift: Full battle + Start only players (End-only excluded from Auto).'
      : win === 'end' ? 'Closing shift: Full battle + End only players (Start-only excluded from Auto).'
      : 'Auto fills the 4 set-joiner slots around your pins (📌), preferring Full-battle players on ties. Attack: ' + cfg.attack + '. Defence: ' + cfg.defence + '.'})
  ]);
  ['ATK','DEF'].forEach(role => plan[role].forEach((ra, i) => rc.appendChild(rallyNode(ra, role, i + 1))));
  if (!plan.ATK.length && !plan.DEF.length) rc.appendChild(el('p',{cls:'empty small',text:'Pick at least one Attack or Defence lead in the roster below — joiners auto-fill immediately, and you can pin anyone to a specific rally.'}));
  let miss = 0; ['ATK','DEF'].forEach(role => plan[role].forEach(ra => ra.slots.forEach(sl => { if (!sl.who) miss++; })));
  if (miss) rc.appendChild(el('p',{cls:'small',style:'color:var(--no);font-weight:700',text: miss + ' set-joiner place' + (miss > 1 ? 's are' : ' is') + ' empty' + (win !== 'all' ? ' for ' + win + ' shift' : '') + '.'}));
  if (plan.orphanPins.length){
    rc.appendChild(el('p',{cls:'small',style:'color:var(--gold);font-weight:700',text:'Pinned to a rally without a lead yet: ' + plan.orphanPins.map(o => o.m.name + ' (' + o.code + ')').join(', ') + '.'}));
  }
  box.appendChild(rc);

  // 3. Full alliance roster sorted by troop level (all members!) with inline Availability + Auto/Lead/Group pin selector
  const all = state.members.map(m => ({ m, st: kvkStats(m) }));
  const nFull = all.filter(x => x.st.avail === 'Full').length;
  const nStart = all.filter(x => x.st.avail === 'Start').length;
  const nEnd = all.filter(x => x.st.avail === 'End').length;
  const roleOpts = kvkRoleOptions(plan);
  const rosterCard = el('div',{cls:'card'},[
    el('h2',{text:'All alliance members (' + all.length + ')'}),
    el('p',{cls:'small muted',style:'margin:0 0 8px',text:'Sorted by troop tier & Truegold. Availability marked: Full ' + nFull + ' · Start only ' + nStart + ' · End only ' + nEnd + '.'})
  ]);

  const sortKey = KVK_SORTS[state.kvkSort] ? state.kvkSort : 'best';
  const sortBar = el('div',{cls:'chips',style:'margin:0 0 8px'});
  [['best','Best troops'],['inf','Infantry'],['cav','Cavalry'],['arc','Archers'],['pow','Power']].forEach(x => {
    sortBar.appendChild(el('button',{type:'button',cls:'chip' + (sortKey === x[0] ? ' on' : ''), text: x[1], onclick(){
      state.kvkSort = x[0]; drawList(); updateSortUi();
    }}));
  });
  const updateSortUi = () => {
    const k = state.kvkSort || 'best';
    Array.from(sortBar.children).forEach((b, idx) => b.classList.toggle('on', ['best','inf','cav','arc','pow'][idx] === k));
  };
  rosterCard.appendChild(sortBar);

  const qInp = el('input',{type:'search','aria-label':'Filter members by name',placeholder:'Filter by name…',autocomplete:'off',value: state.kvkQ || ''});
  const fBox = el('div',{style:'margin:8px 0'});
  const countLine = el('div',{cls:'small muted',style:'margin:0 0 6px'});
  const listBox = el('div',{});

  const drawList = () => {
    const sk = KVK_SORTS[state.kvkSort] ? state.kvkSort : 'best';
    const fk = state.kvkFilter || 'all';
    const q = norm(state.kvkQ || '').trim();

    const nPinned = all.filter(x => !!x.st.role).length;
    const nInRally = all.filter(x => !!plan.placed[x.m.name]).length;
    const nFree = all.filter(x => !plan.placed[x.m.name] && x.st.role !== 'OFF').length;
    const nNoMp = all.filter(x => !x.st.hasTroops).length;

    clear(fBox);
    fBox.className = 'chips';
    [
      { v: 'all', t: 'All', n: all.length },
      { v: 'full', t: 'Full', n: nFull },
      { v: 'start', t: 'Start only', n: nStart },
      { v: 'end', t: 'End only', n: nEnd },
      { v: 'pin', t: 'Pinned', n: nPinned },
      { v: 'in',  t: 'In rallies', n: nInRally },
      { v: 'free', t: 'Free', n: nFree },
      { v: 'nodata', t: 'No troops', n: nNoMp }
    ].forEach(f => {
      fBox.appendChild(el('button',{type:'button',cls:'chip' + (fk === f.v ? ' on' : ''), onclick(){ state.kvkFilter = f.v; drawList(); }},[
        f.t, el('span',{cls:'n',text:String(f.n)})
      ]));
    });

    const filtered = all.slice().sort(KVK_SORTS[sk]).filter(x => {
      if (q && norm(x.m.name).indexOf(q) < 0) return false;
      if (fk === 'full') return x.st.avail === 'Full';
      if (fk === 'start') return x.st.avail === 'Start';
      if (fk === 'end') return x.st.avail === 'End';
      if (fk === 'pin') return !!x.st.role;
      if (fk === 'in') return !!plan.placed[x.m.name];
      if (fk === 'free') return !plan.placed[x.m.name] && x.st.role !== 'OFF';
      if (fk === 'nodata') return !x.st.hasTroops;
      return true;
    });

    countLine.textContent = 'Showing ' + filtered.length + ' of ' + all.length + ' members.';
    clear(listBox);
    if (!filtered.length){
      listBox.appendChild(el('div',{cls:'empty small',text:'No matching members.'}));
      return;
    }

    filtered.forEach((x, idx) => {
      const cur = x.st.role || '';
      const curAvail = x.st.avail || '';
      const pl = plan.placed[x.m.name];
      const autoTag = !cur && pl ? ('Auto → ' + pl.role + ' ' + pl.n + (pl.hero ? ' (' + pl.hero + ')' : '')) : '';
      const jSummary = joinTxt(x.st.joiners, 3);

      const sel = el('select',{cls:'pin',title:'KvK role or rally group','aria-label':'KvK role for ' + x.m.name, onchange(){
        const v = this.value, b = this; b.blur(); b.disabled = true;
        run(admin('kvkSet',{ name: x.m.name, role: v }).then(() => { b.disabled = false; renderKvkAdmin(true); }, e => { b.value = cur; b.disabled = false; throw e; }),
          v ? x.m.name + ' → ' + (roleOpts.filter(o => o.v === v)[0] || {t:v}).t : x.m.name + ' back to Auto');
      }});
      const hasCurInOpts = roleOpts.some(o => o.v === cur);
      const opts = hasCurInOpts ? roleOpts : roleOpts.concat([{ v: cur, t: '📌 ' + cur }]);
      opts.forEach(o => {
        const op = el('option',{ value: o.v, text: o.t });
        if (o.v === cur) op.selected = true;
        sel.appendChild(op);
      });

      // Compact 1-tap availability toggle (Full / Start / End; tap active to clear)
      const avBar = el('div',{cls:'chips',style:'margin:4px 0 2px;gap:4px'});
      [['Full','Full'],['Start','Start'],['End','End']].forEach(a => {
        const on = curAvail === a[0];
        avBar.appendChild(el('button',{
          type:'button',
          cls:'chip' + (on ? ' on' : ''),
          style:'min-height:26px;padding:2px 8px;font-size:12px',
          text: a[1],
          onclick(){
            const next = on ? '' : a[0];
            const b = this; b.disabled = true;
            run(admin('kvkSet',{ name: x.m.name, avail: next }).then(() => { b.disabled = false; renderKvkAdmin(true); }, e => { b.disabled = false; throw e; }),
              next ? x.m.name + ': ' + KVK_AVAIL_LABEL[next] : x.m.name + ': availability cleared');
          }
        }));
      });

      const subParts = [];
      if (autoTag) subParts.push(autoTag);
      if (jSummary) subParts.push('Joiners: ' + jSummary);
      else subParts.push('No joiners');
      if (x.st.red) subParts.push(x.st.red + ' red gear');

      listBox.appendChild(el('div',{cls:'brow'},[
        el('div',{style:'min-width:0;flex:1'},[
          el('div',{},[
            el('span',{cls:'small muted',style:'margin-right:6px;font-variant-numeric:tabular-nums',text:'#' + (idx + 1)}),
            el('b',{text:x.m.name}),
            el('span',{cls:'small muted',style:'margin-left:6px',text: x.m.rank + ' · ' + fmtPow(x.m.power)})
          ]),
          x.st.hasTroops
            ? el('div',{style:'margin-top:2px'},[ tchip('Inf', x.st.ty.Inf), tchip('Cav', x.st.ty.Cav), tchip('Arc', x.st.ty.Arc) ])
            : el('div',{cls:'small muted',style:'margin-top:2px',text:'No troop data from MightPulse'}),
          avBar,
          el('div',{cls:'small muted',style:'margin-top:2px',text: subParts.join(' · ')})
        ]),
        sel
      ]));
    });
  };

  qInp.addEventListener('input', () => { state.kvkQ = qInp.value; drawList(); });
  rosterCard.appendChild(qInp);
  rosterCard.appendChild(fBox);
  rosterCard.appendChild(countLine);
  rosterCard.appendChild(listBox);
  drawList();
  box.appendChild(rosterCard);

  // 4. Collapsible Heroes in HAZ matrix
  const hc = el('details',{cls:'card',open: state.kvkHeroesOpen ? '' : null});
  hc.addEventListener('toggle', () => { state.kvkHeroesOpen = hc.open; });
  hc.appendChild(el('summary',{style:'cursor:pointer;font-weight:700',text:'Heroes in HAZ (' + plan.reported + ' players reported)'}));
  const t = el('table',{cls:'ktbl',style:'margin-top:8px'},[ el('tr',{},[ el('th',{text:'Hero'}), el('th',{text:'Players (stars)'}) ]) ]);
  cfg.heroes.forEach(h => {
    const who = state.members.map(m => { const o = jv(kvkStats(m).joiners[h]); return {m, o, lv: jrank(o)}; }).filter(x => x.lv >= 0).sort((a,b) => b.lv - a.lv);
    t.appendChild(el('tr',{},[ el('td',{style:'font-weight:700',text:h + ' (' + who.length + ')'}), el('td',{text: who.map(x => x.m.name + ' ' + jlabel(x.o)).join(', ') || '—'}) ]));
  });
  hc.appendChild(t); box.appendChild(hc);
}

export function initKvkEvents(){
  $('kfName').addEventListener('input', function(){
    const v = this.value;
    if (byName(v.trim())){ clear($('kfList')); drawKf(); return; }
    if (_renderPickerFn) _renderPickerFn($('kfList'), v, m => {
      $('kfName').value = m.name; clear($('kfList')); drawKf();
    });
  });
  $('kfSave').addEventListener('click', function(){
    if (!isAdm()) return toast('Log in as R4/R5 to edit', true);
    const nm = $('kfName').value.trim();
    const m = byName(nm);
    if (!m) return toast('Pick a player from the list', true);
    // keep the S1 skill level from the kvkscheduler import: the form only edits stars
    const old = kvkStats(m).joiners || {};
    const j = {}; Object.keys(kfSel).forEach(h => {
      if (kfSel[h].value === '') return;
      const o = jv(old[h]);
      j[h] = o && o.k ? {s: +kfSel[h].value, k: o.k} : {s: +kfSel[h].value};
    });
    const b = this; b.disabled = true;
    const body = Object.assign({action:'joiners', name: nm, joiners: j}, admCred());
    apiPost(body).then(r => {
      if (!r.ok) throw new Error(r.error);
      setData(r.data);
      toast('Heroes saved for ' + nm + ' ✓');
      hooks.renderAll();
    }).catch(e => {
      toast((e && e.message) || 'Error', true);
    }).then(() => { b.disabled = false; });
  });
}
