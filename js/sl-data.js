/* ===== SWORDLAND SHOWDOWN (SL): arena buildings, 4 teams, roles, timeline & prep ===== */

export const SL_EVENTS = [
  { k: 'sl14', label: 'SL 14:00 · Legion 1', short: 'SL 14:00', utcHour: 14 },
  { k: 'sl19', label: 'SL 19:00 · Legion 2', short: 'SL 19:00', utcHour: 19 }
];

export const SL_MAX = 30;
export const SL_MIN = 15;
export const SL_SUBS = 10;

export const SL_PIN_CODES = ['COREM', 'CORE', 'NORTHM', 'NORTH', 'SOUTHM', 'SOUTH', 'RAIDM', 'RAID', 'RUNNER', 'SUB'];
export const SL_PIN_LABEL = {
  '': 'Auto',
  COREM: 'CORE Main', CORE: 'CORE',
  NORTHM: 'NORTH Main', NORTH: 'NORTH',
  SOUTHM: 'SOUTH Main', SOUTH: 'SOUTH',
  RAIDM: 'RAID Main', RAID: 'RAID',
  RUNNER: 'Runner',
  SUB: 'Substitute'
};

export const SL_TEAM_KEYS = ['ALL', 'CORE', 'NORTH', 'SOUTH', 'RAID'];
export const SL_PHASE_LABEL = { 1: '00–15 min', 2: '15–40 min', 3: '40–60 min' };
export const SL_PHASE_NAME = { 1: 'Opening', 2: 'Center', 3: 'Endgame' };

export const SL_MAP_W = 1000;
export const SL_MAP_H = 680;

// 11 buildings + 4 Undercellars on a diamond-hexagonal arena (Blue Spawn left, Red Spawn right)
export const SL_NODES = {
  // Phase 1 (00:00 — 8 buildings)
  SANCTUM_L: {
    id: 'SANCTUM_L', name: 'Sanctum (L)', short: 'Sanctum L', kind: 'sanctum', phase: 1,
    x: 315, y: 340, fcA: 6000, fcP: 3000, pmA: 1200, pmP: 600, buff: ''
  },
  SANCTUM_R: {
    id: 'SANCTUM_R', name: 'Sanctum (R)', short: 'Sanctum R', kind: 'sanctum', phase: 1,
    x: 685, y: 340, fcA: 6000, fcP: 3000, pmA: 1200, pmP: 600, buff: ''
  },
  ABBEY_W: {
    id: 'ABBEY_W', name: 'Abbey (W)', short: 'Abbey W', kind: 'abbey', phase: 1,
    x: 190, y: 340, fcA: 3000, fcP: 1500, pmA: 600, pmP: 300, buff: ''
  },
  ABBEY_NE: {
    id: 'ABBEY_NE', name: 'Abbey (NE)', short: 'Abbey NE', kind: 'abbey', phase: 1,
    x: 665, y: 158, fcA: 3000, fcP: 1500, pmA: 600, pmP: 300, buff: ''
  },
  ABBEY_SW: {
    id: 'ABBEY_SW', name: 'Abbey (SW)', short: 'Abbey SW', kind: 'abbey', phase: 1,
    x: 335, y: 522, fcA: 3000, fcP: 1500, pmA: 600, pmP: 300, buff: ''
  },
  ABBEY_E: {
    id: 'ABBEY_E', name: 'Abbey (E)', short: 'Abbey E', kind: 'abbey', phase: 1,
    x: 810, y: 340, fcA: 3000, fcP: 1500, pmA: 600, pmP: 300, buff: ''
  },
  BELL: {
    id: 'BELL', name: 'Bell Tower', short: 'Bell Tower', kind: 'buff', phase: 1,
    x: 335, y: 158, fcA: 1200, fcP: 600, pmA: 240, pmP: 120,
    buff: '-50% building capture time'
  },
  STABLES: {
    id: 'STABLES', name: 'Stables', short: 'Stables', kind: 'buff', phase: 1,
    x: 665, y: 522, fcA: 1200, fcP: 600, pmA: 240, pmP: 120,
    buff: '-50% free teleport cooldown'
  },

  // Phase 2 (15:00 — 3 center buildings)
  SHRINE: {
    id: 'SHRINE', name: 'Swordshrine', short: 'Swordshrine', kind: 'shrine', phase: 2,
    x: 500, y: 340, fcA: 9000, fcP: 4500, pmA: 1800, pmP: 900, buff: ''
  },
  MERC: {
    id: 'MERC', name: 'Mercenary', short: 'Mercenary', kind: 'buff', phase: 2,
    x: 500, y: 122, fcA: 1200, fcP: 600, pmA: 240, pmP: 120,
    buff: 'Sends NPC marches to attack enemy buildings'
  },
  REFORM: {
    id: 'REFORM', name: 'Reformation', short: 'Reformation', kind: 'buff', phase: 2,
    x: 500, y: 558, fcA: 1200, fcP: 600, pmA: 240, pmP: 120,
    buff: '+15% damage dealt & -15% damage taken (whole alliance)'
  },

  // Phase 3 (~40:00–45:00 — 4 Undercellars)
  UC_NW: {
    id: 'UC_NW', name: 'Undercellar (NW)', short: 'UC NW', kind: 'uc', phase: 3,
    x: 215, y: 215, fcA: 0, fcP: 0, pmA: 0, pmP: 0,
    buff: 'Two late-game gathering waves (~20,000–40,000 pts total)'
  },
  UC_NE: {
    id: 'UC_NE', name: 'Undercellar (NE)', short: 'UC NE', kind: 'uc', phase: 3,
    x: 785, y: 215, fcA: 0, fcP: 0, pmA: 0, pmP: 0,
    buff: 'Two late-game gathering waves (~20,000–40,000 pts total)'
  },
  UC_SW: {
    id: 'UC_SW', name: 'Undercellar (SW)', short: 'UC SW', kind: 'uc', phase: 3,
    x: 215, y: 465, fcA: 0, fcP: 0, pmA: 0, pmP: 0,
    buff: 'Two late-game gathering waves (~20,000–40,000 pts total)'
  },
  UC_SE: {
    id: 'UC_SE', name: 'Undercellar (SE)', short: 'UC SE', kind: 'uc', phase: 3,
    x: 785, y: 465, fcA: 0, fcP: 0, pmA: 0, pmP: 0,
    buff: 'Two late-game gathering waves (~20,000–40,000 pts total)'
  }
};

export const SL_NODE_ORDER = [
  'SHRINE', 'SANCTUM_L', 'SANCTUM_R', 'ABBEY_W', 'ABBEY_E', 'ABBEY_NE', 'ABBEY_SW',
  'BELL', 'MERC', 'REFORM', 'STABLES', 'UC_NW', 'UC_NE', 'UC_SW', 'UC_SE'
];

export const SL_SPAWN_POS = {
  Blue: { x: 66, y: 340 },
  Red: { x: 934, y: 340 }
};

export const SL_RV_BLDGS = [
  'SHRINE', 'SANCTUM_L', 'SANCTUM_R', 'REFORM', 'MERC',
  'BELL', 'STABLES', 'ABBEY_W', 'ABBEY_E', 'ABBEY_NE', 'ABBEY_SW'
];

export const SL_TEAMS = {
  CORE: {
    key: 'CORE', name: 'CORE · Base & Center', short: 'CORE', color: '#E0B243',
    weight: 0.33, mains: 2, hasRunners: false,
    ptsMin: 3600, share: '47.6%',
    nodes: {
      Blue: ['SANCTUM_L', 'ABBEY_W', 'SHRINE'],
      Red: ['SANCTUM_R', 'ABBEY_E', 'SHRINE']
    },
    routes: {
      Blue: {
        1: ['SPAWN_B', 'ABBEY_W', 'SANCTUM_L'],
        2: ['SANCTUM_L', 'SHRINE'],
        3: ['ABBEY_W', 'SANCTUM_L', 'SHRINE']
      },
      Red: {
        1: ['SPAWN_R', 'ABBEY_E', 'SANCTUM_R'],
        2: ['SANCTUM_R', 'SHRINE'],
        3: ['ABBEY_E', 'SANCTUM_R', 'SHRINE']
      }
    },
    target: {
      Blue: { 1: 'SANCTUM_L', 2: 'SHRINE', 3: 'SHRINE' },
      Red: { 1: 'SANCTUM_R', 2: 'SHRINE', 3: 'SHRINE' }
    },
    job: {
      Blue: 'Lock down home Sanctum (L) & Abbey (W) at 00:00, then seize & hold Swordshrine at 15:00.',
      Red: 'Lock down home Sanctum (R) & Abbey (E) at 00:00, then seize & hold Swordshrine at 15:00.'
    },
    orders: {
      Blue: {
        1: '00:00: immediately seize and garrison Sanctum (L) and Abbey (W) (+1,800/min). Keep both concrete-solid.',
        2: '15:00: full strike force seizes Swordshrine (+1,800/min). Fillers reinforce captains with Howard / Gordon / Saul / Hilde.',
        3: '40:00–60:00: defend Swordshrine and home Sanctum (L) + Abbey (W). If a building flips, grab dropped Arsenal Supplies immediately.'
      },
      Red: {
        1: '00:00: immediately seize and garrison Sanctum (R) and Abbey (E) (+1,800/min). Keep both concrete-solid.',
        2: '15:00: full strike force seizes Swordshrine (+1,800/min). Fillers reinforce captains with Howard / Gordon / Saul / Hilde.',
        3: '40:00–60:00: defend Swordshrine and home Sanctum (R) + Abbey (E). If a building flips, grab dropped Arsenal Supplies immediately.'
      }
    }
  },
  NORTH: {
    key: 'NORTH', name: 'NORTH · Upper Arc', short: 'NORTH', color: '#4B8CD8',
    weight: 0.25, mains: 2, hasRunners: true,
    ptsMin: 1080, share: '14.3%',
    nodes: {
      Blue: ['BELL', 'MERC', 'ABBEY_NE', 'UC_NW', 'UC_NE'],
      Red: ['BELL', 'MERC', 'ABBEY_NE', 'UC_NW', 'UC_NE']
    },
    routes: {
      Blue: {
        1: ['SPAWN_B', 'BELL', 'ABBEY_NE'],
        2: ['BELL', 'MERC', 'ABBEY_NE'],
        3: ['UC_NW', 'BELL', 'MERC', 'ABBEY_NE', 'UC_NE']
      },
      Red: {
        1: ['SPAWN_R', 'ABBEY_NE', 'BELL'],
        2: ['ABBEY_NE', 'MERC', 'BELL'],
        3: ['UC_NE', 'ABBEY_NE', 'MERC', 'BELL', 'UC_NW']
      }
    },
    target: {
      Blue: { 1: 'BELL', 2: 'MERC', 3: 'UC_NW' },
      Red: { 1: 'BELL', 2: 'MERC', 3: 'UC_NE' }
    },
    job: {
      Blue: 'Take Bell Tower & Abbey (NE) at 00:00, Mercenary at 15:00, and sweep UC NW + UC NE in Phase 3.',
      Red: 'Take Bell Tower & Abbey (NE) at 00:00, Mercenary at 15:00, and sweep UC NW + UC NE in Phase 3.'
    },
    orders: {
      Blue: {
        1: '00:00: take Bell Tower (-50% capture time) and Abbey (NE). Runners grab First Control & loose supplies.',
        2: '15:00: capture Mercenary and trigger NPC marches right before alliance rallies hit enemy buildings.',
        3: '40:00–60:00: keep Bell Tower, Mercenary & Abbey (NE); Runners clear both waves of UC NW and UC NE.'
      },
      Red: {
        1: '00:00: take Bell Tower (-50% capture time) and Abbey (NE). Runners grab First Control & loose supplies.',
        2: '15:00: capture Mercenary and trigger NPC marches right before alliance rallies hit enemy buildings.',
        3: '40:00–60:00: keep Bell Tower, Mercenary & Abbey (NE); Runners clear both waves of UC NW and UC NE.'
      }
    }
  },
  SOUTH: {
    key: 'SOUTH', name: 'SOUTH · Lower Arc', short: 'SOUTH', color: '#3FA876',
    weight: 0.25, mains: 2, hasRunners: true,
    ptsMin: 1080, share: '14.3%',
    nodes: {
      Blue: ['ABBEY_SW', 'REFORM', 'STABLES', 'UC_SW', 'UC_SE'],
      Red: ['ABBEY_SW', 'REFORM', 'STABLES', 'UC_SW', 'UC_SE']
    },
    routes: {
      Blue: {
        1: ['SPAWN_B', 'ABBEY_SW', 'STABLES'],
        2: ['ABBEY_SW', 'REFORM', 'STABLES'],
        3: ['UC_SW', 'ABBEY_SW', 'REFORM', 'STABLES', 'UC_SE']
      },
      Red: {
        1: ['SPAWN_R', 'STABLES', 'ABBEY_SW'],
        2: ['STABLES', 'REFORM', 'ABBEY_SW'],
        3: ['UC_SE', 'STABLES', 'REFORM', 'ABBEY_SW', 'UC_SW']
      }
    },
    target: {
      Blue: { 1: 'STABLES', 2: 'REFORM', 3: 'UC_SW' },
      Red: { 1: 'STABLES', 2: 'REFORM', 3: 'UC_SE' }
    },
    job: {
      Blue: 'Take Abbey (SW) & Stables at 00:00, lock down Reformation (+15% dmg/-15% taken) at 15:00, and sweep UC SW + UC SE.',
      Red: 'Take Abbey (SW) & Stables at 00:00, lock down Reformation (+15% dmg/-15% taken) at 15:00, and sweep UC SW + UC SE.'
    },
    orders: {
      Blue: {
        1: '00:00: take Abbey (SW) and Stables (-50% free teleport cooldown). Runners grab First Control & loose supplies.',
        2: '15:00: priority #1 is holding Reformation (+15% damage dealt / -15% damage taken for the whole alliance).',
        3: '40:00–60:00: hold Reformation & Stables; Runners clear both waves of UC SW and UC SE.'
      },
      Red: {
        1: '00:00: take Abbey (SW) and Stables (-50% free teleport cooldown). Runners grab First Control & loose supplies.',
        2: '15:00: priority #1 is holding Reformation (+15% damage dealt / -15% damage taken for the whole alliance).',
        3: '40:00–60:00: hold Reformation & Stables; Runners clear both waves of UC SW and UC SE.'
      }
    }
  },
  RAID: {
    key: 'RAID', name: 'RAID · Enemy Backline', short: 'RAID', color: '#D65A4F',
    weight: 0.17, mains: 1, hasRunners: true,
    ptsMin: 1800, share: '23.8%',
    nodes: {
      Blue: ['SANCTUM_R', 'ABBEY_E'],
      Red: ['SANCTUM_L', 'ABBEY_W']
    },
    routes: {
      Blue: {
        1: ['SPAWN_B', 'ABBEY_NE', 'ABBEY_E', 'SANCTUM_R'],
        2: ['ABBEY_E', 'SANCTUM_R'],
        3: ['UC_NE', 'ABBEY_E', 'SANCTUM_R', 'UC_SE']
      },
      Red: {
        1: ['SPAWN_R', 'ABBEY_SW', 'ABBEY_W', 'SANCTUM_L'],
        2: ['ABBEY_W', 'SANCTUM_L'],
        3: ['UC_SW', 'ABBEY_W', 'SANCTUM_L', 'UC_NW']
      }
    },
    target: {
      Blue: { 1: 'SANCTUM_R', 2: 'SANCTUM_R', 3: 'SANCTUM_R' },
      Red: { 1: 'SANCTUM_L', 2: 'SANCTUM_L', 3: 'SANCTUM_L' }
    },
    job: {
      Blue: 'Harass enemy Sanctum (R) & Abbey (E), burn garrisoning cities to force teleports, and pull enemy whales out of the center.',
      Red: 'Harass enemy Sanctum (L) & Abbey (W), burn garrisoning cities to force teleports, and pull enemy whales out of the center.'
    },
    orders: {
      Blue: {
        1: '00:00: contest enemy Sanctum (R) and Abbey (E) so they cannot farm +1,800/min in peace. Runners scoop Arsenal Supplies.',
        2: '15:00: burn enemy garrisoning cities (forced teleport kicks their troops out of buildings) and pull top enemies away from Swordshrine.',
        3: '40:00–60:00: flip unguarded enemy buildings for late scattered boxes and disrupt enemy Undercellar gatherers.'
      },
      Red: {
        1: '00:00: contest enemy Sanctum (L) and Abbey (W) so they cannot farm +1,800/min in peace. Runners scoop Arsenal Supplies.',
        2: '15:00: burn enemy garrisoning cities (forced teleport kicks their troops out of buildings) and pull top enemies away from Swordshrine.',
        3: '40:00–60:00: flip unguarded enemy buildings for late scattered boxes and disrupt enemy Undercellar gatherers.'
      }
    }
  }
};

export const SL_TIMELINE = [
  ['00:00', 'Phase 1', 'All 4 teams take 2 starting buildings each (8 open)'],
  ['15:00', 'Phase 2', 'Swordshrine, Mercenary & Reformation unlock'],
  ['~40:00', 'Phase 3', 'Undercellars Wave 1 & 2 (20k–40k pts)'],
  ['42:00', 'No 12m trick', 'Last safe time to use the 12-min leave/heal trick'],
  ['60:00', 'End', 'Hold Swordshrine, Reformation & scoop scattered boxes']
];

export const SL_PREP = [
  'Infirmary is 100% empty (any wounded troops block entry)',
  'All marches recalled home before start',
  '20% combat buffs active + Counter Recon (400 gems) turned on',
  'Troop presets set: 50% Infantry / 20% Cavalry / 30% Archers',
  'I know my spawn (Blue/Red), my team, and my role (Main / Filler / Runner)'
];
