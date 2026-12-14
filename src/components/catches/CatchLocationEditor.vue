<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import LocationMap from '@/components/maps/LocationMap.vue'
import CoordinatePicker from '@/components/maps/CoordinatePicker.vue'
import AppButton from '@/components/ui/AppButton.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import SearchSelect from '@/components/ui/SearchSelect.vue'
import { getWaypoints } from '@/api/waypoints'
import { getCatchLocation, saveCatchLocation, linkCatchWaypoint } from '@/api/catchLocations'
import { lakeCoordinates } from '@/api/lakes'
import { manualLocation } from '@/utils/geolocation'

const props = defineProps({
  catchId: { type: [Number, String], required: true },
  token: { type: String, required: true },
  lake: { type: Object, default: null },
})
const location = ref(null)
const latitude = ref('')
const longitude = ref('')
const savedLocation = ref(null)
const editing = ref(false)
const mapPoints = computed(() =>
  savedLocation.value ? [{ ...savedLocation.value, id: Number(props.catchId) }] : [],
)
const lakeCenter = computed(() => lakeCoordinates(props.lake))
const loading = ref(true)
const loaded = ref(false)
const busy = ref(false)
const error = ref('')
const confirmLocationRemoval = ref(false)
const notice = ref('')
const attempt = ref(0)
const waypoints = ref([])
const selectedWaypoint = ref('')
const waypointOptions = computed(() => waypoints.value.filter(point => !point.linked_catch_id || point.linked_catch_id === Number(props.catchId)).map(point => ({ value: point.id, label: `${point.name} (${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)})` })))
let saveController
onBeforeUnmount(() => saveController?.abort())
watch(
  [() => props.catchId, () => props.token, attempt],
  async ([id, token], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    saveController?.abort()
    loading.value = true
    loaded.value = busy.value = editing.value = false
    error.value = notice.value = ''
    confirmLocationRemoval.value = false
    location.value = savedLocation.value = null
    try {
      const saved = await getCatchLocation(id, token, controller.signal)
      if (!controller.signal.aborted) {
        location.value = savedLocation.value = saved
        loaded.value = true
      }
    } catch (failure) {
      if (!controller.signal.aborted) error.value = failure.message
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)
async function startEditing() {
  selectedWaypoint.value = ''
  try { waypoints.value = await getWaypoints(props.token) }
  catch (failure) { error.value = `Couldn’t load saved waypoints: ${failure.message}` }

  location.value = savedLocation.value
  latitude.value = savedLocation.value?.latitude ?? ''
  longitude.value = savedLocation.value?.longitude ?? ''
  notice.value = ''
  editing.value = true
}
function cancelEditing() {
  location.value = savedLocation.value
  latitude.value = savedLocation.value?.latitude ?? ''
  longitude.value = savedLocation.value?.longitude ?? ''
  error.value = notice.value = ''
  editing.value = false
}
function selectPoint(point) {
  latitude.value = point.latitude
  longitude.value = point.longitude
  manualChange()
}
function manualChange() {
  location.value = manualLocation(latitude.value, longitude.value)
}
function requestLocationRemoval() {
  if (busy.value || !savedLocation.value) return
  error.value = ''
  confirmLocationRemoval.value = true
}
function cancelLocationRemoval() {
  if (!busy.value) confirmLocationRemoval.value = false
}
async function save(remove = false) {
  if (!loaded.value || busy.value || (!remove && !location.value)) return
  const controller = new AbortController()
  saveController = controller
  busy.value = true
  error.value = notice.value = ''
  try {
    const saved = await saveCatchLocation(
      props.catchId,
      remove ? null : location.value,
      props.token,
      controller.signal,
    )
    if (!controller.signal.aborted) {
      location.value = savedLocation.value = saved
      notice.value = saved ? 'Location saved.' : ''
      if (remove) confirmLocationRemoval.value = false
      editing.value = false
    }
  } catch (failure) {
    if (!controller.signal.aborted) error.value = failure.message
  } finally {
    if (!controller.signal.aborted) busy.value = false
  }
}
async function linkSelectedWaypoint() {
  if (!selectedWaypoint.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const replacing = savedLocation.value && savedLocation.value.waypoint_id !== Number(selectedWaypoint.value)
    if (replacing && !window.confirm('This catch already has a GPS location. Replace it with the selected waypoint?')) return
    let saved
    try { saved = await linkCatchWaypoint(props.catchId, Number(selectedWaypoint.value), props.token, undefined, !!replacing) }
    catch (failure) {
      if (failure.status !== 409 || !failure.message.includes('already has a GPS location') || !window.confirm('This catch now has a GPS location. Replace it with the selected waypoint?')) throw failure
      saved = await linkCatchWaypoint(props.catchId, Number(selectedWaypoint.value), props.token, undefined, true)
    }
    location.value = savedLocation.value = saved
    editing.value = false
    notice.value = 'Waypoint linked to catch.'
  } catch (failure) { error.value = failure.message }
  finally { busy.value = false }
}

</script>

<template>
  <p v-if="loading" role="status">Loading location…</p>
  <template v-else-if="loaded">
    <form v-if="editing" @submit.prevent="save()">
      <SearchSelect v-model="selectedWaypoint" label="Link a saved waypoint" :options="waypointOptions" placeholder="Search your unlinked waypoints" :disabled="busy" />
      <AppButton variant="secondary" :disabled="busy || !selectedWaypoint" @click="linkSelectedWaypoint">Link waypoint</AppButton>
      <p class="hint">Or choose coordinates below to save a catch location.</p>
      <CoordinatePicker
        :latitude="latitude"
        :longitude="longitude"
        :fallback-coordinates="lakeCenter"
        use-device-location
        location-label="catch"
        :disabled="busy"
        @select="selectPoint"
      />
      <details class="manual-coordinates">
        <summary>Enter coordinates</summary>
        <div class="coordinate-fields">
          <label
            >Latitude<input
              v-model="latitude"
              type="text"
              inputmode="decimal"
              :disabled="busy"
              placeholder="−90 to 90"
              @input="manualChange"
          /></label>
          <label
            >Longitude<input
              v-model="longitude"
              type="text"
              inputmode="decimal"
              :disabled="busy"
              placeholder="−180 to 180"
              @input="manualChange"
          /></label>
        </div>
      </details>
      <div class="actions">
        <AppButton type="submit" :disabled="busy || !location">{{
          busy ? 'Saving…' : 'Save location'
        }}</AppButton>
        <AppButton variant="secondary" :disabled="busy" @click="cancelEditing">Cancel</AppButton>
      </div>
    </form>
    <template v-else-if="savedLocation">
      <LocationMap :points="mapPoints" show-accuracy label="Catch location" />
      <p v-if="savedLocation.source === 'device'" class="hint">
        Accuracy: approximately {{ Math.round(savedLocation.accuracy_meters) }} meters.
      </p>
      <div class="actions">
        <AppButton variant="secondary" :disabled="busy" @click="startEditing"
          >Edit location</AppButton
        >
        <AppButton variant="secondary" :disabled="busy" @click="requestLocationRemoval">{{
          busy ? 'Removing…' : 'Remove location'
        }}</AppButton>
      </div>
    </template>
    <template v-else>
      <p class="hint" role="status">No location saved.</p>
      <AppButton @click="startEditing">Add location</AppButton>
    </template>
  </template>
  <ConfirmDialog
    v-if="confirmLocationRemoval"
    title="Remove catch location?"
    message="Remove the GPS location from this catch? The saved waypoint will remain available."
    confirm-label="Remove location"
    busy-label="Removing…"
    :busy="busy"
    :error="error"
    @confirm="save(true)"
    @cancel="cancelLocationRemoval"
  />
  <p v-if="error && !confirmLocationRemoval" class="error-message" role="alert">{{ error }}</p>
  <AppButton v-if="!loading && !loaded" variant="secondary" @click="attempt++"
    >Reload location</AppButton
  >
  <p v-if="notice" class="hint" role="status">{{ notice }}</p>
</template>

<style scoped>
.hint {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.6;
  margin: 12px 0;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.manual-coordinates {
  margin: 12px 0;
  font-size: 13px;
}
summary {
  cursor: pointer;
}
.coordinate-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 12px;
}
.coordinate-fields label {
  display: grid;
  gap: 5px;
  flex: 1 1 150px;
}
.coordinate-fields input {
  width: 100%;
  min-height: 44px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  font: inherit;
  font-size: 16px;
  color: var(--navy);
  background: var(--surface);
}
</style>
