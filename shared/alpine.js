// Alpine Outpost — high-altitude (2,840m) multi-level military research facility.
// Signature feature: twin industrial mountain cable cars carrying Attackers across
// a deep snowy valley into the upper Cable Station, transitioning seamlessly into
// 3-tier vertical Attack & Defend gameplay (Maintenance B1, Ground L1, Upper Deck L2).

import { placeBombInFront, segmentBlockedByBoxes } from './bomb-utils.js'

export const ALPINE_Y_LOW = -3.6
export const ALPINE_Y_MID = 0.0
export const ALPINE_Y_HIGH = 4.0

export const ALPINE_INTRO_MS = 9000 // Full Round 1 cinematic cable car arrival (9.0s)
export const ALPINE_SHORT_INTRO_MS = 7000 // Round 2+ arrival & buy window (7.0s)
export const ALPINE_SWAP_INTRO_MS = 8000 // Side-swap round arrival (Round 5, 8.0s)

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

const floor = (x, z, w, d, y, surface, zone, indoor = false, dockBay = false) => ({
  x,
  z,
  w,
  d,
  y,
  surface,
  zone,
  indoor,
  dockBay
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
  // Cable Station main platform carved around twin open cable car docking berths (K-01: x -10.2..-4.8, K-02: x 4.8..10.2, z 27..34)
  floor(0, 23.5, 44, 7, ALPINE_Y_HIGH, 'concrete', 'Cable Station', true), // Main boarding hall (x: -22..22, z: 20..27)
  floor(-16.1, 30.5, 11.8, 7, ALPINE_Y_HIGH, 'concrete', 'Cable Station', true), // West terminal wing (x: -22..-10.2, z: 27..34)
  floor(0, 30.5, 9.6, 7, ALPINE_Y_HIGH, 'concrete', 'Cable Station', true), // Center terminal island (x: -4.8..4.8, z: 27..34)
  floor(16.1, 30.5, 11.8, 7, ALPINE_Y_HIGH, 'concrete', 'Cable Station', true), // East terminal wing (x: 10.2..22, z: 27..34)
  // Docked cable car interior walkable decks (collision only; visually rendered by the moving cable cars themselves!)
  floor(-7.5, 29.5, 3.8, 5.0, ALPINE_Y_HIGH, 'metal', 'Cable Station', true, true),
  floor(7.5, 29.5, 3.8, 5.0, ALPINE_Y_HIGH, 'metal', 'Cable Station', true, true),
  // East upper connector walkway (Cable Station -> Observation Deck, x: 18..24, z: 18..20)
  floor(21, 19, 6, 2, ALPINE_Y_HIGH, 'metal', 'Observation Deck', false),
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
  // West Command Exterior Catwalk (x: -22..-18, z: -18..-14)
  floor(-20, -16, 4, 4, ALPINE_Y_HIGH, 'metal', 'Command Center', false),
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
  // North Maintenance Landing beneath Command Center (x: -10..-4, z: -17..-14)
  floor(-7, -15.5, 6, 3, ALPINE_Y_LOW, 'concrete', 'Maintenance Level', true),
  // West Power Service Tunnel (x: -32..-10, z: -3..3)
  floor(-21, 0, 22, 6, ALPINE_Y_LOW, 'grate', 'Maintenance Level', true),
  // East Comms Cable Tunnel (x: 10..27, z: -5..1)
  floor(18.5, -2, 17, 6, ALPINE_Y_LOW, 'grate', 'Maintenance Level', true)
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
  // L2 Slabs (y: 3.66 .. 4.0)
  solid(0, 3.66, 4.0, 23.5, 44, 7, 'slab', 'concrete', 'Cable Station'),
  solid(-16.1, 3.66, 4.0, 30.5, 11.8, 7, 'slab', 'concrete', 'Cable Station'),
  solid(0, 3.66, 4.0, 30.5, 9.6, 7, 'slab', 'concrete', 'Cable Station'),
  solid(16.1, 3.66, 4.0, 30.5, 11.8, 7, 'slab', 'concrete', 'Cable Station'),
  solid(21, 3.66, 4.0, 19, 6, 2, 'slab', 'steel', 'Observation Deck'),
  solid(26, 3.66, 4.0, 10, 16, 16, 'slab', 'concrete', 'Observation Deck'),
  solid(0, 3.66, 4.0, 5, 36, 6, 'slab', 'steel', 'Skybridge'),
  solid(0, 3.66, 4.0, -5, 6.4, 14, 'slab', 'steel', 'Skybridge'),
  solid(-20, 3.66, 4.0, -3, 4, 22, 'slab', 'steel', 'Power Station'),
  solid(-24, 3.66, 4.0, 3, 4, 10, 'slab', 'steel', 'Power Station'),
  solid(-20, 3.66, 4.0, -16, 4, 4, 'slab', 'steel', 'Command Center'),
  solid(0, 3.66, 4.0, -22, 26, 20, 'slab', 'concrete', 'Command Center'),
  solid(-15.5, 3.66, 4.0, -28, 5, 8, 'slab', 'concrete', 'Command Center'),
  solid(15.5, 3.66, 4.0, -28, 5, 8, 'slab', 'concrete', 'Command Center'),
  solid(-15.5, 3.66, 4.0, -14, 5, 4, 'slab', 'concrete', 'Command Center'),
  solid(15.5, 3.66, 4.0, -14, 5, 4, 'slab', 'concrete', 'Command Center'),

  // L1 Slabs above Maintenance (y: -0.34 .. 0.0)
  solid(-6, -0.34, 0.0, 4, 24, 32, 'slab', 'concrete', 'Central Courtyard'),
  solid(14, -0.34, 0.0, 4, 8, 32, 'slab', 'concrete', 'Central Courtyard'),
  solid(8, -0.34, 0.0, -1, 4, 22, 'slab', 'concrete', 'Central Courtyard'),
  solid(8, -0.34, 0.0, 19, 4, 2, 'slab', 'concrete', 'Central Courtyard'),
  solid(-23, -0.34, 0.0, -1.5, 10, 25, 'slab', 'concrete', 'Power Station'),
  solid(-33, -0.34, 0.0, -1.5, 2, 25, 'slab', 'concrete', 'Power Station'),
  solid(-30, -0.34, 0.0, -6.5, 4, 15, 'slab', 'concrete', 'Power Station'),
  solid(-30, -0.34, 0.0, 10, 4, 2, 'slab', 'concrete', 'Power Station'),
  solid(20, -0.34, 0.0, 1, 4, 34, 'slab', 'concrete', 'Communications Tower'),
  solid(30, -0.34, 0.0, 1, 8, 34, 'slab', 'concrete', 'Communications Tower'),
  solid(24, -0.34, 0.0, 7, 4, 22, 'slab', 'concrete', 'Communications Tower'),
  solid(24, -0.34, 0.0, -14, 4, 4, 'slab', 'concrete', 'Communications Tower'),
  solid(6.5, -0.34, 0.0, -22, 23, 20, 'slab', 'concrete', 'Command Center'),
  solid(-13.5, -0.34, 0.0, -22, 9, 20, 'slab', 'concrete', 'Command Center'),
  solid(-7, -0.34, 0.0, -28, 4, 8, 'slab', 'concrete', 'Command Center'),
  solid(-7, -0.34, 0.0, -14, 4, 4, 'slab', 'concrete', 'Command Center'),

  // Roofs (seal buildings overhead; Cable Station raised to y=10.6 so overhead bogies & track cables clear roof cleanly!)
  solid(0, 10.6, 11.1, 27, 44.6, 14.6, 'roof', 'steel', 'Cable Station'),
  solid(0, 8.2, 8.7, -22, 37.2, 21.2, 'roof', 'steel', 'Command Center'),
  solid(-26.3, 7.6, 8.1, -1.5, 16.6, 25.0, 'roof', 'steel', 'Power Station'),
  solid(0, 7.2, 7.55, 5, 34.8, 6.0, 'roof', 'steel', 'Skybridge'),
  solid(0, 7.2, 7.55, -4.85, 6.4, 13.7, 'roof', 'steel', 'Skybridge'),

  // --- CLIFF RETAINING WALL UNDER CABLE STATION (z = 20.4, y = 0..3.66 cleanly beneath L2 deck) ---
  solid(-28, 0, 3.66, 20.4, 12, 0.8, 'wall', 'concrete', 'Cable Station'), // West of West Stair
  solid(-10.5, 0, 3.66, 20.4, 15, 0.8, 'wall', 'concrete', 'Cable Station'), // Between West & Center Stairs
  solid(10.5, 0, 3.66, 20.4, 15, 0.8, 'wall', 'concrete', 'Cable Station'), // East of Center Stair
  solid(26, 0, 3.66, 18.4, 16, 0.8, 'wall', 'concrete', 'Observation Deck'), // South wall of East Undercroft

  // --- CABLE STATION PERIMETER & INTERIOR (L2, y = 4.0..10.6) ---
  // West & East terminal walls (non-overlapping with South piers z: 33.5..34.1 & North wall z: 19.9..20.5)
  solid(-22.3, 4.0, 10.6, 26.75, 0.6, 13.5, 'wall', 'concrete', 'Cable Station'),
  solid(22.3, 4.0, 10.6, 26.75, 0.6, 13.5, 'wall', 'concrete', 'Cable Station'),
  // South cliff portal piers framing twin 5.4m-wide open cable car portals (K-01: -10.2..-4.8, K-02: 4.8..10.2)
  solid(0, 4.0, 10.6, 33.8, 9.6, 0.6, 'wall', 'concrete', 'Cable Station'),
  solid(-16.1, 4.0, 10.6, 33.8, 11.8, 0.6, 'wall', 'concrete', 'Cable Station'),
  solid(16.1, 4.0, 10.6, 33.8, 11.8, 0.6, 'wall', 'concrete', 'Cable Station'),
  // Side berth safety railings flanking open cable car docking wells (never obstruct arriving cabins!)
  solid(-10.35, 4.0, 5.2, 30.275, 0.3, 6.25, 'railing', 'steel', 'Cable Station'),
  solid(-4.65, 4.0, 5.2, 30.275, 0.3, 6.25, 'railing', 'steel', 'Cable Station'),
  solid(4.65, 4.0, 5.2, 30.275, 0.3, 6.25, 'railing', 'steel', 'Cable Station'),
  solid(10.35, 4.0, 5.2, 30.275, 0.3, 6.25, 'railing', 'steel', 'Cable Station'),
  // Invisible collision shells matching docked cable car closed side, rear & front-jamb bulkheads (keeps 2.46m open doorway!)
  solid(-7.5, 4.0, 7.2, 31.85, 5.4, 0.3, 'cabinCollider', 'steel', 'Cable Station'),
  solid(7.5, 4.0, 7.2, 31.85, 5.4, 0.3, 'cabinCollider', 'steel', 'Cable Station'),
  solid(-9.35, 4.0, 7.2, 29.5, 0.2, 4.6, 'cabinCollider', 'steel', 'Cable Station'),
  solid(-5.65, 4.0, 7.2, 29.5, 0.2, 4.6, 'cabinCollider', 'steel', 'Cable Station'),
  solid(5.65, 4.0, 7.2, 29.5, 0.2, 4.6, 'cabinCollider', 'steel', 'Cable Station'),
  solid(9.35, 4.0, 7.2, 29.5, 0.2, 4.6, 'cabinCollider', 'steel', 'Cable Station'),
  solid(-9.04, 4.0, 7.2, 27.28, 0.42, 0.22, 'cabinCollider', 'steel', 'Cable Station'),
  solid(-5.96, 4.0, 7.2, 27.28, 0.42, 0.22, 'cabinCollider', 'steel', 'Cable Station'),
  solid(5.96, 4.0, 7.2, 27.28, 0.42, 0.22, 'cabinCollider', 'steel', 'Cable Station'),
  solid(9.04, 4.0, 7.2, 27.28, 0.42, 0.22, 'cabinCollider', 'steel', 'Cable Station'),
  // North facade of Cable Station along z = 20.2 (3 exits: West x:-22..-18, Center x:-3..3, East x:18..22)
  solid(-10.5, 4.0, 10.6, 20.2, 15, 0.6, 'wall', 'concrete', 'Cable Station'),
  solid(10.5, 4.0, 10.6, 20.2, 15, 0.6, 'wall', 'concrete', 'Cable Station'),
  // Cable Station central control booth, arrival baffle & baggage cover (breaks long station sightlines)
  solid(0, 4.0, 6.8, 25.5, 4.4, 3.2, 'console', 'steel', 'Cable Station'),
  solid(0, 4.0, 6.8, 21.4, 3.0, 0.6, 'baffle', 'concrete', 'Cable Station'),
  solid(-14.2, 4.0, 5.4, 24.5, 2.6, 1.4, 'crate', 'crate', 'Cable Station'),
  solid(14.2, 4.0, 5.4, 24.5, 2.6, 1.4, 'crate', 'crate', 'Cable Station'),
  // East upper connector safety railings (x: 18..24, z: 18..19.9 cleanly sealed at NE corner!)
  solid(18.12, 4.0, 5.15, 18.95, 0.24, 1.9, 'railing', 'steel', 'Observation Deck'),
  solid(23.88, 4.0, 5.15, 18.95, 0.24, 1.9, 'railing', 'steel', 'Observation Deck'),
  solid(23.18, 4.0, 5.15, 19.88, 1.12, 0.24, 'railing', 'steel', 'Observation Deck'),

  // --- OBSERVATION DECK (L2, x: 18..34, z: 2..18, y = 4.0) ---
  // Non-overlapping edge railings (East rail spans full z: 2..18; South & North stop cleanly at x = 33.7)
  solid(33.85, 4.0, 5.2, 10, 0.3, 16, 'railing', 'steel', 'Observation Deck'),
  solid(28.85, 4.0, 5.2, 17.85, 9.7, 0.3, 'railing', 'steel', 'Observation Deck'),
  solid(23, 4.0, 5.2, 2.15, 10, 0.3, 'railing', 'steel', 'Observation Deck'),
  solid(32.85, 4.0, 5.2, 2.15, 1.7, 0.3, 'railing', 'steel', 'Observation Deck'),
  // West edge facing Central Plaza (leaves x=18, z=2..8 open into Skybridge!)
  solid(18.15, 4.0, 5.15, 13, 0.3, 10, 'railing', 'steel', 'Observation Deck'),
  // Tactical cover on Observation Deck (weather monitoring shelter & equipment cases)
  solid(26.5, 4.0, 6.2, 11.5, 3.8, 2.6, 'cover', 'steel', 'Observation Deck'),
  solid(23, 4.0, 5.3, 6.5, 2.4, 1.4, 'barrier', 'concrete', 'Observation Deck'),
  solid(30.5, 4.0, 5.4, 6.2, 1.8, 2.2, 'crate', 'crate', 'Observation Deck'),

  // --- SKYBRIDGE (L2, y = 4.0..7.2) ---
  // Waist-high solid sills (y=4..5.02) + upper window lintels (y=6.65..7.2) -> clear glass windows at y=5.02..6.65!
  // South side of Main E-W Skybridge (z = 7.86, d = 0.28 -> z: 7.72..8.0, x: -17.4..17.4)
  solid(0, 4.0, 5.02, 7.86, 34.8, 0.28, 'sill', 'steel', 'Skybridge'),
  solid(0, 6.65, 7.2, 7.86, 34.8, 0.28, 'lintel', 'steel', 'Skybridge'),
  // North side of Main E-W Skybridge (z = 2.14, d = 0.28 -> z: 2.0..2.28, split around North Spur x: -3.24..3.24)
  solid(-10.32, 4.0, 5.02, 2.14, 14.16, 0.28, 'sill', 'steel', 'Skybridge'),
  solid(-10.32, 6.65, 7.2, 2.14, 14.16, 0.28, 'lintel', 'steel', 'Skybridge'),
  solid(10.32, 4.0, 5.02, 2.14, 14.16, 0.28, 'sill', 'steel', 'Skybridge'),
  solid(10.32, 6.65, 7.2, 2.14, 14.16, 0.28, 'lintel', 'steel', 'Skybridge'),
  // Skybridge North Spur side walls (x = ±3.1, z: -11.7..2.0 -> cleanly between Command South & Main Skybridge!)
  solid(-3.1, 4.0, 5.02, -4.85, 0.28, 13.7, 'sill', 'steel', 'Skybridge'),
  solid(-3.1, 6.65, 7.2, -4.85, 0.28, 13.7, 'lintel', 'steel', 'Skybridge'),
  solid(3.1, 4.0, 5.02, -4.85, 0.28, 13.7, 'sill', 'steel', 'Skybridge'),
  solid(3.1, 6.65, 7.2, -4.85, 0.28, 13.7, 'lintel', 'steel', 'Skybridge'),
  // Skybridge exterior structural steel exo-columns (cleanly outside z=8.0 & z=2.0 -> zero sill/lintel overlap!)
  solid(-9, 4.0, 7.2, 8.22, 0.44, 0.4, 'pillar', 'steel', 'Skybridge'),
  solid(9, 4.0, 7.2, 8.22, 0.44, 0.4, 'pillar', 'steel', 'Skybridge'),
  solid(-9, 4.0, 7.2, 1.78, 0.44, 0.4, 'pillar', 'steel', 'Skybridge'),
  solid(9, 4.0, 7.2, 1.78, 0.44, 0.4, 'pillar', 'steel', 'Skybridge'),
  solid(-9, 0, 3.66, 5, 0.9, 0.9, 'pillar', 'concrete', 'Central Courtyard'), // Skybridge ground support pier W
  solid(9, 0, 3.66, 5, 0.9, 0.9, 'pillar', 'concrete', 'Central Courtyard'), // Skybridge ground support pier E
  solid(-11.5, 4.0, 5.25, 5.4, 2.0, 1.3, 'crate', 'crate', 'Skybridge'),
  solid(11.5, 4.0, 5.25, 4.6, 2.0, 1.3, 'crate', 'crate', 'Skybridge'),
  solid(0, 4.0, 5.3, 5.8, 2.8, 1.1, 'barrier', 'steel', 'Skybridge'),

  // --- POWER STATION (WEST BUILDING, x: -34..-18, z: -14..11, y = 0..7.6) ---
  // West exterior cliff wall (x = -34.3, w = 0.6 -> x: -34.6..-34.0 cleanly outside floor slabs!)
  solid(-34.3, 0, 7.6, -1.5, 0.6, 25.0, 'wall', 'concrete', 'Power Station'),
  // South wall (z = 11.3, d = 0.6 -> z: 11.0..11.6) with wide 4m doorway at x: -25..-21
  solid(-29.5, 0, 7.6, 11.3, 9, 0.6, 'wall', 'concrete', 'Power Station'),
  solid(-19.5, 0, 7.6, 11.3, 3, 0.6, 'wall', 'concrete', 'Power Station'),
  // North wall (z = -14.3, d = 0.6 -> z: -14.6..-14.0) with 4m ground doorway at x: -29..-25 and L2 doorway at x: -22..-18
  solid(-31.5, 0, 7.6, -14.3, 5, 0.6, 'wall', 'concrete', 'Power Station'),
  solid(-23.5, 0, 7.6, -14.3, 3, 0.6, 'wall', 'concrete', 'Power Station'),
  solid(-20, 0, 3.66, -14.3, 4, 0.6, 'wall', 'concrete', 'Power Station'),
  // East wall facing Courtyard (x = -17.7, w = 0.6 -> x: -18.0..-17.4 cleanly outside Power & Command L2 slabs!)
  solid(-17.7, 0, 3.66, -13.0, 0.6, 2.0, 'wall', 'concrete', 'Power Station'),
  solid(-17.7, 4.0, 7.6, -13.0, 0.6, 2.0, 'wall', 'concrete', 'Power Station'),
  solid(-17.7, 0, 7.6, -8.0, 0.6, 8.0, 'wall', 'concrete', 'Power Station'),
  solid(-17.7, 4.0, 7.6, -1.5, 0.6, 5, 'wall', 'concrete', 'Power Station'),
  solid(-17.7, 0, 3.66, 6, 0.6, 10, 'wall', 'concrete', 'Power Station'),
  solid(-17.7, 4.0, 7.6, 9.5, 0.6, 3, 'wall', 'concrete', 'Power Station'),
  // Power Station Upper Gallery interior safety railings (including South drop rail at z = 7.88!)
  solid(-25.85, 4.0, 5.15, 3.05, 0.25, 9.9, 'railing', 'steel', 'Power Station'),
  solid(-21.85, 4.0, 5.15, -8, 0.25, 12, 'railing', 'steel', 'Power Station'),
  solid(-21.86, 4.0, 5.15, 7.88, 7.68, 0.24, 'railing', 'steel', 'Power Station'),
  // West Command Exterior Catwalk west & north safety railings (seals cliff drop!)
  solid(-22.1, 4.0, 5.15, -16.3, 0.25, 3.4, 'railing', 'steel', 'Command Center'),
  solid(-20.28, 4.0, 5.15, -18.12, 3.36, 0.24, 'railing', 'steel', 'Command Center'),
  // Power Station Interior Machinery & Site B Cover
  solid(-31.6, 0, 2.4, -7.2, 3.2, 4.8, 'generator', 'steel', 'Power Station'), // Twin Alpine Diesel-Electric Turbine 1
  solid(-31.6, 0, 2.4, -1.1, 3.2, 3.0, 'generator', 'steel', 'Power Station'), // Turbine 2 (clean clearance from Maint rail!)
  solid(-25.2, 0, 2.2, 5.5, 2.6, 1.8, 'switchgear', 'steel', 'Power Station'), // High-voltage electrical cabinet
  solid(-21.5, 0, 1.4, -1.5, 1.8, 2.8, 'crate', 'crate', 'Power Station'), // Equipment pallet

  // --- COMMAND CENTER (NORTH FLAGSHIP, x: -18..18, z: -32..-12, L1 + L2) ---
  // North wall (z = -32.3, d = 0.6 -> z: -32.6..-32.0, cleanly outside L2 slab!)
  solid(0, 0, 5.05, -32.3, 36.0, 0.6, 'wall', 'concrete', 'Command Center'),
  solid(0, 6.9, 8.2, -32.3, 36.0, 0.6, 'lintel', 'steel', 'Command Center'),
  solid(-10, 5.05, 6.9, -32.3, 1.4, 0.6, 'pillar', 'steel', 'Command Center'),
  solid(10, 5.05, 6.9, -32.3, 1.4, 0.6, 'pillar', 'steel', 'Command Center'),
  // West & East walls (x = ±18.3, w = 0.6 -> cleanly outside L2 slab, West catwalk & North wall corners!)
  solid(-18.3, 0, 8.2, -25.3, 0.6, 14.6, 'wall', 'concrete', 'Command Center'),
  solid(-18.3, 0, 3.66, -17.0, 0.6, 2.0, 'wall', 'concrete', 'Command Center'),
  solid(-18.3, 4.0, 8.2, -17.0, 0.6, 2.0, 'wall', 'concrete', 'Command Center'),
  solid(18.3, 0, 8.2, -24.3, 0.6, 16.6, 'wall', 'concrete', 'Command Center'),
  solid(18.3, 4.0, 5.1, -14.15, 0.6, 3.7, 'sill', 'steel', 'Command Center'),
  solid(18.3, 6.9, 8.2, -14.15, 0.6, 3.7, 'lintel', 'steel', 'Command Center'),
  // South Facade wall (z = -12.0, d = 0.6 -> terminates cleanly at y=3.66 under L2 slab & x=-17.4 at Power East corner!)
  solid(-11.2, 0, 3.66, -12, 12.4, 0.6, 'wall', 'concrete', 'Command Center'),
  solid(11.5, 0, 3.66, -12, 13, 0.6, 'wall', 'concrete', 'Command Center'),
  //   Upper L2: Skybridge North Spur entrance x: -3.24..3.24 open; modern glass-curtain sills + lintels
  solid(-10.32, 4.0, 5.05, -12, 14.16, 0.5, 'sill', 'steel', 'Command Center'),
  solid(-10.32, 6.75, 8.2, -12, 14.16, 0.5, 'lintel', 'steel', 'Command Center'),
  solid(10.62, 4.0, 5.05, -12, 14.76, 0.5, 'sill', 'steel', 'Command Center'),
  solid(10.62, 6.75, 8.2, -12, 14.76, 0.5, 'lintel', 'steel', 'Command Center'),
  // Command L1 Interior Details & Cover (Server Hall + Security Desk)
  solid(0, 0, 1.35, -16.5, 5.2, 1.6, 'console', 'steel', 'Command Center'),
  solid(5.5, 0, 2.5, -24.5, 1.6, 5.6, 'server', 'steel', 'Command Center'),
  solid(9.8, 0, 2.5, -24.5, 1.6, 5.6, 'server', 'steel', 'Command Center'),
  solid(-1.5, 0, 2.5, -26.5, 4.2, 1.8, 'server', 'steel', 'Command Center'),
  // Command L2 Interior Details & Site A Tactical Cover (x=0, z=-22, y=4.0)
  solid(0, 4.0, 5.3, -22, 3.6, 2.2, 'console', 'steel', 'Command Center'),
  solid(-6.6, 4.0, 6.5, -21, 1.6, 5.2, 'server', 'steel', 'Command Center'),
  solid(6.6, 4.0, 6.5, -21, 1.6, 5.2, 'server', 'steel', 'Command Center'),
  solid(-5.2, 4.0, 5.35, -15.4, 3.4, 1.2, 'barrier', 'steel', 'Command Center'),
  solid(5.2, 4.0, 5.35, -15.4, 3.4, 1.2, 'barrier', 'steel', 'Command Center'),
  solid(0, 4.0, 6.6, -28.6, 7.6, 1.4, 'monitorWall', 'steel', 'Command Center'),
  // Command L2 Stairwell Guardrails (clean non-overlapping corners!)
  solid(-12.9, 4.0, 5.15, -20.11, 0.22, 8.0, 'railing', 'steel', 'Command Center'),
  solid(12.9, 4.0, 5.15, -20.11, 0.22, 8.0, 'railing', 'steel', 'Command Center'),
  solid(-15, 4.0, 5.15, -15.9, 4.4, 0.22, 'railing', 'steel', 'Command Center'),
  solid(15, 4.0, 5.15, -15.9, 4.4, 0.22, 'railing', 'steel', 'Command Center'),

  // --- COMMUNICATIONS TOWER & EAST RELAY YARD (L1, x: 18..34, z: -16..18) ---
  solid(29.5, 0, 2.8, -10.5, 4.2, 4.2, 'towerBase', 'concrete', 'Communications Tower'),
  solid(20.6, 0, 2.4, 9.5, 3.4, 5.2, 'switchgear', 'steel', 'Communications Tower'),
  solid(28.5, 0, 1.5, 11, 2.8, 2.2, 'crate', 'crate', 'Communications Tower'),
  solid(20.5, 0, 1.4, -1.5, 2.4, 1.6, 'barrier', 'concrete', 'Communications Tower'),
  // East perimeter cliff wall (x = 34.3, y: 0..3.66) & North perimeter wall (z = -16.3, x: 18.6..34.0)
  solid(34.3, 0, 3.66, 1, 0.6, 35.2, 'wall', 'concrete', 'Communications Tower'),
  solid(26.3, 0, 3.4, -16.3, 15.4, 0.6, 'wall', 'concrete', 'Communications Tower'),

  // --- WEST EXTERIOR PERIMETER WALLS (clean non-overlapping corners outside x=-34!) ---
  solid(-34.3, 0, 3.4, 15.8, 0.6, 8.4, 'wall', 'concrete', 'Power Station'),
  solid(-34.3, 0, 3.4, -16.4, 0.6, 4.2, 'wall', 'concrete', 'Power Station'),
  solid(-26.3, 0, 3.4, -18.2, 15.4, 0.6, 'wall', 'concrete', 'Power Station'),

  // --- CENTRAL SNOW COURTYARD TACTICAL COVER (L1, y = 0.0) ---
  solid(-8.8, 0, 2.45, -3.2, 3.2, 6.2, 'snowcat', 'steel', 'Central Courtyard'),
  solid(7.6, 0, 2.1, -5.5, 4.4, 2.8, 'equipment', 'steel', 'Central Courtyard'),
  solid(-6.2, 0, 1.4, 11.2, 4.2, 1.3, 'barrier', 'concrete', 'Central Courtyard'),
  solid(1.2, 0, 1.35, 6.2, 3.6, 1.3, 'barrier', 'concrete', 'Central Courtyard'),
  solid(13.8, 0, 1.5, 11.5, 2.6, 2.6, 'crate', 'crate', 'Central Courtyard'),
  solid(-13.2, 0, 1.65, 12.2, 2.6, 2.8, 'crate', 'crate', 'Central Courtyard'),
  solid(-1.5, 0, 1.45, -7.2, 3.8, 1.4, 'barrier', 'concrete', 'Central Courtyard'),

  // --- MAINTENANCE LEVEL PERIMETER WALLS & INTERIOR COVER (B1, y = -3.6..-0.35, zero corner overlap!) ---
  solid(-2.3, -3.6, -0.35, 10.3, 16.6, 0.6, 'wall', 'concrete', 'Maintenance Level'), // South wall (x: -10.6..6.0)
  solid(-19.3, -3.6, -0.35, 3.3, 17.4, 0.6, 'wall', 'concrete', 'Maintenance Level'), // West tunnel S (x: -28..-10.6)
  solid(-21.3, -3.6, -0.35, -3.3, 21.4, 0.6, 'wall', 'concrete', 'Maintenance Level'), // West tunnel N (x: -32..-10.6)
  solid(-32.3, -3.6, -0.35, 0, 0.6, 7.2, 'wall', 'concrete', 'Maintenance Level'), // West tunnel end cap
  solid(18.8, -3.6, -0.35, 1.3, 16.4, 0.6, 'wall', 'concrete', 'Maintenance Level'), // East tunnel S (x: 10.6..27)
  solid(16.3, -3.6, -0.35, -5.3, 11.4, 0.6, 'wall', 'concrete', 'Maintenance Level'), // East tunnel N (x: 10.6..22)
  solid(27.3, -3.6, -0.35, -2, 0.6, 7.2, 'wall', 'concrete', 'Maintenance Level'), // East tunnel end cap
  solid(-10.3, -3.6, -0.35, 6.5, 0.6, 7.0, 'wall', 'concrete', 'Maintenance Level'), // Central W wall S (z: 3.0..10.0)
  solid(-10.3, -3.6, -0.35, -10.0, 0.6, 14.0, 'wall', 'concrete', 'Maintenance Level'), // Central W wall N (z: -17..-3)
  solid(10.3, -3.6, -0.35, 5.65, 0.6, 9.3, 'wall', 'concrete', 'Maintenance Level'), // Central E wall S (z: 1.0..10.3)
  solid(10.3, -3.6, -0.35, -9.8, 0.6, 9.6, 'wall', 'concrete', 'Maintenance Level'), // Central E wall N (z: -14.6..-5)
  solid(3.0, -3.6, -0.35, -14.3, 14.0, 0.6, 'wall', 'concrete', 'Maintenance Level'), // Central N wall (x: -4..10)
  solid(-7.0, -3.6, -0.35, -24.3, 6.0, 0.6, 'wall', 'concrete', 'Maintenance Level'), // North stair shaft back cap (z < -24)
  solid(-9.3, -3.6, -0.35, -20.5, 0.6, 6.8, 'wall', 'concrete', 'Maintenance Level'), // North stair shaft W wall
  solid(-3.7, -3.6, -0.35, -15.85, 0.6, 2.5, 'wall', 'concrete', 'Maintenance Level'), // North landing E wall
  solid(-4.5, -3.6, -0.35, -17.3, 1.0, 0.6, 'wall', 'concrete', 'Maintenance Level'), // North landing NE return
  solid(-4.7, -3.6, -0.35, -20.75, 0.6, 6.3, 'wall', 'concrete', 'Maintenance Level'), // North stair shaft E wall
  solid(-32.3, -3.6, -0.35, 6.35, 0.6, 5.3, 'wall', 'concrete', 'Maintenance Level'), // West stair shaft W wall
  solid(-27.7, -3.6, -0.35, 6.35, 0.6, 5.3, 'wall', 'concrete', 'Maintenance Level'), // West stair shaft E wall
  solid(-30.0, -3.6, -0.35, 9.3, 4.0, 0.6, 'wall', 'concrete', 'Maintenance Level'), // West stair shaft back cap
  // Maintenance Workshop interior machinery, pillars & crates
  solid(-3.2, -3.6, -0.35, -3.5, 1.2, 1.2, 'pillar', 'concrete', 'Maintenance Level'),
  solid(3.2, -3.6, -0.35, -3.5, 1.2, 1.2, 'pillar', 'concrete', 'Maintenance Level'),
  solid(-3.2, -3.6, -0.35, 3.5, 1.2, 1.2, 'pillar', 'concrete', 'Maintenance Level'),
  solid(3.2, -3.6, -0.35, 3.5, 1.2, 1.2, 'pillar', 'concrete', 'Maintenance Level'),
  solid(0, -3.6, -2.1, 0, 3.6, 1.6, 'workbench', 'steel', 'Maintenance Level'),
  solid(-18, -3.6, -2.2, -1.6, 2.4, 1.4, 'crate', 'crate', 'Maintenance Level'),
  solid(16, -3.6, -2.2, -0.6, 2.4, 1.4, 'crate', 'crate', 'Maintenance Level'),

  // --- MAINTENANCE STAIRWELL SAFETY RAILINGS ON L1 (clean non-overlapping corners!) ---
  solid(5.88, 0, 1.08, 14, 0.24, 8, 'railing', 'steel', 'Central Courtyard'),
  solid(10.12, 0, 1.08, 14, 0.24, 8, 'railing', 'steel', 'Central Courtyard'),
  solid(8, 0, 1.08, 9.88, 4.0, 0.24, 'railing', 'steel', 'Central Courtyard'),
  solid(-27.88, 0, 1.08, 5, 0.24, 8, 'railing', 'steel', 'Power Station'),
  solid(-32.12, 0, 1.08, 5, 0.24, 8, 'railing', 'steel', 'Power Station'),
  solid(-30, 0, 1.08, 0.88, 4.0, 0.24, 'railing', 'steel', 'Power Station'),
  solid(-9.12, 0, 1.08, -20, 0.24, 8, 'railing', 'steel', 'Command Center'),
  solid(-4.88, 0, 1.08, -20, 0.24, 8, 'railing', 'steel', 'Command Center'),
  solid(-7, 0, 1.08, -15.88, 4.0, 0.24, 'railing', 'steel', 'Command Center'),
  solid(21.88, 0, 1.08, -8, 0.24, 8, 'railing', 'steel', 'Communications Tower'),
  solid(26.12, 0, 1.08, -8, 0.24, 8, 'railing', 'steel', 'Communications Tower'),
  solid(24, 0, 1.08, -3.88, 4.0, 0.24, 'railing', 'steel', 'Communications Tower')
]

// Legacy `covers` summary array (used for UI counts & minimap outline compatibility)
alpine.covers = alpine.solids
  .filter((s) => s.kind !== 'slab' && s.kind !== 'roof' && s.kind !== 'lintel' && s.kind !== 'cabinCollider' && s.y1 > 0)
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

// Shared physically accurate cableway elevation curve (used 1:1 by both moving cable cars and rendered track cables!)
// Levels smoothly onto station guide rails at z <= 35.0 so cars glide horizontally through the open portal berths.
export function cableElevationAtZ(z) {
  const dockZ = CABLE_BAYS[0].dockZ
  const dockY = CABLE_BAYS[0].dockY
  const levelZ = 35.0
  if (z <= dockZ) return dockY
  if (z <= levelZ) {
    const f = (z - dockZ) / (levelZ - dockZ)
    return dockY - 0.14 * f * f
  }
  if (z <= CABLE_START_Z) {
    const u = (z - levelZ) / (CABLE_START_Z - levelZ)
    const entryY = dockY - 0.14
    const sag = Math.sin(u * Math.PI) * 1.45
    return entryY + (CABLE_START_Y - entryY) * Math.pow(u, 1.08) - sag
  }
  const extra = (z - CABLE_START_Z) / 56
  return CABLE_START_Y - extra * 15.5
}

export function cableCarState(s, now) {
  const round = s?.round || 1
  const dur = alpineIntroDuration(round)
  const startZ = round <= 1 ? CABLE_START_Z : CABLE_SHORT_START_Z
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
  // Smooth cubic ease-out deceleration into the open terminal docking berths
  const ease = 1 - Math.pow(1 - travelT, 2.75)
  const z = startZ + (dockZ - startZ) * ease
  const y = cableElevationAtZ(z)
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
const FOOT_CLEAR = 0.08 // Clears only the floor slab directly underfoot, never crates/railings/sills

function rampYAt(r, x, z) {
  const halfW = r.w / 2
  const halfD = r.d / 2 + 0.18
  if (Math.abs(x - r.x) > halfW || Math.abs(z - r.z) > halfD) return null
  const coord = r.axis === 'z' ? z : x
  const t = Math.max(0, Math.min(1, (coord - r.lowEnd) / (r.highEnd - r.lowEnd)))
  return r.yLow + (r.yHigh - r.yLow) * t
}

export function alpineFloorAt(x, z, curY = 0, maxStepUp = STEP_UP) {
  let bestY = -Infinity
  let bestInfo = null
  const ceiling = curY + maxStepUp + 0.16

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
  const bodyLow = y + FOOT_CLEAR
  const bodyHigh = y + (crouch ? CROUCH_H : PLAYER_H)
  for (let i = 0; i < alpine.solids.length; i++) {
    const b = alpine.solids[i]
    // Block jumping through panoramic glass windows (sills) or vaulting over safety railings into shafts/cliffs
    // while keeping bullet/LOS alpineRayBoxes at visual b.y1 so sightlines & fire work cleanly.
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
  // Enforce staircase side safety handrails & solid undersides matching rendered alpineStaircase 1:1
  for (let i = 0; i < alpine.ramps.length; i++) {
    const r = alpine.ramps[i]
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
      // Seal hollow stair underside on L1->L2 stairs and prevent clipping into low ramp undersides
      if (r.yLow >= 0 && t > 0.12 && bodyLow < ry - 0.05) return false
      if (bodyHigh > ry - 0.34 && bodyLow < ry - 0.02) return false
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
  for (let i = 0; i < alpine.ramps.length; i++) {
    const r = alpine.ramps[i]
    const minZ = Math.min(r.lowEnd, r.highEnd)
    const maxZ = Math.max(r.lowEnd, r.highEnd)
    if (z < minZ || z > maxZ || Math.abs(x - r.x) > r.w / 2 + PLAYER_R * 0.5) continue
    const t = Math.max(0, Math.min(1, (z - r.lowEnd) / (r.highEnd - r.lowEnd)))
    const underY = r.yLow + (r.yHigh - r.yLow) * t - 0.34
    if (underY >= head - 0.15 && underY < ceil) ceil = underY
  }
  return ceil
}

export function alpineCanStep(x, z, curY, crouch = false, maxStepUp = STEP_UP) {
  const floorHit = alpineFloorAt(x, z, curY, maxStepUp)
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

let cachedAlpineBombBoxes = null
function alpineBombBoxes() {
  if (!cachedAlpineBombBoxes) cachedAlpineBombBoxes = alpineRayBoxes()
  return cachedAlpineBombBoxes
}

export function nearAlpinePlantedBomb(p, s) {
  if (!p || !p.hp || p.inCableCar || !s || s.map !== alpine.id) return false
  if (isAlpineAttacker(s, p) || s.bomb?.state !== 'planted') return false
  if (Math.abs((p.y || 0) - (s.bomb.y || 0)) > 1.8) return false
  if (Math.hypot(p.x - s.bomb.x, p.z - s.bomb.z) > 3.8) return false
  return !segmentBlockedByBoxes(
    p.x,
    (p.y || 0) + 1.15,
    p.z,
    s.bomb.x,
    (s.bomb.y || 0) + 0.34,
    s.bomb.z,
    alpineBombBoxes()
  )
}

export function stepAlpineBomb(s, p, cmd, now, dt) {
  if (!s || s.map !== alpine.id || !s.bomb || !p || !p.hp || p.inCableCar) return false
  const bomb = s.bomb
  const atk = isAlpineAttacker(s, p)
  const support = alpineFloorAt(p.x, p.z, p.y || 0)
  const floorY = support ? support.y : ALPINE_Y_LOW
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
    const site = nearAlpineBombSite(p, s)
    if (site && cmd.interact) {
      if (bomb.planterId && bomb.planterId !== p.id) return false
      const prevProg = bomb.planterId === p.id ? bomb.plantProgress || 0 : 0
      bomb.planterId = p.id
      bomb.siteId = site.id
      if (prevProg < 0.74) {
        const spot = placeBombInFront(p, site, (x, z) => alpineOpen(x, z, site.y, true), site.y)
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
      bomb.plantProgress = Math.min(1, prevProg + (dt * 1000) / ALPINE_BOMB_PLANT_MS)
      if (bomb.plantProgress >= 1) {
        bomb.state = 'planted'
        bomb.siteId = site.id
        bomb.y = site.y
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
      bomb.siteId = null
    }
  }

  if (!atk && bomb.state === 'planted') {
    if (nearAlpinePlantedBomb(p, s) && cmd.interact) {
      if (bomb.defuserId && bomb.defuserId !== p.id) return false
      bomb.defuserId = p.id
      p.crouch = true
      p.reloadAt = 0
      p.trigger = false
      p.y = floorY
      p.vy = 0
      p.vx = 0
      p.vz = 0
      bomb.defuseProgress = Math.min(1, (bomb.defuseProgress || 0) + (dt * 1000) / ALPINE_BOMB_DEFUSE_MS)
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

  const prevX = p.x
  const prevY = p.y || 0
  const prevZ = p.z
  const prevSupport = alpineFloorAt(prevX, prevZ, prevY, 0.25)
  const wasGrounded = prevSupport != null && prevY <= prevSupport.y + 0.14 && (p.vy || 0) <= 0.15

  // Keep player crouched if standing up would clip head into an overhead slab or stair underside
  // (walk() sets p.crouch = !!cmd.crouch before calling moveAlpine, so test standing clearance directly)
  if (!p.crouch && !alpineOpen(p.x, p.z, prevY, false) && alpineOpen(p.x, p.z, prevY, true)) {
    p.crouch = true
  }

  const stepAllowance = wasGrounded ? STEP_UP : 0.14
  if (alpineCanStep(p.x + dx, p.z, prevY, p.crouch, stepAllowance)) p.x += dx
  if (alpineCanStep(p.x, p.z + dz, prevY, p.crouch, stepAllowance)) p.z += dz

  const support = alpineFloorAt(p.x, p.z, prevY, stepAllowance)
  const floorY = support ? support.y : prevSupport ? prevSupport.y : ALPINE_Y_LOW
  const drop = prevY - floorY
  // Stay firmly grounded while walking smoothly down staircases (drop <= 0.45m/tick) instead of bouncing airborne
  const grounded =
    support != null &&
    (p.vy || 0) <= 0.15 &&
    (prevY <= floorY + 0.14 || (wasGrounded && drop > 0 && drop <= 0.45))

  if (cmd.jump && grounded && !p.crouch) {
    p.y = Math.max(prevY, floorY)
    p.vy = 5.35
  } else if (grounded && support) {
    // Stick smoothly to descending/ascending staircases without bouncing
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
  const landSupport = p.vy <= 0 ? alpineFloorAt(p.x, p.z, prevY, 0.16) : null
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
export function alpineRayBoxes() {
  const boxes = alpine.solids.map((b) => [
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
  // Add ground bedrock floor below Maintenance Level (y = -3.6) and solid stair stringer wedges (stepped boxes)
  boxes.push([-36, -6, -34, 36, ALPINE_Y_LOW, 36, 'concrete'])
  for (const r of alpine.ramps) {
    // 5 stepped sub-boxes approximate each concrete/steel staircase underside for realistic LOS blocking
    const steps = 5
    const rampSurf = r.surface === 'grate' || r.surface === 'steel' ? 'metal' : 'concrete'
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
