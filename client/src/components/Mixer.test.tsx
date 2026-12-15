import { encodeOutline } from '@exquisite-chorus/shared/outline'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef, StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerDetails } from '../player/engine.ts'
import { usePlayer } from '../player/usePlayer.ts'
import type { MixTrack } from '../recordings/mixer.ts'
import { FakeAudioContext, installMedia } from '../test/fakeMedia.ts'
import { playerAudio, renderWithPlayer } from '../test/renderWithPlayer.tsx'
import Mixer, { type MixerHandle, type MixerProps } from './Mixer.tsx'

const bytes = async () => new ArrayBuffer(8)
const V1: MixTrack = { id: 'v1', label: 'v1 · Sam Adeyemi', load: bytes }
const BASS: MixTrack = { id: 'bass', label: 'Dm87 5 Bass', load: bytes }
const KEYS: MixTrack = { id: 'keys', label: 'Keys take', load: bytes }

const KEY = 'version:p1:4:stems'
const DETAILS: PlayerDetails = { title: 'Dm87', name: 'Dm87 v4', detail: 'v4 · stems · RAB', href: '/projects/p1?v=4' }

const ctx = () => FakeAudioContext.instances[0]
const gains = () => ctx().gains.map((g) => g.gain.value)
const play = () => screen.getByRole('button', { name: 'Play mix' })
const bar = () => screen.queryByRole('region', { name: 'Player' })
const master = () => screen.getByRole('slider', { name: 'Master volume' })

/** A Mixer with this test's key and details; `show` false unmounts it, as leaving the page does. */
function TestMixer({ show = true, ...props }: Partial<MixerProps> & { show?: boolean }) {
  if (!show) return null
  return <Mixer tracks={[V1, BASS]} playKey={KEY} details={DETAILS} {...props} />
}

/** A page elsewhere that plays a file in the bar. */
function OtherPlayer() {
  const { engine } = usePlayer()
  return (
    <button
      type="button"
      onClick={() =>
        engine.playFile({ key: 'recording:r1', details: { ...DETAILS, name: 'riff' }, url: async () => 'https://s3/r1' })
      }
    >
      Play a recording
    </button>
  )
}

async function startPlaying(user: ReturnType<typeof userEvent.setup>) {
  await user.click(play())
  await screen.findByRole('button', { name: 'Pause mix' })
}

describe('Mixer', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it('plays every track together in the bar and changes one track’s volume live, without restarting', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    expect(within(bar()!).getByRole('link', { name: 'Dm87' })).toBeInTheDocument()
    expect(ctx().sources).toHaveLength(2)
    const whens = ctx().sources.map((s) => s.start.mock.calls[0][0])
    expect(whens[0]).toBe(whens[1])

    fireEvent.change(screen.getByRole('slider', { name: 'Volume for Dm87 5 Bass' }), { target: { value: '30' } })

    expect(gains()).toEqual([1, 0.3])
    expect(ctx().sources).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
  })

  it('pauses the bar, and plays on from there', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    await user.click(screen.getByRole('button', { name: 'Pause mix' }))
    for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
    expect(within(bar()!).getByRole('button', { name: 'Play Dm87 v4' })).toBeInTheDocument()

    await user.click(play())
    expect(ctx().sources).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
  })

  it('reads each volume as a percentage', () => {
    renderWithPlayer(<TestMixer tracks={[V1]} />)
    const slider = screen.getByRole('slider', { name: `Volume for ${V1.label}` })
    expect(slider).toHaveAttribute('aria-valuetext', '100%')
    fireEvent.change(slider, { target: { value: '80' } })
    expect(slider).toHaveAttribute('aria-valuetext', '80%')
  })

  it('names every slider and mute button after its track', () => {
    renderWithPlayer(<TestMixer />)
    for (const label of [V1.label, BASS.label]) {
      expect(screen.getByRole('slider', { name: `Volume for ${label}` })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: `Mute ${label}` })).toBeInTheDocument()
    }
  })

  it('reaches Play, then each track’s Play, slider, Mute and Solo by Tab, and Space toggles mute', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<TestMixer />)
    await user.tab()
    expect(play()).toHaveFocus()
    await user.tab()
    expect(master()).toHaveFocus()
    for (const label of [V1.label, BASS.label]) {
      await user.tab()
      expect(screen.getByRole('button', { name: `Play ${label}` })).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('slider', { name: `Volume for ${label}` })).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('button', { name: `Mute ${label}` })).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('button', { name: `Solo ${label}` })).toHaveFocus()
    }
    const muteBass = screen.getByRole('button', { name: `Mute ${BASS.label}` })
    muteBass.focus()

    await user.keyboard(' ')
    expect(muteBass).toHaveAttribute('aria-pressed', 'true')
    await user.keyboard(' ')
    expect(muteBass).toHaveAttribute('aria-pressed', 'false')
  })

  it('gives two tracks with the same name their own volume and mute', async () => {
    const user = userEvent.setup()
    const first: MixTrack = { id: 'rec:a', label: 'Recording from Dec 5, 2026, 7:10 AM', load: bytes }
    const second: MixTrack = { id: 'rec:b', label: first.label, load: bytes }
    renderWithPlayer(<TestMixer tracks={[first, second]} />)
    await startPlaying(user)
    const [firstSlider, secondSlider] = screen.getAllByRole('slider', { name: `Volume for ${first.label}` })
    fireEvent.change(firstSlider!, { target: { value: '30' } })
    expect(gains()).toEqual([0.3, 1])
    expect(secondSlider).toHaveValue('100')
    await user.click(screen.getAllByRole('button', { name: `Mute ${first.label}` })[1]!)
    expect(gains()).toEqual([0.3, 0])
  })

  it('mutes a playing track and brings it back at its volume', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '40' } })
    await user.click(screen.getByRole('button', { name: `Mute ${BASS.label}` }))
    expect(gains()).toEqual([1, 0])
    await user.click(screen.getByRole('button', { name: `Mute ${BASS.label}` }))
    expect(gains()).toEqual([1, 0.4])
  })

  it('disables Play and says so while loading, and offers Play again when every track ends', async () => {
    const user = userEvent.setup()
    let release: (data: ArrayBuffer) => void = () => {}
    const slow: MixTrack = { ...BASS, load: () => new Promise((resolve) => (release = resolve)) }
    renderWithPlayer(<TestMixer tracks={[V1, slow]} />)
    await user.click(play())
    expect(play()).toBeDisabled()
    expect(screen.getByText('Loading the tracks…')).toBeInTheDocument()

    await act(async () => release(new ArrayBuffer(8)))
    await screen.findByRole('button', { name: 'Pause mix' })
    act(() => {
      for (const source of ctx().sources) source.onended?.()
    })
    expect(play()).toBeEnabled()
  })

  it('shows a track that fails to load in the bar only, and offers Play mix again', async () => {
    const user = userEvent.setup()
    const broken: MixTrack = { ...BASS, load: async () => Promise.reject(new Error('HTTP 403')) }
    renderWithPlayer(<TestMixer tracks={[V1, broken]} />)
    await user.click(play())
    expect(await within(bar()!).findByRole('alert')).toHaveTextContent(`Couldn't load ${BASS.label}.`)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(play()).toBeEnabled()
  })

  it('closes its mix when the track list changes, and keeps each track’s volume for the next play', async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '25' } })

    rerender(<TestMixer tracks={[V1, BASS, KEYS]} />)

    expect(await screen.findByRole('button', { name: 'Play mix' })).toBeEnabled()
    for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
    expect(bar()).not.toBeInTheDocument()
    expect(screen.getByRole('slider', { name: `Volume for ${BASS.label}` })).toHaveValue('25')

    await startPlaying(user)
    expect(ctx().gains.slice(2).map((g) => g.gain.value)).toEqual([1, 0.25, 1])
  })

  it('leaves the bar alone when its track list changes while the bar plays something else', async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithPlayer(
      <>
        <TestMixer />
        <OtherPlayer />
      </>,
    )
    await user.click(screen.getByRole('button', { name: 'Play a recording' }))
    await within(bar()!).findByRole('button', { name: 'Pause riff' })

    rerender(
      <>
        <TestMixer tracks={[V1, BASS, KEYS]} />
        <OtherPlayer />
      </>,
    )

    expect(within(bar()!).getByRole('button', { name: 'Pause riff' })).toBeInTheDocument()
  })

  it('keeps playing at the last levels after it unmounts, as when the listener leaves the page', async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '30' } })

    rerender(<TestMixer show={false} />)

    expect(within(bar()!).getByRole('button', { name: 'Pause Dm87 v4' })).toBeInTheDocument()
    expect(ctx().sources.every((s) => s.stop.mock.calls.length === 0)).toBe(true)
    expect(gains()).toEqual([1, 0.3])
  })

  it('shows Pause mix and the levels set before, when it mounts again while its mix plays', async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '30' } })
    rerender(<TestMixer show={false} />)

    rerender(<TestMixer />)

    expect(screen.getByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: `Volume for ${BASS.label}` })).toHaveValue('30')
    await user.click(screen.getByRole('button', { name: 'Pause mix' }))
    expect(within(bar()!).getByRole('button', { name: 'Play Dm87 v4' })).toBeInTheDocument()
  })

  it('leaves the bar playing when it mounts under StrictMode while its mix plays', async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    rerender(<TestMixer show={false} />)

    rerender(
      <StrictMode>
        <TestMixer />
      </StrictMode>,
    )

    expect(screen.getByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
    expect(ctx().sources.every((s) => s.stop.mock.calls.length === 0)).toBe(true)
  })

  it('shows Play mix and leaves the bar playing when it mounts again with other tracks under the same key', async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    rerender(<TestMixer show={false} />)

    rerender(<TestMixer tracks={[V1, BASS, KEYS]} />)

    expect(play()).toBeEnabled()
    expect(within(bar()!).getByRole('button', { name: 'Pause Dm87 v4' })).toBeInTheDocument()
  })

  it('plays from the page’s handle', async () => {
    const handle = createRef<MixerHandle>()
    renderWithPlayer(<TestMixer ref={handle} />)
    act(() => handle.current!.play())
    expect(await screen.findByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
    expect(ctx().sources).toHaveLength(2)
  })

  it('turns every track down by one amount when the parts together would clip, and says by how much', async () => {
    const user = userEvent.setup()
    // Two tracks at 0.8 peak at 1.6 together; 0.95 / 1.6 is about -4.5 dB.
    FakeAudioContext.sample = 0.8
    renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    expect(screen.getByText('Turned down 4.5 dB so the parts don’t clip.')).toBeInTheDocument()
    expect(gains()[0]).toBeCloseTo(0.95 / 1.6)
    expect(gains()[1]).toBeCloseTo(0.95 / 1.6)

    fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '50' } })
    expect(gains()[1]).toBeCloseTo((0.95 / 1.6) * 0.5)
  })

  describe('the Master volume', () => {
    it('sits above the tracks at 100%, read as a percentage', () => {
      renderWithPlayer(<TestMixer />)
      const sliders = screen.getAllByRole('slider')
      expect(sliders[0]).toBe(master())
      expect(master()).toHaveValue('100')
      expect(master()).toHaveAttribute('aria-valuetext', '100%')
      fireEvent.change(master(), { target: { value: '70' } })
      expect(master()).toHaveAttribute('aria-valuetext', '70%')
    })

    it('scales the whole playing mix live, without restarting, and reports no track change', async () => {
      const user = userEvent.setup()
      const onLevelChange = vi.fn()
      renderWithPlayer(<TestMixer onLevelChange={onLevelChange} />)
      await startPlaying(user)
      fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '50' } })
      onLevelChange.mockClear()

      fireEvent.change(master(), { target: { value: '40' } })

      expect(gains()[0]).toBeCloseTo(0.4)
      expect(gains()[1]).toBeCloseTo(0.2)
      expect(ctx().sources).toHaveLength(2)
      expect(onLevelChange).not.toHaveBeenCalled()
      expect(screen.getByRole('slider', { name: `Volume for ${BASS.label}` })).toHaveValue('50')
    })

    it('keeps the turned-down note to the headroom alone', async () => {
      const user = userEvent.setup()
      FakeAudioContext.sample = 0.8
      renderWithPlayer(<TestMixer />)
      await startPlaying(user)
      fireEvent.change(master(), { target: { value: '50' } })
      expect(screen.getByText('Turned down 4.5 dB so the parts don’t clip.')).toBeInTheDocument()
      expect(gains()[0]).toBeCloseTo((0.95 / 1.6) * 0.5)
    })

    it('is the listener’s for the visit: a mixer mounted later shows it, and the next mix plays at it', async () => {
      const user = userEvent.setup()
      const { rerender } = renderWithPlayer(<TestMixer />)
      fireEvent.change(master(), { target: { value: '30' } })
      rerender(<TestMixer show={false} />)
      rerender(<TestMixer tracks={[KEYS]} />)
      expect(master()).toHaveValue('30')
      await startPlaying(user)
      expect(gains()).toEqual([0.3])
    })

    it('sets the volume of a file playing in the bar', async () => {
      const user = userEvent.setup()
      renderWithPlayer(
        <>
          <TestMixer />
          <OtherPlayer />
        </>,
      )
      await user.click(screen.getByRole('button', { name: 'Play a recording' }))
      fireEvent.change(master(), { target: { value: '25' } })
      expect(playerAudio().volume).toBeCloseTo(0.25)
    })
  })

  describe('with a saved balance', () => {
    const DRUMS: MixTrack = { id: 'stem:r1', label: 'Drums · Sam Adeyemi', load: bytes }
    const STEM_BASS: MixTrack = { id: 'stem:r2', label: 'Bass · Kai', load: bytes }

    it('starts every track at its saved level, and plays at it', async () => {
      const user = userEvent.setup()
      renderWithPlayer(
        <TestMixer
          tracks={[DRUMS, STEM_BASS]}
          balance={{ 'stem:r1': { volume: 0.7, muted: true }, 'stem:r2': { volume: 0.4, muted: false } }}
        />,
      )
      expect(screen.getByRole('slider', { name: `Volume for ${DRUMS.label}` })).toHaveValue('70')
      expect(screen.getByRole('button', { name: `Mute ${DRUMS.label}` })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('slider', { name: `Volume for ${STEM_BASS.label}` })).toHaveValue('40')

      await startPlaying(user)

      expect(gains()).toEqual([0, 0.4])
    })

    it('reports each change with the track’s id and its new level', async () => {
      const user = userEvent.setup()
      const changes: unknown[] = []
      renderWithPlayer(
        <TestMixer
          tracks={[DRUMS, STEM_BASS]}
          balance={{ 'stem:r2': { volume: 0.4, muted: false } }}
          onLevelChange={(...args) => changes.push(args)}
        />,
      )

      fireEvent.change(screen.getByRole('slider', { name: `Volume for ${STEM_BASS.label}` }), { target: { value: '30' } })
      await user.click(screen.getByRole('button', { name: `Mute ${DRUMS.label}` }))

      expect(changes).toEqual([
        ['stem:r2', { volume: 0.3, muted: false }],
        ['stem:r1', { volume: 1, muted: true }],
      ])
    })

    it('works out the headroom from the saved levels, not from every track at full volume', async () => {
      const user = userEvent.setup()
      // Two tracks peaking at 0.8 clip together at full volume, but not at half volume each.
      FakeAudioContext.sample = 0.8
      renderWithPlayer(
        <TestMixer
          tracks={[DRUMS, STEM_BASS]}
          balance={{ 'stem:r1': { volume: 0.5, muted: false }, 'stem:r2': { volume: 0.5, muted: false } }}
        />,
      )
      await startPlaying(user)
      expect(gains()).toEqual([0.5, 0.5])
      expect(screen.queryByText(/Turned down/)).not.toBeInTheDocument()
    })
  })

  it('works out the headroom again once a change settles', async () => {
    const user = userEvent.setup()
    FakeAudioContext.sample = 0.8
    renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    expect(screen.getByText('Turned down 4.5 dB so the parts don’t clip.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: `Mute ${BASS.label}` }))

    await waitFor(() => expect(screen.queryByText(/Turned down/)).not.toBeInTheDocument())
    expect(gains()).toEqual([1, 0])
  })

  it('leaves the volume alone and says nothing when the parts do not clip', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<TestMixer />)
    await startPlaying(user)
    expect(gains()).toEqual([1, 1])
    expect(screen.queryByText(/Turned down/)).not.toBeInTheDocument()
  })

  describe('waveform lanes', () => {
    /** 256 levels: silent for the first `silent` points, then loud. */
    const outline = (silent = 0) => encodeOutline(Uint8Array.from({ length: 256 }, (_, i) => (i < silent ? 0 : 200)))
    const DRUMS: MixTrack = { id: 'drums', label: 'Dm87 1 Drums', load: bytes, outline: outline(), durationMs: 2_000 }
    const SOLO: MixTrack = { id: 'solo', label: 'Dm87 4 Guitar solo', load: bytes, outline: outline(104), durationMs: 111_000 }
    const lane = (label: string) => screen.queryByRole('slider', { name: `Position in ${label}` })
    const offsets = () => ctx().sources.map((s) => s.start.mock.calls[0][1])

    /** Puts every lane at x 100-500 on screen, so a click's clientX maps to a fraction of it. */
    function laneAt(left: number, width: number) {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        left, width, right: left + width, top: 0, bottom: 56, height: 56, x: left, y: 0, toJSON: () => ({}),
      })
    }
    afterEach(() => vi.restoreAllMocks())

    it('gives a track with an outline its lane, and a track without one none', () => {
      renderWithPlayer(<TestMixer tracks={[V1, DRUMS]} />)
      expect(lane('Dm87 1 Drums')).toBeInTheDocument()
      expect(lane('v1 · Sam Adeyemi')).not.toBeInTheDocument()
    })

    it('lays the lanes on one time axis: a track half as long gets half the width', () => {
      const half: MixTrack = { ...DRUMS, id: 'half', label: 'Half', durationMs: 1_000 }
      renderWithPlayer(<TestMixer tracks={[DRUMS, half]} />)
      expect(lane('Dm87 1 Drums')!.closest('.mx-lane')).toHaveStyle({ width: '100%' })
      expect(lane('Half')!.closest('.mx-lane')).toHaveStyle({ width: '50%' })
    })

    it('says when a stem stays quiet until late', () => {
      renderWithPlayer(<TestMixer tracks={[SOLO]} />)
      expect(screen.getByText('quiet until 0:45')).toBeInTheDocument()
    })

    it('starts the mix from where a lane is clicked when nothing plays', async () => {
      laneAt(100, 400)
      renderWithPlayer(<TestMixer tracks={[DRUMS, BASS]} />)
      fireEvent.click(lane('Dm87 1 Drums')!, { clientX: 300 })
      await screen.findByRole('button', { name: 'Pause mix' })
      expect(offsets()).toEqual([1, 1])
    })

    it('moves the whole playing mix when a lane is clicked, without loading the tracks again', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<TestMixer tracks={[DRUMS, BASS]} />)
      await startPlaying(user)
      const decoded = ctx().decodeAudioData.mock.calls.length
      laneAt(100, 400)
      fireEvent.click(lane('Dm87 1 Drums')!, { clientX: 200 })
      expect(offsets()).toEqual([0, 0, 0.5, 0.5])
      expect(ctx().decodeAudioData.mock.calls.length).toBe(decoded)
      fireEvent.keyDown(lane('Dm87 1 Drums')!, { key: 'Home' })
      expect(offsets().slice(4)).toEqual([0, 0])
    })

    it('ignores a click on a lane while the tracks load', async () => {
      let release: (data: ArrayBuffer) => void = () => {}
      const slow: MixTrack = { ...BASS, load: () => new Promise((resolve) => (release = resolve)) }
      const user = userEvent.setup()
      laneAt(100, 400)
      renderWithPlayer(<TestMixer tracks={[DRUMS, slow]} />)
      await user.click(play())
      fireEvent.click(lane('Dm87 1 Drums')!, { clientX: 300 })
      await act(async () => release(new ArrayBuffer(8)))
      await screen.findByRole('button', { name: 'Pause mix' })
      expect(offsets()).toEqual([0, 0])
    })
  })

  describe('Solo', () => {
    const solo = (label: string) => screen.getByRole('button', { name: `Solo ${label}` })
    /** The gain of each of the last `n` track gains made, i.e. the mix now playing. */
    const lastGains = (n: number) => gains().slice(-n)

    it('gives every track a Solo button, off to start', () => {
      renderWithPlayer(<TestMixer />)
      for (const label of [V1.label, BASS.label]) expect(solo(label)).toHaveAttribute('aria-pressed', 'false')
    })

    it('plays only the soloed track, live and without restarting', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<TestMixer />)
      await startPlaying(user)
      await user.click(solo(BASS.label))
      expect(solo(BASS.label)).toHaveAttribute('aria-pressed', 'true')
      expect(gains()).toEqual([0, 1])
      expect(ctx().sources).toHaveLength(2)
      await user.click(solo(BASS.label))
      expect(gains()).toEqual([1, 1])
    })

    it('plays every soloed track when several are soloed', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<TestMixer tracks={[V1, BASS, KEYS]} />)
      await startPlaying(user)
      await user.click(solo(V1.label))
      await user.click(solo(KEYS.label))
      expect(gains()).toEqual([1, 0, 1])
    })

    it('keeps a soloed track that is also muted silent', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<TestMixer />)
      await startPlaying(user)
      await user.click(screen.getByRole('button', { name: `Mute ${BASS.label}` }))
      await user.click(solo(BASS.label))
      expect(gains()).toEqual([0, 0])
    })

    it('applies a solo set before Play when the mix starts', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<TestMixer />)
      await user.click(solo(V1.label))
      await startPlaying(user)
      expect(lastGains(2)).toEqual([1, 0])
    })

    it('stops counting a solo once its track is taken out of the mixer', async () => {
      const user = userEvent.setup()
      const { rerender } = renderWithPlayer(<TestMixer tracks={[V1, BASS, KEYS]} />)
      await user.click(solo(KEYS.label))
      rerender(<TestMixer tracks={[V1, BASS]} />)
      await startPlaying(user)
      expect(lastGains(2)).toEqual([1, 1])
      expect(screen.getByText(V1.label).closest('li')).not.toHaveClass('mx-silent')
    })

    it('is the listener’s own: it never reaches a saved balance', async () => {
      const user = userEvent.setup()
      const onLevelChange = vi.fn()
      renderWithPlayer(<TestMixer onLevelChange={onLevelChange} />)
      await user.click(solo(V1.label))
      expect(onLevelChange).not.toHaveBeenCalled()
    })

    it('is still on after leaving the page and coming back while the mix plays', async () => {
      const user = userEvent.setup()
      const { rerender } = renderWithPlayer(<TestMixer />)
      await startPlaying(user)
      await user.click(solo(BASS.label))
      rerender(<TestMixer show={false} />)
      rerender(<TestMixer />)
      expect(solo(BASS.label)).toHaveAttribute('aria-pressed', 'true')
      expect(gains()).toEqual([0, 1])
    })
  })

  describe('playing one stem', () => {
    const playStem = (label: string) => screen.getByRole('button', { name: `Play ${label}` })

    it('gives every track its own Play button', () => {
      renderWithPlayer(<TestMixer />)
      for (const label of [V1.label, BASS.label]) expect(playStem(label)).toBeInTheDocument()
    })

    it('plays just that stem, at its volume, in the bar', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<TestMixer />)
      fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '30' } })
      await user.click(playStem(BASS.label))
      await screen.findByRole('button', { name: `Pause ${BASS.label}` })
      expect(ctx().sources).toHaveLength(1)
      expect(gains()).toEqual([0.3])
      expect(within(bar()!).getByText(BASS.label, { exact: false })).toBeInTheDocument()
      // The whole mix isn't what plays.
      expect(play()).toBeInTheDocument()
    })

    it('pauses and plays on from its own button', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<TestMixer />)
      await user.click(playStem(BASS.label))
      await user.click(await screen.findByRole('button', { name: `Pause ${BASS.label}` }))
      expect(ctx().sources[0]!.stop).toHaveBeenCalled()
      expect(playStem(BASS.label)).toBeInTheDocument()
    })

    it('interrupts the mix, and another stem interrupts it in turn', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<TestMixer />)
      await startPlaying(user)
      const mixSources = [...ctx().sources]

      await user.click(playStem(V1.label))
      await screen.findByRole('button', { name: `Pause ${V1.label}` })
      for (const source of mixSources) expect(source.stop).toHaveBeenCalled()
      expect(play()).toBeInTheDocument()

      const v1Source = ctx().sources.at(-1)!
      await user.click(playStem(BASS.label))
      await screen.findByRole('button', { name: `Pause ${BASS.label}` })
      expect(v1Source.stop).toHaveBeenCalled()
      expect(playStem(V1.label)).toBeInTheDocument()
    })
  })
})
