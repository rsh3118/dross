'use client'

import { useMemo, useState, useTransition } from 'react'
import useSWR from 'swr'
import { ArrowLeft, ArrowRight, CalendarClock, Clock3, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { createJournalTimeEvent, deleteJournalTimeEvent, getJournalTimeEvents } from '@/app/actions/journal-time-events'
import type { JournalTimeEvent } from '@/lib/db/schema'

const HOUR_HEIGHT = 60
const DAY_HEIGHT = HOUR_HEIGHT * 24
const dayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function addDays(date: Date, amount: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

function atLocalMidnight(key: string) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function localDateTimeValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function dateTimeInput(date: string, hour: number) {
  const start = atLocalMidnight(date)
  start.setHours(hour, 0, 0, 0)
  return localDateTimeValue(start)
}

function localIso(date: Date) {
  return date.toISOString()
}

function intervalForDay(event: JournalTimeEvent, dayStart: Date) {
  const start = new Date(event.startAt).getTime()
  const end = new Date(event.endAt).getTime()
  const dayStartMs = dayStart.getTime()
  const dayEndMs = addDays(dayStart, 1).getTime()
  const clippedStart = Math.max(start, dayStartMs)
  const clippedEnd = Math.min(end, dayEndMs)
  return {
    start: (clippedStart - dayStartMs) / 60_000,
    end: (clippedEnd - dayStartMs) / 60_000,
    startsBefore: start < dayStartMs,
    endsAfter: end > dayEndMs,
  }
}

function layoutEvents(events: JournalTimeEvent[], dayStart: Date) {
  const intervals = events.map((event) => ({ event, ...intervalForDay(event, dayStart) }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const laneEnds: number[] = []
  const arranged = intervals.map((item) => {
    let lane = laneEnds.findIndex((end) => end <= item.start)
    if (lane < 0) lane = laneEnds.length
    laneEnds[lane] = item.end
    return { ...item, lane }
  })
  return arranged.map((item) => ({ ...item, laneCount: laneEnds.length }))
}

export function JournalTimeCalendar() {
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()))
  const [showForm, setShowForm] = useState(false)
  const [kind, setKind] = useState<'activity' | 'interaction'>('activity')
  const [title, setTitle] = useState('')
  const [person, setPerson] = useState('')
  const [details, setDetails] = useState('')
  const [startsAt, setStartsAt] = useState(() => dateTimeInput(dateKey(new Date()), 9))
  const [endsAt, setEndsAt] = useState(() => dateTimeInput(dateKey(new Date()), 10))
  const [pending, startTransition] = useTransition()

  const days = useMemo(() => [-1, 0, 1].map((offset) => addDays(atLocalMidnight(selectedDate), offset)), [selectedDate])
  const rangeStart = days[0]
  const rangeEnd = addDays(days[2], 1)
  const { data: events = [], mutate, isLoading } = useSWR(
    ['journal-time-events', localIso(rangeStart), localIso(rangeEnd)],
    () => getJournalTimeEvents(localIso(rangeStart), localIso(rangeEnd)),
  )

  const eventsByDay = useMemo(() => new Map(days.map((day) => {
    const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
    const dayEnd = addDays(dayStart, 1)
    return [dateKey(day), events.filter((event) => new Date(event.startAt) < dayEnd && new Date(event.endAt) > dayStart)] as const
  })), [days, events])

  function changeDay(next: string) {
    if (!next) return
    setSelectedDate(next)
    setStartsAt(dateTimeInput(next, 9))
    setEndsAt(dateTimeInput(next, 10))
  }

  function saveEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const start = new Date(startsAt)
    const end = new Date(endsAt)
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      toast.error('Choose an end time after the start time.')
      return
    }
    startTransition(async () => {
      try {
        await createJournalTimeEvent({ kind, title, person: person || null, details, startAt: start.toISOString(), endAt: end.toISOString() })
        await mutate()
        setTitle('')
        setPerson('')
        setDetails('')
        setShowForm(false)
        toast.success('Time slot added')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not add this time slot')
      }
    })
  }

  function removeEvent(id: number) {
    startTransition(async () => {
      try {
        await deleteJournalTimeEvent(id)
        await mutate()
        toast.success('Time slot removed')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not remove this time slot')
      }
    })
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => changeDay(dateKey(addDays(atLocalMidnight(selectedDate), -1)))}><ArrowLeft /></Button>
          <label className="flex items-center gap-2 text-sm font-medium">
            <span className="sr-only">Choose focus day</span>
            <Input type="date" value={selectedDate} onChange={(event) => changeDay(event.target.value)} className="w-auto" />
          </label>
          <Button variant="outline" size="icon" aria-label="Next day" onClick={() => changeDay(dateKey(addDays(atLocalMidnight(selectedDate), 1)))}><ArrowRight /></Button>
          <Button variant="ghost" size="sm" onClick={() => changeDay(dateKey(new Date()))}>Today</Button>
        </div>
        <Button onClick={() => setShowForm((open) => !open)} aria-expanded={showForm}>
          {showForm ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
          {showForm ? 'Close form' : 'Add time slot'}
        </Button>
      </div>

      {showForm && (
        <form onSubmit={saveEvent} className="flex flex-col gap-4 rounded-lg border border-primary/30 bg-card p-4 md:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium">
              Type
              <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
                <option value="activity">Activity</option>
                <option value="interaction">Interaction</option>
              </select>
            </label>
            <label className="flex-[2] flex flex-col gap-1.5 text-sm font-medium">
              {kind === 'activity' ? 'What happened?' : 'Interaction'}
              <Input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={kind === 'activity' ? 'e.g. Morning walk, focused work' : 'e.g. Dinner with Maya'} />
            </label>
            {kind === 'interaction' && (
              <label className="flex-1 flex flex-col gap-1.5 text-sm font-medium">
                With
                <Input maxLength={200} value={person} onChange={(event) => setPerson(event.target.value)} placeholder="Person" />
              </label>
            )}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium">Starts<Input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
            <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium">Ends<Input required type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Details
            <Textarea maxLength={8000} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="What stood out? Add context, feelings, or anything you want to remember." rows={3} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending || !title.trim() || new Date(endsAt) <= new Date(startsAt)}>{pending ? 'Saving…' : 'Save time slot'}</Button>
            <p className="text-xs text-muted-foreground">Overlapping time slots are allowed.</p>
          </div>
        </form>
      )}

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <CalendarClock className="size-4 text-primary" aria-hidden="true" />
        <span>Showing the focus day with one day of context on either side.</span>
        {isLoading && <span aria-live="polite">Loading events…</span>}
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <div className="flex min-w-[780px]">
          <div className="w-14 shrink-0 border-r bg-muted/20 pt-14">
            {Array.from({ length: 24 }, (_, hour) => (
              <div key={hour} className="relative h-[60px] pr-2 text-right font-mono text-[10px] text-muted-foreground">
                <span className="absolute -top-2 right-2">{hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`}</span>
              </div>
            ))}
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-3 divide-x">
            {days.map((day, index) => {
              const key = dateKey(day)
              const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
              const dayEvents = eventsByDay.get(key) ?? []
              const positioned = layoutEvents(dayEvents, dayStart)
              const focus = index === 1
              return (
                <section key={key} aria-label={dayFormatter.format(day)} className={cn('min-w-[240px]', focus && 'bg-primary/[0.025]')}>
                  <header className="sticky top-14 z-10 flex h-14 flex-col justify-center border-b bg-card/95 px-3 backdrop-blur">
                    <span className={cn('font-mono text-[10px] uppercase tracking-widest', focus ? 'text-primary' : 'text-muted-foreground')}>{index === 0 ? 'Previous day' : index === 1 ? 'Focus day' : 'Next day'}</span>
                    <h2 className="text-sm font-semibold">{dayFormatter.format(day)}</h2>
                  </header>
                  <div className="relative" style={{ height: DAY_HEIGHT, backgroundImage: 'linear-gradient(to bottom, transparent 59px, var(--border) 60px)', backgroundSize: `100% ${HOUR_HEIGHT}px` }}>
                    {positioned.map(({ event, start, end, startsBefore, endsAfter, lane, laneCount }) => {
                      const top = start * HOUR_HEIGHT / 60
                      const height = Math.max(34, (end - start) * HOUR_HEIGHT / 60)
                      const startLabel = startsBefore ? 'Continued' : timeFormatter.format(new Date(event.startAt))
                      const endLabel = endsAfter ? 'Continues' : timeFormatter.format(new Date(event.endAt))
                      return (
                        <article key={event.id} className={cn('absolute overflow-hidden rounded-md border p-1.5 text-xs shadow-sm', event.kind === 'interaction' ? 'border-accent/50 bg-accent/10' : 'border-primary/40 bg-primary/10')} style={{ top, height, left: `calc(${lane * (100 / laneCount)}% + 4px)`, width: `calc(${100 / laneCount}% - 8px)` }}>
                          <div className="flex items-start justify-between gap-1">
                            <h3 className="min-w-0 truncate font-semibold">{event.title}</h3>
                            <button type="button" onClick={() => removeEvent(event.id)} aria-label={`Remove ${event.title}`} disabled={pending} className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              <Trash2 className="size-3" />
                            </button>
                          </div>
                          <p className="flex items-center gap-1 font-mono text-[10px] text-muted-foreground"><Clock3 className="size-3" />{startLabel}–{endLabel}</p>
                          {event.person && <p className="truncate text-muted-foreground">With {event.person}</p>}
                          {event.details && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-muted-foreground">{event.details}</p>}
                        </article>
                      )
                    })}
                  </div>
                  {dayEvents.length === 0 && !isLoading && <p className="sr-only">No time slots on {dayFormatter.format(day)}</p>}
                </section>
              )
            })}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Events can cross midnight. They appear on every day they overlap, including the previous and following day.</p>
    </section>
  )
}
