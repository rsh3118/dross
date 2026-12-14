'use client'

import { Plus, X } from 'lucide-react'
import type { JournalFeeling } from '@/lib/db/schema'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type FeelingsEditorProps = {
  title: string
  tone: 'positive' | 'negative'
  entries: JournalFeeling[]
  onChange: (entries: JournalFeeling[]) => void
}

export function FeelingsEditor({ title, tone, entries, onChange }: FeelingsEditorProps) {
  const updateEntry = (index: number, patch: Partial<JournalFeeling>) => {
    onChange(entries.map((entry, currentIndex) => currentIndex === index ? { ...entry, ...patch } : entry))
  }

  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-md border border-primary/15 bg-journal-4 p-3">
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{title}</h4>
        <Button type="button" variant="outline" size="sm" disabled={entries.length >= 200} onClick={() => onChange([...entries, { feeling: '', when: '', why: '' }])}>
          <Plus data-icon="inline-start" /> Add feeling
        </Button>
      </div>
      {entries.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">No {tone} feelings added yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {entries.map((entry, index) => (
            <fieldset key={index} className="flex flex-col gap-3 rounded-md border border-primary/20 bg-journal-6 p-3">
              <legend className="sr-only">{title} {index + 1}</legend>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Feeling {index + 1}</span>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${tone} feeling ${index + 1}`} onClick={() => onChange(entries.filter((_, currentIndex) => currentIndex !== index))}>
                  <X />
                </Button>
              </div>
              <Input aria-label={`${tone} feeling ${index + 1}`} maxLength={500} value={entry.feeling} onChange={(event) => updateEntry(index, { feeling: event.target.value })} placeholder="What did you feel?" />
              <Input aria-label={`When you felt ${entry.feeling || `feeling ${index + 1}`}`} maxLength={500} value={entry.when} onChange={(event) => updateEntry(index, { when: event.target.value })} placeholder="When did you feel it?" />
              <Input aria-label={`Why you felt ${entry.feeling || `feeling ${index + 1}`}`} maxLength={500} value={entry.why} onChange={(event) => updateEntry(index, { why: event.target.value })} placeholder="Why did you feel it?" />
            </fieldset>
          ))}
        </div>
      )}
    </section>
  )
}
