import { act, fireEvent, screen, within } from '@testing-library/react'
import {
  BASE_VERSION_DELETED,
  EDIT_NEEDS_TAG,
  NEEDS_A_FILE,
  STEM_NEEDS_PART,
} from '@exquisite-chorus/shared/messages'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION_EXPIRED } from '../recordings/upload.ts'
import { envelope, sentBody, type Routes } from '../test/fakeApi.ts'
import { FakeAudioContext, FakeXHR, fakeBuffer, installMedia } from '../test/fakeMedia.ts'
import { renderApp } from '../test/renderApp.tsx'

// Jo builds on v3 of Ana's Copper Wire, which plays Ana's Guitar and Vocals,
// Kai's Bass and Maya's Drums, every stem 1:51 long.
const JO = { id: 'u-jo', email: 'jo@example.com', displayName: 'Jo', skills: ['Percussion', 'Mixing'] }
const S3 = 'https://bucket.s3.example.com/'
/** The server's reply to the later of two versions sent at once. */
const SAME_MOMENT = 'Someone sent a version at the same moment. Send again to add yours.'

const GUITAR = 'a00000000000000000000001'
const VOCALS = 'a00000000000000000000002'
const BASS = 'a00000000000000000000003'
const DRUMS = 'a00000000000000000000004'

const PROJECT = {
  id: 'p1',
  ownerId: 'u-ana',
  ownerDisplayName: 'Ana',
  title: 'Copper Wire',
  description: null,
  bpm: 84,
  musicalKey: 'G major',
  genres: [],
  moods: [],
  needs: ['Percussion', 'Mixing', 'Keys'],
  status: 'open',
  stems: true,
  currentVersion: 4,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
}

function stem(recordingId: string, label: string, player: string, addedIn: number, volume = 1) {
  return {
    recordingId,
    labels: [label],
    name: null,
    playerId: `u-${player.toLowerCase()}`,
    playerDisplayName: player,
    addedIn,
    edits: [],
    replaces: null,
    volume,
    muted: false,
    contentType: 'audio/wav',
    durationMs: 111_000,
  }
}

const V1_STEMS = [stem(GUITAR, 'Guitar', 'Ana', 1), stem(VOCALS, 'Vocals', 'Ana', 1)]
const V3_STEMS = [...V1_STEMS, stem(BASS, 'Bass', 'Kai', 2, 0.8), stem(DRUMS, 'Drums', 'Maya', 3, 0.6)]

function ver(version: number, parentVersion: number | null, stems: unknown[], needs = ['Percussion', 'Mixing', 'Keys']) {
  return {
    id: `c${version}`,
    projectId: 'p1',
    contributorId: `u${version}`,
    contributorDisplayName: `Player ${version}`,
    version,
    note: null,
    recordingId: null,
    stems,
    finishedMix: null,
    createdAt: new Date(Date.UTC(2026, 10, version)).toISOString(),
    parentVersion,
    needs,
    needNotes: {},
  }
}

const VERSIONS = [ver(1, null, V1_STEMS), ver(2, 1, V3_STEMS.slice(0, 3)), ver(3, 2, V3_STEMS), ver(4, 2, V3_STEMS.slice(0, 3))]

const withBase = (base: object) => ({
  'GET /api/projects/p1/contributions': envelope(200, 'OK', [VERSIONS[0], VERSIONS[1], { ...VERSIONS[2], ...base }, VERSIONS[3]]),
})

/** Presigns rec1, rec2, … in turn, one per POST /api/recordings. */
function presignInTurn() {
  let n = 0
  return () => {
    n += 1
    return envelope(201, 'Upload URL created', { recordingId: `rec${n}`, url: S3, fields: { key: `pending/u-jo/${n}` } })
  }
}

const confirmedAs = (id: string) =>
  envelope(200, 'OK', { id, ownerId: 'u-jo', status: 'ready', contentType: 'audio/wav', size: 10, createdAt: '2026-12-01T12:00:00.000Z' })

const CREATED_VERSION = { ...ver(5, 3, []), contributorId: 'u-jo', contributorDisplayName: 'Jo' }
const CREATED = envelope(201, 'Contribution created', CREATED_VERSION)

function page(routes: Routes = {}, at = '/projects/p1/contribute?base=3') {
  const confirms: Routes = {}
  for (let n = 1; n <= 6; n++) confirms[`POST /api/recordings/rec${n}/confirm`] = confirmedAs(`rec${n}`)
  // Once the version is created, the project page that follows lists it too.
  let created = false
  return renderApp(at, {
    'GET /api/auth/me': envelope(200, 'OK', JO),
    'GET /api/projects/p1': envelope(200, 'OK', PROJECT),
    'GET /api/projects/p1/contributions': () => envelope(200, 'OK', created ? [...VERSIONS, CREATED_VERSION] : VERSIONS),
    'POST /api/recordings': presignInTurn(),
    ...confirms,
    'POST /api/projects/p1/contributions': () => {
      created = true
      return CREATED
    },
    'GET /api/limits/publish': envelope(200, 'OK', { limit: 20, remaining: 20, message: null }),
    ...routes,
  })
}

type User = ReturnType<typeof userEvent.setup>

const flac = (name: string) => new File(['fLaC-bytes'], name, { type: 'audio/flac' })

const row = (name: string) => screen.findByRole('group', { name })

async function replaceWithEdit(user: User, rowName: string, file: File, tags: string[]) {
  const stemRow = await row(rowName)
  await user.click(within(stemRow).getByRole('radio', { name: 'Replace with an edit' }))
  await user.upload(within(stemRow).getByLabelText('Choose the edited file'), file)
  await within(stemRow).findByText(new RegExp(`^${file.name.replace('.', '\\.')} · `))
  const did = within(stemRow).getByRole('group', { name: 'What did you do?' })
  for (const tag of tags) await user.click(within(did).getByRole('checkbox', { name: tag }))
}

async function addStem(user: User, file: File, parts: string[]) {
  await user.upload(await screen.findByLabelText('Choose stem files'), file)
  const picker = await screen.findByRole('group', { name: `What does ${file.name} play?` })
  for (const part of parts) await user.click(within(picker).getByRole('checkbox', { name: part }))
}

const send = () => screen.getByRole('button', { name: 'Send to Ana' })
/** Sending lands on the project with the new version open, under a notice of what happened. */
const sentHeading = () => screen.findByText(/^Sent v5 to Ana\./, { selector: '.pp-sent' })

const calls = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
  fetch.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key)
const bodies = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
  calls(fetch, key).map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)

const mixerSliders = () =>
  within(screen.getByRole('region', { name: 'Mixer' }))
    .queryAllByRole('slider')
    .map((s) => s.getAttribute('aria-label'))
    // The listener's Master is not a track.
    .filter((label) => label !== 'Master volume')

describe('Contribute with stems', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia({ durationSeconds: 111 })
  })
  afterEach(() => media.restore())

  it('lists every stem the base version plays, each named by its part and player and kept by default', async () => {
    page()
    expect(await screen.findByRole('heading', { level: 1, name: 'Build on v3' })).toBeInTheDocument()
    expect(screen.getByText(/bounce it from the song’s first beat/i)).toBeInTheDocument()
    for (const name of ['Guitar — Ana', 'Vocals — Ana', 'Bass — Kai', 'Drums — Maya']) {
      const stemRow = await row(name)
      expect(within(stemRow).getByRole('radio', { name: 'Keep' })).toBeChecked()
      expect(within(stemRow).getByRole('radio', { name: 'Leave out' })).not.toBeChecked()
      expect(within(stemRow).getByRole('radio', { name: 'Replace with an edit' })).not.toBeChecked()
    }
    expect(screen.queryByRole('group', { name: 'What did you add?' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Copper Wire' })).toHaveAttribute('href', '/projects/p1?v=3')
  })

  it('shows an edit chain in the stem’s credit', async () => {
    const edited = { ...V3_STEMS[2], edits: [{ editorId: 'u-lee', editorDisplayName: 'Lee', tags: ['Mixing'] }] }
    page(withBase({ stems: [...V1_STEMS, edited, V3_STEMS[3]] }))
    expect(await row('Bass — Kai, mixed by Lee')).toBeInTheDocument()
  })

  it('reaches each stem’s choices from the keyboard', async () => {
    page()
    const user = userEvent.setup()
    const guitar = await row('Guitar — Ana')
    const keep = within(guitar).getByRole('radio', { name: 'Keep' })
    while (document.activeElement !== keep) await user.tab()
    await user.keyboard('{ArrowDown}')
    expect(within(guitar).getByRole('radio', { name: 'Leave out' })).toBeChecked()
  })

  it('keeps two stems, replaces two with mixed edits and adds a Percussion stem, sending every choice', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await replaceWithEdit(user, 'Bass — Kai', flac('bass-mixed.flac'), ['Mixing'])
    await replaceWithEdit(user, 'Drums — Maya', flac('drums-mixed.flac'), ['Mixing'])
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.type(screen.getByLabelText('Name for shaker.flac (optional)'), 'Shaker')

    expect(screen.getByText('Your version adds Mixing, Percussion.')).toBeInTheDocument()
    expect(within(await screen.findByRole('group', { name: 'Your version will need' })).getAllByRole('checkbox', { checked: true }).map((b) => b.closest('label')!.textContent)).toEqual(['Keys'])
    await user.click(send())

    const notice = await sentHeading()
    expect(notice).toHaveTextContent('Sent v5 to Ana. You’ll find it under My projects, along with what Ana decides.')
    expect(within(notice).getByRole('link', { name: 'My projects' })).toHaveAttribute('href', '/my')
    expect(screen.getByTestId('address')).toHaveTextContent('/projects/p1?v=5')
    // Focus lands on the new version's card once the project has loaded.
    expect(await screen.findByRole('heading', { level: 3, name: 'Jo' })).toHaveFocus()
    // The edits upload first, in the base version's order, then the new stem.
    expect(bodies(fetch, 'POST /api/recordings').map((b) => b.name)).toEqual(['bass-mixed.flac', 'drums-mixed.flac', 'shaker.flac'])
    expect(FakeXHR.instances).toHaveLength(3)
    expect(sentBody(fetch, 'POST /api/recordings/rec1/confirm')).toEqual({ durationMs: 111000 })
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toEqual({
      baseStems: [
        { recordingId: GUITAR, action: 'keep' },
        { recordingId: VOCALS, action: 'keep' },
        { recordingId: BASS, action: 'replace', with: 'rec1', tags: ['Mixing'] },
        { recordingId: DRUMS, action: 'replace', with: 'rec2', tags: ['Mixing'] },
      ],
      newStems: [{ recordingId: 'rec3', labels: ['Percussion'], name: 'Shaker' }],
      balance: [
        { recordingId: GUITAR, volume: 1, muted: false },
        { recordingId: VOCALS, volume: 1, muted: false },
        { recordingId: 'rec1', volume: 0.8, muted: false },
        { recordingId: 'rec2', volume: 0.6, muted: false },
        { recordingId: 'rec3', volume: 1, muted: false },
      ],
      baseVersion: 3,
      needs: ['Keys'],
      needNotes: {},
    })
  })

  it('leaves a stem out: it leaves the mixer and the request marks it left out', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await user.click(within(await row('Vocals — Ana')).getByRole('radio', { name: 'Leave out' }))
    expect(mixerSliders()).toEqual(['Volume for Guitar — Ana', 'Volume for Bass — Kai', 'Volume for Drums — Maya'])

    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(send())
    await sentHeading()
    const body = sentBody(fetch, 'POST /api/projects/p1/contributions') as Record<string, unknown>
    expect(body.baseStems).toEqual([
      { recordingId: GUITAR, action: 'keep' },
      { recordingId: VOCALS, action: 'leaveOut' },
      { recordingId: BASS, action: 'keep' },
      { recordingId: DRUMS, action: 'keep' },
    ])
    expect((body.balance as { recordingId: string }[]).map((b) => b.recordingId)).toEqual([GUITAR, BASS, DRUMS, 'rec1'])
  })

  it('keeps Send unavailable with the at-least-one-file message when nothing is uploaded', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await user.click(within(await row('Vocals — Ana')).getByRole('radio', { name: 'Leave out' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Volume for Bass — Kai' }), { target: { value: '40' } })

    expect(send()).toBeDisabled()
    expect(send()).toHaveAccessibleDescription(NEEDS_A_FILE)
    await user.click(send())
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(0)
  })

  it('keeps Send unavailable while a new stem has no part, saying so on the row', async () => {
    page()
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), [])
    const picker = screen.getByRole('group', { name: 'What does shaker.flac play?' })
    expect(within(picker).getByRole('alert')).toHaveTextContent(STEM_NEEDS_PART)
    expect(send()).toBeDisabled()
    expect(send()).toHaveAccessibleDescription(STEM_NEEDS_PART)
  })

  it('keeps Send unavailable while an edit says nothing about what was done, saying so on the row', async () => {
    page()
    const user = userEvent.setup()
    await replaceWithEdit(user, 'Bass — Kai', flac('bass-mixed.flac'), [])
    expect(within(await row('Bass — Kai')).getByRole('alert')).toHaveTextContent(EDIT_NEEDS_TAG)
    expect(send()).toBeDisabled()
    expect(send()).toHaveAccessibleDescription(EDIT_NEEDS_TAG)
  })

  it('asks for the edited file when a stem is set to be replaced', async () => {
    page()
    const user = userEvent.setup()
    const bass = await row('Bass — Kai')
    await user.click(within(bass).getByRole('radio', { name: 'Replace with an edit' }))
    expect(within(bass).getByText('Choose your edited copy of this stem.')).toBeInTheDocument()
    expect(send()).toHaveAccessibleDescription('Choose your edited copy of this stem.')
  })

  it('offers studio work for an edit and never as a new stem’s part', async () => {
    page()
    const user = userEvent.setup()
    await replaceWithEdit(user, 'Bass — Kai', flac('bass-mixed.flac'), [])
    const did = within(await row('Bass — Kai')).getByRole('group', { name: 'What did you do?' })
    expect(within(did).getAllByRole('checkbox').map((b) => b.closest('label')!.textContent)).toEqual(['Production', 'Mixing', 'Mastering'])

    await addStem(user, flac('shaker.flac'), [])
    const picker = screen.getByRole('group', { name: 'What does shaker.flac play?' })
    for (const studio of ['Production', 'Mixing', 'Mastering']) {
      expect(within(picker).queryByRole('checkbox', { name: studio })).not.toBeInTheDocument()
    }
    expect(within(picker).getByRole('checkbox', { name: 'Percussion' })).toBeInTheDocument()
  })

  it('retries a failed second stem from that stem, without uploading the first again', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    // The first stem reaches S3; the second is refused.
    FakeXHR.statuses = [204, 403]
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await addStem(user, flac('organ.flac'), ['Organ'])
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(/upload failed/i)
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    await sentHeading()
    expect(bodies(fetch, 'POST /api/recordings').map((b) => b.name)).toEqual(['shaker.flac', 'organ.flac', 'organ.flac'])
    expect(calls(fetch, 'POST /api/recordings/rec1/confirm')).toHaveLength(1)
    expect((sentBody(fetch, 'POST /api/projects/p1/contributions') as { newStems: unknown }).newStems).toEqual([
      { recordingId: 'rec1', labels: ['Percussion'] },
      { recordingId: 'rec3', labels: ['Organ'] },
    ])
  })

  it('shows the uploads in turn', async () => {
    page({ 'POST /api/recordings/rec2/confirm': () => new Promise(() => {}) })
    const user = userEvent.setup()
    await replaceWithEdit(user, 'Bass — Kai', flac('bass-mixed.flac'), ['Mixing'])
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(send())
    expect(await screen.findByText('Uploading stem 1 of 1… 100%')).toBeInTheDocument()
    expect(screen.getByLabelText('Choose stem files')).toBeDisabled()
    expect(within(await row('Guitar — Ana')).getByRole('radio', { name: 'Leave out' })).toBeDisabled()
  })

  it('says when the daily publish limit is reached, before uploading anything', async () => {
    const limit = 'You’ve reached the limit of 20 new projects and versions a day. You can publish again in about 3 hours.'
    const { fetch } = page({ 'GET /api/limits/publish': envelope(200, 'OK', { limit: 20, remaining: 0, message: limit }) })
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(limit)
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(send()).toBeDisabled()
  })

  it('retries only the version when it fails after the uploads', async () => {
    const { fetch, routes } = page({ 'POST /api/projects/p1/contributions': envelope(409, SAME_MOMENT) })
    const user = userEvent.setup()
    await replaceWithEdit(user, 'Bass — Kai', flac('bass-mixed.flac'), ['Mixing'])
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(SAME_MOMENT)
    routes['POST /api/projects/p1/contributions'] = CREATED
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    await sentHeading()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(2)
    const sent = bodies(fetch, 'POST /api/projects/p1/contributions')
    expect(sent).toHaveLength(2)
    expect(sent[1]).toEqual(sent[0])
  })

  it.each([
    ['the project is closed', envelope(409, 'This project is closed')],
    ['the base version is gone', envelope(404, 'Base version not found')],
    ['the base version was deleted', envelope(409, BASE_VERSION_DELETED)],
  ])('says so without offering Retry when %s', async (_label, reply) => {
    page({ 'POST /api/projects/p1/contributions': reply })
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(send())
    expect(await screen.findByRole('alert')).toHaveTextContent((reply.body as { message: string }).message)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('signs back in on the page when the session expired, then finishes sending', async () => {
    const { fetch, routes } = page({ 'POST /api/projects/p1/contributions': envelope(401, 'Not signed in') })
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent(SESSION_EXPIRED)
    routes['POST /api/auth/login'] = envelope(200, 'Signed in', JO)
    routes['POST /api/projects/p1/contributions'] = CREATED
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in and send' }))

    await sentHeading()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(2)
  })

  it('sends one upload and one version however fast Send is clicked', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    const button = send()
    act(() => {
      button.click()
      button.click()
    })
    await sentHeading()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(1)
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(1)
  })

  it('sends how it was made, the note, and the needs you change', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    fireEvent.change(screen.getByRole('slider', { name: 'Effects' }), { target: { value: '3' } })
    await user.type(screen.getByLabelText(/Note to Ana/), '  Shaker in the chorus ')
    const needs = await screen.findByRole('group', { name: 'Your version will need' })
    await user.click(within(needs).getByRole('checkbox', { name: 'Vocals' }))
    await user.click(within(needs).getByRole('checkbox', { name: 'Keys' }))
    await user.click(send())

    await sentHeading()
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({
      effects: 'Heavy',
      note: 'Shaker in the chorus',
      needs: ['Mixing', 'Vocals'],
    })
  })

  it('fills the first description of an Other need with one stem, keeping the later one to send', async () => {
    const { fetch } = page(withBase({ needs: ['Other Strings'], needNotes: { 'Other Strings': ['viola', 'contrabass'] } }))
    const user = userEvent.setup()
    await addStem(user, flac('viola.flac'), ['Other strings'])

    const needs = await screen.findByRole('group', { name: 'Your version will need' })
    expect(within(needs).getAllByRole('checkbox', { checked: true }).map((b) => b.closest('label')!.textContent)).toEqual(['Other strings'])
    expect(within(needs).getAllByRole('textbox').map((box) => (box as HTMLInputElement).value)).toEqual(['contrabass', ''])
    await user.click(send())

    await sentHeading()
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({
      needs: ['Other Strings'],
      needNotes: { 'Other Strings': ['contrabass'] },
    })
  })

  it('keeps following the stems for descriptions the contributor did not edit', async () => {
    const { fetch } = page(withBase({ needs: ['Other Strings', 'Other Brass'], needNotes: { 'Other Strings': ['viola', 'contrabass'], 'Other Brass': ['tuba'] } }))
    const user = userEvent.setup()
    const needs = await screen.findByRole('group', { name: 'Your version will need' })
    await user.click(within(needs).getByRole('checkbox', { name: 'Other brass' }))
    await addStem(user, flac('viola.flac'), ['Other strings'])

    expect(within(needs).getAllByRole('textbox').map((box) => (box as HTMLInputElement).value)).toEqual(['contrabass', ''])
    await user.click(send())

    await sentHeading()
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({
      needs: ['Other Strings'],
      needNotes: { 'Other Strings': ['contrabass'] },
    })
  })

  it('names no one to send to when the owner builds on their own project', async () => {
    page({ 'GET /api/auth/me': envelope(200, 'OK', { ...JO, id: 'u-ana', displayName: 'Ana' }) })
    const user = userEvent.setup()
    expect(await screen.findByText(/It becomes a new version built on v3\./)).toBeInTheDocument()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Your version is now v5.', { selector: '.pp-sent' })).toBeInTheDocument()
    expect(screen.getByTestId('address')).toHaveTextContent('/projects/p1?v=5')
  })
})

describe('Contribute: stem lengths', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia({ durationSeconds: 12 })
  })
  afterEach(() => media.restore())

  it('warns about a 12-second stem among 1:51 stems, and Send still works', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])

    const warning = await screen.findByText(/Percussion is 0:12 long, but the longest stem is 1:51\./)
    expect(warning).toBeInTheDocument()
    expect(send()).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/Percussion is 0:12 long/)).not.toBeInTheDocument()

    await user.click(send())
    await sentHeading()
    expect(calls(fetch, 'POST /api/projects/p1/contributions')).toHaveLength(1)
  })
})

describe('Contribute: finished mix and MIDI or text files', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia({ durationSeconds: 111 })
  })
  afterEach(() => media.restore())

  /** A tiny Standard MIDI File: the header, then one track with a single note and the end of track. */
  const MIDI = new Uint8Array([
    ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0],
    ...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 12],
    ...[0x00, 0x90, 0x3c, 0x40, 0x60, 0x80, 0x3c, 0x40, 0x00, 0xff, 0x2f, 0x00],
  ])

  it('sends a version that keeps every stem and adds only a MIDI file', async () => {
    const { fetch } = page(withBase({ needs: ['MIDI', 'Keys'] }))
    const user = userEvent.setup()
    await user.upload(await screen.findByLabelText('Choose MIDI or text files'), new File([MIDI], 'keys.mid', { type: 'audio/midi' }))
    await screen.findByText('keys.mid')
    expect(screen.getByText('Your version adds MIDI.')).toBeInTheDocument()
    await user.click(send())

    await sentHeading()
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toEqual({
      baseStems: V3_STEMS.map((s) => ({ recordingId: s.recordingId, action: 'keep' })),
      balance: V3_STEMS.map((s) => ({ recordingId: s.recordingId, volume: s.volume, muted: false })),
      attachmentIds: ['rec1'],
      baseVersion: 3,
      needs: ['Keys'],
      needNotes: {},
    })
  })

  it('adds a finished mix tagged with what it shows', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    const finished = await screen.findByRole('group', { name: /Finished mix/ })
    await user.upload(within(finished).getByLabelText('Choose a finished mix'), flac('master.flac'))
    await within(finished).findByText('master.flac · 1:51')
    expect(within(finished).getByRole('alert')).toHaveTextContent(EDIT_NEEDS_TAG)
    expect(send()).toBeDisabled()
    await user.click(within(finished).getByRole('checkbox', { name: 'Mastering' }))
    expect(screen.getByText('Your version adds Mastering.')).toBeInTheDocument()
    await user.click(send())

    await sentHeading()
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({
      baseStems: V3_STEMS.map((s) => ({ recordingId: s.recordingId, action: 'keep' })),
      finishedMix: { recordingId: 'rec1', tags: ['Mastering'] },
      needs: ['Percussion', 'Mixing', 'Keys'],
    })
  })

  it('says the base version’s finished mix is not carried over', async () => {
    page(withBase({ finishedMix: { recordingId: 'a00000000000000000000009', tags: ['Mastering'] } }))
    const finished = await screen.findByRole('group', { name: /Finished mix/ })
    expect(within(finished).getByText('v3’s finished mix isn’t carried over, because your version changes the stems.')).toBeInTheDocument()
  })
})

describe('Contribute mixer', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia({ durationSeconds: 111 })
  })
  afterEach(() => media.restore())

  const urls: Routes = {}
  for (const id of [GUITAR, VOCALS, BASS, DRUMS]) {
    urls[`GET /api/recordings/${id}/playback-url`] = envelope(200, 'OK', { url: `https://s3/${id}`, expiresAt: 'x' })
    urls[`GET https://s3/${id}`] = { status: 200, body: 'stem' }
  }

  it('plays the base version’s stems at their saved balance', async () => {
    page(urls)
    await row('Bass — Kai')
    expect(mixerSliders()).toEqual(['Volume for Guitar — Ana', 'Volume for Vocals — Ana', 'Volume for Bass — Kai', 'Volume for Drums — Maya'])
    expect(screen.getByRole('slider', { name: 'Volume for Bass — Kai' })).toHaveValue('80')
    expect(screen.getByRole('slider', { name: 'Volume for Drums — Maya' })).toHaveValue('60')
  })

  it('puts an edit in place of its original at the original’s level', async () => {
    page(urls)
    const user = userEvent.setup()
    await replaceWithEdit(user, 'Bass — Kai', flac('bass-mixed.flac'), ['Mixing'])
    expect(mixerSliders()).toEqual([
      'Volume for Guitar — Ana',
      'Volume for Vocals — Ana',
      'Volume for Bass — Kai (your edit)',
      'Volume for Drums — Maya',
    ])
    expect(screen.getByRole('slider', { name: 'Volume for Bass — Kai (your edit)' })).toHaveValue('80')
  })

  it('plays a new stem with the base stems without uploading or fetching it', async () => {
    const { fetch } = page(urls)
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    expect(mixerSliders().at(-1)).toBe('Volume for Percussion')

    await user.click(within(screen.getByRole('region', { name: 'Mixer' })).getByRole('button', { name: 'Play mix' }))
    await screen.findByRole('button', { name: 'Pause mix' })
    expect(FakeAudioContext.instances[0].sources).toHaveLength(5)
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
    const fetched = fetch.mock.calls.map(([url]) => String(url))
    expect(fetched.filter((url) => !url.startsWith('/api/') && !url.startsWith('https://s3/'))).toEqual([])
  })

  it('draws the waveforms of a picked stem and an edit from the outlines measured when they were picked', async () => {
    // Decoding a picked file gives its outline; the fake decodes every file to
    // the same short sound. installMedia's restore removes it again.
    vi.stubGlobal('OfflineAudioContext', class {
      decodeAudioData = async () => fakeBuffer([[0, 0.5, 0.25, 0]], 111)
    })
    page(urls)
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await replaceWithEdit(user, 'Bass — Kai', flac('bass-mixed.flac'), ['Mixing'])
    const mixer = screen.getByRole('region', { name: 'Mixer' })
    expect(within(mixer).getByRole('slider', { name: 'Position in Percussion' })).toBeInTheDocument()
    expect(within(mixer).getByRole('slider', { name: 'Position in Bass — Kai (your edit)' })).toBeInTheDocument()
    // The base stems carry no outline here, so they have no lane.
    expect(within(mixer).queryByRole('slider', { name: 'Position in Guitar — Ana' })).not.toBeInTheDocument()
  })

  it('plays the preview in the player bar, which plays on after leaving the page', async () => {
    page(urls)
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(within(screen.getByRole('region', { name: 'Mixer' })).getByRole('button', { name: 'Play mix' }))
    await screen.findByRole('button', { name: 'Pause mix' })
    const bar = screen.getByRole('region', { name: 'Player' })
    expect(within(bar).getByText('Your preview over v3')).toBeInTheDocument()
    expect(within(bar).getByRole('link', { name: PROJECT.title })).toHaveAttribute('href', '/projects/p1?v=3')

    await user.click(screen.getByRole('link', { name: 'Feed' }))

    expect(screen.queryByRole('region', { name: 'Mixer' })).not.toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: `Pause ${PROJECT.title} preview over v3` })).toBeInTheDocument()
    expect(FakeAudioContext.instances[0].sources.every((s) => s.stop.mock.calls.length === 0)).toBe(true)
  })

  it('treats each visit as a new preview, so coming back shows Play mix while the bar plays on', async () => {
    const { router } = page(urls)
    const user = userEvent.setup()
    await row('Bass — Kai')
    await user.click(within(screen.getByRole('region', { name: 'Mixer' })).getByRole('button', { name: 'Play mix' }))
    await screen.findByRole('button', { name: 'Pause mix' })
    await user.click(screen.getByRole('link', { name: 'Feed' }))

    await act(() => router.navigate(-1))

    const mixer = await screen.findByRole('region', { name: 'Mixer' })
    expect(within(mixer).getByRole('button', { name: 'Play mix' })).toBeEnabled()
    const bar = screen.getByRole('region', { name: 'Player' })
    expect(within(bar).getByRole('button', { name: `Pause ${PROJECT.title} preview over v3` })).toBeInTheDocument()
  })

  it('stops the preview when another file is picked', async () => {
    page(urls)
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    await user.click(within(screen.getByRole('region', { name: 'Mixer' })).getByRole('button', { name: 'Play mix' }))
    await screen.findByRole('button', { name: 'Pause mix' })

    await addStem(user, flac('tambourine.flac'), ['Percussion'])

    expect(await screen.findByRole('button', { name: 'Play mix' })).toBeEnabled()
    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
    for (const source of FakeAudioContext.instances[0].sources) expect(source.stop).toHaveBeenCalled()
  })

  it('sends the levels you set as the new version’s balance', async () => {
    const { fetch } = page(urls)
    const user = userEvent.setup()
    await addStem(user, flac('shaker.flac'), ['Percussion'])
    fireEvent.change(screen.getByRole('slider', { name: 'Volume for Percussion' }), { target: { value: '50' } })
    await user.click(screen.getByRole('button', { name: 'Mute Guitar — Ana' }))
    await user.click(send())

    await sentHeading()
    expect((sentBody(fetch, 'POST /api/projects/p1/contributions') as { balance: unknown }).balance).toEqual([
      { recordingId: GUITAR, volume: 1, muted: true },
      { recordingId: VOCALS, volume: 1, muted: false },
      { recordingId: BASS, volume: 0.8, muted: false },
      { recordingId: DRUMS, volume: 0.6, muted: false },
      { recordingId: 'rec1', volume: 0.5, muted: false },
    ])
  })
})

describe('Contribute: when no version can be sent', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it('says the project is closed instead of showing the form', async () => {
    page({ 'GET /api/projects/p1': envelope(200, 'OK', { ...PROJECT, status: 'closed' }) })
    expect(await screen.findByRole('heading', { level: 1, name: 'This project is closed' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Choose stem files')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Send/ })).not.toBeInTheDocument()
  })

  it.each([
    ['a version the project does not have', '/projects/p1/contribute?base=7', {}, 'Version not found'],
    ['a project that does not exist', '/projects/p1/contribute?base=3', { 'GET /api/projects/p1': envelope(404, 'Project not found') }, 'Project not found'],
  ])('shows not found for %s', async (_label, at, routes, heading) => {
    page(routes, at)
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Send/ })).not.toBeInTheDocument()
  })
})

describe('Contribute with saved recordings', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia({ durationSeconds: 111 })
  })
  afterEach(() => media.restore())

  const RIFF = 'b00000000000000000000001'
  const HUM = 'b00000000000000000000002'
  const mine = (id: string, name: string, extra: object = {}) => ({
    id,
    ownerId: 'u-jo',
    name,
    status: 'ready',
    contentType: 'audio/flac',
    size: 2 * 1024 * 1024,
    durationMs: 111_000,
    outline: null,
    inProject: false,
    saved: true,
    createdAt: '2026-12-01T12:00:00.000Z',
    ...extra,
  })
  const SAVED = [
    mine(RIFF, 'riff.flac'),
    mine(HUM, 'hum.flac'),
    // A leftover and one a version uses are never offered.
    mine('b00000000000000000000003', 'leftover.flac', { saved: undefined, deleteAfter: '2099-01-01T00:00:00.000Z' }),
    mine('b00000000000000000000004', 'sent.flac', { inProject: true }),
  ]
  const routes: Routes = { 'GET /api/recordings': envelope(200, 'OK', SAVED) }
  for (const id of [GUITAR, VOCALS, BASS, DRUMS, RIFF, HUM]) {
    routes[`GET /api/recordings/${id}/playback-url`] = envelope(200, 'OK', { url: `https://s3/${id}`, expiresAt: 'x' })
    routes[`GET https://s3/${id}`] = { status: 200, body: 'stem' }
  }

  /** Opens "Choose from your recordings" in `scope`, ticks `names`, and adds them. */
  async function choose(user: User, scope: HTMLElement, ...names: string[]) {
    await user.click(within(scope).getByRole('button', { name: 'Choose from your recordings' }))
    const list = within(scope).getByRole('group', { name: 'Your saved recordings' })
    for (const name of names) await user.click(within(list).getByRole(scope === stemsGroup() ? 'checkbox' : 'radio', { name: new RegExp(name) }))
    await user.click(within(list).getByRole('button', { name: 'Add selected' }))
  }
  const stemsGroup = () => screen.getByRole('group', { name: 'Add stems' })
  const finishedGroup = () => screen.getByRole('group', { name: /Finished mix/ })

  it('offers only saved recordings no version uses, each with its length and size', async () => {
    page(routes)
    const user = userEvent.setup()
    await row('Bass — Kai')
    await user.click(within(stemsGroup()).getByRole('button', { name: 'Choose from your recordings' }))
    const list = within(stemsGroup()).getByRole('group', { name: 'Your saved recordings' })
    expect(within(list).getAllByRole('checkbox').map((c) => c.closest('label')!.textContent)).toEqual(['riff.flac1:51 · 2 MB', 'hum.flac1:51 · 2 MB'])
  })

  it('plays a chosen saved recording over the base version from storage, without uploading, and Remove takes it out', async () => {
    const { fetch } = page(routes)
    const user = userEvent.setup()
    await row('Bass — Kai')
    await choose(user, stemsGroup(), 'riff.flac')
    expect(screen.getByText('riff.flac · 1:51')).toBeInTheDocument()
    expect(mixerSliders().at(-1)).toBe('Volume for riff.flac')

    await user.click(within(screen.getByRole('region', { name: 'Mixer' })).getByRole('button', { name: 'Play mix' }))
    await screen.findByRole('button', { name: 'Pause mix' })
    expect(FakeAudioContext.instances[0].sources).toHaveLength(5)
    expect(calls(fetch, `GET /api/recordings/${RIFF}/playback-url`)).toHaveLength(1)
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Remove riff.flac' }))
    expect(mixerSliders()).not.toContain('Volume for riff.flac')
  })

  it('sends a saved stem by its recording id with its balance, uploading nothing', async () => {
    const { fetch } = page(routes)
    const user = userEvent.setup()
    await row('Bass — Kai')
    await choose(user, stemsGroup(), 'riff.flac', 'hum.flac')
    for (const name of ['riff.flac', 'hum.flac']) {
      await user.click(within(screen.getByRole('group', { name: `What does ${name} play?` })).getByRole('checkbox', { name: 'Percussion' }))
    }
    await user.click(send())
    await sentHeading()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
    expect(sentBody(fetch, 'POST /api/projects/p1/contributions')).toMatchObject({
      newStems: [{ recordingId: RIFF, labels: ['Percussion'] }, { recordingId: HUM, labels: ['Percussion'] }],
      balance: expect.arrayContaining([{ recordingId: RIFF, volume: 1, muted: false }]),
    })
  })

  it('sends a saved recording as the edit of a base stem, with its tags', async () => {
    const { fetch } = page(routes)
    const user = userEvent.setup()
    const bass = await row('Bass — Kai')
    await user.click(within(bass).getByRole('radio', { name: 'Replace with an edit' }))
    await choose(user, bass, 'hum.flac')
    await user.click(within(within(bass).getByRole('group', { name: 'What did you do?' })).getByRole('checkbox', { name: 'Mixing' }))
    await user.click(send())
    await sentHeading()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
    expect((sentBody(fetch, 'POST /api/projects/p1/contributions') as { baseStems: unknown[] }).baseStems[2]).toEqual({
      recordingId: BASS,
      action: 'replace',
      with: HUM,
      tags: ['Mixing'],
    })
  })

  it('offers one choice for the finished mix, and never a recording already picked on the page', async () => {
    page(routes)
    const user = userEvent.setup()
    await row('Bass — Kai')
    await choose(user, stemsGroup(), 'riff.flac')
    await user.click(within(finishedGroup()).getByRole('button', { name: 'Choose from your recordings' }))
    const list = within(finishedGroup()).getByRole('group', { name: 'Your saved recordings' })
    expect(within(list).getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual(['hum.flac1:51 · 2 MB'])
    await user.click(within(list).getByRole('radio', { name: /hum\.flac/ }))
    await user.click(within(list).getByRole('button', { name: 'Add selected' }))
    expect(within(finishedGroup()).getByText('hum.flac · 1:51')).toBeInTheDocument()
    // Both saved recordings are picked now, so Add stems offers none.
    expect(within(stemsGroup()).queryByRole('button', { name: 'Choose from your recordings' })).not.toBeInTheDocument()
  })

  it('moves focus to the file picker when the last saved recording is added, not to nothing', async () => {
    page(routes)
    const user = userEvent.setup()
    await row('Bass — Kai')
    await choose(user, stemsGroup(), 'riff.flac', 'hum.flac')
    expect(within(stemsGroup()).queryByRole('button', { name: 'Choose from your recordings' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Choose stem files')).toHaveFocus()
  })

  it('says when the list is loading, and offers Retry when it fails', async () => {
    let fail = true
    const { fetch } = page({
      ...routes,
      'GET /api/recordings': () => (fail ? envelope(500, 'Something went wrong') : envelope(200, 'OK', SAVED)),
    })
    const user = userEvent.setup()
    await row('Bass — Kai')
    await user.click(within(stemsGroup()).getByRole('button', { name: 'Choose from your recordings' }))
    expect(within(stemsGroup()).getByRole('alert')).toHaveTextContent('Couldn’t load your recordings.')
    fail = false
    await user.click(within(stemsGroup()).getByRole('button', { name: 'Retry' }))
    expect(await within(stemsGroup()).findByRole('checkbox', { name: /riff\.flac/ })).toBeInTheDocument()
    expect(calls(fetch, 'GET /api/recordings')).toHaveLength(2)
  })
})

describe('Contribute on a project made before stems', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  it('shows the form, with the base version’s full mix as a stem to keep, leave out or replace', async () => {
    const mix = { ...stem('a00000000000000000000009', 'Guitar', 'Ana', 3), name: 'Full mix', fromMix: true }
    page({ 'GET /api/projects/p1': envelope(200, 'OK', { ...PROJECT, stems: undefined }), ...withBase({ recordingId: mix.recordingId, stems: [mix] }) })
    expect(await screen.findByRole('heading', { level: 1, name: 'Build on v3' })).toBeInTheDocument()
    const row = screen.getByRole('group', { name: 'Full mix (Guitar) — Ana' })
    expect(within(row).getByRole('radio', { name: 'Keep' })).toBeChecked()
    expect(within(row).getByRole('radio', { name: 'Replace with an edit' })).toBeInTheDocument()
    expect(screen.getByLabelText('Choose stem files')).toBeInTheDocument()
  })
})
