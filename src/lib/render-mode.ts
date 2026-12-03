/**
 * URL switches for offline video capture (showreel frames), never used in normal sessions:
 *   ?render     — no outline supersampling (capture is already at 2–3× pixel ratio)
 *   ?bare       — 3D only: no interface, no grid
 *   ?bg=ffffff  — scene background colour
 *   ?cut=1.4    — section cut: everything above this height (m) is removed, walls show a dark cut face
 */
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams()
export const RENDER = {
  bare: q.has('bare'),
  bg: q.get('bg') ? '#' + q.get('bg') : null,
  cut: q.get('cut') ? parseFloat(q.get('cut')!) : null,
}
