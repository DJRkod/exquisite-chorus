// The two ways into the project page: a real project from the API, and the
// demo, which needs no server or sign-in.
import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  approveVersion,
  deleteProject,
  deleteVersion,
  getPlaybackUrl,
  getProject,
  listRecordings,
  listVersions,
  removeFinishedMix,
  editStems,
  saveBalance,
  setFinishedMix,
  setVersionNeeds,
  unapproveVersion,
  updateProject,
} from '../api/client.ts'
import { useAuth } from '../auth/useAuth.ts'
import CreditsFooter from '../components/CreditsFooter.tsx'
import PlayerProvider from '../player/PlayerProvider.tsx'
import { DEMO_OWNER_ID, DEMO_PROJECT } from './demoProject.ts'
import ProjectPage from './ProjectPage.tsx'
import type { ProjectSource } from './types.ts'

export function ApiProjectRoute() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const viewerId = user?.id ?? null
  const source = useMemo<ProjectSource>(
    () => ({
      viewerId,
      load: async () => {
        const [project, versions] = await Promise.all([getProject(id), listVersions(id)])
        return { project, versions }
      },
      setApproved: (version, approved) => (approved ? approveVersion(id, version) : unapproveVersion(id, version)),
      setVersionNeeds: (version, needs, needNotes) => setVersionNeeds(id, version, { needs, needNotes }),
      saveBalance: (version, balance) => saveBalance(id, version, balance),
      saveStems: (version, input) => editStems(id, version, input),
      setFinishedMix: (version, input) => setFinishedMix(id, version, input),
      removeFinishedMix: (version) => removeFinishedMix(id, version),
      deleteVersion: (version) => deleteVersion(id, version),
      deleteProject: () => deleteProject(id),
      recordingUrl: async (recordingId) => (await getPlaybackUrl(recordingId)).url,
      myRecordings: () => listRecordings({ mine: true }),
      contributeUrl: (version) => `/projects/${encodeURIComponent(id)}/contribute?base=${version}`,
      updateProject: (input) => updateProject(id, input),
    }),
    [id, viewerId],
  )
  // Skills sit outside the source: a fresh user object after re-sign-in must not reload the page.
  return <ProjectPage key={id} source={source} viewerSkills={user?.skills} />
}

export function DemoProjectRoute() {
  const source = useMemo<ProjectSource>(
    () => ({
      viewerId: DEMO_OWNER_ID,
      demoLabel: 'Demo project with made-up data. You are viewing as the owner; nothing is saved.',
      noAudio: true,
      load: async () => structuredClone(DEMO_PROJECT),
      setApproved: async () => {},
      recordingUrl: async () => {
        throw new Error('The demo has no recordings')
      },
    }),
    [],
  )
  // The demo plays nothing, but its page still asks for a player.
  return (
    <PlayerProvider>
      <header className="app-header">
        <div className="app-header-inner">
          <span className="app-name">
            <span className="logo-dot" aria-hidden="true" />
            Exquisite Chorus
          </span>
          <nav className="app-nav" aria-label="Account">
            <Link to="/signin">Sign in</Link>
          </nav>
        </div>
      </header>
      <ProjectPage source={source} />
      <CreditsFooter />
    </PlayerProvider>
  )
}
