'use server'

import { and, asc, eq, gt, lt } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db, ensureJournalTimeEventsTable } from '@/lib/db'
import { journalTimeEvents } from '@/lib/db/schema'
import { getUserId } from '@/lib/session'

const isoDateTime = z.iso.datetime({ offset: true })
const eventInput = z.object({
  kind: z.enum(['activity', 'interaction']),
  title: z.string().trim().min(1).max(200),
  people: z.array(z.string().trim().min(1).max(200)).max(50),
  notes: z.string().trim().max(8000),
  feeling: z.string().trim().max(4000),
  learning: z.string().trim().max(8000),
  followUpActions: z.array(z.string().trim().min(1).max(500)).max(100),
  startAt: isoDateTime,
  endAt: isoDateTime,
}).refine((event) => new Date(event.endAt) > new Date(event.startAt), {
  message: 'End time must be after start time.',
})

export async function getJournalTimeEvents(rawStart: string, rawEnd: string) {
  const userId = await getUserId()
  const start = isoDateTime.parse(rawStart)
  const end = isoDateTime.parse(rawEnd)
  if (new Date(end) <= new Date(start)) throw new Error('Invalid calendar range.')
  await ensureJournalTimeEventsTable()
  return db.select().from(journalTimeEvents).where(and(
    eq(journalTimeEvents.userId, userId),
    lt(journalTimeEvents.startAt, new Date(end)),
    gt(journalTimeEvents.endAt, new Date(start)),
  )).orderBy(asc(journalTimeEvents.startAt))
}

export async function createJournalTimeEvent(raw: unknown) {
  const userId = await getUserId()
  const input = eventInput.parse(raw)
  await ensureJournalTimeEventsTable()
  const [event] = await db.insert(journalTimeEvents).values({
    userId,
    kind: input.kind,
    title: input.title,
    people: input.people,
    notes: input.notes,
    feeling: input.feeling,
    learning: input.learning,
    followUpActions: input.followUpActions,
    startAt: new Date(input.startAt),
    endAt: new Date(input.endAt),
  }).returning()
  revalidatePath('/journal-v2')
  return event
}

export async function updateJournalTimeEvent(rawId: number, raw: unknown) {
  const userId = await getUserId()
  const id = z.number().int().positive().parse(rawId)
  const input = eventInput.parse(raw)
  await ensureJournalTimeEventsTable()
  const [event] = await db.update(journalTimeEvents).set({
    kind: input.kind,
    title: input.title,
    people: input.people,
    notes: input.notes,
    feeling: input.feeling,
    learning: input.learning,
    followUpActions: input.followUpActions,
    startAt: new Date(input.startAt),
    endAt: new Date(input.endAt),
    updatedAt: new Date(),
  }).where(and(
    eq(journalTimeEvents.id, id),
    eq(journalTimeEvents.userId, userId),
  )).returning()
  if (!event) throw new Error('Time slot not found.')
  revalidatePath('/journal-v2')
  return event
}

export async function deleteJournalTimeEvent(rawId: number) {
  const userId = await getUserId()
  const id = z.number().int().positive().parse(rawId)
  await ensureJournalTimeEventsTable()
  await db.delete(journalTimeEvents).where(and(
    eq(journalTimeEvents.id, id),
    eq(journalTimeEvents.userId, userId),
  ))
  revalidatePath('/journal-v2')
}
