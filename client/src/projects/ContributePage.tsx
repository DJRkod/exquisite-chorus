// "Upload your mix": a musician sends the whole song with their part added,
// built on the version they chose on the project page, and any MIDI or text
// files. A version that adds MIDI or Lyrics may carry only those files and no
// mix (see mayOmitMix). The uploads follow Start a project (presign → S3 →
// confirm, resumable), mix first, then each file; then the contribution is
// created with them. A failed send retries without re-uploading anything
// confirmed. On success the page turns into the "sent" confirmation.
import type { ContributionLevels, ProjectDto, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { MAX_UPLOAD_MB, MIX_REQUIRED, mayOmitMix } from '@exquisite-chorus/shared/recordings'
import { SENT_AT_SAME_MOMENT } from '@exquisite-chorus/shared/messages'
import { limitText, visibleText } from '@exquisite-chorus/shared/text'
import { remainingNeeds, skillsMatch } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ApiError, createContribution, getPlaybackUrl, getProject, isMissingProject, listVersions } from '../api/client.ts'
import { errorMessage, GENERIC_ERROR } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import { useAuth } from '../auth/useAuth.ts'
import AttachmentPicker from '../components/AttachmentPicker.tsx'
import { Icon, SkillIcon } from '../components/Icon.tsx'
import LevelSliders from '../components/LevelSliders.tsx'
import Mixer from '../components/Mixer.tsx'
import SkillPicker from '../components/SkillPicker.tsx'
import type { MixTrack } from '../recordings/mixer.ts'
import type { Take } from '../recordings/recorder.ts'
import {
  AttachmentUploadError,
  checkAudioFile,
  measureDuration,
  publishLimitMessage,
  SaveError,
  saveTake,
  SESSION_EXPIRED,
  uploadAttachments,
  type AttachmentsFrom,
  type PickedAttachment,
  type SaveFrom,
} from '../recordings/upload.ts'
import { uploadType } from '../recordings/uploadType.ts'
import { filledNotes, firstName, formatDuration, versionTrack } from './format.ts'
import type { VersionNode } from './types.ts'
import './contributePage.css'

/** Mirrors the server's contribution note limit; the server still decides. */
export const NOTE_MAX = 500
export const NEED_FILE = 'Choose your mix file to send it.'
export const NEED_SKILL = 'Pick what you added.'
export const NEED_MIX = `${MIX_REQUIRED}.`

const NO_FILES_CONFIRMED: AttachmentsFrom = { confirmed: [], next: { step: 'upload' } }

interface Mix extends Take {
  name: string
}

type Load =
  | { status: 'loading' }
  | { status: 'ready'; project: ProjectDto; baseNode: VersionNode }
  | { status: 'projectNotFound' }
  | { status: 'versionNotFound'; project: ProjectDto }
  | { status: 'error'; message: string }

type Send =
  | { phase: 'idle' }
  | { phase: 'uploading'; percent: number }
  | { phase: 'finalizing' }
  /** A MIDI or text file; index counts from 0. */
  | { phase: 'uploadingFile'; index: number; count: number; percent: number }
  | { phase: 'sending' }
  | { phase: 'error'; message: string; sessionExpired: boolean; retry: boolean }

/** Whether sending again could succeed: not for a closed project or a missing base version. */
function canRetry(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.kind !== 'http') return true
  if (err.status === 404) return false
  if (err.status === 409) return err.message === SENT_AT_SAME_MOMENT
  return true
}

export default function ContributePage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const base = Number(params.get('base'))
  const { user } = useAuth()
  const mySkills = user?.skills ?? []

  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [mix, setMix] = useState<Mix | null>(null)
  const [files, setFiles] = useState<PickedAttachment[]>([])
  const [fileNotice, setFileNotice] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  // null until the project loads; then the needs the user plays.
  const [parts, setParts] = useState<Skill[] | null>(null)
  // The new version's needs start from the base version's minus what the
  // parts fill. These are the contributor's own changes on top, kept when the
  // parts change. Descriptions are null until edited, then the edited set.
  const [addedNeeds, setAddedNeeds] = useState<Skill[]>([])
  const [removedNeeds, setRemovedNeeds] = useState<Skill[]>([])
  const [needNotes, setNeedNotes] = useState<SkillNotes | null>(null)
  const [note, setNote] = useState('')
  // How the mix was made; only the levels that were set.
  const [levels, setLevels] = useState<ContributionLevels>({})
  const [send, setSend] = useState<Send>({ phase: 'idle' })
  const [sentVersion, setSentVersion] = useState<number | null>(null)
  // A part picked only to hear in the mixer over the base version; never uploaded.
  const [tryPart, setTryPart] = useState<{ id: string; file: File } | null>(null)
  const partSeq = useRef(0)

  // The confirmed recording for the current mix, so a retry skips the upload.
  const recordingId = useRef<string | null>(null)
  // Where the upload resumes after a failure (see saveTake).
  const resumeFrom = useRef<SaveFrom>({ step: 'upload' })
  // The same for the picked files: their ids once all are confirmed, and
  // where their upload resumes after a failure (see uploadAttachments).
  const attachmentIds = useRef<string[] | null>(null)
  const filesFrom = useRef<AttachmentsFrom>(NO_FILES_CONFIRMED)
  // Set before the first await of a send, so a second click in the same
  // frame (before `busy` re-renders) can't start a second upload and version.
  const sending = useRef(false)
  const sentHeading = useRef<HTMLHeadingElement>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let live = true
    Promise.all([getProject(id), listVersions(id)]).then(
      ([project, versions]) => {
        if (!live) return
        const baseNode = Number.isInteger(base) ? versions.find((v) => v.version === base) : undefined
        setLoad(baseNode ? { status: 'ready', project, baseNode } : { status: 'versionNotFound', project })
      },
      (err: unknown) => {
        if (!live) return
        if (isMissingProject(err)) setLoad({ status: 'projectNotFound' })
        else setLoad({ status: 'error', message: errorMessage(err) })
      },
    )
    return () => {
      live = false
    }
  }, [id, base, attempt])

  // Screen readers announce the confirmation through its focused heading.
  useEffect(() => {
    if (sentVersion !== null) sentHeading.current?.focus()
  }, [sentVersion])

  if (load.status === 'loading') return <main className="contribute"><p role="status">Loading project…</p></main>
  if (load.status === 'projectNotFound' || load.status === 'versionNotFound') {
    const project = load.status === 'versionNotFound' ? load.project : null
    return (
      <main className="contribute">
        <h1>{project ? 'Version not found' : 'Project not found'}</h1>
        <p>
          {!project
            ? "This project doesn't exist, or it was removed."
            : Number.isInteger(base) && base > 0
              ? `${project.title} has no v${base}.`
              : `Pick a version on ${project.title} to add your part to.`}
        </p>
        {project && (
          <Link className="btn" to={`/projects/${encodeURIComponent(id)}`}>
            Back to {project.title}
          </Link>
        )}
      </main>
    )
  }
  if (load.status === 'error')
    return (
      <main className="contribute">
        <p role="alert">Couldn't load this project. {load.message}</p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setLoad({ status: 'loading' })
            setAttempt((n) => n + 1)
          }}
        >
          Retry
        </button>
      </main>
    )

  const { project, baseNode } = load
  const owner = project.ownerDisplayName ? firstName(project.ownerDisplayName) : null
  const projectUrl = (v: number) => `/projects/${encodeURIComponent(project.id)}?v=${v}`

  // The server still refuses a send if the project closes while this page is open.
  if (project.status !== 'open') {
    return (
      <main className="contribute">
        <h1>This project is closed</h1>
        <p>{project.title} isn’t taking new versions anymore.</p>
        <Link className="btn" to={projectUrl(base)}>
          Back to {project.title}
        </Link>
      </main>
    )
  }

  if (sentVersion !== null) {
    return (
      <main className="contribute sent">
        <span className="done-mark">
          <Icon name="check" />
        </span>
        <h1 ref={sentHeading} tabIndex={-1}>
          Your {mix ? 'mix' : 'version'} is on its way to {owner ?? 'the owner'}
        </h1>
        <p className="muted">
          {owner ?? 'The owner'} can now play it next to v{base} of {project.title}. You’ll find it under{' '}
          <Link to="/my">My projects</Link>, along with what {owner ?? 'the owner'} decides.
        </p>
        <div className="ct-actions">
          <Link className="btn primary" to="/">
            Find another project
          </Link>
          <Link className="btn" to={projectUrl(sentVersion)}>
            Back to {project.title}
          </Link>
        </div>
      </main>
    )
  }

  const baseNeeds = baseNode.needs ?? []
  const options = [...baseNeeds, ...mySkills.filter((s) => !baseNeeds.includes(s))]
  const chosen = parts ?? options.filter((s) => mySkills.includes(s) && baseNeeds.some((need) => skillsMatch(s, need)))
  const filled = remainingNeeds(baseNeeds, chosen)
  const newNeeds = [...filled.filter((n) => !removedNeeds.includes(n)), ...addedNeeds.filter((n) => !filled.includes(n))]
  const newNotes = needNotes ?? baseNode.needNotes ?? {}
  const busy =
    send.phase === 'uploading' || send.phase === 'finalizing' || send.phase === 'uploadingFile' || send.phase === 'sending'
  const missing =
    !mix && files.length === 0
      ? NEED_FILE
      : chosen.length === 0
        ? NEED_SKILL
        : !mix && !mayOmitMix(chosen, files.map((f) => f.kind))
          ? NEED_MIX
          : null

  function changeNeeds(next: Skill[]) {
    const ticked = next.filter((n) => !newNeeds.includes(n))
    const unticked = newNeeds.filter((n) => !next.includes(n))
    setAddedNeeds((cur) => [...cur.filter((n) => !unticked.includes(n)), ...ticked])
    setRemovedNeeds((cur) => [...cur.filter((n) => !ticked.includes(n)), ...unticked])
  }

  function toggle(skill: Skill) {
    setParts(chosen.includes(skill) ? chosen.filter((s) => s !== skill) : options.filter((s) => s === skill || chosen.includes(s)))
  }

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const problem = await checkAudioFile(file)
    if (problem) {
      setFileNotice(problem)
      return
    }
    setFileNotice(null)
    setPreparing(true)
    const [durationMs, contentType] = await Promise.all([measureDuration(file), uploadType(file)])
    if (!mounted.current) return
    setPreparing(false)
    // A new file needs a new upload.
    recordingId.current = null
    resumeFrom.current = { step: 'upload' }
    setSend({ phase: 'idle' })
    setMix({ blob: file, contentType, name: file.name, ...(durationMs === undefined ? {} : { durationMs }) })
  }

  function handleTry(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    partSeq.current += 1
    setTryPart({ id: `part:${partSeq.current}`, file })
  }

  // The mixer: the base version (when it has a recording), then the tried part,
  // read straight from memory (the CSP allows no fetch of a blob: URL).
  const mixTracks: MixTrack[] = []
  const baseTrack = versionTrack(baseNode, async (id) => (await getPlaybackUrl(id)).url)
  if (baseTrack) mixTracks.push(baseTrack)
  if (tryPart) {
    const file = tryPart.file
    mixTracks.push({ id: tryPart.id, label: file.name, load: () => file.arrayBuffer() })
  }

  function changeFiles(next: PickedAttachment[]) {
    // Changed files need a new upload; a confirmed mix is kept.
    attachmentIds.current = null
    filesFrom.current = NO_FILES_CONFIRMED
    setSend({ phase: 'idle' })
    setFiles(next)
  }

  function clearMix() {
    recordingId.current = null
    resumeFrom.current = { step: 'upload' }
    setSend({ phase: 'idle' })
    setMix(null)
  }

  async function handleSend() {
    if (missing !== null || busy || sending.current) return
    sending.current = true
    try {
      await sendOnce(mix, files)
    } finally {
      sending.current = false
    }
  }

  async function sendOnce(picked: Mix | null, attached: PickedAttachment[]) {
    const mixLeft = picked !== null && !recordingId.current
    const filesLeft = attached.length > 0 && !attachmentIds.current
    // Ask about the daily limit before an upload that starts from scratch,
    // not before one that only has a confirm left.
    const firstStep = mixLeft ? resumeFrom.current.step : filesLeft ? filesFrom.current.next.step : null
    if (firstStep === 'upload') {
      setSend(mixLeft ? { phase: 'uploading', percent: 0 } : { phase: 'uploadingFile', index: 0, count: attached.length, percent: 0 })
      const limit = await publishLimitMessage()
      if (!mounted.current) return
      if (limit) {
        setSend({ phase: 'error', message: limit, sessionExpired: false, retry: true })
        return
      }
    }

    let recording = recordingId.current
    if (picked && !recording) {
      const from = resumeFrom.current
      setSend(from.step === 'upload' ? { phase: 'uploading', percent: 0 } : { phase: 'finalizing' })
      try {
        const saved = await saveTake(picked, from, {
          onProgress: (percent) => mounted.current && setSend({ phase: 'uploading', percent }),
          onFinalizing: () => mounted.current && setSend({ phase: 'finalizing' }),
        })
        recording = saved.id
        recordingId.current = recording
      } catch (err) {
        if (!mounted.current) return
        const failure = err instanceof SaveError ? err : null
        resumeFrom.current = failure?.resume ?? { step: 'upload' }
        setSend({
          phase: 'error',
          message: failure?.message ?? GENERIC_ERROR,
          sessionExpired: failure?.sessionExpired ?? false,
          retry: true,
        })
        return
      }
      if (!mounted.current) return
    }

    let fileIds = attachmentIds.current ?? []
    if (attached.length > 0 && !attachmentIds.current) {
      try {
        fileIds = await uploadAttachments(attached, filesFrom.current, {
          onProgress: ({ index, count, percent }) =>
            mounted.current && setSend({ phase: 'uploadingFile', index, count, percent }),
        })
        attachmentIds.current = fileIds
      } catch (err) {
        if (!mounted.current) return
        const failure = err instanceof AttachmentUploadError ? err : null
        filesFrom.current = failure?.resume ?? NO_FILES_CONFIRMED
        setSend({
          phase: 'error',
          message: failure?.message ?? GENERIC_ERROR,
          sessionExpired: failure?.sessionExpired ?? false,
          retry: true,
        })
        return
      }
      if (!mounted.current) return
    }

    setSend({ phase: 'sending' })
    const trimmed = visibleText(note)
    try {
      const created = await createContribution(project.id, {
        ...(recording ? { recordingId: recording } : {}),
        ...(fileIds.length > 0 ? { attachmentIds: fileIds } : {}),
        baseVersion: base,
        skillsAdded: chosen,
        needs: newNeeds,
        needNotes: filledNotes(Object.fromEntries(Object.entries(newNotes).filter(([n]) => newNeeds.includes(n as Skill)))),
        ...(trimmed ? { note: trimmed } : {}),
        ...levels,
      })
      if (!mounted.current) return
      setSend({ phase: 'idle' })
      setSentVersion(created.version)
    } catch (err) {
      if (!mounted.current) return
      const expired = err instanceof ApiError && err.status === 401
      setSend({
        phase: 'error',
        message: expired ? SESSION_EXPIRED : errorMessage(err, 'Sending failed. Retry to finish.'),
        sessionExpired: expired,
        retry: canRetry(err),
      })
    }
  }

  return (
    <main className="contribute">
      <Link className="btn link" to={projectUrl(base)}>
        ← {project.title}
      </Link>
      <h1>Upload your mix</h1>
      <p className="muted">
        Upload the whole song with your part added, not just your part on its own. {owner ?? 'The owner'} hears it next to v
        {base}.
      </p>

      <div className="panel ct-form">
        <div className="ct-field">
          <span className="ct-label">Your mix</span>
          {mix ? (
            <div className="ct-file">
              <span>{[mix.name, formatDuration(mix.durationMs)].filter(Boolean).join(' · ')}</span>
              <button type="button" className="btn" disabled={busy} onClick={clearMix}>
                Remove
              </button>
            </div>
          ) : (
            <label className="ct-drop">
              <strong>Choose an audio file</strong>
              <span className="hint">Audio files up to {MAX_UPLOAD_MB} MB</span>
              <input type="file" accept="audio/*" className="visually-hidden" disabled={preparing} onChange={handlePick} />
            </label>
          )}
          {preparing && <p role="status">Reading the file…</p>}
          {fileNotice && (
            <p className="form-error" role="alert">
              {fileNotice}
            </p>
          )}
        </div>

        <AttachmentPicker
          id="ct-files"
          label={
            <>
              MIDI and text files <span className="muted">(optional)</span>
            </>
          }
          files={files}
          onChange={changeFiles}
          disabled={busy}
        />

        <Mixer tracks={mixTracks}>
          {!baseTrack && <p className="hint">v{base} has no audio to play, so only the part you try plays here.</p>}
          <div className="ct-try-row">
            <label className="btn ct-try">
              Try a part over v{base}
              <input type="file" accept="audio/*" className="visually-hidden" onChange={handleTry} />
            </label>
            <p className="hint">The preview plays here and uploads nothing. Send your whole mix above.</p>
          </div>
        </Mixer>

        <fieldset className="ct-field">
          <legend className="ct-label">What did you add?</legend>
          <div className="chips">
            {options.map((skill) => (
              <button
                key={skill}
                type="button"
                className="chip"
                aria-pressed={chosen.includes(skill)}
                disabled={busy}
                onClick={() => toggle(skill)}
              >
                <SkillIcon skill={skill} />
                {skill}
              </button>
            ))}
          </div>
        </fieldset>

        <SkillPicker
          id="ct-needs"
          legend="Your version will need"
          hint={`What v${base} needs, minus what you added. Add or remove anything.`}
          value={newNeeds}
          onChange={changeNeeds}
          notes={newNotes}
          onNotesChange={setNeedNotes}
          disabled={busy}
        />
        {newNeeds.length === 0 && <p className="hint">Your version will need nothing more.</p>}

        <LevelSliders id="ct-levels" value={levels} onChange={setLevels} disabled={busy} />

        <div className="ct-field">
          <label className="ct-label" htmlFor="ct-note">
            Note to {owner ?? 'the owner'} <span className="muted">(optional)</span>
          </label>
          <textarea
            id="ct-note"
            rows={3}
            placeholder="What you played, anything you changed in the mix"
            value={note}
            disabled={busy}
            onChange={(e) => setNote(limitText(e.target.value, note, NOTE_MAX))}
          />
        </div>

        <p role="status">
          {send.phase === 'uploading' && `Uploading your mix… ${send.percent}%`}
          {send.phase === 'finalizing' && 'Finishing the upload…'}
          {send.phase === 'uploadingFile' && `Uploading file ${send.index + 1} of ${send.count}… ${send.percent}%`}
          {send.phase === 'sending' && `Sending your ${mix ? 'mix' : 'version'} to ${owner ?? 'the owner'}…`}
        </p>
        {send.phase === 'error' && (
          <div>
            <p className="form-error" role="alert">
              {send.message}
            </p>
            {send.sessionExpired && <ReauthForm label="Sign in and send" onSignedIn={handleSend} />}
          </div>
        )}

        {send.phase === 'error' && !send.sessionExpired && send.retry ? (
          <button type="button" className="btn primary" onClick={handleSend}>
            Retry
          </button>
        ) : (
          !(send.phase === 'error' && send.sessionExpired) && (
            <button
              type="button"
              className="btn primary"
              disabled={missing !== null || busy || send.phase === 'error'}
              aria-describedby={missing ? 'ct-send-hint' : undefined}
              onClick={handleSend}
            >
              {mix ? 'Send mix' : 'Send'} to {owner ?? 'the owner'}
            </button>
          )
        )}
        {missing && (
          <p className="hint" id="ct-send-hint">
            {missing}
          </p>
        )}
      </div>
    </main>
  )
}
