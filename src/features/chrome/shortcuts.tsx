import { X } from 'lucide-react'
import { Fragment } from 'react'
import { Logo } from '@/components/logo'
import { useStore } from '@/lib/store'

/* ------------------------------------------------------------------ vector glyphs */

const INK = '#212121'
const LINE = '#d2d2d2'
const RED = '#FF2F00'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const MOD = isMac ? '⌘' : 'Ctrl'

/** A keycap drawn as SVG: rounded body, a darker lip at the bottom and the legend. */
function Key({ label, icon }: { label?: string; icon?: 'up' | 'down' | 'left' | 'right' | 'shift' | 'enter' | 'backspace' }) {
  const text = label ?? ''
  const w = Math.max(28, Math.round(14 + text.length * 7 + (icon === 'shift' && text ? 14 : 0)))
  const h = 28
  const arrow = (rot: number) => (
    <path d={`M${w / 2} ${h / 2 - 5} l4 5 h-2.6 v4.5 h-2.8 v-4.5 h-2.6 z`} fill={INK} transform={`rotate(${rot} ${w / 2} ${h / 2 - 1})`} />
  )
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden>
      <rect x={0.5} y={0.5} width={w - 1} height={h - 1} rx={7} fill="#fff" stroke={LINE} />
      <path d={`M1 ${h - 8} v1 a7 7 0 0 0 7 7 h${w - 16} a7 7 0 0 0 7 -7 v-1`} fill="none" stroke={LINE} strokeWidth={1} />
      {icon === 'up' && arrow(0)}
      {icon === 'right' && arrow(90)}
      {icon === 'down' && arrow(180)}
      {icon === 'left' && arrow(270)}
      {icon === 'shift' && (
        <path
          d={`M${text ? 14 : w / 2} ${h / 2 - 7} l5.5 6 h-3 v5 h-5 v-5 h-3 z`}
          fill="none"
          stroke={INK}
          strokeWidth={1.2}
          strokeLinejoin="round"
          transform={text ? 'translate(-1 0)' : undefined}
        />
      )}
      {icon === 'enter' && <path d={`M${w / 2 + 5} ${h / 2 - 6} v5 h-9 m3 -3 l-3 3 l3 3`} fill="none" stroke={INK} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />}
      {icon === 'backspace' && (
        <path d={`M${w / 2 - 7} ${h / 2 - 1} l4 -5 h9 v10 h-9 z m6 -2 l4 4 m0 -4 l-4 4`} fill="none" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
      )}
      {text && (
        <text x={icon === 'shift' ? w / 2 + 7 : w / 2} y={h / 2 + 3} textAnchor="middle" fontSize={11} fontFamily="Roboto Flex, sans-serif" fill={INK}>
          {text}
        </text>
      )}
    </svg>
  )
}

type MouseButton = 'left' | 'right' | 'wheel' | 'none'

/** A mouse in a keycap-style tile; the button in use is filled red. */
function Mouse({ button, double }: { button: MouseButton; double?: boolean }) {
  return (
    <svg width={36} height={36} viewBox="0 0 36 36" className="shrink-0" aria-hidden>
      <rect x={0.5} y={0.5} width={35} height={35} rx={8} fill="#fff" stroke={LINE} />
      {button === 'left' && <path d="M11.5 15 V12.5 a6.5 6.5 0 0 1 6.5 -6.5 V15 Z" fill={RED} />}
      {button === 'right' && <path d="M24.5 15 V12.5 a6.5 6.5 0 0 0 -6.5 -6.5 V15 Z" fill={RED} />}
      <rect x={11.5} y={6} width={13} height={23} rx={6.5} fill="none" stroke={INK} strokeWidth={1.2} />
      <path d="M11.5 15 H24.5 M18 6 V15" stroke={INK} strokeWidth={1.2} />
      <rect x={16.6} y={8.6} width={2.8} height={4.6} rx={1.4} fill={button === 'wheel' ? RED : '#fff'} stroke={INK} strokeWidth={1} />
      {double && (
        <g fill={RED}>
          <circle cx={6} cy={8} r={1.6} />
          <circle cx={6} cy={13} r={1.6} />
        </g>
      )}
    </svg>
  )
}

/** Motion hint tile: four-way drag or up/down scroll. */
function Motion({ kind }: { kind: 'drag' | 'scroll' | 'hover' }) {
  return (
    <svg width={36} height={36} viewBox="0 0 36 36" className="shrink-0" aria-hidden>
      <rect x={0.5} y={0.5} width={35} height={35} rx={8} fill="#fff" stroke={LINE} />
      <g fill="none" stroke={INK} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round">
        {kind === 'drag' && (
          <>
            <path d="M18 9 V27 M9 18 H27" />
            <path d="M15.5 11.5 L18 9 L20.5 11.5 M15.5 24.5 L18 27 L20.5 24.5 M11.5 15.5 L9 18 L11.5 20.5 M24.5 15.5 L27 18 L24.5 20.5" />
          </>
        )}
        {kind === 'scroll' && (
          <>
            <path d="M18 9 V27" />
            <path d="M15 12 L18 9 L21 12 M15 24 L18 27 L21 24" />
          </>
        )}
        {kind === 'hover' && <path d="M13 10 L13 25 L17 21 L20 27.5 L22.5 26.3 L19.6 20 L25 20 Z" fill="#fff" />}
      </g>
    </svg>
  )
}

/** ↑ over ← ↓ → , drawn as a compact cluster. */
function ArrowKeys() {
  return (
    <span className="flex flex-col items-center gap-0.5">
      <Key icon="up" />
      <span className="flex gap-0.5">
        <Key icon="left" />
        <Key icon="down" />
        <Key icon="right" />
      </span>
    </span>
  )
}

const Plus = () => <span className="px-0.5 text-[11px] text-muted-foreground">+</span>
const Or = () => <span className="px-0.5 text-[11px] text-muted-foreground">or</span>

/* ------------------------------------------------------------------ content */

interface Row {
  label: string
  hint?: string
  glyphs: React.ReactNode[]
}

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: '3D view',
    rows: [
      { label: 'Rotate', glyphs: [<Mouse button="left" />, <Motion kind="drag" />] },
      { label: 'Pan', glyphs: [<Mouse button="right" />, <Motion kind="drag" />] },
      { label: 'Zoom', glyphs: [<Mouse button="wheel" />, <Motion kind="scroll" />] },
      { label: 'Switch to 2D / 3D', glyphs: [<Key label="2" />, <Or />, <Key label="3" />] },
    ],
  },
  {
    title: '2D plan',
    rows: [
      { label: 'Pan', hint: 'on empty space', glyphs: [<Mouse button="left" />, <Motion kind="drag" />] },
      { label: 'Zoom', glyphs: [<Mouse button="wheel" />, <Motion kind="scroll" />] },
      { label: 'Rotate an item', hint: 'drag the round handle', glyphs: [<Mouse button="left" />, <Motion kind="drag" />] },
      { label: 'Ruler', hint: 'drag between two points', glyphs: [<Key label="M" />] },
    ],
  },
  {
    title: 'Select & edit',
    rows: [
      { label: 'Select', glyphs: [<Mouse button="left" />] },
      { label: 'Move', glyphs: [<Mouse button="left" />, <Motion kind="drag" />] },
      { label: 'See details', glyphs: [<Motion kind="hover" />] },
      { label: 'Rotate 90°', glyphs: [<Key label="R" />] },
      { label: 'Rotate back', glyphs: [<Key icon="shift" label="SHIFT" />, <Plus />, <Key label="R" />] },
      { label: 'Nudge 10 cm', glyphs: [<ArrowKeys />] },
      { label: 'Nudge 50 cm', glyphs: [<Key icon="shift" />, <Plus />, <ArrowKeys />] },
      { label: 'Duplicate', glyphs: [<Key label={MOD} />, <Plus />, <Key label="D" />] },
      { label: 'Delete', glyphs: [<Key icon="backspace" />, <Or />, <Key label="Delete" />] },
      { label: 'Undo', glyphs: [<Key label={MOD} />, <Plus />, <Key label="Z" />] },
      { label: 'Redo', glyphs: [<Key label={MOD} />, <Plus />, <Key icon="shift" />, <Plus />, <Key label="Z" />] },
      { label: 'Deselect', glyphs: [<Key label="Esc" />] },
    ],
  },
  {
    title: 'Drawing & placing',
    rows: [
      { label: 'Add a corner', hint: 'Walls tool', glyphs: [<Mouse button="left" />] },
      { label: 'Finish the wall', glyphs: [<Mouse button="left" double />, <Or />, <Key icon="enter" />] },
      { label: 'Free angle', glyphs: [<Key icon="shift" label="SHIFT" />] },
      { label: 'Draw a room', hint: 'Rooms tool', glyphs: [<Mouse button="left" />, <Motion kind="drag" />] },
      { label: 'Rotate before placing', glyphs: [<Key label="R" />] },
      { label: 'Place several', glyphs: [<Key icon="shift" />, <Plus />, <Mouse button="left" />] },
      { label: 'Leave the tool', glyphs: [<Key label="Esc" />] },
    ],
  },
]

export function ShortcutsPanel() {
  const open = useStore((s) => s.shortcutsOpen)
  const setOpen = useStore((s) => s.setShortcutsOpen)
  if (!open) return null
  return (
    <aside
      className="absolute bottom-[149px] right-4 top-[88px] z-30 flex w-[340px] flex-col rounded-[12px] bg-card"
      onPointerDown={(e) => e.stopPropagation()}
      aria-label="Shortcuts"
    >
      <div className="flex items-start gap-3 px-5 pb-4 pt-5">
        <Logo size={36} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[20px] leading-tight">Shortcuts</h2>
          <p className="mt-1 text-[13px] leading-[1.2] text-muted-foreground">Keyboard and mouse controls for the planner</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} className="-mr-1 -mt-1 rounded-[8px] p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close shortcuts">
          <X className="size-4" />
        </button>
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto px-5 pb-5">
        {GROUPS.map((g) => (
          <section key={g.title} className="pt-3">
            <h3 className="border-b border-border pb-2 font-sans text-[12px] font-normal text-muted-foreground">{g.title}</h3>
            <dl className="flex flex-col">
              {g.rows.map((r) => (
                <div key={r.label} className="flex min-h-[48px] items-center justify-between gap-3 py-1.5">
                  <dt className="min-w-0">
                    <span className="block text-[14px] leading-[1.2] text-foreground">{r.label}</span>
                    {r.hint && <span className="mt-0.5 block text-[11px] leading-[1.2] text-muted-foreground">{r.hint}</span>}
                  </dt>
                  <dd className="flex shrink-0 items-center gap-1">
                    {r.glyphs.map((gl, i) => (
                      <Fragment key={i}>{gl}</Fragment>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </aside>
  )
}
