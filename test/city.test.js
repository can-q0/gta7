import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WORLD_SIZE,
  EDGE,
  CELL_SIZE,
  CELL_COUNT,
  cellIndex,
  coastX,
  beachX,
  isWater,
  nearbyRoad,
  makeCell,
  roadRoute,
  newPlaces,
  barrierClear,
} from '../src/city-layout.js'

test('the city spans four kilometres in both directions and the beach follows the eastern shoreline', () => {
  assert.equal(WORLD_SIZE, 4000)
  assert.equal(EDGE, 2000)
  assert.equal(CELL_COUNT * CELL_SIZE, WORLD_SIZE)
  assert.equal(cellIndex(-EDGE), 0)
  assert.equal(cellIndex(EDGE), CELL_COUNT - 1)
  for (const p of [
    [-EDGE, -620],
    [0, -EDGE],
    [0, EDGE],
  ])
    assert.ok(nearbyRoad(...p))
  for (let z = -EDGE; z <= EDGE; z += CELL_SIZE) {
    assert.ok(beachX(z) < coastX(z) && coastX(z) < EDGE)
    assert.ok(!isWater(coastX(z) - 1, z))
    assert.ok(isWater(EDGE, z))
  }
})

test('every marked driving destination connects to downtown on the actual road network', () => {
  const start = { x: -5.1, z: 1 }
  for (const place of newPlaces) {
    const [x, z] = place.parking
    const path = roadRoute(start, { x, z })
    assert.deepEqual(path[0], start)
    assert.deepEqual(path.at(-1), { x, z })
    let length = 0
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      const segmentLength = Math.hypot(a.x - b.x, a.z - b.z)
      length += segmentLength
      if (i === 1 || i === path.length - 1) continue
      const samples = Math.max(1, Math.ceil(segmentLength / 5))
      for (let j = 0; j <= samples; j++) {
        const t = j / samples
        assert.ok(nearbyRoad(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t), place.name)
      }
    }
    if (place.id === 'beach') assert.ok(length > 1800 && length < 2500)
    if (place.id === 'port') assert.ok(length > 2000 && length < 3000)
    assert.ok(barrierClear(x, z, 1.06))
    assert.ok(!isWater(x, z))
  }
})

test('freeway dividers block crossings between junctions while leaving lanes and junctions open', () => {
  assert.equal(nearbyRoad(260, -171).kind, 'highway')
  assert.equal(barrierClear(260, -180, 1), false)
  assert.equal(barrierClear(260, -196.4, 1), false)
  assert.equal(barrierClear(260, -171, 1), true)
  assert.equal(barrierClear(0, -180, 1), true)
})

test('streamed lots reproduce their collision bounds on revisits and leave roads clear', () => {
  let count = 0
  for (let x = 0; x < CELL_COUNT; x++)
    for (let z = 0; z < CELL_COUNT; z++) {
      const cell = makeCell(x, z)
      assert.deepEqual(cell, makeCell(x, z))
      assert.equal(cell.buildings.length, cell.boxes.length)
      for (const [i, b] of cell.buildings.entries()) {
        count++
        assert.deepEqual(cell.boxes[i], { x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2 })
        assert.equal(nearbyRoad(b.x, b.z, Math.hypot(b.w, b.d) / 2), null)
        assert.ok(b.x < beachX(b.z))
      }
    }
  assert.ok(count > 1000)
})
