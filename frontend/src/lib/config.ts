const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

export const apiUrl = (path: string) => base + path

export const telemetryUrl = () =>
  new URL(`${base}/ws/telemetry`, window.location.href).href.replace(/^http/, 'ws')
