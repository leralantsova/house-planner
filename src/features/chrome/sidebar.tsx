import { PanelLeft, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { CATALOG, type CatalogItem } from '@/lib/catalog'
import { useStore, type SidebarTab } from '@/lib/store'
import type { Tool } from '@/lib/types'
import { cn } from '@/lib/utils'
import { SymbolIcon } from '../plan/symbols'
import { catalogArt } from './catalog-art'
import { ROOM_SHAPES, roomArt } from '../../lib/room-shapes'
import { ArrowLeftIcon, DoorsArt, NavChairIcon, NavHouseIcon, NavTreeIcon, RoofArt, RoomsArt, StairsArt, WallsArt, WindowsArt } from './figma-art'

const TABS: { id: SidebarTab; label: string; title: string; icon: React.ReactNode }[] = [
  { id: 'build', label: 'Build', title: 'BUILD', icon: <NavHouseIcon /> },
  { id: 'outdoor', label: 'Outdoor', title: 'OUTDOOR', icon: <NavTreeIcon /> },
  { id: 'furniture', label: 'Furniture', title: 'FURNISH', icon: <NavChairIcon /> },
  { id: 'search', label: 'Search', title: 'SEARCH', icon: <Search className="size-[18px]" strokeWidth={2.4} /> },
]

type BuildTile = { key: string; label: string; art: React.ReactNode; tool?: Tool; action?: 'roof' | 'rooms' }
const BUILD: BuildTile[] = [
  { key: 'walls', label: 'Walls', art: <WallsArt width={84} height={87} />, tool: { type: 'wall' } },
  { key: 'rooms', label: 'Rooms', art: <RoomsArt width={91} height={87} />, action: 'rooms' },
]
const CONSTRUCTION: BuildTile[] = [
  { key: 'windows', label: 'Windows', art: <WindowsArt width={89} height={86} />, tool: { type: 'opening', kind: 'window' } },
  { key: 'doors', label: 'Doors', art: <DoorsArt width={67.6} height={90.6} />, tool: { type: 'opening', kind: 'door' } },
  { key: 'roof', label: 'Roof', art: <RoofArt width={91} height={87} />, action: 'roof' },
  { key: 'stairs', label: 'Stairs', art: <StairsArt width={88} height={69} />, tool: { type: 'place', catalogId: 'stairs' } },
]

const sameTool = (a: Tool, b?: Tool) =>
  !!b && a.type === b.type && JSON.stringify(a) === JSON.stringify(b)

function Tile({ label, art, active, onClick, onDragStart }: {
  label: string; art: React.ReactNode; active?: boolean; onClick: () => void; onDragStart?: (e: React.DragEvent) => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      className="group flex flex-col gap-1.5 text-left outline-none"
    >
      <span
        className={cn(
          'flex h-[117px] w-[114px] shrink-0 items-center justify-center rounded-[2px] bg-[#F2F2F2] transition-colors group-hover:bg-[#EAEAEA] group-focus-visible:ring-2 group-focus-visible:ring-ring',
          active && 'ring-2 ring-brand bg-brand-soft',
        )}
      >
        {art}
      </span>
      <span className={cn('w-[114px] truncate text-[11px] text-muted-foreground', active && 'text-brand')}>{label}</span>
    </button>
  )
}

function RoomGrid() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  return (
    <div className="grid grid-cols-[114px_114px] gap-x-[10px] gap-y-3">
      {ROOM_SHAPES.map((r) => {
        const t: Tool = { type: 'room', shape: r.id }
        const active = sameTool(t, tool)
        return (
          <Tile
            key={r.id}
            label={r.label}
            active={active}
            art={<img src={roomArt(r.id)} alt="" width={114} height={117} draggable={false} className="block" />}
            onClick={() => setTool(active ? { type: 'select' } : t)}
          />
        )
      })}
    </div>
  )
}

function CatalogGrid({ items }: { items: CatalogItem[] }) {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  return (
    <div className="grid grid-cols-[114px_114px] gap-x-[10px] gap-y-3">
      {items.map((c) => {
        const t: Tool = { type: 'place', catalogId: c.id }
        const active = sameTool(t, tool)
        return (
          <Tile
            key={c.id}
            label={c.name}
            active={active}
            art={catalogArt(c.id) ? <img src={catalogArt(c.id)} alt="" width={114} height={117} draggable={false} className="block" /> : <span className="block size-[84px]"><SymbolIcon kind={c.model} w={c.w} d={c.d} /></span>}
            onClick={() => setTool(active ? { type: 'select' } : t)}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/catalog-id', c.id)
              e.dataTransfer.effectAllowed = 'copy'
            }}
          />
        )
      })}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="text-[13px] text-foreground">{title}</h3>
      {children}
    </section>
  )
}

function BuildTiles({ tiles, onOpenRooms }: { tiles: BuildTile[]; onOpenRooms?: () => void }) {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const roof = useStore((s) => s.doc.floors[s.floorIndex].roof)
  const toggleRoof = useStore((s) => s.toggleRoof)
  return (
    <div className="grid grid-cols-[114px_114px] gap-x-[10px] gap-y-3">
      {tiles.map((t) => (
        <Tile
          key={t.key}
          label={t.action === 'roof' ? (roof ? 'Roof · on' : 'Roof') : t.label}
          art={t.art}
          active={t.action === 'roof' ? roof : t.action === 'rooms' ? tool.type === 'room' : sameTool(t.tool!, tool)}
          onClick={() => {
            if (t.action === 'roof') return toggleRoof()
            if (t.action === 'rooms') return onOpenRooms?.()
            setTool(sameTool(t.tool!, tool) ? { type: 'select' } : t.tool!)
          }}
        />
      ))}
    </div>
  )
}

function groupBySection(items: CatalogItem[]) {
  const groups = new Map<string, CatalogItem[]>()
  items.forEach((i) => groups.set(i.section, [...(groups.get(i.section) ?? []), i]))
  return [...groups.entries()]
}

export function Sidebar() {
  const open = useStore((s) => s.sidebarOpen)
  const setOpen = useStore((s) => s.setSidebarOpen)
  const tab = useStore((s) => s.tab)
  const setTab = useStore((s) => s.setTab)
  const [roomsPage, setRoomsPage] = useState(false)
  useEffect(() => {
    if (tab !== 'build') setRoomsPage(false)
  }, [tab])
  const query = useStore((s) => s.query)
  const setQuery = useStore((s) => s.setQuery)

  const q = query.trim().toLowerCase()
  const results = q
    ? CATALOG.filter((c) => [c.name, c.section, c.description, c.id].some((t) => t.toLowerCase().includes(q)))
    : []
  const buildResults = q ? [...BUILD, ...CONSTRUCTION].filter((t) => t.label.toLowerCase().includes(q)) : []

  if (!open)
    return (
      <div className="absolute left-4 top-6 z-20">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-lg" className="size-10 rounded-[12px] border-0 bg-transparent shadow-none hover:bg-black/[0.06]" onClick={() => setOpen(true)} aria-label="Open panel">
              <PanelLeft className="text-icon" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">Open panel</TooltipContent>
        </Tooltip>
      </div>
    )

  const title = TABS.find((t) => t.id === tab)!.title
  const openRooms = () => {
    setTab('build')
    setRoomsPage(true)
  }

  return (
    <aside className={cn('absolute left-4 top-4 z-20 flex max-h-[calc(100%-120px)] w-[262px] flex-col rounded-[14px] bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]', tab === 'search' && 'bottom-[104px]')}>
      <div className="flex flex-col gap-3 px-3 pt-3.5">
        <div className="flex items-center justify-between">
          <h1 className="text-[26px] leading-none tracking-[-0.01em] text-foreground">{title}</h1>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" onClick={() => setOpen(false)} aria-label="Collapse panel">
                <PanelLeft className="text-icon" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Collapse panel</TooltipContent>
          </Tooltip>
        </div>
        <div className="flex h-[44px] w-[238px] items-center gap-[2px] rounded-[12px] bg-[#B1B1B1]/20 p-1">
          {TABS.map((t) => (
            <Tooltip key={t.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => { setTab(t.id); setRoomsPage(false) }}
                  aria-label={t.label}
                  className={cn(
                    'flex h-9 w-[56px] items-center justify-center rounded-[8px] transition-colors',
                    tab === t.id ? 'bg-[#212121] text-white' : 'text-icon hover:bg-white/60 hover:text-[#212121]',
                  )}
                >
                  {t.icon}
                </button>
              </TooltipTrigger>
              <TooltipContent>{t.label}</TooltipContent>
            </Tooltip>
          ))}
        </div>
        {tab === 'search' && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-icon" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Escape') setQuery('')
              }}
              placeholder="Search"
              aria-label="Search"
              className="h-6 rounded-md pl-7 pr-7 text-[11px]"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label="Clear search">
                <X className="size-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className={cn('scrollbar-thin mt-3 min-h-0 flex-auto overflow-y-auto px-3 pb-3.5', tab === 'search' && !q && 'flex')}>
        {tab === 'search' && !q ? (
          <div className="m-auto flex max-w-[200px] flex-col items-center gap-3 pb-10 text-center">
            <Search className="size-7 text-foreground" strokeWidth={1.8} />
            <h3 className="text-[18px] leading-tight text-foreground">Explore the catalogue</h3>
            <p className="text-[13px] leading-[1.35] text-muted-foreground">Find furniture, decor and building tools by name, then click one to add it to your plan.</p>
          </div>
        ) : tab === 'search' ? (
          <div className="flex flex-col gap-5">
            {q && buildResults.length > 0 && (
              <Section title="Build">
                <BuildTiles tiles={buildResults} onOpenRooms={openRooms} />
              </Section>
            )}
            {q && results.length > 0 && (
              <Section title={`${results.length} item${results.length === 1 ? '' : 's'}`}>
                <CatalogGrid items={results} />
              </Section>
            )}
            {q && !results.length && !buildResults.length && (
              <p className="py-6 text-center text-xs text-muted-foreground">Nothing matches “{query}”. Try a word like bed, sofa or lamp.</p>
            )}
          </div>
        ) : tab === 'build' && roomsPage ? (
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => setRoomsPage(false)}
              className="-ml-1 flex items-center gap-1.5 self-start rounded-[8px] py-1 pl-1 pr-2 text-[15px] font-medium text-foreground hover:bg-muted"
            >
              <ArrowLeftIcon className="size-4" />
              Rooms
            </button>
            <RoomGrid />
          </div>
        ) : tab === 'build' ? (
          <div className="flex flex-col gap-5">
            <Section title="Build">
              <BuildTiles tiles={BUILD} onOpenRooms={openRooms} />
            </Section>
            <Section title="Construction">
              <BuildTiles tiles={CONSTRUCTION} />
            </Section>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {groupBySection(CATALOG.filter((c) => c.tab === tab)).map(([section, items]) => (
              <Section key={section} title={section}>
                <CatalogGrid items={items} />
              </Section>
            ))}
            <p className="text-[10px] leading-4 text-muted-foreground">Click an item, then click in the plan to place it — or drag it onto the canvas. Hold Shift to place several.</p>
          </div>
        )}
      </div>
    </aside>
  )
}
