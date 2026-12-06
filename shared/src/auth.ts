// Auth request and response shapes for /api/auth/*.
import type { Skill, SkillNotes } from './vocabulary.js'

/** A user as the API returns it. Never carries the password hash. */
export interface PublicUser {
  id: string
  email: string
  displayName: string
  /** What the user plays or does, from the shared vocabulary. */
  skills: Skill[]
  /** Typed descriptions of the user's Other entries; empty when none. */
  skillNotes: SkillNotes
}

/** POST /api/auth/signup body. Skills are picked on the sign-up form. */
export interface SignUpRequest {
  email: string
  password: string
  displayName: string
  skills?: Skill[]
  /** Descriptions for chosen Other entries; omit when there are none. */
  skillNotes?: SkillNotes
}

/** POST /api/auth/login body. */
export interface SignInRequest {
  email: string
  password: string
}

/** PATCH /api/auth/me body. Replaces the signed-in user's skills; at least one. */
export interface UpdateSkillsRequest {
  skills: Skill[]
  /** When sent, replaces every description; when omitted, descriptions of kept entries stay. */
  skillNotes?: SkillNotes
}
