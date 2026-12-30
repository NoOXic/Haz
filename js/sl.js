import {
  SL_EVENTS, SL_MAX, SL_MIN, SL_SUBS, SL_PIN_CODES, SL_PIN_LABEL,
  SL_TEAM_KEYS, SL_PHASE_LABEL, SL_PHASE_NAME, SL_MAP_IMG, SL_MAP_W, SL_MAP_H,
  SL_NODES, SL_NODE_ORDER, SL_SPAWN_POS, SL_ZONE_PATHS, SL_ZONE_TAG_POS, SL_RV_BLDGS,
  SL_TEAMS, SL_TIMELINE, SL_PREP
} from './sl-data.js';
import {
  state, hooks, $, el, clear, isEditing, fmtPow, norm, firstSentence,
  load, store, toast, copyText, seg, meLink, slSpawnOf, evLabel,
  rrect, wrapText, saveCanvasPng, isDark, hasLocalOffset, utcToLocal, fmtSlot,
  attBadge, attSortScore
} from './state.js';
import { mtTxt, byName, admin, flushAdmin, run, postDiscord } from './api.js';
import { kvkStats } from './kvk.js';
import { battleScores, byScore, noTroopsText } from './score.js';
import { pasteListBox } from './paste.js';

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
  const scores = battleScores('sl'), strongest = byScore(scores);
  const yes = state.members.filter(m => m.s && m.s[ev] === 'Yes').sort(strongest);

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
      teams[k].fillers.sort(strongest);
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

  // Sort members inside each sub-list, strongest first
  TEAM_ORDER.forEach(k => {
    teams[k].mains.sort(strongest);
    teams[k].fillers.sort(strongest);
    teams[k].runners.sort(strongest);
    teams[k].all = teams[k].mains.concat(teams[k].fillers, teams[k].runners);
  });

  const benchAll = pinnedSub.concat(rest);
  const subs = benchAll.slice(0, SL_SUBS);
  const reserve = benchAll.slice(SL_SUBS);
  const fighting = TEAM_ORDER.reduce((a, k) => a + teams[k].all.length, 0);

  return { total: yes.length, fighting, teams, subs, reserve, overflow, scores };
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

function slNodeXY(id){
  if (id === 'SPAWN_B') return [SL_SPAWN_POS.Blue.x, SL_SPAWN_POS.Blue.y];
  if (id === 'SPAWN_R') return [SL_SPAWN_POS.Red.x, SL_SPAWN_POS.Red.y];
  const nd = SL_NODES[id];
  return nd ? [nd.x, nd.y] : [SL_MAP_W / 2, SL_MAP_H / 2];
}

export function slRouteText(teamKey, phase, spawn){
  const tm = SL_TEAMS[teamKey];
  if (!tm || !tm.routes) return '';
  const side = spawn === 'Red' ? 'Red' : 'Blue';
  const ids = (tm.routes[side] && tm.routes[side][phase]) || [];
  return ids.map(id => {
    if (id === 'SPAWN_B' || id === 'SPAWN_R') return side + ' Spawn';
    return SL_NODES[id] ? SL_NODES[id].short : id;
  }).join(' → ');
}

function fitSlBox(ids, pad, minW){
  const xs = ids.map(id => slNodeXY(id)[0]);
  const ys = ids.map(id => slNodeXY(id)[1]);
  const x0 = Math.min.apply(null, xs) - pad;
  const x1 = Math.max.apply(null, xs) + pad;
  const y0 = Math.min.apply(null, ys) - pad - 24;
  const y1 = Math.max.apply(null, ys) + pad + 18;
  let w = Math.max(x1 - x0, minW);
  let h = Math.max(y1 - y0, w * 0.62);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (w / h < 1.2) w = h * 1.2;
  w = Math.min(w, SL_MAP_W);
  h = Math.min(h, SL_MAP_H);
  return [
    Math.max(0, Math.min(SL_MAP_W - w, cx - w / 2)),
    Math.max(0, Math.min(SL_MAP_H - h, cy - h / 2)),
    w, h
  ];
}

function slTeamZoneKey(teamKey, side){
  if (teamKey === 'NORTH' || teamKey === 'SOUTH') return teamKey;
  if (teamKey === 'CORE') return side === 'Red' ? 'EAST' : 'WEST';
  return side === 'Red' ? 'WEST' : 'EAST';
}

export function slMapSvg(ev, plan, teamFilter, phase){
  const spawn = slSpawnOf(ev);
  const side = spawn === 'Red' ? 'Red' : 'Blue';
  const overview = teamFilter === 'ALL';
  const W = SL_MAP_W, H = SL_MAP_H;

  let box = [0, 0, W, H];
  if (!overview && !state.slWhole && SL_TEAMS[teamFilter]){
    const tm = SL_TEAMS[teamFilter];
    const rIds = (tm.routes && tm.routes[side] && tm.routes[side][phase]) || [];
    const zIds = slTeamNodes(teamFilter, side);
    const fitIds = zIds.concat(rIds);
    if (fitIds.length) box = fitSlBox(fitIds, 130, 640);
  }
  const k = Math.max(0.62, box[2] / W);

  const out = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + box.map(Math.round).join(' ') + '" role="img" aria-label="Swordland Showdown arena map" font-family="Alegreya Sans,system-ui,sans-serif">',
    '<image href="' + SL_MAP_IMG + '" x="0" y="0" width="' + W + '" height="' + H + '" preserveAspectRatio="none"/>',
    '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#0e0a06" opacity="' + (overview ? '.14' : '.26') + '"/>'
  ];

  // Smooth organic colored zone outlines (matching the real Kingshot 4-zone layout)
  TEAM_ORDER.forEach(tk => {
    const t = SL_TEAMS[tk];
    const zk = slTeamZoneKey(tk, side);
    const d = SL_ZONE_PATHS[zk];
    const active = overview || teamFilter === tk;
    const fillOp = teamFilter === tk ? 0.19 : (active ? 0.15 : 0.03);
    const strokeOp = teamFilter === tk ? 0.96 : (active ? 0.88 : 0.22);
    const sw = (teamFilter === tk ? 6.5 : (active ? 5.5 : 2.5)) * k;
    out.push('<g class="node" data-sl-team="' + tk + '">');
    out.push('<path d="' + d + '" fill="' + t.color + '" fill-opacity="' + fillOp + '" stroke="' + t.color + '" stroke-opacity="' + strokeOp + '" stroke-width="' + sw.toFixed(1) + '" stroke-linejoin="round"/>');
    out.push('</g>');
  });

  // Highlight Swordshrine ring for CORE in Phase 2 & 3
  if ((overview || teamFilter === 'CORE') && phase >= 2){
    const sh = SL_NODES.SHRINE;
    out.push('<circle cx="' + sh.x + '" cy="' + sh.y + '" r="' + (sh.r + 8) + '" fill="none" stroke="' + SL_TEAMS.CORE.color + '" stroke-width="' + (4.5 * k).toFixed(1) + '" stroke-dasharray="' + (12 * k).toFixed(1) + ' ' + (8 * k).toFixed(1) + '" opacity="' + (overview ? '.72' : '.92') + '" pointer-events="none"/>');
  }

  // Animated phase routes in single-team mode (keeps All teams overview crisp and uncluttered)
  const routeKeys = !overview && SL_TEAMS[teamFilter] ? [teamFilter] : [];
  routeKeys.forEach(tk => {
    const t = SL_TEAMS[tk];
    const ids = (t.routes && t.routes[side] && t.routes[side][phase]) || [];
    if (ids.length < 2) return;
    const pts = ids.map(id => { const p = slNodeXY(id); return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    const sw = 10 * k;
    out.push('<g class="node" data-sl-team="' + tk + '">');
    out.push('<polyline class="route" points="' + pts + '" stroke="#0c0805" stroke-opacity=".82" stroke-width="' + (sw + 6 * k).toFixed(1) + '"/>');
    out.push('<polyline class="route anim" points="' + pts + '" stroke="' + t.color + '" stroke-width="' + sw.toFixed(1) + '"/>');
    out.push('<polyline class="route" points="' + pts + '" stroke="transparent" stroke-width="28"/>');
    for (let j = 1; j < ids.length; j++){
      const a = slNodeXY(ids[j - 1]), b = slNodeXY(ids[j]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
      const s = 12 * k;
      out.push('<path d="M' + (-s).toFixed(1) + ' ' + (-s * 0.85).toFixed(1) + 'L' + s.toFixed(1) + ' 0L' + (-s).toFixed(1) + ' ' + (s * 0.85).toFixed(1) + 'z" transform="translate(' + mx.toFixed(1) + ' ' + my.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')" fill="' + t.color + '" stroke="#0c0805" stroke-width="' + (2.5 * k).toFixed(1) + '"/>');
    }
    const s0 = slNodeXY(ids[0]);
    out.push('<circle cx="' + s0[0] + '" cy="' + s0[1] + '" r="' + (11 * k).toFixed(1) + '" fill="' + t.color + '" stroke="#0c0805" stroke-width="' + (3.2 * k).toFixed(1) + '"/>');
    out.push('</g>');
  });

  // Clean OUR SPAWN / ENEMY SPAWN pills right under the real glowing diamonds
  [
    { side: 'Blue', pos: SL_SPAWN_POS.Blue, ours: side === 'Blue', border: '#4BA8FF' },
    { side: 'Red',  pos: SL_SPAWN_POS.Red,  ours: side === 'Red',  border: '#F05A4F' }
  ].forEach(sp => {
    const lab = sp.ours ? 'OUR SPAWN' : 'ENEMY SPAWN';
    const pw = (sp.ours ? 118 : 132) * k, ph = 28 * k;
    const px = Math.max(8, Math.min(W - pw - 8, sp.pos.x - pw / 2));
    const py = sp.pos.y + 46;
    out.push('<g pointer-events="none">');
    out.push('<rect x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" width="' + pw.toFixed(1) + '" height="' + ph.toFixed(1) + '" rx="' + (ph / 2).toFixed(1) + '" fill="#100b07" fill-opacity=".88" stroke="' + (sp.ours ? '#F2C766' : sp.border) + '" stroke-width="' + ((sp.ours ? 2.6 : 1.6) * k).toFixed(1) + '"/>');
    out.push('<text x="' + (px + pw / 2).toFixed(1) + '" y="' + (py + ph * 0.68).toFixed(1) + '" text-anchor="middle" font-size="' + (14.5 * k).toFixed(1) + '" font-weight="800" fill="' + (sp.ours ? '#F3CF86' : '#E8D9BE') + '">' + lab + '</text>');
    out.push('</g>');
  });

  // Team zone pills placed in open desert space (clickable to filter)
  TEAM_ORDER.forEach(tk => {
    const t = SL_TEAMS[tk];
    const zk = slTeamZoneKey(tk, side);
    const tp = SL_ZONE_TAG_POS[zk];
    const active = overview || teamFilter === tk;
    const tmGrp = plan && plan.teams && plan.teams[tk];
    const tmCount = tmGrp ? tmGrp.all.length : 0;
    const lbl = tk + (tmCount ? ' (' + tmCount + ')' : '');
    const lw = (lbl.length * 9.5 + 26) * k;
    const lh = 30 * k;
    out.push('<g class="node" data-sl-team="' + tk + '" opacity="' + (active ? '1' : '.38') + '">');
    out.push('<rect x="' + (tp[0] - lw / 2).toFixed(1) + '" y="' + (tp[1] - lh / 2).toFixed(1) + '" width="' + lw.toFixed(1) + '" height="' + lh.toFixed(1) + '" rx="' + (lh / 2).toFixed(1) + '" fill="' + t.color + '" stroke="#100b07" stroke-width="' + (2.4 * k).toFixed(1) + '"/>');
    out.push('<text x="' + tp[0] + '" y="' + (tp[1] + lh * 0.22).toFixed(1) + '" text-anchor="middle" font-size="' + (15.5 * k).toFixed(1) + '" font-weight="800" fill="#111">' + escSvg(lbl) + '</text>');
    out.push('</g>');
  });

  // Interactive building overlays & transparent hitboxes directly over the 3D art
  const activeTargetId = !overview && SL_TEAMS[teamFilter] && SL_TEAMS[teamFilter].target
    ? SL_TEAMS[teamFilter].target[side][phase] : null;

  SL_NODE_ORDER.forEach(id => {
    const nd = SL_NODES[id];
    const tk = slNodeTeam(id, side), tm = SL_TEAMS[tk];
    const teamMatch = overview || teamFilter === tk;
    const unlocked = nd.phase <= phase;
    const isNewInPhase = nd.phase === phase;
    const isTarget = activeTargetId === id;
    const selected = state.slSelNode === id;
    const r = nd.r || 46;

    // Pulsing ring around priority target or newly unlocked building in active phase
    if ((isTarget || (isNewInPhase && teamMatch && !overview)) && unlocked){
      out.push('<circle class="pulse" cx="' + nd.x + '" cy="' + nd.y + '" r="' + (r + 8) + '" fill="none" stroke="' + (isTarget ? SL_TEAMS[teamFilter].color : tm.color) + '" stroke-width="' + ((isTarget ? 6.5 : 4) * k).toFixed(1) + '" pointer-events="none"/>');
    } else if (isNewInPhase && overview && phase > 1){
      out.push('<circle class="pulse" cx="' + nd.x + '" cy="' + nd.y + '" r="' + (r + 5) + '" fill="none" stroke="' + tm.color + '" stroke-width="' + (4 * k).toFixed(1) + '" opacity=".85" pointer-events="none"/>');
    }

    // Small lock timer pill for buildings not yet open in this phase
    if (!unlocked){
      const ltxt = nd.phase === 2 ? '15:00' : '40:00';
      const lw = 52 * k, lh = 22 * k;
      const ly = nd.y - r * 0.52 - lh / 2;
      out.push('<g pointer-events="none" opacity="' + (teamMatch ? '.92' : '.5') + '">');
      out.push('<rect x="' + (nd.x - lw / 2).toFixed(1) + '" y="' + ly.toFixed(1) + '" width="' + lw.toFixed(1) + '" height="' + lh.toFixed(1) + '" rx="' + (lh / 2).toFixed(1) + '" fill="#100b07" fill-opacity=".86" stroke="#c9ae7c" stroke-width="' + (1.4 * k).toFixed(1) + '"/>');
      out.push('<text x="' + nd.x + '" y="' + (ly + lh * 0.7).toFixed(1) + '" text-anchor="middle" font-size="' + (12 * k).toFixed(1) + '" font-weight="800" fill="#F2E4C2">' + ltxt + '</text>');
      out.push('</g>');
    }

    // Selected building highlight ring
    if (selected){
      out.push('<circle cx="' + nd.x + '" cy="' + nd.y + '" r="' + (r + 4) + '" fill="none" stroke="#FFFFFF" stroke-width="' + (5 * k).toFixed(1) + '" pointer-events="none"/>');
    }

    // Large transparent clickable hitbox over the real 3D building
    out.push('<circle class="node" data-sl-node="' + id + '" cx="' + nd.x + '" cy="' + nd.y + '" r="' + (r + 6) + '" fill="transparent"><title>' +
      escSvg(nd.name + ' · ' + tk + (nd.pmA ? ' · +' + nd.pmA + '/min' : '') + (nd.buff ? ' · ' + nd.buff : '')) + '</title></circle>');
  });

  // TARGET pill badge above priority building in single-team view
  if (activeTargetId && SL_NODES[activeTargetId]){
    const nd = SL_NODES[activeTargetId];
    const tm = SL_TEAMS[teamFilter];
    const r = nd.r || 46;
    const lab = 'TARGET ' + nd.short.toUpperCase();
    const tw = (lab.length * 8.4 + 26) * k;
    const th = 28 * k;
    const topY = nd.y - r - 14 * k - th;
    const pillY = topY < box[1] + 44 * k ? (nd.y + r + 16 * k) : topY;
    const pillX = Math.max(box[0] + 10 * k, Math.min(box[0] + box[2] - tw - 10 * k, nd.x - tw / 2));
    out.push('<g pointer-events="none">');
    out.push('<rect x="' + pillX.toFixed(1) + '" y="' + pillY.toFixed(1) + '" width="' + tw.toFixed(1) + '" height="' + th.toFixed(1) + '" rx="' + (th / 2).toFixed(1) + '" fill="' + tm.color + '" stroke="#100b07" stroke-width="' + (2.5 * k).toFixed(1) + '"/>');
    out.push('<text x="' + (pillX + tw / 2).toFixed(1) + '" y="' + (pillY + th * 0.69).toFixed(1) + '" text-anchor="middle" font-size="' + (14 * k).toFixed(1) + '" font-weight="800" fill="#111">' + escSvg(lab) + '</text>');
    out.push('</g>');
  }

  // Zero-overlap Captains HUD pill pinned cleanly to top-left of current viewport
  if (!overview && SL_TEAMS[teamFilter]){
    const tmGrp = plan && plan.teams && plan.teams[teamFilter];
    if (tmGrp && tmGrp.mains && tmGrp.mains.length){
      const t = SL_TEAMS[teamFilter];
      const raw = '★ ' + tmGrp.mains.map(m => m.name).join(' · ');
      const capTxt = raw.length > 44 ? raw.slice(0, 42) + '…' : raw;
      const cw = Math.min(box[2] - 28 * k, (capTxt.length * 8.2 + 28) * k);
      const ch = 28 * k;
      const cx = box[0] + 14 * k;
      const cy = box[1] + 14 * k;
      out.push('<g pointer-events="none">');
      out.push('<rect x="' + cx.toFixed(1) + '" y="' + cy.toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + ch.toFixed(1) + '" rx="' + (ch / 2).toFixed(1) + '" fill="#100b07" fill-opacity=".88" stroke="' + t.color + '" stroke-width="' + (2 * k).toFixed(1) + '"/>');
      out.push('<text x="' + (cx + 14 * k).toFixed(1) + '" y="' + (cy + ch * 0.69).toFixed(1) + '" font-size="' + (13.5 * k).toFixed(1) + '" font-weight="700" fill="#F2E4C2">' + escSvg(capTxt) + '</text>');
      out.push('</g>');
    }
  }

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
  const mt = mtTxt(m);
  const badge = role === 'Main' ? '★ ' : role === 'Runner' ? '🏃 ' : '';
  const right = (adm && cur ? '📌 ' : '') + (role ? role + ' · ' : '') + fmtPow(m.power) + (mt !== '–' ? ' · MT ' + mt : '') + (kvkHint ? ' · ' + kvkHint : '');
  const line = el('div', { cls: 'p sl-p' }, [
    el('div', { cls: 'sl-m' }, [
      el('span', { cls: 'nm', text: badge + m.name }),
      el('span', { cls: 'stat', text: right })
    ])
  ]);
  if (adm){
    const sel = el('select', { cls: 'pin', title: 'Pin SL role', 'aria-label': 'Pin SL role for ' + m.name, onchange(){
      const v = this.value, b = this; b.blur(); b.disabled = true;
      run(admin('setGroup', { ev, name: m.name, group: v }).then(() => { b.disabled = false; renderSlAdmin(true); }, e => { b.value = cur; b.disabled = false; throw e; }),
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
    const rt = slRouteText(key, ph, spawn);
    box.appendChild(el('div', { cls: 'order', style: ph === state.slPhase ? 'outline:1px solid ' + tm.color : null }, [
      el('div', { cls: 'ph', text: SL_PHASE_LABEL[ph] + ' · ' + SL_PHASE_NAME[ph] }),
      rt ? el('div', { cls: 'rt', text: rt }) : null,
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

/* ---------- EXPORT SL PNG (Real sl-map.webp + Canvas 2D for Discord) ---------- */
export function exportSlPng(ev, onReady){
  const p = slPlan(ev), spawn = slSpawnOf(ev), side = spawn === 'Red' ? 'Red' : 'Blue';
  if (!onReady) toast('Making Swordland PNG…');
  const drawPng = img => {
    const W = 1600, M = 40, F = 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
    const mw = W - 2 * M, mh = Math.round(mw * (SL_MAP_H / SL_MAP_W));
    const rows = slRosterRows(p, side);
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
    c.fillText(evLabel(ev) + '  ·  ' + side + ' Spawn (' + (side === 'Blue' ? 'Left' : 'Right') + ')  ·  ' + p.fighting + '/30 fighting', M, 106);

    // Real battlefield map container
    const my = 128, sc = mw / SL_MAP_W;
    c.save();
    rrect(c, M, my, mw, mh, 18);
    c.fillStyle = '#1e160f'; c.fill();
    c.clip();
    if (img) c.drawImage(img, M, my, mw, mh);
    c.fillStyle = 'rgba(14,10,6,.16)'; c.fillRect(M, my, mw, mh);

    // Smooth organic team zones & tags scaled directly over sl-map.webp
    c.save();
    c.translate(M, my);
    c.scale(sc, sc);
    TEAM_ORDER.forEach(tk => {
      const t = SL_TEAMS[tk], zk = slTeamZoneKey(tk, side);
      if (typeof Path2D === 'function' && SL_ZONE_PATHS[zk]){
        const path = new Path2D(SL_ZONE_PATHS[zk]);
        c.fillStyle = t.color + '29'; c.fill(path);
        c.strokeStyle = t.color; c.lineWidth = 5.5; c.lineJoin = 'round'; c.stroke(path);
      }
      const tp = SL_ZONE_TAG_POS[zk], cnt = p.teams[tk] ? p.teams[tk].all.length : 0;
      const lbl = tk + (cnt ? ' (' + cnt + ')' : '');
      const lw = lbl.length * 10 + 28, lh = 34;
      rrect(c, tp[0] - lw / 2, tp[1] - lh / 2, lw, lh, lh / 2);
      c.fillStyle = t.color; c.fill();
      c.strokeStyle = '#100b07'; c.lineWidth = 2.5; c.stroke();
      c.fillStyle = '#111'; c.font = '800 17px ' + F; c.textAlign = 'center';
      c.fillText(lbl, tp[0], tp[1] + 6);
    });
    // Spawn pills
    [
      { pos: SL_SPAWN_POS.Blue, ours: side === 'Blue', border: '#4BA8FF' },
      { pos: SL_SPAWN_POS.Red,  ours: side === 'Red',  border: '#F05A4F' }
    ].forEach(sp => {
      const lab = sp.ours ? 'OUR SPAWN' : 'ENEMY SPAWN';
      const pw = sp.ours ? 124 : 140, ph = 30;
      const px = Math.max(8, Math.min(SL_MAP_W - pw - 8, sp.pos.x - pw / 2));
      const py = sp.pos.y + 46;
      rrect(c, px, py, pw, ph, ph / 2);
      c.fillStyle = 'rgba(16,11,7,.88)'; c.fill();
      c.strokeStyle = sp.ours ? '#f2c766' : sp.border; c.lineWidth = sp.ours ? 3 : 2; c.stroke();
      c.fillStyle = sp.ours ? '#f3cf86' : '#e8d9be'; c.font = '800 15px ' + F; c.textAlign = 'center';
      c.fillText(lab, px + pw / 2, py + 20);
    });
    c.restore();
    c.restore();
    rrect(c, M, my, mw, mh, 18); c.strokeStyle = '#6e5338'; c.lineWidth = 3; c.stroke();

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

    const fname = 'HAZ_' + ev.toUpperCase() + '_' + side + '.png';
    if (onReady) onReady(cv, fname);
    else saveCanvasPng(cv, fname, 'HAZ Swordland Showdown plan', 'Swordland PNG saved ✓');
  };

  const img = new Image();
  img.onload = () => drawPng(img);
  img.onerror = () => drawPng(null);
  img.src = SL_MAP_IMG;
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
  mb.appendChild(el('div', { cls: 'mapinfo', text: state.slSelNode
    ? 'Showing details for ' + SL_NODES[state.slSelNode].name + ' below.'
    : (state.slTeam === 'ALL'
      ? 'Tap a zone or team badge to zoom in. Tap any building or Undercellar for scores, buff & captain.'
      : 'Follow the arrows from the dot to your priority target. Tap any building for details.') }));
  mb.addEventListener('click', e => {
    const nd = e.target.closest && e.target.closest('[data-sl-node]');
    if (nd){ state.slSelNode = nd.getAttribute('data-sl-node'); renderSlPlan(); return; }
    const tm = e.target.closest && e.target.closest('[data-sl-team]');
    if (tm){ state.slTeam = tm.getAttribute('data-sl-team'); state.slTeamTouched = true; state.slSelNode = null; renderSlPlan(); }
  });
  const lg = el('div', { cls: 'legend' });
  if (state.slTeam !== 'ALL'){
    lg.appendChild(el('button', { type: 'button', cls: 'link small', text: '← All teams', onclick(){ state.slTeam = 'ALL'; state.slTeamTouched = true; state.slSelNode = null; renderSlPlan(); } }));
  }
  const key = el('span', { cls: 'mkey' });
  key.innerHTML =
    '<span><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="3.2" opacity=".7"/><circle cx="8" cy="8" r="5.5" fill="none" stroke="#3AA0E8" stroke-width="2"><animate attributeName="r" values="4;6.5;4" dur="1.6s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;.45;1" dur="1.6s" repeatCount="indefinite"/></circle></svg>Priority target</span>' +
    '<span><svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true"><defs><marker id="slLgA" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="currentColor"/></marker></defs><line x1="2" y1="6" x2="17" y2="6" stroke="currentColor" stroke-width="2" marker-end="url(#slLgA)"/></svg>March route</span>' +
    '<span><svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true"><rect x="1" y="2" width="14" height="10" rx="5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>Opens later (15:00 / 40:00)</span>';
  lg.appendChild(key);
  if (state.slTeam !== 'ALL'){
    lg.appendChild(el('button', { type: 'button', cls: 'link small', style: 'margin-left:auto', text: state.slWhole ? 'Zoom in' : 'Whole map', onclick(){ state.slWhole = !state.slWhole; renderSlPlan(); } }));
  }
  mb.appendChild(lg);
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
      else { state.slTeam = 'ALL'; state.slTeamTouched = false; renderSlPlan(); }
      hooks.renderSlMe(); renderSlPrep();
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
  const noMt = allFight.concat(p.subs).filter(m => !m.mt).map(m => m.name + (m.mtEst ? ' (~' + m.mtSort + ')' : ''));
  if (noMt.length) out.push(['warn', 'No Mystic Trial for ' + noMt.slice(0, 6).join(', ') + (noMt.length > 6 ? ' +' + (noMt.length - 6) : '') + ': placed by an estimate from power (~). Add their real MT in Players.']);
  const noTroops = noTroopsText(allFight.concat(p.subs), p.scores);
  if (noTroops) out.push(['warn', noTroops]);
  const pool = allFight.concat(p.subs).slice().sort((a, b) => b.power - a.power);
  const top = pool.slice(0, 20);
  const sum = top.reduce((a, m) => a + (m.power || 0), 0);
  const subsTop = top.filter(m => p.subs.indexOf(m) >= 0).map(m => m.name);
  out.push(['warn', 'Matchmaking guide: top-20 power ≈ ' + fmtPow(sum) + (subsTop.length ? ' · ' + subsTop.length + ' of them are substitutes (' + subsTop.join(', ') + '). Keep only confirmed players in SUB.' : ' · no substitutes in top 20.') + ' (Roster Power estimate — used as a guide only.)']);

  if (!out.some(x => x[0] === 'bad')) out.unshift(['ok', 'Swordland plan looks ready.']);
  return out;
}

export function renderSlAdmin(force){
  const box = $('slAdmin'); if (!box) return;
  if (!force && isEditing(box)) return; // protect active search / dropdown / review note during background refresh
  clear(box);
  if (state.admPass === null) return;

  const ev = state.admSlEv || 'sl14';
  const slEvShort = SL_EVENTS.filter(x => x.k === ev)[0].short;
  const p14 = slPlan('sl14'), p19 = slPlan('sl19');
  const spawn = slSpawnOf(ev);
  const topCard = el('div', { cls: 'card' });
  const chips = el('div', { cls: 'chips chips-wrap' });
  SL_EVENTS.forEach(e => {
    const pp = e.k === 'sl14' ? p14 : p19;
    chips.appendChild(el('button', { type: 'button', cls: 'chip' + (ev === e.k ? ' on' : ''), onclick(){ state.admSlEv = e.k; renderSlAdmin(true); } }, [
      e.short, el('span', { cls: 'n', text: pp.fighting + '/' + SL_MAX })
    ]));
  });
  topCard.appendChild(chips);

  const spSeg = el('div', { cls: 'seg' });
  [['Blue', 'Blue (Left)', 'c19'], ['Red', 'Red (Right)', 'c14']].forEach(s => {
    spSeg.appendChild(el('button', {
      type: 'button', cls: (s[0] === spawn ? 'on ' : '') + s[2], text: s[1],
      onclick(){ run(admin('setSpawn', { ev, spawn: s[0] }).then(() => { renderSlAdmin(true); }), s[0] + ' spawn saved ✓'); }
    }));
  });
  topCard.appendChild(el('div', { cls: 'row', style: 'padding:8px 0 0;border-bottom:0;border-top:1px solid var(--line);margin-top:6px' }, [
    el('div', null, [ el('div', { cls: 'lbl', text: 'Start spawn' }), el('div', { cls: 'small muted', text: 'Mirrors CORE & RAID.' }) ]),
    spSeg
  ]));
  box.appendChild(topCard);

  // 1. Roster (Paste Discord | Pick manually inside one collapsible step)
  const p = slPlan(ev);
  const step1Tab = state.admSlStep1 === 'manual' ? 'manual' : 'paste';
  const whoBox = el('details', { cls: 'card', open: state.admSlWhoOpen ? '' : null });
  whoBox.addEventListener('toggle', () => { state.admSlWhoOpen = whoBox.open; });
  whoBox.appendChild(el('summary', { style: 'cursor:pointer;font-weight:700', text: '1. Roster — ' + slEvShort + ' (' + p.total + ' selected)' }));

  const tabBar = el('div', { style: 'margin:10px 0 6px' });
  const pasteWrap = el('div', { cls: step1Tab === 'paste' ? '' : 'hide' });
  const manualWrap = el('div', { cls: step1Tab === 'manual' ? '' : 'hide' });
  const drawTabs = () => {
    clear(tabBar);
    const cur = state.admSlStep1 === 'manual' ? 'manual' : 'paste';
    tabBar.appendChild(seg([
      { v: 'paste', t: 'Paste Discord', c: '' },
      { v: 'manual', t: 'Pick manually', c: '' }
    ], cur, v => {
      if (!v || v === cur) return;
      state.admSlStep1 = v;
      pasteWrap.classList.toggle('hide', v !== 'paste');
      manualWrap.classList.toggle('hide', v !== 'manual');
      drawTabs();
    }));
  };
  drawTabs();
  whoBox.appendChild(tabBar);

  pasteWrap.appendChild(pasteListBox({
    inline: true,
    hint: 'Paste names from Discord. Defaults to Add; pick "Replace" to keep ONLY the pasted players in ' + slEvShort + '.',
    members: state.members,
    actions: [
      { v: 'Yes', t: 'Add to ' + slEvShort },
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
      if (document.activeElement && box.contains(document.activeElement) && typeof document.activeElement.blur === 'function') document.activeElement.blur();
      if (hooks.renderAll) hooks.renderAll(); else renderSlAdmin(true);
      toast('Updated ' + done + ' player' + (done > 1 ? 's' : '') + ' for ' + slEvShort + ' ✓');
    }
  }));
  whoBox.appendChild(pasteWrap);

  manualWrap.appendChild(el('p', { cls: 'muted small', style: 'margin:6px 0', text: 'Tap a player to add or remove them. Sorted by Power.' }));
  const qInp = el('input', { type: 'search', 'aria-label': 'Filter SL players by name', placeholder: 'Filter by name…', autocomplete: 'off', value: state.admSlWhoQ || '' });
  const fb = el('div', { style: 'margin:8px 0' });
  const list = el('div', { cls: 'list', style: 'max-height:420px' });

  const drawWho = () => {
    clear(fb); clear(list);
    const wf = state.admSlWhoFilter || 'all';
    const relSort = !!state.admSlWhoRel;
    const nSel = state.members.filter(m => m.s[ev] === 'Yes').length;
    fb.appendChild(seg([
      { v: 'all', t: 'All (' + state.members.length + ')', c: '' },
      { v: 'sel', t: 'Selected (' + nSel + ')', c: 'yes' },
      { v: 'bench', t: 'Bench (' + (state.members.length - nSel) + ')', c: 'mid' }
    ], wf, v => { state.admSlWhoFilter = v || 'all'; drawWho(); }));
    fb.appendChild(el('button', {
      type: 'button',
      cls: 'chip' + (relSort ? ' on' : ''),
      style: 'margin-top:6px',
      text: relSort ? '✓ Reliable first' : 'Sort: Reliable first',
      onclick(){ state.admSlWhoRel = !state.admSlWhoRel; drawWho(); }
    }));
    const q = norm(state.admSlWhoQ || '').trim();
    state.members.slice().sort((a, b) => (relSort ? (attSortScore(b.name) - attSortScore(a.name)) : 0) || (b.power - a.power) || (b.mtSort - a.mtSort))
      .filter(m => !q || norm(m.name).indexOf(q) >= 0)
      .filter(m => wf === 'all' || (wf === 'sel') === (m.s[ev] === 'Yes'))
      .forEach(m => {
        const yes = m.s[ev] === 'Yes';
        list.appendChild(el('button', { type: 'button', cls: 'pick' + (yes ? ' sel' : ''), onclick(){
          const old = m.s[ev], oldPin = m.g[ev], val = yes ? '' : 'Yes', patch = {}; patch[ev] = val;
          m.s[ev] = val; if (!val) m.g[ev] = '';
          if (document.activeElement && box.contains(document.activeElement) && typeof document.activeElement.blur === 'function') document.activeElement.blur();
          hooks.renderAll();
          admin('setSignup', { name: m.name, s: patch }).catch(e => { m.s[ev] = old; m.g[ev] = oldPin; hooks.renderAll(); toast(e.message, true); });
        }}, [
          el('span', { cls: 'nm' }, [ el('span', { style: 'display:inline-block;width:22px;color:' + (yes ? 'var(--gold)' : 'var(--muted)'), text: yes ? '✓' : '○' }), m.name, attBadge(m.name) ]),
          el('span', { cls: 'tag', text: m.rank + ' · ' + fmtPow(m.power) })
        ]));
      });
  };
  qInp.addEventListener('input', () => { state.admSlWhoQ = qInp.value; drawWho(); });
  manualWrap.appendChild(qInp); manualWrap.appendChild(fb); manualWrap.appendChild(list);
  drawWho();
  whoBox.appendChild(manualWrap);
  box.appendChild(whoBox);

  // 2. Plan & publish card
  const chkCard = el('div', { cls: 'card' }, [ el('h2', null, ['2. Plan & publish']) ]);
  slChecks(ev, p).forEach(x => chkCard.appendChild(el('div', { cls: 'ck ' + x[0], text: (x[0] === 'ok' ? '✓ ' : x[0] === 'bad' ? '✗ ' : '• ') + x[1] })));
  chkCard.appendChild(el('button', { type: 'button', cls: 'btn', text: 'Post SL plan to Discord', onclick(){
    exportSlPng(ev, (cv, fname) => postDiscord({
      text: slLinksText(ev),
      pngBase64: cv.toDataURL('image/png'),
      filename: fname,
      okMsg: 'Swordland plan + PNG posted to Discord ✓'
    }));
  } }));
  chkCard.appendChild(el('div', { cls: 'btns' }, [
    el('button', { type: 'button', cls: 'btn ghost', text: 'Copy personal links', onclick(){ copyText(slLinksText(ev), 'SL links copied ✓'); } }),
    el('button', { type: 'button', cls: 'btn ghost', text: 'Export PNG', onclick(){ exportSlPng(ev); } })
  ]));
  chkCard.appendChild(el('p', { cls: 'small muted', style: 'margin:8px 0 0', text: 'Pin any role (📌) via the dropdown next to a player. Auto places the rest by score: half Power, half Mystic Trial, plus up to 100 for T11 troops.' }));
  box.appendChild(chkCard);

  TEAM_ORDER.forEach(k => box.appendChild(slTeamCard(k, p, ev, spawn, true)));
  if (p.subs.length) box.appendChild(slSimpleCard('Substitutes', p.subs, 'Fill empty spots at start. Keep only confirmed players here.', ev, true));
  if (p.reserve.length) box.appendChild(slSimpleCard('Reserve', p.reserve, 'No place this time.', ev, true));
  box.appendChild(slReviewBox());
}

const SL_RV_KEY = ['SHRINE', 'SANCTUM_L', 'SANCTUM_R', 'REFORM', 'MERC', 'BELL', 'STABLES'];

export function renderSlReviewStats(box){
  if (!box) return;
  clear(box);
  const rs = (state.reviews || []).filter(r => /^sl/.test(r.ev));
  if (!rs.length){
    box.appendChild(el('div', { cls: 'small muted', style: 'margin-top:10px', text: 'No Swordland reviews yet.' }));
    return;
  }
  const wins = rs.filter(r => +r.place === 1).length;
  const shrine = rs.filter(r => r.temple === 'Yes').length;
  box.appendChild(el('h3', { style: 'margin:14px 0 4px', text: 'Last ' + rs.length + ' Swordland battle' + (rs.length > 1 ? 's' : '') }));
  box.appendChild(el('div', { cls: 'small muted', style: 'margin-bottom:6px', text: 'Wins: ' + wins + '/' + rs.length + ' · Swordshrine held: ' + shrine + '/' + rs.length }));
  SL_RV_KEY.forEach(code => {
    const nd = SL_NODES[code]; if (!nd) return;
    const n = rs.filter(r => String(r.taken || '').split(/,\s*/).indexOf(code) >= 0).length;
    const pct = Math.round(100 * n / rs.length);
    box.appendChild(el('div', { cls: 'row' }, [
      el('span', { cls: 'lbl', text: nd.name }),
      el('span', { cls: 'tag', style: pct < 50 ? 'color:var(--no)' : 'color:var(--yes)', text: n + '/' + rs.length + ' held' })
    ]));
  });
  rs.slice(0, 5).forEach(r => {
    const resTxt = +r.place === 1 ? 'Win' : (+r.place === 2 ? 'Loss' : 'Result ?');
    const takenTxt = String(r.taken || '').split(/,\s*/).filter(Boolean).map(c => SL_NODES[c] ? SL_NODES[c].short : c).join(', ');
    box.appendChild(el('div', { cls: 'small', style: 'border-top:1px solid var(--line);padding:7px 0;margin-top:6px' }, [
      el('b', { text: String(r.date || '').slice(0, 10) + ' · ' + evLabel(r.ev) + ' (' + (r.sector || 'Blue') + ') · ' + resTxt }),
      el('div', { cls: 'muted', text: 'Swordshrine: ' + (r.temple || 'No') + ' · Held: ' + (takenTxt || '—') + (r.note ? ' · ' + r.note : '') })
    ]));
  });
}

function slReviewBox(){
  const det = el('details', { cls: 'card', id: 'slReviewBox', open: state.admSlRvOpen ? '' : null });
  det.addEventListener('toggle', () => { state.admSlRvOpen = det.open; });
  det.appendChild(el('summary', { style: 'cursor:pointer;font-weight:700', text: '3. After battle' }));
  const form = el('div', { id: 'slReviewForm' });
  const stats = el('div', { id: 'slReviewStats' });

  const drawForm = () => {
    clear(form);
    if (!state.slRv){
      state.slRv = {
        ev: state.admSlEv || 'sl14', place: 0, shrine: false,
        date: new Date().toISOString().slice(0, 10), taken: {}, absent: {}, note: ''
      };
    }
    const rv = state.slRv, sp = slSpawnOf(rv.ev);
    if (!rv.taken) rv.taken = {};
    if (!rv.absent) rv.absent = {};
    if (rv.note == null) rv.note = '';
    const evSeg = el('div', { cls: 'seg' });
    SL_EVENTS.forEach(e => evSeg.appendChild(el('button', {
      type: 'button', cls: e.k === rv.ev ? 'on' : null, text: e.short,
      onclick(){ rv.ev = e.k; drawForm(); }
    })));
    form.appendChild(el('p', { cls: 'muted small', style: 'margin:8px 0', text: 'Log the outcome right after Swordland. Tracks win rate, Swordshrine control, and key buildings over time.' }));
    form.appendChild(el('div', { cls: 'row' }, [ el('span', { cls: 'lbl', text: 'Battle' }), evSeg ]));
    form.appendChild(el('div', { cls: 'row' }, [ el('span', { cls: 'lbl', text: 'Date' }), el('input', { type: 'date', value: rv.date, style: 'max-width:170px', onchange(){ rv.date = this.value; } }) ]));
    form.appendChild(el('div', { cls: 'row' }, [ el('span', { cls: 'lbl', text: 'Outcome' }), seg([{ v: 1, t: 'Win', c: 'yes' }, { v: 2, t: 'Loss', c: 'no' }], rv.place, v => { rv.place = v; drawForm(); }) ]));
    form.appendChild(el('div', { cls: 'row' }, [ el('span', { cls: 'lbl', text: 'Swordshrine ours at end' }), seg([{ v: true, t: 'Yes', c: 'yes' }, { v: false, t: 'No', c: 'no' }], rv.shrine, v => { rv.shrine = v === true; drawForm(); }) ]));
    form.appendChild(el('div', { cls: 'small', style: 'margin-top:10px', text: 'Key buildings we held / captured (' + sp + ' Spawn):' }));
    const tk = el('div', { cls: 'chk', id: 'slRvTaken' });
    SL_RV_BLDGS.forEach(code => {
      const nd = SL_NODES[code]; if (!nd) return;
      const cb = el('input', { type: 'checkbox', value: code, onchange(){ if (this.checked) rv.taken[code] = 1; else delete rv.taken[code]; } });
      cb.checked = !!rv.taken[code];
      tk.appendChild(el('label', null, [ cb, nd.short ]));
    });
    form.appendChild(tk);
    const signed = state.members.filter(m => m.s[rv.ev] === 'Yes').sort((a, b) => a.name.localeCompare(b.name));
    const attBox = el('div', { cls: 'chk', id: 'slRvAtt' });
    if (signed.length){
      form.appendChild(el('div', { cls: 'small', style: 'margin-top:10px', text: 'Attendance (' + signed.length + ' signed up — uncheck no-shows):' }));
      signed.forEach(m => {
        const cb = el('input', { type: 'checkbox', value: m.name, onchange(){ if (this.checked) delete rv.absent[m.name]; else rv.absent[m.name] = 1; } });
        cb.checked = !rv.absent[m.name];
        attBox.appendChild(el('label', null, [ cb, m.name ]));
      });
      form.appendChild(attBox);
    }
    const noteEl = el('textarea', { id: 'slRvNote', rows: '3', maxlength: '300', placeholder: 'What worked / what to fix next time (optional)' });
    noteEl.value = rv.note;
    noteEl.addEventListener('input', () => { rv.note = noteEl.value; });
    form.appendChild(noteEl);
    form.appendChild(el('button', { type: 'button', cls: 'btn', text: 'Save SL review', onclick(){
      const picked = [];
      tk.querySelectorAll('input:checked').forEach(i => picked.push(i.value));
      const present = [], absent = [];
      attBox.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        if (cb.checked) present.push(cb.value); else absent.push(cb.value);
      });
      run(admin('saveReview', {
        ev: rv.ev, sector: sp, date: rv.date, place: rv.place,
        temple: rv.shrine, taken: picked.join(', '), lost: '', note: noteEl.value, present, absent
      }).then(() => { state.slRv = null; renderSlAdmin(true); }), 'Swordland review & attendance saved ✓');
    }}));
  };

  drawForm();
  renderSlReviewStats(stats);
  det.appendChild(form);
  det.appendChild(stats);
  return det;
}

export function initSlEvents(){
  if ($('slCkReset')) $('slCkReset').addEventListener('click', () => { store('haz_sl_prep', null); renderSlPrep(); });
}
