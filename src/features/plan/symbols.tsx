import type { ModelKind } from '@/lib/catalog'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

export type SymbolVariant = 'plan' | 'selected' | 'ghost' | 'icon'

interface Palette {
  fill: string
  stroke: string
  detail: string
  accent: string
}

const PALETTES: Record<SymbolVariant, Palette> = {
  plan: { fill: '#ffffff', stroke: '#393e3e', detail: '#9a9a9a', accent: '#d2d2d2' },
  selected: { fill: 'url(#hatch)', stroke: '#ff2f00', detail: '#ff2f00', accent: '#ffd9cf' },
  ghost: { fill: 'rgba(255,47,0,0.15)', stroke: '#ff2f00', detail: '#ff2f00', accent: 'rgba(255,47,0,0.25)' },
  icon: { fill: '#ff2f00', stroke: '#393e3e', detail: '#ffffff', accent: '#393e3e' },
}

/** Top-down symbol for a catalogue model, centred at 0,0, sized in metres. */
/** Mix a custom finish towards white so plan symbols stay readable. */
function tint(hex: string, k = 0.55) {
  const n = parseInt(hex.replace('#', ''), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * k)
  return `rgb(${mix((n >> 16) & 255)} ${mix((n >> 8) & 255)} ${mix(n & 255)})`
}

export function PlanSymbol({ kind, w, d, variant = 'plan', color }: { kind: ModelKind; w: number; d: number; variant?: SymbolVariant; color?: string }) {
  const base = PALETTES[variant]
  const p = variant === 'plan' && color && /^#[0-9a-f]{6}$/i.test(color) ? { ...base, fill: tint(color), accent: tint(color, 0.3) } : base
  const S = { vectorEffect: 'non-scaling-stroke' as const, strokeWidth: 1 }
  const x0 = -w / 2, z0 = -d / 2
  const rect = (x: number, z: number, rw: number, rd: number, fill = p.fill, stroke = p.stroke, rx = 0) => (
    <rect x={x} y={z} width={Math.max(rw, 0.001)} height={Math.max(rd, 0.001)} rx={rx} fill={fill} stroke={stroke} {...S} />
  )
  const line = (x1: number, y1: number, x2: number, y2: number, stroke = p.detail) => (
    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} {...S} />
  )
  const circle = (cx: number, cy: number, r: number, fill = p.fill, stroke = p.stroke) => (
    <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} {...S} />
  )
  const outline = rect(x0, z0, w, d)

  switch (kind) {
    case 'bed':
    case 'bunk': {
      const n = w > 1.2 ? 2 : 1
      const pw = w / n
      return (
        <g>
          {outline}
          {Array.from({ length: n }, (_, i) => rect(x0 + i * pw + 0.08, z0 + 0.1, pw - 0.16, 0.32, variant === 'icon' ? '#fff' : p.fill, p.stroke, 0.04))}
          {rect(x0 + 0.02, z0 + d * 0.36, w - 0.04, d * 0.62, variant === 'icon' ? '#393e3e' : p.accent, p.stroke)}
          {line(x0 + 0.02, z0 + d * 0.48, x0 + w - 0.02, z0 + d * 0.48)}
          {kind === 'bunk' && line(x0, z0, x0 + w, z0 + d)}
        </g>
      )
    }
    case 'table':
    case 'coffeeTable':
      return (
        <g>
          {outline}
          {kind === 'coffeeTable' && rect(x0 + 0.06, z0 + 0.06, w - 0.12, d - 0.12, 'none', p.detail)}
        </g>
      )
    case 'desk':
      return (
        <g>
          {outline}
          {line(x0 + w - 0.44, z0, x0 + w - 0.44, z0 + d)}
        </g>
      )
    case 'sideTable':
    case 'stool':
      return circle(0, 0, Math.min(w, d) / 2)
    case 'chair':
      return (
        <g>
          {rect(x0, z0 + 0.06, w, d - 0.06, p.fill, p.stroke, 0.04)}
          {rect(x0, z0, w, 0.08, variant === 'icon' ? '#393e3e' : p.stroke, p.stroke)}
        </g>
      )
    case 'officeChair':
      return (
        <g>
          {circle(0, 0.03, Math.min(w, d) / 2 - 0.04)}
          {rect(x0 + 0.08, z0, w - 0.16, 0.1, variant === 'icon' ? '#393e3e' : p.stroke, p.stroke, 0.04)}
        </g>
      )
    case 'armchair':
    case 'sofa': {
      const arm = kind === 'sofa' ? 0.2 : 0.14
      const n = kind === 'sofa' ? (w > 1.8 ? 3 : 2) : 1
      const cw = (w - 2 * arm) / n
      return (
        <g>
          {rect(x0, z0, w, d, p.fill, p.stroke, 0.06)}
          {rect(x0, z0, w, 0.22, variant === 'icon' ? '#393e3e' : p.accent, p.stroke, 0.04)}
          {rect(x0, z0, arm, d, variant === 'icon' ? '#393e3e' : p.accent, p.stroke, 0.04)}
          {rect(x0 + w - arm, z0, arm, d, variant === 'icon' ? '#393e3e' : p.accent, p.stroke, 0.04)}
          {Array.from({ length: n - 1 }, (_, i) => line(x0 + arm + cw * (i + 1), z0 + 0.22, x0 + arm + cw * (i + 1), z0 + d))}
        </g>
      )
    }
    case 'wardrobe': {
      const n = Math.max(1, Math.round(w / 0.6))
      return (
        <g>
          {outline}
          {line(x0, z0 + d - 0.06, x0 + w, z0 + d - 0.06)}
          {Array.from({ length: n - 1 }, (_, i) => line(x0 + (w / n) * (i + 1), z0, x0 + (w / n) * (i + 1), z0 + d))}
          {line(x0 + 0.08, z0 + d / 2, x0 + w - 0.08, z0 + d / 2, p.detail)}
        </g>
      )
    }
    case 'bookshelf':
      return (
        <g>
          {outline}
          {Array.from({ length: 6 }, (_, i) => line(x0 + 0.06 + i * ((w - 0.12) / 5), z0 + 0.04, x0 + 0.06 + i * ((w - 0.12) / 5), z0 + d - 0.04))}
        </g>
      )
    case 'dresser':
    case 'nightstand':
    case 'tvStand':
    case 'kitchenCabinet':
      return (
        <g>
          {outline}
          {line(x0, z0 + d - 0.05, x0 + w, z0 + d - 0.05)}
          {kind === 'kitchenCabinet' && line(x0, z0, x0 + w, z0 + d)}
          {kind === 'tvStand' && rect(x0 + w * 0.1, z0 + 0.06, w * 0.8, 0.06, variant === 'icon' ? '#393e3e' : p.stroke, p.stroke)}
        </g>
      )
    case 'fridge':
      return (
        <g>
          {outline}
          {line(x0 + 0.06, z0 + d - 0.06, x0 + w - 0.06, z0 + d - 0.06)}
          {line(x0, z0, x0 + w, z0 + d - 0.06)}
          {line(x0 + w, z0, x0, z0 + d - 0.06)}
        </g>
      )
    case 'stove':
      return (
        <g>
          {outline}
          {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
            <g key={i}>{circle(sx * w * 0.22, sz * d * 0.2, Math.min(w, d) * 0.14, 'none', p.detail)}</g>
          ))}
        </g>
      )
    case 'sink':
      return (
        <g>
          {outline}
          {rect(-w * 0.3, -d * 0.25, w * 0.6, d * 0.6, variant === 'icon' ? '#fff' : p.accent, p.stroke, 0.05)}
          {circle(0, z0 + 0.08, 0.025, p.stroke, p.stroke)}
        </g>
      )
    case 'bathtub':
      return (
        <g>
          {outline}
          {rect(x0 + 0.07, z0 + 0.07, w - 0.14, d - 0.14, variant === 'icon' ? '#fff' : p.accent, p.stroke, Math.min(w, d) * 0.3)}
        </g>
      )
    case 'shower':
      return (
        <g>
          {outline}
          {line(x0, z0, x0 + w, z0 + d)}
          {line(x0 + w, z0, x0, z0 + d)}
          {circle(0, 0, 0.05, p.fill, p.stroke)}
        </g>
      )
    case 'toilet':
      return (
        <g>
          {rect(x0, z0, w, 0.18, p.fill, p.stroke, 0.03)}
          <ellipse cx={0} cy={z0 + 0.18 + (d - 0.18) / 2} rx={w / 2 - 0.02} ry={(d - 0.18) / 2} fill={p.fill} stroke={p.stroke} {...S} />
        </g>
      )
    case 'washbasin':
      return (
        <g>
          {outline}
          <ellipse cx={0} cy={0.02} rx={w * 0.32} ry={d * 0.3} fill={variant === 'icon' ? '#fff' : p.accent} stroke={p.stroke} {...S} />
        </g>
      )
    case 'lamp':
      return (
        <g>
          {circle(0, 0, Math.min(w, d) / 2)}
          {circle(0, 0, Math.min(w, d) / 6, p.stroke, p.stroke)}
        </g>
      )
    case 'rug':
      return (
        <g>
          {rect(x0, z0, w, d, variant === 'plan' ? '#efebe7' : p.fill, p.detail)}
          {rect(x0 + 0.08, z0 + 0.08, w - 0.16, d - 0.16, 'none', p.detail)}
        </g>
      )
    case 'plant':
    case 'shrub':
    case 'tree': {
      const r = Math.min(w, d) / 2
      const green = variant === 'plan' ? '#e3ebdf' : p.fill
      return (
        <g>
          {Array.from({ length: 7 }, (_, i) => {
            const a = (i / 7) * Math.PI * 2
            return <g key={i}>{circle(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, r * 0.5, green, p.stroke)}</g>
          })}
          {circle(0, 0, r * 0.35, green, p.stroke)}
        </g>
      )
    }
    case 'planter':
      return (
        <g>
          {outline}
          {range(Math.max(2, Math.round(w / 0.3))).map((i, _, a) => (
            <g key={i}>{circle(x0 + (w / a.length) * (i + 0.5), 0, Math.min(0.13, d / 2 - 0.03), variant === 'plan' ? '#e3ebdf' : p.accent, p.stroke)}</g>
          ))}
        </g>
      )
    case 'fence':
      return (
        <g>
          {rect(x0, z0, w, d, p.stroke, p.stroke)}
          {rect(x0, z0 - 0.02, 0.08, d + 0.04, p.stroke, p.stroke)}
          {rect(x0 + w - 0.08, z0 - 0.02, 0.08, d + 0.04, p.stroke, p.stroke)}
        </g>
      )
    case 'bench':
      return (
        <g>
          {outline}
          {[1, 2, 3].map((i) => <g key={i}>{line(x0, z0 + (d / 4) * i, x0 + w, z0 + (d / 4) * i)}</g>)}
        </g>
      )
    case 'parasol': {
      const r = Math.min(w, d) / 2
      return (
        <g>
          {circle(0, 0, r * 1.25, variant === 'plan' ? 'rgba(255,255,255,0.6)' : p.fill, p.stroke)}
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2
            return <g key={i}>{line(0, 0, Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25)}</g>
          })}
        </g>
      )
    }
    case 'stairs': {
      const n = 14
      return (
        <g>
          {outline}
          {Array.from({ length: n - 1 }, (_, i) => <g key={i}>{line(x0, z0 + (d / n) * (i + 1), x0 + w, z0 + (d / n) * (i + 1), p.stroke)}</g>)}
          {line(0, z0 + d - 0.15, 0, z0 + 0.2, p.stroke)}
          <path d={`M ${-0.12} ${z0 + 0.38} L 0 ${z0 + 0.2} L 0.12 ${z0 + 0.38}`} fill="none" stroke={p.stroke} {...S} />
        </g>
      )
    }
    default:
      return outline
  }
}

/** Catalogue tile illustration: symbol in brand colours with corner handles (Figma style). */
export function SymbolIcon({ kind, w, d }: { kind: ModelKind; w: number; d: number }) {
  const size = Math.max(w, d)
  const pad = size * 0.28
  const vb = size + pad * 2
  const hs = vb * 0.035
  const corners: [number, number][] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
  return (
    <svg viewBox={`${-vb / 2} ${-vb / 2} ${vb} ${vb}`} className="size-full">
      <PlanSymbol kind={kind} w={w} d={d} variant="icon" />
      {corners.map(([x, z], i) => (
        <rect key={i} x={x - hs / 2} y={z - hs / 2} width={hs} height={hs} fill="#393e3e" />
      ))}
    </svg>
  )
}
