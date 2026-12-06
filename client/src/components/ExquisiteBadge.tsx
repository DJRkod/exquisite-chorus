// The badge a version earns with lossless audio, every how-it-was-made answer
// stated with AI "None", and a fully tagged project (shared/src/exquisite.ts).
// The visible word is its accessible name; the laurel is decoration.
import { Icon } from './Icon.tsx'

export default function ExquisiteBadge() {
  return (
    <span className="badge exquisite">
      <Icon name="laurel" />
      Exquisite
    </span>
  )
}
