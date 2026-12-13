// The mixer: plays a version together with other tracks, in sync, with a
// volume slider and a mute button per track. It saves nothing itself: a page
// can start it from a saved balance and hear about each change, so a version's
// author can save their levels while everyone else adjusts only for themselves.
// Both the project page and the contribute page use this one component and
// feed it their own tracks.
import { useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import {
  headroomGain,
  loadTracks,
  mixPeak,
  openAudioContext,
  startTracks,
  TrackLoadError,
  type MixTrack,
  type PlayingMix,
} from '../recordings/mixer.ts'
import { isAbort } from '../recordings/playback.ts'
import { Icon, SkillIcon } from './Icon.tsx'
import './mixer.css'

export interface MixerHandle {
  /** Stops playback or loading, e.g. because another player on the page started. */
  stop(): void
  /** Starts the tracks as Play mix does; call it inside a click so Safari allows the audio. */
  play(): void
}

/** What the mixer is doing, for a page that shows it on its own Play button. */
export type MixerState = 'idle' | 'loading' | 'playing'

export interface MixerProps {
  /** Every track that plays when Play is pressed, in order. */
  tracks: MixTrack[]
  /** Runs inside the Play click, before anything plays, so the page can stop its own player. */
  onStart?: () => void
  /** Starting volume and mute by track id; a track left out starts at full volume. */
  balance?: Readonly<Record<string, TrackLevel>>
  /** Called with a track's id and its new level whenever the listener changes it. */
  onLevelChange?: (id: string, level: TrackLevel) => void
  /** Called whenever the mixer starts loading, starts playing, or stops. */
  onStateChange?: (state: MixerState) => void
  /** Shown under the tracks: where the tracks come from (checkboxes, a file picker). */
  children?: ReactNode
  ref?: Ref<MixerHandle>
}

type Status = { phase: 'idle' } | { phase: 'loading' } | { phase: 'playing' } | { phase: 'error'; message: string }

export interface TrackLevel {
  /** 0 to 1. */
  volume: number
  muted: boolean
}

const DEFAULT: TrackLevel = { volume: 1, muted: false }

/**
 * How long levels must stay unchanged before the headroom is worked out again,
 * so dragging a slider doesn't re-scan every track on each step.
 */
const SETTLE_MS = 300

function applySetting(mix: PlayingMix, index: number, s: TrackLevel) {
  mix.setVolume(index, s.volume)
  if (s.muted) mix.mute(index)
  else mix.unmute(index)
}

export default function Mixer({ tracks, balance, onLevelChange, onStateChange, onStart, children, ref }: MixerProps) {
  const headingId = useId()
  const [status, setStatus] = useState<Status>({ phase: 'idle' })
  // Volume and mute by track id as the listener changed them, kept for the visit.
  const [settings, setSettings] = useState<Record<string, TrackLevel>>({})
  const settingsRef = useRef(settings)
  // How far the last loaded set of tracks was turned down, in dB, or null.
  const [turnedDown, setTurnedDown] = useState<number | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const mixRef = useRef<PlayingMix | null>(null)
  // The tracks and decoded audio now playing, to work the headroom out again.
  const playingRef = useRef<{ list: MixTrack[]; buffers: AudioBuffer[] } | null>(null)
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loadCtl = useRef<AbortController | null>(null)

  const halt = useCallback(() => {
    loadCtl.current?.abort()
    loadCtl.current = null
    mixRef.current?.stop()
    mixRef.current = null
    playingRef.current = null
    if (settleTimer.current) clearTimeout(settleTimer.current)
    settleTimer.current = null
  }, [])

  const stop = useCallback(() => {
    halt()
    setStatus({ phase: 'idle' })
  }, [halt])

  const reportState = useRef(onStateChange)
  useEffect(() => {
    reportState.current = onStateChange
  })
  const phase = status.phase
  useEffect(() => {
    reportState.current?.(phase === 'error' ? 'idle' : phase)
  }, [phase])

  // Any change to the track list stops playback and forgets the last turn-down.
  const trackKey = tracks.map((t) => t.id).join('\n')
  const [seenKey, setSeenKey] = useState(trackKey)
  if (seenKey !== trackKey) {
    setSeenKey(trackKey)
    setStatus({ phase: 'idle' })
    setTurnedDown(null)
  }
  useEffect(() => halt(), [trackKey, halt])

  useEffect(
    () => () => {
      halt()
      void ctxRef.current?.close().catch(() => {})
    },
    [halt],
  )

  /** A track's level: as the listener left it, else from the saved balance, else full volume. */
  const levelIn = (all: Record<string, TrackLevel>, id: string) => all[id] ?? balance?.[id] ?? DEFAULT

  /** One gain for every track that keeps the mix at its current levels from clipping. */
  function headroomFor(list: MixTrack[], buffers: AudioBuffer[]): number {
    const levels = list.map((track) => {
      const s = levelIn(settingsRef.current, track.id)
      return s.muted ? 0 : s.volume
    })
    return headroomGain(mixPeak(buffers, levels))
  }

  function showTurnDown(gain: number) {
    setTurnedDown(gain < 1 ? -20 * Math.log10(gain) : null)
  }

  function update(index: number, id: string, next: TrackLevel) {
    const all = { ...settingsRef.current, [id]: next }
    settingsRef.current = all
    setSettings(all)
    onLevelChange?.(id, next)
    if (!mixRef.current) return
    applySetting(mixRef.current, index, next)
    if (settleTimer.current) clearTimeout(settleTimer.current)
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null
      const mix = mixRef.current
      const playing = playingRef.current
      if (!mix || !playing) return
      const gain = headroomFor(playing.list, playing.buffers)
      mix.setMasterGain(gain)
      showTurnDown(gain)
    }, SETTLE_MS)
  }

  function play() {
    if (status.phase === 'loading' || status.phase === 'playing' || tracks.length === 0) return
    let ctx: AudioContext
    try {
      // Inside the click, before any await, so Safari allows the audio.
      ctx = openAudioContext(ctxRef.current ?? undefined)
    } catch (err) {
      setStatus({ phase: 'error', message: (err as Error).message })
      return
    }
    ctxRef.current = ctx
    onStart?.()
    halt()
    const list = tracks
    const ctl = new AbortController()
    loadCtl.current = ctl
    setStatus({ phase: 'loading' })
    loadTracks(ctx, list, ctl.signal).then(
      (buffers) => {
        if (ctl.signal.aborted) return
        loadCtl.current = null
        const gain = headroomFor(list, buffers)
        showTurnDown(gain)
        const mix = startTracks(
          ctx,
          buffers,
          () => {
            if (mixRef.current !== mix) return
            mixRef.current = null
            setStatus({ phase: 'idle' })
          },
          { masterGain: gain },
        )
        list.forEach((track, index) => applySetting(mix, index, levelIn(settingsRef.current, track.id)))
        mixRef.current = mix
        playingRef.current = { list, buffers }
        setStatus({ phase: 'playing' })
      },
      (err: unknown) => {
        if (ctl.signal.aborted || isAbort(err)) return
        loadCtl.current = null
        setStatus({
          phase: 'error',
          message: err instanceof TrackLoadError ? err.message : 'Couldn’t play these tracks together.',
        })
      },
    )
  }

  useImperativeHandle(ref, () => ({ stop, play }))

  const playing = status.phase === 'playing'
  const loading = status.phase === 'loading'

  return (
    <section className="mixer" aria-labelledby={headingId}>
      <div className="mx-head">
        <h2 id={headingId}>
          <SkillIcon skill="Mixing" /> Mixer
        </h2>
        <button
          type="button"
          className="btn primary"
          onClick={playing ? stop : play}
          disabled={loading || tracks.length === 0}
          aria-busy={loading || undefined}
        >
          <Icon name={playing ? 'pause' : 'play'} />
          {playing ? 'Stop mix' : 'Play mix'}
        </button>
      </div>

      {tracks.length > 0 && (
        <ul className="mx-tracks">
          {tracks.map((track, index) => {
            const s = levelIn(settings, track.id)
            const percent = Math.round(s.volume * 100)
            return (
              <li key={track.id} className="mx-track">
                <span className="mx-label">{track.label}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={percent}
                  aria-label={`Volume for ${track.label}`}
                  aria-valuetext={`${percent}%`}
                  onChange={(e) => update(index, track.id, { ...s, volume: Number(e.target.value) / 100 })}
                />
                <button
                  type="button"
                  className="btn mx-mute"
                  aria-pressed={s.muted}
                  aria-label={`Mute ${track.label}`}
                  onClick={() => update(index, track.id, { ...s, muted: !s.muted })}
                >
                  Mute
                </button>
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
      {status.phase === 'error' && (
        <p className="form-error" role="alert">
          {status.message}
        </p>
      )}

      {children}
    </section>
  )
}
