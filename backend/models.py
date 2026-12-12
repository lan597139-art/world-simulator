from sqlalchemy import (
    Column,
    String,
    DateTime,
    JSON,
    Boolean,
    Float,
    Integer,
    LargeBinary,
    ForeignKey,
    Index,
    UniqueConstraint,
    Text,
    text,
)
from datetime import datetime, timezone
import uuid

from database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    """UTC, naive（SQLite 友好），避免 aware/naive 混用报错。"""
    return datetime.now(timezone.utc).replace(tzinfo=None)


# =====================================================================
# 世界层
# =====================================================================
class AppUser(Base):
    __tablename__ = "app_users"
    __table_args__ = (
        Index(
            "ux_app_users_email", "email", unique=True,
            sqlite_where=text("email IS NOT NULL"),
            postgresql_where=text("email IS NOT NULL"),
        ),
    )

    id = Column(String, primary_key=True, default=_uuid)
    username = Column(String, unique=True, nullable=False)
    display_name = Column(String, default="")
    password_hash = Column(String)
    email = Column(String)
    email_verified_at = Column(DateTime)
    is_active = Column(Boolean, default=True)
    is_owner = Column(Boolean, default=False, nullable=False)
    bio = Column(Text, default="")
    avatar = Column(Text, default="")
    avatar_url = Column(String, default="")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class AuthSession(Base):
    """登录会话：只存 token 的 SHA-256，不存明文。"""

    __tablename__ = "auth_sessions"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    token_hash = Column(String, unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=_now)


class InviteCode(Base):
    """开发者邀请码：只存 SHA-256，创建时返回一次明文。"""

    __tablename__ = "invite_codes"

    id = Column(String, primary_key=True, default=_uuid)
    code_hash = Column(String, unique=True, nullable=False, index=True)
    code_prefix = Column(String, default="")
    label = Column(String, default="")
    created_by = Column(String, nullable=False)
    max_uses = Column(Integer, default=1, nullable=False)
    used_count = Column(Integer, default=0, nullable=False)
    kind = Column(String, default="normal", nullable=False)  # normal/special/developer
    batch = Column(String, default="", nullable=False, index=True)
    scope = Column(String, default="registration", nullable=False)
    reward_fruit = Column(Integer, default=0, nullable=False)
    reward_plant_type_id = Column(String, nullable=True)
    reward_plant_quantity = Column(Integer, default=0, nullable=False)
    inviter_reward_fruit = Column(Integer, default=0, nullable=False)
    expires_at = Column(DateTime)
    revoked_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)
    last_used_at = Column(DateTime)


class InviteRedemption(Base):
    __tablename__ = "invite_redemptions"
    __table_args__ = (UniqueConstraint("invite_id", "user_id", name="ux_invite_redemption"),)

    id = Column(String, primary_key=True, default=_uuid)
    invite_id = Column(String, ForeignKey("invite_codes.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String, nullable=False, index=True)
    redeemed_at = Column(DateTime, default=_now)
    reward_fruit = Column(Integer, default=0, nullable=False)
    reward_granted_at = Column(DateTime)


class PendingRegistration(Base):
    """邮箱验证中的注册：验证通过后才创建用户并消耗邀请码。"""

    __tablename__ = "pending_registrations"

    id = Column(String, primary_key=True, default=_uuid)
    email = Column(String, nullable=False, index=True)
    username = Column(String, nullable=False, index=True)
    display_name = Column(String, default="")
    password_hash = Column(String, nullable=False)
    invite_id = Column(String, nullable=False, index=True)
    code_hash = Column(String, nullable=False)
    code_expires_at = Column(DateTime, nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
    last_sent_at = Column(DateTime, default=_now)
    consumed_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)


# 世界与父世界的关系类型（M072 平行世界关系）。
WORLD_RELATION_TYPES = ("main", "alternate", "fanfic", "derivative")


class MediaBlob(Base):
    """DB 存储后端：把上传文件二进制存进 PostgreSQL（无对象存储的受限环境）。"""

    __tablename__ = "media_blobs"

    key = Column(String, primary_key=True)
    content_type = Column(String, default="application/octet-stream")
    data = Column(LargeBinary, nullable=False)
    created_at = Column(DateTime, default=_now)


class PasswordReset(Base):
    """邮箱找回密码的一次性令牌。"""

    __tablename__ = "password_resets"

    token_hash = Column(String, primary_key=True)
    user_id = Column(String, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    used = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=_now)


class World(Base):
    __tablename__ = "worlds"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    name = Column(String, index=True)
    description = Column(String, default="")
    # 世界类型：reality / fiction / historical / experimental
    type = Column(String, default="custom")
    owner_id = Column(String, index=True)
    product_scene = Column(String, index=True)  # game / literature / companion / diary
    is_product_workspace = Column(Boolean, default=False, index=True)  # 伴侣/日记产品的隐藏工作空间
    background = Column(String, default="")
    createdAt = Column(String)
    updatedAt = Column(String)
    map_image_url = Column(String, default="")

    # V1.0 扩展
    world_scale = Column(String, default="city")     # city/province/nation/global/planet/galaxy
    status = Column(String, default="draft")         # draft/running/archived
    time_status = Column(String, default="paused")   # paused/running
    settings = Column(JSON, default=dict)
    # 探索题材标签（M067）：引用 genre_tags.id，仅用于探索内容发现。
    genre_tag_ids = Column(JSON, default=list)

    # 平行世界关系（M072）：父世界引用与关系类型，主世界为 NULL / main。
    parent_world_id = Column(String)
    relation_type = Column(String, default="main")

    # 多级继承（M076）：根世界 / 层级 / 继承范围。
    # root_world_id：根世界 ID，主世界为自身；level：主世界 0，逐级递增。
    # inherit_scope：JSON 继承范围，NULL 表示沿用默认（全量继承可继承项）。
    root_world_id = Column(String)
    level = Column(Integer, default=0)
    inherit_scope = Column(JSON)

    # 全局归档 / 回收站 / 官方演示世界
    archived_at = Column(DateTime)
    deleted_at = Column(DateTime)
    is_official = Column(Boolean, default=False, nullable=False)
    official_key = Column(String, index=True)


class WorldSettings(Base):
    """承接原 IndexedDB 的 worldBuildingConfigs。"""

    __tablename__ = "world_settings"

    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), primary_key=True)
    selections = Column(JSON, default=dict)
    parameters = Column(JSON, default=dict)
    revision = Column(Integer, default=1, nullable=False)
    updated_at = Column(DateTime, default=_now)


class WorldPresence(Base):
    """世界协作在线状态；单独建表，避免给已有协作表加列。"""

    __tablename__ = "world_presence"
    __table_args__ = (UniqueConstraint("world_id", "user_id", name="uq_world_presence_user"),)

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, index=True)
    user_id = Column(String, index=True)
    last_seen_at = Column(DateTime, default=_now, index=True)


class WorldCollaborator(Base):
    """世界协作成员。owner 不在表中；只有 accepted 才拥有读写权限。"""

    __tablename__ = "world_collaborators"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String, nullable=False, index=True)
    role = Column(String, default="viewer", nullable=False)  # editor / viewer
    status = Column(String, default="pending", nullable=False, index=True)  # pending / accepted / declined
    invited_by = Column(String, nullable=False)
    created_at = Column(DateTime, default=_now)
    responded_at = Column(DateTime)

    __table_args__ = (
        UniqueConstraint("world_id", "user_id", name="uq_world_collaborator_user"),
        Index("ix_world_collaborators_user_status", "user_id", "status"),
    )


class WorldMap(Base):
    """世界地图册条目：一个世界可有多张大小不一的地图。"""

    __tablename__ = "world_maps"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String, nullable=False)
    description = Column(Text, default="")
    image_url = Column(String, default="")
    # 地图尺度：world / region / city / district / building / other
    map_scale = Column(String, default="world")
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_world_maps_world_sort", "world_id", "sort_order"),
    )


class WorldIllustration(Base):
    """世界插画集条目：与世界相关的插画、概念图。"""

    __tablename__ = "world_illustrations"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    description = Column(Text, default="")
    image_url = Column(String, default="")
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    # 多级继承（M077）：见 Character 同名字段说明。
    inherited_from_world_id = Column(String)
    override_of_id = Column(String)
    is_override = Column(Boolean, default=False)

    __table_args__ = (
        Index("ix_world_illustrations_world_sort", "world_id", "sort_order"),
    )


class WorldCocreationChoice(Base):
    """世界共创的开发选择：邀请协作与创作方向的可配置项。"""

    __tablename__ = "world_cocreation_choices"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    description = Column(Text, default="")
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_world_cocreation_choices_world_sort", "world_id", "sort_order"),
    )


class SchemaMigration(Base):
    __tablename__ = "schema_migrations"

    version = Column(String, primary_key=True)
    applied_at = Column(DateTime, default=_now)
    note = Column(String, default="")


# =====================================================================
# 结构层：世界目录
# =====================================================================
class WorldNode(Base):
    __tablename__ = "world_nodes"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    # work_id：作品结构节点归属的作品；NULL = 世界结构。
    work_id = Column(String, ForeignKey("creative_works.id", ondelete="CASCADE"), index=True)
    parent_id = Column(String, ForeignKey("world_nodes.id", ondelete="RESTRICT"), index=True)
    branch = Column(String, nullable=False)
    node_type = Column(String, nullable=False, default="folder")  # folder/entity_ref/note
    name = Column(String, nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)
    description = Column(Text, default="")
    ref_type = Column(String)   # location/organization/character/...
    ref_id = Column(String)
    # 显式引用（M079）：结构节点引用祖先世界节点时的来源与覆盖标记。
    inherited_from_world_id = Column(String)
    override_of_id = Column(String)
    is_override = Column(Boolean, default=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_world_nodes_world_branch", "world_id", "branch", "sort_order"),
    )


# =====================================================================
# 实体层：地理
# =====================================================================
class LocationType(Base):
    __tablename__ = "location_types"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), index=True)  # NULL = 系统默认
    name = Column(String, nullable=False)
    allowed_parent_type_ids = Column(JSON, default=list)
    default_child_type_ids = Column(JSON, default=list)
    description = Column(Text, default="")
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)


class Location(Base):
    __tablename__ = "locations"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True)
    name = Column(String, index=True)
    description = Column(String, default="")

    # 地图画布坐标（0-100）
    x = Column(Float, default=50.0)
    y = Column(Float, default=50.0)
    terrain = Column(String, default="")
    climate = Column(String, default="")
    nation = Column(String, default="")   # 旧字段，只读兼容
    geo_type = Column(String, default="城市")  # 旧字段，只读兼容

    # V1.0 树结构
    parent_location_id = Column(String, ForeignKey("locations.id", ondelete="RESTRICT"), index=True)
    location_type_id = Column(String, ForeignKey("location_types.id", ondelete="RESTRICT"), index=True)
    status = Column(String, default="normal")
    coordinates = Column(JSON)
    environment = Column(JSON, default=dict)
    population = Column(Integer)
    sort_order = Column(Integer, default=0)
    updated_at = Column(DateTime, default=_now)

    created_at = Column(DateTime, default=_now)

    # 多级继承（M077）：见 Character 同名字段说明。
    inherited_from_world_id = Column(String)
    override_of_id = Column(String)
    is_override = Column(Boolean, default=False)

    __table_args__ = (
        Index("ix_locations_world_type", "world_id", "location_type_id"),
    )


# =====================================================================
# 实体层：组织
# =====================================================================
class Organization(Base):
    __tablename__ = "organizations"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True)
    name = Column(String, index=True)
    description = Column(String, default="")

    # V1.0 扩展
    organization_type = Column(String, default="company")
    mission = Column(Text, default="")
    founded_at = Column(DateTime)
    dissolved_at = Column(DateTime)
    status = Column(String, default="normal")
    headquarters_location_id = Column(String, ForeignKey("locations.id", ondelete="SET NULL"))
    attributes = Column(JSON, default=dict)
    # 国家/文明 = societies；政府机构/军队/企业 = organizations，此列表达"属于哪个社会"
    society_id = Column(String, ForeignKey("societies.id", ondelete="SET NULL"))
    updated_at = Column(DateTime, default=_now)

    created_at = Column(DateTime, default=_now)

    # 多级继承（M077）：见 Character 同名字段说明。
    inherited_from_world_id = Column(String)
    override_of_id = Column(String)
    is_override = Column(Boolean, default=False)


class OrganizationUnit(Base):
    __tablename__ = "organization_units"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    organization_id = Column(String, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_unit_id = Column(String, ForeignKey("organization_units.id", ondelete="RESTRICT"), index=True)
    name = Column(String, nullable=False)
    unit_type = Column(String, default="department")
    description = Column(Text, default="")
    status = Column(String, default="active")
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class OrganizationPosition(Base):
    __tablename__ = "organization_positions"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    organization_id = Column(String, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    unit_id = Column(String, ForeignKey("organization_units.id", ondelete="RESTRICT"), nullable=False, index=True)
    name = Column(String, nullable=False)
    position_level = Column(String)
    responsibilities = Column(Text, default="")
    authority_scope = Column(JSON, default=dict)
    headcount = Column(Integer)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class CharacterAppointment(Base):
    __tablename__ = "character_appointments"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    character_id = Column(String, ForeignKey("characters.id", ondelete="RESTRICT"), nullable=False, index=True)
    organization_id = Column(String, ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False)
    unit_id = Column(String, ForeignKey("organization_units.id", ondelete="RESTRICT"), nullable=False)
    position_id = Column(String, ForeignKey("organization_positions.id", ondelete="RESTRICT"), nullable=False)
    start_time = Column(DateTime, default=_now)
    end_time = Column(DateTime)
    appointment_status = Column(String, default="active")
    note = Column(Text, default="")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


# =====================================================================
# 人物（保留原有结构）
# =====================================================================
class Character(Base):
    __tablename__ = "characters"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True)
    name = Column(String, index=True)
    basic_profile = Column(JSON, default=dict)
    engines = Column(JSON, default=lambda: {"V": 50, "O": 50, "D": 50, "E": 50, "T": 50})
    defense_mechanisms = Column(JSON, default=dict)
    reality_conditions = Column(JSON, default=dict)
    thought_imprints = Column(JSON, default=list)
    life_history = Column(JSON, default=list)
    initial_state = Column(JSON, default=dict)
    # 种子设定保持稳定；运行态记录人物随时间发生的当前变化。
    runtime_state = Column(JSON, default=dict)
    archived_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)
    # K1：自我人物与 AI 角色同表；self 表示用户在这个世界中的化身。
    persona_type = Column(String, default="npc", index=True)
    owner_user_id = Column(String)
    # 探索题材标签（M067）：引用 genre_tags.id，仅用于探索内容发现。
    genre_tag_ids = Column(JSON, default=list)

    # 多级继承（M077）：inherited_from_world_id 记录继承来源世界；
    # override_of_id 指向被本世界本地覆盖的继承实体；is_override=1 表示本地覆盖副本。
    inherited_from_world_id = Column(String)
    override_of_id = Column(String)
    is_override = Column(Boolean, default=False)


# =====================================================================
# 关系层
# =====================================================================
class Relationship(Base):
    __tablename__ = "relationships"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True)
    source_id = Column(String, index=True)
    target_id = Column(String, index=True)

    # V1.0：类型化，允许人物/组织/地点/群体/资源/事件
    source_type = Column(String, default="character")
    target_type = Column(String, default="character")

    relation_type = Column(String)
    description = Column(String, default="")
    is_bidirectional = Column(Boolean, default=False)

    source_quadrant = Column(String, default="漠视")
    source_strength = Column(String, default="中")
    source_power = Column(String, default="对等")
    source_value = Column(String, default="利己")

    target_quadrant = Column(String)
    target_strength = Column(String)
    target_power = Column(String)
    target_value = Column(String)

    status = Column(String, default="active")
    strength_level = Column(String)  # 弱/中/强（整体强度）
    valid_from = Column(DateTime)
    valid_until = Column(DateTime)

    # 旧字段：迁移到 state_histories 后只读，不再写入
    history = Column(JSON, default=list)

    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    # 多级继承（M077）：见 Character 同名字段说明。
    inherited_from_world_id = Column(String)
    override_of_id = Column(String)
    is_override = Column(Boolean, default=False)

    __table_args__ = (
        Index("ix_rel_world_source", "world_id", "source_type", "source_id"),
        Index("ix_rel_world_target", "world_id", "target_type", "target_id"),
    )


class StateHistory(Base):
    __tablename__ = "state_histories"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    entity_type = Column(String, nullable=False)
    entity_id = Column(String, nullable=False)
    field = Column(String, nullable=False)
    old_value = Column(JSON)
    new_value = Column(JSON)
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"))
    reason = Column(Text, default="")
    source = Column(String, default="user")  # user/ai/import/system
    actor_id = Column(String)
    occurred_at = Column(DateTime, default=_now)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_hist_entity", "world_id", "entity_type", "entity_id", "occurred_at"),
    )


# =====================================================================
# 规则层
# =====================================================================
class WorldRule(Base):
    __tablename__ = "world_rules"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    rule_category = Column(String, default="social")  # natural/social/legal/economic/special
    description = Column(Text, default="")
    conditions = Column(Text, default="")
    consequences = Column(Text, default="")
    priority = Column(Integer, default=0)
    status = Column(String, default="active")
    effective_from = Column(DateTime)
    effective_until = Column(DateTime)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class RuleScope(Base):
    __tablename__ = "rule_scopes"

    id = Column(String, primary_key=True, default=_uuid)
    rule_id = Column(String, ForeignKey("world_rules.id", ondelete="CASCADE"), nullable=False, index=True)
    scope_type = Column(String, nullable=False)
    scope_id = Column(String, nullable=False)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("rule_id", "scope_type", "scope_id", name="uq_rule_scope"),
    )


# =====================================================================
# 时空
# =====================================================================
class Era(Base):
    __tablename__ = "eras"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    start_time = Column(DateTime)
    end_time = Column(DateTime)
    description = Column(Text, default="")
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)


class TimeSettings(Base):
    __tablename__ = "time_settings"

    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), primary_key=True)
    calendar_type = Column(String, default="gregorian")
    day_length_hours = Column(Float, default=24)
    time_unit = Column(String, default="day")
    timezone = Column(String, default="UTC")
    current_time = Column(DateTime, default=_now)
    current_era_id = Column(String, ForeignKey("eras.id", ondelete="SET NULL"))
    allow_regional_time = Column(Boolean, default=False)
    # 双模式：manual（手动推进）/ realtime（随真实时间流逝）
    time_mode = Column(String, default="manual")
    # realtime 下：现实多少秒 = 世界 1 天（86400 即 1:1；60 表示现实 1 分钟走完 1 天）
    real_seconds_per_world_day = Column(Float, default=86400)
    last_sync_at = Column(DateTime)
    config = Column(JSON, default=dict)
    updated_at = Column(DateTime, default=_now)


# =====================================================================
# 社会
# =====================================================================
class Society(Base):
    __tablename__ = "societies"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    society_type = Column(String, default="nation")  # nation/civilization/tribe/city_state
    government_form = Column(String, default="")
    territory_location_id = Column(String, ForeignKey("locations.id", ondelete="SET NULL"))
    description = Column(Text, default="")
    founded_at = Column(DateTime)
    dissolved_at = Column(DateTime)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class SocialGroup(Base):
    __tablename__ = "social_groups"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    society_id = Column(String, ForeignKey("societies.id", ondelete="SET NULL"))
    name = Column(String, nullable=False)
    group_type = Column(String, default="class")  # class/ethnic/religious/cultural/profession
    description = Column(Text, default="")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class GroupMembership(Base):
    __tablename__ = "group_memberships"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    group_id = Column(String, ForeignKey("social_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    member_type = Column(String, nullable=False)  # character/organization
    member_id = Column(String, nullable=False)
    role = Column(String, default="member")
    start_time = Column(DateTime)
    end_time = Column(DateTime)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)


class CulturalProfile(Base):
    __tablename__ = "cultural_profiles"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    society_id = Column(String, ForeignKey("societies.id", ondelete="CASCADE"))
    language = Column(String, default="")
    religion = Column(String, default="")
    customs = Column(JSON, default=list)
    taboos = Column(JSON, default=list)
    description = Column(Text, default="")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


# =====================================================================
# 资源
# =====================================================================
class ResourceType(Base):
    __tablename__ = "resource_types"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), index=True)  # NULL = 系统默认
    name = Column(String, nullable=False)
    category = Column(String, nullable=False)  # natural/material/financial/human/information/power
    unit = Column(String, default="")
    description = Column(Text, default="")
    created_at = Column(DateTime, default=_now)


class Resource(Base):
    __tablename__ = "resources"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    resource_type_id = Column(String, ForeignKey("resource_types.id", ondelete="RESTRICT"), nullable=False)
    name = Column(String, nullable=False)
    description = Column(Text, default="")
    quantity = Column(Float, default=0)  # 允许负数（负债/透支）
    unit = Column(String, default="")
    location_id = Column(String, ForeignKey("locations.id", ondelete="SET NULL"))
    status = Column(String, default="active")
    data = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class ResourceHolding(Base):
    __tablename__ = "resource_holdings"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    resource_id = Column(String, ForeignKey("resources.id", ondelete="CASCADE"), nullable=False, index=True)
    holder_type = Column(String, nullable=False)  # character/organization/organization_unit/social_group/location
    holder_id = Column(String, nullable=False)
    role = Column(String, nullable=False, default="holder")  # holder/manager/user/beneficiary
    share = Column(Float)
    start_time = Column(DateTime)
    end_time = Column(DateTime)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)


class ResourceTransaction(Base):
    __tablename__ = "resource_transactions"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    resource_id = Column(String, ForeignKey("resources.id", ondelete="CASCADE"), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    from_holder_id = Column(String, ForeignKey("resource_holdings.id", ondelete="SET NULL"))
    to_holder_id = Column(String, ForeignKey("resource_holdings.id", ondelete="SET NULL"))
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"))
    reason = Column(Text, default="")
    occurred_at = Column(DateTime, default=_now)
    created_at = Column(DateTime, default=_now)


# =====================================================================
# 事件层
# =====================================================================
class Event(Base):
    __tablename__ = "events"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True, nullable=True)
    name = Column(String, index=True)
    domain = Column(JSON, default=list)
    parent_event_id = Column(String)
    polarity = Column(String, default="威胁")
    intensity = Column(String, default="中")
    description = Column(String, default="")
    participants = Column(JSON, default=list)
    affected = Column(JSON, default=list)
    story_time = Column(String, default="")
    location_id = Column(String)
    organization_id = Column(String)
    occurred_at = Column(DateTime)
    ended_at = Column(DateTime)
    event_status = Column(String, default="occurred")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)
    storyline = Column(String, default="主线")
    scale = Column(String, default="中观")
    caused_by = Column(JSON, default=list)
    # 多路径推演：为空 = 主时间线；有值 = 该分支独有的后续事件
    branch_id = Column(String, index=True)

    # 多级继承（M077）：见 Character 同名字段说明。
    inherited_from_world_id = Column(String)
    override_of_id = Column(String)
    is_override = Column(Boolean, default=False)


class EventEntity(Base):
    __tablename__ = "event_entities"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    entity_type = Column(String, nullable=False)
    entity_id = Column(String, nullable=False)
    # participant（参与者）/ impact（影响对象）
    category = Column(String, default="participant")
    role = Column(String, nullable=False)
    participant_role = Column(String)
    impact_type = Column(String)
    impact_level = Column(String)
    is_confirmed = Column(Boolean, default=True)
    description = Column(Text, default="")
    impact = Column(Text, default="")
    created_at = Column(DateTime, default=_now)


class SimulationRun(Base):
    __tablename__ = "simulation_runs"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True)
    event_id = Column(String, index=True)
    direction = Column(String, default="")       # 作者预设推演方向
    perspective = Column(String, default="")     # 作者预设推演视角
    world_changes = Column(String, default="")
    character_actions = Column(JSON, default=list)
    # 多路径推演：为空 = 主时间线
    branch_id = Column(String, index=True)
    created_at = Column(DateTime, default=_now)


# =====================================================================
# 多路径推演（分支沙盒）
# =====================================================================
class SimulationDirection(Base):
    """事件的发展方向（用户预设 / AI 建议）。"""

    __tablename__ = "simulation_directions"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True)
    event_id = Column(String, index=True)
    name = Column(String)
    description = Column(Text, default="")
    trigger_conditions = Column(JSON, default=list)
    related_character_ids = Column(JSON, default=list)
    cognition = Column(JSON, default=dict)          # {meaning, attribution, certainty}
    engine_activation = Column(JSON, default=dict)  # {competing:[], dominant:[]}
    behavior_output = Column(Text, default="")
    reality_resistance = Column(Text, default="")
    direct_result = Column(Text, default="")
    future_impacts = Column(JSON, default=list)
    sort_order = Column(Integer, default=0)
    enabled = Column(Boolean, default=True, nullable=False)
    source = Column(String, default="user")         # user / ai / ai_confirmed
    confirmed = Column(Boolean, default=True, nullable=False)
    note = Column(String, default="")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class SimulationBranch(Base):
    """一条平行推演分支（沙盒），状态存于快照，不污染主时间线。"""

    __tablename__ = "simulation_branches"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True)
    root_event_id = Column(String, index=True)
    source_direction_id = Column(String)
    parent_branch_id = Column(String, index=True)
    parent_node_id = Column(String)
    name = Column(String)
    note = Column(String, default="")
    status = Column(String, default="active")       # active / paused / archived
    base_snapshot = Column(JSON, default=dict)      # 分叉点全量状态（不可变）
    current_snapshot = Column(JSON, default=dict)   # 当前沙盒状态
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class SimulationBranchNode(Base):
    """分支路径节点：每次推演/回溯留一个带全量快照的锚点。"""

    __tablename__ = "simulation_branch_nodes"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    branch_id = Column(String, index=True)
    world_id = Column(String, index=True)
    seq = Column(Integer, default=0)
    kind = Column(String, default="simulation")     # fork / simulation / manual_edit / ending
    event_id = Column(String)
    run_id = Column(String)
    summary = Column(Text, default="")
    source = Column(String, default="simulation")
    snapshot = Column(JSON, default=dict)
    rollback_reason = Column(String, default="")
    created_at = Column(DateTime, default=_now)


class SimulationEnding(Base):
    """结局：锚定到某个分支节点，保存最终状态与路径。"""

    __tablename__ = "simulation_endings"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True)
    branch_id = Column(String, index=True)
    node_id = Column(String, index=True)
    name = Column(String)
    description = Column(Text, default="")
    key_reasons = Column(Text, default="")
    path_node_ids = Column(JSON, default=list)
    character_final_states = Column(JSON, default=list)
    relationship_changes = Column(JSON, default=list)
    resource_changes = Column(JSON, default=list)
    world_changes = Column(JSON, default=list)
    allow_continue = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now)


class Story(Base):
    """小说章节：架构师模式由推演生成，探险家模式由作者手写。"""

    __tablename__ = "stories"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, index=True, nullable=True)
    owner_user_id = Column(String, default="local")  # M1：写作库归属；社区公开层另建
    community_publication_id = Column(String)  # M6：可选公开作品关联；不自动发布
    title = Column(String, default="未命名章节")
    content = Column(String, default="")
    # 离散页面模型：写作工作台正文按页面组织（新增/前后插入/排序/删除/页码），
    # 元素为 {id, html}，按数组顺序即页面顺序。content 为所有页面 HTML 的拼接，
    # 供旧版正文消费方（字数、预览等）继续使用。
    pages = Column(JSON, default=list)
    plain_text = Column(String, default="")
    word_count = Column(Integer, default=0)
    mode = Column(String, default="architect")  # architect / explorer
    status = Column(String, default="draft")    # draft / published
    source_event_ids = Column(JSON, default=list)
    source_simulation_ids = Column(JSON, default=list)
    volume_id = Column(String, index=True)
    sort_order = Column(Integer, default=0, nullable=False)
    summary = Column(Text, default="")
    outline_goal = Column(Text, default="")
    target_words = Column(Integer, default=0)
    archived_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_stories_world_updated", "world_id", "updated_at"),
        Index("ix_stories_volume_order", "volume_id", "sort_order"),
    )


class StoryVolume(Base):
    """写作目录中的“卷”：章节通过 stories.volume_id 归入卷。"""

    __tablename__ = "story_volumes"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = Column(String, default="local", index=True)
    title = Column(String, default="未命名卷")
    summary = Column(Text, default="")
    act = Column(String, default="setup")  # setup/develop/turn/climax
    outline_goal = Column(Text, default="")
    target_words = Column(Integer, default=0)
    sort_order = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_story_volumes_world_order", "world_id", "sort_order"),
    )


class WritingForeshadow(Base):
    """写作伏笔：独立的写作债务，不混入 05 事件/07 推演。"""

    __tablename__ = "writing_foreshadows"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = Column(String, default="local", index=True)
    story_id = Column(String, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"), index=True)
    text = Column(Text, default="")
    promise = Column(Text, default="")
    cost = Column(Text, default="")
    planned_story_id = Column(String, index=True)
    resolved_story_id = Column(String, index=True)
    payoff_form = Column(String, default="信息")  # 信息/情绪/危机
    status = Column(String, default="pending")  # pending/planted/paid/abandoned
    tags = Column(JSON, default=list)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_writing_foreshadows_world_status", "world_id", "status"),
        Index("ix_writing_foreshadows_story", "story_id", "status"),
    )


class WritingSensitiveWord(Base):
    """用户自维护的发布风险词；默认空表，不做平台级词库推断。"""

    __tablename__ = "writing_sensitive_words"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    word = Column(String, nullable=False)
    category = Column(String, default="通用")
    severity = Column(String, default="warn")  # warn/block
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ux_writing_sensitive_owner_word", "owner_user_id", "word", unique=True),
    )


class EntityDraft(Base):
    """从章节中提取、尚未正式入库的素材草稿。"""

    __tablename__ = "entity_drafts"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True)
    story_id = Column(String, index=True)
    entity_type = Column(String, nullable=False)  # character/location/event/organization/relationship
    name = Column(String, nullable=False)
    summary = Column(Text, default="")
    payload = Column(JSON, default=dict)
    evidence = Column(Text, default="")
    confidence = Column(Float, default=0.6)
    status = Column(String, default="pending")  # pending/accepted/ignored
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_drafts_world_status", "world_id", "status"),
        Index("ix_drafts_story", "story_id", "status"),
    )


# =====================================================================
# 关系类型配置
# =====================================================================
class RelationshipType(Base):
    __tablename__ = "relationship_types"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, ForeignKey("worlds.id", ondelete="CASCADE"), index=True)  # NULL = 系统默认
    name = Column(String, nullable=False)
    category = Column(String, nullable=False)  # character/interpersonal/cross/organization/location/resource
    source_allowed_types = Column(JSON, default=list)
    target_allowed_types = Column(JSON, default=list)
    is_directional = Column(Boolean, default=True)
    description = Column(Text, default="")
    sort_order = Column(Integer, default=0)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)


# =====================================================================
# 事件因果
# =====================================================================
class EventRelation(Base):
    __tablename__ = "event_relations"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    source_event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    target_event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    relation_type = Column(String, nullable=False)  # causes/contributes_to/triggers/prevents/enables/escalates/follows/correlates_with
    description = Column(Text, default="")
    confidence = Column(Float)  # 0-1，NULL = 未知
    evidence = Column(Text, default="")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class CharacterEventPerception(Base):
    __tablename__ = "character_event_perceptions"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    character_id = Column(String, ForeignKey("characters.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    perceived_content = Column(Text, default="")
    perceived_polarity = Column(String)
    perceived_intensity = Column(String)
    attribution_target = Column(String)
    certainty = Column(Float)
    information_source = Column(String, default="")
    perceived_at = Column(DateTime, default=_now)
    created_at = Column(DateTime, default=_now)


# =====================================================================
# 全局归档 / 回收站 / 时光机 / 人物传记
# =====================================================================
class TrashEntry(Base):
    """软删除快照：删除时保存整行数据，恢复时按原 ID 重建。"""

    __tablename__ = "trash_entries"

    id = Column(String, primary_key=True, default=_uuid, index=True)
    world_id = Column(String, index=True)
    owner_user_id = Column(String, index=True, default="")
    entity_type = Column(String, nullable=False, index=True)
    entity_id = Column(String, nullable=False, index=True)
    name = Column(String, default="")
    data = Column(JSON, default=dict)
    extras = Column(JSON, default=dict)
    deleted_at = Column(DateTime, default=_now, index=True)


class CharacterBiography(Base):
    """人物自传：由生平事件聚合生成，可保存多版。"""

    __tablename__ = "character_biographies"

    id = Column(String, primary_key=True, default=_uuid, index=True)
    world_id = Column(String, nullable=False, index=True)
    character_id = Column(String, nullable=False, index=True)
    owner_user_id = Column(String, default="local")  # 世界人物传记的创建者；不是用户传记
    title = Column(String, default="")
    content = Column(Text, default="")
    source_event_ids = Column(JSON, default=list)
    citations = Column(JSON, default=list)  # [{kind,id,title,...}] 文档级来源
    engine = Column(String, default="local")  # ai/local/manual
    created_at = Column(DateTime, default=_now, index=True)


class WorldSnapshot(Base):
    """世界时光机：保存整个世界的数据快照。"""

    __tablename__ = "world_snapshots"

    id = Column(String, primary_key=True, default=_uuid, index=True)
    world_id = Column(String, nullable=False, index=True)
    label = Column(String, default="")
    data = Column(Text, default="")
    entity_count = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now, index=True)


# =====================================================================
# 故事线：故事 / 空间 / 结构单元 / 选择节点 / 结局
# =====================================================================
class StoryProject(Base):
    """故事总览：一部作品的顶层容器（区别于 stories 章节表）。"""

    __tablename__ = "story_projects"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    title = Column(String, default="未命名故事")
    premise = Column(Text, default="")
    status = Column(String, default="planning")  # planning/active/completed/archived
    settings = Column(JSON, default=dict)
    official_key = Column(String, unique=True, nullable=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    # 多级继承（M077）：见 Character 同名字段说明。
    inherited_from_world_id = Column(String)
    override_of_id = Column(String)
    is_override = Column(Boolean, default=False)


class StorySpace(Base):
    """平行空间：绑定推演分支以获得独立快照；原始空间不绑定分支。"""

    __tablename__ = "story_spaces"

    id = Column(String, primary_key=True, default=_uuid)
    story_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=False, index=True)
    name = Column(String, default="")
    is_original = Column(Boolean, default=False, nullable=False)
    parent_space_id = Column(String, nullable=True)
    fork_choice_id = Column(String, nullable=True)
    branch_id = Column(String, nullable=True, unique=True)
    base_node_id = Column(String, nullable=True)
    status = Column(String, default="active")  # active/archived
    summary = Column(Text, default="")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class StoryUnit(Base):
    """结构单元：主线 / 支线 / 副本 / 阶段，属于某个空间。"""

    __tablename__ = "story_units"

    id = Column(String, primary_key=True, default=_uuid)
    story_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=False, index=True)
    space_id = Column(String, nullable=False, index=True)
    parent_unit_id = Column(String, nullable=True)
    kind = Column(String, default="mainline")  # mainline/side/instance/phase
    title = Column(String, default="")
    summary = Column(Text, default="")
    order_index = Column(Integer, default=0)
    status = Column(String, default="planned")
    meta = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class StoryUnitEvent(Base):
    """单元与既有事件的挂接（事件本身仍存于 events 表）。"""

    __tablename__ = "story_unit_events"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    unit_id = Column(String, nullable=False, index=True)
    event_id = Column(String, nullable=False, index=True)
    role = Column(String, default="normal")  # normal/choice/climax/ending
    order_index = Column(Integer, default=0)
    is_shared = Column(Boolean, default=False, nullable=False)
    note = Column(String, default="")
    created_at = Column(DateTime, default=_now)


class StoryChoice(Base):
    """选择节点：发生在某空间，可产生多个平行空间。"""

    __tablename__ = "story_choices"

    id = Column(String, primary_key=True, default=_uuid)
    story_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=False, index=True)
    space_id = Column(String, nullable=False, index=True)
    anchor_event_id = Column(String, nullable=True)
    title = Column(String, default="")
    description = Column(Text, default="")
    precondition = Column(JSON, default=dict)
    allow_rejoin = Column(Boolean, default=False, nullable=False)
    status = Column(String, default="open")  # open/resolved/abandoned
    resolved_option_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class StoryChoiceOption(Base):
    """选择项：用户自定义方向；resolve 后指向一个空间。"""

    __tablename__ = "story_choice_options"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    choice_id = Column(String, nullable=False, index=True)
    label = Column(String, default="")
    description = Column(Text, default="")
    consequence = Column(Text, default="")
    target_space_id = Column(String, nullable=True)
    source = Column(String, default="user")  # user/ai
    confirmed = Column(Boolean, default=True, nullable=False)
    order_index = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)


class StoryEnding(Base):
    """故事结局：最终 / 阶段 / 开放；可导入推演结局。"""

    __tablename__ = "story_endings"

    id = Column(String, primary_key=True, default=_uuid)
    story_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=False, index=True)
    space_id = Column(String, nullable=False, index=True)
    node_id = Column(String, nullable=True)
    name = Column(String, default="")
    content = Column(Text, default="")
    kind = Column(String, default="final")  # final/stage/open
    is_final = Column(Boolean, default=False, nullable=False)
    path_event_ids = Column(JSON, default=list)
    path_node_ids = Column(JSON, default=list)
    precondition = Column(JSON, default=dict)
    source_ending_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=_now)


class StoryRejoin(Base):
    """空间汇合记录（v1 只记录，不做状态合并）。"""

    __tablename__ = "story_rejoins"

    id = Column(String, primary_key=True, default=_uuid)
    story_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=False, index=True)
    from_space_id = Column(String, nullable=False)
    to_space_id = Column(String, nullable=False)
    at_event_id = Column(String, nullable=True)
    note = Column(String, default="")
    status = Column(String, default="planned")
    created_at = Column(DateTime, default=_now)


# =====================================================================
# AI 角色聊天室：角色配置 / 会话 / 消息 / 记忆
# =====================================================================
class AiRole(Base):
    """人物在聊天中的运行配置；由档案生成，不回写 characters。"""

    __tablename__ = "ai_roles"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    character_id = Column(String, nullable=False, unique=True)
    enabled = Column(Boolean, default=True, nullable=False)
    display_name = Column(String, default="")
    persona = Column(JSON, default=dict)
    source = Column(String, default="auto")  # auto/manual
    persona_instance_id = Column(String)  # M1：可选投影键；世界 NPC 保持为空
    version = Column(Integer, default=1)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class ChatThread(Base):
    """私聊或群聊会话。"""

    __tablename__ = "chat_threads"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    owner_user_id = Column(String, default="local")  # M1：旧会话归本地用户
    persona_instance_id = Column(String)  # M1：绑定 AI 实例；旧会话为空
    kind = Column(String, default="private")  # private/group
    title = Column(String, default="")
    status = Column(String, default="active")
    settings = Column(JSON, default=dict)
    summary = Column(Text, default="")
    last_message_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now)


class ChatParticipant(Base):
    __tablename__ = "chat_participants"

    id = Column(String, primary_key=True, default=_uuid)
    thread_id = Column(String, nullable=False, index=True)
    character_id = Column(String, nullable=False)
    role_id = Column(String, nullable=True)
    order_index = Column(Integer, default=0)
    speak_policy = Column(String, default="auto")  # auto/when_mentioned/silent
    joined_at = Column(DateTime, default=_now)


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(String, primary_key=True, default=_uuid)
    thread_id = Column(String, nullable=False, index=True)
    sender_type = Column(String, default="user")  # user/character/system
    character_id = Column(String, nullable=True)
    content = Column(Text, default="")
    reply_to_id = Column(String, nullable=True)
    meta = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now, index=True)


class CharacterMemory(Base):
    """角色记忆：按角色+线程隔离，不进入人物正式档案。"""

    __tablename__ = "character_memories"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    character_id = Column(String, nullable=False, index=True)
    owner_user_id = Column(String, default="local")  # M1：旧记忆归本地用户
    persona_instance_id = Column(String)  # M1：实例键；旧记忆为空
    thread_id = Column(String, nullable=True, index=True)
    scope = Column(String, default="private")  # private/group/global
    kind = Column(String, default="episodic")
    content = Column(Text, default="")
    importance = Column(Float, default=0.4)
    source_message_ids = Column(JSON, default=list)
    last_used_at = Column(DateTime, nullable=True)
    status = Column(String, default="active")  # active/legacy_unscoped/invalidated
    created_at = Column(DateTime, default=_now)


class ChatPlan(Base):
    """群聊发言计划（F5 使用，保留审计）。"""

    __tablename__ = "chat_plans"

    id = Column(String, primary_key=True, default=_uuid)
    thread_id = Column(String, nullable=False, index=True)
    trigger_message_id = Column(String, nullable=True)
    plan = Column(JSON, default=dict)
    model = Column(String, default="")
    created_at = Column(DateTime, default=_now)


class ChatImpact(Base):
    """聊天对世界的影响建议（关系/六轴），须预览并确认后应用。"""

    __tablename__ = "chat_impacts"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    thread_id = Column(String, nullable=False, index=True)
    trigger_message_id = Column(String, nullable=True)
    proposal = Column(JSON, default=dict)
    applied = Column(JSON, default=dict)
    status = Column(String, default="pending")  # pending/applied/dismissed
    model = Column(String, default="")
    created_at = Column(DateTime, default=_now)


class StoryChapterLink(Base):
    """章节（stories）与故事线空间/单元的关联；一章只归一条故事线。"""

    __tablename__ = "story_chapter_links"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    story_id = Column(String, nullable=False, index=True)
    space_id = Column(String, nullable=False, index=True)
    unit_id = Column(String, nullable=True)
    chapter_id = Column(String, nullable=False, unique=True)
    order_index = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)


class EventChoice(Base):
    """05 事件内的选择点；与故事线 story_choices 并存，作为事件层定义。"""

    __tablename__ = "event_choices"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    description = Column(Text, default="")
    precondition = Column(JSON, default=dict)
    status = Column(String, default="open")
    order_index = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class EventChoiceOption(Base):
    """选择项：结果文本 + 可选后续事件 + 可选沙盒分支。"""

    __tablename__ = "event_choice_options"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    choice_id = Column(String, ForeignKey("event_choices.id", ondelete="CASCADE"), nullable=False, index=True)
    label = Column(String, nullable=False)
    consequence = Column(Text, default="")
    outcome_event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"))
    target_branch_id = Column(String)
    source = Column(String, default="user")
    confirmed = Column(Boolean, default=True)
    order_index = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)


class StoryThread(Base):
    """人物故事线：配角也可拥有独立主线；事件通过 thread_events 引用。"""

    __tablename__ = "story_threads"

    id = Column(String, primary_key=True, default=_uuid)
    story_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=False, index=True)
    character_id = Column(String, nullable=True, index=True)
    parent_thread_id = Column(String)
    kind = Column(String, default="main")  # main/side/copy/shadow/ensemble
    title = Column(String, nullable=False)
    order_index = Column(Integer, default=0)
    status = Column(String, default="active")
    meta = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)


class StoryThreadEvent(Base):
    __tablename__ = "story_thread_events"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False)
    thread_id = Column(String, ForeignKey("story_threads.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    order_index = Column(Integer, default=0)
    role = Column(String, default="")
    note = Column(String, default="")
    created_at = Column(DateTime, default=_now)


class StoryThreadEdge(Base):
    __tablename__ = "story_thread_edges"

    id = Column(String, primary_key=True, default=_uuid)
    story_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=False)
    from_thread_id = Column(String, nullable=False)
    from_event_id = Column(String, nullable=True)
    to_thread_id = Column(String, nullable=False)
    to_event_id = Column(String, nullable=True)
    edge_type = Column(String, default="impact")  # converge/impact/fork
    note = Column(String, default="")
    created_at = Column(DateTime, default=_now)


class StoryTreeNode(Base):
    """故事树节点：树干/树枝下的具体事件叶，或待填充位置。"""

    __tablename__ = "story_tree_nodes"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    story_id = Column(String, nullable=False, index=True)
    thread_id = Column(String, ForeignKey("story_threads.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_node_id = Column(String, nullable=True, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String, default="")
    node_status = Column(String, default="filled")  # filled / pending / new
    order_index = Column(Integer, default=0)
    collapsed = Column(Boolean, default=False)
    note = Column(String, default="")
    meta = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class AxisObject(Base):
    """六轴压强/负熵的具象对象；同一维度允许多个独立数值对象。"""

    __tablename__ = "axis_objects"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    axis = Column(String, nullable=False, index=True)  # scarcity/threat/status/reputation/attachment/regulation/negentropy
    name = Column(String, nullable=False)
    category = Column(String, default="")
    description = Column(Text, default="")
    value = Column(Float, default=0.0)
    scope_type = Column(String, default="world")  # world/event/branch
    scope_id = Column(String, nullable=True, index=True)
    event_id = Column(String, nullable=True, index=True)
    branch_id = Column(String, nullable=True, index=True)
    linked_factors = Column(JSON, default=list)
    source = Column(String, default="initial")  # initial/event/user/simulation
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class PersonalPersona(Base):
    """用户的个人 AI 人格；独立身份、ESA 配置、会话与记忆。"""

    __tablename__ = "personal_personas"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True, default="local")
    product_key = Column(String, default="companion", index=True)
    system_key = Column(String, index=True)   # 云宝固定为 yunbao；旧人格为空
    name = Column(String, nullable=False)
    identity = Column(String, default="")
    description = Column(Text, default="")
    avatar = Column(String, default="")
    maturity = Column(String, default="")
    biography = Column(Text, default="")
    growth_experience = Column(JSON, default=list)
    states = Column(JSON, default=list)
    active_state = Column(String, default="")
    esa = Column(JSON, default=dict)           # engines V/O/D/E/T + defense/cognition
    traits = Column(JSON, default=list)
    cognition = Column(JSON, default=dict)
    expression = Column(JSON, default=dict)
    interaction = Column(JSON, default=dict)
    memory_policy = Column(JSON, default=dict)  # share_public_profile, isolation
    public_profile = Column(JSON, default=dict)
    tools = Column(JSON, default=list)
    # 云宝专属：承载完整人物种子（01–08）的世界人物 id；不创建第二人格身份。
    seed_character_id = Column(String, index=True)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class PersonaDefinition(Base):
    """人格定义：版本与实例的稳定锚点。

    M2 只为云宝建立全局定义；旧 companion 人格不在此阶段迁移。
    """

    __tablename__ = "persona_definitions"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, index=True)  # 全局人格为系统所有者
    scope = Column(String, default="private", index=True)  # global/private/public
    system_key = Column(String)  # 云宝为 yunbao；普通人格为空
    product_key = Column(String, default="companion", index=True)
    name = Column(String, nullable=False)
    status = Column(String, default="active", index=True)
    legacy_persona_id = Column(String, index=True)  # 兼容 PersonalPersona 的桥
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("system_key", name="uq_persona_definitions_system_key"),
        Index("ix_persona_definitions_owner_scope", "owner_user_id", "scope"),
    )


class PersonaVersion(Base):
    """不可变人格版本；M2 只用 v1 保存当前人格快照，编辑器在后续阶段接入。"""

    __tablename__ = "persona_versions"

    id = Column(String, primary_key=True, default=_uuid)
    definition_id = Column(
        String, ForeignKey("persona_definitions.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    version_no = Column(Integer, nullable=False, default=1)
    payload = Column(JSON, default=dict)  # 完整人格配置快照
    status = Column(String, default="published", index=True)  # draft/published/retired
    created_by = Column(String)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("definition_id", "version_no", name="uq_persona_versions_def_no"),
    )


class PersonaInstance(Base):
    """用户持有的 AI 实例：会话、记忆、关系按实例隔离。"""

    __tablename__ = "persona_instances"

    id = Column(String, primary_key=True, default=_uuid)
    definition_id = Column(
        String, ForeignKey("persona_definitions.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )
    version_id = Column(
        String, ForeignKey("persona_versions.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )
    owner_user_id = Column(String, nullable=False, index=True)
    kind = Column(String, default="yunbao", index=True)  # yunbao/private_companion/public_companion/npc
    legacy_persona_id = Column(String, index=True)
    status = Column(String, default="active", index=True)  # active/paused/archived
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("owner_user_id", "definition_id", name="uq_persona_instances_owner_def"),
        Index("ix_persona_instances_owner_kind", "owner_user_id", "kind"),
    )


class PersonaThread(Base):
    __tablename__ = "persona_threads"

    id = Column(String, primary_key=True, default=_uuid)
    persona_id = Column(String, ForeignKey("personal_personas.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = Column(String, nullable=False, default="local", index=True)
    instance_id = Column(String)  # M1：PersonaInstance 目标键；旧会话为空
    version_id = Column(String)  # M1：会话绑定的版本快照；旧会话为空
    kind = Column(String, default="chat")  # chat/test
    title = Column(String, default="")
    summary = Column(Text, default="")
    status = Column(String, default="active")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class PersonaMessage(Base):
    __tablename__ = "persona_messages"

    id = Column(String, primary_key=True, default=_uuid)
    thread_id = Column(String, ForeignKey("persona_threads.id", ondelete="CASCADE"), nullable=False, index=True)
    persona_id = Column(String, nullable=False, index=True)
    role = Column(String, default="user")  # user/persona/system
    content = Column(Text, default="")
    meta = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)


class PersonaMemory(Base):
    __tablename__ = "persona_memories"

    id = Column(String, primary_key=True, default=_uuid)
    persona_id = Column(String, ForeignKey("personal_personas.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = Column(String, default="local")  # M1：记忆必须按用户隔离
    persona_instance_id = Column(String)  # M1：记忆必须按 AI 实例隔离
    source_grant_id = Column(String)  # M4：来源授权；对话记忆可空
    source_kind = Column(String, default="conversation")  # conversation/journal_entry/biography_chapter/user_note
    source_refs = Column(JSON, default=list)  # M4：派生记忆的来源元数据
    status = Column(String, default="active")  # active/legacy_unscoped/invalidated/needs_recompute/deleted
    invalidated_reason = Column(String, default="")
    thread_id = Column(String, nullable=True, index=True)
    kind = Column(String, default="episodic")
    content = Column(Text, default="")
    importance = Column(Float, default=0.4)
    source = Column(String, default="chat")
    invalidated_at = Column(DateTime)
    deleted_at = Column(DateTime)
    content_hash = Column(String)
    created_at = Column(DateTime, default=_now)


class EventSandboxScenario(Base):
    """针对已有事件的分支沙盒探索方案；不复制/覆盖原始事件。"""

    __tablename__ = "event_sandbox_scenarios"

    id = Column(String, primary_key=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    note = Column(Text, default="")
    preset_options = Column(JSON, default=list)
    constraints = Column(JSON, default=list)
    supports = Column(JSON, default=list)
    potentials = Column(JSON, default=list)
    factors = Column(JSON, default=list)
    branch_id = Column(String, nullable=True)
    status = Column(String, default="draft")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class DiaryEntry(Base):
    """日记独立于世界：world_id 可空，不进入世界快照，也不随世界删除。"""

    __tablename__ = "diary_entries"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    world_id = Column(String, index=True)
    character_id = Column(String)
    entry_date = Column(String, nullable=False, index=True)
    date_end = Column(String)  # M1：经历/事件的时间范围终值
    entry_type = Column(String, default="diary")  # diary/life_experience/important_event/relationship_note/reflection/personal_note
    info_class = Column(String, default="basic")  # basic/experience/relationship/thought/event
    sensitivity = Column(String, default="normal")  # normal/sensitive/deep
    status = Column(String, default="active")  # active/archived/deleted
    title = Column(String, default="")
    content = Column(Text, nullable=False)
    mood = Column(String, default="")
    tags = Column(JSON, default=list)
    source_type = Column(String, default="user", index=True)  # user/chat/event/branch/import/ai_draft
    source_ref = Column(JSON, default=dict)
    visibility = Column(String, default="private")
    product_key = Column(String, default="diary", index=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

class InformationSource(Base):
    """信息来源：本人回忆、他人叙述、资料证据与 AI 推断。

    AI 推断默认 inference/confirmed=False；只有用户显式确认后才能转为事实。
    """

    __tablename__ = "information_sources"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True, default="local")
    product_key = Column(String, default="diary", index=True)
    world_id = Column(String, index=True)
    character_id = Column(String, index=True)
    event_id = Column(String, index=True)
    title = Column(String, default="")
    source_type = Column(String, default="self_memory", index=True)  # self_memory/other_account/document/evidence/ai_inference
    content = Column(Text, default="")
    source_date = Column(String, default="")
    status = Column(String, default="unconfirmed", index=True)  # confirmed/unconfirmed/inference
    confidence = Column(Float, default=0.5)
    citation = Column(Text, default="")
    visibility = Column(String, default="private")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


# =====================================================================
# PHASE-N1 M3：用户 Journal / 个人人物 / 用户传记 / 引用
# =====================================================================
class JournalPerson(Base):
    """用户自己的个人人物档案；不是世界 Character。"""

    __tablename__ = "journal_people"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    alias = Column(String, default="")
    relation_label = Column(String, default="")
    summary = Column(Text, default="")
    birthday = Column(String, default="")
    avatar = Column(String, default="")
    status = Column(String, default="active", index=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_journal_people_owner_status", "owner_user_id", "status"),
    )


class JournalRelation(Base):
    """个人人物之间的关系；与世界 Relationship 完全分离。"""

    __tablename__ = "journal_relations"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    person_id = Column(String, ForeignKey("journal_people.id", ondelete="CASCADE"), nullable=False, index=True)
    related_person_id = Column(String, ForeignKey("journal_people.id", ondelete="CASCADE"), nullable=False, index=True)
    relation_type = Column(String, default="", index=True)
    description = Column(Text, default="")
    start_date = Column(String, default="")
    end_date = Column(String, default="")
    status = Column(String, default="active", index=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class JournalEntryPerson(Base):
    """日记/经历条目与个人人物的多对多关联。"""

    __tablename__ = "journal_entry_people"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    entry_id = Column(String, ForeignKey("diary_entries.id", ondelete="CASCADE"), nullable=False, index=True)
    person_id = Column(String, ForeignKey("journal_people.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String, default="mentioned")
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("entry_id", "person_id", name="uq_journal_entry_person"),
    )


class UserBiography(Base):
    """用户自己的传记，独立于 CharacterBiography。"""

    __tablename__ = "user_biographies"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    title = Column(String, nullable=False)
    subtitle = Column(String, default="")
    summary = Column(Text, default="")
    cover = Column(String, default="")
    status = Column(String, default="draft", index=True)  # draft/published/archived
    visibility = Column(String, default="private")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class UserBiographyChapter(Base):
    __tablename__ = "user_biography_chapters"

    id = Column(String, primary_key=True, default=_uuid)
    biography_id = Column(String, ForeignKey("user_biographies.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    summary = Column(Text, default="")
    content = Column(Text, default="")
    order_index = Column(Integer, default=0)
    source_entry_ids = Column(JSON, default=list)
    status = Column(String, default="draft")
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_user_biography_chapters_order", "biography_id", "order_index"),
    )


class JournalCitation(Base):
    """日记/用户传记章节到信息来源的引用映射。"""

    __tablename__ = "journal_citations"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    target_type = Column(String, nullable=False, index=True)  # journal_entry/user_biography_chapter
    target_id = Column(String, nullable=False, index=True)
    source_id = Column(String, ForeignKey("information_sources.id", ondelete="CASCADE"), nullable=False, index=True)
    excerpt = Column(Text, default="")
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("target_type", "target_id", "source_id", name="uq_journal_citation"),
    )


# =====================================================================
# PHASE-N1 M4：AI 信息授权 / 访问审计 / 记忆来源
# =====================================================================
class AiInfoGrant(Base):
    __tablename__ = "ai_info_grants"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    grantee_instance_id = Column(String, nullable=False, index=True)
    access_level = Column(Integer, default=0)  # 0-4
    allowed_purposes = Column(JSON, default=list)
    allow_memory = Column(Boolean, default=False)
    redaction = Column(String, default="none")  # none/names/dates/sensitive
    status = Column(String, default="active", index=True)  # pending/active/paused/revoked/expired
    expires_at = Column(DateTime)
    request_id = Column(String)
    consent_version = Column(String, default="n1-1")
    grant_version = Column(Integer, default=1)
    created_at = Column(DateTime, default=_now)
    confirmed_at = Column(DateTime)
    paused_at = Column(DateTime)
    revoked_at = Column(DateTime)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_ai_info_grants_owner_status", "owner_user_id", "status"),
        Index("ix_ai_info_grants_instance", "grantee_instance_id", "status"),
    )


class AiInfoGrantScope(Base):
    __tablename__ = "ai_info_grant_scopes"

    id = Column(String, primary_key=True, default=_uuid)
    grant_id = Column(String, ForeignKey("ai_info_grants.id", ondelete="CASCADE"), nullable=False, index=True)
    scope_type = Column(String, nullable=False)  # category/entry/biography/biography_chapter/collection
    scope_id = Column(String, index=True)
    scope_key = Column(String, index=True)
    scope_label = Column(String, default="")
    created_at = Column(DateTime, default=_now)


class AiInfoRequest(Base):
    __tablename__ = "ai_info_requests"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    requester_instance_id = Column(String, nullable=False, index=True)
    requested_scopes = Column(JSON, default=list)
    requested_level = Column(Integer, default=1)
    reason = Column(Text, default="")
    relationship_context = Column(JSON, default=dict)
    status = Column(String, default="pending", index=True)
    responded_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)


class AiInfoAccessLog(Base):
    __tablename__ = "ai_info_access_logs"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    instance_id = Column(String, nullable=False, index=True)
    grant_id = Column(String, index=True)
    request_id = Column(String)
    scope_type = Column(String, default="")
    scope_id = Column(String, default="")
    purpose = Column(String, default="")
    action = Column(String, default="read")  # read/summarize/memory_write/denied
    memory_ids = Column(JSON, default=list)
    allowed = Column(Boolean, default=True)
    reason = Column(String, default="")
    created_at = Column(DateTime, default=_now, index=True)


class AiMemorySource(Base):
    __tablename__ = "ai_memory_sources"

    id = Column(String, primary_key=True, default=_uuid)
    memory_id = Column(String, ForeignKey("persona_memories.id", ondelete="CASCADE"), nullable=False, index=True)
    source_type = Column(String, nullable=False, index=True)  # journal_entry/biography_chapter/information_source
    source_id = Column(String, nullable=False, index=True)
    grant_id = Column(String, index=True)
    excerpt_hash = Column(String, default="")
    status = Column(String, default="active", index=True)  # active/revoked
    created_at = Column(DateTime, default=_now)
    revoked_at = Column(DateTime)

    __table_args__ = (
        Index("ix_ai_memory_sources_source", "source_type", "source_id"),
    )


# =====================================================================
# 设置中心：用户偏好 / 隐私 / 通知
# =====================================================================
class UserSettings(Base):
    __tablename__ = "user_settings"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, unique=True, index=True)
    preferences = Column(JSON, default=dict)
    privacy = Column(JSON, default=dict)
    notifications = Column(JSON, default=dict)
    updated_at = Column(DateTime, default=_now)


# =====================================================================
# 探索题材标签体系（M067）
# =====================================================================
class GenreCategory(Base):
    """一级题材分类，与广场话题（CommunityTopic）分离管理。"""

    __tablename__ = "genre_categories"

    id = Column(String, primary_key=True)
    slug = Column(String, nullable=False, unique=True)
    name_zh = Column(String, nullable=False)
    name_en = Column(String, nullable=False)
    sort_index = Column(Integer, default=0, nullable=False)
    status = Column(String, default="active", nullable=False)


class GenreTag(Base):
    """二级题材标签，隶属某个一级分类；支持自定义与停用。"""

    __tablename__ = "genre_tags"
    __table_args__ = (UniqueConstraint("category_id", "name", name="uq_genre_tag_category_name"),)

    id = Column(String, primary_key=True)
    category_id = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False, index=True)
    is_custom = Column(Boolean, default=False, nullable=False)
    status = Column(String, default="active", nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


# =====================================================================
# PHASE-N1 M5：社区公开作品 / 版本 / 评论 / 收藏
# =====================================================================
class CommunityPublication(Base):
    __tablename__ = "community_publications"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    public_id = Column(String, nullable=False, unique=True, index=True)
    work_type = Column(String, default="diary_essay", index=True)  # diary_essay/biography/biography_serial/story
    title = Column(String, nullable=False)
    summary = Column(Text, default="")
    anonymous = Column(Boolean, default=False)
    author_display = Column(String, default="")
    cover = Column(String, default="")
    status = Column(String, default="published", index=True)  # draft/published/withdrawn/removed
    current_version_id = Column(String)
    published_at = Column(DateTime)
    withdrawn_at = Column(DateTime)
    view_count = Column(Integer, default=0)
    # 点击量：作品入口点击的计数，与阅读量（view_count）口径分离。
    click_count = Column(Integer, default=0)
    # 作者内容权限：公开作品是否对外可见（普通公开范围）。
    public_visible = Column(Boolean, default=True)
    # 可选世界关联：NULL 为全站公共作品；非 NULL 归入该世界（选择性互通）。
    world_id = Column(String, index=True)
    # #keyword 标签：从正文自动提取，并可手动补充，最多 8 个。
    tags = Column(JSON, default=list)
    # 探索题材标签：引用 genre_tags.id（M067 题材标签体系），与 #keyword 标签分离。
    genre_tag_ids = Column(JSON, default=list)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_community_publications_status_time", "status", "published_at"),
    )


class CommunityPublicationVersion(Base):
    __tablename__ = "community_publication_versions"

    id = Column(String, primary_key=True, default=_uuid)
    publication_id = Column(
        String, ForeignKey("community_publications.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    version_no = Column(Integer, nullable=False, default=1)
    title = Column(String, nullable=False)
    summary = Column(Text, default="")
    content_snapshot = Column(JSON, default=dict)
    source_refs = Column(JSON, default=list)
    content_hash = Column(String, default="")
    change_summary = Column(String, default="")
    status = Column(String, default="published", index=True)
    published_at = Column(DateTime, default=_now)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("publication_id", "version_no", name="uq_community_publication_version"),
    )


class CommunityComment(Base):
    __tablename__ = "community_comments"

    id = Column(String, primary_key=True, default=_uuid)
    publication_id = Column(
        String, ForeignKey("community_publications.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    version_id = Column(String)
    owner_user_id = Column(String, nullable=False, index=True)
    body = Column(Text, default="")
    reply_to_id = Column(String)
    status = Column(String, default="visible", index=True)
    created_at = Column(DateTime, default=_now)


class CommunityFavorite(Base):
    __tablename__ = "community_favorites"

    id = Column(String, primary_key=True, default=_uuid)
    publication_id = Column(
        String, ForeignKey("community_publications.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    owner_user_id = Column(String, nullable=False, index=True)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("publication_id", "owner_user_id", name="uq_community_favorite"),
    )


class CommunityLike(Base):
    """内容社区作品点赞。同一用户对同一作品唯一，防止重复点赞。"""
    __tablename__ = "community_likes"

    id = Column(String, primary_key=True, default=_uuid)
    publication_id = Column(
        String, ForeignKey("community_publications.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    owner_user_id = Column(String, nullable=False, index=True)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("publication_id", "owner_user_id", name="uq_community_like"),
    )


# =====================================================================
# 内容社区社交：讨论 / 小组 / 关注 / 好友 / 动态通知
# =====================================================================
class SocialPost(Base):
    __tablename__ = "social_posts"
    __table_args__ = (Index("ix_social_posts_author_time", "author_id", "created_at"),)

    id = Column(String, primary_key=True, default=_uuid)
    author_id = Column(String, nullable=False, index=True)
    body = Column(Text, default="")
    media_urls = Column(JSON, default=list)
    channels = Column(JSON, default=list)
    visibility = Column(String, default="public", nullable=False, index=True)
    work_id = Column(String, nullable=True)
    world_id = Column(String, nullable=True)
    character_id = Column(String, nullable=True)
    story_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=_now, index=True)
    updated_at = Column(DateTime, default=_now)


class SocialPostLike(Base):
    __tablename__ = "social_post_likes"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_social_post_like"),)

    id = Column(String, primary_key=True, default=_uuid)
    post_id = Column(String, ForeignKey("social_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String, nullable=False, index=True)
    created_at = Column(DateTime, default=_now)


class SocialPostComment(Base):
    __tablename__ = "social_post_comments"
    __table_args__ = (Index("ix_social_comments_post_time", "post_id", "created_at"),)

    id = Column(String, primary_key=True, default=_uuid)
    post_id = Column(String, ForeignKey("social_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = Column(String, nullable=False, index=True)
    parent_id = Column(String, nullable=True)
    body = Column(Text, nullable=False)
    created_at = Column(DateTime, default=_now)


class SocialBlock(Base):
    __tablename__ = "social_blocks"
    __table_args__ = (UniqueConstraint("blocker_id", "blocked_id", name="uq_social_block"),)

    id = Column(String, primary_key=True, default=_uuid)
    blocker_id = Column(String, nullable=False, index=True)
    blocked_id = Column(String, nullable=False, index=True)
    created_at = Column(DateTime, default=_now)


class DirectMessage(Base):
    __tablename__ = "direct_messages"
    __table_args__ = (Index("ix_direct_messages_pair", "sender_id", "recipient_id", "created_at"),)

    id = Column(String, primary_key=True, default=_uuid)
    sender_id = Column(String, nullable=False, index=True)
    recipient_id = Column(String, nullable=False, index=True)
    body = Column(Text, default="")
    image_url = Column(String)
    read_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)


# ---------------------------------------------------------------------
# 广场话题系统（M070）：#话题独立实体，与探索题材标签分离管理
# ---------------------------------------------------------------------
class CommunityHashtag(Base):
    """广场 #话题：独立于探索题材标签的话题库。

    用户发布动态时从正文解析 #tag 并归入话题库；话题拥有聚合页，
    支持重复检测、停用与合并，创建者对自有话题具备管理权限。
    """

    __tablename__ = "community_hashtags"
    __table_args__ = (
        UniqueConstraint("name", name="uq_community_hashtag_name"),
        Index("ix_community_hashtags_status", "status"),
    )

    id = Column(String, primary_key=True, default=_uuid)
    name = Column(String, nullable=False, index=True)
    owner_user_id = Column(String, nullable=False, index=True)
    description = Column(Text, default="")
    status = Column(String, default="active", nullable=False)  # active/disabled
    post_count = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class CommunityTopic(Base):
    __tablename__ = "community_topics"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    # 所属世界；NULL 表示全站公共讨论，非 NULL 表示该世界下的讨论区。
    world_id = Column(String, index=True)
    category = Column(String, default="discussion", index=True)
    title = Column(String, nullable=False)
    body = Column(Text, default="")
    tags = Column(JSON, default=list)
    status = Column(String, default="active", index=True)
    view_count = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_community_topics_status_time", "status", "created_at"),
    )


class CommunityTopicReply(Base):
    __tablename__ = "community_topic_replies"

    id = Column(String, primary_key=True, default=_uuid)
    topic_id = Column(String, ForeignKey("community_topics.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = Column(String, nullable=False, index=True)
    body = Column(Text, default="")
    status = Column(String, default="active", index=True)
    created_at = Column(DateTime, default=_now)


class CommunityGroup(Base):
    __tablename__ = "community_groups"

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    # 所属世界；NULL 表示全站公共群组，非 NULL 表示该世界下的群组。
    world_id = Column(String, index=True)
    name = Column(String, nullable=False)
    description = Column(Text, default="")
    category = Column(String, default="interest", index=True)
    visibility = Column(String, default="public", index=True)  # public/private
    status = Column(String, default="active", index=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_community_groups_status_time", "status", "created_at"),
    )


class CommunityGroupMember(Base):
    __tablename__ = "community_group_members"

    id = Column(String, primary_key=True, default=_uuid)
    group_id = Column(String, ForeignKey("community_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String, nullable=False, index=True)
    role = Column(String, default="member")  # owner/member
    status = Column(String, default="active", index=True)  # active/pending
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("group_id", "user_id", name="uq_community_group_member"),
    )


class CommunityGroupPost(Base):
    __tablename__ = "community_group_posts"

    id = Column(String, primary_key=True, default=_uuid)
    group_id = Column(String, ForeignKey("community_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = Column(String, nullable=False, index=True)
    title = Column(String, nullable=False)
    body = Column(Text, default="")
    status = Column(String, default="active", index=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class CommunityGroupReply(Base):
    __tablename__ = "community_group_replies"

    id = Column(String, primary_key=True, default=_uuid)
    post_id = Column(String, ForeignKey("community_group_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = Column(String, nullable=False, index=True)
    body = Column(Text, default="")
    status = Column(String, default="active", index=True)
    created_at = Column(DateTime, default=_now)


class CommunityFollow(Base):
    __tablename__ = "community_follows"

    id = Column(String, primary_key=True, default=_uuid)
    follower_id = Column(String, nullable=False, index=True)
    followee_id = Column(String, nullable=False, index=True)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("follower_id", "followee_id", name="uq_community_follow"),
    )


class CommunityFriendRequest(Base):
    __tablename__ = "community_friend_requests"

    id = Column(String, primary_key=True, default=_uuid)
    requester_id = Column(String, nullable=False, index=True)
    addressee_id = Column(String, nullable=False, index=True)
    status = Column(String, default="pending", index=True)  # pending/accepted/rejected/cancelled
    message = Column(Text, default="")
    created_at = Column(DateTime, default=_now)
    responded_at = Column(DateTime)

    __table_args__ = (
        Index("ix_community_friend_requests_pair", "requester_id", "addressee_id"),
    )


class CommunityFriendship(Base):
    __tablename__ = "community_friendships"

    id = Column(String, primary_key=True, default=_uuid)
    user_a_id = Column(String, nullable=False, index=True)
    user_b_id = Column(String, nullable=False, index=True)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("user_a_id", "user_b_id", name="uq_community_friendship"),
    )


class CommunityNotification(Base):
    __tablename__ = "community_notifications"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    type = Column(String, default="system", index=True)
    actor_id = Column(String)
    object_type = Column(String)
    object_id = Column(String)
    title = Column(String, default="")
    body = Column(Text, default="")
    read_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_community_notifications_user_time", "user_id", "created_at"),
    )


class UserSanction(Base):
    """平台治理：警告、禁言、封禁与申诉撤销记录。"""

    __tablename__ = "user_sanctions"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, index=True)
    action = Column(String, default="warning", index=True)
    reason = Column(Text, default="")
    report_id = Column(String, default="")
    created_by = Column(String, default="")
    starts_at = Column(DateTime, default=_now)
    expires_at = Column(DateTime, nullable=True)
    revoked_at = Column(DateTime, nullable=True)
    revoked_by = Column(String, default="")
    revoke_note = Column(Text, default="")
    appeal_note = Column(Text, default="")
    appealed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now, index=True)


class ClientError(Base):
    """前端运行时错误，用于正式服渲染失败排查。"""

    __tablename__ = "client_errors"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, index=True)
    message = Column(Text, default="")
    stack = Column(Text, default="")
    url = Column(String, default="")
    page = Column(String, default="")
    user_agent = Column(String, default="")
    created_at = Column(DateTime, default=_now, index=True)


class ContentReport(Base):
    """内容举报与审核队列。只记录用户提交的公开内容问题。"""

    __tablename__ = "content_reports"

    id = Column(String, primary_key=True, default=_uuid)
    reporter_id = Column(String, nullable=False, index=True)
    target_type = Column(String, nullable=False, index=True)  # post/comment/topic/work/user/message
    target_id = Column(String, nullable=False, index=True)
    reason = Column(String, nullable=False)
    detail = Column(Text, default="")
    status = Column(String, default="pending", nullable=False, index=True)  # pending/resolved/dismissed
    resolver_id = Column(String)
    resolution_note = Column(Text, default="")
    created_at = Column(DateTime, default=_now, index=True)
    resolved_at = Column(DateTime)

    __table_args__ = (
        Index("ix_content_reports_status_time", "status", "created_at"),
        Index("ix_content_reports_target", "target_type", "target_id"),
    )


# =====================================================================
# 用户活跃与个人内容沉淀：登录 / 签到 / 收藏夹 / 推荐 / 浏览历史
# =====================================================================
class UserCheckin(Base):
    """用户签到记录。按用户 + 日期唯一，用于活跃等级与连续签到。"""

    __tablename__ = "user_checkins"
    __table_args__ = (UniqueConstraint("user_id", "checkin_date", name="uq_user_checkin_day"),)

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    checkin_date = Column(String, nullable=False, index=True)
    streak = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime, default=_now)


class FavoriteFolder(Base):
    """用户自建收藏夹。仅记录用户显式创建的分组。"""

    __tablename__ = "favorite_folders"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=_now)


class UserFavorite(Base):
    """用户收藏：作品 / 角色 / 世界 / 动态等统一收藏目标，可选归属收藏夹。

    以 (用户, 目标类型, 目标 id) 唯一，避免重复收藏。
    """

    __tablename__ = "user_favorites"
    __table_args__ = (
        UniqueConstraint("user_id", "target_type", "target_id", name="uq_user_favorite_target"),
        Index("ix_user_favorites_user_time", "user_id", "created_at"),
    )

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    target_type = Column(String, nullable=False, index=True)
    target_id = Column(String, nullable=False, index=True)
    folder_id = Column(String, ForeignKey("favorite_folders.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now)


class UserCheer(Base):
    """一键四连（点赞 / 收藏 / 推荐 / 打赏）记录。

    打赏为不消耗灵果额度的免费鼓励；额外付费打赏仍走灵果流水。
    同一用户对同一目标同一动作唯一。
    """

    __tablename__ = "user_cheers"
    __table_args__ = (
        UniqueConstraint("user_id", "target_type", "target_id", "kind", name="uq_user_cheer"),
        Index("ix_user_cheers_user_time", "user_id", "created_at"),
    )

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    target_type = Column(String, nullable=False, index=True)
    target_id = Column(String, nullable=False, index=True)
    kind = Column(String, nullable=False, index=True)  # like/favorite/recommend/tip
    created_at = Column(DateTime, default=_now)


class ViewHistory(Base):
    """浏览历史：记录用户查看过的作品 / 角色 / 世界。"""

    __tablename__ = "view_history"
    __table_args__ = (
        Index("ix_view_history_user_time", "user_id", "created_at"),
        Index("ix_view_history_target", "target_type", "target_id"),
    )

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    target_type = Column(String, nullable=False, index=True)
    target_id = Column(String, nullable=False, index=True)
    created_at = Column(DateTime, default=_now)


# =====================================================================
# 商业与服务中心：账户、会员、订单、流水、AI 用量、创作者结算
# =====================================================================
class SpiritAccount(Base):
    """用户灵果账户；余额只允许服务端交易变更。"""

    __tablename__ = "spirit_accounts"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, unique=True, nullable=False, index=True)
    fruit_balance = Column(Integer, default=0, nullable=False)
    developer_exempt = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class SpiritPlantType(Base):
    """灵植目录：世界灵植 / OC 灵植及兑换价格。"""

    __tablename__ = "spirit_plant_types"

    id = Column(String, primary_key=True, default=_uuid)
    key = Column(String, unique=True, nullable=False, index=True)
    name = Column(String, nullable=False)
    category = Column(String, nullable=False, index=True)
    description = Column(Text, default="")
    price_fruit = Column(Integer, default=60, nullable=False)
    unit = Column(String, default="株")
    sort_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    # 活动灵植的福利截止时间；为空表示长期有效。
    expires_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class SpiritInventory(Base):
    __tablename__ = "spirit_inventory"
    __table_args__ = (UniqueConstraint("user_id", "plant_type_id", name="ux_spirit_inventory_user_plant"),)

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    plant_type_id = Column(String, ForeignKey("spirit_plant_types.id", ondelete="CASCADE"), nullable=False, index=True)
    quantity = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class SpiritTransaction(Base):
    __tablename__ = "spirit_transactions"
    __table_args__ = (Index("ix_spirit_transactions_user_time", "user_id", "created_at"),)

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    kind = Column(String, nullable=False, index=True)
    fruit_amount = Column(Integer, default=0, nullable=False)
    plant_type_id = Column(String, nullable=True)
    plant_quantity = Column(Integer, default=0, nullable=False)
    balance_after = Column(Integer, default=0, nullable=False)
    counterparty_user_id = Column(String, nullable=True)
    ref_type = Column(String, default="")
    ref_id = Column(String, default="")
    note = Column(Text, default="")
    meta = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)


class SpiritRewardRule(Base):
    """D2 奖励规则：由站长配置，领取由服务端校验条件与限制。"""

    __tablename__ = "spirit_reward_rules"

    id = Column(String, primary_key=True, default=_uuid)
    key = Column(String, unique=True, nullable=False, index=True)
    name = Column(String, nullable=False)
    description = Column(Text, default="")
    category = Column(String, default="event", nullable=False, index=True)
    fruit_amount = Column(Integer, default=0, nullable=False)
    plant_type_id = Column(String, nullable=True)
    plant_quantity = Column(Integer, default=0, nullable=False)
    claim_mode = Column(String, default="once", nullable=False)  # once/daily/event
    condition = Column(JSON, default=dict)
    enabled = Column(Boolean, default=True, nullable=False)
    daily_limit = Column(Integer, default=1, nullable=False)
    total_limit = Column(Integer, default=1, nullable=False)
    cooldown_seconds = Column(Integer, default=0, nullable=False)
    starts_at = Column(DateTime)
    ends_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class SpiritRewardClaim(Base):
    __tablename__ = "spirit_reward_claims"
    __table_args__ = (
        UniqueConstraint("rule_id", "user_id", "claim_key", name="uq_spirit_reward_claim"),
        Index("ix_spirit_reward_claims_user_time", "user_id", "created_at"),
    )

    id = Column(String, primary_key=True, default=_uuid)
    rule_id = Column(String, ForeignKey("spirit_reward_rules.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String, nullable=False, index=True)
    claim_key = Column(String, nullable=False)
    fruit_amount = Column(Integer, default=0, nullable=False)
    plant_type_id = Column(String, nullable=True)
    plant_quantity = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=_now)


class SpiritOperation(Base):
    """D5 创建消耗幂等记录：同一用户、动作、客户端键只处理一次。"""

    __tablename__ = "spirit_operations"
    __table_args__ = (
        UniqueConstraint("user_id", "operation", "idempotency_key", name="uq_spirit_operation_key"),
        Index("ix_spirit_operations_user_time", "user_id", "created_at"),
    )

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    operation = Column(String, nullable=False)
    idempotency_key = Column(String, nullable=False)
    result = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)


class BillingAccount(Base):
    __tablename__ = "billing_accounts"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, unique=True, nullable=False, index=True)
    balance_cents = Column(Integer, default=0, nullable=False)
    currency = Column(String, default="CNY")
    ai_monthly_call_limit = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class BillingMembership(Base):
    __tablename__ = "billing_memberships"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, unique=True, nullable=False, index=True)
    plan = Column(String, default="free", nullable=False, index=True)
    status = Column(String, default="active", nullable=False)  # active/cancelled/expired
    cycle = Column(String, default="")
    started_at = Column(DateTime)
    expires_at = Column(DateTime)
    auto_renew = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class BillingOrder(Base):
    __tablename__ = "billing_orders"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    kind = Column(String, nullable=False, index=True)  # recharge/membership
    sku = Column(String, default="")
    title = Column(String, default="")
    amount_cents = Column(Integer, default=0, nullable=False)
    currency = Column(String, default="CNY")
    status = Column(String, default="pending", nullable=False, index=True)
    payment_method = Column(String, default="")
    paid_at = Column(DateTime)
    details = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_billing_orders_user_time", "user_id", "created_at"),
    )


class BillingLedgerEntry(Base):
    __tablename__ = "billing_ledger_entries"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    order_id = Column(String, index=True)
    entry_type = Column(String, nullable=False, index=True)  # topup/membership/service/ai_usage/creator_earning/refund
    amount_cents = Column(Integer, default=0, nullable=False)  # 正数入账，负数支出
    balance_after_cents = Column(Integer, default=0, nullable=False)
    description = Column(String, default="")
    details = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_billing_ledger_user_time", "user_id", "created_at"),
    )


class BillingAiUsage(Base):
    __tablename__ = "billing_ai_usage"

    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, nullable=False, index=True)
    route = Column(String, default="")
    provider = Column(String, default="platform", index=True)  # platform/personal
    model = Column(String, default="")
    status_code = Column(Integer, default=200)
    units = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_billing_ai_usage_user_time", "user_id", "created_at"),
    )


class BillingSettlement(Base):
    __tablename__ = "billing_settlements"

    id = Column(String, primary_key=True, default=_uuid)
    creator_id = Column(String, nullable=False, index=True)
    period_start = Column(DateTime)
    period_end = Column(DateTime)
    gross_cents = Column(Integer, default=0, nullable=False)
    platform_fee_cents = Column(Integer, default=0, nullable=False)
    net_cents = Column(Integer, default=0, nullable=False)
    status = Column(String, default="pending", nullable=False, index=True)  # pending/paid
    details = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)
    paid_at = Column(DateTime)

    __table_args__ = (
        Index("ix_billing_settlements_creator_time", "creator_id", "created_at"),
    )


# =====================================================================
# 创作者文件与内容管理
# 文件夹只负责组织，资产的身份/关联由 entity_type/entity_id 决定。
# =====================================================================
class CreativeWork(Base):
    """创作中心的统一作品元数据。

    作品是四个创作场景共享的“作品入口”，不复制世界、人物或章节内容；
    world_ids / character_ids 只保存引用，具体创作仍由各产品工作台承载。
    """

    __tablename__ = "creative_works"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    owner_user_id = Column(String, nullable=False, index=True)
    scene = Column(String, nullable=False, index=True)  # game/literature/companion/diary
    title = Column(String, nullable=False)
    summary = Column(Text, default="")
    category = Column(String, default="")
    # 作品管理分组（M068）：main 主作品 / side 副作品 / fanfic 同人文 / biography 人物传记。
    # 显式存储，替代查询期字符串派生，使创建/编辑可真实保存并自动移动分组。
    work_group = Column(String, default="main", index=True)
    # 内容标签（M068）：描述作品的题材、内容与风格，自由自定义、去重。
    tags = Column(JSON, default=list)
    status = Column(String, default="draft", nullable=False, index=True)  # draft/in_progress/completed/archived
    cover_url = Column(String, default="")
    world_ids = Column(JSON, default=list)
    character_ids = Column(JSON, default=list)
    settings = Column(JSON, default=dict)
    created_at = Column(DateTime, default=_now)
    # onupdate 保证作品在章节内容保存等间接编辑后，最近编辑时间仍真实更新。
    updated_at = Column(DateTime, default=_now, onupdate=_now)

    __table_args__ = (
        Index("ix_creative_works_owner_scene", "owner_user_id", "scene", "updated_at"),
        Index("ix_creative_works_owner_status", "owner_user_id", "status", "updated_at"),
    )


class WorldCharacterReference(Base):
    """本世界人物管理对「其他世界作品人物」的显式引用。

    引用只保存来源引用 ID（来源作品人物 / 来源作品 / 来源世界）与展示用名称，
    不复制人物档案，来源世界与作品通过引用保留来源信息。记录只读，可在人物管理中解除。
    """

    __tablename__ = "world_character_references"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    world_id = Column(String, nullable=False, index=True)
    source_character_id = Column(String, nullable=False, index=True)
    source_work_id = Column(String)
    source_world_id = Column(String)
    source_character_name = Column(String, default="")
    source_work_title = Column(String, default="")
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_wcr_world_source_character", "world_id", "source_character_id"),
    )


class WorkChapter(Base):
    """作品（书）的章节结构。

    作品本质是一本书：章节按 order_index 构成书的目录。章节可以自带标题与简介，
    也可以关联写作章节（story_id）——写作产出的内容可以选择进入作品，作品章节
    也能反向打开写作继续编辑，形成双向互通。删除作品时章节级联删除。
    """

    __tablename__ = "work_chapters"

    id = Column(String, primary_key=True, index=True, default=_uuid)
    work_id = Column(String, ForeignKey("creative_works.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_user_id = Column(String, nullable=False, index=True)
    title = Column(String, nullable=False, default="未命名章节")
    summary = Column(Text, default="")
    order_index = Column(Integer, default=0, nullable=False)
    # 关联的写作章节；为空表示该章节是作品内独立内容，未与写作互通。
    story_id = Column(String, ForeignKey("stories.id", ondelete="SET NULL"), nullable=True, index=True)
    # manual：作品内独立章节；writing：来自写作章节。
    source = Column(String, default="manual", nullable=False)
    status = Column(String, default="draft", nullable=False)
    word_count = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_work_chapters_work_order", "work_id", "order_index"),
    )


class WorldCurrentWork(Base):
    """世界当前工作作品（M069）：按世界持久化用户正在操作的作品。

    同一用户在同一世界只保留一条记录；切换世界时读取对应记录，保证
    「当前工作作品」状态可靠恢复、且与所属世界绑定，不依赖前端临时变量。
    """

    __tablename__ = "world_current_works"
    __table_args__ = (
        UniqueConstraint("owner_user_id", "world_id", name="uq_world_current_work"),
        Index("ix_world_current_works_owner", "owner_user_id"),
    )

    id = Column(String, primary_key=True, default=_uuid)
    owner_user_id = Column(String, nullable=False)
    world_id = Column(String, nullable=False)
    work_id = Column(String, nullable=False)
    updated_at = Column(DateTime, default=_now)


class ComicChapter(Base):
    __tablename__ = "comic_chapters"
    __table_args__ = (Index("ix_comic_chapters_work_order", "work_id", "order_index"),)

    id = Column(String, primary_key=True, default=_uuid)
    work_id = Column(String, ForeignKey("creative_works.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    summary = Column(Text, default="")
    order_index = Column(Integer, default=0, nullable=False)
    status = Column(String, default="draft", nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class ComicPage(Base):
    __tablename__ = "comic_pages"
    __table_args__ = (Index("ix_comic_pages_chapter_order", "chapter_id", "order_index"),)

    id = Column(String, primary_key=True, default=_uuid)
    work_id = Column(String, ForeignKey("creative_works.id", ondelete="CASCADE"), nullable=False, index=True)
    chapter_id = Column(String, ForeignKey("comic_chapters.id", ondelete="CASCADE"), nullable=False, index=True)
    image_url = Column(String, nullable=False)
    caption = Column(Text, default="")
    kind = Column(String, default="page", nullable=False)
    order_index = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)


class ComicAsset(Base):
    __tablename__ = "comic_assets"

    id = Column(String, primary_key=True, default=_uuid)
    work_id = Column(String, ForeignKey("creative_works.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = Column(String, default="illustration", nullable=False)
    title = Column(String, nullable=False)
    file_url = Column(String, nullable=False)
    mime_type = Column(String, default="")
    file_size = Column(Integer, default=0)
    created_at = Column(DateTime, default=_now)


class CreatorFolder(Base):
    __tablename__ = "creator_folders"

    id = Column(String, primary_key=True, default=_uuid)
    owner_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=True, index=True)
    parent_id = Column(String, ForeignKey("creator_folders.id", ondelete="RESTRICT"), index=True)
    name = Column(String, nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)
    is_system = Column(Boolean, default=False, nullable=False)
    system_key = Column(String, nullable=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_creator_folders_owner_parent", "owner_id", "parent_id", "sort_order"),
    )


class CreatorAsset(Base):
    """资产是内容的统一入口；folder_id 变化不影响 entity_id 关联。"""

    __tablename__ = "creator_assets"

    id = Column(String, primary_key=True, default=_uuid)
    owner_id = Column(String, nullable=False, index=True)
    world_id = Column(String, nullable=True, index=True)
    folder_id = Column(String, ForeignKey("creator_folders.id", ondelete="SET NULL"), index=True)
    asset_type = Column(String, nullable=False, index=True)
    entity_id = Column(String, nullable=True, index=True)
    title = Column(String, nullable=False)
    description = Column(Text, default="")
    content = Column(Text, default="")
    file_url = Column(String, default="")
    mime_type = Column(String, default="")
    file_size = Column(Integer, default=0)
    status = Column(String, default="draft", nullable=False, index=True)  # draft/published/archived/deleted
    visibility = Column(String, default="private", nullable=False, index=True)  # private/scoped/public
    scope = Column(JSON, default=list)
    published_at = Column(DateTime)
    archived_at = Column(DateTime)
    deleted_at = Column(DateTime)
    archived_from_status = Column(String, default="draft")
    deleted_from_status = Column(String, default="draft")
    original_folder_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now)

    __table_args__ = (
        Index("ix_creator_assets_owner_status", "owner_id", "status", "updated_at"),
        Index("ix_creator_assets_owner_folder", "owner_id", "folder_id"),
        Index("ix_creator_assets_owner_entity", "owner_id", "asset_type", "entity_id"),
    )


class CreatorPublication(Base):
    """一次发布就是一个不可覆盖的版本记录；下架不删除记录。"""

    __tablename__ = "creator_publications"

    id = Column(String, primary_key=True, default=_uuid)
    asset_id = Column(String, ForeignKey("creator_assets.id", ondelete="CASCADE"), nullable=False, index=True)
    owner_id = Column(String, nullable=False, index=True)
    version_no = Column(Integer, nullable=False, default=1)
    title = Column(String, default="")
    visibility = Column(String, default="private", nullable=False)
    scope = Column(JSON, default=list)
    snapshot = Column(JSON, default=dict)
    published_at = Column(DateTime, default=_now)
    unpublished_at = Column(DateTime)
    created_at = Column(DateTime, default=_now)

    __table_args__ = (
        UniqueConstraint("asset_id", "version_no", name="uq_creator_publication_version"),
    )


class CreatorTrashEntry(Base):
    __tablename__ = "creator_trash_entries"

    id = Column(String, primary_key=True, default=_uuid)
    asset_id = Column(String, nullable=False, index=True)
    owner_id = Column(String, nullable=False, index=True)
    original_folder_id = Column(String, nullable=True)
    snapshot = Column(JSON, default=dict)
    deleted_at = Column(DateTime, default=_now, index=True)
    restored_at = Column(DateTime)
    purged_at = Column(DateTime)
