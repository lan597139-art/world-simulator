/**
 * 多级世界树面板（M076）。
 *
 * 按 parent_world_id 递归展示用户可见的世界层级，展示层级（level）、根世界与
 * 关系类型，并提供「从该世界创建子世界」入口。层级与根世界由后端在创建/更新
 * 世界时自动贯通，前端只做展示与跳转。
 */
import { useState } from 'react'
import { ChevronRight, Plus, Network } from 'lucide-react'
import type { WorldTreeNode, WorldRelationType } from '../../types/world'
import { WORLD_RELATION_TYPES } from '../../types/world'

const RELATION_LABELS: Record<WorldRelationType, { zh: string; en: string }> = {
  main: { zh: '主世界', en: 'Main' },
  alternate: { zh: '平行世界', en: 'Alternate' },
  fanfic: { zh: '同人世界', en: 'Fanfic' },
  derivative: { zh: '衍生世界', en: 'Derivative' },
}

function WorldTreeNodeView({
  node,
  lang,
  currentWorldId,
  onEnterWorld,
  onCreateSubWorld,
  depth,
}: {
  node: WorldTreeNode
  lang: string
  currentWorldId: string
  onEnterWorld: (id: string) => void
  onCreateSubWorld: (parentId: string) => void
  depth: number
}) {
  const [open, setOpen] = useState(depth < 2)
  const hasChildren = node.children.length > 0
  const isCurrent = node.id === currentWorldId
  const relation = RELATION_LABELS[node.relation_type || 'main']

  return (
    <div style={{ marginLeft: depth === 0 ? 0 : 14 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '4px 6px',
          borderRadius: 8,
          background: isCurrent ? 'rgba(79,124,255,0.12)' : 'transparent',
        }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            style={{
              border: 'none', background: 'transparent', cursor: 'pointer',
              padding: 0, color: 'var(--text-muted)', display: 'inline-flex',
            }}
            aria-label={open ? '收起' : '展开'}
          >
            <ChevronRight size={14} style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
          </button>
        ) : (
          <span style={{ width: 14, display: 'inline-block' }} />
        )}
        <button
          type="button"
          onClick={() => onEnterWorld(node.id)}
          style={{
            border: 'none', background: 'transparent', cursor: 'pointer',
            padding: 0, color: 'var(--text-main)', fontWeight: isCurrent ? 600 : 500,
            fontSize: 13, textAlign: 'left',
          }}
        >
          {node.name}
        </button>
        <span
          style={{
            fontSize: 10, padding: '1px 6px', borderRadius: 999,
            background: 'var(--ws-surface-bg)', color: 'var(--text-muted)',
            border: '1px solid var(--card-border)',
          }}
        >
          {lang === 'zh' ? `L${node.level ?? 0}` : `L${node.level ?? 0}`}
        </span>
        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          {lang === 'zh' ? relation.zh : relation.en}
        </span>
        {node.root_world_id && node.root_world_id !== node.id && (
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
            {lang === 'zh' ? '根: 继承体系' : 'root'}
          </span>
        )}
        <button
          type="button"
          onClick={() => onCreateSubWorld(node.id)}
          style={{
            marginLeft: 'auto',
            display: 'inline-flex', alignItems: 'center', gap: 3,
            border: '1px solid var(--card-border)', background: 'var(--bg-color)',
            color: 'var(--text-main)', borderRadius: 6, padding: '2px 8px',
            fontSize: 11, cursor: 'pointer',
          }}
        >
          <Plus size={11} />
          {lang === 'zh' ? '创建子世界' : 'Sub-world'}
        </button>
      </div>
      {open && hasChildren && (
        <div style={{ marginTop: 2 }}>
          {node.children.map((child) => (
            <WorldTreeNodeView
              key={child.id}
              node={child}
              lang={lang}
              currentWorldId={currentWorldId}
              onEnterWorld={onEnterWorld}
              onCreateSubWorld={onCreateSubWorld}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default function WorldTreePanel({
  roots,
  lang,
  currentWorldId,
  onEnterWorld,
  onCreateSubWorld,
}: {
  roots: WorldTreeNode[]
  lang: string
  currentWorldId: string
  onEnterWorld: (id: string) => void
  onCreateSubWorld: (parentId: string) => void
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 12 }}>
        <Network size={14} />
        {lang === 'zh' ? `世界层级树（${roots.length} 个根世界）` : `World hierarchy (${roots.length} roots)`}
      </div>
      {roots.map((node) => (
        <WorldTreeNodeView
          key={node.id}
          node={node}
          lang={lang}
          currentWorldId={currentWorldId}
          onEnterWorld={onEnterWorld}
          onCreateSubWorld={onCreateSubWorld}
          depth={0}
        />
      ))}
      {roots.length === 0 && (
        <div style={{ color: 'var(--text-muted)', fontSize: 12, padding: '8px 6px' }}>
          {lang === 'zh' ? '暂无世界。' : 'No worlds yet.'}
        </div>
      )}
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
        {lang === 'zh'
          ? `关系类型：${WORLD_RELATION_TYPES.map((r) => r.label).join(' / ')}`
          : `Relations: ${WORLD_RELATION_TYPES.map((r) => r.label).join(' / ')}`}
      </div>
    </div>
  )
}
