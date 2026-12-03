import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { hatchMaterial } from './materials'

/**
 * Crisp, antialiased outlines drawn as real geometry: every hard edge (folds over ~28°) of every
 * flat-sided mesh becomes a thin screen-space line. Being geometry, they are smoothed by the
 * canvas' MSAA and never stair-step the way image-based edge detection does.
 * Round things (cylinders, spheres) keep their silhouette from the image pass in outlines.tsx.
 */

const SMOOTH = new Set(['CylinderGeometry', 'SphereGeometry', 'LatheGeometry', 'TorusGeometry', 'CapsuleGeometry', 'IcosahedronGeometry', 'DodecahedronGeometry'])
export const isSmoothGeometry = (g: THREE.BufferGeometry | undefined) => !!g && SMOOTH.has(g.type)

const cache = new WeakMap<THREE.BufferGeometry, LineSegmentsGeometry>()
function edgesOf(g: THREE.BufferGeometry) {
  let e = cache.get(g)
  if (!e) {
    const eg = new THREE.EdgesGeometry(g, 28)
    e = new LineSegmentsGeometry().fromEdgesGeometry(eg)
    eg.dispose()
    cache.set(g, e)
  }
  return e
}

const lineMat = (color: string, opacity: number) =>
  new LineMaterial({ color: new THREE.Color(color).getHex(), linewidth: 1, transparent: opacity < 1, opacity, worldUnits: false })

const MATS = {
  line: lineMat('#6f7474', 0.9),
  wall: lineMat('#393e3e', 1),
  red: lineMat('#ff2f00', 1),
}
const noRaycast = () => {}

/** True for meshes that should carry geometric edges. */
function wantsEdges(m: THREE.Mesh) {
  if (m.userData.noPick || m.userData.noOutline || m.userData.isEdge) return false
  if (isSmoothGeometry(m.geometry)) return false
  const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined
  if (!mat) return false
  if (mat === hatchMaterial) return true
  const plain = (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial || (mat as THREE.MeshLambertMaterial).isMeshLambertMaterial
  return plain && !(mat.transparent && mat.opacity < 0.99)
}

export function GeoEdges() {
  const { scene, camera, gl } = useThree()
  const size = new THREE.Vector2()

  useFrame(() => {
    gl.getDrawingBufferSize(size)
    const dpr = gl.getPixelRatio()
    const zoom = (camera as THREE.OrthographicCamera).zoom ?? 60
    // hairlines that get thinner as you zoom out, so a whole house seen from afar stays light
    const k = Math.min(1.15, Math.max(0.6, Math.sqrt(zoom / 60)))
    MATS.line.linewidth = Math.max(1, 0.5 * k * dpr)
    MATS.wall.linewidth = Math.max(1, 0.7 * k * dpr)
    MATS.red.linewidth = Math.max(1, 0.8 * k * dpr)
    for (const m of Object.values(MATS)) m.resolution.set(size.x, size.y)

    const meshes: THREE.Mesh[] = []
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && !(m as unknown as LineSegments2).isLineSegments2) meshes.push(m)
    })
    for (const m of meshes) {
      let edge = m.children.find((c) => c.userData.isEdge) as LineSegments2 | undefined
      if (!wantsEdges(m)) {
        if (edge) edge.visible = false
        continue
      }
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material
      // faces step back a hair so the lines lying exactly on their edges always win the depth test
      for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
        if (!x.polygonOffset) {
          x.polygonOffset = true
          x.polygonOffsetFactor = 1
          x.polygonOffsetUnits = 1
          x.needsUpdate = true
        }
      }
      const kind = mat === hatchMaterial || mat.userData?.red ? 'red' : m.userData.outline === 'wall' || m.parent?.userData.outline === 'wall' ? 'wall' : 'line'
      if (!edge) {
        edge = new LineSegments2(edgesOf(m.geometry), MATS[kind])
        edge.userData = { isEdge: true, noPick: true, noOutline: true, src: m.geometry }
        edge.raycast = noRaycast
        edge.frustumCulled = false
        m.add(edge)
      } else if (edge.userData.src !== m.geometry) {
        edge.geometry = edgesOf(m.geometry)
        edge.userData.src = m.geometry
      }
      edge.material = MATS[kind]
      edge.visible = true
    }
  }, 0.5)

  return null
}
