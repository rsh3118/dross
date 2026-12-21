import { PageHeader } from '@/components/shell/page-header'
import { JournalTimeCalendar } from '@/components/journal/journal-time-calendar'

export const metadata = { title: 'Journal v2' }

export default function JournalV2Page() {
  return (
    <div className="flex flex-col gap-6 p-4 md:p-8">
      <PageHeader
        eyebrow="time & context"
        title="Journal v2"
        description="Place activities and interactions on a timeline. Each view includes the day before and after, so sleep and spillover stay in context."
      />
      <JournalTimeCalendar />
    </div>
  )
}
