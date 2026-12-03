import { wheelIntent } from '@/lib/wheel'
import { getRoomShape, snapShape } from '../../lib/room-shapes'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Callout } from '@/components/callout'
import { getCatalog } from '@/lib/catalog'
import { finishTool, isDragging, pointerDown, pointerMove, pointerUp, setMeasureScale, type Pick, type PointerInfo } from '@/lib/controller'
import { clearanceGuides, fmtLen } from '@/lib/measure'
import {
  floorBounds, fmtM, pointInPolygon, rotate, wallAngle, wallDir, wallInsideSign, wallLength, dist,
} from '@/lib/geometry'
import { findEntity, useStore } from '@/lib/store'
import type { Floor, Item, Opening, Vec2, Wall } from '@/lib/types'
import { PlanSymbol } from './symbols'

export const bridge2d: { svg: SVGSVGElement | null; toWorld: ((cx: number, cy: number) => Vec2) | null } = { svg: null, toWorld: null }

interface Cam { s: number; ox: number; oy: number }

const toDeg = (r: number) => (r * 180) / Math.PI
const upright = (deg: number) => {
  let a = ((deg % 360) + 360) % 360
  if (a > 90 && a < 270) a -= 180
  return a
}

function parsePick(el: Element | null): Pick {
  const node = el?.closest('[data-pick]')
  if (!node) return null
  const [kind, id, end] = (node.getAttribute('data-pick') ?? '').split(':')
  if (kind === 'handle') return { kind, id, end: end as 's' | 'e' }
  if (kind === 'rotate') return { kind, id }
  if (kind === 'resize') return { kind, id, corner: +end }
  if (kind === 'item' || kind === 'wall' || kind === 'opening' || kind === 'room' || kind === 'measure') return { kind, id }
  return null
}

/* --------------------------------------------------------------------- pieces */

function OpeningShape({ o, w, selected, hovered }: { o: Opening; w: Wall; selected: boolean; hovered: boolean }) {
  const T = w.thickness
  const S = { vectorEffect: 'non-scaling-stroke' as const, strokeWidth: selected ? 1.6 : 1 }
  const stroke = selected || hovered ? '#ff2f00' : '#393e3e'
  const a = o.t - o.width / 2
  const b = o.t + o.width / 2
  let leaf: React.ReactNode = null
  if (o.kind === 'door') {
    const dirx = o.flip ? -1 : 1
    const s = o.flip ? -1 : 1
    const hx = o.flip ? b : a
    const startX = hx + dirx * o.width
    const endY = s * (T / 2 + o.width)
    leaf = (
      <>
        <line x1={hx} y1={(s * T) / 2} x2={hx} y2={endY} stroke={stroke} {...S} strokeWidth={2} />
        <path
          d={`M ${startX} ${(s * T) / 2} A ${o.width} ${o.width} 0 0 ${dirx * s > 0 ? 1 : 0} ${hx} ${endY}`}
          fill="none"
          stroke={stroke}
          strokeDasharray="4 3"
          {...S}
        />
      </>
    )
  }
  return (
    <g data-pick={`opening:${o.id}`} style={{ cursor: 'grab' }}>
      <rect x={a} y={-T / 2 - 0.01} width={o.width} height={T + 0.02} fill={selected ? 'url(#hatch)' : '#ffffff'} stroke={stroke} {...S} />
      {o.kind === 'window' && (
        <>
          <line x1={a} y1={-T * 0.12} x2={b} y2={-T * 0.12} stroke={stroke} {...S} />
          <line x1={a} y1={T * 0.12} x2={b} y2={T * 0.12} stroke={stroke} {...S} />
        </>
      )}
      {leaf}
      <rect x={a} y={-T / 2 - 0.15} width={o.width} height={T + 0.3} fill="transparent" />
    </g>
  )
}

function WallShape({ w, selected, hovered }: { w: Wall; selected: boolean; hovered: boolean }) {
  return (
    <line
      data-pick={`wall:${w.id}`}
      x1={w.x1}
      y1={w.z1}
      x2={w.x2}
      y2={w.z2}
      stroke={selected ? 'url(#hatch)' : hovered ? '#5c4b46' : '#393e3e'}
      strokeWidth={w.thickness}
      strokeLinecap="square"
      style={{ cursor: 'move' }}
    />
  )
}

function ItemShape({ it, selected, hovered }: { it: Item; selected: boolean; hovered: boolean }) {
  const c = getCatalog(it.catalogId)
  return (
    <g data-pick={`item:${it.id}`} transform={`translate(${it.x} ${it.z}) rotate(${toDeg(it.rotation)})`} style={{ cursor: 'grab' }}>
      <PlanSymbol kind={c.model} w={it.w} d={it.d} variant="plan" color={it.color !== c.color ? it.color : undefined} />
      {selected && <rect x={-it.w / 2 - 0.03} y={-it.d / 2 - 0.03} width={it.w + 0.06} height={it.d + 0.06} fill="none" stroke="#ff2f00" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
      {hovered && !selected && (
        <rect x={-it.w / 2} y={-it.d / 2} width={it.w} height={it.d} fill="rgba(255,47,0,0.08)" stroke="#ff2f00" vectorEffect="non-scaling-stroke" />
      )}
    </g>
  )
}

/* --------------------------------------------------------------------- view */

export function PlanView() {
  const floor = useStore((s) => s.doc.floors[s.floorIndex])
  const below = useStore((s) => (s.floorIndex > 0 ? s.doc.floors[s.floorIndex - 1] : null))
  const selection = useStore((s) => s.selection)
  const hover = useStore((s) => s.hover)
  const tool = useStore((s) => s.tool)
  const draft = useStore((s) => s.draft)
  const placeRotation = useStore((s) => s.placeRotation)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const cameraCmd = useStore((s) => s.cameraCmd)

  const wrap = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 1200, h: 800 })
  const [cam, setCam] = useState<Cam>({ s: 60, ox: 600, oy: 400 })
  const camRef = useRef(cam)
  camRef.current = cam
  setMeasureScale(cam.s)
  // read by the demo/screenshot scripts
  ;(window as unknown as { __cam2d?: typeof cam }).__cam2d = cam
  const pan = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const down = useRef<{ x: number; y: number } | null>(null)
  const [, force] = useState(0)

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const fit = useCallback(() => {
    const all = useStore.getState().doc.floors.map(floorBounds)
    const raw = {
      minX: Math.min(...all.map((b) => b.minX)), maxX: Math.max(...all.map((b) => b.maxX)),
      minZ: Math.min(...all.map((b) => b.minZ)), maxZ: Math.max(...all.map((b) => b.maxZ)),
      cx: 0, cz: 0, w: 0, d: 0,
    }
    raw.w = raw.maxX - raw.minX; raw.d = raw.maxZ - raw.minZ
    raw.cx = (raw.minX + raw.maxX) / 2; raw.cz = (raw.minZ + raw.maxZ) / 2
    const m = 1.8 // room for the two rows of building dimensions
    const b = { ...raw, w: raw.w + 2 * m, d: raw.d + 2 * m }
    const left = sidebarOpen ? 300 : 0
    const W = size.w - left - 80, H = size.h - 200
    const s = Math.max(15, Math.min(160, Math.min(W / Math.max(b.w, 4), H / Math.max(b.d, 3))))
    setCam({ s, ox: left + 40 + W / 2 - b.cx * s, oy: 100 + H / 2 - b.cz * s })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h, sidebarOpen])

  // refit only when you open another project, not when you switch floors
  const docId = useStore((s) => s.projectId)
  useEffect(() => { fit() }, [fit, docId])
  useEffect(() => { if (cameraCmd?.type === 'reset') fit() }, [cameraCmd, fit])
  useEffect(() => {
    bridge2d.svg = svgRef.current
    bridge2d.toWorld = (cx, cy) => {
      const r = wrap.current!.getBoundingClientRect()
      const c = camRef.current
      return [(cx - r.left - c.ox) / c.s, (cy - r.top - c.oy) / c.s]
    }
    return () => {
      bridge2d.svg = null
      bridge2d.toWorld = null
    }
  }, [])

  // non-passive wheel: zoom with a mouse wheel or pinch, pan with two fingers on a trackpad
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const mx = e.clientX - r.left, my = e.clientY - r.top
      const c = camRef.current
      if (wheelIntent(e) === 'pan') {
        setCam({ s: c.s, ox: c.ox - e.deltaX, oy: c.oy - e.deltaY })
        return
      }
      // pinch gestures arrive as small ctrl+wheel steps: zoom them a little faster
      const k = e.ctrlKey ? 0.01 : 0.0015
      const s = Math.max(10, Math.min(400, c.s * Math.exp(-e.deltaY * k)))
      setCam({ s, ox: mx - ((mx - c.ox) * s) / c.s, oy: my - ((my - c.oy) * s) / c.s })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const toWorld = (e: React.PointerEvent | React.MouseEvent): Vec2 => {
    const r = wrap.current!.getBoundingClientRect()
    return [(e.clientX - r.left - cam.ox) / cam.s, (e.clientY - r.top - cam.oy) / cam.s]
  }
  const sx = (x: number) => x * cam.s + cam.ox
  const sy = (z: number) => z * cam.s + cam.oy
  const info = (e: React.PointerEvent, pick = true): PointerInfo => ({
    pt: toWorld(e), pick: pick ? parsePick(e.target as Element) : null, button: e.button, shift: e.shiftKey, alt: e.altKey,
  })

  const centre: Vec2 = useMemo(() => {
    const b = floorBounds(floor)
    return [b.cx, b.cz]
  }, [floor])

  /* grid */
  const grid = useMemo(() => {
    const minor = cam.s * 0.5 > 14 ? 0.5 : cam.s > 14 ? 1 : 2.5
    const major = 2.5
    const lines: React.ReactNode[] = []
    const x0 = Math.floor(-cam.ox / cam.s / minor) * minor
    const x1 = (size.w - cam.ox) / cam.s
    const z0 = Math.floor(-cam.oy / cam.s / minor) * minor
    const z1 = (size.h - cam.oy) / cam.s
    for (let x = x0; x <= x1; x += minor) {
      const isMajor = Math.abs(x / major - Math.round(x / major)) < 1e-6
      lines.push(<line key={'x' + x.toFixed(2)} x1={sx(x)} y1={0} x2={sx(x)} y2={size.h} stroke="#ff2f00" strokeOpacity={isMajor ? 0.32 : 0.14} />)
    }
    for (let z = z0; z <= z1; z += minor) {
      const isMajor = Math.abs(z / major - Math.round(z / major)) < 1e-6
      lines.push(<line key={'z' + z.toFixed(2)} x1={0} y1={sy(z)} x2={size.w} y2={sy(z)} stroke="#ff2f00" strokeOpacity={isMajor ? 0.32 : 0.14} />)
    }
    return lines
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, size])

  const is = (kind: string, id: string, ref: typeof selection) => ref?.kind === kind && ref.id === id
  const items = [...floor.items].sort((a, b) => (getCatalog(a.catalogId).model === 'rug' ? -1 : 0) - (getCatalog(b.catalogId).model === 'rug' ? -1 : 0))
  const selItem = selection?.kind === 'item' ? (findEntity(floor, selection) as Item | null) : null
  const selWall = selection?.kind === 'wall' ? (findEntity(floor, selection) as Wall | null) : null
  const hoverItem = tool.type === 'select' && hover?.kind === 'item' && hover.id !== selection?.id && !isDragging() ? (findEntity(floor, hover) as Item | null) : null

  const cursor = tool.type === 'select' ? (pan.current ? 'grabbing' : 'default') : tool.type === 'place' ? 'copy' : 'crosshair'

  return (
    <div
      ref={wrap}
      className="absolute inset-0 overflow-hidden"
      style={{ cursor }}
      onContextMenu={(e) => {
        e.preventDefault()
        if (tool.type === 'wall') finishTool()
      }}
      onDoubleClick={() => {
        if (tool.type === 'wall') finishTool()
      }}
    >
      <svg
        ref={svgRef}
        width={size.w}
        height={size.h}
        xmlns="http://www.w3.org/2000/svg"
        className="block select-none"
        onPointerDown={(e) => {
          down.current = { x: e.clientX, y: e.clientY }
          ;(e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId)
          const handled = pointerDown(info(e))
          if (!handled && (e.button === 0 || e.button === 1 || e.button === 2)) {
            if (e.button !== 0 || tool.type === 'select') {
              pan.current = { x: e.clientX, y: e.clientY, ox: cam.ox, oy: cam.oy }
              force((n) => n + 1)
            }
          }
        }}
        onPointerMove={(e) => {
          if (pan.current) {
            const p = pan.current
            setCam((c) => ({ ...c, ox: p.ox + e.clientX - p.x, oy: p.oy + e.clientY - p.y }))
            return
          }
          pointerMove(info(e, !isDragging()))
        }}
        onPointerUp={(e) => {
          const d = down.current
          const click = !!d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5
          down.current = null
          pan.current = null
          // the svg holds pointer capture, so look up what is actually under the pointer
          const under = document.elementFromPoint(e.clientX, e.clientY)
          pointerUp({ ...info(e), pick: under ? parsePick(under) : null }, click)
          force((n) => n + 1)
        }}
        onPointerLeave={() => useStore.getState().setHover(null)}
      >
        <defs>
          <filter id="dim-blur" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="2" /></filter>
          <pattern id="hatch" patternUnits="userSpaceOnUse" width="0.14" height="0.14" patternTransform="rotate(45)">
            <rect width="0.14" height="0.14" fill="#ffd9cf" />
            <rect width="0.05" height="0.14" fill="#ff2f00" />
          </pattern>
        </defs>
        <rect width={size.w} height={size.h} fill="#e7e7e7" />
        <g>{grid}</g>

        <g transform={`translate(${cam.ox} ${cam.oy}) scale(${cam.s})`}>
          {floor.underlay && (
            <image
              href={floor.underlay.src}
              x={floor.underlay.x}
              y={floor.underlay.z}
              width={floor.underlay.width}
              opacity={floor.underlay.opacity}
              preserveAspectRatio="xMinYMin meet"
              style={{ pointerEvents: 'none' }}
            />
          )}

          {/* floor below, as a faint reference */}
          {below && (
            <g pointerEvents="none">
              {below.rooms.map((r) => (
                <polygon key={'br' + r.id} points={r.points.map((p) => p.join(',')).join(' ')} fill="#393e3e" fillOpacity={0.05} />
              ))}
              {below.walls.map((w) => (
                <line key={'b' + w.id} x1={w.x1} y1={w.z1} x2={w.x2} y2={w.z2} stroke="#393e3e" strokeOpacity={0.22} strokeWidth={w.thickness} strokeLinecap="square" />
              ))}
            </g>
          )}

          {floor.rooms.map((r) => (
            <polygon
              key={r.id}
              data-pick={`room:${r.id}`}
              points={r.points.map((p) => p.join(',')).join(' ')}
              fill={is('room', r.id, selection) ? '#ffe1d8' : is('room', r.id, hover) && tool.type === 'select' ? '#ffece6' : r.color}
              fillOpacity={below && !is('room', r.id, selection) && !is('room', r.id, hover) ? 0.75 : 1}
              style={tool.type === 'select' ? { cursor: 'pointer' } : undefined}
              stroke={is('room', r.id, selection) ? '#ff2f00' : 'none'}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {/* stairs coming up from the floor below: an opening in this floor */}
          {below?.items
            .filter((it) => getCatalog(it.catalogId).model === 'stairs')
            .map((it) => (
              <g key={'bs' + it.id} pointerEvents="none" transform={`translate(${it.x} ${it.z}) rotate(${toDeg(it.rotation)})`}>
                <rect x={-it.w / 2} y={-it.d / 2} width={it.w} height={it.d} fill="#ffffff" />
                <g opacity={0.55}><PlanSymbol kind="stairs" w={it.w} d={it.d} variant="plan" /></g>
                <rect x={-it.w / 2} y={-it.d / 2} width={it.w} height={it.d} fill="none" stroke="#393e3e" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
              </g>
            ))}

          {items.map((it) => (
            <ItemShape key={it.id} it={it} selected={is('item', it.id, selection)} hovered={is('item', it.id, hover)} />
          ))}

          {floor.walls.map((w) => (
            <WallShape key={w.id} w={w} selected={is('wall', w.id, selection)} hovered={is('wall', w.id, hover)} />
          ))}

          {floor.openings.map((o) => {
            const w = floor.walls.find((x) => x.id === o.wallId)
            if (!w) return null
            return (
              <g key={o.id} transform={`translate(${w.x1} ${w.z1}) rotate(${toDeg(wallAngle(w))})`}>
                <OpeningShape o={o} w={w} selected={is('opening', o.id, selection)} hovered={is('opening', o.id, hover)} />
              </g>
            )
          })}

          <Previews floor={floor} tool={tool} draft={draft} placeRotation={placeRotation} />
        </g>

        {/* screen-space overlay: dimensions and handles */}
        {/* dimensions (2D only). Free-standing walls: one line per wall. With rooms: a chain along
            each outside of the building (one segment per jog in the outline) plus the overall size. */}
        {floor.rooms.length === 0 &&
          floor.walls
            .filter((w) => w.thickness >= 0.2 || selWall?.id === w.id)
            .map((w) => {
              const [dx, dz] = wallDir(w)
              const sgn = w.thickness >= 0.2 ? -wallInsideSign(w, centre) : 1
              const nx = -dz * sgn, nz = dx * sgn
              const off = w.thickness / 2 + 0.55
              return (
                <DimLine key={'d' + w.id} a={[sx(w.x1 + nx * off), sy(w.z1 + nz * off)]} b={[sx(w.x2 + nx * off), sy(w.z2 + nz * off)]} label={fmtLen(wallLength(w))} />
              )
            })}
        {floor.rooms.length > 0 && (() => {
          const bd = buildingDims(floor)
          return (
            <g>
              {bd.ext.map((l, i) => (
                <line key={'be' + i} x1={sx(l.a[0])} y1={sy(l.a[1])} x2={sx(l.b[0])} y2={sy(l.b[1])} stroke="#393e3e" strokeOpacity={0.35} strokeWidth={0.75} strokeDasharray="3 3" pointerEvents="none" />
              ))}
              {bd.dims.map((c, i) => (
                <DimLine key={'bd' + i} a={[sx(c.a[0]), sy(c.a[1])]} b={[sx(c.b[0]), sy(c.b[1])]} label={fmtLen(c.length)} tone={c.total ? 'sub' : 'dim'} />
              ))}
            </g>
          )
        })()}
        {floor.rooms.length > 0 && selWall && (() => {
          // the selected wall's own length, just beside it on the side without a room
          const w = selWall
          const [dx, dz] = wallDir(w)
          const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2
          const d = w.thickness / 2 + 0.15
          const pos = !floor.rooms.some((r) => pointInPolygon([mx - dz * d, mz + dx * d], r.points))
          const sgn = pos ? 1 : -1
          const nx = -dz * sgn, nz = dx * sgn
          const off = w.thickness / 2 + 0.3
          return <DimLine a={[sx(w.x1 + nx * off), sy(w.z1 + nz * off)]} b={[sx(w.x2 + nx * off), sy(w.z2 + nz * off)]} label={fmtLen(wallLength(w))} selected />
        })()}

        {/* ruler measurements: hover or select one to get a delete button */}
        {(floor.measures ?? []).map((m) => {
          const active = is('measure', m.id, selection) || is('measure', m.id, hover)
          return (
            <g key={m.id}>
              <DimLine
                a={[sx(m.a[0]), sy(m.a[1])]}
                b={[sx(m.b[0]), sy(m.b[1])]}
                label={fmtLen(dist(m.a, m.b))}
                tone="measure"
                pick={`measure:${m.id}`}
                selected={is('measure', m.id, selection)}
              />
              {active && tool.type === 'select' && <MeasureDelete id={m.id} a={[sx(m.a[0]), sy(m.a[1])]} b={[sx(m.b[0]), sy(m.b[1])]} />}
            </g>
          )
        })}
        {tool.type === 'measure' && draft.cursor && (
          <g pointerEvents="none">
            {draft.rectStart && (
              <DimLine
                a={[sx(draft.rectStart[0]), sy(draft.rectStart[1])]}
                b={[sx(draft.cursor[0]), sy(draft.cursor[1])]}
                label={fmtLen(dist(draft.rectStart, draft.cursor))}
                tone="measure"
                selected
              />
            )}
            <circle cx={sx(draft.cursor[0])} cy={sy(draft.cursor[1])} r={5} fill="#fff" stroke="#ff2f00" strokeWidth={2} />
          </g>
        )}

        {/* clearance from the selected item to walls and furniture around it */}
        {selItem && !isDragging() &&
          clearanceGuides(floor, selItem).map((g, i) => (
            <DimLine key={'g' + i} a={[sx(g.a[0]), sy(g.a[1])]} b={[sx(g.b[0]), sy(g.b[1])]} label={fmtLen(g.length)} tone="guide" />
          ))}

        {selWall &&
          (['s', 'e'] as const).map((end) => {
            const x = end === 's' ? selWall.x1 : selWall.x2
            const z = end === 's' ? selWall.z1 : selWall.z2
            return (
              <rect
                key={end}
                data-pick={`handle:${selWall.id}:${end}`}
                x={sx(x) - 6}
                y={sy(z) - 6}
                width={12}
                height={12}
                fill="#393e3e"
                stroke="#fff"
                style={{ cursor: 'crosshair' }}
              />
            )
          })}

        {selItem && <ItemHandles it={selItem} sx={sx} sy={sy} />}
      </svg>

      {hoverItem && (
        <div className="pointer-events-none absolute" style={{ left: sx(hoverItem.x), top: sy(hoverItem.z) }}>
          <Callout item={hoverItem} />
        </div>
      )}
    </div>
  )
}

function ItemHandles({ it, sx, sy }: { it: Item; sx: (x: number) => number; sy: (z: number) => number }) {
  const corners: Vec2[] = [[-it.w / 2, -it.d / 2], [it.w / 2, -it.d / 2], [it.w / 2, it.d / 2], [-it.w / 2, it.d / 2]]
  const top = rotate(0, -it.d / 2, it.rotation)
  const knobLocal = rotate(0, -it.d / 2 - 28 / 60, it.rotation)
  const kx = sx(it.x + knobLocal[0]), ky = sy(it.z + knobLocal[1])
  const tx = sx(it.x + top[0]), ty = sy(it.z + top[1])
  // keep the knob ~28px out regardless of zoom
  const dx = kx - tx, dy = ky - ty
  const l = Math.hypot(dx, dy) || 1
  const fx = tx + (dx / l) * 28, fy = ty + (dy / l) * 28
  return (
    <g>
      {corners.map(([x, z], i) => {
        const [rx, rz] = rotate(x, z, it.rotation)
        // corner squares resize the piece (opposite corner stays); a bigger invisible hit area makes them easy to grab
        const cursor = ((Math.round(((it.rotation * 180) / Math.PI) / 90) + i) % 2 === 0) ? 'nwse-resize' : 'nesw-resize'
        return (
          <g key={i} data-pick={`resize:${it.id}:${i}`} style={{ cursor }}>
            <rect x={sx(it.x + rx) - 9} y={sy(it.z + rz) - 9} width={18} height={18} fill="transparent" />
            <rect x={sx(it.x + rx) - 4} y={sy(it.z + rz) - 4} width={8} height={8} fill="#393e3e" />
          </g>
        )
      })}
      <line x1={tx} y1={ty} x2={fx} y2={fy} stroke="#ff2f00" pointerEvents="none" />
      <circle data-pick={`rotate:${it.id}`} cx={fx} cy={fy} r={7} fill="#fff" stroke="#ff2f00" strokeWidth={2} style={{ cursor: 'grab' }} />
    </g>
  )
}

/**
 * A dimension line drawn in screen space: end ticks, and the value set parallel to the
 * line in a gap in its middle (moved beside the line when the line is too short).
 */
function DimLine({ a, b, label, tone = 'dim', pick, selected }: {
  a: Vec2; b: Vec2; label: string; tone?: 'dim' | 'measure' | 'guide' | 'sub'; pick?: string; selected?: boolean
}) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const L = Math.hypot(dx, dy)
  if (L < 4) return null
  const ux = dx / L, uy = dy / L
  const nx = -uy, ny = ux
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2
  const small = tone === 'sub'
  const gap = label.length * (small ? 5.6 : 6.4) + 10
  const fits = L > gap + 12
  const red = small ? '#393E3E' : '#ff2f00'
  const sw = selected ? 2 : 1
  const dash = tone === 'guide' ? '4 3' : undefined
  const tick = tone === 'guide' ? 0 : small ? 4 : 6
  const seg = (p: Vec2, q: Vec2, k: number) => <line key={k} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={red} strokeWidth={sw} strokeDasharray={dash} />
  const lines = fits
    ? [seg(a, [mx - (ux * gap) / 2, my - (uy * gap) / 2], 0), seg([mx + (ux * gap) / 2, my + (uy * gap) / 2], b, 1)]
    : [seg(a, b, 0)]
  const tx = fits ? mx : mx + nx * 12
  const ty = fits ? my : my + ny * 12
  return (
    <g data-pick={pick} pointerEvents={pick ? 'visiblePainted' : 'none'} style={pick ? { cursor: 'pointer' } : undefined}>
      {pick && <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="transparent" strokeWidth={14} />}
      {lines}
      {tick > 0 && (
        <>
          <line x1={a[0] - nx * tick} y1={a[1] - ny * tick} x2={a[0] + nx * tick} y2={a[1] + ny * tick} stroke={red} strokeWidth={sw} />
          <line x1={b[0] - nx * tick} y1={b[1] - ny * tick} x2={b[0] + nx * tick} y2={b[1] + ny * tick} stroke={red} strokeWidth={sw} />
        </>
      )}
      {tone === 'guide' && (
        <>
          <circle cx={a[0]} cy={a[1]} r={2} fill={red} />
          <circle cx={b[0]} cy={b[1]} r={2} fill={red} />
        </>
      )}
      <g transform={`translate(${tx} ${ty}) rotate(${upright((Math.atan2(dy, dx) * 180) / Math.PI)})`}>
        {/* soft frosted patch so the value stays readable over furniture, floors or grass */}
        <rect x={-gap / 2 + 3} y={small ? -7 : -8} width={gap - 6} height={small ? 14 : 16} rx={4} fill="#ffffff" fillOpacity={0.72} filter="url(#dim-blur)" />
        <text dy="0.35em" textAnchor="middle" fontSize={small ? 10.5 : 12} fill={small ? 'rgb(33 33 33 / 0.75)' : '#212121'} fontWeight={selected ? 600 : 400}>
          {label}
        </text>
      </g>
    </g>
  )
}

function Previews({ floor, tool, draft, placeRotation }: {
  floor: Floor
  tool: ReturnType<typeof useStore.getState>['tool']
  draft: ReturnType<typeof useStore.getState>['draft']
  placeRotation: number
}) {
  const cur = draft.cursor
  const S = { vectorEffect: 'non-scaling-stroke' as const }
  if (tool.type === 'place' && cur) {
    const c = getCatalog(tool.catalogId)
    return (
      <g transform={`translate(${cur[0]} ${cur[1]}) rotate(${toDeg(placeRotation)})`} pointerEvents="none">
        <PlanSymbol kind={c.model} w={c.w} d={c.d} variant="ghost" />
      </g>
    )
  }
  if (tool.type === 'wall') {
    const pts = draft.chain
    const last = pts[pts.length - 1]
    return (
      <g pointerEvents="none">
        {pts.length > 0 && cur && last && (
          <>
            <line x1={last[0]} y1={last[1]} x2={cur[0]} y2={cur[1]} stroke="#ff2f00" strokeOpacity={0.55} strokeWidth={0.2} strokeLinecap="square" />
            <text x={(last[0] + cur[0]) / 2} y={(last[1] + cur[1]) / 2 - 0.25} fontSize={0.28} fontWeight={700} textAnchor="middle" fill="#ff2f00">
              {fmtM(Math.hypot(cur[0] - last[0], cur[1] - last[1]))} m
            </text>
          </>
        )}
        {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={0.08} fill="#ff2f00" />)}
        {cur && <circle cx={cur[0]} cy={cur[1]} r={0.1} fill="none" stroke="#ff2f00" strokeWidth={2} {...S} />}
      </g>
    )
  }
  if (tool.type === 'room' && tool.shape && cur) {
    const shape = getRoomShape(tool.shape)
    if (!shape) return null
    const s = useStore.getState()
    const below = s.doc.floors[s.floorIndex - 1]
    const pts = snapShape(shape, cur, below ? [...floor.walls, ...below.walls] : floor.walls)
    return (
      <g pointerEvents="none">
        <polygon points={pts.map((p) => p.join(',')).join(' ')} fill="url(#hatch)" fillOpacity={0.6} stroke="#ff2f00" strokeWidth={0.2} />
      </g>
    )
  }
  if (tool.type === 'room' && draft.rectStart && cur) {
    const [ax, az] = draft.rectStart
    const x = Math.min(ax, cur[0]), z = Math.min(az, cur[1])
    const w = Math.abs(cur[0] - ax), d = Math.abs(cur[1] - az)
    return (
      <g pointerEvents="none">
        <rect x={x} y={z} width={w} height={d} fill="url(#hatch)" fillOpacity={0.6} stroke="#ff2f00" strokeWidth={0.2} />
        <text x={x + w / 2} y={z + d / 2} fontSize={0.3} fontWeight={700} textAnchor="middle" fill="#212121">
          {fmtM(w)} × {fmtM(d)} m · {(w * d).toFixed(1)} m²
        </text>
      </g>
    )
  }
  if (tool.type === 'room' && cur) {
    return <circle cx={cur[0]} cy={cur[1]} r={0.1} fill="none" stroke="#ff2f00" strokeWidth={2} {...S} pointerEvents="none" />
  }
  if (tool.type === 'opening' && draft.opening) {
    const w = floor.walls.find((x) => x.id === draft.opening!.wallId)
    if (!w) return null
    const width = tool.kind === 'door' ? 0.9 : 1.2
    return (
      <g transform={`translate(${w.x1} ${w.z1}) rotate(${toDeg(wallAngle(w))})`} pointerEvents="none">
        <rect x={draft.opening.t - width / 2} y={-w.thickness / 2 - 0.05} width={width} height={w.thickness + 0.1} fill="url(#hatch)" stroke="#ff2f00" {...S} />
      </g>
    )
  }
  return null
}

/** Small round delete button beside a hovered/selected ruler measurement. */
function MeasureDelete({ id, a, b }: { id: string; a: Vec2; b: Vec2 }) {
  const ux = b[0] - a[0], uy = b[1] - a[1]
  const L = Math.hypot(ux, uy) || 1
  // just past the end of the line
  const x = b[0] + (ux / L) * 16, y = b[1] + (uy / L) * 16
  const remove = () => {
    const s = useStore.getState()
    s.select({ kind: 'measure', id })
    s.deleteSelection()
    s.setHover(null)
  }
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-pick={`measure:${id}`}
      style={{ cursor: 'pointer' }}
      onPointerDown={(e) => {
        e.stopPropagation()
        remove()
      }}
      aria-label="Delete measurement"
    >
      <title>Delete measurement</title>
      <circle r={9} fill="#ffffff" stroke="#ff2f00" strokeWidth={1} />
      <path d="M-3.2 -3.2L3.2 3.2M3.2 -3.2L-3.2 3.2" stroke="#ff2f00" strokeWidth={1.4} strokeLinecap="round" />
    </g>
  )
}

/**
 * Dimension chains around a building, the way architects draw them: every corner that can be seen
 * from a side is projected onto a line outside the building's bounding box. Row 1 is the chain
 * between those marks (empty stretches included), row 2 the overall size. Dashed extension lines
 * tie each mark back to its corner. Nothing is drawn inside or between rooms, so lines never cross.
 */
function buildingDims(floor: Floor) {
  const ext = floor.walls.filter((w) => w.thickness >= 0.15 && !isInterior(floor, w))
  const empty = { dims: [] as { a: Vec2; b: Vec2; length: number; total?: boolean }[], ext: [] as { a: Vec2; b: Vec2 }[] }
  if (!ext.length) return empty
  const inRoom = (p: Vec2) => floor.rooms.some((r) => pointInPolygon(p, r.points))
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, t = 0.2
  const verts: Vec2[] = []
  const add = (p: Vec2) => { if (!verts.some((q) => Math.abs(q[0] - p[0]) < 0.01 && Math.abs(q[1] - p[1]) < 0.01)) verts.push(p) }
  for (const w of ext) {
    minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2)
    minZ = Math.min(minZ, w.z1, w.z2); maxZ = Math.max(maxZ, w.z1, w.z2)
    t = Math.max(t, w.thickness)
    add([w.x1, w.z1]); add([w.x2, w.z2])
  }
  for (const r of floor.rooms) r.points.forEach(add)
  const h = t / 2
  // a corner counts for a side if a ray from it towards that side, just beside it, leaves the building
  const clear = (from: Vec2, dir: Vec2, to: number) => {
    const n = Math.max(1, Math.ceil(to / 0.1))
    for (let i = 1; i <= n; i++) if (inRoom([from[0] + dir[0] * (to * i) / n, from[1] + dir[1] * (to * i) / n])) return false
    return true
  }
  const seen = (p: Vec2, dir: Vec2) => {
    const side: Vec2 = [dir[1], dir[0]]
    const reach = dir[0] < 0 ? p[0] - minX : dir[0] > 0 ? maxX - p[0] : dir[1] < 0 ? p[1] - minZ : maxZ - p[1]
    const start = (k: number): Vec2 => [p[0] + dir[0] * (h + 0.05) + side[0] * k, p[1] + dir[1] * (h + 0.05) + side[1] * k]
    return [0.06, -0.06].some((k) => clear(start(k), dir, Math.max(0, reach)))
  }
  const out = { dims: [] as { a: Vec2; b: Vec2; length: number; total?: boolean }[], ext: [] as { a: Vec2; b: Vec2 }[] }
  const r1 = h + 0.7, r2 = h + 1.3
  const side = (dir: Vec2, axis: 0 | 1, lo: number, hi: number, at: (u: number, row: number) => Vec2, edge: number) => {
    const marks = new Map<number, Vec2>()
    for (const p of verts) {
      if (!seen(p, dir)) continue
      const u = Math.round(p[axis] * 100) / 100
      const cur = marks.get(u)
      // keep the corner nearest this side for the extension line
      const out = (q: Vec2) => (dir[0] + dir[1]) * q[1 - axis]
      if (!cur || out(p) > out(cur)) marks.set(u, p)
    }
    for (const u of [lo, hi].map((v) => Math.round(v * 100) / 100)) if (!marks.has(u)) marks.set(u, axis === 0 ? [u, edge] : [edge, u])
    const us = [...marks.keys()].sort((x, y) => x - y)
    let n = 0
    for (let i = 0; i < us.length - 1; i++) {
      if (us[i + 1] - us[i] < 0.05) continue
      out.dims.push({ a: at(us[i], r1), b: at(us[i + 1], r1), length: us[i + 1] - us[i] })
      n++
    }
    if (n > 1) out.dims.push({ a: at(us[0], r2), b: at(us[us.length - 1], r2), length: us[us.length - 1] - us[0], total: true })
    for (const u of us) {
      const p = marks.get(u)!
      const from: Vec2 = axis === 0 ? [u, p[1] + dir[1] * (h + 0.08)] : [p[0] + dir[0] * (h + 0.08), u]
      const to = at(u, (n > 1 && (u === us[0] || u === us[us.length - 1]) ? r2 : r1) + 0.12)
      out.ext.push({ a: from, b: to })
    }
  }
  side([0, -1], 0, minX, maxX, (u, r) => [u, minZ - r], minZ)
  side([0, 1], 0, minX, maxX, (u, r) => [u, maxZ + r], maxZ)
  side([-1, 0], 1, minZ, maxZ, (u, r) => [minX - r, u], minX)
  side([1, 0], 1, minZ, maxZ, (u, r) => [maxX + r, u], maxX)
  return out
}

/** A wall with rooms on both sides is inside the building. */
function isInterior(floor: Floor, w: Wall) {
  if (floor.rooms.length < 2) return false
  const L = Math.hypot(w.x2 - w.x1, w.z2 - w.z1) || 1
  const nx = -(w.z2 - w.z1) / L, nz = (w.x2 - w.x1) / L
  const mx = (w.x1 + w.x2) / 2, mz = (w.z1 + w.z2) / 2
  const d = w.thickness / 2 + 0.15
  const inRoom = (p: Vec2) => floor.rooms.some((r) => pointInPolygon(p, r.points))
  return inRoom([mx + nx * d, mz + nz * d]) && inRoom([mx - nx * d, mz - nz * d])
}
