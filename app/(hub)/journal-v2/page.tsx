import { listJournal } from '@/app/actions/journal'
import { PageHeader } from '@/components/shell/page-header'
import { JournalView } from '@/components/journal/journal-view'

export const metadata = { title: 'Journal v2' }

export default async function JournalV2Page({ searchParams }: { searchParams: Promise<{ entry?: string; tab?: string }> }) {
  const [{ entry, tab }, entries] = await Promise.all([searchParams, listJournal()])
  const initialEntry = typeof entry === 'string' ? entries.find((item) => String(item.id) === entry) : undefined
  const initialTab = initialEntry?.type ?? (tab === 'relationship' ? 'relationship' : 'daily')

  return (
    <div className="flex flex-col gap-6 p-4 md:p-8">
      <PageHeader
        eyebrow="reflection"
        title="Journal v2"
        description="Daily check-ins and relationship reflections, with a calendar for planning activities and interactions by time."
      />
      <JournalView entries={entries} initialEntryId={initialEntry?.id ?? null} initialTab={initialTab} activityCalendarMode />
    </div>
  )
}
