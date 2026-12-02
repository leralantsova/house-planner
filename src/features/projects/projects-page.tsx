import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Logo } from '@/components/logo'
import { PlanThumb } from '@/components/plan-thumb'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { readProject, type ProjectMeta } from '@/lib/projects'
import { useStore } from '@/lib/store'
import { TEMPLATES } from '@/lib/templates'
import { cn } from '@/lib/utils'

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
function edited(ts: number) {
  const s = (ts - Date.now()) / 1000
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [[60, 'second'], [3600, 'minute'], [86400, 'hour'], [604800, 'day'], [2629800, 'week'], [31557600, 'month']]
  for (const [limit, unit] of steps) {
    if (Math.abs(s) < limit) {
      const div = unit === 'second' ? 1 : unit === 'minute' ? 60 : unit === 'hour' ? 3600 : unit === 'day' ? 86400 : unit === 'week' ? 604800 : 2629800
      return Math.abs(s) < 45 && unit === 'second' ? 'just now' : rtf.format(Math.round(s / div), unit)
    }
  }
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function TemplateCard({ id, name, blurb, onPick }: { id: string; name: string; blurb: string; onPick: () => void }) {
  const doc = useMemo(() => TEMPLATES.find((t) => t.id === id)!.build(), [id])
  return (
    <button type="button" onClick={onPick} className="group flex flex-col gap-2 text-left outline-none">
      <span className="relative flex aspect-[114/117] w-full items-center justify-center rounded-[2px] bg-[#F2F2F2] p-5 transition-colors group-hover:bg-[#EAEAEA] group-focus-visible:ring-2 group-focus-visible:ring-brand">
        {id === 'blank' ? (
          <span className="flex size-12 items-center justify-center rounded-[12px] bg-[#393E3E] text-white transition-transform group-hover:scale-105">
            <Plus className="size-5" />
          </span>
        ) : (
          <PlanThumb floor={doc.floors[0]} />
        )}
        {doc.floors.length > 1 && (
          <span className="absolute right-2 top-2 rounded-[2px] bg-white px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">{doc.floors.length} floors</span>
        )}
      </span>
      <span>
        <span className="block font-sans text-[13px] leading-tight text-foreground">{name}</span>
        <span className="mt-0.5 block text-[11px] leading-[1.25] text-muted-foreground">{blurb}</span>
      </span>
    </button>
  )
}

function ProjectCard({ meta, current, onOpen, onDelete }: { meta: ProjectMeta; current: boolean; onOpen: () => void; onDelete: () => void }) {
  const doc = useMemo(() => readProject(meta.id), [meta.id, meta.updatedAt])
  return (
    <div className="group relative flex flex-col gap-2.5">
      <button type="button" onClick={onOpen} className="flex flex-col gap-2.5 text-left outline-none">
        <span className="flex aspect-[4/3] w-full items-center justify-center rounded-[2px] bg-[#F2F2F2] p-6 transition-colors group-hover:bg-[#EAEAEA] group-focus-within:ring-2 group-focus-within:ring-brand">
          {doc ? <PlanThumb floor={doc.floors[0]} /> : <span className="text-xs text-muted-foreground">Preview unavailable</span>}
        </span>
        <span className="flex items-start justify-between gap-3 pr-1">
          <span className="min-w-0">
            <span className="block truncate font-sans text-[14px] leading-tight text-foreground">{meta.name}</span>
            <span className="mt-1 block text-[11px] leading-[1.25] text-muted-foreground">
              Edited {edited(meta.updatedAt)} · {Math.round(meta.area)} m² · {meta.floors} floor{meta.floors === 1 ? '' : 's'}
            </span>
          </span>
          {current && <span className="shrink-0 rounded-[2px] bg-[#F2F2F2] px-2 py-1 text-[11px] leading-none text-muted-foreground">Last opened</span>}
        </span>
      </button>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${meta.name}`}
            className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-[12px] bg-white text-foreground opacity-0 transition-opacity hover:text-brand focus-visible:opacity-100 group-hover:opacity-100"
          >
            <Trash2 className="size-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent>Delete project</TooltipContent>
      </Tooltip>
    </div>
  )
}

export function ProjectsPage() {
  const projects = useStore((s) => s.projects)
  const currentId = useStore((s) => s.projectId)
  const refresh = useStore((s) => s.refreshProjects)
  const openProject = useStore((s) => s.openProject)
  const createProject = useStore((s) => s.createProject)
  const deleteProject = useStore((s) => s.deleteProject)
  const [confirm, setConfirm] = useState<ProjectMeta | null>(null)

  useEffect(() => {
    refresh()
    document.title = 'Projects · House Planner'
    return () => {
      document.title = 'House Planner'
    }
  }, [refresh])

  return (
    <div className="h-full overflow-y-auto bg-white">
      <header className="sticky top-0 z-10 border-b border-border bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-[72px] max-w-[1180px] items-center justify-between px-6 md:px-10">
          <div className="flex items-center gap-3">
            <Logo size={32} />
            <span className="font-display text-[18px] font-medium text-foreground">House Planner</span>
          </div>
          <Button variant="brand" className="h-10 rounded-[12px] px-4" onClick={() => createProject('blank')}>
            <Plus /> New project
          </Button>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1180px] flex-col gap-12 px-6 pb-20 pt-10 md:px-10">
        <div>
          <h1 className="text-[40px] leading-[1.05] tracking-[-0.01em] text-foreground">Projects</h1>
          <p className="mt-2 text-[13px] text-muted-foreground">Pick up where you left off, or start something new.</p>
        </div>

        <section className="flex flex-col gap-4">
          <h2 className="text-[18px] text-foreground">Start a new project</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-4 gap-y-6">
            {TEMPLATES.map((t) => (
              <TemplateCard key={t.id} id={t.id} name={t.name} blurb={t.blurb} onPick={() => createProject(t.id)} />
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="text-[18px] text-foreground">
            Your projects <span className="font-sans text-[13px] font-normal text-muted-foreground">{projects.length}</span>
          </h2>
          {projects.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-6 gap-y-8">
              {projects.map((p) => (
                <ProjectCard key={p.id} meta={p} current={p.id === currentId} onOpen={() => openProject(p.id)} onDelete={() => setConfirm(p)} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-[2px] bg-[#F2F2F2] px-6 py-14 text-center">
              <Logo size={40} />
              <h3 className="text-[18px] text-foreground">No projects yet</h3>
              <p className="max-w-[320px] text-[13px] text-muted-foreground">Pick a template above or start from a blank canvas. Projects are saved in this browser.</p>
            </div>
          )}
        </section>
      </main>

      {confirm && (
        <Dialog open onOpenChange={(o) => !o && setConfirm(null)}>
          <DialogContent className="max-w-[400px] rounded-[12px]">
            <div className="flex flex-col gap-1.5 pr-6">
              <DialogTitle>Delete “{confirm.name}”?</DialogTitle>
              <DialogDescription className="text-[13px] leading-[1.3]">
                The project and all its floors will be removed from this browser. This can’t be undone.
              </DialogDescription>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" className="h-10 rounded-[12px]" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant="brand"
                className={cn('h-10 rounded-[12px]')}
                onClick={() => {
                  deleteProject(confirm.id)
                  setConfirm(null)
                }}
              >
                <Trash2 /> Delete project
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
