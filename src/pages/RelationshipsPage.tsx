import { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import type { ReactNode, CSSProperties } from 'react';
import { Search } from 'lucide-react';
import InheritedBadge from '../components/world-creation/InheritedBadge';
import WorldExtractPanel from '../components/world/WorldExtractPanel';
import { useExtractFill } from '../worldExtract/useExtractFill';
import type { ExtractCatalogField, ExtractResult } from '../api/worldLibrary';
// @ts-ignore
import ForceGraph3D from '3d-force-graph';
import * as THREE from 'three';
import '../styles/product-workspace.css';

const API = 'http://127.0.0.1:8000/api';

const EMPTY_FORM = {
  source_id: '', target_id: '', relation_type: '', description: '',
  is_bidirectional: false,
  source_quadrant: '漠视', source_strength: '中', source_power: '对等', source_value: '利己',
  target_quadrant: '漠视', target_strength: '中', target_power: '对等', target_value: '利己',
  status: 'active', valid_from: '', valid_until: '',
};

const toLocalInput = (value?: string | null) =>
  value ? String(value).replace(' ', 'T').slice(0, 16) : '';

const toBackendTime = (value?: string | null) =>
  value ? `${String(value).replace(' ', 'T').slice(0, 16).replace('T', ' ')}:00` : null;

/** 3D 画布背景跟随页面底色，避免深色模式下出现整屏惨白。 */
const graphBackground = () => {
  // 画布保留透明通道，让页面背景照片直接透出；3D 节点浮在环境光之上。
  // 3d-force-graph 的 parseToRgb 不识别 transparent 关键字，需用 rgba 表达透明。
  return 'rgba(0,0,0,0)';
};

const TYPE_LABELS: Record<string, string> = {
  character: '人物',
  organization: '组织',
  location: '地点',
  resource: '资源',
};

const TYPE_COLORS: Record<string, string> = {
  character: '#4f7cff',
  organization: '#8b5cf6',
  location: '#a1a1aa',
  resource: '#d97706',
};

/** 区分单击与双击的时间窗口（毫秒）。 */
const DOUBLE_CLICK_MS = 320;

const LABEL_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

/**
 * 实心球体材质：不透明，保留分类配色，通过柔和漫反射、内部渐变与边缘高光
 * 提升质感。球体自身写入深度缓冲，配合标签的深度测试实现正确的前后遮挡。
 */
const makeSolidMaterial = (colorHex: string) => {
  const base = new THREE.Color(colorHex);
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: base },
      uLightDir: { value: new THREE.Vector3(0.35, 0.75, 0.55).normalize() },
      uRimPower: { value: 2.4 },
      uRimStrength: { value: 0.35 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uLightDir;
      uniform float uRimPower;
      uniform float uRimStrength;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewDir);
        vec3 lightDir = normalize(uLightDir);
        // 柔和漫反射：暗部保留颜色、亮部提亮，形成球体内部的光影层次。
        float diff = max(dot(n, lightDir), 0.0);
        float shade = 0.38 + 0.72 * diff;
        // 自上而下的轻微渐变，增强体积感，避免塑料平涂。
        float vertical = mix(0.86, 1.06, smoothstep(-1.0, 1.0, n.y));
        vec3 col = uColor * shade * vertical;
        // 边缘高光：仅提亮轮廓，不产生透明或发光溢出。
        float fresnel = pow(1.0 - max(dot(n, v), 0.0), uRimPower);
        col += vec3(fresnel * uRimStrength);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
  });
};

/**
 * 把名称印在球体正面：透明背景、柔和文字阴影，字重随节点重要性变化。
 * 文字开启深度测试，与球体保持同一空间深度，可被前方球体正确遮挡。
 */
const makeNodeLabelSprite = (name: string, type: string, nodeRadius: number, isCore: boolean) => {
  const text = String(name || '').trim();
  if (!text) return null;
  // 人物/组织名称更醒目，地点/资源名称稍小；核心节点字重更高。
  const isPrimary = type === 'character' || type === 'organization';

  const display = text.length > 10 ? `${text.slice(0, 9)}…` : text;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const fontSize = 46 * dpr;
  const fontWeight = isCore ? 700 : isPrimary ? 600 : 500;
  const font = `${fontWeight} ${fontSize}px ${LABEL_FONT_STACK}`;

  const canvas = document.createElement('canvas');
  const measure = canvas.getContext('2d');
  if (!measure) return null;

  measure.font = font;
  const textWidth = Math.ceil(measure.measureText(display).width);
  const paddingX = 6 * dpr;
  const height = 60 * dpr;
  canvas.width = Math.ceil(textWidth + paddingX * 2);
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 柔和文字阴影提升对比度，避免粗描边、重影与过重阴影。
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 5 * dpr;
  ctx.shadowOffsetY = 2 * dpr;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(display, canvas.width / 2, canvas.height / 2 + 1 * dpr);
  // 再叠一层极淡高光，让小字在玻璃球上更清透。
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillText(display, canvas.width / 2, canvas.height / 2 + 1 * dpr);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.anisotropy = 2;

  // 字号随球体大小缩放，并限制在球体宽度内，保证文字“长在球上”。
  let labelHeight = nodeRadius * (isCore ? 0.95 : isPrimary ? 0.8 : 0.68);
  let labelWidth = labelHeight * canvas.width / canvas.height;
  const maxWidth = nodeRadius * 1.85;
  if (labelWidth > maxWidth) {
    labelWidth = maxWidth;
    labelHeight = maxWidth * canvas.height / canvas.width;
  }

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    opacity: isCore ? 1 : 0.94,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(labelWidth, labelHeight, 1);
  sprite.renderOrder = 2;
  return sprite;
};

/** 选中态光晕：半透明圆环，仅作视觉提示，不参与深度遮挡。 */
const makeHaloSprite = (radius: number, colorHex: string) => {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = Math.ceil(radius * 6 * dpr);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const cx = size / 2;
  const cy = size / 2;
  const ringOuter = size * 0.46;
  const ringInner = size * 0.36;
  const grad = ctx.createRadialGradient(cx, cy, ringInner, cx, cy, ringOuter);
  const c = new THREE.Color(colorHex);
  const rgba = `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, 1)`;
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.72, rgba);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, ringOuter, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    opacity: 0.75,
  });
  const sprite = new THREE.Sprite(material);
  const s = radius * 4.2;
  sprite.scale.set(s, s, 1);
  sprite.renderOrder = 1;
  sprite.visible = false;
  return sprite;
};

/** 球体装饰：实心外壳 + 名称标签 + 选中光晕。 */
const makeNodeDecorations = (
  node: any,
  caches: {
    shellGeo: Map<number, THREE.BufferGeometry>;
    solidMat: Map<string, THREE.Material>;
  },
) => {
  const nodeRadius = Math.cbrt(Number(node.val) || 1) * 4;
  const isCore = Number(node.degree) > 2;
  const color = node.color || TYPE_COLORS[node.type] || '#4f7cff';

  const group = new THREE.Group();
  group.userData.relGraphNode = true;
  group.userData.nodeId = node.id;

  // 实心外壳：不透明、保留分类配色，带柔和光影与边缘高光。
  // 略微大于库内置球体，完全覆盖它，并由自身写入深度缓冲负责前后遮挡。
  const shellKey = Math.round(nodeRadius * 100);
  let shellGeo = caches.shellGeo.get(shellKey);
  if (!shellGeo) {
    shellGeo = new THREE.SphereGeometry(nodeRadius * 1.005, 32, 20);
    caches.shellGeo.set(shellKey, shellGeo);
  }
  let solidMat = caches.solidMat.get(color);
  if (!solidMat) {
    solidMat = makeSolidMaterial(color);
    caches.solidMat.set(color, solidMat);
  }
  const shell = new THREE.Mesh(shellGeo, solidMat);
  shell.renderOrder = 1;
  group.add(shell);

  // 名称标签：随球体同步深度，初始放在球体正面，每帧按镜头方向更新。
  const label = makeNodeLabelSprite(node.name, node.type, nodeRadius, isCore);
  if (label) {
    label.position.set(0, 0, nodeRadius * 1.08);
    group.add(label);
  }

  // 选中光晕。
  const halo = makeHaloSprite(nodeRadius, color);
  if (halo) group.add(halo);

  return { group, label, halo, nodeRadius };
};


function ViewButton({
  onClick,
  title,
  active = false,
  children,
}: {
  onClick: () => void;
  title: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '5px',
        minWidth: '34px',
        height: '32px',
        padding: '0 9px',
        borderRadius: '8px',
        border: `1px solid ${active ? 'var(--text-main)' : 'var(--card-border)'}`,
        background: active ? 'var(--text-main)' : 'transparent',
        color: active ? 'var(--bg-color)' : 'var(--text-main)',
        cursor: 'pointer',
        fontSize: '12px',
        fontWeight: 600,
        lineHeight: 1,
      }}
    >
      {children}
    </button>
  );
}

/**
 * 关系字段表单：创建弹窗与节点详情面板共用，避免重复实现一套关系编辑逻辑。
 * 节点自身属性不在此展示，仅承载“关系属性”。
 */
function RelationshipFields({
  formData,
  onChange,
  characters,
  organizations,
  locations,
  resources,
  editingId,
  simpleRelations,
  editingHistory,
}: {
  formData: typeof EMPTY_FORM;
  onChange: (next: typeof EMPTY_FORM) => void;
  characters: any[];
  organizations: any[];
  locations: any[];
  resources: any[];
  editingId: string | null;
  simpleRelations: boolean;
  editingHistory: any[];
}) {
  const set = (patch: Partial<typeof EMPTY_FORM>) => onChange({ ...formData, ...patch });

  const fieldLabel: CSSProperties = {
    fontSize: '12px',
    color: 'var(--text-muted)',
    marginBottom: '4px',
    display: 'block',
  };
  const control: CSSProperties = {
    width: '100%',
    padding: '8px',
    borderRadius: '6px',
    border: '1px solid var(--card-border)',
    background: 'transparent',
    color: 'var(--text-main)',
  };
  const entityOptions = (
    <>
      <optgroup label="人物">{characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
      {!simpleRelations && (
        <>
          <optgroup label="组织">{organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>
          <optgroup label="地点">{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>
          <optgroup label="资源">{resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
        </>
      )}
    </>
  );

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
        <div>
          <label style={fieldLabel}>起点对象 (A)</label>
          <select value={formData.source_id} onChange={(e) => set({ source_id: e.target.value })} disabled={!!editingId} style={control}>
            <option value="">选择对象</option>
            {entityOptions}
          </select>
        </div>
        <div>
          <label style={fieldLabel}>终点对象 (B)</label>
          <select value={formData.target_id} onChange={(e) => set({ target_id: e.target.value })} disabled={!!editingId} style={control}>
            <option value="">选择对象</option>
            {entityOptions}
          </select>
        </div>
        <div>
          <label style={fieldLabel}>关系类型</label>
          <input type="text" value={formData.relation_type} onChange={(e) => set({ relation_type: e.target.value })} placeholder="如：恋人、主仆" style={control} />
        </div>
        <div>
          <label style={fieldLabel}>方向性</label>
          <select value={String(formData.is_bidirectional)} onChange={(e) => set({ is_bidirectional: e.target.value === 'true' })} style={control}>
            <option value="false">单向 (A → B)</option>
            <option value="true">双向 (A ⇄ B)</option>
          </select>
        </div>
      </div>

      <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '16px', marginBottom: '16px' }}>
        <h3 style={{ fontSize: '14px', color: 'var(--text-main)', marginBottom: '12px' }}>A 对 B 的认知</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '12px' }}>
          <select value={formData.source_quadrant} onChange={(e) => set({ source_quadrant: e.target.value })} style={control}>
            {['亲密', '认同', '敌对', '漠视'].map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <select value={formData.source_strength} onChange={(e) => set({ source_strength: e.target.value })} style={control}>
            {['强', '中', '弱'].map((o) => <option key={o} value={o}>强度: {o}</option>)}
          </select>
          <select value={formData.source_power} onChange={(e) => set({ source_power: e.target.value })} style={control}>
            {['对等', '不对等'].map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <select value={formData.source_value} onChange={(e) => set({ source_value: e.target.value })} style={control}>
            {['利他', '利己'].map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      </div>

      {formData.is_bidirectional && (
        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '16px', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '14px', color: 'var(--text-main)', marginBottom: '12px' }}>B 对 A 的认知</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '12px' }}>
            <select value={formData.target_quadrant} onChange={(e) => set({ target_quadrant: e.target.value })} style={control}>
              {['亲密', '认同', '敌对', '漠视'].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <select value={formData.target_strength} onChange={(e) => set({ target_strength: e.target.value })} style={control}>
              {['强', '中', '弱'].map((o) => <option key={o} value={o}>强度: {o}</option>)}
            </select>
            <select value={formData.target_power} onChange={(e) => set({ target_power: e.target.value })} style={control}>
              {['对等', '不对等'].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <select value={formData.target_value} onChange={(e) => set({ target_value: e.target.value })} style={control}>
              {['利他', '利己'].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        </div>
      )}

      <div style={{ marginBottom: '24px' }}>
        <label style={fieldLabel}>关系描述</label>
        <textarea value={formData.description} onChange={(e) => set({ description: e.target.value })} rows={3} style={control} placeholder="补充背景..." />
      </div>

      <div style={{ marginBottom: '24px', borderTop: '1px dashed var(--card-border)', paddingTop: '16px' }}>
        <h3 style={{ fontSize: '14px', color: 'var(--text-main)', marginBottom: '12px' }}>关系状态与有效期</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
          <div>
            <label style={fieldLabel}>当前状态</label>
            <select value={formData.status} onChange={(e) => set({ status: e.target.value })} style={control}>
              {[{ value: 'active', label: '进行中' }, { value: 'strained', label: '紧张' }, { value: 'interrupted', label: '中断' }, { value: 'ended', label: '已结束' }].map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label style={fieldLabel}>生效时间</label>
            <input type="datetime-local" value={formData.valid_from} onChange={(e) => set({ valid_from: e.target.value })} style={{ ...control, colorScheme: 'light dark' }} />
          </div>
          <div>
            <label style={fieldLabel}>结束时间</label>
            <input type="datetime-local" value={formData.valid_until} onChange={(e) => set({ valid_until: e.target.value })} style={{ ...control, colorScheme: 'light dark' }} />
          </div>
        </div>
      </div>

      {editingId && editingHistory.length > 0 && (
        <div style={{ marginBottom: '24px', background: 'rgba(128,128,128,0.05)', padding: '16px', borderRadius: '8px' }}>
          <h3 style={{ fontSize: '14px', color: 'var(--primary-color)', marginBottom: '12px' }}>📜 关系变迁史</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {editingHistory.map((h, idx) => (
              <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderLeft: '2px solid var(--primary-color)', paddingLeft: '12px' }}>
                <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>[{h.time}] 从「{h.old_status}」变为「{h.new_status}」</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>原因：{h.reason}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export default function RelationshipsPage({
  worldId,
  mode = 'world',
}: {
  worldId?: string;
  onOpenCharacter?: (characterId: string) => void;
  onNavigate?: (page: string) => void;
  mode?: string;
}) {
  const simpleRelations = mode !== 'world';
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const [characters, setCharacters] = useState<any[]>([]);
  const [organizations, setOrganizations] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [resources, setResources] = useState<any[]>([]);
  const [allEntities, setAllEntities] = useState<any[]>([]);
  const [allRelationships, setAllRelationships] = useState<any[]>([]);
  const worldRelationships = allRelationships;
  const worldEntities = allEntities;
  const [filters, setFilters] = useState({ scope: 'all', status: 'active', relationType: 'all' });
  const [query, setQuery] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingHistory, setEditingHistory] = useState<any[]>([]);
  const [formData, setFormData] = useState({ ...EMPTY_FORM });

  // 双击查看节点关系详情：悬浮半透明面板，查看 / 编辑两态。
  const [detailNodeId, setDetailNodeId] = useState<string | null>(null);
  const [detailMode, setDetailMode] = useState<'view' | 'edit'>('view');
  const [detailForm, setDetailForm] = useState({ ...EMPTY_FORM });
  const [detailHistory, setDetailHistory] = useState<any[]>([]);
  const [detailEditingId, setDetailEditingId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState('');
  // 单击选中的节点（用于高亮光晕），与双击详情相互独立。
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // 自动旋转 / 自定义转速
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSpeed, setRotateSpeed] = useState(1);
  const autoRotateRef = useRef(false);
  const rotateSpeedRef = useRef(1);
  const suppressRotateUntil = useRef(0);

  // AI 智能填表：输入自然语言，直接填入下面这套关系表单。
  const [relFillDescription, setRelFillDescription] = useState('');
  const [relExtractResult, setRelExtractResult] = useState<ExtractResult | null>(null);
  const relBaselineRef = useRef<Record<string, unknown>>({ ...EMPTY_FORM });
  const relAppliedVersion = useRef(-1);

  const relationFields = useMemo<ExtractCatalogField[]>(() => {
    const entities = [
      ...characters.map((c: any) => ({ id: c.id, name_zh: String(c.name) })),
      ...(simpleRelations ? [] : [
        ...organizations.map((o: any) => ({ id: o.id, name_zh: String(o.name) })),
        ...locations.map((l: any) => ({ id: l.id, name_zh: String(l.name) })),
        ...resources.map((r: any) => ({ id: r.id, name_zh: String(r.name) })),
      ]),
    ];
    const plain = (values: string[]) => values.map((item) => ({ id: item, name_zh: item }));
    const field = (
      key: string,
      label: string,
      type: ExtractCatalogField['type'],
      options: ExtractCatalogField['options'] = [],
      multi = false,
    ): ExtractCatalogField => ({
      key, target: 'relationship', page: 'relationships', form: 'relationship',
      formKey: key, label_zh: label, label_en: label, type, multi, options,
    });
    const direction = [{ id: 'false', name_zh: '单向' }, { id: 'true', name_zh: '双向' }];
    const status = [
      { id: 'active', name_zh: '进行中' },
      { id: 'strained', name_zh: '紧张' },
      { id: 'interrupted', name_zh: '中断' },
      { id: 'ended', name_zh: '已结束' },
    ];
    return [
      field('source_id', '起点对象 A', 'select', entities),
      field('target_id', '终点对象 B', 'select', entities),
      field('relation_type', '关系类型', 'text'),
      field('is_bidirectional', '方向性', 'select', direction),
      field('source_quadrant', 'A 对 B 的认知象限', 'select', plain(['亲密', '认同', '敌对', '漠视'])),
      field('source_strength', 'A 对 B 的强度', 'select', plain(['强', '中', '弱'])),
      field('source_power', 'A 对 B 的权力', 'select', plain(['对等', '不对等'])),
      field('source_value', 'A 对 B 的价值', 'select', plain(['利他', '利己'])),
      field('target_quadrant', 'B 对 A 的认知象限', 'select', plain(['亲密', '认同', '敌对', '漠视'])),
      field('target_strength', 'B 对 A 的强度', 'select', plain(['强', '中', '弱'])),
      field('target_power', 'B 对 A 的权力', 'select', plain(['对等', '不对等'])),
      field('target_value', 'B 对 A 的价值', 'select', plain(['利他', '利己'])),
      field('description', '关系描述', 'textarea'),
      field('status', '关系状态', 'select', status),
    ];
  }, [characters, organizations, locations, resources, simpleRelations]);

  const relFill = useExtractFill({
    page: 'relationships',
    fields: relationFields,
    result: relExtractResult,
    current: formData,
    baseline: relBaselineRef.current,
    // 新建关系时，表单预填的默认值允许被 AI 覆盖；编辑已保存关系时不传。
    defaults: editingId ? undefined : {
      source_quadrant: '漠视', source_strength: '中', source_power: '对等', source_value: '利己',
      target_quadrant: '漠视', target_strength: '中', target_power: '对等', target_value: '利己',
      status: 'active',
    },
    resolvePath: (field) => field.key,
    toStateValue: (field, value) =>
      (field.key === 'is_bidirectional' ? String(value) === 'true' : value),
    onPatch: (patch) => setFormData((prev) => ({ ...prev, ...patch })),
    appliedVersion: relAppliedVersion,
    onApplied: (patch) => {
      relBaselineRef.current = { ...relBaselineRef.current, ...patch };
    },
  });

  // 3D 图表引用
  const graphRef = useRef<HTMLDivElement>(null);
  const graphInstance = useRef<any>(null);
  // 节点装饰（实心外壳 / 标签 / 光晕）缓存，避免每次构建重复创建几何与材质。
  const decorationsRef = useRef<{
    shellGeo: Map<number, THREE.BufferGeometry>;
    solidMat: Map<string, THREE.Material>;
  }>({ shellGeo: new Map(), solidMat: new Map() });
  // 每帧按镜头方向刷新标签位置，使文字深度与球体完全一致。
  const labelsRef = useRef<Map<string, { label: THREE.Sprite; halo: THREE.Sprite | null; radius: number }>>(new Map());
  // 单击 / 双击时间窗，避免双击同时触发两次单击选中。
  const clickGateRef = useRef<{ id: string; time: number } | null>(null);
  // 节点点击回调的最新引用：避免因依赖数据变化而重建整个 3D 图。
  const nodeClickRef = useRef<(node: any) => void>(() => {});
  // 当前选中节点（用于光晕），用 ref 供每帧动画读取，避免重建 3D 图。
  const selectedNodeIdRef = useRef<string | null>(null);


  const loadData = async () => {
    try {
      const qs = worldId ? `?world_id=${worldId}` : '';
      const [charRes, orgRes, locRes, relRes, resRes] = await Promise.all([
        fetch(`http://127.0.0.1:8000/api/characters${qs}`),
        fetch(`http://127.0.0.1:8000/api/organizations${qs}`),
        fetch(`http://127.0.0.1:8000/api/locations${qs}`),
        fetch(`http://127.0.0.1:8000/api/relationships${qs}`),
        worldId ? fetch(`http://127.0.0.1:8000/api/worlds/${worldId}/resources`) : Promise.resolve(null),
      ]);
      const [charData, orgData, locData, relData, resDataRaw] = await Promise.all([
        charRes.json(), orgRes.json(), locRes.json(), relRes.json(), resRes ? resRes.json() : [],
      ]);
      const resData = resDataRaw || [];
      setCharacters(charData);
      setOrganizations(orgData);
      setLocations(locData);
      setResources(resData);
      setAllRelationships(relData);

      const allEnts = [
        ...charData.map((c: any) => ({ ...c, type: 'character' })),
        ...orgData.map((o: any) => ({ ...o, type: 'organization' })),
        ...locData.map((l: any) => ({ ...l, type: 'location' })),
        ...resData.map((r: any) => ({ ...r, type: 'resource' })),
      ];
      setAllEntities(allEnts);
    } catch (error) {
      console.error("加载数据失败", error);
    }
  };

  // 计算当前可见的 3D 数据
  const graphData = useMemo(() => {
    if (worldEntities.length === 0) return { nodes: [], links: [] };

    const known = new Set(worldEntities.map((entity: any) => entity.id));
    const entityById = new Map(worldEntities.map((entity: any) => [entity.id, entity]));
    const typeOf = (id: string) => entityById.get(id)?.type;
    const nameOf = (id: string) => entityById.get(id)?.name || '';
    const keyword = query.trim().toLowerCase();

    // 1. 筛选连线
    const visibleLinks = worldRelationships.filter((rel: any) => {
      if (!known.has(String(rel.source_id)) || !known.has(String(rel.target_id))) return false;
      if (filters.status === 'active' && rel.status === 'ended') return false;
      if (filters.status === 'ended' && rel.status !== 'ended') return false;
      if (filters.relationType !== 'all' && rel.relation_type !== filters.relationType) return false;
      if (keyword) {
        const haystack = `${rel.relation_type || ''} ${rel.description || ''} ${nameOf(String(rel.source_id))} ${nameOf(String(rel.target_id))}`.toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      if (filters.scope !== 'all') {
        const sourceType = rel.source_type || typeOf(String(rel.source_id));
        const targetType = rel.target_type || typeOf(String(rel.target_id));
        const types = [sourceType, targetType];
        if (filters.scope === 'character' && !types.every((t) => t === 'character')) return false;
        if (filters.scope !== 'character' && !types.includes(filters.scope)) return false;
      }
      return true;
    });

    // 2. 计算节点度数
    const degreeMap: Record<string, number> = {};
    visibleLinks.forEach((rel: any) => {
      degreeMap[String(rel.source_id)] = (degreeMap[String(rel.source_id)] || 0) + 1;
      degreeMap[String(rel.target_id)] = (degreeMap[String(rel.target_id)] || 0) + 1;
    });

    // 3. 生成 3D 节点（强制 ID 为 String 类型）
    const nodes = worldEntities.map((e: any) => {
      const degree = degreeMap[e.id] || 0;
      const isCore = degree > 2;
      
      let color = '#4f7cff'; 
      if (e.type === 'organization') color = '#8b5cf6'; 
      if (e.type === 'location') color = '#a1a1aa'; 
      if (e.type === 'resource') color = '#d97706'; 

      if (degree === 0) color = 'rgba(100,100,100,0.2)';

      return {
        id: String(e.id), // 必须为 String
        name: e.name,
        type: e.type,
        degree,
        val: isCore ? 20 + degree * 5 : 8 + degree * 2,
        color: degree === 0 ? '#6b6b75' : color,
        opacity: degree === 0 ? 0.55 : 1
      };
    });

    // 4. 生成 3D 连线（强制 Source/Target 为 String 类型）
    const links = visibleLinks.map((rel: any) => {
      let color = 'rgba(150,150,150,0.4)';
      if (rel.source_quadrant === '亲密') color = 'rgba(16, 185, 129, 0.6)'; 
      if (rel.source_quadrant === '认同') color = 'rgba(59, 130, 246, 0.6)'; 
      if (rel.source_quadrant === '敌对') color = 'rgba(239, 68, 68, 0.6)'; 

      const ended = rel.status === 'ended';
      return {
        source: String(rel.source_id), // 必须为 String
        target: String(rel.target_id), // 必须为 String
        label: rel.relation_type,
        color: ended ? 'rgba(150,150,150,0.1)' : color,
        directed: rel.is_bidirectional, 
        width: rel.source_strength === '强' ? 2 : 0.5,
        data: rel 
      };
    });

    return { nodes, links };
  }, [worldEntities, worldRelationships, filters, query]);

  const handleLinkClick = useCallback((link: any) => {
    const rel = link.data;
    if (!rel) return;
    
    const next = {
      source_id: rel.source_id,
      target_id: rel.target_id,
      relation_type: rel.relation_type || '',
      description: rel.description || '',
      is_bidirectional: rel.is_bidirectional || false,
      source_quadrant: rel.source_quadrant || '漠视',
      source_strength: rel.source_strength || '中',
      source_power: rel.source_power || '对等',
      source_value: rel.source_value || '利己',
      target_quadrant: rel.target_quadrant || '漠视',
      target_strength: rel.target_strength || '中',
      target_power: rel.target_power || '对等',
      target_value: rel.target_value || '利己',
      status: rel.status || 'active',
      valid_from: toLocalInput(rel.valid_from),
      valid_until: toLocalInput(rel.valid_until),
    };
    setFormData(next);
    // 已保存的关系作为基线：AI 不会覆盖这些已有值。
    relBaselineRef.current = { ...next };
    setRelFillDescription('');
    setRelExtractResult(null);
    setEditingHistory(rel.history || []); 
    setEditingId(rel.id);
    setIsModalOpen(true);
  }, []);

  // 点击节点：把节点放到画面中心，并保持“适中”的球体屏幕尺寸，避免变成巨无霸。
  const focusNode = useCallback((node: any) => {
    const graph = graphInstance.current;
    if (!graph) return;

    const target = new THREE.Vector3(Number(node.x) || 0, Number(node.y) || 0, Number(node.z) || 0);
    const camera = graph.camera() as any;
    const direction = new THREE.Vector3().subVectors(camera.position, target);
    if (direction.lengthSq() < 1e-4) direction.set(0, 0, 1);

    // 根据球体半径、视口高度和 FOV 反推距离：让球体直径约 60px，保留周边关系。
    const radius = Math.cbrt(Number(node.val) || 1) * 4;
    const viewportHeight = graphRef.current?.clientHeight || 780;
    const fov = THREE.MathUtils.degToRad(camera.fov || 45);
    const targetDiameter = 60;
    const distance = THREE.MathUtils.clamp(
      radius * viewportHeight / (targetDiameter * Math.tan(fov / 2)),
      220,
      900,
    );
    direction.normalize().multiplyScalar(distance);

    suppressRotateUntil.current = performance.now() + 1000;
    graph.cameraPosition(
      { x: target.x + direction.x, y: target.y + direction.y, z: target.z + direction.z },
      target,
      900,
    );
  }, []);

  const zoomBy = useCallback((factor: number) => {
    const graph = graphInstance.current;
    if (!graph) return;
    const camera = graph.camera();
    const controls = graph.controls() as any;
    const target = controls?.target ? controls.target.clone() : new THREE.Vector3(0, 0, 0);
    const offset = new THREE.Vector3().subVectors(camera.position, target);
    if (offset.lengthSq() < 1) return;
    offset.multiplyScalar(factor);
    const distance = offset.length();
    if (distance < 35 || distance > 1800) return;

    suppressRotateUntil.current = performance.now() + 400;
    graph.cameraPosition(
      { x: target.x + offset.x, y: target.y + offset.y, z: target.z + offset.z },
      target,
      260,
    );
  }, []);

  const resetView = useCallback(() => {
    const graph = graphInstance.current;
    if (!graph) return;
    suppressRotateUntil.current = performance.now() + 900;
    graph.zoomToFit(700, 60);
  }, []);

  const toggleAutoRotate = useCallback(() => {
    setAutoRotate((prev) => {
      autoRotateRef.current = !prev;
      return !prev;
    });
  }, []);

  const cycleRotateSpeed = useCallback(() => {
    setRotateSpeed((prev) => (prev === 0.5 ? 1 : prev === 1 ? 1.8 : 0.5));
  }, []);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    rotateSpeedRef.current = rotateSpeed;
  }, [rotateSpeed]);

  // 每帧按镜头方向重排标签与选中光晕：文字、光晕始终贴在所属球体的正面，深度与球体一致。
  const updateLabelDepths = useCallback(() => {
    const graph = graphInstance.current;
    if (!graph) return;
    const camera = graph.camera();
    if (!camera) return;
    const cameraPos = camera.position;
    const worldPos = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const selectedId = selectedNodeIdRef.current;
    labelsRef.current.forEach(({ label, halo, radius }, id) => {
      if (!label.parent) return;
      label.getWorldPosition(worldPos);
      dir.subVectors(cameraPos, worldPos);
      if (dir.lengthSq() < 1e-6) return;
      dir.normalize().multiplyScalar(radius * 1.08);
      label.position.copy(dir);
      if (halo) {
        halo.visible = selectedId === id;
        // 光晕位于实心外壳外侧，避免被球体自身深度遮挡。
        halo.position.copy(dir).multiplyScalar(0.98);
      }
    });
  }, []);

  useEffect(() => {
    selectedNodeIdRef.current = selectedNodeId;
  }, [selectedNodeId]);

  // 自定义自动旋转：TrackballControls 原生没有 autoRotate，这里直接绕 Y 轴旋转镜头。
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.08);
      last = now;

      const graph = graphInstance.current;
      if (graph && autoRotateRef.current && now > suppressRotateUntil.current) {
        const camera = graph.camera();
        const controls = graph.controls() as any;
        const target = controls?.target ? controls.target.clone() : new THREE.Vector3(0, 0, 0);
        const offset = new THREE.Vector3().subVectors(camera.position, target);
        if (offset.lengthSq() > 1) {
          offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.3 * rotateSpeedRef.current);
          camera.position.set(target.x + offset.x, target.y + offset.y, target.z + offset.z);
          camera.lookAt(target);
          controls?.update?.();
        }
      }
      // 每帧重排标签深度：旋转（自动或手动）后文字始终与所属球体保持同一深度。
      updateLabelDepths();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // updateLabelDepths 依赖恒定（[]），无需重建动画循环，故豁免依赖检查。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 阻止在 3D 画布上缩放时把整个网页一起放大（触控板捏合会触发浏览器页面缩放）。
  useEffect(() => {
    const el = graphRef.current;
    if (!el) return;
    const stopWheel = (event: WheelEvent) => event.preventDefault();
    const stopGesture = (event: Event) => event.preventDefault();
    el.addEventListener('wheel', stopWheel, { passive: false });
    el.addEventListener('gesturestart', stopGesture as EventListener);
    el.addEventListener('gesturechange', stopGesture as EventListener);
    return () => {
      el.removeEventListener('wheel', stopWheel);
      el.removeEventListener('gesturestart', stopGesture as EventListener);
      el.removeEventListener('gesturechange', stopGesture as EventListener);
    };
  }, []);

  // 初始化 3D 图表
  useEffect(() => {
    if (!graphRef.current) return;

    if (graphInstance.current) {
      (graphInstance.current as any)._destructor();
      graphInstance.current = null;
    }
    labelsRef.current.clear();

    const Graph = (ForceGraph3D as any)()(graphRef.current)
      .backgroundColor(graphBackground())
      .nodeColor('color')
      .nodeVal('val')
      .nodeRelSize(4)
      .nodeOpacity(1) // 实心球体，不透明
      .nodeResolution(16) // 更圆
      .nodeThreeObjectExtend(true)
      .nodeThreeObject((node: any) => {
        const deco = makeNodeDecorations(node, decorationsRef.current);
        // 记录标签，每帧按镜头方向刷新位置，保证文字深度与所属球体一致。
        if (deco.label) labelsRef.current.set(String(node.id), { label: deco.label, halo: deco.halo, radius: deco.nodeRadius });
        return deco.group;
      })
      .onNodeClick((node: any) => nodeClickRef.current(node))
      .linkColor('color')
      .linkWidth('width')
      .linkOpacity(0.8)
      .linkDirectionalArrowLength((link: any) => link.directed ? 3.5 : 0)
      .linkDirectionalArrowRelPos(1)
      .linkLabel('label')
      .onLinkClick((link: any) => {
        handleLinkClick(link);
      });

    // 保留手动拖拽旋转；自动旋转由下面的自定义动画循环控制。
    const controls = Graph.controls() as any;
    if (controls) {
      controls.staticMoving = false;
      controls.dynamicDampingFactor = 0.12;
    }

    graphInstance.current = Graph;

    // 系统主题切换或设置中心改主题时，实时同步画布底色，无需重建整个 3D 图。
    const syncBackground = () => {
      if (graphInstance.current) graphInstance.current.backgroundColor(graphBackground());
    };
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener?.('change', syncBackground);
    const themeObserver = new MutationObserver(syncBackground);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const handleResize = () => {
      if (graphRef.current) {
        Graph.width(graphRef.current.clientWidth).height(graphRef.current.clientHeight);
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      media.removeEventListener?.('change', syncBackground);
      themeObserver.disconnect();
      if (graphInstance.current === Graph) {
        (graphInstance.current as any)._destructor();
        graphInstance.current = null;
      }
    };
  }, [handleLinkClick, focusNode]);

  // 数据更新时，注入数据并强制缩放居中
  useEffect(() => {
    const graph = graphInstance.current;
    if (!graph) return;

    graph.graphData(graphData);

    // 清理已从图中移除的节点标签记录，避免操作已卸载的对象。
    const visibleIds = new Set(graphData.nodes.map((n: any) => String(n.id)));
    Array.from(labelsRef.current.keys()).forEach((id) => {
      if (!visibleIds.has(id)) labelsRef.current.delete(id);
    });
    updateLabelDepths();

    // 延迟 500ms 等节点物理散开一点后，自动缩放并居中
    const timer = window.setTimeout(() => {
      if (graphInstance.current === graph) {
        graph.zoomToFit(800, 50);
        updateLabelDepths();
      }
    }, 500);

    return () => window.clearTimeout(timer);
  }, [graphData, updateLabelDepths]);

  useEffect(() => {
    loadData();
    setFormData({ ...EMPTY_FORM });
    setEditingHistory([]); 
    setIsModalOpen(false);
    setEditingId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId]);

  const entityType = (id: string) =>
    characters.some((c) => String(c.id) === id) ? 'character'
    : organizations.some((o) => String(o.id) === id) ? 'organization'
    : locations.some((l) => String(l.id) === id) ? 'location'
    : resources.some((r) => String(r.id) === id) ? 'resource' : 'character';

  const handleSave = async () => {
    if (!formData.source_id || !formData.target_id) return alert("请选择起点和终点人物");
    try {
      const url = editingId ? `${API}/relationships/${editingId}` : `${API}/relationships`;
      const method = editingId ? 'PUT' : 'POST';
      const payload: Record<string, unknown> = {
        ...formData,
        world_id: worldId || "",
        source_type: entityType(formData.source_id),
        target_type: entityType(formData.target_id),
        valid_from: toBackendTime(formData.valid_from),
        valid_until: toBackendTime(formData.valid_until),
      };
      if (!payload.valid_from) delete payload.valid_from;
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (res.ok) {
        relBaselineRef.current = { ...formData };
        setIsModalOpen(false);
        setEditingId(null);
        setEditingHistory([]);
        loadData(); 
      } else {
        const errData = await res.json();
        alert(`保存失败！错误信息：${JSON.stringify(errData.detail || errData)}`);
      }
    } catch (error) {
      console.error("保存失败", error);
      alert("网络请求失败，请检查后端是否启动");
    }
  };

  const endRelationship = async () => {
    if (!editingId) return;
    if (!confirm('结束这条关系？关系记录会保留，可随时查看变迁史。')) return;
    try {
      const res = await fetch(`${API}/relationships/${editingId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('结束关系失败');
      setIsModalOpen(false);
      setEditingId(null);
      setEditingHistory([]);
      loadData();
    } catch (error: any) {
      alert(String(error.message || error));
    }
  };

  // 把一条关系映射为表单初始值：创建弹窗与节点详情面板共用，保持同一套业务规则。
  const relToForm = useCallback((rel: any) => ({
    source_id: rel.source_id,
    target_id: rel.target_id,
    relation_type: rel.relation_type || '',
    description: rel.description || '',
    is_bidirectional: rel.is_bidirectional || false,
    source_quadrant: rel.source_quadrant || '漠视',
    source_strength: rel.source_strength || '中',
    source_power: rel.source_power || '对等',
    source_value: rel.source_value || '利己',
    target_quadrant: rel.target_quadrant || '漠视',
    target_strength: rel.target_strength || '中',
    target_power: rel.target_power || '对等',
    target_value: rel.target_value || '利己',
    status: rel.status || 'active',
    valid_from: toLocalInput(rel.valid_from),
    valid_until: toLocalInput(rel.valid_until),
  }), []);

  const entityLabel = useCallback((id: string) => {
    const ent = worldEntities.find((e: any) => String(e.id) === String(id));
    return ent ? String(ent.name) : String(id);
  }, [worldEntities]);

  // 打开节点关系详情面板：明确区分“节点自身属性”与“节点之间的关系属性”。
  const openDetail = useCallback((node: any) => {
    const id = String(node.id);
    const rels = worldRelationships.filter(
      (rel: any) => String(rel.source_id) === id || String(rel.target_id) === id,
    );
    const first = rels[0];
    setDetailNodeId(id);
    setDetailMode('view');
    setDetailError('');
    setSelectedNodeId(id);
    if (first) {
      setDetailForm(relToForm(first));
      setDetailHistory(first.history || []);
      setDetailEditingId(String(first.id));
    } else {
      setDetailForm({ ...EMPTY_FORM });
      setDetailHistory([]);
      setDetailEditingId(null);
    }
  }, [worldRelationships, relToForm]);

  const closeDetail = useCallback(() => {
    setDetailNodeId(null);
    setDetailMode('view');
    setDetailError('');
    setDetailForm({ ...EMPTY_FORM });
    setDetailHistory([]);
    setDetailEditingId(null);
  }, []);

  // 单击 / 双击区分：库未提供 onNodeDoubleClick，用点击时间窗合成，避免双击触发两次单击。
  // 首次点击立即选中并聚焦；窗口内再次点同一节点则判定为双击，打开关系详情。
  const handleNodeClick = useCallback((node: any) => {
    const id = String(node.id);
    const now = performance.now();
    const prev = clickGateRef.current;
    if (prev && prev.id === id && now - prev.time < DOUBLE_CLICK_MS) {
      clickGateRef.current = null;
      openDetail(node);
      return;
    }
    clickGateRef.current = { id, time: now };
    setSelectedNodeId(id);
    focusNode(node);
  }, [focusNode, openDetail]);
  // 始终保存最新回调，供 3D 图在稳定依赖下调用。
  nodeClickRef.current = handleNodeClick;

  // 进入编辑态：载入该关系的可编辑字段（节点自身属性不在此修改）。
  const startDetailEdit = useCallback((rel: any) => {
    setDetailMode('edit');
    setDetailError('');
    setDetailForm(relToForm(rel));
    setDetailHistory(rel.history || []);
    setDetailEditingId(String(rel.id));
  }, [relToForm]);

  // 取消编辑：不提交任何改动，仅回到查看态，原始数据保持不变。
  const cancelDetailEdit = useCallback(() => {
    setDetailMode('view');
    setDetailError('');
    setDetailForm({ ...EMPTY_FORM });
    setDetailHistory([]);
    setDetailEditingId(null);
  }, []);

  // 保存详情面板中编辑的关系：写回原有关系，随后刷新关系图。
  const saveDetail = async () => {
    if (!detailEditingId) return;
    if (!detailForm.source_id || !detailForm.target_id) {
      setDetailError('请选择起点和终点对象');
      return;
    }
    try {
      const payload: Record<string, unknown> = {
        ...detailForm,
        world_id: worldId || '',
        source_type: entityType(detailForm.source_id),
        target_type: entityType(detailForm.target_id),
        valid_from: toBackendTime(detailForm.valid_from),
        valid_until: toBackendTime(detailForm.valid_until),
      };
      if (!payload.valid_from) delete payload.valid_from;
      const res = await fetch(`${API}/relationships/${detailEditingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setDetailMode('view');
        setDetailError('');
        setDetailHistory([]);
        setDetailEditingId(null);
        loadData();
      } else {
        const errData = await res.json();
        setDetailError(`保存失败：${JSON.stringify(errData.detail || errData)}`);
      }
    } catch (error) {
      console.error('保存关系失败', error);
      setDetailError('网络请求失败，请检查后端是否启动');
    }
  };

  // 结束详情面板中编辑的关系（软删除，保留变迁史）。
  const endDetailRelationship = async () => {
    if (!detailEditingId) return;
    if (!confirm('结束这条关系？关系记录会保留，可随时查看变迁史。')) return;
    try {
      const res = await fetch(`${API}/relationships/${detailEditingId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('结束关系失败');
      setDetailMode('view');
      setDetailError('');
      setDetailHistory([]);
      setDetailEditingId(null);
      loadData();
    } catch (error: any) {
      setDetailError(String(error.message || error));
    }
  };

  const uniqueRelationTypes = Array.from(new Set(worldRelationships.map((rel: any) => rel.relation_type).filter(Boolean))) as string[];

  // 详情面板派生数据：节点自身属性与该节点的关系属性严格分开。
  const detailEntity = useMemo(() => {
    if (!detailNodeId) return null;
    return worldEntities.find((e: any) => String(e.id) === detailNodeId) || null;
  }, [detailNodeId, worldEntities]);

  const detailRelationships = useMemo(() => {
    if (!detailNodeId) return [];
    return worldRelationships.filter(
      (rel: any) => String(rel.source_id) === detailNodeId || String(rel.target_id) === detailNodeId,
    );
  }, [detailNodeId, worldRelationships]);

  const detailAttrs = useMemo(() => {
    const e: any = detailEntity;
    if (!e) return [] as Array<[string, ReactNode]>;
    const rows: Array<[string, ReactNode]> = [
      ['名称', String(e.name ?? '')],
      ['类型', TYPE_LABELS[e.type] || e.type],
    ];
    if (e.type === 'character') {
      if (e.persona_type) rows.push(['角色类型', e.persona_type === 'self' ? '自我化身' : 'NPC']);
    } else if (e.type === 'organization') {
      if (e.organization_type) rows.push(['组织类型', e.organization_type]);
      if (e.description) rows.push(['简介', e.description]);
    } else if (e.type === 'location') {
      if (e.terrain) rows.push(['地形', e.terrain]);
      if (e.climate) rows.push(['气候', e.climate]);
    } else if (e.type === 'resource') {
      if (e.quantity !== undefined && e.quantity !== null) rows.push(['数量', `${e.quantity}${e.unit || ''}`]);
    }
    return rows;
  }, [detailEntity]);

     return (
    // 👈 1. 彻底去掉 .rel-universe 类名，使用 fixed 强制撑满屏幕（避开顶部大约 110px 的导航栏）
    <div style={{ 
      position: 'fixed', 
      top: '110px', // 如果你的顶部蓝色栏+菜单栏更高或更矮，可以微调这个值（比如 120px 或 100px）
      left: 0, 
      right: 0, 
      bottom: 0, 
      overflow: 'hidden',
      zIndex: 10 // 确保不被背景遮挡
    }}>
      
      {/* 🎯 3D 宇宙星球容器 - 现在它会完全撑满整个下方区域 */}
      <div ref={graphRef} style={{ width: '100%', height: '100%', touchAction: 'none' }} />

      {/* ================= 左上角悬浮操作面板 ================= */}
      <div style={{
        position: 'absolute', // 👈 因为外层已经 fixed 铺满，这里的 absolute 会贴着屏幕边缘
        top: '20px', left: '20px', zIndex: 20, width: '300px', maxWidth: 'calc(100vw - 40px)',
        transition: 'all 0.3s ease',
        transform: isSidebarOpen ? 'translateX(0)' : 'translateX(-320px)',
        opacity: isSidebarOpen ? 1 : 0,
        pointerEvents: isSidebarOpen ? 'auto' : 'none',
      }}>
        <div className="glass-card" style={{ 
          display: 'flex', flexDirection: 'column', overflow: 'hidden'
        }}>
          <div style={{ padding: '16px', borderBottom: '1px solid var(--card-border)' }}>
            <button
              style={{ width: '100%', padding: '10px', background: 'var(--text-main)', color: 'var(--bg-color)', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}
              onClick={() => {
                setEditingId(null);
                setEditingHistory([]);
                setFormData({ ...EMPTY_FORM });
                relBaselineRef.current = { ...EMPTY_FORM };
                setRelFillDescription('');
                setRelExtractResult(null);
                setIsModalOpen(true);
              }}
            >
              ＋ 创建关系线
            </button>
          </div>

          <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: 'calc(100vh - 280px)', overflowY: 'auto' }}>
            <label style={{ display: 'flex', alignItems: 'center', background: 'rgba(128,128,128,0.08)', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--card-border)' }}>
              <Search size={14} strokeWidth={1.8} style={{ marginRight: '8px', opacity: 0.5, color: 'var(--text-main)' }} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索人物、组织或关系类型" style={{ background: 'transparent', border: 'none', outline: 'none', width: '100%', color: 'var(--text-main)', fontSize: '13px' }} />
            </label>

            {!simpleRelations && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>范围</span>
                <select value={filters.scope} onChange={(event) => setFilters({ ...filters, scope: event.target.value })} style={{ padding: '8px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '13px' }}>
                  <option value="all">全部</option>
                  <option value="character">人物之间</option>
                  <option value="organization">涉及组织</option>
                  <option value="location">涉及地点</option>
                  <option value="resource">涉及资源</option>
                </select>
              </label>
            )}

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>状态</span>
              <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} style={{ padding: '8px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '13px' }}>
                <option value="active">进行中</option>
                <option value="ended">已结束</option>
                <option value="all">全部</option>
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>类型</span>
              <select value={filters.relationType} onChange={(event) => setFilters({ ...filters, relationType: event.target.value })} style={{ padding: '8px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '13px' }}>
                <option value="all">全部类型</option>
                {uniqueRelationTypes.map((name: string) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
              <button onClick={() => { setQuery(''); setFilters({ scope: 'all', status: 'active', relationType: 'all' }); }} style={{ padding: '6px 12px', background: 'rgba(128,128,128,0.1)', border: 'none', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-main)', fontSize: '12px' }}>重置</button>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{graphData.links.length} / {worldRelationships.length} 条关系</span>
            </div>
          </div>
        </div>
      </div>

      {/* 展开收起按钮 */}
      <button
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        style={{ position: 'absolute', top: '20px', left: isSidebarOpen ? '330px' : '20px', zIndex: 30, width: '32px', height: '32px', background: 'var(--ws-surface-bg)', border: '1px solid var(--card-border)', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.1)', color: 'var(--text-main)', transition: 'all 0.3s ease' }}
      >
        {isSidebarOpen ? '◀' : '▶'}
      </button>

      {/* ================= 视图控制条：贴紧屏幕右下角 ================= */}
      <div
        style={{
          position: 'absolute', // 👈 相对于 fixed 铺满的容器
          right: '20px',
          bottom: '20px',   
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px',
          background: 'rgba(20, 22, 30, 0.4)', 
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          borderRadius: '12px',
          border: '1px solid rgba(128,128,128,0.2)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
        }}
      >
        <ViewButton onClick={() => zoomBy(0.78)} title="放大视图">＋</ViewButton>
        <ViewButton onClick={() => zoomBy(1.28)} title="缩小视图">－</ViewButton>
        <span style={{ width: '1px', height: '20px', background: 'var(--card-border)' }} />
        <ViewButton onClick={toggleAutoRotate} title={autoRotate ? '暂停自动旋转' : '开启自动旋转'} active={autoRotate}>
          {autoRotate ? '⏸ 暂停' : '▶ 自动旋转'}
        </ViewButton>
        <ViewButton onClick={cycleRotateSpeed} title="切换自动旋转速度">转速 {rotateSpeed}×</ViewButton>
        <span style={{ width: '1px', height: '20px', background: 'var(--card-border)' }} />
        <ViewButton onClick={resetView} title="回到全局视图">⟲ 重置</ViewButton>
      </div>

      {/* ================= 弹窗面板 ================= */}
      {isModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000, padding: '1.5rem' }}>
          <div className="glass-card" style={{ width: '460px', maxWidth: '92vw', maxHeight: '90vh', overflowY: 'auto', background: 'transparent', padding: '24px', borderRadius: '16px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '0 0 20px 0' }}>
              <h2 style={{ margin: 0, color: 'var(--text-main)' }}>{editingId ? '编辑关系线' : '创建关系线'}</h2>
              {(() => {
                const rel = allRelationships.find((r: any) => String(r.id) === String(editingId));
                return rel ? (
                  <InheritedBadge
                    inherited={rel.inherited}
                    inheritedFromWorldId={rel.inherited_from_world_id}
                    isOverride={rel.is_override}
                    lang={'zh'}
                    compact
                  />
                ) : null;
              })()}
            </div>

            <WorldExtractPanel
              title="关系 · AI 智能填表"
              page="relationships"
              fields={relationFields}
              description={relFillDescription}
              onDescriptionChange={setRelFillDescription}
              onFill={setRelExtractResult}
              outcome={relFill.outcome}
            />

            <RelationshipFields
              formData={formData}
              onChange={setFormData}
              characters={characters}
              organizations={organizations}
              locations={locations}
              resources={resources}
              editingId={editingId}
              simpleRelations={simpleRelations}
              editingHistory={editingHistory}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                {editingId && formData.status !== 'ended' && (
                  <button onClick={endRelationship} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid var(--danger-color, #ef4444)', borderRadius: '6px', color: 'var(--danger-color, #ef4444)', cursor: 'pointer' }}>结束关系（保留历史）</button>
                )}
              </div>
              <div style={{ display: 'flex', gap: '12px' }}>
                <button onClick={() => setIsModalOpen(false)} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid var(--card-border)', borderRadius: '6px', color: 'var(--text-main)', cursor: 'pointer' }}>取消</button>
                <button onClick={handleSave} style={{ padding: '10px 24px', background: 'var(--text-main)', border: 'none', borderRadius: '6px', color: 'var(--bg-color)', cursor: 'pointer', fontWeight: 600 }}>保存关系线</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= 节点关系详情面板 ================= */}
      {detailNodeId && detailEntity && (
        <div
          className="glass-card"
          style={{
            position: 'absolute',
            right: '20px',
            top: '20px', // 因为整体上移了，这里从 80px 改小
            zIndex: 50,
            width: '380px',
            maxWidth: 'calc(100vw - 40px)',
            maxHeight: 'calc(100vh - 200px)',
            overflowY: 'auto',
            padding: '18px',
            borderRadius: '14px',
            background: 'rgba(20, 22, 30, 0.55)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            boxShadow: '0 16px 36px rgba(0,0,0,0.28)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', marginBottom: '14px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
              <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>{detailEntity.name}</div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', background: 'rgba(128,128,128,0.12)', padding: '2px 8px', borderRadius: '999px', alignSelf: 'flex-start' }}>
                {TYPE_LABELS[detailEntity.type] || detailEntity.type}
              </span>
            </div>
            <button onClick={closeDetail} title="关闭" style={{ flexShrink: 0, width: '28px', height: '28px', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer', fontSize: '14px' }}>✕</button>
          </div>

          {detailError && (
            <div style={{ fontSize: '12px', color: 'var(--danger-color, #ef4444)', background: 'rgba(239,68,68,0.1)', padding: '8px 10px', borderRadius: '8px', marginBottom: '12px' }}>{detailError}</div>
          )}

          {/* 节点自身属性 */}
          <h3 style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '10px' }}>节点自身属性</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '18px' }}>
            {detailAttrs.map(([key, value]) => (
              <div key={key} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '12px' }}>
                <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{key}</span>
                <span style={{ color: 'var(--text-main)', textAlign: 'right', wordBreak: 'break-word' }}>{value}</span>
              </div>
            ))}
          </div>

          {/* 关系属性 */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h3 style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>关系属性（{detailRelationships.length}）</h3>
            <div style={{ display: 'flex', gap: '6px' }}>
              <ViewButton active={detailMode === 'view'} onClick={() => setDetailMode('view')} title="查看关系详情">查看</ViewButton>
              <ViewButton
                active={detailMode === 'edit'}
                title="编辑当前关系"
                onClick={() => {
                  const rel = detailRelationships.find((r: any) => String(r.id) === detailEditingId) || detailRelationships[0];
                  if (rel) startDetailEdit(rel);
                }}
              >
                编辑
              </ViewButton>
            </div>
          </div>

          {detailMode === 'view' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {detailRelationships.length === 0 && (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>该节点暂无关系。</div>
              )}
              {detailRelationships.map((rel: any) => {
                const isSource = String(rel.source_id) === detailNodeId;
                const otherId = isSource ? rel.target_id : rel.source_id;
                const otherType = isSource ? rel.target_type : rel.source_type;
                return (
                  <div key={rel.id} style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'rgba(128,128,128,0.06)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '13px', color: 'var(--text-main)', fontWeight: 600 }}>
                          {entityLabel(otherId)}
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '6px' }}>{TYPE_LABELS[otherType] || otherType}</span>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          {rel.relation_type || '未命名关系'} · {rel.status === 'active' ? '进行中' : rel.status}
                        </div>
                      </div>
                      <button onClick={() => startDetailEdit(rel)} style={{ flexShrink: 0, padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer', fontSize: '12px' }}>编辑</button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div>
              <RelationshipFields
                formData={detailForm}
                onChange={setDetailForm}
                characters={characters}
                organizations={organizations}
                locations={locations}
                resources={resources}
                editingId={detailEditingId}
                simpleRelations={simpleRelations}
                editingHistory={detailHistory}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <div>
                  {detailEditingId && detailForm.status !== 'ended' && (
                    <button onClick={endDetailRelationship} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid var(--danger-color, #ef4444)', borderRadius: '6px', color: 'var(--danger-color, #ef4444)', cursor: 'pointer' }}>结束关系（保留历史）</button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <button onClick={cancelDetailEdit} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid var(--card-border)', borderRadius: '6px', color: 'var(--text-main)', cursor: 'pointer' }}>取消</button>
                  <button onClick={saveDetail} style={{ padding: '10px 24px', background: 'var(--text-main)', border: 'none', borderRadius: '6px', color: 'var(--bg-color)', cursor: 'pointer', fontWeight: 600 }}>保存</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

    </div>
  );
}