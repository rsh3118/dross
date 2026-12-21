'use server'

import { and, desc, eq, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { generateText, Output } from 'ai'
import { db } from '@/lib/db'
import { journalEntries, type JournalBody, type JournalType } from '@/lib/db/schema'
import { emptyBodyFor } from '@/lib/journal'
import { calculateJournalTaskLists } from '@/lib/journal-tasks'
import { getUserId } from '@/lib/session'

const item = z.string().trim().max(500)
const list = z.array(item).max(200)
const interactions = z.array(z.object({
  person: item,
  personId: z.number().int().positive().optional(),
  whatHappened: z.string().trim().max(8000).optional(),
  howItWent: z.string().trim().max(8000).optional(),
  interaction: z.string().trim().max(8000),
  feelings: z.string().trim().max(8000),
  learnedAboutPerson: z.string().trim().max(8000).optional(),
  followUpActionItems: z.string().trim().max(8000).optional(),
  followUp: z.string().trim().max(2000).optional(),
})).max(200)
const experiences = z.array(z.object({
  temperature: z.enum(['cool', 'warm', 'hot']).optional(),
  person: z.string().trim().max(500).optional(),
  personId: z.number().int().positive().optional(),
  whatHappened: z.string().trim().max(8000).optional(),
  howItWent: z.string().trim().max(8000).optional(),
  learned: z.string().trim().max(8000).optional(),
  followUpActionItems: z.string().trim().max(8000).optional(),
  duration: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(8000).optional(),
})).max(200)
const timeSpent = z.array(z.object({
  activity: z.string().trim().max(8000),
  duration: z.string().trim().max(80).optional(),
  minutes: z.number().int().positive().max(100000).nullable().optional(),
  feelings: z.string().trim().max(8000),
  notes: z.string().trim().max(8000),
}).transform(({ duration, minutes, ...record }) => ({
  ...record,
  duration: duration ?? (minutes ? `${minutes} min` : ''),
}))).max(200)

// Permissive union: only the keys relevant to a given journal type are sent.
const bodySchema = z
  .object({
    positiveFeelings: z.array(z.object({ feeling: item, when: item, why: item })).max(200).optional(),
    negativeFeelings: z.array(z.object({ feeling: item, when: item, why: item })).max(200).optional(),
    challengeOpportunities: z.array(z.object({ challenge: item, opportunity: item })).max(200).optional(),
    reflectionsAboutMyself: list.optional(),
    reflectionsAboutMyWorld: list.optional(),
    learnedAboutMyself: list.optional(),
    learnedAboutWorld: list.optional(),
    anxiousAbout: list.optional(),
    excitedAbout: list.optional(),
    feelings: list.optional(),
    wentWell: list.optional(),
    wentPoorly: list.optional(),
    wentBad: list.optional(),
    canAccept: list.optional(),
    cannotAccept: list.optional(),
    canImprove: list.optional(),
    didWell: list.optional(),
    learned: list.optional(),
    appreciations: list.optional(),
    lessonsShort: list.optional(),
    lessonsMedium: list.optional(),
    lessonsLong: list.optional(),
    interactions: interactions.optional(),
    timeSpent: timeSpent.optional(),
    experiences: experiences.optional(),
    details: z.string().trim().max(8000).optional(),
  })
  .strip()

const savePatch = z.object({
  title: z.string().trim().max(200).nullable().optional(),
  summary: z.string().trim().max(4000).nullable().optional(),
  body: bodySchema.optional(),
})

function revalidate() {
  revalidatePath('/journal')
}

export async function generateChallengeOpportunity(rawChallenge: string) {
  await getUserId()
  const challenge = z.string().trim().min(1).max(500).parse(rawChallenge)
  const schema = z.object({ opportunity: z.string().trim().min(1).max(500) })
  const { experimental_output: result } = await generateText({
    model: 'openai/gpt-4.1-nano',
    experimental_output: Output.object({ schema }),
    system: 'Create one constructive opportunity that contrasts with the challenge while remaining realistic and compassionate. Do not deny or minimize the challenge. Return only the opportunity as structured output.',
    prompt: `Challenge: ${challenge}`,
  })
  return { challenge, opportunity: result.opportunity }
}

export async function classifyJournalEventTemperature(rawFeeling: string) {
  await getUserId()
  const feeling = z.string().trim().max(8000).parse(rawFeeling)
  if (!feeling) return 'warm' as const
  const schema = z.object({ temperature: z.enum(['cool', 'warm', 'hot']) })
  const { experimental_output: result } = await generateText({
    model: 'openai/gpt-4.1-nano',
    experimental_output: Output.object({ schema }),
    system: 'Classify the emotional intensity described in a personal journal, not whether it is good or bad. cool means calm, settled, or low intensity; warm means noticeable but manageable feeling; hot means intense, overwhelming, or highly activated. Be compassionate and avoid diagnosis.',
    prompt: `How it felt: ${feeling}`,
  })
  return result.temperature
}

export async function listJournal() {
  const userId = await getUserId()
  return db
    .select()
    .from(journalEntries)
    .where(and(eq(journalEntries.userId, userId), isNull(journalEntries.archivedAt)))
    .orderBy(desc(journalEntries.entryDate))
}

export async function createJournalEntry(rawType: JournalType, startDate: string, endDate?: string, raw: z.input<typeof savePatch> = {}) {
  const userId = await getUserId()
  const type = z.enum(['daily', 'relationship']).parse(rawType)
  const data = savePatch.parse(raw)
  const start = z.iso.date().parse(startDate)
  const end = endDate ? z.iso.date().parse(endDate) : start
  if (end < start) throw new Error('The end date must be on or after the start date.')
  try {
    const taskLists = await calculateJournalTaskLists(userId, start, end)
    const [row] = await db.insert(journalEntries).values({
      userId,
      type,
      entryDate: new Date(`${start}T00:00:00.000Z`),
      entryEndDate: end === start ? null : end,
      title: data.title ?? null,
      summary: data.summary ?? null,
      body: { ...emptyBodyFor(type), ...data.body } as JournalBody,
      taskLists,
    }).returning()
    revalidate()
    return row
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'cause' in error && typeof error.cause === 'object' && error.cause !== null && 'code' in error.cause && error.cause.code === '23P01') {
      return { error: 'An entry of this type already covers one of those days.' } as const
    }
    throw error
  }
}

export async function updateJournalEntryDates(rawId: number, startDate: string, endDate?: string) {
  const userId = await getUserId()
  const id = z.number().int().positive().parse(rawId)
  const start = z.iso.date().parse(startDate)
  const end = endDate ? z.iso.date().parse(endDate) : start
  if (end < start) throw new Error('The end date must be on or after the start date.')

  try {
    const row = await db.transaction(async (tx) => {
      const [entry] = await tx.select({ id: journalEntries.id }).from(journalEntries).where(and(
        eq(journalEntries.id, id), eq(journalEntries.userId, userId), isNull(journalEntries.archivedAt),
      )).for('update')
      if (!entry) throw new Error('Journal entry not found')
      const taskLists = await calculateJournalTaskLists(userId, start, end, tx)
      const [updated] = await tx.update(journalEntries).set({
        entryDate: new Date(`${start}T00:00:00.000Z`),
        entryEndDate: end === start ? null : end,
        taskLists,
        updatedAt: new Date(),
      }).where(and(eq(journalEntries.id, id), eq(journalEntries.userId, userId), isNull(journalEntries.archivedAt))).returning()
      return updated
    })
    revalidate()
    return row
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'cause' in error && typeof error.cause === 'object' && error.cause !== null && 'code' in error.cause && error.cause.code === '23P01') {
      throw new Error('An entry of this type already covers one of those days.')
    }
    throw error
  }
}

export async function saveJournalEntry(id: number, raw: z.input<typeof savePatch>) {
  const userId = await getUserId()
  const data = savePatch.parse(raw)
  const [row] = await db
    .update(journalEntries)
    .set({
      ...(data.title !== undefined && { title: data.title }),
      ...(data.summary !== undefined && { summary: data.summary }),
      ...(data.body !== undefined && { body: data.body as JournalBody }),
      updatedAt: new Date(),
    })
    .where(and(eq(journalEntries.id, id), eq(journalEntries.userId, userId)))
    .returning()
  revalidate()
  return row
}

export async function archiveJournalEntry(id: number) {
  const userId = await getUserId()
  await db
    .update(journalEntries)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(journalEntries.id, id), eq(journalEntries.userId, userId)))
  revalidate()
}
