// A version's finished mix on its card, and, for the version's author, the
// controls to attach one, replace it or remove it. The file uploads through
// the same resumable loop as a send's files; the page then attaches it. The
// page keys this by version, so a picked file never outlives its version.
// While the form is open it offers the author's saved recordings too.
import type { FinishedMixDto, FinishedMixRequest, Skill } from '@exquisite-chorus/shared'
import { skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../auth/errorMessage.ts'
import StudioFilePicker from '../components/StudioFilePicker.tsx'
import SavedRecordingsProvider from '../recordings/SavedRecordingsProvider.tsx'
import { savedIds } from '../recordings/savedRecordings.ts'
import type { PickedAudio } from '../recordings/upload.ts'
import { useAttachmentUploads } from '../recordings/useAttachmentUploads.ts'
import FileDownload from './FileDownload.tsx'
import { finishedMixFileName } from './stems.ts'

interface Props {
  version: number
  finishedMix: FinishedMixDto | null
  /** Fetches a recording's URL; when present, the finished mix gets its own Download. */
  recordingUrl?: (recordingId: string) => Promise<string>
  /** Present only for the version's author; attaches the uploaded file and resolves once stored. */
  onSave?: (input: FinishedMixRequest) => Promise<void>
  /** Present only for the version's author; resolves once removed. */
  onRemove?: () => Promise<void>
}

type Phase = { step: 'idle' } | { step: 'uploading'; percent: number } | { step: 'saving' } | { step: 'removing' }

export default function FinishedMixEditor({ version, finishedMix, recordingUrl, onSave, onRemove }: Props) {
  const v = `v${version}`
  const upload = useAttachmentUploads<PickedAudio>()
  const [editing, setEditing] = useState(false)
  const [tags, setTags] = useState<Skill[]>([])
  const [phase, setPhase] = useState<Phase>({ step: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const legend = useRef<HTMLLegendElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const busy = phase.step !== 'idle'
  const file = upload.files[0] ?? null

  // Opening the form moves focus into it; closing it returns focus to the button that opened it.
  useEffect(() => {
    if (editing && !wasEditing.current) legend.current?.focus()
    if (!editing && wasEditing.current) openButton.current?.focus()
    wasEditing.current = editing
  }, [editing])

  function close() {
    setEditing(false)
    upload.change([])
    setTags([])
    setError(null)
  }

  async function save() {
    if (!onSave || !file || tags.length === 0) return
    setError(null)
    setPhase({ step: 'uploading', percent: 0 })
    const result = await upload.upload(upload.files, ({ percent }) => setPhase({ step: 'uploading', percent }))
    if ('message' in result) {
      setPhase({ step: 'idle' })
      setError(result.message)
      return
    }
    setPhase({ step: 'saving' })
    try {
      await onSave({ recordingId: result.ids[0], tags })
      close()
    } catch (err) {
      // Keep the file and tags so the author can retry; the upload is not repeated.
      setError(`Couldn’t save the finished mix of ${v}. ${errorMessage(err)}`)
    } finally {
      setPhase({ step: 'idle' })
    }
  }

  async function remove() {
    if (!onRemove) return
    if (!window.confirm(`Remove ${v}’s finished mix? ${v} will play its stems instead.`)) return
    setError(null)
    setPhase({ step: 'removing' })
    try {
      await onRemove()
    } catch (err) {
      setError(`Couldn’t remove the finished mix of ${v}. ${errorMessage(err)}`)
    } finally {
      setPhase({ step: 'idle' })
    }
  }

  const saveText =
    phase.step === 'uploading' ? `Uploading the finished mix… ${phase.percent}%` : phase.step === 'saving' ? 'Saving…' : 'Save finished mix'

  return (
    <div className="vc-finished">
      {finishedMix && (
        <p className="vc-finished-line vc-file-row">
          <span className="vc-file-row-text">Finished mix: {finishedMix.tags.map(skillLabel).join(', ')}</span>
          {recordingUrl && (
            <>
              {' '}
              <FileDownload recordingId={finishedMix.recordingId} fileName={finishedMixFileName(finishedMix)} recordingUrl={recordingUrl} />
            </>
          )}
        </p>
      )}
      {onSave && !editing && (
        <div className="vc-row">
          <button ref={openButton} type="button" className="btn" disabled={busy} onClick={() => setEditing(true)}>
            {finishedMix ? 'Replace finished mix' : 'Add a finished mix'}
          </button>
          {finishedMix && onRemove && (
            <button type="button" className="btn" onClick={busy ? undefined : () => void remove()} aria-disabled={busy || undefined} aria-busy={phase.step === 'removing' || undefined}>
              {phase.step === 'removing' ? 'Removing…' : 'Remove finished mix'}
            </button>
          )}
        </div>
      )}
      {onSave && editing && (
        <fieldset className="vc-finished-editor">
          <legend ref={legend} tabIndex={-1}>
            Finished mix for {v}
          </legend>
          <SavedRecordingsProvider taken={savedIds(upload.files)}>
            <StudioFilePicker
              id={`vc-finished-${version}`}
              pickLabel="Choose a finished mix"
              emptyHint={`It plays first when someone plays ${v}; they can still switch to the stems.`}
              tagsLegend="What does it show?"
              file={file}
              onFile={(picked) => upload.change(picked ? [picked] : [])}
              tags={tags}
              onTags={setTags}
              disabled={busy}
            />
          </SavedRecordingsProvider>
          <div className="vc-row">
            <button
              type="button"
              className="btn primary"
              onClick={() => void save()}
              disabled={busy || !file || tags.length === 0}
              aria-busy={busy || undefined}
            >
              {saveText}
            </button>
            <button type="button" className="btn" onClick={close} disabled={busy}>
              Cancel
            </button>
          </div>
        </fieldset>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
