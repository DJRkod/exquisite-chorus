import type { Skill, SkillNotes } from './vocabulary.js'

/** A discoverable musician. Private account fields are deliberately omitted. */
export interface MusicianDto {
  id: string
  displayName: string
  skills: Skill[]
  skillNotes: SkillNotes
}

/** The most musicians one search returns. A full page may mean more matched. */
export const MUSICIAN_SEARCH_LIMIT = 25
