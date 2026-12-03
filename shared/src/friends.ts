import type { Skill } from './vocabulary.js'

/** A discoverable musician. Private account fields are deliberately omitted. */
export interface MusicianDto {
  id: string
  displayName: string
  skills: Skill[]
}
