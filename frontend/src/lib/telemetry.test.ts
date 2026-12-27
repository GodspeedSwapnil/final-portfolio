import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { TelemetryClient, type Snapshot } from './telemetry'

class FakeSocket {
  static all: FakeSocket[] = []
  static get latest() {
    return FakeSocket.all.at(-1)!
  }
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  closed = false
  constructor(readonly url: string) {
    FakeSocket.all.push(this)
  }
  close() {
    this.closed = true
  }
}

const snapshot: Snapshot = {
  uptime_seconds: 5,
  active_visitors: 1,
  requests_total: 0,
  last_route: null,
  store: { backend: 'memory', degraded: false },
}
const deliver = (data: unknown = snapshot) =>
  FakeSocket.latest.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) })

let client: TelemetryClient

beforeEach(() => {
  vi.useFakeTimers()
  FakeSocket.all = []
  client = new TelemetryClient('ws://test/ws/telemetry', FakeSocket)
  client.start()
})
afterEach(() => {
  client.stop()
  vi.useRealTimers()
})

test('is live once the first snapshot arrives, not when the socket opens', () => {
  expect(client.getState().link).toBe('connecting')
  FakeSocket.latest.onopen?.()
  expect(client.getState().link).toBe('connecting')
  deliver()
  expect(client.getState()).toMatchObject({ link: 'live', snapshot })
})

test('retries with growing delays while the backend may be waking up', () => {
  FakeSocket.latest.onclose?.()
  expect(client.getState().link).toBe('waking')
  vi.advanceTimersByTime(1000)
  expect(FakeSocket.all).toHaveLength(2)
  FakeSocket.latest.onclose?.()
  vi.advanceTimersByTime(1000)
  expect(FakeSocket.all).toHaveLength(2)
  vi.advanceTimersByTime(1000)
  expect(FakeSocket.all).toHaveLength(3)
})

test('gives up on a handshake that hangs', () => {
  const hung = FakeSocket.latest
  vi.advanceTimersByTime(10_000)
  expect(hung.closed).toBe(true)
  expect(client.getState().link).toBe('waking')
})

test('reports offline after 90 seconds, keeps trying, and recovers', () => {
  for (let second = 0; second < 130; second++) {
    FakeSocket.latest.onclose?.()
    vi.advanceTimersByTime(1000)
  }
  expect(client.getState().link).toBe('offline')
  const attempts = FakeSocket.all.length
  for (let second = 0; second < 40 && FakeSocket.all.length === attempts; second++) {
    vi.advanceTimersByTime(1000)
  }
  expect(FakeSocket.all).toHaveLength(attempts + 1)
  deliver()
  expect(client.getState().link).toBe('live')
})

test('reconnects when an open socket goes silent, keeping the last snapshot', () => {
  deliver()
  const silent = FakeSocket.latest
  vi.advanceTimersByTime(10_000)
  expect(silent.closed).toBe(true)
  expect(client.getState()).toMatchObject({ link: 'waking', snapshot })
})

test('ignores malformed messages', () => {
  deliver('<!doctype html>')
  deliver({ hello: 'world' })
  expect(client.getState()).toMatchObject({ link: 'connecting', snapshot: null })
})

test('logs each newly served route once', () => {
  const served = {
    ...snapshot,
    last_route: { method: 'GET', path: '/api/resume', status: 200, duration_ms: 1, at: '2026-01-01T00:00:00Z' },
  }
  deliver(served)
  deliver(served)
  const lines = client.getState().log.filter((line) => line.text.includes('/api/resume'))
  expect(lines).toHaveLength(1)
})

test('stop closes the socket and schedules nothing further', () => {
  client.stop()
  expect(FakeSocket.latest.closed).toBe(true)
  vi.advanceTimersByTime(120_000)
  expect(FakeSocket.all).toHaveLength(1)
})
