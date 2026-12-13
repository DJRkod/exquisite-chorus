// How a version's stems are named and played: the credit each stem shows
// ("Bass — Kai, mixed by Jo"), the mixer tracks and saved levels for the
// stems a version plays, the file names "Download all" saves, and what a new
// stem may be labelled. The contribute page, the project page and the new
// project page share these so a stem reads the same everywhere.
import type { AttachmentDto, FinishedMixDto, Skill, StemDto, StemEditDto } from '@exquisite-chorus/shared'
import { isStudioWork } from '@exquisite-chorus/shared/stems'
import { SKILLS, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import type { TrackLevel } from '../components/Mixer.tsx'
import { bytesFromUrl, type MixTrack } from '../recordings/mixer.ts'
import type { SaveAllFile } from '../recordings/download.ts'
import type { PickedAudio } from '../recordings/upload.ts'
import { audioExtension, formatDuration, listText } from './format.ts'

/** What a stem may play: every part except studio work, which describes work on other stems. */
export const STEM_PARTS: readonly Skill[] = SKILLS.filter((skill) => !isStudioWork(skill))

/** What each kind of studio work did to a stem, as a verb for its credit. */
const DONE: Readonly<Record<string, string>> = { Production: 'produced', Mixing: 'mixed', Mastering: 'mastered' }

/** What a stem plays, e.g. "Bass", or "Shaker (Percussion)" when it has its own name. */
export function stemTitle(stem: Pick<StemDto, 'labels' | 'name'>): string {
  const parts = stem.labels.map(skillLabel).join(', ')
  return stem.name ? `${stem.name} (${parts})` : parts
}

/** A picked stem's name before it is sent: its parts (and name) once it has a part, else its file name. */
export function newStemLabel(picked: { labels: readonly Skill[]; name?: string; file: { name: string } }): string {
  return picked.labels.length > 0 ? stemTitle({ labels: [...picked.labels], name: picked.name?.trim() || null }) : picked.file.name
}

/** One edit in a credit, e.g. "mixed by Jo"; a tag that isn't studio work reads as "edited". */
function editCredit(edit: StemEditDto): string {
  const verbs = [...new Set(edit.tags.map((tag) => DONE[tag] ?? 'edited'))]
  return `${listText(verbs, 'and')} by ${edit.editorDisplayName ?? 'someone'}`
}

/** "Bass — Kai", then each edit in order: "Bass — Kai, mixed by Jo". */
export function stemCredit(stem: StemDto): string {
  return [`${stemTitle(stem)} — ${stem.playerDisplayName ?? 'Someone'}`, ...stem.edits.map(editCredit)].join(', ')
}

/** The mixer track id of a saved stem. */
export const stemTrackId = (recordingId: string) => `stem:${recordingId}`

/** Every stem a version plays as mixer tracks, in order, each loaded through its playback URL. */
export function stemTracks(
  node: { stems?: readonly StemDto[] },
  recordingUrl: (recordingId: string) => Promise<string>,
): MixTrack[] {
  return (node.stems ?? []).map((stem) => ({
    id: stemTrackId(stem.recordingId),
    label: stemCredit(stem),
    load: bytesFromUrl(() => recordingUrl(stem.recordingId)),
  }))
}

/** The saved volume and mute of each stem, keyed by its mixer track id. */
export function stemBalance(stems: readonly StemDto[]): Record<string, TrackLevel> {
  return Object.fromEntries(stems.map((stem) => [stemTrackId(stem.recordingId), { volume: stem.volume, muted: stem.muted }]))
}

/** A picked file and its length, e.g. "bass.wav · 1:51". */
export function fileLine(picked: PickedAudio): string {
  return [picked.file.name, formatDuration(picked.durationMs)].filter(Boolean).join(' · ')
}

/**
 * Everything "Download all" saves for a version, named for a DAW: each stem
 * it plays by order, part and player ("02 Bass - Kai.flac"), then the
 * finished mix, then the MIDI and text files under their own names.
 */
export function downloadFiles(
  node: { stems?: readonly StemDto[]; finishedMix?: FinishedMixDto | null; attachments?: readonly AttachmentDto[] },
  recordingUrl: (recordingId: string) => Promise<string>,
): SaveAllFile[] {
  const stems = (node.stems ?? []).map((stem, i) => ({
    name: `${String(i + 1).padStart(2, '0')} ${stemTitle(stem)} - ${stem.playerDisplayName ?? 'Someone'}${audioExtension(stem.contentType)}`,
    getUrl: () => recordingUrl(stem.recordingId),
  }))
  const { finishedMix } = node
  const mix = finishedMix
    ? [{ name: `Finished mix${audioExtension(finishedMix.contentType)}`, getUrl: () => recordingUrl(finishedMix.recordingId) }]
    : []
  const files = (node.attachments ?? []).map((file) => ({
    name: file.name ?? (file.kind === 'midi' ? 'MIDI.mid' : 'Lyrics.txt'),
    getUrl: () => recordingUrl(file.id),
  }))
  return [...stems, ...mix, ...files]
}
