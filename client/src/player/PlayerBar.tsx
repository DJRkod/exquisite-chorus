// The player bar, docked at the bottom of every signed-in page while
// something is in the player: play/pause, what plays with a link back to
// where it started, a seek line, the time, and Close.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { focusMain } from '../components/focusMain.ts'
import { Icon } from '../components/Icon.tsx'
import { formatClock } from './clock.ts'
import SeekLine from './SeekLine.tsx'
import { usePlayer } from './usePlayer.ts'
import './playerBar.css'

/** How often the position is read while playing. */
const TICK_MS = 250

/** Set on <html> while the bar shows, so pages leave room for it at the bottom. */
const ROOM_CLASS = 'has-player'

export default function PlayerBar() {
  const { state, engine } = usePlayer()
  // The position lives in the engine. The bar shows whole seconds, so it
  // re-renders only when the whole second it shows changes.
  const [, setSecond] = useState(0)
  const showPosition = () => setSecond(Math.floor(engine.position()))
  const phase = state?.phase

  useEffect(() => {
    if (phase !== 'playing') return
    const timer = setInterval(() => setSecond(Math.floor(engine.position())), TICK_MS)
    return () => clearInterval(timer)
  }, [phase, engine])

  const showing = state !== null
  useEffect(() => {
    if (!showing) return
    const root = document.documentElement
    root.classList.add(ROOM_CLASS)
    return () => root.classList.remove(ROOM_CLASS)
  }, [showing])

  if (!state) return null
  const { details, length } = state
  const loading = phase === 'loading'
  const playing = phase === 'playing'
  const position = engine.position()
  let time = formatClock(position)
  if (loading) time = 'Loading…'
  else if (length !== null) time = `${formatClock(position)} / ${formatClock(length)}`

  function close() {
    engine.close()
    focusMain()
  }

  return (
    <section className="player-bar" aria-label="Player">
      {phase === 'error' ? (
        <button type="button" className="btn pb-retry" onClick={engine.retry} aria-label={`Retry ${details.name}`}>
          Retry
        </button>
      ) : (
        <button
          type="button"
          className="pb-play"
          onClick={playing ? engine.pause : engine.resume}
          disabled={loading}
          aria-busy={loading || undefined}
          aria-label={`${playing ? 'Pause' : 'Play'} ${details.name}`}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
      )}
      <div className="pb-title">
        <Link to={details.href}>
          <strong>{details.title}</strong>
        </Link>
        {state.error ? (
          <span className="pb-error" role="alert">
            {state.error}
          </span>
        ) : (
          <span className="pb-detail">{details.detail}</span>
        )}
      </div>
      <div className="pb-seek">
        <SeekLine
          position={position}
          length={length}
          label={details.name}
          disabled={phase !== 'playing' && phase !== 'paused'}
          onSeek={(seconds) => {
            engine.seek(seconds)
            showPosition()
          }}
        />
      </div>
      <span className="pb-time data">{time}</span>
      <button type="button" className="pb-close" onClick={close} aria-label="Close player">
        <span aria-hidden="true">✕</span>
      </button>
    </section>
  )
}
