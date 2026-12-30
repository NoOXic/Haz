/* ======= SETTINGS: paste your Apps Script web-app URL here ======= */
export let API_URL = "https://script.google.com/macros/s/AKfycbxa6wQw18kR753QNDlCTdvJKP019cvhN3o-K2HL1i6_cVqd7Cr5ksq6bQolszozpYiWUg/exec";
export function setApiUrl(url){ API_URL = url; }

export const EVENTS = [
  {k:'ta14', label:'TA 14:00 · Legion 1', short:'TA 14:00', utcHour:14},
  {k:'ta19', label:'TA 19:00 · Legion 2', short:'TA 19:00', utcHour:19}
];
export const TA_MAX = 30;
export const TA_SUBS = 10;
export const TA_CMD = 2;
export const TA_SEATS = [
  'M','M','M','M','M','M', 'S1','S1','S1','S1','S1','S1', 'R','R', 'F','F','F','F',
  'S2','S2','S2','S2','S2','S2', 'F','F', 'R','R', 'R','R'
];
export const PIN_CODES = ['CMD','L1M','L2M','L3M','L4M','L5M','L6M','L1S','L2S','L3S','L4S','L5S','L6S','SF','RT1','RT2','SUB'];
export const PIN_LABEL = {
  '':'Auto', CMD:'Commander', SF:'Special Force', RT1:'Reaction 1', RT2:'Reaction 2', SUB:'Substitute',
  L1M:'L1 Main', L1S:'L1 Supporter', L2M:'L2 Main', L2S:'L2 Supporter',
  L3M:'L3 Main', L3S:'L3 Supporter', L4M:'L4 Main', L4S:'L4 Supporter',
  L5M:'L5 Main', L5S:'L5 Supporter', L6M:'L6 Main', L6S:'L6 Supporter'
};
export const GROUP_KEYS = ['ALL','CMD','L1','L2','L3','L4','L5','L6','UP','LO','SF','RT1','RT2'];
export const RV_LANES = ['L1','L2','L3','L4','L5','L6'];
export const RV_OURS = ['30','31','27','28','18','19'];

/* ===== TRI-ALLIANCE CLASH: map + HAZ plan (checked against the in-game map) ===== */
// Label positions on the map image (2264 x 1652 frame). Buildings sit ~50px below the label.
export const MAP_W = 2264;
export const MAP_H = 1652;
export const MAP_IMG = 'map.webp';

export const MAP_POS = {
  B1:[152,488],B2:[325,352],B3:[290,483],B4:[215,603],B5:[505,225],B6:[395,412],B7:[390,545],B8:[357,675],
  B9:[670,120],B10:[467,373],B11:[460,617],B12:[480,778],B13:[855,128],B14:[640,258],B15:[567,410],B16:[562,532],
  B17:[583,693],B18:[355,888],B19:[1052,178],B20:[967,198],B21:[688,343],B22:[648,490],B23:[688,637],B24:[877,286],
  B25:[783,402],B26:[790,568],B27:[715,752],B28:[1043,322],B29:[900,493],B30:[985,455],B31:[900,605],
  C1:[2120,487],C2:[2018,617],C3:[1993,483],C4:[1910,316],C5:[1903,688],C6:[1893,538],C7:[1935,440],C8:[1757,205],
  C9:[1793,778],C10:[1805,605],C11:[1797,367],C12:[1583,186],C13:[1667,872],C14:[1700,696],C15:[1707,527],C16:[1717,404],
  C17:[1676,253],C18:[1415,187],C19:[1835,990],C20:[1577,778],C21:[1577,638],C22:[1617,483],C23:[1570,330],C24:[1460,716],
  C25:[1492,563],C26:[1492,404],C27:[1407,320],C28:[1447,830],C29:[1367,485],C30:[1360,605],C31:[1240,463],
  A1:[1140,1520],A2:[970,1393],A3:[1155,1374],A4:[1293,1407],A5:[857,1316],A6:[1060,1305],A7:[1247,1300],A8:[1440,1307],
  A9:[717,1230],A10:[972,1245],A11:[1330,1250],A12:[1567,1220],A13:[593,1160],A14:[815,1165],A15:[1063,1167],A16:[1240,1169],
  A17:[1465,1150],A18:[1693,1288],A19:[338,1128],A20:[690,1093],A21:[930,1095],A22:[1150,1115],A23:[1367,1087],A24:[808,1008],
  A25:[1022,1020],A26:[1283,1025],A27:[1460,1035],A28:[933,920],A29:[1150,935],A30:[1048,862],A31:[1250,873],
  T0:[1150,640]
};

export const MAP_VAL = (function(){
  const base = {1:1800,24:1800, 13:600,21:600,22:600,23:600,29:600,
    2:180,3:180,4:180,9:180,10:180,11:180,12:180,25:180,26:180};
  const v = {T0:1800};
  ['A','B','C'].forEach(s => { for (let i=1;i<=31;i++) v[s+i] = base[i] || 60; });
  v.A22 = 180; v.A23 = 180;
  return v;
})();

export const MAP_INTRA = [
  [1,2],[1,3],[1,4],[2,5],[3,6],[3,7],[4,8],[5,9],[6,10],[7,11],[8,12],[9,13],[9,14],[10,15],
  [11,16],[12,17],[12,18],[13,19],[13,20],[14,21],[15,21],[15,22],[16,22],[16,23],[17,23],[20,24],[21,24],
  [21,25],[22,25],[22,26],[23,26],[23,27],[24,28],[25,29],[26,29],[29,30],[29,31]
];
export const SECTOR_L = {B:'A', A:'C', C:'B'};
export const SECTOR_U = {B:'C', A:'B', C:'A'};

export const MAP_EDGES = (function(){
  const e = [], seen = {};
  function add(a,b,x){ const k = a<b ? a+'|'+b : b+'|'+a; if (seen[k]) return; seen[k]=1; e.push([a,b,x]); }
  ['A','B','C'].forEach(s => {
    MAP_INTRA.forEach(p => add(s+p[0], s+p[1], false));
    add(s+'18', SECTOR_L[s]+'19', true);
    add(s+'27', SECTOR_L[s]+'28', true);
    add(s+'31', SECTOR_L[s]+'30', true);
    add(s+'30','T0',true);
    add(s+'31','T0',true);
  });
  return e;
})();

export const MAP_ADJ = (function(){
  const a = {};
  MAP_EDGES.forEach(x => { (a[x[0]]=a[x[0]]||[]).push(x[1]); (a[x[1]]=a[x[1]]||[]).push(x[0]); });
  return a;
})();

export function mapResolve(code, home){
  if (code === 'T0') return 'T0';
  const p = code[0], n = code.slice(1);
  return (p === 'H' ? home : p === 'U' ? SECTOR_U[home] : SECTOR_L[home]) + n;
}

export const NODE_NOTE = {
  1:'HQ · revive point', 24:'Garrison · opens at 20:00', 29:'Cutoff · only road to Temple pads 30 / 31',
  30:'Temple pad', 31:'Temple pad', 18:'Border pad', 19:'Border pad', 27:'Border pad', 28:'Border pad'
};

export const TA_GROUPS = {
  CMD: {name:'Commanders', short:'CMD', tier:'cmd', color:'#e2b45a',
    job:'Buffs and Captain energy only. Online all 60 minutes. Watch all 12 crossings.',
    routes:{2:['H1'],3:['H1'],4:['H1']}, target:{2:'H1',3:'H1',4:'H1'}, anchor:{2:'H1',3:'H1',4:'H1'},
    orders:{
      2:'Captain slots: Lanes 1 and 2 first (crossings next to the Temple), then the Special Force. Check in chat that all 6 of our crossings are taken.',
      3:'Every few minutes check the 6 enemy crossings. Send SF, RT1 or RT2 where one is lost. 20:00: remind Lane 4 to go 24 → 28. At 38:00 call "FULL RESET".',
      4:'The Temple has no Captain slots. Keep crowns on the U31 and L30 holders. Use the strongest buffs now.'}},
  L1: {name:'Lane 1 · Crossing 30 → U31', short:'L1', tier:'strike', color:'#f5b83d',
    job:'Takes our 30 and the enemy U31 next to the Temple. Holds U31 to 60:00.',
    routes:{2:['H1','H3','H6','H10','H15','H22','H25','H29','H30','U31'], 3:['H30','U31'], 4:['H30','U31']},
    target:{2:'U31',3:'U31',4:'U31'}, anchor:{2:'H30',3:'H30',4:'H30'},
    orders:{
      2:'March as one column with Lane 2 and SF: 1 → 3 → 6 → 10 → 15 → 22 (more than 5 squads = skip buildings). Then 25 → 29 → 30. Take our 30, every player leaves 1 march there, the other 2 attack U31 at once.',
      3:'Hold U31. It is the upper rival\'s pad next to the Temple. Never leave 30 empty. 38:00: Conscript on 30.',
      4:'Keep U31 and 30 until 60:00. U31 is our second road into the Temple.'}},
  L2: {name:'Lane 2 · Crossing 31 → L30', short:'L2', tier:'strike', color:'#f08a3c',
    job:'Takes our 31 and the enemy L30 next to the Temple. Holds L30 to 60:00.',
    routes:{2:['H1','H3','H6','H10','H15','H22','H26','H29','H31','L30'], 3:['H31','L30'], 4:['H31','L30']},
    target:{2:'L30',3:'L30',4:'L30'}, anchor:{2:'H31',3:'H31',4:'H31'},
    orders:{
      2:'March as one column with Lane 1 and SF: 1 → 3 → 6 → 10 → 15 → 22. Then 26 → 29 → 31. Take our 31, every player leaves 1 march there, the other 2 attack L30. The 1–2 players marked ↔ go back from 22 and take 16, 11, 7 and 26.',
      3:'Hold L30. It is the lower rival\'s pad next to the Temple. Never leave 31 empty. 38:00: Conscript on 31.',
      4:'Keep L30 and 31 until 60:00. L30 is our second road into the Temple.'}},
  L3: {name:'Lane 3 · Crossing 27 → L28', short:'L3', tier:'strike', color:'#e86a5b',
    job:'Takes our 27 and the enemy L28. Holds it until the Temple opens.',
    routes:{2:['H1','H4','H8','H12','H17','H23','H27','L28'], 3:['H27','L28'], 4:['L28','H27','H23','H26','H29','H31','T0']},
    target:{2:'L28',3:'L28',4:'T0'}, anchor:{2:'H27',3:'H27',4:'H27'},
    orders:{
      2:'Take our 27. Every player leaves 1 march on 27. The other 2 marches attack L28 at once.',
      3:'Hold L28. Do not go deeper into enemy land. 38:00: Conscript on 27, then start walking to the Temple.',
      4:'40:00: the 2 attack marches go 27 → 23 → 26 → 29 → 31 → Temple. 1 march stays on 27.'}},
  L4: {name:'Lane 4 · Crossing 28 → U27', short:'L4', tier:'hold', color:'#4fc4c9',
    job:'Our 28 can only be reached through Garrison 24, which opens at 20:00. Waits on 21 until then.',
    routes:{2:['H1','H2','H5','H9','H14','H21'], 3:['H21','H24','H28','U27'], 4:['U27','H28','H24','H21','H25','H29','H30','T0']},
    target:{2:'H21',3:'U27',4:'T0'}, anchor:{2:'H14',3:'H28',4:'H28'},
    orders:{
      2:'Take 21 and wait next to 24. Our 28 opens only through Garrison 24 at 20:00. Help Lane 1 at 30 if they call.',
      3:'20:00: go 24 → 28 at once. Every player leaves 1 march on 28. The other 2 marches attack U27. Do not stay to fight for 24.',
      4:'40:00: the 2 attack marches go 28 → 24 → 21 → 25 → 29 → 30 → Temple. 1 march stays on 28.'}},
  L5: {name:'Lane 5 · Crossing 18 → L19', short:'L5', tier:'hold', color:'#5b9cf0',
    job:'Takes our bridge 18 and the enemy L19. Holds it until the Temple opens.',
    routes:{2:['H1','H4','H8','H12','H18','L19'], 3:['H18','L19'], 4:['L19','H18','H12','H17','H23','H26','H29','H31','T0']},
    target:{2:'L19',3:'L19',4:'T0'}, anchor:{2:'H18',3:'H18',4:'H18'},
    orders:{
      2:'Take our 18. Every player leaves 1 march on 18. The other 2 marches attack L19 at once.',
      3:'Hold L19. Do not go deeper. 38:00: Conscript on 18, then start walking: the Temple is 8 steps away.',
      4:'40:00: the 2 attack marches go 18 → 12 → 17 → 23 → 26 → 29 → 31 → Temple. 1 march stays on 18.'}},
  L6: {name:'Lane 6 · Crossing 19 → U18', short:'L6', tier:'hold', color:'#8aa3ff',
    job:'Takes our 19 and the enemy U18. Holds it until the Temple opens.',
    routes:{2:['H1','H2','H5','H9','H13','H19','U18'], 3:['H19','U18'], 4:['U18','H19','H13','H20','H24','H21','H25','H29','H30','T0']},
    target:{2:'U18',3:'U18',4:'T0'}, anchor:{2:'H19',3:'H19',4:'H19'},
    orders:{
      2:'Take our 19. Every player leaves 1 march on 19. The other 2 marches attack U18 at once.',
      3:'Hold U18. Do not go deeper. 38:00: Conscript on 19, then start walking: the Temple is far from 19.',
      4:'40:00: the 2 attack marches go 19 → 13 → 20 → 24 → 21 → 25 → 29 → 30 → Temple. 1 march stays on 19.'}},
  UP: {name:'Upper Wing · Crossings 19 → U18 & 28 → U27', short:'UP', tier:'hold', color:'#4fc4c9',
    job:'Compact upper flank (Lanes 4 + 6): takes 19 → U18 at start, then opens 24 → 28 → U27 at 20:00.',
    routes:{2:['H1','H2','H5','H9','H13','H19','U18'], 3:['H13','H20','H24','H28','U27'], 4:['U27','H28','H24','H21','H25','H29','H30','T0']},
    target:{2:'U18',3:'U27',4:'T0'}, anchor:{2:'H19',3:'H28',4:'H28'},
    orders:{
      2:'March together along the upper road: 1 → 2 → 5 → 9 → 13 → 19 → U18. Leave 1 march on 19, push U18 together. Help Lane 1 at 30 if needed.',
      3:'20:00: Garrison 24 opens. Keep 1–2 players holding 19/U18; the rest go 13 → 20 → 24 → 28 → U27 together. Never leave 19 or 28 empty. 38:00: Conscript and start walking to the Temple.',
      4:'40:00: leave 1 march on 19 and 28, send attack marches 28 → 24 → 21 → 25 → 29 → 30 → Temple.'}},
  LO: {name:'Lower Wing · Crossings 27 → L28 & 18 → L19', short:'LO', tier:'hold', color:'#e86a5b',
    job:'Compact lower flank (Lanes 3 + 5): controls hub 12, holds both 27 → L28 and 18 → L19 together.',
    routes:{2:['H1','H4','H8','H12','H17','H23','H27','L28'], 3:['H12','H18','L19'], 4:['L28','H27','H23','H26','H29','H31','T0']},
    target:{2:'L28',3:'L19',4:'T0'}, anchor:{2:'H27',3:'H18',4:'H27'},
    orders:{
      2:'March together to hub 12: 1 → 4 → 8 → 12. 1–2 players branch 12 → 18 → L19; the main group pushes 12 → 17 → 23 → 27 → L28. Leave 1 march on our crossings.',
      3:'Hold both L28 and L19 via hub 12. Shift extra marches to whichever lower crossing is under pressure. 38:00: Conscript on 27/18 and start walking to the Temple.',
      4:'40:00: leave 1 march on 27 and 18, send attack marches 27 → 23 → 26 → 29 → 31 → Temple.'}},
  SF: {name:'Special Force', short:'SF', tier:'sf', color:'#c77ddc',
    job:'6 players, 18 squads, always together. Hammer for the hardest enemy crossing, first wave into the Temple.',
    routes:{2:['H1','H3','H6','H10','H15','H22','H25','H29'], 3:['H29','H30','U31'], 4:['U31','T0']},
    target:{2:'H29',3:'U31',4:'T0'}, anchor:{2:'H25',3:'H29',4:'U31'},
    orders:{
      2:'March as one column with Lanes 1 and 2: 1 → 3 → 6 → 10 → 15 → 22 → 25 → 29. 29 is the hub for both Temple crossings. Help Lane 1 (U31) or Lane 2 (L30), whichever is harder.',
      3:'Stay with 18 squads where the fight is. Retake any enemy crossing we lose, Temple side first (U31, L30). With more than 5 squads on a building you can skip it.',
      4:'40:00: first wave into the Temple from U31 or L30.'}},
  RT1: {name:'Reaction Team 1', short:'RT1', tier:'rt', color:'#3fb27f',
    job:'Upper side: backs up Lanes 1, 4 and 6 (U31, U27, U18).',
    routes:{2:['H1','H2','H5','H9','H13'], 3:['H13','H20','H24'], 4:['H24','H21','H25','H29','H30','T0']},
    target:{2:'H13',3:'H24',4:'T0'}, anchor:{2:'H9',3:'H20',4:'H30'},
    orders:{
      2:'Stand on 13 next to our 19. Retake 19 or 30 if the enemy snipes them. Help Lane 6 break U18.',
      3:'From 20:00 stand on 24 next to our 28. Help Lane 4 break U27. Plug any upper crossing we lose.',
      4:'40:00: 24 → 21 → 25 → 29 → 30 → Temple. Keep the Temple queue at 11+ marches.'}},
  RT2: {name:'Reaction Team 2', short:'RT2', tier:'rt', color:'#7bd88f',
    job:'Lower side: backs up Lanes 2, 3 and 5 (L30, L28, L19).',
    routes:{2:['H1','H4','H8','H12'], 3:['H12','H17','H23'], 4:['H23','H26','H29','H31','T0']},
    target:{2:'H12',3:'H23',4:'T0'}, anchor:{2:'H8',3:'H17',4:'H31'},
    orders:{
      2:'Stand on 12 next to our 18. Retake 18 or 27 if the enemy snipes them. Help Lane 5 break L19.',
      3:'Stand on 23 next to our 27. Help Lane 3 hold L28. Plug any lower crossing we lose.',
      4:'40:00: 23 → 26 → 29 → 31 → Temple. Keep the Temple queue at 11+ marches.'}}
};

export const TA_PHASE_LABEL = {2:'03–20 min', 3:'20–40 min', 4:'40–60 min'};
export const TA_PHASE_NAME = {2:'Seize', 3:'Crossings', 4:'Temple'};
export const TA_TIMELINE = [
  ['00:00','Prep','R4/R5 mark our 6 crossings'],
  ['03:00','Seize','Take our 6 crossings, 1 march stays on each'],
  ['03:00+','Cross','2 marches attack the enemy crossing opposite'],
  ['20:00','Garrisons open','Lane 4: 24 → 28 → U27. No fight for 24'],
  ['38:00','FULL RESET','Conscript, far lanes start to the Temple'],
  ['40:00','Temple','Keep U31 + L30, everyone else in'],
  ['60:00','End','Hold the Temple, U31 and L30']
];

export const PREP = [
  '3 squads set: 1 whale + 2 utility, no Diana or blue heroes',
  'Working buffs on: pet, position, territory, outpost, city combat',
  'Did not waste deployment capacity or march speed buffs',
  'I know my role, my crossing and the enemy crossing I attack',
  'I know: 1 march stays home, 2 attack, 38:00 FULL RESET'
];

export const BEAR_RING = {0:1, 1:2, 2:2, 3:3, 4:3, 5:4, 6:4, 7:5};
export const BEAR_STALE_DAYS = 30;
export const BEAR_GRID = {"cols":[4,30],"rows":[5,22],"traps":[{"n":1,"c":20,"r":11,"w":3,"h":3,"t":"19:00"},{"n":2,"c":11,"r":11,"w":3,"h":3,"t":"14:00"}],"nodes":[{"n":"Stone","c":18,"r":5,"w":2,"h":2},{"n":"Wood","c":13,"r":21,"w":2,"h":2}],"banners":[{"c":16,"r":7},{"c":30,"r":9},{"c":10,"r":11},{"c":23,"r":11},{"c":10,"r":14},{"c":13,"r":14},{"c":20,"r":14},{"c":23,"r":14},{"c":30,"r":14},{"c":10,"r":21},{"c":16,"r":21},{"c":23,"r":21}],"slots":[{"id":1,"c":4,"r":7,"d1":14,"d2":5,"zone":"t2"},{"id":2,"c":6,"r":7,"d1":12,"d2":3,"zone":"t2"},{"id":3,"c":8,"r":7,"d1":10,"d2":2,"zone":"t2"},{"id":4,"c":10,"r":7,"d1":8,"d2":2,"zone":"t2"},{"id":5,"c":12,"r":7,"d1":6,"d2":2,"zone":"t2"},{"id":6,"c":14,"r":7,"d1":4,"d2":2,"zone":"both"},{"id":7,"c":18,"r":7,"d1":2,"d2":4,"zone":"both"},{"id":8,"c":20,"r":7,"d1":2,"d2":6,"zone":"t1"},{"id":9,"c":22,"r":7,"d1":2,"d2":8,"zone":"t1"},{"id":10,"c":24,"r":7,"d1":2,"d2":10,"zone":"t1"},{"id":11,"c":26,"r":7,"d1":3,"d2":12,"zone":"t1"},{"id":12,"c":28,"r":7,"d1":5,"d2":14,"zone":"t1"},{"id":13,"c":4,"r":9,"d1":14,"d2":5,"zone":"t2"},{"id":14,"c":6,"r":9,"d1":12,"d2":3,"zone":"t2"},{"id":15,"c":8,"r":9,"d1":10,"d2":1,"zone":"t2"},{"id":16,"c":10,"r":9,"d1":8,"d2":0,"zone":"t2"},{"id":17,"c":12,"r":9,"d1":6,"d2":0,"zone":"t2"},{"id":18,"c":14,"r":9,"d1":4,"d2":0,"zone":"both"},{"id":19,"c":16,"r":9,"d1":2,"d2":2,"zone":"both"},{"id":20,"c":18,"r":9,"d1":0,"d2":4,"zone":"both"},{"id":21,"c":20,"r":9,"d1":0,"d2":6,"zone":"t1"},{"id":22,"c":22,"r":9,"d1":0,"d2":8,"zone":"t1"},{"id":23,"c":24,"r":9,"d1":1,"d2":10,"zone":"t1"},{"id":24,"c":26,"r":9,"d1":3,"d2":12,"zone":"t1"},{"id":25,"c":28,"r":9,"d1":5,"d2":14,"zone":"t1"},{"id":26,"c":4,"r":11,"d1":14,"d2":5,"zone":"t2"},{"id":27,"c":6,"r":11,"d1":12,"d2":3,"zone":"t2"},{"id":28,"c":8,"r":11,"d1":10,"d2":1,"zone":"t2"},{"id":29,"c":14,"r":11,"d1":4,"d2":0,"zone":"both"},{"id":30,"c":16,"r":11,"d1":2,"d2":2,"zone":"both"},{"id":31,"c":18,"r":11,"d1":0,"d2":4,"zone":"both"},{"id":32,"c":24,"r":11,"d1":1,"d2":10,"zone":"t1"},{"id":33,"c":26,"r":11,"d1":3,"d2":12,"zone":"t1"},{"id":34,"c":28,"r":11,"d1":5,"d2":14,"zone":"t1"},{"id":35,"c":4,"r":13,"d1":14,"d2":5,"zone":"t2"},{"id":36,"c":6,"r":13,"d1":12,"d2":3,"zone":"t2"},{"id":37,"c":8,"r":13,"d1":10,"d2":1,"zone":"t2"},{"id":38,"c":14,"r":13,"d1":4,"d2":0,"zone":"both"},{"id":39,"c":16,"r":13,"d1":2,"d2":2,"zone":"both"},{"id":40,"c":18,"r":13,"d1":0,"d2":4,"zone":"both"},{"id":41,"c":24,"r":13,"d1":1,"d2":10,"zone":"t1"},{"id":42,"c":26,"r":13,"d1":3,"d2":12,"zone":"t1"},{"id":43,"c":28,"r":13,"d1":5,"d2":14,"zone":"t1"},{"id":44,"c":4,"r":15,"d1":14,"d2":5,"zone":"t2"},{"id":45,"c":6,"r":15,"d1":12,"d2":3,"zone":"t2"},{"id":46,"c":8,"r":15,"d1":10,"d2":1,"zone":"t2"},{"id":47,"c":10,"r":15,"d1":8,"d2":1,"zone":"t2"},{"id":48,"c":12,"r":15,"d1":6,"d2":1,"zone":"t2"},{"id":49,"c":14,"r":15,"d1":4,"d2":1,"zone":"both"},{"id":50,"c":16,"r":15,"d1":2,"d2":2,"zone":"both"},{"id":51,"c":18,"r":15,"d1":1,"d2":4,"zone":"both"},{"id":52,"c":20,"r":15,"d1":1,"d2":6,"zone":"t1"},{"id":53,"c":22,"r":15,"d1":1,"d2":8,"zone":"t1"},{"id":54,"c":24,"r":15,"d1":1,"d2":10,"zone":"t1"},{"id":55,"c":26,"r":15,"d1":3,"d2":12,"zone":"t1"},{"id":56,"c":28,"r":15,"d1":5,"d2":14,"zone":"t1"},{"id":57,"c":4,"r":17,"d1":14,"d2":5,"zone":"t2"},{"id":58,"c":6,"r":17,"d1":12,"d2":3,"zone":"t2"},{"id":59,"c":8,"r":17,"d1":10,"d2":3,"zone":"t2"},{"id":60,"c":10,"r":17,"d1":8,"d2":3,"zone":"t2"},{"id":61,"c":12,"r":17,"d1":6,"d2":3,"zone":"t2"},{"id":62,"c":14,"r":17,"d1":4,"d2":3,"zone":"both"},{"id":63,"c":16,"r":17,"d1":3,"d2":3,"zone":"both"},{"id":64,"c":18,"r":17,"d1":3,"d2":4,"zone":"both"},{"id":65,"c":20,"r":17,"d1":3,"d2":6,"zone":"t1"},{"id":66,"c":22,"r":17,"d1":3,"d2":8,"zone":"t1"},{"id":67,"c":24,"r":17,"d1":3,"d2":10,"zone":"t1"},{"id":68,"c":26,"r":17,"d1":3,"d2":12,"zone":"t1"},{"id":69,"c":28,"r":17,"d1":5,"d2":14,"zone":"t1"},{"id":70,"c":4,"r":19,"d1":14,"d2":5,"zone":"t2"},{"id":71,"c":6,"r":19,"d1":12,"d2":5,"zone":"t2"},{"id":72,"c":8,"r":19,"d1":10,"d2":5,"zone":"t2"},{"id":73,"c":10,"r":19,"d1":8,"d2":5,"zone":"t2"},{"id":74,"c":12,"r":19,"d1":6,"d2":5,"zone":"t2"},{"id":75,"c":14,"r":19,"d1":5,"d2":5,"zone":"both"},{"id":76,"c":16,"r":19,"d1":5,"d2":5,"zone":"both"},{"id":77,"c":18,"r":19,"d1":5,"d2":5,"zone":"both"},{"id":78,"c":20,"r":19,"d1":5,"d2":6,"zone":"t1"},{"id":79,"c":22,"r":19,"d1":5,"d2":8,"zone":"t1"},{"id":80,"c":24,"r":19,"d1":5,"d2":10,"zone":"t1"},{"id":81,"c":26,"r":19,"d1":5,"d2":12,"zone":"t1"},{"id":82,"c":28,"r":19,"d1":5,"d2":14,"zone":"t1"},{"id":83,"c":11,"r":21,"d1":7,"d2":7,"zone":"t2"}]};

BEAR_GRID.slots.forEach(sl => {
  sl.dist = sl.zone === 't1' ? sl.d1 : sl.zone === 't2' ? sl.d2 : Math.min(sl.d1, sl.d2);
  sl.ring = BEAR_RING[sl.dist] || 5;
});

export const HERO_GEN = {
  'Ava':'Gen 7','Charles':'Gen 7','Wee & Woo':'Gen 7',
  'Yang':'Gen 6','Triton':'Gen 6','Sophia':'Gen 6',
  'Vivian':'Gen 5','Long Fei':'Gen 5','Thrud':'Gen 5',
  'Rosa':'Gen 4','Alcar':'Gen 4','Margot':'Gen 4',
  'Jaeger':'Gen 3','Eric':'Gen 3','Petra':'Gen 3',
  'Hilde':'Gen 2','Zoe':'Gen 2','Marlin':'Gen 2',
  'Jabel':'Gen 1','Amadeus':'Gen 1','Helga':'Gen 1','Saul':'Gen 1',
  'Amane':'Epic','Yeonwoo':'Epic','Fahd':'Epic','Chenko':'Epic',
  'Gordon':'Epic','Diana':'Epic','Howard':'Epic','Quinn':'Epic'
};
