"""创作中心统一作品：四个场景共享的作品元数据与引用关系。

作品只保存元数据、封面和引用，不复制世界/人物/章节内容；打开作品后仍进入
对应产品工作台创作。这样游戏、文学、虚拟角色、日记与传记不会产生四套作品库。
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import or_
from sqlalchemy.orm import Session

import access
import models
from auth import current_user
from database import get_db

router = APIRouter(tags=["creative-works"])

SCENES = {"game", "literature", "comic", "companion", "diary"}
STATUSES = {"draft", "in_progress", "completed", "archived"}
# 作品管理分组（M068）：与按场景的 category 是两个维度，不可混淆。
WORK_GROUPS = {"main", "side", "fanfic", "biography"}

# 作品类型与世界层级的唯一映射（新架构规则）：
# 主世界（level 0）只允许主作品 / 副作品 / 人物传记；
# 子世界（level >= 1）只允许同人文 / 副作品 / 人物传记。
MAIN_WORLD_WORK_GROUPS = {"main", "side", "biography"}
SUB_WORLD_WORK_GROUPS = {"fanfic", "side", "biography"}

SCENE_CATEGORIES = {
    "game": ["世界观", "角色扮演", "剧情互动", "模拟经营", "其他"],
    "literature": ["长篇小说", "短篇小说", "系列作品", "同人创作", "其他"],
    "comic": ["长篇漫画", "短篇漫画", "条漫", "分镜稿", "其他"],
    "companion": ["AI 角色", "陪伴角色", "群像角色", "其他"],
    "diary": ["日记", "人物传记", "回忆录", "人生记录", "其他"],
}

MAX_TITLE = 160
MAX_CATEGORY = 60
MAX_COVER = 1200
MAX_LINKS = 200
MAX_TAGS = 20
MAX_TAG_LEN = 24


def _normalize_tags(raw) -> list[str]:
    """内容标签规范化：去空白、去重、限量；允许自由自定义，不强制枚举。"""
    if not isinstance(raw, list):
        return []
    result: list[str] = []
    seen: set[str] = set()
    for item in raw:
        tag = str(item or "").strip().lstrip("#").strip()
        if not tag or len(tag) > MAX_TAG_LEN or tag in seen:
            continue
        seen.add(tag)
        result.append(tag)
        if len(result) >= MAX_TAGS:
            break
    return result


def _now() -> datetime:
    return datetime.utcnow()


def _iso(value: datetime | None) -> str | None:
    if not value:
        return None
    text = value.isoformat()
    return text if value.tzinfo else f"{text}+00:00"


def _text(value, limit: int) -> str:
    return str(value or "").strip()[:limit]


def _ids(value) -> list[str]:
    if not isinstance(value, list):
        return []
    result: list[str] = []
    for item in value:
        key = str(item or "").strip()
        if key and key not in result:
            result.append(key)
        if len(result) >= MAX_LINKS:
            break
    return result


def _row(row: models.CreativeWork) -> dict:
    return {
        "id": row.id,
        "owner_user_id": row.owner_user_id,
        "scene": row.scene,
        "title": row.title,
        "summary": row.summary or "",
        "category": row.category or "",
        "work_group": row.work_group or "main",
        "tags": list(row.tags or []),
        "status": row.status or "draft",
        "cover_url": row.cover_url or "",
        "world_ids": row.world_ids or [],
        "character_ids": row.character_ids or [],
        "settings": row.settings or {},
        "created_at": _iso(row.created_at),
        "updated_at": _iso(row.updated_at),
    }


def _me(request: Request, db: Session) -> models.AppUser:
    return current_user(request, db)


def _get_work(db: Session, user: models.AppUser, work_id: str) -> models.CreativeWork:
    row = db.query(models.CreativeWork).filter(
        models.CreativeWork.id == work_id,
        models.CreativeWork.owner_user_id == user.id,
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="作品不存在")
    return row


def _validate_scene(scene: str) -> str:
    if scene not in SCENES:
        raise HTTPException(status_code=422, detail="创作场景非法")
    return scene


def _validate_status(status: str) -> str:
    if status not in STATUSES:
        raise HTTPException(status_code=422, detail="作品状态非法")
    return status


def _validate_category(scene: str, category: str) -> str:
    allowed = SCENE_CATEGORIES[scene]
    if category and category not in allowed:
        raise HTTPException(status_code=422, detail="作品分类不属于当前创作场景")
    return category or allowed[-1]


def _validate_work_group(work_group: str) -> str:
    if work_group not in WORK_GROUPS:
        raise HTTPException(status_code=422, detail="作品分组非法")
    return work_group


def _world_level(db: Session, world_id: str) -> int:
    world = db.query(models.World).filter(models.World.id == world_id).first()
    if not world:
        raise HTTPException(status_code=404, detail="作品关联的世界不存在")
    return int(world.level or 0)


def _validate_work_group_for_worlds(db: Session, world_ids: list[str], work_group: str, *, enforce_single: bool) -> None:
    """按新架构校验作品类型与所属世界的层级关系，并确保作品只归属一个世界。

    - 未关联世界的作品不限制类型（由「我的作品」全局列表管理）。
    - 新创建或显式变更世界关联时，作品必须只归属一个世界；
      类型必须符合该世界层级：主世界不含同人文，子世界不含主作品。
    - 编辑历史作品且未变更世界关联时，沿用其既有归属，只校验该归属下的类型。
    """
    if not world_ids:
        return
    if enforce_single and len(world_ids) > 1:
        raise HTTPException(status_code=422, detail="每部作品只能归属于一个世界")
    if len(world_ids) != 1:
        return
    level = _world_level(db, world_ids[0])
    allowed = MAIN_WORLD_WORK_GROUPS if level == 0 else SUB_WORLD_WORK_GROUPS
    if work_group not in allowed:
        detail = "主世界只能创建主作品、副作品、人物传记" if level == 0 else "子世界只能创建同人文、副作品、人物传记"
        raise HTTPException(status_code=422, detail=detail)


# 作品作用域关联的实体模型：字段名 -> (模型, 缺失提示)。
# 只保留 character_ids，只校验引用实体存在且所属世界可访问。
_LINK_MODELS: tuple[tuple[str, type, str], ...] = (
    ("character_ids", models.Character, "部分关联人物不存在"),
)


def _validate_link_ids(
    db: Session,
    request: Request,
    model: type,
    ids: list[str],
    missing_message: str,
    world_ids: Optional[list[str]] = None,
) -> None:
    if not ids:
        return
    rows = db.query(model).filter(model.id.in_(ids)).all()
    found = {row.id for row in rows}
    missing = [item for item in ids if item not in found]
    if missing:
        raise HTTPException(status_code=422, detail=missing_message)
    world_ids_for_items = {row.world_id for row in rows if row.world_id}
    if world_ids:
        # 作品只引用所属世界内的资源（原生或显式引用记录），不跨世界直连祖先资源。
        outside = [world_id for world_id in world_ids_for_items if world_id not in set(world_ids)]
        if outside:
            raise HTTPException(status_code=422, detail="作品只能引用所属世界内的资源")
    for world_id in world_ids_for_items:
        access.assert_world_access(db, world_id, request, write=False)


def _validate_links(db: Session, request: Request, row: models.CreativeWork) -> None:
    world_ids = list(row.world_ids or [])
    for world_id in world_ids:
        access.assert_world_access(db, world_id, request, write=False)
    for field, model, missing_message in _LINK_MODELS:
        _validate_link_ids(db, request, model, getattr(row, field) or [], missing_message, world_ids)


def _apply_payload(
    db: Session,
    request: Request,
    row: models.CreativeWork,
    payload: dict,
    *,
    creating: bool,
) -> None:
    if creating or "scene" in payload:
        scene = _validate_scene(str(payload.get("scene") or row.scene))
        if not creating and scene != row.scene:
            raise HTTPException(status_code=422, detail="作品创建后不能切换创作场景")
        row.scene = scene
    else:
        scene = row.scene

    if creating or "title" in payload:
        title = _text(payload.get("title"), MAX_TITLE)
        if not title:
            raise HTTPException(status_code=422, detail="作品名称不能为空")
        row.title = title
    if "summary" in payload or creating:
        row.summary = _text(payload.get("summary"), 20000)
    if "category" in payload or creating:
        row.category = _validate_category(scene, _text(payload.get("category"), MAX_CATEGORY))
    # 作品归属世界：新架构要求每部作品只归属于一个明确的世界。
    if "world_ids" in payload or creating:
        world_ids = _ids(payload.get("world_ids"))
    else:
        world_ids = list(row.world_ids or [])
    if "work_group" in payload or creating:
        raw_group = payload.get("work_group")
        if not raw_group and world_ids:
            # 未指定类型时按所属世界层级给默认值，避免子世界误默认为主作品。
            raw_group = "main" if _world_level(db, world_ids[0]) == 0 else "fanfic"
        row.work_group = _validate_work_group(str(raw_group or "main"))
    row.world_ids = world_ids
    world_changed = creating or "world_ids" in payload
    if world_changed or "work_group" in payload:
        _validate_work_group_for_worlds(db, world_ids, row.work_group, enforce_single=world_changed)
    if "tags" in payload or creating:
        row.tags = _normalize_tags(payload.get("tags"))
    if "status" in payload or creating:
        row.status = _validate_status(str(payload.get("status") or "draft"))
    if "cover_url" in payload:
        row.cover_url = _text(payload.get("cover_url"), MAX_COVER)
    if "character_ids" in payload or creating:
        row.character_ids = _ids(payload.get("character_ids"))
    if "settings" in payload:
        settings = payload.get("settings")
        row.settings = settings if isinstance(settings, dict) else {}
    _validate_links(db, request, row)


@router.get("/api/creative-works/summary")
def work_summary(request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    rows = db.query(models.CreativeWork).filter(models.CreativeWork.owner_user_id == user.id).all()
    by_scene = {scene: 0 for scene in SCENES}
    by_status = {status: 0 for status in STATUSES}
    for row in rows:
        if row.scene in by_scene:
            by_scene[row.scene] += 1
        if row.status in by_status:
            by_status[row.status] += 1
    return {"total": len(rows), "by_scene": by_scene, "by_status": by_status}


@router.get("/api/creative-works")
def list_works(
    request: Request,
    scene: Optional[str] = None,
    status: Optional[str] = None,
    work_group: Optional[str] = None,
    world_id: Optional[str] = None,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
):
    user = _me(request, db)
    query = db.query(models.CreativeWork).filter(models.CreativeWork.owner_user_id == user.id)
    if scene:
        query = query.filter(models.CreativeWork.scene == _validate_scene(scene))
    if status:
        query = query.filter(models.CreativeWork.status == _validate_status(status))
    if work_group:
        query = query.filter(models.CreativeWork.work_group == _validate_work_group(work_group))
    if q:
        needle = f"%{q.strip()[:80]}%"
        query = query.filter(or_(
            models.CreativeWork.title.ilike(needle),
            models.CreativeWork.summary.ilike(needle),
            models.CreativeWork.category.ilike(needle),
        ))
    rows = query.order_by(models.CreativeWork.updated_at.desc(), models.CreativeWork.created_at.desc()).all()
    if world_id:
        rows = [row for row in rows if world_id in (row.world_ids or [])]
    return [_row(row) for row in rows]


@router.post("/api/creative-works")
def create_work(payload: dict, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    row = models.CreativeWork(owner_user_id=user.id, scene="game", title="", status="draft")
    try:
        _apply_payload(db, request, row, payload, creating=True)
    except HTTPException:
        raise
    db.add(row)
    db.commit()
    db.refresh(row)
    return _row(row)


@router.get("/api/creative-works/{work_id}")
def get_work(work_id: str, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    return _row(_get_work(db, user, work_id))


@router.patch("/api/creative-works/{work_id}")
def update_work(work_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    row = _get_work(db, user, work_id)
    _apply_payload(db, request, row, payload, creating=False)
    row.updated_at = _now()
    db.commit()
    db.refresh(row)
    return _row(row)


def _delete_work_structure_nodes(db: Session, work_id: str) -> None:
    """递归删除作品独立维护的世界结构目录树（先子后父）。

    全新库由 world_nodes.work_id 的 ON DELETE CASCADE 完成级联；存量库的
    work_id 列由 ALTER TABLE 追加、不带外键，这里统一显式清理，保证行为一致。
    """

    def remove(node_ids: list[str]) -> None:
        for node in (
            db.query(models.WorldNode)
            .filter(models.WorldNode.work_id == work_id, models.WorldNode.id.in_(node_ids))
            .all()
        ):
            children = db.query(models.WorldNode).filter(models.WorldNode.parent_id == node.id).all()
            if children:
                remove([child.id for child in children])
            db.delete(node)

    roots = (
        db.query(models.WorldNode)
        .filter(models.WorldNode.work_id == work_id, models.WorldNode.parent_id.is_(None))
        .all()
    )
    remove([node.id for node in roots])


@router.delete("/api/creative-works/{work_id}")
def delete_work(work_id: str, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    row = _get_work(db, user, work_id)
    _delete_work_structure_nodes(db, work_id)
    db.delete(row)
    db.commit()
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# 作品书结构（章节）与写作互通
# ---------------------------------------------------------------------------

CHAPTER_SOURCES = {"manual", "writing"}
CHAPTER_STATUSES = {"draft", "in_progress", "completed", "archived"}


def _chapter_or_404(db: Session, work: models.CreativeWork, chapter_id: str) -> models.WorkChapter:
    row = db.query(models.WorkChapter).filter(
        models.WorkChapter.id == chapter_id,
        models.WorkChapter.work_id == work.id,
        models.WorkChapter.owner_user_id == work.owner_user_id,
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="章节不存在")
    return row


def _chapter_json(db: Session, row: models.WorkChapter) -> dict:
    story = None
    if row.story_id:
        story = db.query(models.Story).filter(models.Story.id == row.story_id).first()
    return {
        "id": row.id,
        "work_id": row.work_id,
        "title": row.title,
        "summary": row.summary or "",
        "order_index": int(row.order_index or 0),
        "story_id": row.story_id,
        "source": row.source or "manual",
        "status": row.status or "draft",
        "word_count": int(row.word_count or 0),
        "story_title": story.title if story else None,
        "story_world_id": story.world_id if story else None,
        "created_at": _iso(row.created_at),
        "updated_at": _iso(row.updated_at),
    }


def _validate_story(db: Session, request: Request, user: models.AppUser, story_id: str) -> models.Story:
    story = db.query(models.Story).filter(models.Story.id == story_id).first()
    if not story or story.owner_user_id != user.id or story.archived_at is not None:
        raise HTTPException(status_code=404, detail="写作章节不存在")
    if story.world_id:
        access.assert_world_access(db, story.world_id, request, write=False)
    return story


def _next_order(db: Session, work_id: str) -> int:
    value = (
        db.query(models.WorkChapter.order_index)
        .filter(models.WorkChapter.work_id == work_id)
        .order_by(models.WorkChapter.order_index.desc())
        .first()
    )
    return (int(value[0]) + 1) if value else 0


@router.get("/api/creative-works/{work_id}/chapters")
def list_work_chapters(work_id: str, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    work = _get_work(db, user, work_id)
    rows = (
        db.query(models.WorkChapter)
        .filter(models.WorkChapter.work_id == work.id)
        .order_by(models.WorkChapter.order_index.asc(), models.WorkChapter.created_at.asc())
        .all()
    )
    return [_chapter_json(db, row) for row in rows]


@router.post("/api/creative-works/{work_id}/chapters")
def create_work_chapter(work_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    work = _get_work(db, user, work_id)
    title = _text(payload.get("title"), 160) or "未命名章节"
    story_id = str(payload.get("story_id") or "").strip() or None
    source = str(payload.get("source") or "").strip() or None
    if story_id:
        story = _validate_story(db, request, user, story_id)
        source = source if source in CHAPTER_SOURCES else "writing"
        word_count = int(story.word_count or 0)
        if not title or title == "未命名章节":
            title = story.title
    else:
        if source not in CHAPTER_SOURCES:
            source = "manual"
        word_count = max(0, int(payload.get("word_count") or 0))
    status = str(payload.get("status") or "").strip()
    if status not in CHAPTER_STATUSES:
        status = "draft"
    row = models.WorkChapter(
        work_id=work.id,
        owner_user_id=user.id,
        title=title,
        summary=_text(payload.get("summary"), 20000),
        order_index=max(0, int(payload.get("order_index") if payload.get("order_index") is not None else _next_order(db, work.id))),
        story_id=story_id,
        source=source,
        status=status,
        word_count=word_count,
    )
    db.add(row)
    work.updated_at = _now()
    db.commit()
    db.refresh(row)
    return _chapter_json(db, row)


@router.patch("/api/creative-works/{work_id}/chapters/{chapter_id}")
def update_work_chapter(
    work_id: str, chapter_id: str, payload: dict, request: Request, db: Session = Depends(get_db)
):
    user = _me(request, db)
    work = _get_work(db, user, work_id)
    row = _chapter_or_404(db, work, chapter_id)
    if "title" in payload:
        row.title = _text(payload.get("title"), 160) or row.title
    if "summary" in payload:
        row.summary = _text(payload.get("summary"), 20000)
    if "status" in payload and str(payload.get("status")) in CHAPTER_STATUSES:
        row.status = str(payload["status"])
    if "order_index" in payload and payload.get("order_index") is not None:
        row.order_index = max(0, int(payload["order_index"]))
    if "story_id" in payload:
        story_id = str(payload.get("story_id") or "").strip() or None
        if story_id:
            story = _validate_story(db, request, user, story_id)
            row.story_id = story.id
            row.source = "writing"
            row.word_count = int(story.word_count or 0)
            if not row.title or row.title == "未命名章节":
                row.title = story.title
        else:
            row.story_id = None
            row.source = "manual"
            row.word_count = 0
    row.updated_at = _now()
    work.updated_at = _now()
    db.commit()
    db.refresh(row)
    return _chapter_json(db, row)


@router.delete("/api/creative-works/{work_id}/chapters/{chapter_id}")
def delete_work_chapter(work_id: str, chapter_id: str, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    work = _get_work(db, user, work_id)
    row = _chapter_or_404(db, work, chapter_id)
    db.delete(row)
    work.updated_at = _now()
    db.commit()
    return {"status": "ok"}


@router.post("/api/creative-works/{work_id}/chapters/reorder")
def reorder_work_chapters(work_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    work = _get_work(db, user, work_id)
    ids = payload.get("chapter_ids") or []
    rows = {
        row.id: row
        for row in db.query(models.WorkChapter).filter(models.WorkChapter.work_id == work.id).all()
    }
    for index, chapter_id in enumerate(ids):
        row = rows.get(chapter_id)
        if row:
            row.order_index = index
            row.updated_at = _now()
    work.updated_at = _now()
    db.commit()
    return {"status": "ok", "count": len(ids)}


@router.post("/api/creative-works/{work_id}/chapters/from-story")
def add_story_as_chapter(work_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    """把写作章节加入作品（书）的目录。

    写作产出的章节可以选择进入作品：校验章节归属与世界访问权限后，
    在作品目录末尾新增一条关联章节，并记录写作字数。
    """
    user = _me(request, db)
    work = _get_work(db, user, work_id)
    story_id = str(payload.get("story_id") or "").strip()
    if not story_id:
        raise HTTPException(status_code=422, detail="请选择写作章节")
    story = _validate_story(db, request, user, story_id)
    chapter = models.WorkChapter(
        work_id=work.id,
        owner_user_id=user.id,
        title=_text(payload.get("title"), 160) or story.title,
        summary=_text(payload.get("summary"), 20000),
        order_index=_next_order(db, work.id),
        story_id=story.id,
        source="writing",
        status=str(payload.get("status") or "draft") if str(payload.get("status") or "") in CHAPTER_STATUSES else "draft",
        word_count=int(story.word_count or 0),
    )
    db.add(chapter)
    work.updated_at = _now()
    db.commit()
    db.refresh(chapter)
    return _chapter_json(db, chapter)


# ---------------------------------------------------------------------------
# 世界当前工作作品（M069）
# ---------------------------------------------------------------------------

def _current_work_row(db: Session, user: models.AppUser, world_id: str):
    return db.query(models.WorldCurrentWork).filter(
        models.WorldCurrentWork.owner_user_id == user.id,
        models.WorldCurrentWork.world_id == world_id,
    ).first()


def _load_current_work(db: Session, user: models.AppUser, world_id: str):
    """读取当前工作作品；不存在或作品已不属该世界时返回 None。"""
    row = _current_work_row(db, user, world_id)
    if not row:
        return None
    work = db.query(models.CreativeWork).filter(
        models.CreativeWork.id == row.work_id,
        models.CreativeWork.owner_user_id == user.id,
    ).first()
    if not work or world_id not in (work.world_ids or []):
        return None
    return _row(work)


@router.get("/api/creative-works/current/by-world/{world_id}")
def get_current_work_for_world(world_id: str, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    access.assert_world_access(db, world_id, request, write=False)
    work = _load_current_work(db, user, world_id)
    return {"work_id": (work or {}).get("id"), "work": work}


@router.post("/api/creative-works/current/by-world/{world_id}")
def set_current_work_for_world(
    world_id: str, payload: dict, request: Request, db: Session = Depends(get_db),
):
    """把某个作品设为当前世界的当前工作作品（切换/选择作品）。"""
    user = _me(request, db)
    access.assert_world_access(db, world_id, request, write=False)
    work_id = str(payload.get("work_id") or "").strip()
    if not work_id:
        raise HTTPException(status_code=422, detail="请选择作品")
    work = _get_work(db, user, work_id)
    if world_id not in (work.world_ids or []):
        raise HTTPException(status_code=422, detail="该作品不属于当前世界")
    row = _current_work_row(db, user, world_id)
    if row is None:
        row = models.WorldCurrentWork(owner_user_id=user.id, world_id=world_id, work_id=work.id)
        db.add(row)
    else:
        row.work_id = work.id
    row.updated_at = _now()
    db.commit()
    return {"status": "ok", "work_id": work.id, "work": _row(work)}


@router.delete("/api/creative-works/current/by-world/{world_id}")
def clear_current_work_for_world(world_id: str, request: Request, db: Session = Depends(get_db)):
    user = _me(request, db)
    access.assert_world_access(db, world_id, request, write=False)
    row = _current_work_row(db, user, world_id)
    if row:
        db.delete(row)
        db.commit()
    return {"status": "ok"}
