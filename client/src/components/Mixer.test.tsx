import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MixTrack } from '../recordings/mixer.ts'
import { FakeAudioContext, installMedia } from '../test/fakeMedia.ts'
import Mixer, { type MixerHandle } from './Mixer.tsx'

const bytes = async () => new ArrayBuffer(8)
const V1: MixTrack = { id: 'v1', label: 'v1 · Sam Adeyemi', load: bytes }
const BASS: MixTrack = { id: 'bass', label: 'Dm87 5 Bass', load: bytes }
const KEYS: MixTrack = { id: 'keys', label: 'Keys take', load: bytes }

const ctx = () => FakeAudioContext.instances[0]
const gains = () => ctx().gains.map((g) => g.gain.value)
const play = () => screen.getByRole('button', { name: 'Play mix' })

async function startPlaying(user: ReturnType<typeof userEvent.setup>) {
  await user.click(play())
  await screen.findByRole('button', { name: 'Stop mix' })
}

describe('Mixer', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it('starts every track together and changes one track’s volume live, without restarting', async () => {
    const user = userEvent.setup()
    render(<Mixer tracks={[V1, BASS]} />)
    await startPlaying(user)
    expect(ctx().sources).toHaveLength(2)
    const whens = ctx().sources.map((s) => s.start.mock.calls[0][0])
    expect(whens[0]).toBe(whens[1])

    fireEvent.change(screen.getByRole('slider', { name: 'Volume for Dm87 5 Bass' }), { target: { value: '30' } })

    expect(gains()).toEqual([1, 0.3])
    expect(ctx().sources).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Stop mix' })).toBeInTheDocument()
  })

  it('reads each volume as a percentage', () => {
    render(<Mixer tracks={[V1]} />)
    const slider = screen.getByRole('slider', { name: `Volume for ${V1.label}` })
    expect(slider).toHaveAttribute('aria-valuetext', '100%')
    fireEvent.change(slider, { target: { value: '80' } })
    expect(slider).toHaveAttribute('aria-valuetext', '80%')
  })

  it('names every slider and mute button after its track', () => {
    render(<Mixer tracks={[V1, BASS]} />)
    for (const label of [V1.label, BASS.label]) {
      expect(screen.getByRole('slider', { name: `Volume for ${label}` })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: `Mute ${label}` })).toBeInTheDocument()
    }
  })

  it('reaches Play, then each slider and mute button by Tab, and Space toggles mute', async () => {
    const user = userEvent.setup()
    render(<Mixer tracks={[V1, BASS]} />)
    await user.tab()
    expect(play()).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('slider', { name: `Volume for ${V1.label}` })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: `Mute ${V1.label}` })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('slider', { name: `Volume for ${BASS.label}` })).toHaveFocus()
    await user.tab()
    const muteBass = screen.getByRole('button', { name: `Mute ${BASS.label}` })
    expect(muteBass).toHaveFocus()

    await user.keyboard(' ')
    expect(muteBass).toHaveAttribute('aria-pressed', 'true')
    await user.keyboard(' ')
    expect(muteBass).toHaveAttribute('aria-pressed', 'false')
  })

  it('gives two tracks with the same name their own volume and mute', async () => {
    const user = userEvent.setup()
    const first: MixTrack = { id: 'rec:a', label: 'Recording from Dec 5, 2026, 7:10 AM', load: bytes }
    const second: MixTrack = { id: 'rec:b', label: first.label, load: bytes }
    render(<Mixer tracks={[first, second]} />)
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
    render(<Mixer tracks={[V1, BASS]} />)
    await startPlaying(user)
    fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '40' } })
    await user.click(screen.getByRole('button', { name: `Mute ${BASS.label}` }))
    expect(gains()).toEqual([1, 0])
    await user.click(screen.getByRole('button', { name: `Mute ${BASS.label}` }))
    expect(gains()).toEqual([1, 0.4])
  })

  it('disables Play and says so while loading, and returns to idle when every track ends', async () => {
    const user = userEvent.setup()
    let release: (data: ArrayBuffer) => void = () => {}
    const slow: MixTrack = { ...BASS, load: () => new Promise((resolve) => (release = resolve)) }
    render(<Mixer tracks={[V1, slow]} />)
    await user.click(play())
    expect(play()).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Loading the tracks…')

    await act(async () => release(new ArrayBuffer(8)))
    await screen.findByRole('button', { name: 'Stop mix' })
    act(() => {
      for (const source of ctx().sources) source.onended?.()
    })
    expect(play()).toBeEnabled()
  })

  it('names the track that fails to load and lets Play try again', async () => {
    const user = userEvent.setup()
    const broken: MixTrack = { ...BASS, load: async () => Promise.reject(new Error('HTTP 403')) }
    render(<Mixer tracks={[V1, broken]} />)
    await user.click(play())
    expect(await screen.findByRole('alert')).toHaveTextContent(`Couldn't load ${BASS.label}.`)
    expect(play()).toBeEnabled()
  })

  it('stops when the track list changes, and keeps each track’s volume for the next play', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Mixer tracks={[V1, BASS]} />)
    await startPlaying(user)
    fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '25' } })

    rerender(<Mixer tracks={[V1, BASS, KEYS]} />)

    expect(await screen.findByRole('button', { name: 'Play mix' })).toBeEnabled()
    for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
    expect(screen.getByRole('slider', { name: `Volume for ${BASS.label}` })).toHaveValue('25')

    await startPlaying(user)
    expect(ctx().gains.slice(2).map((g) => g.gain.value)).toEqual([1, 0.25, 1])
  })

  it('calls onStart from the Play click, and stops when the page asks', async () => {
    const user = userEvent.setup()
    const onStart = vi.fn()
    const handle = createRef<MixerHandle>()
    render(<Mixer ref={handle} tracks={[V1]} onStart={onStart} />)
    await startPlaying(user)
    expect(onStart).toHaveBeenCalledTimes(1)

    act(() => handle.current!.stop())

    expect(ctx().sources[0].stop).toHaveBeenCalled()
    expect(play()).toBeEnabled()
  })

  it('turns every track down by one amount when the parts together would clip, and says by how much', async () => {
    const user = userEvent.setup()
    // Two tracks at 0.8 peak at 1.6 together; 0.95 / 1.6 is about -4.5 dB.
    FakeAudioContext.sample = 0.8
    render(<Mixer tracks={[V1, BASS]} />)
    await startPlaying(user)
    expect(screen.getByText('Turned down 4.5 dB so the parts don’t clip.')).toBeInTheDocument()
    expect(gains()[0]).toBeCloseTo(0.95 / 1.6)
    expect(gains()[1]).toBeCloseTo(0.95 / 1.6)

    fireEvent.change(screen.getByRole('slider', { name: `Volume for ${BASS.label}` }), { target: { value: '50' } })
    expect(gains()[1]).toBeCloseTo((0.95 / 1.6) * 0.5)
  })

  describe('with a saved balance', () => {
    const DRUMS: MixTrack = { id: 'stem:r1', label: 'Drums · Sam Adeyemi', load: bytes }
    const STEM_BASS: MixTrack = { id: 'stem:r2', label: 'Bass · Kai', load: bytes }

    it('starts every track at its saved level, and plays at it', async () => {
      const user = userEvent.setup()
      render(
        <Mixer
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
      const onLevelChange = vi.fn()
      render(
        <Mixer tracks={[DRUMS, STEM_BASS]} balance={{ 'stem:r2': { volume: 0.4, muted: false } }} onLevelChange={onLevelChange} />,
      )

      fireEvent.change(screen.getByRole('slider', { name: `Volume for ${STEM_BASS.label}` }), { target: { value: '30' } })
      await user.click(screen.getByRole('button', { name: `Mute ${DRUMS.label}` }))

      expect(onLevelChange.mock.calls).toEqual([
        ['stem:r2', { volume: 0.3, muted: false }],
        ['stem:r1', { volume: 1, muted: true }],
      ])
    })

    it('works out the headroom from the saved levels, not from every track at full volume', async () => {
      const user = userEvent.setup()
      // Two tracks peaking at 0.8 clip together at full volume, but not at half volume each.
      FakeAudioContext.sample = 0.8
      render(
        <Mixer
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
    render(<Mixer tracks={[V1, BASS]} />)
    await startPlaying(user)
    expect(screen.getByText('Turned down 4.5 dB so the parts don’t clip.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: `Mute ${BASS.label}` }))

    await waitFor(() => expect(screen.queryByText(/Turned down/)).not.toBeInTheDocument())
    expect(gains()).toEqual([1, 0])
  })

  it('leaves the volume alone and says nothing when the parts do not clip', async () => {
    const user = userEvent.setup()
    render(<Mixer tracks={[V1, BASS]} />)
    await startPlaying(user)
    expect(gains()).toEqual([1, 1])
    expect(screen.queryByText(/Turned down/)).not.toBeInTheDocument()
  })
})
