'use client'

import { useEffect, useState, useTransition } from 'react'
import { ChevronDown, PanelRightOpen, RefreshCw } from 'lucide-react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { addJournalTask, listJournalTasks, previewJournalTasks, refreshJournalTasks } from '@/app/actions/journal-tasks'
import { listTasks, setTaskStatus, updateTask } from '@/app/actions/tasks'
import type { JournalEntry, JournalTaskListName, JournalTaskLists } from '@/lib/db/schema'
import { TaskSheet } from '@/components/tasks/task-sheet'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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

function JournalTaskRow({ task, onOpenTask, onChanged }: { task: JournalTaskLists['added'][number]; onOpenTask: (id: number) => void; onChanged: () => Promise<unknown> }) {
  const [title, setTitle] = useState(task.title)
  const [pending, startTransition] = useTransition()

  useEffect(() => setTitle(task.title), [task.title])

  function saveTitle() {
    const next = title.trim()
    if (!next || next === task.title) {
      setTitle(task.title)
      return
    }
    startTransition(async () => {
      try {
        await updateTask(task.id, { title: next })
        await onChanged()
        toast.success('Task updated')
      } catch (err) {
        setTitle(task.title)
        toast.error(err instanceof Error ? err.message : 'Could not update task')
      }
    })
  }

  function toggleDone(checked: boolean) {
    startTransition(async () => {
      try {
        await setTaskStatus(task.id, checked ? 'done' : 'not_started')
        await onChanged()
        toast.success(checked ? 'Task marked done' : 'Task marked not done')
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not update task status')
      }
    })
  }

  return (
    <li className="flex items-center gap-2 rounded-md border border-primary/20 bg-journal-7 px-2.5 py-2">
      <Checkbox checked={task.status === 'done'} disabled={pending} aria-label={task.status === 'done' ? `Mark ${task.title} not done` : `Mark ${task.title} done`} onCheckedChange={(value) => toggleDone(value === true)} />
      <Input
        value={title}
        maxLength={200}
        disabled={pending}
        aria-label={`Edit task: ${task.title}`}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={saveTitle}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            setTitle(task.title)
            event.currentTarget.blur()
          }
        }}
        className="h-8 min-w-0 flex-1 border-transparent bg-transparent px-1 text-sm shadow-none hover:border-input focus-visible:border-input"
      />
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Open full editor for ${task.title}`} onClick={() => onOpenTask(task.id)}>
        <PanelRightOpen data-icon="inline-start" />
      </Button>
    </li>
  )
}

function TaskSection({ entryId, start, end, label, list, surface, data, update, onOpenTask, onTaskChanged, live }: { entryId?: number; start: string; end: string; label: string; list: JournalTaskListName; surface: string; data: JournalTaskLists | null; update: (lists: JournalTaskLists) => Promise<unknown>; onOpenTask: (id: number) => void; onTaskChanged: () => Promise<unknown>; live: boolean }) {
  const [open, setOpen] = useState(live)
  const [pending, startTransition] = useTransition()
  const items = data?.[list]
  const contentId = `journal-task-${entryId}-${list}`

  function refresh() {
    if (entryId === undefined || live) return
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
        {!live && entryId !== undefined && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Refresh ${label.toLowerCase()} tasks`} title={`Refresh ${label.toLowerCase()} tasks`} disabled={pending} onClick={refresh}>
          <RefreshCw data-icon="inline-start" className={pending ? 'animate-spin' : undefined} />
        </Button>}
      </div>
      <div id={contentId} hidden={!open} className="px-3 pb-3">
        {!items ? <p className="text-sm text-muted-foreground">Refresh to save tasks for this existing entry.</p> : items.length ? (
          <ul className="flex flex-col gap-1.5">
            {items.map((task) => (
              <JournalTaskRow key={task.id} task={task} onOpenTask={onOpenTask} onChanged={onTaskChanged} />
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No tasks recorded.</p>}
        {!live && entryId !== undefined && <BackfillTask entryId={entryId} start={start} end={end} list={list} update={update} />}
      </div>
    </section>
  )
}

export function JournalTasks({ entry, dateSelection }: { entry?: JournalEntry; dateSelection?: { start: string; end: string } }) {
  const live = dateSelection !== undefined
  const start = dateSelection?.start ?? (entry ? new Date(entry.entryDate).toISOString().slice(0, 10) : '')
  const end = dateSelection?.end ?? entry?.entryEndDate ?? start
  const validDates = Boolean(start && end && end >= start)
  const { data: savedData, error: savedError, mutate } = useSWR(entry ? ['journal-tasks', entry.id] : null, () => listJournalTasks(entry!.id), { fallbackData: entry?.taskLists })
  const { data: dateData, error: dateError, mutate: mutateDate } = useSWR(
    live && validDates ? ['journal-tasks-preview', start, end] : null,
    ([, firstDay, lastDay]: [string, string, string]) => previewJournalTasks(firstDay, lastDay),
    { revalidateOnFocus: false },
  )
  const data = live ? dateData : savedData
  const error = live ? dateError : savedError
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null)
  const { data: selectedTask, error: taskError, isLoading: taskLoading, mutate: mutateTask } = useSWR(
    selectedTaskId === null ? null : ['journal-task-editor', selectedTaskId],
    async ([, id]: [string, number]) => (await listTasks({ includeArchived: true })).find((task) => task.id === id) ?? null,
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  )
  const update = (lists: JournalTaskLists) => mutate(lists, { revalidate: false })

  async function refreshCurrentTasks() {
    if (live) {
      await mutateDate()
      return
    }
    if (entry) {
      const lists = await refreshJournalTasks(entry.id)
      await mutate(lists, { revalidate: false })
    }
  }

  return (
    <section aria-labelledby={`journal-tasks-${entry?.id ?? 'new'}`} className="flex flex-col gap-5 rounded-md border border-primary/15 bg-journal-2 p-4 md:p-5">
      <div className="flex flex-col gap-1">
        <h3 id={`journal-tasks-${entry?.id ?? 'new'}`} className="font-mono text-xs uppercase tracking-widest text-primary">{live && validDates ? `Tasks for ${start}${end !== start ? ` through ${end}` : ''}` : 'Tasks in this period'}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{live ? `Showing tasks for the selected date.${entry ? ' The open entry is unchanged.' : ''} Dates use UTC; older task history may be incomplete.` : 'Saved with this entry. Refresh a section to update it. Dates use UTC; older task history may be incomplete.'}</p>
      </div>
      {live && !validDates ? <p className="text-sm text-muted-foreground">Choose a valid date or date range to see tasks.</p> : error ? <p role="alert" className="text-sm text-destructive">Could not load tasks.</p> : data === undefined ? <p role="status" className="text-sm text-muted-foreground">Loading tasks…</p> : (
        <div className="flex flex-col gap-3">
          {([
            ['Done', 'done', 'bg-journal-3'],
            ['Added', 'added', 'bg-journal-4'],
            ['Overdue', 'overdue', 'bg-journal-5'],
          ] as const).map(([label, list, surface]) => (
            <TaskSection key={`${list}-${live ? 'date' : 'entry'}`} entryId={entry?.id} start={start} end={end} label={label} list={list} surface={surface} data={data} update={update} live={live} onTaskChanged={refreshCurrentTasks} onOpenTask={(id) => {
              if (id === selectedTaskId) void mutateTask()
              else setSelectedTaskId(id)
            }} />
          ))}
        </div>
      )}
      {selectedTaskId !== null && taskLoading && <p role="status" className="text-sm text-muted-foreground">Loading task…</p>}
      {selectedTaskId !== null && (taskError || selectedTask === null) && (
        <p role="alert" className="text-sm text-destructive">{taskError ? 'Could not load task. Try again.' : 'This task no longer exists.'}</p>
      )}
      <TaskSheet task={selectedTask ?? null} onClose={() => {
        void mutateTask(undefined, { revalidate: false })
        setSelectedTaskId(null)
      }} />
    </section>
  )
}
