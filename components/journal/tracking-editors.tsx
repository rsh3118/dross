'use client'

import { useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { classifyJournalEventTemperature } from '@/app/actions/journal'
import type { JournalExperience } from '@/lib/db/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type TrackingEditorsProps = {
  experiences: JournalExperience[]
  onExperiencesChange: (next: JournalExperience[]) => void
}

export function TrackingEditors({ experiences, onExperiencesChange }: TrackingEditorsProps) {
  const [classifyingIndex, setClassifyingIndex] = useState<number | null>(null)
  const experiencesRef = useRef(experiences)
  experiencesRef.current = experiences
  const publishExperiences = (next: JournalExperience[]) => {
    experiencesRef.current = next
    onExperiencesChange(next)
  }
  const updateExperience = (index: number, patch: Partial<JournalExperience>) => {
    publishExperiences(experiencesRef.current.map((experience, i) => i === index ? { ...experience, ...patch } : experience))
  }
  const analyzeFeeling = async (index: number, feeling: string) => {
    if (!feeling.trim()) {
      updateExperience(index, { temperature: undefined })
      return
    }
    setClassifyingIndex(index)
    try {
      const temperature = await classifyJournalEventTemperature(feeling)
      if (experiencesRef.current[index]?.howItWent === feeling) updateExperience(index, { temperature })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not analyze the event feeling')
    } finally {
      setClassifyingIndex(null)
    }
  }

  return (
    <section aria-labelledby="experiences-heading" className="flex flex-col gap-3 rounded-md border border-primary/20 bg-journal-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 id="experiences-heading" className="font-mono text-[11px] uppercase tracking-widest text-primary">Activities &amp; interactions</h3>
          <p className="mt-1 text-sm text-muted-foreground">Capture what happened, how it felt, and what you want to remember.</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => publishExperiences([...experiencesRef.current, { whatHappened: '', howItWent: '' }])}><Plus data-icon="inline-start" /> Add entry</Button>
      </div>
      {experiences.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">No activities or interactions added yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {experiences.map((item, index) => (
            <fieldset key={index} className={`flex flex-col gap-3 rounded-md border p-3 ${item.temperature === 'hot' ? 'border-destructive/40 bg-destructive/10' : item.temperature === 'warm' ? 'border-primary/40 bg-journal-4' : 'border-primary/20 bg-journal-6'}`}>
              <legend className="sr-only">Activity or interaction {index + 1}</legend>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Entry {index + 1}</span>
                <span className="text-xs text-muted-foreground" aria-live="polite">
                  {classifyingIndex === index ? 'Analyzing feeling…' : item.temperature ? `${item.temperature} emotional intensity` : 'Temperature not analyzed'}
                </span>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove entry ${index + 1}`} onClick={() => publishExperiences(experiencesRef.current.filter((_, i) => i !== index))}><X /></Button>
              </div>
              <Textarea aria-label="What happened?" aria-describedby={`experience-happened-limit-${index}`} maxLength={8000} rows={3} value={item.whatHappened ?? ''} onChange={(event) => updateExperience(index, { whatHappened: event.target.value })} placeholder="What did you do or what happened?" />
              <p id={`experience-happened-limit-${index}`} className="text-sm text-muted-foreground">{(item.whatHappened ?? '').length.toLocaleString()} / 8,000 characters{(item.whatHappened ?? '').length >= 8000 ? ' — limit reached' : ''}</p>
              <Input aria-label="Who was involved (optional)" value={item.person ?? ''} maxLength={500} onChange={(event) => updateExperience(index, { person: event.target.value })} placeholder="Who was involved? (optional)" />
              <Input aria-label="Time spent (optional)" value={item.duration ?? ''} maxLength={80} onChange={(event) => updateExperience(index, { duration: event.target.value })} placeholder="Time spent (optional) — e.g. 30 min" />
              <Textarea aria-label="How did it feel?" aria-describedby={`experience-feelings-limit-${index}`} maxLength={8000} rows={3} value={item.howItWent ?? ''} onChange={(event) => updateExperience(index, { howItWent: event.target.value })} onBlur={(event) => void analyzeFeeling(index, event.currentTarget.value)} placeholder="How did you feel?" />
              <p id={`experience-feelings-limit-${index}`} className="text-sm text-muted-foreground">{(item.howItWent ?? '').length.toLocaleString()} / 8,000 characters{(item.howItWent ?? '').length >= 8000 ? ' — limit reached' : ''}</p>
              <Textarea aria-label="What did you learn? (optional)" maxLength={8000} rows={3} value={item.learned ?? ''} onChange={(event) => updateExperience(index, { learned: event.target.value })} placeholder="What did you learn? (optional)" />
              <Textarea aria-label="Follow-up action items (optional)" maxLength={8000} rows={3} value={item.followUpActionItems ?? ''} onChange={(event) => updateExperience(index, { followUpActionItems: event.target.value })} placeholder="Follow-up action items (optional)" />
              <Textarea aria-label="Notes (optional)" maxLength={8000} rows={3} value={item.notes ?? ''} onChange={(event) => updateExperience(index, { notes: event.target.value })} placeholder="Notes (optional)" />
            </fieldset>
          ))}
        </div>
      )}
    </section>
  )
}
