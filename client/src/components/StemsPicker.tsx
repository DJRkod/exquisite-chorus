// New stems for a version: pick audio files, then say what each one plays
// and, if you like, give it a name. Studio work (Production, Mixing,
// Mastering) describes work on other stems, so it is never offered as what a
// stem plays. A stem with no part says so on its row; the page keeps Send
// unavailable until every stem has one. A stem that plays several parts, or
// is named as a mix, gets a nudge toward separate stems but is never refused.
// The page uploads the stems.
import { STEM_NEEDS_PART } from '@exquisite-chorus/shared/messages'
import { MAX_UPLOAD_MB } from '@exquisite-chorus/shared/recordings'
import { limitText } from '@exquisite-chorus/shared/text'
import { useEffect, useRef, type ReactNode } from 'react'
import { fileLine, looksLikeMix, SEPARATE_STEMS_HINT, STEM_PARTS } from '../projects/stems.ts'
import { pickedName, type PickedStem } from '../recordings/upload.ts'
import AudioPicker from './AudioPicker.tsx'
import SkillPicker from './SkillPicker.tsx'
import './attachmentPicker.css'
import './stems.css'

/** Mirrors the server's stem name limit; the server still decides. */
export const STEM_NAME_MAX = 60

interface Props {
  /** Prefix for element ids; must be unique on the page. */
  id: string
  /** Names the field, e.g. "Add stems". */
  label: ReactNode
  stems: readonly PickedStem[]
  onChange: (stems: PickedStem[]) => void
  /** Locks picking, naming, labelling and removing, e.g. while the stems upload. */
  disabled?: boolean
}

export default function StemsPicker({ id, label, stems, onChange, disabled }: Props) {
  // Checking files is async, so new stems join the list as it is then, not as it was when picked.
  const current = useRef(stems)
  useEffect(() => {
    current.current = stems
  }, [stems])

  function update(index: number, change: Partial<Pick<PickedStem, 'labels' | 'name'>>) {
    onChange(stems.map((stem, i) => (i === index ? ({ ...stem, ...change } as PickedStem) : stem)))
  }

  return (
    <div className="stems-picker attachment-picker" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="attachment-picker-label">
        {label}
      </span>
      <AudioPicker
        id={`${id}-files`}
        label="Choose stem files"
        hint={`Audio files up to ${MAX_UPLOAD_MB} MB each`}
        multiple
        disabled={disabled}
        onPick={(picked) => onChange([...current.current, ...picked.map((p) => ({ ...p, labels: [] }))])}
      />
      {stems.length > 0 && (
        <ul className="attachment-list">
          {stems.map((stem, index) => (
            // Two picked files may share a name, so the position keys them.
            <li key={index} className="attachment-item stem-item">
              <div className="stem-item-head">
                <span className="attachment-name">{fileLine(stem)}</span>
                <button
                  type="button"
                  className="btn"
                  disabled={disabled}
                  aria-label={`Remove ${pickedName(stem)}`}
                  onClick={() => onChange(stems.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </div>
              <label className="stem-name" htmlFor={`${id}-name-${index}`}>
                Name for {pickedName(stem)} <span className="muted">(optional)</span>
              </label>
              <input
                id={`${id}-name-${index}`}
                type="text"
                placeholder="e.g. Shaker"
                value={stem.name ?? ''}
                disabled={disabled}
                onChange={(e) => update(index, { name: limitText(e.target.value, stem.name ?? '', STEM_NAME_MAX) })}
              />
              <SkillPicker
                id={`${id}-parts-${index}`}
                legend={`What does ${pickedName(stem)} play?`}
                skills={STEM_PARTS}
                value={stem.labels}
                onChange={(labels) => update(index, { labels })}
                error={stem.labels.length === 0 ? STEM_NEEDS_PART : null}
                disabled={disabled}
              />
              {looksLikeMix(stem) && <p className="hint">{SEPARATE_STEMS_HINT}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
