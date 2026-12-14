// The player across the whole app: it keeps playing while the listener moves
// between signed-in pages, one thing at a time, and stops on signing out.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { envelope, type Reply, type Routes } from '../test/fakeApi.ts'
import { installMedia } from '../test/fakeMedia.ts'
import { renderApp } from '../test/renderApp.tsx'

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada Lovelace', skills: [] }

const PROJECT = {
  id: 'p1',
  ownerId: 'u1',
  ownerDisplayName: 'Ada Lovelace',
  title: 'Porch Song',
  description: null,
  genres: [],
  moods: [],
  needs: [],
  status: 'open',
  stems: false,
  currentVersion: 1,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
}

const V1 = {
  id: 'c1',
  projectId: 'p1',
  contributorId: 'u1',
  contributorDisplayName: 'Ada Lovelace',
  version: 1,
  note: null,
  recordingId: null,
  stems: [],
  finishedMix: { recordingId: 'r1', tags: ['Mixing'] },
  createdAt: '2026-11-01T00:00:00.000Z',
  parentVersion: null,
}

const RIFF = {
  id: 'm1',
  ownerId: 'u1',
  name: 'riff.wav',
  status: 'ready',
  contentType: 'audio/wav',
  size: 100,
  durationMs: 65_000,
  inProject: false,
  createdAt: '2026-11-14T12:00:00.000Z',
}

const url = (id: string) => envelope(200, 'OK', { url: `https://s3/${id}`, expiresAt: 'x' })

function app(route: string, routes: Routes = {}) {
  return renderApp(route, {
    'GET /api/auth/me': envelope(200, 'OK', ADA),
    'GET /api/projects/p1': envelope(200, 'OK', PROJECT),
    'GET /api/projects/p1/contributions': envelope(200, 'OK', [V1]),
    'GET /api/projects?mine=true': envelope(200, 'OK', [PROJECT]),
    'GET /api/contributions?mine=true': envelope(200, 'OK', []),
    'GET /api/recordings?mine=true': envelope(200, 'OK', [RIFF]),
    'GET /api/recordings/r1/playback-url': url('r1'),
    'GET /api/recordings/m1/playback-url': url('m1'),
    ...routes,
  })
}

const bar = () => screen.getByRole('region', { name: 'Player' })
const address = () => screen.getByTestId('address').textContent

describe('the player across pages', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia({ durationSeconds: 111 })
  })
  afterEach(() => media.restore())

  async function playRiff(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: /^Play your recording “riff\.wav”/ }))
    await within(bar()).findByRole('button', { name: /^Pause your recording “riff\.wav”/ })
  }

  it('keeps playing while the listener moves between pages, and leaves room for the bar on each', async () => {
    const user = userEvent.setup()
    app('/my')
    await playRiff(user)
    media.pause.mockClear()

    await user.click(screen.getByRole('link', { name: 'Feed' }))
    await waitFor(() => expect(address()).toBe('/'))
    await user.click(screen.getByRole('link', { name: 'Friends' }))
    await waitFor(() => expect(address()).toBe('/friends'))

    expect(within(bar()).getByRole('button', { name: /^Pause your recording “riff\.wav”/ })).toBeInTheDocument()
    expect(media.pause).not.toHaveBeenCalled()
    expect(document.querySelector('audio')!.src).toBe('https://s3/m1')
    expect(document.documentElement).toHaveClass('has-player')

    await user.click(within(bar()).getByRole('button', { name: 'Close player' }))
    expect(document.documentElement).not.toHaveClass('has-player')
  })

  it('replaces a version playing on its project page with a recording started on My projects', async () => {
    const user = userEvent.setup()
    app('/projects/p1')
    await user.click(await screen.findByRole('button', { name: 'Play v1' }))
    expect(await within(bar()).findByRole('button', { name: 'Pause Porch Song v1' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'My projects' }))
    await playRiff(user)

    expect(within(bar()).queryByRole('button', { name: 'Pause Porch Song v1' })).not.toBeInTheDocument()
    expect(within(bar()).getByRole('link', { name: 'riff.wav' })).toBeInTheDocument()
    expect(document.querySelector('audio')!.src).toBe('https://s3/m1')
  })

  it('stops and hides the bar as soon as Sign out is pressed, before the request finishes', async () => {
    const user = userEvent.setup()
    app('/my', { 'POST /api/auth/logout': () => new Promise<Reply>(() => {}) })
    await playRiff(user)
    media.pause.mockClear()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
    expect(media.pause).toHaveBeenCalled()
  })

  it('shows no bar on the demo project, which plays nothing', async () => {
    renderApp('/demo/project')
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
  })
})
