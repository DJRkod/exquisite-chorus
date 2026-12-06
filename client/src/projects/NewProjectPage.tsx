// "Start a project", in the prototype's three steps: pick the unfinished
// track, describe it (title and needs required, every tag optional), then
// check and publish. Publishing uploads the track (presign → S3 → confirm, the
// recordings flow) and then creates the project with that recording attached.
// A failed step retries from where it stopped: a confirmed recording is never
// uploaded twice.
import type { ContributionLevels, ProjectDto, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { MAX_UPLOAD_MB } from '@exquisite-chorus/shared/recordings'
import { GENRES, KEY_MODES, KEY_NOTE_NAMES, LEVEL_FIELDS, MOODS } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, createProject, type NewProjectRequest } from '../api/client.ts'
import { errorMessage, GENERIC_ERROR } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import LevelSliders from '../components/LevelSliders.tsx'
import { LEVEL_LABELS, NOT_STATED } from '../components/levels.ts'
import NoteInput from '../components/NoteInput.tsx'
import SkillPicker from '../components/SkillPicker.tsx'
import type { Take } from '../recordings/recorder.ts'
import { checkAudioFile, measureDuration, SaveError, saveTake, SESSION_EXPIRED, type SaveFrom } from '../recordings/upload.ts'
import { customTag, filledNotes, formatDuration, withNote } from './format.ts'
import './newProjectPage.css'

// Mirror the server's project limits (server/src/models/project.model.ts);
// the server still decides.
export const TITLE_MAX = 140
export const DESCRIPTION_MAX = 2000
export const BPM_MIN = 20
export const BPM_MAX = 400

export const TITLE_REQUIRED = 'Give your project a title.'
export const NEEDS_REQUIRED = 'Pick at least one part it needs.'
export const BPM_INVALID = `BPM must be a whole number from ${BPM_MIN} to ${BPM_MAX}.`

type Step = 'track' | 'details' | 'review' | 'published'

interface Track extends Take {
  name: string
}

interface Details {
  title: string
  bpm: string
  keyNote: string
  keyMode: (typeof KEY_MODES)[number]
  genre: string
  /** Typed genre, kept only while genre is 'Other'. */
  genreNote: string
  mood: string
  moodNote: string
  needs: Skill[]
  needNotes: SkillNotes
  description: string
  /** How version 1 was made; only the levels that were set. */
  levels: ContributionLevels
}

const EMPTY_DETAILS: Details = {
  title: '',
  bpm: '',
  keyNote: '',
  keyMode: 'major',
  genre: '',
  genreNote: '',
  mood: '',
  moodNote: '',
  needs: [],
  needNotes: {},
  description: '',
  levels: {},
}

interface DetailErrors {
  title?: string
  bpm?: string
  needs?: string
}

type Publish =
  | { phase: 'idle' }
  | { phase: 'uploading'; percent: number }
  | { phase: 'finalizing' }
  | { phase: 'creating' }
  | { phase: 'error'; message: string; sessionExpired: boolean }

function validate(d: Details): DetailErrors {
  const errors: DetailErrors = {}
  const title = d.title.trim()
  if (!title) errors.title = TITLE_REQUIRED
  else if (title.length > TITLE_MAX) errors.title = `Keep the title under ${TITLE_MAX + 1} characters.`
  if (d.bpm.trim()) {
    const bpm = Number(d.bpm)
    if (!Number.isInteger(bpm) || bpm < BPM_MIN || bpm > BPM_MAX) errors.bpm = BPM_INVALID
  }
  if (d.needs.length === 0) errors.needs = NEEDS_REQUIRED
  return errors
}

/** The request body: blank optional fields are left out, as the API expects. */
function toRequest(d: Details, recordingId?: string): NewProjectRequest {
  const description = d.description.trim()
  const needNotes = filledNotes(d.needNotes)
  const genreNote = d.genre === 'Other' ? d.genreNote.trim() : ''
  const moodNote = d.mood === 'Other' ? d.moodNote.trim() : ''
  return {
    title: d.title.trim(),
    needs: d.needs,
    ...(Object.keys(needNotes).length ? { needNotes } : {}),
    ...(recordingId ? { recordingId } : {}),
    ...(description ? { description } : {}),
    ...(d.bpm.trim() ? { bpm: Number(d.bpm) } : {}),
    ...(d.keyNote ? { musicalKey: `${d.keyNote} ${d.keyMode}` } : {}),
    ...(d.genre ? { genre: d.genre } : {}),
    ...(genreNote ? { genreNote } : {}),
    ...(d.mood ? { mood: d.mood } : {}),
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

  // Leaving Other discards its description, so it can't come back by surprise.
  function chooseTag(tag: 'genre' | 'mood', value: string) {
    setDetails((d) => ({ ...d, [tag]: value, ...(value === 'Other' ? {} : { [`${tag}Note`]: '' }) }))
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
    const key = details.keyNote ? `${details.keyNote} ${details.keyMode}` : null
    // [label, value, what an empty value shows as]
    const rows: [string, string | null, string?][] = [
      ['Track', [track.name, formatDuration(track.durationMs)].filter(Boolean).join(' · ')],
      ['Title', details.title.trim()],
      ['BPM', details.bpm.trim() || null],
      ['Key', key],
      ['Genre', customTag(details.genre, details.genreNote)],
      ['Mood', customTag(details.mood, details.moodNote)],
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
          <label htmlFor="np-title">Title</label>
          <input
            id="np-title"
            value={details.title}
            maxLength={TITLE_MAX}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? 'np-title-error' : undefined}
            onChange={(e) => update('title', e.target.value)}
          />
          {errors.title && (
            <p id="np-title-error" className="form-error">
              {errors.title}
            </p>
          )}

          <div className="np-tags">
            <div>
              <label htmlFor="np-bpm">BPM</label>
              <input
                id="np-bpm"
                type="number"
                inputMode="numeric"
                min={BPM_MIN}
                max={BPM_MAX}
                step={1}
                value={details.bpm}
                aria-invalid={errors.bpm ? true : undefined}
                aria-describedby={errors.bpm ? 'np-bpm-error' : undefined}
                onChange={(e) => update('bpm', e.target.value)}
              />
              {errors.bpm && (
                <p id="np-bpm-error" className="form-error">
                  {errors.bpm}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="np-key">Key</label>
              <div className="np-key">
                <select id="np-key" value={details.keyNote} onChange={(e) => update('keyNote', e.target.value)}>
                  <option value="">Not sure</option>
                  {KEY_NOTE_NAMES.map((note) => (
                    <option key={note}>{note}</option>
                  ))}
                </select>
                <select
                  aria-label="Major or minor"
                  value={details.keyMode}
                  disabled={!details.keyNote}
                  onChange={(e) => update('keyMode', e.target.value as Details['keyMode'])}
                >
                  {KEY_MODES.map((mode) => (
                    <option key={mode}>{mode}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="np-genre">Genre</label>
              <select id="np-genre" value={details.genre} onChange={(e) => chooseTag('genre', e.target.value)}>
                <option value="">None</option>
                {GENRES.map((genre) => (
                  <option key={genre}>{genre}</option>
                ))}
              </select>
              {details.genre === 'Other' && (
                <NoteInput id="np-genre-note" entry="genre" value={details.genreNote} onChange={(text) => update('genreNote', text)} />
              )}
            </div>
            <div>
              <label htmlFor="np-mood">Mood</label>
              <select id="np-mood" value={details.mood} onChange={(e) => chooseTag('mood', e.target.value)}>
                <option value="">None</option>
                {MOODS.map((mood) => (
                  <option key={mood}>{mood}</option>
                ))}
              </select>
              {details.mood === 'Other' && (
                <NoteInput id="np-mood-note" entry="mood" value={details.moodNote} onChange={(text) => update('moodNote', text)} />
              )}
            </div>
          </div>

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

          <label htmlFor="np-description">
            Note to contributors <span className="hint">(optional)</span>
          </label>
          <textarea
            id="np-description"
            rows={4}
            maxLength={DESCRIPTION_MAX}
            placeholder="What you’re hearing for it, what to leave alone"
            value={details.description}
            onChange={(e) => update('description', e.target.value)}
          />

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
