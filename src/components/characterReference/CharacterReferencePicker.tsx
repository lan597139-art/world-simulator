import { Check, X } from 'lucide-react'
import type { CharacterReferenceCandidateGroup } from '../../api/characterReferences'

interface Props {
  open: boolean
  groups: CharacterReferenceCandidateGroup[]
  selected: string[]
  busy: boolean
  emptyText?: string
  onToggle: (characterId: string) => void
  onCancel: () => void
  onSave: () => void
}

/**
 * 「从其他世界作品人物引用」选择器。
 *
 * 候选按来源作品 / 来源世界分组；勾选后保存即建立本世界人物管理侧的只读引用，
 * 不复制来源人物档案。
 */
export default function CharacterReferencePicker({
  open,
  groups,
  selected,
  busy,
  emptyText = '暂无可引用的其他世界作品人物',
  onToggle,
  onCancel,
  onSave,
}: Props) {
  if (!open) return null
  const overlay: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,.55)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start',
    padding: '8vh 16px',
    zIndex: 1100,
  }
  const dialog: React.CSSProperties = {
    width: '100%',
    maxWidth: 520,
    background: 'var(--bg-color)',
    border: '1px solid var(--card-border)',
    borderRadius: 14,
    boxShadow: '0 30px 90px rgba(0,0,0,.4)',
    overflow: 'hidden',
  }
  return (
    <div role="presentation" onClick={onCancel} style={overlay}>
      <div role="dialog" aria-modal="true" aria-label="从其他世界作品人物引用" onClick={(event) => event.stopPropagation()} style={dialog}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--card-border)' }}>
          <strong style={{ fontSize: 14 }}>从其他世界作品人物引用</strong>
          <button
            type="button"
            onClick={onCancel}
            style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}
          >
            <X size={15} />
          </button>
        </div>
        <p style={{ margin: 0, padding: '10px 16px 0', fontSize: 12, color: 'var(--text-muted)' }}>
          引用只建立指向来源作品人物的引用，不复制人物档案；来源世界与作品保留在引用记录中。
        </p>
        <div style={{ maxHeight: 340, overflowY: 'auto', padding: 8 }}>
          {groups.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>{emptyText}</div>
          ) : (
            groups.map((group) => (
              <div key={group.work_id} style={{ marginBottom: 10 }}>
                <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--text-muted)', borderBottom: '1px dashed var(--card-border)' }}>
                  作品《{group.work_title}》 · 世界「{group.world_name || group.world_id}」
                </div>
                {group.characters.map((character) => {
                  const checked = selected.includes(character.character_id)
                  return (
                    <label
                      key={character.character_id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        border: checked ? '1px solid var(--primary-color)' : '1px solid transparent',
                      }}
                    >
                      <input type="checkbox" checked={checked} onChange={() => onToggle(character.character_id)} />
                      <span className="cw-option-check"><Check size={11} /></span>
                      <span style={{ fontSize: 13 }}>{character.name || '未命名人物'}</span>
                    </label>
                  )
                })}
              </div>
            ))
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: 12, borderTop: '1px solid var(--card-border)' }}>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            style={{ padding: '7px 14px', borderRadius: 8, cursor: 'pointer', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)' }}
          >
            取消
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={busy}
            style={{ padding: '7px 16px', borderRadius: 8, cursor: 'pointer', border: 'none', background: 'var(--primary-color)', color: '#fff', fontWeight: 600 }}
          >
            {busy ? '保存中…' : `保存（${selected.length}）`}
          </button>
        </div>
      </div>
    </div>
  )
}
