import Link from 'next/link'
import { listSelfDossierAreas } from '@/app/actions/dosier'
import { SelfDossier } from '@/components/dosier/self-dossier'
import { PageHeader } from '@/components/shell/page-header'

export const metadata = { title: 'Self dossier · Dosier' }

export default async function SelfDossierPage() {
  const areas = await listSelfDossierAreas()

  return (
    <main className="flex flex-col gap-6 p-4 md:p-8">
      <PageHeader
        eyebrow="a relationship with yourself"
        title="Self dossier"
        description="A living record of your relationship with the parts of you that matter."
      />
      <div className="flex flex-wrap gap-2">
        <Link href="/dosier" className="rounded-md border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">People</Link>
        <span className="rounded-md border bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary" aria-current="page">Self dossier</span>
      </div>
      <SelfDossier areas={areas} />
    </main>
  )
}
