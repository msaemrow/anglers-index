<script setup>
import { computed, ref, onBeforeUnmount, watch } from 'vue'
import AppButton from '@/components/ui/AppButton.vue'
import { importWaypoints } from '@/api/waypoints'
import { parseGpx } from '@/utils/gpxImport'
import { classifyWaypointDuplicates } from '@/utils/waypointDuplicates'

const props = defineProps({ token: { type: String, required: true }, waypoints: { type: Array, default: () => [] }, disabled: Boolean })
const emit = defineEmits(['imported'])
const dialog = ref(null)
const preview = ref(null)
const error = ref('')
const notice = ref('')
const busy = ref(false)
const skipDuplicates = ref(true)
const classified = computed(() => classifyWaypointDuplicates(preview.value?.points || [], props.waypoints))
const duplicateCount = computed(() => classified.value.filter((item) => item.duplicate).length)
const pointsToImport = computed(() => classified.value.filter((item) => !skipDuplicates.value || !item.duplicate).map((item) => item.point))
let controller
let revision = 0
function reset() { revision++; preview.value = null; error.value = ''; skipDuplicates.value = true }
function close() { if (!busy.value) { reset(); dialog.value?.close() } }
watch(() => props.token, () => { controller?.abort(); busy.value = false; reset(); dialog.value?.close() })
onBeforeUnmount(() => { revision++; controller?.abort() })
async function choose(event) {
  reset()
  const version = revision
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (file.size > 1024 * 1024) {
    error.value = 'Choose a file no larger than 1 MB.'
    return
  }
  try {
    const text = await file.text()
    if (version !== revision) return
    preview.value = parseGpx(text)
  } catch (failure) { if (version === revision) error.value = failure.message || 'The file could not be read.' }
}
async function save() {
  if (busy.value || props.disabled || !pointsToImport.value.length) return
  const points = pointsToImport.value
  if (new TextEncoder().encode(JSON.stringify({ waypoints: points })).length > 90000) {
    error.value = 'The waypoint details are too large to import at once. Use a smaller GPX file.'
    return
  }
  controller = new AbortController()
  const request = controller
  busy.value = true
  error.value = ''
  try {
    const count = await importWaypoints(points, props.token, request.signal)
    if (request.signal.aborted) return
    notice.value = `Imported ${count} waypoint${count === 1 ? '' : 's'}.`
    emit('imported')
    busy.value = false
    close()
  } catch (failure) {
    if (!request.signal.aborted) error.value = `${failure.message} If the connection was interrupted, refresh the waypoint list before retrying.`
  } finally { if (!request.signal.aborted) busy.value = false }
}
</script>

<template>
  <div class="import-control">
    <AppButton variant="secondary" :disabled="disabled" @click="notice = ''; dialog.showModal()">Import GPX</AppButton>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <dialog ref="dialog" aria-labelledby="import-title" @cancel.prevent="close">
      <h2 id="import-title">Import GPX waypoints</h2>
      <p>Choose a GPX file to preview its waypoints. Matching names are flagged as possible duplicates, regardless of coordinates.</p>
      <label class="file-label">GPX file (up to 1 MB, 500 waypoints)
        <input type="file" :disabled="busy" @change="choose" />
      </label>
      <p v-if="error" class="error-message" role="alert">{{ error }}</p>
      <div v-if="preview" aria-live="polite">
        <p>{{ pointsToImport.length }} waypoints ready to import. {{ duplicateCount }} possible duplicates found by name. {{ preview.skipped }} skipped due to invalid or oversized details. {{ preview.ignored }} routes or tracks ignored.</p>
        <label v-if="duplicateCount" class="duplicate-option"><input v-model="skipDuplicates" type="checkbox" :disabled="busy" /> Skip possible duplicates (matching names)</label>
        <ul v-if="preview.points.length" class="preview-list">
          <li v-for="({ point, duplicate }, index) in classified.slice(0, 50)" :key="index">{{ point.name }} ({{ point.latitude }}, {{ point.longitude }})<span v-if="duplicate"> — possible duplicate{{ skipDuplicates ? ', will be skipped' : ', will be imported' }}</span></li>
        </ul>
        <p v-if="preview.points.length > 50">Showing the first 50 waypoints.</p>
      </div>
      <div class="actions">
        <AppButton variant="secondary" :disabled="busy" @click="close">Cancel</AppButton>
        <AppButton :disabled="busy || disabled || !pointsToImport.length" @click="save">{{ busy ? 'Importing…' : 'Import waypoints' }}</AppButton>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.import-control { position: relative; }
.notice { position: absolute; z-index: 5; right: 0; width: max-content; max-width: 80vw; padding: 10px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-control); }
dialog { width: min(600px, calc(100% - 32px)); max-height: 85dvh; padding: 24px; border: 1px solid var(--border); border-radius: 10px; color: var(--navy); }
dialog::backdrop { background: #0008; }
dialog p { margin: 12px 0; line-height: 1.5; }
.file-label { display: grid; gap: 8px; margin: 16px 0; }
.duplicate-option { display: flex; align-items: center; gap: 8px; margin: 12px 0; }
.preview-list { max-height: 250px; overflow: auto; padding-left: 24px; }
.actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
</style>
