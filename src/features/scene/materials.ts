import * as THREE from 'three'

export type Role = 'body' | 'light' | 'dark' | 'wood' | 'metal' | 'glass' | 'green' | 'fabric' | 'soil'

export const PALETTE: Record<Role, string> = {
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
