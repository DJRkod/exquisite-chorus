// Edit stems on a version's card, for its author: relabel or rename each stem
// the version uploaded, replace one with one or more separate stem files, and
// add stems. Stems it kept from earlier versions belong to those versions and
// are listed without controls. Only this version changes; versions built on it
// keep playing what they played. Files upload through the same resumable loop
// as a send (replacements, then new stems); the page then saves the edit. The
// page keys this by version, so picked files never outlive their version.
import type { EditStemsRequest, Skill, StemDto, StemEditChoice } from '@exquisite-chorus/shared'
import { REPLACE_NEEDS_FILE, STEM_NEEDS_PART } from '@exquisite-chorus/shared/messages'
import { isOwnStem } from '@exquisite-chorus/shared/stems'
import { limitText, visibleText } from '@exquisite-chorus/shared/text'
import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../auth/errorMessage.ts'
import LengthWarning from '../components/LengthWarning.tsx'
import SkillPicker from '../components/SkillPicker.tsx'
import StemsPicker, { STEM_NAME_MAX } from '../components/StemsPicker.tsx'
import SavedRecordingsProvider from '../recordings/SavedRecordingsProvider.tsx'
import { savedIds } from '../recordings/savedRecordings.ts'
import type { PickedStem } from '../recordings/upload.ts'
import { uploadLists, useAttachmentUploads } from '../recordings/useAttachmentUploads.ts'
import { lengthNotes, looksLikeMix, newStemLabel, newStemRequest, SEPARATE_STEMS_HINT, STEM_PARTS, stemCredit, uploadingText } from './stems.ts'
import '../components/stems.css'

interface Props {
  version: number
  stems: readonly StemDto[]
  /** Saves the edit once its files are uploaded; resolves once stored, throws to keep the form open. */
  onSave: (input: EditStemsRequest) => Promise<void>
}

/** A picked file that replaces one of the version's stems. */
type Replacement = PickedStem & { replaces: string }

/** What the author has done to one of the version's own stems. */
interface Draft {
  labels: Skill[]
  name: string
  replace: boolean
}

type Phase = { step: 'idle' } | { step: 'uploading'; text: string } | { step: 'saving' }

const draftOf = (stem: StemDto): Draft => ({ labels: [...stem.labels], name: stem.name ?? '', replace: false })

export default function StemsEditor({ version, stems, onSave }: Props) {
  const v = `v${version}`
  const own = stems.filter((stem) => isOwnStem(stem, version))
  const kept = stems.filter((stem) => !isOwnStem(stem, version))
  const [editing, setEditing] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const replacements = useAttachmentUploads<Replacement>()
  const added = useAttachmentUploads<PickedStem>()
  const [phase, setPhase] = useState<Phase>({ step: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const legend = useRef<HTMLLegendElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const mounted = useRef(true)
  // Set before the first await of a save, so a second click before `busy` re-renders can't send the edit twice.
  const saving = useRef(false)
  const busy = phase.step !== 'idle'

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Opening the form moves focus into it; closing it returns focus to the button that opened it.
  useEffect(() => {
    if (editing && !wasEditing.current) legend.current?.focus()
    if (!editing && wasEditing.current) openButton.current?.focus()
    wasEditing.current = editing
  }, [editing])

  const draft = (stem: StemDto) => drafts[stem.recordingId] ?? draftOf(stem)
  const replacing = (stem: StemDto) => replacements.files.filter((file) => file.replaces === stem.recordingId)

  function setDraft(stem: StemDto, change: Partial<Draft>) {
    setDrafts((cur) => ({ ...cur, [stem.recordingId]: { ...draft(stem), ...change } }))
  }

  /** Sets the files replacing one stem, keeping the replacements in the version's stem order. */
  function setReplacing(stem: StemDto, files: PickedStem[]) {
    replacements.change(
      own.flatMap((s) => (s.recordingId === stem.recordingId ? files.map((file) => ({ ...file, replaces: s.recordingId })) : replacing(s))),
    )
  }

  function setReplace(stem: StemDto, replace: boolean) {
    setDraft(stem, { replace })
    if (!replace) setReplacing(stem, [])
  }

  function close() {
    setEditing(false)
    setDrafts({})
    replacements.change([])
    added.change([])
    setError(null)
  }

  const changed =
    added.files.length > 0 ||
    own.some((stem) => {
      const d = draft(stem)
      return d.replace || d.labels.join() !== stem.labels.join() || visibleText(d.name) !== (stem.name ?? '')
    })

  function whatsMissing(): string | null {
    const picked = [...replacements.files, ...added.files]
    if (own.some((stem) => !draft(stem).replace && draft(stem).labels.length === 0) || picked.some((p) => p.labels.length === 0)) return STEM_NEEDS_PART
    if (own.some((stem) => draft(stem).replace && replacing(stem).length === 0)) return REPLACE_NEEDS_FILE
    return null
  }
  const missing = whatsMissing()

  // What the version will play, for the length check.
  const playing = stems.flatMap((stem) => {
    if (!draft(stem).replace || !isOwnStem(stem, version)) return [{ label: stemCredit(stem), durationMs: stem.durationMs }]
    return replacing(stem).map((file) => ({ label: newStemLabel(file), durationMs: file.durationMs }))
  })
  const mismatched = lengthNotes([...playing, ...added.files.map((file) => ({ label: newStemLabel(file), durationMs: file.durationMs }))])

  async function save() {
    if (!changed || missing || busy || saving.current) return
    saving.current = true
    try {
      await saveOnce()
    } finally {
      saving.current = false
    }
  }

  async function saveOnce() {
    setError(null)
    const ids = await uploadLists(
      [
        ['replacement', replacements],
        ['stem', added],
      ],
      {
        mounted,
        onProgress: (progress) => setPhase({ step: 'uploading', text: uploadingText({ ...progress, list: 'stem' }) }),
        onFailure: ({ message }) => {
          setPhase({ step: 'idle' })
          setError(message)
        },
      },
    )
    if (!ids) return
    let next = 0
    const choices = own.map((stem): StemEditChoice => {
      const d = draft(stem)
      if (d.replace) return { recordingId: stem.recordingId, action: 'replace', with: replacing(stem).map((file) => newStemRequest(file, ids.replacement[next++])) }
      const name = visibleText(d.name)
      return { recordingId: stem.recordingId, action: 'keep', labels: d.labels, ...(name ? { name } : {}) }
    })
    setPhase({ step: 'saving' })
    try {
      await onSave({ stems: choices, ...(added.files.length > 0 ? { newStems: added.files.map((file, i) => newStemRequest(file, ids.stem[i])) } : {}) })
      if (mounted.current) close()
    } catch (err) {
      // Keep the picked files and labels so the author can retry; confirmed uploads are not repeated.
      if (mounted.current) setError(`Couldn’t save the stems of ${v}. ${errorMessage(err)}`)
    } finally {
      if (mounted.current) setPhase({ step: 'idle' })
    }
  }

  if (!editing) {
    return (
      <div className="vc-row">
        <button ref={openButton} type="button" className="btn" onClick={() => setEditing(true)}>
          Edit stems
        </button>
      </div>
    )
  }

  return (
    <fieldset className="vc-finished-editor vc-stems-editor" disabled={busy}>
      <legend ref={legend} tabIndex={-1}>
        Edit the stems of {v}
      </legend>
      <p className="hint">Only {v} changes. Versions already built on it keep playing what they play now.</p>
      <SavedRecordingsProvider taken={savedIds([...replacements.files, ...added.files])}>
        {own.map((stem) => {
          const d = draft(stem)
          const id = `vc-stems-${version}-${stem.recordingId}`
          return (
            <fieldset key={stem.recordingId} className="stem-row">
              <legend className="stem-credit">{stemCredit(stem)}</legend>
              <div className="stem-actions">
                <label className="stem-action">
                  <input type="radio" name={`${id}-action`} checked={!d.replace} onChange={() => setReplace(stem, false)} />
                  Keep this file
                </label>
                <label className="stem-action">
                  <input type="radio" name={`${id}-action`} checked={d.replace} onChange={() => setReplace(stem, true)} />
                  Replace with separate stems
                </label>
              </div>
              {d.replace ? (
                <StemsPicker
                  id={`${id}-with`}
                  label="Stems that replace it"
                  stems={replacing(stem)}
                  onChange={(files) => setReplacing(stem, files)}
                  disabled={busy}
                />
              ) : (
                <>
                  <label className="stem-name" htmlFor={`${id}-name`}>
                    Name <span className="muted">(optional)</span>
                  </label>
                  <input
                    id={`${id}-name`}
                    type="text"
                    value={d.name}
                    onChange={(e) => setDraft(stem, { name: limitText(e.target.value, d.name, STEM_NAME_MAX) })}
                  />
                  <SkillPicker
                    id={`${id}-parts`}
                    legend="What does it play?"
                    skills={STEM_PARTS}
                    value={d.labels}
                    onChange={(labels) => setDraft(stem, { labels })}
                    error={d.labels.length === 0 ? STEM_NEEDS_PART : null}
                    disabled={busy}
                  />
                  {looksLikeMix(d) && <p className="hint">{SEPARATE_STEMS_HINT}</p>}
                </>
              )}
            </fieldset>
          )
        })}
        {kept.length > 0 && (
          <div className="vc-stems">
            <p className="label" id={`vc-stems-kept-${version}`}>
              Kept from earlier versions
            </p>
            <ul aria-labelledby={`vc-stems-kept-${version}`}>
              {kept.map((stem) => (
                <li key={stem.recordingId}>
                  {stemCredit(stem)} <span className="muted">(edit it on v{stem.addedIn})</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <StemsPicker id={`vc-stems-${version}-new`} label="Add stems" stems={added.files} onChange={(files) => added.change(files)} disabled={busy} />
      </SavedRecordingsProvider>
      <LengthWarning notes={mismatched} action="save" className="ct-notice" />
      <p role="status">
        {phase.step === 'uploading' && phase.text}
        {phase.step === 'saving' && 'Saving…'}
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="vc-row">
        <button
          type="button"
          className="btn primary"
          onClick={() => void save()}
          disabled={!changed || missing !== null || busy}
          aria-describedby={missing ? `vc-stems-${version}-missing` : undefined}
          aria-busy={busy || undefined}
        >
          Save stems
        </button>
        <button type="button" className="btn" onClick={close}>
          Cancel
        </button>
      </div>
      {missing && (
        <p className="hint" id={`vc-stems-${version}-missing`}>
          {missing}
        </p>
      )}
    </fieldset>
  )
}
