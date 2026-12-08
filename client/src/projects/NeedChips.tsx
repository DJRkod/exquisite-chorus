import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import type { AriaAttributes } from 'react'
import { SkillIcon } from '../components/Icon.tsx'
import { withNote } from './format.ts'

type Props = Pick<AriaAttributes, 'aria-label' | 'aria-labelledby'> & {
  needs: readonly Skill[]
  needNotes?: SkillNotes
  /** Needs the viewer plays (already widened by matchingSkills); these are highlighted. */
  played?: readonly Skill[]
}

/** Needs as chips, each Other entry with its description, the ones you play highlighted. */
export default function NeedChips({ needs, needNotes, played = [], ...label }: Props) {
  return (
    <ul className="chips" {...label}>
      {needs.map((need) => {
        const hit = played.includes(need)
        return (
          <li key={need} className={hit ? 'chip static need hit' : 'chip static need'}>
            {hit && <span aria-hidden="true">✓</span>}
            <SkillIcon skill={need} />
            <span className="chip-text">
              {withNote(need, needNotes?.[need])}
              {/* The highlight is visual; screen readers hear it as words. */}
              {hit && <span className="visually-hidden"> (you play this)</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
