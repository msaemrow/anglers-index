const namespaces = new Set(['http://www.topografix.com/GPX/1/1', 'http://www.topografix.com/GPX/1/0'])

export function parseGpx(text) {
  if (/<!DOCTYPE/i.test(text)) throw new Error('GPX files with a document type declaration are not supported.')
  const document = new DOMParser().parseFromString(text, 'application/xml')
  const root = document.documentElement
  if (!root || root.localName !== 'gpx' || !namespaces.has(root.namespaceURI) || document.querySelector('parsererror'))
    throw new Error('Choose a valid GPX 1.0 or 1.1 file.')
  const elements = Array.from(root.children)
  const entries = elements.filter((element) => element.localName === 'wpt' && element.namespaceURI === root.namespaceURI)
  if (entries.length > 500) throw new Error('Import at most 500 waypoints at a time.')
  const points = []
  let skipped = 0
  for (const entry of entries) {
    const lat = entry.getAttribute('lat')
    const lon = entry.getAttribute('lon')
    const latitude = lat === null || !lat.trim() ? NaN : Number(lat)
    const longitude = lon === null || !lon.trim() ? NaN : Number(lon)
    const child = (name) => Array.from(entry.children).find((item) => item.localName === name && item.namespaceURI === root.namespaceURI)?.textContent?.trim() || ''
    const name = child('name') || `Waypoint ${points.length + skipped + 1}`
    const notes = child('desc') || child('cmt')
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || name.length > 200 || notes.length > 2000) {
      skipped++
      continue
    }
    points.push({ name, notes, latitude, longitude })
  }
  const ignored = elements.filter((element) => ['rte', 'trk'].includes(element.localName) && element.namespaceURI === root.namespaceURI).length
  return { points, skipped, ignored }
}
