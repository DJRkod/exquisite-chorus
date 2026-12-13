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
