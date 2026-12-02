// All distances are in metres. Plan coordinates: x → right, z → down (2D) / towards viewer (3D).
export type Vec2 = [number, number]

export interface Wall {
  id: string
  x1: number
  z1: number
  x2: number
  z2: number
  thickness: number
  height: number
  /** finish of the outer face (both faces for partitions) */
  color?: string
}

export type OpeningKind = 'door' | 'window'

export interface Opening {
  id: string
  wallId: string
  kind: OpeningKind
  /** distance of the opening centre from the wall start point */
  t: number
  width: number
  height: number
  /** height of the bottom edge above the floor */
  sill: number
  /** door swing side */
  flip: boolean
  /** frame / door leaf finish */
  color?: string
}

export interface Item {
  id: string
  catalogId: string
  x: number
  z: number
  /** radians, clockwise in plan view */
  rotation: number
  w: number
  d: number
  h: number
  color?: string
  name?: string
}

/** A ruler measurement the user drew between two points. */
export interface Measure {
  id: string
  a: Vec2
  b: Vec2
}

export interface Room {
  id: string
  name: string
  points: Vec2[]
  color: string
  wallIds: string[]
}

export interface Underlay {
  src: string
  /** real-world width of the image in metres */
  width: number
  x: number
  z: number
  opacity: number
  /** image height / width, so the view can frame it */
  aspect?: number
}

export interface Floor {
  id: string
  walls: Wall[]
  openings: Opening[]
  items: Item[]
  rooms: Room[]
  roof: boolean
  underlay?: Underlay
  name?: string
  measures?: Measure[]
}

export interface PlanDoc {
  name: string
  floors: Floor[]
}

export type EntityKind = 'wall' | 'opening' | 'item' | 'room' | 'measure'
export interface EntityRef {
  kind: EntityKind
  id: string
}

export type Tool =
  | { type: 'select' }
  | { type: 'wall' }
  | { type: 'room'; shape?: string }
  | { type: 'opening'; kind: OpeningKind }
  | { type: 'place'; catalogId: string; preset?: PlacePreset }
  | { type: 'measure' }

/** Overrides applied when placing a catalogue item (name and size). */
export interface PlacePreset {
  name: string
  w: number
  d: number
  h: number
}

export const FLOOR_HEIGHT = 3
export const WALL_HEIGHT = 2.7
