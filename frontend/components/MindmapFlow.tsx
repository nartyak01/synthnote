'use client'

import { useCallback, useState } from 'react'
import {
  ReactFlow,
  Controls,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  useReactFlow,
  addEdge,
  Panel,
  ConnectionMode,
  type NodeProps,
  type EdgeProps,
  type Node,
  type Edge,
  type Connection,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { mindmapToReactFlow } from '@/lib/mindmap-transform'
import type { MindmapEnriched } from '@/lib/mindmap-types'

// MindMup color palette
const BRANCH_COLORS = [
  '#e74c3c', '#3498db', '#2ecc71', '#f39c12',
  '#9b59b6', '#1abc9c', '#e91e63', '#00bcd4',
]
const ROOT_COLOR = '#4a5568'

// Hierarchical layout: root centered, L1 branches split left/right, L2 extends outward
function applyMindmapLayout(nodes: Node[], edges: Edge[]): Node[] {
  const X_ROOT = 0
  const X_L1 = 260, X_L2 = 500
  const Y_L1 = 90, Y_L2 = 66

  const parentMap: Record<string, string> = {}
  edges.filter(e => e.id.startsWith('tree-')).forEach(e => { parentMap[e.target] = e.source })

  const root = nodes.find(n => !parentMap[n.id])
  if (!root) return nodes

  const l1 = nodes.filter(n => parentMap[n.id] === root.id)
  const half = Math.ceil(l1.length / 2)
  // Even index → right, odd index → left (interleaved for visual balance)
  const rightL1 = l1.filter((_, i) => i % 2 === 0)
  const leftL1  = l1.filter((_, i) => i % 2 !== 0)

  const posMap: Record<string, { x: number; y: number; side: 'left' | 'right' }> = {
    [root.id]: { x: X_ROOT, y: 0, side: 'right' },
  }

  const placeGroup = (group: Node[], side: 'left' | 'right') => {
    const xSign = side === 'right' ? 1 : -1
    const totalH = (group.length - 1) * Y_L1
    group.forEach((n, i) => {
      posMap[n.id] = { x: xSign * X_L1, y: i * Y_L1 - totalH / 2, side }
      const children = nodes.filter(ch => parentMap[ch.id] === n.id)
      if (children.length === 0) return
      const p = posMap[n.id]
      const cTotalH = (children.length - 1) * Y_L2
      children.forEach((ch, j) => {
        posMap[ch.id] = { x: xSign * X_L2, y: p.y + j * Y_L2 - cTotalH / 2, side }
      })
    })
  }

  placeGroup(rightL1, 'right')
  placeGroup(leftL1, 'left')

  // Vertically center left vs right groups relative to each other
  const rightYs = rightL1.map(n => posMap[n.id]?.y ?? 0)
  const leftYs  = leftL1.map(n  => posMap[n.id]?.y ?? 0)
  const rightMid = rightYs.length ? (Math.min(...rightYs) + Math.max(...rightYs)) / 2 : 0
  const leftMid  = leftYs.length  ? (Math.min(...leftYs)  + Math.max(...leftYs))  / 2 : 0
  const shift = rightMid - leftMid
  if (Math.abs(shift) > 1) {
    leftL1.forEach(n => {
      if (posMap[n.id]) posMap[n.id].y += shift / 2
      nodes.filter(ch => parentMap[ch.id] === n.id).forEach(ch => {
        if (posMap[ch.id]) posMap[ch.id].y += shift / 2
      })
    })
    rightL1.forEach(n => {
      if (posMap[n.id]) posMap[n.id].y -= shift / 2
      nodes.filter(ch => parentMap[ch.id] === n.id).forEach(ch => {
        if (posMap[ch.id]) posMap[ch.id].y -= shift / 2
      })
    })
  }

  void half // suppress unused warning

  return nodes.map(n => {
    const p = posMap[n.id]
    return p ? { ...n, position: { x: p.x, y: p.y }, data: { ...n.data, side: p.side } } : n
  })
}

// Assign branch colors and edge type
function withBranchColors(nodes: Node[], edges: Edge[]): { nodes: Node[]; edges: Edge[] } {
  const parentMap: Record<string, string> = {}
  edges.filter(e => e.id.startsWith('tree-')).forEach(e => { parentMap[e.target] = e.source })
  const root = nodes.find(n => !parentMap[n.id])
  if (!root) return { nodes, edges }

  const colorMap: Record<string, string> = { [root.id]: ROOT_COLOR }
  nodes.filter(n => parentMap[n.id] === root.id).forEach((n, i) => {
    const c = BRANCH_COLORS[i % BRANCH_COLORS.length]
    colorMap[n.id] = c
    nodes.filter(ch => parentMap[ch.id] === n.id).forEach(ch => { colorMap[ch.id] = c })
  })

  return {
    nodes: nodes.map(n => ({ ...n, data: { ...n.data, branchColor: colorMap[n.id] ?? ROOT_COLOR } })),
    edges: edges.map(e => {
      const isTree = e.id.startsWith('tree-')
      return {
        ...e,
        type: 'mindmup',
        animated: !isTree,
        style: {
          stroke: colorMap[e.target] ?? ROOT_COLOR,
          strokeWidth: isTree ? 2.5 : 1.5,
          strokeDasharray: isTree ? undefined : '5 3',
        },
      }
    }),
  }
}

// MindMup cubic bezier S-curve edge with draggable midpoint
function MindmupEdge({ id, sourceX, sourceY, targetX, targetY, style, data }: EdgeProps) {
  const { screenToFlowPosition, setEdges } = useReactFlow()
  const [dragging, setDragging] = useState(false)
  const [hovered, setHovered] = useState(false)

  const color = (style?.stroke as string) ?? ROOT_COLOR
  const off = (data?.mid as { x: number; y: number }) ?? { x: 0, y: 0 }
  const hasMid = off.x !== 0 || off.y !== 0

  const dx = Math.abs(targetX - sourceX) * 0.5
  const goesRight = targetX >= sourceX

  let path: string
  let midX: number, midY: number

  if (!hasMid) {
    // Cubic bezier S-curve
    const cp1x = goesRight ? sourceX + dx : sourceX - dx
    const cp2x = goesRight ? targetX - dx : targetX + dx
    path = `M ${sourceX},${sourceY} C ${cp1x},${sourceY} ${cp2x},${targetY} ${targetX},${targetY}`
    midX = (sourceX + targetX) / 2
    midY = (sourceY + targetY) / 2
  } else {
    // Quadratic bezier through dragged midpoint
    midX = (sourceX + targetX) / 2 + off.x
    midY = (sourceY + targetY) / 2 + off.y
    path = `M ${sourceX},${sourceY} Q ${midX},${midY} ${targetX},${targetY}`
  }

  const onDrag = (e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setDragging(true)
    const move = (ev: MouseEvent) => {
      const p = screenToFlowPosition({ x: ev.clientX, y: ev.clientY })
      setEdges(es => es.map(edge => edge.id !== id ? edge : {
        ...edge,
        data: { ...edge.data, mid: { x: p.x - (sourceX + targetX) / 2, y: p.y - (sourceY + targetY) / 2 } },
      }))
    }
    const up = () => { setDragging(false); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  const showHandle = hovered || dragging || hasMid

  return (
    <g>
      <path d={path} fill="none" style={style} />
      {/* Wide transparent hit area for easy hover */}
      <path d={path} fill="none" strokeWidth={20} stroke="transparent"
        onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} />
      {/* Draggable midpoint handle */}
      <circle cx={midX} cy={midY} r={dragging ? 7 : 5.5}
        fill={color} stroke="#fff" strokeWidth={2}
        opacity={showHandle ? 1 : 0}
        style={{ cursor: dragging ? 'grabbing' : 'grab', transition: 'opacity 0.15s' }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onMouseDown={onDrag}
      />
      {/* Reset button — appears when edge has been bent */}
      {hasMid && hovered && (
        <circle cx={midX + 14} cy={midY - 14} r={5}
          fill="#fff" stroke={color} strokeWidth={1.5}
          style={{ cursor: 'pointer' }}
          onClick={e => {
            e.stopPropagation()
            setEdges(es => es.map(edge => edge.id !== id ? edge
              : { ...edge, data: { ...edge.data, mid: { x: 0, y: 0 } } }))
          }}>
          <title>Reset về thẳng</title>
        </circle>
      )}
    </g>
  )
}

const edgeTypes = { mindmup: MindmupEdge }

type ND = {
  label: string; level: number; description: string; example: string | null
  importance: string; nodeType: string; branchColor: string
  side: 'left' | 'right'
  onLabelChange: (id: string, v: string) => void
  onAddChild: (id: string) => void
  onDelete: (id: string) => void
}

// MindMup-style flat node
function MindmapNode({ data, id, selected }: NodeProps) {
  const d = data as ND
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(d.label)
  const [hovered, setHovered] = useState(false)

  const c = d.branchColor
  const isRoot = d.level === 0
  const isL1 = d.level === 1

  const commit = () => { if (draft.trim()) d.onLabelChange(id, draft.trim()); setEditing(false) }

  const baseStyle: React.CSSProperties = isRoot ? {
    background: ROOT_COLOR,
    color: '#fff',
    fontWeight: 700,
    fontSize: 15,
    borderRadius: 6,
    padding: '13px 22px',
    minWidth: 140,
    maxWidth: 210,
    border: 'none',
    boxShadow: '0 2px 14px rgba(74,85,104,0.3)',
  } : isL1 ? {
    background: c,
    color: '#fff',
    fontWeight: 600,
    fontSize: 13,
    borderRadius: 6,
    padding: '9px 17px',
    minWidth: 110,
    maxWidth: 190,
    border: 'none',
    boxShadow: selected
      ? `0 0 0 2px #fff, 0 0 0 4px ${c}`
      : `0 2px 8px ${c}55`,
  } : d.side === 'left' ? {
    background: '#ffffff',
    color: c,
    fontWeight: 500,
    fontSize: 12,
    borderRadius: 4,
    padding: '7px 13px 7px 12px',
    minWidth: 90,
    maxWidth: 175,
    borderRight: `3px solid ${c}`,
    borderTop: 'none', borderLeft: 'none', borderBottom: 'none',
    boxShadow: selected
      ? `0 0 0 1.5px ${c}88, 0 2px 8px rgba(0,0,0,0.08)`
      : '0 1px 5px rgba(0,0,0,0.08)',
  } : {
    background: '#ffffff',
    color: c,
    fontWeight: 500,
    fontSize: 12,
    borderRadius: 4,
    padding: '7px 12px 7px 13px',
    minWidth: 90,
    maxWidth: 175,
    borderLeft: `3px solid ${c}`,
    borderTop: 'none', borderRight: 'none', borderBottom: 'none',
    boxShadow: selected
      ? `0 0 0 1.5px ${c}88, 0 2px 8px rgba(0,0,0,0.08)`
      : '0 1px 5px rgba(0,0,0,0.08)',
  }

  return (
    <>
      <Handle id="left"  type="target" position={Position.Left}  style={{ opacity: 0, width: 1, height: 1 }} />
      <Handle id="right" type="target" position={Position.Right} style={{ opacity: 0, width: 1, height: 1 }} />

      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onDoubleClick={e => { e.stopPropagation(); setDraft(d.label); setEditing(true) }}
        style={{
          ...baseStyle,
          textAlign: 'center',
          position: 'relative',
          cursor: editing ? 'text' : hovered ? 'pointer' : 'grab',
          userSelect: 'none',
          transition: 'box-shadow 0.15s',
          lineHeight: 1.45,
        }}
      >
        {editing ? (
          <input autoFocus value={draft}
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false) }}
            onClick={e => e.stopPropagation()}
            style={{ background: 'transparent', border: 'none', outline: 'none', width: '100%', color: 'inherit', fontWeight: 'inherit', fontSize: 'inherit', textAlign: 'center', padding: 0 }}
          />
        ) : d.label}

        {(hovered || selected) && !editing && (
          <div onClick={e => e.stopPropagation()}
            style={{ position: 'absolute', top: -10, right: -8, display: 'flex', gap: 3, zIndex: 10 }}>
            {!isRoot && (
              <button title="Xóa" onClick={e => { e.stopPropagation(); d.onDelete(id) }}
                style={{ width: 18, height: 18, borderRadius: '50%', background: '#ef4444', border: '2px solid #fff', cursor: 'pointer', color: '#fff', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 4px rgba(0,0,0,.2)' }}>×</button>
            )}
            <button title="Thêm con" onClick={e => { e.stopPropagation(); d.onAddChild(id) }}
              style={{ width: 18, height: 18, borderRadius: '50%', background: isRoot ? ROOT_COLOR : c, border: '2px solid #fff', cursor: 'pointer', color: '#fff', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 4px rgba(0,0,0,.2)' }}>+</button>
          </div>
        )}
      </div>

      <Handle id="left"  type="source" position={Position.Left}
        style={{ width: 9, height: 9, background: c, border: '2px solid #fff', opacity: hovered ? 0.85 : 0, transition: 'opacity 0.15s', cursor: 'crosshair' }} />
      <Handle id="right" type="source" position={Position.Right}
        style={{ width: 9, height: 9, background: c, border: '2px solid #fff', opacity: hovered ? 0.85 : 0, transition: 'opacity 0.15s', cursor: 'crosshair' }} />
    </>
  )
}

const nodeTypes = { mindmapNode: MindmapNode }

type PopupAnchor = { x: number; y: number }

const IMPORTANCE_LABEL: Record<string, string> = { high: 'Quan trọng cao', medium: 'Trung bình', low: 'Ít quan trọng' }
const NODETYPE_LABEL: Record<string, string> = { concept: 'Khái niệm', process: 'Quy trình', formula: 'Công thức', term: 'Thuật ngữ' }

function NodePopup({ node, anchor, allNodes, allEdges, onClose }: {
  node: Node | null
  anchor: PopupAnchor | null
  allNodes: Node[]
  allEdges: Edge[]
  onClose: () => void
}) {
  if (!node || !anchor) return null
  const d = node.data as ND
  const c = d.branchColor

  // Find child nodes via tree edges
  const childIds = allEdges.filter(e => e.id.startsWith('tree-') && e.source === node.id).map(e => e.target)
  const children = allNodes.filter(n => childIds.includes(n.id)).map(n => n.data as ND)

  // Find parent node
  const parentEdge = allEdges.find(e => e.id.startsWith('tree-') && e.target === node.id)
  const parent = parentEdge ? (allNodes.find(n => n.id === parentEdge.source)?.data as ND | undefined) : undefined

  const POPUP_W = 320
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const goLeft = anchor.x + POPUP_W + 20 > vw
  const left = goLeft ? anchor.x - POPUP_W - 10 : anchor.x + 14
  const top = Math.max(10, Math.min(anchor.y - 24, vh - 420))

  return (
    <>
      <style>{`@keyframes mmPopIn { from { opacity:0;transform:scale(0.93) } to { opacity:1;transform:scale(1) } }`}</style>
      <div style={{ position: 'fixed', inset: 0, zIndex: 9998 }} onClick={onClose} />
      <div
        onClick={e => e.stopPropagation()}
        style={{
          position: 'fixed', left, top, width: POPUP_W, zIndex: 9999,
          background: '#fff', borderRadius: 14,
          boxShadow: '0 16px 48px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.07)',
          border: `1.5px solid ${c}44`,
          overflow: 'hidden',
          animation: 'mmPopIn 0.15s cubic-bezier(0.34,1.56,0.64,1)',
          maxHeight: vh - top - 16,
          display: 'flex', flexDirection: 'column',
        }}
      >
        {/* Color bar */}
        <div style={{ height: 4, background: `linear-gradient(90deg, ${c}, ${c}88)`, flexShrink: 0 }} />

        <div style={{ overflowY: 'auto', flex: 1 }}>
          {/* Header */}
          <div style={{ padding: '14px 16px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              {parent && (
                <div style={{ fontSize: 11, color: '#aaa', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#ccc' }} />
                  {parent.label}
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: c, flexShrink: 0 }} />
                <span style={{ fontWeight: 800, fontSize: 14.5, color: '#111', lineHeight: 1.3 }}>{d.label}</span>
              </div>
            </div>
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: '#ccc', lineHeight: 1, flexShrink: 0, padding: '0 0 0 10px' }}>×</button>
          </div>

          {/* Tags */}
          <div style={{ padding: '8px 16px 0', display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: `${c}18`, color: c, fontWeight: 700 }}>
              {NODETYPE_LABEL[d.nodeType] ?? d.nodeType}
            </span>
            <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: '#f3f4f6', color: '#666', fontWeight: 500 }}>
              {IMPORTANCE_LABEL[d.importance] ?? d.importance}
            </span>
          </div>

          {/* Description */}
          <div style={{ padding: '12px 16px 0' }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: '#aaa', marginBottom: 6 }}>Mô tả</div>
            {d.description
              ? <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.75, color: '#333' }}>{d.description}</p>
              : <p style={{ margin: 0, fontSize: 13, color: '#bbb', fontStyle: 'italic' }}>Không có mô tả.</p>
            }
          </div>

          {/* Example */}
          {d.example && (
            <div style={{ padding: '12px 16px 0' }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: '#aaa', marginBottom: 6 }}>Ví dụ</div>
              <div style={{ background: '#f8f9fa', borderRadius: 8, padding: '10px 13px', fontSize: 12.5, fontFamily: 'monospace', color: '#333', borderLeft: `3px solid ${c}`, lineHeight: 1.6 }}>
                {d.example}
              </div>
            </div>
          )}

          {/* Children */}
          {children.length > 0 && (
            <div style={{ padding: '12px 16px 0' }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: '#aaa', marginBottom: 8 }}>
                Mục con ({children.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {children.map((ch, i) => (
                  <div key={i} style={{ borderRadius: 9, background: `${c}08`, border: `1px solid ${c}22`, padding: '9px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: ch.description ? 4 : 0 }}>
                      <div style={{ width: 6, height: 6, borderRadius: '50%', background: c, flexShrink: 0 }} />
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: '#222' }}>{ch.label}</span>
                    </div>
                    {ch.description && (
                      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: '#666', paddingLeft: 12 }}>{ch.description}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ height: 16 }} />
        </div>
      </div>
    </>
  )
}

export default function MindmapFlow({ data }: { data: MindmapEnriched }) {
  const { nodes: rn, edges: re } = mindmapToReactFlow(data)

  const validRe = re.filter(e => e.id.startsWith('tree-'))
  const { nodes: cn, edges: ce } = withBranchColors(rn, validRe)
  const initNodes = applyMindmapLayout(cn, ce)

  const sideMap: Record<string, 'left' | 'right'> = {}
  initNodes.forEach(n => { sideMap[n.id] = (n.data as { side?: 'left' | 'right' }).side ?? 'right' })
  const ceWithHandles = ce.map(e => {
    const targetSide = sideMap[e.target] ?? 'right'
    const sourceHandle = targetSide === 'right' ? 'right' : 'left'
    const targetHandle = targetSide === 'right' ? 'left' : 'right'
    return { ...e, sourceHandle, targetHandle }
  })

  const [nodes, setNodes, onNodesChange] = useNodesState(initNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(ceWithHandles)
  const [selected, setSelected] = useState<Node | null>(null)
  const [popupAnchor, setPopupAnchor] = useState<PopupAnchor | null>(null)

  const onLabelChange = useCallback((id: string, label: string) => {
    setNodes(ns => ns.map(n => n.id === id ? { ...n, data: { ...n.data, label } } : n))
  }, [setNodes])

  const onDelete = useCallback((id: string) => {
    setNodes(ns => ns.filter(n => n.id !== id))
    setEdges(es => es.filter(e => e.source !== id && e.target !== id))
    setSelected(s => s?.id === id ? null : s)
    setPopupAnchor(null)
  }, [setNodes, setEdges])

  const onAddChild = useCallback((parentId: string) => {
    const newId = `node-${Date.now()}`
    const parent = nodes.find(n => n.id === parentId)
    if (!parent) return
    const c = (parent.data as ND).branchColor
    const lvl = (parent.data as ND).level
    const side = (parent.data as ND).side ?? 'right'
    setNodes(ns => [...ns, {
      id: newId, type: 'mindmapNode',
      position: { x: parent.position.x + (side === 'right' ? 240 : -240), y: parent.position.y + 50 },
      data: { label: 'Node mới', level: lvl + 1, description: '', example: null, importance: 'medium', nodeType: 'concept', branchColor: c, side },
    }])
    const sourceHandle = side === 'right' ? 'right' : 'left'
    const targetHandle = side === 'right' ? 'left' : 'right'
    setEdges(es => [...es, {
      id: `tree-${parentId}-${newId}`, source: parentId, target: newId,
      sourceHandle, targetHandle,
      type: 'mindmup', style: { strokeWidth: 2.5, stroke: c },
    }])
  }, [nodes, setNodes, setEdges])

  const onConnect = useCallback((conn: Connection) => {
    const src = nodes.find(n => n.id === conn.source)
    const c = src ? (src.data as ND).branchColor : ROOT_COLOR
    setEdges(es => addEdge({ ...conn, type: 'mindmup', style: { strokeWidth: 2, stroke: c } }, es))
  }, [nodes, setEdges])

  const closePopup = useCallback(() => { setSelected(null); setPopupAnchor(null) }, [])

  const onNodeClick = useCallback((e: React.MouseEvent, node: Node) => {
    setSelected(prev => {
      if (prev?.id === node.id) { setPopupAnchor(null); return null }
      setPopupAnchor({ x: e.clientX, y: e.clientY })
      return node
    })
  }, [])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const onInit = useCallback((rf: any) => { rf.fitView({ padding: 0.18, duration: 500 }) }, [])

  const withCbs = nodes.map(n => ({ ...n, data: { ...n.data, onLabelChange, onAddChild, onDelete } }))

  return (
    <div style={{ width: '100%', background: '#fff', borderRadius: 12, overflow: 'hidden', border: '1px solid #f0f0f0' }}>
      <div style={{ position: 'relative', width: '100%', height: 520 }}>
        <ReactFlow
          nodes={withCbs}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={onNodeClick}
          onPaneClick={closePopup}
          onInit={onInit}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          connectionMode={ConnectionMode.Loose}
          edgesReconnectable
          deleteKeyCode={['Backspace', 'Delete']}
          minZoom={0.2}
          maxZoom={2}
        >
          <Controls />
          <Panel position="top-left">
            <div style={{ background: 'rgba(255,255,255,0.88)', backdropFilter: 'blur(4px)', border: '1px solid #e8e8e8', borderRadius: 7, padding: '4px 11px', fontSize: 11, color: '#bbb' }}>
              Click: xem tóm tắt · Double-click: đổi tên · Del: xóa
            </div>
          </Panel>
        </ReactFlow>
      </div>
      <NodePopup node={selected} anchor={popupAnchor} allNodes={nodes} allEdges={edges} onClose={closePopup} />
    </div>
  )
}
