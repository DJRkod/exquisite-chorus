// TEMPORARY: GET /api/debug/proxy shows how many proxy hops reach the server,
// so TRUST_PROXY can be set to the real count (issue #50). Remove this router
// and its mount in app.ts once TRUST_PROXY is set on Render.
//
// For each trust proxy setting k from 0 to the hop count, it names the
// address Express would treat as the client, hashed with a salt made at
// startup. Raw addresses never leave the server.
import { createHash, randomBytes } from 'node:crypto'
import { Router } from 'express'
import { requireAuth } from '../auth/guards.js'
import { respond } from '../http.js'

interface ProxyCandidate {
  trustProxy: number
  ip: string
}

export function debugRouter(): Router {
  const router = Router()
  const salt = randomBytes(32)
  const hash = (address: string) => createHash('sha256').update(salt).update(address).digest('hex').slice(0, 10)

  router.get('/debug/proxy', requireAuth, (req, res) => {
    // Nearest first, as Express walks them: the socket peer, then
    // X-Forwarded-For from right to left.
    const forwarded = (req.get('X-Forwarded-For') ?? '')
      .split(',')
      .map((address) => address.trim())
      .filter((address) => address !== '')
    const chain = [req.socket.remoteAddress ?? '', ...forwarded.reverse()]
    // Trusting k hops makes the address k steps from the socket the client,
    // stopping at the leftmost one.
    const candidates: ProxyCandidate[] = Array.from({ length: chain.length + 1 }, (_, k) => ({
      trustProxy: k,
      ip: hash(chain[Math.min(k, chain.length - 1)]!),
    }))
    respond(res, 200, 'OK', { hops: chain.length, candidates })
  })

  return router
}
