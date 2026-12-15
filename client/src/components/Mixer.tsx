// The mixer: plays a version together with other tracks, in sync, with a
// Play button, a volume slider, Mute and Solo buttons and a waveform lane per
// track. A track's Play plays that track alone, in place of whatever plays;
// while any track is soloed, only the soloed tracks play in the mix. Solo is
// the listener's own and never part of a balance. It saves nothing itself: a page
// can start it from a saved balance and hear about each change, so a version's
// author can save their levels while everyone else adjusts only for themselves.
// Both the project page and the contribute page use this one component and
// feed it their own tracks. The mix plays in the player bar, so it carries on
// after the page is left; while the bar plays this mixer's mix, level changes
// reach it live. Lanes share one time axis, so a stem that comes in late
// shows where; clicking one moves the whole mix there. Above the tracks, a
// Master slider sets the listener's own volume for whatever the player plays;
// it lives with the player, so it is never part of a balance.
import { isOutline } from '@exquisite-chorus/shared/outline'
import { useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { holds, type PlayerDetails } from '../player/engine.ts'
import { seekOrStart, togglePlayback } from '../player/heldControls.ts'
import { useMasterLevel, usePlayer } from '../player/usePlayer.ts'
import { DEFAULT_LEVEL, type MixTrack, type TrackLevel } from '../recordings/mixer.ts'
import HeldWaveform from './HeldWaveform.tsx'
import { Icon, SkillIcon } from './Icon.tsx'
import { longestMs } from './waveform.ts'
import './mixer.css'

export interface MixerHandle {
  /**
   * Starts the tracks as Play mix does, `at` seconds in when given; call it
   * inside a click so Safari allows the audio.
   */
  play(at?: number): void
}

export interface MixerProps {
  /** Every track that plays when Play is pressed, in order. */
  tracks: MixTrack[]
  /** Names what this mixer plays in the player, e.g. "version:<projectId>:4:stems". */
  playKey: string
  /** How the player bar shows it. */
  details: PlayerDetails
  /** Starting volume and mute by track id; a track left out starts at full volume. */
  balance?: Readonly<Record<string, TrackLevel>>
  /** Called with a track's id and its new level whenever the listener changes it. */
  onLevelChange?: (id: string, level: TrackLevel) => void
  /** Shown under the tracks: where the tracks come from (checkboxes, a file picker). */
  children?: ReactNode
  ref?: Ref<MixerHandle>
}

export default function Mixer({ tracks, playKey, details, balance, onLevelChange, children, ref }: MixerProps) {
  const headingId = useId()
  const { state, engine } = usePlayer()
  const masterPercent = Math.round(useMasterLevel() * 100)
  const trackIds = tracks.map((t) => t.id)
  // The player holds this mixer's mix, with these very tracks.
  const ours = holds(state, playKey, trackIds) ? state : null
  // Volume and mute by track id as the listener changed them, kept for the
  // visit; on coming back while the mix plays, the levels it plays at.
  const [settings, setSettings] = useState<Record<string, TrackLevel>>(() => (ours ? { ...ours.levels } : {}))
  // The soloed track ids, likewise kept for the visit and read back from a playing mix.
  const [soloedIds, setSoloed] = useState<readonly string[]>(() => (ours ? ours.soloed : []))
  // Only solos on tracks still here count, e.g. after a recording is taken out.
  const soloed = soloedIds.filter((id) => trackIds.includes(id))
  const anySolo = soloed.length > 0

  // A new track list stops this mixer's mix, as it no longer matches what
  // the listener sees. Compared with the previous render, so mounting (and
  // StrictMode's second mount) leaves the player alone.
  const trackKey = trackIds.join('\n')
  const seenTracks = useRef(trackKey)
  useEffect(() => {
    const before = seenTracks.current
    if (before === trackKey) return
    seenTracks.current = trackKey
    if (holds(engine.getSnapshot(), playKey, before.split('\n'))) engine.close()
  }, [trackKey, playKey, engine])

  /** A track's level: as the listener left it, else from the saved balance, else full volume. */
  const levelIn = (id: string) => settings[id] ?? balance?.[id] ?? DEFAULT_LEVEL

  function update(id: string, next: TrackLevel) {
    setSettings((all) => ({ ...all, [id]: next }))
    onLevelChange?.(id, next)
    if (ours) engine.setLevel(id, next)
  }

  function toggleSolo(id: string) {
    const on = !soloed.includes(id)
    setSoloed((all) => (on ? [...all, id] : all.filter((other) => other !== id)))
    if (ours) engine.setSolo(id, on)
  }

  function play(at?: number) {
    if (tracks.length === 0) return
    const levels = Object.fromEntries(tracks.map((track) => [track.id, levelIn(track.id)]))
    engine.playMix({ key: playKey, details, tracks, levels, soloed, at })
  }

  /** What the player calls one track played alone. */
  const stemKey = (id: string) => `${playKey}:track:${id}`

  /** Plays one track by itself, at its volume, in place of whatever plays. */
  function playStem(track: MixTrack) {
    engine.playMix({
      key: stemKey(track.id),
      details: { ...details, name: `${details.name} · ${track.label}`, detail: track.label },
      tracks: [track],
      levels: { [track.id]: { volume: levelIn(track.id).volume, muted: false } },
    })
  }

  /** Moves this mix to `seconds` when the bar holds it, else starts it from there. */
  const seekTo = (seconds: number) => seekOrStart(engine, ours?.phase ?? null, seconds, play)
  const toggle = () => togglePlayback(engine, ours?.phase ?? null, () => play())

  useImperativeHandle(ref, () => ({ play }))

  const playing = ours?.phase === 'playing'
  const loading = ours?.phase === 'loading'
  const turnedDown = ours?.turnedDown ?? null
  const longest = longestMs(tracks)

  return (
    <section className="mixer" aria-labelledby={headingId}>
      <div className="mx-head">
        <h2 id={headingId}>
          <SkillIcon skill="Mixing" /> Mixer
        </h2>
        <button
          type="button"
          className="btn primary"
          onClick={toggle}
          disabled={loading || tracks.length === 0}
          aria-busy={loading || undefined}
        >
          <Icon name={playing ? 'pause' : 'play'} />
          {playing ? 'Pause mix' : 'Play mix'}
        </button>
      </div>

      {tracks.length > 0 && (
        // The listener's own volume, above the tracks it turns up or down.
        <div className="mx-track mx-master">
          {/* The spacers hold the track buttons' room, so this slider lines up with the tracks'. */}
          <span className="mx-play mx-spacer" aria-hidden="true" />
          <span className="mx-label">Master</span>
          <input
            type="range"
            min={0}
            max={100}
            value={masterPercent}
            aria-label="Master volume"
            aria-valuetext={`${masterPercent}%`}
            onChange={(e) => engine.setMasterLevel(Number(e.target.value) / 100)}
          />
          <span className="btn mx-mute mx-spacer" aria-hidden="true">
            Mute
          </span>
          <span className="btn mx-solo mx-spacer" aria-hidden="true">
            Solo
          </span>
        </div>
      )}

      {tracks.length > 0 && (
        <ul className="mx-tracks">
          {tracks.map((track) => {
            const s = levelIn(track.id)
            const percent = Math.round(s.volume * 100)
            const isSoloed = soloed.includes(track.id)
            // Silent in the mix: muted, or left out by another track's solo.
            const silent = s.muted || (anySolo && !isSoloed)
            const alone = holds(state, stemKey(track.id)) ? state : null
            const alonePlaying = alone?.phase === 'playing'
            return (
              <li key={track.id} className={silent ? 'mx-track mx-silent' : 'mx-track'}>
                <button
                  type="button"
                  className={alonePlaying ? 'mx-play playing' : 'mx-play'}
                  onClick={() => togglePlayback(engine, alone?.phase ?? null, () => playStem(track))}
                  disabled={alone?.phase === 'loading'}
                  aria-busy={alone?.phase === 'loading' || undefined}
                  aria-label={`${alonePlaying ? 'Pause' : 'Play'} ${track.label}`}
                >
                  <Icon name={alonePlaying ? 'pause' : 'play'} />
                </button>
                <span className="mx-label">{track.label}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={percent}
                  aria-label={`Volume for ${track.label}`}
                  aria-valuetext={`${percent}%`}
                  onChange={(e) => update(track.id, { ...s, volume: Number(e.target.value) / 100 })}
                />
                <button
                  type="button"
                  className="btn mx-mute"
                  aria-pressed={s.muted}
                  aria-label={`Mute ${track.label}`}
                  onClick={() => update(track.id, { ...s, muted: !s.muted })}
                >
                  Mute
                </button>
                <button
                  type="button"
                  className="btn mx-solo"
                  aria-pressed={isSoloed}
                  aria-label={`Solo ${track.label}`}
                  onClick={() => toggleSolo(track.id)}
                >
                  Solo
                </button>
                {isOutline(track.outline) && track.durationMs && longest > 0 ? (
                  <HeldWaveform
                    className="mx-lane"
                    // The lane's width is the track's share of the longest track.
                    style={{ width: `${(track.durationMs / longest) * 100}%` }}
                    outline={track.outline}
                    durationMs={track.durationMs}
                    name={`Position in ${track.label}`}
                    held={ours !== null}
                    onSeek={(ms) => seekTo(ms / 1000)}
                  />
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      <p role="status" className="mx-status">
        {loading ? 'Loading the tracks…' : ''}
      </p>
      {turnedDown !== null && (
        <p className="hint">Turned down {turnedDown.toFixed(1)} dB so the parts don’t clip.</p>
      )}

      {children}
    </section>
  )
}
