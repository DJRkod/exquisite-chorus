import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installMedia } from '../test/fakeMedia.ts'
import { playerAudio, renderWithPlayer } from '../test/renderWithPlayer.tsx'
import type { FileRequest } from './engine.ts'
import { usePlayer } from './usePlayer.ts'

const REQUEST: FileRequest = {
  key: 'version:p1:2:mix',
  details: { title: 'Dm87', name: 'Dm87 v2', detail: 'v2 · finished mix · RAB', href: '/projects/p1?v=2' },
  url: async () => 'https://s3/v2.flac',
}

/** A page with a button that hands `request` to the player. */
function Page({ request = REQUEST }: { request?: FileRequest }) {
  const { engine } = usePlayer()
  return (
    <main>
      <button type="button" onClick={() => engine.playFile(request)}>
        Start
      </button>
    </main>
  )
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

  it('reaches play, the link back, the seek line and Close by Tab', async () => {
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
    expect(screen.getByRole('button', { name: 'Close player' })).toHaveFocus()
  })
})
