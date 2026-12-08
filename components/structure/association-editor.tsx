'use client'

import { useState, useTransition } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { listPlanningAssociations, updatePlanningAssociations } from '@/app/actions/structure'
import { Button } from '@/components/ui/button'

type Option = { id: number; title: string }

function AssociationForm({ type, id, data, refresh }: { type: 'task' | 'boulder'; id: number; data: Awaited<ReturnType<typeof listPlanningAssociations>>; refresh: () => Promise<unknown> }) {
  const [boulderIds, setBoulderIds] = useState(data.boulderIds)
  const [mountainIds, setMountainIds] = useState(data.mountainIds)
  const [pending, startTransition] = useTransition()
  const toggle = (ids: number[], value: number) => ids.includes(value) ? ids.filter(x => x !== value) : [...ids, value]
  function options(label: string, items: Option[], selected: number[], setSelected: (value: number[]) => void) {
    return <fieldset className="flex flex-col gap-2"><legend className="text-sm font-medium">{label}</legend>{items.length === 0 ? <p className="text-sm text-muted-foreground">None available.</p> : <div className="flex max-h-36 flex-col gap-2 overflow-y-auto rounded-md border p-3">{items.map(item => <label key={item.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(item.id)} onChange={() => setSelected(toggle(selected, item.id))} />{item.title}</label>)}</div>}</fieldset>
  }
  return <div className="flex flex-col gap-3">{type === 'task' && options('Boulders', data.boulders, boulderIds, setBoulderIds)}{options('Mountains', data.mountains, mountainIds, setMountainIds)}<Button variant="outline" size="sm" disabled={pending} onClick={() => startTransition(async () => { try { await updatePlanningAssociations({ type, id, ...(type === 'task' && { boulderIds }), mountainIds }); await refresh(); toast.success('Associations saved') } catch { toast.error('Could not save associations') } })}>Save associations</Button></div>
}

export function AssociationEditor({ type, id }: { type: 'task' | 'boulder'; id: number }) {
  const { data, error, mutate } = useSWR(['planning-associations', type, id], () => listPlanningAssociations(type, id))
  if (error) return <p className="text-sm text-destructive">Could not load associations.</p>
  if (!data) return <p className="text-sm text-muted-foreground">Loading associations…</p>
  return <AssociationForm key={`${type}-${id}`} type={type} id={id} data={data} refresh={mutate} />
}
