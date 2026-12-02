/**
 * Pointer logic shared by the 2D plan and the 3D scene. Each view converts the
 * pointer into a plan point (metres) and an optional picked entity, then calls in here.
 */
import { getRoomShape, snapShape } from './room-shapes'
import { clampOpeningT, dist, nearestWall, projectOnWall, rotate, round, samePt, snapPt } from './geometry'
import { resolveItem } from './collision'
import { getCatalog } from './catalog'
import { snapMeasure } from './measure'
import { currentFloor, useStore } from './store'
import type { EntityRef, Vec2 } from './types'

export type Pick =
  | EntityRef
  | { kind: 'handle'; id: string; end: 's' | 'e' }
  | { kind: 'rotate'; id: string }
  | { kind: 'resize'; id: string; corner: number }
  | null

export interface PointerInfo {
  pt: Vec2
  pick: Pick
  button: number
  shift: boolean
  alt?: boolean
}

type Drag =
  | { type: 'item'; id: string; offset: Vec2 }
  | { type: 'rotate'; id: string }
  | { type: 'resize'; id: string; corner: number; x0: number; z0: number; w0: number; d0: number; rot: number }
  | { type: 'vertex'; cur: Vec2; fixed: Vec2 }
  | { type: 'wall'; id: string; start: Vec2; a0: Vec2; b0: Vec2; a: Vec2; b: Vec2; tp0: Vec2[]; tp: Vec2[]; kMin: number; kMax: number; splitA: boolean; splitB: boolean; ends: { id: string; end: 1 | 2; p0: Vec2 }[]; rooms: { id: string; base: Vec2[]; mask: boolean[] }[] }
  | { type: 'opening'; id: string }
  | { type: 'room-rect' }
  | { type: 'measure'; start: Vec2 }
  | null

let drag: Drag = null
let moved = false

export const isDragging = () => drag !== null

/** Snap for wall drawing: existing corners first, then axis lock, then grid. */
function snapWallPoint(p: Vec2, from: Vec2 | null, chainStart: Vec2 | null, free: boolean): Vec2 {
  const f = currentFloor()
  const candidates: Vec2[] = []
  f.walls.forEach((w) => candidates.push([w.x1, w.z1], [w.x2, w.z2]))
  if (chainStart) candidates.push(chainStart)
  let best: Vec2 | null = null
  let bd = 0.25
  for (const c of candidates) {
    const d = dist(c, p)
    if (d < bd) {
      bd = d
      best = c
    }
  }
  if (best) return [best[0], best[1]]
  let q = snapPt(p, 0.05)
  if (from && !free) {
    const dx = q[0] - from[0], dz = q[1] - from[1]
    const ang = Math.abs(Math.atan2(dz, dx))
    const tol = (8 * Math.PI) / 180
    if (ang < tol || Math.abs(ang - Math.PI) < tol) q = [q[0], from[1]]
    else if (Math.abs(ang - Math.PI / 2) < tol) q = [from[0], q[1]]
  }
  return q
}

export function pointerDown(e: PointerInfo): boolean {
  const s = useStore.getState()
  moved = false
  if (e.button !== 0) return false
  const tool = s.tool

  if (tool.type === 'wall') {
    const chain = s.draft.chain
    const last = chain.length ? chain[chain.length - 1] : null
    const p = snapWallPoint(e.pt, last, chain[0] ?? null, e.shift)
    if (!last) {
      s.setDraft({ chain: [p], cursor: p })
    } else if (samePt(p, last)) {
      s.resetDraft()
    } else if (chain.length >= 2 && samePt(p, chain[0])) {
      s.addWalls([last, p])
      s.resetDraft()
    } else {
      s.addWalls([last, p])
      s.setDraft({ chain: [...chain, p], cursor: p })
    }
    return true
  }

  if (tool.type === 'room' && tool.shape) {
    const shape = getRoomShape(tool.shape)
    if (shape) s.addRoomPolygon(snapShape(shape, s.draft.cursor ?? e.pt, [...s.doc.floors[s.floorIndex].walls, ...(s.doc.floors[s.floorIndex - 1]?.walls ?? [])]))
    if (!e.shift) s.setTool({ type: 'select' })
    return true
  }

  if (tool.type === 'room') {
    const p = snapPt(e.pt, 0.05)
    s.setDraft({ rectStart: p, cursor: p })
    drag = { type: 'room-rect' }
    return true
  }

  if (tool.type === 'opening') {
    const near = nearestWall(currentFloor(), e.pt, 0.6)
    if (near) s.addOpening(tool.kind, near.wall.id, near.t)
    else s.notify(`Click on a wall to add a ${tool.kind}`)
    return true
  }

  if (tool.type === 'place') {
    const ok = s.addItem(tool.catalogId, s.draft.cursor ?? snapPt(e.pt, 0.05), s.placeRotation, tool.preset)
    if (ok && !e.shift) s.setTool({ type: 'select' })
    return true
  }

  if (tool.type === 'measure') {
    const tol = measureTolerance()
    const pending = s.draft.rectStart
    if (pending) {
      // second click of click–click measuring
      finishMeasure(pending, snapMeasure(currentFloor(), e.pt, tol, pending, e.shift).p)
      return true
    }
    const a = snapMeasure(currentFloor(), e.pt, tol).p
    s.setDraft({ rectStart: a, cursor: a })
    drag = { type: 'measure', start: a }
    return true
  }

  // select tool
  const pick = e.pick
  if (!pick) return false
  const f = currentFloor()
  if (pick.kind === 'item') {
    const it = f.items.find((i) => i.id === pick.id)
    if (!it) return false
    s.commit()
    s.select({ kind: 'item', id: it.id })
    drag = { type: 'item', id: it.id, offset: [it.x - e.pt[0], it.z - e.pt[1]] }
    return true
  }
  if (pick.kind === 'resize') {
    const it = f.items.find((i) => i.id === pick.id)
    if (!it) return false
    s.commit()
    drag = { type: 'resize', id: it.id, corner: pick.corner, x0: it.x, z0: it.z, w0: it.w, d0: it.d, rot: it.rotation }
    return true
  }
  if (pick.kind === 'rotate') {
    s.commit()
    drag = { type: 'rotate', id: pick.id }
    return true
  }
  if (pick.kind === 'handle') {
    const w = f.walls.find((x) => x.id === pick.id)
    if (!w) return false
    s.commit()
    const s0: Vec2 = [w.x1, w.z1], e0: Vec2 = [w.x2, w.z2]
    drag = { type: 'vertex', cur: pick.end === 's' ? s0 : e0, fixed: pick.end === 's' ? e0 : s0 }
    return true
  }
  if (pick.kind === 'opening') {
    s.commit()
    s.select({ kind: 'opening', id: pick.id })
    drag = { type: 'opening', id: pick.id }
    return true
  }
  if (pick.kind === 'wall') {
    const w = f.walls.find((x) => x.id === pick.id)
    if (!w) return false
    s.commit()
    s.select({ kind: 'wall', id: w.id })
    const a: Vec2 = [w.x1, w.z1], b: Vec2 = [w.x2, w.z2]
    // points sitting on this wall (T-junctions of partitions, room corners) travel with it
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const onWall = (p: Vec2) => {
      const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L)
      const d = Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / L
      return d < 0.03 && t > 0.001 && t < 0.999
    }
    const tp0: Vec2[] = []
    for (const o of f.walls) if (o.id !== w.id) for (const p of [[o.x1, o.z1], [o.x2, o.z2]] as Vec2[]) if (onWall(p) && !tp0.some((q) => samePt(q, p))) tp0.push(p)
    // a room this wall belongs to may shrink to 50 cm but never turn inside out;
    // walls of other rooms do not block it, so you can always drag it back out
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = -uz, nz = ux
    const along = (p: Vec2) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uz
    const across = (p: Vec2) => (p[0] - a[0]) * nx + (p[1] - a[1]) * nz
    let kMin = -Infinity, kMax = Infinity
    for (const r of f.rooms) {
      const edges = r.points.map((p, i) => [p, r.points[(i + 1) % r.points.length]] as [Vec2, Vec2])
      const parallel = edges.filter(([p, q]) => Math.abs((q[0] - p[0]) * uz - (q[1] - p[1]) * ux) < 1e-3 * (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1))
      const overlaps = ([p, q]: [Vec2, Vec2]) => Math.max(along(p), along(q)) > 0.05 && Math.min(along(p), along(q)) < L - 0.05
      const bounded = parallel.some((e) => Math.abs(across(e[0])) < 0.03 && overlaps(e))
      if (!bounded) continue
      for (const e of parallel) {
        if (!overlaps(e)) continue
        const d = across(e[0])
        if (d > 0.03) kMax = Math.min(kMax, d - 0.5)
        else if (d < -0.03) kMin = Math.max(kMin, d + 0.5)
      }
    }
    // an end where a straight wall carries on (the wall is part of a longer line) stays put for the other walls
    const onLine = (p: Vec2) => Math.abs(across(p)) < 0.03
    const split = (end: Vec2, outside: (t: number) => boolean) =>
      f.walls.some((o) => {
        if (o.id === w.id) return false
        const p: Vec2 = [o.x1, o.z1], q: Vec2 = [o.x2, o.z2]
        const far = samePt(p, end, 0.03) ? q : samePt(q, end, 0.03) ? p : null
        return !!far && onLine(far) && outside(along(far))
      })
    const splitA = split(a, (t) => t < -0.03), splitB = split(b, (t) => t > L + 0.03)
    // rooms: only the stretch of outline that lies on this wall moves; a longer room side gets a step
    const inWall = (p: Vec2, q: Vec2) => onLine(p) && onLine(q) && Math.min(Math.max(along(p), along(q)), L) - Math.max(Math.min(along(p), along(q)), 0) > 0.02
    const rooms: { id: string; base: Vec2[]; mask: boolean[] }[] = []
    for (const r of f.rooms) {
      const base: Vec2[] = []
      const n = r.points.length
      for (let i = 0; i < n; i++) {
        const p = r.points[i], q = r.points[(i + 1) % n]
        base.push(p)
        if (!onLine(p) || !onLine(q)) continue
        const tp = along(p), tq = along(q)
        const cuts = [0, L].filter((t) => t > Math.min(tp, tq) + 0.02 && t < Math.max(tp, tq) - 0.02).sort((x, y) => (tq > tp ? x - y : y - x))
        for (const t of cuts) {
          const c: Vec2 = [+(a[0] + ux * t).toFixed(3), +(a[1] + uz * t).toFixed(3)]
          base.push(c, [...c] as Vec2)
        }
      }
      const m = base.length
      const mask = base.map((p, i) => onLine(p) && (inWall(base[(i - 1 + m) % m], p) || inWall(p, base[(i + 1) % m])))
      if (mask.some(Boolean)) rooms.push({ id: r.id, base, mask })
    }
    // walls fixed to this one (at its free ends or along it) are remembered now, so they follow it
    // even when the drag passes over other corners
    const ends: { id: string; end: 1 | 2; p0: Vec2 }[] = []
    for (const o of f.walls) {
      if (o.id === w.id) continue
      for (const end of [1, 2] as const) {
        const p: Vec2 = end === 1 ? [o.x1, o.z1] : [o.x2, o.z2]
        if (onWall(p) || (!splitA && samePt(p, a, 0.03)) || (!splitB && samePt(p, b, 0.03))) ends.push({ id: o.id, end, p0: p })
      }
    }
    drag = { type: 'wall', id: w.id, start: e.pt, a0: a, b0: b, a, b, tp0, tp: tp0.map((p) => [...p] as Vec2), kMin, kMax, splitA, splitB, ends, rooms }
    return true
  }
  return false // rooms / empty space: let the view pan or orbit, select on click
}

export function pointerMove(e: PointerInfo) {
  const s = useStore.getState()
  const tool = s.tool

  if (drag) {
    moved = true
    const f = currentFloor()
    if (drag.type === 'item') {
      const p = snapPt([e.pt[0] + drag.offset[0], e.pt[1] + drag.offset[1]], e.alt ? 0.01 : 0.05)
      s.updateItem(drag.id, { x: p[0], z: p[1] }, { commit: false, quiet: true })
    } else if (drag.type === 'resize') {
      // the opposite corner stays put; Shift keeps the proportions
      const sgn: Vec2 = [[-1, -1], [1, -1], [1, 1], [-1, 1]][drag.corner] as Vec2
      const fixed: Vec2 = [(-sgn[0] * drag.w0) / 2, (-sgn[1] * drag.d0) / 2]
      const loc = rotate(e.pt[0] - drag.x0, e.pt[1] - drag.z0, -drag.rot)
      const step = e.alt ? 0.01 : 0.05
      let w = Math.max(0.1, round((loc[0] - fixed[0]) * sgn[0], step))
      let d = Math.max(0.1, round((loc[1] - fixed[1]) * sgn[1], step))
      if (e.shift) {
        const k = Math.max(w / drag.w0, d / drag.d0)
        w = +(drag.w0 * k).toFixed(2); d = +(drag.d0 * k).toFixed(2)
      }
      const c = rotate(fixed[0] + (sgn[0] * w) / 2, fixed[1] + (sgn[1] * d) / 2, drag.rot)
      s.updateItem(drag.id, { w, d, x: +(drag.x0 + c[0]).toFixed(3), z: +(drag.z0 + c[1]).toFixed(3) }, { commit: false, quiet: true })
    } else if (drag.type === 'rotate') {
      const id = drag.id
      const it = f.items.find((i) => i.id === id)
      if (it) {
        let a = Math.atan2(e.pt[1] - it.z, e.pt[0] - it.x) + Math.PI / 2
        const step = e.shift ? Math.PI / 180 : Math.PI / 12
        a = Math.round(a / step) * step
        s.updateItem(it.id, { rotation: a }, { commit: false })
      }
    } else if (drag.type === 'vertex') {
      // the corner slides along its own wall (longer/shorter) so walls stay straight; Alt frees the angle
      let to: Vec2
      if (e.alt) to = snapWallPoint(e.pt, null, null, true)
      else {
        const [fx, fz] = drag.fixed
        const L = Math.hypot(drag.cur[0] - fx, drag.cur[1] - fz) || 1
        const ux = (drag.cur[0] - fx) / L, uz = (drag.cur[1] - fz) / L
        const t = Math.max(0.3, round((e.pt[0] - fx) * ux + (e.pt[1] - fz) * uz, 0.05))
        to = [+(fx + ux * t).toFixed(3), +(fz + uz * t).toFixed(3)]
      }
      if (!samePt(to, drag.cur, 0.001)) {
        s.moveVertices([{ from: drag.cur, to }])
        drag.cur = to
      }
    } else if (drag.type === 'wall') {
      // walls slide sideways only, so rooms stay square and partitions stretch to meet them
      const wl = Math.hypot(drag.b0[0] - drag.a0[0], drag.b0[1] - drag.a0[1]) || 1
      const nx = -(drag.b0[1] - drag.a0[1]) / wl, nz = (drag.b0[0] - drag.a0[0]) / wl
      const k = Math.min(drag.kMax, Math.max(drag.kMin, (e.pt[0] - drag.start[0]) * nx + (e.pt[1] - drag.start[1]) * nz))
      const dx = round(k * nx), dz = round(k * nz)
      const na: Vec2 = [drag.a0[0] + dx, drag.a0[1] + dz]
      const nb: Vec2 = [drag.b0[0] + dx, drag.b0[1] + dz]
      if (!samePt(na, drag.a, 0.001)) {
        const tpn = drag.tp0.map((p) => [p[0] + dx, p[1] + dz] as Vec2)
        s.setWallPoints(drag.ends.map((x) => ({ id: x.id, end: x.end, p: [x.p0[0] + dx, x.p0[1] + dz] as Vec2 })))
        s.setWallEnds(drag.id, na, nb)
        s.setRoomPoints(drag.rooms.map((r) => ({ id: r.id, points: r.base.map((p, i) => (r.mask[i] ? [+(p[0] + dx).toFixed(3), +(p[1] + dz).toFixed(3)] : p) as Vec2) })))
        drag.a = na
        drag.b = nb
        drag.tp = tpn
      }
    } else if (drag.type === 'opening') {
      const id = drag.id
      const o = f.openings.find((x) => x.id === id)
      const w = o && f.walls.find((x) => x.id === o.wallId)
      if (o && w) {
        const t = clampOpeningT(w, o.width, round(projectOnWall(w, e.pt).t, 0.05))
        if (t !== o.t) s.updateOpening(o.id, { t }, { commit: false })
      }
    } else if (drag.type === 'measure') {
      s.setDraft({ cursor: snapMeasure(f, e.pt, measureTolerance(), drag.start, e.shift).p })
    } else if (drag.type === 'room-rect') {
      s.setDraft({ cursor: snapPt(e.pt, 0.05) })
    }
    return
  }

  if (tool.type === 'wall') {
    const chain = s.draft.chain
    s.setDraft({ cursor: snapWallPoint(e.pt, chain[chain.length - 1] ?? null, chain[0] ?? null, e.shift) })
  } else if (tool.type === 'opening') {
    const near = nearestWall(currentFloor(), e.pt, 0.6)
    const width = tool.kind === 'door' ? 0.9 : 1.2
    s.setDraft({
      cursor: e.pt,
      opening: near ? { wallId: near.wall.id, t: clampOpeningT(near.wall, width, round(near.t, 0.05)) } : null,
    })
  } else if (tool.type === 'place') {
    // preview where it will really land: pushed clear of walls
    const c = getCatalog(tool.catalogId)
    const raw = snapPt(e.pt, 0.05)
    const size = tool.preset ?? c
    const spot = resolveItem(currentFloor(), { x: raw[0], z: raw[1], w: size.w, d: size.d, rotation: s.placeRotation })
    s.setDraft({ cursor: spot ?? raw })
  } else if (tool.type === 'measure') {
    const from = s.draft.rectStart
    s.setDraft({ cursor: snapMeasure(currentFloor(), e.pt, measureTolerance(), from, e.shift).p })
  } else if (tool.type === 'room') {
    s.setDraft({ cursor: snapPt(e.pt, 0.05) })
  } else {
    const p = e.pick
    s.setHover(p && (p.kind === 'item' || p.kind === 'wall' || p.kind === 'opening' || p.kind === 'measure' || p.kind === 'room') ? { kind: p.kind, id: p.id } : null)
  }
}

/** `click` = pointer went up without the view having panned/orbited. */
export function pointerUp(e: PointerInfo, click: boolean) {
  const s = useStore.getState()
  const d = drag
  drag = null
  if (d?.type === 'measure') {
    const b = s.draft.cursor ?? d.start
    // a press without dragging starts click–click mode: keep the start and wait
    if (dist(b, d.start) >= 0.05) finishMeasure(d.start, b)
    return
  }
  if (d?.type === 'room-rect') {
    const a = s.draft.rectStart
    const b = snapPt(e.pt, 0.05)
    if (a) s.addRoom(a, b)
    s.setDraft({ rectStart: null })
    return
  }
  if (d?.type === 'wall' && moved) s.finishRoomEdit(d.rooms.map((r) => r.id))
  if (d && !moved) {
    // a press without movement still pushed a history entry; drop it
    const { past } = useStore.getState()
    useStore.setState({ past: past.slice(0, -1) })
  }
  if (!d && click && s.tool.type === 'select' && e.button === 0) {
    const p = e.pick
    if (p && (p.kind === 'room' || p.kind === 'item' || p.kind === 'wall' || p.kind === 'opening' || p.kind === 'measure')) s.select({ kind: p.kind, id: p.id })
    else s.select(null)
  }
}

/** Snap radius in metres ≈ 10 px at the current 2D zoom. */
let pxPerMetre = 60
export const setMeasureScale = (s: number) => (pxPerMetre = s)
const measureTolerance = () => Math.max(0.04, Math.min(0.3, 10 / pxPerMetre))

function finishMeasure(a: Vec2, b: Vec2) {
  const s = useStore.getState()
  s.setDraft({ rectStart: null, cursor: b })
  if (dist(a, b) < 0.05) return
  s.addMeasure(a, b)
}

export function finishTool() {
  const s = useStore.getState()
  if (s.tool.type === 'measure' && s.draft.rectStart) return s.setDraft({ rectStart: null })
  if (s.tool.type === 'wall' && s.draft.chain.length) return s.resetDraft()
  s.setTool({ type: 'select' })
}
