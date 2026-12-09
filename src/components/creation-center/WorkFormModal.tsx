/**
 * 作品创建 / 编辑表单：作品即书。
 *
 * 作品本质是一本书：表单以「书稿」的排版组织——先选择创作场景，再填写
 * 作品身份（名称、简介、分类、状态）与封面，最后关联世界与引用人物。
 * 作品创建后可在作品详情里组织章节目录，写作完成的章节可以直接加入。
 *
 * 由「我的作品」（WorksPage）与世界作品页（WorldWorksPage）共用，
 * 保证从世界库选择世界进入作品页时也能直接新建作品，并预选当前世界。
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  Check,
  FileText,
  ImagePlus,
  Link2,
  Search,
  Upload,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { API_ORIGIN } from '../../api/config'
import { listCharacters } from '../../api/structure'
import { recordMediaAsset, resolveMediaUrl, uploadMedia } from '../../api/media'
import {
  createWork,
  SCENE_CATEGORIES,
  updateWork,
  WORK_GROUPS,
  resolveWorkGroup,
  workGroupsForWorldLevel,
  type CreativeWork,
  type WorkGroup,
  type WorkScene,
  type WorkStatus,
} from '../../api/creativeWorks'
import { getAllWorlds } from '../../services/worldService'
import { CREATION_SCENES } from '../../product/creationScenes'

type Lang = 'zh' | 'en'

type WorldLite = { id: string; name: string; product_scene?: string | null; is_product_workspace?: boolean; is_official?: boolean; level?: number }
type CharacterLite = { id: string; name: string; world_id?: string | null; basic_profile?: Record<string, unknown> }

/** 创作场景选项直接取自创作场景唯一真源，与创作中心、我的作品保持一致。 */
function localizedScenes(lang: Lang): Array<{ key: WorkScene; label: string; description: string; icon: LucideIcon; tone: string }> {
  return CREATION_SCENES.map((scene) => {
    const copy = lang === 'zh' ? scene.zh : scene.en
    return {
      key: scene.key,
      label: copy.label,
      description: copy.description,
      icon: scene.icon,
      tone: scene.tone,
    }
  })
}

const STATUSES: Array<{ key: WorkStatus; zh: string; en: string }> = [
  { key: 'draft', zh: '草稿', en: 'Draft' },
  { key: 'in_progress', zh: '创作中', en: 'In progress' },
  { key: 'completed', zh: '已完成', en: 'Completed' },
  { key: 'archived', zh: '已归档', en: 'Archived' },
]

/** 作品分类（work_group）标签，与按场景的 category 是两个维度。 */
const WORK_GROUP_LABELS: Record<WorkGroup, string> = {
  main: '主作品',
  side: '副作品',
  fanfic: '同人文',
  biography: '人物传记',
}

const WORK_GROUP_LABELS_EN: Record<WorkGroup, string> = {
  main: 'Main work',
  side: 'Side work',
  fanfic: 'Fanfiction',
  biography: 'Biography',
}

/** 内容标签建议库：仅作建议，自定义标签同样可用。 */
const TAG_SUGGESTION_GROUPS: Array<{ group: string; tags: string[] }> = [
  {
    group: '题材',
    tags: ['科幻', '玄幻', '奇幻', '历史', '架空历史', '武侠', '二次元', '游戏', '都市', '现实', '爱情', '恐怖', '悬疑', '克苏鲁', '末世', '穿越', '重生', '冒险', '战争'],
  },
  {
    group: '世界设定',
    tags: ['赛博朋克', '蒸汽朋克', '废土', '异世界', '平行宇宙', '星际文明', '魔法', '修仙', '神话', '未来文明', '架空世界'],
  },
  {
    group: '内容形式',
    tags: ['小说', '短篇', '长篇', '群像', '人物传记', '日记', '同人创作', '互动故事', '游戏剧情'],
  },
]

const MAX_TAGS = 20
const MAX_TAG_LENGTH = 20

function formCopy(lang: Lang) {
  return lang === 'zh'
    ? {
        create: '新建作品', detail: '作品管理', formCreate: '创建作品', formEdit: '编辑作品资料',
        titleField: '作品名称', summaryField: '作品简介', categoryField: '场景分类',
        groupField: '作品分类',
        groupHint: '作品类型由所属世界层级决定：主世界可创建主作品 / 副作品 / 人物传记，子世界可创建同人文 / 副作品 / 人物传记。',
        statusField: '作品状态', coverField: '作品封面',
        tagsField: '内容标签', tagsHint: '从建议标签中选择，或输入自定义标签；重复标签会被忽略。',
        tagsPlaceholder: '输入标签后回车添加…', tagsAdd: '添加', tagsDuplicate: '标签已存在',
        tagsLimit: `最多添加 ${MAX_TAGS} 个标签，单个标签不超过 ${MAX_TAG_LENGTH} 个字`,
        coverHint: '支持 JPG / PNG / WebP，上传后持久保存；建议 3:4 或 16:9。',
        uploadCover: '上传封面', replaceCover: '更换封面', removeCover: '移除', cover: '封面',
        sceneField: '创作场景', sceneHint: '作品创建后即锁定场景，请先确认创作方向。',
        worldField: '归属世界', worldLinked: '已归属', worldNone: '未归属',
        worldHint: '一部作品只归属一个世界，作品类型与该世界的层级一致；官方世界可引用但不可修改。',
        mainWorld: '主世界', subWorld: '子世界',
        official: '官方世界 · 只读引用',
        charactersField: '引用人物', characterCount: '位人物',
        charactersHint: '从已归属世界中引用 OC / 人物；一部作品可引用多位人物。',
        noWorldOptions: '当前没有可关联的世界，请先在创作中心创建世界。',
        noCharacterOptions: '关联世界后，这里会列出可引用的人物。',
        worldSearch: '搜索世界…', characterSearch: '搜索人物…',
        unnamed: '未命名人物', optional: '可选', save: '保存', saving: '保存中…', cancel: '取消',
        required: '请填写作品名称。', uploadFailed: '封面上传失败：', close: '关闭',
        sceneLocked: '创建后场景不可更改',
        bookHint: '作品即书。创建后可在作品详情里组织章节目录，写作完成的章节可直接加入。',
      }
    : {
        create: 'New work', detail: 'Work management', formCreate: 'Create work', formEdit: 'Edit work details',
        titleField: 'Title', summaryField: 'Summary', categoryField: 'Scene category',
        groupField: 'Work group',
        groupHint: 'The work type follows the linked world level: a main world allows main / side / biography; a sub-world allows fanfiction / side / biography.',
        statusField: 'Status', coverField: 'Cover',
        tagsField: 'Content tags', tagsHint: 'Pick suggested tags or type your own; duplicates are ignored.',
        tagsPlaceholder: 'Type a tag and press Enter…', tagsAdd: 'Add', tagsDuplicate: 'Tag already exists',
        tagsLimit: `Up to ${MAX_TAGS} tags, each at most ${MAX_TAG_LENGTH} characters`,
        coverHint: 'JPG / PNG / WebP, stored persistently. 3:4 or 16:9 recommended.',
        uploadCover: 'Upload cover', replaceCover: 'Replace cover', removeCover: 'Remove', cover: 'Cover',
        sceneField: 'Scene', sceneHint: 'The scene is locked after creation, so choose the direction first.',
        worldField: 'Linked world', worldLinked: 'linked', worldNone: 'none',
        worldHint: 'A work belongs to exactly one world; its type matches that world level. Official worlds are readable but not editable.',
        mainWorld: 'main world', subWorld: 'sub-world',
        official: 'Official · read-only reference',
        charactersField: 'Referenced characters', characterCount: 'characters',
        charactersHint: 'Reference OCs / characters from the linked world. A work can reference many characters.',
        noWorldOptions: 'No worlds available yet. Create a world in the creation center first.',
        noCharacterOptions: 'Link a world to see characters available for reference.',
        worldSearch: 'Search worlds…', characterSearch: 'Search characters…',
        unnamed: 'Unnamed', optional: 'Optional', save: 'Save', saving: 'Saving…', cancel: 'Cancel',
        required: 'Please enter a title.', uploadFailed: 'Cover upload failed: ', close: 'Close',
        sceneLocked: 'Scene cannot be changed after creation',
        bookHint: 'A work is a book. After creating it, organize a table of contents and add finished writing chapters.',
      }
}

type FormState = {
  scene: WorkScene
  title: string
  summary: string
  category: string
  work_group: WorkGroup
  status: WorkStatus
  cover_url: string
  world_ids: string[]
  character_ids: string[]
  tags: string[]
}

function emptyForm(scene: WorkScene): FormState {
  return {
    scene, title: '', summary: '', category: SCENE_CATEGORIES[scene]?.[0] || '',
    work_group: 'main', status: 'draft', cover_url: '', world_ids: [], character_ids: [], tags: [],
  }
}

/** 内容标签编辑器：多标签、建议搜索、自定义创建、去重。 */
function TagEditor({ lang, tags, onChange }: { lang: Lang; tags: string[]; onChange: (next: string[]) => void }) {
  const [query, setQuery] = useState('')
  const [flash, setFlash] = useState('')

  const addTag = (raw: string) => {
    const value = raw.trim().replace(/\s+/g, ' ')
    if (!value) return
    if (value.length > MAX_TAG_LENGTH) {
      setFlash(lang === 'zh' ? `单个标签不能超过 ${MAX_TAG_LENGTH} 个字` : `A tag can be at most ${MAX_TAG_LENGTH} characters`)
      return
    }
    if (tags.length >= MAX_TAGS) {
      setFlash(lang === 'zh' ? '已达到标签数量上限' : 'Tag limit reached')
      return
    }
    if (tags.some((tag) => tag.toLowerCase() === value.toLowerCase())) {
      setFlash(lang === 'zh' ? '该标签已添加' : 'Tag already added')
      return
    }
    setFlash('')
    onChange([...tags, value])
  }

  const removeTag = (tag: string) => {
    setFlash('')
    onChange(tags.filter((row) => row !== tag))
  }

  const needle = query.trim().toLowerCase()
  const filteredGroups = TAG_SUGGESTION_GROUPS
    .map((group) => {
      const available = group.tags.filter((tag) => {
        const matched = !needle || tag.toLowerCase().includes(needle)
        const exists = tags.some((row) => row.toLowerCase() === tag.toLowerCase())
        return matched && !exists
      })
      return { group: group.group, tags: available }
    })
    .filter((group) => group.tags.length > 0)

  return (
    <div className="cw-tag-editor">
      {tags.length > 0 && (
        <div className="cw-tag-chips">
          {tags.map((tag) => (
            <span key={tag} className="cw-tag-chip">
              {tag}
              <button type="button" onClick={() => removeTag(tag)} aria-label={lang === 'zh' ? `移除标签 ${tag}` : `Remove ${tag}`}>
                <X size={10} strokeWidth={2.2} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="cw-tag-input-row">
        <Search size={12} strokeWidth={1.8} aria-hidden="true" />
        <input
          className="cw-tag-input"
          value={query}
          placeholder={lang === 'zh' ? '搜索或输入自定义标签…' : 'Search or type a custom tag…'}
          onChange={(event) => { setQuery(event.target.value); setFlash('') }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              addTag(query)
              setQuery('')
            }
          }}
        />
        <button type="button" className="cw-tag-add" onClick={() => { addTag(query); setQuery('') }}>
          {lang === 'zh' ? '添加' : 'Add'}
        </button>
      </div>
      {flash && <p className="cw-field-hint cw-tag-flash">{flash}</p>}
      {filteredGroups.length > 0 && (
        <div className="cw-tag-suggestions">
          {filteredGroups.map((group) => (
            <div key={group.group} className="cw-tag-suggestion-group">
              <small>{group.group}</small>
              <div className="cw-tag-suggestion-chips">
                {group.tags.map((tag) => (
                  <button key={tag} type="button" className="cw-tag-suggestion" onClick={() => addTag(tag)}>
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function WorkFormModal({
  lang,
  mode,
  work,
  initialWorldId,
  initialScene,
  worldLevel,
  onClose,
  onSaved,
}: {
  lang: Lang
  mode: 'create' | 'edit'
  work?: CreativeWork
  initialWorldId?: string
  initialScene?: WorkScene
  /** 当前所在世界的层级：主世界 0，子世界 >= 1；用于限制可选作品类型。 */
  worldLevel?: number
  onClose: () => void
  onSaved: (work: CreativeWork) => void
}) {
  const t = formCopy(lang)
  const [worlds, setWorlds] = useState<WorldLite[]>([])
  const [characters, setCharacters] = useState<CharacterLite[]>([])
  const [worldQuery, setWorldQuery] = useState('')
  const [characterQuery, setCharacterQuery] = useState('')
  const [form, setForm] = useState<FormState>(() => {
    const base = work
      ? {
          scene: work.scene, title: work.title, summary: work.summary,
          category: work.category || SCENE_CATEGORIES[work.scene]?.[0] || '',
          work_group: work.work_group || 'main', status: work.status,
          // 新架构：每部作品只归属于一个明确的世界，编辑时保留首个关联世界。
          cover_url: work.cover_url, world_ids: work.world_ids.slice(0, 1), character_ids: [...work.character_ids],
          tags: [...(work.tags || [])],
        }
      : emptyForm(initialScene || CREATION_SCENES[0].key)
    // 从世界作品页进入时，作品固定归属当前世界，且类型对齐该世界层级。
    if (initialWorldId) {
      base.world_ids = [initialWorldId]
      base.work_group = resolveWorkGroup(base.work_group, workGroupsForWorldLevel(worldLevel))
    }
    return base
  })
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    void getAllWorlds(false)
      .then((rows) => {
        if (cancelled) return
        const visible = (rows as WorldLite[]).filter((row) => !row.is_product_workspace)
        setWorlds(visible)
        return Promise.all(visible.map((world) => listCharacters(world.id).catch(() => [])))
      })
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return
        const merged = new Map<string, CharacterLite>()
        rows.flat().forEach((row) => merged.set(row.id, row as CharacterLite))
        setCharacters([...merged.values()])
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  const worldById = useMemo(() => new Map(worlds.map((world) => [world.id, world])), [worlds])
  const characterById = useMemo(() => new Map(characters.map((character) => [character.id, character])), [characters])
  const scenes = useMemo(() => localizedScenes(lang), [lang])
  const activeScene = scenes.find((scene) => scene.key === form.scene) || scenes[0]

  const linkedCharacters = useMemo(() => {
    const worldSet = new Set(form.world_ids)
    return characters.filter((character) => !character.world_id || worldSet.has(character.world_id))
  }, [characters, form.world_ids])

  const filteredWorlds = useMemo(() => {
    const needle = worldQuery.trim().toLowerCase()
    if (!needle) return worlds
    return worlds.filter((world) => world.name.toLowerCase().includes(needle))
  }, [worlds, worldQuery])

  const filteredCharacters = useMemo(() => {
    const needle = characterQuery.trim().toLowerCase()
    if (!needle) return linkedCharacters
    return linkedCharacters.filter((character) => character.name.toLowerCase().includes(needle))
  }, [linkedCharacters, characterQuery])

  // 作品类型由所属世界层级唯一决定：选中世界后只保留该世界允许的三种类型。
  const allowedGroups: WorkGroup[] = useMemo(() => {
    const selected = form.world_ids[0] ? worldById.get(form.world_ids[0]) : undefined
    const level = selected?.level ?? worldLevel
    if (selected || worldLevel !== undefined) return workGroupsForWorldLevel(level)
    return WORK_GROUPS
  }, [form.world_ids, worldById, worldLevel])

  // 渲染期推导：当已存类型不符合所属世界层级时，回退为该世界允许的默认类型（优先副作品）。
  const effectiveGroup: WorkGroup = resolveWorkGroup(form.work_group, allowedGroups)

  // 新架构：一部作品只归属一个世界，选择世界即替换，并同步类型到该世界允许的集合。
  const toggleWorld = (worldId: string) => {
    setForm((current) => {
      const worldSet = new Set(worldId ? [worldId] : [])
      const selected = worldId ? worldById.get(worldId) : undefined
      const level = selected?.level ?? worldLevel
      const groups = worldId || worldLevel !== undefined ? workGroupsForWorldLevel(level) : WORK_GROUPS
      const group = resolveWorkGroup(current.work_group, groups)
      return {
        ...current,
        world_ids: worldId ? [worldId] : [],
        work_group: group,
        character_ids: current.character_ids.filter((id) => {
          const row = characterById.get(id)
          return !row?.world_id || worldSet.has(row.world_id)
        }),
      }
    })
  }

  const toggleCharacter = (characterId: string) => {
    setForm((current) => ({
      ...current,
      character_ids: current.character_ids.includes(characterId)
        ? current.character_ids.filter((id) => id !== characterId)
        : [...current.character_ids, characterId],
    }))
  }

  const uploadCover = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    setFormError('')
    try {
      const uploaded = await uploadMedia(file)
      setForm((current) => ({ ...current, cover_url: uploaded.file_url.startsWith(API_ORIGIN) ? uploaded.file_url.slice(API_ORIGIN.length) : uploaded.file_url }))
      await recordMediaAsset({
        title: `作品封面 · ${form.title.trim() || (lang === 'zh' ? '未命名作品' : 'Untitled work')}`,
        fileUrl: uploaded.file_url,
        mimeType: uploaded.mime_type,
        fileSize: uploaded.file_size,
        description: '作品封面 / 海报',
      }).catch(() => undefined)
    } catch (err) {
      setFormError(`${t.uploadFailed}${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const save = async () => {
    if (!form.title.trim()) {
      setFormError(t.required)
      return
    }
    setSaving(true)
    setFormError('')
    try {
      const saved = mode === 'edit' && work
        ? await updateWork(work.id, {
            title: form.title.trim(), summary: form.summary.trim(), category: form.category,
            work_group: effectiveGroup, tags: form.tags,
            status: form.status, cover_url: form.cover_url, world_ids: form.world_ids, character_ids: form.character_ids,
          })
        : await createWork({
            scene: form.scene, title: form.title.trim(), summary: form.summary.trim(), category: form.category,
            work_group: effectiveGroup, tags: form.tags,
            status: form.status, cover_url: form.cover_url, world_ids: form.world_ids, character_ids: form.character_ids,
          })
      onSaved(saved)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="cw-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="cw-modal cw-work-form" role="dialog" aria-modal="true" aria-labelledby="cw-editor-title">
        <header className="cw-modal-head">
          <div>
            <span className="cw-eyebrow">{mode === 'create' ? t.create : t.detail}</span>
            <h2 id="cw-editor-title">{mode === 'create' ? t.formCreate : t.formEdit}</h2>
          </div>
          <button type="button" className="cw-icon-button" onClick={onClose} title={t.close}><X size={16} /></button>
        </header>

        <div className="cw-work-form-body">
          {/* 创作场景 */}
          <section className="cw-form-block">
            <div className="cw-form-label">
              <span>{t.sceneField}</span>
              {mode === 'edit' && <small> · {t.sceneLocked}</small>}
            </div>
            <div className="cw-scene-cards">
              {scenes.map((scene) => {
                const Icon = scene.icon
                const active = form.scene === scene.key
                return (
                  <button
                    key={scene.key}
                    type="button"
                    disabled={mode === 'edit'}
                    className={`cw-scene-card${active ? ' is-active' : ''}`}
                    style={{ '--cw-tone': scene.tone } as CSSProperties}
                    onClick={() => setForm({ ...form, scene: scene.key, category: SCENE_CATEGORIES[scene.key]?.[0] || '' })}
                  >
                    <span className="cw-scene-card-icon"><Icon size={17} strokeWidth={1.5} /></span>
                    <span className="cw-scene-card-text">
                      <strong>{scene.label}</strong>
                      <small>{scene.description}</small>
                    </span>
                    <span className="cw-scene-card-radio" />
                  </button>
                )
              })}
            </div>
            <p className="cw-field-hint">{t.sceneHint}</p>
          </section>

          {/* 作品分类：决定作品在作品列表中的分组，与场景分类是两个维度 */}
          <section className="cw-form-block">
            <div className="cw-form-label"><span>{t.groupField}</span></div>
            <div className="cw-group-segmented">
              {allowedGroups.map((group) => (
                <button
                  key={group}
                  type="button"
                  className={effectiveGroup === group ? 'is-active' : ''}
                  onClick={() => setForm({ ...form, work_group: group })}
                >
                  {lang === 'zh' ? WORK_GROUP_LABELS[group] : WORK_GROUP_LABELS_EN[group]}
                </button>
              ))}
            </div>
            <p className="cw-field-hint">{t.groupHint}</p>
          </section>

          <div className="cw-work-form-columns">
            {/* 左：作品身份 + 封面 */}
            <div className="cw-work-form-left">
              <section className="cw-form-block">
                <div className="cw-form-label"><span>{t.titleField}</span></div>
                <input
                  className="cw-title-input"
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  maxLength={160}
                  autoFocus
                  placeholder={lang === 'zh' ? '例如：七玄门篇' : 'e.g. The Seven Mystic Gates'}
                />
              </section>

              <section className="cw-form-block">
                <div className="cw-form-label"><span>{t.summaryField}</span></div>
                <textarea
                  className="cw-summary-input"
                  value={form.summary}
                  onChange={(event) => setForm({ ...form, summary: event.target.value })}
                  rows={3}
                  placeholder={lang === 'zh' ? '一句话说明这部作品，让它在作品列表里可以被快速识别。' : 'A short description to identify this work in the list.'}
                />
              </section>

              <section className="cw-form-block">
                <div className="cw-form-label">
                  <span>{t.tagsField}</span><small>{form.tags.length}</small>
                </div>
                <TagEditor lang={lang} tags={form.tags} onChange={(next) => setForm({ ...form, tags: next })} />
                <small className="cw-field-hint">{t.tagsHint}</small>
              </section>

              <section className="cw-form-block cw-form-row">
                <div className="cw-form-field">
                  <div className="cw-form-label"><span>{t.categoryField}</span></div>
                  <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                    {(SCENE_CATEGORIES[form.scene] || []).map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </div>
                <div className="cw-form-field">
                  <div className="cw-form-label"><span>{t.statusField}</span></div>
                  <div className="cw-status-segmented">
                    {STATUSES.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        className={form.status === item.key ? 'is-active' : ''}
                        onClick={() => setForm({ ...form, status: item.key })}
                      >
                        {lang === 'zh' ? item.zh : item.en}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="cw-form-block">
                <div className="cw-form-label"><span>{t.coverField}</span></div>
                <div className="cw-cover-editor">
                  <div className="cw-cover-editor-preview" style={{ '--cw-tone': activeScene.tone } as CSSProperties}>
                    {form.cover_url ? <img src={resolveMediaUrl(form.cover_url)} alt={t.cover} /> : <ImagePlus size={22} strokeWidth={1.3} />}
                  </div>
                  <div className="cw-cover-editor-actions">
                    <input ref={fileRef} type="file" accept="image/*" hidden onChange={(event) => void uploadCover(event.target.files?.[0])} />
                    <button type="button" className="cw-secondary-button" onClick={() => fileRef.current?.click()} disabled={uploading}>
                      <Upload size={12} /> {uploading ? '…' : form.cover_url ? t.replaceCover : t.uploadCover}
                    </button>
                    {form.cover_url && <button type="button" className="cw-text-button" onClick={() => setForm({ ...form, cover_url: '' })}>{t.removeCover}</button>}
                    <small>{t.coverHint}</small>
                  </div>
                </div>
              </section>
            </div>

            {/* 右：关联世界与人物 */}
            <div className="cw-work-form-right">
              <section className="cw-form-block">
                <div className="cw-form-label">
                  <Link2 size={12} /> {t.worldField} <small>{form.world_ids[0] ? t.worldLinked : t.worldNone}</small>
                </div>
                <div className="cw-search cw-list-search">
                  <Search size={12} strokeWidth={1.8} aria-hidden="true" />
                  <input value={worldQuery} onChange={(event) => setWorldQuery(event.target.value)} placeholder={t.worldSearch} aria-label={t.worldSearch} />
                </div>
                {worlds.length === 0 ? (
                  <p className="cw-field-empty">{t.noWorldOptions}</p>
                ) : (
                  <div className="cw-option-list cw-option-list-scroll">
                    {filteredWorlds.map((world) => (
                      <label key={world.id} className={`cw-option${form.world_ids[0] === world.id ? ' is-selected' : ''}`}>
                        <input type="radio" name="work-world" checked={form.world_ids[0] === world.id} onChange={() => toggleWorld(world.id)} />
                        <span className="cw-option-check"><Check size={11} /></span>
                        <span><strong>{world.name}</strong><small>{world.is_official ? t.official : (world.level && world.level > 0 ? t.subWorld : t.mainWorld)}</small></span>
                      </label>
                    ))}
                  </div>
                )}
                <small className="cw-field-hint">{t.worldHint}</small>
              </section>

              <section className="cw-form-block">
                <div className="cw-form-label">
                  <Users size={12} /> {t.charactersField} <small>{form.character_ids.length} {t.characterCount}</small>
                </div>
                <div className="cw-search cw-list-search">
                  <Search size={12} strokeWidth={1.8} aria-hidden="true" />
                  <input value={characterQuery} onChange={(event) => setCharacterQuery(event.target.value)} placeholder={t.characterSearch} aria-label={t.characterSearch} />
                </div>
                {linkedCharacters.length === 0 ? (
                  <p className="cw-field-empty">{t.noCharacterOptions}</p>
                ) : (
                  <div className="cw-option-list cw-option-list-scroll is-characters">
                    {filteredCharacters.map((character) => {
                      const avatar = typeof character.basic_profile?.avatar === 'string' ? character.basic_profile.avatar : ''
                      return (
                        <label key={character.id} className={`cw-option${form.character_ids.includes(character.id) ? ' is-selected' : ''}`}>
                          <input type="checkbox" checked={form.character_ids.includes(character.id)} onChange={() => toggleCharacter(character.id)} />
                          <span className="cw-option-check"><Check size={11} /></span>
                          <span className="cw-option-avatar">{avatar ? <img src={resolveMediaUrl(avatar)} alt="" /> : (character.name || t.unnamed).slice(0, 1)}</span>
                          <span><strong>{character.name || t.unnamed}</strong><small>{worldById.get(character.world_id || '')?.name || t.optional}</small></span>
                        </label>
                      )
                    })}
                  </div>
                )}
                <small className="cw-field-hint">{t.charactersHint}</small>
              </section>
            </div>
          </div>

          <p className="cw-book-hint">
            <FileText size={12} /> {t.bookHint}
          </p>

          {formError && <div className="cw-form-error" role="alert">{formError}</div>}
        </div>

        <footer className="cw-modal-foot">
          <button type="button" className="cw-text-button" onClick={onClose} disabled={saving}>{t.cancel}</button>
          <button type="button" className="cw-primary-button" onClick={() => void save()} disabled={saving || uploading}>
            {saving ? t.saving : t.save}
          </button>
        </footer>
      </section>
    </div>
  )
}
