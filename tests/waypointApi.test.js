import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mockApi } from './helpers/mockApi.js'
import { saveWaypoint, deleteWaypoint } from '../src/api/waypoints.js'

test('creates, updates and deletes saved waypoints using the signed-in session', async (t) => {
  const calls = []
  mockApi(t, async (url, request) => { calls.push({ url, ...request }); return Response.json({ id: 4 }) })
  const point = { name: 'Reef', notes: '', latitude: 0, longitude: -93 }
  await saveWaypoint(point, 'session')
  await saveWaypoint({ ...point, id: 4 }, 'session')
  await deleteWaypoint(4, 'session')
  assert.deepEqual(calls.map((call) => call.method), ['POST', 'PATCH', 'DELETE'])
  assert.match(calls[1].url, /\/waypoints\/4$/)
  assert.equal(calls[0].headers.Authorization, 'Bearer session')
  assert.equal(JSON.parse(calls[1].body).id, undefined)
})

test('linked waypoint deletion requires an explicit confirmation flag', async (t) => {
  const { deleteWaypoint } = await import('../src/api/waypoints.js')
  const urls = []
  mockApi(t, async (url) => { urls.push(url); return Response.json({ message: 'Deleted' }) })
  await deleteWaypoint(4, 'session')
  await deleteWaypoint(4, 'session', undefined, true)
  assert.deepEqual(urls, ['/api/waypoints/4', '/api/waypoints/4?confirm=true'])
})
