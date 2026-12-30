import { API_URL, setApiUrl, GROUP_KEYS } from './data.js';
import { SL_TEAM_KEYS } from './sl-data.js';
import {
  state, hooks, $, el, norm, store, load, sload, sstore, toast,
  getEventDates, nextCountdown, initTheme, toggleTheme
} from './state.js';
import { apiGet, setData, cached, useCache, showOffline, updateSyncedLabel, refresh, saveMe, admin } from './api.js';
import { renderPlan, renderPrep, renderTaMe, selectGroup, initTaEvents } from './ta.js';
import { renderSlPlan, renderSlPrep, renderSlMe, renderSlAdmin, selectSlTeam, initSlEvents } from './sl.js';
import { renderBear, setBearHelpers, initBearEvents } from './bear.js';
import { renderKvk, renderKvkAdmin, setKvkPicker, initKvkEvents } from './kvk.js';
import { renderPicker, sealCard, renderFind, renderHome, renderMeChip, updateCountdownNodes, initHomeEvents } from './home.js';
import { showAdmSec, openAdmSec, goAdmBack, renderAdmin, initAdminEvents } from './admin.js';

// Clear any legacy player PIN saved in localStorage before R4/R5-only editing
store('haz_pin', null);

const qs = new URLSearchParams(location.search);
if (qs.get('api') && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  setApiUrl(qs.get('api'));
}

function showTab(){
  const inBattles = state.tab === 'ta';
  const isSl = inBattles && state.battleMode === 'sl';
  const vis = {
    home: state.tab === 'home',
    plan: inBattles && !isSl && state.taSub === 'plan',
    prep: inBattles && !isSl && state.taSub === 'prep',
    sl: isSl && state.taSub === 'plan',
    slprep: isSl && state.taSub === 'prep',
    bear: state.tab === 'bear',
    kvk: state.tab === 'kvk',
    admin: state.tab === 'admin'
  };
  Object.keys(vis).forEach(k => { if ($('tab-' + k)) $('tab-' + k).classList.toggle('hide', !vis[k]); });
  if ($('battleBar')) $('battleBar').classList.toggle('hide', !inBattles);
  const prepBtn = $('prepToggleBtn');
  if (prepBtn){
    const onPrep = state.taSub === 'prep';
    prepBtn.classList.toggle('on', onPrep);
    prepBtn.setAttribute('aria-pressed', onPrep ? 'true' : 'false');
    prepBtn.textContent = onPrep ? '← Plan' : 'Prep';
  }
  document.querySelectorAll('#battleMode button').forEach(x => x.classList.toggle('on', x.getAttribute('data-mode') === state.battleMode));
  document.querySelectorAll('nav.tabs button').forEach(x => x.classList.toggle('on', x.getAttribute('data-tab') === state.tab));
}

function writeUrl(push){
  try {
    const q = new URLSearchParams(location.search);
    if (state.tab === 'home') q.delete('tab');
    else if (state.tab === 'ta'){
      if (state.battleMode === 'sl') q.set('tab', state.taSub === 'prep' ? 'slprep' : 'sl');
      else q.set('tab', state.taSub === 'prep' ? 'prep' : 'ta');
    } else q.set('tab', state.tab);

    if (state.tab === 'admin' && state.admSec && state.admSec !== 'today') q.set('sec', state.admSec);
    else q.delete('sec');

    if (state.tab === 'ta' && state.battleMode === 'sl'){
      if (state.slEv && state.slEv !== 'sl14') q.set('ev', state.slEv); else q.delete('ev');
      if (state.slTeam && state.slTeam !== 'ALL') q.set('sg', state.slTeam); else q.delete('sg');
      q.delete('g');
    } else if (state.tab === 'ta'){
      if (state.ev && state.ev !== 'ta14') q.set('ev', state.ev); else q.delete('ev');
      if (state.group && state.group !== 'ALL' && state.ev !== 'viking') q.set('g', state.group); else q.delete('g');
      q.delete('sg');
    } else {
      q.delete('ev'); q.delete('g'); q.delete('sg');
    }
    q.delete('v');
    const s = q.toString();
    const url = location.pathname + (s ? '?' + s : '') + location.hash;
    const keepPushed = !push && state.tab === 'admin' && state.admSec !== 'today' && !!(history.state && history.state.admPushed);
    const stObj = { tab: state.tab, battleMode: state.battleMode, taSub: state.taSub, admSec: state.admSec, admPushed: !!push || keepPushed };
    if (push) history.pushState(stObj, '', url);
    else history.replaceState(stObj, '', url);
  } catch(e){}
}

function setTab(t, sub){
  state.tab = t; if (sub) state.taSub = sub;
  showTab();
  writeUrl();
  if (t === 'bear' && !state.bearScrolled) renderBear();
  try { window.scrollTo(0, 0); } catch(e){}
}

function pickDefaultBattleMode(){
  if (state.battleModeTouched) return;
  const dates = getEventDates();
  if (!dates.sl) return;
  if (!dates.ta){ state.battleMode = 'sl'; return; }
  const taCd = nextCountdown({ hours: [14, 19], dateStr: dates.ta, stepDays: 14 });
  const slCd = nextCountdown({ hours: [14, 19], dateStr: dates.sl, stepDays: 14 });
  if (slCd && (!taCd || slCd.diffMs < taCd.diffMs)) state.battleMode = 'sl';
  else state.battleMode = 'ta';
}

function renderAll(){
  pickDefaultBattleMode();
  showTab();
  renderPlan();
  renderPrep();
  renderSlPlan();
  renderSlPrep();
  renderAdmin();
  renderSlAdmin();
  renderKvkAdmin();
  renderFind();
  renderBear();
  renderKvk();
  renderHome();
  renderTaMe(sealCard);
  renderSlMe(sealCard);
  renderMeChip();
}

// Register shared hooks so modules stay decoupled
hooks.renderAll = renderAll;
hooks.setTab = setTab;
hooks.showAdmSec = showAdmSec;
hooks.openAdmSec = openAdmSec;
hooks.writeUrl = writeUrl;
hooks.renderBear = renderBear;
hooks.renderPlan = renderPlan;
hooks.renderPrep = renderPrep;
hooks.renderTaMe = () => renderTaMe(sealCard);
hooks.renderSlPlan = renderSlPlan;
hooks.renderSlPrep = renderSlPrep;
hooks.renderSlMe = () => renderSlMe(sealCard);
hooks.renderSlAdmin = renderSlAdmin;
hooks.renderAdmin = renderAdmin;
hooks.renderFind = renderFind;
hooks.selectGroup = selectGroup;
hooks.selectSlTeam = selectSlTeam;
setBearHelpers(sealCard, renderPicker);
setKvkPicker(renderPicker);

// Theme
initTheme();
if ($('themeBtn')) $('themeBtn').addEventListener('click', toggleTheme);

// Navigation & refresh
document.querySelectorAll('nav.tabs button').forEach(b => {
  b.addEventListener('click', () => {
    const t = b.getAttribute('data-tab');
    if (t === 'admin' && state.tab === 'admin' && state.admSec !== 'today'){
      goAdmBack();
      return;
    }
    setTab(t); refresh().catch(() => {});
  });
});
document.querySelectorAll('#battleMode button').forEach(b => {
  b.addEventListener('click', () => {
    state.battleMode = b.getAttribute('data-mode');
    state.battleModeTouched = true;
    showTab(); writeUrl();
  });
});
if ($('prepToggleBtn')){
  $('prepToggleBtn').addEventListener('click', () => {
    setTab('ta', state.taSub === 'prep' ? 'plan' : 'prep');
  });
}
window.addEventListener('popstate', e => {
  const st = e && e.state;
  const q = new URLSearchParams(location.search);
  const tb = (st && st.tab) || q.get('tab') || 'home';
  const sec = (st && st.admSec) || q.get('sec') || 'today';
  if (tb === 'sl' || tb === 'slprep'){ state.tab = 'ta'; state.battleMode = 'sl'; state.taSub = tb === 'slprep' ? 'prep' : 'plan'; }
  else if (tb === 'prep'){ state.tab = 'ta'; state.battleMode = 'ta'; state.taSub = 'prep'; }
  else if (['home','ta','bear','kvk','admin'].indexOf(tb) >= 0){
    state.tab = tb;
    if (tb === 'ta'){
      if (st && st.battleMode) state.battleMode = st.battleMode;
      state.taSub = (st && st.taSub) || 'plan';
    }
  }
  if (state.tab === 'admin') state.admSec = sec;
  showTab();
  showAdmSec();
});
$('refreshBtn').addEventListener('click', function(){
  const b = this; b.disabled = true;
  refresh().then(() => toast('Updated ✓'), e => toast((e && e.message) || 'Could not update', true))
    .then(() => { b.disabled = false; });
});

initHomeEvents();
initTaEvents();
initSlEvents();
initBearEvents();
initKvkEvents();
initAdminEvents();
renderPrep();
renderSlPrep();

// Live 1-second countdown ticker (pauses when tab is hidden)
setInterval(updateCountdownNodes, 1000);

// Service Worker
if ('serviceWorker' in navigator && location.protocol === 'https:' && /github\.io$/.test(location.hostname)){
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch(e){}
}

function readUrl(){
  let q; try { q = new URLSearchParams(location.search); } catch(e){ return false; }
  const ev = q.get('ev'), g = (q.get('g') || '').toUpperCase(), sg = (q.get('sg') || '').toUpperCase(), tb = q.get('tab'), sec = q.get('sec');
  if (tb === 'sl' || tb === 'slprep'){ state.tab = 'ta'; state.battleMode = 'sl'; state.battleModeTouched = true; state.taSub = tb === 'slprep' ? 'prep' : 'plan'; }
  else if (tb === 'plan' || tb === 'prep'){ state.tab = 'ta'; state.battleMode = 'ta'; state.battleModeTouched = true; state.taSub = tb; }
  else if (tb && ['home','ta','bear','kvk','admin'].indexOf(tb) >= 0){ state.tab = tb; if (tb === 'ta') state.battleModeTouched = true; }
  else if (ev === 'sl14' || ev === 'sl19' || sg){ state.tab = 'ta'; state.battleMode = 'sl'; state.battleModeTouched = true; }
  else if (ev || g){ state.tab = 'ta'; state.battleMode = 'ta'; state.battleModeTouched = true; }
  if (state.tab === 'admin' && sec) state.admSec = sec;
  showTab();
  showAdmSec();
  if (ev && ['ta14','ta19','viking'].indexOf(ev) >= 0) state.ev = ev;
  if (ev && ['sl14','sl19'].indexOf(ev) >= 0) state.slEv = ev;
  if (g && GROUP_KEYS.indexOf(g) >= 0 && g !== 'CMD') state.group = g;
  if (sg && SL_TEAM_KEYS.indexOf(sg) >= 0) { state.slTeam = sg; state.slTeamTouched = true; }
  return !!((g && g !== 'ALL') || (sg && sg !== 'ALL'));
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
  setTimeout(() => { const b = $('ordersHead') || $('myRoles'); if (b && b.scrollIntoView) b.scrollIntoView({behavior:'smooth', block:'start'}); }, 200);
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
  const scrollMap = ms => {
    if (!toMap || state.tab !== 'ta') return;
    const targetId = state.battleMode === 'sl' ? 'slMapCard' : 'mapCard';
    setTimeout(() => { const mc = $(targetId); if (mc && mc.scrollIntoView) mc.scrollIntoView({block:'start'}); }, ms);
  };
  if (c){
    $('loading').classList.add('hide');
    showTab();
    useCache(c, true);
    openMe();
    scrollMap(200);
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
    if (!c) scrollMap(300);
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
