'use client'

import { Plus, X } from 'lucide-react'
import type { JournalExperience } from '@/lib/db/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type TrackingEditorsProps = {
  experiences: JournalExperience[]
  onExperiencesChange: (next: JournalExperience[]) => void
}

export function TrackingEditors({ experiences, onExperiencesChange }: TrackingEditorsProps) {
  const updateExperience = (index: number, patch: Partial<JournalExperience>) => {
    onExperiencesChange(experiences.map((experience, i) => i === index ? { ...experience, ...patch } : experience))
  }

  return (
    <section aria-labelledby="experiences-heading" className="flex flex-col gap-3 rounded-md border border-primary/20 bg-journal-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 id="experiences-heading" className="font-mono text-[11px] uppercase tracking-widest text-primary">Activities &amp; interactions</h3>
          <p className="mt-1 text-sm text-muted-foreground">Capture what happened, how it felt, and what you want to remember.</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => onExperiencesChange([...experiences, { whatHappened: '', howItWent: '' }])}><Plus data-icon="inline-start" /> Add entry</Button>
      </div>
      {experiences.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">No activities or interactions added yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {experiences.map((item, index) => (
            <fieldset key={index} className="flex flex-col gap-3 rounded-md border border-primary/20 bg-journal-6 p-3">
              <legend className="sr-only">Activity or interaction {index + 1}</legend>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Entry {index + 1}</span>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove entry ${index + 1}`} onClick={() => onExperiencesChange(experiences.filter((_, i) => i !== index))}><X /></Button>
              </div>
              <Textarea aria-label="What happened?" aria-describedby={`experience-happened-limit-${index}`} maxLength={8000} rows={3} value={item.whatHappened ?? ''} onChange={(event) => updateExperience(index, { whatHappened: event.target.value })} placeholder="What did you do or what happened?" />
              <p id={`experience-happened-limit-${index}`} className="text-sm text-muted-foreground">{(item.whatHappened ?? '').length.toLocaleString()} / 8,000 characters{(item.whatHappened ?? '').length >= 8000 ? ' — limit reached' : ''}</p>
              <Input aria-label="Who was involved (optional)" value={item.person ?? ''} maxLength={500} onChange={(event) => updateExperience(index, { person: event.target.value })} placeholder="Who was involved? (optional)" />
              <Input aria-label="Time spent (optional)" value={item.duration ?? ''} maxLength={80} onChange={(event) => updateExperience(index, { duration: event.target.value })} placeholder="Time spent (optional) — e.g. 30 min" />
              <Textarea aria-label="How did it feel?" aria-describedby={`experience-feelings-limit-${index}`} maxLength={8000} rows={3} value={item.howItWent ?? ''} onChange={(event) => updateExperience(index, { howItWent: event.target.value })} placeholder="How did you feel?" />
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
