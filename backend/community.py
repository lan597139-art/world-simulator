"""Phase N1-M5/M6：社区公开作品、不可变版本、评论与收藏。

公开读取不要求登录；作者接口按当前用户。公开 DTO 不暴露 owner_user_id、
私人条目 ID 或 source_refs。撤回只影响公开状态，不回写私人原稿。
"""

from __future__ import annotations

import hashlib
import json
import re
import secrets
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from feature_flags import require
from sqlalchemy import func
from sqlalchemy.orm import Session

import access
import models
from auth import _bearer, current_user, user_from_token
from database import get_db
from community_social import _notify
from spirit_economy import _ensure_account, _get_target, _move_fruit, _positive_int
from user_analytics import creator_level_info

router = APIRouter(tags=["community"], dependencies=[require("community_publications")])

WORK_TYPES = {"diary_essay", "biography", "biography_serial", "story"}


def _fail(code: int, message: str):
    raise HTTPException(status_code=code, detail=message)


def _iso(value):
    if not value:
        return None
    text = value.isoformat()
    return text if value.tzinfo else f"{text}+00:00"


_TAG_RE = re.compile(r"#([\w\u4e00-\u9fff][\w\u4e00-\u9fff_-]{0,23})")
MAX_TAGS = 8
MAX_TAG_LEN = 24


def _clip(value, limit: int) -> str:
    return str(value or "").strip()[:limit]


def _snapshot_text(snapshot) -> str:
    """把公开快照里的正文文本拼起来，用于提取 #keyword 标签。"""
    if not isinstance(snapshot, dict):
        return ""
    parts: list[str] = []
    for item in snapshot.get("items") or []:
        if isinstance(item, dict):
            parts.append(str(item.get("content") or ""))
            parts.append(str(item.get("title") or ""))
    return "\n".join(parts)


def _clean_tag(raw: str) -> str:
    return str(raw or "").strip().lstrip("#").strip()


def _normalize_tags(*sources: str) -> list[str]:
    """合并多段文本中的 #keyword 与显式标签，去重、限量。

    每个来源既做 #keyword 正则提取，也允许「单个无空格词」直接作为显式标签，
    因此前端传入的 ``手动`` 与正文里的 ``#手动`` 都能保留。
    """
    found: list[str] = []
    seen: set[str] = set()

    def _add(raw: str) -> bool:
        tag = _clean_tag(raw)
        if not tag or len(tag) > MAX_TAG_LEN or tag in seen:
            return False
        seen.add(tag)
        found.append(tag)
        return len(found) >= MAX_TAGS

    for source in sources:
        if not source:
            continue
        for raw in _TAG_RE.findall(source):
            if _add(raw) or len(found) >= MAX_TAGS:
                return found
        # 显式标签（无空格、且本身不是整句）直接采用。
        if not any(char.isspace() for char in source) and len(source) <= MAX_TAG_LEN:
            if _add(source):
                return found
    return found


def _hash(value) -> str:
    raw = json.dumps(value, ensure_ascii=False, sort_keys=True, default=str)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _author_name(user: models.AppUser) -> str:
    return (user.display_name or user.username or "创作者")[:80]


def _publication(db: Session, owner: str, publication_id: str) -> models.CommunityPublication:
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.id == publication_id,
        models.CommunityPublication.owner_user_id == owner,
    ).first()
    if not row:
        _fail(404, "公开作品不存在")
    return row


def _version(db: Session, row: models.CommunityPublication) -> models.CommunityPublicationVersion | None:
    if not row.current_version_id:
        return None
    return db.query(models.CommunityPublicationVersion).filter(
        models.CommunityPublicationVersion.id == row.current_version_id
    ).first()


def _author_row(db: Session, row: models.CommunityPublication) -> dict:
    current = _version(db, row)
    return {
        "id": row.id,
        "owner_user_id": row.owner_user_id,
        "public_id": row.public_id,
        "work_type": row.work_type,
        "title": row.title,
        "summary": row.summary or "",
        "anonymous": bool(row.anonymous),
        "author_display": row.author_display or "",
        "status": row.status,
        "current_version_id": row.current_version_id,
        "current_version": _version_row(current) if current else None,
        "published_at": _iso(row.published_at),
        "withdrawn_at": _iso(row.withdrawn_at),
        "view_count": row.view_count or 0,
        "click_count": row.click_count or 0,
        "public_visible": bool(row.public_visible),
        "world_id": row.world_id or None,
        "tags": list(row.tags or []),
        "genre_tags": _genre_tags(db, row.genre_tag_ids),
        "created_at": _iso(row.created_at),
        "updated_at": _iso(row.updated_at),
    }


def _version_row(row: models.CommunityPublicationVersion) -> dict:
    return {
        "id": row.id,
        "version_no": row.version_no,
        "title": row.title,
        "summary": row.summary or "",
        "content_snapshot": row.content_snapshot or {},
        "source_refs": row.source_refs or [],
        "content_hash": row.content_hash or "",
        "change_summary": row.change_summary or "",
        "status": row.status,
        "published_at": _iso(row.published_at),
    }


def _optional_viewer_id(request: Request, db: Session) -> str | None:
    """公开读取场景（鉴权中间件被跳过）：自行解析 Bearer，已登录返回用户 id。

    未登录或令牌失效返回 None，不抛错，保证公开浏览匿名可用。
    """
    user = user_from_token(db, _bearer(request))
    return user.id if user else None


def _author_creator_levels(db: Session, rows) -> dict:
    """批量计算作者的创作等级（作品数 * 10 + 阅读量），供探索卡片展示真实等级。"""
    owner_ids = sorted({row.owner_user_id for row in rows if row.owner_user_id})
    if not owner_ids:
        return {}
    stats = (
        db.query(
            models.CommunityPublication.owner_user_id,
            func.count(models.CommunityPublication.id),
            func.coalesce(func.sum(models.CommunityPublication.view_count), 0),
        )
        .filter(
            models.CommunityPublication.owner_user_id.in_(owner_ids),
            models.CommunityPublication.status == "published",
        )
        .group_by(models.CommunityPublication.owner_user_id)
        .all()
    )
    return {uid: creator_level_info(int(count), int(reads)) for uid, count, reads in stats}


def _public_row(db: Session, row: models.CommunityPublication, viewer_id: str | None = None, author_levels: dict | None = None) -> dict:
    current = _version(db, row)
    comments = db.query(models.CommunityComment).filter(
        models.CommunityComment.publication_id == row.id,
        models.CommunityComment.status == "visible",
    ).count()
    favorites = db.query(models.CommunityFavorite).filter(
        models.CommunityFavorite.publication_id == row.id
    ).count()
    likes = db.query(models.CommunityLike).filter(
        models.CommunityLike.publication_id == row.id
    ).count()
    # 推荐与免费打赏次数：统一互动记录（UserCheer），按 work + public_id 聚合。
    public_key = row.public_id
    recommends = db.query(models.UserCheer).filter(
        models.UserCheer.target_type == "work",
        models.UserCheer.target_id == public_key,
        models.UserCheer.kind == "recommend",
    ).count()
    free_tips = db.query(models.UserCheer).filter(
        models.UserCheer.target_type == "work",
        models.UserCheer.target_id == public_key,
        models.UserCheer.kind == "tip",
    ).count()
    # 实际打赏灵果：付费打赏走灵果流水，ref_type=community_work、ref_id=public_id。
    tip_fruit = db.query(
        func.coalesce(func.sum(models.SpiritTransaction.fruit_amount), 0)
    ).filter(
        models.SpiritTransaction.kind == "tip",
        models.SpiritTransaction.ref_type == "community_work",
        models.SpiritTransaction.ref_id == public_key,
        models.SpiritTransaction.fruit_amount > 0,
    ).scalar() or 0
    # 普通阅读只展示作者允许公开的内容；未公开时不下发快照。
    public_snapshot = (current.content_snapshot if current and row.public_visible else {})
    return {
        "public_id": row.public_id,
        "work_type": row.work_type,
        "title": row.title,
        "summary": row.summary or "",
        "author_display": row.author_display or ("匿名用户" if row.anonymous else "创作者"),
        # 作者创作等级（真实数据驱动），供探索卡片「创作者 · 姓名 · 等级」展示。
        "author_level": (author_levels or {}).get(row.owner_user_id),
        "anonymous": bool(row.anonymous),
        "cover": row.cover or "",
        "published_at": _iso(row.published_at),
        "updated_at": _iso(row.updated_at),
        "view_count": row.view_count or 0,
        "click_count": row.click_count or 0,
        "comment_count": comments,
        "favorite_count": favorites,
        "like_count": likes,
        "recommend_count": recommends,
        "free_tip_count": free_tips,
        "tip_fruit_total": int(tip_fruit),
        # 繁荣度：互动与阅读的加权综合，用于排行榜与热度排序。
        "prosperity": int(
            (row.view_count or 0) + (likes + favorites) * 3 + comments * 5 + recommends * 4 + free_tips * 8
        ),
        "public_visible": bool(row.public_visible),
        "world_id": row.world_id or None,
        "tags": list(row.tags or []),
        "genre_tags": _genre_tags(db, row.genre_tag_ids),
        "content": {
            "version_id": current.id if current else None,
            "version_no": current.version_no if current else None,
            "snapshot": public_snapshot,
            "content_hash": current.content_hash if current else "",
        },
        # 仅对已登录视图者暴露作者用户 id，用于作品打赏定向；匿名浏览不下发。
        "author_user_id": row.owner_user_id if viewer_id else None,
        "liked_by_me": bool(viewer_id and db.query(models.CommunityLike).filter(
            models.CommunityLike.publication_id == row.id,
            models.CommunityLike.owner_user_id == viewer_id,
        ).first()),
        "favorited_by_me": bool(viewer_id and db.query(models.CommunityFavorite).filter(
            models.CommunityFavorite.publication_id == row.id,
            models.CommunityFavorite.owner_user_id == viewer_id,
        ).first()),
        # 独立推荐（与一键四连的推荐同源，均记录为 UserCheer.kind == "recommend"）。
        "recommended_by_me": bool(viewer_id and db.query(models.UserCheer).filter(
            models.UserCheer.user_id == viewer_id,
            models.UserCheer.target_type == "work",
            models.UserCheer.target_id == row.public_id,
            models.UserCheer.kind == "recommend",
        ).first()),
    }


def _genre_tags(db: Session, genre_ids) -> list[dict]:
    """把作品/世界/OC 的 genre_tag_ids 解析为带分类名的标签列表。"""
    ids = [str(item) for item in (genre_ids or []) if item]
    if not ids:
        return []
    rows = db.query(models.GenreTag).filter(models.GenreTag.id.in_(ids)).all()
    categories = {
        cat.id: cat for cat in db.query(models.GenreCategory).filter(
            models.GenreCategory.id.in_({row.category_id for row in rows})
        ).all()
    }
    result = []
    for row in rows:
        cat = categories.get(row.category_id)
        result.append({
            "id": row.id,
            "name": row.name,
            "category_id": row.category_id,
            "category_name": cat.name_zh if cat else "",
            "is_custom": bool(row.is_custom),
        })
    return result


def _resolve_genre_tag_ids(db: Session, raw) -> list[str]:
    """校验并归一化题材标签 id；未知或已停用 id 直接丢弃，避免写入脏引用。"""
    if not isinstance(raw, list):
        return []
    ids = [str(item) for item in raw if item]
    if not ids:
        return []
    rows = db.query(models.GenreTag.id).filter(
        models.GenreTag.id.in_(ids),
        models.GenreTag.status == "active",
    ).all()
    found = [row[0] for row in rows]
    seen: list[str] = []
    for item in found:
        if item not in seen:
            seen.append(item)
    return seen


def _rank_rows(db: Session, query, metric: str, limit: int = 10) -> list[dict]:
    """通用榜单条目排序：对查询结果按指标聚合计数并降序返回。"""
    rows = query.limit(max(1, min(limit, 50))).all()
    items = []
    for row in rows:
        if isinstance(row, models.CommunityPublication):
            like_count = db.query(models.CommunityLike).filter(
                models.CommunityLike.publication_id == row.id).count()
            view_count = row.view_count or 0
            title = row.title
            score = like_count if metric == "like" else view_count
        elif isinstance(row, models.World):
            like_count = db.query(models.UserCheer).filter(
                models.UserCheer.target_type == "world",
                models.UserCheer.target_id == row.id,
                models.UserCheer.kind.in_(("like", "favorite", "recommend")),
            ).count()
            view_count = db.query(models.ViewHistory).filter(
                models.ViewHistory.target_type == "world",
                models.ViewHistory.target_id == row.id,
            ).count()
            title = row.name or ""
            score = like_count if metric == "like" else view_count
        elif isinstance(row, models.Character):
            like_count = db.query(models.UserCheer).filter(
                models.UserCheer.target_type == "character",
                models.UserCheer.target_id == row.id,
                models.UserCheer.kind.in_(("like", "favorite", "recommend")),
            ).count()
            view_count = db.query(models.ViewHistory).filter(
                models.ViewHistory.target_type == "character",
                models.ViewHistory.target_id == row.id,
            ).count()
            title = row.name or ""
            score = like_count if metric == "like" else view_count
        else:
            continue
        items.append({
            "id": row.id, "title": title, "metric": metric,
            "score": score, "like_count": like_count, "view_count": view_count,
        })
    items.sort(key=lambda item: item["score"], reverse=True)
    return items


def _snapshot_from_source(db: Session, owner: str, payload: dict) -> tuple[dict, list[dict], str]:
    source_type = str(payload.get("source_type") or "direct")
    source_ids = [str(value) for value in (payload.get("source_ids") or [])][:50]
    if source_type == "journal_entry":
        if not source_ids:
            _fail(422, "请选择日记")
        entries = db.query(models.DiaryEntry).filter(
            models.DiaryEntry.owner_user_id == owner,
            models.DiaryEntry.id.in_(source_ids),
        ).order_by(models.DiaryEntry.entry_date.asc()).all()
        if len(entries) != len(set(source_ids)):
            _fail(409, "部分日记不存在或不属于当前用户")
        items = [
            {"title": item.title or "", "date": item.entry_date, "content": item.content}
            for item in entries
        ]
        refs = [{"source_type": "journal_entry", "source_id": item.id} for item in entries]
        return {"kind": "journal_entries", "items": items}, refs, "diary_essay"
    if source_type == "biography":
        biography_id = str(payload.get("source_id") or (source_ids[0] if source_ids else ""))
        bio = db.query(models.UserBiography).filter(
            models.UserBiography.id == biography_id,
            models.UserBiography.owner_user_id == owner,
        ).first()
        if not bio:
            _fail(404, "用户传记不存在")
        chapters = db.query(models.UserBiographyChapter).filter(
            models.UserBiographyChapter.biography_id == bio.id
        ).order_by(models.UserBiographyChapter.order_index.asc()).all()
        items = [
            {"title": item.title, "content": item.content, "order_index": item.order_index}
            for item in chapters
        ]
        refs = [{"source_type": "biography_chapter", "source_id": item.id} for item in chapters]
        return {"kind": "biography", "items": items, "title": bio.title, "subtitle": bio.subtitle}, refs, "biography"
    if source_type == "biography_chapter":
        chapter_id = str(payload.get("source_id") or (source_ids[0] if source_ids else ""))
        chapter = db.query(models.UserBiographyChapter).join(
            models.UserBiography,
            models.UserBiography.id == models.UserBiographyChapter.biography_id,
        ).filter(
            models.UserBiographyChapter.id == chapter_id,
            models.UserBiography.owner_user_id == owner,
        ).first()
        if not chapter:
            _fail(404, "传记章节不存在")
        return {
            "kind": "biography_chapters",
            "items": [{"title": chapter.title, "content": chapter.content}],
        }, [{"source_type": "biography_chapter", "source_id": chapter.id}], "biography_serial"
    if source_type == "story":
        story_id = str(payload.get("source_id") or (source_ids[0] if source_ids else ""))
        story = db.query(models.Story).filter(
            models.Story.id == story_id,
            models.Story.owner_user_id == owner,
            models.Story.archived_at.is_(None),
        ).first()
        if not story:
            _fail(404, "写作章节不存在")
        return {
            "kind": "story", "items": [{"title": story.title, "content": story.plain_text or story.content}],
        }, [{"source_type": "story", "source_id": story.id}], "story"

    content = str(payload.get("content") or "").strip()
    if not content:
        _fail(422, "公开作品正文不能为空")
    chapters = payload.get("chapters") if isinstance(payload.get("chapters"), list) else []
    items = []
    if chapters:
        for index, item in enumerate(chapters[:100]):
            if not isinstance(item, dict):
                continue
            items.append({
                "title": str(item.get("title") or f"第 {index + 1} 章")[:160],
                "content": str(item.get("content") or "")[:50000],
            })
    else:
        items = [{"title": str(payload.get("title") or "")[:160], "content": content[:50000]}]
    return {"kind": "direct", "items": items}, [], str(payload.get("work_type") or "diary_essay")


def _create_version(
    db: Session, row: models.CommunityPublication, *,
    title: str, summary: str, snapshot: dict, refs: list[dict], change_summary: str,
) -> models.CommunityPublicationVersion:
    last = db.query(models.CommunityPublicationVersion).filter(
        models.CommunityPublicationVersion.publication_id == row.id
    ).order_by(models.CommunityPublicationVersion.version_no.desc()).first()
    version_no = (last.version_no + 1) if last else 1
    version = models.CommunityPublicationVersion(
        publication_id=row.id,
        version_no=version_no,
        title=title,
        summary=summary,
        content_snapshot=snapshot,
        source_refs=refs,
        content_hash=_hash(snapshot),
        change_summary=change_summary[:500],
        status="published",
    )
    db.add(version)
    db.flush()
    if last:
        last.status = "superseded"
    row.current_version_id = version.id
    row.title = title
    row.summary = summary
    row.published_at = datetime.utcnow()
    row.updated_at = datetime.utcnow()
    return version


@router.get("/api/community/publications")
def list_my_publications(
    request: Request, status: str = "", limit: int = 100,
    db: Session = Depends(get_db),
):
    user = current_user(request, db)
    query = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.owner_user_id == user.id
    )
    if status:
        query = query.filter(models.CommunityPublication.status == status)
    rows = query.order_by(models.CommunityPublication.updated_at.desc()).limit(max(1, min(limit, 200))).all()
    return [_author_row(db, row) for row in rows]


@router.post("/api/community/publications")
def create_publication(payload: dict, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    title = str(payload.get("title") or "").strip()[:160]
    if not title:
        _fail(422, "公开标题不能为空")
    snapshot, refs, work_type = _snapshot_from_source(db, user.id, payload)
    if work_type not in WORK_TYPES:
        work_type = "diary_essay"
    anonymous = bool(payload.get("anonymous"))
    tags = [_clip(item, MAX_TAG_LEN) for item in (payload.get("tags") if isinstance(payload.get("tags"), list) else [])[:MAX_TAGS]]
    tags = _normalize_tags(*(tags + [_snapshot_text(snapshot), _clip(payload.get("summary"), 4000)]))
    world_id = str(payload.get("world_id") or "").strip()
    if world_id:
        # 只有作者有权访问的世界（自己的 / 协作者 / 官方）才可以被作品关联。
        access.assert_world_access(db, world_id, request, write=False)
    row = models.CommunityPublication(
        owner_user_id=user.id,
        public_id=secrets.token_urlsafe(12),
        world_id=world_id or None,
        work_type=work_type,
        title=title,
        summary=str(payload.get("summary") or "")[:4000],
        anonymous=anonymous,
        author_display="匿名用户" if anonymous else _author_name(user),
        cover=str(payload.get("cover") or "")[:500],
        tags=tags,
        genre_tag_ids=_resolve_genre_tag_ids(db, payload.get("genre_tag_ids")),
        public_visible=bool(payload.get("public_visible", True)),
        status="published",
        published_at=datetime.utcnow(),
    )
    db.add(row)
    db.flush()
    _create_version(
        db, row, title=title, summary=row.summary,
        snapshot=snapshot, refs=refs,
        change_summary=str(payload.get("change_summary") or "首次发布"),
    )
    db.commit()
    db.refresh(row)
    return _author_row(db, row)


@router.get("/api/community/publications/{publication_id}")
def get_my_publication(publication_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    return _author_row(db, _publication(db, user.id, publication_id))


@router.patch("/api/community/publications/{publication_id}")
def update_publication(publication_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = _publication(db, user.id, publication_id)
    if "title" in payload:
        title = str(payload.get("title") or "").strip()[:160]
        if not title:
            _fail(422, "公开标题不能为空")
        row.title = title
    if "summary" in payload:
        row.summary = str(payload.get("summary") or "")[:4000]
    if "anonymous" in payload:
        row.anonymous = bool(payload.get("anonymous"))
        row.author_display = "匿名用户" if row.anonymous else _author_name(user)
    if "cover" in payload:
        row.cover = str(payload.get("cover") or "")[:500]
    if "public_visible" in payload:
        row.public_visible = bool(payload.get("public_visible"))
    if "world_id" in payload:
        world_id = str(payload.get("world_id") or "").strip()
        if world_id:
            access.assert_world_access(db, world_id, request, write=False)
        row.world_id = world_id or None
    if "tags" in payload:
        # 作者显式设置标签时直接替换，不再与正文提取结果合并。
        explicit = [_clip(item, MAX_TAG_LEN) for item in (payload.get("tags") if isinstance(payload.get("tags"), list) else [])[:MAX_TAGS]]
        row.tags = _normalize_tags(*explicit)
    if "genre_tag_ids" in payload:
        row.genre_tag_ids = _resolve_genre_tag_ids(db, payload.get("genre_tag_ids"))
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return _author_row(db, row)


@router.post("/api/community/publications/{publication_id}/versions")
def publish_new_version(publication_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = _publication(db, user.id, publication_id)
    if row.status != "published":
        _fail(409, "只有已发布作品可以发布新版本")
    title = str(payload.get("title") or row.title).strip()[:160]
    summary = str(payload.get("summary") or row.summary or "")[:4000]
    if payload.get("source_type"):
        snapshot, refs, _ = _snapshot_from_source(db, user.id, payload)
    else:
        snapshot, refs = (payload.get("content_snapshot") if isinstance(payload.get("content_snapshot"), dict) else {}), []
        if not snapshot:
            _fail(422, "新版本内容不能为空")
    _create_version(
        db, row, title=title, summary=summary, snapshot=snapshot, refs=refs,
        change_summary=str(payload.get("change_summary") or "发布新版本"),
    )
    db.commit()
    db.refresh(row)
    return _author_row(db, row)


@router.post("/api/community/publications/{publication_id}/withdraw")
def withdraw_publication(publication_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = _publication(db, user.id, publication_id)
    row.status = "withdrawn"
    row.withdrawn_at = datetime.utcnow()
    current = _version(db, row)
    if current:
        current.status = "withdrawn"
    db.commit()
    return _author_row(db, row)


@router.delete("/api/community/publications/{publication_id}")
def delete_publication(publication_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = _publication(db, user.id, publication_id)
    row.status = "removed"
    row.withdrawn_at = datetime.utcnow()
    db.commit()
    return {"status": "removed"}


# ---------------------------------------------------------------------
# 公开读取
# ---------------------------------------------------------------------
@router.get("/api/community/public")
def public_feed(
    request: Request,
    work_type: str = "", limit: int = 30, offset: int = 0,
    world_id: str = "", sort: str = "updated", genre_id: str = "",
    db: Session = Depends(get_db),
):
    """公共作品流。

    sort 支持 updated（最新更新）/ hot（热度繁荣度）/ like（点赞最多）/
    view（浏览最多），全部由真实数据驱动。
    """
    query = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.status == "published"
    )
    # work_type 为空或 "all" 时表示不限类型；其余取值按字面过滤。
    if work_type and work_type != "all":
        query = query.filter(models.CommunityPublication.work_type == work_type)
    if world_id:
        query = query.filter(models.CommunityPublication.world_id == world_id)

    limit = max(1, min(limit, 100))
    offset = max(0, offset)
    if sort in ("hot", "like", "view"):
        # 互动/热度排序需要先在候选集中聚合计数，再排序截取。
        candidates = query.order_by(
            models.CommunityPublication.published_at.desc(),
            models.CommunityPublication.created_at.desc(),
        ).limit(300).all()
        scored = []
        for row in candidates:
            likes = db.query(models.CommunityLike).filter(
                models.CommunityLike.publication_id == row.id).count()
            if sort == "like":
                score = likes
            elif sort == "view":
                score = row.view_count or 0
            else:
                fav = db.query(models.CommunityFavorite).filter(
                    models.CommunityFavorite.publication_id == row.id).count()
                cmts = db.query(models.CommunityComment).filter(
                    models.CommunityComment.publication_id == row.id,
                    models.CommunityComment.status == "visible",
                ).count()
                rec = db.query(models.UserCheer).filter(
                    models.UserCheer.target_type == "work",
                    models.UserCheer.target_id == row.public_id,
                    models.UserCheer.kind == "recommend",
                ).count()
                tip = db.query(models.UserCheer).filter(
                    models.UserCheer.target_type == "work",
                    models.UserCheer.target_id == row.public_id,
                    models.UserCheer.kind == "tip",
                ).count()
                score = (row.view_count or 0) + (likes + fav) * 3 + cmts * 5 + rec * 4 + tip * 8
            scored.append((score, row))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        rows = [row for _, row in scored[offset:offset + limit]]
    else:
        # 最近更新：按任何修改时间倒序；不再单设“最新发布”，
        # 避免与 updated_at 在绝大多数场景下重复（发布新版本会同时刷新两者）。
        rows = query.order_by(
            models.CommunityPublication.updated_at.desc(),
            models.CommunityPublication.created_at.desc(),
        ).offset(offset).limit(limit).all()

    if genre_id:
        rows = [row for row in rows if genre_id in (row.genre_tag_ids or [])]
    viewer_id = _optional_viewer_id(request, db)
    author_levels = _author_creator_levels(db, rows)
    return [_public_row(db, row, viewer_id, author_levels) for row in rows]


@router.get("/api/community/public/{public_id}")
def public_detail(public_id: str, request: Request, db: Session = Depends(get_db)):
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    row.view_count = (row.view_count or 0) + 1
    db.commit()
    return _public_row(db, row, _optional_viewer_id(request, db), _author_creator_levels(db, [row]))


@router.post("/api/community/public/{public_id}/click")
def public_click(public_id: str, db: Session = Depends(get_db)):
    """记录作品点击量（与阅读量口径分离，仅统计入口点击）。"""
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    row.click_count = (row.click_count or 0) + 1
    db.commit()
    return {"click_count": row.click_count or 0}


@router.get("/api/community/public/{public_id}/comments")
def public_comments(public_id: str, db: Session = Depends(get_db)):
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    comments = db.query(models.CommunityComment).filter(
        models.CommunityComment.publication_id == row.id,
        models.CommunityComment.status == "visible",
    ).order_by(models.CommunityComment.created_at.asc()).all()
    return [
        {
            "id": item.id, "body": item.body, "reply_to_id": item.reply_to_id,
            "created_at": _iso(item.created_at),
        }
        for item in comments
    ]


@router.post("/api/community/public/{public_id}/comments")
def create_comment(public_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    body = str(payload.get("body") or "").strip()
    if not body:
        _fail(422, "评论不能为空")
    item = models.CommunityComment(
        publication_id=row.id,
        version_id=row.current_version_id,
        owner_user_id=user.id,
        body=body[:4000],
        reply_to_id=str(payload.get("reply_to_id") or "") or None,
    )
    db.add(item)
    _notify(
        db, row.owner_user_id, "work_comment", user.id, "work", row.public_id,
        f"{user.display_name or user.username} 评论了你的《{row.title}》", body[:400],
    )
    db.commit()
    db.refresh(item)
    return {"id": item.id, "body": item.body, "created_at": _iso(item.created_at)}


@router.delete("/api/community/comments/{comment_id}")
def delete_comment(comment_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    item = db.query(models.CommunityComment).filter(
        models.CommunityComment.id == comment_id,
        models.CommunityComment.owner_user_id == user.id,
    ).first()
    if not item:
        _fail(404, "评论不存在")
    item.status = "deleted"
    db.commit()
    return {"status": "removed"}


@router.post("/api/community/public/{public_id}/favorite")
def favorite(public_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    exists = db.query(models.CommunityFavorite).filter(
        models.CommunityFavorite.publication_id == row.id,
        models.CommunityFavorite.owner_user_id == user.id,
    ).first()
    if not exists:
        db.add(models.CommunityFavorite(publication_id=row.id, owner_user_id=user.id))
        # 同步个人中心：一键四连之外的收藏同样写入 UserCheer 与 UserFavorite，
        # 保证个人中心的收藏 / 互动记录与作品操作实时联动。
        cheer_exists = db.query(models.UserCheer).filter(
            models.UserCheer.user_id == user.id,
            models.UserCheer.target_type == "work",
            models.UserCheer.target_id == row.public_id,
            models.UserCheer.kind == "favorite",
        ).first()
        if not cheer_exists:
            db.add(models.UserCheer(user_id=user.id, target_type="work", target_id=row.public_id, kind="favorite"))
        fav_exists = db.query(models.UserFavorite).filter(
            models.UserFavorite.user_id == user.id,
            models.UserFavorite.target_type == "work",
            models.UserFavorite.target_id == row.public_id,
        ).first()
        if not fav_exists:
            db.add(models.UserFavorite(user_id=user.id, target_type="work", target_id=row.public_id))
        _notify(
            db, row.owner_user_id, "work_favorite", user.id, "work", row.public_id,
            f"{user.display_name or user.username} 收藏了你的《{row.title}》",
        )
        db.commit()
    return {"favorited": True}


@router.delete("/api/community/public/{public_id}/favorite")
def unfavorite(public_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id
    ).first()
    if not row:
        _fail(404, "公开作品不存在")
    db.query(models.CommunityFavorite).filter(
        models.CommunityFavorite.publication_id == row.id,
        models.CommunityFavorite.owner_user_id == user.id,
    ).delete(synchronize_session=False)
    db.commit()
    return {"favorited": False}


# ---------------------------------------------------------------------
# 作品点赞
# ---------------------------------------------------------------------
@router.post("/api/community/public/{public_id}/like")
def like_publication(public_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    exists = db.query(models.CommunityLike).filter(
        models.CommunityLike.publication_id == row.id,
        models.CommunityLike.owner_user_id == user.id,
    ).first()
    if not exists:
        db.add(models.CommunityLike(publication_id=row.id, owner_user_id=user.id))
        # 同步个人中心点赞记录，保证个人中心与作品点赞实时联动。
        cheer_exists = db.query(models.UserCheer).filter(
            models.UserCheer.user_id == user.id,
            models.UserCheer.target_type == "work",
            models.UserCheer.target_id == row.public_id,
            models.UserCheer.kind == "like",
        ).first()
        if not cheer_exists:
            db.add(models.UserCheer(user_id=user.id, target_type="work", target_id=row.public_id, kind="like"))
        _notify(
            db, row.owner_user_id, "work_like", user.id, "work", row.public_id,
            f"{user.display_name or user.username} 点赞了你的《{row.title}》",
        )
        db.commit()
    return {"liked": True}


@router.delete("/api/community/public/{public_id}/like")
def unlike_publication(public_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    db.query(models.CommunityLike).filter(
        models.CommunityLike.publication_id == row.id,
        models.CommunityLike.owner_user_id == user.id,
    ).delete(synchronize_session=False)
    db.query(models.UserCheer).filter(
        models.UserCheer.user_id == user.id,
        models.UserCheer.target_type == "work",
        models.UserCheer.target_id == row.public_id,
        models.UserCheer.kind == "like",
    ).delete(synchronize_session=False)
    db.commit()
    return {"liked": False}


# ---------------------------------------------------------------------
# 作品独立推荐
# ---------------------------------------------------------------------
@router.post("/api/community/public/{public_id}/recommend")
def recommend_publication(public_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    exists = db.query(models.UserCheer).filter(
        models.UserCheer.user_id == user.id,
        models.UserCheer.target_type == "work",
        models.UserCheer.target_id == row.public_id,
        models.UserCheer.kind == "recommend",
    ).first()
    if not exists:
        db.add(models.UserCheer(user_id=user.id, target_type="work", target_id=row.public_id, kind="recommend"))
        _notify(
            db, row.owner_user_id, "work_recommend", user.id, "work", row.public_id,
            f"{user.display_name or user.username} 推荐了你的《{row.title}》",
        )
        db.commit()
    return {"recommended": True}


@router.delete("/api/community/public/{public_id}/recommend")
def unrecommend_publication(public_id: str, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    db.query(models.UserCheer).filter(
        models.UserCheer.user_id == user.id,
        models.UserCheer.target_type == "work",
        models.UserCheer.target_id == row.public_id,
        models.UserCheer.kind == "recommend",
    ).delete(synchronize_session=False)
    db.commit()
    return {"recommended": False}


# ---------------------------------------------------------------------
# 探索题材标签体系（M067）
# ---------------------------------------------------------------------

def _find_publication(db: Session, public_id: str) -> models.CommunityPublication:
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
        models.CommunityPublication.status == "published",
    ).first()
    if not row:
        _fail(404, "公开作品不存在或已撤回")
    return row


def _genre_category_row(db: Session, category_id: str) -> models.GenreCategory:
    row = db.query(models.GenreCategory).filter(
        models.GenreCategory.id == category_id,
        models.GenreCategory.status == "active",
    ).first()
    if not row:
        _fail(404, "题材分类不存在")
    return row


@router.get("/api/community/genre-tags")
def list_genre_tags(
    q: str = "", category_id: str = "", db: Session = Depends(get_db),
):
    """题材标签库：一级分类 + 二级标签，支持搜索与分类过滤。"""
    categories = db.query(models.GenreCategory).filter(
        models.GenreCategory.status == "active"
    ).order_by(models.GenreCategory.sort_index.asc(), models.GenreCategory.id.asc()).all()
    result = []
    needle = q.strip().lower()
    for category in categories:
        if category_id and category.id != category_id:
            continue
        rows = db.query(models.GenreTag).filter(
            models.GenreTag.category_id == category.id,
            models.GenreTag.status == "active",
        ).all()
        tags = [tag for tag in rows if not needle or needle in tag.name.lower()]
        if not tags:
            continue
        result.append({
            "id": category.id,
            "slug": category.slug,
            "name": category.name_zh,
            "name_en": category.name_en,
            "tags": [
                {"id": tag.id, "name": tag.name, "is_custom": bool(tag.is_custom)}
                for tag in tags
            ],
        })
    return {"categories": result}


@router.post("/api/community/genre-tags")
def create_genre_tag(payload: dict, request: Request, db: Session = Depends(get_db)):
    """创建自定义题材标签；同分类内重复名称直接返回已有标签，避免重复创建。"""
    user = current_user(request, db)
    category_id = str(payload.get("category_id") or "").strip()
    name = _clean_tag(payload.get("name"))
    if not category_id or not name:
        _fail(422, "分类与标签名不能为空")
    if len(name) > MAX_TAG_LEN:
        _fail(422, f"标签名不能超过 {MAX_TAG_LEN} 字")
    _genre_category_row(db, category_id)
    existing = db.query(models.GenreTag).filter(
        models.GenreTag.category_id == category_id,
        models.GenreTag.name == name,
    ).first()
    if existing:
        return {"id": existing.id, "name": existing.name, "is_custom": True, "created": False}
    tag = models.GenreTag(
        id=f"gt_{category_id}_{secrets.token_hex(6)}",
        category_id=category_id, name=name, is_custom=True, status="active",
    )
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return {"id": tag.id, "name": tag.name, "is_custom": True, "created": True}


@router.patch("/api/community/genre-tags/{tag_id}")
def update_genre_tag(tag_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    """停用/合并题材标签（管理操作）。"""
    user = current_user(request, db)
    if not user.is_owner:
        _fail(403, "仅站长可管理题材标签")
    tag = db.query(models.GenreTag).filter(models.GenreTag.id == tag_id).first()
    if not tag:
        _fail(404, "标签不存在")
    status = str(payload.get("status") or "").strip()
    if status in ("active", "disabled"):
        tag.status = status
    merge_id = str(payload.get("merge_into") or "").strip()
    if merge_id:
        target = db.query(models.GenreTag).filter(models.GenreTag.id == merge_id).first()
        if not target:
            _fail(404, "目标标签不存在")
        tag.status = "disabled"
        db.query(models.CommunityPublication).filter(
            models.CommunityPublication.genre_tag_ids.contains([tag_id])
        ).update({"genre_tag_ids": _replace_tag(tag_id, merge_id)}, synchronize_session=False)
    tag.updated_at = datetime.utcnow()
    db.commit()
    return {"status": "ok", "id": tag.id, "status_value": tag.status}


def _replace_tag(old_id: str, new_id: str):
    """在 JSON 列上做标签替换的纯函数（供 update 使用）。"""
    import json as _json

    def _fix(raw):
        if not isinstance(raw, list):
            return []
        return [new_id if item == old_id else item for item in raw]

    return _json.dumps(_fix, ensure_ascii=False)


@router.patch("/api/community/public/{public_id}/genre-tags")
def set_publication_genre_tags(public_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    """为公开作品设置题材标签（作者本人）。"""
    user = current_user(request, db)
    row = db.query(models.CommunityPublication).filter(
        models.CommunityPublication.public_id == public_id,
    ).first()
    if not row:
        _fail(404, "公开作品不存在")
    if row.owner_user_id != user.id:
        _fail(403, "只能修改自己的作品标签")
    ids = _resolve_genre_tag_ids(db, payload.get("genre_tag_ids"))
    row.genre_tag_ids = ids
    row.updated_at = datetime.utcnow()
    db.commit()
    return {"status": "ok", "genre_tags": _genre_tags(db, ids)}


# ---------------------------------------------------------------------
# 排行榜（真实数据驱动）
# ---------------------------------------------------------------------

RANK_TYPES = {"work", "world", "oc"}
RANK_METRICS = {"prosperity", "like", "view"}
RANK_RANGES = {"all", "7d", "30d"}


@router.get("/api/community/rankings")
def rankings(
    type: str = "work", metric: str = "prosperity", range: str = "all", limit: int = 10,
    db: Session = Depends(get_db),
):
    """排行榜：世界榜 / 作品榜 / OC 榜 × 繁荣度 / 点赞 / 浏览 × 总榜与时间维度。"""
    if type not in RANK_TYPES:
        _fail(422, "榜单类型非法")
    if metric not in RANK_METRICS:
        _fail(422, "榜单指标非法")
    if range not in RANK_RANGES:
        _fail(422, "榜单时间维度非法")
    limit = max(1, min(limit, 50))

    from datetime import timedelta

    cutoff = None
    if range == "7d":
        cutoff = datetime.utcnow() - timedelta(days=7)
    elif range == "30d":
        cutoff = datetime.utcnow() - timedelta(days=30)

    items: list[dict] = []
    if type == "work":
        query = db.query(models.CommunityPublication).filter(
            models.CommunityPublication.status == "published"
        )
        if cutoff:
            query = query.filter(models.CommunityPublication.published_at >= cutoff)
        for row in query.order_by(models.CommunityPublication.published_at.desc()).limit(200).all():
            likes = db.query(models.CommunityLike).filter(
                models.CommunityLike.publication_id == row.id).count()
            favorites = db.query(models.CommunityFavorite).filter(
                models.CommunityFavorite.publication_id == row.id).count()
            comments = db.query(models.CommunityComment).filter(
                models.CommunityComment.publication_id == row.id,
                models.CommunityComment.status == "visible",
            ).count()
            recommends = db.query(models.UserCheer).filter(
                models.UserCheer.target_type == "work",
                models.UserCheer.target_id == row.public_id,
                models.UserCheer.kind == "recommend",
            ).count()
            free_tips = db.query(models.UserCheer).filter(
                models.UserCheer.target_type == "work",
                models.UserCheer.target_id == row.public_id,
                models.UserCheer.kind == "tip",
            ).count()
            score = (row.view_count or 0) + (likes + favorites) * 3 + comments * 5 + recommends * 4 + free_tips * 8
            items.append({
                "id": row.id, "public_id": row.public_id, "title": row.title,
                "type": "work", "metric": metric,
                "score": score if metric == "prosperity" else (likes if metric == "like" else (row.view_count or 0)),
                "like_count": likes, "view_count": row.view_count or 0,
                "favorite_count": favorites, "comment_count": comments,
            })
    elif type == "world":
        # World.createdAt 是 ISO 字符串列（不存在 created_at），需解析后与 cutoff 比较。
        query = db.query(models.World).filter(models.World.deleted_at.is_(None)).order_by(models.World.createdAt.desc()).limit(200)
        for row in query.all():
            if cutoff:
                try:
                    created = datetime.fromisoformat(str(row.createdAt))
                except (ValueError, TypeError):
                    continue
                if created < cutoff:
                    continue
            likes = db.query(models.UserCheer).filter(
                models.UserCheer.target_type == "world",
                models.UserCheer.target_id == row.id,
                models.UserCheer.kind.in_(("like", "favorite", "recommend")),
            ).count()
            views = db.query(models.ViewHistory).filter(
                models.ViewHistory.target_type == "world",
                models.ViewHistory.target_id == row.id,
            ).count()
            items.append({
                "id": row.id, "title": row.name or "", "type": "world",
                "metric": metric,
                "score": views + likes * 3 if metric == "prosperity" else (likes if metric == "like" else views),
                "like_count": likes, "view_count": views,
            })
    else:
        query = db.query(models.Character).filter(models.Character.archived_at.is_(None))
        if cutoff:
            query = query.filter(models.Character.created_at >= cutoff)
        for row in query.order_by(models.Character.created_at.desc()).limit(200).all():
            likes = db.query(models.UserCheer).filter(
                models.UserCheer.target_type == "character",
                models.UserCheer.target_id == row.id,
                models.UserCheer.kind.in_(("like", "favorite", "recommend")),
            ).count()
            views = db.query(models.ViewHistory).filter(
                models.ViewHistory.target_type == "character",
                models.ViewHistory.target_id == row.id,
            ).count()
            items.append({
                "id": row.id, "title": row.name or "", "type": "oc",
                "metric": metric,
                "score": views + likes * 3 if metric == "prosperity" else (likes if metric == "like" else views),
                "like_count": likes, "view_count": views,
            })

    items.sort(key=lambda item: item["score"], reverse=True)
    for rank, item in enumerate(items[:limit], start=1):
        item["rank"] = rank
    return {"type": type, "metric": metric, "range": range, "items": items[:limit]}


@router.get("/api/community/explore-stats")
def explore_stats(kind: str = "world", ids: str = "", db: Session = Depends(get_db)):
    """探索卡片互动统计：批量返回世界 / OC 的浏览、点赞、收藏、推荐数。

    作品走公共流自带统计；世界与 OC 的列表接口不含互动数据，探索页用本接口补齐，
    使三类卡片都能展示浏览 / 点赞 / 收藏 / 推荐等互动信息。
    """
    targets = [item.strip() for item in (ids or "").split(",") if item.strip()]
    if kind not in {"world", "character"} or not targets:
        return {"items": {}}
    target_type = "world" if kind == "world" else "character"
    items: dict[str, dict] = {}
    for target_id in targets:
        views = db.query(models.ViewHistory).filter(
            models.ViewHistory.target_type == target_type,
            models.ViewHistory.target_id == target_id,
        ).count()
        likes = db.query(models.UserCheer).filter(
            models.UserCheer.target_type == target_type,
            models.UserCheer.target_id == target_id,
            models.UserCheer.kind == "like",
        ).count()
        favorites = db.query(models.UserCheer).filter(
            models.UserCheer.target_type == target_type,
            models.UserCheer.target_id == target_id,
            models.UserCheer.kind == "favorite",
        ).count()
        recommends = db.query(models.UserCheer).filter(
            models.UserCheer.target_type == target_type,
            models.UserCheer.target_id == target_id,
            models.UserCheer.kind == "recommend",
        ).count()
        items[target_id] = {
            "view_count": views,
            "like_count": likes,
            "favorite_count": favorites,
            "recommend_count": recommends,
        }
    return {"items": items}


# ---------------------------------------------------------------------
# 独立打赏（付费，与免费四连分离）
# ---------------------------------------------------------------------

TIP_PRESETS = (5, 10, 50, 100)


@router.post("/api/community/public/{public_id}/tip")
def tip_publication(public_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    """作品独立打赏：真实扣减赠送者灵果、到账创作者，记录灵果流水。

    与一键四连的免费打赏（UserCheer.kind=tip）使用不同业务接口与记录类型，
    金额支持 5/10/50/100 预设与自定义正整数。
    """
    user = current_user(request, db)
    row = _find_publication(db, public_id)
    if row.owner_user_id == user.id:
        _fail(422, "不能给自己的作品打赏")
    owner = _get_target(db, row.owner_user_id)
    amount = _positive_int(payload.get("amount"), "打赏数量")
    source = _ensure_account(db, user)
    target = _ensure_account(db, owner, starter=False)
    _move_fruit(
        db,
        source=source,
        target=target,
        amount=amount,
        kind="tip",
        note=f"作品打赏：{row.title}"[:240],
        ref_type="community_work",
        ref_id=row.public_id,
    )
    _notify(
        db, row.owner_user_id, "work_tip", user.id, "work", row.public_id,
        f"{user.display_name or user.username} 打赏了你的《{row.title}》 {amount} 灵果",
    )
    db.commit()
    return {
        "status": "ok",
        "amount": amount,
        "balance": source.fruit_balance,
        "tip_fruit_total": int(
            db.query(func.coalesce(func.sum(models.SpiritTransaction.fruit_amount), 0))
            .filter(
                models.SpiritTransaction.kind == "tip",
                models.SpiritTransaction.ref_type == "community_work",
                models.SpiritTransaction.ref_id == public_id,
                models.SpiritTransaction.fruit_amount > 0,
            ).scalar() or 0
        ),
    }


# ---------------------------------------------------------------------
# 广场 #话题实体（M070）
# ---------------------------------------------------------------------

_HASHTAG_RE = re.compile(r"#([\w\u4e00-\u9fff][\w\u4e00-\u9fff\-\u3000]{0,23})")


def _clean_hashtag(raw) -> str:
    return str(raw or "").strip().lstrip("#").strip()


@router.get("/api/community/hashtags")
def list_hashtags(q: str = "", limit: int = 50, db: Session = Depends(get_db)):
    """话题库：支持搜索与热度排序（按关联动态数）。"""
    query = db.query(models.CommunityHashtag).filter(
        models.CommunityHashtag.status == "active"
    )
    needle = q.strip().lower()
    if needle:
        query = query.filter(models.CommunityHashtag.name.ilike(f"%{needle}%"))
    rows = query.order_by(
        models.CommunityHashtag.post_count.desc(),
        models.CommunityHashtag.created_at.desc(),
    ).limit(max(1, min(limit, 100))).all()
    return [{
        "id": row.id, "name": row.name, "description": row.description or "",
        "owner_user_id": row.owner_user_id, "post_count": row.post_count or 0,
        "created_at": _iso(row.created_at),
    } for row in rows]


@router.post("/api/community/hashtags")
def create_hashtag(payload: dict, request: Request, db: Session = Depends(get_db)):
    """创建话题；同名话题直接返回已有，避免重复。"""
    user = current_user(request, db)
    name = _clean_hashtag(payload.get("name"))
    if not name or len(name) > MAX_TAG_LEN:
        _fail(422, f"话题名需为 1-{MAX_TAG_LEN} 字")
    existing = db.query(models.CommunityHashtag).filter(
        models.CommunityHashtag.name == name
    ).first()
    if existing:
        return {"id": existing.id, "name": existing.name, "created": False}
    row = models.CommunityHashtag(
        name=name,
        owner_user_id=user.id,
        description=str(payload.get("description") or "")[:2000],
        status="active",
        post_count=0,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "created": True}


@router.patch("/api/community/hashtags/{hashtag_id}")
def update_hashtag(hashtag_id: str, payload: dict, request: Request, db: Session = Depends(get_db)):
    user = current_user(request, db)
    row = db.query(models.CommunityHashtag).filter(
        models.CommunityHashtag.id == hashtag_id
    ).first()
    if not row:
        _fail(404, "话题不存在")
    if row.owner_user_id != user.id and not user.is_owner:
        _fail(403, "只能管理自己创建的话题")
    status = str(payload.get("status") or "").strip()
    if status in ("active", "disabled"):
        row.status = status
    merge_id = str(payload.get("merge_into") or "").strip()
    if merge_id:
        target = db.query(models.CommunityHashtag).filter(
            models.CommunityHashtag.id == merge_id
        ).first()
        if not target:
            _fail(404, "目标话题不存在")
        row.status = "disabled"
    row.updated_at = datetime.utcnow()
    db.commit()
    return {"status": "ok", "id": row.id, "status_value": row.status}


@router.get("/api/community/hashtags/{name}")
def hashtag_detail(name: str, request: Request, db: Session = Depends(get_db)):
    """话题聚合页：返回话题信息与关联动态（按可见性过滤）。"""
    from social_core import _can_view_post, _post_json

    tag = _clean_hashtag(name)
    row = db.query(models.CommunityHashtag).filter(
        models.CommunityHashtag.name == tag
    ).first()
    if not row:
        row = models.CommunityHashtag(name=tag, owner_user_id="system", status="active", post_count=0)
        db.add(row)
        db.commit()
        db.refresh(row)
    viewer = user_from_token(db, _bearer(request))
    needle = f"#{tag}"
    posts = db.query(models.SocialPost).filter(
        models.SocialPost.visibility.in_(("public", "friends"))
    ).order_by(models.SocialPost.created_at.desc()).limit(200).all()
    matched = []
    for post in posts:
        body = post.body or ""
        if needle not in body and needle.lower() not in body.lower():
            continue
        if viewer is None:
            if post.visibility != "public":
                continue
        elif not _can_view_post(db, post, viewer):
            continue
        matched.append(_post_json(db, post, viewer.id if viewer else ""))
    row.post_count = len(matched)
    row.updated_at = datetime.utcnow()
    db.commit()
    return {
        "id": row.id, "name": row.name, "description": row.description or "",
        "owner_user_id": row.owner_user_id, "post_count": len(matched),
        "posts": matched[:30],
    }
