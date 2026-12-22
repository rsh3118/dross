'use server'

import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { generateText, Output } from 'ai'
import { z } from 'zod'
import { db } from '@/lib/db'
import {
  boulders,
  mountains,
  taskBoulders,
  taskMountains,
  taskComments,
  taskStatusHistory,
  taskSubtasks,
  tasks,
  type Recurrence,
  type TaskSubtaskLane,
  type TaskCategory,
  type TaskGroup,
  type TaskPriority,
  type TaskSize,
  type TaskStatus,
  type TaskType,
} from '@/lib/db/schema'
import { getUserId } from '@/lib/session'
import { setPlanningAssociations } from '@/lib/planning-associations'
import { CATEGORIES_BY_GROUP, defaultDueAt } from '@/lib/tasks'
import { habitOnComplete, habitOnUncomplete, isHabit, isRecurring, periodKeyFor } from '@/lib/tasks'
import { enqueueResearch } from '@/lib/agents/enqueue'

const taskInput = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  status: z.enum(['not_started', 'doing', 'done', 'skipped']).optional(),
  priority: z.enum(['urgent', 'necessary', 'important', 'normal']).optional(),
  type: z.enum(['errand', 'task', 'focus', 'deep']).optional(),
  group: z.enum(['personal', 'work']).optional(),
  category: z
    .enum(['relationships', 'admin', 'finance', 'self', 'followups', 'project', 'oncall'])
    .optional(),
  size: z.enum(['boulder', 'stone', 'pebble']).optional(),
  today: z.boolean().optional(),
  thisWeek: z.boolean().optional(),
  topItem: z.boolean().optional(),
  urgency: z.enum(['top', 'today', 'week', 'backlog']).optional(),
  recurrence: z.enum(['none', 'daily', 'weekly', 'days', 'weeks']).optional(),
  recurrenceCount: z.number().int().positive().max(365).nullable().optional(),
  boulderId: z.number().int().positive().nullable().optional(),
  mountainId: z.number().int().positive().nullable().optional(),
  dueAt: z.string().datetime({ offset: true }).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
  isResearch: z.boolean().optional(),
})

export type TaskInput = z.infer<typeof taskInput>

function revalidateTaskViews() {
  revalidatePath('/')
  revalidatePath('/tasks')
  revalidatePath('/structure')
}

export async function listTasks(opts?: { includeArchived?: boolean }) {
  const userId = await getUserId()
  return db
    .select()
    .from(tasks)
    .where(
      and(eq(tasks.userId, userId), opts?.includeArchived ? undefined : isNull(tasks.archivedAt)),
    )
    .orderBy(
      sql`case ${tasks.status} when 'doing' then 0 when 'not_started' then 1 when 'done' then 2 else 3 end`,
      sql`case ${tasks.topItem} when true then 0 else 1 end`,
      sql`case ${tasks.priority} when 'urgent' then 0 when 'necessary' then 1 when 'important' then 2 else 3 end`,
      sql`case ${tasks.group} when 'personal' then 0 else 1 end`,
      asc(tasks.dueAt),
      desc(tasks.createdAt),
    )
}

async function validateTaskLinks(userId: string, data: Partial<TaskInput>) {
  if (data.boulderId) {
    const [row] = await db.select({ id: boulders.id }).from(boulders).where(and(eq(boulders.id, data.boulderId), eq(boulders.userId, userId), isNull(boulders.archivedAt)))
    if (!row) throw new Error('Boulder not found')
  }
  if (data.mountainId) {
    const [row] = await db.select({ id: mountains.id }).from(mountains).where(and(eq(mountains.id, data.mountainId), eq(mountains.userId, userId), isNull(mountains.archivedAt)))
    if (!row) throw new Error('Mountain not found')
  }
}

export async function createTask(raw: TaskInput) {
  const userId = await getUserId()
  const data = taskInput.parse(raw)
  await validateTaskLinks(userId, data)
  const group = data.group ?? 'work'
  const recurrence = data.recurrence ?? 'none'
  const bounded = recurrence === 'days' || recurrence === 'weeks'
  const [row] = await db
    .insert(tasks)
    .values({
      userId,
      title: data.title,
      description: data.description ?? null,
      status: data.status ?? 'not_started',
      priority: data.priority ?? 'normal',
      type: data.type ?? 'task',
      group,
      category: data.category ?? (group === 'personal' ? 'self' : 'project'),
      size: data.size ?? 'stone',
      today: data.today ?? false,
      thisWeek: data.thisWeek ?? false,
      topItem: data.topItem ?? data.urgency === 'top',
      urgency: data.urgency ?? (data.topItem ? 'top' : data.today ? 'today' : data.thisWeek ? 'week' : 'backlog'),
      recurrence,
      recurrenceCount: bounded ? (data.recurrenceCount ?? 7) : null,
      recurrenceRemaining: bounded ? (data.recurrenceCount ?? 7) : null,
      // Anchor recurring tasks to the current period so the first rollover is clean.
      lastPeriodKey: isRecurring(recurrence) ? periodKeyFor(recurrence) : null,
      boulderId: data.boulderId ?? null,
      mountainId: data.mountainId ?? null,
      // No explicit due date → default to today so the task is visible right away.
      dueAt: data.dueAt ? new Date(data.dueAt) : defaultDueAt(),
      tags: data.tags ?? [],
      isResearch: data.isResearch ?? false,
    })
    .returning()

  if (data.boulderId || data.mountainId) await setPlanningAssociations(userId, { type: 'task', id: row.id, ...(data.boulderId && { boulderIds: [data.boulderId] }), ...(data.mountainId && { mountainIds: [data.mountainId] }) })
  if (row.isResearch) {
    await enqueueResearch({ userId, taskId: row.id, topic: row.title, trigger: 'manual' })
  }
  revalidateTaskViews()
  return row
}

export async function updateTask(id: number, raw: Partial<TaskInput>) {
  const userId = await getUserId()
  const data = taskInput.partial().parse(raw)
  await validateTaskLinks(userId, data)
  const [previous] = data.status === undefined ? [] : await db
    .select({ status: tasks.status })
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
  // If recurrence changes, re-anchor the bounded counters / period key.
  const recurrencePatch: Record<string, unknown> = {}
  if (data.recurrence !== undefined) {
    const r = data.recurrence as Recurrence
    recurrencePatch.recurrence = r
    const bounded = r === 'days' || r === 'weeks'
    recurrencePatch.recurrenceCount = bounded ? (data.recurrenceCount ?? 7) : null
    recurrencePatch.recurrenceRemaining = bounded ? (data.recurrenceCount ?? 7) : null
    recurrencePatch.lastPeriodKey = isRecurring(r) ? periodKeyFor(r) : null
  } else if (data.recurrenceCount !== undefined) {
    recurrencePatch.recurrenceCount = data.recurrenceCount
    recurrencePatch.recurrenceRemaining = data.recurrenceCount
  }
  const urgency = data.urgency ?? (data.topItem === true ? 'top' : data.today === true ? 'today' : data.thisWeek === true ? 'week' : undefined)
  const urgencyPatch = urgency ? {
    urgency,
    topItem: urgency === 'top',
    today: urgency === 'today',
    thisWeek: urgency === 'week',
  } : {}

  const [row] = await db
    .update(tasks)
    .set({
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.status !== undefined && { status: data.status as TaskStatus }),
      ...(data.priority !== undefined && { priority: data.priority as TaskPriority }),
      ...(data.type !== undefined && { type: data.type as TaskType }),
      ...(data.group !== undefined && { group: data.group as TaskGroup }),
      ...(data.category !== undefined && { category: data.category as TaskCategory }),
      ...(data.size !== undefined && { size: data.size as TaskSize }),
      ...urgencyPatch,
      ...recurrencePatch,
      ...(data.boulderId !== undefined && { boulderId: data.boulderId }),
      ...(data.mountainId !== undefined && { mountainId: data.mountainId }),
      ...(data.dueAt !== undefined && { dueAt: data.dueAt ? new Date(data.dueAt) : null }),
      ...(data.tags !== undefined && { tags: data.tags }),
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
    .returning()
  if (row && previous && previous.status !== row.status) {
    await db.insert(taskStatusHistory).values({ userId, taskId: row.id, status: row.status, occurredAt: new Date() })
  }
  if (row && (data.boulderId !== undefined || data.mountainId !== undefined)) await setPlanningAssociations(userId, { type: 'task', id, ...(data.boulderId !== undefined && { boulderIds: data.boulderId ? [data.boulderId] : [] }), ...(data.mountainId !== undefined && { mountainIds: data.mountainId ? [data.mountainId] : [] }) })
  revalidateTaskViews()
  return row
}

/**
 * Status changes carry habit bookkeeping: completing a habit advances its shield
 * and records the period; un-completing it in the same period reverses that.
 */
export async function setTaskStatus(id: number, status: TaskStatus) {
  const userId = await getUserId()
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
  if (!task) throw new Error('Task not found')

  const patch: Record<string, unknown> = { status, updatedAt: new Date() }

  if (isHabit(task.recurrence)) {
    const period = periodKeyFor(task.recurrence)
    const wasDoneThisPeriod = task.status === 'done' && task.lastCompletedPeriodKey === period
    if (status === 'done' && !wasDoneThisPeriod) {
      Object.assign(patch, habitOnComplete(task), { lastCompletedPeriodKey: period })
    } else if (status !== 'done' && wasDoneThisPeriod) {
      Object.assign(patch, habitOnUncomplete(task), { lastCompletedPeriodKey: null })
    }
  }

  const [row] = await db
    .update(tasks)
    .set(patch)
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
    .returning()
  if (row && task.status !== row.status) {
    await db.insert(taskStatusHistory).values({ userId, taskId: row.id, status: row.status, occurredAt: new Date() })
  }
  revalidateTaskViews()
  return row
}

const subtaskCreateInput = z.object({
  taskId: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  lane: z.enum(['critical', 'full']).default('full'),
})

const subtaskUpdateInput = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  lane: z.enum(['critical', 'full']).optional(),
})

export async function listTaskSubtasks(taskId: number) {
  const userId = await getUserId()
  const validTaskId = z.number().int().positive().parse(taskId)
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, validTaskId), eq(tasks.userId, userId)))
  if (!task) throw new Error('Task not found')

  return db
    .select()
    .from(taskSubtasks)
    .where(and(eq(taskSubtasks.taskId, validTaskId), eq(taskSubtasks.userId, userId)))
    .orderBy(asc(taskSubtasks.sortOrder), asc(taskSubtasks.id))
}

export async function createTaskSubtask(raw: z.input<typeof subtaskCreateInput>) {
  const userId = await getUserId()
  const data = subtaskCreateInput.parse(raw)
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, data.taskId), eq(tasks.userId, userId)))
  if (!task) throw new Error('Task not found')

  const [position] = await db
    .select({ next: sql<number>`coalesce(max(${taskSubtasks.sortOrder}), -1) + 1` })
    .from(taskSubtasks)
    .where(
      and(
        eq(taskSubtasks.taskId, data.taskId),
        eq(taskSubtasks.userId, userId),
        eq(taskSubtasks.lane, data.lane),
      ),
    )
  const [row] = await db
    .insert(taskSubtasks)
    .values({
      userId,
      taskId: data.taskId,
      title: data.title,
      lane: data.lane,
      sortOrder: position?.next ?? 0,
    })
    .returning()
  revalidateTaskViews()
  return row
}

export async function updateTaskSubtask(id: number, raw: unknown) {
  const userId = await getUserId()
  const validId = z.number().int().positive().parse(id)
  const data = subtaskUpdateInput.parse(raw)
  const [row] = await db
    .update(taskSubtasks)
    .set({ ...data, updatedAt: new Date() })
    .where(and(eq(taskSubtasks.id, validId), eq(taskSubtasks.userId, userId)))
    .returning()
  if (!row) throw new Error('Subtask not found')
  revalidateTaskViews()
  return row
}

export async function setTaskSubtaskCompleted(id: number, completed: boolean) {
  const userId = await getUserId()
  const validId = z.number().int().positive().parse(id)
  const desired = z.boolean().parse(completed)
  const [subtask] = await db
    .select()
    .from(taskSubtasks)
    .where(and(eq(taskSubtasks.id, validId), eq(taskSubtasks.userId, userId)))
  if (!subtask) throw new Error('Subtask not found')
  if (subtask.completed === desired) return subtask

  const [task] = await db
    .select({ recurrence: tasks.recurrence })
    .from(tasks)
    .where(and(eq(tasks.id, subtask.taskId), eq(tasks.userId, userId)))
  if (!task) throw new Error('Task not found')

  const recurringHabit = isHabit(task.recurrence)
  const period = recurringHabit ? periodKeyFor(task.recurrence) : null
  const shieldPatch = desired
    ? habitOnComplete(subtask)
    : habitOnUncomplete(subtask)
  const [row] = await db
    .update(taskSubtasks)
    .set({
      completed: desired,
      ...shieldPatch,
      lastCompletedPeriodKey: desired ? period : null,
      updatedAt: new Date(),
    })
    .where(and(eq(taskSubtasks.id, validId), eq(taskSubtasks.userId, userId)))
    .returning()
  revalidateTaskViews()
  return row
}

export async function deleteTaskSubtask(id: number) {
  const userId = await getUserId()
  const validId = z.number().int().positive().parse(id)
  await db
    .delete(taskSubtasks)
    .where(and(eq(taskSubtasks.id, validId), eq(taskSubtasks.userId, userId)))
  revalidateTaskViews()
}

export async function toggleToday(id: number, today: boolean) {
  return updateTask(id, { today })
}

export async function archiveTask(id: number) {
  const userId = await getUserId()
  await db
    .update(tasks)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
  revalidateTaskViews()
}

export async function listTaskComments(taskId: number) {
  const userId = await getUserId()
  const validTaskId = z.number().int().positive().parse(taskId)
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, validTaskId), eq(tasks.userId, userId)))
  if (!task) throw new Error('Task not found')

  return db
    .select()
    .from(taskComments)
    .where(and(eq(taskComments.taskId, validTaskId), eq(taskComments.userId, userId)))
    .orderBy(asc(taskComments.createdAt), asc(taskComments.id))
}

export async function addTaskComment(taskId: number, rawContent: string) {
  const userId = await getUserId()
  const validTaskId = z.number().int().positive().parse(taskId)
  const content = z.string().trim().min(1).max(4000).parse(rawContent)
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, validTaskId), eq(tasks.userId, userId)))
  if (!task) throw new Error('Task not found')

  const [comment] = await db
    .insert(taskComments)
    .values({ userId, taskId: validTaskId, content })
    .returning()
  revalidateTaskViews()
  return comment
}

export async function deleteTask(id: number) {
  const userId = await getUserId()
  await db
    .delete(taskComments)
    .where(and(eq(taskComments.taskId, id), eq(taskComments.userId, userId)))
  await db
    .delete(taskSubtasks)
    .where(and(eq(taskSubtasks.taskId, id), eq(taskSubtasks.userId, userId)))
  await db.delete(taskBoulders).where(and(eq(taskBoulders.taskId, id), eq(taskBoulders.userId, userId)))
  await db.delete(taskMountains).where(and(eq(taskMountains.taskId, id), eq(taskMountains.userId, userId)))
  await db.delete(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
  revalidateTaskViews()
}

export async function researchTask(id: number) {
  const userId = await getUserId()
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
  if (!task) throw new Error('Task not found')
  await db
    .update(tasks)
    .set({ isResearch: true, updatedAt: new Date() })
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
  const run = await enqueueResearch({
    userId,
    taskId: task.id,
    topic: task.description ? `${task.title}\n\n${task.description}` : task.title,
    trigger: 'manual',
  })
  revalidateTaskViews()
  revalidatePath('/agents')
  return run
}

// ---------- AI "Guess" for quick-add defaults ----------

export type GuessField = 'group' | 'category' | 'priority' | 'type' | 'project'

export type GuessResult = {
  group?: TaskGroup
  category?: TaskCategory
  priority?: TaskPriority
  type?: TaskType
  /** Encoded project ('b-<id>') or '' for none. */
  project?: string
}

const ALL_CATEGORIES = [
  'relationships',
  'admin',
  'finance',
  'self',
  'followups',
  'project',
  'oncall',
] as const

/**
 * Infer sensible task attributes from a title using the user's own recent tasks
 * (and projects) as few-shot context. Runs on a tiny, cheap model; any failure
 * degrades to returning nothing so the caller falls back to its defaults.
 */
export async function guessTaskAttributes(input: {
  title: string
  fields: GuessField[]
}): Promise<GuessResult> {
  const userId = await getUserId()
  const title = input.title.trim().slice(0, 200)
  const fields = [...new Set(input.fields)]
  if (!title || fields.length === 0) return {}

  const recent = await db
    .select({
      title: tasks.title,
      group: tasks.group,
      category: tasks.category,
      priority: tasks.priority,
      type: tasks.type,
      boulderId: tasks.boulderId,
    })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNull(tasks.archivedAt)))
    .orderBy(desc(tasks.createdAt))
    .limit(50)

  const wantsProject = fields.includes('project')
  const projectRows = wantsProject
    ? await db
        .select({ id: boulders.id, title: boulders.title })
        .from(boulders)
        .where(and(eq(boulders.userId, userId), isNull(boulders.archivedAt)))
    : []

  const examples = recent
    .map((t) => {
      const proj = t.boulderId ? ` project=${t.boulderId}` : ''
      return `- "${t.title}" → group=${t.group} category=${t.category} priority=${t.priority} type=${t.type}${proj}`
    })
    .join('\n')

  const projectList = projectRows.map((p) => `- id=${p.id} "${p.title}"`).join('\n')

  const schema = z.object({
    group: z.enum(['personal', 'work']).nullable(),
    category: z.enum(ALL_CATEGORIES).nullable(),
    priority: z.enum(['urgent', 'necessary', 'important', 'normal']).nullable(),
    type: z.enum(['errand', 'task', 'focus', 'deep']).nullable(),
    projectId: z.number().int().nullable(),
  })

  try {
    const { experimental_output: out } = await generateText({
      model: 'openai/gpt-4.1-nano',
      experimental_output: Output.object({ schema }),
      system:
        'You classify a personal to-do item. Infer attributes from the title, ' +
        "matching the patterns in the user's recent tasks. " +
        'group: personal vs work. ' +
        'priority: urgent (drop-everything), necessary (today), important (this week), normal. ' +
        'type is a time-box: errand (<10min), task (~30min), focus (~1hr), deep (~3hr). ' +
        'category must fit the chosen group. ' +
        'For projectId, pick a listed project id only if the title clearly belongs to it, else null. ' +
        'Return null for anything you are unsure about.',
      prompt:
        `New task: "${title}"\n\n` +
        `Fields to infer: ${fields.join(', ')}\n\n` +
        `Recent tasks:\n${examples || '(none)'}\n\n` +
        (wantsProject ? `Projects:\n${projectList || '(none)'}\n` : ''),
    })

    const result: GuessResult = {}
    if (fields.includes('group') && out.group) result.group = out.group
    if (fields.includes('priority') && out.priority) result.priority = out.priority
    if (fields.includes('type') && out.type) result.type = out.type
    if (fields.includes('category') && out.category) {
      // Keep the category consistent with the (guessed or existing) group.
      const g = result.group
      if (!g || CATEGORIES_BY_GROUP[g].includes(out.category)) result.category = out.category
    }
    if (wantsProject) {
      result.project =
        out.projectId && projectRows.some((p) => p.id === out.projectId)
          ? `b-${out.projectId}`
          : ''
    }
    return result
  } catch (err) {
    console.error('[v0] guessTaskAttributes failed', err)
    return {}
  }
}

// ---------- AI natural-language due dates ("… for next friday") ----------

/**
 * Resolve a natural-language phrase (the part after "for" in a title) into an
 * absolute calendar date. Returns { date: null } when the phrase isn't really a
 * time expression, so the caller can leave the title/due date untouched.
 */
export async function resolveDueDate(input: {
  phrase: string
  title?: string
}): Promise<{ date: string | null }> {
  await getUserId()
  const phrase = input.phrase.trim().slice(0, 120)
  if (!phrase) return { date: null }

  const now = new Date()
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
  }).format(now)

  const schema = z.object({
    isDate: z.boolean(),
    date: z.string().nullable(),
  })

  try {
    const { experimental_output: out } = await generateText({
      model: 'openai/gpt-4.1-nano',
      experimental_output: Output.object({ schema }),
      system:
        'You decide whether a short phrase describes WHEN a task is due. ' +
        'If it is a temporal expression (e.g. "tomorrow", "next friday", "in 3 days", ' +
        '"end of the month", "june 5", "this weekend"), set isDate=true and date to the ' +
        'resolved absolute calendar date in YYYY-MM-DD form. ' +
        'If the phrase is NOT about timing (e.g. "the party", "my mom", "the client"), ' +
        'set isDate=false and date=null. Never invent a date for a non-temporal phrase.',
      prompt: `Today is ${todayStr} (${weekday}), timezone America/New_York.\nPhrase: "${phrase}"`,
    })
    if (!out.isDate || !out.date || !/^\d{4}-\d{2}-\d{2}$/.test(out.date)) return { date: null }
    return { date: out.date }
  } catch (err) {
    console.error('[v0] resolveDueDate failed', err)
    return { date: null }
  }
}
