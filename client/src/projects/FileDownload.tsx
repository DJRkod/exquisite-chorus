// One file's Download button: a stem, a finished mix, or a MIDI or text file
// on its own. The name is made safe the same way as the zip's entry names, so
// a stem saves under the same name Download all gives it.
import { useState } from 'react'
import { saveFromUrl } from '../recordings/download.ts'
import { safeFileName } from '../recordings/zip.ts'

interface Props {
  recordingId: string
  /** The saved file's name, also the button's accessible name ("Download 02 Bass - Kai.wav"). */
  fileName: string
  /** A URL to fetch the recording from. */
  recordingUrl: (recordingId: string) => Promise<string>
  /** A quiet text link (after a stem's credit) instead of a full button. */
  quiet?: boolean
}

export default function FileDownload({ recordingId, fileName, recordingUrl, quiet = false }: Props) {
  const [failed, setFailed] = useState(false)

  async function download() {
    setFailed(false)
    let url: string
    try {
      url = await recordingUrl(recordingId)
    } catch {
      setFailed(true)
      return
    }
    await saveFromUrl(url, safeFileName(fileName))
  }

  return (
    <>
      <button type="button" className={`btn${quiet ? ' link vc-file-download' : ''}`} aria-label={`Download ${fileName}`} onClick={() => void download()}>
        Download
      </button>
      {failed && <span className="vc-message">Couldn’t download {fileName}.</span>}
    </>
  )
}
