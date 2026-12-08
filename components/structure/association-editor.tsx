'use client'

import { useId, useState, useTransition } from 'react'
import { Plus, X } from 'lucide-react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { createBoulder, createMountain, listPlanningAssociations, updatePlanningAssociations } from '@/app/actions/structure'
import type { MountainArea } from '@/lib/db/schema'
import { MOUNTAIN_AREAS } from '@/lib/tasks'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

type Option = { id: number; title: string }
type Kind = 'boulder' | 'mountain'
type AssociationData = Awaited<ReturnType<typeof listPlanningAssociations>>

export function AssociationSearch({ kind, items, selected, disabled, onAdd, onRemove, onCreate }: {
  kind: Kind
  items: Option[]
  selected: number[]
  disabled: boolean
  onAdd: (id: number) => void
  onRemove: (id: number) => void
  onCreate: (title: string) => void
}) {
  const [query, setQuery] = useState('')
  const searchId = useId()
  const search = query.trim().toLocaleLowerCase()
  const matches = search ? items.filter((item) => !selected.includes(item.id) && item.title.toLocaleLowerCase().includes(search)) : []
  const linked = items.filter((item) => selected.includes(item.id))
  const plural = kind === 'boulder' ? 'Boulders' : 'Mountains'

  return (
    <section className="flex flex-col gap-2" aria-labelledby={`${searchId}-heading`}>
      <h3 id={`${searchId}-heading`} className="text-sm font-medium">{plural}</h3>
      {linked.length ? (
        <ul className="flex flex-col gap-1">
          {linked.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 rounded-md border bg-background/60 px-3 py-1">
              <span className="min-w-0 break-words text-sm">{item.title}</span>
              <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={`Remove ${kind} ${item.title}`} onClick={() => onRemove(item.id)}>
                <X data-icon="inline-start" />
              </Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">No {plural.toLowerCase()} added.</p>}
      <Label htmlFor={searchId} className="sr-only">Search {plural.toLowerCase()}</Label>
      <Input id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${plural.toLowerCase()}…`} />
      {search && (
        <div className="flex flex-col gap-1 rounded-md border bg-background p-2">
          {matches.length ? (
            <ul className="flex max-h-40 flex-col overflow-y-auto" aria-label={`Matching ${plural.toLowerCase()}`}>
              {matches.map((item) => (
                <li key={item.id}>
                  <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" disabled={disabled || selected.length >= 100} onClick={() => { onAdd(item.id); setQuery('') }}>
                    <Plus data-icon="inline-start" />{item.title}
                  </Button>
                </li>
              ))}
            </ul>
          ) : <p className="px-2 py-1 text-sm text-muted-foreground">No matching {plural.toLowerCase()} to add.</p>}
          {selected.length >= 100 && <p className="px-2 py-1 text-sm text-muted-foreground">You can add up to 100 {plural.toLowerCase()}.</p>}
          <Button type="button" variant="outline" size="sm" disabled={disabled || selected.length >= 100} onClick={() => onCreate(query.trim())}>
            <Plus data-icon="inline-start" /> Create {kind}
          </Button>
        </div>
      )}
    </section>
  )
}

function AssociationForm({ type, id, data, refresh }: { type: 'task' | 'boulder'; id: number; data: AssociationData; refresh: () => Promise<unknown> }) {
  const [pending, startTransition] = useTransition()
  const [creating, setCreating] = useState<Kind | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [area, setArea] = useState<MountainArea>('other')
  const titleId = useId()
  const descriptionId = useId()

  function update(kind: Kind, ids: number[]) {
    startTransition(async () => {
      try {
        await updatePlanningAssociations({ type, id, ...(kind === 'boulder' ? { boulderIds: ids } : { mountainIds: ids }) })
      } catch {
        toast.error(`Could not update ${kind} associations. Please try again.`)
        return
      }
      try { await refresh() } catch { toast.error('Association saved, but the list could not be refreshed.') }
    })
  }

  function openCreate(kind: Kind, initialTitle: string) {
    setTitle(initialTitle)
    setDescription('')
    setArea('other')
    setCreating(kind)
  }

  function create() {
    if (!creating || !title.trim() || pending) return
    const kind = creating
    startTransition(async () => {
      let created = false
      try {
        const item = kind === 'boulder'
          ? await createBoulder({ title, description: description || null })
          : await createMountain({ title, description: description || null, area })
        created = true
        await updatePlanningAssociations({ type, id, ...(kind === 'boulder' ? { boulderIds: [...data.boulderIds, item.id] } : { mountainIds: [...data.mountainIds, item.id] }) })
        setCreating(null)
        try { await refresh() } catch { toast.error('Association saved, but the list could not be refreshed.') }
        toast.success(`${kind === 'boulder' ? 'Boulder' : 'Mountain'} created and added`)
      } catch {
        if (created) {
          setCreating(null)
          void refresh()
          toast.error(`${kind === 'boulder' ? 'Boulder' : 'Mountain'} was created but could not be added. Search for it to try again.`)
        } else {
          toast.error(`Could not create ${kind}. Please try again.`)
        }
      }
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {type === 'task' && <AssociationSearch kind="boulder" items={data.boulders} selected={data.boulderIds} disabled={pending} onAdd={(value) => update('boulder', [...data.boulderIds, value])} onRemove={(value) => update('boulder', data.boulderIds.filter((item) => item !== value))} onCreate={(value) => openCreate('boulder', value)} />}
      <AssociationSearch kind="mountain" items={data.mountains} selected={data.mountainIds} disabled={pending} onAdd={(value) => update('mountain', [...data.mountainIds, value])} onRemove={(value) => update('mountain', data.mountainIds.filter((item) => item !== value))} onCreate={(value) => openCreate('mountain', value)} />
      <Dialog open={creating !== null} onOpenChange={(open) => { if (!open && !pending) setCreating(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New {creating}</DialogTitle>
            <DialogDescription>Create it and add it to this {type}.</DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); create() }} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault() }}>
            <div className="flex flex-col gap-2">
              <Label htmlFor={titleId}>{creating === 'mountain' ? 'Objective' : 'Boulder'}</Label>
              <Input id={titleId} autoFocus maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>
            {creating === 'mountain' && <div className="flex flex-col gap-2">
              <Label>Area</Label>
              <Select value={area} onValueChange={(value) => { if (value) setArea(value as MountainArea) }}>
                <SelectTrigger aria-label="Area"><SelectValue /></SelectTrigger>
                <SelectContent>{MOUNTAIN_AREAS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>}
            <div className="flex flex-col gap-2">
              <Label htmlFor={descriptionId}>{creating === 'mountain' ? 'Why it matters' : 'Notes'}</Label>
              <Textarea id={descriptionId} maxLength={2000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Optional context…" />
            </div>
            <DialogFooter><Button type="submit" disabled={pending || !title.trim()}>Create and add</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function AssociationEditor({ type, id }: { type: 'task' | 'boulder'; id: number }) {
  const { data, error, mutate } = useSWR(['planning-associations', type, id], () => listPlanningAssociations(type, id))
  if (error) return <p className="text-sm text-destructive">Could not load associations.</p>
  if (!data) return <p className="text-sm text-muted-foreground">Loading associations…</p>
  return <AssociationForm key={`${type}-${id}`} type={type} id={id} data={data} refresh={mutate} />
}
