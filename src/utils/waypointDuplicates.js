export function classifyWaypointDuplicates(points, existing) {
  const nameKey = (name) => name.trim().normalize('NFC').toLowerCase()
  const names = new Set(existing.map((point) => nameKey(point.name)))
  return points.map((point) => {
    const key = nameKey(point.name)
    const duplicate = names.has(key)
    names.add(key)
    return { point, duplicate }
  })
}
