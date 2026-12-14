// The signed-in home: open projects, most recently active first (the server's
// order), filtered by genre chips. "For you" keeps those that need at least
// one of your skills; "All projects" shows every open project. The tab lives in
// the address (?view=all) so it survives a reload and can be shared.
import type { ProjectDto, Skill } from '@exquisite-chorus/shared'
import { GENRES, OTHER, matchingSkills } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError, listProjects } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import { useAuth } from '../auth/useAuth.ts'
import ExquisiteBadge from '../components/ExquisiteBadge.tsx'
import Skeleton from '../components/Skeleton.tsx'
import { useTitleMorph } from '../motion/useTitleMorph.ts'
import { describedSkills, listText, projectTags, timeAgo } from '../projects/format.ts'
import NeedChips from '../projects/NeedChips.tsx'
import type { ProjectTitleState } from '../projects/types.ts'
import './feedPage.css'

type View = 'for' | 'all'

const TABS: { view: View; label: string }[] = [
  { view: 'for', label: 'For you' },
  { view: 'all', label: 'All projects' },
]

type Load =
  | { status: 'loading' }
  | { status: 'ready'; projects: ProjectDto[] }
  | { status: 'error'; message: string }
  | { status: 'expired' }

function ProjectCard({ project, skills }: { project: ProjectDto; skills: readonly Skill[] }) {
  const titleId = `feed-${project.id}`
  const tags = projectTags(project)
  const owner = project.ownerDisplayName ?? 'Someone'
  // Every need one of your skills fits: a Saxophone need counts for a Woodwinds
  // player, and a Woodwinds need for an Other woodwinds player, not a saxophonist.
  const fits = matchingSkills(skills)
  // The parts you play come first; each group keeps the project's own order.
  const played = project.needs.filter((need) => fits.includes(need))
  const needs = [...played, ...project.needs.filter((need) => !fits.includes(need))]
  const exquisite = project.exquisiteVersions?.at(-1)
  const href = `/projects/${encodeURIComponent(project.id)}`
  // Every link here opens the project, which heads with this title while it loads.
  const titleState: ProjectTitleState = { title: project.title }
  const titleMorph = useTitleMorph(href)
  return (
    <article className="card feed-card" aria-labelledby={titleId}>
      <div className="feed-card-top">
        <h2 id={titleId}>
          <Link to={href} state={titleState} style={titleMorph}>
            {project.title}
          </Link>
        </h2>
        <span className="feed-card-side">
          {exquisite !== undefined && (
            <Link className="feed-exquisite" to={`${href}?v=${exquisite}`} state={titleState}>
              <ExquisiteBadge />
              <span className="visually-hidden"> v{exquisite}</span>
            </Link>
          )}
          <span className="data muted">v{project.currentVersion}</span>
        </span>
      </div>
      <p className="muted">
        {owner} · {timeAgo(project.updatedAt)}
      </p>
      {tags && <p className="data muted">{tags}</p>}
      <div className="feed-needs">
        <span className="label" id={`${titleId}-needs`}>
          Needs
        </span>
        <NeedChips needs={needs} needNotes={project.needNotes} played={played} aria-labelledby={`${titleId}-needs`} />
      </div>
      {project.matchedVersions?.length ? (
        <p className="feed-versions">
          Needs you on{' '}
          {project.matchedVersions.map((v, i) => (
            <span key={v}>
              {i > 0 && ' · '}
              <Link to={`${href}?v=${v}`} state={titleState}>
                v{v}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
    </article>
  )
}

export default function FeedPage() {
  const { user } = useAuth()
  const skills = user?.skills ?? []
  // The skills as read aloud in the summary lines, e.g. "Other strings (cello)".
  const described = describedSkills(skills, user?.skillNotes, 'plain')
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'all' ? 'all' : 'for'
  const [genre, setGenre] = useState<string | null>(null)
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const allChip = useRef<HTMLButtonElement>(null)
  const tabRefs = useRef<Record<View, HTMLButtonElement | null>>({ for: null, all: null })
  // The tab comes from the address, which Back, Forward or the Feed link can
  // change too, so the list resets to loading whenever the tab differs from
  // the one last asked for, not only when a tab is clicked.
  const [requestedView, setRequestedView] = useState(view)
  if (requestedView !== view) {
    setRequestedView(view)
    setLoad({ status: 'loading' })
  }

  useEffect(() => {
    let active = true
    listProjects({ matched: view === 'for', genre: genre ?? undefined }).then(
      (projects) => active && setLoad({ status: 'ready', projects }),
      (err: unknown) => {
        if (!active) return
        if (err instanceof ApiError && err.status === 401) setLoad({ status: 'expired' })
        else setLoad({ status: 'error', message: errorMessage(err) })
      },
    )
    return () => {
      active = false
    }
  }, [view, genre, attempt])

  // Each new request starts from the loading state, set where it is asked for.
  function retry() {
    setLoad({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  function chooseView(next: View) {
    if (next === view) return
    setParams(next === 'all' ? { view: 'all' } : {})
  }

  // Arrow keys move between tabs and select the one they land on, as tabs do.
  function onTabKey(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const i = TABS.findIndex((t) => t.view === view)
    const next = TABS[(i + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].view
    chooseView(next)
    tabRefs.current[next]?.focus()
  }

  function chooseGenre(next: string | null) {
    if (next === genre) return
    setLoad({ status: 'loading' })
    setGenre(next)
  }

  return (
    <main className="feed-page">
      <div>
        <h1>{view === 'all' ? 'All projects' : 'Projects that need you'}</h1>
        {view === 'all' ? (
          <p className="muted">Every open project, most recently active first. Parts you play are highlighted.</p>
        ) : (
          <p className="muted">
            Matched to what you play: <strong>{listText(described, 'and') || 'nothing yet'}</strong>.{' '}
            <Link to="/skills">Change skills</Link>
          </p>
        )}
      </div>

      <div className="chips feed-tabs" role="tablist" aria-label="Which projects">
        {TABS.map((tab) => (
          <button
            key={tab.view}
            ref={(el) => {
              tabRefs.current[tab.view] = el
            }}
            type="button"
            role="tab"
            id={`feed-tab-${tab.view}`}
            className="chip"
            aria-selected={view === tab.view}
            aria-controls="feed-results"
            tabIndex={view === tab.view ? 0 : -1}
            onClick={() => chooseView(tab.view)}
            onKeyDown={onTabKey}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="feed-genres" role="group" aria-labelledby="feed-genre-label">
        <p className="label" id="feed-genre-label">
          Genre
        </p>
        <div className="chips">
          <button
            ref={allChip}
            type="button"
            className="chip"
            aria-pressed={genre === null}
            onClick={() => chooseGenre(null)}
          >
            All
          </button>
          {GENRES.map((g) => (
            <button
              key={g}
              type="button"
              className="chip"
              aria-pressed={genre === g}
              onClick={() => chooseGenre(genre === g ? null : g)}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      <div className="feed-results" id="feed-results" role="tabpanel" aria-labelledby={`feed-tab-${view}`}>
        {load.status === 'loading' && <Skeleton label="Loading projects…" />}
        {load.status === 'error' && (
          <div className="panel">
            <p role="alert">Couldn't load projects. {load.message}</p>
            <div>
              <button type="button" className="btn" onClick={retry}>
                Retry
              </button>
            </div>
          </div>
        )}
        {load.status === 'expired' && (
          <div className="panel">
            <p className="form-error" role="alert">
              Your session expired. Sign in again to continue.
            </p>
            <ReauthForm label="Sign in and show projects" onSignedIn={retry} />
          </div>
        )}
        {load.status === 'ready' && load.projects.length > 0 && (
          <ul className="feed-cards">
            {load.projects.map((project) => (
              <li key={project.id}>
                <ProjectCard project={project} skills={skills} />
              </li>
            ))}
          </ul>
        )}
        {load.status === 'ready' && load.projects.length === 0 && genre === null && (
          <div className="panel">
            <h2>
              {view === 'all'
                ? 'No open projects right now.'
                : `No projects need ${described.length ? listText(described, 'or') : 'your skills'} right now.`}
            </h2>
            <p className="muted">
              {view === 'all' ? 'Post a track of your own to get one going.' : 'Add more skills you play, or post a track of your own.'}
            </p>
            <div className="feed-empty-actions">
              {view === 'for' && (
                <Link className="btn" to="/skills">
                  Change your skills
                </Link>
              )}
              <Link className="btn primary" to="/projects/new">
                Start your own project
              </Link>
            </div>
          </div>
        )}
        {load.status === 'ready' && load.projects.length === 0 && genre !== null && (
          <div className="panel">
            <h2>
              No open {genre === OTHER ? 'projects with other genres' : `${genre} projects`}
              {view === 'all' ? '' : ' need your skills'} right now.
            </h2>
            <div className="feed-empty-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  chooseGenre(null)
                  // The button goes away with the filter; keep keyboard focus on the chips.
                  allChip.current?.focus()
                }}
              >
                Show all genres
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
