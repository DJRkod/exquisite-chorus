// How a version's stems are named and played: the credit each stem shows
// ("Bass — Kai, mixed by Jo"), the mixer tracks and saved levels for the
// stems a version plays, the file names "Download all" saves, and what a new
// stem may be labelled. The contribute page, the project page and the new
// project page share these so a stem reads the same everywhere.
import type { AttachmentDto, FinishedMixDto, NewStem, Skill, StemDto, StemEditDto } from '@exquisite-chorus/shared'
import { isStudioWork, lengthWarnings } from '@exquisite-chorus/shared/stems'
import { visibleText } from '@exquisite-chorus/shared/text'
import { SKILLS, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { bytesFromUrl, type MixTrack, type TrackLevel } from '../recordings/mixer.ts'
import type { SaveAllFile } from '../recordings/download.ts'
import { pickedName, type PickedAudio, type PickedNamed, type PickedStem } from '../recordings/upload.ts'
import { audioExtension, formatDuration, listText } from './format.ts'

/** What a stem may play: every part except studio work, which describes work on other stems. */
export const STEM_PARTS: readonly Skill[] = SKILLS.filter((skill) => !isStudioWork(skill))

/** The nudge toward separate stems, shown under a stem that looks like a whole mix. */
export const SEPARATE_STEMS_HINT =
  'One file with several parts? Separate stems let others mix and replace each part. You can add them later with Edit stems.'

/** Whether a stem being sent or edited looks like a whole mix: it plays several parts, or is named as a mix. */
export function looksLikeMix(stem: { labels: readonly Skill[]; name?: string | null }): boolean {
  return stem.labels.length > 1 || /\bmix\b/i.test(stem.name ?? '')
}

/** What each kind of studio work did to a stem, as a verb for its credit. */
const DONE: Readonly<Record<string, string>> = { Production: 'produced', Mixing: 'mixed', Mastering: 'mastered' }

/** What a stem plays, e.g. "Bass", or "Shaker (Percussion)" when it has its own name. */
export function stemTitle(stem: Pick<StemDto, 'labels' | 'name'>): string {
  const parts = stem.labels.map(skillLabel).join(', ')
  return stem.name ? `${stem.name} (${parts})` : parts
}

/** A picked stem's name before it is sent: its parts (and name) once it has a part, else its file name. */
export function newStemLabel(picked: Pick<PickedStem, 'labels' | 'name'> & PickedNamed): string {
  return picked.labels.length > 0 ? stemTitle({ labels: [...picked.labels], name: picked.name?.trim() || null }) : pickedName(picked)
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

/** Every stem a version plays as mixer tracks, in order, each loaded through its playback URL and carrying its outline. */
export function stemTracks(
  node: { stems?: readonly StemDto[] },
  recordingUrl: (recordingId: string) => Promise<string>,
): MixTrack[] {
  return (node.stems ?? []).map((stem) => ({
    id: stemTrackId(stem.recordingId),
    label: stemCredit(stem),
    load: bytesFromUrl(() => recordingUrl(stem.recordingId)),
    outline: stem.outline ?? null,
    durationMs: stem.durationMs ?? null,
  }))
}

/** The saved volume and mute of each stem, keyed by its mixer track id. */
export function stemBalance(stems: readonly StemDto[]): Record<string, TrackLevel> {
  return Object.fromEntries(stems.map((stem) => [stemTrackId(stem.recordingId), { volume: stem.volume, muted: stem.muted }]))
}

/** A picked file and its length, e.g. "bass.wav · 1:51". */
export function fileLine(picked: PickedAudio): string {
  return [pickedName(picked), formatDuration(picked.durationMs)].filter(Boolean).join(' · ')
}

/**
 * Stems whose length differs markedly from the longest, one sentence each:
 * "Bass is 1:40 long, but the longest stem is 1:51." A sign they weren't
 * bounced from the first beat. Unknown lengths never warn.
 */
export function lengthNotes(items: readonly { label: string; durationMs?: number | null }[]): string[] {
  const longest = Math.max(0, ...items.map((item) => item.durationMs ?? 0))
  return lengthWarnings(items.map((item) => item.durationMs)).flatMap((warn, i) =>
    warn ? [`${items[i].label} is ${formatDuration(items[i].durationMs)} long, but the longest stem is ${formatDuration(longest)}.`] : [],
  )
}

/** One file of one upload list; index counts from 0. */
export interface UploadingFile {
  list: 'edit' | 'stem' | 'finishedMix' | 'file'
  index: number
  count: number
  percent: number
}

/** How far a send's upload got, e.g. "Uploading stem 2 of 3… 40%". */
export function uploadingText(upload: UploadingFile): string {
  const of = `${upload.index + 1} of ${upload.count}… ${upload.percent}%`
  if (upload.list === 'edit') return `Uploading edited stem ${of}`
  if (upload.list === 'stem') return `Uploading stem ${of}`
  if (upload.list === 'finishedMix') return `Uploading the finished mix… ${upload.percent}%`
  return `Uploading file ${of}`
}

/** A picked stem as the request names it, once uploaded: a blank name is left out. */
export function newStemRequest(picked: Pick<PickedStem, 'labels' | 'name'>, recordingId: string): NewStem {
  const name = visibleText(picked.name ?? '')
  return { recordingId, labels: picked.labels, ...(name ? { name } : {}) }
}

/** A stem's file name, in Download all's zip or downloaded on its own: "02 Bass - Kai.flac" for the stem at `index`. */
export function stemFileName(stem: StemDto, index: number): string {
  return `${String(index + 1).padStart(2, '0')} ${stemTitle(stem)} - ${stem.playerDisplayName ?? 'Someone'}${audioExtension(stem.contentType)}`
}

/** The finished mix's file name, in the zip or on its own. */
export function finishedMixFileName(mix: Pick<FinishedMixDto, 'contentType'>): string {
  return `Finished mix${audioExtension(mix.contentType)}`
}

/**
 * Everything "Download all" saves for a version, named for a DAW: each stem
 * it plays by order, part and player ("02 Bass - Kai.flac"), then the
 * finished mix, then the MIDI and text files under their own names, each
 * ending in the extension of its checked kind (.mid or .txt) so no file
 * unzips as something runnable.
 */
export function downloadFiles(
  node: { stems?: readonly StemDto[]; finishedMix?: FinishedMixDto | null; attachments?: readonly AttachmentDto[] },
  recordingUrl: (recordingId: string) => Promise<string>,
): SaveAllFile[] {
  const stems = (node.stems ?? []).map((stem, i) => ({
    name: stemFileName(stem, i),
    getUrl: () => recordingUrl(stem.recordingId),
  }))
  const { finishedMix } = node
  const mix = finishedMix
    ? [{ name: finishedMixFileName(finishedMix), getUrl: () => recordingUrl(finishedMix.recordingId) }]
    : []
  const files = (node.attachments ?? []).map((file) => ({
    name: attachmentName(file),
    getUrl: () => recordingUrl(file.id),
  }))
  return [...stems, ...mix, ...files]
}

/** An attachment's file name: its uploaded name, extension swapped for its kind's. */
function attachmentName(file: AttachmentDto): string {
  const ext = file.kind === 'midi' ? '.mid' : '.txt'
  const base = file.name?.replace(/\.[^.]*$/, '')
  return base ? base + ext : file.kind === 'midi' ? 'MIDI.mid' : 'Lyrics.txt'
}
