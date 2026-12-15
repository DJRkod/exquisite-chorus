// A project: its header, tags and needs, and the version tree. The data comes
// through a ProjectSource, so the same page serves the real API and the demo.
import type { EditStemsRequest, FinishedMixRequest, ProjectDto, RecordingDto, Skill, SkillNotes, StemLevel } from '@exquisite-chorus/shared'
import { isExquisite } from '@exquisite-chorus/shared/exquisite'
import { isOutline } from '@exquisite-chorus/shared/outline'
import { matchingSkills } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, isMissingProject } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import type { HeldWaveformProps } from '../components/HeldWaveform.tsx'
import { useMediaQuery } from '../components/useMediaQuery.ts'
import Mixer, { type MixerHandle } from '../components/Mixer.tsx'
import { longestMs, mixOutline } from '../components/waveform.ts'
import { holds, type PlayerDetails } from '../player/engine.ts'
import { seekOrStart, togglePlayback } from '../player/heldControls.ts'
import { usePlayer } from '../player/usePlayer.ts'
import EditProjectForm from './EditProjectForm.tsx'
import { bytesFromUrl, DEFAULT_LEVEL, gainOf, type MixTrack, type TrackLevel } from '../recordings/mixer.ts'
import { saveAll } from '../recordings/download.ts'
import { isAbort } from '../recordings/playback.ts'
import { filledNotes, projectTagList, recordingLabel, who } from './format.ts'
import NeedChips from './NeedChips.tsx'
import ProjectStatusButton from './ProjectStatusButton.tsx'
import { layoutTree } from './treeLayout.ts'
import type { DeletedProjectState, ProjectData, ProjectSource, ProjectTitleState, SentVersionState, VersionNode } from './types.ts'
import StemsEditor from './StemsEditor.tsx'
import VersionCard from './VersionCard.tsx'
import VersionTree from './VersionTree.tsx'
import ShareProjectLink from './ShareProjectLink.tsx'
import { downloadFiles, stemBalance, stemTrackId, stemTracks } from './stems.ts'
import { allNeeds, buildTree, defaultVersion, lineage, versionElements } from './versionTree.ts'
import './projectPage.css'

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'notFound' }
  | { status: 'ready'; data: ProjectData; defaultV: number | null }

const WIDE = '(min-width: 900px)'

const useWide = () => useMediaQuery(WIDE, true)


/** The viewer's own ready recordings, for the mixer. */
type Mine = { status: 'loading' } | { status: 'ready'; list: RecordingDto[] } | { status: 'error' }

/** Levels the author changed in the mixer, by track id, for the version they were changed on. */
type Levels = { version: number | null; byTrack: Record<string, TrackLevel> }

type BalanceSave = { version: number; phase: 'saving' } | { version: number; phase: 'error'; message: string } | null

export default function ProjectPage({
  source,
  viewerSkills = [],
}: {
  source: ProjectSource
  /** The viewer's skills; the needs they play are highlighted. */
  viewerSkills?: readonly Skill[]
}) {
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const passedTitle = (location.state as Partial<ProjectTitleState> | null)?.title
  // Set when the contribute page sends you here with the version just sent.
  // Kept here and cleared from history, so reload and Back don't repeat it.
  const [sentVersion] = useState(() => {
    const v = (location.state as Partial<SentVersionState> | null)?.sentVersion
    return typeof v === 'number' ? v : null
  })
  // Focus moves to the sent version's card once the project has loaded.
  const focusSent = useRef(sentVersion !== null)
  const [pending, setPending] = useState<Set<number>>(new Set())
  const [message, setMessage] = useState<{ version: number; text: string } | null>(null)
  const [announce, setAnnounce] = useState('')
  const [deleting, setDeleting] = useState<number | null>(null)
  const openHeading = useRef<HTMLHeadingElement>(null)
  // A delete finishes after its request, by which time the reader may have
  // opened another version or left the page; these say whether either happened.
  const mounted = useRef(true)
  const openNow = useRef<number | null>(null)
  const focusOpenCard = useRef(false)
  const [downloading, setDownloading] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState<{ index: number; count: number } | null>(null)
  // Cancels the Download all that is running.
  const downloadAbort = useRef<AbortController | null>(null)
  // Whether the listener chose a version's stems or its finished mix, for a version with both.
  const [listenChoice, setListenChoice] = useState<{ version: number; stems: boolean } | null>(null)
  const [levels, setLevels] = useState<Levels>({ version: null, byTrack: {} })
  const [balanceSave, setBalanceSave] = useState<BalanceSave>(null)
  const { state: player, engine } = usePlayer()
  const mixerRef = useRef<MixerHandle>(null)
  const canMixMine = !!source.myRecordings && source.viewerId !== null
  const [mine, setMine] = useState<Mine | null>(() => (canMixMine ? { status: 'loading' } : null))
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const wide = useWide()
  const [editing, setEditing] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)
  // Set when the edit form closes, so focus goes back to Edit project.
  const refocusEdit = useRef(false)
  // The version whose Edit stems is open below the tree, and its card's button, which gets focus back on close.
  const [editingStems, setEditingStems] = useState<number | null>(null)
  const editStemsButton = useRef<HTMLButtonElement>(null)
  const refocusEditStems = useRef(false)

  useEffect(() => {
    const ctl = new AbortController()
    source.load(ctl.signal).then(
      (data) => {
        if (ctl.signal.aborted) return
        if (focusSent.current && sentVersion !== null) {
          focusSent.current = false
          focusOpenCard.current = true
          const own = source.viewerId !== null && source.viewerId === data.project.ownerId
          setAnnounce(sentNotice(sentVersion, own, data.project.ownerDisplayName ?? null).text)
        }
        // The default is chosen once, so later approvals never move the reader.
        setLoad({ status: 'ready', data, defaultV: defaultVersion(buildTree(data.versions)) })
      },
      (err: unknown) => {
        if (ctl.signal.aborted || isAbort(err)) return
        if (isMissingProject(err)) setLoad({ status: 'notFound' })
        else setLoad({ status: 'error', message: errorMessage(err) })
      },
    )
    return () => ctl.abort()
  }, [source, attempt, sentVersion])

  useEffect(() => {
    if (sentVersion !== null && location.state) navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
  }, [sentVersion, location, navigate])

  useEffect(() => {
    if (!canMixMine) return
    let live = true
    source.myRecordings!().then(
      (list) => live && setMine({ status: 'ready', list: list.filter((r) => r.status === 'ready') }),
      () => live && setMine({ status: 'error' }),
    )
    return () => {
      live = false
    }
  }, [source, canMixMine])

  useEffect(() => {
    if (editingStems !== null || !refocusEditStems.current) return
    refocusEditStems.current = false
    editStemsButton.current?.focus()
  }, [editingStems])

  useEffect(() => {
    if (editing || !refocusEdit.current) return
    refocusEdit.current = false
    editButton.current?.focus()
  }, [editing])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!focusOpenCard.current) return
    focusOpenCard.current = false
    openHeading.current?.focus()
  })

  const data = load.status === 'ready' ? load.data : null
  const tree = useMemo(() => buildTree(data?.versions ?? []), [data])
  const layout = useMemo(() => layoutTree(tree), [tree])

  const asked = Number(params.get('v'))
  const fallback = load.status === 'ready' ? load.defaultV : null
  const open = tree.get(asked) ? asked : fallback !== null && tree.get(fallback) ? fallback : (tree.root?.version ?? null)
  const openNode = open !== null ? tree.get(open)! : null
  const openPath = useMemo(() => (open === null ? [] : lineage(tree, open)), [tree, open])
  useEffect(() => {
    openNow.current = open
  }, [open])
  // Opening another version remounts the mixer at its saved balance, so
  // unsaved level changes go too, even on coming back to their version.
  const [levelsOpen, setLevelsOpen] = useState(open)
  if (open !== levelsOpen) {
    setLevelsOpen(open)
    setLevels({ version: null, byTrack: {} })
    setEditingStems(null)
  }

  if (load.status === 'loading')
    return (
      <Shell source={source}>
        {typeof passedTitle === 'string' && (
          <header className="pp-head">
            <div className="pp-title-row">
              <h1>{passedTitle}</h1>
            </div>
          </header>
        )}
        <p role="status">Loading project…</p>
      </Shell>
    )
  if (load.status === 'notFound')
    return (
      <Shell source={source}>
        <h1>Project not found</h1>
        <p>This project doesn't exist, or it was removed.</p>
      </Shell>
    )
  if (load.status === 'error')
    return (
      <Shell source={source}>
        <p role="alert">Couldn't load this project. {load.message}</p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setLoad({ status: 'loading' })
            setAttempt((n) => n + 1)
          }}
        >
          Retry
        </button>
      </Shell>
    )

  const { project } = load.data
  const isOwner = source.viewerId !== null && source.viewerId === project.ownerId
  const updateProject = isOwner ? source.updateProject : undefined
  const ownerName = project.ownerDisplayName ?? null
  // Include the resolved version, even when the address has no v or an invalid v.
  const shareUrl = new URL(`/projects/${encodeURIComponent(project.id)}`, window.location.origin)
  if (open !== null) shareUrl.searchParams.set('v', String(open))

  /** Points the address at a version without adding a history entry. */
  function showInUrl(version: number) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('v', String(version))
        return next
      },
      { replace: true },
    )
  }

  /** What the player's keys for this project's versions start with: one version's, or every version's when left out. */
  const versionPrefix = (version?: number) => `version:${project.id}:${version === undefined ? '' : `${version}:`}`
  /** What the player calls each way of hearing a version. */
  const versionKey = (version: number, what: 'mix' | 'stems') => `${versionPrefix(version)}${what}`

  /** Closes the player if it holds this version (any version when left out), which is going away or changing. */
  function closeIfPlaying(version?: number) {
    if (engine.getSnapshot()?.key.startsWith(versionPrefix(version))) engine.close()
  }

  /** How the player bar shows one way of hearing a version. */
  function playerDetails(node: VersionNode, what: string): PlayerDetails {
    return {
      title: project.title,
      name: `${project.title} v${node.version}`,
      detail: `v${node.version} · ${what} · ${who(node)}`,
      href: `/projects/${encodeURIComponent(project.id)}?v=${node.version}`,
      bpm: project.bpm,
    }
  }

  function select(version: number) {
    const node = tree.get(version)!
    setMessage(null)
    showInUrl(version)
    setAnnounce(`Opened v${version} by ${node.contributorDisplayName ?? 'someone'}`)
  }

  function patchVersion(version: number, change: Partial<VersionNode>) {
    setLoad((cur) =>
      cur.status !== 'ready'
        ? cur
        : {
            ...cur,
            data: {
              ...cur.data,
              versions: cur.data.versions.map((v): VersionNode => (v.version === version ? { ...v, ...change } : v)),
            },
          },
    )
  }

  // Throws on failure so the editor keeps the draft and shows why.
  async function saveNeeds(version: number, needs: Skill[], notes: SkillNotes) {
    const saved = await source.setVersionNeeds!(version, needs, filledNotes(notes))
    patchVersion(version, { needs: saved.needs ?? needs, needNotes: saved.needNotes ?? {} })
    setAnnounce(`Saved the needs of v${version}.`)
  }

  function setProject(next: ProjectDto) {
    setLoad((cur) => (cur.status !== 'ready' ? cur : { ...cur, data: { ...cur.data, project: next } }))
  }

  function closeEdit(saved?: ProjectDto) {
    if (saved) {
      setProject(saved)
      setAnnounce('Project saved.')
    }
    refocusEdit.current = true
    setEditing(false)
  }

  async function toggleApprove(node: VersionNode) {
    const version = node.version
    const next = !node.approved
    const verb = next ? 'approve' : 'unapprove'
    setPending((s) => new Set(s).add(version))
    setMessage(null)
    patchVersion(version, { approved: next })
    try {
      await source.setApproved(version, next)
      setAnnounce(`${next ? 'Approved' : 'Unapproved'} v${version}.`)
    } catch {
      patchVersion(version, { approved: !next })
      const text = `Couldn't ${verb} v${version}.`
      setMessage({ version, text })
      setAnnounce(text)
    } finally {
      setPending((s) => {
        const copy = new Set(s)
        copy.delete(version)
        return copy
      })
    }
  }

  async function deleteVersion(node: VersionNode) {
    const version = node.version
    const approval = node.approved ? ` ${ownerName ?? 'The project’s owner'} approved it.` : ''
    if (!window.confirm(`Delete v${version}?${approval} Its audio and any attached files are deleted too, except recordings you saved, which go back to Your recordings. This can’t be undone.`)) return
    closeIfPlaying(version)
    setDeleting(version)
    setMessage(null)
    try {
      await source.deleteVersion!(version)
    } catch (err) {
      // A version already gone is what was asked for.
      if (!(err instanceof ApiError && err.status === 404)) {
        const text = err instanceof ApiError && err.status === 409 ? err.message : `Couldn't delete v${version}. Try again.`
        setMessage({ version, text })
        setAnnounce(text)
        return
      }
    } finally {
      setDeleting(null)
    }
    // Play may have been pressed while the request was out.
    closeIfPlaying(version)
    if (!mounted.current) return
    const parent = tree.parentOf(version)
    setLoad((cur) =>
      cur.status !== 'ready'
        ? cur
        : { ...cur, data: { ...cur.data, versions: cur.data.versions.filter((v) => v.version !== version) } },
    )
    // The reader opened another version meanwhile: leave them there.
    if (openNow.current !== version) {
      setAnnounce(`Deleted v${version}.`)
      return
    }
    if (parent !== null) showInUrl(parent)
    setAnnounce(parent !== null ? `Deleted v${version}. Opened v${parent}.` : `Deleted v${version}.`)
    focusOpenCard.current = true
  }

  async function deleteProject(root: number) {
    const added = load.status === 'ready' ? load.data.versions.length - 1 : 0
    const what = added
      ? `the original and the ${added} ${added === 1 ? 'version' : 'versions'} added to it, with all their audio and files`
      : 'its audio and files'
    if (!window.confirm(`Delete “${project.title}”? This deletes the whole project: ${what}. Recordings anyone saved go back to them. This can’t be undone.`)) return
    closeIfPlaying()
    setDeleting(root)
    setMessage(null)
    try {
      await source.deleteProject!()
    } catch (err) {
      // A project already gone is what was asked for.
      if (!(err instanceof ApiError && err.status === 404)) {
        const text = "Couldn't delete the project. Try again."
        setDeleting(null)
        setMessage({ version: root, text })
        setAnnounce(text)
        return
      }
    }
    closeIfPlaying()
    if (!mounted.current) return
    // Replace the page: going back would only find the project gone.
    navigate('/my', { replace: true, state: { deletedProject: project.title } satisfies DeletedProjectState })
  }

  const openStems = source.noAudio ? [] : (openNode?.stems ?? [])
  const stemsKey = open !== null ? versionKey(open, 'stems') : ''
  // A version's finished mix plays first; its stems play in the mixer when it
  // has none, when the listener switched to them, or when the player still
  // plays them from an earlier visit.
  const choice = listenChoice?.version === open ? listenChoice.stems : null
  const playsStems = openStems.length > 0 && (!openNode?.finishedMix || (choice ?? holds(player, stemsKey)))

  /** Plays the version's finished mix, `at` seconds in when given. */
  function playOne(node: VersionNode, at?: number) {
    const mix = node.finishedMix
    if (!mix) return
    setMessage(null)
    engine.playFile({
      key: versionKey(node.version, 'mix'),
      details: playerDetails(node, 'finished mix'),
      url: () => source.recordingUrl(mix.recordingId),
      durationMs: mix.durationMs,
      outline: mix.outline,
      at,
    })
  }

  /** Moves between the finished mix and the stems, carrying on playing if something was. */
  function switchListening(node: VersionNode) {
    const wasPlaying = cardPlayState === 'playing' || cardPlayState === 'loading'
    const toStems = !playsStems
    setListenChoice({ version: node.version, stems: toStems })
    if (!wasPlaying) return
    if (toStems) mixerRef.current?.play()
    else playOne(node)
  }

  async function saveBalance(version: number, balance: StemLevel[]) {
    setBalanceSave({ version, phase: 'saving' })
    try {
      const saved = await source.saveBalance!(version, balance)
      patchVersion(version, saved)
      setBalanceSave(null)
      setAnnounce(`Saved the balance of v${version}.`)
    } catch (err) {
      setBalanceSave({ version, phase: 'error', message: `Couldn’t save the balance of v${version}. ${errorMessage(err)}` })
    }
  }

  // Both throw on failure so the editor keeps the picked file and shows why.
  async function saveFinishedMix(version: number, input: FinishedMixRequest) {
    const saved = await source.setFinishedMix!(version, input)
    // What was playing is the old file, or stems now behind the finished mix.
    closeIfPlaying(version)
    patchVersion(version, saved)
    setAnnounce(`Saved the finished mix of v${version}.`)
  }

  // Throws on failure so the editor keeps the picked files and shows why.
  async function saveStems(version: number, input: EditStemsRequest) {
    const saved = await source.saveStems!(version, input)
    // What was playing may be a stem this edit replaced.
    closeIfPlaying(version)
    patchVersion(version, saved)
    setAnnounce(`Saved the stems of v${version}.`)
  }

  function closeStemsEditor() {
    refocusEditStems.current = true
    setEditingStems(null)
  }

  async function removeFinishedMix(version: number) {
    const saved = await source.removeFinishedMix!(version)
    closeIfPlaying(version)
    patchVersion(version, saved)
    setAnnounce(`Removed the finished mix of v${version}.`)
  }

  /** Saves every stem the version plays, its finished mix and its MIDI and text files as one zip. */
  async function downloadAll(node: VersionNode) {
    setDownloading(true)
    setDownloadProgress(null)
    setMessage(null)
    const ctl = new AbortController()
    downloadAbort.current = ctl
    const result = await saveAll(downloadFiles(node, source.recordingUrl), `${project.title} v${node.version}.zip`, {
      onProgress: (progress) => mounted.current && setDownloadProgress(progress),
      signal: ctl.signal,
    })
    if (downloadAbort.current === ctl) downloadAbort.current = null
    if (!mounted.current) return
    setDownloading(false)
    setDownloadProgress(null)
    if ('cancelled' in result) setAnnounce('Download cancelled.')
    else if (!result.ok) {
      const text = `Couldn’t download ${result.failed}, so nothing was saved. Try again.`
      setMessage({ version: node.version, text })
      setAnnounce(text)
    }
  }


  // The mixer: the open version's stems at their saved balance, then the
  // viewer's recordings they ticked. Recordings already used in a version
  // aren't offered: they play from the tree.
  const offered = mine?.status === 'ready' ? mine.list.filter((r) => !r.inProject) : []
  const mixTracks: MixTrack[] = openNode ? stemTracks(openNode, source.recordingUrl) : []
  for (const rec of offered) {
    if (!ticked.has(rec.id)) continue
    mixTracks.push({
      id: `rec:${rec.id}`,
      label: recordingLabel(rec),
      load: bytesFromUrl(() => source.recordingUrl(rec.id)),
      outline: rec.outline,
      durationMs: rec.durationMs,
    })
  }
  const openHasAudio = openStems.length > 0
  const mixTrackIds = mixTracks.map((track) => track.id)

  // The open version's Play follows the player: what it plays now (its stems
  // with the mixer's tracks, or its file) is what the player holds.
  const cardHeld = playsStems ? holds(player, stemsKey, mixTrackIds) : open !== null && holds(player, versionKey(open, 'mix'))
  const held = cardHeld ? player : null
  const heldPhase = held?.phase ?? null
  const cardPlayState = heldPhase === 'playing' || heldPhase === 'loading' ? heldPhase : 'idle'

  /** Starts what the open version's Play plays, `at` seconds in when given. */
  function startOpen(node: VersionNode, at?: number) {
    if (playsStems) mixerRef.current?.play(at)
    else playOne(node, at)
  }

  const togglePlay = (node: VersionNode) => togglePlayback(engine, heldPhase, () => startOpen(node))
  const showMixer = openNode !== null && (openHasAudio || mine !== null)

  // Only the version's author saves its balance; anyone else's changes stay with them.
  const canSaveBalance = !!source.saveBalance && openStems.length > 0 && source.viewerId === openNode?.contributorId
  // While the player plays these stems, the levels heard are the player's,
  // even those set on an earlier visit. The page keeps a copy, as the mixer's
  // sliders do, so closing the bar leaves Save balance matching the sliders.
  if (playsStems && held && (levels.version !== open || levels.byTrack !== held.levels)) {
    setLevels({ version: open, byTrack: held.levels })
  }
  const changedLevels = playsStems && held ? held.levels : levels.version === open ? levels.byTrack : {}
  const levelOf = (stem: (typeof openStems)[number]): TrackLevel =>
    changedLevels[stemTrackId(stem.recordingId)] ?? { volume: stem.volume, muted: stem.muted }
  const balanceChanged = openStems.some((stem) => {
    const level = levelOf(stem)
    return level.volume !== stem.volume || level.muted !== stem.muted
  })
  const savingBalance = balanceSave?.version === open && balanceSave.phase === 'saving'
  const balanceError = balanceSave?.version === open && balanceSave.phase === 'error' ? balanceSave.message : null
  const isAuthor = openNode !== null && source.viewerId === openNode.contributorId
  const canEditFinishedMix = isAuthor && !!source.setFinishedMix

  // The card draws what its Play plays: the stems with the mixer's tracks at
  // the levels the mixer shows, else the finished mix.
  let cardWaveform: HeldWaveformProps | undefined
  if (openNode && !source.noAudio) {
    let outline: string | null | undefined
    let durationMs: number | null | undefined
    if (playsStems) {
      const saved = stemBalance(openStems)
      const shown = (id: string) => changedLevels[id] ?? saved[id] ?? DEFAULT_LEVEL
      durationMs = longestMs(mixTracks)
      outline = mixOutline(
        mixTracks.map((track) => ({ ...track, gain: gainOf(shown(track.id)) })),
        durationMs,
      )
    } else if (openNode.finishedMix) {
      ;({ outline, durationMs } = openNode.finishedMix)
    }
    if (isOutline(outline) && durationMs && durationMs > 0) {
      const node = openNode
      cardWaveform = {
        outline,
        durationMs,
        name: `Position in ${project.title} v${node.version}`,
        held: cardHeld,
        onSeek: (ms) => seekOrStart(engine, heldPhase, ms / 1000, (at) => startOpen(node, at)),
      }
    }
  }

  function tick(id: string) {
    setTicked((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // A closed project takes no more contributions.
  const contributeUrl = project.status === 'open' ? source.contributeUrl : undefined
  const tags = projectTagList(project)
  // Everything any version needs, from the loaded versions so a saved edit
  // shows at once; the project's own list when the versions carry none.
  const needed = load.data.versions.some((v) => v.needs) ? allNeeds(load.data.versions) : project
  // Every need one of your skills fits: a Saxophone need counts for a Woodwinds
  // player, and a Woodwinds need for an Other woodwinds player, not a saxophonist.
  const played = matchingSkills(viewerSkills)
  const canEditNeeds = isAuthor && !!source.setVersionNeeds
  // A later version is its author's to delete; the original is the project
  // itself, so only the owner can delete it, and with it the whole project.
  const openIsRoot = open !== null && open === tree.root?.version
  const canDeleteProject = openIsRoot && isOwner && !!source.deleteProject
  const canDeleteVersion = !openIsRoot && !!source.deleteVersion && openNode !== null && source.viewerId === openNode.contributorId
  const sent = sentVersion !== null ? sentNotice(sentVersion, isOwner, ownerName) : null
  let onDelete: (() => void) | undefined
  if (openNode && canDeleteProject) onDelete = () => void deleteProject(openNode.version)
  else if (openNode && canDeleteVersion) onDelete = () => void deleteVersion(openNode)

  return (
    <Shell source={source}>
      <header className="pp-head">
        <div className="pp-title-row">
          <h1>{project.title}</h1>
          {!source.demoLabel && <ShareProjectLink key={shareUrl.href} url={shareUrl.href} />}
        </div>
        {ownerName && <p className="pp-owner">by {ownerName}</p>}
        {project.status === 'closed' && <p className="pp-owner">Closed to new parts.</p>}
        {updateProject && editing ? (
          <EditProjectForm project={project} save={updateProject} onSaved={closeEdit} onCancel={() => closeEdit()} />
        ) : (
          <>
            {updateProject && (
              <div className="pp-owner-tools">
                <button ref={editButton} type="button" className="btn" onClick={() => setEditing(true)}>
                  Edit project
                </button>
                <ProjectStatusButton project={project} save={(status) => updateProject({ status })} onSaved={setProject} />
              </div>
            )}
            {project.description && <p className="pp-desc">{project.description}</p>}
            {tags.length > 0 && (
              <ul className="pp-tags data" aria-label="Tags">
                {tags.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="pp-needs">
          <span className="label">Needs</span>
          {needed.needs.length ? (
            <NeedChips needs={needed.needs} needNotes={needed.needNotes} played={played} aria-label="Needs" />
          ) : (
            <p className="pp-needs-none">Nothing needed right now</p>
          )}
        </div>
      </header>

      {sent && (
        // Read out through the page's live region when the project loads; shown here for everyone.
        <p className="pp-sent">
          {sent.lead}
          {sent.myProjectsThen !== null && (
            <>
              <Link to="/my">My projects</Link>
              {sent.myProjectsThen}
            </>
          )}
        </p>
      )}

      <div className={showMixer ? 'pp-body pp-body-mixer' : 'pp-body'}>
        {openNode && open !== null ? (
          <VersionTree
            tree={tree}
            layout={layout}
            open={openNode.version}
            lineage={openPath}
            ownerName={ownerName}
            onSelect={select}
            wide={wide}
            growKey={project.id}
            card={
              <VersionCard
                node={openNode}
                isRoot={open === tree.root!.version}
                exquisite={isExquisite({ ...openNode, losslessAudio: openNode.losslessAudio ?? false }, project)}
                parentVersion={tree.parentOf(open)}
                childCount={tree.children(open).length}
                ownerName={ownerName}
                isOwner={isOwner}
                approvePending={pending.has(open)}
                playState={cardPlayState}
                downloading={downloading}
                downloadProgress={downloadProgress}
                listening={playsStems ? 'stems' : 'finishedMix'}
                onSwitchListening={openNode.finishedMix && openStems.length > 0 ? () => switchListening(openNode) : undefined}
                onEditStems={isAuthor && source.saveStems ? () => setEditingStems(open) : undefined}
                editingStems={editingStems === open}
                editStemsRef={editStemsButton}
                onSaveFinishedMix={canEditFinishedMix ? (input) => saveFinishedMix(open, input) : undefined}
                onRemoveFinishedMix={canEditFinishedMix && openNode.finishedMix ? () => removeFinishedMix(open) : undefined}
                message={message?.version === open ? message.text : null}
                onTogglePlay={() => togglePlay(openNode)}
                onDownload={() => void downloadAll(openNode)}
                onCancelDownload={() => downloadAbort.current?.abort()}
                recordingUrl={source.recordingUrl}
                waveform={cardWaveform}
                noAudio={source.noAudio}
                onAddPart={contributeUrl && (() => navigate(contributeUrl(openNode.version)))}
                onToggleApprove={() => void toggleApprove(openNode)}
                elements={versionElements(tree, open)}
                onSaveNeeds={canEditNeeds ? (needs, notes) => saveNeeds(open, needs, notes) : undefined}
                onDelete={onDelete}
                deletePending={deleting === open}
                headingRef={openHeading}
              />
            }
          />
        ) : (
          <p className="pp-empty">No versions yet.</p>
        )}

        {openNode && editingStems === open && isAuthor && source.saveStems && (
          <StemsEditor
            key={openNode.version}
            version={openNode.version}
            stems={openNode.stems ?? []}
            onSave={(input) => saveStems(openNode.version, input)}
            onClose={closeStemsEditor}
          />
        )}

        {showMixer && (
          <div className="pp-mixer">
            <Mixer
              key={openNode.version}
              ref={mixerRef}
              tracks={mixTracks}
              playKey={stemsKey}
              details={playerDetails(openNode, openStems.length > 0 ? 'stems' : 'mixer')}
              balance={stemBalance(openStems)}
              onLevelChange={(id, level) =>
                setLevels((cur) => ({ version: open, byTrack: { ...(cur.version === open ? cur.byTrack : {}), [id]: level } }))
              }
            >
              {!openHasAudio && <p className="hint">v{openNode.version} has no audio, so only your recordings play here.</p>}
              {canSaveBalance && (
                <div className="pp-balance">
                  <button
                    type="button"
                    className="btn"
                    disabled={!balanceChanged || savingBalance}
                    aria-busy={savingBalance || undefined}
                    onClick={() => void saveBalance(openNode.version, openStems.map((stem) => ({ recordingId: stem.recordingId, ...levelOf(stem) })))}
                  >
                    {savingBalance ? 'Saving…' : 'Save balance'}
                  </button>
                  <p className="hint">Saved levels are what everyone hears when they play v{openNode.version}’s stems.</p>
                  {balanceError && (
                    <p className="form-error" role="alert">
                      {balanceError}
                    </p>
                  )}
                </div>
              )}
              {openStems.length > 0 && !canSaveBalance && <p className="hint">Levels you change here are just for you.</p>}
              {mine && (
                <fieldset className="mx-sources">
                  <legend>Add your recordings</legend>
                  {mine.status === 'loading' && <p className="hint">Loading your recordings…</p>}
                  {mine.status === 'error' && <p className="hint">Couldn’t load your recordings.</p>}
                  {mine.status === 'ready' && offered.length === 0 && (
                    <p className="hint">You have no recordings to add. Ones already in a version aren’t listed.</p>
                  )}
                  {offered.map((rec) => (
                    <label key={rec.id}>
                      <input type="checkbox" checked={ticked.has(rec.id)} onChange={() => tick(rec.id)} />
                      {recordingLabel(rec)}
                    </label>
                  ))}
                </fieldset>
              )}
            </Mixer>
          </div>
        )}
      </div>

      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
    </Shell>
  )
}

/**
 * What the project page says after the contribute page sends a version here:
 * the whole sentence, and its parts around "My projects", which the page links.
 */
function sentNotice(
  version: number,
  ownProject: boolean,
  ownerName: string | null,
): { text: string; lead: string; myProjectsThen: string | null } {
  if (ownProject) {
    const text = `Your version is now v${version}.`
    return { text, lead: text, myProjectsThen: null }
  }
  const owner = ownerName ?? 'the owner'
  const lead = `Sent v${version} to ${owner}. You’ll find it under `
  const myProjectsThen = `, along with what ${owner} decides.`
  return { text: `${lead}My projects${myProjectsThen}`, lead, myProjectsThen }
}

function Shell({ source, children }: { source: ProjectSource; children: React.ReactNode }) {
  return (
    <main className="project-page">
      {source.demoLabel && <p className="pp-demo">{source.demoLabel}</p>}
      {children}
    </main>
  )
}
