// Mixer playback: every track is decoded into one AudioContext and started at
// the same context time, because separate <audio> elements drift. Tracks come
// from loaders that return the audio bytes, so callers choose how to get them
// (a presigned-URL fetch, or File.arrayBuffer() for a local file).
import { abortError, audioContextClass, isAbort, unlessAborted } from './playback.ts'

/** Seconds between scheduling and the shared start, so every source makes it. */
export const START_DELAY_S = 0.1

export interface MixTrack {
  id: string
  /** How to name the track if it fails, e.g. "Ada Lovelace's recording from Nov 14". */
  label: string
  /** Returns the track's encoded audio bytes. Called again once if it fails. */
  load: () => Promise<ArrayBuffer>
  /** The file's loudness outline, for its waveform; absent or null when it has none. */
  outline?: string | null
  /** The file's stored length in ms, which lines its waveform up with the others. */
  durationMs?: number | null
}

/** A loader that asks for a playback URL and fetches the audio bytes from it. */
export function bytesFromUrl(getUrl: () => Promise<string>): () => Promise<ArrayBuffer> {
  return async () => {
    const response = await fetch(await getUrl())
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response.arrayBuffer()
  }
}

export class TrackLoadError extends Error {
  readonly track: Pick<MixTrack, 'id' | 'label'>

  constructor(track: Pick<MixTrack, 'id' | 'label'>) {
    super(`Couldn't load ${track.label}.`)
    this.track = { id: track.id, label: track.label }
    this.name = 'TrackLoadError'
  }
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

const PEAK_BLOCK = 16384

type Samples = Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData'>

/**
 * The loudest absolute sample of the tracks summed channel by channel, each
 * scaled by its level in `levels` (0 to 1, 0 for a muted track; full volume
 * when left out). A mono track counts on every channel, and a shorter track
 * is silence after its end. Above 1 the mix clips.
 */
export function mixPeak(buffers: Samples[], levels?: readonly number[]): number {
  const level = (index: number) => levels?.[index] ?? 1
  const heard = buffers.map((buffer, index) => ({ buffer, level: level(index) })).filter((t) => t.level > 0)
  const channels = Math.max(0, ...heard.map((t) => t.buffer.numberOfChannels))
  const length = Math.max(0, ...heard.map((t) => t.buffer.length))
  // Summed a block at a time, so a long track doesn't need a second full-length copy.
  const sum = new Float32Array(Math.min(length, PEAK_BLOCK))
  let peak = 0
  for (let channel = 0; channel < channels; channel++) {
    const sources = heard
      .filter(({ buffer: b }) => b.numberOfChannels === 1 || channel < b.numberOfChannels)
      .map(({ buffer: b, level }) => ({ data: b.getChannelData(b.numberOfChannels === 1 ? 0 : channel), level }))
    for (let start = 0; start < length; start += PEAK_BLOCK) {
      const end = Math.min(length, start + PEAK_BLOCK)
      sum.fill(0)
      for (const { data, level } of sources) {
        const stop = Math.min(end, data.length)
        for (let i = start; i < stop; i++) sum[i - start] += data[i]! * level
      }
      for (let i = 0; i < end - start; i++) peak = Math.max(peak, Math.abs(sum[i]!))
    }
  }
  return peak
}

/** Leaves this much room under full scale when a mix is turned down. */
const HEADROOM = 0.95

/** One gain for every track that keeps a mix with this peak from clipping; 1 if it doesn't clip. */
export function headroomGain(peak: number): number {
  return peak > 1 ? HEADROOM / peak : 1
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
  /** Replaces the gain applied to every track on top of its own volume. */
  setMasterGain(gain: number): void
  stop(): void
}

/** How long a mix plays: its longest track, in seconds (0 for none). */
export function mixLength(buffers: readonly Pick<AudioBuffer, 'duration'>[]): number {
  return Math.max(0, ...buffers.map((buffer) => buffer.duration))
}

/**
 * Starts every buffer at the same `ctx.currentTime + START_DELAY_S`, `offset`
 * seconds in (0 by default). Each track ends on its own; `onEnded` fires once,
 * after the last one has ended. A track shorter than the offset stays silent,
 * and if every track is, `onEnded` fires straight away (after this returns).
 * `masterGain` scales every track on top of its own volume (see headroomGain).
 * Its sources and gains are disconnected once it is stopped or has ended.
 */
export function startTracks(
  ctx: AudioContext,
  buffers: AudioBuffer[],
  onEnded?: () => void,
  { masterGain: initialMasterGain = 1, offset = 0 }: { masterGain?: number; offset?: number } = {},
): PlayingMix {
  let masterGain = initialMasterGain
  const when = ctx.currentTime + START_DELAY_S
  let stopped = false
  const volumes = buffers.map(() => 1)
  const muted = buffers.map(() => false)
  const gains = buffers.map(() => ctx.createGain())
  const apply = (index: number) => {
    const gain = gains[index]
    if (gain) gain.gain.value = muted[index] ? 0 : volumes[index] * masterGain
  }
  buffers.forEach((_buffer, index) => apply(index))
  const sources: AudioBufferSourceNode[] = []
  buffers.forEach((buffer, index) => {
    gains[index].connect(ctx.destination)
    if (offset > 0 && buffer.duration <= offset) return
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(gains[index])
    sources.push(source)
  })
  let remaining = sources.length
  let released = false
  // Every pause, seek and new play makes a fresh set, so this one lets go of
  // its nodes once it stops or ends rather than staying wired to the output.
  const release = () => {
    if (released) return
    released = true
    for (const node of [...sources, ...gains]) node.disconnect()
  }
  const end = () => {
    release()
    if (!stopped) onEnded?.()
  }
  for (const source of sources) {
    source.onended = () => {
      remaining -= 1
      if (remaining === 0) end()
    }
    source.start(when, offset)
  }
  if (sources.length === 0) queueMicrotask(end)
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
    setMasterGain(gain) {
      masterGain = gain
      buffers.forEach((_buffer, index) => apply(index))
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
      release()
    },
  }
}

/** A track's volume and mute in a mix. */
export interface TrackLevel {
  /** 0 to 1. */
  volume: number
  muted: boolean
}

/** A track's level until it is set: full volume, unmuted. */
export const DEFAULT_LEVEL = { volume: 1, muted: false } as const

/** How loud a track plays at a level: 0 when muted, else its volume. */
export const gainOf = (level: TrackLevel): number => (level.muted ? 0 : level.volume)

/**
 * A track's level as heard: while any track is soloed, every track that
 * isn't plays muted. A soloed track that is muted stays silent.
 */
export function heardLevel(level: TrackLevel, id: string, soloed: readonly string[]): TrackLevel {
  return soloed.length > 0 && !soloed.includes(id) ? { ...level, muted: true } : level
}
