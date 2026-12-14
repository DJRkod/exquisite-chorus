// Checkboxes for the shared skill vocabulary, in the vocabulary's display
// groups. Used for "What do you play?" at sign-up
// and "What does it need?" when starting a project. When the caller collects
// descriptions, each ticked Other entry gets description boxes below its group,
// one per description (NoteList).
// A caller can offer only some of the skills, such as what a stem may play.
import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { OTHER_SKILLS, SKILL_CATEGORIES, SKILLS, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import type { ReactNode } from 'react'
import { replayAnimation } from '../motion/replayAnimation.ts'
import { SkillIcon } from './Icon.tsx'
import NoteList from './NoteList.tsx'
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
  /** Typed descriptions of ticked Other entries; omit both to collect none. */
  notes?: SkillNotes
  onNotesChange?: (notes: SkillNotes) => void
  /** Locks every choice and description, e.g. while a save is in flight. */
  disabled?: boolean
  /** The only skills to offer; groups with none of them are left out. Omit to offer every skill. */
  skills?: readonly Skill[]
}

const isOther = (skill: Skill) => OTHER_SKILLS.includes(skill)

export default function SkillPicker({ id, legend, hint, value, onChange, error, notes, onNotesChange, disabled, skills }: Props) {
  const chosen = new Set<Skill>(value)
  const offered = (category: keyof typeof SKILL_CATEGORIES) =>
    (SKILL_CATEGORIES[category] as readonly Skill[]).filter((skill) => !skills || skills.includes(skill))
  const categories = (Object.keys(SKILL_CATEGORIES) as (keyof typeof SKILL_CATEGORIES)[]).filter((c) => offered(c).length > 0)

  function toggle(skill: Skill) {
    const next = new Set(chosen)
    if (next.has(skill)) next.delete(skill)
    else next.add(skill)
    // Keep picker order so the request body is stable.
    onChange(SKILLS.filter((s) => next.has(s)))
    // An unticked entry loses its description, so a re-tick starts empty.
    if (!next.has(skill) && notes && skill in notes) {
      const { [skill]: _dropped, ...rest } = notes
      onNotesChange?.(rest)
    }
  }

  function describe(skill: Skill, list: string[]) {
    const { [skill]: _old, ...rest } = notes ?? {}
    onNotesChange?.(list.length ? { ...rest, [skill]: list } : rest)
  }

  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ')

  return (
    <fieldset className="skill-picker" disabled={disabled} aria-describedby={describedBy || undefined} aria-invalid={error ? true : undefined}>
      <legend>{legend}</legend>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {categories.map((category, index) => (
        // Group names like "Guitar & bass" contain spaces, which aria-labelledby
        // would read as several ids, so the heading id uses the group's position.
        <div key={category} className="skill-group" role="group" aria-labelledby={`${id}-group-${index}`}>
          <p id={`${id}-group-${index}`} className="label skill-group-name">
            {category}
          </p>
          <div className="skill-choices tiles">
            {offered(category).map((skill) => (
              <label key={skill} className="skill-choice skill-tile">
                <input
                  type="checkbox"
                  checked={chosen.has(skill)}
                  onChange={(event) => {
                    toggle(skill)
                    // A tile pops as it is ticked.
                    const tile = event.currentTarget.parentElement
                    if (event.currentTarget.checked && tile) replayAnimation(tile, 'pop')
                  }}
                />
                <SkillIcon skill={skill} />
                <span className="skill-name">{skillLabel(skill)}</span>
              </label>
            ))}
          </div>
          {onNotesChange &&
            offered(category)
              .filter((skill) => isOther(skill) && chosen.has(skill))
              .map((skill) => (
                <NoteList
                  key={skill}
                  id={`${id}-note-${SKILLS.indexOf(skill)}`}
                  entry={skillLabel(skill)}
                  value={notes?.[skill] ?? []}
                  onChange={(list) => describe(skill, list)}
                />
              ))}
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
