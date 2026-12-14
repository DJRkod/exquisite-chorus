// Typed fetch wrapper for the same-origin API (KTD2). Every response body is
// the server's { message, data } envelope; success resolves to data, failure
// rejects with an ApiError.
import type { VersionNode } from '../projects/types.ts'
import type {
  ApiEnvelope,
  ConfirmEmailRequest,
  ConfirmUploadRequest,
  ContributionDto,
  CreateContributionRequest,
  CreateUploadRequest,
  CreateProjectRequest,
  EditStemsRequest,
  CreateUploadResponse,
  DailyAllowanceDto,
  FinishedMixRequest,
  MusicianDto,
  MyContributionDto,
  PlaybackUrlResponse,
  ProjectDto,
  PublicUser,
  RecordingDto,
  RecordingSpaceDto,
  ResendConfirmationRequest,
  SignInRequest,
  SignUpRequest,
  SignUpResponse,
  StemLevel,
  UpdateBalanceRequest,
  UpdateProjectRequest,
  UpdateSkillsRequest,
  UpdateVersionNeedsRequest,
} from '@exquisite-chorus/shared'

import { INVALID_PROJECT_ID } from '@exquisite-chorus/shared/messages'

export const DEFAULT_TIMEOUT_MS = 15_000
/** Render's free tier can take most of a minute to wake from a cold start. */
export const HEALTH_TIMEOUT_MS = 90_000

export type ApiErrorKind = 'http' | 'network' | 'timeout'

export class ApiError extends Error {
  /** HTTP status, or 0 when no response arrived. */
  readonly status: number
  readonly kind: ApiErrorKind

  constructor(status: number, message: string, kind: ApiErrorKind) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.kind = kind
  }
}

export interface RequestOptions {
  timeoutMs?: number
}

async function readEnvelope<T>(response: Response): Promise<ApiEnvelope<T> | undefined> {
  try {
    return (await response.json()) as ApiEnvelope<T>
  } catch {
    return undefined
  }
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  { timeoutMs = DEFAULT_TIMEOUT_MS }: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const init: RequestInit = { method, credentials: 'same-origin', signal: controller.signal }
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body)
  }

  let response: Response
  try {
    response = await fetch(path, init)
  } catch {
    clearTimeout(timer)
    if (controller.signal.aborted) {
      throw new ApiError(0, 'The server took too long to answer', 'timeout')
    }
    throw new ApiError(0, "Couldn't reach the server. Check your connection.", 'network')
  }

  try {
    if (response.status === 204) return undefined as T
    const envelope = await readEnvelope<T>(response)
    if (!response.ok) {
      const message = typeof envelope?.message === 'string' ? envelope.message : `Request failed (${response.status})`
      throw new ApiError(response.status, message, 'http')
    }
    return envelope?.data as T
  } finally {
    clearTimeout(timer)
  }
}

export interface Health {
  db: string
}

export const getHealth = () => request<Health>('GET', '/api/health', undefined, { timeoutMs: HEALTH_TIMEOUT_MS })
/** The signed-in user, or null when nobody is signed in. */
export const getMe = () => request<PublicUser | null>('GET', '/api/auth/me')
/** Creates the account unconfirmed; it can be used once its emailed link is opened. */
export const signUp = (input: SignUpRequest) => request<SignUpResponse>('POST', '/api/auth/signup', input)
/** Confirms the address with the emailed token and the account's password, and signs in. */
export const confirmEmail = (token: string, password: string) =>
  request<PublicUser>('POST', '/api/auth/confirm-email', { token, password } satisfies ConfirmEmailRequest)
/** Asks for a new confirmation link; the answer is the same whether or not one is sent. */
export const resendConfirmation = (input: ResendConfirmationRequest) =>
  request<null>('POST', '/api/auth/resend-confirmation', input)
/** Replaces the skills and, always, the whole set of descriptions. */
export const updateSkills = (skills: UpdateSkillsRequest['skills'], skillNotes: NonNullable<UpdateSkillsRequest['skillNotes']>) =>
  request<PublicUser>('PATCH', '/api/auth/me', { skills, skillNotes })
export const signIn = (input: SignInRequest) => request<PublicUser>('POST', '/api/auth/login', input)
export const signOut = () => request<void>('POST', '/api/auth/logout')

const recordingPath = (id: string) => `/api/recordings/${encodeURIComponent(id)}`

export const listRecordings = (options: { mine?: boolean } = {}) =>
  request<RecordingDto[]>('GET', options.mine ? '/api/recordings?mine=true' : '/api/recordings')
export const createUpload = (input: CreateUploadRequest) =>
  request<CreateUploadResponse>('POST', '/api/recordings', input)
export const confirmUpload = (id: string, input: ConfirmUploadRequest) =>
  request<RecordingDto>('POST', `${recordingPath(id)}/confirm`, input)
export const getPlaybackUrl = (id: string) => request<PlaybackUrlResponse>('GET', `${recordingPath(id)}/playback-url`)
export const deleteRecording = (id: string) => request<void>('DELETE', recordingPath(id))
/** Saves a leftover recording to keep. */
export const keepRecording = (id: string) => request<RecordingDto>('POST', `${recordingPath(id)}/keep`)
/** The bytes the caller's saved recordings use, and the limit. */
export const getRecordingSpace = () => request<RecordingSpaceDto>('GET', '/api/recordings/space')
/** New projects and versions the caller may still publish today; uses none. */
export const getPublishAllowance = () => request<DailyAllowanceDto>('GET', '/api/limits/publish')

// Projects. The server routes are not built yet; these follow the paths
// shared/src/projects.ts anticipates, plus a proposed approval route.
const projectPath = (id: string) => `/api/projects/${encodeURIComponent(id)}`
const approvalPath = (id: string, version: number) => `${projectPath(id)}/contributions/${version}/approval`

/** Open projects; `matched` keeps those needing the caller's skills, excluding their own. */
export function listProjects({ matched, genre }: { matched?: boolean; genre?: string } = {}) {
  const query = [matched ? 'matched=true' : null, genre ? `genre=${encodeURIComponent(genre)}` : null]
    .filter(Boolean)
    .join('&')
  return request<ProjectDto[]>('GET', query ? `/api/projects?${query}` : '/api/projects')
}
export const getProject = (id: string) => request<ProjectDto>('GET', projectPath(id))

/** The project is not there: no such project, or an id that could never be one. */
export function isMissingProject(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 404 || (err.status === 400 && err.message === INVALID_PROJECT_ID))
}
export const listVersions = (id: string) => request<VersionNode[]>('GET', `${projectPath(id)}/contributions`)
export const listMyContributions = () => request<MyContributionDto[]>('GET', '/api/contributions?mine=true')
export const approveVersion = (id: string, version: number) => request<void>('PUT', approvalPath(id, version))
export const unapproveVersion = (id: string, version: number) => request<void>('DELETE', approvalPath(id, version))
/** Deletes a version and its files; only its author may, and only while nothing is built on it. */
export const deleteVersion = (id: string, version: number) =>
  request<void>('DELETE', `${projectPath(id)}/contributions/${version}`)
/** Owner only: deletes the project with every version and all their files. */
export const deleteProject = (id: string) => request<void>('DELETE', projectPath(id))
/** Replaces one version's needs; only that version's author may. */
export const setVersionNeeds = (id: string, version: number, input: UpdateVersionNeedsRequest) =>
  request<ContributionDto>('PUT', `${projectPath(id)}/contributions/${version}/needs`, input)
/** Saves the level of every stem a version plays; only that version's author may. */
export const saveBalance = (id: string, version: number, balance: StemLevel[]) =>
  request<VersionNode>('PUT', `${projectPath(id)}/contributions/${version}/balance`, { balance } satisfies UpdateBalanceRequest)
/** Relabels, replaces or adds a version's own stems; only that version's author may. */
export const editStems = (id: string, version: number, input: EditStemsRequest) =>
  request<VersionNode>('PUT', `${projectPath(id)}/contributions/${version}/stems`, input)
/** Attaches or replaces a version's finished mix, a confirmed recording of the author's; only that version's author may. */
export const setFinishedMix = (id: string, version: number, input: FinishedMixRequest) =>
  request<VersionNode>('PUT', `${projectPath(id)}/contributions/${version}/finished-mix`, input)
/** Removes a version's finished mix, so it plays its stems; only that version's author may. */
export const removeFinishedMix = (id: string, version: number) =>
  request<VersionNode>('DELETE', `${projectPath(id)}/contributions/${version}/finished-mix`)

// Projects (contract: docs/api.md, added with the projects API). The server attaches the
// confirmed recording `recordingId` as version 1.
export const createProject = (input: CreateProjectRequest) => request<ProjectDto>('POST', '/api/projects', input)
/** Owner only: changes the sent fields (null clears a tag) and replies with the updated project. */
export const updateProject = (id: string, input: UpdateProjectRequest) =>
  request<ProjectDto>('PATCH', projectPath(id), input)
/** The signed-in user's own projects, closed ones included. */
export const listMyProjects = () => request<ProjectDto[]>('GET', '/api/projects?mine=true')

/** Adds a version built on `baseVersion`; the reply carries its new version number. */
export const createContribution = (projectId: string, input: CreateContributionRequest) =>
  request<ContributionDto>('POST', `${projectPath(projectId)}/contributions`, input)

// Friends and musician discovery (contract: docs/friends-api.md).
export const searchMusicians = (search: string) =>
  request<MusicianDto[]>('GET', `/api/users?search=${encodeURIComponent(search)}`)
export const listFriends = () => request<MusicianDto[]>('GET', '/api/friends')
export const addFriend = (id: string) => request<MusicianDto>('POST', `/api/friends/${encodeURIComponent(id)}`)
export const removeFriend = (id: string) => request<void>('DELETE', `/api/friends/${encodeURIComponent(id)}`)
