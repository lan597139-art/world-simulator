/**
 * 人物种子编辑器 · 扩展档案（原 01「思想与观念印记」B1–B5）。
 *
 * 从「基础档案」中拆出，单独承担**观念背景**的填写：人物形成的观念、文化影响与价值烙印。
 * 边界说明：观念回答「人物认为是什么」，价值观回答「有多重要」（03 MN），
 * 认知偏好回答「依据什么判断」（04 B），品格倾向回答「实际怎么做」（04 C），
 * 行为模式回答「通常怎样维护」（04 L6 / L7）。本区只记录观念层面，不重复填写其他层。
 */
import { useState, type ReactNode } from 'react'
import { TextArea, TextField } from './CharacterInputs'

/** 多选标签选择器：预设选项为 { id, name, desc }，与页面内联实现保持一致的交互。 */
function TagGroup({
  label, options, selected, onChange,
}: { label: string; options: { id: string; name: string; desc?: string }[]; selected?: string[]; onChange: (v: string[]) => void }) {
  const safeSelected = Array.isArray(selected) ? selected : []
  const toggle = (value: string) => {
    onChange(safeSelected.includes(value) ? safeSelected.filter((i) => i !== value) : [...safeSelected, value])
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {options.map((option) => {
          const active = safeSelected.includes(option.id)
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => toggle(option.id)}
              title={option.desc}
              style={{
                padding: '6px 14px', borderRadius: '20px',
                border: `1px solid ${active ? 'var(--primary-color)' : 'var(--card-border)'}`,
                fontSize: '12px', cursor: 'pointer', transition: 'all 0.2s',
                background: active ? 'rgba(128, 128, 128, 0.16)' : 'transparent',
                color: active ? 'var(--primary-color)' : 'var(--text-muted)',
              }}
            >
              {option.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const MARRIAGE_PRESETS = [
  { id: 'clan', name: '宗族婚制', desc: '家族契约' }, { id: 'honor', name: '部族荣誉婚', desc: '荣誉载体' }, { id: 'caste', name: '等级内婚制', desc: '种姓宿命' },
  { id: 'romantic', name: '浪漫爱神论', desc: '灵魂契合/为爱殉情' }, { id: 'equal', name: '伙伴式平等婚姻', desc: '平权契约' }, { id: 'free_love', name: '自由情欲论', desc: '性与爱分离' },
  { id: 'celibacy', name: '禁欲独身主义', desc: '情欲是枷锁' }, { id: 'anti_love', name: '厌爱独身主义', desc: '亲密带来伤害' }, { id: 'breeding', name: '生育至上主义', desc: '繁衍是唯一目的' },
  { id: 'open', name: '开放关系', desc: '知情同意' }, { id: 'commune', name: '群婚/公社共居制', desc: '财产与后代共有' }, { id: 'platonic_marriage', name: '情爱分离沙龙', desc: '精神恋爱与婚姻解绑' },
  { id: 'patriarchy_extreme', name: '父权原教旨主义', desc: '男尊女卑' }, { id: 'gender_separatism', name: '激进性别分离', desc: '两性隔绝' }, { id: 'anti_natalism', name: '反生育主义', desc: '繁衍是原罪' }, { id: 'fertility_cult', name: '生殖崇拜', desc: '生育神圣化' },
  { id: 'platonic', name: '柏拉图式纯爱', desc: '精神同频' }, { id: 'contract', name: '契约婚恋', desc: '彻底商业化' }, { id: 'queer', name: '酷儿谱系', desc: '性别连续光谱' }
]

const SPECIES_PRESETS = [
  { id: 'elf', name: '精灵/长生种', desc: '永恒主义/慢爱恋/千年羁绊' },
  { id: 'orc', name: '兽人/虫族', desc: '群体意识/族群优先/程序化繁衍' },
  { id: 'undead', name: '亡灵/吸血鬼', desc: '虚无永恒/嫉妒生者/占有欲' },
  { id: 'ai', name: '智械/AI', desc: '绝对逻辑/最优解/缺乏本能情欲' }
]

const RELIGION_PRESETS = [
  { id: 'doomsday', name: '末世论/审判日', desc: '天灾/战争/救世主/末世重建' },
  { id: 'ascetic', name: '苦修/受虐救赎', desc: '肉体痛苦/灵魂洗涤/苦难救赎' },
  { id: 'machine_cult', name: '机械神教', desc: '血肉不洁/机械神圣/技术崇拜' },
  { id: 'cthulhu', name: '克苏鲁/深渊信仰', desc: '人类渺小/不可名状/深渊崇拜' },
  { id: 'hedonism_extreme', name: '绝对享乐主义', desc: '极端刺激/感官享乐/反常规娱乐' }
]

const AESTHETICS_PRESETS = [
  { id: 'baroque', name: '古典/巴洛克', desc: '奢华、对称、繁复、追求神性' },
  { id: 'wasteland', name: '废土/拼凑主义', desc: '垃圾废铁造物、实用至上、油污与铁锈' },
  { id: 'minimalist', name: '极简/实用主义', desc: '白墙铁皮、高效无装饰' },
  { id: 'cyberpunk', name: '赛博/全息复古', desc: '霓虹灯、全息投影、虚幻感官' },
  { id: 'xianxia', name: '仙侠/飘逸主义', desc: '宽袍大袖、悬浮山、风水自然' },
  { id: 'gothic', name: '暗黑/哥特式', desc: '黑红配色、尖塔、阴森恐怖' }
]

/** 可折叠的子卡片（标题 + 展开内容）。 */
function ImprintCard({
  title, open, onToggle, children,
}: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="glass-card" style={{ overflow: 'hidden' }}>
      <button
        type="button"
        onClick={onToggle}
        style={{ width: '100%', padding: '12px 16px', background: open ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontWeight: 600, color: 'var(--text-main)' }}
      >
        {title} {open ? '▲' : '▼'}
      </button>
      {open && <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>{children}</div>}
    </div>
  )
}

export interface CharacterImprintsProfileProps {
  /** `thought_imprints` 的当前数据。 */
  data: Record<string, any>
  /** 修改单个字段。 */
  onFieldChange: (field: string, value: any) => void
  /** 新增 / 更新 / 删除观念印记卡片。 */
  onAddImprint: () => void
  onUpdateImprint: (id: string, field: string, value: string) => void
  onRemoveImprint: (id: string) => void
}

export default function CharacterImprintsProfile({
  data, onFieldChange, onAddImprint, onUpdateImprint, onRemoveImprint,
}: CharacterImprintsProfileProps) {
  const [openB, setOpenB] = useState<string | null>(null)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <ImprintCard title="B1. 婚恋与亲密观念" open={openB === 'B1'} onToggle={() => setOpenB((v) => (v === 'B1' ? null : 'B1'))}>
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
          本区记录人物<strong>认为</strong>爱情、婚姻与忠诚是什么（观念层面）。忠诚对人物有多重要见 03 MN 价值观，
          人物依据什么判断见 04 B，人物实际上是否忠诚见 04 C，如何维护与放弃关系见 04 L6 / L7，不重复填写。
        </p>
        <TagGroup label="婚恋范式 (多选)" options={MARRIAGE_PRESETS} selected={data.marriagePresets} onChange={(v) => onFieldChange('marriagePresets', v)} />
        <TextArea label="对婚姻的理解" value={data.marriageUnderstand || ''} onChange={(v) => onFieldChange('marriageUnderstand', v)} rows={2} />
        <TextArea label="对爱情的独立理解" value={data.loveUnderstand || ''} onChange={(v) => onFieldChange('loveUnderstand', v)} rows={2} />
        <TextArea label="对性与亲密关系的态度" value={data.sexAttitude || ''} onChange={(v) => onFieldChange('sexAttitude', v)} rows={2} />
        <TextArea label="择偶标准与关系边界" value={data.mateStandard || ''} onChange={(v) => onFieldChange('mateStandard', v)} rows={2} />
        <TextField label="对忠诚、占有、独立与责任的理解" value={data.loyaltyDuty || ''} onChange={(v) => onFieldChange('loyaltyDuty', v)} />
        <TextField label="自定义补充" value={data.marriageCustom || ''} onChange={(v) => onFieldChange('marriageCustom', v)} />
      </ImprintCard>

      <ImprintCard title="B2. 异种与跨物种观念" open={openB === 'B2'} onToggle={() => setOpenB((v) => (v === 'B2' ? null : 'B2'))}>
        <TextField label="物种/种族类型 (人类可跳过)" value={data.speciesType || ''} onChange={(v) => onFieldChange('speciesType', v)} />
        <TagGroup label="预设类型 (多选)" options={SPECIES_PRESETS} selected={data.speciesPresets} onChange={(v) => onFieldChange('speciesPresets', v)} />
        <TextArea label="个体与群体关系" value={data.groupRelation || ''} onChange={(v) => onFieldChange('groupRelation', v)} rows={2} />
        <TextField label="个体意识独立性" value={data.isIndependent || ''} onChange={(v) => onFieldChange('isIndependent', v)} />
        <TextArea label="生命与死亡观" value={data.lifeDeathView || ''} onChange={(v) => onFieldChange('lifeDeathView', v)} rows={2} />
        <TextArea label="繁衍机制" value={data.breedingMechanism || ''} onChange={(v) => onFieldChange('breedingMechanism', v)} rows={2} />
        <TextField label="亲密关系机制" value={data.intimacyMechanism || ''} onChange={(v) => onFieldChange('intimacyMechanism', v)} />
        <TextField label="对其他物种态度" value={data.attitudeToOthers || ''} onChange={(v) => onFieldChange('attitudeToOthers', v)} />
        <TextField label="自定义补充" value={data.speciesCustom || ''} onChange={(v) => onFieldChange('speciesCustom', v)} />
      </ImprintCard>

      <ImprintCard title="B3. 宗教、信仰与亚文化" open={openB === 'B3'} onToggle={() => setOpenB((v) => (v === 'B3' ? null : 'B3'))}>
        <TagGroup label="信仰类型 (多选)" options={RELIGION_PRESETS} selected={data.religionPresets} onChange={(v) => onFieldChange('religionPresets', v)} />
        <TextField label="信仰对象" value={data.faithTarget || ''} onChange={(v) => onFieldChange('faithTarget', v)} />
        <TextArea label="核心教义" value={data.coreDogma || ''} onChange={(v) => onFieldChange('coreDogma', v)} rows={2} />
        <TextField label="绝对禁忌" value={data.absoluteTaboo || ''} onChange={(v) => onFieldChange('absoluteTaboo', v)} />
        <TextArea label="救赎观 / 对异教徒态度" value={data.salvationView || ''} onChange={(v) => onFieldChange('salvationView', v)} rows={2} />
        <TextField label="传教倾向" value={data.hasMissionary || ''} onChange={(v) => onFieldChange('hasMissionary', v)} />
        <TextField label="是否强制他人信仰" value={data.forceBelieve || ''} onChange={(v) => onFieldChange('forceBelieve', v)} />
        <TextField label="自定义补充" value={data.religionCustom || ''} onChange={(v) => onFieldChange('religionCustom', v)} />
      </ImprintCard>

      <ImprintCard title="B4. 历史人物与虚构角色影响" open={openB === 'B4'} onToggle={() => setOpenB((v) => (v === 'B4' ? null : 'B4'))}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>可同时受多人观念影响，添加独立卡片记录。</span>
          <button type="button" onClick={onAddImprint} style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>+ 添加观念卡片</button>
        </div>
        {(data.imprints || []).map((imp: Record<string, any>) => (
          <div key={imp.id} style={{ padding: '16px', background: 'rgba(128,128,128,0.06)', borderRadius: '6px', border: '1px dashed var(--card-border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 'bold', fontSize: '13px', color: 'var(--primary-color)' }}>观念印记 #{String(imp.id).slice(-4)}</span>
              <button type="button" onClick={() => onRemoveImprint(imp.id)} style={{ color: 'var(--danger-color)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px' }}>删除</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <TextField label="影响人物/原型" value={imp.figure || ''} onChange={(v) => onUpdateImprint(imp.id, 'figure', v)} placeholder="孔子/尼采/大贤者梅林..." />
              <TextField label="当前认同程度" value={imp.level || ''} onChange={(v) => onUpdateImprint(imp.id, 'level', v)} placeholder="狂热/部分认同/批判性吸收..." />
              <TextField label="具体观念或偏好" value={imp.thoughts || ''} onChange={(v) => onUpdateImprint(imp.id, 'thoughts', v)} />
              <TextField label="矛盾或反对的观念" value={imp.opposed || ''} onChange={(v) => onUpdateImprint(imp.id, 'opposed', v)} />
              <TextField label="形成来源" value={imp.source || ''} onChange={(v) => onUpdateImprint(imp.id, 'source', v)} placeholder="家族教育/禁书/经历..." />
              <TextField label="对人物的影响" value={imp.principles || ''} onChange={(v) => onUpdateImprint(imp.id, 'principles', v)} />
              <div style={{ gridColumn: '1 / -1' }}>
                <TextField label="底线与执念（对人物的影响）" value={imp.taboos || ''} onChange={(v) => onUpdateImprint(imp.id, 'taboos', v)} />
              </div>
            </div>
          </div>
        ))}
        {(data.imprints || []).length === 0 && <span style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>暂无观念印记</span>}
      </ImprintCard>

      <ImprintCard title="B5. 个人美学与艺术偏好" open={openB === 'B5'} onToggle={() => setOpenB((v) => (v === 'B5' ? null : 'B5'))}>
        <TagGroup label="美学风格 (多选)" options={AESTHETICS_PRESETS} selected={data.aestheticPresets} onChange={(v) => onFieldChange('aestheticPresets', v)} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
          <TextField label="穿衣风格" value={data.dressStyle || ''} onChange={(v) => onFieldChange('dressStyle', v)} />
          <TextField label="建筑与空间偏好" value={data.archPref || ''} onChange={(v) => onFieldChange('archPref', v)} />
          <TextField label="色彩偏好" value={data.colorPref || ''} onChange={(v) => onFieldChange('colorPref', v)} />
          <TextField label="艺术与音乐偏好" value={data.artMusicPref || ''} onChange={(v) => onFieldChange('artMusicPref', v)} />
          <TextField label="审美禁忌" value={data.aestheticTaboo || ''} onChange={(v) => onFieldChange('aestheticTaboo', v)} />
          <TextField label="语言腔调与表达风格" value={data.languageTone || ''} onChange={(v) => onFieldChange('languageTone', v)} />
        </div>
        <TextField label="自定义补充" value={data.aestheticCustom || ''} onChange={(v) => onFieldChange('aestheticCustom', v)} />
      </ImprintCard>
    </div>
  )
}
