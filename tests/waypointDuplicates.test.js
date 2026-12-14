import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyWaypointDuplicates } from '../src/utils/waypointDuplicates.js'

test('detects existing and within-file names regardless of case, spacing, or coordinates', () => {
  const existing = [{ name: '  REEF ' }]
  const incoming = [
    { name: 'Reef', latitude: 1 },
    { name: 'Ramp', latitude: 1 },
    { name: ' ramp ', latitude: 2 },
    { name: 'Different', latitude: 1 },
  ]
  const result = classifyWaypointDuplicates(incoming, existing)
  assert.deepEqual(result.map((item) => item.duplicate), [true, false, true, false])
  assert.deepEqual(result.filter((item) => !item.duplicate).map((item) => item.point.name), ['Ramp', 'Different'])
  assert.deepEqual(result.map((item) => item.point), incoming)
})

test('normalizes equivalent Unicode names without modifying imported points', () => {
  const point = { name: 'Cafe\u0301' }
  const [result] = classifyWaypointDuplicates([point], [{ name: 'Café' }])
  assert.equal(result.duplicate, true)
  assert.equal(result.point, point)
})
