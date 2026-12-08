// The project page's view of a version. The server's ContributionDto has no
// parent or approval yet; these optional fields are the contract the client
// proposes for /api/projects/:id/contributions. Until they arrive, a version
// with no parent is treated as built on the one numbered below it.
import type { ContributionDto, ProjectDto, RecordingDto, Skill, SkillNotes, UpdateProjectRequest } from '@exquisite-chorus/shared'

export interface VersionNode extends ContributionDto {
  /** The version this one was built on; null or absent for "the one before". */
  parentVersion?: number | null
  /** Whether the project owner has approved this version. */
  approved?: boolean
  /** What this version added, e.g. ['Bass']. */
  skillsAdded?: Skill[]
}

export interface ProjectData {
  project: ProjectDto
  versions: VersionNode[]
}

/** Where the page gets its data and sends approvals: the real API or the demo. */
export interface ProjectSource {
  /** The signed-in user (or the demo viewer); owner controls show when it matches project.ownerId. */
  viewerId: string | null
  /** Label shown above the page when the data is not real. */
  demoLabel?: string
  load: (signal: AbortSignal) => Promise<ProjectData>
  setApproved: (version: number, approved: boolean) => Promise<void>
  /**
   * Saves a version's needs and returns what was stored; absent when the source
   * cannot save them (the demo), so no editor shows.
   */
  setVersionNeeds?: (version: number, needs: Skill[], needNotes: SkillNotes) => Promise<ContributionDto>
  /** A playable/downloadable URL for a recording. */
  recordingUrl: (recordingId: string) => Promise<string>
  /** The viewer's own recordings, offered in the mixer; absent when there are none to offer (the demo). */
  myRecordings?: () => Promise<RecordingDto[]>
  /** Where to send a new part built on this version; absent when the source cannot take one (the demo). */
  contributeUrl?: (version: number) => string
  /** Deletes the viewer's own version; absent when the source cannot delete one (the demo). */
  deleteVersion?: (version: number) => Promise<void>
  /** Deletes the whole project, the owner's original and every version on it; absent when the source cannot (the demo). */
  deleteProject?: () => Promise<void>
  /** Saves the owner's changes to the project; absent when the source cannot save them (the demo). */
  updateProject?: (input: UpdateProjectRequest) => Promise<ProjectDto>
}

/** Navigation state My projects receives after the project page deletes a project. */
export type DeletedProjectState = { deletedProject: string }
