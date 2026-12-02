import { getCatalog } from '@/lib/catalog'
import { floorBounds } from '@/lib/geometry'
import type { Floor } from '@/lib/types'
import { PlanSymbol } from '@/features/plan/symbols'

// Valerie's illustrations cropped to the furniture footprint (frame handles removed).
const files = import.meta.glob('../assets/catalog-plan/*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>
const ART: Record<string, { url: string; portrait: boolean }> = {}
for (const [path, svg] of Object.entries(files)) {
  const vb = svg.match(/viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/)
  ART[path.split('/').pop()!.replace('.svg', '')] = {
    url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    portrait: vb ? +vb[2] > +vb[1] : false,
  }
}

const INK = '#393E3E'

/** Small top-down drawing of one floor in the illustration style: white rooms, 0.7 px lines, catalogue art. */
export function PlanThumb({ floor, pad = 0.4, className = 'size-full' }: { floor: Floor; pad?: number; className?: string }) {
  const b = floorBounds(floor)
  const size = Math.max(b.w, b.d) + pad * 2
  const empty = !floor.walls.length && !floor.items.length && !floor.rooms.length
  return (
    <svg viewBox={`${b.cx - size / 2} ${b.cz - size / 2} ${size} ${size}`} className={className} aria-hidden>
      {empty && (
        <rect x={b.cx - size * 0.3} y={b.cz - size * 0.3} width={size * 0.6} height={size * 0.6} fill="none" stroke="#b1b1b1" strokeWidth={0.7} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
      )}
      {floor.rooms.map((r) => (
        <polygon key={r.id} points={r.points.map((p) => p.join(',')).join(' ')} fill="white" />
      ))}
      {floor.items.map((it) => {
        const art = ART[it.catalogId]
        const deg = (it.rotation * 180) / Math.PI
        if (!art) {
          return (
            <g key={it.id} transform={`translate(${it.x} ${it.z}) rotate(${deg})`}>
              <PlanSymbol kind={getCatalog(it.catalogId).model} w={it.w} d={it.d} variant="icon" />
            </g>
          )
        }
        // the art is drawn portrait or landscape; turn it a quarter if the item's footprint is the other way
        const turn = art.portrait !== it.d > it.w && Math.abs(it.w - it.d) > 0.05
        const w = turn ? it.d : it.w, d = turn ? it.w : it.d
        return (
          <g key={it.id} transform={`translate(${it.x} ${it.z}) rotate(${deg + (turn ? 90 : 0)})`}>
            <image href={art.url} x={-w / 2} y={-d / 2} width={w} height={d} preserveAspectRatio="none" />
          </g>
        )
      })}
      {floor.walls.map((w) => (
        <line key={w.id} x1={w.x1} y1={w.z1} x2={w.x2} y2={w.z2} stroke={INK} strokeWidth={0.7} strokeLinecap="square" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  )
}
