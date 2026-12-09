
export type WorldType =
  | 'reality'
  | 'fiction'
  | 'historical'
  | 'experimental'

/** 世界与父世界的关系（M072 平行世界关系）。 */
export type WorldRelationType = 'main' | 'alternate' | 'fanfic' | 'derivative'

export const WORLD_RELATION_TYPES: {
  value: WorldRelationType
  label: string
  description: string
}[] = [
  { value: 'main', label: '主世界', description: '独立主世界，不从属于其他世界' },
  { value: 'alternate', label: '平行世界', description: '与主世界分叉的平行时间线' },
  { value: 'fanfic', label: '同人世界', description: '基于既有作品/世界的同人创作' },
  { value: 'derivative', label: '衍生世界', description: '同一宇宙下的子语境/支线世界' },
]

export interface World {
  id: string

  name: string

  description: string

  type: WorldType
  product_scene?: string | null
  is_product_workspace?: boolean

  background: string

  createdAt: string

  updatedAt: string

  is_official?: boolean
  access_role?: 'owner' | 'editor' | 'viewer' | 'none'

  official_key?: string | null

  // 平行世界关系（M072）
  parent_world_id?: string | null
  relation_type?: WorldRelationType | null

  // 多级继承（M076）：根世界、层级、继承范围
  root_world_id?: string | null
  level?: number
  inherit_scope?: Record<string, boolean> | null

  archived_at?: string | null

  deleted_at?: string | null
}

/**
 * 多级继承（M077）：实体在跨世界继承读取 / 本地覆盖时携带的标记。
 * 这些字段由后端在有效视图中动态填充，前端据此展示「继承来源」徽标。
 */
export interface InheritedEntityFields {
  /** 是否继承自祖先世界（本世界本地数据为 false）。 */
  inherited?: boolean
  /** 继承来源世界 ID（继承行才有值，指向该行实际所属的祖先世界）。 */
  inherited_from_world_id?: string | null
  /** 本地覆盖行指向的原始实体 ID。 */
  override_of_id?: string | null
  /** 是否为子世界的本地覆盖行。 */
  is_override?: boolean
}

/** 世界继承概览（/api/worlds/{id}/inheritance）。 */
export interface WorldInheritanceSummary {
  world_id: string
  exists: boolean
  name?: string
  level?: number
  root_world_id?: string | null
  root_world_name?: string | null
  relation_type?: WorldRelationType | null
  parent_world_id?: string | null
  ancestors: Array<{
    id: string
    name: string
    relation_type: WorldRelationType | null
    level: number
  }>
  inherit_scope: Record<string, boolean>
}

/** 世界树节点（/api/worlds/tree）。 */
export interface WorldTreeNode extends World {
  children: WorldTreeNode[]
}

export interface WorldTree {
  roots: WorldTreeNode[]
  total: number
}

export const WORLD_TYPES: {
  value: WorldType
  label: string
  description: string
}[] = [
  {
    value: 'reality',
    label: '现实模拟',
    description: '以现实社会、组织、经济和关系为基础',
  },
  {
    value: 'fiction',
    label: '虚构世界',
    description: '自由定义世界背景、历史和社会结构',
  },
  {
    value: 'historical',
    label: '历史模拟',
    description: '以特定历史时期为背景',
  },
  {
    value: 'experimental',
    label: '抽象实验',
    description: '用于测试人物、事件和人格动力系统',
  },
]
