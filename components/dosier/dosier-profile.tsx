'use client'

import {
  createDossierHistory,
  createDossierReflection,
  deleteDossierHistory,
  deleteDossierReflection,
  saveDossierPerson,
} from '@/app/actions/dosier'
import type { DossierComment, DossierHistoryRecord, DossierPerson, DossierReflection } from '@/lib/db/schema'
import { DossierProfileEditor } from '@/components/dosier/dossier-profile-editor'

export function DosierProfile({
  person,
  history,
  reflections,
  comments,
}: {
  person: DossierPerson
  history: DossierHistoryRecord[]
  reflections: DossierReflection[]
  comments: DossierComment[]
}) {
  return (
    <DossierProfileEditor
      profile={person}
      history={history}
      reflections={reflections}
      comments={comments}
      backHref="/dosier"
      backLabel="All people"
      identityLabel="Person"
      identityMaxLength={160}
      relationshipLabel="Relationship importance"
      currentStateLabel="Relationship level"
      careNotesLabel="Care notes"
      relationshipFieldsMaxLength={500}
      historyDescription="Important events and moments in this relationship."
      reflectionsTitle="Relationship reflections"
      reflectionsDescription="Notes about how you understand this relationship."
      onSave={(fields) => saveDossierPerson(person.id, fields)}
      onCreateHistory={(fields) => createDossierHistory({ personId: person.id, ...fields })}
      onDeleteHistory={(historyId) => deleteDossierHistory(historyId, person.id)}
      onCreateReflection={(fields) => createDossierReflection({ personId: person.id, ...fields })}
      onDeleteReflection={(reflectionId) => deleteDossierReflection(reflectionId, person.id)}
    />
  )
}
