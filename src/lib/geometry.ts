import type { Floor, Item, Opening, Room, Vec2, Wall } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10)

export const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const wallStart = (w: Wall): Vec2 => [w.x1, w.z1]
export const wallEnd = (w: Wall): Vec2 => [w.x2, w.z2]
export const wallLength = (w: Wall) => Math.hypot(w.x2 - w.x1, w.z2 - w.z1)
export const wallAngle = (w: Wall) => Math.atan2(w.z2 - w.z1, w.x2 - w.x1)
export const wallDir = (w: Wall): Vec2 => {
  const l = wallLength(w) || 1
  return [(w.x2 - w.x1) / l, (w.z2 - w.z1) / l]
}
export const wallPointAt = (w: Wall, t: number): Vec2 => {
  const [dx, dz] = wallDir(w)
  return [w.x1 + dx * t, w.z1 + dz * t]
}

export const round = (v: number, step = 0.05) => +(Math.round(v / step) * step).toFixed(3)
export const snapPt = (p: Vec2, step = 0.05): Vec2 => [round(p[0], step), round(p[1], step)]
export const samePt = (a: Vec2, b: Vec2, eps = 0.02) => Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps

/** Project a point onto a wall. Returns distance along the wall (clamped) and perpendicular distance. */
export function projectOnWall(w: Wall, p: Vec2) {
  const len = wallLength(w)
  const [dx, dz] = wallDir(w)
  const t = Math.max(0, Math.min(len, (p[0] - w.x1) * dx + (p[1] - w.z1) * dz))
  const q = wallPointAt(w, t)
  return { t, point: q, distance: dist(p, q), length: len }
}

export function nearestWall(floor: Floor, p: Vec2, maxDistance = 0.5) {
  let best: { wall: Wall; t: number; distance: number; length: number } | null = null
  for (const w of floor.walls) {
    const r = projectOnWall(w, p)
    if (r.distance <= maxDistance && (!best || r.distance < best.distance)) best = { wall: w, ...r }
  }
  return best
}

/** Clamp an opening centre so it stays fully on its wall. */
export const clampOpeningT = (w: Wall, width: number, t: number) => {
  const len = wallLength(w)
  const half = width / 2 + 0.05
  if (len <= half * 2) return len / 2
  return Math.max(half, Math.min(len - half, t))
}

/** Split a wall into solid pieces around its openings (in wall-local distance along the wall). */
export function wallPieces(w: Wall, openings: Opening[]) {
  const len = wallLength(w)
  const ops = openings.filter((o) => o.wallId === w.id).sort((a, b) => a.t - b.t)
  const pieces: { from: number; to: number; bottom: number; top: number }[] = []
  let cursor = -w.thickness / 2
  for (const o of ops) {
    const a = Math.max(cursor, o.t - o.width / 2)
    const b = Math.min(len + w.thickness / 2, o.t + o.width / 2)
    if (a > cursor) pieces.push({ from: cursor, to: a, bottom: 0, top: w.height })
    if (b > a) {
      const top = Math.min(w.height, o.sill + o.height)
      if (top < w.height) pieces.push({ from: a, to: b, bottom: top, top: w.height })
      if (o.sill > 0) pieces.push({ from: a, to: b, bottom: 0, top: o.sill })
    }
    cursor = Math.max(cursor, b)
  }
  if (cursor < len + w.thickness / 2) pieces.push({ from: cursor, to: len + w.thickness / 2, bottom: 0, top: w.height })
  return pieces
}

export function polygonArea(pts: Vec2[]) {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i]
    const [x2, z2] = pts[(i + 1) % pts.length]
    a += x1 * z2 - x2 * z1
  }
  return Math.abs(a) / 2
}

export function polygonCentroid(pts: Vec2[]): Vec2 {
  let x = 0, z = 0, a = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i]
    const [x2, z2] = pts[(i + 1) % pts.length]
    const f = x1 * z2 - x2 * z1
    x += (x1 + x2) * f
    z += (z1 + z2) * f
    a += f
  }
  if (Math.abs(a) < 1e-6) {
    const n = pts.length || 1
    return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]
  }
  return [x / (3 * a), z / (3 * a)]
}

export const pointInPolygon = (p: Vec2, pts: Vec2[]) => {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i]
    const [xj, zj] = pts[j]
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** Rotate local (x,z) into plan coordinates. */
export const rotate = (x: number, z: number, a: number): Vec2 => [
  x * Math.cos(a) - z * Math.sin(a),
  x * Math.sin(a) + z * Math.cos(a),
]

export const itemCorners = (it: Item): Vec2[] =>
  ([
    [-it.w / 2, -it.d / 2],
    [it.w / 2, -it.d / 2],
    [it.w / 2, it.d / 2],
    [-it.w / 2, it.d / 2],
  ] as Vec2[]).map(([x, z]) => {
    const [rx, rz] = rotate(x, z, it.rotation)
    return [rx + it.x, rz + it.z] as Vec2
  })

export const pointInItem = (p: Vec2, it: Item) => {
  const [lx, lz] = rotate(p[0] - it.x, p[1] - it.z, -it.rotation)
  return Math.abs(lx) <= it.w / 2 && Math.abs(lz) <= it.d / 2
}

export function floorBounds(floor: Floor) {
  const pts: Vec2[] = []
  floor.walls.forEach((w) => pts.push([w.x1, w.z1], [w.x2, w.z2]))
  floor.rooms.forEach((r) => pts.push(...r.points))
  floor.items.forEach((i) => pts.push(...itemCorners(i)))
  const u = floor.underlay
  if (u?.aspect) pts.push([u.x, u.z], [u.x + u.width, u.z + u.width * u.aspect])
  if (!pts.length) return { minX: -4, maxX: 4, minZ: -3, maxZ: 3, cx: 0, cz: 0, w: 8, d: 6 }
  const xs = pts.map((p) => p[0])
  const zs = pts.map((p) => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs)
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ }
}

export const roomArea = (r: Room) => polygonArea(r.points)
export const floorArea = (f: Floor) => f.rooms.reduce((s, r) => s + roomArea(r), 0)

/** Which side of a wall faces "inside" (towards the floor centroid): +1 = left normal, -1 = right. */
export function wallInsideSign(w: Wall, centre: Vec2) {
  const [dx, dz] = wallDir(w)
  const nx = -dz, nz = dx
  const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2
  return (centre[0] - mx) * nx + (centre[1] - mz) * nz >= 0 ? 1 : -1
}

export const fmtM = (v: number) => (Math.round(v * 10) / 10).toFixed(1)
export const fmtCm = (v: number) => `${Math.round(v * 100)}`
