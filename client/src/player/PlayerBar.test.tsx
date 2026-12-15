import { encodeOutline } from '@exquisite-chorus/shared/outline'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MixTrack } from '../recordings/mixer.ts'
import { installMedia } from '../test/fakeMedia.ts'
import { playerAudio, renderWithPlayer } from '../test/renderWithPlayer.tsx'
import type { FileRequest, MixRequest } from './engine.ts'
import { usePlayer } from './usePlayer.ts'

const REQUEST: FileRequest = {
  key: 'version:p1:2:mix',
  details: { title: 'Dm87', name: 'Dm87 v2', detail: 'v2 · finished mix · RAB', href: '/projects/p1?v=2' },
  url: async () => 'https://s3/v2.flac',
}

/** A page with a button that hands `request` to the player, and one that mutes the mix's first track. */
function Page({ request = REQUEST, mix }: { request?: FileRequest; mix?: MixRequest }) {
  const { engine } = usePlayer()
  return (
    <main>
      <button type="button" onClick={() => (mix ? engine.playMix(mix) : engine.playFile(request))}>
        Start
      </button>
      {mix && (
        <button type="button" onClick={() => engine.setLevel(mix.tracks[0].id, { volume: 1, muted: true })}>
          Mute first
        </button>
      )}
    </main>
  )
}

/** 256 levels: silent for the first `silent` points, then `level`. */
const outline = (silent = 0, level = 200) => encodeOutline(Uint8Array.from({ length: 256 }, (_, i) => (i < silent ? 0 : level)))

/** Puts every element at x 100-500 on screen, so a click's clientX maps to a fraction of the lane. */
function laneAt(left: number, width: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left, width, right: left + width, top: 0, bottom: 36, height: 36, x: left, y: 0, toJSON: () => ({}),
  })
}

const bar = () => screen.getByRole('region', { name: 'Player' })

describe('PlayerBar', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia({ durationSeconds: 111 })
  })
  afterEach(() => media.restore())

  async function start(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Start' }))
    await screen.findByRole('button', { name: 'Pause Dm87 v2' })
  }

  it('stays hidden until something plays', () => {
    renderWithPlayer(<Page />)
    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
    expect(document.documentElement).not.toHaveClass('has-player')
  })

  it('shows what plays, with a link back, the position and length, a seek line and Close', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<Page />)
    await start(user)
    const region = within(bar())
    expect(region.getByRole('link', { name: 'Dm87' })).toHaveAttribute('href', '/projects/p1?v=2')
    expect(region.getByText('v2 · finished mix · RAB')).toBeInTheDocument()
    expect(region.getByRole('slider', { name: 'Position in Dm87 v2' })).toBeEnabled()
    expect(region.getByText('0:00 / 1:51')).toBeInTheDocument()
    expect(region.getByRole('button', { name: 'Close player' })).toBeInTheDocument()
    // The page leaves room for the bar while it shows.
    expect(document.documentElement).toHaveClass('has-player')
  })

  it('reads the seek line as a position of the length, and seeks where it is moved', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<Page />)
    await start(user)
    playerAudio().currentTime = 44
    const slider = screen.getByRole('slider', { name: 'Position in Dm87 v2' })
    await waitFor(() => expect(slider).toHaveAttribute('aria-valuetext', '0:44 of 1:51'))
    expect(screen.getByText('0:44 / 1:51')).toBeInTheDocument()

    fireEvent.change(slider, { target: { value: '60' } })

    expect(playerAudio().currentTime).toBe(60)
    expect(slider).toHaveAttribute('aria-valuetext', '1:00 of 1:51')
  })

  it('pauses and plays again from its button', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<Page />)
    await start(user)
    await user.click(screen.getByRole('button', { name: 'Pause Dm87 v2' }))
    expect(media.pause).toHaveBeenCalled()
    media.play.mockClear()
    await user.click(screen.getByRole('button', { name: 'Play Dm87 v2' }))
    expect(media.play).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Pause Dm87 v2' })).toBeInTheDocument()
  })

  it('slides up the first time something plays in a visit, and not again after Close', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<Page />)
    await start(user)
    expect(bar()).toHaveClass('pb-arrive')
    await user.click(screen.getByRole('button', { name: 'Close player' }))
    await start(user)
    expect(bar()).not.toHaveClass('pb-arrive')
  })

  it('draws both the play and pause icons, so one can turn into the other, and names the button for what it does', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<Page />)
    await start(user)
    const button = within(bar()).getByRole('button', { name: 'Pause Dm87 v2' })
    expect(button).toHaveClass('playing')
    expect(button.querySelectorAll('.icon')).toHaveLength(2)
    await user.click(button)
    expect(within(bar()).getByRole('button', { name: 'Play Dm87 v2' })).not.toHaveClass('playing')
  })

  it('Close stops playback, hides the bar and moves focus to the page', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<Page />)
    await start(user)
    media.pause.mockClear()
    await user.click(screen.getByRole('button', { name: 'Close player' }))
    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
    expect(media.pause).toHaveBeenCalled()
    expect(screen.getByRole('main')).toHaveFocus()
    expect(document.documentElement).not.toHaveClass('has-player')
  })

  it('says when it cannot play, and Retry plays again in place of the play button', async () => {
    const user = userEvent.setup()
    media.play.mockRejectedValue(new DOMException('refused', 'NotAllowedError'))
    renderWithPlayer(<Page />)
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(await within(bar()).findByRole('alert')).toHaveTextContent('Couldn’t play Dm87 v2.')
    expect(screen.queryByRole('button', { name: /^(Play|Pause) Dm87 v2$/ })).not.toBeInTheDocument()

    media.play.mockResolvedValue(undefined)
    await user.click(screen.getByRole('button', { name: 'Retry Dm87 v2' }))
    expect(await screen.findByRole('button', { name: 'Pause Dm87 v2' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows loading with a busy, disabled button, and Close cancels the load', async () => {
    const user = userEvent.setup()
    let release: (url: string) => void = () => {}
    renderWithPlayer(<Page request={{ ...REQUEST, url: () => new Promise((resolve) => (release = resolve)) }} />)
    await user.click(screen.getByRole('button', { name: 'Start' }))
    const button = within(bar()).getByRole('button', { name: 'Play Dm87 v2' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(within(bar()).getByText('Loading…')).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Position in Dm87 v2' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Close player' }))
    await act(async () => release('https://s3/v2.flac'))
    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
  })

  it('disables the seek line and shows only the position when the length is unknown', async () => {
    media.restore()
    media = installMedia({ durationSeconds: Number.NaN })
    const user = userEvent.setup()
    renderWithPlayer(<Page />)
    await start(user)
    expect(screen.getByRole('slider', { name: 'Position in Dm87 v2' })).toBeDisabled()
    expect(within(bar()).getByText('0:00')).toBeInTheDocument()
  })

  it('reaches play, the link back, the seek line, the volume and Close by Tab', async () => {
    const user = userEvent.setup()
    renderWithPlayer(<Page />)
    await start(user)
    await user.tab()
    expect(screen.getByRole('button', { name: 'Pause Dm87 v2' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('link', { name: 'Dm87' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('slider', { name: 'Position in Dm87 v2' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('slider', { name: 'Volume' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Close player' })).toHaveFocus()
  })

  describe('with an outline, a waveform in place of the seek line', () => {
    afterEach(() => vi.restoreAllMocks())

    it('draws the file’s waveform as the position slider', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<Page request={{ ...REQUEST, outline: outline() }} />)
      await start(user)
      expect(bar().querySelector('.seek-line')).toBeNull()
      expect(bar().querySelector('.waveform-compact')).toBeInTheDocument()
      playerAudio().currentTime = 44
      const slider = within(bar()).getByRole('slider', { name: 'Position in Dm87 v2' })
      await waitFor(() => expect(slider).toHaveAttribute('aria-valuetext', '0:44 of 1:51'))
    })

    it('seeks where the lane is clicked, and 5 s on with ArrowRight', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<Page request={{ ...REQUEST, outline: outline() }} />)
      await start(user)
      laneAt(100, 400)
      const slider = within(bar()).getByRole('slider', { name: 'Position in Dm87 v2' })
      fireEvent.click(slider, { clientX: 300 })
      expect(playerAudio().currentTime).toBeCloseTo(55.5)
      fireEvent.keyDown(slider, { key: 'ArrowRight' })
      expect(playerAudio().currentTime).toBeCloseTo(60.5)
    })

    it('is disabled while loading', async () => {
      let release: (url: string) => void = () => {}
      const url = () => new Promise<string>((resolve) => (release = resolve))
      const user = userEvent.setup()
      renderWithPlayer(<Page request={{ ...REQUEST, url, outline: outline() }} />)
      await user.click(screen.getByRole('button', { name: 'Start' }))
      const slider = within(bar()).getByRole('slider', { name: 'Position in Dm87 v2' })
      expect(slider).toHaveAttribute('aria-disabled', 'true')
      await act(async () => release('https://s3/v2.flac'))
    })

    it('draws a mix of stems as one waveform, reshaped when a stem is muted', async () => {
      const bytes = async () => new ArrayBuffer(8)
      const loud: MixTrack = { id: 'drums', label: 'Drums', load: bytes, outline: outline(0, 250), durationMs: 120_000 }
      const late: MixTrack = { id: 'solo', label: 'Guitar solo', load: bytes, outline: outline(128), durationMs: 120_000 }
      const mix: MixRequest = { ...REQUEST, tracks: [loud, late], levels: {} }
      const user = userEvent.setup()
      renderWithPlayer(<Page mix={mix} />)
      await start(user)
      const heights = () => [...bar().querySelectorAll('.waveform rect')].map((r) => Number(r.getAttribute('height')))
      // Drums play throughout, so every bar has height.
      expect(heights().length).toBeGreaterThan(100)
      await user.click(screen.getByRole('button', { name: 'Mute first' }))
      // Only the solo is left: nothing in its silent first half.
      await waitFor(() => expect(heights().length).toBeLessThan(100))
    })

    it('keeps the seek line for a mix with a stem that has no outline', async () => {
      const bytes = async () => new ArrayBuffer(8)
      const mix: MixRequest = {
        ...REQUEST,
        tracks: [
          { id: 'a', label: 'A', load: bytes, outline: outline(), durationMs: 120_000 },
          { id: 'b', label: 'B', load: bytes },
        ],
        levels: {},
      }
      const user = userEvent.setup()
      renderWithPlayer(<Page mix={mix} />)
      await start(user)
      expect(bar().querySelector('.seek-line')).toBeInTheDocument()
    })
  })

  describe('the volume slider', () => {
    /** Sets the listener's volume from outside the bar, as the mixer's Master does. */
    function ElsewhereMaster() {
      const { engine } = usePlayer()
      return (
        <button type="button" onClick={() => engine.setMasterLevel(0.3)}>
          Master to 30
        </button>
      )
    }

    const volume = () => within(bar()).getByRole('slider', { name: 'Volume' })

    it('shows the listener volume at full to start', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<Page />)
      await start(user)
      expect(volume()).toHaveValue('100')
      expect(volume()).toHaveAttribute('aria-valuetext', '100%')
    })

    it('turns what plays up or down', async () => {
      const user = userEvent.setup()
      renderWithPlayer(<Page />)
      await start(user)
      fireEvent.change(volume(), { target: { value: '40' } })
      expect(volume()).toHaveValue('40')
      expect(volume()).toHaveAttribute('aria-valuetext', '40%')
      expect(playerAudio().volume).toBeCloseTo(0.4)
    })

    it('follows the volume when it is changed elsewhere, such as the mixer’s Master', async () => {
      const user = userEvent.setup()
      renderWithPlayer(
        <>
          <Page />
          <ElsewhereMaster />
        </>,
      )
      await start(user)
      await user.click(screen.getByRole('button', { name: 'Master to 30' }))
      expect(volume()).toHaveValue('30')
    })
  })
})
