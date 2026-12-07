// Blackwater Dam — remote forested valley hydroelectric complex competitive PvP map.
// Signature features: twin 6x6 armored personnel carriers (APCs) arriving smoothly along
// a winding 2-lane wet pine-forest road into a Staging Courtyard with automatic rear doors
// (players remain inside their vehicle at live and move out themselves), monumental
// double-height Industrial Hall centerpiece, brutalist concrete & modern glass architecture
// across 2 spacious playable levels (~63% indoor / ~37% outdoor), and a colossal decorative
// concrete hydroelectric dam dominating the northern canyon.

import { placeBombInFront, segmentBlockedByBoxes } from './bomb-utils.js'

export const BLACKWATER_Y_GROUND = 0.0
export const BLACKWATER_Y_UPPER = 4.4
export const BLACKWATER_APC_FLOOR_Y = 0.36

export const BLACKWATER_INTRO_MS = 9200 // Full Round 1 armored convoy arrival (9.2s)
export const BLACKWATER_SHORT_INTRO_MS = 7000 // Round 2+ courtyard pull-in & buy window (7.0s)
export const BLACKWATER_SWAP_INTRO_MS = 8000 // Side-swap round arrival (Round 5, 8.0s)

export const BLACKWATER_BOMB_PLANT_MS = 3000
export const BLACKWATER_BOMB_DEFUSE_MS = 4500
export const BLACKWATER_BOMB_FUSE_MS = 35000

const PLAYER_R = 0.34
const PLAYER_H = 1.72
const CROUCH_H = 1.18
const STEP_UP = 0.52

// Twin armored personnel carriers (BW-01 West, BW-02 East) parked parallel facing South (rear doors open straight North!)
export const APC_VEHICLES = [
  { id: 'BW-01', side: -1, accent: '#c99c38', parkX: -14.5, parkZ: 34.0 },
  { id: 'BW-02', side: 1, accent: '#6d8f72', parkX: 14.5, parkZ: 34.0 }
]

export const FOREST_ROAD_START_Z = 124
export const FOREST_ROAD_GATE_Z = 45.0
export const FOREST_ROAD_SHORT_Z = 68.0

// Two seated riders per APC positioned forward in the spacious 5.2m troop bay so the full interior,
// benches, side windows, squadmate, and rear double-doors frame cleanly in inside-car POV!
const APC_SEATS = [
  { apc: 0, lx: -0.62, lz: -0.25 },
  { apc: 1, lx: 0.62, lz: -0.25 },
  { apc: 0, lx: 0.62, lz: 1.05 },
  { apc: 1, lx: -0.62, lz: 1.05 }
]

const floor = (x, z, w, d, y, surface, zone, indoor = false, vehicleDeck = false) => ({
  x,
  z,
  w,
  d,
  y,
  surface,
  zone,
  indoor,
  vehicleDeck
})

// axis: 'z' means elevation interpolates along Z; lowEnd -> yLow, highEnd -> yHigh
const ramp = (x, z, w, d, axis, lowEnd, highEnd, yLow, yHigh, surface, zone, indoor = false, vehicleRamp = false) => ({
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
  indoor,
  vehicleRamp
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
  x: 42,
  z: 44,
  minX: -42,
  maxX: 42,
  minZ: -38,
  maxZ: 44,
  teams: ['Raiders', 'Defenders'],
  swapAfter: 4,
  winScore: 5,
  roundSec: 75,
  sites: [
    {
      id: 'A',
      name: 'Industrial Hall',
      short: 'Site A · Turbine L1',
      x: -26.0,
      y: BLACKWATER_Y_GROUND,
      z: -1.0,
      radius: 5.4
    },
    {
      id: 'B',
      name: 'Operations Building',
      short: 'Site B · Hydro Ops L2',
      x: 24.0,
      y: BLACKWATER_Y_UPPER,
      z: -29.0,
      radius: 5.2
    }
  ]
}

// ============================================================================
// 1. EXPANDED WALKABLE FLOORS ACROSS 2 LEVELS (84m x 82m, ~63.5% INDOOR / ~36.5% OUTDOOR)
//    Strictly disjoint non-overlapping slabs at each elevation -> zero z-fighting!
// ============================================================================
blackwater.floors = [
  // --- LEVEL 1 (y = 0.0) : GROUND FLOOR & EXTERIOR COURTYARDS ---
  // Industrial Hall L1 (West, x: -42..-12, z: -20..22) — monumental double-height turbine hall (1,260 m² indoor)
  floor(-27, 1, 30, 42, BLACKWATER_Y_GROUND, 'concrete', 'Industrial Hall', true),
  // Central Courtyard L1 (Center, x: -12..12, z: -20..22) — wide open wet concrete courtyard (1,008 m² outdoor)
  floor(0, 1, 24, 42, BLACKWATER_Y_GROUND, 'wet-concrete', 'Central Courtyard', false),
  // Maintenance Workshop L1 (East, x: 12..42, z: -20..22) — warm enclosed industrial workshop (1,260 m² indoor)
  floor(27, 1, 30, 42, BLACKWATER_Y_GROUND, 'concrete', 'Maintenance Workshop', true),
  // Panoramic Terrace L1 (North-West, x: -42..2, z: -38..-20) — overlooks enormous concrete dam (792 m² outdoor)
  floor(-20, -29, 44, 18, BLACKWATER_Y_GROUND, 'wet-concrete', 'Panoramic Terrace', false),
  // Operations Building L1 (North-East, x: 2..42, z: -38..-20) — modern administrative lobby & meeting rooms (720 m² indoor)
  floor(22, -29, 40, 18, BLACKWATER_Y_GROUND, 'tile', 'Operations Building', true),
  // Staging Courtyard L1 (South, x: -28..28, z: 22..44) — spacious armored convoy arrival yard (1,232 m² outdoor)
  floor(0, 33, 56, 22, BLACKWATER_Y_GROUND, 'wet-asphalt', 'Staging Courtyard', false),

  // Parked APC walk-in interior floor decks (collision only; rendered by the animated APC vehicles!)
  // Parked at (-14.5, 34.0) & (+14.5, 34.0), cabin interior z: 30.4..35.4, x: ±(13.2..15.8), y = 0.36
  floor(-14.5, 32.9, 2.52, 5.0, BLACKWATER_APC_FLOOR_Y, 'metal', 'Staging Courtyard', true, true),
  floor(14.5, 32.9, 2.52, 5.0, BLACKWATER_APC_FLOOR_Y, 'metal', 'Staging Courtyard', true, true),

  // --- LEVEL 2 (y = 4.4) : UPPER MEZZANINES, BRIDGE, OPS DECK & TERRACE OVERLOOK ---
  // Industrial Hall L2 East Catwalk overlooking turbine floor (x: -18..-12, z: -20..22)
  floor(-15, 1, 6, 42, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // Industrial Hall L2 South Crane Balcony (x: -42..-18, z: 14..22)
  floor(-30, 18, 24, 8, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // Industrial Hall L2 North Turbine Gallery (x: -42..-18, z: -20..-12)
  floor(-30, -16, 24, 8, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // Enclosed Upper Crossover Bridge spanning Central Courtyard (x: -12..12, z: -2..4)
  floor(0, 1, 24, 6, BLACKWATER_Y_UPPER, 'metal', 'Central Courtyard', true),
  // Maintenance Workshop L2 West Pipe Gallery (x: 12..19, z: -20..22)
  floor(15.5, 1, 7, 42, BLACKWATER_Y_UPPER, 'grate', 'Maintenance Workshop', true),
  // Maintenance Workshop L2 South Control Loft (x: 19..42, z: 10..22)
  floor(30.5, 16, 23, 12, BLACKWATER_Y_UPPER, 'metal', 'Maintenance Workshop', true),
  // Maintenance Workshop L2 East Service Catwalk (x: 36..42, z: -20..10)
  floor(39, -5, 6, 30, BLACKWATER_Y_UPPER, 'grate', 'Maintenance Workshop', true),
  // Operations Building L2 partitioned cleanly around Stair #5 cutout (x: 8..12, z: -32..-23)
  floor(5, -29, 6, 18, BLACKWATER_Y_UPPER, 'tile', 'Operations Building', true), // West strip (x: 2..8, z: -38..-20)
  floor(27, -29, 30, 18, BLACKWATER_Y_UPPER, 'tile', 'Operations Building', true), // East Ops Deck · Site B (x: 12..42, z: -38..-20)
  floor(10, -35, 4, 6, BLACKWATER_Y_UPPER, 'tile', 'Operations Building', true), // North stair landing (x: 8..12, z: -38..-32)
  floor(10, -21.5, 4, 3, BLACKWATER_Y_UPPER, 'tile', 'Operations Building', true), // South stair apron (x: 8..12, z: -23..-20)
  // Panoramic Terrace L2 Cantilevered Dam Overlook Balcony (x: -24..2, z: -25..-20)
  floor(-11, -22.5, 26, 5, BLACKWATER_Y_UPPER, 'wet-concrete', 'Panoramic Terrace', false)
]

// ============================================================================
// 2. SIX WIDE INDUSTRIAL STAIRCASES (L1 <-> L2) + TWIN APC BOARDING RAMPS
// ============================================================================
blackwater.ramps = [
  // 1. Industrial Hall South Metal Stair (L1 -> South Crane Balcony L2)
  ramp(-34, 9.5, 4.4, 9, 'z', 5, 14, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // 2. Industrial Hall North Metal Stair (L1 -> North Turbine Gallery L2)
  ramp(-34, -7.5, 4.4, 9, 'z', -3, -12, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'grate', 'Industrial Hall', true),
  // 3. Maintenance Workshop South Metal Stair (L1 -> South Control Loft L2)
  ramp(32, 5.5, 4.4, 9, 'z', 1, 10, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'grate', 'Maintenance Workshop', true),
  // 4. Maintenance Workshop North Stair (L1 -> Operations Building L2 East Corridor)
  ramp(32, -15.5, 4.4, 9, 'z', -11, -20, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'metal', 'Maintenance Workshop', true),
  // 5. Operations Building Main Interior Stair (L1 Lobby -> L2 Operations Deck Site B)
  ramp(10, -27.5, 4, 9, 'z', -23, -32, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'concrete', 'Operations Building', true),
  // 6. Panoramic Terrace Exterior Concrete Stair (Terrace L1 -> Terrace Overlook Balcony L2)
  ramp(-22, -29.5, 4, 9, 'z', -34, -25, BLACKWATER_Y_GROUND, BLACKWATER_Y_UPPER, 'wet-concrete', 'Panoramic Terrace', false),
  // 7-8. Smooth deployed steel rear boarding ramps descending from parked APC cabin decks (0.36 -> 0.0)
  ramp(-14.5, 29.75, 2.3, 1.3, 'z', 29.1, 30.4, BLACKWATER_Y_GROUND, BLACKWATER_APC_FLOOR_Y, 'metal', 'Staging Courtyard', false, true),
  ramp(14.5, 29.75, 2.3, 1.3, 'z', 29.1, 30.4, BLACKWATER_Y_GROUND, BLACKWATER_APC_FLOOR_Y, 'metal', 'Staging Courtyard', false, true)
]

// ============================================================================
// 3. 3D SOLID ARCHITECTURAL WALLS, SLABS, ROOFS, RAILINGS, COVER & OPEN-BACK APC SHELLS
//    Strictly non-overlapping coordinates so rendered geometry has zero z-fighting!
// ============================================================================
blackwater.solids = [
  // --- STRUCTURAL FLOOR/CEILING SLABS (block vertical gunfire between L1 & L2!) ---
  solid(-15, 4.06, 4.4, 1, 6, 42, 'slab', 'steel', 'Industrial Hall'),
  solid(-30, 4.06, 4.4, 18, 24, 8, 'slab', 'steel', 'Industrial Hall'),
  solid(-30, 4.06, 4.4, -16, 24, 8, 'slab', 'steel', 'Industrial Hall'),
  solid(0, 4.06, 4.4, 1, 24, 6, 'slab', 'steel', 'Central Courtyard'),
  solid(15.5, 4.06, 4.4, 1, 7, 42, 'slab', 'steel', 'Maintenance Workshop'),
  solid(30.5, 4.06, 4.4, 16, 23, 12, 'slab', 'steel', 'Maintenance Workshop'),
  solid(39, 4.06, 4.4, -5, 6, 30, 'slab', 'steel', 'Maintenance Workshop'),
  solid(5, 4.06, 4.4, -29, 6, 18, 'slab', 'concrete', 'Operations Building'),
  solid(27, 4.06, 4.4, -29, 30, 18, 'slab', 'concrete', 'Operations Building'),
  solid(10, 4.06, 4.4, -35, 4, 6, 'slab', 'concrete', 'Operations Building'),
  solid(10, 4.06, 4.4, -21.5, 4, 3, 'slab', 'concrete', 'Operations Building'),
  solid(-11, 4.06, 4.4, -22.5, 26, 5, 'slab', 'concrete', 'Panoramic Terrace'),

  // --- MONUMENTAL ROOFS (Industrial Hall rises to 11.6m for overhead bridge crane!) ---
  solid(-27, 11.6, 12.2, 1, 31.2, 43.2, 'roof', 'concrete', 'Industrial Hall'),
  solid(27, 8.8, 9.3, 1.3, 31.2, 42.56, 'roof', 'steel', 'Maintenance Workshop'),
  solid(22, 8.8, 9.4, -29.3, 41.2, 18.56, 'roof', 'steel', 'Operations Building'),
  solid(0, 7.9, 8.3, 1, 23.4, 6.2, 'roof', 'steel', 'Central Courtyard'),

  // --- INDUSTRIAL HALL (WEST MONUMENTAL CENTERPIECE, x: -42..-12, z: -20..22, y: 0..11.6) ---
  // West exterior brutalist wall (x = -42.3) with tall industrial forest windows at y: 4.4..9.4!
  solid(-42.3, 0, 4.4, 1, 0.6, 42.0, 'wall', 'concrete', 'Industrial Hall'),
  solid(-42.3, 9.4, 11.6, 1, 0.6, 42.0, 'lintel', 'concrete', 'Industrial Hall'),
  solid(-42.3, 4.4, 9.4, -16.5, 0.6, 7.0, 'wall', 'concrete', 'Industrial Hall'),
  solid(-42.3, 4.4, 9.4, 1.0, 0.6, 5.0, 'wall', 'concrete', 'Industrial Hall'),
  solid(-42.3, 4.4, 9.4, 18.5, 0.6, 7.0, 'wall', 'concrete', 'Industrial Hall'),

  // Industrial Hall South Facade (z = 22.3; wide 6m staging roll-up gate at x: -22..-16!)
  solid(-32.0, 0, 11.6, 22.3, 20.0, 0.6, 'wall', 'concrete', 'Industrial Hall'),
  solid(-19.0, 4.06, 11.6, 22.3, 6.0, 0.6, 'wall', 'concrete', 'Industrial Hall'),
  solid(-14.0, 0, 11.6, 22.3, 4.0, 0.6, 'wall', 'concrete', 'Industrial Hall'),

  // Industrial Hall North Facade (z = -20.0, split cleanly around L2 slab [4.06..4.4])
  //   L1 doors onto Panoramic Terrace: West x:-36..-30 (6m) & East x:-18..-14 (4m)
  solid(-39.0, 0, 4.06, -20.0, 6.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),
  solid(-24.0, 0, 4.06, -20.0, 12.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),
  solid(-13.0, 0, 4.06, -20.0, 2.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),
  //   L2 door onto Panoramic Terrace Overlook Balcony: x:-18..-14 (4m wide!)
  solid(-30.0, 4.4, 11.6, -20.0, 24.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),
  solid(-16.0, 7.8, 11.6, -20.0, 4.0, 0.56, 'lintel', 'concrete', 'Industrial Hall'),
  solid(-13.0, 4.4, 11.6, -20.0, 2.0, 0.56, 'wall', 'concrete', 'Industrial Hall'),

  // Industrial Hall East Wall facing Central Courtyard (x = -12.0, z: -19.7..21.9)
  //   L1: Two wide 6m bay doorways into Central Courtyard at z: -12..-6 and z: 7..13
  solid(-12.0, 0, 4.06, -15.85, 0.56, 7.7, 'wall', 'concrete', 'Industrial Hall'),
  solid(-12.0, 0, 4.06, 0.5, 0.56, 13.0, 'wall', 'concrete', 'Industrial Hall'),
  solid(-12.0, 0, 4.06, 17.45, 0.56, 8.9, 'wall', 'concrete', 'Industrial Hall'),
  //   L2: Open entrance into Upper Crossover Bridge at z: -2..4 (6m); tall clerestory windows N & S!
  solid(-12.0, 4.4, 5.45, -10.85, 0.56, 17.7, 'sill', 'concrete', 'Industrial Hall'),
  solid(-12.0, 8.0, 11.6, -10.85, 0.56, 17.7, 'lintel', 'concrete', 'Industrial Hall'),
  solid(-12.0, 7.9, 11.6, 1.0, 0.56, 6.0, 'lintel', 'concrete', 'Industrial Hall'),
  solid(-12.0, 4.4, 5.45, 12.95, 0.56, 17.9, 'sill', 'concrete', 'Industrial Hall'),
  solid(-12.0, 8.0, 11.6, 12.95, 0.56, 17.9, 'lintel', 'concrete', 'Industrial Hall'),

  // Industrial Hall Monumental Concrete Pillars, L2 Guardrails & Colossal Hydro-Turbines (Site A!)
  solid(-20.0, 0, 11.6, -8.0, 1.4, 1.4, 'pillar', 'concrete', 'Industrial Hall'),
  solid(-20.0, 0, 11.6, 8.5, 1.4, 1.4, 'pillar', 'concrete', 'Industrial Hall'),
  solid(-28.5, 0, 3.4, -7.5, 4.4, 6.4, 'turbine', 'steel', 'Industrial Hall'), // Colossal Hydro-Turbine Unit 01
  solid(-28.5, 0, 3.4, 6.5, 4.4, 6.4, 'turbine', 'steel', 'Industrial Hall'), // Colossal Hydro-Turbine Unit 02
  solid(-39.8, 0, 2.7, 1.0, 2.8, 8.4, 'switchgear', 'steel', 'Industrial Hall'), // West HV control bank
  solid(-19.5, 0, 1.55, 0.5, 2.6, 4.2, 'crate', 'crate', 'Industrial Hall'), // Site A tactical pallet cover
  solid(-24.5, 0, 1.4, 15.8, 4.6, 1.5, 'barrier', 'concrete', 'Industrial Hall'), // South gate cover
  solid(-24.5, 0, 1.4, -15.0, 4.6, 1.5, 'barrier', 'concrete', 'Industrial Hall'), // North gate cover
  // Industrial Hall L2 safety railings overlooking the double-height turbine floor
  solid(-17.88, 4.4, 5.52, 1.0, 0.24, 26.0, 'railing', 'steel', 'Industrial Hall'), // East catwalk edge (z: -12..14)
  solid(-25.0, 4.4, 5.52, 14.12, 13.4, 0.24, 'railing', 'steel', 'Industrial Hall'), // South balcony E of Stair #1 (x: -31.7..-18.3)
  solid(-39.1, 4.4, 5.52, 14.12, 5.4, 0.24, 'railing', 'steel', 'Industrial Hall'), // South balcony W of Stair #1 (x: -41.8..-36.4)
  solid(-25.0, 4.4, 5.52, -12.12, 13.4, 0.24, 'railing', 'steel', 'Industrial Hall'), // North gallery E of Stair #2
  solid(-39.1, 4.4, 5.52, -12.12, 5.4, 0.24, 'railing', 'steel', 'Industrial Hall'), // North gallery W of Stair #2
  solid(-14.6, 4.4, 5.65, -7.5, 1.8, 2.6, 'crate', 'crate', 'Industrial Hall'),
  solid(-14.6, 4.4, 5.65, 8.5, 1.8, 2.6, 'crate', 'crate', 'Industrial Hall'),

  // --- ENCLOSED UPPER CROSSOVER BRIDGE (L2, x: -12..12, z: -2..4, y: 4.4..7.9) ---
  solid(0, 4.4, 5.42, -1.86, 23.4, 0.28, 'sill', 'steel', 'Central Courtyard'),
  solid(0, 7.15, 7.9, -1.86, 23.4, 0.28, 'lintel', 'steel', 'Central Courtyard'),
  solid(0, 4.4, 5.42, 3.86, 23.4, 0.28, 'sill', 'steel', 'Central Courtyard'),
  solid(0, 7.15, 7.9, 3.86, 23.4, 0.28, 'lintel', 'steel', 'Central Courtyard'),
  solid(-6.0, 0, 4.06, 1.0, 1.0, 1.0, 'pillar', 'concrete', 'Central Courtyard'),
  solid(6.0, 0, 4.06, 1.0, 1.0, 1.0, 'pillar', 'concrete', 'Central Courtyard'),
  solid(0, 4.4, 5.62, 1.0, 2.8, 1.4, 'barrier', 'steel', 'Central Courtyard'),

  // --- MAINTENANCE WORKSHOP (EAST WARM INDUSTRIAL BAY, x: 12..42, z: -20..22, y: 0..8.8) ---
  solid(42.3, 0, 8.8, 1, 0.6, 42.0, 'wall', 'concrete', 'Maintenance Workshop'),
  // South wall (z = 22.3; wide 6m staging roll-up gate at x: 16..22!)
  solid(14.0, 0, 8.8, 22.3, 4.0, 0.6, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(19.0, 4.06, 8.8, 22.3, 6.0, 0.6, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(32.0, 0, 8.8, 22.3, 20.0, 0.6, 'wall', 'concrete', 'Maintenance Workshop'),
  // West wall facing Central Courtyard (x = 12.0, z: -19.7..21.9)
  solid(12.0, 0, 4.06, -15.85, 0.56, 7.7, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(12.0, 0, 4.06, 0.5, 0.56, 13.0, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(12.0, 0, 4.06, 17.45, 0.56, 8.9, 'wall', 'concrete', 'Maintenance Workshop'),
  solid(12.0, 4.4, 5.45, -10.85, 0.56, 17.7, 'sill', 'steel', 'Maintenance Workshop'),
  solid(12.0, 7.5, 8.8, -10.85, 0.56, 17.7, 'lintel', 'steel', 'Maintenance Workshop'),
  solid(12.0, 7.5, 8.8, 1.0, 0.56, 6.0, 'lintel', 'steel', 'Maintenance Workshop'),
  solid(12.0, 4.4, 5.45, 12.95, 0.56, 17.9, 'sill', 'steel', 'Maintenance Workshop'),
  solid(12.0, 7.5, 8.8, 12.95, 0.56, 17.9, 'lintel', 'steel', 'Maintenance Workshop'),

  // Maintenance Workshop Interior Props: Workbenches, Tool Cabinets, Hydraulic Machinery & L2 Railings
  solid(23.5, 0, 1.38, -5.0, 5.6, 1.8, 'workbench', 'steel', 'Maintenance Workshop'),
  solid(23.5, 0, 1.38, 6.8, 5.6, 1.8, 'workbench', 'steel', 'Maintenance Workshop'),
  solid(40.2, 0, 2.35, -3.5, 2.2, 6.6, 'toolCabinet', 'steel', 'Maintenance Workshop'),
  solid(40.2, 0, 2.35, 14.5, 2.2, 6.6, 'toolCabinet', 'steel', 'Maintenance Workshop'),
  solid(25.5, 0, 2.75, 16.5, 3.8, 3.8, 'machinery', 'steel', 'Maintenance Workshop'),
  solid(17.8, 0, 1.55, -14.2, 3.2, 2.2, 'crate', 'crate', 'Maintenance Workshop'),
  // Maintenance L2 safety railings cleanly bordering open double-height bay
  solid(18.88, 4.4, 5.52, -4.85, 0.24, 29.7, 'railing', 'steel', 'Maintenance Workshop'), // West gallery edge (z: -19.7..10.0)
  solid(24.5, 4.4, 5.52, 10.12, 10.4, 0.24, 'railing', 'steel', 'Maintenance Workshop'), // South loft W of Stair #3 (x: 19.3..29.7)
  solid(36.12, 4.4, 5.52, -4.85, 0.24, 29.7, 'railing', 'steel', 'Maintenance Workshop'), // East service catwalk inner rail
  solid(15.2, 4.4, 5.65, -8.0, 2.0, 2.6, 'crate', 'crate', 'Maintenance Workshop'),
  solid(25.5, 4.4, 5.8, 16.0, 3.8, 2.0, 'workbench', 'steel', 'Maintenance Workshop'),

  // --- OPERATIONS BUILDING (NORTH-EAST MODERN ADMIN HQ, x: 2..42, z: -38..-20, L1 + L2 Site B!) ---
  // North Panoramic Facade facing Blackwater Dam (z = -38.3)
  solid(22.0, 0, 4.4, -38.3, 40.0, 0.6, 'wall', 'concrete', 'Operations Building'),
  solid(22.0, 4.4, 5.35, -38.3, 40.0, 0.56, 'sill', 'steel', 'Operations Building'),
  solid(22.0, 7.8, 8.8, -38.3, 40.0, 0.56, 'lintel', 'steel', 'Operations Building'),
  solid(14.0, 5.35, 7.8, -38.3, 1.4, 0.56, 'pillar', 'steel', 'Operations Building'),
  solid(30.0, 5.35, 7.8, -38.3, 1.4, 0.56, 'pillar', 'steel', 'Operations Building'),
  // East exterior wall (x = 42.3, z: -38.6..-20.0 -> cleanly meets Maintenance East wall!)
  solid(42.3, 0, 8.8, -29.3, 0.6, 18.6, 'wall', 'concrete', 'Operations Building'),
  // West facade separating Operations from Panoramic Terrace (x = 2.0, z: -37.9..-20.3)
  solid(2.0, 0, 4.06, -34.5, 0.56, 6.8, 'wall', 'concrete', 'Operations Building'),
  solid(2.0, 0, 4.06, -23.15, 0.56, 5.7, 'wall', 'concrete', 'Operations Building'),
  solid(2.0, 4.4, 5.4, -31.45, 0.56, 12.9, 'sill', 'steel', 'Operations Building'),
  solid(2.0, 7.75, 8.8, -31.45, 0.56, 12.9, 'lintel', 'steel', 'Operations Building'),
  solid(2.0, 7.75, 8.8, -22.65, 0.56, 4.7, 'lintel', 'steel', 'Operations Building'),
  // South partition separating Operations from Central Courtyard & Maintenance (z = -20.0, x: 2.3..41.9)
  //   L1: Courtyard entrance x: 2.5..8.5 (6m) & Maintenance door x: 21..27 (6m)
  solid(14.75, 0, 4.06, -20.0, 12.5, 0.56, 'wall', 'concrete', 'Operations Building'),
  solid(34.45, 0, 4.06, -20.0, 14.9, 0.56, 'wall', 'concrete', 'Operations Building'),
  //   L2: Open doorways from Maintenance Pipe Gallery (x: 12.5..18.5), Stair #4 (x: 29.8..34.2) & East Catwalk (x: 36.5..41.5)!
  solid(7.4, 4.4, 5.4, -20.0, 10.2, 0.56, 'sill', 'steel', 'Operations Building'),
  solid(7.4, 7.7, 8.8, -20.0, 10.2, 0.56, 'lintel', 'steel', 'Operations Building'),
  solid(24.15, 4.4, 8.8, -20.0, 11.3, 0.56, 'wall', 'steel', 'Operations Building'),
  solid(35.35, 4.4, 8.8, -20.0, 2.3, 0.56, 'wall', 'steel', 'Operations Building'),
  solid(15.5, 7.7, 8.8, -20.0, 6.0, 0.56, 'lintel', 'steel', 'Operations Building'),
  solid(32.0, 7.7, 8.8, -20.0, 4.4, 0.56, 'lintel', 'steel', 'Operations Building'),
  solid(39.2, 7.7, 8.8, -20.0, 5.4, 0.56, 'lintel', 'steel', 'Operations Building'),

  // Operations Building Interior Furnishings, Glass Office Partitions, Terminals & Site B Cover!
  solid(16.5, 0, 1.3, -27.0, 5.8, 1.7, 'console', 'steel', 'Operations Building'),
  solid(31.0, 0, 1.15, -28.0, 6.8, 2.6, 'meetingTable', 'steel', 'Operations Building'),
  solid(24.0, 0, 2.6, -35.8, 5.6, 1.6, 'server', 'steel', 'Operations Building'),
  //   L2 Hydro-Control Operations Deck (Site B at x=24, z=-29, y=4.4!)
  solid(24.0, 4.4, 5.68, -29.0, 5.2, 2.2, 'console', 'steel', 'Operations Building'),
  solid(15.5, 4.4, 6.85, -28.0, 1.5, 5.6, 'server', 'steel', 'Operations Building'),
  solid(32.5, 4.4, 5.75, -31.8, 4.8, 1.6, 'console', 'steel', 'Operations Building'),
  solid(38.8, 4.4, 6.85, -28.5, 1.8, 6.4, 'server', 'steel', 'Operations Building'),
  //   L2 Stair #5 guardrails (bordering x: 8..12, z: -32..-23 cutout!)
  solid(7.88, 4.4, 5.52, -27.5, 0.24, 9.0, 'railing', 'steel', 'Operations Building'),
  solid(12.12, 4.4, 5.52, -27.5, 0.24, 9.0, 'railing', 'steel', 'Operations Building'),
  solid(10.0, 4.4, 5.52, -22.88, 4.0, 0.24, 'railing', 'steel', 'Operations Building'),

  // --- PANORAMIC TERRACE (NORTH-WEST DAM OVERLOOK, x: -42..2, z: -38..-20, L1 + L2) ---
  solid(-20.0, 0, 1.28, -37.85, 43.4, 0.3, 'railing', 'concrete', 'Panoramic Terrace'), // North canyon rim L1
  solid(-41.85, 0, 1.28, -29.0, 0.3, 17.4, 'railing', 'concrete', 'Panoramic Terrace'), // West canyon rim L1
  // L2 Cantilevered Overlook Balcony railings (x: -24..2, z: -25..-20, leaving Stair #6 at x: -24..-20 open!)
  solid(-9.0, 4.4, 5.56, -24.85, 21.6, 0.3, 'railing', 'steel', 'Panoramic Terrace'), // North balcony rail (x: -19.8..1.8)
  solid(-23.85, 4.4, 5.56, -22.5, 0.3, 4.4, 'railing', 'steel', 'Panoramic Terrace'), // West balcony end rail
  // Terrace tactical cover blocks
  solid(-32.0, 0, 1.5, -30.5, 5.4, 1.8, 'barrier', 'concrete', 'Panoramic Terrace'),
  solid(-11.0, 0, 1.65, -30.0, 3.8, 2.6, 'equipment', 'steel', 'Panoramic Terrace'),
  solid(-2.5, 0, 1.45, -33.5, 3.6, 1.6, 'barrier', 'concrete', 'Panoramic Terrace'),
  solid(-9.0, 4.4, 5.58, -22.4, 3.2, 1.3, 'barrier', 'steel', 'Panoramic Terrace'),

  // --- CENTRAL COURTYARD (OUTDOOR WET CONCRETE CENTER, x: -12..12, z: -20..22, L1) ---
  solid(-5.2, 0, 2.75, 11.2, 3.2, 7.4, 'container', 'steel', 'Central Courtyard'), // South-West olive container
  solid(5.5, 0, 2.75, -9.2, 3.2, 7.4, 'container', 'steel', 'Central Courtyard'), // North-East charcoal container
  solid(-4.5, 0, 1.48, -11.5, 4.4, 1.5, 'barrier', 'concrete', 'Central Courtyard'),
  solid(4.8, 0, 1.48, 13.8, 4.4, 1.5, 'barrier', 'concrete', 'Central Courtyard'),
  solid(0.2, 0, 2.15, -0.5, 3.0, 3.4, 'equipment', 'steel', 'Central Courtyard'),
  solid(-8.8, 0, 2.55, 22.0, 5.6, 0.8, 'barrier', 'concrete', 'Central Courtyard'),
  solid(8.8, 0, 2.55, 22.0, 5.6, 0.8, 'barrier', 'concrete', 'Central Courtyard'),

  // --- STAGING COURTYARD (SOUTH ATTACKER ARRIVAL YARD, x: -28..28, z: 22..44, L1) ---
  // Wide 22m open South road gate at x: -11..11, z = 44.3 so both APC lanes enter with massive clearance!
  solid(-28.3, 0, 3.8, 33.3, 0.6, 21.4, 'wall', 'concrete', 'Staging Courtyard'), // West staging wall (z: 22.6..44.0)
  solid(28.3, 0, 3.8, 33.3, 0.6, 21.4, 'wall', 'concrete', 'Staging Courtyard'), // East staging wall (z: 22.6..44.0)
  solid(-19.8, 0, 3.8, 44.3, 17.6, 0.6, 'wall', 'concrete', 'Staging Courtyard'), // South-West gate wall (x: -28.6..-11.0)
  solid(19.8, 0, 3.8, 44.3, 17.6, 0.6, 'wall', 'concrete', 'Staging Courtyard'), // South-East gate wall (x: 11.0..28.6)
  solid(0, 0, 1.4, 26.2, 5.4, 1.4, 'barrier', 'concrete', 'Staging Courtyard'), // Center checkpoint Jersey barrier
  solid(-25.6, 0, 2.9, 27.0, 3.6, 4.2, 'guardBooth', 'concrete', 'Staging Courtyard'), // Checkpoint security booth W

  // --- OPEN-BACKED U-SHAPED PARKED APC COLLISION SHELLS (players spawn INSIDE & walk out North!) ---
  // APC-01 West (-14.5, 34.0, facing South; open rear doorway at z = 30.4!)
  solid(-14.5, 0, 2.85, 36.5, 3.1, 2.2, 'apcCollider', 'steel', 'Staging Courtyard'), // Front engine/cab
  solid(-15.9, 0, 2.85, 32.9, 0.3, 5.0, 'apcCollider', 'steel', 'Staging Courtyard'), // West side armor
  solid(-13.1, 0, 2.85, 32.9, 0.3, 5.0, 'apcCollider', 'steel', 'Staging Courtyard'), // East side armor
  solid(-14.5, 2.58, 2.85, 32.9, 3.1, 5.0, 'apcCollider', 'steel', 'Staging Courtyard'), // Armored roof
  // APC-02 East (+14.5, 34.0, facing South; open rear doorway at z = 30.4!)
  solid(14.5, 0, 2.85, 36.5, 3.1, 2.2, 'apcCollider', 'steel', 'Staging Courtyard'), // Front engine/cab
  solid(13.1, 0, 2.85, 32.9, 0.3, 5.0, 'apcCollider', 'steel', 'Staging Courtyard'), // West side armor
  solid(15.9, 0, 2.85, 32.9, 0.3, 5.0, 'apcCollider', 'steel', 'Staging Courtyard'), // East side armor
  solid(14.5, 2.58, 2.85, 32.9, 3.1, 5.0, 'apcCollider', 'steel', 'Staging Courtyard') // Armored roof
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
// 4. C2-SMOOTH ARC-LENGTH PARAMETERIZED ARMORED CONVOY SPLINES (ZERO OVERLAP!)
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

// Winding wide 2-lane mountain forest road centerline x(z) for z >= FOREST_ROAD_GATE_Z (45m -> 200m).
// Smoothly straightens to x = 0, dx/dz = 0 approaching the wide 22m South Security Gate!
export function forestRoadX(z) {
  if (z <= FOREST_ROAD_GATE_Z) return 0
  const t = (z - FOREST_ROAD_GATE_Z) / (FOREST_ROAD_START_Z - FOREST_ROAD_GATE_Z)
  const rampIn = Math.min(1, t * 2.4)
  const env = rampIn * rampIn * (3 - 2 * rampIn)
  return Math.sin(t * Math.PI * 1.45) * 11.5 * env
}

// Catmull-Rom interpolation on 4 2D points (C1 smooth tangents at every waypoint!)
function catmullRom2D(p0, p1, p2, p3, t) {
  const t2 = t * t
  const t3 = t2 * t
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
  const z =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
  return [x, z]
}

// Precompute dense arc-length-parameterized C2-smooth spline for each APC!
// APC-01 stays strictly on the West half (lane -3.65m -> smooth R=5.425m circular U-arc -> (-14.5, 34.0))
// APC-02 stays strictly on the East half (lane +3.65m -> smooth R=5.425m circular U-arc -> (+14.5, 34.0))
// Uniform chord spacing + Gaussian curvature smoothing guarantees velvety motion and >= 7.3m separation!
function buildApcSpline(apcIndex) {
  const cfg = APC_VEHICLES[apcIndex]
  const side = cfg.side // -1 (West) or +1 (East)
  const laneX = side * 3.65
  const staggerZ = apcIndex === 0 ? 0 : 10.0 // APC-01 leads by 10m along the 2-lane forest road

  const pts = []
  // 1. Uniformly spaced samples along the winding wide 2-lane forest approach road (every 4m -> z = 44)
  const startZ = FOREST_ROAD_START_Z + staggerZ
  for (let z = startZ; z > 44.5; z -= 4.0) {
    pts.push([forestRoadX(z) + laneX, z])
  }
  // 2. Straight glide through the wide 22m South Security Gate into Staging Courtyard (z = 44 -> 32)
  for (let z = 44.0; z > 32.0; z -= 3.0) {
    pts.push([laneX, z])
  }
  // 3. Exact smooth R = 5.425m semi-circular tactical U-turn centered at (side * 9.075, 31.8)!
  //    Starts tangent North at (side * 3.65, 31.8), sweeps top at (side * 9.075, 26.375),
  //    exits tangent South at (side * 14.5, 31.8) -> rolls straight South into (side * 14.5, 34.0)!
  const arcCx = side * 9.075
  const arcCz = 31.8
  const arcR = 5.425
  const arcSteps = 14
  for (let k = 0; k <= arcSteps; k++) {
    const a = (k / arcSteps) * Math.PI
    const px = arcCx - side * Math.cos(a) * arcR
    const pz = arcCz - Math.sin(a) * arcR
    pts.push([px, pz])
  }
  // 4. Short straight South parking rollout into exact parked bay (±14.5, 34.0)
  pts.push([cfg.parkX, 32.9], [cfg.parkX, cfg.parkZ])

  // Ghost endpoints to align starting tangent along road and ending tangent strictly South (0, +1)
  const firstGhost = [forestRoadX(startZ + 4) + laneX, startZ + 4]
  const lastGhost = [cfg.parkX, cfg.parkZ + 3.0]
  const ctrl = [firstGhost, ...pts, lastGhost]

  const samplesPerSeg = 8
  const numSegs = pts.length - 1
  const rawPts = []
  for (let s = 0; s < numSegs; s++) {
    const p0 = ctrl[s],
      p1 = ctrl[s + 1],
      p2 = ctrl[s + 2],
      p3 = ctrl[s + 3]
    for (let k = 0; k < samplesPerSeg; k++) {
      rawPts.push(catmullRom2D(p0, p1, p2, p3, k / samplesPerSeg))
    }
  }
  rawPts.push([cfg.parkX, cfg.parkZ])

  // Resample polyline to uniform 0.5m arc-length spacing before smoothing so every straight-to-curve
  // transition becomes a silky clothoid-like steering ease (zero sudden yaw jerks or curvature spikes!)
  const tmpArc = new Float64Array(rawPts.length)
  for (let i = 1; i < rawPts.length; i++) {
    tmpArc[i] = tmpArc[i - 1] + Math.hypot(rawPts[i][0] - rawPts[i - 1][0], rawPts[i][1] - rawPts[i - 1][1])
  }
  const tmpTotal = tmpArc[tmpArc.length - 1]
  const nUni = Math.max(40, Math.round(tmpTotal / 0.5))
  const uniPts = []
  let src = 0
  for (let i = 0; i <= nUni; i++) {
    const targetD = (i / nUni) * tmpTotal
    while (src < rawPts.length - 2 && tmpArc[src + 1] < targetD) src++
    const seg = Math.max(1e-6, tmpArc[src + 1] - tmpArc[src])
    const f = Math.max(0, Math.min(1, (targetD - tmpArc[src]) / seg))
    uniPts.push([
      rawPts[src][0] + (rawPts[src + 1][0] - rawPts[src][0]) * f,
      rawPts[src][1] + (rawPts[src + 1][1] - rawPts[src][1]) * f
    ])
  }

  // 20-pass Laplacian smoothing on interior uniform samples (pinning start + final parking straight)
  for (let pass = 0; pass < 20; pass++) {
    const prev = uniPts.map((p) => [p[0], p[1]])
    for (let i = 2; i < uniPts.length - 4; i++) {
      uniPts[i][0] = prev[i - 1][0] * 0.25 + prev[i][0] * 0.5 + prev[i + 1][0] * 0.25
      uniPts[i][1] = prev[i - 1][1] * 0.25 + prev[i][1] * 0.5 + prev[i + 1][1] * 0.25
    }
  }

  const arc = new Float64Array(uniPts.length)
  for (let i = 1; i < uniPts.length; i++) {
    arc[i] = arc[i - 1] + Math.hypot(uniPts[i][0] - uniPts[i - 1][0], uniPts[i][1] - uniPts[i - 1][1])
  }
  const totalLen = arc[arc.length - 1]

  // Compute smoothed tangent yaw & curvature at every sample for velvety wheel/chassis motion
  const yaws = new Float64Array(uniPts.length)
  const curv = new Float64Array(uniPts.length)
  for (let i = 0; i < uniPts.length; i++) {
    const i0 = Math.max(0, i - 4)
    const i1 = Math.min(uniPts.length - 1, i + 4)
    const dx = uniPts[i1][0] - uniPts[i0][0]
    const dz = uniPts[i1][1] - uniPts[i0][1]
    yaws[i] = i >= uniPts.length - 2 ? Math.PI : Math.atan2(-dx, -dz)
  }
  for (let i = 1; i < uniPts.length - 1; i++) {
    const ds = Math.max(0.05, arc[i + 1] - arc[i - 1])
    let dy = yaws[i + 1] - yaws[i - 1]
    while (dy > Math.PI) dy -= Math.PI * 2
    while (dy < -Math.PI) dy += Math.PI * 2
    curv[i] = dy / ds
  }

  return { rawPts: uniPts, arc, yaws, curv, totalLen }
}

const APC_SPLINES = [buildApcSpline(0), buildApcSpline(1)]

function sampleApcSpline(apcIndex, dist) {
  const sp = APC_SPLINES[apcIndex] || APC_SPLINES[0]
  const d = Math.max(0, Math.min(sp.totalLen, dist))
  // Binary search in arc-length table for exact O(log N) lookup
  let lo = 0,
    hi = sp.arc.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (sp.arc[mid] <= d) lo = mid
    else hi = mid
  }
  const segLen = Math.max(1e-6, sp.arc[hi] - sp.arc[lo])
  const f = (d - sp.arc[lo]) / segLen
  const x = sp.rawPts[lo][0] + (sp.rawPts[hi][0] - sp.rawPts[lo][0]) * f
  const z = sp.rawPts[lo][1] + (sp.rawPts[hi][1] - sp.rawPts[lo][1]) * f
  let dy = sp.yaws[hi] - sp.yaws[lo]
  while (dy > Math.PI) dy -= Math.PI * 2
  while (dy < -Math.PI) dy += Math.PI * 2
  const yaw = Math.atan2(Math.sin(sp.yaws[lo] + dy * f), Math.cos(sp.yaws[lo] + dy * f))
  const rawRear = Math.atan2(-Math.sin(yaw), -Math.cos(yaw))
  const rearYaw = Math.abs(rawRear) < 1e-9 ? 0 : rawRear
  const curvature = sp.curv[lo] + (sp.curv[hi] - sp.curv[lo]) * f
  return { x, z, yaw, rearYaw, curvature, totalLen: sp.totalLen }
}

// Smooth C2 cruise-then-brake progress curve: steady highway speed through forest, then silky cubic brake to 0!
function smoothBrakeProfile(u) {
  // Integrated speed profile v(t): constant v0 for t <= 0.42, then smooth cubic ease-out to 0 at t = 1
  const k = 0.42
  const span = 1 - k
  // Area under v(t): k + span * 0.5 = (1 + k) / 2 -> normalize so frac(1) === 1!
  const v0 = 2 / (1 + k)
  if (u <= 0) return { frac: 0, vel: v0 }
  if (u >= 1) return { frac: 1, vel: 0 }
  if (u <= k) {
    return { frac: v0 * u, vel: v0 }
  }
  const s = (u - k) / span // 0..1 braking phase
  // Smoothstep velocity decay: v(s) = v0 * (1 - 3s^2 + 2s^3); integral = v0 * span * (s - s^3 + 0.5*s^4)
  const frac = v0 * k + v0 * span * (s - s * s * s + 0.5 * s * s * s * s)
  const vel = v0 * (1 - 3 * s * s + 2 * s * s * s)
  return { frac: Math.min(1, frac), vel: Math.max(0, vel) }
}

// Transform local APC coordinates (lx = right of nose, lz = behind nose; rear doorway at lz = +3.6) into world XZ
export function apcWorldPoint(v, lx, lz) {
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

  const parkedVehicles = () =>
    APC_VEHICLES.map((cfg, idx) => {
      const sp = APC_SPLINES[idx]
      const pose = sampleApcSpline(idx, sp.totalLen)
      return {
        ...pose,
        id: cfg.id,
        wheelSpin: sp.totalLen / 0.54,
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
      stopped: true,
      speed: 0,
      vehicles: parkedVehicles()
    }
  }

  const startedAt = s.roundStarted ?? s.until - dur
  const raw = Math.max(0, Math.min(1, (now - startedAt) / Math.max(1, dur)))
  // Both APCs brake smoothly to a stop at 84% of arrival; rear double-doors & boarding ramp open 83% -> 98%!
  // Players STAY INSIDE their open APC at live (100%) and move out manually!
  const travelT = Math.min(1, raw / 0.84)
  const doorOpen = raw <= 0.83 ? 0 : Math.min(1, (raw - 0.83) / 0.15)
  const prof = smoothBrakeProfile(travelT)
  const startFrac = round <= 1 ? 0.0 : 0.56 // Round 2+ starts approaching the gate on the same smooth spline!
  const travelDurSec = (dur * 0.84) / 1000

  const vehicles = APC_VEHICLES.map((cfg, idx) => {
    const sp = APC_SPLINES[idx]
    const distStart = sp.totalLen * startFrac
    const distSpan = sp.totalLen - distStart
    const dist = distStart + distSpan * prof.frac
    const pose = sampleApcSpline(idx, dist)
    const speed = travelT < 1 ? (distSpan / Math.max(0.5, travelDurSec)) * prof.vel : 0
    // Subtle realistic suspension pitch while braking & gentle body roll proportional to turn curvature!
    const brakePulse = travelT > 0.52 && travelT < 0.99 ? Math.sin(((travelT - 0.52) / 0.47) * Math.PI) : 0
    const stopSettle =
      raw > 0.82 && raw < 0.92
        ? Math.sin(((raw - 0.82) / 0.1) * Math.PI * 2) * 0.014 * (1 - (raw - 0.82) / 0.1)
        : 0
    const roadVib = travelT < 1 ? Math.sin(dist * 0.95 + idx * 1.7) * 0.014 * Math.min(1, speed / 18) : 0
    const pitch = brakePulse * 0.022 + stopSettle
    const roll = Math.max(-0.045, Math.min(0.045, -pose.curvature * speed * 0.032))
    return {
      ...pose,
      id: cfg.id,
      wheelSpin: dist / 0.54,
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
    stopped: travelT >= 1,
    speed: vehicles[0].speed,
    vehicles
  }
}

export function syncBlackwaterRider(p, s, now) {
  if (!p || !s || s.map !== blackwater.id || !p.inApc) return
  const convoy = apcConvoyState(s, now)
  const v = convoy.vehicles[p.apcIndex || 0] || convoy.vehicles[0]
  // Riders stay firmly inside the armored troop bay throughout transit AND land INSIDE their vehicle at live!
  const pt = apcWorldPoint(v, p.apcLx || 0, p.apcLz || 0)
  p.x = pt.x
  p.y = BLACKWATER_APC_FLOOR_Y
  p.z = pt.z
  p.vy = 0
  if (s.phase === 'live') {
    const sp = APC_SPLINES[p.apcIndex || 0] || APC_SPLINES[0]
    const parked = sampleApcSpline(p.apcIndex || 0, sp.totalLen)
    const seatPt = apcWorldPoint(parked, p.apcLx || 0, p.apcLz || 0)
    p.inApc = false
    p.x = seatPt.x
    p.y = BLACKWATER_APC_FLOOR_Y
    p.z = seatPt.z
    p.yaw = parked.rearYaw // Exact North (0 rad) looking straight out the open rear doors!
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
    const sp = APC_SPLINES[seat.apc] || APC_SPLINES[0]
    const parked = sampleApcSpline(seat.apc, sp.totalLen)
    const inTransit = s.phase === 'countdown'
    // Both in transit and upon landing at live, attackers begin INSIDE their armored APC!
    const pt = inTransit
      ? apcWorldPoint(v, seat.lx, seat.lz)
      : apcWorldPoint(parked, seat.lx, seat.lz)
    return {
      x: pt.x,
      y: BLACKWATER_APC_FLOOR_Y,
      z: pt.z,
      yaw: parked.rearYaw, // Facing straight North (0) out the open rear doors!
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

  // Defenders deploy inside the North Operations Building (L2 & L1) & Panoramic Terrace sheltered rim
  const defSpots = [
    { x: 24.0, y: BLACKWATER_Y_UPPER, z: -34.5, yaw: Math.PI }, // Operations L2 North Deck (Site B)
    { x: 18.0, y: BLACKWATER_Y_GROUND, z: -32.5, yaw: Math.PI }, // Operations L1 West Lobby
    { x: -15.5, y: BLACKWATER_Y_GROUND, z: -34.5, yaw: Math.PI }, // Panoramic Terrace North Rim
    { x: 35.0, y: BLACKWATER_Y_GROUND, z: -33.0, yaw: Math.PI } // Operations L1 East Briefing Wing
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
const FOOT_CLEAR = 0.08

function rampYAt(r, x, z) {
  const halfW = r.vehicleRamp ? r.w / 2 + 0.22 : r.w / 2
  const halfD = r.d / 2 + 0.18
  if (Math.abs(x - r.x) > halfW || Math.abs(z - r.z) > halfD) return null
  const coord = r.axis === 'z' ? z : x
  const t = Math.max(0, Math.min(1, (coord - r.lowEnd) / (r.highEnd - r.lowEnd)))
  return r.yLow + (r.yHigh - r.yLow) * t
}

export function blackwaterFloorAt(x, z, curY = 0, maxStepUp = STEP_UP) {
  let bestY = -Infinity
  let bestInfo = null
  const ceiling = curY + maxStepUp + 0.16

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
  const level = y >= 2.4 ? 'L2' : 'L1'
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
  // Strictly enforce non-playable forested corners flanking Staging Courtyard (z > 22)
  if (z > 22.0 - PLAYER_R && (x < -28.0 + PLAYER_R || x > 28.0 - PLAYER_R)) return false

  const bodyLow = y + FOOT_CLEAR
  const bodyHigh = y + (crouch ? CROUCH_H : PLAYER_H)
  for (let i = 0; i < blackwater.solids.length; i++) {
    const b = blackwater.solids[i]
    const effTop =
      b.kind === 'sill'
        ? b.y1 + 2.2
        : b.kind === 'railing'
          ? b.y1 + 0.85
          : b.y1
    const effLow = b.kind === 'slab' ? y + STEP_UP : bodyLow
    if (effTop <= effLow || b.y0 >= bodyHigh) continue
    if (Math.abs(x - b.x) < b.w / 2 + PLAYER_R && Math.abs(z - b.z) < b.d / 2 + PLAYER_R) {
      return false
    }
  }
  for (let i = 0; i < blackwater.ramps.length; i++) {
    const r = blackwater.ramps[i]
    if (r.vehicleRamp) continue
    const minZ = Math.min(r.lowEnd, r.highEnd)
    const maxZ = Math.max(r.lowEnd, r.highEnd)
    if (z < minZ - 0.1 || z > maxZ + 0.1) continue
    const t = Math.max(0, Math.min(1, (z - r.lowEnd) / (r.highEnd - r.lowEnd)))
    const ry = r.yLow + (r.yHigh - r.yLow) * t
    const halfW = r.w / 2
    if (z > minZ + 0.2 && z < maxZ - 0.2) {
      const railLow = ry - 0.28
      const railHigh = ry + 1.35
      if (railHigh > bodyLow && railLow < bodyHigh) {
        if (
          Math.abs(x - (r.x - halfW)) < 0.08 + PLAYER_R ||
          Math.abs(x - (r.x + halfW)) < 0.08 + PLAYER_R
        ) {
          return false
        }
      }
    }
    if (Math.abs(x - r.x) < halfW + PLAYER_R * 0.5 && y < ry - 0.55) {
      if (t > 0.12 && bodyLow < ry - 0.05) return false
      if (bodyHigh > ry - 0.34 && bodyLow < ry - 0.02) return false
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
  for (let i = 0; i < blackwater.ramps.length; i++) {
    const r = blackwater.ramps[i]
    if (r.vehicleRamp) continue
    const minZ = Math.min(r.lowEnd, r.highEnd)
    const maxZ = Math.max(r.lowEnd, r.highEnd)
    if (z < minZ || z > maxZ || Math.abs(x - r.x) > r.w / 2 + PLAYER_R * 0.5) continue
    const t = Math.max(0, Math.min(1, (z - r.lowEnd) / (r.highEnd - r.lowEnd)))
    const underY = r.yLow + (r.yHigh - r.yLow) * t - 0.34
    if (underY >= head - 0.15 && underY < ceil) ceil = underY
  }
  return ceil
}

export function blackwaterCanStep(x, z, curY, crouch = false, maxStepUp = STEP_UP) {
  const floorHit = blackwaterFloorAt(x, z, curY, maxStepUp)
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

let cachedBlackwaterBombBoxes = null
function blackwaterBombBoxes() {
  if (!cachedBlackwaterBombBoxes) cachedBlackwaterBombBoxes = blackwaterRayBoxes()
  return cachedBlackwaterBombBoxes
}

export function nearBlackwaterPlantedBomb(p, s) {
  if (!p || !p.hp || p.inApc || !s || s.map !== blackwater.id) return false
  if (isBlackwaterAttacker(s, p) || s.bomb?.state !== 'planted') return false
  if (Math.abs((p.y || 0) - (s.bomb.y || 0)) > 1.8) return false
  if (Math.hypot(p.x - s.bomb.x, p.z - s.bomb.z) > 3.8) return false
  return !segmentBlockedByBoxes(
    p.x,
    (p.y || 0) + 1.15,
    p.z,
    s.bomb.x,
    (s.bomb.y || 0) + 0.34,
    s.bomb.z,
    blackwaterBombBoxes()
  )
}

export function stepBlackwaterBomb(s, p, cmd, now, dt) {
  if (!s || s.map !== blackwater.id || !s.bomb || !p || !p.hp || p.inApc) return false
  const bomb = s.bomb
  const atk = isBlackwaterAttacker(s, p)
  const support = blackwaterFloorAt(p.x, p.z, p.y || 0)
  const floorY = support ? support.y : BLACKWATER_Y_GROUND
  const grounded = Math.abs((p.y || 0) - floorY) <= 0.14 && Math.abs(p.vy || 0) <= 0.25

  if (!grounded) {
    if (bomb.planterId === p.id) {
      bomb.planterId = null
      bomb.plantProgress = 0
      bomb.siteId = null
    }
    if (bomb.defuserId === p.id) {
      bomb.defuserId = null
      bomb.defuseProgress = 0
    }
    return false
  }

  if (atk && bomb.state === 'carried') {
    const site = nearBlackwaterBombSite(p, s)
    if (site && cmd.interact) {
      if (bomb.planterId && bomb.planterId !== p.id) return false
      const prevProg = bomb.planterId === p.id ? bomb.plantProgress || 0 : 0
      bomb.planterId = p.id
      bomb.siteId = site.id
      if (prevProg < 0.74) {
        const spot = placeBombInFront(p, site, (x, z) => blackwaterOpen(x, z, site.y, true), site.y)
        bomb.x = spot.x
        bomb.y = spot.y
        bomb.z = spot.z
        bomb.yaw = spot.yaw
      }
      p.crouch = true
      p.reloadAt = 0
      p.trigger = false
      p.y = floorY
      p.vy = 0
      p.vx = 0
      p.vz = 0
      bomb.plantProgress = Math.min(1, prevProg + (dt * 1000) / BLACKWATER_BOMB_PLANT_MS)
      if (bomb.plantProgress >= 1) {
        bomb.state = 'planted'
        bomb.siteId = site.id
        bomb.y = site.y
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
      bomb.siteId = null
    }
  }

  if (!atk && bomb.state === 'planted') {
    if (nearBlackwaterPlantedBomb(p, s) && cmd.interact) {
      if (bomb.defuserId && bomb.defuserId !== p.id) return false
      bomb.defuserId = p.id
      p.crouch = true
      p.reloadAt = 0
      p.trigger = false
      p.y = floorY
      p.vy = 0
      p.vx = 0
      p.vz = 0
      bomb.defuseProgress = Math.min(1, (bomb.defuseProgress || 0) + (dt * 1000) / BLACKWATER_BOMB_DEFUSE_MS)
      if (bomb.defuseProgress >= 1) {
        bomb.state = 'defused'
        bomb.defusedAt = now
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

  if (stepBlackwaterBomb(s, p, cmd, now, dt)) {
    p.vy = 0
    return
  }

  const prevX = p.x
  const prevY = p.y || 0
  const prevZ = p.z
  const prevSupport = blackwaterFloorAt(prevX, prevZ, prevY, 0.25)
  const wasGrounded = prevSupport != null && prevY <= prevSupport.y + 0.14 && (p.vy || 0) <= 0.15

  if (!p.crouch && !blackwaterOpen(p.x, p.z, prevY, false) && blackwaterOpen(p.x, p.z, prevY, true)) {
    p.crouch = true
  }

  const stepAllowance = wasGrounded ? STEP_UP : 0.14
  if (blackwaterCanStep(p.x + dx, p.z, prevY, p.crouch, stepAllowance)) p.x += dx
  if (blackwaterCanStep(p.x, p.z + dz, prevY, p.crouch, stepAllowance)) p.z += dz

  const support = blackwaterFloorAt(p.x, p.z, prevY, stepAllowance)
  const floorY = support ? support.y : prevSupport ? prevSupport.y : BLACKWATER_Y_GROUND
  const drop = prevY - floorY
  const grounded =
    support != null &&
    (p.vy || 0) <= 0.15 &&
    (prevY <= floorY + 0.14 || (wasGrounded && drop > 0 && drop <= 0.45))

  if (cmd.jump && grounded && !p.crouch) {
    p.y = Math.max(prevY, floorY)
    p.vy = 5.35
  } else if (grounded && support) {
    p.y = floorY
    p.vy = 0
    return
  }

  p.vy = (p.vy || 0) - 15 * dt
  let nextY = (p.y ?? prevY) + p.vy * dt
  if (p.vy > 0) {
    const ceil = ceilingAbove(p.x, p.z, prevY, p.crouch)
    const maxY = ceil - (p.crouch ? CROUCH_H : PLAYER_H) - 0.02
    if (nextY > maxY) {
      nextY = Math.max(prevY, maxY)
      p.vy = 0
    }
  }
  const landSupport = p.vy <= 0 ? blackwaterFloorAt(p.x, p.z, prevY, 0.16) : null
  const landY = landSupport ? landSupport.y : floorY
  if (nextY <= landY && p.vy <= 0) {
    if (p.vy < -12.5) {
      const damage = Math.min(p.hp, Math.max(1, Math.round((-p.vy - 12.5) * 4.5)))
      p.hp -= damage
      p.fallHit = { at: now, damage }
    }
    p.y = landY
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
    b.z + b.d / 2,
    b.paint === 'steel' || b.kind === 'console' || b.kind === 'railing' || b.kind === 'roof'
      ? 'metal'
      : b.paint === 'crate' || b.kind === 'crate'
        ? 'wood'
        : 'concrete'
  ])
  // Solid ground bedrock slab below L1 (y = 0)
  boxes.push([-46, -4, -42, 46, BLACKWATER_Y_GROUND, 48, 'concrete'])
  // Stepped underside boxes along each main staircase for realistic cover & LOS blocking
  for (const r of blackwater.ramps) {
    if (r.vehicleRamp) continue
    const steps = 5
    const rampSurf = r.surface === 'steel' ? 'metal' : 'concrete'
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
        Math.max(z0, z1),
        rampSurf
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
    if (f.vehicleDeck) continue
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
