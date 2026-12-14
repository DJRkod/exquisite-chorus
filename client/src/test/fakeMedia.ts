// Stand-ins for the browser media APIs jsdom lacks: XMLHttpRequest uploads to S3, Web Audio, and blob URLs.
import { vi } from 'vitest'

/** An XHR that answers each send with the next queued status (default 204). */
export class FakeXHR extends EventTarget {
  static instances: FakeXHR[] = []
  /** Statuses for upcoming sends; 0 means a network error, -1 a timeout. */
  static statuses: number[] = []

  readonly upload = new EventTarget()
  method = ''
  url = ''
  body: FormData | null = null
  status = 0
  /** Milliseconds, as the code under test sets it; 0 means no timeout. */
  timeout = 0

  constructor() {
    super()
    FakeXHR.instances.push(this)
  }

  open(method: string, url: string) {
    this.method = method
    this.url = url
  }

  send(body: FormData) {
    this.body = body
    const status = FakeXHR.statuses.shift() ?? 204
    queueMicrotask(() => {
      if (status === -1) {
        this.dispatchEvent(new Event('timeout'))
        return
      }
      for (const loaded of [50, 100]) {
        this.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded, total: 100 }))
      }
      this.status = status
      this.dispatchEvent(new Event(status === 0 ? 'error' : 'load'))
    })
  }

  abort() {}
}

export interface FakeSource {
  buffer: unknown
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  onended: (() => void) | null
}

export interface FakeGain {
  gain: { value: number }
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

/** A decoded buffer holding the given samples, one array per channel. */
export function fakeBuffer(channels: number[][], duration = 2.5): AudioBuffer {
  const data = channels.map((samples) => Float32Array.from(samples))
  return {
    duration,
    numberOfChannels: data.length,
    length: Math.max(0, ...data.map((d) => d.length)),
    getChannelData: (channel: number) => data[channel],
  } as unknown as AudioBuffer
}

/** A Web Audio context whose decode and sources are spies. */
export class FakeAudioContext {
  static instances: FakeAudioContext[] = []
  /** Every decoded buffer is one mono sample of this value, unless a test says otherwise. */
  static sample = 0.25
  currentTime = 5
  state = 'suspended'
  destination = {}
  sources: FakeSource[] = []
  gains: FakeGain[] = []
  resume = vi.fn(async () => {
    this.state = 'running'
  })
  close = vi.fn(async () => {})
  decodeAudioData = vi.fn(async (_data: ArrayBuffer) => fakeBuffer([[FakeAudioContext.sample]]))

  constructor() {
    FakeAudioContext.instances.push(this)
  }

  createBufferSource() {
    const source: FakeSource = { buffer: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null }
    this.sources.push(source)
    return source
  }

  /** Nodes connected and not yet disconnected, which a leak would grow. */
  get connectedNodes(): number {
    return [...this.sources, ...this.gains].filter((node) => node.connect.mock.calls.length > node.disconnect.mock.calls.length).length
  }

  createGain() {
    const gain: FakeGain = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }
    this.gains.push(gain)
    return gain
  }
}

/**
 * Installs every fake on the globals and returns a restore function.
 * Media elements report `durationSeconds` once metadata "loads".
 */
export function installMedia({ durationSeconds = 3.2 }: { durationSeconds?: number } = {}) {
  FakeXHR.instances = []
  FakeXHR.statuses = []
  FakeAudioContext.instances = []
  FakeAudioContext.sample = 0.25

  vi.stubGlobal('XMLHttpRequest', FakeXHR)
  vi.stubGlobal('AudioContext', FakeAudioContext)

  const saved = {
    createObjectURL: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revokeObjectURL: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
  }
  let urls = 0
  const createObjectURL = vi.fn(() => `blob:take-${++urls}`)
  const revokeObjectURL = vi.fn()
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })

  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: HTMLMediaElement) {
    queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata')))
  })
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(durationSeconds)

  const restore = () => {
    vi.unstubAllGlobals()
    const put = (target: object, name: string, desc: PropertyDescriptor | undefined) => {
      if (desc) Object.defineProperty(target, name, desc)
      else Reflect.deleteProperty(target, name)
    }
    put(URL, 'createObjectURL', saved.createObjectURL)
    put(URL, 'revokeObjectURL', saved.revokeObjectURL)
  }
  return { play, pause, createObjectURL, revokeObjectURL, restore }
}
