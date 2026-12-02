export type ModelKind =
  | 'bed' | 'bunk' | 'table' | 'coffeeTable' | 'desk' | 'sideTable'
  | 'chair' | 'armchair' | 'officeChair' | 'stool'
  | 'sofa' | 'wardrobe' | 'bookshelf' | 'dresser' | 'nightstand' | 'tvStand' | 'kitchenCabinet'
  | 'fridge' | 'stove' | 'sink' | 'bathtub' | 'toilet' | 'washbasin' | 'shower'
  | 'lamp' | 'rug' | 'plant' | 'tree' | 'shrub' | 'bench' | 'parasol' | 'fence' | 'planter'
  | 'stairs'

export type CatalogTab = 'build' | 'outdoor' | 'furniture'

export interface CatalogItem {
  id: string
  name: string
  tab: CatalogTab
  section: string
  model: ModelKind
  /** footprint width (x), depth (z), height (y) in metres */
  w: number
  d: number
  h: number
  price: number
  description: string
  color?: string
}

const c = (
  id: string, name: string, tab: CatalogTab, section: string, model: ModelKind,
  w: number, d: number, h: number, price: number, description: string, color?: string,
): CatalogItem => ({ id, name, tab, section, model, w, d, h, price, description, color })

export const CATALOG: CatalogItem[] = [
  // Construction
  c('stairs', 'Stairs', 'build', 'Construction', 'stairs', 1, 3, 3, 2400, 'Straight 14-step staircase, one storey high. Place it on the lower floor: the floor above gets an opening over it.'),

  // Furniture — beds
  c('single-bed', 'Single bed', 'furniture', 'Beds', 'bed', 0.9, 2, 0.5, 320, 'Compact frame with slatted base and a 90 × 200 cm mattress.'),
  c('double-bed', 'Double bed', 'furniture', 'Beds', 'bed', 1.6, 2, 0.5, 690, 'Upholstered headboard, fits a 160 × 200 cm mattress.'),
  c('king-bed', 'King size bed', 'furniture', 'Beds', 'bed', 1.8, 2.1, 0.55, 940, 'Wide low frame for a 180 × 200 cm mattress.'),
  c('bunk-bed', 'Bunk bed', 'furniture', 'Beds', 'bunk', 0.95, 2.05, 1.6, 540, 'Two 90 × 200 cm sleeping places with a side ladder.'),

  // Tables
  c('dining-table', 'Dining table', 'furniture', 'Tables', 'table', 1.6, 0.9, 0.75, 450, 'Seats four to six. Solid top on four straight legs.'),
  c('coffee-table', 'Coffee table', 'furniture', 'Tables', 'coffeeTable', 1.1, 0.6, 0.4, 180, 'Low table with a lower shelf for magazines.'),
  c('desk', 'Desk', 'furniture', 'Tables', 'desk', 1.4, 0.7, 0.75, 260, 'Work desk with a drawer unit on one side.'),
  c('side-table', 'Side table', 'furniture', 'Tables', 'sideTable', 0.45, 0.45, 0.55, 70, 'Small round-edged table for the sofa or bedside.'),

  // Chairs
  c('dining-chair', 'Dining chair', 'furniture', 'Chairs', 'chair', 0.45, 0.5, 0.9, 85, 'Stackable chair with a straight backrest.'),
  c('armchair', 'Arm chair', 'furniture', 'Chairs', 'armchair', 0.85, 0.85, 0.85, 390, 'Deep lounge chair with padded arms.'),
  c('office-chair', 'Office chair', 'furniture', 'Chairs', 'officeChair', 0.6, 0.6, 1.05, 230, 'Height-adjustable swivel chair on five castors.'),
  c('bar-stool', 'Barstool', 'furniture', 'Chairs', 'stool', 0.4, 0.4, 0.75, 60, 'Counter-height stool with a footrest ring.'),

  // Sofas
  c('sofa', 'Three-seat sofa', 'furniture', 'Sofas', 'sofa', 2.2, 0.9, 0.8, 890, 'Three seat cushions, removable covers.'),
  c('loveseat', 'Love seat', 'furniture', 'Sofas', 'sofa', 1.5, 0.9, 0.8, 620, 'Two-seat sofa for smaller living rooms.'),

  // Cabinets
  c('wardrobe', 'Wardrobe', 'furniture', 'Cabinets', 'wardrobe', 1.8, 0.6, 2.2, 720, 'Three-door wardrobe with hanging rail and shelves.'),
  c('bookshelf', 'Bookshelf', 'furniture', 'Cabinets', 'bookshelf', 0.9, 0.35, 1.9, 140, 'Open shelving with five adjustable shelves.'),
  c('dresser', 'Chest of drawers', 'furniture', 'Cabinets', 'dresser', 1.2, 0.5, 0.85, 310, 'Six wide drawers with soft-close runners.'),
  c('nightstand', 'Nightstand', 'furniture', 'Cabinets', 'nightstand', 0.45, 0.4, 0.5, 90, 'Bedside cabinet with one drawer.'),
  c('tv-stand', 'TV stand', 'furniture', 'Cabinets', 'tvStand', 1.6, 0.4, 0.5, 210, 'Low media unit with two cabinet doors.'),
  c('kitchen-cabinet', 'Kitchen unit', 'furniture', 'Kitchen & bath', 'kitchenCabinet', 0.6, 0.6, 0.9, 190, 'Base cabinet with worktop and one door.'),

  // Kitchen & bath
  c('fridge', 'Fridge', 'furniture', 'Kitchen & bath', 'fridge', 0.6, 0.65, 1.85, 780, 'Freestanding fridge-freezer, 330 l.'),
  c('stove', 'Stove', 'furniture', 'Kitchen & bath', 'stove', 0.6, 0.6, 0.9, 540, 'Four-zone cooktop with oven below.'),
  c('kitchen-sink', 'Sink unit', 'furniture', 'Kitchen & bath', 'sink', 0.8, 0.6, 0.9, 360, 'Base unit with a single stainless-steel basin.'),
  c('bathtub', 'Bathtub', 'furniture', 'Kitchen & bath', 'bathtub', 1.7, 0.75, 0.55, 650, 'Built-in acrylic tub, 170 × 75 cm.'),
  c('shower', 'Shower', 'furniture', 'Kitchen & bath', 'shower', 0.9, 0.9, 2, 480, 'Walk-in shower tray with a glass screen.'),
  c('toilet', 'Toilet', 'furniture', 'Kitchen & bath', 'toilet', 0.4, 0.65, 0.8, 260, 'Floor-standing toilet with a concealed cistern.'),
  c('washbasin', 'Washbasin', 'furniture', 'Kitchen & bath', 'washbasin', 0.6, 0.45, 0.85, 210, 'Basin on a vanity unit with one drawer.'),

  // Decor
  c('floor-lamp', 'Floor lamp', 'furniture', 'Decor', 'lamp', 0.35, 0.35, 1.6, 120, 'Reading lamp with a linen shade.'),
  c('rug', 'Rug', 'furniture', 'Decor', 'rug', 2, 1.4, 0.01, 160, 'Flat-woven rug, 200 × 140 cm.', '#d9d4cf'),
  c('house-plant', 'House plant', 'furniture', 'Decor', 'plant', 0.4, 0.4, 1.1, 45, 'Large leafy plant in a ceramic pot.'),

  // Outdoor
  c('tree', 'Tree', 'outdoor', 'Garden', 'tree', 2.6, 2.6, 4.5, 300, 'Young deciduous tree, about 4.5 m tall.'),
  c('shrub', 'Shrub', 'outdoor', 'Garden', 'shrub', 1, 1, 0.9, 40, 'Rounded evergreen shrub.'),
  c('planter', 'Planter box', 'outdoor', 'Garden', 'planter', 1.2, 0.4, 0.5, 95, 'Raised planter for herbs and flowers.'),
  c('fence', 'Fence panel', 'outdoor', 'Garden', 'fence', 2, 0.08, 1.2, 70, 'Slatted timber fence panel, 2 m long.'),
  c('garden-bench', 'Garden bench', 'outdoor', 'Terrace', 'bench', 1.5, 0.6, 0.85, 180, 'Weatherproof slatted bench for three.'),
  c('parasol-table', 'Table with parasol', 'outdoor', 'Terrace', 'parasol', 1, 1, 2.3, 260, 'Round terrace table with a 2.5 m parasol.'),
]

export const CATALOG_BY_ID: Record<string, CatalogItem> = Object.fromEntries(CATALOG.map((i) => [i.id, i]))

export const getCatalog = (id: string): CatalogItem => CATALOG_BY_ID[id] ?? CATALOG[1]

export const formatPrice = (n: number) =>
  new Intl.NumberFormat('en-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
