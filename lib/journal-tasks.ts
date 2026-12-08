import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db'
import { journalEntries, tasks, taskStatusHistory } from '@/lib/db/schema'

async function getEntry(userId: string, rawId: number) {
  const id = z.number().int().positive().parse(rawId)
  const [entry] = await db.select().from(journalEntries).where(and(
    eq(journalEntries.id, id), eq(journalEntries.userId, userId), isNull(journalEntries.archivedAt),
  ))
  if (!entry) throw new Error('Journal entry not found')
  const startDay = entry.entryDate.toISOString().slice(0, 10)
  const endDay = entry.entryEndDate ?? startDay
  const start = new Date(`${startDay}T00:00:00.000Z`)
  const end = new Date(`${endDay}T00:00:00.000Z`)
  end.setUTCDate(end.getUTCDate() + 1)
  return { startDay, endDay, start, end }
}

export async function getJournalTaskLists(userId: string, entryId: number) {
  const { start, end } = await getEntry(userId, entryId)
  const owned = eq(tasks.userId, userId)
  const selection = { id: tasks.id, title: tasks.title, dueAt: tasks.dueAt, status: tasks.status }
  const [added, done, overdue] = await Promise.all([
    db.select(selection).from(tasks).where(and(owned, gte(tasks.createdAt, start), lt(tasks.createdAt, end))),
    db.select(selection).from(tasks).where(and(owned, sql`exists (
      select 1 from ${taskStatusHistory} h where h.task_id = ${tasks.id} and h."userId" = ${userId}
      and h.status = 'done' and h.occurred_at >= ${start} and h.occurred_at < ${end}
    )`)),
    db.select(selection).from(tasks).where(and(owned, lt(tasks.createdAt, end), gte(tasks.dueAt, start), lt(tasks.dueAt, end), sql`(
      select h.status from ${taskStatusHistory} h where h.task_id = ${tasks.id} and h."userId" = ${userId}
      and h.occurred_at < ${end} order by h.occurred_at desc, h.id desc limit 1
    ) in ('not_started', 'doing')`)),
  ])
  return { added, done, overdue }
}

export async function createJournalTask(userId: string, raw: { entryId: number; title: string; day: string; list: 'added' | 'done' | 'overdue' }) {
  const data = z.object({ entryId: z.number().int().positive(), title: z.string().trim().min(1).max(200), day: z.iso.date(), list: z.enum(['added', 'done', 'overdue']) }).parse(raw)
  const { startDay, endDay } = await getEntry(userId, data.entryId)
  if (data.day < startDay || data.day > endDay) throw new Error('Choose a day within the journal entry range.')
  const createdAt = new Date(`${data.day}T12:00:00.000Z`)
  const [task] = await db.insert(tasks).values({ userId, title: data.title, status: data.list === 'done' ? 'done' : 'not_started', createdAt, updatedAt: createdAt, dueAt: data.list === 'overdue' ? createdAt : null }).returning()
  return task
}
