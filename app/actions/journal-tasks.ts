'use server'

import { revalidatePath } from 'next/cache'
import { getUserId } from '@/lib/session'
import { createJournalTask, getJournalTaskLists } from '@/lib/journal-tasks'

export async function listJournalTasks(entryId: number) {
  return getJournalTaskLists(await getUserId(), entryId)
}

export async function addJournalTask(data: { entryId: number; title: string; day: string; list: 'added' | 'done' | 'overdue' }) {
  const task = await createJournalTask(await getUserId(), data)
  revalidatePath('/journal')
  revalidatePath('/tasks')
  revalidatePath('/')
  return task
}
