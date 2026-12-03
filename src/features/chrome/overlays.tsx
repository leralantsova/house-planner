import { shareLink, svgToPng } from '@/lib/share'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { getRoomShape } from '@/lib/room-shapes'
import {
  ArrowDown, Link2, ArrowUp, ChevronDown, CircleHelp, CirclePlus, Copy, Eye, EyeOff, GripVertical, Layers, Pencil, Download, FilePlus2, FileUp, FolderDown, Maximize, Trash2,
  Redo2, RotateCcw, RotateCw, Ruler, Grid2x2, Share2, Undo2, PenLine } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getCatalog } from '@/lib/catalog'
import { floorArea } from '@/lib/geometry'
import { floorName, MAX_FLOORS, useStore } from '@/lib/store'
import type { PlanDoc } from '@/lib/types'
import { cn } from '@/lib/utils'
import { bridge2d } from '../plan/plan-view'
import { PlanThumb } from '@/components/plan-thumb'
import { ArrowLeftIcon, SmallItemIcon, View2DIcon, View3DIcon } from './figma-art'
import { bridge3d } from '../scene/scene-view'

const glass = 'bg-[#b4b4b4]/45 backdrop-blur-md'

type DownloadsNS = { save: (r: { filename: string; data: Blob | string }) => Promise<unknown> } | null
type ClaudeHost = { use: (name: string) => Promise<unknown> }

/** Inside a published claude.ai page, downloads go through the host's `downloads` capability. */
let downloadsNS: Promise<DownloadsNS> | null = null
function hostDownloads(): Promise<DownloadsNS> {
  const host = (window as unknown as { claude?: ClaudeHost }).claude
  if (!host?.use) return Promise.resolve(null)
  downloadsNS ??= Promise.race([
    host.use('downloads').then((ns) => (ns as DownloadsNS) ?? null).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), 4000)),
  ])
  return downloadsNS
}

async function download(name: string, data: Blob): Promise<boolean> {
  const ns = await hostDownloads()
  if (ns) {
    try {
      await ns.save({ filename: name, data })
      return true
    } catch {
      return false
    }
  }
  const url = URL.createObjectURL(data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return true
}

const dataUrlToBlob = (u: string) => {
  const [head, b64] = u.split(',')
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return new Blob([arr], { type: head.slice(5).split(';')[0] })
}

/* ------------------------------------------------------------------ top bar */

function ProjectName() {
  const name = useStore((s) => s.doc.name)
  const rename = useStore((s) => s.renameProject)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(name)
  useEffect(() => setText(name), [name])
  if (editing)
    return (
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setEditing(false)
          if (text.trim() && text !== name) rename(text.trim())
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') { setText(name); setEditing(false) }
        }}
        className="w-40 rounded bg-white/70 px-1 font-display text-[16px] font-medium uppercase outline-none"
      />
    )
  return (
    <button type="button" onClick={() => setEditing(true)} className="rounded px-1 font-display text-[16px] font-medium uppercase hover:bg-white/60" title="Rename project">
      {name}
    </button>
  )
}

function ShareMenu() {
  const doc = useStore((s) => s.doc)
  const view = useStore((s) => s.view)
  const notify = useStore((s) => s.notify)
  const loadProject = useStore((s) => s.loadProject)
  const fileRef = useRef<HTMLInputElement>(null)
  const slug = doc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'project'

  const [link, setLink] = useState<string | null>(null)

  const image = async () => {
    let blob: Blob | null = null
    if (view === '3d' && bridge3d.current) blob = dataUrlToBlob(bridge3d.current.snapshot())
    else if (bridge2d.svg) blob = await svgToPng(bridge2d.svg)
    if (blob && (await download(`${slug}-${view === '3d' ? '3d' : 'plan'}.png`, blob))) notify('Image saved')
  }

  const copyLink = async () => {
    const url = await shareLink(doc)
    try {
      await navigator.clipboard.writeText(url)
      notify('Link copied — whoever opens it gets their own copy of this project')
    } catch {
      setLink(url) // clipboard blocked (e.g. inside a frame): show it to copy by hand
    }
  }

  return (
    <>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button variant="brand" size="icon-lg" className="size-10 rounded-[12px]" aria-label="Share and export">
                <Share2 className="size-[18px]" fill="currentColor" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>Share & export</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Share</DropdownMenuLabel>
          <DropdownMenuItem onSelect={copyLink}>
            <Link2 /> Copy link to project
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={image}>
            <Download /> Download {view === '3d' ? '3D view' : 'plan'} (.png)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>File</DropdownMenuLabel>
          <DropdownMenuItem
            onSelect={async () => {
              if (await download(`${slug}.json`, new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }))) notify('Project exported')
            }}
          >
            <FolderDown /> Export project (.json)
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
            <FileUp /> Open project…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => useStore.getState().goToProjects()}>
            <FilePlus2 /> New project…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={!!link} onOpenChange={(o) => !o && setLink(null)}>
        <DialogContent className="max-w-[420px]">
          <DialogTitle>Link to this project</DialogTitle>
          <p className="text-[13px] text-muted-foreground">Copy it and send it. Whoever opens it gets their own copy to edit — your project stays as it is.</p>
          <textarea readOnly value={link ?? ''} onFocus={(e) => e.currentTarget.select()} className="h-24 w-full resize-none rounded-[8px] bg-muted p-2 text-[11px] break-all outline-none" />
        </DialogContent>
      </Dialog>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          f.text().then((t) => {
            try {
              const d = JSON.parse(t) as PlanDoc
              if (!Array.isArray(d.floors)) throw new Error()
              loadProject(d)
              notify(`Opened “${d.name}”`)
            } catch {
              notify('That file is not a House Planner project')
            }
          })
        }}
      />
    </>
  )
}

function HelpButton() {
  const open = useStore((s) => s.shortcutsOpen)
  const setOpen = useStore((s) => s.setShortcutsOpen)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="icon-lg" className="size-10 rounded-[12px]" aria-label="Shortcuts" aria-pressed={open} onClick={() => setOpen(!open)}>
          <CircleHelp className="size-[18px]" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Shortcuts</TooltipContent>
    </Tooltip>
  )
}

export function TopBar() {
  const area = useStore((s) => floorArea(s.doc.floors[s.floorIndex]))
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  return (
    <header
      className={cn('absolute right-4 top-4 z-10 flex h-14 items-center justify-between rounded-[12px] p-2', glass, sidebarOpen ? 'left-[294px]' : 'left-[72px]')}
    >
      <div className="flex h-10 items-center gap-2 rounded-[8px] bg-white/45 px-3 text-sm">
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" className="rounded p-0.5 hover:bg-white/60" aria-label="All projects" onClick={() => useStore.getState().goToProjects()}>
              <ArrowLeftIcon className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>All projects</TooltipContent>
        </Tooltip>
        <ProjectName />
        <span className="text-xs text-foreground/60">|</span>
        <span className="flex items-center gap-1.5 font-display text-[16px] font-medium">
          <SmallItemIcon className="size-[14px]" aria-hidden />
          {Math.round(area)} m²
        </span>
        <span className="text-xs text-foreground/60">|</span>
        <FloorSwitcher />
      </div>
      <div className="flex items-center gap-1.5">
        <div className="mr-1 flex items-center gap-0.5 rounded-[8px] bg-white/45 p-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" disabled={!canUndo} onClick={() => useStore.getState().undo()} aria-label="Undo" className="hover:bg-white/70">
                <Undo2 />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Undo</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" disabled={!canRedo} onClick={() => useStore.getState().redo()} aria-label="Redo" className="hover:bg-white/70">
                <Redo2 />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Redo</TooltipContent>
          </Tooltip>
        </div>
        <HelpButton />
        <ShareMenu />
      </div>
    </header>
  )
}

/* ------------------------------------------------------------------ bottom left */

export function ViewSwitch() {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const measuring = useStore((s) => s.tool.type === 'measure')
  const toggleRuler = () => {
    const st = useStore.getState()
    if (measuring) return st.setTool({ type: 'select' })
    st.setView('2d') // measurements live in the 2D plan
    st.setTool({ type: 'measure' })
  }
  const camera = useStore((s) => s.camera)
  const hasRoof = useStore((s) => s.doc.floors[s.floorIndex].roof)
  const roofVisible = useStore((s) => s.roofVisible)
  const drawStyle = useStore((s) => s.drawStyle)
  const toggleDrawStyle = useStore((s) => s.toggleDrawStyle)
  const toggleRoofVisible = useStore((s) => s.toggleRoofVisible)
  const ctl = (label: string, icon: React.ReactNode, onClick: () => void, active = false) => (
    <Tooltip key={label}>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          className={cn('flex size-10 items-center justify-center rounded-[8px] text-icon transition-colors hover:bg-white/70 hover:text-foreground', active && 'bg-white text-brand')}
        >
          {icon}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
  return (
    <div className="absolute bottom-4 left-4 z-10 flex items-end gap-2">
      <div className={cn('flex h-14 items-center gap-1.5 rounded-[12px] p-2', glass)}>
        {(['3d', '2d'] as const).map((v, i) => (
          <div key={v} className="flex items-center gap-1.5">
            {i === 1 && <span className="text-xs text-foreground/60">|</span>}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setView(v)}
                  aria-label={v === '3d' ? '3D view' : '2D plan'}
                  aria-pressed={view === v}
                  className={cn(
                    'group flex size-10 items-center justify-center rounded-[8px] transition-colors',
                    view === v ? 'bg-primary' : 'bg-[#f5f5f5] hover:bg-white',
                  )}
                >
                  {v === '3d' ? (
                    <View3DIcon className={cn('h-[27px] w-6 transition-opacity', view !== v && 'opacity-50 group-hover:opacity-100')} />
                  ) : (
                    <View2DIcon
                      className={cn(
                        'h-6 w-[25px] transition-opacity',
                        view === v ? '[&_rect[fill]]:fill-white [&_rect[stroke]]:stroke-white' : 'opacity-50 group-hover:opacity-100',
                      )}
                    />
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent>{v === '3d' ? '3D view' : '2D plan'}</TooltipContent>
            </Tooltip>
          </div>
        ))}
      </div>
      <div className={cn('flex h-14 items-center gap-0.5 rounded-[12px] p-2', glass)}>
        {view === '3d' && ctl('Rotate left', <RotateCcw className="size-4" />, () => camera('left'))}
        {view === '3d' && ctl('Rotate right', <RotateCw className="size-4" />, () => camera('right'))}
        {view === '3d' && ctl('Top view', <Grid2x2 className="size-4" />, () => camera('top'))}
        {view === '3d' && ctl(drawStyle ? 'Drawing style — switch to shaded' : 'Shaded — switch to drawing style', <PenLine className="size-4" />, toggleDrawStyle, drawStyle)}
        {view === '3d' && hasRoof && ctl(roofVisible ? 'Hide roof' : 'Show roof', roofVisible ? <Eye className="size-4" /> : <EyeOff className="size-4" />, toggleRoofVisible, !roofVisible)}
        {ctl('Fit to plan', <Maximize className="size-4" />, () => camera('reset'))}
        {ctl(measuring ? 'Stop measuring' : 'Ruler — measure distances', <Ruler className="size-4" />, toggleRuler, measuring)}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ floors + minimap */

function Minimap() {
  const floor = useStore((s) => s.doc.floors[s.floorIndex])
  return (
    <button
      type="button"
      onClick={() => useStore.getState().camera('reset')}
      className="size-[117px] rounded-[2px] bg-[#F2F2F2] p-1.5 transition-colors hover:bg-[#EAEAEA]"
      aria-label="Minimap — click to fit"
    >
      <PlanThumb floor={floor} />
    </button>
  )
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Floor number in the bottom-right switcher; opens the floor menu. */
function FloorMenu() {
  const floorIndex = useStore((s) => s.floorIndex)
  const setOpen = useStore((s) => s.setFloorMenuOpen)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label="Floors"
          onClick={() => setOpen(true)}
          className="rounded-[8px] px-1.5 py-0.5 font-display text-[15px] font-medium tabular-nums hover:bg-white/70"
        >
          {pad2(floorIndex + 1)}
        </button>
      </TooltipTrigger>
      <TooltipContent side="left">Floors</TooltipContent>
    </Tooltip>
  )
}

function FloorRow({ i, active, onPick }: { i: number; active: boolean; onPick: () => void }) {
  const floor = useStore((s) => s.doc.floors[i])
  const count = useStore((s) => s.doc.floors.length)
  const rename = useStore((s) => s.renameFloor)
  const duplicate = useStore((s) => s.duplicateFloor)
  const remove = useStore((s) => s.deleteFloor)
  const move = useStore((s) => s.moveFloor)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(floorName(floor, i))
  const [over, setOver] = useState<'above' | 'below' | null>(null)
  useEffect(() => setText(floorName(floor, i)), [floor, i])
  const iconBtn = 'flex size-8 shrink-0 items-center justify-center rounded-[8px] text-icon transition-colors hover:bg-white hover:text-foreground disabled:pointer-events-none disabled:text-icon-disabled'
  return (
    <li
      draggable={!editing}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/floor-index', String(i))
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('text/floor-index')) return
        e.preventDefault()
        const r = e.currentTarget.getBoundingClientRect()
        setOver(e.clientY < r.top + r.height / 2 ? 'above' : 'below')
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        const from = Number(e.dataTransfer.getData('text/floor-index'))
        // the list shows the top floor first, so "above" means a higher index
        const to = over === 'above' ? (from < i ? i : i + 1) : from > i ? i : i - 1
        setOver(null)
        if (Number.isFinite(from)) move(from, Math.max(0, Math.min(count - 1, to)))
      }}
      className={cn(
        'group relative flex h-11 items-center gap-1 rounded-[8px] pl-1 pr-1 transition-colors',
        active ? 'bg-muted' : 'hover:bg-muted/70',
        over === 'above' && 'before:absolute before:inset-x-2 before:-top-px before:h-0.5 before:rounded before:bg-brand',
        over === 'below' && 'after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded after:bg-brand',
      )}
    >
      <span className="flex size-7 shrink-0 cursor-grab items-center justify-center text-icon active:cursor-grabbing" aria-hidden>
        <GripVertical className="size-4" />
      </span>
      {editing ? (
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            setEditing(false)
            rename(i, text)
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') { setText(floorName(floor, i)); setEditing(false) }
          }}
          className="h-8 min-w-0 flex-1 rounded-[8px] bg-white px-2 text-[14px] outline-none ring-2 ring-brand/40"
        />
      ) : (
        <button type="button" onClick={onPick} onDoubleClick={() => setEditing(true)} className="flex min-w-0 flex-1 flex-col items-start text-left">
          <span className={cn('w-full truncate text-[14px] leading-tight', active ? 'text-foreground' : 'text-foreground/80')}>{floorName(floor, i)}</span>
          <span className="text-[10px] leading-tight text-muted-foreground">
            {floor.walls.length ? `${Math.round(floorArea(floor))} m² · ${floor.items.length} items` : 'Empty'}
          </span>
        </button>
      )}
      <span className="flex items-center opacity-70 transition-opacity group-hover:opacity-100">
        <button type="button" className={iconBtn} aria-label="Rename floor" onClick={() => setEditing(true)}>
          <Pencil className="size-4" />
        </button>
        <button type="button" className={iconBtn} aria-label="Duplicate floor" disabled={count >= MAX_FLOORS} onClick={() => duplicate(i)}>
          <Copy className="size-4" />
        </button>
        <button type="button" className={cn(iconBtn, 'hover:text-brand')} aria-label="Delete floor" disabled={count <= 1} onClick={() => remove(i)}>
          <Trash2 className="size-4" />
        </button>
      </span>
    </li>
  )
}

/** Floor picker pill (top-left of the canvas) with the floor list. */
export function FloorSwitcher() {
  const floors = useStore((s) => s.doc.floors)
  const floorIndex = useStore((s) => s.floorIndex)
  const open = useStore((s) => s.floorMenuOpen)
  const setOpen = useStore((s) => s.setFloorMenuOpen)
  const selectFloor = useStore((s) => s.selectFloor)
  const addFloor = useStore((s) => s.addFloor)
  const full = floors.length >= MAX_FLOORS
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Floors"
          className="-mx-1 flex h-8 items-center gap-1.5 rounded-[8px] px-1.5 transition-colors hover:bg-white/60 data-[state=open]:bg-white/60"
        >
          <Layers className="size-4 text-foreground/70" />
          <span className="max-w-[160px] truncate font-display text-[16px] font-medium">{floorName(floors[floorIndex], floorIndex)}</span>
          <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={16} className="w-[300px] rounded-[12px] p-1.5 shadow-none" onPointerDown={(e) => e.stopPropagation()}>
        <ul className="flex flex-col-reverse gap-0.5">
          {floors.map((f, i) => (
            <FloorRow key={f.id} i={i} active={i === floorIndex} onPick={() => { selectFloor(i); setOpen(false) }} />
          ))}
        </ul>
        <div className="my-1.5 h-px bg-border" />
        <button
          type="button"
          disabled={full}
          onClick={() => { addFloor(); setTimeout(() => setOpen(false), 350) }}
          className="flex h-11 w-full items-center gap-2.5 rounded-[8px] px-2 text-left transition-colors hover:bg-brand-soft/60 disabled:pointer-events-none disabled:opacity-50"
        >
          <CirclePlus className="size-5 fill-brand text-white" />
          <span className="flex-1 font-display text-[14px] font-medium text-brand">New floor</span>
          <span className="text-[11px] text-muted-foreground">{full ? 'Limit reached' : `Up to ${MAX_FLOORS} floors`}</span>
        </button>
      </PopoverContent>
    </Popover>
  )
}

export function FloorSelector() {
  const floorIndex = useStore((s) => s.floorIndex)
  const count = useStore((s) => s.doc.floors.length)
  const goUp = useStore((s) => s.goUp)
  const goDown = useStore((s) => s.goDown)
  const isTop = floorIndex === count - 1
  return (
    <div className="absolute bottom-4 right-4 z-10 flex items-end gap-2.5">
      <div className={cn('flex h-[117px] w-[52px] flex-col items-center justify-between rounded-[12px] p-1.5', glass)}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button size="icon-lg" className="size-10 rounded-[12px] disabled:bg-[#f5f5f5]" onClick={goUp} disabled={isTop} aria-label="Go up a floor">
                <ArrowUp className="size-[18px]" />
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent side="left">{count > 1 ? 'Floor above' : 'Add floors from the floor menu in the header'}</TooltipContent>
        </Tooltip>
        <FloorMenu />
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button variant="light" size="icon-lg" className="size-10 rounded-[12px] disabled:bg-[#f5f5f5]" onClick={goDown} disabled={floorIndex === 0} aria-label="Go down a floor">
                <ArrowDown className="size-[18px]" />
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent side="left">{count > 1 ? 'Floor below' : 'Add floors from the floor menu in the header'}</TooltipContent>
        </Tooltip>
      </div>
      <Minimap />
    </div>
  )
}

/* ------------------------------------------------------------------ tool hint + toast */

const HINTS: Record<string, string> = {
  wall: 'Click to start a wall, click again for each corner. Double-click, right-click or Esc to finish. Hold Shift for free angles.',
  room: 'Drag a rectangle to create a room with four walls.',
  roomShape: 'Click to place the room · walls touching another room are shared · hold Shift to place several.',
  door: 'Click on a wall to add a door.',
  window: 'Click on a wall to add a window.',
  place: 'Click to place · R to rotate · hold Shift to place several.',
  measure: 'Drag, or click twice, to measure. Snaps to walls and furniture · Shift for any angle · select a line and press Delete to remove it.',
}

const HINT_SEEN = 'hp-tool-hint-seen'

/** The how-to pill shows once, the first time someone picks any tool, then never again. */
export function ToolHint() {
  const tool = useStore((s) => s.tool)
  const active = tool.type !== 'select'
  const [show, setShow] = useState(false)
  const [seen, setSeen] = useState(() => {
    try { return localStorage.getItem(HINT_SEEN) === '1' } catch { return false }
  })
  useEffect(() => {
    if (!active || seen) return
    setShow(true)
    setSeen(true)
    try { localStorage.setItem(HINT_SEEN, '1') } catch { /* private mode */ }
  }, [active, seen])
  useEffect(() => {
    if (!show) return
    const t = window.setTimeout(() => setShow(false), 4500)
    return () => window.clearTimeout(t)
  }, [show])
  useEffect(() => { if (!active) setShow(false) }, [active])
  if (!active || !show) return null
  const key = tool.type === 'opening' ? tool.kind : tool.type === 'room' && tool.shape ? 'roomShape' : tool.type
  const title =
    tool.type === 'place'
      ? (tool.preset?.name ?? getCatalog(tool.catalogId).name)
      : tool.type === 'opening'
        ? tool.kind === 'door' ? 'Doors' : 'Windows'
        : tool.type === 'wall' ? 'Walls' : tool.type === 'measure' ? 'Ruler' : tool.type === 'room' && tool.shape ? (getRoomShape(tool.shape)?.label ?? 'Rooms') : 'Rooms'
  return (
    <div className="pointer-events-none absolute bottom-[92px] left-1/2 z-20 flex -translate-x-1/2 justify-center">
      <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-primary py-1.5 pl-4 pr-1.5 text-xs text-white shadow-lg">
        <span className="font-display font-medium text-brand">{title}</span>
        <span className="max-w-[440px] text-white/80">{HINTS[key]} Esc to finish.</span>
        <Button size="sm" variant="brand" className="h-7 rounded-full" onClick={() => setShow(false)}>
          Got it
        </Button>
      </div>
    </div>
  )
}

export function Toast() {
  const toast = useStore((s) => s.toast)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!toast) return
    setVisible(true)
    const t = window.setTimeout(() => setVisible(false), toast.action ? 3500 : 1400)
    return () => window.clearTimeout(t)
  }, [toast])
  if (!toast) return null
  return (
    <div
      className={cn(
        'absolute left-1/2 top-[88px] z-30 flex -translate-x-1/2 items-center gap-3 rounded-full bg-primary py-2 pl-4 text-xs font-medium text-white shadow-lg transition-all duration-300',
        toast.action ? 'pr-1.5' : 'pr-4',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0',
      )}
    >
      {toast.text}
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action!.run()
            setVisible(false)
          }}
          className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium hover:bg-white/25"
        >
          {toast.action.label}
        </button>
      )}
    </div>
  )
}
