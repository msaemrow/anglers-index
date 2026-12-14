import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import { createRenderer, computed, reactive, ref, watch, onBeforeUnmount } from 'vue'

const { descriptor } = parse(readFileSync(new URL('../src/components/maps/WaypointEditor.vue', import.meta.url), 'utf8'))
const source = compileScript(descriptor, { id: 'waypoint-editor-test' }).content
  .replace(/^import .* from .*$/gm, '').replace('export default', 'return')
const renderer = createRenderer({ createElement: () => ({}), createText: () => ({}), createComment: () => ({}), insert() {}, remove() {}, setText() {}, setElementText() {}, patchProp() {}, parentNode: () => null, nextSibling: () => null })

test('waypoint editor offers only unlinked catches and saves the selected link', async (t) => {
  const calls = []
  const confirmations = []
  const component = new Function('computed', 'reactive', 'ref', 'watch', 'onBeforeUnmount', 'AppButton', 'ConfirmDialog', 'SearchSelect', 'saveWaypoint', 'deleteWaypoint', 'getFishCatches', 'getLakeCatchLocations', 'window', source)(
    computed, reactive, ref, watch, onBeforeUnmount, {}, {}, {}, async (fields, token, signal) => { calls.push([fields, token, signal]); return { id: fields.id, name: fields.name, latitude: fields.latitude, longitude: fields.longitude } }, async () => {},
    async (userId, token) => { assert.equal(userId, 7); assert.equal(token, 'session'); return [{ id: 3, date: '2026-01-02', species: { name: 'Bass' }, lake: { name: 'Blue' } }, { id: 4, date: '2026-01-03', species: { name: 'Pike' } }] },
    async () => [{ id: 4 }],
    { confirm: text => { confirmations.push(text); return true } },
  )
  let state, changes = 0, linked
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = () => null
  const app = renderer.createApp(component, { token: 'session', userId: 7, onChanged: () => changes++, onLinked: value => { linked = value } })
  app.mount({})
  t.after(() => app.unmount())
  state.dialog.value = { showModal() {}, close() {} }
  state.open({ id: 9, name: 'Reef', notes: '', latitude: 44, longitude: -93 })
  await state.loadCatches()
  assert.equal(state.catchOptions.value.length, 1)
  assert.match(state.catchOptions.value[0].label, /Bass.*Blue/)
  assert.equal(state.catchOptions.value[0].value, 3)
  state.catchId.value = 3
  state.form.name = 'Reef updated'
  await state.submit()
  assert.equal(confirmations.length, 0)
  assert.equal(calls[0][0].catch_id, 3)
  assert.equal(calls[0][0].id, 9)
  assert.equal(calls[0][0].name, 'Reef updated')
  assert.equal(calls[0][0].replace_existing, undefined)
  assert.equal(calls[0][1], 'session')
  assert.equal(changes, 0)
  assert.equal(linked.waypointId, 9)
  assert.equal(linked.catch.id, 3)
  assert.equal(linked.location.latitude, 44)
})

test('waypoint deletion shows the app confirmation and warns again if a catch was linked concurrently', async (t) => {
  const calls = []
  const component = new Function('computed', 'reactive', 'ref', 'watch', 'onBeforeUnmount', 'AppButton', 'ConfirmDialog', 'SearchSelect', 'saveWaypoint', 'deleteWaypoint', 'getFishCatches', 'getLakeCatchLocations', 'window', source)(
    computed, reactive, ref, watch, onBeforeUnmount, {}, {}, {}, async () => {},
    async (id, token, signal, confirmLinked) => {
      calls.push(confirmLinked)
      if (!confirmLinked) { const error = new Error('Linked catch'); error.status = 409; throw error }
    },
    async () => [], async () => [], {},
  )
  let state, changes = 0
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = () => null
  const app = renderer.createApp(component, { token: 'session', userId: 7, onChanged: () => changes++ })
  app.mount({})
  t.after(() => app.unmount())
  state.dialog.value = { showModal() {}, close() {} }
  state.open({ id: 9, name: 'Reef', latitude: 44, longitude: -93 })
  state.remove()
  assert.equal(state.deleteConfirmation.value, true)
  assert.equal(state.deleteLinked.value, false)
  await state.confirmRemove()
  assert.equal(state.deleteConfirmation.value, true)
  assert.equal(state.deleteLinked.value, true)
  assert.equal(changes, 0)
  await state.confirmRemove()
  assert.deepEqual(calls, [false, true])
  assert.equal(state.deleteConfirmation.value, false)
  assert.equal(changes, 1)
})

test('a catch linked elsewhere after loading is not replaced silently', async (t) => {
  let calls = 0
  const component = new Function('computed', 'reactive', 'ref', 'watch', 'onBeforeUnmount', 'AppButton', 'ConfirmDialog', 'SearchSelect', 'saveWaypoint', 'deleteWaypoint', 'getFishCatches', 'getLakeCatchLocations', 'window', source)(
    computed, reactive, ref, watch, onBeforeUnmount, {}, {}, {},
    async fields => { calls++; assert.equal(fields.replace_existing, undefined); const error = new Error('This catch already has a GPS location. Confirm replacing it.'); error.status = 409; throw error },
    async () => {}, async () => [{ id: 3, date: '2026-01-02' }], async () => [], {},
  )
  let state
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = () => null
  const app = renderer.createApp(component, { token: 'session', userId: 7 })
  app.mount({})
  t.after(() => app.unmount())
  state.dialog.value = { showModal() {}, close() {} }
  state.open({ id: 9, name: 'Reef', latitude: 44, longitude: -93 })
  await state.loadCatches()
  state.catchId.value = 3
  await state.submit()
  assert.equal(calls, 1)
  assert.match(state.error.value, /now has a linked waypoint/)
  assert.equal(state.showCatches.value, false)
})
