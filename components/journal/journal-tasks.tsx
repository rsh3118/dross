'use client'

import { useState, useTransition } from 'react'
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
    <section aria-label="Tasks for this journal entry" className="flex flex-col gap-4 rounded-lg border bg-card p-4 md:p-6">
      <div><h2 className="text-lg font-semibold">Tasks in this period</h2><p className="text-sm text-muted-foreground">Dates use UTC. Overdue is based on recorded status at the end of the range; older task history may be incomplete.</p></div>
      {error ? <p role="alert" className="text-sm text-destructive">Could not load tasks.</p> : !data ? <p className="text-sm text-muted-foreground">Loading tasks…</p> : (
        <div className="grid gap-4 md:grid-cols-3">
          {([['Done', data.done], ['Added', data.added], ['Overdue', data.overdue]] as const).map(([label, items]) => (
            <div key={label} className="flex flex-col gap-2 rounded-md border p-3">
              <h3 className="font-medium">{label} <span className="text-muted-foreground">({items.length})</span></h3>
              {items.length ? <ul className="flex flex-col gap-1 text-sm">{items.map((task) => <li key={task.id}>{task.title}</li>)}</ul> : <p className="text-sm text-muted-foreground">No tasks recorded.</p>}
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">Task title<Input maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="flex flex-col gap-1 text-sm">Day<Input type="date" min={start} max={end} value={day} onChange={(event) => setDay(event.target.value)} /></label>
        <Button type="button" variant="outline" disabled={pending || !title.trim()} onClick={() => add('added')}>Add task</Button>
        <Button type="button" disabled={pending || !title.trim()} onClick={() => add('done')}>Add completed</Button>
      </div>
    </section>
  )
}
