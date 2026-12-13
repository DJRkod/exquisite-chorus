// My projects: your own projects (closed ones too) with Close and Reopen, the
// versions you added to other people's projects with whether the owner
// approved them, and your recordings with Play and Delete. Each section loads,
// fails and retries on its own.
import type { MyContributionDto, ProjectDto, RecordingDto } from '@exquisite-chorus/shared'
import { UNUSED_RECORDING_HOURS } from '@exquisite-chorus/shared/recordings'
import { skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ApiError,
  deleteRecording,
  getPlaybackUrl,
  listMyContributions,
  listMyProjects,
  listRecordings,
  updateProject,
} from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { SkillIcon } from '../components/Icon.tsx'
import { formatDate, formatDuration, projectTags } from '../projects/format.ts'
import ProjectStatusButton from '../projects/ProjectStatusButton.tsx'
import type { DeletedProjectState } from '../projects/types.ts'
import { isUnlockClip, playTrack } from '../recordings/playback.ts'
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
  playing: { text: 'Stop', aria: 'Stop' },
} as const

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
  if (list.status === 'loading') return <p role="status">{loading}</p>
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
                return (
                  <li key={project.id} className="card my-row my-project">
                    <Link className="my-project-link" to={`/projects/${encodeURIComponent(project.id)}`}>
                      <span className="my-row-head">
                        <strong>{project.title}</strong>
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
  const [single, setSingle] = useState<{ id: string; phase: 'loading' | 'playing' } | null>(null)
  const [playError, setPlayError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(() => new Set())
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const audioRef = useRef<HTMLAudioElement>(null)
  // The latest playback request: Stop, a newer Play, or unmounting aborts it,
  // so a superseded request changes nothing.
  const pendingPlay = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  // Where focus goes once the list re-renders after a delete: a row's Play
  // button, or the section heading when no rows are left.
  const heading = useRef<HTMLHeadingElement>(null)
  const playButtons = useRef(new Map<string, HTMLButtonElement>())
  const focusAfterDelete = useRef<{ id: string } | 'heading' | null>(null)
  // Playback as of the latest render, for a delete that finishes after the
  // user started or stopped something while it was in flight.
  const playingNow = useRef(single)
  useEffect(() => {
    playingNow.current = single
  })

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      pendingPlay.current?.abort()
    }
  }, [])

  useEffect(() => {
    const target = focusAfterDelete.current
    if (!target) return
    focusAfterDelete.current = null
    if (target === 'heading') heading.current?.focus()
    else playButtons.current.get(target.id)?.focus()
  }, [list])

  // ---- playback ----

  function cancelPendingPlay() {
    pendingPlay.current?.abort()
    pendingPlay.current = null
  }

  function stopSingle() {
    cancelPendingPlay()
    audioRef.current?.pause()
    setSingle(null)
  }

  async function handlePlay(rec: RecordingDto) {
    const audio = audioRef.current
    if (!audio) return
    if (single?.id === rec.id) {
      stopSingle()
      return
    }
    audio.pause()
    cancelPendingPlay()
    const controller = new AbortController()
    pendingPlay.current = controller
    // False once a newer request, Stop, or unmounting has superseded this one.
    const settle = () => {
      if (controller.signal.aborted) return false
      pendingPlay.current = null
      return true
    }
    setPlayError(null)
    setSingle({ id: rec.id, phase: 'loading' })
    try {
      await playTrack(audio, () => fetchPlaybackUrl(rec.id), controller.signal)
      if (!settle()) return
      setSingle({ id: rec.id, phase: 'playing' })
    } catch {
      if (!settle()) return
      setSingle(null)
      setPlayError(`Couldn't play ${aboutRecording(rec)}. Try again.`)
    }
  }

  // ---- delete ----

  async function handleDelete(rec: RecordingDto) {
    if (deleting.has(rec.id)) return
    const about = aboutRecording(rec)
    if (!window.confirm(`Delete ${about}? This can't be undone.`)) return
    setDeleteNotice(null)
    setDeleteError(null)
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
            focusAfterDelete.current = { id: rec.id }
            return { status: 'ready', items: current.items.map((item) => (item.id === rec.id ? { ...item, inProject: true } : item)) }
          })
          setDeleteError(`${about[0].toUpperCase()}${about.slice(1)} is used in a project, so it can't be deleted.`)
        } else {
          setDeleteError(`Couldn't delete ${about}. Try again.`)
        }
        return
      }
    }
    if (!mounted.current) return

    if (playingNow.current?.id === rec.id) stopSingle()
    setList((current) => {
      if (current.status !== 'ready') return current
      const index = current.items.findIndex((item) => item.id === rec.id)
      const neighbor = current.items[index + 1] ?? current.items[index - 1]
      focusAfterDelete.current = neighbor ? { id: neighbor.id } : 'heading'
      return { status: 'ready', items: current.items.filter((item) => item.id !== rec.id) }
    })
    done()
    setDeleteNotice(`Deleted ${about}.`)
  }

  // ---- render ----

  return (
    <section className="panel" aria-labelledby="my-recordings-heading">
      <h2 id="my-recordings-heading" ref={heading} tabIndex={-1}>
        Your recordings
      </h2>
      <p className="hint">
        A recording you don't use in a project is deleted {UNUSED_RECORDING_HOURS} hours after you upload it.
      </p>
      {playError && (
        <p className="form-error" role="alert">
          {playError}
        </p>
      )}
      {deleteError && (
        <p className="form-error" role="alert">
          {deleteError}
        </p>
      )}
      <p role="status" className="hint">
        {deleteNotice}
      </p>
      {/* One shared element for playback. */}
      <audio
        ref={audioRef}
        hidden
        onEnded={(event) => {
          // The Safari unlock's silent clip ends too; that is not the recording.
          if (!isUnlockClip(event.currentTarget)) setSingle(null)
        }}
      />
      <SectionBody list={list} reload={reload} loading="Loading your recordings…" empty="You have no recordings yet.">
        {(items) => (
          <ul className="my-list" aria-label="Your recordings">
            {items.map((rec) => {
              const when = formatDate(rec.createdAt)
              const label = aboutRecording(rec)
              const state = single?.id === rec.id ? single.phase : 'idle'
              const button = PLAY_BUTTON[state]
              const removing = deleting.has(rec.id)
              return (
                <li key={rec.id} className="card my-recording">
                  <span className="my-recording-info">
                    {rec.name && <strong className="my-recording-name">{rec.name}</strong>}
                    <time dateTime={rec.createdAt}>{when}</time>
                    <span className="data muted">{formatDuration(rec.durationMs) ?? '—'}</span>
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
                      <span className="my-in-project">Used in a project</span>
                    ) : (
                      // Stays focusable while the request runs (aria-disabled, not disabled).
                      <button
                        type="button"
                        className="btn"
                        onClick={() => handleDelete(rec)}
                        aria-disabled={removing}
                        aria-label={`${removing ? 'Deleting' : 'Delete'} ${label}`}
                      >
                        {removing ? 'Deleting…' : 'Delete'}
                      </button>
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
