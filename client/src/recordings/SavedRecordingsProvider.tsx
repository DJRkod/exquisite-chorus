// Loads the musician's saved recordings once for a page's audio pickers (see
// savedRecordings.ts), leaving out the ones the page has already picked.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { listRecordings } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { SavedRecordingsContext, type SavedRecordingsState, type SavedRecordingsValue } from './savedRecordings.ts'

interface Props {
  /** Recording ids the page has already picked, so they aren't offered twice. */
  taken: readonly string[]
  children: ReactNode
}

export default function SavedRecordingsProvider({ taken, children }: Props) {
  const [loaded, setLoaded] = useState<SavedRecordingsState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    listRecordings().then(
      (recordings) => live && setLoaded({ status: 'ready', recordings: recordings.filter((rec) => rec.saved && !rec.inProject) }),
      (err: unknown) => live && setLoaded({ status: 'error', message: errorMessage(err) }),
    )
    return () => {
      live = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setLoaded({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  const takenKey = taken.join(',')
  const value = useMemo<SavedRecordingsValue>(() => {
    const takenIds = new Set(takenKey.split(','))
    const state: SavedRecordingsState =
      loaded.status === 'ready' ? { status: 'ready', recordings: loaded.recordings.filter((rec) => !takenIds.has(rec.id)) } : loaded
    return { state, retry }
  }, [loaded, takenKey, retry])

  return <SavedRecordingsContext.Provider value={value}>{children}</SavedRecordingsContext.Provider>
}
