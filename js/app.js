import { API_URL, setApiUrl, GROUP_KEYS } from './data.js';
import {
  state, hooks, $, el, norm, store, load, sload, sstore, toast,
  initTheme, toggleTheme
} from './state.js';
import { apiGet, setData, cached, useCache, showOffline, updateSyncedLabel, refresh, saveMe, admin } from './api.js';
import { renderPlan, renderPrep, renderTaMe, selectGroup, initTaEvents } from './ta.js';
import { renderBear, setBearHelpers, initBearEvents } from './bear.js';
import { renderKvk, renderKvkAdmin, setKvkPicker, initKvkEvents } from './kvk.js';
import { renderPicker, sealCard, renderFind, renderHome, renderMeChip, updateCountdownNodes, initHomeEvents } from './home.js';
import { showAdmSec, renderAdmin, initAdminEvents } from './admin.js';

// Clear any legacy player PIN saved in localStorage before R4/R5-only editing
store('haz_pin', null);

const qs = new URLSearchParams(location.search);
if (qs.get('api') && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  setApiUrl(qs.get('api'));
}

function showTab(){
  const vis = {
    home: state.tab === 'home',
    plan: state.tab === 'ta' && state.taSub === 'plan',
    prep: state.tab === 'ta' && state.taSub === 'prep',
    bear: state.tab === 'bear',
    kvk: state.tab === 'kvk',
    admin: state.tab === 'admin'
  };
  Object.keys(vis).forEach(k => $('tab-' + k).classList.toggle('hide', !vis[k]));
  $('taSub').classList.toggle('hide', state.tab !== 'ta');
  document.querySelectorAll('#taSub button').forEach(x => x.classList.toggle('on', x.getAttribute('data-sub') === state.taSub));
  document.querySelectorAll('nav.tabs button').forEach(x => x.classList.toggle('on', x.getAttribute('data-tab') === state.tab));
}

function writeUrl(){
  try {
    const q = new URLSearchParams(location.search);
    if (state.tab !== 'home') q.set('tab', state.tab === 'ta' && state.taSub === 'prep' ? 'prep' : state.tab); else q.delete('tab');
    if (state.tab === 'ta' && state.ev && state.ev !== 'ta14') q.set('ev', state.ev); else q.delete('ev');
    if (state.tab === 'ta' && state.group && state.group !== 'ALL' && state.ev !== 'viking') q.set('g', state.group); else q.delete('g');
    q.delete('v');
    const s = q.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
  } catch(e){}
}

function setTab(t, sub){
  state.tab = t; if (sub) state.taSub = sub;
  showTab();
  writeUrl();
  try { window.scrollTo(0, 0); } catch(e){}
}

function renderAll(){
  renderPlan();
  renderPrep();
  renderAdmin();
  renderKvkAdmin();
  renderFind();
  renderBear();
  renderKvk();
  renderHome();
  renderTaMe(sealCard);
  renderMeChip();
}

// Register shared hooks so modules stay decoupled
hooks.renderAll = renderAll;
hooks.setTab = setTab;
hooks.showAdmSec = showAdmSec;
hooks.writeUrl = writeUrl;
hooks.renderBear = renderBear;
hooks.renderPlan = renderPlan;
hooks.renderPrep = renderPrep;
hooks.renderTaMe = () => renderTaMe(sealCard);
hooks.renderAdmin = renderAdmin;
hooks.renderFind = renderFind;
hooks.selectGroup = selectGroup;
setBearHelpers(sealCard, renderPicker);
setKvkPicker(renderPicker);

// Theme
initTheme();
if ($('themeBtn')) $('themeBtn').addEventListener('click', toggleTheme);

// Navigation & refresh
document.querySelectorAll('nav.tabs button').forEach(b => {
  b.addEventListener('click', () => { setTab(b.getAttribute('data-tab')); refresh().catch(() => {}); });
});
document.querySelectorAll('#taSub button').forEach(b => {
  b.addEventListener('click', () => setTab('ta', b.getAttribute('data-sub')));
});
$('refreshBtn').addEventListener('click', function(){
  const b = this; b.disabled = true;
  refresh().then(() => toast('Updated ✓'), e => toast((e && e.message) || 'Could not update', true))
    .then(() => { b.disabled = false; });
});

initHomeEvents();
initTaEvents();
initBearEvents();
initKvkEvents();
initAdminEvents();
renderPrep();

// Live 1-second countdown ticker (pauses when tab is hidden)
setInterval(updateCountdownNodes, 1000);

// Service Worker
if ('serviceWorker' in navigator && location.protocol === 'https:' && /github\.io$/.test(location.hostname)){
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch(e){}
}

function readUrl(){
  let q; try { q = new URLSearchParams(location.search); } catch(e){ return false; }
  const ev = q.get('ev'), g = (q.get('g') || '').toUpperCase(), tb = q.get('tab');
  if (tb === 'plan' || tb === 'prep'){ state.tab = 'ta'; state.taSub = tb; }
  else if (tb && ['home','ta','bear','kvk','admin'].indexOf(tb) >= 0) state.tab = tb;
  else if (ev || g) state.tab = 'ta';
  showTab();
  if (ev && ['ta14','ta19','viking'].indexOf(ev) >= 0) state.ev = ev;
  if (g && GROUP_KEYS.indexOf(g) >= 0 && g !== 'CMD') state.group = g;
  return !!(g && g !== 'ALL');
}

let meParamHandled = false;
function openMe(){
  if (meParamHandled) return;
  let q = null; try { q = new URLSearchParams(location.search).get('me'); } catch(e){}
  if (!q) return;
  const key = norm(q).trim(), m = state.members.filter(x => norm(x.name).trim() === key)[0];
  if (!m){ if (!state.syncingBg) toast('Player "' + q + '" not found', true); return; }
  meParamHandled = true;
  saveMe(m); state.tab = 'home';
  showTab(); renderAll();
  setTimeout(() => { const b = $('myRoles'); if (b && b.scrollIntoView) b.scrollIntoView({behavior:'smooth', block:'start'}); }, 200);
}

// Boot
if (!API_URL || (API_URL.indexOf('http') !== 0 && API_URL.indexOf('demo://') !== 0)){
  $('loading').classList.add('hide');
  const f = $('fatal'); f.classList.remove('hide');
  f.appendChild(el('h2',{text:'Not connected yet'}));
  f.appendChild(el('p',{cls:'muted',text:'Paste the Apps Script web-app URL into API_URL in js/data.js.'}));
} else {
  state.admPass = sload('haz_adm');
  state.bearFit = !!load('haz_bfit');
  if (state.admPass && state.admPass.charAt(0) === '{'){
    try { state.admPass = JSON.parse(state.admPass); } catch(e){ state.admPass = null; }
  }

  // Stale-While-Revalidate: render cached data immediately (<50ms), then refresh silently in background
  const c = cached();
  const toMap = readUrl();
  if (c){
    $('loading').classList.add('hide');
    showTab();
    useCache(c, true);
    openMe();
    if (toMap && state.tab === 'ta') setTimeout(() => { const mc = $('mapCard'); if (mc && mc.scrollIntoView) mc.scrollIntoView({block:'start'}); }, 200);
  }

  apiGet().then(d => {
    if (!d.ok) throw new Error(d.error || 'Error');
    setData(d);
    $('loading').classList.add('hide'); showTab();
    if (d.settings && d.settings.open){ state.admPass = ''; $('logoutBtn').classList.add('hide'); }
    else if (state.admPass) admin('check').catch(e => {
      if (!e || !e.fromServer) return;
      state.admPass = null; sstore('haz_adm', null); hooks.renderAll();
    });
    renderAll(); openMe();
    if (!c && toMap && state.tab === 'ta') setTimeout(() => { const mc = $('mapCard'); if (mc && mc.scrollIntoView) mc.scrollIntoView({block:'start'}); }, 300);
  }).catch(e => {
    if (c){
      state.offlineAt = c.at; state.syncingBg = false;
      showOffline(); updateSyncedLabel(c.at, 'cached');
      return;
    }
    $('loading').classList.add('hide');
    const f = $('fatal'); f.classList.remove('hide');
    f.appendChild(el('h2',{text:'Could not load'}));
    f.appendChild(el('p',{cls:'muted',text:String(e.message || e) + ' — check your internet and refresh.'}));
  });
}
