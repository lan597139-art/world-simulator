/**
 * 创作场景的唯一真源。
 *
 * 创作中心（创作场景）、我的作品与作品表单共用同一份场景定义，
 * 避免「场景卡片一套、作品分类一套、新建表单一套」的多轨漂移。
 *
 * 游戏创作、漫画创作已按产品规划移除：不再提供场景入口、作品分类与
 * 新建选项。世界库等底层能力不受影响，仍可从对应工作台直接进入。
 */
import { BookOpen, NotebookPen, Sparkles, type LucideIcon } from 'lucide-react'
import type { WorkScene } from '../api/creativeWorks'

export interface CreationSceneCopy {
  label: string
  short: string
  description: string
}

export interface CreationSceneMeta {
  key: WorkScene
  icon: LucideIcon
  tone: string
  zh: CreationSceneCopy
  en: CreationSceneCopy
}

export const CREATION_SCENES: CreationSceneMeta[] = [
  {
    key: 'literature',
    icon: BookOpen,
    tone: '#2f9e6f',
    zh: { label: '文学创作', short: '文学', description: '小说、故事、章节与文学人物。' },
    en: { label: 'Literature', short: 'Literature', description: 'Novels, stories, chapters and literary characters.' },
  },
  {
    key: 'companion',
    icon: Sparkles,
    tone: '#8b5cf6',
    zh: { label: '虚拟角色', short: '角色', description: '角色设定、长期关系与互动体验。' },
    en: { label: 'Virtual Companion', short: 'Companion', description: 'Character settings, long-term bonds and interaction.' },
  },
  {
    key: 'diary',
    icon: NotebookPen,
    tone: '#c08a2e',
    zh: { label: '日记与传记', short: '日记', description: '日记、人生经历、回忆录与传记。' },
    en: { label: 'Diary & Biography', short: 'Diary', description: 'Journals, life events, memoirs and biography.' },
  },
]

/** 当前仍提供入口的创作场景键。 */
export const CREATION_SCENE_KEYS: WorkScene[] = CREATION_SCENES.map((scene) => scene.key)

export function creationSceneMeta(key: WorkScene): CreationSceneMeta | undefined {
  return CREATION_SCENES.find((scene) => scene.key === key)
}

/** 判断某个作品场景是否仍在提供入口（用于过滤历史数据）。 */
export function isCreationScene(key: string): boolean {
  return CREATION_SCENE_KEYS.includes(key as WorkScene)
}
