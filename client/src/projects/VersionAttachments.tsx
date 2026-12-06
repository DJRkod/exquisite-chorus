// The MIDI and text files on the open version: each MIDI file as a piano
// roll, each text file as readable lyrics, both with a Download button. The
// files are fetched when the card opens, through the same playback URLs as
// a mix.
import type { AttachmentDto } from '@exquisite-chorus/shared'
import { useEffect, useState } from 'react'
import PianoRoll from '../midi/PianoRoll.tsx'
import { parseMidi, type ParsedMidi } from '../midi/parseMidi.ts'
import { saveFromUrl } from '../recordings/download.ts'

/** Longer lyrics start collapsed to this many lines. */
export const COLLAPSED_LINES = 12

type Content =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'midi'; midi: ParsedMidi | null }
  | { status: 'text'; text: string }

interface Props {
  attachments: readonly AttachmentDto[]
  /** A URL to fetch a recording's bytes from. */
  recordingUrl: (recordingId: string) => Promise<string>
}

export default function VersionAttachments({ attachments, recordingUrl }: Props) {
  if (attachments.length === 0) return null
  return (
    <ul className="vc-files" aria-label="Files">
      {attachments.map((attachment) => (
        <Attachment key={attachment.id} attachment={attachment} recordingUrl={recordingUrl} />
      ))}
    </ul>
  )
}

function Attachment({ attachment, recordingUrl }: { attachment: AttachmentDto; recordingUrl: Props['recordingUrl'] }) {
  const { id, kind } = attachment
  const name = attachment.name ?? (kind === 'midi' ? 'MIDI file' : 'Lyrics')
  const [content, setContent] = useState<Content>({ status: 'loading' })
  const [downloadFailed, setDownloadFailed] = useState(false)

  useEffect(() => {
    let live = true
    recordingUrl(id)
      .then((url) => fetch(url))
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.arrayBuffer()
      })
      .then(
        (bytes) => {
          if (!live) return
          if (kind === 'text') setContent({ status: 'text', text: new TextDecoder().decode(bytes) })
          else setContent({ status: 'midi', midi: readMidi(bytes) })
        },
        () => live && setContent({ status: 'failed' }),
      )
    return () => {
      live = false
    }
  }, [id, kind, recordingUrl])

  async function download() {
    setDownloadFailed(false)
    let url: string
    try {
      url = await recordingUrl(id)
    } catch {
      setDownloadFailed(true)
      return
    }
    await saveFromUrl(url, name)
  }

  return (
    <li className="vc-file">
      <div className="vc-file-head">
        <span className="vc-file-kind">{kind === 'midi' ? 'MIDI' : 'Lyrics'}</span>
        <span className="vc-file-name">{name}</span>
        <button type="button" className="btn" aria-label={`Download ${name}`} onClick={() => void download()}>
          Download
        </button>
      </div>
      {content.status === 'loading' && <p className="hint">Loading {name}…</p>}
      {content.status === 'failed' && <p className="vc-hint">Couldn’t load {name}. Download it instead.</p>}
      {content.status === 'midi' &&
        (content.midi ? (
          <PianoRoll data={content.midi} fileName={name} />
        ) : (
          <p className="vc-hint">This MIDI file can’t be drawn here. Download it instead.</p>
        ))}
      {content.status === 'text' && <Lyrics text={content.text} />}
      {downloadFailed && <p className="vc-message">Couldn’t download {name}.</p>}
    </li>
  )
}

/** The parsed file, or null when it can't be drawn (damaged, format 2, SMPTE timing). */
function readMidi(bytes: ArrayBuffer): ParsedMidi | null {
  try {
    return parseMidi(bytes)
  } catch {
    return null
  }
}

function Lyrics({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  const lines = text.split(/\r\n|\r|\n/)
  const long = lines.length > COLLAPSED_LINES
  const shown = long && !expanded ? lines.slice(0, COLLAPSED_LINES).join('\n') : text
  return (
    <div className="vc-lyrics">
      <pre>{shown}</pre>
      {long && (
        <button type="button" className="btn link" aria-expanded={expanded} onClick={() => setExpanded((e) => !e)}>
          {expanded ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  )
}
