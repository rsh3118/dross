import 'server-only'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db'
import { boulderMountains, boulders, mountains, taskBoulders, taskMountains, tasks } from '@/lib/db/schema'

const idsSchema = z.array(z.number().int().positive()).max(100).refine(ids => new Set(ids).size === ids.length, 'Duplicate associations')
export const associationInput = z.object({
  type: z.enum(['task', 'boulder']),
  id: z.number().int().positive(),
  boulderIds: idsSchema.optional(),
  mountainIds: idsSchema.optional(),
}).refine(data => data.type === 'task' || data.boulderIds === undefined, 'Boulders cannot be linked to boulders')

export async function getPlanningAssociations(userId: string, type: 'task' | 'boulder', id: number) {
  const input = associationInput.parse({ type, id })
  const parent = input.type === 'task' ? tasks : boulders
  const [owned] = await db.select({ id: parent.id }).from(parent).where(and(eq(parent.id, input.id), eq(parent.userId, userId), isNull(parent.archivedAt))).limit(1)
  if (!owned) throw new Error('Item not found')
  const [availableBoulders, availableMountains, linksB, linksM] = await Promise.all([
    db.select({ id: boulders.id, title: boulders.title }).from(boulders).where(and(eq(boulders.userId, userId), isNull(boulders.archivedAt))),
    db.select({ id: mountains.id, title: mountains.title }).from(mountains).where(and(eq(mountains.userId, userId), isNull(mountains.archivedAt))),
    type === 'task' ? db.select({ id: taskBoulders.boulderId }).from(taskBoulders).where(and(eq(taskBoulders.userId, userId), eq(taskBoulders.taskId, id))) : Promise.resolve([]),
    type === 'task' ? db.select({ id: taskMountains.mountainId }).from(taskMountains).where(and(eq(taskMountains.userId, userId), eq(taskMountains.taskId, id))) : db.select({ id: boulderMountains.mountainId }).from(boulderMountains).where(and(eq(boulderMountains.userId, userId), eq(boulderMountains.boulderId, id))),
  ])
  return { boulders: availableBoulders, mountains: availableMountains, boulderIds: linksB.map(x => x.id).filter(id => availableBoulders.some(item => item.id === id)), mountainIds: linksM.map(x => x.id).filter(id => availableMountains.some(item => item.id === id)) }
}

export async function setPlanningAssociations(userId: string, raw: unknown) {
  const data = associationInput.parse(raw)
  return db.transaction(async tx => {
    const parent = data.type === 'task' ? tasks : boulders
    const [owned] = await tx.select({ id: parent.id }).from(parent).where(and(eq(parent.id, data.id), eq(parent.userId, userId), isNull(parent.archivedAt))).for('update')
    if (!owned) throw new Error('Item not found')
    if (data.boulderIds?.length) {
      const rows = await tx.select({ id: boulders.id }).from(boulders).where(and(eq(boulders.userId, userId), isNull(boulders.archivedAt), inArray(boulders.id, data.boulderIds)))
      if (rows.length !== data.boulderIds.length) throw new Error('Boulder not found')
    }
    if (data.mountainIds?.length) {
      const rows = await tx.select({ id: mountains.id }).from(mountains).where(and(eq(mountains.userId, userId), isNull(mountains.archivedAt), inArray(mountains.id, data.mountainIds)))
      if (rows.length !== data.mountainIds.length) throw new Error('Mountain not found')
    }
    if (data.type === 'task') {
      if (data.boulderIds !== undefined) {
        await tx.delete(taskBoulders).where(and(eq(taskBoulders.userId, userId), eq(taskBoulders.taskId, data.id)))
        if (data.boulderIds.length) await tx.insert(taskBoulders).values(data.boulderIds.map(boulderId => ({ userId, taskId: data.id, boulderId })))
      }
      if (data.mountainIds !== undefined) {
        await tx.delete(taskMountains).where(and(eq(taskMountains.userId, userId), eq(taskMountains.taskId, data.id)))
        if (data.mountainIds.length) await tx.insert(taskMountains).values(data.mountainIds.map(mountainId => ({ userId, taskId: data.id, mountainId })))
      }
      await tx.update(tasks).set({ ...(data.boulderIds !== undefined && { boulderId: data.boulderIds[0] ?? null }), ...(data.mountainIds !== undefined && { mountainId: data.mountainIds[0] ?? null }), updatedAt: new Date() }).where(and(eq(tasks.userId, userId), eq(tasks.id, data.id)))
    } else if (data.mountainIds !== undefined) {
      await tx.delete(boulderMountains).where(and(eq(boulderMountains.userId, userId), eq(boulderMountains.boulderId, data.id)))
      if (data.mountainIds.length) await tx.insert(boulderMountains).values(data.mountainIds.map(mountainId => ({ userId, boulderId: data.id, mountainId })))
      await tx.update(boulders).set({ mountainId: data.mountainIds[0] ?? null, updatedAt: new Date() }).where(and(eq(boulders.userId, userId), eq(boulders.id, data.id)))
    }
    return { id: data.id, type: data.type, boulderIds: data.boulderIds, mountainIds: data.mountainIds }
  })
}
