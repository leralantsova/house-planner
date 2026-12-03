import { startDemo } from '@/lib/demo'
import { RENDER } from '@/lib/render-mode'
import { useEffect } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { finishTool } from '@/lib/controller'
import { snapPt } from '@/lib/geometry'
import { useStore } from '@/lib/store'
import { Inspector } from '@/features/chrome/inspector'
import { FloorSelector, Toast, ToolHint, TopBar, ViewSwitch } from '@/features/chrome/overlays'
import { Sidebar } from '@/features/chrome/sidebar'
import { ShortcutsPanel } from '@/features/chrome/shortcuts'
import { bridge2d, PlanView } from '@/features/plan/plan-view'
import { bridge3d, SceneView } from '@/features/scene/scene-view'
import { ProjectsPage } from '@/features/projects/projects-page'
import { readShared, sharedHash } from '@/lib/share'

/** Opening a share link (#share=…) adds the project to this browser as a copy. */
function useSharedLink() {
  useEffect(() => {
    const open = (code: string) =>
      readShared(code).then((d) => {
      history.replaceState(null, '', location.pathname + location.search)
      const s = useStore.getState()
      if (!d) return s.notify('This link is broken — ask for a new one')
      s.createFromDoc(d)
      s.notify('Shared project opened — this is your own copy')
    })
    if (sharedHash) open(sharedHash)
    // a link pasted into a tab where the planner is already open
    const onHash = () => location.hash.startsWith('#share=') && open(location.hash.slice(7))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, [contenteditable="true"]')) return
      const s = useStore.getState()
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        return e.shiftKey ? s.redo() : s.undo()
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        return s.redo()
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        return s.duplicateSelection()
      }
      if (mod) return
      switch (e.key) {
        case 'Escape':
          if (s.tool.type !== 'select') return finishTool()
          return s.select(null)
        case 'Enter':
          if (s.tool.type === 'wall') finishTool()
          return
        case 'Delete':
        case 'Backspace':
          e.preventDefault()
          return s.deleteSelection()
        case 'r':
        case 'R': {
          const d = (e.shiftKey ? -1 : 1) * (Math.PI / 2)
          if (s.tool.type === 'place') return s.rotatePlacement(d)
          return s.rotateSelection(d)
        }
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          if (s.selection?.kind !== 'item') return
          e.preventDefault()
          const step = e.shiftKey ? 0.5 : 0.1
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
          const dz = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
          return s.nudgeSelection(dx, dz)
        }
        case 'm':
        case 'M':
          if (s.tool.type === 'measure') return s.setTool({ type: 'select' })
          s.setView('2d')
          return s.setTool({ type: 'measure' })
        case '2':
          return s.setView('2d')
        case '3':
          return s.setView('3d')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export default function App() {
  const screen = useStore((s) => s.screen)
  useSharedLink()
  useEffect(() => { startDemo() }, [])
  return (
    <TooltipProvider>
      {screen === 'projects' ? <ProjectsPage /> : <Editor />}
    </TooltipProvider>
  )
}

function Editor() {
  const view = useStore((s) => s.view)
  useShortcuts()

  return (
    <>
      <main
        className="relative h-full w-full overflow-hidden bg-background"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('text/catalog-id')) e.preventDefault()
        }}
        onDrop={(e) => {
          const id = e.dataTransfer.getData('text/catalog-id')
          if (!id) return
          e.preventDefault()
          const pt = view === '3d' ? bridge3d.current?.toWorld(e.clientX, e.clientY) : bridge2d.toWorld?.(e.clientX, e.clientY)
          if (pt) useStore.getState().addItem(id, snapPt(pt, 0.05))
        }}
      >
        <div className={view === '3d' ? 'contents' : 'invisible pointer-events-none'} aria-hidden={view !== '3d'}>
          <SceneView active={view === '3d'} />
        </div>
        {view === '2d' && <PlanView />}
        {!RENDER.bare && (
          <>
            <Sidebar />
            <TopBar />
            <Inspector />
            <ViewSwitch />
            <FloorSelector />
            <ToolHint />
            <Toast />
            <ShortcutsPanel />
          </>
        )}
      </main>
    </>
  )
}
