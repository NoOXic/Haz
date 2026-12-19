import { BEAR_GRID, BEAR_STALE_DAYS } from './data.js';
import {
  state, hooks, $, el, clear, isEditing, fmtDmg, parseDmg, norm, ordinal, daysAgo,
  store, load, savePin, loadPin, clearPin, hasSavedPinFor,
  toast, copyText, seg, rrect, isDark, hasLocalOffset, utcToLocal, fmtSlot
} from './state.js';
import { apiPost, setData, byName, saveMe, refresh, admin, run, isAdm, admCred } from './api.js';

export function slotById(id){
  for (let i = 0; i < BEAR_GRID.slots.length; i++) if (BEAR_GRID.slots[i].id === id) return BEAR_GRID.slots[i];
  return null;
}

export function bearRow(m){
  const b = state.bear || [];
  if (m.gid) for (let i = 0; i < b.length; i++) if (b[i].gid && b[i].gid === m.gid) return b[i];
  for (let i = 0; i < b.length; i++) if (norm(b[i].name).trim() === norm(m.name).trim()) return b[i];
  return null;
}

export function bearStats(m){
  const r = bearRow(m);
  const out = {row:r, pref: r ? r.pref : '', tg: r ? r.tg : 0, score: 0, entries: 0, rallies: 0, updated: r ? r.updated : '', est: false};
  if (r && r.d && r.d.length){
    const sums = [];
    r.d.slice(0,3).forEach(e => {
      const v = String(e).split('|')[1] || '';
      const a = v.split(',').map(Number).filter(x => x > 0).sort((x,y) => y - x);
      if (!a.length) return;
      out.rallies += a.length;
      const top = a.slice(0,3);
      sums.push(top.reduce((x,y) => x + y, 0) / top.length);
      if (!out.updated) out.updated = String(e).split('|')[0];
    });
    if (sums.length){ out.entries = sums.length; out.score = sums.reduce((x,y) => x + y, 0) / sums.length; }
  }
  out.stale = out.entries > 0 && daysAgo(out.updated) > BEAR_STALE_DAYS;
  return out;
}

export function bearAll(){
  const list = state.members.map(m => { const s = bearStats(m); s.m = m; return s; });
  const ratios = list.filter(x => x.score > 0 && x.m.mtSort > 0).map(x => x.score / x.m.mtSort).sort((a,b) => a - b);
  const ratio = ratios.length ? ratios[ratios.length >> 1] : 3e5;
  list.forEach(x => { if (!x.score){ x.est = true; x.score = Math.round((x.m.mtSort || 0) * ratio) || Math.round((x.m.power || 0) / 2); } });
  return list;
}

export function bearRank(m){
  const all = bearAll().filter(x => !x.est).sort((a,b) => b.score - a.score);
  for (let i = 0; i < all.length; i++) if (all[i].m.name === m.name) return {pos: i + 1, of: all.length};
  return null;
}

export function bearPlan(){
  const all = bearAll(), byId = {};
  const playing = all.filter(x => ['14','19','Both'].indexOf(x.pref) >= 0);
  const slots = BEAR_GRID.slots, taken = {}, placed = {}, session = {};
  playing.forEach(x => { const p = x.row && x.row.pin; if (p && !taken[p]){ taken[p] = x; placed[x.m.name] = p; } });
  const sum = {'14':0, '19':0}, cnt = {'14':0, '19':0};
  playing.forEach(x => {
    if (x.pref !== 'Both' || !placed[x.m.name]) return;
    const ps = slotById(placed[x.m.name]); if (!ps || ps.d1 === ps.d2) return;
    session[x.m.name] = ps.d1 < ps.d2 ? '19' : '14';
  });
  playing.forEach(x => { const s = x.pref !== 'Both' ? x.pref : session[x.m.name]; if (s){ sum[s] += x.score; cnt[s]++; } });
  playing.filter(x => x.pref === 'Both' && !session[x.m.name]).sort((a,b) => b.score - a.score).forEach(x => {
    const to = sum['14'] < sum['19'] || (sum['14'] === sum['19'] && cnt['14'] <= cnt['19']) ? '14' : '19';
    session[x.m.name] = to; sum[to] += x.score; cnt[to]++;
  });
  playing.forEach(x => { if (x.pref !== 'Both') session[x.m.name] = x.pref; });
  const free = (zoneOk, key) => slots.filter(sl => !taken[sl.id] && zoneOk(sl)).sort((a,b) => (a[key] - b[key]) || (a.id - b.id));
  const fill = (people, zoneOk, key) => {
    const left = [];
    people.forEach(x => {
      if (placed[x.m.name]) return;
      const f = free(zoneOk, key);
      if (!f.length){ left.push(x); return; }
      taken[f[0].id] = x; placed[x.m.name] = f[0].id;
    });
    return left;
  };
  const bySc = (a,b) => b.score - a.score;
  const both = playing.filter(x => x.pref === 'Both').sort(bySc);
  const p19 = playing.filter(x => x.pref === '19').sort(bySc);
  const p14 = playing.filter(x => x.pref === '14').sort(bySc);
  let bothLeft = [];
  both.forEach(x => { bothLeft = bothLeft.concat(fill([x], sl => sl.zone === 'both', session[x.m.name] === '19' ? 'd1' : 'd2')); });
  let l19 = fill(p19, sl => sl.zone === 't1', 'd1');
  let l14 = fill(p14, sl => sl.zone === 't2', 'd2');
  l19 = fill(l19, sl => sl.zone === 'both', 'd1');
  l14 = fill(l14, sl => sl.zone === 'both', 'd2');
  const bl = []; bothLeft.forEach(x => bl.push(...fill([x], () => true, session[x.m.name] === '19' ? 'd1' : 'd2'))); bothLeft = bl;
  l19 = fill(l19, () => true, 'd1');
  l14 = fill(l14, () => true, 'd2');
  const unplaced = bothLeft.concat(l19, l14);
  all.forEach(x => { byId[x.m.name] = x; });
  return {all, playing, taken, placed, session, unplaced, sum, cnt};
}

export function bearMapSvg(plan, me){
  const dark = isDark();
  const G = BEAR_GRID, C = 30, c0 = G.cols[0], r0 = G.rows[0], W = (G.cols[1]-c0+1)*C, H = (G.rows[1]-r0+2)*C;
  const x = c => (c - c0) * C, y = r => (r - r0) * C;
  const esc = t => String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const SH = dark
    ? { '14':['#9E3E30','#7C3227','#5F2820','#47201A'], '19':['#2E5E96','#254A75','#1E3B5C','#182E47'], both:['#65458A','#50376E','#3E2B54','#302240'] }
    : { '14':['#9E4A37','#C9806F','#DBA595','#E8C5B9'], '19':['#3F6699','#7F9CC4','#A7BBD8','#C9D5E7'], both:['#5E4180','#8C6FA8','#B3A0C6','#D6CBE3'] };
  const lvl = d => d <= 1 ? 0 : d <= 3 ? 1 : d <= 6 ? 2 : 3;
  const bg = dark ? '#1D150E' : '#E3CFA2';
  const hA = dark ? '#2A2016' : '#EADAB3', hB = dark ? '#3D2F21' : '#CDB58A';
  const nodeFill = dark ? '#3B2D1F' : '#CDB58A', nodeInk = dark ? '#D8C3A0' : '#4A3826';
  const freeFill = dark ? '#271E15' : '#F6EBD0', freeInk = dark ? '#9B8465' : '#8C6B43', freeStroke = dark ? '#6E5338' : '#A88B5F';

  const out = ['<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" font-family="Alegreya Sans,system-ui,sans-serif">',
    '<defs><pattern id="bh" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="'+hA+'"/><rect width="3" height="6" fill="'+hB+'"/></pattern></defs>',
    '<rect width="'+W+'" height="'+H+'" fill="'+bg+'"/>'];
  G.traps.forEach(t => {
    const dim = state.bearView !== 'all' && state.bearView !== (t.n === 1 ? '19' : '14');
    out.push('<g opacity="'+(dim?0.35:1)+'"><rect x="'+(x(t.c)+2)+'" y="'+(y(t.r)+2)+'" width="'+(t.w*C-4)+'" height="'+(t.h*C-4)+'" rx="9" fill="'+(t.n === 1 ? '#163A66' : '#7E241E')+'" stroke="#D9A93A" stroke-width="3"/><text x="'+(x(t.c)+t.w*C/2)+'" y="'+(y(t.r)+t.h*C/2-2)+'" fill="#F6EBD0" font-family="Alegreya SC,Georgia,serif" font-size="17" font-weight="800" text-anchor="middle">Trap '+t.n+'</text><text x="'+(x(t.c)+t.w*C/2)+'" y="'+(y(t.r)+t.h*C/2+16)+'" fill="#F6EBD0" font-size="13" font-weight="700" text-anchor="middle">'+t.t+' UTC</text></g>');
  });
  G.nodes.forEach(n => out.push('<ellipse cx="'+(x(n.c)+n.w*C/2)+'" cy="'+(y(n.r)+n.h*C/2)+'" rx="'+(n.w*C/2-3)+'" ry="'+(n.h*C/2-3)+'" fill="'+nodeFill+'"/><text x="'+(x(n.c)+n.w*C/2)+'" y="'+(y(n.r)+n.h*C/2+4)+'" fill="'+nodeInk+'" font-size="12" font-weight="700" text-anchor="middle">'+n.n+'</text>'));
  G.banners.forEach(b => out.push('<rect x="'+(x(b.c)+2)+'" y="'+(y(b.r)+2)+'" width="'+(C-4)+'" height="'+(C-4)+'" rx="4" fill="url(#bh)"><title>Banner: no city here</title></rect>'));
  G.slots.forEach(sl => {
    const p = plan.taken[sl.id], ses = p ? plan.session[p.m.name] : '';
    const dim = p && state.bearView !== 'all' && ses !== state.bearView;
    const isMe = p && me && p.m.name === me, sel = state.bearSel === sl.id;
    let fill, ink, stroke = 'none', sw = 0, dash = '';
    if (!p){ fill = freeFill; ink = freeInk; stroke = freeStroke; sw = 1.5; dash = ' stroke-dasharray="5 3"'; }
    else { const lv = lvl(ses === '19' ? sl.d1 : sl.d2); fill = SH[p.pref === 'Both' ? 'both' : ses][lv]; ink = dark ? '#F6EBD0' : (lv <= 1 ? '#FFF8EA' : '#2A1C10'); }
    if (isMe || sel){ stroke = '#F2C766'; sw = 4; dash = ''; }
    if (state.bearSwapFrom === sl.id){ stroke = '#4E94E8'; sw = 4; dash = ' stroke-dasharray="7 4" class="pulse"'; }
    let nm = p ? p.m.name : 'free'; if (nm.length > 9) nm = nm.slice(0,8) + '…';
    const tag = p && p.pref === 'Both' ? ' →' + ses : '';
    out.push('<g data-slot="'+sl.id+'" style="cursor:pointer" opacity="'+(dim?0.28:1)+'"><title>'+esc('Place ' + sl.id + (p ? ': ' + p.m.name + (p.pref === 'Both' ? ', can play both, this time ' : ', plays ') + ses + ':00' : ' is free'))+'</title><rect x="'+(x(sl.c)+2)+'" y="'+(y(sl.r)+2)+'" width="'+(2*C-4)+'" height="'+(2*C-4)+'" rx="7" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"'+dash+'/>'+
      '<text x="'+(x(sl.c)+C)+'" y="'+(y(sl.r)+15)+'" fill="'+ink+'" opacity=".85" font-size="10" font-weight="800" text-anchor="middle">#'+sl.id+(isMe?' You':tag)+'</text>'+
      '<text x="'+(x(sl.c)+C)+'" y="'+(y(sl.r)+C+5)+'" fill="'+ink+'" font-size="10.5" font-weight="'+(p?700:500)+'" text-anchor="middle">'+esc(nm)+'</text>'+
      (p ? '<text x="'+(x(sl.c)+C)+'" y="'+(y(sl.r)+2*C-9)+'" fill="'+ink+'" opacity=".85" font-size="9.5" text-anchor="middle">'+(p.est?'~':'')+fmtDmg(p.score)+(p.tg?' TG'+p.tg:'')+'</text>' : '')+'</g>');
  });
  out.push('</svg>');
  return out.join('');
}

/* ---------- EXPORT BEAR MAP AS PNG (Direct Canvas 2D for Discord) ---------- */
export function exportBearPng(plan){
  const p = plan || bearPlan();
  const G = BEAR_GRID, colsCount = G.cols[1] - G.cols[0] + 1, rowsCount = G.rows[1] - G.rows[0] + 2;
  const W = 1640, M = 40, F = 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
  const mapW = W - 2 * M;
  const C = mapW / colsCount;
  const mapH = Math.round(rowsCount * C);
  const mv = bearMoves(p);
  const mvCols = 3, mvRows = mv.length ? Math.ceil(Math.min(mv.length, 60) / mvCols) : 1;
  const mvSectionH = 60 + mvRows * 30 + 30;
  const H = 135 + mapH + 54 + mvSectionH + 56;

  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#140f0a'; c.fillRect(0, 0, W, H);

  // Header
  const today = new Date().toISOString().slice(0, 10);
  c.fillStyle = '#f2c766'; c.font = '800 42px ' + F; c.fillText('HAZ · Bear Hunt Hive Map', M, 66);
  c.fillStyle = '#e8dcc4'; c.font = '600 22px ' + F;
  const avg14 = p.cnt['14'] ? fmtDmg(p.sum['14'] / p.cnt['14']) : '–';
  const avg19 = p.cnt['19'] ? fmtDmg(p.sum['19'] / p.cnt['19']) : '–';
  c.fillText('Trap 2 (14:00 UTC): ' + p.cnt['14'] + ' players · avg ' + avg14 + '    |    Trap 1 (19:00 UTC): ' + p.cnt['19'] + ' players · avg ' + avg19 + '    |    ' + today, M, 106);

  // Map container
  const mx = M, my = 130;
  const x = col => mx + (col - G.cols[0]) * C;
  const y = row => my + (row - G.rows[0]) * C;
  c.save();
  rrect(c, mx, my, mapW, mapH, 16);
  c.fillStyle = '#221911'; c.fill();
  c.strokeStyle = '#6e5338'; c.lineWidth = 3; c.stroke();
  c.clip();

  // Resource nodes
  G.nodes.forEach(n => {
    const cx = x(n.c) + n.w * C / 2, cy = y(n.r) + n.h * C / 2;
    c.beginPath(); c.ellipse(cx, cy, n.w * C / 2 - 4, n.h * C / 2 - 4, 0, 0, Math.PI * 2);
    c.fillStyle = '#3f3021'; c.fill();
    c.fillStyle = '#d8c3a0'; c.font = '700 18px ' + F; c.textAlign = 'center'; c.fillText(n.n, cx, cy + 6);
  });

  // Banners (hatched squares)
  G.banners.forEach(b => {
    const bx = x(b.c) + 3, by = y(b.r) + 3, bw = C - 6, bh = C - 6;
    c.save(); rrect(c, bx, by, bw, bh, 6); c.fillStyle = '#2f2419'; c.fill(); c.clip();
    c.strokeStyle = '#53402d'; c.lineWidth = 4;
    for (let d = -bh; d < bw + bh; d += 12){ c.beginPath(); c.moveTo(bx + d, by); c.lineTo(bx + d - bh, by + bh); c.stroke(); }
    c.restore();
  });

  // Traps
  G.traps.forEach(t => {
    const tx = x(t.c) + 3, ty = y(t.r) + 3, tw = t.w * C - 6, th = t.h * C - 6;
    rrect(c, tx, ty, tw, th, 14);
    c.fillStyle = t.n === 1 ? '#163a66' : '#7e241e'; c.fill();
    c.strokeStyle = '#d9a93a'; c.lineWidth = 4.5; c.stroke();
    c.fillStyle = '#f6ebd0'; c.textAlign = 'center';
    c.font = '800 30px ' + F; c.fillText('Trap ' + t.n, tx + tw / 2, ty + th / 2 - 4);
    c.font = '700 22px ' + F; c.fillText(t.t + ' UTC', tx + tw / 2, ty + th / 2 + 26);
  });

  // Slots
  const SH = {
    '14': ['#a54031','#823328','#642920','#4b201a'],
    '19': ['#2f629d','#264d7a','#1f3d60','#18304b'],
    both: ['#69478f','#533872','#402c58','#312243']
  };
  const lvl = d => d <= 1 ? 0 : d <= 3 ? 1 : d <= 6 ? 2 : 3;
  G.slots.forEach(sl => {
    const pl = p.taken[sl.id], ses = pl ? p.session[pl.m.name] : '';
    const sx = x(sl.c) + 3, sy = y(sl.r) + 3, sw = 2 * C - 6, sh = 2 * C - 6;
    rrect(c, sx, sy, sw, sh, 10);
    if (!pl){
      c.fillStyle = '#2a2016'; c.fill();
      c.save(); c.setLineDash([7, 5]); c.strokeStyle = '#735a3d'; c.lineWidth = 2; c.stroke(); c.restore();
      c.textAlign = 'center';
      c.fillStyle = '#9c8566'; c.font = '800 15px ' + F; c.fillText('#' + sl.id, sx + sw / 2, sy + 24);
      c.font = '500 16px ' + F; c.fillText('free', sx + sw / 2, sy + sh / 2 + 6);
      return;
    }
    const lv = lvl(ses === '19' ? sl.d1 : sl.d2);
    c.fillStyle = SH[pl.pref === 'Both' ? 'both' : ses][lv]; c.fill();
    if (pl.row && pl.row.pin === sl.id){
      c.strokeStyle = '#f2c766'; c.lineWidth = 3; c.stroke();
    } else {
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.5; c.stroke();
    }
    const cx = sx + sw / 2;
    c.textAlign = 'center';
    c.fillStyle = 'rgba(246,235,208,.85)'; c.font = '800 15px ' + F;
    c.fillText('#' + sl.id + (pl.pref === 'Both' ? ' →' + ses : ''), cx, sy + 22);
    let nm = pl.m.name;
    c.fillStyle = '#fff8ea'; c.font = '700 17px ' + F;
    while (c.measureText(nm).width > sw - 10 && nm.length > 3) nm = nm.slice(0, -1);
    if (nm !== pl.m.name) nm = nm.slice(0, -1) + '…';
    c.fillText(nm, cx, sy + sh / 2 + 7);
    c.fillStyle = 'rgba(246,235,208,.82)'; c.font = '600 14px ' + F;
    c.fillText((pl.est ? '~' : '') + fmtDmg(pl.score) + (pl.tg ? ' TG' + pl.tg : ''), cx, sy + sh - 12);
  });
  c.restore();

  // Legend row
  let ly = my + mapH + 34;
  c.textAlign = 'left';
  let lx = M;
  [['#a54031','Plays 14:00 (Trap 2)'],['#2f629d','Plays 19:00 (Trap 1)'],['#69478f','Can play both'],['#2a2016','Free place']].forEach((it, idx) => {
    c.fillStyle = it[0]; rrect(c, lx, ly - 15, 18, 18, 4); c.fill();
    if (idx === 3){ c.strokeStyle = '#735a3d'; c.lineWidth = 1.5; c.stroke(); }
    c.fillStyle = '#d8c7a9'; c.font = '600 19px ' + F; c.fillText(it[1], lx + 26, ly);
    lx += c.measureText(it[1]).width + 54;
  });
  c.fillStyle = '#a38f70'; c.font = '500 18px ' + F; c.fillText('Darker = closer to trap · Gold border = pinned', lx, ly);

  // Move your city block
  ly += 48;
  c.fillStyle = '#f2c766'; c.font = '800 28px ' + F;
  c.fillText(mv.length ? 'MOVE YOUR CITY (' + mv.length + ')' : 'NO MOVES SINCE LAST PUBLISHED LAYOUT', M, ly);
  ly += 32;
  if (!mv.length){
    c.fillStyle = '#b9a486'; c.font = '500 20px ' + F;
    c.fillText('Everyone is already in their published place.', M, ly);
  } else {
    const colW = (W - 2 * M) / mvCols;
    c.font = '600 19px ' + F;
    mv.slice(0, 60).forEach((v, i) => {
      const ci = i % mvCols, ri = Math.floor(i / mvCols);
      const px = M + ci * colW, py = ly + ri * 30;
      c.fillStyle = '#f1e4ca';
      let txt = v.name + ': ' + (v.from ? '#' + v.from : 'new') + ' → #' + v.to;
      while (c.measureText(txt).width > colW - 18 && txt.length > 8) txt = txt.slice(0, -2) + '…';
      c.fillText('• ' + txt, px, py);
    });
  }

  // Footer
  c.fillStyle = '#8b775a'; c.font = '500 17px ' + F;
  c.fillText('nooxic.github.io/Haz/?tab=bear  ·  pick your name to see your ring & place', M, H - 22);

  cv.toBlob(blob => {
    const fname = 'HAZ_BearHunt_' + today + '.png';
    let file = null; try { file = new File([blob], fname, {type:'image/png'}); } catch(e){}
    if (file && navigator.canShare && navigator.canShare({files:[file]})){
      navigator.share({files:[file], title:'HAZ Bear Hunt map'}).catch(() => {});
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast('Bear PNG saved ✓');
    }
  }, 'image/png');
}

/* ---------- REMINDERS FOR DISCORD ---------- */
export function bearRemindersText(plan, kind){
  const p = plan || bearPlan();
  const url = location.origin + location.pathname + '?tab=bear';
  const noDmg = p.playing.filter(x => x.est).map(x => x.m.name).sort((a,b) => a.localeCompare(b));
  const stale = p.playing.filter(x => x.stale).map(x => x.m.name).sort((a,b) => a.localeCompare(b));
  const noPref = state.members.filter(m => !bearStats(m).pref).map(m => m.name).sort((a,b) => a.localeCompare(b));
  const lines = [];
  if (kind === 'damage'){
    lines.push('**[HAZ] Bear Hunt — Rally Damage Reminder**');
    if (noDmg.length) lines.push('', 'No rally hits added yet (' + noDmg.length + '):', noDmg.join(', '));
    if (stale.length) lines.push('', 'Older than ' + BEAR_STALE_DAYS + ' days — please update (' + stale.length + '):', stale.join(', '));
    if (!noDmg.length && !stale.length) lines.push('Everyone playing Bear Hunt has up-to-date rally damage! ✓');
    lines.push('', 'Add your top rallies here: ' + url);
  } else if (kind === 'session'){
    lines.push('**[HAZ] Bear Hunt — Pick Your Session (14:00 / 19:00 / Both)**');
    if (noPref.length) lines.push('', 'Not set yet (' + noPref.length + '):', noPref.join(', '));
    else lines.push('Everyone has already set their Bear Hunt session! ✓');
    lines.push('', 'Set your time here: ' + url);
  } else {
    lines.push('**[HAZ] Bear Hunt Reminders**');
    if (noPref.length) lines.push('', 'Pick your session (' + noPref.length + '): ' + noPref.join(', '));
    if (noDmg.length) lines.push('', 'Add rally damage (' + noDmg.length + '): ' + noDmg.join(', '));
    if (stale.length) lines.push('', 'Update old damage >' + BEAR_STALE_DAYS + 'd (' + stale.length + '): ' + stale.join(', '));
    if (!noPref.length && !noDmg.length && !stale.length) lines.push('All caught up! ✓');
    lines.push('', 'Update here: ' + url);
  }
  return lines.join('\n');
}

export function bearPrefLabel(v){
  return v === '14' ? '14:00 UTC' : v === '19' ? '19:00 UTC' : v === 'Both' ? 'Both (14:00 or 19:00)' : v === 'No' ? 'Not playing' : 'Not set';
}

export function bearChecks(plan){
  const out = [];
  const noPref = state.members.filter(m => !bearStats(m).pref).length;
  out.push(['ok', '19:00: ' + plan.cnt['19'] + ' players, avg ' + fmtDmg(plan.cnt['19'] ? plan.sum['19'] / plan.cnt['19'] : 0) + ' · 14:00: ' + plan.cnt['14'] + ' players, avg ' + fmtDmg(plan.cnt['14'] ? plan.sum['14'] / plan.cnt['14'] : 0)]);
  const diff = Math.abs(plan.cnt['19'] - plan.cnt['14']);
  if (diff > 15) out.push(['warn', 'Sessions are uneven by ' + diff + ' players. Ask some players to switch to "Both".']);
  if (plan.unplaced.length) out.push(['bad', 'No place for: ' + plan.unplaced.map(x => x.m.name).join(', ') + '. All ' + BEAR_GRID.slots.length + ' places are used.']);
  const est = plan.playing.filter(x => x.est).map(x => x.m.name);
  if (est.length) out.push(['warn', est.length + ' players have no rally damage yet (placed by estimate ~): ' + est.slice(0,8).join(', ') + (est.length > 8 ? '…' : '')]);
  const stale = plan.playing.filter(x => x.stale).map(x => x.m.name);
  if (stale.length) out.push(['warn', 'Old damage data (over ' + BEAR_STALE_DAYS + ' days): ' + stale.join(', ')]);
  const side = x => { const id = plan.placed[x.m.name], sl = id ? slotById(id) : null;
    return sl && ((x.pref === '14' && sl.d1 < sl.d2) || (x.pref === '19' && sl.d2 < sl.d1)); };
  const off = plan.playing.filter(side);
  const pinned = off.filter(x => x.row && x.row.pin && x.row.pin === plan.placed[x.m.name]);
  if (pinned.length) out.push(['warn', 'Pinned on the wrong side of the hive, nearer the other trap: ' + pinned.map(x => x.m.name + ' (' + x.pref + ':00 at #' + plan.placed[x.m.name] + ')').join(', ') + '. Move them or unpin.']);
  ['19','14'].forEach(ses => {
    const auto = off.filter(x => pinned.indexOf(x) < 0 && x.pref === ses);
    if (auto.length) out.push(['warn', ses + ':00 side is full: ' + auto.length + ' player' + (auto.length > 1 ? 's sit' : ' sits') + ' near the other trap (' + auto.map(x => x.m.name).join(', ') + '). Ask some ' + ses + ':00 players to pick "Both".']);
  });
  out.push(['warn', noPref + ' members have not said when they play.']);
  return out;
}

export function bearMoves(plan){
  return plan.playing.filter(x => { const id = plan.placed[x.m.name]; return id && (!x.row || x.row.placed !== id); })
    .map(x => ({name: x.m.name, from: x.row && x.row.placed ? x.row.placed : 0, to: plan.placed[x.m.name]}))
    .sort((a,b) => a.to - b.to);
}

export function bearDiscordText(plan){
  const lines = ['[HAZ] Bear Hunt places (place # · ring)'];
  ['19','14'].forEach(ses => {
    lines.push('', '— ' + ses + ':00 UTC · ' + (ses === '19' ? 'Trap 1 (right)' : 'Trap 2 (left)') + ' —');
    plan.playing.filter(x => plan.session[x.m.name] === ses).map(x => ({x, id:plan.placed[x.m.name]}))
      .sort((a,b) => (a.id||999) - (b.id||999))
      .forEach(o => { const sl = o.id ? slotById(o.id) : null; lines.push((o.id ? '#' + o.id + ' R' + sl.ring : 'no place') + ' · ' + o.x.m.name + (o.x.pref === 'Both' ? ' (both)' : '')); });
  });
  const mv = bearMoves(plan);
  if (mv.length){ lines.push('', 'MOVE YOUR CITY:'); mv.forEach(v => lines.push(v.name + ': ' + (v.from ? '#' + v.from : 'new') + ' → #' + v.to)); }
  lines.push('', 'Your place: ' + location.origin + location.pathname + '?tab=bear');
  return lines.join('\n');
}

function bearSetPrefLocal(m, pref){
  const b = state.bear || (state.bear = []); let r = bearRow(m);
  if (!r){ r = {gid: m.gid || '', name: m.name, pref: '', tg: 0, pin: 0, placed: 0, updated: '', d: []}; b.push(r); }
  r.pref = pref;
  if (pref === 'No' || pref === '') r.pin = 0;
}

function bearDmgBox(m){
  const box = el('div',{cls:'dmgbox'}), ds = [], dw = el('div',{cls:'bdmg'});
  const ord = ['1st','2nd','3rd','4th','5th'];
  for (let i = 0; i < 5; i++){
    const d = el('input',{type:'text',inputmode:'decimal',autocomplete:'off',placeholder: ord[i], 'aria-label': ord[i] + ' rally damage'});
    ds.push(d); dw.appendChild(d);
  }
  const hint = el('div',{cls:'small muted',style:'margin:6px 0 0',text:'Rallies from ' + m.name + "'s Bear report: 5.4B, 750M or 5,400,000,000."});
  const read = () => {
    let bad = 0; const got = [];
    ds.forEach((x, j) => { const v = x.value; if (!v.trim()) return; const n = parseDmg(v); if (isNaN(n) || n < 1e6 || n > 2e10){ if (!bad) bad = j + 1; } else got.push(n); });
    return {bad, got};
  };
  ds.forEach(x => x.addEventListener('input', () => {
    const r = read();
    hint.textContent = r.bad ? "Can't read rally " + r.bad + '. Type it like 5.4B or 750M.' : r.got.length ? 'Read as: ' + r.got.map(fmtDmg).join(', ') : 'Rallies from ' + m.name + "'s Bear report: 5.4B, 750M or 5,400,000,000.";
    hint.style.color = r.bad ? 'var(--no)' : '';
  }));
  const save = el('button',{type:'button',cls:'btn',style:'margin-top:8px',text:'Save damage for ' + m.name,onclick(){
    const r = read();
    if (r.bad) return toast("Can't read rally " + r.bad, true);
    if (!r.got.length) return toast('Type at least one rally', true);
    save.disabled = true;
    admin('bearSet',{name:m.name, dmg:r.got}).then(() => { state.bearDmgOpen = null; toast('Damage saved for ' + m.name + ' ✓'); renderBear(); })
      .catch(e => { save.disabled = false; toast((e && e.message) || 'Error', true); });
  }});
  box.appendChild(dw); box.appendChild(hint); box.appendChild(save);
  setTimeout(() => ds[0].focus(), 0);
  return box;
}

function bearWhoCard(plan){
  const c = el('div',{cls:'card'},[ el('h2',{text:'Who plays'}), el('p',{cls:'muted small',style:'margin:0 0 8px',text:'Set a session with one tap. No PIN needed. Tap "+ damage" to add rallies from a player\'s screenshot.'}) ]);
  const q = el('input',{type:'search',placeholder:'Filter by name…',autocomplete:'off',value: state.bearListQ || ''});
  const chips = el('div',{cls:'chips',style:'margin:8px 0'}), list = el('div',{cls:'list',style:'max-height:520px'});
  const prefOf = m => { const st = bearStats(m); return ['14','19','Both','No'].indexOf(st.pref) >= 0 ? st.pref : ''; };
  const F = [['all','All'],['14','14:00'],['19','19:00'],['Both','Both'],['No','No'],['','Not set'],['nodmg','No damage']];
  const noDmg = m => { const st = bearStats(m); return !st.entries && st.pref !== 'No'; };
  const draw = () => {
    clear(chips); clear(list);
    const cnt = {all:0, '14':0, '19':0, Both:0, '':0, No:0, nodmg:0};
    state.members.forEach(m => { cnt.all++; cnt[prefOf(m)]++; if (noDmg(m)) cnt.nodmg++; });
    const f = state.bearListF || 'all';
    F.forEach(x => chips.appendChild(el('button',{type:'button',cls:'chip'+(f===x[0]?' on':''), onclick(){ state.bearListF = x[0]; draw(); }},[ x[1], el('span',{cls:'n',text:String(cnt[x[0]])}) ])));
    const qq = norm(state.bearListQ || '').trim();
    const ms = state.members.filter(m => (f === 'all' || (f === 'nodmg' ? noDmg(m) : prefOf(m) === f)) && (!qq || norm(m.name).indexOf(qq) >= 0))
      .sort((a,b) => bearStats(b).score - bearStats(a).score || a.name.localeCompare(b.name));
    if (!ms.length) list.appendChild(el('div',{cls:'empty small',text:'Nobody here.'}));
    ms.forEach(m => {
      const st = bearStats(m), id = plan.placed[m.name], sl = id ? slotById(id) : null, pf = prefOf(m);
      const info = (sl ? '#' + id + ' R' + sl.ring + ', ' : '') + (st.entries ? fmtDmg(st.score) + (st.updated ? ' (' + String(st.updated).slice(5,10) + ')' : '') : 'no damage yet');
      const open = state.bearDmgOpen === m.name;
      list.appendChild(el('div',{cls:'brow'},[
        el('div',{style:'min-width:0;flex:1'},[ el('div',{cls:'nm',style:'font-weight:700',text:m.name}), el('div',{cls:'small muted'},[ info + ' ', el('button',{type:'button',cls:'link small',style:'padding:0',text: open ? 'close' : '+ damage',onclick(){ state.bearDmgOpen = open ? null : m.name; draw(); }}) ]) ]),
        seg([{v:'14',t:'14',c:'c14'},{v:'19',t:'19',c:'c19'},{v:'Both',t:'Both',c:'cboth'},{v:'No',t:'No',c:''}], pf, v => {
          bearSetPrefLocal(m, v); renderBear();
          admin('bearSet',{name:m.name, pref:v}).catch(e => { toast((e && e.message) || 'Error', true); refresh().catch(() => {}); });
        })
      ]));
      if (open) list.appendChild(bearDmgBox(m));
    });
  };
  q.addEventListener('input', () => { state.bearListQ = q.value; draw(); list.scrollTop = 0; });
  list.addEventListener('scroll', () => { state.bearListScroll = list.scrollTop; });
  c.appendChild(q); c.appendChild(chips); c.appendChild(list);
  draw();
  setTimeout(() => { list.scrollTop = state.bearListScroll || 0; }, 0);
  return c;
}

export function renderBearAdmin(plan, renderPickerFn){
  const box = $('bearAdmin'); if (!box) return;
  if (isEditing(box)) return; // protect active input during background SWR refresh
  clear(box);
  if (state.admPass === null) return;
  const c = el('div',{cls:'card'},[ el('h2',null,['R4/R5 · Bear layout']) ]);
  bearChecks(plan).forEach(x => c.appendChild(el('div',{cls:'ck ' + x[0], text:(x[0]==='ok'?'✓ ':x[0]==='bad'?'✗ ':'• ') + x[1]})));
  const mv = bearMoves(plan);
  c.appendChild(el('h3',{style:'margin:12px 0 4px',text:'Moves since the last published layout (' + mv.length + ')'}));
  if (!mv.length) c.appendChild(el('div',{cls:'small muted',text:'Nobody needs to move.'}));
  mv.slice(0,60).forEach(v => c.appendChild(el('div',{cls:'small',style:'padding:3px 0;border-bottom:1px solid var(--line)',text: v.name + ': ' + (v.from ? '#' + v.from : 'new') + ' → #' + v.to})));
  c.appendChild(el('button',{type:'button',cls:'btn',text:'Publish this layout',onclick(){
    const placed = {}; plan.playing.forEach(x => { if (plan.placed[x.m.name]) placed[x.m.name] = plan.placed[x.m.name]; });
    run(admin('bearPublish',{placed}), 'Layout saved ✓ Moves are now counted from this layout');
  }}));
  c.appendChild(el('div',{cls:'btns'},[
    el('button',{type:'button',cls:'btn ghost',text:'Export Bear map (PNG)',onclick(){ exportBearPng(plan); }}),
    el('button',{type:'button',cls:'btn ghost',text:'Copy places for Discord',onclick(){ copyText(bearDiscordText(plan), 'Copied ✓ Paste into Discord'); }})
  ]));
  c.appendChild(el('div',{cls:'btns'},[
    el('button',{type:'button',cls:'btn ghost',text:'Copy reminders: damage',onclick(){ copyText(bearRemindersText(plan, 'damage'), 'Damage reminders copied ✓'); }}),
    el('button',{type:'button',cls:'btn ghost',text:'Copy reminders: no session',onclick(){ copyText(bearRemindersText(plan, 'session'), 'Session reminders copied ✓'); }})
  ]));
  c.appendChild(el('button',{type:'button',cls:'btn ghost',text:'Clear all pins',onclick(){ if (confirm('Remove all pinned places?')) run(admin('bearClearPins'), 'Pins cleared'); }}));
  c.appendChild(el('p',{cls:'muted small',style:'margin:10px 0 0'},['To pin a player: open the ', el('button',{type:'button',cls:'link',text:'Bear map',onclick(){ hooks.setTab('bear'); }}), ' and tap a place. Tap a name in the rating to edit that player here.']));
  box.appendChild(c);
  box.appendChild(bearWhoCard(plan));

  const pick = el('div',{cls:'card'},[ el('h3',{style:'margin:0 0 6px',text:'Edit a player'}) ]);
  const inp = el('input',{type:'search',placeholder:'Find player…',autocomplete:'off'}), lst = el('div',{cls:'list'});
  inp.addEventListener('input', () => renderPickerFn(lst, inp.value, m => { state.bearEdit = m.name; renderBear(); }));
  pick.appendChild(inp); pick.appendChild(lst);
  const m = state.bearEdit ? byName(state.bearEdit) : null;
  if (m){
    const st = bearStats(m), e = {pref: st.pref, tg: st.tg || ''};
    const ed = el('div',{style:'margin-top:10px'});
    const draw = () => {
      clear(ed);
      ed.appendChild(el('div',{cls:'who'},[ el('b',{text:m.name}), el('button',{type:'button',cls:'link',text:'Close',onclick(){ state.bearEdit = null; renderBear(); }}) ]));
      ed.appendChild(el('div',{cls:'small muted',text:'Score ' + (st.est?'~':'') + fmtDmg(st.score) + (st.entries ? ' · ' + st.entries + ' entries · ' + st.updated : ' · no data')}));
      ed.appendChild(el('div',{style:'margin-top:8px'},[ seg([{v:'14',t:'14:00',c:'c14'},{v:'19',t:'19:00',c:'c19'},{v:'Both',t:'Both',c:'cboth'},{v:'No',t:'No',c:''}], e.pref, v => { e.pref = v; draw(); }) ]));
      const tg = el('input',{id:'edBearTg',type:'number',min:'0',max:'8',value:String(e.tg),placeholder:'TG'}); tg.addEventListener('input', () => { e.tg = tg.value; });
      const ds = [], dw = el('div',{cls:'bdmg',style:'margin-top:8px'});
      for (let i = 0; i < 5; i++){ const d = el('input',{type:'text',inputmode:'decimal',placeholder:'rally ' + (i+1),'aria-label':'Rally ' + (i+1) + ' damage'}); ds.push(d); dw.appendChild(d); }
      ed.appendChild(el('label',{cls:'f','for':'edBearTg',text:'True Gold'})); ed.appendChild(tg);
      ed.appendChild(el('label',{cls:'f',text:'Add rally damage (optional)'})); ed.appendChild(dw);
      ed.appendChild(el('button',{type:'button',cls:'btn',text:'Save player',onclick(){
        const dm = ds.map(x => parseDmg(x.value));
        if (dm.some(x => isNaN(x))) return toast('Damage: use numbers like 750M or 1.2B', true);
        const btn = this; btn.disabled = true;
        admin('bearSet',{name:m.name, pref:e.pref, tg:e.tg, dmg:dm.filter(x => x > 0)}).then(() => {
          btn.disabled = false;
          ds.forEach(x => { x.value = ''; });
          toast('Saved ✓');
        }).catch(err => {
          btn.disabled = false;
          toast((err && err.message) || 'Error', true);
        });
      }}));
      if (st.entries) ed.appendChild(el('button',{type:'button',cls:'btn ghost',text:'Delete all damage data',onclick(){ if (confirm('Delete damage data of ' + m.name + '?')) run(admin('bearSet',{name:m.name, clearDmg:true}), 'Deleted'); }}));
    };
    draw(); pick.appendChild(ed);
  }
  box.appendChild(pick);
}

let _sealCardFn = null;
let _renderPickerFn = null;
export function setBearHelpers(sealCardFn, renderPickerFn){
  _sealCardFn = sealCardFn;
  _renderPickerFn = renderPickerFn;
}

export function syncBearPinField(){
  const m = byName(($('bfName') && $('bfName').value.trim()) || '');
  const saved = loadPin(m);
  const pinEl = $('bfPin'), chk = $('bfRememberPin'), fgt = $('bfForgetPin');
  if (!pinEl) return;
  // R4/R5 logged in: no player PIN needed
  const adm = isAdm();
  if ($('bfPinWrap')) $('bfPinWrap').classList.toggle('hide', adm);
  if ($('bfPinRow')) $('bfPinRow').classList.toggle('hide', adm);
  if ($('bfAdmNote')) $('bfAdmNote').classList.toggle('hide', !adm);
  if (adm) return;
  if (saved){
    if (!pinEl.value) pinEl.value = saved;
    if (chk) chk.checked = true;
    if (fgt) fgt.classList.remove('hide');
  } else {
    if (fgt) fgt.classList.add('hide');
  }
}

function renderBearMe(plan){
  const box = $('bearMe'); clear(box);
  const name = load('haz_find'), m = name ? byName(name) : null;
  if (!m){ box.appendChild(el('div',{cls:'note',style:'margin-bottom:10px'},['Tap ', el('b',{text:'Pick your name'}), ' at the top to see your place.'])); return; }
  const st = bearStats(m), slot = plan.placed[m.name], ses = plan.session[m.name], sl = slot ? slotById(slot) : null;
  const row = st.row;
  const form = () => { $('bearFormBox').open = true; syncBearPinField(); setTimeout(() => $('bearFormBox').scrollIntoView({behavior:'smooth'}), 50); };
  if (!sl){
    const signed = ['14','19','Both'].indexOf(st.pref) >= 0;
    box.appendChild(_sealCardFn(['PLACE','–'], 'blank', signed ? 'No place yet' : 'Not signed up', null, null,
      [ signed ? 'R4/R5 will place you before the hunt.' : 'Pick when you play and add your rally hits.' ], signed ? null : 'Sign up now', form));
    return;
  }
  const rowTxt = ['', 'First row', 'Second row', 'Third row', 'Fourth row', 'Outer row'][sl.ring] || 'Outer row';
  const rk = bearRank(m);
  const score = st.est ? 'No rally hits yet, so your place is a guess.' : 'Rally score ' + fmtDmg(st.score) + (rk ? ', ' + ordinal(rk.pos) + ' of ' + rk.of : '') + '.' + (st.stale ? ' Over a month old: please update.' : '');
  const trapLead = (ses === '19' ? 'Trap 1 · ' + fmtSlot(19) : 'Trap 2 · ' + fmtSlot(14)) + (st.pref === 'Both' ? ' (you said both)' : '');
  const c = _sealCardFn(['PLACE', String(sl.id)], ses === '19' ? '' : 'red', 'You are at place ' + sl.id,
    trapLead, ses === '19' ? 'blue' : 'red',
    [ rowTxt + ' from the trap. ' + score ], 'Show me on the map', () => {
      state.bearFit = false; store('haz_bfit', ''); state.bearSel = sl.id; state.bearView = ses; state.bearJump = ses;
      renderBear(); $('bearMapCard').scrollIntoView({behavior:'smooth'});
    });
  if (row && row.placed && row.placed !== sl.id) c.lastChild.appendChild(el('div',{cls:'ck warn',text:'Move your city from place ' + row.placed + ' to place ' + sl.id + '.'}));
  box.appendChild(c);
}

function renderBearSlot(plan){
  const box = $('bearSlot'); clear(box);
  const id = state.bearSel; if (!id) return;
  const sl = slotById(id), p = plan.taken[id]; if (!sl) return;
  const c = el('div',{cls:'card',style:'margin:10px 0 0;background:var(--panel2)'},[
    el('div',{cls:'who'},[ el('b',{text:'Place #' + id + ' · Ring ' + sl.ring + ' · ' + (sl.zone === 'both' ? 'middle' : sl.zone === 't1' ? 'Trap 1 side' : 'Trap 2 side')}), el('button',{type:'button',cls:'link',text:'Close',onclick(){ state.bearSel = 0; renderBear(); }}) ]),
    p ? el('div',{cls:'small',style:'margin-top:6px',text: p.m.name + ' · ' + bearPrefLabel(p.pref) + (p.pref === 'Both' ? ' → ' + plan.session[p.m.name] + ':00' : '') + ' · ' + (p.est?'~':'') + fmtDmg(p.score) + (p.tg ? ' · TG' + p.tg : '') + (p.row && p.row.pin === id ? ' · 📌 pinned' : '')}) : el('div',{cls:'small muted',style:'margin-top:6px',text:'Free place.'})
  ]);
  if (state.admPass !== null){
    const sel = el('select',{cls:'pin'}); sel.appendChild(el('option',{value:'',text:'Pin a player here…'}));
    plan.playing.slice().sort((a,b) => a.m.name.localeCompare(b.m.name)).forEach(x => sel.appendChild(el('option',{value:x.m.name,text:x.m.name + ' (' + x.pref + ')'})));
    c.appendChild(el('div',{cls:'row',style:'margin-top:6px'},[ sel,
      el('button',{type:'button',cls:'link small',text:'Pin',onclick(){ if (!sel.value) return toast('Pick a player', true); run(admin('bearSet',{name:sel.value, slot:id}), sel.value + ' pinned to #' + id); }}),
      p && p.row && p.row.pin === id ? el('button',{type:'button',cls:'link small',text:'Unpin',onclick(){ run(admin('bearSet',{name:p.m.name, slot:0}), 'Unpinned'); }}) : null ]));
    if (p) c.appendChild(el('button',{type:'button',cls:'btn ghost',style:'margin-top:8px',text:'Move or swap ' + p.m.name,onclick(){ state.bearSwapFrom = id; state.bearSel = 0; renderBear(); $('bearMapCard').scrollIntoView({behavior:'smooth', block:'start'}); }}));
  }
  box.appendChild(c);
}

function renderBearLists(plan){
  const box = $('bearLists'); clear(box);
  ['19','14'].forEach(ses => {
    if (state.bearView !== 'all' && state.bearView !== ses) return;
    const ppl = plan.playing.filter(x => plan.session[x.m.name] === ses).sort((a,b) => b.score - a.score);
    const hdr = fmtSlot(Number(ses)) + ' · ' + (ses === '19' ? 'Trap 1' : 'Trap 2');
    const c = el('div',{cls:'card'},[ el('h3',null,[ hdr, el('span',{cls:'muted small',text:' ' + ppl.length + ' players · avg ' + fmtDmg(ppl.length ? plan.sum[ses] / ppl.length : 0)}) ]) ]);
    if (!ppl.length) c.appendChild(el('div',{cls:'empty small',text:'Nobody yet.'}));
    const t = el('table',{cls:'btab'}); t.appendChild(el('tr',null,[el('th',{text:'#'}), el('th',{text:'Player'}), el('th',{text:'Ring'}), el('th',{cls:'n',text:'Rally avg'})]));
    ppl.forEach(x => {
      const id = plan.placed[x.m.name], sl = id ? slotById(id) : null;
      const tr = el('tr',{cls: x.m.name === load('haz_find') ? 'me' : null},[ el('td',{text: id ? String(id) : '—'}), el('td',{text: x.m.name + (x.pref === 'Both' ? ' ⇄' : '') + (x.row && x.row.pin ? ' 📌' : '')}), el('td',{text: sl ? 'R' + sl.ring : '—'}), el('td',{cls:'n' + (x.stale ? ' stale' : ''), text:(x.est?'~':'') + fmtDmg(x.score)}) ]);
      if (id){
        const pickSlot = () => { state.bearSel = id; state.bearJump = ses; renderBear(); $('bearMapCard').scrollIntoView({behavior:'smooth', block:'start'}); };
        tr.style.cursor = 'pointer'; tr.setAttribute('tabindex','0'); tr.setAttribute('role','button'); tr.setAttribute('aria-label', 'Show ' + x.m.name + ' at place ' + id + ' on the map');
        tr.addEventListener('click', pickSlot);
        tr.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); pickSlot(); } });
      }
      t.appendChild(tr);
    });
    if (ppl.length) c.appendChild(t);
    box.appendChild(c);
  });
}

function renderBearRank(plan){
  const box = $('bearRank'); clear(box);
  const withData = plan.all.filter(x => !x.est).sort((a,b) => b.score - a.score);
  box.appendChild(el('h2',null,['Rally damage rating']));
  box.appendChild(el('p',{cls:'muted small',style:'margin:0 0 8px',text: withData.length + ' of ' + state.members.length + ' players have added damage. Average of the 3 best rallies, last 3 entries. Red = older than ' + BEAR_STALE_DAYS + ' days.'}));
  if (!withData.length){ box.appendChild(el('div',{cls:'empty small',text:'No damage added yet. Until then places use an estimate from Mystic Trial (~).'})); return; }
  const t = el('table',{cls:'btab'}); t.appendChild(el('tr',null,[el('th',{text:'#'}), el('th',{text:'Player'}), el('th',{text:'TG'}), el('th',{text:'Plays'}), el('th',{cls:'n',text:'Avg'}), el('th',{cls:'n',text:'Updated'})]));
  withData.forEach((x, i) => {
    const tr = el('tr',{cls: x.m.name === load('haz_find') ? 'me' : null},[ el('td',{text:String(i+1)}), el('td',{text:x.m.name}), el('td',{text: x.tg ? String(x.tg) : '–'}), el('td',{text: x.pref === 'Both' ? 'Both' : x.pref ? x.pref + ':00' : '–'}), el('td',{cls:'n',text:fmtDmg(x.score)}), el('td',{cls:'n' + (x.stale ? ' stale' : ''), text: String(x.updated).slice(5,10) || '–'}) ]);
    if (state.admPass !== null){
      const editRow = () => { state.bearEdit = x.m.name; state.admSec = 'bear'; hooks.showAdmSec(); hooks.setTab('admin'); renderBear(); };
      tr.style.cursor = 'pointer'; tr.setAttribute('tabindex','0'); tr.setAttribute('role','button');
      tr.addEventListener('click', editRow);
      tr.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); editRow(); } });
    }
    t.appendChild(tr);
  });
  box.appendChild(t);
}

export function renderBear(){
  if (!$('tab-bear')) return;
  const plan = bearPlan(), me = load('haz_find');
  const showLoc = hasLocalOffset();
  const ch = $('bearChips'); clear(ch); ch.className = 'legions bses';
  [['14','14:00','Trap 2','red',14],['19','19:00','Trap 1','blue',19],['all','Both traps','whole map','',0]].forEach(o => {
    const n = o[0] === 'all' ? plan.playing.length : plan.cnt[o[0]];
    ch.appendChild(el('button',{type:'button',cls:'legion ' + o[3] + (state.bearView === o[0] ? ' on' : ''), onclick(){ state.bearView = o[0]; state.bearJump = o[0]; renderBear(); }},[
      el('b',{text:o[1]}),
      showLoc && o[4] ? el('small',{text: utcToLocal(o[4]) + ' yours'}) : null,
      el('span',{text:o[2] + ', ' + n})
    ]));
  });
  const sb = $('bearSwapBar'); clear(sb); sb.classList.toggle('hide', !state.bearSwapFrom || state.admPass === null);
  if (state.bearSwapFrom && state.admPass !== null){
    const fp = plan.taken[state.bearSwapFrom];
    sb.appendChild(el('span',{text: 'Tap the new place for ' + (fp ? fp.m.name : '?') + ' (now #' + state.bearSwapFrom + '). A free place moves them, a taken place swaps the two players.'}));
    sb.appendChild(el('button',{type:'button',cls:'btn ghost',style:'width:auto;margin:0;min-height:40px;padding:6px 14px;flex:none',text:'Cancel',onclick(){ state.bearSwapFrom = 0; renderBear(); }}));
  }
  const mapBox = $('bearMap'), keep = mapBox.scrollLeft;
  mapBox.classList.toggle('fit', !!state.bearFit);
  $('bearFitBtn').textContent = state.bearFit ? 'Show 1:1 (zoom in)' : 'Show whole map';
  if ($('bearMobTip')) $('bearMobTip').textContent = state.bearFit ? 'Tap "Show 1:1" to read the names.' : 'Drag to see the whole map.';
  mapBox.innerHTML = bearMapSvg(plan, me);
  const trapX = n => { const t = BEAR_GRID.traps.filter(t => t.n === n)[0]; return (t.c - BEAR_GRID.cols[0] + t.w/2) * 30 * (mapBox.scrollWidth / ((BEAR_GRID.cols[1]-BEAR_GRID.cols[0]+1)*30)); };
  const mySl = me && plan.placed[me] ? slotById(plan.placed[me]) : null;
  if (state.bearJump || !state.bearScrolled){
    const j = state.bearJump || (mySl ? (plan.session[me] === '19' ? '19' : '14') : 'all');
    mapBox.scrollLeft = j === 'all' ? (mapBox.scrollWidth - mapBox.clientWidth) / 2 : trapX(j === '19' ? 1 : 2) - mapBox.clientWidth / 2;
    state.bearJump = null; state.bearScrolled = true;
  } else mapBox.scrollLeft = keep;

  renderBearSlot(plan); renderBearMe(plan); renderBearLists(plan); renderBearRank(plan);
  if (_renderPickerFn) renderBearAdmin(plan, _renderPickerFn);

  // Form defaults (preserve active user edits during SWR refresh)
  if (!state.bfInit){ state.bfInit = true; if (me) $('bfName').value = me; }
  const fm = byName($('bfName').value.trim());
  const fmKey = fm ? fm.name : '';
  if (state.bfFor !== fmKey){
    state.bfFor = fmKey;
    state.bfPref = fm ? (bearStats(fm).pref || '') : null;
    if ($('bfTg')) $('bfTg').value = fm && bearStats(fm).tg ? String(bearStats(fm).tg) : '';
  } else if (fm && !$('bearFormBox').open && !isEditing($('bearFormBox'))){
    state.bfPref = bearStats(fm).pref || '';
    if ($('bfTg')) $('bfTg').value = bearStats(fm).tg ? String(bearStats(fm).tg) : '';
  }
  const fp = $('bfPref'); clear(fp);
  fp.appendChild(seg([{v:'14',t:'14:00',c:'c14'},{v:'19',t:'19:00',c:'c19'},{v:'Both',t:'Both',c:'cboth'},{v:'No',t:'Not playing',c:''}], state.bfPref || '', v => { state.bfPref = v; renderBear(); }));
  if (!isEditing($('bearFormBox'))) syncBearPinField();
}

function bearPinLocal(m, slot){
  const b = state.bear || (state.bear = []); let r = bearRow(m);
  b.forEach(x => { if (x !== r && x.pin === slot) x.pin = 0; });
  if (!r){ r = {gid: m.gid || '', name: m.name, pref: '', tg: 0, pin: 0, placed: 0, updated: '', d: []}; b.push(r); }
  r.pin = slot;
}

function bearSwapTo(to){
  const from = state.bearSwapFrom, plan = bearPlan(), a = plan.taken[from], b = plan.taken[to];
  if (to === from){ state.bearSwapFrom = 0; renderBear(); return; }
  if (!a){ state.bearSwapFrom = 0; renderBear(); return toast('That place is empty now', true); }
  const pins = [{name: a.m.name, slot: to}];
  if (b) pins.push({name: b.m.name, slot: from});
  pins.forEach(pn => bearPinLocal(byName(pn.name), pn.slot));
  state.bearSwapFrom = 0; state.bearSel = to; renderBear();
  admin('bearSwap',{pins}).then(() => toast(b ? a.m.name + ' and ' + b.m.name + ' swapped ✓' : a.m.name + ' moved to #' + to + ' ✓'))
    .catch(e => { toast((e && e.message) || 'Error', true); refresh().catch(() => {}); });
}

export function initBearEvents(){
  $('bearMap').addEventListener('click', e => {
    const g = e.target.closest && e.target.closest('[data-slot]'); if (!g) return;
    const id = Number(g.getAttribute('data-slot'));
    if (state.bearSwapFrom && state.admPass !== null){ bearSwapTo(id); return; }
    state.bearSel = id; renderBear();
  });
  $('bearPngBtn').addEventListener('click', () => exportBearPng(bearPlan()));
  $('bfName').addEventListener('change', () => {
    state.bfFor = null;
    state.bfPref = null;
    $('bfPin').value = '';
    if ($('bfTg')) $('bfTg').value = '';
    syncBearPinField();
    renderBear();
  });
  $('bfName').addEventListener('input', function(){
    const v = this.value;
    if (byName(v.trim())){
      clear($('bfList'));
      state.bfFor = null; state.bfPref = null;
      $('bfPin').value = '';
      if ($('bfTg')) $('bfTg').value = '';
      syncBearPinField();
      renderBear();
      return;
    }
    if (_renderPickerFn) _renderPickerFn($('bfList'), v, m => {
      $('bfName').value = m.name; clear($('bfList'));
      state.bfFor = null; state.bfPref = null;
      $('bfPin').value = '';
      if ($('bfTg')) $('bfTg').value = '';
      syncBearPinField(); renderBear();
      if (!$('bfPin').value) $('bfPin').focus();
    });
  });
  $('bfForgetPin').addEventListener('click', () => {
    clearPin(); $('bfPin').value = ''; if ($('kfPin')) $('kfPin').value = '';
    if ($('bfRememberPin')) $('bfRememberPin').checked = false;
    if ($('kfRememberPin')) $('kfRememberPin').checked = false;
    syncBearPinField();
    toast('Saved PIN removed from this device');
  });
  $('bearFitBtn').addEventListener('click', () => {
    state.bearFit = !state.bearFit;
    store('haz_bfit', state.bearFit ? '1' : '');
    state.bearJump = state.bearSel ? null : 'all';
    renderBear();
  });
  [1,2,3,4,5].forEach(i => $('bfD'+i).addEventListener('input', () => {
    let bad = 0; const got = [];
    [1,2,3,4,5].forEach(j => { const v = $('bfD'+j).value; if (!v.trim()) return; const n = parseDmg(v); if (isNaN(n) || n < 1e6 || n > 2e10){ if (!bad) bad = j; } else got.push(fmtDmg(n)); });
    const h = $('bfDHint');
    if (bad){ h.textContent = "Can't read rally " + bad + ". Type it like 5.4B, 750M or 5,400,000,000."; h.style.color = 'var(--no)'; }
    else { h.textContent = got.length ? 'Read as: ' + got.join(', ') : 'Type 5.4B, 750M, or the full number 5,400,000,000.'; h.style.color = ''; }
  }));
  $('bfSave').addEventListener('click', function(){
    const b = this, name = $('bfName').value.trim();
    const m = byName(name) || state.members.filter(x => norm(x.name).trim() === norm(name).trim())[0];
    if (!m) return toast('Player not found. Check your name.', true);
    const adm = isAdm(), pin = $('bfPin').value.trim();
    if (!adm && !/^\d{4}$/.test(pin)) return toast('PIN must be 4 digits', true);
    let dm = [1,2,3,4,5].map(i => parseDmg($('bfD'+i).value));
    if (dm.some(x => isNaN(x))) return toast('Damage: use numbers like 750M or 1.2B', true);
    dm = dm.filter(x => x > 0);
    const st = bearStats(m);
    if (st.entries && dm.some(x => x > st.score * 5) && !confirm('One number is much bigger than your usual damage. Is it correct?')) return;
    if (!state.bfPref) return toast('Pick when you play', true);
    const remember = !!($('bfRememberPin') && $('bfRememberPin').checked);
    b.disabled = true;
    const body = {action:'bear', name:m.name, pref:state.bfPref, tg:$('bfTg').value, dmg:dm};
    Object.assign(body, adm ? Object.assign({adm: true}, admCred()) : {pin});
    apiPost(body).then(r => {
      b.disabled = false; if (!r.ok) throw new Error(r.error);
      setData(r.data);
      const updatedM = byName(m.name) || m;
      if (!adm){
        // R4/R5 saving for someone else must not change "me" or the saved PIN on this device
        saveMe(updatedM);
        if (remember) savePin(updatedM, pin); else { clearPin(); $('bfPin').value = ''; }
      }
      [1,2,3,4,5].forEach(i => { $('bfD'+i).value = ''; });
      hooks.renderAll();
      toast(adm ? 'Saved for ' + m.name + ' ✓' : r.created ? 'Saved ✓ Your PIN is set — remember it' : 'Saved ✓');
    }).catch(e => {
      b.disabled = false;
      const msg = (e && e.message) || 'Error';
      if (!adm && /pin/i.test(msg) && hasSavedPinFor(m)){ clearPin(); $('bfPin').value = ''; syncBearPinField(); }
      toast(msg, true);
    });
  });
}
