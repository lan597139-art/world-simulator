"""本世界人物管理引用其他世界作品人物。

人物管理可以把「其他世界作品人物」作为只读引用纳入本世界人物列表：引用只保存
来源引用 ID（来源作品人物 / 来源作品 / 来源世界）与展示用名称，不复制人物档案。

- 候选列表：列出所有不属于当前世界、但被某部作品（creative_works.character_ids）
  引用的人物，按来源作品 / 来源世界分组，并排除本世界已有人物与已引用项。
- 引用记录：只增查删，不修改来源人物档案；来源人物被引用时由引用检查保护。
"""

from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

import models
from access import assert_world_access
from common import fail
from database import get_db

router = APIRouter()


def _ref_dict(row: models.WorldCharacterReference) -> dict:
    return {
        "id": row.id,
        "world_id": row.world_id,
        "source_character_id": row.source_character_id,
        "source_work_id": row.source_work_id,
        "source_world_id": row.source_world_id,
        "source_character_name": row.source_character_name,
        "source_work_title": row.source_work_title,
        "created_at": row.created_at,
    }


def _world_name(db: Session, world_id: Optional[str]) -> str:
    if not world_id:
        return ""
    row = db.query(models.World).filter(models.World.id == world_id).first()
    return row.name if row else ""


@router.get("/api/worlds/{world_id}/characters/references")
def list_references(world_id: str, request: Request, db: Session = Depends(get_db)):
    assert_world_access(db, world_id, request)
    rows = (
        db.query(models.WorldCharacterReference)
        .filter(models.WorldCharacterReference.world_id == world_id)
        .order_by(models.WorldCharacterReference.created_at.desc())
        .all()
    )
    return [_ref_dict(row) for row in rows]


@router.get("/api/worlds/{world_id}/characters/reference-candidates")
def list_reference_candidates(world_id: str, request: Request, db: Session = Depends(get_db)):
    """其他世界作品人物候选：按来源作品 / 来源世界分组。"""
    assert_world_access(db, world_id, request)

    works = db.query(models.CreativeWork).all()
    referenced_ids: set[str] = set()
    for work in works:
        for character_id in (work.character_ids or []):
            referenced_ids.add(character_id)

    if not referenced_ids:
        return []

    characters = (
        db.query(models.Character)
        .filter(models.Character.id.in_(referenced_ids), models.Character.archived_at.is_(None))
        .all()
    )
    referenced = {row.id for row in characters}
    # 排除本世界原生人物与本世界已引用人物。
    existing = {
        row.source_character_id
        for row in db.query(models.WorldCharacterReference)
        .filter(models.WorldCharacterReference.world_id == world_id)
        .all()
    }
    current_world_ids = {world_id}

    groups: dict[str, dict] = {}
    for character in characters:
        if character.id in existing:
            continue
        character_world_id = character.world_id
        # 只保留其他世界的人物；自由人物（无世界）与本世界人物不进入候选。
        if not character_world_id or character_world_id in current_world_ids:
            continue
        if character.id not in referenced:
            continue
        work = next(
            (item for item in works if character.id in (item.character_ids or [])),
            None,
        )
        if work is None:
            continue
        group_key = work.id
        group = groups.setdefault(
            group_key,
            {
                "work_id": work.id,
                "work_title": work.title or "未命名作品",
                "world_id": character_world_id,
                "world_name": _world_name(db, character_world_id),
                "characters": [],
            },
        )
        group["characters"].append(
            {
                "character_id": character.id,
                "name": character.name or "未命名人物",
                "world_id": character_world_id,
            }
        )

    # 只保留仍有可引用人物的作品分组。
    return sorted(
        [group for group in groups.values() if group["characters"]],
        key=lambda item: (item["work_title"], item["world_name"]),
    )


@router.post("/api/worlds/{world_id}/characters/references")
def create_reference(world_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    assert_world_access(db, world_id, request, write=True)
    source_character_id = (payload.get("source_character_id") or "").strip()
    if not source_character_id:
        fail(422, "VALIDATION_ERROR", "缺少来源作品人物")
    source_work_id = (payload.get("source_work_id") or "").strip() or None

    character = (
        db.query(models.Character)
        .filter(
            models.Character.id == source_character_id,
            models.Character.archived_at.is_(None),
        )
        .first()
    )
    if not character:
        fail(404, "NOT_FOUND", "来源作品人物不存在")
    character_world_id = character.world_id
    if not character_world_id or character_world_id == world_id:
        fail(422, "VALIDATION_ERROR", "只能引用其他世界的作品人物")

    work = None
    if source_work_id:
        work = db.query(models.CreativeWork).filter(models.CreativeWork.id == source_work_id).first()
    if work is None or source_character_id not in (work.character_ids or []):
        fail(422, "VALIDATION_ERROR", "来源人物未被该作品引用，不是作品人物")

    duplicate = (
        db.query(models.WorldCharacterReference)
        .filter(
            models.WorldCharacterReference.world_id == world_id,
            models.WorldCharacterReference.source_character_id == source_character_id,
        )
        .first()
    )
    if duplicate:
        fail(409, "DUPLICATE_REFERENCE", "该作品人物已被本世界引用")

    row = models.WorldCharacterReference(
        world_id=world_id,
        source_character_id=source_character_id,
        source_work_id=work.id,
        source_world_id=character_world_id,
        source_character_name=character.name or "未命名人物",
        source_work_title=work.title or "未命名作品",
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _ref_dict(row)


@router.delete("/api/worlds/{world_id}/characters/references/{reference_id}")
def delete_reference(world_id: str, reference_id: str, request: Request, db: Session = Depends(get_db)):
    assert_world_access(db, world_id, request, write=True)
    row = (
        db.query(models.WorldCharacterReference)
        .filter(
            models.WorldCharacterReference.id == reference_id,
            models.WorldCharacterReference.world_id == world_id,
        )
        .first()
    )
    if not row:
        fail(404, "NOT_FOUND", "引用记录不存在")
    db.delete(row)
    db.commit()
    return {"status": "ok"}
