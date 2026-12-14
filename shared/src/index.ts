// API payload types shared by client and server.
// Types only: this package has no build step and no runtime code, so consumers
// must use `import type { ... } from '@exquisite-chorus/shared'`.

/** Every API response body has this shape. */
export interface ApiEnvelope<T> {
  message: string
  data: T
}

export type {
  ConfirmEmailRequest,
  PublicUser,
  ResendConfirmationRequest,
  SignInRequest,
  SignUpRequest,
  SignUpResponse,
  UpdateSkillsRequest,
} from './auth.js'
export type { MusicianDto } from './friends.js'
export type { DailyAllowanceDto } from './limits.js'
export type {
  ConfirmUploadRequest,
  CreateUploadRequest,
  CreateUploadResponse,
  AttachmentKind,
  PlaybackUrlResponse,
  RecordingDto,
  RecordingKind,
  RecordingSpaceDto,
  RecordingStatus,
  RecordingUse,
} from './recordings.js'
export type {
  AttachmentDto,
  ContributionDto,
  ContributionLevels,
  CreateContributionRequest,
  CreateProjectRequest,
  EditStemsRequest,
  FinishedMixDto,
  FinishedMixRequest,
  MyContributionDto,
  ProjectDto,
  ProjectStatus,
  StemDto,
  StemEditDto,
  TagOptionsDto,
  UpdateBalanceRequest,
  UpdateProjectRequest,
  UpdateVersionNeedsRequest,
} from './projects.js'
export type { BaseStemChoice, NewStem, StemEdit, StemEditChoice, StemEntry, StemLevel } from './stems.js'
// The vocabulary's runtime lists (SKILLS, GENRES, ...) are NOT re-exported
// here: the root entry stays types-only. Import values from
// '@exquisite-chorus/shared/vocabulary' instead.
export type {
  AiLevel,
  EffectsLevel,
  Genre,
  LevelField,
  Mood,
  MusicalKey,
  PostProcessingLevel,
  Skill,
  SkillNotes,
} from './vocabulary.js'
