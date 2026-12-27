import {
  drag,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  select,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3'
import { channelColor, relatedTo, type Graph, type GraphNode } from '../lib/graph'

type SimNode = GraphNode & SimulationNodeDatum
interface SimLink extends SimulationLinkDatum<SimNode> {
  source: SimNode
  target: SimNode
  channel: number
}

export interface ForceGraph {
  /** `corner` is the size of a bottom-right area that nodes must stay out of. */
  resize(width: number, height: number, corner: { width: number; height: number }): void
  select(id: string | null): void
  destroy(): void
}

const EDGE = { x: 56, top: 28, bottom: 44 }
const PROJECT_SIZE = 26

const radius = (node: SimNode) => (node.kind === 'project' ? PROJECT_SIZE / 2 : 4 + node.uses * 2)

/** Draws into `svg`, which must contain an empty <g data-graph>. */
export function createForceGraph(
  svg: SVGSVGElement,
  graph: Graph,
  { onSelect, animate }: { onSelect: (id: string) => void; animate: boolean },
): ForceGraph {
  const nodes: SimNode[] = graph.nodes.map((node) => ({ ...node }))
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const links: SimLink[] = graph.links.map((link) => ({
    source: byId.get(link.project)!,
    target: byId.get(link.tech)!,
    channel: link.channel,
  }))
  let width = 0
  let height = 0
  let corner = { width: 0, height: 0 }

  const root = select(svg).select<SVGGElement>('[data-graph]')
  root.selectAll('*').remove()

  const linkLines = root
    .append('g')
    .selectAll('line')
    .data(links)
    .join('line')
    .attr('class', 'graph-link')
    .style('stroke', (link) => channelColor(link.channel))

  const nodeGroups = root
    .append('g')
    .selectAll<SVGGElement, SimNode>('g')
    .data(nodes)
    .join('g')
    .attr('class', (node) => `graph-node graph-node-${node.kind}`)
    .attr('role', 'button')
    .attr('tabindex', 0)
    .attr('aria-pressed', 'false')
    .attr('aria-label', (node) =>
      node.kind === 'project' ? `${node.label}, project` : `${node.label}, technology`,
    )
    .on('click', (_event, node) => onSelect(node.id))
    .on('keydown', (event: KeyboardEvent, node) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      onSelect(node.id)
    })

  // An invisible target large enough to tap.
  nodeGroups.append('circle').attr('class', 'graph-hit').attr('r', 22)
  nodeGroups
    .append('circle')
    .attr('class', 'graph-ring')
    .attr('r', (node) => (node.kind === 'project' ? PROJECT_SIZE * 0.75 + 2 : radius(node) + 6))
  nodeGroups
    .filter((node) => node.kind === 'project')
    .append('rect')
    .attr('class', 'graph-mark')
    .attr('x', -PROJECT_SIZE / 2)
    .attr('y', -PROJECT_SIZE / 2)
    .attr('width', PROJECT_SIZE)
    .attr('height', PROJECT_SIZE)
    .style('fill', (node) => (node.kind === 'project' ? channelColor(node.channel) : null))
  nodeGroups
    .filter((node) => node.kind === 'tech')
    .append('circle')
    .attr('class', 'graph-mark')
    .attr('r', radius)
  nodeGroups
    .append('text')
    .attr('text-anchor', 'middle')
    .attr('y', (node) => radius(node) + 20)
    .text((node) => node.label)

  const linkForce = forceLink<SimNode, SimLink>(links)
  const chargeForce = forceManyBody<SimNode>()
  const simulation = forceSimulation(nodes)
    .force('link', linkForce)
    .force('charge', chargeForce)
    .force('x', forceX<SimNode>())
    .force('y', forceY<SimNode>())
    .force(
      'collide',
      forceCollide<SimNode>((node) => Math.max(radius(node) + 18, node.label.length * 3.6)),
    )
    .on('tick', draw)
    .stop()

  function draw() {
    for (const node of nodes) {
      node.x = Math.max(EDGE.x, Math.min(width - EDGE.x, node.x ?? 0))
      node.y = Math.max(EDGE.top, Math.min(height - EDGE.bottom, node.y ?? 0))
      // Leave the covered corner by its nearer edge.
      const overX = corner.width && node.x - (width - corner.width - EDGE.x)
      const overY = corner.height && node.y - (height - corner.height - EDGE.bottom)
      if (overX > 0 && overY > 0) {
        if (overX < overY) node.x -= overX
        else node.y -= overY
      }
    }
    linkLines
      .attr('x1', (link) => link.source.x!)
      .attr('y1', (link) => link.source.y!)
      .attr('x2', (link) => link.target.x!)
      .attr('y2', (link) => link.target.y!)
    nodeGroups.attr('transform', (node) => `translate(${node.x},${node.y})`)
  }

  function settle(alpha: number) {
    simulation.alpha(alpha)
    if (animate) {
      simulation.restart()
    } else {
      simulation.tick(300)
      draw()
    }
  }

  nodeGroups.call(
    drag<SVGGElement, SimNode>()
      .on('start', (event, node) => {
        if (animate && !event.active) simulation.alphaTarget(0.25).restart()
        node.fx = node.x
        node.fy = node.y
      })
      .on('drag', (event, node) => {
        node.fx = event.x
        node.fy = event.y
        if (!animate) {
          node.x = event.x
          node.y = event.y
          draw()
        }
      })
      .on('end', (event, node) => {
        if (!event.active) simulation.alphaTarget(0)
        node.fx = null
        node.fy = null
      }),
  )

  return {
    resize(nextWidth, nextHeight, nextCorner) {
      const first = width === 0
      width = nextWidth
      height = nextHeight
      corner = nextCorner
      const centerX = (width - corner.width * 0.35) / 2
      const centerY = (height - corner.height * 0.35) / 2
      const scale = Math.min(width, height)
      linkForce.distance(scale * 0.2).strength(0.5)
      chargeForce.strength(-scale * 0.9)
      // Pull harder along the shorter axis so the layout takes the shape of the screen.
      simulation.force('x', forceX<SimNode>(centerX).strength((0.07 * scale) / width))
      simulation.force('y', forceY<SimNode>(centerY).strength((0.07 * scale) / height))
      if (first) {
        // Start near the final layout, so it settles into place instead of exploding.
        nodes.forEach((node, index) => {
          const angle = (index / nodes.length) * 2 * Math.PI
          node.x = centerX + Math.cos(angle) * width * 0.3
          node.y = centerY + Math.sin(angle) * height * 0.3
        })
        simulation.tick(animate ? 60 : 0)
      }
      settle(first ? 0.6 : 0.3)
    },
    select(id) {
      const related = id ? relatedTo(graph, id) : null
      nodeGroups
        .attr('aria-pressed', (node) => String(node.id === id))
        .classed('is-selected', (node) => node.id === id)
        .classed('is-dimmed', (node) => related !== null && !related.has(node.id))
      linkLines
        .classed('is-active', (link) => link.source.id === id || link.target.id === id)
        .classed(
          'is-dimmed',
          (link) => id !== null && link.source.id !== id && link.target.id !== id,
        )
    },
    destroy() {
      simulation.stop()
      root.selectAll('*').remove()
    },
  }
}
