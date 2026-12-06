import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { envelope, sentBody, type Routes } from '../test/fakeApi.ts'
import { FakeXHR, installMedia } from '../test/fakeMedia.ts'
import { renderApp } from '../test/renderApp.tsx'
import { NOT_AUDIO, SESSION_EXPIRED } from '../recordings/upload.ts'
import { BPM_INVALID, NEEDS_REQUIRED, TITLE_REQUIRED } from './NewProjectPage.tsx'

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada Lovelace', skills: ['Guitar'] }
const S3 = 'https://bucket.s3.example.com/'

const presigned = envelope(201, 'Upload URL created', {
  recordingId: 'rec1',
  url: S3,
  fields: { key: 'pending/u1/abc', 'Content-Type': 'audio/mpeg', Policy: 'p', 'X-Amz-Signature': 's' },
})
const confirmed = envelope(200, 'OK', {
  id: 'rec1',
  ownerId: 'u1',
  status: 'ready',
  contentType: 'audio/mpeg',
  size: 9,
  durationMs: 3200,
  createdAt: '2026-12-01T12:00:00.000Z',
})
const PROJECT = {
  id: 'p1',
  ownerId: 'u1',
  title: 'Porch Chords',
  description: 'Keep the strumming',
  bpm: 92,
  musicalKey: 'G major',
  genres: ['Folk'],
  moods: ['Mellow'],
  needs: ['Bass', 'Vocals'],
  status: 'open',
  currentVersion: 1,
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-01T12:00:00.000Z',
}

function page(routes: Routes = {}, at = '/projects/new') {
  return renderApp(at, {
    'GET /api/auth/me': envelope(200, 'OK', ADA),
    'GET /api/recordings': envelope(200, 'OK', []),
    'POST /api/recordings': presigned,
    'POST /api/recordings/rec1/confirm': confirmed,
    'POST /api/projects': envelope(201, 'Project created', PROJECT),
    ...routes,
  })
}

const tag = (list: 'Genres' | 'Moods', name: string) =>
  within(screen.getByRole('group', { name: list })).getByRole('checkbox', { name })

const mp3 = () => new File(['mp3-bytes'], 'porch.mp3', { type: 'audio/mpeg' })

type User = ReturnType<typeof userEvent.setup>

async function pickTrack(user: User, file: File = mp3()) {
  await user.upload(await screen.findByLabelText('Choose an audio file'), file)
  await screen.findByText(/porch\.mp3/)
}

/** Step 1 → step 2 with a valid track. */
async function toDetails(user: User) {
  await pickTrack(user)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await screen.findByRole('heading', { name: 'Describe it' })
}

/** Fills every field on step 2 and goes to review. */
async function fillDetails(user: User) {
  await user.type(screen.getByLabelText('Title'), '  Porch Chords ')
  await user.type(screen.getByLabelText('BPM'), '92')
  await user.selectOptions(screen.getByLabelText('Key'), 'G')
  await user.click(tag('Genres', 'Ambient'))
  await user.click(tag('Genres', 'Folk'))
  await user.click(tag('Moods', 'Melancholy'))
  await user.click(tag('Moods', 'Hopeful'))
  await user.click(screen.getByRole('checkbox', { name: 'Vocals' }))
  await user.click(screen.getByRole('checkbox', { name: 'Bass' }))
  await user.type(screen.getByLabelText(/note to contributors/i), 'Keep the strumming')
  await user.click(screen.getByRole('button', { name: 'Review' }))
  await screen.findByRole('heading', { name: 'Check and publish' })
}

/** The value a review row shows, e.g. summaryRow('Effects') → 'Heavy'. */
const summaryRow = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling!.textContent

const calls = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
  fetch.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key)

describe('Start a project', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it('is linked from the header navigation', async () => {
    page({}, '/')
    const user = userEvent.setup()

    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Feed' })).toHaveAttribute('aria-current', 'page')
    await user.click(within(nav).getByRole('link', { name: 'Start a project' }))

    expect(await screen.findByRole('heading', { name: 'Start a project' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Start a project' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('address')).toHaveTextContent('/projects/new')
  })

  it('uploads the track, then publishes the project with the recording and every tag', async () => {
    const { fetch } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)

    // The review shows what will be published; needs are in picker order.
    expect(screen.getByText('porch.mp3 · 0:03')).toBeInTheDocument()
    expect(screen.getByText('G major')).toBeInTheDocument()
    expect(screen.getByText('Vocals, Bass')).toBeInTheDocument()
    expect(screen.getByText('Vocals or Bass')).toBeInTheDocument()
    expect(screen.getByText('Folk, Ambient')).toBeInTheDocument()
    expect(screen.getByText('Melancholy, Hopeful')).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('heading', { name: 'Your project is published' })).toBeInTheDocument()
    expect(sentBody(fetch, 'POST /api/recordings')).toEqual({ contentType: 'audio/mpeg', size: 9, name: 'porch.mp3' })
    expect(FakeXHR.instances).toHaveLength(1)
    expect(FakeXHR.instances[0].url).toBe(S3)
    expect(sentBody(fetch, 'POST /api/recordings/rec1/confirm')).toEqual({ durationMs: 3200 })
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({
      title: 'Porch Chords',
      needs: ['Vocals', 'Bass'],
      recordingId: 'rec1',
      description: 'Keep the strumming',
      bpm: 92,
      musicalKey: 'G major',
      genres: ['Folk', 'Ambient'],
      moods: ['Melancholy', 'Hopeful'],
    })
    expect(screen.getByRole('link', { name: 'Open the project' })).toHaveAttribute('href', '/projects/p1')
  })

  it('sends only the title and needs when every tag is left out', async () => {
    const { fetch } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({ title: 'Night Bus', needs: ['Keys'], recordingId: 'rec1' })
  })

  it('describes a custom genre, mood and need, shows them in the review, and sends them', async () => {
    const { fetch } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Wall of Sound')
    expect(screen.queryByRole('textbox', { name: 'Describe genre' })).toBeNull()
    await user.click(tag('Genres', 'Rock'))
    await user.click(tag('Genres', 'Other'))
    await user.type(screen.getByRole('textbox', { name: 'Describe genre' }), 'Shoegaze')
    await user.click(tag('Moods', 'Other'))
    await user.type(screen.getByRole('textbox', { name: 'Describe mood' }), 'Hazy')
    await user.click(screen.getByRole('checkbox', { name: 'Other Woodwinds' }))
    await user.type(screen.getByRole('textbox', { name: 'Describe Other Woodwinds' }), 'oboe')
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(await screen.findByText('Rock, Shoegaze')).toBeInTheDocument()
    expect(screen.getByText('Hazy')).toBeInTheDocument()
    expect(screen.getByText('Other Woodwinds · oboe')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({
      title: 'Wall of Sound',
      needs: ['Other Woodwinds'],
      needNotes: { 'Other Woodwinds': 'oboe' },
      recordingId: 'rec1',
      genres: ['Rock', 'Other'],
      genreNote: 'Shoegaze',
      moods: ['Other'],
      moodNote: 'Hazy',
    })
  })

  it('drops a genre description when Other is unticked', async () => {
    const { fetch } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(tag('Genres', 'Other'))
    await user.type(screen.getByRole('textbox', { name: 'Describe genre' }), 'Shoegaze')
    await user.click(tag('Genres', 'Rock'))
    await user.click(tag('Genres', 'Other'))
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({ title: 'Night Bus', needs: ['Keys'], recordingId: 'rec1', genres: ['Rock'] })
  })

  it('asks before a fifth genre and leaves it unpicked when declined', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    page()
    const user = userEvent.setup()

    await toDetails(user)
    for (const genre of ['Indie', 'Folk', 'Lo-fi', 'Jazz']) await user.click(tag('Genres', genre))
    expect(confirm).not.toHaveBeenCalled()
    await user.click(tag('Genres', 'Rock'))
    expect(confirm).toHaveBeenCalledWith('Users may see a large number of genres as spam rather than accuracy. Pick anyway?')
    expect(tag('Genres', 'Rock')).not.toBeChecked()
    confirm.mockRestore()
  })

  it('needs an audio file before continuing', async () => {
    const { fetch } = page()
    const user = userEvent.setup({ applyAccept: false })

    expect(await screen.findByRole('button', { name: 'Continue' })).toBeDisabled()
    expect(screen.getByText('Audio files up to 100 MB.')).toBeInTheDocument()
    await user.upload(screen.getByLabelText('Choose an audio file'), new File(['x'], 'notes.txt', { type: 'text/plain' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_AUDIO)
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
  })

  it('requires a title and at least one need, and checks the BPM range', async () => {
    page()
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('BPM'), '500')
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(screen.getByText(TITLE_REQUIRED)).toBeInTheDocument()
    expect(screen.getByText(BPM_INVALID)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(NEEDS_REQUIRED)
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('heading', { name: 'Describe it' })).toBeInTheDocument()
  })

  it('keeps the details when going back and forth between steps', async () => {
    page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByLabelText('Title')).toHaveValue('  Porch Chords ')
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByText(/porch\.mp3/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
  })

  it('retries only the project creation when it fails after the upload', async () => {
    const { fetch, routes } = page({ 'POST /api/projects': envelope(404, 'Endpoint not found') })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Endpoint not found')

    routes['POST /api/projects'] = envelope(201, 'Project created', PROJECT)
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Your project is published' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/recordings/rec1/confirm')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/projects')).toHaveLength(2)
  })

  it('retries the upload when S3 refuses it', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    FakeXHR.statuses = [403]

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/upload failed/i)
    expect(calls(fetch, 'POST /api/projects')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Your project is published' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(2)
  })

  it('signs back in on the page when the session expired, then finishes publishing', async () => {
    const { fetch, routes } = page({ 'POST /api/projects': envelope(401, 'Not signed in') })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(SESSION_EXPIRED)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()

    routes['POST /api/auth/login'] = envelope(200, 'Signed in', ADA)
    routes['POST /api/projects'] = envelope(201, 'Project created', PROJECT)
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in and save' }))

    expect(await screen.findByRole('heading', { name: 'Your project is published' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
  })

  it('sends the contribution levels that were set, and shows them in the review', async () => {
    const { fetch } = page()
    const user = userEvent.setup()

    await toDetails(user)
    fireEvent.change(screen.getByRole('slider', { name: 'Effects' }), { target: { value: '3' } })
    await fillDetails(user)

    expect(summaryRow('Effects')).toBe('Heavy')
    expect(summaryRow('Post-processing')).toBe('Not stated')
    expect(summaryRow('AI')).toBe('Not stated')
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    const body = sentBody(fetch, 'POST /api/projects') as Record<string, unknown>
    expect(body.effects).toBe('Heavy')
    expect(body).not.toHaveProperty('postProcessing')
    expect(body).not.toHaveProperty('ai')
  })

  it('keeps the contribution levels when going back from review, and clears them for the next project', async () => {
    page()
    const user = userEvent.setup()

    await toDetails(user)
    fireEvent.change(screen.getByRole('slider', { name: 'Post-processing' }), { target: { value: '2' } })
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByRole('slider', { name: 'Post-processing' })).toHaveAttribute('aria-valuetext', 'Minimal')

    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Publish project' }))
    await user.click(await screen.findByRole('button', { name: 'Start another project' }))
    await toDetails(user)
    expect(screen.getByRole('slider', { name: 'Post-processing' })).toHaveAttribute('aria-valuetext', 'Not stated')
  })

  it('starts over with an empty form after publishing', async () => {
    page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    await user.click(await screen.findByRole('button', { name: 'Start another project' }))

    expect(await screen.findByRole('heading', { name: 'Start a project' })).toBeInTheDocument()
    expect(screen.getByLabelText('Choose an audio file')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
  })
})
