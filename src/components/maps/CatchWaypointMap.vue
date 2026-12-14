<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import CollapsibleFilters from '@/components/ui/CollapsibleFilters.vue'
import { getLakeCatchLocations } from '@/api/catchLocations'
import { lakeCoordinates, getLakes } from '@/api/lakes'
import { filterMapCatches } from '@/utils/catchMap'
import LocationMap from './LocationMap.vue'
import AppButton from '@/components/ui/AppButton.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import SearchSelect from '@/components/ui/SearchSelect.vue'
import DataCardList from '@/components/ui/DataCardList.vue'

const props = defineProps({
  lake: { type: Object, default: null },
  token: { type: String, required: true },
  username: { type: String, required: true },
  waypoints: { type: Array, default: () => [] },
  waypointRevision: { type: Number, default: 0 },
})
const emit = defineEmits(['edit-waypoint', 'delete-waypoint'])
const catches = ref([])
const lakes = ref([])
const lakeId = ref('')
const loading = ref(true)
const error = ref('')
const attempt = ref(0)
const species = ref('')
const from = ref('')
const to = ref('')
const pointType = ref('all')
const waypointSearch = ref('')
const activeFilterCount = computed(
  () => [lakeId.value, species.value, from.value, to.value, pointType.value !== 'all', waypointSearch.value.trim()].filter(Boolean).length,
)
const locationMap = ref(null)
const selected = ref(null)
const selectedWaypoints = ref([])
const shown = ref(10)
const reference = computed(() => (props.lake ? lakeCoordinates(props.lake) : null))
const lakeOptions = computed(() => [
  { value: '', label: 'All lakes' },
  ...lakes.value.map(item => ({ value: item.id, label: [item.name, item.county, item.state].filter(Boolean).join(' · ') })),
])
const selectedLake = computed(() => lakes.value.find((item) => String(item.id) === String(lakeId.value)))
const lakeFocus = computed(() => selectedLake.value ? lakeCoordinates(selectedLake.value) : null)
const invalidRange = computed(() => !!from.value && !!to.value && from.value > to.value)
const speciesOptions = computed(() =>
  [...new Map(catches.value.map((fish) => [fish.species_id, fish.species_name])).entries()].sort(
    (a, b) => a[1].localeCompare(b[1]),
  ),
)
const exportFilters = computed(() => ({
  lake_id: lakeId.value,
  species_id: species.value,
  from: from.value,
  to: to.value,
}))
const filtered = computed(() =>
  invalidRange.value
    ? []
    : filterMapCatches(catches.value, {
        species: species.value,
        lake: lakeId.value,
        from: from.value,
        to: to.value,
      }),
)
const shownCatches = computed(() => pointType.value === 'waypoints' ? [] : filtered.value)
const shownWaypoints = computed(() => {
  if (pointType.value === 'catches') return []
  const query = waypointSearch.value.trim().toLocaleLowerCase()
  return props.waypoints.filter((point) => !query || `${point.name} ${point.notes}`.toLocaleLowerCase().includes(query))
})
const mapWaypoints = computed(() => {
  const displayedCatches = new Set(shownCatches.value.map(fish => fish.id))
  return shownWaypoints.value.filter(point => !point.linked_catch_id || !displayedCatches.has(point.linked_catch_id))
})
const details = computed(() => {
  const ids = selected.value === null ? null : new Set(selected.value)
  return shownCatches.value
    .filter((fish) => !ids || ids.has(fish.id))
    .slice()
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id)
})
const cards = computed(() =>
  details.value.slice(0, shown.value).map((fish) => ({
    ...fish,
    caught: fish.date
      ? new Date(`${fish.date}T12:00:00`).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : 'Not recorded',
    measurement: `${fish.length ?? '—'} in · ${fish.weight ?? '—'} lb`,
    lure: fish.lure_label || 'Not recorded',
  })),
)
const columns = [
  { key: 'species_name', label: 'Species' },
  { key: 'caught', label: 'Date caught' },
  { key: 'measurement', label: 'Length / weight' },
  { key: 'lure', label: 'Lure' },
]
watch([species, lakeId, from, to, pointType, waypointSearch], () => {
  selected.value = null
  selectedWaypoints.value = []
  shown.value = 10
})
function showAll() {
  selected.value = null
  shown.value = 10
}
function select(ids) {
  selected.value = ids
  shown.value = 10
}
async function applyLinkedCatch(fish, location, waypointName) {
  const mapped = {
    id: fish.id, latitude: location.latitude, longitude: location.longitude,
    waypoint_id: location.waypoint_id, waypoint_name: waypointName,
    lake_id: fish.lake_id, species_id: fish.species_id,
    species_name: fish.species?.name || 'Unknown species',
    date: fish.date, time: fish.time, length: fish.length, weight: fish.weight,
    lure_label: [fish.lure?.brand, fish.lure?.name, fish.lure?.color, fish.lure?.size].filter(Boolean).join(' · '),
  }
  const index = catches.value.findIndex(item => item.id === fish.id)
  if (index === -1) catches.value = [...catches.value, mapped]
  else catches.value = catches.value.map(item => item.id === fish.id ? mapped : item)
  await nextTick()
  await nextTick()
  locationMap.value?.openLinkedCatch(mapped)
}
defineExpose({ applyLinkedCatch })

function resetFilters() {
  species.value = lakeId.value = from.value = to.value = ''
  pointType.value = 'all'
  waypointSearch.value = ''
  selected.value = null
  shown.value = 10
}
watch(
  [() => props.lake?.id, () => props.token, () => props.waypointRevision, attempt],
  async ([id, token], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    catches.value = []
    resetFilters()
    loading.value = true
    error.value = ''
    try {
      const [data, lakeChoices] = await Promise.all([
        getLakeCatchLocations(id, token, controller.signal),
        props.lake ? Promise.resolve([]) : getLakes(props.token, controller.signal),
      ])
      if (!controller.signal.aborted) {
        catches.value = data
        lakes.value = lakeChoices.slice().sort((a, b) => a.name.localeCompare(b.name))
      }
    } catch (failure) {
      if (!controller.signal.aborted) error.value = failure.message
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)
</script>

<template>
  <slot
    name="header"
    :filters="exportFilters"
    :disabled="loading || !!error || !shownCatches.length || invalidRange"
    :shown-waypoints="shownWaypoints"
  />
  <p v-if="loading" role="status" class="hint">Loading your catch locations…</p>
  <div v-if="error" role="alert">
    <p class="error-message">Your catch locations couldn’t load. {{ error }}</p>
    <AppButton variant="secondary" @click="attempt++">Retry catch locations</AppButton>
  </div>
  <CollapsibleFilters :active-count="activeFilterCount" :class="{ 'lake-map-filters': lake }">
    <div class="filters">
      <label v-if="!lake">Point type<AppSelect v-model="pointType">
        <option value="all">All points</option><option value="catches">Catch locations</option><option value="waypoints">Saved waypoints</option>
      </AppSelect></label>
      <label v-if="!lake">Search saved waypoints<input v-model="waypointSearch" type="search" placeholder="Name or notes" /></label>
      <SearchSelect v-if="!lake" v-model="lakeId" class="lake-filter" label="Lake" :options="lakeOptions" placeholder="All lakes" />
      <label
        >Species<AppSelect v-model="species"
          ><option value="">All species</option>
          <option v-for="[id, name] in speciesOptions" :key="id" :value="id">
            {{ name }}
          </option></AppSelect
        ></label
      >
      <label>From<input v-model="from" type="date" /></label>
      <label>Through<input v-model="to" type="date" /></label>
      <AppButton variant="secondary" @click="resetFilters">Clear filters</AppButton>
    </div>
  </CollapsibleFilters>
  <p v-if="invalidRange" class="error-message" role="status">
    Choose an end date on or after the start date.
  </p>
  <p v-if="!lake && lakeId && selectedLake && !lakeFocus" class="hint" role="status">
    This lake has no saved coordinates, so the map can’t center on it.
  </p>
  <LocationMap
    ref="locationMap"
    :large="!lake"
    :show-point-details="!lake"
    :reference="reference"
    :focus="lakeFocus"
    :points="shownCatches"
    :waypoints="mapWaypoints"
    :editable-waypoints="waypoints"
    :linked-catches="catches"
    :preserve-viewport="!lake"
    :label="lake ? `${lake.name} map with your private catch locations` : `Your private waypoints`"
    :reference-label="lake ? `${lake.name} approximate lake location` : ``"
    @select="select"
    @select-waypoints="selectedWaypoints = $event"
    @edit-waypoint="emit('edit-waypoint', $event)"
    @delete-waypoint="emit('delete-waypoint', $event)"
  />
  <p v-if="!lake" class="hint">
    <span class="legend-catch">●</span> Catch locations · <span class="legend-waypoint">●</span> Saved waypoints.
    Lake, species, and date filters apply only to catches; search applies only to saved waypoints.
    Hover over a catch point to preview it, or select it to see details below. On mobile, tap a point.
    Numbered points group nearby locations; select one to zoom in.
  </p>
  <section v-if="selectedWaypoints.length" aria-label="Selected saved waypoints" class="map-details">
    <h3>Saved waypoints at this location</h3>
    <ul>
      <li v-for="point in shownWaypoints.filter((item) => selectedWaypoints.includes(item.id))" :key="point.id">
        <strong>{{ point.name }}</strong><span v-if="point.notes"> — {{ point.notes }}</span>
        <span> ({{ point.latitude }}, {{ point.longitude }})</span>
        <AppButton variant="link" @click="emit('edit-waypoint', point)">Edit</AppButton>
      </li>
    </ul>
  </section>
  <details v-if="shownWaypoints.length" class="map-details">
    <summary>Saved waypoints shown ({{ shownWaypoints.length }})</summary>
    <ul>
      <li v-for="point in shownWaypoints" :key="point.id">
        <strong>{{ point.name }}</strong><span v-if="point.notes"> — {{ point.notes }}</span>
        <span> ({{ point.latitude }}, {{ point.longitude }})</span>
        <AppButton variant="link" @click="emit('edit-waypoint', point)">Edit</AppButton>
      </li>
    </ul>
  </details>
  <p v-if="lake" class="hint">
    Orange dots are your private catches. Numbered dots group nearby catches; tap or click to see
    their details below and zoom in.
    <template v-if="lake">The blue pin is the lake’s approximate reference point.</template>
  </p>
  <p v-if="!loading && !error" class="hint" role="status">
    {{ shownCatches.length }} of {{ catches.length }} catch locations shown<span v-if="!lake"> · {{ shownWaypoints.length }} of {{ waypoints.length }} saved waypoints shown</span>.
  </p>
  <p v-if="lake && !loading && !error && !catches.length" class="hint">
    You haven’t saved any catch locations{{ lake ? ' for this lake' : '' }} yet.
  </p>
  <p v-else-if="lake && !loading && !error && !filtered.length && !invalidRange" class="hint">
    No located catches match these filters.
  </p>
  <section v-if="details.length" aria-label="Catch map details" class="map-details">
    <div class="details-heading">
      <h3>
        {{
          selected === null
            ? 'Your catches on this map'
            : `${details.length} catches in selected point or group`
        }}
      </h3>
      <AppButton v-if="selected !== null" variant="secondary" @click="showAll"
        >Show all catches</AppButton
      >
    </div>
    <p v-if="selected !== null" class="hint" role="status">
      Selected {{ details.length }} catches. Catches at the same coordinates are listed
      individually.
    </p>
    <DataCardList
      :rows="cards"
      :columns="columns"
      title-key="species_name"
      caption="Your mapped catches"
    >
      <template #cell-species_name="{ row }"
        ><RouterLink :to="{ name: 'fish-catch', params: { username, id: row.id } }"
          >{{ row.species_name }} →</RouterLink
        ></template
      >
    </DataCardList>
    <AppButton v-if="details.length > shown" variant="secondary" @click="shown += 10"
      >Show more catches ({{ details.length - shown }} remaining)</AppButton
    >
  </section>
</template>

<style scoped>
.legend-catch { color: #b75d19; }
.legend-waypoint { color: #1765aa; }
.hint {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.6;
  margin: 10px 0;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: end;
  margin: 0;
}
.lake-map-filters {
  display: block;
  margin-bottom: 16px;
}
.lake-map-filters .filters {
  justify-content: flex-start;
}
.lake-map-filters :deep(.filters-toggle) {
  margin-left: 0;
  margin-right: auto;
}
.lake-filter {
  flex: 1 1 250px;
  max-width: 400px;
}
.filters label {
  display: grid;
  gap: 5px;
  min-width: 120px;
  font-size: 13px;
}
.filters input {
  min-height: 40px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--navy);
  font: inherit;
}
.details-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.map-details {
  margin-top: 18px;
}
.map-details > .button {
  margin-top: 12px;
}
.map-details :deep(a) {
  color: var(--text-accent);
}
.map-details :deep(a:hover) {
  text-decoration: underline;
}
@media (max-width: 650px) {
  .lake-filter {
  flex: 1 1 250px;
  max-width: 400px;
}
.filters label {
    flex: 1 1 100%;
    min-width: 0;
  }
  .filters input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    font-size: 16px;
  }
}
</style>
