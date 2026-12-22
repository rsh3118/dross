'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Heart, Moon, Mountain, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  createSelfDossierArea,
  createSelfDossierHistory,
  createSelfDossierReflection,
  deleteSelfDossierHistory,
  deleteSelfDossierReflection,
  saveSelfDossierArea,
} from '@/app/actions/dosier'
import type {
  SelfDossierArea,
  SelfDossierComment,
  SelfDossierHistoryRecord,
  SelfDossierReflection,
} from '@/lib/db/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DosierDirectoryCards } from '@/components/dosier/dosier-directory'
import { DossierProfileEditor } from '@/components/dosier/dossier-profile-editor'

const suggestions = [
  { title: 'Mountains', icon: Mountain },
  { title: 'Body', icon: Heart },
  { title: 'Sleep', icon: Moon },
]

export function SelfDossier({ areas }: { areas: SelfDossierArea[] }) {
  const [title, setTitle] = useState('')
  const [pending, startTransition] = useTransition()
  const router = useRouter()
  const existing = new Set(areas.map((area) => area.title.toLocaleLowerCase()))

  const addArea = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed || existing.has(trimmed.toLocaleLowerCase())) return
    startTransition(async () => {
      try {
        const area = await createSelfDossierArea({
          title: trimmed,
          relationship: '',
          currentState: '',
          careNotes: '',
          importanceScore: 50,
          temperatureScore: 50,
        })
        setTitle('')
        toast('Area added to your self dossier')
        router.push(`/dosier/self/${area.id}`)
        router.refresh()
      } catch {
        toast.error('Could not add this area')
      }
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={(event) => { event.preventDefault(); addArea(title) }} className="flex flex-col gap-2 rounded-lg border bg-card p-4 sm:flex-row">
        <Input aria-label="Area name" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Add a part of yourself to your dossier…" maxLength={120} />
        <Button type="submit" disabled={!title.trim() || pending} className="shrink-0"><Plus data-icon="inline-start" /> Add area</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {suggestions.filter((item) => !existing.has(item.title.toLocaleLowerCase())).map(({ title: suggestion, icon: Icon }) => (
          <Button key={suggestion} type="button" variant="outline" size="sm" disabled={pending} onClick={() => addArea(suggestion)}>
            <Icon data-icon="inline-start" /> {suggestion}
          </Button>
        ))}
      </div>
      <DosierDirectoryCards
        people={areas.map((area) => ({
          id: area.id,
          name: area.title,
          importance: area.relationship,
          relationshipLevel: area.currentState,
          importanceScore: area.importanceScore,
          temperatureScore: area.temperatureScore,
        }))}
        hrefFor={(area) => `/dosier/self/${area.id}`}
        emptyTitle="Your self dossier, thoughtfully remembered"
        emptyDescription="Add a part of yourself to keep its relationship context, history, and reflections together."
        entityLabel="self dossier area"
      />
    </div>
  )
}

export function SelfDossierProfile({
  area,
  history,
  reflections,
  comments,
}: {
  area: SelfDossierArea
  history: SelfDossierHistoryRecord[]
  reflections: SelfDossierReflection[]
  comments: SelfDossierComment[]
}) {
  return (
    <DossierProfileEditor
      profile={{
        id: area.id,
        name: area.title,
        importance: area.relationship,
        relationshipLevel: area.currentState,
        careNotes: area.careNotes,
        importanceScore: area.importanceScore,
        temperatureScore: area.temperatureScore,
      }}
      history={history}
      reflections={reflections}
      comments={comments}
      backHref="/dosier/self"
      backLabel="All self areas"
      identityLabel="Area"
      identityMaxLength={120}
      relationshipLabel="My relationship with this"
      currentStateLabel="Where it is now"
      careNotesLabel="What care could look like"
      relationshipFieldsMaxLength={6000}
      historyDescription="Important events and moments in this part of your life."
      reflectionsTitle="Self reflections"
      reflectionsDescription="Notes about how you understand your relationship with this part of yourself."
      onSave={(fields) => saveSelfDossierArea(area.id, {
        title: fields.name,
        relationship: fields.importance,
        currentState: fields.relationshipLevel,
        careNotes: fields.careNotes,
        importanceScore: fields.importanceScore,
        temperatureScore: fields.temperatureScore,
      })}
      onCreateHistory={(fields) => createSelfDossierHistory({ areaId: area.id, ...fields })}
      onDeleteHistory={(historyId) => deleteSelfDossierHistory(historyId, area.id)}
      onCreateReflection={(fields) => createSelfDossierReflection({ areaId: area.id, ...fields })}
      onDeleteReflection={(reflectionId) => deleteSelfDossierReflection(reflectionId, area.id)}
    />
  )
}
