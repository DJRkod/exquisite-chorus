// "Start a project", in the prototype's three steps: pick the unfinished
// track, describe it (title and needs required, every tag optional), then
// check and publish. Publishing uploads the track (presign → S3 → confirm, the
// recordings flow) and then creates the project with that recording attached.
// A failed step retries from where it stopped: a confirmed recording is never
// uploaded twice.
//
// Each step is its own history entry (?step=details, ?step=review), so browser
// Back and Forward walk the steps. Typed details are kept for the tab (see
// newProjectDraft) and leaving with unsaved work asks first.
import type { ContributionLevels, ProjectDto, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { MAX_UPLOAD_MB } from '@exquisite-chorus/shared/recordings'
import { GENRES, KEY_MODES, KEY_NOTE_NAMES, LEVEL_FIELDS, MOODS, OTHER } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, createProject, type NewProjectRequest } from '../api/client.ts'
import { errorMessage, GENERIC_ERROR } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import { useAuth } from '../auth/useAuth.ts'
import LevelSliders from '../components/LevelSliders.tsx'
import { LEVEL_LABELS, NOT_STATED } from '../components/levels.ts'
import SkillPicker from '../components/SkillPicker.tsx'
import TagPicker from '../components/TagPicker.tsx'
import type { Take } from '../recordings/recorder.ts'
import { checkAudioFile, measureDuration, SaveError, saveTake, SESSION_EXPIRED, type SaveFrom } from '../recordings/upload.ts'
import { customTags, filledNotes, formatDuration, withNote } from './format.ts'
import { clearDraft, readDraft, saveDraft } from './newProjectDraft.ts'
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
export const REPICK_NOTICE = 'Your details are kept. Pick the audio file again to continue.'
export const LEAVE_PROMPT =
  'Leave this project? Your typed details stay in this tab, but you will need to pick the audio file again.'

type Step = 'track' | 'details' | 'review' | 'published'

/** The step the address asks for; the first step has no ?step. */
function requestedStep(step: string | null): Step {
  return step === 'details' || step === 'review' || step === 'published' ? step : 'track'
}

const stepSearch = (step: Step) => (step === 'track' ? '' : `?step=${step}`)

/** Marks a history entry this page pushed, so its own Back can go back to it. */
interface StepState {
  pushedByPage?: boolean
}

interface Track extends Take {
  name: string
}

interface Details {
  title: string
  bpm: string
  keyNote: string
  keyMode: (typeof KEY_MODES)[number]
  genres: string[]
  /** Typed genre, kept only while the genres include 'Other'. */
  genreNote: string
  moods: string[]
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
  genres: [],
  genreNote: '',
  moods: [],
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

// Nothing typed yet. Details are always built from EMPTY_DETAILS (by spread,
// or by readDraft in its field order), so their keys serialize in the same order.
const EMPTY_JSON = JSON.stringify(EMPTY_DETAILS)
const isEmpty = (d: Details) => JSON.stringify(d) === EMPTY_JSON

/**
 * The BPM as it will be saved: undefined when left blank, NaN when the text is
 * not a number (`1e`, `-`), so validation reports it instead of dropping it.
 */
function bpmOf(d: Details): number | undefined {
  const text = d.bpm.trim()
  return text ? Number(text) : undefined
}

function validate(d: Details): DetailErrors {
  const errors: DetailErrors = {}
  const title = d.title.trim()
  if (!title) errors.title = TITLE_REQUIRED
  else if (title.length > TITLE_MAX) errors.title = `Keep the title under ${TITLE_MAX + 1} characters.`
  const bpm = bpmOf(d)
  if (bpm !== undefined && (!Number.isInteger(bpm) || bpm < BPM_MIN || bpm > BPM_MAX)) errors.bpm = BPM_INVALID
  if (d.needs.length === 0) errors.needs = NEEDS_REQUIRED
  return errors
}

/** The request body: blank optional fields are left out, as the API expects. */
function toRequest(d: Details, recordingId?: string): NewProjectRequest {
  const description = d.description.trim()
  const needNotes = filledNotes(d.needNotes)
  const genreNote = d.genres.includes(OTHER) ? d.genreNote.trim() : ''
  const moodNote = d.moods.includes(OTHER) ? d.moodNote.trim() : ''
  const bpm = bpmOf(d)
  return {
    title: d.title.trim(),
    needs: d.needs,
    ...(Object.keys(needNotes).length ? { needNotes } : {}),
    ...(recordingId ? { recordingId } : {}),
    ...(description ? { description } : {}),
    ...(bpm === undefined ? {} : { bpm }),
    ...(d.keyNote ? { musicalKey: `${d.keyNote} ${d.keyMode}` } : {}),
    ...(d.genres.length ? { genres: d.genres } : {}),
    ...(genreNote ? { genreNote } : {}),
    ...(d.moods.length ? { moods: d.moods } : {}),
    ...(moodNote ? { moodNote } : {}),
    ...d.levels,
  }
}

const orList = (skills: readonly string[]) => skills.join(' or ')

export default function NewProjectPage() {
  const { user } = useAuth()
  // RequireAuth renders this page only for a signed-in user.
  const userId = user?.id ?? ''
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const [restored] = useState(() => readDraft(userId, EMPTY_DETAILS))
  const [track, setTrack] = useState<Track | null>(null)
  const [trackNotice, setTrackNotice] = useState<string | null>(null)
  // A draft came back but its file could not, so the file must be picked again.
  const [repick, setRepick] = useState(restored !== null)
  const [preparing, setPreparing] = useState(false)
  const [details, setDetails] = useState<Details>(restored ?? EMPTY_DETAILS)
  const [errors, setErrors] = useState<DetailErrors>({})
  const [publish, setPublish] = useState<Publish>({ phase: 'idle' })
  const [published, setPublished] = useState<ProjectDto | null>(null)

  // The confirmed recording for the current track, once uploaded, so a retry
  // after a failed create skips the upload.
  const recordingId = useRef<string | null>(null)
  // Where the upload resumes after a failure (see saveTake).
  const resumeFrom = useRef<SaveFrom>({ step: 'upload' })
  // Set before the first await of a publish, so a second click in the same
  // frame (before `busy` re-renders) can't start a second upload and project.
  const publishing = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const mounted = useRef(true)
  const firstRender = useRef(true)

  const requested = requestedStep(searchParams.get('step'))
  const invalid = validate(details)
  const [lastRequested, setLastRequested] = useState(requested)
  if (requested !== lastRequested) {
    setLastRequested(requested)
    // Leaving the published screen (Start another project, or browser Back)
    // lets go of the project, so the page is a fresh, empty first step.
    if (lastRequested === 'published') setPublished(null)
    // Forward to a review the details no longer pass shows why.
    if (requested === 'review') setErrors(invalid)
  }

  // The step to show: the project just published, else what the address asks
  // for, unless the page can't show it: a later step needs the file, and the
  // review needs valid details.
  let step: Step = requested
  if (published) step = 'published'
  else if (requested === 'published' || (requested !== 'track' && !track)) step = 'track'
  else if (requested === 'review' && Object.keys(invalid).length > 0) step = 'details'

  const unsaved = track !== null || !isEmpty(details)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Bring the address in line with the step shown, in place, so Back doesn't
  // return to a step the page can't show.
  useEffect(() => {
    if (step !== requested) navigate({ search: stepSearch(step) }, { replace: true })
  }, [step, requested, navigate])

  // Move focus to each new step's heading so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    heading.current?.focus()
  }, [step])

  // Keep the details for this tab, so a refresh doesn't lose them.
  useEffect(() => {
    if (isEmpty(details)) clearDraft(userId)
    else saveDraft(userId, details)
  }, [details, userId])

  // Ask before leaving the page with unsaved work. Moving between the steps
  // stays on the page, and the redirect after signing out is never held up
  // (the draft is still there on signing back in).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      unsaved && nextLocation.pathname !== currentLocation.pathname && nextLocation.pathname !== '/signin',
  )
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm(LEAVE_PROMPT)) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  // A refresh, closing the tab or a typed address: the browser asks in its own words.
  useEffect(() => {
    if (!unsaved) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [unsaved])

  const busy = publish.phase === 'uploading' || publish.phase === 'finalizing' || publish.phase === 'creating'

  function goTo(next: Step) {
    navigate({ search: stepSearch(next) }, { state: { pushedByPage: true } satisfies StepState })
  }

  /** Shows a step in place of the current history entry. */
  function replaceWith(step: Step) {
    navigate({ search: stepSearch(step) }, { replace: true })
  }

  /** The on-page Back and Edit: undo this page's own step, or replace it. */
  function goBackTo(previous: Step) {
    if ((location.state as StepState | null)?.pushedByPage) navigate(-1)
    else replaceWith(previous)
  }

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
    setRepick(false)
    // A new file needs a new upload.
    recordingId.current = null
    resumeFrom.current = { step: 'upload' }
    setTrack({ blob: file, contentType: file.type, name: file.name, ...(durationMs === undefined ? {} : { durationMs }) })
  }

  function clearTrack() {
    recordingId.current = null
    resumeFrom.current = { step: 'upload' }
    setTrack(null)
    // A failure belonged to the old file; the next one starts fresh.
    if (!publishing.current) setPublish({ phase: 'idle' })
  }

  // ---- step 2: details ----

  function handleReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validate(details)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    // The publish state is left alone: an attempt still running, or one that
    // failed while the user was on this step, shows on the review.
    goTo('review')
  }

  // ---- step 3: publish ----

  async function handlePublish() {
    if (!track || publishing.current) return
    publishing.current = true
    try {
      await publishOnce(track)
    } finally {
      publishing.current = false
    }
  }

  async function publishOnce(picked: Track) {
    let id = recordingId.current
    if (!id) {
      const from = resumeFrom.current
      setPublish(from.step === 'upload' ? { phase: 'uploading', percent: 0 } : { phase: 'finalizing' })
      try {
        const saved = await saveTake(picked, from, {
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
      // Forget the draft even if the user has already left the page, so it
      // can't come back and be published a second time.
      clearDraft(userId)
      if (!mounted.current) return
      // Nothing is left unsaved, so leaving afterwards doesn't ask. The
      // address follows to ?step=published.
      clearTrack()
      setDetails(EMPTY_DETAILS)
      setPublished(project)
      setPublish({ phase: 'idle' })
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

  /** Leaves the published screen for an empty first step. */
  function startOver() {
    replaceWith('track')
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
      ['BPM', bpmOf(details)?.toString() ?? null],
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
          <button type="button" className="btn" disabled={busy} onClick={() => goBackTo('details')}>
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
        {busy && <p role="status">Your project is being published, so the details can't change right now.</p>}
        <form onSubmit={handleReview} noValidate>
          {/* While publishing, what was sent is what gets saved, so edits wait. */}
          <fieldset className="np-fields" disabled={busy}>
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
                  // Text, not type="number": a number input hides text it can't
                  // read (1e, -) as an empty value, so the error would be skipped.
                  inputMode="numeric"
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
            </div>

            <TagPicker
              id="np-genres"
              legend="Genres"
              noun="genre"
              options={GENRES}
              value={details.genres}
              onChange={(genres) => update('genres', genres)}
              note={details.genreNote}
              onNoteChange={(text) => update('genreNote', text)}
            />
            <TagPicker
              id="np-moods"
              legend="Moods"
              noun="mood"
              options={MOODS}
              value={details.moods}
              onChange={(moods) => update('moods', moods)}
              note={details.moodNote}
              onNoteChange={(text) => update('moodNote', text)}
            />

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
          </fieldset>

          <div className="np-actions">
            <button type="button" className="btn" onClick={() => goBackTo('track')}>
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
      {repick && !track && <p role="status">{REPICK_NOTICE}</p>}
      {track ? (
        <div className="np-track">
          <span>
            {track.name}
            {formatDuration(track.durationMs) && ` · ${formatDuration(track.durationMs)}`}
          </span>
          <button type="button" className="btn" disabled={busy} onClick={clearTrack}>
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
        <button type="button" className="btn primary" disabled={!track} onClick={() => goTo('details')}>
          Continue
        </button>
      </div>
    </main>
  )
}
