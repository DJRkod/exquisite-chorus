/**
 * A position or length as "0:44": whole seconds, rounded down, so the start
 * reads 0:00 (formatDuration in projects/format.ts rounds up, for lengths).
 */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
