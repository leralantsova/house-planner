/**
 * Ruler support: snapping a point to the things worth measuring between (wall faces,
 * wall corners, furniture corners and edges), and automatic clearance guides around a
 * selected item.
 */
import { itemBox, wallBoxes } from './collision'
import type { Floor, Item, Vec2 } from './types'

interface Seg { a: Vec2; b: Vec2 }

function boxCorners(c: Vec2, u: Vec2, v: Vec2, hu: number, hv: number): Vec2[] {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => [c[0] + u[0] * hu * su + v[0] * hv * sv, c[1] + u[1] * hu * su + v[1] * hv * sv])
}

function targets(floor: Floor, skipItem?: string) {
  const points: Vec2[] = []
  const segs: Seg[] = []
  const addBox = (cs: Vec2[]) => {
    points.push(...cs)
    for (let i = 0; i < 4; i++) {
      const a = cs[i], b = cs[(i + 1) % 4]
      segs.push({ a, b })
      points.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    }
  }
  for (const w of wallBoxes(floor)) addBox(boxCorners(w.c, w.u, w.v, w.hu, w.hv))
  for (const it of floor.items) {
    if (it.id === skipItem) continue
    const b = itemBox(it)
    addBox(boxCorners(b.c, b.u, b.v, b.hu, b.hv))
  }
  return { points, segs }
}

const projectSeg = (p: Vec2, s: Seg): Vec2 => {
  const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1]
  const l2 = dx * dx + dz * dz || 1
  const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dz) / l2))
  return [s.a[0] + dx * t, s.a[1] + dz * t]
}
const d2 = (a: Vec2, b: Vec2) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2

/** Snap to the nearest corner/midpoint, else to the nearest edge; `tol` in metres. */
export function snapMeasure(floor: Floor, p: Vec2, tol: number, from?: Vec2 | null, free = false): { p: Vec2; snapped: boolean } {
  const { points, segs } = targets(floor)
  let best: Vec2 | null = null
  let bd = tol * tol
  for (const q of points) {
    const d = d2(p, q)
    if (d < bd) { bd = d; best = q }
  }
  if (!best) {
    bd = (tol * 0.8) ** 2
    for (const s of segs) {
      const q = projectSeg(p, s)
      const d = d2(p, q)
      if (d < bd) { bd = d; best = q }
    }
  }
  let out: Vec2 = best ?? [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]
  // keep near-straight measurements straight
  if (from && !free) {
    const dx = out[0] - from[0], dz = out[1] - from[1]
    const ang = Math.abs(Math.atan2(dz, dx))
    const tolA = (5 * Math.PI) / 180
    if (ang < tolA || Math.abs(ang - Math.PI) < tolA) out = [out[0], from[1]]
    else if (Math.abs(ang - Math.PI / 2) < tolA) out = [from[0], out[1]]
  }
  return { p: out, snapped: !!best }
}

/** Ray from `o` along unit `dir`: distance to the nearest obstacle box, if any within `max`. */
function rayToBoxes(o: Vec2, dir: Vec2, boxes: { c: Vec2; u: Vec2; v: Vec2; hu: number; hv: number }[], max: number) {
  let best = max
  for (const b of boxes) {
    // slab test in the box's frame
    const rel: Vec2 = [o[0] - b.c[0], o[1] - b.c[1]]
    const ox = rel[0] * b.u[0] + rel[1] * b.u[1], oz = rel[0] * b.v[0] + rel[1] * b.v[1]
    const dx = dir[0] * b.u[0] + dir[1] * b.u[1], dz = dir[0] * b.v[0] + dir[1] * b.v[1]
    let t0 = 0, t1 = best
    const slab = (o1: number, d: number, h: number) => {
      if (Math.abs(d) < 1e-9) return Math.abs(o1) <= h
      let a = (-h - o1) / d, c = (h - o1) / d
      if (a > c) [a, c] = [c, a]
      t0 = Math.max(t0, a)
      t1 = Math.min(t1, c)
      return t0 <= t1
    }
    if (slab(ox, dx, b.hu) && slab(oz, dz, b.hv) && t0 > 0.001 && t0 < best) best = t0
  }
  return best < max ? best : null
}

export interface Guide { a: Vec2; b: Vec2; length: number }

/** Clearance from each side of an item to the nearest wall or other item (straight out from the side's middle). */
export function clearanceGuides(floor: Floor, it: Item, max = 8): Guide[] {
  const b = itemBox(it)
  const obstacles = [...wallBoxes(floor), ...floor.items.filter((o) => o.id !== it.id && o.h > 0.05).map(itemBox)]
  const sides: { dir: Vec2; h: number }[] = [
    { dir: b.u, h: b.hu }, { dir: [-b.u[0], -b.u[1]], h: b.hu },
    { dir: b.v, h: b.hv }, { dir: [-b.v[0], -b.v[1]], h: b.hv },
  ]
  const out: Guide[] = []
  for (const s of sides) {
    const a: Vec2 = [b.c[0] + s.dir[0] * s.h, b.c[1] + s.dir[1] * s.h]
    const t = rayToBoxes(a, s.dir, obstacles, max)
    if (t !== null && t > 0.02) out.push({ a, b: [a[0] + s.dir[0] * t, a[1] + s.dir[1] * t], length: t })
  }
  return out
}

/** 8 m, 6.6 m, 0.45 m */
export const fmtLen = (m: number) => `${Number(m.toFixed(m < 1 ? 2 : m < 10 ? 2 : 1))} m`
