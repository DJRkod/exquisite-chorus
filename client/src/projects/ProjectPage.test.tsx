import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { envelope, sentBody, type Reply, type Routes } from '../test/fakeApi.ts'
import { FakeAudioContext, installMedia } from '../test/fakeMedia.ts'
import { renderApp } from '../test/renderApp.tsx'
import { BUILT_ON_VERSION, EDIT_NEEDS_TAG, REPLACE_NEEDS_FILE, STEM_NEEDS_PART } from '@exquisite-chorus/shared/messages'
import { encodeOutline } from '@exquisite-chorus/shared/outline'
import { FakeXHR } from '../test/fakeMedia.ts'
import { readZip } from '../test/readZip.ts'

const MAYA = { id: 'u-maya', email: 'maya@example.com', displayName: 'Maya Okafor', skills: [] }
const RILEY = { id: 'u-riley', email: 'riley@example.com', displayName: 'Riley Chen', skills: [] }

const PROJECT = {
  id: 'p1',
  ownerId: 'u-maya',
  ownerDisplayName: 'Maya Okafor',
  title: 'Porch Song',
  description: null,
  bpm: 84,
  musicalKey: 'G major',
  genres: [],
  moods: ['Mellow'],
  needs: ['Bass', 'Drums'],
  status: 'open',
  stems: true,
  currentVersion: 9,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
}

function ver(version: number, parentVersion: number | null, extra: Record<string, unknown> = {}) {
  return {
    id: `c${version}`,
    projectId: 'p1',
    contributorId: `u${version}`,
    contributorDisplayName: `Player ${version}`,
    version,
    note: `Note for v${version}`,
    recordingId: null,
    createdAt: new Date(Date.UTC(2026, 10, version)).toISOString(),
    parentVersion,
    ...extra,
  }
}

/** A version made before stems as the server lists it: its full mix as one stem. */
function withFullMix(node: ReturnType<typeof ver>, recordingId: string, labels = ['Other instrument']) {
  return {
    ...node,
    recordingId,
    finishedMix: null,
    stems: [{
      recordingId, labels, name: 'Full mix', fromMix: true, playerId: node.contributorId, playerDisplayName: node.contributorDisplayName,
      addedIn: node.version, edits: [], replaces: null, volume: 1, muted: false,
    }],
  }
}

// v6 and v9 approved; v9 is newer, so it opens by default.
const VERSIONS = [
  ver(1, null),
  ver(2, 1),
  ver(3, 2),
  ver(4, 1),
  ver(5, 4),
  ver(6, 3, { approved: true }),
  ver(9, 5, { approved: true }),
]

function page(route: Parameters<typeof renderApp>[0] = '/projects/p1', routes: Routes = {}, user: unknown = MAYA) {
  return renderApp(route, {
    'GET /api/auth/me': envelope(200, 'OK', user),
    'GET /api/projects/p1': envelope(200, 'OK', PROJECT),
    'GET /api/projects/p1/contributions': envelope(200, 'OK', VERSIONS),
    ...routes,
  })
}

const card = () => screen.findByRole('article', { name: /^Open version/ })
const address = () => screen.getByTestId('address').textContent

describe('ProjectPage', () => {
  it('shows the title, the tags it has, and what it needs', async () => {
    page()
    expect(await screen.findByRole('heading', { level: 1, name: 'Porch Song' })).toBeInTheDocument()
    expect(screen.getByText('by Maya Okafor')).toBeInTheDocument()
    const tags = within(screen.getByRole('list', { name: 'Tags' })).getAllByRole('listitem')
    expect(tags.map((t) => t.textContent)).toEqual(['84 BPM', 'G major', 'Mood: Mellow'])
    const needs = within(screen.getByRole('list', { name: 'Needs' })).getAllByRole('listitem')
    expect(needs.map((t) => t.textContent)).toEqual(['Bass', 'Drums'])
  })

  it('shows a need with its description, and a custom genre in place of Other', async () => {
    page('/projects/p1', {
      'GET /api/projects/p1': envelope(200, 'OK', {
        ...PROJECT,
        genres: ['Other'],
        genreNote: 'Shoegaze',
        needs: ['Other Woodwinds', 'Bass'],
        needNotes: { 'Other Woodwinds': ['oboe'] },
      }),
    })
    await screen.findByRole('heading', { level: 1, name: 'Porch Song' })
    const tags = within(screen.getByRole('list', { name: 'Tags' })).getAllByRole('listitem')
    expect(tags.map((t) => t.textContent)).toContain('Genre: Shoegaze')
    const needs = within(screen.getByRole('list', { name: 'Needs' })).getAllByRole('listitem')
    expect(needs.map((t) => t.textContent)).toEqual(['Other woodwinds · oboe', 'Bass'])
  })

  it('highlights the needs you play and leaves the others plain, a family need for an instrument you play included', async () => {
    page(
      '/projects/p1',
      { 'GET /api/projects/p1': envelope(200, 'OK', { ...PROJECT, needs: ['Bass', 'Drums', 'Woodwinds'] }) },
      { ...RILEY, skills: ['Bass', 'Saxophone'] },
    )
    await screen.findByRole('heading', { level: 1, name: 'Porch Song' })
    const needs = within(screen.getAllByRole('list', { name: 'Needs' })[0]).getAllByRole('listitem')
    expect(needs.map((t) => t.textContent)).toEqual(['✓Bass (you play this)', 'Drums', 'Woodwinds'])
    expect(needs.map((t) => t.classList.contains('hit'))).toEqual([true, false, false])
  })

  it('highlights an instrument need for someone who plays its family', async () => {
    page(
      '/projects/p1',
      { 'GET /api/projects/p1': envelope(200, 'OK', { ...PROJECT, needs: ['Bass', 'Xylophone'] }) },
      { ...RILEY, skills: ['Percussion'] },
    )
    await screen.findByRole('heading', { level: 1, name: 'Porch Song' })
    const needs = within(screen.getAllByRole('list', { name: 'Needs' })[0]).getAllByRole('listitem')
    expect(needs.map((t) => t.textContent)).toEqual(['Bass', '✓Xylophone (you play this)'])
  })

  it('opens the newest approved version by default', async () => {
    page()
    expect(await card()).toHaveAccessibleName('Open version: v9')
  })

  it('falls back to the default for a version that does not exist', async () => {
    page('/projects/p1?v=42')
    expect(await card()).toHaveAccessibleName('Open version: v9')
  })

  it('opens the version in the address and records the one you click', async () => {
    const user = userEvent.setup()
    page('/projects/p1?v=3')
    expect(await card()).toHaveAccessibleName('Open version: v3')
    await user.click(screen.getByRole('button', { name: /^v5 by Player 5/ }))
    expect(await card()).toHaveAccessibleName('Open version: v5')
    expect(address()).toBe('/projects/p1?v=5')
    expect(screen.getByText('Opened v5 by Player 5')).toBeInTheDocument()
  })

  it('keeps the open version when the owner unapproves it', async () => {
    const user = userEvent.setup()
    page('/projects/p1', { 'DELETE /api/projects/p1/contributions/9/approval': { status: 204 } })
    await card()
    await user.click(screen.getByRole('button', { name: 'Unapprove v9' }))
    expect(await screen.findByRole('button', { name: 'Approve v9' })).toBeEnabled()
    expect(await card()).toHaveAccessibleName('Open version: v9')
    expect(screen.getByRole('button', { name: /^v9 by Player 9$/ })).toBeInTheDocument()
  })

  it('keeps keyboard focus on the approve button through the toggle', async () => {
    const user = userEvent.setup()
    let settle = () => {}
    const reply = new Promise<void>((resolve) => {
      settle = resolve
    })
    const { fetch } = page('/projects/p1', {
      'DELETE /api/projects/p1/contributions/9/approval': async () => {
        await reply
        return { status: 204 }
      },
    })
    await card()
    screen.getByRole('button', { name: 'Unapprove v9' }).focus()
    await user.keyboard('{Enter}')
    // While the request is out, the button stays focused and ignores presses.
    const pending = screen.getByRole('button', { name: 'Approve v9' })
    expect(pending).toHaveFocus()
    expect(pending).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Enter}')
    settle()
    const done = await screen.findByRole('button', { name: 'Approve v9' })
    await waitFor(() => expect(done).not.toHaveAttribute('aria-disabled'))
    expect(done).toHaveFocus()
    expect(done).toHaveAttribute('aria-pressed', 'false')
    expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/9/approval'))).toHaveLength(1)
  })

  it('undoes an approval the server refuses', async () => {
    const user = userEvent.setup()
    page('/projects/p1?v=3', { 'PUT /api/projects/p1/contributions/3/approval': envelope(500, 'Server error') })
    await card()
    await user.click(screen.getByRole('button', { name: 'Approve v3' }))
    expect(await within(await card()).findByText("Couldn't approve v3.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve v3' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('treats a 403 the same way', async () => {
    const user = userEvent.setup()
    page('/projects/p1?v=3', { 'PUT /api/projects/p1/contributions/3/approval': envelope(403, 'Not your project') })
    await card()
    await user.click(screen.getByRole('button', { name: 'Approve v3' }))
    expect(await within(await card()).findByText("Couldn't approve v3.")).toBeInTheDocument()
  })

  it('shows approval controls to the owner only', async () => {
    page('/projects/p1', {}, RILEY)
    await card()
    expect(screen.queryByRole('button', { name: /^(un)?approve v/i })).not.toBeInTheDocument()
  })

  it.each([
    ['does not exist', envelope(404, 'Project not found')],
    ['has a malformed id', envelope(400, 'Invalid project id')],
  ])('says not found, without Retry, when the project %s', async (_label, reply) => {
    page('/projects/p1', { 'GET /api/projects/p1': reply })
    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('offers Retry when loading fails', async () => {
    const user = userEvent.setup()
    const { routes } = page('/projects/p1', { 'GET /api/projects/p1': envelope(500, 'Server error') })
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load this project.")
    routes['GET /api/projects/p1'] = envelope(200, 'OK', PROJECT)
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await card()).toBeInTheDocument()
  })

  it('says when there are no versions yet', async () => {
    page('/projects/p1', { 'GET /api/projects/p1/contributions': envelope(200, 'OK', []) })
    expect(await screen.findByText('No versions yet.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Porch Song' })).toBeInTheDocument()
  })

  it('starts a contribution on the open version from Add your part', async () => {
    const user = userEvent.setup()
    page('/projects/p1?v=3', { 'GET /api/projects/p1': envelope(200, 'OK', { ...PROJECT, stems: true }) })
    await card()
    await user.click(screen.getByRole('button', { name: 'Add your part on top of v3' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Build on v3' })).toBeInTheDocument()
    expect(address()).toBe('/projects/p1/contribute?base=3')
  })

  it('offers no Add your part on a closed project', async () => {
    page('/projects/p1?v=3', { 'GET /api/projects/p1': envelope(200, 'OK', { ...PROJECT, status: 'closed' }) })
    await card()
    expect(screen.queryByRole('button', { name: /Add your part/ })).not.toBeInTheDocument()
    expect(screen.getByText('Closed to new parts.')).toBeInTheDocument()
  })

  it('says nothing about closing on an open project', async () => {
    page('/projects/p1?v=3')
    await card()
    expect(screen.queryByText('Closed to new parts.')).not.toBeInTheDocument()
  })

})

describe('ProjectPage on a project made before stems', () => {
  const OLD = { ...PROJECT, stems: undefined }
  // Each version plays its full mix as one stem, labelled with what it added.
  const added: Record<number, string[]> = { 1: [], 2: ['Bass'], 3: ['Drums'], 4: ['Drums'], 5: ['Bass'], 6: ['Keys'], 9: ['Vocals'] }
  const fullMix = (version: number) => ({
    recordingId: `r${version}`,
    labels: added[version].length ? added[version] : ['Other instrument'],
    name: 'Full mix',
    fromMix: true,
    playerId: `u${version}`,
    playerDisplayName: `Player ${version}`,
    addedIn: version,
    edits: [],
    replaces: null,
    volume: 1,
    muted: false,
  })
  const OLD_VERSIONS = VERSIONS.map((v) => ({ ...v, recordingId: `r${v.version}`, skillsAdded: added[v.version], stems: [fullMix(v.version)], finishedMix: null }))
  const oldPage = (route = '/projects/p1') =>
    page(route, { 'GET /api/projects/p1': envelope(200, 'OK', OLD), 'GET /api/projects/p1/contributions': envelope(200, 'OK', OLD_VERSIONS) })

  it('offers Add your part, and plays and downloads each version’s full mix as its one stem', async () => {
    oldPage()
    const open = await card()
    expect(within(open).getByRole('button', { name: 'Add your part on top of v9' })).toBeInTheDocument()
    expect(within(within(open).getByRole('list', { name: 'Stems' })).getByRole('listitem')).toHaveTextContent('Full mix (Vocals) — Player 9')
    expect(within(open).getByRole('button', { name: 'Play v9' })).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Download all' })).toBeInTheDocument()
    expect(screen.queryByText(/made before stems/)).not.toBeInTheDocument()
  })

  it('lists every part along the line in a full mix, and Other instrument for an original that lists none', async () => {
    oldPage()
    const open = await card()
    const chips = within(within(open).getByRole('list', { name: 'In this mix' })).getAllByRole('listitem')
    expect(chips.map((c) => c.textContent)).toEqual(['Drums', 'Bass', '+ Vocals (added in v9)'])
    cleanup()
    oldPage('/projects/p1?v=1')
    const original = await card()
    expect(within(within(original).getByRole('list', { name: 'In this mix' })).getAllByRole('listitem').map((c) => c.textContent)).toEqual(['Other instrument'])
  })
})

describe('ProjectPage version needs', () => {
  // Maya owns the project and v1; Riley made v2 on v1 and v3 on v2.
  const NEEDS_VERSIONS = [
    ver(1, null, { contributorId: 'u-maya', contributorDisplayName: 'Maya Okafor', needs: ['Bass', 'Drums'], needNotes: {} }),
    ver(2, 1, { contributorId: 'u-riley', contributorDisplayName: 'Riley Chen', skillsAdded: ['Bass'], needs: ['Drums'], needNotes: {} }),
    ver(3, 2, {
      contributorId: 'u-riley', contributorDisplayName: 'Riley Chen', skillsAdded: ['Keys'],
      needs: ['Drums', 'Other Strings'], needNotes: { 'Other Strings': ['cello'] },
    }),
  ]
  const needsPage = (route: string, user: unknown, routes: Routes = {}) =>
    page(route, {
      'GET /api/projects/p1/contributions': envelope(200, 'OK', NEEDS_VERSIONS.map((v) => withFullMix(v, `r${v.version}`, (v as { skillsAdded?: string[] }).skillsAdded ?? ['Other instrument']))),
      ...routes,
    }, user)
  const cardNeeds = async () =>
    within(within(await card()).getByRole('list', { name: 'Needs' })).getAllByRole('listitem').map((chip) => chip.textContent)
  const headerNeeds = () =>
    within(screen.getAllByRole('list', { name: 'Needs' })[0]).getAllByRole('listitem').map((chip) => chip.textContent)
  const saved = (version: number, needs: string[], needNotes = {}) =>
    envelope(200, 'Version needs updated', { ...NEEDS_VERSIONS[version - 1], needs, needNotes })

  it('shows a version’s own needs and everything in its mix, and the header lists every version’s needs', async () => {
    needsPage('/projects/p1?v=3', RILEY)
    expect(await cardNeeds()).toEqual(['Drums', 'Other strings · cello'])
    const mix = within(await card()).getByRole('list', { name: 'In this mix' })
    expect(within(mix).getAllByRole('listitem').map((chip) => chip.textContent)).toEqual(['Bass', '+ Keys (added in v3)'])
    expect(headerNeeds()).toEqual(['Bass', 'Drums', 'Other strings · cello'])
  })

  it('lets only each version’s author edit its needs', async () => {
    const user = userEvent.setup()
    needsPage('/projects/p1?v=2', RILEY)
    expect(within(await card()).getByRole('button', { name: 'Edit needs' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^v1 by Maya/ }))
    expect(within(await card()).queryByRole('button', { name: 'Edit needs' })).not.toBeInTheDocument()
  })

  it('gives the owner the editor on the original only', async () => {
    const user = userEvent.setup()
    needsPage('/projects/p1?v=1', MAYA)
    expect(within(await card()).getByRole('button', { name: 'Edit needs' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^v2 by Riley/ }))
    expect(within(await card()).queryByRole('button', { name: 'Edit needs' })).not.toBeInTheDocument()
  })

  it('gives another viewer no editor', async () => {
    needsPage('/projects/p1?v=2', { id: 'u-kai', email: 'kai@example.com', displayName: 'Kai', skills: [] })
    await card()
    expect(screen.queryByRole('button', { name: 'Edit needs' })).not.toBeInTheDocument()
  })

  it('saves new needs, updates the card and the header, announces it, and returns focus to Edit needs', async () => {
    const user = userEvent.setup()
    const { fetch } = needsPage('/projects/p1?v=2', RILEY, {
      'PUT /api/projects/p1/contributions/2/needs': saved(2, ['Drums', 'Keys']),
    })
    await user.click(within(await card()).getByRole('button', { name: 'Edit needs' }))
    expect(screen.getByText('What does v2 need?')).toHaveFocus()
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Save needs' }))
    expect(await screen.findByText('Saved the needs of v2.')).toBeInTheDocument()
    expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/needs')).toEqual({ needs: ['Drums', 'Keys'], needNotes: {} })
    expect(await cardNeeds()).toEqual(['Drums', 'Keys'])
    expect(headerNeeds()).toEqual(['Bass', 'Drums', 'Keys', 'Other strings · cello'])
    expect(screen.getByRole('button', { name: 'Edit needs' })).toHaveFocus()
  })

  it('locks the choices while the save is in flight', async () => {
    const user = userEvent.setup()
    needsPage('/projects/p1?v=2', RILEY, { 'PUT /api/projects/p1/contributions/2/needs': () => new Promise(() => {}) })
    await user.click(within(await card()).getByRole('button', { name: 'Edit needs' }))
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Save needs' }))
    expect(await screen.findByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('checkbox', { name: 'Keys' })).toBeDisabled()
  })

  it('keeps the edit and shows the error when saving fails, and lets the author retry', async () => {
    const user = userEvent.setup()
    let fail = true
    needsPage('/projects/p1?v=2', RILEY, {
      'PUT /api/projects/p1/contributions/2/needs': () => (fail ? envelope(500, 'Server error') : saved(2, ['Drums', 'Keys'])),
    })
    await user.click(within(await card()).getByRole('button', { name: 'Edit needs' }))
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: 'Save needs' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save the needs of v2. Server error')
    expect(screen.getByRole('checkbox', { name: 'Keys' })).toBeChecked()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Save needs' }))
    expect(await screen.findByText('Saved the needs of v2.')).toBeInTheDocument()
    expect(await cardNeeds()).toEqual(['Drums', 'Keys'])
  })

  it('restores the saved needs on Cancel and returns focus to Edit needs', async () => {
    const user = userEvent.setup()
    needsPage('/projects/p1?v=2', RILEY)
    await user.click(within(await card()).getByRole('button', { name: 'Edit needs' }))
    await user.click(screen.getByRole('checkbox', { name: 'Drums' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await cardNeeds()).toEqual(['Drums'])
    expect(screen.getByRole('button', { name: 'Edit needs' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Edit needs' }))
    expect(screen.getByRole('checkbox', { name: 'Drums' })).toBeChecked()
  })

  it('drops an unsaved edit when another version opens, sending nothing', async () => {
    const user = userEvent.setup()
    const { fetch } = needsPage('/projects/p1?v=2', RILEY)
    await user.click(within(await card()).getByRole('button', { name: 'Edit needs' }))
    await user.click(screen.getByRole('checkbox', { name: 'Keys' }))
    await user.click(screen.getByRole('button', { name: /^v3 by Riley/ }))
    expect(await card()).toHaveAccessibleName('Open version: v3')
    expect(screen.queryByRole('button', { name: 'Save needs' })).not.toBeInTheDocument()
    expect(await cardNeeds()).toEqual(['Drums', 'Other strings · cello'])
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
  })

  it('says when nothing is needed', async () => {
    needsPage('/projects/p1?v=1', MAYA, {
      'GET /api/projects/p1/contributions': envelope(200, 'OK', [{ ...NEEDS_VERSIONS[0], needs: [] }]),
    })
    await card()
    expect(screen.getByText('Nothing needed right now')).toBeInTheDocument()
    expect(within(await card()).getByText('Needs nothing right now')).toBeInTheDocument()
  })
})

describe('ProjectPage contribution levels', () => {
  /** Each level on the open card as [label, value]. */
  async function levels() {
    const list = within(await card()).getByLabelText('How it was made')
    return Array.from(list.querySelectorAll('dt')).map((dt) => [dt.textContent, dt.nextElementSibling!.textContent])
  }

  it('shows the levels the sender stated, and Not stated for the rest', async () => {
    page('/projects/p1?v=3', {
      'GET /api/projects/p1/contributions': envelope(200, 'OK', [
        ...VERSIONS.filter((v) => v.version !== 3),
        ver(3, 2, { postProcessing: 'Lightly Corrected', effects: 'Light', ai: null }),
      ]),
    })
    expect(await levels()).toEqual([['Post-processing', 'Lightly Corrected'], ['Effects', 'Light'], ['AI', 'Not stated']])
  })

  it('shows full AI as Full', async () => {
    page('/projects/p1?v=3', {
      'GET /api/projects/p1/contributions': envelope(200, 'OK', [
        ...VERSIONS.filter((v) => v.version !== 3),
        ver(3, 2, { ai: 'Full' }),
      ]),
    })
    expect((await levels())[2]).toEqual(['AI', 'Full'])
  })

  it('shows a version saved before the levels existed as Not stated three times', async () => {
    page('/projects/p1?v=3')
    expect(await levels()).toEqual([['Post-processing', 'Not stated'], ['Effects', 'Not stated'], ['AI', 'Not stated']])
  })
})

describe('ProjectPage sharing', () => {
  const link = (version: number) => new URL(`/projects/p1?v=${version}`, window.location.origin).href

  it('copies the resolved default version even if the address has no valid version', async () => {
    const user = userEvent.setup()
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    page('/projects/p1?v=42')
    await card()
    await user.click(screen.getByRole('button', { name: 'Share link' }))
    expect(write).toHaveBeenCalledWith(link(9))
    expect(await screen.findByText('Link copied!')).toBeInTheDocument()
  })

  it('copies the newly selected version and clears the previous confirmation', async () => {
    const user = userEvent.setup()
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    page('/projects/p1?v=3')
    await card()
    await user.click(screen.getByRole('button', { name: 'Share link' }))
    expect(await screen.findByText('Link copied!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^v5 by Player 5/ }))
    expect(screen.queryByText('Link copied!')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Share link' }))
    expect(write).toHaveBeenLastCalledWith(link(5))
  })

  it('offers a read-only link if clipboard access fails', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Clipboard denied'))
    page('/projects/p1?v=3', {}, RILEY)
    await card()
    await user.click(screen.getByRole('button', { name: 'Share link' }))
    const input = await screen.findByRole('textbox', { name: 'Project share link' })
    expect(input).toHaveValue(link(3))
    expect(input).toHaveAttribute('readonly')
    expect(screen.queryByText('Link copied!')).not.toBeInTheDocument()
  })

  it('copies the project link without a version when the history is empty', async () => {
    const user = userEvent.setup()
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    page('/projects/p1', { 'GET /api/projects/p1/contributions': envelope(200, 'OK', []) })
    await screen.findByText('No versions yet.')
    await user.click(screen.getByRole('button', { name: 'Share link' }))
    expect(write).toHaveBeenCalledWith(new URL('/projects/p1', window.location.origin).href)
  })

  it('returns a signed-out recipient to the shared version after sign-in', async () => {
    const user = userEvent.setup()
    page('/projects/p1?v=3', {
      'GET /api/auth/me': envelope(401, 'Not signed in'),
      'POST /api/auth/login': envelope(200, 'Signed in', RILEY),
    })
    await user.type(await screen.findByLabelText('Email'), RILEY.email)
    expect(address()).toBe('/signin')
    await user.type(screen.getByLabelText('Password'), 'test-password!')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await card()).toHaveAccessibleName('Open version: v3')
    expect(address()).toBe('/projects/p1?v=3')
  })
})

describe('ProjectPage recordings', () => {
  // v9 and v5 have a finished mix and no stems, so Play plays the one file; the rest have no audio.
  const WITH_RECORDINGS = VERSIONS.map((v) =>
    v.version === 9 || v.version === 5 ? { ...v, stems: [], finishedMix: { recordingId: `r${v.version}`, tags: ['Mixing'] } } : v,
  )
  const URL_OK = (n: number) => envelope(200, 'OK', { url: `https://s3/r${n}`, expiresAt: 'x' })
  let media: ReturnType<typeof installMedia>

  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  function recPage(routes: Routes = {}) {
    return page('/projects/p1', {
      'GET /api/projects/p1/contributions': envelope(200, 'OK', WITH_RECORDINGS),
      'GET /api/recordings/r9/playback-url': URL_OK(9),
      'GET /api/recordings/r5/playback-url': URL_OK(5),
      'GET https://s3/r9': { status: 200, body: 'bytes' },
      ...routes,
    })
  }

  it('plays the open version in the player bar, and keeps playing it when another version opens', async () => {
    const user = userEvent.setup()
    recPage()
    await card()
    await user.click(screen.getByRole('button', { name: 'Play v9' }))
    expect(await screen.findByRole('button', { name: 'Pause v9' })).toBeInTheDocument()
    const bar = screen.getByRole('region', { name: 'Player' })
    expect(within(bar).getByText('v9 · finished mix · Player 9')).toBeInTheDocument()

    media.pause.mockClear()
    await user.click(screen.getByRole('button', { name: /^v5 by Player 5/ }))
    expect(await screen.findByRole('button', { name: 'Play v5' })).toBeEnabled()
    expect(media.pause).not.toHaveBeenCalled()
    expect(within(bar).getByRole('button', { name: 'Pause Porch Song v9' })).toBeInTheDocument()
  })

  it('pauses on a second click', async () => {
    const user = userEvent.setup()
    recPage()
    await card()
    await user.click(screen.getByRole('button', { name: 'Play v9' }))
    await user.click(await screen.findByRole('button', { name: 'Pause v9' }))
    expect(await screen.findByRole('button', { name: 'Play v9' })).toBeEnabled()
  })

  it('ignores the silent unlock clip ending while the recording loads', async () => {
    const user = userEvent.setup()
    let answer: (reply: Reply) => void = () => {}
    recPage({ 'GET /api/recordings/r9/playback-url': () => new Promise<Reply>((resolve) => (answer = resolve)) })
    await card()
    await user.click(screen.getByRole('button', { name: 'Play v9' }))
    const audio = document.querySelector('audio')!
    expect(audio.src).toMatch(/^blob:/)
    act(() => {
      audio.dispatchEvent(new Event('ended'))
    })
    expect(screen.getByRole('button', { name: 'Loading…' })).toBeInTheDocument()
    answer(URL_OK(9))
    expect(await screen.findByRole('button', { name: 'Pause v9' })).toBeInTheDocument()
  })

  it('says in the player bar when a version cannot play, and only there', async () => {
    const user = userEvent.setup()
    recPage({ 'GET /api/recordings/r9/playback-url': envelope(500, 'Server error') })
    await card()
    await user.click(screen.getByRole('button', { name: 'Play v9' }))
    const bar = screen.getByRole('region', { name: 'Player' })
    expect(await within(bar).findByRole('alert')).toHaveTextContent('Server error')
    expect(within(bar).getByRole('button', { name: 'Retry Porch Song v9' })).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Play v9' })).toBeEnabled()
  })

})

describe('ProjectPage mixer', () => {
  // v9 plays its full mix as one stem; v3 has no audio.
  const WITH_RECORDING = VERSIONS.map((v) => (v.version === 9 ? withFullMix(v, 'r9') : v))
  const mine = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    ownerId: 'u-riley',
    status: 'ready',
    contentType: 'audio/flac',
    size: 9,
    durationMs: 3000,
    inProject: false,
    createdAt: '2026-12-01T12:00:00.000Z',
    ...extra,
  })
  const BASS = mine('rb', { name: 'Dm87 5 Bass' })
  const KEYS = mine('rk', { name: 'Keys take' })
  let media: ReturnType<typeof installMedia>

  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  function mixPage(recordings: unknown[], route = '/projects/p1', versions: unknown[] = WITH_RECORDING) {
    return page(
      route,
      {
        'GET /api/projects/p1/contributions': envelope(200, 'OK', versions),
        'GET /api/recordings?mine=true': envelope(200, 'OK', recordings),
        'GET /api/recordings/r9/playback-url': envelope(200, 'OK', { url: 'https://s3/r9', expiresAt: 'x' }),
        'GET /api/recordings/rb/playback-url': envelope(200, 'OK', { url: 'https://s3/rb', expiresAt: 'x' }),
        'GET /api/recordings/rk/playback-url': envelope(200, 'OK', { url: 'https://s3/rk', expiresAt: 'x' }),
        'GET https://s3/r9': { status: 200, body: 'v9' },
        'GET https://s3/rb': { status: 200, body: 'bass' },
        'GET https://s3/rk': { status: 200, body: 'keys' },
      },
      RILEY,
    )
  }

  const mixer = () => screen.findByRole('region', { name: 'Mixer' })
  /** Each track's volume slider, leaving out the listener's Master. */
  const sliders = () =>
    within(screen.getByRole('region', { name: 'Mixer' }))
      .queryAllByRole('slider')
      .filter((slider) => slider.getAttribute('aria-label') !== 'Master volume')
  const ctx = () => FakeAudioContext.instances[0]

  it('leaves out recordings already used in a version, by this project or another', async () => {
    mixPage([mine('rv', { name: 'porch-song-v1.wav', inProject: true }), BASS])
    const panel = await mixer()
    const sources = within(panel).getByRole('group', { name: 'Add your recordings' })
    expect(within(sources).getAllByRole('checkbox').map((box) => box.closest('label')!.textContent)).toEqual(['Dm87 5 Bass'])
  })

  it('says the viewer has no recordings to add, and still plays the version alone', async () => {
    const user = userEvent.setup()
    mixPage([])
    const panel = await mixer()
    expect(await within(panel).findByText(/^You have no recordings to add\./)).toBeInTheDocument()
    expect(sliders().map((s) => s.getAttribute('aria-label'))).toEqual(['Volume for Full mix (Other instrument) — Player 9'])

    await user.click(within(panel).getByRole('button', { name: 'Play mix' }))
    expect(await within(panel).findByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
    expect(ctx().sources).toHaveLength(1)
  })

  it('plays a ticked recording of the viewer’s with the open version', async () => {
    const user = userEvent.setup()
    const { fetch } = mixPage([BASS, mine('pending', { status: 'pending', name: 'Not ready' })])
    const panel = await mixer()
    const box = await within(panel).findByRole('checkbox', { name: 'Dm87 5 Bass' })
    expect(within(panel).queryByRole('checkbox', { name: 'Not ready' })).not.toBeInTheDocument()
    expect(sliders()).toHaveLength(1)

    await user.click(box)
    expect(sliders().map((s) => s.getAttribute('aria-label'))).toEqual([
      'Volume for Full mix (Other instrument) — Player 9',
      'Volume for Dm87 5 Bass',
    ])
    await user.click(within(panel).getByRole('button', { name: 'Play mix' }))
    expect(await within(panel).findByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
    expect(ctx().sources).toHaveLength(2)
    const fetched = fetch.mock.calls.map(([url]) => String(url))
    expect(fetched).toContain('https://s3/r9')
    expect(fetched).toContain('https://s3/rb')
  })

  it('labels a recording with no name by its date', async () => {
    mixPage([mine('rx')])
    const panel = await mixer()
    expect(await within(panel).findByRole('checkbox', { name: /^Recording from / })).toBeInTheDocument()
  })

  it('stops when another recording is ticked, keeping the earlier slider positions', async () => {
    const user = userEvent.setup()
    mixPage([BASS, KEYS])
    const panel = await mixer()
    await user.click(await within(panel).findByRole('checkbox', { name: 'Dm87 5 Bass' }))
    await user.click(within(panel).getByRole('button', { name: 'Play mix' }))
    await within(panel).findByRole('button', { name: 'Pause mix' })
    fireEvent.change(within(panel).getByRole('slider', { name: 'Volume for Dm87 5 Bass' }), { target: { value: '30' } })

    await user.click(within(panel).getByRole('checkbox', { name: 'Keys take' }))

    expect(await within(panel).findByRole('button', { name: 'Play mix' })).toBeEnabled()
    for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
    expect(within(panel).getByRole('slider', { name: 'Volume for Dm87 5 Bass' })).toHaveValue('30')
  })

  it('does not offer a version without a recording as a track', async () => {
    mixPage([BASS], '/projects/p1?v=3')
    const panel = await mixer()
    await within(panel).findByRole('checkbox', { name: 'Dm87 5 Bass' })
    expect(sliders()).toHaveLength(0)
    expect(within(panel).getByRole('button', { name: 'Play mix' })).toBeDisabled()
  })
})

describe('ProjectPage files', () => {
  /** A minimal hand-built Standard MIDI File: one track, middle C then E, a quarter note each. */
  const MIDI = Uint8Array.from([
    ...[0x4d, 0x54, 0x68, 0x64], 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
    ...[0x4d, 0x54, 0x72, 0x6b], 0, 0, 0, 22,
    0x00, 0x90, 60, 90, 0x83, 0x60, 0x80, 60, 0, 0x00, 0x90, 64, 90, 0x83, 0x60, 0x80, 64, 0, 0x00, 0xff, 0x2f, 0x00,
  ])
  const LYRICS = 'Porch light on\nthe screen door hums\n'
  const midiFile = { id: 'm1', kind: 'midi', name: 'bass-line.mid', size: MIDI.length }
  const textFile = { id: 't1', kind: 'text', name: 'lyrics.txt', size: LYRICS.length }
  let media: ReturnType<typeof installMedia>

  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => media.restore())

  /** Opens v9 carrying `extra`; the stored files answer with `files`' bytes. */
  function filesPage(extra: Record<string, unknown>, files: Record<string, BodyInit | number> = {}) {
    const versions = VERSIONS.map((v) => (v.version === 9 ? { ...v, ...extra } : v))
    const urls: Routes = {}
    for (const id of ['r9', 'm1', 't1', 'm2']) {
      urls[`GET /api/recordings/${id}/playback-url`] = envelope(200, 'OK', { url: `https://s3/${id}`, expiresAt: 'x' })
    }
    const app = page('/projects/p1', { 'GET /api/projects/p1/contributions': envelope(200, 'OK', versions), ...urls })
    // Stored files are bytes, not the fake API's JSON.
    const api = app.fetch.getMockImplementation()!
    app.fetch.mockImplementation(async (input, init) => {
      const id = String(input).match(/^https:\/\/s3\/(\w+)$/)?.[1]
      const file = id === undefined ? undefined : files[id]
      if (typeof file === 'number') return new Response('denied', { status: file })
      return file === undefined ? api(input, init) : new Response(file)
    })
    return app
  }

  it('shows Play for the mix and a piano roll with Download for a MIDI file beside it', async () => {
    filesPage({ ...withFullMix(VERSIONS[6], 'r9'), attachments: [midiFile] }, { m1: MIDI })
    const open = await card()
    expect(within(open).getByRole('button', { name: 'Play v9' })).toBeInTheDocument()
    const roll = await within(open).findByRole('region', { name: 'Piano roll of bass-line.mid' })
    expect(within(roll).getByRole('img', { name: '2 notes · 1 bar · C4–E4' })).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Download bass-line.mid' })).toBeInTheDocument()
  })

  it('shows a MIDI-only version with its piano roll, no Play, and says why', async () => {
    filesPage({ attachments: [midiFile] }, { m1: MIDI })
    const open = await card()
    await within(open).findByRole('region', { name: 'Piano roll of bass-line.mid' })
    expect(within(open).queryByRole('button', { name: 'Play v9' })).not.toBeInTheDocument()
    expect(within(open).queryByRole('button', { name: 'Download' })).not.toBeInTheDocument()
    expect(within(open).getByText('MIDI only')).toBeInTheDocument()
  })

  it('shows a lyrics-only version’s words, and Download saves them under the file’s name', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    filesPage({ attachments: [textFile] }, { t1: LYRICS })
    const open = await card()
    expect(await within(open).findByText(/Porch light on/)).toHaveTextContent('Porch light on the screen door hums')
    expect(within(open).getByText('Lyrics only')).toBeInTheDocument()
    await user.click(within(open).getByRole('button', { name: 'Download lyrics.txt' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('lyrics.txt')
  })

  it('starts long lyrics collapsed, and Show all expands them', async () => {
    const user = userEvent.setup()
    const long = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n')
    filesPage({ attachments: [textFile] }, { t1: long })
    const open = await card()
    const toggle = await within(open).findByRole('button', { name: 'Show all' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(open).queryByText(/line 13/)).not.toBeInTheDocument()
    await user.click(toggle)
    expect(within(open).getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(open).getByText(/line 20/)).toBeInTheDocument()
  })

  it('says a MIDI file it cannot draw can’t be drawn here, and still offers Download', async () => {
    filesPage({ attachments: [midiFile] }, { m1: Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 2, 0, 1, 0x01, 0xe0]) })
    const open = await card()
    expect(await within(open).findByText(/can’t be drawn here/)).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Download bass-line.mid' })).toBeInTheDocument()
  })

  it('shows a failed fetch on that file only', async () => {
    const other = { ...midiFile, id: 'm2', name: 'keys.mid' }
    filesPage({ attachments: [midiFile, other] }, { m1: 403, m2: MIDI })
    const open = await card()
    expect(await within(open).findByText('Couldn’t load bass-line.mid. Download it instead.')).toBeInTheDocument()
    expect(await within(open).findByRole('region', { name: 'Piano roll of keys.mid' })).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Download bass-line.mid' })).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Download keys.mid' })).toBeInTheDocument()
  })

  it('tells the mixer only the viewer’s recordings play over a version with no audio', async () => {
    const versions = VERSIONS.map((v) => (v.version === 9 ? { ...v, attachments: [midiFile] } : v))
    page(
      '/projects/p1',
      {
        'GET /api/projects/p1/contributions': envelope(200, 'OK', versions),
        'GET /api/recordings?mine=true': envelope(200, 'OK', []),
      },
      RILEY,
    )
    const panel = await screen.findByRole('region', { name: 'Mixer' })
    expect(within(panel).getByText('v9 has no audio, so only your recordings play here.')).toBeInTheDocument()
  })
})

describe('demo project', () => {
  it('works with no server and no sign-in, and approves locally', async () => {
    const user = userEvent.setup()
    renderApp('/demo/project', { 'GET /api/health': envelope(500, 'down') })
    expect(await screen.findByText(/Demo project with made-up data/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Porch Song' })).toBeInTheDocument()
    expect(await card()).toHaveAccessibleName('Open version: v6')
    // The demo cannot take a new part.
    expect(screen.queryByRole('button', { name: /Add your part/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share link' })).not.toBeInTheDocument()
    // The demo's versions list their made-up stems.
    expect(within(await card()).getByRole('list', { name: 'Stems' })).toBeInTheDocument()
    // Its stems have no audio behind them, so nothing offers to play or download them.
    expect(screen.queryByRole('button', { name: /^Play/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Download all/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/No recording yet/)).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /mixer/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Unapprove v6' }))
    expect(await screen.findByRole('button', { name: 'Approve v6' })).toBeEnabled()
  })

  it('shows each version’s needs and mix, but no needs editor', async () => {
    renderApp('/demo/project?v=3', { 'GET /api/health': envelope(500, 'down') })
    const open = await card()
    expect(within(within(open).getByRole('list', { name: 'Needs' })).getAllByRole('listitem').map((c) => c.textContent)).toEqual(['Strings'])
    expect(within(within(open).getByRole('list', { name: 'In this mix' })).getAllByRole('listitem').map((c) => c.textContent))
      .toEqual(['Guitar', 'Vocals', 'Bass', '+ Drums (added in v3)'])
    expect(within(within(open).getByRole('list', { name: 'Stems' })).getAllByRole('listitem').map((li) => li.textContent))
      .toEqual(['Guitar, Vocals — Maya Okafor', 'Bass — Riley Chen', 'Drums — Jordan Hale'])
    expect(screen.queryByRole('button', { name: 'Edit needs' })).not.toBeInTheDocument()
  })
})

describe('ProjectPage Exquisite badge', () => {
  // A fully tagged project and a lossless version with every level stated, AI None.
  const TAGGED = { ...PROJECT, genres: ['Folk'], moods: ['Hopeful'] }
  const levels = { losslessAudio: true, postProcessing: 'Raw', effects: 'Light', ai: 'None' }
  const badge = (open: HTMLElement) => within(open).queryByText('Exquisite')

  function exquisitePage(extra: Record<string, unknown> = {}) {
    return page('/projects/p1', {
      'GET /api/projects/p1': envelope(200, 'OK', TAGGED),
      'GET /api/projects/p1/contributions': envelope(200, 'OK', [ver(1, null), ver(9, 1, { approved: true, ...levels, ...extra })]),
      'PATCH /api/projects/p1': (init) => envelope(200, 'Project updated', { ...TAGGED, ...JSON.parse(String(init.body)) }),
    })
  }

  it('shows the badge on a lossless, AI-free version of a fully tagged project', async () => {
    exquisitePage()
    expect(badge(await card())).toBeInTheDocument()
  })

  it('shows no badge, and no warning, when the version used some AI', async () => {
    exquisitePage({ ai: 'Minimal' })
    const open = await card()
    expect(badge(open)).not.toBeInTheDocument()
    expect(within(open).queryByText(/exquisite/i)).not.toBeInTheDocument()
  })

  it('drops the badge at once when the owner removes the only mood', async () => {
    const user = userEvent.setup()
    const { fetch } = exquisitePage()
    expect(badge(await card())).toBeInTheDocument()
    const versionLoads = () => fetch.mock.calls.filter(([url]) => String(url) === '/api/projects/p1/contributions').length
    const loadsBefore = versionLoads()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    await user.click(within(screen.getByRole('form', { name: 'Edit project' })).getByRole('checkbox', { name: 'Hopeful' }))
    await user.click(within(screen.getByRole('form', { name: 'Edit project' })).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Edit project' })).not.toBeInTheDocument())
    expect(badge(await card())).not.toBeInTheDocument()
    expect(versionLoads()).toBe(loadsBefore)
  })
})

describe('ProjectPage owner tools', () => {
  const stores: Routes = {
    'PATCH /api/projects/p1': (init) => envelope(200, 'Project updated', { ...PROJECT, ...JSON.parse(String(init.body)) }),
  }
  const patches = (fetch: ReturnType<typeof page>['fetch']) =>
    fetch.mock.calls
      .filter(([input, init]) => init?.method === 'PATCH' && String(input) === '/api/projects/p1')
      .map(([, init]) => JSON.parse(String(init?.body)))
  const editForm = () => screen.getByRole('form', { name: 'Edit project' })
  const tagTexts = () => within(screen.getByRole('list', { name: 'Tags' })).getAllByRole('listitem').map((t) => t.textContent)
  const ownerControls = () => screen.queryAllByRole('button', { name: /^(Edit project|Close Porch Song|Reopen Porch Song)$/ })

  it('saves a new title and mood and shows them at once', async () => {
    const user = userEvent.setup()
    const { fetch } = page('/projects/p1', stores)
    await card()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    const title = within(editForm()).getByLabelText('Title')
    expect(title).toHaveFocus()
    await user.clear(title)
    await user.type(title, 'Porch Song II')
    await user.click(within(editForm()).getByRole('checkbox', { name: 'Dreamy' }))
    await user.click(within(editForm()).getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Porch Song II' })).toBeInTheDocument()
    expect(patches(fetch)).toEqual([
      {
        title: 'Porch Song II',
        description: null,
        bpm: 84,
        musicalKey: 'G major',
        genres: [],
        genreNote: null,
        moods: ['Mellow', 'Dreamy'],
        moodNote: null,
      },
    ])
    expect(screen.queryByRole('form', { name: 'Edit project' })).not.toBeInTheDocument()
    expect(tagTexts()).toEqual(['84 BPM', 'G major', 'Moods: Mellow, Dreamy'])
    expect(screen.getByRole('button', { name: 'Edit project' })).toHaveFocus()
  })

  it('shows no owner tools to a signed-in non-owner', async () => {
    page('/projects/p1', {}, RILEY)
    await card()
    expect(ownerControls()).toEqual([])
  })

  it('shows no owner tools on the demo', async () => {
    renderApp('/demo/project', { 'GET /api/health': envelope(500, 'down') })
    await card()
    expect(screen.queryByRole('button', { name: /^(Edit project|Close|Reopen)/ })).not.toBeInTheDocument()
  })

  it('closes after confirmation and reopens without asking', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { fetch } = page('/projects/p1?v=3', stores)
    await card()
    await user.click(screen.getByRole('button', { name: 'Close Porch Song' }))

    expect(await screen.findByRole('button', { name: 'Reopen Porch Song' })).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Closed to new parts.', { selector: '.pp-owner' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add your part/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reopen Porch Song' }))
    expect(await screen.findByRole('button', { name: 'Add your part on top of v3' })).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(patches(fetch)).toEqual([{ status: 'closed' }, { status: 'open' }])
  })

  it('refuses a blank title and sends nothing', async () => {
    const user = userEvent.setup()
    const { fetch } = page('/projects/p1', stores)
    await card()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    await user.clear(within(editForm()).getByLabelText('Title'))
    await user.click(within(editForm()).getByRole('button', { name: 'Save' }))
    expect(within(editForm()).getByText('Give your project a title.')).toBeInTheDocument()
    expect(patches(fetch)).toEqual([])
  })

  it('keeps the draft when saving fails, and saves on the next try', async () => {
    const user = userEvent.setup()
    const { routes } = page('/projects/p1', { 'PATCH /api/projects/p1': envelope(500, 'Server error') })
    await card()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    const title = within(editForm()).getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Front Porch')
    await user.click(within(editForm()).getByRole('button', { name: 'Save' }))

    expect(await within(editForm()).findByRole('alert')).toHaveTextContent('Server error')
    expect(within(editForm()).getByLabelText('Title')).toHaveValue('Front Porch')
    routes['PATCH /api/projects/p1'] = stores['PATCH /api/projects/p1']
    await user.click(within(editForm()).getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Front Porch' })).toBeInTheDocument()
  })

  it('offers sign-in when the session expired, then saves the kept draft', async () => {
    const user = userEvent.setup()
    const { routes, fetch } = page('/projects/p1', { 'PATCH /api/projects/p1': envelope(401, 'Not signed in') })
    await card()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    const title = within(editForm()).getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Front Porch')
    await user.click(within(editForm()).getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('button', { name: 'Sign in and save' })).toBeInTheDocument()
    expect(within(editForm()).getByLabelText('Title')).toHaveValue('Front Porch')

    routes['POST /api/auth/login'] = envelope(200, 'Signed in', MAYA)
    routes['PATCH /api/projects/p1'] = stores['PATCH /api/projects/p1']
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in and save' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Front Porch' })).toBeInTheDocument()
    expect(patches(fetch).at(-1)).toMatchObject({ title: 'Front Porch' })
  })

  it('discards the draft on Cancel', async () => {
    const user = userEvent.setup()
    const { fetch } = page('/projects/p1', stores)
    await card()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    await user.type(within(editForm()).getByLabelText('Title'), ' (draft)')
    await user.click(within(editForm()).getByRole('button', { name: 'Cancel' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Porch Song' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit project' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    expect(within(editForm()).getByLabelText('Title')).toHaveValue('Porch Song')
    expect(patches(fetch)).toEqual([])
  })

  it('sends a typed genre with Other, and clears it once Other is unticked', async () => {
    const user = userEvent.setup()
    const { fetch } = page('/projects/p1', stores)
    await card()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    const genres = within(editForm()).getByRole('group', { name: 'Genres' })
    await user.click(within(genres).getByRole('checkbox', { name: 'Other' }))
    await user.type(within(genres).getByRole('textbox'), 'Shoegaze')
    await user.click(within(editForm()).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Genre: Shoegaze')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    await user.click(within(within(editForm()).getByRole('group', { name: 'Genres' })).getByRole('checkbox', { name: 'Other' }))
    await user.click(within(editForm()).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(patches(fetch)).toHaveLength(2))
    expect(patches(fetch).map((body) => [body.genres, body.genreNote])).toEqual([
      [['Other'], 'Shoegaze'],
      [[], null],
    ])
  })

  it('leaves the open version as it was', async () => {
    const user = userEvent.setup()
    page('/projects/p1?v=3', stores)
    await card()
    await user.click(screen.getByRole('button', { name: 'Edit project' }))
    await user.click(within(editForm()).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Edit project' })).not.toBeInTheDocument())
    expect(await card()).toHaveAccessibleName('Open version: v3')
    expect(address()).toBe('/projects/p1?v=3')
  })
})

describe('deleting your own version', () => {
  // Player 9 wrote v9, the newest approved leaf, which opens by default.
  const PLAYER_9 = { id: 'u9', email: 'nine@example.com', displayName: 'Player 9', skills: [] }
  const PLAYER_5 = { id: 'u5', email: 'five@example.com', displayName: 'Player 5', skills: [] }
  const DELETE_V9 = 'DELETE /api/projects/p1/contributions/9'
  const deletes = (fetch: { mock: { calls: unknown[][] } }) =>
    fetch.mock.calls.filter(([url, init]) => String(url).endsWith('/contributions/9') && (init as RequestInit)?.method === 'DELETE')

  it('deletes after confirming, then opens the version it was built on and announces it', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { fetch } = page('/projects/p1', { [DELETE_V9]: { status: 204 } }, PLAYER_9)
    expect(await card()).toHaveAccessibleName('Open version: v9')
    await user.click(screen.getByRole('button', { name: 'Delete v9' }))

    expect(confirm.mock.calls[0][0]).toMatch(/Delete v9\?.*can.t be undone/)
    expect(deletes(fetch)).toHaveLength(1)
    await waitFor(() => expect(address()).toBe('/projects/p1?v=5'))
    expect(await card()).toHaveAccessibleName('Open version: v5')
    expect(screen.queryByRole('button', { name: /v9/ })).not.toBeInTheDocument()
    expect(screen.getByText('Deleted v9. Opened v5.')).toBeInTheDocument()
    await waitFor(() => expect(within(screen.getByRole('article', { name: 'Open version: v5' })).getByRole('heading', { level: 3 })).toHaveFocus())
  })

  it('sends nothing when the confirmation is cancelled', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { fetch } = page('/projects/p1', {}, PLAYER_9)
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete v9' }))
    expect(deletes(fetch)).toHaveLength(0)
    expect(await card()).toHaveAccessibleName('Open version: v9')
  })

  it('warns in the confirmation only when the version is approved', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    page('/projects/p1', {}, PLAYER_9)
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete v9' }))
    expect(confirm.mock.calls[0][0]).toMatch(/approved/)
    cleanup()

    const unapproved = VERSIONS.map((v) => (v.version === 9 ? { ...v, approved: false } : v))
    page('/projects/p1?v=9', { 'GET /api/projects/p1/contributions': envelope(200, 'OK', unapproved) }, PLAYER_9)
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete v9' }))
    expect(confirm.mock.calls[1][0]).not.toMatch(/approved/)
  })

  it('says why the author cannot delete a version someone has built on', async () => {
    page('/projects/p1?v=5', {}, PLAYER_5)
    expect(await card()).toHaveAccessibleName('Open version: v5')
    expect(screen.queryByRole('button', { name: 'Delete v5' })).not.toBeInTheDocument()
    expect(within(await card()).getByText(/Someone has built on v5/)).toBeInTheDocument()
  })

  it('offers Delete to no one but the author, and on the original only to the owner', async () => {
    page('/projects/p1')
    await card()
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
    cleanup()
    page('/projects/p1?v=1', {}, { ...PLAYER_9, id: 'u1' })
    expect(await card()).toHaveAccessibleName('Open version: v1')
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
  })

  it('keeps the version and shows the server’s reason when someone built on it meanwhile', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    page('/projects/p1', { [DELETE_V9]: envelope(409, BUILT_ON_VERSION) }, PLAYER_9)
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete v9' }))
    expect(await within(await card()).findByText(BUILT_ON_VERSION)).toBeInTheDocument()
    expect(await card()).toHaveAccessibleName('Open version: v9')
  })

  it('leaves the reader on the version they opened while the delete was in flight', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let settle = () => {}
    const reply = new Promise<void>((resolve) => {
      settle = resolve
    })
    page('/projects/p1', {
      [DELETE_V9]: async () => {
        await reply
        return { status: 204 }
      },
    }, PLAYER_9)
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete v9' }))
    await user.click(screen.getByRole('button', { name: /^v3 by Player 3/ }))
    expect(await card()).toHaveAccessibleName('Open version: v3')
    settle()
    await waitFor(() => expect(screen.queryByRole('button', { name: /^v9 by/ })).not.toBeInTheDocument())
    expect(address()).toBe('/projects/p1?v=3')
    expect(await card()).toHaveAccessibleName('Open version: v3')
    expect(screen.getByText('Deleted v9.')).toBeInTheDocument()
  })

  it('treats a version already gone as deleted', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    page('/projects/p1', { [DELETE_V9]: envelope(404, 'Version not found') }, PLAYER_9)
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete v9' }))
    await waitFor(() => expect(address()).toBe('/projects/p1?v=5'))
  })

  it('keeps the version and says so when the delete fails', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    page('/projects/p1', { [DELETE_V9]: envelope(500, 'Server error') }, PLAYER_9)
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete v9' }))
    expect(await within(await card()).findByText("Couldn't delete v9. Try again.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete v9' })).toBeInTheDocument()
  })
})

describe('deleting the project from its original version', () => {
  const DELETE_PROJECT = 'DELETE /api/projects/p1'
  const MY_PAGE = {
    'GET /api/projects?mine=true': envelope(200, 'OK', []),
    'GET /api/contributions?mine=true': envelope(200, 'OK', []),
    'GET /api/recordings?mine=true': envelope(200, 'OK', []),
  }
  const deletes = (fetch: { mock: { calls: unknown[][] } }) =>
    fetch.mock.calls.filter(([url, init]) => String(url).endsWith('/api/projects/p1') && (init as RequestInit)?.method === 'DELETE')

  it('lets the owner delete it even with versions built on it, then shows My projects with what was deleted', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { fetch, router } = page('/projects/p1?v=1', { [DELETE_PROJECT]: { status: 204 }, ...MY_PAGE })
    expect(await card()).toHaveAccessibleName('Open version: v1')
    expect(screen.queryByText(/Someone has built on v1/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete project' }))

    expect(confirm.mock.calls[0][0]).toMatch(/Delete “Porch Song”\?.*6 versions added to it.*can.t be undone/)
    expect(deletes(fetch)).toHaveLength(1)
    await waitFor(() => expect(address()).toBe('/my'))
    expect(await screen.findByText('Deleted “Porch Song”.')).toBeInTheDocument()
    // Cleared from history once shown, so reloading My projects doesn't say it again.
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(screen.getByText('Deleted “Porch Song”.')).toBeInTheDocument()
  })

  it('says only the project’s own audio and files go when nothing was added', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    page('/projects/p1', { 'GET /api/projects/p1/contributions': envelope(200, 'OK', [ver(1, null)]) })
    expect(await card()).toHaveAccessibleName('Open version: v1')
    await user.click(screen.getByRole('button', { name: 'Delete project' }))
    expect(confirm.mock.calls[0][0]).toBe('Delete “Porch Song”? This deletes the whole project: its audio and files. Recordings anyone saved go back to them. This can’t be undone.')
  })

  it('sends nothing when the confirmation is cancelled', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { fetch } = page('/projects/p1?v=1')
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete project' }))
    expect(deletes(fetch)).toHaveLength(0)
    expect(address()).toBe('/projects/p1?v=1')
  })

  it('treats a project already gone as deleted', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    page('/projects/p1?v=1', { [DELETE_PROJECT]: envelope(404, 'Project not found'), ...MY_PAGE })
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete project' }))
    await waitFor(() => expect(address()).toBe('/my'))
  })

  it('keeps the project and says so when the delete fails', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    page('/projects/p1?v=1', { [DELETE_PROJECT]: envelope(500, 'Server error') })
    await card()
    await user.click(screen.getByRole('button', { name: 'Delete project' }))
    expect(await within(await card()).findByText("Couldn't delete the project. Try again.")).toBeInTheDocument()
    expect(address()).toBe('/projects/p1?v=1')
    expect(screen.getByRole('button', { name: 'Delete project' })).toBeInTheDocument()
  })
})

describe('ProjectPage stems', () => {
  // Maya's v1 plays her Guitar and Vocals; Kai's v2 adds his Bass with the
  // vocals at half volume; Jo's v3 keeps the guitar, leaves the vocals out,
  // replaces the bass with a mixed copy, and adds a finished mix and a MIDI file.
  const KAI = { id: 'u-kai', email: 'kai@example.com', displayName: 'Kai', skills: [] }
  const JO = { id: 'u-jo', email: 'jo@example.com', displayName: 'Jo', skills: [] }
  const stem = (recordingId: string, label: string, player: string, addedIn: number, extra: Record<string, unknown> = {}) => ({
    recordingId,
    labels: [label],
    name: null,
    playerId: `u-${player.toLowerCase()}`,
    playerDisplayName: player,
    addedIn,
    edits: [],
    replaces: null,
    volume: 1,
    muted: false,
    contentType: 'audio/wav',
    durationMs: 3000,
    ...extra,
  })
  const GUITAR = stem('sg', 'Guitar', 'Maya', 1)
  const VOCALS = stem('sv', 'Vocals', 'Maya', 1)
  const BASS = stem('sb', 'Bass', 'Kai', 2)
  const MIXED_BASS = stem('sbm', 'Bass', 'Kai', 3, {
    replaces: 'sb',
    edits: [{ editorId: 'u-jo', editorDisplayName: 'Jo', tags: ['Mixing'] }],
  })
  const FINISHED = { recordingId: 'fm3', tags: ['Mastering'], contentType: 'audio/flac', durationMs: 3000 }
  const by = (id: string, name: string) => ({ contributorId: id, contributorDisplayName: name })
  const V1 = ver(1, null, { ...by('u-maya', 'Maya'), stems: [GUITAR, VOCALS], finishedMix: null, skillsAdded: ['Guitar', 'Vocals'] })
  const V2_STEMS = [GUITAR, { ...VOCALS, volume: 0.5 }, BASS]
  const V2 = ver(2, 1, {
    ...by('u-kai', 'Kai'),
    stems: V2_STEMS,
    finishedMix: null,
    skillsAdded: ['Bass'],
  })
  const V3 = ver(3, 2, {
    ...by('u-jo', 'Jo'),
    stems: [GUITAR, MIXED_BASS],
    finishedMix: FINISHED,
    attachments: [{ id: 'mid3', kind: 'midi', name: 'bass.mid', size: 10 }],
    skillsAdded: ['Mixing', 'Mastering'],
  })
  const STEM_VERSIONS = [V1, V2, V3]
  const S3 = 'https://bucket.s3.example.com/'
  let media: ReturnType<typeof installMedia>

  beforeEach(() => {
    media = installMedia()
  })
  afterEach(() => {
    media.restore()
    vi.restoreAllMocks()
  })

  function stemsPage(route: string, user: unknown = RILEY, routes: Routes = {}) {
    const urls: Routes = {}
    for (const id of ['sg', 'sv', 'sb', 'sbm', 'fm3', 'mid3']) {
      urls[`GET /api/recordings/${id}/playback-url`] = envelope(200, 'OK', { url: `https://s3/${id}`, expiresAt: 'x' })
      urls[`GET https://s3/${id}`] = { status: 200, body: id }
    }
    return page(
      route,
      {
        'GET /api/projects/p1/contributions': envelope(200, 'OK', STEM_VERSIONS),
        ...urls,
        'POST /api/recordings': envelope(201, 'Upload URL created', { recordingId: 'rec1', url: S3, fields: { key: 'pending/1' } }),
        'POST /api/recordings/rec1/confirm': envelope(200, 'OK', {
          id: 'rec1',
          ownerId: 'u',
          status: 'ready',
          contentType: 'audio/flac',
          size: 10,
          createdAt: '2026-12-01T12:00:00.000Z',
        }),
        ...routes,
      },
      user,
    )
  }

  const mixer = () => screen.findByRole('region', { name: 'Mixer' })
  const ctx = () => FakeAudioContext.instances[0]
  const calls = (fetch: ReturnType<typeof page>['fetch'], key: string) =>
    fetch.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key)
  const flac = (name: string) => new File(['fLaC-bytes'], name, { type: 'audio/flac' })

  it('plays a version’s finished mix first, and the switch plays its stems in the mixer and back', async () => {
    const user = userEvent.setup()
    const { fetch } = stemsPage('/projects/p1?v=3')
    const open = await card()
    await user.click(within(open).getByRole('button', { name: 'Play v3' }))
    expect(await within(open).findByRole('button', { name: 'Pause v3' })).toBeInTheDocument()
    expect(calls(fetch, 'GET /api/recordings/fm3/playback-url')).toHaveLength(1)
    expect(FakeAudioContext.instances).toHaveLength(0)

    media.pause.mockClear()
    await user.click(within(open).getByRole('button', { name: 'Switch to stems' }))
    const panel = await mixer()
    expect(await within(panel).findByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
    expect(media.pause).toHaveBeenCalled()
    expect(ctx().sources).toHaveLength(2)
    expect(within(open).getByRole('button', { name: 'Pause v3' })).toBeInTheDocument()

    await user.click(within(open).getByRole('button', { name: 'Switch to finished mix' }))
    expect(await within(panel).findByRole('button', { name: 'Play mix' })).toBeEnabled()
    for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
    expect(await within(open).findByRole('button', { name: 'Pause v3' })).toBeInTheDocument()
    expect(calls(fetch, 'GET /api/recordings/fm3/playback-url')).toHaveLength(2)
  })

  it('ignores the silent unlock clip ending while the finished mix’s link loads', async () => {
    const user = userEvent.setup()
    let answer: (reply: Reply) => void = () => {}
    stemsPage('/projects/p1?v=3', RILEY, {
      'GET /api/recordings/fm3/playback-url': () => new Promise<Reply>((resolve) => (answer = resolve)),
    })
    const open = await card()
    await user.click(within(open).getByRole('button', { name: 'Play v3' }))
    const audio = document.querySelector('audio')!
    expect(audio.src).toMatch(/^blob:/)
    act(() => {
      audio.dispatchEvent(new Event('ended'))
    })
    expect(within(open).getByRole('button', { name: 'Loading…' })).toBeInTheDocument()
    answer(envelope(200, 'OK', { url: 'https://s3/fm3', expiresAt: 'x' }))
    expect(await within(open).findByRole('button', { name: 'Pause v3' })).toBeInTheDocument()
    expect(audio.src).toBe('https://s3/fm3')
  })

  it('switches by keyboard, and Play then plays the stems', async () => {
    const user = userEvent.setup()
    stemsPage('/projects/p1?v=3')
    const open = await card()
    within(open).getByRole('button', { name: 'Switch to stems' }).focus()
    await user.keyboard('{Enter}')
    expect(within(open).getByRole('button', { name: 'Switch to finished mix' })).toHaveFocus()
    await user.click(within(open).getByRole('button', { name: 'Play v3' }))
    expect(await within(await mixer()).findByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
    expect(ctx().sources).toHaveLength(2)
  })

  it('plays a version without a finished mix as its stems at the saved balance', async () => {
    const user = userEvent.setup()
    stemsPage('/projects/p1?v=2')
    const open = await card()
    expect(within(open).queryByRole('button', { name: /^Switch to/ })).not.toBeInTheDocument()
    const panel = await mixer()
    expect(within(panel).getByRole('slider', { name: 'Volume for Vocals — Maya' })).toHaveValue('50')
    await user.click(within(open).getByRole('button', { name: 'Play v2' }))
    expect(await within(panel).findByRole('button', { name: 'Pause mix' })).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Pause v2' })).toBeInTheDocument()
    expect(ctx().sources).toHaveLength(3)
    await user.click(within(open).getByRole('button', { name: 'Pause v2' }))
    expect(await within(open).findByRole('button', { name: 'Play v2' })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Play mix' })).toBeEnabled()
  })

  describe('the open version’s waveform', () => {
    /** 256 levels: silent for the first `silent` points, then loud. */
    const outline = (silent = 0) => encodeOutline(Uint8Array.from({ length: 256 }, (_, i) => (i < silent ? 0 : 200)))
    const wave = (open: HTMLElement) => within(open).queryByRole('slider', { name: /^Position in Porch Song v/ })
    const bars = (open: HTMLElement) => open.querySelectorAll('.waveform rect').length
    /** Puts every lane at x 100-500 on screen, so a click's clientX maps to a fraction of it. */
    function laneAt(left: number, width: number) {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        left, width, right: left + width, top: 0, bottom: 36, height: 36, x: left, y: 0, toJSON: () => ({}),
      })
    }
    /** v2 with every stem given an outline: the guitar plays throughout, the others only in the second half. */
    const v2WithOutlines = ver(2, 1, {
      ...V2,
      stems: V2_STEMS.map((s) => ({ ...s, outline: outline(s.recordingId === 'sg' ? 0 : 128) })),
    })
    const withOutlines = (versions: unknown[]): Routes => ({ 'GET /api/projects/p1/contributions': envelope(200, 'OK', versions) })

    it('draws the stems the card plays, and starts them from where it is clicked', async () => {
      stemsPage('/projects/p1?v=2', RILEY, withOutlines([V1, v2WithOutlines, V3]))
      const open = await card()
      expect(wave(open)).toHaveAccessibleName('Position in Porch Song v2')
      laneAt(100, 400)
      fireEvent.click(wave(open)!, { clientX: 300 })
      expect(await within(open).findByRole('button', { name: 'Pause v2' })).toBeInTheDocument()
      expect(ctx().sources.map((s) => s.start.mock.calls[0][1])).toEqual([1.5, 1.5, 1.5])

      // While they play, a click moves the bar there.
      fireEvent.click(wave(open)!, { clientX: 200 })
      expect(ctx().sources.slice(3).map((s) => s.start.mock.calls[0][1])).toEqual([0.75, 0.75, 0.75])
    })

    it('draws the finished mix the card plays, and starts it from where it is clicked', async () => {
      const v3 = ver(3, 2, { ...V3, finishedMix: { ...FINISHED, outline: outline() } })
      stemsPage('/projects/p1?v=3', RILEY, withOutlines([V1, V2, v3]))
      const open = await card()
      laneAt(100, 400)
      fireEvent.click(wave(open)!, { clientX: 300 })
      expect(await within(open).findByRole('button', { name: 'Pause v3' })).toBeInTheDocument()
      await waitFor(() => expect(document.querySelector('audio')!.currentTime).toBe(1.5))
    })

    it('moves a paused finished mix to where it is clicked, and keeps it paused', async () => {
      const user = userEvent.setup()
      const v3 = ver(3, 2, { ...V3, finishedMix: { ...FINISHED, outline: outline() } })
      stemsPage('/projects/p1?v=3', RILEY, withOutlines([V1, V2, v3]))
      const open = await card()
      await user.click(within(open).getByRole('button', { name: 'Play v3' }))
      await user.click(await within(open).findByRole('button', { name: 'Pause v3' }))
      expect(await within(open).findByRole('button', { name: 'Play v3' })).toBeEnabled()
      media.play.mockClear()

      laneAt(100, 400)
      fireEvent.click(wave(open)!, { clientX: 200 })
      await waitFor(() => expect(document.querySelector('audio')!.currentTime).toBe(0.75))
      expect(within(open).getByRole('button', { name: 'Play v3' })).toBeEnabled()
      expect(media.play).not.toHaveBeenCalled()
    })

    it('shows no waveform when what the card plays has no outline', async () => {
      stemsPage('/projects/p1?v=2')
      expect(wave(await card())).not.toBeInTheDocument()
    })

    it('redraws when a listener mutes a stem in the mixer, before anything plays', async () => {
      const user = userEvent.setup()
      stemsPage('/projects/p1?v=2', RILEY, withOutlines([V1, v2WithOutlines, V3]))
      const open = await card()
      const before = bars(open)
      await user.click(within(await mixer()).getByRole('button', { name: 'Mute Guitar — Maya' }))
      // Only the stems that start halfway are left.
      expect(bars(open)).toBeLessThan(before)
    })
  })

  describe('in the player bar', () => {
    const bar = () => screen.getByRole('region', { name: 'Player' })
    const gains = () => ctx().gains.map((g) => g.gain.value)
    const KEYS_TAKE = {
      id: 'rx',
      ownerId: 'u-riley',
      name: 'Keys take',
      status: 'ready',
      contentType: 'audio/flac',
      size: 9,
      durationMs: 3000,
      inProject: false,
      createdAt: '2026-12-01T12:00:00.000Z',
    }
    const WITH_KEYS: Routes = {
      'GET /api/recordings?mine=true': envelope(200, 'OK', [KEYS_TAKE]),
      'GET /api/recordings/rx/playback-url': envelope(200, 'OK', { url: 'https://s3/rx', expiresAt: 'x' }),
      'GET https://s3/rx': { status: 200, body: 'rx' },
    }

    /** Leaves for the feed and then My projects, and comes back through the bar's link. */
    async function browseAndReturn(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole('link', { name: 'Feed' }))
      await waitFor(() => expect(address()).toBe('/'))
      await user.click(screen.getByRole('link', { name: 'My projects' }))
      await waitFor(() => expect(address()).toBe('/my'))
      await user.click(within(bar()).getByRole('link', { name: 'Porch Song' }))
      return card()
    }

    it('shows the finished mix it plays, who made it, and a link back to the version', async () => {
      const user = userEvent.setup()
      stemsPage('/projects/p1?v=3')
      const open = await card()
      await user.click(within(open).getByRole('button', { name: 'Play v3' }))
      expect(await within(open).findByRole('button', { name: 'Pause v3' })).toBeInTheDocument()
      expect(within(bar()).getByRole('link', { name: 'Porch Song' })).toHaveAttribute('href', '/projects/p1?v=3')
      expect(within(bar()).getByText('v3 · finished mix · Jo')).toBeInTheDocument()

      await user.click(within(bar()).getByRole('button', { name: 'Pause Porch Song v3' }))
      expect(within(open).getByRole('button', { name: 'Play v3' })).toBeInTheDocument()
    })

    it('keeps playing the stems at the levels set while the listener browses, and the page shows them playing on return', async () => {
      const user = userEvent.setup()
      stemsPage('/projects/p1?v=2')
      let open = await card()
      await user.click(within(open).getByRole('button', { name: 'Play v2' }))
      await within(await mixer()).findByRole('button', { name: 'Pause mix' })
      expect(within(bar()).getByText('v2 · stems · Kai')).toBeInTheDocument()
      fireEvent.change(within(await mixer()).getByRole('slider', { name: 'Volume for Bass — Kai' }), { target: { value: '30' } })

      open = await browseAndReturn(user)

      expect(ctx().sources.every((s) => s.stop.mock.calls.length === 0)).toBe(true)
      expect(gains()).toEqual([1, 0.5, 0.3])
      expect(address()).toBe('/projects/p1?v=2')
      expect(within(open).getByRole('button', { name: 'Pause v2' })).toBeInTheDocument()
      expect(within(await mixer()).getByRole('slider', { name: 'Volume for Bass — Kai' })).toHaveValue('30')
      await user.click(within(open).getByRole('button', { name: 'Pause v2' }))
      expect(within(bar()).getByRole('button', { name: 'Play Porch Song v2' })).toBeInTheDocument()
    })

    it('shows the stems of a version with a finished mix as playing on return, and pauses them there', async () => {
      const user = userEvent.setup()
      stemsPage('/projects/p1?v=3')
      let open = await card()
      await user.click(within(open).getByRole('button', { name: 'Switch to stems' }))
      await user.click(within(open).getByRole('button', { name: 'Play v3' }))
      await within(await mixer()).findByRole('button', { name: 'Pause mix' })

      open = await browseAndReturn(user)

      expect(within(open).getByRole('button', { name: 'Switch to finished mix' })).toBeInTheDocument()
      await user.click(within(open).getByRole('button', { name: 'Pause v3' }))
      expect(within(bar()).getByRole('button', { name: 'Play Porch Song v3' })).toBeInTheDocument()
    })

    it('shows Play on return when the stems played with a ticked recording, and the bar plays on', async () => {
      const user = userEvent.setup()
      stemsPage('/projects/p1?v=2', RILEY, WITH_KEYS)
      const panel = await mixer()
      await user.click(await within(panel).findByRole('checkbox', { name: 'Keys take' }))
      await user.click(within(panel).getByRole('button', { name: 'Play mix' }))
      await within(panel).findByRole('button', { name: 'Pause mix' })

      const open = await browseAndReturn(user)

      expect(within(open).getByRole('button', { name: 'Play v2' })).toBeInTheDocument()
      expect(within(await mixer()).getByRole('button', { name: 'Play mix' })).toBeEnabled()
      expect(within(bar()).getByRole('button', { name: 'Pause Porch Song v2' })).toBeInTheDocument()
    })

    it('lets the author save the levels heard after leaving and coming back while the stems play', async () => {
      const user = userEvent.setup()
      const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
        'PUT /api/projects/p1/contributions/2/balance': envelope(200, 'Balance saved', V2),
      })
      await user.click(within(await card()).getByRole('button', { name: 'Play v2' }))
      await within(await mixer()).findByRole('button', { name: 'Pause mix' })
      fireEvent.change(within(await mixer()).getByRole('slider', { name: 'Volume for Bass — Kai' }), { target: { value: '40' } })

      await browseAndReturn(user)

      const save = within(await mixer()).getByRole('button', { name: 'Save balance' })
      expect(save).toBeEnabled()
      await user.click(save)
      expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/balance')).toEqual({
        balance: [
          { recordingId: 'sg', volume: 1, muted: false },
          { recordingId: 'sv', volume: 0.5, muted: false },
          { recordingId: 'sb', volume: 0.4, muted: false },
        ],
      })
    })

    it('keeps Save balance for the levels the sliders show after the bar is closed on a return', async () => {
      const user = userEvent.setup()
      const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
        'PUT /api/projects/p1/contributions/2/balance': envelope(200, 'Balance saved', V2),
      })
      await user.click(within(await card()).getByRole('button', { name: 'Play v2' }))
      await within(await mixer()).findByRole('button', { name: 'Pause mix' })
      fireEvent.change(within(await mixer()).getByRole('slider', { name: 'Volume for Bass — Kai' }), { target: { value: '40' } })

      await browseAndReturn(user)
      await user.click(within(bar()).getByRole('button', { name: 'Close player' }))

      const panel = await mixer()
      expect(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai' })).toHaveValue('40')
      const save = within(panel).getByRole('button', { name: 'Save balance' })
      expect(save).toBeEnabled()
      await user.click(save)
      expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/balance')).toEqual({
        balance: [
          { recordingId: 'sg', volume: 1, muted: false },
          { recordingId: 'sv', volume: 0.5, muted: false },
          { recordingId: 'sb', volume: 0.4, muted: false },
        ],
      })
    })

    it('closes the bar when the version it plays is deleted, and plays on when another one is', async () => {
      const user = userEvent.setup()
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      stemsPage('/projects/p1?v=1', JO, { 'DELETE /api/projects/p1/contributions/3': { status: 204 } })
      await user.click(within(await card()).getByRole('button', { name: 'Play v1' }))
      await within(await mixer()).findByRole('button', { name: 'Pause mix' })
      await user.click(screen.getByRole('button', { name: /^v3 by Jo/ }))
      await user.click(within(await card()).getByRole('button', { name: 'Delete v3' }))
      expect(await screen.findByText('Deleted v3. Opened v2.')).toBeInTheDocument()
      expect(within(bar()).getByRole('button', { name: 'Pause Porch Song v1' })).toBeInTheDocument()
    })

    it('closes the bar when the version it plays is deleted', async () => {
      const user = userEvent.setup()
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      stemsPage('/projects/p1?v=3', JO, { 'DELETE /api/projects/p1/contributions/3': { status: 204 } })
      const open = await card()
      await user.click(within(open).getByRole('button', { name: 'Play v3' }))
      await within(open).findByRole('button', { name: 'Pause v3' })
      await user.click(within(open).getByRole('button', { name: 'Delete v3' }))
      expect(await screen.findByText('Deleted v3. Opened v2.')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
    })

    it('closes the bar before going to My projects when the project is deleted', async () => {
      const user = userEvent.setup()
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      stemsPage('/projects/p1?v=1', MAYA, { 'DELETE /api/projects/p1': { status: 204 } })
      await user.click(within(await card()).getByRole('button', { name: 'Play v1' }))
      await within(await mixer()).findByRole('button', { name: 'Pause mix' })
      await user.click(screen.getByRole('button', { name: 'Delete project' }))
      await waitFor(() => expect(address()).toBe('/my'))
      expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument()
      for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
    })
  })

  it('lists each stem with its player and edits, and the finished mix', async () => {
    stemsPage('/projects/p1?v=3')
    const open = await card()
    const stems = within(open).getByRole('list', { name: 'Stems' })
    // Each row is the stem's credit, then its own Download.
    expect(within(stems).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Guitar — Maya Download',
      'Bass — Kai, mixed by Jo Download',
    ])
    expect(within(open).getByText(/^Finished mix: Mastering/)).toBeInTheDocument()
  })

  it('lists in its mix only the parts of the stems a version plays, and the original lists its own', async () => {
    const user = userEvent.setup()
    stemsPage('/projects/p1?v=3')
    const mix = () => within(screen.getByRole('article', { name: /^Open version/ })).getByRole('list', { name: 'In this mix' })
    await card()
    expect(within(mix()).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Guitar',
      'Bass',
      '+ Mixing (added in v3)',
      '+ Mastering (added in v3)',
    ])
    await user.click(screen.getByRole('button', { name: /^v1 by Maya/ }))
    await waitFor(() => expect(screen.getByRole('article', { name: 'Open version: v1' })).toBeInTheDocument())
    expect(within(mix()).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '+ Guitar (added in v1)',
      '+ Vocals (added in v1)',
    ])
  })

  it('lets the author save a changed balance', async () => {
    const user = userEvent.setup()
    const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
      'PUT /api/projects/p1/contributions/2/balance': (init) => {
        const { balance } = JSON.parse(String(init.body)) as { balance: { recordingId: string; volume: number; muted: boolean }[] }
        return envelope(200, 'Balance saved', {
          ...V2,
          stems: V2_STEMS.map((s) => ({ ...s, ...balance.find((b) => b.recordingId === s.recordingId) })),
        })
      },
    })
    const panel = await mixer()
    const save = within(panel).getByRole('button', { name: 'Save balance' })
    expect(save).toBeDisabled()
    fireEvent.change(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai' }), { target: { value: '40' } })
    await user.click(within(panel).getByRole('button', { name: 'Mute Guitar — Maya' }))
    expect(save).toBeEnabled()
    await user.click(save)

    expect(await screen.findByText('Saved the balance of v2.')).toBeInTheDocument()
    expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/balance')).toEqual({
      balance: [
        { recordingId: 'sg', volume: 1, muted: true },
        { recordingId: 'sv', volume: 0.5, muted: false },
        { recordingId: 'sb', volume: 0.4, muted: false },
      ],
    })
    expect(within(panel).getByRole('button', { name: 'Save balance' })).toBeDisabled()
  })

  it('leaves the Master volume out of the balance: it enables no save and is not sent', async () => {
    const user = userEvent.setup()
    const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
      'PUT /api/projects/p1/contributions/2/balance': envelope(200, 'Balance saved', V2),
    })
    const panel = await mixer()
    const save = within(panel).getByRole('button', { name: 'Save balance' })
    fireEvent.change(within(panel).getByRole('slider', { name: 'Master volume' }), { target: { value: '30' } })
    expect(save).toBeDisabled()

    fireEvent.change(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai' }), { target: { value: '40' } })
    await user.click(save)
    expect(await screen.findByText('Saved the balance of v2.')).toBeInTheDocument()
    expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/balance')).toEqual({
      balance: [
        { recordingId: 'sg', volume: 1, muted: false },
        { recordingId: 'sv', volume: 0.5, muted: false },
        { recordingId: 'sb', volume: 0.4, muted: false },
      ],
    })
    expect(within(panel).getByRole('slider', { name: 'Master volume' })).toHaveValue('30')
  })

  it('says when the balance cannot be saved and keeps the levels', async () => {
    const user = userEvent.setup()
    stemsPage('/projects/p1?v=2', KAI, { 'PUT /api/projects/p1/contributions/2/balance': envelope(500, 'Server error') })
    const panel = await mixer()
    fireEvent.change(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai' }), { target: { value: '40' } })
    await user.click(within(panel).getByRole('button', { name: 'Save balance' }))
    expect(await within(panel).findByText(/^Couldn’t save the balance of v2\./)).toBeInTheDocument()
    expect(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai' })).toHaveValue('40')
    expect(within(panel).getByRole('button', { name: 'Save balance' })).toBeEnabled()
  })

  it('drops unsaved level changes when the author opens another version and comes back', async () => {
    const user = userEvent.setup()
    const { fetch } = stemsPage('/projects/p1?v=3', JO)
    let panel = await mixer()
    fireEvent.change(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai, mixed by Jo' }), { target: { value: '40' } })
    expect(within(panel).getByRole('button', { name: 'Save balance' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: /^v2 by Kai/ }))
    await waitFor(() => expect(screen.getByRole('article', { name: 'Open version: v2' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /^v3 by Jo/ }))
    await waitFor(() => expect(screen.getByRole('article', { name: 'Open version: v3' })).toBeInTheDocument())

    panel = await mixer()
    expect(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai, mixed by Jo' })).toHaveValue('100')
    const save = within(panel).getByRole('button', { name: 'Save balance' })
    expect(save).toBeDisabled()
    await user.click(save)
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'PUT')).toEqual([])
  })

  it('stops the stems when the author attaches a finished mix while they play', async () => {
    const user = userEvent.setup()
    stemsPage('/projects/p1?v=2', KAI, {
      'PUT /api/projects/p1/contributions/2/finished-mix': envelope(200, 'Finished mix saved', {
        ...V2,
        finishedMix: { recordingId: 'rec1', tags: ['Mastering'], contentType: 'audio/flac' },
        skillsAdded: ['Bass', 'Mastering'],
      }),
    })
    const open = await card()
    const panel = await mixer()
    await user.click(within(open).getByRole('button', { name: 'Play v2' }))
    expect(await within(panel).findByRole('button', { name: 'Pause mix' })).toBeInTheDocument()

    await user.click(within(open).getByRole('button', { name: 'Add a finished mix' }))
    const editor = within(open).getByRole('group', { name: 'Finished mix for v2' })
    await user.upload(within(editor).getByLabelText('Choose a finished mix'), flac('master.flac'))
    await within(editor).findByText(/^master\.flac/)
    await user.click(within(editor).getByRole('checkbox', { name: 'Mastering' }))
    await user.click(within(editor).getByRole('button', { name: 'Save finished mix' }))

    expect(await within(open).findByText('Finished mix: Mastering')).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Play v2' })).toBeInTheDocument()
    expect(await within(panel).findByRole('button', { name: 'Play mix' })).toBeEnabled()
    for (const source of ctx().sources) expect(source.stop).toHaveBeenCalled()
  })

  it('lets anyone else move the levels for themselves only, sending nothing', async () => {
    const { fetch } = stemsPage('/projects/p1?v=2', RILEY)
    const panel = await mixer()
    expect(within(panel).queryByRole('button', { name: 'Save balance' })).not.toBeInTheDocument()
    fireEvent.change(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai' }), { target: { value: '40' } })
    expect(within(panel).getByRole('slider', { name: 'Volume for Bass — Kai' })).toHaveValue('40')
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'PUT')).toEqual([])
  })

  it('lets the author attach a finished mix tagged with what it shows', async () => {
    const user = userEvent.setup()
    const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
      'PUT /api/projects/p1/contributions/2/finished-mix': envelope(200, 'Finished mix saved', {
        ...V2,
        finishedMix: { recordingId: 'rec1', tags: ['Mastering'], contentType: 'audio/flac' },
        skillsAdded: ['Bass', 'Mastering'],
      }),
    })
    const open = await card()
    expect(within(open).queryByRole('button', { name: 'Remove finished mix' })).not.toBeInTheDocument()
    await user.click(within(open).getByRole('button', { name: 'Add a finished mix' }))
    const editor = within(open).getByRole('group', { name: 'Finished mix for v2' })
    await user.upload(within(editor).getByLabelText('Choose a finished mix'), flac('master.flac'))
    await within(editor).findByText(/^master\.flac/)
    expect(within(editor).getByRole('alert')).toHaveTextContent(EDIT_NEEDS_TAG)
    expect(within(editor).getByRole('button', { name: 'Save finished mix' })).toBeDisabled()
    await user.click(within(editor).getByRole('checkbox', { name: 'Mastering' }))
    await user.click(within(editor).getByRole('button', { name: 'Save finished mix' }))

    expect(await within(open).findByText('Finished mix: Mastering')).toBeInTheDocument()
    expect(FakeXHR.instances).toHaveLength(1)
    expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/finished-mix')).toEqual({ recordingId: 'rec1', tags: ['Mastering'] })
    expect(within(open).getByRole('button', { name: 'Replace finished mix' })).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Switch to stems' })).toBeInTheDocument()
  })

  it('lets the author choose one of their saved recordings as the finished mix, uploading nothing', async () => {
    const user = userEvent.setup()
    const saved = { id: 'b00000000000000000000009', ownerId: 'u-kai', name: 'master.flac', status: 'ready', contentType: 'audio/flac', size: 1024 * 1024, durationMs: 111_000, outline: null, inProject: false, saved: true, createdAt: '2026-12-01T12:00:00.000Z' }
    const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
      'GET /api/recordings': envelope(200, 'OK', [saved]),
      'PUT /api/projects/p1/contributions/2/finished-mix': envelope(200, 'Finished mix saved', {
        ...V2,
        finishedMix: { recordingId: saved.id, tags: ['Mastering'], contentType: 'audio/flac' },
        skillsAdded: ['Bass', 'Mastering'],
      }),
    })
    const open = await card()
    await user.click(within(open).getByRole('button', { name: 'Add a finished mix' }))
    const editor = within(open).getByRole('group', { name: 'Finished mix for v2' })
    await user.click(within(editor).getByRole('button', { name: 'Choose from your recordings' }))
    await user.click(await within(editor).findByRole('radio', { name: /master\.flac/ }))
    await user.click(within(editor).getByRole('button', { name: 'Add selected' }))
    await user.click(within(editor).getByRole('checkbox', { name: 'Mastering' }))
    await user.click(within(editor).getByRole('button', { name: 'Save finished mix' }))

    expect(await within(open).findByText('Finished mix: Mastering')).toBeInTheDocument()
    expect(FakeXHR.instances).toHaveLength(0)
    expect(fetch.mock.calls.filter(([input, init]) => init?.method === 'POST' && String(input) === '/api/recordings')).toHaveLength(0)
    expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/finished-mix')).toEqual({ recordingId: saved.id, tags: ['Mastering'] })
  })

  it('lets the author replace the finished mix', async () => {
    const user = userEvent.setup()
    const { fetch } = stemsPage('/projects/p1?v=3', JO, {
      'PUT /api/projects/p1/contributions/3/finished-mix': envelope(200, 'Finished mix saved', {
        ...V3,
        finishedMix: { recordingId: 'rec1', tags: ['Mixing', 'Mastering'], contentType: 'audio/flac' },
      }),
    })
    const open = await card()
    await user.click(within(open).getByRole('button', { name: 'Replace finished mix' }))
    const editor = within(open).getByRole('group', { name: 'Finished mix for v3' })
    await user.upload(within(editor).getByLabelText('Choose a finished mix'), flac('master2.flac'))
    await within(editor).findByText(/^master2\.flac/)
    await user.click(within(editor).getByRole('checkbox', { name: 'Mixing' }))
    await user.click(within(editor).getByRole('checkbox', { name: 'Mastering' }))
    await user.click(within(editor).getByRole('button', { name: 'Save finished mix' }))

    expect(await within(open).findByText('Finished mix: Mixing, Mastering')).toBeInTheDocument()
    expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/3/finished-mix')).toEqual({
      recordingId: 'rec1',
      tags: ['Mixing', 'Mastering'],
    })
  })

  it('removes the finished mix only after the author confirms', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const { fetch } = stemsPage('/projects/p1?v=3', JO, {
      'DELETE /api/projects/p1/contributions/3/finished-mix': envelope(200, 'Finished mix removed', { ...V3, finishedMix: null }),
    })
    const open = await card()
    await user.click(within(open).getByRole('button', { name: 'Remove finished mix' }))
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(calls(fetch, 'DELETE /api/projects/p1/contributions/3/finished-mix')).toHaveLength(0)

    await user.click(within(open).getByRole('button', { name: 'Remove finished mix' }))
    expect(await within(open).findByRole('button', { name: 'Add a finished mix' })).toBeInTheDocument()
    expect(calls(fetch, 'DELETE /api/projects/p1/contributions/3/finished-mix')).toHaveLength(1)
    expect(within(open).queryByText(/^Finished mix:/)).not.toBeInTheDocument()
    expect(within(open).queryByRole('button', { name: /^Switch to/ })).not.toBeInTheDocument()
  })

  it('offers finished-mix controls to no one but the version’s author', async () => {
    stemsPage('/projects/p1?v=3', MAYA)
    const open = await card()
    expect(within(open).queryByRole('button', { name: /finished mix$/ })).not.toBeInTheDocument()
  })

  it('downloads one stem, or the finished mix, on its own under its zip name', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { fetch } = stemsPage('/projects/p1?v=3')
    const open = await card()
    const stems = within(open).getByRole('list', { name: 'Stems' })
    await user.click(within(stems).getByRole('button', { name: /^Download 02 Bass - Kai/ }))
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toMatch(/^02 Bass - Kai\./)
    expect(fetch.mock.calls.map(([url]) => String(url))).toContain('https://s3/sbm')

    await user.click(within(open).getByRole('button', { name: /^Download Finished mix/ }))
    await waitFor(() => expect(click).toHaveBeenCalledTimes(2))
    expect((click.mock.contexts[1] as HTMLAnchorElement).download).toBe('Finished mix.flac')
    expect(fetch.mock.calls.map(([url]) => String(url))).toContain('https://s3/fm3')
  })

  it('says a single stem could not be downloaded when its link fails, and saves nothing', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    stemsPage('/projects/p1?v=3', RILEY, { 'GET /api/recordings/sbm/playback-url': envelope(500, 'Server error', null) })
    const open = await card()
    const stems = within(open).getByRole('list', { name: 'Stems' })
    await user.click(within(stems).getByRole('button', { name: /^Download 02 Bass - Kai/ }))
    expect(await within(stems).findByText(/^Couldn’t download 02 Bass - Kai/)).toBeInTheDocument()
    expect(click).not.toHaveBeenCalled()
  })

  it('downloads every stem it plays, the finished mix and the MIDI file as one zip', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { fetch } = stemsPage('/projects/p1?v=3')
    const open = await card()
    expect(within(open).queryByRole('button', { name: 'Download' })).not.toBeInTheDocument()
    await user.click(within(open).getByRole('button', { name: 'Download all' }))
    await waitFor(() => expect(click).toHaveBeenCalled())

    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('Porch Song v3.zip')
    // The card fetched the MIDI file once already, to draw it.
    const fetched = fetch.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('https://s3/'))
    expect(fetched.slice(1)).toEqual(['https://s3/sg', 'https://s3/sbm', 'https://s3/fm3', 'https://s3/mid3'])
    const saved = (media.createObjectURL.mock.calls.at(-1) as unknown[])[0] as Blob
    const entries = await readZip(saved)
    expect(entries.map((e) => e.name)).toEqual(['01 Guitar - Maya.wav', '02 Bass - Kai.wav', 'Finished mix.flac', 'bass.mid'])
    expect(await within(open).findByRole('button', { name: 'Download all' })).toBeEnabled()
  })

  it('shows its progress, and names the file that failed', async () => {
    const user = userEvent.setup()
    let answer: (reply: Reply) => void = () => {}
    stemsPage('/projects/p1?v=3', RILEY, {
      'GET https://s3/sbm': () => new Promise<Reply>((resolve) => (answer = resolve)),
    })
    const open = await card()
    await user.click(within(open).getByRole('button', { name: 'Download all' }))
    expect(await within(open).findByRole('button', { name: 'Downloading 2 of 4…' })).toBeDisabled()
    answer({ status: 403, body: 'denied' })
    expect(await within(open).findByText('Couldn’t download 02 Bass - Kai.wav, so nothing was saved. Try again.')).toBeInTheDocument()
    expect(within(open).getByRole('button', { name: 'Download all' })).toBeEnabled()
  })

  it('cancels a running Download all, saving nothing and showing no error', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { fetch } = stemsPage('/projects/p1?v=3', RILEY, {
      'GET https://s3/sbm': () => new Promise<Reply>(() => {}),
    })
    const open = await card()
    expect(within(open).queryByRole('button', { name: 'Cancel download' })).not.toBeInTheDocument()
    await user.click(within(open).getByRole('button', { name: 'Download all' }))
    expect(await within(open).findByRole('button', { name: 'Downloading 2 of 4…' })).toBeDisabled()
    await user.click(within(open).getByRole('button', { name: 'Cancel download' }))

    expect(await within(open).findByRole('button', { name: 'Download all' })).toBeEnabled()
    expect(within(open).queryByRole('button', { name: 'Cancel download' })).not.toBeInTheDocument()
    expect(screen.getByText('Download cancelled.')).toBeInTheDocument()
    expect(within(open).queryByText(/Couldn’t download/)).not.toBeInTheDocument()
    expect(click).not.toHaveBeenCalled()
    // Nothing after the cancelled file was fetched.
    expect(fetch.mock.calls.map(([url]) => String(url))).not.toContain('https://s3/fm3')
  })

  it('shows a stems version with no stems as having no audio', async () => {
    stemsPage('/projects/p1?v=2', RILEY, {
      'GET /api/projects/p1/contributions': envelope(200, 'OK', [V1, { ...V2, stems: [] }]),
    })
    const open = await card()
    expect(within(open).queryByRole('button', { name: /^Play v2/ })).not.toBeInTheDocument()
    expect(within(open).queryByRole('button', { name: /^Download/ })).not.toBeInTheDocument()
    expect(within(open).queryByRole('list', { name: 'Stems' })).not.toBeInTheDocument()
    expect(within(open).getByText('No recording yet')).toBeInTheDocument()
  })

  describe('Edit stems', () => {
    const editor = () => screen.findByRole('group', { name: 'Edit the stems of v2' })
    const bassRow = async () => within(await editor()).getByRole('group', { name: 'Bass — Kai' })

    it('is offered to the version’s author only', async () => {
      stemsPage('/projects/p1?v=2', RILEY)
      const open = await card()
      expect(within(open).queryByRole('button', { name: 'Edit stems' })).not.toBeInTheDocument()
      cleanup()
      stemsPage('/projects/p1?v=2', KAI)
      expect(within(await card()).getByRole('button', { name: 'Edit stems' })).toBeInTheDocument()
    })

    it('relabels the author’s own stem and lists stems kept from earlier versions without controls', async () => {
      const user = userEvent.setup()
      const relabelled = { ...BASS, labels: ['Bass', 'Electric guitar'] }
      const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
        'PUT /api/projects/p1/contributions/2/stems': envelope(200, 'Stems saved', { ...V2, stems: [GUITAR, VOCALS, relabelled], skillsAdded: ['Bass', 'Electric guitar'] }),
      })
      const open = await card()
      await user.click(within(open).getByRole('button', { name: 'Edit stems' }))
      const form = await editor()
      expect(within(form).getByText('Edit the stems of v2')).toHaveFocus()
      // It opens below the tree, not inside the narrow card, which says it is open.
      expect(open).not.toContainElement(form)
      expect(within(open).getByText('Editing the stems of v2 below.')).toBeInTheDocument()
      expect(within(open).getByRole('button', { name: 'Edit stems' })).toHaveAttribute('aria-expanded', 'true')
      expect(within(form).getByText('Guitar — Maya')).toBeInTheDocument()
      expect(within(form).queryByRole('group', { name: 'Guitar — Maya' })).not.toBeInTheDocument()
      const save = within(form).getByRole('button', { name: 'Save stems' })
      expect(save).toBeDisabled()

      await user.click(within(await bassRow()).getByRole('checkbox', { name: 'Bass' }))
      expect(within(form).getAllByText(STEM_NEEDS_PART).length).toBeGreaterThan(0)
      expect(save).toBeDisabled()
      await user.click(within(await bassRow()).getByRole('checkbox', { name: 'Bass' }))
      await user.click(within(await bassRow()).getByRole('checkbox', { name: 'Electric guitar' }))
      expect(within(form).getByText(/Separate stems let others mix and replace each part/)).toBeInTheDocument()
      await user.click(save)

      expect(await within(open).findByText('Bass, Electric guitar — Kai')).toBeInTheDocument()
      expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/stems')).toEqual({
        stems: [{ recordingId: 'sb', action: 'keep', labels: ['Electric guitar', 'Bass'] }],
      })
      expect(within(open).getByRole('button', { name: 'Edit stems' })).toHaveFocus()
    })

    it('replaces a stem with separate labelled files, uploading them first', async () => {
      const user = userEvent.setup()
      const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
        'PUT /api/projects/p1/contributions/2/stems': envelope(200, 'Stems saved', { ...V2, stems: [GUITAR, VOCALS, stem('rec1', 'Drums', 'Kai', 2)] }),
      })
      const open = await card()
      await user.click(within(open).getByRole('button', { name: 'Edit stems' }))
      await user.click(within(await bassRow()).getByRole('radio', { name: 'Replace with separate stems' }))
      const form = await editor()
      expect(within(form).getByText(REPLACE_NEEDS_FILE)).toBeInTheDocument()
      await user.upload(within(await bassRow()).getByLabelText('Choose stem files'), flac('drums.flac'))
      await within(await bassRow()).findByText(/^drums\.flac/)
      await user.click(within(await bassRow()).getByRole('checkbox', { name: 'Drums' }))
      await user.click(within(form).getByRole('button', { name: 'Save stems' }))

      expect(await within(open).findByText('Drums — Kai')).toBeInTheDocument()
      expect(FakeXHR.instances).toHaveLength(1)
      expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/stems')).toEqual({
        stems: [{ recordingId: 'sb', action: 'replace', with: [{ recordingId: 'rec1', labels: ['Drums'] }] }],
      })
    })

    it('pairs each upload with its stem when one stem is replaced, another renamed and a stem added', async () => {
      const user = userEvent.setup()
      const KEYS = stem('sk', 'Keys', 'Kai', 2)
      let n = 0
      const confirms: Routes = {}
      for (const id of ['rec1', 'rec2']) confirms[`POST /api/recordings/${id}/confirm`] = envelope(200, 'OK', { id, ownerId: 'u', status: 'ready', contentType: 'audio/flac', size: 10, createdAt: '2026-12-01T12:00:00.000Z' })
      const { fetch } = stemsPage('/projects/p1?v=2', KAI, {
        'GET /api/projects/p1/contributions': envelope(200, 'OK', [V1, { ...V2, stems: [...V2_STEMS, KEYS] }, V3]),
        'POST /api/recordings': () => envelope(201, 'Upload URL created', { recordingId: `rec${++n}`, url: S3, fields: { key: `pending/${n}` } }),
        ...confirms,
        'PUT /api/projects/p1/contributions/2/stems': envelope(200, 'Stems saved', V2),
      })
      const open = await card()
      await user.click(within(open).getByRole('button', { name: 'Edit stems' }))
      const form = await editor()
      const bass = await bassRow()
      await user.click(within(bass).getByRole('radio', { name: 'Replace with separate stems' }))
      await user.upload(within(bass).getByLabelText('Choose stem files'), flac('drums.flac'))
      await within(bass).findByText(/^drums\.flac/)
      await user.click(within(bass).getByRole('checkbox', { name: 'Drums' }))
      const keys = within(form).getByRole('group', { name: 'Keys — Kai' })
      await user.type(within(keys).getByLabelText(/^Name/), 'Organ')
      const add = within(form).getByRole('group', { name: 'Add stems' })
      await user.upload(within(add).getByLabelText('Choose stem files'), flac('shaker.flac'))
      await user.click(await within(add).findByRole('checkbox', { name: 'Percussion' }))
      await user.click(within(form).getByRole('button', { name: 'Save stems' }))

      await waitFor(() => expect(sentBody(fetch, 'PUT /api/projects/p1/contributions/2/stems')).toEqual({
        stems: [
          { recordingId: 'sb', action: 'replace', with: [{ recordingId: 'rec1', labels: ['Drums'] }] },
          { recordingId: 'sk', action: 'keep', labels: ['Keys'], name: 'Organ' },
        ],
        newStems: [{ recordingId: 'rec2', labels: ['Percussion'] }],
      }))
    })

    it('closes when the author opens another version', async () => {
      const user = userEvent.setup()
      stemsPage('/projects/p1?v=2', KAI)
      await user.click(within(await card()).getByRole('button', { name: 'Edit stems' }))
      await editor()
      await user.click(screen.getByRole('button', { name: /^v1 by Maya/ }))
      await waitFor(() => expect(screen.getByRole('article', { name: 'Open version: v1' })).toBeInTheDocument())
      expect(screen.queryByRole('group', { name: /^Edit the stems of/ })).not.toBeInTheDocument()
    })

    it('keeps the form and says why when saving fails', async () => {
      const user = userEvent.setup()
      stemsPage('/projects/p1?v=2', KAI, { 'PUT /api/projects/p1/contributions/2/stems': envelope(409, 'This page is out of date. Reload it and send again.') })
      const open = await card()
      await user.click(within(open).getByRole('button', { name: 'Edit stems' }))
      await user.click(within(await bassRow()).getByRole('checkbox', { name: 'Electric guitar' }))
      const form = await editor()
      await user.click(within(form).getByRole('button', { name: 'Save stems' }))
      expect(await within(form).findByRole('alert')).toHaveTextContent(/^Couldn’t save the stems of v2\./)
      expect(within(await bassRow()).getByRole('checkbox', { name: 'Electric guitar' })).toBeChecked()
      await user.click(within(form).getByRole('button', { name: 'Cancel' }))
      expect(within(open).getByRole('button', { name: 'Edit stems' })).toHaveFocus()
      expect(screen.queryByRole('group', { name: 'Edit the stems of v2' })).not.toBeInTheDocument()
      expect(within(open).queryByText('Editing the stems of v2 below.')).not.toBeInTheDocument()
    })
  })
})

describe('ProjectPage after sending a version', () => {
  /** The project page as the contribute page leaves it after a send: v9 open, with what was sent. */
  const arrival = { pathname: '/projects/p1', search: '?v=9', state: { sentVersion: 9 } }
  /** The visible notice; the page's live region reads the same words out. */
  const notice = () => screen.findByText(/^(Sent v9 to|Your version is now v9)/, { selector: '.pp-sent' })
  const announced = () => document.querySelector('[aria-live="polite"]')?.textContent

  it('tells someone else what happens next, links My projects, and focuses their version', async () => {
    page(arrival, {}, RILEY)
    const shown = await notice()
    expect(shown).toHaveTextContent('Sent v9 to Maya Okafor. You’ll find it under My projects, along with what Maya Okafor decides.')
    expect(within(shown).getByRole('link', { name: 'My projects' })).toHaveAttribute('href', '/my')
    expect(announced()).toBe('Sent v9 to Maya Okafor. You’ll find it under My projects, along with what Maya Okafor decides.')
    // Focus waits for the project to load, then lands on the open version's card.
    await waitFor(() => expect(within(screen.getByRole('article', { name: /^Open version/ })).getByRole('heading', { level: 3 })).toHaveFocus())
    expect(address()).toBe('/projects/p1?v=9')
  })

  it('tells the owner their version is in', async () => {
    page(arrival)
    const shown = await notice()
    expect(shown).toHaveTextContent('Your version is now v9.')
    expect(announced()).toBe('Your version is now v9.')
    expect(within(shown).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows the notice once: the history entry no longer carries it', async () => {
    const { router } = page(arrival, {}, RILEY)
    await notice()
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(address()).toBe('/projects/p1?v=9')
    expect(screen.getByText(/^Sent v9 to/, { selector: '.pp-sent' })).toBeInTheDocument()
  })

  it('shows no notice when the project is opened any other way', async () => {
    page('/projects/p1?v=9', {}, RILEY)
    await card()
    expect(screen.queryByText(/^(Sent v9 to|Your version is now)/)).not.toBeInTheDocument()
  })
})
