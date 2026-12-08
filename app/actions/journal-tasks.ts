'use server'

import { revalidatePath } from 'next/cache'
import { getUserId } from '@/lib/session'
import { createJournalTask, getJournalTaskLists, refreshJournalTaskLists } from '@/lib/journal-tasks'
import type { JournalTaskListName } from '@/lib/db/schema'

export async function listJournalTasks(entryId: number) {
  return getJournalTaskLists(await getUserId(), entryId)
}

export async function refreshJournalTasks(entryId: number, list: JournalTaskListName) {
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
