'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Heart, Moon, Mountain, Plus, Sparkles, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { createSelfDossierArea, deleteSelfDossierArea, saveSelfDossierArea } from '@/app/actions/dosier'
import type { SelfDossierArea } from '@/lib/db/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

const suggestions = [
  { title: 'Mountains', icon: Mountain, prompt: 'How do your ambitions and long climbs feel from where you are now?' },
  { title: 'Body', icon: Heart, prompt: 'What is your relationship with your body asking for lately?' },
  { title: 'Sleep', icon: Moon, prompt: 'What patterns, needs, or feelings surround your sleep?' },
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
        await createSelfDossierArea({ title: trimmed, relationship: '', currentState: '', careNotes: '' })
        setTitle('')
        toast('Area added to your self dossier')
        router.refresh()
      } catch {
        toast.error('Could not add this area')
      }
    })
  }

  const saveArea = (area: SelfDossierArea, formData: FormData) => {
    startTransition(async () => {
      try {
        await saveSelfDossierArea(area.id, {
          title: String(formData.get('title') ?? ''),
          relationship: String(formData.get('relationship') ?? ''),
          currentState: String(formData.get('currentState') ?? ''),
          careNotes: String(formData.get('careNotes') ?? ''),
        })
        toast('Reflection saved')
        router.refresh()
      } catch {
        toast.error('Could not save this reflection')
      }
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="self-start-heading" className="rounded-lg border bg-card p-4 md:p-6">
        <div className="flex flex-col gap-4">
          <div>
            <h2 id="self-start-heading" className="font-medium">Choose a part of yourself to know more closely</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">A private record of how you relate to the things that make up your life. There is no score to improve and no right answer.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {suggestions.filter((item) => !existing.has(item.title.toLocaleLowerCase())).map(({ title: name, icon: Icon }) => (
              <Button key={name} type="button" variant="outline" size="sm" disabled={pending} onClick={() => addArea(name)}>
                <Icon data-icon="inline-start" /> {name}
              </Button>
            ))}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); addArea(title) }} className="flex flex-col gap-2 sm:flex-row">
            <Input aria-label="Name a part of yourself" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Or name another part of yourself…" maxLength={120} />
            <Button type="submit" disabled={!title.trim() || pending} className="shrink-0"><Plus data-icon="inline-start" /> Add an area</Button>
          </form>
        </div>
      </section>

      {areas.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <Sparkles className="mx-auto size-5 text-primary" aria-hidden="true" />
          <p className="mt-3 text-sm text-muted-foreground">Start with a mountain, your body, sleep, or anything else you want to understand.</p>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {areas.map((area) => {
            const suggestion = suggestions.find((item) => item.title.toLocaleLowerCase() === area.title.toLocaleLowerCase())
            const Icon = suggestion?.icon ?? Sparkles
            return (
              <form key={area.id} action={(formData) => saveArea(area, formData)} className="flex flex-col gap-4 rounded-lg border bg-card p-4 md:p-5">
                <header className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted/40"><Icon className="size-4 text-primary" aria-hidden="true" /></span>
                    <div>
                      <label className="sr-only" htmlFor={`area-title-${area.id}`}>Area name</label>
                      <Input id={`area-title-${area.id}`} name="title" key={`${area.id}-${area.title}`} defaultValue={area.title} maxLength={120} required className="h-8 border-transparent px-1 text-base font-semibold shadow-none focus-visible:border-input" />
                      <p className="mt-1 text-xs text-muted-foreground">{suggestion?.prompt ?? 'What is your relationship with this part of yourself?'}</p>
                    </div>
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Delete ${area.title} area`} disabled={pending} onClick={() => startTransition(async () => {
                    try { await deleteSelfDossierArea(area.id); toast('Area removed'); router.refresh() }
                    catch { toast.error('Could not remove this area') }
                  })}><Trash2 /></Button>
                </header>
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`relationship-${area.id}`} className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">My relationship with this</label>
                    <Textarea id={`relationship-${area.id}`} name="relationship" key={`${area.id}-relationship-${area.updatedAt}`} defaultValue={area.relationship} placeholder="What do you notice in how you relate to it?" maxLength={6000} rows={3} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`state-${area.id}`} className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Where it is now</label>
                    <Textarea id={`state-${area.id}`} name="currentState" key={`${area.id}-state-${area.updatedAt}`} defaultValue={area.currentState} placeholder="What feels true right now? What has changed?" maxLength={6000} rows={3} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`care-${area.id}`} className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">What care could look like</label>
                    <Textarea id={`care-${area.id}`} name="careNotes" key={`${area.id}-care-${area.updatedAt}`} defaultValue={area.careNotes} placeholder="What might support you here, without turning it into another demand?" maxLength={6000} rows={3} />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 border-t pt-3">
                  <span className="text-xs text-muted-foreground">Updated {new Date(area.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                  <Button type="submit" size="sm" disabled={pending}>Save reflection</Button>
                </div>
              </form>
            )
          })}
        </div>
      )}
    </div>
  )
}
