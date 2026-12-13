// Noun Project icons (credited in CreditsFooter), drawn in the surrounding text
// color through a CSS mask. Icons always sit beside visible text, so they are
// hidden from assistive technology.
import type { Skill } from '@exquisite-chorus/shared'
import type { CSSProperties } from 'react'
import accordion from '../assets/icons/accordion.png'
import bagpipes from '../assets/icons/bagpipes.png'
import banjo from '../assets/icons/banjo.png'
import bass from '../assets/icons/bass.png'
import brass from '../assets/icons/brass.png'
import cello from '../assets/icons/cello.png'
import check from '../assets/icons/check.png'
import choir from '../assets/icons/choir.png'
import clarinet from '../assets/icons/clarinet.png'
import drums from '../assets/icons/drums.png'
import electricGuitar from '../assets/icons/electric-guitar.png'
import flute from '../assets/icons/flute.png'
import frenchHorn from '../assets/icons/french-horn.png'
import guitar from '../assets/icons/guitar.png'
import harmonica from '../assets/icons/harmonica.png'
import harp from '../assets/icons/harp.png'
import keys from '../assets/icons/keys.png'
import laurel from '../assets/icons/laurel-wreath.png'
import lyrics from '../assets/icons/lyrics.png'
import mandolin from '../assets/icons/mandolin.png'
import maracas from '../assets/icons/maracas.png'
import midi from '../assets/icons/midi.png'
import mixing from '../assets/icons/mixing.png'
import mastering from '../assets/icons/mastering.png'
import modular from '../assets/icons/modular.png'
import organ from '../assets/icons/organ.png'
import otherGuitar from '../assets/icons/other-guitar.png'
import otherBrass from '../assets/icons/other-brass.png'
import otherElectronic from '../assets/icons/other-electronic.png'
import otherFolk from '../assets/icons/other-folk.png'
import otherInstrument from '../assets/icons/other-instrument.png'
import otherKeys from '../assets/icons/other-keys.png'
import otherPercussion from '../assets/icons/other-percussion.png'
import otherStrings from '../assets/icons/other-strings.png'
import otherStudio from '../assets/icons/other-studio.png'
import otherVoice from '../assets/icons/other-voice.png'
import otherWoodwinds from '../assets/icons/other-woodwinds.png'
import pause from '../assets/icons/pause.png'
import percussion from '../assets/icons/percussion.png'
import piano from '../assets/icons/piano.png'
import play from '../assets/icons/play.png'
import production from '../assets/icons/production.png'
import recorder from '../assets/icons/recorder.png'
import samples from '../assets/icons/samples.png'
import saxophone from '../assets/icons/saxophone.png'
import sitar from '../assets/icons/sitar.png'
import strings from '../assets/icons/strings.png'
import synth from '../assets/icons/synth.png'
import tambourine from '../assets/icons/tambourine.png'
import trumpet from '../assets/icons/trumpet.png'
import turntables from '../assets/icons/turntables.png'
import violin from '../assets/icons/violin.png'
import vocals from '../assets/icons/vocals.png'
import woodwinds from '../assets/icons/woodwinds.png'
import xylophone from '../assets/icons/xylophone.png'

const ICONS = { play, pause, check, laurel }

export type IconName = keyof typeof ICONS

/** Each skill's image. No two skills in a picker group share a drawing. */
const SKILL_ICONS: Record<Skill, string> = {
  Vocals: vocals,
  Choir: choir,
  'Other voice': otherVoice,
  Guitar: guitar,
  'Electric guitar': electricGuitar,
  Bass: bass,
  'Other Guitar': otherGuitar,
  Banjo: banjo,
  Mandolin: mandolin,
  Harmonica: harmonica,
  Sitar: sitar,
  'Other folk': otherFolk,
  Percussion: percussion,
  Drums: drums,
  Tambourine: tambourine,
  Maracas: maracas,
  Xylophone: xylophone,
  'Other Percussion': otherPercussion,
  Keys: keys,
  Piano: piano,
  Organ: organ,
  Accordion: accordion,
  'Other Keys': otherKeys,
  Synth: synth,
  Turntables: turntables,
  Samples: samples,
  MIDI: midi,
  Modular: modular,
  'Other electronic': otherElectronic,
  Strings: strings,
  Violin: violin,
  Cello: cello,
  Harp: harp,
  'Other Strings': otherStrings,
  Brass: brass,
  Trumpet: trumpet,
  'French horn': frenchHorn,
  'Other Brass': otherBrass,
  Woodwinds: woodwinds,
  Saxophone: saxophone,
  Clarinet: clarinet,
  Flute: flute,
  Recorder: recorder,
  Bagpipes: bagpipes,
  'Other Woodwinds': otherWoodwinds,
  'Other instrument': otherInstrument,
  Production: production,
  Mixing: mixing,
  Mastering: mastering,
  Lyrics: lyrics,
  'Other studio skill': otherStudio,
}

function MaskIcon({ src, className }: { src: string; className?: string }) {
  const style = { '--icon': `url("${src}")` } as CSSProperties
  return <span className={className ? `icon ${className}` : 'icon'} style={style} aria-hidden="true" />
}

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return <MaskIcon src={ICONS[name]} className={className} />
}

/** A skill's icon, or nothing for a name the app doesn't know. */
export function SkillIcon({ skill, className }: { skill: string; className?: string }) {
  const src = Object.hasOwn(SKILL_ICONS, skill) ? SKILL_ICONS[skill as Skill] : undefined
  return src ? <MaskIcon src={src} className={className} /> : null
}
