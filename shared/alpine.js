// Alpine Outpost — high-altitude (2,840m) multi-level military research facility.
// Signature feature: twin industrial mountain cable cars carrying Attackers across
// a deep snowy valley into the upper Cable Station, transitioning seamlessly into
// 3-tier vertical Attack & Defend gameplay (Maintenance B1, Ground L1, Upper Deck L2).

export const ALPINE_Y_LOW = -3.6
export const ALPINE_Y_MID = 0.0
export const ALPINE_Y_HIGH = 4.0

export const ALPINE_INTRO_MS = 7000 // Full Round 1 cinematic cable car arrival (7.0s)
export const ALPINE_SHORT_INTRO_MS = 4200 // Shortened Round 2+ arrival animation (4.2s)
export const ALPINE_SWAP_INTRO_MS = 5200 // Side-swap round arrival (Round 5)

export const ALPINE_BOMB_PLANT_MS = 3000
export const ALPINE_BOMB_DEFUSE_MS = 4500
export const ALPINE_BOMB_FUSE_MS = 35000

const PLAYER_R = 0.34
const PLAYER_H = 1.72
const CROUCH_H = 1.18
const STEP_UP = 0.52

// Twin cable car bays at the Upper Cable Station (South cliff edge, y = 4.0)
export const CABLE_BAYS = [
  { id: 'K-01', x: -7.5, dockZ: 29.5, dockY: ALPINE_Y_HIGH },
  { id: 'K-02', x: 7.5, dockZ: 29.5, dockY: ALPINE_Y_HIGH }
]
export const CABLE_START_Z = 108
export const CABLE_START_Y = -17.5
export const CABLE_SHORT_START_Z = 60
export const CABLE_SHORT_START_Y = -4.2

const CABIN_SEATS = [
  { bay: 0, lx: -0.82, lz: -0.52 },
  { bay: 1, lx: 0.82, lz: -0.52 },
  { bay: 0, lx: 0.82, lz: 0.82 },
  { bay: 1, lx: -0.82, lz: 0.82 }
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

// axis: 'z' means elevation interpolates along Z; zLow -> yLow, zHigh -> yHigh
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

export const alpine = {
  id: 'alpine',
  name: 'Alpine Outpost',
  elevation: '2,840m',
  code: 'STATION K-2840',
  x: 34,
  z: 34,
  minX: -34,
  maxX: 34,
  minZ: -32,
  maxZ: 34,
  teams: ['Raiders', 'Defenders'],
  swapAfter: 4,
  winScore: 5,
  roundSec: 75,
  sites: [
    {
      id: 'A',
      name: 'Command Center',
      short: 'Site A · Command L2',
      x: 0,
      y: ALPINE_Y_HIGH,
      z: -22,
      radius: 5.2
    },
    {
      id: 'B',
      name: 'Power Station',
      short: 'Site B · Power L1',
      x: -29.5,
      y: ALPINE_Y_MID,
      z: -3,
      radius: 4.8
    }
  ]
}

// ============================================================================
// 1. WALKABLE FLOORS ACROSS ALL 3 VERTICAL ELEVATIONS (B1, L1, L2)
// ============================================================================
alpine.floors = [
  // --- LEVEL 2 (y = 4.0) : UPPER ALPINE DECK ---
  // Cable Station main platform (x: -22..22, z: 20..34)
  floor(0, 27, 44, 14, ALPINE_Y_HIGH, 'concrete', 'Cable Station', true),
  // East upper connector walkway (Cable Station -> Observation Deck, x: 18..24, z: 18..20.5)
  floor(21, 19.25, 6, 2.5, ALPINE_Y_HIGH, 'metal', 'Observation Deck', false),
  // Observation Deck cantilevered balcony (x: 18..34, z: 2..18)
  floor(26, 10, 16, 16, ALPINE_Y_HIGH, 'snow', 'Observation Deck', false),
  // Skybridge main E-W enclosed span (x: -18..18, z: 2..8)
  floor(0, 5, 36, 6, ALPINE_Y_HIGH, 'metal', 'Skybridge', true),
  // Skybridge North Spur into Command Center L2 (x: -3.2..3.2, z: -12..2)
  floor(0, -5, 6.4, 14, ALPINE_Y_HIGH, 'metal', 'Skybridge', true),
  // Power Station Upper Gallery East Catwalk (x: -22..-18, z: -14..8)
  floor(-20, -3, 4, 22, ALPINE_Y_HIGH, 'grate', 'Power Station', true),
  // Power Station Upper Gallery Mezzanine Landing above Stair #3 (x: -26..-22, z: -2..8)
  floor(-24, 3, 4, 10, ALPINE_Y_HIGH, 'grate', 'Power Station', true),
  // West Command Exterior Catwalk (x: -22..-18, z: -18..-12)
  floor(-20, -15, 4, 6, ALPINE_Y_HIGH, 'metal', 'Command Center', false),
  // Command Center Floor 2 Operations Deck (with two stairwell cutouts at x:-17..-13 & 13..17, z:-24..-16)
  floor(0, -22, 26, 20, ALPINE_Y_HIGH, 'concrete', 'Command Center', true),
  floor(-15.5, -28, 5, 8, ALPINE_Y_HIGH, 'concrete', 'Command Center', true),
  floor(15.5, -28, 5, 8, ALPINE_Y_HIGH, 'concrete', 'Command Center', true),
  floor(-15.5, -14, 5, 4, ALPINE_Y_HIGH, 'concrete', 'Command Center', true),
  floor(15.5, -14, 5, 4, ALPINE_Y_HIGH, 'concrete', 'Command Center', true),

  // --- LEVEL 1 (y = 0.0) : GROUND OPERATIONS LEVEL ---
  // Central Snow Courtyard (x: -18..18, z: -12..20) with cutout at South Maint Stair (x: 6..10, z: 10..18)
  floor(-6, 4, 24, 32, ALPINE_Y_MID, 'snow', 'Central Courtyard', false), // x: -18..6, z: -12..20
  floor(14, 4, 8, 32, ALPINE_Y_MID, 'snow', 'Central Courtyard', false), // x: 10..18, z: -12..20
  floor(8, -1, 4, 22, ALPINE_Y_MID, 'snow', 'Central Courtyard', false), // x: 6..10, z: -12..10
  floor(8, 19, 4, 2, ALPINE_Y_MID, 'concrete', 'Central Courtyard', false), // x: 6..10, z: 18..20 (top apron)

  // West Courtyard Apron between Cable West Stair and Power Station (x: -34..-18, z: 11..20)
  floor(-26, 15.5, 16, 9, ALPINE_Y_MID, 'snow', 'Power Station', false),
  // Power Station Ground Hall (x: -34..-18, z: -14..11) with cutout at West Maint Stair (x: -32..-28, z: 1..9)
  floor(-23, -1.5, 10, 25, ALPINE_Y_MID, 'concrete', 'Power Station', true), // x: -28..-18, z: -14..11
  floor(-33, -1.5, 2, 25, ALPINE_Y_MID, 'concrete', 'Power Station', true), // x: -34..-32, z: -14..11
  floor(-30, -6.5, 4, 15, ALPINE_Y_MID, 'concrete', 'Power Station', true), // x: -32..-28, z: -14..1 (Site B!)
  floor(-30, 10, 4, 2, ALPINE_Y_MID, 'concrete', 'Power Station', true), // x: -32..-28, z: 9..11 (top apron)
  // Power Station North Alley to Command L1 (x: -34..-18, z: -18..-14)
  floor(-26, -16, 16, 4, ALPINE_Y_MID, 'snow', 'Power Station', false),

  // East Comms Tower Plaza & Observation Undercroft (x: 18..34, z: -16..18) with cutout at East Maint Stair (x: 22..26, z: -12..-4)
  floor(20, 1, 4, 34, ALPINE_Y_MID, 'snow', 'Communications Tower', false), // x: 18..22, z: -16..18
  floor(30, 1, 8, 34, ALPINE_Y_MID, 'snow', 'Communications Tower', false), // x: 26..34, z: -16..18
  floor(24, 7, 4, 22, ALPINE_Y_MID, 'concrete', 'Communications Tower', true), // x: 22..26, z: -4..18 (undercroft)
  floor(24, -14, 4, 4, ALPINE_Y_MID, 'snow', 'Communications Tower', false), // x: 22..26, z: -16..-12 (top apron)

  // Command Center Ground Floor Lobby & Server Hall (x: -18..18, z: -32..-12) with cutout at North Maint Stair (x: -9..-5, z: -24..-16)
  floor(6.5, -22, 23, 20, ALPINE_Y_MID, 'concrete', 'Command Center', true), // x: -5..18, z: -32..-12
  floor(-13.5, -22, 9, 20, ALPINE_Y_MID, 'concrete', 'Command Center', true), // x: -18..-9, z: -32..-12
  floor(-7, -28, 4, 8, ALPINE_Y_MID, 'concrete', 'Command Center', true), // x: -9..-5, z: -32..-24 (top apron)
  floor(-7, -14, 4, 4, ALPINE_Y_MID, 'concrete', 'Command Center', true), // x: -9..-5, z: -16..-12

  // --- LEVEL 0 (y = -3.6) : MAINTENANCE LEVEL ---
  // Central Maintenance Workshop (x: -10..10, z: -14..10)
  floor(0, -2, 20, 24, ALPINE_Y_LOW, 'concrete', 'Maintenance Level', true),
  // North Maintenance Landing beneath Command Center (x: -10..-4, z: -17..-13)
  floor(-7, -15, 6, 4, ALPINE_Y_LOW, 'concrete', 'Maintenance Level', true),
  // West Power Service Tunnel (x: -32..-8, z: -3..3)
  floor(-20, 0, 24, 6, ALPINE_Y_LOW, 'grate', 'Maintenance Level', true),
  // East Comms Cable Tunnel (x: 9..27, z: -5..1)
  floor(18, -2, 18, 6, ALPINE_Y_LOW, 'grate', 'Maintenance Level', true)
]

// ============================================================================
// 2. STAIRCASES & RAMPS CONNECTING ALL 3 VERTICAL LEVELS (10 STAIRS)
// ============================================================================
alpine.ramps = [
  // L1 (0.0) <-> L2 (4.0)
  // 1. Center Grand Staircase (Central Courtyard <-> Cable Station)
  ramp(0, 16, 6, 8, 'z', 12, 20, ALPINE_Y_MID, ALPINE_Y_HIGH, 'concrete', 'Cable Station', false),
  // 2. West Cable Stair (West Courtyard <-> Cable Station West)
  ramp(-20, 16, 4, 8, 'z', 12, 20, ALPINE_Y_MID, ALPINE_Y_HIGH, 'metal', 'Cable Station', false),
  // 3. Power Station Interior Stair (Power Ground L1 <-> Power Upper Gallery L2)
  ramp(-24, -6, 4, 8, 'z', -10, -2, ALPINE_Y_MID, ALPINE_Y_HIGH, 'grate', 'Power Station', true),
  // 4. Comms East Exterior Stair (Comms Tower Plaza L1 <-> Observation Deck L2)
  ramp(30, -2, 4, 8, 'z', -6, 2, ALPINE_Y_MID, ALPINE_Y_HIGH, 'metal', 'Observation Deck', false),
  // 5. Command Center West Interior Stair (Command L1 <-> Command L2 Site A)
  ramp(-15, -20, 4, 8, 'z', -16, -24, ALPINE_Y_MID, ALPINE_Y_HIGH, 'concrete', 'Command Center', true),
  // 6. Command Center East Interior Stair (Command L1 <-> Command L2 Site A)
  ramp(15, -20, 4, 8, 'z', -16, -24, ALPINE_Y_MID, ALPINE_Y_HIGH, 'concrete', 'Command Center', true),

  // B1 (-3.6) <-> L1 (0.0)
  // 7. South Maintenance Stair (Central Workshop B1 <-> South Courtyard L1)
  ramp(8, 14, 4, 8, 'z', 10, 18, ALPINE_Y_LOW, ALPINE_Y_MID, 'concrete', 'Maintenance Level', true),
  // 8. West Maintenance Stair (West Power Tunnel B1 <-> Power Station South L1)
  ramp(-30, 5, 4, 8, 'z', 1, 9, ALPINE_Y_LOW, ALPINE_Y_MID, 'grate', 'Maintenance Level', true),
  // 9. North Maintenance Stair (North Maint Landing B1 <-> Command L1)
  ramp(-7, -20, 4, 8, 'z', -16, -24, ALPINE_Y_LOW, ALPINE_Y_MID, 'concrete', 'Maintenance Level', true),
  // 10. East Maintenance Stair (East Cable Tunnel B1 <-> Comms Tower Plaza L1)
  ramp(24, -8, 4, 8, 'z', -4, -12, ALPINE_Y_LOW, ALPINE_Y_MID, 'grate', 'Maintenance Level', true)
]

// ============================================================================
// 3. 3D SOLID ARCHITECTURAL WALLS, CEILING SLABS, RAILINGS & TACTICAL COVER
//    Every box here blocks BOTH player movement (at matching Y) AND 3D bullets!
// ============================================================================
alpine.solids = [
  // --- STRUCTURAL FLOOR/CEILING SLABS (block vertical gunfire between floors!) ---
  // L2 Slabs (y: 3.65 .. 4.0)
  solid(0, 3.65, 4.0, 27, 44, 14, 'slab', 'concrete', 'Cable Station'),
  solid(21, 3.65, 4.0, 19.25, 6, 2.5, 'slab', 'steel', 'Observation Deck'),
  solid(26, 3.65, 4.0, 10, 16, 16, 'slab', 'concrete', 'Observation Deck'),
  solid(0, 3.65, 4.0, 5, 36, 6, 'slab', 'steel', 'Skybridge'),
  solid(0, 3.65, 4.0, -5, 6.4, 14, 'slab', 'steel', 'Skybridge'),
  solid(-20, 3.65, 4.0, -3, 4, 22, 'slab', 'steel', 'Power Station'),
  solid(-24, 3.65, 4.0, 3, 4, 10, 'slab', 'steel', 'Power Station'),
  solid(-20, 3.65, 4.0, -15, 4, 6, 'slab', 'steel', 'Command Center'),
  solid(0, 3.65, 4.0, -22, 26, 20, 'slab', 'concrete', 'Command Center'),
  solid(-15.5, 3.65, 4.0, -28, 5, 8, 'slab', 'concrete', 'Command Center'),
  solid(15.5, 3.65, 4.0, -28, 5, 8, 'slab', 'concrete', 'Command Center'),
  solid(-15.5, 3.65, 4.0, -14, 5, 4, 'slab', 'concrete', 'Command Center'),
  solid(15.5, 3.65, 4.0, -14, 5, 4, 'slab', 'concrete', 'Command Center'),

  // L1 Slabs above Maintenance (y: -0.35 .. 0.0)
  solid(-6, -0.35, 0.0, 4, 24, 32, 'slab', 'concrete', 'Central Courtyard'),
  solid(14, -0.35, 0.0, 4, 8, 32, 'slab', 'concrete', 'Central Courtyard'),
  solid(8, -0.35, 0.0, -1, 4, 22, 'slab', 'concrete', 'Central Courtyard'),
  solid(8, -0.35, 0.0, 19, 4, 2, 'slab', 'concrete', 'Central Courtyard'),
  solid(-23, -0.35, 0.0, -1.5, 10, 25, 'slab', 'concrete', 'Power Station'),
  solid(-33, -0.35, 0.0, -1.5, 2, 25, 'slab', 'concrete', 'Power Station'),
  solid(-30, -0.35, 0.0, -6.5, 4, 15, 'slab', 'concrete', 'Power Station'),
  solid(-30, -0.35, 0.0, 10, 4, 2, 'slab', 'concrete', 'Power Station'),
  solid(20, -0.35, 0.0, 1, 4, 34, 'slab', 'concrete', 'Communications Tower'),
  solid(30, -0.35, 0.0, 1, 8, 34, 'slab', 'concrete', 'Communications Tower'),
  solid(24, -0.35, 0.0, 7, 4, 22, 'slab', 'concrete', 'Communications Tower'),
  solid(24, -0.35, 0.0, -14, 4, 4, 'slab', 'concrete', 'Communications Tower'),
  solid(6.5, -0.35, 0.0, -22, 23, 20, 'slab', 'concrete', 'Command Center'),
  solid(-13.5, -0.35, 0.0, -22, 9, 20, 'slab', 'concrete', 'Command Center'),
  solid(-7, -0.35, 0.0, -28, 4, 8, 'slab', 'concrete', 'Command Center'),
  solid(-7, -0.35, 0.0, -14, 4, 4, 'slab', 'concrete', 'Command Center'),

  // Roofs (seal buildings overhead)
  solid(0, 9.4, 9.9, 27, 44.6, 14.6, 'roof', 'steel', 'Cable Station'),
  solid(0, 8.2, 8.7, -22, 36.8, 20.6, 'roof', 'steel', 'Command Center'),
  solid(-26, 7.6, 8.1, -1.5, 16.6, 25.6, 'roof', 'steel', 'Power Station'),
  solid(0, 7.2, 7.55, 5, 36, 6.4, 'roof', 'steel', 'Skybridge'),
  solid(0, 7.2, 7.55, -5, 6.8, 14, 'roof', 'steel', 'Skybridge'),

  // --- CLIFF RETAINING WALL UNDER CABLE STATION (z = 20, y = 0..4) ---
  solid(-28, 0, 4.0, 20.3, 12, 0.8, 'wall', 'concrete', 'Cable Station'), // West of West Stair
  solid(-10.5, 0, 4.0, 20.3, 15, 0.8, 'wall', 'concrete', 'Cable Station'), // Between West & Center Stairs
  solid(10.5, 0, 4.0, 20.3, 15, 0.8, 'wall', 'concrete', 'Cable Station'), // East of Center Stair
  solid(26, 0, 4.0, 18.4, 16, 0.8, 'wall', 'concrete', 'Observation Deck'), // South wall of East Undercroft

  // --- CABLE STATION PERIMETER & INTERIOR (L2, y = 4.0..9.4) ---
  // West & East terminal walls (East leaves opening z: 18..22 for Observation Deck walkway!)
  solid(-22.2, 4.0, 9.4, 27, 0.6, 14.4, 'wall', 'concrete', 'Cable Station'),
  solid(22.2, 4.0, 9.4, 28, 0.6, 12.2, 'wall', 'concrete', 'Cable Station'),
  // South cliff panoramic wall (solid waist sill y=4..5.1 + bay dividers; cable car bays open below lintel)
  solid(0, 4.0, 9.4, 33.8, 7.6, 0.6, 'wall', 'concrete', 'Cable Station'), // Central pier between Bay 01 & 02
  solid(-16.4, 4.0, 9.4, 33.8, 11.2, 0.6, 'wall', 'concrete', 'Cable Station'),
  solid(16.4, 4.0, 9.4, 33.8, 11.2, 0.6, 'wall', 'concrete', 'Cable Station'),
  // South safety rail behind docked cable cars
  solid(-7.5, 4.0, 5.2, 32.8, 6.2, 0.4, 'railing', 'steel', 'Cable Station'),
  solid(7.5, 4.0, 5.2, 32.8, 6.2, 0.4, 'railing', 'steel', 'Cable Station'),
  // North facade of Cable Station along z = 20 (3 clean exits: West x:-22..-18, Center x:-3..3, East x:18..22)
  solid(-10.5, 4.0, 9.4, 20.2, 15, 0.6, 'wall', 'concrete', 'Cable Station'),
  solid(10.5, 4.0, 9.4, 20.2, 15, 0.6, 'wall', 'concrete', 'Cable Station'),
  // Cable Station central control booth, arrival baffle & baggage cover (breaks long station sightlines)
  solid(0, 4.0, 6.8, 25.5, 4.4, 3.2, 'console', 'steel', 'Cable Station'),
  solid(0, 4.0, 6.8, 21.4, 3.0, 0.6, 'baffle', 'concrete', 'Cable Station'),
  solid(-14.2, 4.0, 5.4, 24.5, 2.6, 1.4, 'crate', 'crate', 'Cable Station'),
  solid(14.2, 4.0, 5.4, 24.5, 2.6, 1.4, 'crate', 'crate', 'Cable Station'),
  // East upper connector safety railings (x: 18..24, z: 18..20.5)
  solid(18.1, 4.0, 5.15, 19.25, 0.25, 2.5, 'railing', 'steel', 'Observation Deck'),
  solid(23.9, 4.0, 5.15, 19.25, 0.25, 2.5, 'railing', 'steel', 'Observation Deck'),

  // --- OBSERVATION DECK (L2, x: 18..34, z: 2..18, y = 4.0) ---
  // Reinforced panoramic edge railings (East cliff drop x=34, South edge z=18, North edge except stair x=28..32)
  solid(33.85, 4.0, 5.2, 10, 0.3, 16, 'railing', 'steel', 'Observation Deck'),
  solid(29, 4.0, 5.2, 17.85, 10, 0.3, 'railing', 'steel', 'Observation Deck'),
  solid(23, 4.0, 5.2, 2.15, 10, 0.3, 'railing', 'steel', 'Observation Deck'),
  solid(33, 4.0, 5.2, 2.15, 2, 0.3, 'railing', 'steel', 'Observation Deck'),
  // West edge facing Central Plaza (leaves x=18, z=2..8 open into Skybridge!)
  solid(18.15, 4.0, 5.15, 13, 0.3, 10, 'railing', 'steel', 'Observation Deck'),
  // Tactical cover on Observation Deck (weather monitoring shelter & equipment cases)
  solid(26.5, 4.0, 6.2, 11.5, 3.8, 2.6, 'cover', 'steel', 'Observation Deck'),
  solid(23, 4.0, 5.3, 6.5, 2.4, 1.4, 'barrier', 'concrete', 'Observation Deck'),
  solid(30.5, 4.0, 5.4, 6.2, 1.8, 2.2, 'crate', 'crate', 'Observation Deck'),

  // --- SKYBRIDGE (L2, y = 4.0..7.2) ---
  // Waist-high solid sills (y=4..5.05) + upper window lintels (y=6.6..7.2) -> clear glass windows at y=5.05..6.6!
  // South side of Main E-W Skybridge (z = 7.9, x: -18..18)
  solid(0, 4.0, 5.02, 7.9, 36, 0.28, 'sill', 'steel', 'Skybridge'),
  solid(0, 6.65, 7.2, 7.9, 36, 0.28, 'lintel', 'steel', 'Skybridge'),
  // North side of Main E-W Skybridge (z = 2.1, split around North Spur x: -3.2..3.2)
  solid(-10.6, 4.0, 5.02, 2.1, 14.8, 0.28, 'sill', 'steel', 'Skybridge'),
  solid(-10.6, 6.65, 7.2, 2.1, 14.8, 0.28, 'lintel', 'steel', 'Skybridge'),
  solid(10.6, 4.0, 5.02, 2.1, 14.8, 0.28, 'sill', 'steel', 'Skybridge'),
  solid(10.6, 6.65, 7.2, 2.1, 14.8, 0.28, 'lintel', 'steel', 'Skybridge'),
  // Skybridge North Spur side walls (x = ±3.1, z: -12..2)
  solid(-3.1, 4.0, 5.02, -5, 0.28, 14, 'sill', 'steel', 'Skybridge'),
  solid(-3.1, 6.65, 7.2, -5, 0.28, 14, 'lintel', 'steel', 'Skybridge'),
  solid(3.1, 4.0, 5.02, -5, 0.28, 14, 'sill', 'steel', 'Skybridge'),
  solid(3.1, 6.65, 7.2, -5, 0.28, 14, 'lintel', 'steel', 'Skybridge'),
  // Skybridge structural steel support columns & interior low cover crates
  solid(-9, 4.0, 7.2, 7.8, 0.55, 0.55, 'pillar', 'steel', 'Skybridge'),
  solid(9, 4.0, 7.2, 7.8, 0.55, 0.55, 'pillar', 'steel', 'Skybridge'),
  solid(-9, 4.0, 7.2, 2.2, 0.55, 0.55, 'pillar', 'steel', 'Skybridge'),
  solid(9, 4.0, 7.2, 2.2, 0.55, 0.55, 'pillar', 'steel', 'Skybridge'),
  solid(-9, 0, 3.65, 5, 0.9, 0.9, 'pillar', 'concrete', 'Central Courtyard'), // Skybridge ground support pier W
  solid(9, 0, 3.65, 5, 0.9, 0.9, 'pillar', 'concrete', 'Central Courtyard'), // Skybridge ground support pier E
  solid(-11.5, 4.0, 5.25, 5.4, 2.0, 1.3, 'crate', 'crate', 'Skybridge'),
  solid(11.5, 4.0, 5.25, 4.6, 2.0, 1.3, 'crate', 'crate', 'Skybridge'),
  solid(0, 4.0, 5.3, 5.8, 2.8, 1.1, 'barrier', 'steel', 'Skybridge'),

  // --- POWER STATION (WEST BUILDING, x: -34..-18, z: -14..11, y = 0..7.6) ---
  // West exterior cliff wall (x = -34)
  solid(-34.2, 0, 7.6, -1.5, 0.6, 25.4, 'wall', 'concrete', 'Power Station'),
  // South wall (z = 11) with wide 4m doorway at x: -25..-21
  solid(-29.5, 0, 7.6, 11, 9, 0.6, 'wall', 'concrete', 'Power Station'),
  solid(-19.5, 0, 7.6, 11, 3, 0.6, 'wall', 'concrete', 'Power Station'),
  // North wall (z = -14) with 4m ground doorway at x: -29..-25 and L2 catwalk doorway at x: -22..-18
  solid(-31.5, 0, 7.6, -14, 5, 0.6, 'wall', 'concrete', 'Power Station'),
  solid(-23.5, 0, 7.6, -14, 3, 0.6, 'wall', 'concrete', 'Power Station'),
  solid(-20, 0, 3.65, -14, 4, 0.6, 'wall', 'concrete', 'Power Station'),
  // East wall facing Courtyard (x = -18) with ground doorway at z: -4..1 and L2 Skybridge opening at z: 2..8
  solid(-18, 0, 7.6, -9, 0.6, 10, 'wall', 'concrete', 'Power Station'),
  solid(-18, 4.0, 7.6, -1.5, 0.6, 5, 'wall', 'concrete', 'Power Station'),
  solid(-18, 0, 3.65, 6, 0.6, 10, 'wall', 'concrete', 'Power Station'),
  solid(-18, 4.0, 7.6, 9.5, 0.6, 3, 'wall', 'concrete', 'Power Station'),
  // Power Station Upper Gallery interior safety railing (overlooking Site B generators!)
  solid(-25.85, 4.0, 5.15, 3, 0.25, 10, 'railing', 'steel', 'Power Station'),
  solid(-21.85, 4.0, 5.15, -8, 0.25, 12, 'railing', 'steel', 'Power Station'),
  // West Command Exterior Catwalk west safety railing (x = -22, z: -18..-12)
  solid(-22.1, 4.0, 5.15, -15, 0.25, 6, 'railing', 'steel', 'Command Center'),
  // Power Station Interior Machinery & Site B Cover
  solid(-31.6, 0, 2.4, -7.2, 3.2, 4.8, 'generator', 'steel', 'Power Station'), // Twin Alpine Diesel-Electric Turbine 1
  solid(-31.6, 0, 2.4, -0.4, 3.2, 3.2, 'generator', 'steel', 'Power Station'), // Turbine 2 (right beside Site B!)
  solid(-25.2, 0, 2.2, 5.5, 2.6, 1.8, 'switchgear', 'steel', 'Power Station'), // High-voltage electrical cabinet
  solid(-21.5, 0, 1.4, -1.5, 1.8, 2.8, 'crate', 'crate', 'Power Station'), // Equipment pallet

  // --- COMMAND CENTER (NORTH FLAGSHIP, x: -18..18, z: -32..-12, L1 + L2) ---
  // North wall (z = -32): older concrete lower, panoramic upper window sills (y=4..5.05 + header 6.9..8.2)
  solid(0, 0, 5.05, -32.2, 36.6, 0.6, 'wall', 'concrete', 'Command Center'),
  solid(0, 6.9, 8.2, -32.2, 36.6, 0.6, 'lintel', 'steel', 'Command Center'),
  solid(-10, 5.05, 6.9, -32.2, 1.4, 0.6, 'pillar', 'steel', 'Command Center'),
  solid(10, 5.05, 6.9, -32.2, 1.4, 0.6, 'pillar', 'steel', 'Command Center'),
  // West wall (x = -18): Ground doorway z: -16..-12, L2 West Catwalk doorway z: -16..-12
  solid(-18.2, 0, 8.2, -24, 0.6, 16, 'wall', 'concrete', 'Command Center'),
  // East wall (x = 18): Ground doorway z: -16..-12, solid upper wall with high window
  solid(18.2, 0, 8.2, -24, 0.6, 16, 'wall', 'concrete', 'Command Center'),
  solid(18.2, 4.0, 5.1, -14, 0.6, 4, 'sill', 'steel', 'Command Center'),
  solid(18.2, 6.9, 8.2, -14, 0.6, 4, 'lintel', 'steel', 'Command Center'),
  // South Facade wall (z = -12):
  //   Ground L1: wide central lobby double entrance x: -5..5, plus flanking concrete walls
  solid(-11.5, 0, 4.0, -12, 13, 0.6, 'wall', 'concrete', 'Command Center'),
  solid(11.5, 0, 4.0, -12, 13, 0.6, 'wall', 'concrete', 'Command Center'),
  //   Upper L2: Skybridge North Spur entrance x: -3.2..3.2 open; flanking modern glass-curtain sills + lintels
  solid(-10.6, 4.0, 5.05, -12, 14.8, 0.5, 'sill', 'steel', 'Command Center'),
  solid(-10.6, 6.75, 8.2, -12, 14.8, 0.5, 'lintel', 'steel', 'Command Center'),
  solid(10.6, 4.0, 5.05, -12, 14.8, 0.5, 'sill', 'steel', 'Command Center'),
  solid(10.6, 6.75, 8.2, -12, 14.8, 0.5, 'lintel', 'steel', 'Command Center'),
  // Command L1 Interior Details & Cover (Server Hall + Security Desk)
  solid(0, 0, 1.35, -16.5, 5.2, 1.6, 'console', 'steel', 'Command Center'), // Reception security desk
  solid(5.5, 0, 2.5, -24.5, 1.6, 5.6, 'server', 'steel', 'Command Center'), // Server rack aisle E
  solid(9.8, 0, 2.5, -24.5, 1.6, 5.6, 'server', 'steel', 'Command Center'), // Server rack aisle E2
  solid(-1.5, 0, 2.5, -26.5, 4.2, 1.8, 'server', 'steel', 'Command Center'), // North mainframe block
  // Command L2 Interior Details & Site A Tactical Cover (x=0, z=-22, y=4.0)
  solid(0, 4.0, 5.3, -22, 3.6, 2.2, 'console', 'steel', 'Command Center'), // Central Operations Tactical Table (Site A!)
  solid(-6.6, 4.0, 6.5, -21, 1.6, 5.2, 'server', 'steel', 'Command Center'), // West ops server bank (blocks cross-room snipes)
  solid(6.6, 4.0, 6.5, -21, 1.6, 5.2, 'server', 'steel', 'Command Center'), // East ops server bank
  solid(-5.2, 4.0, 5.35, -15.4, 3.4, 1.2, 'barrier', 'steel', 'Command Center'), // South-West desk cover
  solid(5.2, 4.0, 5.35, -15.4, 3.4, 1.2, 'barrier', 'steel', 'Command Center'), // South-East desk cover
  solid(0, 4.0, 6.6, -28.6, 7.6, 1.4, 'monitorWall', 'steel', 'Command Center'), // Rear wide tactical wall display
  // Command L2 Stairwell Guardrails (prevent falling sideways into stairwell holes x:-17..-13 & 13..17, z:-24..-16)
  solid(-12.9, 4.0, 5.15, -20, 0.22, 8.2, 'railing', 'steel', 'Command Center'),
  solid(12.9, 4.0, 5.15, -20, 0.22, 8.2, 'railing', 'steel', 'Command Center'),
  solid(-15, 4.0, 5.15, -15.9, 4.2, 0.22, 'railing', 'steel', 'Command Center'),
  solid(15, 4.0, 5.15, -15.9, 4.2, 0.22, 'railing', 'steel', 'Command Center'),

  // --- COMMUNICATIONS TOWER & EAST RELAY YARD (L1, x: 18..34, z: -16..18) ---
  // Communications Tower concrete pedestal & relay equipment house (tower rises from x=29.5, z=-10.5)
  solid(29.5, 0, 2.8, -10.5, 4.2, 4.2, 'towerBase', 'concrete', 'Communications Tower'),
  solid(20.6, 0, 2.4, 9.5, 3.4, 5.2, 'switchgear', 'steel', 'Communications Tower'), // Undercroft relay bunker block
  solid(28.5, 0, 1.5, 11, 2.8, 2.2, 'crate', 'crate', 'Communications Tower'),
  solid(20.5, 0, 1.4, -1.5, 2.4, 1.6, 'barrier', 'concrete', 'Communications Tower'),
  // East perimeter cliff fence / wall (x = 34, z: -16..18) & North perimeter wall (z = -16, x: 18..34)
  solid(34.2, 0, 4.0, 1, 0.6, 34.4, 'wall', 'concrete', 'Communications Tower'),
  solid(26, 0, 3.4, -16.2, 16.4, 0.6, 'wall', 'concrete', 'Communications Tower'),

  // --- WEST EXTERIOR PERIMETER WALLS (keep players cleanly inside playable compound) ---
  solid(-34.2, 0, 3.4, 15.5, 0.6, 9.4, 'wall', 'concrete', 'Power Station'),
  solid(-34.2, 0, 3.4, -16, 0.6, 4.4, 'wall', 'concrete', 'Power Station'),
  solid(-26, 0, 3.4, -18.2, 16.4, 0.6, 'wall', 'concrete', 'Power Station'),

  // --- CENTRAL SNOW COURTYARD TACTICAL COVER (L1, y = 0.0) ---
  // Tracked Alpine Snowcat / Utility Transport parked off-center (iconic outdoor cover!)
  solid(-8.8, 0, 2.45, -3.2, 3.2, 6.2, 'snowcat', 'steel', 'Central Courtyard'),
  // Geothermal heat-exchanger / snow-dusted equipment cluster
  solid(7.6, 0, 2.1, -5.5, 4.4, 2.8, 'equipment', 'steel', 'Central Courtyard'),
  // Concrete blast barriers flanking the Grand Stair landing (protect attackers & defenders equally)
  solid(-6.2, 0, 1.4, 11.2, 4.2, 1.3, 'barrier', 'concrete', 'Central Courtyard'),
  solid(1.2, 0, 1.35, 6.2, 3.6, 1.3, 'barrier', 'concrete', 'Central Courtyard'),
  solid(13.8, 0, 1.5, 11.5, 2.6, 2.6, 'crate', 'crate', 'Central Courtyard'),
  solid(-13.2, 0, 1.65, 12.2, 2.6, 2.8, 'crate', 'crate', 'Central Courtyard'),
  solid(-1.5, 0, 1.45, -7.2, 3.8, 1.4, 'barrier', 'concrete', 'Central Courtyard'),

  // --- MAINTENANCE LEVEL PERIMETER WALLS & INTERIOR COVER (B1, y = -3.6..-0.35) ---
  // Outer subterranean bedrock/concrete retaining walls sealing Maintenance cleanly
  solid(0, -3.6, -0.35, 10.3, 20.6, 0.6, 'wall', 'concrete', 'Maintenance Level'), // South wall (except South Stair x:6..10!)
  solid(-20, -3.6, -0.35, 3.3, 24, 0.6, 'wall', 'concrete', 'Maintenance Level'), // West tunnel S wall (gap x:-32..-28 at z:1..3)
  solid(-20, -3.6, -0.35, -3.3, 24, 0.6, 'wall', 'concrete', 'Maintenance Level'), // West tunnel N wall
  solid(-32.3, -3.6, -0.35, 0, 0.6, 6.6, 'wall', 'concrete', 'Maintenance Level'), // West tunnel end cap
  solid(18, -3.6, -0.35, 1.3, 18, 0.6, 'wall', 'concrete', 'Maintenance Level'), // East tunnel S wall
  solid(18, -3.6, -0.35, -5.3, 18, 0.6, 'wall', 'concrete', 'Maintenance Level'), // East tunnel N wall
  solid(27.3, -3.6, -0.35, -2, 0.6, 6.6, 'wall', 'concrete', 'Maintenance Level'), // East tunnel end cap
  solid(-10.3, -3.6, -0.35, 6.6, 0.6, 7.2, 'wall', 'concrete', 'Maintenance Level'), // Central W wall S of W tunnel
  solid(-10.3, -3.6, -0.35, -10.2, 0.6, 14.2, 'wall', 'concrete', 'Maintenance Level'), // Central W wall N of W tunnel
  solid(10.3, -3.6, -0.35, 5.8, 0.6, 9, 'wall', 'concrete', 'Maintenance Level'), // Central E wall S of E tunnel
  solid(10.3, -3.6, -0.35, -9.6, 0.6, 9.4, 'wall', 'concrete', 'Maintenance Level'), // Central E wall N of E tunnel
  solid(3.2, -3.6, -0.35, -14.3, 14.2, 0.6, 'wall', 'concrete', 'Maintenance Level'), // Central N wall E of North Landing
  solid(-7, -3.6, -0.35, -17.3, 6.6, 0.6, 'wall', 'concrete', 'Maintenance Level'), // North landing back cap (below North Stair)
  // Maintenance Workshop interior machinery, pillars & crates
  solid(-3.2, -3.6, -0.35, -3.5, 1.2, 1.2, 'pillar', 'concrete', 'Maintenance Level'),
  solid(3.2, -3.6, -0.35, -3.5, 1.2, 1.2, 'pillar', 'concrete', 'Maintenance Level'),
  solid(-3.2, -3.6, -0.35, 3.5, 1.2, 1.2, 'pillar', 'concrete', 'Maintenance Level'),
  solid(3.2, -3.6, -0.35, 3.5, 1.2, 1.2, 'pillar', 'concrete', 'Maintenance Level'),
  solid(0, -3.6, -2.1, 0, 3.6, 1.6, 'workbench', 'steel', 'Maintenance Level'),
  solid(-18, -3.6, -2.2, -1.6, 2.4, 1.4, 'crate', 'crate', 'Maintenance Level'),
  solid(16, -3.6, -2.2, -0.6, 2.4, 1.4, 'crate', 'crate', 'Maintenance Level'),

  // --- MAINTENANCE STAIRWELL SAFETY RAILINGS ON L1 (prevent accidental sideways drop) ---
  // South Maint Stair (x: 6..10, z: 10..18 -> open at z=18)
  solid(5.88, 0, 1.08, 14, 0.24, 8, 'railing', 'steel', 'Central Courtyard'),
  solid(10.12, 0, 1.08, 14, 0.24, 8, 'railing', 'steel', 'Central Courtyard'),
  solid(8, 0, 1.08, 9.88, 4.4, 0.24, 'railing', 'steel', 'Central Courtyard'),
  // West Maint Stair (x: -32..-28, z: 1..9 -> open at z=9)
  solid(-27.88, 0, 1.08, 5, 0.24, 8, 'railing', 'steel', 'Power Station'),
  solid(-30, 0, 1.08, 0.88, 4.2, 0.24, 'railing', 'steel', 'Power Station'),
  // North Maint Stair (x: -9..-5, z: -24..-16 -> open at z=-24)
  solid(-9.12, 0, 1.08, -20, 0.24, 8, 'railing', 'steel', 'Command Center'),
  solid(-4.88, 0, 1.08, -20, 0.24, 8, 'railing', 'steel', 'Command Center'),
  solid(-7, 0, 1.08, -15.88, 4.4, 0.24, 'railing', 'steel', 'Command Center'),
  // East Maint Stair (x: 22..26, z: -12..-4 -> open at z=-12)
  solid(21.88, 0, 1.08, -8, 0.24, 8, 'railing', 'steel', 'Communications Tower'),
  solid(26.12, 0, 1.08, -8, 0.24, 8, 'railing', 'steel', 'Communications Tower'),
  solid(24, 0, 1.08, -3.88, 4.4, 0.24, 'railing', 'steel', 'Communications Tower')
]

// Remove the South Maintenance wall segment where South Stair enters (x: 6..10, z: 10.3)
// Replace single solid(0, ..., 10.3, 20.6) with clean West segment (x: -10..6) so Stair #7 is wide open!
{
  const idx = alpine.solids.findIndex(
    (s) => s.zone === 'Maintenance Level' && Math.abs(s.z - 10.3) < 0.05 && s.w > 20
  )
  if (idx >= 0) {
    alpine.solids.splice(idx, 1, solid(-2, -3.6, -0.35, 10.3, 16.4, 0.6, 'wall', 'concrete', 'Maintenance Level'))
  }
  // Same for West tunnel South wall (gap at x: -32..-28 for Stair #8!)
  const wIdx = alpine.solids.findIndex(
    (s) => s.zone === 'Maintenance Level' && Math.abs(s.z - 3.3) < 0.05 && s.x === -20
  )
  if (wIdx >= 0) {
    alpine.solids.splice(wIdx, 1, solid(-19, -3.6, -0.35, 3.3, 18.2, 0.6, 'wall', 'concrete', 'Maintenance Level'))
  }
  // Same for East tunnel North wall (gap at x: 22..26 for Stair #10!)
  const eIdx = alpine.solids.findIndex(
    (s) => s.zone === 'Maintenance Level' && Math.abs(s.z + 5.3) < 0.05 && s.x === 18
  )
  if (eIdx >= 0) {
    alpine.solids.splice(eIdx, 1, solid(16, -3.6, -0.35, -5.3, 12.2, 0.6, 'wall', 'concrete', 'Maintenance Level'))
  }
}

// Legacy `covers` summary array (used for UI counts & minimap outline compatibility)
alpine.covers = alpine.solids
  .filter((s) => s.kind !== 'slab' && s.kind !== 'roof' && s.kind !== 'lintel' && s.y1 > 0)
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
// 4. DETERMINISTIC CABLE CAR ARRIVAL & DOOR STATE
// ============================================================================
export function alpineIntroDuration(round = 1) {
  if (round <= 1) return ALPINE_INTRO_MS
  if ((round - 1) % alpine.swapAfter === 0) return ALPINE_SWAP_INTRO_MS
  return ALPINE_SHORT_INTRO_MS
}

export function isAlpineAttacker(s, p) {
  if (!s || !p) return false
  return p.team === (s.attackTeam ?? 0)
}

export function cableCarState(s, now) {
  const round = s?.round || 1
  const dur = alpineIntroDuration(round)
  const startZ = round <= 1 ? CABLE_START_Z : CABLE_SHORT_START_Z
  const startY = round <= 1 ? CABLE_START_Y : CABLE_SHORT_START_Y
  const dockZ = CABLE_BAYS[0].dockZ
  const dockY = CABLE_BAYS[0].dockY

  if (!s || s.phase === 'lobby' || s.phase === 'finished') {
    return { progress: 1, z: dockZ, y: dockY, doorOpen: 1, docked: true, sway: 0, speed: 0 }
  }
  if (s.phase !== 'countdown' || !s.until) {
    return { progress: 1, z: dockZ, y: dockY, doorOpen: 1, docked: true, sway: 0, speed: 0 }
  }
  const startedAt = s.roundStarted ?? s.until - dur
  const raw = Math.max(0, Math.min(1, (now - startedAt) / Math.max(1, dur)))
  // Arrival finishes docking at 88% of countdown, then doors slide smoothly open over 88% -> 100%
  const travelT = Math.min(1, raw / 0.88)
  // Smooth cubic ease-out deceleration into the station bumpers
  const ease = 1 - Math.pow(1 - travelT, 2.75)
  const z = startZ + (dockZ - startZ) * ease
  const sag = Math.sin(travelT * Math.PI) * (round <= 1 ? 1.85 : 0.75)
  const y = startY + (dockY - startY) * ease - sag
  const doorOpen = raw <= 0.86 ? 0 : Math.min(1, (raw - 0.86) / 0.14)
  const speed = travelT < 1 ? (1 - travelT) * (round <= 1 ? 14 : 9) : 0
  const sway = (1 - ease) * Math.sin(raw * Math.PI * 3.5) * 0.022
  return {
    progress: raw,
    travelT,
    z,
    y,
    doorOpen,
    docked: travelT >= 1,
    sway,
    speed
  }
}

export function syncAlpineRider(p, s, now) {
  if (!p || !s || s.map !== alpine.id || !p.inCableCar) return
  const car = cableCarState(s, now)
  const bay = CABLE_BAYS[p.cableBay || 0] || CABLE_BAYS[0]
  p.x = bay.x + (p.cabinLx || 0)
  p.y = car.y
  p.z = car.z + (p.cabinLz || 0)
  p.vy = 0
  if (s.phase === 'live') {
    p.inCableCar = false
    p.y = bay.dockY
    p.z = bay.dockZ + (p.cabinLz || 0)
  }
}

export function alpineSpawn(p, s, now) {
  const atk = isAlpineAttacker(s, p)
  const teamMembers = (s.players || [])
    .filter((q) => q.team === p.team)
    .sort((a, b) => a.slot - b.slot)
  const idx = Math.max(0, teamMembers.findIndex((q) => q.id === p.id))

  if (atk) {
    const seat = CABIN_SEATS[idx % CABIN_SEATS.length]
    const bay = CABLE_BAYS[seat.bay]
    const car = cableCarState(s, now)
    return {
      x: bay.x + seat.lx,
      y: car.y,
      z: car.z + seat.lz,
      yaw: 0, // Facing North (-Z) straight toward Alpine Outpost!
      pitch: -0.02,
      inCableCar: s.phase === 'countdown',
      cableBay: seat.bay,
      cabinLx: seat.lx,
      cabinLz: seat.lz,
      riding: false,
      driving: false,
      swimming: false,
      inHeli: false,
      piloting: false,
      primaryLost: false
    }
  }

  // Defenders spawn inside the North Outpost complex (Command L2, Command L1, Power North)
  const defSpots = [
    { x: -9.5, y: ALPINE_Y_HIGH, z: -27.5, yaw: Math.PI }, // Command L2 West Ops
    { x: 9.5, y: ALPINE_Y_HIGH, z: -27.5, yaw: Math.PI }, // Command L2 East Ops
    { x: 1.5, y: ALPINE_Y_MID, z: -25.5, yaw: Math.PI }, // Command L1 Server Lobby
    { x: -28.2, y: ALPINE_Y_MID, z: -11.2, yaw: Math.PI } // Power Station North
  ]
  const spot = defSpots[idx % defSpots.length]
  return {
    x: spot.x,
    y: spot.y,
    z: spot.z,
    yaw: spot.yaw,
    pitch: -0.01,
    inCableCar: false,
    cableBay: 0,
    cabinLx: 0,
    cabinLz: 0,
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

export function alpineFloorAt(x, z, curY = 0) {
  let bestY = -Infinity
  let bestInfo = null
  const ceiling = curY + STEP_UP + 0.16

  for (let i = 0; i < alpine.floors.length; i++) {
    const f = alpine.floors[i]
    if (f.y > ceiling) continue
    if (Math.abs(x - f.x) <= f.w / 2 + 0.16 && Math.abs(z - f.z) <= f.d / 2 + 0.16) {
      if (f.y > bestY) {
        bestY = f.y
        bestInfo = f
      }
    }
  }
  for (let i = 0; i < alpine.ramps.length; i++) {
    const r = alpine.ramps[i]
    const ry = rampYAt(r, x, z)
    if (ry != null && ry <= ceiling && ry > bestY) {
      bestY = ry
      bestInfo = r
    }
  }
  return bestInfo ? { y: bestY, surface: bestInfo.surface, zone: bestInfo.zone, indoor: bestInfo.indoor } : null
}

export function alpineZoneAt(x, y, z) {
  const hit = alpineFloorAt(x, z, y + 0.2)
  const level =
    y < -1.5 ? 'B1' : y >= 2.2 ? 'L2' : 'L1'
  return {
    zone: hit?.zone || 'Alpine Outpost',
    surface: hit?.surface || 'snow',
    indoor: !!hit?.indoor,
    level
  }
}

export function alpineOpen(x, z, y = 0, crouch = false) {
  if (
    x < alpine.minX + PLAYER_R ||
    x > alpine.maxX - PLAYER_R ||
    z < alpine.minZ + PLAYER_R ||
    z > alpine.maxZ - PLAYER_R
  )
    return false
  const bodyLow = y + STEP_UP
  const bodyHigh = y + (crouch ? CROUCH_H : PLAYER_H)
  for (let i = 0; i < alpine.solids.length; i++) {
    const b = alpine.solids[i]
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
  for (let i = 0; i < alpine.solids.length; i++) {
    const b = alpine.solids[i]
    if (b.y0 < head - 0.15) continue
    if (Math.abs(x - b.x) < b.w / 2 + PLAYER_R * 0.85 && Math.abs(z - b.z) < b.d / 2 + PLAYER_R * 0.85) {
      if (b.y0 < ceil) ceil = b.y0
    }
  }
  return ceil
}

export function alpineCanStep(x, z, curY, crouch = false) {
  const floorHit = alpineFloorAt(x, z, curY)
  if (!floorHit) return false
  // Allow stepping smoothly onto ramps/floors or dropping off balconies, but block stepping into void
  const targetY = floorHit.y > curY ? floorHit.y : curY
  return alpineOpen(x, z, targetY, crouch)
}

// ============================================================================
// 6. OBJECTIVE INTERACTION (EXISTING ATTACK/DEFEND C4 PLANT & DEFUSE)
// ============================================================================
export function nearAlpineBombSite(p, s) {
  if (!p || !p.hp || p.inCableCar || !s || s.map !== alpine.id) return null
  if (!isAlpineAttacker(s, p) || s.bomb?.state !== 'carried') return null
  for (const site of alpine.sites) {
    if (
      Math.abs((p.y || 0) - site.y) <= 1.8 &&
      Math.hypot(p.x - site.x, p.z - site.z) <= site.radius
    ) {
      return site
    }
  }
  return null
}

export function nearAlpinePlantedBomb(p, s) {
  if (!p || !p.hp || p.inCableCar || !s || s.map !== alpine.id) return false
  if (isAlpineAttacker(s, p) || s.bomb?.state !== 'planted') return false
  return (
    Math.abs((p.y || 0) - (s.bomb.y || 0)) <= 1.8 &&
    Math.hypot(p.x - s.bomb.x, p.z - s.bomb.z) <= 3.8
  )
}

export function stepAlpineBomb(s, p, cmd, now, dt) {
  if (!s || s.map !== alpine.id || !s.bomb || !p || !p.hp || p.inCableCar) return false
  const bomb = s.bomb
  const atk = isAlpineAttacker(s, p)

  if (atk && bomb.state === 'carried') {
    const site = nearAlpineBombSite(p, s)
    if (site && cmd.interact) {
      if (bomb.planterId && bomb.planterId !== p.id) return false
      bomb.planterId = p.id
      bomb.plantProgress = Math.min(1, (bomb.plantProgress || 0) + (dt * 1000) / ALPINE_BOMB_PLANT_MS)
      if (bomb.plantProgress >= 1) {
        bomb.state = 'planted'
        bomb.siteId = site.id
        bomb.x = p.x
        bomb.y = site.y
        bomb.z = p.z
        bomb.plantedAt = now
        bomb.detonateAt = now + ALPINE_BOMB_FUSE_MS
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
    if (nearAlpinePlantedBomb(p, s) && cmd.interact) {
      if (bomb.defuserId && bomb.defuserId !== p.id) return false
      bomb.defuserId = p.id
      bomb.defuseProgress = Math.min(1, (bomb.defuseProgress || 0) + (dt * 1000) / ALPINE_BOMB_DEFUSE_MS)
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
// 7. 3D PLAYER MOVEMENT STEP FOR ALPINE OUTPOST
// ============================================================================
export function moveAlpine(p, s, cmd, now, dx, dz, dt) {
  if (p.inCableCar) {
    syncAlpineRider(p, s, now)
    return
  }

  // Hold player steady while planting/defusing C4
  if (stepAlpineBomb(s, p, cmd, now, dt)) {
    p.vy = 0
    return
  }

  const prevY = p.y || 0
  if (alpineCanStep(p.x + dx, p.z, prevY, p.crouch)) p.x += dx
  if (alpineCanStep(p.x, p.z + dz, prevY, p.crouch)) p.z += dz

  const support = alpineFloorAt(p.x, p.z, prevY)
  const floorY = support ? support.y : ALPINE_Y_LOW
  const grounded = prevY <= floorY + 0.08 && (p.vy || 0) <= 0.1

  if (cmd.jump && grounded && !p.crouch) {
    p.vy = 5.35
  } else if (grounded && support) {
    // Stick smoothly to descending/ascending staircases without bouncing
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
export function alpineRayBoxes() {
  const boxes = alpine.solids.map((b) => [
    b.x - b.w / 2,
    b.y0,
    b.z - b.d / 2,
    b.x + b.w / 2,
    b.y1,
    b.z + b.d / 2
  ])
  // Add ground bedrock floor below Maintenance Level (y = -3.6) and solid stair stringer wedges (stepped boxes)
  boxes.push([-36, -6, -34, 36, ALPINE_Y_LOW, 36])
  for (const r of alpine.ramps) {
    // 5 stepped sub-boxes approximate each concrete/steel staircase underside for realistic LOS blocking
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
