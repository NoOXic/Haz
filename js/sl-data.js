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

export const SL_MAP_IMG = 'sl-map.webp';
export const SL_MAP_W = 1152;
export const SL_MAP_H = 864;

// Exact pixel centers of all 11 buildings + 4 Undercellars on sl-map.webp (1152x864)
export const SL_NODES = {
  // Phase 1 (00:00 — 8 buildings)
  SANCTUM_L: {
    id: 'SANCTUM_L', name: 'West Sanctum', short: 'West Sanctum', kind: 'sanctum', phase: 1,
    x: 354, y: 362, r: 56, fcA: 6000, fcP: 3000, pmA: 1200, pmP: 600, buff: ''
  },
  SANCTUM_R: {
    id: 'SANCTUM_R', name: 'East Sanctum', short: 'East Sanctum', kind: 'sanctum', phase: 1,
    x: 830, y: 515, r: 56, fcA: 6000, fcP: 3000, pmA: 1200, pmP: 600, buff: ''
  },
  ABBEY_W: {
    id: 'ABBEY_W', name: 'West Abbey', short: 'West Abbey', kind: 'abbey', phase: 1,
    x: 316, y: 492, r: 46, fcA: 3000, fcP: 1500, pmA: 600, pmP: 300, buff: ''
  },
  ABBEY_NE: {
    id: 'ABBEY_NE', name: 'NE Abbey', short: 'NE Abbey', kind: 'abbey', phase: 1,
    x: 720, y: 128, r: 46, fcA: 3000, fcP: 1500, pmA: 600, pmP: 300, buff: ''
  },
  ABBEY_SW: {
    id: 'ABBEY_SW', name: 'SW Abbey', short: 'SW Abbey', kind: 'abbey', phase: 1,
    x: 460, y: 742, r: 46, fcA: 3000, fcP: 1500, pmA: 600, pmP: 300, buff: ''
  },
  ABBEY_E: {
    id: 'ABBEY_E', name: 'East Abbey', short: 'East Abbey', kind: 'abbey', phase: 1,
    x: 878, y: 382, r: 46, fcA: 3000, fcP: 1500, pmA: 600, pmP: 300, buff: ''
  },
  BELL: {
    id: 'BELL', name: 'Bell Tower', short: 'Bell Tower', kind: 'buff', phase: 1,
    x: 454, y: 122, r: 46, fcA: 1200, fcP: 600, pmA: 240, pmP: 120,
    buff: '-50% building capture time'
  },
  STABLES: {
    id: 'STABLES', name: 'Royal Stables', short: 'Stables', kind: 'buff', phase: 1,
    x: 714, y: 740, r: 46, fcA: 1200, fcP: 600, pmA: 240, pmP: 120,
    buff: '-50% free teleport cooldown'
  },

  // Phase 2 (15:00 — 3 center buildings)
  SHRINE: {
    id: 'SHRINE', name: 'Swordshrine', short: 'Swordshrine', kind: 'shrine', phase: 2,
    x: 586, y: 425, r: 76, fcA: 9000, fcP: 4500, pmA: 1800, pmP: 900, buff: ''
  },
  MERC: {
    id: 'MERC', name: 'Mercenary Camp', short: 'Mercenary', kind: 'buff', phase: 2,
    x: 590, y: 215, r: 50, fcA: 1200, fcP: 600, pmA: 240, pmP: 120,
    buff: 'Sends NPC marches to attack enemy buildings'
  },
  REFORM: {
    id: 'REFORM', name: 'Hall of Reformation', short: 'Reformation', kind: 'buff', phase: 2,
    x: 586, y: 638, r: 50, fcA: 1200, fcP: 600, pmA: 240, pmP: 120,
    buff: '+15% damage dealt & -15% damage taken (whole alliance)'
  },

  // Phase 3 (~40:00–45:00 — 4 Undercellars)
  UC_NW: {
    id: 'UC_NW', name: 'Undercellar (NW)', short: 'UC NW', kind: 'uc', phase: 3,
    x: 392, y: 226, r: 34, fcA: 0, fcP: 0, pmA: 0, pmP: 0,
    buff: 'Two late-game gathering waves (~20,000–40,000 pts total)'
  },
  UC_NE: {
    id: 'UC_NE', name: 'Undercellar (NE)', short: 'UC NE', kind: 'uc', phase: 3,
    x: 760, y: 246, r: 34, fcA: 0, fcP: 0, pmA: 0, pmP: 0,
    buff: 'Two late-game gathering waves (~20,000–40,000 pts total)'
  },
  UC_SW: {
    id: 'UC_SW', name: 'Undercellar (SW)', short: 'UC SW', kind: 'uc', phase: 3,
    x: 450, y: 668, r: 34, fcA: 0, fcP: 0, pmA: 0, pmP: 0,
    buff: 'Two late-game gathering waves (~20,000–40,000 pts total)'
  },
  UC_SE: {
    id: 'UC_SE', name: 'Undercellar (SE)', short: 'UC SE', kind: 'uc', phase: 3,
    x: 774, y: 668, r: 34, fcA: 0, fcP: 0, pmA: 0, pmP: 0,
    buff: 'Two late-game gathering waves (~20,000–40,000 pts total)'
  }
};

export const SL_NODE_ORDER = [
  'SHRINE', 'SANCTUM_L', 'SANCTUM_R', 'ABBEY_W', 'ABBEY_E', 'ABBEY_NE', 'ABBEY_SW',
  'BELL', 'MERC', 'REFORM', 'STABLES', 'UC_NW', 'UC_NE', 'UC_SW', 'UC_SE'
];

export const SL_SPAWN_POS = {
  Blue: { x: 158, y: 508 },
  Red: { x: 1020, y: 515 }
};

// Smooth organic zone outlines matching the real Kingshot Swordland arena zones
export const SL_ZONE_PATHS = {
  NORTH: 'M 295,58 C 445,12 730,12 862,72 C 932,126 936,262 868,308 C 786,336 680,322 588,314 C 496,306 392,324 306,298 C 238,256 234,112 295,58 Z',
  WEST:  'M 218,286 C 316,258 430,304 456,374 C 474,432 458,522 396,592 C 324,638 190,626 106,568 C 66,526 70,456 102,402 C 136,342 168,300 218,286 Z',
  EAST:  'M 956,292 C 1024,312 1086,412 1094,504 C 1096,570 1028,616 932,622 C 838,626 756,592 732,526 C 714,458 734,386 792,334 C 846,292 904,280 956,292 Z',
  SOUTH: 'M 436,568 C 520,544 654,544 736,568 C 824,606 878,684 854,774 C 814,844 698,858 586,858 C 476,858 372,842 332,774 C 304,692 346,606 436,568 Z'
};

export const SL_ZONE_TAG_POS = {
  NORTH: [588, 56],
  WEST:  [196, 368],
  EAST:  [1002, 378],
  SOUTH: [588, 826]
};

export const SL_RV_BLDGS = [
  'SHRINE', 'SANCTUM_L', 'SANCTUM_R', 'REFORM', 'MERC',
  'BELL', 'STABLES', 'ABBEY_W', 'ABBEY_E', 'ABBEY_NE', 'ABBEY_SW'
];

export const SL_TEAMS = {
  CORE: {
    key: 'CORE', name: 'CORE · Base & Center', short: 'CORE', color: '#3AA0E8',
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
        1: ['SPAWN_R', 'SANCTUM_R', 'ABBEY_E'],
        2: ['SANCTUM_R', 'SHRINE'],
        3: ['ABBEY_E', 'SANCTUM_R', 'SHRINE']
      }
    },
    target: {
      Blue: { 1: 'SANCTUM_L', 2: 'SHRINE', 3: 'SHRINE' },
      Red: { 1: 'SANCTUM_R', 2: 'SHRINE', 3: 'SHRINE' }
    },
    job: {
      Blue: 'Lock down West Sanctum & West Abbey at 00:00, then seize & hold Swordshrine at 15:00.',
      Red: 'Lock down East Sanctum & East Abbey at 00:00, then seize & hold Swordshrine at 15:00.'
    },
    orders: {
      Blue: {
        1: '00:00: immediately seize and garrison West Sanctum and West Abbey (+1,800/min). Keep both concrete-solid.',
        2: '15:00: full strike force seizes Swordshrine (+1,800/min). Fillers reinforce captains with Howard / Gordon / Saul / Hilde.',
        3: '40:00–60:00: defend Swordshrine and home West Sanctum + West Abbey. If a building flips, grab dropped Arsenal Supplies immediately.'
      },
      Red: {
        1: '00:00: immediately seize and garrison East Sanctum and East Abbey (+1,800/min). Keep both concrete-solid.',
        2: '15:00: full strike force seizes Swordshrine (+1,800/min). Fillers reinforce captains with Howard / Gordon / Saul / Hilde.',
        3: '40:00–60:00: defend Swordshrine and home East Sanctum + East Abbey. If a building flips, grab dropped Arsenal Supplies immediately.'
      }
    }
  },
  NORTH: {
    key: 'NORTH', name: 'NORTH · Bell & Mercenary', short: 'NORTH', color: '#A478F0',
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
      Blue: 'Take Bell Tower & NE Abbey at 00:00, Mercenary at 15:00, and sweep UC NW + UC NE in Phase 3.',
      Red: 'Take Bell Tower & NE Abbey at 00:00, Mercenary at 15:00, and sweep UC NW + UC NE in Phase 3.'
    },
    orders: {
      Blue: {
        1: '00:00: take Bell Tower (-50% capture time) and NE Abbey. Runners grab First Control & loose supplies.',
        2: '15:00: capture Mercenary Camp and trigger NPC marches right before alliance rallies hit enemy buildings.',
        3: '40:00–60:00: keep Bell Tower, Mercenary & NE Abbey; Runners clear both waves of UC NW and UC NE.'
      },
      Red: {
        1: '00:00: take Bell Tower (-50% capture time) and NE Abbey. Runners grab First Control & loose supplies.',
        2: '15:00: capture Mercenary Camp and trigger NPC marches right before alliance rallies hit enemy buildings.',
        3: '40:00–60:00: keep Bell Tower, Mercenary & NE Abbey; Runners clear both waves of UC NW and UC NE.'
      }
    }
  },
  SOUTH: {
    key: 'SOUTH', name: 'SOUTH · Stables & Reform', short: 'SOUTH', color: '#F0BC38',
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
      Blue: 'Take SW Abbey & Stables at 00:00, lock down Reformation (+15% dmg/-15% taken) at 15:00, and sweep UC SW + UC SE.',
      Red: 'Take SW Abbey & Stables at 00:00, lock down Reformation (+15% dmg/-15% taken) at 15:00, and sweep UC SW + UC SE.'
    },
    orders: {
      Blue: {
        1: '00:00: take SW Abbey and Royal Stables (-50% free teleport cooldown). Runners grab First Control & loose supplies.',
        2: '15:00: priority #1 is holding Reformation (+15% damage dealt / -15% damage taken for the whole alliance).',
        3: '40:00–60:00: hold Reformation & Stables; Runners clear both waves of UC SW and UC SE.'
      },
      Red: {
        1: '00:00: take SW Abbey and Royal Stables (-50% free teleport cooldown). Runners grab First Control & loose supplies.',
        2: '15:00: priority #1 is holding Reformation (+15% damage dealt / -15% damage taken for the whole alliance).',
        3: '40:00–60:00: hold Reformation & Stables; Runners clear both waves of UC SW and UC SE.'
      }
    }
  },
  RAID: {
    key: 'RAID', name: 'RAID · Enemy Backline', short: 'RAID', color: '#68C94D',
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
      Blue: 'Harass East Sanctum & East Abbey, burn garrisoning cities to force teleports, and pull enemy whales out of the center.',
      Red: 'Harass West Sanctum & West Abbey, burn garrisoning cities to force teleports, and pull enemy whales out of the center.'
    },
    orders: {
      Blue: {
        1: '00:00: contest East Sanctum and East Abbey so the enemy cannot farm +1,800/min in peace. Runners scoop Arsenal Supplies.',
        2: '15:00: burn enemy garrisoning cities (forced teleport kicks their troops out of buildings) and pull top enemies away from Swordshrine.',
        3: '40:00–60:00: flip unguarded enemy buildings for late scattered boxes and disrupt enemy Undercellar gatherers.'
      },
      Red: {
        1: '00:00: contest West Sanctum and West Abbey so the enemy cannot farm +1,800/min in peace. Runners scoop Arsenal Supplies.',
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
