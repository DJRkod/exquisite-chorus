// Playback. Presigned GET URLs are fetched at play time and refreshed once on
// failure. One track plays through <audio>.

/** The browser's AudioContext constructor (webkit-prefixed on older Safari), if any. */
export function audioContextClass(): typeof AudioContext | undefined {
  return (
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  )
}

type Playable = Pick<HTMLAudioElement, 'play' | 'addEventListener' | 'removeEventListener'> & { src: string }

export function abortError(): DOMException {
  return new DOMException('Playback was cancelled', 'AbortError')
}

export const isAbort = (err: unknown) => (err as { name?: unknown } | null)?.name === 'AbortError'

/** Rejects with an AbortError as soon as `signal` aborts, instead of waiting for `promise`. */
export function unlessAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(abortError())
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError())
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

/**
 * Plays once: resolves when playback starts, rejects on a media error, a
 * refused play(), or an abort (without touching the element if already aborted).
 */
function attempt(audio: Playable, url: string, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError())
      return
    }
    const settle = (fn: () => void) => {
      audio.removeEventListener('error', onError)
      signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const onError = () => settle(() => reject(new Error('The recording could not be loaded')))
    const onAbort = () => settle(() => reject(abortError()))
    audio.addEventListener('error', onError)
    signal?.addEventListener('abort', onAbort, { once: true })
    audio.src = url
    Promise.resolve(audio.play()).then(
      () => settle(resolve),
      (err: unknown) => settle(() => reject(err)),
    )
  })
}

/** A 1-sample silent WAV as a blob: URL (the CSP allows blob:, not data:). */
function silentWavUrl(): string {
  const bytes = new Uint8Array(46)
  const view = new DataView(bytes.buffer)
  const ascii = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  ascii(0, 'RIFF')
  view.setUint32(4, 38, true)
  ascii(8, 'WAVEfmt ')
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, 8000, true) // sample rate
  view.setUint32(28, 16000, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  ascii(36, 'data')
  view.setUint32(40, 2, true) // one 16-bit sample of silence follows
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
}

const unlocked = new WeakSet<object>()
/** Each element's silent unlock clip source, as the element reports it. */
const unlockSrc = new WeakMap<object, string>()

/**
 * Whether `audio` is still on its silent unlock clip, whose 'ended' event
 * says nothing about the recording that is about to play.
 */
export function isUnlockClip(audio: Pick<HTMLAudioElement, 'src'>): boolean {
  const src = unlockSrc.get(audio)
  return src !== undefined && audio.src === src
}

/**
 * Safari only lets an element play from inside the click that asked for it,
 * and playTrack awaits a playback URL first. Playing a silent clip
 * synchronously within the gesture unlocks the element for the real play()
 * that follows the await. Call this before any await in a click handler.
 */
export function unlockForGesture(audio: Playable): void {
  if (unlocked.has(audio) || typeof URL.createObjectURL !== 'function') return
  unlocked.add(audio)
  const url = silentWavUrl()
  audio.src = url
  unlockSrc.set(audio, audio.src)
  Promise.resolve(audio.play())
    .catch(() => {})
    .finally(() => URL.revokeObjectURL(url))
}

/**
 * Plays one recording through `audio`. A media error (an expired or refused
 * URL) gets exactly one fresh URL and another try; autoplay refusals and
 * aborts do not. Once `signal` aborts, it rejects with an AbortError and
 * leaves the element alone. Call it directly from the click handler so the
 * Safari unlock runs within the user gesture.
 */
export async function playTrack(
  audio: Playable,
  fetchUrl: () => Promise<string>,
  signal?: AbortSignal,
): Promise<void> {
  unlockForGesture(audio)
  try {
    await attempt(audio, await unlessAborted(fetchUrl(), signal), signal)
  } catch (err) {
    const name = (err as { name?: unknown } | null)?.name
    if (name === 'NotAllowedError' || isAbort(err) || signal?.aborted) throw err
    await attempt(audio, await unlessAborted(fetchUrl(), signal), signal)
  }
}
