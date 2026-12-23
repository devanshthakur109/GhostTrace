import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Archive, ArchiveRestore, Check, Copy, Globe, X } from 'lucide-react'
import { colors, type Draft, type Project } from '../../shared/workspace.ts'
import { message, request, RequestFailure } from './api.ts'

export function ProjectDialog({ current, close, saved, expired }: {
  current?: Project
  close: () => void
  saved: (notice: string) => void
  expired: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState<Draft>({
    name: current?.name ?? '', origin: current?.origin ?? '', color: current?.color ?? 'Lime',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => { dialog.current?.showModal() }, [])

  async function save(data: Draft | { archived: boolean }, notice: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (current) await request('projects/' + current.id, data, 'PATCH')
      else await request('projects', data)
      saved(notice)
    } catch (err) {
      if (err instanceof RequestFailure && err.status === 401) expired()
      else setError(message(err))
    } finally { setBusy(false) }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (current?.archived) void save({ archived: false }, 'Project restored')
    else void save(draft, current ? 'Project updated' : 'Project created')
  }
  return <dialog ref={dialog} className="project-dialog" aria-labelledby="project-title" onCancel={e => {
    if (busy) e.preventDefault()
    else close()
  }}>
    <form onSubmit={submit}>
      <div className="dialog-header">
        <h2 id="project-title">{current ? current.archived ? 'Archived project' : 'Project settings' : 'New project'}</h2>
        <button type="button" aria-label="Close" onClick={close} disabled={busy}><X size={20}/></button>
      </div>
      {current?.archived && <p>Restore this project to edit it or show it in your active list.</p>}
      <label className="field">Project name
        <span className="entry"><input name="name" required autoFocus maxLength={60} placeholder="e.g. Checkout demo"
          disabled={current?.archived} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></span>
      </label>
      <label className="field"><span>Website URL <small>(optional)</small></span>
        <span className="entry"><Globe size={17}/><input type="url" name="origin" placeholder="http://localhost:3000" maxLength={300}
          disabled={current?.archived} value={draft.origin} onChange={e => setDraft({ ...draft, origin: e.target.value })}/></span>
      </label>
      <fieldset disabled={current?.archived}><legend>Project color</legend>
        {colors.map(color => <label key={color} className={'color c-' + color} title={color}>
          <input type="radio" name="color" aria-label={color} checked={draft.color === color} onChange={() => setDraft({ ...draft, color })}/>
          {draft.color === color && <Check size={15}/>}
        </label>)}
      </fieldset>
      {current && <div className="field">Project ID
        <div className="copy-id"><span>{current.id}</span><button type="button" aria-label="Copy project ID" onClick={async () => {
          try {
            await navigator.clipboard.writeText(current.id)
            setCopied(true)
          } catch { setError('Select and copy the project ID manually.') }
        }}>{copied ? <Check size={16}/> : <Copy size={16}/>}</button></div>
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions">
        {current && !current.archived
          ? <button disabled={busy} type="button" className="subtle" onClick={() => save({ archived: true }, 'Project archived')}>
              <Archive size={16}/>Archive</button>
          : <button type="button" disabled={busy} className="subtle" onClick={close}>Cancel</button>}
        <button className="primary" disabled={busy || !draft.name.trim()}>
          {current?.archived && <ArchiveRestore size={16}/>}
          {busy ? 'Saving…' : !current ? 'Create project' : current.archived ? 'Restore project' : 'Save changes'}
        </button>
      </div>
    </form>
  </dialog>
}
