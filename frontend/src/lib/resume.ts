import data from '../../../backend/data/resume.json'

export interface Project {
  id: string
  name: string
  tagline: string | null
  summary: string
  tech: string[]
  highlights: string[]
}

export interface Resume {
  name: string
  role: string
  location: string
  education: {
    degree: string
    institution: string
    location: string
    start: string
    end: string
    expected: boolean
  }[]
  skills: { category: string; items: string[] }[]
  hackathons: { name: string; date: string; venue: string; contributions: string[] }[]
  projects: Project[]
}

/** Compiled into the bundle, so the page renders without a backend. */
export const bundledResume: Resume = data

const RESUME_KEYS = Object.keys(data) as (keyof Resume)[]

/** A static host may answer /api/* with its own HTML or JSON, so check before trusting it. */
export async function fetchResume(url: string, signal: AbortSignal): Promise<Resume> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`GET ${url} returned ${response.status}`)
  const body = (await response.json()) as Resume
  if (!RESUME_KEYS.every((key) => key in body)) throw new Error(`GET ${url} is not a resume`)
  return body
}
