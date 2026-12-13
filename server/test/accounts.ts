// Signed-in accounts for suites that test something other than auth. Sign-up
// no longer starts a session, so this signs up through the API, marks the
// address confirmed straight in the database, and signs in. The auth suite
// covers the real emailed-link path.
import type request from 'supertest'
import { User } from '../src/auth/user.model.js'

/**
 * Signs `agent` up and in. Returns the sign-in response, whose `data` is the
 * account as sign-up used to return it, or the sign-up response when sign-up
 * was refused, so suites can still check sign-up validation.
 */
export async function signUpConfirmed(agent: request.Agent, body: Record<string, unknown>): Promise<request.Response> {
  const signup = await agent.post('/api/auth/signup').send(body)
  if (signup.status !== 201) return signup
  await User.updateOne({ email: signup.body.data.email }, { $set: { emailConfirmed: true } })
  return agent.post('/api/auth/login').send({ email: body.email, password: body.password }).expect(200)
}
