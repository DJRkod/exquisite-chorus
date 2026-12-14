// Makes the page follow what plays. While the player plays, every animation
// frame reads its position and writes the beat and loudness as CSS variables
// onto the elements that follow the music (beatTargets.ts). Reading the
// position each frame keeps the pulse on the beat after a seek and on a slow
// device, as nothing adds up between frames. It also draws the faint wash
// behind the page that brightens with the loudness. Nothing runs when the
// system asks for reduced motion.
import { decodeOutline } from '@exquisite-chorus/shared/outline'
import { useEffect, useMemo, useRef } from 'react'
import { usePlayer } from '../player/usePlayer.ts'
import { DEFAULT_LEVEL, gainOf } from '../recordings/mixer.ts'
import { beatAt, loudnessAt, type LoudPart } from './beat.ts'
import { AT_REST, beatTarget, setBeatVars } from './beatTargets.ts'
import { prefersReducedMotion } from './reducedMotion.ts'

/** How far the shown loudness moves towards the real one each frame, so an outline step never jumps. */
const EASE = 0.2

/** The wash is a little fainter than the bar's edge. */
const WASH_SHARE = 0.8

export default function MusicMotion() {
  const { state, engine } = usePlayer()
  const playing = state?.phase === 'playing'
  const bpm = state?.details.bpm ?? null
  const parts = useMemo<LoudPart[]>(() => {
    if (!state) return []
    return state.parts.map((part, i) => {
      const level = state.kind === 'mix' ? (state.levels[state.trackIds[i]] ?? DEFAULT_LEVEL) : DEFAULT_LEVEL
      return { levels: decodeOutline(part.outline), durationMs: part.durationMs, gain: gainOf(level) }
    })
  }, [state])
  // The loudness shown, kept across restarts of the loop (a level change restarts it).
  const shownLoud = useRef(0)

  useEffect(() => {
    if (!playing || prefersReducedMotion()) return
    let frame = 0
    const tick = () => {
      const at = engine.position()
      const { pulse, logo } = beatAt(at, bpm)
      shownLoud.current += (loudnessAt(parts, at) - shownLoud.current) * EASE
      const loud = shownLoud.current
      setBeatVars({ beat: pulse, logoBeat: logo, loud, wash: loud * WASH_SHARE })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      setBeatVars(AT_REST)
    }
  }, [playing, bpm, parts, engine])

  useEffect(() => {
    if (!playing) shownLoud.current = 0
  }, [playing])

  return <div ref={beatTarget} className="music-wash" aria-hidden="true" />
}
