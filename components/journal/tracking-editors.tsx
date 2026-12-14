'use client'

import { Plus, X } from 'lucide-react'
import type { JournalInteraction, JournalTimeSpent } from '@/lib/db/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type TrackingEditorsProps = {
  interactions: JournalInteraction[]
  timeSpent: JournalTimeSpent[]
  onInteractionsChange: (next: JournalInteraction[]) => void
  onTimeSpentChange: (next: JournalTimeSpent[]) => void
}

export function TrackingEditors({ interactions, timeSpent, onInteractionsChange, onTimeSpentChange }: TrackingEditorsProps) {
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="activity-heading" className="flex flex-col gap-3 rounded-md border border-primary/20 bg-journal-4 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 id="activity-heading" className="font-mono text-[11px] uppercase tracking-widest text-primary">Activity</h3>
            <p className="mt-1 text-sm text-muted-foreground">What you did, how long, and how it felt.</p>
          </div>
        </div>
        {timeSpent.length === 0 ? (
          <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">No activities added yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {timeSpent.map((item, index) => (
              <fieldset key={index} className="flex flex-col gap-3 rounded-md border border-primary/20 bg-journal-6 p-3">
                <legend className="sr-only">Time spent {index + 1}</legend>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Activity {index + 1}</span>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove activity ${index + 1}`} onClick={() => onTimeSpentChange(timeSpent.filter((_, i) => i !== index))}><X /></Button>
                </div>
                <div className="flex flex-col gap-1">
                  <Textarea aria-label="Activity or category" aria-describedby={`activity-limit-${index}`} maxLength={8000} rows={3} value={item.activity} onChange={(event) => onTimeSpentChange(timeSpent.map((record, i) => i === index ? { ...record, activity: event.target.value } : record))} placeholder="What did you do?" />
                  <p id={`activity-limit-${index}`} className="text-sm text-muted-foreground">{item.activity.length.toLocaleString()} / 8,000 characters{item.activity.length >= 8000 ? ' — limit reached' : ''}</p>
                </div>
                <Input aria-label="Time spent (optional)" value={item.duration ?? (item.minutes ? `${item.minutes} min` : '')} onChange={(event) => onTimeSpentChange(timeSpent.map((record, i) => i === index ? { ...record, duration: event.target.value, minutes: undefined } : record))} placeholder="30 min, 1 hour, or a short note" maxLength={80} />
                <div className="flex flex-col gap-1">
                  <Textarea aria-label="How you felt about the time" aria-describedby={`activity-feelings-limit-${index}`} maxLength={8000} rows={3} value={item.feelings} onChange={(event) => onTimeSpentChange(timeSpent.map((record, i) => i === index ? { ...record, feelings: event.target.value } : record))} placeholder="How did that time feel?" />
                  <p id={`activity-feelings-limit-${index}`} className="text-sm text-muted-foreground">{item.feelings.length.toLocaleString()} / 8,000 characters{item.feelings.length >= 8000 ? ' — limit reached' : ''}</p>
                </div>
                <Input aria-label="Notes about this activity" value={item.notes} onChange={(event) => onTimeSpentChange(timeSpent.map((record, i) => i === index ? { ...record, notes: event.target.value } : record))} placeholder="Notes (optional)" />
              </fieldset>
            ))}
          </div>
        )}
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onTimeSpentChange([...timeSpent, { activity: '', duration: '', feelings: '', notes: '' }])}><Plus data-icon="inline-start" /> Add activity</Button>
      </section>

      <section aria-labelledby="interactions-heading" className="flex flex-col gap-3 rounded-md border border-primary/15 bg-journal-2 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 id="interactions-heading" className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Interactions</h3>
            <p className="mt-1 text-sm text-muted-foreground">People you connected with and what you learned.</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onInteractionsChange([...interactions, { person: '', interaction: '', feelings: '', learnedAboutPerson: '', followUpActionItems: '' }])}><Plus data-icon="inline-start" /> Add person</Button>
        </div>
        {interactions.length === 0 ? (
          <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">No interactions added yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {interactions.map((item, index) => (
              <fieldset key={index} className="flex flex-col gap-3 rounded-md border border-primary/20 bg-journal-6 p-3">
                <legend className="sr-only">Interaction {index + 1}</legend>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Person {index + 1}</span>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove interaction ${index + 1}`} onClick={() => onInteractionsChange(interactions.filter((_, i) => i !== index))}><X /></Button>
                </div>
                <Input aria-label="Person" value={item.person} onChange={(event) => onInteractionsChange(interactions.map((record, i) => i === index ? { ...record, person: event.target.value } : record))} placeholder="Who did you interact with?" />
                <div className="flex flex-col gap-1">
                  <Textarea aria-label="Interaction" aria-describedby={`interaction-limit-${index}`} maxLength={8000} value={item.interaction} onChange={(event) => onInteractionsChange(interactions.map((record, i) => i === index ? { ...record, interaction: event.target.value } : record))} placeholder="What did you do together?" rows={3} className="min-w-0 field-sizing-fixed resize-y" />
                  <p id={`interaction-limit-${index}`} className="text-sm text-muted-foreground">{item.interaction.length.toLocaleString()} / 8,000 characters{item.interaction.length >= 8000 ? ' — limit reached' : ''}</p>
                </div>
                <div className="flex flex-col gap-1">
                  <Textarea aria-label="How you felt" aria-describedby={`interaction-feelings-limit-${index}`} maxLength={8000} rows={3} value={item.feelings} onChange={(event) => onInteractionsChange(interactions.map((record, i) => i === index ? { ...record, feelings: event.target.value } : record))} placeholder="How did you feel?" />
                  <p id={`interaction-feelings-limit-${index}`} className="text-sm text-muted-foreground">{item.feelings.length.toLocaleString()} / 8,000 characters{item.feelings.length >= 8000 ? ' — limit reached' : ''}</p>
                </div>
                <Textarea aria-label="What did I learn about this person?" maxLength={8000} rows={3} value={item.learnedAboutPerson ?? ''} onChange={(event) => onInteractionsChange(interactions.map((record, i) => i === index ? { ...record, learnedAboutPerson: event.target.value } : record))} placeholder="What did I learn about this person?" />
                <Textarea aria-label="Follow-up action items" maxLength={8000} rows={3} value={item.followUpActionItems ?? ''} onChange={(event) => onInteractionsChange(interactions.map((record, i) => i === index ? { ...record, followUpActionItems: event.target.value } : record))} placeholder="Follow-up action items" />
              </fieldset>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
