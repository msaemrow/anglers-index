import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import { createRenderer, computed, onBeforeUnmount, ref, watch, nextTick } from 'vue'

const { descriptor } = parse(readFileSync(new URL('../src/components/catches/CatchLocationEditor.vue', import.meta.url), 'utf8'))
const source = compileScript(descriptor, { id: 'catch-location-confirm-test' }).content
  .replace(/^import .* from .*$/gm, '').replace('export default', 'return')
const renderer = createRenderer({ createElement: () => ({}), createText: () => ({}), createComment: () => ({}), insert() {}, remove() {}, setText() {}, setElementText() {}, patchProp() {}, parentNode: () => null, nextSibling: () => null })

async function mount(t, saveCatchLocation) {
  const component = new Function('computed', 'ref', 'watch', 'onBeforeUnmount', 'LocationMap', 'CoordinatePicker', 'AppButton', 'ConfirmDialog', 'SearchSelect', 'getWaypoints', 'getCatchLocation', 'saveCatchLocation', 'linkCatchWaypoint', 'lakeCoordinates', 'manualLocation', source)(
    computed, ref, watch, onBeforeUnmount, {}, {}, {}, {}, {}, async () => [],
    async () => ({ latitude: 44, longitude: -93, source: 'manual', waypoint_id: 9 }),
    saveCatchLocation, async () => {}, () => null, () => null,
  )
  let state
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = () => null
  const app = renderer.createApp(component, { catchId: 17, token: 'session' })
  app.mount({})
  t.after(() => app.unmount())
  await nextTick()
  await nextTick()
  return state
}

test('location removal waits for confirmation and cancel preserves the location', async t => {
  let calls = 0
  const state = await mount(t, async (id, location, token) => { calls++; assert.equal(id, 17); assert.equal(location, null); assert.equal(token, 'session'); return null })
  state.requestLocationRemoval()
  assert.equal(state.confirmLocationRemoval.value, true)
  assert.equal(calls, 0)
  state.cancelLocationRemoval()
  assert.equal(state.confirmLocationRemoval.value, false)
  assert.equal(state.savedLocation.value.waypoint_id, 9)
  assert.equal(calls, 0)
  state.requestLocationRemoval()
  await state.save(true)
  assert.equal(calls, 1)
  assert.equal(state.confirmLocationRemoval.value, false)
  assert.equal(state.savedLocation.value, null)
})

test('a failed location removal keeps its confirmation and location', async t => {
  const state = await mount(t, async () => { throw new Error('Location removal failed') })
  state.requestLocationRemoval()
  await state.save(true)
  assert.equal(state.confirmLocationRemoval.value, true)
  assert.equal(state.error.value, 'Location removal failed')
  assert.equal(state.savedLocation.value.waypoint_id, 9)
})
