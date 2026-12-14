// The canonical-host redirect, driven through the real app so its place in the
// middleware order is tested too.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import session from 'express-session'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

const env = {
  NODE_ENV: 'test',
  APP_ORIGIN: 'https://chorus.example, https://old.example',
}

let dist: string

beforeAll(() => {
  dist = mkdtempSync(path.join(tmpdir(), 'chorus-dist-'))
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Chorus SPA</title>')
})

afterAll(() => {
  rmSync(dist, { recursive: true, force: true })
})

function app(extra: Record<string, string> = { CANONICAL_ORIGIN: 'https://chorus.example' }) {
  return createApp(loadConfig({ ...env, ...extra }), { clientDist: dist, sessionStore: new session.MemoryStore() })
}

describe('canonical-host redirect', () => {
  it('sends a page on another host to the same path and query on the canonical origin', async () => {
    const res = await request(app()).get('/demo/project?v=3').set('Host', 'old.example')
    expect(res.status).toBe(301)
    expect(res.headers.location).toBe('https://chorus.example/demo/project?v=3')
  })

  it('redirects HEAD like GET', async () => {
    const res = await request(app()).head('/demo/project').set('Host', 'www.chorus.example')
    expect(res.status).toBe(301)
    expect(res.headers.location).toBe('https://chorus.example/demo/project')
  })

  it('keeps the method for anything else with a 308', async () => {
    const res = await request(app())
      .post('/api/auth/login')
      .set('Host', 'old.example')
      .set('Content-Type', 'application/json')
      .send({ email: 'a@example.com', password: 'x' })
    expect(res.status).toBe(308)
    expect(res.headers.location).toBe('https://chorus.example/api/auth/login')
  })

  it.each(['chorus.example', 'CHORUS.EXAMPLE', 'chorus.example:443'])('serves the canonical host %s', async (host) => {
    const res = await request(app()).get('/demo/project').set('Host', host)
    expect(res.status).toBe(200)
    expect(res.text).toContain('Chorus SPA')
  })

  it('answers the health check on any host', async () => {
    const res = await request(app()).get('/api/health').set('Host', 'old.example')
    expect(res.status).toBe(200)
    expect(res.body.message).toBe('OK')
  })

  it('goes by the Host header, not X-Forwarded-Host, even behind trusted proxies', async () => {
    const res = await request(app({ CANONICAL_ORIGIN: 'https://chorus.example', TRUST_PROXY: '3' }))
      .get('/demo/project')
      .set('Host', 'old.example')
      .set('X-Forwarded-Host', 'chorus.example')
    expect(res.status).toBe(301)
  })

  it('stays on the canonical origin for a path that looks like another host', async () => {
    const res = await request(app()).get('//evil.example/x').set('Host', 'old.example')
    expect(res.status).toBe(301)
    expect(new URL(res.headers.location!).origin).toBe('https://chorus.example')
  })

  it('does nothing without CANONICAL_ORIGIN', async () => {
    const res = await request(app({})).get('/demo/project').set('Host', 'old.example')
    expect(res.status).toBe(200)
    expect(res.text).toContain('Chorus SPA')
  })
})
