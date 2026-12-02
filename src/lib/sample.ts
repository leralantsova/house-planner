import { getCatalog } from './catalog'
import { uid } from './geometry'
import type { Floor, Item, Opening, PlanDoc, Wall } from './types'
import { WALL_HEIGHT } from './types'

const wall = (id: string, x1: number, z1: number, x2: number, z2: number, thickness = 0.25): Wall => ({
  id, x1, z1, x2, z2, thickness, height: WALL_HEIGHT,
})

const door = (wallId: string, t: number, width = 0.9, flip = false): Opening => ({
  id: uid(), wallId, kind: 'door', t, width, height: 2.1, sill: 0, flip,
})
const win = (wallId: string, t: number, width = 1.2, sill = 0.9, height = 1.4): Opening => ({
  id: uid(), wallId, kind: 'window', t, width, height, sill, flip: false,
})

export const makeItem = (catalogId: string, x: number, z: number, rotationDeg = 0): Item => {
  const c = getCatalog(catalogId)
  return { id: uid(), catalogId, x, z, rotation: (rotationDeg * Math.PI) / 180, w: c.w, d: c.d, h: c.h, color: c.color }
}

export const emptyFloor = (): Floor => ({ id: uid(), walls: [], openings: [], items: [], rooms: [], roof: false })

/** A ~40 m² one-bedroom flat, close to the Figma reference. */
export function sampleDoc(): PlanDoc {
  const walls = [
    wall('w-back', 0, 0, 8, 0),
    wall('w-right', 8, 0, 8, 5),
    wall('w-front', 8, 5, 0, 5),
    wall('w-left', 0, 5, 0, 0),
    wall('w-bed-side', 4.8, 0, 4.8, 3, 0.12),
    wall('w-bed-front', 4.8, 3, 8, 3, 0.12),
  ]
  const openings = [
    win('w-back', 2.4, 1.4),
    win('w-back', 6.6, 1.2),
    win('w-front', 6, 1.4),
    win('w-front', 1.7, 1.0, 1.1, 1.1),
    door('w-left', 4.0, 0.9),
    door('w-bed-front', 2.6, 0.8, true),
  ]
  const items = [
    // bedroom
    makeItem('double-bed', 6.6, 1.16),
    makeItem('nightstand', 7.65, 0.35),
    makeItem('nightstand', 5.55, 0.35),
    makeItem('wardrobe', 5.18, 2.0, -90),
    // living
    makeItem('rug', 1.75, 2.6, 90),
    makeItem('sofa', 0.62, 2.6, -90),
    makeItem('coffee-table', 1.75, 2.6, 90),
    makeItem('armchair', 2.95, 2.4, 90),
    makeItem('bookshelf', 0.8, 0.31),
    makeItem('floor-lamp', 0.4, 4.4),
    makeItem('house-plant', 4.35, 0.4),
    // dining
    makeItem('dining-table', 3.8, 3.95),
    makeItem('dining-chair', 3.4, 3.25),
    makeItem('dining-chair', 4.2, 3.25),
    makeItem('dining-chair', 3.4, 4.6, 180),
    makeItem('dining-chair', 4.2, 4.6, 180),
    // kitchen
    makeItem('kitchen-cabinet', 5.6, 4.57, 180),
    makeItem('kitchen-sink', 6.3, 4.57, 180),
    makeItem('stove', 7.0, 4.57, 180),
    makeItem('fridge', 7.57, 4.55, 180),
  ]
  return {
    name: 'Project 1',
    floors: [
      {
        id: uid(),
        walls,
        openings,
        items,
        roof: false,
        rooms: [
          {
            id: uid(),
            name: 'Living & kitchen',
            color: '#f4f4f4',
            points: [[0, 0], [4.8, 0], [4.8, 3], [8, 3], [8, 5], [0, 5]],
            wallIds: [],
          },
          { id: uid(), name: 'Bedroom', color: '#f7f5f3', points: [[4.8, 0], [8, 0], [8, 3], [4.8, 3]], wallIds: [] },
        ],
      },
    ],
  }
}
