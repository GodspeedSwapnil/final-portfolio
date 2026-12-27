import type { Resume } from './resume'

export type GraphNode = { id: string; label: string } & (
  | { kind: 'project'; channel: number }
  | { kind: 'tech'; uses: number }
)

export interface GraphLink {
  project: string
  tech: string
  channel: number
}

export interface Graph {
  nodes: GraphNode[]
  links: GraphLink[]
}

const CHANNEL_COUNT = 4

/** The CSS colour of a project's trace. */
export const channelColor = (channel: number) => `var(--color-ch${(channel % CHANNEL_COUNT) + 1})`

export const projectNodeId = (projectId: string) => `project:${projectId}`

export function buildGraph({ projects }: Resume): Graph {
  const links = projects.flatMap((project, channel) =>
    project.tech.map((name) => ({
      project: projectNodeId(project.id),
      tech: `tech:${name}`,
      channel,
    })),
  )
  const techNames = [...new Set(projects.flatMap((project) => project.tech))]
  return {
    nodes: [
      ...projects.map((project, channel) => ({
        id: projectNodeId(project.id),
        label: project.name,
        kind: 'project' as const,
        channel,
      })),
      ...techNames.map((name) => ({
        id: `tech:${name}`,
        label: name,
        kind: 'tech' as const,
        uses: links.filter((link) => link.tech === `tech:${name}`).length,
      })),
    ],
    links,
  }
}

export function relatedTo(graph: Graph, id: string): Set<string> {
  const related = new Set([id])
  for (const link of graph.links) {
    if (link.project === id) related.add(link.tech)
    if (link.tech === id) related.add(link.project)
  }
  return related
}
