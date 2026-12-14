// The signed-out home page, as in the prototype: what the app is for, a
// waveform of a real project's recording playing on a loop, the two ways in,
// and how a track gets finished.
import type { Skill } from '@exquisite-chorus/shared'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SkillIcon } from '../components/Icon.tsx'
import Waveform from '../components/Waveform.tsx'
import { useReducedMotion } from '../motion/reducedMotion.ts'
import { DM87_DURATION_MS, DM87_OUTLINE } from './dm87Outline.ts'
import './welcomePage.css'

const STEPS = [
  ['Post a track', 'Upload what you have and tag what it needs: bass, vocals, lyrics.'],
  ['Get matched', 'Musicians who play those parts see it in their feed.'],
  ['Pass it on', 'Each contributor adds a part in their own DAW and uploads the new mix.'],
] as const

// A fixed few instruments, so the decorative strip stays one or two rows.
const SHOWCASE: readonly Skill[] = [
  'Vocals', 'Guitar', 'Saxophone', 'Bass', 'Drums', 'Violin',
  'Keys', 'Trumpet', 'Banjo', 'Synth', 'Turntables', 'Lyrics',
]

/** One pass of the hero's playhead across Dm87, in ms: faster than the song, so it reads as motion. */
const HERO_LOOP_MS = 16_000

/** How often the hero's playhead moves, in ms: smooth enough, without redrawing every bar each frame. */
const HERO_STEP_MS = 50

/** Where the hero's playhead rests when the system asks for reduced motion. */
const HERO_REST = 0.42

/** Dm87's waveform with its playhead sweeping across on a loop; a picture only. */
function Hero() {
  const reduce = useReducedMotion()
  const [fraction, setFraction] = useState(HERO_REST)
  useEffect(() => {
    if (reduce) return
    let frame = 0
    const start = performance.now()
    let drawn = -HERO_STEP_MS
    const tick = (now: number) => {
      if (now - drawn >= HERO_STEP_MS) {
        drawn = now
        setFraction(((now - start) % HERO_LOOP_MS) / HERO_LOOP_MS)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [reduce])
  return (
    <div className="welcome-hero" aria-hidden="true">
      <Waveform
        outline={DM87_OUTLINE}
        durationMs={DM87_DURATION_MS}
        positionMs={(reduce ? HERO_REST : fraction) * DM87_DURATION_MS}
        name="Dm87"
        onSeek={() => {}}
        showQuietLabel={false}
        decorative
      />
    </div>
  )
}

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
      <Hero />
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
