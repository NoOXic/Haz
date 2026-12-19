import { HERO_GEN } from './data.js';
import {
  state, hooks, $, el, clear, isEditing, norm, load, savePin, loadPin, clearPin, hasSavedPinFor,
  toast, copyText
} from './state.js';
import { apiPost, setData, byName, saveMe, admin, isAdm, admCred } from './api.js';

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
  let best = 0, main = '';
  Object.keys(ty).forEach(k => { if (sc(ty[k]) > best){ best = sc(ty[k]); main = k; } });
  const heroes = r.heroes || [];
  let hp = 0, red = 0, w = 0, stars = 0;
  heroes.forEach(h => { stars += h.st || 0; hp += (h.st || 0) * 1000 + (h.w || 0) * 100 + (h.g || 0); red += h.red || 0; w = Math.max(w, h.w || 0); });
  return { row: r, ty, best, main, inf: sc(ty.Inf), heroes, heroPow: hp, stars, red, widget: w,
    joiners: r.joiners || {}, role: r.role || '', has: !!(r.inf || r.cav || r.arc || heroes.length) };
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
function joinTxt(j){
  const items = Object.keys(j || {}).map(h => ({h, o: jv(j[h])})).filter(x => x.o);
  return items.length ? items.sort((a,b) => jrank(b.o) - jrank(a.o)).map(x => x.h + ' ' + jlabel(x.o)).join(', ') : '';
}
function recipe(txt){ return String(txt || '').split(',').map(x => x.split('/').map(y => y.trim()).filter(Boolean)).filter(a => a.length).slice(0, 4); }

export function kvkPlan(){
  const cfg = kvkCfg(), all = state.members.map(m => ({m, st: kvkStats(m)}));
  const out = {};
  [['ATK', cfg.attack], ['DEF', cfg.defence]].forEach(p => {
    const role = p[0], rec = recipe(p[1]);
    const leaders = all.filter(x => x.st.role === role).sort((a,b) => (b.st.best - a.st.best) || (b.st.heroPow - a.st.heroPow));
    const rallies = leaders.map(x => ({lead: x.m, slots: rec.map(alts => ({alts, who: null, hero: '', lv: 0}))}));
    const used = {}; leaders.forEach(x => { used[x.m.name] = 1; });
    for (let si = 0; si < rec.length; si++) rallies.forEach(ra => {
      const slot = ra.slots[si]; let best = null;
      all.forEach(x => {
        if (used[x.m.name]) return;
        slot.alts.forEach(h => {
          const o = jv(x.st.joiners[h]); if (!o) return; const lv = jrank(o);
          if (!best || lv > best.lv || (lv === best.lv && x.st.best > best.x.st.best)) best = {x, h, lv, o};
        });
      });
      if (best){ slot.who = best.x.m; slot.hero = best.h; slot.lv = best.lv; slot.o = best.o; used[best.x.m.name] = 1; }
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
    if (ra.lead.name === name) res.push({role, lead: true, n: i + 1, ra});
    ra.slots.forEach(sl => { if (sl.who && sl.who.name === name) res.push({role, lead: false, n: i + 1, ra, hero: sl.hero, lv: sl.lv, o: sl.o}); });
  }));
  return res;
}

function rallyNode(ra, role, n, meName){
  const box = el('div',{cls:'rally' + (role === 'DEF' ? ' def' : '')},[
    el('div',{},[ el('span',{cls:'small muted',text:(role === 'ATK' ? 'Attack rally ' : 'Defence ') + n + ' · lead '}), el('b',{cls:'lead',text:ra.lead.name}) ])
  ]);
  const ol = el('ol',{});
  ra.slots.forEach(sl => {
    ol.appendChild(sl.who ? el('li',{style: meName && sl.who.name === meName ? 'font-weight:800' : null, text: sl.who.name + ': ' + sl.hero + ' ' + jlabel(sl.o)})
      : el('li',{cls:'miss',text:'Missing: ' + sl.alts.join(' or ')}));
  });
  box.appendChild(ol);
  return box;
}

export function kvkHomeNode(m, sealCardFn){
  const plan = kvkPlan(), mine = kvkMyPlace(plan, m.name);
  if (!mine.length) return null;
  const x = mine[0], lines = [];
  mine.forEach(p => {
    lines.push(p.lead ? 'You lead ' + (p.role === 'ATK' ? 'attack rally ' : 'defence ') + p.n + '.'
      : (p.role === 'ATK' ? 'Attack: join ' : 'Defence: reinforce ') + p.ra.lead.name + ' with ' + p.hero + ' as your first hero.');
  });
  return sealCardFn(['KVK', x.lead ? 'LEAD' : x.role], x.role === 'DEF' ? '' : 'red', 'KvK', x.lead ? 'Rally leader' : 'Set joiner', x.role === 'DEF' ? 'blue' : 'red', lines, 'Open KvK', () => hooks.setTab('kvk'));
}

export function kvkRemindersText(){
  const url = location.origin + location.pathname + '?tab=kvk';
  const missing = state.members
    .filter(m => !Object.keys(kvkStats(m).joiners).length)
    .sort((a,b) => (b.power - a.power) || a.name.localeCompare(b.name))
    .map(m => m.name);
  const lines = ['**[HAZ] KvK — Add Your Joiner Heroes**'];
  if (missing.length){
    lines.push('', 'Not filled in yet (' + missing.length + ' of ' + state.members.length + '):', missing.join(', '));
  } else {
    lines.push('Everyone in HAZ has added their KvK heroes! ✓');
  }
  lines.push('', 'Open "My heroes" here: ' + url);
  return lines.join('\n');
}

let kfSel = {};
let _renderPickerFn = null;
export function setKvkPicker(fn){ _renderPickerFn = fn; }

export function syncKvkPinField(){
  const m = byName(($('kfName') && $('kfName').value.trim()) || '');
  const saved = loadPin(m);
  const pinEl = $('kfPin'), chk = $('kfRememberPin'), fgt = $('kfForgetPin');
  if (!pinEl) return;
  // R4/R5 logged in: no player PIN needed
  const adm = isAdm();
  if ($('kfPinWrap')) $('kfPinWrap').classList.toggle('hide', adm);
  if ($('kfAdmNote')) $('kfAdmNote').classList.toggle('hide', !adm);
  if (adm) return;
  if (saved){
    if (!pinEl.value) pinEl.value = saved;
    if (chk) chk.checked = true;
    if (fgt) fgt.classList.remove('hide');
  } else {
    if (fgt) fgt.classList.add('hide');
  }
}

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
  const plan = kvkPlan();
  if (me){
    const st = kvkStats(me), c = el('div',{cls:'card'},[ el('h2',{text: me.name}) ]);
    if (st.has){
      c.appendChild(el('div',{},[ tchip('Inf', st.ty.Inf), tchip('Cav', st.ty.Cav), tchip('Arc', st.ty.Arc) ]));
      if (st.heroes.length) c.appendChild(el('p',{cls:'small',style:'margin:6px 0 0',text:'Arena team: ' + st.heroes.map(heroTxt).join(', ')}));
      c.appendChild(el('p',{cls:'small muted',style:'margin:4px 0 0',text:'From MightPulse' + (st.row.mp ? ', ' + st.row.mp : '') + '.'}));
    } else c.appendChild(el('p',{cls:'small muted',text:'No troop data from MightPulse yet. It updates once a day.'}));
    const jt = joinTxt(st.joiners);
    c.appendChild(el('p',{style:'margin:8px 0 0'},[ el('b',{text:'My heroes: '}), (jt ? jt + '. ' : 'not set yet. '), el('button',{type:'button',cls:'link',style:'padding:0',text: jt ? 'Change' : 'Add them',onclick(){
      $('kvkFormBox').open = true; $('kfName').value = me.name; drawKf(); syncKvkPinField();
      if (!$('kfPin').value) $('kfPin').focus();
    }}) ]));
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
  if (!$('kvkFormBox').open || !$('kfHeroes').firstChild) drawKf();
  if (!isEditing($('kvkFormBox'))) syncKvkPinField();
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

export function renderKvkAdmin(){
  const box = $('kvkAdmin'); if (!box) return; clear(box);
  const plan = kvkPlan(), cfg = kvkCfg();
  const sync = el('div',{cls:'card'},[ el('h2',{text:'Data'}),
    el('p',{cls:'small muted',style:'margin:0 0 8px',text: plan.withMp + ' of ' + state.members.length + ' players have troop data from MightPulse. ' + plan.reported + ' told us their heroes. MightPulse updates by itself once a day (needs the daily trigger), or tap below.'}) ]);
  const sb = el('button',{
    id:'kvkSyncBtn', type:'button', cls:'btn ghost',
    text: kvkSyncState.running ? kvkSyncState.text : 'Update troops & heroes now',
    onclick: startKvkSync
  });
  sb.disabled = kvkSyncState.running;
  sync.appendChild(el('div',{cls:'btns'},[
    sb,
    el('button',{type:'button',cls:'btn ghost',text:'Copy missing heroes reminder (Discord)',onclick(){ copyText(kvkRemindersText(), 'KvK reminder copied ✓'); }})
  ]));
  box.appendChild(sync);

  const all = state.members.map(m => ({m, st: kvkStats(m)})).filter(x => x.st.has);
  const setRole = (m, role) => admin('kvkSet',{name: m.name, role}).catch(e => toast(e.message || 'Error', true));
  const sug = (title, note, sorter, role) => {
    const c = el('div',{cls:'card'},[ el('h2',{text:title}), el('p',{cls:'small muted',style:'margin:0 0 6px',text:note}) ]);
    all.slice().sort(sorter).slice(0, 10).forEach(x => {
      const r = x.st.role;
      c.appendChild(el('div',{cls:'brow'},[
        el('div',{style:'min-width:0;flex:1'},[ el('div',{style:'font-weight:700',text:x.m.name}),
          el('div',{},[ tchip('Inf', x.st.ty.Inf), tchip('Cav', x.st.ty.Cav), tchip('Arc', x.st.ty.Arc) ]),
          el('div',{cls:'small muted',text: x.st.heroes.map(heroTxt).join(', ') + (x.st.red ? ' · ' + x.st.red + ' red gear' : '')}) ]),
        el('button',{type:'button',cls:'chip' + (r === role ? ' on' : ''),text: r === role ? (role === 'ATK' ? 'Attack lead ✓' : 'Defence lead ✓') : (r ? (r === 'ATK' ? 'Attack lead' : 'Defence lead') : 'Make lead'),
          onclick(){ setRole(x.m, r === role ? '' : role); }})
      ]));
    });
    return c;
  };
  box.appendChild(sug('Attack rally leaders', 'Suggested by best troop tier and Truegold, then arena heroes (stars, widget, gear). Tap to make someone an attack lead.',
    (a,b) => (b.st.best - a.st.best) || (b.st.heroPow - a.st.heroPow), 'ATK'));
  box.appendChild(sug('Defence / garrison leaders', 'Suggested by infantry tier first (defence formation is infantry and cavalry), then arena heroes (stars, widget, gear).',
    (a,b) => (b.st.inf - a.st.inf) || (b.st.heroPow - a.st.heroPow), 'DEF'));

  const rc = el('div',{cls:'card'},[ el('h2',{text:'Rallies and set joiners'}),
    el('p',{cls:'small muted',style:'margin:0 0 4px',text:'Attack joiners: ' + cfg.attack + '. Defence: ' + cfg.defence + '. Change them in the Settings sheet ("KvK attack joiners", "KvK defence joiners"); "/" means either hero.'}) ]);
  ['ATK','DEF'].forEach(role => plan[role].forEach((ra, i) => rc.appendChild(rallyNode(ra, role, i + 1))));
  if (!plan.ATK.length && !plan.DEF.length) rc.appendChild(el('p',{cls:'empty small',text:'Pick leaders above, then the joiners fill in by themselves.'}));
  let miss = 0; ['ATK','DEF'].forEach(role => plan[role].forEach(ra => ra.slots.forEach(sl => { if (!sl.who) miss++; })));
  if (miss) rc.appendChild(el('p',{cls:'small',style:'color:var(--no);font-weight:700',text: miss + ' joiner places are empty: not enough players told us their heroes. Ask them to fill "My heroes" on the KvK tab.'}));
  box.appendChild(rc);

  const hc = el('div',{cls:'card'},[ el('h2',{text:'Heroes in HAZ'}) ]);
  const t = el('table',{cls:'ktbl'},[ el('tr',{},[ el('th',{text:'Hero'}), el('th',{text:'Players (stars)'}) ]) ]);
  cfg.heroes.forEach(h => {
    const who = state.members.map(m => { const o = jv(kvkStats(m).joiners[h]); return {m, o, lv: jrank(o)}; }).filter(x => x.lv >= 0).sort((a,b) => b.lv - a.lv);
    t.appendChild(el('tr',{},[ el('td',{style:'font-weight:700',text:h + ' (' + who.length + ')'}), el('td',{text: who.map(x => x.m.name + ' ' + jlabel(x.o)).join(', ') || '—'}) ]));
  });
  hc.appendChild(t); box.appendChild(hc);
}

export function initKvkEvents(){
  $('kfName').addEventListener('input', function(){
    const v = this.value;
    if (byName(v.trim())){ clear($('kfList')); drawKf(); $('kfPin').value = ''; syncKvkPinField(); return; }
    if (_renderPickerFn) _renderPickerFn($('kfList'), v, m => {
      $('kfName').value = m.name; clear($('kfList')); drawKf(); $('kfPin').value = ''; syncKvkPinField();
      if (!$('kfPin').value) $('kfPin').focus();
    });
  });
  $('kfForgetPin').addEventListener('click', () => {
    clearPin(); $('kfPin').value = ''; if ($('bfPin')) $('bfPin').value = '';
    if ($('kfRememberPin')) $('kfRememberPin').checked = false;
    if ($('bfRememberPin')) $('bfRememberPin').checked = false;
    syncKvkPinField();
    toast('Saved PIN removed from this device');
  });
  $('kfSave').addEventListener('click', function(){
    const nm = $('kfName').value.trim(), pin = $('kfPin').value.trim();
    const m = byName(nm);
    if (!m) return toast('Pick your name from the list', true);
    const adm = isAdm();
    if (!adm && !/^\d{4}$/.test(pin)) return toast('PIN must be 4 digits', true);
    // keep the S1 skill level from the kvkscheduler import: the form only edits stars
    const old = kvkStats(m).joiners || {};
    const j = {}; Object.keys(kfSel).forEach(h => {
      if (kfSel[h].value === '') return;
      const o = jv(old[h]);
      j[h] = o && o.k ? {s: +kfSel[h].value, k: o.k} : {s: +kfSel[h].value};
    });
    const remember = !!($('kfRememberPin') && $('kfRememberPin').checked);
    const b = this; b.disabled = true;
    const body = {action:'joiners', name: nm, joiners: j};
    Object.assign(body, adm ? Object.assign({adm: true}, admCred()) : {pin});
    apiPost(body).then(r => {
      if (!r.ok) throw new Error(r.error);
      setData(r.data);
      const updatedM = byName(nm) || m;
      if (!adm){
        // R4/R5 saving for someone else must not change "me" or the saved PIN on this device
        saveMe(updatedM);
        if (remember) savePin(updatedM, pin); else { clearPin(); $('kfPin').value = ''; }
      }
      toast(adm ? 'Heroes saved for ' + nm + ' ✓' : r.created ? 'Saved. This PIN is now yours ✓' : 'Heroes saved ✓');
      hooks.renderAll();
    }).catch(e => {
      const msg = (e && e.message) || 'Error';
      if (!adm && /pin/i.test(msg) && hasSavedPinFor(m)){ clearPin(); $('kfPin').value = ''; syncKvkPinField(); }
      toast(msg, true);
    }).then(() => { b.disabled = false; });
  });
}
