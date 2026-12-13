import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import LengthWarning from './LengthWarning.tsx'

const SHAKER = 'Shaker is 0:12 long, but the longest stem is 1:51.'
const BASS = 'Bass is 1:40 long, but the longest stem is 1:51.'

describe('LengthWarning', () => {
  it('shows nothing without notes', () => {
    const { container } = render(<LengthWarning notes={[]} action="send it" className="n" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('stays dismissed for the same notes, and comes back when they change', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<LengthWarning notes={[SHAKER]} action="send it" className="n" />)
    expect(screen.getByRole('status')).toHaveTextContent('You can still send it as it is.')
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    rerender(<LengthWarning notes={[SHAKER]} action="send it" className="n" />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    rerender(<LengthWarning notes={[SHAKER, BASS]} action="send it" className="n" />)
    expect(screen.getByText(BASS)).toBeInTheDocument()
  })

  it('stays dismissed through being unmounted when the page keeps the dismissal', async () => {
    const user = userEvent.setup()
    function Page() {
      const [shown, setShown] = useState(true)
      const [dismissed, setDismissed] = useState<string | null>(null)
      return (
        <>
          <button type="button" onClick={() => setShown((s) => !s)}>
            Toggle
          </button>
          {shown && <LengthWarning notes={[SHAKER]} action="go on" className="n" dismissed={dismissed} onDismiss={setDismissed} />}
        </>
      )
    }
    render(<Page />)
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    await user.click(screen.getByRole('button', { name: 'Toggle' }))
    await user.click(screen.getByRole('button', { name: 'Toggle' }))
    expect(screen.queryByText(SHAKER)).not.toBeInTheDocument()
  })
})
