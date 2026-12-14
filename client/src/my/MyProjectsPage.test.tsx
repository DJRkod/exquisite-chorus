import { encodeOutline } from '@exquisite-chorus/shared/outline'
import { act, cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { envelope, type Reply, type Routes } from '../test/fakeApi.ts'
import { installMedia } from '../test/fakeMedia.ts'
import { renderApp } from '../test/renderApp.tsx'

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada Lovelace' }

function project(id: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    ownerId: 'u1',
    ownerDisplayName: 'Ada Lovelace',
    title,
    description: null,
    bpm: null,
    musicalKey: null,
    genres: [],
    moods: [],
    needs: ['Drums'],
    status: 'open',
    currentVersion: 1,
    createdAt: '2026-11-10T12:00:00.000Z',
    updatedAt: '2026-11-10T12:00:00.000Z',
    ...extra,
  }
}
const NIGHT = project('p1', 'Night Drive', { bpm: 92, musicalKey: 'G major', genres: ['Rock'] })
const OLD = project('p2', 'Old Song', { status: 'closed' })

const CONTRIBUTION = {
  id: 'c1',
  projectId: 'p9',
  contributorId: 'u1',
  contributorDisplayName: 'Ada Lovelace',
  version: 3,
  parentVersion: 2,
  approved: false,
  skillsAdded: ['Drums', 'Bass'],
  note: null,
  recordingId: 'r9',
  createdAt: '2026-11-12T12:00:00.000Z',
  projectTitle: 'Harbor Lights',
  projectOwnerDisplayName: 'Grace Hopper',
}

/** Recordings Ada (the signed-in user) owns. */
const mine = (id: string, createdAt: string, inProject = false) => ({
  id,
  ownerId: 'u1',
  ownerDisplayName: 'Ada Lovelace',
  status: 'ready',
  contentType: 'audio/mpeg',
  size: 100,
  durationMs: 65_000,
  inProject,
  createdAt,
})
const NEW = mine('m1', '2026-11-14T12:00:00.000Z')
const MID = mine('m3', '2026-11-13T12:00:00.000Z')
const USED = mine('m2', '2026-11-11T12:00:00.000Z', true)

const playbackUrl = (id: string) => envelope(200, 'OK', { url: `https://s3/${id}`, expiresAt: 'x' })

function page(routes: Routes = {}, recordings: unknown[] = [NEW, MID]) {
  return renderApp('/my', {
    'GET /api/auth/me': envelope(200, 'OK', ADA),
    'GET /api/projects?mine=true': envelope(200, 'OK', [NIGHT, OLD]),
    'GET /api/contributions?mine=true': envelope(200, 'OK', [CONTRIBUTION]),
    'GET /api/recordings?mine=true': envelope(200, 'OK', recordings),
    'GET /api/recordings/m1/playback-url': playbackUrl('m1'),
    'GET /api/recordings/m3/playback-url': playbackUrl('m3'),
    ...routes,
  })
}

const section = (name: string) => screen.getByRole('region', { name })
const recordingRows = () => within(screen.getByRole('list', { name: 'Your recordings' })).queryAllByRole('listitem')
/** The row for a recording, found by the date in its Play button's name. */
const rowFor = (id: string) => {
  const date = { m1: /Nov 14, 2026/, m2: /Nov 11, 2026/, m3: /Nov 13, 2026/ }[id]!
  return recordingRows().find((row) => within(row).queryAllByRole('button', { name: date }).length > 0)!
}
const deleteButton = (row: HTMLElement) => within(row).getByRole('button', { name: /^Delete/ })
const playButton = (row: HTMLElement) => within(row).getByRole('button', { name: /^(Play|Loading|Pause)/ })
const confirmWith = (answer: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(answer)
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))
const calls = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
  fetch.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key)

/** A route that answers only when released. */
function held(reply: Reply) {
  let release: () => void = () => {}
  const route = () => new Promise<Reply>((resolve) => (release = () => resolve(reply)))
  return { route, release: () => release() }
}

let media: ReturnType<typeof installMedia>
beforeEach(() => {
  media = installMedia()
})
afterEach(() => media.restore())

describe('My projects', () => {
  it('is in the main navigation and marked as the current page', async () => {
    page()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'My projects' })).toHaveAttribute('aria-current', 'page')
  })

  it('lists your projects with their tags and status, each linking to its project page', async () => {
    page()
    await screen.findByRole('list', { name: 'Your projects' })
    const night = within(section('Your projects')).getByRole('link', { name: /Night Drive/ })
    expect(night).toHaveAttribute('href', '/projects/p1')
    expect(night).toHaveTextContent('92 BPM · G major · Genre: Rock')
    expect(night).toHaveTextContent('Open')

    const old = within(section('Your projects')).getByRole('link', { name: /Old Song/ })
    expect(old).toHaveAttribute('href', '/projects/p2')
    expect(within(old).getByText('Closed')).toBeInTheDocument()
  })

  it('offers Start a project next to your projects, even when you have some', async () => {
    page()
    await screen.findByRole('list', { name: 'Your projects' })
    expect(within(section('Your projects')).getByRole('link', { name: 'Start a project' })).toHaveAttribute('href', '/projects/new')
  })

  it('lists the versions you added, naming version, project and owner, opening that version', async () => {
    page()
    await screen.findByRole('list', { name: 'Versions you added' })
    const link = within(section('Versions you added')).getByRole('link', {
      name: 'v3 on Harbor Lights by Grace Hopper',
    })
    expect(link).toHaveAttribute('href', '/projects/p9?v=3')
    const added = within(section('Versions you added')).getByRole('list', { name: 'Added' })
    expect(within(added).getAllByRole('listitem').map((chip) => chip.textContent)).toEqual(['Drums', 'Bass'])
  })

  it('says so when a section is empty', async () => {
    page(
      {
        'GET /api/projects?mine=true': envelope(200, 'OK', []),
        'GET /api/contributions?mine=true': envelope(200, 'OK', []),
      },
      [],
    )
    expect(await screen.findByText("You haven't started a project yet.")).toBeInTheDocument()
    expect(await screen.findByText("You haven't added a version to anyone's project yet.")).toBeInTheDocument()
    expect(await screen.findByText('You have no recordings yet.')).toBeInTheDocument()
  })

  it('shows an error with Try again in only the section that failed', async () => {
    const { routes } = page({ 'GET /api/contributions?mine=true': envelope(500, 'Something went wrong') })
    const user = userEvent.setup()
    const versions = await screen.findByRole('region', { name: 'Versions you added' })
    expect(await within(versions).findByRole('alert')).toHaveTextContent('Something went wrong')
    expect(await within(section('Your projects')).findByRole('link', { name: /Night Drive/ })).toBeInTheDocument()

    routes['GET /api/contributions?mine=true'] = envelope(200, 'OK', [CONTRIBUTION])
    await user.click(within(versions).getByRole('button', { name: 'Try again' }))
    expect(await within(versions).findByRole('link', { name: /^v3 on Harbor Lights/ })).toBeInTheDocument()
  })
})

describe('My projects recordings', () => {
  it('says saved recordings stay and others are deleted after 48 hours, and when each one goes', async () => {
    const DELETE_AFTER = '2099-11-16T12:00:00.000Z'
    page({}, [{ ...NEW, deleteAfter: DELETE_AFTER }, USED])
    await screen.findByRole('list', { name: 'Your recordings' })

    expect(
      screen.getByText(
        "Recordings you save stay until you delete them. Any other recording you don't use in a project is deleted 48 hours after you upload it, unless you keep it.",
      ),
    ).toBeInTheDocument()
    const unused = rowFor('m1')
    expect(unused).toHaveTextContent(/Deleted after Nov 16, 2099.* unless you use it/)
    expect(within(unused).getByText(/Nov 16, 2099/).closest('time')).toHaveAttribute('dateTime', DELETE_AFTER)
    expect(rowFor('m2')).not.toHaveTextContent(/Deleted after/)
  })

  it('says a recording past its time may be deleted soon, rather than showing a time already gone', async () => {
    page({}, [{ ...NEW, deleteAfter: '2020-01-01T00:00:00.000Z' }])
    await screen.findByRole('list', { name: 'Your recordings' })
    expect(rowFor('m1')).toHaveTextContent('May be deleted soon unless you use it')
    expect(rowFor('m1')).not.toHaveTextContent(/Deleted after/)
  })

  it('names a recording by its file name, and shows a very short one as 0:01, not 0:00', async () => {
    const named = { ...NEW, name: 'porch-riff.wav', durationMs: 300 }
    page({}, [named, MID])
    await screen.findByRole('list', { name: 'Your recordings' })
    const row = rowFor('m1')
    expect(within(row).getByText('porch-riff.wav')).toBeInTheDocument()
    expect(within(row).getByText('0:01')).toBeInTheDocument()
    expect(playButton(row)).toHaveAccessibleName(/^Play your recording “porch-riff\.wav” from Nov 14, 2026/)
    // One without a name keeps its date as its label.
    expect(playButton(rowFor('m3'))).toHaveAccessibleName(/^Play your recording from Nov 13, 2026/)
  })

  it('shows a recording a version uses as used in a project, with no Delete', async () => {
    page({}, [NEW, USED])
    await screen.findByRole('list', { name: 'Your recordings' })

    expect(deleteButton(rowFor('m1'))).toHaveAccessibleName(/^Delete your recording from /)
    const used = rowFor('m2')
    expect(within(used).getByText('Used in a project')).toBeInTheDocument()
    expect(within(used).queryByRole('button', { name: /^Delete/ })).toBeNull()
  })

  it('ignores the silent unlock clip ending while the URL is pending, then shows Pause', async () => {
    const url = held(playbackUrl('m1'))
    page({ 'GET /api/recordings/m1/playback-url': url.route })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    const audio = document.querySelector('audio[hidden]') as HTMLAudioElement

    await user.click(playButton(rowFor('m1')))
    expect(audio.src).toMatch(/^blob:/)
    act(() => {
      audio.dispatchEvent(new Event('ended'))
    })
    expect(within(rowFor('m1')).getByRole('button', { name: /^Loading/ })).toBeDisabled()

    url.release()
    expect(await within(rowFor('m1')).findByRole('button', { name: /^Pause/ })).toBeInTheDocument()
    expect(media.play).toHaveBeenCalled()
    expect(audio.src).toBe('https://s3/m1')
  })

  it('draws a recording’s waveform in the player bar from its outline', async () => {
    const outline = encodeOutline(Uint8Array.from({ length: 256 }, (_, i) => (i % 2 ? 200 : 40)))
    page({}, [{ ...NEW, outline }, MID])
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(playButton(rowFor('m1')))
    const bar = await screen.findByRole('region', { name: 'Player' })
    await within(rowFor('m1')).findByRole('button', { name: /^Pause/ })
    // The waveform takes the seek line's place.
    expect(bar.querySelector('.pb-wave')).not.toBeNull()

    await user.click(playButton(rowFor('m3')))
    await within(rowFor('m3')).findByRole('button', { name: /^Pause/ })
    expect(bar.querySelector('.pb-wave')).toBeNull()
  })

  it('deletes after confirmation, announces it, and moves focus to the next row’s Play', async () => {
    const confirm = confirmWith(true)
    const { fetch } = page({ 'DELETE /api/recordings/m1': { status: 204 } })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m1')))

    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Delete your recording from .+\? This can't be undone\.$/))
    expect(await screen.findByText(/^Deleted your recording from /)).toBeInTheDocument()
    expect(recordingRows()).toHaveLength(1)
    expect(calls(fetch, 'DELETE /api/recordings/m1')).toHaveLength(1)
    expect(playButton(rowFor('m3'))).toHaveFocus()
  })

  it('moves focus to the previous row’s Play after deleting the last row', async () => {
    confirmWith(true)
    page({ 'DELETE /api/recordings/m3': { status: 204 } })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m3')))
    await screen.findByText(/^Deleted your recording/)
    expect(playButton(rowFor('m1'))).toHaveFocus()
  })

  it('moves focus to the Your recordings heading when the only row is deleted', async () => {
    confirmWith(true)
    page({ 'DELETE /api/recordings/m1': { status: 204 } }, [NEW])
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m1')))

    await screen.findByText(/^Deleted your recording/)
    expect(screen.getByRole('heading', { name: 'Your recordings' })).toHaveFocus()
    expect(screen.getByText('You have no recordings yet.')).toBeInTheDocument()
  })

  it('sends nothing when the confirmation is cancelled', async () => {
    confirmWith(false)
    const { fetch } = page()
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m1')))
    await settle()

    expect(calls(fetch, 'DELETE /api/recordings/m1')).toHaveLength(0)
    expect(recordingRows()).toHaveLength(2)
  })

  it('treats a 404 as already deleted', async () => {
    confirmWith(true)
    page({ 'DELETE /api/recordings/m1': envelope(404, 'Recording not found') })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m1')))

    expect(await screen.findByText(/^Deleted your recording/)).toBeInTheDocument()
    expect(recordingRows()).toHaveLength(1)
  })

  it('on a 409 shows the row as used in a project, explains, and keeps focus in the row', async () => {
    confirmWith(true)
    page({ 'DELETE /api/recordings/m1': envelope(409, 'Used in a project') })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m1')))

    expect(await screen.findByRole('alert')).toHaveTextContent(/is used in a project, so it can't be deleted/)
    const row = rowFor('m1')
    expect(within(row).getByText('Used in a project')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: /^Delete/ })).toBeNull()
    expect(playButton(row)).toHaveFocus()
  })

  it('keeps the row after a server error and lets you try again', async () => {
    confirmWith(true)
    const { routes } = page({ 'DELETE /api/recordings/m1': envelope(500, 'Something went wrong') })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m1')))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Couldn't delete your recording from .+\. Try again\./)
    const retry = deleteButton(rowFor('m1'))
    expect(retry).not.toHaveAttribute('aria-disabled', 'true')

    routes['DELETE /api/recordings/m1'] = { status: 204 }
    await user.click(retry)
    expect(await screen.findByText(/^Deleted your recording/)).toBeInTheDocument()
    expect(recordingRows()).toHaveLength(1)
  })

  it('marks the row as deleting while the request runs', async () => {
    confirmWith(true)
    const pending = held({ status: 204 })
    page({ 'DELETE /api/recordings/m1': pending.route })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m1')))
    const busy = within(rowFor('m1')).getByRole('button', { name: /^Deleting/ })
    expect(busy).toHaveAttribute('aria-disabled', 'true')

    pending.release()
    expect(await screen.findByText(/^Deleted your recording/)).toBeInTheDocument()
  })

  it('plays in the player bar, and the row’s button follows the bar', async () => {
    // Like an old WebM recording, the media reports no length of its own.
    media.restore()
    media = installMedia({ durationSeconds: Number.POSITIVE_INFINITY })
    page({}, [{ ...NEW, name: 'porch-riff.wav' }, MID])
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    await user.click(playButton(rowFor('m1')))
    await within(rowFor('m1')).findByRole('button', { name: /^Pause/ })
    const bar = screen.getByRole('region', { name: 'Player' })
    expect(within(bar).getByRole('link', { name: 'porch-riff.wav' })).toHaveAttribute('href', '/my')
    expect(within(bar).getByText(/^Your recording · Nov 14, 2026/)).toBeInTheDocument()
    expect(within(bar).getByText('0:00 / 1:05')).toBeInTheDocument()

    await user.click(within(bar).getByRole('button', { name: /^Pause your recording/ }))
    expect(within(rowFor('m1')).getByRole('button', { name: /^Play/ })).toBeEnabled()
    await user.click(playButton(rowFor('m1')))
    expect(within(bar).getByRole('button', { name: /^Pause your recording/ })).toBeInTheDocument()
  })

  it('shows a recording that cannot play in the bar, with Retry', async () => {
    page({ 'GET /api/recordings/m1/playback-url': envelope(500, 'Server error') })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    await user.click(playButton(rowFor('m1')))
    const bar = screen.getByRole('region', { name: 'Player' })
    expect(await within(bar).findByRole('alert')).toHaveTextContent('Server error')
    expect(within(bar).getByRole('button', { name: /^Retry your recording/ })).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('keeps playing when another recording is deleted', async () => {
    confirmWith(true)
    page({ 'DELETE /api/recordings/m3': { status: 204 } })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    await user.click(playButton(rowFor('m1')))
    await within(rowFor('m1')).findByRole('button', { name: /^Pause/ })

    await user.click(deleteButton(rowFor('m3')))
    await screen.findByText(/^Deleted your recording/)

    expect(within(screen.getByRole('region', { name: 'Player' })).getByRole('button', { name: /^Pause your recording/ })).toBeInTheDocument()
  })

  it('stops playback of the recording being deleted', async () => {
    confirmWith(true)
    page({ 'DELETE /api/recordings/m1': { status: 204 } })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    await user.click(playButton(rowFor('m1')))
    await within(rowFor('m1')).findByRole('button', { name: /^Pause/ })
    media.pause.mockClear()

    await user.click(deleteButton(rowFor('m1')))
    await screen.findByText(/^Deleted your recording/)

    expect(media.pause).toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
  })

  it('stops playback started on the row while its delete was in flight', async () => {
    confirmWith(true)
    const pending = held({ status: 204 })
    page({ 'DELETE /api/recordings/m1': pending.route })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })

    await user.click(deleteButton(rowFor('m1')))
    await user.click(playButton(rowFor('m1')))
    await within(rowFor('m1')).findByRole('button', { name: /^Pause/ })
    media.pause.mockClear()
    pending.release()

    await screen.findByText(/^Deleted your recording/)
    expect(media.pause).toHaveBeenCalled()
  })

  it('plays only the latest row when Play on row B supersedes row A’s pending URL', async () => {
    const played: string[] = []
    media.play.mockImplementation(function (this: HTMLMediaElement) {
      played.push(this.src)
      return Promise.resolve()
    })
    const first = held(playbackUrl('m1'))
    page({ 'GET /api/recordings/m1/playback-url': first.route })
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    const audio = document.querySelector('audio[hidden]') as HTMLAudioElement

    await user.click(playButton(rowFor('m1')))
    await user.click(playButton(rowFor('m3')))
    expect(await within(rowFor('m3')).findByRole('button', { name: /^Pause/ })).toBeInTheDocument()

    first.release()
    await settle()

    expect(audio.src).toBe('https://s3/m3')
    expect(played).not.toContain('https://s3/m1')
    expect(within(rowFor('m1')).getByRole('button', { name: /^Play/ })).toBeEnabled()
    expect(within(rowFor('m3')).getByRole('button', { name: /^Pause/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('My projects saved recordings', () => {
  const MB = 1024 * 1024
  const S3 = 'https://bucket.s3.example.com/'
  const space = (usedBytes: number) => envelope(200, 'OK', { usedBytes, limitBytes: 1000 * MB })
  const LEFTOVER = { ...NEW, name: 'riff.wav', deleteAfter: '2099-11-16T12:00:00.000Z' }
  const flac = (name: string, size?: number) => {
    const file = new File(['fLaC-bytes'], name, { type: 'audio/flac' })
    if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
    return file
  }
  /** Presigns rec1, rec2, … in turn and confirms each as a saved recording. */
  function saves(): Routes {
    let n = 0
    const routes: Routes = {
      'POST /api/recordings': () => {
        n += 1
        return envelope(201, 'Upload URL created', { recordingId: `rec${n}`, url: S3, fields: { key: `pending/u1/${n}` } })
      },
    }
    for (const i of [1, 2]) routes[`POST /api/recordings/rec${i}/confirm`] = envelope(200, 'OK', { ...NEW, id: `rec${i}`, saved: true })
    return routes
  }
  const bodies = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
    calls(fetch, key).map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)

  it('shows the space used, and refuses a save past the limit with the server’s message, leaving the list as it was', async () => {
    const { fetch } = page({
      'GET /api/recordings/space': space(980 * MB),
      'POST /api/recordings': envelope(409, 'Not enough room to save this: 980 MB of 1 GB used. Delete a saved recording to make room.'),
    })
    const user = userEvent.setup()
    expect(await screen.findByText('980 MB of 1 GB used')).toBeInTheDocument()
    await user.upload(screen.getByLabelText('Save recordings'), flac('take.flac', 40 * MB))
    expect(await screen.findByText(/Couldn't save take\.flac\. Not enough room to save this: 980 MB of 1 GB used/)).toBeInTheDocument()
    expect(bodies(fetch, 'POST /api/recordings')).toEqual([expect.objectContaining({ size: 40 * MB, save: true })])
    expect(calls(fetch, 'GET /api/recordings?mine=true')).toHaveLength(1)
    expect(recordingRows()).toHaveLength(2)
  })

  it('saves two files, then lists them as saved and shows the space they use', async () => {
    let saved = false
    const { fetch } = page({
      ...saves(),
      'GET /api/recordings/space': () => space(saved ? 20 * MB : 0),
      'GET /api/recordings?mine=true': () =>
        envelope(200, 'OK', saved ? [{ ...NEW, name: 'a.flac', saved: true }, { ...MID, name: 'b.flac', saved: true }] : []),
      'POST /api/recordings/rec2/confirm': () => {
        saved = true
        return envelope(200, 'OK', { ...NEW, id: 'rec2', saved: true })
      },
    })
    const user = userEvent.setup()
    await screen.findByText('0 MB of 1 GB used')
    await user.upload(screen.getByLabelText('Save recordings'), [flac('a.flac'), flac('b.flac')])

    expect(await screen.findByText('Saved 2 recordings.')).toBeInTheDocument()
    expect(bodies(fetch, 'POST /api/recordings').map((b) => [b.name, b.save])).toEqual([['a.flac', true], ['b.flac', true]])
    await screen.findByRole('list', { name: 'Your recordings' })
    expect(recordingRows().map((row) => within(row).getByText('Saved')).length).toBe(2)
    expect(await screen.findByText('20 MB of 1 GB used')).toBeInTheDocument()
  })

  it('refuses a MIDI file before uploading anything', async () => {
    const { fetch } = page()
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    const bytes = new Uint8Array([
      ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0],
      ...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 12],
      ...[0x00, 0x90, 0x3c, 0x40, 0x60, 0x80, 0x3c, 0x40, 0x00, 0xff, 0x2f, 0x00],
    ])
    const midi = new File([bytes], 'riff.mid', { type: 'audio/midi' })
    await user.upload(screen.getByLabelText('Save recordings'), midi)
    expect(await screen.findByText(/riff\.mid: That’s a MIDI file/)).toBeInTheDocument()
    expect(calls(fetch, 'POST /api/recordings')).toHaveLength(0)
  })

  it('keeps a leftover: the row turns Saved, loses its removal time, says so, and focus goes to its Play', async () => {
    const { fetch } = page({
      'POST /api/recordings/m1/keep': envelope(200, 'OK', { ...LEFTOVER, deleteAfter: undefined, saved: true }),
    }, [LEFTOVER, MID])
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    const keep = within(rowFor('m1')).getByRole('button', { name: /^Keep your recording “riff\.wav” from Nov 14, 2026/ })
    await user.click(keep)

    expect(await screen.findByText(/^Kept your recording “riff\.wav”/)).toBeInTheDocument()
    expect(rowFor('m1')).toHaveTextContent('Saved')
    expect(rowFor('m1')).not.toHaveTextContent(/Deleted after/)
    expect(within(rowFor('m1')).queryByRole('button', { name: /^Keep/ })).toBeNull()
    expect(playButton(rowFor('m1'))).toHaveFocus()
    expect(calls(fetch, 'POST /api/recordings/m1/keep')).toHaveLength(1)
  })

  it('leaves a leftover as it was when Keep is refused for space, with focus still on Keep', async () => {
    page({
      'POST /api/recordings/m1/keep': envelope(409, 'Not enough room to save this: 990 MB of 1 GB used. Delete a saved recording to make room.'),
    }, [LEFTOVER, MID])
    const user = userEvent.setup()
    await screen.findByRole('list', { name: 'Your recordings' })
    const keep = within(rowFor('m1')).getByRole('button', { name: /^Keep/ })
    await user.click(keep)

    expect(await screen.findByRole('alert')).toHaveTextContent(/990 MB of 1 GB used/)
    expect(rowFor('m1')).toHaveTextContent(/Deleted after/)
    expect(rowFor('m1')).not.toHaveTextContent('Saved')
    expect(within(rowFor('m1')).getByRole('button', { name: /^Keep/ })).toHaveFocus()
  })

  it('names the version using a recording as a link, with no Delete or Keep', async () => {
    page({}, [NEW, { ...USED, usedIn: { projectId: 'p7', projectTitle: 'Dm87', version: 3 } }])
    await screen.findByRole('list', { name: 'Your recordings' })
    const used = rowFor('m2')
    expect(used).toHaveTextContent('Used in Dm87 v3')
    expect(within(used).getByRole('link', { name: 'Dm87 v3' })).toHaveAttribute('href', '/projects/p7?v=3')
    expect(within(used).queryByRole('button', { name: /^(Delete|Keep)/ })).toBeNull()
  })
})

describe('My projects owner and contributor status', () => {
  const projectRow = (title: string) =>
    within(screen.getByRole('list', { name: 'Your projects' }))
      .getAllByRole('listitem')
      .find((row) => within(row).queryByRole('link', { name: new RegExp(title) }))!
  const versionRow = () => within(screen.getByRole('list', { name: 'Versions you added' })).getAllByRole('listitem')[0]

  it('closes a project after confirmation, and its badge follows', async () => {
    const user = userEvent.setup()
    confirmWith(true)
    const { fetch } = page({ 'PATCH /api/projects/p1': envelope(200, 'Project updated', { ...NIGHT, status: 'closed' }) })
    await screen.findByRole('list', { name: 'Your projects' })
    await user.click(within(projectRow('Night Drive')).getByRole('button', { name: 'Close Night Drive' }))

    expect(await within(projectRow('Night Drive')).findByRole('button', { name: 'Reopen Night Drive' })).toBeInTheDocument()
    expect(within(projectRow('Night Drive')).getByText('Closed')).toBeInTheDocument()
    expect(calls(fetch, 'PATCH /api/projects/p1').map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { status: 'closed' },
    ])
  })

  it('reopens a closed project without asking', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    const { fetch } = page({ 'PATCH /api/projects/p2': envelope(200, 'Project updated', { ...OLD, status: 'open' }) })
    await screen.findByRole('list', { name: 'Your projects' })
    await user.click(within(projectRow('Old Song')).getByRole('button', { name: 'Reopen Old Song' }))

    expect(await within(projectRow('Old Song')).findByText('Open')).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
    expect(calls(fetch, 'PATCH /api/projects/p2').map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { status: 'open' },
    ])
    expect(within(projectRow('Old Song')).getByRole('link', { name: /Old Song/ })).toHaveAttribute('href', '/projects/p2')
  })

  it('shows Pending until the owner approves, then Approved', async () => {
    page()
    await screen.findByRole('list', { name: 'Versions you added' })
    expect(within(versionRow()).getByText('Pending')).toBeInTheDocument()

    cleanup()
    page({ 'GET /api/contributions?mine=true': envelope(200, 'OK', [{ ...CONTRIBUTION, approved: true }]) })
    await screen.findByRole('list', { name: 'Versions you added' })
    expect(within(versionRow()).getByText('Approved')).toBeInTheDocument()
    expect(within(versionRow()).queryByText('Pending')).not.toBeInTheDocument()
  })

  it('shows Pending for a version with no approval recorded', async () => {
    const { approved: _ignored, ...unrecorded } = CONTRIBUTION
    page({ 'GET /api/contributions?mine=true': envelope(200, 'OK', [unrecorded]) })
    await screen.findByRole('list', { name: 'Versions you added' })
    expect(within(versionRow()).getByText('Pending')).toBeInTheDocument()
  })
})
