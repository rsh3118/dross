import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db'
import { journalEntries, tasks, taskStatusHistory, type JournalTaskListName, type JournalTaskLists } from '@/lib/db/schema'

type Database = Pick<typeof db, 'select' | 'insert' | 'update'>

async function getEntry(userId: string, rawId: number, executor: Database = db, lock = false) {
  const id = z.number().int().positive().parse(rawId)
  const query = executor.select().from(journalEntries).where(and(
    eq(journalEntries.id, id), eq(journalEntries.userId, userId), isNull(journalEntries.archivedAt),
  ))
  const [entry] = await (lock ? query.for('update') : query)
  if (!entry) throw new Error('Journal entry not found')
  const startDay = entry.entryDate.toISOString().slice(0, 10)
  return { entry, startDay, endDay: entry.entryEndDate ?? startDay }
}

export async function calculateJournalTaskLists(userId: string, startDay: string, endDay: string, executor: Database = db): Promise<JournalTaskLists> {
  const start = new Date(`${startDay}T00:00:00.000Z`)
  const end = new Date(`${endDay}T00:00:00.000Z`)
  end.setUTCDate(end.getUTCDate() + 1)
  const owned = eq(tasks.userId, userId)
  const selection = { id: tasks.id, title: tasks.title, dueAt: tasks.dueAt, status: tasks.status }
  const [added, done, overdue] = await Promise.all([
    executor.select(selection).from(tasks).where(and(owned, gte(tasks.createdAt, start), lt(tasks.createdAt, end))).orderBy(tasks.createdAt, tasks.id),
    executor.select(selection).from(tasks).where(and(owned, sql`exists (
      select 1 from ${taskStatusHistory} h where h.task_id = ${tasks.id} and h."userId" = ${userId}
      and h.status = 'done' and h.occurred_at >= ${start} and h.occurred_at < ${end}
    )`)).orderBy(tasks.createdAt, tasks.id),
    executor.select(selection).from(tasks).where(and(owned, lt(tasks.createdAt, end), gte(tasks.dueAt, start), lt(tasks.dueAt, end), sql`(
      select h.status from ${taskStatusHistory} h where h.task_id = ${tasks.id} and h."userId" = ${userId}
      and h.occurred_at < ${end} order by h.occurred_at desc, h.id desc limit 1
    ) in ('not_started', 'doing')`)).orderBy(tasks.createdAt, tasks.id),
  ])
  const snapshot = (items: typeof added) => items.map((task) => ({ ...task, dueAt: task.dueAt?.toISOString() ?? null }))
  return { added: snapshot(added), done: snapshot(done), overdue: snapshot(overdue) }
}

export async function getJournalTaskLists(userId: string, entryId: number) {
  const { entry } = await getEntry(userId, entryId)
  return entry.taskLists
}

export async function refreshJournalTaskLists(userId: string, rawEntryId: number, rawList?: JournalTaskListName) {
  const list = rawList === undefined ? undefined : z.enum(['added', 'done', 'overdue']).parse(rawList)
  return db.transaction(async (tx) => {
    const { entry, startDay, endDay } = await getEntry(userId, rawEntryId, tx, true)
    const latest = await calculateJournalTaskLists(userId, startDay, endDay, tx)
    const taskLists = list && entry.taskLists ? { ...entry.taskLists, [list]: latest[list] } : latest
    await tx.update(journalEntries).set({ taskLists }).where(and(eq(journalEntries.id, entry.id), eq(journalEntries.userId, userId), isNull(journalEntries.archivedAt)))
    return taskLists
  })
}

export async function createJournalTask(userId: string, raw: { entryId: number; title: string; day: string; list: JournalTaskListName }) {
  const data = z.object({ entryId: z.number().int().positive(), title: z.string().trim().min(1).max(200), day: z.iso.date(), list: z.enum(['added', 'done', 'overdue']) }).parse(raw)
  return db.transaction(async (tx) => {
    const { entry, startDay, endDay } = await getEntry(userId, data.entryId, tx, true)
    if (data.day < startDay || data.day > endDay) throw new Error('Choose a day within the journal entry range.')
    const createdAt = new Date(`${data.day}T12:00:00.000Z`)
    const [task] = await tx.insert(tasks).values({ userId, title: data.title, status: data.list === 'done' ? 'done' : 'not_started', createdAt, updatedAt: createdAt, dueAt: data.list === 'overdue' ? createdAt : null }).returning()
    await tx.insert(taskStatusHistory).values({ userId, taskId: task.id, status: task.status, occurredAt: createdAt })
    const taskLists = await calculateJournalTaskLists(userId, startDay, endDay, tx)
    await tx.update(journalEntries).set({ taskLists }).where(and(eq(journalEntries.id, entry.id), eq(journalEntries.userId, userId), isNull(journalEntries.archivedAt)))
    return { task, taskLists }
  })
}
