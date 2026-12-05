// The signed-out home page, as in the prototype: what the app is for, the
// two ways in, and how a track gets finished.
import type { Skill } from '@exquisite-chorus/shared'
import { Link } from 'react-router-dom'
import { SkillIcon } from '../components/Icon.tsx'
import './welcomePage.css'

const STEPS = [
  ['Post a track', 'Upload what you have and tag what it needs: bass, vocals, lyrics.'],
  ['Get matched', 'Musicians who play those parts see it in their feed.'],
  ['Pass it on', 'Each contributor adds a part in their own DAW and uploads the new mix.'],
] as const

// A fixed mix of instruments for the decorative strip, kept to about the length
// it had before the list grew.
const SHOWCASE: readonly Skill[] = [
  'Vocals', 'Guitar', 'Saxophone', 'Bass', 'Drums', 'Violin',
  'Keys', 'Trumpet', 'Banjo', 'Synth', 'Turntables', 'Lyrics',
]

export default function WelcomePage() {
  return (
    <main className="welcome-page">
      <p className="welcome-logo">
        <span className="logo-dot" aria-hidden="true" />
        Exquisite Chorus
      </p>
      <h1>Finish your unfinished tracks with musicians who play what they need.</h1>
      <p className="muted welcome-lede">
        Post a riff, a beat or a melody, say what it’s missing, and it shows up in the feed of people who play that
        part.
      </p>
      <div className="welcome-instruments" aria-hidden="true">
        {SHOWCASE.map((skill) => (
          <SkillIcon key={skill} skill={skill} />
        ))}
      </div>
      <div className="welcome-actions">
        <Link className="btn primary" to="/signup">
          Create an account
        </Link>
        <Link className="btn" to="/signin">
          Sign in
        </Link>
      </div>
      <ol className="welcome-steps">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="panel">
            <span className="data welcome-step-num" aria-hidden="true">
              {i + 1}
            </span>
            <h2>{title}</h2>
            <p className="muted">{text}</p>
          </li>
        ))}
      </ol>
    </main>
  )
}
