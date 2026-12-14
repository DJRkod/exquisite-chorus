# Concepts

> Shared domain vocabulary for this project — entities, named processes, and status concepts with project-specific meaning. Seeded with core domain vocabulary, then accretes as ce-compound captures and refreshes learnings; direct edits are fine. Glossary only, not a spec or catch-all.

## Accounts

### Account
A musician's sign-in, named by an email address. A new account is unconfirmed until its owner opens the link emailed to that address and enters the account's password; until then it can't sign in, isn't listed in musician search, and can't be saved as a friend. Signing up again with the address of an unconfirmed account replaces it, so whoever controls the inbox ends up with the address. Accounts made before email confirmation existed count as confirmed.

## Recordings and projects

### Recording
One file a musician uploaded, owned by that musician and stored outside the database. Its kind is audio (a stem, a finished mix, or the full mix of a version made before stems), MIDI or text (such as lyrics); recordings from before kinds existed are audio.

A recording is unfinished until its upload is confirmed, and it may be rejected at that point if the file is not acceptable for its kind, judged by its contents as well as its declared type. Each kind has its own size limit. Only a ready recording is listed, played, or usable in a project, and only audio is listed among a musician's recordings. A recording its owner asked to delete is hidden at once and stays hidden until the delete finishes, so a failed delete can be retried. A recording belongs to the one version that uploaded it, as a stem (or an edit), a finished mix, a full mix or one of its MIDI and text attachments, though several versions can play it as a kept stem; while it belongs to a version it is *attached* and its owner cannot delete it, so no version tree loses its sound. It stays while any version plays it: when the version that uploaded it, or the whole project, is deleted, or its version's author replaced it (a stem changed with Edit stems, or a finished mix replaced or removed), it goes once no version plays it any more, unless it is a saved recording, which returns to its owner instead. Leftovers are removed without anyone asking: an upload never confirmed after an hour, and an unsaved ready recording no version uses 48 hours after it was confirmed or last let go by a failed send. Keep saves such a leftover.

### Saved recording
An audio recording its owner chose to keep outside any project, by saving it from My projects or keeping a leftover. It is private to its owner, never removed automatically, and can be played over any version and used wherever audio is picked when building one. While no version uses it, it counts toward its owner's 1 GB allowance, and a save or Keep that would pass the allowance is refused. When a version using it is deleted, it returns to its owner, even past the allowance. Any path that lets a recording go must respect this.

### Project
An unfinished musical idea an owner shares, as a set of stems, so other musicians can add to it, with optional tags (tempo, key, genre, mood). What a project needs is everything any of its versions still needs; each version's author controls its own needs.

A project is either open or closed, and its owner can switch it either way. A closed project takes no new versions and drops out of other musicians' listings, but its owner still sees it among their own projects, and its existing versions stay viewable. A project made before stems takes new versions like any other: each of its versions plays its full mix as one stem.

### Version
One state of a project's song: a set of stems that play together, built on an earlier version of the same project. It is built by keeping, leaving out, replacing (with an edit) or adding stems, so it plays its own stems plus every earlier stem it kept, and it may carry any number of MIDI and text attachments and an optional finished mix. Every new version uploads at least one file (a stem, an edit, a finished mix, or a MIDI or text file). A version made before stems carries one full mix, which plays as its one stem (named "Full mix", labelled with the parts the version lists, or Other instrument), and older ones may carry only a note.
*Avoid:* using "contribution" for all versions (see Flagged ambiguities)

Version 1 is the owner's original track and has no parent. Every later version names the version it was built on, so a project's versions form a branching tree rather than a line, and anyone can branch from any version. There is no canonical version: the owner may approve any number of versions and withdraw approval later.

A version's author can edit its stems: relabel or replace the stems it uploaded (a full mix can be split into separate stems) and add more. Only that version changes; versions already built on it keep playing what they played. A version's author can delete it, with the files it uploaded (and a stem it only kept once no other version plays it), while no other version is built on it; version 1 cannot be deleted on its own. The project's owner can delete the whole project, which deletes every version on it, whoever added it, with all their files, each once. A deleted version's number is never used again.

### Need
An open slot on a version: a kind of part (a skill from the shared vocabulary) the version still wants, optionally with a short description on an Other entry. An Other need can carry up to five descriptions, and each one is its own slot: a version needing Other strings (viola, contrabass) takes two Other strings parts to fill. Only the version's author can change its needs; the owner holds version 1's. A new version starts from its parent's needs, minus the ones its added parts fill, and the parent keeps its own.

### Skill family
A skill that names a group of instruments: Strings, Brass, Woodwinds, Percussion, Keys, Guitar and Vocals. Someone who plays a family fits a need for any of its instruments, but someone who plays one named instrument does not fit a need for the whole family (a Xylophone player does not fit a Percussion need), since a family request often wants more than one instrument can give. The family's Other entry ("Other strings") still fits a need for the family, since Other is vague. Filling a version's needs goes both ways: a part fills a need for its family, and a family part fills a need for one of its instruments.

### Element
A part already in a version: one of the skills added by the stems, edits and finished mixes of the versions along its line, as listed by their labels and tags. Version 1 lists its parts too, from its stems' labels. A full mix holds every part added along the line of the version it came from.

### Mixer
Plays a version's stems together, each at its own volume, alongside the listener's own recordings so a contributor can hear a part against the version before uploading. A version's stems play at its saved balance, which only its author can save; a listener's changes in the mixer are their own and are never saved.

### Stem
One labelled track of a version, bounced from the song's first beat so that all of a version's stems line up. Its labels say what it plays (a part from the shared vocabulary, never Production, Mixing or Mastering), and it is credited to the musician who played it, wherever it is kept or edited. A stem that plays several parts, such as a whole mix, is allowed, but separate stems are encouraged so others can mix and replace each part.

### Edit
A re-uploaded copy of a stem that replaces it in a new version. It keeps the stem's labels and its original player's credit, and records who edited it and what they did (such as Mixing or Mastering). An edit of an edit keeps the whole chain of editors.

### Finished mix
An optional rendered file on a version, tagged with the work it shows (such as Mastering). When a version has one it plays first, with the stems one step away. It belongs to the version that attached it and is never carried to a new version.

### Version tree
The branching history of a project's versions, shown on the project page, where each version is a child of the version it was built on.

### Exquisite version
A version whose every stem, and finished mix if it has one, is a lossless upload, whose sender stated all three how-it-was-made answers with AI "None", and whose project has a key, a BPM, a genre and a mood. It is worked out on every read and never stored, so it changes as soon as any of those facts does.

## Flagged ambiguities

- "Contribution" and "version" have been used for the same record. A version is any mix of a project, the original included. A contribution is any version after the original, built on an earlier one.
