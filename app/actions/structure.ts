'use server'

import { and, asc, desc, eq, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/lib/db'
import {
  boulders,
  boulderMountains,
  taskBoulders,
  taskMountains,
  mountains,
  tasks,
  structureComments,
  type MountainArea,
  type StructureStatus,
} from '@/lib/db/schema'
import { getUserId } from '@/lib/session'
import { getPlanningAssociations, setPlanningAssociations } from '@/lib/planning-associations'

const planningFields = {
  status: z.enum(['active', 'done', 'someday', 'todo', 'in_progress', 'paused']).optional(),
  priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
  group: z.enum(['work', 'personal']).optional(),
  dueAt: z.string().datetime({ offset: true }).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
}

const mountainInput = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().nullable(),
  area: z.enum(['body', 'career', 'relationships', 'mind', 'finance', 'lifestyle', 'other']).optional(),
  ...planningFields,
  progress: z.number().int().min(0).max(100).optional(),
})

const boulderInput = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().nullable(),
  mountainId: z.number().int().positive().nullable().optional(),
  ...planningFields,
})

function revalidate() {
  revalidatePath('/structure')
  revalidatePath('/tasks')
  revalidatePath('/')
}

export async function listStructure() {
  const userId = await getUserId()
  const [ms, bs, ts, boulderLinks, taskLinks, taskMountainLinks] = await Promise.all([
    db
      .select()
      .from(mountains)
      .where(and(eq(mountains.userId, userId), isNull(mountains.archivedAt)))
      .orderBy(asc(mountains.status), desc(mountains.createdAt)),
    db
      .select()
      .from(boulders)
      .where(and(eq(boulders.userId, userId), isNull(boulders.archivedAt)))
      .orderBy(desc(boulders.createdAt)),
    db
      .select({ id: tasks.id, boulderId: tasks.boulderId, status: tasks.status })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.archivedAt))),
    db.select().from(boulderMountains).where(eq(boulderMountains.userId, userId)),
    db.select().from(taskBoulders).where(eq(taskBoulders.userId, userId)),
    db.select().from(taskMountains).where(eq(taskMountains.userId, userId)),
  ])
  return { mountains: ms, boulders: bs, tasks: ts, boulderLinks, taskLinks, taskMountainLinks }
}

export async function listPlanningAssociations(type: 'task' | 'boulder', id: number) {
  return getPlanningAssociations(await getUserId(), type, id)
}

export async function updatePlanningAssociations(raw: unknown) {
  const result = await setPlanningAssociations(await getUserId(), raw)
  revalidate()
  return result
}

export async function createMountain(raw: z.infer<typeof mountainInput>) {
  const userId = await getUserId()
  const data = mountainInput.parse(raw)
  const [row] = await db
    .insert(mountains)
    .values({
      userId,
      title: data.title,
      description: data.description ?? null,
      area: (data.area ?? 'other') as MountainArea,
      status: (data.status ?? 'todo') as StructureStatus,
      priority: data.priority ?? 'medium',
      group: data.group ?? 'work',
      dueAt: data.dueAt ? new Date(data.dueAt) : null,
      tags: data.tags ?? [],
      progress: data.progress ?? 0,
    })
    .returning()
  revalidate()
  return row
}

export async function updateMountain(id: number, raw: Partial<z.infer<typeof mountainInput>>) {
  const userId = await getUserId()
  const data = mountainInput.partial().parse(raw)
  const [row] = await db
    .update(mountains)
    .set({
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.area !== undefined && { area: data.area as MountainArea }),
      ...(data.status !== undefined && { status: data.status as StructureStatus }),
      ...(data.priority !== undefined && { priority: data.priority }),
      ...(data.group !== undefined && { group: data.group }),
      ...(data.dueAt !== undefined && { dueAt: data.dueAt ? new Date(data.dueAt) : null }),
      ...(data.tags !== undefined && { tags: data.tags }),
      ...(data.progress !== undefined && { progress: data.progress }),
      updatedAt: new Date(),
    })
    .where(and(eq(mountains.id, id), eq(mountains.userId, userId)))
    .returning()
  revalidate()
  return row
}

export async function archiveMountain(id: number) {
  const userId = await getUserId()
  await db
    .update(mountains)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(mountains.id, id), eq(mountains.userId, userId)))
  // Detach boulders and tasks from the archived mountain.
  await db.update(boulders).set({ mountainId: null }).where(and(eq(boulders.mountainId, id), eq(boulders.userId, userId)))
  await db.update(tasks).set({ mountainId: null }).where(and(eq(tasks.mountainId, id), eq(tasks.userId, userId)))
  revalidate()
}

export async function createBoulder(raw: z.infer<typeof boulderInput>) {
  const userId = await getUserId()
  const data = boulderInput.parse(raw)
  if (data.mountainId) await ownedStructure(userId, 'mountain', data.mountainId)
  const [row] = await db
    .insert(boulders)
    .values({
      userId,
      title: data.title,
      description: data.description ?? null,
      mountainId: data.mountainId ?? null,
      status: (data.status ?? 'todo') as StructureStatus,
      priority: data.priority ?? 'medium',
      group: data.group ?? 'work',
      dueAt: data.dueAt ? new Date(data.dueAt) : null,
      tags: data.tags ?? [],
    })
    .returning()
  if (data.mountainId) await setPlanningAssociations(userId, { type: 'boulder', id: row.id, mountainIds: [data.mountainId] })
  revalidate()
  return row
}

export async function updateBoulder(id: number, raw: Partial<z.infer<typeof boulderInput>>) {
  const userId = await getUserId()
  const data = boulderInput.partial().parse(raw)
  if (data.mountainId) await ownedStructure(userId, 'mountain', data.mountainId)
  const [row] = await db
    .update(boulders)
    .set({
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.mountainId !== undefined && { mountainId: data.mountainId }),
      ...(data.status !== undefined && { status: data.status as StructureStatus }),
      ...(data.priority !== undefined && { priority: data.priority }),
      ...(data.group !== undefined && { group: data.group }),
      ...(data.dueAt !== undefined && { dueAt: data.dueAt ? new Date(data.dueAt) : null }),
      ...(data.tags !== undefined && { tags: data.tags }),
      updatedAt: new Date(),
    })
    .where(and(eq(boulders.id, id), eq(boulders.userId, userId)))
    .returning()
  if (row && data.mountainId !== undefined) await setPlanningAssociations(userId, { type: 'boulder', id, mountainIds: data.mountainId ? [data.mountainId] : [] })
  revalidate()
  return row
}

async function ownedStructure(userId: string, type: 'mountain' | 'boulder', id: number) {
  const table = type === 'mountain' ? mountains : boulders
  const [row] = await db.select({ id: table.id }).from(table)
    .where(and(eq(table.id, id), eq(table.userId, userId), isNull(table.archivedAt))).limit(1)
  if (!row) throw new Error(`${type} not found`)
}

export async function listStructureComments(type: 'mountain' | 'boulder', id: number) {
  const userId = await getUserId()
  z.enum(['mountain', 'boulder']).parse(type)
  z.number().int().positive().parse(id)
  await ownedStructure(userId, type, id)
  return db.select().from(structureComments).where(and(
    eq(structureComments.userId, userId), eq(structureComments.entityType, type), eq(structureComments.entityId, id),
  )).orderBy(asc(structureComments.createdAt))
}

export async function addStructureComment(type: 'mountain' | 'boulder', id: number, content: string) {
  const userId = await getUserId()
  z.enum(['mountain', 'boulder']).parse(type)
  z.number().int().positive().parse(id)
  const text = z.string().trim().min(1).max(4000).parse(content)
  await ownedStructure(userId, type, id)
  const [comment] = await db.insert(structureComments).values({ userId, entityType: type, entityId: id, content: text }).returning()
  return comment
}

export async function archiveBoulder(id: number) {
  const userId = await getUserId()
  await db
    .update(boulders)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(boulders.id, id), eq(boulders.userId, userId)))
  await db.update(tasks).set({ boulderId: null }).where(and(eq(tasks.boulderId, id), eq(tasks.userId, userId)))
  revalidate()
}
