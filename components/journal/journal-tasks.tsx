'use client'

import { useState, useTransition } from 'react'
import { ChevronDown } from 'lucide-react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { addJournalTask, listJournalTasks } from '@/app/actions/journal-tasks'
import type { JournalEntry } from '@/lib/db/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function JournalTasks({ entry }: { entry: JournalEntry }) {
  const start = new Date(entry.entryDate).toISOString().slice(0, 10)
  const end = entry.entryEndDate ?? start
  const [day, setDay] = useState(start)
  const [title, setTitle] = useState('')
  const [pending, startTransition] = useTransition()
  const { data, error, mutate } = useSWR(['journal-tasks', entry.id], () => listJournalTasks(entry.id))

  function add(list: 'added' | 'done') {
    startTransition(async () => {
      try {
        await addJournalTask({ entryId: entry.id, title, day, list })
        setTitle('')
        await mutate()
        toast.success('Task added')
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not add task')
      }
    })
  }

  return (
    <section aria-labelledby={`journal-tasks-${entry.id}`} className="flex flex-col gap-5 rounded-lg border border-primary/20 bg-journal-1 p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 id={`journal-tasks-${entry.id}`} className="text-lg font-semibold tracking-tight">Tasks in this period</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Dates use UTC. Overdue is based on recorded status at the end of the range; older task history may be incomplete.</p>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">Could not load tasks.</p> : !data ? <p className="text-sm text-muted-foreground">Loading tasks…</p> : (
        <div className="flex flex-col gap-3 rounded-md border border-primary/15 bg-journal-2 p-4 md:p-5">
          {([
            ['Done', data.done, 'bg-journal-3'],
            ['Added', data.added, 'bg-journal-4'],
            ['Overdue', data.overdue, 'bg-journal-5'],
          ] as const).map(([label, items, surface]) => (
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
              </div>
            </details>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-3 rounded-md border border-primary/15 bg-journal-2 p-4">
        <h3 className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Backfill a task</h3>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">Task title<Input maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label className="flex flex-col gap-1 text-sm">Day<Input type="date" min={start} max={end} value={day} onChange={(event) => setDay(event.target.value)} /></label>
          <Button type="button" variant="outline" disabled={pending || !title.trim()} onClick={() => add('added')}>Add task</Button>
          <Button type="button" disabled={pending || !title.trim()} onClick={() => add('done')}>Add completed</Button>
        </div>
      </div>
    </section>
  )
}
