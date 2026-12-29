import { state } from './state.js';
import { mtRatio } from './api.js';
import { kvkStats } from './kvk.js';

// T11 TG8 in all three troop types is worth this many Mystic Trial points; T10 or lower is worth 0.
export const TROOP_MAX = 100;
const T10 = 100, T11_TG8 = 118; // same scale as kvkStats: tier * 10 + TG
const NEIGHBOURS = 5;

function troopPoints(m){
  const st = kvkStats(m);
  const known = [st.inf, st.cav, st.arc].filter(v => v > 0);
  if (!known.length) return null;
  const avg = known.reduce((a, v) => a + Math.min(1, Math.max(0, v - T10) / (T11_TG8 - T10)), 0) / known.length;
  return Math.round(avg * TROOP_MAX);
}

// Strength of every member in Mystic Trial points, for placing players in one battle type:
//   TA: MT + troops. Troops only decide between players whose MT is within TROOP_MAX.
//   SL: average of MT and Power (converted to MT points) + troops.
// Unknown troops are not zero: such a player gets the average of the players closest by MT.
export function battleScores(kind){
  const ms = state.members, ratio = mtRatio(ms), out = new Map();
  const known = [];
  const pts = new Map(ms.map(m => {
    const p = troopPoints(m);
    if (p != null) known.push({ mt: m.mtSort || 0, p });
    return [m, p];
  }));
  ms.forEach(m => {
    const mt = m.mtSort || 0;
    let troops = pts.get(m);
    const guess = troops == null && known.length > 0;
    if (troops == null){
      const near = guess ? known.slice().sort((a, b) => Math.abs(a.mt - mt) - Math.abs(b.mt - mt)).slice(0, NEIGHBOURS) : [];
      troops = near.length ? Math.round(near.reduce((a, x) => a + x.p, 0) / near.length) : 0;
    }
    const base = kind === 'sl' && ratio && m.power > 0 ? Math.round((mt + m.power * ratio) / 2) : mt;
    out.set(m, { score: base + troops, troops, guess });
  });
  return out;
}

export function byScore(scores){
  const s = m => (scores.get(m) || { score: 0 }).score;
  return (a, b) => (s(b) - s(a)) || (b.power - a.power) || a.name.localeCompare(b.name);
}

export function noTroopsText(ms, scores){
  const names = ms.filter(m => scores.has(m) && scores.get(m).guess).map(m => m.name);
  if (!names.length) return '';
  return 'No troop levels for ' + names.slice(0, 6).join(', ') + (names.length > 6 ? ' +' + (names.length - 6) : '') +
    ': troops guessed from players with similar MT.';
}
