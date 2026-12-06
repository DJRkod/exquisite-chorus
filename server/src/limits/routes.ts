// /api/limits: how much of a daily limit the signed-in account has left, so
// a page can say so before a long upload instead of after it.
import type { DailyAllowanceDto } from '@exquisite-chorus/shared'
import { Router } from 'express'
import { requireAuth } from '../auth/guards.js'
import { respond } from '../http.js'
import { dailyAllowance } from './dailyLimit.js'

export function limitsRouter(): Router {
  const router = Router()
  router.get('/limits/publish', requireAuth, async (req, res) => {
    respond<DailyAllowanceDto>(res, 200, 'OK', await dailyAllowance(req.user!._id, 'publish'))
  })
  return router
}
