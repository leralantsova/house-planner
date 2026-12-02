import type { PlanDoc } from './types'

/**
 * Share links carry the whole project in the address (#share=…), compressed.
 * No server is involved: whoever opens the link gets their own editable copy.
 * Traced images are left out, they would make the link far too long.
 */

const b64url = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

export async function shareLink(doc: PlanDoc) {
  const lean: PlanDoc = { ...doc, floors: doc.floors.map((f) => ({ ...f, underlay: undefined })) }
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(lean)), new CompressionStream('deflate-raw'))
  const base = location.href.split('#')[0]
  return `${base}#share=${b64url(packed)}`
}

/** The project in the address bar when the page was opened, if any. */
export const sharedHash = typeof location !== 'undefined' && location.hash.startsWith('#share=') ? location.hash.slice(7) : null

export async function readShared(code: string): Promise<PlanDoc | null> {
  try {
    const raw = await pipe(fromB64url(code), new DecompressionStream('deflate-raw'))
    const doc = JSON.parse(new TextDecoder().decode(raw)) as PlanDoc
    return Array.isArray(doc.floors) ? doc : null
  } catch {
    return null
  }
}

/** Plan drawing (SVG element) → PNG at 2x. */
export async function svgToPng(svg: SVGSVGElement): Promise<Blob | null> {
  const r = svg.getBoundingClientRect()
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('width', String(r.width))
  clone.setAttribute('height', String(r.height))
  const xml = new XMLSerializer().serializeToString(clone)
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url })
    const c = document.createElement('canvas')
    c.width = r.width * 2; c.height = r.height * 2
    const g = c.getContext('2d')!
    g.fillStyle = '#e7e7e7'; g.fillRect(0, 0, c.width, c.height)
    g.scale(2, 2); g.drawImage(img, 0, 0)
    return await new Promise((ok) => c.toBlob(ok, 'image/png'))
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}
