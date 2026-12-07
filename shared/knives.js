// Shared melee knife catalog, distinct blade designs, bespoke skins, and authoritative melee stats.
// Used identically across simulation, MatchHub persistence, ArenaRoom sync, 3D models, and UI.

export const KNIFE_SLOT = 2
export const KNIFE_GUN_INDEX = 9
export const DEFAULT_KNIFE_ID = 'tactical'

export const KNIFE_RARITIES = Object.freeze({
  standard: Object.freeze({ id: 'standard', label: 'STANDARD', color: '#aebbc0', glow: '#93a6ad' }),
  tactical: Object.freeze({ id: 'tactical', label: 'TACTICAL', color: '#6fd8c6', glow: '#4fd1bc' }),
  classified: Object.freeze({ id: 'classified', label: 'CLASSIFIED', color: '#78b8ff', glow: '#539dff' }),
  covert: Object.freeze({ id: 'covert', label: 'COVERT', color: '#ff6f91', glow: '#ff4d79' }),
  mythic: Object.freeze({ id: 'mythic', label: 'MYTHIC', color: '#ffd166', glow: '#ffb732' })
})

export const KNIFE_STATS = Object.freeze({
  slashDamage: 52,
  slashHeadDamage: 68,
  slashBackDamage: 85,
  heavyDamage: 72,
  heavyHeadDamage: 100,
  heavyBackDamage: 150,
  slashDelay: 420,
  heavyDelay: 760,
  slashRange: 2.35,
  heavyRange: 2.55,
  pace: 1.22,
  drawMs: 260
})

export const KNIVES = Object.freeze([
  Object.freeze({
    id: 'tactical',
    name: 'K-09 Field Knife',
    shortName: 'K-09 Field',
    design: 'Drop-Point Combat',
    skin: 'Parkerized Steel',
    rarity: 'standard',
    isDefault: true,
    gripStyle: 'standard',
    inspectStyle: 'tactical',
    tagline: 'Standard-issue full-tang combat blade with matte parkerized steel and ribbed G10 grip.',
    swatch: ['#59656c', '#2e3438', '#c6a267'],
    accent: '#9eb2ba'
  }),
  Object.freeze({
    id: 'karambit_fade',
    name: 'Karambit · Solar Fade',
    shortName: 'Solar Fade',
    design: 'Karambit Claw',
    skin: 'Prismatic Fade',
    rarity: 'mythic',
    isDefault: false,
    gripStyle: 'reverse',
    inspectStyle: 'karambit',
    tagline: 'Curved tiger-claw hawkbill with finger ring bathed in violet-to-gold mirror chrome fade.',
    swatch: ['#6d38e8', '#e63b8e', '#ffd452'],
    accent: '#ff8ec8'
  }),
  Object.freeze({
    id: 'butterfly_doppler',
    name: 'Balisong · Sapphire Doppler',
    shortName: 'Sapphire Balisong',
    design: 'Butterfly Balisong',
    skin: 'Sapphire Nebula',
    rarity: 'mythic',
    isDefault: false,
    gripStyle: 'butterfly',
    inspectStyle: 'butterfly',
    tagline: 'Twin-channel skeletonized butterfly knife swirled in deep cobalt and electric sapphire.',
    swatch: ['#0a163d', '#1f5eff', '#7be8ff'],
    accent: '#6ac4ff'
  }),
  Object.freeze({
    id: 'm9_crimson',
    name: 'M9 Bayonet · Crimson Web',
    shortName: 'Crimson Bayonet',
    design: 'M9 Sawback Bayonet',
    skin: 'Crimson Web',
    rarity: 'covert',
    isDefault: false,
    gripStyle: 'standard',
    inspectStyle: 'heavy',
    tagline: 'Heavy sawback military bayonet coated in anodized blood crimson with obsidian web etchings.',
    swatch: ['#b81624', '#5c0c14', '#17191c'],
    accent: '#ff5c6c'
  }),
  Object.freeze({
    id: 'kunai_neon',
    name: 'Cyber Kunai · Voltage',
    shortName: 'Voltage Kunai',
    design: 'Tactical Kunai',
    skin: 'Neon Plasma',
    rarity: 'covert',
    isDefault: false,
    gripStyle: 'kunai',
    inspectStyle: 'kunai',
    tagline: 'Balanced double-edged stealth kunai with spinning pommel ring and glowing cyan-magenta conduits.',
    swatch: ['#161e29', '#2cf5ff', '#ff3bb8'],
    accent: '#42f5ff'
  }),
  Object.freeze({
    id: 'tanto_damascus',
    name: 'Tanto · Gold Damascus',
    shortName: 'Gold Damascus',
    design: 'Neo-Tanto',
    skin: 'Forged Gold Damascus',
    rarity: 'mythic',
    isDefault: false,
    gripStyle: 'standard',
    inspectStyle: 'tanto',
    tagline: 'Chisel-point tactical tanto forged from layered obsidian steel and 24k gold Damascus waves.',
    swatch: ['#24272d', '#e5b84b', '#8f242c'],
    accent: '#f5cb69'
  }),
  Object.freeze({
    id: 'skeleton_glacier',
    name: 'Skeleton · Arctic Prism',
    shortName: 'Arctic Skeleton',
    design: 'CNC Skeleton Blade',
    skin: 'Glacial Facet',
    rarity: 'classified',
    isDefault: false,
    gripStyle: 'kunai',
    inspectStyle: 'karambit',
    tagline: 'One-piece CNC-milled stealth tang with ring cutout and shimmering crystalline ice facets.',
    swatch: ['#3c8ec9', '#9ae9ff', '#eefbff'],
    accent: '#90e8ff'
  }),
  Object.freeze({
    id: 'kukri_magma',
    name: 'Kukri · Obsidian Magma',
    shortName: 'Magma Kukri',
    design: 'Heavy Kukri',
    skin: 'Volcanic Ember',
    rarity: 'covert',
    isDefault: false,
    gripStyle: 'standard',
    inspectStyle: 'heavy',
    tagline: 'Forward-swept armored chopping kukri split by incandescent molten magma fissures.',
    swatch: ['#1e181b', '#ff6418', '#ffe47a'],
    accent: '#ff8a42'
  }),
  Object.freeze({
    id: 'stiletto_emerald',
    name: 'Stiletto · Emerald Viper',
    shortName: 'Emerald Stiletto',
    design: 'Italian Switchblade',
    skin: 'Gamma Emerald',
    rarity: 'classified',
    isDefault: false,
    gripStyle: 'standard',
    inspectStyle: 'stiletto',
    tagline: 'Needle-slim switchblade with gleaming gold S-guard bolsters and jewel-grade emerald chrome.',
    swatch: ['#073b24', '#1ed47b', '#e6c15c'],
    accent: '#49f2a1'
  })
])

export function knifeById(id) {
  return KNIVES.find((k) => k.id === id) || KNIVES[0]
}

export function sanitizeKnife(id) {
  return knifeById(id).id
}

export function knifeRarity(knifeOrId) {
  const k = typeof knifeOrId === 'string' ? knifeById(knifeOrId) : knifeOrId || KNIVES[0]
  return KNIFE_RARITIES[k.rarity] || KNIFE_RARITIES.standard
}
