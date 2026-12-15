import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client.ts'
import { START_DELAY_S, type MixTrack } from '../recordings/mixer.ts'
import { FakeAudioContext, fakeBuffer, installMedia } from '../test/fakeMedia.ts'
import { formatClock } from './clock.ts'
import { createPlayerEngine, RESUME_WAIT_MS, type PlayerDetails, type PlayerEngine } from './engine.ts'

/** A media element whose play, pause and time the test controls. */
class FakeAudio extends EventTarget {
  src = ''
  currentTime = 0
  duration = Number.NaN
  volume = 1
  play = vi.fn(async () => {})
  pause = vi.fn()
  load = vi.fn()
  getAttribute(name: string) {
    return name === 'src' && this.src ? this.src : null
  }
  removeAttribute(name: string) {
    if (name === 'src') this.src = ''
  }
}

const DETAILS: PlayerDetails = { title: 'Dm87', name: 'Dm87 v4', detail: 'v4 · stems · RAB', href: '/projects/p1?v=4' }
const MIX_DETAILS = DETAILS
const FILE_DETAILS: PlayerDetails = { title: 'Dm87', name: 'Dm87 v2', detail: 'v2 · finished mix · RAB', href: '/projects/p1?v=2' }

const bytes = async () => new ArrayBuffer(8)
const BASS: MixTrack = { id: 'bass', label: 'Bass · RAB', load: bytes }
const KEYS: MixTrack = { id: 'keys', label: 'Keys · RAB', load: bytes }

/** Lets every pending promise settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('player engine', () => {
  let media: ReturnType<typeof installMedia>
  let audio: FakeAudio
  let engine: PlayerEngine
  const ctx = () => FakeAudioContext.instances.at(-1)!
  const state = () => engine.getSnapshot()

  beforeEach(() => {
    media = installMedia()
    audio = new FakeAudio()
    engine = createPlayerEngine()
    engine.attachAudio(audio as unknown as HTMLAudioElement)
  })
  afterEach(() => {
    engine.release()
    media.restore()
  })

  function playMix(tracks: MixTrack[] = [BASS, KEYS], key = 'version:p1:4:stems', levels = {}) {
    engine.playMix({ key, details: MIX_DETAILS, tracks, levels })
    decodeAs()
  }

  function playFile(url: () => Promise<string> = async () => 'https://s3/v2.flac', key = 'version:p1:2:mix', durationMs?: number) {
    engine.playFile({ key, details: FILE_DETAILS, url, durationMs })
  }

  /** Decodes the next tracks with these lengths, in order, then two minutes each. */
  function decodeAs(...durations: number[]) {
    ctx().decodeAudioData.mockImplementation(async () => fakeBuffer([[FakeAudioContext.sample]], durations.shift() ?? 120))
  }

  it('is empty until something plays, and tells subscribers about each change', async () => {
    expect(state()).toBeNull()
    const seen = vi.fn()
    engine.subscribe(seen)
    playFile()
    expect(state()).toMatchObject({ key: 'version:p1:2:mix', kind: 'file', phase: 'loading', details: FILE_DETAILS })
    await settle()
    expect(state()?.phase).toBe('playing')
    expect(seen).toHaveBeenCalled()
  })

  describe('a mix', () => {
    it('loads, then starts every source at the same time, and takes the longest track as its length', async () => {
      playMix()
      decodeAs(60, 111)
      expect(state()).toMatchObject({ phase: 'loading', kind: 'mix', trackIds: ['bass', 'keys'] })
      await settle()
      expect(state()).toMatchObject({ phase: 'playing', length: 111 })
      const starts = ctx().sources.map((s) => s.start.mock.calls[0])
      expect(starts).toEqual([
        [5 + START_DELAY_S, 0],
        [5 + START_DELAY_S, 0],
      ])
    })

    it('pauses at the position reached and resumes from it', async () => {
      playMix()
      await settle()
      ctx().currentTime = 5 + START_DELAY_S + 44
      engine.pause()
      expect(state()?.phase).toBe('paused')
      expect(engine.position()).toBeCloseTo(44)
      for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()

      ctx().currentTime = 100
      engine.resume()
      expect(state()?.phase).toBe('playing')
      expect(ctx().sources).toHaveLength(4)
      expect(ctx().sources.slice(2).map((s) => s.start.mock.calls[0])).toEqual([
        [100 + START_DELAY_S, 44],
        [100 + START_DELAY_S, 44],
      ])
      expect(engine.position()).toBeCloseTo(44)
    })

    it('keeps only the playing set of nodes connected through many pauses, resumes and seeks', async () => {
      playMix()
      await settle()
      for (let i = 0; i < 20; i++) {
        engine.pause()
        engine.resume()
        await settle()
        engine.seek(i)
      }
      // Two tracks: one source and one gain each.
      expect(ctx().sources.length).toBeGreaterThan(40)
      expect(ctx().connectedNodes).toBe(4)
      engine.close()
      expect(ctx().connectedNodes).toBe(0)
    })

    it('reads position 0 before the shared start', async () => {
      playMix()
      await settle()
      expect(engine.position()).toBe(0)
    })

    it('seeks a playing mix by restarting every source, and a paused one without starting any', async () => {
      playMix()
      await settle()
      engine.seek(60)
      expect(ctx().sources.slice(0, 2).every((s) => s.stop.mock.calls.length === 1)).toBe(true)
      expect(ctx().sources.slice(2).map((s) => s.start.mock.calls[0][1])).toEqual([60, 60])

      engine.pause()
      engine.seek(20)
      expect(ctx().sources).toHaveLength(4)
      expect(engine.position()).toBe(20)
      expect(state()?.phase).toBe('paused')
    })

    it('changes a level at once, works out the headroom after it settles, and keeps it after pause and resume', async () => {
      FakeAudioContext.sample = 0.8
      playMix()
      await settle()
      // Two tracks at 0.8 clip together: turned down to 0.95 / 1.6.
      expect(ctx().gains.map((g) => g.gain.value)[1]).toBeCloseTo(0.95 / 1.6)
      expect(state()?.turnedDown).toBeCloseTo(4.5, 1)

      vi.useFakeTimers()
      engine.setLevel('keys', { volume: 1, muted: true })
      expect(ctx().gains[1].gain.value).toBe(0)
      expect(state()?.levels).toEqual({ keys: { volume: 1, muted: true } })
      vi.advanceTimersByTime(300)
      expect(ctx().gains[0].gain.value).toBe(1)
      expect(state()?.turnedDown).toBeNull()
      vi.useRealTimers()

      engine.pause()
      engine.resume()
      expect(ctx().gains.slice(2).map((g) => g.gain.value)).toEqual([1, 0])
    })

    it('starts at the levels it was given', async () => {
      playMix([BASS, KEYS], 'version:p1:4:stems', { bass: { volume: 0.4, muted: false } })
      await settle()
      expect(ctx().gains.map((g) => g.gain.value)).toEqual([0.4, 1])
    })

    it('names a track that fails to load, and Retry loads it again and plays', async () => {
      let fail = true
      const flaky: MixTrack = {
        ...KEYS,
        load: async () => {
          if (fail) throw new Error('HTTP 403')
          return new ArrayBuffer(8)
        },
      }
      playMix([BASS, flaky])
      await settle()
      expect(state()).toMatchObject({ phase: 'error', error: `Couldn't load ${KEYS.label}.` })

      fail = false
      engine.retry()
      expect(state()?.phase).toBe('loading')
      await settle()
      expect(state()?.phase).toBe('playing')
    })

    it('keeps the levels set after a failed load when Retry plays the mix', async () => {
      let fail = true
      const flaky: MixTrack = {
        ...KEYS,
        load: async () => {
          if (fail) throw new Error('HTTP 403')
          return new ArrayBuffer(8)
        },
      }
      playMix([BASS, flaky])
      await settle()
      expect(state()?.phase).toBe('error')
      engine.setLevel('bass', { volume: 0.3, muted: false })

      fail = false
      engine.retry()
      await settle()
      expect(state()?.phase).toBe('playing')
      expect(ctx().gains.map((g) => g.gain.value)).toEqual([0.3, 1])
    })

    it('lands paused at the start when the last source ends, and ignores sources it replaced', async () => {
      playMix()
      await settle()
      const first = ctx().sources.slice(0, 2)
      engine.seek(30)
      for (const source of first) source.onended?.()
      expect(state()?.phase).toBe('playing')

      for (const source of ctx().sources.slice(2)) source.onended?.()
      expect(state()?.phase).toBe('paused')
      expect(engine.position()).toBe(0)
    })

    it('shows paused when the browser suspends the context, and Play resumes it from the position', async () => {
      playMix()
      await settle()
      const context = ctx() as FakeAudioContext & { onstatechange: (() => void) | null }
      context.currentTime = 5 + START_DELAY_S + 12
      context.state = 'interrupted'
      context.onstatechange?.()
      expect(state()?.phase).toBe('paused')
      expect(engine.position()).toBeCloseTo(12)

      context.resume.mockClear()
      const started = ctx().sources.length
      engine.resume()
      expect(context.resume).toHaveBeenCalled()
      // Nothing starts, and nothing says Pause, until the context runs again.
      expect(state()?.phase).toBe('loading')
      expect(ctx().sources).toHaveLength(started)
      await settle()
      expect(state()?.phase).toBe('playing')
      expect(ctx().sources.at(-1)!.start.mock.calls[0][1]).toBeCloseTo(12)
    })

    describe('resuming a context the browser suspended', () => {
      /** A mix playing 12 s in when iOS suspends its context. */
      async function interrupted() {
        playMix()
        await settle()
        const context = ctx() as FakeAudioContext & { onstatechange: (() => void) | null }
        context.currentTime = 5 + START_DELAY_S + 12
        context.state = 'interrupted'
        context.onstatechange?.()
        return { context, started: context.sources.length }
      }

      it('lands paused at the same position when the context stays suspended', async () => {
        const { context, started } = await interrupted()
        context.resume.mockImplementationOnce(async () => {})
        engine.resume()
        await settle()
        expect(state()?.phase).toBe('paused')
        expect(context.sources).toHaveLength(started)
        expect(engine.position()).toBeCloseTo(12)
      })

      it('lands paused when the resume is refused', async () => {
        const { context, started } = await interrupted()
        context.resume.mockImplementationOnce(async () => {
          throw new Error('not allowed')
        })
        engine.resume()
        await settle()
        expect(state()?.phase).toBe('paused')
        expect(context.sources).toHaveLength(started)
      })

      it('lands paused when the resume never settles', async () => {
        const { context, started } = await interrupted()
        vi.useFakeTimers()
        try {
          context.resume.mockImplementationOnce(() => new Promise<void>(() => {}))
          engine.resume()
          expect(state()?.phase).toBe('loading')
          vi.advanceTimersByTime(RESUME_WAIT_MS)
          expect(state()?.phase).toBe('paused')
          expect(context.sources).toHaveLength(started)
          expect(engine.position()).toBeCloseTo(12)
        } finally {
          vi.useRealTimers()
        }
      })

      it('lands paused at once when paused during the wait, and the late resume changes nothing', async () => {
        const { context, started } = await interrupted()
        let run: () => void = () => {}
        context.resume.mockImplementationOnce(() => new Promise<void>((resolve) => (run = () => {
          context.state = 'running'
          resolve()
        })))
        engine.resume()
        engine.pause()
        expect(state()?.phase).toBe('paused')
        run()
        await settle()
        expect(state()?.phase).toBe('paused')
        expect(context.sources).toHaveLength(started)
      })

      it('lets a new play during the wait take over, and the late resume changes nothing', async () => {
        const { context } = await interrupted()
        let run: () => void = () => {}
        context.resume.mockImplementationOnce(() => new Promise<void>((resolve) => (run = () => {
          context.state = 'running'
          resolve()
        })))
        engine.resume()
        playFile()
        await settle()
        expect(state()).toMatchObject({ kind: 'file', phase: 'playing' })
        const sources = context.sources.length
        run()
        await settle()
        expect(state()).toMatchObject({ kind: 'file', phase: 'playing' })
        expect(context.sources).toHaveLength(sources)
      })

      it('leaves nothing playing when closed during the wait', async () => {
        const { context, started } = await interrupted()
        let run: () => void = () => {}
        context.resume.mockImplementationOnce(() => new Promise<void>((resolve) => (run = () => {
          context.state = 'running'
          resolve()
        })))
        engine.resume()
        engine.close()
        run()
        await settle()
        expect(state()).toBeNull()
        expect(context.sources).toHaveLength(started)
      })
    })
  })

  describe('a file', () => {
    it('plays through the shared element and takes its length from the media', async () => {
      audio.duration = 111
      playFile()
      await settle()
      expect(audio.src).toBe('https://s3/v2.flac')
      expect(state()).toMatchObject({ phase: 'playing', length: 111 })
    })

    it('takes the length it was given when the media reports none, and has none without either', async () => {
      audio.duration = Number.POSITIVE_INFINITY
      playFile(undefined, 'recording:r1', 95_000)
      await settle()
      expect(state()?.length).toBe(95)

      playFile(undefined, 'recording:r2')
      await settle()
      expect(state()?.length).toBeNull()
    })

    it('pauses, resumes and seeks the element', async () => {
      playFile()
      await settle()
      engine.pause()
      expect(audio.pause).toHaveBeenCalled()
      expect(state()?.phase).toBe('paused')
      engine.seek(30)
      expect(audio.currentTime).toBe(30)
      expect(engine.position()).toBe(30)
      audio.play.mockClear()
      engine.resume()
      expect(audio.play).toHaveBeenCalledTimes(1)
      expect(state()?.phase).toBe('playing')
    })

    it('aborts a request still loading when another starts, so its late success changes nothing', async () => {
      let release: (url: string) => void = () => {}
      playFile(() => new Promise((resolve) => (release = resolve)), 'recording:slow')
      playFile(async () => 'https://s3/fast.flac', 'recording:fast')
      await settle()
      release('https://s3/slow.flac')
      await settle()
      expect(state()).toMatchObject({ key: 'recording:fast', phase: 'playing' })
      expect(audio.src).toBe('https://s3/fast.flac')
    })

    it('reports a refused play as an error', async () => {
      audio.play.mockRejectedValue(new DOMException('no', 'NotAllowedError'))
      playFile()
      await settle()
      expect(state()).toMatchObject({ phase: 'error', error: 'Couldn’t play Dm87 v2.' })
    })

    it('says what the server said, such as an expired session', async () => {
      playFile(async () => {
        throw new ApiError(401, 'Sign in again to continue.', 'http')
      })
      await settle()
      expect(state()?.error).toBe('Sign in again to continue.')
    })

    it('ignores the unlock clip ending while it loads, and lands paused at the start when the recording ends', async () => {
      let release: (url: string) => void = () => {}
      playFile(() => new Promise((resolve) => (release = resolve)))
      // The silent unlock clip is on the element and ends.
      audio.dispatchEvent(new Event('ended'))
      expect(state()?.phase).toBe('loading')

      release('https://s3/v2.flac')
      await settle()
      audio.currentTime = 111
      audio.dispatchEvent(new Event('ended'))
      expect(state()?.phase).toBe('paused')
      expect(engine.position()).toBe(0)
    })

    it('reports a media error after it started, and Retry fetches a fresh URL and carries on from there', async () => {
      const urls = ['https://s3/a.flac', 'https://s3/b.flac']
      playFile(async () => urls.shift()!)
      await settle()
      audio.currentTime = 70
      audio.dispatchEvent(new Event('error'))
      expect(state()?.phase).toBe('error')

      engine.retry()
      await settle()
      expect(audio.src).toBe('https://s3/b.flac')
      expect(audio.currentTime).toBe(70)
      expect(state()?.phase).toBe('playing')
    })
  })

  it('replaces a playing mix with a file, stopping every source', async () => {
    playMix()
    await settle()
    playFile()
    for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
    await settle()
    expect(state()).toMatchObject({ key: 'version:p1:2:mix', kind: 'file', phase: 'playing' })
  })

  it('pauses the element when a mix replaces a file', async () => {
    playFile()
    await settle()
    audio.pause.mockClear()
    playMix()
    expect(audio.pause).toHaveBeenCalled()
  })

  it('does nothing when asked to pause with nothing playing', () => {
    expect(() => engine.pause()).not.toThrow()
    expect(state()).toBeNull()
  })

  it('pausing while loading holds the item paused at the start once it loads', async () => {
    playMix()
    engine.pause()
    await settle()
    expect(state()?.phase).toBe('paused')
    expect(ctx().sources).toHaveLength(0)
  })

  it('close empties the player and stops the sources; release closes the context, and a later play makes a new one', async () => {
    playMix()
    await settle()
    const first = ctx()
    engine.close()
    expect(state()).toBeNull()
    for (const source of first.sources) expect(source.stop).toHaveBeenCalled()

    engine.release()
    expect(first.close).toHaveBeenCalled()
    playMix()
    expect(FakeAudioContext.instances).toHaveLength(2)
  })

  describe('starting part way in, as a click on a waveform asks', () => {
    it('starts a file at the time asked for once it plays', async () => {
      engine.playFile({ key: 'version:p1:2:mix', details: FILE_DETAILS, url: async () => 'https://s3/v2.flac', at: 30 })
      await settle()
      expect(state()?.phase).toBe('playing')
      expect(audio.currentTime).toBe(30)
    })

    it('starts every track of a mix at the time asked for', async () => {
      engine.playMix({ key: 'version:p1:4:stems', details: MIX_DETAILS, tracks: [BASS, KEYS], levels: {}, at: 12 })
      decodeAs()
      await settle()
      expect(ctx().sources.map((s) => s.start.mock.calls[0][1])).toEqual([12, 12])
      ctx().currentTime = 5 + START_DELAY_S
      expect(engine.position()).toBeCloseTo(12)
    })

    it('reads the time asked for while it loads, so a waveform’s playhead stays where it was clicked', async () => {
      engine.playMix({ key: 'version:p1:4:stems', details: MIX_DETAILS, tracks: [BASS, KEYS], levels: {}, at: 12 })
      expect(state()?.phase).toBe('loading')
      expect(engine.position()).toBe(12)
      await settle()
      engine.playFile({ key: 'version:p1:2:mix', details: FILE_DETAILS, url: () => new Promise(() => {}), at: 30 })
      expect(state()?.phase).toBe('loading')
      expect(engine.position()).toBe(30)
    })

    it('lands a mix paused while loading at the time asked for, and resumes from it', async () => {
      engine.playMix({ key: 'version:p1:4:stems', details: MIX_DETAILS, tracks: [BASS, KEYS], levels: {}, at: 12 })
      decodeAs()
      engine.pause()
      await settle()
      expect(state()?.phase).toBe('paused')
      expect(engine.position()).toBe(12)
      engine.resume()
      expect(ctx().sources.map((s) => s.start.mock.calls[0][1])).toEqual([12, 12])
    })
  })

  describe('outline parts, for the waveform', () => {
    it('keeps a mix’s outline and length per track, in track order, null where a track has none', () => {
      const bass = { ...BASS, outline: 'A'.repeat(344), durationMs: 60_000 }
      engine.playMix({ key: 'version:p1:4:stems', details: MIX_DETAILS, tracks: [bass, KEYS], levels: {} })
      decodeAs()
      expect(state()?.parts).toEqual([
        { outline: 'A'.repeat(344), durationMs: 60_000 },
        { outline: null, durationMs: null },
      ])
    })

    it('keeps a file’s outline and stored length', () => {
      engine.playFile({ key: 'recording:r1', details: FILE_DETAILS, url: async () => 'u', outline: 'B'.repeat(344), durationMs: 111_000 })
      expect(state()?.parts).toEqual([{ outline: 'B'.repeat(344), durationMs: 111_000 }])
    })
  })

  it('tells subscribers about a seek while paused, so every view reads the new position', async () => {
    playMix()
    await settle()
    engine.pause()
    const before = state()
    const seen = vi.fn()
    engine.subscribe(seen)
    engine.seek(30)
    expect(seen).toHaveBeenCalled()
    expect(state()).not.toBe(before)
    expect(engine.position()).toBe(30)
  })

  describe('the listener’s master level', () => {
    it('starts at full and is kept, clamped to 0–1, across plays and closes, telling subscribers', async () => {
      expect(engine.masterLevel()).toBe(1)
      const seen = vi.fn()
      engine.subscribe(seen)
      engine.setMasterLevel(0.5)
      expect(engine.masterLevel()).toBe(0.5)
      expect(seen).toHaveBeenCalled()
      engine.setMasterLevel(1.7)
      expect(engine.masterLevel()).toBe(1)
      engine.setMasterLevel(-1)
      expect(engine.masterLevel()).toBe(0)
      engine.setMasterLevel(0.4)
      playMix()
      await settle()
      engine.close()
      engine.release()
      expect(engine.masterLevel()).toBe(0.4)
    })

    it('scales a mix on top of the headroom, live, without restarting or changing what is turned down', async () => {
      FakeAudioContext.sample = 0.8
      engine.setMasterLevel(0.5)
      playMix([BASS, KEYS], 'version:p1:4:stems', { keys: { volume: 0.5, muted: false } })
      await settle()
      // Peak 0.8 + 0.4 = 1.2: turned down to 0.95 / 1.2, then halved for the listener.
      const headroom = 0.95 / 1.2
      expect(ctx().gains[0].gain.value).toBeCloseTo(headroom * 0.5)
      expect(ctx().gains[1].gain.value).toBeCloseTo(headroom * 0.5 * 0.5)
      expect(state()?.turnedDown).toBeCloseTo(-20 * Math.log10(headroom), 5)

      engine.setMasterLevel(0.25)
      expect(ctx().sources).toHaveLength(2)
      expect(ctx().gains[0].gain.value).toBeCloseTo(headroom * 0.25)
      expect(ctx().gains[1].gain.value).toBeCloseTo(headroom * 0.25 * 0.5)
      expect(state()?.turnedDown).toBeCloseTo(-20 * Math.log10(headroom), 5)
      expect(state()?.levels).toEqual({ keys: { volume: 0.5, muted: false } })

      // A level change that settles keeps the listener's level on top of the new headroom.
      vi.useFakeTimers()
      engine.setLevel('keys', { volume: 0.5, muted: true })
      vi.advanceTimersByTime(300)
      vi.useRealTimers()
      expect(ctx().gains[0].gain.value).toBeCloseTo(0.25)
      expect(state()?.turnedDown).toBeNull()

      engine.pause()
      engine.resume()
      expect(ctx().gains.slice(2).map((g) => g.gain.value)).toEqual([0.25, 0])
    })

    it('sets the shared element’s volume, live and for the next file', async () => {
      engine.setMasterLevel(0.6)
      expect(audio.volume).toBeCloseTo(0.6)
      playFile()
      await settle()
      expect(audio.volume).toBeCloseTo(0.6)
      engine.setMasterLevel(0.3)
      expect(audio.volume).toBeCloseTo(0.3)
      expect(state()?.phase).toBe('playing')
    })

    it('applies to an element attached after it was set', () => {
      engine.setMasterLevel(0.2)
      const later = new FakeAudio()
      engine.attachAudio(later as unknown as HTMLAudioElement)
      expect(later.volume).toBeCloseTo(0.2)
    })
  })

  it('formats a position by whole seconds', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(44.9)).toBe('0:44')
    expect(formatClock(111)).toBe('1:51')
  })
})
