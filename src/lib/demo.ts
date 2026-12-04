import { useStore } from './store'

/**
 * Self-playing demo for screen recordings, opened by URL:
 *   ?demo=sofa   one-bedroom flat in 3D → push in on the sofa → hover → click → panel glides in
 *   ?demo=build  the one-bedroom flat, finished, in the normal 3D interface — nothing plays
 *   ?demo=spin   the same flat, section cut on white, no interface, turning slowly around its centre
 * (spin needs ?demo=spin&bare&bg=ffffff&cut=1.3 — the link we share includes those)
 * Press Space to replay. Nothing here runs in a normal session.
 */

type V3 = { x: number; y: number; z: number; clone(): V3; sub(v: V3): V3; add(v: V3): V3; copy(v: V3): V3; lerp(v: V3, t: number): V3; set(x: number, y: number, z: number): V3; project(c: unknown): V3 }
type Three = { camera: { position: V3; zoom: number; updateProjectionMatrix(): void; lookAt(v: V3): void }; controls: { target: V3; update(): void } }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const frame = () => new Promise(requestAnimationFrame)
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5)
async function tween(ms: number, fn: (e: number) => void, e: (t: number) => number = ease) {
  const t0 = performance.now()
  for (;;) {
    const t = Math.min(1, (performance.now() - t0) / ms)
    fn(e(t))
    if (t >= 1) break
    await frame()
  }
}

function buildFlat() {
  const S = useStore.getState()
  S.createProject('blank')
  const s = useStore.getState()
  s.addRoomPolygon([[0, 0], [8, 0], [8, 5], [0, 5]], 'Living & kitchen')
  s.addRoomPolygon([[4.8, 0], [8, 0], [8, 3], [4.8, 3]], 'Bedroom')
  const walls = () => useStore.getState().doc.floors[0].walls
  const near = (x: number, z: number) => {
    let best: { id: string; t: number; d: number } | null = null
    for (const w of walls()) {
      const L = Math.hypot(w.x2 - w.x1, w.z2 - w.z1)
      const t = ((x - w.x1) * (w.x2 - w.x1) + (z - w.z1) * (w.z2 - w.z1)) / L
      const d = Math.abs((x - w.x1) * (w.z2 - w.z1) - (z - w.z1) * (w.x2 - w.x1)) / L
      if (t < 0 || t > L) continue
      if (!best || d < best.d) best = { id: w.id, t, d }
    }
    return best
  }
  for (const [k, x, z] of [['window', 2.4, 0], ['window', 6.6, 0], ['window', 6, 5], ['window', 1.7, 5], ['door', 0, 4.0], ['door', 6.4, 3]] as const) {
    const h = near(x, z)
    if (h) useStore.getState().addOpening(k, h.id, h.t)
  }
  const items: [string, number, number, number][] = [
    ['double-bed', 6.6, 1.16, 0], ['nightstand', 7.65, 0.35, 0], ['nightstand', 5.55, 0.35, 0], ['wardrobe', 5.18, 2.0, -90],
    ['rug', 1.75, 2.6, 90], ['sofa', 0.62, 2.6, -90], ['coffee-table', 1.75, 2.6, 90], ['armchair', 2.95, 2.4, 90],
    ['bookshelf', 0.8, 0.31, 0], ['side-table', 0.45, 1.1, 0], ['house-plant', 4.35, 0.4, 0],
    ['dining-table', 3.8, 3.95, 0], ['dining-chair', 3.4, 3.25, 0], ['dining-chair', 4.2, 3.25, 0], ['dining-chair', 3.4, 4.6, 180], ['dining-chair', 4.2, 4.6, 180],
    ['kitchen-cabinet', 5.6, 4.57, 180], ['kitchen-sink', 6.3, 4.57, 180], ['stove', 7.0, 4.57, 180], ['fridge', 7.57, 4.55, 180],
  ]
  for (const [id, x, z, r] of items) useStore.getState().addItem(id, [x, z], (r * Math.PI) / 180)
  useStore.getState().select(null)
  useStore.getState().setView('3d')
}

function cursor() {
  document.getElementById('demo-cursor')?.remove()
  const el = document.createElement('div')
  el.id = 'demo-cursor'
  el.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform;opacity:0'
  el.innerHTML = '<svg width="26" height="30" viewBox="0 0 26 30" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.28))"><path d="M3 2 L3 24 L9 18.5 L13 27.5 L17 25.8 L13 17 L21 17 Z" fill="#111" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>'
  document.body.appendChild(el)
  let x = innerWidth * 0.82, y = innerHeight * 0.8, s = 1
  const place = () => (el.style.transform = `translate(${x - 3}px, ${y - 2}px) scale(${s})`)
  place()
  return {
    show: () => tween(300, (e) => (el.style.opacity = String(e))),
    moveTo: (tx: number, ty: number, ms = 700, onStep?: (x: number, y: number) => void) => {
      const x0 = x, y0 = y
      return tween(ms, (e) => { x = x0 + (tx - x0) * e; y = y0 + (ty - y0) * e; place(); onStep?.(x, y) })
    },
    jump: (tx: number, ty: number) => { x = tx; y = ty; place() },
    press: async () => {
      const r = document.createElement('div')
      r.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:0;height:0;border-radius:50%;background:rgba(57,62,62,.16);z-index:2147483646;pointer-events:none;transform:translate(-50%,-50%)`
      document.body.appendChild(r)
      tween(420, (e) => { const d = 10 + 34 * e; r.style.width = r.style.height = d + 'px'; r.style.opacity = String(1 - e) }, (t) => 1 - Math.pow(1 - t, 3)).then(() => r.remove())
      await tween(110, (e) => { s = 1 - 0.12 * e; place() })
      await tween(140, (e) => { s = 0.88 + 0.12 * e; place() })
    },
    remove: () => el.remove(),
  }
}

const three = () => (window as unknown as { __three?: Three }).__three

async function waitThree() {
  for (let i = 0; i < 200 && !three()?.controls; i++) await sleep(50)
  await sleep(600)
  return three()!
}

async function sofaScene() {
  const S = useStore.getState()
  S.camera('reset')
  await sleep(500)
  const { camera, controls } = await waitThree()
  // the same angle as the reel: mirrored default view, sofa side facing us
  const off = camera.position.clone().sub(controls.target)
  camera.position.set(controls.target.x - off.x, camera.position.y, controls.target.z + off.z)
  camera.lookAt(controls.target); controls.update()
  const startT = controls.target.clone(), startP = camera.position.clone(), startZ = camera.zoom
  const it = useStore.getState().doc.floors[0].items.find((i) => i.catalogId === 'sofa')!
  const run = async () => {
    useStore.getState().select(null); useStore.getState().setHover(null)
    controls.target.copy(startT); camera.position.copy(startP); camera.zoom = startZ
    camera.updateProjectionMatrix(); camera.lookAt(controls.target); controls.update()
    const c = cursor()
    await sleep(2500)
    const t0 = controls.target.clone(), p0 = camera.position.clone(), z0 = camera.zoom
    const T = t0.clone(); T.set(it.x, 0.4, it.z)
    await tween(2600, (e) => {
      const t = t0.clone().lerp(T, e)
      camera.position.copy(p0.clone().add(t.clone().sub(t0)))
      controls.target.copy(t)
      camera.zoom = z0 + (z0 * 2.6 - z0) * e
      camera.updateProjectionMatrix(); camera.lookAt(t); controls.update()
    })
    await sleep(300)
    const P = T.clone(); P.set(it.x, 0.55, it.z)
    const p = P.project(camera)
    const sx = (p.x * 0.5 + 0.5) * innerWidth, sy = (-p.y * 0.5 + 0.5) * innerHeight
    // the sofa's outline on screen: hover lights up the moment the cursor crosses into it
    const corners: [number, number][] = []
    const cs = Math.cos(it.rotation), sn = Math.sin(it.rotation)
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (const h of [0, it.h]) {
      const lx = (a * it.w) / 2, lz = (b * it.d) / 2
      const Q = T.clone(); Q.set(it.x + lx * cs + lz * sn, h, it.z - lx * sn + lz * cs)
      const q = Q.project(camera)
      corners.push([(q.x * 0.5 + 0.5) * innerWidth, (-q.y * 0.5 + 0.5) * innerHeight])
    }
    const minX = Math.min(...corners.map((p) => p[0])), maxY = Math.max(...corners.map((p) => p[1]))
    const hull = (pts: [number, number][]) => {
      const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
      const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
      const lo: [number, number][] = [], up: [number, number][] = []
      for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p) }
      for (const p of [...P].reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p) }
      return lo.slice(0, -1).concat(up.slice(0, -1))
    }
    const H = hull(corners)
    const inside = (px: number, py: number) => {
      const sides = H.map((p, i) => { const q = H[(i + 1) % H.length]; return (q[0] - p[0]) * (py - p[1]) - (q[1] - p[1]) * (px - p[0]) })
      return sides.every((v) => v >= 0) || sides.every((v) => v <= 0)
    }
    let hovered = false
    const onStep = (px: number, py: number) => {
      if (!hovered && inside(px, py)) { hovered = true; useStore.getState().setHover({ kind: 'item', id: it.id }) }
    }
    // come in from the empty floor below the sofa, never sliding across it unlit
    c.jump(Math.max(minX, sx - 40) + 40, Math.min(innerHeight - 40, maxY + 220))
    await c.show()
    await c.moveTo(sx, sy, 1100, onStep)
    if (!hovered) useStore.getState().setHover({ kind: 'item', id: it.id })
    await sleep(700)
    await c.press()
    const hide = document.createElement('style')
    hide.textContent = '[data-demo-panel]{opacity:0}'
    document.head.appendChild(hide)
    useStore.getState().setHover(null)
    useStore.getState().select({ kind: 'item', id: it.id })
    await frame(); await frame()
    const panel = document.querySelector('[data-demo-panel]') as HTMLElement | null
    if (panel) {
      panel.style.opacity = '0'
      hide.remove()
      panel.style.transformOrigin = 'right top'
      await tween(750, (e) => {
        panel.style.transform = `translateX(${(1 - e) * 56}px) scale(${0.97 + 0.03 * e})`
        panel.style.opacity = String(Math.min(1, e * 1.4))
      }, easeOutQuint)
    } else hide.remove()
    await sleep(2500)
    c.remove()
  }
  return run
}

async function spinScene() {
  useStore.getState().camera('reset')
  await sleep(500)
  const { camera, controls } = await waitThree()
  const walls = useStore.getState().doc.floors[0].walls
  const xs = walls.flatMap((w) => [w.x1, w.x2]), zs = walls.flatMap((w) => [w.z1, w.z2])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
  const off = camera.position.clone().sub(controls.target)
  controls.target.set(cx, 0.6, cz)
  camera.position.copy(controls.target.clone().add(off))
  camera.zoom *= 1.15
  camera.updateProjectionMatrix(); camera.lookAt(controls.target); controls.update()
  const r = Math.hypot(off.x, off.z), a0 = Math.atan2(off.z, off.x)
  return async () => {
    await sleep(2500)
    // one full turn in 20 s at an even speed, so the clip loops cleanly
    await tween(20000, (e) => {
      const a = a0 + e * Math.PI * 2
      camera.position.set(cx + Math.cos(a) * r, controls.target.y + off.y, cz + Math.sin(a) * r)
      camera.lookAt(controls.target); controls.update()
    }, (t) => t)
  }
}

let started = false
export async function startDemo() {
  const mode = new URLSearchParams(location.search).get('demo')
  if (!mode || started) return
  started = true
  try { localStorage.setItem('hp-tool-hint-seen', '1') } catch { /* private mode */ }
  useStore.setState({ notify: () => {} } as never)
  buildFlat()
  // ?demo=build — just the finished flat in the normal interface, nothing plays
  if (mode === 'build') { useStore.setState({ notify: useStore.getInitialState().notify } as never); return }
  await sleep(800)
  const run = mode === 'spin' ? await spinScene() : await sofaScene()
  let busy = false
  const go = async () => { if (busy) return; busy = true; await run(); busy = false }
  addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); go() } })
  go()
}
