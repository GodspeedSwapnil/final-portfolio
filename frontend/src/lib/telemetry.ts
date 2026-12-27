export interface Snapshot {
  uptime_seconds: number
  active_visitors: number
  requests_total: number
  last_route: {
    method: string
    path: string
    status: number
    duration_ms: number
    at: string
  } | null
  store: { backend: string; degraded: boolean }
}

/**
 * connecting: first attempt. live: receiving data. waking: not reachable, but a sleeping host
 * could still be starting. offline: past any plausible cold start (retries continue).
 */
export type LinkState = 'connecting' | 'live' | 'waking' | 'offline'

export interface LogLine {
  id: number
  at: Date
  text: string
}

export interface TelemetryState {
  link: LinkState
  /** The last snapshot received. Out of date unless link is 'live'. */
  snapshot: Snapshot | null
  log: LogLine[]
}

interface Socket {
  onopen: ((event: never) => void) | null
  onmessage: ((event: never) => void) | null
  onclose: ((event: never) => void) | null
  close(): void
}

const RETRY_DELAYS = [1, 2, 4, 8, 15, 30].map((seconds) => seconds * 1000)
const SILENCE_LIMIT = 10_000
const OFFLINE_AFTER = 90_000
const LOG_LENGTH = 5

function parseSnapshot(data: unknown): Snapshot | null {
  try {
    const value = JSON.parse(String(data))
    return typeof value?.uptime_seconds === 'number' && value.store ? value : null
  } catch {
    return null
  }
}

/** Holds a self-healing connection to /ws/telemetry. Shaped for useSyncExternalStore. */
export class TelemetryClient {
  private state: TelemetryState = { link: 'connecting', snapshot: null, log: [] }
  private listeners = new Set<() => void>()
  private socket: Socket | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private failures = 0
  private downSince = 0
  private nextLogId = 0

  constructor(
    private readonly url: string,
    private readonly SocketType: new (url: string) => Socket = WebSocket,
  ) {}

  getState = () => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  start() {
    if (this.socket || this.timer) return
    this.downSince = Date.now()
    this.log('Connecting to backend')
    this.connect()
  }

  stop() {
    this.dropSocket()
    this.setTimer(undefined)
    this.state = { link: 'connecting', snapshot: null, log: [] }
    this.failures = 0
  }

  /** Add a line to the visible log. */
  log(text: string) {
    const line = { id: this.nextLogId++, at: new Date(), text }
    this.update({ log: [...this.state.log, line].slice(-LOG_LENGTH) })
  }

  private connect() {
    const socket = new this.SocketType(this.url)
    this.socket = socket
    socket.onmessage = (event: { data: unknown }) => {
      const snapshot = parseSnapshot(event.data)
      if (snapshot) this.receive(snapshot)
    }
    socket.onclose = () => this.lostConnection()
    this.watchForSilence()
  }

  /** Covers a handshake that hangs as well as an open socket that has died quietly. */
  private watchForSilence() {
    this.setTimer(() => this.lostConnection(), SILENCE_LIMIT)
  }

  private receive(snapshot: Snapshot) {
    this.watchForSilence()
    this.failures = 0
    if (this.state.link !== 'live') this.log('Connected')
    const route = snapshot.last_route
    if (route && route.at !== this.state.snapshot?.last_route?.at) {
      this.log(`${route.method} ${route.path} ${route.status}`)
    }
    this.update({ link: 'live', snapshot })
  }

  private lostConnection() {
    this.dropSocket()
    if (this.state.link === 'live') {
      this.downSince = Date.now()
      this.log('Connection lost')
    }
    const delay = RETRY_DELAYS[Math.min(this.failures, RETRY_DELAYS.length - 1)]!
    this.failures += 1
    this.log(`No response, retrying in ${delay / 1000}s`)
    this.update({ link: Date.now() - this.downSince >= OFFLINE_AFTER ? 'offline' : 'waking' })
    this.setTimer(() => this.connect(), delay)
  }

  private dropSocket() {
    if (!this.socket) return
    this.socket.onmessage = null
    this.socket.onclose = null
    this.socket.close()
    this.socket = null
  }

  private setTimer(callback: (() => void) | undefined, delay = 0) {
    clearTimeout(this.timer)
    this.timer = callback && setTimeout(callback, delay)
  }

  private update(change: Partial<TelemetryState>) {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((listener) => listener())
  }
}
