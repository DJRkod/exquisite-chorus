import type { MusicianDto } from '@exquisite-chorus/shared'
import { MUSICIAN_SEARCH_LIMIT } from '@exquisite-chorus/shared/friends'
import { useEffect, useRef, useState, type FormEvent } from 'react'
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
  // Controls stay focusable while a request runs (aria-disabled, not disabled),
  // so keyboard focus never falls back to the top of the page. This ref blocks
  // a second press before the busy state has re-rendered.
  const inFlight = useRef(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const friendsHeading = useRef<HTMLHeadingElement>(null)
  const removeButtons = useRef(new Map<string, HTMLButtonElement>())
  // After a remove, the friend id whose Remove button should get focus, or
  // 'heading' when the list is now empty.
  const focusAfterRemove = useRef<string | null>(null)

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

  useEffect(() => {
    const target = focusAfterRemove.current
    if (target === null) return
    focusAfterRemove.current = null
    if (target === 'heading') friendsHeading.current?.focus()
    else removeButtons.current.get(target)?.focus()
  }, [friends])

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (searching || !query.trim()) return
    setSearching(true)
    setSearchError(null)
    setResults(null)
    try {
      setResults(await searchMusicians(query.trim()))
    } catch (err) {
      setSearchError(errorMessage(err))
    } finally {
      setSearching(false)
      searchInput.current?.focus()
    }
  }

  async function changeFriend(person: MusicianDto, adding: boolean) {
    if (inFlight.current) return
    inFlight.current = true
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
        const index = friends.findIndex((friend) => friend.id === person.id)
        const neighbor = friends[index + 1] ?? friends[index - 1]
        focusAfterRemove.current = neighbor ? neighbor.id : 'heading'
        setFriends((old) => old.filter((friend) => friend.id !== person.id))
      }
      setNotice(adding ? `Added ${person.displayName}` : `Removed ${person.displayName}`)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      inFlight.current = false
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
        <h2 id="saved-friends" ref={friendsHeading} tabIndex={-1}>Your friends</h2>
        {loading && <p role="status">Loading friends…</p>}
        {loadError && <div><p className="form-error" role="alert">{loadError}</p>
          <button type="button" onClick={() => { setLoading(true); setLoadError(null); setRetry((n) => n + 1) }}>Try again</button></div>}
        {!loading && !loadError && friends.length === 0 && <p>No friends yet. Find a musician below to get started.</p>}
        {!loading && !loadError && friends.length > 0 && (
          <ul className="friend-list">{friends.map((person) => (
            <li key={person.id}>
              <Musician musician={person} />
              <button
                type="button"
                ref={(node) => {
                  if (node) removeButtons.current.set(person.id, node)
                  else removeButtons.current.delete(person.id)
                }}
                aria-disabled={changesDisabled}
                onClick={() => { if (!changesDisabled) void changeFriend(person, false) }}
                aria-label={`Remove ${person.displayName}`}
              >Remove</button>
            </li>
          ))}</ul>
        )}
      </section>
      <section aria-labelledby="find-musicians">
        <h2 id="find-musicians">Find musicians</h2>
        <form onSubmit={search} className="friend-search">
          <label htmlFor="friend-query">Search by display name</label>
          <div><input id="friend-query" ref={searchInput} value={query} maxLength={50} onChange={(event) => setQuery(event.target.value)} />
            <button type="submit" disabled={!query.trim()} aria-disabled={searching}>Search</button></div>
        </form>
        {searching && <p role="status">Searching…</p>}
        {searchError && <p className="form-error" role="alert">{searchError}</p>}
        {results?.length === 0 && <p>No matching musicians.</p>}
        {results?.length === MUSICIAN_SEARCH_LIMIT && (
          <p role="status">Showing {MUSICIAN_SEARCH_LIMIT} results. There may be more, so try a longer name.</p>
        )}
        {results && results.length > 0 && (
          <ul className="friend-list">{results.map((person) => {
            const added = friends.some((friend) => friend.id === person.id)
            // One button in both states, so focus stays on it when Add becomes Added.
            return (
              <li key={person.id}>
                <Musician musician={person} />
                {/* Until the list loads, the page can't know who is already a friend. */}
                {loading || loadError ? <span className="friend-note">Load your friends first</span> : <button
                  type="button"
                  aria-disabled={added || changesDisabled}
                  onClick={() => { if (!added && !changesDisabled) void changeFriend(person, true) }}
                  aria-label={`${added ? 'Added' : 'Add'} ${person.displayName}`}
                >{added ? 'Added' : 'Add friend'}</button>}
              </li>
            )
          })}</ul>
        )}
      </section>
    </main>
  )
}
