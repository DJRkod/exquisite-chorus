import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import type { AriaAttributes } from 'react'
import { SkillIcon } from '../components/Icon.tsx'
import { withNote } from './format.ts'

type Props = Pick<AriaAttributes, 'aria-label' | 'aria-labelledby'> & {
  needs: readonly Skill[]
  needNotes?: SkillNotes
}

/** Needs as chips, each Other entry with its description. */
export default function NeedChips({ needs, needNotes, ...label }: Props) {
  return (
    <ul className="chips" {...label}>
      {needs.map((need) => (
        <li key={need} className="chip static need">
          <SkillIcon skill={need} />
          {withNote(need, needNotes?.[need])}
        </li>
      ))}
    </ul>
  )
}
