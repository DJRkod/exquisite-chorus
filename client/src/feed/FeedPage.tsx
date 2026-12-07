// The signed-in home: open projects that need at least one of your skills,
// most recently active first (the server's order), filtered by genre chips.
import type { ProjectDto, Skill } from '@exquisite-chorus/shared'
import { GENRES, OTHER, matchingSkills } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, listProjects } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import { useAuth } from '../auth/useAuth.ts'
import ExquisiteBadge from '../components/ExquisiteBadge.tsx'
import { SkillIcon } from '../components/Icon.tsx'
import { listText, projectTags, timeAgo, withNote } from '../projects/format.ts'
import './feedPage.css'

type Load =
  | { status: 'loading' }
  | { status: 'ready'; projects: ProjectDto[] }
  | { status: 'error'; message: string }
  | { status: 'expired' }

function ProjectCard({ project, skills }: { project: ProjectDto; skills: readonly Skill[] }) {
  const titleId = `feed-${project.id}`
  const tags = projectTags(project)
  const owner = project.ownerDisplayName ?? 'Someone'
  // Every skill that fits one of yours, so a Woodwinds need counts for a saxophonist.
  const fits = matchingSkills(skills)
  // The parts you play come first; each group keeps the project's own order.
  const played = project.needs.filter((need) => fits.includes(need))
  const needs = [...played, ...project.needs.filter((need) => !fits.includes(need))]
  const exquisite = project.exquisiteVersions?.at(-1)
  return (
    <article className="card feed-card" aria-labelledby={titleId}>
      <div className="feed-card-top">
        <h2 id={titleId}>
          <Link to={`/projects/${encodeURIComponent(project.id)}`}>{project.title}</Link>
        </h2>
        <span className="feed-card-side">
          {exquisite !== undefined && (
            <Link className="feed-exquisite" to={`/projects/${encodeURIComponent(project.id)}?v=${exquisite}`}>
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
        <ul className="chips" aria-labelledby={`${titleId}-needs`}>
          {needs.map((need) => {
            const hit = played.includes(need)
            return (
              <li key={need} className={hit ? 'chip static need hit' : 'chip static need'}>
                {hit && <span aria-hidden="true">✓</span>}
                <SkillIcon skill={need} />
                {/* One run of text, so a long described need wraps as a line
                    and "You play this" moves down whole instead of squeezing. */}
                <span className="chip-text">
                  {withNote(need, project.needNotes?.[need])}
                  {hit && <span className="nowrap"> · You play this</span>}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      {project.matchedVersions?.length ? (
        <p className="feed-versions">
          Needs you on{' '}
          {project.matchedVersions.map((v, i) => (
            <span key={v}>
              {i > 0 && ' · '}
              <Link to={`/projects/${encodeURIComponent(project.id)}?v=${v}`}>v{v}</Link>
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
  const described = skills.map((skill) => withNote(skill, user?.skillNotes?.[skill], 'plain'))
  const [genre, setGenre] = useState<string | null>(null)
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const allChip = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let active = true
    listProjects({ matched: true, genre: genre ?? undefined }).then(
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
  }, [genre, attempt])

  // Each new request starts from the loading state, set where it is asked for.
  function retry() {
    setLoad({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  function chooseGenre(next: string | null) {
    if (next === genre) return
    setLoad({ status: 'loading' })
    setGenre(next)
  }

  return (
    <main className="feed-page">
      <div>
        <h1>Projects that need you</h1>
        <p className="muted">
          Matched to what you play: <strong>{listText(described, 'and') || 'nothing yet'}</strong>.{' '}
          <Link to="/skills">Change skills</Link>
        </p>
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

      {load.status === 'loading' && <p role="status">Loading projects…</p>}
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
          <h2>No projects need {described.length ? listText(described, 'or') : 'your skills'} right now.</h2>
          <p className="muted">Add more skills you play, or post a track of your own.</p>
          <div className="feed-empty-actions">
            <Link className="btn" to="/skills">
              Change your skills
            </Link>
            <Link className="btn primary" to="/projects/new">
              Start your own project
            </Link>
          </div>
        </div>
      )}
      {load.status === 'ready' && load.projects.length === 0 && genre !== null && (
        <div className="panel">
          <h2>No open {genre === OTHER ? 'projects with other genres' : `${genre} projects`} need your skills right now.</h2>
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
    </main>
  )
}
