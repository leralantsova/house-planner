/**
 * Trackpad vs mouse wheel. Like Figma / Planner 5D: two fingers on a trackpad move the canvas,
 * a pinch (reported as wheel + ctrlKey) or a real mouse wheel zooms.
 */
export function wheelIntent(e: WheelEvent): 'zoom' | 'pan' {
  if (e.ctrlKey || e.metaKey) return 'zoom'
  // a mouse wheel moves in whole notches (±120 legacy units, or lines) and never sideways
  const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY
  if (e.deltaMode !== 0) return 'zoom'
  if (e.deltaX !== 0) return 'pan'
  if (legacy !== undefined && legacy !== 0 && Math.abs(legacy) % 120 === 0 && Math.abs(e.deltaY) >= 50) return 'zoom'
  return 'pan'
}
