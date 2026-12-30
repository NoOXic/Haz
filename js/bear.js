import { BEAR_GRID, BEAR_STALE_DAYS } from './data.js';
import {
  state, hooks, $, el, clear, isEditing, fmtDmg, parseDmg, norm, ordinal, daysAgo,
  store, load, toast, copyText, seg, rrect, isDark, hasLocalOffset, utcToLocal, fmtSlot
} from './state.js';
import { apiPost, setData, byName, refresh, admin, run, isAdm, admCred, postDiscord } from './api.js';
import { foldName, matchMemberName } from './paste.js';

export function parseBearRallies(raw){
  const s = String(raw == null ? '' : raw)
    .replace(/[;\t/|]+/g, ' ')
    .replace(/([kmbKMB]),+/g, '$1 ')
    .replace(/,(?=\s|$)/g, ' ')
    .trim();
  if (!s) return { rallies: [], avg: 0, bad: null, tooMany: false };
  const parts = [];
  s.split(/\s+/).forEach(tok => {
    if (!tok) return;
    if (tok.indexOf(',') >= 0){
      const probe = parseDmg(tok);
      if (isNaN(probe) || probe < 1e6 || probe > 2e10){
        tok.split(',').forEach(sub => { if (sub.trim()) parts.push(sub.trim()); });
        return;
      }
    }
    parts.push(tok);
  });
  const rallies = [];
  for (let i = 0; i < parts.length; i++){
    const n = parseDmg(parts[i]);
    if (isNaN(n) || n < 1e6 || n > 2e10) return { rallies, avg: 0, bad: parts[i], tooMany: false };
    rallies.push(n);
  }
  if (rallies.length > 5) return { rallies, avg: 0, bad: 'Max 5 rallies (got ' + rallies.length + ')', tooMany: true };
  const top = rallies.slice().sort((a, b) => b - a).slice(0, 3);
  const avg = top.length ? Math.round(top.reduce((a, b) => a + b, 0) / top.length) : 0;
  return { rallies, avg, bad: null, tooMany: false };
}

function isSameAsLatestBear(m, rallies){
  const r = bearRow(m);
  if (!r || !r.d || !r.d.length || !rallies.length) return false;
  const latest = String(r.d[0] || '');
  const parts = latest.split('|');
  if (parts.length < 2) return false;
  const today = new Date().toISOString().slice(0, 10);
  return parts[0] === today && parts[1] === rallies.join(',');
}

export function parseBearBatchText(raw, members){
  const ms = members || state.members || [];
  const lines = String(raw || '').split(/\r?\n/);
  const matched = [], unmatched = [], errors = [], seen = {};
  const looksExplicitDmg = t => /[kmbKMB](?:,|$)|[.,]\d/.test(t.replace(/,+$/, ''));
  const looksNumTok = t => /^[0-9.,]+[kmbKMB]?(?:,[0-9.,]+[kmbKMB]?)*$/.test(t.replace(/,+$/, ''));

  lines.forEach(rawLine => {
    let line = rawLine.trim();
    if (!line) return;
    line = line.replace(/^[\s\-*•◦▪▫►▸✅✓✔☑☐⭕🟢🟡🔵🔴★☆🔥⚔️🛡️]+/u, '');
    line = line.replace(/^\d+\s*[.)\-]\s*/, '');
    line = line.replace(/^@+/, '');
    line = line.replace(/^[\[\(【]\s*haz\s*[\]\)】]\s*/i, '');
    line = line.trim();
    if (!line) return;

    let namePart = '', dmgPart = '';
    const sep = line.match(/^(.+?)(?:\s*[:=\t]\s*|\s+[—–-]\s+)(.+)$/);
    if (sep && /^[0-9]/.test(sep[2].trim())){
      namePart = sep[1].trim();
      dmgPart = sep[2].trim();
    } else {
      const parts = line.split(/\s+/);
      let splitAt = -1;
      // 1. Prefer first token with explicit K/M/B suffix or decimal/thousands when tail is damage-like
      for (let k = 1; k < parts.length; k++){
        if (looksExplicitDmg(parts[k]) && parts.slice(k).every(looksNumTok)){
          splitAt = k; break;
        }
      }
      // 2. Fallback for bare numbers (e.g. "Beat 69 884 874 850"):
      //    first prefer exact/key match (longest prefix so "Beat 69" keeps "69"), then fuzzy shortest-first so rallies aren't swallowed
      if (splitAt < 0){
        const keyOf = s => foldName(s).replace(/[^a-z0-9]/g, '');
        const isExactKey = (pref, m) => {
          const hit = matchMemberName(pref, ms);
          if (!hit || hit.m !== m) return false;
          if (hit.exact) return true;
          const a = keyOf(pref), b = keyOf(m.name);
          return a.length > 0 && a === b;
        };
        for (let k = parts.length - 1; k >= 1; k--){
          if (!parts.slice(k).every(looksNumTok)) break;
          const pref = parts.slice(0, k).join(' ');
          const hit = matchMemberName(pref, ms);
          if (hit && isExactKey(pref, hit.m)){ splitAt = k; break; }
        }
        if (splitAt < 0){
          for (let k = 1; k < parts.length; k++){
            if (!parts.slice(k).every(looksNumTok)) continue;
            if (matchMemberName(parts.slice(0, k).join(' '), ms)){ splitAt = k; break; }
          }
        }
      }
      if (splitAt > 0){
        namePart = parts.slice(0, splitAt).join(' ').trim();
        dmgPart = parts.slice(splitAt).join(' ').trim();
      } else {
        unmatched.push(line);
        return;
      }
    }

    const hit = matchMemberName(namePart, ms);
    if (!hit){ unmatched.push(namePart); return; }
    const parsed = parseBearRallies(dmgPart);
    if (parsed.bad || !parsed.rallies.length){
      errors.push({ line, name: hit.m.name, msg: parsed.bad ? 'Bad damage "' + parsed.bad + '"' : 'No rally damage found' });
      return;
    }
    if (seen[hit.m.name]){
      errors.push({ line, name: hit.m.name, msg: 'Duplicate player in list' });
      return;
    }
    seen[hit.m.name] = 1;
    matched.push({
      raw: namePart,
      m: hit.m,
      exact: hit.exact,
      rallies: parsed.rallies,
      avg: parsed.avg,
      dup: isSameAsLatestBear(hit.m, parsed.rallies)
    });
  });

  return { matched, unmatched, errors };
}

export async function saveBearBatch(entries, onProgress){
  try {
    const r = await admin('bearBatch', { entries });
    return { ok: true, saved: r.saved != null ? r.saved : entries.length, skipped: r.skipped || 0, fallback: false };
  } catch (e){
    if (!/Unknown tool/i.test((e && e.message) || '')) throw e;
    // Graceful fallback if Code.gs has not been redeployed with bearBatch yet
    let lastData = null;
    for (let i = 0; i < entries.length; i++){
      if (onProgress) onProgress(i + 1, entries.length);
      const r = await apiPost(Object.assign({ action: 'admin', op: 'bearSet' }, admCred(), {
        name: entries[i].name,
        dmg: entries[i].dmg
      }));
      if (!r || !r.ok) throw new Error((r && r.error) || ('Failed saving ' + entries[i].name));
      lastData = r.data;
    }
    if (lastData){ setData(lastData); hooks.renderAll(); }
    return { ok: true, saved: entries.length, skipped: 0, fallback: true };
  }
}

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
  const out = {row:r, pref: r ? r.pref : '', tg: r ? r.tg : 0, score: 0, entries: 0, rallies: 0, updated: r ? r.updated : '', est: false, trend: null};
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
    if (sums.length >= 2 && sums[1] > 0){
      out.trend = Math.round(((sums[0] - sums[1]) / sums[1]) * 100);
    }
  }
  out.stale = out.entries > 0 && daysAgo(out.updated) > BEAR_STALE_DAYS;
  return out;
}

function bearTrendTxt(st){
  if (!st || st.trend == null) return '';
  if (st.trend > 0) return '↑ +' + st.trend + '%';
  if (st.trend < 0) return '↓ ' + st.trend + '%';
  return '→ 0%';
}

function bearTrendNode(st){
  const txt = bearTrendTxt(st);
  if (!txt) return null;
  const col = st.trend > 0 ? 'var(--yes)' : (st.trend < 0 ? 'var(--no)' : 'var(--muted)');
  return el('span',{style:'margin-left:5px;font-weight:700;font-size:12px;color:' + col,text:txt});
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
  playing.forEach(x => { const p = x.row && x.row.pin; if (p && slotById(p) && !taken[p]){ taken[p] = x; placed[x.m.name] = p; } });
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
export function exportBearPng(plan, onReady){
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

  const fname = 'HAZ_BearHunt_' + today + '.png';
  if (onReady){ onReady(cv, fname); return; }
  cv.toBlob(blob => {
    if (!blob){ toast('Could not build PNG image', true); return; }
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
    lines.push('', 'Send a screenshot of your best rallies to R4/R5 on Discord. Your place: ' + url);
  } else if (kind === 'session'){
    lines.push('**[HAZ] Bear Hunt — Session Not Set (14:00 / 19:00 / Both)**');
    if (noPref.length) lines.push('', 'Not set yet (' + noPref.length + '):', noPref.join(', '));
    else lines.push('Everyone has already set their Bear Hunt session! ✓');
    lines.push('', 'Tell R4/R5 on Discord when you play (14:00, 19:00 or both). Plan: ' + url);
  } else {
    lines.push('**[HAZ] Bear Hunt Reminders**');
    if (noPref.length) lines.push('', 'Session not set (' + noPref.length + '): ' + noPref.join(', '));
    if (noDmg.length) lines.push('', 'Missing rally damage (' + noDmg.length + '): ' + noDmg.join(', '));
    if (stale.length) lines.push('', 'Damage older than ' + BEAR_STALE_DAYS + 'd (' + stale.length + '): ' + stale.join(', '));
    if (!noPref.length && !noDmg.length && !stale.length) lines.push('All caught up! ✓');
    lines.push('', 'Send updates to R4/R5 on Discord. Bear places: ' + url);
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

function closeBearInline(){
  state.bearDmgOpen = null;
  if (state.bearEditQ){
    state.bearListQ = '';
    state.bearEditQ = false;
  }
}

function bearDmgBox(m){
  const st = bearStats(m);
  const box = el('div',{cls:'dmgbox'}), ds = [], dw = el('div',{cls:'bdmg'});
  const ord = ['1st','2nd','3rd','4th','5th'];
  for (let i = 0; i < 5; i++){
    const d = el('input',{type:'text',inputmode:'decimal',autocomplete:'off',placeholder: ord[i], 'aria-label': ord[i] + ' rally damage'});
    ds.push(d); dw.appendChild(d);
  }
  const tgInp = el('input',{type:'number',inputmode:'numeric',min:'0',max:'8',value: st.tg ? String(st.tg) : '',placeholder:'0–8','aria-label':'True Gold for ' + m.name});
  const hint = el('div',{cls:'small muted',style:'margin:6px 0 0',text:'Add rallies from ' + m.name + "'s Bear report: 5.4B, 750M or 5,400,000,000."});
  const read = () => {
    let bad = 0; const got = [];
    ds.forEach((x, j) => { const v = x.value; if (!v.trim()) return; const n = parseDmg(v); if (isNaN(n) || n < 1e6 || n > 2e10){ if (!bad) bad = j + 1; } else got.push(n); });
    return {bad, got};
  };
  ds.forEach(x => x.addEventListener('input', () => {
    const r = read();
    hint.textContent = r.bad ? "Can't read rally " + r.bad + '. Type it like 5.4B or 750M.' : r.got.length ? 'Read as: ' + r.got.map(fmtDmg).join(', ') : 'Add rallies from ' + m.name + "'s Bear report: 5.4B, 750M or 5,400,000,000.";
    hint.style.color = r.bad ? 'var(--no)' : '';
  }));
  const save = el('button',{type:'button',cls:'btn',style:'margin-top:8px',text:'Save ' + m.name,onclick(){
    const r = read();
    if (r.bad) return toast("Can't read rally " + r.bad, true);
    const tgVal = tgInp.value.trim();
    const tgChanged = tgVal !== (st.tg ? String(st.tg) : '');
    if (!r.got.length && !tgChanged) return toast('Enter rally damage or change True Gold', true);
    save.disabled = true;
    const payload = { name: m.name, tg: tgVal };
    if (r.got.length) payload.dmg = r.got;
    admin('bearSet', payload).then(() => {
      save.disabled = false;
      ds.forEach(x => { x.value = ''; });
      closeBearInline();
      toast('Saved for ' + m.name + ' ✓');
      renderBear();
    }).catch(e => { save.disabled = false; toast((e && e.message) || 'Error', true); });
  }});
  box.appendChild(el('div',{cls:'small muted',style:'margin-bottom:6px'},[
    'Score ' + (st.est ? '~' : '') + fmtDmg(st.score) + (st.entries ? ' · ' + st.entries + ' entries · ' + st.updated : ' · no data'),
    bearTrendNode(st)
  ]));
  box.appendChild(el('div',{cls:'row',style:'padding:0 0 8px;border:0'},[
    el('label',{cls:'lbl',text:'True Gold (TG)'}),
    el('div',{style:'width:96px;flex:none'},[tgInp])
  ]));
  box.appendChild(dw);
  box.appendChild(hint);
  box.appendChild(save);
  if (st.entries){
    const clrBtn = el('button',{type:'button',cls:'btn danger',style:'margin-top:8px',text:'Delete all damage data'});
    clrBtn.addEventListener('click', () => {
      if (confirm('Delete damage data of ' + m.name + '?')) run(admin('bearSet',{name:m.name, clearDmg:true}).then(() => { closeBearInline(); }), 'Damage deleted');
    });
    box.appendChild(clrBtn);
  }
  return box;
}

function bearWhoCard(plan){
  if (state.bearEdit){
    state.bearDmgOpen = state.bearEdit;
    state.bearListF = 'all';
    state.bearListQ = state.bearEdit;
    state.bearEditQ = true;
    state.bearEdit = null;
  }
  const c = el('div',{cls:'card bear-who'},[
    el('h2',{text:'Who plays & damage'}),
    el('p',{cls:'muted small',style:'margin:0 0 8px',text:'Set session in 1 tap. Tap "Edit" on any player for TG, rally damage, or clearing old hits.'})
  ]);
  const q = el('input',{type:'search',placeholder:'Filter by name…',autocomplete:'off',value: state.bearListQ || ''});
  const chips = el('div',{cls:'chips chips-wrap',style:'margin:8px 0'}), list = el('div',{cls:'list',style:'max-height:520px'});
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
      const info = (sl ? '#' + id + ' R' + sl.ring + ', ' : '') + (st.tg ? 'TG' + st.tg + ' · ' : '') + (st.entries ? fmtDmg(st.score) + (st.updated ? ' (' + String(st.updated).slice(5,10) + ')' : '') : 'no damage yet');
      const open = state.bearDmgOpen === m.name;
      list.appendChild(el('div',{cls:'brow'},[
        el('div',{style:'min-width:0;flex:1'},[ el('div',{cls:'nm',style:'font-weight:700'},[ m.name, bearTrendNode(st) ]), el('div',{cls:'small muted'},[ info + ' ', el('button',{type:'button',cls:'link small',style:'padding:0',text: open ? 'Close' : 'Edit',onclick(){
          if (open){ closeBearInline(); q.value = state.bearListQ || ''; }
          else state.bearDmgOpen = m.name;
          draw();
        }}) ]) ]),
        seg([{v:'14',t:'14',c:'c14'},{v:'19',t:'19',c:'c19'},{v:'Both',t:'Both',c:'cboth'},{v:'No',t:'No',c:''}], pf, v => {
          bearSetPrefLocal(m, v); renderBear();
          admin('bearSet',{name:m.name, pref:v}).catch(e => { toast((e && e.message) || 'Error', true); refresh().catch(() => {}); });
        })
      ]));
      if (open) list.appendChild(bearDmgBox(m));
    });
  };
  q.addEventListener('input', () => { state.bearListQ = q.value; state.bearEditQ = false; draw(); list.scrollTop = 0; });
  list.addEventListener('scroll', () => { state.bearListScroll = list.scrollTop; });
  c.appendChild(q); c.appendChild(chips); c.appendChild(list);
  draw();
  setTimeout(() => { list.scrollTop = state.bearListScroll || 0; }, 0);
  return c;
}

function bearQuickCard(){
  if (!state.bearQuickDraft || typeof state.bearQuickDraft !== 'object') state.bearQuickDraft = {};
  const draftCount = Object.keys(state.bearQuickDraft).filter(k => String(state.bearQuickDraft[k] || '').trim()).length;
  const det = el('details', { cls: 'bq-det', open: state.bearQuickOpen ? '' : null });
  const sum = el('summary', { text: 'Quick damage entry' + (draftCount ? ' (' + draftCount + ' draft)' : '') });
  det.appendChild(sum);
  det.addEventListener('toggle', () => { state.bearQuickOpen = !!det.open; });

  const body = el('div', { style: 'margin-top:10px' });
  const drawBody = () => {
    clear(body);
    const mode = state.bearQuickTab === 'paste' ? 'paste' : 'table';
    body.appendChild(seg([{ v: 'table', t: 'Table', c: '' }, { v: 'paste', t: 'Paste list', c: '' }], mode, v => {
      if (!v) return;
      state.bearQuickTab = v;
      drawBody();
    }));

    if (mode === 'table'){
      body.appendChild(el('p', { cls: 'small muted', style: 'margin:8px 0 6px', text: 'Enter 1–5 rallies per player (e.g. 884M 874M 850M). Top 3 rallies are averaged automatically.' }));
      const chips = el('div', { cls: 'chips chips-wrap', style: 'margin:6px 0' });
      const q = el('input', { type: 'search', placeholder: 'Filter by name…', autocomplete: 'off', value: state.bearQuickQ || '' });
      const list = el('div', { cls: 'list', style: 'max-height:420px;margin-top:6px' });
      const foot = el('div', { style: 'margin-top:10px' });
      const statLine = el('div', { cls: 'small muted', style: 'margin-bottom:6px' });
      const saveBtn = el('button', { type: 'button', cls: 'btn', text: 'Save all' });
      const clrBtn = el('button', { type: 'button', cls: 'btn ghost', text: 'Clear drafts' });

      const prefOf = m => { const st = bearStats(m); return ['14', '19', 'Both', 'No'].indexOf(st.pref) >= 0 ? st.pref : ''; };
      const inSes = (m, ses) => {
        const pf = prefOf(m);
        if (ses === '14') return pf === '14' || pf === 'Both';
        if (ses === '19') return pf === '19' || pf === 'Both';
        if (ses === 'play') return pf === '14' || pf === '19' || pf === 'Both';
        return true;
      };
      const sesOpts = [['14', '14:00'], ['19', '19:00'], ['play', 'All playing'], ['all', 'Everyone']];

      const collectDrafts = () => {
        const ready = [], dups = [], errs = [];
        Object.keys(state.bearQuickDraft).forEach(nm => {
          const raw = String(state.bearQuickDraft[nm] || '').trim();
          if (!raw) return;
          const m = byName(nm);
          if (!m) return;
          const p = parseBearRallies(raw);
          if (p.bad || !p.rallies.length){ errs.push({ m, msg: p.bad || 'invalid' }); return; }
          if (isSameAsLatestBear(m, p.rallies)){ dups.push({ m, p }); return; }
          ready.push({ m, p });
        });
        return { ready, dups, errs };
      };

      const updateFooter = () => {
        const { ready, dups, errs } = collectDrafts();
        const total = ready.length + dups.length + errs.length;
        sum.textContent = 'Quick damage entry' + (total ? ' (' + total + ' draft)' : '');
        const bits = [];
        if (ready.length) bits.push(ready.length + ' ready to save');
        if (dups.length) bits.push(dups.length + ' already saved today');
        if (errs.length) bits.push(errs.length + ' error' + (errs.length > 1 ? 's' : '') + ' (' + errs[0].m.name + ')');
        statLine.textContent = bits.length ? bits.join(' · ') : 'Type rally numbers for any players, then tap Save all.';
        statLine.className = errs.length ? 'small bq-err' : 'small muted';
        saveBtn.textContent = ready.length ? 'Save all (' + ready.length + ')' : 'Save all';
        saveBtn.disabled = !ready.length || errs.length > 0;
        clrBtn.disabled = total === 0;
      };

      const paintStatus = (node, m, raw) => {
        const t = String(raw || '').trim();
        if (!t){ node.className = 'bq-st muted'; node.textContent = ''; return; }
        const p = parseBearRallies(t);
        if (p.bad){ node.className = 'bq-st bad'; node.textContent = '✗ ' + p.bad; return; }
        if (isSameAsLatestBear(m, p.rallies)){ node.className = 'bq-st muted'; node.textContent = '= saved today'; return; }
        node.className = 'bq-st ok';
        node.textContent = '✓ ' + p.rallies.length + '→' + fmtDmg(p.avg);
      };

      const drawList = () => {
        clear(chips); clear(list);
        const ses = state.bearQuickSes || '14';
        sesOpts.forEach(x => {
          const cnt = state.members.filter(m => inSes(m, x[0])).length;
          chips.appendChild(el('button', {
            type: 'button',
            cls: 'chip' + (ses === x[0] ? ' on' : ''),
            onclick(){ state.bearQuickSes = x[0]; drawList(); }
          }, [ x[1], el('span', { cls: 'n', text: String(cnt) }) ]));
        });
        const qq = norm(state.bearQuickQ || '').trim();
        const ms = state.members
          .filter(m => inSes(m, ses) && (!qq || norm(m.name).indexOf(qq) >= 0))
          .sort((a, b) => bearStats(b).score - bearStats(a).score || a.name.localeCompare(b.name));
        if (!ms.length) list.appendChild(el('div', { cls: 'empty small', text: 'No players in this filter.' }));
        ms.forEach(m => {
          const st = bearStats(m);
          const curVal = state.bearQuickDraft[m.name] || '';
          const stNode = el('span', { cls: 'bq-st muted' });
          paintStatus(stNode, m, curVal);
          const inp = el('input', {
            type: 'text',
            cls: 'bq-inp',
            placeholder: 'e.g. 1.2B 1.1B 980M',
            autocomplete: 'off',
            spellcheck: 'false',
            'aria-label': 'Rally damage for ' + m.name,
            value: curVal
          });
          inp.addEventListener('input', () => {
            if (inp.value.trim()) state.bearQuickDraft[m.name] = inp.value;
            else delete state.bearQuickDraft[m.name];
            paintStatus(stNode, m, inp.value);
            updateFooter();
          });
          list.appendChild(el('div', { cls: 'bq-row' }, [
            el('div', { cls: 'bq-top' }, [
              el('span', { cls: 'nm', text: m.name + (st.entries ? ' · ' + fmtDmg(st.score) : '') }),
              stNode
            ]),
            inp
          ]));
        });
        updateFooter();
      };

      q.addEventListener('input', () => { state.bearQuickQ = q.value; drawList(); });
      clrBtn.addEventListener('click', () => { state.bearQuickDraft = {}; drawList(); });
      saveBtn.addEventListener('click', () => {
        const { ready, errs } = collectDrafts();
        if (errs.length) return toast('Fix errors first (' + errs[0].m.name + ')', true);
        if (!ready.length) return;
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving ' + ready.length + '…';
        if (document.activeElement && det.contains(document.activeElement) && typeof document.activeElement.blur === 'function') document.activeElement.blur();
        const payload = ready.map(x => ({ name: x.m.name, dmg: x.p.rallies }));
        saveBearBatch(payload, (done, tot) => { saveBtn.textContent = 'Saving ' + done + '/' + tot + '…'; }).then(r => {
          ready.forEach(x => { delete state.bearQuickDraft[x.m.name]; });
          toast('Bear damage saved ✓ ' + r.saved + ' updated' + (r.skipped ? ' · ' + r.skipped + ' unchanged' : ''));
          renderBear();
        }).catch(e => {
          toast((e && e.message) || 'Error saving Bear damage', true);
          updateFooter();
        });
      });

      foot.appendChild(statLine);
      foot.appendChild(el('div', { cls: 'btns' }, [ saveBtn, clrBtn ]));
      body.appendChild(chips);
      body.appendChild(q);
      body.appendChild(list);
      body.appendChild(foot);
      drawList();
    } else {
      body.appendChild(el('p', { cls: 'small muted', style: 'margin:8px 0 6px', text: 'One player per line with 1–5 rallies: Name: 1.2B 1.15B 1.1B 980M 950M (spaces/commas work; handles [HAZ], @mentions, stylized names).' }));
      const ta = el('textarea', {
        rows: '6',
        'aria-label': 'Paste Bear rally damage list',
        placeholder: 'Proto: 1.2B 1.15B 1.1B 980M 950M\nDaenerys: 880M, 850M, 810M\nBeat 69 740M 720M 700M'
      });
      ta.value = state.bearQuickPaste || '';
      const prev = el('div', { style: 'margin-top:8px' });
      const drawPrev = () => {
        clear(prev);
        const raw = ta.value;
        if (!raw.trim()) return;
        const parsed = parseBearBatchText(raw, state.members);
        const toSave = parsed.matched.filter(x => !x.dup);
        const dupCnt = parsed.matched.length - toSave.length;
        const cls = parsed.errors.length ? 'bad' : (parsed.unmatched.length || !toSave.length ? 'warn' : 'ok');
        const bits = [parsed.matched.length + ' matched'];
        if (dupCnt) bits.push(dupCnt + ' already saved today');
        if (parsed.errors.length) bits.push(parsed.errors.length + ' error' + (parsed.errors.length > 1 ? 's' : ''));
        if (parsed.unmatched.length) bits.push(parsed.unmatched.length + ' unmatched');
        prev.appendChild(el('div', { cls: 'ck ' + cls, text: bits.join(' · ') }));

        if (parsed.errors.length){
          const eb = el('div', { cls: 'ck bad' });
          eb.textContent = parsed.errors.slice(0, 6).map(e => e.name + ': ' + e.msg).join(' · ') + (parsed.errors.length > 6 ? ' +' + (parsed.errors.length - 6) : '');
          prev.appendChild(eb);
        }
        if (parsed.unmatched.length){
          prev.appendChild(el('div', { cls: 'ck warn', text: 'Not found (ignored): ' + parsed.unmatched.slice(0, 8).join(', ') + (parsed.unmatched.length > 8 ? ' +' + (parsed.unmatched.length - 8) : '') }));
        }
        if (parsed.matched.length){
          const box = el('div', { cls: 'list', style: 'max-height:220px;margin:6px 0' });
          parsed.matched.forEach(x => {
            const label = x.m.name + (!x.exact ? ' ← ' + x.raw : '');
            const rTxt = x.dup ? 'saved today' : (x.rallies.length + '→' + fmtDmg(x.avg));
            box.appendChild(el('div', { cls: 'bq-prev-row' }, [
              el('span', { cls: 'nm', text: label }),
              el('span', { cls: 'bq-st ' + (x.dup ? 'muted' : 'ok'), text: rTxt })
            ]));
          });
          prev.appendChild(box);
        }

        const saveBtn = el('button', {
          type: 'button',
          cls: 'btn',
          text: toSave.length ? 'Save matched (' + toSave.length + ')' : 'Save matched',
          disabled: (!toSave.length || parsed.errors.length > 0) ? '' : null,
          onclick(){
            if (parsed.errors.length || !toSave.length) return;
            saveBtn.disabled = true;
            saveBtn.textContent = 'Saving ' + toSave.length + '…';
            if (document.activeElement && det.contains(document.activeElement) && typeof document.activeElement.blur === 'function') document.activeElement.blur();
            const payload = toSave.map(x => ({ name: x.m.name, dmg: x.rallies }));
            saveBearBatch(payload, (done, tot) => { saveBtn.textContent = 'Saving ' + done + '/' + tot + '…'; }).then(r => {
              state.bearQuickPaste = '';
              ta.value = '';
              clear(prev);
              toast('Bear damage saved ✓ ' + r.saved + ' updated' + (r.skipped ? ' · ' + r.skipped + ' unchanged' : ''));
              renderBear();
            }).catch(e => {
              toast((e && e.message) || 'Error saving Bear damage', true);
              drawPrev();
            });
          }
        });
        const clrBtn = el('button', { type: 'button', cls: 'btn ghost', text: 'Clear', onclick(){ state.bearQuickPaste = ''; ta.value = ''; clear(prev); } });
        prev.appendChild(el('div', { cls: 'btns', style: 'margin-top:8px' }, [ saveBtn, clrBtn ]));
      };
      ta.addEventListener('input', () => { state.bearQuickPaste = ta.value; drawPrev(); });
      body.appendChild(ta);
      body.appendChild(prev);
      drawPrev();
    }
  };
  drawBody();
  det.appendChild(body);
  return el('div', { cls: 'card', id: 'bearQuickCard' }, [ det ]);
}

export function renderBearAdmin(plan){
  const box = $('bearAdmin'); if (!box) return;
  if (isEditing(box)) return; // protect active input during background SWR refresh
  clear(box);
  if (state.admPass === null) return;
  const c = el('div',{cls:'card'},[ el('h2',null,['Bear layout & publish']) ]);
  bearChecks(plan).forEach(x => c.appendChild(el('div',{cls:'ck ' + x[0], text:(x[0]==='ok'?'✓ ':x[0]==='bad'?'✗ ':'• ') + x[1]})));
  const mv = bearMoves(plan);
  if (mv.length){
    const mvDet = el('details',{cls:'more-box'},[
      el('summary',{text:'Moves since last published layout (' + mv.length + ')'})
    ]);
    mv.slice(0,60).forEach(v => mvDet.appendChild(el('div',{cls:'small',style:'padding:3px 0;border-bottom:1px solid var(--line)',text: v.name + ': ' + (v.from ? '#' + v.from : 'new') + ' → #' + v.to})));
    c.appendChild(mvDet);
  } else {
    c.appendChild(el('div',{cls:'small muted',style:'margin-top:8px',text:'Layout matches published places — nobody needs to move.'}));
  }

  const pubBtn = el('button',{type:'button',cls: mv.length ? 'btn' : 'btn ghost',text:'Publish this layout',onclick(){
    const placed = {}; plan.playing.forEach(x => { if (plan.placed[x.m.name]) placed[x.m.name] = plan.placed[x.m.name]; });
    run(admin('bearPublish',{placed}), 'Layout saved ✓ Moves are now counted from this layout');
  }});
  const dcBtn = el('button',{type:'button',cls: mv.length ? 'btn ghost' : 'btn',text:'Post Bear layout to Discord',onclick(){
    exportBearPng(plan, (cv, fname) => postDiscord({
      text: bearDiscordText(plan),
      pngBase64: cv.toDataURL('image/png'),
      filename: fname,
      okMsg: 'Bear layout + PNG posted to Discord ✓'
    }));
  }});
  if (mv.length){ c.appendChild(pubBtn); c.appendChild(dcBtn); }
  else { c.appendChild(dcBtn); c.appendChild(pubBtn); }

  const more = el('details',{cls:'more-box'},[
    el('summary',{text:'More actions (PNG, copy, reminders, pins)'}),
    el('div',{cls:'btns',style:'margin-top:6px'},[
      el('button',{type:'button',cls:'btn ghost',text:'Export PNG',onclick(){ exportBearPng(plan); }}),
      el('button',{type:'button',cls:'btn ghost',text:'Copy places',onclick(){ copyText(bearDiscordText(plan), 'Copied ✓ Paste into Discord'); }}),
      el('button',{type:'button',cls:'btn ghost',text:'Copy reminders: damage',onclick(){ copyText(bearRemindersText(plan, 'damage'), 'Damage reminders copied ✓'); }}),
      el('button',{type:'button',cls:'btn ghost',text:'Copy reminders: no session',onclick(){ copyText(bearRemindersText(plan, 'session'), 'Session reminders copied ✓'); }}),
      el('button',{type:'button',cls:'btn danger',text:'Clear all pins',onclick(){ if (confirm('Remove all pinned places?')) run(admin('bearClearPins'), 'Pins cleared'); }})
    ])
  ]);
  c.appendChild(more);
  c.appendChild(el('p',{cls:'muted small',style:'margin:10px 0 0'},['To pin or swap cities, open the ', el('button',{type:'button',cls:'link',text:'Bear map',onclick(){ hooks.setTab('bear'); }}), ' and tap a place.']));
  box.appendChild(c);
  box.appendChild(bearQuickCard());
  box.appendChild(bearWhoCard(plan));
}

let _sealCardFn = null;
let _renderPickerFn = null;
export function setBearHelpers(sealCardFn, renderPickerFn){
  _sealCardFn = sealCardFn;
  _renderPickerFn = renderPickerFn;
}

function renderBearMe(plan){
  const box = $('bearMe'); clear(box);
  const name = load('haz_find'), m = name ? byName(name) : null;
  if (!m){ box.appendChild(el('div',{cls:'note',style:'margin-bottom:10px'},['Tap ', el('b',{text:'Pick your name'}), ' at the top to see your place.'])); return; }
  const st = bearStats(m), slot = plan.placed[m.name], ses = plan.session[m.name], sl = slot ? slotById(slot) : null;
  const row = st.row;
  const adm = isAdm();
  const form = () => { if (!adm) return; $('bearFormBox').open = true; setTimeout(() => $('bearFormBox').scrollIntoView({behavior:'smooth'}), 50); };
  if (!sl){
    const signed = ['14','19','Both'].indexOf(st.pref) >= 0;
    box.appendChild(_sealCardFn(['PLACE','–'], 'blank', signed ? 'No place yet' : 'Not signed up', null, null,
      [ signed ? 'R4/R5 will place you before the hunt.' : 'Ask R4/R5 on Discord to set your session and rally hits.' ], !signed && adm ? 'Set session (R4/R5)' : null, form));
    return;
  }
  const rowTxt = ['', 'First row', 'Second row', 'Third row', 'Fourth row', 'Outer row'][sl.ring] || 'Outer row';
  const rk = bearRank(m), trTxt = bearTrendTxt(st);
  const score = st.est ? 'No rally hits yet, so your place is a guess.' : 'Rally score ' + fmtDmg(st.score) + (trTxt ? ' (' + trTxt + ' vs previous)' : '') + (rk ? ', ' + ordinal(rk.pos) + ' of ' + rk.of : '') + '.' + (st.stale ? ' Over a month old: send updated hits to R4/R5.' : '');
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
    const playsTxt = x.pref === 'Both' ? 'Both' : x.pref === 'No' ? 'No' : x.pref ? x.pref + ':00' : '–';
    const tr = el('tr',{cls: x.m.name === load('haz_find') ? 'me' : null},[ el('td',{text:String(i+1)}), el('td',{text:x.m.name}), el('td',{text: x.tg ? String(x.tg) : '–'}), el('td',{text: playsTxt}), el('td',{cls:'n'},[ fmtDmg(x.score), bearTrendNode(x) ]), el('td',{cls:'n' + (x.stale ? ' stale' : ''), text: String(x.updated).slice(5,10) || '–'}) ]);
    if (state.admPass !== null){
      const editRow = () => { state.bearEdit = x.m.name; hooks.setTab('admin'); hooks.openAdmSec('bear'); renderBear(); };
      tr.style.cursor = 'pointer'; tr.setAttribute('tabindex','0'); tr.setAttribute('role','button');
      tr.addEventListener('click', editRow);
      tr.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); editRow(); } });
    }
    t.appendChild(tr);
  });
  box.appendChild(el('div',{cls:'btab-wrap'},[ t ]));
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
    if (mapBox.scrollWidth > 0 && mapBox.clientWidth > 0){
      const j = state.bearJump || (mySl ? (plan.session[me] === '19' ? '19' : '14') : 'all');
      mapBox.scrollLeft = j === 'all' ? (mapBox.scrollWidth - mapBox.clientWidth) / 2 : trapX(j === '19' ? 1 : 2) - mapBox.clientWidth / 2;
      state.bearJump = null; state.bearScrolled = true;
    }
  } else mapBox.scrollLeft = keep;

  renderBearSlot(plan); renderBearMe(plan); renderBearLists(plan); renderBearRank(plan);
  renderBearAdmin(plan);

  // R4/R5-only edit form (preserve active edits during SWR refresh)
  const adm = isAdm();
  if ($('bearFormBox')) $('bearFormBox').classList.toggle('hide', !adm);
  if (adm){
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
  }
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
    if ($('bfTg')) $('bfTg').value = '';
    renderBear();
  });
  $('bfName').addEventListener('input', function(){
    const v = this.value;
    if (byName(v.trim())){
      clear($('bfList'));
      state.bfFor = null; state.bfPref = null;
      if ($('bfTg')) $('bfTg').value = '';
      renderBear();
      return;
    }
    if (_renderPickerFn) _renderPickerFn($('bfList'), v, m => {
      $('bfName').value = m.name; clear($('bfList'));
      state.bfFor = null; state.bfPref = null;
      if ($('bfTg')) $('bfTg').value = '';
      renderBear();
    });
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
    if (!isAdm()) return toast('Log in as R4/R5 to edit', true);
    const b = this, name = $('bfName').value.trim();
    const m = byName(name) || state.members.filter(x => norm(x.name).trim() === norm(name).trim())[0];
    if (!m) return toast('Player not found. Check the name.', true);
    let dm = [1,2,3,4,5].map(i => parseDmg($('bfD'+i).value));
    if (dm.some(x => isNaN(x) || (x > 0 && (x < 1e6 || x > 2e10)))) return toast('Damage: use numbers like 750M or 1.2B (1M–20B)', true);
    dm = dm.filter(x => x > 0);
    const st = bearStats(m);
    if (st.entries && dm.some(x => x > st.score * 5) && !confirm('One number is much bigger than usual damage. Is it correct?')) return;
    if (!state.bfPref) return toast('Pick when they play', true);
    b.disabled = true;
    const body = Object.assign({action:'bear', name:m.name, pref:state.bfPref, tg:$('bfTg').value, dmg:dm}, admCred());
    apiPost(body).then(r => {
      b.disabled = false; if (!r.ok) throw new Error(r.error);
      setData(r.data);
      [1,2,3,4,5].forEach(i => { $('bfD'+i).value = ''; });
      hooks.renderAll();
      toast('Saved for ' + m.name + ' ✓');
    }).catch(e => {
      b.disabled = false;
      toast((e && e.message) || 'Error', true);
    });
  });
}
