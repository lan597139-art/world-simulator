from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from typing import Optional
from sqlalchemy.orm.attributes import flag_modified # ✅ 核心：强制更新 JSON 字段
from sqlalchemy import or_, and_
import models
from database import get_db
from reference_guard import assert_not_referenced
import access
from auth import current_user
from community import _resolve_genre_tag_ids
from spirit_economy import consume_for_creation, refund_for_creation
from world_inheritance import ensure_local_override, is_ancestor, native_rows, row_to_dict

router = APIRouter()

# ✅ 改造：支持按 world_id 过滤
@router.get("/api/characters")
def list_characters(request: Request, world_id: Optional[str] = None,
                    db: Session = Depends(get_db)):
    user_id = access.current_user_id(request)
    query = db.query(models.Character).filter(models.Character.archived_at.is_(None))
    free_owned = and_(
        or_(models.Character.world_id == "", models.Character.world_id.is_(None)),
        models.Character.owner_user_id == user_id,
    )
    if world_id:
        access.assert_world_access(db, world_id, request)
        # 世界人物资源库：仅本世界原生人物（不做祖先合并、无显式引用）。
        rows = native_rows(
            db, models.Character, world_id,
            extra_filter=models.Character.archived_at.is_(None),
        )
        free_rows = db.query(models.Character).filter(free_owned).all()
        seen = {row.id for row in rows}
        for row in free_rows:
            if row.id not in seen:
                rows.append(row)
                try:
                    row.inherited = False
                except Exception:  # pragma: no cover
                    pass
        return [row_to_dict(row) for row in rows]
    else:
        world_ids = access.accessible_world_ids(db, request)
        query = query.filter(or_(models.Character.world_id.in_(world_ids), free_owned))
    return query.order_by(models.Character.created_at.desc()).all()

@router.get("/api/worlds/{world_id}/characters")
def get_characters(world_id: str, request: Request, db: Session = Depends(get_db)):
    access.assert_world_access(db, world_id, request)
    rows = native_rows(
        db, models.Character, world_id,
        extra_filter=models.Character.archived_at.is_(None),
    )
    return [row_to_dict(row) for row in rows]


@router.post("/api/characters")
def create_character(char_data: dict, request: Request, db: Session = Depends(get_db)):
    user_id = access.current_user_id(request)
    idempotency_key = str(char_data.pop("idempotency_key", "") or request.headers.get("idempotency-key") or request.headers.get("x-idempotency-key") or "")
    char_data.pop("owner_user_id", None)
    if "genre_tag_ids" in char_data:
        char_data["genre_tag_ids"] = _resolve_genre_tag_ids(db, char_data["genre_tag_ids"])
    bound_world = str(char_data.get("world_id") or "")
    if bound_world:
        access.assert_world_access(db, bound_world, request, write=True)
    char_data["owner_user_id"] = user_id
    persona_type = str(char_data.get("persona_type") or "npc")
    if persona_type not in {"npc", "self"}:
        raise HTTPException(status_code=422, detail="persona_type 只能是 npc/self")
    char_data["persona_type"] = persona_type
    if persona_type == "self":
        world_id = char_data.get("world_id")
        if not world_id:
            raise HTTPException(status_code=422, detail="自我人物必须归属世界")
        exists = db.query(models.Character).filter(
            models.Character.world_id == world_id,
            models.Character.persona_type == "self",
            models.Character.archived_at.is_(None),
        ).first()
        if exists:
            raise HTTPException(status_code=409, detail="该世界已存在自我人物")
        char_data["owner_user_id"] = user_id
    charge = consume_for_creation(
        db, current_user(request, db), action="oc_create", plant_key="oc_seed",
        idempotency_key=idempotency_key,
    )
    new_char = models.Character(**char_data)
    db.add(new_char)
    db.flush()
    charged = db.query(models.SpiritTransaction).filter(models.SpiritTransaction.id == charge["transaction_id"]).first()
    if charged:
        charged.ref_id = new_char.id
    db.commit()
    db.refresh(new_char)
    return new_char

@router.get("/api/characters/{character_id}")
def get_character(character_id: str, request: Request, db: Session = Depends(get_db)):
    character = db.query(models.Character).filter(models.Character.id == character_id).first()
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    access.assert_entity_access(db, character, request, allow_free=True)
    return character

@router.put("/api/characters/{character_id}")
@router.patch("/api/characters/{character_id}")
def update_character(character_id: str, char_data: dict, request: Request, db: Session = Depends(get_db)):
    character = db.query(models.Character).filter(models.Character.id == character_id).first()
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    char_data.pop("owner_user_id", None)
    # 多级继承（M077）：payload 中的 world_id 表示"在哪个世界工作空间编辑"。
    # 跨世界编辑只允许把祖先世界的继承实体覆盖到目标世界（写时复制），不触碰上级世界。
    target_world_id = str(char_data.pop("world_id", "") or "") or (character.world_id or "")
    if target_world_id and target_world_id != (character.world_id or ""):
        if not character.world_id or not is_ancestor(db, character.world_id, target_world_id):
            raise HTTPException(
                status_code=422,
                detail="只能修改从当前世界继承的人物，不能跨世界修改无关数据",
            )
        access.assert_world_access(db, target_world_id, request, write=True)
        character, _ = ensure_local_override(
            db, models.Character, character, target_world_id,
            owner_user_id=access.current_user_id(request),
        )
    else:
        access.assert_entity_access(db, character, request, write=True, allow_free=True)

    if "persona_type" in char_data:
        persona_type = str(char_data.get("persona_type") or "npc")
        if persona_type not in {"npc", "self"}:
            raise HTTPException(status_code=422, detail="persona_type 只能是 npc/self")
        if persona_type == "self" and character.persona_type != "self":
            exists = db.query(models.Character).filter(
                models.Character.world_id == character.world_id,
                models.Character.persona_type == "self",
                models.Character.id != character.id,
                models.Character.archived_at.is_(None),
            ).first()
            if exists:
                raise HTTPException(status_code=409, detail="该世界已存在自我人物")
            char_data["owner_user_id"] = access.current_user_id(request)

    if "genre_tag_ids" in char_data:
        char_data["genre_tag_ids"] = _resolve_genre_tag_ids(db, char_data["genre_tag_ids"])

    for key, value in char_data.items():
        if hasattr(character, key):
            setattr(character, key, value)

            # ✅ 核心修复：只要修改了这些复杂的 JSON 字段，强制通知 SQLAlchemy 必须更新数据库
            if key in ["life_history", "thought_imprints", "reality_conditions", "defense_mechanisms", "initial_state", "basic_profile", "engines", "genre_tag_ids"]:
                flag_modified(character, key)

    db.commit()
    db.refresh(character)
    return character

@router.delete("/api/characters/{character_id}")
def delete_character(character_id: str, request: Request, db: Session = Depends(get_db)):
    character = db.query(models.Character).filter(models.Character.id == character_id).first()
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    access.assert_entity_access(db, character, request, write=True, allow_free=True)
    # 人物移入全局回收站；目录挂载节点一并快照，恢复时自动重建。
    # 删除返还塑人灵植，恢复创建机会；回收站恢复时会重新消耗。
    from trash_service import trash_entity

    owner = db.query(models.AppUser).filter(models.AppUser.id == (character.owner_user_id or "")).first()
    refunded = owner is not None
    if refunded:
        refund_for_creation(db, owner, action="oc_create", plant_key="oc_seed", ref_id=character.id)
    entry = trash_entity(
        db, models.Character, "character", character, skip_guard=True,
        extras={"refunded": refunded},
    )
    db.commit()
    return {"status": "ok", "trashed": True, "trash_id": entry.id}


# =====================================================================
# 人物运行态 / 成长校准
# =====================================================================
import copy
from uuid import uuid4
from common import record_history, world_now
from migrations.util import utcnow


_ENGINE_KEYS = ("V", "O", "D", "E", "T")


def _runtime_seed(character: models.Character) -> dict:
    engines = copy.deepcopy(character.engines or {})
    if "ovtde" not in engines:
        engines = {"ovtde": engines, "dominance": {"mode": [], "engines": [], "description": ""}}
    return {
        "engines": engines,
        "defense_mechanisms": copy.deepcopy(character.defense_mechanisms or {}),
        "reality_conditions": copy.deepcopy(character.reality_conditions or {}),
        "thought_imprints": copy.deepcopy(character.thought_imprints or {}),
    }


def _dominant_engine(engines: dict) -> str:
    ovtde = engines.get("ovtde", {}) if isinstance(engines, dict) else {}
    best_key = "O"
    best_value = -1.0
    for key in _ENGINE_KEYS:
        item = ovtde.get(key)
        value = item.get("val", 0) if isinstance(item, dict) else item
        try:
            value = float(value)
        except (TypeError, ValueError):
            value = 0
        if value > best_value:
            best_key, best_value = key, value
    return best_key


def _runtime_view(character: models.Character) -> dict:
    seed = _runtime_seed(character)
    runtime = copy.deepcopy(character.runtime_state or {})
    if not runtime:
        runtime = copy.deepcopy(seed)
        runtime.update({"main_color": _dominant_engine(seed["engines"]), "version": 0, "updated_at": None})
    runtime.setdefault("growth_log", [])
    runtime.setdefault("main_color", _dominant_engine(runtime.get("engines", seed["engines"])))
    runtime.setdefault("version", len(runtime.get("growth_log", [])))
    return {"character_id": character.id, "seed": seed, "runtime": runtime}


def _engine_values(engines: dict) -> dict:
    ovtde = engines.get("ovtde", {}) if isinstance(engines, dict) else {}
    result = {}
    for key in _ENGINE_KEYS:
        item = ovtde.get(key)
        value = item.get("val", 0) if isinstance(item, dict) else item
        try:
            result[key] = round(float(value), 1)
        except (TypeError, ValueError):
            result[key] = 0.0
    return result


@router.get("/api/characters/{character_id}/runtime")
def get_character_runtime(character_id: str, request: Request, db: Session = Depends(get_db)):
    character = db.query(models.Character).filter(models.Character.id == character_id).first()
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    access.assert_entity_access(db, character, request, allow_free=True)
    return _runtime_view(character)


@router.put("/api/characters/{character_id}/runtime")
def update_character_runtime(character_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    character = db.query(models.Character).filter(models.Character.id == character_id).first()
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    access.assert_entity_access(db, character, request, write=True, allow_free=True)

    current_view = _runtime_view(character)
    before = copy.deepcopy(current_view["runtime"])
    runtime = copy.deepcopy(before)

    for key in ("engines", "defense_mechanisms", "reality_conditions", "thought_imprints"):
        if key in payload and isinstance(payload[key], dict):
            runtime[key] = payload[key]

    # 生命经历是种子与运行态共享的记录层：在运行态里补记经历时也要落库。
    if "life_history" in payload and isinstance(payload["life_history"], (dict, list)):
        character.life_history = payload["life_history"]
        flag_modified(character, "life_history")

    main_color = str(payload.get("main_color") or "").strip().upper()
    if main_color and main_color not in _ENGINE_KEYS:
        raise HTTPException(status_code=400, detail="主色调必须是 V/O/D/E/T 之一")
    runtime["main_color"] = main_color or _dominant_engine(runtime.get("engines", {}))

    reason = str(payload.get("reason") or "").strip()[:500] or "作者校准当前运行态"
    source_event_ids = payload.get("source_event_ids") or []
    if not isinstance(source_event_ids, list):
        source_event_ids = []
    source_event_ids = [str(item) for item in source_event_ids[:50]]

    changed_modules = []
    labels = {
        "engines": "五引擎",
        "defense_mechanisms": "防御机制",
        "reality_conditions": "现实条件",
        "thought_imprints": "思想钢印",
    }
    for key, label in labels.items():
        if before.get(key) != runtime.get(key):
            changed_modules.append(label)
    if before.get("main_color") != runtime.get("main_color"):
        changed_modules.append("主色调")

    old_values = _engine_values(before.get("engines", {}))
    new_values = _engine_values(runtime.get("engines", {}))
    deltas = {key: round(new_values[key] - old_values[key], 1) for key in _ENGINE_KEYS if new_values[key] != old_values[key]}

    if not changed_modules and not deltas:
        db.commit()
        db.refresh(character)
        return _runtime_view(character)

    entry = {
        "id": uuid4().hex,
        "at": utcnow().isoformat(),
        "reason": reason,
        "source_event_ids": source_event_ids,
        "main_color": runtime["main_color"],
        "changed_modules": changed_modules,
        "engine_deltas": deltas,
        "engine_values": new_values,
    }
    runtime["version"] = int(runtime.get("version") or 0) + 1
    runtime["updated_at"] = entry["at"]
    runtime["growth_log"] = (list(runtime.get("growth_log") or []) + [entry])[-100:]
    character.runtime_state = runtime
    flag_modified(character, "runtime_state")

    if character.world_id:
        occurred_at = world_now(db, character.world_id)
        for key, delta in deltas.items():
            record_history(
                db=db,
                world_id=character.world_id,
                entity_type="character",
                entity_id=character.id,
                field=f"runtime.engines.ovtde.{key}.val",
                old_value=old_values[key],
                new_value=new_values[key],
                reason=f"成长校准：{reason}",
                source="author",
                occurred_at=occurred_at,
            )
        record_history(
            db=db,
            world_id=character.world_id,
            entity_type="character",
            entity_id=character.id,
            field="runtime.main_color",
            old_value=before.get("main_color"),
            new_value=runtime["main_color"],
            reason=f"成长校准：{reason}",
            source="author",
            occurred_at=occurred_at,
        )

    db.commit()
    db.refresh(character)
    result = _runtime_view(character)
    result["entry"] = entry
    return result
