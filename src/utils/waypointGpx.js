function escapeXml(value) {
  return String(value ?? '')
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function decimal(value) {
  const text = String(value)
  if (!text.includes('e')) return text
  const [mantissa, exponent] = text.split('e')
  const negative = mantissa.startsWith('-')
  const digits = mantissa.replace('-', '').replace('.', '')
  const position = 1 + Number(exponent)
  const result = position <= 0 ? `0.${'0'.repeat(-position)}${digits}` :
    position >= digits.length ? digits + '0'.repeat(position - digits.length) :
      `${digits.slice(0, position)}.${digits.slice(position)}`
  return negative ? `-${result}` : result
}

export function waypointGpx(points) {
  const entries = points.map((point) => {
    if (!Number.isFinite(point.latitude) || Math.abs(point.latitude) > 90 ||
        !Number.isFinite(point.longitude) || Math.abs(point.longitude) > 180)
      throw new Error('A waypoint has invalid coordinates. Refresh your waypoints and try again.')
    const latitude = decimal(point.latitude)
    const longitude = decimal(point.longitude === 180 ? -180 : point.longitude)
    return `  <wpt lat="${latitude}" lon="${longitude}">\n    <name>${escapeXml(point.name)}</name>${point.notes ? `\n    <desc>${escapeXml(point.notes)}</desc>` : ''}\n  </wpt>`
  })
  return ['<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Anglers Index" xmlns="http://www.topografix.com/GPX/1/1">',
    ...entries, '</gpx>', ''].join('\n')
}
