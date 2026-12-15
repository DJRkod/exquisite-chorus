// The one player: everything the app plays goes through here, one item at a
// time, and keeps playing while the listener moves between pages. A single
// file streams through one shared <audio> element (playTrack); a mix is
// decoded into one AudioContext and its tracks start together (loadTracks,
// startTracks). Pausing or seeking a mix stops every source and starts them
// all again from the new position. Every command runs synchronously up to its
// first await, so calling it from a click lets Safari start the audio.
// Pages read the state through PlayerProvider; nothing here knows React.
import { errorMessage } from '../auth/errorMessage.ts'
import {
  DEFAULT_LEVEL,
  headroomGain,
  heardLevel,
  loadTracks,
  mixLength,
  mixPeak,
  openAudioContext,
  startTracks,
  TrackLoadError,
  type MixTrack,
  type PlayingMix,
  type TrackLevel,
} from '../recordings/mixer.ts'
import { isAbort, isUnlockClip, playTrack } from '../recordings/playback.ts'

/** How the bar shows what plays, and where it links back to. */
export interface PlayerDetails {
  /** The project's title, or the recording's name. */
  title: string
  /** What the play controls are named after, e.g. "Dm87 v4". */
  name: string
  /** What plays, e.g. "v4 · stems · RAB". */
  detail: string
  /** Where the title links back to. */
  href: string
  /** The project's tempo, which the page pulses to while it plays; none for a recording. */
  bpm?: number | null
}

export type PlayerPhase = 'loading' | 'playing' | 'paused' | 'error'

/** What a waveform needs of one file that plays: its outline and stored length. */
export interface OutlinePart {
  outline: string | null
  durationMs: number | null
}

/** What the player holds. Its position is read on demand (PlayerEngine.position). */
export interface PlayerState {
  /** Names what plays, e.g. "version:<projectId>:4:stems" or "recording:<id>". */
  key: string
  details: PlayerDetails
  kind: 'file' | 'mix'
  /** A mix's track ids, in order; empty for a file. */
  trackIds: readonly string[]
  /** Each track's outline and length, in track order; a file's one. */
  parts: readonly OutlinePart[]
  phase: PlayerPhase
  /** Seconds, or null while unknown. */
  length: number | null
  /** What went wrong, in the error phase. */
  error: string | null
  /** A mix's levels by track id, as last set. */
  levels: Readonly<Record<string, TrackLevel>>
  /** A mix's soloed track ids: while any is soloed, only those play. Never part of a balance. */
  soloed: readonly string[]
  /** How far a mix is turned down so it doesn't clip, in dB, or null. */
  turnedDown: number | null
}

export interface FileRequest {
  key: string
  details: PlayerDetails
  /** Fetches a fresh playback URL; called again on Retry. */
  url: () => Promise<string>
  /** The recording's stored length, for media that reports none. */
  durationMs?: number | null
  /** The recording's loudness outline, for the bar's waveform. */
  outline?: string | null
  /** Seconds in to start from, e.g. where a waveform was clicked. */
  at?: number
}

export interface MixRequest {
  key: string
  details: PlayerDetails
  tracks: readonly MixTrack[]
  /** Every track's starting level by id; a track left out plays at full volume. */
  levels: Readonly<Record<string, TrackLevel>>
  /** The track ids soloed from the start; none when left out. */
  soloed?: readonly string[]
  /** Seconds in to start from, e.g. where a waveform was clicked. */
  at?: number
}

export interface PlayerEngine {
  subscribe(listener: () => void): () => void
  getSnapshot(): PlayerState | null
  /** Seconds into what plays. */
  position(): number
  /** Gives the engine the element single files play through; returns a detach function. */
  attachAudio(audio: HTMLAudioElement): () => void
  playFile(request: FileRequest): void
  playMix(request: MixRequest): void
  /** Safe to call at any time, e.g. before recording from the microphone. */
  pause(): void
  resume(): void
  seek(seconds: number): void
  /** Changes one track of the mix live and keeps it for later restarts. */
  setLevel(trackId: string, level: TrackLevel): void
  /** Solos one track of the mix on or off, live, and keeps it for later restarts. */
  setSolo(trackId: string, soloed: boolean): void
  /** The listener's own volume, 0 to 1, for everything that plays; never part of a saved balance. */
  masterLevel(): number
  /** Changes the listener's volume live, for a mix and a file alike, and keeps it for the visit. */
  setMasterLevel(level: number): void
  /** Plays the last request again, with a fresh URL, from where a file stopped. */
  retry(): void
  /** Stops playback, empties the player and frees the decoded audio. */
  close(): void
  /** Closes the player and its AudioContext; the next play makes a new one. */
  release(): void
}

/** Whether the player holds `key`, and for a mix, exactly these tracks in this order. */
export function holds(state: PlayerState | null, key: string, trackIds?: readonly string[]): state is PlayerState {
  if (state?.key !== key) return false
  if (!trackIds) return true
  return state.trackIds.length === trackIds.length && state.trackIds.every((id, i) => id === trackIds[i])
}

/** How long a resume waits for a suspended context to run before landing paused, in ms. */
export const RESUME_WAIT_MS = 2000

/** How long levels must stay unchanged before the headroom is worked out again. */
const SETTLE_MS = 300

function applyLevel(mix: PlayingMix, index: number, level: TrackLevel) {
  mix.setVolume(index, level.volume)
  if (level.muted) mix.mute(index)
  else mix.unmute(index)
}

const outlinePart = (item: { outline?: string | null; durationMs?: number | null }): OutlinePart => ({
  outline: item.outline ?? null,
  durationMs: item.durationMs ?? null,
})

const turnDown = (gain: number) => (gain < 1 ? -20 * Math.log10(gain) : null)

type Request = ({ kind: 'file' } & FileRequest) | ({ kind: 'mix' } & MixRequest)

export function createPlayerEngine(): PlayerEngine {
  let state: PlayerState | null = null
  const listeners = new Set<() => void>()
  let audio: HTMLAudioElement | null = null
  let ctx: AudioContext | null = null
  let request: Request | null = null
  // The load in flight; aborting it makes its result change nothing.
  let loading: AbortController | null = null
  // Pause was asked for while loading: land paused instead of playing.
  let holdPaused = false
  // A paused mix waiting for its context to run again; aborting it keeps it paused.
  let resuming: AbortController | null = null
  // Where a retried file carries on from.
  let fileAt = 0
  // The mix: its tracks, their decoded audio, the sources now playing, and
  // where they started from.
  let tracks: readonly MixTrack[] = []
  let buffers: AudioBuffer[] | null = null
  let mix: PlayingMix | null = null
  let offset = 0
  // The headroom: how far the mix is turned down so it doesn't clip.
  let masterGain = 1
  // The listener's own volume, on top of the headroom and of a file alike.
  let listenerLevel = 1
  let settleTimer: ReturnType<typeof setTimeout> | null = null

  function set(next: PlayerState | null) {
    state = next
    for (const listener of listeners) listener()
  }

  function patch(change: Partial<PlayerState>) {
    if (state) set({ ...state, ...change })
  }

  function stopSources() {
    mix?.stop()
    mix = null
  }

  /** Stops whatever plays or loads, and drops the decoded audio. */
  function halt() {
    loading?.abort()
    loading = null
    endResume()
    holdPaused = false
    stopSources()
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = null
    buffers = null
    offset = 0
    audio?.pause()
  }

  function fail(err: unknown) {
    if (!state) return
    const message = err instanceof TrackLoadError ? err.message : errorMessage(err, `Couldn’t play ${state.details.name}.`)
    patch({ phase: 'error', error: message })
  }

  function begin(next: Request) {
    request = next
    const parts = next.kind === 'mix' ? next.tracks.map(outlinePart) : [outlinePart(next)]
    const empty = { levels: {}, soloed: [], trackIds: [] }
    set({ ...empty, parts, key: next.key, details: next.details, kind: next.kind, phase: 'loading', length: null, error: null, turnedDown: null })
  }

  function fileLength(): number | null {
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) return audio.duration
    const ms = request?.kind === 'file' ? request.durationMs : null
    return ms ? ms / 1000 : null
  }

  function startFile(next: FileRequest, at: number) {
    const el = audio
    if (!el) return
    halt()
    begin({ kind: 'file', ...next })
    fileAt = at
    const ctl = new AbortController()
    loading = ctl
    // Straight from the caller's click, so Safari lets the element play.
    playTrack(el, next.url, ctl.signal).then(
      () => {
        if (ctl.signal.aborted) return
        loading = null
        if (at > 0) el.currentTime = at
        const hold = holdPaused
        holdPaused = false
        if (hold) el.pause()
        patch({ phase: hold ? 'paused' : 'playing', length: fileLength() })
      },
      (err: unknown) => {
        if (ctl.signal.aborted || isAbort(err)) return
        loading = null
        fail(err)
      },
    )
  }

  /** A track's level as set, without its solo. */
  function levelOf(id: string): TrackLevel {
    return state?.levels[id] ?? DEFAULT_LEVEL
  }

  /** A track's level as it plays, with the solos applied. */
  function heard(id: string): TrackLevel {
    return heardLevel(levelOf(id), id, state?.soloed ?? [])
  }

  /** One gain for every track that keeps the mix at its current levels from clipping. */
  function headroom(decoded: AudioBuffer[]): number {
    const levels = tracks.map((track) => {
      const level = heard(track.id)
      return level.muted ? 0 : level.volume
    })
    return headroomGain(mixPeak(decoded, levels))
  }

  /** Starts every track `at` seconds in, replacing the sources playing now. */
  function startMixAt(at: number) {
    if (!ctx || !buffers) return
    stopSources()
    offset = at
    const started = startTracks(
      ctx,
      buffers,
      () => {
        // A source set already replaced (by a pause, seek or new play) says nothing.
        if (mix !== started) return
        mix = null
        offset = 0
        patch({ phase: 'paused' })
      },
      { masterGain: masterGain * listenerLevel, offset: at },
    )
    mix = started
    tracks.forEach((track, index) => applyLevel(started, index, heard(track.id)))
  }

  /** Works the headroom out again once the levels have stopped changing for a moment. */
  function settle() {
    if (!buffers) return
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = setTimeout(() => {
      settleTimer = null
      if (!buffers) return
      masterGain = headroom(buffers)
      mix?.setMasterGain(masterGain * listenerLevel)
      patch({ turnedDown: turnDown(masterGain) })
    }, SETTLE_MS)
  }

  /** Stops waiting for a resume: its result, and its timer, then change nothing. */
  function endResume() {
    resuming?.abort()
    resuming = null
  }

  /** Starts the mix once a resumed context runs, or lands it paused if the context still doesn't. */
  function resumed(ctl: AbortController, context: AudioContext) {
    if (ctl.signal.aborted) return
    endResume()
    const running = context === ctx && context.state === 'running'
    if (running) startMixAt(offset)
    patch({ phase: running ? 'playing' : 'paused' })
  }

  /** An interruption the engine didn't ask for (iOS suspends the context) shows as paused. */
  function watch(context: AudioContext) {
    context.onstatechange = () => {
      if (context !== ctx || context.state === 'running' || state?.kind !== 'mix' || state.phase !== 'playing') return
      offset = engine.position()
      stopSources()
      patch({ phase: 'paused' })
    }
  }

  /** Opens the shared audio context, or resumes it, watching a new one for interruptions. */
  function adoptContext(): AudioContext {
    const context = openAudioContext(ctx ?? undefined)
    if (context !== ctx) watch(context)
    ctx = context
    return context
  }

  function startMix(next: MixRequest) {
    let context: AudioContext
    try {
      // Inside the click, before any await, so Safari allows the audio.
      context = adoptContext()
    } catch (err) {
      halt()
      begin({ kind: 'mix', ...next })
      patch({ phase: 'error', error: (err as Error).message })
      return
    }
    halt()
    begin({ kind: 'mix', ...next })
    // Where it will start, so a playhead reads it while the tracks load.
    offset = next.at ?? 0
    tracks = next.tracks
    patch({ trackIds: tracks.map((track) => track.id), levels: { ...next.levels }, soloed: [...(next.soloed ?? [])] })
    const ctl = new AbortController()
    loading = ctl
    loadTracks(context, [...tracks], ctl.signal).then(
      (decoded) => {
        if (ctl.signal.aborted) return
        loading = null
        buffers = decoded
        masterGain = headroom(decoded)
        const hold = holdPaused
        holdPaused = false
        if (!hold) startMixAt(offset)
        patch({ phase: hold ? 'paused' : 'playing', length: mixLength(decoded), turnedDown: turnDown(masterGain) })
      },
      (err: unknown) => {
        if (ctl.signal.aborted || isAbort(err)) return
        loading = null
        fail(err)
      },
    )
  }

  const engine: PlayerEngine = {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    getSnapshot: () => state,

    position() {
      if (!state) return 0
      let at: number
      // A loading file reads where it will start; its element still holds the last one.
      if (state.kind === 'file') at = state.phase === 'loading' ? fileAt : (audio?.currentTime ?? 0)
      else if (mix && ctx) at = offset + Math.max(0, ctx.currentTime - mix.when)
      else at = offset
      return state.length !== null ? Math.min(at, state.length) : at
    },

    attachAudio(el) {
      audio = el
      el.volume = listenerLevel
      const onEnded = () => {
        // The Safari unlock's silent clip ends too; that is not the recording.
        if (isUnlockClip(el) || state?.kind !== 'file' || state.phase !== 'playing') return
        el.currentTime = 0
        patch({ phase: 'paused' })
      }
      const onError = () => {
        // While loading, playTrack handles errors itself (and retries once).
        if (loading || state?.kind !== 'file' || (state.phase !== 'playing' && state.phase !== 'paused')) return
        fileAt = el.currentTime
        fail(new Error('media error'))
      }
      const onDuration = () => {
        if (!loading && state?.kind === 'file') patch({ length: fileLength() })
      }
      el.addEventListener('ended', onEnded)
      el.addEventListener('error', onError)
      el.addEventListener('durationchange', onDuration)
      return () => {
        el.removeEventListener('ended', onEnded)
        el.removeEventListener('error', onError)
        el.removeEventListener('durationchange', onDuration)
        if (audio === el) audio = null
      }
    },

    playFile: (next) => startFile(next, next.at ?? 0),

    playMix: startMix,

    pause() {
      if (!state) return
      if (resuming) {
        // Stays paused where it was; the context may still start later, silently.
        endResume()
        patch({ phase: 'paused' })
        return
      }
      if (state.phase === 'loading') {
        holdPaused = true
        return
      }
      if (state.phase !== 'playing') return
      if (state.kind === 'file') audio?.pause()
      else {
        offset = engine.position()
        stopSources()
      }
      patch({ phase: 'paused' })
    },

    resume() {
      if (state?.phase !== 'paused') return
      if (state.kind === 'mix') {
        const context = ctx
        if (!context || context.state === 'running') {
          startMixAt(offset)
          patch({ phase: 'playing' })
          return
        }
        // iOS can leave the context suspended after resume(), so the mix
        // waits for it to run before it starts and says it plays.
        const ctl = new AbortController()
        resuming = ctl
        patch({ phase: 'loading' })
        const done = () => resumed(ctl, context)
        // iOS can also leave the promise pending; don't wait on it for ever.
        const timer = setTimeout(done, RESUME_WAIT_MS)
        ctl.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
        context.resume().then(done, done)
        return
      }
      const el = audio
      if (!el) return
      const key = state.key
      patch({ phase: 'playing' })
      Promise.resolve(el.play()).catch((err: unknown) => {
        if (state?.key !== key || state.phase !== 'playing' || isAbort(err)) return
        fileAt = el.currentTime
        fail(err)
      })
    },

    seek(seconds) {
      if (state?.phase !== 'playing' && state?.phase !== 'paused') return
      const at = Math.min(Math.max(0, seconds), state.length ?? Number.POSITIVE_INFINITY)
      if (state.kind === 'file') {
        if (audio) audio.currentTime = at
      } else if (state.phase === 'playing') startMixAt(at)
      else offset = at
      // A new snapshot, so every view reads the new position at once.
      patch({})
    },

    setLevel(trackId, level) {
      if (state?.kind !== 'mix') return
      patch({ levels: { ...state.levels, [trackId]: level } })
      const index = tracks.findIndex((track) => track.id === trackId)
      if (mix && index >= 0) applyLevel(mix, index, heard(trackId))
      settle()
    },

    setSolo(trackId, on) {
      if (state?.kind !== 'mix') return
      const others = state.soloed.filter((id) => id !== trackId)
      patch({ soloed: on ? [...others, trackId] : others })
      // A solo changes what every other track plays at.
      const playing = mix
      if (playing) tracks.forEach((track, index) => applyLevel(playing, index, heard(track.id)))
      settle()
    },

    masterLevel: () => listenerLevel,

    setMasterLevel(level) {
      if (Number.isNaN(level)) return
      const next = Math.min(1, Math.max(0, level))
      if (next === listenerLevel) return
      listenerLevel = next
      // iOS Safari ignores an element's volume, so there it reaches mixes only.
      if (audio) audio.volume = next
      mix?.setMasterGain(masterGain * next)
      for (const listener of listeners) listener()
    },

    retry() {
      if (!request) return
      if (request.kind === 'file') startFile(request, fileAt)
      // With the levels set since, which the mixer shows.
      else startMix({ ...request, levels: state?.levels ?? request.levels, soloed: state?.soloed ?? request.soloed })
    },

    close() {
      halt()
      request = null
      tracks = []
      if (audio?.getAttribute('src')) {
        // Stops the download too.
        audio.removeAttribute('src')
        audio.load()
      }
      set(null)
    },

    release() {
      engine.close()
      void ctx?.close().catch(() => {})
      ctx = null
    },
  }
  return engine
}
