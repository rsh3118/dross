'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import useSWR from 'swr'
import { ArrowLeft, ArrowRight, CalendarClock, Clock3, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { ListEditor } from '@/components/journal/list-editor'
import { createJournalTimeEvent, deleteJournalTimeEvent, getJournalTimeEvents, updateJournalTimeEvent } from '@/app/actions/journal-time-events'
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

function formatDuration(startValue: string, endValue: string) {
  const start = new Date(startValue).getTime()
  const end = new Date(endValue).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return ''
  const totalMinutes = Math.floor((end - start) / 60_000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  return [
    days ? `${days} ${days === 1 ? 'day' : 'days'}` : '',
    hours ? `${hours} hr` : '',
    minutes ? `${minutes} min` : '',
  ].filter(Boolean).join(' ')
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

export function JournalTimeCalendar({ initialStartDate, initialEndDate }: { initialStartDate?: string; initialEndDate?: string }) {
  const today = dateKey(new Date())
  const initialStart = initialStartDate ?? today
  const initialEnd = initialEndDate ?? initialStart
  const [selectedStart, setSelectedStart] = useState(initialStart)
  const [selectedEnd, setSelectedEnd] = useState(initialEnd)
  const [formOpen, setFormOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<JournalTimeEvent | null>(null)
  const [kind, setKind] = useState<'activity' | 'interaction'>('activity')
  const [title, setTitle] = useState('')
  const [people, setPeople] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const [feeling, setFeeling] = useState('')
  const [learning, setLearning] = useState('')
  const [followUpActions, setFollowUpActions] = useState<string[]>([])
  const [startsAt, setStartsAt] = useState(() => dateTimeInput(initialStart, 9))
  const [endsAt, setEndsAt] = useState(() => dateTimeInput(initialStart, 10))
  const [pending, startTransition] = useTransition()
  const calendarGridRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ startDay: string; endDay: string; startMinute: number; endMinute: number } | null>(null)
  const [drag, setDrag] = useState<{ startDay: string; endDay: string; startMinute: number; endMinute: number } | null>(null)

  const days = useMemo(() => {
    const selectedDays: Date[] = []
    const lastSelected = atLocalMidnight(selectedEnd)
    for (let day = atLocalMidnight(selectedStart); dateKey(day) <= selectedEnd; day = addDays(day, 1)) {
      selectedDays.push(day)
    }
    return [addDays(selectedDays[0], -1), ...selectedDays, addDays(lastSelected, 1)]
  }, [selectedStart, selectedEnd])
  const rangeStart = days[0]
  const rangeEnd = addDays(days[days.length - 1], 1)
  const selectedDayCount = days.length - 2
  const { data: events = [], mutate, isLoading } = useSWR(
    ['journal-time-events', localIso(rangeStart), localIso(rangeEnd)],
    () => getJournalTimeEvents(localIso(rangeStart), localIso(rangeEnd)),
  )

  const eventsByDay = useMemo(() => new Map(days.map((day) => {
    const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
    const dayEnd = addDays(dayStart, 1)
    return [dateKey(day), events.filter((event) => new Date(event.startAt) < dayEnd && new Date(event.endAt) > dayStart)] as const
  })), [days, events])

  function changeStart(next: string) {
    if (!next) return
    setSelectedStart(next)
    if (next > selectedEnd) setSelectedEnd(next)
  }

  function changeEnd(next: string) {
    if (!next) return
    setSelectedEnd(next)
    if (next < selectedStart) setSelectedStart(next)
  }

  function shiftRange(direction: -1 | 1) {
    const daysToMove = selectedDayCount * direction
    setSelectedStart(dateKey(addDays(atLocalMidnight(selectedStart), daysToMove)))
    setSelectedEnd(dateKey(addDays(atLocalMidnight(selectedEnd), daysToMove)))
  }

  function changeToToday() {
    setSelectedStart(today)
    setSelectedEnd(today)
    setStartsAt(dateTimeInput(today, 9))
    setEndsAt(dateTimeInput(today, 10))
  }

  function openCreateForm() {
    setEditingEvent(null)
    setKind('activity')
    setTitle('')
    setPeople([])
    setNotes('')
    setFeeling('')
    setLearning('')
    setFollowUpActions([])
    setStartsAt(dateTimeInput(selectedStart, 9))
    setEndsAt(dateTimeInput(selectedStart, 10))
    setFormOpen(true)
  }

  function openEditForm(event: JournalTimeEvent) {
    setEditingEvent(event)
    setKind(event.kind)
    setTitle(event.title)
    setPeople(event.people ?? [])
    setNotes(event.notes ?? '')
    setFeeling(event.feeling ?? '')
    setLearning(event.learning ?? '')
    setFollowUpActions(event.followUpActions ?? [])
    setStartsAt(localDateTimeValue(new Date(event.startAt)))
    setEndsAt(localDateTimeValue(new Date(event.endAt)))
    setFormOpen(true)
  }

  function closeEventForm() {
    if (pending) return
    setFormOpen(false)
    setEditingEvent(null)
  }

  function saveEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const start = new Date(startsAt)
    const end = new Date(endsAt)
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      toast.error('Choose an end time after the start time.')
      return
    }
    const input = { kind, title, people, notes, feeling, learning, followUpActions, startAt: start.toISOString(), endAt: end.toISOString() }
    startTransition(async () => {
      try {
        if (editingEvent) {
          await updateJournalTimeEvent(editingEvent.id, input)
        } else {
          await createJournalTimeEvent(input)
        }
        await mutate()
        setTitle('')
        setPeople([])
        setNotes('')
        setFeeling('')
        setLearning('')
        setFollowUpActions([])
        setFormOpen(false)
        setEditingEvent(null)
        toast.success(editingEvent ? 'Time slot updated' : 'Time slot added')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not save this time slot')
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

  function pointerPosition(event: React.PointerEvent<HTMLDivElement>) {
    const columns = Array.from(calendarGridRef.current?.querySelectorAll<HTMLElement>('[data-day-key]') ?? [])
    const column = columns.find((candidate) => {
      const bounds = candidate.getBoundingClientRect()
      return event.clientX >= bounds.left && event.clientX <= bounds.right
    }) ?? columns.reduce<HTMLElement | null>((closest, candidate) => {
      if (!closest) return candidate
      const bounds = candidate.getBoundingClientRect()
      const closestBounds = closest.getBoundingClientRect()
      return Math.abs(event.clientX - bounds.left) < Math.abs(event.clientX - closestBounds.left) ? candidate : closest
    }, null)
    if (!column) return null
    const bounds = column.getBoundingClientRect()
    const rawMinute = ((event.clientY - bounds.top - 56) / DAY_HEIGHT) * 24 * 60
    return {
      day: column.dataset.dayKey!,
      minute: Math.max(0, Math.min(24 * 60, Math.floor(rawMinute / 15) * 15)),
    }
  }

  function beginSlotDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !(event.target instanceof Element) || !event.target.closest('[data-time-surface]')) return
    const position = pointerPosition(event)
    if (!position) return
    const startMinute = Math.min(24 * 60 - 15, position.minute)
    const next = { startDay: position.day, endDay: position.day, startMinute, endMinute: startMinute }
    dragRef.current = next
    setDrag(next)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveSlotDrag(event: React.PointerEvent<HTMLDivElement>) {
    const active = dragRef.current
    const position = pointerPosition(event)
    if (!active || !position) return
    const next = { ...active, endDay: position.day, endMinute: position.minute }
    dragRef.current = next
    setDrag(next)
  }

  function cancelSlotDrag() {
    dragRef.current = null
    setDrag(null)
  }

  function finishSlotDrag(event: React.PointerEvent<HTMLDivElement>) {
    const active = dragRef.current
    const position = pointerPosition(event)
    if (!active || !position) return
    const start = atLocalMidnight(active.startDay)
    start.setMinutes(active.startMinute)
    const end = atLocalMidnight(position.day)
    end.setMinutes(position.minute)
    const startMs = Math.min(start.getTime(), end.getTime())
    const endMs = Math.max(start.getTime(), end.getTime())
    const finalStart = new Date(startMs)
    const finalEnd = new Date(endMs - startMs < 15 * 60_000 ? startMs + 30 * 60_000 : endMs)
    setEditingEvent(null)
    setKind('activity')
    setTitle('')
    setPeople([])
    setNotes('')
    setFeeling('')
    setLearning('')
    setFollowUpActions([])
    setStartsAt(localDateTimeValue(finalStart))
    setEndsAt(localDateTimeValue(finalEnd))
    setFormOpen(true)
    dragRef.current = null
    setDrag(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-end gap-2">
          <Button variant="outline" size="icon" aria-label="Previous selected range" onClick={() => shiftRange(-1)}><ArrowLeft /></Button>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            From
            <Input aria-label="Range start" type="date" value={selectedStart} onChange={(event) => changeStart(event.target.value)} className="w-auto" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Through
            <Input aria-label="Range end" type="date" value={selectedEnd} onChange={(event) => changeEnd(event.target.value)} className="w-auto" />
          </label>
          <Button variant="outline" size="icon" aria-label="Next selected range" onClick={() => shiftRange(1)}><ArrowRight /></Button>
          <Button variant="ghost" size="sm" onClick={changeToToday}>Today</Button>
        </div>
        <Button onClick={openCreateForm} aria-expanded={formOpen}>
          <Plus data-icon="inline-start" />
          Add time slot
        </Button>
      </div>

      <Dialog open={formOpen} onOpenChange={(open) => {
        if (pending) return
        setFormOpen(open)
        if (!open) setEditingEvent(null)
      }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingEvent ? 'Edit time slot' : 'Add time slot'}</DialogTitle>
            <DialogDescription>
              Add an activity, reflect on it, and capture any next steps. Overlapping time slots are allowed.
            </DialogDescription>
          </DialogHeader>
          <form id="journal-time-event-form" onSubmit={saveEvent} className="flex flex-col gap-5">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="journal-event-title">Activity or interaction</FieldLabel>
                <Input id="journal-event-title" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Morning walk, focused work, dinner with Maya" />
              </Field>
              <ListEditor title="With (optional)" items={people} onChange={setPeople} placeholder="Add a person…" maxItems={50} maxEntryLength={200} />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="journal-event-start">Starts</FieldLabel>
                  <Input id="journal-event-start" required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="journal-event-end">Ends</FieldLabel>
                  <Input id="journal-event-end" required type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="journal-event-duration">Duration</FieldLabel>
                  <Input id="journal-event-duration" readOnly aria-readonly="true" value={formatDuration(startsAt, endsAt)} placeholder="Set start and end" />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="journal-event-notes">Notes (optional)</FieldLabel>
                <Textarea id="journal-event-notes" maxLength={8000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Anything you want to remember." rows={4} />
              </Field>
              <Field>
                <FieldLabel htmlFor="journal-event-feeling">How did it feel?</FieldLabel>
                <Textarea id="journal-event-feeling" maxLength={4000} value={feeling} onChange={(event) => setFeeling(event.target.value)} placeholder="Describe how the experience felt." rows={3} />
              </Field>
              <Field>
                <FieldLabel htmlFor="journal-event-learning">What did you learn? (optional)</FieldLabel>
                <Textarea id="journal-event-learning" maxLength={8000} value={learning} onChange={(event) => setLearning(event.target.value)} placeholder="Capture an insight or takeaway." rows={3} />
              </Field>
              <ListEditor title="Follow-up action items (optional)" items={followUpActions} onChange={setFollowUpActions} placeholder="Add an action item…" maxItems={100} maxEntryLength={500} />
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeEventForm} disabled={pending}>Cancel</Button>
              <Button type="submit" disabled={pending || !title.trim() || new Date(endsAt) <= new Date(startsAt)}>
                {pending ? 'Saving…' : editingEvent ? 'Save changes' : 'Save time slot'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <CalendarClock className="size-4 text-primary" aria-hidden="true" />
        <span>Showing {selectedDayCount} selected {selectedDayCount === 1 ? 'day' : 'days'} with one context day on either side ({days.length} days total).</span>
        {isLoading && <span aria-live="polite">Loading events…</span>}
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <div className="flex" style={{ minWidth: 56 + days.length * 240 }}>
          <div className="w-14 shrink-0 border-r bg-muted/20 pt-14">
            {Array.from({ length: 24 }, (_, hour) => (
              <div key={hour} className="relative h-[60px] pr-2 text-right font-mono text-[10px] text-muted-foreground">
                <span className="absolute -top-2 right-2">{hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`}</span>
              </div>
            ))}
          </div>
              <div
                ref={calendarGridRef}
                className="grid min-w-0 flex-1 divide-x"
                style={{ gridTemplateColumns: `repeat(${days.length}, minmax(240px, 1fr))` }}
                onPointerDown={beginSlotDrag}
                onPointerMove={moveSlotDrag}
                onPointerUp={finishSlotDrag}
                onPointerCancel={cancelSlotDrag}
              >
                {days.map((day, index) => {
              const key = dateKey(day)
              const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
              const dayEvents = eventsByDay.get(key) ?? []
              const positioned = layoutEvents(dayEvents, dayStart)
              const focus = key >= selectedStart && key <= selectedEnd
              const contextLabel = index === 0 ? 'Previous context' : index === days.length - 1 ? 'Next context' : 'Selected range'
              return (
                <section key={key} data-day-key={key} aria-label={dayFormatter.format(day)} className={cn('min-w-[240px]', focus && 'bg-primary/[0.025]')}>
                  <header className="sticky top-14 z-10 flex h-14 flex-col justify-center border-b bg-card/95 px-3 backdrop-blur">
                    <span className={cn('font-mono text-[10px] uppercase tracking-widest', focus ? 'text-primary' : 'text-muted-foreground')}>{contextLabel}</span>
                    <h2 className="text-sm font-semibold">{dayFormatter.format(day)}</h2>
                  </header>
                  <div
                    data-time-surface
                    className="relative touch-none select-none"
                    style={{ height: DAY_HEIGHT, backgroundImage: 'linear-gradient(to bottom, transparent 59px, var(--border) 60px)', backgroundSize: `100% ${HOUR_HEIGHT}px` }}
                    aria-label={`Drag to create a time slot on ${dayFormatter.format(day)}`}
                  >
                    {drag && key >= (drag.startDay < drag.endDay ? drag.startDay : drag.endDay) && key <= (drag.startDay > drag.endDay ? drag.startDay : drag.endDay) && (() => {
                      const firstDay = drag.startDay < drag.endDay ? drag.startDay : drag.endDay
                      const lastDay = drag.startDay > drag.endDay ? drag.startDay : drag.endDay
                      const top = key === firstDay ? (drag.startDay === firstDay ? drag.startMinute : drag.endMinute) : 0
                      const bottom = key === lastDay ? (drag.endDay === lastDay ? drag.endMinute : drag.startMinute) : 24 * 60
                      const upper = Math.min(top, bottom)
                      const lower = Math.max(top, bottom)
                      return <div className="pointer-events-none absolute left-1 right-1 z-20 rounded border-2 border-primary bg-primary/15" style={{ top: upper / 60 * HOUR_HEIGHT, height: Math.max(15, (lower - upper) / 60 * HOUR_HEIGHT) }} aria-hidden="true" />
                    })()}
                    {positioned.map(({ event, start, end, startsBefore, endsAfter, lane, laneCount }) => {
                      const top = start * HOUR_HEIGHT / 60
                      const height = Math.max(34, (end - start) * HOUR_HEIGHT / 60)
                      const startLabel = startsBefore ? 'Continued' : timeFormatter.format(new Date(event.startAt))
                      const endLabel = endsAfter ? 'Continues' : timeFormatter.format(new Date(event.endAt))
                      return (
                        <article key={event.id} onPointerDown={(pointerEvent) => pointerEvent.stopPropagation()} className="absolute overflow-hidden rounded-md border border-primary/40 bg-primary/10 text-xs shadow-sm" style={{ top, height, left: `calc(${lane * (100 / laneCount)}% + 4px)`, width: `calc(${100 / laneCount}% - 8px)` }}>
                          <button type="button" onClick={() => openEditForm(event)} aria-label={`Edit ${event.title}, ${startLabel} to ${endLabel}`} className="flex h-full w-full flex-col gap-0.5 overflow-hidden p-1.5 pr-6 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                            <h3 className="w-full truncate font-semibold">{event.title}</h3>
                            <p className="flex items-center gap-1 font-mono text-[10px] text-muted-foreground"><Clock3 className="size-3" />{startLabel}–{endLabel}</p>
                            {event.people.length > 0 && <p className="w-full truncate text-muted-foreground">With {event.people.join(', ')}</p>}
                            {event.notes && <p className="w-full line-clamp-3 whitespace-pre-wrap text-muted-foreground">{event.notes}</p>}
                          </button>
                          <button type="button" onClick={() => removeEvent(event.id)} aria-label={`Remove ${event.title}`} disabled={pending} className="absolute right-1 top-1 rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <Trash2 className="size-3" />
                          </button>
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
      <p className="text-sm text-muted-foreground">Time slots are saved to your journal and remain visible when you revisit these dates or choose a range that overlaps them. Events can cross midnight and appear on every day they overlap.</p>
    </section>
  )
}
