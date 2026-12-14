<script setup>
import { ref, watch } from 'vue'
import AppNavbar from '@/components/AppNavbar.vue'
import CatchLocationExport from '@/components/catches/CatchLocationExport.vue'
import PageLayout from '@/components/ui/PageLayout.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SignInPanel from '@/components/SignInPanel.vue'
import { useSession } from '@/composables/useSession'
import CatchWaypointMap from '@/components/maps/CatchWaypointMap.vue'
import { getWaypoints } from '@/api/waypoints'
import WaypointImport from '@/components/maps/WaypointImport.vue'
import WaypointEditor from '@/components/maps/WaypointEditor.vue'
import WaypointExport from '@/components/maps/WaypointExport.vue'
import AppButton from '@/components/ui/AppButton.vue'

const { user, token, signingIn, signIn, signOut, sessionError } = useSession()
const loginError = ref('')
const waypoints = ref([])
const waypointError = ref('')
const waypointLoading = ref(false)
const editor = ref(null)
const waypointAttempt = ref(0)
watch([token, waypointAttempt], async ([session], _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  waypoints.value = []
  waypointError.value = ''
  waypointLoading.value = !!session
  if (!session) return
  try {
    const data = await getWaypoints(session, controller.signal)
    if (!controller.signal.aborted) waypoints.value = data
  } catch (failure) {
    if (!controller.signal.aborted) waypointError.value = failure.message
  } finally {
    if (!controller.signal.aborted) waypointLoading.value = false
  }
}, { immediate: true })
async function handleSignIn(credentials) {
  loginError.value = ''
  try {
    await signIn(credentials)
  } catch (failure) {
    if (failure.name !== 'AbortError') loginError.value = failure.message
  }
}
</script>

<template>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <AppNavbar :user="user" :session-error="sessionError" @sign-out="signOut" />
  <PageLayout v-if="user" id="main-content" class="waypoints-page header-page">
    <p v-if="waypointError" role="alert">Saved waypoints couldn’t load. {{ waypointError }} <button type="button" @click="waypointAttempt++">Retry</button></p>
    <WaypointEditor ref="editor" :token="token" @changed="waypointAttempt++" />
    <CatchWaypointMap :token="token" :username="user.username" :waypoints="waypoints" @edit-waypoint="editor.open($event)">
      <template #header="{ filters, disabled, shownWaypoints }">
        <PageHeader title="Waypoints">
          <AppButton variant="secondary" @click="editor.open()">Add waypoint</AppButton>
          <WaypointImport :token="token" :waypoints="waypoints" :disabled="waypointLoading || !!waypointError" @imported="waypointAttempt++" />
          <WaypointExport :all="waypoints" :filtered="shownWaypoints" :disabled="waypointLoading || !!waypointError" />
          <CatchLocationExport :token="token" :filters="filters" :disabled="disabled" />
        </PageHeader>
      </template>
    </CatchWaypointMap>
  </PageLayout>
  <PageLayout v-else id="main-content" variant="sign-in">
    <SignInPanel :busy="signingIn" :error="loginError" @submit="handleSignIn" />
  </PageLayout>
</template>

<style scoped>
.waypoints-page {
  gap: 12px;
}
.waypoints-page :deep(.page-header) {
  flex-wrap: nowrap;
}
.waypoints-page :deep(.page-actions) {
  margin-left: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
}
@media (max-width: 600px) {
  .waypoints-page :deep(.page-header) { flex-wrap: wrap; }
}
</style>
