import { expect, test } from 'vitest'
import { buildGraph, relatedTo } from './graph'
import { bundledResume } from './resume'

const graph = buildGraph(bundledResume)

test('every project and each distinct technology becomes one node', () => {
  const tech = new Set(bundledResume.projects.flatMap((project) => project.tech))
  expect(graph.nodes).toHaveLength(bundledResume.projects.length + tech.size)
  expect(new Set(graph.nodes.map((node) => node.id)).size).toBe(graph.nodes.length)
})

test('a shared technology links to each project that uses it', () => {
  const fastapi = graph.links.filter((link) => link.tech === 'tech:FastAPI')
  expect(fastapi.map((link) => link.project)).toEqual([
    'project:nirmaan',
    'project:student-erp',
    'project:finpath',
  ])
  expect(graph.nodes.find((node) => node.id === 'tech:FastAPI')).toMatchObject({ uses: 3 })
})

test('links carry the channel of their project', () => {
  expect(graph.links.find((link) => link.tech === 'tech:HTML5')?.channel).toBe(2)
})

test('relatedTo returns a node and its direct neighbours only', () => {
  expect(relatedTo(graph, 'tech:JavaScript')).toEqual(
    new Set(['tech:JavaScript', 'project:tab-goblin', 'project:finpath']),
  )
})
