import { act, fireEvent, screen, within } from '@testing-library/react'
import { BASE_VERSION_DELETED } from '@exquisite-chorus/shared/messages'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FULL_AI_WARNING } from '../components/LevelSliders.tsx'
import { NOT_AUDIO, SESSION_EXPIRED, TEXT_NOT_AUDIO, TOO_LARGE } from '../recordings/upload.ts'
import { envelope, sentBody, type Routes } from '../test/fakeApi.ts'
import { FakeAudioContext, FakeXHR, installMedia } from '../test/fakeMedia.ts'
import { renderApp } from '../test/renderApp.tsx'

// Jordan plays Bass and Keys; every version needs Bass and Drums.
const JORDAN = { id: 'u-jordan', email: 'jordan@example.com', displayName: 'Jordan Hale', skills: ['Bass', 'Keys'] }
const S3 = 'https://bucket.s3.example.com/'
/** The server's reply to the later of two versions sent at once. */
const SAME_MOMENT = 'Someone sent a version at the same moment. Send again to add yours.'

const PROJECT = {
  id: 'p1',
  ownerId: 'u-maya',
  ownerDisplayName: 'Maya Okafor',
  title: 'Porch Song',
  description: null,
  bpm: 84,
  musicalKey: 'G major',
  genres: [],
  moods: [],
  needs: ['Bass', 'Drums'],
  status: 'open',
  currentVersion: 4,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
}

function ver(version: number, parentVersion: number | null, needs: string[] = ['Bass', 'Drums'], needNotes = {}) {
  return {
    id: `c${version}`,
    projectId: 'p1',
    contributorId: `u${version}`,
    contributorDisplayName: `Player ${version}`,
    version,
    note: null,
    recordingId: `r${version}`,
    createdAt: new Date(Date.UTC(2026, 10, version)).toISOString(),
    parentVersion,
    needs,
    needNotes,
  }
}

const VERSIONS = [ver(1, null), ver(2, 1), ver(3, 2), ver(4, 2)]

/** The versions with v3, the base the tests build on, needing `needs`. */
const baseNeeding = (needs: string[], needNotes = {}) => ({
  'GET /api/projects/p1/contributions': envelope(200, 'OK', [ver(1, null), ver(2, 1), ver(3, 2, needs, needNotes), ver(4, 2)]),
})

const presigned = envelope(201, 'Upload URL created', {
  recordingId: 'rec1',
  url: S3,
  fields: { key: 'pending/u-jordan/abc', 'Content-Type': 'audio/mpeg', Policy: 'p', 'X-Amz-Signature': 's' },
})
const confirmed = envelope(200, 'OK', {
  id: 'rec1',
  ownerId: 'u-jordan',
  status: 'ready',
  contentType: 'audio/mpeg',
  size: 9,
  durationMs: 3200,
  createdAt: '2026-12-01T12:00:00.000Z',
})
const CREATED = envelope(201, 'Contribution created', {
  ...ver(5, 3),
  contributorId: 'u-jordan',
  contributorDisplayName: 'Jordan Hale',
  recordingId: 'rec1',
})

function page(routes: Routes = {}, at = '/projects/p1/contribute?base=3') {
  return renderApp(at, {
    'GET /api/auth/me': envelope(200, 'OK', JORDAN),
    'GET /api/projects/p1': envelope(200, 'OK', PROJECT),
    'GET /api/projects/p1/contributions': envelope(200, 'OK', VERSIONS),
    'POST /api/recordings': presigned,
    'POST /api/recordings/rec1/confirm': confirmed,
    'POST /api/projects/p1/contributions': CREATED,
    'GET /api/limits/publish': envelope(200, 'OK', { limit: 20, remaining: 20, message: null }),
    ...routes,
  })
}

const mp3 = () => new File(['ID3-bytes'], 'my-mix.mp3', { type: 'audio/mpeg' })

/** A WAV that reports one byte over 100 MB without allocating it. */
function oversized() {
  const file = new File(['x'], 'huge.wav', { type: 'audio/wav' })
  Object.defineProperty(file, 'size', { value: 100 * 1024 * 1024 + 1 })
  return file
}

type User = ReturnType<typeof userEvent.setup>

async function pickMix(user: User, file: File = mp3()) {
  await user.upload(await screen.findByLabelText(/Choose an audio file/), file)
}

const send = () => screen.getByRole('button', { name: 'Send mix to Maya Okafor' })
const chip = (name: string) => screen.getByRole('button', { name })

const level = (name: string) => screen.getByRole('slider', { name })
const setLevel = (name: string, position: number) => fireEvent.change(level(name), { target: { value: String(position) } })
const bodies = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
  calls(fetch, key).map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)

const calls = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
  fetch.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key)

describe('Contribute', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it('asks for the whole mix, built on the chosen version', async () => {
    page()
    expect(await screen.findByRole('heading', { level: 1, name: 'Upload your mix' })).toBeInTheDocument()
    expect(screen.getByText(/Upload the whole song with your part added, not just your part on its own\./)).toHaveTextContent(
      'Maya Okafor hears it next to v3.',
    )
    expect(screen.getByRole('link', { name: '← Porch Song' })).toHaveAttribute('href', '/projects/p1?v=3')
  })

  it('offers the base version’s needs and the user’s other skills, preselecting the needs they play', async () => {
    page()
    const group = await screen.findByRole('group', { name: 'What did you add?' })
    const options = within(group).getAllByRole('button')
    expect(options.map((b) => b.textContent)).toEqual(['Bass', 'Drums', 'Keys'])
    expect(chip('Bass')).toHaveAttribute('aria-pressed', 'true')
    expect(chip('Drums')).toHaveAttribute('aria-pressed', 'false')
    expect(chip('Keys')).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows what you added as tiles, each with a corner tick box that adds no text', async () => {
    page()
    const group = await screen.findByRole('group', { name: 'What did you add?' })
    for (const button of within(group).getAllByRole('button')) {
      expect(button).toHaveClass('skill-tile')
      expect(button.querySelector('.tile-mark')).toHaveAttribute('aria-hidden', 'true')
      expect(button.querySelector('.tile-mark .icon')).not.toBeNull()
    }
    expect(group.closest('main')).toHaveClass('ct-wide')
  })

  it('preselects a cellist’s Other Strings without showing their description', async () => {
    page({
      'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, skills: ['Other Strings'], skillNotes: { 'Other Strings': 'cello' } }),
      ...baseNeeding(['Other Strings']),
    })
    const group = await screen.findByRole('group', { name: 'What did you add?' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Other strings'])
    expect(chip('Other strings')).toHaveAttribute('aria-pressed', 'true')
    expect(group).not.toHaveTextContent('cello')
  })

  it('preselects your instrument when it belongs to a family the project needs', async () => {
    page({
      'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, skills: ['Saxophone'] }),
      ...baseNeeding(['Woodwinds', 'Bass']),
    })
    const group = await screen.findByRole('group', { name: 'What did you add?' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Woodwinds', 'Bass', 'Saxophone'])
    expect(chip('Saxophone')).toHaveAttribute('aria-pressed', 'true')
    expect(chip('Woodwinds')).toHaveAttribute('aria-pressed', 'false')
    expect(chip('Bass')).toHaveAttribute('aria-pressed', 'false')
  })

  it('preselects the family you play when the project asks for one of its instruments', async () => {
    page({
      'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, skills: ['Woodwinds'] }),
      ...baseNeeding(['Saxophone']),
    })
    await screen.findByRole('group', { name: 'What did you add?' })
    expect(chip('Woodwinds')).toHaveAttribute('aria-pressed', 'true')
    expect(chip('Saxophone')).toHaveAttribute('aria-pressed', 'false')
  })

  it('preselects nothing when none of your skills fits, and still lets you pick a part', async () => {
    page({ 'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, skills: ['Banjo'] }) })
    const user = userEvent.setup()
    await screen.findByRole('group', { name: 'What did you add?' })
    for (const name of ['Bass', 'Drums', 'Banjo']) expect(chip(name)).toHaveAttribute('aria-pressed', 'false')
    await user.click(chip('Banjo'))
    expect(chip('Banjo')).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps Send unavailable until a file and at least one skill are chosen, and says what is missing', async () => {
    page()
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Upload your mix' })

    // Bass is preselected, so only the file is missing.
    const withoutMix = screen.getByRole('button', { name: 'Send to Maya Okafor' })
    expect(withoutMix).toBeDisabled()
    expect(withoutMix).toHaveAccessibleDescription('Choose your mix file to send it.')

    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await user.click(chip('Bass'))
    expect(send()).toBeDisabled()
    expect(send()).toHaveAccessibleDescription('Pick what you added.')

    await user.click(chip('Drums'))
    expect(send()).toBeEnabled()
    expect(screen.queryByText('Pick what you added.')).not.toBeInTheDocument()
  })

  it.each([
    ['an image', new File(['x'], 'cover.png', { type: 'image/png' }), NOT_AUDIO],
    ['a text file, pointing to the MIDI and text files', new File(['x'], 'notes.txt', { type: 'text/plain' }), TEXT_NOT_AUDIO],
    ['a text file renamed .wav', new File(['hello, this is not audio'], 'notaudio.wav', { type: 'audio/wav' }), TEXT_NOT_AUDIO],
    ['a file over 100 MB', oversized(), TOO_LARGE],
  ])('refuses %s before uploading', async (_label, file, message) => {
    const { fetch } = page()
    const user = userEvent.setup({ applyAccept: false })
    expect(await screen.findByText('Audio files up to 100 MB')).toBeInTheDocument()
    await pickMix(user, file)
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: 'Send to Maya Okafor' })).toBeDisabled()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
  })

  it('uploads the mix, then sends the contribution on the chosen version', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText('my-mix.mp3 · 0:03')
    await user.click(chip('Keys'))
    await user.type(screen.getByLabelText(/Note to Maya Okafor/), '  Walking bass in the verses ')
    await user.click(send())

    const heading = await screen.findByRole('heading', { level: 1, name: 'Your mix is on its way to Maya Okafor' })
    expect(heading).toHaveFocus()
    expect(screen.getByText(/Maya Okafor can now play it next to v3 of Porch Song\./)).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'My projects' })).toHaveAttribute('href', '/my')
    expect(sentBody(fetch, 'POST /api/recordings')).toEqual({ contentType: 'audio/mpeg', size: 9, name: 'my-mix.mp3' })
    expect(FakeXHR.instances).toHaveLength(1)
    expect(FakeXHR.instances[0].url).toBe(S3)
    expect(sentBody(fetch, 'POST /api/recordings/rec1/confirm')).toEqual({ durationMs: 3200 })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toEqual({
      recordingId: 'rec1',
      baseVersion: 3,
      skillsAdded: ['Bass', 'Keys'],
      needs: ['Drums'],
      needNotes: {},
      note: 'Walking bass in the verses',
    })
    expect(screen.getByRole('link', { name: 'Find another project' })).toHaveAttribute('href', '/')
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
    await pickMix(user, new File([new Uint8Array([...ftyp, ...moov])], 'lossless.m4a', { type: 'audio/mp4' }))
    await screen.findByText(/lossless\.m4a/)
    await user.click(send())

    await screen.findByRole('heading', { level: 1, name: 'Your mix is on its way to Maya Okafor' })
    expect(sentBody(fetch, 'POST /api/recordings')).toMatchObject({ contentType: 'audio/mp4;codecs=alac', name: 'lossless.m4a' })
  })

  it('leaves the note out when it is blank, and opens the new version from the confirmation', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await user.click(send())

    await user.click(await screen.findByRole('link', { name: 'Back to Porch Song' }))
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toEqual({
      recordingId: 'rec1',
      baseVersion: 3,
      skillsAdded: ['Bass'],
      needs: ['Drums'],
      needNotes: {},
    })
    expect(screen.getByTestId('address')).toHaveTextContent('/projects/p1?v=5')
  })

  it('sends the contribution levels that were set and leaves out the one that was not', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    setLevel('Post-processing', 3)
    setLevel('Effects', 2)
    await user.click(send())

    await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toEqual({
      recordingId: 'rec1',
      baseVersion: 3,
      skillsAdded: ['Bass'],
      needs: ['Drums'],
      needNotes: {},
      postProcessing: 'Lightly Corrected',
      effects: 'Light',
    })
  })

  it('asks before sending full AI, keeps the earlier step when declined, and sends Full once accepted', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { fetch } = page()
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    setLevel('AI', 2)
    setLevel('AI', 4)
    expect(confirm).toHaveBeenCalledWith(FULL_AI_WARNING)
    expect(level('AI')).toHaveAttribute('aria-valuetext', 'Minimal')

    confirm.mockReturnValue(true)
    setLevel('AI', 4)
    expect(level('AI')).toHaveAttribute('aria-valuetext', 'Full')
    await user.click(send())

    await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({ ai: 'Full' })
    confirm.mockRestore()
  })

  it('locks the levels while the mix uploads', async () => {
    page({ 'POST /api/recordings': () => new Promise(() => {}) })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await user.click(send())

    expect(await screen.findByText(/Uploading your mix/)).toBeInTheDocument()
    for (const name of ['Post-processing', 'Effects', 'AI']) expect(level(name)).toBeDisabled()
    expect(within(screen.getByRole('group', { name: 'Your version will need' })).getByRole('checkbox', { name: 'Drums' })).toBeDisabled()
  })

  it('says when the daily publish limit is reached, before uploading anything', async () => {
    const limit = 'You’ve reached the limit of 20 new projects and versions a day. You can publish again in about 3 hours.'
    const { fetch } = page({ 'GET /api/limits/publish': envelope(200, 'OK', { limit: 20, remaining: 0, message: limit }) })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix.mp3/)
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(limit)
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
    expect(FakeXHR.instances).toHaveLength(0)
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(0)
    // The wait is hours, so nothing invites a retry now.
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(send()).toBeDisabled()
  })

  it.each([
    ['the upload', 'POST /api/recordings', 'You’ve reached the limit of 50 uploads a day. You can upload again in about 2 hours.'],
    [
      'the new version',
      'POST /api/projects/p1/contributions',
      'You’ve reached the limit of 20 new projects and versions a day. You can publish again in about 2 hours.',
    ],
  ])('shows the wait without Retry when the daily limit refuses %s', async (_what, route, message) => {
    page({ [route]: envelope(429, message) })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix.mp3/)
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(send()).toBeDisabled()
  })

  it('names no one to send to when the owner adds to their own project', async () => {
    page({ 'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, id: 'u-maya', displayName: 'Maya Okafor' }) })
    const user = userEvent.setup()
    expect(await screen.findByText(/It becomes a new version built on v3\./)).toBeInTheDocument()
    expect(within(screen.getByRole('main')).queryByText(/Maya Okafor/)).not.toBeInTheDocument()
    expect(screen.getByLabelText(/^Note/)).toBeInTheDocument()
    await pickMix(user)
    await screen.findByText(/my-mix.mp3/)
    await user.click(screen.getByRole('button', { name: 'Send mix' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Your mix is now v5' })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).queryByText(/Maya Okafor/)).not.toBeInTheDocument()
  })

  it('still uploads when the publish limit check fails, leaving the server to decide', async () => {
    const { fetch } = page({ 'GET /api/limits/publish': envelope(500, 'Something went wrong on the server') })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix.mp3/)
    await user.click(send())

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
  })

  it('sends one upload and one contribution however fast Send is clicked', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix.mp3/)
    // Two clicks landing before React re-renders, as a fast double-click can.
    const button = send()
    act(() => {
      button.click()
      button.click()
    })

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(1)
  })

  it('retries only the contribution when it fails after the upload', async () => {
    const { fetch, routes } = page({
      'POST /api/projects/p1/contributions': envelope(409, SAME_MOMENT),
    })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(SAME_MOMENT)
    routes['POST /api/projects/p1/contributions'] = CREATED
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/recordings/rec1/confirm')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(2)
  })

  it.each([
    ['the project is closed', envelope(409, 'This project is closed')],
    ['the base version is gone', envelope(404, 'Base version not found')],
    ['the base version was deleted', envelope(409, BASE_VERSION_DELETED)],
  ])('says so without offering Retry when %s', async (_label, reply) => {
    page({ 'POST /api/projects/p1/contributions': reply })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent((reply.body as { message: string }).message)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('sends the same levels again on Retry after a failed send', async () => {
    const { fetch, routes } = page({
      'POST /api/projects/p1/contributions': envelope(409, SAME_MOMENT),
    })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    setLevel('Effects', 3)
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(SAME_MOMENT)
    routes['POST /api/projects/p1/contributions'] = CREATED
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })
    expect(bodies(fetch, 'POST /api/projects/p1/contributions').map((body) => body.effects)).toEqual(['Heavy', 'Heavy'])
  })

  it('signs back in on the page when the session expired, then finishes sending', async () => {
    const { fetch, routes } = page({ 'POST /api/projects/p1/contributions': envelope(401, 'Not signed in') })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(SESSION_EXPIRED)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()

    routes['POST /api/auth/login'] = envelope(200, 'Signed in', JORDAN)
    routes['POST /api/projects/p1/contributions'] = CREATED
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in and send' }))

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(2)
  })

  it('starts over with a new upload when the file is replaced after a failed send', async () => {
    let presigns = 0
    const { fetch } = page({
      'POST /api/recordings': () => {
        presigns += 1
        return presigns === 1
          ? presigned
          : envelope(201, 'Upload URL created', { recordingId: 'rec2', url: S3, fields: { key: 'pending/u-jordan/def' } })
      },
      'POST /api/recordings/rec2/confirm': envelope(200, 'OK', { ...(confirmed.body as { data: object }).data, id: 'rec2' }),
      'POST /api/projects/p1/contributions': (init) =>
        JSON.parse(String(init.body)).recordingId === 'rec2' ? CREATED : envelope(500, 'Server error'),
    })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await user.click(send())
    expect(await screen.findByRole('alert')).toHaveTextContent('Server error')

    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await pickMix(user, new File(['ID3-other'], 'second-take.mp3', { type: 'audio/mpeg' }))
    await screen.findByText(/second-take\.mp3/)
    await user.click(send())

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(2)
    const contributions = calls(fetch, 'POST /api/projects/p1/contributions')
    expect(contributions).toHaveLength(2)
    expect(JSON.parse(String(contributions[1][1]?.body))).toMatchObject({ recordingId: 'rec2' })
  })

  it('resumes a failed upload from the step that failed when Retry is pressed', async () => {
    let confirms = 0
    const { fetch } = page({
      'POST /api/recordings/rec1/confirm': () => {
        confirms += 1
        return confirms === 1 ? envelope(500, 'Server error') : confirmed
      },
    })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent('Server error')
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(FakeXHR.instances).toHaveLength(1)
    expect(calls(fetch, 'POST /api/recordings/rec1/confirm')).toHaveLength(2)
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({ recordingId: 'rec1' })
  })

  it('says the project is closed instead of offering the upload', async () => {
    const { fetch } = page({ 'GET /api/projects/p1': envelope(200, 'OK', { ...PROJECT, status: 'closed' }) })
    expect(await screen.findByRole('heading', { level: 1, name: 'This project is closed' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Porch Song' })).toHaveAttribute('href', '/projects/p1?v=3')
    expect(screen.queryByLabelText(/Choose an audio file/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Send/ })).not.toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
  })

  it.each([
    ['a version the project does not have', '/projects/p1/contribute?base=7', {}, 'Version not found'],
    [
      'a project that does not exist',
      '/projects/p1/contribute?base=3',
      { 'GET /api/projects/p1': envelope(404, 'Project not found') },
      'Project not found',
    ],
    [
      'a malformed project id',
      '/projects/p1/contribute?base=3',
      { 'GET /api/projects/p1': envelope(400, 'Invalid project id') },
      'Project not found',
    ],
  ])('shows not found for %s', async (_label, at, routes, heading) => {
    page(routes, at)
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Send/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('counts an emoji as one character of the note, and sends no note with nothing visible', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    const note = screen.getByLabelText(/Note to Maya Okafor/)
    fireEvent.change(note, { target: { value: '🎸'.repeat(501) } })
    expect(note).toHaveValue('🎸'.repeat(500))
    fireEvent.change(note, { target: { value: ' \u200B\u2060 ' } })
    await user.click(send())
    await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).not.toHaveProperty('note')
  })

  it('names the missing version only when the link gives a real version number', async () => {
    page({}, '/projects/p1/contribute?base=7')
    expect(await screen.findByText('Porch Song has no v7.')).toBeInTheDocument()
  })

  it.each([
    ['no version', '/projects/p1/contribute'],
    ['a version that is not a number', '/projects/p1/contribute?base=abc'],
  ])('asks you to pick a version when the link has %s', async (_label, at) => {
    page({}, at)
    expect(await screen.findByRole('heading', { level: 1, name: 'Version not found' })).toBeInTheDocument()
    expect(screen.getByText('Pick a version on Porch Song to add your part to.')).toBeInTheDocument()
    expect(screen.queryByText(/has no v/)).not.toBeInTheDocument()
  })
})

describe('Contribute mixer', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  const flac = (name: string) => new File(['fLaC-bytes'], name, { type: 'audio/flac' })
  const mixer = () => screen.findByRole('region', { name: 'Mixer' })
  const trackLabels = () =>
    within(screen.getByRole('region', { name: 'Mixer' }))
      .queryAllByRole('slider')
      .map((s) => s.getAttribute('aria-label'))
  const ctx = () => FakeAudioContext.instances[0]

  function mixPage(base: number) {
    return page(
      {
        [`GET /api/recordings/r${base}/playback-url`]: envelope(200, 'OK', { url: `https://s3/r${base}`, expiresAt: 'x' }),
        [`GET https://s3/r${base}`]: { status: 200, body: 'base' },
      },
      `/projects/p1/contribute?base=${base}`,
    )
  }

  async function tryPart(user: User, file: File, base: number) {
    await user.upload(within(await mixer()).getByLabelText(`Try a part over v${base}`), file)
  }

  const uploads = (fetch: ReturnType<typeof renderApp>['fetch']) => [
    ...calls(fetch, 'POST /api/recordings'),
    ...FakeXHR.instances,
  ]

  it('plays the base version alone until a part is picked, and says the preview uploads nothing', async () => {
    mixPage(1)
    const panel = await mixer()
    expect(trackLabels()).toEqual(['Volume for v1 · Player 1'])
    expect(within(panel).getByText(/The preview plays here and uploads nothing\./)).toBeInTheDocument()
  })

  it('adds a picked part as a track, and lowering it changes only its volume', async () => {
    const user = userEvent.setup()
    mixPage(1)
    await tryPart(user, flac('Dm87 5 Bass.flac'), 1)
    expect(trackLabels()).toEqual(['Volume for v1 · Player 1', 'Volume for Dm87 5 Bass.flac'])

    await user.click(within(await mixer()).getByRole('button', { name: 'Play mix' }))
    await screen.findByRole('button', { name: 'Stop mix' })
    fireEvent.change(screen.getByRole('slider', { name: 'Volume for Dm87 5 Bass.flac' }), { target: { value: '20' } })
    expect(ctx().gains.map((g) => g.gain.value)).toEqual([1, 0.2])
  })

  it('never makes the Your mix file a mixer track', async () => {
    const user = userEvent.setup()
    mixPage(3)
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    expect(trackLabels()).toEqual(['Volume for v3 · Player 3'])
  })

  it('plays v2 and the picked demo part together without uploading or fetching the part', async () => {
    const user = userEvent.setup()
    const { fetch } = mixPage(2)
    await tryPart(user, flac('demo part.flac'), 2)
    expect(trackLabels()).toEqual(['Volume for v2 · Player 2', 'Volume for demo part.flac'])

    await user.click(within(await mixer()).getByRole('button', { name: 'Play mix' }))
    await screen.findByRole('button', { name: 'Stop mix' })

    expect(ctx().sources).toHaveLength(2)
    expect(uploads(fetch)).toHaveLength(0)
    const fetched = fetch.mock.calls.map(([url]) => String(url))
    expect(fetched.filter((url) => !url.startsWith('/api/') && url !== 'https://s3/r2')).toEqual([])
  })

  it('replaces the part when another is picked, stopping playback', async () => {
    const user = userEvent.setup()
    const { fetch } = mixPage(1)
    await tryPart(user, flac('first.flac'), 1)
    await user.click(within(await mixer()).getByRole('button', { name: 'Play mix' }))
    await screen.findByRole('button', { name: 'Stop mix' })

    await tryPart(user, flac('second.flac'), 1)

    expect(trackLabels()).toEqual(['Volume for v1 · Player 1', 'Volume for second.flac'])
    expect(await screen.findByRole('button', { name: 'Play mix' })).toBeEnabled()
    for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
    expect(uploads(fetch)).toHaveLength(0)
  })
})

describe('Contribute: the new version’s needs', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  const needsGroup = () => screen.findByRole('group', { name: 'Your version will need' })
  const willNeed = async () =>
    within(await needsGroup()).queryAllByRole('checkbox', { checked: true }).map((box) => box.closest('label')!.textContent)
  const tick = async (user: User, name: string) => user.click(within(await needsGroup()).getByRole('checkbox', { name }))

  it('starts from the base version’s needs minus the part you add', async () => {
    page()
    await screen.findByRole('group', { name: 'What did you add?' })
    expect(chip('Bass')).toHaveAttribute('aria-pressed', 'true')
    expect(await willNeed()).toEqual(['Drums'])
  })

  it('lets a family member fill a family need, leaving nothing needed', async () => {
    page({
      'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, skills: ['Saxophone'] }),
      ...baseNeeding(['Woodwinds']),
    })
    await screen.findByRole('group', { name: 'What did you add?' })
    expect(chip('Saxophone')).toHaveAttribute('aria-pressed', 'true')
    expect(await willNeed()).toEqual([])
    expect(screen.getByText('Your version will need nothing more.')).toBeInTheDocument()
  })

  it('sends the needs you add and leaves out the ones you remove', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await tick(user, 'Vocals')
    await tick(user, 'Drums')
    await user.click(send())
    await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({ needs: ['Vocals'], needNotes: {} })
  })

  it('puts a filled need back when its part is unticked, but keeps your removals', async () => {
    page({ ...baseNeeding(['Bass', 'Drums', 'Vocals']) })
    const user = userEvent.setup()
    await screen.findByRole('group', { name: 'What did you add?' })
    expect(await willNeed()).toEqual(['Vocals', 'Drums'])
    await tick(user, 'Drums')
    await user.click(chip('Bass'))
    expect(await willNeed()).toEqual(['Vocals', 'Bass'])
  })

  it('offers the base version’s needs, not needs only another branch has', async () => {
    page({
      'GET /api/projects/p1': envelope(200, 'OK', { ...PROJECT, needs: ['Vocals', 'Drums'] }),
      ...baseNeeding(['Drums']),
    })
    const group = await screen.findByRole('group', { name: 'What did you add?' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Drums', 'Bass', 'Keys'])
  })

  it('keeps the base version’s descriptions of the needs it keeps', async () => {
    const { fetch } = page({ ...baseNeeding(['Bass', 'Other Strings'], { 'Other Strings': 'cello' }) })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    expect(within(await needsGroup()).getByRole('textbox')).toHaveValue('cello')
    await user.click(send())
    await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({
      needs: ['Other Strings'],
      needNotes: { 'Other Strings': 'cello' },
    })
  })

  it('sends a description edited for the new version', async () => {
    const { fetch } = page({ ...baseNeeding(['Bass', 'Other Strings'], { 'Other Strings': 'cello' }) })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    const box = within(await needsGroup()).getByRole('textbox')
    await user.clear(box)
    await user.type(box, 'viola')
    await user.click(send())
    await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({ needNotes: { 'Other Strings': 'viola' } })
  })

  it('sends the same needs again on Retry after a failed send', async () => {
    const { fetch, routes } = page({
      'POST /api/projects/p1/contributions': envelope(409, SAME_MOMENT),
    })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await tick(user, 'Vocals')
    await user.click(send())
    expect(await screen.findByRole('alert')).toHaveTextContent(SAME_MOMENT)
    routes['POST /api/projects/p1/contributions'] = CREATED
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })
    const sent = bodies(fetch, 'POST /api/projects/p1/contributions').map((body) => body.needs)
    expect(sent).toEqual([['Drums', 'Vocals'], ['Drums', 'Vocals']])
  })
})

describe('Contribute: MIDI and text files', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  /** A tiny Standard MIDI File: the header, then one track with a single note and the end of track. */
  const MIDI = new Uint8Array([
    ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0],
    ...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 12],
    ...[0x00, 0x90, 0x3c, 0x40, 0x60, 0x80, 0x3c, 0x40, 0x00, 0xff, 0x2f, 0x00],
  ])
  const midi = (name = 'bassline.mid') => new File([MIDI], name, { type: 'audio/midi' })
  const lyrics = () => new File(['Verse one\nDown by the porch\n'], 'lyrics.txt', { type: 'text/plain' })
  const sendNoMix = () => screen.getByRole('button', { name: 'Send to Maya Okafor' })

  /** Presigns rec1, rec2, … in turn, one per POST /api/recordings. */
  function presignInTurn() {
    let n = 0
    return () => {
      n += 1
      return envelope(201, 'Upload URL created', { recordingId: `rec${n}`, url: S3, fields: { key: `pending/u-jordan/${n}` } })
    }
  }
  const confirmedAs = (id: string) => envelope(200, 'OK', { ...(confirmed.body as { data: object }).data, id })
  const filePage = (routes: Routes = {}) =>
    page({
      'POST /api/recordings': presignInTurn(),
      'POST /api/recordings/rec2/confirm': confirmedAs('rec2'),
      'POST /api/recordings/rec3/confirm': confirmedAs('rec3'),
      ...routes,
    })

  async function attach(user: User, ...files: File[]) {
    await user.upload(await screen.findByLabelText('Choose MIDI or text files'), files)
    for (const file of files) await screen.findByText(file.name)
  }

  it('sends MIDI files without a mix when MIDI is what you added', async () => {
    const { fetch } = filePage({
      'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, skills: ['MIDI'] }),
      ...baseNeeding(['MIDI', 'Drums']),
    })
    const user = userEvent.setup()
    await screen.findByRole('group', { name: 'What did you add?' })
    expect(chip('MIDI')).toHaveAttribute('aria-pressed', 'true')
    await attach(user, midi())

    expect(sendNoMix()).toBeEnabled()
    await user.click(sendNoMix())

    expect(await screen.findByRole('heading', { level: 1, name: 'Your version is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'GET /api/limits/publish')).toHaveLength(1)
    expect(sentBody(fetch, 'POST /api/recordings')).toEqual({
      kind: 'midi',
      contentType: 'audio/midi',
      size: MIDI.length,
      name: 'bassline.mid',
    })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toEqual({
      attachmentIds: ['rec1'],
      baseVersion: 3,
      skillsAdded: ['MIDI'],
      needs: ['Drums'],
      needNotes: {},
    })
  })

  it('lets lyrics go without a mix when Lyrics is what you added', async () => {
    page({
      'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, skills: ['Lyrics'] }),
      ...baseNeeding(['Lyrics']),
    })
    const user = userEvent.setup()
    await attach(user, lyrics())
    expect(sendNoMix()).toBeEnabled()
  })

  it('asks for a mix when the files don’t match what you added', async () => {
    page()
    const user = userEvent.setup()
    await screen.findByRole('group', { name: 'What did you add?' })
    expect(chip('Bass')).toHaveAttribute('aria-pressed', 'true')
    await attach(user, midi())

    expect(sendNoMix()).toBeDisabled()
    expect(sendNoMix()).toHaveAccessibleDescription(
      'A version needs an audio mix, unless the part you added is MIDI or Lyrics and you attach only those files.',
    )
  })

  it('checks the daily publish limit before uploading files sent without a mix', async () => {
    const limit = 'You’ve reached the limit of 20 new projects and versions a day. You can publish again in about 3 hours.'
    const { fetch } = page({
      'GET /api/auth/me': envelope(200, 'OK', { ...JORDAN, skills: ['MIDI'] }),
      ...baseNeeding(['MIDI']),
      'GET /api/limits/publish': envelope(200, 'OK', { limit: 20, remaining: 0, message: limit }),
    })
    const user = userEvent.setup()
    await attach(user, midi())
    await user.click(sendNoMix())

    expect(await screen.findByRole('alert')).toHaveTextContent(limit)
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
  })

  it('uploads the mix and then each file, showing which file is uploading, and sends every id', async () => {
    let finish!: () => void
    const midiConfirm = new Promise<ReturnType<typeof envelope>>((resolve) => {
      finish = () => resolve(confirmedAs('rec2'))
    })
    const { fetch } = filePage({ 'POST /api/recordings/rec2/confirm': () => midiConfirm })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await attach(user, midi())
    await user.click(send())

    expect(await screen.findByText('Uploading file 1 of 1… 100%')).toBeInTheDocument()
    expect(screen.getByLabelText('Choose MIDI or text files')).toBeDisabled()
    await act(async () => finish())

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(bodies(fetch, 'POST /api/recordings')).toEqual([
      { contentType: 'audio/mpeg', size: 9, name: 'my-mix.mp3' },
      { kind: 'midi', contentType: 'audio/midi', size: MIDI.length, name: 'bassline.mid' },
    ])
    expect(FakeXHR.instances).toHaveLength(2)
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({ recordingId: 'rec1', attachmentIds: ['rec2'] })
  })

  it('sends again on Retry without uploading any file twice when the version fails', async () => {
    const { fetch, routes } = filePage({ 'POST /api/projects/p1/contributions': envelope(409, SAME_MOMENT) })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await attach(user, midi())
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(SAME_MOMENT)
    routes['POST /api/projects/p1/contributions'] = CREATED
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(2)
    expect(calls(fetch, 'POST /api/recordings/rec1/confirm')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/recordings/rec2/confirm')).toHaveLength(1)
    expect(bodies(fetch, 'POST /api/projects/p1/contributions').map((body) => body.attachmentIds)).toEqual([['rec2'], ['rec2']])
  })

  it('resumes at the file that failed, keeping the uploaded mix', async () => {
    const { fetch } = filePage()
    const user = userEvent.setup()
    // The mix reaches S3; the MIDI file is refused.
    FakeXHR.statuses = [204, 403]
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await attach(user, midi())
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(/upload failed/i)
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(bodies(fetch, 'POST /api/recordings').map((body) => body.kind ?? 'audio')).toEqual(['audio', 'midi', 'midi'])
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({ recordingId: 'rec1', attachmentIds: ['rec3'] })
  })

  it('leaves out a removed file after a failed send', async () => {
    const { fetch, routes } = filePage({ 'POST /api/projects/p1/contributions': envelope(409, SAME_MOMENT) })
    const user = userEvent.setup()
    await pickMix(user)
    await screen.findByText(/my-mix\.mp3/)
    await attach(user, midi())
    await user.click(send())
    expect(await screen.findByRole('alert')).toHaveTextContent(SAME_MOMENT)

    routes['POST /api/projects/p1/contributions'] = CREATED
    await user.click(screen.getByRole('button', { name: 'Remove bassline.mid' }))
    await user.click(send())

    expect(await screen.findByRole('heading', { name: 'Your mix is on its way to Maya Okafor' })).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(2)
    expect(bodies(fetch, 'POST /api/projects/p1/contributions')[1]).not.toHaveProperty('attachmentIds')
  })

  it('says when the base version has no audio to play', async () => {
    page({
      'GET /api/projects/p1/contributions': envelope(200, 'OK', [
        ver(1, null),
        ver(2, 1),
        { ...ver(3, 2), recordingId: null },
        ver(4, 2),
      ]),
    })
    const mixer = await screen.findByRole('region', { name: 'Mixer' })
    expect(within(mixer).getByText('v3 has no audio to play, so only the part you try plays here.')).toBeInTheDocument()
  })
})
