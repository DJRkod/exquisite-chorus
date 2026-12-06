import type { AttachmentDto, ProjectDto, SkillNotes } from '@exquisite-chorus/shared'
import { visibleText } from '@exquisite-chorus/shared/text'
import { OTHER } from '@exquisite-chorus/shared/vocabulary'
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

/** m:ss, or null when the length is unknown. */
export function formatDuration(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return null
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * A name with its typed description: "Other Strings · cello" on a chip, or
 * "Other Strings (cello)" in running text. A name without one is unchanged.
 */
export function withNote(name: string, note: string | null | undefined, form: 'chip' | 'plain' = 'chip'): string {
  if (!note) return name
  return form === 'chip' ? `${name} · ${note}` : `${name} (${note})`
}

/** Descriptions with blank ones dropped and the rest trimmed, ready to send. */
export function filledNotes(notes: SkillNotes): SkillNotes {
  return Object.fromEntries(
    Object.entries(notes).flatMap(([entry, text]) => {
      const shown = visibleText(text ?? '')
      return shown ? [[entry, shown]] : []
    }),
  ) as SkillNotes
}

/** Genres or moods as shown: the typed text in place of "Other" when there is some. */
export function customTags(tags: readonly string[], note: string | null | undefined): string[] {
  const text = visibleText(note ?? '')
  return tags.map((tag) => (tag === OTHER && text ? text : tag))
}

/** BPM, key, every genre and every mood, with a custom genre or mood in place of "Other". */
export function projectTagList(project: ProjectDto): string[] {
  const tags = [
    project.bpm !== null ? `${project.bpm} BPM` : null,
    project.musicalKey,
    ...customTags(project.genres, project.genreNote),
    ...customTags(project.moods, project.moodNote),
  ]
  return tags.filter((tag): tag is string => !!tag)
}

/** e.g. "92 BPM · G major · Rock", or null when the project has no tags. */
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
  }
}

export const firstName = (name: string) => name.split(' ')[0]

/** "Approved by Maya", or just "Approved" when the owner's name is unknown. */
export const approvedLabel = (ownerName: string | null) =>
  ownerName ? `Approved by ${firstName(ownerName)}` : 'Approved'

/** The dot's accessible name, e.g. "v3 by Jordan Hale, adds Drums, approved". */
export function versionLabel(node: VersionNode, isRoot: boolean): string {
  const parts = [`v${node.version} by ${who(node)}`]
  if (node.skillsAdded?.length) parts.push(`adds ${node.skillsAdded.join(' and ')}`)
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
