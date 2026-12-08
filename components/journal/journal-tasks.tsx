'use client'

import { useState, useTransition } from 'react'
import { ChevronDown } from 'lucide-react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { addJournalTask, listJournalTasks } from '@/app/actions/journal-tasks'
import type { JournalEntry } from '@/lib/db/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type TaskList = 'added' | 'done' | 'overdue'

function BackfillTask({ entryId, start, end, list, refresh }: { entryId: number; start: string; end: string; list: TaskList; refresh: () => Promise<unknown> }) {
  const [day, setDay] = useState(start)
  const [title, setTitle] = useState('')
  const [pending, startTransition] = useTransition()

  function add() {
    startTransition(async () => {
      try {
        await addJournalTask({ entryId, title, day, list })
        setTitle('')
        await refresh()
        toast.success('Task added')
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not add task')
      }
    })
  }

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-primary/15 pt-4">
      <h3 className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Backfill a task</h3>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">Task title<Input maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="flex flex-col gap-1 text-sm">{list === 'overdue' ? 'Due day' : 'Day'}<Input type="date" min={start} max={end} value={day} onChange={(event) => setDay(event.target.value)} /></label>
        <Button type="button" variant="outline" disabled={pending || !title.trim() || day < start || day > end} onClick={add}>Add {list === 'done' ? 'completed' : list === 'overdue' ? 'overdue' : ''} task</Button>
      </div>
    </div>
  )
}

export function JournalTasks({ entry }: { entry: JournalEntry }) {
  const start = new Date(entry.entryDate).toISOString().slice(0, 10)
  const end = entry.entryEndDate ?? start
  const { data, error, mutate } = useSWR(['journal-tasks', entry.id], () => listJournalTasks(entry.id))

  return (
    <section aria-labelledby={`journal-tasks-${entry.id}`} className="flex flex-col gap-5 rounded-lg border border-primary/20 bg-journal-1 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 id={`journal-tasks-${entry.id}`} className="text-lg font-semibold tracking-tight">Tasks in this period</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Dates use UTC. Overdue shows tasks due during this period that were still open at the end; older task history may be incomplete.</p>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">Could not load tasks.</p> : !data ? <p className="text-sm text-muted-foreground">Loading tasks…</p> : (
        <div className="flex flex-col gap-3 rounded-md border border-primary/15 bg-journal-2 p-4 md:p-5">
          {([
            ['Done', data.done, 'bg-journal-3', 'done'],
            ['Added', data.added, 'bg-journal-4', 'added'],
            ['Overdue', data.overdue, 'bg-journal-5', 'overdue'],
          ] as const).map(([label, items, surface, list]) => (
            <details key={label} className={`group rounded-md border border-primary/15 ${surface}`}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{label} <span className="tabular-nums">({items.length})</span></span>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="px-3 pb-3">
                {items.length ? (
                  <ul className="flex flex-col gap-1.5">
                    {items.map((task) => (
                      <li key={task.id} className="flex items-start gap-2.5 rounded-md border border-primary/20 bg-journal-7 px-3 py-2 text-sm">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                        <span className="min-w-0 flex-1 break-words leading-relaxed">{task.title}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted-foreground">No tasks recorded.</p>}
                <BackfillTask entryId={entry.id} start={start} end={end} list={list} refresh={mutate} />
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  )
}
