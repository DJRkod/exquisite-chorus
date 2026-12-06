// The inputs for a project's details, shared by New Project and Edit project:
// title, BPM, key, genres, moods and the note to contributors. Anything a form
// adds of its own (New Project's needs and levels) goes in `children`, which
// renders just before the note.
import { limitText } from '@exquisite-chorus/shared/text'
import { GENRES, KEY_MODES, KEY_NOTE_NAMES, MOODS } from '@exquisite-chorus/shared/vocabulary'
import type { ReactNode } from 'react'
import TagPicker from '../components/TagPicker.tsx'
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  type KeyMode,
  type ProjectDetailErrors,
  type ProjectDetails,
} from './projectDetails.ts'
import './projectDetails.css'

interface Props {
  /** Prefix for element ids; must be unique on the page. */
  id: string
  value: ProjectDetails
  onChange: (change: Partial<ProjectDetails>) => void
  errors: ProjectDetailErrors
  children?: ReactNode
}

export default function ProjectDetailsFields({ id, value, onChange, errors, children }: Props) {
  return (
    <>
      <label htmlFor={`${id}-title`}>Title</label>
      <input
        id={`${id}-title`}
        value={value.title}
        aria-invalid={errors.title ? true : undefined}
        aria-describedby={errors.title ? `${id}-title-error` : undefined}
        onChange={(e) => onChange({ title: limitText(e.target.value, value.title, TITLE_MAX) })}
      />
      {errors.title && (
        <p id={`${id}-title-error`} className="form-error">
          {errors.title}
        </p>
      )}

      <div className="pd-tags">
        <div>
          <label htmlFor={`${id}-bpm`}>BPM</label>
          <input
            id={`${id}-bpm`}
            // Text, not type="number": a number input hides text it can't
            // read (1e, -) as an empty value, so the error would be skipped.
            inputMode="numeric"
            value={value.bpm}
            aria-invalid={errors.bpm ? true : undefined}
            aria-describedby={errors.bpm ? `${id}-bpm-error` : undefined}
            onChange={(e) => onChange({ bpm: e.target.value })}
          />
          {errors.bpm && (
            <p id={`${id}-bpm-error`} className="form-error">
              {errors.bpm}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={`${id}-key`}>Key</label>
          <div className="pd-key">
            <select id={`${id}-key`} value={value.keyNote} onChange={(e) => onChange({ keyNote: e.target.value })}>
              <option value="">Not sure</option>
              {KEY_NOTE_NAMES.map((note) => (
                <option key={note}>{note}</option>
              ))}
            </select>
            <select
              aria-label="Major or minor"
              value={value.keyMode}
              disabled={!value.keyNote}
              onChange={(e) => onChange({ keyMode: e.target.value as KeyMode })}
            >
              {KEY_MODES.map((mode) => (
                <option key={mode}>{mode}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <TagPicker
        id={`${id}-genres`}
        legend="Genres"
        noun="genre"
        options={GENRES}
        value={value.genres}
        onChange={(genres) => onChange({ genres })}
        note={value.genreNote}
        onNoteChange={(text) => onChange({ genreNote: text })}
      />
      <TagPicker
        id={`${id}-moods`}
        legend="Moods"
        noun="mood"
        options={MOODS}
        value={value.moods}
        onChange={(moods) => onChange({ moods })}
        note={value.moodNote}
        onNoteChange={(text) => onChange({ moodNote: text })}
      />

      {children}

      <label htmlFor={`${id}-description`}>
        Note to contributors <span className="hint">(optional)</span>
      </label>
      <textarea
        id={`${id}-description`}
        rows={4}
        placeholder="What you’re hearing for it, what to leave alone"
        value={value.description}
        onChange={(e) => onChange({ description: limitText(e.target.value, value.description, DESCRIPTION_MAX) })}
      />
    </>
  )
}
