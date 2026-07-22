import type { Node, Edge } from '@xyflow/react'
import type { MindmapEnriched } from './mindmap-types'

const IMPORTANCE_BG: Record<string, string> = {
  high:   'oklch(0.55 0.215 286)',
  medium: 'oklch(0.62 0.19 300)',
  low:    'oklch(0.70 0.10 286)',
}

const TYPE_ICON: Record<string, string> = {
  concept: '💡',
  process: '⚙️',
  formula: '∑',
  term:    '📖',
}

export function mindmapToReactFlow(data: MindmapEnriched): {
  nodes: Node[]
  edges: Edge[]
} {
  const rfNodes: Node[] = data.nodes.map((n) => ({
    id: n.id,
    type: 'mindmapNode',
    position: { x: 0, y: 0 },   // overwritten by dagre in MindmapFlow
    data: {
      label:       n.label,
      level:       n.level,
      description: n.description,
      example:     n.example,
      importance:  n.importance,
      nodeType:    n.type,
      bg:          IMPORTANCE_BG[n.importance] ?? IMPORTANCE_BG.medium,
      icon:        TYPE_ICON[n.type] ?? '',
    },
  }))

  // Tree edges (parent → child) — solid
  const treeEdges: Edge[] = data.nodes
    .filter((n) => n.parent_id !== null)
    .map((n) => ({
      id:     `tree-${n.parent_id}-${n.id}`,
      source: n.parent_id!,
      target: n.id,
      type:   'smoothstep',
      style:  { strokeWidth: 1.5 },
    }))

  return { nodes: rfNodes, edges: treeEdges }
}
