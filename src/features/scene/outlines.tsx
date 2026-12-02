import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { hatchMaterial } from './materials'

/**
 * Architectural line drawing on top of the shaded scene: a thin #393E3E line on every silhouette
 * and hard edge (from a depth + normal pass), thicker on walls and floor slabs, red on the
 * selected object. Curved things get only their silhouette, never their triangles.
 */

// alpha in the normal pass tags what kind of surface a pixel is
const KIND = { line: 0.4, wall: 0.7, red: 1.0 }

const normalMat = (kind: number) =>
  new THREE.ShaderMaterial({
    uniforms: { uKind: { value: kind } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      void main() {
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uKind;
      varying vec3 vN;
      void main() {
        vec3 n = normalize(gl_FrontFacing ? vN : -vN);
        gl_FragColor = vec4(n * 0.5 + 0.5, uKind);
      }`,
    side: THREE.DoubleSide,
  })

const edgeMat = new THREE.ShaderMaterial({
  uniforms: {
    tN: { value: null },
    tD: { value: null },
    uTexel: { value: new THREE.Vector2() },
    uStep: { value: 1 },
    uRange: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tN;
    uniform sampler2D tD;
    uniform vec2 uTexel;
    uniform float uStep;
    uniform float uRange;
    varying vec2 vUv;

    float edgeAt(vec2 uv, vec2 off, out float kind) {
      vec4 a = texture2D(tN, uv);
      vec4 b = texture2D(tN, uv + off);
      float da = texture2D(tD, uv).x * uRange;
      float db = texture2D(tD, uv + off).x * uRange;
      kind = max(a.a, b.a);
      if (a.a < 0.1 && b.a < 0.1) return 0.0;                 // background on both sides
      if ((a.a < 0.1) != (b.a < 0.1)) return 1.0;             // silhouette against the sky/ground
      vec3 na = a.rgb * 2.0 - 1.0, nb = b.rgb * 2.0 - 1.0;
      float crease = dot(na, nb) < 0.85 ? 1.0 : 0.0;          // a fold of more than ~30°
      // a jump in depth bigger than the surface's own slope would explain: one thing in front of another
      float slope = 1.0 - abs(na.z);
      float gap = abs(da - db) > (0.06 + slope * 0.25) ? 1.0 : 0.0;
      return max(crease, gap);
    }

    void main() {
      float k1, k2, k3, k4;
      vec2 o = uTexel * uStep;
      float e = max(max(edgeAt(vUv, vec2(o.x, 0.0), k1), edgeAt(vUv, vec2(0.0, o.y), k2)),
                    max(edgeAt(vUv, vec2(-o.x, 0.0), k3), edgeAt(vUv, vec2(0.0, -o.y), k4)) * 0.0);
      float kind = max(max(k1, k2), max(k3, k4));
      // walls and slabs: one more pixel outwards for a heavier line
      if (e < 0.5 && kind > 0.55 && kind < 0.85) {
        float k5, k6;
        e = max(edgeAt(vUv - vec2(o.x, 0.0), vec2(o.x, 0.0), k5), edgeAt(vUv - vec2(0.0, o.y), vec2(0.0, o.y), k6));
        if (max(k5, k6) < 0.55 || max(k5, k6) > 0.85) e = 0.0;
      }
      if (e < 0.5) discard;
      vec3 c = kind > 0.9 ? vec3(1.0, 0.184, 0.0) : vec3(0.224, 0.243, 0.243);
      gl_FragColor = vec4(c, kind > 0.55 ? 1.0 : 0.85);
    }`,
  transparent: true,
  depthTest: false,
  depthWrite: false,
})

const OUTLINE_SKIP = (o: THREE.Object3D) => o.userData.noOutline === true

export function Outlines() {
  const { gl, scene, camera, size } = useThree()
  const mats = useMemo(() => ({ line: normalMat(KIND.line), wall: normalMat(KIND.wall), red: normalMat(KIND.red) }), [])
  const target = useMemo(() => {
    const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    t.depthTexture = new THREE.DepthTexture(1, 1)
    t.depthTexture.type = THREE.FloatType
    return t
  }, [])
  const quad = useMemo(() => {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), edgeMat)
    q.frustumCulled = false
    const s = new THREE.Scene()
    s.add(q)
    return s
  }, [])
  const orthoCam = useMemo(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), [])

  useEffect(() => {
    const dpr = gl.getPixelRatio()
    const w = Math.max(1, Math.floor(size.width * dpr)), h = Math.max(1, Math.floor(size.height * dpr))
    target.setSize(w, h)
    edgeMat.uniforms.uTexel.value.set(1 / w, 1 / h)
    edgeMat.uniforms.uStep.value = Math.max(1, Math.round(dpr * 0.75))
  }, [gl, size, target])
  useEffect(() => () => { target.dispose(); Object.values(mats).forEach((m) => m.dispose()) }, [target, mats])

  useFrame(() => {
    // 1. the normal, shaded picture
    gl.autoClear = true
    gl.render(scene, camera)

    // 2. normals + depth, with each mesh tagged by kind; helpers, grid, labels and ghosts left out
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
    const hidden: THREE.Object3D[] = []
    scene.traverse((o) => {
      if (!o.visible) return
      if (OUTLINE_SKIP(o)) { hidden.push(o); o.visible = false; return }
      if ((o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite) { hidden.push(o); o.visible = false; return }
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const mat = Array.isArray(m.material) ? m.material[0] : m.material
      const isHatch = mat === hatchMaterial
      const plain = mat && ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial || (mat as THREE.MeshLambertMaterial).isMeshLambertMaterial)
      if (!isHatch && (!plain || (mat.transparent && mat.opacity < 0.99) || !mat.depthWrite)) { hidden.push(o); o.visible = false; return }
      swapped.push([m, m.material])
      const kind = isHatch || mat.userData?.red ? 'red' : m.userData.outline === 'wall' || o.parent?.userData.outline === 'wall' ? 'wall' : 'line'
      m.material = mats[kind]
    })
    const bg = scene.background
    scene.background = null
    const prevColor = gl.getClearColor(new THREE.Color()), prevAlpha = gl.getClearAlpha()
    gl.setRenderTarget(target)
    gl.setClearColor(0x000000, 0)
    gl.clear()
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    gl.setClearColor(prevColor, prevAlpha)
    scene.background = bg
    for (const [m, mat] of swapped) m.material = mat
    for (const o of hidden) o.visible = true

    // 3. lines on top
    const cam = camera as THREE.OrthographicCamera
    edgeMat.uniforms.tN.value = target.texture
    edgeMat.uniforms.tD.value = target.depthTexture
    // orthographic depth is linear: scale it to metres, then to the zoom so thresholds stay in screen terms
    edgeMat.uniforms.uRange.value = (cam.far - cam.near) * (cam.zoom ?? 1) / 40
    gl.autoClear = false
    gl.render(quad, orthoCam)
    gl.autoClear = true
  }, 1)

  return null
}
