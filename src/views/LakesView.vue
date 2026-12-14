<script setup>
import CollapsibleFilters from '@/components/ui/CollapsibleFilters.vue'
import PageLayout from '@/components/ui/PageLayout.vue'
import StatusMessage from '@/components/ui/StatusMessage.vue'

import { LABELS, EVENTS } from '@/constants'

import PageHeader from '@/components/ui/PageHeader.vue'
import SearchSelect from '@/components/ui/SearchSelect.vue'
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { Plus } from '@lucide/vue'
import AppNavbar from '@/components/AppNavbar.vue'
import AppButton from '@/components/ui/AppButton.vue'
import ContentPanel from '@/components/ui/ContentPanel.vue'
import DataTable from '@/components/ui/DataTable.vue'
import LakeEditor from '@/components/lakes/LakeEditor.vue'
import { useSession } from '@/composables/useSession'
import { getLakes, getLakeUsage } from '@/api/lakes'

const { user, token, signOut, sessionError } = useSession()
const editor = ref(null)
const notice = ref('')
watch(token, () => {
  editor.value = null
})
const lakes = ref([])
const loading = ref(true)
const error = ref('')
const attempt = ref(0)
const search = ref('')
const state = ref('')
const county = ref('')
const town = ref('')
const options = (items, field) => [...new Set(items.map((lake) => lake[field]).filter(Boolean))]
  .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
const states = computed(() => options(lakes.value, 'state'))
const counties = computed(() => options(lakes.value.filter(lake => !state.value || lake.state === state.value), 'county'))
const towns = computed(() => options(lakes.value.filter(lake => (!state.value || lake.state === state.value) && (!county.value || lake.county === county.value)), 'nearest_town'))
const selectOptions = (values) => [{ value: '', label: 'All' }, ...values.map(value => ({ value, label: value }))]
const stateOptions = computed(() => selectOptions(states.value))
const countyOptions = computed(() => selectOptions(counties.value))
const townOptions = computed(() => selectOptions(towns.value))
watch(state, () => { county.value = ''; town.value = '' })
watch(county, () => { town.value = '' })
const rows = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return lakes.value.filter(lake =>
    (!state.value || lake.state === state.value) &&
    (!county.value || lake.county === county.value) &&
    (!town.value || lake.nearest_town === town.value) &&
    (!query || lake.name?.toLocaleLowerCase().includes(query)),
  ).sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' }) || a.id - b.id)
})

const columns = [
  { key: 'name', label: 'Lake' },
  { key: 'last_caught', label: 'Last caught', numeric: true },
  { key: 'nearest_town', label: 'Nearest town' },
  { key: 'county', label: 'County' },
  { key: 'state', label: 'State' },
  { key: 'actions', label: '', sortable: false },
]
function saved(lake) {
  const editing = Boolean(editor.value?.lake)
  lakes.value = editing
    ? lakes.value.map((item) => (String(item.id) === String(lake.id) ? { ...item, ...lake } : item))
    : [...lakes.value, lake]
  editor.value = null
  clearFilters()
  notice.value = `${lake.name} ${editing ? 'updated' : 'added'}.`
}
function clearFilters() {
  search.value = ''
  state.value = ''
  county.value = ''
  town.value = ''
}
watch(
  attempt,
  async (_, __, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    loading.value = true
    error.value = ''
    try {
      const [data, usage] = await Promise.all([
        getLakes(token.value, controller.signal),
        getLakeUsage(token.value, controller.signal),
      ])
      const byLake = new Map(usage.map(item => [String(item.lake_id), item]))
      if (!controller.signal.aborted) lakes.value = data.map(lake => ({ ...lake, ...(byLake.get(String(lake.id)) || {}) }))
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
  <a class="skip-link" href="#main-content">Skip to content</a>
  <AppNavbar :user="user" :session-error="sessionError" @[EVENTS.SIGN_OUT]="signOut" />
  <PageLayout id="main-content" class="list-page compact-list" :aria-busy="loading">
    <p v-if="notice" class="save-notice" role="status">{{ notice }}</p>
    <p v-if="sessionError" class="error-message" role="alert">
      {{ sessionError }} <RouterLink to="/dashboard">Go to dashboard</RouterLink>
    </p>
    <PageHeader
      title="Lakes"
      :count-text="
        !loading && !error
          ? `${lakes.length.toLocaleString()} ${lakes.length === 1 ? 'lake' : 'lakes'}`
          : ''
      "
    >
      <AppButton v-if="user?.is_admin" :disabled="loading" @click="editor = { lake: null }"
        ><Plus :size="16" aria-hidden="true" />{{ LABELS.ADD_LAKE }}</AppButton
      >
    </PageHeader>
    <StatusMessage as="div" variant="loading" v-if="loading" class="loading-state" role="status">
      <span class="loading-line" aria-hidden="true" />
      <p>Loading lakes…</p>
      <div class="skeleton-grid" aria-hidden="true">
        <div v-for="i in 3" :key="i" class="skeleton" />
      </div>
    </StatusMessage>
    <ContentPanel v-else-if="error" title="The lake directory couldn’t load"
      ><p role="alert" class="error-message">{{ error }}</p>
      <AppButton @click="attempt++">{{ LABELS.TRY_AGAIN }}</AppButton></ContentPanel
    >
    <ContentPanel
      v-else-if="!lakes.length"
      title="No lakes yet"
      description="Lakes will appear here when added to the directory."
    />
    <ContentPanel v-else title="Lake directory" hide-header>
      <DataTable
        :rows="rows"
        :columns="columns"
        caption="Lake directory"
        :mobile-row-to="(row) => ({ name: 'lake', params: { id: row.id } })"
        mobile-title-key="name"
        initial-sort="last_caught"
        initial-direction="desc"
      >
        <template #filters>
          <CollapsibleFilters :active-count="[search, state, county, town].filter(Boolean).length">
            <div class="toolbar">
              <label class="search"
                >Search lakes<input
                  v-model="search"
                  type="search"
                  placeholder="Search by lake name"
              /></label>
              <SearchSelect v-model="state" class="location-filter" label="State" :options="stateOptions" placeholder="All" />
              <SearchSelect v-model="county" class="location-filter" label="County" :options="countyOptions" placeholder="All" />
              <SearchSelect v-model="town" class="location-filter" label="City / nearest town" :options="townOptions" placeholder="All" />
              <AppButton class="clear-filters" :disabled="![search, state, county, town].some(Boolean)" variant="secondary" @click="clearFilters"
                >Clear filters</AppButton
              >
            </div>
          </CollapsibleFilters>
        </template>
        <template #cell-name="{ row }"
          ><RouterLink class="lake-link" :to="{ name: 'lake', params: { id: row.id } }">{{
            row.name || 'Unnamed lake'
          }}</RouterLink><span v-if="row.catch_count > 0" class="catch-count"> ({{ row.catch_count }}<span class="catch-label"> {{ row.catch_count === 1 ? 'catch' : 'catches' }}</span>)</span></template
        >
        <template #cell-last_caught="{ row }">
          {{ row.last_caught != null ? new Date(row.last_caught * 1000).toLocaleDateString() : '—' }}
        </template>
        <template #cell-actions="{ row }">
          <AppButton
            class="card-view-action"
            variant="link"
            :to="{ name: 'lake', params: { id: row.id } }"
            :aria-label="`View ${row.name || 'lake'} details`"
          >
            {{ LABELS.VIEW }}
          </AppButton>
        </template>
      </DataTable>
      <StatusMessage
        as="div"
        variant="empty"
        v-if="!rows.length"
        class="empty-message"
        role="status"
      >
        <h3>No matching lakes</h3>
        <p>Try another search or clear your filters.</p>
      </StatusMessage>
    </ContentPanel>
    <LakeEditor
      v-if="editor && user?.is_admin"
      :lake="editor.lake"
      :token="token"
      @[EVENTS.CLOSE]="editor = null"
      @[EVENTS.SAVED]="saved"
    />
  </PageLayout>
</template>

<style scoped>
.save-notice {
  color: var(--success-text);
  background: var(--success-background);
  border: 1px solid var(--success-border);
  border-radius: var(--radius-control);
  padding: 14px;
  font-size: 13px;
}
.page-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  width: 100%;
  gap: 18px;
  margin-bottom: 22px;
}
.toolbar label {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
}
.list-page.compact-list :deep(.search) {
  flex: 1 1 0;
  min-width: 0;
  max-width: none;
}
.clear-filters {
  flex: 0 0 auto;
}
.location-filter {
  flex: 0 0 180px;
  width: 180px;
}
.location-filter :deep(input) {
  min-height: 42px;
}
.search input {
  width: 100%;
  min-height: 42px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  color: var(--navy);
  background: var(--surface);
  font-size: 13px;
}
.catch-count { color: var(--muted); font-size: 12px; }
.lake-link {
  font-weight: 600;
}
.lake-link:hover {
  text-decoration: underline;
}
.empty-message p {
  margin-top: 8px;
}
@media (max-width: 800px) {
  .catch-label { display: none; }
}
@media (max-width: 650px) {
  .page-header {
    flex-direction: column;
    align-items: flex-start;
  }
  .toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }
  .location-filter {
    flex-basis: auto;
    width: 100%;
  }
  .search {
    flex-basis: auto;
    width: 100%;
  }
}
</style>
