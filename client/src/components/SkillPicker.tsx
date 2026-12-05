// Checkboxes for the shared skill vocabulary, in the vocabulary's display
// groups (Voice, Guitar & bass, ... Studio). Used for "What do you play?" at sign-up
// and "What does it need?" when starting a project.
import type { Skill } from '@exquisite-chorus/shared'
import { SKILL_CATEGORIES, SKILLS } from '@exquisite-chorus/shared/vocabulary'
import type { ReactNode } from 'react'
import { SkillIcon } from './Icon.tsx'
import './skillPicker.css'

interface Props {
  /** Prefix for element ids; must be unique on the page. */
  id: string
  legend: ReactNode
  hint?: ReactNode
  value: readonly Skill[]
  onChange: (skills: Skill[]) => void
  /** Shown under the choices and announced to screen readers. */
  error?: string | null
}

export default function SkillPicker({ id, legend, hint, value, onChange, error }: Props) {
  const chosen = new Set<Skill>(value)

  function toggle(skill: Skill) {
    const next = new Set(chosen)
    if (next.has(skill)) next.delete(skill)
    else next.add(skill)
    // Keep picker order so the request body is stable.
    onChange(SKILLS.filter((s) => next.has(s)))
  }

  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ')

  return (
    <fieldset className="skill-picker" aria-describedby={describedBy || undefined} aria-invalid={error ? true : undefined}>
      <legend>{legend}</legend>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {(Object.keys(SKILL_CATEGORIES) as (keyof typeof SKILL_CATEGORIES)[]).map((category, index) => (
        // Group names like "Guitar & bass" contain spaces, which aria-labelledby
        // would read as several ids, so the heading id uses the group's position.
        <div key={category} className="skill-group" role="group" aria-labelledby={`${id}-group-${index}`}>
          <p id={`${id}-group-${index}`} className="label skill-group-name">
            {category}
          </p>
          <div className="skill-choices">
            {SKILL_CATEGORIES[category].map((skill) => (
              <label key={skill} className="skill-choice">
                <input type="checkbox" checked={chosen.has(skill)} onChange={() => toggle(skill)} />
                <SkillIcon skill={skill} />
                {skill}
              </label>
            ))}
          </div>
        </div>
      ))}
      {error && (
        <p id={`${id}-error`} className="form-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}
