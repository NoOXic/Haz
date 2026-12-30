import { EVENTS } from './data.js';

export const state = {
  members: [],
  reviews: [],
  bear: [],
  kvk: [],
  attendance: {},
  backups: [],
  settings: { sector: { ta14: 'B', ta19: 'B' }, slSpawn: { sl14: 'Blue', sl19: 'Blue' } },
  ev: 'ta14',
  phase: 2,
  group: 'ALL',
  groupTouched: false,
  whole: false,
  battleMode: 'ta',
  battleModeTouched: false,
  slEv: 'sl14',
  slPhase: 1,
  slTeam: 'ALL',
  slTeamTouched: false,
  slSelNode: null,
  slWhole: false,
  slRv: null,
  admPass: null,
  admEv: 'ta14',
  admSlEv: 'sl14',
  admEdit: null,
  admSec: 'today',
  selNode: null,
  tab: 'home',
  taSub: 'plan',
  bearView: 'all',
  bearSel: 0,
  bearFit: false,
  bearSwapFrom: 0,
  bearJump: null,
  bearScrolled: false,
  bearQuickOpen: false,
  bearQuickTab: 'table',
  bearQuickSes: '14',
  bearQuickDraft: {},
  bearQuickPaste: '',
  bfInit: false,
  bfFor: null,
  bfPref: null,
  kvkSort: 'best',
  kvkFilter: 'all',
  kvkWindow: 'all',
  kvkViewWindow: 'all',
  kvkQ: '',
  kvkHeroesOpen: false,
  auditTab: '',
  offlineAt: 0,
  syncingBg: false,
  pickMe: false
};

export const hooks = {
  renderAll(){},
  setTab(){},
  showAdmSec(){},
  openAdmSec(){},
  writeUrl(){},
  renderBear(){},
  renderPlan(){},
  renderPrep(){},
  renderTaMe(){},
  renderSlPlan(){},
  renderSlPrep(){},
  renderSlMe(){},
  renderSlAdmin(){},
  renderAdmin(){},
  renderFind(){},
  selectGroup(){},
  selectSlTeam(){}
};

export const $ = id => document.getElementById(id);

export function el(tag, attrs, kids){
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs){
    if (attrs[k] == null) continue;
    if (k === 'text') e.textContent = attrs[k];
    else if (k === 'cls') e.className = attrs[k];
    else if (k === 'style') e.setAttribute('style', attrs[k]);
    else if (k.slice(0,2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
    else if (/^(disabled|open|checked|selected|readonly|required)$/.test(k) && typeof attrs[k] === 'boolean'){
      if (attrs[k]) e.setAttribute(k, '');
    }
    else e.setAttribute(k, attrs[k]);
  }
  (kids||[]).forEach(c => { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
  return e;
}

export function clear(n){ while (n && n.firstChild) n.removeChild(n.firstChild); }

export function isEditing(container){
  if (!container) return false;
  if (typeof container.querySelector === 'function' && container.querySelector('[data-busy="1"]')) return true;
  const a = document.activeElement;
  if (!a || !container.contains(a)) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
}

export function fmtPow(p){
  if (!p) return '0';
  if (p >= 1e9) return (p / 1e9).toFixed(2) + 'B';
  if (p >= 1e6) return (p / 1e6).toFixed(1) + 'M';
  if (p >= 1e3) return Math.round(p / 1e3) + 'K';
  return String(p);
}

export function fmtDmg(n){
  if (!n) return '–';
  return n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : Math.round(n / 1e6) + 'M';
}

export function parseDmg(v){
  const t = String(v == null ? '' : v).trim().toUpperCase().replace(/\s/g,'');
  if (!t) return 0;
  const m = t.match(/^([0-9.,]+)([KMB]?)$/); if (!m) return NaN;
  const d = m[1]; let n;
  if (/^\d{1,3}([.,]\d{3})+$/.test(d) && !m[2]) n = parseFloat(d.replace(/[.,]/g,''));
  else { if ((d.match(/[.,]/g) || []).length > 1) return NaN; n = parseFloat(d.replace(',', '.')); }
  if (isNaN(n)) return NaN;
  if (m[2] === 'B') n *= 1e9; else if (m[2] === 'M') n *= 1e6; else if (m[2] === 'K') n *= 1e3;
  else if (n < 100) n *= 1e9; else if (n < 100000) n *= 1e6;
  return Math.round(n);
}

export function parseNum(v){
  const t = String(v == null ? '' : v).trim().toUpperCase().replace(/\s/g,'');
  if (!t) return '';
  const mul = /B$/.test(t) ? 1e9 : /M$/.test(t) ? 1e6 : /K$/.test(t) ? 1e3 : 1;
  if (mul > 1) return String(Math.round(parseFloat(t.replace(',', '.')) * mul) || '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return t.replace(/[.,]/g, '');
  if (/^\d+[.,]\d+$/.test(t)) return String(Math.round(parseFloat(t.replace(',', '.'))));
  return t.replace(/[^0-9]/g,'');
}

export function norm(s){ return String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,''); }
export function ordinal(n){ const s = ['th','st','nd','rd'], v = n % 100; return n + (s[(v-20)%10] || s[v] || s[0]); }
export function firstSentence(t){ const m = String(t).match(/^.*?[.!?](\s|$)/); return m ? m[0].trim() : t; }
export function daysAgo(d){ const t = Date.parse(String(d).slice(0,10)); return isNaN(t) ? 999 : Math.floor((Date.now() - t) / 864e5); }

export function store(k, v){ try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch(e){} }
export function load(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
export function sstore(k, v){ try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch(e){} }
export function sload(k){ try { return sessionStorage.getItem(k); } catch(e){ return null; } }

/* ---------- Toast & Clipboard ---------- */
let toastT;
export function toast(msg, err){
  const t = $('toast'); if (!t) return;
  t.textContent = msg;
  t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.className = 'toast'; }, 2800);
}

export function copyText(txt, okMsg){
  function fallback(){
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch(e){}
    document.body.removeChild(ta);
    toast(ok ? okMsg : 'Could not copy', !ok);
  }
  try { navigator.clipboard.writeText(txt).then(() => toast(okMsg), fallback); }
  catch(e){ fallback(); }
}

export function twoTap(fn){
  return function(){
    const b = this;
    if (b.dataset.armed){ delete b.dataset.armed; b.textContent = b.dataset.orig; fn(); return; }
    b.dataset.orig = b.textContent; b.dataset.armed = '1'; b.textContent = 'Tap again to confirm';
    setTimeout(() => { if (b.dataset.armed){ delete b.dataset.armed; b.textContent = b.dataset.orig; } }, 3000);
  };
}

export function seg(options, value, onChange){
  const box = el('div', {cls:'seg'});
  options.forEach(o => {
    box.appendChild(el('button', {
      cls: (o.v === value ? 'on ' : '') + o.c,
      text: o.t,
      type: 'button',
      onclick(){ onChange(o.v === value ? '' : o.v); }
    }));
  });
  return box;
}

export function meLink(name){ return location.origin + location.pathname + '?me=' + encodeURIComponent(name); }
export function sectorOf(ev){ return (state.settings.sector && state.settings.sector[ev]) || 'B'; }
export function slSpawnOf(ev){ return (state.settings.slSpawn && state.settings.slSpawn[ev]) === 'Red' ? 'Red' : 'Blue'; }
export function evLabel(ev){
  if (ev === 'viking') return 'Vikings';
  if (ev === 'sl14') return 'SL 14:00 · Legion 1';
  if (ev === 'sl19') return 'SL 19:00 · Legion 2';
  const hit = EVENTS.filter(e => e.k === ev)[0];
  return hit ? hit.label : ev;
}

/* ---------- Canvas helpers ---------- */
export function rrect(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath();
}
export function wrapText(ctx, text, x, y, w, lh){
  const words = String(text).split(' '); let line = '', n = 0;
  words.forEach(wd => {
    const t = line ? line + ' ' + wd : wd;
    if (ctx.measureText(t).width > w && line){ ctx.fillText(line, x, y + n*lh); n++; line = wd; }
    else line = t;
  });
  if (line){ ctx.fillText(line, x, y + n*lh); n++; }
  return n * lh;
}
export function saveCanvasPng(cv, fname, shareTitle, okMsg){
  cv.toBlob(blob => {
    if (!blob){ toast('Could not build PNG image', true); return; }
    let file = null; try { file = new File([blob], fname, {type:'image/png'}); } catch(e){}
    if (file && navigator.canShare && navigator.canShare({files:[file]})){
      navigator.share({files:[file], title: shareTitle || fname}).catch(() => {});
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast(okMsg || 'PNG saved ✓');
    }
  }, 'image/png');
}

/* ---------- Local Time & Event Countdown ---------- */
export function hasLocalOffset(){
  try { return new Date().getTimezoneOffset() !== 0; } catch(e){ return false; }
}
export function utcToLocal(hour){
  try {
    const d = new Date();
    d.setUTCHours(Number(hour), 0, 0, 0);
    return d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', hour12:false});
  } catch(e){ return ''; }
}
export function fmtSlot(hour, shortForm){
  const base = String(hour).padStart(2,'0') + ':00';
  if (!hasLocalOffset()) return shortForm ? base : base + ' UTC';
  const loc = utcToLocal(hour);
  return shortForm ? (base + ' (' + loc + ')') : (base + ' UTC · ' + loc + ' yours');
}
export function tzLabel(){
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    return tz ? tz.replace(/_/g, ' ') : '';
  } catch(e){ return ''; }
}
export function getEventDates(){
  const s = state.settings || {};
  let loc = {};
  try { loc = JSON.parse(load('haz_dates') || '{}') || {}; } catch(e){}
  return {
    bear: s.bearDate || loc.bear || '',
    ta: s.taDate || loc.ta || '',
    sl: s.slDate || loc.sl || ''
  };
}
export function saveLocalEventDates(bear, ta, sl){
  let cur = {};
  try { cur = JSON.parse(load('haz_dates') || '{}') || {}; } catch(e){}
  const next = {
    bear: bear === undefined ? (cur.bear || '') : (bear || ''),
    ta: ta === undefined ? (cur.ta || '') : (ta || ''),
    sl: sl === undefined ? (cur.sl || '') : (sl || '')
  };
  store('haz_dates', JSON.stringify(next));
}
function nextUtcOccurrence(hour, nowMs){
  const d = new Date(nowMs);
  const cand = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, 0, 0, 0);
  // Treat event as live for 60 min after start
  if (nowMs >= cand && nowMs < cand + 3600000) return { target: cand, live: true };
  if (cand > nowMs) return { target: cand, live: false };
  return { target: cand + 86400000, live: false };
}
function nextDateOccurrence(dateStr, hour, stepDays, nowMs){
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const p = dateStr.split('-').map(Number);
  let t = Date.UTC(p[0], p[1] - 1, p[2], hour, 0, 0, 0);
  if (stepDays > 0){
    const stepMs = stepDays * 86400000;
    while (t + 3600000 <= nowMs) t += stepMs;
    while (t - stepMs + 3600000 > nowMs) t -= stepMs;
  } else if (t + 3600000 <= nowMs) {
    return null;
  }
  return { target: t, live: nowMs >= t && nowMs < t + 3600000 };
}
export function nextCountdown(opts){
  const now = Date.now();
  const hours = (opts && opts.hours && opts.hours.length) ? opts.hours : [14, 19];
  const dateStr = opts && opts.dateStr || '';
  const stepDays = (opts && opts.stepDays) || 0;
  let best = null;
  hours.forEach(h => {
    const r = dateStr ? nextDateOccurrence(dateStr, h, stepDays, now) : nextUtcOccurrence(h, now);
    if (!r) return;
    if (!best || (r.live && !best.live) || (!best.live && r.target < best.target)) best = { hour: h, target: r.target, live: r.live };
  });
  if (!best) return null;
  return { hour: best.hour, target: best.target, live: best.live, diffMs: Math.max(0, best.target - now) };
}
export function fmtCountdown(ms){
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return d + 'd ' + h + 'h ' + String(m).padStart(2,'0') + 'm';
  if (h > 0) return h + 'h ' + String(m).padStart(2,'0') + 'm ' + String(sec).padStart(2,'0') + 's';
  return m + 'm ' + String(sec).padStart(2,'0') + 's';
}

/* ---------- Theme (Parchment / Night Tavern) ---------- */
export function isDark(){
  return document.documentElement.getAttribute('data-theme') === 'dark';
}
export function applyTheme(theme, persist){
  const dark = theme === 'dark';
  if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
  if (persist) store('haz_theme', dark ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#140E09' : '#2B1D12');
  const btn = $('themeBtn');
  if (btn){
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.setAttribute('title', dark ? 'Switch to light theme' : 'Switch to dark theme');
    btn.innerHTML = dark
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  }
}
export function initTheme(){
  const saved = load('haz_theme');
  if (saved === 'dark' || saved === 'light') applyTheme(saved, false);
  else {
    const prefDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefDark ? 'dark' : 'light', false);
  }
}
export function toggleTheme(){
  applyTheme(isDark() ? 'light' : 'dark', true);
  hooks.renderAll();
}

export function attStats(name){
  const a = state.attendance && state.attendance[name];
  return a && a.n ? a : null;
}

// Reliable-first score: newcomers (0 battles) stay neutral (75) so they are never penalized; proven regulars score 80-100; chronic no-shows (<60%) drop to bottom
export function attSortScore(name){
  const a = attStats(name);
  if (!a) return 75;
  return a.pct;
}

export function attBadge(name){
  const a = attStats(name);
  if (!a) return null;
  const bad = a.n >= 2 && a.pct < 60;
  const good = a.pct >= 80;
  const col = bad ? 'var(--no)' : (good ? 'var(--yes)' : 'var(--muted)');
  const txt = (bad ? '⚠ ' : (good ? '✓ ' : '')) + a.p + '/' + a.n + (bad ? ' (' + a.pct + '%)' : '');
  return el('span', { style: 'margin-left:6px;font-weight:700;font-size:12px;color:' + col, title: 'Attendance: ' + a.p + '/' + a.n + ' (' + a.pct + '%)', text: txt });
}

export function discordReady(){
  return (state.settings && state.settings.discord) || { main: false, r4: false, reminders: false };
}
