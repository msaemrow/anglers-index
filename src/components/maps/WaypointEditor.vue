<script setup>
import { reactive, ref, watch, onBeforeUnmount } from 'vue'
import AppButton from '@/components/ui/AppButton.vue'
import { saveWaypoint, deleteWaypoint } from '@/api/waypoints'

const props = defineProps({ token: { type: String, required: true } })
const emit = defineEmits(['changed'])
const dialog = ref(null)
const form = reactive({ id: null, name: '', notes: '', latitude: '', longitude: '' })
const busy = ref(false)
const error = ref('')
let controller
function open(point = null) {
  Object.assign(form, { id: point?.id ?? null, name: point?.name ?? '', notes: point?.notes ?? '', latitude: point?.latitude ?? '', longitude: point?.longitude ?? '' })
  error.value = ''
  dialog.value?.showModal()
}
defineExpose({ open })
function close() { if (!busy.value) dialog.value?.close() }
watch(() => props.token, () => { controller?.abort(); busy.value = false; dialog.value?.close() })
onBeforeUnmount(() => controller?.abort())
async function submit() {
  const latitude = String(form.latitude).trim() === '' ? NaN : Number(form.latitude)
  const longitude = String(form.longitude).trim() === '' ? NaN : Number(form.longitude)
  if (!form.name.trim() || form.name.length > 200 || form.notes.length > 2000 || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    error.value = 'Enter a name and valid latitude (-90 to 90) and longitude (-180 to 180).'
    return
  }
  await run((signal) => saveWaypoint({ ...form, latitude, longitude }, props.token, signal))
}
async function remove() {
  if (!form.id || !window.confirm(`Delete “${form.name}”? This cannot be undone.`)) return
  await run((signal) => deleteWaypoint(form.id, props.token, signal))
}
async function run(action) {
  if (busy.value) return
  const request = new AbortController()
  controller = request
  error.value = ''
  busy.value = true
  try {
    await action(request.signal)
    if (request.signal.aborted) return
    busy.value = false
    dialog.value?.close()
    emit('changed')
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
      <p v-if="error" class="error-message" role="alert">{{ error }}</p>
      <div class="actions">
        <AppButton v-if="form.id" variant="danger" :disabled="busy" @click="remove">Delete</AppButton>
        <AppButton variant="secondary" :disabled="busy" @click="close">Cancel</AppButton>
        <AppButton type="submit" :disabled="busy">{{ busy ? 'Saving…' : 'Save waypoint' }}</AppButton>
      </div>
    </form>
  </dialog>
</template>
<style scoped>
dialog { width: min(560px, calc(100% - 32px)); max-height: 90dvh; padding: 24px; border: 1px solid var(--border); border-radius: 10px; color: var(--navy); }
dialog::backdrop { background: #0008; }
form, label { display: grid; gap: 8px; }
form { gap: 16px; }
input, textarea { width: 100%; box-sizing: border-box; padding: 9px; border: 1px solid var(--border); border-radius: var(--radius-control); font: inherit; }
.coordinates { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
@media (max-width: 600px) { input, textarea { font-size: 16px; } }
</style>
