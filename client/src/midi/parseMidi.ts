// A small Standard MIDI File reader: just enough to draw the notes.
export interface MidiNote {
  pitch: number
  /** Start, in ticks. */
  start: number
  /** Length, in ticks. */
  length: number
  velocity: number
  /** Index of the track chunk the note came from. */
  track: number
}

export interface ParsedMidi {
  ticksPerQuarter: number
  notes: MidiNote[]
  /** The first time signature found, or null. */
  timeSignature: { numerator: number; denominator: number } | null
}

/** The bytes are not a MIDI file we can draw (damaged, format 2, or SMPTE timing). */
export class MidiParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MidiParseError'
  }
}

class Reader {
  pos = 0
  private readonly data: Uint8Array
  readonly end: number

  constructor(data: Uint8Array, end = data.length) {
    this.data = data
    this.end = end
  }

  get done() {
    return this.pos >= this.end
  }

  u8() {
    if (this.pos >= this.end) throw new MidiParseError('The MIDI data ends unexpectedly.')
    return this.data[this.pos++]
  }

  u16() {
    return (this.u8() << 8) | this.u8()
  }

  u32() {
    return ((this.u8() << 24) | (this.u8() << 16) | (this.u8() << 8) | this.u8()) >>> 0
  }

  vlq() {
    let value = 0
    for (let i = 0; i < 4; i++) {
      const b = this.u8()
      value = (value << 7) | (b & 0x7f)
      if (!(b & 0x80)) return value
    }
    throw new MidiParseError('A MIDI delta time is malformed.')
  }

  skip(n: number) {
    if (this.pos + n > this.end) throw new MidiParseError('The MIDI data ends unexpectedly.')
    this.pos += n
  }

  tag() {
    return String.fromCharCode(this.u8(), this.u8(), this.u8(), this.u8())
  }
}

export function parseMidi(input: Uint8Array | ArrayBuffer): ParsedMidi {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input)
  const file = new Reader(data)
  if (data.length < 14 || file.tag() !== 'MThd') throw new MidiParseError('This is not a MIDI file.')
  const headerLength = file.u32()
  if (headerLength < 6) throw new MidiParseError('The MIDI header is malformed.')
  const format = file.u16()
  file.u16() // track count: the chunks themselves are authoritative
  const division = file.u16()
  file.skip(headerLength - 6)
  if (format > 1) throw new MidiParseError('Only MIDI format 0 and 1 files can be drawn.')
  if (division & 0x8000) throw new MidiParseError('MIDI files with SMPTE timing cannot be drawn.')
  if (division === 0) throw new MidiParseError('The MIDI timing is malformed.')

  const notes: MidiNote[] = []
  let timeSignature: ParsedMidi['timeSignature'] = null
  let trackIndex = 0

  // A chunk needs an 8-byte header; a few trailing padding bytes are not one.
  while (data.length - file.pos >= 8) {
    const tag = file.tag()
    const length = file.u32()
    if (file.pos + length > data.length) throw new MidiParseError('The MIDI data ends unexpectedly.')
    const chunkEnd = file.pos + length
    if (tag !== 'MTrk') {
      file.skip(length)
      continue
    }
    const r = new Reader(data, chunkEnd)
    r.pos = file.pos
    file.pos = chunkEnd
    const open = new Map<number, { start: number; velocity: number }[]>()
    let tick = 0
    let status = 0

    const close = (key: number, at: number) => {
      const start = open.get(key)?.shift()
      if (start) notes.push({ pitch: key & 0x7f, start: start.start, length: at - start.start, velocity: start.velocity, track: trackIndex })
    }

    while (!r.done) {
      tick += r.vlq()
      const lead = r.u8()

      // Meta and sysex events don't end running status here: the standard says
      // they should, but many sequencers write files that rely on it.
      if (lead === 0xff) {
        const type = r.u8()
        const len = r.vlq()
        if (type === 0x58 && len >= 2 && !timeSignature) {
          const numerator = r.u8()
          const denominator = 2 ** r.u8()
          r.skip(len - 2)
          timeSignature = { numerator, denominator }
        } else {
          r.skip(len)
        }
        continue
      }
      if (lead === 0xf0 || lead === 0xf7) {
        r.skip(r.vlq())
        continue
      }

      if (lead >= 0xf0) throw new MidiParseError('A MIDI event is not supported.')
      if (lead & 0x80) status = lead
      else if (!status) throw new MidiParseError('A MIDI event has no status.')
      const type = status & 0xf0
      const channel = status & 0x0f
      const first = lead & 0x80 ? r.u8() : lead
      if (type === 0xc0 || type === 0xd0) continue
      const second = r.u8()
      if (type === 0x90 && second > 0) {
        const key = (channel << 8) | first
        const list = open.get(key) ?? []
        list.push({ start: tick, velocity: second })
        open.set(key, list)
      } else if (type === 0x80 || type === 0x90) {
        close((channel << 8) | first, tick)
      }
    }
    for (const key of open.keys()) while (open.get(key)!.length) close(key, tick)
    trackIndex++
  }

  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch)
  return { ticksPerQuarter: division, notes, timeSignature }
}
