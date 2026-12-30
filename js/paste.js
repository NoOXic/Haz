import { el, clear, norm, toast } from './state.js';

// Map common Greek/Cyrillic stylized characters players use in Kingshot names (e.g. "BΞAT 69" -> "beat 69")
const HOMOGLYPHS = {
  'ξ': 'e', 'σ': 'e', 'ε': 'e', 'δ': 'a', 'λ': 'a', 'α': 'a', 'ω': 'o', 'ο': 'o', 'φ': 'o',
  'ρ': 'p', 'τ': 't', 'κ': 'k', 'μ': 'm', 'ν': 'n', 'ι': 'i', 'χ': 'x', 'β': 'b',
  'а': 'a', 'в': 'b', 'с': 'c', 'е': 'e', 'н': 'h', 'к': 'k', 'м': 'm', 'о': 'o', 'р': 'p', 'т': 't', 'х': 'x', 'і': 'i', 'у': 'y'
};

export function foldName(s){
  let out = String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let res = '';
  for (let i = 0; i < out.length; i++) res += HOMOGLYPHS[out[i]] || out[i];
  return res.trim();
}

function alnumKey(s){
  return foldName(s).replace(/[^a-z0-9]/g, '');
}

function editDist(a, b){
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  if (Math.abs(m - n) > 2) return 3;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++){
    cur[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++){
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev; prev = cur; cur = tmp;
  }
  return prev[n];
}

const SKIP_HEADING = /^(?:yes|no|accepted|declined|tentative|maybe|full|start|end|playing|bench|subs?|reserve|players?|total\b.*|squad\b.*|\d+)$/i;

export function parseDiscordNames(raw){
  const out = [];
  String(raw || '').split(/[\r\n,;|•]+/).forEach(chunk => {
    let s = chunk.trim();
    if (!s) return;
    // Strip leading bullets, numbering, checkmarks, emojis, @mentions, and clan tags
    s = s.replace(/^[\s\-*•◦▪▫►▸✅✓✔☑☐⭕🟢🟡🔵🔴★☆🔥⚔️🛡️]+/u, '');
    s = s.replace(/^\d+\s*[.):\-]\s*/, '');
    s = s.replace(/^@+/, '');
    s = s.replace(/^[\[\(【]\s*haz\s*[\]\)】]\s*/i, '');
    // Strip trailing parenthetical notes or dash stats (e.g. "Alice (Full)", "Bob — 120M")
    s = s.replace(/\s*\([^)]{1,24}\)\s*$/, '');
    s = s.replace(/\s+[—–-]\s+.*$/, '');
    s = s.trim();
    if (!s || SKIP_HEADING.test(s)) return;
    out.push(s);
  });
  return out;
}

function buildMemberIndex(members){
  return (members || []).map(m => ({
    m,
    nm: norm(m.name).trim(),
    fold: foldName(m.name),
    key: alnumKey(m.name)
  }));
}

export function matchMemberName(tok, membersOrIdx){
  const idx = Array.isArray(membersOrIdx) && membersOrIdx.length && membersOrIdx[0] && 'm' in membersOrIdx[0] && 'key' in membersOrIdx[0]
    ? membersOrIdx : buildMemberIndex(membersOrIdx);
  const tNorm = norm(tok).trim();
  const tFold = foldName(tok);
  const tKey = alnumKey(tok);
  if (!tNorm) return null;

  let hit = idx.find(x => x.nm === tNorm);
  const exact = !!hit;

  if (!hit && tFold) hit = idx.find(x => x.fold === tFold);
  if (!hit && tKey) hit = idx.find(x => x.key === tKey);

  if (!hit && tKey.length >= 3){
    const pref = idx.filter(x => x.key.startsWith(tKey));
    if (pref.length === 1) hit = pref[0];
  }
  if (!hit && tKey.length >= 3){
    const sub = idx.filter(x => x.key.indexOf(tKey) >= 0 || (x.key.length >= 3 && tKey.indexOf(x.key) >= 0));
    if (sub.length === 1) hit = sub[0];
  }
  if (!hit && tKey.length >= 4){
    const maxD = tKey.length >= 7 ? 2 : 1;
    let best = null, bestD = maxD + 1, tied = false;
    idx.forEach(x => {
      if (!x.key) return;
      const d = editDist(tKey, x.key);
      if (d < bestD){ best = x; bestD = d; tied = false; }
      else if (d === bestD){ tied = true; }
    });
    if (best && !tied && bestD <= maxD) hit = best;
  }

  return hit ? { m: hit.m, exact } : null;
}

export function matchDiscordNames(raw, members){
  const tokens = parseDiscordNames(raw);
  const idx = buildMemberIndex(members);

  const seen = {};
  const matched = [];
  const unmatched = [];

  tokens.forEach(tok => {
    const tNorm = norm(tok).trim();
    if (!tNorm) return;
    const hit = matchMemberName(tok, idx);
    if (hit){
      if (!seen[hit.m.name]){
        seen[hit.m.name] = 1;
        matched.push({ raw: tok, m: hit.m, exact: hit.exact });
      }
    } else {
      unmatched.push(tok);
    }
  });

  return { matched, unmatched };
}

/**
 * Reusable collapsible "Paste Discord list" widget for R4/R5 (KvK, Swordland, Clash).
 * opts: { title, hint, actions: [{v, t}], defaultAction, members, isAlready(m, act), onApply(list, act, onProgress) }
 */
export function pasteListBox(opts){
  let open = !!opts.open;
  let act = opts.defaultAction != null ? opts.defaultAction : (opts.actions && opts.actions[0] ? opts.actions[0].v : '');
  let busy = false;

  const det = opts.inline
    ? el('div', { style: 'margin-top:6px' })
    : el('details', { cls: 'card', open: open ? '' : null });
  if (!opts.inline){
    det.addEventListener('toggle', () => {
      open = det.open;
      if (opts.onToggle) opts.onToggle(det.open);
    });
    det.appendChild(el('summary', { style: 'cursor:pointer;font-weight:700', text: opts.title || 'Paste Discord list' }));
  }
  if (opts.hint) det.appendChild(el('p', { cls: 'small muted', style: 'margin:8px 0 6px', text: opts.hint }));

  const actBar = el('div', { cls: 'chips chips-wrap', style: 'margin:6px 0' });
  const drawActs = () => {
    clear(actBar);
    (opts.actions || []).forEach(a => {
      actBar.appendChild(el('button', {
        type: 'button',
        cls: 'chip' + (act === a.v ? ' on' : ''),
        text: a.t,
        onclick(){ act = a.v; drawActs(); drawPreview(); }
      }));
    });
  };
  if (opts.actions && opts.actions.length) det.appendChild(actBar);

  const ta = el('textarea', {
    rows: '4',
    placeholder: 'Paste player names from Discord (one per line or comma-separated)…',
    'aria-label': opts.title || 'Paste Discord list'
  });
  const preview = el('div', { style: 'margin-top:8px' });
  const btnRow = el('div', { cls: 'btns', style: 'margin-top:8px' });
  const applyBtn = el('button', { type: 'button', cls: 'btn', text: 'Apply' });
  const clearBtn = el('button', { type: 'button', cls: 'btn ghost', text: 'Clear', onclick(){ ta.value = ''; drawPreview(); } });
  btnRow.appendChild(applyBtn);
  btnRow.appendChild(clearBtn);

  let curRes = { matched: [], unmatched: [] };
  const drawPreview = () => {
    clear(preview);
    curRes = matchDiscordNames(ta.value, opts.members || []);
    const todo = opts.isAlready
      ? curRes.matched.filter(x => !opts.isAlready(x.m, act))
      : curRes.matched;
    const removals = opts.getRemovals ? (opts.getRemovals(curRes.matched.map(x => x.m), act) || []) : [];

    if (!ta.value.trim()){
      applyBtn.disabled = true;
      applyBtn.textContent = 'Apply';
      return;
    }

    const alreadyN = curRes.matched.length - todo.length;
    preview.appendChild(el('div', {
      cls: 'ck ' + (curRes.matched.length ? 'ok' : 'warn'),
      text: 'Matched ' + curRes.matched.length +
        (alreadyN ? ' (' + alreadyN + ' already set, ' + todo.length + ' to update)' : (todo.length ? ' (' + todo.length + ' to update)' : '')) +
        (removals.length ? ' · to remove: ' + removals.length : '') +
        (curRes.unmatched.length ? ' · Not found: ' + curRes.unmatched.length : '')
    }));

    if (curRes.matched.length){
      const names = curRes.matched.map(x => x.exact ? x.m.name : (x.raw + ' → ' + x.m.name)).join(', ');
      preview.appendChild(el('div', { cls: 'small muted', style: 'margin-top:4px', text: names }));
    }
    if (removals.length){
      preview.appendChild(el('div', {
        cls: 'small',
        style: 'margin-top:4px;color:var(--gold);font-weight:700',
        text: 'Will remove from this legion (' + removals.length + '): ' + removals.map(m => m.name).join(', ')
      }));
    }
    if (curRes.unmatched.length){
      preview.appendChild(el('div', {
        cls: 'small',
        style: 'margin-top:4px;color:var(--no);font-weight:700',
        text: 'Not found: ' + curRes.unmatched.join(', ')
      }));
    }

    const totalOps = todo.length + removals.length;
    const blockReplace = removals.length > 0 && (!curRes.matched.length || curRes.unmatched.length > 0);
    if (blockReplace){
      preview.appendChild(el('div', {
        cls: 'small',
        style: 'margin-top:6px;color:var(--no);font-weight:700',
        text: !curRes.matched.length
          ? 'Replace blocked: no recognized players in the pasted text.'
          : 'Replace blocked: fix or remove unrecognized names above so nobody gets removed by mistake.'
      }));
    }
    applyBtn.disabled = busy || !totalOps || blockReplace;
    const actLbl = (opts.actions || []).filter(a => a.v === act)[0];
    applyBtn.textContent = blockReplace
      ? (!curRes.matched.length ? 'No recognized players' : 'Fix unrecognized names before Replace')
      : totalOps
        ? 'Apply ' + (actLbl ? '"' + actLbl.t + '" ' : '') + '(' + totalOps + ' change' + (totalOps > 1 ? 's' : '') + ')'
        : 'Everyone already matches ✓';
  };

  applyBtn.addEventListener('click', async () => {
    if (busy) return;
    const todo = opts.isAlready
      ? curRes.matched.filter(x => !opts.isAlready(x.m, act))
      : curRes.matched;
    const removals = opts.getRemovals ? (opts.getRemovals(curRes.matched.map(x => x.m), act) || []) : [];
    if (removals.length > 0 && (!curRes.matched.length || curRes.unmatched.length > 0)) return;
    if (!todo.length && !removals.length) return;
    busy = true;
    applyBtn.disabled = true;
    if (det && typeof det.setAttribute === 'function') det.setAttribute('data-busy', '1');
    try {
      await opts.onApply(todo.map(x => x.m), act, (done, total) => {
        applyBtn.textContent = 'Saving ' + done + '/' + total + '…';
      }, removals);
      ta.value = '';
    } catch (e) {
      toast((e && e.message) || 'Error', true);
    } finally {
      busy = false;
      if (det && typeof det.removeAttribute === 'function') det.removeAttribute('data-busy');
      drawPreview();
    }
  });

  ta.addEventListener('input', drawPreview);
  drawActs();
  det.appendChild(ta);
  det.appendChild(preview);
  det.appendChild(btnRow);
  drawPreview();
  return det;
}
