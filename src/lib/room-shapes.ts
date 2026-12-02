import type { Vec2 } from './types'

/**
 * Pre-made room footprints. Shapes are written in "illustration space":
 * u runs from the back corner to the right corner, v from the back corner to
 * the left corner, as seen from the default 3D camera. They are mapped to plan
 * coordinates (x, z) = (-v, u) and centred on the origin, so a placed room
 * looks like its catalogue illustration.
 */
export interface RoomShape {
  id: string
  label: string
  points: Vec2[]
}

const notch = (W: number, D: number, corner: 'right' | 'back' | 'left' | 'front'): Vec2[] => {
  const hw = W / 2, hd = D / 2
  return {
    right: [[0, 0], [hw, 0], [hw, hd], [W, hd], [W, D], [0, D]],
    back: [[hw, 0], [W, 0], [W, D], [0, D], [0, hd], [hw, hd]],
    left: [[0, 0], [W, 0], [W, D], [hw, D], [hw, hd], [0, hd]],
    front: [[0, 0], [W, 0], [W, hd], [hw, hd], [hw, D], [0, D]],
  }[corner] as Vec2[]
}

const toPlan = (uv: Vec2[]): Vec2[] => {
  const pts = uv.map(([u, v]) => [-v, u] as Vec2)
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2
  return pts.map(([x, z]) => [+(x - cx).toFixed(3), +(z - cz).toFixed(3)] as Vec2)
}

export const ROOM_SHAPES: RoomShape[] = [
  { id: 'room-square', label: 'Square room', points: toPlan([[0, 0], [4, 0], [4, 4], [0, 4]]) },
  { id: 'room-deep', label: 'Long room', points: toPlan([[0, 0], [3, 0], [3, 4.6], [0, 4.6]]) },
  { id: 'room-wide', label: 'Wide room', points: toPlan([[0, 0], [5.2, 0], [5.2, 3], [0, 3]]) },
  { id: 'room-l-right', label: 'L-shaped room', points: toPlan(notch(4.4, 4.4, 'right')) },
  { id: 'room-l-back', label: 'L-shaped room', points: toPlan(notch(4.4, 4.4, 'back')) },
  { id: 'room-l-left', label: 'L-shaped room', points: toPlan(notch(4.4, 4.4, 'left')) },
  { id: 'room-l-front', label: 'L-shaped room', points: toPlan(notch(4.4, 4.4, 'front')) },
]

export const getRoomShape = (id?: string) => ROOM_SHAPES.find((s) => s.id === id)

/** Shape points placed at `at`, snapped so corners land on the 5 cm grid. */
export const placeShape = (shape: RoomShape, at: Vec2): Vec2[] => {
  const x = Math.round(at[0] * 20) / 20, z = Math.round(at[1] * 20) / 20
  return shape.points.map(([px, pz]) => [+(px + x).toFixed(3), +(pz + z).toFixed(3)] as Vec2)
}

/**
 * Like placeShape, but slides the room so its outer edges line up with nearby walls
 * (within 0.6 m), so rooms placed next to each other share walls instead of leaving gaps.
 */
export const snapShape = (shape: RoomShape, at: Vec2, walls: { x1: number; z1: number; x2: number; z2: number }[]): Vec2[] => {
  const pts = placeShape(shape, at)
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1])
  const edgesX = [Math.min(...xs), Math.max(...xs)], edgesZ = [Math.min(...zs), Math.max(...zs)]
  const vx = walls.filter((w) => Math.abs(w.x1 - w.x2) < 0.01).map((w) => w.x1)
  const hz = walls.filter((w) => Math.abs(w.z1 - w.z2) < 0.01).map((w) => w.z1)
  const best = (edges: number[], lines: number[]) => {
    let d = 0, m = 0.6
    for (const e of edges) for (const l of lines) if (Math.abs(l - e) < m) { m = Math.abs(l - e); d = l - e }
    return d
  }
  const dx = best(edgesX, vx), dz = best(edgesZ, hz)
  return pts.map(([x, z]) => [+(x + dx).toFixed(3), +(z + dz).toFixed(3)] as Vec2)
}

const files = import.meta.glob('../assets/rooms/*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>
const ART: Record<string, string> = {}
for (const [path, svg] of Object.entries(files)) {
  ART[path.split('/').pop()!.replace('.svg', '')] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}
export const roomArt = (id: string) => ART[id]
