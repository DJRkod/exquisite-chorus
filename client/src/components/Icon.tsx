// The prototype's Noun Project icons (credited in CreditsFooter), drawn in the
// surrounding text color through a CSS mask. Icons always sit beside visible
// text, so they are hidden from assistive technology.
import type { CSSProperties } from 'react'
import bass from '../assets/icons/bass.png'
import brass from '../assets/icons/brass.png'
import check from '../assets/icons/check.png'
import drums from '../assets/icons/drums.png'
import guitar from '../assets/icons/guitar.png'
import keys from '../assets/icons/keys.png'
import lyrics from '../assets/icons/lyrics.png'
import mixing from '../assets/icons/mixing.png'
import pause from '../assets/icons/pause.png'
import play from '../assets/icons/play.png'
import production from '../assets/icons/production.png'
import strings from '../assets/icons/strings.png'
import synth from '../assets/icons/synth.png'
import vocals from '../assets/icons/vocals.png'

const ICONS = { vocals, guitar, bass, drums, keys, synth, strings, brass, production, mixing, lyrics, play, pause, check }

export type IconName = keyof typeof ICONS

export function Icon({ name, className }: { name: IconName; className?: string }) {
  const style = { '--icon': `url("${ICONS[name]}")` } as CSSProperties
  return <span className={className ? `icon ${className}` : 'icon'} style={style} aria-hidden="true" />
}

const isIconName = (name: string): name is IconName => Object.hasOwn(ICONS, name)

/** A skill's icon: the skill names match the icon names, lowercased. */
export function SkillIcon({ skill, className }: { skill: string; className?: string }) {
  const name = skill.toLowerCase()
  return isIconName(name) ? <Icon name={name} className={className} /> : null
}
