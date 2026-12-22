import { notFound } from 'next/navigation'
import { getSelfDossierArea } from '@/app/actions/dosier'
import { SelfDossierProfile } from '@/components/dosier/self-dossier'
import { PageHeader } from '@/components/shell/page-header'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const areaId = Number(id)
  if (!Number.isSafeInteger(areaId) || areaId < 1) return { title: 'Self dossier · Dosier' }
  const dossier = await getSelfDossierArea(areaId)
  return { title: dossier ? `${dossier.area.title} · Self dossier` : 'Self dossier · Dosier' }
}

export default async function SelfDossierAreaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const areaId = Number(id)
  if (!Number.isSafeInteger(areaId) || areaId < 1) notFound()

  const dossier = await getSelfDossierArea(areaId)
  if (!dossier) notFound()

  return (
    <main className="flex flex-col gap-6 p-4 md:p-8">
      <PageHeader
        eyebrow="self dossier"
        title={dossier.area.title}
        description="A living record of your relationship, its history, and reflections."
      />
      <SelfDossierProfile
        area={dossier.area}
        history={dossier.history}
        reflections={dossier.reflections}
        comments={dossier.comments}
      />
    </main>
  )
}
