// Friends are one-way bookmarks, not mutual requests. All routes need a session.
import type { MusicianDto, Skill } from '@exquisite-chorus/shared'
import { MUSICIAN_SEARCH_LIMIT } from '@exquisite-chorus/shared/friends'
import { Router } from 'express'
import { Types } from 'mongoose'
import { requireAuth } from '../auth/guards.js'
import { DISPLAY_NAME_MAX, User } from '../auth/user.model.js'
import { HttpError, respond } from '../http.js'

function musician(user: { _id: unknown; displayName: string; skills?: Skill[] }): MusicianDto {
  return { id: String(user._id), displayName: user.displayName, skills: user.skills ?? [] }
}

function userId(raw: unknown): Types.ObjectId {
  if (typeof raw !== 'string' || !/^[0-9a-f]{24}$/i.test(raw)) {
    throw new HttpError(400, 'Invalid musician id')
  }
  return new Types.ObjectId(raw)
}

export function friendsRouter(): Router {
  const router = Router()

  router.get('/users', requireAuth, async (req, res) => {
    const raw = req.query.search
    if (typeof raw !== 'string' || !raw.trim() || raw.trim().length > DISPLAY_NAME_MAX) {
      throw new HttpError(400, `Enter a name of 1 to ${DISPLAY_NAME_MAX} characters`)
    }
    // Treat search as literal text, not a user-provided regular expression.
    const escaped = raw.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const users = await User.find({
      _id: { $ne: req.user!._id },
      displayName: { $regex: escaped, $options: 'i' },
    }).select('displayName skills').sort({ displayName: 1, _id: 1 }).limit(MUSICIAN_SEARCH_LIMIT).lean()
    respond<MusicianDto[]>(res, 200, 'OK', users.map(musician))
  })

  router.get('/friends', requireAuth, async (req, res) => {
    const users = await User.find({ _id: { $in: req.user!.friendIds ?? [] } })
      .select('displayName skills').sort({ displayName: 1, _id: 1 }).lean()
    respond<MusicianDto[]>(res, 200, 'OK', users.map(musician))
  })

  router.post('/friends/:userId', requireAuth, async (req, res) => {
    const id = userId(req.params.userId)
    if (id.equals(req.user!._id)) throw new HttpError(400, 'You cannot add yourself')
    const friend = await User.findById(id).select('displayName skills').lean()
    if (!friend) throw new HttpError(404, 'Musician not found')
    // Atomic and idempotent, including repeated/concurrent add requests.
    await User.updateOne({ _id: req.user!._id }, { $addToSet: { friendIds: id } })
    respond<MusicianDto>(res, 200, 'Friend saved', musician(friend))
  })

  router.delete('/friends/:userId', requireAuth, async (req, res) => {
    const id = userId(req.params.userId)
    await User.updateOne({ _id: req.user!._id }, { $pull: { friendIds: id } })
    res.sendStatus(204)
  })

  return router
}
