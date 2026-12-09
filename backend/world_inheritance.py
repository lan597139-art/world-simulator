"""多级世界层级与写时复制覆盖引擎（M076/M077）。

在 M072 单层父子关系之上，提供跨世界的**层级计算**与**写时复制覆盖**能力：

- 层级：`ancestor_ids` / `root_of` / `compute_root_level` / `refresh_hierarchy`。
- 作用域：`resolve_scope`，子世界按模块声明继承范围（供世界编辑界面回显）。
- 写入：`ensure_local_override` 实现**写时复制**——子世界下推编辑祖先世界实体时，
  在子世界复制一条本地覆盖行，之后只改本地行，上级世界数据永不被触碰。
- 资源库：`native_rows` 只返回本世界原生行与本地覆盖行。

设计约束：
- 不做全量数据复制；覆盖只写子世界本地行。
- 所有函数对没有父世界 / 没有层级信息的世界均安全退化（等同主世界）。
"""

from __future__ import annotations

from typing import Any, Iterable, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import or_
from sqlalchemy.orm import Session

import models
from access import current_user_id, world_readable, world_role
from database import get_db

router = APIRouter()

# 默认继承范围：子世界未显式指定 inherit_scope 时，全量继承这些模块。
DEFAULT_SCOPE: dict[str, bool] = {
    "seed": True,
    "structure": True,
    "characters": True,
    "locations": True,
    "organizations": True,
    "relationships": True,
    "events": True,
    "timeline": True,
    "storyline": True,
    "illustrations": True,
}

# 复制覆盖行时需要重置的跨世界引用字段（避免指向父世界实体造成悬挂引用）。
RESET_ON_COPY: dict[str, tuple[str, ...]] = {
    "characters": (),
    "locations": ("parent_location_id",),
    "organizations": (),
    "relationships": (),
    "events": ("parent_event_id", "location_id", "organization_id", "branch_id"),
    "world_illustrations": (),
    "story_projects": (),
}

# 复制时不带走的字段（主键 / 时间戳 / 继承标记本身）。
_COPY_SKIP = {
    "id",
    "world_id",
    "created_at",
    "updated_at",
    "inherited_from_world_id",
    "override_of_id",
    "is_override",
}


def _get_world(db: Session, world_id: str) -> Optional[models.World]:
    if not world_id:
        return None
    return db.query(models.World).filter(models.World.id == world_id).first()


def compute_root_level(db: Session, world_id: str) -> tuple[str, int]:
    """沿父链向上计算 (root_world_id, level)。主世界 level=0、root=自身。"""
    world = _get_world(db, world_id)
    if not world:
        return world_id, 0
    depth = 0
    cur = world
    seen: set[str] = set()
    while cur.parent_world_id and cur.parent_world_id not in seen:
        seen.add(cur.id)
        parent = _get_world(db, cur.parent_world_id)
        if not parent:
            break
        depth += 1
        cur = parent
    return cur.id, depth


def refresh_hierarchy(db: Session, world_id: str) -> None:
    """重算某世界及其所有后代的 root_world_id / level（父链变化后调用）。"""
    root, level = compute_root_level(db, world_id)
    world = _get_world(db, world_id)
    if world:
        world.root_world_id = root
        world.level = level
    children = (
        db.query(models.World)
        .filter(models.World.parent_world_id == world_id)
        .all()
    )
    for child in children:
        refresh_hierarchy(db, child.id)


def ancestor_ids(db: Session, world_id: str) -> list[str]:
    """返回祖先世界 ID，最近父世界在前，根世界在后（不含自身，去重防环）。"""
    result: list[str] = []
    seen: set[str] = {world_id}
    cur_id = None
    world = _get_world(db, world_id)
    if world and world.parent_world_id:
        cur_id = world.parent_world_id
    while cur_id and cur_id not in seen:
        seen.add(cur_id)
        result.append(cur_id)
        cur = _get_world(db, cur_id)
        cur_id = cur.parent_world_id if cur else None
    return result


def is_reference_row(row: Any) -> bool:
    """该行是否为显式引用记录（指向祖先世界，且不是本地覆盖副本）。

    引用记录与本地覆盖（M077 写时复制）共用 ``inherited_from_world_id`` /
    ``override_of_id`` / ``is_override`` 标记，二者以 ``is_override`` 区分。
    """
    return bool(getattr(row, "inherited_from_world_id", None)) and not bool(
        getattr(row, "is_override", False)
    )


def row_to_dict(row: Any) -> dict:
    """把 ORM 行转为列字典，形状与 FastAPI 默认序列化一致。"""
    return {column.name: getattr(row, column.name) for column in type(row).__table__.columns}


def native_rows(
    db: Session,
    model: Any,
    world_id: str,
    *,
    extra_filter: Any = None,
    order_by: Any = None,
) -> list:
    """本世界资源库：仅本世界原生行与本地覆盖行，排除显式引用记录。"""
    query = db.query(model).filter(model.world_id == world_id)
    query = query.filter(
        or_(
            model.inherited_from_world_id.is_(None),
            model.is_override.is_(True),
        )
    )
    if extra_filter is not None:
        query = query.filter(extra_filter)
    if order_by is not None:
        query = query.order_by(order_by)
    return query.all()


def root_of(db: Session, world_id: str) -> Optional[models.World]:
    world = _get_world(db, world_id)
    if not world:
        return None
    if world.root_world_id:
        root = _get_world(db, world.root_world_id)
        if root:
            return root
    root_id, _ = compute_root_level(db, world_id)
    return _get_world(db, root_id)


def is_ancestor(db: Session, maybe_ancestor_id: str, world_id: str) -> bool:
    """判断 maybe_ancestor_id 是否是 world_id 的祖先世界。"""
    return maybe_ancestor_id in ancestor_ids(db, world_id)


def resolve_scope(world: Optional[models.World]) -> dict[str, bool]:
    """解析世界继承范围，补齐缺省键。"""
    raw = (getattr(world, "inherit_scope", None) or {}) if world else {}
    if not isinstance(raw, dict):
        raw = {}
    merged = dict(DEFAULT_SCOPE)
    for key, value in raw.items():
        merged[key] = bool(value)
    return merged


def ensure_local_override(
    db: Session,
    model: type,
    source,
    target_world_id: str,
    *,
    owner_user_id: Optional[str] = None,
) -> tuple:
    """写时复制：返回 (本地覆盖行, 是否新建)。

    若子世界已存在覆盖该继承实体的本地行，直接返回它；否则复制一条到子世界，
    记录 inherited_from_world_id 与 override_of_id，并把 is_override 置真。
    上级世界的原行不会被修改或删除。
    """
    existing = (
        db.query(model)
        .filter(
            model.world_id == target_world_id,
            model.override_of_id == source.id,
            # 只认真正的本地覆盖行，避免把显式引用记录误当作覆盖行复用。
            model.is_override.is_(True),
        )
        .first()
    )
    if existing:
        return existing, False

    table = model.__table__
    data: dict[str, Any] = {}
    for column in table.columns:
        name = column.name
        if name in _COPY_SKIP:
            continue
        data[name] = getattr(source, name, None)

    for field in RESET_ON_COPY.get(table.name, ()):  # type: ignore[attr-defined]
        data[field] = None

    data["world_id"] = target_world_id
    data["inherited_from_world_id"] = getattr(source, "world_id", None)
    data["override_of_id"] = source.id
    data["is_override"] = True
    if owner_user_id and hasattr(model, "owner_user_id"):
        data["owner_user_id"] = owner_user_id

    new_row = model(**data)
    db.add(new_row)
    db.flush()
    db.refresh(new_row)
    try:
        new_row.inherited = False
    except Exception:  # pragma: no cover
        pass
    return new_row, True


def inheritance_summary(db: Session, world_id: str) -> dict:
    """世界继承概览：祖先链、根世界、层级与继承范围，供前端展示。"""
    world = _get_world(db, world_id)
    if not world:
        return {"world_id": world_id, "exists": False}
    chain = []
    for ancestor_id in ancestor_ids(db, world_id):
        ancestor = _get_world(db, ancestor_id)
        if ancestor:
            chain.append(
                {
                    "id": ancestor.id,
                    "name": ancestor.name,
                    "relation_type": ancestor.relation_type,
                    "level": ancestor.level,
                }
            )
    root = root_of(db, world_id)
    return {
        "world_id": world_id,
        "exists": True,
        "name": world.name,
        "level": world.level,
        "root_world_id": world.root_world_id,
        "root_world_name": root.name if root else None,
        "relation_type": world.relation_type,
        "parent_world_id": world.parent_world_id,
        "ancestors": chain,
        "inherit_scope": resolve_scope(world),
    }


# ---------------------------------------------------------------------------
# 接口：世界树与继承概览
# 作为独立路由注册，且必须早于其他含 /api/worlds/{world_id} 的路由，
# 否则 /api/worlds/tree 会被 {world_id} 抢占。
# ---------------------------------------------------------------------------


def _world_node(world: models.World, user_id: str, db: Session) -> dict:
    return {
        "id": world.id,
        "name": world.name,
        "description": world.description or "",
        "type": world.type,
        "product_scene": world.product_scene,
        "is_official": bool(world.is_official),
        "is_product_workspace": bool(world.is_product_workspace),
        "relation_type": world.relation_type,
        "parent_world_id": world.parent_world_id,
        "root_world_id": world.root_world_id,
        "level": world.level or 0,
        "access_role": world_role(world, user_id, db),
        "children": [],
    }


@router.get("/api/worlds/tree")
def get_worlds_tree(request: Request, db: Session = Depends(get_db)):
    """多级世界树：按 parent_world_id 组装，供前端展示层级与继承来源。"""
    user_id = current_user_id(request)
    query = db.query(models.World).filter(
        models.World.deleted_at.is_(None), models.World.archived_at.is_(None)
    )
    collaborator_worlds = db.query(models.WorldCollaborator.world_id).filter(
        models.WorldCollaborator.user_id == user_id,
        models.WorldCollaborator.status == "accepted",
    )
    query = query.filter(
        (models.World.owner_id == user_id)
        | (models.World.is_official.is_(True))
        | (models.World.id.in_(collaborator_worlds))
    )
    worlds = query.all()
    nodes = {world.id: _world_node(world, user_id, db) for world in worlds}
    roots: list[dict] = []
    for world in worlds:
        node = nodes[world.id]
        parent = nodes.get(world.parent_world_id) if world.parent_world_id else None
        if parent is not None:
            parent["children"].append(node)
        else:
            roots.append(node)
    return {"roots": roots, "total": len(nodes)}


@router.get("/api/worlds/{world_id}/inheritance")
def get_world_inheritance(world_id: str, request: Request, db: Session = Depends(get_db)):
    """世界继承概览：祖先链、根世界、层级与继承范围。"""
    world = db.query(models.World).filter(models.World.id == world_id).first()
    if not world or world.deleted_at is not None:
        raise HTTPException(status_code=404, detail="World not found")
    if not world_readable(world, current_user_id(request), db):
        raise HTTPException(status_code=404, detail="World not found")
    return inheritance_summary(db, world_id)


__all__ = [
    "DEFAULT_SCOPE",
    "ancestor_ids",
    "compute_root_level",
    "ensure_local_override",
    "inheritance_summary",
    "is_ancestor",
    "is_reference_row",
    "native_rows",
    "refresh_hierarchy",
    "resolve_scope",
    "root_of",
    "row_to_dict",
]
