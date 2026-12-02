/**
 * Multi-project persistence. Each project document lives under its own key so a large
 * traced image in one project doesn't slow the others; a small index lists them all.
 * Falls back to memory when localStorage is missing or full (e.g. inside a sandboxed frame).
 */
import { floorArea, uid } from './geometry'
import type { PlanDoc } from './types'

export interface ProjectMeta {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  area: number
  floors: number
  template?: string
}

const INDEX_KEY = 'house-planner:projects:v1'
const DOC_KEY = (id: string) => `house-planner:project:${id}`
const LEGACY_KEY = 'house-planner:v1'

const memory = new Map<string, string>()
export const kv = {
  get(k: string): string | null {
    try {
      const v = localStorage.getItem(k)
      if (v !== null) return v
    } catch {
      /* unavailable */
    }
    return memory.get(k) ?? null
  },
  set(k: string, v: string) {
    memory.set(k, v)
    try {
      localStorage.setItem(k, v)
    } catch {
      /* full or unavailable — memory copy keeps the session working */
    }
  },
  remove(k: string) {
    memory.delete(k)
    try {
      localStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  },
}

const valid = (d: unknown): d is PlanDoc => !!d && Array.isArray((d as PlanDoc).floors) && (d as PlanDoc).floors.length > 0

export function listProjects(): ProjectMeta[] {
  try {
    const list = JSON.parse(kv.get(INDEX_KEY) ?? '[]') as ProjectMeta[]
    return Array.isArray(list) ? list.sort((a, b) => b.updatedAt - a.updatedAt) : []
  } catch {
    return []
  }
}

function writeIndex(list: ProjectMeta[]) {
  kv.set(INDEX_KEY, JSON.stringify(list))
}

export function readProject(id: string): PlanDoc | null {
  try {
    const d = JSON.parse(kv.get(DOC_KEY(id)) ?? 'null')
    return valid(d) ? d : null
  } catch {
    return null
  }
}

export function writeProject(id: string, doc: PlanDoc, extra: Partial<ProjectMeta> = {}) {
  kv.set(DOC_KEY(id), JSON.stringify(doc))
  const list = listProjects()
  const now = Date.now()
  const meta: ProjectMeta = {
    ...(list.find((p) => p.id === id) ?? { id, createdAt: now }),
    ...extra,
    name: doc.name,
    updatedAt: now,
    area: doc.floors.reduce((s, f) => s + floorArea(f), 0),
    floors: doc.floors.length,
  } as ProjectMeta
  writeIndex([meta, ...list.filter((p) => p.id !== id)])
  return meta
}

export function removeProject(id: string) {
  kv.remove(DOC_KEY(id))
  writeIndex(listProjects().filter((p) => p.id !== id))
}

export const newProjectId = () => uid() + uid()

/** One-off: the single-document format used before projects existed. */
export function migrateLegacy(): string | null {
  if (listProjects().length) return null
  try {
    const d = JSON.parse(kv.get(LEGACY_KEY) ?? 'null')
    if (!valid(d)) return null
    const id = newProjectId()
    writeProject(id, d)
    kv.remove(LEGACY_KEY)
    return id
  } catch {
    return null
  }
}

const LAST_KEY = 'house-planner:last-project'
export const lastProjectId = () => kv.get(LAST_KEY)
export const setLastProjectId = (id: string) => kv.set(LAST_KEY, id)
