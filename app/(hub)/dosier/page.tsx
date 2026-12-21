import Link from 'next/link'
import { listDossierPeople } from '@/app/actions/dosier'
import { DosierDirectory } from '@/components/dosier/dosier-directory'
import { PageHeader } from '@/components/shell/page-header'

export const metadata = { title: 'Dosier' }

export default async function DosierPage() {
  const people = await listDossierPeople()

  return (
    <div className="flex flex-col gap-6 p-4 md:p-8">
      <PageHeader
        eyebrow="people"
        title="Dosier"
        description="Keep important relationship context, history, and reflections in one private place."
      />
      <div className="flex flex-wrap gap-2">
        <span className="rounded-md border bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary" aria-current="page">People</span>
        <Link href="/dosier/self" className="rounded-md border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">Self dossier</Link>
      </div>
      <DosierDirectory people={people} />
    </div>
  )
}
