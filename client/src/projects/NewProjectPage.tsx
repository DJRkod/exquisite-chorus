// "Start a project", in the prototype's three steps: pick the unfinished
// song's stems, each labelled with what it plays, plus an optional finished
// mix and any MIDI or text files; describe it (title and needs required, every
// tag optional); then check and publish. Publishing uploads the stems, then
// the finished mix, then each MIDI or text file (presign → S3 → confirm, the
// recordings flow), and then creates the project with them as version 1. A
// failed step retries from where it stopped: a confirmed recording is never
// uploaded twice.
//
// Each step is its own history entry (?step=details, ?step=review), so browser
// Back and Forward walk the steps. Typed details are kept for the tab (see
// newProjectDraft), picked files and their labels are not, and leaving with
// unsaved work asks first.
import type { ContributionLevels, CreateProjectRequest, ProjectDto, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { EDIT_NEEDS_TAG, STEM_NEEDS_PART } from '@exquisite-chorus/shared/messages'
import { lengthWarnings } from '@exquisite-chorus/shared/stems'
import { visibleText } from '@exquisite-chorus/shared/text'
import { LEVEL_FIELDS, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, createProject } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import { useAuth } from '../auth/useAuth.ts'
import AttachmentPicker from '../components/AttachmentPicker.tsx'
import LevelSliders from '../components/LevelSliders.tsx'
import { LEVEL_LABELS, NOT_STATED } from '../components/levels.ts'
import SkillPicker from '../components/SkillPicker.tsx'
import StemsPicker from '../components/StemsPicker.tsx'
import StudioFilePicker from '../components/StudioFilePicker.tsx'
import {
  isDailyLimit,
  publishLimitMessage,
  SESSION_EXPIRED,
  type AttachmentProgress,
  type PickedAttachment,
  type PickedAudio,
  type PickedStem,
} from '../recordings/upload.ts'
import { useAttachmentUploads, type AttachmentUploadResult } from '../recordings/useAttachmentUploads.ts'
import { customTags, filledNotes, formatDuration, listText, withNote } from './format.ts'
import ProjectDetailsFields from './ProjectDetailsFields.tsx'
import {
  EMPTY_PROJECT_DETAILS,
  bpmOf,
  musicalKey,
  otherNote,
  validateDetails,
  type ProjectDetailErrors,
  type ProjectDetails,
} from './projectDetails.ts'
import { clearDraft, readDraft, saveDraft } from './newProjectDraft.ts'
import { fileLine, stemTitle } from './stems.ts'
import './newProjectPage.css'

export { BPM_INVALID, TITLE_REQUIRED } from './projectDetails.ts'
export const NEEDS_REQUIRED = 'Pick at least one part it needs.'
export const REPICK_NOTICE =
  'Your details are kept. Pick the stems, any finished mix and any MIDI or text files again to continue.'
export const LEAVE_PROMPT =
  'Leave this project? Your typed details stay in this tab, but you will need to pick the stems, any finished mix and any MIDI or text files again.'

type Step = 'files' | 'details' | 'review' | 'published'

/** The step the address asks for; the first step has no ?step. */
function requestedStep(step: string | null): Step {
  return step === 'details' || step === 'review' || step === 'published' ? step : 'files'
}

const stepSearch = (step: Step) => (step === 'files' ? '' : `?step=${step}`)

/** Marks a history entry this page pushed, so its own Back can go back to it. */
interface StepState {
  pushedByPage?: boolean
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

/** The lists a publish uploads, in the order it uploads them. */
type UploadList = 'stem' | 'finishedMix' | 'file'

type Publish =
  | { phase: 'idle' }
  /** One file of one list; index counts from 0. */
  | { phase: 'uploading'; list: UploadList; index: number; count: number; percent: number }
  | { phase: 'creating' }
  /** dailyLimit: the daily limit refused it, so there is no Retry. */
  | { phase: 'error'; message: string; sessionExpired: boolean; dailyLimit?: boolean }

// Nothing typed yet. Details are always built from EMPTY_DETAILS (by spread,
// or by readDraft in its field order), so their keys serialize in the same order.
const EMPTY_JSON = JSON.stringify(EMPTY_DETAILS)
const isEmpty = (d: Details) => JSON.stringify(d) === EMPTY_JSON

function validate(d: Details): DetailErrors {
  const errors: DetailErrors = validateDetails(d)
  if (d.needs.length === 0) errors.needs = NEEDS_REQUIRED
  return errors
}

function uploadingText(publish: Extract<Publish, { phase: 'uploading' }>): string {
  const of = `${publish.index + 1} of ${publish.count}… ${publish.percent}%`
  if (publish.list === 'stem') return `Uploading stem ${of}`
  if (publish.list === 'finishedMix') return `Uploading the finished mix… ${publish.percent}%`
  return `Uploading file ${of}`
}

/** What version 1 uploads, once confirmed: the stems, the finished mix with its tags, and the MIDI and text files. */
interface Uploaded {
  stems: readonly PickedStem[]
  ids: Record<UploadList, string[]>
  finishedTags: Skill[]
}

/** The request body: blank optional fields are left out, as the API expects. */
function toRequest(d: Details, { stems, ids, finishedTags }: Uploaded): CreateProjectRequest {
  const description = visibleText(d.description)
  const needNotes = filledNotes(d.needNotes)
  const key = musicalKey(d)
  const genreNote = otherNote(d.genres, d.genreNote)
  const moodNote = otherNote(d.moods, d.moodNote)
  const bpm = bpmOf(d)
  return {
    title: visibleText(d.title),
    needs: d.needs,
    ...(Object.keys(needNotes).length ? { needNotes } : {}),
    stems: stems.map((stem, i) => {
      const name = visibleText(stem.name ?? '')
      return { recordingId: ids.stem[i], labels: stem.labels, ...(name ? { name } : {}) }
    }),
    ...(ids.finishedMix.length ? { finishedMix: { recordingId: ids.finishedMix[0], tags: finishedTags } } : {}),
    ...(ids.file.length ? { attachmentIds: ids.file } : {}),
    ...(description ? { description } : {}),
    ...(bpm === undefined ? {} : { bpm }),
    ...(key ? { musicalKey: key } : {}),
    ...(d.genres.length ? { genres: d.genres } : {}),
    ...(genreNote ? { genreNote } : {}),
    ...(d.moods.length ? { moods: d.moods } : {}),
    ...(moodNote ? { moodNote } : {}),
    ...d.levels,
  }
}

const orList = (skills: readonly string[]) => listText(skills.map(skillLabel), 'or')

export default function NewProjectPage() {
  const { user } = useAuth()
  // RequireAuth renders this page only for a signed-in user.
  const userId = user?.id ?? ''
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const [restored] = useState(() => readDraft(userId, EMPTY_DETAILS))
  // One upload list each, uploaded in this order; each resumes from the file that failed.
  const stems = useAttachmentUploads<PickedStem>()
  const finished = useAttachmentUploads<PickedAudio>()
  const [finishedTags, setFinishedTags] = useState<Skill[]>([])
  const uploads = useAttachmentUploads()
  const { files } = uploads
  // The length warning the owner dismissed, so the same one stays away.
  const [dismissedWarning, setDismissedWarning] = useState<string | null>(null)
  // A draft came back but its files could not, so the stems must be picked again.
  const [repick, setRepick] = useState(restored !== null)
  const [details, setDetails] = useState<Details>(restored ?? EMPTY_DETAILS)
  const [errors, setErrors] = useState<DetailErrors>({})
  const [publish, setPublish] = useState<Publish>({ phase: 'idle' })
  const [published, setPublished] = useState<ProjectDto | null>(null)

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

  // What keeps the first step from moving on: every stem needs a part, and a
  // finished mix needs the studio work it shows. With no stem picked at all,
  // Continue is simply unavailable.
  const missing = stems.files.some((stem) => stem.labels.length === 0)
    ? STEM_NEEDS_PART
    : finished.files.length > 0 && finishedTags.length === 0
      ? EDIT_NEEDS_TAG
      : null
  const filesReady = stems.files.length > 0 && missing === null

  // The step to show: the project just published, else what the address asks
  // for, unless the page can't show it: a later step needs labelled stems, and
  // the review needs valid details.
  let step: Step = requested
  if (published) step = 'published'
  else if (requested === 'published' || (requested !== 'files' && !filesReady)) step = 'files'
  else if (requested === 'review' && Object.keys(invalid).length > 0) step = 'details'

  const unsaved = stems.files.length > 0 || finished.files.length > 0 || files.length > 0 || !isEmpty(details)

  // Stems whose length differs markedly from the longest: a sign they weren't
  // bounced from the first beat. Never blocks moving on.
  const longest = Math.max(0, ...stems.files.map((stem) => stem.durationMs ?? 0))
  const mismatched = lengthWarnings(stems.files.map((stem) => stem.durationMs)).flatMap((warn, i) =>
    warn
      ? [`${stems.files[i].file.name} is ${formatDuration(stems.files[i].durationMs)} long, but the longest stem is ${formatDuration(longest)}.`]
      : [],
  )
  const warningKey = mismatched.join('\n')
  const showWarning = mismatched.length > 0 && warningKey !== dismissedWarning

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

  const busy = publish.phase === 'uploading' || publish.phase === 'creating'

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

  // ---- step 1: the files ----

  /** A failure belonged to the files as they were; changed files start fresh. */
  function filesChanged() {
    if (!publishing.current) setPublish({ phase: 'idle' })
  }

  function changeStems(next: PickedStem[]) {
    if (next.length > 0) setRepick(false)
    stems.change(next)
    filesChanged()
  }

  function changeFinished(next: PickedAudio | null) {
    finished.change(next ? [next] : [])
    filesChanged()
  }

  function changeFiles(next: PickedAttachment[]) {
    uploads.change(next)
    filesChanged()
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
    if (!filesReady || publishing.current) return
    publishing.current = true
    try {
      await publishOnce()
    } finally {
      publishing.current = false
    }
  }

  async function publishOnce() {
    const lists: {
      list: UploadList
      count: number
      next: 'upload' | 'confirm' | null
      upload: (onProgress: (progress: AttachmentProgress) => void) => Promise<AttachmentUploadResult>
    }[] = [
      { list: 'stem', count: stems.files.length, next: stems.nextStep(stems.files), upload: (p) => stems.upload(stems.files, p) },
      {
        list: 'finishedMix',
        count: finished.files.length,
        next: finished.nextStep(finished.files),
        upload: (p) => finished.upload(finished.files, p),
      },
      { list: 'file', count: files.length, next: uploads.nextStep(files), upload: (p) => uploads.upload(files, p) },
    ]
    // Ask about the daily limit before an upload that starts from scratch,
    // not before one that only has a confirm left.
    const first = lists.find((l) => l.next !== null)
    if (first?.next === 'upload') {
      setPublish({ phase: 'uploading', list: first.list, index: 0, count: first.count, percent: 0 })
      const limit = await publishLimitMessage()
      if (!mounted.current) return
      if (limit) {
        setPublish({ phase: 'error', message: limit, sessionExpired: false, dailyLimit: true })
        return
      }
    }

    const ids: Record<UploadList, string[]> = { stem: [], finishedMix: [], file: [] }
    for (const { list, upload } of lists) {
      const result = await upload(({ index, count, percent }) => mounted.current && setPublish({ phase: 'uploading', list, index, count, percent }))
      if (!mounted.current) return
      if ('message' in result) {
        setPublish({ phase: 'error', message: result.message, sessionExpired: result.sessionExpired, dailyLimit: result.dailyLimit })
        return
      }
      ids[list] = result.ids
    }

    setPublish({ phase: 'creating' })
    try {
      const project = await createProject(toRequest(details, { stems: stems.files, ids, finishedTags }))
      // Forget the draft even if the user has already left the page, so it
      // can't come back and be published a second time.
      clearDraft(userId)
      if (!mounted.current) return
      // Nothing is left unsaved, so leaving afterwards doesn't ask. The
      // address follows to ?step=published.
      stems.change([])
      finished.change([])
      setFinishedTags([])
      uploads.change([])
      setDismissedWarning(null)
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
        dailyLimit: isDailyLimit(err),
      })
    }
  }

  /** Leaves the published screen for an empty first step. */
  function startOver() {
    replaceWith('files')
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

  if (step === 'review') {
    const key = musicalKey(details)
    const finishedMix = finished.files[0]
    // [label, value, what an empty value shows as]
    const rows: [string, ReactNode, string?][] = [
      [
        'Stems',
        <ul key="stems" className="np-stems">
          {stems.files.map((stem, i) => (
            // Two picked files may share a name, so the position keys them.
            <li key={i}>
              {stemTitle({ labels: stem.labels, name: visibleText(stem.name ?? '') || null })}: {fileLine(stem)}
            </li>
          ))}
        </ul>,
      ],
      ['Finished mix', finishedMix ? `${fileLine(finishedMix)} (${finishedTags.map(skillLabel).join(', ')})` : null, 'None'],
      ['Files', files.map(({ file }) => file.name).join(', ') || null, 'None'],
      ['Title', visibleText(details.title)],
      ['BPM', bpmOf(details)?.toString() ?? null],
      ['Key', key],
      ['Genres', customTags(details.genres, details.genreNote).join(', ') || null],
      ['Moods', customTags(details.moods, details.moodNote).join(', ') || null],
      ['Needs', details.needs.map((need) => withNote(need, visibleText(details.needNotes[need] ?? ''))).join(', ')],
      ['Note to contributors', visibleText(details.description) || null],
      ...LEVEL_FIELDS.map((field): [string, ReactNode, string] => [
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
          {publish.phase === 'uploading' && uploadingText(publish)}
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
            // Over the daily limit the message names the wait, so Publish
            // stays off rather than inviting a retry that can't work yet.
            <button
              type="button"
              className="btn primary"
              disabled={busy || (publish.phase === 'error' && publish.dailyLimit)}
              onClick={handlePublish}
            >
              {publish.phase === 'error' && !publish.dailyLimit ? 'Retry' : 'Publish project'}
            </button>
          )}
        </div>
      </main>
    )
  }

  if (step === 'details') {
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
          </fieldset>

          <div className="np-actions">
            <button type="button" className="btn" onClick={() => goBackTo('files')}>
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
      <p className="hint">
        Upload the unfinished song as stems: one audio file for each part, each labelled with what it plays. It can be
        rough: a voice memo, a loop, a demo.
      </p>
      <p className="np-bounce">
        Every stem must start at the top of the song: bounce it from the song’s first beat to the end, even if the part
        comes in later, so all the parts line up.
      </p>
      {repick && stems.files.length === 0 && <p role="status">{REPICK_NOTICE}</p>}
      <StemsPicker id="np-stems" label="Stems" stems={stems.files} onChange={changeStems} disabled={busy} />
      {showWarning && (
        <div className="np-notice" role="status">
          {mismatched.map((text) => (
            <p key={text}>{text}</p>
          ))}
          <p>Bounce every stem from the song’s first beat to its end so the parts line up. You can still go on as it is.</p>
          <button type="button" className="btn" onClick={() => setDismissedWarning(warningKey)}>
            Dismiss
          </button>
        </div>
      )}
      <fieldset className="np-finished">
        <legend className="attachment-picker-label">
          Finished mix <span className="muted">(optional)</span>
        </legend>
        <p className="hint">A finished mix plays first; listeners can still switch to the stems.</p>
        <StudioFilePicker
          id="np-finished"
          pickLabel="Choose a finished mix"
          tagsLegend="What does it show?"
          file={finished.files[0] ?? null}
          onFile={changeFinished}
          tags={finishedTags}
          onTags={setFinishedTags}
          disabled={busy}
        />
      </fieldset>
      <AttachmentPicker
        id="np-files"
        label={
          <>
            MIDI and text files <span className="muted">(optional)</span>
          </>
        }
        files={files}
        onChange={changeFiles}
        disabled={busy}
      />
      <div className="np-actions">
        <button
          type="button"
          className="btn primary"
          disabled={!filesReady}
          aria-describedby={missing ? 'np-continue-hint' : undefined}
          onClick={() => goTo('details')}
        >
          Continue
        </button>
      </div>
      {missing && (
        <p className="hint" id="np-continue-hint">
          {missing}
        </p>
      )}
    </main>
  )
}
