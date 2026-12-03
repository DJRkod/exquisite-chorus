import type { MusicianDto } from '@exquisite-chorus/shared'
import { useEffect, useState, type FormEvent } from 'react'
import { addFriend, listFriends, removeFriend, searchMusicians } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import './friendsPage.css'

function Musician({ musician }: { musician: MusicianDto }) {
  return (
    <div className="friend-details">
      <strong>{musician.displayName}</strong>
      <span className="hint">{musician.skills.join(', ') || 'No skills listed'}</span>
    </div>
  )
}

export default function FriendsPage() {
  const [friends, setFriends] = useState<MusicianDto[]>([])
  const [results, setResults] = useState<MusicianDto[] | null>(null)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    listFriends().then((data) => {
      if (active) setFriends(data)
    }).catch((err: unknown) => {
      if (active) setLoadError(errorMessage(err))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [retry])

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!query.trim()) return
    setSearching(true)
    setSearchError(null)
    setResults(null)
    try {
      setResults(await searchMusicians(query.trim()))
    } catch (err) {
      setSearchError(errorMessage(err))
    } finally {
      setSearching(false)
    }
  }

  async function changeFriend(person: MusicianDto, adding: boolean) {
    setBusy(true)
    setActionError(null)
    setNotice('')
    try {
      if (adding) {
        const saved = await addFriend(person.id)
        setFriends((old) => [...old.filter((friend) => friend.id !== saved.id), saved]
          .sort((a, b) => a.displayName.localeCompare(b.displayName)))
      } else {
        await removeFriend(person.id)
        setFriends((old) => old.filter((friend) => friend.id !== person.id))
      }
      setNotice(adding ? `Added ${person.displayName}` : `Removed ${person.displayName}`)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const changesDisabled = busy || loading || loadError !== null
  return (
    <main className="friends-page">
      <h1>Friends</h1>
      <p>Save musicians you enjoy collaborating with. No friend request is needed.</p>
      {actionError && <p className="form-error" role="alert">{actionError}</p>}
      <p role="status">{notice}</p>
      <section aria-labelledby="saved-friends">
        <h2 id="saved-friends">Your friends</h2>
        {loading && <p role="status">Loading friends…</p>}
        {loadError && <div><p className="form-error" role="alert">{loadError}</p>
          <button type="button" onClick={() => { setLoading(true); setLoadError(null); setRetry((n) => n + 1) }}>Try again</button></div>}
        {!loading && !loadError && friends.length === 0 && <p>No friends yet. Find a musician below to get started.</p>}
        {!loading && !loadError && friends.length > 0 && (
          <ul className="friend-list">{friends.map((person) => (
            <li key={person.id}>
              <Musician musician={person} />
              <button type="button" disabled={changesDisabled} onClick={() => void changeFriend(person, false)} aria-label={`Remove ${person.displayName}`}>Remove</button>
            </li>
          ))}</ul>
        )}
      </section>
      <section aria-labelledby="find-musicians">
        <h2 id="find-musicians">Find musicians</h2>
        <form onSubmit={search} className="friend-search">
          <label htmlFor="friend-query">Search by display name</label>
          <div><input id="friend-query" value={query} maxLength={50} disabled={searching} onChange={(event) => setQuery(event.target.value)} />
            <button type="submit" disabled={searching || !query.trim()}>Search</button></div>
        </form>
        {searching && <p role="status">Searching…</p>}
        {searchError && <p className="form-error" role="alert">{searchError}</p>}
        {results?.length === 0 && <p>No matching musicians.</p>}
        {results && results.length > 0 && (
          <ul className="friend-list">{results.map((person) => (
            <li key={person.id}>
              <Musician musician={person} />
              {friends.some((friend) => friend.id === person.id) ? <span>Added</span> : (
                <button type="button" disabled={changesDisabled} onClick={() => void changeFriend(person, true)} aria-label={`Add ${person.displayName}`}>Add friend</button>
              )}
            </li>
          ))}</ul>
        )}
      </section>
    </main>
  )
}
