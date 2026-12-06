// The mixer: plays a version together with other tracks, in sync, with a
// volume slider and a mute button per track. Preview only; it saves nothing.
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
}

export interface MixerProps {
  /** Every track that plays when Play is pressed, in order. */
  tracks: MixTrack[]
  /** Runs inside the Play click, before anything plays, so the page can stop its own player. */
  onStart?: () => void
  /** Shown under the tracks: where the tracks come from (checkboxes, a file picker). */
  children?: ReactNode
  ref?: Ref<MixerHandle>
}

type Status = { phase: 'idle' } | { phase: 'loading' } | { phase: 'playing' } | { phase: 'error'; message: string }

interface Setting {
  /** 0 to 1. */
  volume: number
  muted: boolean
}

const DEFAULT: Setting = { volume: 1, muted: false }

function applySetting(mix: PlayingMix, index: number, s: Setting) {
  mix.setVolume(index, s.volume)
  if (s.muted) mix.mute(index)
  else mix.unmute(index)
}

export default function Mixer({ tracks, onStart, children, ref }: MixerProps) {
  const headingId = useId()
  const [status, setStatus] = useState<Status>({ phase: 'idle' })
  // Volume and mute by track id, kept for the visit.
  const [settings, setSettings] = useState<Record<string, Setting>>({})
  const settingsRef = useRef(settings)
  // How far the last loaded set of tracks was turned down, in dB, or null.
  const [turnedDown, setTurnedDown] = useState<number | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const mixRef = useRef<PlayingMix | null>(null)
  const loadCtl = useRef<AbortController | null>(null)

  const halt = useCallback(() => {
    loadCtl.current?.abort()
    loadCtl.current = null
    mixRef.current?.stop()
    mixRef.current = null
  }, [])

  const stop = useCallback(() => {
    halt()
    setStatus({ phase: 'idle' })
  }, [halt])

  useImperativeHandle(ref, () => ({ stop }), [stop])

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

  const setting = (id: string) => settings[id] ?? DEFAULT

  function update(index: number, id: string, next: Setting) {
    const all = { ...settingsRef.current, [id]: next }
    settingsRef.current = all
    setSettings(all)
    if (mixRef.current) applySetting(mixRef.current, index, next)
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
        const gain = headroomGain(mixPeak(buffers))
        setTurnedDown(gain < 1 ? -20 * Math.log10(gain) : null)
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
        list.forEach((track, index) => applySetting(mix, index, settingsRef.current[track.id] ?? DEFAULT))
        mixRef.current = mix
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
            const s = setting(track.id)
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
