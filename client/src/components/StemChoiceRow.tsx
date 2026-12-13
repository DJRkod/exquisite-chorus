// One stem the base version plays, on a page that builds a new version on it:
// its credit, and whether the new version keeps it, leaves it out, or
// replaces it with an edited copy that keeps the original player's credit.
// An edit asks for the file and what was done to it.
import type { Skill, StemDto } from '@exquisite-chorus/shared'
import { useId } from 'react'
import { stemCredit } from '../projects/stems.ts'
import type { PickedAudio } from '../recordings/upload.ts'
import StudioFilePicker from './StudioFilePicker.tsx'
import './stems.css'

export type StemAction = 'keep' | 'leaveOut' | 'replace'

/** Shown on a stem set to be replaced until its edited file is picked. */
export const EDIT_NEEDS_FILE = 'Choose your edited copy of this stem.'

const ACTIONS: { action: StemAction; label: string }[] = [
  { action: 'keep', label: 'Keep' },
  { action: 'leaveOut', label: 'Leave out' },
  { action: 'replace', label: 'Replace with an edit' },
]

interface Props {
  stem: StemDto
  action: StemAction
  onAction: (action: StemAction) => void
  /** The edited copy, when the stem is replaced and a file is picked. */
  edit: PickedAudio | null
  onEdit: (edit: PickedAudio | null) => void
  /** What the edit did, e.g. ['Mixing']. */
  tags: readonly Skill[]
  onTags: (tags: Skill[]) => void
  /** Locks every choice, e.g. while the version is sent. */
  disabled?: boolean
}

export default function StemChoiceRow({ stem, action, onAction, edit, onEdit, tags, onTags, disabled }: Props) {
  const id = useId()
  return (
    // The legend names the row by its part and player, e.g. "Bass — Kai".
    <fieldset className="stem-row" disabled={disabled}>
      <legend className="stem-credit">{stemCredit(stem)}</legend>
      <div className="stem-actions">
        {ACTIONS.map((choice) => (
          <label key={choice.action} className="stem-action">
            <input
              type="radio"
              name={`${id}-action`}
              checked={action === choice.action}
              onChange={() => onAction(choice.action)}
            />
            {choice.label}
          </label>
        ))}
      </div>
      {action === 'replace' && (
        <StudioFilePicker
          id={`${id}-edit`}
          pickLabel="Choose the edited file"
          emptyHint={EDIT_NEEDS_FILE}
          tagsLegend="What did you do?"
          file={edit}
          onFile={onEdit}
          tags={tags}
          onTags={onTags}
          disabled={disabled}
        />
      )}
    </fieldset>
  )
}
