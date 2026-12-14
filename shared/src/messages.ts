// Server replies the client acts on by their exact text, kept in one place so
// rewording one cannot silently change what the client shows. A LEAF with
// only erasable syntax, like vocabulary.ts.

/** 201 from sign-up: the account waits for its emailed link. */
export const CHECK_YOUR_EMAIL = 'Check your email'

/** 403 when an unconfirmed account signs in, whatever the password; the client offers a new link. */
export const EMAIL_NOT_CONFIRMED = 'Confirm your email first. Open the link we sent you, or get a new one.'

/** 400 for a confirmation link that doesn't exist or was replaced, and for a wrong password on a good link. */
export const CONFIRM_LINK_INVALID = 'That link or password isn’t right. Check the password, or get a new link.'

/** 410 for a confirmation link more than 24 hours old; the client offers a new link. */
export const CONFIRM_LINK_EXPIRED = 'This link has expired. Get a new one below.'

/** 409 for a confirmation link that was already used; the client links to sign-in. */
export const CONFIRM_LINK_USED = 'This email is already confirmed.'

/** 503 from sign-up and resend once the day's (or month's) confirmation emails are used up. */
export const MAIL_QUOTA_REACHED =
  'We’ve sent all the confirmation emails we can for today. Please try again tomorrow.'

/** 200 from every resend the rate limits let through, so it never reveals whether an address exists. */
export const CONFIRMATION_RESENT = 'If that address is waiting for confirmation, a new link is on its way.'

/** 400 for a project id that could never exist; the client shows "Project not found". */
export const INVALID_PROJECT_ID = 'Invalid project id'

/** 409 when another version took the next number first; the client offers Retry. */
export const SENT_AT_SAME_MOMENT = 'Someone sent a version at the same moment. Send again to add yours.'

/** 409 when its author tries to delete a version someone has built on. */
export const BUILT_ON_VERSION = 'Someone has built on this version, so it can’t be deleted.'

/** 409 when a version is sent on one its author deleted; the client offers no Retry. */
export const BASE_VERSION_DELETED = 'The version you built on was deleted. Go back and choose another version to build on.'

/** 409 when a version is sent to a project made before stems. */
export const MIX_ONLY_PROJECT =
  'This project was made before stems, so it can’t take new versions. You can still play and download its versions.'

/** 400 when a send doesn't match the stems the base version plays, usually from a page left open across a change. */
export const STEMS_OUT_OF_DATE = 'This page is out of date. Reload it and send again.'

/** 400 when a new version uploads nothing: no stem, edit, finished mix, or MIDI or text file. */
export const NEEDS_A_FILE = 'A new version needs at least one file: a stem, an edited stem, a finished mix, or a MIDI or text file.'

/** 400 when a stem has no part. */
export const STEM_NEEDS_PART = 'Pick what each stem plays.'

/** 400 when a stem is labelled Production, Mixing or Mastering. */
export const STEM_STUDIO_LABEL = 'Production, Mixing and Mastering describe work on other stems. Pick what this stem plays.'

/** 400 when an edited stem or a finished mix doesn't say what was done. */
export const EDIT_NEEDS_TAG = 'Say what you did, for example Mixing or Mastering.'
