'use client'

import { useId, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { createBoulder, createMountain } from '@/app/actions/structure'
import type { MountainArea } from '@/lib/db/schema'
import { MOUNTAIN_AREAS } from '@/lib/tasks'
import { AssociationSearch } from '@/components/structure/association-editor'
import type { ProjectOptions } from '@/components/tasks/task-composer'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

type Kind = 'boulder' | 'mountain'
type Option = { id: number; title: string }

export function DraftAssociations({ projects, boulderIds, mountainIds, onBouldersChange, onMountainsChange }: {
  projects: ProjectOptions
  boulderIds: number[]
  mountainIds: number[]
  onBouldersChange: (ids: number[]) => void
  onMountainsChange: (ids: number[]) => void
}) {
  const [addedBoulders, setAddedBoulders] = useState<Option[]>([])
  const [addedMountains, setAddedMountains] = useState<Option[]>([])
  const [kind, setKind] = useState<Kind | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [area, setArea] = useState<MountainArea>('other')
  const [pending, startTransition] = useTransition()
  const titleId = useId()
  const descriptionId = useId()
  const merge = (items: Option[], added: Option[]) => [...items, ...added.filter((item) => !items.some((existing) => existing.id === item.id))]

  function openCreate(next: Kind, value: string) {
    setKind(next)
    setTitle(value)
    setDescription('')
    setArea('other')
  }

  function create() {
    if (!kind || !title.trim() || pending) return
    const currentKind = kind
    startTransition(async () => {
      try {
        const item = currentKind === 'boulder'
          ? await createBoulder({ title, description: description || null })
          : await createMountain({ title, description: description || null, area })
        if (currentKind === 'boulder') {
          setAddedBoulders((items) => [...items, item])
          onBouldersChange([...boulderIds, item.id])
        } else {
          setAddedMountains((items) => [...items, item])
          onMountainsChange([...mountainIds, item.id])
        }
        setKind(null)
        toast.success(`${currentKind === 'boulder' ? 'Boulder' : 'Mountain'} created and selected`)
      } catch {
        toast.error(`Could not create ${currentKind}. Please try again.`)
      }
    })
  }

  return <div className="flex flex-col gap-4">
    <AssociationSearch kind="boulder" items={merge(projects.boulders, addedBoulders)} selected={boulderIds} disabled={pending} onAdd={(id) => onBouldersChange([...boulderIds, id])} onRemove={(id) => onBouldersChange(boulderIds.filter((item) => item !== id))} onCreate={(value) => openCreate('boulder', value)} />
    <AssociationSearch kind="mountain" items={merge(projects.mountains, addedMountains)} selected={mountainIds} disabled={pending} onAdd={(id) => onMountainsChange([...mountainIds, id])} onRemove={(id) => onMountainsChange(mountainIds.filter((item) => item !== id))} onCreate={(value) => openCreate('mountain', value)} />
    <Dialog open={kind !== null} onOpenChange={(open) => { if (!open && !pending) setKind(null) }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>New {kind}</DialogTitle><DialogDescription>Create it and select it for new tasks.</DialogDescription></DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); create() }} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault() }}>
          <div className="flex flex-col gap-2"><Label htmlFor={titleId}>{kind === 'mountain' ? 'Objective' : 'Boulder'}</Label><Input id={titleId} autoFocus maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></div>
          {kind === 'mountain' && <div className="flex flex-col gap-2"><Label>Area</Label><Select value={area} onValueChange={(value) => { if (value) setArea(value as MountainArea) }}><SelectTrigger aria-label="Area"><SelectValue /></SelectTrigger><SelectContent>{MOUNTAIN_AREAS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>}
          <div className="flex flex-col gap-2"><Label htmlFor={descriptionId}>{kind === 'mountain' ? 'Why it matters' : 'Notes'}</Label><Textarea id={descriptionId} maxLength={2000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} /></div>
          <DialogFooter><Button type="submit" disabled={pending || !title.trim()}>Create and select</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>
}
