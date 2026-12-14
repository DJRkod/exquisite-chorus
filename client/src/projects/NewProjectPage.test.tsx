import { EDIT_NEEDS_TAG, STEM_NEEDS_PART } from '@exquisite-chorus/shared/messages'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { envelope, sentBody, type Routes } from '../test/fakeApi.ts'
import { FakeXHR, installMedia } from '../test/fakeMedia.ts'
import { renderApp } from '../test/renderApp.tsx'
import { SESSION_EXPIRED, TEXT_NOT_AUDIO } from '../recordings/upload.ts'
import { BPM_INVALID, LEAVE_PROMPT, NEEDS_REQUIRED, REPICK_NOTICE, TITLE_REQUIRED } from './NewProjectPage.tsx'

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
    'GET /api/limits/publish': envelope(200, 'OK', { limit: 20, remaining: 20, message: null }),
    ...routes,
  })
}

const tag = (list: 'Genres' | 'Moods', name: string) =>
  within(screen.getByRole('group', { name: list })).getByRole('checkbox', { name })

const mp3 = () => new File(['ID3-bytes'], 'porch.mp3', { type: 'audio/mpeg' })
/** A tiny Standard MIDI File: the header, then one track with a single note and the end of track. */
const MIDI = new Uint8Array([
  ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0],
  ...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 12],
  ...[0x00, 0x90, 0x3c, 0x40, 0x60, 0x80, 0x3c, 0x40, 0x00, 0xff, 0x2f, 0x00],
])
const midi = () => new File([MIDI], 'riff.mid', { type: 'audio/midi' })
const lyrics = () => new File(['Porch light on\nNobody home\n'], 'lyrics.txt', { type: 'text/plain' })

async function attach(user: User, ...files: File[]) {
  await user.upload(await screen.findByLabelText('Choose MIDI or text files'), files)
  for (const file of files) await screen.findByText(file.name)
}

/** Presigns rec1, rec2, … in turn, one per POST /api/recordings, and confirms each. */
function numberedUploads(count: number): Routes {
  let n = 0
  const routes: Routes = {
    'POST /api/recordings': () => {
      n += 1
      return envelope(201, 'Upload URL created', { recordingId: `rec${n}`, url: S3, fields: { key: `pending/u1/${n}` } })
    },
  }
  for (let i = 1; i <= count; i++) {
    routes[`POST /api/recordings/rec${i}/confirm`] = envelope(200, 'OK', { ...(confirmed.body as { data: object }).data, id: `rec${i}` })
  }
  return routes
}

type User = ReturnType<typeof userEvent.setup>

const flac = (name: string) => new File(['fLaC-bytes'], name, { type: 'audio/flac' })

/** The parts picker of one picked stem. */
const partsOf = (name: string) => screen.findByRole('group', { name: `What does ${name} play?` })

/** Picks a stem and labels it with each part given; with none, it stays unlabelled. */
async function pickStem(user: User, file: File = mp3(), parts: string[] = ['Guitar']) {
  await user.upload(await screen.findByLabelText('Choose stem files'), file)
  const picker = await partsOf(file.name)
  for (const part of parts) await user.click(within(picker).getByRole('checkbox', { name: part }))
}

/** Step 1 → step 2 with one labelled stem. */
async function toDetails(user: User) {
  await pickStem(user)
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

const FEED = 'Projects that need you'
/** The Feed, as a page New Project can be reached from and left for. */
const FEED_ROUTES: Routes = { 'GET /api/projects?matched=true': envelope(200, 'OK', []) }

const address = () => screen.getByTestId('address')
type Router = ReturnType<typeof renderApp>['router']
const browserBack = (router: Router) => act(() => router.navigate(-1))
const browserForward = (router: Router) => act(() => router.navigate(1))
const feedLink = () => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Feed' })

/** A reply held until the test lets it go. */
function held() {
  let release!: (reply: ReturnType<typeof envelope>) => void
  const reply = new Promise<ReturnType<typeof envelope>>((resolve) => {
    release = resolve
  })
  return { route: () => reply, release }
}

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

  it('uploads the stem, then publishes the project with it and every tag', async () => {
    const { fetch } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)

    // The review shows what will be published; needs are in picker order.
    expect(summaryRow('Stems')).toBe('Guitar: porch.mp3 · 0:03')
    expect(summaryRow('Finished mix')).toBe('None')
    expect(screen.getByText('G major')).toBeInTheDocument()
    expect(screen.getByText('Vocals, Bass')).toBeInTheDocument()
    expect(screen.getByText('Vocals or Bass')).toBeInTheDocument()
    expect(screen.getByText('Folk, Ambient')).toBeInTheDocument()
    expect(screen.getByText('Melancholy, Hopeful')).toBeInTheDocument()
    expect(summaryRow('Files')).toBe('None')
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
      stems: [{ recordingId: 'rec1', labels: ['Guitar'] }],
      description: 'Keep the strumming',
      bpm: 92,
      musicalKey: 'G major',
      genres: ['Folk', 'Ambient'],
      moods: ['Melancholy', 'Hopeful'],
    })
    expect(screen.getByRole('link', { name: 'Open the project' })).toHaveAttribute('href', '/projects/p1')
  })

  it('declares ALAC in the content type when the picked MP4 file holds ALAC', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    const box = (type: string, ...body: number[][]) => {
      const bytes = body.flat()
      return [0, 0, 0, 8 + bytes.length, ...[...type].map((c) => c.charCodeAt(0)), ...bytes]
    }
    const stsd = box('stsd', [0, 0, 0, 0, 0, 0, 0, 1], box('alac', new Array(28).fill(0)))
    const moov = box('moov', box('trak', box('mdia', box('minf', box('stbl', stsd)))))
    // A real .m4a starts with an ftyp box; the content check looks for it.
    const ftyp = box('ftyp', [...'M4A '].map((c) => c.charCodeAt(0)), [0, 0, 0, 0])
    await pickStem(user, new File([new Uint8Array([...ftyp, ...moov])], 'porch.m4a', { type: 'audio/mp4' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.type(await screen.findByLabelText('Title'), 'Night Bus')
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    expect(sentBody(fetch, 'POST /api/recordings')).toMatchObject({ contentType: 'audio/mp4;codecs=alac', name: 'porch.m4a' })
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
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({ title: 'Night Bus', needs: ['Keys'], stems: [{ recordingId: 'rec1', labels: ['Guitar'] }] })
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
    await user.click(screen.getByRole('checkbox', { name: 'Other woodwinds' }))
    await user.type(screen.getByRole('textbox', { name: 'Describe Other woodwinds' }), 'oboe')
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(await screen.findByText('Rock, Shoegaze')).toBeInTheDocument()
    expect(screen.getByText('Hazy')).toBeInTheDocument()
    expect(screen.getByText('Other woodwinds · oboe')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({
      title: 'Wall of Sound',
      needs: ['Other Woodwinds'],
      needNotes: { 'Other Woodwinds': ['oboe'] },
      stems: [{ recordingId: 'rec1', labels: ['Guitar'] }],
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
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({ title: 'Night Bus', needs: ['Keys'], stems: [{ recordingId: 'rec1', labels: ['Guitar'] }], genres: ['Rock'] })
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

  it('needs an audio stem before continuing, and says to bounce stems from the first beat', async () => {
    const { fetch } = page()
    const user = userEvent.setup({ applyAccept: false })

    expect(await screen.findByRole('button', { name: 'Continue' })).toBeDisabled()
    expect(screen.getByText(/bounce it from the song’s first beat/)).toBeInTheDocument()
    expect(screen.getByText('Audio files up to 100 MB each')).toBeInTheDocument()
    await user.upload(screen.getByLabelText('Choose stem files'), new File(['x'], 'notes.txt', { type: 'text/plain' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(TEXT_NOT_AUDIO)
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
  })

  it('publishes one of your saved recordings as a first stem, without uploading it', async () => {
    const saved = { id: 'b00000000000000000000009', ownerId: 'u1', name: 'porch take.flac', status: 'ready', contentType: 'audio/flac', size: 1024 * 1024, durationMs: 3200, outline: null, inProject: false, saved: true, createdAt: '2026-12-01T12:00:00.000Z' }
    const { fetch } = page({ 'GET /api/recordings': envelope(200, 'OK', [saved]) })
    const user = userEvent.setup()
    const stems = await screen.findByRole('group', { name: 'Stems' })
    await user.click(within(stems).getByRole('button', { name: 'Choose from your recordings' }))
    await user.click(await within(stems).findByRole('checkbox', { name: /porch take\.flac/ }))
    await user.click(within(stems).getByRole('button', { name: 'Add selected' }))
    await user.click(within(await partsOf('porch take.flac')).getByRole('checkbox', { name: 'Guitar' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('heading', { name: 'Describe it' })
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({ title: 'Night Bus', needs: ['Keys'], stems: [{ recordingId: saved.id, labels: ['Guitar'] }] })
  })

  it('publishes two labelled stems as version 1, in the order picked', async () => {
    const { fetch } = page(numberedUploads(2))
    const user = userEvent.setup()

    await pickStem(user, mp3(), ['Guitar', 'Vocals'])
    await pickStem(user, flac('bass.flac'), ['Bass'])
    await user.type(screen.getByLabelText('Name for bass.flac (optional)'), '  Fretless ')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('heading', { name: 'Describe it' })
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))

    await screen.findByRole('heading', { name: 'Check and publish' })
    const listed = within(screen.getByText('Stems', { selector: 'dt' }).nextElementSibling as HTMLElement).getAllByRole('listitem')
    expect(listed.map((item) => item.textContent)).toEqual(['Vocals, Guitar: porch.mp3 · 0:03', 'Fretless (Bass): bass.flac · 0:03'])
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    const presigns = calls(fetch, 'POST /api/recordings').map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)
    expect(presigns.map((body) => body.name)).toEqual(['porch.mp3', 'bass.flac'])
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({
      title: 'Night Bus',
      needs: ['Keys'],
      stems: [
        { recordingId: 'rec1', labels: ['Vocals', 'Guitar'] },
        { recordingId: 'rec2', labels: ['Bass'], name: 'Fretless' },
      ],
    })
  })

  it('keeps Continue unavailable while a stem has no part, and says why', async () => {
    const { router } = page()
    const user = userEvent.setup()

    await pickStem(user, mp3(), [])
    const next = screen.getByRole('button', { name: 'Continue' })
    expect(next).toBeDisabled()
    expect(next).toHaveAccessibleDescription(STEM_NEEDS_PART)

    // Nor can the address skip past it.
    await act(() => router.navigate('/projects/new?step=details'))
    expect(await screen.findByRole('heading', { name: 'Start a project' })).toBeInTheDocument()

    await user.click(within(await partsOf('porch.mp3')).getByRole('checkbox', { name: 'Guitar' }))
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
  })

  it('never offers studio work as what a stem plays', async () => {
    page()
    const user = userEvent.setup()

    await pickStem(user, mp3(), [])
    const parts = await partsOf('porch.mp3')
    expect(within(parts).getByRole('checkbox', { name: 'Guitar' })).toBeInTheDocument()
    for (const studio of ['Production', 'Mixing', 'Mastering']) {
      expect(within(parts).queryByRole('checkbox', { name: studio })).not.toBeInTheDocument()
    }
  })

  it('sends a finished mix with the studio work it shows, after the stems', async () => {
    const { fetch } = page(numberedUploads(3))
    const user = userEvent.setup()

    await pickStem(user)
    await user.upload(screen.getByLabelText('Choose a finished mix'), flac('master.flac'))
    const did = await screen.findByRole('group', { name: 'What does it show?' })
    // A finished mix must say what was done before moving on.
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveAccessibleDescription(EDIT_NEEDS_TAG)
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    await user.click(within(did).getByRole('checkbox', { name: 'Mixing' }))
    await user.click(within(did).getByRole('checkbox', { name: 'Mastering' }))
    await attach(user, midi())
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('heading', { name: 'Describe it' })
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))

    await screen.findByRole('heading', { name: 'Check and publish' })
    expect(summaryRow('Finished mix')).toBe('master.flac · 0:03 (Mixing, Mastering)')
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    const presigns = calls(fetch, 'POST /api/recordings').map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)
    expect(presigns.map((body) => body.name)).toEqual(['porch.mp3', 'master.flac', 'riff.mid'])
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({
      title: 'Night Bus',
      needs: ['Keys'],
      stems: [{ recordingId: 'rec1', labels: ['Guitar'] }],
      finishedMix: { recordingId: 'rec2', tags: ['Mixing', 'Mastering'] },
      attachmentIds: ['rec3'],
    })
  })

  it('retries from the second stem when its upload fails, keeping the first', async () => {
    const { fetch } = page(numberedUploads(3))
    const user = userEvent.setup()
    // The first stem reaches S3; the second is refused once.
    FakeXHR.statuses = [204, 403]

    await pickStem(user)
    await pickStem(user, flac('bass.flac'), ['Bass'])
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/upload failed/i)
    expect(calls(fetch, 'POST /api/projects')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    const presigns = calls(fetch, 'POST /api/recordings').map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)
    expect(presigns.map((body) => body.name)).toEqual(['porch.mp3', 'bass.flac', 'bass.flac'])
    expect(calls(fetch, 'POST /api/recordings/rec1/confirm')).toHaveLength(1)
    expect(sentBody(fetch, 'POST /api/projects')).toMatchObject({
      stems: [
        { recordingId: 'rec1', labels: ['Guitar'] },
        { recordingId: 'rec3', labels: ['Bass'] },
      ],
    })
  })

  it('warns about a stem much shorter than the others without holding it back', async () => {
    page()
    const user = userEvent.setup()

    const duration = vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(111)
    await pickStem(user)
    duration.mockReturnValue(12)
    await pickStem(user, flac('shaker.flac'), ['Percussion'])

    expect(await screen.findByText('shaker.flac is 0:12 long, but the longest stem is 1:51.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/shaker\.flac is 0:12 long/)).not.toBeInTheDocument()
  })

  it('uploads the stem and then each MIDI or text file, and publishes with every id', async () => {
    const { fetch } = page(numberedUploads(3))
    const user = userEvent.setup()

    await pickStem(user)
    await attach(user, midi(), lyrics())
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('heading', { name: 'Describe it' })
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(await screen.findByRole('heading', { name: 'Check and publish' })).toBeInTheDocument()
    expect(summaryRow('Files')).toBe('riff.mid, lyrics.txt')
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    const presigns = calls(fetch, 'POST /api/recordings').map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)
    expect(presigns.map((body) => [body.kind ?? 'audio', body.name])).toEqual([
      ['audio', 'porch.mp3'],
      ['midi', 'riff.mid'],
      ['text', 'lyrics.txt'],
    ])
    expect(FakeXHR.instances).toHaveLength(3)
    expect(sentBody(fetch, 'POST /api/projects')).toEqual({
      title: 'Night Bus',
      needs: ['Keys'],
      stems: [{ recordingId: 'rec1', labels: ['Guitar'] }],
      attachmentIds: ['rec2', 'rec3'],
    })
  })

  it('resumes at the file that failed, keeping the uploaded stem and files', async () => {
    const { fetch } = page(numberedUploads(4))
    const user = userEvent.setup()
    // The stem and the MIDI file reach S3; the lyrics are refused once.
    FakeXHR.statuses = [204, 204, 403]

    await pickStem(user)
    await attach(user, midi(), lyrics())
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/upload failed/i)
    expect(calls(fetch, 'POST /api/projects')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    await screen.findByRole('heading', { name: 'Your project is published' })
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(4)
    expect(calls(fetch, 'POST /api/recordings/rec1/confirm')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/recordings/rec2/confirm')).toHaveLength(1)
    expect(sentBody(fetch, 'POST /api/projects')).toMatchObject({ stems: [{ recordingId: 'rec1', labels: ['Guitar'] }], attachmentIds: ['rec2', 'rec4'] })
  })

  it('shows the file upload in the status line', async () => {
    page({ ...numberedUploads(2), 'POST /api/recordings/rec2/confirm': () => new Promise(() => {}) })
    const user = userEvent.setup()

    await pickStem(user)
    await attach(user, midi())
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByText('Uploading file 1 of 1… 100%')).toBeInTheDocument()
  })

  it('still needs a stem when only MIDI or text files are picked', async () => {
    page()
    const user = userEvent.setup()

    await attach(user, midi())
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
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
    expect(await screen.findByText('porch.mp3 · 0:03')).toBeInTheDocument()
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

  it('says when the daily publish limit is reached, before uploading anything', async () => {
    const limit = 'You’ve reached the limit of 20 new projects and versions a day. You can publish again in about 3 hours.'
    const { fetch } = page({ 'GET /api/limits/publish': envelope(200, 'OK', { limit: 20, remaining: 0, message: limit }) })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(limit)
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
    expect(FakeXHR.instances).toHaveLength(0)
    expect(calls(fetch, 'POST /api/projects')).toHaveLength(0)
    // The wait is hours, so nothing invites a retry now.
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publish project' })).toBeDisabled()
  })

  it('shows the wait without Retry when the daily upload limit refuses the upload', async () => {
    const limit = 'You’ve reached the limit of 50 uploads a day. You can upload again in about 2 hours.'
    page({ 'POST /api/recordings': envelope(429, limit) })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(limit)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publish project' })).toBeDisabled()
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
    expect(screen.getByLabelText('Choose stem files')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
  })
})

describe('Start a project across history, refresh and leaving', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it('walks the steps with browser Back and Forward, keeping the file and the details', async () => {
    const { router } = page()
    const user = userEvent.setup()

    await toDetails(user)
    expect(address()).toHaveTextContent('/projects/new?step=details')
    await user.type(screen.getByLabelText('Title'), 'Night Bus')

    await browserBack(router)
    expect(await screen.findByRole('heading', { name: 'Start a project' })).toBeInTheDocument()
    expect(screen.getByText('porch.mp3 · 0:03')).toBeInTheDocument()

    await browserForward(router)
    expect(await screen.findByLabelText('Title')).toHaveValue('Night Bus')
  })

  it('goes from review back to the details with every field kept', async () => {
    const { router } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    expect(address()).toHaveTextContent('/projects/new?step=review')

    await browserBack(router)
    expect(await screen.findByLabelText('Title')).toHaveValue('  Porch Chords ')
    expect(screen.getByLabelText('BPM')).toHaveValue('92')
    expect(tag('Genres', 'Folk')).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Bass' })).toBeChecked()
    expect(address()).toHaveTextContent(/^\/projects\/new\?step=details$/)
  })

  it('opens on the first step when a later step has nothing to show', async () => {
    page({}, '/projects/new?step=review')

    expect(await screen.findByRole('heading', { name: 'Start a project' })).toBeInTheDocument()
    await waitFor(() => expect(address()).toHaveTextContent(/^\/projects\/new$/))
    expect(screen.queryByText(REPICK_NOTICE)).not.toBeInTheDocument()
  })

  it('stays on the details with the error when going Forward to review with a cleared title', async () => {
    const { router } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await browserBack(router)
    await user.clear(await screen.findByLabelText('Title'))
    await browserForward(router)

    expect(await screen.findByText(TITLE_REQUIRED)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Describe it' })).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/projects\/new\?step=details$/)
  })

  it('steps back with the on-page buttons without leaving extra history', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { router } = page(FEED_ROUTES, '/')
    const user = userEvent.setup()

    await user.click(within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Start a project' }))
    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(address()).toHaveTextContent(/^\/projects\/new\?step=details$/)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(address()).toHaveTextContent(/^\/projects\/new$/)

    // One more Back leaves the page, rather than repeating a step.
    await browserBack(router)
    expect(await screen.findByRole('heading', { name: FEED })).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledWith(LEAVE_PROMPT)
  })

  it('shows an empty first step on browser Back after publishing', async () => {
    const { router } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    await screen.findByRole('heading', { name: 'Your project is published' })

    await browserBack(router)
    expect(await screen.findByRole('heading', { name: 'Start a project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Publish project' })).not.toBeInTheDocument()
  })

  it('restores every typed detail after a refresh and asks for the stems again', async () => {
    const first = page()
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Wall of Sound')
    await user.type(screen.getByLabelText('BPM'), '120')
    await user.selectOptions(screen.getByLabelText('Key'), 'D')
    await user.selectOptions(screen.getByLabelText('Major or minor'), 'minor')
    await user.click(tag('Genres', 'Other'))
    await user.type(screen.getByRole('textbox', { name: 'Describe genre' }), 'Shoegaze')
    await user.click(tag('Moods', 'Other'))
    await user.type(screen.getByRole('textbox', { name: 'Describe mood' }), 'Hazy')
    await user.click(screen.getByRole('checkbox', { name: 'Other woodwinds' }))
    await user.type(screen.getByRole('textbox', { name: 'Describe Other woodwinds' }), 'oboe')
    fireEvent.change(screen.getByRole('slider', { name: 'Effects' }), { target: { value: '3' } })
    await user.type(screen.getByLabelText(/note to contributors/i), 'Keep the hiss')
    first.unmount()
    first.fetch.mockRestore()

    page({}, '/projects/new?step=details')
    expect(await screen.findByText(REPICK_NOTICE)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Pick the stems, any finished mix and any MIDI or text files again to continue.')
    expect(screen.getByRole('heading', { name: 'Start a project' })).toBeInTheDocument()
    await waitFor(() => expect(address()).toHaveTextContent(/^\/projects\/new$/))

    await toDetails(user)
    expect(screen.queryByText(REPICK_NOTICE)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue('Wall of Sound')
    expect(screen.getByLabelText('BPM')).toHaveValue('120')
    expect(screen.getByLabelText('Key')).toHaveValue('D')
    expect(screen.getByLabelText('Major or minor')).toHaveValue('minor')
    expect(screen.getByRole('textbox', { name: 'Describe genre' })).toHaveValue('Shoegaze')
    expect(screen.getByRole('textbox', { name: 'Describe mood' })).toHaveValue('Hazy')
    expect(screen.getByRole('textbox', { name: 'Describe Other woodwinds' })).toHaveValue('oboe')
    expect(screen.getByRole('slider', { name: 'Effects' })).toHaveAttribute('aria-valuetext', 'Heavy')
    expect(screen.getByLabelText(/note to contributors/i)).toHaveValue('Keep the hiss')
  })

  it("does not show one user's draft to another user on the same tab", async () => {
    const first = page()
    const user = userEvent.setup()
    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    first.unmount()
    first.fetch.mockRestore()

    page({ 'GET /api/auth/me': envelope(200, 'OK', { ...ADA, id: 'u2', email: 'grace@example.com' }) })
    await toDetails(user)
    expect(screen.getByLabelText('Title')).toHaveValue('')
  })

  it.each([
    ['publishing', async (user: User) => {
      await fillDetails(user)
      await user.click(screen.getByRole('button', { name: 'Publish project' }))
      await screen.findByRole('heading', { name: 'Your project is published' })
    }],
    ['starting over', async (user: User) => {
      await fillDetails(user)
      await user.click(screen.getByRole('button', { name: 'Publish project' }))
      await user.click(await screen.findByRole('button', { name: 'Start another project' }))
    }],
  ])('forgets the details after %s', async (_after, finish) => {
    const first = page()
    const user = userEvent.setup()
    await toDetails(user)
    await finish(user)
    first.unmount()
    first.fetch.mockRestore()

    page()
    await screen.findByRole('heading', { name: 'Start a project' })
    expect(screen.queryByText(REPICK_NOTICE)).not.toBeInTheDocument()
    await toDetails(user)
    expect(screen.getByLabelText('Title')).toHaveValue('')
  })

  it('asks before leaving with typed details, and keeps them on Cancel', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    page(FEED_ROUTES)
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(feedLink())
    expect(confirm).toHaveBeenCalledWith(LEAVE_PROMPT)
    expect(screen.getByLabelText('Title')).toHaveValue('Night Bus')
    expect(address()).toHaveTextContent('/projects/new?step=details')

    confirm.mockReturnValue(true)
    await user.click(feedLink())
    expect(await screen.findByRole('heading', { name: FEED })).toBeInTheDocument()
  })

  it('brings the details back on the next visit after leaving', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    page(FEED_ROUTES)
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(feedLink())
    await screen.findByRole('heading', { name: FEED })
    await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Start a project' }))

    expect(await screen.findByText(REPICK_NOTICE)).toBeInTheDocument()
    await toDetails(user)
    expect(screen.getByLabelText('Title')).toHaveValue('Night Bus')
  })

  it.each([
    ['with nothing picked or typed', async () => {}],
    ['after publishing', async (user: User) => {
      await toDetails(user)
      await fillDetails(user)
      await user.click(screen.getByRole('button', { name: 'Publish project' }))
      await screen.findByRole('heading', { name: 'Your project is published' })
    }],
    ['after starting over', async (user: User) => {
      await toDetails(user)
      await fillDetails(user)
      await user.click(screen.getByRole('button', { name: 'Publish project' }))
      await user.click(await screen.findByRole('button', { name: 'Start another project' }))
      await screen.findByRole('heading', { name: 'Start a project' })
    }],
  ])('leaves without asking %s', async (_when, before: (user: User) => Promise<void>) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    page(FEED_ROUTES)
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Start a project' })

    await before(user)
    await user.click(feedLink())

    expect(await screen.findByRole('heading', { name: FEED })).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('never asks when moving between the steps', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { router } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(await screen.findByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Continue' }))
    await browserBack(router)
    await browserForward(router)

    expect(await screen.findByLabelText('Title')).toHaveValue('  Porch Chords ')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('asks when browser Back would leave with a file picked', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { router } = page(FEED_ROUTES, '/')
    const user = userEvent.setup()

    await user.click(within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Start a project' }))
    await pickStem(user)
    await browserBack(router)

    expect(confirm).toHaveBeenCalledWith(LEAVE_PROMPT)
    expect(screen.getByText('porch.mp3 · 0:03')).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/projects\/new$/)
  })

  it('has the browser ask before a refresh or close only while there is unsaved work', async () => {
    page()
    const user = userEvent.setup()
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }

    await screen.findByRole('heading', { name: 'Start a project' })
    expect(unload()).toBe(false)
    await pickStem(user)
    expect(unload()).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Remove porch.mp3' }))
    expect(unload()).toBe(false)
    await user.upload(screen.getByLabelText('Choose MIDI or text files'), lyrics())
    await screen.findByText('lyrics.txt')
    expect(unload()).toBe(true)
  })

  it('signs out without asking, even with unsaved work', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    page({ 'POST /api/auth/logout': { status: 204 } })
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: /Finish your unfinished tracks/ })).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/$/)
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('Publishing a new project once', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  /** Two clicks landing before React re-renders, as a fast double-click can. */
  const doubleClick = (button: HTMLElement) =>
    act(() => {
      button.click()
      button.click()
    })

  it('creates one project however fast Publish is clicked', async () => {
    const { fetch } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await doubleClick(screen.getByRole('button', { name: 'Publish project' }))

    expect(await screen.findByRole('heading', { name: 'Your project is published' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/recordings/rec1/confirm')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/projects')).toHaveLength(1)
  })

  it('sends one more create and no new upload for a fast double Retry', async () => {
    const { fetch, routes } = page({ 'POST /api/projects': envelope(404, 'Endpoint not found') })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    await screen.findByRole('alert')

    routes['POST /api/projects'] = envelope(201, 'Project created', PROJECT)
    await doubleClick(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Your project is published' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/projects')).toHaveLength(2)
  })

  it('still shows a publish that is running when coming back to review', async () => {
    const create = held()
    const { router } = page({ 'POST /api/projects': create.route })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    await screen.findByText('Publishing your project…')

    await browserBack(router)
    await user.click(await screen.findByRole('button', { name: 'Review' }))
    expect(await screen.findByText('Publishing your project…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publish project' })).toBeDisabled()

    await act(async () => create.release(envelope(201, 'Project created', PROJECT)))
    expect(await screen.findByRole('heading', { name: 'Your project is published' })).toBeInTheDocument()
  })

  it('shows a publish that failed while away when coming back to review', async () => {
    const create = held()
    const { router, fetch } = page({ 'POST /api/projects': create.route })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    await screen.findByText('Publishing your project…')

    await browserBack(router)
    await screen.findByRole('heading', { name: 'Describe it' })
    await act(async () => create.release(envelope(500, 'The server had a problem')))
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The server had a problem')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
  })
})

describe('A publish that outlives the step it started on', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it('keeps the details from changing while publishing', async () => {
    const create = held()
    const { router } = page({ 'POST /api/projects': create.route })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    await screen.findByText('Publishing your project…')
    await browserBack(router)

    expect(await screen.findByLabelText('Title')).toBeDisabled()
    expect(screen.getByLabelText('BPM')).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Bass' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Review' })).toBeEnabled()

    await act(async () => create.release(envelope(201, 'Project created', PROJECT)))
    expect(await screen.findByRole('heading', { name: 'Your project is published' })).toBeInTheDocument()
  })

  it('forgets the details when a publish finishes after leaving the page', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const create = held()
    page({ ...FEED_ROUTES, 'POST /api/projects': create.route })
    const user = userEvent.setup()

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    await screen.findByText('Publishing your project…')
    await user.click(feedLink())
    await screen.findByRole('heading', { name: FEED })
    await act(async () => create.release(envelope(201, 'Project created', PROJECT)))

    await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Start a project' }))
    await screen.findByRole('heading', { name: 'Start a project' })
    expect(screen.queryByText(REPICK_NOTICE)).not.toBeInTheDocument()
    await toDetails(user)
    expect(screen.getByLabelText('Title')).toHaveValue('')
  })

  it('drops a failed publish once the file is replaced', async () => {
    page()
    const user = userEvent.setup()
    FakeXHR.statuses = [403]

    await toDetails(user)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/upload failed/i)

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(await screen.findByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Remove porch.mp3' }))
    await toDetails(user)
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(await screen.findByRole('button', { name: 'Publish project' })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('BPM on a new project', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it.each(['1e', '-'])('shows the BPM error for %s', async (typed) => {
    page()
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('BPM'), typed)
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(screen.getByText(BPM_INVALID)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Describe it' })).toBeInTheDocument()
  })

  it.each([
    ['1e2', 100],
    [' 92 ', 92],
  ])('reviews and sends %j as the number %d', async (typed, bpm) => {
    const { fetch } = page()
    const user = userEvent.setup()

    await toDetails(user)
    await user.type(screen.getByLabelText('Title'), 'Night Bus')
    await user.type(screen.getByLabelText('BPM'), typed)
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(await screen.findByRole('heading', { name: 'Check and publish' })).toBeInTheDocument()
    expect(summaryRow('BPM')).toBe(String(bpm))
    await user.click(screen.getByRole('button', { name: 'Publish project' }))
    await screen.findByRole('heading', { name: 'Your project is published' })
    expect(sentBody(fetch, 'POST /api/projects')).toMatchObject({ bpm })
  })
})
