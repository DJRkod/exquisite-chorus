// How the contribution levels read on screen, shared by the sliders, the New
// Project review and the version card.
import type { LevelField } from '@exquisite-chorus/shared'

/** The label each contribution level is shown under. */
export const LEVEL_LABELS: Record<LevelField, string> = {
  postProcessing: 'Post-processing',
  effects: 'Effects',
  ai: 'AI',
}

/** What a contribution level the sender left unset shows as. */
export const NOT_STATED = 'Not stated'

/** A contribution level as shown: its step name, or NOT_STATED. */
export const levelText = (level: string | null | undefined): string => level ?? NOT_STATED
