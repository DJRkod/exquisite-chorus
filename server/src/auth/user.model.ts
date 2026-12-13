// User accounts. Email uniqueness is a real unique index (KTD13), and JSON
// serialization never includes the password hash. `skills` lists what the user
// plays or does, from the shared vocabulary; the feed matches it against
// project needs.
//
// `emailConfirmed` defaults to true, so accounts stored before email
// confirmation existed (which lack the field) read as confirmed with no
// migration. Only sign-up writes false. Queries for confirmed accounts must
// therefore spread CONFIRMED (`{ $ne: false }`), never match `true`.
import type { PublicUser, Skill } from '@exquisite-chorus/shared'
import { SKILL_NOTE_MAX, SKILLS } from '@exquisite-chorus/shared/vocabulary'
import { model, Schema, type HydratedDocument, type Types } from 'mongoose'
import { plainNotes } from '../notes.js'
import { textLimit } from '../text.js'

export const DISPLAY_NAME_MAX = 50

export interface UserFields {
  email: string
  displayName: string
  passwordHash: string
  skills: Skill[]
  /** Typed descriptions of Other entries in `skills`, keyed by entry. */
  skillNotes?: Map<string, string>
  /** One-way saved collaborators; never exposed by the account DTO. */
  friendIds: Types.ObjectId[]
  /** False from sign-up until the emailed link is used; missing (true) on older accounts. */
  emailConfirmed: boolean
  /** The current confirmation link. Only its hash is stored; a new link overwrites it. */
  emailConfirmation?: EmailConfirmation
}

export interface EmailConfirmation {
  /** SHA-256 of the emailed token, base64url. */
  tokenHash: string
  expiresAt: Date
  sentAt: Date
}

const emailConfirmationSchema = new Schema<EmailConfirmation>(
  {
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    sentAt: { type: Date, required: true },
  },
  { _id: false },
)

const userSchema = new Schema<UserFields>(
  {
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    displayName: { type: String, required: true, trim: true, validate: textLimit(DISPLAY_NAME_MAX, { required: true }) },
    passwordHash: { type: String, required: true },
    skills: { type: [String], enum: [...SKILLS], default: [] },
    skillNotes: { type: Map, of: { type: String, trim: true, validate: textLimit(SKILL_NOTE_MAX) } },
    friendIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    emailConfirmed: { type: Boolean, default: true },
    emailConfirmation: { type: emailConfirmationSchema, default: undefined },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret): PublicUser => ({
        id: String(ret._id),
        email: ret.email,
        displayName: ret.displayName,
        // `?? []` covers documents created before the field existed.
        skills: ret.skills ?? [],
        skillNotes: plainNotes(ret.skillNotes),
      }),
    },
  },
)

userSchema.index({ 'emailConfirmation.tokenHash': 1 }, { sparse: true })

/** Query filter for confirmed accounts, including those stored before the field existed. */
export const CONFIRMED = { emailConfirmed: { $ne: false } } as const

export const User = model<UserFields>('User', userSchema)

export type UserDocument = HydratedDocument<UserFields>

export function toPublicUser(user: UserDocument): PublicUser {
  return user.toJSON() as unknown as PublicUser
}
