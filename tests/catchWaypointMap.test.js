import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import { createRenderer, computed, ref, watch, nextTick } from 'vue'
import { filterMapCatches } from '../src/utils/catchMap.js'

const { descriptor } = parse(
  readFileSync(new URL('../src/components/maps/CatchWaypointMap.vue', import.meta.url), 'utf8'),
)
const source = compileScript(descriptor, { id: 'waypoints-test' })
  .content.replace(/^import .* from .*$/gm, '')
  .replace('export default', 'return')
const renderer = createRenderer({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  insert() {},
  remove() {},
  setText() {},
  setElementText() {},
  patchProp() {},
  parentNode: () => null,
  nextSibling: () => null,
})
test('shared waypoint filters update map points and export criteria without refetching', async (t) => {
  const catches = [
    { id: 1, species_id: 3, species_name: 'Bass', lake_id: 2, date: '2026-11-01' },
    { id: 2, species_id: 4, species_name: 'Pike', lake_id: 2, date: '2026-11-01' },
    { id: 3, species_id: 3, species_name: 'Bass', lake_id: 5, date: '2026-11-01' },
    { id: 4, species_id: 3, species_name: 'Bass', lake_id: 2, date: '2026-10-31' },
  ]
  let calls = 0
  const component = new Function(
    'computed',
    'nextTick',
    'ref',
    'watch',
    'getLakeCatchLocations',
    'lakeCoordinates',
    'getLakes',
    'filterMapCatches',
    'CatchLocationExport',
    'LocationMap',
    'AppButton',
    'AppSelect',
    'SearchSelect',
    'DataCardList',
    'CollapsibleFilters',
    source,
  )(
    computed,
    nextTick,
    ref,
    watch,
    async (id) => {
      calls++
      assert.equal(id, undefined)
      return catches
    },
    (lake) => lake?.latitude == null ? null : [lake.longitude, lake.latitude],
    async () => [{ id: 2, name: 'Lake', latitude: 47, longitude: -95 }, { id: 5, name: 'No coordinates' }],
    filterMapCatches,
    {},
    {},
    {},
    {},
    {},
    {},
    {},
  )
  let state
  const setup = component.setup
  component.setup = (props, context) => {
    state = setup(props, context)
    return state
  }
  component.render = () => null
  const app = renderer.createApp(component, { token: 'session', username: 'angler', waypoints: [
    { id: 1, name: 'Reef', notes: 'Deep water', linked_catch_id: 1 },
    { id: 2, name: 'Ramp', notes: 'North' },
  ] })
  app.mount({})
  t.after(() => app.unmount())
  await new Promise((resolve) => setImmediate(resolve))
  let opened
  state.locationMap.value = { openLinkedCatch: point => { opened = point } }
  await state.applyLinkedCatch({ id: 5, lake_id: 2, species_id: 3, species: { name: 'Bass' }, date: '2026-11-01' }, { latitude: 42, longitude: -93, waypoint_id: 12 }, 'Reef')
  assert.equal(state.catches.value.at(-1).waypoint_id, 12)
  assert.equal(opened.species_name, 'Bass')
  assert.equal(opened.waypoint_name, 'Reef')
  state.catches.value = catches
  state.select([2])
  state.species.value = '3'
  state.lakeId.value = '2'
  state.from.value = state.to.value = '2026-11-01'
  await nextTick()
  assert.deepEqual(
    state.filtered.value.map((fish) => fish.id),
    [1],
  )
  assert.deepEqual(state.exportFilters.value, {
    species_id: '3',
    lake_id: '2',
    from: '2026-11-01',
    to: '2026-11-01',
  })
  assert.equal(state.selected.value, null)
  assert.equal(calls, 1)
  assert.deepEqual(state.mapWaypoints.value.map(point => point.id), [2])
  assert.equal(state.shownWaypoints.value.length, 2)
  assert.deepEqual(state.lakeFocus.value, [-95, 47])
  state.lakeId.value = '5'
  await nextTick()
  assert.equal(state.lakeFocus.value, null)
  assert.equal(state.selectedLake.value.name, 'No coordinates')
  state.lakeId.value = '2'
  state.pointType.value = 'waypoints'
  state.waypointSearch.value = 'deep'
  await nextTick()
  assert.equal(state.shownCatches.value.length, 0)
  assert.deepEqual(state.shownWaypoints.value.map((point) => point.id), [1])
  state.pointType.value = 'catches'
  await nextTick()
  assert.equal(state.shownWaypoints.value.length, 0)
  state.resetFilters()
  await nextTick()
  assert.equal(state.shownWaypoints.value.length, 2)
  state.to.value = '2026-11-01'
  state.from.value = '2026-11-02'
  await nextTick()
  assert.equal(state.invalidRange.value, true)
  assert.deepEqual(state.filtered.value, [])
  state.resetFilters()
  await nextTick()
  assert.equal(state.filtered.value.length, 4)
  assert.equal(calls, 1)
})
