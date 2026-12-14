// My projects: your own projects (closed ones too) with Close and Reopen, the
// versions you added to other people's projects with whether the owner
// approved them, and your recordings with Play and Delete. Recordings can be
// saved here without a project, and a leftover from a failed send kept, within
// the saved-recordings limit. Each section loads, fails and retries on its own.
import type { MyContributionDto, ProjectDto, RecordingDto, RecordingSpaceDto } from '@exquisite-chorus/shared'
import { formatSpaceUsed, UNUSED_RECORDING_HOURS } from '@exquisite-chorus/shared/recordings'
import { skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ApiError,
  deleteRecording,
  getPlaybackUrl,
  getRecordingSpace,
  keepRecording,
  listMyContributions,
  listMyProjects,
  listRecordings,
  updateProject,
} from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import AudioPicker from '../components/AudioPicker.tsx'
import { SkillIcon } from '../components/Icon.tsx'
import Skeleton from '../components/Skeleton.tsx'
import { useTitleMorph } from '../motion/useTitleMorph.ts'
import { formatDate, formatDuration, projectTags } from '../projects/format.ts'
import ProjectStatusButton from '../projects/ProjectStatusButton.tsx'
import type { DeletedProjectState, ProjectTitleState } from '../projects/types.ts'
import { holds } from '../player/engine.ts'
import { usePlayer } from '../player/usePlayer.ts'
import { AttachmentUploadError, NO_FILES_CONFIRMED, pickedName, uploadAttachments, type PickedAudio } from '../recordings/upload.ts'
import './myProjectsPage.css'

type ListState<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; items: T[] }

/** One section's list: loaded on mount, and again on reload(). */
function useList<T>(load: () => Promise<T[]>): [ListState<T>, Dispatch<SetStateAction<ListState<T>>>, () => void] {
  const [list, setList] = useState<ListState<T>>({ status: 'loading' })
  const mounted = useRef(true)

  const fetchList = useCallback(() => {
    load().then(
      (items) => mounted.current && setList({ status: 'ready', items }),
      (err: unknown) => mounted.current && setList({ status: 'error', message: errorMessage(err) }),
    )
  }, [load])

  useEffect(() => {
    mounted.current = true
    fetchList()
    return () => {
      mounted.current = false
    }
  }, [fetchList])

  const reload = useCallback(() => {
    setList({ status: 'loading' })
    fetchList()
  }, [fetchList])

  return [list, setList, reload]
}

const loadRecordings = () => listRecordings({ mine: true })

/** A recording in buttons and messages: "your recording “riff.wav” from Dec 6, 2026, 4:05 PM". */
function aboutRecording(rec: RecordingDto): string {
  const when = formatDate(rec.createdAt)
  return rec.name ? `your recording “${rec.name}” from ${when}` : `your recording from ${when}`
}

/**
 * When an unused recording may be deleted. The sweep runs only after uploads,
 * so a time already past means "any time now", not "already gone".
 */
function DeleteAfter({ iso, now }: { iso: string; now: number }) {
  if (Date.parse(iso) <= now) return <span className="hint">May be deleted soon unless you use it</span>
  return (
    <span className="hint">
      Deleted after <time dateTime={iso}>{formatDate(iso)}</time> unless you use it
    </span>
  )
}

/** A project's title, which glides into the project page's header as it opens. */
function ProjectTitle({ href, title }: { href: string; title: string }) {
  return <strong style={useTitleMorph(href)}>{title}</strong>
}

/** A copy of the set without the id. */
function without(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set)
  next.delete(id)
  return next
}

/** Per-row play button text and aria-label prefix, by that row's playback phase. */
const PLAY_BUTTON = {
  idle: { text: 'Play', aria: 'Play' },
  loading: { text: 'Loading…', aria: 'Loading' },
  playing: { text: 'Pause', aria: 'Pause' },
} as const

/** What the player calls a recording. */
const recordingKey = (rec: RecordingDto) => `recording:${rec.id}`

const fetchPlaybackUrl = (id: string) => getPlaybackUrl(id).then((playback) => playback.url)

/** A section's loading, error (with Try again), empty, or listed state. */
function SectionBody<T>({
  list,
  reload,
  loading,
  empty,
  children,
}: {
  list: ListState<T>
  reload: () => void
  loading: string
  empty: ReactNode
  children: (items: T[]) => ReactNode
}) {
  if (list.status === 'loading') return <Skeleton label={loading} count={2} />
  if (list.status === 'error') {
    return (
      <div>
        <p className="form-error" role="alert">
          {list.message}
        </p>
        <button type="button" className="btn" onClick={reload}>
          Try again
        </button>
      </div>
    )
  }
  if (list.items.length === 0) return <p className="muted">{empty}</p>
  return children(list.items)
}

export default function MyProjectsPage() {
  const [projects, setProjects, reloadProjects] = useList<ProjectDto>(listMyProjects)
  const [versions, , reloadVersions] = useList<MyContributionDto>(listMyContributions)
  const [recordings, setRecordings, reloadRecordings] = useList<RecordingDto>(loadRecordings)
  // Set when the project page sends you here after deleting a project. Kept
  // here and cleared from history, so reloading the page doesn't repeat it.
  const location = useLocation()
  const navigate = useNavigate()
  const [deleted] = useState(() => (location.state as DeletedProjectState | null)?.deletedProject)
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])

  function replaceProject(saved: ProjectDto) {
    setProjects((cur) =>
      cur.status !== 'ready' ? cur : { ...cur, items: cur.items.map((p) => (p.id === saved.id ? saved : p)) },
    )
  }

  return (
    <main className="my-page">
      <h1>My projects</h1>
      <p role="status" className="hint">
        {deleted && `Deleted “${deleted}”.`}
      </p>

      <section className="panel" aria-labelledby="my-projects-heading">
        <div className="my-section-head">
          <h2 id="my-projects-heading">Your projects</h2>
          <Link className="btn primary" to="/projects/new">
            Start a project
          </Link>
        </div>
        <SectionBody
          list={projects}
          reload={reloadProjects}
          loading="Loading your projects…"
          empty="You haven't started a project yet."
        >
          {(items) => (
            <ul className="my-list" aria-label="Your projects">
              {items.map((project) => {
                const tags = projectTags(project)
                const closed = project.status === 'closed'
                const href = `/projects/${encodeURIComponent(project.id)}`
                return (
                  <li key={project.id} className="card my-row my-project">
                    <Link className="my-project-link" to={href} state={{ title: project.title } satisfies ProjectTitleState}>
                      <span className="my-row-head">
                        <ProjectTitle href={href} title={project.title} />
                        <span className={closed ? 'badge my-closed' : 'badge'}>{closed ? 'Closed' : 'Open'}</span>
                      </span>
                      {tags && <span className="data muted">{tags}</span>}
                    </Link>
                    <ProjectStatusButton
                      project={project}
                      save={(status) => updateProject(project.id, { status })}
                      onSaved={replaceProject}
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </SectionBody>
      </section>

      <section className="panel" aria-labelledby="my-versions-heading">
        <h2 id="my-versions-heading">Versions you added</h2>
        <SectionBody
          list={versions}
          reload={reloadVersions}
          loading="Loading your versions…"
          empty="You haven't added a version to anyone's project yet."
        >
          {(items) => (
            <ul className="my-list" aria-label="Versions you added">
              {items.map((version) => (
                <li key={version.id} className="card my-row">
                  <span className="my-row-head">
                    <Link to={`/projects/${encodeURIComponent(version.projectId)}?v=${version.version}`}>
                      v{version.version} on {version.projectTitle} by {version.projectOwnerDisplayName || 'Unknown'}
                    </Link>
                    {/* Pending covers a version saved before approvals existed, too. */}
                    <span className={version.approved ? 'badge' : 'badge my-closed'}>
                      {version.approved ? 'Approved' : 'Pending'}
                    </span>
                  </span>
                  {!!version.skillsAdded?.length && (
                    <ul className="chips" aria-label="Added">
                      {version.skillsAdded.map((skill) => (
                        <li key={skill} className="chip static">
                          <SkillIcon skill={skill} />
                          {skillLabel(skill)}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionBody>
      </section>

      <RecordingsSection list={recordings} setList={setRecordings} reload={reloadRecordings} />
    </main>
  )
}

function RecordingsSection({
  list,
  setList,
  reload,
}: {
  list: ListState<RecordingDto>
  setList: Dispatch<SetStateAction<ListState<RecordingDto>>>
  reload: () => void
}) {
  // When the page opened: what "already past" is measured against.
  const [openedAt] = useState(() => Date.now())
  const { state: player, engine } = usePlayer()
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(() => new Set())
  const [keeping, setKeeping] = useState<ReadonlySet<string>>(() => new Set())
  const [notice, setNotice] = useState<string | null>(null)
  const [rowError, setRowError] = useState<string | null>(null)
  const [space, setSpace] = useState<RecordingSpaceDto | null>(null)
  // The file being saved and its progress, while a save runs.
  const [saving, setSaving] = useState<{ name: string; percent: number } | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const mounted = useRef(true)
  // Where focus goes once the list re-renders after a delete or Keep: a row's Play
  // button, or the section heading when no rows are left.
  const heading = useRef<HTMLHeadingElement>(null)
  const playButtons = useRef(new Map<string, HTMLButtonElement>())
  const focusAfterChange = useRef<{ id: string } | 'heading' | null>(null)

  const loadSpace = useCallback(() => {
    getRecordingSpace().then(
      (next) => mounted.current && setSpace(next),
      // The line just stays as it was; saving still enforces the limit.
      () => {},
    )
  }, [])

  useEffect(() => {
    mounted.current = true
    loadSpace()
    return () => {
      mounted.current = false
    }
  }, [loadSpace])

  useEffect(() => {
    const target = focusAfterChange.current
    if (!target) return
    focusAfterChange.current = null
    if (target === 'heading') heading.current?.focus()
    else playButtons.current.get(target.id)?.focus()
  }, [list])

  // ---- playback ----

  /** Play, or Pause and Play again while the player holds this recording. */
  function handlePlay(rec: RecordingDto) {
    const key = recordingKey(rec)
    if (holds(player, key) && player.phase === 'playing') engine.pause()
    else if (holds(player, key) && player.phase === 'paused') engine.resume()
    else {
      engine.playFile({
        key,
        details: {
          title: rec.name || 'Your recording',
          name: aboutRecording(rec),
          detail: `Your recording · ${formatDate(rec.createdAt)}`,
          href: '/my',
        },
        url: () => fetchPlaybackUrl(rec.id),
        durationMs: rec.durationMs,
        outline: rec.outline,
      })
    }
  }

  // ---- save and keep ----

  /**
   * Saves the picked files in turn. One refused (over the limit, say) stops
   * the rest and says why; those saved before it stay saved.
   */
  async function handleSave(picked: PickedAudio[]) {
    setSaveError(null)
    setNotice(null)
    const names = picked.map(pickedName)
    setSaving({ name: names[0], percent: 0 })
    let saved = picked.length
    try {
      await uploadAttachments(picked, NO_FILES_CONFIRMED, {
        save: true,
        onProgress: ({ index, percent }) => mounted.current && setSaving({ name: names[index], percent }),
      })
    } catch (err) {
      const failure = err instanceof AttachmentUploadError ? err : null
      saved = failure?.resume.confirmed.length ?? 0
      if (mounted.current) setSaveError(`Couldn't save ${names[saved] ?? 'the recording'}. ${failure?.message ?? errorMessage(err)}`)
    }
    if (!mounted.current) return
    setSaving(null)
    if (saved > 0) {
      setNotice(saved === 1 ? `Saved ${names[0]}.` : `Saved ${saved} recordings.`)
      reload()
    }
    loadSpace()
  }

  async function handleKeep(rec: RecordingDto) {
    if (keeping.has(rec.id)) return
    const about = aboutRecording(rec)
    setNotice(null)
    setRowError(null)
    setKeeping((current) => new Set(current).add(rec.id))
    try {
      const kept = await keepRecording(rec.id)
      if (!mounted.current) return
      setList((current) => {
        if (current.status !== 'ready') return current
        // Its Keep button is about to disappear; focus moves to the row's Play.
        focusAfterChange.current = { id: rec.id }
        return { status: 'ready', items: current.items.map((item) => (item.id === rec.id ? { ...kept, ownerDisplayName: item.ownerDisplayName } : item)) }
      })
      setNotice(`Kept ${about}.`)
      loadSpace()
    } catch (err) {
      if (mounted.current) setRowError(`Couldn't keep ${about}. ${errorMessage(err)}`)
    } finally {
      if (mounted.current) setKeeping((current) => without(current, rec.id))
    }
  }

  // ---- delete ----

  async function handleDelete(rec: RecordingDto) {
    if (deleting.has(rec.id)) return
    const about = aboutRecording(rec)
    if (!window.confirm(`Delete ${about}? This can't be undone.`)) return
    setNotice(null)
    setRowError(null)
    setDeleting((current) => new Set(current).add(rec.id))
    const done = () => setDeleting((current) => without(current, rec.id))

    try {
      await deleteRecording(rec.id)
    } catch (err) {
      const alreadyGone = err instanceof ApiError && err.status === 404
      if (!alreadyGone) {
        if (!mounted.current) return
        done()
        if (err instanceof ApiError && err.status === 409) {
          setList((current) => {
            if (current.status !== 'ready') return current
            // Its Delete button is about to disappear; keep focus in the row.
            focusAfterChange.current = { id: rec.id }
            return { status: 'ready', items: current.items.map((item) => (item.id === rec.id ? { ...item, inProject: true } : item)) }
          })
          setRowError(`${about[0].toUpperCase()}${about.slice(1)} is used in a project, so it can't be deleted.`)
        } else {
          setRowError(`Couldn't delete ${about}. Try again.`)
        }
        return
      }
    }
    // Gone, so it can't play on; also when Play was pressed on it while the delete was in flight.
    if (holds(engine.getSnapshot(), recordingKey(rec))) engine.close()
    if (!mounted.current) return

    setList((current) => {
      if (current.status !== 'ready') return current
      const index = current.items.findIndex((item) => item.id === rec.id)
      const neighbor = current.items[index + 1] ?? current.items[index - 1]
      focusAfterChange.current = neighbor ? { id: neighbor.id } : 'heading'
      return { status: 'ready', items: current.items.filter((item) => item.id !== rec.id) }
    })
    done()
    setNotice(`Deleted ${about}.`)
    loadSpace()
  }

  // ---- render ----

  return (
    <section className="panel" aria-labelledby="my-recordings-heading">
      <h2 id="my-recordings-heading" ref={heading} tabIndex={-1}>
        Your recordings
      </h2>
      {space && <p className="my-space">{formatSpaceUsed(space.usedBytes)}</p>}
      <p className="hint">
        Recordings you save stay until you delete them. Any other recording you don't use in a project is deleted{' '}
        {UNUSED_RECORDING_HOURS} hours after you upload it, unless you keep it.
      </p>
      <AudioPicker
        id="my-save"
        label="Save recordings"
        hint="Audio files to keep here and use in any project later"
        multiple
        disabled={saving !== null}
        onPick={(picked) => void handleSave(picked)}
      />
      {saving && (
        <p role="status">
          Saving {saving.name}… {saving.percent}%
        </p>
      )}
      {saveError && (
        <p className="form-error" role="alert">
          {saveError}
        </p>
      )}
      {rowError && (
        <p className="form-error" role="alert">
          {rowError}
        </p>
      )}
      <p role="status" className="hint">
        {notice}
      </p>
      <SectionBody list={list} reload={reload} loading="Loading your recordings…" empty="You have no recordings yet.">
        {(items) => (
          <ul className="my-list" aria-label="Your recordings">
            {items.map((rec) => {
              const when = formatDate(rec.createdAt)
              const label = aboutRecording(rec)
              const phase = holds(player, recordingKey(rec)) ? player.phase : null
              const state = phase === 'playing' || phase === 'loading' ? phase : 'idle'
              const button = PLAY_BUTTON[state]
              const removing = deleting.has(rec.id)
              const keepingRow = keeping.has(rec.id)
              return (
                <li key={rec.id} className="card my-recording">
                  <span className="my-recording-info">
                    {rec.name && <strong className="my-recording-name">{rec.name}</strong>}
                    <time dateTime={rec.createdAt}>{when}</time>
                    <span className="data muted">{formatDuration(rec.durationMs) ?? '—'}</span>
                    {rec.saved && !rec.inProject && <span className="my-saved">Saved</span>}
                    {rec.deleteAfter && <DeleteAfter iso={rec.deleteAfter} now={openedAt} />}
                  </span>
                  <span className="my-recording-actions">
                    <button
                      type="button"
                      className="btn"
                      ref={(element) => {
                        if (element) playButtons.current.set(rec.id, element)
                        else playButtons.current.delete(rec.id)
                      }}
                      onClick={() => handlePlay(rec)}
                      disabled={state === 'loading'}
                      aria-label={`${button.aria} ${label}`}
                    >
                      {button.text}
                    </button>
                    {rec.inProject ? (
                      <span className="my-in-project">
                        {rec.usedIn ? (
                          <>
                            Used in{' '}
                            <Link to={`/projects/${encodeURIComponent(rec.usedIn.projectId)}?v=${rec.usedIn.version}`}>
                              {rec.usedIn.projectTitle} v{rec.usedIn.version}
                            </Link>
                          </>
                        ) : (
                          'Used in a project'
                        )}
                      </span>
                    ) : (
                      <>
                        {rec.deleteAfter && (
                          <button
                            type="button"
                            className="btn"
                            onClick={() => void handleKeep(rec)}
                            aria-disabled={keepingRow}
                            aria-label={`${keepingRow ? 'Keeping' : 'Keep'} ${label}`}
                          >
                            {keepingRow ? 'Keeping…' : 'Keep'}
                          </button>
                        )}
                        {/* Stays focusable while the request runs (aria-disabled, not disabled). */}
                        <button
                          type="button"
                          className="btn"
                          onClick={() => handleDelete(rec)}
                          aria-disabled={removing}
                          aria-label={`${removing ? 'Deleting' : 'Delete'} ${label}`}
                        >
                          {removing ? 'Deleting…' : 'Delete'}
                        </button>
                      </>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </SectionBody>
    </section>
  )
}
