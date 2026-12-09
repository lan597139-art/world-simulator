import { useState, useEffect } from 'react';
import CharacterBuildingPage from './CharacterBuildingPage';
import CharacterBiographyModal from '../components/CharacterBiographyModal'
import { resolveMediaUrl } from '../api/media'
import { YunbaoCard, YunbaoProfilePanel } from '../components/YunbaoProfile'
import InheritedBadge from '../components/world-creation/InheritedBadge';
import { Link2 } from 'lucide-react'
import CharacterReferencePicker from '../components/characterReference/CharacterReferencePicker'
import {
  listCharacterReferences,
  listCharacterReferenceCandidates,
  createCharacterReference,
  deleteCharacterReference,
  type CharacterReference,
  type CharacterReferenceCandidateGroup,
} from '../api/characterReferences'
import { getSpiritSummary } from '../api/spiritEconomy'
import { API_ORIGIN } from '../api/config'

export default function CharacterListPage({
  worldId,
  worldName = '',
  focusCharacterId,
  focusYunbao = false,
  onBack,
  onNavigate,
  onOpenYunbaoEditor,
  showYunbaoEntry = false,
  hidePageHeader = false,
  readOnly = false,
  productMode = 'full',
}: {
  worldId?: string,
  worldName?: string,
  focusCharacterId?: string | null,
  focusYunbao?: boolean,
  onBack: () => void,
  onNavigate?: (page: string) => void,
  onOpenYunbaoEditor?: () => void,
  showYunbaoEntry?: boolean,
  hidePageHeader?: boolean,
  readOnly?: boolean,
  productMode?: string,
}) {
  const [characters, setCharacters] = useState<any[]>([]);
  const [runtimeMeta, setRuntimeMeta] = useState<Record<string, { version: number; main_color: string }>>({});
  const [view, setView] = useState<'list' | 'edit'>('list');
  const [editingCharId, setEditingCharId] = useState<string | null>(null);
  const [editingModule, setEditingModule] = useState('basic');
  const [bioCharacter, setBioCharacter] = useState<{ id: string; name: string } | null>(null);
  const [yunbaoOpen, setYunbaoOpen] = useState(false);
  const [references, setReferences] = useState<CharacterReference[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerGroups, setPickerGroups] = useState<CharacterReferenceCandidateGroup[]>([]);
  const [pickerSelected, setPickerSelected] = useState<string[]>([]);
  const [pickerBusy, setPickerBusy] = useState(false);
  // 人物剩余创建次数（由塑人灵植库存约束）；开发者无人物创建上限。
  const [characterRemaining, setCharacterRemaining] = useState<number | null>(null);
  const [characterUnlimited, setCharacterUnlimited] = useState(false);

  const openEditor = (id: string | null, module = 'basic') => {
    setEditingCharId(id)
    setEditingModule(module)
    setView('edit')
  }

  const loadCharacters = async () => {
    try {
      const query = worldId ? `?world_id=${encodeURIComponent(worldId)}` : '';
      const res = await fetch(`${API_ORIGIN}/api/characters${query}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const filtered = worldId ? data : data;
      setCharacters(filtered);
      Promise.all(filtered.map(async (c: any) => {
        try {
          const r = await fetch(`${API_ORIGIN}/api/characters/${c.id}/runtime`)
          if (!r.ok) return null
          const view = await r.json()
          return [c.id, { version: view.runtime?.version || 0, main_color: view.runtime?.main_color || 'O' }] as const
        } catch {
          return null
        }
      })).then((rows) => {
        const next: Record<string, { version: number; main_color: string }> = {}
        rows.forEach((row) => { if (row) next[row[0]] = row[1] })
        setRuntimeMeta(next)
      })
    } catch (error) {
      console.error("加载人物失败", error);
      setCharacters([]);
    }
  };

  const loadCreationAllowance = async () => {
    try {
      const summary = await getSpiritSummary();
      setCharacterRemaining(summary.creation_allowance?.character?.remaining ?? null);
      setCharacterUnlimited(Boolean(summary.creation_allowance?.character?.unlimited));
    } catch (error) {
      console.error("加载剩余创建次数失败", error);
    }
  };

  const loadReferences = async () => {
    if (!worldId) {
      setReferences([]);
      return;
    }
    try {
      setReferences(await listCharacterReferences(worldId));
    } catch (error) {
      console.error("加载作品人物引用失败", error);
      setReferences([]);
    }
  };

  const openPicker = async () => {
    if (!worldId) return;
    setPickerSelected([]);
    try {
      const groups = await listCharacterReferenceCandidates(worldId);
      setPickerGroups(groups);
      setPickerOpen(true);
    } catch (error: any) {
      console.error("加载候选作品人物失败", error);
      alert(`加载候选作品人物失败：${error.message || error}`);
    }
  };

  const closePicker = () => {
    if (pickerBusy) return;
    setPickerOpen(false);
    setPickerGroups([]);
    setPickerSelected([]);
  };

  const togglePick = (characterId: string) => {
    setPickerSelected((prev) =>
      prev.includes(characterId) ? prev.filter((id) => id !== characterId) : [...prev, characterId],
    );
  };

  const savePicker = async () => {
    if (!worldId || pickerSelected.length === 0) return;
    setPickerBusy(true);
    try {
      for (const group of pickerGroups) {
        for (const character of group.characters) {
          if (!pickerSelected.includes(character.character_id)) continue;
          await createCharacterReference(worldId, {
            source_character_id: character.character_id,
            source_work_id: group.work_id,
            source_world_id: group.world_id,
            source_character_name: character.name,
            source_work_title: group.work_title,
          });
        }
      }
      closePicker();
      await loadReferences();
    } catch (error: any) {
      console.error("保存作品人物引用失败", error);
      alert(`保存作品人物引用失败：${error.message || error}`);
    } finally {
      setPickerBusy(false);
    }
  };

  const handleUnlink = async (referenceId: string) => {
    if (!worldId) return;
    if (!window.confirm('确定解除这条作品人物引用吗？\n\n仅移除本世界的引用记录，来源作品人物档案不受影响。')) return;
    try {
      await deleteCharacterReference(worldId, referenceId);
      await loadReferences();
    } catch (error: any) {
      console.error("解除作品人物引用失败", error);
      alert(`解除作品人物引用失败：${error.message || error}`);
    }
  };

  useEffect(() => {
    loadCharacters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId]);

  // 剩余创建次数按用户维度统计，进入列表时加载一次。
  useEffect(() => {
    loadCreationAllowance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadReferences();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId]);

  useEffect(() => {
    if (focusCharacterId) {
      setEditingCharId(focusCharacterId);
      setEditingModule('basic');
      setView('edit');
    }
  }, [focusCharacterId]);

  useEffect(() => {
    if (focusYunbao) setYunbaoOpen(true);
  }, [focusYunbao]);

  // 一键重置：清空人物运行态与成长记录，恢复种子初始默认值，人物本身保留。
  const handleReset = async (id: string) => {
    if (!window.confirm('确定重置这个人物吗？\n\n将清空运行态与成长记录，恢复种子初始默认值，人物本身保留。此操作不可撤销。')) return;
    try {
      const res = await fetch(`${API_ORIGIN}/api/characters/${id}/reset`, {
        method: 'POST'
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || `HTTP ${res.status}`);
      loadCharacters();
    } catch (error: any) {
      console.error("重置失败", error);
      alert(`重置失败：${error.message || error}`);
    }
  };

  const handleArchive = async (id: string) => {
    if (!window.confirm('把这个人物封存到归档库？\n\n归档后不会出现在人物列表，也不会参与推演，可随时恢复。')) return
    try {
      const res = await fetch(`${API_ORIGIN}/api/archive/character/${id}`, { method: 'POST' })
      if (!res.ok) throw new Error(await res.text())
      loadCharacters()
    } catch (error: any) {
      alert(`归档失败：${error.message || error}`)
    }
  }

  // 删除人物：移入全局回收站，并返还塑人灵植，恢复一次创建机会。
  const handleDelete = async (id: string) => {
    if (!window.confirm('确定把人物移入回收站吗？\n\n可在「全局回收站」随时恢复。删除后返还塑人灵植，恢复一次创建机会。')) return
    try {
      const res = await fetch(`${API_ORIGIN}/api/characters/${id}`, { method: 'DELETE' })
      if (res.ok) {
        loadCharacters()
        await loadCreationAllowance()
      } else {
        alert('删除失败，请检查后端')
      }
    } catch (error) {
      console.error("删除失败", error)
      alert('网络请求失败')
    }
  }

  if (view === 'edit') {
    return (
      <CharacterBuildingPage
        characterId={editingCharId || ''}
        worldId={worldId}
        onBack={() => { setView('list'); loadCharacters(); }}
        initialModule={editingModule}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      
      {/* 云宝人格设计入口 */}
      {showYunbaoEntry && (
        <>
          <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)' }}>云宝人格设计</span>
            <span style={{ flex: 1, height: 1, background: 'var(--card-border)' }} />
            <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>独立于世界人物与 NPC · {readOnly ? '当前只读' : '开发者可编辑'}</span>
          </div>
          <div style={{ marginBottom: 24 }}>
            <YunbaoCard
              actionLabel="进入人格编辑器"
              onOpen={() => { if (onOpenYunbaoEditor) onOpenYunbaoEditor(); else setYunbaoOpen(true) }}
            />
          </div>
        </>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
        
        {/* 空白创建卡片（已改成和旁边一样的玻璃卡片） */}
        {!readOnly && (
          <div
            className="glass-card"
            onClick={() => { if (!characterUnlimited && characterRemaining === 0) return; openEditor(null); }}
            style={{
              padding: '20px', display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: '12px',
              cursor: characterUnlimited || characterRemaining !== 0 ? 'pointer' : 'not-allowed', minHeight: '220px',
              opacity: characterUnlimited || characterRemaining !== 0 ? 1 : 0.55,
              transition: 'all 0.2s ease'
            }}
          >
            <div style={{ fontSize: '36px', color: 'var(--text-main)', lineHeight: 1, fontWeight: 300 }}>+</div>
            <div style={{ fontSize: '15px', color: 'var(--text-main)', fontWeight: 500 }}>创建新人物</div>
            {characterUnlimited ? (
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>创建次数不限</div>
            ) : characterRemaining !== null && (
              <div style={{ fontSize: '11px', color: characterRemaining > 0 ? 'var(--text-muted)' : 'var(--danger-color)' }}>
                {characterRemaining > 0
                  ? `剩余可创建 ${characterRemaining} 个人物`
                  : '已达到人物创建上限'}
              </div>
            )}
          </div>
        )}

        {/* 引用其他世界作品人物（只读引用，不复制档案） */}
        {worldId && !readOnly && (
          <div
            className="glass-card"
            onClick={() => { void openPicker() }}
            style={{
              padding: '20px', display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: '12px',
              cursor: 'pointer', minHeight: '220px',
              transition: 'all 0.2s ease'
            }}
          >
            <Link2 size={30} style={{ color: 'var(--text-main)', lineHeight: 1 }} />
            <div style={{ fontSize: '15px', color: 'var(--text-main)', fontWeight: 500 }}>引用其他世界作品人物</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>只建立引用，不复制人物档案</div>
          </div>
        )}

        {/* 人物列表渲染 */}
        {characters.map(char => (
          <div
            key={char.id}
            className="glass-card"
            onClick={() => { if (!readOnly) openEditor(char.id) }}
            style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div style={{
                  width: '46px', height: '54px', flex: '0 0 auto', overflow: 'hidden',
                  display: 'grid', placeItems: 'center', borderRadius: '10px',
                  border: '1px solid var(--card-border)',
                  background: 'var(--primary-color-muted, rgba(128,128,128,.12))',
                  color: 'var(--text-muted)', fontSize: '18px', fontWeight: 650,
                }}>
                  {char.basic_profile?.avatar
                    ? <img src={resolveMediaUrl(char.basic_profile.avatar)} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : (char.name || '?').slice(0, 1)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '18px', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{char.name || '未命名人物'}</h3>
                  <p style={{ margin: '3px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>ID: {char.id}</p>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flex: '0 0 auto' }}>
                <InheritedBadge
                  inherited={Boolean(char.inherited)}
                  inheritedFromWorldId={char.inherited_from_world_id}
                  isOverride={char.is_override}
                  lang={'zh'}
                  compact
                />
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>点击卡片编辑</span>
              </div>
            </div>
            
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {char.persona_type === 'self' && (
                <span style={{ fontSize: '10px', padding: '3px 8px', borderRadius: '12px', border: '1px solid var(--primary-color)', color: 'var(--primary-color)' }}>
                  自我人物 · 我
                </span>
              )}
              <span style={{ fontSize: '10px', padding: '3px 8px', borderRadius: '12px', border: '1px solid var(--card-border)', color: 'var(--text-muted)' }}>
                {runtimeMeta[char.id]?.version ? `运行态 v${runtimeMeta[char.id].version} · 主色调 ${runtimeMeta[char.id].main_color}` : '种子状态 · 尚未成长校准'}
              </span>
            </div>

            {char.world_id && !worldId && (
              <span style={{
                fontSize: '12px',
                background: 'rgba(128, 128, 128, 0.15)',
                color: 'var(--text-main)',
                border: '1px solid var(--card-border)',
                padding: '4px 10px', borderRadius: '20px', width: 'fit-content',
              }}>
                已绑定世界
              </span>
            )}

            <div style={{ display: 'flex', gap: '7px', marginTop: 'auto', paddingTop: '16px', flexWrap: 'wrap' }}>
              {!readOnly && <button
                onClick={(event) => { event.stopPropagation(); openEditor(char.id); }}
                style={{
                  flex: 1, padding: '8px',
                  background: 'rgba(128, 128, 128, 0.1)', color: 'var(--text-main)',
                  border: '1px solid var(--card-border)', borderRadius: '8px', cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                编辑档案
              </button>}

              {!readOnly && productMode !== 'light' && (
                <button
                  onClick={(event) => { event.stopPropagation(); openEditor(char.id, 'growth'); }}
                  style={{ padding: '8px 10px', background: 'transparent', color: 'var(--text-main)', border: '1px solid var(--card-border)', borderRadius: '8px', cursor: 'pointer' }}
                >
                  成长
                </button>
              )}
              
              <button
                onClick={(event) => {
                  event.stopPropagation()
                  sessionStorage.setItem('ws.chatCharacterId', char.id)
                  onNavigate?.('chat')
                }}
                style={{ padding: '8px 10px', background: 'rgba(128,128,128,0.08)', color: 'var(--primary-color)', border: '1px solid var(--primary-color)', borderRadius: '8px', cursor: 'pointer' }}
              >
                聊天
              </button>
              
              <button
                onClick={(event) => { event.stopPropagation(); setBioCharacter({ id: char.id, name: char.name }) }}
                style={{ padding: '8px 10px', background: 'rgba(128,128,128,0.08)', color: 'var(--text-main)', border: '1px solid var(--card-border)', borderRadius: '8px', cursor: 'pointer' }}
              >
                传记
              </button>
              
              {!readOnly && <button
                onClick={(event) => { event.stopPropagation(); void handleArchive(char.id) }}
                style={{ padding: '8px 10px', background: 'transparent', color: 'var(--text-muted)', border: '1px solid var(--card-border)', borderRadius: '8px', cursor: 'pointer' }}
              >
                归档
              </button>}

              {!readOnly && <button
                onClick={(event) => { event.stopPropagation(); void handleDelete(char.id) }}
                style={{ padding: '8px 10px', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger-color)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '8px', cursor: 'pointer' }}
              >
                删除
              </button>}

              {!readOnly && <button
                onClick={(event) => { event.stopPropagation(); void handleReset(char.id); }}
                style={{
                  padding: '8px 16px',
                  background: 'rgba(59, 130, 246, 0.1)', color: 'var(--primary-color)',
                  border: '1px solid rgba(59, 130, 246, 0.25)', borderRadius: '8px', cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                重置
              </button>}
            </div>
          </div>
        ))}

        {/* 引用的其他世界作品人物（只读引用记录） */}
        {references.map((ref) => (
          <div
            key={ref.id}
            className="glass-card"
            style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div style={{
                  width: '46px', height: '54px', flex: '0 0 auto', overflow: 'hidden',
                  display: 'grid', placeItems: 'center', borderRadius: '10px',
                  border: '1px dashed var(--card-border)',
                  background: 'var(--primary-color-muted, rgba(128,128,128,.12))',
                  color: 'var(--text-muted)',
                }}>
                  <Link2 size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '18px', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ref.source_character_name || '未命名人物'}</h3>
                  <p style={{ margin: '3px 0 0', fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>来源：作品《{ref.source_work_title || '未命名作品'}》</p>
                </div>
              </div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', flex: '0 0 auto' }}>只读引用</span>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '10px', padding: '3px 8px', borderRadius: '12px', border: '1px solid var(--card-border)', color: 'var(--text-muted)' }}>
                来源世界：{ref.source_world_id || '未知'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '7px', marginTop: 'auto', paddingTop: '16px' }}>
              <button
                onClick={() => { void handleUnlink(ref.id) }}
                style={{
                  padding: '8px 16px',
                  background: 'transparent', color: 'var(--text-muted)',
                  border: '1px solid var(--card-border)', borderRadius: '8px', cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                解除引用
              </button>
            </div>
          </div>
        ))}

        {characters.length === 0 && references.length === 0 && (
          <div
            className="glass-card"
            style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '60px', color: 'var(--text-muted)', borderStyle: 'dashed' }}
          >
            {readOnly
              ? '暂无可查看的人物档案。'
              : '暂无人物档案，点击上方卡片“创建新人物”开始。'}
          </div>
        )}
      </div>

      {bioCharacter && (
        <CharacterBiographyModal
          characterId={bioCharacter.id}
          fallbackName={bioCharacter.name}
          onClose={() => setBioCharacter(null)}
        />
      )}
      {yunbaoOpen && <YunbaoProfilePanel onClose={() => setYunbaoOpen(false)} />}
      <CharacterReferencePicker
        open={pickerOpen}
        groups={pickerGroups}
        selected={pickerSelected}
        busy={pickerBusy}
        onToggle={togglePick}
        onCancel={closePicker}
        onSave={() => { void savePicker() }}
      />
    </div>
  );
}