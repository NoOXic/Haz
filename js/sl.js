import {
  SL_EVENTS, SL_MAX, SL_MIN, SL_SUBS, SL_PIN_CODES, SL_PIN_LABEL,
  SL_TEAM_KEYS, SL_PHASE_LABEL, SL_PHASE_NAME, SL_MAP_W, SL_MAP_H,
  SL_NODES, SL_NODE_ORDER, SL_TEAMS, SL_TIMELINE, SL_PREP
} from './sl-data.js';
import {
  state, hooks, $, el, clear, fmtPow, norm, firstSentence,
  load, store, toast, copyText, seg, meLink, slSpawnOf, evLabel,
  rrect, wrapText, saveCanvasPng, isDark, hasLocalOffset, utcToLocal, fmtSlot
} from './state.js';
import { byName, admin, run } from './api.js';
import { kvkStats } from './kvk.js';

const TEAM_ORDER = ['CORE', 'NORTH', 'SOUTH', 'RAID'];
const RUNNER_TEAMS = ['NORTH', 'SOUTH', 'RAID'];
const SL_DEF_JOINERS = ['Howard', 'Gordon', 'Saul', 'Hilde'];
const SL_ATK_JOINERS = ['Chenko', 'Amane', 'Hilde'];

export function slPinOf(m, ev){
  const g = (m.g && m.g[ev]) || '';
  return SL_PIN_CODES.indexOf(g) >= 0 ? g : '';
}

export function slTeamNodes(teamKey, spawn){
  const t = SL_TEAMS[teamKey];
  if (!t) return [];
  return t.nodes[spawn === 'Red' ? 'Red' : 'Blue'] || [];
}

export function slNodeTeam(nodeId, spawn){
  for (let i = 0; i < TEAM_ORDER.length; i++){
    const k = TEAM_ORDER[i];
    if (slTeamNodes(k, spawn).indexOf(nodeId) >= 0) return k;
  }
  return '';
}

function slBestJoiner(m, list){
  const j = kvkStats(m).joiners || {};
  let best = null;
  list.forEach(h => {
    const v = j[h];
    if (v == null || v === '') return;
    const s = typeof v === 'object' ? (+(v.s != null ? v.s : v.st != null ? v.st : v.stars != null ? v.stars : 0) || 0) : (+v || 0);
    const k = typeof v === 'object' ? (+v.k || 0) : 0;
    const rk = k * 10 + s;
    if (!best || rk > best.rk) best = { h, s, k, rk };
  });
  return best ? best.h + ' ' + best.s + '★' + (best.k ? ' S1 ' + best.k : '') : '';
}

function slKvkHint(m, role){
  const st = kvkStats(m);
  if (role === 'Main'){
    if (!st.has) return '';
    const best = st.ty[st.main];
    return best ? st.main + ' ' + best.txt : '';
  }
  if (role === 'Filler'){
    return slBestJoiner(m, SL_DEF_JOINERS) || slBestJoiner(m, SL_ATK_JOINERS);
  }
  return '';
}

/* ---------- AUTO-DISTRIBUTION (slPlan) ---------- */
export function slPlan(ev){
  const yes = state.members
    .filter(m => m.s && m.s[ev] === 'Yes')
    .sort((a, b) => (b.power - a.power) || (b.mtSort - a.mtSort) || a.name.localeCompare(b.name));

  let pinnedF = yes.filter(m => { const g = slPinOf(m, ev); return g && g !== 'SUB'; });
  const overflow = pinnedF.slice(SL_MAX);
  pinnedF = pinnedF.slice(0, SL_MAX);
  const pinnedSub = yes.filter(m => slPinOf(m, ev) === 'SUB').concat(overflow);
  const autoAll = yes.filter(m => pinnedF.indexOf(m) < 0 && pinnedSub.indexOf(m) < 0);

  const nF = Math.min(SL_MAX, pinnedF.length + autoAll.length);
  const autoN = nF - pinnedF.length;
  const auto = autoAll.slice(0, autoN);
  const rest = autoAll.slice(autoN);

  const teams = {};
  TEAM_ORDER.forEach(k => { teams[k] = { key: k, mains: [], fillers: [], runners: [] }; });

  const pinnedRunners = [];
  pinnedF.forEach(m => {
    const g = slPinOf(m, ev);
    if (g === 'RUNNER'){ pinnedRunners.push(m); return; }
    if (/M$/.test(g)){
      const k = g.slice(0, -1);
      if (teams[k].mains.length < SL_TEAMS[k].mains) teams[k].mains.push(m);
      else teams[k].fillers.push(m);
    } else if (teams[g]){
      teams[g].fillers.push(m);
    }
  });

  // Compute target sizes per team using largest-remainder proportions (CORE 33%, NORTH 25%, SOUTH 25%, RAID 17%)
  const minCount = {};
  TEAM_ORDER.forEach(k => { minCount[k] = teams[k].mains.length + teams[k].fillers.length; });
  const target = {};
  const raw = TEAM_ORDER.map(k => ({ k, exact: nF * SL_TEAMS[k].weight }));
  let assigned = 0;
  raw.forEach(x => { target[x.k] = Math.max(minCount[x.k], Math.floor(x.exact)); assigned += target[x.k]; });
  while (assigned < nF){
    raw.sort((a, b) => ((b.exact - target[b.k]) - (a.exact - target[a.k])) || (TEAM_ORDER.indexOf(a.k) - TEAM_ORDER.indexOf(b.k)));
    target[raw[0].k]++;
    assigned++;
  }
  while (assigned > nF){
    const reducible = TEAM_ORDER.filter(k => target[k] > minCount[k]).sort((a, b) => (target[b] - nF * SL_TEAMS[b].weight) - (target[a] - nF * SL_TEAMS[a].weight));
    if (!reducible.length) break;
    target[reducible[0]]--;
    assigned--;
  }

  // Place pinned runners into NORTH / SOUTH / RAID balancing runner count & room
  pinnedRunners.forEach(m => {
    const cand = RUNNER_TEAMS.slice().sort((a, b) => {
      const aSize = teams[a].mains.length + teams[a].fillers.length + teams[a].runners.length;
      const bSize = teams[b].mains.length + teams[b].fillers.length + teams[b].runners.length;
      const aOver = aSize >= target[a] ? 1 : 0;
      const bOver = bSize >= target[b] ? 1 : 0;
      return (aOver - bOver) || (teams[a].runners.length - teams[b].runners.length) || ((target[b] - bSize) - (target[a] - aSize));
    });
    teams[cand[0]].runners.push(m);
  });

  // Ensure targets accommodate pinned runners too
  const curSize = k => teams[k].mains.length + teams[k].fillers.length + teams[k].runners.length;
  let extraOver = 0;
  TEAM_ORDER.forEach(k => {
    const s = curSize(k);
    if (s > target[k]){ extraOver += s - target[k]; target[k] = s; }
  });
  while (extraOver > 0){
    const trim = TEAM_ORDER.filter(k => target[k] > curSize(k)).sort((a, b) => (target[b] - curSize(b)) - (target[a] - curSize(a)));
    if (!trim.length) break;
    target[trim[0]]--;
    extraOver--;
  }

  const pool = auto.slice(); // strongest -> lightest

  // 1. Fill remaining Captains (Mains: 2 CORE, 2 NORTH, 2 SOUTH, 1 RAID) round-robin from strongest
  const mainSlots = ['CORE', 'NORTH', 'SOUTH', 'RAID', 'CORE', 'NORTH', 'SOUTH'];
  mainSlots.forEach(k => {
    if (!pool.length) return;
    const cap = Math.min(SL_TEAMS[k].mains, target[k]);
    if (teams[k].mains.length < cap && curSize(k) < target[k]){
      teams[k].mains.push(pool.shift());
    }
  });
  // If a team still has no Main but has pinned fillers, promote strongest pinned filler
  TEAM_ORDER.forEach(k => {
    if (!teams[k].mains.length && teams[k].fillers.length){
      teams[k].fillers.sort((a, b) => (b.power - a.power) || (b.mtSort - a.mtSort));
      teams[k].mains.push(teams[k].fillers.shift());
    }
  });

  // 2. Pick lightest remaining players as auto Runners for NORTH, SOUTH, RAID (1 if team >= 4, 2 if team >= 7)
  const runnerNeed = {};
  RUNNER_TEAMS.forEach(k => {
    const want = target[k] >= 7 ? 2 : target[k] >= 4 ? 1 : 0;
    runnerNeed[k] = Math.max(0, want - teams[k].runners.length);
  });
  for (let pass = 0; pass < 2; pass++){
    RUNNER_TEAMS.forEach(k => {
      if (runnerNeed[k] > 0 && pool.length && curSize(k) < target[k]){
        teams[k].runners.push(pool.pop()); // lightest from tail
        runnerNeed[k]--;
      }
    });
  }

  // 3. Distribute remaining auto players as Fillers via snake draft across teams with remaining capacity
  let round = 0;
  while (pool.length){
    const order = round % 2 === 0 ? TEAM_ORDER.slice() : TEAM_ORDER.slice().reverse();
    let placed = false;
    order.forEach(k => {
      if (pool.length && curSize(k) < target[k]){
        teams[k].fillers.push(pool.shift());
        placed = true;
      }
    });
    if (!placed){
      // fallback if rounding left 1 player
      teams.CORE.fillers.push(pool.shift());
    }
    round++;
  }

  // Sort members inside each sub-list by power desc
  const byPow = (a, b) => (b.power - a.power) || (b.mtSort - a.mtSort);
  TEAM_ORDER.forEach(k => {
    teams[k].mains.sort(byPow);
    teams[k].fillers.sort(byPow);
    teams[k].runners.sort(byPow);
    teams[k].all = teams[k].mains.concat(teams[k].fillers, teams[k].runners);
  });

  const benchAll = pinnedSub.concat(rest);
  const subs = benchAll.slice(0, SL_SUBS);
  const reserve = benchAll.slice(SL_SUBS);
  const fighting = TEAM_ORDER.reduce((a, k) => a + teams[k].all.length, 0);

  return { total: yes.length, fighting, teams, subs, reserve, overflow };
}

export function slRoleOf(ev, name){
  const p = slPlan(ev);
  for (let i = 0; i < TEAM_ORDER.length; i++){
    const k = TEAM_ORDER[i], tm = p.teams[k];
    if (tm.mains.some(m => m.name === name)) return { key: k, role: 'Main', mates: tm.all.filter(m => m.name !== name), mateLabel: 'Your team' };
    if (tm.fillers.some(m => m.name === name)) return { key: k, role: 'Filler', mates: tm.mains, mateLabel: 'Team Captains' };
    if (tm.runners.some(m => m.name === name)) return { key: k, role: 'Runner', mates: tm.mains, mateLabel: 'Team Captains' };
  }
  if (p.subs.some(m => m.name === name)) return { key: null, role: 'Substitute' };
  if (p.reserve.some(m => m.name === name)) return { key: null, role: 'Reserve' };
  return null;
}

/* ---------- ARENA SVG MAP ---------- */
function escSvg(t){ return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

export function slMapSvg(ev, plan, teamFilter, phase){
  const spawn = slSpawnOf(ev), dark = isDark();
  const W = SL_MAP_W, H = SL_MAP_H;
  const bg = dark ? '#1B140E' : '#E7D5AE';
  const arenaBg = dark ? '#241B12' : '#F3E5C2';
  const arenaStroke = dark ? '#6E5338' : '#8C6B43';
  const roadCol = dark ? '#4A3928' : '#C9AE7C';
  const ink = dark ? '#F1E4CA' : '#2A1C10';
  const mutedInk = dark ? '#B9A486' : '#5E4A33';

  const corePoly = spawn === 'Red'
    ? '435,280 865,280 865,400 435,400'
    : '135,280 565,280 565,400 135,400';
  const raidPoly = spawn === 'Red'
    ? '135,285 375,285 375,395 135,395'
    : '625,285 865,285 865,395 625,395';
  const northPoly = '170,248 310,92 690,92 830,248 670,206 330,206';
  const southPoly = '170,432 330,474 670,474 830,432 690,588 310,588';

  const zonePolys = { CORE: corePoly, NORTH: northPoly, SOUTH: southPoly, RAID: raidPoly };
  const zoneTagPos = {
    CORE: spawn === 'Red' ? [685, 298] : [315, 298],
    NORTH: [500, 66],
    SOUTH: [500, 622],
    RAID: spawn === 'Red' ? [252, 298] : [748, 298]
  };

  const out = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Swordland Showdown arena map" font-family="Alegreya Sans,system-ui,sans-serif">',
    '<rect width="' + W + '" height="' + H + '" fill="' + bg + '"/>',
    // Diamond-hexagonal arena field
    '<polygon points="60,340 245,62 755,62 940,340 755,618 245,618" fill="' + arenaBg + '" stroke="' + arenaStroke + '" stroke-width="4"/>',
    // Tactical lanes / connections
    '<g stroke="' + roadCol + '" stroke-width="3" stroke-dasharray="7 6" opacity="0.7" fill="none">',
    '<line x1="100" y1="340" x2="900" y2="340"/>',
    '<polyline points="190,340 335,158 500,122 665,158 810,340"/>',
    '<polyline points="190,340 335,522 500,558 665,522 810,340"/>',
    '<line x1="500" y1="122" x2="500" y2="558"/>',
    '<line x1="315" y1="340" x2="335" y2="158"/><line x1="315" y1="340" x2="335" y2="522"/>',
    '<line x1="685" y1="340" x2="665" y2="158"/><line x1="685" y1="340" x2="665" y2="522"/>',
    '</g>'
  ];

  // Colored team zone hulls
  TEAM_ORDER.forEach(k => {
    const t = SL_TEAMS[k];
    const active = teamFilter === 'ALL' || teamFilter === k;
    const fillOp = teamFilter === k ? (dark ? 0.28 : 0.24) : (active ? (dark ? 0.14 : 0.13) : 0.04);
    const strokeOp = teamFilter === k ? 0.95 : (active ? 0.55 : 0.15);
    out.push('<g class="node" data-sl-team="' + k + '"><polygon points="' + zonePolys[k] + '" rx="16" fill="' + t.color + '" fill-opacity="' + fillOp + '" stroke="' + t.color + '" stroke-opacity="' + strokeOp + '" stroke-width="' + (teamFilter === k ? 3.5 : 2) + '" stroke-linejoin="round"/>');
    const tp = zoneTagPos[k];
    const tmCount = plan && plan.teams && plan.teams[k] ? plan.teams[k].all.length : 0;
    const lbl = k + (tmCount ? ' (' + tmCount + ')' : '');
    const lw = lbl.length * 8.5 + 22;
    out.push('<rect x="' + (tp[0] - lw / 2) + '" y="' + (tp[1] - 14) + '" width="' + lw + '" height="24" rx="12" fill="' + t.color + '" opacity="' + (active ? 0.95 : 0.35) + '" stroke="#1A120A" stroke-width="1.5"/>');
    out.push('<text x="' + tp[0] + '" y="' + (tp[1] + 2) + '" text-anchor="middle" font-size="13" font-weight="800" fill="#111">' + escSvg(lbl) + '</text></g>');
  });

  // Blue (left) & Red (right) spawn safe zones
  const spawns = [
    { side: 'Blue', x: 66, y: 340, col: '#1F4E86', ours: spawn === 'Blue' },
    { side: 'Red', x: 934, y: 340, col: '#A3322A', ours: spawn === 'Red' }
  ];
  spawns.forEach(sp => {
    out.push('<g pointer-events="none">');
    out.push('<rect x="' + (sp.x - 48) + '" y="' + (sp.y - 44) + '" width="96" height="88" rx="14" fill="' + sp.col + '" stroke="' + (sp.ours ? '#F2C766' : 'rgba(255,255,255,.4)') + '" stroke-width="' + (sp.ours ? 4 : 2) + '"/>');
    out.push('<text x="' + sp.x + '" y="' + (sp.y - 8) + '" text-anchor="middle" font-family="Alegreya SC,Georgia,serif" font-size="14" font-weight="800" fill="#F6EBD0">' + (sp.ours ? 'OUR' : 'ENEMY') + '</text>');
    out.push('<text x="' + sp.x + '" y="' + (sp.y + 11) + '" text-anchor="middle" font-family="Alegreya SC,Georgia,serif" font-size="14" font-weight="800" fill="#F6EBD0">SPAWN</text>');
    out.push('<text x="' + sp.x + '" y="' + (sp.y + 30) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="#F2E4C2" opacity=".9">' + sp.side + '</text>');
    out.push('</g>');
  });

  // 11 buildings + 4 Undercellars
  SL_NODE_ORDER.forEach(id => {
    const nd = SL_NODES[id];
    const tk = slNodeTeam(id, spawn), tm = SL_TEAMS[tk];
    const teamMatch = teamFilter === 'ALL' || teamFilter === tk;
    const unlocked = nd.phase <= phase;
    const isNewInPhase = nd.phase === phase;
    const selected = state.slSelNode === id;
    const op = !teamMatch ? 0.25 : unlocked ? 1 : 0.42;

    const r = nd.kind === 'shrine' ? 36 : nd.kind === 'sanctum' ? 28 : nd.kind === 'uc' ? 22 : 24;
    const fill = unlocked ? tm.color : (dark ? '#382B1E' : '#CDB58A');
    const stroke = selected ? '#FFFFFF' : (isNewInPhase && teamMatch ? '#F2C766' : '#1A120A');
    const sw = selected ? 4.5 : (isNewInPhase && teamMatch ? 3.2 : 2);

    out.push('<g class="node" data-sl-node="' + id + '" opacity="' + op + '">');
    out.push('<title>' + escSvg(nd.name + ' · ' + tk + (nd.pmA ? ' · +' + nd.pmA + '/min' : '') + (nd.buff ? ' · ' + nd.buff : '')) + '</title>');

    if (isNewInPhase && teamMatch && unlocked){
      out.push('<circle class="pulse" cx="' + nd.x + '" cy="' + nd.y + '" r="' + (r + 9) + '" fill="none" stroke="' + tm.color + '" stroke-width="3"/>');
    }

    if (nd.kind === 'uc'){
      out.push('<circle cx="' + nd.x + '" cy="' + nd.y + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-dasharray="5 3"/>');
    } else if (nd.kind === 'buff'){
      out.push('<polygon points="' + nd.x + ',' + (nd.y - r) + ' ' + (nd.x + r) + ',' + nd.y + ' ' + nd.x + ',' + (nd.y + r) + ' ' + (nd.x - r) + ',' + nd.y + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>');
    } else if (nd.kind === 'shrine'){
      out.push('<polygon points="' + nd.x + ',' + (nd.y - r) + ' ' + (nd.x + r * 0.9) + ',' + (nd.y - r * 0.45) + ' ' + (nd.x + r * 0.9) + ',' + (nd.y + r * 0.45) + ' ' + nd.x + ',' + (nd.y + r) + ' ' + (nd.x - r * 0.9) + ',' + (nd.y + r * 0.45) + ' ' + (nd.x - r * 0.9) + ',' + (nd.y - r * 0.45) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>');
    } else {
      out.push('<circle cx="' + nd.x + '" cy="' + nd.y + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>');
    }

    // Center value inside node
    const innerTxt = !unlocked ? (nd.phase === 2 ? '15m' : '40m')
      : nd.kind === 'uc' ? 'UC'
      : (nd.pmA >= 1000 ? (nd.pmA / 1000).toFixed(1) + 'k' : String(nd.pmA));
    out.push('<text x="' + nd.x + '" y="' + (nd.y + 4.5) + '" text-anchor="middle" font-size="' + (nd.kind === 'shrine' ? 14 : 12) + '" font-weight="800" fill="' + (unlocked ? '#111' : mutedInk) + '">' + innerTxt + '</text>');

    // Label below node
    const labelY = nd.y + r + 15;
    out.push('<text x="' + nd.x + '" y="' + labelY + '" text-anchor="middle" font-size="12.5" font-weight="800" fill="' + ink + '">' + escSvg(nd.short) + '</text>');
    out.push('</g>');
  });

  out.push('</svg>');
  return out.join('');
}

/* ---------- BUILDING INFO CARD ---------- */
function slNodeCard(nodeId, ev, plan){
  const nd = SL_NODES[nodeId]; if (!nd) return null;
  const spawn = slSpawnOf(ev), tk = slNodeTeam(nodeId, spawn), tm = SL_TEAMS[tk];
  const mains = plan.teams[tk] ? plan.teams[tk].mains.map(m => m.name) : [];
  const phTxt = nd.phase === 1 ? 'Phase 1 (00:00)' : nd.phase === 2 ? 'Phase 2 (15:00)' : 'Phase 3 (~40:00–45:00)';
  const ptsTxt = nd.kind === 'uc'
    ? 'Gathering waves: ~20,000–40,000 pts total'
    : 'First Control: ' + nd.fcA.toLocaleString('en') + ' alliance / ' + nd.fcP.toLocaleString('en') + ' personal · Occupation: +' + nd.pmA.toLocaleString('en') + '/min (+' + nd.pmP.toLocaleString('en') + ' personal)';

  return el('div', { cls: 'card', style: 'margin:10px 0 0;background:var(--panel2);border-left:4px solid ' + tm.color }, [
    el('div', { cls: 'who' }, [
      el('b', null, [ el('span', { cls: 'badge', style: 'background:' + tm.color, text: tk }), nd.name ]),
      el('button', { type: 'button', cls: 'link small', text: 'Close', onclick(){ state.slSelNode = null; renderSlPlan(); } })
    ]),
    el('div', { cls: 'small muted', style: 'margin-top:4px', text: phTxt + ' · ' + ptsTxt }),
    nd.buff ? el('div', { cls: 'small', style: 'margin-top:4px;font-weight:700', text: 'Effect: ' + nd.buff }) : null,
    el('div', { cls: 'small', style: 'margin-top:4px', text: 'Team: ' + tm.name + (mains.length ? ' · Captains: ' + mains.join(', ') : ' · No captains assigned yet') })
  ]);
}

/* ---------- TEAM CARDS, ROSTER & CHAT ORDERS ---------- */
function slMemberLine(m, role, ev, adm){
  const cur = slPinOf(m, ev);
  const kvkHint = slKvkHint(m, role);
  const badge = role === 'Main' ? '★ ' : role === 'Runner' ? '🏃 ' : '';
  const right = (adm && cur ? '📌 ' : '') + (role ? role + ' · ' : '') + fmtPow(m.power) + (kvkHint ? ' · ' + kvkHint : '');
  const line = el('div', { cls: 'p' }, [
    el('span', { cls: 'nm', text: badge + m.name }),
    el('span', { cls: 'stat', text: right })
  ]);
  if (adm){
    const sel = el('select', { cls: 'pin', title: 'Pin SL role', 'aria-label': 'Pin SL role for ' + m.name, onchange(){
      const v = this.value, b = this; b.disabled = true;
      run(admin('setGroup', { ev, name: m.name, group: v }).then(() => {}, e => { b.value = cur; b.disabled = false; throw e; }),
        v ? m.name + ' pinned: ' + SL_PIN_LABEL[v] : m.name + ' back to auto');
    }});
    [''].concat(SL_PIN_CODES).forEach(c => {
      const o = el('option', { value: c, text: c ? SL_PIN_LABEL[c] : 'Auto' });
      if (c === cur) o.selected = true;
      sel.appendChild(o);
    });
    line.appendChild(sel);
  }
  return line;
}

function slTeamCard(key, plan, ev, spawn, adm){
  const tm = SL_TEAMS[key], grp = plan.teams[key];
  const bldgs = slTeamNodes(key, spawn).map(id => SL_NODES[id].short).join(', ');
  const c = el('div', { cls: 'card grp', style: '--c:' + tm.color }, [
    el('h3', null, [
      el('span', null, [ el('span', { cls: 'badge', style: 'background:' + tm.color, text: tm.short }), tm.name.split(' · ')[1] ]),
      el('span', { cls: 'muted small', text: grp.all.length + ' · ' + tm.ptsMin.toLocaleString('en') + '/m (' + tm.share + ')' })
    ]),
    el('div', { cls: 'small muted', style: 'margin:-2px 0 6px', text: 'Zones: ' + bldgs + ' — ' + tm.job[spawn] })
  ]);
  if (!grp.all.length) c.appendChild(el('div', { cls: 'empty small', text: 'Nobody yet' }));
  grp.mains.forEach(m => c.appendChild(slMemberLine(m, 'Main', ev, adm)));
  grp.fillers.forEach(m => c.appendChild(slMemberLine(m, 'Filler', ev, adm)));
  grp.runners.forEach(m => c.appendChild(slMemberLine(m, 'Runner', ev, adm)));
  if (!adm) c.appendChild(el('button', { type: 'button', cls: 'link small', text: 'Highlight zone on map', onclick(){ selectSlTeam(key); } }));
  return c;
}

function slSimpleCard(title, ms, note, ev, adm){
  const c = el('div', { cls: 'card grp', style: '--c:var(--line)' }, [
    el('h3', null, [ title, el('span', { cls: 'muted small', text: ms.length + ' players' }) ]),
    el('div', { cls: 'small muted', style: 'margin:-2px 0 6px', text: note })
  ]);
  ms.forEach(m => c.appendChild(slMemberLine(m, '', ev, adm)));
  return c;
}

function slRosterRows(plan, spawn){
  const rows = TEAM_ORDER.map(k => {
    const tm = SL_TEAMS[k], grp = plan.teams[k];
    const bldgs = slTeamNodes(k, spawn).filter(id => SL_NODES[id].kind !== 'uc').map(id => SL_NODES[id].short).join(' · ');
    return {
      key: k,
      where: bldgs,
      players: grp.mains.map(m => ({ name: m.name, pow: fmtPow(m.power), role: 'Main' }))
        .concat(grp.fillers.map(m => ({ name: m.name, pow: fmtPow(m.power), role: 'Filler' })))
        .concat(grp.runners.map(m => ({ name: m.name, pow: fmtPow(m.power), role: 'Runner' })))
    };
  });
  if (plan.subs.length){
    rows.push({
      key: 'SUB', where: 'Fill empty spots',
      players: plan.subs.map(m => ({ name: m.name, pow: fmtPow(m.power), role: 'Sub' }))
    });
  }
  return rows;
}

function slRosterCard(plan, spawn){
  const c = el('div', { cls: 'card' }, [
    el('h2', null, ['Team roster']),
    el('p', { cls: 'muted small', style: 'margin:0 0 8px', text: '★ = Main (garrison/rally captain) · 🏃 = Runner (First Control, Arsenal Supplies & Undercellars)' })
  ]);
  const t = el('div', { cls: 'roster' });
  slRosterRows(plan, spawn).forEach(r => {
    const col = r.key === 'SUB' ? '#8e9ab0' : SL_TEAMS[r.key].color;
    const names = el('div', { cls: 'rn' });
    if (!r.players.length) names.appendChild(el('span', { cls: 'muted', text: '—' }));
    r.players.forEach(m => {
      const pre = m.role === 'Main' ? '★ ' : m.role === 'Runner' ? '🏃 ' : '';
      names.appendChild(el('span', { cls: 'rp' + (m.role === 'Main' ? ' lead' : '') }, [ pre + m.name, el('i', { text: ' ' + m.pow }) ]));
    });
    t.appendChild(el('div', { cls: 'rr', style: '--c:' + col }, [
      el('div', { cls: 'rk' }, [ el('span', { cls: 'badge', style: 'background:' + col, text: r.key }), el('span', { cls: 'small muted', text: r.where }) ]),
      names
    ]));
  });
  c.appendChild(t);
  return c;
}

export function slTeamOrder(ev, key){
  const p = slPlan(ev), spawn = slSpawnOf(ev), tm = SL_TEAMS[key], grp = p.teams[key];
  const bldgs = slTeamNodes(key, spawn).map(id => SL_NODES[id].name).join(', ');
  const lines = [
    '[HAZ] SL ' + tm.name + ' — ' + evLabel(ev) + ' — ' + spawn + ' Spawn',
    'Buildings: ' + bldgs,
    'Captains: ' + (grp.mains.length ? grp.mains.map(m => m.name).join(', ') : '—'),
    'Fillers: ' + (grp.fillers.length ? grp.fillers.map(m => m.name).join(', ') : '—')
  ];
  if (grp.runners.length) lines.push('Runners: ' + grp.runners.map(m => m.name).join(', '));
  [1, 2, 3].forEach(ph => lines.push(SL_PHASE_LABEL[ph] + ' | ' + tm.orders[spawn][ph]));
  return lines.join('\n');
}

export function slFullOrder(ev){
  const p = slPlan(ev), spawn = slSpawnOf(ev);
  const names = a => a.length ? a.map(m => m.name).join(', ') : '—';
  const lines = [
    '[HAZ] SWORDLAND SHOWDOWN — ' + evLabel(ev) + ' (' + spawn + ' Spawn · ' + p.fighting + '/30)',
    '00:00 Phase 1 (2 buildings/team) | 15:00 Swordshrine + Reformation + Mercenary | ~40:00 Undercellars'
  ];
  TEAM_ORDER.forEach(k => {
    const grp = p.teams[k];
    const bldgs = slTeamNodes(k, spawn).map(id => SL_NODES[id].short).join(', ');
    lines.push(k + ' [' + bldgs + ']: ★ ' + names(grp.mains) + ' | Fillers: ' + names(grp.fillers) + (grp.runners.length ? ' | 🏃 ' + names(grp.runners) : ''));
  });
  if (p.subs.length) lines.push('SUB: ' + names(p.subs));
  lines.push('Joiners — Attack: Chenko / Amane / Hilde | Garrison: Howard / Gordon / Saul / Hilde');
  return lines.join('\n');
}

export function slLinksText(ev){
  const p = slPlan(ev), spawn = slSpawnOf(ev);
  const lines = ['[HAZ] ' + evLabel(ev) + ' (' + spawn + ' Spawn) — your Swordland plan (tap your name):'];
  slRosterRows(p, spawn).forEach(r => r.players.forEach(m => lines.push(r.key + ' · ' + m.name + ' — ' + meLink(m.name))));
  return lines.join('\n');
}

function slOrderCard(ev, key, plan, spawn){
  const tm = SL_TEAMS[key], grp = plan.teams[key];
  const bldgs = slTeamNodes(key, spawn).map(id => SL_NODES[id].name).join(', ');
  const box = el('div', { style: 'margin-top:10px' }, [
    el('div', { cls: 'lanehead' }, [
      el('b', null, [ el('span', { cls: 'badge', style: 'background:' + tm.color, text: tm.short }), tm.name.split(' · ')[1] ]),
      el('button', { type: 'button', cls: 'link small', text: 'Copy order', onclick(){ copyText(slTeamOrder(ev, key), key + ' order copied ✓'); } })
    ]),
    el('div', { cls: 'small muted', text: 'Zones: ' + bldgs }),
    el('div', { cls: 'small', style: 'margin-top:6px', text: grp.all.length ? grp.mains.map(m => '★ ' + m.name).concat(grp.fillers.map(m => m.name), grp.runners.map(m => '🏃 ' + m.name)).join(', ') : 'Nobody yet' })
  ]);
  [1, 2, 3].forEach(ph => {
    box.appendChild(el('div', { cls: 'order', style: ph === state.slPhase ? 'outline:1px solid ' + tm.color : null }, [
      el('div', { cls: 'ph', text: SL_PHASE_LABEL[ph] + ' · ' + SL_PHASE_NAME[ph] }),
      el('div', { cls: 'small', text: tm.orders[spawn][ph] })
    ]));
  });
  return box;
}

export function selectSlTeam(k){
  state.slTeam = k; state.slTeamTouched = true; state.slSelNode = null;
  renderSlPlan();
  const mc = $('slMapCard'); if (mc) mc.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- EXPORT SL PNG (Direct Canvas 2D for Discord) ---------- */
export function exportSlPng(ev){
  const p = slPlan(ev), spawn = slSpawnOf(ev);
  const W = 1600, M = 40, F = 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
  const mw = W - 2 * M, mh = Math.round(mw * (SL_MAP_H / SL_MAP_W));
  const rows = slRosterRows(p, spawn);
  const cols = rows.length >= 4 ? 2 : rows.length || 1;
  const cw = (W - 2 * M - (cols - 1) * 20) / cols;
  const cardH = rows.map(r => 60 + Math.max(1, r.players.length) * 30 + 16);
  const rowH = [];
  for (let i = 0; i < rows.length; i += cols) rowH.push(Math.max.apply(null, cardH.slice(i, i + cols)));
  const rosterH = rowH.reduce((a, b) => a + b + 20, 0);
  const H = 130 + mh + 40 + 50 + rosterH + 40 + 150 + 40 + 185 + 54;

  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#120e0a'; c.fillRect(0, 0, W, H);

  // Header
  c.fillStyle = '#f2c766'; c.font = '800 42px ' + F; c.fillText('HAZ · Swordland Showdown', M, 66);
  c.fillStyle = '#e8dcc4'; c.font = '600 23px ' + F;
  c.fillText(evLabel(ev) + '  ·  ' + spawn + ' Spawn (' + (spawn === 'Blue' ? 'Left' : 'Right') + ')  ·  ' + p.fighting + '/30 fighting', M, 106);

  // Arena map container
  const my = 128, sc = mw / SL_MAP_W;
  const P = (x, y) => [M + x * sc, my + y * sc];
  c.save();
  rrect(c, M, my, mw, mh, 18);
  c.fillStyle = '#1e160f'; c.fill();
  c.strokeStyle = '#6e5338'; c.lineWidth = 3; c.stroke();
  c.clip();

  // Diamond-hex arena
  const arenaPts = [[60,340],[245,62],[755,62],[940,340],[755,618],[245,618]];
  c.beginPath();
  arenaPts.forEach((pt, idx) => { const q = P(pt[0], pt[1]); if (idx) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); });
  c.closePath();
  c.fillStyle = '#281e14'; c.fill();
  c.strokeStyle = '#8c6b43'; c.lineWidth = 4; c.stroke();

  // Zone polygons
  const polys = {
    CORE: spawn === 'Red' ? [[435,280],[865,280],[865,400],[435,400]] : [[135,280],[565,280],[565,400],[135,400]],
    RAID: spawn === 'Red' ? [[135,285],[375,285],[375,395],[135,395]] : [[625,285],[865,285],[865,395],[625,395]],
    NORTH: [[170,248],[310,92],[690,92],[830,248],[670,206],[330,206]],
    SOUTH: [[170,432],[330,474],[670,474],[830,432],[690,588],[310,588]]
  };
  TEAM_ORDER.forEach(k => {
    const col = SL_TEAMS[k].color;
    c.beginPath();
    polys[k].forEach((pt, idx) => { const q = P(pt[0], pt[1]); if (idx) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); });
    c.closePath();
    c.fillStyle = col + '33'; c.fill();
    c.strokeStyle = col; c.lineWidth = 3; c.stroke();
  });

  // Spawn boxes
  [{ side: 'Blue', x: 66, col: '#1F4E86', ours: spawn === 'Blue' }, { side: 'Red', x: 934, col: '#A3322A', ours: spawn === 'Red' }].forEach(sp => {
    const q = P(sp.x, 340);
    rrect(c, q[0] - 48 * sc, q[1] - 44 * sc, 96 * sc, 88 * sc, 14 * sc);
    c.fillStyle = sp.col; c.fill();
    c.strokeStyle = sp.ours ? '#f2c766' : 'rgba(255,255,255,.4)'; c.lineWidth = sp.ours ? 5 : 2.5; c.stroke();
    c.fillStyle = '#f6ebd0'; c.textAlign = 'center';
    c.font = '800 20px ' + F; c.fillText(sp.ours ? 'OUR' : 'ENEMY', q[0], q[1] - 10);
    c.fillText('SPAWN', q[0], q[1] + 16);
    c.font = '700 16px ' + F; c.fillText(sp.side, q[0], q[1] + 40);
  });

  // Buildings & UCs
  SL_NODE_ORDER.forEach(id => {
    const nd = SL_NODES[id], tk = slNodeTeam(id, spawn), col = SL_TEAMS[tk].color;
    const q = P(nd.x, nd.y);
    const r = (nd.kind === 'shrine' ? 36 : nd.kind === 'sanctum' ? 28 : nd.kind === 'uc' ? 22 : 24) * sc;
    c.beginPath();
    c.arc(q[0], q[1], r, 0, Math.PI * 2);
    c.fillStyle = col; c.fill();
    c.strokeStyle = '#140e09'; c.lineWidth = 3; c.stroke();
    c.textAlign = 'center';
    c.fillStyle = '#111'; c.font = '800 17px ' + F;
    const val = nd.kind === 'uc' ? 'UC' : (nd.pmA >= 1000 ? (nd.pmA / 1000).toFixed(1) + 'k' : String(nd.pmA));
    c.fillText(val, q[0], q[1] + 6);
    c.fillStyle = '#f6ebd0'; c.font = '800 18px ' + F;
    c.fillText(nd.short, q[0], q[1] + r + 22);
  });
  c.restore();

  // Teams section
  let y = my + mh + 34;
  c.textAlign = 'left';
  c.fillStyle = '#b9a486'; c.font = '500 19px ' + F;
  c.fillText('All 4 teams take 2 buildings at 00:00. Center unlocks at 15:00 (Swordshrine, Reformation, Mercenary). Undercellars ~40:00.', M, y);
  y += 48;
  c.fillStyle = '#f2c766'; c.font = '800 30px ' + F; c.fillText('Teams', M, y);
  c.fillStyle = '#b9a486'; c.font = '500 20px ' + F; c.fillText('★ Captain (Main)   🏃 Runner', M + 115, y);
  y += 20;

  rows.forEach((r, i) => {
    const col = r.key === 'SUB' ? '#8e9ab0' : SL_TEAMS[r.key].color;
    const ci = i % cols, ri = Math.floor(i / cols);
    const x = M + ci * (cw + 20), yy = y + rowH.slice(0, ri).reduce((a, b) => a + b + 20, 0), h = rowH[ri];
    c.fillStyle = '#231a12'; rrect(c, x, yy, cw, h, 14); c.fill();
    c.fillStyle = col; c.fillRect(x, yy + 14, 6, h - 28);
    c.fillStyle = col; rrect(c, x + 20, yy + 16, 86, 30, 15); c.fill();
    c.fillStyle = '#111'; c.font = '800 18px ' + F; c.textAlign = 'center'; c.fillText(r.key, x + 63, yy + 37); c.textAlign = 'left';
    c.fillStyle = '#f1e4ca'; c.font = '700 19px ' + F; c.fillText(r.where, x + 118, yy + 37);
    if (!r.players.length){ c.fillStyle = '#b9a486'; c.font = '500 19px ' + F; c.fillText('—', x + 22, yy + 82); }
    r.players.forEach((m, j) => {
      const ly = yy + 82 + j * 30;
      c.fillStyle = m.role === 'Main' ? '#f2c766' : '#f1e4ca';
      c.font = (m.role === 'Main' ? '800 ' : '500 ') + '20px ' + F;
      let nm = (m.role === 'Main' ? '★ ' : m.role === 'Runner' ? '🏃 ' : '') + m.name;
      while (c.measureText(nm).width > cw - 150 && nm.length > 4) nm = nm.slice(0, -2) + '…';
      c.fillText(nm, x + 22, ly);
      c.fillStyle = '#b9a486'; c.font = '500 17px ' + F; c.textAlign = 'right';
      c.fillText(m.pow, x + cw - 18, ly); c.textAlign = 'left';
    });
  });

  // Timeline
  y += rosterH + 28;
  c.fillStyle = '#f2c766'; c.font = '800 28px ' + F; c.fillText('Timeline', M, y); y += 18;
  const tw = (W - 2 * M - (SL_TIMELINE.length - 1) * 10) / SL_TIMELINE.length;
  SL_TIMELINE.forEach((t, i) => {
    const x = M + i * (tw + 10), hot = /Phase 2|No 12m/.test(t[1]);
    c.fillStyle = hot ? '#3a2c15' : '#231a12'; rrect(c, x, y, tw, 130, 12); c.fill();
    c.fillStyle = '#f2c766'; c.font = '800 21px ' + F; c.fillText(t[0], x + 12, y + 32);
    c.fillStyle = '#f1e4ca'; c.font = '700 18px ' + F; c.fillText(t[1], x + 12, y + 58);
    c.fillStyle = '#c8b698'; c.font = '500 15px ' + F;
    wrapText(c, t[2], x + 12, y + 82, tw - 24, 19);
  });

  // Key rules
  y += 168;
  c.fillStyle = '#f2c766'; c.font = '800 28px ' + F; c.fillText('Key rules & Joiners', M, y); y += 34;
  c.font = '500 20px ' + F; c.fillStyle = '#f1e4ca';
  [
    'Attack joiners (1st slot): Chenko / Amane / Hilde  ·  Garrison joiners: Howard / Gordon / Saul / Hilde.',
    'Before entry: infirmary 100% empty, all marches home, 20% buffs + Counter Recon (400 gems), presets 50/20/30.',
    '12-min trick: Leave Battlefield if hospital is full (12 min free heal) — never use in the last 15–18 min.',
    'Burn enemy garrisoning cities to force teleports; scoop Arsenal Supplies immediately when any building flips.'
  ].forEach(t => { y += wrapText(c, '•  ' + t, M, y, W - 2 * M, 27) + 6; });

  c.fillStyle = '#8b775a'; c.font = '500 17px ' + F;
  c.fillText('nooxic.github.io/Haz/?tab=sl  ·  pick your name to see your team, role & zone', M, H - 20);

  saveCanvasPng(cv, 'HAZ_' + ev.toUpperCase() + '_' + spawn + '.png', 'HAZ Swordland Showdown plan', 'Swordland PNG saved ✓');
}

/* ---------- MAIN SL PLAN VIEW ---------- */
export function renderSlPlan(){
  const lg0 = $('slEvChips'); if (!lg0) return;
  clear(lg0); lg0.className = 'legions';
  const showLoc = hasLocalOffset();
  [['sl14', 'Legion 1, 14:00 UTC', 14], ['sl19', 'Legion 2, 19:00 UTC', 19]].forEach(x => {
    const pp = slPlan(x[0]);
    lg0.appendChild(el('button', { type: 'button', cls: 'legion' + (state.slEv === x[0] ? ' on' : ''), onclick(){
      state.slEv = x[0]; state.slTeam = 'ALL'; state.slTeamTouched = false; state.slSelNode = null;
      renderSlPlan(); hooks.renderSlMe();
    }}, [
      el('b', { text: x[1] }),
      showLoc ? el('small', { text: utcToLocal(x[2]) + ' your time' }) : null,
      el('span', { text: pp.fighting + ' of ' + SL_MAX + ' in the plan' })
    ]));
  });

  const body = $('slPlanBody'); clear(body);
  hooks.writeUrl();

  const ev = state.slEv, p = slPlan(ev), spawn = slSpawnOf(ev);
  const meName = load('haz_find'), myR = meName ? slRoleOf(ev, meName) : null;
  if (state.slTeam === 'ALL' && !state.slTeamTouched && myR && myR.key) state.slTeam = myR.key;

  body.appendChild(el('p', { cls: 'muted small', style: 'margin:2px 2px 6px',
    text: p.total + ' signed up, ' + p.fighting + ' in the plan. ' + spawn + ' Spawn (' + (spawn === 'Blue' ? 'left' : 'right') + '). Teams update automatically around R4/R5 pins.'
  }));

  // Arena map card
  const mc = el('div', { cls: 'card' + (state.slTeam === 'ALL' ? ' overview' : ''), id: 'slMapCard' });
  const phs = el('div', { cls: 'seg', style: 'width:100%' });
  [1, 2, 3].forEach(ph => phs.appendChild(el('button', {
    type: 'button', cls: state.slPhase === ph ? 'on' : null, style: 'flex:1;padding:7px 4px;line-height:1.2',
    onclick(){ state.slPhase = ph; renderSlPlan(); }
  }, [
    el('div', { text: SL_PHASE_NAME[ph] }),
    el('div', { style: 'font-size:11.5px;font-weight:500;opacity:.8', text: SL_PHASE_LABEL[ph] })
  ])));
  mc.appendChild(phs);

  const pills = el('div', { cls: 'chips', style: 'margin-top:8px' });
  SL_TEAM_KEYS.forEach(k => {
    const on = state.slTeam === k, c = k === 'ALL' ? '' : SL_TEAMS[k].color;
    pills.appendChild(el('button', {
      type: 'button', cls: 'chip' + (on ? ' on' : ''),
      style: k === 'ALL' ? null : 'background:' + c + ';color:#111;border:' + (on ? '3px solid var(--text)' : '1.5px solid rgba(0,0,0,.25)') + (on ? '' : ';opacity:.82'),
      text: k === 'ALL' ? 'All teams' : k,
      onclick(){ state.slTeam = k; state.slTeamTouched = true; state.slSelNode = null; renderSlPlan(); }
    }));
  });
  mc.appendChild(pills);

  const mb = el('div', { cls: 'mapbox' });
  mb.innerHTML = slMapSvg(ev, p, state.slTeam, state.slPhase);
  mb.appendChild(el('div', { cls: 'mapinfo', text: state.slSelNode ? 'Showing details for ' + SL_NODES[state.slSelNode].name + ' below.' : 'Tap any building or Undercellar for scores, buff & captain. Tap a team badge to filter.' }));
  mb.addEventListener('click', e => {
    const nd = e.target.closest && e.target.closest('[data-sl-node]');
    if (nd){ state.slSelNode = nd.getAttribute('data-sl-node'); renderSlPlan(); return; }
    const tm = e.target.closest && e.target.closest('[data-sl-team]');
    if (tm){ state.slTeam = tm.getAttribute('data-sl-team'); state.slTeamTouched = true; state.slSelNode = null; renderSlPlan(); }
  });
  if (state.slSelNode){
    const nc = slNodeCard(state.slSelNode, ev, p);
    if (nc) mb.appendChild(nc);
  }
  mc.appendChild(mb);

  if (state.slTeam !== 'ALL') mc.appendChild(slOrderCard(ev, state.slTeam, p, spawn));
  else mc.appendChild(el('p', { cls: 'muted small', style: 'margin:10px 2px 0', text: 'Pick a team above (CORE, NORTH, SOUTH, RAID) to see its phase-by-phase orders.' }));
  body.appendChild(mc);

  // Timeline accordion
  const tld = el('details', { cls: 'card', style: 'padding:10px 14px' }, [ el('summary', { style: 'cursor:pointer;font-weight:800', text: 'Minute by minute' }) ]);
  const tl = el('div', { cls: 'tl', style: 'margin-top:8px' });
  SL_TIMELINE.forEach(t => tl.appendChild(el('div', { cls: /Phase 2|No 12m/.test(t[1]) ? 'hot' : null }, [
    el('span', { cls: 't', text: t[0] }), el('b', { text: t[1] }), el('span', { cls: 'x', text: t[2] })
  ])));
  tld.appendChild(tl);
  body.appendChild(tld);

  body.appendChild(slRosterCard(p, spawn));
  body.appendChild(el('button', { type: 'button', cls: 'btn', text: 'Export plan as PNG', onclick(){ exportSlPng(ev); } }));
  TEAM_ORDER.forEach(k => body.appendChild(slTeamCard(k, p, ev, spawn, false)));
  if (p.subs.length) body.appendChild(slSimpleCard('Substitutes', p.subs, 'Online at the start. Fill any empty spots.', ev, false));
  if (p.reserve.length) body.appendChild(slSimpleCard('Reserve', p.reserve, 'No place this time.', ev, false));
  body.appendChild(el('button', { type: 'button', cls: 'btn', text: 'Copy full order for chat', onclick(){ copyText(slFullOrder(ev), 'Full SL order copied ✓'); } }));
}

/* ---------- PERSONAL CARDS (SL TAB & ORDERS TAB) ---------- */
export function renderSlMe(sealCardFn){
  const box = $('slMe'); if (!box) return; clear(box);
  const me = load('haz_find'), m = me ? byName(me) : null;
  if (!m){ box.appendChild(el('div', { cls: 'note', style: 'margin-bottom:10px' }, ['Tap ', el('b', { text: 'Pick your name' }), ' at the top to see your Swordland team and role.'])); return; }
  const ev = state.slEv, r = slRoleOf(ev, m.name), spawn = slSpawnOf(ev);
  if (!r){
    box.appendChild(el('div', { cls: 'note', style: 'margin-bottom:10px', text: m.s[ev] === 'Yes' ? 'You are signed up. Your team appears when the plan is ready.' : 'You are not in this Swordland legion. Check the other one.' }));
    return;
  }
  if (!r.key){
    box.appendChild(sealCardFn(['SL', r.role === 'Substitute' ? 'SUB' : 'RES'], 'blank', r.role, spawn + ' Spawn', null,
      [ r.role === 'Substitute' ? 'Be online at the start. If a spot is empty you enter.' : 'No place this time. Watch chat in case someone drops out.' ], null));
    return;
  }
  const tm = SL_TEAMS[r.key];
  const bldgs = slTeamNodes(r.key, spawn).map(id => SL_NODES[id].short).join(', ');
  const hint = slKvkHint(m, r.role);
  box.appendChild(sealCardFn(['SL', tm.short], spawn === 'Red' ? 'red' : '', tm.short + ' · ' + r.role, spawn + ' Spawn · ' + bldgs, spawn === 'Red' ? 'red' : 'blue',
    [ tm.job[spawn], hint ? 'Suggested hero/troops: ' + hint + '.' : null ], null));
}

export function slHomeNodes(m, sealCardFn){
  const nodes = [];
  SL_EVENTS.forEach(ev => {
    if (!m.s || m.s[ev.k] !== 'Yes') return;
    const r = slRoleOf(ev.k, m.name), spawn = slSpawnOf(ev.k);
    const leg = (ev.k === 'sl14' ? 'Legion 1 · ' + fmtSlot(14) : 'Legion 2 · ' + fmtSlot(19)) + ' · ' + spawn + ' Spawn';
    const go = () => {
      state.battleMode = 'sl'; state.battleModeTouched = true;
      state.slEv = ev.k;
      hooks.setTab('ta', 'plan');
      if (r && r.key) selectSlTeam(r.key);
    };
    if (!r){
      nodes.push(sealCardFn(['SL', '–'], 'blank', 'Swordland Showdown', leg, 'blue', ['Signed up. Your team appears when the plan is ready.'], 'Open Swordland', go));
      return;
    }
    if (!r.key){
      nodes.push(sealCardFn(['SL', r.role === 'Substitute' ? 'SUB' : 'RES'], 'blank', 'Swordland Showdown', leg + ', ' + r.role, 'blue',
        [ r.role === 'Substitute' ? 'Be online at the start to fill any empty spot.' : 'No place this time.' ], 'Open Swordland', go));
      return;
    }
    const tm = SL_TEAMS[r.key];
    const bldgs = slTeamNodes(r.key, spawn).map(id => SL_NODES[id].short).join(', ');
    const hint = slKvkHint(m, r.role);
    nodes.push(sealCardFn(['SL', tm.short], spawn === 'Red' ? 'red' : '', 'Swordland Showdown', leg + ' · ' + tm.short + ' ' + r.role,
      spawn === 'Red' ? 'red' : 'blue',
      [ 'Zones: ' + bldgs + '. ' + firstSentence(tm.job[spawn]), hint ? 'Best joiner/troops: ' + hint + '.' : null ],
      'Open my zone', go));
  });
  return nodes;
}

/* ---------- PREP SUBTAB ---------- */
export function renderSlPrep(){
  const box = $('slChecklist'); if (!box) return;
  clear(box);
  let st = {};
  try { st = JSON.parse(load('haz_sl_prep') || '{}'); } catch(e){}
  SL_PREP.forEach((t, i) => {
    box.appendChild(el('button', {
      type: 'button', role: 'checkbox', 'aria-checked': st[i] ? 'true' : 'false',
      cls: 'prep-ck' + (st[i] ? ' on' : ''),
      onclick(){ st[i] = !st[i]; store('haz_sl_prep', JSON.stringify(st)); renderSlPrep(); }
    }, [
      el('span', { cls: 'box', 'aria-hidden': 'true', text: st[i] ? '✓' : '' }),
      el('span', { cls: 'txt small', text: t })
    ]));
  });
}

/* ---------- R4/R5 ADMIN FOR SL ---------- */
export function slChecks(ev, p){
  const out = [];
  if (!p.total){ out.push(['warn', 'Nobody selected yet.']); return out; }
  if (p.fighting < SL_MIN) out.push(['bad', 'Only ' + p.fighting + ' selected — minimum ' + SL_MIN + ' players needed to register a legion.']);
  else if (p.fighting < SL_MAX) out.push(['warn', p.fighting + ' of ' + SL_MAX + ' fighting places filled.']);

  const noMain = TEAM_ORDER.filter(k => !p.teams[k].mains.length);
  if (noMain.length) out.push(['bad', 'No Captain (Main) in: ' + noMain.join(', ') + '.']);
  const noRun = RUNNER_TEAMS.filter(k => p.teams[k].all.length >= 4 && !p.teams[k].runners.length);
  if (noRun.length) out.push(['warn', 'No Runner assigned in: ' + noRun.join(', ') + '.']);

  if (p.overflow && p.overflow.length) out.push(['bad', 'Too many pinned players for ' + SL_MAX + ' places: ' + p.overflow.map(m => m.name).join(', ') + ' moved to substitutes.']);
  if (p.reserve.length) out.push(['warn', p.reserve.length + ' selected beyond ' + SL_MAX + ' + ' + SL_SUBS + ' substitutes: ' + p.reserve.map(m => m.name).slice(0, 6).join(', ') + (p.reserve.length > 6 ? '…' : '')]);

  const allFight = TEAM_ORDER.reduce((a, k) => a.concat(p.teams[k].all), []);
  const pool = allFight.concat(p.subs).slice().sort((a, b) => b.power - a.power);
  const top = pool.slice(0, 20);
  const sum = top.reduce((a, m) => a + (m.power || 0), 0);
  const subsTop = top.filter(m => p.subs.indexOf(m) >= 0).map(m => m.name);
  out.push(['warn', 'Matchmaking guide: top-20 power ≈ ' + fmtPow(sum) + (subsTop.length ? ' · ' + subsTop.length + ' of them are substitutes (' + subsTop.join(', ') + '). Keep only confirmed players in SUB.' : ' · no substitutes in top 20.') + ' (Roster Power estimate — used as a guide only.)']);

  if (!out.some(x => x[0] === 'bad')) out.unshift(['ok', 'Swordland plan looks ready.']);
  return out;
}

export function renderSlAdmin(){
  const box = $('slAdmin'); if (!box) return;
  clear(box);
  if (state.admPass === null) return;

  const ev = state.admSlEv || 'sl14';
  const p14 = slPlan('sl14'), p19 = slPlan('sl19');
  const chips = el('div', { cls: 'chips' });
  SL_EVENTS.forEach(e => {
    const pp = e.k === 'sl14' ? p14 : p19;
    chips.appendChild(el('button', { type: 'button', cls: 'chip' + (ev === e.k ? ' on' : ''), onclick(){ state.admSlEv = e.k; renderSlAdmin(); } }, [
      e.short, el('span', { cls: 'n', text: pp.fighting + '/' + SL_MAX })
    ]));
  });
  box.appendChild(chips);

  // Spawn selector (Blue left / Red right)
  const spawn = slSpawnOf(ev);
  const spSeg = el('div', { cls: 'seg' });
  [['Blue', 'Blue (Left)', 'c19'], ['Red', 'Red (Right)', 'c14']].forEach(s => {
    spSeg.appendChild(el('button', {
      type: 'button', cls: (s[0] === spawn ? 'on ' : '') + s[2], text: s[1],
      onclick(){ run(admin('setSpawn', { ev, spawn: s[0] }), s[0] + ' spawn saved ✓'); }
    }));
  });
  box.appendChild(el('div', { cls: 'card' }, [
    el('div', { cls: 'row', style: 'padding:0;border:0' }, [
      el('div', null, [ el('div', { cls: 'lbl', text: 'Our start spawn' }), el('div', { cls: 'small muted', text: 'Mirrors CORE and RAID buildings automatically.' }) ]),
      spSeg
    ])
  ]));

  // Who plays SL collapsible list
  const p = slPlan(ev);
  const whoBox = el('details', { cls: 'card', open: !!state.admSlWhoOpen });
  whoBox.addEventListener('toggle', () => { state.admSlWhoOpen = whoBox.open; });
  whoBox.appendChild(el('summary', { style: 'cursor:pointer;font-weight:700', text: 'Who plays ' + SL_EVENTS.filter(x => x.k === ev)[0].short + ' — ' + p.total + ' selected' }));
  whoBox.appendChild(el('p', { cls: 'muted small', style: 'margin:8px 0', text: 'Tap a player to add or remove them. Sorted by Power.' }));
  const qInp = el('input', { type: 'search', 'aria-label': 'Filter SL players by name', placeholder: 'Filter by name…', autocomplete: 'off', value: state.admSlWhoQ || '' });
  const fb = el('div', { style: 'margin:8px 0' });
  const list = el('div', { cls: 'list', style: 'max-height:420px' });

  const drawWho = () => {
    clear(fb); clear(list);
    const wf = state.admSlWhoFilter || 'all';
    const nSel = state.members.filter(m => m.s[ev] === 'Yes').length;
    fb.appendChild(seg([
      { v: 'all', t: 'All (' + state.members.length + ')', c: '' },
      { v: 'sel', t: 'Selected (' + nSel + ')', c: 'yes' },
      { v: 'bench', t: 'Bench (' + (state.members.length - nSel) + ')', c: 'mid' }
    ], wf, v => { state.admSlWhoFilter = v || 'all'; drawWho(); }));
    const q = norm(state.admSlWhoQ || '').trim();
    state.members.slice().sort((a, b) => (b.power - a.power) || (b.mtSort - a.mtSort))
      .filter(m => !q || norm(m.name).indexOf(q) >= 0)
      .filter(m => wf === 'all' || (wf === 'sel') === (m.s[ev] === 'Yes'))
      .forEach(m => {
        const yes = m.s[ev] === 'Yes';
        list.appendChild(el('button', { type: 'button', cls: 'pick' + (yes ? ' sel' : ''), onclick(){
          const old = m.s[ev], val = yes ? '' : 'Yes', patch = {}; patch[ev] = val;
          m.s[ev] = val; if (!val) m.g[ev] = '';
          hooks.renderAll();
          admin('setSignup', { name: m.name, s: patch }).catch(e => { m.s[ev] = old; hooks.renderAll(); toast(e.message, true); });
        }}, [
          el('span', { cls: 'nm' }, [ el('span', { style: 'display:inline-block;width:22px;color:' + (yes ? 'var(--gold)' : 'var(--muted)'), text: yes ? '✓' : '○' }), m.name ]),
          el('span', { cls: 'tag', text: m.rank + ' · ' + fmtPow(m.power) })
        ]));
      });
  };
  qInp.addEventListener('input', () => { state.admSlWhoQ = qInp.value; drawWho(); });
  whoBox.appendChild(qInp); whoBox.appendChild(fb); whoBox.appendChild(list);
  drawWho();
  box.appendChild(whoBox);

  // Plan check card
  const chkCard = el('div', { cls: 'card' }, [ el('h2', null, ['Plan check']) ]);
  slChecks(ev, p).forEach(x => chkCard.appendChild(el('div', { cls: 'ck ' + x[0], text: (x[0] === 'ok' ? '✓ ' : x[0] === 'bad' ? '✗ ' : '• ') + x[1] })));
  box.appendChild(chkCard);

  box.appendChild(el('div', { cls: 'note', text: 'Pin any player to a team/role (📌): CORE/NORTH/SOUTH/RAID Main or Filler, Runner, or Substitute. "Auto" places everyone else by Power around the pins.' }));
  box.appendChild(el('div', { cls: 'btns' }, [
    el('button', { type: 'button', cls: 'btn ghost', text: 'Copy personal links (Discord)', onclick(){ copyText(slLinksText(ev), 'SL links copied ✓'); } }),
    el('button', { type: 'button', cls: 'btn ghost', text: 'Export SL plan (PNG)', onclick(){ exportSlPng(ev); } })
  ]));

  TEAM_ORDER.forEach(k => box.appendChild(slTeamCard(k, p, ev, spawn, true)));
  if (p.subs.length) box.appendChild(slSimpleCard('Substitutes', p.subs, 'Fill empty spots at start. Keep only confirmed players here.', ev, true));
  if (p.reserve.length) box.appendChild(slSimpleCard('Reserve', p.reserve, 'No place this time.', ev, true));
}

export function initSlEvents(){
  if ($('slCkReset')) $('slCkReset').addEventListener('click', () => { store('haz_sl_prep', null); renderSlPrep(); });
}
