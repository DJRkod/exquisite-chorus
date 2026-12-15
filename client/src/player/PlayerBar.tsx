// The player bar, docked at the bottom of every signed-in page while
// something is in the player: play/pause, what plays with a link back to
// where it started, the waveform of what plays (or a seek line when it has
// no outline), the time, the listener's volume (the same level as a mixer's
// Master, so the two move together), and Close. It slides up the first time something
// plays in a visit, and its top edge brightens with the loudness of what
// plays (--loud, see motion/beatTargets.ts).
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { focusMain } from '../components/focusMain.ts'
import { Icon } from '../components/Icon.tsx'
import Waveform from '../components/Waveform.tsx'
import { mixOutline } from '../components/waveform.ts'
import { beatTarget } from '../motion/beatTargets.ts'
import { DEFAULT_LEVEL, gainOf, heardLevel } from '../recordings/mixer.ts'
import { formatClock } from './clock.ts'
import type { PlayerState } from './engine.ts'
import SeekLine from './SeekLine.tsx'
import { useMasterLevel, usePlayer } from './usePlayer.ts'
import { usePlayerPosition } from './usePlayerPosition.ts'
import './playerBar.css'

/** The outline of everything that plays, at its current levels, or null when one is missing. */
function heldOutline(state: PlayerState | null): string | null {
  if (!state) return null
  const parts = state.parts.map((part, i) => {
    const id = state.trackIds[i]
    const level = state.kind === 'mix' && id ? heardLevel(state.levels[id] ?? DEFAULT_LEVEL, id, state.soloed) : DEFAULT_LEVEL
    return { ...part, gain: gainOf(level) }
  })
  return mixOutline(parts, state.length !== null ? state.length * 1000 : null)
}

/** Set on <html> while the bar shows, so pages leave room for it at the bottom. */
const ROOM_CLASS = 'has-player'

export default function PlayerBar() {
  const { state, engine } = usePlayer()
  const position = usePlayerPosition()
  const volumePercent = Math.round(useMasterLevel() * 100)
  const phase = state?.phase
  const length = state?.length ?? null
  // The state changes with what plays, its levels and phase, not as the position moves.
  const outline = useMemo(() => heldOutline(state), [state])

  const showing = state !== null
  // The bar slides up only the first time it appears in a visit (the bar
  // lives as long as the signed-in layout), not after every Close.
  const [arrival, setArrival] = useState({ showing: false, arriving: false, shownBefore: false })
  if (arrival.showing !== showing) {
    setArrival({ showing, arriving: showing && !arrival.shownBefore, shownBefore: arrival.shownBefore || showing })
  }
  const { arriving } = arrival
  useEffect(() => {
    if (!showing) return
    const root = document.documentElement
    root.classList.add(ROOM_CLASS)
    return () => root.classList.remove(ROOM_CLASS)
  }, [showing])

  if (!state) return null
  const { details } = state
  const loading = phase === 'loading'
  const playing = phase === 'playing'
  const seekable = phase === 'playing' || phase === 'paused'
  let time = formatClock(position)
  if (loading) time = 'Loading…'
  else if (length !== null) time = `${formatClock(position)} / ${formatClock(length)}`

  function close() {
    engine.close()
    focusMain()
  }

  return (
    <section ref={beatTarget} className={arriving ? 'player-bar pb-arrive' : 'player-bar'} aria-label="Player">
      {phase === 'error' ? (
        <button type="button" className="btn pb-retry" onClick={engine.retry} aria-label={`Retry ${details.name}`}>
          Retry
        </button>
      ) : (
        <button
          type="button"
          className={playing ? 'pb-play playing' : 'pb-play'}
          onClick={playing ? engine.pause : engine.resume}
          disabled={loading}
          aria-busy={loading || undefined}
          aria-label={`${playing ? 'Pause' : 'Play'} ${details.name}`}
        >
          <Icon name="play" className="pb-icon-play" />
          <Icon name="pause" className="pb-icon-pause" />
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
      {outline ? (
        <div className="pb-seek pb-wave">
          <Waveform
            outline={outline}
            durationMs={seekable && length !== null ? length * 1000 : null}
            positionMs={position * 1000}
            name={`Position in ${details.name}`}
            onSeek={(ms) => engine.seek(ms / 1000)}
            showQuietLabel={false}
            compact
            pulse={!!details.bpm}
          />
        </div>
      ) : (
        <div className="pb-seek">
          <SeekLine
            position={position}
            length={length}
            label={details.name}
            disabled={!seekable}
            onSeek={(seconds) => engine.seek(seconds)}
          />
        </div>
      )}
      <span className="pb-time data">{time}</span>
      <label className="pb-volume">
        <span>Volume</span>
        <input
          type="range"
          min={0}
          max={100}
          value={volumePercent}
          aria-valuetext={`${volumePercent}%`}
          onChange={(e) => engine.setMasterLevel(Number(e.target.value) / 100)}
        />
      </label>
      <button type="button" className="pb-close" onClick={close} aria-label="Close player">
        <span aria-hidden="true">✕</span>
      </button>
    </section>
  )
}
