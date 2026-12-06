import type { ProjectDto, ProjectStatus } from '@exquisite-chorus/shared'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client.ts'
import ProjectStatusButton from './ProjectStatusButton.tsx'

const OPEN: ProjectDto = {
  id: 'p1',
  ownerId: 'u1',
  title: 'Porch Song',
  description: null,
  bpm: null,
  musicalKey: null,
  genres: [],
  genreNote: null,
  moods: [],
  moodNote: null,
  needs: ['Bass'],
  needNotes: {},
  status: 'open',
  currentVersion: 1,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
}
const CLOSED: ProjectDto = { ...OPEN, status: 'closed' }

/** Renders the button the way its pages do: the saved project replaces the shown one. */
function setup(start: ProjectDto, save: (status: ProjectStatus) => Promise<ProjectDto>) {
  const onSaved = vi.fn()
  function Host() {
    const [project, setProject] = useState(start)
    return (
      <ProjectStatusButton
        project={project}
        save={save}
        onSaved={(p) => {
          onSaved(p)
          setProject(p)
        }}
      />
    )
  }
  render(<Host />)
  return { onSaved, user: userEvent.setup() }
}

describe('ProjectStatusButton', () => {
  it('sends nothing when closing is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const save = vi.fn()
    const { user } = setup(OPEN, save)
    await user.click(screen.getByRole('button', { name: 'Close Porch Song' }))
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Close Porch Song' })).toHaveTextContent('Close')
  })

  it('closes after confirmation and hands back the closed project', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const save = vi.fn().mockResolvedValue(CLOSED)
    const { user, onSaved } = setup(OPEN, save)
    await user.click(screen.getByRole('button', { name: 'Close Porch Song' }))
    expect(confirm.mock.calls[0][0]).toMatch(/leaves the feed and stops taking new parts/)
    expect(save).toHaveBeenCalledWith('closed')
    expect(onSaved).toHaveBeenCalledWith(CLOSED)
    expect(await screen.findByRole('button', { name: 'Reopen Porch Song' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Closed to new parts.')
  })

  it('reopens without asking', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const save = vi.fn().mockResolvedValue(OPEN)
    const { user } = setup(CLOSED, save)
    await user.click(screen.getByRole('button', { name: 'Reopen Porch Song' }))
    expect(confirm).not.toHaveBeenCalled()
    expect(save).toHaveBeenCalledWith('open')
    expect(await screen.findByRole('button', { name: 'Close Porch Song' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Reopened.')
  })

  it('shows an error and keeps the status when the server refuses', async () => {
    const save = vi.fn().mockRejectedValue(new ApiError(500, 'Server error', 'http'))
    const { user, onSaved } = setup(CLOSED, save)
    await user.click(screen.getByRole('button', { name: 'Reopen Porch Song' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reopen the project. Server error")
    expect(screen.getByRole('button', { name: 'Reopen Porch Song' })).toHaveTextContent('Reopen')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('ignores a second click while the request runs', async () => {
    let finish: (p: ProjectDto) => void = () => {}
    const save = vi.fn(() => new Promise<ProjectDto>((resolve) => (finish = resolve)))
    const { user } = setup(CLOSED, save)
    const button = screen.getByRole('button', { name: 'Reopen Porch Song' })
    await user.click(button)
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await user.click(button)
    expect(save).toHaveBeenCalledTimes(1)
    finish(OPEN)
    expect(await screen.findByRole('button', { name: 'Close Porch Song' })).toBeInTheDocument()
  })
})
