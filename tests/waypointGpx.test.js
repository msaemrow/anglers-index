import { test } from 'node:test'
import assert from 'node:assert/strict'
import { waypointGpx } from '../src/utils/waypointGpx.js'

test('exports every saved waypoint with escaped text, valid decimal coordinates and duplicates', () => {
  const xml = waypointGpx([
    { name: 'Reef & <bay>', notes: 'Fish "here"', latitude: 42.123456789123, longitude: 180 },
    { name: 'Second', notes: '', latitude: 42.123456789123, longitude: 180 },
  ])
  assert.match(xml, /<gpx version="1\.1"/)
  assert.match(xml, /lat="42\.123456789123\d*" lon="-180"/)
  assert.match(xml, /Reef &amp; &lt;bay&gt;/)
  assert.match(xml, /Fish &quot;here&quot;/)
  assert.equal((xml.match(/<wpt /g) || []).length, 2)
  assert.throws(() => waypointGpx([{ latitude: 91, longitude: 0 }]), /invalid coordinates/)
})
