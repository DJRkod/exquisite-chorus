import type { AttachmentDto, ProjectDto, RecordingDto, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { visibleText } from '@exquisite-chorus/shared/text'
import { OTHER, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { bytesFromUrl, type MixTrack } from '../recordings/mixer.ts'
import type { VersionNode } from './types.ts'

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** "6 hours ago", "yesterday", "4 days ago", or a date for anything older than a month. */
export function timeAgo(iso: string, now = Date.now()): string {
  const ms = now - Date.parse(iso)
  if (!Number.isFinite(ms)) return ''
  if (ms < HOUR) return 'just now'
  if (ms < DAY) {
    const h = Math.floor(ms / HOUR)
    return h === 1 ? 'an hour ago' : `${h} hours ago`
  }
  const d = Math.floor(ms / DAY)
  if (d === 1) return 'yesterday'
  if (d < 31) return `${d} days ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

/** m:ss, or null when the length is unknown. Anything shorter than a second but not empty shows as 0:01. */
export function formatDuration(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return null
  const total = ms > 0 ? Math.max(1, Math.round(ms / 1000)) : 0
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * "Vocals", "Vocals or Bass", "Vocals, Bass or Drums": a list in running
 * text, with commas and the last two joined by `word`.
 */
export function listText(items: readonly string[], word: 'and' | 'or'): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1)}`
}

/**
 * A skill as shown (see skillLabel) with its typed description: "Other
 * strings · cello" on a chip, or "Other strings (cello)" in running text.
 */
export function withNote(name: string, note: string | null | undefined, form: 'chip' | 'plain' = 'chip'): string {
  const label = skillLabel(name)
  if (!note) return label
  return form === 'chip' ? `${label} · ${note}` : `${label} (${note})`
}

/**
 * Skills as shown, one label per description (see withNote): "Other strings
 * (viola)" and "Other strings (contrabass)" for one entry with two, and the
 * bare label for a skill with none.
 */
export function describedSkills(skills: readonly Skill[], notes: SkillNotes | undefined, form: 'chip' | 'plain' = 'chip'): string[] {
  return skills.flatMap((skill) => {
    const list = notes?.[skill] ?? []
    return list.length ? list.map((note) => withNote(skill, note, form)) : [withNote(skill, null, form)]
  })
}

/**
 * Descriptions ready to send: trimmed, blank ones dropped, a repeat under one
 * entry (ignoring case) kept once, and an entry left with none dropped.
 */
export function filledNotes(notes: SkillNotes): SkillNotes {
  return Object.fromEntries(
    Object.entries(notes).flatMap(([entry, list]) => {
      const kept: string[] = []
      for (const text of list ?? []) {
        const shown = visibleText(text)
        if (shown && !kept.some((k) => k.toLowerCase() === shown.toLowerCase())) kept.push(shown)
      }
      return kept.length ? [[entry, kept]] : []
    }),
  ) as SkillNotes
}

/** Genres or moods as shown: the typed text in place of "Other" when there is some. */
export function customTags(tags: readonly string[], note: string | null | undefined): string[] {
  const text = visibleText(note ?? '')
  return tags.map((tag) => (tag === OTHER && text ? text : tag))
}

/** "Genre: Rock" or "Genres: Folk, Ambient", or null for none. */
function tagGroup(one: string, many: string, tags: readonly string[]): string | null {
  if (tags.length === 0) return null
  return `${tags.length === 1 ? one : many}: ${tags.join(', ')}`
}

/**
 * BPM, key, then the genres and the moods each under its own label, so the
 * two can be told apart; a custom genre or mood shows in place of "Other".
 */
export function projectTagList(project: ProjectDto): string[] {
  const tags = [
    project.bpm !== null ? `${project.bpm} BPM` : null,
    project.musicalKey,
    tagGroup('Genre', 'Genres', customTags(project.genres, project.genreNote)),
    tagGroup('Mood', 'Moods', customTags(project.moods, project.moodNote)),
  ]
  return tags.filter((tag): tag is string => !!tag)
}

/** e.g. "92 BPM · G major · Genre: Rock · Mood: Mellow", or null when the project has no tags. */
export function projectTags(project: ProjectDto): string | null {
  return projectTagList(project).join(' · ') || null
}

export const who = (node: VersionNode) => node.contributorDisplayName ?? 'Someone'

/** A version as a mixer track, or null when it has no recording to play. */
export function versionTrack(node: VersionNode, recordingUrl: (recordingId: string) => Promise<string>): MixTrack | null {
  const { recordingId } = node
  if (!recordingId) return null
  return {
    id: `version:${node.version}`,
    label: `v${node.version} · ${who(node)}`,
    load: bytesFromUrl(() => recordingUrl(recordingId)),
    outline: node.recordingOutline ?? null,
    durationMs: node.recordingDurationMs ?? null,
  }
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/wave': '.wav',
  'audio/vnd.wave': '.wav',
  'audio/flac': '.flac',
  'audio/x-flac': '.flac',
  'audio/aiff': '.aif',
  'audio/x-aiff': '.aif',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/ogg': '.ogg',
  'audio/webm': '.webm',
}

/** The file extension for an audio type, e.g. ".flac" for "audio/flac", or "" when unknown. */
export function audioExtension(contentType: string | null | undefined): string {
  const type = contentType?.split(';')[0].trim().toLowerCase() ?? ''
  return EXTENSIONS[type] ?? ''
}

/** "Approved by Maya Chen", or just "Approved" when the owner's name is unknown. */
export const approvedLabel = (ownerName: string | null) => (ownerName ? `Approved by ${ownerName}` : 'Approved')

/** What a version added, e.g. "+ Bass, Other strings". */
export const addedText = (skills: readonly string[]) => `+ ${skills.map(skillLabel).join(', ')}`

/** The dot's accessible name, e.g. "v3 by Jordan Hale, adds Drums, approved". */
export function versionLabel(node: VersionNode, isRoot: boolean): string {
  const parts = [`v${node.version} by ${who(node)}`]
  if (node.skillsAdded?.length) parts.push(`adds ${listText(node.skillsAdded.map(skillLabel), 'and')}`)
  if (node.approved) parts.push('approved')
  if (isRoot) parts.push('the original')
  return parts.join(', ')
}

/** Why a version without an audio mix has no Play: what it carries instead. */
export function noAudioNote(attachments: readonly Pick<AttachmentDto, 'kind'>[]): string {
  const midi = attachments.some((a) => a.kind === 'midi')
  const text = attachments.some((a) => a.kind === 'text')
  if (midi && text) return 'MIDI and lyrics'
  if (midi) return 'MIDI only'
  if (text) return 'Lyrics only'
  return 'No recording yet'
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** A date and time as the recording lists show it, or the raw text when it isn't a date. */
export function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date)
}

/** A recording's file name, or its date when it has none. */
export function recordingLabel(rec: Pick<RecordingDto, 'name' | 'createdAt'>): string {
  return rec.name || `Recording from ${formatDate(rec.createdAt)}`
}
