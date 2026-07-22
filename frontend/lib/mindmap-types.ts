export interface MindmapNode {
  id: string
  label: string
  level: number   // 0=root, 1=topic, 2=subtopic
  parent_id: string | null
}

export interface MindmapEdge {
  source: string
  target: string
  relation: string
  label: string
}

export interface MindmapNodeEnriched extends MindmapNode {
  description: string
  example: string | null
  importance: 'high' | 'medium' | 'low'
  type: 'concept' | 'process' | 'formula' | 'term'
}

export interface MindmapEnriched {
  nodes: MindmapNodeEnriched[]
  edges: MindmapEdge[]
}
