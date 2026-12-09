"""跨实体关系：类型化端点、方向、状态与历史。"""

from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from sqlalchemy.orm import Session

import models
from common import (
    fail,
    get_or_404,
    get_world,
    record_history,
    parse_datetime,
    relationship_history,
    world_now,
    resolve_entity,
    utcnow,
)
from database import get_db
import access
from relationship_types import resolve_type
from world_inheritance import ensure_local_override, is_ancestor, native_rows

router = APIRouter()

RELATION_FIELDS = {
    "relation_type", "description", "is_bidirectional", "status", "strength_level",
    "valid_from", "valid_until",
    "source_quadrant", "source_strength", "source_power", "source_value",
    "target_quadrant", "target_strength", "target_power", "target_value",
}


def _entity_name(db: Session, entity_type: str, entity_id: str):
    """按实体类型解析名称，供关系两端展示（人物 / 组织 / 地点）。"""
    model = {
        "character": models.Character,
        "organization": models.Organization,
        "location": models.Location,
    }.get(entity_type or "")
    if model is None or not entity_id:
        return None
    row = db.query(model).filter(model.id == entity_id).first()
    return getattr(row, "name", None) if row is not None else None


def _rel_dict(rel: models.Relationship, history=None, db: Optional[Session] = None) -> dict:
    return {
        "id": rel.id,
        "world_id": rel.world_id,
        "source_type": rel.source_type or "character",
        "source_id": rel.source_id,
        "target_type": rel.target_type or "character",
        "target_id": rel.target_id,
        "relation_type": rel.relation_type or "",
        "description": rel.description or "",
        "is_bidirectional": bool(rel.is_bidirectional),
        "status": rel.status or "active",
        "strength_level": rel.strength_level,
        "valid_from": rel.valid_from,
        "valid_until": rel.valid_until,
        "source_quadrant": rel.source_quadrant,
        "source_strength": rel.source_strength,
        "source_power": rel.source_power,
        "source_value": rel.source_value,
        "target_quadrant": rel.target_quadrant,
        "target_strength": rel.target_strength,
        "target_power": rel.target_power,
        "target_value": rel.target_value,
        "created_at": rel.created_at,
        "updated_at": rel.updated_at,
        # 关系两端实体名，便于前端直接展示（需传入 db）。
        "source_name": _entity_name(db, rel.source_type, rel.source_id) if db is not None else None,
        "target_name": _entity_name(db, rel.target_type, rel.target_id) if db is not None else None,
        # 多级继承（M077）：是否继承自祖先世界，以及继承来源。
        "inherited": bool(getattr(rel, "inherited", False)),
        "inherited_from_world_id": rel.inherited_from_world_id,
        "override_of_id": rel.override_of_id,
        "history": history or [],
    }


def _serialize_rels(db: Session, rows: list) -> list:
    """序列化关系行（仅本世界原生关系与本地覆盖）。"""
    histories = relationship_history(db, [rel.id for rel in rows])
    return [_rel_dict(rel, histories.get(rel.id, []), db=db) for rel in rows]


def _with_history(db: Session, rows):
    return _serialize_rels(db, rows)


@router.get("/api/relationships")
def list_relationships(
    request: Request,
    world_id: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    relation_type: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    if world_id:
        # 本世界关系资源库：仅原生关系与本地覆盖（不做祖先合并）。
        rows = native_rows(
            db, models.Relationship, world_id,
            order_by=models.Relationship.created_at.desc(),
        )
        if entity_type and entity_id:
            rows = [
                r for r in rows
                if ((r.source_type == entity_type and r.source_id == entity_id)
                    or (r.target_type == entity_type and r.target_id == entity_id))
            ]
        elif entity_id:
            rows = [r for r in rows if r.source_id == entity_id or r.target_id == entity_id]
        if relation_type:
            rows = [r for r in rows if r.relation_type == relation_type]
        if status:
            rows = [r for r in rows if r.status == status]
        return _serialize_rels(db, rows)
    query = db.query(models.Relationship)
    query = query.filter(models.Relationship.world_id.in_(access.accessible_world_ids(db, request)))
    if entity_type and entity_id:
        query = query.filter(
            ((models.Relationship.source_type == entity_type)
             & (models.Relationship.source_id == entity_id))
            | ((models.Relationship.target_type == entity_type)
               & (models.Relationship.target_id == entity_id))
        )
    elif entity_id:
        query = query.filter(
            (models.Relationship.source_id == entity_id)
            | (models.Relationship.target_id == entity_id)
        )
    if relation_type:
        query = query.filter(models.Relationship.relation_type == relation_type)
    if status:
        query = query.filter(models.Relationship.status == status)
    rows = query.order_by(models.Relationship.created_at.desc()).all()
    return _serialize_rels(db, rows)


@router.post("/api/relationships")
def create_relationship(payload: dict, request: Request, db: Session = Depends(get_db)):
    world_id = payload.get("world_id")
    if not world_id:
        fail(422, "VALIDATION_ERROR", "缺少 world_id（必须绑定世界）")
    access.assert_world_access(db, world_id, request, write=True)

    source_type = payload.get("source_type") or "character"
    target_type = payload.get("target_type") or "character"
    source_id = payload.get("source_id")
    target_id = payload.get("target_id")
    if not source_id or not target_id:
        fail(422, "VALIDATION_ERROR", "缺少关系两端")
    if source_id == target_id:
        fail(422, "VALIDATION_ERROR", "关系两端不能是同一对象")

    resolve_entity(db, world_id, source_type, source_id)
    resolve_entity(db, world_id, target_type, target_id)

    relation_type = (payload.get("relation_type") or "").strip()
    if not relation_type:
        fail(422, "VALIDATION_ERROR", "关系类型不能为空")

    duplicate = (
        db.query(models.Relationship)
        .filter(
            models.Relationship.world_id == world_id,
            models.Relationship.source_type == source_type,
            models.Relationship.source_id == source_id,
            models.Relationship.target_type == target_type,
            models.Relationship.target_id == target_id,
            models.Relationship.relation_type == relation_type,
            models.Relationship.status.in_(["active", "strained"]),
        )
        .first()
    )
    if duplicate:
        fail(409, "INVALID_STATE", "相同方向与类型的关系已存在")

    # 关系类型配置：校验端点类型组合，并按定义决定默认方向
    type_def = resolve_type(db, world_id, relation_type, source_type, target_type)
    bidirectional = payload.get("is_bidirectional")
    if bidirectional is None:
        bidirectional = not type_def.is_directional if type_def else False

    rel = models.Relationship(
        world_id=world_id,
        source_type=source_type,
        source_id=source_id,
        target_type=target_type,
        target_id=target_id,
        relation_type=relation_type,
        description=payload.get("description") or "",
        is_bidirectional=bool(bidirectional),
        status=payload.get("status") or "active",
        strength_level=payload.get("strength_level"),
        valid_from=parse_datetime(payload.get("valid_from")) or utcnow(),
        valid_until=parse_datetime(payload.get("valid_until")),
        source_quadrant=payload.get("source_quadrant") or "漠视",
        source_strength=payload.get("source_strength") or "中",
        source_power=payload.get("source_power") or "对等",
        source_value=payload.get("source_value") or "利己",
        target_quadrant=payload.get("target_quadrant"),
        target_strength=payload.get("target_strength"),
        target_power=payload.get("target_power"),
        target_value=payload.get("target_value"),
    )
    db.add(rel)
    db.flush()
    record_history(
        db, world_id, "relationship", rel.id, "status", None, rel.status,
        reason="建立关系",
        occurred_at=parse_datetime(payload.get("occurred_at")) or world_now(db, world_id),
    )
    db.commit()
    db.refresh(rel)
    return _rel_dict(rel, relationship_history(db, [rel.id]).get(rel.id, []), db=db)


def _apply_update(db: Session, rel: models.Relationship, payload: dict):
    happened_at = parse_datetime(payload.get("occurred_at")) or world_now(db, rel.world_id)
    if "relation_type" in payload and payload["relation_type"] != rel.relation_type:
        resolve_type(
            db, rel.world_id, payload["relation_type"],
            rel.source_type or "character", rel.target_type or "character",
        )
    for field in ("status", "relation_type", "is_bidirectional", "strength_level"):
        if field in payload and payload[field] != getattr(rel, field):
            record_history(
                db, rel.world_id, "relationship", rel.id, field,
                getattr(rel, field), payload[field], reason="关系变更",
                occurred_at=happened_at,
            )
    for key in RELATION_FIELDS:
        if key in payload:
            value = payload[key]
            if key in ("valid_from", "valid_until"):
                value = parse_datetime(value)
            setattr(rel, key, value)
    if payload.get("status") == "ended" and not rel.valid_until:
        rel.valid_until = utcnow()
    rel.updated_at = utcnow()


@router.put("/api/relationships/{relation_id}")
@router.patch("/api/relationships/{relation_id}")
def update_relationship(relation_id: str, request: Request, payload: dict = Body(...), db: Session = Depends(get_db)):
    rel = get_or_404(db, models.Relationship, relation_id, "关系")
    if rel.status == "ended" and payload.get("status") == "active":
        fail(409, "INVALID_STATE", "已结束的关系不能直接恢复，请新建关系")
    # 多级继承（M077）：跨世界编辑时把祖先世界的继承关系覆盖到目标世界（写时复制）。
    payload = dict(payload)
    target_world_id = str(payload.pop("world_id", "") or "") or (rel.world_id or "")
    if target_world_id and target_world_id != (rel.world_id or ""):
        if not rel.world_id or not is_ancestor(db, rel.world_id, target_world_id):
            fail(422, "VALIDATION_ERROR", "只能修改从当前世界继承的关系，不能跨世界修改无关数据")
        access.assert_world_access(db, target_world_id, request, write=True)
        rel, _ = ensure_local_override(db, models.Relationship, rel, target_world_id)
    _apply_update(db, rel, payload)
    db.commit()
    db.refresh(rel)
    return _rel_dict(rel, relationship_history(db, [rel.id]).get(rel.id, []), db=db)


@router.delete("/api/relationships/{relation_id}")
def delete_relationship(relation_id: str, db: Session = Depends(get_db)):
    rel = get_or_404(db, models.Relationship, relation_id, "关系")
    if rel.status != "ended":
        record_history(
            db, rel.world_id, "relationship", rel.id, "status", rel.status, "ended",
            reason="删除关系（软删除）",
            occurred_at=world_now(db, rel.world_id),
        )
        rel.status = "ended"
        rel.valid_until = utcnow()
        rel.updated_at = utcnow()
        db.commit()
    return {"status": "ok", "soft_deleted": True}


@router.get("/api/relationships/{relation_id}/history")
def get_relationship_history(relation_id: str, db: Session = Depends(get_db)):
    rel = get_or_404(db, models.Relationship, relation_id, "关系")
    return relationship_history(db, [rel.id]).get(rel.id, [])


@router.get("/api/worlds/{world_id}/relationships")
def list_world_relationships(world_id: str, db: Session = Depends(get_db)):
    """本世界关系资源库：仅原生关系与本地覆盖（不做祖先合并）。"""
    get_world(db, world_id)
    rows = native_rows(
        db, models.Relationship, world_id,
        order_by=models.Relationship.created_at.desc(),
    )
    return _serialize_rels(db, rows)

