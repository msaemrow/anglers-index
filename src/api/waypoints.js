import { request, ApiError } from './client.js'

export function saveWaypoint(point, token, signal) {
  const { id, name, notes, latitude, longitude, catch_id, replace_existing } = point
  return request(id ? `/waypoints/${encodeURIComponent(id)}` : '/waypoints', {
    method: id ? 'PATCH' : 'POST', body: { name, notes, latitude, longitude, ...(id && catch_id != null ? { catch_id, ...(replace_existing ? { replace_existing: true } : {}) } : {}) }, token, signal,
  })
}

export function deleteWaypoint(id, token, signal, confirmLinked = false) {
  return request(`/waypoints/${encodeURIComponent(id)}${confirmLinked ? '?confirm=true' : ''}`,  { method: 'DELETE', token, signal })
}

export async function importWaypoints(waypoints, token, signal) {
  const data = await request('/waypoints/import', { method: 'POST', body: { waypoints }, token, signal })
  if (data.imported !== waypoints.length) throw new ApiError('The API returned an unexpected import result. Refresh your waypoints before retrying.', 200)
  return data.imported
}

export async function getWaypoints(token, signal) {
  const points = []
  let cursor = null
  do {
    const query = cursor === null ? '' : `?after=${cursor}`
    const data = await request(`/waypoints${query}`, { token, signal })
    if (
      !Array.isArray(data.waypoints) ||
      data.waypoints.some((point) =>
        !Number.isSafeInteger(point?.id) || point.id <= (cursor ?? 0) ||
        typeof point.name !== 'string' || typeof point.notes !== 'string' ||
        !Number.isFinite(point.latitude) || Math.abs(point.latitude) > 90 ||
        !Number.isFinite(point.longitude) || Math.abs(point.longitude) > 180,
      ) ||
      (data.next_cursor !== null &&
        (!Number.isSafeInteger(data.next_cursor) || data.next_cursor <= (cursor ?? 0) ||
          data.next_cursor !== data.waypoints.at(-1)?.id))
    ) throw new ApiError('The API returned unexpected waypoint data.', 200)
    points.push(...data.waypoints)
    cursor = data.next_cursor
  } while (cursor !== null)
  return points
}
