import { Copy, FlipHorizontal2, RotateCcw, RotateCw, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { getCatalog } from '@/lib/catalog'
import { polygonArea, wallLength } from '@/lib/geometry'
import { findEntity, useStore } from '@/lib/store'
import type { Item, Opening, Room, Wall } from '@/lib/types'
import { cn } from '@/lib/utils'
import { SymbolIcon } from '../plan/symbols'
import { catalogArt } from './catalog-art'
import { PALETTE } from '../scene/materials'
import { canRecolour, finishRoles } from '../scene/models'

const DEFAULT_FINISH = PALETTE

function NumField({ label, value, unit, onCommit, step = 1, min = 0 }: {
  label: string; value: number; unit: string; onCommit: (v: number) => void; step?: number; min?: number
}) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const v = parseFloat(text.replace(',', '.'))
    if (Number.isFinite(v) && v >= min && v !== value) onCommit(v)
    else setText(String(value))
  }
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] text-muted-foreground">{label}</span>
      <span className="relative">
        <Input
          type="number"
          step={step}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            e.stopPropagation()
          }}
          className="h-8 rounded-[8px] pr-7 text-xs tabular-nums"
        />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">{unit}</span>
      </span>
    </label>
  )
}

const cm = (m: number) => Math.round(m * 100)

const ITEM_COLORS = ['#3a3e3e', '#f6f6f6', '#c8bfb3', '#a7b7c4', '#c99a86', '#86a07c', '#ff2f00']
const WALL_COLORS = ['#f6f6f6', '#c8bfb3', '#b85c3e', '#a7b7c4', '#86a07c', '#e9e4dc', '#ff2f00']
const OPENING_COLORS = ['#212121', '#c8bfb3', '#8e9292', '#a7b7c4', '#86a07c', '#ff2f00']
const ROOM_COLORS = ['#f4f4f4', '#f7f5f3', '#efeae4', '#e9eef0', '#eef1ea', '#f7ebe8']

function Swatches({ colors, value, onPick, defaultColor }: { colors: string[]; value?: string; onPick: (c: string | undefined) => void; defaultColor: string }) {
  const custom = value && !colors.includes(value)
  return (
    <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        aria-label="Default finish"
        title="Default"
        onClick={() => onPick(undefined)}
        className={cn('relative size-6 overflow-hidden rounded-[6px] border border-black/10 transition-transform hover:scale-110', !value && 'ring-2 ring-brand ring-offset-1')}
        style={{ background: defaultColor }}
      >
        <span className="absolute left-1/2 top-[-3px] h-[34px] w-px origin-center rotate-45 bg-brand" />
      </button>
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Colour ${c}`}
          onClick={() => onPick(c)}
          className={cn('size-6 rounded-[6px] border border-black/10 transition-transform hover:scale-110', value === c && 'ring-2 ring-brand ring-offset-1')}
          style={{ background: c }}
        />
      ))}
      <label
        title="Custom colour"
        className={cn(
          'relative flex size-6 cursor-pointer items-center justify-center overflow-hidden rounded-[6px] border border-black/10 transition-transform hover:scale-110',
          custom && 'ring-2 ring-brand ring-offset-1',
        )}
        style={{ background: custom ? value : 'conic-gradient(#ff2f00, #ffb400, #86a07c, #0a5cff, #8f7aa8, #ff2f00)' }}
      >
        <input
          type="color"
          value={value ?? defaultColor}
          onChange={(e) => onPick(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Custom colour"
        />
      </label>
    </div>
  )
}

/** Type an angle (e.g. 180 or -90); Enter applies it. */
function DegreeInput({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const v = parseFloat(text.replace(',', '.').replace('°', ''))
    if (Number.isFinite(v)) {
      const n = Math.round(((v % 360) + 360) % 360)
      if (n !== value) onCommit(n)
      setText(String(n))
    } else setText(String(value))
  }
  return (
    <span className="relative">
      <input
        inputMode="decimal"
        aria-label="Rotation in degrees"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          e.stopPropagation()
        }}
        className="h-6 w-[52px] rounded-[6px] bg-muted pr-4 text-right text-xs tabular-nums text-foreground outline-none focus:ring-1 focus:ring-ring"
      />
      <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">°</span>
    </span>
  )
}

function ItemPanel({ it }: { it: Item }) {
  const c = getCatalog(it.catalogId)
  const update = useStore((s) => s.updateItem)
  const deg = Math.round((((it.rotation * 180) / Math.PI) % 360 + 360) % 360)
  const [name, setName] = useState(it.name ?? c.name)
  useEffect(() => setName(it.name ?? c.name), [it.id, it.name, c.name])
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="size-12 shrink-0 overflow-hidden rounded-[3px] bg-[#F2F2F2] p-1">
          {catalogArt(c.id) ? <img src={catalogArt(c.id)} alt="" className="size-full scale-[1.35] object-contain" /> : <SymbolIcon kind={c.model} w={c.w} d={c.d} />}
        </span>
        <div className="min-w-0 flex-1">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name !== (it.name ?? c.name) && update(it.id, { name: name.trim() })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              e.stopPropagation()
            }}
            data-slot="heading"
            className="w-full truncate rounded bg-transparent pr-5 font-display text-[16px] font-medium leading-tight outline-none focus:bg-muted"
          />
          <p className="mt-0.5 text-[11px] leading-[1.2] text-muted-foreground">{c.section}</p>
        </div>
      </div>
      <p className="text-[11px] leading-[1.2] text-muted-foreground">{c.description}</p>
      <div className="grid grid-cols-3 gap-2">
        <NumField label="Width" unit="cm" value={cm(it.w)} min={5} onCommit={(v) => update(it.id, { w: v / 100 })} />
        <NumField label="Depth" unit="cm" value={cm(it.d)} min={1} onCommit={(v) => update(it.id, { d: v / 100 })} />
        <NumField label="Height" unit="cm" value={cm(it.h)} min={1} onCommit={(v) => update(it.id, { h: v / 100 })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumField label="Position X" unit="m" step={0.05} min={-999} value={+it.x.toFixed(2)} onCommit={(v) => update(it.id, { x: v })} />
        <NumField label="Position Y" unit="m" step={0.05} min={-999} value={+it.z.toFixed(2)} onCommit={(v) => update(it.id, { z: v })} />
      </div>
      <div className="flex flex-col gap-2">
        <Label className="justify-between">
          Rotation <DegreeInput value={deg} onCommit={(v) => update(it.id, { rotation: (v * Math.PI) / 180 })} />
        </Label>
        <div className="flex items-center gap-2">
          <Button size="icon-sm" variant="ghost" className="bg-muted hover:bg-[#e8e8e8]" aria-label="Rotate left 90°" onClick={() => update(it.id, { rotation: it.rotation - Math.PI / 2 })}>
            <RotateCcw />
          </Button>
          <Slider
            min={0} max={360} step={5}
            value={[deg]}
            onPointerDown={() => useStore.getState().commit()}
            onValueChange={([v]) => update(it.id, { rotation: (v * Math.PI) / 180 }, { commit: false })}
          />
          <Button size="icon-sm" variant="ghost" className="bg-muted hover:bg-[#e8e8e8]" aria-label="Rotate right 90°" onClick={() => update(it.id, { rotation: it.rotation + Math.PI / 2 })}>
            <RotateCw />
          </Button>
        </div>
      </div>
      {canRecolour(c.model) && (
        <div className="flex flex-col gap-2">
          <Label>Finish</Label>
          <Swatches colors={ITEM_COLORS} value={it.color === c.color ? undefined : it.color} defaultColor={c.color ?? DEFAULT_FINISH[finishRoles(c.model)[0]]} onPick={(color) => update(it.id, { color: color ?? c.color })} />
        </div>
      )}
      <Separator />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" size="sm" onClick={() => useStore.getState().duplicateSelection()}>
          <Copy /> Duplicate
        </Button>
        <Button variant="destructive" size="sm" onClick={() => useStore.getState().deleteSelection()}>
          <Trash2 /> Delete
        </Button>
      </div>
    </>
  )
}

function WallPanel({ w }: { w: Wall }) {
  const update = useStore((s) => s.updateWall)
  const setLen = useStore((s) => s.setWallLength)
  const openings = useStore((s) => s.doc.floors[s.floorIndex].openings.filter((o) => o.wallId === w.id).length)
  return (
    <>
      <div>
        <h3 className="text-[16px] leading-tight">Wall</h3>
        <p className="mt-0.5 text-[11px] leading-[1.2] text-muted-foreground">
          {w.thickness >= 0.2 ? 'Exterior wall' : 'Partition'} · {openings} opening{openings === 1 ? '' : 's'}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <NumField label="Length" unit="m" step={0.05} min={0.2} value={+wallLength(w).toFixed(2)} onCommit={(v) => setLen(w.id, v)} />
        <NumField label="Thickness" unit="cm" min={5} value={cm(w.thickness)} onCommit={(v) => update(w.id, { thickness: v / 100 })} />
        <NumField label="Height" unit="m" step={0.1} min={1} value={+w.height.toFixed(2)} onCommit={(v) => update(w.id, { height: v })} />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Finish</Label>
        <Swatches colors={WALL_COLORS} value={w.color} defaultColor={w.thickness < 0.2 ? '#f7f7f7' : '#2a2e2e'} onPick={(color) => update(w.id, { color })} />
      </div>
      <p className="text-[11px] leading-[1.2] text-muted-foreground">Drag the wall to move it sideways, or a corner square in 2D to make it longer or shorter (hold Alt to change its angle). Connected walls follow.</p>
      <Separator />
      <Button variant="destructive" size="sm" onClick={() => useStore.getState().deleteSelection()}>
        <Trash2 /> Delete wall
      </Button>
    </>
  )
}

function OpeningPanel({ o }: { o: Opening }) {
  const update = useStore((s) => s.updateOpening)
  return (
    <>
      <div>
        <h3 className="text-[16px] leading-tight">{o.kind === 'door' ? 'Door' : 'Window'}</h3>
        <p className="mt-0.5 text-[11px] leading-[1.2] text-muted-foreground">Drag it along the wall to reposition.</p>
      </div>
      <div className={cn('grid gap-2', o.kind === 'window' ? 'grid-cols-3' : 'grid-cols-2')}>
        <NumField label="Width" unit="cm" min={30} value={cm(o.width)} onCommit={(v) => update(o.id, { width: v / 100 })} />
        <NumField label="Height" unit="cm" min={30} value={cm(o.height)} onCommit={(v) => update(o.id, { height: v / 100 })} />
        {o.kind === 'window' && <NumField label="Sill" unit="cm" value={cm(o.sill)} onCommit={(v) => update(o.id, { sill: v / 100 })} />}
      </div>
      <div className="flex flex-col gap-2">
        <Label>{o.kind === 'door' ? 'Door finish' : 'Frame finish'}</Label>
        <Swatches colors={OPENING_COLORS} value={o.color} defaultColor="#f2f2f2" onPick={(color) => update(o.id, { color })} />
      </div>
      <Separator />
      <div className={cn('grid gap-2', o.kind === 'door' ? 'grid-cols-2' : 'grid-cols-1')}>
        {o.kind === 'door' && (
          <Button variant="secondary" size="sm" onClick={() => update(o.id, { flip: !o.flip })}>
            <FlipHorizontal2 /> Flip swing
          </Button>
        )}
        <Button variant="destructive" size="sm" onClick={() => useStore.getState().deleteSelection()}>
          <Trash2 /> Delete
        </Button>
      </div>
    </>
  )
}


function RoomPanel({ r }: { r: Room }) {
  const update = useStore((s) => s.updateRoom)
  const [name, setName] = useState(r.name)
  useEffect(() => setName(r.name), [r.id, r.name])
  return (
    <>
      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1">
          <span className="font-display text-[16px] font-medium leading-tight text-foreground">Room</span>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name !== r.name && update(r.id, { name: name.trim() })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              e.stopPropagation()
            }}
            className="h-8 rounded-[8px] text-xs"
          />
        </label>
        <div className="rounded-lg bg-muted px-3 py-1.5 text-right">
          <p className="text-[10px] text-muted-foreground">Area</p>
          <p className="text-xs font-semibold tabular-nums">{polygonArea(r.points).toFixed(1)} m²</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Floor finish</Label>
        <Swatches colors={ROOM_COLORS.slice(1)} value={r.color === ROOM_COLORS[0] ? undefined : r.color} defaultColor={ROOM_COLORS[0]} onPick={(color) => update(r.id, { color: color ?? ROOM_COLORS[0] })} />
      </div>
      <Separator />
      <Button variant="destructive" size="sm" onClick={() => useStore.getState().deleteSelection()}>
        <Trash2 /> Delete room
      </Button>
    </>
  )
}

export function Inspector() {
  const selection = useStore((s) => s.selection)
  const floor = useStore((s) => s.doc.floors[s.floorIndex])
  const select = useStore((s) => s.select)
  const shortcutsOpen = useStore((s) => s.shortcutsOpen)
  const entity = findEntity(floor, selection)
  if (!selection || !entity || shortcutsOpen || selection.kind === 'measure') return null
  return (
    <div
      data-demo-panel
      className="absolute right-4 top-[88px] z-20 flex w-[260px] flex-col gap-3.5 rounded-[12px] bg-card p-3.5 leading-[1.2] shadow-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button type="button" onClick={() => select(null)} className="absolute right-2.5 top-2.5 rounded-md p-1 text-icon hover:bg-muted hover:text-foreground" aria-label="Close">
        <X className="size-3.5" />
      </button>
      {selection.kind === 'item' && <ItemPanel it={entity as Item} />}
      {selection.kind === 'wall' && <WallPanel w={entity as Wall} />}
      {selection.kind === 'opening' && <OpeningPanel o={entity as Opening} />}
      {selection.kind === 'room' && <RoomPanel r={entity as Room} />}
    </div>
  )
}
