import { getRoomShape, snapShape } from '../../lib/room-shapes'
import { Grid, Line, OrbitControls, OrthographicCamera } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Callout } from '@/components/callout'
import { getCatalog } from '@/lib/catalog'
import { finishTool, pointerDown, pointerMove, pointerUp, type Pick, type PointerInfo } from '@/lib/controller'
import {
  floorBounds, fmtM, pointInPolygon, polygonArea, rotate, wallAngle, wallInsideSign, wallPieces,
} from '@/lib/geometry'
import { findEntity, useStore } from '@/lib/store'
import type { Floor, Item, Opening, Room, Vec2, Wall } from '@/lib/types'
import { FLOOR_HEIGHT, WALL_HEIGHT } from '@/lib/types'
import { hatchMaterial, setPaletteStyle, solid } from './materials'
import { ItemModel, type Highlight } from './models'
import { wheelIntent } from '@/lib/wheel'
import { RENDER } from '@/lib/render-mode'
import { GeoEdges } from './edges'
import { Outlines } from './outlines'

/* ------------------------------------------------------------------ picking bridge */

interface Bridge {
  toWorld: (cx: number, cy: number) => Vec2 | null
  pick: (cx: number, cy: number) => Pick
  /** world point of the last successful pick */
  lastHit: [number, number, number] | null
  snapshot: () => string
  /** world → canvas pixels; third value is false when behind the camera */
  project: (x: number, y: number, z: number) => [number, number, boolean]
}
export const bridge3d: { current: Bridge | null } = { current: null }

function PickerBridge() {
  const { camera, scene, gl } = useThree()
  const level = useStore((s) => s.floorIndex)
  useEffect(() => {
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const setRay = (cx: number, cy: number) => {
      const r = gl.domElement.getBoundingClientRect()
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
    }
    bridge3d.current = {
      toWorld: (cx, cy) => {
        setRay(cx, cy)
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -level * FLOOR_HEIGHT)
        const hit = new THREE.Vector3()
        return ray.ray.intersectPlane(plane, hit) ? [hit.x, hit.z] : null
      },
      pick: (cx, cy) => {
        setRay(cx, cy)
        const hits = ray.intersectObjects(scene.children, true)
        for (const h of hits) {
          let o: THREE.Object3D | null = h.object
          let skip = false
          while (o) {
            if (o.userData.noPick) { skip = true; break }
            if (o.userData.pick) {
              if (bridge3d.current) bridge3d.current.lastHit = [h.point.x, h.point.y, h.point.z]
              return o.userData.pick as Pick
            }
            o = o.parent
          }
          if (skip) continue
          if (h.object.userData.solid) return null
        }
        return null
      },
      lastHit: null,
      snapshot: () => gl.domElement.toDataURL('image/png'),
      project: (x, y, z) => {
        const v = new THREE.Vector3(x, y, z).project(camera)
        const r = gl.domElement.getBoundingClientRect()
        return [((v.x + 1) / 2) * r.width, ((1 - v.y) / 2) * r.height, v.z > -1 && v.z < 1]
      },
    }
  }, [camera, scene, gl, level])
  return null
}

/* ------------------------------------------------------------------ camera */

/** Two-finger trackpad scroll moves the view (OrbitControls would zoom); pinch and mouse wheel still zoom. */
function TrackpadPan() {
  const { camera, gl, controls, invalidate } = useThree() as unknown as {
    camera: THREE.OrthographicCamera; gl: THREE.WebGLRenderer; controls: { target: THREE.Vector3; update: () => void } | null; invalidate: () => void
  }
  useEffect(() => {
    const host = gl.domElement.parentElement
    if (!host) return
    const onWheel = (e: WheelEvent) => {
      if (!controls || wheelIntent(e) !== 'pan') return
      e.preventDefault()
      e.stopPropagation() // capture phase: keeps it from reaching OrbitControls' zoom
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0)
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1)
      const k = 1 / camera.zoom
      const move = right.multiplyScalar(e.deltaX * k).add(up.multiplyScalar(-e.deltaY * k))
      camera.position.add(move)
      controls.target.add(move)
      controls.update()
      invalidate()
    }
    host.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => host.removeEventListener('wheel', onWheel, { capture: true })
  }, [camera, gl, controls, invalidate])
  return null
}

/**
 * Drawing style: no tone mapping (whites stay white) and shadows only on the ground around the house,
 * never across floors and furniture, so faces keep their flat tones.
 */
function StyleRig({ drawing }: { drawing: boolean }) {
  const { gl, scene } = useThree()
  useEffect(() => {
    gl.toneMapping = drawing ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
  }, [gl, drawing])
  // section cut for showreel renders: clip everything above RENDER.cut; inside faces seen through
  // the cut are painted dark, which reads as the solid section of walls and furniture
  useEffect(() => {
    if (RENDER.cut == null) return
    gl.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), RENDER.cut)]
  }, [gl])
  useFrame(() => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (RENDER.cut != null && m.isMesh && !m.userData.isEdge) {
        for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[]) {
          if (mat.userData.cutFace || !(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue
          mat.userData.cutFace = true
          mat.side = THREE.DoubleSide
          mat.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (!gl_FrontFacing) gl_FragColor = vec4(0.16, 0.17, 0.17, 1.0);')
          }
          mat.needsUpdate = true
        }
      }
      if (!m.isMesh || m.userData.noPick) return
      if (m.receiveShadow === drawing) {
        m.receiveShadow = !drawing
        const mat = m.material as THREE.Material | THREE.Material[]
        ;(Array.isArray(mat) ? mat : [mat]).forEach((x) => (x.needsUpdate = true))
      }
    })
  }, -1)
  return null
}

function CameraRig() {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  useEffect(() => {
    // shift the projection centre so the model sits in the free space right of the sidebar
    const shift = sidebarOpen && !RENDER.bare ? 140 : 0
    camera.setViewOffset(size.width, size.height, -shift, RENDER.bare ? 0 : 10, size.width, size.height)
    camera.updateProjectionMatrix()
  }, [camera, size, sidebarOpen])
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null
  const cmd = useStore((s) => s.cameraCmd)
  const level = useStore((s) => s.floorIndex)
  const floor = useStore((s) => s.doc.floors[s.floorIndex])
  const fitted = useRef<object | null>(null)
  const invalidate = useThree((s) => s.invalidate)
  // handle for scripted demos (screen recordings): camera, orbit controls and a redraw
  ;(window as unknown as { __three?: object }).__three = { camera, controls, invalidate }

  const iso = () => {
    if (!controls) return
    const b = floorBounds(floor)
    const t = new THREE.Vector3(b.cx, level * FLOOR_HEIGHT, b.cz)
    controls.target.copy(t)
    camera.position.set(t.x - 10, t.y + 22, t.z + 13)
    const size = Math.max(b.w, b.d, 6)
    const freeW = window.innerWidth - (useStore.getState().sidebarOpen ? 300 : 0)
    ;(camera as THREE.OrthographicCamera).zoom = Math.min(freeW * 0.8, window.innerHeight * 0.95) / (size * 1.75)
    camera.updateProjectionMatrix()
    controls.update()
  }

  useEffect(() => {
    // drei recreates the controls once the orthographic camera becomes the default — fit each new instance
    if (controls && fitted.current !== controls && camera.type === 'OrthographicCamera') {
      fitted.current = controls
      iso()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls, camera])

  useEffect(() => {
    if (!controls) return
    const t = controls.target
    t.y = level * FLOOR_HEIGHT
    controls.update()
  }, [level, controls])

  useEffect(() => {
    if (!cmd || !controls) return
    if (cmd.type === 'reset') return iso()
    const t = controls.target
    const off = camera.position.clone().sub(t)
    if (cmd.type === 'top') {
      camera.position.set(t.x, t.y + off.length(), t.z + 0.001)
    } else {
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), ((cmd.type === 'left' ? -1 : 1) * Math.PI) / 4)
      camera.position.copy(t).add(off)
    }
    controls.update()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd])
  return null
}

/* ------------------------------------------------------------------ building parts */

/** Red box outline drawn on top of everything, so a selected object keeps its real finish. */
const wallLengthOf = (w: Wall) => Math.hypot(w.x2 - w.x1, w.z2 - w.z1)
const outlineMat = new THREE.LineBasicMaterial({ color: '#ff2f00', depthTest: false, transparent: true })
function Outline({ w, h, d, y = h / 2, x = 0 }: { w: number; h: number; d: number; y?: number; x?: number }) {
  const geom = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.04, h + 0.04, d + 0.04)), [w, h, d])
  return <lineSegments geometry={geom} material={outlineMat} position={[x, y, 0]} renderOrder={999} userData={{ noPick: true }} />
}

// wall colours per 3D style (drawing: white rooms, near-black outside and section cut, like an axonometric drawing)
const WALLS = { out: '#8c9191', in: '#fdfdfc', top: '#393e3e' }
function setWallStyle(drawing: boolean) {
  Object.assign(WALLS, drawing ? { out: '#8c9191', in: '#fdfdfc', top: '#393e3e' } : { out: '#6b7070', in: '#f7f7f7', top: '#393e3e' })
}

function WallMesh({ wall, openings, centre, highlight, pickable }: {
  wall: Wall; openings: Opening[]; centre: Vec2; highlight: Highlight; pickable: boolean
}) {
  const pieces = wallPieces(wall, openings)
  const mats = useMemo(() => {
    const inside = wallInsideSign(wall, centre)
    const partition = wall.thickness < 0.2
    const tint = (c: string) => (highlight === 'hover' ? solid(new THREE.Color(c).lerp(new THREE.Color('#ff2f00'), 0.25).getStyle()) : solid(c))
    const outer = wall.color ?? (partition ? WALLS.in : WALLS.out)
    const inner = partition ? outer : WALLS.in
    const top = wall.color ? new THREE.Color(wall.color).multiplyScalar(0.8).getStyle() : WALLS.top
    const pz = partition || inside > 0 ? tint(inner) : tint(outer)
    const nz = partition || inside < 0 ? tint(inner) : tint(outer)
    const end = tint(outer)
    return [end, end, tint(top), end, pz, nz]
  }, [wall, centre, highlight])
  return (
    <group position={[wall.x1, 0, wall.z1]} rotation={[0, -wallAngle(wall), 0]} userData={pickable ? { pick: { kind: 'wall', id: wall.id }, outline: 'wall' } : { solid: true, outline: 'wall' }}>
      {pieces.map((p, i) => {
        // ends stop 2 mm short of the corner: where a wall meets another one its end face would lie exactly
        // in the other wall's face and the two would flicker (z-fighting) as the camera turns
        const L = wallLengthOf(wall), t = wall.thickness, e = 0.002
        const from = p.from <= -t / 2 + 1e-6 ? p.from + e : p.from
        const to = p.to >= L + t / 2 - 1e-6 ? p.to - e : p.to
        return (
          <mesh key={i} position={[(from + to) / 2, (p.bottom + p.top) / 2, 0]} material={mats} castShadow receiveShadow>
            <boxGeometry args={[to - from, p.top - p.bottom, t]} />
          </mesh>
        )
      })}
      {highlight === 'selected' && <Outline w={wallLengthOf(wall) + wall.thickness} h={wall.height} d={wall.thickness} x={wallLengthOf(wall) / 2} />}
    </group>
  )
}

function OpeningMesh({ o, wall, highlight, pickable }: { o: Opening; wall: Wall; highlight: Highlight; pickable: boolean }) {
  const sel = highlight === 'selected'
  const base = o.color ?? '#f2f2f2'
  const frame = solid(highlight === 'hover' ? '#ffb7a6' : base)
  const glass = solid('#bcd3db', { opacity: 0.45 })
  const leaf = solid(highlight === 'hover' ? '#ffcabd' : o.color ? new THREE.Color(o.color).multiplyScalar(0.94).getStyle() : '#e4e4e4')
  const T = wall.thickness
  const f = 0.05
  const inner = o.kind === 'door' ? 0 : 0
  return (
    <group position={[wall.x1, 0, wall.z1]} rotation={[0, -wallAngle(wall), 0]}>
      <group position={[o.t, o.sill, 0]} userData={pickable ? { pick: { kind: 'opening', id: o.id } } : {}}>
        {sel && <Outline w={o.width} h={o.height} d={T + 0.06} />}
        {/* frame */}
        <mesh position={[-o.width / 2 + f / 2, o.height / 2, inner]} material={frame}><boxGeometry args={[f, o.height, T * 0.7]} /></mesh>
        <mesh position={[o.width / 2 - f / 2, o.height / 2, inner]} material={frame}><boxGeometry args={[f, o.height, T * 0.7]} /></mesh>
        <mesh position={[0, o.height - f / 2, inner]} material={frame}><boxGeometry args={[o.width, f, T * 0.7]} /></mesh>
        {o.kind === 'window' ? (
          <>
            <mesh position={[0, f / 2, 0]} material={frame}><boxGeometry args={[o.width, f, T * 0.7]} /></mesh>
            <mesh position={[0, -0.015, 0]} material={frame} castShadow><boxGeometry args={[o.width + 0.06, 0.03, T + 0.08]} /></mesh>
            <mesh position={[0, o.height / 2, 0]} material={glass}><boxGeometry args={[o.width - 2 * f, o.height - 2 * f, 0.02]} /></mesh>
            <mesh position={[0, o.height / 2, 0]} material={frame}><boxGeometry args={[0.03, o.height - 2 * f, 0.04]} /></mesh>
          </>
        ) : (
          <group position={[(o.flip ? 1 : -1) * (o.width / 2 - f), 0, (o.flip ? -1 : 1) * (T / 2 - 0.02)]} rotation={[0, (o.flip ? -1 : 1) * 0.35, 0]}>
            <mesh position={[(o.flip ? -1 : 1) * (o.width / 2 - f), (o.height - f) / 2, 0]} material={leaf} castShadow>
              <boxGeometry args={[o.width - 2 * f, o.height - f, 0.04]} />
            </mesh>
            <mesh position={[(o.flip ? -1 : 1) * (o.width - 2 * f - 0.08), 1.0, 0.04]} material={solid('#3a3e3e')}>
              <boxGeometry args={[0.12, 0.02, 0.02]} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  )
}

function WallBand({ wall }: { wall: Wall }) {
  const gap = FLOOR_HEIGHT - WALL_HEIGHT
  const L = wallLengthOf(wall)
  return (
    <mesh position={[(wall.x1 + wall.x2) / 2, -gap / 2, (wall.z1 + wall.z2) / 2]} rotation={[0, -wallAngle(wall), 0]} material={solid(wall.color ?? WALLS.out)} userData={{ noPick: true }} castShadow>
      <boxGeometry args={[L + wall.thickness - 0.004, gap, wall.thickness]} />
    </mesh>
  )
}

/** Corners of a stair flight from the floor below, so the floor above gets an opening for it. */
function stairHoles(below: Floor | undefined): Vec2[][] {
  if (!below) return []
  return below.items
    .filter((it) => getCatalog(it.catalogId).model === 'stairs')
    .map((it) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => {
      const [rx, rz] = rotate((a * it.w) / 2, (b * it.d) / 2, it.rotation)
      return [it.x + rx, it.z + rz] as Vec2
    }))
}

function RoomSlab({ room, highlight, pickable, holes = [], lift = 0 }: { room: Room; highlight: Highlight; pickable: boolean; holes?: Vec2[][]; lift?: number }) {
  const geom = useMemo(() => {
    const shape = new THREE.Shape(room.points.map(([x, z]) => new THREE.Vector2(x, -z)))
    // a hole only where the whole flight sits inside this room (a hole crossing the outline would break the slab)
    for (const h of holes) {
      if (!h.every((p) => pointInPolygon(p, room.points))) continue
      shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))))
    }
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    return g
  }, [room.points, holes])
  const mat = highlight === 'selected' ? solid('#ffd9cf') : highlight === 'hover' ? solid('#ffe6df') : solid(room.color)
  return (
    <mesh geometry={geom} position={[0, -0.12 + lift, 0]} material={mat} receiveShadow userData={pickable ? { pick: { kind: 'room', id: room.id }, outline: 'wall' } : { solid: true, outline: 'wall' }} />
  )
}

function Roof({ floor, ghost }: { floor: Floor; ghost: boolean }) {
  const geom = useMemo(() => {
    const b = floorBounds(floor)
    const o = 0.4
    const x0 = b.minX - o, x1 = b.maxX + o, z0 = b.minZ - o, z1 = b.maxZ + o
    const alongX = x1 - x0 >= z1 - z0
    const rise = Math.min(2.2, (alongX ? z1 - z0 : x1 - x0) * 0.35)
    const g = new THREE.BufferGeometry()
    let v: number[]
    if (alongX) {
      const zm = (z0 + z1) / 2
      v = [
        x0, 0, z0, x1, 0, z0, x1, rise, zm, x0, 0, z0, x1, rise, zm, x0, rise, zm,
        x0, 0, z1, x0, rise, zm, x1, rise, zm, x0, 0, z1, x1, rise, zm, x1, 0, z1,
        x0, 0, z0, x0, rise, zm, x0, 0, z1, x1, 0, z0, x1, 0, z1, x1, rise, zm,
      ]
    } else {
      const xm = (x0 + x1) / 2
      v = [
        x0, 0, z0, xm, rise, z0, xm, rise, z1, x0, 0, z0, xm, rise, z1, x0, 0, z1,
        x1, 0, z0, x1, 0, z1, xm, rise, z1, x1, 0, z0, xm, rise, z1, xm, rise, z0,
        x0, 0, z0, x1, 0, z0, xm, rise, z0, x0, 0, z1, xm, rise, z1, x1, 0, z1,
      ]
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    g.computeVertexNormals()
    return g
  }, [floor])
  // while you edit the floor under it, the roof is see-through
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#393e3e', roughness: 0.9, side: THREE.DoubleSide,
        transparent: ghost, opacity: ghost ? 0.14 : 1, depthWrite: !ghost,
      }),
    [ghost],
  )
  return <mesh geometry={geom} material={mat} position={[0, WALL_HEIGHT, 0]} castShadow={!ghost} userData={{ noPick: true }} />
}

function ItemMesh({ item, highlight, pickable }: { item: Item; highlight: Highlight; pickable: boolean }) {
  const c = getCatalog(item.catalogId)
  return (
    <group position={[item.x, 0, item.z]} rotation={[0, -item.rotation, 0]} userData={pickable ? { pick: { kind: 'item', id: item.id } } : { solid: true }}>
      {/* hover and selection fill the object with the same warm tint as a hovered room floor */}
      <ItemModel kind={c.model} w={item.w} d={item.d} h={item.h} color={item.color} highlight={highlight} />
    </group>
  )
}

function FloorGroup({ floor, level, active, below }: { floor: Floor; level: number; active: boolean; below?: Floor }) {
  const holes = useMemo(() => stairHoles(below), [below])
  const selection = useStore((s) => (active ? s.selection : null))
  const hover = useStore((s) => (active ? s.hover : null))
  const roofVisible = useStore((s) => s.roofVisible)
  const b = floorBounds(floor)
  const centre: Vec2 = [b.cx, b.cz]
  const hl = (kind: string, id: string): Highlight =>
    selection?.kind === kind && selection.id === id ? 'selected' : hover?.kind === kind && hover.id === id ? 'hover' : 'none'
  return (
    <group position={[0, level * FLOOR_HEIGHT, 0]}>
      {/* rooms drawn over each other (a bedroom inside a larger room) sit 1.5 mm apart so their floors don't flicker */}
      {floor.rooms.map((r, i) => <RoomSlab key={r.id} room={r} highlight={hl('room', r.id)} pickable={active} holes={holes} lift={i * 0.0015} />)}
      {floor.walls.map((w) => (
        <WallMesh key={w.id} wall={w} openings={floor.openings} centre={centre} highlight={hl('wall', w.id)} pickable={active} />
      ))}
      {/* upper floors: close the gap down to the floor below so storeys read as one facade */}
      {level > 0 && floor.walls.filter((w) => w.thickness >= 0.2).map((w) => <WallBand key={'band' + w.id} wall={w} />)}
      {floor.openings.map((o) => {
        const w = floor.walls.find((x) => x.id === o.wallId)
        return w ? <OpeningMesh key={o.id} o={o} wall={w} highlight={hl('opening', o.id)} pickable={active} /> : null
      })}
      {floor.items.map((it) => <ItemMesh key={it.id} item={it} highlight={hl('item', it.id)} pickable={active} />)}
      {floor.roof && <Roof floor={floor} ghost={active && !roofVisible} />}
    </group>
  )
}

/* ------------------------------------------------------------------ tool previews */

function Previews() {
  const tool = useStore((s) => s.tool)
  const draft = useStore((s) => s.draft)
  const rot = useStore((s) => s.placeRotation)
  const level = useStore((s) => s.floorIndex)
  const floor = useStore((s) => s.doc.floors[s.floorIndex])
  const y = level * FLOOR_HEIGHT
  const cur = draft.cursor

  let content: React.ReactNode = null
  if (tool.type === 'place' && cur) {
    const c = getCatalog(tool.catalogId)
    content = (
      <group position={[cur[0], 0, cur[1]]} rotation={[0, -rot, 0]}>
        <ItemModel kind={c.model} w={c.w} d={c.d} h={c.h} highlight="ghost" />
      </group>
    )
  } else if (tool.type === 'wall') {
    const pts = [...draft.chain, ...(cur ? [cur] : [])]
    content = (
      <>
        {pts.length >= 2 && <Line points={pts.map(([x, z]) => [x, 0.05, z] as [number, number, number])} color="#ff2f00" lineWidth={3} dashed={false} />}
        {cur && (
          <mesh position={[cur[0], 0.05, cur[1]]}>
            <sphereGeometry args={[0.08, 12, 8]} />
            <meshBasicMaterial color="#ff2f00" />
          </mesh>
        )}
      </>
    )
  } else if (tool.type === 'room' && tool.shape && cur) {
    const shape = getRoomShape(tool.shape)
    if (shape) content = <ShapeGhost pts={snapShape(shape, cur, floor.walls)} />
  } else if (tool.type === 'room' && draft.rectStart && cur) {
    const [ax, az] = draft.rectStart
    const w = Math.abs(cur[0] - ax), d = Math.abs(cur[1] - az)
    content = (
      <>
        <mesh position={[(ax + cur[0]) / 2, 0.03, (az + cur[1]) / 2]} material={hatchMaterial}>
          <boxGeometry args={[Math.max(w, 0.01), 0.04, Math.max(d, 0.01)]} />
        </mesh>
      </>
    )
  } else if (tool.type === 'opening' && draft.opening) {
    const w = floor.walls.find((x) => x.id === draft.opening!.wallId)
    if (w) {
      const isDoor = tool.kind === 'door'
      const width = isDoor ? 0.9 : 1.2
      const h = isDoor ? 2.1 : 1.4
      const sill = isDoor ? 0 : 0.9
      content = (
        <group position={[w.x1, 0, w.z1]} rotation={[0, -wallAngle(w), 0]}>
          <mesh position={[draft.opening.t, sill + h / 2, 0]} material={hatchMaterial}>
            <boxGeometry args={[width, h, w.thickness + 0.06]} />
          </mesh>
        </group>
      )
    }
  }
  return (
    <group position={[0, y, 0]} userData={{ noPick: true }}>
      {content}
    </group>
  )
}


/* ------------------------------------------------------------------ DOM labels projected from 3D */

interface Anchor {
  key: string
  p: [number, number, number]
  node: React.ReactNode
  center?: boolean
  /** hide unless this outward normal faces the camera */
  facing?: [number, number]
}

function useAnchors(): Anchor[] {
  const floor = useStore((s) => s.doc.floors[s.floorIndex])
  const level = useStore((s) => s.floorIndex)
  const selection = useStore((s) => s.selection)
  const hover = useStore((s) => s.hover)
  const tool = useStore((s) => s.tool)
  const draft = useStore((s) => s.draft)
  const hoverPoint = useStore((s) => s.hoverPoint)
  const y0 = level * FLOOR_HEIGHT
  const out: Anchor[] = []
  if (tool.type === 'select' && hover?.kind === 'item' && hover.id !== selection?.id) {
    const it = findEntity(floor, hover) as Item | null
    // anchor on the surface the cursor actually touched, so the leader line meets the object
    if (it) out.push({ key: 'callout', p: hoverPoint ?? [it.x, y0 + it.h / 2, it.z], node: <Callout item={it} /> })
  }
  const cur = draft.cursor
  if (tool.type === 'wall' && cur && draft.chain.length) {
    const last = draft.chain[draft.chain.length - 1]
    out.push({
      key: 'wall-len',
      center: true,
      p: [(cur[0] + last[0]) / 2, y0 + 0.3, (cur[1] + last[1]) / 2],
      node: <span className="rounded-md bg-brand px-1.5 py-0.5 text-xs font-semibold text-white">{fmtM(Math.hypot(cur[0] - last[0], cur[1] - last[1]))} m</span>,
    })
  }
  if (tool.type === 'room' && cur && draft.rectStart) {
    const [ax, az] = draft.rectStart
    const w = Math.abs(cur[0] - ax), d = Math.abs(cur[1] - az)
    out.push({
      key: 'room-size',
      center: true,
      p: [(ax + cur[0]) / 2, y0 + 0.3, (az + cur[1]) / 2],
      node: (
        <span className="whitespace-nowrap rounded-md bg-brand px-1.5 py-0.5 text-xs font-semibold text-white">
          {fmtM(w)} × {fmtM(d)} m · {polygonArea([[0, 0], [w, 0], [w, d], [0, d]]).toFixed(1)} m²
        </span>
      ),
    })
  }
  return out
}

function ShapeGhost({ pts }: { pts: Vec2[] }) {
  const geo = useMemo(() => {
    const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    return g
  }, [pts.map((p) => p.join()).join()])
  return <mesh geometry={geo} position={[0, 0.01, 0]} material={hatchMaterial} />
}

function LabelOverlay({ active }: { active: boolean }) {
  const anchors = useAnchors()
  const list = useRef(anchors)
  list.current = anchors
  const refs = useRef(new Map<string, HTMLDivElement>())
  useEffect(() => {
    if (!active) return
    let raf = 0
    const tick = () => {
      const b = bridge3d.current
      if (b)
        for (const a of list.current) {
          const el = refs.current.get(a.key)
          if (!el) continue
          const [x, y, vis] = b.project(...a.p)
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)${a.center ? ' translate(-50%, -50%)' : ''}`
          el.style.visibility = vis ? 'visible' : 'hidden'
        }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [active])
  return (
    <div className="pointer-events-none absolute inset-0 select-none overflow-hidden">
      {anchors.map((a) => (
        <div
          key={a.key}
          ref={(el) => {
            if (el) refs.current.set(a.key, el)
            else refs.current.delete(a.key)
          }}
          className={a.key === 'callout' ? 'absolute left-0 top-0 z-10' : 'absolute left-0 top-0'}
          style={{ visibility: 'hidden' }}
        >
          {a.node}
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ view */

export function SceneView({ active = true }: { active?: boolean }) {
  const floors = useStore((s) => s.doc.floors)
  const floorIndex = useStore((s) => s.floorIndex)
  const tool = useStore((s) => s.tool)
  const drawStyle = useStore((s) => s.drawStyle)
  // palettes are read while the models render; FloorGroups are keyed by style so they rebuild with them
  setPaletteStyle(drawStyle)
  setWallStyle(drawStyle)
  const wrap = useRef<HTMLDivElement>(null)
  const controlsRef = useRef<{ enabled: boolean } | null>(null)
  const down = useRef<{ x: number; y: number; captured: boolean } | null>(null)

  const info = (e: React.PointerEvent | React.MouseEvent, withPick = true): PointerInfo | null => {
    const b = bridge3d.current
    if (!b) return null
    const pt = b.toWorld(e.clientX, e.clientY)
    if (!pt) return null
    return { pt, pick: withPick ? b.pick(e.clientX, e.clientY) : null, button: e.button, shift: e.shiftKey, alt: e.altKey }
  }

  const cursor =
    tool.type === 'select' ? 'default' : tool.type === 'place' ? 'copy' : 'crosshair'

  return (
    <div
      ref={wrap}
      className="absolute inset-0"
      style={{ cursor }}
      onPointerDownCapture={(e) => {
        const i = info(e)
        let captured = false
        if (i) captured = pointerDown(i)
        down.current = { x: e.clientX, y: e.clientY, captured }
        if (captured) {
          // the object may move: drop the hover so the callout re-anchors afterwards
          useStore.getState().setHover(null)
          useStore.getState().setHoverPoint(null)
        }
        if (captured && controlsRef.current) {
          controlsRef.current.enabled = false
          wrap.current?.setPointerCapture(e.pointerId)
        }
      }}
      onPointerMove={(e) => {
        const dragging = down.current?.captured
        const orbiting = down.current && !dragging
        if (orbiting) return
        const before = useStore.getState().hover
        const i = info(e, !dragging)
        if (i) pointerMove(i)
        const after = useStore.getState().hover
        if (after?.id !== before?.id) useStore.getState().setHoverPoint(after?.kind === 'item' ? (bridge3d.current?.lastHit ?? null) : null)
      }}
      onPointerUp={(e) => {
        const d = down.current
        down.current = null
        const click = !!d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5
        const i = info(e)
        if (i) pointerUp(i, click)
        if (controlsRef.current) controlsRef.current.enabled = true
        if (wrap.current?.hasPointerCapture(e.pointerId)) wrap.current.releasePointerCapture(e.pointerId)
      }}
      onPointerLeave={() => useStore.getState().setHover(null)}
      onContextMenu={(e) => {
        e.preventDefault()
        if (useStore.getState().tool.type === 'wall') finishTool()
      }}
      onDoubleClick={() => {
        if (useStore.getState().tool.type === 'wall') finishTool()
      }}
    >
      <Canvas shadows frameloop={active ? 'always' : 'never'} dpr={[1, 2]} gl={{ preserveDrawingBuffer: true, antialias: true }}>
        <color attach="background" args={[RENDER.bg ?? '#e7e7e7']} />
        <OrthographicCamera makeDefault position={[18, 18, 18]} zoom={60} near={-200} far={400} />
        <OrbitControls
          ref={controlsRef as never}
          makeDefault
          enableDamping={false}
          maxPolarAngle={Math.PI / 2.4}
          minZoom={12}
          maxZoom={400}
          mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
        />
        <CameraRig />
        <TrackpadPan />
        <PickerBridge />
        <StyleRig drawing={drawStyle} />
        {drawStyle ? (
          // three flat tones: tops in full colour, left faces ~95 %, right faces ~90 %
          // (three.js divides diffuse light by π, hence the π-sized intensities)
          <ambientLight intensity={0.82 * Math.PI} />
        ) : (
          <>
            <ambientLight intensity={1.6} />
            <hemisphereLight args={['#ffffff', '#d8d8d8', 0.6]} />
          </>
        )}
        <directionalLight
          position={drawStyle ? [2, 4.5, 3] : [8, 16, 10]}
          intensity={drawStyle ? 0.234 * Math.PI : 1.5}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-20}
          shadow-camera-right={20}
          shadow-camera-top={20}
          shadow-camera-bottom={-20}
          shadow-bias={-0.0004}
        />
        {!RENDER.bare && <Grid
          position={[0, -0.125, 0]}
          infiniteGrid
          cellSize={0.5}
          sectionSize={2.5}
          cellThickness={0.7}
          sectionThickness={1.1}
          cellColor="#f0b2a3"
          sectionColor="#ff7f61"
          fadeDistance={90}
          fadeStrength={1.2}
          userData={{ noPick: true }}
        />}
        {!RENDER.bare && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.124, 0]} receiveShadow userData={{ noPick: true }}>
            <planeGeometry args={[400, 400]} />
            <shadowMaterial opacity={0.07} />
          </mesh>
        )}
        {floors.map((f, i) => (i <= floorIndex ? <FloorGroup key={f.id + (drawStyle ? 'd' : 's')} floor={f} level={i} active={i === floorIndex} below={floors[i - 1]} /> : null))}
        <Previews />
        <GeoEdges />
        <Outlines />
      </Canvas>
      <LabelOverlay active={active} />
    </div>
  )
}
