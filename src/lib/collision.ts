/**
 * Keeps furniture out of walls. Walls are split into their solid floor-level pieces
 * (door gaps are open, window sills are solid) and tested against the item's footprint
 * with the separating-axis theorem. Overlaps are resolved by pushing the item out along
 * the shallowest axis, so dragging into a wall slides along it instead of passing through.
 */
import { wallDir, wallPieces } from './geometry'
import type { Floor, Item, Vec2 } from './types'

interface OBB {
  c: Vec2
  u: Vec2 // unit axis 1
  v: Vec2 // unit axis 2 (perpendicular)
  hu: number // half extent along u
  hv: number // half extent along v
}

const EPS = 0.004 // touching is fine

export function itemBox(it: Pick<Item, 'x' | 'z' | 'w' | 'd' | 'rotation'>): OBB {
  const c = Math.cos(it.rotation), s = Math.sin(it.rotation)
  return { c: [it.x, it.z], u: [c, s], v: [-s, c], hu: it.w / 2, hv: it.d / 2 }
}

export function wallBoxes(floor: Floor): OBB[] {
  const out: OBB[] = []
  for (const w of floor.walls) {
    const [dx, dz] = wallDir(w)
    for (const p of wallPieces(w, floor.openings)) {
      if (p.bottom > 0.05) continue // lintels above a door don't block the floor
      const mid = (p.from + p.to) / 2
      out.push({
        c: [w.x1 + dx * mid, w.z1 + dz * mid],
        u: [dx, dz],
        v: [-dz, dx],
        hu: (p.to - p.from) / 2,
        hv: w.thickness / 2,
      })
    }
  }
  return out
}

const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]
const radius = (b: OBB, axis: Vec2) => b.hu * Math.abs(dot(b.u, axis)) + b.hv * Math.abs(dot(b.v, axis))

/** Minimal translation that moves `a` out of `b`, or null when they don't overlap. */
function push(a: OBB, b: OBB): { depth: number; dir: Vec2 } | null {
  let best: { depth: number; dir: Vec2 } | null = null
  const d: Vec2 = [a.c[0] - b.c[0], a.c[1] - b.c[1]]
  for (const axis of [a.u, a.v, b.u, b.v]) {
    const dist = dot(d, axis)
    const overlap = radius(a, axis) + radius(b, axis) - Math.abs(dist)
    if (overlap <= EPS) return null // separated on this axis
    if (!best || overlap < best.depth) best = { depth: overlap, dir: dist >= 0 ? axis : [-axis[0], -axis[1]] }
  }
  return best
}

export function overlapsWalls(floor: Floor, it: Pick<Item, 'x' | 'z' | 'w' | 'd' | 'rotation'>, walls = wallBoxes(floor)) {
  const box = itemBox(it)
  return walls.some((w) => push(box, w))
}

/**
 * Where the item can go: its requested spot if that's free, otherwise the nearest spot
 * pushed clear of the walls. Returns null when it can't fit (e.g. wedged in a corridor).
 */
export function resolveItem(floor: Floor, it: Pick<Item, 'x' | 'z' | 'w' | 'd' | 'rotation'>): Vec2 | null {
  const walls = wallBoxes(floor)
  let x = it.x, z = it.z
  for (let i = 0; i < 8; i++) {
    const box = itemBox({ ...it, x, z })
    let moved = false
    for (const w of walls) {
      const p = push(box, w)
      if (!p) continue
      const k = p.depth + EPS * 0.5
      x += p.dir[0] * k
      z += p.dir[1] * k
      box.c = [x, z]
      moved = true
    }
    if (!moved) return [x, z]
  }
  return overlapsWalls(floor, { ...it, x, z }, walls) ? null : [x, z]
}
