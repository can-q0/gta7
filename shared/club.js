// The nightclub cast is also used by the room to resolve social actions.
const guests = [
  ['Indigo', -2.4, 2, 'I’ve got the two-step. Show me what comes after it?'],
  ['Ari', 2.55, 1.1, 'Hold on. Is that the bass line from Chrome Mirage?'],
  ['Nova', -4.65, 3.55, 'There’s room on this side. Come on in.'],
  ['Luca', 4.7, 3.9, 'I told my ride one more song. That was three tracks ago.'],
  ['Mo', -5.72, -0.2, 'I count the snare. My feet can sort out the rest.'],
  ['Kit', -3.26, -1.7, 'Try the shuffle here. This patch of floor is smooth.'],
  ['Nia', -0.68, -0.72, 'When that mirror ball catches the pink light, look up.'],
  ['Jules', 1.57, -2.2, 'I practiced this in my kitchen. Bigger audience tonight.'],
  ['Zee', 4.28, -1.15, 'See the beams crossing? Lux has something lined up.'],
  ['Pax', 6.11, -2.85, 'I can feel that kick through the soles of my shoes.'],
  ['Rae', -6.86, -3.75, 'Front left. Same spot every Friday.'],
  ['Milo', -4.5, -4.87, 'Missed a step. If we both do it, it’s choreography.'],
  ['Sol', -2.2, -4.36, 'Lux can see us from here. Hands up on four?'],
  ['Imani', 0.09, -4.68, 'Take the lead. I want to see if I can follow by ear.'],
  ['Azra', 2.6, -4.95, 'Redline always gets me back out here.'],
  ['Remi', 5.22, -5.37, 'My soda’s going flat. It can wait another chorus.'],
  ['Val', -5.8, 5.55, 'First night here? Come dance with me.'],
  ['Isa', 6.9, 5.85, 'I came out for a hand of cards and got as far as this song.'],
  ['Tess', -8.43, -0.8, 'I can order from Mica without losing sight of the booth.'],
  ['Ro', 8.39, -4.2, 'You can hear Vera dealing between the tracks over here.'],
  ['Jo', -9, 5.85, 'Catching my breath. All right, maybe one more.'],
  ['Mars', 8.05, 7.65, 'From back here you can see the whole floor lift its hands.'],
  ['Nico', -2.3, 7.48, 'I’m waiting for that snare roll. You’ll know it.'],
  ['Cleo', 3.98, 8.63, 'I had my jacket on. Then Lux put this on.']
]

const floorTips = [
  'Try changing moves halfway through a duet. Your partner will pick it up.',
  'Talk to Lux at the front of the booth. Ask for a drop and watch the back of the room.',
  'Stay on the dance floor for thirty-two beats and the crowd will tip you.'
]

export const clubCast = [
  {
    id: 51, name: 'Lux', role: 'dj', x: 0, y: 0.86, z: -9.94, scale: 1.08, anim: 'dj',
    counter: [0, -7.05], greeting: 'Give me the word and I’ll drop the bass on the downbeat.',
    tip: 'Count four with the snare. When the beams meet, put your hands up.'
  },
  {
    id: 43, name: 'Vera', role: 'dealer', x: 12.2, z: -1.65, turn: -1.12, anim: 'deal',
    counter: [9.3, -0.7], greeting: 'There’s a seat for you. Dealer stands on seventeen.',
    tip: 'A natural pays three to two. If my hand totals seventeen, I stand.'
  },
  {
    id: 36, name: 'Mica', role: 'bar', x: -12.08, z: 1.52, turn: Math.PI / 2, anim: 'deal',
    counter: [-9.5, 1.52], greeting: 'Citrus soda for the road, midnight fizz for the dance floor.',
    tip: 'Citrus soda puts a spring in your step. Midnight fizz doubles your dance tips for a minute.'
  },
  ...guests.map(([name, x, z, greeting], i) => ({
    id: i + 1, name, role: 'guest', x, z, greeting, tip: floorTips[i % 3], anim: i < 18 ? 'dance' : 'idle'
  }))
]

export const clubReach = 2.35
export const guestRoam = 3
export const fiveDuration = 2.2
export const onDanceFloor = (x, z) => Math.abs(x) < 7.85 && z > -7.55 && z < 8.35

// Staff can hear someone at the public side of their counter or at their shoulder.
export function socialDistance(person, player, position = person) {
  const distance = Math.hypot(player.x - position.x, player.z - position.z)
  if (!person.counter) return distance
  const [x, z] = person.counter
  return Math.min(distance, 0.65 + Math.hypot(player.x - x, player.z - z))
}

export const nextDropBeat = (beat) => 4 * (Math.floor(beat / 4) + 2)

export function dropEnergy(beat, start) {
  if (start == null || beat < start - 4 || beat >= start + 8) return 0
  if (beat < start) return 0.55 * (1 - (start - beat) / 4)
  return 1 - (beat - start) / 8
}
