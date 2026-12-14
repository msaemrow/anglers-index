import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import { createRenderer, computed, onBeforeUnmount, ref, watch, nextTick } from 'vue'

const { descriptor } = parse(readFileSync(new URL('../src/views/FishCatchView.vue', import.meta.url), 'utf8'))
const source = compileScript(descriptor, { id: 'fish-photo-confirm-test' }).content
  .replace(/^import .* from .*$/gm, '').replace('export default', 'return')
const renderer = createRenderer({ createElement: () => ({}), createText: () => ({}), createComment: () => ({}), insert() {}, remove() {}, setText() {}, setElementText() {}, patchProp() {}, parentNode: () => null, nextSibling: () => null })

async function mount(t, removePhoto) {
  const route = { params: { id: '17' } }
  const names = ['computed', 'onBeforeUnmount', 'ref', 'watch', 'useRoute', 'useRouter', 'useSession', 'getFishCatch', 'saveCatchPhoto', 'removeCatchPhoto', 'getMasterAnglerCertificate', 'STATUS', 'LABELS', 'EVENTS', 'ArrowLeft', 'Download', 'MapPin', 'Clock', 'Pencil', 'CatchBadges', 'PageHeader', 'PageLayout', 'StatusMessage', 'AppNavbar', 'SignInPanel', 'ContentPanel', 'ConfirmDialog', 'AppButton', 'DetailList', 'FishCatchEditor', 'CatchLocationEditor', 'CatchPhoto', 'CatchPhotoPicker', 'MasterAnglerReviewControls']
  const session = { token: ref('session'), user: ref({ user_id: 7 }), signingIn: ref(false), signIn() {}, signOut() {}, sessionError: ref('') }
  const values = [computed, onBeforeUnmount, ref, watch, () => route, () => ({}), () => session, async () => ({ id: 17, user_id: 7, fish_image: 'photo.jpg' }), async () => {}, removePhoto, async () => {}, {}, {}, {}]
  while (values.length < names.length) values.push({})
  const component = new Function(...names, source)(...values)
  let state
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = () => null
  const app = renderer.createApp(component)
  app.mount({})
  t.after(() => app.unmount())
  await nextTick()
  await nextTick()
  return state
}

test('photo removal only occurs after confirmation and cancellation preserves the photo', async t => {
  let calls = 0
  const state = await mount(t, async (id, token) => { calls++; assert.equal(id, 17); assert.equal(token, 'session'); return { fish_image: '' } })
  state.requestPhotoRemoval()
  assert.equal(state.confirmPhotoRemoval.value, true)
  assert.equal(calls, 0)
  state.cancelPhotoRemoval()
  assert.equal(state.confirmPhotoRemoval.value, false)
  assert.equal(calls, 0)
  assert.equal(state.fish.value.fish_image, 'photo.jpg')
  state.requestPhotoRemoval()
  await state.updatePhoto(true)
  assert.equal(calls, 1)
  assert.equal(state.confirmPhotoRemoval.value, false)
  assert.equal(state.fish.value.fish_image, '')
})

test('a failed removal keeps the confirmation open and reports the error', async t => {
  const state = await mount(t, async () => { throw new Error('Photo removal failed') })
  state.requestPhotoRemoval()
  await state.updatePhoto(true)
  assert.equal(state.confirmPhotoRemoval.value, true)
  assert.equal(state.photoError.value, 'Photo removal failed')
  assert.equal(state.fish.value.fish_image, 'photo.jpg')
})
