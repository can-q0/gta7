export const capacity = 4
export const protocol = 1
export const cloudOrigin = 'https://nightshift-after-hours.hotel-atlas-can.workers.dev'
export const siteOrigin = 'https://nightshift-after-hours.can-1234.chatgpt.site'
export const validCode = (code) => typeof code === 'string' && /^[A-HJ-NP-Z2-9]{8}$/.test(code)
export const crewNames = ['Juno', 'Echo', 'Lux', 'Rio']
export const crewColors = ['#73ebdb', '#ff98c3', '#ffc67b', '#baa7ff']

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
