// TEMPORARY: GET /api/debug/proxy helps choose TRUST_PROXY (issue #50). Remove
// this router and its mount in app.ts once TRUST_PROXY is set on Render.
//
// `hops` counts addresses, the socket peer included, so it is one more than
// the number of proxies. Do not copy it into TRUST_PROXY: that trusts an
// address the visitor wrote. The right value is the largest k whose hash
// stays the same when the request adds a made-up X-Forwarded-For entry.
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
