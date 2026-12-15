import type { FinishedMixRequest, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { LEVEL_FIELDS, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { forwardRef } from 'react'
import ExquisiteBadge from '../components/ExquisiteBadge.tsx'
import HeldWaveform, { type HeldWaveformProps } from '../components/HeldWaveform.tsx'
import { Icon, SkillIcon } from '../components/Icon.tsx'
import { LEVEL_LABELS, levelText } from '../components/levels.ts'
import FileDownload from './FileDownload.tsx'
import FinishedMixEditor from './FinishedMixEditor.tsx'
import { approvedLabel, noAudioNote, timeAgo, who } from './format.ts'
import { stemCredit, stemFileName } from './stems.ts'
import type { VersionNode } from './types.ts'
import VersionAttachments from './VersionAttachments.tsx'
import VersionNeedsEditor from './VersionNeedsEditor.tsx'
import type { MixPart } from './versionTree.ts'

export type PlayState = 'idle' | 'loading' | 'playing'

export interface VersionCardProps {
  node: VersionNode
  isRoot: boolean
  exquisite: boolean
  parentVersion: number | null
  childCount: number
  ownerName: string | null
  isOwner: boolean
  approvePending: boolean
  playState: PlayState
  downloading: boolean
  /** How far "Download all" got: the file it is fetching, counted from 0. */
  downloadProgress?: { index: number; count: number } | null
  /** What Play plays on a version with both a finished mix and stems. */
  listening?: 'finishedMix' | 'stems'
  /** Present when the version has both a finished mix and stems: switches between them. */
  onSwitchListening?: () => void
  /** Present only for the version's author: opens Edit stems, which the page shows below the tree. */
  onEditStems?: () => void
  /** True while Edit stems is open for this version. */
  editingStems?: boolean
  /** The Edit stems button, which gets focus back when the editor closes. */
  editStemsRef?: React.Ref<HTMLButtonElement>
  /** Present only for the version's author: attaches or replaces its finished mix. */
  onSaveFinishedMix?: (input: FinishedMixRequest) => Promise<void>
  /** Present only for the version's author, when it has a finished mix. */
  onRemoveFinishedMix?: () => Promise<void>
  /** A result or error to show on the card, e.g. "Couldn't approve v3." */
  message: string | null
  onTogglePlay: () => void
  onDownload: () => void
  /** Stops a running "Download all". */
  onCancelDownload?: () => void
  /** A URL to fetch a recording's bytes from, for the version's MIDI and text files. */
  recordingUrl: (recordingId: string) => Promise<string>
  /** The waveform of what Play plays; absent when it has no outline or no audio. */
  waveform?: HeldWaveformProps
  /** True when no audio stands behind the version (the demo), so nothing offers to play or download it. */
  noAudio?: boolean
  /** Absent when this project cannot take a new part (the demo). */
  onAddPart?: () => void
  onToggleApprove: () => void
  /** The parts already in this version's mix. */
  elements: MixPart[]
  /** Present only for the version's author. */
  onSaveNeeds?: (needs: Skill[], needNotes: SkillNotes) => Promise<void>
  /**
   * Present for the author of a version other than the original, and for the
   * owner on the original. A later version can go only while nothing is built
   * on it, and otherwise the card says why; the original takes the whole
   * project with it, so it always offers Delete project.
   */
  onDelete?: () => void
  deletePending: boolean
  /** The card's heading, focused after a delete moves the reader here. */
  headingRef?: React.Ref<HTMLHeadingElement>
  className?: string
  style?: React.CSSProperties
}

/**
 * The open version in full: details, its stems and finished mix, its MIDI and
 * text files, Play and Download all, and the owner's Approve. It plays its
 * finished mix or its stems (a version made before stems plays its full mix as
 * one) and downloads everything as one zip. A version without audio has no
 * Play or Download, and says what it carries instead.
 */
const VersionCard = forwardRef<HTMLElement, VersionCardProps>(function VersionCard(props, ref) {
  const { node, isRoot, parentVersion, childCount, ownerName, isOwner, playState } = props
  const v = `v${node.version}`
  const stems = node.stems ?? []
  const finishedMix = node.finishedMix ?? null
  const noRecording = props.noAudio || (stems.length === 0 && !finishedMix)
  const attachments = node.attachments ?? []
  const progress = props.downloadProgress
  let downloadText = 'Download all'
  if (props.downloading) downloadText = progress ? `Downloading ${progress.index + 1} of ${progress.count}…` : 'Downloading…'
  const meta = [
    timeAgo(node.createdAt),
    parentVersion !== null ? `built on v${parentVersion}` : null,
    childCount ? `${childCount} built on this` : null,
  ].filter(Boolean)

  return (
    <article
      ref={ref}
      className={`version-card${node.approved ? ' approved' : ''}${props.className ? ` ${props.className}` : ''}`}
      style={props.style}
      aria-label={`Open version: ${v}`}
    >
      <div className="vc-line1">
        <span className="vc-num">{v}</span>
        {isRoot && <span className="badge start">Original</span>}
        {node.approved && (
          <span className="badge">{approvedLabel(ownerName)}</span>
        )}
        {props.exquisite && <ExquisiteBadge />}
      </div>
      <h3 ref={props.headingRef} tabIndex={-1}>
        {who(node)}
        {isRoot ? '’s original' : ''}
      </h3>
      <p className="vc-meta">{meta.join(' · ')}</p>
      <dl className="vc-levels" aria-label="How it was made">
        {LEVEL_FIELDS.map((field) => (
          <div key={field}>
            <dt>{LEVEL_LABELS[field]}</dt>
            <dd className={node[field] ? undefined : 'vc-unstated'}>{levelText(node[field])}</dd>
          </div>
        ))}
      </dl>
      {props.elements.length ? (
        <div className="vc-mix">
          <p className="label" id={`vc-mix-${node.version}`}>
            In this mix
          </p>
          <ul className="chips" aria-labelledby={`vc-mix-${node.version}`}>
            {props.elements.map(({ skill, own }) => (
              <li key={skill} className="chip static">
                <SkillIcon skill={skill} />
                {own ? (
                  <>
                    + {skillLabel(skill)}
                    <span className="visually-hidden"> (added in {v})</span>
                  </>
                ) : (
                  skillLabel(skill)
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {stems.length > 0 && (
        <div className="vc-stems">
          <p className="label" id={`vc-stems-${node.version}`}>
            Stems
          </p>
          <ul aria-labelledby={`vc-stems-${node.version}`}>
            {stems.map((stem, i) => (
              <li key={stem.recordingId}>
                <span className="vc-file-row">
                  <span className="vc-file-row-text">{stemCredit(stem)}</span>
                  {!props.noAudio && (
                    <>
                      {' '}
                      <FileDownload recordingId={stem.recordingId} fileName={stemFileName(stem, i)} recordingUrl={props.recordingUrl} />
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {props.onEditStems && (
        <div className="vc-row">
          <button
            ref={props.editStemsRef}
            type="button"
            className="btn"
            aria-expanded={props.editingStems ?? false}
            aria-controls={props.editingStems ? `stems-editor-${node.version}` : undefined}
            onClick={props.onEditStems}
          >
            Edit stems
          </button>
          {props.editingStems && <p className="vc-hint">Editing the stems of {v} below.</p>}
        </div>
      )}
      {(finishedMix || props.onSaveFinishedMix) && (
        <FinishedMixEditor
          key={`finished-${node.version}`}
          version={node.version}
          finishedMix={finishedMix}
          recordingUrl={props.noAudio ? undefined : props.recordingUrl}
          onSave={props.onSaveFinishedMix}
          onRemove={props.onRemoveFinishedMix}
        />
      )}
      <VersionNeedsEditor
        key={node.version}
        version={node.version}
        needs={node.needs ?? []}
        needNotes={node.needNotes ?? {}}
        onSave={props.onSaveNeeds}
      />
      {node.note && <p className="vc-note">{node.note}</p>}
      <VersionAttachments attachments={attachments} recordingUrl={props.recordingUrl} />
      {props.waveform && !noRecording && <HeldWaveform className="vc-wave" compact {...props.waveform} />}

      <div className="vc-actions">
        {props.onAddPart && (
          <button type="button" className="btn primary" onClick={props.onAddPart}>
            Add your part on top of {v}
          </button>
        )}
        <div className="vc-row">
          {!noRecording && (
            <>
              <button
                type="button"
                className="btn"
                onClick={props.onTogglePlay}
                aria-busy={playState === 'loading' || undefined}
              >
                {playState !== 'loading' && <Icon name={playState === 'playing' ? 'pause' : 'play'} />}
                {playState === 'playing' ? `Pause ${v}` : playState === 'loading' ? 'Loading…' : `Play ${v}`}
              </button>
              {props.onSwitchListening && (
                <button type="button" className="btn" onClick={props.onSwitchListening}>
                  {props.listening === 'stems' ? 'Switch to finished mix' : 'Switch to stems'}
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={props.onDownload}
                disabled={props.downloading}
                aria-busy={props.downloading || undefined}
              >
                {downloadText}
              </button>
              {props.downloading && props.onCancelDownload && (
                <button type="button" className="btn" onClick={props.onCancelDownload}>
                  Cancel download
                </button>
              )}
            </>
          )}
          {/* The original is the owner's own track, so there is nothing to
              approve; one approved before this rule can still be unapproved. */}
          {isOwner && (!isRoot || node.approved) && (
            // aria-disabled, not disabled: a disabled button drops keyboard
            // focus to the page, and this one changes label as it toggles.
            <button
              type="button"
              className="btn approve"
              aria-pressed={!!node.approved}
              onClick={props.approvePending ? undefined : props.onToggleApprove}
              aria-disabled={props.approvePending || undefined}
              aria-busy={props.approvePending || undefined}
            >
              {node.approved ? `Unapprove ${v}` : `Approve ${v}`}
            </button>
          )}
          {props.onDelete && (isRoot || !childCount) && (
            <button
              type="button"
              className="btn"
              onClick={props.deletePending ? undefined : props.onDelete}
              aria-disabled={props.deletePending || undefined}
              aria-busy={props.deletePending || undefined}
            >
              {props.deletePending ? 'Deleting…' : isRoot ? 'Delete project' : `Delete ${v}`}
            </button>
          )}
        </div>
        {props.onDelete && !isRoot && childCount > 0 && (
          <p className="vc-hint">Someone has built on {v}, so you can’t delete it.</p>
        )}
        {noRecording && !props.noAudio && <p className="vc-hint">{noAudioNote(attachments)}</p>}
        {props.message && <p className="vc-message">{props.message}</p>}
      </div>
    </article>
  )
})

export default VersionCard
