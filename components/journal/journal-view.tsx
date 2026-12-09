'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Archive, ChevronDown, Download, Heart, NotebookPen, Plus, Search, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import type {
  DailyJournalBody,
  JournalEntry,
  JournalType,
  BoojibooJournalBody,
} from '@/lib/db/schema'
import {
  archiveJournalEntry,
  createJournalEntry,
  saveJournalEntry,
} from '@/app/actions/journal'
import {
  JOURNAL_TABS,
  emptyDailyBody,
  emptyRelationshipBody,
  formatEntryDate,
} from '@/lib/journal'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ListEditor } from './list-editor'
import { TrackingEditors } from './tracking-editors'
import { JournalTasks } from './journal-tasks'

type Tab = JournalType

export function JournalView({ entries }: { entries: JournalEntry[] }) {
  const [tab, setTab] = useState<Tab>('daily')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [pending, startTransition] = useTransition()
  const [startDate, setStartDate] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const [endDate, setEndDate] = useState('')
  const [rangeEntry, setRangeEntry] = useState(false)
  const [dateChanged, setDateChanged] = useState(false)
  const invalidDates = !startDate || (rangeEntry && (!endDate || endDate < startDate))
  const taskDate = dateChanged ? { start: startDate, end: rangeEntry ? endDate : startDate } : undefined

  const byType = useMemo(() => entries.filter((e) => e.type === tab), [entries, tab])

  // Fall back to the most recent entry of the active tab when nothing is picked.
  const selected =
    byType.find((e) => e.id === selectedId) ?? (byType.length > 0 ? byType[0] : null)

  const addEntry = () =>
    startTransition(async () => {
      try {
        const row = await createJournalEntry(tab, startDate, rangeEntry ? endDate : undefined)
        if ('error' in row) {
          toast.error(row.error)
          return
        }
        setSelectedId(row.id)
        setDateChanged(false)
        toast(tab === 'daily' ? 'New daily entry' : 'New Boojiboo entry')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not create entry')
      }
    })

  const entryControls = (
    <section aria-labelledby="new-entry-day" className="flex flex-col gap-3 rounded-md border border-primary/15 bg-journal-2 p-4 md:p-5">
      <h3 id="new-entry-day" className="font-mono text-xs uppercase tracking-widest text-primary">New entry</h3>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">Entry day
          <Input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setDateChanged(true) }} />
        </label>
        <div className="flex items-center gap-2 pb-2">
          <Switch id="range-entry" checked={rangeEntry} onCheckedChange={(checked) => { setRangeEntry(checked); setDateChanged(true) }} />
          <label htmlFor="range-entry" className="text-sm">Range entry</label>
        </div>
        {rangeEntry && (
          <label className="flex flex-col gap-1 text-sm">Through
            <Input type="date" min={startDate} value={endDate} onChange={(e) => { setEndDate(e.target.value); setDateChanged(true) }} />
          </label>
        )}
        {tab === 'daily' && (
          <Button onClick={addEntry} disabled={pending || invalidDates} className="shrink-0 whitespace-nowrap">
            <Plus className="size-4" /> New daily entry
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">Choose a date to see its tasks or create a new entry. Existing entries keep their own dates.</p>
    </section>
  )

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex w-fit items-center gap-1 rounded-md border bg-card p-0.5">
          {JOURNAL_TABS.map((t) => (
            <Button
              key={t.value}
              variant={tab === t.value ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => {
                setTab(t.value)
                setSelectedId(null)
                setDateChanged(false)
              }}
              aria-pressed={tab === t.value}
            >
              {t.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {byType.length > 0 && (
            <EntryPicker
              entries={byType}
              selectedId={selected?.id ?? null}
              onSelect={(id) => { setSelectedId(id); setDateChanged(false) }}
            />
          )}
          {tab === 'relationship' && (
            <a
              href="/api/journal/export"
              download="boojiboo-appreciations.txt"
              className={cn(buttonVariants({ variant: 'outline' }), 'shrink-0 whitespace-nowrap')}
            >
              <Download className="size-4" /> Download appreciations
            </a>
          )}
          {tab === 'relationship' && (
            <Button onClick={addEntry} disabled={pending || invalidDates} className="shrink-0 whitespace-nowrap">
              <Plus className="size-4" /> New Boojiboo entry
            </Button>
          )}
        </div>
      </div>

      {tab === 'relationship' && entryControls}

      {byType.length === 0 ? (
        tab === 'daily' ? (
          <div className="flex flex-col gap-6 rounded-lg border border-primary/20 bg-journal-1 p-4 md:p-6">
            <h2 className="text-lg font-semibold tracking-tight">Daily reflection</h2>
            {entryControls}
            <JournalTasks dateSelection={taskDate ?? { start: startDate, end: rangeEntry ? endDate : startDate }} />
            <EmptyState tab={tab} />
          </div>
        ) : <><JournalTasks dateSelection={taskDate ?? { start: startDate, end: rangeEntry ? endDate : startDate }} /><EmptyState tab={tab} /></>
      ) : (
        selected && (
          <div className="flex min-w-0 flex-col gap-6">
            {selected.type === 'daily' ? (
              <DailyEditor key={selected.id} entry={selected} entryControls={entryControls} taskDate={taskDate} />
            ) : (
              <>
                <JournalTasks key={`tasks-${selected.id}`} entry={selected} dateSelection={taskDate} />
                <RelationshipEditor key={selected.id} entry={selected} />
              </>
            )}
          </div>
        )
      )}
    </div>
  )
}

function EmptyState({ tab }: { tab: Tab }) {
  const Icon = tab === 'daily' ? NotebookPen : Heart
  return (
    <div className="rounded-lg border border-dashed bg-card p-12 text-center">
      <Icon className="mx-auto size-8 text-muted-foreground" />
      <p className="mt-3 text-sm text-muted-foreground text-pretty">
        {tab === 'daily'
          ? 'No daily entries yet. Start one to reflect on how today went.'
          : 'No Boojiboo appreciations yet. Start a list of things you appreciate about Boojiboo.'}
      </p>
    </div>
  )
}

const entryDateLabel = (entry: JournalEntry) => entry.entryEndDate
  ? `${formatEntryDate(entry.entryDate)} – ${formatEntryDate(`${entry.entryEndDate}T00:00:00Z`)}`
  : formatEntryDate(entry.entryDate)

const entryLabel = (entry: JournalEntry) =>
  entry.type === 'relationship'
    ? 'Boojiboo appreciations'
    : entry.summary?.trim() || 'No summary'

/** A searchable entry picker: click to open a type-to-filter list of dates
 *  and summaries, so it stays usable once there are many entries. */
function EntryPicker({
  entries,
  selectedId,
  onSelect,
}: {
  entries: JournalEntry[]
  selectedId: number | null
  onSelect: (id: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  const value = selectedId ?? entries[0]?.id
  const current = entries.find((e) => e.id === value)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return entries
    return entries.filter((e) =>
      `${formatEntryDate(e.entryDate)} ${entryLabel(e)}`.toLowerCase().includes(q),
    )
  }, [entries, query])

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-9 w-[min(20rem,60vw)] items-center gap-2 rounded-md border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1 truncate text-left">
          {current ? (
            <>
              <span className="font-mono text-xs text-muted-foreground">
                {entryDateLabel(current)}
              </span>
              {' — '}
              {entryLabel(current)}
            </>
          ) : (
            'Choose entry'
          )}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1 w-[min(24rem,90vw)] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md">
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search entries…"
              aria-label="Search entries"
              className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div role="listbox" className="max-h-72 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">No matches</p>
            ) : (
              filtered.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={entry.id === value}
                  onClick={() => {
                    onSelect(entry.id)
                    setOpen(false)
                    setQuery('')
                  }}
                  className={cn(
                    'flex w-full items-baseline gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground',
                    entry.id === value && 'bg-accent text-accent-foreground',
                  )}
                >
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {entryDateLabel(entry)}
                  </span>
                  <span className="truncate">{entryLabel(entry)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function ArchiveButton({ id, label }: { id: number; label: string }) {
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await archiveJournalEntry(id)
          toast('Entry archived')
        })
      }
    >
      <Archive className="size-4" />
    </Button>
  )
}

function EditorShell({
  id,
  eyebrow,
  header,
  children,
}: {
  id: number
  eyebrow: string
  header: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-6 rounded-lg border border-primary/20 bg-journal-1 p-4 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="font-mono text-[10px] uppercase tracking-widest text-primary">
            {eyebrow}
          </span>
          {header}
        </div>
        <ArchiveButton id={id} label="Archive entry" />
      </div>
      {children}
    </div>
  )
}

function DailyEditor({ entry, entryControls, taskDate }: { entry: JournalEntry; entryControls: React.ReactNode; taskDate?: { start: string; end: string } }) {
  const initial = (entry.body ?? {}) as Partial<DailyJournalBody>
  const [summary, setSummary] = useState(entry.summary ?? '')
  const [body, setBody] = useState<DailyJournalBody>({ ...emptyDailyBody(), ...initial })
  const [, startTransition] = useTransition()

  const persist = (patch: { summary?: string; body?: DailyJournalBody }) =>
    startTransition(async () => {
      await saveJournalEntry(entry.id, patch)
    })

  const updateList = (key: keyof DailyJournalBody, next: string[]) => {
    const nextBody = { ...body, [key]: next }
    setBody(nextBody)
    persist({ body: nextBody })
  }

  const updateInteractions = (interactions: DailyJournalBody['interactions']) => {
    const nextBody = { ...body, interactions }
    setBody(nextBody)
    persist({ body: nextBody })
  }

  const updateTimeSpent = (timeSpent: DailyJournalBody['timeSpent']) => {
    const nextBody = { ...body, timeSpent }
    setBody(nextBody)
    persist({ body: nextBody })
  }

  return (
    <EditorShell
      id={entry.id}
      eyebrow={entryDateLabel(entry)}
      header={(
        <div className="flex items-center gap-2">
          <Sparkles className="dross-spin size-4 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold tracking-tight">Daily reflection</h2>
        </div>
      )}
    >
      {entryControls}
      <JournalTasks entry={entry} dateSelection={taskDate} />
      <section aria-labelledby={`feelings-${entry.id}`} className="flex flex-col gap-5 rounded-md border border-primary/15 bg-journal-2 p-4 md:p-5">
        <h3 id={`feelings-${entry.id}`} className="font-mono text-xs uppercase tracking-widest text-primary">Feelings &amp; the day</h3>
        <ListEditor surface={3} title="Big feelings today" items={body.feelings} onChange={(next) => updateList('feelings', next)} placeholder="Name a feeling…" />
        <div className="flex flex-col gap-2">
          <label htmlFor={`day-${entry.id}`} className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">How did the day go?</label>
          <Input id={`day-${entry.id}`} value={summary} onChange={(e) => setSummary(e.target.value)} onBlur={() => { if (summary !== (entry.summary ?? '')) persist({ summary }) }} placeholder="One line on the day overall…" />
        </div>
        <ListEditor surface={4} title="What went well" items={body.wentWell} onChange={(next) => updateList('wentWell', next)} placeholder="A win, big or small…" tone="positive" />
        <ListEditor surface={5} title="What didn’t go well" items={body.wentPoorly} onChange={(next) => updateList('wentPoorly', next)} placeholder="A snag or regret…" tone="negative" />
      </section>

      <section aria-labelledby={`lessons-${entry.id}`} className="flex flex-col gap-5 rounded-md border border-primary/20 bg-journal-3 p-4 md:p-5">
        <h3 id={`lessons-${entry.id}`} className="font-mono text-xs uppercase tracking-widest text-primary">Lessons</h3>
        <div className="flex flex-col gap-6">
          <ListEditor surface={4} title="Short term" items={body.lessonsShort} onChange={(next) => updateList('lessonsShort', next)} placeholder="For this week…" />
          <ListEditor surface={5} title="Medium term" items={body.lessonsMedium} onChange={(next) => updateList('lessonsMedium', next)} placeholder="For this season…" />
          <ListEditor surface={6} title="Long term" items={body.lessonsLong} onChange={(next) => updateList('lessonsLong', next)} placeholder="For life…" />
        </div>
      </section>

      <TrackingEditors
        interactions={body.interactions ?? []}
        timeSpent={body.timeSpent ?? []}
        onInteractionsChange={updateInteractions}
        onTimeSpentChange={updateTimeSpent}
      />
    </EditorShell>
  )
}

function RelationshipEditor({ entry }: { entry: JournalEntry }) {
  const initial = (entry.body ?? {}) as Partial<BoojibooJournalBody>
  const [body, setBody] = useState<BoojibooJournalBody>({ ...emptyRelationshipBody(), ...initial })
  const [, startTransition] = useTransition()

  const updateList = (key: keyof BoojibooJournalBody, next: string[]) => {
    const nextBody = { ...body, [key]: next }
    setBody(nextBody)
    startTransition(async () => {
      await saveJournalEntry(entry.id, { body: nextBody })
    })
  }

  return (
    <EditorShell
      id={entry.id}
      eyebrow={entryDateLabel(entry)}
      header={(
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="dross-spin size-4 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold tracking-tight">Boojiboo</h2>
        </div>
      )}
    >
      <section aria-label="Boojiboo reflection" className="flex flex-col gap-5 rounded-md border border-primary/20 bg-journal-2 p-4 md:p-5">
        <ListEditor surface={3} title="What went well" items={body.wentWell} onChange={(next) => updateList('wentWell', next)} placeholder="A good moment…" tone="positive" />
        <ListEditor surface={4} title="What went bad" items={body.wentBad} onChange={(next) => updateList('wentBad', next)} placeholder="A hard moment…" tone="negative" />
        <ListEditor surface={5} title="What I did well" items={body.didWell} onChange={(next) => updateList('didWell', next)} placeholder="Something I handled right…" tone="positive" />
        <ListEditor surface={6} title="What I can accept about her" items={body.canAccept} onChange={(next) => updateList('canAccept', next)} placeholder="Something to make peace with…" tone="positive" />
        <ListEditor surface={7} title="What I can't accept about her" items={body.cannotAccept} onChange={(next) => updateList('cannotAccept', next)} placeholder="A real boundary or dealbreaker…" tone="negative" />
        <ListEditor surface={4} title="What I can improve" items={body.canImprove} onChange={(next) => updateList('canImprove', next)} placeholder="Something on me to work on…" />
        <ListEditor surface={5} title="What did I learn" items={body.learned} onChange={(next) => updateList('learned', next)} placeholder="An insight to carry forward…" />
        <ListEditor
          surface={3}
          title="Things I appreciate about Boojiboo"
          items={body.appreciations}
          onChange={(next) => updateList('appreciations', next)}
          placeholder="Something you appreciate…"
          tone="positive"
        />
      </section>
    </EditorShell>
  )
}
