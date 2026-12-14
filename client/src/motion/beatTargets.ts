// The elements that follow the music: the logo dot, the player bar, the page
// wash and the waveforms the player holds. The music driver writes its CSS
// variables onto these few elements each frame, rather than onto <html>,
// which would restyle the whole page sixty times a second.

/** The variables the driver writes, each 0 at rest. */
export interface BeatVars {
  /** The played waveform's extra glow on the beat. */
  beat: number
  /** What the logo dot's scale adds to 1. */
  logoBeat: number
  /** The player bar edge's and the page wash's brightness with the loudness. */
  loud: number
}

export const AT_REST: BeatVars = { beat: 0, logoBeat: 0, loud: 0 }

const targets = new Set<HTMLElement>()
let current: BeatVars = AT_REST

function write(el: HTMLElement, vars: BeatVars) {
  el.style.setProperty('--beat', vars.beat.toFixed(3))
  el.style.setProperty('--logo-beat', vars.logoBeat.toFixed(3))
  el.style.setProperty('--loud', vars.loud.toFixed(3))
}

const same = (a: BeatVars, b: BeatVars) =>
  a.beat.toFixed(3) === b.beat.toFixed(3) && a.logoBeat.toFixed(3) === b.logoBeat.toFixed(3) && a.loud.toFixed(3) === b.loud.toFixed(3)

/** A ref callback that makes an element follow the music while it is mounted. */
export function beatTarget(el: HTMLElement | null): (() => void) | undefined {
  if (!el) return undefined
  targets.add(el)
  write(el, current)
  return () => {
    targets.delete(el)
  }
}

/** Writes the variables onto every element that follows the music. */
export function setBeatVars(vars: BeatVars): void {
  if (same(vars, current)) return
  current = vars
  for (const el of targets) write(el, vars)
}
