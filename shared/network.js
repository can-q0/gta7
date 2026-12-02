export const crewNames = ['Juno', 'Echo', 'Lux', 'Rio', 'Vega', 'Skye', 'Dex', 'Kestrel']
export const crewColors = ['#73ebdb', '#ff98c3', '#ffc67b', '#baa7ff', '#a8e578', '#83b9ff', '#ff957a', '#f3df79']
export const capacity = crewNames.length
export const protocol = 2
export const cloudOrigin = 'https://nightshift-after-hours.hotel-atlas-can.workers.dev'
export const siteOrigin = 'https://nightshift-after-hours.can-1234.chatgpt.site'
export const validCode = (code) => typeof code === 'string' && /^[A-HJ-NP-Z2-9]{8}$/.test(code)

export function applyRoomUpdate(previous, message) {
  if (message.t === 'state') return message
  if (message.t !== 'patch' || !previous) return null
  const { changes, personal, events = [], ...world } = message
  let players = world.players || previous.players
  if (changes) {
    players = players.slice()
    for (const [index, fields] of changes) players[index] = { ...players[index], ...fields }
  }
  const self = { ...previous.self, ...players.find((p) => p.id === previous.self.id), ...personal }
  return { ...previous, ...world, t: 'state', players, self, events }
}
