import { FLOOR_HEIGHT } from '@/lib/types'
import { createContext, useContext, useMemo } from 'react'
import * as THREE from 'three'
import type { ModelKind } from '@/lib/catalog'
import { ghostMaterial, PALETTE, solid, tintMaterial, type Role } from './materials'

export type Highlight = 'none' | 'hover' | 'selected' | 'ghost'

/** Which material roles a custom finish replaces, per model. Trees and shrubs keep their own colours. */
const FINISH_ROLES: Partial<Record<ModelKind, Role[]>> = {
  bed: ['dark'], bunk: ['wood'], desk: ['light'], chair: ['light', 'dark'], officeChair: ['dark'], stool: ['dark'],
  bookshelf: ['dark', 'body'], kitchenCabinet: ['light'], fridge: ['light'], stove: ['light'], sink: ['light'],
  bathtub: ['light'], shower: ['light'], toilet: ['light'], lamp: ['fabric'], plant: ['light'], planter: ['wood'],
  fence: ['wood'], bench: ['wood'], parasol: ['fabric'], stairs: ['light', 'fabric'], tree: [], shrub: [],
}
export const finishRoles = (kind: ModelKind): Role[] => FINISH_ROLES[kind] ?? ['body']
export const canRecolour = (kind: ModelKind) => finishRoles(kind).length > 0
const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex)
  return c.multiplyScalar(k).getStyle()
}
type V3 = [number, number, number]
const range = (n: number) => Array.from({ length: n }, (_, i) => i)

const MatCtx = createContext<(r: Role) => THREE.Material>(() => solid('#888'))

function Box({ p, s, m = 'body' }: { p: V3; s: V3; m?: Role }) {
  const mat = useContext(MatCtx)(m)
  return (
    <mesh position={p} material={mat} castShadow receiveShadow>
      <boxGeometry args={s} />
    </mesh>
  )
}
function Cyl({ p, r, h, m = 'body', r2, seg = 20 }: { p: V3; r: number; h: number; m?: Role; r2?: number; seg?: number }) {
  const mat = useContext(MatCtx)(m)
  return (
    <mesh position={p} material={mat} castShadow receiveShadow>
      <cylinderGeometry args={[r2 ?? r, r, h, seg]} />
    </mesh>
  )
}
function Ball({ p, r, m = 'green' }: { p: V3; r: number; m?: Role }) {
  const mat = useContext(MatCtx)(m)
  return (
    <mesh position={p} material={mat} castShadow receiveShadow>
      <sphereGeometry args={[r, 18, 14]} />
    </mesh>
  )
}

const legs = (w: number, d: number, h: number, t = 0.045, inset = 0.05, m: Role = 'dark') =>
  ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sz], i) => (
    <Box key={i} p={[sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)]} s={[t, h, t]} m={m} />
  ))

function Model({ kind, w, d, h }: { kind: ModelKind; w: number; d: number; h: number }) {
  const fz = d / 2 // front (+z)
  const bz = -d / 2 // back (-z)
  switch (kind) {
    case 'bed': {
      const hb = h * 0.55
      const pillows = w > 1.2 ? 2 : 1
      const pw = w / pillows - 0.14
      return (
        <>
          <Box p={[0, hb / 2, 0]} s={[w, hb, d]} m="dark" />
          <Box p={[0, hb + 0.1, 0.02]} s={[w - 0.06, 0.2, d - 0.1]} m="light" />
          <Box p={[0, 0.48, bz + 0.04]} s={[w, 0.96, 0.08]} m="dark" />
          {Array.from({ length: pillows }, (_, i) => (
            <Box key={i} p={[(i - (pillows - 1) / 2) * (w / pillows), hb + 0.26, bz + 0.36]} s={[pw, 0.12, 0.38]} m="fabric" />
          ))}
          <Box p={[0, hb + 0.215, fz - d * 0.32]} s={[w - 0.03, 0.04, d * 0.62]} m="body" />
          {range(Math.round(w / 0.09)).map((i, _, a) => (
            <Box key={'s' + i} p={[-w / 2 + 0.06 + (i * (w - 0.12)) / (a.length - 1), hb + 0.24, fz - d * 0.32]} s={[0.025, 0.012, d * 0.6]} m="dark" />
          ))}
        </>
      )
    }
    case 'bunk':
      return (
        <>
          {[0.35, 1.3].map((y) => (
            <group key={y}>
              <Box p={[0, y - 0.05, 0]} s={[w, 0.1, d]} m="wood" />
              <Box p={[0, y + 0.07, 0]} s={[w - 0.06, 0.14, d - 0.06]} m="light" />
            </group>
          ))}
          {legs(w, d, h, 0.07, 0.035, 'wood')}
          <Box p={[w / 2 + 0.02, 0.8, fz - 0.4]} s={[0.04, 1.4, 0.04]} m="wood" />
          <Box p={[w / 2 + 0.02, 0.8, fz - 0.05]} s={[0.04, 1.4, 0.04]} m="wood" />
        </>
      )
    case 'table':
      return (
        <>
          <Box p={[0, h - 0.025, 0]} s={[w, 0.05, d]} m="body" />
          {legs(w, d, h - 0.05, 0.06, 0.07)}
        </>
      )
    case 'coffeeTable':
      return (
        <>
          <Box p={[0, h - 0.025, 0]} s={[w, 0.05, d]} m="body" />
          <Box p={[0, 0.12, 0]} s={[w - 0.1, 0.03, d - 0.1]} m="body" />
          {legs(w, d, h - 0.05, 0.05, 0.04)}
        </>
      )
    case 'desk':
      return (
        <>
          <Box p={[0, h - 0.02, 0]} s={[w, 0.04, d]} m="light" />
          <Box p={[-w / 2 + 0.03, (h - 0.04) / 2, 0]} s={[0.04, h - 0.04, d - 0.04]} m="dark" />
          <Box p={[w / 2 - 0.22, (h - 0.04) / 2, 0]} s={[0.42, h - 0.04, d - 0.04]} m="body" />
          <Box p={[w / 2 - 0.22, h * 0.55, fz - 0.015]} s={[0.4, 0.01, 0.01]} m="dark" />
        </>
      )
    case 'sideTable':
      return (
        <>
          <Cyl p={[0, h - 0.02, 0]} r={Math.min(w, d) / 2} h={0.04} m="body" />
          <Cyl p={[0, (h - 0.04) / 2, 0]} r={0.025} h={h - 0.04} m="dark" />
          <Cyl p={[0, 0.01, 0]} r={Math.min(w, d) / 3} h={0.02} m="dark" />
        </>
      )
    case 'chair':
      return (
        <>
          <Box p={[0, 0.45, 0.02]} s={[w, 0.04, d - 0.04]} m="light" />
          {legs(w, d, 0.43, 0.03, 0.04)}
          <Box p={[0, 0.45 + (h - 0.45) / 2, bz + 0.03]} s={[w, h - 0.45, 0.035]} m="dark" />
        </>
      )
    case 'armchair':
      return (
        <>
          <Box p={[0, 0.2, 0.04]} s={[w - 0.24, 0.32, d - 0.12]} m="body" />
          <Box p={[0, 0.42, 0.08]} s={[w - 0.26, 0.12, d - 0.22]} m="fabric" />
          <Box p={[0, h / 2 + 0.04, bz + 0.1]} s={[w, h - 0.08, 0.2]} m="body" />
          <Box p={[-(w / 2 - 0.06), 0.3, 0.02]} s={[0.12, 0.52, d - 0.04]} m="body" />
          <Box p={[w / 2 - 0.06, 0.3, 0.02]} s={[0.12, 0.52, d - 0.04]} m="body" />
          {legs(w, d, 0.06, 0.04, 0.06)}
        </>
      )
    case 'officeChair':
      return (
        <>
          {Array.from({ length: 5 }, (_, i) => {
            const a = (i / 5) * Math.PI * 2
            return (
              <group key={i} rotation={[0, a, 0]}>
                <Box p={[0, 0.05, w / 4]} s={[0.04, 0.03, w / 2]} m="dark" />
              </group>
            )
          })}
          <Cyl p={[0, 0.25, 0]} r={0.025} h={0.4} m="metal" />
          <Box p={[0, 0.48, 0.03]} s={[w - 0.08, 0.07, d - 0.1]} m="dark" />
          <Box p={[0, 0.5 + (h - 0.5) / 2, bz + 0.06]} s={[w - 0.12, h - 0.55, 0.06]} m="dark" />
        </>
      )
    case 'stool':
      return (
        <>
          <Cyl p={[0, h - 0.025, 0]} r={w / 2} h={0.05} m="dark" />
          <Cyl p={[0, (h - 0.05) / 2, 0]} r={0.03} h={h - 0.05} m="metal" />
          <Cyl p={[0, 0.25, 0]} r={w / 2 - 0.06} r2={w / 2 - 0.06} h={0.015} m="metal" />
          <Cyl p={[0, 0.01, 0]} r={w / 2 - 0.04} h={0.02} m="metal" />
        </>
      )
    case 'sofa': {
      const n = w > 1.8 ? 3 : 2
      const cw = (w - 0.4) / n
      return (
        <>
          <Box p={[0, 0.2, 0.04]} s={[w, 0.32, d - 0.08]} m="body" />
          <Box p={[0, h / 2 + 0.03, bz + 0.11]} s={[w, h - 0.06, 0.22]} m="body" />
          <Box p={[-(w / 2 - 0.1), 0.3, 0.02]} s={[0.2, 0.56, d - 0.04]} m="body" />
          <Box p={[w / 2 - 0.1, 0.3, 0.02]} s={[0.2, 0.56, d - 0.04]} m="body" />
          {Array.from({ length: n }, (_, i) => (
            <Box key={i} p={[-w / 2 + 0.2 + cw * (i + 0.5), 0.42, 0.08]} s={[cw - 0.02, 0.12, d - 0.32]} m="fabric" />
          ))}
          {legs(w, d, 0.05, 0.04, 0.06)}
        </>
      )
    }
    case 'wardrobe': {
      const n = Math.max(1, Math.round(w / 0.6))
      return (
        <>
          <Box p={[0, h / 2, 0]} s={[w, h, d]} m="body" />
          {Array.from({ length: n - 1 }, (_, i) => (
            <Box key={i} p={[-w / 2 + (w / n) * (i + 1), h / 2, fz + 0.002]} s={[0.012, h - 0.06, 0.01]} m="dark" />
          ))}
          {Array.from({ length: n }, (_, i) => (
            <Box key={'h' + i} p={[-w / 2 + (w / n) * (i + 0.5) + (i % 2 ? -1 : 1) * (w / n / 2 - 0.06), h * 0.5, fz + 0.012]} s={[0.015, 0.3, 0.02]} m="dark" />
          ))}
        </>
      )
    }
    case 'bookshelf': {
      const shelves = Math.max(3, Math.round(h / 0.36))
      return (
        <>
          <Box p={[-w / 2 + 0.01, h / 2, 0]} s={[0.02, h, d]} m="dark" />
          <Box p={[w / 2 - 0.01, h / 2, 0]} s={[0.02, h, d]} m="dark" />
          <Box p={[0, h / 2, bz + 0.01]} s={[w, h, 0.02]} m="body" />
          {Array.from({ length: shelves + 1 }, (_, i) => (
            <Box key={i} p={[0, (i * (h - 0.02)) / shelves + 0.01, 0]} s={[w - 0.02, 0.02, d]} m="dark" />
          ))}
          {Array.from({ length: shelves }, (_, i) =>
            Array.from({ length: 5 }, (_, j) => {
              const bh = (h / shelves) * (0.55 + ((i * 7 + j * 3) % 4) * 0.08)
              return (
                <Box
                  key={`${i}-${j}`}
                  p={[-w / 2 + 0.08 + j * 0.07 + (i % 2) * 0.25, (i * (h - 0.02)) / shelves + 0.02 + bh / 2, 0]}
                  s={[0.05, bh, d - 0.08]}
                  m={(i + j) % 3 === 0 ? 'light' : (i + j) % 3 === 1 ? 'fabric' : 'body'}
                />
              )
            }),
          )}
        </>
      )
    }
    case 'dresser':
    case 'nightstand':
    case 'tvStand':
    case 'kitchenCabinet': {
      const rows = kind === 'dresser' ? 3 : 1
      const cols = kind === 'dresser' ? 2 : kind === 'tvStand' ? 2 : 1
      const top = kind === 'kitchenCabinet' ? 0.04 : 0
      return (
        <>
          <Box p={[0, (h - top) / 2 + 0.04, 0]} s={[w, h - top - 0.08, d]} m={kind === 'kitchenCabinet' ? 'light' : 'body'} />
          <Box p={[0, 0.02, 0.0]} s={[w - 0.04, 0.04, d - 0.06]} m="dark" />
          {top > 0 && <Box p={[0, h - top / 2, 0.01]} s={[w + 0.01, top, d + 0.02]} m="dark" />}
          {kind !== 'kitchenCabinet' && <Box p={[0, h - 0.02, 0]} s={[w, 0.04, d]} m="body" />}
          {Array.from({ length: rows }, (_, r) =>
            Array.from({ length: cols }, (_, c) => (
              <Box
                key={`${r}-${c}`}
                p={[-w / 2 + (w / cols) * (c + 0.5), 0.08 + ((h - top - 0.12) / rows) * (r + 0.75), fz + 0.008]}
                s={[0.16, 0.015, 0.015]}
                m="dark"
              />
            )),
          )}
          {cols > 1 && <Box p={[0, h / 2, fz + 0.002]} s={[0.01, h - 0.12, 0.01]} m="dark" />}
          {kind === 'tvStand' && (
            <>
              <Box p={[0, h + 0.05, -0.05]} s={[0.25, 0.02, 0.15]} m="dark" />
              <Box p={[0, h + 0.4, -0.06]} s={[w * 0.8, w * 0.8 * 0.56, 0.04]} m="dark" />
            </>
          )}
        </>
      )
    }
    case 'fridge':
      return (
        <>
          <Box p={[0, h / 2, 0]} s={[w, h, d]} m="light" />
          <Box p={[0, h * 0.62, fz + 0.002]} s={[w - 0.02, 0.012, 0.01]} m="metal" />
          <Box p={[-w / 2 + 0.07, h * 0.8, fz + 0.02]} s={[0.02, 0.3, 0.03]} m="metal" />
          <Box p={[-w / 2 + 0.07, h * 0.45, fz + 0.02]} s={[0.02, 0.3, 0.03]} m="metal" />
        </>
      )
    case 'stove':
      return (
        <>
          <Box p={[0, (h - 0.04) / 2, 0]} s={[w, h - 0.04, d]} m="light" />
          <Box p={[0, h - 0.02, 0]} s={[w + 0.01, 0.04, d + 0.02]} m="dark" />
          <Box p={[0, h * 0.45, fz + 0.004]} s={[w - 0.1, h * 0.45, 0.01]} m="dark" />
          {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
            <Cyl key={i} p={[sx * w * 0.22, h + 0.003, sz * d * 0.2]} r={0.08} h={0.006} m="metal" />
          ))}
        </>
      )
    case 'sink':
      return (
        <>
          <Box p={[0, (h - 0.04) / 2, 0]} s={[w, h - 0.04, d]} m="light" />
          <Box p={[0, h - 0.02, 0]} s={[w + 0.01, 0.04, d + 0.02]} m="dark" />
          <Box p={[0, h + 0.002, 0.04]} s={[w * 0.6, 0.006, d * 0.6]} m="metal" />
          <Cyl p={[0, h + 0.12, bz + 0.08]} r={0.015} h={0.24} m="metal" />
          <Box p={[0, h + 0.235, bz + 0.15]} s={[0.025, 0.025, 0.14]} m="metal" />
          <Box p={[0, h * 0.5, fz + 0.004]} s={[0.01, h - 0.15, 0.01]} m="dark" />
        </>
      )
    case 'bathtub':
      return (
        <>
          <Box p={[0, h / 2, 0]} s={[w, h, d]} m="light" />
          <Box p={[0, h - 0.04, 0]} s={[w - 0.14, 0.08, d - 0.14]} m="glass" />
        </>
      )
    case 'shower':
      return (
        <>
          <Box p={[0, 0.03, 0]} s={[w, 0.06, d]} m="light" />
          <Box p={[w / 2 - 0.005, h / 2, 0]} s={[0.01, h, d]} m="glass" />
          <Box p={[0, h / 2, fz - 0.005]} s={[w, h, 0.01]} m="glass" />
          <Cyl p={[-w / 2 + 0.15, h - 0.1, bz + 0.15]} r={0.08} h={0.02} m="metal" />
        </>
      )
    case 'toilet':
      return (
        <>
          <Box p={[0, h / 2 + 0.1, bz + 0.08]} s={[w, h - 0.2, 0.16]} m="light" />
          <Cyl p={[0, 0.2, 0.08]} r={w / 2 - 0.02} r2={w / 2} h={0.4} m="light" />
          <Cyl p={[0, 0.41, 0.08]} r={w / 2} h={0.02} m="fabric" />
        </>
      )
    case 'washbasin':
      return (
        <>
          <Box p={[0, (h - 0.12) / 2, 0]} s={[w, h - 0.12, d - 0.04]} m="body" />
          <Box p={[0, h - 0.06, 0]} s={[w, 0.12, d]} m="light" />
          <Cyl p={[0, h + 0.08, bz + 0.05]} r={0.015} h={0.16} m="metal" />
        </>
      )
    case 'lamp':
      return (
        <>
          <Cyl p={[0, 0.015, 0]} r={w / 2 - 0.05} h={0.03} m="dark" />
          <Cyl p={[0, h / 2, 0]} r={0.012} h={h - 0.2} m="dark" />
          <Cyl p={[0, h - 0.13, 0]} r={w / 2} r2={w / 2 - 0.06} h={0.26} m="fabric" />
        </>
      )
    case 'rug':
      return <Box p={[0, 0.006, 0]} s={[w, 0.012, d]} m="body" />
    case 'plant':
      return (
        <>
          <Cyl p={[0, 0.18, 0]} r={w / 2 - 0.06} r2={w / 2 - 0.02} h={0.36} m="light" />
          <Ball p={[0, h * 0.62, 0]} r={w / 2 + 0.05} />
          <Ball p={[0.1, h * 0.8, 0.05]} r={w / 2 - 0.02} />
          <Ball p={[-0.08, h * 0.88, -0.06]} r={w / 2 - 0.06} />
        </>
      )
    case 'tree':
      return (
        <>
          <Cyl p={[0, h * 0.25, 0]} r={0.12} r2={0.08} h={h * 0.5} m="wood" />
          <Ball p={[0, h * 0.62, 0]} r={w / 2 * 0.8} />
          <Ball p={[w * 0.18, h * 0.75, w * 0.1]} r={w / 2 * 0.6} />
          <Ball p={[-w * 0.15, h * 0.82, -w * 0.1]} r={w / 2 * 0.55} />
        </>
      )
    case 'shrub':
      return (
        <>
          <Ball p={[0, h * 0.45, 0]} r={Math.min(w, d) / 2} />
          <Ball p={[w * 0.15, h * 0.6, -d * 0.1]} r={Math.min(w, d) / 2.6} />
        </>
      )
    case 'planter':
      return (
        <>
          <Box p={[0, h / 2 - 0.02, 0]} s={[w, h - 0.04, d]} m="wood" />
          <Box p={[0, h - 0.03, 0]} s={[w - 0.06, 0.02, d - 0.06]} m="soil" />
          {range(Math.max(2, Math.round(w / 0.3))).map((i, _, a) => (
            <Ball key={i} p={[-w / 2 + (w / a.length) * (i + 0.5), h + 0.08, 0]} r={0.13} />
          ))}
        </>
      )
    case 'fence':
      return (
        <>
          <Box p={[-w / 2 + 0.04, h / 2, 0]} s={[0.08, h, 0.08]} m="dark" />
          <Box p={[w / 2 - 0.04, h / 2, 0]} s={[0.08, h, 0.08]} m="dark" />
          {Array.from({ length: 7 }, (_, i) => (
            <Box key={i} p={[0, 0.12 + i * ((h - 0.2) / 6), 0]} s={[w - 0.1, 0.09, 0.025]} m="wood" />
          ))}
        </>
      )
    case 'bench':
      return (
        <>
          {[0, 1, 2, 3].map((i) => (
            <Box key={i} p={[0, 0.45, -d / 2 + 0.1 + i * 0.12]} s={[w, 0.03, 0.09]} m="wood" />
          ))}
          {[0, 1, 2].map((i) => (
            <Box key={'b' + i} p={[0, 0.6 + i * 0.1, bz + 0.03]} s={[w, 0.07, 0.025]} m="wood" />
          ))}
          {[-1, 1].map((sx) => (
            <group key={sx}>
              <Box p={[sx * (w / 2 - 0.06), 0.22, 0]} s={[0.05, 0.44, d - 0.06]} m="dark" />
              <Box p={[sx * (w / 2 - 0.06), h / 2 + 0.1, bz + 0.03]} s={[0.05, h - 0.2, 0.05]} m="dark" />
            </group>
          ))}
        </>
      )
    case 'parasol':
      return (
        <>
          <Cyl p={[0, 0.72, 0]} r={w / 2 - 0.1} h={0.04} m="light" />
          <Cyl p={[0, 0.36, 0]} r={0.03} h={0.7} m="dark" />
          <Cyl p={[0, h / 2, 0]} r={0.02} h={h} m="metal" />
          <Cyl p={[0, h - 0.2, 0]} r={1.25} r2={0.02} h={0.4} m="fabric" seg={8} />
        </>
      )
    case 'stairs': {
      // a flight always climbs one full storey, so its top step is flush with the floor above
      const n = 14
      const rise = FLOOR_HEIGHT / n
      const run = d / n
      return (
        <>
          {Array.from({ length: n }, (_, i) => (
            <Box key={i} p={[0, ((i + 1) * rise) / 2, fz - run * (i + 0.5)]} s={[w, (i + 1) * rise, run]} m={i % 2 ? 'light' : 'fabric'} />
          ))}
        </>
      )
    }
    default:
      return <Box p={[0, h / 2, 0]} s={[w, h, d]} />
  }
}

export function ItemModel({
  kind, w, d, h, color, highlight = 'none',
}: { kind: ModelKind; w: number; d: number; h: number; color?: string; highlight?: Highlight }) {
  const getMat = useMemo(() => {
    return (role: Role): THREE.Material => {
      if (highlight === 'selected') return role === 'glass' ? solid('#ffd9cf', { opacity: 0.45 }) : tintMaterial('selected')
      if (highlight === 'ghost') return ghostMaterial
      const roles = finishRoles(kind)
      const idx = color ? roles.indexOf(role) : -1
      const base = idx < 0 ? PALETTE[role] : idx === 0 ? color! : shade(color!, 0.88)
      if (highlight === 'hover') return role === 'glass' ? solid('#ffe6df', { opacity: 0.45 }) : tintMaterial('hover')
      if (role === 'glass') return solid(base, { opacity: 0.45 })
      return solid(base)
    }
  }, [highlight, color, kind])
  return (
    <MatCtx.Provider value={getMat}>
      <Model kind={kind} w={w} d={d} h={h} />
    </MatCtx.Provider>
  )
}
