// "Start a project", in the prototype's three steps: pick the unfinished
// track, describe it (title and needs required, every tag optional), then
// check and publish. Publishing uploads the track (presign → S3 → confirm, the
// recordings flow) and then creates the project with that recording attached.
// A failed step retries from where it stopped: a confirmed recording is never
// uploaded twice.
import type { ContributionLevels, ProjectDto, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { MAX_UPLOAD_MB } from '@exquisite-chorus/shared/recordings'
import { LEVEL_FIELDS } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, createProject, type NewProjectRequest } from '../api/client.ts'
import { errorMessage, GENERIC_ERROR } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import LevelSliders from '../components/LevelSliders.tsx'
import { LEVEL_LABELS, NOT_STATED } from '../components/levels.ts'
import SkillPicker from '../components/SkillPicker.tsx'
import type { Take } from '../recordings/recorder.ts'
import { checkAudioFile, measureDuration, SaveError, saveTake, SESSION_EXPIRED, type SaveFrom } from '../recordings/upload.ts'
import { customTags, filledNotes, formatDuration, withNote } from './format.ts'
import ProjectDetailsFields from './ProjectDetailsFields.tsx'
import {
  EMPTY_PROJECT_DETAILS,
  musicalKey,
  otherNote,
  validateDetails,
  type ProjectDetailErrors,
  type ProjectDetails,
} from './projectDetails.ts'
import './newProjectPage.css'

export { BPM_INVALID, TITLE_REQUIRED } from './projectDetails.ts'
export const NEEDS_REQUIRED = 'Pick at least one part it needs.'

type Step = 'track' | 'details' | 'review' | 'published'

interface Track extends Take {
  name: string
}

interface Details extends ProjectDetails {
  needs: Skill[]
  needNotes: SkillNotes
  /** How version 1 was made; only the levels that were set. */
  levels: ContributionLevels
}

const EMPTY_DETAILS: Details = { ...EMPTY_PROJECT_DETAILS, needs: [], needNotes: {}, levels: {} }

interface DetailErrors extends ProjectDetailErrors {
  needs?: string
}

type Publish =
  | { phase: 'idle' }
  | { phase: 'uploading'; percent: number }
  | { phase: 'finalizing' }
  | { phase: 'creating' }
  | { phase: 'error'; message: string; sessionExpired: boolean }

function validate(d: Details): DetailErrors {
  const errors: DetailErrors = validateDetails(d)
  if (d.needs.length === 0) errors.needs = NEEDS_REQUIRED
  return errors
}

/** The request body: blank optional fields are left out, as the API expects. */
function toRequest(d: Details, recordingId?: string): NewProjectRequest {
  const description = d.description.trim()
  const needNotes = filledNotes(d.needNotes)
  const key = musicalKey(d)
  const genreNote = otherNote(d.genres, d.genreNote)
  const moodNote = otherNote(d.moods, d.moodNote)
  return {
    title: d.title.trim(),
    needs: d.needs,
    ...(Object.keys(needNotes).length ? { needNotes } : {}),
    ...(recordingId ? { recordingId } : {}),
    ...(description ? { description } : {}),
    ...(d.bpm.trim() ? { bpm: Number(d.bpm) } : {}),
    ...(key ? { musicalKey: key } : {}),
    ...(d.genres.length ? { genres: d.genres } : {}),
    ...(genreNote ? { genreNote } : {}),
    ...(d.moods.length ? { moods: d.moods } : {}),
    ...(moodNote ? { moodNote } : {}),
    ...d.levels,
  }
}

const orList = (skills: readonly string[]) => skills.join(' or ')

export default function NewProjectPage() {
  const [step, setStep] = useState<Step>('track')
  const [track, setTrack] = useState<Track | null>(null)
  const [trackNotice, setTrackNotice] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [details, setDetails] = useState<Details>(EMPTY_DETAILS)
  const [errors, setErrors] = useState<DetailErrors>({})
  const [publish, setPublish] = useState<Publish>({ phase: 'idle' })
  const [published, setPublished] = useState<ProjectDto | null>(null)

  // The confirmed recording for the current track, once uploaded, so a retry
  // after a failed create skips the upload.
  const recordingId = useRef<string | null>(null)
  // Where the upload resumes after a failure (see saveTake).
  const resumeFrom = useRef<SaveFrom>({ step: 'upload' })
  const heading = useRef<HTMLHeadingElement>(null)
  const mounted = useRef(true)
  const firstRender = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Move focus to each new step's heading so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    heading.current?.focus()
  }, [step])

  const busy = publish.phase === 'uploading' || publish.phase === 'finalizing' || publish.phase === 'creating'

  function update<K extends keyof Details>(key: K, value: Details[K]) {
    setDetails((d) => ({ ...d, [key]: value }))
  }

  // ---- step 1: the track ----

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const problem = checkAudioFile(file)
    if (problem) {
      setTrackNotice(problem)
      return
    }
    setTrackNotice(null)
    setPreparing(true)
    const durationMs = await measureDuration(file)
    if (!mounted.current) return
    setPreparing(false)
    // A new file needs a new upload.
    recordingId.current = null
    resumeFrom.current = { step: 'upload' }
    setTrack({ blob: file, contentType: file.type, name: file.name, ...(durationMs === undefined ? {} : { durationMs }) })
  }

  function clearTrack() {
    recordingId.current = null
    resumeFrom.current = { step: 'upload' }
    setTrack(null)
  }

  // ---- step 2: details ----

  function handleReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validate(details)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setPublish({ phase: 'idle' })
    setStep('review')
  }

  // ---- step 3: publish ----

  async function handlePublish() {
    if (!track || busy) return

    let id = recordingId.current
    if (!id) {
      const from = resumeFrom.current
      setPublish(from.step === 'upload' ? { phase: 'uploading', percent: 0 } : { phase: 'finalizing' })
      try {
        const saved = await saveTake(track, from, {
          onProgress: (percent) => mounted.current && setPublish({ phase: 'uploading', percent }),
          onFinalizing: () => mounted.current && setPublish({ phase: 'finalizing' }),
        })
        id = saved.id
        recordingId.current = id
      } catch (err) {
        if (!mounted.current) return
        const failure = err instanceof SaveError ? err : null
        resumeFrom.current = failure?.resume ?? { step: 'upload' }
        setPublish({
          phase: 'error',
          message: failure?.message ?? GENERIC_ERROR,
          sessionExpired: failure?.sessionExpired ?? false,
        })
        return
      }
      if (!mounted.current) return
    }

    setPublish({ phase: 'creating' })
    try {
      const project = await createProject(toRequest(details, id))
      if (!mounted.current) return
      setPublished(project)
      setPublish({ phase: 'idle' })
      setStep('published')
    } catch (err) {
      if (!mounted.current) return
      const expired = err instanceof ApiError && err.status === 401
      setPublish({
        phase: 'error',
        message: expired ? SESSION_EXPIRED : errorMessage(err, 'Publishing failed. Retry to finish.'),
        sessionExpired: expired,
      })
    }
  }

  function startOver() {
    clearTrack()
    setDetails(EMPTY_DETAILS)
    setErrors({})
    setPublish({ phase: 'idle' })
    setPublished(null)
    setTrackNotice(null)
    setStep('track')
  }

  // ---- render ----

  if (step === 'published' && published) {
    return (
      <main className="new-project">
        <h1 ref={heading} tabIndex={-1}>
          Your project is published
        </h1>
        <p>
          <strong>{published.title}</strong> is open to musicians who play {orList(published.needs)}.
        </p>
        <div className="np-actions">
          <Link className="btn primary" to={`/projects/${encodeURIComponent(published.id)}`}>
            Open the project
          </Link>
          <button type="button" className="btn" onClick={startOver}>
            Start another project
          </button>
        </div>
      </main>
    )
  }

  if (step === 'review' && track) {
    const key = musicalKey(details)
    // [label, value, what an empty value shows as]
    const rows: [string, string | null, string?][] = [
      ['Track', [track.name, formatDuration(track.durationMs)].filter(Boolean).join(' · ')],
      ['Title', details.title.trim()],
      ['BPM', details.bpm.trim() || null],
      ['Key', key],
      ['Genres', customTags(details.genres, details.genreNote).join(', ') || null],
      ['Moods', customTags(details.moods, details.moodNote).join(', ') || null],
      ['Needs', details.needs.map((need) => withNote(need, details.needNotes[need]?.trim())).join(', ')],
      ['Note to contributors', details.description.trim() || null],
      ...LEVEL_FIELDS.map((field): [string, string | null, string] => [
        LEVEL_LABELS[field],
        details.levels[field] ?? null,
        NOT_STATED,
      ]),
    ]
    return (
      <main className="new-project">
        <p className="label">Step 3 of 3</p>
        <h1 ref={heading} tabIndex={-1}>
          Check and publish
        </h1>
        <dl className="np-summary">
          {rows.map(([label, value, empty = 'Not set']) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value ?? <span className="hint">{empty}</span>}</dd>
            </div>
          ))}
        </dl>
        <p>
          It goes to musicians who play <strong>{orList(details.needs)}</strong>.
        </p>
        <p role="status">
          {publish.phase === 'uploading' && `Uploading your track… ${publish.percent}%`}
          {publish.phase === 'finalizing' && 'Finishing the upload…'}
          {publish.phase === 'creating' && 'Publishing your project…'}
        </p>
        {publish.phase === 'error' && (
          <div>
            <p className="form-error" role="alert">
              {publish.message}
            </p>
            {publish.sessionExpired && <ReauthForm label="Sign in and save" onSignedIn={handlePublish} />}
          </div>
        )}
        <div className="np-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => setStep('details')}>
            Edit
          </button>
          {!(publish.phase === 'error' && publish.sessionExpired) && (
            <button type="button" className="btn primary" disabled={busy} onClick={handlePublish}>
              {publish.phase === 'error' ? 'Retry' : 'Publish project'}
            </button>
          )}
        </div>
      </main>
    )
  }

  if (step !== 'track' && track) {
    return (
      <main className="new-project">
        <p className="label">Step 2 of 3</p>
        <h1 ref={heading} tabIndex={-1}>
          Describe it
        </h1>
        <p className="hint">Only the title and what it needs are required. Tags help the right people find it.</p>
        <form onSubmit={handleReview} noValidate>
          <ProjectDetailsFields
            id="np"
            value={details}
            onChange={(change) => setDetails((d) => ({ ...d, ...change }))}
            errors={errors}
          >
            <SkillPicker
              id="np-needs"
              legend="What does it need?"
              hint="Musicians who play these see your project in their feed."
              value={details.needs}
              onChange={(needs) => update('needs', needs)}
              notes={details.needNotes}
              onNotesChange={(notes) => update('needNotes', notes)}
              error={errors.needs}
            />

            <LevelSliders id="np-levels" value={details.levels} onChange={(levels) => update('levels', levels)} />
          </ProjectDetailsFields>

          <div className="np-actions">
            <button type="button" className="btn" onClick={() => setStep('track')}>
              Back
            </button>
            <button type="submit" className="btn primary">
              Review
            </button>
          </div>
        </form>
      </main>
    )
  }

  return (
    <main className="new-project">
      <p className="label">Step 1 of 3</p>
      <h1 ref={heading} tabIndex={-1}>
        Start a project
      </h1>
      <p className="hint">Upload the unfinished track. It can be rough: a voice memo, a loop, a demo.</p>
      {track ? (
        <div className="np-track">
          <span>
            {track.name}
            {formatDuration(track.durationMs) && ` · ${formatDuration(track.durationMs)}`}
          </span>
          <button type="button" className="btn" onClick={clearTrack}>
            Remove
          </button>
        </div>
      ) : (
        <label className="file-pick">
          Choose an audio file
          <input type="file" accept="audio/*" className="visually-hidden" disabled={preparing} onChange={handlePick} />
        </label>
      )}
      <p className="hint">Audio files up to {MAX_UPLOAD_MB} MB.</p>
      {preparing && <p role="status">Reading the file…</p>}
      {trackNotice && (
        <p className="form-error" role="alert">
          {trackNotice}
        </p>
      )}
      <div className="np-actions">
        <button type="button" className="btn primary" disabled={!track} onClick={() => setStep('details')}>
          Continue
        </button>
      </div>
    </main>
  )
}
