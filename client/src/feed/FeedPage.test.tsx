import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { envelope, type Reply, type Routes } from '../test/fakeApi.ts'
import { renderApp } from '../test/renderApp.tsx'

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada Lovelace', skills: ['Vocals', 'Bass'] }

const project = (id: string, title: string, owner: string, extra: object = {}) => ({
  id,
  ownerId: `owner-${id}`,
  ownerDisplayName: owner,
  title,
  description: null,
  bpm: null,
  musicalKey: null,
  genres: [],
  moods: [],
  needs: ['Bass'],
  status: 'open',
  currentVersion: 1,
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-01T12:00:00.000Z',
  ...extra,
})

const PORCH = project('p1', 'Porch Chords', 'Maya Okafor', {
  bpm: 92,
  musicalKey: 'G major',
  genres: ['Folk', 'Ambient'],
  moods: ['Mellow'],
  needs: ['Bass', 'Drums'],
  currentVersion: 2,
})
const LOW_TIDE = project('p2', 'Low Tide', 'Sam Adeyemi', { genres: ['R&B'], needs: ['Vocals'] })

const MATCHED = 'GET /api/projects?matched=true'
const RNB = 'GET /api/projects?matched=true&genre=R%26B'

function feed(routes: Routes = {}) {
  return renderApp('/', {
    'GET /api/auth/me': envelope(200, 'OK', ADA),
    [MATCHED]: envelope(200, 'OK', [PORCH, LOW_TIDE]),
    ...routes,
  })
}

const calls = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
  fetch.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key).length

const card = (title: string) => screen.getByRole('article', { name: title })

describe('Feed', () => {
  it('points to the versions that need you, each opening that version', async () => {
    feed({ [MATCHED]: envelope(200, 'OK', [{ ...PORCH, matchedVersions: [1] }, { ...LOW_TIDE, matchedVersions: [1, 3] }]) })
    const porch = await screen.findByRole('article', { name: 'Porch Chords' })
    expect(within(porch).getByText(/Needs you on/)).toHaveTextContent('Needs you on v1')
    expect(within(porch).getByRole('link', { name: 'v1' })).toHaveAttribute('href', '/projects/p1?v=1')
    const tide = card('Low Tide')
    expect(within(tide).getByText(/Needs you on/)).toHaveTextContent('Needs you on v1 · v3')
    expect(within(tide).getAllByRole('link', { name: /^v\d$/ }).map((a) => a.getAttribute('href'))).toEqual([
      '/projects/p2?v=1',
      '/projects/p2?v=3',
    ])
  })

  it('shows an Exquisite badge that opens the newest Exquisite version', async () => {
    feed({ [MATCHED]: envelope(200, 'OK', [{ ...PORCH, exquisiteVersions: [2, 5] }, { ...LOW_TIDE, exquisiteVersions: [] }]) })
    const porch = await screen.findByRole('article', { name: 'Porch Chords' })
    expect(within(porch).getByRole('link', { name: /^Exquisite/ })).toHaveAttribute('href', '/projects/p1?v=5')
    expect(within(card('Low Tide')).queryByText('Exquisite')).not.toBeInTheDocument()
  })

  it('shows no Exquisite badge when the list is absent', async () => {
    feed()
    const porch = await screen.findByRole('article', { name: 'Porch Chords' })
    expect(within(porch).queryByText('Exquisite')).not.toBeInTheDocument()
    expect(within(porch).getByText('v2')).toBeInTheDocument()
  })

  it('shows no version line when the list is empty or absent', async () => {
    feed({ [MATCHED]: envelope(200, 'OK', [{ ...PORCH, matchedVersions: [] }, LOW_TIDE]) })
    await screen.findByRole('article', { name: 'Porch Chords' })
    expect(screen.queryByText(/Needs you on/)).not.toBeInTheDocument()
    expect(within(card('Porch Chords')).getAllByRole('link')).toHaveLength(1)
  })

  it('lists matched projects in server order, each linking to its project page', async () => {
    feed()

    await screen.findByRole('article', { name: 'Porch Chords' })
    const titles = screen.getAllByRole('article').map((article) => within(article).getByRole('heading').textContent)
    expect(titles).toEqual(['Porch Chords', 'Low Tide'])
    expect(within(card('Porch Chords')).getByRole('link', { name: 'Porch Chords' })).toHaveAttribute('href', '/projects/p1')
    expect(within(card('Low Tide')).getByRole('link', { name: 'Low Tide' })).toHaveAttribute('href', '/projects/p2')
  })

  it('shows each project’s owner, tags and needs, and what you play', async () => {
    feed()

    const porch = await screen.findByRole('article', { name: 'Porch Chords' })
    expect(within(porch).getByText(/Maya Okafor/)).toBeInTheDocument()
    expect(within(porch).getByText('92 BPM · G major · Genres: Folk, Ambient · Mood: Mellow')).toBeInTheDocument()
    expect(screen.getByText(/Matched to what you play:/)).toHaveTextContent('Vocals and Bass')
    expect(screen.getByRole('link', { name: 'Change skills' })).toHaveAttribute('href', '/skills')
  })

  it('highlights a need you play, names it for screen readers, and leaves the others plain', async () => {
    feed()

    const needs = within(await screen.findByRole('article', { name: 'Porch Chords' })).getByRole('list', { name: 'Needs' })
    const [bass, drums] = within(needs).getAllByRole('listitem')
    expect(bass).toHaveTextContent('Bass')
    expect(bass).toHaveTextContent('(you play this)')
    expect(drums).toHaveTextContent('Drums')
    expect(drums).not.toHaveTextContent('(you play this)')
    expect(within(card('Low Tide')).getByRole('listitem')).toHaveTextContent('(you play this)')
  })

  it('lists the needs you play first, keeping the order of the rest', async () => {
    const band = project('p7', 'Full Band', 'Kai', { needs: ['Drums', 'Keys', 'Bass', 'Synth', 'Vocals'] })
    feed({ [MATCHED]: envelope(200, 'OK', [band]) })

    const needs = within(await screen.findByRole('article', { name: 'Full Band' })).getByRole('list', { name: 'Needs' })
    const items = within(needs).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      '✓Bass (you play this)',
      '✓Vocals (you play this)',
      'Drums',
      'Keys',
      'Synth',
    ])
  })

  it('puts a check mark on a need you play, hidden from screen readers', async () => {
    feed()

    const needs = within(await screen.findByRole('article', { name: 'Porch Chords' })).getByRole('list', { name: 'Needs' })
    const [bass, drums] = within(needs).getAllByRole('listitem')
    const check = within(bass).getByText('✓')
    expect(check).toHaveAttribute('aria-hidden', 'true')
    expect(within(drums).queryByText('✓')).not.toBeInTheDocument()
  })

  it('does not mark a family need for someone who plays one of its instruments', async () => {
    const reed = project('p3', 'Reed Section', 'Kai', { needs: ['Woodwinds', 'Bass'] })
    renderApp('/', {
      'GET /api/auth/me': envelope(200, 'OK', { ...ADA, skills: ['Saxophone'] }),
      [MATCHED]: envelope(200, 'OK', [reed]),
    })

    const needs = within(await screen.findByRole('article', { name: 'Reed Section' })).getByRole('list', { name: 'Needs' })
    const [woodwinds, bass] = within(needs).getAllByRole('listitem')
    expect(woodwinds).toHaveTextContent('Woodwinds')
    expect(woodwinds).not.toHaveTextContent('(you play this)')
    expect(bass).not.toHaveTextContent('(you play this)')
  })

  it('marks an instrument need, first, for someone who plays its family', async () => {
    const reed = project('p3', 'Reed Section', 'Kai', { needs: ['Bass', 'Saxophone'] })
    renderApp('/', {
      'GET /api/auth/me': envelope(200, 'OK', { ...ADA, skills: ['Woodwinds'] }),
      [MATCHED]: envelope(200, 'OK', [reed]),
    })

    const needs = within(await screen.findByRole('article', { name: 'Reed Section' })).getByRole('list', { name: 'Needs' })
    expect(within(needs).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '✓Saxophone (you play this)',
      'Bass',
    ])
  })

  it('shows a chip per need description, and each of your own descriptions in the matched line', async () => {
    const strings = project('p4', 'String Thing', 'Kai', { needs: ['Other Strings'], needNotes: { 'Other Strings': ['viola', 'contrabass'] } })
    renderApp('/', {
      'GET /api/auth/me': envelope(200, 'OK', { ...ADA, skills: ['Other Strings'], skillNotes: { 'Other Strings': ['cello', 'harp'] } }),
      [MATCHED]: envelope(200, 'OK', [strings]),
    })

    const needs = within(await screen.findByRole('article', { name: 'String Thing' })).getByRole('list', { name: 'Needs' })
    expect(within(needs).getAllByRole('listitem').map((chip) => chip.textContent)).toEqual([
      '✓Other strings · viola (you play this)',
      '✓Other strings · contrabass (you play this)',
    ])
    expect(screen.getByText(/Matched to what you play:/)).toHaveTextContent('Other strings (cello) and Other strings (harp)')
  })

  it('shows a beatboxer that a Vocals need fits them', async () => {
    renderApp('/', {
      'GET /api/auth/me': envelope(200, 'OK', { ...ADA, skills: ['Other voice'], skillNotes: { 'Other voice': ['beatbox'] } }),
      [MATCHED]: envelope(200, 'OK', [project('p5', 'Hook', 'Kai', { needs: ['Vocals'] })]),
    })
    const needs = within(await screen.findByRole('article', { name: 'Hook' })).getByRole('list', { name: 'Needs' })
    expect(within(needs).getByRole('listitem')).toHaveTextContent('Vocals (you play this)')
  })

  it('filters by a genre chip, encoding the genre, and clears it when the chip is pressed again', async () => {
    const { fetch } = feed({ [RNB]: envelope(200, 'OK', [LOW_TIDE]) })
    const user = userEvent.setup()
    await screen.findByRole('article', { name: 'Porch Chords' })
    const genres = screen.getByRole('group', { name: 'Genre' })

    await user.click(within(genres).getByRole('button', { name: 'R&B' }))
    expect(within(genres).getByRole('button', { name: 'R&B' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(genres).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false')
    await screen.findByRole('article', { name: 'Low Tide' })
    expect(screen.queryByRole('article', { name: 'Porch Chords' })).not.toBeInTheDocument()
    expect(calls(fetch, RNB)).toBe(1)

    await user.click(within(genres).getByRole('button', { name: 'R&B' }))
    expect(within(genres).getByRole('button', { name: 'R&B' })).toHaveAttribute('aria-pressed', 'false')
    expect(await screen.findByRole('article', { name: 'Porch Chords' })).toBeInTheDocument()
    expect(calls(fetch, MATCHED)).toBe(2)
  })

  it('lists three or more skills with commas and one "or" when nothing matches', async () => {
    renderApp('/', {
      'GET /api/auth/me': envelope(200, 'OK', {
        ...ADA,
        skills: ['Vocals', 'Samples', 'Other instrument'],
        skillNotes: { 'Other instrument': ['Kazoo'] },
      }),
      [MATCHED]: envelope(200, 'OK', []),
    })
    expect(
      await screen.findByRole('heading', { name: 'No projects need Vocals, Samples or Other instrument (Kazoo) right now.' }),
    ).toBeInTheDocument()
  })

  it('offers to change skills or start a project when nothing matches', async () => {
    feed({ [MATCHED]: envelope(200, 'OK', []) })

    expect(await screen.findByRole('heading', { name: 'No projects need Vocals or Bass right now.' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Change your skills' })).toHaveAttribute('href', '/skills')
    expect(screen.getByRole('link', { name: 'Start your own project' })).toHaveAttribute('href', '/projects/new')
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
  })

  it('says when a genre has no matches, and "Show all genres" refetches without the filter', async () => {
    const jazz = 'GET /api/projects?matched=true&genre=Jazz'
    const { fetch } = feed({ [jazz]: envelope(200, 'OK', []) })
    const user = userEvent.setup()
    await screen.findByRole('article', { name: 'Porch Chords' })

    await user.click(screen.getByRole('button', { name: 'Jazz' }))
    expect(await screen.findByRole('heading', { name: 'No open Jazz projects need your skills right now.' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Start your own project' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show all genres' }))
    expect(await screen.findByRole('article', { name: 'Porch Chords' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jazz' })).toHaveAttribute('aria-pressed', 'false')
    expect(calls(fetch, MATCHED)).toBe(2)
  })

  it('filters to custom genres with the Other chip, showing the typed genre', async () => {
    const other = 'GET /api/projects?matched=true&genre=Other'
    const custom = project('p6', 'Wall of Sound', 'Kai', { genres: ['Other'], genreNote: 'Shoegaze' })
    feed({ [other]: envelope(200, 'OK', [custom]) })
    const user = userEvent.setup()
    await screen.findByRole('article', { name: 'Porch Chords' })

    await user.click(screen.getByRole('button', { name: 'Other' }))
    const card = await screen.findByRole('article', { name: 'Wall of Sound' })
    expect(within(card).getByText(/Genre: Shoegaze/)).toBeInTheDocument()
  })

  it('words the empty Other filter as other genres', async () => {
    feed({ 'GET /api/projects?matched=true&genre=Other': envelope(200, 'OK', []) })
    const user = userEvent.setup()
    await screen.findByRole('article', { name: 'Porch Chords' })

    await user.click(screen.getByRole('button', { name: 'Other' }))
    expect(await screen.findByRole('heading', { name: 'No open projects with other genres need your skills right now.' })).toBeInTheDocument()
  })

  it('shows a retryable message when the server fails', async () => {
    const { routes } = feed({ [MATCHED]: envelope(500, 'Something broke') })
    const user = userEvent.setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('Something broke')
    routes[MATCHED] = envelope(200, 'OK', [PORCH])
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('article', { name: 'Porch Chords' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('asks to sign in again when the session expired, then shows the matches', async () => {
    const { routes } = feed({
      [MATCHED]: envelope(401, 'Not signed in'),
      'POST /api/auth/login': envelope(200, 'Signed in', ADA),
    })
    const user = userEvent.setup()

    expect(await screen.findByText('Your session expired. Sign in again to continue.')).toBeInTheDocument()
    routes[MATCHED] = envelope(200, 'OK', [PORCH])
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in and show projects' }))

    expect(await screen.findByRole('article', { name: 'Porch Chords' })).toBeInTheDocument()
  })
})

describe('Feed tabs', () => {
  const ALL = 'GET /api/projects'
  const ALL_RNB = 'GET /api/projects?genre=R%26B'
  const MINE = project('p3', 'My Demo', 'Ada Lovelace', { ownerId: 'u1', needs: ['Keys'] })

  it('opens on "For you" with the matched feed', async () => {
    const { fetch } = feed()
    await screen.findByRole('article', { name: 'Porch Chords' })
    expect(screen.getByRole('tab', { name: 'For you' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'All projects' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('heading', { level: 1, name: 'Projects that need you' })).toBeInTheDocument()
    expect(calls(fetch, MATCHED)).toBe(1)
    expect(calls(fetch, ALL)).toBe(0)
  })

  it('shows every open project on "All projects", keeping the choice in the address', async () => {
    const user = userEvent.setup()
    const { fetch } = feed({ [ALL]: envelope(200, 'OK', [{ ...PORCH, matchedVersions: [2] }, MINE, LOW_TIDE]) })
    await screen.findByRole('article', { name: 'Porch Chords' })
    await user.click(screen.getByRole('tab', { name: 'All projects' }))
    expect(await screen.findByRole('article', { name: 'My Demo' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'All projects' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { level: 1, name: 'All projects' })).toBeInTheDocument()
    expect(screen.getByTestId('address')).toHaveTextContent('/?view=all')
    expect(calls(fetch, ALL)).toBe(1)
    // Parts you play stay highlighted, and versions that need you stay linked.
    const porch = card('Porch Chords')
    expect(within(porch).getByText('(you play this)', { exact: false })).toBeInTheDocument()
    expect(within(porch).getByText(/Needs you on/)).toHaveTextContent('Needs you on v2')
  })

  it('opens straight on "All projects" from the address', async () => {
    renderApp('/?view=all', {
      'GET /api/auth/me': envelope(200, 'OK', ADA),
      [ALL]: envelope(200, 'OK', [LOW_TIDE]),
    })
    expect(await screen.findByRole('article', { name: 'Low Tide' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'All projects' })).toHaveAttribute('aria-selected', 'true')
  })

  it('filters "All projects" by genre too', async () => {
    const user = userEvent.setup()
    const { fetch } = renderApp('/?view=all', {
      'GET /api/auth/me': envelope(200, 'OK', ADA),
      [ALL]: envelope(200, 'OK', [PORCH, LOW_TIDE]),
      [ALL_RNB]: envelope(200, 'OK', [LOW_TIDE]),
    })
    await screen.findByRole('article', { name: 'Porch Chords' })
    await user.click(screen.getByRole('button', { name: 'R&B' }))
    await screen.findByRole('article', { name: 'Low Tide' })
    expect(screen.queryByRole('article', { name: 'Porch Chords' })).not.toBeInTheDocument()
    expect(calls(fetch, ALL_RNB)).toBe(1)
  })

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup()
    feed({ [ALL]: envelope(200, 'OK', [LOW_TIDE]) })
    await screen.findByRole('article', { name: 'Porch Chords' })
    screen.getByRole('tab', { name: 'For you' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'All projects' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'All projects' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'For you' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows loading, not the other tab\'s list, when Back changes the tab', async () => {
    const user = userEvent.setup()
    let release: () => void = () => {}
    const held = () => new Promise<Reply>((resolve) => (release = () => resolve(envelope(200, 'OK', [PORCH]))))
    let first = true
    const { router } = feed({
      [MATCHED]: () => {
        if (!first) return held()
        first = false
        return envelope(200, 'OK', [PORCH])
      },
      [ALL]: envelope(200, 'OK', [MINE]),
    })
    await screen.findByRole('article', { name: 'Porch Chords' })
    await user.click(screen.getByRole('tab', { name: 'All projects' }))
    await screen.findByRole('article', { name: 'My Demo' })
    await act(() => router.navigate(-1))
    expect(screen.getByRole('tab', { name: 'For you' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('article', { name: 'My Demo' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Loading projects…')
    release()
    expect(await screen.findByRole('article', { name: 'Porch Chords' })).toBeInTheDocument()
  })

  it('says when there are no open projects at all', async () => {
    renderApp('/?view=all', {
      'GET /api/auth/me': envelope(200, 'OK', ADA),
      [ALL]: envelope(200, 'OK', []),
    })
    expect(await screen.findByRole('heading', { level: 2, name: 'No open projects right now.' })).toBeInTheDocument()
  })
})

describe('Opening a project from the feed', () => {
  it('carries the title along, so the project page heads with it while the project loads', async () => {
    const user = userEvent.setup()
    feed({
      'GET /api/projects/p1': () => new Promise<Reply>(() => {}),
      'GET /api/projects/p1/contributions': () => new Promise<Reply>(() => {}),
    })
    await user.click(await screen.findByRole('link', { name: 'Porch Chords' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Porch Chords' })).toBeInTheDocument()
    expect(screen.getByText('Loading project…')).toHaveAttribute('role', 'status')
  })

  it('opened straight from its address, it heads with no title until the project loads', async () => {
    renderApp('/projects/p1', {
      'GET /api/auth/me': envelope(200, 'OK', ADA),
      'GET /api/projects/p1': () => new Promise<Reply>(() => {}),
      'GET /api/projects/p1/contributions': () => new Promise<Reply>(() => {}),
    })
    expect(await screen.findByText('Loading project…')).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })
})

it('shows placeholder cards while the projects load, then the projects', async () => {
  let answer: (reply: Reply) => void = () => {}
  const { container } = feed({ [MATCHED]: () => new Promise<Reply>((resolve) => (answer = resolve)) })
  expect(await screen.findByText('Loading projects…')).toHaveAttribute('role', 'status')
  expect(container.querySelectorAll('.skeleton-card').length).toBeGreaterThan(0)
  act(() => answer(envelope(200, 'OK', [PORCH])))
  expect(await screen.findByRole('article', { name: 'Porch Chords' })).toBeInTheDocument()
  expect(container.querySelector('.skeleton-card')).toBeNull()
})
