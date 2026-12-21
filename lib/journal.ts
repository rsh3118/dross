import type {
  DailyJournalBody,
  JournalExperience,
  JournalType,
  BoojibooJournalBody,
} from '@/lib/db/schema'

// `import type` keeps this file free of the drizzle runtime, so it is safe to
// import from client components.

export const emptyDailyBody = (): DailyJournalBody => ({
  positiveFeelings: [],
  negativeFeelings: [],
  challengeOpportunities: [],
  wentWell: [],
  wentBad: [],
  didWell: [],
  canAccept: [],
  cannotAccept: [],
  canImprove: [],
  appreciations: [],
  reflectionsAboutMyself: [],
  reflectionsAboutMyWorld: [],
  learnedAboutMyself: [],
  learnedAboutWorld: [],
  anxiousAbout: [],
  excitedAbout: [],
  interactions: [],
  timeSpent: [],
})

export function journalExperiencesFromBody(body: Pick<DailyJournalBody, 'interactions' | 'timeSpent' | 'experiences'>): JournalExperience[] {
  if (body.experiences !== undefined) return body.experiences

  return [
    ...(body.timeSpent ?? []).map((item) => ({
      whatHappened: item.activity,
      howItWent: item.feelings,
      duration: item.duration ?? (item.minutes ? `${item.minutes} min` : ''),
      notes: item.notes,
    })),
    ...(body.interactions ?? []).map((item) => ({
      person: item.person,
      personId: item.personId,
      whatHappened: item.whatHappened ?? item.interaction,
      howItWent: item.howItWent ?? item.feelings,
      learned: item.learnedAboutPerson,
      followUpActionItems: item.followUpActionItems ?? item.followUp,
    })),
  ]
}

export const emptyRelationshipBody = (): BoojibooJournalBody => ({
  wentWell: [],
  wentBad: [],
  canAccept: [],
  cannotAccept: [],
  canImprove: [],
  didWell: [],
  learned: [],
  appreciations: [],
  details: '',
})

export const emptyBodyFor = (type: JournalType) =>
  type === 'daily' ? emptyDailyBody() : emptyRelationshipBody()

export const JOURNAL_TABS = [
  { value: 'daily', label: 'Daily' },
  { value: 'relationship', label: 'Boojiboo' },
] as const

export function formatEntryDate(date: Date | string) {
  const d = typeof date === 'string' ? new Date(date) : date
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
