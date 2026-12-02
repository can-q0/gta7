import { newPlaces } from '../src/city-layout.js'

export const clubPlaces = [
  {
    id: 'floor',
    name: 'Dance floor',
    category: 'Dance',
    icon: 'music',
    color: '#ff82b4',
    x: 0,
    z: 3.9,
    arrival: [0, 4.2, 0]
  },
  {
    id: 'dj',
    name: 'DJ booth',
    category: 'Music & lights',
    icon: 'levels',
    color: '#b29aff',
    x: 0,
    z: -7.85,
    arrival: [0, -6.9, 0]
  },
  {
    id: 'bar',
    name: 'Eclipse bar',
    category: 'Drinks',
    icon: 'glass',
    color: '#ffc274',
    x: -10.45,
    z: 1.5,
    arrival: [-9.3, 1.5, Math.PI / 2]
  },
  {
    id: 'table',
    name: 'Blackjack lounge',
    category: 'Table games',
    icon: 'spade',
    color: '#9cf5d1',
    x: 10.05,
    z: -0.7,
    arrival: [9.0, 0.25, -1.9]
  },
  {
    id: 'exit',
    name: 'Street exit',
    category: 'Neon Mile',
    icon: 'door',
    color: '#9cbafb',
    x: 0,
    z: 11.8,
    arrival: [0, 10.7, Math.PI]
  }
]

export const streetPlaces = [
  ...newPlaces,
  {
    id: 'club',
    name: 'Club Eclipse',
    category: 'Nightclub entrance',
    icon: 'door',
    color: '#ff82b4',
    x: -11.55,
    z: 4,
    arrival: [-10.25, 4, Math.PI / 2]
  },
  {
    id: 'car',
    name: 'Comet GT',
    category: 'Drive',
    icon: 'car',
    color: '#ffc274',
    x: -5.1,
    z: 1,
    arrival: [-6.85, 1, -Math.PI / 2]
  },
  {
    id: 'police',
    name: 'Police patrol',
    category: 'Officer Vega',
    icon: 'shield',
    color: '#8bb8ff',
    x: -8.73,
    z: 0,
    arrival: [-9.85, 0.95, -1.19]
  },
  {
    id: 'dispatch',
    name: 'Night dispatch',
    category: 'Courier work',
    icon: 'parcel',
    color: '#9cf5d1',
    x: 10.4,
    z: -7.5,
    arrival: [9.2, -7.5, -Math.PI / 2]
  }
]

export const loadout = [
  { id: 'none', name: 'Holstered', icon: 'hand', color: '#d4d0c8', detail: 'Free hands', cost: 0 },
  {
    id: 'pulse',
    name: 'Pulse Sidearm',
    icon: 'pulse',
    color: '#82f0d6',
    detail: 'Pistol · Single shot',
    cost: 12,
    delay: 0.31,
    speed: 81
  },
  {
    id: 'ion',
    name: 'Ion Repeater',
    icon: 'ion',
    color: '#ffc179',
    detail: 'Compact automatic · Hold to fire',
    cost: 5,
    delay: 0.115,
    speed: 71
  },
  {
    id: 'nova',
    name: 'Nova Scattergun',
    icon: 'nova',
    color: '#e9a3fc',
    detail: 'Scattergun · Short-range spread',
    cost: 30,
    delay: 0.66,
    speed: 52
  }
]
export const stations = [
  { x: 83, z: 108 },
  { x: 1662, z: 306 },
  { x: -1283, z: 1166 }
]
