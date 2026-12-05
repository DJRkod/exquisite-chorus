// Mixer playback: every track is decoded into one AudioContext and started at
// the same context time, because separate <audio> elements drift. Tracks come
// from loaders that return the audio bytes, so callers choose how to get them
// (a presigned-URL fetch, or File.arrayBuffer() for a local file).
import { audioContextClass } from './playback.ts'

/** Seconds between scheduling and the shared start, so every source makes it. */
export const START_DELAY_S = 0.1

export interface MixTrack {
  id: string
  /** How to name the track if it fails, e.g. "Ada Lovelace's recording from Nov 14". */
  label: string
  /** Returns the track's encoded audio bytes. Called again once if it fails. */
  load: () => Promise<ArrayBuffer>
}

export class TrackLoadError extends Error {
  readonly track: Pick<MixTrack, 'id' | 'label'>

  constructor(track: Pick<MixTrack, 'id' | 'label'>) {
    super(`Couldn't load ${track.label}.`)
    this.track = { id: track.id, label: track.label }
    this.name = 'TrackLoadError'
  }
}

function abortError(): DOMException {
  return new DOMException('Playback was cancelled', 'AbortError')
}

const isAbort = (err: unknown) => (err as { name?: unknown } | null)?.name === 'AbortError'

/** Rejects with an AbortError as soon as `signal` aborts, instead of waiting for `promise`. */
function unlessAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError())
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError())
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

/**
 * Creates an AudioContext (or reuses `existing`) and resumes it. Call this
 * synchronously inside the click that starts playback, before any await, so
 * Safari allows the audio.
 */
export function openAudioContext(existing?: AudioContext): AudioContext {
  const Ctor = audioContextClass()
  if (!existing && !Ctor) throw new Error('This browser cannot play recordings together.')
  const ctx = existing ?? new Ctor!()
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  return ctx
}

async function loadOne(ctx: AudioContext, track: MixTrack, signal: AbortSignal): Promise<AudioBuffer> {
  const once = async () => {
    const data = await unlessAborted(track.load(), signal)
    return unlessAborted(ctx.decodeAudioData(data), signal)
  }
  try {
    try {
      return await once()
    } catch (err) {
      if (signal.aborted) throw err
      return await once()
    }
  } catch (err) {
    throw signal.aborted && isAbort(err) ? err : new TrackLoadError(track)
  }
}

/**
 * Loads and decodes every track. If one fails (after one more try), the rest
 * are abandoned and this rejects with a TrackLoadError naming it. If `signal`
 * aborts, loading and decoding stop and this rejects with an AbortError.
 */
export async function loadTracks(ctx: AudioContext, tracks: MixTrack[], signal?: AbortSignal): Promise<AudioBuffer[]> {
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  if (signal?.aborted) controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    return await Promise.all(tracks.map((track) => loadOne(ctx, track, controller.signal)))
  } catch (err) {
    controller.abort()
    throw signal?.aborted ? abortError() : err
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

export interface PlayingMix {
  /** The shared AudioContext time every source starts at. */
  when: number
  /** Sets a track's volume (0 to 1) live; a muted track stays silent until unmuted. */
  setVolume(index: number, volume: number): void
  /** Silences a track, remembering its volume. */
  mute(index: number): void
  /** Restores a muted track to its last volume. */
  unmute(index: number): void
  stop(): void
}

/**
 * Starts every buffer at the same `ctx.currentTime + START_DELAY_S`. Each track
 * ends on its own; `onEnded` fires once, after the last one has ended.
 */
export function startTracks(ctx: AudioContext, buffers: AudioBuffer[], onEnded?: () => void): PlayingMix {
  const when = ctx.currentTime + START_DELAY_S
  let remaining = buffers.length
  let stopped = false
  const volumes = buffers.map(() => 1)
  const muted = buffers.map(() => false)
  const gains = buffers.map(() => ctx.createGain())
  const apply = (index: number) => {
    const gain = gains[index]
    if (gain) gain.gain.value = muted[index] ? 0 : volumes[index]
  }
  const sources = buffers.map((buffer, index) => {
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(gains[index])
    gains[index].connect(ctx.destination)
    source.onended = () => {
      remaining -= 1
      if (remaining === 0 && !stopped) onEnded?.()
    }
    return source
  })
  for (const source of sources) source.start(when)
  return {
    when,
    setVolume(index, volume) {
      if (index < 0 || index >= buffers.length) return
      volumes[index] = Math.min(1, Math.max(0, volume))
      apply(index)
    },
    mute(index) {
      if (index < 0 || index >= buffers.length) return
      muted[index] = true
      apply(index)
    },
    unmute(index) {
      if (index < 0 || index >= buffers.length) return
      muted[index] = false
      apply(index)
    },
    stop() {
      stopped = true
      for (const source of sources) {
        try {
          source.stop()
        } catch {
          // Already stopped.
        }
      }
    },
  }
}
