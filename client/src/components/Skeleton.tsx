// What a list shows while it loads: a few placeholder cards that shimmer
// (motion.css), with the loading text kept for screen readers.
import './skeleton.css'

/** The widths of each placeholder card's lines: a title and two lines of detail. */
const LINES = ['40%', '70%', '55%']

export default function Skeleton({ label, count = 3 }: { label: string; count?: number }) {
  return (
    <div className="skeleton">
      <p role="status" className="visually-hidden">
        {label}
      </p>
      <ul className="skeleton-cards" aria-hidden="true">
        {Array.from({ length: count }, (_, card) => (
          <li key={card} className="card skeleton-card">
            {LINES.map((width, line) => (
              <span key={line} className={line === 0 ? 'skeleton-line skeleton-title' : 'skeleton-line'} style={{ width }} />
            ))}
          </li>
        ))}
      </ul>
    </div>
  )
}
