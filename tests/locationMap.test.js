import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import { createRenderer, computed, ref, watch, nextTick } from 'vue'
import {
  catchFeatures,
  accuracyFeature,
  catchBounds,
  catchesAtPoint,
} from '../src/utils/catchMap.js'

const { descriptor } = parse(
  readFileSync(new URL('../src/components/maps/LocationMap.vue', import.meta.url), 'utf8'),
)
const source = compileScript(descriptor, { id: 'map-test' })
  .content.replace(/^import .* from .*$/gm, '')
  .replace('import.meta.env.VITE_MAPBOX_ACCESS_TOKEN?.trim()', "'test-public-token'")
  .replace("import('mapbox-gl/esm')", 'Promise.resolve(mapboxModule)')
  .replace("import('mapbox-gl/dist/mapbox-gl.css')", 'Promise.resolve({})')
  .replace('export default', 'return')
const renderer = createRenderer({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  insert() {},
  remove() {},
  setText() {},
  setElementText() {},
  patchProp() {},
  parentNode: () => null,
  nextSibling: () => null,
})
const fish = (id) => ({ id, latitude: 42.123456, longitude: -93.123456 })
async function mount(t, points = [fish(17), fish(18)], waypoints = []) {
  let instance
  let popup
  const fakeDocument = {
    handlers: {},
    addEventListener(event, handler) { this.handlers[event] = handler },
    removeEventListener(event) { delete this.handlers[event] },
    createElement(tag) {
      return { tag, children: [], attributes: {}, handlers: {}, appendChild(child) { this.children.push(child) }, append(...children) { this.children.push(...children) }, setAttribute(key, value) { this.attributes[key] = value }, addEventListener(event, handler) { this.handlers[event] = handler } }
    },
  }
  class Map {
    constructor() {
      instance = this
      this.events = {}
      this.sources = {}
      this.layers = []
      this.canvas = { style: {} }
    }
    addControl() {}
    on(event, layer, handler) {
      const key = typeof layer === 'function' ? event : `${event}:${layer}`
      const listener = typeof layer === 'function' ? layer : handler
      const previous = this.events[key]
      this.events[key] = previous ? (...args) => { previous(...args); listener(...args) } : listener
    }
    addSource(id, options) {
      this.sources[id] = {
        ...options,
        setData(data) {
          this.data = data
        },
        getClusterLeaves(...args) {
          this.leaves = args.at(-1)
        },
        getClusterExpansionZoom(...args) {
          this.expansion = args.at(-1)
        },
      }
    }
    getSource(id) {
      return this.sources[id]
    }
    addLayer(layer) {
      this.layers.push(layer)
    }
    getCanvas() {
      return this.canvas
    }
    fitBounds(bounds) {
      this.bounds = bounds
    }
    jumpTo(options) { this.camera = options }
    easeTo(options) {
      this.camera = options
    }
    resize() {}
    remove() {
      this.removed = true
    }
  }
  const mapbox = { Map, NavigationControl: class {}, Popup: class {
    constructor() { popup = this }
    setLngLat() { return this }
    setDOMContent(content) { this.content = content; return this }
    addTo() { return this }
    remove() { this.removed = true }
    getElement() { return { contains: target => target === this.content } }
  } }
  const Observer = class {
    observe() {}
    disconnect() {}
  }
  const component = new Function(
    'computed',
    'ref',
    'watch',
    'catchFeatures',
    'accuracyFeature',
    'catchBounds',
    'catchesAtPoint',
    'MapPin',
    'AppButton',
    'mapboxModule',
    'ResizeObserver',
    'document',
    source,
  )(
    computed,
    ref,
    watch,
    catchFeatures,
    accuracyFeature,
    catchBounds,
    catchesAtPoint,
    {},
    {},
    mapbox,
    Observer,
    fakeDocument,
  )
  let state
  const setup = component.setup
  component.setup = (props, context) => {
    state = setup(props, context)
    return state
  }
  component.render = () => null
  const selections = []
  const edits = []
  const waypointSelections = []
  const deletions = []
  const app = renderer.createApp(component, { points, waypoints, onSelect: (ids) => selections.push(ids), onSelectWaypoints: (ids) => waypointSelections.push(ids), onEditWaypoint: (point) => edits.push(point), onDeleteWaypoint: (point) => deletions.push(point) })
  const vm = app.mount({})
  let mounted = true
  const unmount = () => {
    if (mounted) {
      app.unmount()
      mounted = false
    }
  }
  t.after(unmount)
  state.container.value = {}
  await nextTick()
  await nextTick()
  instance.events.load()
  return { instance, state, props: vm.$.props, selections, edits, deletions, waypointSelections, fakeDocument, getPopup: () => popup, unmount }
}

test('popup edit buttons select the correct waypoint when locations overlap', async (t) => {
  const points = [
    { id: 1, name: 'Reef', notes: 'Deep', latitude: 42, longitude: -93 },
    { id: 2, name: 'Ramp', notes: '', latitude: 42, longitude: -93 },
  ]
  const { instance, edits, getPopup } = await mount(t, [], points)
  instance.events['click:saved-waypoints']({ features: [{ properties: { waypoint_id: 1 } }] })
  const content = getPopup().content
  assert.equal(content.children[0].children[0].textContent, '2 saved waypoints')
  const edit = content.children[2].children[1].children[0]
  assert.equal(edit.attributes['aria-label'], 'Edit Ramp')
  edit.handlers.click()
  assert.equal(edits[0], points[1])
  assert.equal(getPopup().removed, true)
})

test('selected lake centers the map even with distant saved waypoints and remains centered as points change', async (t) => {
  const { instance, props } = await mount(t, [], [{ id: 1, name: 'Distant', latitude: 42, longitude: -93 }])
  props.focus = [-95, 47]
  await nextTick()
  assert.deepEqual(instance.camera, { center: [-95, 47], zoom: 12 })
  instance.camera = { center: [-95.1, 47.1], zoom: 14 }
  props.points = [fish(99)]
  await nextTick()
  assert.equal(instance.camera.zoom, 14)
  props.focus = [-96, 48]
  await nextTick()
  assert.deepEqual(instance.camera, { center: [-96, 48], zoom: 12 })
})

test('map layers cluster catches and select all coincident catches using IDs, not rounded tile geometry', async (t) => {
  const { instance, selections } = await mount(t)
  assert.equal(instance.sources.catches.cluster, true)
  assert.ok(instance.layers.find((layer) => layer.id === 'cluster-count'))
  instance.events['click:catch-points']({
    features: [{ properties: { catch_id: 17 }, geometry: { coordinates: [-93.1234, 42.1234] } }],
  })
  assert.deepEqual(selections, [[17, 18]])
})
test('cluster selection opens catch details and zooms; stale callbacks after filtering are ignored', async (t) => {
  const { instance, props, selections } = await mount(t)
  const event = {
    features: [
      { properties: { cluster_id: 1, point_count: 2 }, geometry: { coordinates: [-93, 42] } },
    ],
  }
  instance.events['click:clusters'](event)
  instance.sources.catches.leaves(null, [
    { properties: { catch_id: 17 } },
    { properties: { catch_id: 18 } },
  ])
  instance.sources.catches.expansion(null, 16)
  assert.deepEqual(selections, [[17, 18]])
  assert.equal(instance.camera.zoom, 16)
  instance.events['click:clusters'](event)
  const late = instance.sources.catches.leaves
  props.points = [fish(99)]
  await nextTick()
  late(null, [{ properties: { catch_id: 17 } }])
  assert.equal(selections.length, 1)
  assert.equal(instance.sources.catches.data.features[0].properties.catch_id, 99)
})
test('unmount removes the map and ignores outstanding cluster responses', async (t) => {
  const { instance, selections, unmount } = await mount(t)
  instance.events['click:clusters']({
    features: [
      { properties: { cluster_id: 1, point_count: 2 }, geometry: { coordinates: [-93, 42] } },
    ],
  })
  const late = instance.sources.catches.leaves
  unmount()
  late(null, [{ properties: { catch_id: 17 } }])
  assert.equal(instance.removed, true)
  assert.equal(selections.length, 0)
})

test('saved waypoint clusters select coincident points and outside taps close their popup', async (t) => {
  const points = [{ id: 1, name: 'Reef', latitude: 42, longitude: -93 }, { id: 2, name: 'Ramp', latitude: 42, longitude: -93 }];
  const { instance, waypointSelections, fakeDocument, getPopup, unmount } = await mount(t, [], points);
  assert.equal(instance.sources.waypoints.cluster, true);
  assert.ok(instance.layers.some(layer => layer.id === 'waypoint-cluster-count'));
  instance.events['click:waypoint-clusters']({ features: [{ properties: { cluster_id: 7, point_count: 2 }, geometry: { coordinates: [-93, 42] } }] });
  instance.sources.waypoints.leaves(null, [{ properties: { waypoint_id: 1 } }, { properties: { waypoint_id: 2 } }]);
  assert.deepEqual(waypointSelections[0], [1, 2]);
  assert.ok(getPopup());
  fakeDocument.handlers.pointerdown({ target: getPopup().content });
  assert.notEqual(getPopup().removed, true);
  fakeDocument.handlers.pointerdown({ target: {} });
  assert.equal(getPopup().removed, true);
  unmount();
  assert.equal(fakeDocument.handlers.pointerdown, undefined);
});

test('linking updates map sources without changing the current viewport', async (t) => {
  const { instance, props } = await mount(t, [fish(1)], [{ id: 2, name: 'Reef', latitude: 42, longitude: -93 }]);
  instance.bounds = 'user view';
  instance.camera = { zoom: 18 };
  props.preserveViewport = true;
  props.points = [fish(1), { id: 3, latitude: 42, longitude: -93 }];
  await nextTick();
  props.waypoints = [];
  await nextTick();
  assert.equal(instance.bounds, 'user view');
  assert.equal(instance.camera.zoom, 18);
  assert.notEqual(instance.removed, true);
  assert.equal(instance.sources.catches.data.features.length, 2);
  assert.equal(instance.sources.waypoints.data.features.length, 0);
});

test('linking through the waypoints page keeps the same map and view through separate updates', async (t) => {
  const { instance, props } = await mount(t, [fish(1)], [{ id: 9, name: 'Reef', notes: '', latitude: 42, longitude: -93 }])
  props.preserveViewport = true
  const pageDescriptor = parse(readFileSync(new URL('../src/views/WaypointsView.vue', import.meta.url), 'utf8')).descriptor
  const pageSource = compileScript(pageDescriptor, { id: 'waypoint-page-test' }).content
    .replace(/^import .* from .*$/gm, '').replace('export default', 'return')
  let fetches = 0
  const component = new Function('ref', 'watch', 'useSession', 'getWaypoints', 'deleteWaypoint', 'AppNavbar', 'CatchLocationExport', 'PageLayout', 'PageHeader', 'SignInPanel', 'CatchWaypointMap', 'WaypointImport', 'WaypointEditor', 'WaypointExport', 'AppButton', 'ConfirmDialog', pageSource)(
    ref, watch, () => ({ user: ref({ user_id: 7 }), token: ref('session'), signingIn: ref(false), signIn() {}, signOut() {}, sessionError: ref('') }),
    async () => { fetches++; return [{ id: 9, name: 'Reef', notes: '', latitude: 42, longitude: -93 }] }, async () => {},
    {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {},
  )
  let state
  const setup = component.setup
  component.setup = (pageProps, context) => { state = setup(pageProps, context); return state }
  component.render = () => null
  const app = renderer.createApp(component)
  app.mount({})
  t.after(() => app.unmount())
  await new Promise(resolve => setImmediate(resolve))
  state.waypointMap.value = { applyLinkedCatch(fish, location) {
    props.points = [...props.points, { id: fish.id, latitude: location.latitude, longitude: location.longitude }]
  } }
  const stop = watch(state.waypoints, value => {
    props.waypoints = value.filter(point => !point.linked_catch_id)
  })
  t.after(stop)
  instance.bounds = 'user view'
  instance.camera = { zoom: 18 }
  state.waypointLinked({ waypointId: 9, waypointName: 'Reef', catch: { id: 3 }, location: { latitude: 42, longitude: -93, waypoint_id: 9 } })
  await nextTick()
  await nextTick()
  assert.equal(fetches, 1)
  assert.equal(state.waypointAttempt.value, 0)
  assert.equal(state.waypoints.value[0].linked_catch_id, 3)
  assert.equal(instance.bounds, 'user view')
  assert.equal(instance.camera.zoom, 18)
  assert.notEqual(instance.removed, true)
  assert.equal(instance.sources.catches.data.features.length, 2)
  assert.equal(instance.sources.waypoints.data.features.length, 0)
})

test('saved link opens a catch popup with the waypoint and catch details without changing the view', async (t) => {
  const { instance, state, props, getPopup } = await mount(t, [], []);
  props.showPointDetails = true;
  props.preserveViewport = true;
  props.editableWaypoints = [{ id: 9, name: 'Reef', latitude: 42, longitude: -93 }];
  await nextTick();
  instance.bounds = 'user view';
  instance.camera = { zoom: 18 };
  state.openLinkedCatch({ id: 3, waypoint_id: 9, waypoint_name: 'Reef', species_name: 'Bass', date: '2026-01-02', lure_label: 'Spoon', latitude: 42, longitude: -93 });
  const content = getPopup().content;
  assert.equal(content.children[0].textContent, 'Bass');
  assert.equal(content.children[1].textContent, '2026-01-02 · Spoon');
  assert.equal(content.children[2].textContent, 'Waypoint: Reef');
  assert.equal(content.children[4].children[0].attributes['aria-label'], 'Edit Reef');
  assert.equal(instance.bounds, 'user view');
  assert.equal(instance.camera.zoom, 18);
});

test('reopening a waypoint shows its linked catch even when catch markers are filtered out', async (t) => {
  const point = { id: 9, name: 'Reef', notes: '', linked_catch_id: 3, latitude: 42, longitude: -93 };
  const { instance, props, getPopup } = await mount(t, [], [point]);
  props.linkedCatches = [{ id: 3, species_name: 'Bass', date: '2026-01-02', lure_label: 'Spoon' }];
  await nextTick();
  instance.events['click:saved-waypoints']({ features: [{ properties: { waypoint_id: 9 } }] });
  const detail = getPopup().content.children[1].children[0];
  assert.equal(detail.children[0].textContent, 'Reef');
  assert.equal(detail.children[1].textContent, 'Catch · Bass · 2026-01-02 · Spoon');
});

test('reopening a linked catch marker shows waypoint and catch details', async (t) => {
  const fish = { id: 3, waypoint_id: 9, waypoint_name: 'Reef', species_name: 'Bass', date: '2026-01-02', lure_label: 'Spoon', latitude: 42, longitude: -93 };
  const { instance, props, getPopup } = await mount(t, [fish]);
  props.showPointDetails = true;
  props.editableWaypoints = [{ id: 9, name: 'Reef', linked_catch_id: 3, latitude: 42, longitude: -93 }];
  await nextTick();
  instance.events['click:catch-points']({ features: [{ properties: { catch_id: 3 } }] });
  const content = getPopup().content;
  assert.equal(content.children[0].textContent, 'Bass');
  assert.equal(content.children[1].textContent, '2026-01-02 · Spoon');
  assert.equal(content.children[2].textContent, 'Waypoint: Reef');
});
