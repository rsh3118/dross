'use client'

import { useState, useTransition } from 'react'
import useSWR from 'swr'
import { Pencil } from 'lucide-react'
import { toast } from 'sonner'
import type { Boulder, Mountain, StructurePriority, StructureStatus, TaskGroup } from '@/lib/db/schema'
import { addStructureComment, listStructureComments, updateBoulder, updateMountain } from '@/app/actions/structure'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { AssociationEditor } from '@/components/structure/association-editor'

export function StructureEditor({ item, type }: { item: Mountain | Boulder; type: 'mountain' | 'boulder' }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState(item.title)
  const [description, setDescription] = useState(item.description ?? '')
  const [status, setStatus] = useState<StructureStatus>(item.status === 'active' ? 'in_progress' : item.status === 'someday' ? 'todo' : item.status)
  const [priority, setPriority] = useState<StructurePriority>(item.priority)
  const [group, setGroup] = useState<TaskGroup>(item.group)
  const [due, setDue] = useState(item.dueAt ? new Date(item.dueAt).toISOString().slice(0, 10) : '')
  const [tags, setTags] = useState(item.tags.join(', '))
  const [comment, setComment] = useState('')
  const [pending, startTransition] = useTransition()
  const { data: comments, error, mutate } = useSWR(open ? ['structure-comments', type, item.id] : null, () => listStructureComments(type, item.id))

  function save() {
    startTransition(async () => {
      try {
        const fields = { title, description: description || null, status, priority, group, dueAt: due ? new Date(`${due}T12:00:00Z`).toISOString() : null, tags: tags.split(',').map(t => t.trim()).filter(Boolean) }
        const result = type === 'mountain' ? await updateMountain(item.id, fields) : await updateBoulder(item.id, fields)
        if (!result) throw new Error('Not found')
        toast.success('Changes saved')
        setOpen(false)
      } catch {
        toast.error('Could not save changes. Check your fields and try again.')
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={nextOpen => {
      if (nextOpen) {
        setTitle(item.title)
        setDescription(item.description ?? '')
        setStatus(item.status === 'active' ? 'in_progress' : item.status === 'someday' ? 'todo' : item.status)
        setPriority(item.priority)
        setGroup(item.group)
        setDue(item.dueAt ? new Date(item.dueAt).toISOString().slice(0, 10) : '')
        setTags(item.tags.join(', '))
        setComment('')
      }
      setOpen(nextOpen)
    }}>
      <DialogTrigger render={<Button variant="ghost" size="icon" aria-label={`Edit ${type}`}><Pencil /></Button>} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Edit {type}</DialogTitle></DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2"><Label htmlFor={`${type}-${item.id}-title`}>Title</Label><Input id={`${type}-${item.id}-title`} value={title} maxLength={160} onChange={event => setTitle(event.target.value)} /></div>
          <div className="flex flex-col gap-2"><Label htmlFor={`${type}-${item.id}-description`}>Description</Label><Textarea id={`${type}-${item.id}-description`} value={description} maxLength={2000} onChange={event => setDescription(event.target.value)} /></div>
          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-2 text-sm font-medium">Status<select className="h-10 rounded-md border bg-background px-3 text-foreground" value={status} onChange={event => setStatus(event.target.value as StructureStatus)}><option value="todo">To do</option><option value="in_progress">In progress</option><option value="paused">Paused</option><option value="done">Done</option></select></label>
            <label className="flex flex-col gap-2 text-sm font-medium">Priority<select className="h-10 rounded-md border bg-background px-3 text-foreground" value={priority} onChange={event => setPriority(event.target.value as StructurePriority)}><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
            <label className="flex flex-col gap-2 text-sm font-medium">Group<select className="h-10 rounded-md border bg-background px-3 text-foreground" value={group} onChange={event => setGroup(event.target.value as TaskGroup)}><option value="work">Work</option><option value="personal">Personal</option></select></label>
            <div className="flex flex-col gap-2"><Label htmlFor={`${type}-${item.id}-due`}>Due date</Label><Input id={`${type}-${item.id}-due`} type="date" value={due} onChange={event => setDue(event.target.value)} /></div>
          </div>
          <div className="flex flex-col gap-2"><Label htmlFor={`${type}-${item.id}-tags`}>Tags</Label><Input id={`${type}-${item.id}-tags`} value={tags} onChange={event => setTags(event.target.value)} placeholder="Separate tags with commas" /></div>
          <Button onClick={save} disabled={pending || !title.trim()}>Save changes</Button>
          {type === 'boulder' && <AssociationEditor type="boulder" id={item.id} />}
          <section className="flex flex-col gap-3" aria-label="Comments">
            <h3 className="text-sm font-semibold">Comments</h3>
            {error ? <p className="text-sm text-destructive">Could not load comments.</p> : !comments ? <p className="text-sm text-muted-foreground">Loading comments…</p> : comments.length === 0 ? <p className="text-sm text-muted-foreground">No comments yet.</p> : <ol className="flex flex-col gap-2">{comments.map(entry => <li key={entry.id} className="rounded-md border p-3"><time className="text-xs text-muted-foreground" dateTime={new Date(entry.createdAt).toISOString()}>{new Date(entry.createdAt).toLocaleString()}</time><p className="whitespace-pre-wrap text-sm">{entry.content}</p></li>)}</ol>}
            <form className="flex flex-col items-end gap-2" onSubmit={event => { event.preventDefault(); if (!comment.trim()) return; startTransition(async () => { try { await addStructureComment(type, item.id, comment); setComment(''); await mutate() } catch { toast.error('Could not add comment') } }) }}>
              <Label htmlFor={`${type}-${item.id}-comment`} className="sr-only">Add a comment</Label><Textarea id={`${type}-${item.id}-comment`} value={comment} maxLength={4000} onChange={event => setComment(event.target.value)} placeholder="Add a comment" />
              <Button type="submit" variant="outline" size="sm" disabled={pending || !comment.trim()}>Add comment</Button>
            </form>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
