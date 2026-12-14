import { describe, expect, it, vi } from 'vitest'
import { FakeAudioContext, fakeBuffer } from '../test/fakeMedia.ts'
import {
  headroomGain,
  loadTracks,
  mixLength,
  mixPeak,
  openAudioContext,
  START_DELAY_S,
  startTracks,
  TrackLoadError,
  type MixTrack,
} from './mixer.ts'

const asCtx = (ctx: FakeAudioContext) => ctx as unknown as AudioContext
const bytes = async () => new ArrayBuffer(8)

describe('mixer', () => {
  const tracks: MixTrack[] = [
    { id: 'a', label: 'Ada', load: bytes },
    { id: 'b', label: 'Grace', load: bytes },
  ]

  it('decodes both tracks and starts every source at the same time', async () => {
    const ctx = new FakeAudioContext()
    const buffers = await loadTracks(asCtx(ctx), tracks)
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2)

    const mix = startTracks(asCtx(ctx), buffers)
    expect(ctx.sources).toHaveLength(2)
    const whens = ctx.sources.map((s) => s.start.mock.calls[0][0])
    expect(whens).toEqual([5 + START_DELAY_S, 5 + START_DELAY_S])
    expect(mix.when).toBe(5 + START_DELAY_S)

    mix.stop()
    for (const source of ctx.sources) expect(source.stop).toHaveBeenCalled()
  })

  it('calls onEnded once, after the last source ends', () => {
    const ctx = new FakeAudioContext()
    const onEnded = vi.fn()
    startTracks(asCtx(ctx), [{}, {}] as unknown as AudioBuffer[], onEnded)

    ctx.sources[0].onended?.()
    expect(onEnded).not.toHaveBeenCalled()
    ctx.sources[1].onended?.()
    expect(onEnded).toHaveBeenCalledTimes(1)
  })

  it('does not call onEnded when the mix was stopped', () => {
    const ctx = new FakeAudioContext()
    const onEnded = vi.fn()
    const mix = startTracks(asCtx(ctx), [{}, {}] as unknown as AudioBuffer[], onEnded)

    mix.stop()
    for (const source of ctx.sources) source.onended?.()

    expect(onEnded).not.toHaveBeenCalled()
  })

  it('fails the whole load after one more try, naming the failed track, and starts nothing', async () => {
    const ctx = new FakeAudioContext()
    const failing = vi.fn(async () => {
      throw new Error('HTTP 403')
    })
    const set: MixTrack[] = [tracks[0], { id: 'b', label: 'Grace', load: failing }]

    const err = await loadTracks(asCtx(ctx), set).catch((e: unknown) => e)

    expect(err).toBeInstanceOf(TrackLoadError)
    expect((err as TrackLoadError).track).toEqual({ id: 'b', label: 'Grace' })
    expect(failing).toHaveBeenCalledTimes(2)
    expect(ctx.sources).toHaveLength(0)
  })

  it('names the track whose bytes cannot be decoded', async () => {
    const ctx = new FakeAudioContext()
    ctx.decodeAudioData.mockRejectedValueOnce(new Error('bad')).mockRejectedValueOnce(new Error('bad'))

    const err = await loadTracks(asCtx(ctx), [tracks[0]]).catch((e: unknown) => e)

    expect((err as TrackLoadError).track.label).toBe('Ada')
  })

  it('stops loading and decoding when the caller aborts, rejecting with an AbortError', async () => {
    const ctx = new FakeAudioContext()
    const controller = new AbortController()
    let release: (data: ArrayBuffer) => void = () => {}
    const load = vi.fn(() => new Promise<ArrayBuffer>((resolve) => (release = resolve)))

    const loading = loadTracks(asCtx(ctx), [{ id: 'a', label: 'Ada', load }], controller.signal)
    controller.abort()
    release(new ArrayBuffer(1))

    await expect(loading).rejects.toMatchObject({ name: 'AbortError' })
    expect(ctx.decodeAudioData).not.toHaveBeenCalled()
  })

  it('creates a context and resumes it, or resumes the one it is given', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    try {
      FakeAudioContext.instances = []
      const ctx = openAudioContext()
      expect(FakeAudioContext.instances).toHaveLength(1)
      expect((ctx as unknown as FakeAudioContext).resume).toHaveBeenCalledTimes(1)

      const existing = new FakeAudioContext()
      expect(openAudioContext(asCtx(existing))).toBe(asCtx(existing))
      expect(existing.resume).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  describe('volume and mute', () => {
    const start = (n = 2) => {
      const ctx = new FakeAudioContext()
      const mix = startTracks(asCtx(ctx), Array.from({ length: n }, () => ({}) as AudioBuffer))
      return { ctx, mix }
    }

    it('routes each source through its own gain node to the destination', () => {
      const { ctx } = start()
      expect(ctx.gains).toHaveLength(2)
      ctx.sources.forEach((source, i) => expect(source.connect).toHaveBeenCalledWith(ctx.gains[i]))
      for (const gain of ctx.gains) expect(gain.connect).toHaveBeenCalledWith(ctx.destination)
    })

    it('changes only the chosen track when its volume is set', () => {
      const { ctx, mix } = start()
      mix.setVolume(1, 0.3)
      expect(ctx.gains.map((g) => g.gain.value)).toEqual([1, 0.3])
    })

    it('mutes to zero and restores the last volume on unmute', () => {
      const { ctx, mix } = start()
      mix.setVolume(0, 0.4)
      mix.mute(0)
      expect(ctx.gains[0].gain.value).toBe(0)
      expect(ctx.gains[1].gain.value).toBe(1)
      mix.unmute(0)
      expect(ctx.gains[0].gain.value).toBe(0.4)
    })

    it('keeps a muted track silent when its volume changes, and applies it on unmute', () => {
      const { ctx, mix } = start()
      mix.mute(0)
      mix.setVolume(0, 0.7)
      expect(ctx.gains[0].gain.value).toBe(0)
      mix.unmute(0)
      expect(ctx.gains[0].gain.value).toBe(0.7)
    })
  })

  describe('releasing nodes', () => {
    it('disconnects every source and gain once stopped, and only once', () => {
      const ctx = new FakeAudioContext()
      const mix = startTracks(asCtx(ctx), [{}, {}] as unknown as AudioBuffer[])
      expect(ctx.connectedNodes).toBe(4)
      mix.stop()
      expect(ctx.connectedNodes).toBe(0)
      // The stopped sources' ended events come later and change nothing.
      for (const source of ctx.sources) source.onended?.()
      mix.stop()
      for (const node of [...ctx.sources, ...ctx.gains]) expect(node.disconnect).toHaveBeenCalledTimes(1)
    })

    it('disconnects them when the last track ends on its own', () => {
      const ctx = new FakeAudioContext()
      const onEnded = vi.fn()
      startTracks(asCtx(ctx), [{}, {}] as unknown as AudioBuffer[], onEnded)
      ctx.sources[0].onended?.()
      expect(ctx.connectedNodes).toBe(4)
      ctx.sources[1].onended?.()
      expect(ctx.connectedNodes).toBe(0)
      expect(onEnded).toHaveBeenCalledTimes(1)
    })

    it('disconnects the gains of a start past every track’s end', async () => {
      const ctx = new FakeAudioContext()
      startTracks(asCtx(ctx), [{ duration: 2 }] as unknown as AudioBuffer[], undefined, { offset: 5 })
      await Promise.resolve()
      expect(ctx.connectedNodes).toBe(0)
    })
  })

  describe('stop and restart, and tracks of different lengths', () => {
    it('stops every source, and a fresh start works afterwards', () => {
      const ctx = new FakeAudioContext()
      const buffers = [{}, {}] as unknown as AudioBuffer[]
      startTracks(asCtx(ctx), buffers).stop()
      ctx.currentTime = 9
      const again = startTracks(asCtx(ctx), buffers)

      expect(ctx.sources).toHaveLength(4)
      expect(ctx.sources.slice(0, 2).every((s) => s.stop.mock.calls.length === 1)).toBe(true)
      expect(ctx.sources.slice(2).every((s) => s.start.mock.calls[0][0] === 9 + START_DELAY_S)).toBe(true)
      expect(again.when).toBe(9 + START_DELAY_S)
    })

    it('lets the longer track keep playing when the shorter one ends', () => {
      const ctx = new FakeAudioContext()
      const onEnded = vi.fn()
      startTracks(asCtx(ctx), [{}, {}] as unknown as AudioBuffer[], onEnded)

      ctx.sources[0].onended?.()

      expect(ctx.sources[1].stop).not.toHaveBeenCalled()
      expect(onEnded).not.toHaveBeenCalled()
    })
  })

  describe('starting part-way through', () => {
    it('starts every source from the offset, at the same shared time', () => {
      const ctx = new FakeAudioContext()
      startTracks(asCtx(ctx), [fakeBuffer([[0]], 90), fakeBuffer([[0]], 60)], undefined, { offset: 30 })
      expect(ctx.sources.map((s) => s.start.mock.calls[0])).toEqual([
        [5 + START_DELAY_S, 30],
        [5 + START_DELAY_S, 30],
      ])
    })

    it('starts from the beginning without an offset', () => {
      const ctx = new FakeAudioContext()
      startTracks(asCtx(ctx), [fakeBuffer([[0]], 90)])
      expect(ctx.sources[0].start.mock.calls[0]).toEqual([5 + START_DELAY_S, 0])
    })

    it('leaves out a track that ends before the offset, and ends after the longest one', () => {
      const ctx = new FakeAudioContext()
      const onEnded = vi.fn()
      const mix = startTracks(asCtx(ctx), [fakeBuffer([[0]], 20), fakeBuffer([[0]], 60)], onEnded, { offset: 30 })
      expect(ctx.sources).toHaveLength(1)
      expect(ctx.sources[0].buffer).toMatchObject({ duration: 60 })
      // The short track keeps its own volume slot.
      mix.setVolume(1, 0.5)
      expect(ctx.gains.map((g) => g.gain.value)).toEqual([1, 0.5])
      ctx.sources[0].onended?.()
      expect(onEnded).toHaveBeenCalledTimes(1)
    })

    it('ends at once when the offset is past every track', async () => {
      const ctx = new FakeAudioContext()
      const onEnded = vi.fn()
      startTracks(asCtx(ctx), [fakeBuffer([[0]], 20)], onEnded, { offset: 30 })
      expect(ctx.sources).toHaveLength(0)
      await Promise.resolve()
      expect(onEnded).toHaveBeenCalledTimes(1)
    })

    it('measures a mix by its longest track', () => {
      expect(mixLength([fakeBuffer([[0]], 20), fakeBuffer([[0]], 111)])).toBe(111)
      expect(mixLength([])).toBe(0)
    })
  })

  describe('clipping check', () => {
    it('finds the peak of the tracks summed sample by sample, per channel', () => {
      const a = fakeBuffer([
        [0.5, -0.2, 0.1],
        [0.1, 0.1, 0.1],
      ])
      const b = fakeBuffer([
        [0.4, -0.7, 0],
        [0.2, 0.2, 0.2],
      ])
      expect(mixPeak([a, b])).toBeCloseTo(0.9)
    })

    it('adds a mono track to every channel of a stereo one', () => {
      const stereo = fakeBuffer([
        [0.1, 0.1],
        [0.6, 0.1],
      ])
      const mono = fakeBuffer([[0.5, 0]])
      expect(mixPeak([stereo, mono])).toBeCloseTo(1.1)
    })

    it('pads a shorter track with silence', () => {
      const long = fakeBuffer([[0, 0, -0.9]])
      const short = fakeBuffer([[0.3]])
      expect(mixPeak([long, short])).toBeCloseTo(0.9)
    })

    it('counts negative peaks too', () => {
      expect(mixPeak([fakeBuffer([[-0.8]]), fakeBuffer([[-0.7]])])).toBeCloseTo(1.5)
    })

    it('scales each track by its level and leaves muted tracks out', () => {
      const a = fakeBuffer([[0.8]])
      const b = fakeBuffer([[0.8]])
      // At full volume the two sum to 1.6 and clip; at half volume each they sum to 0.8.
      expect(mixPeak([a, b], [0.5, 0.5])).toBeCloseTo(0.8)
      expect(headroomGain(mixPeak([a, b], [0.5, 0.5]))).toBe(1)
      expect(mixPeak([a, b], [1, 0])).toBeCloseTo(0.8)
    })

    it('is 0 for no tracks', () => {
      expect(mixPeak([])).toBe(0)
    })

    it('turns the mix down to just under full scale only when it clips', () => {
      expect(headroomGain(0.9)).toBe(1)
      expect(headroomGain(1)).toBe(1)
      expect(headroomGain(2)).toBeCloseTo(0.475)
    })

    it('applies the master gain to every track, on top of each volume and mute', () => {
      const ctx = new FakeAudioContext()
      const mix = startTracks(asCtx(ctx), [{}, {}] as unknown as AudioBuffer[], undefined, { masterGain: 0.5 })
      expect(ctx.gains.map((g) => g.gain.value)).toEqual([0.5, 0.5])
      mix.setVolume(1, 0.4)
      expect(ctx.gains.map((g) => g.gain.value)).toEqual([0.5, 0.2])
      mix.mute(0)
      mix.unmute(0)
      expect(ctx.gains[0].gain.value).toBe(0.5)
    })

    it('changes the master gain live, keeping each volume and mute', () => {
      const ctx = new FakeAudioContext()
      const mix = startTracks(asCtx(ctx), [{}, {}] as unknown as AudioBuffer[], undefined, { masterGain: 0.5 })
      mix.setVolume(1, 0.4)
      mix.mute(0)
      mix.setMasterGain(0.8)
      expect(ctx.gains[0].gain.value).toBe(0)
      expect(ctx.gains[1].gain.value).toBeCloseTo(0.32)
      mix.unmute(0)
      expect(ctx.gains[0].gain.value).toBe(0.8)
    })
  })
})
