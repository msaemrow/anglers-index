<script setup>
import { computed, reactive, ref, watch, onBeforeUnmount } from 'vue'
import AppButton from '@/components/ui/AppButton.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import SearchSelect from '@/components/ui/SearchSelect.vue'
import { getFishCatches } from '@/api/fishCatch'
import { getLakeCatchLocations } from '@/api/catchLocations'
import { saveWaypoint, deleteWaypoint } from '@/api/waypoints'

const props = defineProps({ token: { type: String, required: true }, userId: { type: [String, Number], required: true } })
const emit = defineEmits(['changed', 'linked'])
const dialog = ref(null)
const form = reactive({ id: null, name: '', notes: '', latitude: '', longitude: '', linked_catch_id: null })
const busy = ref(false)
const error = ref('')
const deleteConfirmation = ref(false)
const deleteLinked = ref(false)
const deleteError = ref('')
const catches = ref([])
const locatedIds = ref(new Set())
const catchId = ref('')
const catchLoading = ref(false)
const showCatches = ref(false)
const catchOptions = computed(() => catches.value.filter(fish => !locatedIds.value.has(Number(fish.id))).map(fish => ({
  value: fish.id,
  label: [fish.species?.name || 'Catch', fish.date || 'Date not recorded', fish.lake?.name, `#${fish.id}`].filter(Boolean).join(' · '),
})))
let controller
let catchController
function open(point = null) {
  Object.assign(form, { id: point?.id ?? null, name: point?.name ?? '', notes: point?.notes ?? '', latitude: point?.latitude ?? '', longitude: point?.longitude ?? '', linked_catch_id: point?.linked_catch_id ?? null })
  catchController?.abort()
  catches.value = []
  locatedIds.value = new Set()
  catchId.value = ''
  catchLoading.value = false
  showCatches.value = false
  deleteConfirmation.value = false
  error.value = ''
  dialog.value?.showModal()
}
defineExpose({ open })
function close() { if (!busy.value) { catchController?.abort(); dialog.value?.close() } }
watch(() => props.token, () => { controller?.abort(); catchController?.abort(); busy.value = false; deleteConfirmation.value = false; dialog.value?.close() })
onBeforeUnmount(() => { controller?.abort(); catchController?.abort() })
async function loadCatches() {
  catchController?.abort()
  const request = new AbortController()
  catchController = request
  showCatches.value = true
  catchLoading.value = true
  error.value = ''
  try {
    const [allCatches, located] = await Promise.all([
      getFishCatches(props.userId, props.token, request.signal),
      getLakeCatchLocations(null, props.token, request.signal),
    ])
    if (request.signal.aborted) return
    catches.value = allCatches
    locatedIds.value = new Set(located.map(fish => Number(fish.id)))
  } catch (failure) {
    if (!request.signal.aborted) { showCatches.value = false; error.value = failure.message }
  } finally { if (!request.signal.aborted) catchLoading.value = false }
}

async function submit() {
  const latitude = String(form.latitude).trim() === '' ? NaN : Number(form.latitude)
  const longitude = String(form.longitude).trim() === '' ? NaN : Number(form.longitude)
  if (!form.name.trim() || form.name.length > 200 || form.notes.length > 2000 || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    error.value = 'Enter a name and valid latitude (-90 to 90) and longitude (-180 to 180).'
    return
  }
  const id = form.id && catchId.value ? Number(catchId.value) : null
  if (id && !catchOptions.value.some(option => Number(option.value) === id)) {
    error.value = 'Choose a catch without a linked waypoint.'
    return
  }
  const fields = { ...form, latitude, longitude, ...(id ? { catch_id: id } : {}) }
  await run(async (signal) => {
    try { return await saveWaypoint(fields, props.token, signal) }
    catch (failure) {
      if (id && failure.status === 409 && failure.message.includes('already has a GPS location')) {
        catchId.value = ''
        showCatches.value = false
        throw new Error('That catch now has a linked waypoint. Reload the catch list to choose another.')
      }
      throw failure
    }
  }, id ? (waypoint) => emit('linked', {
    waypointId: form.id,
    waypointName: waypoint.name,
    waypoint,
    catch: catches.value.find(fish => Number(fish.id) === id),
    location: { latitude: waypoint.latitude, longitude: waypoint.longitude, waypoint_id: waypoint.id },
  }) : undefined)
}
function remove() {
  if (!form.id || busy.value) return
  deleteLinked.value = !!form.linked_catch_id
  deleteError.value = ''
  deleteConfirmation.value = true
}
async function confirmRemove() {
  if (!form.id || busy.value) return
  const request = new AbortController()
  controller = request
  busy.value = true
  deleteError.value = ''
  try {
    await deleteWaypoint(form.id, props.token, request.signal, deleteLinked.value)
    if (request.signal.aborted) return
    deleteConfirmation.value = false
    busy.value = false
    dialog.value?.close()
    emit('changed')
  } catch (failure) {
    if (request.signal.aborted) return
    if (failure.status === 409 && !deleteLinked.value) deleteLinked.value = true
    else deleteError.value = failure.message
  } finally { if (!request.signal.aborted) busy.value = false }
}

async function run(action, onSuccess) {
  if (busy.value) return
  const request = new AbortController()
  controller = request
  error.value = ''
  busy.value = true
  try {
    const result = await action(request.signal)
    if (request.signal.aborted) return
    busy.value = false
    dialog.value?.close()
    if (onSuccess) onSuccess(result)
    else emit('changed')
  } catch (failure) {
    if (!request.signal.aborted) error.value = failure.message
  } finally { if (!request.signal.aborted) busy.value = false }
}
</script>
<template>
  <dialog ref="dialog" aria-labelledby="waypoint-editor-title" @cancel.prevent="close">
    <form @submit.prevent="submit">
      <h2 id="waypoint-editor-title">{{ form.id ? 'Edit waypoint' : 'Add waypoint' }}</h2>
      <label>Name <input v-model="form.name" required maxlength="200" :disabled="busy" /></label>
      <div class="coordinates">
        <label>Latitude <input v-model="form.latitude" type="number" step="any" min="-90" max="90" required :disabled="busy" /></label>
        <label>Longitude <input v-model="form.longitude" type="number" step="any" min="-180" max="180" required :disabled="busy" /></label>
      </div>
      <label>Notes <textarea v-model="form.notes" maxlength="2000" rows="4" :disabled="busy" /></label>
      <section v-if="form.id" class="catch-link" aria-label="Linked catch">
        <p v-if="form.linked_catch_id">Linked to catch #{{ form.linked_catch_id }}.</p>
        <template v-else>
          <AppButton v-if="!showCatches" variant="secondary" :disabled="busy || catchLoading" @click="loadCatches">Link a catch</AppButton>
          <template v-else>
            <p v-if="catchLoading" role="status">Loading your catches…</p>
            <template v-else>
              <SearchSelect v-model="catchId" label="Catch" :options="catchOptions" placeholder="Search your catches" :disabled="busy" />
              <p v-if="!catchOptions.length" class="hint">No catches without a linked waypoint are available.</p>
              <p v-if="catchId" class="hint">The selected catch will be linked when you save.</p>
            </template>
          </template>
        </template>
      </section>
      <p v-if="error" class="error-message" role="alert">{{ error }}</p>
      <div class="actions">
        <AppButton v-if="form.id" variant="danger" :disabled="busy" @click="remove">Delete</AppButton>
        <AppButton variant="secondary" :disabled="busy" @click="close">Cancel</AppButton>
        <AppButton type="submit" :disabled="busy">{{ busy ? 'Saving…' : 'Save' }}</AppButton>
      </div>
    </form>
  </dialog>
  <ConfirmDialog
    v-if="deleteConfirmation"
    title="Delete waypoint?"
    :message="`Delete “${form.name}”?${deleteLinked ? ' This will also remove the GPS location from its linked catch.' : ''} This cannot be undone.`"
    :busy="busy"
    :error="deleteError"
    @confirm="confirmRemove"
    @cancel="deleteConfirmation = false"
  />
</template>
<style scoped>
dialog { width: min(560px, calc(100% - 32px)); max-height: 90dvh; padding: 24px; border: 1px solid var(--border); border-radius: 10px; color: var(--navy); }
dialog::backdrop { background: #0008; }
form, label { display: grid; gap: 8px; }
form { gap: 16px; }
input, textarea { width: 100%; box-sizing: border-box; padding: 9px; border: 1px solid var(--border); border-radius: var(--radius-control); font: inherit; }
.coordinates { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
.catch-link { display: grid; gap: 8px; padding-top: 8px; border-top: 1px solid var(--border); }
.catch-link > .button { justify-self: start; }
.hint { color: var(--muted); font-size: 13px; }
.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
@media (max-width: 600px) { input, textarea { font-size: 16px; } }
</style>
