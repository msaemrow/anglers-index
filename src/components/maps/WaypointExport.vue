<script setup>
import { ref } from 'vue'
import AppButton from '@/components/ui/AppButton.vue'
import { waypointGpx } from '@/utils/waypointGpx'

const props = defineProps({ all: { type: Array, required: true }, filtered: { type: Array, required: true }, disabled: Boolean })
const error = ref('')
const notice = ref('')
function download(points, scope) {
  error.value = notice.value = ''
  if (!points.length || props.disabled) return
  try {
    const blob = new Blob([waypointGpx(points)], { type: 'application/gpx+xml' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `anglers-index-waypoints-${scope}.gpx`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    notice.value = `Exported ${points.length} saved waypoint${points.length === 1 ? '' : 's'}.`
  } catch (failure) { error.value = failure.message }
}
</script>
<template>
  <div class="export">
    <details>
      <summary>Export saved waypoints</summary>
      <div class="options">
        <AppButton variant="secondary" :disabled="disabled || !all.length" @click="download(all, 'all')">Export all ({{ all.length }})</AppButton>
        <AppButton variant="secondary" :disabled="disabled || !filtered.length" @click="download(filtered, 'filtered')">Export shown ({{ filtered.length }})</AppButton>
      </div>
    </details>
    <p v-if="error" class="message" role="alert">{{ error }}</p>
    <p v-if="notice" class="message" role="status">{{ notice }}</p>
  </div>
</template>
<style scoped>
.export { position: relative; }
summary { cursor: pointer; padding: 8px; color: var(--blue); font-size: 12px; font-weight: 600; }
.options, .message { position: absolute; right: 0; top: 100%; z-index: 6; min-width: 190px; padding: 10px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-control); box-shadow: 0 3px 12px #192b431a; }
.options { display: grid; gap: 6px; }
.message { top: calc(100% + 8px); }
</style>
