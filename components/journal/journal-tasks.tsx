'use client'

import { useState, useTransition } from 'react'
import { ChevronDown, RefreshCw } from 'lucide-react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { addJournalTask, listJournalTasks, previewJournalTasks, refreshJournalTasks } from '@/app/actions/journal-tasks'
import { listTasks } from '@/app/actions/tasks'
import type { JournalEntry, JournalTaskListName, JournalTaskLists } from '@/lib/db/schema'
import { TaskSheet } from '@/components/tasks/task-sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

function BackfillTask({ entryId, start, end, list, update }: { entryId: number; start: string; end: string; list: JournalTaskListName; update: (lists: JournalTaskLists) => Promise<unknown> }) {
  const [day, setDay] = useState(start)
  const [title, setTitle] = useState('')
  const [pending, startTransition] = useTransition()
  const addDisabled = pending || !title.trim() || day < start || day > end

  function add() {
    startTransition(async () => {
      try {
        const result = await addJournalTask({ entryId, title, day, list })
        setTitle('')
        await update(result.taskLists)
        toast.success('Task added')
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not add task')
      }
    })
  }

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-primary/15 pt-4">
      <h4 className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Backfill a task</h4>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">Task title<Input maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === 'Enter') {
            event.preventDefault()
            if (!addDisabled) add()
          }
        }} /></label>
        <label className="flex flex-col gap-1 text-sm">{list === 'overdue' ? 'Due day' : 'Day'}<Input type="date" min={start} max={end} value={day} onChange={(event) => setDay(event.target.value)} /></label>
        <Button type="button" variant="outline" disabled={addDisabled} onClick={add}>Add {list === 'done' ? 'completed' : list === 'overdue' ? 'overdue' : ''} task</Button>
      </div>
    </div>
  )
}

function TaskSection({ entryId, start, end, label, list, surface, data, update, onOpenTask }: { entryId: number; start: string; end: string; label: string; list: JournalTaskListName; surface: string; data: JournalTaskLists | null; update: (lists: JournalTaskLists) => Promise<unknown>; onOpenTask: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const items = data?.[list]
  const contentId = `journal-task-${entryId}-${list}`

  function refresh() {
    startTransition(async () => {
      try {
        const lists = await refreshJournalTasks(entryId, list)
        await update(lists)
        toast.success(`${label} tasks refreshed`)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not refresh tasks')
      }
    })
  }

  return (
    <section className={`rounded-md border border-primary/15 ${surface}`}>
      <div className="flex items-center gap-1 pr-2">
        <button type="button" aria-expanded={open} aria-controls={contentId} onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{label} <span className="tabular-nums">({items?.length ?? '—'})</span></span>
          <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Refresh ${label.toLowerCase()} tasks`} title={`Refresh ${label.toLowerCase()} tasks`} disabled={pending} onClick={refresh}>
          <RefreshCw data-icon="inline-start" className={pending ? 'animate-spin' : undefined} />
        </Button>
      </div>
      <div id={contentId} hidden={!open} className="px-3 pb-3">
        {!items ? <p className="text-sm text-muted-foreground">Refresh to save tasks for this existing entry.</p> : items.length ? (
          <ul className="flex flex-col gap-1.5">
            {items.map((task) => (
              <li key={task.id}>
                <button type="button" onClick={() => onOpenTask(task.id)} className="flex w-full items-start gap-2.5 rounded-md border border-primary/20 bg-journal-7 px-3 py-2 text-left text-sm hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-words leading-relaxed">{task.title}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No tasks recorded.</p>}
        <BackfillTask entryId={entryId} start={start} end={end} list={list} update={update} />
      </div>
    </section>
  )
}

export function JournalTasksPreview({ start, end }: { start: string; end: string }) {
  const { data, error, isLoading } = useSWR(
    ['journal-tasks-preview', start, end],
    ([, firstDay, lastDay]: [string, string, string]) => previewJournalTasks(firstDay, lastDay),
    { revalidateOnFocus: false },
  )

  return (
    <section aria-label="Completed tasks for the new entry" className="flex flex-col gap-2 rounded-md border border-primary/15 bg-journal-3 p-3">
      <h4 className="font-mono text-xs uppercase tracking-widest text-primary">Done for {start}{end !== start ? ` through ${end}` : ''}</h4>
      <p className="text-sm text-muted-foreground">Preview for the new entry, using UTC dates. The open entry below is unchanged.</p>
      {error ? <p role="alert" className="text-sm text-destructive">Could not load completed tasks.</p> : isLoading || !data ? <p role="status" className="text-sm text-muted-foreground">Loading completed tasks…</p> : data.done.length ? (
        <ul className="flex flex-col gap-1.5">
          {data.done.map((task) => <li key={task.id} className="rounded-md border border-primary/20 bg-journal-7 px-3 py-2 text-sm">{task.title}</li>)}
        </ul>
      ) : <p className="text-sm text-muted-foreground">No completed tasks recorded for this period.</p>}
    </section>
  )
}

export function JournalTasks({ entry }: { entry: JournalEntry }) {
  const start = new Date(entry.entryDate).toISOString().slice(0, 10)
  const end = entry.entryEndDate ?? start
  const { data, error, mutate } = useSWR(['journal-tasks', entry.id], () => listJournalTasks(entry.id), { fallbackData: entry.taskLists })
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null)
  const { data: selectedTask, error: taskError, isLoading: taskLoading, mutate: mutateTask } = useSWR(
    selectedTaskId === null ? null : ['journal-task-editor', selectedTaskId],
    async ([, id]: [string, number]) => (await listTasks()).find((task) => task.id === id) ?? null,
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  )
  const update = (lists: JournalTaskLists) => mutate(lists, { revalidate: false })

  return (
    <section aria-labelledby={`journal-tasks-${entry.id}`} className="flex flex-col gap-5 rounded-md border border-primary/15 bg-journal-2 p-4 md:p-5">
      <div className="flex flex-col gap-1">
        <h3 id={`journal-tasks-${entry.id}`} className="font-mono text-xs uppercase tracking-widest text-primary">Tasks in this period</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">Saved with this entry. Refresh a section to update it. Dates use UTC; older task history may be incomplete.</p>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">Could not load saved tasks.</p> : data === undefined ? <p className="text-sm text-muted-foreground">Loading tasks…</p> : (
        <div className="flex flex-col gap-3">
          {([
            ['Done', 'done', 'bg-journal-3'],
            ['Added', 'added', 'bg-journal-4'],
            ['Overdue', 'overdue', 'bg-journal-5'],
          ] as const).map(([label, list, surface]) => (
            <TaskSection key={list} entryId={entry.id} start={start} end={end} label={label} list={list} surface={surface} data={data} update={update} onOpenTask={(id) => {
              if (id === selectedTaskId) void mutateTask()
              else setSelectedTaskId(id)
            }} />
          ))}
        </div>
      )}
      {selectedTaskId !== null && taskLoading && <p role="status" className="text-sm text-muted-foreground">Loading task…</p>}
      {selectedTaskId !== null && (taskError || selectedTask === null) && (
        <p role="alert" className="text-sm text-destructive">{taskError ? 'Could not load task. Try again.' : 'This task no longer exists or has been archived.'}</p>
      )}
      <TaskSheet task={selectedTask ?? null} onClose={() => {
        void mutateTask(undefined, { revalidate: false })
        setSelectedTaskId(null)
      }} />
    </section>
  )
}
