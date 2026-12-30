import {
  EVENTS, TA_MAX, TA_SUBS, TA_CMD, TA_SEATS, PIN_CODES, PIN_LABEL,
  MAP_POS, MAP_VAL, MAP_ADJ, MAP_W, MAP_H, MAP_IMG, SECTOR_U, SECTOR_L,
  NODE_NOTE, TA_GROUPS, TA_PHASE_LABEL, TA_PHASE_NAME, TA_TIMELINE,
  PREP, RV_LANES, RV_OURS, mapResolve
} from './data.js';
import {
  state, hooks, $, el, clear, fmtPow, load, store, toast, copyText, seg,
  meLink, sectorOf, evLabel, rrect, wrapText, saveCanvasPng, hasLocalOffset, utcToLocal
} from './state.js';
import { mtTxt, byName, admin, run } from './api.js';
import { battleScores, byScore, noTroopsText } from './score.js';

export function pinOf(m, ev){
  const g = m.g[ev] || '';
  return PIN_CODES.indexOf(g) >= 0 ? g : '';
}

export function taPlan(ev){
  const scores = battleScores('ta'), strongest = byScore(scores);
  const yes = state.members.filter(m => m.s[ev] === 'Yes').sort(strongest);
  const cmd = yes.filter(m => pinOf(m, ev) === 'CMD').slice(0, TA_CMD);
  const budget = TA_MAX - cmd.length;
  let pinnedF = yes.filter(m => { const g = pinOf(m, ev); return g && g !== 'CMD' && g !== 'SUB'; });
  const overflow = pinnedF.slice(budget);
  pinnedF = pinnedF.slice(0, budget);
  const pinnedSub = yes.filter(m => pinOf(m, ev) === 'SUB' || (pinOf(m, ev) === 'CMD' && cmd.indexOf(m) < 0)).concat(overflow);
  const auto = yes.filter(m => cmd.indexOf(m) < 0 && pinnedF.indexOf(m) < 0 && pinnedSub.indexOf(m) < 0);
  const nF = Math.min(budget, pinnedF.length + auto.length), autoN = nF - pinnedF.length;

  // Adaptive mode based on fighters excluding Commanders:
  // <= 20: 4 compact groups (L1, L2, UP=4+6, LO=3+5)
  // 21-27: 6 lanes + Special Force (no 1-player Reaction Teams)
  // 28+  : full 6 lanes + Special Force + Reaction Team 1 & 2 (min 2 each)
  const mode = nF <= 20 ? 'compact' : (nF <= 27 ? 'mid' : 'full');

  const lanes = [], laneOf = {};
  let force = [], rt1 = [], rt2 = [];

  if (mode === 'compact'){
    const compKeys = ['L1', 'L2', 'UP', 'LO'];
    const compCount = Math.min(4, Math.max(nF, 0));
    // Map existing TA_PINS codes onto compact groups without needing new Code.gs pins:
    // L1* -> L1, L2* -> L2, L4*/L6*/RT1 -> UP, L3*/L5*/RT2 -> LO
    const pinTarget = g => {
      if (g === 'L1M' || g === 'L1S') return { k: 'L1', main: g === 'L1M' };
      if (g === 'L2M' || g === 'L2S') return { k: 'L2', main: g === 'L2M' };
      if (g === 'L4M' || g === 'L6M') return { k: 'UP', main: true };
      if (g === 'L4S' || g === 'L6S' || g === 'RT1') return { k: 'UP', main: false };
      if (g === 'L3M' || g === 'L5M') return { k: 'LO', main: true };
      if (g === 'L3S' || g === 'L5S' || g === 'RT2') return { k: 'LO', main: false };
      return null;
    };
    compKeys.forEach((k, i) => { laneOf[k] = { lane: i + 1, key: k, main: null, sup: [] }; });
    const extraCompact = [];
    pinnedF.forEach(m => {
      const g = pinOf(m, ev);
      if (g === 'SF'){ extraCompact.push(m); return; }
      const pt = pinTarget(g);
      if (!pt) return;
      const L = laneOf[pt.k];
      if (pt.main && !L.main) L.main = m; else L.sup.push(m);
    });
    const pool = extraCompact.concat(auto.slice(0, autoN)).sort(strongest);
    const activeLaneKeys = compKeys.filter((k, i) => i < compCount || laneOf[k].main || laneOf[k].sup.length);
    let needM = 0;
    activeLaneKeys.forEach(k => { if (!laneOf[k].main) needM++; });
    const mTake = Math.min(needM, pool.length);
    const mains = pool.slice(0, mTake);
    const sAuto = pool.slice(mTake);
    activeLaneKeys.forEach(k => { if (!laneOf[k].main && mains.length) laneOf[k].main = mains.shift(); });
    activeLaneKeys.forEach(k => {
      const L = laneOf[k];
      if (!L.main && L.sup.length){ L.sup.sort(strongest); L.main = L.sup.shift(); }
      if (L.main) lanes.push(L);
    });
    sAuto.forEach(m => {
      if (!lanes.length){ force.push(m); return; }
      let best = null;
      lanes.forEach(L => { if (!best || L.sup.length < best.sup.length) best = L; });
      best.sup.push(m);
    });
    const rest = auto.slice(autoN);
    const benchAll = pinnedSub.concat(rest), subs = benchAll.slice(0, TA_SUBS), reserve = benchAll.slice(TA_SUBS);
    const fighting = cmd.length + lanes.reduce((a,L) => a + 1 + L.sup.length, 0) + force.length;
    const activeKeys = ['L1', 'L2', 'UP', 'LO'];
    return { mode, activeKeys, total: yes.length, fighting, cmd, lanes, force, rt1, rt2, subs, reserve, overflow, scores };
  }

  // Mid (21-27 fighters: 6 lanes + SF, no RT) and Full (28+ fighters: 6 lanes + SF + RT1 & RT2)
  const laneCount = 6;
  for (let li = 1; li <= laneCount; li++) laneOf[li] = { lane: li, key: 'L' + li, main: null, sup: [] };
  const pinLane = code => Number(code.charAt(1));
  let pS = 0, pR = 0, pFc = 0;
  pinnedF.forEach(m => {
    const g = pinOf(m, ev);
    if (/^L\dM$/.test(g)){ const L = laneOf[pinLane(g)]; if (!L.main) L.main = m; else { L.sup.push(m); pS++; } }
    else if (/^L\dS$/.test(g)){ laneOf[pinLane(g)].sup.push(m); pS++; }
    else if (g === 'SF'){ force.push(m); pFc++; }
    else if (g === 'RT1' || g === 'RT2'){
      if (mode === 'mid'){ force.push(m); pFc++; }
      else { (g === 'RT1' ? rt1 : rt2).push(m); pR++; }
    }
  });

  // Target seat counts (no 1-player RT groups!)
  const targetF = mode === 'mid' ? 6 + Math.max(0, nF - 24) : 6;
  const targetS = mode === 'mid' ? 6 + Math.min(6, Math.max(0, nF - 18)) : 12;
  const targetR = mode === 'full' ? Math.max(4, nF - 24) : 0;

  let needM = 0;
  for (let li = 1; li <= laneCount; li++) if (!laneOf[li].main) needM++;
  const need = {
    M: needM,
    F: Math.max(0, targetF - pFc),
    S: Math.max(0, targetS - pS),
    R: Math.max(0, targetR - pR)
  };
  let left = autoN;
  ['M','F','S','R'].forEach(k => { const t = Math.min(need[k], left); need[k] = t; left -= t; });
  need.S += left;

  let idx = 0;
  const take = k => { const r = auto.slice(idx, idx + k); idx += k; return r; };
  const mains = take(need.M), fAuto = take(need.F), sAuto = take(need.S), rAuto = take(need.R);
  for (let li = 1; li <= laneCount; li++){ const L2 = laneOf[li]; if (!L2.main && mains.length) L2.main = mains.shift(); }
  for (let li = 1; li <= laneCount; li++){ const L3 = laneOf[li]; if (!L3.main && L3.sup.length){ L3.sup.sort(strongest); L3.main = L3.sup.shift(); } }
  for (let li = 1; li <= laneCount; li++) if (laneOf[li].main) lanes.push(laneOf[li]);
  force = force.concat(fAuto);
  // Fill 1st supporter on all 6 lanes first, then 2nd supporter prioritizing Strike lanes L1-L3 before Hold lanes L4-L6
  sAuto.forEach(m => {
    if (!lanes.length){ force.push(m); return; }
    let best = null;
    lanes.forEach(L => { if (!best || L.sup.length < best.sup.length) best = L; });
    best.sup.push(m);
  });
  rAuto.forEach(m => (rt1.length <= rt2.length ? rt1 : rt2).push(m));
  const rest = auto.slice(idx);
  const benchAll = pinnedSub.concat(rest), subs = benchAll.slice(0, TA_SUBS), reserve = benchAll.slice(TA_SUBS);
  const fighting = cmd.length + lanes.reduce((a,L) => a + 1 + L.sup.length, 0) + force.length + rt1.length + rt2.length;
  const activeKeys = ['L1','L2','L3','L4','L5','L6','SF']
    .concat(mode === 'full' || rt1.length ? ['RT1'] : [])
    .concat(mode === 'full' || rt2.length ? ['RT2'] : []);
  return { mode, activeKeys, total: yes.length, fighting, cmd, lanes, force, rt1, rt2, subs, reserve, overflow, scores };
}

export function roleOf(ev, name){
  const p = taPlan(ev);
  let r = null;
  if (p.cmd.some(m => m.name === name)) r = {key:'CMD', role:'Commander', mates:p.cmd};
  p.lanes.forEach(l => {
    if (l.main.name === name) r = {key:l.key, role:'Main Player', mates:l.sup, mateLabel:'Your Supporters'};
    l.sup.forEach(x => { if (x.name === name) r = {key:l.key, role:'Supporter', mates:[l.main].concat(l.sup), mateLabel:'Your lane'}; });
  });
  [['force','SF'],['rt1','RT1'],['rt2','RT2']].forEach(x => {
    if (p[x[0]].some(m => m.name === name)) r = {key:x[1], role:TA_GROUPS[x[1]].name, mates:p[x[0]], mateLabel:'Your team'};
  });
  if (p.subs.some(m => m.name === name)) r = {key:null, role:'Substitute'};
  if (p.reserve.some(m => m.name === name)) r = {key:null, role:'Reserve'};
  if (r && r.mates) r.mates = r.mates.filter(m => m.name !== name);
  return r;
}

export function membersOf(p, key){
  if (key === 'CMD') return p.cmd;
  if (key === 'SF') return p.force;
  if (key === 'RT1') return p.rt1;
  if (key === 'RT2') return p.rt2;
  const l = p.lanes.filter(x => x.key === key)[0];
  return l ? [l.main].concat(l.sup) : [];
}

export function routeText(key, ph, home){
  return TA_GROUPS[key].routes[ph].map(c => { const n = mapResolve(c, home); return n === 'T0' ? 'Temple' : n; }).join(' → ');
}
export function resolveText(str, home){
  return String(str).replace(/\b([UL])(\d{2})\b/g, (_, s, n) => (s === 'U' ? SECTOR_U[home] : SECTOR_L[home]) + n);
}
export function orderText(key, ph, home, mode){
  let txt = TA_GROUPS[key].orders[ph];
  if (mode === 'compact'){
    if (key === 'CMD' && ph === 2) txt = 'Captain slots: Lanes 1 and 2 first (crossings next to the Temple), then Upper Wing (UP) and Lower Wing (LO). Check in chat that our crossings are taken.';
    else if (key === 'CMD' && ph === 3) txt = 'Every few minutes check the enemy crossings. Coordinate L1, L2, UP and LO if any crossing is lost. 20:00: remind UP to go 24 → 28. At 38:00 call "FULL RESET".';
    else if (key === 'L1' && ph === 2) txt = txt.replace('with Lane 2 and SF', 'with Lane 2');
    else if (key === 'L2' && ph === 2) txt = txt.replace('with Lane 1 and SF', 'with Lane 1');
  } else if (mode === 'mid'){
    if (key === 'CMD' && ph === 3) txt = txt.replace('Send SF, RT1 or RT2', 'Send SF');
  }
  return resolveText(txt, home);
}

/* ---------- MAP ---------- */
function xy(id){ const p = MAP_POS[id]; return [p[0], p[1] + 50]; }
export function nodeInfo(id){
  if (id === 'T0') return 'Temple of Tides · +1,800/min + 50,000 at the end · opens at 40:00 · no Captains';
  const n = +id.slice(1), v = MAP_VAL[id];
  return id + ' · +' + v.toLocaleString('en') + '/min' + (NODE_NOTE[n] ? ' · ' + NODE_NOTE[n] : '') +
    ' · roads to ' + (MAP_ADJ[id] || []).map(x => x === 'T0' ? 'Temple' : x).join(', ');
}

export function mapSvg(ev, keys, ph){
  const home = sectorOf(ev), overview = keys.length > 1;
  const routes = keys.map((k, i) => {
    const g = TA_GROUPS[k];
    return {
      k, i, color: g.color,
      ids: g.routes[ph].map(c => mapResolve(c, home)),
      target: mapResolve(g.target[ph], home),
      anchor: mapResolve(g.anchor[ph], home)
    };
  });
  let box;
  function fit(ids, pad, minW){
    const xs = ids.map(id => xy(id)[0]), ys = ids.map(id => xy(id)[1]);
    const x0 = Math.min.apply(null,xs)-pad, x1 = Math.max.apply(null,xs)+pad, y0 = Math.min.apply(null,ys)-pad-40, y1 = Math.max.apply(null,ys)+pad;
    let w = Math.max(x1-x0, minW), h = Math.max(y1-y0, w*0.62);
    const cx = (x0+x1)/2, cy = (y0+y1)/2;
    if (w/h < 1.1) w = h*1.1;
    w = Math.min(w, MAP_W); h = Math.min(h, MAP_H);
    return [Math.max(0, Math.min(MAP_W-w, cx-w/2)), Math.max(0, Math.min(MAP_H-h, cy-h/2)), w, h];
  }
  if (state.whole) box = [0,0,MAP_W,MAP_H];
  else if (overview){
    const ids = ['T0']; for (let n=1;n<=31;n++) ids.push(home+n);
    routes.forEach(r => ids.push(r.target));
    box = fit(ids, 140, 950);
  } else {
    box = fit(routes[0].ids.concat([routes[0].target, routes[0].anchor, 'T0']), 130, 760);
  }
  const k = box[2] / 1100;
  const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box.map(Math.round).join(' ')+'" role="img" aria-label="Battle map">'];
  out.push('<image href="'+MAP_IMG+'" x="0" y="0" width="'+MAP_W+'" height="'+MAP_H+'" preserveAspectRatio="none"/>');
  out.push('<rect x="0" y="0" width="'+MAP_W+'" height="'+MAP_H+'" fill="#0a0e16" opacity="'+(overview ? .18 : .34)+'"/>');
  const hq = xy(home+'1');
  const hqY = (hq[1] + 64*k > box[1] + box[3]) ? (hq[1] - 62*k) : (hq[1] + 26*k);
  out.push('<g pointer-events="none"><rect x="'+(hq[0]-62*k)+'" y="'+hqY+'" width="'+(124*k)+'" height="'+(36*k)+'" rx="'+(18*k)+'" fill="#0a0e16" opacity=".85"/>' +
    '<text x="'+hq[0]+'" y="'+(hqY+25*k)+'" text-anchor="middle" font-size="'+(22*k)+'" font-weight="800" fill="#f3cf86" font-family="system-ui,sans-serif">OUR HQ</text></g>');
  routes.forEach(r => {
    if (r.ids.length < 2) return;
    const off = overview ? (r.i - Math.floor(routes.length / 2)) * 7 * k : 0;
    const pts = r.ids.map(id => { const p = xy(id); return (p[0]+off)+','+(p[1]+off*0.4); }).join(' ');
    const w = overview ? 5.5*k : 13*k;
    out.push('<g class="node" data-g="'+r.k+'">');
    out.push('<polyline class="route" points="'+pts+'" stroke="#0a0e16" stroke-opacity=".75" stroke-width="'+(w+7*k)+'"/>');
    out.push('<polyline class="route'+(overview?'':' anim')+'" points="'+pts+'" stroke="'+r.color+'" stroke-width="'+w+'"'+(overview?' stroke-opacity=".85"':'')+'/>');
    out.push('<polyline class="route" points="'+pts+'" stroke="transparent" stroke-width="'+(34*k)+'"/>');
    if (!overview){
      for (let j=1;j<r.ids.length;j++){
        const a = xy(r.ids[j-1]), b = xy(r.ids[j]), mx = (a[0]+b[0])/2, my = (a[1]+b[1])/2;
        const ang = Math.atan2(b[1]-a[1], b[0]-a[0])*180/Math.PI, s = 15*k;
        out.push('<path d="M'+(-s)+' '+(-s)+'L'+s+' 0L'+(-s)+' '+s+'z" transform="translate('+mx+' '+my+') rotate('+ang+')" fill="'+r.color+'" stroke="#0a0e16" stroke-width="'+(3*k)+'"/>');
      }
      const s0 = xy(r.ids[0]);
      out.push('<circle cx="'+s0[0]+'" cy="'+s0[1]+'" r="'+(13*k)+'" fill="'+r.color+'" stroke="#0a0e16" stroke-width="'+(4*k)+'"/>');
    }
    out.push('</g>');
  });
  const tags = {};
  routes.forEach(r => { (tags[r.target] = tags[r.target] || []).push(r); });
  if (!overview){
    const r0 = routes[0], t = xy(r0.target);
    if (r0.anchor !== r0.target){
      const an = xy(r0.anchor), ar = 24*k, ay = an[1] + 9*k;
      out.push('<circle cx="'+an[0]+'" cy="'+ay+'" r="'+ar+'" fill="none" stroke="#0a0e16" stroke-opacity=".7" stroke-width="'+(7*k)+'" pointer-events="none"/>');
      out.push('<circle cx="'+an[0]+'" cy="'+ay+'" r="'+ar+'" fill="none" stroke="#fff" stroke-width="'+(4*k)+'" stroke-dasharray="'+(7*k)+' '+(5*k)+'" pointer-events="none"/>');
    }
    out.push('<circle class="pulse" cx="'+t[0]+'" cy="'+t[1]+'" r="'+(46*k)+'" fill="none" stroke="'+r0.color+'" stroke-width="'+(8*k)+'"/>');
    const lab = 'TARGET ' + (r0.target === 'T0' ? 'TEMPLE' : r0.target), tw = (lab.length*14+30)*k;
    out.push('<g pointer-events="none"><rect x="'+(t[0]-tw/2)+'" y="'+(t[1]-104*k)+'" width="'+tw+'" height="'+(40*k)+'" rx="'+(20*k)+'" fill="'+r0.color+'" stroke="#0a0e16" stroke-width="'+(3*k)+'"/>' +
      '<text x="'+t[0]+'" y="'+(t[1]-77*k)+'" text-anchor="middle" font-size="'+(23*k)+'" font-weight="800" fill="#111" font-family="system-ui,sans-serif">'+lab+'</text></g>');
  } else Object.keys(tags).forEach(id => {
    const p = xy(id), list = tags[id], tw = 62*k, th = 32*k, cols = id === 'T0' ? 3 : 2;
    list.forEach((t, j) => {
      const cx = p[0] - (Math.min(list.length, cols)*(tw+4*k))/2 + (j % cols)*(tw+4*k);
      const cy = p[1] - 92*k - Math.floor(j / cols)*(th+4*k);
      out.push('<g class="node" data-g="'+t.k+'"><rect x="'+cx+'" y="'+cy+'" width="'+tw+'" height="'+th+'" rx="'+(16*k)+'" fill="'+t.color+'" stroke="#0a0e16" stroke-width="'+(3*k)+'"/>' +
        '<text x="'+(cx+tw/2)+'" y="'+(cy+th*0.72)+'" text-anchor="middle" font-size="'+(21*k)+'" font-weight="800" fill="#111" font-family="system-ui,sans-serif">'+t.k+'</text></g>');
    });
  });
  Object.keys(MAP_POS).forEach(id => {
    if (!MAP_POS[id]) return;
    const p = xy(id);
    out.push('<circle class="node" data-n="'+id+'" cx="'+p[0]+'" cy="'+p[1]+'" r="'+(id==='T0'?70:34)+'" fill="transparent"/>');
    if (state.selNode === id) out.push('<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(id==='T0'?70:38)+'" fill="none" stroke="#fff" stroke-width="'+(5*k)+'" pointer-events="none"/>');
  });
  out.push('</svg>');
  return out.join('');
}

/* ---------- PLAN VIEW ---------- */
export function pline(m, right){
  return el('div',{cls:'p'},[
    el('span',{cls:'nm',text:m.name}),
    el('span',{cls:'stat',text: right != null ? right : (m.rank+' · MT '+mtTxt(m))})
  ]);
}

export function renderChips(node, current, onPick, withViking){
  clear(node);
  const p14 = taPlan('ta14'), p19 = taPlan('ta19');
  EVENTS.forEach(ev => {
    const p = ev.k === 'ta14' ? p14 : p19;
    node.appendChild(el('button',{type:'button',cls:'chip'+(current===ev.k?' on':''), onclick(){ onPick(ev.k); }},[
      ev.short, el('span',{cls:'n',text:p.fighting+'/30'})
    ]));
  });
  if (withViking){
    const vk = state.members.filter(m => m.s.viking === 'Online' || m.s.viking === 'Offline').length;
    node.appendChild(el('button',{type:'button',cls:'chip'+(current==='viking'?' on':''), onclick(){ onPick('viking'); }},[
      'Vikings', el('span',{cls:'n',text:String(vk)})
    ]));
  }
}

const COMPACT_PIN_CODES = ['CMD', 'L1M', 'L1S', 'L2M', 'L2S', 'L4M', 'L4S', 'L3M', 'L3S', 'SUB'];
const MID_PIN_CODES = ['CMD', 'L1M', 'L2M', 'L3M', 'L4M', 'L5M', 'L6M', 'L1S', 'L2S', 'L3S', 'L4S', 'L5S', 'L6S', 'SF', 'SUB'];
const COMPACT_PIN_LABEL = {
  L4M: 'UP Main (Upper)', L4S: 'UP Supporter',
  L3M: 'LO Main (Lower)', L3S: 'LO Supporter'
};

export function admLine(m, ev, isCmd, right, mode){
  const cur = pinOf(m, ev);
  const compact = mode === 'compact';
  const labelOf = c => !c ? 'Auto' : ((compact && COMPACT_PIN_LABEL[c]) || PIN_LABEL[c] || c);
  const statTxt = (cur ? '📌 ' : '') + (right != null ? right : m.rank + ' · MT ' + mtTxt(m));
  const line = el('div',{cls:'p sl-p'},[
    el('div',{cls:'sl-m'},[
      el('span',{cls:'nm',text:m.name}),
      el('span',{cls:'stat',text:statTxt})
    ])
  ]);
  const sel = el('select',{cls:'pin', title:'Pin a role', 'aria-label':'Pin role for ' + m.name, onchange(){
    const v = this.value, b = this; b.blur(); b.disabled = true;
    run(admin('setGroup',{ev, name:m.name, group:v}).then(() => { b.disabled = false; }, e => { b.value = cur; b.disabled = false; throw e; }),
      v ? m.name + ' pinned: ' + labelOf(v) : m.name + ' back to auto');
  }});
  const baseCodes = compact ? COMPACT_PIN_CODES : (mode === 'mid' ? MID_PIN_CODES : PIN_CODES);
  const codes = cur && baseCodes.indexOf(cur) < 0 ? baseCodes.concat([cur]) : baseCodes;
  [''].concat(codes).forEach(c => {
    const o = el('option',{value:c, text: labelOf(c)});
    if (c === cur) o.selected = true;
    sel.appendChild(o);
  });
  line.appendChild(sel);
  return line;
}

export function groupCard(key, ms, ev, adm, mode){
  const g = TA_GROUPS[key], home = sectorOf(ev);
  const c = el('div',{cls:'card grp',style:'--c:'+g.color},[
    el('h3',null,[ el('span',null,[el('span',{cls:'badge',style:'background:'+g.color,text:g.short}), resolveText(g.name, home)]), el('span',{cls:'muted small',text:ms.length+(ms.length===1?' player':' players')}) ]),
    el('div',{cls:'small muted',style:'margin:-2px 0 6px',text:resolveText(g.job, home)})
  ]);
  if (!ms.length) c.appendChild(el('div',{cls:'empty small',text: key === 'CMD' ? (mode === 'compact' ? 'Not picked yet. 1 Commander is enough for ≤20 fighters.' : 'Not picked yet. R4/R5 pick 2 Commanders.') : 'Nobody yet'}));
  ms.forEach(m => c.appendChild(adm ? admLine(m, ev, key === 'CMD', null, mode) : pline(m)));
  if (key === 'CMD'){
    const det = el('details',{cls:'more-box'},[
      el('summary',{text:'Commander phase orders'}),
      el('div',{style:'margin-top:6px'},[
        ...[2,3,4].map(n => el('div',{cls:'order'},[
          el('div',{cls:'ph',text:TA_PHASE_LABEL[n] + ' · ' + TA_PHASE_NAME[n]}),
          el('div',{cls:'small',text:orderText('CMD', n, home, mode)})
        ])),
        el('button',{type:'button',cls:'link small',style:'margin-top:6px',text:'Copy Commander orders',onclick(){ copyText(groupOrder(ev, 'CMD'), 'CMD order copied'); }})
      ])
    ]);
    c.appendChild(det);
  }
  if (!adm && key !== 'CMD') c.appendChild(el('button',{type:'button',cls:'link small',text:'Show route on map',onclick(){ selectGroup(key); }}));
  return c;
}

export function lanesCard(tier, p, ev, home, adm){
  const strike = tier === 'strike', compact = p.mode === 'compact';
  const title = compact ? (strike ? 'Temple lanes (L1–L2)' : 'Flank wings (Upper & Lower)') : (strike ? 'Lanes 1–3' : 'Lanes 4–6');
  const sub = compact
    ? (strike ? 'Crossings ' + home + '30, ' + home + '31' : 'Upper ' + home + '19/' + home + '28 · Lower ' + home + '27/' + home + '18')
    : (strike ? 'Crossings ' + home + '30, ' + home + '31, ' + home + '27' : 'Crossings ' + home + '28, ' + home + '18, ' + home + '19');
  const c = el('div',{cls:'card grp',style:'--c:'+(strike?'#f5b83d':'#4fc4c9')},[
    el('h3',null,[ title, el('span',{cls:'muted small',text: sub}) ])
  ]);
  const ls = compact
    ? p.lanes.filter(l => strike ? (l.key === 'L1' || l.key === 'L2') : (l.key === 'UP' || l.key === 'LO'))
    : p.lanes.filter(l => strike ? l.lane <= 3 : l.lane >= 4);
  if (!ls.length) c.appendChild(el('div',{cls:'empty small',text:'Nobody yet'}));
  ls.forEach(l => {
    const g = TA_GROUPS[l.key];
    const box = el('div',{cls:'lane'},[
      el('div',{cls:'lanehead'},[ el('b',{cls:'nm'},[el('span',{cls:'badge',style:'background:'+g.color,text:l.key}), resolveText(g.name.split(' · ')[1], home)]),
        adm ? null : el('button',{type:'button',cls:'link small',text:'Map',onclick(){ selectGroup(l.key); }}) ]),
      adm ? admLine(l.main, ev, false, 'Main · MT '+mtTxt(l.main), p.mode) : pline(l.main, 'Main · MT '+mtTxt(l.main))
    ]);
    l.sup.forEach(x => box.appendChild(adm ? admLine(x, ev, false, 'Supporter · MT '+mtTxt(x), p.mode) : pline(x, 'Supporter · MT '+mtTxt(x))));
    if (!l.sup.length) box.appendChild(el('div',{cls:'small muted',text:'No Supporters yet'}));
    c.appendChild(box);
  });
  return c;
}

export function simpleCard(title, ms, note, ev, adm, mode){
  const c = el('div',{cls:'card grp',style:'--c:var(--line)'},[
    el('h3',null,[title, el('span',{cls:'muted small',text:ms.length+' players'})]),
    el('div',{cls:'small muted',style:'margin:-2px 0 6px',text:note})
  ]);
  ms.forEach(m => c.appendChild(adm ? admLine(m, ev, false, null, mode) : pline(m)));
  return c;
}

function renderVikings(body){
  [['Online','var(--yes)'],['Offline','var(--blue)']].forEach(x => {
    const ms = state.members.filter(m => m.s.viking === x[0]).sort((a,b) => b.mt - a.mt);
    const c = el('div',{cls:'card grp',style:'--c:'+x[1]},[el('h3',null,[x[0], el('span',{cls:'muted small',text:ms.length+' players'})])]);
    if (!ms.length) c.appendChild(el('div',{cls:'empty small',text:'Nobody yet'}));
    ms.forEach(m => c.appendChild(pline(m, m.s.vtroops==='Send' ? 'sends troops' : (m.s.vtroops==='No'?'no troops':''))));
    body.appendChild(c);
  });
}

export function selectGroup(k){
  state.group = k; state.groupTouched = true; state.selNode = null;
  renderPlan();
  const mc = $('mapCard'); if (mc) mc.scrollIntoView({behavior:'smooth', block:'start'});
}

function orderCard(ev, key, p, home){
  const g = TA_GROUPS[key], ms = membersOf(p, key);
  const box = el('div',{style:'margin-top:10px'},[
    el('div',{cls:'lanehead'},[
      el('b',null,[el('span',{cls:'badge',style:'background:'+g.color,text:g.short}), resolveText(g.name, home)]),
      el('button',{type:'button',cls:'link small',text:'Copy order',onclick(){ copyText(groupOrder(ev, key), key+' order copied'); }})
    ]),
    el('div',{cls:'small muted',text:resolveText(g.job, home)}),
    el('div',{cls:'small',style:'margin-top:6px',text: ms.length ? ms.map(m => m.name).join(', ') : 'Nobody yet'})
  ]);
  [2,3,4].forEach(n => {
    box.appendChild(el('div',{cls:'order',style: n===state.phase ? 'outline:1px solid '+g.color : null},[
      el('div',{cls:'ph',text: TA_PHASE_LABEL[n]+' · '+TA_PHASE_NAME[n]}),
      key === 'CMD' ? null : el('div',{cls:'rt',text: routeText(key, n, home)}),
      el('div',{cls:'small',text:orderText(key, n, home, p.mode)})
    ]));
  });
  return box;
}

export function renderPlan(){
  const lg0 = $('evChips'); clear(lg0); lg0.className = 'legions';
  const showLoc = hasLocalOffset();
  [['ta14','Legion 1, 14:00 UTC',14],['ta19','Legion 2, 19:00 UTC',19]].forEach(x => {
    const pp = taPlan(x[0]);
    lg0.appendChild(el('button',{type:'button',cls:'legion'+(state.ev===x[0]?' on':''), onclick(){
      state.ev = x[0]; state.group = 'ALL'; state.groupTouched = false; state.selNode = null;
      renderPlan(); hooks.renderTaMe(); renderPrep();
    }},[
      el('b',{text:x[1]}),
      showLoc ? el('small',{text: utcToLocal(x[2]) + ' your time'}) : null,
      el('span',{text: pp.fighting + ' of 30 in the plan'})
    ]));
  });
  const body = $('planBody'); clear(body);
  hooks.writeUrl();
  const vk = state.members.filter(m => m.s.viking === 'Online' || m.s.viking === 'Offline').length;
  if (state.ev === 'viking'){
    body.appendChild(el('button',{type:'button',cls:'link',text:'Back to Tri-Alliance Clash',onclick(){ state.ev = 'ta14'; renderPlan(); hooks.renderTaMe(); renderPrep(); }}));
    renderVikings(body); return;
  }
  const ev = state.ev, p = taPlan(ev), home = sectorOf(ev);
  const meName = load('haz_find'), myR = meName ? roleOf(ev, meName) : null;
  if (state.group === 'ALL' && !state.groupTouched && myR && myR.key && myR.key !== 'CMD') state.group = myR.key;
  if (state.group !== 'ALL' && p.activeKeys.indexOf(state.group) < 0) state.group = 'ALL';

  const modeNote = p.mode === 'compact' ? 'Compact 4-group plan (≤20 fighters).'
    : (p.mode === 'mid' ? '6 lanes + Special Force (21–27 fighters, no Reaction).' : 'Full 9-group plan (28+ fighters).');
  body.appendChild(el('p',{cls:'muted small',style:'margin:2px 2px 6px'},[
    p.total + ' signed up, ' + p.fighting + ' in the plan. Sector ' + home + '. ' + modeNote + ' ',
    vk ? el('button',{type:'button',cls:'link small',style:'padding:0',text:'Vikings: ' + vk,onclick(){ state.ev = 'viking'; renderPlan(); hooks.renderTaMe(); }}) : null
  ]));

  const tld = el('details',{cls:'card',style:'padding:10px 14px'},[ el('summary',{style:'cursor:pointer;font-weight:800',text:'Minute by minute'}) ]);
  const tl = el('div',{cls:'tl',style:'margin-top:8px'});
  TA_TIMELINE.forEach(t => tl.appendChild(el('div',{cls: /STOP|RESET/.test(t[1]) ? 'hot' : null},[
    el('span',{cls:'t',text:t[0]}), el('b',{text:t[1]}),
    el('span',{cls:'x',text:resolveText(p.mode === 'compact' ? t[2].replace('Lane 4:', 'UP:') : t[2], home)})
  ])));
  tld.appendChild(tl);

  const mc = el('div',{cls:'card' + (state.group === 'ALL' ? ' overview' : ''), id:'mapCard'});
  const phs = el('div',{cls:'seg',style:'width:100%'});
  [2,3,4].forEach(n => phs.appendChild(el('button',{type:'button',cls: state.phase===n?'on':null, style:'flex:1;padding:7px 4px;line-height:1.2', onclick(){ state.phase = n; state.selNode = null; renderPlan(); }},[
    el('div',{text:TA_PHASE_NAME[n]}),
    el('div',{style:'font-size:11.5px;font-weight:500;opacity:.8',text:TA_PHASE_LABEL[n]})
  ])));
  mc.appendChild(phs);
  const pills = el('div',{cls:'chips',style:'margin-top:8px'});
  ['ALL'].concat(p.activeKeys).forEach(k => {
    const on = state.group === k, c = k === 'ALL' ? '' : TA_GROUPS[k].color;
    pills.appendChild(el('button',{type:'button',cls:'chip'+(on?' on':''),
      style: k === 'ALL' ? null : 'background:'+c+';color:#111;border:'+(on?'3px solid var(--text)':'1.5px solid rgba(0,0,0,.25)')+(on?'':';opacity:.82'),
      text: k === 'ALL' ? 'All groups' : k,
      onclick(){ state.group = k; state.groupTouched = true; state.selNode = null; renderPlan(); }
    }));
  });
  mc.appendChild(pills);

  const keys = state.group === 'ALL' ? p.activeKeys : [state.group];
  const mb = el('div',{cls:'mapbox'});
  mb.innerHTML = mapSvg(ev, keys, state.phase);
  mb.appendChild(el('div',{cls:'mapinfo',text: state.selNode ? nodeInfo(state.selNode) : (state.group === 'ALL' ? 'Tap a line or a tag to see one group. Tap any building for details.' : 'Follow the arrows from the dot. White dashed ring = our crossing, 1 march stays here. Tap a building for details.')}));
  mb.addEventListener('click', e => {
    const g = e.target.closest && e.target.closest('.node'); if (!g) return;
    if (g.getAttribute('data-g')){ state.group = g.getAttribute('data-g'); state.groupTouched = true; state.selNode = null; renderPlan(); return; }
    state.selNode = g.getAttribute('data-n'); renderPlan();
  });
  const lg = el('div',{cls:'legend'});
  if (state.group !== 'ALL') lg.appendChild(el('button',{type:'button',cls:'link small',text:'← All groups',onclick(){ state.group = 'ALL'; state.groupTouched = true; state.selNode = null; renderPlan(); }}));
  const key = el('span',{cls:'mkey'});
  key.innerHTML = '<span><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"/></svg>Our crossing (1 march stays)</span>' +
    '<span><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="3.6" opacity=".75"/><circle cx="8" cy="8" r="5.5" fill="none" stroke="#E29A1D" stroke-width="2"><animate attributeName="r" values="4;6.5;4" dur="1.6s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;.45;1" dur="1.6s" repeatCount="indefinite"/></circle></svg>Attack target</span>' +
    '<span><svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true"><defs><marker id="lgA" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="currentColor"/></marker></defs><line x1="2" y1="6" x2="17" y2="6" stroke="currentColor" stroke-width="2" marker-end="url(#lgA)"/></svg>March route</span>';
  lg.appendChild(key);
  lg.appendChild(el('button',{type:'button',cls:'link small',style:'margin-left:auto',text: state.whole ? 'Zoom in' : 'Whole map', onclick(){ state.whole = !state.whole; renderPlan(); }}));
  mb.appendChild(lg);
  mc.appendChild(mb);

  if (state.group !== 'ALL') mc.appendChild(orderCard(ev, state.group, p, home));
  else mc.appendChild(el('p',{cls:'muted small',style:'margin:10px 2px 0',text:'Pick a group above to see its route and orders for each phase.'}));
  body.appendChild(mc);
  body.appendChild(tld);

  body.appendChild(rosterCard(p, ev, home));
  body.appendChild(el('button',{type:'button',cls:'btn',text:'Export plan as PNG',onclick(){ exportPng(ev); }}));
  body.appendChild(groupCard('CMD', p.cmd, ev, false, p.mode));
  if (p.mode !== 'compact' || p.force.length) body.appendChild(groupCard('SF', p.force, ev, false, p.mode));
  body.appendChild(lanesCard('strike', p, ev, home));
  body.appendChild(lanesCard('hold', p, ev, home));
  if (p.mode === 'full' || p.rt1.length) body.appendChild(groupCard('RT1', p.rt1, ev, false, p.mode));
  if (p.mode === 'full' || p.rt2.length) body.appendChild(groupCard('RT2', p.rt2, ev, false, p.mode));
  if (p.subs.length) body.appendChild(simpleCard('Substitutes', p.subs, 'Online at the start. You fill an empty place.', ev, false, p.mode));
  if (p.reserve.length) body.appendChild(simpleCard('Reserve', p.reserve, 'No place this time.', ev, false, p.mode));
  body.appendChild(el('button',{type:'button',cls:'btn',text:'Copy full order for chat',onclick(){ copyText(fullOrder(ev), 'Full order copied'); }}));
}

/* ---------- chat orders & roster ---------- */
export function groupOrder(ev, key){
  const p = taPlan(ev), home = sectorOf(ev), g = TA_GROUPS[key], ms = membersOf(p, key);
  const lines = ['[HAZ] ' + g.short + ' ' + resolveText(g.name, home) + ' — ' + evLabel(ev) + ' — sector ' + home,
    'Players: ' + (ms.length ? ms.map(m => m.name).join(', ') : '—')];
  [2,3,4].forEach(n => lines.push(TA_PHASE_LABEL[n] + (key==='CMD' ? '' : ' | ' + routeText(key, n, home)) + ' | ' + orderText(key, n, home, p.mode)));
  return lines.join('\n');
}

export function fullOrder(ev){
  const p = taPlan(ev), home = sectorOf(ev), U = SECTOR_U[home], L = SECTOR_L[home];
  const names = a => a.length ? a.map(m => m.name).join(', ') : '—';
  const lines = ['[HAZ] TRI-ALLIANCE CLASH — ' + evLabel(ev), 'Our sector ' + home + ' | Upper rival ' + U + ' | Lower rival ' + L + ' | 1 march on our crossing, 2 on the enemy crossing',
    'CMD: ' + names(p.cmd)];
  p.lanes.forEach(l => lines.push(l.key + ' ' + resolveText(TA_GROUPS[l.key].name.split(' · ')[1], home) + ': ' + l.main.name + ' | Sup: ' + names(l.sup) + ' | start ' + routeText(l.key, 2, home)));
  if (p.mode !== 'compact' || p.force.length) lines.push('SF: ' + names(p.force) + ' | hammer for ' + U + '31 / ' + L + '30, first wave into the Temple');
  if (p.mode === 'full' || p.rt1.length) lines.push('RT1: ' + names(p.rt1) + ' | upper side: ' + U + '31, ' + U + '27, ' + U + '18');
  if (p.mode === 'full' || p.rt2.length) lines.push('RT2: ' + names(p.rt2) + ' | lower side: ' + L + '30, ' + L + '28, ' + L + '19');
  if (p.subs.length) lines.push('SUB: ' + names(p.subs));
  lines.push('20:00 ' + (p.mode === 'compact' ? 'UP' : 'L4') + ': ' + home + '24 → ' + home + '28 → ' + U + '27 | 38:00 FULL RESET | 40:00 Temple, keep ' + U + '31 + ' + L + '30');
  return lines.join('\n');
}

export function rosterRows(p, home){
  const U = SECTOR_U[home], L = SECTOR_L[home], rows = [];
  const cross = key => {
    if (key === 'UP') return home + '19→' + U + '18 · ' + home + '28→' + U + '27';
    if (key === 'LO') return home + '27→' + L + '28 · ' + home + '18→' + L + '19';
    const g = TA_GROUPS[key];
    return mapResolve(g.anchor[3], home) + ' → ' + mapResolve(g.target[3], home);
  };
  p.lanes.forEach(l => {
    const ms = [l.main].concat(l.sup);
    const flex = l.sup.length >= 2 ? l.sup.slice().sort(byScore(p.scores)).pop() : null;
    rows.push({key:l.key, where: cross(l.key), players: ms.map(m => ({name:m.name, mt:mtTxt(m), lead:m===l.main, flex:m===flex}))});
  });
  const extras = [];
  if (p.mode !== 'compact' || p.force.length) extras.push(['SF', p.force, 'Hub '+home+'29 · hammer']);
  if (p.mode === 'full' || p.rt1.length) extras.push(['RT1', p.rt1, 'Upper side '+U]);
  if (p.mode === 'full' || p.rt2.length) extras.push(['RT2', p.rt2, 'Lower side '+L]);
  extras.push(['CMD', p.cmd, 'HQ · buffs']);
  extras.forEach(x => {
    rows.push({key:x[0], where:x[2], players:x[1].map(m => ({name:m.name, mt:mtTxt(m), flex: x[0]==='RT1'||x[0]==='RT2'}))});
  });
  if (p.subs.length) rows.push({key:'SUB', where:'Fill empty places', players:p.subs.map(m => ({name:m.name, mt:mtTxt(m), flex:true}))});
  return rows;
}

function rosterCard(p, ev, home){
  const c = el('div',{cls:'card'},[
    el('h2',null,['Team roster']),
    el('p',{cls:'muted small',style:'margin:0 0 8px',text:'★ = lane lead · ↔ = can be moved to help another lane when asked'})
  ]);
  const t = el('div',{cls:'roster'});
  rosterRows(p, home).forEach(r => {
    const col = r.key === 'SUB' ? '#8e9ab0' : TA_GROUPS[r.key].color;
    const names = el('div',{cls:'rn'});
    if (!r.players.length) names.appendChild(el('span',{cls:'muted',text:'—'}));
    r.players.forEach(m => names.appendChild(el('span',{cls:'rp'+(m.lead?' lead':'')},[ (m.lead?'★ ':'') + m.name + (m.flex?' ↔':''), el('i',{text:' '+m.mt}) ])));
    t.appendChild(el('div',{cls:'rr',style:'--c:'+col},[ el('div',{cls:'rk'},[ el('span',{cls:'badge',style:'background:'+col,text:r.key}), el('span',{cls:'small muted',text:r.where}) ]), names ]));
  });
  c.appendChild(t);
  return c;
}

export function linksText(ev){
  const p = taPlan(ev), home = sectorOf(ev);
  const lines = ['[HAZ] ' + evLabel(ev) + ' — your personal plan (tap your name):'];
  rosterRows(p, home).forEach(r => r.players.forEach(m => lines.push(r.key + ' · ' + m.name + ' — ' + meLink(m.name))));
  return lines.join('\n');
}

/* ---------- EXPORT TA PNG ---------- */
export function exportPng(ev, onReady){
  const p = taPlan(ev), home = sectorOf(ev), U = SECTOR_U[home], L = SECTOR_L[home];
  const img = new Image();
  img.onload = () => { try { drawPng(img, p, ev, home, U, L, onReady); } catch(e){ toast('Export failed', true); } };
  img.onerror = () => toast('Map image did not load', true);
  img.src = MAP_IMG;
  if (!onReady) toast('Making the picture…');
}

function drawPng(img, p, ev, home, U, L, onReady){
  const W = 1600, M = 40, F = 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
  const keys = p.activeKeys;
  const ids = ['T0']; for (let n=1;n<=31;n++) ids.push(home+n);
  keys.forEach(k => [2,3].forEach(ph => ids.push(mapResolve(TA_GROUPS[k].target[ph], home))));
  const xs = ids.map(i => xy(i)[0]), ys = ids.map(i => xy(i)[1]);
  const bx = Math.max(0, Math.min.apply(null,xs)-120), by = Math.max(0, Math.min.apply(null,ys)-150);
  const bw = Math.min(MAP_W - bx, Math.max.apply(null,xs)+140 - bx), bh = Math.min(MAP_H - by, Math.max.apply(null,ys)+110 - by);
  const mw = W - 2*M, sc = mw / bw, mh = Math.round(bh * sc);
  const rows = rosterRows(p, home), cols = rows.length <= 5 ? 2 : 3, cw = (W - 2*M - (cols - 1)*20) / cols;
  const cardH = rows.map(r => 58 + Math.max(1, r.players.length) * 30 + 14);
  const rowH = []; for (let i=0;i<rows.length;i+=cols) rowH.push(Math.max.apply(null, cardH.slice(i,i+cols)));
  const rosterH = rowH.reduce((a,b) => a+b+20, 0);
  const H = 130 + mh + 40 + 50 + rosterH + 40 + 150 + 40 + 230 + 60;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#0e121b'; c.fillRect(0,0,W,H);
  c.fillStyle = '#f3cf86'; c.font = '800 44px '+F; c.fillText('HAZ · Tri-Alliance Clash', M, 70);
  c.fillStyle = '#e9edf5'; c.font = '600 24px '+F;
  c.fillText(evLabel(ev) + '  ·  our sector ' + home + '  ·  upper rival ' + U + '  ·  lower rival ' + L + '  ·  ' + p.fighting + '/30 fighting', M, 110);
  const my = 130;
  c.save(); rrect(c, M, my, mw, mh, 18); c.clip();
  c.drawImage(img, bx * img.naturalWidth / MAP_W, by * img.naturalHeight / MAP_H, bw * img.naturalWidth / MAP_W, bh * img.naturalHeight / MAP_H, M, my, mw, mh);
  c.fillStyle = 'rgba(10,14,22,.28)'; c.fillRect(M, my, mw, mh);
  const P = id => { const q = xy(id); return [M + (q[0]-bx)*sc, my + (q[1]-by)*sc]; };
  const drawBranch = (arr, color, off) => {
    [['rgba(10,14,22,.8)', 11], [color, 6]].forEach(st => {
      c.strokeStyle = st[0]; c.lineWidth = st[1]; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
      arr.forEach((id, j) => { const q = P(id); if (j) c.lineTo(q[0]+off, q[1]+off*0.4); else c.moveTo(q[0]+off, q[1]+off*0.4); }); c.stroke();
    });
  };
  keys.forEach((k, gi) => {
    const g = TA_GROUPS[k], off = (gi - Math.floor(keys.length / 2)) * 4;
    let r = g.routes[2].map(cd => mapResolve(cd, home));
    if (k === 'L4') r = r.concat(g.routes[3].slice(1).map(cd => mapResolve(cd, home)));
    drawBranch(r, g.color, off);
    if (k === 'UP' || k === 'LO'){
      drawBranch(g.routes[3].map(cd => mapResolve(cd, home)), g.color, off);
    }
  });
  c.setLineDash([8,6]); c.strokeStyle = '#fff'; c.lineWidth = 3;
  [18,19,27,28,30,31].forEach(n => { const q = P(home+n); c.beginPath(); c.arc(q[0], q[1], 22, 0, 7); c.stroke(); });
  c.setLineDash([]);
  const tags = {};
  keys.forEach(k => {
    if (k === 'UP' || k === 'LO'){
      [2, 3].forEach(ph => { const t = mapResolve(TA_GROUPS[k].target[ph], home); (tags[t] = tags[t] || []).push(k); });
    } else {
      const t = mapResolve(TA_GROUPS[k].target[k==='L4'?3:2], home); (tags[t] = tags[t] || []).push(k);
    }
  });
  c.font = '800 20px '+F;
  Object.keys(tags).forEach(id => {
    const q = P(id), list = tags[id];
    list.forEach((k, j) => {
      const tw = 62, th = 30, x = q[0] - (list.length*(tw+4))/2 + j*(tw+4), y = q[1] - 62;
      c.fillStyle = TA_GROUPS[k].color; rrect(c, x, y, tw, th, 15); c.fill(); c.strokeStyle = '#0a0e16'; c.lineWidth = 3; c.stroke();
      c.fillStyle = '#111'; c.textAlign = 'center'; c.fillText(k, x + tw/2, y + 22); c.textAlign = 'left';
    });
  });
  const hq = P(home+'1'), hqY = (hq[1] + 58 > my + mh) ? (hq[1] - 54) : (hq[1] + 22);
  c.fillStyle = 'rgba(10,14,22,.85)'; rrect(c, hq[0]-60, hqY, 120, 32, 16); c.fill();
  c.fillStyle = '#f3cf86'; c.font = '800 18px '+F; c.textAlign = 'center'; c.fillText('OUR HQ', hq[0], hqY+22); c.textAlign = 'left';
  c.restore();
  let y = my + mh + 34;
  c.fillStyle = '#8e9ab0'; c.font = '500 20px '+F;
  c.fillText('Lines = start routes (03:00). Dashed rings = our 6 crossings: 1 march stays. Tags = enemy crossing each group attacks.', M, y);
  y += 50; c.fillStyle = '#e9edf5'; c.font = '800 30px '+F; c.fillText('Teams', M, y);
  c.fillStyle = '#8e9ab0'; c.font = '500 20px '+F; c.fillText('★ lane lead   ↔ can move to help', M + 110, y);
  y += 20;
  rows.forEach((r, i) => {
    const col = r.key === 'SUB' ? '#8e9ab0' : TA_GROUPS[r.key].color, ci = i % cols, ri = Math.floor(i / cols);
    const x = M + ci * (cw + 20), yy = y + rowH.slice(0, ri).reduce((a,b) => a+b+20, 0), h = rowH[ri];
    c.fillStyle = '#171d2a'; rrect(c, x, yy, cw, h, 14); c.fill();
    c.fillStyle = col; c.fillRect(x, yy+14, 6, h-28);
    c.fillStyle = col; rrect(c, x+20, yy+16, 66, 30, 15); c.fill();
    c.fillStyle = '#111'; c.font = '800 19px '+F; c.textAlign = 'center'; c.fillText(r.key, x+53, yy+38); c.textAlign = 'left';
    c.fillStyle = '#e9edf5'; c.font = '700 20px '+F; c.fillText(r.where, x+98, yy+38);
    if (!r.players.length){ c.fillStyle = '#8e9ab0'; c.font = '500 19px '+F; c.fillText('—', x+22, yy+82); }
    r.players.forEach((m, j) => {
      const ly = yy + 82 + j*30;
      c.fillStyle = m.lead ? '#f3cf86' : '#e9edf5'; c.font = (m.lead?'800 ':'500 ') + '20px '+F;
      let nm = (m.lead?'★ ':'') + m.name + (m.flex?'  ↔':'');
      while (c.measureText(nm).width > cw - 120 && nm.length > 4) nm = nm.slice(0, -2);
      c.fillText(nm, x+22, ly);
      c.fillStyle = '#8e9ab0'; c.font = '500 17px '+F; c.textAlign = 'right'; c.fillText('MT ' + m.mt, x+cw-18, ly); c.textAlign = 'left';
    });
  });
  y += rosterH + 30;
  c.fillStyle = '#e9edf5'; c.font = '800 30px '+F; c.fillText('Timeline', M, y); y += 20;
  const tw = (W - 2*M - 6*10) / 7;
  TA_TIMELINE.forEach((t, i) => {
    const x = M + i*(tw+10), hot = /RESET|Temple/.test(t[1]);
    c.fillStyle = hot ? '#3a2f17' : '#171d2a'; rrect(c, x, y, tw, 140, 12); c.fill();
    c.fillStyle = '#f3cf86'; c.font = '800 22px '+F; c.fillText(t[0], x+12, y+32);
    c.fillStyle = '#e9edf5'; c.font = '700 18px '+F; c.fillText(t[1], x+12, y+58);
    c.fillStyle = '#b6c0d2'; c.font = '500 15px '+F;
    wrapText(c, resolveText(p.mode === 'compact' ? t[2].replace('Lane 4:', 'UP:') : t[2], home), x+12, y+82, tw-24, 19);
  });
  y += 180;
  c.fillStyle = '#e9edf5'; c.font = '800 30px '+F; c.fillText('Key rules', M, y); y += 36;
  c.font = '500 21px '+F; c.fillStyle = '#e9edf5';
  ['1 march stays on OUR crossing. 2 marches attack the ENEMY crossing opposite.',
    'Do not go deeper than the enemy crossing. Do not fight for buildings inside.',
    '20:00: ' + (p.mode === 'compact' ? 'UP' : 'L4') + ' goes ' + home + '24 → ' + home + '28 → ' + U + '27.   38:00 FULL RESET: Conscript, far lanes walk to the Temple.',
    '40:00: L1 keeps ' + U + '31, L2 keeps ' + L + '30. Everyone else into the Temple, 11+ marches.',
    'Low on energy? Type "energy" in alliance chat.'].forEach(t => { y += wrapText(c, '•  ' + t, M, y, W-2*M, 28) + 6; });
  c.fillStyle = '#5d6a82'; c.font = '500 17px '+F; c.fillText('nooxic.github.io/Haz  ·  type your name there for your own route', M, H - 24);
  const fname = 'HAZ_' + (ev === 'ta14' ? 'TA1400' : 'TA1900') + '_sector' + home + '.png';
  if (onReady) onReady(cv, fname);
  else saveCanvasPng(cv, fname, 'HAZ TA plan', 'PNG saved');
}

/* ---------- PREP ---------- */
export function renderPrep(){
  const box = $('checklist'); if (!box) return;
  clear(box);
  let st = {};
  try { st = JSON.parse(load('haz_prep') || '{}'); } catch(e){}
  PREP.forEach((t, i) => {
    box.appendChild(el('button',{
      type:'button', role:'checkbox', 'aria-checked': st[i] ? 'true' : 'false',
      cls:'prep-ck' + (st[i] ? ' on' : ''),
      onclick(){ st[i] = !st[i]; store('haz_prep', JSON.stringify(st)); renderPrep(); }
    },[
      el('span',{cls:'box','aria-hidden':'true',text: st[i] ? '✓' : ''}),
      el('span',{cls:'txt small',text:t})
    ]));
  });
  const ev = state.ev === 'viking' ? 'ta14' : state.ev, home = sectorOf(ev);
  const note = $('prepSectorNote');
  if (note) note.textContent = 'Crossing codes match ' + evLabel(ev) + ' — our sector ' + home + ' (upper rival ' + SECTOR_U[home] + ', lower rival ' + SECTOR_L[home] + ').';
  ['prepRules','prepCmd'].forEach(id => {
    const ul = $(id); if (!ul) return;
    if (!ul.dataset.tpl) ul.dataset.tpl = ul.innerHTML;
    ul.innerHTML = resolveText(ul.dataset.tpl, home);
  });
}

/* ---------- TA ME CARD ---------- */
export function renderTaMe(sealCardFn){
  const box = $('taMe'); if (!box) return; clear(box);
  const me = load('haz_find'), m = me ? byName(me) : null;
  if (!m){ box.appendChild(el('div',{cls:'note',style:'margin-bottom:10px'},['Tap ', el('b',{text:'Pick your name'}), ' at the top to see your group and orders.'])); return; }
  if (state.ev === 'viking') return;
  const ev = state.ev, r = roleOf(ev, m.name), home = sectorOf(ev);
  if (!r){ box.appendChild(el('div',{cls:'note',style:'margin-bottom:10px',text: m.s[ev] === 'Yes' ? 'You are signed up. Your group appears when the plan is ready.' : 'You are not in this legion. Check the other one.'})); return; }
  if (!r.key){ box.appendChild(sealCardFn(['TA', r.role === 'Substitute' ? 'SUB' : 'RES'], 'blank', r.role, null, null, [ r.role === 'Substitute' ? 'Be online at the start. If a place is empty you play.' : 'No place this time. Watch chat in case someone drops out.' ], null)); return; }
  const g = TA_GROUPS[r.key];
  const title = r.key === 'CMD' ? 'Commander' : (resolveText(g.name, home).split(' · ')[0] + (r.role === 'Main Player' ? ', Main' : r.role === 'Supporter' ? ', Supporter' : ''));
  box.appendChild(sealCardFn(['YOU', g.short], 'wood', title, null, null, [ resolveText(g.job, home) ], null));
}

/* ---------- R4 PLAN CHECKS & REVIEWS ---------- */
export function planChecks(ev, p){
  const out = [], home = sectorOf(ev);
  if (!p.total){ out.push(['warn','Nobody selected yet.']); return out; }
  const reqCmd = p.mode === 'compact' ? 1 : TA_CMD;
  if (p.cmd.length < reqCmd) out.push(['bad','Commanders: ' + p.cmd.length + ' of ' + reqCmd + ' picked.']);
  else if (p.mode === 'compact') out.push(['ok','Compact mode (≤20 fighters): 4 strong groups (L1, L2, UP, LO)' + (p.cmd.length > 1 ? ' · 1 Commander is enough here.' : ' + 1 Commander.')]);
  else if (p.mode === 'mid') out.push(['ok','6 lanes + Special Force (21–27 fighters; Reaction Teams open at 28+).']);
  if (p.fighting < TA_MAX) out.push(['warn','Only ' + p.fighting + ' of ' + TA_MAX + ' fighting places filled.']);
  const reqLanes = p.mode === 'compact' ? ['L1','L2','UP','LO'] : ['L1','L2','L3','L4','L5','L6'];
  const missing = reqLanes.filter(k => !p.lanes.some(l => l.key === k));
  if (missing.length) out.push(['bad','No Main Player on ' + missing.join(', ') + ': those crossings are empty.']);
  const noSup = p.lanes.filter(l => !l.sup.length).map(l => l.key);
  if (noSup.length) out.push(['bad','No Supporter on ' + noSup.join(', ') + ': one march must stay on our crossing, two attack. One player cannot do both well.']);
  if (p.mode !== 'compact' && !p.force.length) out.push(['warn','Special Force is empty: no hammer for ' + SECTOR_U[home] + '31 / ' + SECTOR_L[home] + '30.']);
  const all = p.cmd.concat.apply(p.cmd, p.lanes.map(l => [l.main].concat(l.sup))).concat(p.force, p.rt1, p.rt2);
  const noMt = all.concat(p.subs).filter(m => !m.mt).map(m => m.name + (m.mtEst ? ' (~' + m.mtSort + ')' : ''));
  if (noMt.length) out.push(['warn','No Mystic Trial for ' + noMt.slice(0,6).join(', ') + (noMt.length > 6 ? ' +' + (noMt.length-6) : '') + ': placed by an estimate from power (~). Add their real MT in Players.']);
  const noTroops = noTroopsText(all.concat(p.subs), p.scores);
  if (noTroops) out.push(['warn', noTroops]);
  if (p.overflow && p.overflow.length) out.push(['bad','Too many pinned players for ' + TA_MAX + ' places: ' + p.overflow.map(m => m.name).join(', ') + ' moved to substitutes. Unpin someone.']);
  if (p.reserve.length) out.push(['warn', p.reserve.length + ' selected beyond 30 + ' + TA_SUBS + ' substitutes. They get no place: ' + p.reserve.map(m => m.name).slice(0,6).join(', ') + (p.reserve.length > 6 ? '…' : '')]);
  const pool = all.concat(p.subs).slice().sort((a,b) => b.power - a.power), top = pool.slice(0,20);
  const sum = top.reduce((a,m) => a + (m.power||0), 0);
  const subsTop = top.filter(m => p.subs.indexOf(m) >= 0).map(m => m.name);
  out.push(['warn','Matchmaking: top-20 power ≈ ' + fmtPow(sum) + (subsTop.length ? ' · ' + subsTop.length + ' of them are substitutes (' + subsTop.join(', ') + '). Keep them only if they will really be online.' : ' · no substitutes in the top 20.') + ' (Uses Power from the roster; the game counts squad power, so this is a guide.)']);
  if (!out.some(x => x[0] === 'bad')) out.unshift(['ok','Plan looks complete.']);
  return out;
}

export function checkCard(ev, p){
  const c = el('div',{cls:'card'},[ el('h2',null,['Plan check']) ]);
  planChecks(ev, p).forEach(x => c.appendChild(el('div',{cls:'ck '+x[0],text:(x[0]==='ok'?'✓ ':x[0]==='bad'?'✗ ':'• ') + x[1]})));
  return c;
}

function laneTarget(k){ return TA_GROUPS[k].name.split('→')[1].trim(); }

export function renderReview(){
  const f = $('reviewForm'); if (!f) return;
  if (!state.rv) state.rv = {
    ev: EVENTS.filter(e => /^ta/.test(e.k))[0].k, place: 0, temple: false,
    date: new Date().toISOString().slice(0,10), taken: {}, lost: {}, absent: {}, note: ''
  };
  const rv = state.rv, home = sectorOf(rv.ev);
  if (!rv.taken) rv.taken = {};
  if (!rv.lost) rv.lost = {};
  if (!rv.absent) rv.absent = {};
  if (rv.note == null) rv.note = '';
  clear(f);
  const evSeg = el('div',{cls:'seg'});
  EVENTS.filter(e => /^ta/.test(e.k)).forEach(e => evSeg.appendChild(el('button',{cls: e.k===rv.ev?'on':null, text:e.short, type:'button', onclick(){ rv.ev = e.k; renderReview(); }})));
  f.appendChild(el('p',{cls:'muted small',style:'margin:8px 0',text:'Fill this in right after the battle. After 2–3 battles you see which lanes are weak.'}));
  f.appendChild(el('div',{cls:'row'},[ el('span',{cls:'lbl',text:'Battle'}), evSeg ]));
  f.appendChild(el('div',{cls:'row'},[ el('span',{cls:'lbl',text:'Date'}), el('input',{type:'date',value:rv.date,style:'max-width:170px',onchange(){ rv.date = this.value; }}) ]));
  f.appendChild(el('div',{cls:'row'},[ el('span',{cls:'lbl',text:'Our place'}), seg([{v:1,t:'1st',c:'yes'},{v:2,t:'2nd',c:'mid'},{v:3,t:'3rd',c:'no'}], rv.place, v => { rv.place = v; renderReview(); }) ]));
  f.appendChild(el('div',{cls:'row'},[ el('span',{cls:'lbl',text:'Temple ours at the end'}), seg([{v:true,t:'Yes',c:'yes'},{v:false,t:'No',c:'no'}], rv.temple, v => { rv.temple = v === true; renderReview(); }) ]));
  f.appendChild(el('div',{cls:'small',style:'margin-top:10px',text:'Enemy crossings we took (at least once before 40:00):'}));
  const tk = el('div',{cls:'chk',id:'rvTaken'});
  RV_LANES.forEach(k => {
    const val = laneTarget(k);
    const cb = el('input',{type:'checkbox',value:val,onchange(){ if (this.checked) rv.taken[val] = 1; else delete rv.taken[val]; }});
    cb.checked = !!rv.taken[val];
    tk.appendChild(el('label',null,[ cb, k + ' · ' + mapResolve(val, home) ]));
  });
  f.appendChild(tk);
  f.appendChild(el('div',{cls:'small',text:'Our crossings we lost and did not take back:'}));
  const ls = el('div',{cls:'chk',id:'rvLost'});
  RV_OURS.forEach(n => {
    const cb = el('input',{type:'checkbox',value:n,onchange(){ if (this.checked) rv.lost[n] = 1; else delete rv.lost[n]; }});
    cb.checked = !!rv.lost[n];
    ls.appendChild(el('label',null,[ cb, home + n ]));
  });
  f.appendChild(ls);
  const signed = state.members.filter(m => m.s[rv.ev] === 'Yes').sort((a, b) => a.name.localeCompare(b.name));
  const attBox = el('div',{cls:'chk',id:'rvAtt'});
  if (signed.length){
    f.appendChild(el('div',{cls:'small',style:'margin-top:10px',text:'Attendance (' + signed.length + ' signed up — uncheck no-shows):'}));
    signed.forEach(m => {
      const cb = el('input',{type:'checkbox',value:m.name,onchange(){ if (this.checked) delete rv.absent[m.name]; else rv.absent[m.name] = 1; }});
      cb.checked = !rv.absent[m.name];
      attBox.appendChild(el('label',null,[ cb, m.name ]));
    });
    f.appendChild(attBox);
  }
  const noteEl = el('textarea',{id:'rvNote',rows:'3',maxlength:'300',placeholder:'What went wrong / what worked (optional)'});
  noteEl.value = rv.note;
  noteEl.addEventListener('input', () => { rv.note = noteEl.value; });
  f.appendChild(noteEl);
  f.appendChild(el('button',{type:'button',cls:'btn',text:'Save review',onclick(){
    const pick = id => { const a = []; $(id).querySelectorAll('input:checked').forEach(i => a.push(i.value)); return a.join(', '); };
    const present = [], absent = [];
    attBox.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      if (cb.checked) present.push(cb.value); else absent.push(cb.value);
    });
    run(admin('saveReview',{ev:rv.ev, sector:home, date:rv.date, place:rv.place, temple:rv.temple, taken:pick('rvTaken'), lost:pick('rvLost'), note:noteEl.value, present, absent}).then(() => { state.rv = null; renderReview(); }), 'Review & attendance saved ✓');
  }}));
  renderReviewStats();
}

export function renderReviewStats(){
  const box = $('reviewStats'); if (!box) return; clear(box);
  const rs = (state.reviews || []).filter(r => /^ta/.test(r.ev));
  if (!rs.length){ box.appendChild(el('div',{cls:'small muted',style:'margin-top:10px',text:'No reviews yet.'})); return; }
  box.appendChild(el('h3',{style:'margin:14px 0 4px',text:'Lanes over the last ' + rs.length + ' battle' + (rs.length>1?'s':'')}));
  RV_LANES.forEach(k => {
    const t = laneTarget(k), n = rs.filter(r => r.taken.split(/,\s*/).indexOf(t) >= 0).length, pct = Math.round(100*n/rs.length);
    box.appendChild(el('div',{cls:'row'},[ el('span',{cls:'lbl'},[ el('span',{cls:'badge',style:'background:'+TA_GROUPS[k].color,text:k}), ' enemy ' + (t[0]==='U' ? 'upper ' : 'lower ') + t.slice(1) ]),
      el('span',{cls:'tag',style: pct < 50 ? 'color:var(--no)' : 'color:var(--yes)', text: n + '/' + rs.length + ' taken' }) ]));
  });
  const lostCount = {}; rs.forEach(r => r.lost.split(/,\s*/).forEach(x => { if (x) lostCount[x] = (lostCount[x]||0) + 1; }));
  const lostTxt = Object.keys(lostCount).sort((a,b) => lostCount[b]-lostCount[a]).map(x => x + ' ×' + lostCount[x]).join(', ');
  box.appendChild(el('div',{cls:'small muted',style:'margin-top:6px',text:'Our crossings lost: ' + (lostTxt || 'none') + ' · Temple held: ' + rs.filter(r => r.temple === 'Yes').length + '/' + rs.length}));
  rs.slice(0,5).forEach(r => {
    box.appendChild(el('div',{cls:'small',style:'border-top:1px solid var(--line);padding:7px 0;margin-top:6px'},[
      el('b',{text: r.date.slice(0,10) + ' · ' + evLabel(r.ev) + ' · ' + (r.place ? '#' + r.place : 'place ?') }),
      el('div',{cls:'muted',text:'Took: ' + (r.taken||'—') + ' · Lost: ' + (r.lost||'—') + ' · Temple: ' + r.temple + (r.note ? ' · ' + r.note : '')})
    ]));
  });
}

export function initTaEvents(){
  if ($('ckReset')) $('ckReset').addEventListener('click', () => { store('haz_prep', null); renderPrep(); });
}
