import { useEffect, useRef } from 'react'
import { createForceGraph, type ForceGraph } from '../graph/forceGraph'
import type { Graph } from '../lib/graph'
import { STATUS_FOOTPRINT } from './SystemStatus'

interface Props {
  graph: Graph
  selected: string | null
  onSelect: (id: string) => void
}

export function ProjectGraph({ graph, selected, onSelect }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const graphRef = useRef<ForceGraph | null>(null)
  const onSelectRef = useRef(onSelect)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    const svg = svgRef.current!
    const forceGraph = createForceGraph(svg, graph, {
      onSelect: (id) => onSelectRef.current(id),
      animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    graphRef.current = forceGraph
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect
      if (width === 0 || height === 0) return
      // Below this breakpoint the panel starts collapsed and the graph scrolls clear of it.
      const wide = window.matchMedia('(min-width: 64rem)').matches
      forceGraph.resize(width, height, wide ? STATUS_FOOTPRINT : { width: 0, height: 0 })
    })
    observer.observe(svg)
    return () => {
      observer.disconnect()
      forceGraph.destroy()
      graphRef.current = null
    }
  }, [graph])

  useEffect(() => graphRef.current?.select(selected), [graph, selected])

  return (
    <svg
      ref={svgRef}
      role="group"
      aria-label="Graph of projects and the technologies they use"
      className="block h-full w-full"
    >
      <g data-graph />
    </svg>
  )
}
