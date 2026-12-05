import { useState } from 'react'

/** Copy a stable app link, never a temporary recording playback URL. */
export default function ShareProjectLink({ url }: { url: string }) {
  const [result, setResult] = useState<'idle' | 'copied' | 'manual'>('idle')

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setResult('copied')
    } catch {
      // Clipboard access can be unavailable or refused by the browser.
      setResult('manual')
    }
  }

  return (
    <div className="pp-share">
      <button type="button" className="btn" onClick={() => void copy()}>
        Share link
      </button>
      <p className="pp-share-status" role="status">
        {result === 'copied' ? 'Link copied!' : result === 'manual' ? 'Could not copy automatically. Copy the link below.' : ''}
      </p>
      {result === 'manual' && (
        <input
          className="pp-share-url"
          aria-label="Project share link"
          value={url}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  )
}
