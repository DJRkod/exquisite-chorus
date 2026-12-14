import { encodeOutline } from '@exquisite-chorus/shared/outline'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Waveform from './Waveform.tsx'

/** An encoded outline: silence for the first `silentPoints`, then `level`. */
function outline(silentPoints = 0, level = 200): string {
  return encodeOutline(Uint8Array.from({ length: 256 }, (_, i) => (i < silentPoints ? 0 : level)))
}

const LENGTH = 111_000

function renderWave(props: Partial<Parameters<typeof Waveform>[0]> = {}) {
  const onSeek = vi.fn()
  const view = render(
    <Waveform outline={outline()} durationMs={LENGTH} positionMs={44_000} name="Guitar solo" onSeek={onSeek} {...props} />,
  )
  return { ...view, onSeek }
}

const played = (root: ParentNode) => root.querySelectorAll('.waveform-played rect')
const unplayed = (root: ParentNode) => root.querySelectorAll('.waveform-unplayed rect')

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Waveform drawing', () => {
  it('draws bars before the playhead as played and the rest as unplayed, at the fallback width', () => {
    const { container } = renderWave()
    // 640 px gives 160 bars 4 px apart; the playhead is at 44/111 of the width, about 253.7 px.
    expect(played(container)).toHaveLength(63)
    expect(unplayed(container)).toHaveLength(97)
    const playhead = container.querySelector('.waveform-playhead')!
    expect(Number(playhead.getAttribute('x1')) / 640).toBeCloseTo(0.4, 2)
  })

  it('fits the bars to the lane’s measured width, and follows it when it changes', () => {
    let resize: (width: number) => void = () => {}
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: { contentRect: { width: number } }[]) => void) {
          resize = (width) => callback([{ contentRect: { width } }])
        }
        observe() {}
        disconnect = disconnect
      },
    )
    const { container, unmount } = renderWave({ positionMs: 0 })
    act(() => resize(300))
    expect(unplayed(container)).toHaveLength(75)
    act(() => resize(0))
    expect(unplayed(container)).toHaveLength(75)
    unmount()
    expect(disconnect).toHaveBeenCalled()
  })

  it('draws no bar for silence, always draws the dotted centre line, and gives sound a visible height', () => {
    // Silent for the first half, then the quietest level above silence.
    const { container } = renderWave({ outline: outline(128, 1) })
    expect(container.querySelector('.waveform-silence')).toHaveAttribute('stroke-dasharray', '2 3')
    const bars = [...played(container), ...unplayed(container)]
    expect(bars).toHaveLength(80)
    for (const bar of bars) expect(Number(bar.getAttribute('height'))).toBeGreaterThanOrEqual(2)
  })

  it('says when a late-starting recording first makes a sound', () => {
    renderWave({ outline: outline(104) })
    expect(screen.getByText('quiet until 0:45')).toBeInTheDocument()
  })

  it('leaves the label off for a recording that starts within a few seconds, or when asked to', () => {
    const { rerender, onSeek } = renderWave({ outline: outline(5) })
    expect(screen.queryByText(/quiet until/)).not.toBeInTheDocument()
    rerender(
      <Waveform outline={outline(104)} durationMs={LENGTH} positionMs={0} name="Guitar solo" onSeek={onSeek} showQuietLabel={false} />,
    )
    expect(screen.queryByText(/quiet until/)).not.toBeInTheDocument()
  })

  it.each([
    ['no outline', null],
    ['a truncated outline', outline().slice(0, 100)],
  ])('draws a plain lane for %s, still a slider', (_label, value) => {
    const { container } = renderWave({ outline: value })
    expect(screen.getByRole('slider', { name: 'Guitar solo' })).toBeInTheDocument()
    expect(container.querySelectorAll('rect')).toHaveLength(0)
    expect(container.querySelector('.waveform-silence')).toBeInTheDocument()
    expect(container.querySelector('.waveform-played-line')).toBeInTheDocument()
    expect(container.querySelector('.waveform-playhead')).toBeInTheDocument()
  })

  it('draws a shorter lane when compact, and the regular one otherwise', () => {
    const { container, rerender, onSeek } = renderWave()
    expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 640 56')
    expect(container.querySelector('.waveform-compact')).not.toBeInTheDocument()
    rerender(<Waveform outline={outline()} durationMs={LENGTH} positionMs={0} name="Guitar solo" onSeek={onSeek} compact />)
    expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 640 36')
    expect(container.querySelector('.waveform-compact')).toBeInTheDocument()
    const tallest = Math.max(...[...unplayed(container)].map((bar) => Number(bar.getAttribute('height'))))
    expect(tallest).toBe(28)
  })

  it('gives each waveform on a page its own gradient, glow and beat-glow ids', () => {
    const { container } = render(
      <>
        <Waveform outline={outline()} durationMs={LENGTH} positionMs={0} name="Drums" onSeek={() => {}} />
        <Waveform outline={outline()} durationMs={LENGTH} positionMs={0} name="Bass" onSeek={() => {}} />
      </>,
    )
    const ids = [...container.querySelectorAll('linearGradient, filter')].map((el) => el.id)
    expect(ids).toHaveLength(6)
    expect(new Set(ids).size).toBe(6)
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9]+$/)
  })

  it('switches the glow between the dark and light settings when the system theme changes', () => {
    let dark = true
    const listeners: (() => void)[] = []
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return query === '(prefers-color-scheme: dark)' && dark
      },
      addEventListener: (_type: string, fn: () => void) => listeners.push(fn),
      removeEventListener: vi.fn(),
    }))
    const { container } = renderWave()
    const blur = () => container.querySelector('feGaussianBlur')!.getAttribute('stdDeviation')
    const alpha = () => container.querySelector('feFuncA')!.getAttribute('slope')
    expect([blur(), alpha()]).toEqual(['3', '0.75'])

    dark = false
    act(() => listeners.forEach((fn) => fn()))
    expect([blur(), alpha()]).toEqual(['2.5', '0.5'])
  })
})

describe('Waveform seeking', () => {
  /** Puts the lane at x 100-500 on screen, so a click's clientX maps to a fraction of it. */
  function boxAt(left: number, width: number) {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left,
      width,
      right: left + width,
      top: 0,
      bottom: 56,
      height: 56,
      x: left,
      y: 0,
      toJSON: () => ({}),
    })
  }

  it('asks for the clicked point: three-quarters along a 1:51 recording is about 1:23', () => {
    boxAt(100, 400)
    const { onSeek } = renderWave()
    fireEvent.click(screen.getByRole('slider'), { clientX: 400 })
    expect(onSeek).toHaveBeenCalledWith(83_250)
  })

  it('asks for the start when clicked left of the lane', () => {
    boxAt(100, 400)
    const { onSeek } = renderWave()
    fireEvent.click(screen.getByRole('slider'), { clientX: 60 })
    expect(onSeek).toHaveBeenCalledWith(0)
  })

  it('steps 5 s with the arrow keys and jumps to either end with Home and End', async () => {
    const user = userEvent.setup()
    const { onSeek } = renderWave()
    await user.tab()
    expect(screen.getByRole('slider')).toHaveFocus()
    for (const key of ['{End}', '{Home}', '{ArrowRight}', '{ArrowLeft}', '{ArrowUp}', '{ArrowDown}']) await user.keyboard(key)
    expect(onSeek.mock.calls.map(([ms]) => ms)).toEqual([111_000, 0, 49_000, 39_000, 49_000, 39_000])
  })

  it('never steps past the end', async () => {
    const user = userEvent.setup()
    const { onSeek } = renderWave({ positionMs: 109_000 })
    await user.tab()
    await user.keyboard('{ArrowRight}')
    expect(onSeek).toHaveBeenCalledWith(111_000)
  })

  it('keeps the page from scrolling on the keys it handles', () => {
    renderWave()
    const slider = screen.getByRole('slider')
    expect(fireEvent.keyDown(slider, { key: 'ArrowDown' })).toBe(false)
    expect(fireEvent.keyDown(slider, { key: 'Tab' })).toBe(true)
  })

  it('tells screen readers the position, the length and the recording', () => {
    renderWave()
    const slider = screen.getByRole('slider', { name: 'Guitar solo' })
    expect(slider).toHaveAttribute('aria-valuenow', '44')
    expect(slider).toHaveAttribute('aria-valuemin', '0')
    expect(slider).toHaveAttribute('aria-valuemax', '111')
    expect(slider).toHaveAttribute('aria-valuetext', '0:44 of 1:51')
    expect(slider).toHaveAttribute('tabIndex', '0')
  })

  it('is disabled and asks for nothing without a length', async () => {
    const user = userEvent.setup()
    const { onSeek } = renderWave({ durationMs: null })
    const slider = screen.getByRole('slider')
    expect(slider).toHaveAttribute('aria-disabled', 'true')
    await user.click(slider)
    await user.tab()
    await user.keyboard('{End}{ArrowRight}')
    expect(onSeek).not.toHaveBeenCalled()
  })

  it('never makes or plays audio', async () => {
    const audio = vi.fn()
    vi.stubGlobal('Audio', audio)
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play')
    const user = userEvent.setup()
    renderWave()
    await user.click(screen.getByRole('slider'))
    await user.keyboard('{End}')
    expect(audio).not.toHaveBeenCalled()
    expect(play).not.toHaveBeenCalled()
  })
})

describe('Waveform motion', () => {
  // 25 silent points of 256 over 111 s: "quiet until" about 10.8 s.
  const late = outline(25)
  const QUIET_MS = (25 / 256) * LENGTH
  const lane = (root: ParentNode) => root.querySelector('.waveform-lane')!

  function playFrom(beforeMs: number, afterMs: number, props: Partial<Parameters<typeof Waveform>[0]> = {}) {
    const view = renderWave({ outline: late, positionMs: beforeMs, playing: true, ...props })
    view.rerender(
      <Waveform outline={late} durationMs={LENGTH} positionMs={afterMs} name="Guitar solo" onSeek={view.onSeek} playing {...props} />,
    )
    return view
  }

  it('flares the lane when playback reaches the moment its part comes in', () => {
    const { container } = playFrom(QUIET_MS - 200, QUIET_MS + 100)
    expect(lane(container)).toHaveClass('waveform-flare')
  })

  it('does not flare on a seek over that moment, or while not playing', () => {
    const seek = playFrom(QUIET_MS - 5_000, QUIET_MS + 10_000)
    expect(lane(seek.container)).not.toHaveClass('waveform-flare')
    seek.unmount()
    const paused = playFrom(QUIET_MS - 200, QUIET_MS + 100, { playing: false })
    expect(lane(paused.container)).not.toHaveClass('waveform-flare')
  })

  it('does not flare a lane without the "quiet until" label', () => {
    const { container } = playFrom(QUIET_MS - 200, QUIET_MS + 100, { showQuietLabel: false })
    expect(lane(container)).not.toHaveClass('waveform-flare')
  })

  it('layers a softer copy of the played bars under them for the beat glow', () => {
    const { container } = renderWave({ pulse: true })
    const playedGroup = container.querySelector('.waveform-played')!
    const pulse = container.querySelector('use.waveform-pulse')!
    expect(pulse.getAttribute('href')).toBe(`#${playedGroup.id}`)
    expect(playedGroup.id).not.toBe('')
  })

  it('has no beat glow before anything has played, or without a tempo', () => {
    const { container } = renderWave({ positionMs: 0, pulse: true })
    expect(container.querySelector('.waveform-pulse')).toBeNull()
    const noTempo = renderWave()
    expect(noTempo.container.querySelector('.waveform-pulse')).toBeNull()
  })
})
