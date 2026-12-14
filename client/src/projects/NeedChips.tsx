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

/**
 * Needs as chips, the ones you play highlighted. An Other entry shows one chip
 * per description, since each one is its own open slot.
 */
export default function NeedChips({ needs, needNotes, played = [], ...label }: Props) {
  const slots = needs.flatMap((need): { need: Skill; note: string | null; key: string }[] => {
    const notes = needNotes?.[need] ?? []
    return notes.length ? notes.map((note, index) => ({ need, note, key: `${need}-${index}` })) : [{ need, note: null, key: need }]
  })
  return (
    <ul className="chips" {...label}>
      {slots.map(({ need, note, key }) => {
        const hit = played.includes(need)
        return (
          <li key={key} className={hit ? 'chip static need hit' : 'chip static need'}>
            {hit && <span aria-hidden="true">✓</span>}
            <SkillIcon skill={need} />
            <span className="chip-text">
              {withNote(need, note)}
              {/* The highlight is visual; screen readers hear it as words. */}
              {hit && <span className="visually-hidden"> (you play this)</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
