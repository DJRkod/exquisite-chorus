// The owner's Edit project form, shown in the project page header. It edits
// the same details New Project asks for, with the same fields and checks. A
// failed save keeps the draft; an expired session signs in again in place.
import type { ProjectDto, UpdateProjectRequest } from '@exquisite-chorus/shared'
import { useEffect, useState, type FormEvent } from 'react'
import { ApiError } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import { SESSION_EXPIRED } from '../recordings/upload.ts'
import ProjectDetailsFields from './ProjectDetailsFields.tsx'
import {
  detailsFromProject,
  updateFromDetails,
  validateDetails,
  type ProjectDetailErrors,
  type ProjectDetails,
} from './projectDetails.ts'

const ID = 'pp-edit'

type Save = { phase: 'idle' } | { phase: 'saving' } | { phase: 'error'; message: string; sessionExpired: boolean }

interface Props {
  project: ProjectDto
  save: (input: UpdateProjectRequest) => Promise<ProjectDto>
  onSaved: (project: ProjectDto) => void
  onCancel: () => void
}

export default function EditProjectForm({ project, save, onSaved, onCancel }: Props) {
  const [draft, setDraft] = useState<ProjectDetails>(() => detailsFromProject(project))
  const [errors, setErrors] = useState<ProjectDetailErrors>({})
  const [status, setStatus] = useState<Save>({ phase: 'idle' })
  const saving = status.phase === 'saving'

  useEffect(() => {
    document.getElementById(`${ID}-title`)?.focus()
  }, [])

  async function handleSave() {
    if (saving) return
    const found = validateDetails(draft)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setStatus({ phase: 'saving' })
    try {
      onSaved(await save(updateFromDetails(draft)))
    } catch (err) {
      const expired = err instanceof ApiError && err.status === 401
      setStatus({
        phase: 'error',
        message: expired ? SESSION_EXPIRED : errorMessage(err, "Couldn't save your changes. Try again."),
        sessionExpired: expired,
      })
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void handleSave()
  }

  const expired = status.phase === 'error' && status.sessionExpired

  return (
    <div className="pp-edit">
      <form aria-label="Edit project" onSubmit={handleSubmit} noValidate>
        <ProjectDetailsFields
          id={ID}
          value={draft}
          onChange={(change) => setDraft((d) => ({ ...d, ...change }))}
          errors={errors}
        />
        <p role="status">{saving && 'Saving…'}</p>
        {status.phase === 'error' && (
          <p className="form-error" role="alert">
            {status.message}
          </p>
        )}
        <div className="pp-edit-actions">
          <button type="button" className="btn" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
          {!expired && (
            <button type="submit" className="btn primary" disabled={saving}>
              Save
            </button>
          )}
        </div>
      </form>
      {/* Outside the edit form: a form cannot hold another form. */}
      {expired && <ReauthForm label="Sign in and save" onSignedIn={() => void handleSave()} />}
    </div>
  )
}
