// Friends are one-way bookmarks, not mutual requests. All routes need a session.
import type { MusicianDto, Skill } from '@exquisite-chorus/shared'
import { MUSICIAN_SEARCH_LIMIT } from '@exquisite-chorus/shared/friends'
import { fitsChars, visibleText } from '@exquisite-chorus/shared/text'
import { Router } from 'express'
import { Types } from 'mongoose'
import { requireAuth } from '../auth/guards.js'
import { DISPLAY_NAME_MAX, User } from '../auth/user.model.js'
import { HttpError, respond } from '../http.js'
import { plainNotes, type StoredNotes } from '../notes.js'

function musician(user: { _id: unknown; displayName: string; skills?: Skill[]; skillNotes?: StoredNotes }): MusicianDto {
  return { id: String(user._id), displayName: user.displayName, skills: user.skills ?? [], skillNotes: plainNotes(user.skillNotes) }
}

// Accent-insensitive matching without a stored copy of each name: the search
// text is folded to plain letters, and each letter then matches any of its
// accented forms. Unicode decomposition strips most accents; these letters
// have no decomposed form, so they are mapped by hand.
const UNSPLIT: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ħ: 'h', ı: 'i', ŧ: 't' }

function fold(text: string): string {
  return [...text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()]
    .map((ch) => UNSPLIT[ch] ?? ch)
    .join('')
}

/**
 * Each plain letter mapped to itself plus its accented forms, from Latin-1
 * through Latin Extended-B and the Latin Extended Additional block (which
 * holds Vietnamese letters such as ễ).
 */
const ACCENTED_FORMS = new Map<string, string>()
for (const [first, last] of [[0xc0, 0x24f], [0x1e00, 0x1eff]]) {
  for (let code = first; code <= last; code++) {
    const ch = String.fromCharCode(code)
    const plain = fold(ch)
    if (/^[a-z]$/.test(plain) && plain !== ch.toLowerCase()) {
      ACCENTED_FORMS.set(plain, (ACCENTED_FORMS.get(plain) ?? plain) + ch)
    }
  }
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Treat search as literal text, not a user-provided regular expression. Each
// letter's class also keeps the typed character, so a name always matches
// itself even when its letter is missing from the table.
function searchPattern(text: string): string {
  return [...text]
    .map((ch) => {
      const plain = fold(ch)
      const forms = ACCENTED_FORMS.get(plain)
      if (!forms) return escapeRegex(ch)
      return `[${forms.includes(ch) ? forms : forms + ch}]`
    })
    .join('')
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
    const search = typeof raw === 'string' ? visibleText(raw) : ''
    if (!search || !fitsChars(search, DISPLAY_NAME_MAX)) {
      throw new HttpError(400, `Enter a name of 1 to ${DISPLAY_NAME_MAX} characters`)
    }
    const users = await User.find({
      _id: { $ne: req.user!._id },
      // Unconfirmed accounts can't be found or saved: they may hold someone else's address.
      emailConfirmed: { $ne: false },
      displayName: { $regex: searchPattern(search), $options: 'i' },
    }).select('displayName skills skillNotes').sort({ displayName: 1, _id: 1 }).limit(MUSICIAN_SEARCH_LIMIT).lean()
    respond<MusicianDto[]>(res, 200, 'OK', users.map(musician))
  })

  router.get('/friends', requireAuth, async (req, res) => {
    const users = await User.find({ _id: { $in: req.user!.friendIds ?? [] } })
      .select('displayName skills skillNotes').sort({ displayName: 1, _id: 1 }).lean()
    respond<MusicianDto[]>(res, 200, 'OK', users.map(musician))
  })

  router.post('/friends/:userId', requireAuth, async (req, res) => {
    const id = userId(req.params.userId)
    if (id.equals(req.user!._id)) throw new HttpError(400, 'You cannot add yourself')
    const friend = await User.findOne({ _id: id, emailConfirmed: { $ne: false } }).select('displayName skills skillNotes').lean()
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
