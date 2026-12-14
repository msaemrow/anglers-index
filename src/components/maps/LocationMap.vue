<script setup>
import { computed, ref, watch } from 'vue'
import { MapPin } from '@lucide/vue'
import AppButton from '@/components/ui/AppButton.vue'
import { catchFeatures, accuracyFeature, catchBounds, catchesAtPoint } from '@/utils/catchMap'

const props = defineProps({
  reference: { type: Array, default: null },
  focus: { type: Array, default: null },
  points: { type: Array, default: () => [] },
  waypoints: { type: Array, default: () => [] },
  editableWaypoints: { type: Array, default: () => [] },
  linkedCatches: { type: Array, default: () => [] },
  preserveViewport: Boolean,
  label: { type: String, default: 'Fishing location map' },
  referenceLabel: { type: String, default: 'Approximate lake location' },
  showAccuracy: Boolean,
  large: Boolean,
  showPointDetails: Boolean,
})
const emit = defineEmits(['select', 'select-waypoints', 'edit-waypoint', 'delete-waypoint'])
const container = ref(null)
const accessToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN?.trim()
const hasPosition = computed(() => props.points.length > 0 || props.waypoints.length > 0 || !!props.reference || !!props.focus)
const hasShownMap = ref(false)
watch(hasPosition, (has) => { if (has) hasShownMap.value = true }, { immediate: true })
const loading = ref(false)
const error = ref('')
const selectionError = ref('')
const attempt = ref(0)
let refresh
let showLinkedPopup
function openLinkedCatch(point) {
  showLinkedPopup?.(point)
}
defineExpose({ openLinkedCatch })
watch([() => props.points, () => props.waypoints, () => props.reference, () => props.focus], () => refresh?.())

watch(
  [container, attempt],
  async ([element], _, onCleanup) => {
    if (!element || !accessToken) return
    let disposed = false
    let map
    let marker
    let popup
    let popupTimer
    let popupPinned = false
    let observer
    let timeout
    let revision = 0
    let lastFocus = null
    let framed = false
    function dismissPopup(event) {
      if (popup?.getElement()?.contains(event.target)) return
      popupPinned = false
      clearTimeout(popupTimer)
      popup?.remove()
    }
    document.addEventListener('pointerdown', dismissPopup)
    onCleanup(() => {
      disposed = true
      document.removeEventListener('pointerdown', dismissPopup)
      revision++
      refresh = null
      showLinkedPopup = null
      clearTimeout(timeout)
      clearTimeout(popupTimer)
      observer?.disconnect()
      marker?.remove()
      popup?.remove()
      map?.remove()
    })
    loading.value = true
    error.value = selectionError.value = ''
    try {
      const [mapbox] = await Promise.all([
        import('mapbox-gl/esm'),
        import('mapbox-gl/dist/mapbox-gl.css'),
      ])
      if (disposed) return
      const first = props.points[0] || props.waypoints[0]
      map = new mapbox.Map({
        container: element,
        accessToken,
        style: 'mapbox://styles/mapbox/outdoors-v12',
        center: props.focus || (first ? [first.longitude, first.latitude] : props.reference),
        zoom: props.focus ? 12 : first ? 14 : 11,
        cooperativeGestures: false,
      })
      map.addControl(new mapbox.NavigationControl(), 'top-right')
      function update() {
        revision++
        clearTimeout(popupTimer)
        popupPinned = false
        popup?.remove()
        selectionError.value = ''
        map.getSource('catches').setData(catchFeatures(props.points))
        map.getSource('waypoints').setData({
          type: 'FeatureCollection',
          features: props.waypoints.map((point) => ({
            type: 'Feature', properties: { waypoint_id: point.id },
            geometry: { type: 'Point', coordinates: [point.longitude, point.latitude] },
          })),
        })
        const accuracy = accuracyFeature(props.showAccuracy ? props.points[0] : null)
        map.getSource('accuracy').setData(accuracy)
        marker?.remove()
        marker = null
        if (props.reference) {
          marker = new mapbox.Marker({ color: '#28496d' }).setLngLat(props.reference).addTo(map)
          marker.getElement().setAttribute('aria-label', props.referenceLabel)
        }
        const ring = accuracy.features[0]?.geometry.coordinates[0]
        const bounds = catchBounds(
          ring ? ring.map(([longitude, latitude]) => ({ longitude, latitude })) : [...props.points, ...props.waypoints],
        )
        const focusKey = props.focus?.join(',') || null
        if (focusKey) {
          if (focusKey !== lastFocus) map.jumpTo({ center: props.focus, zoom: 12 })
          framed = true
        } else if (!framed || !props.preserveViewport || lastFocus) {
          if (bounds) { map.fitBounds(bounds, { padding: 55, maxZoom: 15, duration: 0 }); framed = true }
          else if (props.reference) { map.jumpTo({ center: props.reference, zoom: 11 }); framed = true }
        }
        lastFocus = focusKey
      }
      map.on('load', () => {
        if (disposed) return
        clearTimeout(timeout)
        map.addSource('accuracy', { type: 'geojson', data: accuracyFeature(null) })
        map.addLayer({
          id: 'accuracy-fill',
          type: 'fill',
          source: 'accuracy',
          paint: { 'fill-color': '#2878bd', 'fill-opacity': 0.16 },
        })
        map.addLayer({
          id: 'accuracy-outline',
          type: 'line',
          source: 'accuracy',
          paint: { 'line-color': '#2878bd', 'line-width': 1 },
        })
        map.addSource('catches', {
          type: 'geojson',
          data: catchFeatures([]),
          cluster: true,
          clusterMaxZoom: 16,
          clusterRadius: 45,
        })
        map.addLayer({
          id: 'clusters',
          type: 'circle',
          source: 'catches',
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': '#b75d19',
            'circle-radius': ['step', ['get', 'point_count'], 19, 10, 24, 50, 30],
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 2,
          },
        })
        map.addLayer({
          id: 'cluster-count',
          type: 'symbol',
          source: 'catches',
          filter: ['has', 'point_count'],
          layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 13 },
          paint: { 'text-color': '#fff' },
        })
        map.addLayer({
          id: 'catch-points',
          type: 'circle',
          source: 'catches',
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-color': '#b75d19',
            'circle-radius': 8,
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 2,
          },
        })
        map.addSource('waypoints', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterMaxZoom: 16, clusterRadius: 45 })
        map.addLayer({
          id: 'waypoint-clusters', type: 'circle', source: 'waypoints', filter: ['has', 'point_count'],
          paint: { 'circle-color': '#1765aa', 'circle-radius': ['step', ['get', 'point_count'], 19, 10, 24, 50, 30], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
        })
        map.addLayer({
          id: 'waypoint-cluster-count', type: 'symbol', source: 'waypoints', filter: ['has', 'point_count'],
          layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 13 }, paint: { 'text-color': '#fff' },
        })
        map.addLayer({
          id: 'saved-waypoints', type: 'circle', source: 'waypoints', filter: ['!', ['has', 'point_count']],
          paint: { 'circle-color': '#1765aa', 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
        })
        function waypointDetails(event, pinned = false) {
          clearTimeout(popupTimer)
          const id = Number(event.features?.[0]?.properties.waypoint_id)
          const point = props.waypoints.find((item) => item.id === id)
          if (!point) return
          const matches = catchesAtPoint(props.waypoints, [point.longitude, point.latitude])
          popupPinned = pinned
          const content = document.createElement('div')
          content.className = 'waypoint-popup'
          const header = document.createElement('div')
          header.className = 'waypoint-popup-header'
          const heading = document.createElement('span')
          heading.className = 'waypoint-popup-eyebrow'
          heading.textContent = matches.length > 1 ? `${matches.length} saved waypoints` : 'Saved waypoint'
          const close = document.createElement('button')
          close.type = 'button'
          close.className = 'waypoint-popup-close'
          close.textContent = '×'
          close.setAttribute('aria-label', 'Close waypoint details')
          close.addEventListener('click', () => { popupPinned = false; popup?.remove() })
          header.append(heading, close)
          content.appendChild(header)
          for (const match of matches) {
            const row = document.createElement('div')
            row.className = 'waypoint-popup-row'
            const details = document.createElement('div')
            const title = document.createElement('strong')
            title.className = 'waypoint-popup-title'
            title.textContent = match.name
            details.appendChild(title)
            if (match.notes) {
              const notes = document.createElement('div')
              notes.className = 'waypoint-popup-notes'
              notes.textContent = match.notes
              details.appendChild(notes)
            }
            if (match.linked_catch_id) {
              const fish = props.linkedCatches.find(item => item.id === match.linked_catch_id)
              const catchDetails = document.createElement('div')
              catchDetails.className = 'waypoint-popup-catch'
              catchDetails.textContent = fish
                ? ['Catch', fish.species_name, fish.date, fish.lure_label].filter(Boolean).join(' · ')
                : `Linked to catch #${match.linked_catch_id}`
              details.appendChild(catchDetails)
            }
            const edit = document.createElement('button')
            edit.type = 'button'
            edit.className = 'waypoint-popup-edit'
            edit.textContent = 'Edit'
            edit.setAttribute('aria-label', `Edit ${match.name}`)
            edit.title = `Edit ${match.name}`
            edit.addEventListener('click', () => {
              popupPinned = false
              popup?.remove()
              emit('edit-waypoint', match)
            })
            const remove = document.createElement('button')
            remove.type = 'button'
            remove.className = 'waypoint-popup-delete'
            remove.textContent = 'Delete'
            remove.setAttribute('aria-label', `Delete ${match.name}`)
            remove.addEventListener('click', () => {
              popupPinned = false
              popup?.remove()
              emit('delete-waypoint', match)
            })
            const actions = document.createElement('div')
            actions.className = 'waypoint-popup-actions'
            actions.append(edit, remove)
            row.append(details, actions)
            content.appendChild(row)
          }
          const coordinates = document.createElement('div')
          coordinates.className = 'waypoint-popup-coordinates'
          coordinates.textContent = `${point.latitude.toFixed(5)}°, ${point.longitude.toFixed(5)}°`
          content.appendChild(coordinates)
          content.addEventListener('mouseenter', () => clearTimeout(popupTimer))
          content.addEventListener('mouseleave', () => {
            if (!popupPinned) popupTimer = setTimeout(() => popup?.remove(), 300)
          })
          popup ||= new mapbox.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: 'none', className: 'location-popup' })
          popup.setLngLat([point.longitude, point.latitude]).setDOMContent(content).addTo(map)
          return matches
        }
        map.on('mouseenter', 'saved-waypoints', (event) => waypointDetails(event))
        map.on('mouseleave', 'saved-waypoints', () => {
          if (!popupPinned) popupTimer = setTimeout(() => popup?.remove(), 300)
        })
        map.on('click', 'saved-waypoints', (event) => {
          const matches = waypointDetails(event, true)
          if (matches) emit('select-waypoints', matches.map((point) => point.id))
        })
        map.on('click', 'waypoint-clusters', (event) => {
          const feature = event.features?.[0]
          if (!feature) return
          const version = revision
          const source = map.getSource('waypoints')
          source.getClusterLeaves(feature.properties.cluster_id, feature.properties.point_count, 0, (failure, leaves) => {
            if (disposed || revision !== version) return
            if (failure) {
              selectionError.value = 'This waypoint group could not open. Try again or use the waypoint list below.'
              return
            }
            const points = leaves.map(leaf => props.waypoints.find(point => point.id === Number(leaf.properties.waypoint_id))).filter(Boolean)
            emit('select-waypoints', points.map(point => point.id))
            if (points.length && points.every(point => point.latitude === points[0].latitude && point.longitude === points[0].longitude)) {
              waypointDetails({ features: [{ properties: { waypoint_id: points[0].id } }] }, true)
            } else {
              source.getClusterExpansionZoom(feature.properties.cluster_id, (zoomFailure, zoom) => {
                if (!zoomFailure && !disposed && revision === version) map.easeTo({ center: feature.geometry.coordinates, zoom: Math.min(zoom, 19) })
              })
            }
          })
        })
        function showDetails(event, pinned = false, linkedPoint = null) {
          if (!props.showPointDetails) return
          clearTimeout(popupTimer)
          popupPinned = pinned
          const id = Number(event?.features?.[0]?.properties.catch_id)
          const point = linkedPoint || props.points.find((fish) => fish.id === id)
          if (!point) return
          const matches = catchesAtPoint(props.points, [point.longitude, point.latitude])
          const content = document.createElement('div')
          content.className = 'catch-popup'
          const title = document.createElement('strong')
          title.textContent = point.species_name || 'Catch location'
          content.appendChild(title)
          {
            const details = document.createElement('div')
            details.textContent = [point.date, point.lure_label].filter(Boolean).join(' · ')
            content.appendChild(details)
          }
          if (point.waypoint_name) {
            const waypointName = document.createElement('div')
            waypointName.textContent = `Waypoint: ${point.waypoint_name}`
            content.appendChild(waypointName)
          }
          if (matches.length > 1) {
            const group = document.createElement('div')
            group.textContent = `${matches.length} catches at this location`
            content.appendChild(group)
          }
          const hint = document.createElement('div')
          hint.textContent = 'Select to see catch details below'
          content.appendChild(hint)
          const linked = props.editableWaypoints.find(item => item.id === point.waypoint_id)
          if (linked) {
            const actions = document.createElement('div')
            actions.className = 'catch-popup-actions'
            for (const [label, action] of [['Edit', 'edit-waypoint'], ['Delete', 'delete-waypoint']]) {
              const button = document.createElement('button')
              button.type = 'button'
              button.className = action === 'edit-waypoint' ? 'waypoint-popup-edit' : 'waypoint-popup-delete'
              button.textContent = label
              button.setAttribute('aria-label', `${label} ${linked.name}`)
              button.addEventListener('click', () => { popupPinned = false; popup?.remove(); emit(action, linked) })
              actions.appendChild(button)
            }
            content.appendChild(actions)
          }
          popup ||= new mapbox.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: 'none', className: 'location-popup' })
          popup.setLngLat([point.longitude, point.latitude]).setDOMContent(content).addTo(map)
        }
        showLinkedPopup = (point) => showDetails(null, true, point)
        map.on('mouseenter', 'catch-points', showDetails)
        map.on('mouseleave', 'catch-points', () => { if (!popupPinned) popup?.remove() })
        map.on('click', 'catch-points', (event) => {
          showDetails(event, true)
          // Rendered tile geometry can be quantized; select by stable ID first.
          const id = Number(event?.features?.[0]?.properties.catch_id)
          const point = props.points.find((fish) => fish.id === id)
          if (point)
            emit(
              'select',
              catchesAtPoint(props.points, [point.longitude, point.latitude]).map(
                (fish) => fish.id,
              ),
            )
        })
        map.on('click', 'clusters', (event) => {
          const feature = event.features?.[0]
          if (!feature) return
          const version = revision
          const source = map.getSource('catches')
          source.getClusterLeaves(
            feature.properties.cluster_id,
            feature.properties.point_count,
            0,
            (failure, leaves) => {
              if (disposed || revision !== version) return
              if (failure) {
                selectionError.value =
                  'This group could not open. Try again or use the catch list below.'
                return
              }
              emit(
                'select',
                leaves.map((leaf) => leaf.properties.catch_id),
              )
            },
          )
          source.getClusterExpansionZoom(feature.properties.cluster_id, (failure, zoom) => {
            if (!failure && !disposed && revision === version)
              map.easeTo({ center: feature.geometry.coordinates, zoom: Math.min(zoom, 19) })
          })
        })
        for (const layer of ['clusters', 'catch-points', 'waypoint-clusters', 'saved-waypoints']) {
          map.on('mouseenter', layer, () => {
            map.getCanvas().style.cursor = 'pointer'
          })
          map.on('mouseleave', layer, () => {
            map.getCanvas().style.cursor = ''
          })
        }
        refresh = update
        update()
        loading.value = false
        error.value = ''
      })
      map.on('error', () => {
        if (!disposed) {
          clearTimeout(timeout)
          loading.value = false
          error.value = 'The map couldn’t load. Please try again.'
        }
      })
      timeout = setTimeout(() => {
        loading.value = false
        error.value = 'The map is taking too long to load. Please try again.'
      }, 15000)
      observer = new ResizeObserver(() => map.resize())
      observer.observe(element)
    } catch {
      if (!disposed) {
        loading.value = false
        error.value = 'The map couldn’t load in this browser. Please try again.'
      }
    }
  },
  { flush: 'post' },
)
</script>

<template>
  <div class="map-frame" :class="{ 'map-frame--large': large }">
    <div v-if="(!hasPosition && !hasShownMap) || !accessToken" class="map-message" role="status">
      <MapPin :size="36" aria-hidden="true" />
      <h3>{{ !hasPosition ? 'No saved coordinates found' : 'Map unavailable' }}</h3>
      <p v-if="hasPosition">
        The interactive map is not available. Saved catch details remain available below.
      </p>
    </div>
    <template v-else>
      <div ref="container" class="map-canvas" role="region" :aria-label="label" />
      <div v-if="loading || error" class="map-overlay" :role="error ? 'alert' : 'status'">
        <p>{{ error || 'Loading map…' }}</p>
        <AppButton v-if="error" variant="secondary" @click="attempt++">Retry map</AppButton>
      </div>
    </template>
  </div>
  <p v-if="selectionError" class="error-message" role="status">{{ selectionError }}</p>
</template>

<style scoped>
.map-frame {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #edf2f7;
}
.map-frame :deep(.location-popup .mapboxgl-popup-content) {
  padding: 0;
  overflow: hidden;
  border: 1px solid #d9e4ec;
  border-radius: 12px;
  box-shadow: 0 8px 28px #17324d38;
}
.map-frame :deep(.waypoint-popup) {
  box-sizing: border-box;
  width: min(260px, 70vw);
  max-height: 260px;
  overflow-y: auto;
  padding: 14px 16px 12px;
  color: #17324d;
  font: 13px/1.45 system-ui, sans-serif;
}
.map-frame :deep(.catch-popup) { padding: 12px 14px; color: #17324d; font: 13px/1.5 system-ui, sans-serif; }
.map-frame :deep(.catch-popup-actions) { display: flex; gap: 8px; margin-top: 10px; }
.map-frame :deep(.waypoint-popup-header) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.map-frame :deep(.waypoint-popup-eyebrow) {
  color: #286989;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.map-frame :deep(.waypoint-popup-row) {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid #e8eef2;
  overflow-wrap: anywhere;
}
.map-frame :deep(.waypoint-popup-title) { font-size: 16px; line-height: 1.3; }
.map-frame :deep(.waypoint-popup-notes) { margin-top: 5px; color: #536b7b; white-space: pre-wrap; }
.map-frame :deep(.waypoint-popup-catch) { margin-top: 6px; color: #536b7b; font-size: 12px; }
.map-frame :deep(.waypoint-popup-coordinates) { padding-top: 10px; color: #647b8a; font-size: 11px; font-variant-numeric: tabular-nums; }
.map-frame :deep(.waypoint-popup-edit),
.map-frame :deep(.waypoint-popup-delete),
.map-frame :deep(.waypoint-popup-close) {
  flex: none;
  border: 0;
  color: #075ca8;
  cursor: pointer;
}
.map-frame :deep(.waypoint-popup-row > div:first-child) { min-width: 0; flex: 1; }
.map-frame :deep(.waypoint-popup-actions) { display: flex; flex-direction: column; gap: 6px; flex: none; }
.map-frame :deep(.waypoint-popup-edit),
.map-frame :deep(.waypoint-popup-delete) {
  min-width: 58px;
  min-height: 36px;
  padding: 6px 8px;
  border-radius: 8px;
  background: #eaf3f8;
  font-size: 12px;
  font-weight: 600;
}
.map-frame :deep(.waypoint-popup-delete) { color: #a52727; background: #fff0ef; }
.map-frame :deep(.waypoint-popup-close) {
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 8px;
  background: #f1f5f7;
  color: #536b7b;
  font-size: 22px;
  line-height: 1;
}
.map-frame :deep(.waypoint-popup button:hover) { background: #dcecf4; }
.map-frame :deep(.waypoint-popup button:focus-visible) {
  outline: 2px solid #075ca8;
  outline-offset: 2px;
}
.map-canvas,
.map-message {
  width: 100%;
  height: 420px;
}
.map-frame--large .map-canvas,
.map-frame--large .map-message {
  height: clamp(420px, 65dvh, 800px);
}
.map-message {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 24px;
  text-align: center;
  color: var(--muted);
}
.map-message p {
  font-size: 13px;
  line-height: 1.7;
}
.map-overlay {
  position: absolute;
  top: 16px;
  left: 16px;
  right: 56px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  padding: 14px;
  font-size: 13px;
  box-shadow: 0 3px 12px #192b431a;
}
.map-overlay .button {
  margin-top: 12px;
}
@media (max-width: 600px) {
  .map-canvas,
  .map-message {
    height: 330px;
  }
}
</style>
