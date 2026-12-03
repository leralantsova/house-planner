import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { isSmoothGeometry } from './edges'
import { hatchMaterial } from './materials'

/**
 * Architectural line drawing on top of the shaded scene: a thin #393E3E line on every silhouette
 * and hard edge (from a depth + normal pass), thicker on walls and floor slabs, red on the
 * selected object. Curved things get only their silhouette, never their triangles.
 */

// alpha in the normal pass tags what kind of surface a pixel is
// occ: flat-sided mesh — its lines come from edges.tsx; here it only hides what is behind it
const KIND = { occ: 0.2, line: 0.4, wall: 0.7, red: 1.0 }

const normalMat = (kind: number) =>
  new THREE.ShaderMaterial({
    uniforms: { uKind: { value: kind } },
    vertexShader: /* glsl */ `
      #include <clipping_planes_pars_vertex>
      varying vec3 vN;
      void main() {
        vN = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #include <clipping_planes_vertex>
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: /* glsl */ `
      #include <clipping_planes_pars_fragment>
      uniform float uKind;
      varying vec3 vN;
      void main() {
        #include <clipping_planes_fragment>
        vec3 n = normalize(gl_FrontFacing ? vN : -vN);
        gl_FragColor = vec4(n * 0.5 + 0.5, uKind);
      }`,
    side: THREE.DoubleSide,
    clipping: true,
  })

const edgeMat = new THREE.ShaderMaterial({
  uniforms: {
    tN: { value: null },
    tD: { value: null },
    uTexel: { value: new THREE.Vector2() },
    uStep: { value: 1 },
    uWall: { value: 1 },
    uRange: { value: 1 },
    uOut: { value: new THREE.Vector2() },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tN;
    uniform sampler2D tD;
    uniform vec2 uTexel;
    uniform float uStep;
    uniform float uWall;
    uniform float uRange;
    varying vec2 vUv;

    float edgeAt(vec2 uv, vec2 off, out float kind) {
      vec4 a = texture2D(tN, uv);
      vec4 b = texture2D(tN, uv + off);
      float da = texture2D(tD, uv).x * uRange;
      float db = texture2D(tD, uv + off).x * uRange;
      kind = max(a.a, b.a);
      if (a.a < 0.3 && b.a < 0.3) return 0.0;                 // background / flat-sided meshes only: their lines are geometry
      if ((a.a < 0.1) != (b.a < 0.1)) return 1.0;             // silhouette against the sky/ground
      vec3 na = a.rgb * 2.0 - 1.0, nb = b.rgb * 2.0 - 1.0;
      float crease = dot(na, nb) < 0.85 ? 1.0 : 0.0;          // a fold of more than ~30°
      // a jump in depth bigger than the surface's own slope would explain: one thing in front of another
      float slope = 1.0 - abs(na.z);
      float gap = abs(da - db) > (0.06 + slope * 0.25) ? 1.0 : 0.0;
      return max(crease, gap);
    }

    // one output pixel = 2×2 samples of a supersampled pass, averaged: smooth, not stair-stepped lines
    float lineAt(vec2 uv, out float kind) {
      vec2 o = uTexel * uStep;
      float k1, k2;
      float e = max(edgeAt(uv, vec2(o.x, 0.0), k1), edgeAt(uv, vec2(0.0, o.y), k2));
      kind = e > 0.5 ? max(k1, k2) : 0.0;
      // walls and slabs: one more step outwards for a heavier line
      if (e < 0.5 && uWall > 0.5) {
        float k3, k4;
        vec2 ow = uTexel * uWall;
        float w = max(edgeAt(uv - vec2(ow.x, 0.0), vec2(o.x, 0.0), k3), edgeAt(uv - vec2(0.0, ow.y), vec2(0.0, o.y), k4));
        float kk = max(k3, k4);
        if (w > 0.5 && kk > 0.55 && kk < 0.85) { e = 1.0; kind = kk; }
      }
      return e;
    }

    uniform vec2 uOut;
    void main() {
      float cov = 0.0, kind = 0.0, red = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 sub = vec2(float(i - (i / 2) * 2), float(i / 2)) - 0.5;
        float k;
        float e = lineAt(vUv + sub * uOut * 0.5, k);
        cov += e * 0.25;
        kind = max(kind, k);
        red = max(red, k > 0.9 ? e : 0.0);
      }
      if (cov < 0.01) discard;
      vec3 c = red > 0.5 ? vec3(1.0, 0.184, 0.0) : vec3(0.224, 0.243, 0.243);
      float a = kind > 0.55 ? 0.95 : 0.8;
      gl_FragColor = vec4(c, a * smoothstep(0.0, 1.0, cov));
    }`,
  transparent: true,
  depthTest: false,
  depthWrite: false,
})

const OUTLINE_SKIP = (o: THREE.Object3D) => o.userData.noOutline === true

export function Outlines() {
  const { gl, scene, camera, size } = useThree()
  const mats = useMemo(() => ({ occ: normalMat(KIND.occ), line: normalMat(KIND.line), wall: normalMat(KIND.wall), red: normalMat(KIND.red) }), [])
  const target = useMemo(() => {
    const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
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
  const texPerCss = useRef(2)

  useEffect(() => {
    const dpr = gl.getPixelRatio()
    const ow = Math.max(1, Math.floor(size.width * dpr)), oh = Math.max(1, Math.floor(size.height * dpr))
    // render the line pass at 2× (capped so huge screens stay fast), then average down
    // ?render (offline video capture on a CPU renderer): no supersampling, the capture is already at 2× pixel ratio
    const ss = /[?&]render/.test(location.search) ? 1 : Math.min(2, Math.sqrt(16e6 / (ow * oh)))
    const w = Math.round(ow * ss), h = Math.round(oh * ss)
    target.setSize(w, h)
    edgeMat.uniforms.uTexel.value.set(1 / w, 1 / h)
    edgeMat.uniforms.uOut.value.set(1 / ow, 1 / oh)
    texPerCss.current = ss * dpr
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
      const kind = !isSmoothGeometry(m.geometry) ? 'occ' : isHatch || mat.userData?.red ? 'red' : 'line'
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
    // hairlines: ~0.5 CSS px on furniture, ~0.9 on walls and slabs; thinner still when zoomed out,
    // so a whole house seen from afar doesn't turn into a heavy outline
    const k = Math.min(1.15, Math.max(0.55, Math.sqrt((cam.zoom ?? 60) / 60)))
    edgeMat.uniforms.uStep.value = Math.max(1, Math.round(texPerCss.current * 0.5 * k))
    edgeMat.uniforms.uWall.value = 0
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
