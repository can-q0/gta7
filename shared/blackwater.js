// Blackwater Dam — remote forested valley hydroelectric complex competitive PvP map.
// Signature features: twin 6x6 armored personnel carriers (APCs) arriving along a
// winding wet pine-forest road into a Staging Courtyard with automatic rear doors,
// monumental double-height Industrial Hall centerpiece, brutalist concrete & modern
// glass architecture across 2 playable levels (~64% indoor / ~36% outdoor), and a
// colossal decorative concrete hydroelectric dam dominating the northern canyon.

export const BLACKWATER_Y_GROUND = 0.0
export const BLACKWATER_Y_UPPER = 4.2

export const BLACKWATER_INTRO_MS = 7400 // Full Round 1 armored convoy arrival (7.4s)
export const BLACKWATER_SHORT_INTRO_MS = 3800 // Shortened Round 2+ courtyard pull-in (3.8s)
export const BLACKWATER_SWAP_INTRO_MS = 4800 // Side-swap round arrival (Round 5)

export const BLACKWATER_BOMB_PLANT_MS = 3000
export const BLACKWATER_BOMB_DEFUSE_MS = 4500
export const BLACKWATER_BOMB_FUSE_MS = 35000

const PLAYER_R = 0.34
const PLAYER_H = 1.72
const CROUCH_H = 1.18
const STEP_UP = 0.52

// Twin armored personnel carriers (BW-01 West, BW-02 East)
export const APC_VEHICLES = [
  { id: 'BW-01', side: -1, accent: '#c99c38', parkX: -12.5, parkZ: 29.2 },
  { id: 'BW-02', side: 1, accent: '#6d8f72', parkX: 12.5, parkZ: 29.2 }
]

export const FOREST_ROAD_START_Z = 148
export const FOREST_ROAD_GATE_Z = 35.0
export const FOREST_ROAD_SHORT_Z = 56.0

// Two seated riders per APC (4 total Attackers)
const APC_SEATS = [
  { apc: 0, lx: -0.66, lz: 0.45 },
  { apc: 1, lx: 0.66, lz: 0.45 },
  { apc: 0, lx: 0.66, lz: 1.45 },
  { apc: 1, lx: -0.66, lz: 1.45 }
]

const floor = (x, z, w, d, y, surface, zone, indoor = false) => ({
  x,
  z,
  w,
  d,
  y,
  surface,
  zone,
  indoor
})

// axis: 'z' means elevation interpolates along Z; lowEnd -> yLow, highEnd -> yHigh
const ramp = (x, z, w, d, axis, lowEnd, highEnd, yLow, yHigh, surface, zone, indoor = false) => ({
  x,
  z,
  w,
  d,
  axis,
  lowEnd,
  highEnd,
  yLow,
  yHigh,
  surface,
  zone,
  indoor
})

// 3D AABB solid box: center (x, z), width w, depth d, vertical interval [y0, y1]
const solid = (x, y0, y1, z, w, d, kind = 'wall', paint = 'concrete', zone = '') => ({
  x,
  y0,
  y1,
  z,
  w,
  d,
  h: y1 - y0,
  kind,
  paint,
  zone
})

export const blackwater = {
  id: 'blackwater',
  name: 'Blackwater Dam',
  code: 'HYDRO STATION BW-04',
  x: 32,
  z: 34,
  minX: -32,
  maxX: 32,
  minZ: -29,
  maxZ: 34,
  teams: ['Raiders', 'Defenders'],
  swapAfter: 4,
  winScore: 5,
  roundSec: 75,
  sites: [
    {
      id: 'A',
      name: 'Industrial Hall',
      short: 'Site A · Turbine L1',
      x: -20.5,
      y: BLACKWATER_Y_GROUND,
      z: -1.0,
      radius: 4.9
    },
    {
      id: 'B',
      name: 'Operations Building',
      short: 'Site B · Hydro Ops L2',
      x: 18.0,
      y: BLACKWATER_Y_UPPER,
      z: -23.0,
      radius: 4.8
    }
  ]
}

// ============================================================================
// 1. WALKABLE FLOORS ACROSS 2 PLAYABLE LEVELS (~64% INDOOR / ~36% OUTDOOR)
//    Strictly disjoint non-overlapping slabs at each elevation -> zero z-fighting!
// ============================================================================
blackwater.floors = [
  // --- LEVEL 1 (y = 0.0) : GROUND FLOOR & EXTERIOR COURTYARDS ---
  // Industrial Hall L1 (West, x: -32..-9, z: -16..18) — double-height turbine centerpiece (782 m² indoor)
  floor(-20.5, 1, 23, 34, BLACKWATER_Y_GROUND, 'concrete', 'Industrial Hall', true),
  // Central Courtyard L1 (Center, x: -9..9, z: -16..18) — open wet concrete courtyard (612 m² outdoor)
  floor(0, 1, 18, 34, BLACKWATER_Y_GROUND, 'wet-concrete', 'Central Courtyard', false),
  // Maintenance Workshop L1 (East, x: 9..32, z: -16..18) — enclosed warm industrial bay (782 m² indoor)
  floor(20.5, 1, 23, 34, BLACKWATER_Y_GROUND, 'concrete', 'Maintenance Workshop', true),
  // Panoramic Terrace L1 (North-West, x: -32..2, z: -29..-16) — overlooks enormous concrete dam (442 m² outdoor)
  floor(-15, -22.5, 34, 13, BLACKWATER_Y_GROUND, 'wet-concrete', 'Panoramic Terrace', false),
  // Operations Building L1 (North-East, x: 2..32, z: -29..-16) — modern administrative lobby & meeting rooms (390 m² indoor)
  floor(17, -22.5, 30, 13, BLACKWATER_Y_GROUND, 'tile', 'Operations Building', true),
  // Staging Courtyard L1 (South, x: -21..21, z: 18..34) — attacker armored convoy drop-off yard (672 m² outdoor)
  floor(0, 26, 42, 16, BLACKWATER_Y_GROUND, 'wet-asphalt', 'Staging Courtyard', false),

  // --- LEVEL 2 (y = 4.2) : UPPER MEZZANINES, BRIDGE, OPS DECK & TERRACE OVERLOOK ---
  // Industrial Hall L2 East Catwalk overlooking turbine floor (x: -14..-9, z: -16..18)
  floor(-11.5, 1, 5, 34, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // Industrial Hall L2 South Crane Balcony (x: -32..-14, z: 11..18)
  floor(-23, 14.5, 18, 7, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // Industrial Hall L2 North Turbine Gallery (x: -32..-14, z: -16..-10)
  floor(-23, -13, 18, 6, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // Enclosed Upper Crossover Bridge spanning Central Courtyard (x: -9..9, z: -2..3)
  floor(0, 0.5, 18, 5, BLACKWATER_Y_UPPER, 'metal', 'Central Courtyard', true),
  // Maintenance Workshop L2 West Pipe Gallery (x: 9..15, z: -16..18)
  floor(12, 1, 6, 34, BLACKWATER_Y_UPPER, 'grate', 'Maintenance Workshop', true),
  // Maintenance Workshop L2 South Control Loft (x: 15..32, z: 8..18)
  floor(23.5, 13, 17, 10, BLACKWATER_Y_UPPER, 'metal', 'Maintenance Workshop', true),
  // Operations Building L2 partitioned around Stair #5 cutout (x: 6..10, z: -26..-18)
  floor(4, -22.5, 4, 13, BLACKWATER_Y_UPPER, 'tile', 'Operations Building', true), // West strip (x: 2..6, z: -29..-16)
  floor(21, -22.5, 22, 13, BLACKWATER_Y_UPPER, 'tile', 'Operations Building', true), // East Ops Deck · Site B (x: 10..32, z: -29..-16)
  floor(8, -27.5, 4, 3, BLACKWATER_Y_UPPER, 'tile', 'Operations Building', true), // North stair landing (x: 6..10, z: -29..-26)
  floor(8, -17, 4, 2, BLACKWATER_Y_UPPER, 'tile', 'Operations Building', true), // South stair apron (x: 6..10, z: -18..-16)
  // Panoramic Terrace L2 Cantilevered Dam Overlook Balcony (x: -20..2, z: -20..-16)
  floor(-9, -18, 22, 4, BLACKWATER_Y_UPPER, 'wet-concrete', 'Panoramic Terrace', false)
]

// ============================================================================
// 2. SIX WIDE INDUSTRIAL STAIRCASES CONNECTING L1 (0.0) <-> L2 (4.2)
// ============================================================================
blackwater.ramps = [
  // 1. Industrial Hall South Metal Stair (L1 -> South Crane Balcony L2)
  ramp(-26, 7, 4, 8, 'z', 3, 11, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // 2. Industrial Hall North Metal Stair (L1 -> North Turbine Gallery L2)
  ramp(-26, -6, 4, 8, 'z', -2, -10, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // 3. Maintenance Workshop South Metal Stair (L1 -> South Control Loft L2)
  ramp(26, 4, 4, 8, 'z', 0, 8, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'grate', 'Maintenance Workshop', true),
  // 4. Maintenance Workshop North Stair (L1 -> Operations Building L2 East Corridor)
  ramp(26, -12, 4, 8, 'z', -8, -16, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'metal', 'Maintenance Workshop', true),
  // 5. Operations Building Main Interior Stair (L1 Lobby -> L2 Operations Deck Site B)
  ramp(8, -22, 4, 8, 'z', -18, -26, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'concrete', 'Operations Building', true),
  // 6. Panoramic Terrace Exterior Concrete Stair (Terrace L1 -> Terrace Overlook Balcony L2)
  ramp(-18, -24, 4, 8, 'z', -28, -20, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'wet-concrete', 'Panoramic Terrace', false)
]

// ============================================================================
// 3. 3D SOLID ARCHITECTURAL WALLS, SLABS, ROOFS, RAILINGS & TACTICAL COVER
//    Strictly non-overlapping coordinates so rendered geometry has zero z-fighting!
// ============================================================================
blackwater.solids = [
  // --- STRUCTURAL FLOOR/CEILING SLABS (block vertical gunfire between L1 & L2!) ---
  solid(-11.5, 3.86, 4.2, 1, 5, 34, 'slab', 'steel', 'Industrial Hall'),
  solid(-23, 3.86, 4.2, 14.5, 18, 7, 'slab', 'steel', 'Industrial Hall'),
  solid(-23, 3.86, 4.2, -13, 18, 6, 'slab', 'steel', 'Industrial Hall'),
  solid(0, 3.86, 4.2, 0.5, 18, 5, 'slab', 'steel', 'Central Courtyard'),
  solid(12, 3.86, 4.2, 1, 6, 34, 'slab', 'steel', 'Maintenance Workshop'),
  solid(23.5, 3.86, 4.2, 13, 17, 10, 'slab', 'steel', 'Maintenance Workshop'),
  solid(4, 3.86, 4.2, -22.5, 4, 13, 'slab', 'concrete', 'Operations Building'),
  solid(21, 3.86, 4.2, -22.5, 22, 13, 'slab', 'concrete', 'Operations Building'),
  solid(8, 3.86, 4.2, -27.5, 4, 3, 'slab', 'concrete', 'Operations Building'),
  solid(8, 3.86, 4.2, -17, 4, 2, 'slab', 'concrete', 'Operations Building'),
  solid(-9, 3.86, 4.2, -18, 22, 4, 'slab', 'concrete', 'Panoramic Terrace'),

  // --- MONUMENTAL ROOFS (seal interiors overhead; Industrial Hall rises to 10.4m for overhead crane!) ---
  solid(-20.5, 10.4, 10.95, 1, 24.2, 35.2, 'roof', 'concrete', 'Industrial Hall'),
  solid(20.5, 8.4, 8.9, 1.3, 24.2, 34.56, 'roof', 'steel', 'Maintenance Workshop'),
  solid(17, 8.4, 9.0, -22.8, 31.2, 13.56, 'roof', 'steel', 'Operations Building'),
  solid(0, 7.6, 8.0, 0.5, 17.4, 5.2, 'roof', 'steel', 'Central Courtyard'),

  // --- INDUSTRIAL HALL (WEST MONUMENTAL CENTERPIECE, x: -32..-9, z: -16..18, y: 0..10.4) ---
  // West exterior brutalist wall (x = -32.3 -> -32.6..-32.0 cleanly outside floors) with tall industrial windows at y: 4.2..8.6!
  solid(-32.3, 0, 4.2, 1, 0.6, 34.0, 'wall', 'concrete', 'Industrial Hall'),
  solid(-32.3, 8.6, 10.4, 1, 0.6, 34.0, 'lintel', 'concrete', 'Industrial Hall'),
  solid(-32.3, 4.2, 8.6, -13.0, 0.6, 6.0, 'wall', 'concrete', 'Industrial Hall'),
  solid(-32.3, 4.2, 8.6, 1.0, 0.6, 4.0, 'wall', 'concrete', 'Industrial Hall'),
  solid(-32.3, 4.2, 8.6, 15.0, 0.6, 6.0, 'wall', 'concrete', 'Industrial Hall'),

  // Industrial Hall South Facade (z = 18.3 -> 18.0..18.6, cleanly outside floor; wide 5m staging roll-up gate at x: -17..-12!)
  solid(-24.5, 0, 10.4, 18.3, 15.0, 0.6, 'wall', 'concrete', 'Industrial Hall'),
  solid(-14.5, 3.86, 10.4, 18.3, 5.0, 0.6, 'wall', 'concrete', 'Industrial Hall'), // Gate header above South roll-up door
  solid(-10.5, 0, 10.4, 18.3, 3.0, 0.6, 'wall', 'concrete', 'Industrial Hall'),

  // Industrial Hall North Facade (z = -16.0, split cleanly around L2 slab [3.86..4.2])
  //   L1 doors onto Panoramic Terrace: West x:-28..-23 (5m) & East x:-15..-11 (4m)
  solid(-30.0, 0, 3.86, -16.0, 4.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),
  solid(-19.0, 0, 3.86, -16.0, 8.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),
  solid(-10.0, 0, 3.86, -16.0, 2.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),
  //   L2 door onto Panoramic Terrace Overlook Balcony: x:-15..-11 (4m wide!)
  solid(-23.5, 4.2, 10.4, -16.0, 17.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),
  solid(-13.0, 7.6, 10.4, -16.0, 4.0, 0.56, 'lintel', 'concrete', 'Industrial Hall'),
  solid(-10.0, 4.2, 10.4, -16.0, 2.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),

  // Industrial Hall East Wall facing Central Courtyard (x = -9.0, z: -15.7..17.9 -> zero corner overlap!)
  //   L1: Two wide bay doorways into Central Courtyard at z: -9..-4 (5m) and z: 5..10 (5m)
  solid(-9.0, 0, 3.86, -12.35, 0.56, 6.7, 'wall', 'concrete', 'Industrial Hall'),
  solid(-9.0, 0, 3.86, 0.5, 0.56, 9.0, 'wall', 'concrete', 'Industrial Hall'),
  solid(-9.0, 0, 3.86, 13.95, 0.56, 7.9, 'wall', 'concrete', 'Industrial Hall'),
  //   L2: Open entrance into Upper Crossover Bridge at z: -2..3 (5m); tall clerestory windows North & South of bridge!
  solid(-9.0, 4.2, 5.25, -8.85, 0.56, 13.7, 'sill', 'concrete', 'Industrial Hall'),
  solid(-9.0, 7.6, 10.4, -8.85, 0.56, 13.7, 'lintel', 'concrete', 'Industrial Hall'),
  solid(-9.0, 7.6, 10.4, 0.5, 0.56, 5.0, 'lintel', 'concrete', 'Industrial Hall'),
  solid(-9.0, 4.2, 5.25, 10.45, 0.56, 14.9, 'sill', 'concrete', 'Industrial Hall'),
  solid(-9.0, 7.6, 10.4, 10.45, 0.56, 14.9, 'lintel', 'concrete', 'Industrial Hall'),

  // Industrial Hall Monumental Structural Pillars, L2 Guardrails & Fictional Hydro-Turbine Machinery (Site A!)
  solid(-16.0, 0, 10.4, -6.5, 1.2, 1.2, 'pillar', 'concrete', 'Industrial Hall'),
  solid(-16.0, 0, 10.4, 6.5, 1.2, 1.2, 'pillar', 'concrete', 'Industrial Hall'),
  solid(-22.5, 0, 3.1, -6.2, 3.8, 5.2, 'turbine', 'steel', 'Industrial Hall'), // Colossal Hydro-Turbine Unit 01
  solid(-22.5, 0, 3.1, 4.8, 3.8, 5.2, 'turbine', 'steel', 'Industrial Hall'), // Colossal Hydro-Turbine Unit 02
  solid(-30.2, 0, 2.5, 1.0, 2.4, 6.8, 'switchgear', 'steel', 'Industrial Hall'), // West HV control panels
  solid(-14.6, 0, 1.45, 0.5, 2.2, 3.4, 'crate', 'crate', 'Industrial Hall'), // Site A center equipment pallet
  solid(-18.8, 0, 1.35, 12.8, 3.8, 1.4, 'barrier', 'concrete', 'Industrial Hall'), // South doorway cover
  solid(-18.8, 0, 1.35, -11.8, 3.8, 1.4, 'barrier', 'concrete', 'Industrial Hall'), // North doorway cover
  // Industrial Hall L2 safety railings overlooking the double-height turbine floor (non-overlapping corners!)
  solid(-13.88, 4.2, 5.32, 0.5, 0.24, 21.0, 'railing', 'steel', 'Industrial Hall'), // East catwalk inner edge (z: -10..11)
  solid(-19.0, 4.2, 5.32, 11.12, 9.8, 0.24, 'railing', 'steel', 'Industrial Hall'), // South balcony edge E of Stair #1 (x: -23.9..-14.1)
  solid(-30.0, 4.2, 5.32, 11.12, 3.6, 0.24, 'railing', 'steel', 'Industrial Hall'), // South balcony edge W of Stair #1 (x: -31.8..-28.2)
  solid(-19.0, 4.2, 5.32, -10.12, 9.8, 0.24, 'railing', 'steel', 'Industrial Hall'), // North gallery edge E of Stair #2
  solid(-30.0, 4.2, 5.32, -10.12, 3.6, 0.24, 'railing', 'steel', 'Industrial Hall'), // North gallery edge W of Stair #2
  solid(-11.4, 4.2, 5.45, -5.8, 1.6, 2.2, 'crate', 'crate', 'Industrial Hall'), // Catwalk L2 cover N
  solid(-11.4, 4.2, 5.45, 6.8, 1.6, 2.2, 'crate', 'crate', 'Industrial Hall'), // Catwalk L2 cover S

  // --- ENCLOSED UPPER CROSSOVER BRIDGE (L2, x: -9..9, z: -2..3, y: 4.2..7.6) ---
  // Waist-high solid sills + upper lintels framing clear panoramic glass facing Dam (North) & Courtyard (South)
  solid(0, 4.2, 5.22, -1.86, 17.4, 0.28, 'sill', 'steel', 'Central Courtyard'),
  solid(0, 6.9, 7.6, -1.86, 17.4, 0.28, 'lintel', 'steel', 'Central Courtyard'),
  solid(0, 4.2, 5.22, 2.86, 17.4, 0.28, 'sill', 'steel', 'Central Courtyard'),
  solid(0, 6.9, 7.6, 2.86, 17.4, 0.28, 'lintel', 'steel', 'Central Courtyard'),
  // Bridge ground support piers (cleanly y: 0..3.86 beneath bridge slab!)
  solid(-4.5, 0, 3.86, 0.5, 0.9, 0.9, 'pillar', 'concrete', 'Central Courtyard'),
  solid(4.5, 0, 3.86, 0.5, 0.9, 0.9, 'pillar', 'concrete', 'Central Courtyard'),
  solid(0, 4.2, 5.42, 0.5, 2.4, 1.3, 'barrier', 'steel', 'Central Courtyard'), // Bridge midpoint cover

  // --- MAINTENANCE WORKSHOP (EAST WARM INDUSTRIAL BAY, x: 9..32, z: -16..18, y: 0..8.4) ---
  // East exterior concrete wall (x = 32.3 -> 32.0..32.6, cleanly outside floor slabs!)
  solid(32.3, 0, 8.4, 1, 0.6, 34.0, 'wall', 'concrete', 'Maintenance Workshop'),
  // South exterior wall (z = 18.3, wide 5m staging roll-up gate at x: 12..17!)
  solid(10.5, 0, 8.4, 18.3, 3.0, 0.6, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(14.5, 3.86, 8.4, 18.3, 5.0, 0.6, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(24.5, 0, 8.4, 18.3, 15.0, 0.6, 'wall', 'concrete', 'Maintenance Workshop'),
  // West wall facing Central Courtyard (x = 9.0, z: -15.7..17.9)
  //   L1: Two wide bay doorways at z: -9..-4 (5m) and z: 5..10 (5m)
  solid(9.0, 0, 3.86, -12.35, 0.56, 6.7, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(9.0, 0, 3.86, 0.5, 0.56, 9.0, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(9.0, 0, 3.86, 13.95, 0.56, 7.9, 'wall', 'concrete', 'Maintenance Workshop'),
  //   L2: Open entrance from Upper Crossover Bridge at z: -2..3 (5m); industrial clerestory windows N & S
  solid(9.0, 4.2, 5.25, -8.85, 0.56, 13.7, 'sill', 'steel', 'Maintenance Workshop'),
  solid(9.0, 7.2, 8.4, -8.85, 0.56, 13.7, 'lintel', 'steel', 'Maintenance Workshop'),
  solid(9.0, 7.2, 8.4, 0.5, 0.56, 5.0, 'lintel', 'steel', 'Maintenance Workshop'),
  solid(9.0, 4.2, 5.25, 10.45, 0.56, 14.9, 'sill', 'steel', 'Maintenance Workshop'),
  solid(9.0, 7.2, 8.4, 10.45, 0.56, 14.9, 'lintel', 'steel', 'Maintenance Workshop'),

  // Maintenance Workshop Interior Props: Workbenches, Tool Cabinets, Hydraulic Machinery & L2 Railings
  solid(18.5, 0, 1.35, -3.5, 4.6, 1.6, 'workbench', 'steel', 'Maintenance Workshop'),
  solid(18.5, 0, 1.35, 5.2, 4.6, 1.6, 'workbench', 'steel', 'Maintenance Workshop'),
  solid(30.6, 0, 2.2, -1.5, 2.0, 5.6, 'toolCabinet', 'steel', 'Maintenance Workshop'),
  solid(30.6, 0, 2.2, 12.2, 2.0, 5.6, 'toolCabinet', 'steel', 'Maintenance Workshop'),
  solid(20.5, 0, 2.5, 13.5, 3.2, 3.2, 'machinery', 'steel', 'Maintenance Workshop'), // Hydraulic press assembly
  solid(14.0, 0, 1.5, -11.5, 2.8, 2.0, 'crate', 'crate', 'Maintenance Workshop'),
  // Maintenance L2 safety railings (cleanly bordering open double-height bay, clear of z=-15.72 Ops wall!)
  solid(14.88, 4.2, 5.32, -3.85, 0.24, 23.7, 'railing', 'steel', 'Maintenance Workshop'), // West gallery edge (z: -15.7..8.0)
  solid(19.5, 4.2, 5.32, 8.12, 8.8, 0.24, 'railing', 'steel', 'Maintenance Workshop'), // South loft edge W of Stair #3 (x: 15.1..23.9)
  solid(30.0, 4.2, 5.32, 8.12, 3.6, 0.24, 'railing', 'steel', 'Maintenance Workshop'), // South loft edge E of Stair #3 (x: 28.2..31.8)
  solid(12.2, 4.2, 5.45, -6.5, 1.8, 2.2, 'crate', 'crate', 'Maintenance Workshop'), // Pipe gallery cover
  solid(20.5, 4.2, 5.6, 13.2, 3.2, 1.8, 'workbench', 'steel', 'Maintenance Workshop'), // Upper loft bench

  // --- OPERATIONS BUILDING (NORTH-EAST MODERN ADMIN HQ, x: 2..32, z: -29..-16, L1 + L2 Site B!) ---
  // North Panoramic Facade facing Blackwater Dam (z = -29.3 -> -29.6..-29.0 cleanly outside floor slabs!)
  //   L1 solid concrete podium with upper ribbon windows; L2 huge floor-to-ceiling panoramic dam windows!
  solid(17.0, 0, 4.2, -29.3, 30.0, 0.6, 'wall', 'concrete', 'Operations Building'),
  solid(17.0, 4.2, 5.15, -29.3, 30.0, 0.56, 'sill', 'steel', 'Operations Building'),
  solid(17.0, 7.45, 8.4, -29.3, 30.0, 0.56, 'lintel', 'steel', 'Operations Building'),
  solid(10.0, 5.15, 7.45, -29.3, 1.2, 0.56, 'pillar', 'steel', 'Operations Building'),
  solid(24.0, 5.15, 7.45, -29.3, 1.2, 0.56, 'pillar', 'steel', 'Operations Building'),
  // East exterior wall (x = 32.3, z: -29.6..-16.0 -> cleanly meets Maintenance East wall at z = -16.0!)
  solid(32.3, 0, 8.4, -22.8, 0.6, 13.6, 'wall', 'concrete', 'Operations Building'),
  // West facade separating Operations from Panoramic Terrace (x = 2.0, z: -28.9..-16.3)
  //   L1 entrance from Panoramic Terrace at z: -25..-21 (4m); L2 entrance from Terrace Overlook at z: -20..-16.3 (3.7m)!
  solid(2.0, 0, 3.86, -26.95, 0.56, 3.9, 'wall', 'concrete', 'Operations Building'),
  solid(2.0, 0, 3.86, -18.65, 0.56, 4.7, 'wall', 'concrete', 'Operations Building'),
  solid(2.0, 4.2, 5.2, -24.45, 0.56, 8.9, 'sill', 'steel', 'Operations Building'),
  solid(2.0, 7.4, 8.4, -24.45, 0.56, 8.9, 'lintel', 'steel', 'Operations Building'),
  solid(2.0, 7.4, 8.4, -18.15, 0.56, 3.7, 'lintel', 'steel', 'Operations Building'),
  // South partition separating Operations from Central Courtyard & Maintenance (z = -16.0, x: 2.3..31.9)
  //   L1: Central Courtyard lobby entrance x: 2.5..7.5 (5m) & Maintenance door x: 16..21 (5m)
  solid(11.75, 0, 3.86, -16.0, 8.5, 0.56, 'wall', 'concrete', 'Operations Building'),
  solid(26.45, 0, 3.86, -16.0, 10.9, 0.56, 'wall', 'concrete', 'Operations Building'),
  //   L2: Open doorways from Maintenance Pipe Gallery (x: 10..14.5) and Maintenance North Stair #4 (x: 24..28)!
  solid(6.15, 4.2, 5.2, -16.0, 7.7, 0.56, 'sill', 'steel', 'Operations Building'),
  solid(6.15, 7.35, 8.4, -16.0, 7.7, 0.56, 'lintel', 'steel', 'Operations Building'),
  solid(19.25, 4.2, 8.4, -16.0, 9.5, 0.56, 'wall', 'steel', 'Operations Building'),
  solid(29.95, 4.2, 8.4, -16.0, 3.9, 0.56, 'wall', 'steel', 'Operations Building'),
  solid(12.25, 7.35, 8.4, -16.0, 4.5, 0.56, 'lintel', 'steel', 'Operations Building'),
  solid(26.0, 7.35, 8.4, -16.0, 4.0, 0.56, 'lintel', 'steel', 'Operations Building'),

  // Operations Building Interior Furnishings, Glass Office Partitions, Terminals & Site B Cover!
  //   L1 Reception & Meeting Room
  solid(13.5, 0, 1.25, -21.5, 4.8, 1.5, 'console', 'steel', 'Operations Building'), // Reception / security desk
  solid(23.5, 0, 1.1, -22.5, 5.6, 2.2, 'meetingTable', 'steel', 'Operations Building'), // Conference table
  solid(18.5, 0, 2.5, -27.2, 4.4, 1.4, 'server', 'steel', 'Operations Building'), // Hydro telemetry server bank
  //   L2 Hydro-Control Operations Deck (Site B at x=18, z=-23, y=4.2!)
  solid(18.0, 4.2, 5.45, -23.0, 4.2, 2.0, 'console', 'steel', 'Operations Building'), // Main Dam Control Island (Site B!)
  solid(12.2, 4.2, 6.6, -21.5, 1.4, 4.6, 'server', 'steel', 'Operations Building'), // West telemetry partition
  solid(24.0, 4.2, 5.55, -25.2, 4.0, 1.4, 'console', 'steel', 'Operations Building'), // East hydro SCADA desk
  solid(29.5, 4.2, 6.6, -22.5, 1.6, 5.4, 'server', 'steel', 'Operations Building'), // East comms cabinet
  //   L2 Stair #5 guardrails (cleanly bordering x: 6..10, z: -26..-18 cutout!)
  solid(5.88, 4.2, 5.32, -22.0, 0.24, 8.0, 'railing', 'steel', 'Operations Building'),
  solid(10.12, 4.2, 5.32, -22.0, 0.24, 8.0, 'railing', 'steel', 'Operations Building'),
  solid(8.0, 4.2, 5.32, -17.88, 4.0, 0.24, 'railing', 'steel', 'Operations Building'),

  // --- PANORAMIC TERRACE (NORTH-WEST DAM OVERLOOK, x: -32..2, z: -29..-16, L1 + L2) ---
  // Reinforced canyon rim perimeter railings (keeps players safely inside while framing panoramic Dam view!)
  solid(-15.0, 0, 1.24, -28.85, 33.4, 0.3, 'railing', 'concrete', 'Panoramic Terrace'), // North rim L1 (x: -31.7..1.7)
  solid(-31.85, 0, 1.24, -22.5, 0.3, 12.4, 'railing', 'concrete', 'Panoramic Terrace'), // West canyon rim L1 (z: -28.7..-16.3)
  // L2 Cantilevered Overlook Balcony railings (x: -20..2, z: -20..-16, cleanly leaving Stair #6 at x: -20..-16 open!)
  solid(-7.0, 4.2, 5.36, -19.85, 17.6, 0.3, 'railing', 'steel', 'Panoramic Terrace'), // North balcony rail (x: -15.8..1.8)
  solid(-19.85, 4.2, 5.36, -18.0, 0.3, 3.4, 'railing', 'steel', 'Panoramic Terrace'), // West balcony end rail
  // Terrace tactical cover blocks (reinforced concrete architectural benches & hydro monitoring boxes)
  solid(-25.0, 0, 1.45, -23.5, 4.4, 1.6, 'barrier', 'concrete', 'Panoramic Terrace'),
  solid(-8.5, 0, 1.55, -23.0, 3.2, 2.2, 'equipment', 'steel', 'Panoramic Terrace'),
  solid(-2.0, 0, 1.4, -25.8, 3.0, 1.4, 'barrier', 'concrete', 'Panoramic Terrace'),
  solid(-7.5, 4.2, 5.38, -17.8, 2.8, 1.2, 'barrier', 'steel', 'Panoramic Terrace'),

  // --- CENTRAL COURTYARD (OUTDOOR WET CONCRETE CENTER, x: -9..9, z: -16..18, L1) ---
  // Dark weathered shipping/equipment containers & concrete barriers (breaks spawn-to-spawn sightlines cleanly!)
  solid(-3.8, 0, 2.65, 8.8, 3.0, 6.4, 'container', 'steel', 'Central Courtyard'), // South-West olive equipment container
  solid(4.2, 0, 2.65, -7.2, 3.0, 6.4, 'container', 'steel', 'Central Courtyard'), // North-East charcoal container
  solid(-3.4, 0, 1.45, -9.5, 3.8, 1.4, 'barrier', 'concrete', 'Central Courtyard'),
  solid(3.6, 0, 1.45, 11.2, 3.8, 1.4, 'barrier', 'concrete', 'Central Courtyard'),
  solid(0.2, 0, 2.0, -0.5, 2.6, 2.8, 'equipment', 'steel', 'Central Courtyard'), // Central courtyard transformer housing
  // North boundary between Central Courtyard & Panoramic Terrace is completely OPEN (x: -9..2, z: -16)!
  // Low concrete curbing pillars framing the Staging Courtyard -> Central Courtyard entry (z = 18.0)
  solid(-6.2, 0, 2.2, 18.0, 3.2, 0.7, 'barrier', 'concrete', 'Central Courtyard'),
  solid(6.2, 0, 2.2, 18.0, 3.2, 0.7, 'barrier', 'concrete', 'Central Courtyard'),

  // --- STAGING COURTYARD (SOUTH ATTACKER ARRIVAL YARD, x: -21..21, z: 18..34, L1) ---
  // Heavy concrete & fenced perimeter walls enclosing Staging Courtyard (South road gate open x: -8..8 at z=34.3)
  solid(-21.3, 0, 3.6, 26.3, 0.6, 15.4, 'wall', 'concrete', 'Staging Courtyard'), // West staging wall (z: 18.6..34.0)
  solid(21.3, 0, 3.6, 26.3, 0.6, 15.4, 'wall', 'concrete', 'Staging Courtyard'), // East staging wall (z: 18.6..34.0)
  solid(-14.5, 0, 3.6, 34.3, 13.6, 0.6, 'wall', 'concrete', 'Staging Courtyard'), // South-West gate wall (x: -21.3..-7.7)
  solid(14.5, 0, 3.6, 34.3, 13.6, 0.6, 'wall', 'concrete', 'Staging Courtyard'), // South-East gate wall (x: 7.7..21.3)
  solid(0, 0, 1.35, 21.8, 4.4, 1.3, 'barrier', 'concrete', 'Staging Courtyard'), // Central checkpoint Jersey barrier
  solid(-19.0, 0, 2.8, 22.2, 3.2, 3.6, 'guardBooth', 'concrete', 'Staging Courtyard'), // Checkpoint security booth W
  // Invisible live-phase solid cover blocks matching parked APC hulls (cleanly behind z=26.6 so rear exit at z=25.3 is 100% open!)
  solid(-12.7, 0, 2.65, 29.5, 2.9, 5.4, 'apcCollider', 'steel', 'Staging Courtyard'),
  solid(12.7, 0, 2.65, 29.5, 2.9, 5.4, 'apcCollider', 'steel', 'Staging Courtyard')
]

// Legacy `covers` summary array (for UI counts & minimap outline compatibility)
blackwater.covers = blackwater.solids
  .filter((s) => s.kind !== 'slab' && s.kind !== 'roof' && s.kind !== 'lintel' && s.kind !== 'apcCollider')
  .map((s) => ({
    x: s.x,
    z: s.z,
    w: s.w,
    d: s.d,
    h: s.y1,
    y0: s.y0,
    paint: s.paint,
    landmark: s.kind,
    zone: s.zone
  }))

// ============================================================================
// 4. DETERMINISTIC ARMORED CONVOY (2x 6x6 APCs) FOREST ROAD & ARRIVAL STATE
// ============================================================================
export function blackwaterIntroDuration(round = 1) {
  if (round <= 1) return BLACKWATER_INTRO_MS
  if ((round - 1) % blackwater.swapAfter === 0) return BLACKWATER_SWAP_INTRO_MS
  return BLACKWATER_SHORT_INTRO_MS
}

export function isBlackwaterAttacker(s, p) {
  if (!s || !p) return false
  return p.team === (s.attackTeam ?? 0)
}

// Winding mountain forest road centerline x(z) for z >= FOREST_ROAD_GATE_Z (35m -> 165m).
// Smoothly straightens to x = 0, dx/dz = 0 as it enters the South Security Gate!
export function forestRoadX(z) {
  if (z <= FOREST_ROAD_GATE_Z) return 0
  const t = (z - FOREST_ROAD_GATE_Z) / (FOREST_ROAD_START_Z - FOREST_ROAD_GATE_Z)
  const rampIn = Math.min(1, t * 2.8)
  const env = rampIn * rampIn * (3 - 2 * rampIn)
  return Math.sin(t * Math.PI * 2.1) * 14.5 * env
}

// Sample cubic Bezier point and derivative for the Staging Courtyard tactical V-split curve
function cubicBezier(p0, p1, p2, p3, u) {
  const m = 1 - u
  const x = m * m * m * p0[0] + 3 * m * m * u * p1[0] + 3 * m * u * u * p2[0] + u * u * u * p3[0]
  const z = m * m * m * p0[1] + 3 * m * m * u * p1[1] + 3 * m * u * u * p2[1] + u * u * u * p3[1]
  const dx =
    3 * m * m * (p1[0] - p0[0]) +
    6 * m * u * (p2[0] - p1[0]) +
    3 * u * u * (p3[0] - p2[0])
  const dz =
    3 * m * m * (p1[1] - p0[1]) +
    6 * m * u * (p2[1] - p1[1]) +
    3 * u * u * (p3[1] - p2[1])
  return { x, z, dx, dz }
}

function apcPoseAtProgress(apcIndex, travelT, startZ) {
  const cfg = APC_VEHICLES[apcIndex] || APC_VEHICLES[0]
  const side = cfg.side
  // Lead APC (index 0) crosses gate slightly ahead of Trail APC (index 1) so convoy drives single-file on forest road
  const splitT = apcIndex === 0 ? 0.62 : 0.68
  const p0 = [side * 1.35, FOREST_ROAD_GATE_Z]
  const p1 = [side * 4.5, 21.8]
  const p2 = [side * 10.5, 21.8]
  const p3 = [cfg.parkX, cfg.parkZ]

  let x, z, dx, dz, speedScale
  if (travelT < splitT) {
    const u = Math.max(0, Math.min(1, travelT / splitT))
    // Smooth cruise along the winding forest road, slight lead-trail spacing
    const z0 = startZ + apcIndex * 11.5
    const z1 = FOREST_ROAD_GATE_Z
    // Mild ease-out approaching checkpoint gate
    const ease = u + 0.12 * Math.sin(u * Math.PI * 0.5) * (1 - u)
    z = z0 + (z1 - z0) * ease
    const laneOffset = side * 1.35 * Math.pow(u, 3.0)
    x = forestRoadX(z) + laneOffset
    const eps = 0.25
    const zNext = Math.max(FOREST_ROAD_GATE_Z - 0.1, z - eps)
    const xNext = forestRoadX(zNext) + side * 1.35 * Math.pow(Math.min(1, u + 0.004), 3.0)
    dx = xNext - x
    dz = zNext - z
    speedScale = 1.0
  } else {
    const rawU = Math.max(0, Math.min(1, (travelT - splitT) / (1 - splitT)))
    // Smooth hydraulic braking deceleration into the parked V-formation
    const u = 1 - Math.pow(1 - rawU, 2.35)
    const b = cubicBezier(p0, p1, p2, p3, u)
    x = b.x
    z = b.z
    dx = b.dx
    dz = b.dz
    speedScale = Math.pow(1 - rawU, 1.35) * 0.65
  }

  // Forward heading yaw using arena convention: forward = (-sin(yaw), -cos(yaw))
  const len = Math.max(1e-5, Math.hypot(dx, dz))
  const fx = dx / len
  const fz = dz / len
  const yaw = Math.atan2(-fx, -fz)
  const rearYaw = Math.atan2(fx, fz)

  return { x, z, yaw, rearYaw, fx, fz, speedScale }
}

// Transform local APC coordinates (lx = right of nose, lz = behind nose; rear doors at lz = +3.1) into world XZ
export function apcWorldPoint(v, lx, lz) {
  // Arena forward vector for nose is (-sin(yaw), -cos(yaw)); right is (cos(yaw), -sin(yaw)); rear is (+sin(yaw), +cos(yaw))
  const s = Math.sin(v.yaw)
  const c = Math.cos(v.yaw)
  return {
    x: v.x + lx * c + lz * s,
    z: v.z - lx * s + lz * c
  }
}

export function apcConvoyState(s, now) {
  const round = s?.round || 1
  const dur = blackwaterIntroDuration(round)
  const startZ = round <= 1 ? FOREST_ROAD_START_Z : FOREST_ROAD_SHORT_Z

  const parkedVehicles = () =>
    APC_VEHICLES.map((_, idx) => {
      const pose = apcPoseAtProgress(idx, 1, startZ)
      return {
        ...pose,
        id: APC_VEHICLES[idx].id,
        wheelSpin: 0,
        bounce: 0,
        pitch: 0,
        roll: 0,
        speed: 0
      }
    })

  if (!s || s.phase === 'lobby' || s.phase === 'finished' || s.phase !== 'countdown' || !s.until) {
    return {
      progress: 1,
      travelT: 1,
      doorOpen: 1,
      exitT: 1,
      stopped: true,
      speed: 0,
      vehicles: parkedVehicles()
    }
  }

  const startedAt = s.roundStarted ?? s.until - dur
  const raw = Math.max(0, Math.min(1, (now - startedAt) / Math.max(1, dur)))
  // Vehicles brake to a full stop at 82% of arrival; rear double doors swing open 81% -> 94%;
  // squad steps seamlessly out to rear tarmac threshold 92% -> 100%!
  const travelT = Math.min(1, raw / 0.82)
  const doorOpen = raw <= 0.81 ? 0 : Math.min(1, (raw - 0.81) / 0.13)
  const exitT = raw <= 0.92 ? 0 : Math.min(1, (raw - 0.92) / 0.08)
  const baseSpeed = round <= 1 ? 19.5 : 12.5

  const vehicles = APC_VEHICLES.map((cfg, idx) => {
    const pose = apcPoseAtProgress(idx, travelT, startZ)
    const speed = travelT < 1 ? baseSpeed * pose.speedScale : 0
    // Subtle suspension bounce on wet mountain road + realistic nose dive while braking into stop!
    const brakeWindow = Math.max(0, 1 - Math.abs(raw - 0.78) / 0.12)
    const roadVib = travelT < 1 ? Math.sin(raw * 46 + idx * 1.9) * 0.022 * pose.speedScale : 0
    const stopRock = raw > 0.80 && raw < 0.90 ? Math.sin(((raw - 0.80) / 0.10) * Math.PI * 2) * 0.018 * (1 - (raw - 0.80) / 0.10) : 0
    const pitch = brakeWindow * 0.032 + stopRock
    const roll = travelT < 1 && travelT > 0.62 ? -cfg.side * 0.028 * pose.speedScale : 0
    return {
      ...pose,
      id: cfg.id,
      wheelSpin: travelT * (round <= 1 ? 58 : 24),
      bounce: roadVib,
      pitch,
      roll,
      speed
    }
  })

  return {
    progress: raw,
    travelT,
    doorOpen,
    exitT,
    stopped: travelT >= 1,
    speed: vehicles[0].speed,
    vehicles
  }
}

export function syncBlackwaterRider(p, s, now) {
  if (!p || !s || s.map !== blackwater.id || !p.inApc) return
  const convoy = apcConvoyState(s, now)
  const v = convoy.vehicles[p.apcIndex || 0] || convoy.vehicles[0]
  // Seated inside rear troop bay (lz = apcLz), then step smoothly through open rear doors to lz = +4.15 at exitT = 1
  const exitEase = convoy.exitT * convoy.exitT * (3 - 2 * convoy.exitT)
  const lz = (p.apcLz || 0.8) + (4.15 - (p.apcLz || 0.8)) * exitEase
  const lx = (p.apcLx || 0) * (1 - exitEase * 0.18)
  const pt = apcWorldPoint(v, lx, lz)
  p.x = pt.x
  p.y = BLACKWATER_Y_GROUND + (1 - exitEase) * 0.24
  p.z = pt.z
  p.vy = 0
  if (s.phase === 'live') {
    const parked = apcPoseAtProgress(p.apcIndex || 0, 1, FOREST_ROAD_START_Z)
    const outPt = apcWorldPoint(parked, (p.apcLx || 0) * 0.82, 4.15)
    p.inApc = false
    p.x = outPt.x
    p.y = BLACKWATER_Y_GROUND
    p.z = outPt.z
    p.yaw = parked.rearYaw
  }
}

export function blackwaterSpawn(p, s, now) {
  const atk = isBlackwaterAttacker(s, p)
  const teamMembers = (s.players || [])
    .filter((q) => q.team === p.team)
    .sort((a, b) => a.slot - b.slot)
  const idx = Math.max(0, teamMembers.findIndex((q) => q.id === p.id))

  if (atk) {
    const seat = APC_SEATS[idx % APC_SEATS.length]
    const convoy = apcConvoyState(s, now)
    const v = convoy.vehicles[seat.apc] || convoy.vehicles[0]
    const parked = apcPoseAtProgress(seat.apc, 1, FOREST_ROAD_START_Z)
    const inTransit = s.phase === 'countdown'
    const pt = inTransit
      ? apcWorldPoint(v, seat.lx, seat.lz)
      : apcWorldPoint(parked, seat.lx * 0.82, 4.15)
    return {
      x: pt.x,
      y: inTransit ? BLACKWATER_Y_GROUND + 0.24 : BLACKWATER_Y_GROUND,
      z: pt.z,
      yaw: parked.rearYaw, // Facing straight North out the open rear doors into the complex!
      pitch: -0.015,
      inApc: inTransit,
      apcIndex: seat.apc,
      apcLx: seat.lx,
      apcLz: seat.lz,
      inCableCar: false,
      riding: false,
      driving: false,
      swimming: false,
      inHeli: false,
      piloting: false,
      primaryLost: false
    }
  }

  // Defenders deploy inside the North Operations Building (L2 & L1) & Panoramic Terrace East threshold
  const defSpots = [
    { x: 18.0, y: BLACKWATER_Y_UPPER, z: -26.8, yaw: Math.PI }, // Operations L2 North Deck (Site B)
    { x: 14.5, y: BLACKWATER_Y_GROUND, z: -25.5, yaw: Math.PI }, // Operations L1 West Lobby
    { x: -5.5, y: BLACKWATER_Y_GROUND, z: -20.5, yaw: Math.PI }, // Panoramic Terrace East Threshold
    { x: 26.5, y: BLACKWATER_Y_GROUND, z: -25.8, yaw: Math.PI } // Operations L1 East Briefing Wing
  ]
  const spot = defSpots[idx % defSpots.length]
  return {
    x: spot.x,
    y: spot.y,
    z: spot.z,
    yaw: spot.yaw,
    pitch: -0.01,
    inApc: false,
    apcIndex: 0,
    apcLx: 0,
    apcLz: 0,
    inCableCar: false,
    riding: false,
    driving: false,
    swimming: false,
    inHeli: false,
    piloting: false,
    primaryLost: false
  }
}

// ============================================================================
// 5. 3D WALKABLE FLOOR / RAMP / SOLID COLLISION & ZONE / SURFACE QUERIES
// ============================================================================
function rampYAt(r, x, z) {
  const halfW = r.w / 2 + 0.22
  const halfD = r.d / 2 + 0.22
  if (Math.abs(x - r.x) > halfW || Math.abs(z - r.z) > halfD) return null
  const coord = r.axis === 'z' ? z : x
  const t = Math.max(0, Math.min(1, (coord - r.lowEnd) / (r.highEnd - r.lowEnd)))
  return r.yLow + (r.yHigh - r.yLow) * t
}

export function blackwaterFloorAt(x, z, curY = 0) {
  let bestY = -Infinity
  let bestInfo = null
  const ceiling = curY + STEP_UP + 0.16

  for (let i = 0; i < blackwater.floors.length; i++) {
    const f = blackwater.floors[i]
    if (f.y > ceiling) continue
    if (Math.abs(x - f.x) <= f.w / 2 + 0.16 && Math.abs(z - f.z) <= f.d / 2 + 0.16) {
      if (f.y > bestY) {
        bestY = f.y
        bestInfo = f
      }
    }
  }
  for (let i = 0; i < blackwater.ramps.length; i++) {
    const r = blackwater.ramps[i]
    const ry = rampYAt(r, x, z)
    if (ry != null && ry <= ceiling && ry > bestY) {
      bestY = ry
      bestInfo = r
    }
  }
  return bestInfo ? { y: bestY, surface: bestInfo.surface, zone: bestInfo.zone, indoor: bestInfo.indoor } : null
}

export function blackwaterZoneAt(x, y, z) {
  const hit = blackwaterFloorAt(x, z, y + 0.2)
  const level = y >= 2.3 ? 'L2' : 'L1'
  return {
    zone: hit?.zone || 'Blackwater Dam',
    surface: hit?.surface || 'wet-concrete',
    indoor: !!hit?.indoor,
    level
  }
}

export function blackwaterOpen(x, z, y = 0, crouch = false) {
  if (
    x < blackwater.minX + PLAYER_R ||
    x > blackwater.maxX - PLAYER_R ||
    z < blackwater.minZ + PLAYER_R ||
    z > blackwater.maxZ - PLAYER_R
  )
    return false
  // Strictly enforce non-playable forested corners flanking Staging Courtyard (z > 18)
  if (z > 18.0 - PLAYER_R && (x < -21.0 + PLAYER_R || x > 21.0 - PLAYER_R)) return false

  const bodyLow = y + STEP_UP
  const bodyHigh = y + (crouch ? CROUCH_H : PLAYER_H)
  for (let i = 0; i < blackwater.solids.length; i++) {
    const b = blackwater.solids[i]
    if (b.y1 <= bodyLow || b.y0 >= bodyHigh) continue
    if (Math.abs(x - b.x) < b.w / 2 + PLAYER_R && Math.abs(z - b.z) < b.d / 2 + PLAYER_R) {
      return false
    }
  }
  return true
}

function ceilingAbove(x, z, y, crouch = false) {
  const head = y + (crouch ? CROUCH_H : PLAYER_H)
  let ceil = Infinity
  for (let i = 0; i < blackwater.solids.length; i++) {
    const b = blackwater.solids[i]
    if (b.y0 < head - 0.15) continue
    if (Math.abs(x - b.x) < b.w / 2 + PLAYER_R * 0.85 && Math.abs(z - b.z) < b.d / 2 + PLAYER_R * 0.85) {
      if (b.y0 < ceil) ceil = b.y0
    }
  }
  return ceil
}

export function blackwaterCanStep(x, z, curY, crouch = false) {
  const floorHit = blackwaterFloorAt(x, z, curY)
  if (!floorHit) return false
  const targetY = floorHit.y > curY ? floorHit.y : curY
  return blackwaterOpen(x, z, targetY, crouch)
}

// ============================================================================
// 6. OBJECTIVE INTERACTION (EXISTING ATTACK/DEFEND C4 PLANT & DEFUSE)
// ============================================================================
export function nearBlackwaterBombSite(p, s) {
  if (!p || !p.hp || p.inApc || !s || s.map !== blackwater.id) return null
  if (!isBlackwaterAttacker(s, p) || s.bomb?.state !== 'carried') return null
  for (const site of blackwater.sites) {
    if (
      Math.abs((p.y || 0) - site.y) <= 1.8 &&
      Math.hypot(p.x - site.x, p.z - site.z) <= site.radius
    ) {
      return site
    }
  }
  return null
}

export function nearBlackwaterPlantedBomb(p, s) {
  if (!p || !p.hp || p.inApc || !s || s.map !== blackwater.id) return false
  if (isBlackwaterAttacker(s, p) || s.bomb?.state !== 'planted') return false
  return (
    Math.abs((p.y || 0) - (s.bomb.y || 0)) <= 1.8 &&
    Math.hypot(p.x - s.bomb.x, p.z - s.bomb.z) <= 3.8
  )
}

export function stepBlackwaterBomb(s, p, cmd, now, dt) {
  if (!s || s.map !== blackwater.id || !s.bomb || !p || !p.hp || p.inApc) return false
  const bomb = s.bomb
  const atk = isBlackwaterAttacker(s, p)

  if (atk && bomb.state === 'carried') {
    const site = nearBlackwaterBombSite(p, s)
    if (site && cmd.interact) {
      if (bomb.planterId && bomb.planterId !== p.id) return false
      bomb.planterId = p.id
      bomb.plantProgress = Math.min(1, (bomb.plantProgress || 0) + (dt * 1000) / BLACKWATER_BOMB_PLANT_MS)
      if (bomb.plantProgress >= 1) {
        bomb.state = 'planted'
        bomb.siteId = site.id
        bomb.x = p.x
        bomb.y = site.y
        bomb.z = p.z
        bomb.plantedAt = now
        bomb.detonateAt = now + BLACKWATER_BOMB_FUSE_MS
        bomb.planterId = null
        bomb.plantProgress = 1
        if (s.until && s.until < bomb.detonateAt + 1000) s.until = bomb.detonateAt + 1000
        p.plants = (p.plants || 0) + 1
      }
      return true
    } else if (bomb.planterId === p.id) {
      bomb.planterId = null
      bomb.plantProgress = 0
    }
  }

  if (!atk && bomb.state === 'planted') {
    if (nearBlackwaterPlantedBomb(p, s) && cmd.interact) {
      if (bomb.defuserId && bomb.defuserId !== p.id) return false
      bomb.defuserId = p.id
      bomb.defuseProgress = Math.min(1, (bomb.defuseProgress || 0) + (dt * 1000) / BLACKWATER_BOMB_DEFUSE_MS)
      if (bomb.defuseProgress >= 1) {
        bomb.state = 'defused'
        bomb.defuserId = null
        bomb.defuseProgress = 1
        p.defuses = (p.defuses || 0) + 1
      }
      return true
    } else if (bomb.defuserId === p.id) {
      bomb.defuserId = null
      bomb.defuseProgress = 0
    }
  }
  return false
}

// ============================================================================
// 7. 3D PLAYER MOVEMENT STEP FOR BLACKWATER DAM
// ============================================================================
export function moveBlackwater(p, s, cmd, now, dx, dz, dt) {
  if (p.inApc) {
    syncBlackwaterRider(p, s, now)
    return
  }

  // Hold player steady while planting/defusing C4
  if (stepBlackwaterBomb(s, p, cmd, now, dt)) {
    p.vy = 0
    return
  }

  const prevY = p.y || 0
  if (blackwaterCanStep(p.x + dx, p.z, prevY, p.crouch)) p.x += dx
  if (blackwaterCanStep(p.x, p.z + dz, prevY, p.crouch)) p.z += dz

  const support = blackwaterFloorAt(p.x, p.z, prevY)
  const floorY = support ? support.y : BLACKWATER_Y_GROUND
  const grounded = prevY <= floorY + 0.08 && (p.vy || 0) <= 0.1

  if (cmd.jump && grounded && !p.crouch) {
    p.vy = 5.35
  } else if (grounded && support) {
    p.y = floorY
    p.vy = 0
    return
  }

  p.vy = (p.vy || 0) - 15 * dt
  let nextY = prevY + p.vy * dt
  if (p.vy > 0) {
    const ceil = ceilingAbove(p.x, p.z, prevY, p.crouch)
    const maxY = ceil - (p.crouch ? CROUCH_H : PLAYER_H) - 0.02
    if (nextY > maxY) {
      nextY = Math.max(prevY, maxY)
      p.vy = 0
    }
  }
  if (nextY <= floorY) {
    if (p.vy < -12.5) {
      const damage = Math.min(p.hp, Math.max(1, Math.round((-p.vy - 12.5) * 4.5)))
      p.hp -= damage
      p.fallHit = { at: now, damage }
    }
    p.y = floorY
    p.vy = 0
  } else {
    p.y = nextY
  }
}

// ============================================================================
// 8. 3D RAYCAST BOXES FOR WALLDISTANCE (bullets + bot LOS)
// ============================================================================
export function blackwaterRayBoxes() {
  const boxes = blackwater.solids.map((b) => [
    b.x - b.w / 2,
    b.y0,
    b.z - b.d / 2,
    b.x + b.w / 2,
    b.y1,
    b.z + b.d / 2
  ])
  // Solid ground bedrock slab below L1 (y = 0)
  boxes.push([-36, -4, -32, 36, BLACKWATER_Y_GROUND, 38])
  // Stepped underside boxes along each staircase for realistic cover & LOS blocking
  for (const r of blackwater.ramps) {
    const steps = 5
    for (let i = 0; i < steps; i++) {
      const f0 = i / steps
      const f1 = (i + 1) / steps
      const z0 = r.lowEnd + (r.highEnd - r.lowEnd) * f0
      const z1 = r.lowEnd + (r.highEnd - r.lowEnd) * f1
      const top = r.yLow + (r.yHigh - r.yLow) * ((f0 + f1) / 2) - 0.08
      const bot = top - 0.34
      boxes.push([
        r.x - r.w / 2,
        bot,
        Math.min(z0, z1),
        r.x + r.w / 2,
        top,
        Math.max(z0, z1)
      ])
    }
  }
  return boxes
}

// Utility: compute exact indoor/outdoor walkable area ratio for balance validation
export function blackwaterAreaStats() {
  let indoor = 0
  let outdoor = 0
  for (const f of blackwater.floors) {
    const area = f.w * f.d
    if (f.indoor) indoor += area
    else outdoor += area
  }
  const total = indoor + outdoor
  return {
    indoor,
    outdoor,
    total,
    indoorRatio: total ? indoor / total : 0,
    outdoorRatio: total ? outdoor / total : 0
  }
}
