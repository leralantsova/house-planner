import { create } from 'zustand'
import { getCatalog } from './catalog'
import { clampOpeningT, pointInPolygon, polygonArea, samePt, uid, wallLength } from './geometry'
import { emptyFloor, makeItem, sampleDoc } from './sample'
import {
  lastProjectId, listProjects, migrateLegacy, newProjectId, readProject, removeProject, setLastProjectId, writeProject, type ProjectMeta,
} from './projects'
import { TEMPLATES } from './templates'
import type { EntityRef, Floor, Item, Opening, OpeningKind, PlacePreset, PlanDoc, Room, Tool, Underlay, Vec2, Wall } from './types'
import { resolveItem } from './collision'
import { WALL_HEIGHT } from './types'

/* ---------------------------------------------------------------- startup: which project to open */
function boot(): { id: string; doc: PlanDoc; screen: Screen } {
  migrateLegacy()
  const wantsProjects = typeof location !== 'undefined' && location.hash === '#projects'
  const last = lastProjectId()
  const list = listProjects()
  const pick = (last && list.find((p) => p.id === last)) || list[0]
  if (pick) {
    const d = readProject(pick.id)
    if (d) return { id: pick.id, doc: d, screen: wantsProjects ? 'projects' : 'editor' }
  }
  // first visit: start with the sample flat
  const id = newProjectId()
  const d = { ...sampleDoc(), name: 'Project 1' }
  writeProject(id, d, { template: 'flat' })
  return { id, doc: d, screen: wantsProjects ? 'projects' : 'editor' }
}
const initial = boot()
setLastProjectId(initial.id)

export type ViewMode = '2d' | '3d'
export type Screen = 'projects' | 'editor'
export type SidebarTab = 'build' | 'outdoor' | 'furniture' | 'search'

export interface Draft {
  /** wall tool: committed chain points */
  chain: Vec2[]
  /** room tool: drag start */
  rectStart: Vec2 | null
  cursor: Vec2 | null
  opening: { wallId: string; t: number } | null
}

interface State {
  screen: Screen
  projectId: string
  projects: ProjectMeta[]
  shortcutsOpen: boolean
  roofVisible: boolean
  /** 3D look: flat architectural drawing (default) or the older shaded render */
  drawStyle: boolean
  toggleDrawStyle: () => void
  toggleRoofVisible: () => void
  /** world point where the hovered object was hit (3D), for the callout anchor */
  hoverPoint: [number, number, number] | null
  doc: PlanDoc
  past: PlanDoc[]
  future: PlanDoc[]
  floorIndex: number
  view: ViewMode
  tool: Tool
  placeRotation: number
  selection: EntityRef | null
  hover: EntityRef | null
  draft: Draft
  showDims: boolean
  sidebarOpen: boolean
  tab: SidebarTab
  query: string
  toast: { id: number; text: string; action?: { label: string; run: () => void } } | null
  /** bumps when the 3D camera should reset or rotate */
  cameraCmd: { id: number; type: 'reset' | 'left' | 'right' | 'top' } | null

  // projects
  goToProjects: () => void
  openProject: (id: string) => void
  createProject: (templateId: string) => void
  createFromDoc: (d: PlanDoc) => void
  deleteProject: (id: string) => void
  refreshProjects: () => void
  setShortcutsOpen: (o: boolean) => void
  setHoverPoint: (p: [number, number, number] | null) => void

  // ui
  setView: (v: ViewMode) => void
  setTool: (t: Tool) => void
  setTab: (t: SidebarTab) => void
  setQuery: (q: string) => void
  setSidebarOpen: (o: boolean) => void
  toggleDims: () => void
  select: (r: EntityRef | null) => void
  setHover: (r: EntityRef | null) => void
  setDraft: (d: Partial<Draft>) => void
  resetDraft: () => void
  notify: (text: string, action?: { label: string; run: () => void }) => void
  camera: (type: 'reset' | 'left' | 'right' | 'top') => void
  rotatePlacement: (delta: number) => void

  // history
  commit: () => void
  undo: () => void
  redo: () => void

  // floors
  goUp: () => void
  goDown: () => void
  selectFloor: (i: number) => void
  addFloor: () => void
  deleteFloor: (i: number) => void
  renameFloor: (i: number, name: string) => void
  duplicateFloor: (i: number) => void
  moveFloor: (from: number, to: number) => void
  floorMenuOpen: boolean
  setFloorMenuOpen: (o: boolean) => void

  // document edits (operate on the current floor)
  mutate: (fn: (f: Floor) => void, opts?: { commit?: boolean }) => void
  renameProject: (name: string) => void
  addWalls: (pts: Vec2[], closed?: boolean) => void
  addRoom: (a: Vec2, b: Vec2) => void
  addRoomPolygon: (pts: Vec2[], name?: string) => void
  addOpening: (kind: OpeningKind, wallId: string, t: number) => void
  addItem: (catalogId: string, at: Vec2, rotation?: number, preset?: PlacePreset) => boolean
  updateItem: (id: string, patch: Partial<Item>, opts?: { commit?: boolean; quiet?: boolean }) => void
  updateWall: (id: string, patch: Partial<Wall>, opts?: { commit?: boolean }) => void
  updateOpening: (id: string, patch: Partial<Opening>, opts?: { commit?: boolean }) => void
  updateRoom: (id: string, patch: Partial<Room>) => void
  setWallLength: (id: string, length: number) => void
  moveVertices: (moves: { from: Vec2; to: Vec2 }[], opts?: { rooms?: boolean }) => void
  setWallEnds: (id: string, a: Vec2, b: Vec2) => void
  setWallPoints: (list: { id: string; end: 1 | 2; p: Vec2 }[]) => void
  setRoomPoints: (rooms: { id: string; points: Vec2[] }[]) => void
  finishRoomEdit: (roomIds: string[]) => void
  deleteSelection: () => void
  duplicateSelection: () => void
  rotateSelection: (delta: number) => void
  nudgeSelection: (dx: number, dz: number) => void
  toggleRoof: () => void
  addMeasure: (a: Vec2, b: Vec2) => void
  setUnderlay: (u: Underlay | undefined) => void
  importPlan: (
    parts: { walls: Wall[]; openings: Opening[]; rooms: Room[]; items: Item[] },
    opts: { replace: boolean; underlay?: Underlay },
  ) => void
  loadProject: (d: PlanDoc) => void

}

/** Put walls on the parts of the edge p→q that no wall covers yet; returns the new wall ids. */
function fillEdge(f: Floor, p: Vec2, q: Vec2): string[] {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1])
  if (L < 0.05) return []
  const ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L
  const along = (x: number, z: number) => (x - p[0]) * ux + (z - p[1]) * uz
  const off = (x: number, z: number) => Math.abs((x - p[0]) * uz - (z - p[1]) * ux)
  const covered = f.walls
    .filter((w) => off(w.x1, w.z1) < 0.05 && off(w.x2, w.z2) < 0.05)
    .map((w) => [along(w.x1, w.z1), along(w.x2, w.z2)].sort((a, b) => a - b) as [number, number])
    .map(([a, b]) => [Math.max(0, a), Math.min(L, b)] as [number, number])
    .filter(([a, b]) => b - a > 0.01)
    .sort((a, b) => a[0] - b[0])
  let t = 0
  const gaps: [number, number][] = []
  for (const [a, b] of covered) {
    if (a - t > 0.05) gaps.push([t, a])
    t = Math.max(t, b)
  }
  if (L - t > 0.05) gaps.push([t, L])
  return gaps.map(([a, b]) => {
    const id = uid()
    f.walls.push({ id, x1: +(p[0] + ux * a).toFixed(3), z1: +(p[1] + uz * a).toFixed(3), x2: +(p[0] + ux * b).toFixed(3), z2: +(p[1] + uz * b).toFixed(3), thickness: 0.2, height: WALL_HEIGHT })
    return id
  })
}

/** Drop repeated and straight-through corners from a room outline. */
function tidyOutline(pts: Vec2[]): Vec2[] {
  let out = pts.filter((p, i) => !samePt(p, pts[(i + 1) % pts.length], 0.005))
  let changed = true
  while (changed && out.length > 3) {
    changed = false
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length]
      if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-4) {
        out = out.filter((_, j) => j !== i)
        changed = true
        break
      }
    }
  }
  return out
}

const clone = <T,>(v: T): T => structuredClone(v)

export const MAX_FLOORS = 6
export const floorName = (f: Floor, i: number) => f.name || (i === 0 ? 'Ground floor' : `Floor ${i}`)

let lastWallWarning = 0
function wallWarning() {
  if (Date.now() - lastWallWarning < 1800) return
  lastWallWarning = Date.now()
  useStore.getState().notify('There’s a wall in the way')
}
const emptyDraft = (): Draft => ({ chain: [], rectStart: null, cursor: null, opening: null })

const flushSave = () => {
  const { projectId, doc } = useStore.getState()
  window.clearTimeout(saveTimer)
  writeProject(projectId, doc)
}

export const useStore = create<State>()((set, get) => ({
  screen: initial.screen,
  projectId: initial.id,
  projects: listProjects(),
  shortcutsOpen: false,
  roofVisible: false,
  drawStyle: (() => { try { return localStorage.getItem('hp-draw-style') !== '0' } catch { return true } })(),
  toggleDrawStyle: () => {
    const v = !get().drawStyle
    try { localStorage.setItem('hp-draw-style', v ? '1' : '0') } catch { /* private mode */ }
    set({ drawStyle: v })
  },
  floorMenuOpen: false,
  setFloorMenuOpen: (floorMenuOpen) => set({ floorMenuOpen }),
  toggleRoofVisible: () => set({ roofVisible: !get().roofVisible }),
  hoverPoint: null,
  doc: initial.doc,
  past: [],
  future: [],
  floorIndex: 0,
  view: '3d',
  tool: { type: 'select' },
  placeRotation: 0,
  selection: null,
  hover: null,
  draft: emptyDraft(),
  showDims: true,
  sidebarOpen: true,
  tab: 'build',
  query: '',
  toast: null,
  cameraCmd: null,

  goToProjects: () => {
    flushSave()
    set({ screen: 'projects', projects: listProjects(), selection: null, hover: null, shortcutsOpen: false })
  },
  openProject: (id) => {
    const d = readProject(id)
    if (!d) return get().notify('This project could not be opened')
    setLastProjectId(id)
    set({
      screen: 'editor', projectId: id, doc: d, past: [], future: [], floorIndex: 0, selection: null, hover: null, roofVisible: false,
      tool: { type: 'select' }, draft: emptyDraft(), cameraCmd: { id: Date.now(), type: 'reset' },
    })
  },
  createProject: (templateId) => {
    const t = TEMPLATES.find((x) => x.id === templateId) ?? TEMPLATES[0]
    const d = t.build()
    const taken = new Set(listProjects().map((p) => p.name))
    let name = d.name
    for (let n = 2; taken.has(name); n++) name = `${d.name} ${n}`
    d.name = name
    const id = newProjectId()
    writeProject(id, d, { template: t.id })
    get().openProject(id)
  },
  createFromDoc: (d) => {
    const taken = new Set(listProjects().map((p) => p.name))
    let name = d.name || 'Shared project'
    for (let n = 2; taken.has(name); n++) name = `${d.name} ${n}`
    const id = newProjectId()
    writeProject(id, { ...d, name })
    get().openProject(id)
  },
  deleteProject: (id) => {
    removeProject(id)
    const projects = listProjects()
    set({ projects })
    // the open project was deleted: keep the editor pointed at something valid
    if (id === get().projectId) {
      if (projects[0]) {
        const d = readProject(projects[0].id)
        if (d) set({ projectId: projects[0].id, doc: d, past: [], future: [], floorIndex: 0 })
      } else {
        const nid = newProjectId()
        const d = { name: 'Untitled project', floors: [emptyFloor()] }
        set({ projectId: nid, doc: d, past: [], future: [], floorIndex: 0 })
        skipNextSave = true
      }
    }
  },
  refreshProjects: () => set({ projects: listProjects() }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setHoverPoint: (hoverPoint) => set({ hoverPoint }),

  setView: (view) => set({ view, hover: null, ...(view === '3d' && get().tool.type === 'measure' ? { tool: { type: 'select' as const }, draft: emptyDraft() } : {}) }),
  setTool: (tool) => set({ tool, draft: emptyDraft(), selection: tool.type === 'select' ? get().selection : null }),
  setTab: (tab) => set({ tab }),
  setQuery: (query) => set({ query }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  toggleDims: () => set({ showDims: !get().showDims }),
  select: (selection) => set({ selection }),
  setHover: (hover) => {
    const h = get().hover
    if (h?.id === hover?.id && h?.kind === hover?.kind) return
    set({ hover })
  },
  setDraft: (d) => set({ draft: { ...get().draft, ...d } }),
  resetDraft: () => set({ draft: emptyDraft() }),
  notify: (text, action) => set({ toast: { id: Date.now(), text, action } }),
  camera: (type) => set({ cameraCmd: { id: Date.now(), type } }),
  rotatePlacement: (delta) => set({ placeRotation: get().placeRotation + delta }),

  commit: () => {
    const { doc, past } = get()
    set({ past: [...past.slice(-79), doc], future: [] })
  },
  undo: () => {
    const { past, doc, future, floorIndex } = get()
    if (!past.length) return
    const prev = past[past.length - 1]
    set({
      doc: prev,
      past: past.slice(0, -1),
      future: [doc, ...future],
      selection: null,
      floorIndex: Math.min(floorIndex, prev.floors.length - 1),
    })
  },
  redo: () => {
    const { past, doc, future } = get()
    if (!future.length) return
    set({ doc: future[0], past: [...past, doc], future: future.slice(1), selection: null })
  },

  goUp: () => {
    const { floorIndex, doc } = get()
    if (floorIndex < doc.floors.length - 1) set({ floorIndex: floorIndex + 1, selection: null })
  },
  goDown: () => {
    const { floorIndex } = get()
    if (floorIndex > 0) set({ floorIndex: floorIndex - 1, selection: null })
  },
  selectFloor: (i) => {
    if (i >= 0 && i < get().doc.floors.length) set({ floorIndex: i, selection: null, hover: null })
  },
  addFloor: () => {
    const { doc } = get()
    if (doc.floors.length >= MAX_FLOORS) return get().notify(`A project can have up to ${MAX_FLOORS} floors`)
    const top = doc.floors[doc.floors.length - 1]
    get().commit()
    // a new storey goes on top and starts with the outline of the one below
    const next = emptyFloor()
    next.walls = top.walls.filter((w) => w.thickness >= 0.2).map((w) => ({ ...w, id: uid() }))
    set({ doc: { ...doc, floors: [...doc.floors, next] }, floorIndex: doc.floors.length, selection: null })
    get().notify(`${floorName(next, doc.floors.length)} added`)
  },
  deleteFloor: (i) => {
    const { doc, floorIndex } = get()
    if (doc.floors.length <= 1) return get().notify('A project needs at least one floor')
    get().commit()
    const floors = doc.floors.filter((_, k) => k !== i)
    set({
      doc: { ...doc, floors },
      floorIndex: Math.min(floorIndex > i ? floorIndex - 1 : floorIndex, floors.length - 1),
      selection: null,
      hover: null,
    })
    get().notify(`${floorName(doc.floors[i], i)} deleted`, { label: 'Undo', run: () => get().undo() })
  },
  renameFloor: (i, name) => {
    const { doc } = get()
    if (!doc.floors[i]) return
    get().commit()
    const floors = doc.floors.slice()
    floors[i] = { ...floors[i], name: name.trim() || undefined }
    set({ doc: { ...doc, floors } })
  },
  duplicateFloor: (i) => {
    const { doc } = get()
    if (doc.floors.length >= MAX_FLOORS) return get().notify(`A project can have up to ${MAX_FLOORS} floors`)
    const src = doc.floors[i]
    if (!src) return
    get().commit()
    const copy = clone(src)
    copy.id = uid()
    const ids = new Map<string, string>()
    copy.walls.forEach((w) => { const n = uid(); ids.set(w.id, n); w.id = n })
    copy.openings.forEach((o) => { o.id = uid(); o.wallId = ids.get(o.wallId) ?? o.wallId })
    copy.items.forEach((it) => (it.id = uid()))
    copy.rooms.forEach((r) => { r.id = uid(); r.wallIds = r.wallIds.map((w) => ids.get(w) ?? w) })
    copy.measures?.forEach((m) => (m.id = uid()))
    copy.name = `${floorName(src, i)} copy`
    const floors = [...doc.floors.slice(0, i + 1), copy, ...doc.floors.slice(i + 1)]
    set({ doc: { ...doc, floors }, floorIndex: i + 1, selection: null })
    get().notify(`${copy.name} added`)
  },
  moveFloor: (from, to) => {
    const { doc, floorIndex } = get()
    if (from === to || !doc.floors[from] || to < 0 || to >= doc.floors.length) return
    get().commit()
    const floors = doc.floors.slice()
    const [f] = floors.splice(from, 1)
    floors.splice(to, 0, f)
    const active = doc.floors[floorIndex].id
    set({ doc: { ...doc, floors }, floorIndex: floors.findIndex((x) => x.id === active) })
  },

  mutate: (fn, opts) => {
    if (opts?.commit !== false) get().commit()
    const { doc, floorIndex } = get()
    const floors = doc.floors.slice()
    const f = clone(floors[floorIndex])
    fn(f)
    floors[floorIndex] = f
    set({ doc: { ...doc, floors } })
  },

  renameProject: (name) => {
    get().commit()
    set({ doc: { ...get().doc, name } })
  },

  addWalls: (pts, closed) => {
    if (pts.length < 2) return
    get().mutate((f) => {
      const n = closed ? pts.length : pts.length - 1
      for (let i = 0; i < n; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        if (samePt(a, b)) continue
        f.walls.push({ id: uid(), x1: a[0], z1: a[1], x2: b[0], z2: b[1], thickness: 0.2, height: WALL_HEIGHT })
      }
    })
  },

  addRoom: (a, b) => {
    const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0])
    const minZ = Math.min(a[1], b[1]), maxZ = Math.max(a[1], b[1])
    if (maxX - minX < 0.5 || maxZ - minZ < 0.5) return
    get().addRoomPolygon([[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]])
  },

  addRoomPolygon: (pts, label) => {
    let name = ''
    get().mutate((f) => {
      const wallIds: string[] = []
      for (let i = 0; i < pts.length; i++) {
        wallIds.push(...fillEdge(f, pts[i], pts[(i + 1) % pts.length]))
      }
      name = label ?? `Room ${f.rooms.length + 1}`
      f.rooms.push({ id: uid(), name, color: '#f4f4f4', points: pts, wallIds })
    })
    get().notify(`${name} added · ${polygonArea(pts).toFixed(1)} m²`)
  },

  addOpening: (kind, wallId, t) => {
    const f = get().doc.floors[get().floorIndex]
    const w = f.walls.find((x) => x.id === wallId)
    if (!w) return
    const width = kind === 'door' ? 0.9 : 1.2
    if (wallLength(w) < width + 0.1) return get().notify('This wall is too short for a ' + kind)
    const id = uid()
    get().mutate((fl) => {
      fl.openings.push({
        id, wallId, kind, t: clampOpeningT(w, width, t), width,
        height: kind === 'door' ? 2.1 : 1.4, sill: kind === 'door' ? 0 : 0.9, flip: false,
      })
    })
  },

  addItem: (catalogId, at, rotation = 0, preset) => {
    const it = makeItem(catalogId, at[0], at[1])
    it.rotation = rotation
    if (preset) Object.assign(it, { name: preset.name, w: preset.w, d: preset.d, h: preset.h })
    const spot = resolveItem(currentFloor(), it)
    if (!spot) {
      wallWarning()
      return false
    }
    ;[it.x, it.z] = spot
    get().mutate((f) => {
      f.items.push(it)
    })
    get().notify(`${preset?.name ?? getCatalog(catalogId).name} placed`)
    return true
  },

  updateItem: (id, patch, opts) => {
    const cur = currentFloor().items.find((i) => i.id === id)
    if (!cur) return
    const next = { ...cur, ...patch }
    const moves = ['x', 'z', 'rotation', 'w', 'd'].some((k) => k in patch)
    if (moves) {
      // never through a wall: first settle the new size/rotation where it stands…
      const f = currentFloor()
      let at = resolveItem(f, { ...next, x: cur.x, z: cur.z })
      if (!at) return wallWarning()
      // …then travel towards the target in short steps, sliding along walls instead of tunnelling
      const tx = next.x, tz = next.z
      const STEP = 0.04
      for (let i = 0; i < 600; i++) {
        const dx = tx - at[0], dz = tz - at[1]
        const rem = Math.hypot(dx, dz)
        if (rem < 1e-4) break
        const k = Math.min(1, STEP / rem)
        const stepTo = resolveItem(f, { ...next, x: at[0] + dx * k, z: at[1] + dz * k })
        if (!stepTo) break
        // pushed back to where we were: the way is blocked
        const progress = Math.hypot(tx - stepTo[0], tz - stepTo[1])
        at = stepTo
        if (progress > rem - 1e-4) break
      }
      if (Math.hypot(at[0] - tx, at[1] - tz) > 0.3 && !opts?.quiet) wallWarning()
      ;[next.x, next.z] = at
    }
    get().mutate((f) => {
      const it = f.items.find((i) => i.id === id)
      if (it) Object.assign(it, patch, moves ? { x: next.x, z: next.z } : {})
    }, opts)
  },

  updateWall: (id, patch, opts) =>
    get().mutate((f) => {
      const w = f.walls.find((i) => i.id === id)
      if (!w) return
      Object.assign(w, patch)
      f.openings.filter((o) => o.wallId === id).forEach((o) => (o.t = clampOpeningT(w, o.width, o.t)))
    }, opts),

  updateOpening: (id, patch, opts) =>
    get().mutate((f) => {
      const o = f.openings.find((i) => i.id === id)
      if (!o) return
      Object.assign(o, patch)
      const w = f.walls.find((x) => x.id === o.wallId)
      if (w) o.t = clampOpeningT(w, o.width, o.t)
    }, opts),

  updateRoom: (id, patch) =>
    get().mutate((f) => {
      const r = f.rooms.find((i) => i.id === id)
      if (r) Object.assign(r, patch)
    }),

  setWallLength: (id, length) => {
    const f = get().doc.floors[get().floorIndex]
    const w = f.walls.find((x) => x.id === id)
    if (!w || length < 0.2) return
    const l = wallLength(w)
    const to: Vec2 = [w.x1 + ((w.x2 - w.x1) / l) * length, w.z1 + ((w.z2 - w.z1) / l) * length]
    get().commit()
    get().moveVertices([{ from: [w.x2, w.z2], to }])
  },

  /** Move shared corners: every wall end-point and room point at `from` goes to `to`. No commit. */
  setWallEnds: (id, a, b) =>
    get().mutate((f) => {
      const w = f.walls.find((x) => x.id === id)
      if (w) Object.assign(w, { x1: +a[0].toFixed(3), z1: +a[1].toFixed(3), x2: +b[0].toFixed(3), z2: +b[1].toFixed(3) })
      for (const o of f.openings) {
        const ow = f.walls.find((x) => x.id === o.wallId)
        if (ow) o.t = clampOpeningT(ow, o.width, o.t)
      }
    }, { commit: false }),

  setWallPoints: (list) =>
    get().mutate((f) => {
      for (const u of list) {
        const w = f.walls.find((x) => x.id === u.id)
        if (!w) continue
        if (u.end === 1) Object.assign(w, { x1: +u.p[0].toFixed(3), z1: +u.p[1].toFixed(3) })
        else Object.assign(w, { x2: +u.p[0].toFixed(3), z2: +u.p[1].toFixed(3) })
      }
      for (const o of f.openings) {
        const ow = f.walls.find((x) => x.id === o.wallId)
        if (ow) o.t = clampOpeningT(ow, o.width, o.t)
      }
    }, { commit: false }),

  setRoomPoints: (rooms) =>
    get().mutate((f) => {
      for (const u of rooms) {
        const r = f.rooms.find((x) => x.id === u.id)
        if (r) r.points = u.points.map((p) => [p[0], p[1]] as Vec2)
      }
    }, { commit: false }),

  finishRoomEdit: (roomIds) =>
    get().mutate((f) => {
      for (const r of f.rooms) {
        if (!roomIds.includes(r.id)) continue
        r.points = tidyOutline(r.points)
        // a wall moved away from a longer line leaves a step in the room outline: close it with a wall
        for (let i = 0; i < r.points.length; i++) r.wallIds.push(...fillEdge(f, r.points[i], r.points[(i + 1) % r.points.length]))
      }
      // walls squeezed to nothing or lying fully on top of another wall are leftovers of the drag
      const len = (w: Wall) => Math.hypot(w.x2 - w.x1, w.z2 - w.z1)
      const inside = (w: Wall, o: Wall) => {
        const L = len(o)
        if (L < 0.01) return false
        const ux = (o.x2 - o.x1) / L, uz = (o.z2 - o.z1) / L
        return [[w.x1, w.z1], [w.x2, w.z2]].every(([x, z]) => {
          const t = (x - o.x1) * ux + (z - o.z1) * uz
          return Math.abs((x - o.x1) * uz - (z - o.z1) * ux) < 0.03 && t > -0.03 && t < L + 0.03
        })
      }
      const drop = new Set<string>()
      for (const w of f.walls) {
        if (f.openings.some((o) => o.wallId === w.id)) continue
        if (len(w) < 0.05 || f.walls.some((o) => o.id !== w.id && !drop.has(o.id) && inside(w, o) && (len(o) > len(w) + 0.01 || o.id < w.id))) drop.add(w.id)
      }
      if (drop.size) {
        f.walls = f.walls.filter((w) => !drop.has(w.id))
        for (const r of f.rooms) r.wallIds = r.wallIds.filter((id) => !drop.has(id))
      }
    }, { commit: false }),

  moveVertices: (moves, opts) =>
    get().mutate((f) => {
      const touched = new Set<string>()
      for (const { from, to } of moves) {
        for (const w of f.walls) {
          if (!touched.has(w.id + 's') && samePt([w.x1, w.z1], from)) {
            w.x1 = to[0]; w.z1 = to[1]; touched.add(w.id + 's')
          }
          if (!touched.has(w.id + 'e') && samePt([w.x2, w.z2], from)) {
            w.x2 = to[0]; w.z2 = to[1]; touched.add(w.id + 'e')
          }
        }
        if (opts?.rooms !== false)
        for (const r of f.rooms)
          r.points.forEach((p, i) => {
            const key = r.id + i
            if (!touched.has(key) && samePt(p, from)) {
              r.points[i] = [to[0], to[1]]
              touched.add(key)
            }
          })
      }
      for (const o of f.openings) {
        const w = f.walls.find((x) => x.id === o.wallId)
        if (w) o.t = clampOpeningT(w, o.width, o.t)
      }
    }, { commit: false }),

  deleteSelection: () => {
    const sel = get().selection
    if (!sel) return
    if (sel.kind === 'room') {
      const r = get().doc.floors[get().floorIndex].rooms.find((x) => x.id === sel.id)
      if (r) setTimeout(() => get().notify(`${r.name} deleted`, { label: 'Undo', run: () => get().undo() }), 0)
    }
    get().mutate((f) => {
      if (sel.kind === 'item') f.items = f.items.filter((i) => i.id !== sel.id)
      if (sel.kind === 'measure') f.measures = (f.measures ?? []).filter((m) => m.id !== sel.id)
      if (sel.kind === 'opening') f.openings = f.openings.filter((i) => i.id !== sel.id)
      if (sel.kind === 'wall') {
        f.walls = f.walls.filter((i) => i.id !== sel.id)
        f.openings = f.openings.filter((o) => o.wallId !== sel.id)
      }
      if (sel.kind === 'room') {
        const room = f.rooms.find((r) => r.id === sel.id)
        if (!room) return
        f.rooms = f.rooms.filter((r) => r.id !== sel.id)
        // a wall on this room's outline goes too, unless a neighbouring room still uses it
        const onOutline = (pts: Vec2[], w: Wall) => {
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i], b = pts[(i + 1) % pts.length]
            const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
            const off = (x: number, z: number) => Math.abs((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0])) / L
            const t = (x: number, z: number) => ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (L * L)
            if (off(w.x1, w.z1) < 0.05 && off(w.x2, w.z2) < 0.05) {
              const t1 = t(w.x1, w.z1), t2 = t(w.x2, w.z2)
              if (Math.max(t1, t2) > 0.01 && Math.min(t1, t2) < 0.99) return true
            }
          }
          return false
        }
        const gone = new Set(
          f.walls.filter((w) => onOutline(room.points, w) && !f.rooms.some((r) => onOutline(r.points, w))).map((w) => w.id),
        )
        f.walls = f.walls.filter((w) => !gone.has(w.id))
        f.openings = f.openings.filter((o) => !gone.has(o.wallId))
        // and the furniture standing in it
        f.items = f.items.filter((it) => !pointInPolygon([it.x, it.z], room.points) || f.rooms.some((r) => pointInPolygon([it.x, it.z], r.points)))
        for (const r of f.rooms) r.wallIds = r.wallIds.filter((id) => !gone.has(id))
      }
    })
    set({ selection: null, hover: null })
  },

  duplicateSelection: () => {
    const sel = get().selection
    if (sel?.kind !== 'item') return
    const f = get().doc.floors[get().floorIndex]
    const src = f.items.find((i) => i.id === sel.id)
    if (!src) return
    const copy = { ...clone(src), id: uid(), x: src.x + 0.3, z: src.z + 0.3 }
    const spot = resolveItem(currentFloor(), copy) ?? [src.x, src.z]
    ;[copy.x, copy.z] = spot
    get().mutate((fl) => {
      fl.items.push(copy)
    })
    set({ selection: { kind: 'item', id: copy.id } })
  },

  rotateSelection: (delta) => {
    const sel = get().selection
    if (sel?.kind === 'item') {
      const it = get().doc.floors[get().floorIndex].items.find((i) => i.id === sel.id)
      if (it) get().updateItem(it.id, { rotation: it.rotation + delta })
    } else if (sel?.kind === 'opening') {
      const o = get().doc.floors[get().floorIndex].openings.find((i) => i.id === sel.id)
      if (o) get().updateOpening(o.id, { flip: !o.flip })
    }
  },

  nudgeSelection: (dx, dz) => {
    const sel = get().selection
    if (sel?.kind !== 'item') return
    const it = get().doc.floors[get().floorIndex].items.find((i) => i.id === sel.id)
    if (it) get().updateItem(it.id, { x: it.x + dx, z: it.z + dz })
  },

  addMeasure: (a, b) => {
    const id = uid()
    get().mutate((f) => {
      f.measures = [...(f.measures ?? []), { id, a, b }]
    })
    set({ selection: { kind: 'measure', id } })
  },

  toggleRoof: () => {
    const on = !get().doc.floors[get().floorIndex].roof
    get().mutate((f) => {
      f.roof = on
    })
    // while you edit this floor the roof stays see-through; the roof button previews it solid
    get().notify(on ? 'Roof added — preview it with the roof button below' : 'Roof removed')
  },

  setUnderlay: (u) =>
    get().mutate((f) => {
      f.underlay = u
    }),

  importPlan: (parts, opts) => {
    get().mutate((f) => {
      if (opts.replace) {
        f.walls = []
        f.openings = []
        f.rooms = []
        f.items = []
      }
      f.walls.push(...parts.walls)
      f.openings.push(...parts.openings)
      f.rooms.push(...parts.rooms)
      f.items.push(...parts.items)
      if (opts.underlay) f.underlay = opts.underlay
    })
    set({ selection: null })
    get().camera('reset')
    get().notify(
      `Imported ${parts.walls.length} walls, ${parts.openings.length} openings, ${parts.rooms.length} rooms, ${parts.items.length} items`,
    )
  },

  loadProject: (d) => {
    get().commit()
    set({ doc: d, floorIndex: 0, selection: null })
  },

}))

// persist the open project
let saveTimer: number | undefined
let skipNextSave = false
useStore.subscribe((s, prev) => {
  if (s.doc === prev.doc && s.projectId === prev.projectId) return
  if (skipNextSave) {
    skipNextSave = false
    return
  }
  if (s.projectId !== prev.projectId) return // freshly opened, nothing changed yet
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => writeProject(s.projectId, s.doc), 300)
})
window.addEventListener('beforeunload', () => flushSave())

// #projects in the address bar ↔ projects screen
useStore.subscribe((s, prev) => {
  if (s.screen === prev.screen) return
  const want = s.screen === 'projects' ? '#projects' : ''
  if (location.hash !== want) history.replaceState(null, '', want || location.pathname + location.search)
})
window.addEventListener('hashchange', () => {
  const s = useStore.getState()
  if (location.hash === '#projects' && s.screen !== 'projects') s.goToProjects()
})

export const useFloor = () => useStore((s) => s.doc.floors[s.floorIndex])
export const currentFloor = () => {
  const s = useStore.getState()
  return s.doc.floors[s.floorIndex]
}

export function findEntity(f: Floor, ref: EntityRef | null) {
  if (!ref) return null
  if (ref.kind === 'item') return f.items.find((i) => i.id === ref.id) ?? null
  if (ref.kind === 'wall') return f.walls.find((i) => i.id === ref.id) ?? null
  if (ref.kind === 'opening') return f.openings.find((i) => i.id === ref.id) ?? null
  if (ref.kind === 'measure') return (f.measures ?? []).find((i) => i.id === ref.id) ?? null
  return f.rooms.find((i) => i.id === ref.id) ?? null
}

// handy for debugging from the console
;(window as unknown as { __planner?: typeof useStore }).__planner = useStore
