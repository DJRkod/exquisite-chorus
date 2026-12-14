// A recording's waveform, drawn from its saved loudness outline: mirrored
// bars, glowing orange-to-pink up to the playhead and dim after it, with a
// dotted centre line where it is silent. It is a slider: a click, a tap or
// the keyboard asks the parent to move playback, and the parent's next
// position moves the playhead. It never plays audio itself.
// While the player holds it, the played bars also glow on the beat (a softer
// copy under them follows --beat, see beatTargets.ts), and a lane whose part
// comes in late flares as playback reaches that moment.
import { decodeOutline } from '@exquisite-chorus/shared/outline'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type RefObject,
} from 'react'
import { beatTarget } from '../motion/beatTargets.ts'
import { prefersReducedMotion } from '../motion/reducedMotion.ts'
import { replayAnimation } from '../motion/replayAnimation.ts'
import { formatDuration } from '../projects/format.ts'
import { barHeights, clamp, playheadX, quietUntilMs, seekTime } from './waveform.ts'
import './waveform.css'

interface Props {
  /** The recording's encoded outline; without a valid one the lane is drawn plain. */
  outline: string | null | undefined
  durationMs: number | null | undefined
  positionMs: number
  /** The recording's name, which screen readers hear as the slider's name. */
  name: string
  /** Asks to move playback to this time, in ms. */
  onSeek: (ms: number) => void
  /** Show "quiet until m:ss" when the first sound comes a few seconds in. On by default. */
  showQuietLabel?: boolean
  /** A shorter lane, for the player bar and version cards. */
  compact?: boolean
  /** Whether what this draws is playing now, so the lane can flare when its part comes in. */
  playing?: boolean
  /** Only a picture, as on the welcome page: no slider, and nothing to click or focus. */
  decorative?: boolean
}

/** The lane's height and its tallest bar, in px, regular and compact. */
const SIZES = { regular: { lane: 56, maxBar: 48 }, compact: { lane: 36, maxBar: 28 } }
const BAR_W = 2.4
/** Used until the lane is measured, and where it can't be. */
const FALLBACK_WIDTH = 640
/** How far an arrow key moves, in ms. */
const KEY_STEP_MS = 5_000

/** The glow's blur and opacity: SVG filter attributes cannot read CSS variables. */
const GLOW = { dark: { blur: 3, alpha: 0.75 }, light: { blur: 2.5, alpha: 0.5 } }

/** The beat glow's blur, wider than the steady glow so the pulse reads as light, not a flash. */
const PULSE_BLUR = 6

/** A step forward longer than this is a seek, not playback reaching a moment. */
const FLARE_MAX_STEP_MS = 1_500

const DARK = '(prefers-color-scheme: dark)'

function usePrefersDark(): boolean {
  const query = () => globalThis.matchMedia?.(DARK).matches ?? false
  const [dark, setDark] = useState(query)
  useEffect(() => {
    const mq = globalThis.matchMedia?.(DARK)
    if (!mq) return
    const onChange = () => setDark(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return dark
}

/** The element's width, following resizes. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(FALLBACK_WIDTH)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = (w: number) => {
      if (w > 0) setWidth(w)
    }
    measure(el.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return width
}

export default function Waveform({
  outline,
  durationMs,
  positionMs,
  name,
  onSeek,
  showQuietLabel = true,
  compact = false,
  playing = false,
  decorative = false,
}: Props) {
  const { lane: laneH, maxBar: maxBarH } = SIZES[compact ? 'compact' : 'regular']
  const lane = useRef<HTMLDivElement>(null)
  // The lane follows the music too, for the beat glow.
  const laneRef = useCallback((el: HTMLDivElement | null) => {
    lane.current = el
    return beatTarget(el)
  }, [])
  const width = useWidth(lane)
  const glow = GLOW[usePrefersDark() ? 'dark' : 'light']
  const uid = useId().replace(/[^A-Za-z0-9]/g, '')
  const gradientId = `wavegrad${uid}`
  const filterId = `waveglow${uid}`
  const pulseId = `wavepulse${uid}`
  const playedId = `waveplayed${uid}`

  const duration = durationMs && durationMs > 0 ? durationMs : null
  const position = duration ? clamp(positionMs, 0, duration) : 0
  // The playhead moves many times a second during playback; the outline and bars change only with the recording or width.
  const levels = useMemo(() => decodeOutline(outline), [outline])
  const quietUntil = showQuietLabel && levels ? quietUntilMs(levels, duration) : null
  const x = playheadX(position, duration, width)
  const bars = useMemo(() => (levels ? barHeights(levels, width, maxBarH) : []), [levels, width, maxBarH])
  const pitch = width / Math.max(1, bars.length)
  const mid = laneH / 2

  // Playback reaching the moment the part comes in, not a seek past it.
  const lastPosition = useRef(position)
  useEffect(() => {
    const before = lastPosition.current
    lastPosition.current = position
    const el = lane.current
    if (!playing || quietUntil === null || !el || prefersReducedMotion()) return
    if (before < quietUntil && position >= quietUntil && position - before < FLARE_MAX_STEP_MS) replayAnimation(el, 'waveform-flare')
  }, [position, playing, quietUntil])

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (!duration) return
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width <= 0) return
    onSeek(seekTime((event.clientX - box.left) / box.width, duration))
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const target: Record<string, number> = {
      ArrowLeft: position - KEY_STEP_MS,
      ArrowDown: position - KEY_STEP_MS,
      ArrowRight: position + KEY_STEP_MS,
      ArrowUp: position + KEY_STEP_MS,
      Home: 0,
      End: duration ?? 0,
    }
    if (!Object.hasOwn(target, event.key)) return
    event.preventDefault()
    if (duration) onSeek(clamp(target[event.key], 0, duration))
  }

  const slider = {
    role: 'slider',
    tabIndex: 0,
    'aria-label': name,
    'aria-valuemin': 0,
    'aria-valuemax': duration ? Math.round(duration / 1000) : 0,
    'aria-valuenow': Math.round(position / 1000),
    'aria-valuetext': duration ? `${formatDuration(position)} of ${formatDuration(duration)}` : undefined,
    'aria-disabled': duration ? undefined : true,
    onClick: handleClick,
    onKeyDown: handleKey,
  }

  const played: ReactElement[] = []
  const unplayed: ReactElement[] = []
  bars.forEach((h, i) => {
    if (h === 0) return
    const left = i * pitch + (pitch - BAR_W) / 2
    const bar = <rect key={i} x={left} y={mid - h / 2} width={BAR_W} height={h} rx={BAR_W / 2} />
    ;(left + BAR_W / 2 < x ? played : unplayed).push(bar)
  })

  return (
    <div className={compact ? 'waveform waveform-compact' : 'waveform'}>
      {quietUntil !== null && (
        <div className="waveform-label">
          <span className="waveform-quiet">quiet until {formatDuration(quietUntil)}</span>
        </div>
      )}
      <div ref={laneRef} className="waveform-lane" {...(decorative ? {} : slider)}>
        <svg viewBox={`0 0 ${width} ${laneH}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={Math.max(x, 1)} y2={0}>
              <stop className="waveform-from" offset={0} />
              <stop className="waveform-to" offset={1} />
            </linearGradient>
            <filter id={filterId} x="-5%" y="-40%" width="110%" height="180%">
              <feGaussianBlur stdDeviation={glow.blur} result="blur" />
              <feComponentTransfer in="blur" result="glow">
                <feFuncA type="linear" slope={glow.alpha} />
              </feComponentTransfer>
              <feMerge>
                <feMergeNode in="glow" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id={pulseId} x="-5%" y="-60%" width="110%" height="220%">
              <feGaussianBlur stdDeviation={PULSE_BLUR} />
            </filter>
          </defs>
          <line className="waveform-silence" x1={0} y1={mid} x2={width} y2={mid} strokeDasharray="2 3" />
          {levels ? (
            <>
              <g className="waveform-unplayed">{unplayed}</g>
              {played.length > 0 && <use className="waveform-pulse" href={`#${playedId}`} filter={`url(#${pulseId})`} />}
              <g id={playedId} className="waveform-played" fill={`url(#${gradientId})`} filter={`url(#${filterId})`}>
                {played}
              </g>
            </>
          ) : (
            x > 0 && (
              <line
                className="waveform-played-line"
                x1={0}
                y1={mid}
                x2={x}
                y2={mid}
                stroke={`url(#${gradientId})`}
                strokeWidth={2}
                strokeLinecap="round"
              />
            )
          )}
          <line
            className="waveform-playhead"
            x1={x}
            y1={2}
            x2={x}
            y2={laneH - 2}
            strokeWidth={2}
            strokeLinecap="round"
            filter={`url(#${filterId})`}
          />
        </svg>
      </div>
    </div>
  )
}
