/**
 * Starter projects. Each floor is described as a set of rectangular rooms that tile a
 * rectangle: the outline becomes thick exterior walls, shared room edges become partitions.
 */
import { clampOpeningT, nearestWall, uid } from './geometry'
import { emptyFloor, makeItem, sampleDoc } from './sample'
import type { Floor, Item, Opening, PlanDoc, Room, Wall } from './types'
import { WALL_HEIGHT } from './types'

interface RoomSpec { name: string; x: number; z: number; w: number; d: number; color?: string }
type OpeningSpec = [kind: 'door' | 'window', x: number, z: number, width?: number, opts?: { sill?: number; height?: number; flip?: boolean }]
type ItemSpec = [catalogId: string, x: number, z: number, rotationDeg?: number, color?: string]

interface FloorSpec {
  rooms: RoomSpec[]
  openings?: OpeningSpec[]
  items?: ItemSpec[]
  roof?: boolean
}

const EXT = 0.25
const INT = 0.12

function buildFloor(spec: FloorSpec): Floor {
  const f = emptyFloor()
  f.roof = !!spec.roof
  const xs = spec.rooms.flatMap((r) => [r.x, r.x + r.w])
  const zs = spec.rooms.flatMap((r) => [r.z, r.z + r.d])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs)
  const wall = (x1: number, z1: number, x2: number, z2: number, t: number): Wall => ({ id: uid(), x1, z1, x2, z2, thickness: t, height: WALL_HEIGHT })

  // exterior outline
  f.walls.push(wall(minX, minZ, maxX, minZ, EXT), wall(maxX, minZ, maxX, maxZ, EXT), wall(maxX, maxZ, minX, maxZ, EXT), wall(minX, maxZ, minX, minZ, EXT))

  // partitions: room edges inside the outline, merged per line
  const h = new Map<number, [number, number][]>()
  const v = new Map<number, [number, number][]>()
  const add = (m: Map<number, [number, number][]>, k: number, a: number, b: number) => m.set(k, [...(m.get(k) ?? []), [Math.min(a, b), Math.max(a, b)]])
  for (const r of spec.rooms) {
    if (r.z > minZ) add(h, r.z, r.x, r.x + r.w)
    if (r.z + r.d < maxZ) add(h, r.z + r.d, r.x, r.x + r.w)
    if (r.x > minX) add(v, r.x, r.z, r.z + r.d)
    if (r.x + r.w < maxX) add(v, r.x + r.w, r.z, r.z + r.d)
  }
  const union = (spans: [number, number][]) => {
    const s = [...spans].sort((a, b) => a[0] - b[0])
    const out: [number, number][] = []
    for (const [a, b] of s) {
      const last = out[out.length - 1]
      if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b)
      else out.push([a, b])
    }
    return out
  }
  h.forEach((spans, z) => union(spans).forEach(([a, b]) => f.walls.push(wall(a, z, b, z, INT))))
  v.forEach((spans, x) => union(spans).forEach(([a, b]) => f.walls.push(wall(x, a, x, b, INT))))

  f.rooms = spec.rooms.map<Room>((r) => ({
    id: uid(),
    name: r.name,
    color: r.color ?? '#f4f4f4',
    points: [[r.x, r.z], [r.x + r.w, r.z], [r.x + r.w, r.z + r.d], [r.x, r.z + r.d]],
    wallIds: [],
  }))

  for (const [kind, x, z, width = kind === 'door' ? 0.9 : 1.2, o = {}] of spec.openings ?? []) {
    const near = nearestWall(f, [x, z], 0.3)
    if (!near) continue
    const op: Opening = {
      id: uid(),
      wallId: near.wall.id,
      kind,
      width,
      t: clampOpeningT(near.wall, width, near.t),
      height: o.height ?? (kind === 'door' ? 2.1 : 1.4),
      sill: kind === 'door' ? 0 : o.sill ?? 0.9,
      flip: !!o.flip,
    }
    f.openings.push(op)
  }
  f.items = (spec.items ?? []).map(([id, x, z, rot = 0, color]): Item => {
    const it = makeItem(id, x, z, rot)
    if (color) it.color = color
    return it
  })
  return f
}

const doc = (name: string, floors: FloorSpec[]): PlanDoc => ({ name, floors: floors.map(buildFloor) })

/* ---------------------------------------------------------------- templates */

const studio = (): PlanDoc =>
  doc('Studio apartment', [
    {
      rooms: [
        { name: 'Studio', x: 0, z: 0, w: 4.4, d: 4.6 },
        { name: 'Bathroom', x: 4.4, z: 0, w: 1.6, d: 2.4, color: '#e9eef0' },
        { name: 'Hall', x: 4.4, z: 2.4, w: 1.6, d: 2.2, color: '#efeae4' },
      ],
      openings: [
        ['door', 5.2, 4.6, 0.9], ['door', 5.0, 2.4, 0.7, { flip: true }], ['door', 4.4, 3.5, 0.8],
        ['window', 1.1, 0, 1.2], ['window', 3.3, 0, 1.0, { sill: 1.1, height: 1.1 }], ['window', 0, 2.7, 1.4],
      ],
      items: [
        ['double-bed', 1.05, 1.16], ['nightstand', 2.1, 0.33],
        ['kitchen-cabinet', 2.6, 0.43], ['stove', 3.2, 0.43], ['kitchen-sink', 3.92, 0.43],
        ['dining-table', 3.3, 2.65, 90], ['dining-chair', 2.7, 2.35, 90], ['dining-chair', 2.7, 2.95, 90],
        ['sofa', 1.35, 4.03, 180], ['coffee-table', 1.35, 3.15], ['rug', 1.35, 3.3],
        ['toilet', 4.76, 0.46], ['washbasin', 5.5, 0.35], ['shower', 5.38, 1.84],
        ['wardrobe', 5.57, 3.5, 90],
      ],
    },
  ])

const familyHouse = (): PlanDoc =>
  doc('Family house', [
    {
      rooms: [
        { name: 'Living room', x: 0, z: 0, w: 6, d: 5 },
        { name: 'Kitchen & dining', x: 6, z: 0, w: 4, d: 5 },
        { name: 'Hall', x: 0, z: 5, w: 4, d: 3.5, color: '#efeae4' },
        { name: 'WC', x: 4, z: 5, w: 2, d: 3.5, color: '#e9eef0' },
        { name: 'Stairs', x: 6, z: 5, w: 4, d: 3.5, color: '#efeae4' },
      ],
      openings: [
        ['door', 2, 8.5, 1.0], ['door', 3.2, 5, 0.9], ['door', 4, 7.4, 0.7], ['door', 6, 3.8, 0.9], ['door', 7.2, 5, 0.9, { flip: true }],
        ['window', 1.6, 0, 1.6], ['window', 4.2, 0, 1.6], ['window', 7.85, 0, 1.0, { sill: 1.1, height: 1.1 }],
        ['window', 0, 2.5, 1.6], ['window', 10, 2.5, 1.2], ['window', 8, 8.5, 1.0], ['window', 5, 8.5, 0.6, { sill: 1.4, height: 0.6 }],
      ],
      items: [
        ['rug', 2.3, 2.5, 90], ['sofa', 0.62, 2.5, -90], ['coffee-table', 1.75, 2.5, 90], ['armchair', 3.1, 4.2], ['tv-stand', 5.74, 2.5, 90],
        ['floor-lamp', 0.4, 4.55], ['house-plant', 5.55, 0.45],
        ['fridge', 6.45, 0.46], ['stove', 7.1, 0.43], ['kitchen-sink', 7.85, 0.43], ['kitchen-cabinet', 8.6, 0.43], ['kitchen-cabinet', 9.2, 0.43],
        ['dining-table', 8, 3], ['dining-chair', 7.6, 2.3], ['dining-chair', 8.4, 2.3], ['dining-chair', 7.6, 3.7, 180], ['dining-chair', 8.4, 3.7, 180],
        ['dresser', 0.42, 6.6, -90], ['house-plant', 3.5, 8.0],
        ['toilet', 4.5, 5.39], ['washbasin', 5.45, 5.29],
        ['stairs', 9.3, 6.75],
      ],
    },
    {
      roof: true,
      rooms: [
        { name: 'Bedroom', x: 0, z: 0, w: 5, d: 4.5, color: '#f7f5f3' },
        { name: 'Guest room', x: 5, z: 0, w: 5, d: 4.5, color: '#f7f5f3' },
        { name: 'Hallway', x: 0, z: 4.5, w: 6, d: 1.4, color: '#efeae4' },
        { name: 'Bathroom', x: 0, z: 5.9, w: 3, d: 2.6, color: '#e9eef0' },
        { name: 'Kids room', x: 3, z: 5.9, w: 3, d: 2.6, color: '#eef1ea' },
        { name: 'Landing', x: 6, z: 4.5, w: 4, d: 4, color: '#efeae4' },
      ],
      openings: [
        ['door', 2.5, 4.5, 0.8], ['door', 5.5, 4.5, 0.8, { flip: true }], ['door', 1.5, 5.9, 0.7], ['door', 4.5, 5.9, 0.8], ['door', 6, 5.2, 0.9],
        ['window', 2.5, 0, 1.4], ['window', 7.5, 0, 1.6], ['window', 0, 7.2, 0.8, { sill: 1.2, height: 0.9 }],
        ['window', 4.5, 8.5, 1.0], ['window', 10, 2.5, 1.2], ['window', 8, 8.5, 1.0],
      ],
      items: [
        ['double-bed', 2.5, 1.16], ['nightstand', 1.45, 0.33], ['nightstand', 3.55, 0.33], ['wardrobe', 4.64, 3.2, 90],
        ['king-bed', 7.5, 1.21], ['nightstand', 6.3, 0.33], ['nightstand', 8.7, 0.33], ['dresser', 9.62, 3.0, 90],
        ['bathtub', 0.98, 6.34], ['toilet', 2.5, 8.05, 180], ['washbasin', 1.6, 8.15, 180],
        ['bunk-bed', 4.2, 7.9, 90], ['desk', 4.0, 6.33], ['office-chair', 4.0, 6.95, 180],
        ['house-plant', 6.5, 8.0],
      ],
    },
  ])

const villa = (): PlanDoc =>
  doc('Villa', [
    {
      rooms: [
        { name: 'Living room', x: 0, z: 0, w: 8, d: 6 },
        { name: 'Kitchen', x: 8, z: 0, w: 4, d: 6 },
        { name: 'Master bedroom', x: 12, z: 0, w: 5, d: 6, color: '#f7f5f3' },
        { name: 'Bedroom', x: 0, z: 6, w: 4.5, d: 4.5, color: '#f7f5f3' },
        { name: 'Bathroom', x: 4.5, z: 6, w: 3, d: 4.5, color: '#e9eef0' },
        { name: 'Hall', x: 7.5, z: 6, w: 4.5, d: 4.5, color: '#efeae4' },
        { name: 'Study', x: 12, z: 6, w: 5, d: 4.5, color: '#eef1ea' },
      ],
      openings: [
        ['door', 9.7, 10.5, 1.2], ['door', 7.5, 8.5, 0.8], ['door', 4, 6, 0.9], ['door', 9.7, 6, 1.2], ['door', 12, 8.5, 0.8, { flip: true }],
        ['door', 12, 3.5, 0.9], ['door', 5.6, 6, 0.8, { flip: true }],
        ['window', 2, 0, 2.2, { sill: 0.2, height: 2.1 }], ['window', 5.5, 0, 2.2, { sill: 0.2, height: 2.1 }], ['window', 10, 0, 1.2, { sill: 1.1, height: 1.1 }],
        ['window', 14.5, 0, 1.8], ['window', 0, 3, 1.8], ['window', 0, 8.3, 1.4], ['window', 17, 3, 1.4], ['window', 17, 8.3, 1.4],
        ['window', 2.2, 10.5, 1.4], ['window', 6, 10.5, 0.8, { sill: 1.3, height: 0.8 }], ['window', 14.5, 10.5, 1.6],
      ],
      items: [
        ['rug', 4, 3.2], ['sofa', 4, 4.9, 180], ['loveseat', 1.2, 3.1, -90], ['coffee-table', 4, 3.3], ['armchair', 6.6, 3.1, 90], ['tv-stand', 4, 0.33],
        ['floor-lamp', 0.5, 5.5], ['house-plant', 7.5, 5.5], ['house-plant', 0.5, 0.5],
        ['fridge', 8.45, 0.46], ['stove', 9.1, 0.43], ['kitchen-sink', 9.85, 0.43], ['kitchen-cabinet', 10.6, 0.43], ['kitchen-cabinet', 11.2, 0.43],
        ['dining-table', 10, 3.6, 90], ['dining-chair', 9.4, 3.2, -90], ['dining-chair', 9.4, 4.0, -90], ['dining-chair', 10.6, 3.2, 90], ['dining-chair', 10.6, 4.0, 90],
        ['king-bed', 14.5, 1.21], ['nightstand', 13.3, 0.33], ['nightstand', 15.7, 0.33], ['wardrobe', 16.57, 4.2, 90], ['armchair', 13, 5.2],
        ['double-bed', 2.2, 7.17], ['nightstand', 1.15, 6.33], ['wardrobe', 0.43, 9.4, -90],
        ['bathtub', 6, 6.44], ['shower', 5.0, 9.92], ['toilet', 7.0, 10.05, 180], ['washbasin', 6.0, 10.15, 180],
        ['dresser', 11.62, 7.3, 90], ['house-plant', 8.0, 10.0],
        ['desk', 14.5, 10.03, 180], ['office-chair', 14.5, 9.4], ['bookshelf', 16.7, 7.5, 90], ['armchair', 13, 7.0, 180],
        // garden
        ['tree', -2.4, 1.5], ['tree', 19.4, 9], ['shrub', -1.5, 8.5], ['shrub', 18.6, 1.5],
        ['parasol-table', 5, 13], ['garden-bench', 2.6, 13, -90], ['garden-bench', 7.4, 13, 90],
        ['planter', 10.5, 11.4], ['planter', 12.5, 11.4], ['fence', 0, 15], ['fence', 2, 15], ['fence', 4, 15], ['fence', 6, 15],
      ],
    },
  ])

const kidsRoom = (): PlanDoc =>
  doc('Kids room', [
    {
      rooms: [{ name: 'Kids room', x: 0, z: 0, w: 4.2, d: 3.6, color: '#eef1ea' }],
      openings: [['door', 3.4, 3.6, 0.8], ['window', 2.0, 0, 1.4]],
      items: [
        ['rug', 2.1, 1.9, 0, '#c99a86'], ['bunk-bed', 0.6, 1.2, 0, '#a7b7c4'], ['desk', 2.6, 0.48, 0, '#f6f6f6'], ['office-chair', 2.6, 1.1, 180],
        ['bookshelf', 4.0, 1.5, 90], ['dresser', 1.4, 3.2, 180, '#c99a86'], ['house-plant', 3.85, 0.35], ['side-table', 2.6, 2.2],
      ],
    },
  ])

const homeOffice = (): PlanDoc =>
  doc('Home office', [
    {
      rooms: [{ name: 'Office', x: 0, z: 0, w: 3.6, d: 3.2 }],
      openings: [['door', 2.9, 3.2, 0.8], ['window', 1.4, 0, 1.6]],
      items: [
        ['desk', 1.4, 0.48], ['office-chair', 1.4, 1.15, 180], ['bookshelf', 3.4, 0.9, 90], ['bookshelf', 3.4, 1.85, 90],
        ['armchair', 0.65, 2.55, -90], ['side-table', 0.6, 1.75], ['floor-lamp', 0.35, 3.0], ['rug', 1.5, 2.3, 0, '#d9d4cf'], ['house-plant', 3.3, 2.9],
      ],
    },
  ])

const tinyHouse = (): PlanDoc =>
  doc('Tiny house', [
    {
      rooms: [
        { name: 'Living & kitchen', x: 0, z: 0, w: 4.5, d: 3 },
        { name: 'Sleeping', x: 4.5, z: 0, w: 2.5, d: 3, color: '#f7f5f3' },
        { name: 'Shower room', x: 7, z: 0, w: 1.6, d: 3, color: '#e9eef0' },
      ],
      openings: [['door', 1.2, 3, 0.9], ['door', 4.5, 2.3, 0.8], ['door', 7, 2.3, 0.7, { flip: true }], ['window', 2.6, 0, 1.4], ['window', 5.7, 0, 1.0], ['window', 0, 1.5, 1.0]],
      items: [
        ['kitchen-cabinet', 0.43, 0.6, -90], ['stove', 0.43, 1.2, -90], ['kitchen-sink', 0.43, 1.9, -90],
        ['loveseat', 2.9, 2.43, 180], ['coffee-table', 2.9, 1.5],
        ['double-bed', 5.75, 1.08], ['toilet', 8.2, 0.46], ['shower', 7.75, 0.6], ['washbasin', 8.27, 1.7, 90],
        ['planter', 2.6, 3.6], ['shrub', -0.9, 3.4],
      ],
    },
  ])

export interface Template {
  id: string
  name: string
  blurb: string
  build: () => PlanDoc
}

export const TEMPLATES: Template[] = [
  { id: 'blank', name: 'Blank canvas', blurb: 'Start from an empty grid', build: () => ({ name: 'Untitled project', floors: [emptyFloor()] }) },
  { id: 'flat', name: 'One-bedroom flat', blurb: '40 m² · living, kitchen, bedroom', build: () => ({ ...sampleDoc(), name: 'One-bedroom flat' }) },
  { id: 'studio', name: 'Studio apartment', blurb: '28 m² · open plan with bathroom', build: studio },
  { id: 'house', name: 'Family house', blurb: '2 floors · 3 bedrooms · roof', build: familyHouse },
  { id: 'villa', name: 'Villa', blurb: '179 m² · 3 bedrooms, study, garden', build: villa },
  { id: 'tiny', name: 'Tiny house', blurb: '26 m² · compact living', build: tinyHouse },
  { id: 'kids', name: 'Kids room', blurb: 'Single room with bunk bed and desk', build: kidsRoom },
  { id: 'office', name: 'Home office', blurb: 'Desk, shelving and a reading corner', build: homeOffice },
]
