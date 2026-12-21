'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Archive, ChevronDown, Download, Heart, NotebookPen, Plus, Search, Sparkles, X } from 'lucide-react'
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
  generateChallengeOpportunity,
  saveJournalEntry,
  updateJournalEntryDates,
} from '@/app/actions/journal'
import { useSWRConfig } from 'swr'
import {
  JOURNAL_TABS,
  emptyDailyBody,
  emptyRelationshipBody,
  formatEntryDate,
  journalExperiencesFromBody,
} from '@/lib/journal'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ListEditor } from './list-editor'
import { FeelingsEditor } from './feelings-editor'
import { TrackingEditors } from './tracking-editors'
import { JournalTasks } from './journal-tasks'
import { JournalTimeCalendar } from './journal-time-calendar'

type Tab = JournalType
type DateSelection = { start: string; end: string }

function localToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function JournalView({ entries, initialEntryId, initialTab, activityCalendarMode = false }: { entries: JournalEntry[]; initialEntryId: number | null; initialTab: Tab; activityCalendarMode?: boolean }) {
  const [tab, setTab] = useState<Tab>(activityCalendarMode ? 'daily' : initialTab)
  const [selectedId, setSelectedId] = useState<number | null>(initialEntryId)
  const [localEntry, setLocalEntry] = useState<JournalEntry | null>(null)
  const [creating, setCreating] = useState(false)
  const [taskDate, setTaskDate] = useState<DateSelection | undefined>()
  const [createPending, startCreate] = useTransition()
  const { mutate } = useSWRConfig()

  const byType = useMemo(() => {
    const matching = entries.filter((entry) => entry.type === tab).map((entry) =>
      entry.id === localEntry?.id ? { ...entry, entryDate: localEntry.entryDate, entryEndDate: localEntry.entryEndDate, taskLists: localEntry.taskLists } : entry,
    )
    if (localEntry?.type === tab && !matching.some((entry) => entry.id === localEntry.id)) matching.unshift(localEntry)
    return matching
  }, [entries, tab, localEntry])
  const selected = byType.find((entry) => entry.id === selectedId) ?? byType[0] ?? null

  function selectEntry(type: Tab, id: number | null) {
    setTab(type)
    setSelectedId(id)
    setLocalEntry(null)
    setCreating(false)
    setTaskDate(undefined)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', type)
    if (id === null) url.searchParams.delete('entry')
    else url.searchParams.set('entry', String(id))
    window.history.replaceState(null, '', url)
  }

  async function savedEntry(entry: JournalEntry) {
    selectEntry(entry.type, entry.id)
    setLocalEntry(entry)
    await mutate(['journal-tasks', entry.id], entry.taskLists, { revalidate: false })
  }

  function cancelCreation() {
    setCreating(false)
    setTaskDate(undefined)
  }

  function createEntry(patch: { summary?: string; body: DailyJournalBody | BoojibooJournalBody }) {
    if (!taskDate?.start || !taskDate.end || taskDate.end < taskDate.start || createPending) return
    startCreate(async () => {
      try {
        const row = await createJournalEntry(tab, taskDate.start, taskDate.end, patch)
        if ('error' in row) {
          toast.error(row.error)
          return
        }
        await savedEntry(row)
        toast.success('New entry created')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not create entry')
      }
    })
  }

  const entryControls = creating ? (
    <EntryDateForm initialStartDate={taskDate?.start} onSaved={savedEntry} onDateChange={setTaskDate} />
  ) : selected ? (
    <EntryDateForm key={`${selected.id}-${new Date(selected.entryDate).toISOString()}-${selected.entryEndDate ?? ''}`} entry={selected} onSaved={savedEntry} onDateChange={setTaskDate} />
  ) : null
  const creation = creating ? { onCreate: createEntry, onCancel: cancelCreation, pending: createPending, validDates: Boolean(taskDate?.start && taskDate.end && taskDate.end >= taskDate.start) } : undefined

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        {activityCalendarMode ? (
          <h2 className="text-lg font-semibold tracking-tight">Journal</h2>
        ) : (
          <div className="flex w-fit items-center gap-1 rounded-md border bg-card p-0.5">
            {JOURNAL_TABS.map((t) => (
              <Button key={t.value} variant={tab === t.value ? 'secondary' : 'ghost'} size="sm" disabled={createPending} onClick={() => selectEntry(t.value, entries.find((entry) => entry.type === t.value)?.id ?? null)} aria-pressed={tab === t.value}>
                {t.label}
              </Button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {byType.length > 0 && !createPending && <EntryPicker entries={byType} selectedId={selected?.id ?? null} onSelect={(id) => selectEntry(tab, id)} />}
          {tab === 'relationship' && (
            <a href="/api/journal/export" download="boojiboo-appreciations.txt" className={cn(buttonVariants({ variant: 'outline' }), 'shrink-0 whitespace-nowrap')}>
              <Download className="size-4" /> Download appreciations
            </a>
          )}
          <Button onClick={() => { const today = localToday(); setTaskDate({ start: today, end: today }); setCreating(true) }} disabled={creating} className="shrink-0 whitespace-nowrap">
            <Plus className="size-4" /> New {activityCalendarMode ? 'journal' : tab === 'daily' ? 'daily' : 'Boojiboo'} entry
          </Button>
        </div>
      </div>

      {creating || selected ? (
        <div className="flex min-w-0 flex-col gap-6">
          {tab === 'daily' ? (
            <DailyEditor key={creating ? 'new-daily' : selected!.id} entry={creating ? undefined : selected!} entryControls={entryControls} taskDate={taskDate} creation={creation} activityCalendarMode={activityCalendarMode} />
          ) : (
            <RelationshipEditor key={creating ? 'new-relationship' : selected!.id} entry={creating ? undefined : selected!} entryControls={entryControls} taskDate={taskDate} creation={creation} />
          )}
        </div>
      ) : <EmptyState tab={tab} />}
    </div>
  )
}

function EntryDateForm({ entry, initialStartDate, onSaved, onDateChange }: { entry?: JournalEntry; initialStartDate?: string; onSaved: (entry: JournalEntry) => Promise<void>; onDateChange: (date: DateSelection | undefined) => void }) {
  const [startDate, setStartDate] = useState(() => entry ? new Date(entry.entryDate).toISOString().slice(0, 10) : initialStartDate ?? '')
  const [endDate, setEndDate] = useState(entry?.entryEndDate ?? '')
  const [rangeEntry, setRangeEntry] = useState(Boolean(entry?.entryEndDate))
  const [pending, startTransition] = useTransition()
  const invalidDates = !startDate || (rangeEntry && (!endDate || endDate < startDate))
  const unchanged = entry && startDate === new Date(entry.entryDate).toISOString().slice(0, 10) && (rangeEntry ? endDate : '') === (entry.entryEndDate ?? '')

  function changeDates(start: string, end: string, range: boolean) {
    setStartDate(start)
    setEndDate(end)
    setRangeEntry(range)
    const matchesEntry = entry && start === new Date(entry.entryDate).toISOString().slice(0, 10) && (range ? end : '') === (entry.entryEndDate ?? '')
    onDateChange(matchesEntry ? undefined : { start, end: range ? end : start })
  }

  function save() {
    startTransition(async () => {
      try {
        if (!entry) return
        const row = await updateJournalEntryDates(entry.id, startDate, rangeEntry ? endDate : undefined)
        await onSaved(row)
        toast.success('Entry date saved')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not save entry date')
      }
    })
  }

  return (
    <section aria-label={entry ? 'Entry date' : 'New entry date'} className="flex flex-col gap-3 rounded-md border border-primary/15 bg-journal-2 p-4 md:p-5">
      <h3 className="font-mono text-xs uppercase tracking-widest text-primary">{entry ? 'Entry date' : 'New entry'}</h3>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">Entry day<Input type="date" value={startDate} onChange={(event) => changeDates(event.target.value, endDate, rangeEntry)} disabled={pending} /></label>
        <div className="flex items-center gap-2 pb-2">
          <Switch id="range-entry" checked={rangeEntry} onCheckedChange={(checked) => changeDates(startDate, endDate, checked)} disabled={pending} />
          <label htmlFor="range-entry" className="text-sm">Range entry</label>
        </div>
        {rangeEntry && <label className="flex flex-col gap-1 text-sm">Through<Input type="date" min={startDate} value={endDate} onChange={(event) => changeDates(startDate, event.target.value, rangeEntry)} disabled={pending} /></label>}
        {entry && <Button type="button" onClick={save} disabled={pending || invalidDates || Boolean(unchanged)}>Save date</Button>}
      </div>
      <p className="text-sm text-muted-foreground">{entry ? 'Tasks preview as you change the date. Save to move this entry and update its task snapshot.' : 'Choose a day or range for this entry. Tasks update below.'}</p>
    </section>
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
      type="button"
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

type CreationControls = {
  onCreate: (patch: { summary?: string; body: DailyJournalBody | BoojibooJournalBody }) => void
  onCancel: () => void
  pending: boolean
  validDates: boolean
}

function EditorShell({
  id,
  eyebrow,
  header,
  children,
  onSubmit,
  pending,
}: {
  id?: number
  eyebrow: string
  header: React.ReactNode
  children: React.ReactNode
  onSubmit?: () => void
  pending?: boolean
}) {
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSubmit?.() }} className="flex flex-col gap-6 rounded-lg border border-primary/20 bg-journal-1 p-4 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="font-mono text-[10px] uppercase tracking-widest text-primary">
            {eyebrow}
          </span>
          {header}
        </div>
        {id !== undefined && <ArchiveButton id={id} label="Archive entry" />}
      </div>
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-6">
        {children}
      </fieldset>
    </form>
  )
}

function CreateActions({ creation }: { creation?: CreationControls }) {
  if (!creation) return null
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={creation.pending || !creation.validDates}>{creation.pending ? 'Creating…' : 'Create entry'}</Button>
      <Button type="button" variant="outline" onClick={creation.onCancel} disabled={creation.pending}>Cancel</Button>
      <p className="text-sm text-muted-foreground">Your reflection and task snapshot will be saved together.</p>
    </div>
  )
}

function DailyEditor({ entry, entryControls, taskDate, creation, activityCalendarMode }: { entry?: JournalEntry; entryControls: React.ReactNode; taskDate?: DateSelection; creation?: CreationControls; activityCalendarMode: boolean }) {
  const initial = (entry?.body ?? {}) as Partial<DailyJournalBody>
  const [summary, setSummary] = useState(entry?.summary ?? '')
  const [body, setBody] = useState<DailyJournalBody>({ ...emptyDailyBody(), ...initial })
  const [, startTransition] = useTransition()
  const pendingSave = useRef<{ summary?: string; body?: DailyJournalBody } | null>(null)
  const saving = useRef(false)

  const persist = (patch: { summary?: string; body?: DailyJournalBody }) => {
    if (!entry) return
    pendingSave.current = { ...pendingSave.current, ...patch }
    if (saving.current) return
    saving.current = true
    startTransition(async () => {
      while (pendingSave.current) {
        const next = pendingSave.current
        pendingSave.current = null
        try {
          const saved = await saveJournalEntry(entry.id, next)
          if (!saved) throw new Error('Entry not found')
        } catch {
          pendingSave.current = Object.assign({}, next, pendingSave.current)
          saving.current = false
          toast.error('Could not save this entry. Please check the field lengths and try again.')
          return
        }
      }
      saving.current = false
    })
  }

  const updateList = (key: keyof DailyJournalBody, next: string[]) => {
    const nextBody = { ...body, [key]: next }
    setBody(nextBody)
    persist({ body: nextBody })
  }

  const updateExperiences = (experiences: NonNullable<DailyJournalBody['experiences']>) => {
    const nextBody = { ...body, experiences }
    setBody(nextBody)
    persist({ body: nextBody })
  }

  return (
    <EditorShell
      id={entry?.id}
      eyebrow={entry ? entryDateLabel(entry) : 'New entry'}
      pending={creation?.pending}
      onSubmit={creation ? () => creation.onCreate({ summary, body }) : undefined}
      header={(
        <div className="flex items-center gap-2">
          <Sparkles className="dross-spin size-4 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold tracking-tight">Daily reflection</h2>
        </div>
      )}
    >
      {entryControls}
      <JournalTasks key={entry ? `${entry.id}-${new Date(entry.entryDate).toISOString()}-${entry.entryEndDate ?? ''}` : 'new-tasks'} entry={entry} dateSelection={taskDate} />
      {activityCalendarMode ? (
        <JournalTimeCalendar
          key={`${entry?.id ?? 'new'}-${entry ? new Date(entry.entryDate).toISOString().slice(0, 10) : taskDate?.start ?? localToday()}`}
          initialStartDate={entry ? new Date(entry.entryDate).toISOString().slice(0, 10) : taskDate?.start ?? localToday()}
          initialEndDate={entry?.entryEndDate ?? taskDate?.end ?? (entry ? new Date(entry.entryDate).toISOString().slice(0, 10) : taskDate?.start ?? localToday())}
        />
      ) : (
        <TrackingEditors experiences={journalExperiencesFromBody(body)} onExperiencesChange={updateExperiences} />
      )}

      <section aria-labelledby={`day-${entry?.id ?? 'new'}-heading`} className="flex flex-col gap-5 rounded-md border border-primary/15 bg-journal-2 p-4 md:p-5">
        <div className="flex flex-col gap-2">
          <h3 id={`day-${entry?.id ?? 'new'}-heading`} className="font-mono text-xs uppercase tracking-widest text-primary">{activityCalendarMode ? 'The day' : 'Feelings & the day'}</h3>
          {!activityCalendarMode && (
            <>
              <FeelingsEditor title="Positive feelings" tone="positive" entries={body.positiveFeelings ?? []} onChange={(next) => { const nextBody = { ...body, positiveFeelings: next }; setBody(nextBody); persist({ body: nextBody }) }} />
              <FeelingsEditor title="Negative feelings" tone="negative" entries={body.negativeFeelings ?? []} onChange={(next) => { const nextBody = { ...body, negativeFeelings: next }; setBody(nextBody); persist({ body: nextBody }) }} />
            </>
          )}
          <label htmlFor={`day-${entry?.id ?? 'new'}`} className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">How did the day go?</label>
          <Input id={`day-${entry?.id ?? 'new'}`} value={summary} maxLength={4000} onChange={(e) => setSummary(e.target.value)} onBlur={() => { if (entry && summary !== (entry.summary ?? '')) persist({ summary }) }} placeholder="One line on the day overall…" />
        </div>
      </section>

      <section aria-labelledby={`lessons-${entry?.id ?? 'new'}`} className="flex flex-col gap-5 rounded-md border border-primary/20 bg-journal-3 p-4 md:p-5">
        <h3 id={`lessons-${entry?.id ?? 'new'}`} className="font-mono text-xs uppercase tracking-widest text-primary">{activityCalendarMode ? 'Additional reflections and lessons' : 'Lessons and Reflections'}</h3>
        <div className="flex flex-col gap-6">
          <ListEditor surface={4} title="Reflections about myself" items={body.reflectionsAboutMyself} onChange={(next) => updateList('reflectionsAboutMyself', next)} placeholder="What am I noticing about myself?" />
          <ListEditor surface={5} title="Reflections about my world" items={body.reflectionsAboutMyWorld} onChange={(next) => updateList('reflectionsAboutMyWorld', next)} placeholder="What am I noticing about the world around me?" />
          <ListEditor surface={6} title="What did I learn about myself?" items={body.learnedAboutMyself} onChange={(next) => updateList('learnedAboutMyself', next)} placeholder="An insight about myself…" />
          <ListEditor surface={4} title="What did I learn about the world?" items={body.learnedAboutWorld} onChange={(next) => updateList('learnedAboutWorld', next)} placeholder="An insight about the world…" />
          <ListEditor surface={5} title="What am I anxious about?" items={body.anxiousAbout} onChange={(next) => updateList('anxiousAbout', next)} placeholder="What is on my mind?" tone="negative" />
          <ListEditor surface={6} title="What am I excited about?" items={body.excitedAbout} onChange={(next) => updateList('excitedAbout', next)} placeholder="What am I looking forward to?" tone="positive" />
        </div>
      </section>
      {activityCalendarMode && (
        <>
          <ChallengeOpportunities
            pairs={body.challengeOpportunities ?? []}
            onChange={(challengeOpportunities) => {
              const nextBody = { ...body, challengeOpportunities }
              setBody(nextBody)
              persist({ body: nextBody })
            }}
          />
          <section aria-labelledby={`boojiboo-daily-${entry?.id ?? 'new'}`} className="flex flex-col gap-5 rounded-md border border-primary/20 bg-journal-3 p-4 md:p-5">
        <h3 id={`boojiboo-daily-${entry?.id ?? 'new'}`} className="font-mono text-xs uppercase tracking-widest text-primary">Boojiboo reflection</h3>
        <div className="flex flex-col gap-4">
          <ListEditor surface={3} title="What went well" items={body.wentWell ?? []} onChange={(next) => updateList('wentWell', next)} placeholder="A good moment…" />
          <ListEditor surface={4} title="What went bad" items={body.wentBad ?? []} onChange={(next) => updateList('wentBad', next)} placeholder="A difficult moment…" />
          <ListEditor surface={5} title="What I did well" items={body.didWell ?? []} onChange={(next) => updateList('didWell', next)} placeholder="Something I handled well…" />
          <ListEditor surface={6} title="What I can accept about her" items={body.canAccept ?? []} onChange={(next) => updateList('canAccept', next)} placeholder="Something I can make peace with…" />
          <ListEditor surface={7} title="What I can&apos;t accept about her" items={body.cannotAccept ?? []} onChange={(next) => updateList('cannotAccept', next)} placeholder="A real boundary or dealbreaker…" />
          <ListEditor surface={4} title="What I can improve" items={body.canImprove ?? []} onChange={(next) => updateList('canImprove', next)} placeholder="Something I want to work on…" />
          <ListEditor surface={5} title="Things I appreciate about Boojiboo" items={body.appreciations ?? []} onChange={(next) => updateList('appreciations', next)} placeholder="Something I appreciate…" tone="positive" />
        </div>
          </section>
        </>
      )}
      <CreateActions creation={creation} />
    </EditorShell>
  )
}

function ChallengeOpportunities({ pairs, onChange }: {
  pairs: { challenge: string; opportunity: string }[]
  onChange: (pairs: { challenge: string; opportunity: string }[]) => void
}) {
  const [challenge, setChallenge] = useState('')
  const [pending, startTransition] = useTransition()

  function addChallenge() {
    const value = challenge.trim()
    if (!value || pending || pairs.length >= 200) return
    startTransition(async () => {
      try {
        const pair = await generateChallengeOpportunity(value)
        onChange([...pairs, pair])
        setChallenge('')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not generate an opportunity')
      }
    })
  }

  return (
    <section aria-labelledby="challenge-opportunities-heading" className="flex flex-col gap-4 rounded-md border border-primary/20 bg-journal-2 p-4 md:p-5">
      <div className="flex flex-col gap-1">
        <h3 id="challenge-opportunities-heading" className="font-mono text-xs uppercase tracking-widest text-primary">Challenges and opportunities</h3>
        <p className="text-sm text-muted-foreground">Add a challenge and AI will suggest a realistic, constructive contrast.</p>
      </div>
      {pairs.length > 0 && (
        <ul className="flex flex-col gap-3">
          {pairs.map((pair, index) => (
            <li key={`${pair.challenge}-${index}`} className="flex items-start gap-3 rounded-md border border-primary/15 bg-journal-7 p-3">
              <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm leading-relaxed">
                <p><span className="font-medium">Challenge:</span> {pair.challenge}</p>
                <p><span className="font-medium">Opportunity:</span> {pair.opportunity}</p>
              </div>
              <button type="button" onClick={() => onChange(pairs.filter((_, i) => i !== index))} aria-label="Remove challenge and opportunity" className="shrink-0 rounded p-1 text-muted-foreground hover:text-destructive">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {pairs.length < 200 && (
        <div className="flex items-center gap-2">
          <Input
            value={challenge}
            maxLength={500}
            disabled={pending}
            onChange={(event) => setChallenge(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                event.preventDefault()
                addChallenge()
              }
            }}
            placeholder="What challenge are you facing?"
            aria-label="Challenge"
          />
          <Button type="button" variant="outline" onClick={addChallenge} disabled={pending || !challenge.trim()}>
            {pending ? 'Finding contrast…' : 'Add challenge'}
          </Button>
        </div>
      )}
    </section>
  )
}

function RelationshipEditor({ entry, entryControls, taskDate, creation }: { entry?: JournalEntry; entryControls: React.ReactNode; taskDate?: DateSelection; creation?: CreationControls }) {
  const initial = (entry?.body ?? {}) as Partial<BoojibooJournalBody>
  const [body, setBody] = useState<BoojibooJournalBody>({ ...emptyRelationshipBody(), ...initial })
  const [, startTransition] = useTransition()

  const updateList = (key: keyof BoojibooJournalBody, next: string[]) => {
    const nextBody = { ...body, [key]: next }
    setBody(nextBody)
    if (entry) {
      startTransition(async () => {
        await saveJournalEntry(entry.id, { body: nextBody })
      })
    }
  }

  return (
    <EditorShell
      id={entry?.id}
      eyebrow={entry ? entryDateLabel(entry) : 'New entry'}
      pending={creation?.pending}
      onSubmit={creation ? () => creation.onCreate({ body }) : undefined}
      header={(
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="dross-spin size-4 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold tracking-tight">Boojiboo</h2>
        </div>
      )}
    >
      {entryControls}
      <JournalTasks key={entry ? `${entry.id}-${new Date(entry.entryDate).toISOString()}-${entry.entryEndDate ?? ''}` : 'new-tasks'} entry={entry} dateSelection={taskDate} />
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
      <CreateActions creation={creation} />
    </EditorShell>
  )
}
