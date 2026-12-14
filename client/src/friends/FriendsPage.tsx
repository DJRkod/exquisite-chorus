import type { MusicianDto } from '@exquisite-chorus/shared'
import { MUSICIAN_SEARCH_LIMIT } from '@exquisite-chorus/shared/friends'
import { limitText, visibleText } from '@exquisite-chorus/shared/text'
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { addFriend, ApiError, listFriends, removeFriend, searchMusicians } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import Skeleton from '../components/Skeleton.tsx'
import { describedSkills } from '../projects/format.ts'
import './friendsPage.css'

function Musician({ musician }: { musician: MusicianDto }) {
  return (
    <div className="friend-details">
      <strong>{musician.displayName}</strong>
      <span className="hint">
        {describedSkills(musician.skills, musician.skillNotes, 'plain').join(', ') || 'No skills listed'}
      </span>
    </div>
  )
}

const SESSION_EXPIRED = 'Your session expired. Sign in again to continue.'

const isExpired = (err: unknown) => err instanceof ApiError && err.status === 401

/** A ref callback that keeps `buttons` in step with the button rendered for `id`. */
const track = (buttons: RefObject<Map<string, HTMLButtonElement>>, id: string) => (node: HTMLButtonElement | null) => {
  if (node) buttons.current.set(id, node)
  else buttons.current.delete(id)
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
  // Set when a request answers 401: the action to run again after signing in.
  const [expired, setExpired] = useState<{ retry: () => void } | null>(null)
  // Controls stay focusable while a request runs (aria-disabled, not disabled),
  // so keyboard focus never falls back to the top of the page. This ref blocks
  // a second press before the busy state has re-rendered.
  const inFlight = useRef(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const friendsHeading = useRef<HTMLHeadingElement>(null)
  const removeButtons = useRef(new Map<string, HTMLButtonElement>())
  const resultButtons = useRef(new Map<string, HTMLButtonElement>())
  const expiredBlock = useRef<HTMLDivElement>(null)
  // Where focus goes once the friends list re-renders after an add or remove.
  const focusAfterChange = useRef<{ to: 'remove' | 'result'; id: string } | 'heading' | null>(null)

  useEffect(() => {
    let active = true
    listFriends().then((data) => {
      if (active) setFriends(data)
    }).catch((err: unknown) => {
      if (!active) return
      if (isExpired(err)) {
        setLoadError('Sign in again to see your friends.')
        setExpired({ retry: reload })
      } else {
        setLoadError(errorMessage(err))
      }
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    const target = focusAfterChange.current
    if (target === null) return
    focusAfterChange.current = null
    if (target === 'heading') friendsHeading.current?.focus()
    else (target.to === 'remove' ? removeButtons : resultButtons).current.get(target.id)?.focus()
  }, [friends])

  // Put keyboard users straight into the sign-in form when it appears.
  useEffect(() => {
    if (expired) expiredBlock.current?.querySelector('input')?.focus()
  }, [expired])

  function reload() {
    setLoading(true)
    setLoadError(null)
    setRetry((n) => n + 1)
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = visibleText(query)
    if (searching || !text) return
    void runSearch(text)
  }

  async function runSearch(text: string) {
    setSearching(true)
    setSearchError(null)
    setNotice('')
    setResults(null)
    try {
      setResults(await searchMusicians(text))
    } catch (err) {
      if (isExpired(err)) setExpired({ retry: () => void runSearch(text) })
      else setSearchError(errorMessage(err))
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
        focusAfterChange.current = { to: 'result', id: saved.id }
        setFriends((old) => [...old.filter((friend) => friend.id !== saved.id), saved]
          .sort((a, b) => a.displayName.localeCompare(b.displayName)))
      } else {
        await removeFriend(person.id)
        const index = friends.findIndex((friend) => friend.id === person.id)
        const neighbor = friends[index + 1] ?? friends[index - 1]
        focusAfterChange.current = neighbor ? { to: 'remove', id: neighbor.id } : 'heading'
        setFriends((old) => old.filter((friend) => friend.id !== person.id))
      }
      setNotice(adding ? `Added ${person.displayName}` : `Removed ${person.displayName}`)
    } catch (err) {
      if (isExpired(err)) setExpired({ retry: () => void changeFriend(person, adding) })
      else setActionError(errorMessage(err))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  // Until the list loads, the page can't know who is already a friend.
  const friendsKnown = !loading && loadError === null
  const changesDisabled = busy || !friendsKnown
  return (
    <main className="friends-page">
      <h1>Friends</h1>
      <p>Save musicians you enjoy collaborating with. No friend request is needed.</p>
      {actionError && <p className="form-error" role="alert">{actionError}</p>}
      {expired && (
        <div ref={expiredBlock}>
          <p className="form-error" role="alert">{SESSION_EXPIRED}</p>
          <ReauthForm label="Sign in and save" onSignedIn={() => {
            setExpired(null)
            // The form is about to disappear; park focus nearby before the retry moves it.
            friendsHeading.current?.focus()
            expired.retry()
          }} />
        </div>
      )}
      <p role="status">{notice}</p>
      <section aria-labelledby="saved-friends">
        <h2 id="saved-friends" ref={friendsHeading} tabIndex={-1}>Your friends</h2>
        {loading && <Skeleton label="Loading friends…" count={2} />}
        {loadError && <div><p className="form-error" role="alert">{loadError}</p>
          {!expired && <button type="button" className="btn" onClick={reload}>Try again</button>}</div>}
        {!loading && !loadError && friends.length === 0 && <p>No friends yet. Find a musician below to get started.</p>}
        {!loading && !loadError && friends.length > 0 && (
          <ul className="friend-list">{friends.map((person) => (
            <li key={person.id}>
              <Musician musician={person} />
              <button
                type="button"
                className="btn"
                ref={track(removeButtons, person.id)}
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
          <div><input id="friend-query" ref={searchInput} value={query} onChange={(event) => setQuery(limitText(event.target.value, query, 50))} />
            <button type="submit" className="btn primary" disabled={!visibleText(query)} aria-disabled={searching}>Search</button></div>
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
                {!friendsKnown ? <span className="friend-note">Load your friends first</span> : <button
                  type="button"
                  className="btn"
                  ref={track(resultButtons, person.id)}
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
