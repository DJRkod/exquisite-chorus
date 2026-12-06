// The three optional sliders saying how a track was made: post-processing,
// effects and AI. New Project and Contribute both use this one component and
// keep the answers in their own state. Each slider's far-left stop is "Not
// stated", so an untouched slider claims nothing and moving back there clears
// the answer.
import type { ContributionLevels, LevelField } from '@exquisite-chorus/shared'
import { LEVEL_FIELDS, LEVEL_SCALES } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef } from 'react'
import { LEVEL_LABELS, levelText } from './levels.ts'
import './levelSliders.css'

/** Asked, word for word, before AI is set to Full. */
export const FULL_AI_WARNING =
  'Exquisite Chorus allows all kinds of music on our site, but we are primarily meant to put musicians in contact with other musicians. Fully AI contributions are generally discouraged. Are you sure you want to continue?'

const HELP: Partial<Record<LevelField, string>> = {
  postProcessing: 'Digital noise reduction, pitch and time correction, and similar methods.',
  effects: 'Delay, distortion, chorus and other traditional effects.',
}

interface Props {
  /** Prefix for element ids; must be unique on the page. */
  id: string
  value: ContributionLevels
  onChange: (levels: ContributionLevels) => void
  disabled?: boolean
}

export default function LevelSliders({ id, value, onChange, disabled }: Props) {
  // A mouse drag that reaches Full can keep sending Full while the button is
  // held, even after the warning was declined. Ask once per drag: after a
  // decline, ignore Full until the pointer is released. A key press also ends
  // the drag, in case the release happened while the dialog was open and never
  // reached the page.
  const pointerHeld = useRef(false)
  const declinedThisDrag = useRef(false)
  function endDrag() {
    pointerHeld.current = false
    declinedThisDrag.current = false
  }

  useEffect(() => {
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
    return () => {
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
    }
  }, [])

  function choose(field: LevelField, position: number) {
    const level = position === 0 ? undefined : LEVEL_SCALES[field][position - 1]
    if (field === 'ai' && level === 'Full' && value.ai !== 'Full') {
      if (declinedThisDrag.current) return
      if (!window.confirm(FULL_AI_WARNING)) {
        declinedThisDrag.current = pointerHeld.current
        return
      }
    }
    const { [field]: _old, ...rest } = value
    onChange(level === undefined ? rest : { ...rest, [field]: level })
  }

  return (
    <fieldset className="level-sliders" disabled={disabled}>
      <legend>
        How was this track made? <span className="ls-optional">(optional)</span>
      </legend>
      {LEVEL_FIELDS.map((field) => {
        const steps: readonly string[] = LEVEL_SCALES[field]
        const level = value[field]
        const text = levelText(level)
        const sliderId = `${id}-${field}`
        const help = HELP[field]
        return (
          <div key={field} className="level-slider">
            <div className="ls-head">
              <label htmlFor={sliderId}>{LEVEL_LABELS[field]}</label>
              <span className={level ? 'ls-value' : 'ls-value ls-unset'}>{text}</span>
            </div>
            <input
              id={sliderId}
              type="range"
              min={0}
              max={steps.length}
              step={1}
              value={level ? steps.indexOf(level) + 1 : 0}
              aria-valuetext={text}
              aria-describedby={help ? `${sliderId}-help` : undefined}
              onPointerDown={() => {
                pointerHeld.current = true
                declinedThisDrag.current = false
              }}
              onKeyDown={endDrag}
              onChange={(event) => choose(field, Number(event.target.value))}
            />
            {help && (
              <p id={`${sliderId}-help`} className="hint">
                {help}
              </p>
            )}
          </div>
        )
      })}
    </fieldset>
  )
}
