import { useEffect, useState, useSyncExternalStore } from 'react'
import { Background } from './components/Background'
import { Hero } from './components/Hero'
import { Projects } from './components/Projects'
import { SystemStatus } from './components/SystemStatus'
import { apiUrl, telemetryUrl } from './lib/config'
import { bundledResume, fetchResume } from './lib/resume'
import { TelemetryClient } from './lib/telemetry'

const client = new TelemetryClient(telemetryUrl())

/** The bundled resume immediately, then the backend's copy if it turns out to differ. */
function useResume(live: boolean) {
  const [resume, setResume] = useState(bundledResume)
  useEffect(() => {
    if (!live) return
    const controller = new AbortController()
    fetchResume(apiUrl('/api/resume'), controller.signal)
      .then((latest) =>
        setResume((current) =>
          JSON.stringify(latest) === JSON.stringify(current) ? current : latest,
        ),
      )
      .catch(() => {
        // The bundled copy is already on screen.
      })
    return () => controller.abort()
  }, [live])
  return resume
}

export function App() {
  const telemetry = useSyncExternalStore(client.subscribe, client.getState)
  const resume = useResume(telemetry.link === 'live')

  useEffect(() => {
    client.start()
    return () => client.stop()
  }, [])

  return (
    <>
      <Hero resume={resume} />
      <main className="mx-auto max-w-5xl space-y-28 px-5 pt-24 pb-40 sm:px-10 lg:pb-24">
        <Projects projects={resume.projects} />
        <Background resume={resume} />
      </main>
      <SystemStatus client={client} telemetry={telemetry} />
    </>
  )
}
