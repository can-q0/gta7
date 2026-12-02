import test from 'node:test'
import assert from 'node:assert/strict'
import { DirectionalLight } from 'three'
import { cityMinutes, solarUniforms, updateSun } from '../src/sunlight.js'

test('the clock, sunlight and window highlights share the same day across midnight', () => {
  const light = new DirectionalLight()
  const dawn = cityMinutes(0)
  const secondsUntil = (minute) => ((minute - dawn + 1440) % 1440) * 10
  updateSun(0, light)
  const morning = light.position.clone()
  assert.equal(dawn, 6 * 60 + 42)
  assert.ok(morning.x > 0 && morning.y > 0 && morning.y < 0.2)
  assert.equal(solarUniforms.daylight.value, 1)
  updateSun(secondsUntil(12 * 60), light)
  assert.ok(light.position.y > 0.8)
  assert.ok(light.position.equals(solarUniforms.sunDirection.value))
  const midnight = secondsUntil(0)
  updateSun(midnight, light)
  assert.equal(cityMinutes(midnight), 0)
  assert.ok(light.position.y < 0)
  assert.equal(solarUniforms.daylight.value, 0)
  assert.equal(light.intensity, 0)
  updateSun(1440 * 10, light)
  assert.equal(cityMinutes(1440 * 10), dawn)
  assert.ok(light.position.distanceTo(morning) < 1e-10)
})
