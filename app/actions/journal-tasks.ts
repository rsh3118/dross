'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getUserId } from '@/lib/session'
import { calculateJournalTaskLists, createJournalTask, getJournalTaskLists, refreshJournalTaskLists } from '@/lib/journal-tasks'
import type { JournalTaskListName } from '@/lib/db/schema'

export async function listJournalTasks(entryId: number) {
  return getJournalTaskLists(await getUserId(), entryId)
}

export async function previewJournalTasks(startDate: string, endDate: string) {
  const userId = await getUserId()
  const start = z.iso.date().parse(startDate)
  const end = z.iso.date().parse(endDate)
  if (end < start) throw new Error('The end date must be on or after the start date.')
  return calculateJournalTaskLists(userId, start, end)
}

export async function refreshJournalTasks(entryId: number, list?: JournalTaskListName) {
  const taskLists = await refreshJournalTaskLists(await getUserId(), entryId, list)
  revalidatePath('/journal')
  return taskLists
}

export async function addJournalTask(data: { entryId: number; title: string; day: string; list: JournalTaskListName }) {
  const result = await createJournalTask(await getUserId(), data)
  revalidatePath('/journal')
  revalidatePath('/tasks')
  revalidatePath('/')
  return result
}
