import * as THREE from 'three'

export type Role = 'body' | 'light' | 'dark' | 'wood' | 'metal' | 'glass' | 'green' | 'fabric' | 'soil'

const PALETTE_SHADED: Record<Role, string> = {
  body: '#8e9292',
  light: '#f6f6f6',
  dark: '#3a3e3e',
  wood: '#c8bfb3',
  metal: '#a9aeae',
  glass: '#cfe0e6',
  green: '#86a07c',
  fabric: '#dcdcdc',
  soil: '#5b4f45',
}

/** Drawing style: architectural axonometry — near-white bodies, birch wood, black accents. */
const PALETTE_DRAWING: Record<Role, string> = {
  body: '#ecebe8',
  light: '#ffffff',
  dark: '#4a4e4e',
  wood: '#e6d6bf',
  metal: '#d6d9d9',
  glass: '#eaf2f4',
  green: '#b4c4a9',
  fabric: '#f5f4f2',
  soil: '#6b5e52',
}

/** Live palette; models read it while rendering, so switching style and remounting recolours everything. */
export const PALETTE: Record<Role, string> = { ...PALETTE_DRAWING }

export function setPaletteStyle(drawing: boolean) {
  Object.assign(PALETTE, drawing ? PALETTE_DRAWING : PALETTE_SHADED)
}

const cache = new Map<string, THREE.Material>()

export function solid(color: string, opts: { transparent?: boolean; opacity?: number } = {}) {
  const key = `${color}|${opts.opacity ?? 1}`
  let m = cache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.82,
      metalness: 0,
      transparent: opts.transparent ?? (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
    })
    cache.set(key, m)
  }
  return m
}

/** Red diagonal hatch in world space — the "selected" look from the Figma frame. */
export const hatchMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uA: { value: new THREE.Color('#ff2f00') },
    uB: { value: new THREE.Color('#ffd9cf') },
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    varying vec3 vNormal;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uA;
    uniform vec3 uB;
    varying vec3 vWorld;
    varying vec3 vNormal;
    void main() {
      float s = fract((vWorld.x + vWorld.y * 0.7 + vWorld.z) * 9.0);
      vec3 c = s < 0.32 ? uA : uB;
      float light = 0.72 + 0.28 * max(dot(normalize(vNormal), normalize(vec3(0.4, 1.0, 0.6))), 0.0);
      gl_FragColor = vec4(c * light, 1.0);
    }
  `,
})

export const ghostMaterial = new THREE.MeshBasicMaterial({
  color: '#ff2f00',
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
})

/** Flat warm tint for a hovered or selected object — the same fill the room floors use. */
export const tintMaterial = (state: 'hover' | 'selected') => {
  const key = `tint|${state}`
  let m = cache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: state === 'selected' ? '#ffd9cf' : '#ffe6df', roughness: 0.9 })
    m.userData.red = true
    cache.set(key, m)
  }
  return m
}

export const hoverMaterialFor = (color: string) => {
  const key = `hover|${color}`
  let m = cache.get(key)
  if (!m) {
    const c = new THREE.Color(color).lerp(new THREE.Color('#ff2f00'), 0.18)
    m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, emissive: '#ff2f00', emissiveIntensity: 0.06 })
    m.userData.red = true
    cache.set(key, m)
  }
  return m
}
