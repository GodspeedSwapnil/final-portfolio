import { useMemo, useState } from 'react'
import { buildGraph, channelColor, projectNodeId, relatedTo, type Graph } from '../lib/graph'
import type { Resume } from '../lib/resume'
import { ProjectGraph } from './ProjectGraph'

function describeSelection(resume: Resume, graph: Graph, selected: string | null): string {
  const node = graph.nodes.find((candidate) => candidate.id === selected)
  if (!node) return 'Select a project or technology to trace its connections. Drag to rearrange.'
  if (node.kind === 'project') {
    return resume.projects.find((project) => projectNodeId(project.id) === node.id)!.summary
  }
  const related = relatedTo(graph, node.id)
  const users = resume.projects.filter((project) => related.has(projectNodeId(project.id)))
  return `${node.label} is used in ${users.map((project) => project.name).join(', ')}.`
}

export function Hero({ resume }: { resume: Resume }) {
  const graph = useMemo(() => buildGraph(resume), [resume])
  const [selected, setSelected] = useState<string | null>(null)
  const toggle = (id: string) => setSelected((current) => (current === id ? null : id))

  return (
    <header className="border-b border-line lg:grid lg:h-svh lg:min-h-[44rem] lg:grid-cols-[28rem_1fr]">
      <div className="flex flex-col px-5 py-10 sm:px-10 lg:py-12 lg:pr-10">
        <h1 className="text-[clamp(2.75rem,12vw,3.6rem)] leading-[0.95] font-bold tracking-tight font-stretch-expanded">
          {resume.name}
        </h1>
        <p className="mt-6 text-lg">{resume.role}</p>
        <p className="text-dim">{resume.location}</p>

        <ul className="mt-10 border-t border-line lg:mt-auto">
          {resume.projects.map((project, channel) => {
            const id = projectNodeId(project.id)
            return (
              <li key={id} className="border-b border-line">
                <button
                  type="button"
                  aria-pressed={selected === id}
                  onClick={() => toggle(id)}
                  className="flex w-full items-center gap-3 py-2.5 text-left font-medium hover:bg-panel aria-pressed:bg-panel"
                >
                  <span
                    className="h-5 shrink-0 transition-[width]"
                    style={{
                      background: channelColor(channel),
                      width: selected === id ? '1.25rem' : '0.375rem',
                    }}
                  />
                  {project.name}
                </button>
              </li>
            )
          })}
        </ul>
        <p aria-live="polite" className="mt-4 text-dim lg:min-h-24">
          {describeSelection(resume, graph, selected)}
        </p>
      </div>
      <div className="graticule h-[34rem] border-t border-line lg:h-full lg:border-t-0 lg:border-l lg:min-h-0">
        <ProjectGraph graph={graph} selected={selected} onSelect={toggle} />
      </div>
    </header>
  )
}
