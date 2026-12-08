// Server replies the client acts on by their exact text, kept in one place so
// rewording one cannot silently change what the client shows. A LEAF with
// only erasable syntax, like vocabulary.ts.

/** 400 for a project id that could never exist; the client shows "Project not found". */
export const INVALID_PROJECT_ID = 'Invalid project id'

/** 409 when another version took the next number first; the client offers Retry. */
export const SENT_AT_SAME_MOMENT = 'Someone sent a version at the same moment. Send again to add yours.'

/** 409 when its author tries to delete a version someone has built on. */
export const BUILT_ON_VERSION = 'Someone has built on this version, so it can’t be deleted.'

/** 409 when a version is sent on one its author deleted; the client offers no Retry. */
export const BASE_VERSION_DELETED = 'The version you built on was deleted. Go back and choose another version to build on.'
