// Building on a version: the musician goes through every stem the version
// they chose plays, keeping it, leaving it out or replacing it with an edited
// copy, adds their own stems with what each plays, and may add a finished mix
// and MIDI or text files. The mixer previews the result at the base version's
// balance, and the levels set there become the new version's balance. What
// the version adds is worked out by the same shared rules the server uses.
// The files upload in turn (presign → S3 → confirm, resumable): edits, new
// stems, the finished mix, then MIDI and text files; then the version is
// created with them. A failed send retries without re-uploading anything
// confirmed. On success the page turns into the "sent" confirmation.
import type { BaseStemChoice, ContributionLevels, ProjectDto, Skill, SkillNotes, StemDto, StemLevel } from '@exquisite-chorus/shared'
import {
  EDIT_NEEDS_TAG,
  MIX_ONLY_PROJECT,
  NEEDS_A_FILE,
  SENT_AT_SAME_MOMENT,
  STEM_NEEDS_PART,
} from '@exquisite-chorus/shared/messages'
import { PART_FOR_KIND } from '@exquisite-chorus/shared/recordings'
import { addedParts, lengthWarnings, planStems, uploadsAFile } from '@exquisite-chorus/shared/stems'
import { limitText, visibleText } from '@exquisite-chorus/shared/text'
import { remainingNeeds, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ApiError, createContribution, getPlaybackUrl, getProject, isMissingProject, listVersions } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import { useAuth } from '../auth/useAuth.ts'
import AttachmentPicker from '../components/AttachmentPicker.tsx'
import { Icon } from '../components/Icon.tsx'
import LevelSliders from '../components/LevelSliders.tsx'
import Mixer, { type TrackLevel } from '../components/Mixer.tsx'
import SkillPicker from '../components/SkillPicker.tsx'
import StemChoiceRow, { EDIT_NEEDS_FILE, type StemAction } from '../components/StemChoiceRow.tsx'
import StemsPicker from '../components/StemsPicker.tsx'
import StudioFilePicker from '../components/StudioFilePicker.tsx'
import type { MixTrack } from '../recordings/mixer.ts'
import {
  isDailyLimit,
  publishLimitMessage,
  SESSION_EXPIRED,
  type AttachmentProgress,
  type PickedAudio,
  type PickedStem,
} from '../recordings/upload.ts'
import { useAttachmentUploads, type AttachmentUploadResult } from '../recordings/useAttachmentUploads.ts'
import { filledNotes, formatDuration } from './format.ts'
import { newStemLabel, stemBalance, stemCredit, stemTrackId, stemTracks } from './stems.ts'
import type { VersionNode } from './types.ts'
import './contributePage.css'

/** Mirrors the server's contribution note limit; the server still decides. */
export const NOTE_MAX = 500

/** A picked file with its mixer track id, given when it is picked so its level stays with it. */
type Tracked<T> = T & { trackId: string }

/** An edited copy of the base stem it replaces. */
type PickedEdit = Tracked<PickedAudio> & { replaces: string }

/** The lists a send uploads, in the order it uploads them. */
type UploadList = 'edit' | 'stem' | 'finishedMix' | 'file'

type Load =
  | { status: 'loading' }
  | { status: 'ready'; project: ProjectDto; baseNode: VersionNode }
  | { status: 'projectNotFound' }
  | { status: 'versionNotFound'; project: ProjectDto }
  | { status: 'error'; message: string }

type Send =
  | { phase: 'idle' }
  /** One file of one list; index counts from 0. */
  | { phase: 'uploading'; list: UploadList; index: number; count: number; percent: number }
  | { phase: 'sending' }
  | { phase: 'error'; message: string; sessionExpired: boolean; retry: boolean }

const FULL: TrackLevel = { volume: 1, muted: false }

function uploadingText(send: Extract<Send, { phase: 'uploading' }>): string {
  const of = `${send.index + 1} of ${send.count}… ${send.percent}%`
  if (send.list === 'edit') return `Uploading edited stem ${of}`
  if (send.list === 'stem') return `Uploading stem ${of}`
  if (send.list === 'finishedMix') return `Uploading the finished mix… ${send.percent}%`
  return `Uploading file ${of}`
}

/**
 * Whether sending again could succeed: not for a closed project, a missing
 * base version, or the daily limit (its message says how long to wait).
 */
function canRetry(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.kind !== 'http') return true
  if (isDailyLimit(err)) return false
  if (err.status === 404) return false
  if (err.status === 409) return err.message === SENT_AT_SAME_MOMENT
  return true
}

export default function ContributePage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const base = Number(params.get('base'))
  const { user } = useAuth()

  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  // What happens to each base stem, by recording id; a stem not listed is kept.
  const [actions, setActions] = useState<Record<string, StemAction>>({})
  // What each edit did, by the recording id of the stem it replaces.
  const [editTags, setEditTags] = useState<Record<string, Skill[]>>({})
  const edits = useAttachmentUploads<PickedEdit>()
  const stems = useAttachmentUploads<Tracked<PickedStem>>()
  const finished = useAttachmentUploads<PickedAudio>()
  const [finishedTags, setFinishedTags] = useState<Skill[]>([])
  const uploads = useAttachmentUploads()
  const { files } = uploads
  // Mixer levels the sender changed, by track id; they become the new version's balance.
  const [levels, setLevels] = useState<Record<string, TrackLevel>>({})
  // The length warning the sender dismissed, so the same one stays away.
  const [dismissedWarning, setDismissedWarning] = useState<string | null>(null)
  // The new version's needs start from the base version's minus what it
  // adds. These are the contributor's own changes on top, kept when what it
  // adds changes. Descriptions are null until edited, then the edited set.
  const [addedNeeds, setAddedNeeds] = useState<Skill[]>([])
  const [removedNeeds, setRemovedNeeds] = useState<Skill[]>([])
  const [needNotes, setNeedNotes] = useState<SkillNotes | null>(null)
  const [note, setNote] = useState('')
  // How the version was made; only the levels that were set.
  const [madeWith, setMadeWith] = useState<ContributionLevels>({})
  const [send, setSend] = useState<Send>({ phase: 'idle' })
  const [sentVersion, setSentVersion] = useState<number | null>(null)

  // Counts the picked files, to give each its own mixer track id.
  const picks = useRef(0)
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
  // The owner adding to their own project sends to nobody else, so the copy
  // names no recipient.
  const ownProject = user !== null && user.id === project.ownerId
  const owner = project.ownerDisplayName ?? 'the owner'
  const Owner = project.ownerDisplayName ?? 'The owner'
  const projectUrl = (v: number) => `/projects/${encodeURIComponent(project.id)}?v=${v}`

  // The server still refuses a send if the project closes while this page is
  // open. A project made before stems keeps its versions but takes no new
  // ones, so nothing is uploaded only to be refused.
  if (project.status !== 'open' || !project.stems) {
    const closed = project.status !== 'open'
    return (
      <main className="contribute">
        <h1>{closed ? 'This project is closed' : 'This project takes no new versions'}</h1>
        <p>{closed ? `${project.title} isn’t taking new versions anymore.` : MIX_ONLY_PROJECT}</p>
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
          {ownProject ? `Your version is now v${sentVersion}` : `Your version is on its way to ${owner}`}
        </h1>
        {ownProject ? (
          <p className="muted">It’s on {project.title}, built on v{base}.</p>
        ) : (
          <p className="muted">
            {Owner} can now play it next to v{base} of {project.title}. You’ll find it under{' '}
            <Link to="/my">My projects</Link>, along with what {owner} decides.
          </p>
        )}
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

  const baseStems: StemDto[] = baseNode.stems ?? []
  const savedBalance = stemBalance(baseStems)
  const actionOf = (stem: StemDto): StemAction => actions[stem.recordingId] ?? 'keep'
  const editOf = (stem: StemDto) => edits.files.find((e) => e.replaces === stem.recordingId) ?? null
  const tagsOf = (stem: StemDto) => editTags[stem.recordingId] ?? []
  /** A track's level: as the sender set it, else as `inherit` (the stem an edit replaces) stands, else as saved. */
  const levelOf = (trackId: string, inherit?: string): TrackLevel =>
    levels[trackId] ?? (inherit ? levelOf(inherit) : (savedBalance[trackId] ?? FULL))

  // What the new version plays, in order: each base stem kept or swapped for
  // its edit, minus those left out, then the new stems. Each entry has its
  // mixer track, its level, and its length for the length check.
  const baseTracks = stemTracks(baseNode, async (recordingId) => (await getPlaybackUrl(recordingId)).url)
  interface Playing {
    track: MixTrack
    level: TrackLevel
    durationMs: number | null | undefined
  }
  const playing: Playing[] = []
  baseStems.forEach((stem, i) => {
    const action = actionOf(stem)
    if (action === 'leaveOut') return
    const edit = action === 'replace' ? editOf(stem) : null
    if (!edit) {
      playing.push({ track: baseTracks[i], level: levelOf(baseTracks[i].id), durationMs: stem.durationMs })
      return
    }
    playing.push({
      track: { id: edit.trackId, label: `${stemCredit(stem)} (your edit)`, load: () => edit.file.arrayBuffer() },
      level: levelOf(edit.trackId, stemTrackId(stem.recordingId)),
      durationMs: edit.durationMs,
    })
  })
  // Picked files are read straight from memory: the CSP allows no fetch of a blob: URL.
  for (const picked of stems.files) {
    playing.push({
      // Named like the stem it will become once it has a part, so the mixer matches the version's stem list.
      track: { id: picked.trackId, label: newStemLabel(picked), load: () => picked.file.arrayBuffer() },
      level: levelOf(picked.trackId),
      durationMs: picked.durationMs,
    })
  }
  const mixTracks = playing.map((p) => p.track)
  const mixBalance = Object.fromEntries(playing.map((p) => [p.track.id, p.level]))

  const longest = Math.max(0, ...playing.map((p) => p.durationMs ?? 0))
  const mismatched = lengthWarnings(playing.map((p) => p.durationMs)).flatMap((warn, i) =>
    warn ? [`${playing[i].track.label} is ${formatDuration(playing[i].durationMs)} long, but the longest stem is ${formatDuration(longest)}.`] : [],
  )
  const warningKey = mismatched.join('\n')
  const showWarning = mismatched.length > 0 && warningKey !== dismissedWarning

  // What the version adds, worked out as the server will: from the stems it
  // would store if sent now. Only finished edits and labelled stems count.
  const version = project.currentVersion + 1
  const preview = planStems({
    base: baseStems,
    choices: baseStems.map((stem): BaseStemChoice => {
      const action = actionOf(stem)
      const edit = editOf(stem)
      if (action === 'replace' && edit && tagsOf(stem).length > 0) {
        return { recordingId: stem.recordingId, action, with: edit.trackId, tags: tagsOf(stem) }
      }
      return { recordingId: stem.recordingId, action: action === 'leaveOut' ? 'leaveOut' : 'keep' }
    }),
    newStems: stems.files
      .filter((picked) => picked.labels.length > 0)
      .map((picked) => ({ recordingId: picked.trackId, labels: picked.labels })),
    sender: user?.id ?? '',
    version,
  })
  const previewStems = preview.ok ? preview.stems : []
  const hasFinishedMix = finished.files.length > 0
  const added = addedParts({
    stems: previewStems,
    version,
    finishedMixTags: hasFinishedMix && finishedTags.length > 0 ? finishedTags : null,
    attachmentParts: files.map((f) => PART_FOR_KIND[f.kind] as Skill),
  })

  const baseNeeds = baseNode.needs ?? []
  const filled = remainingNeeds(baseNeeds, added)
  const newNeeds = [...filled.filter((n) => !removedNeeds.includes(n)), ...addedNeeds.filter((n) => !filled.includes(n))]
  const newNotes = needNotes ?? baseNode.needNotes ?? {}
  const busy = send.phase === 'uploading' || send.phase === 'sending'

  const replaced = baseStems.filter((stem) => actionOf(stem) === 'replace')
  const missing = stems.files.some((picked) => picked.labels.length === 0)
    ? STEM_NEEDS_PART
    : replaced.some((stem) => !editOf(stem))
      ? EDIT_NEEDS_FILE
      : replaced.some((stem) => tagsOf(stem).length === 0) || (hasFinishedMix && finishedTags.length === 0)
        ? EDIT_NEEDS_TAG
        : !uploadsAFile({ stems: previewStems, version, finishedMix: hasFinishedMix, attachments: files.length })
          ? NEEDS_A_FILE
          : null

  function newTrackId(): string {
    picks.current += 1
    return `picked:${picks.current}`
  }

  /** Any change to what is sent clears a failed send's message, so Send shows again. */
  const changed = () => setSend({ phase: 'idle' })

  function changeNeeds(next: Skill[]) {
    const ticked = next.filter((n) => !newNeeds.includes(n))
    const unticked = newNeeds.filter((n) => !next.includes(n))
    setAddedNeeds((cur) => [...cur.filter((n) => !unticked.includes(n)), ...ticked])
    setRemovedNeeds((cur) => [...cur.filter((n) => !ticked.includes(n)), ...unticked])
  }

  /** Sets or clears the edit of one base stem, keeping the edits in the base version's order. */
  function setEdit(stem: StemDto, edit: PickedAudio | null) {
    edits.change(
      baseStems.flatMap((s) => {
        if (s.recordingId !== stem.recordingId) return edits.files.filter((e) => e.replaces === s.recordingId)
        return edit ? [{ ...edit, replaces: s.recordingId, trackId: newTrackId() }] : []
      }),
    )
    changed()
  }

  function setAction(stem: StemDto, action: StemAction) {
    setActions((cur) => ({ ...cur, [stem.recordingId]: action }))
    // Only a replaced stem keeps its edited file.
    if (action !== 'replace' && editOf(stem)) setEdit(stem, null)
    else changed()
  }

  async function handleSend() {
    if (missing !== null || busy || sending.current) return
    sending.current = true
    try {
      await sendOnce()
    } finally {
      sending.current = false
    }
  }

  async function sendOnce() {
    const lists: {
      list: UploadList
      count: number
      next: 'upload' | 'confirm' | null
      upload: (onProgress: (progress: AttachmentProgress) => void) => Promise<AttachmentUploadResult>
    }[] = [
      { list: 'edit', count: edits.files.length, next: edits.nextStep(edits.files), upload: (p) => edits.upload(edits.files, p) },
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
      setSend({ phase: 'uploading', list: first.list, index: 0, count: first.count, percent: 0 })
      const limit = await publishLimitMessage()
      if (!mounted.current) return
      if (limit) {
        setSend({ phase: 'error', message: limit, sessionExpired: false, retry: false })
        return
      }
    }

    const ids: Record<UploadList, string[]> = { edit: [], stem: [], finishedMix: [], file: [] }
    for (const { list, upload } of lists) {
      const result = await upload(({ index, count, percent }) => mounted.current && setSend({ phase: 'uploading', list, index, count, percent }))
      if (!mounted.current) return
      if ('message' in result) {
        setSend({ phase: 'error', message: result.message, sessionExpired: result.sessionExpired, retry: !result.dailyLimit })
        return
      }
      ids[list] = result.ids
    }

    // Each picked file's recording, to name it in the request.
    const recordingOf = new Map<string, string>()
    edits.files.forEach((e, i) => recordingOf.set(e.trackId, ids.edit[i]))
    stems.files.forEach((s, i) => recordingOf.set(s.trackId, ids.stem[i]))
    const baseChoices = baseStems.map((stem): BaseStemChoice => {
      const action = actionOf(stem)
      const edit = editOf(stem)
      if (action === 'replace' && edit) {
        return { recordingId: stem.recordingId, action, with: recordingOf.get(edit.trackId)!, tags: tagsOf(stem) }
      }
      return { recordingId: stem.recordingId, action: action === 'leaveOut' ? 'leaveOut' : 'keep' }
    })
    const balance: StemLevel[] = playing.map(({ track, level }) => ({
      recordingId: track.id.startsWith('stem:') ? track.id.slice('stem:'.length) : recordingOf.get(track.id)!,
      volume: level.volume,
      muted: level.muted,
    }))

    setSend({ phase: 'sending' })
    const trimmed = visibleText(note)
    try {
      const created = await createContribution(project.id, {
        baseStems: baseChoices,
        ...(stems.files.length > 0
          ? {
              newStems: stems.files.map((s, i) => {
                const name = visibleText(s.name ?? '')
                return { recordingId: ids.stem[i], labels: s.labels, ...(name ? { name } : {}) }
              }),
            }
          : {}),
        ...(balance.length > 0 ? { balance } : {}),
        ...(ids.finishedMix.length > 0 ? { finishedMix: { recordingId: ids.finishedMix[0], tags: finishedTags } } : {}),
        ...(ids.file.length > 0 ? { attachmentIds: ids.file } : {}),
        baseVersion: base,
        needs: newNeeds,
        needNotes: filledNotes(Object.fromEntries(Object.entries(newNotes).filter(([n]) => newNeeds.includes(n as Skill)))),
        ...(trimmed ? { note: trimmed } : {}),
        ...madeWith,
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
    <main className="contribute ct-wide">
      <Link className="btn link" to={projectUrl(base)}>
        ← {project.title}
      </Link>
      <h1>Build on v{base}</h1>
      <p className="muted">
        Keep, leave out or replace each stem v{base} plays, and add your own.{' '}
        {ownProject ? `It becomes a new version built on v${base}.` : `${Owner} hears it next to v${base}.`}
      </p>
      <p className="ct-bounce">
        Every stem must start at the top of the song: bounce it from the song’s first beat to the end, even if your part
        comes in later, so all the parts line up.
      </p>

      <div className="panel ct-form">
        <section className="ct-field" aria-labelledby="ct-base-stems">
          <h2 id="ct-base-stems" className="ct-label">
            Stems in v{base}
          </h2>
          {baseStems.length === 0 && <p className="hint">v{base} plays no stems.</p>}
          {baseStems.map((stem) => (
            <StemChoiceRow
              key={stem.recordingId}
              stem={stem}
              action={actionOf(stem)}
              onAction={(action) => setAction(stem, action)}
              edit={editOf(stem)}
              onEdit={(edit) => setEdit(stem, edit)}
              tags={tagsOf(stem)}
              onTags={(tags) => setEditTags((cur) => ({ ...cur, [stem.recordingId]: tags }))}
              disabled={busy}
            />
          ))}
        </section>

        <StemsPicker
          id="ct-stems"
          label="Add stems"
          stems={stems.files}
          onChange={(next) => {
            // Stems already listed keep their track id; new ones get one.
            stems.change(next.map((stem) => ('trackId' in stem ? (stem as Tracked<PickedStem>) : { ...stem, trackId: newTrackId() })))
            changed()
          }}
          disabled={busy}
        />

        {showWarning && (
          <div className="ct-notice" role="status">
            {mismatched.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <p>Bounce every stem from the song’s first beat to its end so the parts line up. You can still send it as it is.</p>
            <button type="button" className="btn" onClick={() => setDismissedWarning(warningKey)}>
              Dismiss
            </button>
          </div>
        )}

        <Mixer tracks={mixTracks} balance={mixBalance} onLevelChange={(trackId, level) => setLevels((cur) => ({ ...cur, [trackId]: level }))}>
          <p className="hint">The levels you set here are saved with your version.</p>
        </Mixer>

        <fieldset className="ct-field">
          <legend className="ct-label">
            Finished mix <span className="muted">(optional)</span>
          </legend>
          {baseNode.finishedMix && (
            <p className="hint">v{base}’s finished mix isn’t carried over, because your version changes the stems.</p>
          )}
          <StudioFilePicker
            id="ct-finished"
            pickLabel="Choose a finished mix"
            tagsLegend="What does it show?"
            file={finished.files[0] ?? null}
            onFile={(file) => {
              finished.change(file ? [file] : [])
              changed()
            }}
            tags={finishedTags}
            onTags={setFinishedTags}
            disabled={busy}
          />
        </fieldset>

        <AttachmentPicker
          id="ct-files"
          label={
            <>
              MIDI and text files <span className="muted">(optional)</span>
            </>
          }
          files={files}
          onChange={(next) => {
            uploads.change(next)
            changed()
          }}
          disabled={busy}
        />

        <p className="ct-added">Your version adds {added.length > 0 ? `${added.map(skillLabel).join(', ')}.` : 'nothing yet.'}</p>

        <SkillPicker
          id="ct-needs"
          legend="Your version will need"
          hint={`What v${base} needs, minus what your version adds. Add or remove anything.`}
          value={newNeeds}
          onChange={changeNeeds}
          notes={newNotes}
          onNotesChange={setNeedNotes}
          disabled={busy}
        />
        {newNeeds.length === 0 && <p className="hint">Your version will need nothing more.</p>}

        <LevelSliders id="ct-levels" value={madeWith} onChange={setMadeWith} disabled={busy} />

        <div className="ct-field">
          <label className="ct-label" htmlFor="ct-note">
            {ownProject ? 'Note' : `Note to ${owner}`} <span className="muted">(optional)</span>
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
          {send.phase === 'uploading' && uploadingText(send)}
          {send.phase === 'sending' && `Sending your version${ownProject ? '' : ` to ${owner}`}…`}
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
              Send{ownProject ? '' : ` to ${owner}`}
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
