// TEMPORARY: GET /api/debug/proxy shows how many proxy hops reach the server,
// so TRUST_PROXY can be set to the real count (issue #50). Remove this router
// and its mount in app.ts once TRUST_PROXY is set on Render.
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
    const forwarded = (req.get('X-Forwarded-For') ?? '')
      .split(',')
      .map((address) => address.trim())
      .filter((address) => address !== '')
    const nearestFirst = [req.socket.remoteAddress ?? '', ...forwarded.reverse()]
    const candidates: ProxyCandidate[] = Array.from({ length: nearestFirst.length + 1 }, (_, k) => ({
      trustProxy: k,
      ip: hash(nearestFirst[Math.min(k, nearestFirst.length - 1)]!),
    }))
    respond(res, 200, 'OK', { hops: nearestFirst.length, candidates })
  })

  return router
}
