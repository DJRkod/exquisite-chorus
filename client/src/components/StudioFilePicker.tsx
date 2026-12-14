// One audio file tagged with the studio work it shows: an edited copy of a
// stem, or a finished mix. Picks the file, shows it with its length, then asks
// which of Production, Mixing and Mastering it shows; a picked file needs at
// least one, and says so until one is picked. The page uploads the file.
import type { Skill } from '@exquisite-chorus/shared'
import { EDIT_NEEDS_TAG } from '@exquisite-chorus/shared/messages'
import { STUDIO_WORK } from '@exquisite-chorus/shared/stems'
import { fileLine } from '../projects/stems.ts'
import { pickedName, type PickedAudio } from '../recordings/upload.ts'
import AudioPicker from './AudioPicker.tsx'
import SkillPicker from './SkillPicker.tsx'
import './stems.css'

interface Props {
  /** Prefix for element ids; must be unique on the page. */
  id: string
  /** What the drop area says, e.g. "Choose a finished mix". */
  pickLabel: string
  /** Shown while no file is picked, e.g. to say the file is still needed. */
  emptyHint?: string
  /** Names the studio work question, e.g. "What did you do?". */
  tagsLegend: string
  file: PickedAudio | null
  onFile: (file: PickedAudio | null) => void
  tags: readonly Skill[]
  onTags: (tags: Skill[]) => void
  /** Locks the file and the tags, e.g. while it uploads. */
  disabled?: boolean
}

export default function StudioFilePicker({ id, pickLabel, emptyHint, tagsLegend, file, onFile, tags, onTags, disabled }: Props) {
  return (
    <div className="studio-file">
      {file ? (
        <>
          <div className="attachment-item">
            <span className="attachment-name">{fileLine(file)}</span>
            <button type="button" className="btn" disabled={disabled} aria-label={`Remove ${pickedName(file)}`} onClick={() => onFile(null)}>
              Remove
            </button>
          </div>
          <SkillPicker
            id={`${id}-tags`}
            legend={tagsLegend}
            skills={STUDIO_WORK}
            value={tags}
            onChange={onTags}
            error={tags.length === 0 ? EDIT_NEEDS_TAG : null}
            disabled={disabled}
          />
        </>
      ) : (
        <>
          <AudioPicker id={`${id}-file`} label={pickLabel} disabled={disabled} onPick={([picked]) => onFile(picked)} />
          {emptyHint && <p className="hint">{emptyHint}</p>}
        </>
      )}
    </div>
  )
}
