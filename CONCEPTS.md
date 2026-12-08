# Concepts

> Shared domain vocabulary for this project — entities, named processes, and status concepts with project-specific meaning. Seeded with core domain vocabulary, then accretes as ce-compound captures and refreshes learnings; direct edits are fine. Glossary only, not a spec or catch-all.

## Recordings and projects

### Recording
One file a musician uploaded, owned by that musician and stored outside the database. Its kind is audio (a mix), MIDI or text (such as lyrics); recordings from before kinds existed are audio.

A recording is unfinished until its upload is confirmed, and it may be rejected at that point if the file is not acceptable for its kind, judged by its contents as well as its declared type. Each kind has its own size limit. Only a ready recording is listed, played, or usable in a project, and only audio is listed among a musician's recordings. A recording its owner asked to delete is hidden at once and stays hidden until the delete finishes, so a failed delete can be retried. A recording can belong to at most one version, as its audio mix or as one of its MIDI and text attachments; while it does, it is *attached* and its owner cannot delete it, so no version tree loses its sound; it goes only when its version, or the whole project, is deleted. Leftovers are removed without anyone asking: an upload never confirmed after an hour, and a ready recording no version uses 48 hours after it was confirmed or last let go by a failed send.

### Project
An unfinished musical idea an owner shares so other musicians can add to it, with optional tags (tempo, key, genre, mood). What a project needs is everything any of its versions still needs; each version's author controls its own needs.

A project is either open or closed, and its owner can switch it either way. A closed project takes no new versions and drops out of other musicians' listings, but its owner still sees it among their own projects, and its existing versions stay viewable.

### Version
One mix of a project, built on an earlier version of the same project. It carries an audio mix and any number of MIDI and text attachments. A version whose added parts are MIDI or Lyrics may carry only those files and no audio; every other new version needs a mix, and version 1 always does. Older versions may carry only a note.
*Avoid:* using "contribution" for all versions (see Flagged ambiguities)

Version 1 is the owner's original track and has no parent. Every later version names the version it was built on, so a project's versions form a branching tree rather than a line, and anyone can branch from any version. There is no canonical version: the owner may approve any number of versions and withdraw approval later.

A version's author can delete it, with its files, while no other version is built on it; version 1 cannot be deleted on its own. The project's owner can delete the whole project, which deletes every version on it, whoever added it, with all their files. A deleted version's number is never used again.

### Need
An open slot on a version: a kind of part (a skill from the shared vocabulary) the version still wants, optionally with a short description on an Other entry. Only the version's author can change its needs; the owner holds version 1's. A new version starts from its parent's needs, minus the ones its added parts fill, and the parent keeps its own.

### Element
A part already in a version's mix: one of the skills added by the versions along its line. The original's own parts are not listed as elements.

### Mixer
A preview that plays a project version together with the listener's own recordings, each at its own volume, so a contributor can hear a part against the version before uploading. It saves nothing; a contribution is still one uploaded mix.

### Version tree
The branching history of a project's versions, shown on the project page, where each version is a child of the version it was built on.

### Exquisite version
A version whose audio is a lossless upload, whose sender stated all three how-it-was-made answers with AI "None", and whose project has a key, a BPM, a genre and a mood. It is worked out on every read and never stored, so it changes as soon as any of those facts does.

## Flagged ambiguities

- "Contribution" and "version" have been used for the same record. A version is any mix of a project, the original included. A contribution is any version after the original, built on an earlier one.
