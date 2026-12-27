import { useState, type ReactNode } from 'react'
import { apiUrl } from '../lib/config'
import { formatTime, formatUptime } from '../lib/format'
import type { LinkState, TelemetryClient, TelemetryState } from '../lib/telemetry'

const LINK: Record<LinkState, { label: string; detail: string; light: string }> = {
  connecting: { label: 'Connecting', detail: 'Opening a connection', light: 'light-waiting' },
  live: { label: 'Live', detail: 'Receiving updates', light: 'light-live' },
  waking: { label: 'Waking up', detail: 'Backend is starting or restarting', light: 'light-waiting' },
  offline: { label: 'Offline', detail: 'Backend unreachable, still retrying', light: 'light-offline' },
}

function Reading({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-dim">{name}</dt>
      <dd className="truncate">{children}</dd>
    </div>
  )
}

interface Props {
  client: TelemetryClient
  telemetry: TelemetryState
}

/** The page corner the open panel covers, in pixels, so the graph can keep clear of it. */
export const STATUS_FOOTPRINT = { width: 390, height: 450 }

export function SystemStatus({ client, telemetry }: Props) {
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 64rem)').matches)
  const { link, snapshot, log } = telemetry
  const live = link === 'live'
  const route = snapshot?.last_route

  const sendRequest = async () => {
    try {
      // The result arrives over the telemetry socket like everyone else's requests do.
      const response = await fetch(apiUrl('/api/metrics'))
      if (!response.ok) client.log(`Request failed with ${response.status}`)
    } catch {
      client.log('Request failed, backend did not answer')
    }
  }

  return (
    <aside
      aria-label="System status"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-edge bg-panel font-mono text-xs leading-relaxed sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-88 sm:border"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls="system-status"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span className={`light ${LINK[link].light}`} />
        <span className="font-semibold">System status</span>
        <span role="status" className="ml-auto">
          {LINK[link].label}
        </span>
        <span aria-hidden className="w-3 text-center text-dim">
          {open ? '−' : '+'}
        </span>
      </button>

      <div id="system-status" hidden={!open} className="border-t border-edge px-4 pt-3 pb-4">
        <p className="text-dim">{LINK[link].detail}</p>
        <dl className={`mt-3 space-y-1 ${live ? '' : 'opacity-60'}`}>
          <Reading name="uptime">{snapshot ? formatUptime(snapshot.uptime_seconds) : 'no data'}</Reading>
          <Reading name="active visitors">{snapshot?.active_visitors ?? 'no data'}</Reading>
          <Reading name="requests served">
            {snapshot?.requests_total.toLocaleString('en-GB') ?? 'no data'}
          </Reading>
          <Reading name="last route">
            {route ? `${route.method} ${route.path}` : snapshot ? 'none yet' : 'no data'}
          </Reading>
          <Reading name="response">
            {route ? `${route.status} in ${route.duration_ms} ms` : snapshot ? 'none yet' : 'no data'}
          </Reading>
          <Reading name="store">
            {snapshot ? snapshot.store.backend + (snapshot.store.degraded ? ', degraded' : '') : 'no data'}
          </Reading>
        </dl>
        <ol className="mt-3 h-29 overflow-hidden border-t border-edge pt-3">
          {log.map((line) => (
            <li key={line.id} className="truncate">
              <time className="text-dim">{formatTime(line.at)}</time> {line.text}
            </li>
          ))}
        </ol>
        <button
          type="button"
          disabled={!live}
          onClick={sendRequest}
          className="mt-3 w-full border border-edge px-3 py-2 hover:border-ink disabled:cursor-not-allowed disabled:text-dim disabled:hover:border-edge"
        >
          Send a request
        </button>
      </div>
    </aside>
  )
}
