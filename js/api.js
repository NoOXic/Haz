import { API_URL } from './data.js';
import { state, hooks, $, store, load, toast } from './state.js';

export function apiGet(){
  return fetch(API_URL + (API_URL.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now()).then(r => r.json());
}

export function apiPost(body){
  return fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  }).then(r => r.json());
}

// typical Mystic Trial per point of power (median of the roster)
export function mtRatio(ms){
  const r = ms.filter(m => m.mt > 0 && m.power > 0).map(m => m.mt / m.power).sort((a,b) => a - b);
  return r.length ? r[r.length >> 1] : 0;
}

export function estimateMt(ms){
  const ratio = mtRatio(ms);
  ms.forEach(m => {
    m.mtEst = !m.mt && m.power > 0 && ratio > 0;
    m.mtSort = m.mt || (m.mtEst ? Math.round(m.power * ratio) : 0);
  });
}

export function mtTxt(m){ return m.mt ? String(m.mt) : (m.mtEst ? '~' + m.mtSort : '–'); }

export function byName(n){
  for (let i = 0; i < state.members.length; i++) if (state.members[i].name === n) return state.members[i];
  return null;
}

export function byGid(g){
  if (!g) return null;
  for (let i = 0; i < state.members.length; i++) if (state.members[i].gid && state.members[i].gid === g) return state.members[i];
  return null;
}

export function saveMe(m){
  if (!m){ store('haz_find', null); store('haz_find_gid', null); return; }
  store('haz_find', m.name);
  store('haz_find_gid', m.gid || null);
}

export function reconcileMe(){
  const saved = load('haz_find');
  if (!saved || !state.members.length) return;
  const m = byName(saved);
  if (m){ if (m.gid) store('haz_find_gid', m.gid); return; }
  const gid = load('haz_find_gid'), found = gid ? byGid(gid) : null;
  if (found){
    saveMe(found);
    if ($('bfName') && $('bfName').value === saved){ $('bfName').value = found.name; state.bfFor = found.name; }
    if ($('kfName') && $('kfName').value === saved) $('kfName').value = found.name;
    toast('Name updated to ' + found.name);
    return;
  }
  saveMe(null);
  if ($('bfName') && $('bfName').value === saved){
    $('bfName').value = '';
    if ($('bfTg')) $('bfTg').value = '';
    state.bfFor = null; state.bfPref = null;
  }
  if ($('kfName') && $('kfName').value === saved) $('kfName').value = '';
  toast('"' + saved + '" is no longer in the roster — pick your name again', true);
}

export function updateSyncedLabel(ts, mode){
  const sa = $('syncedAt'); if (!sa) return;
  const t = new Date(ts || Date.now());
  const hhmm = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
  if (mode === 'updating') sa.textContent = 'Saved ' + hhmm + ' · updating…';
  else if (mode === 'cached') sa.textContent = 'Saved ' + hhmm;
  else sa.textContent = 'Synced ' + hhmm;
}

export function showOffline(){
  const b = $('offlineBar'); if (!b) return;
  if (!state.offlineAt){ b.classList.add('hide'); return; }
  const d = new Date(state.offlineAt);
  b.textContent = 'Offline: showing saved data from ' + d.toLocaleDateString() + ' ' + d.toTimeString().slice(0,5) + '. Changes need internet. Tap ↻ to try again.';
  b.classList.remove('hide');
}

export function setData(d, opts){
  if (!d || !d.ok) return;
  const fromCache = !!(opts && opts.fromCache) || !!d.cached;
  const silentSwr = !!(opts && opts.silentSwr);
  state.members = d.members || [];
  state.reviews = d.reviews || state.reviews || [];
  state.bear = d.bear || state.bear || [];
  state.kvk = d.kvk || state.kvk || [];
  if (d.attendance) state.attendance = d.attendance;
  if (d.backups) state.backups = d.backups;
  estimateMt(state.members);
  if (!fromCache){
    try { localStorage.setItem('haz_cache', JSON.stringify({ at: Date.now(), d })); } catch(e){}
    state.offlineAt = 0;
    state.syncingBg = false;
    showOffline();
    updateSyncedLabel(Date.now(), 'live');
  } else {
    const at = (opts && opts.cachedAt) || state.offlineAt || Date.now();
    if (silentSwr){
      state.offlineAt = 0;
      state.syncingBg = true;
      showOffline();
      updateSyncedLabel(at, 'updating');
    } else {
      state.offlineAt = at;
      state.syncingBg = false;
      showOffline();
      updateSyncedLabel(at, 'cached');
    }
  }
  state.settings = d.settings || state.settings;
  if (!state.settings.sector) state.settings.sector = { ta14: 'B', ta19: 'B' };
  if (!state.settings.slSpawn) state.settings.slSpawn = { sl14: 'Blue', sl19: 'Blue' };
  reconcileMe();
}

export function cached(){
  try {
    const c = JSON.parse(localStorage.getItem('haz_cache') || 'null');
    return c && c.d && c.d.ok ? c : null;
  } catch(e){ return null; }
}

export function useCache(c, silentSwr){
  const d = JSON.parse(JSON.stringify(c.d));
  setData(d, { fromCache: true, cachedAt: c.at, silentSwr: !!silentSwr });
  hooks.renderAll();
}

export function refresh(){
  const seq0 = admSeq;
  return apiGet().then(d => {
    if (!d.ok) throw new Error(d.error || 'Error');
    if (admInFlight > 0 || admSeq !== seq0) return;
    setData(d);
    hooks.renderAll();
  }, e => {
    const c = cached();
    if (c){ useCache(c, false); throw new Error('No connection — showing saved data'); }
    throw e;
  });
}

// R4/R5 logged in on this device (an empty password means the site runs in open mode)
export function isAdm(){ return state.admPass !== null && state.admPass !== undefined; }

export function admCred(){
  return state.admPass && typeof state.admPass === 'object'
    ? { ownerName: state.admPass.name, ownerPin: state.admPass.pin, password: state.admPass.pass || '' }
    : { password: state.admPass };
}

let admInFlight = 0;
let admSeq = 0;
let admAppliedSeq = 0;
let admPendingSeq = 0;
let admPendingData = null;

export function flushAdmin(){
  if (admPendingData && admPendingSeq > admAppliedSeq){
    const d = admPendingData;
    admAppliedSeq = admPendingSeq;
    admPendingData = null;
    setData(d);
    hooks.renderAll();
  }
}

export function admin(op, extra, opts){
  const body = Object.assign({ action: 'admin', op }, admCred(), extra || {});
  const seq = ++admSeq;
  const silent = !!(opts && opts.silent);
  admInFlight++;
  return apiPost(body).then(r => {
    admInFlight--;
    if (!r.ok){
      if (admInFlight === 0 && !silent) flushAdmin();
      const err = new Error(r.error); err.fromServer = true; throw err;
    }
    if (r.data && seq >= admPendingSeq){ admPendingData = r.data; admPendingSeq = seq; }
    if (admInFlight === 0 && !silent) flushAdmin();
    return r;
  }, e => {
    admInFlight--;
    if (admInFlight === 0 && !silent) flushAdmin();
    throw e;
  });
}

export function run(p, okMsg){
  return p.then(() => { if (okMsg) toast(okMsg); }).catch(e => { toast(e.message || 'Error', true); });
}

export function postDiscord(opts){
  const cfg = (state.settings && state.settings.discord) || {};
  const ch = (opts && opts.channel === 'r4') ? 'r4' : 'main';
  if (!(ch === 'r4' ? cfg.r4 : cfg.main)){
    toast('Set Discord webhook first in R4/R5 → Settings', true);
    return Promise.resolve(false);
  }
  toast('Posting to Discord…');
  return run(admin('postDiscord', {
    channel: ch,
    text: (opts && opts.text) || '',
    pngBase64: (opts && opts.pngBase64) || '',
    filename: (opts && opts.filename) || 'haz-plan.png'
  }), (opts && opts.okMsg) || 'Posted to Discord ✓');
}
