// Owns the player for everything inside it: one engine, and the one hidden
// <audio> element single files play through. The signed-in layout renders it,
// so playback carries on across pages and stops on signing out.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPlayerEngine } from './engine.ts'
import { PlayerContext } from './usePlayer.ts'

export default function PlayerProvider({ children }: { children: ReactNode }) {
  const [engine] = useState(createPlayerEngine)
  useEffect(() => () => engine.release(), [engine])
  const attach = useCallback((audio: HTMLAudioElement | null) => (audio ? engine.attachAudio(audio) : undefined), [engine])
  return (
    <PlayerContext value={engine}>
      {children}
      <audio ref={attach} hidden />
    </PlayerContext>
  )
}
