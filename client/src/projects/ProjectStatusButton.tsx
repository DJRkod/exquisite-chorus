// The owner's Close / Reopen button, on the project page and in My projects.
// Closing asks first, since the project leaves the feed; reopening does not.
// The new status shows only once the server has stored it.
import type { ProjectDto, ProjectStatus } from '@exquisite-chorus/shared'
import { useState } from 'react'
import { errorMessage } from '../auth/errorMessage.ts'
import './projectStatusButton.css'

interface Props {
  project: ProjectDto
  /** Sends the new status; resolves to the updated project. */
  save: (status: ProjectStatus) => Promise<ProjectDto>
  onSaved: (project: ProjectDto) => void
}

export default function ProjectStatusButton({ project, save, onSaved }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const closing = project.status === 'open'
  const verb = closing ? 'Close' : 'Reopen'

  async function handleClick() {
    if (busy) return
    if (
      closing &&
      !window.confirm(
        `Close “${project.title}”? It leaves the feed and stops taking new parts. You can reopen it later.`,
      )
    )
      return
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      const saved = await save(closing ? 'closed' : 'open')
      onSaved(saved)
      setNotice(saved.status === 'closed' ? 'Closed to new parts.' : 'Reopened.')
    } catch (err) {
      setError(`Couldn't ${verb.toLowerCase()} the project. ${errorMessage(err)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="project-status">
      {/* Stays focusable while the request runs (aria-disabled, not disabled). */}
      <button
        type="button"
        className="btn"
        aria-disabled={busy}
        aria-label={`${verb} ${project.title}`}
        onClick={handleClick}
      >
        {busy ? (closing ? 'Closing…' : 'Reopening…') : verb}
      </button>
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
      <span className="visually-hidden" role="status">
        {notice}
      </span>
    </span>
  )
}
