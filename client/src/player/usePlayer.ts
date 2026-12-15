import { createContext, useContext, useSyncExternalStore } from 'react'
import type { PlayerEngine, PlayerState } from './engine.ts'

export const PlayerContext = createContext<PlayerEngine | null>(null)

/** What the player holds (null when empty), and the engine to command it. */
export function usePlayer(): { state: PlayerState | null; engine: PlayerEngine } {
  const engine = useContext(PlayerContext)
  if (!engine) throw new Error('usePlayer must be used inside PlayerProvider')
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot)
  return { state, engine }
}

/** The listener's own volume (0 to 1) for everything the player plays, kept for the visit. */
export function useMasterLevel(): number {
  const engine = useContext(PlayerContext)
  if (!engine) throw new Error('useMasterLevel must be used inside PlayerProvider')
  return useSyncExternalStore(engine.subscribe, engine.masterLevel)
}
