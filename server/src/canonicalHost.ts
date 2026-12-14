// Sends every request for another host name (the old onrender.com address,
// www.) to the same path and query on the canonical origin, so old links keep
// working after a domain move. Off unless CANONICAL_ORIGIN is set.
import type { RequestHandler } from 'express'

const READS = new Set(['GET', 'HEAD'])

/**
 * The health check answers on every host: Render may send its own check with
 * any verified domain as Host, and the keep-awake ping uses the onrender.com
 * address. A redirect there would pass without the app answering.
 */
function isHealthCheck(method: string, path: string): boolean {
  return READS.has(method) && path === '/api/health'
}

/** The Host header as `URL.host` writes it: lower case, default port dropped. */
function normalizedHost(header: string | undefined, protocol: string): string | undefined {
  if (!header) return undefined
  try {
    return new URL(`${protocol}//${header}`).host
  } catch {
    return undefined
  }
}

export function canonicalHost(canonicalOrigin: string | undefined): RequestHandler {
  if (!canonicalOrigin) return (_req, _res, next) => next()
  const canonical = new URL(canonicalOrigin)

  return (req, res, next) => {
    if (isHealthCheck(req.method, req.path)) return next()
    // The raw Host header, never req.hostname: under trust proxy Express reads
    // X-Forwarded-Host, which a visitor can set.
    if (normalizedHost(req.headers.host, canonical.protocol) === canonical.host) return next()

    // An absolute-form target (GET http://x/ HTTP/1.1) must not leave the site.
    const target = req.originalUrl.startsWith('/') ? req.originalUrl : '/'
    // 301 for page loads; 308 keeps the method and body for everything else.
    res.redirect(READS.has(req.method) ? 301 : 308, canonical.origin + target)
  }
}
